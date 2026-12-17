import React, { useId, useLayoutEffect, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { ChevronDown, Star, ArrowLeft, Columns3, Printer, Landmark, CircleCheck, CircleHelp } from "lucide-react";

const isLight = () => typeof document !== "undefined" && document.documentElement.dataset.kdTheme === "light-new";
function subscribe(callback) {
  const observer = new MutationObserver(callback);
  observer.observe(document.documentElement, { attributes:true, attributeFilter:["data-kd-theme"] });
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
      <h3>핵심·권장과목</h3>
      <span>{source}</span>
    </div>
    <table className="ln-course-table" aria-label="과목 구분별 이수·수강 대조">
      <thead><tr><th scope="col">구분</th>
        {columns.map(({label,state,count,Icon})=><th key={label} scope="col" data-state={state}>
          <span>{Icon && <Icon size={16} aria-hidden="true"/>}{label} <b>{count}과목</b></span>
        </th>)}
      </tr></thead>
      <tbody>{groups.map(([label,list])=><tr key={label}>
        <th scope="row">{label.replace(/^(동일 대학·계열|여러 대학) 공통 /,"")} <small>{list.length}과목</small></th>
        {columns.map(({label,state,include})=><td key={label} data-state={state}>
          <CourseNames names={include ? list.filter(include) : list}/>
        </td>)}
      </tr>)}</tbody>
    </table>
    <p>{canCheck ? "성적·시간표를 기준으로 수강 중인 과목까지 표시합니다." : "학생의 성적·시간표가 연결되지 않아 이수 여부를 확인할 수 없습니다."}
      {canCheck && confirmed<subjects.length && " 미확인 과목은 학생부에서 확인하세요."}
      {(sameField || progress.estimated) && " 추정 과목은 대학 발표 자료와 대조하세요."}</p>
  </section>;
}

function MajorMinimum({ result, grades, round }) {
  const { status, count, studentSum, ruleType, ruleText, threshold, reason, selectedSubjects=[] }=result || {};
  const hasGrades=gradeLabels.some(key=>grades?.[key]!=null && grades[key]!=="");
  const reflected=new Set((selectedSubjects || []).flatMap(subject=>/평균/.test(subject.name) ? ["통합사회","통합과학"] : [subject.name]));
  const each=ruleType==="each";
  const hasRule=count>0 && threshold!=null && status!=="no-minimum";
  const showSum=count>0 && studentSum!=null && !each;
  return <section className="ln-major-test">
    <div className="ln-major-heading"><h3>수능 최저 모의 판정</h3>
      <span>{!!reflected.size && <span className="ln-reflected">● 반영 영역 </span>}{round}</span>
    </div>
    <div className="ln-major-min" role="status">
      <b data-status={status}>{statusText[status] || "확인 필요"}</b>
      {hasRule && <span>대학 기준 <strong>{each?`${count}개 각 ${threshold}등급`:`${count}합 ${threshold}`} 이내</strong></span>}
      {showSum && <span>학생 성적 <strong>{count}합 {studentSum}</strong></span>}
    </div>
    {status!=="no-minimum" && <p>{ruleText || reason || "전형별 수능 최저 기준을 확인하세요."}</p>}
    {hasGrades ? <dl className="ln-mock-tests">{gradeLabels.map(label=>
      <div key={label} data-counted={reflected.has(label)}>
        <dt>{reflected.has(label) && <span aria-label="판정 반영">● </span>}{label}</dt>
        <dd>{grades[label]==null || grades[label]==="" ? "–" : grades[label]+"등급"}</dd>
      </div>
    )}</dl> : <p>연결된 모의고사 성적이 없습니다.</p>}
  </section>;
}

export function CollegeMajor({university,department,region,fields=[],tracks=[],grades,round,progress,loading,caption,onBack,onMore,children,inline=false}) {
  const paper=useRef(null);
  const [index,setIndex]=useState(0);
  const current=tracks[index] || tracks[0];
  const result=current?.evaluation;
  const title=(region && region!=="미지정" ? region+" · " : "")+"모집단위 상세";
  const year=result?.year ? result.year+"학년도"+(result.yearMismatch?" 참고":"") : "";
  const trackName=current?.track || (tracks.length>1 ? "전형 "+(index+1) : "전형 정보");
  const data=fields.filter(([,value])=>value!=null && value!=="");
  const cuts=data.filter(([label])=>label.includes("컷"));
  const facts=data.filter(([label,value])=>!label.includes("컷") && !(label==="대표 전형" && value===current?.track));
  useEffect(()=>{
    const root=paper.current;
    if (!root || inline) return;
    root.focus({preventScroll:true});
    if(root.getBoundingClientRect().top>window.innerHeight*0.5)root.parentElement.scrollIntoView({block:"start",behavior:"instant"});
  },[inline]);
  return <section className="ln-major-wrap no-print">
    <div className={inline?"ln-major-top ln-inline-actions":"ln-major-top"}>
      {inline ? <strong><Landmark size={18} aria-hidden="true"/>{title}</strong>
        : <button type="button" data-back onClick={onBack}><ArrowLeft size={14} aria-hidden="true"/>{caption} 목록</button>}
      {onMore && <button type="button" onClick={onMore}>전체 전형·근거</button>}
      {inline && children}
      <SheetButton source={paper} title="모집단위 상세" subtitle={round || "대학·전형 상담 자료"}>상세 인쇄·PDF</SheetButton>
    </div>
    <article className="ln-major" tabIndex={-1} ref={paper}>
      <div className={inline?"ln-major-title ln-on-paper":"ln-major-title"}>
        <Landmark size={27}/>
        <h2><small>{title}</small>{university}　{department||"전체 모집단위"}</h2>
        {!inline && !!children && <div className="ln-screen-only">{children}</div>}
      </div>
      <div className="ln-major-body">
        <section className="ln-major-track">
          <div className="ln-major-heading"><h3>전형 정보</h3>{year && <span>{year}</span>}</div>
          {tracks.length>1 && <select className="ln-screen-only" aria-label="최저 기준 전형 선택" value={tracks[index]?index:0} onChange={event=>setIndex(Number(event.target.value))}>
            {tracks.map((entry,i)=><option key={i} value={i}>{entry.track || "전형 "+(i+1)}</option>)}
          </select>}
          {(current?.track || tracks.length>1) && <strong className={tracks.length>1?"ln-on-paper":"ln-track-name"}>{trackName}</strong>}
          {!!facts.length && <dl className="ln-major-facts">{facts.map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>}
          {!!cuts.length && <dl className="ln-major-cuts">{cuts.map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>}
        </section>
        <MajorMinimum result={result} grades={grades} round={round}/>
        <MajorCourses progress={progress} loading={loading}/>
      </div>
    </article>
  </section>;
}

export function useCollegeCompare(context="") {
  const paper=useRef(null);
  const [selected,setSelected] = useState([]);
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
      aria-label={`${row.university} ${row.department} 비교`} onChange={()=>{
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
    <button type="button" className="primary" disabled={selected.length<2} onClick={()=>{setComparing(!comparing);setDifferences(false);}}>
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
  return {check,actions,grid};
}

const countPerPage=8;
// 상담 카드와 인쇄물도 페이지를 나누기 전의 같은 검색·판정 결과를 사용합니다.
export function filterCollegeRows(rows, statusFor, {query="",filter=""}={}) {
  const searched=query ? rows.filter(row=>[row.university,row.department,row.track,row.admissionType].join(" ").includes(query.trim())) : rows;
  const bucket=row=>{
    const status=statusFor?.(row);
    return ["satisfied","unsatisfied","no-minimum"].includes(status)?status:"other";
  };
  const filtered=statusFor && filter ? searched.filter(row=>bucket(row)===filter) : searched;
  return {searched,filtered,bucket};
}
export function CollegeTable({rows, admission=false, renderMajor, details, onSelect, onFavorite, isFavorite, caption, statusFor, scope, onScopeChange}) {
  const light = useLightCollege();
  const [detail,setDetail] = useState(false);
  const [page,setPage] = useState(0);
  const [localScope,setLocalScope] = useState({});
  const {query="",filter=""}=scope ?? localScope;
  const setScope=onScopeChange ?? setLocalScope;
  const compare=useCollegeCompare();
  const counseling=!admission && !!renderMajor;
  if ((!light && !counseling) || !rows.length) return null;
  const filters=[["","전체"],["satisfied","충족"],["unsatisfied","미충족"],["no-minimum","최저 없음"],["other","확인 필요"]];
  const {searched,filtered,bucket}=filterCollegeRows(rows,statusFor,{query,filter});
  const index=Math.min(page, Math.max(0,Math.ceil(filtered.length/countPerPage)-1));
  const first=index*countPerPage;
  const selected=detail && typeof detail==="object" && rows.find(row=>
    admission ? row._index===detail._index : row.id===detail.id
  );
  if (!counseling && selected && renderMajor) return renderMajor(selected,{caption,onBack:()=>setDetail(false),onMore:()=>setDetail(true)});
  if (detail===true) return <div className="ln-college-back no-print"><button type="button" onClick={()=>setDetail(false)}><ArrowLeft size={15}/> {caption} 목록</button></div>;
  const metrics = admission ? ["지역","반영 과목"] : ["50% 컷","70% 컷"];
  const labels = [...metrics, "수능 최저", "모의 판정"];
  return <section className={counseling?"ln-college consult-schools no-print":"ln-college no-print"} aria-label={caption}>
    <header><b>{caption} <em>{filtered.length.toLocaleString()}건</em></b>
      {!admission && <input type="search" aria-label="관심 대학 검색" placeholder="대학·학과·전형 검색" value={query} onChange={e=>{setScope({query:e.target.value,filter});setPage(0);}}/>}
      <div className="ln-college-actions"><button type="button" onClick={()=>setDetail(true)}>{counseling ? "전체 전형·근거" : "목록 + 상세"}</button>{compare.actions}</div>
    </header>
    {statusFor && !compare.grid && <div className="ln-min-filter" role="group" aria-label="수능 최저 모의 판정 필터">
      <b>수능 최저</b>{filters.map(([id,label])=><button key={id} data-kdn-bare type="button" aria-pressed={filter===id}
        onClick={()=>{setScope({query,filter:id});setPage(0);}}>{label} <span>{id?searched.filter(row=>bucket(row)===id).length:searched.length}</span></button>)}
    </div>}
    {compare.grid || <>{counseling
      ? <ConsultSchools key={JSON.stringify([index,query,filter])} rows={filtered.slice(first,first+countPerPage)}
          details={details} compare={compare} renderMajor={renderMajor} caption={caption}
          onSelect={onSelect} onMore={()=>setDetail(true)}/>
      : <div className="ln-college-scroll" tabIndex={0} role="region" aria-label={caption+" 표"}>
      <table className="ln-college-list"><thead><tr><th>비교</th><th>대학</th><th>모집단위</th><th>전형</th>
        {labels.map(label=><th key={label} scope="col">{label}</th>)}{onFavorite && <th>관심</th>}
      </tr></thead>
      <tbody>{filtered.slice(first,first+countPerPage).map(row=>{
        const item=details(row);
        const chosen=onFavorite && isFavorite(row);
        const open=()=>{onSelect(row);setDetail(renderMajor ? row : true);};
        return <tr key={item.key}><td>{compare.check(item)}</td>
          <td><button type="button" onClick={open}>{row.university}</button></td>
          <td><button type="button" onClick={open}>{row.department || "전체"}</button></td>
          <td>{item.fields["전형"]}</td>
          {labels.map(label=><td key={label} className="ln-college-value">
            <span className="ln-college-key" aria-hidden="true">{label}</span>
            {label==="지역" ? row.region || "–" : label==="모의 판정" ? <span className={"ln-judge "+item.status}>{item.fields[label]}</span> : item.fields[label]}
          </td>)}
          {onFavorite && <td><button type="button" aria-label={`${row.university} ${row.department || ""} 관심 저장`} aria-pressed={chosen} onClick={()=>onFavorite(row)}><Star size={15} fill={chosen?"currentColor":"none"}/></button></td>}
        </tr>;
      })}{!filtered.length && <tr><td colSpan={onFavorite?9:8}>조건에 맞는 대학이 없습니다. 검색어나 판정을 바꿔 보세요.</td></tr>}</tbody></table>
    </div>}<footer><span>{filtered.length ? first+1 : 0}–{Math.min(filtered.length,first+countPerPage)} / {filtered.length}건</span>
      {filtered.length>countPerPage && <><button type="button" disabled={!index} onClick={()=>setPage(index-1)}>이전</button>
      <button type="button" disabled={first+countPerPage>=filtered.length} onClick={()=>setPage(index+1)}>다음</button></>}
      {!counseling && <span>대학명이나 모집단위를 눌러 상세 정보를 확인하세요.</span>}</footer></>}
  </section>;
}

// Keep the comparison inputs independent of the row's disclosure button.
function ConsultSchools({rows,details,compare,renderMajor,caption,onSelect,onMore}) {
  const [active,setActive]=useState(null);
  const panel=useId();
  const trigger=useRef(null);
  const columns=["대학","모집단위","전형","50% 컷","70% 컷","수능 최저","모의 판정"];
  useLayoutEffect(()=>{
    const button=trigger.current;
    if (!button || !button.getClientRects().length) return;
    const {top,bottom}=button.getBoundingClientRect();
    if (top<145 || bottom>window.innerHeight*.48) button.scrollIntoView({block:"start",behavior:"instant"});
    if (!active) button.focus({preventScroll:true});
  },[active]);
  if (!rows.length) return <p role="status">조건에 맞는 대학이 없습니다. 검색어나 판정을 바꿔 보세요.</p>;
  return <div className="cs-rows">
    <div aria-hidden="true" className="cs-head"><span>비교</span>{columns.map(key=><span key={key}>{key}</span>)}<span>상세</span></div>
    {rows.map(row=>{
      const item=details(row);
      const open=active===item.key;
      const close=()=>setActive(null);
      return <div className="cs-school" key={item.key} data-expanded={open}>
        <div className="cs-line">
          <label>{compare.check(item)}</label>
          <button type="button" data-kdn-bare className="cs-trigger" aria-expanded={open} aria-controls={open?panel:undefined}
            aria-label={[item.university,...columns.slice(1).map(key=>key+" "+item.fields[key]),open?"상세 접기":"상세 보기"].join(", ")}
            onClick={e=>{
              trigger.current=e.currentTarget;
              if (open) return close();
              onSelect(row);
              setActive(item.key);
            }}>
            <strong>{row.university}</strong><b>{item.fields["모집단위"]}</b>
            {columns.slice(2).map(label=><span key={label} className="cs-value">
              <small>{label}</small><span className={label==="모의 판정"?"ln-judge "+item.status:undefined}>{item.fields[label]}</span>
            </span>)}
            <span className="cs-expand">{open?"접기":"상세 보기"}<ChevronDown size={15} aria-hidden="true"/></span>
          </button>
        </div>
        {open && <div id={panel} className="cs-detail" onKeyDown={event=>{
          if (event.key==="Escape" && !event.defaultPrevented && event.target.tagName!=="SELECT") {
            event.stopPropagation();
            close();
          }
        }}>{renderMajor(row,{inline:true,caption,onBack:close,onMore})}</div>}
      </div>;
    })}
  </div>;
}
