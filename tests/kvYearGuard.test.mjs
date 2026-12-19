import test, {mock} from "node:test";
import assert from "node:assert/strict";

const rows = new Map(), writes = [];
const db = {collection: () => ({doc: key => ({
  get: async () => ({exists:rows.has(key), data:()=>rows.get(key)}),
  set: async data => {writes.push(key);rows.set(key,data);},
  delete: async () => {writes.push(key);rows.delete(key);},
})})};
mock.module("../netlify/lib/kdServer.mjs", {namedExports:{admin:()=>({db})}});
const {readKv, writeKv} = await import("../netlify/lib/kv.mjs");
const key = "kd_accounts";
const text = JSON.stringify({students:[{name:"예시 A"},{name:"예시 B"}]});
function seed(parts) {
  rows.clear();
  writes.length=0;
  rows.set(key,{chunked:true,batchId:"batch",chunks:parts.length,encoding:"base64-utf8",byteLength:Buffer.byteLength(text)});
  parts.forEach((data,index)=>rows.set(key+"__chunk__batch__000"+index,{index,key,batchId:"batch",data:Buffer.from(data).toString("base64")}));
}

test("조각이 누락되어도 JSON 문법이 유효한 경우 계정 읽기와 재저장을 모두 중단한다",async()=>{
  const [a,b]=text.split("},{");
  const parts=[a+"}",",{"+b.slice(0,-2),"]}"];
  assert.equal(parts.join(""),text);
  assert.equal(JSON.parse(parts[0]+parts[2]).students.length,1);
  seed(parts);
  rows.delete(key+"__chunk__batch__0001");
  const before=structuredClone(rows);
  await assert.rejects(readKv(key,{}));
  await assert.rejects(writeKv(key,{students:[]}));
  assert.deepEqual(rows,before);
  assert.deepEqual(writes,[]);
});

test("서버는 분할 자료의 순서·묶음·길이·문자열 손상을 확인하고 임의로 빈 계정을 만들지 않는다",async()=>{
  const bytes=Buffer.from(text);
  for(const patch of [{key:"other"},{batchId:"old"},{index:1},{data:"!!"},{data:"AA=="}]){
    seed([bytes]);
    Object.assign(rows.get(key+"__chunk__batch__0000"),patch);
    await assert.rejects(readKv(key,{}));
  }
  const invalid = Buffer.from(bytes);
  invalid[invalid.indexOf("예")]=255;
  seed([invalid]);
  await assert.rejects(readKv(key,{}));
  for(const data of [{value:text,byteLength:3},{value:""},{value:"null"},{value:"[]"},{value:'{"students":{}}'},{value:"{"}]){
    rows.set(key,data);
    await assert.rejects(readKv(key,{}));
    await assert.rejects(writeKv(key,{}));
    assert.deepEqual(writes,[]);
  }
});

test("이전 형식과 한글 경계에서 분할된 유효한 계정은 원래대로 읽는다",async()=>{
  const bytes=Buffer.from(text), split=bytes.indexOf("예")+1;
  seed([bytes.subarray(0,split),bytes.subarray(split)]);
  assert.deepEqual(await readKv(key),JSON.parse(text));
  delete rows.get(key).byteLength;
  assert.deepEqual(await readKv(key),JSON.parse(text));
  rows.set(key,{value:text});
  assert.deepEqual(await readKv(key),JSON.parse(text));
  rows.delete(key);
  assert.equal(await readKv(key,"missing"),"missing");
});

test("서버 원본에 저장된 검증값과 다른 동일 길이 JSON의 재저장을 차단한다",async()=>{
  rows.clear();
  await writeKv(key,JSON.parse(text));
  assert.match(rows.get(key).sha256,/^[a-f0-9]{64}$/);
  rows.get(key).value=text.replace("A","Z");
  await assert.rejects(readKv(key));
  await assert.rejects(writeKv(key,JSON.parse(text)));
  assert.equal(rows.get(key).value,text.replace("A","Z"));
});

test("공개 계정 재생성은 다른 자료나 원본의 오류를 무시하지 않는다", async () => {
  rows.clear();
  writes.length = 0;
  for (const [name, value] of [[key, '{"students":null}'], [key, '{"monitors":{}}'], [key, '{"teacher":null}'], ["kd_roster", "{"]]) {
    rows.set(name, {value});
    await assert.rejects(writeKv(name, {}, {rebuildPublicAccounts:true}));
    assert.equal(rows.get(name).value, value);
  }
  rows.set("kd_accounts_public", {value:"{"});
  await assert.rejects(readKv("kd_accounts_public"));
  await assert.rejects(writeKv("kd_accounts_public", {}));
  assert.deepEqual(writes, []);
});
