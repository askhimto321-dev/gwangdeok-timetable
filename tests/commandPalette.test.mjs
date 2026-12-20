import test from "node:test";
import assert from "node:assert/strict";
import { composing, moveSelection, searchKey } from "../src/commandPalette.js";

test("통합 찾기에서 메뉴 대소문자와 띄어쓰기, 한글 조합 차이를 무시한다", () => {
  assert.ok(searchKey("NAVI 분석").includes(searchKey(" navi ")));
  assert.equal(searchKey("봉사 활동".normalize("NFD")), searchKey("봉사활동"));
  assert.equal(searchKey("2-5"), "2-5");
});

test("한글을 조합하는 동안의 Enter와 일반 Enter를 구별한다", () => {
  assert.equal(composing({ nativeEvent: { key: "Enter", isComposing: true } }), true);
  assert.equal(composing({ nativeEvent: { key: "Enter", isComposing: false, keyCode: 229 } }), true);
  assert.equal(composing({ key: "Enter", keyCode: 13 }), false);
});

test("방향키로 고른 결과가 보이고 양 끝과 빈 목록에서 범위를 벗어나지 않는다", () => {
  const seen = [];
  const rows = Array.from({ length: 14 }, (_, index) => ({
    scrollIntoView: options => seen.push([index, options.block]),
  }));
  const list = { querySelectorAll: () => rows };
  assert.equal(moveSelection(list, 12, 1), 13);
  assert.equal(moveSelection(list, 13, 1), 13);
  assert.equal(moveSelection(list, 0, -1), 0);
  assert.equal(moveSelection({ querySelectorAll: () => [] }, 0, 1), 0);
  assert.deepEqual(seen, [[13, "nearest"], [13, "nearest"], [0, "nearest"]]);
});
