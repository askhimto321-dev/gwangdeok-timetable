import React, { useState } from "react";
import { Dices, Loader2, RotateCcw, Save, UserCheck } from "lucide-react";
import { absentees, assignDates, autoHour, clashes, hourOf, hoursIn, pathKey, shortDate, slotOf, withDate } from "./addDates.js";
import { dateOf } from "./preventAttendance.js";
import "./addDates.css";

const WD = ["일", "월", "화", "수", "목", "금", "토"];
const weekday = iso => WD[dateOf(iso).getDay()];
const sidLabel = s => `${Number(s.sid.slice(1, 3))}-${Number(s.sid.slice(3, 5))} ${s.name || s.sid}`;

// 추가학습 계획서 › 출석부 날짜: 학생이 등교한 날을 정하고, 그날 가운데서 차시별 날짜를 배정한다.
// groups: 모든 과목의 출석부(dateGroups) · subject: 과목별로 볼 때의 과목 · book: 저장 전 값까지 얹은 addBook
export default function AddDates({ groups, subject, modes, book, period, allDays, days, away, recorded, basis, dirty, saving, onPatch, onReset, onSave, onStudents, showToast }) {
  const [mode, setMode] = useState("random");
  const shown = groups.filter(g => !subject || g.subject === subject), others = groups.filter(g => !shown.includes(g));
  const students = [...new Map(shown.flatMap(g => g.students).map(s => [s.sid, s])).values()].sort((a, b) => a.sid.localeCompare(b.sid));
  const context = { days, away };
  const cells = shown.flatMap(g => g.sessions.map(s => [g, s]));
  const most = Math.max(1, ...shown.map(g => g.sessions.length));
  const blank = cells.filter(([, s]) => !s.date).length, bad = cells.filter(([g, s]) => clashes(g, s, context)).length;
  // 정서지원은 계획서의 운영시기를 따르므로 다른 날로 배정하지 않는다.
  const open = cells.filter(([g, s]) => !s.date || (!s.fixed && clashes(g, s, context))).length;
  const load = new Map();
  groups.forEach(g => g.sessions.forEach(s => { if (s.date) g.students.forEach(x => load.set(`${x.sid}|${s.date}`, (load.get(`${x.sid}|${s.date}`) || 0) + 1)); }));

  const putDates = (group, dates) => ({ [pathKey("dates", group.subject, group.teacher)]: dates });
  const assign = blanksOnly => {
    if (!days.length) { showToast("기간 안에 수업일이 없습니다. 기간을 확인하세요.", "error"); return; }
    onPatch(Object.assign({}, ...assignDates(shown, { ...context, others, mode, blanksOnly }).map(({ group, dates }) => putDates(group, dates))));
  };
  const toggleAway = (sid, iso) => { const next = !away(sid, iso); onPatch({ [pathKey("away", sid, iso)]: next === recorded(sid, iso) ? null : next }); };
  // 등교일에서 나온 값과 같아지면 직접 고친 값을 지운다.
  const putHour = (g, s, sid, v) => onPatch({ [pathKey("join", sid, g.subject, slotOf(s))]: v === autoHour(s, sid, away) ? null : { d: s.date, v } });
  const toggleDay = iso => onPatch({ [pathKey("skip", iso)]: book.skip?.[iso] ? null : true });
  const setPeriod = (key, value) => onPatch({ [pathKey(key)]: value || null });

  return <section className="kap-reco kap-dates" aria-label="추가학습 출석부 날짜">
    <div className="kap-reco-bar">
      {modes}
      <span className="kap-dates-period" role="group" aria-label="배정 기간">
        <input type="date" value={period.from} max={period.to || undefined} onChange={e => setPeriod("from", e.target.value)} aria-label="시작일" />
        <i aria-hidden="true">~</i>
        <input type="date" value={period.to} min={period.from || undefined} onChange={e => setPeriod("to", e.target.value)} aria-label="종료일" />
      </span>
      <select value={mode} onChange={e => setMode(e.target.value)} aria-label="배정 방식"><option value="random">무작위</option><option value="spread">기간에 고르게</option></select>
      <button type="button" data-kdn-bare className="kap-b kap-dates-b" disabled={saving || !open} onClick={() => assign(true)} title="적어 둔 날짜는 그대로 두고, 빈 칸과 결석한 날만 배정합니다"><Dices size={15} aria-hidden="true" />빈 칸 배정</button>
      <button type="button" data-kdn-bare className="kap-b kap-dates-b" disabled={saving || !cells.length} onClick={() => assign(false)}><Dices size={15} aria-hidden="true" />모두 다시 배정</button>
      <span className="kap-dates-save">
        <button type="button" data-kdn-bare className="kap-b kap-dates-b" disabled={saving || !dirty} onClick={onReset}><RotateCcw size={15} aria-hidden="true" />되돌리기</button>
        <button type="button" data-kdn-bare className="kap-fail-go" disabled={saving || !dirty} onClick={onSave}>{saving ? <Loader2 size={15} className="spin" aria-hidden="true" /> : <Save size={15} aria-hidden="true" />}저장</button>
      </span>
    </div>
    {!students.length ? <div className="kap-dates-none"><span>확정한 학생이 없습니다.</span><button type="button" data-kdn-bare className="kap-b kap-dates-b" onClick={onStudents}><UserCheck size={15} aria-hidden="true" />학생 확정하기</button></div> : <>
    <h3>학생 등교일</h3>
    {!allDays.length ? <p className="kap-dates-note">기간 안에 수업일이 없습니다. 기간을 확인하세요.</p> : <>
    <div className="kap-reco-scroll kap-dates-days">
      <table aria-label="학생 등교일">
        <colgroup><col className="c-who" />{allDays.map(d => <col key={d} />)}</colgroup>
        <thead><tr><th scope="col">학생</th>{allDays.map(d => { const off = !!book.skip?.[d]; return <th key={d} scope="col" data-off={off || undefined}>
          <button type="button" data-kdn-bare aria-pressed={!off} onClick={() => toggleDay(d)} disabled={saving} aria-label={`${shortDate(d)} ${weekday(d)}요일 ${off ? "쉬는 날" : "수업일"}`} title={off ? "눌러서 수업일로 바꾸기" : "눌러서 쉬는 날로 바꾸기"}><b>{shortDate(d)}</b><span>{off ? "쉼" : weekday(d)}</span></button></th>; })}</tr></thead>
        <tbody>{students.map(s => <tr key={s.sid}><th scope="row">{sidLabel(s)}</th>{allDays.map(d => {
          const off = !!book.skip?.[d], gone = away(s.sid, d), n = load.get(`${s.sid}|${d}`) || 0;
          return <td key={d} data-state={off ? "off" : gone ? "gone" : n ? "used" : "here"} data-clash={(n > 0 && (gone || off)) || undefined}>
            {off ? (n > 0 ? n : "") : <button type="button" data-kdn-bare aria-pressed={!gone} disabled={saving} onClick={() => toggleAway(s.sid, d)} aria-label={`${sidLabel(s)} ${shortDate(d)} ${gone ? "결석" : "등교"}${n ? ` · 배정 ${n}차시` : ""}`}>{gone ? "결" : n || ""}</button>}
          </td>; })}</tr>)}</tbody>
      </table>
    </div>
    <p className="kap-dates-note">칸을 누르면 등교와 결석이 바뀝니다. 숫자는 그날 배정한 차시 수입니다. 아래 참여시간은 등교하면 1, 결석하면 0이고 눌러서 고칩니다.{basis && ` 출결 파일은 ${basis}까지 반영했습니다. 그 뒤 결석은 직접 표시하세요.`}</p>
    </>}
    <h3>차시별 날짜와 참여시간{bad > 0 && <em role="status">확인할 날짜 {bad}칸</em>}{blank > 0 && <span>빈 칸 {blank}</span>}</h3>
    <div className="kap-reco-scroll kap-dates-list">
      <table aria-label="차시별 날짜와 참여시간">
        <colgroup><col className="c-who" />{Array.from({ length: most }, (_, i) => <col key={i} />)}<col className="c-sum" /></colgroup>
        {shown.map(g => { const left = most - g.sessions.length, gap = left > 0 && <td colSpan={left} className="gap" aria-hidden="true" />; return <tbody key={g.id}>
          <tr className="hd"><th colSpan={most + 2} scope="rowgroup"><span><b>{g.subject}</b> {g.teacher || "담당 미정"}</span></th></tr>
          <tr><th scope="row">차시</th>{g.sessions.map(s => <th key={s.no} scope="col">{s.no}<small>{s.name}</small></th>)}{gap}<th scope="col">총계</th></tr>
          <tr><th scope="row">날짜</th>{g.sessions.map(s => {
            const gone = absentees(g, s.date, away), wrong = clashes(g, s, context);
            const options = [...new Set([...days, s.fixed, s.date].filter(Boolean))].sort();
            return <td key={s.no} data-clash={wrong || undefined} title={gone.length ? `결석: ${gone.map(sidLabel).join(", ")}` : wrong ? "수업일이 아닌 날짜입니다" : undefined}>
              <select value={s.date} disabled={saving} onChange={e => onPatch(putDates(g, withDate(g, s, e.target.value)))} aria-label={`${g.subject} ${g.teacher || "담당 미정"} ${s.no}차시 날짜${gone.length ? ` · 결석 ${gone.length}명` : ""}`}>
                <option value="">–</option>
                {options.map(d => { const n = absentees(g, d, away).length; return <option key={d} value={d}>{shortDate(d)}{d === s.date ? "" : ` ${weekday(d)}${n ? ` · 결석 ${n}명` : ""}`}</option>; })}
              </select></td>; })}{gap}<td /></tr>
          <tr><th scope="row">운영시수</th>{g.sessions.map(s => <td key={s.no}>1</td>)}{gap}<td>{g.sessions.length}</td></tr>
          {g.students.map(x => { const hours = g.sessions.map(s => hourOf(g.subject, s, x.sid, { away, join: book.join })); return <tr key={x.sid}><th scope="row">{sidLabel(x)}</th>
            {g.sessions.map((s, i) => <td key={s.no} data-hour={hours[i] ?? undefined}><button type="button" data-kdn-bare disabled={saving || hours[i] == null} aria-pressed={hours[i] === 1} onClick={() => putHour(g, s, x.sid, 1 - hours[i])} aria-label={`${g.subject} ${sidLabel(x)} ${s.no}차시 참여시간 ${hours[i] ?? "없음"}`}>{hours[i] ?? "–"}</button></td>)}
            {gap}<td className="sum">{hoursIn(hours) ?? "–"}</td></tr>; })}
        </tbody>; })}
      </table>
    </div></>}
  </section>;
}
