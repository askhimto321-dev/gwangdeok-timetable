import React from "react";
import { Check, ChevronDown, RotateCcw, X } from "lucide-react";
import { ROSTER_GROUPS } from "./placementRosterFilters.js";
import "./placementRosterFilters.css";

export default function PlacementRosterFilters({ view, classes, query, onTo, onToggle, onReset, selectClass, hasConditions }) {
  const [open, setOpen] = React.useState("");
  const panel = React.useId();
  const toggles = React.useRef(null);
  const { base, to, list, picked, counts, choices, wide } = view;
  const active = !!(picked.length || to);
  const one = query && base.length === 1 ? base[0][1] : null;
  const close = () => {
    toggles.current?.querySelector('[aria-expanded="true"]')?.focus();
    setOpen("");
  };
  return <section className="kpl-criteria" aria-label="반별 명단 필터" onKeyDown={e => {
    if (open && e.key === "Escape" && e.target.tagName !== "SELECT") { e.stopPropagation(); close(); }
  }}>
    <div className="kpl-filter-bar">
      <label className="kpl-destination" data-active={!!to || undefined}>
        갈 수 있는 반
        <select aria-label="갈 수 있는 반" value={to} onChange={e => onTo(Number(e.target.value))}>
          <option value={0}>전체</option>
          {classes.map(c => <option key={c} value={c} disabled={!counts.get(c) && c !== to}>
            {c}반 · {counts.get(c)}명
          </option>)}
        </select>
      </label>
      <div className="kpl-filter-groups" ref={toggles}>
        {ROSTER_GROUPS.map(([group, label]) => {
          const n = picked.filter(f => f.group === group).length;
          return <button key={group} type="button" data-kdn-bare aria-expanded={open === group}
            aria-controls={open === group ? panel : undefined} data-active={!!n || undefined}
            onClick={() => setOpen(open === group ? "" : group)}>
            {label}{n ? <b>{n}</b> : null}<ChevronDown size={14} aria-hidden="true"/>
          </button>;
        })}
      </div>
      {active && <button type="button" className="kpl-reset" data-kdn-bare
        onClick={() => { onReset(); setOpen(""); }}><RotateCcw size={14} aria-hidden="true"/>필터 초기화</button>}
    </div>
    {open && <div className="kpl-filter-choices" id={panel} role="group" aria-label="학생 필터">
      {choices(open).map(f => <button type="button" data-kdn-bare key={f.key} aria-pressed={f.active}
        disabled={!f.n && !f.active} onClick={() => onToggle(f.key)}>
        {f.active && <Check size={14} aria-hidden="true"/>}{open === "old" ? f.label.replace(/^구반 /, "") : f.label}
        <b>{f.n}</b>
      </button>)}
      <button className="kpl-filter-close" data-kdn-bare type="button" aria-label="필터 접기" onClick={close}><X size={16}/></button>
    </div>}
    {picked.length > 0 && <div className="kpl-picked" aria-label="선택한 조건">
      {picked.map(f => <button key={f.key} type="button" data-kdn-bare aria-label={f.label + " 해제"}
        onClick={() => onToggle(f.key)}>{f.label}<X size={13} aria-hidden="true"/></button>)}
      {picked.length > 1 && <small>같은 항목은 하나 이상, 다른 항목은 모두 일치</small>}
      {wide && list.length > 1 && <details>
        <summary>반별 인원</summary>
        <div className="kpl-dist">{classes.map(c => {
          const n = list.filter(([, x]) => Number(x.cls) === c).length;
          return <button key={c} data-kdn-bare type="button" disabled={!n} title={c+"반 명단으로"}
            onClick={() => selectClass(c)}>{c}반 <b>{n}</b></button>;
        })}</div>
      </details>}
    </div>}
    {one && <div className="kpl-possible" role="status">
      <b>현재 {one.cls}반</b>
      {!one.can && !hasConditions
        ? <span>배정 조건 미등록 · {view.possible.length ? "현재 반 외 모두 선택 가능" : "다른 반 없음"}</span>
        : <span>이동 가능　{view.possible.map(c => c + "반").join(" · ") || "없음"}</span>}
    </div>}
  </section>;
}
