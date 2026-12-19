import test from "node:test";
import assert from "node:assert/strict";
import { verifyRestore } from "../netlify/lib/restoreCheck.mjs";
import { schoolStorageKey, schoolYearAt } from "../src/schoolYear.js";

const year = schoolYearAt();
const key = k => schoolStorageKey(k,year);
const bundle = data => ({site:"kdtime",version:1,snapId:"sample",year,
  exportedAt:new Date(Date.UTC(year,3,1)).toISOString(),count:Object.keys(data).length,data});
const passed = n => ({passed:true,total:n,restored:n,identical:n,normalized:0,different:0,missing:0,
  empty:0,linked:0,repeated:n,safety:n,issue:""});

test("각 요청은 빈 저장소에 두 번 복원하고 사본을 대조한 집계만 반환한다", async () => {
  const sample = bundle({[key("kd_tt")]:{nested:["비공개",false,null]},[key("kd_meta")]:0,
    [key("kd_notices")]:[],[key("kd_rooms")]:"",kd_staff_notices:false});
  const original = structuredClone(sample);
  const checks = await Promise.all([verifyRestore(sample),verifyRestore(bundle({[key("kd_tt")]:1}))]);
  assert.deepEqual(checks,[passed(5),passed(1)]);
  assert.deepEqual(sample,original);
});

test("구 학기 표기·학년별 재정렬과 추가 연동 사본은 원본 그대로인 자료와 구별한다", async () => {
  const sample = bundle({
    [key("kd_roster")]:{"1-1":{"10101":{name:"가상"}}},
    kd_grades_admission:[{targetGrade:3,id:7},{id:8}],
    kd_grades_admission_grade_2:[{id:8,targetGrade:2}],
    kd_grades_admission_docs_grade_1:[{id:9}],
  });
  const original = structuredClone(sample);
  assert.deepEqual(await verifyRestore(sample),{...passed(4),identical:1,normalized:3,linked:5});
  assert.deepEqual(sample,original);
});

test("빈 항목은 별도 집계하고 전체 성공으로 처리하지 않는다", async () => {
  const partial = await verifyRestore(bundle({[key("kd_tt")]:{},[key("kd_rooms")]:null}));
  assert.match(partial.issue,/제외/);
  assert.deepEqual(partial,{...passed(1),passed:false,empty:1,total:2,issue:partial.issue});
  const empty = await verifyRestore(bundle({[key("kd_tt")]:null}));
  assert.equal(empty.passed,false);
  assert.equal(empty.empty,1);
  assert.equal(empty.restored,0);
});

test("명단 오류나 학년별 불일치는 전체 복원을 막고 원문과 예외는 노출하지 않는다", async () => {
  for (const [data,reason] of [
    [{[key("kd_roster")]:{"1-1":{"비공개":{name:"비공개"}}}},/명단/],
    [{kd_grades_admission:[],kd_grades_admission_grade_1:[{id:"비공개"}]},/대입 자료/],
    [{kd_accounts:"비공개"},/확인/],
    [{[key("kd_rooms")]:{toJSON(){throw new Error("비공개");}}},/확인/],
  ]) {
    const result = await verifyRestore(bundle({[key("kd_tt")]:{},...data}));
    assert.equal(result.passed,false);
    assert.equal(result.restored,0);
    assert.equal(result.safety,0);
    assert.match(result.issue,reason);
    assert.doesNotMatch(JSON.stringify(result),/비공개|kd_/);
  }
});

test("전체 복원이 막히면 연관된 범위별로 별도 검사하되 일괄 성공으로 계산하지 않는다",async()=>{
  const report = await verifyRestore(bundle({
    [key("kd_tt")]:{demo:true},[key("kd_meta")]:1,
    kd_grades_admission_docs:[],kd_grades_admission_docs_grade_2:[{id:1}],
    kd_grades_admission:[],
  }));
  assert.equal(report.passed,false);
  assert.equal(report.restored,0);
  assert.match(report.issue,/별도 검사에서 3개.*대입 자료 목록/);
  assert.doesNotMatch(report.issue,/kd_|demo|대입 전형표/);
});
