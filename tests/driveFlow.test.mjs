import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { driveHandler } from "../netlify/functions/backup-drive.mjs";
import { backupToDrive } from "../netlify/functions/drive-backup-background.mjs";
import { driveSettings, connectDrive } from "../netlify/lib/driveConnection.mjs";
import { queueDrive, getDriveState, jobSecret, driveStatus } from "../netlify/lib/driveJobs.mjs";
import { verifyJob } from "../netlify/lib/snapshotWorker.mjs";
import { loadDriveBundle } from "../src/driveClient.js";
import { sealBundle, unsealBundle, validateBundle } from "../src/driveCodec.js";
import { schoolYearAt } from "../src/yearScope.js";

const year=schoolYearAt();
const snapId=year+"1218-0910-01234-a12121212121";
const example=()=>({site:"kdtime",version:1,year,exportedAt:year+"-12-18T00:10:01.234Z",snapId,
  data:{kd_staff_notices:[{title:"모의 공지",content:"한글 자료"}]},count:1});
const signing=randomBytes(32).toString("hex");
const setup=()=>driveSettings(n=>({
  FOLDER_ID:"only_me_folder",OAUTH_CLIENT_ID:"demo.apps.googleusercontent.com",OAUTH_CLIENT_SECRET:"example",
  REFRESH_TOKEN:"demo-refresh",BACKUP_KEY:signing,
}[n.replace("KDTIME_DRIVE_","")]));
const enable={enabled:true,automatic:true,excel:false,authorized:true};

function fixture() {
  let state,job;
  const uploads=[],calls=[];
  const get=async()=>({data:()=>structuredClone(state)});
  const db={collection:name=>{assert.equal(name,"kd_auth");return {doc:()=>({get})}},
    runTransaction:fn=>fn({get,set:(_,next)=>{state=structuredClone(next);}})};
  const drive={
    check:async()=>({name:"내 전용 폴더",shared:false}),
    upload:async info=>{uploads.push(info);return {id:"demo"};},
    read:async()=>uploads.find(u=>u.kind==="backup").bytes,
    list:async()=>({files:[{id:"demo",snapId}],skipped:0}),
  };
  const cfg=setup();
  const request=async(url,opt)=>{
    const body=JSON.parse(opt.body);
    assert.equal(verifyJob(body,signing),null);
    job=verifyJob(body,jobSecret(signing));
    assert.ok(job);
    assert.equal(opt.body.includes(cfg.key),false);
    assert.equal(opt.body.includes(snapId),false);
    return {status:202};
  };
  const connect=async()=>{calls.push("connect");return drive;};
  const api=driveHandler({authenticate:async session=>({kind:session}),store:()=>({db}),settings:()=>cfg,
    connect,signingKey:()=>signing,request});
  const call=async(op,args={})=>{
    const res=await api(new Request("https://example.invalid/api/backup/drive",{
      method:"POST",body:JSON.stringify({op,session:"admin",workYear:year,...args})}));
    const text=await res.text();
    assert.ok(!text.includes(cfg.key) && !text.includes(cfg.refresh));
    return {...JSON.parse(text),status:res.status};
  };
  const work=overrides=>backupToDrive(db,job,cfg,{connect,copy:async()=>({snapId}),collect:async()=>example(),...overrides});
  return {db,cfg,call,work,drive,uploads,request,calls};
}

test("비활성·권한·이전 탭·승인 누락 시 전송하지 않는다",async()=>{
  const {db,cfg,call,calls,request}=fixture();
  assert.equal((await call("status")).enabled,false);
  for(const op of ["check","configure","status","now","list","read"]) {
    assert.equal((await call(op,{session:"teacher"})).status,403);
    assert.equal((await call(op,{workYear:year-1})).status,409);
  }
  assert.equal((await call("configure",{...enable,authorized:false})).status,400);
  assert.equal((await call("now")).status,409);
  assert.equal((await queueDrive(db,cfg,signing,{snapId,request})).queued,false);
  assert.deepEqual(calls,[]);
  const unset=driveSettings(()=>"");
  assert.equal(unset.configured,false);
  assert.equal(driveStatus({},unset).enabled,false);
});
test("관리자 수동 요청, 원본 대조와 파일 열기까지 일치하고 중복 작업을 거른다",async()=>{
  const {call,work,uploads}=fixture();
  assert.equal((await call("configure",enable)).enabled,true);
  assert.equal((await call("now")).queued,true);
  assert.equal((await call("now")).status,409);
  assert.equal((await work()).state,"complete");
  assert.deepEqual(await work(),{skipped:true});
  assert.equal(uploads.length,1);
  assert.equal(uploads[0].bytes.includes("모의 공지"),false);
  assert.equal((await call("status")).last.count,1);
  assert.equal((await call("list",{year:year-2})).status,400);
  assert.equal((await call("list",{year})).files[0].snapId,snapId);
  const args={year,id:"demo",snapId};
  assert.deepEqual(await loadDriveBundle(args,call),example());
  for (const patch of [{snapId:snapId.slice(0,-1)+"a"},{index:1},{index:-1},{id:"../"}])
    assert.equal((await call("read",{...args,index:0,...patch})).ok,false);
});
test("예약 회차는 다시 찍지 않는다. Excel 저장은 별도 동의 때만 실행한다",async()=>{
  const {db,cfg,call,work,uploads,request}=fixture();
  await call("configure",{...enable,automatic:false});
  assert.equal((await queueDrive(db,cfg,signing,{snapId,request})).queued,false);
  await call("configure",{...enable,excel:true});
  assert.equal((await queueDrive(db,cfg,signing,{snapId,request})).queued,true);
  assert.equal((await work({copy:assert.fail})).state,"complete");
  assert.deepEqual(uploads.map(u=>u.kind),["backup","excel"]);
  assert.equal(uploads[1].bytes.subarray(0,2).toString(),"PK");
  assert.equal((await queueDrive(db,cfg,signing,{snapId,request})).queued,false);
  assert.equal(driveStatus(await getDriveState(db),{...cfg,binding:"changed"}).enabled,false);
});
test("파일 검증 실패와 Excel만 실패한 경우를 구분하고 원격 오류 내용은 반환하지 않는다",async()=>{
  for (const fail of ["collect","read","excel"]) {
    const {call,work,drive,uploads}=fixture();
    await call("configure",{...enable,excel:true});
    await call("now");
    const error=()=>{throw new Error("숨겨야 하는 원문");};
    if(fail==="read") drive.read=async()=>Buffer.alloc(100);
    const result=await work(fail==="collect"?{collect:error}:{excelFile:error});
    assert.equal(result.state,fail==="excel"?"partial":"failed");
    assert.equal(uploads.length,fail==="collect"?0:1);
    assert.doesNotMatch((await call("status")).last.error,/숨겨야/);
  }
});
test("전송을 준비하는 도중 끄면 업로드하지 않고 재실행도 금지한다",async()=>{
  const {call,work,uploads}=fixture();
  await call("configure",enable);
  await call("now");
  const result=await work({collect:async()=>{await call("configure",{enabled:false});return example();}});
  assert.ok(result.skipped);
  assert.equal(uploads.length,0);
  assert.equal((await call("status")).enabled,false);
});
test("큰 회차의 여러 응답을 대조하고 하나라도 다르면 복원하지 않는다",async()=>{
  const {call,work}=fixture();
  const b=example();
  b.data.kd_staff_notices[0].content=randomBytes(3300000).toString("base64");
  await call("configure",enable);
  await call("now");
  assert.equal((await work({collect:async()=>b})).state,"complete");
  const args={year,id:"demo",snapId};
  const sections=await Promise.all([0,1].map(index=>call("read",{...args,index})));
  assert.equal((await loadDriveBundle(args,(_,a)=>sections[a.index])).data.kd_staff_notices[0].content,b.data.kd_staff_notices[0].content);
  sections[1].digest="wrong";
  await assert.rejects(loadDriveBundle(args,(_,a)=>sections[a.index]));
});
test("다른 키, 임의 변경, 잘린 파일, 학년도와 복원 범위 불일치를 거부한다",async()=>{
  const b=example();
  const original=await sealBundle(b,signing);
  assert.notDeepEqual(original,await sealBundle(b,signing));
  await assert.rejects(unsealBundle(original,randomBytes(32).toString("hex")));
  for (const i of [0,15,original.length-1]){
    const broken=original.slice(); broken[i]^=1;
    await assert.rejects(unsealBundle(broken,signing));
  }
  await assert.rejects(unsealBundle(original.slice(0,-1),signing));
  for (const patch of [{year:year+1},{count:2},{site:"other"},{data:{kd_accounts:[]}},
    {data:{["kd_y"+(year+1)+"__kd_roster"]:[]}}, {snapId:"invalid"}])
    assert.throws(()=>validateBundle({...b,...patch}));
});
test("권한 확대 또는 갱신 실패 시 연결 중단, 작업 접수 실패와 시간 초과를 표시한다",async()=>{
  const {db,cfg,call}=fixture();
  for (const scope of ["other","https://www.googleapis.com/auth/drive.file extra"]) {
    await assert.rejects(connectDrive(cfg,async()=>Response.json({access_token:"mock",token_type:"Bearer",scope})));
  }
  await assert.rejects(connectDrive(cfg,async()=>new Response(null,{status:400})));
  await call("configure",enable);
  await assert.rejects(queueDrive(db,cfg,signing,{request:async()=>({status:500})}));
  assert.equal((await call("status")).last.state,"failed");
  const state=await getDriveState(db);
  state.last={state:"running",started:"2026-01-10T00:00:00Z"};
  assert.equal(driveStatus(state,cfg).last.state,"failed");
});
test("드라이브 없이 최근 등록본을 내보내고 누락·변조·다른 연도는 차단한다",async()=>{
  const {latestLocalBundle}=await import("../src/driveClient.js");
  const b=example();
  const row={id:snapId,at:b.exportedAt,manifestSha256:"f".repeat(64),keys:[
    {key:"kd_staff_notices",bytes:80},{key:"kd_accounts",bytes:5},{key:"kd_y"+(year+1)+"__kd_meta",bytes:5}]};
  const read=async(id,r)=>{
    assert.equal(id,snapId); assert.equal(r.key,"kd_staff_notices");
    return b.data[r.key];
  };
  assert.deepEqual(await latestLocalBundle(()=>[row],read),b);
  await assert.rejects(latestLocalBundle(()=>[row],()=>undefined));
  await assert.rejects(latestLocalBundle(()=>[],read));
  let calls=0;
  await assert.rejects(latestLocalBundle(()=>calls++?[{...row,manifestSha256:"e".repeat(64)}]:[row],read));
});
