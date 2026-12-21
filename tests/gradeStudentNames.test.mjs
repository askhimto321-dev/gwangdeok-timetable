import test from "node:test";
import assert from "node:assert/strict";
import { WORK_YEAR as year } from "../src/yearScope.js";
import { studentDraft, studentEditPatch } from "../src/teacherScoreEntry.js";
import { mergeScoreEdits } from "../src/gradeWorkspaceMerge.js";
import { gradeStudentIndex, gradeNameSummary, hasGradeRoster, gradeOverrideIds, gradeNameValue, addGradeName } from "../src/gradeStudentNames.js";

const term = { year, grade:2, semester:2, subject:"기하" };
const exam = students => ({...term, students});
const run = options => gradeStudentIndex({ ...term, semester:"sem2", ...options });
const part = { 20101:{score:80}, 20102:{score:0} };
const names = { 20101:{name:"예시 가"}, 20102:{name:"예시 나"} };

test("기하 정기시험에 이름이 없어도 수행·다른 시험·분할 지필의 같은 학번을 대조한다", () => {
  for (const more of [
    { performance:[exam(names),exam(part)] },
    { written:[exam(part),exam(names)] },
    { written:[{...exam(part),parts:{mc:{students:names}}}] },
    { written:[{...exam(part),parts:{essay:{students:names}}}] },
  ]) {
    const data = { written:[exam(part)], ...more };
    const original = structuredClone(data);
    const {index,missing,total} = run(data);
    assert.equal(total,2);
    assert.equal(missing,0);
    assert.equal(index["20101"].name,"예시 가");
    assert.equal(index["20102"].name,"예시 나");
    assert.deepEqual(data,original);
  }
});

test("학기 순서와 공백에 관계없이 현재 학기 명단을 쓰고 빈 이름은 이전 학기에서 보완한다", () => {
  const rosters = { "2-sem2":{20101:{name:"예시 가"},20102:{name:"  "}}, "2-1":{20101:{name:"이전 이름"},20102:names[20102],20103:{name:"미수강"}} };
  for (const map of [rosters, Object.fromEntries(Object.entries(rosters).reverse())]) {
    const result = run({ rosters:map, written:[exam(part)] });
    assert.equal(result.index[20101].name,"예시 가");
    assert.equal(result.index[20102].name,"예시 나");
    assert.equal(result.total,2);
    assert.equal(result.missing,0);
  }
});

test("충돌하면 임의 연결하지 않고 직접 입력한 이름은 우선한다", () => {
  const result = run({ roster:names, written:[exam({20101:{name:"다른 이름"},20102:{name:"다른 이름"}})],
    studentOverrides:{20101:{name:"   "},20102:{name:"직접 입력"}} });
  assert.equal(result.index[20101].name,"");
  assert.equal(result.index[20102].name,"직접 입력");
  assert.equal(result.missing,1);
});

test("같은 입학연도·학년의 성적만 보완에 쓰고 잘못된 학번과 다른 학생은 연결하지 않는다", () => {
  const result = run({ written:[exam({...part,10101:{},20103:{},20104:{},20105:{},20106:{}})],
    semesterData:{[(year-1)+":2-1"]:{students:{20101:names[20101],20104:{name:"오류",entryYear:year}}},
      [year+":2-2"]:{students:names},[(year-1)+":1-2"]:{students:names}},
    roster:{10101:{name:"다른 학년"},20103:{sid:"20104",name:"다른 학번"},20105:{name:"이름 미연결"}},
    performance:[{...exam(names),year:year-1},{...exam(names),grade:1},{...exam(names),semester:1}] });
  assert.equal(result.index[20101].name,"예시 가");
  assert.equal(result.total,7);
  assert.equal(result.missing,6);
});

test("관리자 집계는 해당 학기 공동본의 중복 없는 인원만 반환하며 학생 정보를 포함하지 않는다", () => {
  const data = { ...term, written:[exam(part),exam(part)], studentOverrides:{20103:{name:"예시 다"}} };
  const rows = gradeNameSummary({a:data,b:{...data,year:year-1},c:{...data,semester:1},d:{...term}},2,"sem2",{"2-sem2":{20101:names[20101]}});
  assert.deepEqual(rows,[{subject:"기하",total:3,missing:1}]);
});

test("타 학년과 반·번호가 다른 학생은 제외하고 동명이인은 각 학번 그대로 둔다", () => {
  assert.equal(hasGradeRoster({"1-sem2":names,"2-sem2":{}},2),false);
  assert.equal(hasGradeRoster({"2-2":names},2),true);
  const students = { 20101:{name:"예시",grade:3},20102:{name:"예시",class:2},
    20103:{name:"예시",number:2},20104:{name:"예시",classNumber:1},20105:{name:"예시",number:5} };
  const result = run({written:[exam(students)]});
  assert.equal(result.missing,3);
  assert.equal(result.index[20104].name,result.index[20105].name);
  assert.equal(result.index[20104].name,"예시");
});

test("점수만 바꿀 때 보완한 성명을 수기 보정값에 복사하지 않는다", () => {
  const draft = studentDraft("20101", names[20101]);
  const edit = { ...draft, writtenScores:{a:"75"} };
  const patched = studentEditPatch(draft, edit, draft);
  assert.equal(Object.hasOwn(patched.value, "name"), false);
  assert.equal(patched.value.writtenScores.a,75);
  assert.equal(studentEditPatch(draft, {...edit,name:"직접 수정"},draft).value.name,"직접 수정");
});

test("이름 입력은 기존 점수·인정점·학적을 보존하고 이미 연결한 이름은 덮지 않는다", () => {
  const before = {20101:{writtenScores:{a:0},recognized:{a:true},enrollmentStatus:"transferred"}};
  const current = addGradeName(before, "20101", " 예시 가 ", "가상");
  assert.equal(current[20101].name, "예시 가");
  assert.equal(before[20101].name, undefined);
  for (const field of Object.keys(before[20101])) assert.deepEqual(current[20101][field], before[20101][field]);
  assert.equal(addGradeName(current, "20101", "예시 나", "가상"), current);
  for (const bad of ["", "  ", "-", "이름 미연결", "이름 없음", "20101", "=A1"]) assert.equal(gradeNameValue(bad),"");
  assert.equal(gradeNameValue("  EXAMPLE A-B  "), "EXAMPLE A-B");
});

test("이름만 입력한 학생은 소속된 시험에만 나오며 원본을 빼면 집계에 남지 않는다", () => {
  const studentOverrides = addGradeName({}, "20101", "예시 가", "가상");
  const result = run({ written:[exam(part)], studentOverrides });
  assert.deepEqual([result.total,result.missing,result.index[20101].name], [2,1,"예시 가"]);
  assert.deepEqual(gradeOverrideIds(studentOverrides), []);
  assert.equal(run({written:[exam({20102:{}})],studentOverrides}).total,1);
  assert.deepEqual(gradeOverrideIds({20101:{name:"종전 등록"}}),["20101"]);
});

test("동시 이름 입력은 교사 확인을 거치고 점수 입력은 별개로 병합한다", () => {
  const mine = addGradeName({}, "20101", "예시 가", "가상1");
  const other = addGradeName({}, "20101", "예시 나", "가상2");
  const {issues} = mergeScoreEdits({}, mine, other);
  assert.deepEqual(issues.map(issue=>issue.id), ["name"]);
  const {merged} = mergeScoreEdits({}, mine, other, {[issues[0].key]:"school"});
  assert.equal(merged[20101].name,"예시 나");
  assert.deepEqual(gradeOverrideIds(merged),[]);
  const both = mergeScoreEdits({}, mine, {20101:{writtenScores:{a:0}}});
  assert.deepEqual(both.issues,[]);
  assert.deepEqual(gradeOverrideIds(both.merged),["20101"]);
  assert.equal(both.merged[20101].name,"예시 가");
  assert.equal(both.merged[20101].writtenScores.a,0);
});
