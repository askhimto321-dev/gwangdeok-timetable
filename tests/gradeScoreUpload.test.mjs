import test from "node:test";
import assert from "node:assert/strict";
import * as XLSX from "xlsx";
import { parseWrittenWorkbook, parsePerformanceWorkbook, replacePerformanceFile, spreadWrittenWeights, uploadStudentIssues } from "../src/gradeScoreUpload.js";

const term = { year: 2026, grade: 2, semester: 2 };
function book(rows, origin = "A1") {
  const sheet = XLSX.utils.sheet_add_aoa({}, rows, { origin });
  sheet["!ref"] = sheet["!ref"].replace(/^[^:]+/, origin);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, sheet, "시험");
  return XLSX.read(XLSX.write(wb, { bookType: "xlsx", type: "buffer" }), { type: "buffer" });
}
const written = [["고사 : 1차 교과목 : 기하 만점 : 100"], ["반번호", "04", "05"]];
const byClass = [["교과목 : 기하"], ["반/번호", "학번", "성명", "탐구(만점 20, 20%)", "합계"]];
const byArea = [["교과목 : 기하"], ["영역 : 탐구 영역만점 : 20"], ["반번호", "04", "05"]];

test("지필 학번 중복은 원본 시트 위치로 안내하고 마지막 점수를 적용하는 기존 규칙을 유지한다", () => {
  const item = parseWrittenWorkbook(XLSX, book([...written, [1, 0, "결시"], [1, 84, null], [1, 82]], "C3"), "시험.xlsx", term);
  assert.equal(item.students["20401"].score, 82);
  assert.equal(item.students["20501"].status, "결시");
  assert.deepEqual(uploadStudentIssues([item]), [
    { sid: "20401", cells: "D5, D6, D7", reason: "같은 학번 중복", ambiguous: true, fileName: "시험.xlsx" },
  ]);
  assert.deepEqual(uploadStudentIssues([JSON.parse(JSON.stringify(item))]), []);
  assert.doesNotMatch(JSON.stringify(item), /D5|중복|ambiguous/);
});

test("정상적인 선택 과목의 빈칸, 0점, 결시는 파일 오류로 중복 안내하지 않는다", () => {
  const item = parseWrittenWorkbook(XLSX, book([...written, [1, 0, "결시"], [2, null, 90]]), "시험.xlsx", term);
  assert.equal(item.students["20401"].score, 0);
  assert.equal(item.students["20402"], undefined);
  assert.deepEqual(uploadStudentIssues([item]), []);
});

test("반별 수행은 잘못된 점수와 합계 셀을 구별하고 중복 학번에 특정 이름을 붙이지 않는다", () => {
  const item = parsePerformanceWorkbook(XLSX, book([...byClass, ["4/1", null, "가상 A", 15, 15],
    ["4/1", null, "가상 B", "재확인", 0], ["5/1", null, "가상 C", 0, "오류"]]), "수행.xlsx", term);
  assert.equal(item.students["20401"].scores["area-0"], null);
  assert.equal(item.students["20501"].scores["area-0"], 0);
  const issues = uploadStudentIssues([item]);
  assert.deepEqual(issues.map(({ sid, cells, ambiguous }) => [sid, cells, ambiguous]),
    [["20401", "D4", true], ["20501", "E5", false], ["20401", "A3, A4", true]]);
  assert.doesNotMatch(JSON.stringify(issues), /가상|재확인/);
});

test("영역별 수행은 건너뛴 칸도 학생을 확인할 수 있고 원래의 계산과 중복 처리 순서를 보존한다", () => {
  const item = parsePerformanceWorkbook(XLSX, book([...byArea, [1, "확인", 10], [1, null, 19]]), "영역.xlsx", term);
  assert.equal(item.skipped, 1);
  assert.equal(item.scores["20401"], undefined);
  assert.equal(item.scores["20501"].score, 19);
  assert.deepEqual(uploadStudentIssues([item]).map(({ sid, cells, ambiguous }) => [sid, cells, ambiguous]),
    [["20401", "B4", false], ["20501", "C4, C5", true]]);
});

test("학번을 확정할 수 없는 잘못된 반번호는 원본 위치만 안내한다", () => {
  const item = parsePerformanceWorkbook(XLSX, book([...byClass, ["20401", null, "가상 A", 14, 14],
    ["4/2", null, "가상 B", 18, 18]]), "수행.xlsx", term);
  assert.deepEqual(Object.keys(item.students), ["20402"]);
  assert.deepEqual(uploadStudentIssues([item]), [
    { sid: "", cells: "A3", reason: "반·번호 형식 확인", ambiguous: true, fileName: "수행.xlsx" },
  ]);
});

test("모두 잘못된 영역별 자료는 여전히 등록을 거부하며 원본 셀만 안내한다", () => {
  assert.throws(() => parsePerformanceWorkbook(XLSX, book([...byArea, [1, "확인용문구", null]]), "영역.xlsx", term), error => {
    assert.match(error.message, /점수를 읽지 못했습니다.*20401 B4/);
    assert.doesNotMatch(error.message, /확인용문구/);
    return true;
  });
});

test("반별 수행 파일 바꾸기는 같은 반·같은 영역만 받고 반영비율과 자리를 유지한다", () => {
  const read = (cell, head = byClass[1], name = "수행.xlsx") => parsePerformanceWorkbook(XLSX,
    book([byClass[0], head, [cell, null, "가상 A", 15, 15]]), name, term);
  const old = read("4/1");
  old.areas = old.areas.map(area => ({ ...area, weight: 35 }));
  const { item, error } = replacePerformanceFile(old, { ...read("4/1", undefined, "새 파일.xlsx"), id: "new" }, [read("5/1")]);
  assert.equal(error, undefined);
  assert.deepEqual([item.id, item.fileName, item.areas[0].weight], [old.id, "새 파일.xlsx", 35]);
  assert.match(replacePerformanceFile(old, read("5/1")).error, /5반 파일이라 4반 자리에/);
  const other = read("4/1", ["반/번호", "학번", "성명", "발표(만점 20, 20%)", "합계"]);
  assert.match(replacePerformanceFile(old, other, [read("5/1")]).error, /영역명 또는 만점이 달라/);
  const whole = parsePerformanceWorkbook(XLSX, book([...byArea, [1, 18, 19]]), "영역.xlsx", term);
  assert.match(replacePerformanceFile(old, whole).error, /영역별\(전체 반\)/);
});

test("지필 비율을 손대지 않았으면 수행평가를 뺀 나머지를 두 시험에 똑같이 나눈다", () => {
  const exams = [{ id: "1", weight: 25 }, { id: "2", weight: 25 }];
  const weights = list => list.map(item => item.weight);
  assert.deepEqual(weights(spreadWrittenWeights(exams, [{ weight: 20 }, { weight: 20 }])), [30, 30]);
  assert.equal(spreadWrittenWeights(exams, [{ weight: 50 }]), exams);
  assert.equal(spreadWrittenWeights(exams, []), exams);
  const edited = [{ id: "1", weight: 35 }, { id: "2", weight: 25 }];
  assert.equal(spreadWrittenWeights(edited, [{ weight: 40 }]), edited);
  assert.equal(spreadWrittenWeights([exams[0]], [{ weight: 40 }]).length, 1);
});
