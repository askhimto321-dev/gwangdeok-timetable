import test from "node:test";
import assert from "node:assert/strict";
import { checkDriveFile } from "../src/driveRestoreCheckClient.js";
import { WORK_YEAR } from "../src/yearScope.js";
import { READ_PART } from "../src/driveCodec.js";

const file = new File(["KDTIME-KDT-1\n",new Uint8Array(17000).fill(245)],"download");
const success = {ok:true,year:WORK_YEAR,exportedAt:WORK_YEAR+"-04-01T00:00:00.000Z",
  passed:true,source:"match",sourceCount:3,total:3,restored:3,identical:2,normalized:1,
  different:0,missing:0,empty:0,linked:2,repeated:3,safety:3,issue:""};

function mock(t,reply) {
  const previous = Object.getOwnPropertyDescriptor(globalThis,"localStorage");
  const state = {session:"mock",calls:[]};
  Object.defineProperty(globalThis,"localStorage",{configurable:true,value:{getItem:()=>state.session}});
  t.after(()=>previous ? Object.defineProperty(globalThis,"localStorage",previous) : delete globalThis.localStorage);
  t.mock.method(globalThis,"fetch",async(url,init)=>{
    state.calls.push({url,init});
    return reply();
  });
  return state;
}

test("확장자가 없는 백업도 검사 경로에 암호문과 요청 정보만 전달한다", async t=>{
  const {calls} = mock(t,()=>Response.json(success));
  assert.deepEqual(await checkDriveFile(file,"revision"),success);
  assert.equal(calls.length,1);
  const [{url,init}] = calls;
  assert.equal(url,"/api/backup/script-check");
  assert.equal(init.method,"POST");
  assert.equal(init.credentials,"same-origin");
  assert.equal(init.cache,"no-store");
  assert.equal(init.redirect,"error");
  assert.deepEqual(JSON.parse(init.body),{op:"verify",workYear:WORK_YEAR,revision:"revision",session:"mock",
    data:Buffer.from(await file.arrayBuffer()).toString("base64")});
});

test("잘못된 파일·크기, 취소한 요청, 만료된 로그인은 전송하지 않는다", async t=>{
  const state = mock(t,()=>Response.json(success));
  for (const bad of [new Blob(),new Blob(["invalid".repeat(50)]),new Blob(["KDTIME-KDT-1\n"]),{size:READ_PART+1}])
    await assert.rejects(checkDriveFile(bad,"revision"),/파일/);
  await assert.rejects(checkDriveFile(file,"revision",AbortSignal.abort()),/로그인/);
  state.session="";
  await assert.rejects(checkDriveFile(file,"revision"),/로그인/);
  assert.equal(state.calls.length,0);
});

test("대조 불가와 불일치는 구분하고 잘못된 통과 판정이나 오류 원문은 표시하지 않는다", async t=>{
  let response;
  const state = mock(t,()=>response);
  for (const source of ["different","missing","unavailable"]) {
    response=Response.json({...success,source,passed:false});
    assert.equal((await checkDriveFile(file,"revision")).source,source);
  }
  for (const bad of [{source:"different"},{restored:2},{safety:1},{repeated:2},{missing:1},{different:1},{year:WORK_YEAR-1}]) {
    response=Response.json({...success,...bad});
    await assert.rejects(checkDriveFile(file,"revision"),/검사 결과/);
  }
  response=Response.json({error:"private"},{status:422});
  await assert.rejects(checkDriveFile(file,"revision"),err=>!err.message.includes("private"));
  response=Response.json(success);
  const pending=checkDriveFile(file,"revision");
  state.session="switched";
  await assert.rejects(pending,/로그인/);
});
