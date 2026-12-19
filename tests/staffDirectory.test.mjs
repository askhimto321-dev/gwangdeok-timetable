import test from "node:test";
import assert from "node:assert/strict";
import { accessGrades, adminDirectory, staffRows, invalidStaffRow, subjectNames } from "../src/staffDirectory.js";

const teacher = [
  {id:"one",teacherRole:"other",gradeAccessGrades:["1"],timetableAccessGrades:[2],assignments:[{subject:"기하"},{subject:"기하"}]},
  {id:"two",teacherRole:"homeroom",roleGrade:"2",homeroomClass:"10",gradeAccessGrades:["1"],adminPermissions:[]},
];
const keys = filters => staffRows(teacher,filters).map(row=>row.index);
test("전용 관리자가 없어도 관리자 메뉴를 선택하지 않은 겸임 교사를 이름과 아이디로 찾는다",()=>{
  const accounts={admin:[],teacher:[teacher[0],{...teacher[1],name:"예시교사",pw:"test-only"}]};
  const original=structuredClone(accounts);
  const entries=adminDirectory(accounts);
  assert.deepEqual(entries,[{id:"two",name:"예시교사",permissions:[],teacherIndex:1}]);
  for(const query of ["예시교사","TWO","겸임 예시"]) {
    const rows=staffRows(entries,{query,kind:"admin"});
    assert.equal(rows.length,1);
    assert.equal(rows[0].item.teacherIndex,1);
  }
  assert.deepEqual(accounts,original);
  assert.deepEqual(adminDirectory({teacher:[teacher[0],{...teacher[1],adminPermissions:undefined}]}),[]);
});
test("전용과 겸임이 같은 아이디이면 권한 합치기 전후 모두 한 명으로 표시한다",async()=>{
  const {mergeAdminsIntoTeachers}=await import("../netlify/lib/accountsCore.mjs");
  const accounts={admin:[{id:"two",permissions:["calendar"]},{id:"desk"}],teacher:[teacher[0],{...teacher[1],name:"예시교사"}]};
  const before=adminDirectory(accounts);
  assert.deepEqual(before,[{id:"two",name:"예시교사",permissions:["calendar"]},{id:"desk",name:"",permissions:[]}]);
  const after=adminDirectory(mergeAdminsIntoTeachers(structuredClone(accounts)));
  assert.deepEqual(after,[before[1],{...before[0],teacherIndex:1}]);
});
test("관리자 검색·추가 중 전용 관리자의 원래 편집 위치와 겸임 교사의 위치를 구분한다",()=>{
  const accounts={admin:[{id:"first",pw:true},{id:"second",pw:true},{id:"",permissions:[]}],teacher:[teacher[1],teacher[0]]};
  const entries=adminDirectory(accounts);
  assert.equal(entries.length,4);
  assert.equal(staffRows(entries,{kind:"admin",query:"second"})[0].index,1);
  assert.equal(entries[2].id,"");
  assert.equal(entries[3].teacherIndex,0);
  assert.equal(entries[3].id,"two");
  const bad=invalidStaffRow({...accounts,departments:[],teacher:[]});
  assert.equal(bad.kind,"admin");
  assert.equal(bad.index,2);
});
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
