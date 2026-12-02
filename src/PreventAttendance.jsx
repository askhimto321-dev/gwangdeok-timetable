// 최성보 '출결·추가학습': 출석 2/3 이수 기준까지 과목별 여유(안전 카운트)를 날마다 세고, 추가학습(예방지도) 출석부를 만들어요.
// 1) 담임이 나이스 '과목별 이수 현황'·'개인별 출결 현황'을 기준일에 내려받아 올림 → 2) 그 다음 날부터 출결은 여기서 입력
// 3) 현황표에서 남은 등교일·여유·미도달 확정을 한눈에 → 4) 결석하지 않은 날로 추가학습 출석부를 만들고 인쇄
import React, { useEffect, useMemo, useState } from "react";
import { Check, Loader2, Plus, Printer, Trash2, Upload, X } from "lucide-react";
import { readStorage, updateStorage } from "./storage.js";
import { schoolYearOf } from "./curriculum.js";
import { parseSubjectStatusSheets, parseAttendanceRows, parseProgramRows, offDaysFrom, schoolDays, subjectStatus, sessionHours, programHours, sameSubject, absenceEffect, isoOf, dateOf, PREVENT_METHODS } from "./preventAttendance.js";

const semesterNow = (d = new Date()) => (d.getMonth() + 1 >= 3 && d.getMonth() + 1 <= 7 ? "1" : "2");
const keyOf = (year, sem) => `kd_min_prevent_v1:${year}:${sem}`;
const EMPTY = { baseDate: "", endDate: "", offDays: [], students: {}, absences: {}, programs: {}, sessions: {}, teachers: {} };
const WD = ["일", "월", "화", "수", "목", "금", "토"];
const md = iso => { const d = dateOf(iso); return `${d.getMonth() + 1}/${d.getDate()}(${WD[d.getDay()]})`; };
const STATUS = { ok: ["충족", "ok"], possible: ["가능", "mid"], fail: ["미도달 확정", "bad"] };

async function readSheets(file) {
  const mod = await import("xlsx"); const XLSX = mod.default?.utils ? mod.default : mod;
  const wb = XLSX.read(await file.arrayBuffer(), { type: "array" });
  return wb.SheetNames.map(name => ({ name, rows: XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, defval: "" }) }));
}

export default function PreventAttendance({ roster = {}, academicCalendar = {}, weeklyOf = null, actor = null, showToast = () => {}, grade = "2" }) {
  const year = schoolYearOf(); const [sem, setSem] = useState(semesterNow());
  const key = keyOf(year, sem);
  const [data, setData] = useState(null);
  const [tab, setTab] = useState("table");
  const [busy, setBusy] = useState(false);
  const today = isoOf(new Date());
  useEffect(() => { let on = true; setData(null); readStorage(key, EMPTY).then(v => { if (on) setData({ ...EMPTY, ...(v || {}) }); }); return () => { on = false; }; }, [key]);
  const save = async (fn, msg) => {
    const result = await updateStorage(key, EMPTY, cur => fn({ ...EMPTY, ...(cur || {}) }));
    if (result?.ok === false) { showToast(result.error || "저장하지 못했어요.", "error"); return false; }
    setData({ ...EMPTY, ...(result?.value || {}) }); if (msg) showToast(msg, "success"); return true;
  };
  const by = actor?.name || actor?.id || "교사";

  // 이름 → 학번(학년 전체 명단에서 이름이 하나뿐일 때)
  const resolveName = useMemo(() => { const map = new Map(); Object.entries(roster || {}).forEach(([sid, s]) => { const n = String(s?.name || "").trim(); if (!n) return; map.set(n, map.has(n) ? "" : sid); }); return n => map.get(String(n || "").trim()) || ""; }, [roster]);

  // 등교일·쉬는 날
  const off = useMemo(() => offDaysFrom(academicCalendar, data?.offDays || []), [academicCalendar, data?.offDays]);
  const endGuess = useMemo(() => { const ev = (academicCalendar?.events || []).filter(e => /방학식|종업식|겨울\s*방학|여름\s*방학/.test(e.label || "")).map(e => e.date).filter(d => d > (data?.baseDate || today)).sort()[0]; return ev ? isoOf(new Date(dateOf(ev).getTime() - 0)) : ""; }, [academicCalendar, data?.baseDate, today]);
  const endDate = data?.endDate || endGuess;
  const days = useMemo(() => { if (!data?.baseDate || !endDate) return []; const d = dateOf(data.baseDate); d.setDate(d.getDate() + 1); return schoolDays(isoOf(d), endDate, off); }, [data?.baseDate, endDate, off]);
  const leftDays = days.filter(d => d > today).length;

  const sids = useMemo(() => Object.keys(data?.students || {}).sort(), [data?.students]);
  const weeklyCache = useMemo(() => { const out = {}; if (weeklyOf) sids.forEach(sid => { try { out[sid] = weeklyOf(sid); } catch { out[sid] = null; } }); return out; }, [weeklyOf, sids]);
  const statusOf = (sid, row) => {
    const sess = sessionHours(Object.entries(data.sessions || {}).filter(([subject]) => sameSubject(subject, row.subject)).flatMap(([, list]) => list), sid).total;
    const extra = programHours(data.programs?.[sid], row.subject) + sess;
    const abs = Object.fromEntries(Object.entries(data.absences?.[sid] || {}).filter(([d]) => d > data.baseDate));
    return { ...subjectStatus({ row, days, today, absences: abs, weekly: weeklyCache[sid], extra }), sess, prog: programHours(data.programs?.[sid], row.subject) };
  };
  const subjects = useMemo(() => { const set = []; sids.forEach(sid => (data.students[sid].subjects || []).forEach(r => { if (!set.some(s => sameSubject(s, r.subject))) set.push(r.subject); })); return set.sort((a, b) => a.localeCompare(b, "ko")); }, [data?.students, sids]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!data) return <div className="kpa"><style>{CSS}</style><p className="nil"><Loader2 size={15} className="spin" /> 불러오는 중이에요.</p></div>;
  const nameOf = sid => data.students[sid]?.name || roster?.[sid]?.name || sid;
  const label = sid => `${Number(sid.slice(1, 3))}-${Number(sid.slice(3, 5))} ${nameOf(sid)}`;

  return <div className="kpa"><style>{CSS}</style>
    <div className="top">
      <div className="kpi"><small>학기</small><select value={sem} onChange={e => setSem(e.target.value)}><option value="1">{year}학년도 1학기</option><option value="2">{year}학년도 2학기</option></select></div>
      <div className="kpi"><small>나이스 기준일</small><b>{data.baseDate ? md(data.baseDate) : "올린 자료 없음"}</b></div>
      <div className="kpi"><small>학기 끝(마지막 수업일)</small><input type="date" value={endDate || ""} onChange={e => save(v => ({ ...v, endDate: e.target.value }))} /></div>
      <div className="kpi big"><small>남은 등교일</small><b>{endDate ? `${leftDays}일` : "학기 끝을 정해 주세요"}</b></div>
      <div className="kpi"><small>대상 학생</small><b>{sids.length}명</b></div>
    </div>
    <div className="tabs" role="tablist">{[["table", "현황표"], ["calendar", "출결 입력·달력"], ["sessions", "추가학습 출석부"], ["upload", "자료 올리기"]].map(([k, l]) => <button key={k} type="button" data-kdn-bare role="tab" aria-selected={tab === k} className={tab === k ? "on" : ""} onClick={() => setTab(k)}>{l}</button>)}</div>
    {!sids.length && tab !== "upload" && <p className="nil">아직 대상 학생이 없어요. '자료 올리기'에서 나이스 '과목별 이수 현황' 파일을 올려 주세요.</p>}
    {tab === "table" && sids.length > 0 && <StatusTable sids={sids} subjects={subjects} data={data} statusOf={statusOf} label={label} leftDays={leftDays} />}
    {tab === "calendar" && sids.length > 0 && <AttendanceInput sids={sids} data={data} days={days} off={off} today={today} label={label} save={save} by={by} />}
    {tab === "sessions" && sids.length > 0 && <SessionBook sids={sids} subjects={subjects} data={data} days={days} off={off} today={today} label={label} nameOf={nameOf} save={save} statusOf={statusOf} year={year} sem={sem} />}
    {tab === "upload" && <UploadPane data={data} save={save} busy={busy} setBusy={setBusy} resolveName={resolveName} showToast={showToast} label={label} by={by} />}
  </div>;
}

// ── 현황표: 학생 × 과목, 칸마다 안전 카운트(앞으로 결석해도 되는 시수) ──
function StatusTable({ sids, subjects, data, statusOf, label, leftDays }) {
  const [onlyRisk, setOnlyRisk] = useState(false);
  const cells = sids.map(sid => ({ sid, list: subjects.map(subject => { const row = (data.students[sid].subjects || []).find(r => sameSubject(r.subject, subject)); return row ? { row, st: statusOf(sid, row) } : null; }) }));
  const all = cells.flatMap(c => c.list.filter(Boolean));
  const fail = all.filter(c => c.st.status === "fail").length, risk = all.filter(c => c.st.status === "possible" && c.st.safe <= 2).length;
  const rows = onlyRisk ? cells.filter(c => c.list.some(x => x && (x.st.status === "fail" || x.st.safe <= 2))) : cells;
  return <>
    <div className="sum"><span className="bad">미도달 확정 <b>{fail}</b>과목</span><span className="mid">위험(여유 2시간 이하) <b>{risk}</b>과목</span><span>남은 등교일 <b>{leftDays}</b>일</span>
      <label className="ck"><input type="checkbox" checked={onlyRisk} onChange={e => setOnlyRisk(e.target.checked)} /> 위험한 학생만</label>
      <small>칸의 큰 숫자 = 앞으로 결석해도 되는 시수(안전 카운트). 학점당 시수의 2/3 이상(올림) 출석, 프로그램·추가학습 인정 시수 포함</small></div>
    <div className="grid-wrap"><table className="grid">
      <thead><tr><th className="st">학생</th>{subjects.map(s => <th key={s}>{s}</th>)}</tr></thead>
      <tbody>{rows.map(({ sid, list }) => <tr key={sid}><th className="st">{label(sid)}</th>{list.map((c, i) => !c ? <td key={i} className="c-na">-</td> : (() => { const { st } = c; const tone = st.status === "fail" ? "c-bad" : st.status === "ok" ? "c-ok" : st.safe <= 2 ? "c-mid" : "c-fine";
        return <td key={i} className={tone} title={`필요 출석 ${st.need}시간 · 현재 출석 ${st.att} · 남은 수업 ${st.future}\n인정 시수 ${st.extra} (프로그램 ${st.prog} · 추가학습 ${st.sess})`}>
          <b>{st.status === "fail" ? `-${st.short}` : st.status === "ok" ? "충족" : st.safe}</b>
          <small>{st.status === "fail" ? "미도달 확정" : st.status === "ok" ? `출석 ${st.att + st.extra}/${st.need}` : `${st.att + st.extra}/${st.need} · 남은 ${st.future}`}</small></td>; })())}</tr>)}</tbody>
    </table></div>
  </>;
}

// ── 출결 입력: 날짜를 고르고 학생마다 등교·결석·지각/조퇴(교시), 아래에 학생별 달력 ──
function AttendanceInput({ sids, data, days, off, today, label, save, by }) {
  const editable = days.filter(d => d <= today);
  const [date, setDate] = useState(editable[editable.length - 1] || days[0] || today);
  const [sel, setSel] = useState(sids[0]);
  const set = (sid, entry) => save(v => { const abs = { ...(v.absences || {}) }; const mine = { ...(abs[sid] || {}) }; if (entry) mine[date] = { ...entry, by, at: new Date().toISOString(), src: "web" }; else delete mine[date]; abs[sid] = mine; return { ...v, absences: abs }; });
  const allowed = days.includes(date);
  return <>
    <div className="row"><label className="fld"><span>날짜</span><input type="date" value={date} min={days[0]} max={today} onChange={e => setDate(e.target.value)} /></label>
      <span className="hint">{!allowed ? (date <= data.baseDate ? "나이스 기준일까지는 올린 출결을 그대로 써요." : off.has(date) || [0, 6].includes(dateOf(date).getDay()) ? "등교일이 아니에요(주말·휴업일)." : "학기 끝 뒤예요.") : `${md(date)} 출결 · 기본은 등교예요. 결석·지각만 표시해 주세요.`}</span></div>
    {allowed && <table className="list"><tbody>{sids.map(sid => { const e = data.absences?.[sid]?.[date]; const eff = absenceEffect(e); const state = !e ? "in" : eff.whole ? "abs" : eff.periods.length ? "part" : "in";
      return <tr key={sid}><th>{label(sid)}</th><td>
        <button type="button" data-kdn-bare className={state === "in" ? "on in" : ""} onClick={() => set(sid, null)}>등교</button>
        <button type="button" data-kdn-bare className={state === "abs" ? "on abs" : ""} onClick={() => set(sid, { kind: "미인정결석", periods: [] })}>결석</button>
        <select value={e && !eff.whole ? (e.periods || []).join(",") : ""} onChange={ev => set(sid, ev.target.value ? { kind: "지각·조퇴", periods: ev.target.value.split(",").map(Number) } : null)} className={state === "part" ? "on part" : ""}>
          <option value="">지각·조퇴(교시)</option>{[[1], [1, 2], [1, 2, 3], [1, 2, 3, 4], [5, 6, 7], [6, 7], [7], [4, 5, 6, 7]].map(p => <option key={p.join()} value={p.join()}>{p.length > 1 ? `${p[0]}~${p[p.length - 1]}교시` : `${p[0]}교시`}</option>)}</select>
        {e?.kind && /결석/.test(e.kind) && <select value={e.kind} onChange={ev => set(sid, { kind: ev.target.value, periods: [] })}>{["미인정결석", "질병결석", "기타결석", "출석인정결석"].map(k => <option key={k}>{k}</option>)}</select>}
      </td></tr>; })}</tbody></table>}
    <div className="row"><label className="fld"><span>학생 달력</span><select value={sel} onChange={e => setSel(e.target.value)}>{sids.map(sid => <option key={sid} value={sid}>{label(sid)}</option>)}</select></label>
      <span className="legend"><i className="abs" />결석 <i className="part" />지각·조퇴 <i className="ok" />출석인정 <i className="off" />쉬는 날</span></div>
    <MonthCalendar absences={data.absences?.[sel] || {}} base={data.baseDate} days={days} off={off} today={today} />
  </>;
}
function MonthCalendar({ absences, base, days, off, today }) {
  const dates = Object.keys(absences).sort();
  const start = dates[0] && dates[0] < base ? dates[0] : base || today; const end = days[days.length - 1] || today;
  const months = []; for (let d = new Date(dateOf(start).getFullYear(), dateOf(start).getMonth(), 1); d <= dateOf(end); d.setMonth(d.getMonth() + 1)) months.push(new Date(d));
  const daySet = new Set(days);
  return <div className="months">{months.map(m => { const first = new Date(m); const cells = []; for (let i = 0; i < first.getDay(); i++) cells.push(null); for (let d = new Date(first); d.getMonth() === first.getMonth(); d.setDate(d.getDate() + 1)) cells.push(isoOf(d));
    return <div key={m.toISOString()} className="month"><b>{m.getMonth() + 1}월</b><div className="mg">{WD.map(w => <span key={w} className="wd">{w}</span>)}{cells.map((iso, i) => { if (!iso) return <span key={i} />; const e = absences[iso]; const eff = absenceEffect(e); const w = dateOf(iso).getDay();
      const cls = e ? (eff.whole ? "abs" : eff.periods.length ? "part" : "ok") : (w === 0 || w === 6 || off.has(iso)) ? "off" : iso > today ? "fut" : iso <= base || daySet.has(iso) ? "in" : "";
      return <span key={iso} className={`d ${cls}${iso === today ? " today" : ""}${iso === base ? " base" : ""}`} title={e ? `${md(iso)} ${e.kind}${e.periods?.length ? ` (${e.periods.join(",")}교시)` : ""}${e.reason ? ` · ${e.reason}` : ""}` : md(iso)}>{dateOf(iso).getDate()}</span>; })}</div></div>; })}</div>;
}

// ── 추가학습 출석부: 과목·학생을 고르고 차시(날짜·운영방법·시수)를 더해 참여를 표시, 결석한 날은 고를 수 없어요 ──
function SessionBook({ sids, subjects, data, days, off, today, label, nameOf, save, statusOf, year, sem }) {
  const [subject, setSubject] = useState(subjects[0] || "");
  const takers = sids.filter(sid => (data.students[sid].subjects || []).some(r => sameSubject(r.subject, subject)));
  const sessions = data.sessions?.[subject] || [];
  const [form, setForm] = useState({ date: today, method: PREVENT_METHODS[0], hours: 1 });
  const absentOn = (sid, iso) => { const eff = absenceEffect(data.absences?.[sid]?.[iso]); return eff.whole; };
  const isSchool = iso => { const w = dateOf(iso).getDay(); return w !== 0 && w !== 6 && !off.has(iso); };
  const setSessions = fn => save(v => ({ ...v, sessions: { ...(v.sessions || {}), [subject]: fn(v.sessions?.[subject] || []) } }));
  const add = () => { if (!isSchool(form.date)) return; const attend = Object.fromEntries(takers.filter(sid => !absentOn(sid, form.date)).map(sid => [sid, true])); setSessions(list => [...list, { id: `s${Date.now().toString(36)}`, ...form, hours: Number(form.hours) || 1, attend }].sort((a, b) => a.date.localeCompare(b.date))); };
  const toggle = (id, sid) => setSessions(list => list.map(s => (s.id === id ? { ...s, attend: { ...s.attend, [sid]: !s.attend?.[sid] } } : s)));
  const remove = id => { if (window.confirm("이 차시를 지울까요?")) setSessions(list => list.filter(s => s.id !== id)); };
  const teacher = data.teachers?.[subject] || (data.students[takers[0]]?.subjects || []).find(r => sameSubject(r.subject, subject))?.teacher || "";
  const formAbsent = takers.filter(sid => absentOn(sid, form.date));
  return <>
    <div className="row">
      <label className="fld"><span>과목</span><select value={subject} onChange={e => setSubject(e.target.value)}>{subjects.map(s => <option key={s}>{s}</option>)}</select></label>
      <label className="fld"><span>담당교사</span><input value={teacher} placeholder="이름" onChange={e => save(v => ({ ...v, teachers: { ...(v.teachers || {}), [subject]: e.target.value } }))} /></label>
      <button type="button" data-kdn-bare className="pbtn" onClick={() => printBook({ year, sem, subject, teacher, sessions, takers, nameOf, data })}><Printer size={15} /> 출석부·총괄표 인쇄</button>
    </div>
    <div className="add">
      <b>차시 더하기</b>
      <label className="fld"><span>날짜</span><input type="date" value={form.date} onChange={e => setForm(f => ({ ...f, date: e.target.value }))} /></label>
      <label className="fld"><span>운영방법</span><select value={form.method} onChange={e => setForm(f => ({ ...f, method: e.target.value }))}>{PREVENT_METHODS.map(m => <option key={m}>{m}</option>)}</select></label>
      <label className="fld"><span>시수</span><input type="number" min="1" max="8" value={form.hours} onChange={e => setForm(f => ({ ...f, hours: e.target.value }))} style={{ width: 64 }} /></label>
      <button type="button" data-kdn-bare className="pbtn pri" disabled={!isSchool(form.date)} onClick={add}><Plus size={15} /> 더하기</button>
      <small>{!isSchool(form.date) ? "등교일이 아니에요." : formAbsent.length ? `이날 결석한 학생(${formAbsent.map(nameOf).join(", ")})은 빼고 더해요.` : "이날 모든 학생이 등교했어요."}</small>
    </div>
    <div className="grid-wrap"><table className="grid book">
      <thead><tr><th className="st">학생</th>{sessions.map((s, i) => <th key={s.id}><span>{i + 1}차시</span><small>{md(s.date)} · {s.method} · {s.hours}h</small><button type="button" data-kdn-bare className="x" onClick={() => remove(s.id)} title="차시 지우기"><Trash2 size={12} /></button></th>)}<th>추가학습</th><th>프로그램</th><th>현황</th></tr></thead>
      <tbody>{takers.map(sid => { const row = (data.students[sid].subjects || []).find(r => sameSubject(r.subject, subject)); const st = statusOf(sid, row); const h = sessionHours(sessions, sid);
        return <tr key={sid}><th className="st">{label(sid)}</th>{sessions.map(s => { const abs = absentOn(sid, s.date); return <td key={s.id} className={abs ? "c-na" : ""}>{abs ? <small>결석</small> : <button type="button" data-kdn-bare className={`chk${s.attend?.[sid] ? " on" : ""}`} onClick={() => toggle(s.id, sid)}>{s.attend?.[sid] ? <Check size={14} /> : ""}</button>}</td>; })}
          <td><b>{h.total}</b></td><td>{st.prog}</td><td className={st.status === "fail" ? "c-bad" : st.status === "ok" ? "c-ok" : st.safe <= 2 ? "c-mid" : "c-fine"}><b>{st.status === "fail" ? `-${st.short}` : st.status === "ok" ? "충족" : st.safe}</b></td></tr>; })}</tbody>
    </table></div>
  </>;
}

function printBook({ year, sem, subject, teacher, sessions, takers, nameOf, data }) {
  const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const credit = (data.students[takers[0]]?.subjects || []).find(r => sameSubject(r.subject, subject))?.credit;
  const n = Math.max(12, sessions.length);
  const col = i => sessions[i];
  const rowsHtml = takers.map((sid, k) => `<tr><td>${k + 1}</td><td>${sid}</td><td class="nm">${esc(nameOf(sid))}</td>${Array.from({ length: n }, (_, i) => `<td>${col(i) ? (col(i).attend?.[sid] ? col(i).hours : (absenceEffect(data.absences?.[sid]?.[col(i).date]).whole ? "결" : "0")) : ""}</td>`).join("")}<td><b>${sessionHours(sessions, sid).total}</b></td></tr>`).join("");
  const sum = takers.map((sid, k) => { const h = sessionHours(sessions, sid); const prog = programHours(data.programs?.[sid], subject); return `<tr><td>${k + 1}</td><td>${sid}</td><td class="nm">${esc(nameOf(sid))}</td><td>${prog + h["정서지원"]}</td><td>${h["보충과제"]}</td><td>${h["온라인 콘텐츠"]}</td><td><b>${prog + h.total}</b></td></tr>`; }).join("");
  const w = window.open("", "_blank"); if (!w) return;
  w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${esc(subject)} 추가학습 출석부</title><style>
  @page{size:A4 landscape;margin:12mm}body{font-family:"Malgun Gothic","Apple SD Gothic Neo",sans-serif;color:#111;font-size:11.5px}h1{text-align:center;font-size:20px;margin:0 0 6px}.t{text-align:right;margin:0 0 10px;font-size:13px}
  table{border-collapse:collapse;width:100%;margin-bottom:14px}th,td{border:1px solid #333;padding:4px 3px;text-align:center}th{background:#eee}.nm{min-width:60px}.k{width:auto}.info td,.info th{padding:6px}.pb{page-break-before:always}</style></head><body>
  <h1>${year}학년도 ${sem}학기 ( ${esc(subject)} ) 추가학습 출석부</h1><p class="t">담당교사 : ${esc(teacher) || "&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;"} (인)</p>
  <table class="info"><tr><th>학점</th><th>구분</th><th>정서적 지원 프로그램(학년 공통)</th><th>보충과제 부여</th><th>온라인 콘텐츠 수강</th></tr><tr><td>${credit ? Math.round(credit / 16) || "" : ""}</td><th>시수</th><td>${sessions.filter(s => s.method === "정서지원").reduce((a, s) => a + s.hours, 0) || ""}</td><td>${sessions.filter(s => s.method === "보충과제").reduce((a, s) => a + s.hours, 0) || ""}</td><td>${sessions.filter(s => s.method === "온라인 콘텐츠").reduce((a, s) => a + s.hours, 0) || ""}</td></tr></table>
  <table><thead><tr><th rowspan="4">순번</th><th rowspan="4">학번</th><th rowspan="4">이름<br>(서명)</th><th colspan="${n}">차시</th><th rowspan="4">총계</th></tr>
  <tr>${Array.from({ length: n }, (_, i) => `<th>${i + 1}</th>`).join("")}</tr>
  <tr>${Array.from({ length: n }, (_, i) => `<td>${col(i) ? esc(col(i).method) : ""}</td>`).join("")}</tr>
  <tr>${Array.from({ length: n }, (_, i) => `<td>${col(i) ? md(col(i).date).replace(/\(.*\)/, "") : ""}</td>`).join("")}</tr>
  <tr><th colspan="3">운영시수(참여시간)</th>${Array.from({ length: n }, (_, i) => `<td>${col(i) ? col(i).hours : ""}</td>`).join("")}<td></td></tr></thead><tbody>${rowsHtml}</tbody></table>
  <h1 class="pb">${year}학년도 ${sem}학기 ( ${esc(subject)} ) 추가학습 참여시수 총괄표</h1>
  <table><thead><tr><th>순번</th><th>학번</th><th>이름</th><th>정서적 지원 프로그램<br>(학년 공통)</th><th>보충과제 부여</th><th>온라인 콘텐츠 수강</th><th>총계</th></tr></thead><tbody>${sum}</tbody></table>
  <script>window.onload=()=>window.print()</script></body></html>`);
  w.document.close();
}

// ── 자료 올리기: 과목별 이수 현황(학생마다 시트) · 개인별 출결 현황 · 학생별 프로그램 시수 ──
function UploadPane({ data, save, busy, setBusy, resolveName, showToast, label, by }) {
  const [msg, setMsg] = useState([]);
  const run = async (files, kind) => {
    setBusy(true); const notes = [];
    try {
      for (const file of files) {
        const sheets = await readSheets(file);
        if (kind === "status") {
          const r = parseSubjectStatusSheets(sheets, { resolveName });
          const n = Object.keys(r.students).length;
          if (!n) { notes.push(`${file.name}: 과목별 이수 현황을 찾지 못했어요(머리글 '과목명'·'총 수업시수').`); continue; }
          await save(v => ({ ...v, students: { ...v.students, ...r.students } }));
          notes.push(`${file.name}: 학생 ${n}명 과목 현황을 넣었어요.${r.unmatched.length ? ` 이름으로 못 찾은 시트 ${r.unmatched.length}개` : ""}`);
        } else if (kind === "att") {
          let total = 0; let base = "";
          for (const sh of sheets) {
            const r = parseAttendanceRows(sh.rows, { resolveName });
            const ids = Object.keys(r.absences); if (!ids.length) continue;
            total += ids.length; base = r.to > base ? r.to : base;
            await save(v => { const abs = { ...(v.absences || {}) }; ids.forEach(sid => { const kept = Object.fromEntries(Object.entries(abs[sid] || {}).filter(([d, e]) => e.src === "web" && d > (r.to || ""))); abs[sid] = { ...Object.fromEntries(Object.entries(r.absences[sid]).map(([d, e]) => [d, { ...e, src: "neis" }])), ...kept }; }); return { ...v, absences: abs, baseDate: r.to && r.to > (v.baseDate || "") ? r.to : v.baseDate }; });
          }
          notes.push(total ? `${file.name}: 학생 ${total}명 출결을 넣었어요. 나이스 기준일 ${base || "-"}` : `${file.name}: 출결 현황(머리글 '출결일자'·'출결구분')을 찾지 못했어요.`);
        } else {
          const r = parseProgramRows(sheets[0]?.rows || []);
          const n = Object.keys(r).length;
          await save(v => ({ ...v, programs: r }));
          notes.push(`${file.name}: 학생 ${n}명 프로그램 시수를 넣었어요(대상 학생만 계산에 써요).`);
        }
      }
    } catch (e) { notes.push(`읽지 못했어요: ${e.message}`); }
    setBusy(false); setMsg(notes); showToast(notes[notes.length - 1] || "", "success");
  };
  const box = (kind, title, desc) => <label className="up"><Upload size={18} /><b>{title}</b><small>{desc}</small><input type="file" accept=".xlsx,.xls" multiple hidden disabled={busy} onChange={e => { const f = Array.from(e.target.files || []); e.target.value = ""; if (f.length) run(f, kind); }} /></label>;
  return <>
    <div className="ups">
      {box("status", "1. 과목별 이수 현황", "나이스에서 학생마다 내려받은 파일(시트 이름 '2학년 04반 7번_이름'). 여러 개 한 번에 가능. 이 학생들이 대상이 돼요.")}
      {box("att", "2. 개인별 출결 현황", "나이스 '개인별 출결 현황'(기간 끝날 = 기준일). 기준일 다음 날부터는 '출결 입력'에서 입력해요.")}
      {box("prog", "3. 학생별 프로그램 시수", "교수부 파일. 괄호 안 과목은 그 과목에만, 과목이 없는 시수는 모든 과목에 인정 시수로 더해요.")}
    </div>
    {busy && <p className="nil"><Loader2 size={15} className="spin" /> 읽는 중이에요.</p>}
    {msg.length > 0 && <ul className="msg">{msg.map((m, i) => <li key={i}>{m}</li>)}</ul>}
    <div className="row"><b>대상 학생</b><small>나이스 기준일 {data.baseDate ? md(data.baseDate) : "-"} · 올린 사람 {by}</small></div>
    <table className="list"><tbody>{Object.keys(data.students).sort().map(sid => <tr key={sid}><th>{label(sid)}</th><td>과목 {data.students[sid].subjects.length}개 · 출결 {Object.keys(data.absences?.[sid] || {}).length}건 · 프로그램 {data.programs?.[sid] ? `${data.programs[sid].general}+과목별` : "-"}</td><td><button type="button" data-kdn-bare className="x" onClick={() => { if (window.confirm(`${label(sid)} 학생을 대상에서 뺄까요?`)) save(v => { const st = { ...v.students }; delete st[sid]; return { ...v, students: st }; }); }}><X size={14} /> 빼기</button></td></tr>)}</tbody></table>
  </>;
}

const CSS = `
.kpa{display:grid;gap:12px}
.kpa .nil{display:flex;align-items:center;gap:8px;margin:0;padding:16px;border-radius:12px;background:var(--kdn-surface-2,#f3f4f6);color:var(--kdn-ink-soft,#4b5563);font-size:14px}
.kpa .top{display:flex;flex-wrap:wrap;gap:10px}
.kpa .kpi{display:grid;gap:3px;padding:10px 14px;border-radius:14px;background:var(--kdn-surface,#fff);border:1px solid var(--kdn-line,#e5e7eb);min-width:140px}
.kpa .kpi small{font-size:12px;font-weight:800;color:var(--kdn-muted,#6b7280)}.kpa .kpi b{font-size:16px;color:var(--kdn-ink,#111827)}.kpa .kpi.big b{font-size:22px;color:var(--kdn-accent,#ea580c)}
.kpa .kpi select,.kpa .kpi input,.kpa .fld input,.kpa .fld select,.kpa td select{height:32px;border-radius:9px;border:1px solid var(--kdn-line,#d1d5db);background:var(--kdn-surface,#fff);color:var(--kdn-ink,#111827);font:inherit;font-size:13.5px;padding:0 8px}
.kpa .tabs{display:flex;gap:4px;padding:4px;border-radius:12px;background:var(--kdn-surface-2,#f1f3f6);border:1px solid var(--kdn-line,#e5e7eb);width:max-content;max-width:100%;overflow-x:auto}
.kpa .tabs button{height:36px;padding:0 16px;border:0;border-radius:9px;background:transparent;color:var(--kdn-ink-soft,#4b5563);font:inherit;font-size:14px;font-weight:800;cursor:pointer;white-space:nowrap}.kpa .tabs button.on{background:var(--kdn-surface,#fff);color:var(--kdn-ink,#111827);box-shadow:0 1px 3px rgba(15,23,42,.14)}
.kpa .sum{display:flex;flex-wrap:wrap;align-items:center;gap:6px 14px;font-size:13.5px;color:var(--kdn-ink-soft,#4b5563)}.kpa .sum span b{font-size:17px}.kpa .sum .bad b{color:#dc2626}.kpa .sum .mid b{color:#d97706}.kpa .sum small{flex-basis:100%;color:var(--kdn-muted,#6b7280)}.kpa .ck{display:inline-flex;gap:6px;align-items:center;font-weight:700}
.kpa .grid-wrap{overflow:auto;border:1px solid var(--kdn-line,#d1d5db);border-radius:14px;background:var(--kdn-surface,#fff)}
.kpa .grid{border-collapse:separate;border-spacing:0;font-size:13px;min-width:100%}
.kpa .grid th,.kpa .grid td{border-bottom:1px solid var(--kdn-line,#e5e7eb);border-left:1px solid var(--kdn-line,#e5e7eb);padding:7px 8px;text-align:center;white-space:nowrap}
.kpa .grid thead th{position:sticky;top:0;background:var(--kdn-surface-2,#f3f4f6);font-size:12.5px;font-weight:800;color:var(--kdn-ink-soft,#374151)}
.kpa .grid th.st{position:sticky;left:0;z-index:1;text-align:left;background:var(--kdn-surface,#fff);border-left:0}.kpa .grid thead th.st{z-index:2;background:var(--kdn-surface-2,#f3f4f6)}
.kpa .grid td b{display:block;font-size:17px;line-height:1.1}.kpa .grid td small{display:block;font-size:11.5px;color:var(--kdn-muted,#6b7280);margin-top:2px}
.kpa .grid td.c-ok{background:color-mix(in srgb,#16a34a 10%,transparent)}.kpa .grid td.c-ok b{color:#16a34a;font-size:14px}
.kpa .grid td.c-fine b{color:var(--kdn-ink,#111827)}
.kpa .grid td.c-mid{background:color-mix(in srgb,#f59e0b 16%,transparent)}.kpa .grid td.c-mid b{color:#d97706}
.kpa .grid td.c-bad{background:color-mix(in srgb,#dc2626 14%,transparent)}.kpa .grid td.c-bad b{color:#dc2626}
.kpa .grid td.c-na{color:var(--kdn-muted,#9ca3af)}
.kpa .grid.book th span{display:block}.kpa .grid.book th small{display:block;font-weight:700;color:var(--kdn-muted,#6b7280)}
.kpa .grid .chk{width:28px;height:28px;border-radius:8px;border:1.5px solid var(--kdn-line,#cbd5e1);background:var(--kdn-surface,#fff);color:#fff;cursor:pointer;display:inline-grid;place-items:center}.kpa .grid .chk.on{background:#16a34a;border-color:#16a34a}
.kpa .x{display:inline-flex;align-items:center;gap:4px;border:0;background:transparent;color:var(--kdn-muted,#6b7280);cursor:pointer;font:inherit;font-size:12.5px}
.kpa .row{display:flex;flex-wrap:wrap;align-items:flex-end;gap:10px 14px}
.kpa .fld{display:grid;gap:4px;font-size:12px;font-weight:800;color:var(--kdn-muted,#6b7280)}
.kpa .hint{font-size:13px;color:var(--kdn-ink-soft,#4b5563);padding-bottom:6px}
.kpa .list{width:100%;border-collapse:collapse;font-size:13.5px;background:var(--kdn-surface,#fff);border:1px solid var(--kdn-line,#e5e7eb);border-radius:12px;overflow:hidden}
.kpa .list th{text-align:left;padding:8px 12px;white-space:nowrap;width:1%}.kpa .list td{padding:6px 8px;border-top:1px solid var(--kdn-line,#eef0f3)}.kpa .list tr:first-child td{border-top:0}
.kpa .list td>button{height:32px;padding:0 12px;margin-right:4px;border-radius:9px;border:1px solid var(--kdn-line,#d1d5db);background:var(--kdn-surface,#fff);color:var(--kdn-ink,#111827);font:inherit;font-size:13px;font-weight:800;cursor:pointer}
.kpa .list .on.in{background:#16a34a;border-color:#16a34a;color:#fff}.kpa .list .on.abs{background:#dc2626;border-color:#dc2626;color:#fff}.kpa .list select.on.part{border-color:#f59e0b;background:color-mix(in srgb,#f59e0b 14%,var(--kdn-surface,#fff))}
.kpa .legend{display:flex;gap:10px;align-items:center;font-size:12.5px;color:var(--kdn-muted,#6b7280);padding-bottom:6px}.kpa .legend i{display:inline-block;width:12px;height:12px;border-radius:4px;margin-right:3px;vertical-align:-1px}
.kpa .legend .abs,.kpa .d.abs{background:#dc2626;color:#fff}.kpa .legend .part,.kpa .d.part{background:#f59e0b;color:#111}.kpa .legend .ok,.kpa .d.ok{background:#60a5fa;color:#fff}.kpa .legend .off{background:var(--kdn-surface-2,#e5e7eb)}
.kpa .months{display:flex;flex-wrap:wrap;gap:12px}.kpa .month{padding:10px;border-radius:12px;background:var(--kdn-surface,#fff);border:1px solid var(--kdn-line,#e5e7eb)}.kpa .month>b{display:block;margin-bottom:6px;font-size:14px}
.kpa .mg{display:grid;grid-template-columns:repeat(7,30px);gap:3px}.kpa .mg .wd{font-size:11px;text-align:center;color:var(--kdn-muted,#6b7280)}
.kpa .d{height:28px;border-radius:7px;display:grid;place-items:center;font-size:12.5px;font-weight:700;color:var(--kdn-ink,#111827);background:var(--kdn-surface-2,#f3f4f6)}.kpa .d.off{opacity:.35}.kpa .d.fut{background:transparent;border:1px dashed var(--kdn-line,#d1d5db)}.kpa .d.today{outline:2px solid var(--kdn-accent,#ea580c)}.kpa .d.base{box-shadow:inset 0 -3px 0 var(--kdn-ink,#111827)}
.kpa .add{display:flex;flex-wrap:wrap;align-items:flex-end;gap:10px;padding:12px;border-radius:14px;background:var(--kdn-surface-2,#f6f7f9);border:1px solid var(--kdn-line,#e5e7eb)}.kpa .add>b{align-self:center}.kpa .add small{flex-basis:100%;color:var(--kdn-ink-soft,#4b5563)}
.kpa .pbtn{display:inline-flex;align-items:center;gap:6px;height:34px;padding:0 14px;border-radius:10px;border:1px solid var(--kdn-line,#d1d5db);background:var(--kdn-surface,#fff);color:var(--kdn-ink,#111827);font:inherit;font-size:13.5px;font-weight:800;cursor:pointer}.kpa .pbtn.pri{background:var(--kdn-accent,#ea580c);border-color:transparent;color:var(--kdn-accent-ink,#fff)}.kpa .pbtn:disabled{opacity:.45;cursor:not-allowed}
.kpa .ups{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:10px}
.kpa .up{display:grid;gap:6px;padding:14px;border-radius:14px;border:1.5px dashed var(--kdn-line,#cbd5e1);background:var(--kdn-surface,#fff);cursor:pointer}.kpa .up:hover{border-color:var(--kdn-accent,#ea580c)}.kpa .up b{font-size:15px}.kpa .up small{font-size:12.5px;color:var(--kdn-ink-soft,#4b5563);line-height:1.5}
.kpa .msg{margin:0;padding:10px 14px 10px 28px;border-radius:12px;background:var(--kdn-surface-2,#f3f4f6);font-size:13px}
`;
