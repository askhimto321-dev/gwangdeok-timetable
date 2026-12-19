import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { driveWeb } from "../netlify/lib/driveWeb.mjs";
import { REDIRECT_URI } from "../netlify/lib/googleDriveGrant.mjs";
import { driveHandler } from "../netlify/functions/backup-drive.mjs";
import { callbackHandler } from "../netlify/functions/drive-callback.mjs";
import { connectDrive } from "../netlify/lib/driveConnection.mjs";
import { queueDrive, jobSecret } from "../netlify/lib/driveJobs.mjs";
import { verifyJob } from "../netlify/lib/snapshotWorker.mjs";
import { backupToDrive } from "../netlify/functions/drive-backup-background.mjs";
import { unsealBundle } from "../src/driveCodec.js";
import { schoolYearAt } from "../src/yearScope.js";

const origin=new URL(REDIRECT_URI).origin, year=schoolYearAt();
const web={client_id:"100-test.apps.googleusercontent.com",client_secret:"web-secret-demo",redirect_uris:[REDIRECT_URI]};
const identity="example-user@example.invalid",code="fake-authorization-only",refresh="mock-refresh-private";
const grant={automatic:true,authorized:true,keySaved:true};
const snapId=year+"1218-0910-01234-a12121212121";
const example={site:"kdtime",version:1,year,exportedAt:year+"-12-18T00:10:01.234Z",snapId,
  count:1,data:{kd_staff_notices:[{title:"자동 백업 검증용 공지"}]}};

function database() {
  const rows=new Map();
  let queue=Promise.resolve();
  const db={rows,collection(name) {
    assert.equal(name,"kd_auth");
    return {doc(id) {return {id,get:async()=>({exists:rows.has(id),data:()=>structuredClone(rows.get(id))})};}};
  },runTransaction(fn) {
    const run=queue.then(async()=>{
      const next=new Map();
      const result=await fn({get:r=>r.get(),set:(r,v)=>next.set(r.id,structuredClone(v))});
      next.forEach((v,k)=>rows.set(k,v));
      return result;
    });
    queue=run.catch(()=>{});
    return run;
  }};
  return db;
}
function fixture() {
  const db=database(),master=randomBytes(32).toString("hex");
  const folder={id:"folder_web_demo",name:"KDTIME 백업",mimeType:"application/vnd.google-apps.folder",
    appProperties:{kdtime:"v1",kind:"root"},ownedByMe:true,shared:false,trashed:false,
    permissions:[{type:"user",role:"owner"}],capabilities:{canAddChildren:true,canListChildren:true}};
  const mock={clock:Date.now(),user:"demo-owner",created:0,exchanged:0,revoked:0,folder,refresh};
  const request=async(address,opt)=>{
    const {pathname}=new URL(address);
    if (pathname==="/token") {
      const exchange=opt.body.get("grant_type")==="authorization_code";
      if (exchange) mock.exchanged++;
      return Response.json({token_type:"Bearer",access_token:"test-ephemeral",scope:"https://www.googleapis.com/auth/drive.file",
        ...(exchange && {refresh_token:mock.refresh})});
    }
    if (pathname==="/revoke") {mock.revoked++;return new Response(null,{status:200});}
    if (pathname==="/drive/v3/about") return Response.json({user:{permissionId:mock.user,emailAddress:identity}});
    if (pathname==="/drive/v3/files" && opt.method==="POST") {mock.created++;return Response.json({id:folder.id});}
    if (pathname==="/drive/v3/files/"+folder.id) return Response.json(folder);
    throw new Error("예상하지 못한 모의 요청");
  };
  const options={get:()=>"",now:()=>mock.clock,request,master};
  const service=driveWeb(db,options);
  const callback=callbackHandler(()=>service);
  const handler=driveHandler({store:()=>({db}),webService:()=>service,connect:cfg=>connectDrive(cfg,request),
    authenticate:async session=>({kind:session==="non-admin"?"teacher":"admin",id:session==="other"?"other":"test"}),
    signingKey:()=>master,request:assert.fail});
  const call=async(op,args={},source=origin)=>{
    const r=await handler(new Request(origin+"/api/backup/drive",{method:"POST",headers:{"content-type":"application/json",origin:source},
      body:JSON.stringify({session:"demo",workYear:year,op,...args})}));
    const text=await r.text();
    for(const item of [web.client_secret,identity,code,refresh,"test-ephemeral",master]) {
      assert.equal(text.includes(item),false);
      assert.equal(JSON.stringify([...db.rows]).includes(item),false);
    }
    assert.equal(r.headers.get("cache-control"),"no-store");
    return {...JSON.parse(text),status:r.status,cookie:r.headers.get("set-cookie")};
  };
  const begin=async(revision="")=>{
    const r=await call("begin",{revision});
    assert.equal(r.status,200);
    assert.match(r.cookie,/^__Host-kdtDrive=.*; Secure; HttpOnly; SameSite=Lax; Path=\//);
    const state=new URL(r.url).searchParams.get("state");
    const redirect=(params={code},cookie=r.cookie.split(";")[0])=>callback(new Request(REDIRECT_URI+"?"+new URLSearchParams({state,...params}),{headers:{cookie}}));
    return {ticket:r.ticket,redirect};
  };
  const prepare=async(revision="")=>{
    const {ticket,redirect}=await begin(revision);
    const r=await redirect();
    assert.equal(r.headers.get("location"),REDIRECT_URI+"?result=done");
    const result=await call("finish",{ticket});
    return {ticket,...result};
  };
  return {db,mock,service,options,call,begin,prepare,callback};
}

test("웹 등록과 동의 후에도 확인 전에는 전송하지 않고, 활성화 뒤 원래 탭 없이 예약 파일을 다시 열어 검증한다",async()=>{
  const {call,db,service,prepare,options}=fixture();
  assert.equal((await call("status")).web.ready,false);
  assert.equal((await call("begin")).status,409);
  assert.equal((await call("register",{web})).web.ready,true);
  const {ticket,recoveryKey,account}=await prepare();
  assert.match(account,/^ex\*\*\*@example.invalid$/);
  assert.match(recoveryKey,/^[a-f0-9]{64}$/);
  assert.equal((await service.active()).configured,false);
  assert.equal((await call("now")).status,409);
  for(const bad of [{keySaved:false},{authorized:false},{automatic:"yes"}])
    assert.equal((await call("activate",{ticket,...grant,...bad})).status,400);
  const linked=await call("activate",{ticket,...grant});
  assert.ok(linked.enabled && linked.automatic && linked.web.linked && !linked.excel);
  assert.ok(!JSON.stringify([...db.rows]).includes(recoveryKey));
  assert.equal((await call("activate",{ticket,...grant})).status,409);
  const cfg=await driveWeb(db,options).active();
  assert.equal(cfg.key,recoveryKey);
  const key=randomBytes(32).toString("hex");
  let job,file;
  const request=async(url,opt)=>{
    job=verifyJob(JSON.parse(opt.body),jobSecret(key));
    assert.ok(job?.scheduled && !opt.body.includes(recoveryKey));
    return {status:202};
  };
  assert.equal((await queueDrive(db,cfg,key,{snapId,request})).queued,true);
  const drive={check:async()=>({shared:false}),upload:async data=>{file=data;return {id:"demo"};},read:async()=>file.bytes};
  const result=await backupToDrive(db,job,cfg,{copy:assert.fail,collect:async()=>example,connect:async()=>drive});
  assert.equal(result.state,"complete");
  assert.equal(file.kind,"backup");
  assert.deepEqual((await unsealBundle(file.bytes,recoveryKey)).bundle,example);
  assert.equal((await call("status")).last.count,1);
  assert.equal((await queueDrive(db,cfg,key,{snapId,request})).queued,false);
});

test("운영 주소·관리자·등록자·학년도·세션·브라우저·일회성 연결 표식을 모두 확인한다",async()=>{
  const {call,begin,callback,mock}=fixture();
  assert.equal((await call("register",{web,session:"non-admin"})).status,403);
  assert.equal((await call("register",{web},"https://example.invalid")).status,403);
  assert.equal((await call("register",{web,workYear:year-1})).status,409);
  assert.equal((await call("register",{web})).status,200);
  assert.equal((await call("register",{web,session:"other"})).status,403);
  const {ticket,redirect}=await begin();
  assert.ok((await call("finish",{ticket})).pending);
  for (const args of [{session:"other"},{ticket:"x".repeat(43)},{session:"different-session"}])
    assert.ok(!(await call("finish",{ticket,...args})).ok);
  for(const r of [await redirect({code},""),await redirect({code,state:"wrong"})])
    assert.equal(r.headers.get("location"),REDIRECT_URI+"?result=expired");
  const done=await redirect();
  assert.equal(done.status,303);
  assert.match(done.headers.get("set-cookie"),/Max-Age=0/);
  const page=await callback(new Request(done.headers.get("location")));
  assert.equal(page.headers.get("referrer-policy"),"no-referrer");
  assert.equal((await page.text()).includes(code),false);
  assert.match((await redirect()).headers.get("location"),/expired$/);
  const results=await Promise.all([call("finish",{ticket}),call("finish",{ticket})]);
  assert.ok(results.some(v=>v.recoveryKey));
  assert.equal(mock.exchanged,1);
  assert.equal((await call("cancel",{ticket})).cancelled,true);
  assert.equal((await call("activate",{ticket,...grant})).status,409);
});

test("거절·10분 만료·갱신 권한 누락·공유 상태 변경 시 기존 자료를 건드리지 않는다",async()=>{
  const {call,mock,begin,prepare,service}=fixture();
  await call("register",{web});
  const first=await begin();
  assert.match((await first.redirect({error:"access_denied"})).headers.get("location"),/denied$/);
  assert.equal((await call("finish",{ticket:first.ticket})).status,400);
  const second=await begin();
  mock.clock+=600001;
  assert.match((await second.redirect()).headers.get("location"),/expired$/);
  assert.equal((await service.active()).configured,false);
  assert.equal((await call("finish",{ticket:second.ticket})).status,409);
  mock.refresh=null;
  assert.equal((await prepare()).status,403);
  mock.refresh=refresh;
  const {ticket}=await prepare();
  mock.folder.shared=true;
  assert.ok(!(await call("activate",{ticket,...grant})).ok);
  assert.equal((await service.active()).configured,false);
});

test("재인증은 동일한 폴더와 복구 키를 유지하고 이전 화면의 전송·설정·해제를 차단한다",async()=>{
  const {mock,call,prepare,service}=fixture();
  await call("register",{web});
  const first=await prepare();
  const linked=await call("activate",{ticket:first.ticket,...grant});
  const revision=linked.web.revision;
  assert.ok(revision);
  assert.equal((await call("configure",{enabled:false,session:"other",revision})).status,403);
  assert.equal((await call("status",{session:"other"})).web.account,"");
  mock.user="different-owner";
  assert.equal((await prepare(revision)).status,409);
  assert.equal((await call("status")).automatic,true);
  mock.user="demo-owner";
  const second=await prepare(revision);
  assert.ok(second.renewal && second.recoveryKey===first.recoveryKey);
  assert.equal(mock.created,1);
  const next=await call("activate",{ticket:second.ticket,...grant,automatic:false});
  assert.ok(next.enabled && !next.automatic && next.web.revision!==revision);
  for (const op of ["begin","now","configure","disconnect","check","list","read"])
    assert.equal((await call(op,{revision,enabled:false,confirm:true})).status,409);
  const current={revision:next.web.revision};
  assert.equal((await call("configure",{...current,enabled:false})).enabled,false);
  assert.equal((await call("configure",{...current,...grant,enabled:true,excel:false})).automatic,true);
  assert.equal((await call("disconnect",current)).status,400);
  assert.equal((await call("disconnect",{...current,confirm:true})).revoked,true);
  assert.equal(mock.revoked,1);
  assert.equal((await service.active()).configured,false);
});

test("보호 키가 달라져도 저장된 앱 설정은 덮어쓰지 않는다",async()=>{
  const {call,db,options,service}=fixture();
  await call("register",{web});
  const wrong=driveWeb(db,{...options,master:randomBytes(32).toString("hex")});
  await assert.rejects(wrong.action("test",{op:"register",web,session:"demo"}),{status:503});
  assert.equal((await service.profile("test")).web.ready,true);
});

test("관리자가 재인증 창을 닫고 임시 정보 정리가 지연돼도 기존 승인만 유지한다",async()=>{
  const {call,mock,prepare,begin,service,db}=fixture();
  await call("register",{web});
  const {ticket}=await prepare();
  const {web:{revision}}=await call("activate",{ticket,...grant});
  const cfg=await service.active();
  const again=await begin(revision);
  mock.clock+=610000;
  const run=db.runTransaction;
  db.runTransaction=async()=>{throw new Error("일시적 실패");};
  assert.equal((await service.active()).binding,cfg.binding);
  db.runTransaction=run;
  assert.equal((await call("finish",{ticket:again.ticket})).status,409);
  const before=db.rows.get("drive_web_v1");
  assert.equal((await service.active()).binding,cfg.binding);
  assert.notDeepEqual(db.rows.get("drive_web_v1"),before);
  assert.equal((await call("status")).automatic,true);
});

test("전용 서버 앱은 홈페이지 재등록을 막고, 기존 PC 연결은 웹 설정으로 덮어쓰지 않는다",async()=>{
  const {db,options}=fixture();
  const siteApp={KDTIME_DRIVE_WEB_CLIENT_ID:web.client_id,KDTIME_DRIVE_WEB_CLIENT_SECRET:web.client_secret};
  const app=driveWeb(db,{...options,get:name=>siteApp[name]||""});
  assert.equal((await app.profile("test")).web.ready,true);
  await assert.rejects(app.action("test",{op:"register",web,session:"demo"}),{status:409});
  assert.ok((await app.action("test",{op:"begin",session:"demo"})).value.ticket);
  const legacy={KDTIME_DRIVE_FOLDER_ID:"demo_private_id",KDTIME_DRIVE_BACKUP_KEY:randomBytes(32).toString("hex"),
    KDTIME_DRIVE_REFRESH_TOKEN:refresh,KDTIME_DRIVE_OAUTH_CLIENT_ID:web.client_id,KDTIME_DRIVE_OAUTH_CLIENT_SECRET:web.client_secret};
  const external=driveWeb(db,{...options,get:name=>legacy[name]||""});
  assert.equal((await external.profile("test")).web.legacy,true);
  for(const op of ["begin","register"]) await assert.rejects(external.action("test",{op,web,session:"demo"}),{status:409});
  assert.equal((await external.active()).folderId,legacy.KDTIME_DRIVE_FOLDER_ID);
});
