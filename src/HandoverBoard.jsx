import React from "react";
import { CalendarDays, CheckCircle2, ChevronDown, ChevronLeft, ChevronRight, ClipboardList, Search, Users } from "lucide-react";
import { readStorage } from "./storage.js";
import LoadState from "./LoadState.jsx";
import { SCHOOL_MONTHS, doneNow, groupSteps, normalizeTask, schoolYearOf } from "./handover.js";
import { boardCounts, boardPeople, boardRows, boardUnits, personUnits, stepTiming } from "./handoverBoard.js";

const monthLabel = month => month < 0 ? "전체" : month === 0 ? "미정" : month + "월";
const stateLabel = { todo: "미완료", done: "완료", blank: "미작성", written: "작성됨", error: "조회 실패" };

// 같은 타임라인은 한 번만 조회합니다. 저장 후에는 변경된 업무만 다시 읽습니다.
function useBoardTasks(units, meta) {
  const [tasks, setTasks] = React.useState(null);
  const [attempt, retry] = React.useReducer(n => n + 1, 0);
  const cache = React.useRef(new Map());
  const signature = JSON.stringify(units.map(({ key, members }) =>
    [key, members.map(({ duty }) => meta?.[duty.id]?.updatedAt || "").sort().at(-1)]));
  React.useEffect(() => {
    let alive = true;
    async function load() {
      const keys = JSON.parse(signature);
      const next = new Map(), entries = new Map();
      for (let i = 0; alive && i < keys.length; i += 5) {
        await Promise.all(keys.slice(i, i + 5).map(async ([key, stamp]) => {
          const cached = cache.current.get(key);
          try {
            const task = cached && cached.stamp === stamp ? cached.task :
              normalizeTask(await readStorage(key, null, { throwOnError: true }));
            entries.set(key, { stamp, task });
            next.set(key, task);
          } catch { /* 누락된 키는 읽기 실패로 구분합니다. */ }
        }));
      }
      if (alive) { cache.current = entries; setTasks(next); }
    }
    load();
    return () => { alive = false; };
  }, [signature, attempt]);
  return [tasks, retry];
}

export default function MonthBoard({ listId, listButton, roles, active, meta, myId, onOpen, setFocusTarget }) {
  const all = boardUnits(roles, active);
  const [tasks, retry] = useBoardTasks(all, meta);
  const people = boardPeople(all, myId);
  // 공유 링크는 내 담당 여부에 관계없이 원래 열었던 문서를 유지한다.
  const [scope, setScope] = React.useState(() => active ? "" : people.find(p => p.mine)?.value || "");
  const person = people.some(p => p.value === scope) ? scope : "";
  const units = personUnits(all, person, active);
  const [more, setMore] = React.useState(false);
  const [focusKey, setFocusKey] = React.useState("");
  const activeKey = all.find(u => u.duty.id === active)?.key;
  const focused = !!focusKey && focusKey === activeKey;
  React.useEffect(() => {
    const small = window.matchMedia("(max-width:960px)");
    const reset = () => { if (small.matches) setFocusKey(""); };
    small.addEventListener("change", reset);
    return () => small.removeEventListener("change", reset);
  }, []);
  React.useEffect(() => { if (!activeKey) setFocusKey(""); }, [activeKey]);
  const [month, setMonth] = React.useState(null);
  const [query, setQuery] = React.useState("");
  const [status, setStatus] = React.useState("");
  const list = React.useRef(null);
  const current = new Date().getMonth() + 1;
  const counts = tasks ? boardCounts(units, tasks) : {};
  const selected = month ?? (!person && !active && counts[current] ? current : -1);
  const rows = tasks ? boardRows(units, tasks, selected, query, status) : [];
  const collapse = !query && !status && rows.some(r => r.status !== "blank" && r.status !== "error");
  const blanks = collapse ? rows.filter(r => r.status === "blank" && (more || r.duty.id !== active)) : [];
  const hide = new Set(blanks.map(r => r.key));
  const visible = rows.filter(r => !hide.has(r.key));
  const missing = units.filter(u => tasks && !tasks.has(u.key)).length;
  const first = rows.find(r => r.status !== "error")?.duty.id;
  React.useEffect(() => {
    if (!tasks || month !== null) return;
    setMonth(selected);
    if (first && !active && window.matchMedia("(min-width:961px)").matches) onOpen(first, selected);
  }, [tasks, month, selected, active, first, onOpen]);

  function filter(m, q, state, target = person) {
    if (m >= 0 && (state === "blank" || state === "written")) state = "";
    const next = boardRows(personUnits(all, target, target === person ? active : ""), tasks, m, q, state);
    setScope(target); setMore(false);
    setMonth(m); setQuery(q); setStatus(state);
    list.current?.scrollTo(0, 0);
    if (!next.some(r => r.duty.id === active) || m !== selected) {
      const pick = window.matchMedia("(min-width:961px)").matches && next.find(r => r.status !== "error");
      onOpen(pick ? pick.duty.id : "", m);
    }
  }
  const months = [-1, ...SCHOOL_MONTHS, ...(counts[0] || selected === 0 ? [0] : [])];
  const index = months.indexOf(selected);
  const moveInList = event => {
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
    const buttons = Array.from(list.current.querySelectorAll(".ho-item"));
    if (!buttons.includes(event.target)) return;
    const n = event.key === "Home" ? 0 : event.key === "End" ? buttons.length - 1 :
      buttons.indexOf(event.target) + (event.key === "ArrowDown" ? 1 : -1);
    event.preventDefault();
    buttons[n]?.focus();
  };
  function item({ key, role, duty, members, next, steps, done, status: state }) {
    const owners = [...new Set(members.map(x => x.role.ownerName).filter(Boolean))];
    const when = next?.when || "";
    const timing = stepTiming(next);
    const stamp = selected === -1 && next?.month ? next.month + "월" : "";
    return <button key={key} data-timing={timing || undefined} className="ho-item" type="button" data-kdn-bare
      aria-current={duty.id === active || undefined} onClick={() => onOpen(duty.id, selected)}>
      <span className="ho-date">{stamp && <small>{stamp}</small>}
        {when ? <time>{when}</time> : !stamp && <span aria-label="시기 미정">–</span>}
        {timing && <small className="ho-day-hint">{timing}</small>}
      </span>
      <strong>{duty.text}</strong>
      <span className="ho-info">
        <span>{owners.join(", ") || role.title || "담당 미정"}</span>
        <span className={`ho-state is-${state}`}>
          {state === "done" && <CheckCircle2 size={14}/>}
          {state === "todo" && done ? "진행 중" : stateLabel[state]}
          {steps.length > 0 && ` ${done}/${steps.length}`}
        </span>
      </span>
    </button>;
  }
  return <aside id={listId} className="ho-index" aria-label="업무 목록">
      <header>
        <div className="ho-scope">
          {focused ? <strong>선택한 업무</strong> :
            <label><Users size={17} aria-hidden="true"/>
              <select aria-label="업무 담당자" disabled={!tasks} value={person}
                onChange={e => filter(-1, "", "", e.target.value)}>
                <option value="">전체 담당자 · {all.length}건</option>
                {people.map(p => <option key={p.value} value={p.value}>
                  {p.mine ? "내 담당" : p.name} · {p.keys.size}건
                </option>)}
              </select>
            </label>}
          {(activeKey || focused) && <button type="button" className="ho-only" role="switch" aria-checked={focused} data-kdn-bare
            onClick={() => setFocusKey(focused ? "" : activeKey)}>
            이 업무만<i aria-hidden="true"/>
          </button>}
          {focused && listButton}
        </div>
        {!focused && <>
          <nav className="ho-period" aria-label="월별 업무">
            <label className="ho-period-select">
              <CalendarDays size={18}/>
              <select value={selected} disabled={!tasks} aria-label={schoolYearOf() + "학년도 업무 기간"}
                onChange={e => filter(Number(e.target.value), query, status)}>
                {months.map(m => <option key={m} value={m}>
                  {m === -1 ? "전체 기간" : m === 0 ? "시기 미정" : monthLabel(m)}{m === current ? "(이번 달)" : ""} · {counts[m] ?? 0}건
                </option>)}
              </select>
            </label>
            <button type="button" data-kdn-bare aria-label="이전 기간" title="이전 기간" disabled={!tasks || index <= 0}
              onClick={() => filter(months[index - 1], query, status)}><ChevronLeft size={18}/></button>
            <button type="button" data-kdn-bare aria-label="다음 기간" title="다음 기간" disabled={!tasks || index + 1 >= months.length}
              onClick={() => filter(months[index + 1], query, status)}><ChevronRight size={18}/></button>
            {listButton}
          </nav>
          <div className="ho-label">
            <label className="ho-search"><Search size={16}/><input type="search" value={query} disabled={!tasks}
              placeholder="업무·담당자·단계" aria-label="업무·담당자·단계 검색" onChange={e => filter(selected, e.target.value, status)} /></label>
            <select aria-label="진행 상태" value={status} disabled={!tasks} onChange={e => filter(selected, query, e.target.value)}>
              <option value="">전체 상태</option>
              <option value="todo">미완료</option><option value="done">완료</option>
              {selected < 0 && <><option value="written">작성됨</option><option value="blank">미작성</option></>}
            </select>
          </div>
          {(query || status) && <div className="ho-result">
            <span role="status">검색 결과 {rows.length}건</span>
            <button type="button" data-kdn-bare onClick={() => filter(selected, "", "")}>조건 지우기</button>
          </div>}
          {missing > 0 && <div className="ho-failed" role="alert">업무 {missing}건 조회 실패
            <button type="button" data-kdn-bare onClick={retry}>다시 시도</button></div>}
        </>}
      </header>
      {focused ? <div className="ho-focus-target" ref={setFocusTarget}/> :
      <div className="ho-items" ref={list} onKeyDown={moveInList}>
        {!tasks ? <LoadState title="월별 업무" compact/> : !rows.length ?
          <div className="ho-none">
            {query || status ? "검색 조건에 맞는 업무가 없습니다." : selected < 0 ? "등록된 업무가 없습니다." :
              missing ? "일부 업무를 불러오지 못했습니다." : `${monthLabel(selected)}에 등록된 일정이 없습니다.`}
            {(selected >= 0 || query || status) && <button type="button" data-kdn-bare onClick={() => filter(-1, "", "", "")}>전체 업무 보기</button>}
          </div> : <>
            {visible.map(item)}
            {blanks.length > 0 && <button type="button" className="ho-more" data-kdn-bare
              aria-expanded={more} onClick={() => setMore(v => !v)}>
              미작성 업무 {blanks.length}건<ChevronDown size={16} aria-hidden="true"/>
            </button>}
            {more && blanks.map(item)}
        </>}
      </div>}
    </aside>;
}

// 상단의 보기·부서·검색 조건을 이미 적용한 목록에서 집계합니다.
export function MyMonth({ roles, meta, onOpen }) {
  const units = boardUnits(roles);
  const [tasks, retry] = useBoardTasks(units, meta);
  if (!tasks) return <LoadState title="내 업무" compact/>;
  const rows = boardRows(units, tasks, -1);
  const missed = rows.filter(r => r.status === "error").length;
  const now = new Date().getMonth() + 1;
  const pending = rows.flatMap(({ steps, duty }) => steps.filter(s => !doneNow(s)).map(s => ({ ...s, duty })));
  const groups = groupSteps(pending);
  return <section className="kho-mymonth">
    <header><CalendarDays size={17}/><b>남은 단계</b></header>
    {!!missed && <div role="alert" className="ho-failed">업무 {missed}건 조회 실패
      <button type="button" data-kdn-bare onClick={retry}>다시 시도</button>
    </div>}
    <div className="cols">{[now, now % 12 + 1].map((month, i) => {
      const steps = groups.find(g => g.month === month)?.steps || [];
      return <div key={month} className="col">
        <h4>{i ? "다음 달" : "이번 달"} · {month}월<small>{steps.length}건</small></h4>
        {steps.length ? <ul>{steps.map(s =>
          <li key={s.duty.id + "-" + s.id}>
            <button type="button" data-kdn-bare onClick={() => onOpen(s.duty.id, month)}>
              <b>{s.when && <time>{s.when}</time>}{s.title || "(제목 없음)"}</b><small>{s.duty.text}</small>
            </button>
          </li>)}</ul> : <p className="kho-nil">{missed ? "조회한 업무에 남은 단계가 없습니다." : "남은 단계가 없습니다."}</p>}
      </div>;
    })}</div>
    <header><ClipboardList size={17}/><b>업무별 연간 진행</b></header>
    <div className="mine">{rows.map(({ key, duty, steps, done, status }) =>
      <button key={key} type="button" data-kdn-bare onClick={() => onOpen(duty.id)}>
        <span className="tx">{duty.text}</span>
        {steps.length > 0 && <span className="pg"><i style={{width: (done / steps.length) * 100 + "%"}}/></span>}
        <small>{steps.length ? `${done}/${steps.length} 완료` : stateLabel[status]}</small>
      </button>)}</div>
  </section>;
}
