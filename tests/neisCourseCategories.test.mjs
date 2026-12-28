import test from "node:test";
import assert from "node:assert/strict";
import { computeAllGroupAverages, inferCategory, normalizeCategory } from "../src/gradeEngine.js";

test("교과 열이 없는 일람표의 과목을 교과별로 구분하고 예체능은 기타로 유지한다", () => {
  const courses = {
    국어: ["독서와 작문", "문학 감상과 비평"],
    영어: ["영어Ⅱ"],
    수학: ["미적분Ⅰ", "기하"],
    사회: ["세계사", "도시의 미래 탐구", "인문학과 윤리", "법과 사회", "경제"],
    과학: ["역학과 에너지", "물질과 에너지", "세포와 물질대사", "행성우주과학"],
    "제2외국어/한문": ["일본어 회화", "중국어 회화"],
    "기술가정/정보": ["프로그래밍"],
    기타: ["스포츠 문화", "미술 창작"],
  };
  for (const [category, names] of Object.entries(courses)) {
    for (const name of names) {
      assert.equal(normalizeCategory(inferCategory(name), name), category, name);
    }
  }
});

test("과목명 안의 줄바꿈과 띄어쓰기를 허용하고 비슷한 다른 과목으로 확대하지 않는다", () => {
  assert.equal(inferCategory("  도시의\n미래탐구  "), "사회");
  assert.equal(inferCategory("세포와 물질 대사"), "과학");
  assert.equal(inferCategory("세계사 독서"), "국어");
  assert.equal(inferCategory("에너지 기술"), null);
  assert.equal(normalizeCategory("국어", "세계사"), "국어");
});

test("2학년 2학기 교과 조합별 학점 가중평균에 사회와 과학 선택 과목이 반영된다", () => {
  const subjects = [
    { subject: "독서와 작문", credit: 4, grade: 1 },
    { subject: "인문학과 윤리", credit: 3, grade: 3 },
    { subject: "물질과 에너지", credit: 3, grade: 5 },
    { subject: "스포츠 문화", credit: 1, achievement: "A", grade: null },
  ];
  const groups = computeAllGroupAverages([null, null, null, subjects], 5);
  assert.equal(groups.국어.perSemester5[3], 1);
  assert.equal(groups.국영수사.perSemester5[3], 1.86);
  assert.equal(groups.국영수과.perSemester5[3], 2.71);
  assert.equal(groups.국영수사과.perSemester5[3], 2.8);
});

test("국어를 포함하는 여섯 조합에 제2외국어를 넣지 않고 전과목과 해당 교과에는 유지한다", () => {
  const foreign = [
    {subject:"일본어 회화", category:"제2외국어/한문", credit:3, grade:4},
    {subject:"중국어 회화", credit:2, grade:2},
  ];
  for (const system of [5,9]) {
    const groups = computeAllGroupAverages([foreign, [...foreign, {subject:"독서와 작문", credit:4, grade:1}]], system);
    for (const key of ["국영수사과","국영수사","국영수과","국영수","국영사","국영과"]) {
      assert.deepEqual(groups[key].perSemester, [null, 1], key);
      assert.equal(groups[key].avg, 1);
    }
    assert.deepEqual(groups["제2외국어/한문"].perSemester, [3.2, 3.2]);
    assert.deepEqual(groups.전과목.perSemester, [3.2, 2.22]);
  }
});

test("누적 9등급 환산은 화면의 누적 5등급을 기준으로 하며 개별 학기·원등급은 유지한다", () => {
  const marks = grades => grades.map(grade => ({ subject: "수학", grade, credit: 3 }));
  const semesters = [marks([4, 5]), marks([4, 5, 5, 5]), null, null];
  const before = structuredClone(semesters);
  const all = computeAllGroupAverages(semesters, 5).전과목;
  assert.deepEqual(all.perSemester5, [4.5, 4.75, null, null]);
  assert.deepEqual(all.perSemester9, [8, 8.5, null, null]);
  assert.equal(all.avg5, 4.63);
  assert.equal(all.avg9, 8.26);
  assert.equal(computeAllGroupAverages(semesters, 9).전과목.avg9, 4.63);
  assert.equal(computeAllGroupAverages([null], 5).전과목.avg9, null);
  assert.deepEqual(semesters, before);
});
