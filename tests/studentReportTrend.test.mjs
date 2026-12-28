import test from "node:test";
import assert from "node:assert/strict";
import { reportTrendPoints } from "../src/studentReportTrend.js";

test("내신 등급과 모의고사 합은 값이 작아질수록 위쪽에 놓인다", () => {
  const points = reportTrendPoints(["4.01", 3.75, 3.8, 3.8]);
  assert.deepEqual(points.map(p => p.direction), ["", "up", "down", "flat"]);
  assert.deepEqual(points.map(p => p.change), [null, .26, -.05, 0]);
  assert.ok(points[0].y > points[1].y && points[1].y < points[2].y);
  assert.equal(points[2].y, points[3].y);
  assert.deepEqual(points.map(p => p.x), [12.5, 37.5, 62.5, 87.5]);
});

test("중간 미응시와 합계 미산출은 비워 두고 다음 성적과 연결하지 않는다", () => {
  const points = reportTrendPoints([6, null, 4, undefined, "10", 7], 3);
  assert.deepEqual(points.map(p => p.change), [null, null, null, null, null, 3]);
  assert.deepEqual(points.map(p => p.direction), ["", "", "", "", "", "up"]);
  assert.equal(points[1].y, null);
  assert.equal(points[3].y, null);
  assert.deepEqual(reportTrendPoints([null, 0, " ", undefined, NaN, Infinity]), []);
});

test("한 번만 응시한 경우도 위치를 계산하고 작은 차이는 과장하지 않는다", () => {
  const [point] = reportTrendPoints([1.2]);
  assert.equal(point.x, 50);
  assert.equal(point.y, 50);
  assert.equal(point.direction, "");
  const [a, b] = reportTrendPoints([2.3, 2.31]);
  assert.ok(b.y > a.y && b.y - a.y < 1);
  assert.deepEqual(reportTrendPoints([5,5,5]).map(p => p.y), [50,50,50]);
});

test("최대 6학기와 모의고사 16회에서 양 끝 점이 도표 안에 남는다", () => {
  for (const n of [6,16]) {
    const points = reportTrendPoints(Array.from({length:n}, (_, i) => i % 2 ? 2 : 36), 3);
    assert.ok(points.every(p => p.x > 0 && p.x < 100 && p.y > 0 && p.y < 100));
  }
});
