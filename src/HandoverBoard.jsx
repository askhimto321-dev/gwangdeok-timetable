import React from "react";
import { CalendarDays, CheckCircle2, ClipboardList, Search } from "lucide-react";
import { readStorage } from "./storage.js";
import LoadState from "./LoadState.jsx";
import { SCHOOL_MONTHS, doneNow, groupSteps, normalizeTask, schoolYearOf } from "./handover.js";
import { boardCounts, boardRows, boardUnits } from "./handoverBoard.js";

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

export default function MonthBoard({ roles, active, meta, onOpen }) {
  const units = boardUnits(roles, active);
  const [tasks, retry] = useBoardTasks(units, meta);
  const [month, setMonth] = React.useState(null);
  const [query, setQuery] = React.useState("");
  const [status, setStatus] = React.useState("");
  const list = React.useRef(null);
  const current = new Date().getMonth() + 1;
  const counts = tasks ? boardCounts(units, tasks) : {};
  const selected = month ?? (!active && counts[current] ? current : -1);
  const rows = tasks ? boardRows(units, tasks, selected, query, status) : [];
  const missing = units.filter(u => tasks && !tasks.has(u.key)).length;
  const first = rows.find(r => r.status !== "error")?.duty.id;
  React.useEffect(() => {
    if (!tasks || month !== null) return;
    setMonth(selected);
    if (first && !active && window.matchMedia("(min-width:961px)").matches) onOpen(first, selected);
  }, [tasks, month, selected, active, first, onOpen]);

  function filter(m, q, state) {
    if (m >= 0 && (state === "blank" || state === "written")) state = "";
    const next = boardRows(units, tasks, m, q, state);
    setMonth(m); setQuery(q); setStatus(state);
    list.current?.scrollTo(0, 0);
    if (!next.some(r => r.duty.id === active) || m !== selected) {
      const pick = window.matchMedia("(min-width:961px)").matches && next.find(r => r.status !== "error");
      onOpen(pick ? pick.duty.id : "", m);
    }
  }
  return <>
    <nav className="ho-months" aria-label="월별 업무">
      <span><CalendarDays size={16}/>{schoolYearOf()}학년도</span>
      {[-1, ...SCHOOL_MONTHS, ...(counts[0] || selected === 0 ? [0] : [])].map(m =>
        <button key={m} type="button" data-kdn-bare disabled={!tasks}
          aria-label={`${monthLabel(m)} 업무 ${counts[m] ?? 0}건`} aria-pressed={selected === m}
          aria-current={m === current ? "date" : undefined} title={m === current ? "이번 달" : undefined}
          onClick={() => { if (selected !== m) filter(m, query, status); }}>
          {monthLabel(m)}<small>{counts[m] || "–"}</small>
        </button>)}
    </nav>
    <aside className="ho-index" aria-label="업무 목록">
      <header>
        <div className="ho-label"><h2>{monthLabel(selected)} 업무</h2>
          <span role="status">{tasks && `${rows.length}건`}</span>
          <select aria-label="진행 상태" value={status} disabled={!tasks} onChange={e => filter(selected, query, e.target.value)}>
            <option value="">전체 상태</option>
            <option value="todo">미완료</option><option value="done">완료</option>
            {selected < 0 && <><option value="written">작성됨</option><option value="blank">미작성</option></>}
          </select>
        </div>
        <label className="ho-search"><Search size={16}/><input type="search" value={query} disabled={!tasks}
          placeholder="업무·담당자·단계 검색" aria-label="업무·담당자·단계 검색" onChange={e => filter(selected, e.target.value, status)} /></label>
        {missing > 0 && <div className="ho-failed" role="alert">업무 {missing}건 조회 실패
          <button type="button" data-kdn-bare onClick={retry}>다시 시도</button></div>}
      </header>
      <div className="ho-items" ref={list}>
        {!tasks ? <LoadState title="월별 업무" compact/> : !rows.length ?
          <div className="ho-none">
            {query || status ? "검색 조건에 맞는 업무가 없습니다." : selected < 0 ? "등록된 업무가 없습니다." :
              missing ? "일부 업무를 불러오지 못했습니다." : `${monthLabel(selected)}에 등록된 일정이 없습니다.`}
            {(selected >= 0 || query || status) && <button type="button" data-kdn-bare onClick={() => filter(-1, "", "")}>전체 업무 보기</button>}
          </div> : rows.map(({ key, role, duty, members, next, steps, done, status: state }) => {
            const owners = [...new Set(members.map(x => x.role.ownerName).filter(Boolean))];
            const when = next && [selected === -1 && next.month ? next.month + "월" : "", next.when].filter(Boolean).join(" ");
            return <button key={key} className="ho-item" type="button" data-kdn-bare
              aria-current={duty.id === active || undefined} onClick={() => onOpen(duty.id, selected)}>
              <strong>{duty.text}</strong>
              <span className="ho-info">
                {when && <time>{when}</time>}
                <span>{owners.join(", ") || role.title || "담당 미정"}</span>
                <span className={`ho-state is-${state}`}>
                  {state === "done" && <CheckCircle2 size={14}/>}
                  {state === "todo" && done ? "진행 중" : stateLabel[state]}
                  {steps.length > 0 && ` ${done}/${steps.length}`}
                </span>
              </span>
            </button>;
          })}
      </div>
    </aside>
  </>;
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
