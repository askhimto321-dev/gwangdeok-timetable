import test from "node:test";
import assert from "node:assert/strict";
import { tieGroupsOf } from "../src/gradeTieReview.js";
import { rankAndGrade, gradeQuotaCumulative } from "../src/gradeQuota.js";

function compute(scores, system = 5) {
  const rows = scores.map((score, sid) => ({ sid: String(sid), score, priority: 0 }));
  const ranked = rankAndGrade(rows, { vectorOf: row => [row.score, row.priority], isEligible: () => true, system });
  const cutoffs = gradeQuotaCumulative(ranked.length, system).map((cumulativeTarget, index) => ({ grade: index + 1, cumulativeTarget }));
  return { rows, cutoffs };
}

test("equal displayed scores after priorities do not imply equal ranks", () => {
  const { rows } = compute([84, 84, 84, 70]);
  rows[0].priority = 1;
  rankAndGrade(rows, { vectorOf: row => [row.score, row.priority], isEligible: () => true, system: 5 });
  const snapshot = structuredClone(rows);
  const [group] = tieGroupsOf([...rows].reverse());
  assert.equal(group.first.rank, 2);
  assert.equal(group.lastRank, 3);
  assert.equal(group.first.midRank, 2.5);
  assert.deepEqual(group.members.map(row => row.sid).sort(), ["1", "2"]);
  assert.equal(group.before, rows[0]);
  assert.equal(group.after, rows[3]);
  assert.deepEqual(rows, snapshot);
});

test("boundary filter uses the full rank interval, even in nine-grade courses", () => {
  for (const system of [5, 9]) {
    const { rows, cutoffs } = compute([100, 100, ...Array.from({ length: 12 }, (_, i) => 91 - i), 76, 76], system);
    const [first, last] = tieGroupsOf(rows, cutoffs);
    assert.equal(first.before, undefined);
    assert.equal(last.after, undefined);
    assert.equal(first.boundaries.length, system === 9 ? 1 : 0);
    assert.equal(last.boundaries.length, system === 9 ? 1 : 0);
  }
});

test("no extra ties from excluded or unranked students", () => {
  const { rows } = compute([90, 70]);
  assert.deepEqual(tieGroupsOf([...rows, { excluded: true, rank: 1, tieCount: 2 }, { rank: null }]), []);
  assert.deepEqual(tieGroupsOf([]), []);
});

test("three-digit ranks and group sizes keep the actual count", () => {
  const { rows, cutoffs } = compute([...Array.from({length: 99}, (_, i) => 100 - i), ...Array(140).fill(1)]);
  const [group] = tieGroupsOf(rows, cutoffs);
  assert.equal(group.first.rank, 100);
  assert.equal(group.first.tieCount, 140);
  assert.equal(group.lastRank, 239);
  assert.equal(group.members.length, 140);
  assert.deepEqual(group.boundaries.map(item => item.grade), [3, 4]);
});
