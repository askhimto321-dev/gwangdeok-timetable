import test from "node:test";
import assert from "node:assert/strict";
import { forecastBins } from "../src/forecastBins.js";

test("예상 점수의 5점 경계와 만점, 현재 득점률을 같은 구간에 각각 한 번만 집계한다", () => {
  const scores = [0, 4.99, 5, 95, 99.99, 100, null, NaN];
  const { bins, max, step } = forecastBins(scores.map(fTotal => ({ fTotal })), scores);
  assert.equal(max, 100);
  assert.equal(step, 5);
  assert.equal(bins.length, 20);
  assert.deepEqual(bins.filter(b => b.current > 0).map(b => [b.lo,b.current]), [[0,2],[5,1],[95,3]]);
  assert.ok(bins.every(b => b.current === b.students.length));
});

test("동점이거나 한 구간에서 등급이 갈려도 이미 산출한 학생별 등급을 보존한다", () => {
  const rows = [{ fTotal: 72.5, grade: 2 }, { fTotal: 72.5, grade: 2 }, { fTotal: 71, grade: 3 }];
  const { bins } = forecastBins(rows);
  assert.deepEqual(bins[14].students, rows);
  assert.equal(bins[14].current, 0);
});

test("100점을 넘는 임시 산출값과 빈 점수에 대응한다", () => {
  const { max, bins } = forecastBins([{ fTotal: 106 }]);
  assert.equal(max, 110);
  assert.equal(bins.at(-1).students.length, 1);
  assert.ok(forecastBins([]).bins.every(b => !b.students.length));
});
