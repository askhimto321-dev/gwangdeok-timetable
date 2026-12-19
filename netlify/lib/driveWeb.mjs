// 서버 전용 저장소의 앱 설정과 Google 동의 결과를 분리한다. 웹 연결을 확정하기 전에는
// 예약 작업이 임시 토큰이나 복구 키를 사용할 수 없다.
import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";
import { env } from "./env.mjs";
import { HttpError, secret } from "./kdServer.mjs";
import { digest, driveSettings, connectDrive } from "./driveConnection.mjs";
import { REDIRECT_URI, googleConsentUrl, parseWebClient, grantDrive, revokeDrive } from "./googleDriveGrant.mjs";
import { jobActive } from "../../src/snapshotSchedule.js";
import { schoolYearAt } from "../../src/yearScope.js";

const STORE = "drive_web_v1";
const COOKIE = "__Host-kdtDrive";
const TTL = 10*60*1000;
const random = () => randomBytes(32).toString("base64url");
const timeError = () => new HttpError(409,"연결 요청이 만료되었거나 다른 창에서 변경됐습니다. 다시 연결하세요.");
const denied = () => new HttpError(403,"전용 앱을 등록하거나 연결한 관리자 계정으로 진행하세요.");
const clientError = () => new HttpError(409,"백업 전용 구글 웹 앱 설정을 먼저 등록하세요.");
const cookie = (value,seconds) => COOKIE+"="+value+"; Secure; HttpOnly; SameSite=Lax; Path=/; Max-Age="+seconds;
const userId = id => digest("kd-drive-owner-v1:"+id);
const mask = email => {
  const [name,domain]=email.split("@");
  return name.slice(0,Math.min(2,Math.max(1,name.length-1)))+"***@"+domain;
};
const revisionOf=data=>data.linked ? digest(data.linked.version) : "";
function requireCurrent(data,ctx) {
  if (revisionOf(data)!==ctx.revision) throw timeError();
}
const appFingerprint = app => digest(JSON.stringify([app.client,app.secret]));

// 서버의 로그인 서명과 별도 용도로 키를 파생한다. 암호화 전용 환경 변수가 있으면 우선한다.
function vault(master) {
  if (typeof master!=="string" || master.length<24) throw new HttpError(503,"서버의 드라이브 보호 설정을 확인하세요.");
  const key=hkdfSync("sha256",master,"KDTIME/drive/v1","web-credentials",32);
  const aad=Buffer.from("kd_auth/"+STORE);
  return {
    seal(value) {
      const iv=randomBytes(12);
      const cipher=createCipheriv("aes-256-gcm",key,iv);
      cipher.setAAD(aad);
      const data=Buffer.concat([cipher.update(JSON.stringify(value),"utf8"),cipher.final()]);
      return {v:1,box:Buffer.concat([iv,cipher.getAuthTag(),data]).toString("base64")};
    },
    open(doc) {
      if (!doc.exists) return {};
      try {
        const {v,box}=doc.data();
        if (v!==1 || !box) throw new Error();
        const buf=Buffer.from(box,"base64");
        const decipher=createDecipheriv("aes-256-gcm",key,buf.subarray(0,12));
        decipher.setAAD(aad);
        decipher.setAuthTag(buf.subarray(12,28));
        return JSON.parse(Buffer.concat([decipher.update(buf.subarray(28)),decipher.final()]).toString("utf8"));
      } catch {
        throw new HttpError(503,"기존 드라이브 연결을 확인하지 못했습니다. 서버의 키 설정을 확인하세요. 기존 연결은 변경하지 않았습니다.");
      }
    },
  };
}

function serverClient(get) {
  const client=get("KDTIME_DRIVE_WEB_CLIENT_ID"), clientSecret=get("KDTIME_DRIVE_WEB_CLIENT_SECRET");
  if (!client && !clientSecret) return null;
  return parseWebClient({client_id:client,client_secret:clientSecret,redirect_uris:[REDIRECT_URI]});
}

function linkedSettings(app,connection) {
  if (!app || connection.app!==appFingerprint(app)) throw new HttpError(409,"등록한 구글 앱 설정이 변경되었습니다. 기존 앱 설정을 확인하세요.");
  const {key,folderId,refresh,version}=connection;
  const cfg=driveSettings(name=>({
    KDTIME_DRIVE_FOLDER_ID:folderId,KDTIME_DRIVE_BACKUP_KEY:key,KDTIME_DRIVE_REFRESH_TOKEN:refresh,
    KDTIME_DRIVE_OAUTH_CLIENT_ID:app.client,KDTIME_DRIVE_OAUTH_CLIENT_SECRET:app.secret,
  })[name]);
  if (!cfg.configured || !version) throw clientError();
  return {...cfg,web:true,binding:digest(cfg.binding+"."+version)};
}

// 단일 전용 폴더를 사용한다. 다른 관리자, 다른 로그인 세션이나 먼저 열어 둔 창에서
// 진행 중인 연결을 가로채거나 새 계정으로 덮어쓸 수 없게 한다.
export function driveWeb(db,{
  get=env,master=get("KDTIME_DRIVE_ENCRYPTION_KEY")||secret(),now=Date.now,request=fetch,
  grant=grantDrive,connect=connectDrive,revoke=revokeDrive,
}={}) {
  const collection=db.collection("kd_auth"), ref=collection.doc(STORE), jobs=collection.doc("drive_backup_v1");
  const {seal,open}=vault(master);
  const legacy=driveSettings(get);
  const external=serverClient(get);
  const clientOf=data=>external || data.client;
  const write=(tx,data)=>tx.set(ref,seal(data));
  const transact=fn=>db.runTransaction(async tx=>fn(open(await tx.get(ref)),tx));
  function assertOwner(data,owner) {
    if (legacy.configured) throw new HttpError(409,"서버에서 관리 중인 드라이브 설정을 먼저 확인하세요.");
    if (data.owner && data.owner!==owner) throw denied();
  }
  function pendingOf(data,ctx) {
    const p=data.pending;
    assertOwner(data,ctx.owner);
    if (!p || !clientOf(data) || p.app!==appFingerprint(clientOf(data)) ||
        p.operator!==ctx.owner || p.session!==ctx.session || p.ticket!==ctx.ticket ||
        p.year!==schoolYearAt(now()) || now()>=p.until) throw timeError();
    return p;
  }
  function settings(data) {
    if (data.linked) return linkedSettings(clientOf(data),data.linked);
    return legacy;
  }
  const load=async()=>open(await ref.get());
  async function profile(adminId) {
    const data=await load();
    const cfg=settings(data);
    const mine=!data.owner || data.owner===userId(adminId);
    const web={revision:revisionOf(data),ready:!!clientOf(data),linked:!!data.linked,env:!!external,
      account:data.linked && mine ? mask(data.linked.email) : "",mine,
      clientOwned:mine,legacy:legacy.configured && !data.linked,redirectUri:REDIRECT_URI};
    return {cfg,web};
  }

  async function register(ctx,web) {
    const parsed=parseWebClient(web);
    await transact((data,tx)=>{
      assertOwner(data,ctx.owner);
      if (external || data.linked) throw new HttpError(409,"현재 연결한 앱은 교체할 수 없습니다.");
      write(tx,{client:parsed,owner:ctx.owner});
    });
  }
  async function begin(ctx) {
    const state=random(), verifier=random(), ticket=random(), browser=random();
    const url=await transact((data,tx)=>{
      assertOwner(data,ctx.owner);
      requireCurrent(data,ctx);
      const client=clientOf(data);
      if (!client) throw clientError();
      if (data.linked) linkedSettings(client,data.linked);
      const prev=data.pending;
      if (prev && prev.until>now() && prev.operator!==ctx.owner) throw timeError();
      data.pending={stage:"consent",verifier,operator:ctx.owner,session:ctx.session,ticket:digest(ticket),
        app:appFingerprint(client),state:digest(state),browser:digest(browser),year:schoolYearAt(now()),until:now()+TTL};
      write(tx,data);
      return googleConsentUrl({client:client.client,state,verifier});
    });
    return {value:{url,ticket},headers:{"set-cookie":cookie(browser,TTL/1000)}};
  }

  // 콜백은 임시 코드 한 개만 저장한다. 원래 탭에서 관리자 권한을 다시 확인한 뒤에 교환한다.
  async function callback(req) {
    const url=new URL(req.url), q=url.searchParams;
    const browser=(req.headers.get("cookie")||"").split(/;\s*/).find(s=>s.startsWith(COOKIE+"="))?.slice(COOKIE.length+1);
    if (req.method!=="GET" || url.origin+url.pathname!==REDIRECT_URI || !browser ||
        q.getAll("state").length!==1 || !q.get("state") || q.getAll("code").length>1) throw timeError();
    const code=q.get("code");
    const ok=!q.has("error") && !!code && code.length<=4096;
    return transact((data,tx)=>{
      const p=data.pending;
      if (!p || p.stage!=="consent" || p.until<=now() || p.year!==schoolYearAt(now()) ||
          p.state!==digest(q.get("state")) || p.browser!==digest(browser)) throw timeError();
      if (ok) p.code=code;
      p.stage=ok?"received":"denied";
      delete p.browser;
      delete p.state;
      write(tx,data);
      return {ok,cookie:cookie("",0)};
    });
  }

  async function cancel(ctx) {
    await transact((data,tx)=>{
      pendingOf(data,ctx);
      delete data.pending;
      write(tx,data);
    });
  }

  function prepared(p,renewal) {
    return {pending:false,account:mask(p.next.email),recoveryKey:p.next.key,folderName:p.next.folderName,renewal};
  }
  async function finish(ctx) {
    const result=await transact((data,tx)=>{
      const p=pendingOf(data,ctx);
      if (p.stage==="ready") return prepared(p,!!data.linked);
      if (p.stage==="denied") {
        delete data.pending;
        write(tx,data);
        return {denied:true};
      }
      if (p.stage!=="received") return {pending:true};
      const args={...clientOf(data),code:p.code,verifier:p.verifier,
        previous:data.linked ? {ownerId:data.linked.ownerId,folderId:data.linked.folderId} : null};
      delete p.code;
      delete p.verifier;
      p.stage="exchanging";
      write(tx,data);
      return {args};
    });
    if (result.denied) throw new HttpError(400,"구글 동의가 취소되었습니다. 기존 백업 설정은 유지됩니다.");
    if (!result.args) return result;
    try {
      const grantInfo=await grant(result.args,request);
      return await transact((data,tx)=>{
        const p=pendingOf(data,ctx);
        if (p.stage!=="exchanging" || (data.linked && (data.linked.ownerId!==grantInfo.ownerId ||
            data.linked.folderId!==grantInfo.folderId))) throw timeError();
        p.next={...grantInfo,app:p.app,key:data.linked?.key || randomBytes(32).toString("hex"),version:random()};
        linkedSettings(clientOf(data),p.next);
        p.stage="ready";
        write(tx,data);
        return prepared(p,!!data.linked);
      });
    } catch (err) {
      await cancel(ctx).catch(()=>{});
      if (err instanceof HttpError) throw err;
      throw new HttpError(502,"구글 연결을 완료하지 못했습니다. 다시 시도하세요.");
    }
  }

  async function activate(ctx,body) {
    if (body.authorized!==true || body.keySaved!==true || typeof body.automatic!=="boolean")
      throw new HttpError(400,"복구 키 보관과 개인 계정 저장 승인을 먼저 확인하세요.");
    const prior=await load();
    const pending=pendingOf(prior,ctx);
    if (pending.stage!=="ready") throw timeError();
    const cfg=linkedSettings(clientOf(prior),pending.next);
    const folder=await (await connect(cfg,request)).check();
    if (folder.shared!==false || folder.name!==pending.next.folderName) throw new HttpError(409,"전용 폴더 이름과 공유 상태를 다시 확인하세요.");
    await transact(async(data,tx)=>{
      const p=pendingOf(data,ctx);
      if (p.stage!=="ready" || pending.next.version!==p.next.version) throw timeError();
      const previous=(await tx.get(jobs)).data()||{};
      if (jobActive(previous.last,now())) throw new HttpError(409,"실행 중인 백업이 끝난 뒤 연결을 확정하세요.");
      data.linked=p.next;
      data.owner=ctx.owner;
      delete data.pending;
      write(tx,data);
      tx.set(jobs,{enabled:true,web:true,binding:cfg.binding,folderName:folder.name,
        automatic:body.automatic,excel:false,authorizedAt:new Date(now()).toISOString(),last:null});
    });
  }

  async function disconnect(ctx,body) {
    if (body.confirm!==true) throw new HttpError(400,"드라이브 연결 해제를 확인하세요.");
    const refresh=await transact((data,tx)=>{
      assertOwner(data,ctx.owner);
      requireCurrent(data,ctx);
      if (!data.linked) throw timeError();
      const token=data.linked.refresh;
      delete data.pending;
      delete data.linked;
      if (external) delete data.owner;
      write(tx,data);
      tx.set(jobs,{enabled:false});
      return token;
    });
    return {revoked:await revoke(refresh,request).catch(()=>false)};
  }

  async function action(adminId,body) {
    if (!adminId || typeof body.session!=="string" || !body.session) throw denied();
    const ctx={owner:userId(adminId),revision:body.revision??"",session:digest(body.session),
      ticket:typeof body.ticket==="string" && body.ticket.length===43 ? digest(body.ticket) : ""};
    switch(body.op) {
      case "register": await register(ctx,body.web); break;
      case "begin": return begin(ctx);
      case "finish": return {value:await finish(ctx)};
      case "cancel": await cancel(ctx); return {value:{cancelled:true}};
      case "activate": await activate(ctx,body); break;
      case "disconnect": return {status:await disconnect(ctx,body)};
      default: throw new HttpError(400,"드라이브 연결 작업을 확인하세요.");
    }
    return {status:{}};
  }
  async function active() {
    const data=await load();
    // 중간에 창을 닫은 경우에도 임시 자격 증명을 다음 정기 점검에서 정리한다.
    if (data.pending?.until<=now()) await transact((latest,tx)=>{
      if (latest.pending?.until<=now()) { delete latest.pending; write(tx,latest); }
    }).catch(()=>{ /* 정리는 다음 회차에도 시도하며, 만료된 동의로는 연결할 수 없다. */ });
    return settings(data);
  }
  return {action,callback,profile,active};
}

export const activeDriveSettings=db=>driveWeb(db).active();
