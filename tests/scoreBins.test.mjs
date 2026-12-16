import test from "node:test";
import assert from "node:assert/strict";
import { scoreBins } from "../src/scoreBins.js";

test("0점과 만점, 경계점, 미입력 점수를 구분한다", () => {
  const rows = [0, 9.99, 10, 29, 30, 90, 100, null, "", NaN].map(score => ({ score }));
  assert.deepEqual(scoreBins(rows).map(b => b.count), [2,1,1,1,0,0,0,0,0,2]);
});
test("학기말은 환산 점수로 집계하고 등급 미지정 학생도 전체 인원에 포함한다", () => {
  const rows = [1,1,2,9,null].map(grade => ({ score: 0, grade, convertedScore: 19.5 }));
  const b = scoreBins(rows, 25, true)[7];
  assert.deepEqual(b, { lo:17.5, hi:20, count:5, byGrade:{0:1,1:2,2:1,9:1} });
});
test("0명 또는 만점이 비어 있는 자료에서도 유효한 축을 만든다", () => {
  assert.equal(scoreBins([], 0)[9].hi, 100);
  assert.equal(scoreBins([]).reduce((n,b) => n + b.count,0),0);
});
