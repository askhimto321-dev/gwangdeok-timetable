import test from "node:test";
import assert from "node:assert/strict";
import { cumulativeScores } from "../src/scoreBins.js";

test("기준점과 같은 점수는 모두 포함하고, 0점과 만점을 빠뜨리지 않는다", () => {
  const rows = [0,62.02,62.02,91,100,100,undefined,"",null,NaN].map(score=>({score}));
  const curve = cumulativeScores(rows,100,false);
  assert.equal(curve.total, 6);
  assert.deepEqual([0,0.1,62.02,62.03,100].map(curve.atLeast), [6,5,5,3,2]);
  assert.equal((curve.path.match(/ V/g)||[]).length, 3);
  assert.ok(curve.path.endsWith(" H100"));
});
test("등급 선택과 25점 만점 환산, 미지정 등급과 빈 집단을 구분한다", () => {
  const rows = [1,1,2,3,null].map((grade,i)=>({grade,score:0,convertedScore:25-i*0.25}));
  const subset = cumulativeScores(rows,25,true,"1");
  assert.equal(subset.total,2);
  assert.equal(subset.atLeast(24.75),2);
  assert.equal(subset.atLeast(24.76),1);
  assert.equal(cumulativeScores(rows,25,true).atLeast(24),5);
  const empty = cumulativeScores(rows,25,true,"9");
  assert.equal(empty.atLeast(0),0);
  assert.equal(empty.path,"");
});
