import { test } from "node:test";
import assert from "node:assert/strict";
import { confirmList, failByStudent, findStudent, markFail, marksOf, setDraft, waiting, withDraft } from "../src/addFail.js";

const same = (a, b) => a.replace(/\s/g, "") === b.replace(/\s/g, "");
const rows = [{ sid: "20103", name: "학생가", status: "미도달", auto: true }, { sid: "20101", name: "학생나", status: "위험", auto: false }];
const on = (data, subject = "법과 사회") => confirmList(rows, marksOf(data, subject, same)).filter(s => s.on).map(s => s.sid);

test("나이스 판정이 미도달인 학생은 처음부터 확정이고, 선생님이 넣거나 뺀 대로 바뀐다", () => {
  assert.deepEqual(on({}), ["20103"]);
  const added = markFail({}, "법과 사회", rows[1], true, same);
  assert.deepEqual(on(added), ["20101", "20103"]);
  const removed = markFail(added, "법과 사회", rows[0], false, same);
  assert.deepEqual(on(removed), ["20101"]);
  assert.deepEqual(on(removed, "경제"), ["20103"]);
});

test("나이스 판정과 같아지면 표시를 남기지 않아 새 자료를 따라간다", () => {
  const off = markFail({}, "법과 사회", rows[0], false, same);
  assert.deepEqual(markFail(off, "법과 사회", rows[0], true, same).addFail["법과 사회"], {});
});

test("나이스 자료에 없는 학생도 넣고 뺄 수 있고, 다른 자료는 건드리지 않는다", () => {
  const data = { students: { 20103: {} }, addFail: { 법과사회: { 20230: { on: true, name: "학생다" } } } };
  const list = confirmList(rows, marksOf(data, "법과 사회", same));
  assert.deepEqual(list.map(s => [s.sid, s.status]), [["20101", "위험"], ["20103", "미도달"], ["20230", "직접 추가"]]);
  assert.equal(list[2].name, "학생다");
  const next = markFail(data, "법과 사회", list[2], false, same);
  assert.deepEqual(on(next), ["20103"]);
  assert.equal(next.students, data.students);
  assert.ok(data.addFail.법과사회[20230].on);
});

test("학번이나 이름으로 학생을 찾고, 헷갈리면 이유를 알려 준다", () => {
  const roster = { 20101: "학생가", 20102: "학생나", 20201: "학생나" };
  assert.deepEqual(findStudent("20101", roster, "2"), { sid: "20101", name: "학생가" });
  assert.deepEqual(findStudent(" 20101  학생가 ", roster, "2"), { sid: "20101", name: "학생가" });
  assert.deepEqual(findStudent("학생가", roster, "2"), { sid: "20101", name: "학생가" });
  assert.deepEqual(findStudent("20333 전입생", roster, "2"), { sid: "20333", name: "전입생" });
  assert.match(findStudent("학생나", roster, "2").error, /2명/);
  for (const text of ["", "20333", "10101 학생", "201", "없는이름"]) assert.ok(findStudent(text, roster, "2").error, text);
});

test("학생마다 과목을 모으고, 등록했지만 과목 자료가 없는 학생도 남긴다", () => {
  const data = markFail(markFail({}, "경제", rows[1], true, same), "경제", { sid: "20230", name: "학생다" }, true, same);
  const lists = ["경제", "법과 사회"].map(s => [s, confirmList(rows, marksOf(data, s, same))]);
  const list = failByStudent(lists, [{ sid: "20101", name: "학생나" }, { sid: "20105", name: "학생라" }]);
  assert.deepEqual(list.map(s => [s.sid, s.count, s.outside]), [["20101", 1, false], ["20103", 2, false], ["20105", 0, true], ["20230", 1, true]]);
  assert.deepEqual(list[0].items.map(i => [i.subject, i.on]), [["경제", true], ["법과 사회", false]]);
});

test("고르기만 하면 저장값은 그대로이고, 확정을 기다리는 선택만 모은다", () => {
  const lists = new Map([["법과 사회", confirmList(rows, {})], ["경제", []]]);
  const pick = (subject, sid, on, auto = false) => ({ subject, sid, name: "학생", label: "학생", auto, on });
  let draft = setDraft({}, pick("법과 사회", "20101", true), false);
  draft = setDraft(draft, pick("법과 사회", "20103", false, true), true);
  draft = setDraft(draft, pick("경제", "20230", true), false);
  const view = withDraft(lists, draft);
  assert.deepEqual(view.get("법과 사회").map(s => [s.sid, s.saved, s.on, s.changed]), [["20101", false, true, true], ["20103", true, false, true]]);
  assert.deepEqual(view.get("경제").map(s => [s.sid, s.status, s.saved]), [["20230", "직접 추가", false]]);
  assert.deepEqual(waiting(view).map(e => [e.subject, e.sid, e.on]), [["법과 사회", "20101", true], ["법과 사회", "20103", false], ["경제", "20230", true]]);
  // 확정하면 한 번에 저장되고 기다리는 선택이 없어진다.
  const data = waiting(view).reduce((d, e) => markFail(d, e.subject, e, e.on, same), {});
  assert.deepEqual(on(data), ["20101"]);
  assert.deepEqual(waiting(withDraft(new Map([["법과 사회", confirmList(rows, marksOf(data, "법과 사회", same))]]), draft)), []);
  // 다시 원래대로 돌리면 고른 것이 없는 상태다.
  assert.deepEqual(setDraft(setDraft({}, pick("경제", "20101", true), false), pick("경제", "20101", false), false), {});
});
