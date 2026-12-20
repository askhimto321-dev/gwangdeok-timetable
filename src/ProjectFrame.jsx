import React from "react";
import { Check, ChevronRight } from "lucide-react";
import LoadState from "./LoadState.jsx";
import { WORK_YEAR } from "./schoolYear.js";
import "./projectTools.css";

const steps=[
  ["apply","프로젝트 신청","담당교사 · 학생 명단"],
  ["plan","계획서 입력","활동 계획 · 반복 일정"],
  ["actual","보고서 입력","출결 · 후기 · 사진"],
  ["results","결과 확인","학생 실적 · 교사 현황"],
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
    {steps.map(([key,label,hint],i)=><button type="button" data-kdn-bare key={key} data-vp-guide={key} data-complete={!!done[i]} title={hint}
      aria-current={step===key?"step":undefined} disabled={busy} onClick={()=>{if(step!==key)go(key);}}>
      <span className="vp-index">{done[i]?<Check size={18} strokeWidth={2.6} aria-label="완료"/>:i+1}</span>
      <span className="vp-caption"><b>{label}{key==="results" && waiting>0 && <small>대기 {waiting}</small>}</b>
        <span className="vp-stage-hint">{hint}</span>
      </span>
      {i<steps.length-1 && <ChevronRight className="vp-chevron" size={18} aria-hidden="true"/>}
    </button>)}
  </nav>;
}

// 코드와 자료를 순서대로 불러올 때도 다른 업무로 이동할 수 있게 같은 머리글을 쓴다.
export function ProjectPending({mode, switcher, error, onRetry}) {
  const practice=mode==="practice";
  return <div className="vp vp-office">
    <div className="vp-panel">
      <div className="vp-band">
        <div className="vp-heading">
          {!practice && <span>{mode==="prepare"?2027:WORK_YEAR}학년도</span>}<h2>프로젝트 관리</h2>
          {practice && <div className="vp-practice"><b>2027 미리보기</b></div>}
          {mode==="prepare" && <strong className="vp-real">관리자 · 실제 저장</strong>}
        </div>
        <div className="vp-actions">{switcher}</div>
      </div>
      <ProjectSteps project={{}} busy/>
    </div>
    <LoadState title={practice?"가상 프로젝트":"프로젝트 목록"} error={error} onRetry={onRetry} action="다시 조회"/>
  </div>;
}
