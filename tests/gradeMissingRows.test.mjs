import test from "node:test";
import assert from "node:assert/strict";
import { hasStudentRows, mergeWorkspacePayload, wouldBlankScores } from "../src/gradeWorkspaceMerge.js";
import { buildAreaItem } from "../src/performanceAreas.js";

const scope = { year: 2026, grade: 2, semester: 2, subject: "기하" };
const written = (id, students) => ({ ...scope, id, kind: "written", students });
const first = written("w1", { demo: { score: 0 } });
const second = written("w2", { demo: { score: null, status: "결시" } });
const school = { written: [first, second] };

test("학생 행은 실제 0점, 결시, 수행 영역별 점수도 포함하고 빈 파일·이름 보정만으로 만들지 않는다", () => {
  assert.equal(hasStudentRows({ written: [first] }), true);
  assert.equal(hasStudentRows({ written: [second] }), true);
  assert.equal(hasStudentRows({ performance: [{ students: { demo: { total: 0 } } }] }), true);
  assert.equal(hasStudentRows({ written: [written("w1", {}), written("w2")],
    studentOverrides: { demo: { nameOnly: true } } }), false);
  assert.equal(hasStudentRows(), false);
  assert.equal(wouldBlankScores(null, school), true);
  assert.equal(wouldBlankScores(school, null), false);
  assert.equal(wouldBlankScores(school, school), false);
});

test("파일 시각이 같거나 빈 임시본이 더 최신이어도 공동본 학생을 보존한다", () => {
  for (const updatedAt of [undefined, "2026-12-21T00:00:00Z"]) {
    const blank = { written: [{ ...written("w1", {}), updatedAt }, written("w2")] };
    assert.equal(wouldBlankScores(blank, school), true);
    assert.equal(wouldBlankScores(school, blank), false);
    for (const ancestor of [null, school, blank]) {
      assert.deepEqual(mergeWorkspacePayload(ancestor, blank, school).merged.written, school.written);
      assert.deepEqual(mergeWorkspacePayload(ancestor, school, blank).merged.written, school.written);
    }
    assert.deepEqual(blank.written[0].students, {});
  }
});

test("한 시험만 빈 경우 파일 전체를 지키면서 다른 시험의 실제 수정은 유지한다", () => {
  const changed = written("w1", { demo: { score: 65 } });
  const mine = { written: [changed, written("w2", {})] };
  assert.equal(wouldBlankScores(mine, school), true);
  const { merged } = mergeWorkspacePayload(school, mine, school);
  assert.deepEqual(merged.written, [changed, second]);
  assert.equal(wouldBlankScores(merged, school), false);
});

test("영역별 수행에 학생이 사라지면 지필이 남아 있어도 보호한다", () => {
  const area = buildAreaItem(scope, [{ name: "탐구", maxScore: 20,
    scores: { demo: { classNumber: 1, number: 1, score: 0 } } }]);
  const original = { ...school, performance: [area] };
  const mine = { ...school, performance: [{ ...area, students: {}, areaFiles: [] }] };
  assert.equal(hasStudentRows({ performance: [area] }), true);
  assert.equal(wouldBlankScores(mine, original), true);
  assert.deepEqual(mergeWorkspacePayload(original, mine, original).merged.performance, [area]);
});

test("파일 자체를 삭제한 경우에는 복구하지 않고 전체 학생 명단이 비는 저장만 차단한다", () => {
  const removed = { written: [second] };
  assert.equal(wouldBlankScores(removed, school), false);
  assert.deepEqual(mergeWorkspacePayload(school, removed, school).merged.written, [second]);
  assert.deepEqual(mergeWorkspacePayload(school, school, removed).merged.written, [second]);
  assert.equal(wouldBlankScores({ written: [written("new", {})] }, school), true);
  assert.equal(wouldBlankScores({ written: [] }, school), true);
});

test("같은 ID라도 지필과 수행 학생을 섞지 않는다", () => {
  const performance = [{ id: first.id, kind: "performance", students: {} }];
  const mine = { written: [second], performance };
  const { merged } = mergeWorkspacePayload(school, mine, school);
  assert.equal(wouldBlankScores(mine, school), false);
  assert.deepEqual(merged.written, [second]);
  assert.deepEqual(merged.performance, performance);
});
