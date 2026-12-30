import test from "node:test";
import assert from "node:assert/strict";
import { VolunteerConflict } from "../src/volunteerEdits.js";
import { buildLedger, compareWithNeis } from "../src/volunteerOcr.js";
import { rosterIndex } from "../src/volunteerRoster.js";
import { relatedForms } from "../src/volunteerRelated.js";
import { linkChoices, linkVolunteerRow, locateLink } from "../src/volunteerLink.js";

const person = no => ({grade:1, cls:2, no, name:"연습학생"+no});
const row = (no, extra={}) => ({...person(no), hours:2, struck:false, warn:[], ...extra});
const excluded = {struck:true, autoStruck:"빗금", checked:true};
const pdf = {name:"가상자료.pdf", key:"training"};
function fixture(rows) {
  const activity={start:"2028-05-07", end:"", content:"교내 소양교육"};
  const form={...activity, id:"exercise", pdfKey:pdf.key, file:pdf.name, page:2, rows,
    issue:{tags:["시간"],text:"연습 메모"}, reviewed:{at:1}, hasImg:true};
  const neis={...person(3), ...activity, hours:2, area:"자율·자치활동"};
  const people=[1,2,3,4,5].map(person);
  const before={forms:[form], pdfs:[pdf], neis:{rows:[neis]}};
  return {before,form,neis,student:{...neis},people,roster:rosterIndex(people),
    hours:2,choice:"add",by:"검토자",now:99};
}
const choices = x => linkChoices(x.form,x.student,x.roster);
const scan = (x,rows,offset=0) => locateLink(x.form,x.student,x.roster,{rows},offset);
const apply = (x,args={},current=structuredClone(x.before)) => linkVolunteerRow(current,{...x,...args});
function refuses(x,args={},current=structuredClone(x.before)) {
  const copy=structuredClone(current);
  assert.throws(()=>apply(x,args,current),VolunteerConflict);
  assert.deepEqual(current,copy);
}

test("저장된 줄 수가 같아도 이름이 다른 제외 행을 해당 학생의 원본으로 안내하지 않는다",()=>{
  const rows=Array.from({length:16},(_,i)=>row(i+1));
  const saved=rows.slice();
  saved[2]=row(9,{...excluded,no:3});
  const x=fixture(saved);
  const [candidate]=relatedForms(x.before.forms,x.neis);
  assert.equal(candidate.rowIndex,null);
  assert.match(candidate.reason,/번호만 같은/);
  assert.equal(scan(x,rows).choice,"add");
  assert.deepEqual(apply(x).doc.forms[0].rows[2],saved[2]);
});

test("번호만 같은 타인의 제외 행은 그대로 두고, 원본에서 찾은 누락 행을 명단 끝에 추가한다",()=>{
  const x=fixture([row(1),row(4,{...excluded,no:3}),row(2)]);
  const old=structuredClone(x.before);
  assert.equal(choices(x).canAdd,true);
  assert.deepEqual(choices(x).choices,[]);
  refuses(x,{choice:"1"});
  const found=scan(x,[row(1),row(3),row(4,excluded),row(2)]);
  assert.equal(found.choice,"add");
  const {doc,index}=apply(x,{choice:found.choice});
  const [result]=doc.forms;
  assert.equal(index,3);
  assert.deepEqual(result.rows.slice(0,index),old.forms[0].rows);
  assert.deepEqual({...result,rows:[]},{...old.forms[0],rows:[]});
  assert.deepEqual(x.before,old);
  assert.deepEqual(doc.neis,old.neis);
  const added=result.rows[index];
  assert.equal(added.name,x.student.name);
  assert.equal(added.hours,2);
  assert.ok(added.checked && added.edited && !added.struck);
  assert.deepEqual([added.checkedBy,added.checkedAt],["검토자",99]);
  const student=compareWithNeis(buildLedger(doc.forms),doc.neis.rows).find(s=>s.no===3);
  assert.deepEqual([student.problems,student.formTotal,student.neisTotal],[0,2,2]);
});

test("이름까지 맞는 본인 제외 행은 새로 추가하지 않고 해당 위치에서만 복원한다",()=>{
  const x=fixture([row(4,{...excluded,no:3}), row(3,{...excluded,memoed:true,checkedAt:4}), row(5)]);
  assert.equal(choices(x).canAdd,false);
  assert.deepEqual(choices(x).choices.map(c=>c.i),[1]);
  assert.equal(scan(x,[row(3)]).choice,"1");
  refuses(x);
  refuses(x,{choice:"0"});
  const {doc,index}=apply(x,{choice:"1"});
  const rows=doc.forms[0].rows;
  assert.equal(index,1);
  assert.equal(rows.length,3);
  assert.deepEqual(rows[0],x.form.rows[0]);
  assert.deepEqual(rows[2],x.form.rows[2]);
  assert.equal(rows[1].struck,false);
  assert.equal(rows[1].autoStruck,"");
  assert.equal(rows[1].memoed,true);
  assert.equal(rows[1].checkedAt,99);
});

test("취소선·0시간·동명이 중복 판독은 자동 선택하지 않으며 실제 원본 시수 차이는 그대로 대조한다",()=>{
  const x=fixture([row(3,{...excluded,autoStruck:"0시간",hours:0})]);
  for (const rows of [[row(3,excluded)],[row(3,{hours:0})],[row(3),row(3)],[row(3,{name:"타인"})]]) {
    const found=scan(x,rows);
    assert.ok(!found.choice && found.message);
  }
  for (const hours of [0,-1,1.5,81,NaN,"2"]) refuses(x,{choice:"0",hours});
  const {doc}=apply(x,{choice:"0",hours:4});
  const [result]=compareWithNeis(buildLedger(doc.forms),doc.neis.rows);
  assert.deepEqual(result.lines[0].issues,["hours"]);
  assert.equal(result.formTotal,4);
  assert.equal(result.neisTotal,2);
});

test("명렬의 다른 학생과 수기·확인한 다른 이름, 여백을 후보로 쓰지 않는다",()=>{
  const x=fixture([row(1,{warn:["no"]}),row(4,{no:3,edited:true}),row(5,{no:3,checked:true}),
    row(3,{cls:8}),row(3,{name:"",autoStruck:"여백",struck:true})]);
  assert.deepEqual(choices(x).choices,[]);
  for (const choice of ["0","1","2","3","4","add"]) refuses(x,{choice});
});

test("활성 행의 이름이 흐리더라도 해당 학번의 나이스 활동을 다른 학생에게 넘기지 않는다",()=>{
  const x=fixture([row(1,{name:"오인식",warn:["name"]})]);
  x.before.neis.rows.push({...x.neis,...person(1)});
  refuses(x,{choice:"0"});
});

test("이름 일부와 번호가 누락된 행은 원본에서 확인한 위치를 고쳐도 다른 행은 유지한다",()=>{
  const x=fixture([row(1),row(3,{no:null,name:"일부",warn:["no","name"]}),row(4)]);
  const found=scan(x,[row(1),row(3),row(4)]);
  assert.equal(found.choice,"1");
  const {doc}=apply(x,{choice:found.choice});
  const rows=doc.forms[0].rows;
  assert.equal(rows.length,3);
  assert.deepEqual([rows[0],rows[2]],[x.form.rows[0],x.form.rows[2]]);
  assert.deepEqual([rows[1].no,rows[1].name],[3,x.student.name]);
});

test("두 쪽 확인서는 원본 쪽의 줄을 보존하고 다른 쪽이나 범위 밖 번호는 거절한다",()=>{
  const x=fixture([row(2),row(3,{...excluded,pageOffset:1})]);
  x.form.pages=2;
  const next=scan(x,[row(3)],1);
  assert.equal(next.choice,"1");
  for (const offset of [-1,0,0.5,2]) refuses(x,{choice:"1",offset});
  const {doc}=apply(x,{choice:next.choice,offset:1});
  assert.equal(doc.forms[0].rows[1].pageOffset,1);
  assert.deepEqual(doc.forms[0].rows[0],x.form.rows[0]);
});

test("학번·이름·활동·원본 줄이 달라지거나 같은 나이스 행이 여러 건이면 반영하지 않는다",()=>{
  const x=fixture([row(1)]);
  for (const changes of [{no:4},{name:"연습학생5"},{name:""},{start:"2028-09-12"},{content:"화단 정리"}]) {
    refuses(x,{student:{...x.student,...changes}});
  }
  refuses(x,{neis:{...x.neis,hours:9}});
  refuses(x,{roster:rosterIndex([{...person(3),name:"명렬불일치"}])});
  for (const choice of ["0","-1","",null,"12"]) refuses(x,{choice});
  x.before.neis.rows.push({...x.neis});
  refuses(x);
});

test("저장 직전 같은 활동에 학번이 이미 있으면 같은 확인서와 별도 확인서 모두 중복을 거절한다",()=>{
  const present=fixture([row(3)]);
  refuses(present);
  const x=fixture([row(1)]);
  const {doc}=apply(x);
  refuses(x,{},doc);
  const current=structuredClone(x.before);
  current.forms.push({...x.form,id:"second",page:3,rows:[row(3,{cls:"02",no:"03"})]});
  refuses(x,{},current);
});

test("열어 둔 확인서 재판독·삭제·원본 변경·같은 반 나이스 교체는 충돌 처리하고 다른 반 변경은 남긴다",()=>{
  const x=fixture([row(1)]);
  for (const change of [
    d=>{d.forms[0].rows[0].hours=7;},d=>{d.forms[0].rereadAt=11;},
    d=>{d.forms.length=0;},d=>{d.forms[0].pdfKey="replacement";},
    d=>{d.pdfs.length=0;},d=>{d.pdfs[0].key="relinked";},
    d=>{d.neis.rows[0].hours=4;},d=>{d.neis.rows.length=0;},
  ]) {
    const current=structuredClone(x.before);
    change(current);
    refuses(x,{},current);
  }
  const current=structuredClone(x.before);
  current.neis.rows.push({...x.neis,cls:8});
  assert.deepEqual(apply(x,{},current).doc.neis,current.neis);
});
