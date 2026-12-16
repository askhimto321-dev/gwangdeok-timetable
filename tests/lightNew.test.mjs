import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { UI_MODES, DEFAULT_UI_MODE, mapStyleObject } from "../src/uiMode.js";

test("저장한 선택이 없을 때 라이트(NEW)로 연다", () => {
  assert.equal(DEFAULT_UI_MODE, "light-new");
  assert.deepEqual(UI_MODES.map(m => m.key).sort(), ["dark", "light", "light-new"]);
  assert.equal(UI_MODES.find(m => m.key === "light-new").label, "라이트(NEW)");
  const style = { color: "#252525", background: "#fff", borderRadius: 16, border: "1px solid #eee" };
  assert.deepEqual(mapStyleObject({ ...style }, "light-new"), mapStyleObject({ ...style }, "light"));
});

test("모드 선택을 다시 읽고 이전 설정과 잘못된 저장값을 구분한다", async t => {
  let saved;
  let reloads = 0;
  const old = new Map(["window", "localStorage"].map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  t.after(() => {
    for (const [key, desc] of old) {
      if (desc) Object.defineProperty(globalThis, key, desc);
      else delete globalThis[key];
    }
  });
  Object.defineProperty(globalThis, "window", { configurable: true, value: { location: { reload() { reloads++; } } } });
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: {
    getItem: key => key === "kd_ui_mode" ? saved : null,
    setItem(key, value) { assert.equal(key, "kd_ui_mode"); saved = value; },
  } });
  for (const [value, expected] of [["classic", "light"], ["light", "light"], ["dark", "dark"], ["invalid", "light-new"], [null, "light-new"]]) {
    saved = value;
    const ui = await import("../src/uiMode.js?start=" + value);
    assert.equal(ui.getUiMode(), expected);
    if (value === "classic") assert.equal(saved, "light");
  }
  saved = "dark";
  const ui = await import("../src/uiMode.js?select");
  ui.setUiMode("light-new");
  assert.equal(saved, "light-new");
  const next = await import("../src/uiMode.js?restart");
  assert.equal(next.getUiMode(), "light-new");
  next.setUiMode("light-new");
  next.setUiMode("unknown");
  assert.equal(reloads, 1);
});

test("새 테마의 화면 전용 스타일은 기존 모드로 새지 않는다", () => {
  for (const file of ["lightNew", "lightNewTimetable", "lightNewZone", "lnSchoolHome", "lnShared", "lnTeaching", "lnReports", "lnRecords", "lnClasses", "lnAdmissions", "lnNotices", "lnAdmin"]) {
    const sheet = readFileSync(new URL("../src/" + file + ".css", import.meta.url), "utf8");
    assert.match(sheet, /html\[data-kd-theme="light-new"\]/);
    assert.doesNotMatch(sheet, /@media\s+print/);
  }
});
