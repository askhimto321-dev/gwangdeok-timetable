import test from "node:test";
import assert from "node:assert/strict";
import { assertVacantPosition, placeStudent } from "../src/studentAccountYear.js";

const student = { id: "20101", name: "예시학생", grade: 2, entryYear: 2026 };
const scope = "2-sem2";
const current = { name: student.name, class: 1, number: 1, other: true };
const other = { class: "01", number: "02" };

test("학생 반·번호 변경과 신규 배정에 최신 명단의 같은 반·번호를 중복 사용하지 않는다", () => {
  const all = { [scope]: { 20101: current, 20102: other } };
  const original = structuredClone(all);
  assert.throws(() => placeStudent(all, scope, student, current, 1, 2, 2027), /1반 2번/);
  assert.throws(() => placeStudent({ [scope]: { 20102: other } }, scope, student, undefined, 1, 2, 2027), /이미 다른 학생/);
  assert.throws(() => assertVacantPosition({ 20102: { class: 1, number: 2 } }, 20101, "01", "02"), /이미 다른 학생/);
  assert.deepEqual(all, original);
});

test("본인 반·번호 재저장과 중복 명단 정정은 가능하고 다른 학년·학기·반은 별도 처리한다", () => {
  const all = {
    "1-sem2": { 10102: other },
    "2-sem1": { 20102: other },
    [scope]: { 20101: current, 20202: { class: 2, number: 2 } },
  };
  assert.doesNotThrow(() => assertVacantPosition(all[scope], 20101, "01", "01"));
  assert.deepEqual(placeStudent(all, scope, student, current, 1, 1, 2027), all);
  const moved = placeStudent(all, scope, student, current, 1, 2, 2027);
  assert.deepEqual(moved[scope][20101], { ...current, number: 2 });
  const conflict = { [scope]: { 20101: current, 20102: { class: 1, number: 1 } } };
  assert.deepEqual(placeStudent(conflict, scope, student, current, 1, 2, 2027)[scope][20101], moved[scope][20101]);
  assert.deepEqual(placeStudent({}, scope, student, undefined, 1, 2, 2027)[scope][20101],
    { name: student.name, class: 1, number: 2 });
});
