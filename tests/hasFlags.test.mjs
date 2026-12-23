import test from "node:test";
import assert from "node:assert/strict";
import { namesIn, replaceHas, splitList, weight } from "../src/hasFlags.js";

const run = (selector, parent) => {
  const asked = [];
  const out = replaceHas(selector, (anchor, inside) => { asked.push([anchor, inside]); return "f"; }, parent);
  return { out, asked };
};
const same = (a, b) => assert.deepEqual(weight(a), weight(b), `${a} → ${b}`);

test(":has()를 표시 속성으로 바꿔도 규칙의 우선순위가 그대로다", () => {
  for (const selector of [
    ".kdn-app:has(.kdr-rail) .x", "body:has(.a, #b div) p", ".ln:not(:has(.a:not(.b) + .c)) td", "div:has(> table) > div:first-child",
    ".y:has(> div:nth-child(6):last-child)", "html[data-kd-theme=\"light-new\"]:has(dialog.ln-sheet[open])", ":has(> h3 > small)", ":is(.a, b:has(i)) :where(.c:has(.d)) u",
  ]) {
    const { out } = run(selector);
    assert.ok(!out.includes(":has("), out);
    same(selector, out);
  }
});

test("조건 앞의 이름만 남기고, 중첩 규칙은 바깥 이름으로 찾는다", () => {
  assert.deepEqual(run(".kdn-app[data-kd-sec]:has(.kw-rail)").asked, [[".kdn-app", ".kw-rail"]]);
  assert.deepEqual(run(".row:not(:has(.none))").asked, [[".row", ".none"]]);
  assert.deepEqual(run("&.is-w:has(tr)", ".k tr.z:hover, .q").asked, [[":is(tr.z,.q).is-w", "tr"]]);
  assert.deepEqual(run(":has(.mk)").asked, [["*", ".mk"]]);
});

test("마우스·포커스·체크 조건은 브라우저의 :has()를 그대로 쓴다", () => {
  for (const selector of ["tr:has(button:hover) > *", "label:has(input:checked)", ".a:has(:focus-visible)", "td:not(:has(input:invalid))"]) assert.equal(run(selector).out, selector);
  assert.ok(!run("label:has(:disabled)").out.includes(":has("));
});

test("바뀐 요소와 맞춰 볼 이름을 조건에서 모은다", () => {
  assert.deepEqual([...namesIn("> button.go[aria-expanded=\"true\"] + #x, section > svg")].sort(), ["#x", ".go", "[aria-expanded", "button", "section", "svg"]);
  assert.ok(namesIn("input:disabled").has("[disabled"));
  assert.deepEqual(splitList(".a:not(.b, .c), [x=\"1,2\"] d"), [".a:not(.b, .c)", "[x=\"1,2\"] d"]);
});
