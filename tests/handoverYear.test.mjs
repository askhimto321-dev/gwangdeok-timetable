import { test } from "node:test";
import assert from "node:assert/strict";
import { doneNow, doneBefore, toggleDonePatch, stepDate, groupSteps, parseSheetRows, matchWho, linkKind, normalizeTask, schoolYearOf } from "../src/handover.js";

test("끝냄은 학년도마다: 작년 끝냄은 올해 진행에 안 들어가요", () => {
  const sy = schoolYearOf(new Date("2026-12-09T00:00:00"));
  assert.equal(sy, 2026); assert.equal(schoolYearOf(new Date("2027-02-10T00:00:00")), 2026); assert.equal(schoolYearOf(new Date("2027-03-02T00:00:00")), 2027);
  assert.equal(doneNow({ done: true, doneYear: 2026 }, 2026), true);
  assert.equal(doneNow({ done: true, doneYear: 2025 }, 2026), false);
  assert.equal(doneBefore({ done: true, doneYear: 2025 }, 2026), true);
  assert.deepEqual(toggleDonePatch({ done: true, doneYear: 2025 }, 2026), { done: true, doneYear: 2026 });
  assert.deepEqual(toggleDonePatch({ done: true, doneYear: 2026 }, 2026), { done: false, doneYear: 0 });
  const t = normalizeTask({ updatedAt: "2025-11-01T00:00:00", steps: [{ id: "a", done: true }] });
  assert.equal(t.steps[0].doneYear, 2025);
});

test("단계 → 내 일정 날짜 · 같은 달은 날짜 순", () => {
  const now = new Date("2026-12-09T00:00:00");
  assert.equal(stepDate({ month: 12, when: "20일" }, now), "2026-12-20");
  assert.equal(stepDate({ month: 12, when: "1일" }, now), "2027-12-01");
  assert.equal(stepDate({ month: 3 }, now), "2027-03-01");
  assert.equal(stepDate({ month: 0 }, now), "");
  assert.deepEqual(groupSteps([{ month: 5, when: "20일", title: "b" }, { month: 5, when: "3일", title: "a" }, { month: 5, title: "c" }])[0].steps.map(s => s.title), ["a", "b", "c"]);
});

test("시트 붙여넣기 담당 열 · 링크 이름", () => {
  const rows = parseSheetRows("월\t담당\t업무\n5월\t1번\t연수\n6월\t모두\t보고");
  assert.equal(rows[0].whoText, "1번"); assert.equal(rows[0].title, "연수");
  const people = [{ id: "d1", short: "1", label: "1번 교사A" }, { id: "d2", short: "2", label: "2번 교사B" }];
  assert.equal(matchWho("1번", people), "d1"); assert.equal(matchWho("교사B", people), "d2"); assert.equal(matchWho("모두", people), "all"); assert.equal(matchWho("", people), "");
  assert.equal(linkKind("https://www.neis.go.kr/abc?x=1").label, "neis.go.kr");
});
