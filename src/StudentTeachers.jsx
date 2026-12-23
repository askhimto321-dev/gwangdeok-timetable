import React, { useMemo, useState } from "react";
import { ArrowRight, Download } from "lucide-react";
import { studentTeachers } from "./teacherGroups.js";

// 추가학습 계획서: 학생 한 명이 만나야 할 담당 선생님을 과목과 함께 한 줄로 모아 본다.
export default function StudentTeachers({ entries, fileName, onEdit, showToast }) {
  const failed = useMemo(() => studentTeachers(entries, { fail: true }), [entries]);
  const every = useMemo(() => studentTeachers(entries), [entries]);
  const [fail, setFail] = useState(failed.length > 0);
  const [query, setQuery] = useState("");
  const list = useMemo(() => studentTeachers(entries, { fail, query }), [entries, fail, query]);
  const missing = list.reduce((n, s) => n + s.teachers.filter(t => !t.teacher).reduce((m, t) => m + t.items.length, 0), 0);
  const download = async () => {
    try {
      const mod = await import("xlsx"), XLSX = mod.default?.utils ? mod.default : mod;
      const rows = list.flatMap(s => s.teachers.flatMap(t => t.items.map(i => [s.sid, s.label.replace(/^\S+\s/, ""), t.teacher || "미정", i.subject, i.status])));
      const ws = XLSX.utils.aoa_to_sheet([["학번", "이름", "담당 선생님", "과목", "나이스 출석"], ...rows]);
      ws["!cols"] = [8, 12, 14, 20, 12].map(wch => ({ wch }));
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "학생별 담당 선생님");
      XLSX.writeFile(wb, `${fileName}.xlsx`);
      showToast(`학생 ${list.length}명의 담당 선생님을 엑셀로 받았습니다.`, "success");
    } catch (e) { showToast(e.message || "엑셀 파일을 만들지 못했습니다.", "error"); }
  };
  return <section className="kap-reco kap-st" aria-label="학생별 담당 선생님">
    <div className="kap-reco-bar">
      <select value={fail ? "fail" : ""} onChange={e => setFail(e.target.value === "fail")} aria-label="볼 학생">
        <option value="fail">미도달 확정 {failed.length}명</option>
        <option value="">전체 {every.length}명</option>
      </select>
      <input type="search" aria-label="학번 · 학생 · 선생님 찾기" placeholder="학생·선생님 찾기" value={query} onChange={e => setQuery(e.target.value)} />
      <button type="button" data-kdn-bare className="kap-b" disabled={!list.length} onClick={download}><Download size={15} aria-hidden="true" />엑셀 받기</button>
    </div>
    <div className="kap-reco-scroll">
      <table aria-label="학생별 담당 선생님">
        <colgroup>{[24, 24, 30, 22].map((w, i) => <col key={i} style={{ width: `${w}%` }} />)}</colgroup>
        <thead><tr><th scope="col">학생</th><th scope="col">담당 선생님</th><th scope="col">과목</th><th scope="col">나이스 출석</th></tr></thead>
        {list.map(s => <tbody key={s.sid}>{s.teachers.flatMap((t, ti) => t.items.map((item, i) => <tr key={`${t.teacher}|${item.subject}`}>
          {ti === 0 && i === 0 && <th scope="rowgroup" rowSpan={s.count}>{s.label}<small>{s.count}과목</small></th>}
          {i === 0 && <td rowSpan={t.items.length}>{t.teacher ? <b>{t.teacher}</b> : <span data-status="확인 필요">미정</span>}</td>}
          <td>{item.subject}</td>
          <td><span data-status={item.status}>{item.status}</span></td>
        </tr>))}</tbody>)}
        {!list.length && <tbody><tr><td colSpan={4}>조건에 맞는 학생이 없습니다.</td></tr></tbody>}
      </table>
    </div>
    <div className="kap-reco-bar">
      <b>{list.length}명</b>{missing > 0 && <strong>담당 미정 {missing}과목</strong>}
      {onEdit && <button type="button" data-kdn-bare className="kap-b" onClick={onEdit}>담당 교사 입력 <ArrowRight size={15} aria-hidden="true" /></button>}
    </div>
  </section>;
}
