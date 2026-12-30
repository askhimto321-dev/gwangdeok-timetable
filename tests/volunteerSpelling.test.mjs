import test from "node:test";
import assert from "node:assert/strict";
import { buildLedger, compareWithNeis } from "../src/volunteerOcr.js";
import { VolunteerConflict } from "../src/volunteerEdits.js";
import { applyRereadPlan, planReread, carryChecks } from "../src/volunteerReread.js";
import { spellingOnly, canReviewSpelling, spellingGroup, setSpellingReview } from "../src/volunteerSpelling.js";

function fixture() {
  const days={start:"2026-03-01",end:"2026-11-01"};
  const rows=[1,2,3,4].map(cls=>({grade:1,cls,no:1,name:"연습학생"+cls,hours:2}));
  const form={...days,id:"one",page:1,pdfKey:"source",content:"환경⋅안전 교육",rows,issue:{text:"기존 메모"}};
  const neis=rows.map(row=>({...row,...days,content:"환경 · 안전교육"}));
  Object.assign(neis[1],{content:"환경ㆍ안전교육",hours:3,area:"진로활동"});
  neis[2].content="환경 안전교육 지원";
  neis[3].end="2026-11-02";
  return {forms:[form],neis:{rows:neis},pdfs:[{key:"source"}]};
}
const compare=doc=>compareWithNeis(buildLedger(doc.forms),doc.neis.rows);
const review=(doc,lines,accept=true)=>setSpellingReview(structuredClone(doc),doc,lines,accept,"교사",42);
const first=doc=>compare(doc)[0].lines[0];

test("다양한 가운데점과 공백만 허용하고 실제 단어와 숫자 차이를 유지한다",()=>{
  for (const dot of "·ㆍᆞ∙⋅•‧・･·") assert.ok(spellingOnly("기초 · 교육", "기초"+dot+"교 육"));
  for (const other of ["교육기초","기초 교육 2","기초·교육 지원","기초/교육","기초 · 교육"]) {
    assert.equal(spellingOnly("기초 · 교육",other),false);
  }
  assert.equal(spellingOnly(" · ","⋅"),false);
  const doc=fixture();
  doc.forms[0].content="가⋅나";
  doc.neis.rows[0].content="가·나";
  assert.equal(canReviewSpelling(first(doc)),true);
  doc.forms[0].content="가 나";
  assert.equal(first(doc).status,"ok");
});

test("공통 확인서의 여러 반에서 같은 활동과 기간만 일괄 인정하고 원문·시간·영역·메모를 보존한다",()=>{
  const doc=fixture();
  const group=spellingGroup(compare(doc),first(doc));
  assert.deepEqual(group.map(l=>l.neis.cls),[1,2]);
  const after=review(doc,group);
  const [a,b,c,d]=compare(after);
  assert.equal(a.problems,0);
  assert.equal(a.lines[0].spellingAccepted,true);
  assert.deepEqual(b.lines[0].issues,["area","hours"]);
  assert.equal(b.problems,1);
  assert.equal(canReviewSpelling(c.lines[0]),false);
  assert.equal(d.counts.content,1);
  assert.equal(d.counts.end,1);
  const undo=spellingGroup(compare(after),a.lines[0]);
  assert.equal(undo.length,2);
  assert.deepEqual(review(after,undo,false),doc);
  const partial=compare(review(after,[a.lines[0]],false));
  assert.equal(partial[0].counts.content,1);
  assert.equal(partial[1].lines[0].spellingAccepted,true);
  assert.deepEqual(doc,fixture());
});

test("기간이 다르면 한 줄만 인정하고 다른 학년과 다른 날짜의 같은 활동을 포함하지 않는다",()=>{
  const doc=fixture();
  doc.neis.rows[1].grade=doc.forms[0].rows[1].grade=2;
  const other=structuredClone(doc.forms[0]);
  other.id="another";
  other.rows=[other.rows[0]];
  other.start="2026-04-01";
  doc.forms.push(other);
  doc.neis.rows.push({...doc.neis.rows[0],start:other.start});
  const students=compare(doc);
  assert.equal(spellingGroup(students,first(doc)).length,1);
  const mismatch=students.find(s=>s.cls==4).lines[0];
  assert.deepEqual(spellingGroup(students,mismatch),[mismatch]);
  assert.deepEqual(compare(review(doc,[mismatch])).find(s=>s.cls==4).lines[0].issues,["end"]);
});

test("학생, 활동명 원문이나 기간이 바뀌면 이전 인정을 적용하지 않는다",()=>{
  const doc=fixture();
  const after=review(doc,[first(doc)]);
  for (const change of [
    d=>d.forms[0].content="환경 ⋅ 안전 교육",
    d=>d.neis.rows[0].content="환경 안전교육",
    d=>d.forms[0].rows[0].name="연습학생새이름",
    d=>d.neis.rows[0].name="연습학생새이름",
    d=>d.forms[0].end=d.neis.rows[0].end="2026-11-03",
    d=>d.forms[0].rows[0].no=d.neis.rows[0].no=5,
  ]){
    const updated=structuredClone(after);
    change(updated);
    assert.equal(first(updated).spellingAccepted,undefined);
    assert.ok(first(updated).issues.includes("content"));
  }
});

test("동시 수정된 확인서나 대상 반 나이스는 덮어쓰지 않으며 다른 반 수정은 유지한다",()=>{
  const doc=fixture();
  const group=spellingGroup(compare(doc),first(doc));
  for (const change of [d=>d.forms[0].rows[1].hours++,d=>d.neis.rows[1].content+=" 추가"]) {
    const current=structuredClone(doc);
    change(current);
    const before=structuredClone(current);
    assert.throws(()=>setSpellingReview(current,doc,group,true,"교사",13),VolunteerConflict);
    assert.deepEqual(current,before);
  }
  const current=structuredClone(doc);
  current.neis.rows[2].hours++;
  assert.deepEqual(setSpellingReview(current,doc,group,true,"교사",13).neis,current.neis);
});

test("다시 읽어도 같은 학생의 표기 인정은 보호하고 새로운 시간 불일치를 숨기지 않는다",()=>{
  const doc=fixture();
  const accepted=review(doc,[first(doc)]);
  const saved=accepted.forms[0],rec=structuredClone(doc.forms[0]);
  rec.rows[0].hours++;
  const plan=planReread([{saved,rec}]);
  const e=plan.entries[0];
  assert.equal(e.initial,false);
  assert.equal(e.manual,true);
  const after=applyRereadPlan(accepted,plan,new Set([e.id]),72).doc;
  assert.equal(first(after).spellingAccepted,true);
  assert.deepEqual(first(after).issues,["hours"]);
  assert.deepEqual(carryChecks(saved,rec.rows)[0].acceptedSpelling,saved.rows[0].acceptedSpelling);
  rec.rows[0].name="다른연습학생";
  const revised=planReread([{saved,rec}]);
  assert.equal(applyRereadPlan(accepted,revised,new Set([0]),73).doc.forms[0].rows[0].acceptedSpelling,undefined);
  assert.equal(carryChecks(saved,rec.rows)[0].acceptedSpelling,undefined);
});
