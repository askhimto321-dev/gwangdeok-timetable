import test from "node:test";
import assert from "node:assert/strict";
import { VolunteerConflict } from "../src/volunteerEdits.js";
import { applyRereadPlan, carryChecks, findSavedForm, planReread, needsRereadReview, protectedForm } from "../src/volunteerReread.js";

const row = (no, changes = {}) => ({grade:1, cls:1, no, name:`가상학생${no}`, hours:4, ...changes});
const checked = {checked:true, checkedAt:10, checkedBy:"담당자"};
const source = {file:"예시.pdf", pdfKey:"original", page:1, content:"가상 봉사활동", start:"2026-01-01"};
const form = (rows, changes = {}) => ({...source, id:"saved", rows, hasImg:true, ...changes});
const scan = (rows, changes = {}) => ({...source, id:"scan", rows, ...changes});
const doc = (...forms) => ({forms, pdfs:[{name:source.file, key:source.pdfKey}], neis:{rows:[]}});
const initial = plan => new Set(plan.entries.filter(item=>item.initial).map(item=>item.id));
const all = plan => new Set(plan.entries.map(item=>item.id));

test("잘못 확인한 번호와 이름이 동시에 바뀌어도 원래 행을 한 번만 새로 열고 사진을 같은 행에 둔다", () => {
  const saved = form([row(7,checked),row(9,checked)],{
    reviewed:{by:"담당자", at:11}, issue:{text:"시간 확인", done:false}, edited:true,
    place:"가상 장소", areaMode:"in", end:"2026-01-02",
  });
  const rec = scan([row(21,{crop:"새 사진",box:{},conf:{},...checked}),row(9)],{
    preview:"머리글", content:"새 제목", start:"", place:"", areaMode:"none",
  });
  const current = doc(saved);
  const before = structuredClone(current);
  const plan = planReread([{saved,rec}]);
  assert.ok(protectedForm(saved));
  assert.deepEqual(plan.entries.map(x=>x.initial),[true,false]);
  const result = applyRereadPlan(current,plan,initial(plan),20);
  const [next] = result.doc.forms;
  assert.equal(result.reopened,1);
  assert.deepEqual(next.rows,[row(21,{recheck:true, checked:false}),saved.rows[1]]);
  assert.equal(next.reviewed,undefined);
  for (const k of ["id","issue","content","start","end","place","areaMode","edited","pdfKey","file","page"]) {
    assert.deepEqual(next[k],saved[k]);
  }
  assert.deepEqual(result.images,[[saved.id,{preview:"머리글",rows:{0:"새 사진"}}]]);
  assert.deepEqual(result.doc.neis,current.neis);
  assert.deepEqual(current,before);
});

test("같은 값을 다시 읽으면 확인 내용은 기본 유지하되 직접 선택해 다시 확인할 수 있다", () => {
  const saved = form([row(1,{...checked,memoed:true})],{issue:{text:"메모"},reviewed:{at:1}});
  const plan = planReread([{saved,rec:scan([row(1)])}]);
  assert.equal(plan.entries[0].changed,false);
  const kept = applyRereadPlan(doc(saved),plan,initial(plan),20);
  assert.deepEqual(kept.doc.forms,[saved]);
  assert.equal(kept.reopened,0);
  const [next] = applyRereadPlan(doc(saved),plan,all(plan),20).doc.forms;
  assert.deepEqual(next.rows,[row(1,{checked:false,recheck:true})]);
  assert.deepEqual(next.issue,saved.issue);
  assert.equal(next.reviewed,undefined);
});

test("수기 수정·제외·신규 빗금·불완전한 판독과 추정 후보는 기본 선택에서 뺀다", () => {
  const saved = form([
    row(1,{edited:true,hours:2}), row(2,{struck:true,autoStruck:"제외",...checked}),
    row(3), row(4), row(5), row(6), row(7),
  ]);
  const rec = scan([
    row(1), row(2), row(3,{struck:true,autoStruck:"빗금"}), row(4,{name:""}),
    row(5,{suggestions:[{}],no:15}), row(6,{cls:null}), row(7,{hours:5}),
  ]);
  const plan = planReread([{saved,rec}]);
  assert.deepEqual(plan.entries.filter(x=>x.initial).map(x=>x.i),[6]);
  const [next] = applyRereadPlan(doc(saved),plan,initial(plan),20).doc.forms;
  assert.deepEqual(next.rows.slice(0,6),saved.rows.slice(0,6));
  assert.equal(next.rows[6].hours,5);
  assert.equal(next.rows[6].recheck,true);
});

test("원본 키와 쪽을 우선하고 저장본 재판독에서 동명 파일·다른 쪽·유사 활동을 가져오지 않는다", () => {
  const saved = form([row(1)]);
  const other = form([row(1)],{id:"else",pdfKey:"other"});
  const rec = scan([row(1)],{file:"바꾼이름.pdf"});
  assert.equal(findSavedForm([other,saved],rec,true),saved);
  assert.equal(findSavedForm([other],scan([row(1)]),true),null);
  assert.equal(findSavedForm([saved],scan([row(1)],{page:2})),null);
  assert.throws(()=>findSavedForm([saved,{...saved,id:"copy"}],rec,true),VolunteerConflict);
  assert.throws(()=>planReread([{saved,rec},{saved,rec}]),VolunteerConflict);
});

test("다른 원본의 비슷한 줄은 자동으로 교체하지 않는다", () => {
  const saved = form([row(1,checked)]);
  const rec = scan([row(1,{hours:5})],{pdfKey:"other",file:"수정.pdf"});
  const plan = planReread([{saved,rec}]);
  assert.equal(initial(plan).size,0);
});

test("행 누락·행 추가·이어진 쪽 실패·학생 재정렬·여백은 적용에서 제외하고 정상 확인서만 변경한다", () => {
  const saved = form([row(1),row(2)],{pages:2});
  const ok = form([row(3,checked)],{id:"ok",page:3});
  for (const rec of [
    scan([],{pages:2}),scan([row(1)],{pages:2}),scan([row(1),row(2),row(3)],{pages:2}),
    scan([row(1),row(2)]),scan([row(2),row(1)],{pages:2}),scan([row(1),row(2,{name:"이하 여백"})],{pages:2}),
  ]) {
    const plan = planReread([{saved,rec},{saved:ok,rec:scan([row(3,{hours:7})],{page:3})}]);
    assert.equal(plan.blocked.length,1);
    const result = applyRereadPlan(doc(saved,ok),plan,all(plan),20);
    assert.deepEqual(result.doc.forms[0],saved);
    assert.equal(result.doc.forms[1].rows[0].hours,7);
    assert.equal(result.reopened,1);
  }
});

test("저장 전 동료가 고쳤거나 지운 확인서와 원본 PDF는 덮어쓰거나 되살리지 않는다", () => {
  const saved = form([row(1,checked)]);
  const plan = planReread([{saved,rec:scan([row(1,{hours:5})])}]);
  for (const current of [doc(),doc({...saved,issue:{text:"추가 확인"}}),doc(form([row(1,{hours:3})])),
    doc({...saved,pdfKey:"new"}),{...doc(saved),pdfs:[]}]) {
    const original = structuredClone(current);
    assert.throws(()=>applyRereadPlan(current,plan,all(plan),20),VolunteerConflict);
    assert.deepEqual(current,original);
  }
});

test("재판독으로 학생의 학번이 다른 활성 행과 같아지면 저장을 거부한다", () => {
  const saved = form([row(1,checked),row(2)]);
  const plan = planReread([{saved,rec:scan([row(1,{no:2}),row(2)])}]);
  assert.throws(()=>applyRereadPlan(doc(saved),plan,all(plan),20),VolunteerConflict);
});

test("수정본의 이름·시간·제외 상태가 다르거나 동일 학생이 중복이면 이전 확인을 옮기지 않는다", () => {
  const saved = form([row(1,checked)]);
  assert.deepEqual(carryChecks(saved,[row(1)]),saved.rows);
  for (const rows of [[row(1,{name:"가상변경"})],[row(1,{hours:3})],[row(1,{struck:true})],[row(1),row(1)]]) {
    const result = carryChecks(saved,rows);
    assert.equal(result[0].recheck,true);
    assert.ok(result.every(r=>!r.checked && !r.checkedBy && !r.checkedAt));
  }
});

test("선택한 줄이 없는 다른 확인서는 사진과 원본 연결까지 유지한다", () => {
  const one=form([row(1,checked)]);
  const two=form([row(2,checked)],{id:"second",hasImg:false,page:2});
  const plan=planReread([{saved:one,rec:scan([row(1,{hours:5})])},
    {saved:two,rec:scan([row(2,{hours:5})],{page:2,preview:"sample"})}]);
  const result=applyRereadPlan({...doc(one),forms:[one,two]},plan,new Set([0]),20);
  assert.deepEqual(result.doc.forms[1],two);
  assert.equal(result.reopened,1);
  assert.ok(!result.images.some(([id])=>id===two.id));
});

test("다시 열 때 명렬의 다른 학생 후보 목록과 원본 사진은 학생 행에 저장하지 않는다", () => {
  const saved=form([row(1,checked)]);
  const rec=scan([row(1,{warn:["no"],suggestions:[row(2)],crop:"image"})]);
  const plan=planReread([{saved,rec}]);
  const result=applyRereadPlan(doc(saved),plan,all(plan),20);
  const [r]=result.doc.forms[0].rows;
  assert.ok(r.recheck && r.rosterPending);
  assert.equal(r.suggestions,undefined);
  assert.equal(r.crop,undefined);
});

test("다시 스캔해 원본 키가 바뀐 동명 파일은 같은 날짜·활동·행별 이름이 맞으면 비교만 제안한다", () => {
  const saved=form([row(7,{name:"나다",...checked}),row(6,{name:"바사",...checked})]);
  const rec=scan([row(21,{name:"가나다"}),row(23,{name:"마바사"})],{pdfKey:"other",file:"예시 (2).pdf"});
  assert.equal(findSavedForm([saved],rec,false,source.file),saved);
  assert.equal(initial(planReread([{saved,rec}])).size,0);
  assert.equal(findSavedForm([saved],{...rec,start:"2026-01-02"},false,source.file),null);
  assert.equal(findSavedForm([saved],{...rec,rows:[...rec.rows].reverse()},false,source.file),null);
});

test("원본만 갱신하면 확인·메모·수기 시간을 유지하고 이어지는 명단의 원본 쪽과 사진을 갱신한다",()=>{
  const saved=form([row(1,checked),row(2,{...checked,hours:7,edited:true})],
    {pages:2,page:"01",reviewed:{at:2},issue:{text:"기존 메모"}});
  const rec=scan([row(1,{crop:"first"}),row(2,{pageOffset:1,crop:"second"})],{pages:2});
  assert.equal(findSavedForm([saved],rec,true),saved);
  const plan=planReread([{saved,rec}]);
  const result=applyRereadPlan(doc(saved),plan,new Set(),31,true);
  const next=result.doc.forms[0];
  assert.equal(result.reopened,0);
  assert.equal(next.page,1);
  assert.equal(next.rows[0],saved.rows[0]);
  assert.deepEqual(next.rows[1],{...saved.rows[1],pageOffset:1});
  assert.deepEqual(next.reviewed,saved.reviewed);
  assert.deepEqual(next.issue,saved.issue);
  assert.equal(result.images[0][1].rows[1],"second");
  const foreign=planReread([{saved,rec:{...rec,pdfKey:"other",rows:[row(3),row(2)]}}]);
  assert.throws(()=>applyRereadPlan(doc(saved),foreign,new Set(),32,true),VolunteerConflict);
});

test("기존 확인이 없는 동일 원본도 종료일만 새로 읽히면 한 번만 제안하고 선택 전에는 아무것도 바꾸지 않는다",()=>{
  const saved=form([row(1),row(2)],{start:"2028-02-27"});
  const rec=scan(saved.rows,{start:saved.start,end:"2028-02-29",preview:"원본 사진"});
  const plan=planReread([{saved,rec}]);
  assert.ok(!protectedForm(saved));
  assert.equal(plan.entries.length,0);
  assert.equal(plan.endDates.length,1);
  const kept=applyRereadPlan(doc(saved),plan,initial(plan),20);
  assert.deepEqual(kept.doc,doc(saved));
  assert.deepEqual(kept.images,[]);
  const result=applyRereadPlan(doc(saved),plan,new Set([plan.endDates[0].id]),20);
  assert.deepEqual(result.doc,doc({...saved,end:rec.end,edited:true}));
  assert.equal(result.addedEnds,1);
  assert.equal(result.reopened,0);
  assert.deepEqual(result.images,[]);
});

test("기간만 선택하면 기존 수기 시수·취소선·오류 메모·확인 상태와 원본 연결이 유지된다",()=>{
  const saved=form([row(1,{...checked,edited:true,hours:7}),row(2,{struck:true}),row(3,{memoed:true}),row(4)],
    {end:"",issue:{text:"시간 재확인"},reviewed:{at:10}});
  const rec=scan([row(1),row(2),row(3),row(4,{hours:6})],{end:"2026-02-02",preview:"원본",page:3});
  const plan=planReread([{saved,rec}]);
  const selected=new Set([plan.endDates[0].id]);
  const result=applyRereadPlan(doc(saved),plan,selected,20);
  assert.deepEqual(result.doc,doc({...saved,end:rec.end,edited:true}));
  assert.deepEqual(result.images,[]);
  const refreshed=applyRereadPlan(doc(saved),plan,new Set(),20,true);
  assert.deepEqual(refreshed.doc,doc({...saved,page:3,rereadAt:20}));
  assert.equal(refreshed.addedEnds,0);
  assert.throws(()=>applyRereadPlan(doc(saved),plan,selected,20,true),VolunteerConflict);
});

test("기존 종료일이나 다른 시작일, 잘못된 기간, 행 누락이 있으면 기간을 제안하지 않는다",()=>{
  for (const [old,update] of [
    [{end:"2026-01-04"},{}],[{start:"2026-01-02"},{}],[{start:""}, {start:""}],
    [{start:"2026-02-30"},{start:"2026-02-30",end:"2026-03-01"}],
    [{},{end:""}],[{},{end:"2026-02-29"}],[{},{end:"2025-12-31"}],[{},{end:source.start}],[{},{rows:[]}],
  ]) {
    const saved=form([row(1)],old);
    const rec=scan([row(1)],{end:"2026-01-03",...update});
    const plan=planReread([{saved,rec}]);
    assert.equal(plan.endDates.length,0);
    assert.equal(applyRereadPlan(doc(saved),plan,all(plan),20).doc.forms[0].end,saved.end);
  }
});

test("종료일이 시작일에 들어간 경우 같은 PDF 같은 쪽에서만 두 날짜를 함께 제안하고 원본만 갱신하면 유지한다",()=>{
  const saved=form([row(1,checked)],{start:"2026-01-05",end:""});
  const rec=scan([row(1,{hours:6})],{end:saved.start});
  for (const other of [{page:2},{page:0},{pdfKey:"other"},{pdfKey:""}]) {
    assert.equal(planReread([{saved,rec:{...rec,...other}}]).endDates.length,0);
  }
  assert.equal(planReread([{saved:{...saved,pdfKey:""},rec}]).endDates.length,0);
  const plan=planReread([{saved,rec}]);
  const [item]=plan.endDates;
  assert.deepEqual([item.oldStart,item.start,item.end],[saved.start,rec.start,rec.end]);
  assert.equal(initial(plan).size,0);
  const kept=applyRereadPlan(doc(saved),plan,new Set(),20,true);
  assert.deepEqual(kept.doc,doc({...saved,rereadAt:20}));
  const selected=new Set([item.id]);
  const updated=applyRereadPlan(doc(saved),plan,selected,20);
  assert.deepEqual(updated.doc,doc({...saved,start:rec.start,end:rec.end,edited:true}));
  assert.throws(()=>applyRereadPlan(doc({...saved,end:"2026-01-06"}),plan,selected,20),VolunteerConflict);
  rec.start="2026-01-02";
  assert.throws(()=>applyRereadPlan(doc(saved),plan,selected,20),VolunteerConflict);
});

test("학생 일괄 선택으로 기간을 변경하지 않으며 개별 기간과 학생 줄을 함께 선택할 수 있다",()=>{
  const saved=form([row(1)]);
  const rec=scan([row(1,{hours:6})],{end:"2026-01-05"});
  const other=form([row(2)],{id:"second",page:2});
  const plan=planReread([{saved,rec},{saved:other,rec:scan([row(2)],{page:2,end:"2026-01-07"})}]);
  assert.equal(initial(plan).size,0);
  const current=doc(saved,other);
  const selected=all(plan);
  const rowsOnly=applyRereadPlan(current,plan,selected,20);
  assert.equal(rowsOnly.addedEnds,0);
  assert.equal(rowsOnly.doc.forms[0].end,undefined);
  selected.add(plan.endDates[0].id);
  const result=applyRereadPlan(current,plan,selected,20);
  assert.equal(result.addedEnds,1);
  assert.equal(result.reopened,1);
  assert.equal(result.doc.forms[0].end,rec.end);
  assert.equal(result.doc.forms[0].rows[0].hours,6);
  assert.deepEqual(result.doc.forms[1],other);
});

test("확인 전인 동일 원본도 새 여백은 개별 선택으로만 제외하고 동일한 줄은 그대로 둔다",()=>{
  const saved=form([row(1),row(2)]);
  const rec=scan([row(1),{grade:null,cls:null,no:null,name:"",hours:0,struck:true,autoStruck:"여백"}]);
  const plan=planReread([{saved,rec}]);
  assert.equal(needsRereadReview(planReread([{saved,rec:scan(saved.rows)}])),false);
  assert.equal(needsRereadReview(plan),true);
  assert.equal(initial(plan).size,0);
  assert.equal(plan.entries[0].manual,true);
  assert.deepEqual(applyRereadPlan(doc(saved),plan,initial(plan),20).doc,doc(saved));
  const updated=applyRereadPlan(doc(saved),plan,all(plan),20).doc.forms[0];
  assert.equal(updated.rows[1].struck,true);
  assert.equal(updated.rows[1].autoStruck,"여백");
  assert.deepEqual(updated.rows[0],saved.rows[0]);
});
