import React from "react";
import { Check, ClipboardCheck } from "lucide-react";
import LoadState from "./LoadState.jsx";
import { WORK_YEAR } from "./schoolYear.js";
import { validateSlots } from "./projectRules.js";
import "./projectTools.css";

const steps=[
  ["apply","프로젝트 신청","신청","담당교사 · 학생 명단"],
  ["plan","계획서 입력","계획서","활동 계획 · 반복 일정"],
  ["actual","보고서 입력","보고서","출결 · 후기 · 사진"],
  ["results","결과 확인","결과","학생 실적 · 교사 현황"],
];
// 프봉 계획서는 세 화면으로 나눠 쓴다. 큰 단계와 작은 단계를 두 줄로 겹치지 않고 한 줄에 순서대로 놓는다.
const planStages=[
  ["overview","개요 작성","개요","활동 목적 · 운영 방법 · 기대 효과"],
  ["schedule","회차별 활동","회차","날짜 · 시간 · 장소 · 활동 내용"],
  ["proof","확인·제출","확인","학교 양식 미리보기 · 계획 제출"],
];
export function ProjectSteps({project,step,go,waiting,busy,stage,data}) {
  const {id,status}=project;
  const done=id && status!=="withdrawn" ? [
    status!=="draft",
    ["planned","reportSubmitted","reviewed","approved","reportReturned"].includes(status),
    ["reportSubmitted","reviewed","approved"].includes(status),
    status==="approved",
  ] : [];
  const items=steps.flatMap(([key,label,short,hint],i)=>key==="plan" && stage ? planStages.map(([part,...text])=>({
    key,part,text,on:step===key && stage===part,
    done:done[1] || !!id && status!=="withdrawn" && (part==="overview" ? [project.purpose,project.method,project.expected].every(v=>v?.trim()) :
      part==="schedule" && project.plan?.length>0 && !validateSlots(project,"plan",data).length),
  })) : [{key,text:[label,short,hint],on:step===key,done:!!done[i]}]);
  return <nav className="vp-steps" data-split={!!stage} aria-label="프로젝트 업무 단계">
    {items.map(({key,part,text:[label,short,hint],on,done:finished},i)=><button type="button" data-kdn-bare key={part||key}
      data-vp-guide={part && part!=="overview"?undefined:key} data-vp-stage={part} data-complete={finished} title={hint}
      aria-label={label+(key==="results" && waiting>0?" 대기 "+waiting+"건":"")+(finished?" 완료":"")}
      aria-current={on?"step":undefined} disabled={busy} onClick={()=>{if(!on)go(key,part);}}>
      <span className="vp-index">{finished && !on?<Check size={16} strokeWidth={2.8} aria-hidden="true"/>:i+1}</span>
      <span className="vp-caption"><b>{label}</b><b className="vp-short">{short}</b>
        {key==="results" && waiting>0 && <small><span>대기 </span>{waiting}</small>}
      </span>
    </button>)}
  </nav>;
}

export function ProjectHeading({year,mode,scope,children}){
  return <div className="vp-heading">
    <div className="vp-name">
      <ClipboardCheck size={23} aria-hidden="true"/>
      <h2>{scope || "프봉·학주프"}</h2>
      {mode!=="practice" && <span>{year}학년도</span>}
    </div>
    {mode==="prepare" && <strong className="vp-real">관리자 · 실제 저장</strong>}
    {children}
  </div>;
}

// 코드와 자료를 순서대로 불러올 때도 다른 업무로 이동할 수 있게 같은 머리글을 쓴다.
export function ProjectPending({mode, switcher, error, onRetry}) {
  const practice=mode==="practice";
  return <div className="vp vp-office">
    <div className="vp-panel">
      <div className="vp-band">
        <ProjectHeading mode={mode} year={mode==="prepare"?2027:WORK_YEAR}>
          {practice && <div className="vp-practice"><b>2027 미리보기</b></div>}
        </ProjectHeading>
        <div className="vp-actions">{switcher}</div>
      </div>
      <div className="vp-path"><ProjectSteps project={{}} busy/></div>
    </div>
    <LoadState title={practice?"가상 프로젝트":"프로젝트 목록"} error={error} onRetry={onRetry} action="다시 조회"/>
  </div>;
}
