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

test("긴 조회는 취소하고 재시도할 수 있으며, 저장·제출은 조회 제한 시간으로 중단하지 않는다", async t=>{
  t.mock.timers.enable({apis:["Date","setTimeout"],now:Date.parse("2026-12-20T01:00:00Z")});
  const {projectCall}=await import("../src/projectClient.js");
  const before=Object.getOwnPropertyDescriptor(globalThis,"localStorage");
  Object.defineProperty(globalThis,"localStorage",{configurable:true,value:{getItem:()=>"sample"}});
  t.after(()=>before ? Object.defineProperty(globalThis,"localStorage",before) : delete globalThis.localStorage);
  const reply={ok:true,year:2027,prepare:true,actor:{admin:true}};
  const calls=[];
  let offline=false;
  t.mock.method(globalThis,"fetch",async(url,{signal,body})=>{
    const {op}=JSON.parse(body);
    calls.push(op);
    if(offline)throw new TypeError("offline");
    if(["savePlan","submitReport"].includes(op)){
      assert.equal(signal,undefined);
    }else if(calls.length<=3){
      return new Promise((_,reject)=>signal.addEventListener("abort",()=>reject(signal.reason),{once:true}));
    }
    return Response.json(reply);
  });
  const run=op=>projectCall({op},{prepare:true});
  for(const op of ["list","photos","previousRoster"]){
    const result=assert.rejects(run(op),/시간.*중단/);
    t.mock.timers.tick(20000);
    await result;
  }
  offline=true;
  await assert.rejects(run("list"),/연결을 확인/);
  offline=false;
  for(const op of ["list","savePlan","submitReport"])assert.deepEqual(await run(op),reply);
  assert.equal(calls.length,7);
});

test("전송 결과가 불명확할 때 본문 없이 저장 여부를 확인하고 같은 내용·같은 요청 번호로 재시도한다",async t=>{
  t.mock.timers.enable({apis:["Date"],now:Date.parse("2026-12-20T01:00:00Z")});
  const {projectSubmission}=await import("../src/projectClient.js");
  const before=Object.getOwnPropertyDescriptor(globalThis,"localStorage");
  let token="sample";
  Object.defineProperty(globalThis,"localStorage",{configurable:true,value:{getItem:()=>token}});
  t.after(()=>before ? Object.defineProperty(globalThis,"localStorage",before) : delete globalThis.localStorage);
  const requests=[];
  t.mock.method(globalThis,"fetch",async(url,{body})=>{
    requests.push(JSON.parse(body));
    if(requests.length===1)throw new TypeError("offline");
    if(requests.length===3)return Response.json({ok:false},{status:503});
    return Response.json({ok:true,year:2027,prepare:true,actor:{admin:true},recorded:false});
  });
  const project={title:"초안",members:[]};
  const send=projectSubmission({op:"apply",project},{prepare:true});
  await assert.rejects(send(),{unconfirmed:true});
  project.title="수정한 글";
  assert.equal((await send(true)).recorded,false);
  await assert.rejects(send(),{unconfirmed:true});
  assert.equal(requests.length,3);
  assert.ok(requests[0].requestId);
  assert.equal(requests[1].op,"checkRequest");
  assert.equal(requests[1].project,undefined);
  assert.equal(requests[1].requestId,requests[0].requestId);
  assert.deepEqual(requests[2],requests[0]);
  token="another";
  await assert.rejects(send(),/계정/);
  assert.equal(requests.length,3);
});
