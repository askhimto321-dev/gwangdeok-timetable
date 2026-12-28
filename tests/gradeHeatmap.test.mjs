import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';

const compiled = await build({
  stdin: {
    contents: `
      import React from 'react';
      import { renderToStaticMarkup } from 'react-dom/server';
      import { GradeHeatmap } from './src/gradeInsights.jsx';
      export const render = (subjectLists, gradeSystem=5) => {
        const keys=['1-1','1-2'];
        return renderToStaticMarkup(React.createElement(GradeHeatmap,{
          subjectLists,semesterKeys:keys,allKeys:keys,labels:keys,gradeSystem,
          groups:{전과목:{term:[3,2.5]}},groupField:'term'
        }));
      };
    `,
    resolveDir:process.cwd(),
  },
  bundle:true,platform:'browser',write:false,format:'esm',
  define:{'process.env.NODE_ENV':'"production"'},
});
const {render}=await import('data:text/javascript;base64,'+Buffer.from(compiled.outputFiles[0].contents).toString('base64'));

test('교과와 학점 가중평균은 별도 열에 표시하고 학기별 전과목 평균을 구분한다',()=>{
  const html=render([
    [{subject:'문학',category:'국어',grade:3,credit:3},{subject:'대수',category:'수학',grade:2,credit:3}],
    [{subject:'기하',category:'수학',grade:4,credit:1}],
  ]);
  assert.equal(html.match(/평균등급/g)?.length,1);
  assert.match(html,/<th scope="col">교과<\/th><th scope="col" class="rp-category-avg"[^>]*>평균등급<\/th>/);
  assert.match(html,/<th scope="row">국어<\/th><td class="rp-category-avg">3\.00<\/td>/);
  assert.match(html,/<th scope="row">수학<\/th><td class="rp-category-avg">2\.50<\/td>/);
  assert.match(html,/1-2<small>전과목 평균 2\.50<\/small>/);
  assert.match(html,/기하<\/span><b data-level="4">4<\/b>/);
});

test('등급·학점이 없는 행은 대시로 남기고 성취도와 9등급 원자료는 유지한다',()=>{
  const html=render([[
    {subject:'정보',category:'기술가정/정보',credit:2,achievement:'A'},
    {subject:'미술',category:'기타',grade:3,credit:0},
    {subject:'일본어',category:'제2외국어/한문',grade:8,credit:2},
  ],[]],9);
  assert.equal(html.match(/<td class="rp-category-avg">–<\/td>/g)?.length,2);
  assert.match(html,/정보<\/span><b data-level="0">A<\/b>/);
  assert.match(html,/제2외국어\/한문<\/th><td class="rp-category-avg">8\.00<\/td>/);
  assert.match(html,/일본어<\/span><b data-level="5">8<\/b>/);
});
