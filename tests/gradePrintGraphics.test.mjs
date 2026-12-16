import test from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { fileURLToPath } from "node:url";

// 화면과 같은 데이터를 받는 인쇄 모듈을 브라우저 없이 실행한다.
const result = await build({
  entryPoints: [fileURLToPath(new URL("../src/gradePrint.jsx", import.meta.url))],
  bundle: true, write: false, platform: "browser", format: "esm",
  define: { "process.env.NODE_ENV": '"production"' },
});
const src = Buffer.from(result.outputFiles[0].contents).toString("base64");
const { buildGradePrintHtml, buildForecastPrintHtml } = await import("data:text/javascript;base64," + src);

function scores(values, maxScore = 100) {
  const rows = values.map((score, i) => ({ score, grade: 1, classNumber: i + 1 }));
  return buildGradePrintHtml({
    viewTitle: "정기시험", rows, allRows: rows, scoreOf: r => r.score, maxScore, cutoffs: [{grade: 1}],
    items: { histogram: true, classes: true },
  });
}

test("인쇄 분포는 0점과 만점을 각각 첫 구간과 끝 구간에 넣고 경계값을 두 번 세지 않는다", () => {
  const html = scores([0, 9.99, 10, 90, 100, null]);
  assert.match(html, /0점 이상 10점 미만 2명, 10점 이상 20점 미만 1명/);
  assert.match(html, /90점 이상 100점 이하 2명/);
  const report = scores([0, 1.95, 19.5], 19.5);
  assert.match(report, /0점 이상 1.95점 미만 1명, 1.95점 이상 3.9점 미만 1명/);
  assert.match(report, /17.55점 이상 19.5점 이하 1명/);
});

test("한 명인 반의 평균 차이는 0이고 점수가 없으면 빈 분포를 안내한다", () => {
  for (const score of [0, 50, 100]) {
    const html = scores([score]);
    assert.match(html, /<span>0\.0<\/span>/);
    assert.doesNotMatch(html, /NaN|Infinity|undefined|[+−]0\.0/);
  }
  assert.match(scores([]), /산출 점수가 없습니다/);
  assert.doesNotMatch(scores([]), /<svg/);
});

test("반 평균은 반 인원을 반영한 전체 평균과 비교해 차이의 부호와 점수를 출력한다", () => {
  const rows = [{classNumber:1, score:90}, {classNumber:1, score:75}, {classNumber:2, score:60}];
  const report = buildGradePrintHtml({
    rows, allRows: rows, scoreOf:r=>r.score, cutoffs:[], combined:true, items:{classes:true},
  });
  assert.match(report, /전체 평균 75\.00점 기준/);
  assert.match(report, /<span>\+7\.50<\/span>/);
  assert.match(report, /<span>−15\.00<\/span>/);
});

test("예상 결과는 5·9등급 모두 5점 간격으로 인원을 표시하고 동점·빈 등급 컷을 표에 담는다", () => {
  for (const levels of [5, 9]) {
    const rows = [0, 5, 100, 100].map(fTotal => ({fTotal}));
    const cutoffs = Array.from({length:levels}, (_, i) => ({
      grade:i+1, count:i===0 ? 2 : i===levels-1 ? 2 : 0, min:i===0 ? 100 : i===levels-1 ? 0 : null,
    }));
    const html = buildForecastPrintHtml({ rows, cutoffs, assumptions:[], achievement:[], weight:100, filled:0 });
    assert.match(html, /0점 이상 5점 미만 1명, 5점 이상 10점 미만 1명/);
    assert.match(html, /95점 이상 100점 이하 2명/);
    assert.equal(html.match(/<th>\d등급<\/th>/g).length, levels);
    assert.match(html, /<b>100\.00<\/b>/);
    assert.match(html, /<b>0\.00<\/b>/);
    assert.doesNotMatch(html, /NaN|Infinity|undefined/);
  }
});
