import React, { useRef, useState } from "react";
import { Maximize2, X, CalendarDays, FileCheck2 } from "lucide-react";
import { projectOutputDocument } from "./projectDocuments.js";
import { planFields } from "./ProjectWriting.jsx";
import "./projectPlanProof.css";

// 출력과 같은 블록을 사용해 정렬, 학번 전환, 봉사 영역과 서명란이 따로 바뀌지 않게 한다.
function PlanPaper({doc}) {
  return <article className="vppf-paper" aria-label="계획서 미리보기">
    <div className="vppf-banner">{doc.banner}</div>
    <h3>{doc.title}</h3>
    {doc.blocks.map(block=><div className="vppf-part" key={block.label}>
      {block.label && <h4>{block.label}</h4>}
      {block.headers ? <div className="vppf-grid">
        <table aria-label={block.label || "프로젝트 정보"}>
          <colgroup>{block.widths.map((w,i)=><col key={i} style={{width:w+"%"}}/>)}</colgroup>
          <thead><tr>{block.headers.map(h=><th key={h} scope="col">{h}</th>)}</tr></thead>
          <tbody>{block.rows.map((row,i)=><tr key={i}>
            {row.map((cell,j)=><td key={j} data-label={block.headers[j]}>{cell}</td>)}
          </tr>)}</tbody>
        </table>
      </div> : <p>{block.text}</p>}
    </div>)}
    <div className="vppf-sign">
      {doc.notice && <p>{doc.notice}</p>}
      <div>{doc.signDate}</div><div>{doc.sign}</div>
    </div>
  </article>;
}

export default function ProjectPlanProof({project,data,readOnly,update,onEditSchedule,onEditOverview,dirty}) {
  const dialog=useRef(null);
  const [expanded,setExpanded]=useState(false);
  const doc=projectOutputDocument({...project,preview:data.preview},"plan");
  return <div className="vppf">
    <div className="vppf-head">
      <strong><FileCheck2 size={17}/>출력 미리보기</strong>
      {dirty && <span role="status">저장 전 내용입니다. 출력하려면 먼저 저장하세요.</span>}
      <div className="vppf-actions">
        {!readOnly && <button type="button" data-kdn-bare className="vp-btn small vppf-overview" onClick={onEditOverview}>개요 수정</button>}
        <button type="button" data-kdn-bare className="vp-btn small" onClick={onEditSchedule}>
          <CalendarDays size={15}/>{readOnly?"일정 보기":"일정 수정"}</button>
        <button type="button" data-kdn-bare className="vp-btn small" onClick={()=>{
          setExpanded(true);
          dialog.current.showModal();
          dialog.current.scrollTop=0;
        }}><Maximize2 size={15}/>크게 보기</button>
      </div>
    </div>
    <div className="vppf-layout" data-editable={!readOnly}>
      {!readOnly && <div className="vppf-corrections">
        <strong>문구 수정</strong>
        {planFields.map(([key,label])=><label key={key}>{label}
          <textarea rows={4} maxLength={3000} aria-label={label+" 수정"} value={project[key] || ""}
            onChange={e=>update({[key]:e.target.value})}/>
        </label>)}
      </div>}
      <PlanPaper doc={doc}/>
    </div>
    <dialog ref={dialog} className="vppf-zoom" aria-label="계획서 크게 보기" onClose={()=>setExpanded(false)}>
      <div className="vppf-head"><strong>{dirty?"미리보기 · 저장 전":"계획서 확인"}</strong>
        <button type="button" data-kdn-bare className="vp-btn small" onClick={()=>dialog.current.close()}>
          <X size={16}/>닫기</button>
      </div>
      {expanded && <PlanPaper doc={doc}/>}
    </dialog>
  </div>;
}
