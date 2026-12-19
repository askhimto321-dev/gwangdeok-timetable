import test from "node:test";
import assert from "node:assert/strict";
import { scriptCall } from "../src/scriptBackupClient.js";
import { WORK_YEAR } from "../src/yearScope.js";

const fresh = {ok:true,state:"off",mine:true,revision:""};
const pair = {
  ...fresh,state:"pending",revision:"link-test",expiresAt:Date.now()+900000,
  pairCode:"X".repeat(43),recoveryKey:"ab".repeat(32)
};

function server(t,reply) {
  const requests = [];
  t.mock.method(globalThis,"fetch",async (url,init)=>{
    assert.equal(url,"/api/backup/script");
    assert.equal(init.method,"POST");
    assert.equal(init.cache,"no-store");
    assert.equal(init.credentials,"same-origin");
    assert.equal(init.redirect,"error");
    const body = JSON.parse(init.body);
    requests.push(body);
    return Response.json(reply(body));
  });
  return requests;
}

test("연결 코드와 복구 키는 최초 설정에서만 반환하고 상태 조회나 승인에 보내지 않는다", async t=>{
  const requests = server(t,body=>body.op==="activate"?{...fresh,state:"active",revision:"next"}:pair);
  const {setup,status} = await scriptCall("begin",{revision:"",workYear:1,session:"invalid"});
  assert.equal(requests[0].workYear,WORK_YEAR);
  assert.notEqual(requests[0].session,"invalid");
  assert.equal(setup.recoveryKey,pair.recoveryKey);
  assert.ok(setup.script.includes(pair.pairCode));
  assert.ok(!setup.script.includes(pair.recoveryKey));
  assert.ok(!("pairCode" in status) && !("recoveryKey" in status));
  assert.deepEqual(await scriptCall("status",pair),{status});
  const approved = {pin:"012345",authorized:true,keySaved:true,revision:pair.revision};
  const result = await scriptCall("activate",{...pair,...approved});
  assert.equal(result.status.state,"active");
  assert.equal(requests[2].includeLatest,false);
  assert.equal(requests[2].pin,approved.pin);
  await scriptCall("activate",{...approved,includeLatest:true});
  assert.equal(requests[3].includeLatest,true);
  assert.ok(requests.every(body=>!("pairCode" in body) && !("recoveryKey" in body)));
});

test("6자리 확인 번호, 키 보관, 학교 승인이 없으면 전송하지 않는다", async t=>{
  const requests = server(t,()=>fresh);
  for (const change of [{pin:"12345"},{pin:123456},{pin:"123a56"},{authorized:false},{keySaved:"true"}])
    await assert.rejects(scriptCall("activate",{pin:"123456",authorized:true,keySaved:true,...change}),/확인 번호/);
  assert.equal(requests.length,0);
});

test("관리 요청은 버전과 해당 확인 값만 전달한다", async t=>{
  const requests = server(t,()=>fresh);
  for (const op of ["cancel","pause","resume","disconnect","latest"])
    await scriptCall(op,{...pair,confirm:true,authorized:true,pin:"012345"});
  assert.deepEqual(requests.map(({session,workYear,revision,...body})=>{assert.equal(revision,pair.revision);return body;}),[
    {op:"cancel"},{op:"pause",authorized:true},{op:"resume",authorized:true},
    {op:"disconnect",confirm:true},{op:"latest"}
  ]);
});

test("다른 관리자 또는 잘못된 설정 응답이나 HTML 오류에서 비밀값을 노출하지 않는다", async t=>{
  let response;
  t.mock.method(globalThis,"fetch",async()=>response);
  for (const change of [{mine:false},{revision:""},{state:"active"},{recoveryKey:""},{pairCode:""}]) {
    response=Response.json({...pair,...change});
    await assert.rejects(scriptCall("begin"),error=>!error.message.includes(pair.pairCode) && !error.message.includes(pair.recoveryKey));
  }
  response=new Response("<html>error</html>",{status:503});
  await assert.rejects(scriptCall("status"),/다시 조회/);
});
