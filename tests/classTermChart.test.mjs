import test from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { chartAxis, chartTerms, classSearchScope, latestRise, matchTermRows, selectedTermRows, termSeries } from "../src/classTermChart.js";

const compiled = await build({
  stdin: {
    contents: `
      import React from "react";
      import { renderToStaticMarkup } from "react-dom/server";
      import { ClassTermTable, makeClassRanking } from "./src/ClassTermTable.jsx";
      export { makeClassRanking };
      export const render = (ranking, selected, grades = false) =>
        renderToStaticMarkup(React.createElement(ClassTermTable, {
          ranking, metricLabel:"전교과", chart:{ selected, grades },
        }));
    `,
    resolveDir: process.cwd(),
  },
  bundle: true, platform: "browser", write: false, format: "esm",
  define: { "process.env.NODE_ENV": '"production"' },
});
const { render, makeClassRanking } = await import("data:text/javascript;base64," + Buffer.from(compiled.outputFiles[0].contents).toString("base64"));

const student = (sid, classNumber, primary, values) => ({
  sid, classNumber, name:"예시"+sid, overall:{ primary },
  trend: ["1-1","2-1","2-2"].map((key,i) => ({ key, value:values[i] })),
});
const allRows = [
  student("A",1,2,[2.5,2.5,1.5]), student("B",1,2,[2,2,null]),
  student("C",2,1,[1,1,1]), student("D",2,2,[2,2,2]),
  student("E",2,4,[4,4,4]), student("F",2,1,[]),
];
const opts = { rows:allRows.slice(0,2), allRows, metric:"overall" };
const year = makeClassRanking({...opts, yearWide:true});

test("누적은 빼고 전체 미등록 학기와 개인별 결측을 구분하며 직전 두 학기만 비교한다", () => {
  const terms = chartTerms(year.columns);
  assert.deepEqual(terms.map(c => c.term), ["1-1","1-2","2-1","2-2"]);
  assert.deepEqual(chartTerms([year.columns[0]]), []);
  const ranks = termSeries(terms,allRows[0],false);
  assert.deepEqual(ranks,[4,null,4,2]);
  assert.deepEqual(termSeries(terms,allRows[0],true),[2.5,null,2.5,1.5]);
  assert.equal(latestRise(ranks),2);
  assert.equal(latestRise(termSeries(terms,allRows[1],false)),null);
  assert.equal(latestRise([1, null, 2]),null);
  assert.equal(latestRise([1]),null);
  assert.equal(latestRise([1.12,1.18]),-0.06);
  assert.equal(latestRise([2,2]),0);
});

test("검색 후에도 학년 순위를 유지하고 다른 반 선택 이력과 선택하지 않은 학생은 그래프 표에서 제외한다", () => {
  const [row] = matchTermRows(year.ordered," 예 시 a ");
  assert.equal(termSeries(chartTerms(year.columns),row,false)[0],4);
  assert.equal(termSeries(chartTerms(makeClassRanking(opts).columns),row,false)[0],2);
  const selected = selectedTermRows(year, ["C","A","A"]);
  assert.deepEqual(selected,[row]);
  const markup = render(year, selected);
  assert.doesNotMatch(markup,/예시C|NaN|Infinity/);
  const table = markup.match(/<table[\s\S]*?<\/table>/)[0];
  assert.doesNotMatch(table,/예시B/);
  assert.match(table,/예시A/);
  assert.match(table,/4위/);
  assert.match(render(year, selected, true),/1\.50/);
  assert.match(render(year, []),/선택하세요/);
});

test("기본 선택은 학기 자료가 있는 세 명, 직접 비교는 최대 네 명까지 선택 순서대로 표시한다", () => {
  const result = makeClassRanking({...opts,rows:allRows});
  const ids = picked => picked.map(r=>r.sid);
  assert.deepEqual(ids(selectedTermRows(result)),["C","A","B"]);
  assert.deepEqual(ids(selectedTermRows(result,["D","D","B","A","E","C"])),["D","B","A","E"]);
  assert.deepEqual(selectedTermRows(result,[]),[]);
  const rooms = makeClassRanking({...opts,byRoom:true});
  const markup = render(rooms,selectedTermRows(rooms));
  assert.doesNotMatch(markup,/예시/);
  assert.match(markup,/학급 순위/);
});

test("동석차·빈 자료와 9등급제에서도 눈금 간격이 유효하고 상위 값이 위에 놓인다", () => {
  for (const [grades, values] of [[false,[1,null,238]],[false,[2,2]],[true,[1.01,1.09]],[true,[1,9]],[true,[7.7,8.2]],[true,[null]]]) {
    const {ticks,y} = chartAxis([values],grades);
    assert.ok(ticks.length >= 2 && ticks.every((v,i) => !i || v > ticks[i-1]));
    if (!grades) assert.ok(ticks.every(Number.isInteger));
    for (const value of values.filter(Number.isFinite)) assert.ok(y(value) >= 0 && y(value) <= 100);
    assert.ok(y(ticks[0]) < y(ticks.at(-1)));
  }
});

test("학생 검색은 명단만 좁히고 원래 반과 순위 기준을 유지한다", () => {
  const roster = allRows.map((row,i) => ({...row, sid:"T"+(i+1), number:i+1}));
  const scope = "1";
  assert.equal(classSearchScope(roster,scope,"T4"),"2");
  assert.equal(classSearchScope(roster,scope,""),scope);
  assert.equal(classSearchScope(roster,scope,"일치하지 않음"),scope);
  assert.equal(classSearchScope(roster,"all","T4"),"all");
  assert.equal(classSearchScope(roster,scope,"예 시 D"),"2");
  const ranking = makeClassRanking({rows:roster,allRows:roster,metric:"overall",yearWide:true});
  const visible = matchTermRows(ranking.ordered, " 2반 4번 ");
  assert.deepEqual(visible.map(row=>row.sid), ["T4"]);
  assert.equal(ranking.columns[0].ranks.get(visible[0].sid),3);
  assert.equal(ranking.columns[0].ranks.size,6);
  assert.equal(matchTermRows(ranking.ordered,"").length,6);
  assert.equal(matchTermRows(ranking.ordered,"T0").length,0);
  assert.equal(matchTermRows([{classNumber:11,number:3}],"1반 3번").length,0);
});
