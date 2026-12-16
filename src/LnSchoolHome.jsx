import React, { useState } from "react";
import { ArrowUpRight, CalendarDays, ChevronRight, Inbox, Search, Pencil, BookOpen, CheckCheck, Users, FileCheck2, LayoutGrid, Megaphone, ClipboardList, Phone, ArrowLeftRight, CalendarPlus, MessagesSquare, GraduationCap } from "lucide-react";
import "./lnSchoolHome.css";
import { CampusScenes } from "./LightNewCampus.jsx";
import { schoolDayState, cellText, fullSubject } from "./ZoneToday.jsx";
import { PERIOD_TIMES } from "./lessonStamps.js";
import { homeDeadlines } from "./homeDeadlines.js";
import { fireOverlay } from "./AppOverlays.jsx";

const week = "일월화수목금토";
const dayNumber = time => {
  const d = new Date(time);
  return d.getMonth()+1 + "." + d.getDate() + "(" + week[d.getDay()] + ")";
};
const calendar = () => fireOverlay("kd:calendar");
const search = () => fireOverlay("kd:search", { tab: "student" });

const taskIcons = {
  "z-records": BookOpen, "z-rec-volunteer": CheckCheck, "z-rec-club": Users,
  "z-rec-check": FileCheck2, "z-placement": LayoutGrid, "z-notice": Megaphone,
  "z-stamps": ClipboardList, "z-contacts": Phone, "z-handover": ArrowLeftRight,
  "planner-add": CalendarPlus, "view-consultation": MessagesSquare, "view-susiNaviBeta": GraduationCap,
};
const defaults = ["classGrades","gradeLookup","calc","z-records","z-rec-volunteer","planner-add","view-consultation","z-notice"];
function HomeLinks({ schoolDay, shortcuts, exam, examZone }) {
  const { pinOwner, canSearch, actions } = schoolDay;
  const storageKey = "kd_home_pins_" + pinOwner;
  const [saved, save] = useState(() => {
    try {
      const value = pinOwner && JSON.parse(localStorage.getItem(storageKey));
      if (Array.isArray(value)) return [...new Set(value)].slice(0,6);
    } catch { /* 이 브라우저에서 저장소를 사용할 수 없는 경우 */ }
    return [];
  });
  const [draft, edit] = useState(null);
  const [error, setError] = useState(false);
  const items = new Map(shortcuts.map(item => [item.key, item]));
  for (const item of examZone) {
    // 성적 리포트와 성적·진학은 같은 화면을 연다.
    if (item.key !== "report") items.set(item.key === "minimum" ? "minimumAchievement" : item.key, item);
  }
  for (const action of actions) {
    const Icon = taskIcons[action.key];
    if (Icon) items.set(action.key, {key:action.key, title:action.label, icon:<Icon size={18}/>, onClick:action.run});
  }
  const present = list => list.filter(key => items.has(key));
  const enabled = present(saved);
  const preferred = present(defaults);
  const initial = enabled.length ? enabled : [...new Set([...preferred, ...items.keys()])].slice(0,6);
  const priority = exam ? present(["calc", "classGrades", "minimumAchievement", "grades"]) : [];
  const pinned = [...new Set([...priority,...initial])];
  const apply = () => {
    save(draft);
    setError(false);
    try {
      if (pinOwner) localStorage.setItem(storageKey, JSON.stringify(draft));
      else setError(true);
    } catch { setError(true); }
    edit(null);
  };
  return <nav aria-label="홈 업무 바로가기" className="ln-home-box ln-home-tools"
    onKeyDown={e=>{if (e.key==="Escape" && draft) edit(null);}}>
    <div className="ln-home-title">
      <h2>{draft ? "바로가기 편집" : "자주 쓰는 업무"}</h2>
      {draft ? <>
        <span role="status">{draft.length} / 6</span>
        <button type="button" onClick={()=>edit(null)}>취소</button>
        <button type="button" onClick={apply} disabled={!draft.length}>저장</button>
      </> : <>
        {canSearch && <button type="button" onClick={search}><Search size={15}/>최근 학생·검색</button>}
        <button type="button" onClick={()=>edit(initial)}><Pencil size={14}/>편집</button>
      </>}
    </div>
    {draft && <p>선택한 순서로 최대 6개까지 표시합니다. 시험 기간에는 성적 업무가 앞에 추가됩니다.</p>}
    {error && !draft && <p role="status">이 기기에 저장하지 못했습니다. 현재 화면에만 적용됩니다.</p>}
    <div className="ln-home-links">
      {(draft ? [...items.keys()] : pinned).map(key=>{
        const s=items.get(key);
        const order=draft?.indexOf(key);
        return <button type="button" data-kdn-bare key={key}
          aria-pressed={draft ? order>=0 : undefined} disabled={!!draft && order<0 && draft.length>=6}
          onClick={draft ? ()=>edit(order>=0 ? draft.filter(k=>k!==key) : [...draft,key]) : s.onClick}
          data-exam={!draft && priority.includes(key) ? true : undefined}>
          {s.icon}{s.title}{draft ? <b>{order>=0 ? order+1 : ""}</b> : <ChevronRight size={15} aria-hidden="true"/>}
        </button>;
      })}
    </div>
  </nav>;
}

export default function LnSchoolHome({ schoolDay, now, events, exam, examZone, shortcuts, onOpenRecords }) {
  const { tables, grade, names, room, notices } = schoolDay;
  const groups = Object.keys(tables).filter(key=>tables[key] && [..."월화수목금"].some(d=>tables[key][d]?.some(Boolean))).sort((a,b)=>Number(a)-Number(b));
  const [picked, choose] = useState("");
  const selected = groups.includes(picked) ? picked : groups.includes(String(room)) ? String(room) : groups[0];
  const state = schoolDayState(now);
  const weekday = state.kind==="weekend" ? "월" : week[now.getDay()];
  const lessons = tables[selected]?.[weekday] || [];
  const course = no => cellText(lessons[no-1]);
  const period = state.cur || state.next;
  const status = state.cur ? "수업 중" : {before:"수업 전",lunch:"점심시간",break:"쉬는 시간",weekend:"주말",after:"방과 후"}[state.kind];
  const due = homeDeadlines({events,now,exam,openCalc:examZone.find(s=>s.key==="calc")?.onClick,openRecords:onOpenRecords,calendar});
  const route = key => shortcuts.find(s=>s.key===key);
  const clock = now.toLocaleTimeString("ko-KR",{hour12:false,hour:"2-digit",minute:"2-digit"});
  return <main className="ln-school-home">
    <div className="ln-day-column">
      <header className="ln-home-hero">
        <CampusScenes/>
        <span>{now.getMonth()+1}월 {now.getDate()}일 {week[now.getDay()]}요일{selected && "　·　"+grade+"학년 "+selected+"반"}</span>
        <h1>{period ? (state.cur ? "" : "다음 ") + period.no+"교시 "+course(period.no) : clock} <small>{status}</small></h1>
        <span>{period ? period.from+" – "+period.to+"　·　"+state.left+"분 후 "+(state.cur?"종료":"시작") : state.kind==="weekend" ? "월요일 학급 시간표를 확인하세요." : "오늘 수업이 끝났습니다."}</span>
      </header>
      <section className="ln-home-box ln-home-classes">
        <div className="ln-home-title"><h2>{selected ? (state.kind==="weekend" ? "월요일" : "오늘")+" 시간표" : "학급 시간표"}</h2>
          {selected && state.cur && state.next && <span className="ln-home-next">다음 {state.next.no}교시 · {state.next.start - now.getHours()*60 - now.getMinutes()}분 후</span>}
          {selected && <select value={selected} onChange={e=>choose(e.target.value)} aria-label="시간표 학급">{groups.map(key=><option key={key} value={key}>{grade}학년 {key}반</option>)}</select>}
          {route("timetable") && <button onClick={selected ? () => schoolDay.openClass(selected) : route("timetable").onClick}>시간표 열기 <ArrowUpRight size={15}/></button>}
        </div>
        {selected ? <table aria-label={grade+"학년 "+selected+"반 "+weekday+"요일 학급 시간표"}>
          <colgroup><col/><col/><col/><col/></colgroup>
          <thead><tr><th scope="col">교시</th><th scope="col">시간</th><th scope="col">과목</th><th scope="col">수업 형태</th></tr></thead>
          <tbody>{PERIOD_TIMES.map(([from,to],i)=>{
            const raw=String(lessons[i] || "").trim();
            const move=raw.match(/^([A-Z])(?:\(\d+\))?_(.+)$/);
            const next = !state.cur && state.next?.no===i+1;
            return <tr key={from} data-next={next||undefined} aria-current={state.cur?.no===i+1 ? "time" : undefined}>
              <th scope="row">{i+1}교시</th>
              <td><time>{from}</time> – <time>{to}</time>
                {state.cur?.no===i+1 && <progress aria-label={state.left+"분 남음"} value={state.total-state.left} max={state.total}/>}
              </td>
              <td>{fullSubject(move?.[2] || raw,names) || "—"}</td>
              <td>{move ? <span className="ln-home-move">이동 {move[1]}</span> : raw ? "학급" : "—"}</td>
            </tr>;
          })}</tbody>
        </table> : <p>표시할 학급 시간표가 없습니다.</p>}
      </section>
    </div>
    <div className="ln-day-column" data-posts={notices.length>0 || undefined}>
      <section className="ln-home-box ln-home-events">
        <div className="ln-home-title"><h2>다가오는 일정</h2><button onClick={calendar}><CalendarDays size={15}/> 달력 열기</button></div>
        {due.map(({title,date,days,end,open,priority,detail},i)=><button type="button" data-kdn-bare className="ln-home-event" data-priority={priority} onClick={open} key={title+date+i}>
          <span className="ln-home-date">{dayNumber(date)}{end>date && <small>– {dayNumber(end)}</small>}</span>
          <span>{title}{detail && <small>{detail}</small>}</span>
          <b data-status={days<0?"active":days===0?"today":days<=2?"soon":undefined}>{days<0?"진행 중":days===0?"오늘":"D-"+days}</b>
          <ChevronRight size={16} aria-hidden="true"/>
        </button>)}
        {!due.length && <p><CalendarDays size={18} aria-hidden="true"/>45일 안에 예정된 학사일정이 없습니다.</p>}
      </section>
      <section className="ln-home-box ln-home-news">
        {notices.length ? <>
          <div className="ln-home-title"><h2>교직원 공지</h2></div>
          {notices.slice(0,3).map((n,i)=><details key={n.id||i}>
            <summary>{n.title || "공지사항"}<ChevronRight size={16} aria-hidden="true"/></summary>
            <div>{n.text || n.content || n.body || "알림함에서 자세한 내용을 확인하세요."}</div>
          </details>)}
        </> : <div className="ln-home-empty">
          <Inbox size={20} aria-hidden="true"/><h2>교직원 공지</h2><p>등록된 공지가 없습니다.</p>
        </div>}
      </section>
      <HomeLinks schoolDay={schoolDay} shortcuts={shortcuts} exam={exam} examZone={examZone}/>
    </div>
  </main>;
}
