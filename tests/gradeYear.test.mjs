import test from "node:test";
import assert from "node:assert/strict";
import { assertGradeYear, assertGradeTarget, cohortSettingsIssue, isGradeWorkspace, removeGradeWorkspaces } from "../src/gradeYear.js";
import { localYearKey } from "../src/schoolYear.js";

test("파일명이나 머리글의 학년도가 다르면 중단하고 수능 시행 연도는 혼동하지 않는다", () => {
  assert.doesNotThrow(() => assertGradeYear("2027학년도_성적_통합_업로드양식.xlsx", 2027));
  assert.doesNotThrow(() => assertGradeYear("반별 성적일람표 1학년 1학기", 2027));
  assert.doesNotThrow(() => assertGradeYear("2028학년도 대학수학능력시험 6월 모의평가", 2027));
  assert.throws(() => assertGradeYear("2026학년도_성적_통합_업로드양식.xlsx", 2027), /2026학년도.*2027학년도/);
  assert.throws(() => assertGradeYear("2027학년도 2026 학 년 도", 2027), /2026학년도/);
});

test("재사용한 학번에 전년도 입학연도를 적용하지 않는다", () => {
  const record = { students: { 20101: {} }, entryYear: 2025, key: "2-1", workYear: 2026 };
  assert.doesNotThrow(() => assertGradeTarget(record));
  assert.throws(() => assertGradeTarget({ ...record, workYear: 2027 }), /현재 학번/);
  assert.doesNotThrow(() => assertGradeTarget({ ...record, workYear: 2027, entryYear: 2026 }));
  assert.throws(() => assertGradeTarget({ ...record, students: { 20101: {}, 10101: {} } }), /현재 학번/);
});

test("현재 학번으로 이전 학기 자료를 등록할 수 있고 미래 회차나 졸업 기수는 반영하지 않는다", () => {
  const record = { students: { 20102: {} }, entryYear: 2025, key: "1-1", workYear: 2026 };
  assert.doesNotThrow(() => assertGradeTarget(record));
  const promoted = { ...record, workYear:2027, entryYear:2026 };
  assert.doesNotThrow(() => {
    assertGradeYear("2027학년도_성적_통합_업로드양식.xlsx", promoted.workYear);
    assertGradeTarget(promoted);
  });
  assert.doesNotThrow(() => assertGradeTarget({ ...record, key: "1-10" }));
  assert.throws(() => assertGradeTarget({ ...record, key: "3-1" }), /이수한 학년/);
  assert.throws(() => assertGradeTarget({ ...record, entryYear: 2023 }), /재학/);
});

test("입학연도 설정을 저장해도 재학생을 다음 연도로 진급시킬 수 없다", () => {
  const rows = [1, 2, 3].map(currentGrade => ({ entryYear: 2028 - currentGrade, currentGrade, status:"재학" }));
  const alumni = { entryYear: 2024, currentGrade: null, status:"졸업" };
  assert.equal(cohortSettingsIssue([...rows, alumni], 2027), "");
  assert.match(cohortSettingsIssue(rows, 2026), /2026년/);
  assert.match(cohortSettingsIssue([...rows, rows[0]], 2027), /중복/);
  assert.match(cohortSettingsIssue([{ ...rows[0], currentGrade:2 }, ...rows.slice(1)], 2027), /재학 학년/);
});

test("동일 과목 일괄 초기화는 선택한 연도·학년과 확인한 키만 변경한다", () => {
  const item = { year:2027, grade:2, semester:1, subject:"생명과학" };
  const before = { chosen:item, justAdded:item, old:{ ...item, year:2026 }, mixed:{ ...item, written:[item, {year:2026}] },
    otherGrade:{ ...item, grade:3 }, noYear:{ grade:2 }, fileOnly:{ performance:[item] } };
  assert.ok(isGradeWorkspace(before.fileOnly, 2027, "2"));
  assert.ok(!isGradeWorkspace(before.mixed, 2027, "2"));
  assert.ok(!isGradeWorkspace(before.noYear, 2027, "2"));
  const after = removeGradeWorkspaces(before, ["chosen","old","mixed","otherGrade","noYear"], 2027, "2");
  assert.deepEqual(Object.keys(after), ["justAdded","old","mixed","otherGrade","noYear","fileOnly"]);
  assert.ok(before.chosen);
  const key = "kd_teacher_grade_workspace_v2_example_2";
  assert.equal(localYearKey(key, 2026), key);
  assert.notEqual(localYearKey(key, 2027), key);
  assert.notEqual(localYearKey(key + "_backup", 2027), key + "_backup");
});
