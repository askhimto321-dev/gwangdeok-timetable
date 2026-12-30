import test from "node:test";
import assert from "node:assert/strict";
import { applyRereadPlan, planReread, setRereadChoice } from "../src/volunteerReread.js";

test("전체 선택은 검색 결과의 모든 쪽에 적용하고 다른 검색의 선택과 기간은 보존한다", () => {
  const scope=Array.from({length:25},(_,id)=>({id, manual:true, next:{suggestions:[{}]}}));
  const before=structuredClone(scope);
  const selected=new Set([0,90,"end:sample"]);
  const changed=setRereadChoice(selected,scope,true);
  assert.deepEqual(changed,new Set([90,"end:sample",...scope.map(e=>e.id)]));
  assert.deepEqual(setRereadChoice(changed,scope,false),new Set([90,"end:sample"]));
  assert.equal(changed.size,27);
  assert.deepEqual(selected,new Set([0,90,"end:sample"]));
  assert.deepEqual(scope,before);
});

test("검색 결과가 비면 두 선택 모두 기존 상태를 복사한다", () => {
  const selected=new Set([1,"end:sample"]);
  for (const useNext of [true,false]) {
    const result=setRereadChoice(selected,[],useNext);
    assert.notEqual(result,selected);
    assert.deepEqual(result,selected);
  }
});

function fixture() {
  const row=(no,extra={})=>({grade:1,cls:1,no,name:"연습학생"+no,hours:2,...extra});
  const source={pdfKey:"sample",file:"연습.pdf",page:1,start:"2026-03-03"};
  const saved={...source,id:"sample",reviewed:{at:1},rows:[
    row(1,{edited:true,checked:true}),row(2,{struck:true,checked:true}),row(3,{checked:true}),
  ]};
  const rec={...source,id:"scan",end:"2026-03-04",rows:[row(1,{hours:4}),row(2),row(3)]};
  const plan=planReread([{saved,rec}]);
  const doc={forms:[saved],pdfs:[{key:source.pdfKey}]};
  return {saved,plan,apply:selected=>applyRereadPlan(doc,plan,selected,2)};
}

test("달라진 줄을 일괄 변경한 뒤 제외 행만 기존 값으로 돌리면 직접 수정한 줄만 다시 확인한다", () => {
  const {saved,plan,apply}=fixture();
  const changed=plan.entries.filter(e=>e.changed);
  const staged=setRereadChoice(new Set(),changed,true);
  const chosen=setRereadChoice(staged,changed.filter(e=>e.old.struck),false);
  const {doc,reopened,addedEnds}=apply(chosen);
  assert.equal(reopened,1);
  assert.equal(addedEnds,0);
  const [form]=doc.forms;
  assert.equal(form.rows[0].hours,4);
  assert.equal(form.rows[0].recheck,true);
  assert.deepEqual(form.rows.slice(1),saved.rows.slice(1));
});

test("같은 값도 명시적으로 선택한 경우에만 다시 열고 전체 유지로 바꿔도 기간 선택은 남는다", () => {
  const {saved,plan,apply}=fixture();
  const staged=setRereadChoice(new Set([plan.endDates[0].id]),plan.entries,true);
  const onlySame=setRereadChoice(staged,plan.entries.filter(e=>e.changed),false);
  const reopened=apply(onlySame);
  assert.equal(reopened.reopened,1);
  assert.equal(reopened.doc.forms[0].rows[2].recheck,true);
  const kept=apply(setRereadChoice(onlySame,plan.entries,false));
  assert.equal(kept.reopened,0);
  assert.equal(kept.addedEnds,1);
  assert.deepEqual(kept.doc.forms[0].rows,saved.rows);
  assert.deepEqual(kept.doc.forms[0].reviewed,saved.reviewed);
});
