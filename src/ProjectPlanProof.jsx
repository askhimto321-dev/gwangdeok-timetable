import React, { useLayoutEffect, useRef, useState } from "react";
import { Maximize2, X, FileCheck2 } from "lucide-react";
import { projectOutputDocument } from "./projectDocuments.js";
import { sheetMarkup } from "./servicePrint.js";
import { FieldTag, planFields } from "./ProjectWriting.jsx";
import "./projectPlanProof.css";

// 출력과 같은 블록을 사용해 정렬, 학번 전환, 봉사 영역과 서명란이 따로 바뀌지 않게 한다.
// 프봉 계획서는 인쇄와 똑같은 학교 양식을 보여 준다. 홈페이지의 표 색과 정렬이 섞이지 않게 따로 떼어 그린다.
// 입력값은 sheetMarkup에서 모두 이스케이프한다.
export function SchoolForm({doc,label}) {
  const box=useRef(null);
  const {css,body}=sheetMarkup(doc);
  const html="<style>"+css+"</style>"+body;
  useLayoutEffect(()=>{
    const root=box.current.shadowRoot || box.current.attachShadow({mode:"open"});
    root.innerHTML=html;
  },[html]);
  return <article className="vppf-paper vppf-form" aria-label={label+" 미리보기"}><div ref={box}/></article>;
}

function PlanPaper({doc}) {
  if (doc.serviceForm) return <SchoolForm doc={doc} label="계획서"/>;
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

export default function ProjectPlanProof({project,data,readOnly,update}) {
  const dialog=useRef(null);
  const [expanded,setExpanded]=useState(false);
  const doc=projectOutputDocument({...project,preview:data.preview},"plan");
  return <div className="vppf">
    <div className="vppf-head">
      <strong><FileCheck2 size={18}/>학교 양식 미리보기</strong>
      <div className="vppf-actions">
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
        {planFields.map(([key,label])=><label key={key}><FieldTag name={key}>{label}</FieldTag>
          <textarea rows={4} maxLength={3000} aria-label={label+" 수정"} value={project[key] || ""}
            onChange={e=>update({[key]:e.target.value})}/>
        </label>)}
      </div>}
      <PlanPaper doc={doc}/>
    </div>
    <dialog ref={dialog} className="vppf-zoom" aria-label="계획서 크게 보기" onClose={()=>setExpanded(false)}>
      <div className="vppf-head"><strong>학교 양식 미리보기</strong>
        <button type="button" data-kdn-bare className="vp-btn small" onClick={()=>dialog.current.close()}>
          <X size={16}/>닫기</button>
      </div>
      {expanded && <PlanPaper doc={doc}/>}
    </dialog>
  </div>;
}
