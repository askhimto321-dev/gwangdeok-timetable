import assert from "node:assert/strict";
import test from "node:test";
import { calendarChanges, calendarRowIssue, parseCalendarRows, mergeCalendarDraft } from "../src/academicCalendarImport.js";
import { noticeAudiences, noticeScope, removeConfirmedNotices } from "../src/adminNoticeScope.js";
import { reviewClassMove, applyMove } from "../src/classPlacement.js";

test("관리자 공지는 소속반으로 분리하고 공유·소속 미확인·다른 반은 일괄 선택하지 않는다", () => {
  const roster = { a:{class:1}, b:{class:2} };
  const group = group => ({hostClass:1, subject:"기하", group});
  const index = noticeAudiences(roster, {a:[group("A"),group("B"),group("C")], b:[group("A"),group("D")], missing:[group("C")]}, [[1,"문학"]]);
  const scope = key => noticeScope(key, "1", roster, index);
  for (const key of ["HOMEROOM_1","COMMON_기하_1","STUDENT_a","기하_B"]) assert.equal(scope(key),"exclusive");
  for (const key of ["기하_A","SUBJECT_문학"]) assert.equal(scope(key),"shared");
  for (const key of ["HOMEROOM_2","COMMON_기하_2","STUDENT_b","기하_D"]) assert.equal(scope(key),"other");
  for (const key of ["기하_C","기하_E","STUDENT_x","SUBJECT_기하"]) assert.equal(scope(key),"unknown");
});

test("공지 삭제는 선택 당시와 내용이 같은 항목만 처리하며 식별자가 중복되면 중단한다", () => {
  const a = {id:1, text:"수업"}, b = {id:2, text:"연수"};
  const chosen = [{id:1,snapshot:JSON.stringify(a)}];
  assert.deepEqual(removeConfirmedNotices([a,b],chosen), [b]);
  for (const latest of [[a,b,a],[b],[{id:1,text:"수정"},b]]) assert.throws(() => removeConfirmedNotices(latest,chosen));
});

test("수동 일정은 일부 누락이나 존재하지 않는 날·종료일 역전이 있으면 저장하지 않는다", () => {
  const valid = {date:"2027-02-28",label:"일정"};
  assert.equal(calendarRowIssue(valid),"");
  for (const patch of [{date:""},{label:" "},{endDate:"2027-02-29"},{endDate:"2027-02-27"},{date:"2027-04-31"}]) assert.ok(calendarRowIssue({...valid,...patch}));
});

test("파일 일정에서 종료일과 구분을 비워도 기존 기간·구분·식별자는 유지된다", () => {
  const old = {date:"2027-04-12",label:"일정",id:"saved",endDate:"2027-04-14",kind:"행사"};
  const parse = end => parseCalendarRows([["날짜","일정","종료일"],[old.date,old.label,end]]);
  for (const end of ["2027-04-11","2027-04-31","미정"]) {
    const result = parse(end);
    assert.equal(result.events.length,0);
    assert.equal(result.errors.length,1);
  }
  assert.deepEqual(mergeCalendarDraft([old], parse("").events), [old]);
  const next = mergeCalendarDraft([old],parse("2027-04-13").events);
  assert.match(calendarChanges([old],next)[0], /04-14.*04-13/);
  assert.match(calendarChanges([old],[])[0], /삭제/);
  assert.throws(() => mergeCalendarDraft([old,old],parse("").events));
});

test("반편성에서 동반 학생만 충돌해도 표시하고 확인 전에는 어느 학생도 이동하지 않는다", () => {
  const p = {students:{a:{cls:1},b:{cls:1},c:{cls:2},d:{cls:1}}};
  const pair = {a:"b",b:"c"}, set = {a:"b",b:"d"};
  const plan = reviewClassMove(p,{sid:"a",mates:["b"],to:2},{combos:[pair],pairs:[pair],together:[set]});
  assert.deepEqual(plan.togetherAgainstWish,[pair]);
  assert.deepEqual(plan.combinations,[pair]);
  assert.deepEqual(plan.separated,[set]);
  assert.deepEqual(plan.moves.map(m=>m.id),["a","b"]);
  assert.equal(p.students.a.cls,1);
  assert.equal(p.students.b.cls,1);
  const moved = plan.moves.reduce((acc,m)=>applyMove(acc,{sid:m.id,to:m.to}),p);
  assert.equal(moved.students.a.cls,2);
  assert.equal(moved.students.b.cls,2);
  assert.equal(reviewClassMove(moved,{sid:"a",mates:["b"],to:2}),null);
});

test("반편성 맞교환에서 떠나는 학생은 빼고 상대 반으로 들어오는 학생도 검사한다", () => {
  const placement = {students:{a:{cls:1},b:{cls:2},c:{cls:1}}};
  const leaving = {a:"a",b:"b"}, clash = {a:"b",b:"c"};
  const swap = reviewClassMove(placement,{sid:"a",to:2,swap:"b"},{pairs:[leaving,clash]});
  assert.deepEqual(swap.togetherAgainstWish,[clash]);
  assert.equal(swap.moves[1].to,1);
});
