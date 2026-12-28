import React, { useState } from "react";
import { ArrowUpRight, BarChart3, Clock3, CalendarDays, ChevronRight, Inbox, Search, Pencil, BookOpen, CheckCheck, Users, FileCheck2, LayoutGrid, Megaphone, ClipboardList, Phone, ArrowLeftRight, CalendarPlus, MessagesSquare, GraduationCap } from "lucide-react";
import { CampusScenes } from "./LightNewCampus.jsx";
import { schoolDayState, fullSubject } from "./ZoneToday.jsx";
import { PERIOD_TIMES } from "./lessonStamps.js";
import { schoolNoticeKind } from "./noticeOrder.js";
import { homeDeadlines } from "./homeDeadlines.js";
import { isExamEvent } from "./examPeriod.js";
import { fireOverlay } from "./AppOverlays.jsx";

const week = "일월화수목금토";
const dayNumber = time => {
  const d = new Date(time);
  return d.getMonth()+1 + "." + d.getDate() + "(" + week[d.getDay()] + ")";
};
const calendar = () => fireOverlay("kd:calendar");
const search = () => fireOverlay("kd:search", { tab: "student" });

// 숫자는 일정 날짜에서 가져온다. 날짜와 이동 동작은 그림 옆에도 텍스트로 표시한다.
function DeskCalendar({ date }) {
  const id = React.useId().replace(/:/g,"");
  return <svg viewBox="0 0 116 92" className="ln-desk" aria-hidden="true">
    <defs>
      <linearGradient id={id+"page"} x2=".18" y2="1">
        <stop stopColor="#d9e7e1"/><stop offset=".33" stopColor="#fff"/><stop offset="1" stopColor="#f6f5e9"/>
      </linearGradient>
      <linearGradient id={id+"rim"} x2=".86" y2=".85">
        <stop stopColor="#379989"/><stop offset=".7" stopColor="#087062"/><stop offset="1" stopColor="#095548"/>
      </linearGradient>
    </defs>
    <ellipse cx="62" cy="78" rx="49" ry="8" fill="#006044" opacity=".09"/>
    <path d="M24 70 77 62 109 69 80 83 13 79Z" fill="#082d25" opacity=".13"/>
    <path d="M80 16 91 17Q96 18 96 24L107 69Q108 73 103 74L79 80Z" fill="#0b4e45"/>
    <g className="ln-desk-leaf" transform="matrix(1 .068 -.19 1 24 6)">
      <rect x="2" y="7" width="73" height="63" rx="6" fill="#76a29a"/>
      <rect y="4" width="73" height="63" rx="6" fill="#c2cfc9" stroke="#b3c8c2"/>
      <rect y="1" width="73" height="63" rx="6" fill={`url(#${id}page)`}/>
      <path d="M0 18V7Q0 1 6 1H67Q73 1 73 7V18Z" fill={`url(#${id}rim)`}/>
      {[13,60].map(x=><g key={x}>
        <circle cx={x} cy="9" r="3" fill="#073a31"/>
        <path d={`M${x} 9V0q0-5 5-5t5 6`} fill="none" stroke="#113a34" strokeWidth="4" strokeLinecap="round"/>
        <path d={`M${x-.5} 8V0q0-5 5-5`} fill="none" stroke="#b1d8c9" strokeWidth="1.6" strokeLinecap="round"/>
      </g>)}
      <text x="36" y="14" fontSize="11" fontWeight="700" textAnchor="middle" fill="white">{date.getMonth()+1}월</text>
      <text x="36" y="54" fontSize="38" fontWeight="790" letterSpacing="-1.5" textAnchor="middle" fill="#153b37">{date.getDate()}</text>
      <path d="M62 64 73 53Q65 56 62 64" fill="#d5e2db"/>
    </g>
  </svg>;
}

// 주말을 사이에 두고 이어지는 정기시험은 평일만 센다. 일반 행사는 전체 기간으로 표시한다.
function progressDays(item) {
  const count = Math.round((item.end - item.date) / 86400000) + 1;
  if (!item.priority || !isExamEvent(item.title)) return {span:count, elapsed:Math.min(1-item.days,count)};
  const first = new Date(item.date).getDay();
  const weekdays = n => {
    let days = Math.floor(n / 7) * 5;
    for (let i=0; i<n%7; i++) if (![0,6].includes((first+i)%7)) days++;
    return days;
  };
  return {span:weekdays(count), elapsed:weekdays(Math.min(1-item.days,count))};
}

function AgendaList({ due, now }) {
  if (!due.length) return <section className="ln-home-events">
    <div className="ln-home-title"><h2>학사일정</h2><button type="button" onClick={calendar}><CalendarDays size={15}/> 달력 열기</button></div>
    <p>45일 안에 예정된 학사일정이 없습니다.</p>
  </section>;
  const [main,...rest]=due;
  const days = main?.days;
  const inProgress = main && days <= 0 && main.end > main.date;
  const {span, elapsed} = inProgress ? progressDays(main) : {};
  const open = item => item.open === calendar
    ? fireOverlay("kd:calendar", { focusDate:item.date }) : item.open();
  const range = item => dayNumber(item.date) + (item.end > item.date ? " – " + dayNumber(item.end) : "");
  const countdown = n => n<0 ? "진행 중" : n===0 ? "오늘" : "D-"+n;
  return <section className="ln-home-events">
    <div className="ln-home-title"><h2>다가오는 일정</h2><button type="button" onClick={calendar}><CalendarDays size={15}/> 달력 열기</button></div>
    <button type="button" data-kdn-bare className="ln-home-lead" onClick={()=>open(main)}>
      <DeskCalendar date={new Date(main.date)}/>
      <span className="ln-lead-info">
        <span><b>{inProgress ? "진행 중" : countdown(days)}</b>{range(main)}</span>
        <strong>{main.title}</strong>
        {main.detail && <small>{main.detail}</small>}
        {span>0 && <span className="ln-lead-phase">
          <span aria-hidden="true">{Array.from({length:Math.min(12,span)},(_,i)=>
            <i key={i} style={{"--done": Math.max(0, Math.min(1, elapsed/span*Math.min(12,span)-i))*100+"%"}}/>)}</span>
          {span}일 중 {elapsed}일{main.priority && [0,6].includes(now.getDay()) ? " 진행" : "째"}
        </span>}
      </span>
      <ArrowUpRight size={18} aria-hidden="true"/>
    </button>
    {rest.map((item,i)=><button type="button" data-kdn-bare className="ln-home-event" onClick={()=>open(item)} key={item.title+item.date+i}>
      <span className="ln-home-date">{dayNumber(item.date)}{item.end>item.date && <small>– {dayNumber(item.end)}</small>}</span>
      <span>{item.title}{item.detail && <small>{item.detail}</small>}</span>
      <b data-near={item.days<=2||undefined}>{countdown(item.days)}</b>
      <ChevronRight size={15} aria-hidden="true"/>
    </button>)}
  </section>;
}

function moveShortcut(e) {
  if (e.altKey || e.metaKey || e.ctrlKey || e.shiftKey) return;
  const keys = [...e.currentTarget.querySelectorAll('button')];
  const index = keys.indexOf(e.target);
  if (index < 0) return;
  const step = {ArrowUp:-2, ArrowDown:2, ArrowLeft:-1, ArrowRight:1}[e.key];
  if (!step) return;
  e.preventDefault();
  for (let i = index + step; i >= 0 && i < keys.length; i += step) {
    if (!keys[i].disabled) { keys[i].focus(); break; }
  }
}

const taskIcons = {
  "z-records": BookOpen, "z-rec-volunteer": CheckCheck, "z-rec-club": Users,
  "z-rec-check": FileCheck2, "z-placement": LayoutGrid, "z-notice": Megaphone,
  "z-stamps": ClipboardList, "z-contacts": Phone, "z-handover": ArrowLeftRight,
  "planner-add": CalendarPlus, "view-consultation": MessagesSquare, "view-susiNaviBeta": GraduationCap,
};
const defaults = ["gradeLookup","calc","z-rec-volunteer","planner-add","view-consultation","z-notice","minimumAchievement"];
const featured = new Set(["classGrades", "timetable", "z-records", "z-handover", "z-rec-project"]);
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
  // 사용자가 직접 고른 순서는 보존하고, 기본 바로가기에서만 위쪽과 중복되는 업무를 뺀다.
  const initial = enabled.length ? enabled : [...new Set([...preferred, ...items.keys()])].filter(key=>!featured.has(key)).slice(0,6);
  const priority = exam ? present(["calc", "minimumAchievement", "grades"]) : [];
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
    <div className="ln-home-links" onKeyDown={moveShortcut}>
      {(draft ? [...items.keys()] : pinned).map(key=>{
        const s=items.get(key);
        const order=draft?.indexOf(key);
        return <button type="button" data-kdn-bare key={key}
          aria-pressed={draft ? order>=0 : undefined} disabled={!!draft && order<0 && draft.length>=6}
          onClick={draft ? ()=>edit(order>=0 ? draft.filter(k=>k!==key) : [...draft,key]) : s.onClick}
          data-exam={!draft && priority.includes(key) ? true : undefined}>
          <span className="ln-slot-icon">{s.icon}</span><span>{s.title}</span>{draft ? <b>{order>=0 ? order+1 : ""}</b> : <ArrowUpRight size={15} aria-hidden="true"/>}
        </button>;
      })}
    </div>
  </nav>;
}

function StudentLinks({ student, onNavigate, onOpenStudentView }) {
  const detail = student && [student.sid, student.classLabel].filter(Boolean).join(" · ");
  const links = student
    ? [["grades", "성적 리포트"], ["consultation", "관심대학·상담"], ["susiNaviBeta", "NAVI 분석"], ["timetable", "개인 시간표"]]
    : [["susiNaviBeta", "2027 수시 NAVI"]];
  return <nav className="ln-home-box ln-student-links" aria-label="학생 바로 찾기">
    <button type="button" data-kdn-bare onClick={()=>onNavigate("grades", { focusSearch:true })}
      title={student ? [student.name, detail, "다른 학생 찾기"].filter(Boolean).join(" · ") : undefined}>
      <Search size={16} aria-hidden="true"/>
      <strong>{student ? student.name || "이름 미등록" : "학생 찾기"}</strong>
      <span>{student ? detail : "학번이나 이름 검색"}</span>
    </button>
    <div>{links.map(([view,label])=><button key={view} type="button" data-kdn-bare onClick={()=>onOpenStudentView(view)}>
      {label}{!student && <ArrowUpRight size={15} aria-hidden="true"/>}
    </button>)}</div>
  </nav>;
}

export default function LnSchoolHome({ schoolDay, now, events, exam, examZone, shortcuts, onOpenRecords, openStudent, onNavigate, onOpenStudentView }) {
  const { tables, grade, names, room, notices } = schoolDay;
  const groups = Object.keys(tables).filter(key=>tables[key] && [..."월화수목금"].some(d=>tables[key][d]?.some(Boolean))).sort((a,b)=>Number(a)-Number(b));
  const [picked, choose] = useState("");
  const selected = groups.includes(picked) ? picked : groups.includes(String(room)) ? String(room) : groups[0];
  const state = schoolDayState(now);
  const [preview, setPreview] = useState(null);
  const [tableOpen, toggleTable] = useState(false);
  const weekday = state.kind==="weekend" ? "월" : week[now.getDay()];
  const lessons = tables[selected]?.[weekday] || [];
  const periodLabel = no => {
    const raw = String(lessons[no-1] || "").trim();
    const move = raw.match(/^([A-Z])(?:\(\d+\))?_(.+)$/);
    return [raw ? fullSubject(move?.[2] || raw,names) : "수업 없음",move?.[1]];
  };
  const course = no => {
    const [label,group]=periodLabel(no);
    return group ? `${label} · 이동 ${group}` : label;
  };
  const period = selected && (state.cur || state.next);
  const status = state.cur ? "수업 중" : {before:"수업 전",lunch:"점심시간",break:"쉬는 시간",weekend:"주말",after:"방과 후"}[state.kind];
  const due = homeDeadlines({events,now,exam,openCalc:examZone.find(s=>s.key==="calc")?.onClick,openRecords:onOpenRecords,calendar});
  const route = key => shortcuts.find(s=>s.key===key);
  const clock = now.toLocaleTimeString("ko-KR",{hour12:false,hour:"2-digit",minute:"2-digit"});
  const today = new Date(now.getTime() - now.getTimezoneOffset()*60000).toISOString().slice(0,10);
  const previewKey = [today,selected,state.kind,state.cur?.no,state.next?.no].join("|");
  const daySelection = preview?.key === previewKey ? preview.index : -1;
  const selectedPeriod = daySelection >= 0 ? PERIOD_TIMES[daySelection] : null;
  const activeIndex = daySelection >= 0 ? daySelection : period ? period.no-1 : -1;
  const continued = [["z-records",BookOpen,"기재 현황 확인"],["z-handover",ArrowLeftRight,"진행 단계 확인"],["z-rec-project",ClipboardList,"계획서·회차 확인"]]
    .map(([key,Icon,hint])=>({key,Icon,hint,link:schoolDay.actions.find(item=>item.key===key)})).filter(x=>x.link);
  const urgent = n => n.dueDate===today || (schoolNoticeKind(n)==="urgent" && (!n.dueDate || n.dueDate>today));
  const visibleNotices = [...notices].sort((a,b)=>Number(urgent(b))-Number(urgent(a))).slice(0,3);
  const priority = visibleNotices.some(urgent) || due.some(item=>item.priority || item.days <= 0);
  const important = visibleNotices.find(urgent) || due.find(item=>item.priority || item.days <= 0);
  const bulletinRef = React.useRef(null);
  const bulletin = <div className="ln-home-box ln-bulletin" tabIndex={-1} ref={bulletinRef}>
        <AgendaList due={due} now={now}/>
        <section className="ln-home-news">
        {notices.length ? <>
          <div className="ln-home-title"><h2>교직원 공지</h2></div>
          {visibleNotices.map((n,i)=><details key={n.id||i}>
            <summary>{n.title || "공지사항"}<ChevronRight size={16} aria-hidden="true"/></summary>
            <div>{n.text || n.content || n.body || "알림함에서 자세한 내용을 확인하세요."}</div>
          </details>)}
        </> : <div className="ln-home-empty">
          <Inbox size={20} aria-hidden="true"/><h2>교직원 공지</h2><p>등록된 공지가 없습니다.</p>
        </div>}
        </section>
      </div>;
  const shortGrades = route("classGrades") || examZone.find(item=>item.key==="classGrades");
  const detailButton = <button type="button" className="lh-more" data-kdn-bare aria-expanded={tableOpen}
    aria-label={tableOpen ? "상세 시간표 접기" : "상세 시간표 보기"} onClick={()=>toggleTable(x=>!x)}>{tableOpen ? "접기" : "상세"} <ChevronRight size={15}/></button>;
  return <main className="ln-school-home live-hub">
    <div className="lh-top">
      <h2>업무 홈</h2><time dateTime={today}>{now.getMonth()+1}월 {now.getDate()}일 {week[now.getDay()]}요일</time>
      {important && <button type="button" data-kdn-bare className="lh-notice" onClick={()=>{
        bulletinRef.current?.focus({preventScroll:true});
        bulletinRef.current?.scrollIntoView({block:"center"});
      }}><Megaphone size={16}/><span>{important.title || "오늘 일정·공지 확인"}</span><ChevronRight size={14}/></button>}
      {shortGrades && <button type="button" data-kdn-bare className="lh-grades" onClick={shortGrades.onClick}><BarChart3 size={17}/>반별 성적 <ArrowUpRight size={16}/></button>}
    </div>
    <div className="lh-focus">
      <div className="ln-day-column lh-schedule">
        <header className="ln-home-hero">
          <CampusScenes/>
          <span className="lh-context">
            <b>{selectedPeriod ? "선택한 수업" : status}</b>
            {selected ? `${grade}학년 ${selected}반` : "학급 시간표 미등록"}
          </span>
          <h1>{selectedPeriod ? `${daySelection+1}교시 ${course(daySelection+1)}`
            : period ? (state.cur ? "" : "다음 ") + period.no+"교시 "+course(period.no) : clock}</h1>
          <span className="lh-timing"><Clock3 size={16}/>{selectedPeriod ? <>
            {weekday}요일 {selectedPeriod.join(" – ")}
            <button type="button" data-kdn-bare className="lh-now" onClick={()=>setPreview(null)}>현재 시각으로</button>
          </> : period ? <>
            {period.from+" – "+period.to}<span>{state.left+"분 후 "+(state.cur?"종료":"시작")}</span>
          </> : !selected ? "시간표 열기에서 학급을 확인하세요." : state.kind==="weekend" ? "월요일 학급 시간표" : "오늘 수업 종료"}</span>
        </header>
        <section className="ln-home-box ln-home-classes">
          <div className="ln-home-title"><h2>{selected ? (state.kind==="weekend" ? "월요일" : "오늘")+" 시간표" : "학급 시간표"}</h2>
            {selected && detailButton}
            {selected && <select value={selected} onChange={e=>choose(e.target.value)} aria-label="시간표 학급">{groups.map(key=><option key={key} value={key}>{grade}학년 {key}반</option>)}</select>}
            {route("timetable") && <button type="button" className="lh-open" aria-label="시간표 열기" title="시간표 열기" data-kdn-bare onClick={selected ? () => schoolDay.openClass(selected) : route("timetable").onClick}><span>시간표 열기</span> <ArrowUpRight size={16}/></button>}
          </div>
          {selected && <div className="lh-lessons">
            {PERIOD_TIMES.map(([start,end],i)=>{
              const [label,group] = periodLabel(i+1);
              return <button key={start} type="button" data-kdn-bare aria-label={`${i+1}교시 ${course(i+1)} ${start} – ${end}`}
              aria-pressed={activeIndex===i} title={course(i+1)+" · "+start+" – "+end}
              onClick={()=>setPreview(daySelection===i ? null : {key:previewKey,index:i})}>
              <span>{i+1}교시</span><b>{label}</b>
              {group ? <small>이동 {group}</small> : <time>{start}</time>}
            </button>})}
            {detailButton}
          </div>}
          {selected ? tableOpen && <table aria-label={grade+"학년 "+selected+"반 "+weekday+"요일 학급 시간표"}>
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
      <aside ref={schoolDay.setHomeSlot} className="ln-home-dock no-print" aria-label="오늘 할 일과 바로가기"/>
    </div>
    {continued.length>0 && <nav className="lh-resume" aria-label="이어서 하기">
      <h2>이어서 하기</h2><div>{continued.map(({key,Icon,link,hint})=>
        <button key={key} data-action={key} type="button" data-kdn-bare onClick={link.run}>
          <span className="lh-emblem"><Icon size={26} aria-hidden="true" strokeWidth={2}/></span><span><b>{link.label}</b><small>{schoolDay.recentWork?.get(key)||hint}</small></span>
          <ChevronRight size={16} aria-hidden="true"/>
        </button>)}</div></nav>}
    <div className="lh-work" data-priority={priority || undefined}>
      <div className="lh-quick">
        {schoolDay.canSearch && <StudentLinks student={openStudent} onNavigate={onNavigate} onOpenStudentView={onOpenStudentView}/>}
        <HomeLinks schoolDay={schoolDay} shortcuts={shortcuts} exam={exam} examZone={examZone}/>
      </div>
      {bulletin}
    </div>
  </main>;
}
