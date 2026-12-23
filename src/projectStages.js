// 업무 단계와 학교 양식의 연결. 탭 하나가 어느 양식의 어느 칸을 채우는지 여기에서만 정한다.
import { creditLimit, savedCredit } from "./projectFlow.js";
import { contentIssues, isFiller, orderIssues, validateSlots } from "./projectRules.js";

export const forms = {
  service:{
    plan:{name:"계획서",title:"학생주도 프로젝트 봉사활동 계획서"},
    report:{name:"운영 보고서",code:"서식 3-2",title:"학생주도 프로젝트 봉사활동 운영 보고서"},
    certificate:{name:"실시 확인서",title:"학교교육계획에 의한 단체봉사활동 실시 확인서"},
  },
  research:{
    plan:{name:"계획서",title:"학생주도성프로젝트 운영 계획서"},
    attendance:{name:"출석부",title:"학생 주도성 프로젝트 활동 출석부"},
    report:{name:"최종 보고서",title:"학생 주도성 프로젝트 활동 최종 보고서"},
  },
};
export const formKinds = type => Object.keys(forms[type] || {});

const first={key:"apply",label:"프로젝트 신청",short:"신청",hint:"담당교사 · 학생 명단"};
const last={key:"results",label:"결과 확인",short:"결과",hint:"학생 실적 · 교사 현황"};
const planPage={key:"plan",label:"계획서 입력",short:"계획서",hint:"활동 계획 · 반복 일정",form:"plan"};
const reportPage={key:"actual",label:"보고서 입력",short:"보고서",hint:"출결 · 후기 · 사진"};
const planParts=[
  {key:"plan",part:"overview",label:"개요 작성",short:"개요",hint:"활동 목적 · 운영 방법 · 기대 효과",form:"plan"},
  {key:"plan",part:"schedule",label:"회차별 활동",short:"회차",hint:"날짜 · 시간 · 장소 · 활동 내용",form:"plan"},
  {key:"plan",part:"proof",label:"확인·제출",short:"확인",hint:"학교 양식 미리보기 · 계획 제출",form:"plan"},
];
const reportParts={
  service:[
    {key:"actual",part:"report",label:"보고서 입력",short:"보고서",hint:"실제 활동 · 출결 · 사진 · 느낀 점",form:"report"},
    {key:"actual",part:"hours",label:"봉사시간",short:"시간",hint:"학생별 인정 시간 · 일괄 입력",form:"certificate"},
  ],
  research:[
    {key:"actual",part:"attendance",label:"출석 입력",short:"출석",hint:"활동 날짜와 시간 · 학생별 출석",form:"attendance"},
    {key:"actual",part:"final",label:"보고서 입력",short:"보고서",hint:"활동 내용 · 결과 · 학생별 소감 · 사진",form:"report"},
    {key:"actual",part:"records",label:"생기부 내용",short:"생기부",hint:"학생별 생활기록부 문구"},
  ],
};

// 유형을 아직 모르는 목록 화면은 네 단계만 보여 준다.
export function projectStages(type,splitPlan=false) {
  if(!forms[type])return [first,{...planPage,form:undefined},reportPage,last];
  return [first,...(splitPlan && type==="service" ? planParts : [planPage]),...reportParts[type],last];
}
// 같은 양식을 쓰는 탭은 한 묶음으로 잇는다.
export function stageGroups(stages) {
  const groups=[];
  for(const stage of stages){
    const before=groups.at(-1);
    if(stage.form && before?.form===stage.form)before.stages.push(stage);
    else groups.push({form:stage.form,stages:[stage]});
  }
  return groups;
}

// 보고서와 따로 저장하는 탭. 진행 상태를 바꾸지 않는다.
export const sideOps={hours:"saveCredits",records:"saveRecord"};
export const saveOp=(step,part)=>sideOps[part] || (step==="plan"?"savePlan":"saveReport");
export const firstPart=(type,editable)=>type==="research" ? (editable?"attendance":"final") : "report";
const formOf={overview:"plan",schedule:"plan",proof:"plan",report:"report",hours:"certificate",attendance:"attendance",final:"report",records:null};
export const stageForm=(step,part)=>step==="plan" ? "plan" : step==="actual" ? formOf[part] ?? null : null;

const rest=["reportSubmitted","reviewed","approved"];
export function stageDone(p,{key,part},data) {
  if(!p.id || p.status==="withdrawn")return false;
  const planned=["planned","reportReturned",...rest].includes(p.status), reported=rest.includes(p.status);
  if(key==="apply")return p.status!=="draft";
  if(key==="results")return p.status==="approved";
  if(key==="plan")return planned || (part==="overview" ? [p.purpose,p.method,p.expected].every(v=>v?.trim() && !isFiller(v)) :
    part==="schedule" ? p.plan?.length>0 && !!p.planArea && ![validateSlots(p,"plan",data),orderIssues(p.plan),contentIssues(p.plan)].flat().length : false);
  if(part==="hours")return p.members.length>0 && p.members.every(m=>savedCredit(p,m.sid)!==null);
  if(part==="records")return p.members.length>0 && p.members.every(m=>p.records?.[m.sid]?.trim());
  if(part==="attendance")return reported || planned && p.actual?.length>0 && !validateSlots(p,"actual",data).length;
  return reported;
}

export function hoursIssue(p) {
  const wrong=p.members.find(({sid})=>{
    const n=p.credits?.[sid];
    return n!==undefined && (!Number.isInteger(n) || n<0 || n>creditLimit(p,sid));
  });
  return wrong ? wrong.sid+" 학생의 봉사시간을 확인하세요." : "";
}
