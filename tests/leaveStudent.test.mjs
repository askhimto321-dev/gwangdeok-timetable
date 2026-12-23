import test from "node:test";
import assert from "node:assert/strict";
import { assignedTeachers, dropStudent, goneTeachers, stripPlanTeachers } from "../src/leaveStudent.js";

const row = (subject, teacher = "") => ({ subject, teacher });
const data = () => ({
  students: { 20101: { name: "[학생1]", subjects: [row("경제", "교사A"), row("화학", "교사F")] }, 20102: { name: "[학생2]", subjects: [row("경제", "교사A")] } },
  teacherOf: { 경제: { 20101: "교사B", 20102: "교사C" } },
  teachers: { 화학: "교사D" },
  addFail: { 경제: { 20101: { on: true, name: "[학생1]" }, 20102: { on: true, name: "[학생2]" } } },
  absences: { 20101: { "2026-12-01": {} } },
});
const teacherFor = (d, subject, sid) => d.teacherOf?.[subject]?.[sid] || d.teachers?.[subject] || d.students[sid]?.subjects.find(r => r.subject === subject)?.teacher || "";

test("학생을 빼면 담당 선생님 지정과 미도달 확정도 지우고 다른 학생은 그대로 둔다", () => {
  const before = data(), after = dropStudent(before, "20101");
  assert.deepEqual(Object.keys(after.students), ["20102"]);
  assert.deepEqual(after.teacherOf, { 경제: { 20102: "교사C" } });
  assert.deepEqual(after.addFail, { 경제: { 20102: { on: true, name: "[학생2]" } } });
  assert.deepEqual(after.absences, before.absences);
  assert.ok(before.students[20101]);
  assert.deepEqual(dropStudent({}, "20101"), { students: {}, teacherOf: {}, addFail: {} });
});

test("이미 빠진 학생에게 남아 있던 지정은 선생님 목록에 나오지 않는다", () => {
  const d = data(); delete d.students[20101]; d.addFail = {};
  assert.deepEqual(assignedTeachers(d), ["교사C"]);
  assert.deepEqual(assignedTeachers(data()).sort(), ["교사B", "교사C", "교사D"]);
  // 명단 밖에서 직접 확정한 학생의 선생님은 남는다
  d.addFail = { 경제: { 20101: { on: true, name: "[학생1]" } } };
  assert.deepEqual(assignedTeachers(d).sort(), ["교사B", "교사C"]);
});

test("빠진 학생만 맡던 선생님을 찾고, 다른 학생이나 반을 맡은 선생님은 남긴다", () => {
  assert.deepEqual(goneTeachers(data(), "20101", { teacherFor }), [{ subject: "경제", names: ["교사B"] }, { subject: "화학", names: ["교사D"] }]);
  assert.deepEqual(goneTeachers(data(), "20101", { teacherFor, official: s => (s === "경제" ? ["교사B"] : []) }), [{ subject: "화학", names: ["교사D"] }]);
  const same = data(); same.teacherOf.경제[20102] = "교사B";
  assert.deepEqual(goneTeachers(same, "20101", { teacherFor }).map(g => g.subject), ["화학"]);
});

test("계획서의 담당교사에서 빠진 선생님만 지우고 직접 더한 선생님은 남긴다", () => {
  const gone = [{ subject: "경제", names: ["교사B"] }];
  const plans = { __shared: { emoTopic: "a" }, 경제: { teachers: "교사A, 교사B, 교사C", rows: [{ teacher: "교사A" }] }, 화학: { teachers: "교사B" } };
  const next = stripPlanTeachers(plans, gone);
  assert.equal(next.경제.teachers, "교사A, 교사C");
  assert.equal(next.화학.teachers, "교사B");
  assert.deepEqual(next.__shared, plans.__shared);
  const kept = { 경제: { teachers: "교사B", teacherPool: ["교사B"] } };
  assert.equal(stripPlanTeachers(kept, gone), kept);
});
