import test from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";

const compiled = await build({
  stdin: {
    contents: `
      import React from "react";
      import { renderToStaticMarkup } from "react-dom/server";
      import { ClassTermTable, classRankingSheet, makeClassRanking } from "./src/ClassTermTable.jsx";
      export { classRankingSheet, makeClassRanking };
      export const render = (ranking, props = {}) => renderToStaticMarkup(React.createElement(ClassTermTable, {
        ranking, metricLabel:"전교과", onOpen:()=>{}, ...props,
      }));
    `,
    resolveDir: process.cwd(),
  },
  bundle: true, platform: "browser", write: false, format: "esm",
  define: { "process.env.NODE_ENV": '"production"' },
});
const source = Buffer.from(compiled.outputFiles[0].contents).toString("base64");
const { makeClassRanking, classRankingSheet, render } = await import("data:text/javascript;base64," + source);

const student = (sid, classNumber, primary, first, last) => ({
  sid, classNumber, name:"예시"+sid, overall:{ primary },
  trendsBy:{ overall:[{key:"1-1", value:first}, {key:"2-2", value:last}] },
});
const allRows = [student("A",1,2,2,null), student("B",1,2,3,2), student("C",2,1,1,1)];
const opts = { rows:allRows.slice(0,2), allRows, metric:"overall", sort:"2-2" };

test("한 반에서 학년 순위를 켜면 다른 반 학생은 순위 산정에만 들어간다", () => {
  const room = makeClassRanking(opts);
  const year = makeClassRanking({...opts, yearWide:true});
  assert.equal(room.group,"반 순위");
  assert.equal(year.group,"학년 순위");
  assert.deepEqual(room.ordered.map(row=>row.sid), ["B","A"]);
  assert.deepEqual(year.ordered.map(row=>row.sid), ["B","A"]);
  assert.equal(room.columns[2].ranks.get("B"),1);
  assert.equal(year.columns[2].ranks.get("B"),2);
  const html = render(year);
  assert.doesNotMatch(html,/예시C/);
  assert.match(html,/2학년 2학기 · 학년 순위/);
  assert.match(html,/data-x-parts="\[2,2\]"/);
  assert.match(html,/data-x-parts="\[&quot;&quot;,&quot;&quot;\]"/);
  assert.equal((html.match(/aria-sort="ascending"/g) || []).length,1);
});

test("인쇄와 화면이 같은 학기 순서를 쓰고 동점·미등록 값을 보존한다", () => {
  const ranking = makeClassRanking({...opts, yearWide:true});
  const sheet = classRankingSheet(ranking);
  assert.deepEqual(sheet.groups,["누적","1학년 1학기","2학년 2학기"]);
  assert.deepEqual(sheet.fields,["평균등급","학년 순위"]);
  assert.deepEqual(sheet.rows,[
    ["B","예시B","2.00",2,"3.00",3,"2.00",2],
    ["A","예시A","2.00",2,"2.00",2,"–","–"],
  ]);
  assert.equal(makeClassRanking({...opts,sort:"2-1"}).key,"rank");
});

test("반 비교에는 학급별 평균과 학급 순위만 표시한다", () => {
  const ranking = makeClassRanking({...opts, byRoom:true});
  const sheet = classRankingSheet(ranking);
  assert.equal(sheet.unit,"개 반");
  assert.deepEqual(sheet.rows,[
    ["2반",1,"1.00",1,"1.00",1,"1.00",1],
    ["1반",2,"2.00",2,"2.50",2,"2.00",2],
  ]);
  assert.match(render(ranking),/학급 순위/);
  assert.doesNotMatch(render(ranking),/예시/);
});

test("역순에서도 미등록은 마지막, 공동 순위는 학번순이며 학년 순위를 유지한다", () => {
  const order = sort => makeClassRanking({...opts, rows:allRows, sort, yearWide:true});
  assert.deepEqual(order("2-2:desc").ordered.map(row=>row.sid),["B","C","A"]);
  assert.deepEqual(order("rank:desc").ordered.map(row=>row.sid),["A","B","C"]);
  assert.deepEqual(order("sid:desc").ordered.map(row=>row.sid),["C","B","A"]);
  assert.deepEqual(order("2-2:desc").columns[2].ranks,order("2-2").columns[2].ranks);
  assert.match(render(order("2-2:desc")),/aria-sort="descending"/);
  assert.match(render(order("rank:desc")),/aria-sort="descending"/);
});

test("A 성적표와 B 학생 분석은 같은 모집단과 누적 순위, 실제 학기를 사용한다", () => {
  const ranking = makeClassRanking({...opts,yearWide:true});
  const a = render(ranking,{onChart:()=>{}, onAnalyze:()=>{}, mobileTerm:"2-2"});
  assert.match(a,/B 학생 분석 열기/);
  assert.match(a,/3위 → 2위/);
  assert.match(a,/2위 → –/);
  const b = render(ranking,{student:{focused:ranking.ordered[0],scale:5}});
  assert.match(b,/누적 학년 순위/);
  assert.match(b,/3위 → 2위/);
  assert.match(b,/1-2/);
  assert.match(b,/2-1/);
  assert.match(b,/성적 리포트/);
  assert.doesNotMatch(b,/이 학생 상담/);
  assert.doesNotMatch(a+b,/NaN|계단|등록자 평균|예시C/);
  const empty = render({...ranking,ordered:[]},{student:{}});
  assert.match(empty,/조건에 맞는 학생이 없습니다/);
});

test("두 보기의 추이 비교는 선택한 사람만 값 표에 남기고 학년 전체에서 순위를 유지한다", () => {
  const ranking = makeClassRanking({...opts,yearWide:true});
  const chart = {context:"class/1", selected:[ranking.ordered[0]], grades:false, scale:5};
  for (const chartLayout of ["student","table"]) {
    const html = render(ranking,{chart,chartLayout});
    assert.equal(html.includes("cg-quick-pick"),chartLayout==="table");
    assert.match(html,/그래프 · 학년 순위/);
    assert.doesNotMatch(html,/예시C|NaN/);
    assert.match(html.split("<tbody>")[1],/예시B/);
    assert.doesNotMatch(html.split("<tbody>")[1],/예시A/);
  }
});

test("순위표의 쪽을 바꿔도 학년 순위와 전체 출력 행은 유지되고 다른 조건의 쪽 번호는 사용하지 않는다", () => {
  const rows = Array.from({length:23}, (_, i) => student("R"+i, 1, 1+i/10, 1+i/10, 4-i/10));
  const ranking = makeClassRanking({...opts, rows, allRows:rows, sort:"rank", yearWide:true});
  const renderPage = (size,index,pageKey="all") => render(ranking,{
    onPage:()=>{}, onChart:()=>{}, pageKey, pageState:{key:"all",size,index}
  });
  const visibleRows = html => [...html.matchAll(/<tr([^>]*)>(.*?)<\/tr>/g)]
    .filter(([,attrs,body])=>!attrs.includes("hidden") && body.startsWith("<td"))
    .map(([, ,body])=>body.match(/data-x="(R\d+)"/)[1]);
  const last = renderPage(10,2);
  assert.deepEqual(visibleRows(last),["R20","R21","R22"]);
  assert.deepEqual(visibleRows(renderPage(10,5)),visibleRows(last));
  assert.match(last,/21–23 \/ 23명/);
  assert.match(last,/23명 중 23위/);
  assert.equal(visibleRows(renderPage(10,2,"filtered"))[0],"R0");
  assert.equal(visibleRows(renderPage(20,0)).length,20);
  assert.equal(visibleRows(renderPage(0,0)).length,23);
  assert.equal(classRankingSheet(ranking).rows.length,23);
  assert.equal((last.match(/data-x-parts="\[/g)||[]).length,23*4);
});
