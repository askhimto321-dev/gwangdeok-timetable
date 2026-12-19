import test from "node:test";
import assert from "node:assert/strict";

test("2027 준비 요청은 현재 학년도 로그인과 분리하고 다른 화면·계정·학년도의 응답은 사용하지 않는다",async t=>{
  const rollover=Date.parse("2027-02-28T15:00:00Z");
  t.mock.timers.enable({apis:["Date"],now:rollover-1000});
  const {projectCall}=await import("../src/projectClient.js");
  let session="sample";
  const storage=Object.getOwnPropertyDescriptor(globalThis,"localStorage");
  Object.defineProperty(globalThis,"localStorage",{configurable:true,value:{getItem:()=>session}});
  t.after(()=>storage ? Object.defineProperty(globalThis,"localStorage",storage) : delete globalThis.localStorage);
  const early={ok:true,year:2027,prepare:true,actor:{admin:true}};
  let reply=early;
  const calls=[];
  t.mock.method(globalThis,"fetch",async(url,init)=>{
    assert.equal(url,"/api/projects");
    assert.equal(init.cache,"no-store");
    calls.push(JSON.parse(init.body));
    return Response.json(reply);
  });

  const list=()=>projectCall({op:"list",workYear:1999,prepareYear:1999,session:"override"},{prepare:true});
  await assert.rejects(projectCall({op:"list",prepareYear:2027}),/학년도/);
  assert.equal(calls.length,0);
  assert.deepEqual(await list(),early);
  assert.deepEqual(calls,[{op:"list",workYear:2026,prepareYear:2027,session:"sample"}]);
  for (const patch of [{year:2026},{prepare:false},{actor:{admin:false}}]) {
    reply={...early,...patch};
    await assert.rejects(list(),/불러오지 못했습니다/);
  }
  reply=early;
  const switched=list();
  session="changed";
  await assert.rejects(switched,/계정/);
  const pending=list();
  t.mock.timers.setTime(rollover);
  await assert.rejects(pending,/학년도/);
  await assert.rejects(list(),/학년도/);
  assert.equal(calls.length,6);
});
