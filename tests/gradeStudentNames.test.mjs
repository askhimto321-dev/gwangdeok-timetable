import test from "node:test";
import assert from "node:assert/strict";
import { WORK_YEAR as year } from "../src/yearScope.js";
import { studentDraft, studentEditPatch } from "../src/teacherScoreEntry.js";
import { mergeScoreEdits } from "../src/gradeWorkspaceMerge.js";
import { gradeStudentIndex, gradeNameHints, gradeNameSummary, hasGradeRoster, gradeOverrideIds, gradeNameValue, addGradeName } from "../src/gradeStudentNames.js";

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

const other = { ...term, subject:"대수", id:"other", written:[{ students: part }],
  studentOverrides:addGradeName({}, "20101", "예시 가", "가상") };
const fill = (shared, drafts = [], options = {}) => run({
  written:[exam(part)], hints:gradeNameHints({ grade:2, shared, drafts }), ...options,
});

test("다른 과목에서 직접 입력한 이름은 성적표와 관리자 집계에만 표시하고 다시 저장하지 않는다", () => {
  const shared = { other, geo:{ ...term, written:[exam(part)] } };
  const original = structuredClone(shared);
  const result = fill(shared);
  assert.deepEqual([result.missing,result.total,result.index[20101].name,result.index[20101].nameFrom], [1,2,"예시 가","대수"]);
  const student = studentDraft("20101", {}, {}, result.index[20101]);
  const edit = studentEditPatch(student, {...student, writtenScores:{w:71}}, student);
  assert.equal(Object.hasOwn(edit.value,"name"), false);
  assert.equal(fill({}, [], {studentOverrides:{20101:edit.value}}).index[20101].name, "");
  assert.deepEqual(gradeNameSummary(shared,"2","sem2").map(s=>[s.total,s.missing]), [[2,1],[2,1]]);
  assert.deepEqual(shared,original);
});

test("같은 학년도 다른 학기 이름은 보완해도 학년·학년도·반·번호가 모호하거나 원본이 삭제되면 제외한다", () => {
  assert.equal(fill({other:{...other,semester:1}}).index[20101].name,"예시 가");
  for (const change of [
    {year:undefined}, {year:year-1}, {grade:1}, {semester:3}, {subject:"기하"},
    {written:[{students:part, year:year-1}]}, {written:[]}, {written:[{students:{20101:{number:2}}}]},
    ...[{sid:"20102"},{classNumber:2},{entryYear:year},{enrollmentStatus:"transferred"},{name:"이름 미연결"}]
      .map(fields => ({studentOverrides:{20101:{...other.studentOverrides[20101], ...fields}}})),
  ]) assert.equal(fill({other:{...other,...change}}).index[20101].name, "");
  assert.equal(fill({other},[],{year:year+1,written:[{students:part}]}).index[20101].name,"");
  assert.equal(fill({other},[],{written:[exam({20102:{}})]}).index[20101],undefined);
  assert.equal(fill({other},[],{written:[exam({20101:{classNumber:2}})]}).index[20101].name,"");
});

test("현재 과목과 명단의 이름이 우선하며 다른 과목의 입력이 엇갈리면 추정하지 않는다", () => {
  const explicit = {20101:{name:"이번 과목"}};
  for (const options of [{studentOverrides:explicit},{roster:explicit},{written:[exam(explicit)]}]) {
    const {index} = fill({other}, [], options);
    assert.equal(index[20101].name,"이번 과목");
    assert.equal(index[20101].nameFrom,undefined);
  }
  assert.equal(fill({other},[],{roster:names,written:[exam(explicit)]}).index[20101].name,"");
  const conflict = {...other,subject:"미적분Ⅰ",studentOverrides:explicit};
  for (const shared of [{other,conflict}, {conflict,other}]) assert.equal(fill(shared).index[20101].name,"");
  assert.equal(fill({other, same:{...other,subject:"미적분Ⅰ"}}).index[20101].name,"예시 가");
});

test("본인 임시본과 공동본을 중복 집계하지 않고 이미 지워진 입력이나 동시 수정 충돌은 제외한다", () => {
  const empty = {...other,studentOverrides:{}};
  const pending = {...other,dirty:true,scoreBase:{}};
  assert.equal(fill({},[other]).index[20101].name,"예시 가");
  assert.equal(fill({other:empty},[pending]).index[20101].name,"예시 가");
  assert.equal(fill({other:empty},[{...other,dirty:false}]).index[20101].name,"");
  assert.equal(fill({},[{...other,syncedAt:"과거"}]).index[20101].name,"");
  assert.equal(fill({other},[{...empty,dirty:true,scoreBase:other.studentOverrides}]).index[20101].name,"");
  assert.equal(fill({other},[{...pending,studentOverrides:{20101:{name:"새 이름"}}}]).index[20101].name,"");
});
