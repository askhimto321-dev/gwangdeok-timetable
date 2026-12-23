import React, { useMemo, useState } from "react";
import { failByStudent } from "./addFail.js";
import "./addPlanFiles.css";

// 과목마다 붙이는 표시는 눈여겨볼 것만 남긴다.
const NOTE = new Set(["미도달", "위험", "확인 필요", "직접 추가"]);

// 추가학습 계획서 › 미도달 확정 › 학생별: 등록한 학생마다 미도달로 확정할 과목을 고른다.
export default function FailByStudent({ lists, registered, subjects, modes, initialQuery = "", onMark }) {
  const [only, setOnly] = useState(false);
  const [query, setQuery] = useState(initialQuery);
  // 저장이 끝날 때까지 누른 상태를 먼저 보여 준다.
  const [pending, setPending] = useState({});
  const students = useMemo(() => failByStudent([...lists], registered), [lists, registered]);
  const confirmed = students.filter(s => s.count).length;
  const word = query.trim().toLowerCase();
  const shown = students.filter(s => (!only || s.count || s.items.some(i => `${s.sid}|${i.subject}` in pending)) && (!word || `${s.sid} ${s.label}`.toLowerCase().includes(word)));
  const mark = async (student, item, on) => {
    const key = `${student.sid}|${item.subject}`;
    setPending(v => ({ ...v, [key]: on }));
    await onMark(item.subject, { sid: student.sid, name: student.name, auto: !!item.auto }, on);
    setPending(({ [key]: _, ...rest }) => rest);
  };
  return <section className="kap-reco kap-fail kap-fail-st" aria-label="학생별 미도달 확정 과목">
    <div className="kap-reco-bar">
      {modes}
      <select value={only ? "on" : ""} onChange={e => setOnly(e.target.value === "on")} aria-label="볼 학생">
        <option value="">전체 {students.length}명</option>
        <option value="on">확정 {confirmed}명</option>
      </select>
      <input type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder="학생 찾기" aria-label="학번 · 이름 찾기" />
    </div>
    <div className="kap-reco-scroll">
      <table aria-label="학생별 미도달 확정 과목">
        <colgroup><col className="c-who" /><col className="c-num" /><col /></colgroup>
        <thead><tr><th scope="col">학생</th><th scope="col">확정</th><th scope="col">미도달 과목</th></tr></thead>
        <tbody>
          {shown.map(s => {
            const rest = s.outside ? subjects.filter(x => !s.items.some(i => i.subject === x)) : [];
            const count = s.items.filter(i => pending[`${s.sid}|${i.subject}`] ?? i.on).length;
            return <tr key={s.sid}>
              <th scope="row">{s.label}</th>
              <td className="c-num"><b data-none={!count || undefined}>{count}</b></td>
              <td><div className="kap-fail-subs">
                {s.items.map(i => { const key = `${s.sid}|${i.subject}`, on = pending[key] ?? i.on;
                  return <label key={i.subject} data-on={on || undefined}>
                    <input type="checkbox" checked={on} disabled={key in pending} onChange={e => mark(s, i, e.target.checked)} aria-label={`${s.label} ${i.subject} 미도달 확정`} />
                    <span>{i.subject}</span>{NOTE.has(i.status) && <small data-status={i.status}>{i.status}</small>}
                  </label>; })}
                {rest.length > 0 && <select value="" onChange={e => mark(s, { subject: e.target.value }, true)} aria-label={`${s.label} 과목 추가`}>
                  <option value="">과목 추가</option>{rest.map(x => <option key={x} value={x}>{x}</option>)}
                </select>}
              </div></td>
            </tr>; })}
          {!shown.length && <tr><td colSpan={3}>{!students.length ? "등록한 학생이 없습니다. 자료 올리기에서 과목별 이수 현황을 올려 주세요." : word ? "찾는 학생이 없습니다." : "확정한 학생이 없습니다."}</td></tr>}
        </tbody>
      </table>
    </div>
    <p className="kap-fail-note">나이스 판정이 미도달인 과목은 자동으로 확정됩니다. 확정한 학생이 출석부와 총괄표에 들어갑니다.</p>
  </section>;
}
