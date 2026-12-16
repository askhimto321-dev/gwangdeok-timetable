import test from "node:test";
import assert from "node:assert/strict";
import { accessGrades, staffRows, invalidStaffRow, subjectNames } from "../src/staffDirectory.js";

const teacher = [
  {id:"one",teacherRole:"other",gradeAccessGrades:["1"],timetableAccessGrades:[2],assignments:[{subject:"기하"},{subject:"기하"}]},
  {id:"two",teacherRole:"homeroom",roleGrade:"2",homeroomClass:"10",gradeAccessGrades:["1"],adminPermissions:[]},
];
const keys = filters => staffRows(teacher,filters).map(row=>row.index);
test("계정 관리에서 여러 검색어와 필터를 함께 사용해도 원본 위치를 유지한다",()=>{
  assert.deepEqual(keys({query:"  TWO  2학년 10반 "}),[1]);
  assert.deepEqual(keys({role:"admin"}),[1]);
  assert.deepEqual(keys({role:"other",grade:"2",query:"기하"}),[0]);
  assert.deepEqual(subjectNames(teacher[0]),["기하"]);
  assert.deepEqual(keys({query:"다른 과목"}),[]);
});
test("담임 학년 변경은 저장 전에도 두 권한 열에 똑같이 반영된다",()=>{
  for (const field of ["gradeAccessGrades","timetableAccessGrades"]) {
    assert.deepEqual(accessGrades(teacher[1],field),["2"]);
    assert.deepEqual(accessGrades({...teacher[1],roleGrade:"3"},field),["3"]);
  }
  assert.deepEqual(keys({grade:"1"}),[0]);
});
test("저장 시 누락될 계정과 같은 유형에서 중복된 ID의 위치를 찾아낸다",()=>{
  const drafts={teacher:[],departments:[],admin:[]};
  assert.equal(invalidStaffRow(drafts),null);
  drafts.departments.push({id:" "});
  assert.equal(invalidStaffRow(drafts).kind,"departments");
  drafts.departments=[{id:"one",pw:true},{id:" one ",pw:true}];
  assert.equal(invalidStaffRow(drafts).index,1);
  drafts.departments.pop();
  drafts.teacher.push({id:"one"});
  assert.equal(invalidStaffRow(drafts).kind,"teacher");
  drafts.teacher[0].pw=true;
  assert.equal(invalidStaffRow(drafts),null);
});
test("아이디를 바꾸면 기존 비밀번호를 그대로 저장하지 않는다",()=>{
  const accounts={teacher:[{id:"one",pw:true}],departments:[],admin:[]};
  const draft={...accounts,teacher:[{id:"two",pw:true}]};
  assert.match(invalidStaffRow(draft,accounts).message,/새 비밀번호/);
  draft.teacher[0].pw=1;
  assert.equal(invalidStaffRow(draft,accounts),null);
});
