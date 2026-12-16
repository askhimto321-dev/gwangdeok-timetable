import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { campusScenes, firstCampusScene, nextCampusScene } from "../src/campusScenes.js";

test("홈 첫 사진은 아침 운동장, 낮 옥상, 노을, 야간 교실로 바뀐다", () => {
  assert.deepEqual([0,4,5,10,11,15,16,18,19,23].map(firstCampusScene), [3,3,0,0,1,1,2,2,3,3]);
  assert.equal(new Set(campusScenes.map(scene=>scene.src)).size, 4);
  for (const scene of campusScenes) {
    const data = readFileSync(new URL("../public" + scene.src, import.meta.url));
    assert.equal(data.toString("ascii", 8, 12), "WEBP");
  }
});

test("홈 사진은 앞뒤로 순환하고, 읽을 수 없는 파일은 건너뛴다", () => {
  assert.equal(nextCampusScene(0,-1,[]),3);
  assert.equal(nextCampusScene(3,1,[]),0);
  assert.equal(nextCampusScene(2,1,[3,0]),1);
  assert.equal(nextCampusScene(0,-1,[1,2,3]),0);
  assert.equal(nextCampusScene(2,1,[0,1,2,3]),2);
});
