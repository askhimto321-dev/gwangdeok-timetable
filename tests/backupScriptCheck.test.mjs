import test from "node:test";
import assert from "node:assert/strict";
import { scriptCheckHandler, config } from "../netlify/functions/backup-script-check.mjs";
import { scriptHandler } from "../netlify/functions/backup-script.mjs";
import { scriptSyncHandler } from "../netlify/functions/backup-script-sync.mjs";
import { schoolYearAt } from "../src/yearScope.js";

const site="https://kdtime.netlify.app", preview="https://preview.example.invalid";
const body={op:"verify",workYear:schoolYearAt(),revision:"demo",session:"demo",data:"AA=="};
const request=({url=site,method="POST",origin=site,headers={},patch={},raw=JSON.stringify({...body,...patch})}={})=>
  new Request(url+config.path,{method,headers:{"content-type":"application/json",...(origin ? {origin} : {}),...headers},
    ...(method==="GET" ? {} : {body:raw})});
function fixture() {
  const calls=[];
  const options={
    authenticate:async session=>({kind:"teacher",id:"one",extras:session==="demo" ? [{kind:"admin",id:"two"}] : []}),
    store:()=>({db:{}}),
    service:()=>({verifyFile:async(id,data)=>{calls.push({id,data});return {ok:true,passed:true};}}),
  };
  const check=async(params,status)=>{
    const response=await scriptCheckHandler(options)(request(params));
    assert.equal(response.status,status);
    assert.equal(response.headers.get("cache-control"),"no-store");
    const result=await response.json();
    assert.equal(result.ok,status===200);
    return result;
  };
  return {calls,options,check};
}

test("복원 검사는 운영 홈페이지에서 현재 학년도 관리자 세션으로만 요청할 수 있다",async()=>{
  assert.deepEqual(config,{path:"/api/backup/script-check"});
  const {calls,check,options}=fixture();
  for (const [params,status] of [
    [{url:preview},403],[{origin:null},403],[{origin:preview},403],[{method:"GET"},405],
    [{headers:{"content-type":"text/plain"}},415],[{raw:"{"},400],
    [{patch:{session:null,token:"demo"}},401],[{patch:{session:"teacher",kind:"admin"}},403],
    [{patch:{workYear:body.workYear-1}},409],[{patch:{op:"disconnect"}},400],[{patch:{op:"next"}},400],
  ]) await check(params,status);
  assert.equal((await scriptHandler(options)(request())).status,400);
  assert.deepEqual(calls,[]);
  assert.deepEqual(await check({patch:{id:"ignored"}},200),{ok:true,passed:true});
  assert.deepEqual(calls,[{id:"two",data:{...body,id:"ignored"}}]);
});

test("검사 전용 주소에서만 파일을 받고 길이 헤더와 실제 읽은 바이트 수를 모두 제한한다",async()=>{
  const {calls,check,options}=fixture();
  const params={patch:{data:"A".repeat(4*1024*1024)}};
  for (const handler of [scriptHandler,scriptSyncHandler])
    assert.equal((await handler(options)(request(params))).status,413);
  await check({headers:{"content-length":"5000000"}},413);
  await check({headers:{"content-length":"1"},patch:{data:"한".repeat(1500000)}},413);
  assert.equal(calls.length,0);
  await check(params,200);
  assert.equal(calls.length,1);
});

test("검사 중 내부 오류가 발생해도 파일 내용과 예외 메시지가 응답이나 로그에 남지 않는다",async t=>{
  const {options,check}=fixture();
  const logs=["log","warn","error"].map(name=>t.mock.method(console,name,()=>{}));
  options.service=()=>({verifyFile:async(_,data)=>{throw new Error("모의 오류 "+data.data);}});
  const result=await check({},502);
  assert.doesNotMatch(JSON.stringify(result),/모의 오류|AA==/);
  for (const log of logs) assert.equal(log.mock.callCount(),0);
});
