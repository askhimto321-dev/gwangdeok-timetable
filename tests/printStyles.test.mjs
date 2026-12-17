import { test } from "node:test";
import assert from "node:assert/strict";
import { mapCssText, mapElementProps } from "../src/uiMode.js";
import { isPrintOnly } from "../src/printStyles.js";

test("인쇄 규칙 안의 글꼴, 색과 중첩된 용지 여백 상자를 보존한다", () => {
  const paper = '@media print and (orientation:landscape){@page { @top-left {content:"}"} } /* } */ th{background:white;color:#243322;font-size:10px}}';
  const screen = "b{background:#ffffff}";
  const css = screen + paper + screen + "@page score{color:#132423}";
  const mapped = mapCssText(screen, "dark");
  assert.notEqual(screen, mapped);
  assert.equal(mapCssText(css, "dark"), mapped + paper + mapped + "@page score{color:#132423}");
  const style = {media:"print",children:screen};
  assert.equal(mapElementProps("style",style,"dark"),style);
});

test("화면에도 쓰는 미디어 쿼리는 화면 테마를 유지한다", () => {
  for (const query of ["print,screen","not print","screen","(width:300px)"]) assert.equal(isPrintOnly(query),false);
  assert.equal(isPrintOnly("only print, print and (color)"),true);
  const css = '@media not print{span{background:#ffffff}}';
  assert.notEqual(mapCssText(css,"dark"),css);
});
