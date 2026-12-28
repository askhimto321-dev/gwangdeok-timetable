import ToolMark from "./ToolMark.jsx";
import React, { useEffect, useState } from "react";
import { Pencil, CalendarDays, CheckCheck, ChevronRight, ChevronLeft, ClipboardList, ArrowUpRight, Users, ShieldCheck, X, History } from "lucide-react";
import { ClassWeekCard, fullSubject, schoolDayState } from "./ZoneToday.jsx";
import { dateKey, shiftKey } from "./teacherPlanner.js";
import { makeAgenda, atMidnight, compactDate, startOfWeek } from "./zoneAgenda.js";
import { PERIOD_TIMES } from "./lessonStamps.js";
import { fireOverlay } from "./AppOverlays.jsx";

const week = "일월화수목금토";
const until = left => left === 0 ? "오늘" : `D-${left}`;
const formatTime = value => String(value).padStart(2, "0");
export const zoneDirectory = [
  ["수업·평가", ["grades", "minimum", "stamps", "mock"]],
  ["학생·학년", ["records", "volunteer", "placement", "contacts"]],
  ["내 업무", ["planner", "notice", "club", "handover"]],
];
const captions = {
  grades: "지필·수행 반영비율과 결과",
  stamps: "차시별 도장과 포트폴리오",
  mock: "등급 분포와 반별 평균",
  notice: "자료 공유와 제출 확인",
  records: "담임 기록과 과목별 세특",
  minimum: "출결·예방지도·추가학습",
  contacts: "반별 연락처 조회",
  placement: "학생 배정과 이동 검토",
  handover: "담당 업무와 월별 자료",
  planner: "개인 일정과 할 일",
  volunteer: "확인서와 나이스 대조",
  club: "학생별 동아리와 지도교사",
};
function SchoolDay({ now, grid, gridLabel, names, openWeek, focus }) {
  const [showPeriods, setShowPeriods] = useState(false);
  const state=schoolDayState(now);
  const day=state.kind==="weekend" ? "월" : week[now.getDay()];
  const lesson = state.cur || state.next;
  const scene = state.kind === "after" || state.kind === "weekend" ? "after" : now.getHours() >= 12 ? "noon" : "morning";
  const photo = {morning:"kd-film-music",noon:"kd-film-pool",after:"kd-dec-gym"}[scene];
  // 아래 시간표의 교시 경계에 맞춰 쉬는 시간에는 직전 교시 끝에서 멈춘다.
  const elapsed = state.cur ? state.cur.no - state.left / state.total
    : state.next ? state.next.no - 1 : state.kind === "after" ? PERIOD_TIMES.length : 0;
  const subjects = PERIOD_TIMES.map((_,i)=>fullSubject(String(grid?.[day]?.[i]||"").replace(/^[A-Z](?:\(\d+\))?_/, ""), names));
  const clock=formatTime(now.getHours())+":"+formatTime(now.getMinutes());
  const status=state.cur ? "수업 중" : {after:"방과 후",before:"수업 전",lunch:"점심시간",break:"쉬는 시간",weekend:"주말"}[state.kind];
  return <section className="lnz-day" aria-label="오늘 교시">
    <div className="lnz-photo" data-scene={scene}>
      <img alt="" src={`/images/${photo}.webp`} decoding="async" />
      {elapsed > 0 && <i className="lnz-day-line" aria-hidden="true" style={{"--elapsed": elapsed / PERIOD_TIMES.length}}/>}
      <span>{now.getMonth()+1}월 {now.getDate()}일 {week[now.getDay()]}요일</span>
      <div><time dateTime={now.toISOString()}>{clock}</time><span>{status}</span></div>
      {state.kind==="weekend" && grid && <strong>월요일 학급 시간표</strong>}
      {lesson && <strong>{state.cur ? "현재" : "다음"} {lesson.no}교시　{subjects[lesson.no-1]} <small>{lesson.from} – {lesson.to}</small></strong>}
      {openWeek && <button type="button" data-kdn-bare onClick={openWeek}><CalendarDays size={16}/>학급 시간표</button>}
    </div>
    {focus && <div className="lnz-focus">
      <button type="button" data-kdn-bare className="lnz-next" onClick={focus.open}>
        <span>{focus.label}</span><b>{focus.title}</b><ArrowUpRight size={16} aria-hidden="true"/>
      </button>
      <button type="button" data-kdn-bare aria-expanded={showPeriods} onClick={()=>setShowPeriods(!showPeriods)}>
        {state.kind==="weekend" ? "월요일" : "오늘"} 교시 <ChevronRight size={15} aria-hidden="true"/>
      </button>
    </div>}
    {(!focus || showPeriods) && <ol className="lnz-period-strip" aria-label={(gridLabel||"")+" "+day+"요일 교시"}>
      {PERIOD_TIMES.map(([start,end],i)=><li key={start} aria-current={state.cur?.no===i+1?"time":undefined} data-next={state.next?.no===i+1 && !state.cur || undefined}
        title={start+" – "+end+" "+subjects[i]}>
        <span>{i+1}교시</span>
        <b>{grid ? subjects[i] || "—" : start}</b>
        <time>{grid ? start : end}</time>
      </li>)}
    </ol>}
  </section>;
}

function WorkDetail({item,exam,results,onOpenGrade,date,now}) {
  const stage = { before:0,today:1,after:2 }[exam?.phase];
  const [chosen,choose] = useState("");
  const current = results.find(r=>String(r.id)===chosen) || results[0];
  const beforeExam = item.key==="grades" && exam?.phase==="before";
  const minutes = Math.max(0, Math.floor((atMidnight(beforeExam ? date : shiftKey(date,1)) - now) / 60000));
  return <div className="lnz-detail">
    <div>{item.range} · <strong role="timer">{beforeExam ? "시험일까지" : "마감까지"} {Math.floor(minutes/1440)}일 {Math.floor(minutes/60)%24}시간 {minutes%60}분</strong></div>
    {item.steps ? <>
      {current && <label className="lnz-results">저장한 과목
        <select aria-label="저장한 과목 선택" value={current.id} onChange={e=>choose(e.target.value)}>
          {results.map(ws=><option key={ws.id} value={ws.id}>{ws.subject||"저장한 과목"}</option>)}
        </select>
      </label>}
      <div className="lnz-steps">{item.steps.map(([label,go],n)=>{
        const step = [2,1,3][n];
        const open = current && onOpenGrade ? ()=>onOpenGrade(step,current.id,current.grade) : go;
        return <button type="button" data-kdn-bare key={label} aria-current={n===stage ? "step":undefined} onClick={open}>{label}</button>;
      })}</div>
    </> : <button className="lnz-visit" type="button" data-kdn-bare onClick={item.open}>{item.cta} 열기 <ArrowUpRight size={16}/></button>}
  </div>;
}

function Agenda({now, calendar, personal, work, deadlines, onProfile, onPlanner, onOpen, exam, results, onOpenGrade}) {
  const [offset,move]=useState(0);
  const [filter,choose]=useState("all");
  const [date,pick]=useState("");
  const [past,showPast]=useState(false);
  const [expanded,expand]=useState("");
  const today=dateKey(now);
  const monday=shiftKey(startOfWeek(today),offset*7);
  const {all,week:days}=makeAgenda({today,monday,calendar,personal,work,deadlines,profile:onProfile});
  const selected=days.find(d=>d.date===date);
  const range=offset===0 ? all : days.flatMap(d=>d.entries);
  const filtered=selected?.entries || range;
  const tabs=[["all","전체"],["tasks","할 일"],["work","진행 중"],["events","학사일정"]];
  const matching=filtered.filter(row=>filter==="all" || filter===row.kind);
  const delayed=selected || offset!==0 ? [] : matching.filter(row=>row.diff<0);
  const pastOnly=delayed.length>0 && past;
  const shown=pastOnly ? delayed : delayed.length ? matching.filter(row=>row.diff>=0) : matching;
  const reset=(n=0)=>{move(n);pick("");showPast(false);choose("all");expand("");};
  const heading=atMidnight(offset===0 ? today : days[3].date);
  const group=(type)=>({work:"업무",events:"학사",tasks:"할 일"}[type]);
  return <section className="lnz-agenda" aria-label="업무와 일정">
    <div className="lnz-calendar">
      <div className="lnz-calhead">
        <h3>{heading.getFullYear()}년 {heading.getMonth()+1}월</h3>
        <button type="button" aria-label="지난주" data-kdn-bare onClick={()=>reset(offset-1)}><ChevronLeft size={18}/></button>
        <button type="button" aria-label="다음 주" data-kdn-bare onClick={()=>reset(offset+1)}><ChevronRight size={18}/></button>
        {(date || offset!==0) && <button type="button" data-kdn-bare onClick={()=>reset()}>오늘로</button>}
        {onPlanner && <button type="button" className="lnz-planner-link" data-kdn-bare onClick={onPlanner}>내 일정<ArrowUpRight size={16}/></button>}
      </div>
      <ol className="lnz-week" aria-label="주간 일정">{days.map(({date:key,entries})=>{
        const day=atMidnight(key);
        return <li key={key}>
          <button type="button" data-kdn-bare aria-current={key===today?"date":undefined} aria-pressed={key===selected?.date}
            aria-label={compactDate(key)+" 일정 "+entries.length+"건"} title={compactDate(key)+" · "+entries.length+"건"}
            onClick={()=>{pick(date===key?"":key);showPast(false);choose("all");expand("");}}>
            <span>{week[day.getDay()]}</span><b>{day.getDate()}</b>
            <span className="lnz-dots">{[...new Set(entries.map(row=>row.kind))].map(kind=><i key={kind} data-kind={kind}/>)}</span>
          </button>
        </li>;
      })}</ol>
    </div>
    <div className="lnz-tabs">{tabs.map(([key,name])=><button key={key} type="button" data-kdn-bare aria-pressed={filter===key}
      onClick={()=>{choose(key);showPast(false);expand("");}}>{name}<span>{key==="all" ? filtered.length : filtered.filter(r=>r.kind===key).length}</span></button>)}</div>
    <div className="lnz-list-head">
      <strong>{selected ? compactDate(date) : offset ? compactDate(monday)+" – "+compactDate(days[6].date) : pastOnly ? "기한이 지난 할 일" : "오늘과 다가오는 일정"} <span>{shown.length}건</span></strong>
      {selected ? <button type="button" data-kdn-bare onClick={()=>{pick("");expand("");}}>날짜 해제 <X size={14}/></button> : !!delayed.length && <button type="button" className="lnz-overdue" data-kdn-bare aria-pressed={pastOnly} onClick={()=>{showPast(!pastOnly);expand("");}}>
        {pastOnly ? "목록으로" : "기한 지남 "+delayed.length+"건"} <ChevronRight size={14}/></button>}
    </div>
    <div key={filter+monday+date+pastOnly} className="lnz-feed" role="region" aria-label="일정 목록" tabIndex={0}>
      {shown.map((row,i)=>{
        const day=atMidnight(row.date);
        const stamp=(day.getMonth()+1)+"."+day.getDate();
        const same=shown[i-1]?.date===row.date;
        const isJob=row.kind==="work";
        const dateLabel=row.diff===0?"오늘":row.diff===1?"내일":stamp;
        const open=expanded===row.key;
        const handler=()=>{
          if (isJob) return expand(open?"":row.key);
          if (row.kind==="events") return fireOverlay("kd:calendar", { focusDate:day.getTime() });
          if (row.profile) return row.profile();
          if (row.record) return onOpen("records");
          onPlanner?.();
        };
        return <div className={"lnz-line"+(same?" is-same":"")+(isJob?" lnz-job":"")} key={row.key} data-kind={row.kind} data-today={row.diff===0 || undefined}>
          <div className="lnz-stamp">{!same && <><b>{dateLabel}</b><small>{row.diff===0 || row.diff===1 ? compactDate(row.date) : week[day.getDay()]+"요일"}</small></>}</div>
          <button type="button" data-kdn-bare onClick={handler} aria-expanded={isJob?open:undefined} className="lnz-entry">
            <span><small><i data-kind={row.kind}/>{group(row.kind)}</small><b>{row.time && <time>{row.time} </time>}{row.title}</b></span>
            {isJob && <em>{row.item.badge==="D-0"?"오늘":row.item.badge}</em>}
            {row.diff<0 && row.kind==="tasks" && <em>기한 지남</em>}
            <ChevronRight size={16} aria-hidden="true"/>
          </button>
          {isJob && open && <WorkDetail item={row.item} exam={exam} results={results} onOpenGrade={onOpenGrade} date={row.date} now={now}/>}
        </div>;
      })}
      {!shown.length && <div className="lnz-empty">
        {selected ? "이 날짜에 등록된 항목이 없습니다." : delayed.length ? "오늘 이후의 일정이 없습니다." : filter==="work"?"진행 중인 업무가 없습니다.":filter==="tasks"?"남은 할 일이 없습니다.":"등록된 일정이 없습니다."}
        {onPlanner && <button type="button" data-kdn-bare onClick={onPlanner}>내 일정 열기 <ArrowUpRight size={15}/></button>}
      </div>}
    </div>
  </section>;
}


function WorkIndex({ recent, links, pinOwner, zoneBadge, work, deadlines, events }) {
  const pref = "kd_zone_pins_" + pinOwner;
  const available = zoneDirectory.flatMap(([,keys]) => keys).filter(k => links.has(k));
  const title = key => key === "grades" ? "성적 산출" : links.get(key)?.title;
  const [saved, setSaved] = useState(() => {
    try {
      const keys = pinOwner && JSON.parse(localStorage.getItem(pref));
      if (Array.isArray(keys)) return [...new Set(keys)].slice(0,6);
    } catch { /* 이 기기에서만 적용할 수 있는 기본값 */ }
    return ["grades","records","volunteer","placement","handover","planner"];
  });
  const [draft, setDraft] = useState(null);
  const [directory, setDirectory] = useState(false);
  const valid = saved.filter(k => links.has(k));
  // 기록 마감과 학사일정에 없는 기한은 임의로 만들지 않는다.
  const tags = { records: /생기부|학교생활기록부|세특/, volunteer: /봉사/, placement: /반편성|반 배정/, handover: /인수인계/, grades: /성적/, club: /동아리/ };
  const due = key => {
    const entry = work.find(w => w.key === key);
    const listed = events.find(e => tags[key]?.test(e.label) && /마감|제출|기한|까지/.test(e.label));
    const record = key === "records" && deadlines.find(d=>d.key === "submitEnd");
    const left = entry?.left ?? (record ? record.left : listed?.left);
    if (Number.isFinite(left) && left >= 0) return <span className="lnz-due" aria-label={left ? "기한까지 " + left + "일" : "오늘 마감"}
      title={entry?.range || record?.label || listed?.label}>{entry?.badge && entry.badge!=="D-0" ? entry.badge : until(left)}</span>;
    return null;
  };
  const pins = draft ? draft.filter(k=>links.has(k)) : (valid.length ? valid : available.slice(0,6));
  const save = () => {
    if (!draft?.length) return;
    setSaved(draft);
    if (pinOwner) {
      try { localStorage.setItem(pref, JSON.stringify(draft)); } catch { /* 화면에서는 선택 유지 */ }
    }
    setDraft(null);
  };
  const toggle = key => setDraft(list => list.includes(key) ? list.filter(k=>k!==key) : [...list,key]);
  return <section className="lnz-index" aria-label="업무 바로가기" onKeyDown={e => { if (e.key === "Escape" && draft) setDraft(null); }}>
    <div className="lnz-pin-head">
      {draft ? <>
        <span role="status">바로가기 {draft.length} / 6</span>
        <button type="button" data-kdn-bare onClick={()=>setDraft(null)}>취소</button>
        <button type="button" data-kdn-bare className="lnz-save" onClick={save} disabled={!draft.length}>저장</button>
      </> : <>
        <button type="button" data-kdn-bare aria-pressed={!directory} onClick={()=>setDirectory(false)}>바로가기</button>
        <button type="button" data-kdn-bare aria-pressed={directory} onClick={()=>setDirectory(true)}>전체 업무</button>
        <button type="button" data-kdn-bare onClick={()=>{setDirectory(false);setDraft(pins)}}><Pencil size={15}/>업무 편집</button>
      </>}
    </div>
    {draft && <p className="lnz-hint">최대 6개까지 선택할 수 있습니다. 선택한 순서대로 표시됩니다.</p>}
    {!draft && !directory && <div className="lnz-pinned">{pins.map(key => <button type="button" data-kdn-bare key={key}
      data-kind={key} className="lnz-shortcut" onClick={links.get(key).open}>
      <span className="lnz-tile-icon" aria-hidden="true">{links.get(key).icon}</span>
      <span><strong>{title(key)}</strong><small>{captions[key]}</small></span>
      {due(key)}<ChevronRight size={17} aria-hidden="true"/>
    </button>)}</div>}
    {(draft || directory) && <div className="lnz-directory">{zoneDirectory.map(([heading,keys]) => {
      const visible = keys.filter(key=>links.has(key));
      return visible.length ? <div className="lnz-group" key={heading}>
        <h3>{heading}</h3>
        <div className="lnz-actions">{visible.map(key => {
          const badge = zoneBadge(key);
          const position = pins.indexOf(key);
          return <button type="button" data-kdn-bare className="lnz-action" key={key} data-kind={key}
            title={captions[key]} aria-pressed={draft ? position>=0 : undefined}
            disabled={!!draft && position<0 && pins.length>=6}
            onClick={draft ? () => toggle(key) : links.get(key).open}>
            {draft && <span aria-hidden="true" className="lnz-order">{position<0 ? "" : position+1}</span>}
            {title(key)}
            {!draft && badge?.kind === "dday" && <span className="lnz-tag" title={badge.title}>{badge.value}</span>}
          </button>;
        })}</div>
      </div> : null;
    })}</div>}
    {recent && !draft && <button className="lnz-recent" type="button" data-kdn-bare onClick={recent.open}>
      <History size={17}/>이어서 하기<b>{title(recent.key)}</b><ArrowUpRight size={16}/>
    </button>}
  </section>;
}

export default function LightNewZone({ pinOwner, homeLabel, grid, gridLabel, names, cards, work, events, deadlines, calendar, personal,
  exam, results, lastMode, zoneBadge, onOpen, onOpenGrade, onOpenMinimum, onPlanner, onRecordTab, onProfile }) {
  const [now, setNow] = useState(() => new Date());
  const [showWeek, setShowWeek] = useState(false);
  const [showDates, setShowDates] = useState(false);
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 30000);
    return () => window.clearInterval(id);
  }, []);
  const hasGrid = grid && [..."월화수목금"].some(day => grid[day]?.some(Boolean));
  const links = new Map(cards.map(card => [card.key, { ...card, open: () => onOpen(card.key) }]));
  if (onOpenMinimum) links.set("minimum", { title: "최소성취수준", icon: <ShieldCheck size={20}/>, open: onOpenMinimum });
  if (onPlanner) links.set("planner", { title: "내 일정", icon: <CalendarDays size={20}/>, open: onPlanner });
  if (onRecordTab) {
    links.set("volunteer", { title: "봉사활동 대조", icon: <CheckCheck size={20}/>, open: () => onRecordTab("volunteer") });
    links.set("club", { title: "동아리", icon: <Users size={20}/>, open: () => onRecordTab("club") });
  }
  // 첫 줄에서 실제로 처리할 수 있는 일정만 골라 시간표보다 앞에 놓는다.
  const today = dateKey(now);
  const {all} = makeAgenda({today, monday:startOfWeek(today), calendar, personal, work, deadlines, profile:onProfile});
  const actionable = all.filter(row => row.kind === "work" ? row.item.open :
    row.kind === "tasks" && (row.record ? links.has("records") : row.profile || onPlanner));
  const row = actionable.find(r=>r.diff===0) || actionable.filter(r=>r.diff<0).at(-1) || actionable[0];
  const focus = row && {
    title: (row.time ? row.time+" " : "") + row.title,
    label: row.diff<0 ? "기한 지남" : row.diff===0 ? "오늘 할 일" : "D-"+row.diff,
    open: row.item?.open || row.profile || (row.record ? links.get("records").open : onPlanner),
  };
  const lastKey = lastMode==="separation" ? "placement" : lastMode;
  const recent = links.has(lastKey) ? { ...links.get(lastKey), key:lastKey } : null;
  return <div className="lnz">
    <div className="lnz-head">
      <h2><ToolMark tool="board"/>{showWeek ? "학급 시간표" : <><span>업무 보드</span>{showDates && <b>주간 일정</b>}</>}</h2>
      <span>{homeLabel}</span>
      {!showWeek && <button className="lnz-switch" type="button" data-kdn-bare aria-pressed={showDates}
        onClick={()=>setShowDates(value=>!value)}>
        {showDates ? <><ClipboardList size={16}/>바로가기</> : <><CalendarDays size={16}/>주간 일정</>}
      </button>}
      {hasGrid && showWeek && <button type="button" data-kdn-bare onClick={()=>setShowWeek(false)}><ClipboardList size={17}/>업무 보드</button>}
    </div>
    {hasGrid && showWeek ? <ClassWeekCard now={now} grid={grid} label={gridLabel} names={names}/> :
    <div className="lnz-layout" data-dates={showDates}>
      <div className="lnz-left">
        <SchoolDay focus={focus} now={now} grid={hasGrid ? grid : null} gridLabel={gridLabel} names={names} openWeek={hasGrid ? ()=>setShowWeek(true) : null}/>
        <WorkIndex key={pinOwner} recent={recent} links={links} pinOwner={pinOwner} zoneBadge={zoneBadge} work={work} deadlines={deadlines} events={events}/>
      </div>
      <Agenda key={pinOwner} now={now} calendar={calendar} personal={personal} work={work} deadlines={deadlines} onProfile={onProfile}
        onPlanner={onPlanner} onOpen={onOpen} exam={exam} results={results} onOpenGrade={onOpenGrade}/>
    </div>}
  </div>;
}
