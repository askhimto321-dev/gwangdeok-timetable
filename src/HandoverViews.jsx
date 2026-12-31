import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { CalendarPlus, Check, ChevronRight, ClipboardCheck, Paperclip, Pencil, Plus, Search, TriangleAlert } from "lucide-react";
import { doneNow, doneBefore, toggleDonePatch, stepDate, SCHOOL_MONTHS, splitDrafts } from "./handover.js";
import { findSteps, stepPeriods, stepsForPerson, stepTiming } from "./handoverBoard.js";
import "./handoverViews.css";

// 기존 목록(A)과 실행표(C)의 저장된 보기 값은 유지한다.
const modes = [["A","월별"], ["D","인계서"], ["B","담당자별"], ["C","실행표"]];
const prefKey = "kd_handover_view";
export function loadMode() {
  try {
    const saved = localStorage.getItem(prefKey);
    if (saved !== "D" && modes.some(([k]) => k === saved)) return saved;
  } catch { /* 기기 설정을 쓸 수 없어도 업무 열기 */ }
  return "A";
}
export function ViewSwitch({ mode, onChoose }) {
  return <div className="kh-switch">
    <select aria-label="업무 보기 방식" value={mode} onChange={event=>{
      const key = event.target.value;
      // 한 장 인계서에서 월을 누르면 직전의 진행 단계 보기로 돌아간다.
      try { if (key !== "D") localStorage.setItem(prefKey, key); } catch { /* 저장하지 않고 전환 */ }
      onChoose(key);
    }}>
      {!mode && <option value="" disabled>진행 단계 보기</option>}
      {modes.map(([key,label])=><option key={key} value={key}>{label}</option>)}
    </select>
  </div>;
}
const headline = s => s.title || "(제목 없음)";
const countFiles = s => s.links.length + s.files.length;
const dateLabel = s => [s.month ? s.month + "월" : "시기 미정", s.when].filter(Boolean).join(" ");
const labelFor = n => n < 0 ? "전체 기간" : n ? n + "월" : "시기 미정";
function Progress({ steps }) {
  const done = steps.filter(s => doneNow(s)).length;
  return <span className="kh-count"><b>{done}</b> / {steps.length} 완료</span>;
}
// slot: 목록에서는 자료가 없는 줄도 같은 폭을 비워 두어 담당 이름표가 한 줄로 맞는다
function FilesCount({step, slot}) {
  if (!countFiles(step)) return slot ? <span className="kh-clips" aria-hidden="true"/> : null;
  return <span className="kh-clips" aria-label={"자료 "+countFiles(step)+"개"}>
    <Paperclip size={14}/>{countFiles(step)}</span>;
}
function DateStamp({step}) {
  const timing = stepTiming(step);
  return <span className="kh-date" data-when={timing || undefined}>{dateLabel(step)}
    {timing && <small>{timing === "지남" ? "예정일 지남" : timing}</small>}</span>;
}
function StepName({ step }) {
  return <span className="kh-name">{headline(step)}
    {doneBefore(step) && <small>{step.doneYear}학년도 완료</small>}</span>;
}

function StepFiles({ step, Chips, showToast, compact }) {
  const [all, setAll] = useState(false);
  const n = countFiles(step);
  const canFold = compact && n > 4;
  return <div className="kh-assets" data-short={canFold && !all || undefined}>
    <h4><Paperclip size={15}/>관련 자료 <em>{n}</em></h4>
    <Chips links={step.links} files={step.files} showToast={showToast}/>
    {canFold && <button type="button" data-kdn-bare className="kh-text" aria-expanded={all} onClick={()=>setAll(!all)}>
      {all ? "자료 접기" : "나머지 " + (n-4) + "개 보기"}
    </button>}
  </div>;
}

function StepFilters({ filters, setFilters, owners, who, month, onFilter, steps, onAdd, canEdit, mode, onExpand, expanded }) {
  const byOwner = stepsForPerson(steps, who);
  const periods = [-1, ...SCHOOL_MONTHS, 0].filter(m => m === -1 || m === month || byOwner.some(s => s.month === m));
  const period = steps.filter(s => month < 0 || s.month === month);
  return <div className="kh-filters">
    {periods.length<=7 && <div className="kh-months" role="group" aria-label="시기 바로 선택">
      {periods.map(m=><button key={m} data-kdn-bare type="button" aria-pressed={month===m} data-unset={m===0||undefined}
        onClick={()=>onFilter(who,m)}>{m===-1 ? "전체" : labelFor(m)}<small>{m < 0 ? byOwner.length : byOwner.filter(s => s.month === m).length}</small></button>)}
    </div>}
    <select value={month} aria-label="단계 시기" onChange={e=>onFilter(who, +e.target.value)}>
      {periods.map(m => <option value={m} key={m}>{labelFor(m)} · {m < 0 ? byOwner.length : byOwner.filter(s => s.month === m).length}</option>)}
    </select>
    {owners.length > 1 && <select aria-label="단계 담당자" value={who} onChange={e => onFilter(e.target.value, month)}>
      {owners.map(p=><option key={p.id} value={p.id}>{p.label} · {stepsForPerson(period,p.id).length}</option>)}
    </select>}
    <label className="kh-search"><Search size={16}/><input type="search" aria-label="단계 검색" placeholder="할 일·자료 검색"
      value={filters.query} onChange={e=>setFilters({...filters, query:e.target.value})}/></label>
    <button type="button" data-kdn-bare className="kh-only" role="switch" aria-checked={filters.pending}
      onClick={()=>setFilters({...filters,pending:!filters.pending})}>미완료만<i/></button>
    {mode==="C" && <button type="button" data-kdn-bare className="kh-text" onClick={onExpand}>{expanded?"모두 접기":"모두 펼치기"}</button>}
    {canEdit && mode==="C" && <button type="button" data-kdn-bare className="kh-act" onClick={onAdd}><Plus size={16}/>단계 추가</button>}
  </div>;
}

export default function HandoverViews({ task, visibleSteps, mode, who, month, owners, onFilter, filters, setFilters,
  people, solo, duty, canEdit, editStep, onAddToPlanner, whoLabel, showToast, Detail, Chips, renderForm,
  current, select, editId, setEditId, onAdd }) {
  const [expanded,setExpanded] = useState(null);
  const [openAll,setOpenAll] = useState(false);
  const root = useRef(null);
  const scoped = findSteps(visibleSteps,{...filters,whoLabel});
  // 편집 도중 검색어·담당·시기가 바뀌어도 입력하던 단계를 유지한다.
  const editing = canEdit && editId ? task.steps.find(s => s.id === editId) : null;
  const rows = editing && !scoped.some(s=>s.id===editId) ? [...scoped,editing] : scoped;
  const active = editing || rows.find(s=>s.id===current) || rows.find(s=>!doneNow(s)) || rows[0];
  const byPerson = mode === "B";
  const ownerName = s => whoLabel(s.who) || (s.who ? "담당 확인 필요" : solo || "담당 미정");
  const periods = byPerson ? [...rows.reduce((groups,step)=>{
    const key=step.who||"";
    if (!groups.has(key)) groups.set(key,{key,label:ownerName(step),steps:[]});
    groups.get(key).steps.push(step);
    return groups;
  },new Map()).values()].sort((a,b)=>Number(!a.key)-Number(!b.key)||a.label.localeCompare(b.label,"ko",{numeric:true})) : stepPeriods(rows);
  const criteria = task.steps.some(s=>s.result?.trim());
  const resetOpen = () => { setExpanded(null); setOpenAll(false); };
  useEffect(resetOpen, [mode, who, month]);
  useLayoutEffect(() => {
    if (!active) return;
    if (mode !== "C") {
      const row = root.current.querySelector(".kh-qrow[data-current]");
      if (row) {
        const scroller = row.closest(".kh-scroll");
        const a = row.getBoundingClientRect(), b = scroller.getBoundingClientRect();
        if (a.top < b.top || a.bottom > b.bottom) scroller.scrollTop += a.top - b.top - 35;
      }
      return;
    }
    if (editId || current) {
      root.current.querySelector(".kh-record[data-current]")?.scrollIntoView({block:"nearest"});
    }
  }, [mode, active?.id, editId]);
  const person = s => <span className="kh-person" data-tone={people.find(p=>p.id===s.who)?.tone ?? s.who} data-none={(!s.who && !solo) || undefined}>
    {whoLabel(s.who) || (s.who ? "담당 확인 필요" : solo || "담당 미정")}</span>;
  function pick(step) {
    select(step.id); setEditId("");
    if (mode !== "C") {
      const detail = root.current.querySelector(".kh-aside");
      if (detail) {
        detail.scrollTop = 0;
        if (detail.getBoundingClientRect().top >= root.current.querySelector(".kh-queue")?.getBoundingClientRect().bottom) {
          detail.scrollIntoView({block:"start"});
        }
      }
    }
  }
  function start(step) {
    select(step.id); setEditId(step.id);
    if (mode==="C") setExpanded(new Set([step.id]));
  }
  const check = step => <button type="button" data-kdn-bare disabled={!canEdit} className="kh-check"
    aria-label={headline(step)+" 올해 완료"} aria-pressed={doneNow(step)}
    title={doneNow(step) ? "올해 완료" : "미완료"} onClick={()=>editStep(step.id,toggleDonePatch(step))}>
    {doneNow(step) && <Check size={15}/>}</button>;
  const actions = step => {
    const planner = onAddToPlanner && step.month > 0;
    return (planner || canEdit) && <div className="kh-detail-actions">
      {planner && <button type="button" data-kdn-bare className="kh-line" title={stepDate(step)}
        onClick={()=>onAddToPlanner({date:stepDate(step),title:duty.text+" · "+(step.title||"할 일"),memo:splitDrafts(step.detail).body})}>
        <CalendarPlus size={16} aria-hidden="true"/>내 일정에 넣기</button>}
      {canEdit && <button type="button" data-kdn-bare data-kh-edit={step.id} className="kh-line" aria-label={headline(step)+" 단계 편집"} onClick={()=>start(step)}>
        <Pencil size={15} aria-hidden="true"/>단계 편집</button>}
    </div>;
  };
  const detail = step => {
    if (step.id === editing?.id) return renderForm(step);
    const count = countFiles(step);
    return <div className="kh-detail">
      {mode!=="C" && <header>
        <div className="kh-meta">
          <DateStamp step={step}/>{person(step)}{actions(step)}
        </div>
        <div className="kh-detail-top">
          <h3>{headline(step)}</h3>
        </div>
      </header>}
      <div className="kh-copy">
        <div className="kh-body">
          {step.detail && <><h4>할 일</h4><Detail text={step.detail}/></>}
          {step.caution && <div className="kh-warn"><strong><TriangleAlert size={16}/>유의사항</strong><p>{step.caution}</p></div>}
          {step.result && <div className="kh-result"><strong><ClipboardCheck size={16}/>완료 기준</strong><p>{step.result}</p></div>}
          {!step.detail && !step.result && !step.caution && !count &&
            <p className="kh-muted">아직 작성된 세부 내용이 없습니다.</p>}
        </div>
        {!!count && <StepFiles key={step.id} {...{step,Chips,showToast}} compact={mode === "C" && !filters.query.trim()}/>}
      </div>
      {mode==="C" && actions(step)}
    </div>;
  };
  const anyFiles = rows.some(s => countFiles(s) > 0);
  const list = () => <div className="kh-split">
    <div className="kh-queue">
      <div className="kh-qhead"><h3>진행 단계<em>{rows.length}</em></h3>
        {canEdit && <button type="button" data-kdn-bare className="kh-act" onClick={onAdd}><Plus size={16} aria-hidden="true"/>단계 추가</button>}</div>
      <div className="kh-scroll">{periods.map(p=><section key={p.key}>
        <div className="kh-week"><b>{p.label}</b><Progress steps={p.steps}/></div>
        {p.steps.map(s=><div className="kh-qrow" key={s.id} data-current={s.id===active.id||undefined} data-done={doneNow(s)||undefined}>
          {check(s)}<button type="button" data-kdn-bare data-kh-step={s.id} onClick={()=>pick(s)} aria-current={s.id===active.id}>
            <StepName step={s}/>{byPerson ? <span className="kh-person">{dateLabel(s)}</span> : person(s)}<FilesCount step={s} slot={anyFiles}/></button></div>)}
      </section>)}</div>
    </div>
    <div className="kh-aside">{detail(active)}</div>
  </div>;
  const opened = expanded ?? new Set(active && (active.detail || active.caution || active.result || countFiles(active)) ? [active.id] : []);
  const ledger = () => <div className="kh-ledger" data-criteria={criteria||undefined} aria-label="월별 진행 단계">
    <div className="kh-columns"><span>시기</span><span>완료</span><span>할 일</span>{criteria && <span className="kh-criterion">완료 기준</span>}<span>담당자</span><span>자료</span></div>
    {periods.flatMap(p=>p.steps.map((s,index)=>{
      const open = s.id === editing?.id || (openAll ? !opened.has(s.id) : opened.has(s.id));
      const toggle = () => {
        const next = new Set(opened);
        if (next.has(s.id)) next.delete(s.id); else next.add(s.id);
        select(s.id);setExpanded(next);setEditId("");
      };
      return <div className="kh-record" key={s.id} data-current={s.id===active.id||undefined} data-open={open||undefined} data-done={doneNow(s)||undefined} data-new={index===0||undefined}>
        <div className="kh-stamp">{index===0 && <><b>{p.label}</b><Progress steps={p.steps}/></>}</div>
        <div className="kh-cell">
          <span className="kh-td">{check(s)}</span>
          <button type="button" className="kh-subject" data-kdn-bare data-kh-step={s.id} aria-expanded={open} onClick={toggle}>
            <ChevronRight size={16}/><StepName step={s}/>{stepTiming(s) && <small className="kh-due">{stepTiming(s)}</small>}</button>
          {criteria && <div className="kh-criterion" title={s.result}>{s.result}</div>}
          <span className="kh-td">{person(s)}</span>
          <span className="kh-td"><FilesCount step={s}/></span>
        </div>
        {open && <div className="kh-insert">{detail(s)}</div>}
      </div>;
    }))}
  </div>;
  return <div ref={root} className="kh-views" data-mode={mode}>
    <StepFilters {...{filters,setFilters,owners,who,month,onFilter,steps:task.steps,onAdd,canEdit,mode}}
      expanded={openAll} onExpand={()=>{ setEditId("");setOpenAll(!openAll);setExpanded(new Set()); }}/>
    {!active ? <div className="kh-nil">조건에 맞는 단계가 없습니다.
      <button type="button" data-kdn-bare className="kh-act" onClick={()=>{setFilters({query:"",pending:false});onFilter("",-1);}}>전체 단계 보기</button></div>
      : mode!=="C" ? list() : ledger()}
  </div>;
}
