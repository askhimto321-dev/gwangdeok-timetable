import React, { useEffect, useMemo, useRef, useState } from "react";
import { Plus, Link2, MessageSquare, ArrowLeft, ArrowRight, Calendar, Search, X, Trash2, User, LayoutGrid, ChevronRight } from "lucide-react";
import { saveFeedback, feedbackLabel } from "./saveFeedback.js";
import { readStorage, updateStorage } from "./storage.js";
import { composing, matchesMenu, moveSelection, searchKey } from "./commandPalette.js";

// 새 UI 전용 화면 위 요소 세 가지
// 1) FabHub: 오른쪽 아래 둥근 버튼 하나 → 업무 바로가기 · 학사일정 · 검색 · 건의·버그 · 이전/다음 화면
// 2) CommandPalette: 어디서나 Ctrl+K(⌘K) → 학생 · 메뉴를 한 칸에서 찾아 이동
// 3) AcademicCalendarModal: 학사일정 달력(학교 공용 + 학사일정 메모) · 다가오는 일정

const WEEK = ["일", "월", "화", "수", "목", "금", "토"];
const pad = value => String(value).padStart(2, "0");
const ymd = date => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
const parseDay = value => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value || "")); return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null; };
const mdw = date => `${date.getMonth() + 1}.${date.getDate()}(${WEEK[date.getDay()]})`;

export const fireOverlay = (name, detail) => window.dispatchEvent(new CustomEvent(name, detail ? { detail } : undefined));

export function FabHub({ depth = 0, maxDepth = 0, hasQuickLinks = false, hasSearch = false }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return undefined;
    const onDown = event => { if (!event.target.closest?.(".kdn-fab")) setOpen(false); };
    const onKey = event => { if (event.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("mousedown", onDown); document.removeEventListener("keydown", onKey); };
  }, [open]);
  const run = action => { setOpen(false); action(); };
  const mac = typeof navigator !== "undefined" && /Mac/i.test(navigator.platform || "");
  const items = [
    hasQuickLinks && { key: "links", icon: <Link2 size={17} />, title: "업무 바로가기", sub: "나이스 · 에듀파인 · 내 바로가기", action: () => fireOverlay("kd:quicklinks") },
    { key: "cal", icon: <Calendar size={17} />, title: "학사일정", sub: "달력 · 학사일정 메모", action: () => fireOverlay("kd:calendar") },
    hasSearch && { key: "search", icon: <Search size={17} />, title: "검색", sub: `학생 · 메뉴 · ${mac ? "⌘" : "Ctrl"}+K`, action: () => fireOverlay("kd:search") },
    { key: "fb", icon: <MessageSquare size={17} />, title: "건의 · 버그 보내기", sub: "화면 캡처 붙여넣기 가능", action: () => fireOverlay("kd:feedback") },
  ].filter(Boolean);
  return <div className="kdn-fab no-print">
    {open && <div className="kdn-fab-menu" role="menu">
      {items.map(item => <button key={item.key} type="button" role="menuitem" data-kdn-bare onClick={() => run(item.action)}><i>{item.icon}</i><span><b>{item.title}</b><small>{item.sub}</small></span></button>)}
      <div className="kdn-fab-nav">
        <button type="button" data-kdn-bare disabled={!(depth > 0)} onClick={() => run(() => window.history.back())}><ArrowLeft size={15} /> 이전 화면</button>
        <button type="button" data-kdn-bare disabled={!(depth < maxDepth)} onClick={() => run(() => window.history.forward())}>다음 화면 <ArrowRight size={15} /></button>
      </div>
    </div>}
    <button type="button" data-kdn-bare className={`kdn-fab-btn${open ? " is-open" : ""}`} aria-expanded={open} aria-label="빠른 메뉴" title="빠른 메뉴" onClick={() => setOpen(value => !value)}><Plus size={24} /></button>
  </div>;
}

// students: [{ sid, name, class, number }], menus: [{ key, label, sub, group, run }]
// 시안 1 '어디서나 찾기': 최근 본 학생 먼저 · 분류 탭(전체/학생/메뉴/할 일, Tab으로 바꾸기)
// · 학생 줄에서 바로 '성적 리포트/상담' · "11/5 협의회"처럼 적으면 내 일정에 바로 추가
const PALETTE_TABS = [["all", "전체"], ["student", "학생"], ["menu", "메뉴"], ["todo", "할 일"]];
export function CommandPalette({ students = [], menus = [], recentSids: recentProp = [], onPickStudent, onQuickTodo, parseTodo, onClearRecent }) {
  // '지우기'를 누르면 지금 목록을 숨기고, 새 학생을 열어 목록이 바뀌면 다시 보여 줍니다.
  const recentKey = recentProp.join(",");
  const [clearedKey, setClearedKey] = useState(null);
  const recentSids = clearedKey === recentKey ? [] : recentProp;
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [cursor, setCursor] = useState(0);
  const [tab, setTab] = useState("all");
  const inputRef = useRef(null);
  const listRef = useRef(null);
  useEffect(() => {
    const reset = (value = "", section = "all") => {
      setQuery(value);
      setTab(section);
      setCursor(0);
    };
    const onKey = event => {
      if ((event.ctrlKey || event.metaKey) && String(event.key).toLowerCase() === "k" && !composing(event)) {
        event.preventDefault();
        reset();
        setOpen(value => !value);
      }
    };
    const onOpen = event => {
      reset(String(event?.detail?.query || ""), event?.detail?.tab === "student" ? "student" : "all");
      setOpen(true);
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("kd:search", onOpen);
    return () => { window.removeEventListener("keydown", onKey); window.removeEventListener("kd:search", onOpen); };
  }, []);
  React.useLayoutEffect(() => { if (open) inputRef.current?.focus(); }, [open]);
  const bySid = useMemo(() => new Map(students.map(student => [String(student.sid), student])), [students]);
  const results = useMemo(() => {
    const q = searchKey(query);
    const studentEntry = (student, recent) => ({ type: "student", key: `s-${student.sid}`, title: student.name || "이름 없음", sub: `${student.sid} · ${student.class}반 ${student.number}번${recent ? " · 최근 본 학생" : ""}`, student });
    const recentList = recentSids.map(sid => bySid.get(String(sid))).filter(Boolean);
    const studentHits = !q ? recentList.slice(0, 5).map(student => studentEntry(student, true)) : students.filter(student => {
      const classNo = `${student.class}-${student.number}`;
      return searchKey(student.name).includes(q) || String(student.sid || "").startsWith(q) || classNo === q || `${student.class}반${student.number}번` === q;
    }).sort((a, b) => (recentSids.includes(String(b.sid)) ? 1 : 0) - (recentSids.includes(String(a.sid)) ? 1 : 0)).slice(0, tab === "student" ? 20 : 6).map(student => studentEntry(student, recentSids.includes(String(student.sid))));
    const menuHits = menus.filter(item => item.group !== "할 일" && matchesMenu(item, q))
      .sort((a, b) => (q ? Number(searchKey(b.label).includes(q)) - Number(searchKey(a.label).includes(q)) : 0)) // 이름이 맞는 메뉴를 설명만 맞는 메뉴보다 위로
      .slice(0, q ? 8 : 7).map(item => ({ type: "menu", key: `m-${item.key}`, title: item.label, sub: item.sub, item }));
    const quick = query.trim() && parseTodo ? parseTodo(query) : null;
    const todoHits = [
      ...(quick && onQuickTodo ? [{ type: "todo", key: "quick", title: `내 일정에 추가: ${quick.title}`, sub: `${Number(quick.date.slice(5, 7))}월 ${Number(quick.date.slice(8))}일${quick.time ? ` ${quick.time}` : ""} · Enter로 바로 추가`, quick }] : []),
      ...menus.filter(item => item.group === "할 일" && (!q || searchKey(`${item.label}${item.sub || ""}`).includes(q))).map(item => ({ type: "todo", key: `t-${item.key}`, title: item.label, sub: item.sub, item })),
    ];
    const pick = { student: studentHits, menu: menuHits, todo: todoHits }[tab];
    // 날짜로 시작하면 '할 일'을 맨 위로
    return pick || (quick ? [...todoHits, ...studentHits, ...menuHits] : [...studentHits, ...menuHits, ...todoHits]);
  }, [query, students, menus, recentSids, bySid, tab, parseTodo, onQuickTodo]);
  React.useLayoutEffect(() => {
    setCursor(0);
    if (listRef.current) listRef.current.scrollTop = 0;
  }, [query, tab]);
  if (!open) return null;
  const choose = (entry, view = "grades") => {
    if (!entry) return;
    setOpen(false);
    if (entry.type === "student") onPickStudent?.(entry.student.sid, view);
    else if (entry.quick) onQuickTodo?.(entry.quick);
    else entry.item?.run?.();
  };
  const onKeyDown = event => {
    if (composing(event)) return;
    if (event.key === "Escape") { setOpen(false); return; }
    if (event.key === "Tab") { event.preventDefault(); const index = PALETTE_TABS.findIndex(([key]) => key === tab); setTab(PALETTE_TABS[(index + (event.shiftKey ? PALETTE_TABS.length - 1 : 1)) % PALETTE_TABS.length][0]); return; }
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      setCursor(moveSelection(listRef.current, cursor, event.key === "ArrowDown" ? 1 : -1));
    }
    if (event.key === "Enter") { event.preventDefault(); choose(results[cursor]); }
  };
  const groupName = entry => entry.type === "student" ? (query ? "학생" : "최근 본 학생") : entry.type === "todo" ? "할 일" : query ? "메뉴" : "자주 쓰는 메뉴";
  const mac = typeof navigator !== "undefined" && /Mac/i.test(navigator.platform || "");
  let lastType = "";
  return <div className="kdn-cmdk-overlay no-print" onMouseDown={event => { if (event.target === event.currentTarget) setOpen(false); }}>
    <div className="kdn-cmdk" role="dialog" aria-label="찾기">
      <label className="kdn-cmdk-input"><Search size={19} /><input ref={inputRef} value={query} onChange={event => setQuery(event.target.value)} onKeyDown={onKeyDown} placeholder="학생 이름·학번 · 메뉴 · '11/5 협의회'로 일정 추가" aria-label="학생·메뉴·할 일 찾기" /><kbd>Esc</kbd></label>
      <div className="kdn-cmdk-tabs" role="tablist" aria-label="분류">{PALETTE_TABS.map(([key, label]) => <button key={key} type="button" role="tab" data-kdn-bare aria-selected={tab === key} onClick={() => { setTab(key); inputRef.current?.focus(); }}>{label}</button>)}</div>
      <div className="kdn-cmdk-list" ref={listRef}>
        {!results.length && <p className="kdn-cmdk-empty">{query ? "찾는 결과가 없어요. 이름 대신 학번이나 '2-5'(반-번호)로도 찾을 수 있어요." : "최근 본 학생이 없어요. 이름이나 학번을 적어 보세요."}</p>}
        {results.map((entry, index) => {
          const head = entry.type !== lastType ? groupName(entry) : null;
          lastType = entry.type;
          return <React.Fragment key={entry.key}>
            {head && <small className="kdn-cmdk-group">{head}{head === "최근 본 학생" && onClearRecent && <button type="button" data-kdn-bare className="kdn-cmdk-clear" onClick={() => { onClearRecent(); setClearedKey(recentKey); inputRef.current?.focus(); }}>지우기</button>}</small>}
            <div className={`kdn-cmdk-row${index === cursor ? " is-on" : ""}`} onMouseMove={() => { if (index !== cursor) setCursor(index); }}>
              <button type="button" data-kdn-bare className="main" onClick={() => choose(entry)}>
                <i className={`t-${entry.type}`}>{entry.type === "student" ? String(entry.title).charAt(0) : entry.type === "todo" ? <Plus size={16} /> : <LayoutGrid size={16} />}</i>
                <span><b>{entry.title}</b>{entry.sub && <small>{entry.sub}</small>}</span>
              </button>
              {entry.type === "student" && <span className="quick"><button type="button" data-kdn-bare onClick={() => choose(entry, "grades")}>성적 리포트</button><button type="button" data-kdn-bare onClick={() => choose(entry, "consultation")}>상담</button>
                {tab === "student" && <>
                  {menus.some(m => m.key === "view-susiNaviBeta") && <button type="button" data-kdn-bare onClick={() => choose(entry, "susiNaviBeta")}>NAVI</button>}
                  {menus.some(m => m.key === "timetable") && <button type="button" data-kdn-bare onClick={() => choose(entry, "timetable")}>개인 시간표</button>}
                </>}
              </span>}
              {index === cursor && entry.type !== "student" && <em>{entry.type === "todo" ? "추가 ↵" : "열기 ↵"}</em>}
            </div>
          </React.Fragment>;
        })}
      </div>
      <div className="kdn-cmdk-foot"><span><b>↑↓</b> 고르기</span><span><b>Enter</b> 열기</span><span><b>Tab</b> 분류 바꾸기</span><span className="sp">어느 화면에서나 <b>{mac ? "⌘" : "Ctrl"} + K</b></span></div>
    </div>
  </div>;
}

// 개인 일정 저장 키: 계정마다 따로(학교 일정은 관리자가 관리자 › 학사일정에서 입력 → 모두에게 보임)
export const personalEventsKey = userKey => `kd_personal_events_u_${String(userKey || "guest").replace(/[^0-9A-Za-z가-힣_-]/g, "_").slice(0, 80)}`;

const eventTone = label => /시험|고사|평가/.test(label) ? "exam" : /휴|방학|공휴|개교|한글날|추석|설/.test(label) ? "off" : /수능|모의/.test(label) ? "csat" : "etc";

export function AcademicCalendarModal({ calendar = {}, userKey = "", canEditSchool = false, onOpenSchoolEditor }) {
  const [open, setOpen] = useState(false);
  const [focusDay, setFocusDay] = useState(null);
  const [month, setMonth] = useState(() => { const now = new Date(); return new Date(now.getFullYear(), now.getMonth(), 1); });
  const [mine, setMine] = useState(null);
  const [draft, setDraft] = useState({ date: ymd(new Date()), endDate: "", label: "" });
  const [saving, setSaving] = useState(false);
  const key = personalEventsKey(userKey);
  const [loadError, setLoadError] = useState(false);
  useEffect(() => {
    setMine(null);
    setDraft({ date: ymd(new Date()), endDate: "", label: "" });
  }, [key]);
  useEffect(() => {
    const onOpen = event => {
      const target = event.detail?.focusDate;
      const day = Number.isFinite(target) ? new Date(target) : null;
      setFocusDay(day?.getTime() ?? null);
      if (day) {
        setMonth(new Date(day.getFullYear(),day.getMonth(),1));
        // 날짜를 바로 열어도 입력 중인 개인 일정은 그대로 둔다.
        setDraft(current => current.label || current.endDate ? current : { ...current, date: ymd(day) });
      }
      setOpen(true);
    };
    window.addEventListener("kd:calendar", onOpen);
    return () => window.removeEventListener("kd:calendar", onOpen);
  }, []);
  useEffect(() => {
    if (!open || !userKey) return undefined;
    let alive = true;
    setLoadError(false);
    setMine(null);
    readStorage(key, [], { throwOnError: true }).then(value => {
      if (!alive) return;
      if (Array.isArray(value)) setMine(value);
      else setLoadError(true);
    }).catch(() => alive && setLoadError(true));
    return () => { alive = false; };
  }, [open, key, userKey]);
  useEffect(() => {
    if (!open) return undefined;
    const onKey = event => { if (event.key === "Escape") setOpen(false); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);
  const events = useMemo(() => {
    const school = (calendar?.events || []).filter(event => event?.label && parseDay(event.date)).map(event => ({ ...event, scope: "school", tone: eventTone(event.label) }));
    const personal = (mine || []).filter(event => event?.label && parseDay(event.date)).map(event => ({ ...event, scope: "mine", tone: "mine" }));
    return [...school, ...personal].map(event => { const start = parseDay(event.date); const end = parseDay(event.endDate) || start; return { ...event, start, end: end < start ? start : end }; }).sort((a, b) => a.start - b.start);
  }, [calendar, mine]);
  if (!open) return null;
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const first = new Date(month.getFullYear(), month.getMonth(), 1);
  const gridStart = new Date(first); gridStart.setDate(1 - first.getDay());
  const days = Array.from({ length: 42 }, (_, index) => { const date = new Date(gridStart); date.setDate(gridStart.getDate() + index); return date; });
  const lastRow = days.slice(35).every(date => date.getMonth() !== month.getMonth()) ? 35 : 42;
  const eventsOn = date => events.filter(event => event.start <= date && date <= event.end);
  const upcoming = events.filter(event => event.end >= today).slice(0, 8);
  const persistMine = async change => {
    if (saving || !mine || !userKey) return false;
    setSaving(true);
    try {
      const result = await updateStorage(key, [], current => {
        if (!Array.isArray(current)) throw new Error("기존 메모를 읽지 못해 저장하지 않았어요.");
        return change(current);
      });
      if (!result?.ok) throw new Error(result?.error);
      setMine(result.value);
      return true;
    } catch (error) {
      window.alert(`학사일정 메모를 저장하지 못했어요. 다시 시도해 주세요. ${error?.message || ""}`);
      return false;
    } finally { setSaving(false); }
  };
  const add = async event => {
    event.preventDefault();
    const label = draft.label.trim();
    if (!label || !parseDay(draft.date)) return;
    const item = { id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, date: draft.date, endDate: draft.endDate && draft.endDate > draft.date ? draft.endDate : "", label: label.slice(0, 60) };
    if (await persistMine(current => [...current, item])) {
      setDraft(current => current === draft ? { ...current, label: "", endDate: "" } : current);
    }
  };
  const remove = id => persistMine(current => current.filter(item => item.id !== id));
  return <div className="kdn-cal-overlay no-print" onMouseDown={event => { if (event.target === event.currentTarget) setOpen(false); }}>
    <section className="kdn-cal" role="dialog" aria-label="학사일정">
      <header className="kdn-cal-head">
        <b>학사일정</b>
        <span className="lg"><i className="exam" />시험 <i className="off" />휴일·방학 <i className="csat" />수능·모의 <i className="etc" />행사 <i className="mine" />개인 메모</span>
        <button type="button" data-kdn-bare className="x" aria-label="닫기" onClick={() => setOpen(false)}><X size={18} /></button>
      </header>
      <div className="kdn-cal-body">
        <div className="kdn-cal-month">
          <div className="nav">
            <b>{month.getFullYear()}년 {month.getMonth() + 1}월</b>
            <span><button type="button" data-kdn-bare onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))}>‹ 이전</button><button type="button" data-kdn-bare onClick={() => setMonth(new Date(today.getFullYear(), today.getMonth(), 1))}>오늘</button><button type="button" data-kdn-bare onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))}>다음 ›</button></span>
          </div>
          <div className="grid">
            {WEEK.map((label, index) => <small key={label} className={`wd${index === 0 ? " sun" : index === 6 ? " sat" : ""}`}>{label}</small>)}
            {days.slice(0, lastRow).map(date => {
              const list = eventsOn(date);
              const out = date.getMonth() !== month.getMonth();
              return <div key={ymd(date)} role="button" tabIndex={0} aria-label={mdw(date)+" · "+(list.map(e=>e.label).join(", ")||"일정 없음")+" · 학사일정 메모 날짜로 선택"}
                onKeyDown={event=>{ if(event.key==="Enter" || event.key===" "){event.preventDefault();event.currentTarget.click();} }}
                data-focused-date={date.getTime() === focusDay || undefined} className={`d${out ? " out" : ""}${date.getTime() === today.getTime() ? " today" : ""}`} onClick={() => { setFocusDay(date.getTime()); setDraft(current => ({ ...current, date: ymd(date) })); }} title="눌러서 학사일정 메모 날짜로">
                <span className={`n${date.getDay() === 0 ? " sun" : date.getDay() === 6 ? " sat" : ""}`}>{date.getDate()}</span>
                {list.slice(0, 2).map(event => { const multi = event.end > event.start; const nth = Math.round((date - event.start) / 86400000) + 1; const short = String(event.label).split(/\s+/).slice(-1)[0]; return <em key={`${event.scope}-${event.id || event.label}-${event.date}`} className={event.tone} title={event.label}>{multi ? `${short} ${nth}일` : event.label}</em>; })}
                {list.length > 2 && <small className="more">+{list.length - 2}</small>}
              </div>;
            })}
          </div>
        </div>
        <aside className="kdn-cal-side">
          <h4>다가오는 일정</h4>
          {!upcoming.length ? <p className="empty">예정된 일정이 없어요.</p> : <ul className="up">{upcoming.map(event => {
            const days = Math.round((event.start - today) / 86400000);
            const ongoing = event.start <= today && today <= event.end;
            return <li key={`${event.scope}-${event.id || event.label}-${event.date}`} className={event.tone}>
              <span><b>{event.label}</b><small>{mdw(event.start)}{event.end > event.start ? ` ~ ${mdw(event.end)}` : ""}{event.scope === "mine" ? " · 개인 메모" : ""}</small></span>
              <em className={ongoing ? "now" : days <= 7 ? "soon" : ""}>{ongoing ? "진행 중" : days === 0 ? "D-DAY" : `D-${days}`}</em>
              {event.scope === "mine" && <button type="button" data-kdn-bare aria-label={`${event.label} 지우기`} disabled={saving} onClick={() => remove(event.id)}><Trash2 size={14} /></button>}
            </li>;
          })}</ul>}
          {userKey ? <form className="add" onSubmit={add}>
            <h4>학사일정 메모 추가 <small>나만 보여요</small></h4>
            <p className="note">이 달력에만 표시됩니다. 알림과 캘린더 파일은 ‘내 일정’에서 이용하세요.</p>
            {loadError && <p role="alert">메모를 불러오지 못했어요. 달력을 다시 열어 주세요.</p>}
            <div className="row"><input type="date" value={draft.date} onChange={event => setDraft(current => ({ ...current, date: event.target.value }))} aria-label="날짜" /><span>~</span><input type="date" value={draft.endDate} min={draft.date} onChange={event => setDraft(current => ({ ...current, endDate: event.target.value }))} aria-label="끝나는 날(선택)" /></div>
            <div className="row"><input value={draft.label} onChange={event => setDraft(current => ({ ...current, label: event.target.value }))} placeholder="예: 3반 상담 주간" maxLength={60} aria-label="일정 이름" /><button type="submit" disabled={saving || !mine || !draft.label.trim()}>{saving ? "저장 중" : "추가"}</button></div>
          </form> : <p className="empty">로그인하면 학사일정 메모를 적을 수 있어요.</p>}
          <p className="note">학교 일정은 관리자가 학사일정에 일괄 입력하면 모든 사람에게 보여요.{canEditSchool && onOpenSchoolEditor && <> <button type="button" data-kdn-bare className="link" onClick={() => { setOpen(false); onOpenSchoolEditor(); }}>학교 일정 관리 ›</button></>}</p>
        </aside>
      </div>
    </section>
  </div>;
}

// 상단 높이를 바꾸지 않는다. 완료 여부는 각 업무의 저장 표시에서 확인한다.
export function SaveStatus() {
  const [entries, setEntries] = useState(() => new Map());
  useEffect(() => {
    const onSave = ({detail}) => setEntries(current => saveFeedback(current, detail));
    window.addEventListener("kd:save", onSave);
    return () => window.removeEventListener("kd:save", onSave);
  }, []);
  const label = feedbackLabel(entries);
  const failed = label.startsWith("저장 실패");
  return <span className="kd-save-indicator" role="status" aria-live="polite" aria-atomic="true"
    data-failed={failed} title={failed ? "저장하지 못한 항목이 있습니다. 해당 화면에서 다시 확인하세요." : undefined}>{label}</span>;
}

// 시안 5 휴대폰 하단 탭: 화면 폭이 좁을 때만 아래쪽에 자주 쓰는 4개를 둡니다(엄지가 닿는 곳).
// items: [{ key, label, icon, active, onClick }]
export function MobileTabBar({ items = [] }) {
  if (!items.length) return null;
  return <nav className="kdn-tabbar no-print" aria-label="주요 메뉴">
    {items.map(item => <button key={item.key} type="button" data-kdn-bare aria-current={item.active ? "page" : undefined} className={item.active ? "is-on" : ""} onClick={item.onClick}>{item.icon}<span>{item.label}</span><i aria-hidden="true" /></button>)}
  </nav>;
}

// 모바일 '더보기' 창: 아래 탭에 없는 메뉴를 묶음별로 보여 주는 아래에서 올라오는 창.
// sections: [{ title, grid?: true, items: [{ key, label, run, badge? }] }], footer: [{ key, label, run, danger? }]
export function MobileMoreSheet({ open, onClose, profile = null, sections = [], footer = [] }) {
  const sheet = useRef(null);
  useEffect(() => {
    if (!open) return;
    const origin = document.activeElement;
    const dialog = sheet.current;
    const buttons = () => Array.from(dialog.querySelectorAll("button:not(:disabled)")).filter(b => b.getClientRects().length);
    buttons()[0]?.focus({ preventScroll: true });
    const contain = event => {
      if (event.key !== "Tab") return;
      const items = buttons();
      const first = items[0], last = items.at(-1);
      if (!dialog.contains(document.activeElement) || document.activeElement === (event.shiftKey ? first : last)) {
        event.preventDefault();
        (event.shiftKey ? last : first)?.focus();
      }
    };
    document.addEventListener("keydown", contain);
    return () => {
      document.removeEventListener("keydown", contain);
      if (origin?.isConnected && (document.activeElement === document.body || dialog.contains(document.activeElement))) {
        origin.focus({ preventScroll: true });
      }
    };
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const onKey = event => { if (event.key === "Escape") onClose?.(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);
  if (!open) return null;
  const pick = item => { onClose?.(); item.run?.(); };
  return <div className="kdn-more-overlay no-print" onMouseDown={event => { if (event.target === event.currentTarget) onClose?.(); }}>
    <section ref={sheet} className="kdn-more" role="dialog" aria-modal="true" aria-label="더보기">
      <span className="grab" aria-hidden="true" />
      <div className="kdn-more-head"><b>더보기</b><button type="button" data-kdn-bare aria-label="닫기" onClick={onClose}><X size={16} /></button></div>
      {profile && <div className="kdn-more-profile"><span aria-hidden="true">{String(profile.name || "?").charAt(0)}</span><div><b>{profile.name}</b>{profile.role && <small>{profile.role}</small>}</div></div>}
      {sections.filter(section => section.items?.length).map(section => <div key={section.title} className="kdn-more-sec">
        <small>{section.title}</small>
        <div className={section.grid ? "grid" : "list"}>{section.items.map(item => <button key={item.key} type="button" data-kdn-bare onClick={() => pick(item)}>
          <span>{item.label}</span>{item.badge ? <em>{item.badge}</em> : !section.grid && <ChevronRight size={16} aria-hidden="true" />}
        </button>)}</div>
      </div>)}
      {footer.length > 0 && <div className="kdn-more-foot">{footer.map(item => <button key={item.key} type="button" data-kdn-bare className={item.danger ? "is-danger" : ""} onClick={() => pick(item)}>{item.label}</button>)}</div>}
    </section>
  </div>;
}

// 시안 3 화면 머리 '경로': 지금 어디에 있는지 한 줄로(홈 › 선생님 ZONE › 내 일정). 앞쪽 칸은 눌러서 그 화면으로 갑니다.
// items: [{ key, label, onClick? }] — 마지막 칸이 지금 화면입니다.
export function PageTrail({ items = [], right = null }) {
  if (items.length < 2) return null;
  return <nav className="kdn-trail no-print" aria-label="현재 위치">
    <ol>{items.map((item, index) => {
      const last = index === items.length - 1;
      return <li key={item.key || index}>
        {last || !item.onClick ? <span aria-current={last ? "page" : undefined}>{item.label}</span> : <button type="button" data-kdn-bare onClick={item.onClick}>{item.label}</button>}
        {!last && <ChevronRight size={14} aria-hidden="true" />}
      </li>;
    })}</ol>
    {right}
  </nav>;
}
