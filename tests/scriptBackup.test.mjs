import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { scriptBackup } from "../netlify/lib/scriptBackup.mjs";
import { digest } from "../netlify/lib/driveConnection.mjs";
import { sealBundle, unsealBundle } from "../src/driveCodec.js";

const first={id:"20261219-1200-00000-aabbccddeeff",at:"2026-12-19T03:00:00.000Z",
  count:1,manifestSha256:"a".repeat(64),scheduled:true};
const second={...first,id:"20261219-1800-00000-aabbccddeeff",at:"2026-12-19T09:00:00.000Z"};
const sample=r=>({site:"kdtime",version:1,year:2026,exportedAt:r.at,snapId:r.id,
  data:{kd_staff_notices:["가상 자료"]},count:1});

function fixture() {
  const f={ms:Date.parse(first.at)+60000,rows:[first],saved:{},files:new Map(),sent:[],cleared:[]};
  const db={
    collection:name=>({doc:id=>({id,async get(){
      if (name==="kd_auth" && id==="script_backup_v1") return {data:()=>structuredClone(f.saved)};
      assert.equal(name,"kd_timetable_kv");
      assert.equal(id,"__snapindex__v2");
      const value=JSON.stringify(f.rows);
      return {exists:true,data:()=>({value,sha256:digest(value)})};
    }})}),
    runTransaction(fn) {
      const run=async()=>fn({get:r=>r.get(),set:(r,s)=>{assert.equal(r.id,"script_backup_v1");f.saved=structuredClone(s);}});
      return f.lock=Promise.resolve(f.lock).then(run,run);
    },
  };
  const master=randomBytes(32).toString("hex");
  f.rotated=()=>scriptBackup(db,{master:randomBytes(32).toString("hex"),now:()=>f.ms});
  const service=scriptBackup(db,{master,now:()=>f.ms,authorized:async()=>!f.revoked,
    collect:async (_db,id)=>f.collect ? f.collect(id) : sample(f.rows.find(r=>r.id===id)),
    request:async (url,opts)=>{
      const body=JSON.parse(opts.body);
      f.sent.push(body);
      if (f.refuse) throw new Error();
      if (!f.delay) await service.worker(service.verify(body));
      return {status:202};
    },
    stage:async (_db,{id,snapId,key,check})=>{
      if (f.onStage) await f.onStage(snapId);
      assert.ok(await check());
      const bytes=await sealBundle(sample(f.rows.find(r=>r.id===snapId)),key);
      f.files.set(id,bytes);
      return {year:2026,count:1,parts:[{size:bytes.length,sha256:digest(bytes)}]};
    },
    read:async (_db,id)=>{const bytes=f.files.get(id);if (f.onRead) await f.onRead();return Buffer.from(bytes).toString("base64");},
    clear:async (_db,id)=>{f.files.delete(id);f.cleared.push(id);},
  });
  f.call=body=>["pair","next","part","done","failed"].includes(body.op) ?
    service.sync(body) : service.action("test-admin",{session:"test-session",workYear:2026,...body});
  return Object.assign(f,service);
}

const initial={op:"begin",revision:""};
const status={op:"status"};
async function setup(f) {
  const {pairCode,recoveryKey,revision}=await f.call(initial);
  const {token,pin}=await f.call({op:"pair",pairCode});
  return {pairCode,recoveryKey,revision,token,pin,activate:{op:"activate",pin,revision,authorized:true,keySaved:true}};
}
async function active(f,includeLatest=false) {
  const start=await setup(f);
  const state=await f.call({...start.activate,includeLatest});
  assert.equal(state.state,"active");
  return {...start,revision:state.revision,next:{op:"next",token:start.token}};
}

test("관리자·연결 세션·회차가 맞고 키 보관과 승인을 확인할 때만 시작한다",async()=>{
  const f=fixture();
  const {pairCode,recoveryKey,token,activate,revision}=await setup(f);
  const publicState=await f.call(status);
  assert.equal(publicState.state,"paired");
  assert.equal((await f.action("another",status)).mine,false);
  await assert.rejects(f.action("another",{op:"cancel",revision}),{status:403});
  for (const change of [{authorized:false},{keySaved:false},{session:"expired"},{workYear:2027},{revision:""}])
    await assert.rejects(f.call({...activate,...change}));
  for (const secret of [pairCode,recoveryKey,token,"test-session","test-admin"]) {
    assert.ok(!JSON.stringify(f.saved).includes(secret));
    assert.ok(!JSON.stringify(publicState).includes(secret));
  }
  assert.notEqual(f.saved.pin,activate.pin);
  assert.equal((await f.call({op:"pair",pairCode})).stop,true);
  assert.equal((await f.call({op:"next",token:pairCode})).stop,true);
  assert.equal((await f.call({op:"next",token})).job,null);
  await f.kick(true);
  assert.equal(f.files.size,0);
  const on=await f.call(activate);
  assert.notEqual(on.revision,revision);
  await assert.rejects(f.call(activate));
  assert.equal((await f.call({op:"next",token})).job,null);
});
test("동시 발급과 페어링은 한 번만 성공하며 취소·기한 경과·확인 번호 5회 오류 시 폐기한다",async()=>{
  const f=fixture();
  const results=await Promise.allSettled([f.call(initial),f.call(initial)]);
  assert.equal(results.filter(r=>r.status==="fulfilled").length,1);
  const {pairCode,revision}=results.find(r=>r.value).value;
  const pairs=await Promise.all([1,2].map(()=>f.call({op:"pair",pairCode})));
  assert.equal(pairs.filter(r=>r.ok).length,1);
  await f.call({op:"cancel",revision});
  assert.equal((await f.call({op:"next",token:pairs.find(r=>r.ok).token})).stop,true);
  const old=await setup(f);
  f.ms+=15*60000;
  assert.equal((await f.call(status)).state,"off");
  await assert.rejects(f.call(old.activate));
  const {activate,token,pin}=await setup(f);
  for (let i=0;i<5;i++)
    await assert.rejects(f.call({...activate,pin:pin==="123456" ? "123457":"123456"}),{status:409});
  assert.equal((await f.call(status)).state,"off");
  assert.equal((await f.call({op:"next",token})).stop,true);
});
test("자동 처리에서 수동·이전 회차는 건너뛰고 승인한 예약 자료만 한 번 봉인한다",async()=>{
  const f=fixture();
  const {next,recoveryKey,token,revision}=await active(f);
  f.ms=Date.parse(second.at)+1000;
  f.rows.unshift({...second,scheduled:false});
  await f.kick(true);
  assert.equal((await f.call(next)).job,null);
  f.rows[0]=second;
  await Promise.all([f.kick(true),f.kick(true)]);
  const {job}=await f.call(next);
  assert.equal(job.snapId,second.id);
  assert.equal(f.files.size,1);
  const {id,parts}=job;
  const part={op:"part",token,id,index:0};
  for (const change of [{index:1},{index:-1},{index:0.01},{id:"x".repeat(43)},{token:"n".repeat(43)}])
    assert.equal((await f.call({...part,...change})).ok,false);
  const bytes=Buffer.from((await f.call(part)).data,"base64");
  assert.equal(digest(bytes),parts[0].sha256);
  assert.deepEqual((await unsealBundle(bytes,recoveryKey)).bundle,sample(second));
  const done={op:"done",token,id,hashes:[digest(bytes)]};
  for (const hashes of [[],["x"],null,[digest(bytes),"x"]])
    assert.equal((await f.call({...done,hashes})).ok,false);
  assert.equal(f.files.size,1);
  assert.ok((await f.call(done)).ok);
  assert.equal(f.files.size,0);
  assert.equal((await f.call(done)).ok,false);
  assert.equal((await f.call(next)).job,null);
  assert.equal((await f.call(status)).last.state,"complete");
  await assert.rejects(f.call({op:"latest",revision}),/이미 백업/);
});
test("전송 실패·일시 정지 후 재개 시 기존 조각을 사용하고 해제 즉시 읽기 권한을 회수한다",async()=>{
  const f=fixture();
  const {token,revision,next}=await active(f,true);
  const {job}=await f.call(next);
  const {id}=job;
  const part={op:"part",token,id,index:0};
  const {data}=await f.call(part);
  await f.call({op:"failed",token,id,reason:"sensitive-provider-message"});
  assert.ok(!JSON.stringify(f.saved).includes("sensitive-provider-message"));
  assert.equal((await f.call(status)).last.state,"failed");
  await f.call({op:"latest",revision});
  assert.deepEqual((await f.call(next)).job,job);
  f.onRead=()=>f.call({op:"pause",revision});
  assert.equal((await f.call(part)).ok,false);
  f.onRead=null;
  assert.equal((await f.call(next)).job,null);
  assert.equal((await f.call(part)).ok,false);
  const resume={op:"resume",revision:(await f.call(status)).revision};
  await assert.rejects(f.call(resume));
  const on=await f.call({...resume,authorized:true});
  assert.equal((await f.call(part)).data,data);
  const stop={op:"disconnect",revision:on.revision};
  await assert.rejects(f.call(stop));
  f.onRead=()=>f.call({...stop,confirm:true});
  assert.equal((await f.call(part)).ok,false);
  assert.equal((await f.call(next)).stop,true);
  assert.equal(f.files.size,0);
  assert.equal((await f.call(status)).state,"off");
});
test("준비 요청 유실·오류·재실행을 구분하고 서명된 현재 작업만 처리한다",async()=>{
  const f=fixture();
  f.refuse=true;
  const {next,token,recoveryKey}=await active(f,true);
  assert.equal((await f.call(status)).last.state,"failed");
  f.refuse=false;
  f.delay=true;
  assert.equal((await f.call(next)).job,null);
  const [old,packet]=f.sent;
  for (const v of [token,recoveryKey,first.id,"test-admin"]) assert.ok(!JSON.stringify(packet).includes(v));
  assert.equal(f.verify({...packet,payload:packet.payload+" "}),null);
  await f.worker(f.verify(old));
  assert.equal(f.files.size,0);
  f.ms+=5*60000;
  assert.equal(f.verify(packet),null);
  await f.call(next);
  const run=f.verify(f.sent.at(-1));
  await Promise.all([f.worker(run),f.worker(run)]);
  assert.equal(f.files.size,1);
  assert.equal((await f.call(next)).job.id,run.token);
  f.ms+=7*86400000;
  assert.equal((await f.call(next)).job,null);
  assert.equal(f.files.size,0);
  assert.match((await f.call(status)).last.error,/기한/);
});
test("정지 중 만들어진 예약분은 재개 후 자동으로 보내지 않는다",async()=>{
  const f=fixture();
  const {revision,next}=await active(f);
  const pause=await f.call({op:"pause",revision});
  f.rows.push(second);
  f.ms=Date.parse(second.at)+1000;
  await f.kick(true);
  await f.call({op:"resume",revision:pause.revision,authorized:true});
  assert.equal((await f.call(next)).job,null);
  assert.equal(f.files.size,0);
});
test("대기 중 백업 준비가 취소되면 완료로 표시하지 않는다",async()=>{
  const f=fixture();
  const {revision,next}=await active(f);
  f.onStage=()=>f.call({op:"disconnect",revision,confirm:true});
  await f.call({op:"latest",revision});
  assert.equal((await f.call(next)).stop,true);
  assert.equal((await f.call(status)).state,"off");
  assert.equal(f.files.size,0);
});
test("서버 보호 설정이 잠시 바뀌면 저장은 차단하고 예약은 보존한다",async()=>{
  const f=fixture();
  const {next}=await active(f,true);
  const other=f.rotated();
  const result=await other.action("test-admin",status);
  assert.equal(result.state,"paused");
  assert.equal(result.keyChanged,true);
  assert.deepEqual(await other.sync(next),{ok:false});
  assert.ok((await f.call(next)).job);
});
test("승인한 관리자의 권한이 사라지면 조각을 건네지 않고 연결을 회수한다",async()=>{
  const f=fixture();
  const {next,token}=await active(f,true);
  const {job}=await f.call(next);
  f.revoked=true;
  assert.equal((await f.call({op:"part",id:job.id,token,index:0})).stop,true);
  assert.equal((await f.call(status)).state,"off");
  assert.equal(f.files.size,0);
});
test("준비나 저장이 계속 실패한 경우 다음 회차는 진행하고 누락 기록은 유지한다",async()=>{
  for (const step of ["prepare","save"]) {
    const f=fixture();
    if (step==="prepare") f.onStage=async id=>{if (id===first.id) throw new Error();};
    const {next,token}=await active(f,true);
    for (let i=0;i<3;i++) {
      const {job}=await f.call(next);
      if (step==="prepare") assert.equal(job,null);
      else await f.call({op:"failed",id:job.id,token,reason:"save"});
    }
    f.rows.unshift(second);
    f.ms=Date.parse(second.at)+1000;
    await f.kick(true);
    const {job}=await f.call(next);
    assert.equal(job.snapId,second.id);
    assert.ok((await f.call({op:"done",id:job.id,token,hashes:job.parts.map(p=>p.sha256)})).ok);
    const state=await f.call(status);
    assert.equal(state.missed.snapId,first.id);
    assert.equal(state.last.state,"complete");
    assert.equal(f.files.size,0);
  }
});

async function inspection(t) {
  const f=fixture();
  t.mock.timers.enable({apis:["Date"],now:f.ms});
  const {revision,token,recoveryKey,next}=await active(f,true);
  const {job}=await f.call(next);
  const data=Buffer.from(f.files.get(job.id)).toString("base64");
  assert.ok((await f.call({op:"done",id:job.id,token,hashes:job.parts.map(p=>p.sha256)})).ok);
  const body={op:"verify",workYear:2026,data,revision};
  const run=(changes={},id="test-admin")=>f.verifyFile(id,{...body,...changes});
  return {f,run,body,token,recoveryKey};
}
test("수신 완료한 파일을 원본과 대조하고 두 번 복원해도 연결·저장 자료는 그대로다",async t=>{
  const {f,run,body,token,recoveryKey}=await inspection(t);
  const state=()=>structuredClone([f.saved,f.rows,f.files,f.sent,f.cleared]);
  const before=state();
  const result=await run();
  assert.deepEqual(result,{ok:true,passed:true,year:2026,exportedAt:first.at,source:"match",sourceCount:1,
    total:1,restored:1,identical:1,normalized:0,different:0,missing:0,empty:0,linked:0,repeated:1,safety:1,issue:""});
  for (const value of [body.data,token,recoveryKey,body.revision,"가상 자료","kd_staff_notices"])
    assert.ok(!JSON.stringify(result).includes(value));
  assert.deepEqual(state(),before);
  const paused=await f.call({op:"pause",revision:body.revision});
  assert.ok((await run({revision:paused.revision})).passed);
  assert.equal(f.saved.state,"paused");
});
test("검사 권한과 연결 상태를 시작과 종료 시점에 확인하고 자동 백업에는 개입하지 않는다",async t=>{
  const {f,run,body,token}=await inspection(t);
  const before=structuredClone(f.saved);
  await assert.rejects(run({},"other"),{status:403});
  await assert.rejects(run({},token),{status:403});
  await assert.rejects(run({op:"latest"}),{status:400});
  for (const change of [{revision:""},{revision:"old"},{workYear:2027}])
    await assert.rejects(run(change),{status:409});
  f.revoked=true;
  await assert.rejects(run(),{status:403});
  assert.deepEqual(f.saved,before);
  f.revoked=false;
  f.collect=()=>{f.revoked=true;return sample(first);};
  await assert.rejects(run(),{status:403});
  assert.deepEqual(f.saved,before);
  f.revoked=false;
  f.collect=async()=>{await f.call({op:"disconnect",revision:body.revision,confirm:true});return sample(first);};
  await assert.rejects(run(),{status:403});
  assert.deepEqual(f.saved,{});
});
test("파일 손상·잘못된 연결·학년도 오류는 원본을 조회하기 전에 차단한다",async t=>{
  const {f,run,body,recoveryKey}=await inspection(t);
  const encode=bytes=>Buffer.from(bytes).toString("base64");
  const corrupt=Buffer.from(body.data,"base64");
  corrupt[corrupt.length-1]^=1;
  let calls=0;
  f.collect=()=>{calls++;return sample(first);};
  for (const data of ["",null,body.data+"    ",body.data.slice(0,-4),encode(corrupt),
      encode(await sealBundle(sample(first),randomBytes(32).toString("hex"))),
      encode(await sealBundle(sample(second),recoveryKey))])
    await assert.rejects(run({data}),{status:422});
  await assert.rejects(run({data:"A".repeat(4*1024*1024+4)}),{status:413});
  f.saved.keyCheck="";
  await assert.rejects(run(),{status:409});
  assert.equal(calls,0);
});
test("원본이 다르거나 조회할 수 없으면 임시 복원에 성공해도 전체 통과로 표시하지 않는다",async t=>{
  const {f,run}=await inspection(t);
  f.collect=()=>({...sample(first),data:{kd_staff_notices:["다른 값"]}});
  for (const expected of ["different","unavailable","missing"]) {
    if (expected==="unavailable") f.collect=()=>{throw new Error("비공개");};
    if (expected==="missing") f.rows=[second];
    const result=await run();
    assert.equal(result.passed,false);
    assert.equal(result.restored,1);
    assert.equal(result.source,expected);
    assert.doesNotMatch(JSON.stringify(result),/비공개|다른 값|가상 자료/);
  }
});
