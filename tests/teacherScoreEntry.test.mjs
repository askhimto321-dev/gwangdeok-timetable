import test from "node:test";
import assert from "node:assert/strict";
import { studentDraft, scoreEntryIssue } from "../src/teacherScoreEntry.js";

test("완성된 학번에서만 반과 번호를 해석하고 현재 학생의 수기 기록을 불러온다", () => {
  assert.equal(studentDraft("2011").number, "");
  const draft = studentDraft("21012", { writtenScores: { a: 12, b: 18 } }, { writtenScores: { a: 0 }, recognized: { b: true } }, { name: "학생" });
  assert.equal(draft.classNumber, 10);
  assert.equal(draft.number, 12);
  assert.deepEqual(draft.writtenScores, { a: 0, b: 18 });
  assert.equal(draft.recognized.b, true);
  assert.equal(draft.name, "학생");
  assert.deepEqual(studentDraft("20102").writtenScores, {});
});

test("지필·수행에서 0점과 미입력을 구별하고 음수와 만점 초과는 거부한다", () => {
  const check = (exam, area) => scoreEntryIssue({ writtenScores: { a: exam }, areaScores: { b: area } },
    [{ id: "a", title: "정기시험", maxScore: 100 }], [{ id: "b", name: "탐구", maxScore: 20 }]);
  assert.equal(check(0, ""), "");
  assert.equal(check("100", "20.0"), "");
  assert.match(check("100.1", 0), /정기시험/);
  assert.match(check(null, -1), /탐구/);
  assert.match(check(81.3, "20.1"), /탐구/);
});
