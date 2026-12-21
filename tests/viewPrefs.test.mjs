import test from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_VIEW_PREFS, normalizeViewPrefs } from "../src/viewPrefs.js";

test("글꼴 설정이 없거나 알 수 없는 값이면 가변 기본 글꼴로 표시", () => {
  assert.equal(DEFAULT_VIEW_PREFS.face, "pretendard");
  for (const value of [null, undefined, {}, { face: "unknown" }]) {
    assert.deepEqual(normalizeViewPrefs(value), DEFAULT_VIEW_PREFS);
  }
});

test("사용자가 이미 선택한 둥근 글꼴, 확대, 고대비, 행 간격을 유지", () => {
  const saved = { face: "round", font: "xlarge", density: "compact", contrast: true, hero: "band" };
  assert.deepEqual(normalizeViewPrefs(saved), saved);
});
