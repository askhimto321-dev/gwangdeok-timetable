import test from "node:test";
import assert from "node:assert/strict";
import { CLASS_SCREENS, classScreenKey, classScreenOf, groupTeacherTools, orderRooms, roomExamTable, roomSubjectTable, sharedRanks, subjectRanking, termSubjects } from "../src/classGradeScreens.js";

const subject = (name, category, grade, raw, rank = "") => ({ subject: name, category, grade: String(grade), raw, rank, credits: "4", system: 5 });
const student = (sid, classNumber, value, subjects) => ({ sid, classNumber, trend: [{ key: "1-1", value }], trendsBy: { overall: [{ key: "1-1", value }] }, semesterSubjects: [subjects] });
const rows = [
  student("A", "1", 1, [subject("공통국어1", "국어", 1, "95"), subject("공통수학1", "수학", 1, "90")]),
  student("B", "1", 3, [subject("공통국어1", "국어", 3, "80"), subject("공통수학1", "수학", 3, "70")]),
  student("C", "2", 2, [subject("공통국어1", "국어", 1, "97"), subject("공통수학1", "수학", 3, "70")]),
  student("D", "2", 2, [subject("공통국어1", "국어", 3, "80"), subject("음악", "예술", 1, "99")]),
  student("E", "3", 4, [subject("공통수학1", "수학", 5, "40")]),
];

test("메뉴에는 순위 화면이 이름 그대로 있고 학생별 비교와 한 묶음이다", () => {
  assert.deepEqual(CLASS_SCREENS.map(item => item.label), ["내신 총합 순위", "과목별 순위", "반별 비교", "반 성적표"]);
  assert.equal(classScreenOf("mockAnalysis"), null);
  assert.equal(classScreenKey(classScreenOf("classRooms").screen), "classRooms");
  const groups = groupTeacherTools([{ key: "classTotal" }, { key: "gradeCompare" }, { key: "mockAnalysis" }, { key: "class" }]);
  assert.deepEqual(groups.map(group => [group.label, group.tools.length]), [["내신 성적", 2], ["모의고사·계정", 2]]);
  assert.deepEqual(groupTeacherTools([{ key: "class" }]).map(group => group.label), ["담임반"]);
  assert.deepEqual(groupTeacherTools([]), []);
});

test("화면에 같은 숫자로 보이는 평균은 같은 순위이고 다음 순위를 건너뛴다", () => {
  const ranks = sharedRanks([{ sid: "1", v: 2.951 }, { sid: "2", v: 2.949 }, { sid: "3", v: 3.1 }, { sid: "4", v: null }], item => item.v);
  assert.deepEqual([...ranks].sort(), [["1", 1], ["2", 1], ["3", 3]]);
  assert.equal(sharedRanks([{ sid: "a", v: 70 }, { sid: "b", v: 90 }], item => item.v, { desc: true }).get("b"), 1);
});

test("과목 순위는 등급 다음 원점수로 정하고, 석차가 모두 있으면 석차를 따른다", () => {
  assert.deepEqual(termSubjects(rows, 0).map(item => item.name), ["공통국어1", "공통수학1"]);
  const result = subjectRanking(rows, 0, "공통국어1");
  assert.deepEqual(["C", "A", "B", "D"].map(sid => result.year.get(sid)), [1, 2, 3, 3]);
  assert.deepEqual(["A", "B", "C", "D"].map(sid => result.room.get(sid)), [1, 2, 1, 2]);
  assert.equal(result.year.has("E"), false);
  const official = rows.slice(0, 3).map((row, index) => ({ ...row, semesterSubjects: [[subject("공통국어1", "국어", 1, "90", String([5, 9, 2][index]))]] }));
  assert.deepEqual([...subjectRanking(official, 0, "공통국어1").year.values()], [5, 9, 2]);
  assert.equal(subjectRanking(official, 0, "공통국어1").room.get("A"), 1);
});

test("반별 비교는 반이 줄이고, 같은 값은 함께 가장 좋은 반이 된다", () => {
  const table = roomSubjectTable({ rows, classes: ["1", "2", "3"], termIndex: 0, termKey: "1-1" });
  assert.deepEqual(table.columns.map(item => item.label), ["학기 내신", "공통국어1", "공통수학1"]);
  const [mean, korean, math] = table.columns;
  assert.deepEqual(mean.cells, { 1: 2, 2: 2, 3: 4 });
  assert.equal(korean.best, undefined);
  assert.equal(korean.cells[3], null);
  assert.equal(math.best, 2);
  assert.equal(math.worst, 5);
  const { ranks, order } = orderRooms(table, "없는 과목");
  assert.deepEqual([ranks.get("1"), ranks.get("2"), ranks.get("3")], [1, 1, 3]);
  assert.deepEqual(order, ["1", "2", "3"]);
  assert.deepEqual(roomSubjectTable({ rows, classes: ["1", "2", "3"], termIndex: 0, termKey: "1-1", within: /수학/ }).columns.map(item => item.label), ["학기 내신", "공통수학1"]);
});

test("정기시험 비교는 원점수가 높은 반이 앞에 온다", () => {
  const exam = { subjects: [{ subject: "대수", maxScore: 100, scores: { A: 90, B: 70, C: 60 }, grades: { A: 1, B: 2, C: 4 } }] };
  const table = roomExamTable({ rows, classes: ["1", "2", "3"], exam, useScore: true });
  assert.equal(table.columns[1].best, 80);
  assert.equal(table.columns[0].best, 1.5);
  assert.deepEqual(orderRooms(table, "대수").order, ["1", "2", "3"]);
  assert.equal(orderRooms(table, "대수").ranks.has("3"), false);
});
