import test from "node:test";
import assert from "node:assert/strict";
import { readGradeTerm, uploadTermIssue, selectResultRows, resultFileName } from "../src/gradeResultFiles.js";

const term = { year: 2026, grade: 2, semester: 2 };
test("첫 파일과 여러 파일 모두 학년도·학년·학기가 보는 학기와 일치해야 한다", () => {
  const file = { ...term, fileName: "정기시험.xlsx" };
  assert.equal(uploadTermIssue([file], term), "");
  for (const change of [{ semester: 1 }, { grade: 1 }, { year: 2027 }]) {
    const other = { ...file, ...change };
    for (const batch of [[other], [file, other], [other, file]]) {
      assert.match(uploadTermIssue(batch, term), /정기시험\.xlsx.+현재 작업은 2026학년도 2학년 2학기/);
    }
  }
  assert.deepEqual(readGradeTerm("2023학년도 1학기 2학년", term), { year: 2023, grade: 2, semester: 1 });
  assert.deepEqual(readGradeTerm("3학년", term), { ...term, grade: 3 });
});

const rows = [
  { sid: "20201", classNumber: 2, number: 1, name: "학생가", rank: 1, grade: 1, minimumStatus: "reached" },
  { sid: "20102", classNumber: 1, number: 2, name: "학생가", rank: 2, grade: 1, minimumStatus: "check" },
  { sid: "20101", classNumber: 1, number: 1, name: "학생나", rank: 3, grade: 2, minimumStatus: "fail" },
];
const select = options => selectResultRows(rows, { classFilter: "all", gradeFilter: "all", minimumFilter: "all", rowSort: "rank", search: "", ...options });

test("현재 조회 순서로 내보내도 전체 석차가 유지되고 원자료 순서가 바뀌지 않는다", () => {
  for (const activeView of ["combined", "written:1"]) {
    const filtered = { activeView, classFilter: "1" };
    assert.deepEqual(select({ ...filtered, rowSort: "class" }).map(r => r.rank), [3, 2]);
    assert.deepEqual(select({ ...filtered, gradeFilter: "1", search: "학 생 가" }), [rows[1]]);
    assert.deepEqual(select({ ...filtered, search: "20201" }), []);
    assert.deepEqual(select({ ...filtered, search: "??" }), []);
    assert.strictEqual(select({ activeView }), rows);
    assert.deepEqual(rows.map(r => r.rank), [1, 2, 3]);
  }
});

test("최성보는 등급 대신 선택한 판정으로 제한한다", () => {
  assert.deepEqual(select({ activeView: "minimum", gradeFilter: "1", minimumFilter: "fail" }), [rows[2]]);
});

test("엑셀 파일명에서 학년도·학년·학기·시험차수와 조회 인원을 구별한다", () => {
  const name = title => resultFileName({ ...term, subject: "생명과학", title, scope: "1반 조회", count: 14 });
  assert.equal(name("1차 정기시험"), "2026학년도_2학년_2학기_생명과학_1차 정기시험_1반 조회_14명.xlsx");
  assert.notEqual(name("1차 정기시험"), name("2차 정기시험"));
  assert.doesNotMatch(name('시험/1:2?*'), /[\\/:*?"<>|]/);
});
