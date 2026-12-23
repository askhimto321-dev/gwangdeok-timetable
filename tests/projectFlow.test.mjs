import test from "node:test";
import assert from "node:assert/strict";
import {
  applyProjectAction, blankProject, canAct, projectIssues, projectView, studentStats,
} from "../src/projectFlow.js";
import { defaultRules } from "../src/projectRules.js";

const year=2027;
const roster=["10101","10102","20103"].map((sid,i)=>({sid,name:"가상학생"+(i+1)}));
const [owner,other]=["one","two"].map((id,i)=>({id,name:"담당"+(i+1),teacher:true}));
const reviewer={id:"review",name:"교육과정부",reviewer:true};
const admin={id:"admin",name:"관리자",admin:true};
const student=i=>({...roster[i],student:true,id:roster[i].sid});
const context=(actor=owner,extra={})=>({
  actor,year,roster,teachers:[owner,other],events:[],id:"project-a",now:"2027-06-10T08:00:00.000Z",...extra,
});
const initial=()=>({year,rules:defaultRules(),rulesRevision:0,projects:[]});
const application=(patch={})=>({
  ...blankProject(year),type:"service",title:"가상 활동",teacherId:owner.id,members:roster.slice(0,2),...patch,
});
const slot=(date="2027-04-06",patch={})=>({
  date,start:"16:30",end:"17:30",place:"가상 장소",content:"가상 활동 내용",absent:[],...patch,
});
const proposal={planArea:"이웃돕기활동",purpose:"목적",method:"방법",expected:"기대 효과",plan:[slot(),slot("2027-04-13")]};
const report={
  reportArea:"이웃돕기활동",result:"운영 결과",reflection:"느낀 점",observations:{"10101":"개별 기록","20103":"비참여자 기록"},
  actual:[slot(),slot("2027-04-13",{end:"18:30",absent:["10102"]})],
};
const act=(state,op,actor=owner,patch={},note="",extra={})=>applyProjectAction(state,context(actor,extra),
  {op,project:{...(state.projects[0] || application()),...patch},note});
const settings=(state,actor,patch={},rulesRevision=state.rulesRevision)=>applyProjectAction(state,context(actor),
  {op:"rules",rules:{...state.rules,...patch},rulesRevision});
const view=(state,actor)=>projectView(state,context(actor));
const denied=fn=>assert.throws(fn,e=>e.projectError===true && !!e.message);
const submitted=()=>act(act(initial(),"apply"),"submitPlan",owner,proposal);
const planned=()=>act(submitted(),"acceptPlan",reviewer);

for (const type of ["service","research"]) {
  test(type+" 신청부터 보완·심의까지 참여 시간과 봉사 시간을 분리하고 본인 자료만 공개한다",()=>{
    let state=initial();
    const actions=[];
    function move(op,who,patch,note) {
      const before=structuredClone(state);
      const next=act(state,op,who,patch,note);
      assert.deepEqual(state,before);
      state=next;
      actions.push(op);
      assert.equal(state.projects[0].revision,actions.length);
      assert.equal(state.savedId,"project-a");
      return state.projects[0];
    }
    const applied=move("apply",owner,{type,status:"approved",actual:report.actual,teacherName:"다른 이름"});
    assert.equal(applied.status,"applied");
    assert.equal(applied.teacherName,owner.name);
    assert.deepEqual(applied.actual,[]);
    assert.equal(move("savePlan",owner,{purpose:"초안"}).status,"applied");
    assert.equal(move("submitPlan",owner,proposal).status,"planSubmitted");
    denied(()=>act(state,"returnPlan",reviewer));
    assert.equal(move("returnPlan",reviewer,{},"계획 보완 요청").status,"planReturned");
    assert.equal(move("savePlan",owner,{purpose:"계획 보완"}).note,"계획 보완 요청");
    move("submitPlan",owner);
    const accepted=move("acceptPlan",reviewer,{plan:[],title:"별도 입력"});
    assert.equal(accepted.status,"planned");
    assert.deepEqual(accepted.plan,proposal.plan);
    assert.equal(accepted.title,applied.title);
    assert.equal(move("saveReport",owner,{result:"작성 중"}).status,"planned");
    const first=move("submitReport",owner,report);
    assert.equal(first.status,"reportSubmitted");
    assert.deepEqual(first.observations,{"10101":"개별 기록"});
    assert.equal(studentStats(first,"10101").volunteerMinutes,0);
    const pending=view(state,student(0)).projects[0];
    assert.deepEqual([pending.minutes,pending.count,pending.volunteerMinutes,pending.actual],[0,0,0,[]]);
    denied(()=>act(state,"returnReport",reviewer));
    assert.equal(move("returnReport",reviewer,{},"실적 보완 요청").status,"reportReturned");
    move("submitReport",owner,{result:"수정 결과"});
    assert.equal(move("review",reviewer).status,"reviewed");
    const final=move("approve",admin,{actual:[],members:[],result:"변경 요청"});
    assert.equal(final.status,"approved");
    assert.equal(final.result,"수정 결과");
    assert.deepEqual(final.history.map(r=>r.action),actions);
    assert.deepEqual(studentStats(final,"10101"),{count:2,minutes:180,volunteerMinutes:type==="service"?180:0});
    assert.deepEqual(studentStats(final,"10102"),{count:1,minutes:60,volunteerMinutes:type==="service"?60:0});
    assert.deepEqual(studentStats(final,"20103"),{count:0,minutes:0,volunteerMinutes:0});
    const mine=view(state,student(1));
    assert.deepEqual(mine.projects[0].actual,[{date:slot().date,start:"16:30",end:"17:30",place:slot().place}]);
    assert.equal(mine.projects[0].volunteerMinutes,type==="service"?60:0);
    assert.doesNotMatch(JSON.stringify(mine),/10101|가상학생1|개별 기록|보완 요청|가상 활동 내용|roster|rules|history|observations|reflection/);
    for (const actor of [student(2),{...student(0),name:"다른 이름"},other])
      assert.deepEqual(view(state,actor).projects,[]);
    for (const actor of [owner,reviewer,admin]) assert.deepEqual(view(state,actor).projects,[final]);
    for (const op of ["withdraw","apply","saveReport","review","returnReport","approve"])
      denied(()=>act(state,op,admin,{},"변경"));
  });
}

test("신청은 현 학년도 학생·담당교사와 대조하고 명단 중복과 중복 신청을 차단한다",()=>{
  for (const patch of [
    {teacherId:other.id},{teacherId:"missing"},{type:"unknown"},{title:"   "},{members:[]},
    {members:[roster[0],roster[0]]},{members:[{...roster[0],sid:"99999"}]},
    {members:[{...roster[0],name:"이름 불일치"}]},{members:[{...roster[0],sid:"1010"}]},
  ]) denied(()=>act(initial(),"apply",owner,patch));
  denied(()=>act(initial(),"apply",owner,{},"",{year:2026}));
  denied(()=>act(initial(),"apply",student(0)));
  const existing=act(initial(),"apply");
  const again=()=>act(existing,"apply",other,application({teacherId:other.id,title:"  가상활 동 "}),"",{id:"project-b"});
  denied(again);
  denied(()=>act(existing,"withdraw",owner));
  const withdrawn=act(existing,"withdraw",owner,{},"운영 취소");
  assert.equal(withdrawn.projects[0].status,"withdrawn");
  assert.deepEqual(view(withdrawn,student(0)).projects,[]);
  const fresh=act(withdrawn,"apply",owner,application(),"",{id:"project-b"});
  assert.equal(fresh.projects.length,2);
});

test("담당자·상태·직전 버전과 교차 검증하고 검토 도중 명단이 달라지면 멈춘다",()=>{
  const state=submitted();
  const selected=state.projects[0];
  assert.equal(canAct(selected,"acceptPlan",owner),false);
  denied(()=>act(state,"acceptPlan",owner));
  denied(()=>act(state,"acceptPlan",other));
  denied(()=>act(state,"approve",reviewer));
  denied(()=>act(state,"acceptPlan",reviewer,{revision:selected.revision-1}));
  denied(()=>act(state,"acceptPlan",reviewer,{},"",{roster:roster.slice(1)}));
  denied(()=>act(state,"acceptPlan",reviewer,{},"",{teachers:[other]}));
  const approved=act(state,"acceptPlan",reviewer);
  denied(()=>act(approved,"saveReport",other,{teacherId:other.id}));
  denied(()=>act(approved,"submitReport",student(0),report));
  const returned=act(act(approved,"submitReport",owner,report),"returnPlan",reviewer,{},"재검토");
  for(const patch of [{members:[roster[2]]},{teacherId:other.id},{type:"research"}])
    denied(()=>act(returned,"apply",admin,patch));
});

test("일정 누락·일자 중복·수업·공휴일과 잘못된 실적·불참 기록을 제출하지 못한다",()=>{
  const applied=act(initial(),"apply");
  for (const partial of [{purpose:" "},{method:""},{expected:""},{plan:[]},
      {plan:[slot(),slot()]},{plan:[slot("2027-05-05")]},{plan:[slot("2027-04-06",{start:"15:30"})]},
      {plan:[slot("2027-04-06",{content:" "})]},{plan:[slot("2027-04-06",{place:" "})]}])
    denied(()=>act(applied,"submitPlan",owner,{...proposal,...partial}));
  const state=planned();
  for (const partial of [{result:" "},{reflection:""},{actual:[]},{actual:[slot("2027-06-11")]},
      {actual:[slot("2027-04-06",{end:"16:00"})]},
      ...[["10101","10102"],["20103"],["10101","10101"]].map(absent=>({actual:[slot("2027-04-06",{absent})]}))])
    denied(()=>act(state,"submitReport",owner,{...report,...partial}));
  const changed=act(state,"submitReport",owner,{...report,actual:[slot("2027-04-06",{end:"18:00"})]});
  assert.equal(studentStats(changed.projects[0],"10101").minutes,90);
  const review=act(changed,"review",reviewer);
  denied(()=>act(review,"approve",admin,{},"",{events:[{date:"2027-04-06",kind:"휴업일"}]}));
  const research=act(initial(),"apply",owner,{type:"research"});
  for(const p of [{end:"18:00"},{start:"12:30",end:"13:30"}])
    denied(()=>act(research,"submitPlan",owner,{...proposal,plan:[slot("2027-04-06",p)]}));
});

test("관리자만 검토 권한을 위임하고 최신 권한과 제한 일정을 다시 확인한다",()=>{
  const state=submitted();
  for (const actor of [other,owner,reviewer,student(0)]) denied(()=>settings(state,actor,{reviewerIds:[other.id]}));
  denied(()=>settings(state,admin,{reviewerIds:["missing"]}));
  const delegated=settings(state,admin,{reviewerIds:[other.id]});
  assert.ok(view(delegated,other).actor.reviewer);
  assert.equal(act(delegated,"acceptPlan",other).projects[0].status,"planned");
  denied(()=>settings(delegated,admin,{},0));
  denied(()=>settings(delegated,other,{reviewerIds:[]}));
  const blocked=settings(delegated,other,{blocks:[{id:"meeting",kind:"meeting",label:"내부 회의",date:"2027-04-06",start:"16:45",end:"17:45",teacherId:owner.id}]});
  denied(()=>act(blocked,"acceptPlan",other));
  assert.equal(view(blocked,owner).rules.blocks[0].label,"");
  const revoked=settings(delegated,admin,{reviewerIds:[]});
  assert.equal(view(revoked,other).actor.reviewer,false);
  denied(()=>act(revoked,"acceptPlan",other));
});

test("다른 담당자의 자료 본문과 명단을 숨기면서 공통 학생의 일정 충돌을 검사한다",()=>{
  const state=act(submitted(),"apply",other,application({teacherId:other.id,title:"두 번째 활동",members:[roster[0],roster[2]]}),"",{id:"project-b"});
  const visible=view(state,other);
  assert.equal(visible.projects.length,1);
  assert.equal(visible.conflicts.length,1);
  assert.deepEqual(visible.conflicts[0].members,[{sid:roster[0].sid}]);
  assert.doesNotMatch(JSON.stringify(visible.conflicts),/10102|가상학생|가상 활동|가상 장소|목적|기대 효과|개별 기록/);
  assert.ok(projectIssues({...visible.projects[0],...proposal},"plan",visible).some(m=>m.includes("학생")));
  denied(()=>act(state,"submitPlan",other,proposal));
  const different=act(state,"submitPlan",other,{...proposal,plan:[slot("2027-04-06",{start:"17:30",end:"18:30"})]});
  assert.equal(view(different,admin).projects.length,2);
});

test("임시 저장은 미완성 입력을 보존하되 금지된 일정과 초과한 데이터는 반영하지 않는다",()=>{
  const applied=act(initial(),"apply");
  const draft=act(applied,"savePlan",owner,{purpose:"진행 중",plan:[slot("2027-04-06",{end:"",content:""})]});
  assert.equal(draft.projects[0].plan[0].end,"");
  assert.equal(draft.projects[0].status,"applied");
  denied(()=>act(draft,"submitPlan",owner));
  for (const patch of [
    {plan:[slot("2027-05-05")]},{plan:[slot("2027-04-31")]},{plan:[slot("2027-04-06",{end:"16:00"})]},
    {plan:[slot(),slot()]},{plan:Array(61).fill(slot())},{plan:[slot("2027-04-06",{content:"가".repeat(1501)})]},
    {purpose:"가".repeat(3001)},
  ]) denied(()=>act(draft,"savePlan",owner,patch));
  assert.throws(()=>act(draft,"savePlan",owner,{plan:[slot("2027-04-10"),slot("2027-04-13"),slot("2027-04-18")]}),
    /1회차 · 토요일에는.*3회차 · 일요일에는/);
  const saved=act(planned(),"saveReport",owner,{...report,reflection:""});
  assert.equal(saved.projects[0].status,"planned");
  assert.doesNotMatch(JSON.stringify(view(saved,student(0))),/운영 결과|개별 기록|가상 장소/);
  denied(()=>act(saved,"submitReport",owner));
});

test("실적 제출은 한국 날짜 경계를 따르고 나중에 생긴 충돌은 심의 확정 직전에도 확인한다",()=>{
  const state=planned();
  const body={...report,actual:[slot("2027-06-10")]};
  denied(()=>act(state,"submitReport",owner,body,"",{now:"2027-06-09T14:59:59.999Z"}));
  const submitted=act(state,"submitReport",owner,body,"",{now:"2027-06-09T15:00:00.000Z"});
  const reviewed=act(submitted,"review",reviewer);
  const stale=settings(reviewed,reviewer,{blocks:[
    {id:"leave",date:"2027-06-10",kind:"leave",teacherId:owner.id,start:"17:20",end:"18:20"},
  ]});
  denied(()=>act(stale,"approve",admin));
  assert.equal(stale.projects[0].status,"reviewed");
  assert.equal(view(stale,student(0)).projects[0].volunteerMinutes,0);
});

test("다른 학년도 신청과 학사일정에 시각이 기재된 필수 회의의 충돌을 거부한다",()=>{
  denied(()=>act(initial(),"apply",owner,{year:2026}));
  const state=act(initial(),"apply");
  for(const event of [{label:"교직원회의 16:30~17:20"},{label:"전학공",startTime:"16:30",endTime:"17:30"}]) {
    denied(()=>act(state,"submitPlan",owner,proposal,"",{events:[{...event,date:proposal.plan[0].date}]}));
  }
});

test("프봉 계획서와 보고서의 봉사 영역을 단계별로 저장하고 예전 화면의 요청에서도 보존한다",()=>{
  const state=act(initial(),"apply");
  denied(()=>act(state,"savePlan",owner,{...proposal,planArea:"임의 영역"}));
  const proposed=act(state,"savePlan",owner,{...proposal,planArea:"캠페인활동",reportArea:"이웃돕기활동"});
  assert.equal(proposed.projects[0].planArea,"캠페인활동");
  assert.equal(proposed.projects[0].reportArea,undefined);
  const sent=act(proposed,"submitPlan",owner,{planArea:"환경보호활동"});
  const ready=act(sent,"acceptPlan",reviewer,{planArea:"캠페인활동"});
  assert.equal(ready.projects[0].planArea,"환경보호활동");
  denied(()=>act(ready,"saveReport",owner,{...report,reportArea:"영역 오류"}));
  const saved=act(ready,"saveReport",owner,{...report,reportArea:"이웃돕기활동",planArea:"캠페인활동"});
  const {planArea,reportArea,...oldProject}=saved.projects[0];
  assert.equal(planArea,"환경보호활동");
  assert.equal(reportArea,"이웃돕기활동");
  const resaved=applyProjectAction(saved,context(owner),{op:"saveReport",project:oldProject});
  const result=view(resaved,owner).projects[0];
  assert.equal(result.planArea,planArea);
  assert.equal(result.reportArea,reportArea);
  assert.doesNotMatch(JSON.stringify(view(resaved,student(0))),/planArea|reportArea/);
  const research=act(act(initial(),"apply",owner,{type:"research"}),"savePlan",owner,{...proposal,planArea:"캠페인활동"});
  assert.equal(research.projects[0].planArea,undefined);
});

test("담당교사는 검토 전 제출을 취소해 고치고, 보완 뒤 다시 낸 문서는 보완 상태로 돌아간다",()=>{
  const sent=submitted();
  for(const actor of [other,reviewer,student(0)]) denied(()=>act(sent,"cancelPlan",actor));
  denied(()=>act(sent,"cancelReport"));
  assert.equal(canAct(view(sent,owner).projects[0],"cancelPlan",owner),true);
  const draft=act(sent,"cancelPlan").projects[0];
  assert.equal(draft.status,"applied");
  assert.equal(draft.purpose,proposal.purpose);
  assert.equal(draft.history.at(-1).action,"cancelPlan");
  denied(()=>act(planned(),"cancelPlan"));

  const back=act(sent,"returnPlan",reviewer,{},"장소를 적어 주세요");
  const again=act(act(back,"submitPlan",owner,proposal),"cancelPlan").projects[0];
  assert.deepEqual([again.status,again.note],["planReturned","장소를 적어 주세요"]);

  const reported=act(planned(),"submitReport",owner,report);
  const open=act(reported,"cancelReport");
  assert.equal(open.projects[0].status,"planned");
  assert.equal(open.projects[0].result,report.result);
  assert.equal(act(open,"submitReport",owner,report).projects[0].status,"reportSubmitted");
  denied(()=>act(act(reported,"review",reviewer),"cancelReport"));
});
