import ToolMark from "./ToolMark.jsx";
import { WORK_YEAR } from "./schoolYear.js";
import React, { useEffect, useState } from "react";
import { CalendarDays, ChevronDown, Pencil, Printer } from "lucide-react";
import { fullSubject, schoolDayState } from "./ZoneToday.jsx";
import { PERIOD_TIMES } from "./lessonStamps.js";

import { usePlannerData } from "./TeacherPlanner.jsx";
import { dateKey, expandOccurrences, normalizeItem } from "./teacherPlanner.js";

const days = [..."월화수목금"];
const time = (day,i) => day+" "+(i+1)+"교시";
function meeting(raw, names) {
  const m = String(raw).match(/^([A-Z])(?:\(\d+\))?_(.+)$/);
  const subject = fullSubject(m ? m[2] : raw, names);
  return m ? subject+" · 이동 "+m[1] : subject;
}

function TeacherTodayMemo({ owner, now }) {
  const { all, savePersonal } = usePlannerData(owner);
  const date = dateKey(now);
  const entries = expandOccurrences(all, date, date);
  const [writing, setWriting] = useState(false);
  const [title, setTitle] = useState("");
  const [at, setAt] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const reset = () => { setWriting(false); setTitle(""); setAt(""); setStatus(""); };
  const submit = async event => {
    event.preventDefault();
    if (!title.trim() || busy || all === null) return;
    setBusy(true);
    try {
      const note = normalizeItem({ date, title, time:at, color:"green", remind:-1 });
      if (!await savePersonal(items => [...items, note])) throw new Error();
      reset();
      setStatus("내 일정에 저장했습니다.");
    } catch { setStatus("저장하지 못했습니다. 다시 시도해 주세요."); }
    finally { setBusy(false); }
  };
  return <section className="ln-week-memo no-print" aria-label="오늘 메모">
    <style>{MEMO_CSS}</style>
    <header><h3>오늘 메모</h3>
      <button type="button" aria-label="오늘 메모 추가" aria-expanded={writing} disabled={busy || all === null}
        onClick={()=>{setWriting(!writing); setStatus("");}}><Pencil size={15}/></button>
    </header>
    {writing && <form onSubmit={submit}>
      <input autoFocus aria-label="메모 제목" placeholder="메모 제목" maxLength={80} required value={title} disabled={busy} onChange={e=>setTitle(e.target.value)}/>
      <label>시각 (선택)<input aria-label="메모 시각" type="time" value={at} disabled={busy} onChange={e=>setAt(e.target.value)}/></label>
      <small>내 일정에 저장됩니다. 학생 개인정보는 입력하지 마세요.</small>
      <footer><button type="button" onClick={reset} disabled={busy}>취소</button>
        <button type="submit" className="primary" disabled={busy || !title.trim()}>{busy ? "저장 중" : "저장"}</button></footer>
    </form>}
    {status && <p role="status">{status}</p>}
    {!entries.length ? <p>{all === null ? "불러오는 중" : "오늘 등록된 일정이 없습니다."}</p> :
      <ul>{entries.map(entry=><li key={entry.occKey}>
        <strong>{entry.time || "종일"}{entry.shared && " · 받은 일정"}{entry.done && " · 완료"}</strong>
        {entry.done ? <s>{entry.title}</s> : entry.title}
      </li>)}</ul>}
  </section>;
}

const MEMO_CSS = `
html[data-kd-theme="light-new"] .ln-teacher-week aside .ln-week-memo {
  color:#172f40; font-size:14px; line-height:1.5; margin-bottom:16px; overflow-wrap:anywhere;
  & header, & footer { display:flex; align-items:center; justify-content:space-between; gap:6px; flex-wrap:wrap; }
  & h3 {margin:0; font-size:16px}
  & button {margin:0; padding:7px; width:auto; min-height:33px; cursor:pointer}
  & header button {border:0; color:#006d59; background:#e6f5f0}
  & ul {list-style:none; margin:8px 0 0; padding:0; max-height:clamp(175px,27vh,300px); overflow-y:auto; scrollbar-width:thin}
  & li {border-top:1px solid #cbd8df; padding:8px 0}
  & strong {display:block; color:#006d59; font-size:13px}
  & form {display:grid; grid-template-columns:minmax(0,1fr); gap:7px; padding:8px 0}
  & footer button {flex:1; padding-inline:4px}
  & input {display:block; width:100%; min-width:0; padding:6px; border-radius:6px; border:1px solid #aebfc9; background:white; color:#172f40; font:inherit; box-sizing:border-box}
  & p,& small,& label {color:#526979; font-size:13px; margin:7px 0 0}
}
@media print { .ln-teacher-week .ln-week-memo {display:none!important} }
`;

export default function LnTeacherWeek({ tables, names, grade, semester, owner, plannerOwner, onPlanner }) {
  const [now, tick] = useState(()=>new Date());
  useEffect(()=>{
    const id=setInterval(()=>tick(new Date()),30000);
    return ()=>clearInterval(id);
  },[]);
  const storageKey = JSON.stringify(["kd.teacherWeek",owner,WORK_YEAR,grade,semester]);
  const [picked, save] = useState(()=>{
    try { return JSON.parse(localStorage.getItem(storageKey)) || {}; }
    catch { return {}; }
  });
  const [draft, edit] = useState(null);
  const [info, message] = useState("");
  const rooms = Object.keys(tables).sort((a,b)=>Number(a)-Number(b));
  const available = (d,i)=>rooms.filter(r=>tables[r]?.[d]?.[i]);
  const read = (d,i)=>{
    const entry = (draft || picked)[time(d,i)];
    if (!entry || tables[entry.room]?.[d]?.[i]!==entry.raw) return null;
    return {...entry, title:meeting(entry.raw,names)};
  };
  const change = (d,i,room)=>{
    const next = {...draft};
    if(room) next[time(d,i)]={room,raw:tables[room][d][i]};
    else delete next[time(d,i)];
    edit(next);
  };
  const commit = ()=>{
    const valid = {};
    for (const day of days) PERIOD_TIMES.forEach((_,i)=>{
      if (read(day,i)) valid[time(day,i)]=draft[time(day,i)];
    });
    try {
      localStorage.setItem(storageKey,JSON.stringify(valid));
      message("이번 학기 선택을 이 브라우저에 저장했습니다.");
    } catch { message("브라우저 저장이 차단되어 화면을 나가면 선택이 사라집니다."); }
    save(valid);edit(null);
  };
  const state=schoolDayState(now);
  const day=days[now.getDay()-1];
  const today = day ? PERIOD_TIMES.flatMap(([from,to],i)=>{
    const lesson=read(day,i);
    return lesson ? [{...lesson,from,to,i}] : [];
  }) : [];
  const current=today.find(l=>l.i+1===state.cur?.no);
  const next=current || today.find(l=>l.i+1>=(state.next?.no || 8));
  const stale=Object.values(picked).length>days.reduce((a,d)=>a+PERIOD_TIMES.filter((_,i)=>read(d,i)).length,0);
  return <section className="ln-teacher-week" id="print-area">
    <header><h1><ToolMark tool="teacherWeek"/>교사 시간표 <small>{grade}학년 · {semester==="sem1"?"1":"2"}학기</small></h1>
      {draft ? <>
        <button className="no-print" onClick={()=>edit(null)}>취소</button>
        <button className="no-print primary" onClick={commit}>선택 저장</button>
      </> : <>
        <button className="no-print" onClick={()=>window.print()}><Printer size={15}/> 인쇄·PDF</button>
        <button className="no-print primary" disabled={!rooms.length} onClick={()=>{edit({...picked}); message("");}}><Pencil size={15}/> 내 수업 선택</button>
      </>}
    </header>
    <p className="no-print" role="status">{!rooms.length ? "이 학년의 학급 시간표가 등록되지 않았습니다." : draft ? "담당하는 교시에서 학급과 과목을 고르세요. 빈 교시는 그대로 두세요." : stale ? "학급 시간표가 바뀐 교시는 비워 두었습니다. 내 수업을 다시 선택하세요." : info || "내 수업 선택에서 학급 시간표의 담당 수업을 고르세요. 이 브라우저에 학년·학기별로 저장됩니다."}</p>
    <div className="ln-class-week">
      <div className="kdz-week"><div className="kdz-week-tw"><table aria-label="선택한 교사 시간표">
        <thead><tr><th scope="col">교시</th>{days.map(d=><th className={d===day?"is-today":""} scope="col" key={d}>{d}요일</th>)}</tr></thead>
        <tbody>{PERIOD_TIMES.map(([from],i)=><tr key={from}>
          <th scope="row"><b>{i+1}</b><small>{from}</small></th>
          {days.map(d=>{
            const lesson=read(d,i);
            const open=available(d,i);
            const live = lesson && d===day && i+1===state.cur?.no;
            return <td key={d} className={live ? "is-now" : d===day ? "is-today" : ""} title={lesson?.title}>
              {draft && open.length ? <span className="ln-week-pick">
                <span hidden aria-hidden="true">{lesson ? `${lesson.room}반 · ${lesson.title}` : "—"}<ChevronDown size={14}/></span>
                <select aria-label={time(d,i)} value={lesson?.room || ""} onChange={e=>change(d,i,e.target.value)}>
                  <option value="">—</option>
                  {open.map(r=><option key={r} value={r}>{r}반 · {meeting(tables[r][d][i],names)}</option>)}
                </select>
              </span> : lesson ? <><span className="s">{lesson.title}</span><div>{lesson.room}반</div></> : <span className="none">—</span>}
            </td>;
          })}
        </tr>)}</tbody>
      </table></div></div>
      <aside className="no-print">
        <div className="ln-now">{current ? "지금 수업" : "다음 수업"}<b>{next ? next.title : "—"}</b>
          {next && <span>{next.i+1}교시 · {next.room}반<br/>{next.from} – {next.to}</span>}</div>
        {plannerOwner && <TeacherTodayMemo key={plannerOwner} owner={plannerOwner} now={now}/>}
        {onPlanner && <button className="no-print" style={{margin:"0 0 14px"}} onClick={onPlanner}><CalendarDays size={15}/> 내 일정</button>}
        <h3>오늘 수업</h3>
        {today.map(l=><div key={l.i}><strong>{l.i+1}교시 · {l.room}반</strong>{l.title}</div>)}
        {!today.length && <span>선택한 수업이 없습니다.</span>}
      </aside>
    </div>
  </section>;
}
