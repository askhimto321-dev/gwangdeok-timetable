import React from "react";
import { Check, ClipboardCheck, FileText } from "lucide-react";
import LoadState from "./LoadState.jsx";
import { WORK_YEAR } from "./schoolYear.js";
import { forms, projectStages, stageDone, stageGroups } from "./projectStages.js";
import "./projectTools.css";
import "./projectSteps.css";

// 같은 양식을 채우는 탭을 한 묶음으로 두고, 묶음 위에 양식 이름을 적는다.
export function ProjectSteps({project,step,go,waiting,busy,stage,split=false,data}) {
  const stages=projectStages(project.type,split);
  const kinds=forms[project.type] || {};
  let n=0;
  return <nav className="vp-steps" data-forms={!!project.type} aria-label="프로젝트 업무 단계">
    {stageGroups(stages).map(({form,stages:items},g)=><div className="vp-step-group" key={g} role="group" data-form={form}
      aria-label={kinds[form]?.title}>
      {kinds[form] && <span className="vp-form-name" title={kinds[form].title}><FileText size={14} aria-hidden="true"/>{kinds[form].name}</span>}
      <div>{items.map(item=>{
        const {key,part,label,short,hint}=item,finished=stageDone(project,item,data);
        const on=step===key && (!part || part===stage);
        n++;
        return <button type="button" data-kdn-bare key={part||key}
          data-vp-guide={!part || ["overview","report","attendance"].includes(part) ? key : undefined} data-vp-key={key} data-vp-stage={part}
          data-complete={finished} title={hint}
          aria-label={label+(key==="results" && waiting>0?" 대기 "+waiting+"건":"")+(finished?" 완료":"")}
          aria-current={on?"step":undefined} disabled={busy} onClick={()=>{if(!on)go(key,part);}}>
          <span className="vp-index">{finished && !on?<Check size={14} strokeWidth={3} aria-hidden="true"/>:n}</span>
          <span className="vp-caption"><b>{label}</b><b className="vp-short">{short}</b>
            {key==="results" && waiting>0 && <small><span>대기 </span>{waiting}</small>}
          </span>
        </button>;
      })}</div>
    </div>)}
  </nav>;
}

export function ProjectHeading({year,mode,scope,real=mode==="prepare",children}){
  return <div className="vp-heading">
    <div className="vp-name">
      <ClipboardCheck size={23} aria-hidden="true"/>
      <h2>{scope || "프봉·학주프"}</h2>
      {mode!=="practice" && <span>{year}학년도</span>}
    </div>
    {real && <strong className="vp-real">관리자 · 실제 저장</strong>}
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
