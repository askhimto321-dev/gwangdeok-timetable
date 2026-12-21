import React, { Fragment, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, ChevronUp, Download, Users, ClipboardCheck, GraduationCap } from "lucide-react";
import { formatMinutes as duration, projectIssues, statusLabels, studentStats, typeLabels } from "./projectFlow.js";
import { memberRole } from "./projectMembers.js";
import { slotMinutes } from "./projectRules.js";
import "./projectResults.css";

const views = [["students","학생별 실적"],["staff","담당교사별 현황"],["review","검토 현황"]];
const waiting = ["planSubmitted","reportSubmitted","reviewed"];
const returned = ["planReturned","reportReturned"];
const reviewOptions = {pending:"검토 대기",planSubmitted:"계획서 검토",reportSubmitted:"보고서 검토",reviewed:"최종 확인 대기",returned:"보완 요청",approved:"결과 확정",all:"전체"};
const field = p => ["applied","planSubmitted","planReturned"].includes(p.status) ? "plan" : "actual";
const approved = p => p.status === "approved";
const lower = str => String(str || "").replace(/\s/g,"").toLowerCase();
const count = (list,check) => list.filter(check).length;
const typeCount = (list,type) => count(list,p=>p.type===type);
const pageSize = 9;

// CSV에서 셀 구분 문자가 열을 나누거나 첫 문자가 수식으로 해석되지 않도록 한다.
function csvCell(value) {
  const text = String(value ?? "").replace(/[\x00-\x1f\x7f\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]/g," ");
  const escape = /^[=+@-]/.test(text.normalize("NFKC").trimStart());
  return '"' + (escape ? "'" : "") + text.replaceAll('"','""') + '"';
}
function saveTable(name,rows) {
  const csv = rows.map(row=>row.map(csvCell).join(",")).join("\r\n");
  const url = URL.createObjectURL(new Blob(["\ufeff",csv],{type:"text/csv;charset=utf-8"}));
  const link = document.createElement("a");
  link.href=url;
  link.download=name+".csv";
  link.click();
  setTimeout(()=>URL.revokeObjectURL(url),30000);
}

function byPerson(data,projects,students,includeAll) {
  const rows = new Map();
  const roster = new Map(data.roster.map(s=>[s.sid,s.name]));
  function ensure(id,name) {
    // 전출입 등으로 학번이 재사용돼도 기존 참여자의 실적을 합산하지 않는다.
    const key = students ? JSON.stringify([id,name]) : id;
    if (!rows.has(key)) rows.set(key,{key,id,name,list:[],mismatch:students && roster.get(id)!==name});
    return rows.get(key);
  }
  for (const p of projects) {
    if (students) for (const member of p.members) ensure(member.sid,member.name).list.push(p);
    else ensure(p.teacherId,p.teacherName).list.push(p);
  }
  if (includeAll && data.actor.reviewer) {
    if (students) for (const s of data.roster) ensure(s.sid,s.name);
    else for (const t of data.teachers) ensure(t.id,t.name);
  }
  return [...rows.values()].map(row=>{
    const done = row.list.filter(approved);
    return {
      ...row,done,service:typeCount(row.list,"service"),research:typeCount(row.list,"research"),
      waiting:count(row.list,p=>waiting.includes(p.status)),returned:count(row.list,p=>returned.includes(p.status)),
      minutes:students ? done.reduce((sum,p)=>sum+studentStats(p,row.id).volunteerMinutes,0) : 0,
    };
  }).sort((a,b)=>students ? a.id.localeCompare(b.id) : a.name.localeCompare(b.name,"ko") || a.id.localeCompare(b.id));
}

function sessions(p,sid) {
  return [...(p.actual||[])].sort((a,b)=>a.date.localeCompare(b.date)).map(slot=>{
    const absent = slot.absent?.includes(sid);
    return {...slot,absent,credit:absent || p.type!=="service" ? 0 : slotMinutes(slot)};
  });
}

function ActivityList({row,onOpen,onDocument,compact}) {
  return <div className="vp-stack">{row.list.map(p=>{
    const stats = approved(p) && studentStats(p,row.id);
    return <article key={p.id}>
      <div className="vpr-bar">
        <div><strong>{p.title}</strong> · {p.teacherName} · {typeLabels[p.type]} · {memberRole(p,{sid:row.id})}</div>
        <div className="vp-actions">
          {stats && p.type==="service" && <>
            <button type="button" data-kdn-bare className="vp-btn small" onClick={()=>onDocument(p,"certificate","hwpx")}>확인서 한글 다운로드</button>
            <button type="button" data-kdn-bare className="vp-btn small" onClick={()=>onDocument(p,"certificate","pdf")}>확인서 PDF 다운로드</button>
            <button type="button" data-kdn-bare className="vp-btn small" onClick={()=>onDocument(p,"certificate","print")}>확인서 인쇄</button>
          </>}
          <button type="button" data-kdn-bare className="vp-btn small" onClick={()=>onOpen(p,field(p))}>{field(p)==="plan"?"계획서":"보고서"} 보기</button>
        </div>
      </div>
      {stats ? <>
        <p>참석 {stats.count}회 · 활동 {duration(stats.minutes)} · <strong>봉사 인정 {duration(stats.volunteerMinutes)}</strong></p>
        <div className="vp-tablewrap vpr-sessions">
          <table aria-label={p.title+" 회차별 출결"}>
            <thead><tr>{compact ? <th>활동 일시 · 내용</th> : <><th>활동일</th><th>시간</th><th>활동 내용</th></>}
              <th>출결</th><th>봉사 인정</th></tr></thead>
            <tbody>{sessions(p,row.id).map(s=><tr key={s.date}>
              {compact ? <td className="vpr-wrap"><b>{s.date}</b><div className="vp-note">{s.start}–{s.end}</div>{s.content}</td>
                : <><td>{s.date}</td><td>{s.start}–{s.end}</td><td className="vpr-wrap">{s.content}</td></>}
              <td>{s.absent?"결석":"참석"}</td><td>{duration(s.credit)}</td>
            </tr>)}</tbody>
          </table>
        </div>
      </> : <p className="vp-note">{statusLabels[p.status]} · 확정 후 실적에 반영합니다.</p>}
    </article>;
  })}</div>;
}

function ProjectList({list,onOpen,checks,reviewer,compact}) {
  const [selected,setSelected] = useState(null);
  return <div className="vp-tablewrap vpr-project-list"><table aria-label="프로젝트별 증빙 점검">
    <thead><tr>{compact ? <><th>프로젝트 · 담당교사</th><th>명단 · 서류</th></>
      : <><th>구분</th><th>프로젝트명</th><th>담당교사</th><th>참여 명단</th><th>진행 상태</th><th>증빙 점검</th><th>서류</th></>}</tr></thead>
    <tbody>{list.map(p=>{
      const step = field(p);
      const review = reviewer && waiting.includes(p.status);
      const alerts = checks.get(p.id);
      const open = selected===p.id;
      const Arrow = open ? ChevronUp : ChevronDown;
      const kind = p.type==="service"?"프봉":"학주프";
      const members = <button type="button" data-kdn-bare className="vp-btn small" aria-expanded={open} aria-label={p.title+" 참여 명단"}
        onClick={()=>setSelected(open?null:p.id)}>{p.members.length}명 <Arrow size={14}/></button>;
      const status = <span className={"vp-badge"+(returned.includes(p.status)?" amber":"")}>{statusLabels[p.status]}</span>;
      const check = alerts?.length ? <span className="vp-badge amber">확인 필요 {alerts.length}건</span>
        : alerts ? "등록 기준 통과" : returned.includes(p.status) ? "보완 중" : "제출 전";
      const document = <button type="button" data-kdn-bare className={"vp-btn small"+(review?" primary":"")} onClick={()=>onOpen(p,step)}>
        {step==="plan"?"계획서":"보고서"} {review?"검토":"보기"}</button>;
      return <Fragment key={p.id}><tr>
        {compact ? <>
          <td className="vpr-wrap"><b>{p.title}</b><div className="vp-note">{kind} · {p.teacherName}</div>
            <div className="vpr-state">{status}{check}</div></td>
          <td><div className="vpr-row-actions">{members}{document}</div></td>
        </> : <>
          <td>{kind}</td><td className="vpr-wrap">{p.title}</td><td>{p.teacherName}</td><td>{members}</td>
          <td>{status}</td><td className="vpr-wrap">{check}</td><td>{document}</td>
        </>}
      </tr>
      {open && <tr><td colSpan={compact?2:7} className="vpr-detail">
        <div className="vpr-members">{p.members.map(m=><span key={m.sid}>{m.sid} {m.name} · {memberRole(p,m)}</span>)}</div>
        {alerts?.length>0 && <ul className="vp-warn">{alerts.map((message,i)=><li key={i}>{message}</li>)}</ul>}
      </td></tr>}</Fragment>;
    })}</tbody>
  </table></div>;
}

// 확정 직후에는 이 프로젝트의 출결과 연간 누계를 구분해 보여 준다.
export function ProjectOutcome({project:p}) {
  if(!approved(p)) return null;
  const service=p.type==="service";
  return <details open className="vpr-outcome">
    <summary><span>{p.title}</span> <b>확정 내역</b> · {p.members.length}명 · {p.actual.length}회</summary>
    <div className="vp-tablewrap">
      <table aria-label="선택한 프로젝트의 확정 내역">
        <thead><tr><th scope="col">참여 학생</th><th scope="col">참석</th><th scope="col">불참일</th>
          <th scope="col">활동 시간</th><th scope="col">봉사 인정</th></tr></thead>
        <tbody>{p.members.map(m=>{
          const stats=studentStats(p,m.sid);
          const absent=p.actual.filter(a=>a.absent?.includes(m.sid)).map(a=>a.date).sort();
          return <tr key={m.sid}>
            <th scope="row"><span>{m.sid}</span> {m.name}{memberRole(p,m)!=="참여" && <small> {memberRole(p,m)}</small>}</th>
            <td>{stats.count}회</td>
            <td>{absent.length?absent.map(d=><time key={d} dateTime={d}>{d.slice(5).replace("-",".")}</time>):"—"}</td>
            <td>{duration(stats.minutes)}</td>
            <td><b>{duration(stats.volunteerMinutes)}</b></td>
          </tr>;
        })}</tbody>
      </table>
    </div>
    {!service && <p className="vp-note">학주프는 활동 시간만 기록하며 봉사시간에 합산하지 않습니다.</p>}
  </details>;
}

export default function ProjectResults({data,onOpen,onDocument}) {
  const panel = useRef(null);
  const [compact,setCompact] = useState(false);
  // 창 크기보다 업무 영역의 실제 너비를 사용해 펼친 행과 보이는 열 수를 맞춘다.
  useLayoutEffect(()=>{
    const observer = new ResizeObserver(([entry])=>setCompact(entry.contentRect.width<=700));
    observer.observe(panel.current);
    return ()=>observer.disconnect();
  },[]);
  const [view,setView] = useState("students");
  const [query,setQuery] = useState("");
  const [all,setAll] = useState(false);
  const [filter,setFilter] = useState("pending");
  const [expanded,setExpanded] = useState(null);
  const [page,setPage] = useState(0);
  const students = view==="students", review = view==="review";
  const active = useMemo(()=>data.projects.filter(p=>p.status!=="withdrawn" && p.status!=="draft"),[data.projects]);
  const pending = count(active,p=>waiting.includes(p.status));
  const checks = useMemo(()=>{
    const found = new Map();
    if (students) return found;
    for (const p of active) {
      if (waiting.includes(p.status) || approved(p)) found.set(p.id,projectIssues(p,field(p),data));
    }
    return found;
  },[active,data,students]);
  const people = useMemo(()=>review ? [] : byPerson(data,active,students,all),[data,active,students,all,review]);
  const match = row => lower(row.title+" "+row.teacherName).includes(lower(query));
  const rows = review ? active.filter(p=>match(p) && (filter==="all" || filter===p.status ||
    (filter==="pending" && waiting.includes(p.status)) || (filter==="returned" && returned.includes(p.status))))
    : people.filter(row=>lower((students ? row.id : "")+row.name).includes(lower(query)) || row.list.some(match));
  const pages = Math.max(1,Math.ceil(rows.length/pageSize)), current = Math.min(page,pages-1);
  const visible = rows.slice(current*pageSize,(current+1)*pageSize);
  const reset = () => { setPage(0); setExpanded(null); };
  const select = key => {setView(key);setQuery("");setAll(false);setFilter("pending");reset();};
  const scope = data.actor.reviewer ? "학교 전체" : data.viewOnly ? "선택한 교사의 프로젝트" : "내 담당 프로젝트";
  const prompt = review ? "프로젝트명 또는 담당교사" : students ? "학번·이름 또는 프로젝트명" : "담당교사 또는 프로젝트명";
  const exportName = (data.preview?"미리보기_":"")+data.year+"학년도_"+views.find(v=>v[0]===view)[1];
  function download() {
    if (students) saveTable(exportName,[["학번","학생명","참여 프봉","참여 학주프","확정 프봉","확정 학주프","봉사 인정(분)","봉사 인정 시간","현재 명단 대조"],
      ...rows.map(r=>[r.id,r.name,r.service,r.research,typeCount(r.done,"service"),typeCount(r.done,"research"),r.minutes,duration(r.minutes),r.mismatch?"확인 필요":"일치"])]);
    else if (review) saveTable(exportName,[["프로젝트명","구분","담당교사","참여 인원","진행 상태","증빙 점검"],
      ...rows.map(p=>[p.title,typeLabels[p.type],p.teacherName,p.members.length,statusLabels[p.status],checks.has(p.id)?checks.get(p.id).length ? checks.get(p.id).length+"건 확인 필요" : "등록 기준 통과":"미점검"])]);
    else saveTable(exportName,[["담당교사","담당 합계","프봉","학주프","검토 대기","보완","확정 프봉","확정 학주프","확정 합계","확정 중 재확인 건수"],
      ...rows.map(r=>[r.name,r.list.length,r.service,r.research,r.waiting,r.returned,typeCount(r.done,"service"),typeCount(r.done,"research"),r.done.length,count(r.done,p=>checks.get(p.id)?.length)])]);
  }
  function downloadDetails() {
    saveTable(exportName+"_활동별", [["학번","학생명","구분","프로젝트명","담당교사","활동일","시작","종료","장소","활동 내용","출결","참석(분)","봉사 인정(분)","현재 명단 대조","역할"],
      ...rows.flatMap(r=>r.done.flatMap(p=>sessions(p,r.id).map(s=>[r.id,r.name,typeLabels[p.type],p.title,p.teacherName,s.date,s.start,s.end,s.place,s.content,
        s.absent?"결석":"참석",s.absent?0:slotMinutes(s),s.credit,r.mismatch?"확인 필요":"일치",memberRole(p,{sid:r.id})])))]);
  }
  const exportMenu = <details className="vpr-export" onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget))e.currentTarget.open=false;}}
        onKeyDown={e=>{if(e.key==="Escape"){e.currentTarget.open=false;e.currentTarget.querySelector("summary").focus();}}}>
        <summary className="vp-btn small" aria-label="CSV 내보내기"><Download size={15}/>{compact?"CSV":"CSV 내보내기"}<ChevronDown size={14}/></summary>
        <div onClick={e=>{if(e.target.closest("button"))e.currentTarget.parentElement.open=false;}}>
        {students && <button type="button" data-kdn-bare className="vp-btn small" disabled={!rows.some(r=>r.done.length)} onClick={downloadDetails}><Download size={15}/>활동별 CSV</button>}
        <button type="button" data-kdn-bare className="vp-btn small" disabled={!rows.length} onClick={download}><Download size={15}/>집계 CSV</button>
        </div>
      </details>;
  return <section ref={panel} className="vp-card vpr" data-compact={compact} aria-label="프로젝트 결과 확인">
    <div className="vp-head">
      <div role="group" aria-label="결과 보기" className="vpr-tabs">{views.map(([key,label])=>
        <button type="button" data-kdn-bare key={key} className="vp-btn" aria-pressed={view===key} onClick={()=>select(key)}>
          {key==="students"?<GraduationCap size={17}/>:key==="review"?<ClipboardCheck size={17}/>:<Users size={17}/>}{label}
          {key==="review" && pending>0 && <b className="vp-badge amber">대기 {pending}</b>}
          {view===key && !review && <b>{rows.length}명</b>}
        </button>)}</div>
      {!compact && exportMenu}
    </div>
    <div className="vpr-bar">
      <div className="vpr-search">
        <input type="search" aria-label={prompt} placeholder={prompt} value={query} onChange={e=>{setQuery(e.target.value);reset();}}/>
        {compact && exportMenu}
        {review ? <select aria-label="검토 상태" value={filter} onChange={e=>{setFilter(e.target.value);reset();}}>
          {Object.entries(reviewOptions).map(([key,label])=><option key={key} value={key}>{label}</option>)}
        </select> : data.actor.reviewer && <label><input type="checkbox" checked={all} onChange={e=>{setAll(e.target.checked);reset();}}/>{students?"미참여 학생 포함":"미담당 교사 포함"}</label>}
      </div>
      <span className="vp-note" aria-live="polite">{scope}{review && " · "+rows.length+"건"}</span>
      <span className="vp-note">{students ? <>진행 중 포함 · <strong>봉사시간은 확정된 프봉만 합산</strong></>
        : review ? "증빙 점검 기준 · 등록된 일정과 입력 자료"
        : "다면평가 참고용 · 철회 건 제외 · 최종 인정은 위원회 결정"}</span>
    </div>
    {!rows.length ? <div className="vpr-empty">{query ? "검색 결과가 없습니다." : review && filter==="pending" ? "검토 대기 중인 프로젝트가 없습니다." : "해당하는 내역이 없습니다."}</div>
      : review ? <ProjectList list={visible} reviewer={data.actor.reviewer} onOpen={onOpen} checks={checks} compact={compact}/>
      : <div className="vp-tablewrap vpr-summary" data-students={students}><table aria-label={students?"학생별 프로젝트 참여와 봉사시간":"교사별 프로젝트 담당 건수"}>
        <thead><tr>
          {students && <th className="vpr-wide">학번</th>}<th>{students?"이름":"담당교사"}</th><th className="vpr-wide">프봉</th><th className="vpr-wide">학주프</th>
          {!students && <><th>담당 합계</th><th className="vpr-wide">검토 대기</th><th className="vpr-wide">보완</th></>}
          <th>확정</th>{students && <th>{compact?"봉사 인정":"인정 봉사시간"}</th>}<th>상세</th>
        </tr></thead>
        <tbody>{visible.map(row=>{
          const open = expanded===row.key;
          const Arrow = open ? ChevronUp : ChevronDown;
          return <Fragment key={row.key}><tr data-open={open}>
            {students && <td className="vpr-wide">{row.id}</td>}<td><b>{row.name}</b>
              {row.mismatch && <span className="vp-badge amber">명단 확인</span>}
              <span className="vpr-mini">{students ? row.id : "검토 "+row.waiting+" · 보완 "+row.returned}</span>
              <span className="vpr-mini">프봉 {row.service} · 학주프 {row.research}</span>
            </td><td className="vpr-wide">{row.service}</td><td className="vpr-wide">{row.research}</td>
            {!students && <><td className="vpr-total">{row.list.length}</td><td className="vpr-wide">{row.waiting}</td><td className="vpr-wide">{row.returned || "–"}</td></>}
            <td>{row.done.length}</td>{students && <td className="vpr-total">{duration(row.minutes)}</td>}
            <td><button type="button" data-kdn-bare className="vp-btn small" aria-label={row.name+" 활동 내역 "+(open?"접기":"펼치기")} aria-expanded={open}
              disabled={!row.list.length} onClick={()=>setExpanded(open?null:row.key)}>{open?"접기":"보기"}<Arrow size={14}/></button></td>
          </tr>{open && <tr><td className="vpr-detail" colSpan={compact?4:students?7:8}>
            {students ? <ActivityList row={row} onOpen={onOpen} onDocument={onDocument} compact={compact}/>
              : <><div className="vpr-approved">확정된 프봉 {typeCount(row.done,"service")}건 · 학주프 {typeCount(row.done,"research")}건</div>
                <ProjectList list={row.list} reviewer={data.actor.reviewer} onOpen={onOpen} checks={checks} compact={compact}/></>}
          </td></tr>}</Fragment>;
        })}</tbody>
      </table></div>}
    {pages>1 && <div className="vp-actions vpr-pages">
      <span>{current*pageSize+1}–{current*pageSize+visible.length} / 전체 {rows.length}{review?"건":"명"}</span>
      <button type="button" data-kdn-bare className="vp-btn small" disabled={!current} onClick={()=>{setPage(current-1);setExpanded(null);}}>이전</button>
      <span>{current+1} / {pages}</span>
      <button type="button" data-kdn-bare className="vp-btn small" disabled={current===pages-1} onClick={()=>{setPage(current+1);setExpanded(null);}}>다음</button>
    </div>}
  </section>;
}
