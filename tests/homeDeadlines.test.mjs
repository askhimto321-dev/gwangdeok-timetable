import test from "node:test";
import assert from "node:assert/strict";
import { homeDeadlines } from "../src/homeDeadlines.js";
import { examPeriodFromCalendar } from "../src/examPeriod.js";

const day = n => new Date(2026, 11, n);
const event = (label, n) => ({ label, start: +day(n), end: +day(n), days: n - 16 });
const calendar = () => {};
const openCalc = () => {};
const openRecords = () => {};

test("일반 일정 다섯 건 뒤의 성적 확인 기한도 표시하고 중복을 없앤다", () => {
  const now = day(16);
  const exam = examPeriodFromCalendar({ events: [{ label: "정기시험", date: "2026-12-15" }] }, now);
  const events = ["연수", "축제", "상담", "협의", "회의"].map((label,i) => event(label, 17 + i));
  events.push(event("성적 산출·확인", 23));
  const result = homeDeadlines({ events, now, exam, openCalc, calendar });
  assert.deepEqual(result.map(row => row.title), ["성적 산출 · 확인", "연수", "축제", "상담"]);
  assert.equal(result[0].days, 7);
  assert.equal(result[0].open, openCalc);
  assert.equal(result[1].open, calendar);
  assert.equal(homeDeadlines({ events: events.slice(-1), now, exam, openCalc, calendar }).length, 1);
});

test("일차별 시험과 제출 마감을 한 번씩 표시하고 다른 일정은 보존한다", () => {
  const now = day(10);
  const entries = [1, 2].map(i => ({ label: "정기시험 " + i + "일차", date: "2026-12-" + (9+i) }));
  const exam = examPeriodFromCalendar({ events: entries }, now);
  const events = [...entries.map((e,i) => event(e.label, 10+i)), event("연수",11), event("연수",11), event("생기부 제출 마감",14)];
  const result = homeDeadlines({ events, now, exam, openRecords, calendar });
  assert.deepEqual(result.map(row => row.title), ["정기시험","생기부 제출 마감","연수"]);
  assert.equal(result[0].end, +day(11));
  assert.equal(result[0].open, calendar);
  assert.equal(result[1].open, openRecords);
  assert.deepEqual(homeDeadlines({ events: [], now, calendar }), []);
});
