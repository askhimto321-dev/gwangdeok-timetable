import test from "node:test";
import assert from "node:assert/strict";
import { entryYearForGrade, cohortRecord } from "../src/gradeCohorts.js";

test("관리 홈은 재학 중인 학년의 입학연도와 선택 학기를 함께 조회한다", () => {
  const settings = {
    academicYear: 2026,
    cohorts: [
      { currentGrade: 2, status: "졸업", entryYear: 2023 },
      { currentGrade: 2, status: "재학", entryYear: 2025 },
    ],
  };
  const year = entryYearForGrade(settings, "2");
  assert.equal(year, 2025);
  const records = {
    "2025:2-2": { students: { 20101: {}, 20102: {} } },
    "2025:2-1": { students: {} },
    "2024:2-2": { students: {} },
    "2-2": { students: { 20103: {} }, entryYear: 2025 },
  };
  assert.equal(Object.keys(cohortRecord(records, year, "2-2").students).length, 2);
  assert.equal(cohortRecord(records, year, "3-1"), null);
});

test("입학연도 구분 전 성적표도 저장 당시 학년도가 같은 학생만 표시한다", () => {
  const records = { "2-2": { students: { 20101: {} }, updatedAt: "2027-01-15" } };
  assert.equal(cohortRecord(records, 2025, "2-2"), records["2-2"]);
  assert.equal(cohortRecord(records, 2024, "2-2"), null);
  assert.equal(cohortRecord(undefined, 2025, "2-2"), null);
});
