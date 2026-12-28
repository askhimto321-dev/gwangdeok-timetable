import test from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";

const compiled = await build({
  stdin: {
    contents: `
      import React from "react";
      import { renderToStaticMarkup } from "react-dom/server";
      import { CollegeMajor, CollegeTable, filterCollegeRows } from "./src/LnCollege.jsx";
      import { ReportTrend } from "./src/gradeInsights.jsx";
      import SupportPlanViews from "./src/SupportPlanViews.jsx";
      const render = (Component,props) => renderToStaticMarkup(React.createElement(Component,props));
      export const plan = (planItems,cutoffBasis="70",view="split") => render(SupportPlanViews,{view,planItems,studentGrade:2.16,cutoffBasis,student:{}});
      export const major = (progress,tracks) => render(CollegeMajor, {inline:true,progress,tracks,university:"예시대",department:"예시학과"});
      export const admissions = rows => render(CollegeTable,{rows,admission:true,caption:"대학 탐색",
        statusTabs:React.createElement("div",null,"모의 판정 필터"),details:row=>row,isFavorite:()=>true,onFavorite:()=>{}});
      export const trend = values => render(ReportTrend, {values,labels:["1-1","1-2","2-1"],scale:5,title:"등급"});
      export const list = (rows,scope) => render(CollegeTable, {rows,scope,caption:"관심 대학",
        renderMajor:()=>null,statusFor:row=>row.status,details:row=>({...row,key:row.id,fields:{"모집단위":row.department}})});
      export { filterCollegeRows };
    `,
    resolveDir:process.cwd(),
  },
  loader:{".css":"empty"}, bundle:true, platform:"browser", write:false, format:"esm",
  define:{ "process.env.NODE_ENV": '"production"' },
});
const source = Buffer.from(compiled.outputFiles[0].contents).toString("base64");
const { major, trend, list, admissions, filterCollegeRows, plan } = await import("data:text/javascript;base64," + source);

const courses={courseGroups:[["핵심과목",["대수","영어"]],["권장과목",["기하"]]]};

test("학생 자료가 없으면 확인·미확인으로 분류하지 않고 과목명만 보여 준다",()=>{
  const html=major({...courses,studentCourseCount:0,matchedCourses:[]});
  assert.match(html,/학생의 성적·시간표가 연결되지 않아/);
  assert.match(html,/대수/);
  assert.doesNotMatch(html,/data-state="(?:checked|unknown)"|미이수/);
});

test("권장과목은 교과 구분 안에서 확인 과목과 미확인 과목을 나누고 추정 근거를 밝힌다",()=>{
  const html=major({...courses,studentCourseCount:1,matchedCourses:["대수"],estimated:true});
  assert.match(html,/여러 대학 공통 과목 추정/);
  assert.match(html,/data-state="checked"><ul><li>대수<\/li>/);
  for(const name of ["영어","기하"]) assert.ok(html.includes('data-state="unknown"><ul><li>'+name+'</li>'));
  assert.doesNotMatch(html,/미이수|data-back/);
});

test("관심 대학은 검색과 최저 판정 필터를 먼저 적용하고 상세 펼치기와 비교를 별도로 제공한다",()=>{
  const rows=Array.from({length:10},(_,id)=>({id,university:"예시대",department:"학과"+id,status:id===9?"satisfied":"manual"}));
  const scope={query:"예시대",filter:"satisfied"};
  const html=list(rows,scope);
  assert.equal(filterCollegeRows(rows,row=>row.status,scope).filtered.length,1);
  assert.match(html,/학과9/);
  assert.doesNotMatch(html,/학과0/);
  assert.match(html,/aria-expanded="false"/);
  assert.match(html,/상세 보기/);
  assert.match(html,/type="checkbox"/);
  assert.equal(list(rows,{}).match(/aria-expanded="false"/g).length,8);
});

test("검색어를 여러 칸에 걸쳐 입력해도 판정별 건수와 인쇄 대상이 같은 결과를 쓴다",()=>{
  const rows=["satisfied","no-minimum","manual"].map((status,id)=>({
    id,university:"예시대",department:id===2?"음악과":"AI공학과",track:"학교장추천",status,
  }));
  const scope={query:"  추천   ai  예시대 ",filter:"no-minimum"};
  const {searched,filtered}=filterCollegeRows(rows,row=>row.status,scope);
  assert.deepEqual(searched,rows.slice(0,2));
  assert.deepEqual(filtered,[rows[1]]);
  const html=list(rows,scope);
  assert.match(html,/전체<span>2<\/span>/);
  assert.match(html,/최저 없음<span>1<\/span>/);
  assert.equal(html.match(/type="checkbox"/g).length,1);
});

test("대학 탐색은 빈 결과에서도 판정 탭을 유지하고 관심·비교·반영 과목을 구분한다",()=>{
  assert.match(admissions([]),/모의 판정 필터.*조건에 맞는 대학이 없습니다/);
  const html=admissions([{key:"one",_index:0,university:"예시대",department:"경제학과",region:"광주",
    status:"satisfied",fields:{"전형":"종합","반영 과목":"수학·영어","수능 최저":"2합 6","모의 판정":"충족"}}]);
  for(const value of ["경제학과","광주","수학·영어","2합 6","충족",'type="checkbox"','관심 저장" aria-pressed="true"'])
    assert.ok(html.includes(value));
});

test("수능 최저 숫자를 구분하고 색을 구별하지 않아도 모의 판정을 읽을 수 있다",()=>{
  const labels={"satisfied":"충족","unsatisfied":"미충족","no-minimum":"최저 없음","manual":"확인 필요","unlinked":"최저 자료 미연결","unavailable":"성적 미입력"};
  const html=admissions(Object.entries(labels).map(([status,label],i)=>({
    key:status,_index:i,university:"예시대",department:"경제학과",status,
    fields:{"수능 최저":i<2?"2합 6":"없음","모의 판정":label},
  })));
  assert.equal(html.match(/data-minimum="rule"/g)?.length,2);
  for(const [status,label] of Object.entries(labels)){
    assert.ok(html.includes('data-status="'+status+'" title="'+label+'"'));
    assert.ok(html.includes('<span>'+(status==="unlinked"?"자료 미연결":label)+'</span>'));
  }
  assert.equal(html.match(/admission-state-icon/g)?.length,6);
  assert.match(html,/lucide-circle-check/);
  assert.match(html,/lucide-circle-x/);
});

test("전형 상세에서 기준과 같은 단독 숫자는 반복하지 않고 원문 부가 조건은 유지한다",()=>{
  const result={status:"satisfied",count:2,studentSum:5,threshold:6};
  const html=major(null,[{evaluation:{...result,ruleText:"6"}}]);
  assert.match(html,/2합 6 이내/);
  assert.doesNotMatch(html,/<p>6<\/p>/);
  assert.match(major(null,[{evaluation:{...result,ruleText:"탐구 2과목 평균"}}]),/탐구 2과목 평균/);
});

test("연속된 학기의 성적만 선으로 연결하고 중간 결측을 표시한다",()=>{
  const gap=trend([2,null,1.5]);
  assert.doesNotMatch(gap,/<polyline/);
  assert.match(gap,/1-2 자료 없음/);
  assert.match(trend([2,1.8,1.5]),/<polyline/);
});

const choice = {
  stored:{university:"예시대",department:"수학과",track:"일반",admissionType:"교과"},
  support:{label:"적정"},admissionItem:["일반",1.94,1.99],recommendationStatus:"empty",
};

test("지원 구간과 컷 차이를 구분하고 기준 변경과 결측에 맞춰 표시한다",()=>{
  const seventy=plan([choice]);
  assert.match(seventy,/70% 컷 <em>기준/);
  assert.match(seventy,/data-nv-band="fit">적정<\/span><span>0.17 부족<\/span>/);
  const fifty=plan([choice],"50");
  assert.match(fifty,/50% 컷 <em>기준/);
  assert.match(fifty,/0.22 부족/);
  assert.doesNotMatch(plan([{...choice,admissionItem:null}]),/부족|여유/);
});

test("대학·학과·전형 이름이 같은 두 캠퍼스는 따로 표시하고 한 곳만 선택한다",()=>{
  const choices=["서울","경기"].map(region=>({...choice,stored:{...choice.stored,university:"한양대",region}}));
  const html=plan(choices);
  assert.equal(html.match(/aria-selected="true"/g).length,1);
  assert.equal(html.match(/aria-selected="false"/g).length,1);
  assert.match(html,/한양대 \(서울\)/);
  assert.match(html,/한양대 \(ERICA\)/);
});
