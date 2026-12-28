import test from "node:test";
import assert from "node:assert/strict";
import { runInNewContext } from "node:vm";
import { build } from "esbuild";

// 실제 인쇄 함수가 작성한 iframe 문서를 검사한다. 프린터와 브라우저는 호출하지 않는다.
const compiled = await build({
  entryPoints:["src/gradeCompareVisuals.jsx"], bundle:true, external:["react"], format:"cjs", write:false,
});
const code = compiled.outputFiles[0].text;
function print(options, trend) {
  const frame = { style: {} };
  const module = { exports: {} };
  runInNewContext(code, {
    module, require: () => ({}), window: { setTimeout() {} },
    document: { createElement: () => frame, body: { appendChild() {} } },
  });
  const rows = ["A", "B"].map((sid, i) => ({
    sid, name: "학생" + sid, overall: { primary: 1.1 + i }, coreAll: { primary: 2.7 - i },
    trend: trend || [{ key: "1-1", value: 1.21 + i }],
    trendsBy: { coreAll: [{ key: "1-1", value: 2.55 - i }] },
  }));
  module.exports.printGradeComparison(rows, new Map([["A", 2], ["B", 1]]), 2, "", options);
  return frame.srcdoc;
}

test("주요 교과 비교표는 선택 순위와 학기별 추이를 사용하고 전과목 누적값을 보존한다", () => {
  const html = print({ metric: "coreAll", group: "주요 교과" });
  assert.ok(html.indexOf("학생B") < html.indexOf("학생A"));
  assert.match(html, /학기별 주요 교과 평균/);
  assert.match(html, /학생B.*?2\.10.*?1\.70.*?1\.55/);
  assert.doesNotMatch(html, />2\.21</);
});

test("반 성적은 선택한 정렬을 유지하고 기본 인쇄는 전과목 추이를 사용한다", () => {
  const html = print({ keepOrder: true });
  assert.ok(html.indexOf("학생A") < html.indexOf("학생B"));
  assert.match(html, /학기별 전과목 평균/);
  assert.match(html, />2\.21</);
  assert.doesNotMatch(html, />1\.55</);
});

test("학생 비교 인쇄는 결측 학기를 건너 선을 잇지 않고 해당 학기의 축 눈금을 유지한다", () => {
  const html = print({}, [{ key: "1-1", value: 1.1 }, { key: "2-1", value: 1.2 }, { key: "2-2", value: 1.3 }]);
  assert.match(html, />1-2<\/text>/);
  assert.equal((html.match(/<circle /g) || []).length, 6);
  const paths = [...html.matchAll(/<polyline points="([^"]+)"/g)];
  assert.equal(paths.length, 2);
  for (const path of paths) assert.equal(path[1].split(" ").length, 2);
});

test("학생 비교 인쇄에서 사람별로 색을 유지하며 변화 방향은 서로 다른 선으로 표시한다", () => {
  const html = print({}, [3, 1, 2, 2].map((value,i)=>({key:["1-1","1-2","2-1","2-2"][i],value})));
  const lines = Array.from(html.matchAll(/<polyline .*?stroke="([^"]+)".*?stroke-dasharray="([^"]+)"/g));
  assert.equal(lines.length, 6);
  assert.equal(new Set(lines.slice(0,3).map(line=>line[1])).size, 1);
  assert.notEqual(lines[0][1], lines[3][1]);
  assert.equal(new Set(lines.slice(0,3).map(line=>line[2])).size, 3);
  assert.match(html, /상승 실선 · 하락 파선 · 유지 점선/);
});
