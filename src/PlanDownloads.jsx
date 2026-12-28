import React, { useEffect, useRef, useState } from "react";
import { Check, ChevronDown, Download, FileDown, FileText, Printer, StickyNote, UserCheck } from "lucide-react";
import { attendancePages } from "./addAttendHwpx.js";
import "./addPlanFiles.css";

const ALL = "*";
// 추가학습 계획서의 '한 번에 내려받기'. 예방지도 출석부 단계의 내려받기 창과 같은 모양(이름 · 버튼)으로 쓴다.
export default function PlanDownloads({ subject, subjects, whole, targetsOf, waitingOf, onConfirm, hoursText, busy, memoCount, onPlan, onAttend, onBlank, onStudents, onMemo }) {
  const [open, setOpen] = useState(false);
  const [pick, setPick] = useState(null);
  const box = useRef(null), button = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const out = e => { if (!box.current?.contains(e.target)) setOpen(false); };
    const key = e => { if (e.key === "Escape") { setOpen(false); button.current?.focus(); } };
    document.addEventListener("mousedown", out); document.addEventListener("keydown", key);
    return () => { document.removeEventListener("mousedown", out); document.removeEventListener("keydown", key); };
  }, [open]);
  useEffect(() => setPick(null), [subject, whole]);
  const panel = () => {
    const all = subjects.length ? subjects : [subject].filter(Boolean);
    // 전체 과목을 보고 있을 때는 전체 과목부터 고른다.
    const chosen = pick ?? (whole && all.length > 1 ? ALL : subject), forAll = chosen === ALL;
    const groups = new Map(all.map(s => [s, targetsOf(s).targets]));
    const list = forAll ? all.filter(s => groups.get(s).length) : [chosen];
    const rosters = list.map(s => groups.get(s) || []);
    const people = new Set(rosters.flat().map(t => t.sid)).size; // 여러 과목에 걸친 학생은 한 번만 센다
    const teachers = new Set(rosters.flatMap(t => attendancePages(t).map(p => p.teacher)).filter(Boolean)).size;
    const count = !people ? "확정한 학생 없음" : `${forAll ? `${list.length}과목 ` : ""}${people}명${teachers ? ` · 교사 ${teachers}명` : ""}`;
    // 고르기만 하고 확정하지 않은 것이 있으면 먼저 확정해야 받을 수 있다.
    const wait = (forAll ? all : [chosen]).filter(Boolean).flatMap(waitingOf), waiters = new Set(wait.map(e => e.sid)).size;
    const get = (name, run, off) => [[true, "인쇄·PDF", Printer], [false, "한글", FileText]].map(([pdf, kind, Icon]) =>
      <button key={kind} type="button" data-kdn-bare className="kpa-btn" aria-label={`${forAll ? "전체 과목" : chosen} ${name} ${kind}`} disabled={busy || off} onClick={() => run(pdf)}><Icon size={15} aria-hidden="true" /> {kind}</button>);
    const row = (name, note, buttons) => <div className="it"><div className="tx"><b>{name}</b>{note && <small>{note}</small>}</div><div className="bt">{buttons}</div></div>;
    return <div className="kpa-dl-menu kap-dl-menu" role="group" aria-label="추가학습 파일 내려받기">
      <div className="it kap-dl-subject"><b>과목</b>
        <select aria-label="내려받을 과목" value={chosen} onChange={e => setPick(e.target.value)}>
          {all.length > 1 && <option value={ALL}>전체 {all.length}과목</option>}
          {all.map(s => <option key={s} value={s}>{s} · 확정 {groups.get(s).length}명</option>)}
        </select>
      </div>
      {waiters > 0 && <div className="it kap-dl-wait" role="status"><div className="tx"><b>확정 전 {waiters}명</b></div>
        <div className="bt"><button type="button" data-kdn-bare className="kap-fail-go" disabled={busy} onClick={() => onConfirm(wait)}><Check size={15} aria-hidden="true" /> 모두 확정</button></div></div>}
      {row("운영 계획", forAll ? `${all.length}과목 합본` : hoursText(chosen), get("운영 계획", pdf => onPlan(forAll ? all : [chosen], forAll, pdf), !chosen))}
      {row("추가학습 출석부", count, people || waiters
        ? get("추가학습 출석부", pdf => onAttend("book", list, forAll, pdf), !!waiters)
        : <button type="button" data-kdn-bare className="kpa-btn" onClick={() => { setOpen(false); onStudents(forAll ? "" : chosen); }}><UserCheck size={15} aria-hidden="true" /> 학생 확정하기</button>)}
      {row("참여시수 총괄표", people ? `${forAll ? `${list.length}과목 ` : ""}${people}명` : "확정한 학생 없음", get("참여시수 총괄표", pdf => onAttend("sum", list, forAll, pdf), !people || !!waiters))}
      {row("빈 양식", "", <>
        <button type="button" data-kdn-bare className="kpa-btn" onClick={() => onBlank("plan")}><FileDown size={15} aria-hidden="true" /> 운영 계획</button>
        <button type="button" data-kdn-bare className="kpa-btn" onClick={() => onBlank("book")}><FileDown size={15} aria-hidden="true" /> 출석부 · 총괄표</button>
      </>)}
      {row("양식 메모", `작성 안내 ${memoCount}개`, <button type="button" data-kdn-bare className="kpa-btn" onClick={() => { setOpen(false); onMemo(); }}><StickyNote size={15} aria-hidden="true" /> 보기</button>)}
    </div>;
  };
  return <div className="kpa-dl kap-dl-box" ref={box}>
    <button ref={button} type="button" data-kdn-bare className="kap-b kap-files-toggle" aria-label="한 번에 내려받기" title="운영 계획 · 출석부 · 총괄표" aria-expanded={open} onClick={() => setOpen(v => !v)}>
      <Download size={15} aria-hidden="true" /><span><span className="wide">한 번에 </span>내려받기</span><ChevronDown size={14} aria-hidden="true" />
    </button>
    {open && panel()}
  </div>;
}
