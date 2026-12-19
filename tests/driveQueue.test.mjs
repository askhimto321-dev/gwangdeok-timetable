import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { backupToDrive } from "../netlify/functions/drive-backup-background.mjs";
import { afterScheduledSnapshot } from "../netlify/functions/snapshot-background.mjs";
import { connectDrive } from "../netlify/lib/driveConnection.mjs";
import { configureDrive, driveStatus, isEnabled, jobSecret, queueDrive } from "../netlify/lib/driveJobs.mjs";
import { verifyJob } from "../netlify/lib/snapshotWorker.mjs";

const key=randomBytes(32).toString("hex");
const id=hour=>"20261218-"+hour+"00-00000-a12121212121";
const manual=id("09"), noon=id("12"), evening=id("18");
const bundle=snapId=>({
  site:"kdtime",version:1,year:2026,snapId,count:1,data:{kd_staff_notices:[{title:"예시"}]},
  exportedAt:"2026-12-18T0"+(Number(snapId.slice(9,11))-9)+":00:00.000Z",
});
const enable={enabled:true,automatic:true,excel:false,authorized:true};
const disabled={enabled:false};

function fixture(patch={}) {
  const cfg={web:true,binding:"first",configured:true,key:randomBytes(32).toString("hex"),
    client:"mock",secret:"example",refresh:"example",folderId:"private_folder"};
  let state={enabled:true,automatic:true,web:true,binding:cfg.binding,excel:false,last:null,...patch};
  const get=async()=>({data:()=>structuredClone(state)});
  let tail=Promise.resolve();
  const db={
    collection:name=>{assert.equal(name,"kd_auth");return {doc:id=>{
      assert.equal(id,"drive_backup_v1");
      return {get};
    }}},
    runTransaction:fn=>{
      const task=tail.then(()=>fn({get,set:(_,data)=>{state=structuredClone(data);}}));
      tail=task.catch(()=>{});
      return task;
    },
  };
  const jobs=[],uploaded=[];
  const request=async(url,opt)=>{
    assert.match(url,/drive-backup-background$/);
    assert.equal(opt.redirect,"error");
    assert.ok(!opt.body.includes(cfg.key) && !opt.body.includes("20261218-"));
    const job=verifyJob(JSON.parse(opt.body),jobSecret(key));
    assert.ok(job);
    jobs.push(job);
    return {status:202};
  };
  const drive={
    check:async()=>({name:"모의 폴더",shared:false}),
    upload:async info=>{uploaded.push(info);return {id:"file"};},
    read:async({snapId})=>uploaded.find(u=>u.snapId===snapId && u.kind==="backup").bytes,
  };
  const connect=async()=>drive;
  return {db,cfg,drive,jobs,uploaded,request,connect,
    state:()=>state,replace:next=>{state=next;},
    queue:(snapId=null,send=request)=>queueDrive(db,cfg,key,{snapId,request:send}),
    run:(index=0,options={})=>backupToDrive(db,jobs[index],cfg,{
      connect,copy:async()=>({snapId:manual}),collect:async(_,snapId)=>bundle(snapId),
      excelFile:async()=>Buffer.from("mock"),request,googleRequest:assert.fail,signingKey:()=>key,...options,
    }),
  };
}

test("수동 백업의 완료·실패·부분 성공 뒤 대기한 예약을 새 서명으로 한 번만 인계한다",async()=>{
  for (const expected of ["complete","failed","partial"]) {
    const f=fixture({excel:expected==="partial"});
    await f.queue();
    const first=await f.run(0,{
      copy:async()=>{
        await f.queue(noon);
        if (expected==="failed") throw new Error();
        return {snapId:manual};
      },
      excelFile:async()=>{throw new Error();},
    });
    assert.equal(first.state,expected);
    assert.equal(f.jobs.length,2);
    assert.equal(f.jobs[1].scheduled,true);
    assert.notEqual(f.jobs[0].token,f.jobs[1].token);
    assert.equal(f.state().last.snapId,noon);
    assert.equal(f.state().pendingSnapId,undefined);
    assert.deepEqual(await f.run(0),{skipped:true});
    const results=await Promise.all([f.run(1,{copy:assert.fail}),f.run(1,{copy:assert.fail})]);
    assert.equal(results.filter(r=>r.skipped).length,1);
    assert.equal(f.state().last.state,"complete");
    assert.equal(f.uploaded.filter(u=>u.kind==="backup" && u.snapId===noon).length,1);
    assert.equal((await f.queue(noon)).queued,false);
  }
});

test("예약이 겹치면 최신 회차 하나만 보존하며 진행 중 수동 요청은 거절한다",async()=>{
  const f=fixture();
  await f.queue();
  const responses=await Promise.all([f.queue(noon),f.queue(evening),f.queue(noon),f.queue(evening)]);
  assert.ok(responses.every(r=>r.pending && r.queued));
  await assert.rejects(f.queue(),{status:409});
  assert.equal(f.jobs.length,1);
  assert.equal(f.state().pendingSnapId,evening);
  await f.run();
  assert.equal(f.state().last.snapId,evening);
  assert.equal((await f.queue(evening)).queued,false);
  await f.run(1);
  assert.deepEqual(f.uploaded.map(u=>u.snapId),[manual,evening]);
  assert.equal(f.jobs.length,2);
});

test("수동 접수 도중 들어온 예약은 수동 접수가 실패해도 인계하고 장애 시 반복하지 않는다",async()=>{
  for (const accepted of [true,false]) {
    const f=fixture();
    let attempts=0;
    const send=async(url,opts)=>{
      attempts++;
      if (attempts===1) await f.queue(noon);
      if (attempts===2 && accepted) return f.request(url,opts);
      throw new Error("비공개 오류");
    };
    await assert.rejects(f.queue(null,send),{status:503});
    assert.equal(attempts,2);
    assert.equal(f.state().last.snapId,noon);
    assert.equal(f.state().last.state,accepted?"queued":"failed");
    assert.doesNotMatch(JSON.stringify(f.state()),/비공개/);
    if (accepted) assert.equal((await f.run()).state,"complete");
  }
  const f=fixture();
  await f.queue();
  await f.queue(noon);
  let attempts=0;
  assert.equal((await f.run(0,{request:async()=>{attempts++;return {status:500};}})).state,"complete");
  assert.equal(attempts,1);
  assert.equal(f.state().last.state,"failed");
  assert.equal(f.state().last.snapId,noon);
});

test("웹 설정 끄기는 연결만 남기고 이전 창·다른 연결 방식의 설정 변경은 막는다",async()=>{
  const f=fixture();
  const configure=(cfg,body,connect=f.connect)=>configureDrive(f.db,cfg,body,connect);
  await f.queue();
  await f.queue(noon);
  await configure(f.cfg,disabled);
  assert.deepEqual(f.state(),{enabled:false,web:true,binding:f.cfg.binding});
  assert.equal((await f.queue()).queued,false);
  assert.equal((await f.queue(noon)).queued,false);
  await configure(f.cfg,enable);
  assert.ok(isEnabled(f.state(),f.cfg));
  assert.deepEqual(await f.run(),{skipped:true});
  const desktop={...f.cfg,web:false};
  assert.equal(isEnabled(f.state(),desktop),false);
  for (const body of [disabled,enable]) await assert.rejects(configure(desktop,body),{status:409});
  for (const next of [{enabled:true,web:true,binding:"second"},disabled]) {
    await assert.rejects(configure(f.cfg,enable,async()=>({
      check:async()=>{f.replace(next);return f.drive.check();},
    })),{status:409});
    await assert.rejects(configure(f.cfg,disabled),{status:409});
    assert.deepEqual(f.state(),next);
  }
  await configure(desktop,enable);
  assert.equal(isEnabled(f.state(),f.cfg),false);
  await assert.rejects(configure(f.cfg,enable),{status:409});
});

test("업로드·검증·Excel 전송 중 연결 해제나 교체 시 이후 작업과 예전 완료 기록을 차단한다",async()=>{
  for (const stage of ["upload","read","excel"]) {
    const f=fixture({excel:true});
    const next=stage==="read" ? disabled : {web:true,binding:"second",enabled:true,last:null};
    await f.queue();
    await f.queue(noon);
    const calls=[];
    const upload=f.drive.upload,read=f.drive.read;
    f.drive.upload=async info=>{
      calls.push(info.kind);
      if ((stage==="upload" && info.kind==="backup") || stage===info.kind) f.replace(next);
      return upload(info);
    };
    f.drive.read=async args=>{
      calls.push("read");
      if (stage==="read") f.replace(next);
      return read(args);
    };
    assert.deepEqual(await f.run(),{skipped:true});
    assert.deepEqual(f.state(),next);
    assert.deepEqual(calls,["backup","read","excel"].slice(0,["upload","read","excel"].indexOf(stage)+1));
    assert.equal(f.jobs.length,1);
  }
});

test("토큰 발급과 업로드 조각 사이마다 작업권을 재검사하고 연결 변경 후 재시도도 보내지 않는다",async()=>{
  const f=fixture();
  await f.queue(noon);
  const sent=[];
  const googleRequest=async url=>{
    sent.push(url);
    f.replace(disabled);
    return Response.json({token_type:"Bearer",access_token:"mock"});
  };
  assert.deepEqual(await f.run(0,{connect:connectDrive,googleRequest}),{skipped:true});
  assert.deepEqual(sent,["https://oauth2.googleapis.com/token"]);
  const g=fixture();
  await g.queue();
  const connect=async(_,send)=>({...g.drive,upload:async()=>{
    await send("part-1");
    g.replace({...g.state(),binding:"second"});
    await send("part-2").catch(()=>send("probe"));
  }});
  assert.deepEqual(await g.run(0,{connect,googleRequest:async url=>sent.push(url)}),{skipped:true});
  assert.deepEqual(sent.slice(1),["part-1"]);
});

test("자동 저장이 꺼지면 예약만 차단하며 만료된 작업은 새 작업의 상태를 변경하지 못한다",async()=>{
  const f=fixture({automatic:false});
  assert.equal((await f.queue(noon)).queued,false);
  await f.queue();
  assert.equal((await f.run()).state,"complete");
  f.state().automatic=true;
  await f.queue(noon);
  f.state().automatic=false;
  assert.deepEqual(await f.run(1),{skipped:true});
  assert.equal(driveStatus(f.state(),f.cfg).last.state,"failed");
  await f.queue();
  f.state().automatic=true;
  await f.queue(evening);
  const old=await f.run(2,{copy:async()=>{
    f.state().last.claimedAt=new Date(Date.now()-17*60000).toISOString();
    await f.queue();
    return {snapId:manual};
  }});
  assert.deepEqual(old,{skipped:true});
  assert.equal(f.state().last.token,f.jobs[3].token);
  assert.equal((await f.run(3)).state,"complete");
  assert.equal(f.state().last.snapId,evening);
  assert.equal((await f.run(4)).state,"complete");
});

test("학년도 마감은 연결 정보 조회와 백업 접수의 지연·실패와 무관하게 실행된다",async t=>{
  const log=t.mock.method(console,"error",()=>{});
  const f=fixture();
  const fail=()=>{throw new Error("비공개 오류");};
  let closed=0;
  const options={settings:async()=>f.cfg,queue:fail,signingKey:()=>key,close:()=>{closed++;}};
  await afterScheduledSnapshot(f.db,noon,{...options,settings:fail});
  await afterScheduledSnapshot(f.db,noon,options);
  await afterScheduledSnapshot(f.db,null,options);
  assert.equal(closed,3);
  let resolve;
  const pending=new Promise(done=>{resolve=done;});
  const running=afterScheduledSnapshot(f.db,noon,{
    ...options,settings:()=>pending,queue:(db,cfg,key,args)=>queueDrive(db,cfg,key,{...args,request:f.request}),
    close:()=>{closed++;fail();},
  });
  await new Promise(done=>setImmediate(done));
  assert.equal(closed,4);
  resolve(f.cfg);
  await running;
  assert.equal(f.jobs.length,1);
  assert.equal(log.mock.calls.length,3);
  assert.doesNotMatch(JSON.stringify(log.mock.calls.map(c=>c.arguments)),/비공개/);
});
