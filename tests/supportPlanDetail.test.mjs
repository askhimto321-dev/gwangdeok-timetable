import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';

const compiled = await build({
  stdin: {
    contents: `
      import React from "react";
      import { renderToStaticMarkup } from "react-dom/server";
      import Card from "./src/SupportDecisionCard.jsx";
      import Views from "./src/SupportPlanViews.jsx";
      export const render = (item,view='split',student={}) => {
        const props = {studentGrade:2.16,cutoffBasis:"70",student};
        return renderToStaticMarkup(view==='print' || view==='card'
          ? React.createElement(Card,{...props,item,index:0,printMode:view==='print'})
          : React.createElement(Views,{...props,view,planItems:[item]}));
      };
    `,
    resolveDir:process.cwd(),
  },
  loader:{'.css':'empty'}, bundle:true, platform:'browser', write:false, format:'esm',
  define:{'process.env.NODE_ENV':'"production"'},
});
const {render}=await import('data:text/javascript;base64,'+Buffer.from(compiled.outputFiles[0].contents).toString('base64'));

const ruleText='면접형: 미적용 / 서류형: 두 영역 합 6, 한국사 4등급';
const minimumEvaluation={status:'manual',year:2028,linkCode:'track-choice',ruleText,
  reason:'전형마다 조건이 달라 선택이 필요합니다. '+ruleText,note:'예외는 원문 확인',source:'가상 기준표'};
const item={
  stored:{university:'예시대',department:'국어학과',admissionType:'종합',track:'일반'},
  support:{label:'적정'},admissionItem:['일반',1.9,2],minimumEvaluation,naviCaseCount:0,
  recommendationStatus:'ready',recommendationProgress:{
    courseGroups:[['핵심과목',['대수','기하']]],studentCourseCount:2,matchedCourses:['대수'],matched:1,total:2,
  },
};

test('전형별 최저 조건의 반복만 줄이고 안내와 출처, 인쇄 원문은 보존한다',()=>{
  for(const view of ['split','card']){
    const html=render(item,view);
    assert.equal(html.split('두 영역 합 6, 한국사 4등급').length,2);
    assert.match(html,/면접형.*최저 없음.*서류형/);
    assert.match(html,/전형마다 조건이 달라 선택이 필요합니다\./);
    assert.match(html,/예외는 원문 확인.*가상 기준표/);
    assert.match(render({...item,minimumEvaluation:{...minimumEvaluation,reason:'지원 자격은 별도로 확인'}},view),/지원 자격은 별도로 확인/);
  }
  const partial='선택형: 한국사 없음 / 서류형: 두 영역 합 6';
  assert.match(render({...item,minimumEvaluation:{...minimumEvaluation,ruleText:partial,reason:partial}}),/한국사 없음/);
  const print=render(item,'print');
  assert.ok(print.includes('전형마다 조건이 달라 선택이 필요합니다.'));
  assert.equal(print.split(ruleText).length,2);
  assert.ok(print.includes('확인할 원문 기준'));
});

test('이수·수강 확인과 미확인 과목을 구분하고 성적 미연결을 미이수로 표시하지 않는다',()=>{
  const html=render(item);
  assert.match(html,/data-state="yes"><span>대수<\/span>/);
  assert.match(html,/data-state="unknown"><span>기하<\/span>/);
  assert.match(html,/통합 사례.*0건/);
  const unconnected=render({...item,recommendationProgress:{...item.recommendationProgress,studentCourseCount:0}});
  assert.doesNotMatch(unconnected,/미확인|미이수/);
  assert.match(unconnected,/이수 여부를 확인할 수 없습니다/);
});

test('수시 지원 구성의 각 보기에서 전형 유형, 전형명과 지원 구간을 구분한다',()=>{
  for(const view of ['split','compact','card','table']){
    for(const [kind,key] of [['교과','academic'],['종합','general']]){
      const html=render({...item,stored:{...item.stored,admissionType:kind}},view);
      assert.ok(html.includes('data-nv-type="'+key+'"'));
      assert.ok(html.includes(kind+'</span>일반'));
      assert.match(html,/data-nv-band="fit">적정<\/span>/);
      assert.match(html,/0\.16 부족/);
    }
  }
});
