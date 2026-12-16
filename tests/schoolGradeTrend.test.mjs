import test from "node:test";
import assert from "node:assert/strict";
import { schoolGradeTrend } from "../src/schoolGradeTrend.js";
const keys = ["1-1","1-2","2-1","2-2","3-1","3-2"];
function plot(values, selected = values.length - 1, scale = 5) {
  return schoolGradeTrend(values.map((value,i)=>({value,key:keys[i]})).filter(t=>t.value!==undefined), keys, keys[selected], scale);
}
test("등급 숫자가 작아지면 선이 올라가고 선택한 두 학기 차이를 표시한다", () => {
  const p = plot([1.72,1.32,1.17]);
  assert.equal(p.change,.15);
  assert.equal(p.prev.key,"1-2");
  assert.ok(p.columns[0].y > p.columns[1].y && p.columns[1].y > p.columns[2].y);
  assert.equal(plot([1.72,1.32,1.17],1).change,.40);
  assert.equal(plot([1.27,1.56]).change,-.29);
  assert.equal(plot([1.32,1.32]).change,0);
});
test("누락과 미산출은 연결하지 않으며 등록한 학기만 선택 가능하다", () => {
  const p=plot([3,undefined,2,null,1.6,1.4],4);
  assert.equal(p.change,null);
  assert.deepEqual(p.segments.map(s=>s.length),[1,1,2]);
  assert.equal(p.columns[1].available,false);
  assert.equal(p.columns[3].available,true);
  assert.equal(plot([null,0,NaN,6]).segments.length,0);
});
test("한 학기 또는 5·9등급 양 끝값에서도 축 범위를 벗어나지 않는다", () => {
  for (const scale of [5,9]) for (const values of [[1],[scale],[1,scale],[scale,scale]]) {
    const p=plot(values,0,scale);
    assert.equal(p.change,null);
    assert.ok(+p.ticks[0]>=1 && +p.ticks.at(-1)<=scale);
    assert.ok(p.columns.every(c=>c.y>=0 && c.y<=100));
    if (values.length===1) assert.equal(p.columns[0].x,50);
  }
});
