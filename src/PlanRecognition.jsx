import React, { useState } from "react";
import { ArrowRight, ChevronDown } from "lucide-react";
import "./planRecognition.css";

export function verdict(st) {
  if (st.status === "ok") return "충족";
  if (st.status === "fail") return "미도달";
  if (st.status !== "possible") return "확인 필요";
  return st.safe <= 2 ? "위험" : "안정";
}

// 미도달 과목의 최소 1시수는 출석부 기록용이다. 인정 한도와 별개로 표시한다.
function requiresRecord({ room, cap, credited }) {
  return room > 0 && credited >= cap;
}

export function RecognitionReason({ row, linkRate }) {
  const { st, max, got, prog, credited, cap, over, room, need2, still } = row;
  return <div className="kap-reco-reason">
    <div><b>나이스 출석 · {verdict(st)}</b>
      <span>나이스 등록 {st.registered || "날짜 미확인"}</span>
      {st.status !== "check" && <span>출석 {st.att} / 기준 {st.need}시간 · 남은 수업 {st.remaining}시간</span>}
      {st.status === "possible" && <span>결석 가능 {st.safe}시간</span>}
      {st.status === "fail" && <span>남은 수업에 모두 출석해도 {st.short}시간 부족</span>}
      {st.status === "check" && <span>나이스 과목별 이수 현황을 확인하세요.</span>}
      {st.status !== "check" && st.remaining > 0 && <span>
        {st.registered ? `시간표 예상 +${st.projected}시수 · 판정 제외` : "등록일을 확인해야 출석을 예상할 수 있습니다."}
      </span>}
      {st.previousOnly && <span>이전 자동 합산 후보도 제외했습니다.</span>}
    </div>
    <div><b>미리 인정 {credited} / {cap}시수</b>
      <span>예방지도 {got} + 교수부 {prog}{over > 0 && ` · 초과 ${over} 제외`}</span>
      <span>운영 {max}시수의 {linkRate}%까지 인정</span>
      <span>{requiresRecord(row) ? "출석부에 최소 1시수 필요 · 인정 한도는 그대로" : room > 0 ? `${room}시수 입력 가능` : "인정 한도 충족"}</span>
    </div>
    <div><b>{st.status === "ok" ? "출석 기준 충족" : `미도달 시 추가 참여 ${still}시수`}</b>
      <span>{credited >= need2
        ? `참여 기준 ${need2}시수 충족 · 미리 인정 ${credited}시수`
        : `참여 기준 ${need2} − 미리 인정 ${credited} = ${still}시수`}</span>
      <span>수업 출석과 별도로 계산합니다.</span>
    </div>
  </div>;
}

function RecognitionRow({ row, open, toggle, linkRate }) {
  const { label, st, got, prog, credited, cap, over, room, still } = row;
  const status = verdict(st);
  return <>
    <tr data-open={open}>
      <th scope="row"><button type="button" data-kdn-bare aria-expanded={open} onClick={toggle}>
        {label}<ChevronDown size={14} aria-hidden="true"/>
      </button></th>
      <td>{st.status === "check" ? "–" : <><b>{st.att}</b> / {st.need}</>}</td>
      <td>{st.status === "check" ? "–" : st.remaining}</td>
      <td><span data-status={status}>{status}{st.status === "fail" ? ` · ${st.short} 부족` : st.status === "possible" ? ` · 여유 ${st.safe}` : ""}</span>
        {(st.forecastOnly || st.previousOnly) && <small className="kap-reco-forecast">{st.forecastOnly ? "예상으로만 충족" : "이전 합산 제외"}</small>}
      </td>
      <td className="kap-reco-start">{got}</td>
      <td>{prog}</td>
      <td><button type="button" data-kdn-bare aria-expanded={open} onClick={toggle}
        aria-label={`${label} 미리 인정 ${credited} / ${cap}시수 상세`}>
        <b>{credited} / {cap}</b>{over > 0 && <small>초과 {over}</small>}
      </button></td>
      <td><strong data-full={room === 0}>{requiresRecord(row) ? "필수 1" : room > 0 ? room : "다 채움"}</strong></td>
      <td>{st.status === "ok" ? "–" : <b data-needed={st.status === "fail" && still > 0}>{still}시수</b>}</td>
    </tr>
    {open && <tr><td colSpan={9}><RecognitionReason row={row} linkRate={linkRate}/></td></tr>}
  </>;
}

// 이미 출석부에 반영된 시수만 사용한다. 편집 중인 계획서는 인정 시수를 바꾸지 않는다.
export default function PlanRecognition({ subject, rows, linkRate, planHours, planCap, onShowBook }) {
  const [selected, setSelected] = useState(null);
  const [filter, setFilter] = useState("전체");
  const [query, setQuery] = useState("");
  if (!rows.length) return <p role="status">이 과목의 출석부에 등록된 학생이 없습니다.</p>;
  const { max, need2, cap } = rows[0];
  const found = rows.filter(r => `${r.sid} ${r.label}`.toLowerCase().includes(query.trim().toLowerCase()));
  const filtered = filter === "전체" ? found : found.filter(r => verdict(r.st) === filter);
  return <section className="kap-reco" aria-label={subject + " 학생별 시수 인정"}>
    <div className="kap-reco-bar">
      <select value={filter} onChange={e=>setFilter(e.target.value)} aria-label="출석 판정">
        {["전체","미도달","위험","안정","충족","확인 필요"].map(v=><option key={v} value={v}>{v} {v === "전체" ? found.length : found.filter(r=>verdict(r.st)===v).length}명</option>)}
      </select>
      <input type="search" aria-label="학번·학생 찾기" placeholder="학번·이름 찾기" value={query} onChange={e=>setQuery(e.target.value)}/>
      <span>출석부 운영 <b>{max}</b> · 참여 기준 <b>{need2}</b> · 미리 인정 최대 <b>{cap}시수</b> ({linkRate}%)</span>
    </div>
    {(planHours !== max || planCap !== cap || linkRate !== 60) && <strong role="status">
      계획서 양식은 운영 {planHours}시수 · 최대 인정 {planCap}시수(60%)입니다. 아래 표는 출석부 기준입니다.
    </strong>}
    <div className="kap-reco-scroll">
      <table aria-label={subject + " 이수 판정 및 추가학습 시수 인정"}>
        <colgroup>{[17,10,9,16,9,8,11,10,10].map((w,i)=><col key={i} style={{width:w+"%"}}/>)}</colgroup>
        <thead>
          <tr><th rowSpan={2} scope="col">학생</th>
            <th colSpan={3} scope="colgroup" className="kap-reco-att">이수 판정 · 나이스 출석</th>
            <th colSpan={5} scope="colgroup" className="kap-reco-start">추가학습 시수 인정</th></tr>
          <tr><th scope="col">출석 / 기준</th><th scope="col">남은 수업</th><th scope="col">판정 (시간)</th>
            <th scope="col" className="kap-reco-start">예방지도</th><th scope="col">교수부</th><th scope="col">미리 인정</th>
            <th scope="col">입력 가능<br/>시수</th><th scope="col">미도달 시<br/>추가 참여</th></tr>
        </thead>
        <tbody>
          {filtered.map(row=><RecognitionRow key={row.sid} row={row} linkRate={linkRate}
            open={selected === row.sid} toggle={()=>setSelected(selected===row.sid ? null : row.sid)}/>)}
          {!filtered.length && <tr><td colSpan={9}>조건에 맞는 학생이 없습니다.</td></tr>}
        </tbody>
      </table>
    </div>
    <div className="kap-reco-bar">
      <b>{filtered.length}명</b> 이름을 누르면 인정 내역을 볼 수 있습니다.
      {onShowBook && <button type="button" data-kdn-bare className="kap-b" onClick={()=>onShowBook(subject)}>예방지도 출석부 <ArrowRight size={15}/></button>}
    </div>
  </section>;
}
