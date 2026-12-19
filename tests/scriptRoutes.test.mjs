import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { scriptHandler, config as adminRoute } from "../netlify/functions/backup-script.mjs";
import { scriptSyncHandler, config as syncRoute } from "../netlify/functions/backup-script-sync.mjs";
import { scriptBackgroundHandler, config as workerRoute } from "../netlify/functions/script-backup-background.mjs";
import { HttpError } from "../netlify/lib/kdServer.mjs";
import { scriptBackup } from "../netlify/lib/scriptBackup.mjs";
import { schoolYearAt } from "../src/yearScope.js";

const site="https://kdtime.netlify.app", preview="https://preview.example.invalid";
const workerPath="/.netlify/functions/script-backup-background";
const adminBody={op:"status",session:"demo",workYear:schoolYearAt()};
const request=(path,{url=site,method="POST",type="application/json; charset=UTF-8",
  origin=path===adminRoute.path ? site : null,body=adminBody,raw=JSON.stringify(body),headers={}}={})=>
  new Request(url+path,{method,headers:{"content-type":type,...(origin ? {origin} : {}),...headers},
    ...(method==="GET" ? {} : {body:raw})});
async function read(response,status) {
  assert.equal(response.status,status);
  assert.equal(response.headers.get("cache-control"),"no-store");
  assert.match(response.headers.get("content-type"),/^application\/json/);
  return response.json();
}
function fixture() {
  const calls=[],db={};
  const backup={
    action:async(id,body)=>{calls.push(["action",id,body]);return {ok:true,state:"off"};},
    sync:async body=>{calls.push(["sync",body]);return {ok:true,data:"AA=="};},
    verify:body=>{calls.push(["verify",body]);return body.mac==="demo" ? {token:"verified"} : null;},
    worker:async job=>{calls.push(["worker",job]);},
  };
  const options={
    authenticate:async session=>{
      calls.push(["auth",session]);
      if (session==="expired") throw new HttpError(401,"다시 로그인하세요.");
      return {kind:"teacher",id:"one",extras:session==="demo" ? [{kind:"admin",id:"two"}] : []};
    },
    store:()=>({db}),
    service:value=>{assert.equal(value,db);return backup;},
  };
  return {calls,backup,options,
    admin:opts=>scriptHandler(options)(request(adminRoute.path,opts)),
    sync:opts=>scriptSyncHandler(options)(request(syncRoute.path,opts)),
    background:opts=>scriptBackgroundHandler(options)(request(workerPath,opts)),
  };
}

test("운영 주소의 POST JSON만 허용하고 세 요청 모두 실제 바이트 크기를 제한한다",async()=>{
  assert.deepEqual(adminRoute,{path:"/api/backup/script"});
  assert.deepEqual(syncRoute,{path:"/api/backup/script-sync"});
  assert.deepEqual(workerRoute,{background:true});
  const {admin,sync,background,calls}=fixture();
  for (const [opts,status] of [
    [{method:"GET"},405],[{url:preview},403],[{url:site.replace("https:","http:")},403],
    [{type:"text/plain"},415],[{raw:"{"},400],[{raw:"null"},400],[{raw:"[]"},400],
    [{headers:{"content-length":"999999"}},413],[{body:{data:"한".repeat(12000)}},413],
  ]) {
    assert.equal((await read(await admin(opts),status)).ok,false);
    assert.deepEqual(await read(await sync(opts),status),{ok:false});
    assert.equal(await background(opts),undefined);
  }
  for (const origin of [null,"null",preview,site+".example.invalid"])
    assert.equal((await read(await admin({origin}),403)).ok,false);
  assert.deepEqual(calls,[]);
});

test("요청에 넣은 관리자 ID는 무시하고 해당 학년도 세션에서 검증한 관리자 역할만 사용한다",async()=>{
  const {admin,calls,options}=fixture();
  const call=async(patch,status)=>read(await admin({body:{...adminBody,...patch}}),status);
  for (const session of ["","   ",null,7,{}]) assert.equal((await call({session},401)).ok,false);
  assert.deepEqual(calls,[]);
  assert.equal((await call({session:"expired"},401)).ok,false);
  assert.equal((await call({session:"teacher",kind:"admin",id:"forged"},403)).ok,false);
  assert.equal((await call({workYear:adminBody.workYear-1},409)).ok,false);
  assert.ok(calls.every(([name])=>name==="auth"));
  assert.deepEqual(await call({id:"forged"},200),{ok:true,state:"off"});
  assert.deepEqual(calls.at(-1),["action","two",{...adminBody,id:"forged"}]);
  options.authenticate=async()=>({kind:"admin",id:"direct"});
  await call({},200);
  assert.deepEqual(calls.at(-1),["action","direct",adminBody]);
  options.authenticate=async()=>({kind:"admin"});
  assert.equal((await call({},401)).ok,false);
});

test("관리자 요청과 스크립트 요청을 연결해 일회용 코드 발급부터 승인·연결 해제까지 확인한다",async()=>{
  const {admin,sync,options}=fixture();
  let state;
  const db={
    collection:()=>({doc:()=>({get:async()=>({data:()=>structuredClone(state)})})}),
    runTransaction:fn=>fn({get:ref=>ref.get(),set:(_,s)=>{state=structuredClone(s);}}),
  };
  const master=randomBytes(32).toString("hex");
  options.store=()=>({db});
  options.service=store=>scriptBackup(store,{master});
  const call=async(op,patch={})=>read(await admin({body:{...adminBody,op,...patch}}),200);
  const send=async body=>read(await sync({body}),200);
  const setup=await call("begin",{revision:""});
  assert.equal(setup.state,"pending");
  const pair={op:"pair",pairCode:setup.pairCode};
  const grant=await send(pair);
  assert.equal(grant.ok,true);
  assert.deepEqual(await send(pair),{ok:false,stop:true});
  const status=await call("status");
  assert.equal(status.state,"paired");
  for (const value of [setup.pairCode,setup.recoveryKey,grant.token])
    assert.equal(JSON.stringify(status).includes(value),false);
  const active=await call("activate",{revision:status.revision,pin:grant.pin,keySaved:true,authorized:true});
  assert.equal(active.state,"active");
  assert.equal((await call("disconnect",{revision:active.revision,confirm:true})).state,"off");
  assert.deepEqual(await send({op:"next",token:grant.token}),{ok:false,stop:true});
});

test("Apps Script는 Origin 없이 접속하고 중단 신호와 재시도 응답을 구분한다",async()=>{
  const {sync,calls,backup}=fixture();
  const body={op:"part",index:0,token:"demo"};
  assert.deepEqual(await read(await sync({body}),200),{ok:true,data:"AA=="});
  assert.deepEqual(calls,[["sync",body]]);
  for (const stop of [false,true]) {
    backup.sync=async()=>({ok:false,stop,error:"내부 오류"});
    assert.deepEqual(await read(await sync({body}),200),stop ? {ok:false,stop:true} : {ok:false});
  }
});

test("백그라운드 작업은 서명 검증기가 반환한 작업만 실행한다",async()=>{
  const {background,calls}=fixture();
  const bad={mac:"wrong"},valid={mac:"demo",token:"untrusted"};
  await background({body:bad});
  await background({body:valid});
  assert.deepEqual(calls,[["verify",bad],["verify",valid],["worker",{token:"verified"}]]);
});

test("인증·저장소·작업 예외가 생겨도 요청이나 내부 예외를 응답·로그에 노출하지 않는다",async t=>{
  const {admin,sync,background,backup,options}=fixture();
  const logs=["log","warn","error"].map(name=>t.mock.method(console,name,()=>{}));
  const fail=()=>{throw new Error("모의 비밀값");};
  backup.action=async()=>{throw new HttpError(409,"연결 상태를 다시 확인하세요.");};
  assert.deepEqual(await read(await admin(),409),{ok:false,error:"연결 상태를 다시 확인하세요."});
  backup.action=backup.worker=backup.sync=fail;
  for (const change of [()=>{},()=>{backup.verify=fail;},()=>{options.store=fail;},()=>{options.authenticate=fail;}]) {
    change();
    const result=await read(await admin(),502);
    assert.equal(result.ok,false);
    assert.doesNotMatch(JSON.stringify(result),/모의 비밀값/);
    assert.deepEqual(await read(await sync(),200),{ok:false});
    assert.equal(await background({body:{mac:"demo"}}),undefined);
  }
  for (const log of logs) assert.equal(log.mock.callCount(),0);
});
