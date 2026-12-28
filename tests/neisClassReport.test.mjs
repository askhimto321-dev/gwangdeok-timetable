import test from "node:test";
import assert from "node:assert/strict";
import { neisCourseLoads, parseNeisClassReport } from "../src/neisClassReport.js";

const rows = [
  [null, null, null, null, null, "2026학년도 제1학기"],
  [null, null, null, null, null, null, "전과목 성적 일람표 (받은점수기준)"],
  ["1학년  01반"],
  ["평가방법(반영비율)", null, "  공통국어1(4)", null, null, null, null, null, null, null, "  음악(2)", null, null, null, null, null, null, null],
  [null, null, "정기시험(50.00%)", null, "", "", "", "", "", "", "수행평가(100.00%)", "", "", "", "", "", "", ""],
  ["번호,성명", null, "1차(50%)", "합계", "원점수", "성취도", "석차등급", "석차(동석차수)", "수강자수", "", "영역(100%)", "합계", "원점수", "성취도", "석차등급", "석차(동석차수)", "수강자수", ""],
  [1, "가나다", 50, 54.95, 55, "D", 4, 228, 255, null, 30, 73, 73, "B", "", "", 255, null],
  [2, "라마바", 80, 94.08, 94, "A", 1, "20(2)", 255, null, 35, 100, 100, "A", "", "", 255, null],
  [null, null],
];

test("NEIS 반별 전과목 일람표 → 학기 성적", () => {
  const out = parseNeisClassReport(rows);
  assert.equal(out.grade, 1); assert.equal(out.classNo, 1); assert.equal(out.semester, 1);
  assert.deepEqual(Object.keys(out.students), ["10101", "10102"]);
  const [korean, music] = out.students["10102"].subjects;
  assert.equal(korean.subject, "공통국어1"); assert.equal(korean.credit, 4);
  assert.equal(korean.raw, 94.08); assert.equal(korean.score, 94); assert.equal(korean.grade, 1); assert.equal(korean.rank, "20(2)");
  assert.equal(music.subject, "음악"); assert.equal(music.grade, null); assert.equal(music.achievement, "A");
});

test("일람표가 아니면 null", () => {
  assert.equal(parseNeisClassReport([["학번", "이름"], [10101, "가"]]), null);
});

const heading = [["2026학년도 제2학기"], ["전과목 성적 일람표 (받은점수기준)"], ["2학년 03반"]];
const page = (course, fields, ...lines) => [
  ["평가방법(반영비율)", null, course],
  [null, null, "수행평가(100.00%)"],
  ["번호,성명", null, ...fields], ...lines,
];
const part1 = page("수학(3)", ["평가(100%)", "합계", "원점수"],
  [1, "가상학생", 0, 0, 0], [4, "테스트", 82.6, 82.6, 83]);
const part2 = page("수 학(3)", ["성취도", "석차등급", "석차(동석차수)", "수강자수"],
  [4, "테스트", "B", 2, "3(2)", 15], [1, "가상학생", "E", 5, 15, 15]);
const music = page("음악(2)", ["합계", "원점수", "성취도", "석차등급", "석차(동석차수)", "수강자수"],
  [1, "가상학생", 95, 95, "A", "", "", 10], [4, "테스트", null, null, null, null, null, null]);

test("쪽 경계에 나뉜 한 과목을 번호순이 달라도 합치고 0점·동석차·빈 등급을 보존한다", () => {
  const report = parseNeisClassReport([...heading, ...part1, ...heading, ...part2, ...music]);
  assert.equal(report.semester, 2);
  assert.deepEqual(report.subjects, ["수학", "음악"]);
  assert.deepEqual(Object.keys(report.students), ["20301", "20304"]);
  const [zero, art] = report.students["20301"].subjects;
  assert.equal(zero.score, 0);
  assert.equal(zero.grade, 5);
  assert.equal(art.grade, null);
  assert.equal(art.rank, null);
  assert.equal(art.achievement, "A");
  const {subjects} = report.students["20304"];
  assert.equal(subjects.length, 1);
  assert.equal(subjects[0].raw, 82.6);
  assert.equal(subjects[0].score, 83);
  assert.equal(subjects[0].rank, "3(2)");
  assert.equal(subjects[0].classSize, 15);
});

test("평가 영역만 있는 첫 쪽과 수강자수만 있는 끝 쪽을 연결하고 세로로 이어진 학생도 구별한다", () => {
  const parts = (n, name) => [
    ...page("영어(4)", ["영역(100%)"], [n, name, 80]),
    ...page("영어(4)", ["합계", "원점수", "성취도", "석차등급", "석차(동석차수)"], [n, name, 80, 80, "B", 2, 3]),
    ...page("영어(4)", ["수강자수"], [n, name, 12]),
  ];
  const {students} = parseNeisClassReport([...heading, ...parts(1,"동명"), ...parts(26,"동명")]);
  assert.deepEqual(Object.keys(students), ["20301", "20326"]);
  for (const student of Object.values(students)) {
    assert.equal(student.subjects.length, 1);
    assert.equal(student.subjects[0].classSize, 12);
  }
});

test("인쇄 쪽을 합칠 때 실제 중복·성명 불일치·학점 불일치·다른 학기나 반은 거부한다", () => {
  const parse = extra => parseNeisClassReport([...heading, ...part1, ...extra]);
  assert.throws(() => parse(part1), /중복/);
  assert.throws(() => parse([...part2, ...music, ...music]), /중복/);
  assert.throws(() => parse(part2.with(-1, part2.at(-1).with(1, "다른학생"))), /성명/);
  assert.throws(() => parse(part2.with(0, part2[0].with(2, "수학(4)"))), /학점/);
  for (const label of ["2025학년도 제2학기", "2026학년도 제1학기", "2학년 04반"]) {
    assert.throws(() => parse([[label], ...part2]), /다른 학년도·학기 또는 학급/);
  }
});

test("쪽이 잘려 성적 열 일부가 없는 일람표는 저장 후보로 만들지 않는다", () => {
  assert.throws(() => parseNeisClassReport([...heading, ...part1, ...music]), /모든 쪽/);
  assert.throws(() => parseNeisClassReport([...heading, ...part2, ...music]), /모든 쪽/);
  assert.throws(() => parseNeisClassReport([...heading, ...part1, ...part2.slice(0,-1), ...music]), /모든 쪽/);
  assert.throws(() => parseNeisClassReport([...heading, ...music, ...page("영어(2)", ["평가(100%)"], [1, "가상학생", 80])]), /모든 쪽/);
});

test("개설 과목 수와 학생별 과목 수를 구분해 학급·인원·학점을 요약한다", () => {
  const { students } = parseNeisClassReport([...heading, ...part1, ...part2, ...music]);
  assert.deepEqual(neisCourseLoads({...students, other: {class: 12, subjects: [{credit: 3}]}}), [
    { classes: [3], students: 1, count: 2, credits: 5 },
    { classes: [3,12], students: 2, count: 1, credits: 3 },
  ]);
});
