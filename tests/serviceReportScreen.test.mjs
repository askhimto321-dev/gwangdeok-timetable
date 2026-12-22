import test from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";

const compiled=await build({
  stdin:{resolveDir:process.cwd(),contents:`
    import React from "react";
    import { renderToStaticMarkup } from "react-dom/server";
    import ProjectForms from "./src/ProjectForms.jsx";
    export function render(project,field="actual",readOnly=false){
      return renderToStaticMarkup(React.createElement(ProjectForms,{
        data:{today:"2027-10-01"},project,field,readOnly,reportDownload:"한글 받기 · 확인서 받기",
      }));
    }`},
  loader:{".css":"empty"},bundle:true,platform:"browser",write:false,format:"esm",
  define:{"process.env.NODE_ENV":'"production"'},
});
const {render}=await import("data:text/javascript;base64,"+Buffer.from(compiled.outputFiles[0].contents).toString("base64"));
const slot=date=>({date,start:"16:30",end:"17:45",place:"도서관",content:"도서 정리",absent:[]});
const project={
  type:"service",year:2027,title:"예시 프로젝트",members:[{sid:"10101",name:"예시가"},{sid:"10102",name:"예시나"}],
  previousMembers:[{sid:"20203",name:"이전명단"}],plan:[slot("2027-03-08")],
  actual:[slot("2027-04-08"),slot("2027-04-01")],result:"실천한 일",reflection:"참여 소감",
};

test("프봉은 서식 3-2 순서대로 현재 학생 전원과 실제 활동 기간·총시간을 표시한다",()=>{
  const html=render(project);
  const fields=["서식 3-2","한글 받기","확인서 받기","프로젝트명","인적 사항","10101","예시가","10102","예시나",
    "2027.04.01 ~ 2027.04.08","2일간 · 총 2시간 30분","활동 내용","활동 사진","실천 결과 및 느낀 점",
    "실천한 일","참여 학생 2명 모두","참여 소감","학생별 참여 내역"];
  let pos=-1;
  for(const field of fields){
    pos=html.indexOf(field,pos+1);
    assert.ok(pos>=0,field);
  }
  assert.doesNotMatch(html,/이전명단|출력 별지/);
});

test("중복일·미래 회차를 기간과 총시간에 더하지 않으며 빈 일정은 자동 계산 대기로 표시한다",()=>{
  const html=render({...project,actual:[...project.actual,slot("2027-04-01"),slot("2027-12-10")]});
  assert.match(html,/2일간 · 총 2시간 30분/);
  assert.match(html,/합계 제외 2회/);
  assert.match(render({...project,actual:[]}),/자동 계산/);
});

test("열람용 보고서는 편집 버튼을 숨기며 계획서와 학주프에는 프봉 전용 동작을 표시하지 않는다",()=>{
  assert.doesNotMatch(render(project,"actual",true),/계획서 일정 불러오기|사진 추가|회차 추가|관찰 예시/);
  for(const html of [render(project,"plan"),render({...project,type:"research"})])
    assert.doesNotMatch(html,/서식 3-2|한글 받기|확인서 받기/);
});

test("프봉 영역은 계획서와 보고서에서 따로 확인하며 학주프에는 노출하지 않는다",()=>{
  const record={...project,planArea:"이웃돕기활동",reportArea:"환경보호활동"};
  assert.match(render(record,"plan"),/계획서 봉사 영역.*selected="">이웃돕기활동/s);
  assert.match(render(record,"actual"),/보고서 봉사 영역.*selected="">환경보호활동/s);
  assert.match(render(record,"actual",true),/봉사 영역<strong>환경보호활동/);
  assert.doesNotMatch(render({...record,type:"research"}),/봉사 영역|환경보호활동/);
});
