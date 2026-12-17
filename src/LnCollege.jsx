import React, { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Star, ArrowLeft, Columns3, Printer, Landmark } from "lucide-react";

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
export function CollegeFold({ label, children, short, className="" }) {
  const [expanded, setExpanded] = useState(false);
  const light = useLightCollege();
  if (!light) return children;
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
  .ln-major-body {display:grid;grid-template-columns:36% 1fr;gap:18pt}
  .ln-major dl {margin:0} .ln-major dl>div {display:flex;gap:6pt;justify-content:space-between;border-bottom:1pt solid #cbd8de;padding:7pt 0}
  .ln-major dd {margin:0;text-align:right;font-weight:660} .ln-major dt {min-width:54pt}
  .ln-major .ln-major-min {display:flex;align-items:center;gap:9pt}
  .ln-major .ln-major-min b {color:#33516b}
  .ln-major .ln-major-min b[data-status=satisfied] {color:#006d59}
  .ln-major .ln-major-min b[data-status=unsatisfied] {color:#a6341f}
  .ln-major .ln-course-table th:first-child {width:28%}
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

const statusText={satisfied:"충족",unsatisfied:"미충족","no-minimum":"최저 없음",unavailable:"성적 미입력",manual:"원문 확인",unlinked:"자료 미연결"};
const gradeLabels=["국어","수학","영어","통합사회","통합과학","한국사"];
export function CollegeMajor({university,department,region,fields=[],tracks=[],grades,round,progress,loading,caption,onBack,onMore,children}) {
  const paper=useRef(null);
  const [index,setIndex]=useState(0);
  const current=tracks[index] || tracks[0];
  const result=current?.evaluation;
  const status=result?.status;
  const minimum=status==="no-minimum"?"없음":result?.ruleText || result?.reason || "기준 확인 필요";
  const studentSum=result?.studentSum;
  const hasGrades=gradeLabels.some(key=>grades?.[key]!=null && grades[key]!=="");
  const courses=(progress?.courseGroups||[]).filter(([,list])=>list?.length);
  const matched=new Set(progress?.matchedCourses || []);
  const data=[["지역",region], ...fields, ["수능 최저",minimum], ["자료 기준",result?.year && result.year+"학년도"]].filter(([,v])=>v!=null&&v!=="");
  useEffect(()=>{
    const root=paper.current;
    if (!root) return;
    root.focus({preventScroll:true});
    if(root.getBoundingClientRect().top>window.innerHeight*0.5)root.parentElement.scrollIntoView({block:"start",behavior:"instant"});
  },[]);
  return <section className="ln-major-wrap no-print">
    <div className="ln-major-top">
      <button type="button" data-back onClick={onBack}><ArrowLeft size={14}/>{caption} 목록</button>
      {onMore && <button type="button" onClick={onMore}>전체 전형·근거</button>}
      <SheetButton source={paper} title="모집단위 상세" subtitle={round || "대학·전형 상담 자료"}>상세 인쇄·PDF</SheetButton>
    </div>
    <article className="ln-major" tabIndex={-1} ref={paper}>
      <div className="ln-major-title">
        <Landmark size={27}/>
        <h2><small>{region && region!=="미지정" ? region+" · " : ""}모집단위 상세</small>{university}　{department||"전체 모집단위"}</h2>
        {!!children && <div className="ln-screen-only">{children}</div>}
      </div>
      <div className="ln-major-body">
        <div className="ln-major-info">
          <h3>{current?.track || "전형 정보"}</h3>
          {tracks.length>1 && <select className="ln-screen-only" aria-label="최저 기준 전형 선택" value={index} onChange={event=>setIndex(Number(event.target.value))}>
            {tracks.map((entry,i)=><option key={i} value={i}>{entry.track || "전형 "+(i+1)}</option>)}
          </select>}
          <dl>{data.map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
        </div>
        <div className="ln-major-evidence">
          <section>
            <h3>수능 최저 모의 판정</h3>
            <div className="ln-major-min">
              <b data-status={status}>{statusText[status] || "확인 필요"}</b>
              {studentSum!=null && result?.count && result.ruleType!=="each" && <strong>{result.count}합 {studentSum}</strong>}
              {round && <span>{round}</span>}
            </div>
            {hasGrades && <table><thead><tr>{gradeLabels.map(label=><th scope="col" key={label}>{label}</th>)}</tr></thead>
              <tbody><tr>{gradeLabels.map(label=><td key={label}>{grades[label]==null || grades[label]==="" ? "–" : grades[label]+"등급"}</td>)}</tr></tbody>
            </table>}
            {!hasGrades && <p>연결된 모의고사 성적이 없습니다.</p>}
          </section>
          <section>
            <h3>권장과목 이수 현황</h3>
            {progress?.estimated && <p>공통 과목으로 추정한 자료입니다. 대학 발표 자료와 대조하세요.</p>}
            {courses.length ? <table className="ln-course-table">
              <thead><tr><th scope="col">구분</th><th scope="col">과목</th><th scope="col">이수 확인</th></tr></thead>
              <tbody>{courses.flatMap(([label,list])=>[true,false].map(done=>{
                const names=list.filter(name=>matched.has(name)===done);
                return names.length ? <tr key={label+done}><th scope="row">{label}</th><td>{names.join(" · ")}</td>
                  <td><span data-done={done}>{done ? "이수 확인" : "미확인"}</span></td></tr> : null;
              }))}</tbody>
            </table> : <p>{loading?"권장과목을 불러오는 중입니다.":"연결된 권장과목 정보가 없습니다."}</p>}
          </section>
        </div>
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
  if (!light || !rows.length) return null;
  const filters=[["","전체"],["satisfied","충족"],["unsatisfied","미충족"],["no-minimum","최저 없음"],["other","확인 필요"]];
  const {searched,filtered,bucket}=filterCollegeRows(rows,statusFor,{query,filter});
  const index=Math.min(page, Math.max(0,Math.ceil(filtered.length/countPerPage)-1));
  const first=index*countPerPage;
  const selected=detail && typeof detail==="object" && rows.find(row=>
    admission ? row._index===detail._index : row.id===detail.id
  );
  if (selected && renderMajor) return renderMajor(selected,{caption,onBack:()=>setDetail(false),onMore:()=>setDetail(true)});
  if (detail===true) return <div className="ln-college-back no-print"><button type="button" onClick={()=>setDetail(false)}><ArrowLeft size={15}/> {caption} 목록</button></div>;
  const metrics = admission ? ["지역","반영 과목"] : ["50% 컷","70% 컷"];
  const labels = [...metrics, "수능 최저", "모의 판정"];
  return <section className="ln-college no-print" aria-label={caption}>
    <header><b>{caption} <em>{filtered.length.toLocaleString()}건</em></b>
      {!admission && <input type="search" aria-label="관심 대학 검색" placeholder="대학·학과·전형 검색" value={query} onChange={e=>{setScope({query:e.target.value,filter});setPage(0);}}/>}
      <div className="ln-college-actions"><button type="button" onClick={()=>setDetail(true)}>목록 + 상세</button>{compare.actions}</div>
    </header>
    {statusFor && !compare.grid && <div className="ln-min-filter" role="group" aria-label="수능 최저 모의 판정 필터">
      <b>수능 최저</b>{filters.map(([id,label])=><button key={id} data-kdn-bare type="button" aria-pressed={filter===id}
        onClick={()=>{setScope({query,filter:id});setPage(0);}}>{label} <span>{id?searched.filter(row=>bucket(row)===id).length:searched.length}</span></button>)}
    </div>}
    {compare.grid || <><div className="ln-college-scroll" tabIndex={0} role="region" aria-label={caption+" 표"}>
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
    </div><footer><span>{filtered.length ? first+1 : 0}–{Math.min(filtered.length,first+countPerPage)} / {filtered.length}건</span>
      {filtered.length>countPerPage && <><button type="button" disabled={!index} onClick={()=>setPage(index-1)}>이전</button>
      <button type="button" disabled={first+countPerPage>=filtered.length} onClick={()=>setPage(index+1)}>다음</button></>}
      <span>대학명이나 모집단위를 눌러 상세 정보를 확인하세요.</span></footer></>}
  </section>;
}
