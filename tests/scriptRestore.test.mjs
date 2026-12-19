import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { localFilePlan, openLocalBundle } from "../src/driveClient.js";
import { MAX_FILE, READ_PART, sealBundle } from "../src/driveCodec.js";
import { driveRows, prepareDriveRestore } from "../src/driveRestore.js";

const snapId = "20261219-1200-00000-aabbccddeeff";
const base = `KDTIME_2026학년도_${snapId}.kdt`;
const other = base.replace("aabbccddeeff","112233445566");
const key = randomBytes(32).toString("hex");
const mock = content => ({
  site:"kdtime", version:1, year:2026, snapId, exportedAt:"2026-12-19T03:00:00.000Z", count:1,
  data:{kd_staff_notices:[{title:"모의 공지",content}]},
});
const three = n => String(n).padStart(3,"0");
const piece = (n,total=2,size=READ_PART,name=base) => ({
  name:`${name}.${three(n)}-of-${three(total)}`, size, arrayBuffer:assert.fail,
});

test("단일 .kdt는 PC·웹 앱·내 드라이브에서 모두 열리고, 직전 학년도 복원은 계속 막는다",async t=>{
  const bundle = mock("연습 자료");
  const bytes = await sealBundle(bundle,key);
  for (const name of [base, "직접 보관.KDT", "KDTIME_2026학년도_20261219_120000_000_aabbccddeeff.kdt", "KDTIME_PC_2026학년도_"+snapId+".kdt"]) {
    const file = new File([bytes],name);
    assert.deepEqual(await openLocalBundle(file,key),bundle);
    assert.deepEqual(await openLocalBundle([file],key),bundle);
  }
  await assert.rejects(openLocalBundle([new File([bytes],other)],key),/회차/);
  const restored = await openLocalBundle(new File([bytes],base),key);
  t.mock.timers.enable({apis:["Date"], now:Date.parse("2027-04-01T00:00:00Z")});
  assert.equal(driveRows(restored,2027).length,1);
  await assert.rejects(prepareDriveRestore({bundle:restored,year:2027,keys:["kd_staff_notices"],inventory:assert.fail}),/읽기 전용/);
  assert.throws(()=>driveRows(restored,2028),/직전 학년도/);
});

test("역순·한글 자모 분리 파일을 모아 검증하고, 키 오류·변조·파일과 실제 회차 불일치를 거부한다",async()=>{
  const bundle = mock(randomBytes(READ_PART+4096).toString("base64"));
  const bytes = await sealBundle(bundle,key);
  assert.ok(bytes.length>READ_PART && bytes.length<=2*READ_PART);
  const parts = (name=base) => [
    new File([bytes.subarray(READ_PART)], piece(2,2,0,name).name.normalize("NFD")),
    new File([bytes.subarray(0,READ_PART)], piece(1,2,0,name).name),
  ];
  const opened = await openLocalBundle(parts(),key);
  assert.ok(opened.data.kd_staff_notices[0].content===bundle.data.kd_staff_notices[0].content);
  await assert.rejects(openLocalBundle(parts(),randomBytes(32).toString("hex")),/복구 키/);
  await assert.rejects(openLocalBundle(parts(other),key),/회차/);
  await assert.rejects(openLocalBundle(parts(base.replace("2026학년도","2027학년도")),key),/학년도/);
  bytes[READ_PART] ^= 1;
  await assert.rejects(openLocalBundle(parts(),key),/복구 키/);
});

test("누락·중복·회차 혼합·잘못된 분할 번호·압축 파일은 내용을 읽기 전에 차단한다",async()=>{
  const bad = [
    [[],/한 회차/], [[piece(2)],/1번이 빠졌/], [[piece(1),piece(1)],/중복/],
    [[piece(1),piece(2,2,1,other)],/섞였/], [[piece(1),piece(2,3)],/섞였/],
    [[piece(1),piece(2,2,1,base.replace("2026학년도","2027학년도"))],/섞였/],
    [[piece(1),{name:base,size:1}],/원래 이름/], [[{name:"내 드라이브.zip",size:1}],/압축/],
    [[{name:base+".01-of-02",size:1}],/원래 이름/], [[{name:base+".001-of-002.txt",size:1}],/원래 이름/],
    [[piece(0)],/분할 번호/], [[piece(3)],/분할 번호/], [[piece(1,1)],/분할 번호/], [[piece(1,23)],/분할 번호/],
    [[piece(1,2,0)],/빈 파일/], [[piece(1,2,READ_PART-1),piece(2)],/크기/],
    [[piece(1),piece(2,2,READ_PART+1)],/크기/], [[{name:base,size:MAX_FILE+1}],/64MB/],
  ];
  for (const [files,pattern] of bad) await assert.rejects(openLocalBundle(files,key),pattern);
  await assert.rejects(openLocalBundle([{name:base,size:20,arrayBuffer:async()=>new ArrayBuffer(19)}],key),/끝까지/);
});

test("64MB까지 분할 번호대로 정렬하고 한도 초과는 조립 전에 막는다",()=>{
  const files = Array.from({length:22},(_,i)=>piece(i+1,22)).reverse();
  files[0].size = MAX_FILE-21*READ_PART;
  const plan = localFilePlan(files);
  assert.equal(plan.size,MAX_FILE);
  assert.deepEqual(plan.files,[...files].reverse());
  files[0].size++;
  assert.throws(()=>localFilePlan(files),/64MB/);
  assert.throws(()=>localFilePlan([...files,piece(1)]),/최대/);
});
