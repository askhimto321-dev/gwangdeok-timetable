import test from "node:test";
import assert from "node:assert/strict";
import { parseSubjectStatusSheets, parseAttendanceRows, parseProgramRows, schoolDays, offDaysFrom, registrationDate, subjectStatus, forecastLabel, sameSubject, sessionHours, programHours, absenceEffect, attendanceMark, spreadDays, periodsOf, evenPick, parseTeacherSheets } from "../src/preventAttendance.js";

test("과목별 이수 현황: 시트 이름의 학년·반·번호, 학점당 시수", () => {
  const rows = [["과목명", "총 수업시수\n(학점당시수)", "현재 수업시수", "출석시수", "결과시수"], ["국어", "65(64)", 54, 37, 17], ["체육", "16(16)", 12, 8, 4]];
  const { students } = parseSubjectStatusSheets([{ name: "2학년 04반 7번_학생", rows }]);
  assert.deepEqual(Object.keys(students), ["20407"]);
  assert.equal(students["20407"].subjects[0].credit, 64);
  // 이름만 있는 시트는 이름으로 학번을 찾음
  const byName = parseSubjectStatusSheets([{ name: "가나다 2학기 현황", rows: [["과목명", "담당과목T", "총 수업시수", "현재 수업시수", "출석시수", "결과시수"], ["국어", "T", 65, 54, 37, 17]] }], { resolveName: n => (n === "가나다" ? "20101" : "") });
  assert.equal(byName.students["20101"].subjects[0].teacher, "T");
});

test("정규 출석은 나이스만 사용하고 총 수업시수와 학점당 시수를 구분한다", () => {
  const row = { subject: "국어", total: 65, credit: 64, cur: 54, att: 37, res: 17 };
  const st = subjectStatus({ row, extra: 12 });
  assert.deepEqual([st.need, st.remaining, st.safe, st.status], [43, 11, 5, "possible"]);
  const bad = subjectStatus({ row: { ...row, att: 30, res: 24 }, extra: 15 });
  assert.deepEqual([bad.att, bad.best, bad.status, bad.short], [30, 41, "fail", 2]);
  assert.equal(subjectStatus({ row: { ...row, att: 43, res: 11 } }).status, "ok");
});

const sample = Object.freeze({ subject: "체육", total: 16, credit: 16, cur: 14, att: 9, res: 5 });
const schedule = {
  row: sample, weekly: { 금: ["", "체육"] }, baseDate: "2026-12-09",
  days: schoolDays("2026-12-10", "2026-12-25", offDaysFrom({ events: [{ date: "2026-12-25", label: "성탄절" }] })),
};

test("9/11에서 두 차시가 지나거나 진행으로 표시돼도 등록 자료 갱신 전에는 도달이 아니다", () => {
  const args = { ...schedule, registered: "2026-12-09", checks: { "2026-12-11-2": "held", "2026-12-18-2": "held" } };
  const st = subjectStatus({ ...args, today: "2026-12-10" });
  assert.deepEqual(st, subjectStatus({ ...args, today: "2027-01-04" }));
  assert.deepEqual([st.att, st.need, st.cur, st.res, st.remaining, st.safe], [9, 11, 14, 5, 2, 0]);
  assert.deepEqual([st.status, st.projected, st.forecastOnly, st.previousOnly], ["possible", 2, true, false]);
  assert.deepEqual(st.lessons.map(x => [x.iso, x.period]), [["2026-12-11", 2], ["2026-12-18", 2]]);
  assert.match(guidanceText(st), /2시간 더 필요/);
  const updated = subjectStatus({ ...args, registered: "2026-12-22", row: { ...sample, cur: 16, att: 11 } });
  assert.deepEqual([updated.status, updated.projected, updated.forecastOnly, updated.previousOnly], ["ok", 0, false, false]);
});

test("등록일까지의 과거 자동 합산 후보와 이후 시간표 예상은 중복되지 않는다", () => {
  const args = { ...schedule, registered: "2026-12-18" };
  const st = subjectStatus(args);
  assert.deepEqual([st.att, st.status, st.previousOnly, st.forecastOnly, st.projected], [9, "possible", true, false, 0]);
  assert.deepEqual(st.history.map(x => [x.iso, x.period]), [["2026-12-11", 2], ["2026-12-18", 2]]);
  assert.equal(subjectStatus({ ...args, absences: { "2026-12-11": { kind: "질병결석" } } }).previousOnly, false);
  const mid = subjectStatus({ ...args, registered: "2026-12-11" });
  assert.deepEqual([mid.history.length, mid.lessons.length, mid.projected, mid.unassigned], [1, 1, 1, 1]);
});

test("이전 합산은 현재 예상과 구분하고 연말연시 휴일에 주간 시간표를 반복하지 않는다", () => {
  const days = schoolDays("2026-12-10", "2027-01-06");
  const args = { ...schedule, days, registered: "2026-12-22" };
  const st = subjectStatus(args);
  assert.deepEqual([st.att, st.need, st.status, st.projected, st.remaining], [9, 11, "possible", 0, 2]);
  assert.deepEqual(st.history.map(i => i.iso), ["2026-12-11", "2026-12-18"]);
  assert.equal(forecastLabel(st), "이전 합산 제외");
  assert.equal(forecastLabel(subjectStatus({ ...args, registered: "2026-12-09" })), "예상만 충족");
  assert.equal(forecastLabel(subjectStatus({ ...args, row: { ...sample, att: 11 } })), "");
  const override = subjectStatus({ ...args, dayTT: { "2027-01-01": ["체육"] } });
  assert.deepEqual([override.att, override.projected, override.status], [9, 1, "possible"]);
  const checked = subjectStatus({ ...args, checks: { "2026-12-25-2": "held" } });
  assert.deepEqual([checked.att, checked.projected, checked.status], [9, 1, "possible"]);
});

test("학생별 한국 날짜와 명시한 나이스 등록일을 우선하고 등록일·시간표가 없으면 임의 배정하지 않는다", () => {
  const dates = [{ uploadedAt: "2026-12-10T14:59:59Z" }, { uploadedAt: "2026-12-10T15:00:00Z" },
    { uploadedAt: "2026-12-10T15:00:00Z", neisDate: "2026-12-18" }, {}, { neisDate: "2026-02-30" }].map(registrationDate);
  assert.deepEqual(dates, ["2026-12-10", "2026-12-11", "2026-12-18", "", ""]);
  assert.deepEqual(dates.map(registered => subjectStatus({ ...schedule, registered }).projected), [2, 1, 0, 0, 0]);
  const unknown = subjectStatus({ ...schedule, registered: dates[0], weekly: null });
  assert.deepEqual([unknown.att, unknown.projected, unknown.unassigned, unknown.status], [9, 0, 2, "possible"]);
});

test("결석·출석정지·지각 교시와 날짜별 수업 교체는 예상만 고친다", () => {
  const args = { ...schedule, registered: "2026-12-09", absences: {
    "2026-12-11": { kind: "미인정결석" }, "2026-12-18": { kind: "미인정지각", periods: [2] },
  } };
  const st = subjectStatus(args);
  assert.deepEqual([st.planned, st.future, st.projected, st.res, st.att, st.status], [2, 0, 0, 5, 9, "possible"]);
  assert.match(guidanceText(st), /예정 결석/);
  const moved = subjectStatus({ ...args, dayTT: { "2026-12-11": ["국어"], "2026-12-18": ["체육"] } });
  assert.deepEqual([moved.planned, moved.projected, moved.unassigned, moved.lessons[0].changed], [0, 1, 1, true]);
  assert.deepEqual(periodsOf(null, "국어", "2026-12-04", { "2026-12-04": ["수학", "국어"] }), [2]);
  const ack = subjectStatus({ ...args, absences: {
    "2026-12-11": { kind: "출석인정결석" }, "2026-12-18": { kind: "출석정지" },
  } });
  assert.deepEqual([ack.planned, ack.projected, ack.future, ack.status], [1, 1, 1, "possible"]);
  assert.equal(absenceEffect({ kind: "출석인정결석" }).whole, false);
  assert.equal(absenceEffect({ kind: "출석정지" }).whole, true);
});

test("중복 날짜와 미실시를 빼고 진행을 먼저 배정하되 나이스 잔여를 넘지 않는다", () => {
  const st = subjectStatus({ ...schedule, registered: "2026-12-09", days: ["2026-12-18", "2026-12-11", "2026-12-11"],
    weekly: { 금: ["체육", "체육"] }, checks: { "2026-12-11-1": "canceled", "2026-12-18-2": "held" } });
  assert.deepEqual(st.lessons.map(x => x.included), [false, true, false, true]);
  assert.deepEqual([st.att, st.projected, st.status], [9, 2, "possible"]);
});

test("학년별 불완전한 나이스 행은 확인 대상으로 두고 모호한 과목 약어는 중복 예상하지 않는다", () => {
  const rows = [["과목명", "총 수업시수", "현재 수업시수", "출석시수"],
    ["국어", 16, 14, ""], ["수학", 16, "", 12], ["체육", 0, 0, 0], ["영어", 16, 10, 11]];
  const { students } = parseSubjectStatusSheets([1, 2, 3].map(grade => ({ name: grade + "학년 01반 1번_학생", rows })));
  assert.equal(Object.keys(students).length, 3);
  for (const student of Object.values(students)) {
    assert.equal(student.subjects.length, 4);
    for (const row of student.subjects) assert.equal(subjectStatus({ ...schedule, registered: "2026-12-09", row }).status, "check");
  }
  const subjects = ["미적분Ⅰ", "미적분Ⅱ"];
  const projected = subjects.map(subject => subjectStatus({ ...schedule, subjects, registered: "2026-12-09",
    row: { ...sample, subject }, days: ["2026-12-11"], weekly: { 금: ["미적", "미적분 I"] } }).projected);
  assert.deepEqual(projected, [1, 0]);
});

test("개인별 출결 현황 읽기: 쪽마다 머리글, 교시", () => {
  const rows = [[], ["", "기간:", "", "2026.08.14.", "", "-", "2026.12.01."], ["학년", "학   과", "반", "번호", "성명", "출결일자", "출결구분", "결과교시", "사유"],
    [2, "일반학과", "04", 7, "학생", "2026.10.16.(금)", "미인정지각", "조회,1교시,2교시", "태만"], ["", "", "", "", "", "2026.10.26.(월)", "미인정결석", "", "태만"],
    ["학년", "학   과", "반", "번호", "성명", "출결일자", "출결구분", "결과교시", "사유"], [2, "일반학과", "04", 7, "학생", "2026.11.16.(월)", "출석인정결석", "", ""]];
  const { from, to, absences } = parseAttendanceRows(rows);
  assert.equal(from, "2026-08-14"); assert.equal(to, "2026-12-01");
  assert.deepEqual(absences["20407"]["2026-10-16"].periods, [1, 2]);
  assert.equal(Object.keys(absences["20407"]).length, 3);
});

test("프로그램 시수: 과목 표시는 그 과목만, 없으면 모든 과목", () => {
  const rows = [["", "", "정서적 지원 프로그램"], ["학번", "학생명", "상담프로그램", "학습코칭 프로그램", "학습멘토링\n(과목별 교과보충)"], ["20407", "학생", "", 5, "2(영어) /\n3(미적분Ⅰ)"]];
  const p = parseProgramRows(rows)["20407"];
  assert.equal(p.general, 5); assert.equal(p.subj["영어"], 2);
  assert.equal(programHours(p, "영어Ⅱ"), 7); assert.equal(programHours(p, "미적분Ⅰ"), 8); assert.equal(programHours(p, "국어"), 5);
  assert.ok(sameSubject("미적1", "미적분Ⅰ")); assert.ok(!sameSubject("영어", "국어"));
  assert.equal(sessionHours([{ method: "보충과제", hours: 1, attend: { a: true } }, { method: "온라인 콘텐츠", hours: 2, attend: { a: true, b: true } }], "a").total, 3);
  const eh = sessionHours([{ method: "상담 프로그램", hours: 1, attend: { a: true } }, { method: "두드림학교", hours: 2, attend: { a: true } }, { method: "정서지원", hours: 1, attend: { a: true } }, { method: "학습멘토링", hours: 1, attend: { a: true } }], "a");
  assert.equal(sessionHours([{ method: "보충과제", date: "2026-10-12", to: "2026-10-16", hours: 4, attend: { a: 2, b: true } }], "a").total, 2);
  assert.deepEqual(spreadDays(["d1", "d2", "d3", "d4", "d5"], 2), ["d2", "d4"]);
  assert.deepEqual(spreadDays(["d1", "d2"], 3), ["d1", "d2"]);
  // 날짜 고르게: 8월~12월 중 4개를 뽑으면 앞쪽에만 몰리지 않아요
  const sem = schoolDays("2026-08-13", "2026-12-18");
  const ev = pickSessionDates({ days: sem, sids: ["a"], count: 4, mode: "spread" });
  assert.equal(ev.length, 4); assert.ok(ev[0] < "2026-09-15" && ev[3] > "2026-11-15");
  assert.deepEqual(evenPick(["a", "b", "c", "d"], 2), ["b", "d"]);
  assert.equal(eh["정서지원"], 4); assert.equal(eh["학습멘토링"], 1); assert.equal(eh.total, 5);
});

import { pickSessionDates, guidanceText } from "../src/preventAttendance.js";
test("추가학습 날짜 자동 고르기: 결석한 날·쓴 날 빼고, 순서대로·무작위", () => {
  const days = ["2026-12-02", "2026-12-03", "2026-12-04", "2026-12-07", "2026-12-08"];
  const absences = { a: { "2026-12-03": { kind: "미인정결석" } }, b: { "2026-12-04": { kind: "질병결석" } } };
  assert.deepEqual(pickSessionDates({ days, sids: ["a", "b"], absences, used: ["2026-12-02"], count: 2 }), ["2026-12-07", "2026-12-08"]);
  assert.equal(pickSessionDates({ days, sids: ["a", "b"], absences, need: "any", count: 9 }).length, 5);
  const r = pickSessionDates({ days, sids: ["a"], absences, count: 3, mode: "random", seed: 7 });
  assert.equal(r.length, 3); assert.ok(!r.includes("2026-12-03"));
  assert.match(guidanceText({ status: "possible", future: 11, safe: 5 }), /6회 이상/);
});

test("담당 교사 엑셀: 학생별·과목별·시트 이름 학생", () => {
  const subjects = ["독서와 작문", "미적분Ⅰ"];
  const resolveName = n => ({ 가나다: "20101", 라마바: "20102" })[n] || "";
  const a = parseTeacherSheets([{ name: "학생별", rows: [["학번", "이름", "과목명", "담당교사"], ["20101", "가나다", "독서와 작문", "김"], ["", "라마바", "미적분 I", "이"], ["", "없는사람", "미적분Ⅰ", "박"], ["20101", "가나다", "체육", "최"]] }], { resolveName, subjects });
  assert.deepEqual(a.perStudent, { "독서와 작문": { "20101": "김" }, "미적분Ⅰ": { "20102": "이" } });
  assert.deepEqual(a.unknown, ["체육"]); assert.equal(a.skipped.length, 1);
  const b = parseTeacherSheets([{ name: "Sheet1", rows: [["과목명", "담당과목T"], ["독서와 작문", "김"], ["미적분 I", "이"]] }], { resolveName, subjects });
  assert.deepEqual(b.perSubject, { "독서와 작문": "김", "미적분Ⅰ": "이" });
  const c = parseTeacherSheets([{ name: "가나다 2학기 현황", rows: [["과목명", "담당과목T"], ["독서와 작문", "김"]] }], { resolveName, subjects });
  assert.deepEqual(c.perStudent, { "독서와 작문": { "20101": "김" } });
});

test("programByMethod: 교수부 프로그램을 운영방법 칸으로 나누고 합계는 인정 시수와 같아요", async () => {
  const { programByMethod } = await import("../src/preventAttendance.js");
  const prog = { general: 5, subj: { "미적분Ⅰ": 2 }, items: [{ program: "학습코칭 프로그램", hours: 5, subject: "" }, { program: "상담 프로그램", hours: 2, subject: "미적분Ⅰ" }] };
  assert.deepEqual(programByMethod(prog, "미적분 I", 3), { "학습코칭 프로그램": 1, "상담 프로그램": 2 });
  assert.deepEqual(programByMethod(prog, "영어", 12), { "학습코칭 프로그램": 5 });
  assert.deepEqual(programByMethod({ general: 4, subj: {} }, "영어", 12), { 정서지원: 4 });
  assert.deepEqual(programByMethod(null, "영어", 12), {});
});

test("교수부 공통 프로그램 시수는 추가학습 시수의 60%까지", async () => {
  const { programByMethod, progGenCap } = await import("../src/preventAttendance.js");
  assert.equal(progGenCap(12), 7); assert.equal(progGenCap(9), 5); assert.equal(progGenCap(10), 6);
  assert.deepEqual(programByMethod({ general: 10, subj: {}, items: [{ program: "학습코칭 프로그램", hours: 10, subject: "" }] }, "영어", 12), { "학습코칭 프로그램": 7 });
});

test("출결 표시는 빠진 교시만 묶고 교시 누락·빠진 교시 없음을 구분한다", () => {
  const entry = { kind: "미인정결과", periods: [4, 1, 4] };
  assert.deepEqual(attendanceMark(entry), { tone: "part", mark: "1·4", label: "미인정결과 1·4교시" });
  assert.deepEqual(entry.periods, [4, 1, 4]);
  assert.equal(attendanceMark({ ...entry, periods: [3] }).mark, "3");
  assert.equal(attendanceMark({ ...entry, periods: [1, 2, 3] }).mark, "1~3");
  assert.equal(attendanceMark({ kind: "미인정지각" }).mark, "확인");
  assert.equal(attendanceMark({ kind: "미인정결과", noPeriods: true }).mark, "확인");
  assert.equal(attendanceMark({ kind: "질병조퇴", periods: [], noPeriods: true }).mark, "조퇴");
  assert.equal(attendanceMark({ kind: "출석인정지각" }).mark, "인");
  assert.equal(attendanceMark({ kind: "등교" }).mark, "");
  assert.equal(attendanceMark(null).mark, "");
});
