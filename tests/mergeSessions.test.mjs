import test from "node:test";
import assert from "node:assert/strict";
import { mergeSessions, sessionCount } from "../src/preventAttendance.js";

test("예방지도 출석부 되살리기: 백업 차시를 지금 차시와 합치고 아무것도 지우지 않아요", () => {
  const backup = { 경제: [{ date: "2026-11-02", hours: 1, attend: { "20101": "o" } }, { date: "2026-11-09", hours: 1, attend: { "20102": "o" } }], 미적분Ⅰ: [{ date: "2026-11-03", hours: 1, attend: { "20103": "o" } }] };
  const current = { 경제: [{ date: "2026-11-09", hours: 1, attend: { "20104": "o" } }, { date: "2026-12-01", hours: 1, attend: { "20101": "o" } }] };
  const m = mergeSessions(current, backup);
  assert.equal(sessionCount(m), 4);
  assert.deepEqual(m.경제.map(s => s.date), ["2026-11-02", "2026-11-09", "2026-12-01"]);
  assert.deepEqual(m.경제[1].attend, { "20102": "o", "20104": "o" });
  assert.equal(m.미적분Ⅰ.length, 1);
  assert.equal(sessionCount(mergeSessions(current, {})), 2);
});
