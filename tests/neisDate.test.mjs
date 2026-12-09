import test from "node:test";
import assert from "node:assert/strict";

test("나이스 날짜 모양: 8/14(금) · 2026-09-04 · 1월은 다음 해", async () => {
  const { neisDate } = await import("../src/neisDate.js");
  assert.equal(neisDate("8/14(금)", 2026), "2026.08.14.");
  assert.equal(neisDate("2026-09-04", 2026), "2026.09.04.");
  assert.equal(neisDate("1/6(수)", 2026), "2027.01.06.");
  assert.equal(neisDate("", 2026), "");
  const { neisWeekday } = await import("../src/neisDate.js");
  assert.equal(neisWeekday("2026.08.21."), "금");
});
