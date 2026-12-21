import React from "react";
import { Check, ClipboardCheck } from "lucide-react";
import LoadState from "./LoadState.jsx";
import { WORK_YEAR } from "./schoolYear.js";
import "./projectTools.css";

const steps=[
  ["apply","프로젝트 신청","신청","담당교사 · 학생 명단"],
  ["plan","계획서 입력","계획서","활동 계획 · 반복 일정"],
  ["actual","보고서 입력","보고서","출결 · 후기 · 사진"],
  ["results","결과 확인","결과","학생 실적 · 교사 현황"],
];
export function ProjectSteps({project,step,go,waiting,busy}) {
  const {id,status}=project;
  const done=id && status!=="withdrawn" ? [
    status!=="draft",
    ["planned","reportSubmitted","reviewed","approved","reportReturned"].includes(status),
    ["reportSubmitted","reviewed","approved"].includes(status),
    status==="approved",
  ] : [];
  return <nav className="vp-steps" aria-label="프로젝트 업무 단계">
    {steps.map(([key,label,short,hint],i)=><button type="button" data-kdn-bare key={key} data-vp-guide={key} data-complete={!!done[i]} title={hint} aria-label={label+(key==="results" && waiting>0?" 대기 "+waiting+"건":"")+(done[i]?" 완료":"")}
      aria-current={step===key?"step":undefined} disabled={busy} onClick={()=>{if(step!==key)go(key);}}>
      <span className="vp-index">{done[i] && step!==key?<Check size={16} strokeWidth={2.8} aria-hidden="true"/>:i+1}</span>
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
