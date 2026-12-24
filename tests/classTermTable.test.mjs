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
      export const render = ranking => renderToStaticMarkup(React.createElement(ClassTermTable, {
        ranking, metricLabel:"전교과", onOpen:()=>{},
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
