import React, { useState } from "react";
import { Plus } from "lucide-react";
import { findStudent } from "./addFail.js";
import "./addPlanFiles.css";

// 추가학습 계획서 › 미도달 확정: 여기서 확정한 학생이 출석부와 총괄표에 들어간다.
export default function FailConfirm({ subject, list, roster, grade, teachers, modes, onMark, onTeacher, showToast }) {
  const [only, setOnly] = useState(false);
  const [text, setText] = useState("");
  // 저장이 끝날 때까지 누른 상태를 먼저 보여 준다.
  const [pending, setPending] = useState({});
  const confirmed = list.filter(s => s.on).length;
  const shown = only ? list.filter(s => s.on || pending[s.sid]) : list;
  const mark = async (student, on) => {
    setPending(v => ({ ...v, [student.sid]: on }));
    const ok = await onMark(student, on);
    setPending(({ [student.sid]: _, ...rest }) => rest);
    return ok;
  };
  const add = async e => {
    e.preventDefault();
    const found = findStudent(text, roster, grade);
    if (found.error) { showToast(found.error, "error"); return; }
    const student = list.find(s => s.sid === found.sid) || { ...found, auto: false };
    if (student.on) { showToast(`${student.name} 학생은 이미 확정되어 있습니다.`, "info"); setText(""); return; }
    if (await mark(student, true)) { setText(""); showToast(`${student.name} 학생을 미도달로 확정했습니다.`, "success"); }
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
        <button type="submit" data-kdn-bare className="kap-b"><Plus size={15} aria-hidden="true" />학생 추가</button>
      </form>
      <datalist id="kap-fail-roster">{Object.entries(roster).map(([sid, name]) => <option key={sid} value={`${sid} ${name}`} />)}</datalist>
      <datalist id="kap-fail-teachers">{teachers.map(n => <option key={n} value={n} />)}</datalist>
    </div>
    <div className="kap-reco-scroll">
      <table aria-label={`${subject} 미도달 확정 명단`}>
        <colgroup><col className="c-on" /><col /><col className="c-att" /><col /><col /></colgroup>
        <thead><tr><th scope="col">확정</th><th scope="col">학생</th><th scope="col" className="c-att">출석 / 기준</th><th scope="col">나이스 판정</th><th scope="col">담당 선생님</th></tr></thead>
        <tbody>
          {shown.map(s => { const on = pending[s.sid] ?? s.on; return <tr key={s.sid} data-on={on || undefined}>
            <td><label className="kap-fail-ck"><input type="checkbox" checked={on} disabled={s.sid in pending} onChange={e => mark(s, e.target.checked)} aria-label={`${s.label} 미도달 확정`} /></label></td>
            <th scope="row">{s.label}</th>
            <td className="c-att">{s.att == null ? "–" : <><b>{s.att}</b> / {s.need}</>}</td>
            <td><span data-status={s.status}>{s.status}</span></td>
            <td><input key={s.teacher} list="kap-fail-teachers" defaultValue={s.teacher} placeholder="미정" aria-label={`${s.label} 담당 선생님`}
              onBlur={e => teacherSave(s, e.target.value)} onKeyDown={e => { if (e.key === "Enter" && !e.nativeEvent.isComposing) e.target.blur(); }} /></td>
          </tr>; })}
          {!shown.length && <tr><td colSpan={5}>{only ? "확정한 학생이 없습니다." : "학번이나 이름으로 미도달 학생을 추가하세요."}</td></tr>}
        </tbody>
      </table>
    </div>
    <p className="kap-fail-note">나이스 판정이 미도달인 학생은 자동으로 확정됩니다. 확정한 학생이 출석부와 총괄표에 들어갑니다.</p>
  </section>;
}
