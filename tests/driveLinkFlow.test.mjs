import test from "node:test";
import assert from "node:assert/strict";
import { createDriveFlow, parseWebClient } from "../src/driveLinkFlow.js";

const redirect = "https://example.invalid/api/backup/drive/callback";
const web = {client_id:"123-test.apps.googleusercontent.com", client_secret:"mock-private-value", redirect_uris:[redirect]};
const begin = {ok:true, ticket:"t".repeat(64), url:"https://accounts.google.com/o/oauth2/v2/auth?state=mock"};
const finish = {ok:true, pending:false, account:"m***@example.invalid", folderName:"모의 폴더", recoveryKey:"ab".repeat(32), renewal:false};
const approved = {automatic:true, authorized:true, keySaved:true};
const status = {ok:true, enabled:true, configured:true, web:{linked:true, mine:true}};

test("웹 앱 JSON에서 필요한 두 값과 이 사이트의 반환 주소만 보낸다", () => {
  const raw = {web:{...web, project_id:"other", redirect_uris:["https://else.invalid",redirect]}, extra:"private"};
  assert.deepEqual(parseWebClient(JSON.stringify(raw),redirect),web);
  for (const invalid of [`{"web":"${web.client_secret}"`, JSON.stringify({installed:web}),
    ...[{client_id:"wrong.invalid"}, {client_secret:""}, {redirect_uris:[redirect+"x"]}].map(p=>JSON.stringify({web:{...web,...p}}))]) {
    assert.throws(()=>parseWebClient(invalid,redirect), error=>!error.message.includes(web.client_secret));
  }
});

function setup(t, overrides = {}) {
  t.mock.timers.enable({apis:["Date","setTimeout"], now:Date.parse("2026-12-01T00:00:00Z")});
  const calls = [], states = [];
  const call = async (op,args) => {
    calls.push({op,args});
    return overrides[op] ? overrides[op]() : {begin,finish,activate:status,cancel:{ok:true}}[op];
  };
  const flow = createDriveFlow({call, change:s=>states.push(s)});
  const tick = async ms => {
    t.mock.timers.tick(ms);
    await new Promise(resolve=>setImmediate(resolve));
  };
  return {flow, states, tick, sent:op=>calls.filter(c=>c.op===op).map(c=>c.args)};
}

test("Google 동의 주소가 아닌 응답은 열지 않고 확인 요청도 보내지 않는다", async t => {
  for (const url of ["https://accounts.google.com.example.invalid/auth","http://accounts.google.com/auth"]) {
    const {flow,states,tick,sent} = setup(t,{begin:()=>({...begin,url})});
    await flow.start();
    await tick(5000);
    assert.equal(states.at(-1).phase,"error");
    assert.ok(!states.some(s=>s.phase==="pending"));
    assert.deepEqual(sent("finish"),[]);
    t.mock.timers.reset();
  }
});

test("이전 확인이 끝나야 다시 조회하고 복구 키 보관과 학교 승인을 모두 확인한 뒤 한 번만 활성화한다", async t => {
  const first = Promise.withResolvers();
  let queried = false;
  const {flow,states,tick,sent} = setup(t,{finish:()=>{if (queried) return finish; queried=true; return first.promise;}});
  await flow.start();
  assert.equal(states.at(-1).url,begin.url);
  await tick(2499);
  assert.deepEqual(sent("finish"),[]);
  await tick(1);
  await tick(7500);
  assert.deepEqual(sent("finish"),[{ticket:begin.ticket}]);
  first.resolve({ok:true,pending:true});
  await tick(0);
  await tick(2500);
  assert.equal(states.at(-1).phase,"confirm");
  assert.equal(states.at(-1).recoveryKey,finish.recoveryKey);
  for (const flag of ["authorized","keySaved"]) await flow.activate({...approved,[flag]:false});
  assert.deepEqual(sent("activate"),[]);
  await Promise.all([flow.activate(approved),flow.activate(approved)]);
  assert.deepEqual(sent("activate"),[{ticket:begin.ticket,...approved}]);
  assert.equal(states.at(-1).phase,"complete");
  await tick(600000);
  assert.equal(sent("finish").length,2);
  assert.deepEqual(sent("cancel"),[]);
});

test("재인증 후에도 수동 백업을 선택하면 자동 백업을 켜지 않는다", async t => {
  const {flow,states,tick,sent} = setup(t,{finish:()=>({...finish,renewal:true})});
  await flow.start();
  await tick(2500);
  assert.equal(states.at(-1).renewal,true);
  await flow.activate({...approved,automatic:false});
  assert.deepEqual(sent("activate"),[{ticket:begin.ticket,...approved,automatic:false}]);
});

test("복구 키가 불완전하면 키를 노출하거나 백업을 켜지 않는다", async t => {
  const invalid = finish.recoveryKey.slice(1);
  const {flow,states,tick,sent} = setup(t,{finish:()=>({...finish,recoveryKey:invalid})});
  await flow.start();
  await tick(2500);
  assert.equal(states.at(-1).phase,"error");
  assert.ok(!JSON.stringify(states).includes(invalid));
  await flow.activate(approved);
  assert.deepEqual(sent("activate"),[]);
  assert.deepEqual(sent("cancel"),[{ticket:begin.ticket}]);
});

for (const op of ["begin","finish"]) test(`${op} 응답이 취소보다 늦어도 한 번만 취소하고 이전 화면으로 돌아가지 않는다`, async t => {
  const late = Promise.withResolvers();
  const {flow,states,tick,sent} = setup(t,{[op]:()=>late.promise});
  const started = flow.start();
  await tick(0);
  if (op==="finish") await tick(2500);
  assert.equal(sent(op).length,1);
  flow.cancel();
  flow.cancel();
  late.resolve(op==="begin" ? begin : finish);
  await started;
  await tick(600000);
  assert.deepEqual(sent("cancel"),[{ticket:begin.ticket}]);
  assert.equal(sent("finish").length,op==="finish" ? 1 : 0);
  assert.ok(!states.some(s=>["confirm","complete","error"].includes(s.phase)));
});

test("10분이 지나면 확인을 멈추고 만료된 연결을 취소한다", async t => {
  const {flow,states,tick,sent} = setup(t,{finish:()=>({ok:true,pending:true})});
  await flow.start();
  await tick(599999);
  assert.equal(states.at(-1).phase,"pending");
  await tick(1);
  assert.equal(states.at(-1).phase,"error");
  assert.deepEqual(sent("cancel"),[{ticket:begin.ticket}]);
  const count = sent("finish").length;
  await tick(5000);
  assert.equal(sent("finish").length,count);
});
