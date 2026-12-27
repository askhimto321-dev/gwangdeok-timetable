import test from "node:test";
import assert from "node:assert/strict";
import { DONE_FIELD, applyPending, loadRecordBooks, recordCompletion, recordConflicts, recordValue, remainingDrafts, studentForFilter } from "../src/recordEdit.js";
import { mergeRecordBlanks } from "../src/recordRestore.js";

const key = "s|20101|autonomy";
const activity = "s|20101|actA";
const empty = { students:{}, activities:[] };
const draft = (doc, path, value) => ({ base: recordValue(doc, path), value, at: "2026-01-01" });
const edit = (doc, path, value) => ({ [path]:draft(doc, path, value) });

test("다른 학생과 다른 기록은 병합하고 같은 칸은 내 초안과 최신 내용을 비교한다", () => {
  const first = applyPending(empty, edit(empty, key, "기록 가"), "A");
  for (const path of ["s|20101|career", "s|20102|autonomy", activity, "s|__cfg|an:축제|발표"]) {
    const merged = applyPending(first, edit(empty, path, "기록 나"), "B");
    assert.equal(recordValue(merged, key), "기록 가");
    assert.equal(recordValue(merged, path), "기록 나");
    assert.equal(merged.students["20101"].autonomy.by, "A");
  }
  const b = edit(empty, key, "기록 나");
  assert.throws(() => applyPending(first, b, "B"), {recordConflict:true});
  const [conflict] = recordConflicts(first, b);
  assert.equal(conflict.local, "기록 나");
  assert.equal(conflict.shared, "기록 가");
  assert.equal(recordValue(applyPending(first, b, "B", {preview:true}), key), "기록 나");
  assert.deepEqual(first.students["20101"].autonomy, { t:"기록 가", at:"2026-01-01", by:"A" });
  const later = applyPending(first, edit(first,key,"기록 다"), "C");
  const chosen = { [key]: { ...b[key],base:conflict.base } };
  assert.throws(() => applyPending(later,chosen,"B"), { recordConflict:true });
  assert.equal(recordValue(applyPending(first,chosen,"B"),key),"기록 나");
  assert.equal(applyPending(first,edit(empty,key,"기록 가"),"B"),first);
});

test("오프라인·이전 버전 초안은 최신 기록이 다르면 자동으로 덮어쓰지 않는다", () => {
  const legacy = { [activity]: { value:"이전 초안", at:"2026-01-01" } };
  const latest = applyPending(empty,edit(empty,activity,"새 기록"),"A");
  const local = JSON.parse(JSON.stringify(edit(empty,activity,"이전 초안")));
  for (const pending of [legacy, local]) {
    assert.equal(recordConflicts(latest,pending).length,1);
    assert.throws(() => applyPending(latest,pending,"B"), {recordConflict:true});
  }
  assert.throws(() => applyPending(empty,legacy,"B"), {recordConflict:true});
  const clear = edit(latest,activity,"");
  assert.throws(() => applyPending(applyPending(latest,edit(latest,activity,"보완 기록"),"A"),clear,"B"), {recordConflict:true});
});

test("저장 중 같은 칸에 이어 쓰거나 다른 학생을 고치면 각각의 편집 기준을 유지한다", () => {
  const other = "s|20102|career";
  const sent = edit(empty,key,"첫 입력");
  const live = {...edit(empty,key,"둘째 입력"),...edit(empty,other,"추가")};
  const left = remainingDrafts(live,sent);
  assert.equal(left[key].base,"첫 입력");
  assert.equal(left[other].base,"");
  const now = applyPending(empty,sent,"A");
  assert.equal(recordValue(applyPending(now,left,"A"),key),"둘째 입력");
  const simultaneous = applyPending(now,edit(empty,other,"동료 글"),"B");
  assert.throws(() => applyPending(simultaneous,left,"A"), {recordConflict:true});
  assert.deepEqual(remainingDrafts(sent,sent),{});
});

test("활동 이름·성취기준·순서와 새 항목은 독립적으로 병합하고 같은 활동 이름은 충돌로 남긴다", () => {
  const a={id:"a",name:"가"}, b={id:"b",name:"나"}, c={id:"c",name:"다"};
  const doc = { students:{}, activities:[a,b] };
  const theirs = applyPending(doc,edit(doc,"acts",[{...a,name:"바꾼 가"},{...b,std:["1"]},c]),"A");
  const mine = edit(doc,"acts",[{...b,name:"바꾼 나"},a]);
  const merged = applyPending(theirs,mine,"B");
  assert.deepEqual(merged.activities,[{...b,name:"바꾼 나",std:["1"]},{...a,name:"바꾼 가"},c]);
  const clashes = edit(doc,"acts",[{...b,name:"바꾼 나"},{...a,name:"또 다른 가"}]);
  assert.throws(() => applyPending(theirs,clashes,"B"),{recordConflict:true});
  const [review] = recordConflicts(theirs,clashes);
  assert.deepEqual(review.shared,merged.activities);
  assert.equal(review.local[1].name,"또 다른 가");
  assert.deepEqual(review.local[0],review.shared[0]);
  assert.deepEqual(review.local[2],c);
});

test("전체 반 출력은 반 한 곳만 누락돼도 실패하고 다시 불러오면 원래 순서를 유지한다", async () => {
  const books=["1반","2반","3반"].map(label=>({subject:"수학", label, students:[]}));
  for (const invalid of [null, false, new Error("연결 중단")]) {
    await assert.rejects(loadRecordBooks(books, b => {
      if (b.label !== "2반") return empty;
      if (invalid instanceof Error) throw invalid;
      return invalid;
    }), /수학 2반.*중단/);
  }
  const targets = await loadRecordBooks(books, b => applyPending(empty,edit(empty,activity,b.label),"교사"));
  assert.deepEqual(targets.map(t=>t.rd.textOf("20101","actA")),["1반","2반","3반"]);
});

test("생기부 필터를 바꾸면 검색 결과 안에서 현재 학생을 유지하거나 첫 일치 학생으로 이동한다", () => {
  const students = [{ sid: "a", done: true }, { sid: "b" }, { sid: "c" }, { sid: "d" }];
  const matches = s => s.sid !== "b";
  const unfinished = s => !s.done;
  assert.equal(studentForFilter(students, "a", matches, unfinished), students[2]);
  assert.equal(studentForFilter(students, "b", matches, unfinished), students[2]);
  assert.equal(studentForFilter(students, "d", matches, unfinished), students[3]);
  assert.equal(studentForFilter(students, "c", matches, s => s.done), students[0]);
  assert.equal(studentForFilter(students, "a", () => false, unfinished), undefined);
  assert.equal(studentForFilter([], "", matches, unfinished), undefined);
});

test("활동 셋 중 하나만 써도 기재 완료로 표시하면 완료로 센다", () => {
  const keys = ["a", "b", "c"], path = `s|20101|${DONE_FIELD}`;
  const state = doc => recordCompletion((sid, field) => recordValue(doc, `s|${sid}|${field}`), "20101", keys);
  let doc = applyPending(empty, edit(empty, "s|20101|a", "한 활동만 1500바이트까지 채움"), "A");
  assert.deepEqual(state(doc), { written:1, total:3, all:false, marked:false, done:false });
  doc = applyPending(doc, edit(doc, path, "1"), "A");
  assert.equal(state(doc).done, true);
  assert.equal(doc.students["20101"][DONE_FIELD].by, "A");
  // 취소는 "0"으로 남아 '빈 칸 되살리기'가 예전 완료 표시를 되돌리지 않는다.
  const undone = applyPending(doc, edit(doc, path, "0"), "B");
  assert.equal(state(undone).done, false);
  assert.equal(state(mergeRecordBlanks(undone, doc).merged).done, false);
});

test("모두 입력해도 명시적인 기재 완료 표시가 필요하고 글이 없으면 남은 표시만으로 완료되지 않는다", () => {
  const read = cells => (sid, field) => cells[field] || "";
  assert.equal(recordCompletion(read({ a:"글", b:"글" }), "1", ["a", "b"]).done, false);
  const saved = { a: "글", b: "글", [DONE_FIELD]: "1" };
  assert.equal(recordCompletion(read(saved), "1", ["a","b"]).done, true);
  assert.equal(recordCompletion(read({...saved, [DONE_FIELD]:"0"}), "1", ["a","b"]).done, false);
  assert.equal(recordCompletion(read(saved), "1", ["a","b"]).all, true);
  assert.equal(recordCompletion(read({ a:" ", [DONE_FIELD]:"1" }), "1", ["a", "b"]).done, false);
  // 활동이 하나도 없으면 완료가 될 수 없다.
  assert.equal(recordCompletion(read({ [DONE_FIELD]:"1" }), "1", []).done, false);
});
