import React, { useState } from "react";
import { Plus } from "lucide-react";
import { findStudent } from "./addFail.js";
import { ConfirmAll, ConfirmCell } from "./FailConfirmButton.jsx";
import "./addPlanFiles.css";

// 추가학습 계획서 › 미도달 확정 › 과목별: 여기서 확정한 학생이 출석부와 총괄표에 들어간다.
export default function FailConfirm({ subject, list, roster, grade, teachers, modes, saving, onPick, onConfirm, onTeacher, showToast }) {
  const [only, setOnly] = useState(false);
  const [text, setText] = useState("");
  const confirmed = list.filter(s => s.saved).length;
  const shown = only ? list.filter(s => s.saved || s.changed) : list;
  const entry = (s, on = s.on) => ({ subject, sid: s.sid, name: s.name, label: s.label || s.name, auto: !!s.auto, on });
  const add = async e => {
    e.preventDefault();
    const found = findStudent(text, roster, grade);
    if (found.error) { showToast(found.error, "error"); return; }
    const student = list.find(s => s.sid === found.sid) || { ...found, auto: false };
    if (student.saved) { showToast(`${student.name} 학생은 이미 확정되어 있습니다.`, "info"); setText(""); return; }
    if (await onConfirm([entry(student, true)])) setText("");
  };
  const teacherSave = (student, value) => { if (value.trim() !== student.teacher) onTeacher(student.sid, value.trim()); };
  return <section className="kap-reco kap-fail" aria-label={`${subject} 미도달 확정`}>
    <div className="kap-reco-bar">
      {modes}
      <select value={only ? "on" : ""} onChange={e => setOnly(e.target.value === "on")} aria-label="볼 학생">
        <option value="">전체 {list.length}명</option>
        <option value="on">확정 {confirmed}명</option>
      </select>
      <form onSubmit={add}>
        <input list="kap-fail-roster" value={text} onChange={e => setText(e.target.value)} placeholder="학번 또는 이름" aria-label="미도달로 확정할 학생" autoComplete="off" />
        <button type="submit" data-kdn-bare className="kap-b" disabled={saving}><Plus size={15} aria-hidden="true" />학생 추가</button>
      </form>
      <ConfirmAll entries={list.filter(s => s.changed).map(s => entry(s))} saving={saving} onConfirm={onConfirm} />
      <datalist id="kap-fail-roster">{Object.entries(roster).map(([sid, name]) => <option key={sid} value={`${sid} ${name}`} />)}</datalist>
      <datalist id="kap-fail-teachers">{teachers.map(n => <option key={n} value={n} />)}</datalist>
    </div>
    <div className="kap-reco-scroll">
      <table aria-label={`${subject} 미도달 확정 명단`}>
        <colgroup><col className="c-on" /><col /><col className="c-att" /><col /><col /><col className="c-go" /></colgroup>
        <thead><tr><th scope="col">미도달</th><th scope="col">학생</th><th scope="col" className="c-att">출석 / 기준</th><th scope="col">나이스 판정</th><th scope="col">담당 선생님</th><th scope="col">확정</th></tr></thead>
        <tbody>
          {shown.map(s => <tr key={s.sid} data-on={s.on || undefined} data-wait={s.changed || undefined}>
            <td><label className="kap-fail-ck"><input type="checkbox" checked={s.on} disabled={saving} onChange={e => onPick(entry(s, e.target.checked), s.saved)} aria-label={`${s.label} 미도달`} /></label></td>
            <th scope="row">{s.label}</th>
            <td className="c-att">{s.att == null ? "–" : <><b>{s.att}</b> / {s.need}</>}</td>
            <td><span data-status={s.status}>{s.status}</span></td>
            <td><input key={s.teacher} list="kap-fail-teachers" defaultValue={s.teacher} placeholder="미정" aria-label={`${s.label} 담당 선생님`}
              onBlur={e => teacherSave(s, e.target.value)} onKeyDown={e => { if (e.key === "Enter" && !e.nativeEvent.isComposing) e.target.blur(); }} /></td>
            <td><ConfirmCell who={s.label} entries={s.changed ? [entry(s)] : []} saved={s.saved} left={s.on} saving={saving} onConfirm={onConfirm} /></td>
          </tr>)}
          {!shown.length && <tr><td colSpan={6}>{only ? "확정한 학생이 없습니다." : "학번이나 이름으로 미도달 학생을 추가하세요."}</td></tr>}
        </tbody>
      </table>
    </div>
    <p className="kap-fail-note">학생을 고르고 '확정'을 누르면 출석부와 총괄표에 들어갑니다. 나이스 판정이 미도달인 학생은 자동으로 확정됩니다.</p>
  </section>;
}
