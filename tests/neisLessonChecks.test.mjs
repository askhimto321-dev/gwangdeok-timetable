import test from "node:test";
import assert from "node:assert/strict";
import { AttendanceConflict, changeLessonChecks } from "../src/preventEdit.js";

const sid = "20101", subject = "음악", first = "2026-11-23-2", second = "2026-11-30-2";
const student = { neisDate: "2026-11-20", subjects: [{ subject, att: 8, cur: 12 }] };
const opened = { students: { [sid]: student }, absences: {}, sessions: {} };
const save = (edits, current = opened, before = opened) => changeLessonChecks(current, before, sid, subject, edits);

test("수업 상태를 교시별로 병합·해제해도 출석과 추가학습 원본은 유지", () => {
  const a = save({ [first]: "canceled" });
  const b = save({ [second]: "held" }, a);
  assert.deepEqual(b.lessonChecks[sid][subject], { [first]: "canceled", [second]: "held" });
  assert.equal(save({ [first]: "canceled" }, b), b);
  const reset = save({ [first]: "" }, b, b);
  assert.deepEqual(reset.lessonChecks[sid][subject], { [second]: "held" });
  for (const key of Object.keys(opened)) assert.equal(reset[key], opened[key]);
  assert.equal(opened.lessonChecks, undefined);
});

test("같은 교시의 편집 충돌·원본 교체·기준일 변경 시 일괄 저장 중단", () => {
  const a = save({ [first]: "canceled" });
  const edits = { [second]: "held", [first]: "held" };
  const replace = values => ({ ...opened, students: { [sid]: { ...student, ...values } } });
  for (const current of [a, {}, replace({ subjects: [] }), replace({ uploadedAt: "2026-11-24" }),
    replace({ neisDate: "2026-11-21" }), { ...opened, dayTT: { [sid]: { "2026-11-23": ["음악"] } } }]) {
    assert.throws(() => save(edits, current), AttendanceConflict);
  }
  assert.deepEqual(a.lessonChecks[sid][subject], { [first]: "canceled" });
});
