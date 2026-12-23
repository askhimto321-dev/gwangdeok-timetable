import React,{useEffect,useId,useLayoutEffect,useRef,useState} from "react";
import { ArrowLeft, ArrowRight, Check, ChevronDown, Compass, FileDown, Files, FileText, Printer, X } from "lucide-react";
import { reportPhotos } from "./projectClient.js";
import { projectFileOptions, kindName } from "./projectFileOptions.js";
import { formKinds, forms } from "./projectStages.js";
import { blankProjectDocument, downloadProjectHwp, downloadProjectHwpx, downloadProjectPdf, printProject } from "./projectDocuments.js";

const hwpCredit="본 제품은 한글과컴퓨터의 한글 문서 파일(.hwp) 공개 문서를 참고하여 개발하였습니다.";
const guideLines=[
  ["perspective","담당교사 단계 보기","신청부터 결과 확인까지 담당교사별로 볼 수 있습니다. 다른 교사의 자료는 조회 전용입니다. 검토와 승인은 전체 관리에서 진행하세요."],
  ["desk","다음 업무를 고르세요","진행 상태로 목록을 좁히세요. 프로젝트명을 누르면 참여 명단을, 오른쪽 바로가기를 누르면 해당 문서를 엽니다."],
  ["apply","프로젝트를 신청하세요","유형과 담당교사를 고르세요. 참여 학생을 추가한 뒤 역할 칸에서 대표와 부대표를 정합니다."],
  ["create","새 프로젝트 만들기","‘새 신청’을 누르면 빈 신청서가 열립니다. 기존 신청은 목록에서 골라 이어서 작업하세요."],
  ["plan","계획을 세우고 제출하세요","개요를 작성하고 회차별 활동을 입력하세요. 매주·격주 일정은 ‘반복 일정’으로 추가할 수 있습니다. 빈 줄은 저장하지 않습니다."],
  ["actual","실제 활동을 기록하세요","단계 위에 적힌 이름이 그 탭에서 채우는 양식입니다. 프봉은 보고서와 봉사시간, 학주프는 출석부·최종 보고서·생기부 내용을 차례로 작성하세요."],
  ["results","검토와 실적 확인","학생별 봉사 인정 시간과 교사별 담당 건수를 확인합니다. 검토 담당자는 보완을 요청하거나 심의를 마친 프봉을 확정할 수 있습니다."],
  ["templates","빈 양식이 필요할 때","프봉 계획서·보고서·확인서와 학주프 계획서·출석부·최종 보고서를 빈 양식으로 받습니다. 학생 정보는 포함되지 않습니다. "+hwpCredit],
  ["output","작성한 문서 내려받기","HWP·HWPX·PDF·인쇄 중 하나를 고르면 이 탭의 양식이 나옵니다. 프봉 확인서는 학생별 시간을 확인한 후 내려받으세요."],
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
    return [{el,title,body:key==="apply"&&prepare?"2027학년도에 실제 저장됩니다. 준비 초안은 2026 명단으로도 작성할 수 있습니다.":body}];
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

const groups=[["service","프로젝트 봉사활동","프봉"],["research","학생주도성프로젝트","학주프"]];
const templates=groups.flatMap(([type,,label])=>formKinds(type)
  .map(kind=>({type,kind,id:type+"-"+kind,title:label+" "+kindName(type,kind)+" · 빈 양식"})));
const formats=[["hwp","HWP",FileDown],["hwpx","HWPX",FileDown],["pdf","PDF",FileText],["print","인쇄",Printer]];
export async function projectOutput(record,kind,format,{prepare=false,certificate}={}){
  let popup;
  if(kind==="report" && record.photoCount){
    if(format==="print"){
      popup=window.open("","_blank");
      if(!popup) throw new Error("팝업을 허용한 뒤 다시 인쇄하세요.");
      popup.opener=null;
      popup.document.title="활동 사진 불러오는 중";
      popup.document.body.textContent="인쇄할 사진을 불러오고 있습니다.";
    }
    try{
      const photos=await reportPhotos(record,{prepare,preview:record.preview});
      record={...record,photos};
    }catch(e){ popup?.close();throw e; }
  }
  if(format==="print") return printProject(record,kind,popup,certificate);
  if(format==="pdf") return downloadProjectPdf(record,kind,certificate);
  if(format==="hwp") return downloadProjectHwp(record,kind,certificate);
  return downloadProjectHwpx(record,kind,certificate);
}
function OutputButtons({item,onRun,busy}) {
  return <div role="group" className="vp-formats" aria-label={item ? item.title+" 출력" : "작성 문서 출력"}>
    {formats.map(([format,label,Icon])=><button key={format} className={"vp-btn "+format} type="button" data-kdn-bare
      aria-label={format==="print"?"인쇄":label+" 다운로드"} title={format.startsWith("hwp")?"한글 다운로드 ("+label+")":undefined}
      disabled={busy || !item} onClick={()=>onRun(item,format)}><Icon size={17} aria-hidden="true"/>{label}</button>)}
  </div>;
}
function TemplateList({close,onRun,busy,message}) {
  const ref=useRef(null);
  useModal(ref);
  return <dialog className="vp-templates" ref={ref} aria-label="빈 양식 다운로드" onCancel={close} onClick={e=>{if(e.target===ref.current)close();}}>
    <section className="vp-card">
      <div className="vp-head"><h2>빈 양식 다운로드</h2>
        <button type="button" data-kdn-bare className="vp-btn small plain" aria-label="양식 창 닫기" onClick={close}><X size={20}/></button></div>
      <p className="vp-note">학생 정보가 없는 빈 양식입니다. 한글(HWP·HWPX) 또는 PDF로 받으세요.</p>
      {groups.map(([type,name])=><section key={type}><h3>{name}</h3>
        {templates.filter(d=>d.type===type).map(item=><div key={item.id} className="vp-template-row">
          <b>{kindName(type,item.kind)}</b><OutputButtons {...{item,onRun,busy}}/>
        </div>)}
      </section>)}
      <p className="vp-note">{hwpCredit}</p>
      {message}
    </section>
  </dialog>;
}
// 입력 중인 문서와 이전 저장본을 혼동하지 않도록 저장한 자료만 출력한다. form이 있으면 지금 탭의 양식 하나만 다룬다.
export function ProjectFiles({data,project,step,dirty,preview,outcome,saving,onCertificate,form,templatesOnly=false,menu=false}){
  const [show,setShow]=useState(false),[choice,setChoice]=useState("");
  const [projectId,setProjectId]=useState(null);
  const [busy,setBusy]=useState(false),[message,setMessage]=useState(null);
  const [expanded,setExpanded]=useState(false);
  const box=useRef(null),trigger=useRef(null),panel=useId();
  useEffect(()=>{
    if(!expanded)return;
    const close=e=>{if(!box.current?.contains(e.target))setExpanded(false);};
    // 문서를 만드는 동안에는 누른 단추가 잠겨 초점을 잃으므로 Esc는 화면 전체에서 받는다.
    const esc=e=>{if(e.key==="Escape"){setExpanded(false);trigger.current?.focus();}};
    document.addEventListener("pointerdown",close);
    document.addEventListener("focusin",close);
    document.addEventListener("keydown",esc);
    return ()=>{
      document.removeEventListener("pointerdown",close);
      document.removeEventListener("focusin",close);
      document.removeEventListener("keydown",esc);
    };
  },[expanded]);
  const files=projectFileOptions({data,project,step,dirty,projectId,choice,kind:form});
  const {item,projects,options,hint}=files;
  const results=step==="results";
  const blocked=saving || busy;
  async function onRun(d,format){
    if(blocked || !d)return;
    // 빈 양식은 양식 대화상자에서만 만들고 작성본은 선택한 저장 자료만 사용한다.
    if(show ? !templates.includes(d) : d!==item)return;
    if(!show && d.kind==="certificate"){setExpanded(false);return onCertificate(d.record,format);}
    setBusy(true);setMessage(null);
    try {
      const source=show ? blankProjectDocument(d.type,data.year) : {...d.record,preview};
      await projectOutput(source,d.kind,format,{prepare:data.prepare});
      if(menu && !show){setExpanded(false);trigger.current?.focus();}
    } catch(e) {
      setMessage(<p className="vp-warn" role="alert">{e.message||"문서를 만들 수 없습니다."}</p>);
    } finally {setBusy(false);}
  }
  const paper=form && forms[project.type]?.[form];
  const feedback=busy?<span className="vp-note" role="status">문서를 만드는 중입니다.</span>:message;
  const selected=outcome && projects.find(p=>p.id===files.projectId);
  const section=<section className="vp-files" aria-label={templatesOnly?"빈 양식":paper?paper.title:"문서 출력"} data-results={results} data-form={form || undefined}>
      {!templatesOnly && <div className="vp-output" data-vp-guide={menu?undefined:"output"}>
        {paper ? <h4><FileText size={18} aria-hidden="true"/>{paper.code && <span className="vp-badge">{paper.code}</span>}{paper.title}</h4> :
          <b>{results?"결과 출력":"문서 출력"}</b>}
        {paper && !item && <span className="vp-note">{hint}</span>}
        {paper && item?.kind==="certificate" && item.record.status!=="approved" && <span className="vp-badge amber">심의 전 · 검토용</span>}
        {results && <select className="vp-print-project" aria-label="출력할 프로젝트" value={files.projectId}
          disabled={blocked || !projects.length} onChange={e=>{setMessage(null);setProjectId(e.target.value);setChoice("");}}>
          <option value="">{projects.length?"확정 프로젝트 선택":"확정된 프로젝트 없음"}</option>
          {projects.map(p=><option key={p.id} value={p.id}>{p.type==="service"?"프봉":"학주프"} · {p.title} ({p.teacherName})</option>)}
        </select>}
        {!paper && (!results || selected) && <select className="vp-print-kind" aria-label="출력할 문서" value={item?.id||""}
          disabled={blocked || !options.length} onChange={e=>{setMessage(null);setChoice(e.target.value);}}>
          {!item && <option value="" disabled>{hint}</option>}
          {options.map(d=><option key={d.id} value={d.id}>{d.title}</option>)}
        </select>}
        <OutputButtons item={item} onRun={onRun} busy={blocked}/>
      </div>}
      <button type="button" data-kdn-bare className="vp-btn vp-blank" data-vp-guide="templates"
        onClick={()=>{setMessage(null);setExpanded(false);setShow(true);}} disabled={blocked} aria-label="빈 양식 다운로드" aria-haspopup="dialog">
        <Files size={16} aria-hidden="true"/>빈 양식</button>
    </section>;
  const blanks=show && <TemplateList close={()=>{setShow(false);setMessage(null);}} onRun={onRun} busy={blocked} message={feedback}/>;
  // 넓은 화면에서는 파일 형식 단추를 한 메뉴에 모아 작성 칸을 위로 올린다.
  if(menu) return <div className="vp-docs" ref={box} data-vp-guide="output">
    <button type="button" data-kdn-bare className="vp-btn vp-docs-toggle" ref={trigger} title={paper?.title} aria-expanded={expanded}
      aria-controls={panel} onClick={()=>setExpanded(!expanded)}><Printer size={16} aria-hidden="true"/>문서 출력<ChevronDown size={15} aria-hidden="true"/></button>
    <div className="vp-docs-panel" id={panel} hidden={!expanded}>{section}{!show && feedback}</div>
    {blanks}
  </div>;
  return <>
    {section}
    {!show && feedback}
    {blanks}
    {selected && outcome(selected)}
  </>;
}
