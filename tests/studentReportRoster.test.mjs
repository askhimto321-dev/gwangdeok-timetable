import test from "node:test";
import assert from "node:assert/strict";
import { computeMockExamSums } from "../src/gradeEngine.js";
import { defaultReportSections, minimumMark, reportPrintTargets, reportRooms } from "../src/studentReportRoster.js";

const id = (grade, room, number) => [grade, String(room).padStart(2, "0"), String(number).padStart(2, "0")].join("");

test("반·학생은 학급과 번호순으로 정렬하고 성적이 없어도 명렬표를 그대로 유지한다", () => {
  const roster = {
    [id(2, 10, 1)]: { class:"10", grade:2, number:"1" },
    [id(2, 2, 10)]: { class:"02", grade:"2" },
    [id(2, 2, 2)]: { class:2, number:"02" },
  };
  const before = structuredClone(roster);
  const rooms = reportRooms(roster, "2");
  assert.deepEqual(rooms.map(r=>r.room), ["2", "10"]);
  assert.deepEqual(rooms[0].students.map(row=>row.number), [2, 10]);
  assert.deepEqual(roster, before);
});

test("다른 학년, 불완전한 학번, 학년 불일치, 학급 미지정은 반 인쇄 명단에서 제외한다", () => {
  assert.deepEqual(reportRooms({
    [id(3, 1, 1)]: { class:1, grade:3 },
    [id(2, 1, 1)]: { class:1, grade:1 },
    [id(2, 1, 2)]: { class:"" },
    [id(2, 1, 3)]: null,
    invalid: { class:1 },
  }, 2), []);
  assert.deepEqual(reportRooms(null, 2), []);
});

test("평균 등급·그래프·충족표·모의고사는 창을 열 때마다 전체 선택이 기본이다", () => {
  const printOptions = { ...defaultReportSections };
  printOptions.trend = false;
  printOptions.category = false;
  assert.deepEqual(defaultReportSections, { category:true, trend:true, mockChart:true, mock:true });
});

test("16가지 선택 조합에 따라 모의고사만 있는 학생을 구분하고, 빈 상담표는 출력하지 않는다", () => {
  const school = { availableSemesters:["3-2"], hasMock:false };
  const mock = { availableSemesters:[], hasMock:true };
  const blank = { availableSemesters:[], hasMock:false };
  const both = { availableSemesters:["1-1"], hasMock:true };
  for (let mask = 0; mask < 16; mask++) {
    const options = { category:!!(mask&1), trend:!!(mask&2), mockChart:!!(mask&4), mock:!!(mask&8) };
    const result = reportPrintTargets([school, blank, mock, both], options);
    assert.deepEqual(result.included, mask >= 4 ? [school, mock, both] : [school, both]);
    assert.deepEqual(result.excluded, mask >= 4 ? [blank] : [blank, mock]);
  }
});

test("최저 충족표는 기준과 같은 합을 충족으로, 산출 불가능한 합은 별도 기호로 표시한다", () => {
  const sums = computeMockExamSums({ 국어:2, 영어:3, 한국사:1 });
  assert.equal(minimumMark(sums.sum2, 5), "●");
  assert.equal(minimumMark(sums.sum2, 4), "·");
  for (const value of [sums.sum3, sums.sum4, undefined, NaN]) assert.equal(minimumMark(value, 12), "–");
});
