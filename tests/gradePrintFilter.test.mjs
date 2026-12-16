import test from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";

// JSX 모듈과 서버 렌더러에 같은 React 인스턴스를 사용한다.
const compiled = await build({
  stdin: {
    contents: `
      import React from "react";
      import { renderToStaticMarkup } from "react-dom/server";
      import { GradePrintDialog, buildGradePrintHtml } from "./src/gradePrint.jsx";
      export { buildGradePrintHtml };
      export function dialog(filtered) {
        return renderToStaticMarkup(React.createElement(GradePrintDialog, {open:true, combined:true, total:2, filtered}));
      }`,
    resolveDir: process.cwd(),
  },
  bundle:true, platform:"browser", write:false, format:"esm",
  define:{ "process.env.NODE_ENV": '"production"' },
});
const source = Buffer.from(compiled.outputFiles[0].contents).toString("base64");
const { dialog, buildGradePrintHtml } = await import("data:text/javascript;base64," + source);
const allRows = [{ sid:"A01", name:"예시하나" }, {sid:"A02", name:"예시둘"}];
const report = (rows, studentScope) => buildGradePrintHtml({
  items:{summary:true, students:true}, subject:"예시 과목", viewTitle:"학기말 결과",
  rows, allRows, studentScope, scoreOf:()=>60,
});

test("조회 대상이 0명이거나 제외 학생뿐이면 전체 선택이 남아 있어도 명단을 생성하지 않음", () => {
  for (const rows of [[], [{ ...allRows[0], excluded:true }]]) {
    for (const scope of [undefined, "all", "filtered"]) {
      const html = report(rows, scope);
      assert.match(html,/요약 지표/);
      assert.doesNotMatch(html,/<table class="students"|예시하나|예시둘/);
    }
  }
});

test("일부 조회는 조회 학생이 기본이고 전체는 명시적으로 선택할 때만 출력", () => {
  const current = report(allRows.slice(0,1));
  assert.match(current,/예시하나/);
  assert.doesNotMatch(current,/예시둘/);
  assert.match(report(allRows.slice(0,1),"all"),/예시둘/);
  assert.match(report(allRows,"all"),/학생 표 · 2명/);
});

test("직전 전체 학생 표 선택을 복원해도 0명은 체크 해제 및 차단하고 일부 조회는 필터 범위를 먼저 선택", t => {
  const previous = Object.getOwnPropertyDescriptor(globalThis,"localStorage");
  Object.defineProperty(globalThis,"localStorage",{configurable:true, value:{getItem:()=>JSON.stringify({items:{students:true},scope:"all"})}});
  t.after(()=>previous ? Object.defineProperty(globalThis,"localStorage",previous) : delete globalThis.localStorage);
  const empty = dialog(0);
  assert.match(empty,/disabled=""[^>]*\/><span>학생 표 · 조회 0명/);
  assert.doesNotMatch(empty,/checked=""/);
  assert.match(empty,/class="kpd-go" disabled=""/);
  assert.match(dialog(1),/aria-checked="true"[^>]*>걸러 본 1명/);
});
