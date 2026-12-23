import { test } from "node:test";
import assert from "node:assert/strict";
import { studentTeachers } from "../src/teacherGroups.js";

const row = (sid, subject, teacher, fail = true) => ({ sid, label: `학생${sid}`, subject, teacher, status: fail ? "미도달" : "충족", fail });
const entries = [row("20110", "경제", "교사B"), row("20102", "체육", ""), row("20102", "음악", "교사B"), row("20102", "화학", " 교사A "), row("20102", "물리", "교사A"), row("20103", "경제", "교사A", false)];

test("학생별로 담당 선생님을 모으고 같은 선생님의 과목은 묶는다", () => {
  const list = studentTeachers(entries);
  assert.deepEqual(list.map(s => [s.sid, s.count]), [["20102", 4], ["20103", 1], ["20110", 1]]);
  assert.deepEqual(list[0].teachers.map(t => [t.teacher, t.items.map(i => i.subject)]), [["교사A", ["화학", "물리"]], ["교사B", ["음악"]], ["", ["체육"]]]);
});

test("확정한 미도달 과목만 보거나 학번·이름·선생님으로 찾는다", () => {
  assert.deepEqual(studentTeachers(entries, { fail: true }).map(s => s.sid), ["20102", "20110"]);
  assert.deepEqual(studentTeachers(entries, { query: "교사b" }).map(s => s.sid), ["20102", "20110"]);
  assert.deepEqual(studentTeachers(entries, { query: "20103" }).map(s => s.sid), ["20103"]);
  assert.deepEqual(studentTeachers([]), []);
});
