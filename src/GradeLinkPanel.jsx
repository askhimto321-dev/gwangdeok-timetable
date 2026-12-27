import React, { useMemo, useState } from "react";
import { buildTermRanks } from "./classTermRanks.js";
import "./gradeLinkPanel.css";

function position(n, count) {
  return Number.isFinite(n) ? <>{n}위 <small>/ {count}명</small></> : "—";
}

export default function GradeLinkPanel({ sid, rows, metric, label, exam, onConsult, onReport, onRecord, compact = false }) {
  const [expanded, expand] = useState(false);
  const [chosen, choose] = useState("");
  const student = rows?.find(row => row.sid === String(sid));
  const records = useMemo(() => {
    if (!student) return [];
    const year = buildTermRanks(rows, metric);
    const room = buildTermRanks(rows, metric, {byClass:true});
    const classmates = rows.filter(row => Number(row.classNumber) === Number(student.classNumber));
    return [...year.terms, "누적"].map(key => {
      const total = key === "누적";
      const values = total ? year.cumulative : year.ranks.get(key);
      const local = total ? room.cumulative : room.ranks.get(key);
      return {
        key, grade: total ? student[metric]?.primary : year.values.get(key)?.get(student.sid),
        rank: values.get(student.sid), count: values.size, classRank: local?.get(student.sid),
        classCount: classmates.filter(s => local?.has(s.sid)).length
      };
    });
  },[rows, student, metric]);
  const total = records.at(-1);
  const showRank = Number.isFinite(total?.rank);
  const terms = records.filter(r => r !== total);
  const term = terms.find(r => r.key === chosen) || terms.filter(r => r.rank).at(-1) || terms[0];
  const origin = String(exam?.sid) === String(sid) ? exam : null;
  const show = expanded && !compact && !!term;
  if (!showRank && !origin && !onConsult && !onReport && !onRecord) return null;
  return <section className="kd-linked-grades no-print" aria-label="학생별 성적과 업무 연결">
    <div className="klg-heading">
      {showRank && <div className="klg-current"><strong>{label} 누적</strong>
        <b>{total.grade.toFixed(2)}등급</b>
        <span>학년 {position(total.rank,total.count)}</span>
        <span>반 {position(total.classRank,total.classCount)}</span></div>}
      <div className="klg-links">
        {showRank && !compact && terms.length > 0 && <button type="button" data-kdn-bare aria-expanded={show} onClick={()=>expand(!show)}>{show ? "학기별 순위 접기" : "학기별 순위"}</button>}
        {onConsult && <button type="button" data-kdn-bare onClick={onConsult}>상담 기록</button>}
        {onReport && <button type="button" data-kdn-bare onClick={onReport}>성적 리포트</button>}
        {onRecord && <button type="button" data-kdn-bare onClick={onRecord}>생기부</button>}
      </div>
    </div>
    {origin && <div className="klg-origin"><strong>성적 산출에서 열 때</strong><span>{origin.subject} · {origin.title}</span>
      <b>{origin.score.toFixed(origin.digits)}점</b><span>석차 {position(origin.rank,origin.total)}</span>
      {origin.tied > 1 && <span>동석차 {origin.tied}명</span>}</div>}
    {show && <div className="klg-view">
      <div className="klg-links" role="group" aria-label="학기별 순위 표시">
        <button type="button" data-kdn-bare aria-pressed={!chosen} onClick={()=>choose("")}>A 학기 비교</button>
        <button type="button" data-kdn-bare aria-pressed={!!chosen} onClick={()=>choose(term.key)}>B 학기 선택</button>
        {!!chosen && <select aria-label="리포트 학기" value={term.key} onChange={e=>choose(e.target.value)}>{terms.map(({key})=><option key={key} value={key}>{key.replace("-","학년 ")}학기</option>)}</select>}
        <small>{student.gradeSystem}등급제 원등급 · 해당 학기 성적이 있는 학생 기준</small>
      </div>
      {!chosen ? <table><thead><tr>{["학기","평균등급","학년 순위","반 순위"].map(v=><th key={v} scope="col">{v}</th>)}</tr></thead><tbody>
        {records.map(r=><tr key={r.key}><th scope="row">{r.key}</th><td>{r.grade?.toFixed(2) ?? "—"}</td>
          <td>{position(r.rank,r.count)}</td><td>{position(r.classRank,r.classCount)}</td></tr>)}
      </tbody></table> : <div className="klg-term">
        <div><small>평균등급</small><b>{term.grade?.toFixed(2) ?? "—"}</b></div>
        <div><small>학년 순위</small><b>{position(term.rank,term.count)}</b></div>
        <div><small>반 순위</small><b>{position(term.classRank,term.classCount)}</b></div>
      </div>}
    </div>}
  </section>;
}
