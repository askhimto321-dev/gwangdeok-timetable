// 관리자는 저장을 승인하고, 개인 스크립트는 승인된 예약분의 암호문만 가져간다.
// 구글 계정 정보·세션·복구 키·확인 번호 원문은 연결 문서에 저장하지 않는다.
import { createHmac, hkdfSync, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { env } from "./env.mjs";
import { teacherAdmins, bootstrapAdmin } from "./authCore.mjs";
import { HttpError, secret, readAccounts, authOptions } from "./kdServer.mjs";
import { digest } from "./driveConnection.mjs";
import { snapshotIndex } from "./snapshot.mjs";
import { issueJob, verifyJob } from "./snapshotWorker.mjs";
import { stageScriptFile, readScriptPart, clearScriptParts } from "./scriptParts.mjs";
import { snapshotBundle } from "./driveBundle.mjs";
import { verifyRestore } from "./restoreCheck.mjs";
import { READ_PART, unsealBundle } from "../../src/driveCodec.js";
import { schoolYearAt } from "../../src/yearScope.js";

const destination="https://kdtime.netlify.app/.netlify/functions/script-backup-background";
const random=()=>randomBytes(32).toString("base64url");
const stale=()=>new HttpError(409,"연결이 만료되었거나 변경됐습니다. 상태를 다시 조회하세요.");
const stopped={ok:false,stop:true};
const failed={ok:false};
const preparation="백업 준비를 마치지 못했습니다. 다음 접속 때 다시 시도합니다.";
const problems=new Map([
  ["private","전용 폴더와 파일의 소유권 및 공유 상태를 확인하세요."],
  ["verify","같은 이름의 파일이나 저장된 내용이 다릅니다. 백업 폴더를 확인하세요."],
  ["fetch","전송이 중단됐습니다. 다음 접속 때 다시 시도합니다."],
  ["save","드라이브 저장 공간과 권한을 확인하세요."],
]);
const progress=(state,j,at,error="")=>({
  state,snapId:j.snapId,at,error,count:j.count||0,parts:j.parts?.length||0,
});
const waiting=s=>["pending","paired"].includes(s.state);
const validId=x=>typeof x==="string" && /^[\w-]{43}$/.test(x);
const live=(s,ms)=>waiting(s) && (s.expiresAt<=ms || s.year!==schoolYearAt(ms)) ? {} : s;
const ownerId=id=>digest("script-admin/"+id);
async function stillAdmin(owner) {
  const accounts=await readAccounts();
  const admins=[...(accounts?.admin||[]),...teacherAdmins(accounts)].filter(a=>a?.id);
  if (!admins.length) {
    const first=bootstrapAdmin(authOptions().bootstrapPw);
    if (first) admins.push(first);
  }
  return admins.some(a=>ownerId(a.id)===owner);
}
function view(s,owner) {
  return {ok:true,state:s.state||"off",mine:!s.owner || s.owner===owner,revision:s.revision||"",
    expiresAt:s.expiresAt||0,lastSeen:s.lastSeen||0,last:s.last||null,missed:s.missed||null,queued:!!s.requested && !s.job};
}
function scheduled(doc,ms) {
  if (doc.exists && !doc.data().sha256) throw new Error("백업 목록 확인 필요");
  return snapshotIndex(doc).filter(r=>r.scheduled===true && r.manifestSha256 &&
    Date.parse(r.at)<=ms && schoolYearAt(Date.parse(r.at))>=schoolYearAt(ms)-1)
    .sort((a,b)=>Date.parse(a.at)-Date.parse(b.at));
}

export function scriptBackup(db,{master=env("KDTIME_DRIVE_ENCRYPTION_KEY")||secret(),collect=snapshotBundle,
  now=Date.now,request=fetch,authorized=stillAdmin,stage=stageScriptFile,read=readScriptPart,clear=clearScriptParts}={}) {
  if (typeof master!=="string" || master.length<24) throw new HttpError(503,"서버의 백업 보호 설정을 확인하세요.");
  const ref=db.collection("kd_auth").doc("script_backup_v1");
  const index=db.collection("kd_timetable_kv").doc("__snapindex__v2");
  const mac=(use,value)=>createHmac("sha256",master).update("KDTIME/script/v1/"+use+"/"+value).digest();
  const signingKey=mac("worker","job");
  const keyOf=s=>Buffer.from(hkdfSync("sha256",master,s.salt,"KDTIME/script/v1/recovery",32)).toString("hex");
  // 잘못된 외부 요청은 데이터베이스 조회 전에 거른다. 연결용과 파일 수신용은 교환할 수 없다.
  function ticket(use) {
    const nonce=randomBytes(16);
    return Buffer.concat([nonce,mac(use,nonce.toString("hex")).subarray(0,16)]).toString("base64url");
  }
  function genuine(use,value) {
    if (!validId(value)) return false;
    const bytes=Buffer.from(value,"base64url");
    return bytes.length===32 && bytes.toString("base64url")===value &&
      timingSafeEqual(bytes.subarray(16),mac(use,bytes.subarray(0,16).toString("hex")).subarray(0,16));
  }
  const transaction=fn=>db.runTransaction(async tx=>{
    const ms=now(), raw=(await tx.get(ref)).data()||{};
    const s=live(raw,ms);
    return fn(s,value=>tx.set(ref,value),ms,tx);
  });
  const current=async()=>live((await ref.get()).data()||{},now());
  const cleanup=async id=>{ if (id) await clear(db,id).catch(()=>{}); };

  const keyChanged=s=>!!s.salt && digest(keyOf(s))!==s.keyCheck;

  // 검사 경로에서는 상태를 저장하거나 연결을 정리하지 않는다. 복원 함수에는 DB를 넘기지 않는다.
  async function verifyFile(id,{op,revision,workYear,data}) {
    if (op!=="verify") throw new HttpError(400,"검사 요청을 확인하세요.");
    const owner=ownerId(id);
    async function connection() {
      const s=await current();
      if (owner!==s.owner || !await authorized(owner))
        throw new HttpError(403,"드라이브를 연결한 관리자만 검사할 수 있습니다.");
      if (!["active","paused"].includes(s.state) || !s.token || !s.salt || keyChanged(s) ||
          !revision || revision!==s.revision || workYear!==schoolYearAt(now())) throw stale();
      return s;
    }
    const s=await connection();
    const invalid=()=>new HttpError(422,"이 연결에서 만든 온전한 백업 파일인지 확인하세요.");
    if (typeof data!=="string" || !data || data.length%4) throw invalid();
    if (data.length>4*Math.ceil(READ_PART/3)) throw new HttpError(413,"한 파일이 3MB 이하여야 합니다.");
    const bytes=Buffer.from(data,"base64");
    if (bytes.length>READ_PART || bytes.toString("base64")!==data) throw invalid();
    const {bundle,packed}=await unsealBundle(bytes,keyOf(s)).catch(()=>{throw invalid();});
    packed.fill(0);
    const {year,exportedAt,snapId}=bundle;
    if (year!==workYear || Date.parse(exportedAt)>now()) throw invalid();

    // 파일에 담긴 시점으로만 대조한다. 보관 기한이 지났을 때도 복원 자체는 따로 확인할 수 있다.
    let source="unavailable", sourceCount=0;
    try {
      const record=scheduled(await index.get(),now()).find(r=>r.id===snapId);
      if (!record) source="missing";
      else {
        const original=await collect(db,record.id);
        sourceCount=original.count;
        source=record.at===exportedAt && isDeepStrictEqual(original,bundle) ? "match" : "different";
      }
    } catch { /* 비교 불가와 자료 불일치를 구분한다. */ }
    const report=await verifyRestore(bundle);
    const latest=await connection();
    if (latest.token!==s.token || latest.salt!==s.salt) throw stale();
    return {ok:true,...report,year,exportedAt,source,sourceCount,passed:source==="match" && report.passed};
  }

  // 설치한 관리자의 권한이 사라지면 다음 파일부터 차단하고 이 연결만 해제한다.
  // 계정 목록 조회 자체가 실패했을 때는 예외를 그대로 전달해 다음 요청에서 재확인한다.
  async function canDeliver(s) {
    if (await authorized(s.owner)) return true;
    const old=await transaction((latest,save)=>{
      if (latest.token!==s.token) return;
      save({});
      return latest.job?.id;
    });
    await cleanup(old);
    return false;
  }
  async function action(id,body) {
    const owner=ownerId(id), {op,revision}=body;
    if (op==="status") {
      const s=await current();
      const status=view(s,owner);
      if (keyChanged(s) && !waiting(s)) return {...status,state:"paused",keyChanged:true};
      return status;
    }
    const session=digest("script-session/"+body.session);
    const result=await transaction(async (s,save,ms,tx)=>{
      if (s.owner && s.owner!==owner) throw new HttpError(403,"연결한 관리자만 변경할 수 있습니다.");
      if (revision!==(s.revision||"") || body.workYear!==schoolYearAt(ms)) throw stale();
      if (op==="begin" && !s.state) {
        const code=ticket("pair"), salt=random(), key=keyOf({salt});
        const next={state:"pending",owner,session,year:body.workYear,salt,keyCheck:digest(key),
          revision:random(),pair:digest(code),expiresAt:ms+15*60000};
        save(next);
        return {value:{...view(next,owner),pairCode:code,recoveryKey:key}};
      }
      if ((op==="cancel" && waiting(s)) ||
          (op==="disconnect" && ["active","paused"].includes(s.state) && body.confirm===true)) {
        save({});
        return {value:view({},owner),clearId:s.job?.id};
      }
      if (keyChanged(s)) throw new HttpError(409,"서버 보호 설정이 변경됐습니다. 설정을 확인하거나 다시 연결하세요.");
      let next;
      if (op==="activate" && s.state==="paired" && s.session===session) {
        if (body.keySaved!==true || body.authorized!==true)
          throw new HttpError(400,"복구 키 보관과 학교 승인을 확인하세요.");
        if (typeof body.pin!=="string" || !/^\d{6}$/.test(body.pin) ||
            !timingSafeEqual(mac("pin",s.revision+body.pin),Buffer.from(s.pin,"hex"))) {
          const attempts=s.attempts+1;
          save(attempts>=5 ? {} : {...s,attempts});
          return {error:attempts>=5 ? "확인 번호가 5회 틀려 연결을 취소했습니다." : "실행 로그의 확인 번호 6자리를 확인하세요."};
        }
        next={owner,state:"active",revision:random(),salt:s.salt,keyCheck:s.keyCheck,
          token:s.token,lastSeen:s.lastSeen,since:ms};
      } else if (op==="pause" && s.state==="active") {
        next={...s,state:"paused",revision:random()};
      } else if (op==="resume" && s.state==="paused" && body.authorized===true) {
        next={...s,state:"active",revision:random(),since:ms};
      } else if (op==="latest" && s.state==="active" && s.job?.state==="ready" && s.last?.state==="failed") {
        next={...s,last:progress("ready",s.job,ms)};
        save(next);
        return {value:view(next,owner)};
      } else if (op==="latest" && s.state==="active" && !s.job) {
        next={...s};
      } else throw stale();
      if (op==="latest" || (op==="activate" && body.includeLatest===true)) {
        const latest=scheduled(await tx.get(index),ms).at(-1);
        if (!latest && op==="latest") throw new HttpError(409,"완료된 예약 백업이 없습니다.");
        if (latest && latest.id===s.completed) throw new HttpError(409,"최근 예약분은 이미 백업했습니다.");
        if (latest) next.requested=latest.id;
      }
      save(next);
      return {value:view(next,owner),start:next.state==="active" && !!next.requested};
    });
    if (result.error) throw new HttpError(409,result.error);
    await cleanup(result.clearId);
    if (result.start) {
      await kick().catch(()=>{});
      return view(await current(),owner);
    }
    return result.value;
  }

  async function pair(code) {
    if (!genuine("pair",code)) return stopped;
    return transaction((s,save,ms)=>{
      if (s.state!=="pending" || s.pair!==digest(code)) return stopped;
      const token=ticket("pull"), pin=String(randomInt(1000000)).padStart(6,"0");
      const {pair,...rest}=s;
      save({...rest,state:"paired",token:digest(token),pin:mac("pin",s.revision+pin).toString("hex"),
        attempts:0,lastSeen:ms});
      return {ok:true,token,pin};
    });
  }

  async function sync(body) {
    const {op,token,id,index,hashes}=body;
    if (op==="pair") return pair(body.pairCode);
    // 서버 보호 설정이 잠시 달라졌더라도 사용자 측 예약 자체를 삭제하지 않는다.
    if (!genuine("pull",token)) return genuine("pair",token) ? stopped : failed;
    const tag=digest(token);
    const matches=s=>s.state==="active" && s.token===tag && s.job?.state==="ready" && s.job.id===id;
    if (op==="next") {
      const seen=await transaction((s,save,ms)=>{
        if (s.token!==tag) return null;
        if (ms-s.lastSeen>=60000) save({...s,lastSeen:ms});
        return s;
      });
      if (!seen) return stopped;
      if (seen.state!=="active") return {ok:true,job:null};
      await kick(false,tag);
      const s=await current(), j=s.job;
      if (s.token!==tag) return stopped;
      const job=s.state==="active" && j?.state==="ready" ?
        {id:j.id,year:j.year,snapId:j.snapId,parts:j.parts} : null;
      if (job && !await canDeliver(s)) return stopped;
      return {ok:true,job};
    }
    if (!validId(id)) return failed;
    if (op==="part") {
      const s=await current();
      if (!matches(s)) return s.token===tag ? failed : stopped;
      if (!Number.isSafeInteger(index) || index<0 || index>=s.job.parts.length) return failed;
      if (!await canDeliver(s)) return stopped;
      const data=await read(db,id,index,s.job.parts[index]);
      return matches(await current()) ? {ok:true,data} : failed;
    }
    if (!["done","failed"].includes(op)) return failed;
    const result=await transaction((s,save,ms)=>{
      if (!matches(s)) return s.token===tag ? failed : stopped;
      const j=s.job;
      if (op==="failed") {
        save({...s,job:{...j,failures:(j.failures||0)+1},
          last:progress("failed",j,ms,problems.get(body.reason)||problems.get("save"))});
      } else {
        if (!Array.isArray(hashes) || j.parts.length!==hashes.length ||
            !j.parts.every((part,i)=>part.sha256===hashes[i])) return failed;
        save({...s,job:null,completed:j.snapId,cursor:j.at,
          missed:s.missed?.snapId===j.snapId ? null : s.missed||null,last:progress("complete",j,ms)});
      }
      return {ok:true};
    });
    if (op==="done" && result.ok) await cleanup(id);
    return result;
  }

  // 게시 도중 해제·일시 정지가 겹치면 임시 문서만 회수한다. 원본과 기존 Drive 파일은 유지한다.
  async function abandon(id,state) {
    const removed=await transaction((s,save,ms)=>{
      if (s.job?.id!==id || s.job.state!==state) return false;
      const retry={snapId:s.job.snapId,count:(s.job.attempt||0)+1};
      const skip=retry.count>=3;
      const last=progress("failed",s.job,ms,skip ? "준비에 세 번 실패했습니다. 해당 회차는 사이트에서 확인하세요." : preparation);
      save({...s,job:null,last,requested:skip ? "" : retry.snapId,retry:skip ? null : retry,
        ...(skip && {cursor:s.job.at,missed:{snapId:s.job.snapId,at:s.job.at}})});
      return true;
    });
    if (removed) await cleanup(id);
  }
  async function worker(run) {
    const claim=await transaction((s,save,ms)=>{
      const j=s.job;
      if (s.state!=="active" || j?.state!=="queued" || j.id!==run.token ||
          new Date(j.started).toISOString()!==run.started) return null;
      save({...s,job:{...j,state:"running",started:ms}});
      return s;
    });
    if (!claim) return;
    const {id,snapId}=claim.job;
    const running=s=>s.state==="active" && s.job?.id===id && s.job.state==="running";
    try {
      const key=keyOf(claim);
      if (digest(key)!==claim.keyCheck) throw new Error();
      const file=await stage(db,{id,snapId,key,check:async()=>running(await current())});
      const published=await transaction((s,save,ms)=>{
        if (!running(s)) return false;
        const job={...s.job,...file,state:"ready"};
        save({...s,job,last:progress("ready",job,ms)});
        return true;
      });
      if (!published) await abandon(id,"running");
    } catch {
      // 최종 확정 응답만 유실됐다면 이미 게시된 암호문을 지우지 않는다.
      await abandon(id,"running");
    }
  }
  async function kick(inline=false,tag) {
    const claim=await transaction(async (s,save,ms,tx)=>{
      if (s.state!=="active" || (tag && s.token!==tag)) return;
      if (keyChanged(s)) return;
      const old=s.job;
      if (old?.state==="ready") {
        if (ms-old.started<7*86400000 && !(old.failures>=3)) return;
      } else if (old && ms-old.started<(old.state==="running" ? 16 : 5)*60000) return;
      const rows=scheduled(await tx.get(index),ms);
      // 계속 실패하는 파일이 다음 예약분의 저장까지 막지 않도록 한다.
      const finished=old?.state==="ready";
      if (finished) {
        const expired=ms-old.started>=7*86400000;
        if (!expired && !rows.some(r=>Date.parse(r.at)>Math.max(s.since,old.at))) return;
        s={...s,job:null,cursor:old.at,missed:{snapId:old.snapId,at:old.at},
          last:progress("failed",old,ms,expired ? "전송 기한이 지났습니다." : "저장에 실패했습니다.")};
      }
      const wanted=finished ? "" : old?.snapId||s.requested;
      const row=rows.find(r=>r.id===wanted) ||
        rows.find(r=>Date.parse(r.at)>Math.max(s.since,s.cursor||0));
      if (!row) {
        if (finished) save(s);
        else if (wanted) save({...s,job:null,requested:"",last:progress("failed",{snapId:wanted},ms,"해당 회차의 보관 기간이 지났습니다.")});
        return {old:old?.id};
      }
      const attempt=s.retry?.snapId===row.id ? s.retry.count : 0;
      const job={id:random(),attempt,snapId:row.id,at:Date.parse(row.at),started:ms,state:"queued"};
      save({...s,requested:"",retry:null,job,last:progress("preparing",job,ms)});
      return {old:old?.id,run:{token:job.id,started:new Date(ms).toISOString(),scheduled:true}};
    });
    await cleanup(claim?.old);
    const run=claim?.run;
    if (!run) return;
    if (inline) return worker(run);
    try {
      const response=await request(destination,{method:"POST",redirect:"error",signal:AbortSignal.timeout(7000),
        headers:{"content-type":"application/json"},body:JSON.stringify(issueJob(run,signingKey))});
      if (response.status!==202) throw new Error();
    } catch {
      await abandon(run.token,"queued");
    }
  }
  return {action,sync,kick,worker,verifyFile,verify:body=>verifyJob(body,signingKey,now())};
}
