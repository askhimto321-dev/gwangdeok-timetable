import test from "node:test";
import assert from "node:assert/strict";
import { runScheduledSnapshot } from "../netlify/lib/scheduledSnapshot.mjs";
import { snapshotStatus, snapshotWindow, SNAP_RUN_KEY } from "../src/snapshotSchedule.js";

const now = new Date("2026-12-17T03:00:00Z");
const after = minutes => new Date(+now + minutes * 60000);
function memory() {
  const store = new Map();
  const tx = {
    get:async ref=>({ exists:store.has(ref), data:()=>store.get(ref) }),
    set:(ref, value)=>store.set(ref,value),
  };
  let queue = Promise.resolve();
  const db = {
    collection:()=>({doc:id=>id}),
    runTransaction(fn) {
      const promise = queue.then(()=>fn(tx));
      queue = promise.catch(()=>{});
      return promise;
    },
  };
  const calls = [];
  const state = () => JSON.parse(store.get(SNAP_RUN_KEY)?.value || "null");
  const set = (id,item) => store.set(id,{value:JSON.stringify(item)});
  const copy = async (_,opts)=>{calls.push({scheduled:opts.scheduled,now:opts.now});return {keys:2};};
  const run = (minutes, job=copy) => runScheduledSnapshot(db,{now:after(minutes),copy:job});
  return { calls, state, set, run, db, manual:()=>JSON.parse(store.get("__snapmanual__v1")?.value || "null") };
}
const row = { scheduled:true, id:"20261217-1200-00123-888888888888", at:now.toISOString(), count:2 };
test("한국 시각 12시·18시 전후와 다음 날 오전에 같은 회차를 식별한다",()=>{
  for (const [t,last,next] of [[-1,-1080,0],[0,0,360],[359,0,360],[360,360,1440],[800,360,1440],[1439,360,1440],[1440,1440,1800]]) {
    assert.deepEqual(snapshotWindow(+after(t)),{due:+after(last),next:+after(next)});
  }
});
test("동시 실행은 한 번만 복사하고 놓친 회차는 실제 실행 시각으로 남긴다", async()=>{
  const m=memory();
  await Promise.all([m.run(7),m.run(7),m.run(7)]);
  assert.equal(m.state().state,"complete");
  await m.run(12);
  await m.run(360);
  assert.deepEqual(m.calls,[{scheduled:true,now:after(7)},{scheduled:true,now:after(360)}]);
});
test("수동 저장은 자동 실행을 막지 않는다. 목록 등록 후 중단돼도 재복사하지 않는다",async()=>{
  for (const scheduled of [false,true]) {
    const m=memory();
    m.set("__snapindex__v2",[{...row,scheduled}]);
    await m.run(5);
    assert.equal(m.calls.length,scheduled ? 0 : 1);
    assert.equal(m.state().state,"complete");
  }
});
test("오류는 회차당 두 번만 재시도하고 다음 회차는 새로 실행한다",async()=>{
  const m=memory();
  const fail=async()=>{throw new Error("failed");};
  for(const t of [0,5,10]) {
    await assert.rejects(m.run(t,fail));
    assert.equal(m.state().state,"failed");
    assert.deepEqual(await m.run(t+1),{skipped:true});
  }
  await m.run(20);
  assert.equal(m.calls.length,0);
  assert.equal(snapshotStatus([],m.state(),+after(20)).label,"자동 백업 실패");
  await m.run(360);
  assert.equal(m.state().tries,1);
  assert.equal(m.calls.length,1);
});
test("중단된 실행을 회수하고 저장 여부가 확인되지 않으면 완료 표시하지 않는다",async()=>{
  const m=memory();
  m.set(SNAP_RUN_KEY,{state:"running",worker:true,slot:row.at,started:row.at,tries:1,token:"old"});
  await m.run(2);
  assert.equal(m.calls.length,0);
  await m.run(5);
  assert.equal(m.state().tries,2);
  assert.equal(snapshotStatus([],m.state(),+after(6)).warn,true);
  assert.equal(snapshotStatus([{...row,scheduled:false}],null,+after(15)).warn,true);
  assert.equal(snapshotStatus([row],m.state(),+after(6)).label,"자동 백업 완료");
});
test("복구 가능한 목록이 손상된 경우 덮어쓰지 않는다",async()=>{
  const m=memory();
  m.set("__snapindex__v2",[{id:"bad"}]);
  await assert.rejects(m.run(0),/목록/);
  assert.equal(m.calls.length,0);
});

import { dispatchJob, verifyJob, executeJob, requestManualSnapshot } from "../netlify/lib/snapshotWorker.mjs";
import { jobActive } from "../src/snapshotSchedule.js";

test("서명된 작업만 한 번 시작하고 중복 전송, 변조, 만료된 요청을 거절한다",async()=>{
  const m=memory();
  let body, posted=0;
  const enqueue=(db,run)=>dispatchJob(db,run,"test",async(url,options)=>{
    posted++;
    body=JSON.parse(options.body);
    assert.match(url,/snapshot-background$/);
    return {status:202};
  });
  const queue=()=>runScheduledSnapshot(m.db,{now,enqueue});
  await Promise.all([queue(),queue()]);
  assert.equal(posted,1);
  assert.equal(verifyJob({...body,payload:body.payload+" "},"test",+now),null);
  assert.equal(verifyJob(body,"other",+now),null);
  assert.equal(verifyJob(body,"test",+after(5)),null);
  const job=verifyJob(body,"test",+after(1));
  assert.equal(job.scheduled,true);
  let copied=0;
  const run=()=>executeJob(m.db,job,async(_,opts)=>{
    copied++;
    await opts.onProgress("copying");
    assert.equal(m.state().stage,"copying");
    assert.equal(jobActive(m.state(),Date.parse(m.state().claimedAt)+600000),true);
    return {snapId:row.id,keys:2};
  });
  await Promise.all([run(),run()]);
  assert.equal(copied,1);
  assert.equal(m.state().snapId,row.id);
  assert.equal(m.state().state,"complete");
  assert.equal(snapshotStatus([],m.state(),+after(1)).warn,true);
});
test("수동 요청을 중복 실행하지 않고 자동 예약과 분리한다",async()=>{
  const m=memory();
  let body, posted=0;
  const send=async(_,opts)=>{ posted++;body=JSON.parse(opts.body);return {status:202}; };
  const take=()=>requestManualSnapshot(m.db,"test",now,send);
  const [first,second]=await Promise.all([take(),take()]);
  assert.equal(posted,1);
  assert.deepEqual(second,first);
  await m.run(0);
  const job=verifyJob(body,"test",+now);
  assert.equal(job.scheduled,false);
  await executeJob(m.db,job,async()=>({snapId:row.id}));
  assert.equal(m.manual().state,"complete");
  assert.equal(m.state().state,"complete");
  assert.notEqual(m.manual().token,m.state().token);
});
test("접수 오류나 시간 초과를 완료로 기록하지 않는다. 이전 동기식 실행 중단도 회수한다",async()=>{
  for (const send of [async()=>({status:200}),async()=>{throw Error("timeout");}]) {
    const m=memory();
    await assert.rejects(requestManualSnapshot(m.db,"test",now,send));
    assert.equal(m.manual().stage,"dispatch");
    assert.equal(m.manual().state,"failed");
    m.set(SNAP_RUN_KEY,{state:"running",slot:row.at,started:row.at,tries:3});
    await m.run(6);
    assert.equal(m.calls.length,1);
    assert.equal(m.state().tries,1);
  }
});

test("2월 28일 대기열에서 3월 1일에 시작한 수동 작업은 지난 학년도 마지막 회차를 밀어내지 않는다", async t=>{
  const cut = Date.parse("2027-03-01T00:00:00+09:00");
  t.mock.timers.enable({ apis:["Date"], now:cut-1000 });
  const m = memory();
  let body;
  await requestManualSnapshot(m.db,"test",new Date(),async(_,options)=>{
    body=JSON.parse(options.body);
    return {status:202};
  });
  t.mock.timers.setTime(cut+1000);
  const job=verifyJob(body,"test");
  let copiedAt;
  await executeJob(m.db,job,async(_,opts)=>{
    copiedAt=+opts.now;
    return {snapId:"20270301-0000-01000-888888888888",keys:1};
  });
  assert.equal(copiedAt,cut+1000);
  assert.equal(m.manual().state,"complete");
});
