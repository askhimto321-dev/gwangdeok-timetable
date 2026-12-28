import test from "node:test";
import assert from "node:assert/strict";
import { volunteerFileList, volunteerTabCounts, checkNeisClasses, mergeVolunteerForm, setVolunteerReviewed, VolunteerConflict } from "../src/volunteerEdits.js";

const base = {
  id:"sheet", file:"sample.pdf", page:1, content:"교내 도서관 정리", start:"2026-10-27", place:"학교",
  rows: [1,2].map(no => ({grade:2, cls:1, no, name:"가상학생"+no, hours:2, warn:["name", "hours"]})),
};
const edit = (data, patch, index=0) => ({
  ...data, rows:data.rows.map((row,i)=>i===index?{...row,...patch}:row)
});

test("같은 확인서 줄의 이름·시간은 순서에 관계없이 병합하고 경고를 되살리지 않는다", () => {
  const a=edit(base,{name:"가상학생가",warn:["hours"]}), b=edit(base,{hours:5,warn:["name"]});
  for (const [mine, other] of [[a,b], [b,a]]) {
    const theirs={...other, place:"도서관", issue:{text:"별도 메모"}};
    const result=mergeVolunteerForm(base,{...mine,content:"정리"},theirs);
    assert.deepEqual(result.rows[0],{...base.rows[0],name:"가상학생가", hours:5,warn:[]});
    assert.equal(result.content,"정리");
    assert.equal(result.place,"도서관");
    assert.equal(result.issue.text,"별도 메모");
    assert.equal(result.rows[1],theirs.rows[1]);
    assert.equal(theirs.rows[0],other.rows[0]);
  }
});

test("중복 요청은 그대로, 같은 값에 대한 상충 수정은 저장 전에 중단한다", () => {
  const first=edit(base,{hours:5}), second=edit(base,{hours:7});
  assert.equal(mergeVolunteerForm(base,first,first),first);
  assert.throws(()=>mergeVolunteerForm(base,second,first), e=>
    e instanceof VolunteerConflict && e.field.index===0 && e.field.key==="hours" && e.field.value===5);
  assert.throws(()=>mergeVolunteerForm(base,{...base,place:"가"},{...base,place:"나"}), VolunteerConflict);
  assert.equal(first.rows[0].hours,5);
});

test("저장 대기 중 다시 입력한 시간은 직전 요청을 기준으로 병합한다", () => {
  const sent=edit(base,{hours:5}), typed=edit(sent,{hours:6});
  const remote=edit(base,{name:"새 이름"});
  const committed=mergeVolunteerForm(base,sent,remote);
  const next=mergeVolunteerForm(sent,typed,committed);
  assert.deepEqual(next.rows[0],{...base.rows[0],hours:6,name:"새 이름"});
  assert.throws(()=>mergeVolunteerForm(sent,typed,edit(committed,{hours:4})),VolunteerConflict);
});

test("다른 학생으로 교체되거나 제외된 줄과 삭제·교체된 원본은 보호한다", () => {
  const local=edit(base,{hours:4});
  for (const latest of [edit(base,{no:3}), {...base,rows:[]}, null, {...base,fixedAt:2},
      edit(base,{struck:true, hours:0}), {...base,rows:[...base.rows].reverse()}]) {
    assert.throws(()=>mergeVolunteerForm(base,local,latest),VolunteerConflict);
  }
  assert.throws(()=>mergeVolunteerForm(base,edit(base,{checked:true}),local),VolunteerConflict);
  const append={...base,rows:[...base.rows,{name:"추가"}]};
  assert.throws(()=>mergeVolunteerForm(base,append,append),VolunteerConflict);
  assert.equal(mergeVolunteerForm(base,local,append).rows.length,3);
});

test("확인 완료·해제를 두 명이 반복해도 최초의 결과를 유지한다", () => {
  const first=setVolunteerReviewed(base,base,{by:"A",at:3});
  assert.equal(setVolunteerReviewed(base,first,{by:"B",at:4}),first);
  assert.equal(first.reviewed.by,"A");
  const cleared=setVolunteerReviewed(first,first,null);
  assert.equal(setVolunteerReviewed(first,cleared,null),cleared);
  assert.throws(()=>setVolunteerReviewed(base,edit(base,{hours:5}),{by:"B",at:4}),VolunteerConflict);
});

test("나이스는 대상 반만 대조하고 한 반이라도 바뀐 일괄 업로드는 거부한다", () => {
  const one=new Set(["2-1"]),two=new Set(["2-2"]);
  const old={rows:base.rows}, fresh={rows:edit(base,{hours:5}).rows};
  assert.doesNotThrow(()=>checkNeisClasses(null,fresh,two));
  assert.doesNotThrow(()=>checkNeisClasses(old,{rows:[...old.rows,{grade:2,cls:2}]},one));
  for (const [before,actual] of [[null,fresh],[old,null],[old,fresh],[old,{...old,classes:{"2-1":{at:10}}}]]) {
    assert.throws(()=>checkNeisClasses(before,actual,one),VolunteerConflict);
    assert.throws(()=>checkNeisClasses(before,actual,new Set(["2-2","2-1"])),VolunteerConflict);
  }
});

test("파일 하나에 확인서 여러 장을 올려도 확인할 줄과 실패한 쪽을 합산하지 않는다", () => {
  const doc={pdfs:[{name:"원본.pdf",key:"pdf1"}],forms:[{file:"다른 이름.pdf",pdfKey:"pdf1"},{file:"원본.pdf"}]};
  const pending=[{file:"원본.pdf"}];
  assert.deepEqual(volunteerTabCounts(doc,pending,2,1),{review:"2줄 · 1쪽",forms:"3장",files:"1개"});
  assert.equal(volunteerTabCounts(doc,pending,0,1).review,"1쪽");
  assert.equal(volunteerTabCounts(doc,pending,2,0).review,"2줄");
  assert.equal(volunteerFileList(doc,pending)[0].forms,2);
  assert.equal(volunteerFileList(doc,pending)[0].pending,1);
});
