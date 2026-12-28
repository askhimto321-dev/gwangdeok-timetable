import test from "node:test";
import assert from "node:assert/strict";
import { computeMockExamSums } from "../src/gradeEngine.js";
import { defaultReportSections, minimumMark, reportPrintTargets, reportRooms, reportStartRoom, reportStudentAddress, permittedReportRosters } from "../src/studentReportRoster.js";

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

test("검색 전 리포트는 선택한 반, 담임반, 첫 반 순으로 현재 명단에서만 연다", () => {
  const rooms = reportRooms({
    [id(2, 10, 3)]: {class:10, number:3},
    [id(2, 4, 5)]: {class:4, number:5},
    [id(2, 1, 9)]: {class:1, number:9},
  }, 2);
  assert.equal(reportStartRoom(rooms, "04", "").current, rooms[1]);
  assert.equal(reportStartRoom(rooms, 4, "10").current, rooms[2]);
  assert.equal(reportStartRoom(rooms, 4, "10").home, rooms[1]);
  assert.equal(reportStartRoom(rooms, 4, "3").current, rooms[1]);
  assert.equal(reportStartRoom(rooms, "", "").current, rooms[0]);
  assert.equal(reportStartRoom(rooms, "7", "2").current, rooms[0]);
  assert.equal(reportStartRoom([], "4", "10").current, undefined);
});

test("두 자리 반을 학년으로 오인하지 않고 명시한 학년과 현재 학년을 구분한다", () => {
  for (const input of ["10-23", "10 - 23", "2-10-23", "210-23"]) {
    assert.equal(reportStudentAddress(input, "2"), id(2, 10, 23));
  }
  assert.equal(reportStudentAddress("4-5", 1), id(1, 4, 5));
  assert.equal(reportStudentAddress("3-4-5", "2"), id(3, 4, 5));
  assert.equal(reportStudentAddress("3-04-05", "1"), id(3, 4, 5));
  for (const input of ["10-", "2-0-3", "4-00", "가상", "21023", "4-2-03", ""]) {
    assert.equal(reportStudentAddress(input, "2"), null);
  }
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

test("검색과 최근 명단에는 조회를 허용한 학년의 학기만 전달한다", () => {
  const input = {"1-sem2":{}, "2-sem1":{}, "2-sem2":{}, "3-sem1":{}};
  assert.deepEqual(Object.keys(permittedReportRosters(input, [2])), ["2-sem1", "2-sem2"]);
  assert.deepEqual(Object.keys(permittedReportRosters(input, ["1", "3"])), ["1-sem2", "3-sem1"]);
  assert.deepEqual(permittedReportRosters(input, []), {});
  assert.deepEqual(permittedReportRosters(input, undefined), {});
  assert.deepEqual(permittedReportRosters(null, [2]), {});
});
