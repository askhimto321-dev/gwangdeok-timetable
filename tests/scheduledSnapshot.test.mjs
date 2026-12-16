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
  const copy = async (_,opts)=>{calls.push(opts);return {keys:2};};
  const run = (minutes, job=copy) => runScheduledSnapshot(db,{now:after(minutes),copy:job});
  return { calls, state, set, run };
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
  m.set(SNAP_RUN_KEY,{state:"running",slot:row.at,started:row.at,tries:1,token:"old"});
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
