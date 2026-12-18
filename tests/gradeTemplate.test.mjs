import test from "node:test";
import assert from "node:assert/strict";
import { parseSemesterSheet, subjectRawScore } from "../src/gradeEngine.js";
import { detectMockFormat, parseGradedMock, applyCuts } from "../src/mockImport.js";
import { parseCombinedMinimum } from "../src/gradeTemplate.js";

const semester = ["학번", "이름", "반", "번호", "과목", "학점", "원점수", "성취도", "석차등급", "석차", "수강자수", "과목유형"];
const mock = ["학번", "이름", "반", "번호", "국어 등급", "국어 원점수", "수학 등급", "수학 원점수", "영어 등급", "영어 원점수", "한국사 등급", "통합사회 등급", "통합과학 등급"];
const row = (n, subject) => [String(20100 + n), "테스트" + n, 1, n, subject, 4, 91, "A", 1, 3, 89, "일반"];
const mockRow = n => [String(20100 + n), "테스트" + n, 1, n, 2, 86, 3, 80, 1, 95, 1, 2, 3];

test("통합 양식 6명 12행과 모의고사 6명에서 모든 열을 보존한다", () => {
  const ids = [1, 2, 3, 4, 5, 6];
  const students = parseSemesterSheet([semester, ...ids.map(n => row(n, "공통수학1")), ...ids.map(n => row(n,"공통국어1"))]);
  const mRows = [mock,...ids.map(mockRow)];
  assert.equal(detectMockFormat(mRows).format, "graded");
  const mockStudents = parseGradedMock(mRows);
  assert.equal(Object.keys(students).length, 6);
  assert.deepEqual(Object.keys(students), Object.keys(mockStudents));
  for (const n of ids) {
    const sid = String(20100+n);
    const person = students[sid];
    assert.deepEqual([person.name, person.grade, person.class, person.number], ["테스트"+n, 2, 1, n]);
    assert.deepEqual(person.subjects.map(x => [x.subject,x.category]), [["공통수학1","수학"], ["공통국어1","국어"]]);
    for (const x of person.subjects) {
      assert.deepEqual([x.credit, subjectRawScore(x), x.achievement, x.grade, x.grade5, x.rank, x.classSize, x.subjectType], [4, 91, "A", 1, 1, 3, 89, "일반선택"]);
    }
    assert.deepEqual(mockStudents[sid], { 국어:2, 수학:3, 영어:1, 한국사:1, 통합사회:2, 통합과학:3, _scores:{ 국어:86, 수학:80, 영어:95 } });
  }
});

test("열 순서, 빈 행, 원점수 0, 석차가 없는 과목과 동석차", () => {
  const a = row(1, "체육"), b = row(1, "영어");
  a.splice(6, 4, 0, "P", null, null);
  b[9] = "3(2)";
  const students = parseSemesterSheet([[], semester.toReversed(), a.toReversed(), [], b.toReversed()]);
  const [pe, english] = students["20101"].subjects;
  assert.equal(subjectRawScore(pe), 0);
  assert.equal(pe.grade, null);
  assert.equal(english.rank, "3(2)");
  assert.equal(parseSemesterSheet([semester, row(1,"수학")])["20101"].subjects.length, 1);
});

test("학번 충돌·과목 중복·잘못된 열과 값이면 반영 전에 중단", () => {
  const a = row(1, "영어"), b = row(1, "수학");
  b[1] = "다른 이름";
  assert.throws(() => parseSemesterSheet([semester, a, b]), /3행.*이름/);
  assert.throws(() => parseSemesterSheet([semester, a, a]), /3행.*중복/);
  assert.throws(() => parseSemesterSheet([semester, a.with(2, 2)]), /학번과 반/);
  assert.throws(() => parseSemesterSheet([semester, a.with(6, 102)]), /원점수/);
  assert.throws(() => parseSemesterSheet([semester.with(4, "다른 열"), a]), /과목/);
  assert.throws(() => parseSemesterSheet([mock,mockRow(1),mockRow(2),mockRow(3)]), /학기 성적/);
});

test("기존 학기 성적 6칸 단위 과목 블록은 유지", () => {
  const students = parseSemesterSheet([
    ["학번", "학년", "학급", "번호", "이름", "과목1", "학점수"],
    [null,null,null,null,null,"국어",4,"국어"],
    [null,null,null,null,null,"합계","원점수","성취도","석차등급","석차","수강자수"],
    ["20101",2,1,1,"테스트",91.25,91,"A",1,2,89],
  ]);
  assert.equal(students["20101"].name, "테스트");
  assert.equal(students["20101"].subjects[0].subject, "국어");
  assert.equal(subjectRawScore(students["20101"].subjects[0]),91.25);
});

test("등급·점수만 있는 과목과 명시적 백분위는 보존하고 비정상 등급은 거부", () => {
  const headers = ["학번", "한국사 등급", "수학 원점수", "수학 백분위"];
  const a = ["20101", 4, 0, 12];
  const students = parseGradedMock([headers, a]);
  assert.deepEqual(students["20101"], { 한국사:4, _scores:{ 수학:0 }, _percentiles:{ 수학:12 } });
  const recalculated = applyCuts(students, { 수학: [91,80,70,60,50,40,30,20] });
  assert.equal(recalculated["20101"].한국사, 4);
  assert.equal(recalculated["20101"].수학, 9);
  assert.throws(() => parseGradedMock([headers, a.with(1, 10)]), /2행.*등급/);
  assert.throws(() => parseGradedMock([headers, a, a]), /3행.*중복/);
  assert.throws(() => parseGradedMock([[...headers, "한국사등급"], a]), /중복/);
});

test("이전 대입전형 양식의 수능최저를 정확히 분리하고 복합식은 임의로 해석하지 않음", () => {
  assert.deepEqual(parseCombinedMinimum("2합 6", 2), {requiredSubjectCount:2,requiredSum:6});
  assert.deepEqual(parseCombinedMinimum("3개 영역 등급 합 9 이내", 2), {requiredSubjectCount:3,requiredSum:9});
  assert.deepEqual(parseCombinedMinimum("없음", 2), {requiredSubjectCount:null,requiredSum:"없음"});
  assert.throws(() => parseCombinedMinimum("3합 8, 한국사 4 이내", 3), /3행.*수능최저/);
});

test("서로 다른 현재 학년을 한 입학연도로 저장하지 않는다", () => {
  const mixed = row(2, "수학").with(0, "30102");
  assert.throws(() => parseSemesterSheet([semester, row(1, "영어"), mixed]), /3행.*입학연도/);
  assert.throws(() => parseGradedMock([mock, mockRow(1), mockRow(2).with(0, "30102")]), /3행.*입학연도/);
});
