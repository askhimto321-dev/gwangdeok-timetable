import React, { useEffect, useRef, useState } from "react";
import { CalendarDays, X } from "lucide-react";
import { dateChange, planDates, weekdayDates } from "./addPlanDates.js";
import "./planDates.css";

export default function PlanDates({ year, sem, grade, subject, plans, all, by, off, onApply, onClose }) {
  const ref = useRef(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  const [forAll, setForAll] = useState(true);
  const [start, setStart] = useState("");
  const [perDay, setPerDay] = useState(1);
  const [draft, setDraft] = useState(() => planDates(all.__shared));
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [stale, setStale] = useState(false);
  const selected = forAll ? plans : { [subject]: plans[subject] };
  const size = Math.max(...Object.values(selected).map(p => p.rows.length), forAll ? draft.length : 0);
  const dates = Array.from({ length: size }, (_, i) => draft[i] || "");
  const change = dateChange({ all, plans: selected, dates, forAll, by });
  const fill = () => {
    const generated = weekdayDates(start, perDay, size, off);
    if (!generated.length) { setError("시작일과 수업 가능일을 확인하세요."); return; }
    setError("");
    setDraft([...generated, ...draft.slice(size)]);
  };
  const apply = async () => {
    setSaving(true);
    const result = await onApply(change.apply);
    if (result.ok) { onClose(); return; }
    setSaving(false);
    setStale(!!result.stale);
    setError(result.error || "적용하지 못했습니다. 잠시 후 다시 시도하세요.");
  };
  const close = () => { if (!saving) onClose(); };
  return <dialog ref={ref} className="kap-dates" aria-labelledby="kap-dates-title"
    onCancel={e => { e.preventDefault(); close(); }}>
    <div className="kap-dates-title">
      <b id="kap-dates-title"><CalendarDays size={19}/> 운영일 관리</b>
      <span>{year}학년도 {grade}학년 {sem}학기</span>
      <button type="button" data-kdn-bare aria-label="운영일 관리 닫기" disabled={saving} onClick={close}><X size={18}/></button>
    </div>
    <fieldset disabled={saving || stale}>
      <div className="kap-dates-scope">
        <label><input type="radio" name="kap-date-scope" checked={forAll} onChange={()=>setForAll(true)}/> 전체 과목 ({Object.keys(plans).length})</label>
        <label><input type="radio" name="kap-date-scope" checked={!forAll} onChange={()=>setForAll(false)}/> 이 과목 · {subject}</label>
      </div>
      <p>{forAll ? "새 계획서에도 차시별 공통 날짜가 들어갑니다. 기존 계획서는 비어 있는 운영일만 채웁니다." : "이 과목의 빈 운영일만 채웁니다. 공통 날짜와 다른 과목은 그대로 유지됩니다."}</p>
      <div className="kap-dates-fill">
        <label>시작일<input aria-label="시작일" type="date" value={start} onChange={e=>setStart(e.target.value)}/></label>
        <label>하루 차시 수<select aria-label="하루 차시 수" value={perDay} onChange={e=>setPerDay(+e.target.value)}>
          {Array.from({length:12},(_,i)=><option key={i} value={i+1}>{i+1}차시</option>)}
        </select></label>
        <button type="button" data-kdn-bare disabled={!start} onClick={fill}>평일로 채우기</button>
      </div>
      <p>주말과 등록된 휴업일·방학은 건너뜁니다. 차시별로 직접 수정할 수 있습니다.</p>
      <div className="kap-dates-grid">
        {dates.map((d,i)=><label key={i}>{i+1}차시<input type="date" aria-label={`적용할 ${i+1}차시 운영일`} value={d}
          onChange={e=>{const next=draft.slice();next[i]=e.target.value;setDraft(next);}}/></label>)}
      </div>
    </fieldset>
    <div className="kap-dates-foot">
      <span role="status">{error || change.error || (change.count
        ? `${change.affected}과목 · ${change.count}칸 입력${change.kept ? " · 기존 "+change.kept+"칸 유지" : ""}`
        : change.defaultsChanged ? "공통 날짜만 변경합니다." : dates.some(Boolean) ? "적용할 빈칸이 없습니다." : "시작일이나 차시별 운영일을 입력하세요.")}</span>
      <button type="button" data-kdn-bare onClick={close} disabled={saving}>취소</button>
      <button type="button" data-kdn-bare onClick={apply} disabled={saving || stale || !change.enabled}>{saving ? "저장 중" : change.defaultsChanged && !change.count ? "공통 날짜 저장" : "빈칸에 적용"}</button>
    </div>
  </dialog>;
}
