import { NaviTypeBadge } from "./NaviBadges.jsx";
import React, { useId, useLayoutEffect, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { ChevronDown, ChevronRight, ChevronLeft, Star, ArrowLeft, Columns3, Printer, Landmark, CircleCheck, CircleHelp, Search, X, PanelLeft, PanelRightOpen, PanelRightClose, List, ArrowUp, ArrowDown, ArrowUpDown } from "lucide-react";
import "./collegeOverview.css";
import "./lnMajorOverview.css";
import { AdmissionStatusIcon } from "./AdmissionStatusIcon.jsx";

const isLight = () => typeof document !== "undefined" && document.documentElement.dataset.kdTheme === "light-new";
function subscribe(callback) {
  const observer = new MutationObserver(callback);
  observer.observe(document.documentElement, { attributes:true, attributeFilter:["data-kd-theme","data-kd-ui"] });
  return () => observer.disconnect();
}
export function useLightCollege() {
  return useSyncExternalStore(subscribe, isLight, () => false);
}

// Keep all existing controls mounted, including the original printable layout.
export function CollegeFold({ label, children, short, className="", graphite=false }) {
  const [expanded, setExpanded] = useState(false);
  const light = useLightCollege();
  if (!light && !graphite) return children;
  return <div className={`ln-college-fold ${className} ${expanded ? "is-open" : ""}`}>
    <button type="button" className="no-print" aria-expanded={expanded} onClick={()=>setExpanded(!expanded)}>
      {short ? <><b className="ln-fold-full">{label}</b><b className="ln-fold-small">{short}</b></> : label}<span aria-hidden="true">{expanded ? "−" : "＋"}</span>
    </button>
    <div>{children}</div>
  </div>;
}

// The frame is the print document. No body classes, shared styles or app state change.
const collegeSheetCss = `
  @page {size:A4 landscape;margin:13mm 14mm}
  * {box-sizing:border-box}
  body {margin:0;color:#172f40;font:11pt/1.45 Pretendard,"Malgun Gothic",sans-serif;-webkit-print-color-adjust:exact;print-color-adjust:exact}
  header {display:flex;justify-content:space-between;align-items:center;border-bottom:2pt solid #1b5f59;padding-bottom:9pt;margin-bottom:14pt}
  h1 {margin:0;font-size:19pt} h2 {margin:0 0 9pt;font-size:16pt} h3 {margin:10pt 0 6pt;font-size:13pt}
  table {table-layout:fixed;width:100%;border-collapse:collapse;margin:6pt 0 12pt}
  thead {display:table-header-group}
  th,td {padding:7pt 5pt;border:1pt solid #a5b8c6;text-align:center;overflow-wrap:anywhere;word-break:keep-all}
  th {background:#eef4fa} thead th {background:#dff0ec;color:#13483f}
  tr,dl>div,h2,h3 {break-inside:avoid}
  h2,h3 {break-after:avoid}
  th small, h2 small {display:block;color:#455e70;font-size:10pt}
  .ln-compare th:first-child {width:16%}
  .ln-major-body {display:grid;grid-template-columns:38% 1fr;gap:12pt}
  .ln-major-courses {grid-column:1/-1}
  .ln-major-heading {display:flex;align-items:baseline;justify-content:space-between;gap:9pt}
  .ln-major-heading span {font-size:10pt;color:#415971}
  .ln-major p {margin:5pt 0;font-size:10pt}
  .ln-major .ln-mock-tests {display:grid;grid-template-columns:repeat(6,1fr);margin-top:8pt}
  .ln-major dl.ln-mock-tests>div {display:block;min-width:0;border:1pt solid #adbcc8;text-align:center}
  .ln-major .ln-mock-tests dt {min-width:0;font-size:9pt}
  .ln-major .ln-mock-tests dd {text-align:center}
  .ln-major .ln-reflected {margin-right:8pt}
  .ln-major .ln-mock-tests [data-counted=true] {background:#e1f0ec}
  .ln-major .ln-major-facts>div,.ln-major .ln-major-cuts>div {padding:4pt}
  .ln-major .ln-course-table ul {margin:0;padding:0;list-style:none}
  .ln-course-table li {display:inline}
  .ln-course-table li+li::before {content:" · "}
  .ln-course-table b {margin-left:5pt}
  .ln-major dl {margin:0} .ln-major dl>div {display:flex;gap:6pt;justify-content:space-between;border-bottom:1pt solid #cbd8de;padding:7pt 0}
  .ln-major dd {margin:0;text-align:right;font-weight:660} .ln-major dt {min-width:54pt}
  .ln-major .ln-major-min {display:flex;align-items:center;gap:9pt}
  .ln-major .ln-major-min b {color:#33516b}
  .ln-major .ln-major-min b[data-status=satisfied] {color:#006d59}
  .ln-major .ln-major-min b[data-status=unsatisfied] {color:#a6341f}
  .ln-major .ln-course-table thead th:first-child {width:18%}
  .ln-major .ln-course-table thead th:not([data-state]) {background:#eef4fa;color:#172f40}
  .ln-major .ln-course-table thead th[data-state=unknown] {background:#fff1d8;color:#794109}
  .ln-major .ln-course-table :is(th,td) {padding:5pt}
  footer {border-top:1pt solid #cbd8de;color:#526979;font-size:9pt;padding-top:7pt;margin-top:14pt}
`;
function SheetButton({ source, title, subtitle, children }) {
  const [failed,setFailed]=useState(false);
  const print=()=>{
    if (!source.current) return;
    setFailed(false);
    const frame=document.createElement("iframe");
    frame.title=title+" 인쇄";
    frame.style.cssText="position:fixed;left:-12000px;top:0;width:1040px;height:730px;border:0";
    const doc=document.implementation.createHTMLDocument(title);
    doc.documentElement.lang="ko";
    const append=(tag,text,parent=doc.body)=>{
      const el=doc.createElement(tag);el.textContent=text;parent.appendChild(el);return el;
    };
    append("style",collegeSheetCss,doc.head);
    const header=append("header","");
    append("h1",title,header);
    append("span",subtitle,header);
    const copy=source.current.cloneNode(true);
    copy.querySelectorAll("button,svg,.ln-screen-only,.no-print").forEach(el=>el.remove());
    doc.body.appendChild(copy);
    append("footer","KDTIME · 상담 참고 자료   /   전형별 최신 모집요강과 자료 기준 연도를 확인하세요.");
    let timer;
    const clear=()=>{window.clearTimeout(timer);frame.remove();};
    frame.onload=async()=>{
      try {
        const target=frame.contentWindow;
        target.addEventListener("afterprint",clear,{once:true});
        await target.document.fonts?.ready;
        target.focus();
        target.print();
      } catch {clear();setFailed(true);}
    };
    timer=window.setTimeout(clear,300000);
    frame.srcdoc="<!doctype html>"+doc.documentElement.outerHTML;
    document.body.appendChild(frame);
  };
  return <><button className="ln-sheet-print no-print" type="button" onClick={print}><Printer size={14}/>{children}</button>
    {failed && <span role="alert">인쇄 창을 열 수 없습니다. 다시 시도해 주세요.</span>}</>;
}

const statusText={
  satisfied:"충족",unsatisfied:"미충족","no-minimum":"최저 없음",
  unavailable:"성적 확인 필요",manual:"원문 확인",unlinked:"자료 미연결",
  "not-listed":"원문 미기재","source-pending":"재분석 필요"
};
const gradeLabels=["국어","수학","영어","통합사회","통합과학","한국사"];

function CourseNames({ names }) {
  return names.length
    ? <ul>{names.map(name=><li key={name}>{name}</li>)}</ul>
    : <span className="ln-none" aria-label="해당 과목 없음">—</span>;
}

function MajorCourses({ progress, loading }) {
  const groups=(progress?.courseGroups || []).filter(([,list])=>list?.length);
  if (!groups.length) return <section className="ln-major-courses">
    <h3>핵심·권장과목</h3>
    <p role="status">{loading?"권장과목을 불러오는 중입니다.":"연결된 권장과목 정보가 없습니다."}</p>
  </section>;
  const matched=new Set(progress.matchedCourses || []);
  const subjects=[...new Set(groups.flatMap(([,list])=>list))];
  const confirmed=subjects.filter(name=>matched.has(name)).length;
  const canCheck=progress.studentCourseCount>0;
  const sameField=progress.estimateKind==="university-field";
  const source=sameField?"동일 대학·계열 공통 과목 추정":progress.estimated?"여러 대학 공통 과목 추정":"대학별 자료";
  const columns=canCheck ? [
    {state:"checked",label:"이수·수강 확인",count:confirmed,Icon:CircleCheck,include:name=>matched.has(name)},
    {state:"unknown",label:"미확인",count:subjects.length-confirmed,Icon:CircleHelp,include:name=>!matched.has(name)}
  ] : [{label:"과목명",count:subjects.length}];
  return <section className="ln-major-courses">
    <div className="ln-major-heading">
      <h3>핵심·권장과목 <small className="ln-screen-only">총 {subjects.length}과목</small></h3>
      <span className="ln-course-source" data-estimated={sameField || !!progress.estimated}>{source}</span>
    </div>
    <table className="ln-course-table" data-checkable={canCheck} aria-label="과목 구분별 이수·수강 대조">
      <thead><tr><th scope="col">구분</th>
        {columns.map(({label,state,count,Icon})=><th key={label} scope="col" data-state={state}>
          <span>{Icon && <Icon size={16} aria-hidden="true"/>}{label} <b>{count}과목</b></span>
        </th>)}
      </tr></thead>
      <tbody>{groups.map(([label,list])=><tr key={label}>
        <th scope="row">{label.replace(/^(동일 대학·계열|여러 대학) 공통 /,"")} <small>{list.length}과목</small></th>
        {columns.map(({label,state,include})=><td key={label} data-heading={label} data-state={state}>
          <CourseNames names={include ? list.filter(include) : list}/>
        </td>)}
      </tr>)}</tbody>
    </table>
    <p>{canCheck ? "성적·시간표를 기준으로 수강 중인 과목까지 표시합니다." : "학생의 성적·시간표가 연결되지 않아 이수 여부를 확인할 수 없습니다."}
      {canCheck && confirmed<subjects.length && " 미확인 과목은 학생부에서 확인하세요."}
      {(sameField || progress.estimated) && " 추정 과목은 대학 발표 자료와 대조하세요."}</p>
  </section>;
}

function MajorMinimum({ result, grades, round, children }) {
  const { status, count, studentSum, ruleType, ruleText, threshold, reason, selectedSubjects=[] }=result || {};
  const hasGrades=gradeLabels.some(key=>grades?.[key]!=null && grades[key]!=="");
  const reflected=new Set((selectedSubjects || []).flatMap(subject=>/평균/.test(subject.name) ? ["통합사회","통합과학"] : [subject.name]));
  const each=ruleType==="each";
  const hasRule=count>0 && threshold!=null && status!=="no-minimum";
  const showSum=count>0 && studentSum!=null && !each;
  // 일부 전형표는 원문에 등급 합 숫자만 둔다. 위에 표시한 기준을 단독 숫자로 반복하지 않는다.
  const numericRule=/^\d+(?:\.\d+)?$/.test(String(ruleText??"").trim());
  const planNote=result?.linkCode==="hannam-2028";
  const note=planNote ? reason : numericRule ? (hasRule && Number(ruleText)===Number(threshold) ? "" : "원문 기준 "+ruleText)
    : ruleText || reason || "전형별 수능 최저 기준을 확인하세요.";
  const repeatsRule=hasRule && !each && String(ruleText || "").replace(/\s/g,"")===count+"합"+threshold;
  return <section className="ln-major-test">
    <div className="ln-major-heading"><h3>수능 최저 모의 판정</h3>
      <span>{!!reflected.size && <span className="ln-reflected">● 반영 영역 </span>}{round}</span>
    </div>
    {children}
    <div className="ln-major-min" role="status">
      <b data-status={status || "pending"}><AdmissionStatusIcon status={status}/>{planNote ? result.label : statusText[status] || "확인 필요"}</b>
      {hasRule && <span>대학 기준 <strong>{each?`${count}개 각 ${threshold}등급`:`${count}합 ${threshold}`} 이내</strong></span>}
      {showSum && <span>학생 성적 <strong>{count}합 {studentSum}</strong></span>}
    </div>
    {(planNote || status!=="no-minimum") && !repeatsRule && note && <p>{note}</p>}
    {planNote && <p><a href={result.sourceUrl} target="_blank" rel="noopener noreferrer">{result.source}</a></p>}
    {hasGrades ? <dl className="ln-mock-tests">{gradeLabels.map(label=>
      <div key={label} data-counted={reflected.has(label)}>
        <dt>{reflected.has(label) && <span aria-label="판정 반영">● </span>}{label}</dt>
        <dd>{grades[label]==null || grades[label]==="" ? "–" : grades[label]+"등급"}</dd>
      </div>
    )}</dl> : <p className="ln-mock-missing">연결된 모의고사 성적이 없습니다.</p>}
  </section>;
}

// 화면 확대나 접힌 메뉴에 따라 달라지는 상단 고정 영역의 실제 높이.
function collegeTopInset(inset=0) {
  for (const bar of document.querySelectorAll(".kdn-top-nav, .kdn-work-bar")) {
    const style=getComputedStyle(bar);
    if (style.position!=="sticky" && style.position!=="fixed") continue;
    const box=bar.getBoundingClientRect();
    if (box.height && box.top<=inset+8) inset=Math.max(inset,box.bottom+8);
  }
  return inset;
}

export function CollegeMajor({university,department,region,representativeKind,fields=[],tracks=[],grades,round,progress,loading,caption,cutoffBasis,onBack,onMore,children,inline=false,docked=false}) {
  const paper=useRef(null);
  const [index,setIndex]=useState(0);
  const current=tracks[index] || tracks[0];
  const result=current?.evaluation;
  const title=(region && region!=="미지정" ? region+" · " : "")+"모집단위 상세";
  const year=result?.year ? result.year+"학년도"+(result.yearMismatch?" 참고":"") : "";
  const trackName=current?.track || (tracks.length>1 ? "전형 "+(index+1) : "전형 정보");
  const data=fields.filter(([,value])=>value!=null && value!=="");
  const cuts=data.filter(([label])=>label.includes("컷"));
  // NAVI의 대표 컷과 최저 적용 전형은 다를 수 있다. 최저 전형을 바꿔도 컷의 주체는 유지한다.
  const representative=cutoffBasis && data.find(([label])=>label==="대표 전형")?.[1];
  const facts=data.filter(([label,value])=>!label.includes("컷") &&
    !(label==="대표 전형" && (representative || value===current?.track)) &&
    !(docked && label==="전형 구분" && value===current?.track));
  const trackPicker=<>
    {tracks.length>1 && <select className="ln-screen-only" aria-label="최저 기준 전형 선택" value={tracks[index]?index:0} onChange={event=>setIndex(Number(event.target.value))}>
      {tracks.map((entry,i)=><option key={i} value={i}>{entry.track || "전형 "+(i+1)}</option>)}
    </select>}
    {(current?.track || tracks.length>1) && <strong className={tracks.length>1?"ln-on-paper":"ln-track-name"}>{trackName}</strong>}
  </>;
  useEffect(()=>{
    const root=paper.current;
    if (!root || inline || docked) return;
    root.focus({preventScroll:true});
    // 목록의 아래쪽에서 상세로 전환해도 상단 고정 메뉴 뒤에 뒤로가기와 제목이 숨지 않게 한다.
    const panel=root.parentElement;
    const frame=requestAnimationFrame(()=>{
      const top=panel.getBoundingClientRect().top;
      let inset=(parseFloat(getComputedStyle(panel).scrollMarginTop) || 0)*(panel.currentCSSZoom || 1);
      inset=collegeTopInset(inset);
      if (top<inset || top>window.innerHeight*0.5 || panel.clientWidth<600) window.scrollBy({top:top-inset,behavior:"instant"});
    });
    return ()=>cancelAnimationFrame(frame);
  },[inline,docked]);
  return <section className={docked?"co-major-wrap no-print":"ln-major-wrap no-print"} data-major-view={docked?"docked":inline?"inline":"full"}>
    <div className={inline?"ln-major-top ln-inline-actions":"ln-major-top"}>
      {docked ? <strong><Landmark size={17} aria-hidden="true"/>대학 상세정보</strong>
        : inline ? <strong><Landmark size={18} aria-hidden="true"/>{title}</strong>
        : <button type="button" data-back onClick={onBack}><ArrowLeft size={14} aria-hidden="true"/>{caption} 목록</button>}
      {onMore && <button type="button" onClick={onMore}>전체 전형·근거</button>}
      {inline && children}
      <SheetButton source={paper} title="모집단위 상세" subtitle={round || "대학·전형 상담 자료"}><span>{!docked && <span className="ln-print-subject">이 모집단위 </span>}인쇄·PDF</span></SheetButton>
      {docked && <button type="button" onClick={onBack} aria-label="대학 상세 닫기" title="대학 상세 닫기 (Esc)"><X size={17}/></button>}
    </div>
    <article className="ln-major" tabIndex={-1} ref={paper}>
      <div className={inline?"ln-major-title ln-on-paper":"ln-major-title"}>
        <Landmark size={25} aria-hidden="true"/>
        <h2><small>{title}</small><span>{university}</span> <span>{department||"전체 모집단위"}</span></h2>
        {!inline && !!children && <div className="ln-screen-only">{children}</div>}
      </div>
      <div className="ln-major-body">
        <section className="ln-major-track">
          <div className="ln-major-heading"><h3>{representative ? "대표 전형" : "전형 정보"}</h3>{year && <span>{year}</span>}</div>
          {representative ? <strong className="ln-track-name">{representativeKind && <NaviTypeBadge kind={representativeKind}/>} {representative}</strong> : trackPicker}
          {!!facts.length && <dl className="ln-major-facts">{facts.map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>}
          {!!cuts.length && <dl className="ln-major-cuts">{cuts.map(([label,value])=><div key={label} data-basis={!!cutoffBasis && label.includes(cutoffBasis+"%")}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>}
        </section>
        <MajorMinimum result={result} grades={grades} round={round}>
          {representative && (tracks.length>1 || (current?.track && current.track!==representative)) &&
            <div className="ln-minimum-track"><span>최저 기준 전형</span>{trackPicker}</div>}
        </MajorMinimum>
        <MajorCourses progress={progress} loading={loading}/>
      </div>
    </article>
  </section>;
}

export function useCollegeCompare(context="",resolve) {
  const paper=useRef(null);
  const [picked,setSelected] = useState([]);
  const selected=resolve ? picked.map(resolve) : picked;
  const [comparing,setComparing] = useState(false);
  const [differences,setDifferences] = useState(false);
  const reset=()=>{setSelected([]);setComparing(false);setDifferences(false);};
  useEffect(()=>{ reset(); },[context]);
  const value=(item,label)=>item.fields[label] == null || item.fields[label]==="" ? "–" : String(item.fields[label]);
  const labels=Object.keys(selected[0]?.fields || {}).filter(label=>
    !differences || new Set(selected.map(item=>value(item,label))).size>1
  );
  const check = row => {
    const checked = selected.some(item=>item.key===row.key);
    return <input type="checkbox" checked={checked} disabled={!checked && selected.length>=3}
      aria-label={[row.university,row.department,row.fields["전형"],"비교"].filter(Boolean).join(" ")} onChange={()=>{
        setSelected(items=>checked ? items.filter(item=>item.key!==row.key) : [...items,row].slice(0,3));
      }}/>;
  };
  const actions = <div className="ln-college-actions no-print">
    {comparing && <div role="group" className="ln-diff" aria-label="비교 항목 표시">
      <button type="button" aria-pressed={!differences} onClick={()=>setDifferences(false)}>전체 항목</button>
      <button type="button" aria-pressed={differences} onClick={()=>setDifferences(true)}>차이만 보기</button>
    </div>}
    {comparing && <SheetButton source={paper} title="대학·전형 비교" subtitle={`${selected.length}개 선택 · ${differences ? "차이만 보기" : "전체 항목"}`}>비교표 인쇄·PDF</SheetButton>}
    {selected.length>0 && <button type="button" onClick={reset}>선택 해제</button>}
    <button type="button" className="primary" disabled={selected.length<2} title={selected.length<2?"2~3건을 선택하면 비교할 수 있습니다.":undefined} onClick={()=>{setComparing(!comparing);setDifferences(false);}}>
      <Columns3 size={14}/>{comparing ? "목록으로" : `대학 비교 ${selected.length}/3`}
    </button>
  </div>;
  const grid = comparing && <div ref={paper} className="ln-college-scroll ln-compare" tabIndex={0} role="region" aria-label="대학 비교">
    <table><thead><tr><th scope="col">비교 항목</th>{selected.map(item=><th scope="col" key={item.key}>{item.university}<small>{item.department}</small></th>)}</tr></thead>
      <tbody>{!labels.length && <tr><td colSpan={selected.length+1} role="status">비교한 항목이 모두 같습니다.</td></tr>}
        {labels.map(label=><tr key={label}><th scope="row">{label}</th>
        {selected.map(item=><td key={item.key}>{value(item,label)}</td>)}</tr>)}</tbody>
    </table>
  </div>;
  const remove=key=>setSelected(items=>items.filter(item=>item.key!==key));
  return {check,actions,grid,selected,remove};
}

const countPerPage=8;

// 상담 기록 칸, 접이식 메뉴와 글자 크기에 따라 같은 모니터에서도 표의 실제 폭이 달라진다.
const supportsDock=()=>isLight() || (typeof document!=="undefined" && document.documentElement.dataset.kdUi==="dark");
function useCollegeDock(enabled) {
  const supported=useSyncExternalStore(subscribe,supportsDock,()=>false);
  const root=useRef(null);
  const [wide,setWide]=useState(false);
  useLayoutEffect(()=>{
    if (!enabled || !supported || !root.current || typeof ResizeObserver==="undefined") return;
    const observer=new ResizeObserver(([entry])=>setWide(entry.contentRect.width>=880));
    observer.observe(root.current);
    return ()=>observer.disconnect();
  },[enabled,supported]);
  return [root,enabled && supported && wide];
}
// 상담 카드와 인쇄물도 페이지를 나누기 전의 같은 검색·판정 결과를 사용합니다.
export function filterCollegeRows(rows, statusFor, {query="",filter=""}={}) {
  const terms=query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const searched=terms.length ? rows.filter(row=>{
    const text=[row.university,row.department,row.track,row.admissionType].join(" ").toLowerCase();
    return terms.every(term=>text.includes(term));
  }) : rows;
  const bucket=row=>{
    const status=statusFor?.(row);
    return ["satisfied","unsatisfied","no-minimum"].includes(status)?status:"other";
  };
  const filtered=statusFor && filter ? searched.filter(row=>bucket(row)===filter) : searched;
  return {searched,filtered,bucket};
}
// 등급컷 머리글을 누를 때마다 낮은순 → 높은순 → 원래 순서로 돌아간다. 컷이 없는 줄은 늘 맨 뒤에 둔다.
export const nextCutSort=(sort,key)=>sort?.key!==key ? {key,down:false} : sort.down ? null : {key,down:true};
export function sortByCut(rows,sort,cutsOf) {
  if (!sort) return rows;
  const value=row=>{
    const bounds=cutsOf(row)?.[sort.key];
    return bounds ? bounds[sort.down?1:0] : null;
  };
  return rows.map((row,index)=>({row,index,at:value(row)})).sort((a,b)=>
    (a.at==null)-(b.at==null) || (a.at==null ? 0 : sort.down ? b.at-a.at : a.at-b.at) || a.index-b.index
  ).map(entry=>entry.row);
}
export function CutSortHead({label,name=label,sort,onSort,...props}) {
  const on=sort?.key===name;
  const Icon=on ? sort.down?ArrowDown:ArrowUp : ArrowUpDown;
  return <th scope="col" {...props} data-sorted={on||undefined} aria-sort={on ? sort.down?"descending":"ascending" : "none"}>
    <button type="button" className="co-sort" data-kdn-bare onClick={()=>onSort(nextCutSort(sort,name))}
      title={on ? sort.down?"원래 순서로":"높은 등급컷부터" : "낮은 등급컷부터"}>{label}<Icon size={15} strokeWidth={2.4} aria-hidden="true"/></button>
  </th>;
}
export function CollegeTable({rows, admission=false, renderMajor, details, onSelect, onFavorite, isFavorite, caption, statusFor, scope, onScopeChange, statusTabs}) {
  const [detail,setDetail] = useState(false);
  const [page,setPage] = useState(0);
  const [localScope,setLocalScope] = useState({});
  const [sort,setSort] = useState(null);
  const {query="",filter=""}=scope ?? localScope;
  const setScope=onScopeChange ?? setLocalScope;
  // NAVI 컷과 판정 데이터가 늦게 연결되어도 비교·인쇄에는 최신 값을 사용한다.
  const compare=useCollegeCompare("",item=>{
    const row=rows.find(row=>(admission?row._index:row.id)===item.sourceId);
    const current=row && details(row);
    return current?.key===item.key ? current : item;
  });
  useEffect(()=>{if (admission) setPage(0);},[admission,rows]);
  const counseling=!admission && !!renderMajor;
  const [root,canDock]=useCollegeDock(!!renderMajor && !!rows.length && !detail);
  const [folded,setFolded]=useState(false);
  const [picked,setPicked]=useState(null);
  const dockId=useId();
  const listRef=useRef(null);
  useLayoutEffect(()=>{
    const list=listRef.current;
    if (!canDock || folded || !list) return;
    const measure=()=>{
      const rect=list.getBoundingClientRect();
      const inset=collegeTopInset(8);
      // 목록이 창보다 길면 전체 페이지와 함께 내려가 마지막 행까지 접근할 수 있다.
      const fits=rect.height+inset+12<=window.innerHeight;
      list.style.setProperty("--co-list-top",fits ? inset/(list.currentCSSZoom || 1)+"px" : "auto");
    };
    const observer=new ResizeObserver(measure);
    observer.observe(list);
    window.addEventListener("resize",measure);
    return ()=>{observer.disconnect();window.removeEventListener("resize",measure);};
  },[canDock,folded,!!compare.grid]);
  if (!rows.length && !statusTabs) return null;
  const filters=[["","전체"],["satisfied","충족"],["unsatisfied","미충족"],["no-minimum","최저 없음"],["other","확인 필요"]];
  const {searched,filtered:matched,bucket}=filterCollegeRows(rows,statusFor,{query,filter});
  const filtered=sortByCut(matched,sort,row=>details(row).cuts);
  const counts={"":searched.length};
  if (statusFor) for (const row of searched) {
    const id=bucket(row);
    counts[id]=(counts[id] || 0)+1;
  }
  const changeScope=next=>{setScope(next);setPage(0);};
  const pages=Math.ceil(filtered.length/countPerPage);
  const index=Math.min(page,Math.max(0,pages-1));
  const first=index*countPerPage;
  const selected=detail && typeof detail==="object" && rows.find(row=>
    admission ? row._index===detail._index : row.id===detail.id
  );
  if (!counseling && selected && renderMajor) return renderMajor(selected,{caption,onBack:()=>setDetail(false),onMore:()=>setDetail(true)});
  if (detail===true && rows.length) return <>{statusTabs}<div className="ln-college-back no-print"><button type="button" onClick={()=>setDetail(false)}><ArrowLeft size={15}/> {caption} 목록</button></div></>;
  const comparing=!!compare.grid;
  const visible=filtered.slice(first,first+countPerPage);
  const docked=canDock && !comparing && !folded && visible.length>0;
  // 페이지·검색 범위를 벗어난 대학의 상세가 남지 않도록 현재 목록에서만 선택한다.
  const current=docked && (visible.find(row=>details(row).key===picked) || visible[0]);
  const currentKey=current ? details(current).key : null;
  const openDock=key=>{
    setPicked(key);
    setFolded(false);
    // 아래쪽 행에서 전형을 바꿀 때에만 가려진 상세 제목을 다시 보여 준다.
    requestAnimationFrame(()=>{
      const panel=root.current?.querySelector(".co-dock");
      if (!panel) return;
      const offset=panel.getBoundingClientRect().top-collegeTopInset(8);
      if (offset<0) window.scrollBy({top:offset,behavior:"instant"});
    });
  };
  const closeDock=()=>{
    root.current?.querySelector('.co-row[data-expanded="true"] .co-open')?.focus({preventScroll:true});
    setFolded(true);
  };
  const ActionIcon=counseling || canDock?List:PanelLeft;
  const DockIcon=docked?PanelRightClose:PanelRightOpen;
  return <section ref={root} className={`ln-college co-overview no-print${counseling?" consult-schools":""}`} aria-label={caption}>
    <div className="co-toolbar">
      <h3>{comparing?"대학 비교":caption}<span aria-live="polite">{(comparing?compare.selected.length:filtered.length).toLocaleString()}건</span></h3>
      {!admission && !comparing && <label className="co-search">
        <Search size={17} aria-hidden="true"/>
        <input type="search" aria-label="관심 대학 검색" placeholder="대학·학과·전형 검색" value={query}
          onChange={e=>changeScope({query:e.target.value,filter})}/>
      </label>}
      <div className="co-tools">
        {!comparing && <button type="button" disabled={!filtered.length} onClick={()=>{
          if (current) onSelect?.(current);
          setDetail(true);
        }}><ActionIcon size={16} aria-hidden="true"/>{counseling || canDock?"전체 전형·근거":"목록 + 상세"}</button>}
        {compare.actions}
        {canDock && !comparing && visible.length>0 &&
          <button type="button" className="co-dock-toggle" aria-expanded={docked} aria-controls={docked?dockId:undefined}
            onClick={()=>setFolded(!folded)}><DockIcon size={16} aria-hidden="true"/>{docked?"상세 접기":"대학 상세 열기"}</button>}
      </div>
    </div>
    {!comparing && statusTabs}
    {statusFor && !comparing && <div className="co-filters" role="group" aria-label="수능 최저 모의 판정 필터">
      <b>수능 최저</b>{filters.map(([id,label])=><button key={id} data-kdn-bare data-judgment={id} type="button" aria-pressed={filter===id}
        onClick={()=>changeScope({query,filter:id})}>{label}<span>{(counts[id] || 0).toLocaleString()}</span></button>)}
    </div>}
    {!comparing && compare.selected.length>0 && <div className="co-picked" role="group" aria-label="비교할 전형">
      <b>{compare.selected.length===1?"1건 더 선택하세요":"비교할 전형"}</b>
      {compare.selected.map(item=>{
        const name=[item.university,item.fields["지역"],item.department,item.fields["전형"]].filter(value=>value && value!=="–").join(" · ");
        return <button type="button" key={item.key} aria-label={name+" 비교에서 빼기"} onClick={()=>compare.remove(item.key)}>
          {name}<X size={14} aria-hidden="true"/>
        </button>;
      })}
    </div>}
    {compare.grid || <div className="co-results" data-docked={docked} onKeyDown={event=>{
      if (docked && event.key==="Escape" && !event.defaultPrevented && event.target.tagName!=="SELECT") {
        event.stopPropagation();
        closeDock();
      }
    }}>
      <div className="co-left" ref={listRef}>
        {filtered.length ? <CollegeRows key={JSON.stringify([index,query,filter,sort])} rows={visible} sort={sort} onSort={next=>{setSort(next);setPage(0);setPicked(null);}}
          details={details} compare={compare} renderMajor={renderMajor} caption={caption} counseling={counseling} admission={admission}
          dock={canDock?{id:dockId,currentKey,open:openDock,close:closeDock}:null}
          onSelect={onSelect} onFavorite={onFavorite} isFavorite={isFavorite} setDetail={setDetail}/>
          : <div className="co-empty"><span role="status">조건에 맞는 대학이 없습니다.</span>
            {!admission && <button type="button" onClick={()=>changeScope({})}>검색·판정 초기화</button>}</div>}
        {!!filtered.length && <div className="co-pages">
          <span><strong>{first+1}–{Math.min(filtered.length,first+countPerPage)}</strong> / {filtered.length.toLocaleString()}건</span>
          {pages>1 && <>
            <button type="button" disabled={!index} onClick={()=>setPage(index-1)}><ChevronLeft size={15} aria-hidden="true"/>이전</button>
            <b aria-live="polite">{index+1} / {pages}</b>
            <button type="button" disabled={index+1>=pages} onClick={()=>setPage(index+1)}>다음<ChevronRight size={15} aria-hidden="true"/></button>
          </>}
        </div>}
      </div>
      {current && <aside className="co-dock" id={dockId} key={currentKey} aria-label={current.university+" 대학 상세"} tabIndex={0}>
        {renderMajor(current,{docked:true,caption,onBack:closeDock})}
      </aside>}
    </div>}
  </section>;
}

// 한 행의 비교·관심 저장은 상세 열기와 독립적이다. 인쇄는 기존 상담 카드와 전형표를 사용한다.
function CollegeRows({rows,sort,onSort,details,compare,renderMajor,caption,counseling,admission,onSelect,onFavorite,isFavorite,setDetail,dock}) {
  const [active,setActive]=useState(null);
  const panel=useId();
  const trigger=useRef(null);
  const metrics=["50% 컷","70% 컷"];
  const columns=["전형",...metrics,"수능 최저","모의 판정"];
  useLayoutEffect(()=>{
    const button=trigger.current;
    if (!button || !button.getClientRects().length) return;
    const {top,bottom}=button.getBoundingClientRect();
    if (top<145 || bottom>window.innerHeight*.48) button.scrollIntoView({block:"start",behavior:"instant"});
    if (!active) button.focus({preventScroll:true});
  },[active]);
  const close=()=>setActive(null);
  return <div className="co-grid">
    <table className="co-table" data-kind={admission?"admission":"favorites"} aria-label={caption+" 표"}>
      <thead><tr>
        <th scope="col" title="전형 2~3건을 고르면 비교할 수 있습니다">비교</th><th scope="col">대학</th><th scope="col">모집단위</th>
        {columns.map(label=>metrics.includes(label) ? <CutSortHead key={label} label={label} sort={sort} onSort={onSort}/> : <th scope="col" key={label}>{label}</th>)}
        {counseling && <th scope="col">상세</th>}{onFavorite && <th scope="col">관심</th>}
      </tr></thead>
      <tbody>{rows.map(row=>{
        const item=details(row);
        const open=dock ? dock.currentKey===item.key : active===item.key;
        const chosen=onFavorite && isFavorite(row);
        const show=event=>{
          if (event.target.closest("td[data-control]")) return;
          if (open) return dock ? dock.close() : close();
          onSelect(row);
          if (dock) return dock.open(item.key);
          if (!counseling) return setDetail(renderMajor?row:true);
          trigger.current=event.currentTarget.querySelector(".co-open");
          setActive(item.key);
        };
        const title=[item.university,item.department,item.fields["전형"]].filter(Boolean).join(" ");
        const campus=String(row.university || "").match(/^(.+?)(\([^()]+\))$/);
        const department=String(item.fields["모집단위"] || row.department || "전체");
        const specialty=department.match(/^(.+?)(\([^()]+\))$/);
        const resultLabel=item.status==="unlinked" && item.fields["모의 판정"]==="최저 자료 미연결" ? "자료 미연결" : item.fields["모의 판정"];
        return <React.Fragment key={item.key}>
          <tr className="co-row" data-expanded={open} onClick={show}>
            <td data-control="compare"><label>{compare.check({...item,sourceId:admission?row._index:row.id})}</label></td>
            <td><button type="button" className="co-open" data-kdn-bare data-campus={campus && campus[1].length>8 ? true : undefined} aria-expanded={counseling || dock?open:undefined}
              aria-controls={open?(dock?.id || panel):undefined} aria-label={title+(open?" 상세 접기":" 상세 보기")}>
              <span>{campus ? <>{campus[1]}<wbr/><span className="ar-campus">{campus[2]}</span></> : row.university}</span>{!counseling && <ChevronRight size={15} aria-hidden="true"/>}
            </button>{admission && row.region && <small className="co-secondary" data-region>{row.region}</small>}</td>
            <td><span className="co-department">{specialty ? <>{specialty[1]}<wbr/><span className="co-specialty">{specialty[2]}</span></> : department}</span>
              {dock && item.fields["전형"]!=="–" && <small className="co-secondary">{item.fields["전형"]}</small>}</td>
            {columns.map(label=>{
              const value=item.fields[label];
              const empty=value==null || value==="" || value==="–" || value==="-";
              return <td key={label} className="co-value" data-cut={metrics.includes(label) ? (String(value).includes("–") ? "range" : "single") : undefined} data-minimum={label==="수능 최저" && /[0-9]/.test(value) ? "rule" : undefined}>
                <small aria-hidden="true">{label}</small>
                {empty ? <span className="co-missing" aria-label="자료 없음">–</span>
                  : label==="모의 판정" ? <span className="co-state" data-status={item.status} title={value}><AdmissionStatusIcon status={item.status}/><span>{resultLabel}</span></span> : value}
                {admission && label==="전형" && item.fields["반영 과목"]!=="–" && <small className="co-reflection">{item.fields["반영 과목"]}</small>}
              </td>;
            })}
            {counseling && <td className="co-expand"><span>{open?"접기":"상세 보기"}<ChevronDown size={15} aria-hidden="true"/></span></td>}
            {onFavorite && <td data-control="favorite"><button type="button" data-kdn-bare
              aria-label={title+" 관심 저장"} aria-pressed={!!chosen} title={chosen?"관심 해제":"관심 대학에 저장"}
              onClick={()=>onFavorite(row)}><Star size={18} fill={chosen?"currentColor":"none"}/></button></td>}
          </tr>
          {open && !dock && <tr><td colSpan={9+(onFavorite?1:0)} id={panel} className="co-detail" onKeyDown={event=>{
            if (event.key==="Escape" && !event.defaultPrevented && event.target.tagName!=="SELECT") {
              event.stopPropagation();
              close();
            }
          }}>{renderMajor(row,{inline:true,caption,onBack:close,onMore:()=>setDetail(true)})}</td></tr>}
        </React.Fragment>;
      })}</tbody>
    </table>
  </div>;
}
