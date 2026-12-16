import React, { useEffect, useRef } from "react";
import { Printer, X } from "lucide-react";
import RecordWorkspacePrint from "./RecordWorkspacePrint.jsx";
import "./volunteerSummary.css";

export default function VolunteerSummary({ year, grade, cls, students, hasNeis, onPick, onClose }) {
  const dialog = useRef(null);
  useEffect(() => {
    const el = dialog.current;
    el.showModal();
    return () => el.close();
  }, []);
  const title = grade + "학년 " + cls + "반 봉사활동";
  const discrepancies = students.filter(s => s.problems).length;
  const subtitle = year + "학년도 · " + students.length + "명 · " + (hasNeis ? "불일치 " + discrepancies + "명" : "나이스 미등록");
  const grid = interactive => <table aria-label="학생별 봉사활동 합계">
    <colgroup><col style={{width:"9%"}}/><col/><col style={{width:"15%"}}/><col style={{width:"15%"}}/><col style={{width:"14%"}}/><col style={{width:"23%"}}/></colgroup>
    <thead><tr><th>번호</th><th>이름</th><th>확인서</th><th>나이스</th><th>차이</th><th>점검</th></tr></thead>
    <tbody>{students.map(s => {
      const delta = s.count && s.neisHours != null ? Number((s.total-s.neisHours).toFixed(2)) : null;
      const result = s.problems ? "불일치 " + s.problems : s.flags ? "인식 확인" : !s.count ? "기록 없음" : !hasNeis ? "미등록" : "일치";
      return <tr key={s.key}>
        <td>{s.no}</td>
        <td>{interactive ? <button type="button" data-kdn-bare onClick={() => onPick(s.key)}>{s.name || s.no+"번"}</button> : s.name || "–"}</td>
        <td>{s.count ? s.total : "–"}</td><td>{s.neisHours ?? "–"}</td>
        <td className={delta ? "bad" : ""}>{delta == null ? "–" : (delta>0 ? "+" : "")+delta}</td>
        <td className={s.problems || s.flags ? "bad" : ""}>{result}</td>
      </tr>;
    })}</tbody>
  </table>;
  return <>
    <RecordWorkspacePrint title={title} subtitle={subtitle}>
      <p>시간 단위 · 차이 = 확인서 합계 − 나이스 합계</p>
      <div className="kv-summary-print">{grid(false)}</div>
    </RecordWorkspacePrint>
    <dialog className="kv-summary" ref={dialog} aria-label={title} onCancel={onClose}>
      <header>
        <div><h3>{title}</h3><small>{subtitle}</small></div>
        <button type="button" data-kdn-bare onClick={() => window.print()}><Printer size={15}/>인쇄·PDF</button>
        <button type="button" data-kdn-bare aria-label="요약 닫기" onClick={onClose}><X size={18}/></button>
      </header>
      <div className="kv-summary-grid">{grid(true)}</div>
      <footer>차이 = 확인서 합계 − 나이스 합계 (시간) · 이름을 누르면 활동별 기록을 엽니다.</footer>
    </dialog>
  </>;
}
