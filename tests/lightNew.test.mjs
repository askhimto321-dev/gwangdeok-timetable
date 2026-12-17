import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { UI_MODES, DEFAULT_UI_MODE, mapStyleObject } from "../src/uiMode.js";

test("저장한 선택이 없을 때 라이트(NEW)로 연다", () => {
  assert.equal(DEFAULT_UI_MODE, "light-new");
  assert.deepEqual(UI_MODES.map(m => m.key).sort(), ["dark", "light-new"]);
  assert.equal(UI_MODES.find(m => m.key === "light-new").label, "라이트(NEW)");
  const style = { color: "#252525", background: "#fff", borderRadius: 16, border: "1px solid #eee" };
  assert.deepEqual(mapStyleObject({ ...style }, "light-new"), mapStyleObject({ ...style }, "light"));
});

function mockBrowser(t, storage) {
  let reloads = 0;
  const old = new Map(["window", "localStorage"].map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  t.after(() => {
    for (const [key, desc] of old) {
      if (desc) Object.defineProperty(globalThis, key, desc);
      else delete globalThis[key];
    }
  });
  Object.defineProperty(globalThis, "window", { configurable: true, value: { location: { reload() { reloads++; } } } });
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: storage });
  return () => reloads;
}

test("기존·신규 브라우저 모두 처음 한 번만 라이트(NEW)로 전환하고 이후 직접 선택을 기억한다", async t => {
  const saved = new Map();
  let writes = 0;
  const reloads = mockBrowser(t, {
    getItem: key => saved.get(key) ?? null,
    setItem(key, value) { writes++; saved.set(key, value); },
  });
  let changes = 0;
  for (const value of ["classic", "light", "dark", "light-new", "invalid", null]) {
    saved.clear();
    if (value) saved.set("kd_ui_mode", value);
    let ui = await import("../src/uiMode.js?first=" + value);
    assert.equal(ui.getUiMode(), "light-new");
    assert.equal(saved.get("kd_ui_mode"), "light-new");
    assert.equal(reloads(), changes);
    for (const next of ["dark", "light-new"]) {
      ui.setUiMode(next);
      assert.equal(reloads(), ++changes);
      assert.equal(saved.get("kd_ui_mode"), next);
      const before = writes;
      ui = await import("../src/uiMode.js?revisit=" + changes);
      assert.equal(ui.getUiMode(), next);
      ui.setUiMode(next);
      ui.setUiMode("unknown");
      ui.setUiMode("light");
      assert.equal(writes, before);
      assert.equal(reloads(), changes);
    }
  }
  saved.set("kd_ui_mode", "invalid");
  assert.equal((await import("../src/uiMode.js?invalid")).getUiMode(), "light-new");
});

test("기본값 전환 후 구 라이트를 다시 선택한 기기도 통합하고 다크 선택은 보존한다", async t => {
  const saved = new Map([["kd_ui_mode_default_v2", "light-new"], ["kd_ui_mode", "light"]]);
  const reloads = mockBrowser(t, {
    getItem: key => saved.get(key) ?? null,
    setItem: (key, value) => saved.set(key, value),
  });
  const ui = await import("../src/uiMode.js?retired");
  assert.equal(ui.getUiMode(), "light-new");
  assert.equal(saved.get("kd_ui_mode"), "light-new");
  ui.setUiMode("light");
  assert.equal(reloads(), 0);
  ui.setUiMode("dark");
  const dark = await import("../src/uiMode.js?dark-revisit");
  assert.equal(dark.getUiMode(), "dark");
  dark.setUiMode("light");
  assert.equal(saved.get("kd_ui_mode"), "dark");
  assert.equal(reloads(), 1);
});

test("저장소가 막혀도 기본 화면을 열고 저장이 실패하면 새로고침하지 않는다", async t => {
  const saved = new Map([["kd_ui_mode", "dark"]]);
  let blocked = "write";
  const reloads = mockBrowser(t, {
    getItem(key) {
      if (blocked === "read") throw new Error("read blocked");
      return saved.get(key) ?? null;
    },
    setItem(key, value) {
      if (blocked === "write") throw new Error("quota");
      saved.set(key, value);
    },
  });
  const locked = await import("../src/uiMode.js?quota");
  assert.equal(locked.getUiMode(), "light-new");
  locked.setUiMode("dark");
  assert.equal(reloads(), 0);
  assert.equal(saved.size, 1);
  blocked = "read";
  assert.equal((await import("../src/uiMode.js?blocked")).getUiMode(), "light-new");
  blocked = null;
  assert.equal((await import("../src/uiMode.js?retry")).getUiMode(), "light-new");
  assert.equal(saved.get("kd_ui_mode"), "light-new");
});

test("새 테마의 화면 전용 스타일은 기존 모드로 새지 않는다", () => {
  for (const file of ["lightNew", "lightNewTimetable", "lightNewZone", "lnSchoolHome", "lnShared", "lnTeaching", "lnReports", "lnRecords", "lnClasses", "lnAdmissions", "lnNotices", "lnAdmin"]) {
    const sheet = readFileSync(new URL("../src/" + file + ".css", import.meta.url), "utf8");
    assert.match(sheet, /html\[data-kd-theme="light-new"\]/);
    assert.doesNotMatch(sheet, /@media\s+print/);
  }
});
