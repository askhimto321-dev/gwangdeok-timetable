import test from "node:test";
import assert from "node:assert/strict";
import { summarizeAchievements } from "../src/gradeAchievements.js";

const student = achievement => ({ complete: true, achievement });

test("공통과목은 미도달을 포함하고 미완료·산출 제외·판정 전 학생을 빼서 비율을 구한다", () => {
  const rows = [
    student("A"), student("A"), student("미도달"),
    { ...student("A"), excluded: true }, { ...student("D"), complete: false }, student("-"),
  ];
  const { items, total } = summarizeAchievements(rows, "common");
  assert.equal(total, 3);
  assert.deepEqual(items[0], { label: "A", count: 2, percent: "66.7%" });
  assert.deepEqual(items.at(-1), { label: "미도달", count: 1, percent: "33.3%" });
  assert.ok(items.slice(1, -1).every(item => item.count === 0 && item.percent === "0.0%"));
});

test("선택과목은 A~E만 표시하고 한 성취도에 모두 속하면 100.0%다", () => {
  const { items, total } = summarizeAchievements([student("E"), student("E")], "elective");
  assert.equal(total, 2);
  assert.deepEqual(items.map(item => item.label), ["A", "B", "C", "D", "E"]);
  assert.equal(items.at(-1).percent, "100.0%");
});

test("학생이 없거나 추정분할을 입력하지 않은 경우 0%로 오인하지 않도록 비율을 비운다", () => {
  for (const rows of [[], [student("-"), student(null), student(undefined)]]) {
    const { items, total } = summarizeAchievements(rows, "common");
    assert.equal(total, 0);
    assert.ok(items.every(item => item.percent === null));
  }
});
