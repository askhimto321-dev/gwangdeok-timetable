import React,{useLayoutEffect,useRef,useState} from "react";
import { ArrowLeft, ArrowRight, Check, Compass, FileDown, Files, FileText, Printer, X } from "lucide-react";
import { projectIssues } from "./projectFlow.js";
import { blankProjectDocument, downloadProjectHwpx, downloadProjectPdf, printProject } from "./projectDocuments.js";
import "./projectTools.css";

const steps=[
  ["apply","프로젝트 신청","유형 · 담당교사 · 학생"],
  ["plan","계획서 입력","활동 계획 · 일정 검토"],
  ["actual","보고서 입력","실제 활동 · 출결 · 결과"],
  ["results","결과 확인","학생 실적 · 교사 현황"],
];
export function ProjectSteps({step,go,waiting,busy}) {
  return <nav className="vp-steps" aria-label="프로젝트 업무 단계">
    {steps.map(([key,label,hint],i)=><button type="button" data-kdn-bare key={key} data-vp-guide={key}
      aria-current={step===key?"step":undefined} disabled={busy} onClick={()=>{if(step!==key)go(key);}}>
      <span className="vp-index">{i+1}</span>
      <span className="vp-caption"><b>{label}{key==="results" && waiting>0 && <small>대기 {waiting}</small>}</b>
        <span>{hint}</span></span>
    </button>)}
  </nav>;
}

const guideLines=[
  ["apply","프로젝트를 신청하세요","프봉과 학주프 중 유형을 고르고 담당교사와 참여 학생을 등록합니다. 첫 학생이 대표가 되며 이후 변경할 수 있습니다."],
  ["create","새 프로젝트 만들기","‘새 신청’을 누르면 빈 신청서가 열립니다. 기존 신청은 목록에서 골라 이어서 작업하세요."],
  ["plan","계획을 세우고 제출하세요","‘작성 예시’를 보며 목적과 운영 방법, 기대 효과를 적으세요. 반복되는 활동은 ‘행 복사’ 후 새 날짜를 선택하세요."],
  ["actual","실제 활동을 기록하세요","계획 승인 후 일정을 불러와 실제 활동일과 시간으로 고치세요. 행을 복사해도 불참 명단은 복사되지 않으니 매 회차 출결을 확인하세요."],
  ["results","검토와 실적 확인","학생별 봉사 인정 시간과 교사별 담당 건수를 확인합니다. 검토 담당자는 보완을 요청하거나 심의를 마친 프봉을 확정할 수 있습니다."],
  ["templates","빈 양식이 필요할 때","프봉과 학주프의 계획서·보고서, 프봉 확인서를 빈 양식으로 받습니다. 학생 정보는 포함되지 않습니다."],
  ["output","작성한 문서 내려받기","목록에서 출력할 문서를 고르세요. 작성본은 저장 후에, 프봉 확인서는 결과 확정 후에 받을 수 있습니다. 한글과 PDF는 바로 다운로드됩니다."],
  ["settings","활동할 수 없는 시간 지정","학교 일정과 수업시간을 점검하고 출장·연가·보충수업 등 추가로 피해야 할 시간을 등록하세요."],
];
function useModal(ref) {
  useLayoutEffect(()=>{
    const el=ref.current;
    el.showModal();
    return ()=>el.close();
  },[ref]);
}

// 실제 단계·선택·입력값은 바꾸지 않는다. 현재 화면에 있는 버튼만 따라간다.
export function ProjectTour({root,close,prepare}) {
  const modal=useRef(null), card=useRef(null);
  const [stops]=useState(()=>guideLines.flatMap(([key,title,body])=>{
    const el=root.current.querySelector('[data-vp-guide="'+key+'"]');
    if(!el || !el.getClientRects().length) return [];
    return [{el,title,body:key==="apply"&&prepare?"이 화면은 2027학년도에 실제로 저장됩니다. 학생 명단이 없어도 담당교사와 프로젝트명을 정하면 신청과 계획을 초안으로 보관할 수 있습니다.":body}];
  }));
  const [index,setIndex]=useState(0);
  const [startY]=useState(()=>window.scrollY);
  const stop=stops[index];
  useModal(modal);
  useLayoutEffect(()=>()=>window.scrollTo({top:startY,behavior:"instant"}),[startY]);
  useLayoutEffect(()=>{
    const el=stop.el;
    const frame=modal.current;
    // 한쪽에 공간이 부족하면 대상을 이동해 안내와 강조 영역을 함께 보이게 한다.
    const fit=()=>{
      let r=el.getBoundingClientRect();
      const h=window.innerHeight, need=card.current.scrollHeight+28;
      if(r.top<Math.min(135,h/3) || r.bottom>h-16) {
        el.scrollIntoView({block:"center",inline:"nearest",behavior:"instant"});
        r=el.getBoundingClientRect();
      }
      if(Math.max(r.top,h-r.bottom)<need){
        window.scrollBy({top:r.bottom-h+20,behavior:"instant"});
        r=el.getBoundingClientRect();
        if(r.top<need && h-r.bottom<need && r.bottom<h*.65)
          window.scrollBy({top:r.top-16,behavior:"instant"});
      }
    };
    const measure=()=>{
      const r=el.getBoundingClientRect(), w=window.innerWidth,h=window.innerHeight;
      const above=r.top>h-r.bottom && h-r.bottom<card.current.scrollHeight+26;
      const room=(above?r.top:h-r.bottom)-24;
      frame.style.setProperty("--guide-room",Math.max(80,Math.floor(room))+"px");
      const bw=card.current.offsetWidth,bh=card.current.offsetHeight;
      const left=Math.max(10,Math.min(w-bw-10,r.left+r.width/2-bw/2));
      const y=above?r.top-bh-16:r.bottom+16;
      const values={x:r.left-4,y:r.top-4,w:r.width+8,h:r.height+8,left,top:Math.max(8,Math.min(h-bh-8,y))};
      for(const [key,val] of Object.entries(values)) frame.style.setProperty("--guide-"+key,Math.round(val)+"px");
    };
    const place=()=>{fit();measure();};
    card.current.scrollTop=0;
    place();
    const observer=new ResizeObserver(measure);
    observer.observe(card.current);observer.observe(el);
    window.addEventListener("resize",place);window.addEventListener("scroll",measure,true);
    return ()=>{observer.disconnect();window.removeEventListener("resize",place);window.removeEventListener("scroll",measure,true);};
  },[stop]);
  const last=index===stops.length-1;
  const next=()=>last?close():setIndex(index+1);
  const prev=()=>setIndex(Math.max(0,index-1));
  return <dialog ref={modal} className="vp-tour" aria-label="프로젝트 업무 둘러보기"
    onCancel={close} onClick={e=>{if(e.target===modal.current)close();}}
    onKeyDown={e=>{if(e.key==="ArrowRight"||e.key==="ArrowLeft"){e.preventDefault();(e.key==="ArrowRight"?next:prev)();}}}>
    <div className="vp-spot" aria-hidden="true"/>
    <section className="vp-card" ref={card}>
      <div className="vp-head"><b><Compass size={17}/> 둘러보기 {index+1} / {stops.length}</b>
        <button type="button" className="vp-btn small plain" data-kdn-bare onClick={close} aria-label="둘러보기 닫기"><X size={18}/></button></div>
      <div aria-live="polite" aria-atomic="true"><h3>{stop.title}</h3><p>{stop.body}</p></div>
      <footer className="vp-actions"><div className="vp-dots" aria-hidden="true">{stops.map((s,i)=><i key={i} data-on={i===index}/>)}</div>
        <button type="button" data-kdn-bare className="vp-btn small" onClick={prev} disabled={!index}><ArrowLeft size={15}/>이전</button>
        <button type="button" data-kdn-bare className="vp-btn primary small" onClick={next}>{last?<>완료<Check size={15}/></>:<>다음<ArrowRight size={15}/></>}</button>
      </footer>
    </section>
  </dialog>;
}

const kinds={plan:"계획서",report:"보고서",certificate:"확인서"};
const groups=[["service","프로젝트 봉사활동","프봉"],["research","학생주도성프로젝트","학주프"]];
const templates=groups.flatMap(([type,,label])=>Object.keys(kinds).filter(k=>k!=="certificate"||type==="service")
  .map(kind=>({type,kind,id:type+"-"+kind,title:label+" "+kinds[kind]+" · 빈 양식"})));
const formats=[["hwpx","한글",FileDown],["pdf","PDF",FileText],["print","인쇄",Printer]];
export async function projectOutput(record,kind,format){
  if(format==="print") return printProject(record,kind);
  if(format==="pdf") return downloadProjectPdf(record,kind);
  return downloadProjectHwpx(record,kind);
}
function OutputButtons({compact=false,item,onRun,busy}) {
  return <div role="group" className="vp-formats" aria-label={item.title+" 출력"}>
    {formats.map(([format,label,Icon])=><button key={format} className={"vp-btn "+format} type="button" data-kdn-bare
      disabled={busy} onClick={()=>onRun(item,format)}><Icon size={16} aria-hidden="true"/>{label}{!compact && format!=="print"?" 다운로드":""}</button>)}
  </div>;
}
function TemplateList({close,onRun,busy,message}) {
  const ref=useRef(null);
  useModal(ref);
  return <dialog className="vp-templates" ref={ref} aria-label="빈 양식 다운로드" onCancel={close} onClick={e=>{if(e.target===ref.current)close();}}>
    <section className="vp-card">
      <div className="vp-head"><h2>빈 양식 다운로드</h2>
        <button type="button" data-kdn-bare className="vp-btn small plain" aria-label="양식 창 닫기" onClick={close}><X size={20}/></button></div>
      <p className="vp-note">학생 정보와 작성 내용이 없는 양식입니다. 한글 파일은 HWPX로 저장됩니다.</p>
      {groups.map(([type,name])=><section key={type}><h3>{name}</h3>
        {templates.filter(d=>d.type===type).map(item=><div key={item.id} className="vp-template-row">
          <b>{kinds[item.kind]}</b><OutputButtons compact {...{item,onRun,busy}}/>
        </div>)}
      </section>)}
      {message}
    </section>
  </dialog>;
}
export function ProjectFiles({data,project,step,dirty,preview}){
  const [show,setShow]=useState(false),[choice,setChoice]=useState("");
  const [busy,setBusy]=useState(false),[message,setMessage]=useState(null);
  const results=step==="results";
  const written=[];
  // 결과 화면에는 직전에 열었던 신청이 아니라 선택 가능한 확정 프봉만 표시한다.
  for (const p of dirty?[]:results?data.projects:[project]){
    if (!p?.id || p.status==="withdrawn") continue;
    for(const [kind,field] of [["plan","plan"],["report","actual"],["certificate","actual"]]){
      if(results && kind!=="certificate") continue;
      if(kind==="certificate" && (p.type!=="service" || p.status!=="approved"))continue;
      const draft=kind==="plan" && p.status==="draft" && (p.purpose || p.method || p.expected || p.plan.length);
      if(draft || (p[field]?.length && (kind==="certificate" || !projectIssues(p,field,data).length))){
        const name=(p.type==="service"?"프봉 ":"학주프 ")+kinds[kind];
        written.push({kind,id:p.id+"-"+kind,record:p,title:results?name+" · "+p.title+" ("+p.teacherName+")":name+(draft?" · 초안":" · 작성본")});
      }
    }
  }
  const preferred=step==="actual"?"report":results?"certificate":"plan";
  const available=written;
  const options=[...available,...templates];
  const item=options.find(d=>d.id===choice) || available.find(d=>d.kind===preferred) ||
    (results?available[0]:null) || templates.find(d=>d.kind===preferred && (results||d.type===project.type));
  async function onRun(d,format){
    if(busy) return;
    setBusy(true);setMessage(null);
    try {
      await projectOutput(d.record?{...d.record,preview}:blankProjectDocument(d.type,data.year),d.kind,format);
    } catch(e) {
      setMessage(<p className="vp-warn" role="alert">{e.message||"문서를 만들 수 없습니다."}</p>);
    } finally {setBusy(false);}
  }
  const feedback=busy?<span className="vp-note" role="status">문서를 만드는 중입니다.</span>:message;
  return <div className="vp-files" data-vp-guide="output">
    <div className="vp-file-label">
      <b>문서 출력</b>
      {dirty && <span role="status">저장 전<span>에는</span> 빈 양식만<span> 출력됩니다.</span></span>}
    </div>
    <div className="vp-output">
      <select aria-label="출력할 문서" value={item.id} onChange={e=>{setMessage(null);setChoice(e.target.value);}}>
        {available.length>0 && <optgroup label={results?"확정한 프봉":"작성 문서"}>{available.map(d=><option key={d.id} value={d.id}>{d.title}</option>)}</optgroup>}
        <optgroup label="빈 양식">{templates.map(d=><option key={d.id} value={d.id}>{d.title}</option>)}</optgroup>
      </select>
      <OutputButtons {...{item,onRun,busy}}/>
    </div>
    <button type="button" data-kdn-bare className="vp-btn vp-blank" data-vp-guide="templates" onClick={()=>{setMessage(null);setShow(true);}} aria-haspopup="dialog">
      <Files size={18}/>양식 다운로드</button>
    {show?<TemplateList close={()=>{setShow(false);setMessage(null);}} {...{onRun,busy}} message={feedback}/>:feedback}
  </div>;
}
