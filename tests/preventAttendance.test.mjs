import test from "node:test";
import assert from "node:assert/strict";
import { parseSubjectStatusSheets, parseAttendanceRows, parseProgramRows, schoolDays, offDaysFrom, subjectStatus, sameSubject, sessionHours, programHours, absenceEffect, spreadDays, periodsOf, evenPick, parseTeacherSheets } from "../src/preventAttendance.js";

test("과목별 이수 현황: 시트 이름의 학년·반·번호, 학점당 시수", () => {
  const rows = [["과목명", "총 수업시수\n(학점당시수)", "현재 수업시수", "출석시수", "결과시수"], ["국어", "65(64)", 54, 37, 17], ["체육", "16(16)", 12, 8, 4]];
  const { students } = parseSubjectStatusSheets([{ name: "2학년 04반 7번_학생", rows }]);
  assert.deepEqual(Object.keys(students), ["20407"]);
  assert.equal(students["20407"].subjects[0].credit, 64);
  // 이름만 있는 시트는 이름으로 학번을 찾음
  const byName = parseSubjectStatusSheets([{ name: "가나다 2학기 현황", rows: [["과목명", "담당과목T", "총 수업시수", "현재 수업시수", "출석시수", "결과시수"], ["국어", "T", 65, 54, 37, 17]] }], { resolveName: n => (n === "가나다" ? "20101" : "") });
  assert.equal(byName.students["20101"].subjects[0].teacher, "T");
});

test("이수 기준: 학점당 시수의 2/3 올림, 안전 카운트 = 출석 + 남은 수업 − 필요", () => {
  const row = { subject: "국어", total: 65, credit: 64, cur: 54, att: 37, res: 17 };
  const days = schoolDays("2026-12-02", "2026-12-31", offDaysFrom({ events: [{ date: "2026-12-25", label: "성탄절" }] }));
  const r = subjectStatus({ row, days, today: "2026-12-01" });
  assert.equal(r.need, 43); assert.equal(r.future, 11); assert.equal(r.safe, 5); assert.equal(r.status, "possible");
  // 시간표: 화·목 1교시. 12/3(목) 결석, 12/8(화) 1교시 지각 → 2시간 결과
  const weekly = { 화: ["국어"], 목: ["국어"] };
  const r2 = subjectStatus({ row, days, today: "2026-12-08", weekly, absences: { "2026-12-03": { kind: "미인정결석" }, "2026-12-08": { kind: "미인정지각", periods: [1] } } });
  assert.equal(r2.res, 17 + 2); assert.equal(r2.att, 37); assert.equal(r2.done, 2);
  // 출석인정은 출석
  assert.equal(absenceEffect({ kind: "출석인정결석" }).whole, false);
  // 앞으로의 날에 미리 적은 출석정지는 남은 수업에서 빠져요(12/10 목 1시간)
  const r3 = subjectStatus({ row, days, today: "2026-12-08", weekly, absences: { "2026-12-10": { kind: "출석정지" } } });
  const r4 = subjectStatus({ row, days, today: "2026-12-08", weekly });
  // 날짜별 시간표 변경: 12/3(목)에 국어가 다른 과목으로 바뀌었으면 그날 결석해도 국어 결과는 없어요
  const sw = subjectStatus({ row, days, today: "2026-12-08", weekly, dayTT: { "2026-12-03": ["체육"] }, absences: { "2026-12-03": { kind: "미인정결석" }, "2026-12-08": { kind: "미인정지각", periods: [1] } } });
  assert.equal(sw.res, 17 + 1);
  assert.deepEqual(periodsOf(weekly, "국어", "2026-12-04", { "2026-12-04": ["수학", "국어"] }), [2]);
  assert.equal(r3.planned, 1); assert.equal(r4.future - r3.future, 1); assert.equal(absenceEffect({ kind: "출석정지" }).whole, true);
  // 남은 수업이 모자라면 미도달 확정
  const bad = subjectStatus({ row: { ...row, att: 30 }, days, today: "2026-12-01" });
  assert.equal(bad.status, "fail"); assert.equal(bad.short, 2);
  // 인정 시수(프로그램·추가학습)를 더하면 다시 가능
  assert.equal(subjectStatus({ row: { ...row, att: 30 }, days, today: "2026-12-01", extra: 3 }).status, "possible");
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

test("programSessions: 교수부 프로그램 날짜를 출석부 차시로, 학생 시수만큼 이른 날짜부터", async () => {
  const { programSessions } = await import("../src/preventAttendance.js");
  const programs = { a: { items: [{ program: "학습코칭 프로그램", hours: 2, subject: "" }] }, b: { items: [{ program: "학습코칭 프로그램", hours: 3, subject: "" }] }, c: { items: [] } };
  const out = programSessions({ "학습코칭 프로그램": [{ date: "2026-10-05", hours: 1 }, { date: "2026-09-01", hours: 1 }, { date: "2026-11-02", hours: 1 }] }, programs, "영어", ["a", "b", "c"]);
  assert.deepEqual(out.map(s => s.date), ["2026-09-01", "2026-10-05", "2026-11-02"]);
  assert.equal(out[0].method, "학습코칭 프로그램");
  assert.deepEqual(out.map(s => s.attend), [{ a: 1, b: 1 }, { a: 1, b: 1 }, { b: 1 }]);
  assert.deepEqual(programSessions({ X: [{ date: "2026-09-01" }] }, programs, "영어", ["a"]), []);
});

test("교수부 공통 프로그램 시수는 추가학습 시수의 60%까지", async () => {
  const { programByMethod, progGenCap } = await import("../src/preventAttendance.js");
  assert.equal(progGenCap(12), 7); assert.equal(progGenCap(9), 5); assert.equal(progGenCap(10), 6);
  assert.deepEqual(programByMethod({ general: 10, subj: {}, items: [{ program: "학습코칭 프로그램", hours: 10, subject: "" }] }, "영어", 12), { "학습코칭 프로그램": 7 });
});
