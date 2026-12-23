import { test } from "node:test";
import assert from "node:assert/strict";
import { confirmList, failByStudent, findStudent, markFail, marksOf } from "../src/addFail.js";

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
