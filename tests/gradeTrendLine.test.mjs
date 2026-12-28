import test from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";

const compiled = await build({
  stdin: {
    contents: `
      import React from "react";
      import { renderToStaticMarkup as render } from "react-dom/server";
      import { GradeTrendLine, TrendLegend, trendDirection, countTrendDirections, labelBelow, termLabelPosition } from "./src/GradeTrendLine.jsx";
      import { TermSpark, TermPlot } from "./src/ClassTermChart.jsx";
      import SchoolGradeTrend from "./src/SchoolGradeTrend.jsx";
      import { CompareOverview } from "./src/gradeCompareVisuals.jsx";
      import { ReportTrend } from "./src/gradeInsights.jsx";
      export { trendDirection, countTrendDirections, labelBelow, termLabelPosition };
      export const legend = () => render(React.createElement(TrendLegend));
      export const line = values => render(React.createElement(GradeTrendLine, {
        points:values.map((value,i) => value == null ? null : {x:i,y:4,value}),
      }));
      export const spark = values => render(React.createElement(TermSpark, {values, limit:24}));
      const keys = ["1-1","1-2","2-1","2-2"];
      export const plot = series => render(React.createElement(TermPlot, {
        terms:keys.map(term => ({term})), series, ids:series.map((_,i)=>i), limit:24,
      }));
      export const compare = series => render(React.createElement(CompareOverview, {
        ranked:new Map(), rows:series.map((values,i)=>({
          sid:"S"+i, name:"동명", classNumber:1, number:i+1,
          trend:keys.map((key,i)=>({key,value:values[i]})).filter(t=>t.value!=null),
        })),
      }));
      export const school = values => render(React.createElement(SchoolGradeTrend, {
        terms:keys.map((key,i)=>({key,value:values[i]})).filter(t=>t.value!=null),
        keys, labels:Object.fromEntries(keys.map(key=>[key,key])), selected:keys[3], scale:5,
      }));
      export const report = values => render(React.createElement(ReportTrend, {
        title:"학기별 내신", values, labels:keys, scale:5,
      }));
    `,
    resolveDir:process.cwd(),
  },
  bundle:true, platform:"browser", write:false, format:"esm",
  define:{ "process.env.NODE_ENV":'"production"' },
});
const { trendDirection, countTrendDirections, labelBelow, termLabelPosition, line, spark, plot, compare, school, report, legend } = await import(
  "data:text/javascript;base64," + Buffer.from(compiled.outputFiles[0].contents).toString("base64"));
const segments = html => html.match(/<polyline[^>]*data-trend[^>]*>/g) ?? [];
const directions = html => segments(html).map(element=>element.match(/data-trend="(\w+)"/)[1]);

test("순위·등급은 낮을수록 상승하고, 보이는 등급이 같으면 유지로 표시한다", () => {
  assert.equal(trendDirection(14, 9), "up");
  assert.equal(trendDirection(1.18, 1.2), "down");
  assert.equal(trendDirection(1.111, 1.112), "flat");
  assert.equal(trendDirection(0, 10, false), "up");
  assert.equal(trendDirection(90, 80, false), "down");
  for (const missing of [undefined, null, "", NaN, Infinity]) {
    assert.equal(trendDirection(1, missing), null);
    assert.equal(trendDirection(missing, 1), null);
  }
});

test("작은 그래프와 내신·성적 리포트는 구간마다 다른 실선·파선·점선을 쓴다", () => {
  for (const draw of [spark, school, report]) {
    const html = draw([3, 1, 2, 2]);
    assert.deepEqual(directions(html), ["up","down","flat"]);
    const dashes = segments(html).map(el=>el.match(/stroke-dasharray="([^"]+)"/)[1]);
    assert.equal(dashes[0], "none");
    assert.equal(new Set(dashes).size, 3);
    assert.deepEqual(directions(draw([1,null,3,2])), ["up"]);
    assert.deepEqual(directions(draw([null,2,null,2])), []);
  }
  const key = legend();
  for (const label of ["실선","파선","점선","상승","하락","유지"]) assert.ok(key.includes(label));
});

test("비교 그래프에서 학생별 선색을 유지하고 다른 학생이나 미등록 학기를 건너 잇지 않는다", () => {
  const html = plot([[12,4,8,8],[2,null,9,4],[2,5,null,7],[null,8,8,null]]);
  assert.deepEqual(directions(html), ["up","down","flat","up","down","flat"]);
  assert.ok(segments(html).every(el=>el.includes('stroke="currentColor"')));
  assert.match(line([2,NaN,1,2]), /points="2,4 3,4"/);
  assert.deepEqual(directions(line([2,NaN,1,2])), ["down"]);
});

test("V자 추이는 가운데 숫자를 선 아래에 두되 축이나 결측값과 겹치지 않는다", () => {
  assert.equal(labelBelow([{y:20},{y:40},{y:20}], 1), true);
  assert.equal(labelBelow([{y:50},{y:10},{y:30}], 1), false);
  assert.equal(labelBelow([{y:10},{y:90},{y:10}], 1), false);
  assert.equal(labelBelow([null,{y:35},null], 1), false);
});

test("학생 성적 비교에서 동명이인을 구분하고 미등록 학기 앞뒤는 연결하지 않는다", () => {
  const html = compare([[2,1,2,2],[3,null,4,1]]);
  assert.deepEqual(directions(html), ["up","down","flat","up"]);
  assert.match(html, /동명 S0/);
  assert.match(html, /동명 S1/);
  const colors = segments(html).map(el=>el.match(/stroke="([^"]+)"/)[1]);
  assert.equal(new Set(colors.slice(0,3)).size, 1);
  assert.notEqual(colors[0],colors[3]);
});

test("직전 두 학기의 기록이 모두 있어야 변화 인원으로 센다", () => {
  const rows = [[2,1],[1,1],[1,2],[1,null],[null,2],[null,null]].map(([from,to]) =>
    [{key:"1-2", value:3}, {key:"2-1", value:from}, {key:"2-2", value:to}]);
  assert.deepEqual(countTrendDirections(rows, row => row, "2-1", "2-2"), { up:1, flat:1, down:1, missing:3 });
  assert.equal(countTrendDirections(rows, row => row, undefined, "1-2").missing, 6);
});

test("학생 분석은 오르막과 내리막의 중간값을 선에서 비켜 표시한다", () => {
  const place = (values,i=1) => termLabelPosition(values.map((y,j)=>y==null?null:{x:j*25,y}),i);
  assert.deepEqual(place([80,60,40]), {below:false,side:"left",clearance:2.5});
  assert.deepEqual(place([40,60,80]), {below:true,side:"left",clearance:2.5});
  assert.equal(place([40,60,90]).side, "right");
  assert.equal(place([70,60,20]).side, "right");
  assert.deepEqual(place([51,50,49]), {below:false});
  assert.deepEqual(place([20,100,35]), {below:true});
  assert.deepEqual(place([null,50,40]), {below:true});
  assert.deepEqual(place([42,79,57,31],0), {below:false});
  assert.deepEqual(place([42,79,57,31],3), {below:false});
  assert.deepEqual(place([238,238,238]), {below:false});
});
