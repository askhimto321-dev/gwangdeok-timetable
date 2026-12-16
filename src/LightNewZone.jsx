import React, { useEffect, useState } from "react";
import { Bookmark, Pencil, CalendarDays, CalendarCheck, CheckCheck, Check, ChevronRight, ClipboardList, Clock, Users, ShieldCheck } from "lucide-react";
import { ClassWeekCard, fullSubject, schoolDayState } from "./ZoneToday.jsx";
import { PERIOD_TIMES } from "./lessonStamps.js";

const week = "일월화수목금토";
const shortDate = date => `${date.getMonth() + 1}.${date.getDate()} (${week[date.getDay()]})`;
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
function Periods({ now, grid, names }) {
  const state = schoolDayState(now);
  const weekend = state.kind === "weekend";
  const day = weekend ? "월" : week[now.getDay()];
  const current = state.cur?.no;
  const subjects = PERIOD_TIMES.map((_, i) => fullSubject(String(grid?.[day]?.[i] || "").trim().replace(/^[A-Z](?:\(\d+\))?_/, ""), names));
  const status = {
    weekend: "주말 · 월요일 시간표", after: "방과 후", before: `1교시 ${PERIOD_TIMES[0][0]} 시작`,
    break: `쉬는 시간 · ${state.left}분 뒤 ${state.next?.no}교시`,
    lunch: `점심시간 · ${state.left}분 뒤 ${state.next?.no}교시`,
    class: `${current}교시 · ${state.left}분 남음`,
  }[state.kind];
  const clock = `${formatTime(now.getHours())}:${formatTime(now.getMinutes())}`;
  return <section className="lnz-periods" aria-label={weekend ? "월요일 시간표" : "오늘 시간표"}>
    <div className="lnz-clock">
      <time dateTime={now.toISOString()}>{clock}</time>
      <span>{status}</span>
    </div>
    <ol>{PERIOD_TIMES.map(([start, end], i) => {
      const active = current === i + 1;
      const done = !weekend && clock >= end;
      const label = subjects[i];
      return <li key={start} aria-current={active ? "time" : undefined} data-past={done || undefined}
        title={`${i+1}교시 ${label}  ${start} – ${end}`}>
        <span>{done && <Check size={13} aria-label="끝남" />}{i+1}교시</span>
        {grid && <strong>{label || "–"}</strong>}
        <time>{start}</time>
      </li>;
    })}</ol>
  </section>;
}
function WeekStrip({ now }) {
  const monday = (now.getDay() + 6) % 7;
  return <ol className="lnz-week" aria-label="이번 주">
    {Array.from({ length: 7 }, (_, i) => {
      const date = new Date(now);
      date.setDate(date.getDate() - monday + i);
      return <li key={i} aria-current={i === monday ? "date" : undefined} title={shortDate(date)}>
        <span>{week[date.getDay()]}</span><strong>{date.getDate()}</strong>
      </li>;
    })}
  </ol>;
}
function WorkDetail({ item, exam, results, deadlines, onOpenGrade }) {
  const stage = { before: 0, today: 1, after: 2 }[exam?.phase];
  return <div className="lnz-detail">
    {item.steps ? <>
      <div className="lnz-steps">{item.steps.map(([label, go], n) =>
        <button type="button" data-kdn-bare key={label} aria-current={n === stage ? "step" : undefined} onClick={go}>{label}</button>
      )}</div>
      {!!results.length && <div className="lnz-results">{results.map(ws =>
        <button key={ws.id} type="button" data-kdn-bare onClick={() => onOpenGrade?.(3, ws.id, ws.grade)}>{ws.subject || "저장한 과목"} 결과</button>
      )}</div>}
    </> : <>
      <div className="lnz-meter"><span>기간 경과</span><progress aria-label="기간 경과" value={item.pct} max="100" /><span>{item.pct}%</span></div>
      {item.key === "records" && deadlines.map(d => <div key={d.key} className="lnz-subdue"><span>{d.label}</span><b>{shortDate(d.d)}</b></div>)}
    </>}
    <button type="button" data-kdn-bare className="lnz-go" onClick={item.open}>{item.cta} 열기 <ChevronRight size={16}/></button>
  </div>;
}

function WorkIndex({ links, pinOwner, zoneBadge }) {
  const pref = "kd_zone_pins_" + pinOwner;
  const available = zoneDirectory.flatMap(([,keys]) => keys).filter(k => links.has(k));
  const title = key => key === "grades" ? "성적 산출" : links.get(key).title;
  const [saved, setSaved] = useState(() => {
    try {
      const keys = pinOwner && JSON.parse(localStorage.getItem(pref));
      if (Array.isArray(keys)) return keys;
    } catch { /* 이 기기에서만 적용할 수 있는 기본값 */ }
    return ["grades","records","planner"];
  });
  const [draft, setDraft] = useState(null);
  const valid = saved.filter(k => links.has(k));
  const pins = draft || (valid.length ? valid : available.slice(0,3));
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
      <h3><Bookmark size={18} aria-hidden="true"/>자주 쓰는 업무</h3>
      {draft ? <>
        <span role="status">{draft.length} / 3</span>
        <button type="button" data-kdn-bare onClick={()=>setDraft(null)}>취소</button>
        <button type="button" data-kdn-bare className="lnz-save" onClick={save} disabled={!draft.length}>저장</button>
      </> : <button type="button" data-kdn-bare onClick={()=>setDraft(pins)}><Pencil size={14}/>편집</button>}
    </div>
    {draft ? <p className="lnz-hint">아래에서 최대 3개까지 선택하세요. 선택한 순서대로 표시됩니다.</p> :
      <div className="lnz-pinned">{pins.map(key => <button type="button" data-kdn-bare key={key} onClick={links.get(key).open}>
        <strong>{title(key)}</strong>
        <small>{captions[key]}</small>
      </button>)}</div>}
    <div className="lnz-directory">{zoneDirectory.map(([heading,keys]) => {
      const visible = keys.filter(key=>links.has(key));
      return visible.length ? <div className="lnz-group" key={heading}>
        <h3>{heading}</h3>
        <div className="lnz-actions">{visible.map(key => {
          const badge = zoneBadge(key);
          const position = pins.indexOf(key);
          return <button type="button" data-kdn-bare className="lnz-action" key={key} data-kind={key}
            title={captions[key]} aria-pressed={draft ? position>=0 : undefined}
            disabled={!!draft && position<0 && pins.length>=3}
            onClick={draft ? () => toggle(key) : links.get(key).open}>
            {draft && <span aria-hidden="true" className="lnz-order">{position<0 ? "" : position+1}</span>}
            {title(key)}
            {!draft && badge?.kind === "dday" && <span className="lnz-tag" title={badge.title}>{badge.value}</span>}
          </button>;
        })}</div>
      </div> : null;
    })}</div>
  </section>;
}

export default function LightNewZone({ pinOwner, homeLabel, grid, gridLabel, names, cards, work, events, deadlines, todos,
  exam, results, lastMode, zoneBadge, onOpen, onOpenGrade, onOpenMinimum, onPlanner, onRecordTab, onProfile }) {
  const [now, setNow] = useState(() => new Date());
  const [showWeek, setShowWeek] = useState(false);
  const [selected, setSelected] = useState(null);
  const [expanded, setExpanded] = useState(null);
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
  const tasks = [
    ...(onProfile ? [{ key: "subject", title: "담당 과목 고르기", badge: "설정", open: onProfile }] : []),
    ...(work.some(item => item.key === "records") ? [] : deadlines.map(d => ({key: d.key, title: d.label, badge: until(d.left), open: () => onOpen("records")}))),
    ...todos.map(todo => ({ key: todo.occKey || todo.id, title: todo.title, badge: todo.overdue ? "기한 지남" : "오늘", open: onPlanner })),
  ];
  const view = selected || (work.length ? "work" : tasks.length ? "tasks" : events.length ? "events" : "tasks");
  const panes = [["work", "진행 중", work.length], ["tasks", "할 일", tasks.length], ["events", "학사일정", events.length]];
  const recent = links.get(lastMode === "separation" ? "placement" : lastMode);
  return <div className="lnz">
    <div className="lnz-head">
      <h2>선생님 ZONE</h2><span>{homeLabel}</span>
      <div className="lnz-date">{now.getMonth()+1}월 {now.getDate()}일 {week[now.getDay()]}요일</div>
      {hasGrid && <button type="button" data-kdn-bare aria-pressed={showWeek} onClick={() => setShowWeek(!showWeek)}>
        {showWeek ? <ClipboardList size={17}/> : <CalendarDays size={17}/>}{showWeek ? "업무 보드" : "학급 시간표"}
      </button>}
    </div>
    <Periods now={now} grid={hasGrid ? grid : null} names={names}/>
    {hasGrid && showWeek ? <ClassWeekCard now={now} grid={grid} label={gridLabel} names={names}/> :
    <div className="lnz-layout">
      <WorkIndex key={pinOwner} links={links} pinOwner={pinOwner} zoneBadge={zoneBadge}/>
      <section className="lnz-agenda" aria-label="업무와 일정">
        <div className="lnz-calendar">
          <div className="lnz-calhead"><h3>이번 주</h3>{onPlanner && <button type="button" data-kdn-bare onClick={onPlanner}><CalendarCheck size={16}/> 내 일정</button>}</div>
          <WeekStrip now={now}/>
        </div>
        <div className="lnz-tabs">{panes.map(([key,label,count]) =>
          <button key={key} type="button" data-kdn-bare aria-pressed={view === key} onClick={() => setSelected(key)}>{label} <span>{count}</span></button>
        )}</div>
        <div className="lnz-feed" key={view}>
          {view === "work" && work.map(item => {
            const open = (expanded ?? work[0]?.key) === item.key;
            return <div key={item.key} className="lnz-job">
              <button type="button" className="lnz-entry" data-kdn-bare aria-expanded={open} onClick={() => setExpanded(open ? "" : item.key)}>
                <span><b>{item.title}</b><small>{item.range}</small></span>
                <span className="lnz-tag" data-urgent={item.left <= 3}>{item.left === 0 && item.steps ? "오늘" : item.badge}</span>
                <ChevronRight size={16}/>
              </button>
              {open && <WorkDetail item={item} exam={exam} results={results} deadlines={deadlines} onOpenGrade={onOpenGrade}/>}
            </div>;
          })}
          {view === "tasks" && tasks.map(t => <button key={t.key} type="button" data-kdn-bare className="lnz-entry" onClick={t.open}><b>{t.title}</b><span className="lnz-tag">{t.badge}</span><ChevronRight size={16}/></button>)}
          {view === "events" && events.map(e => <div className="lnz-entry" key={e.key+e.label}>
            <span><b>{e.label}</b><small>{shortDate(new Date(e.key+"T00:00:00"))}</small></span><span className="lnz-tag" data-urgent={e.left <= 3}>{until(e.left)}</span>
          </div>)}
          {!panes.find(([key]) => key === view)[2] && <div className="lnz-empty">
            {view === "events" ? "3주 이내 학사일정이 없습니다." : view === "work" ? "진행 중인 업무가 없습니다." : "오늘 남은 할 일이 없습니다."}
            {view === "tasks" && onPlanner && <button data-kdn-bare type="button" className="lnz-go" onClick={onPlanner}>일정 추가</button>}
          </div>}
        </div>
        {recent && <button type="button" data-kdn-bare className="lnz-recent" onClick={recent.open}><Clock size={16}/><span>이어서 하기</span><b>{lastMode === "grades" ? "성적 산출" : recent.title}</b><ChevronRight size={16}/></button>}
      </section>
    </div>}
  </div>;
}
