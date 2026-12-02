// 최성보 '출결·추가학습': 출석 2/3 이수 기준까지 과목별 여유(안전 카운트)를 날마다 세고, 추가학습(예방지도) 출석부를 만들어요.
// 단계: ① 자료 올리기(나이스 과목별 이수 현황·개인별 출결 현황·학생별 프로그램 시수) → ② 현황(학생별 카드)
// → ③ 출결 입력(남은 등교일 표·달력) → ④ 추가학습 출석부(최대 인정 시수만큼 등교한 날로 자동 채우기·인쇄)
import React, { useEffect, useMemo, useState } from "react";
import { ArrowRight, CalendarDays, Check, ChevronLeft, ChevronRight, ClipboardCheck, FileUp, Loader2, Plus, Printer, Shuffle, Trash2, Upload, Wand2, X } from "lucide-react";
import { readStorage, updateStorage } from "./storage.js";
import { schoolYearOf } from "./curriculum.js";
import { parseSubjectStatusSheets, parseAttendanceRows, parseProgramRows, offDaysFrom, schoolDays, subjectStatus, sessionHours, programHours, sameSubject, absenceEffect, isoOf, dateOf, PREVENT_METHODS, guidanceText, pickSessionDates } from "./preventAttendance.js";

const semesterNow = (d = new Date()) => (d.getMonth() + 1 >= 3 && d.getMonth() + 1 <= 7 ? "1" : "2");
const keyOf = (year, sem) => `kd_min_prevent_v1:${year}:${sem}`;
const EMPTY = { baseDate: "", endDate: "", offDays: [], students: {}, absences: {}, programs: {}, sessions: {}, teachers: {}, maxHours: {}, uploads: {} };
const WD = ["일", "월", "화", "수", "목", "금", "토"];
const md = iso => { const d = dateOf(iso); return `${d.getMonth() + 1}/${d.getDate()}(${WD[d.getDay()]})`; };
const creditOf = row => Math.max(1, Math.round((Number(row?.credit) || Number(row?.total) || 16) / 16));
const toneOf = st => (st.status === "fail" ? "bad" : st.status === "ok" ? "ok" : st.safe <= 2 ? "mid" : "fine");

async function readSheets(file) {
  const mod = await import("xlsx"); const XLSX = mod.default?.utils ? mod.default : mod;
  const wb = XLSX.read(await file.arrayBuffer(), { type: "array" });
  return wb.SheetNames.map(name => ({ name, rows: XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, defval: "" }) }));
}

export default function PreventAttendance({ roster = {}, academicCalendar = {}, weeklyOf = null, actor = null, showToast = () => {} }) {
  const year = schoolYearOf(); const [sem, setSem] = useState(semesterNow());
  const key = keyOf(year, sem);
  const [data, setData] = useState(null);
  const [step, setStep] = useState("");
  const today = isoOf(new Date());
  useEffect(() => { let on = true; setData(null); readStorage(key, EMPTY).then(v => { if (!on) return; const d = { ...EMPTY, ...(v || {}) }; setData(d); setStep(s => s || (Object.keys(d.students || {}).length ? "status" : "upload")); }); return () => { on = false; }; }, [key]);
  const save = async (fn, msg) => {
    const result = await updateStorage(key, EMPTY, cur => fn({ ...EMPTY, ...(cur || {}) }));
    if (result?.ok === false) { showToast(result.error || "저장하지 못했어요.", "error"); return false; }
    setData({ ...EMPTY, ...(result?.value || {}) }); if (msg) showToast(msg, "success"); return true;
  };
  const by = actor?.name || actor?.id || "교사";
  const resolveName = useMemo(() => { const map = new Map(); Object.entries(roster || {}).forEach(([sid, s]) => { const n = String(s?.name || "").trim(); if (!n) return; map.set(n, map.has(n) ? "" : sid); }); return n => map.get(String(n || "").trim()) || ""; }, [roster]);

  const off = useMemo(() => offDaysFrom(academicCalendar, data?.offDays || []), [academicCalendar, data?.offDays]);
  const endGuess = useMemo(() => (academicCalendar?.events || []).filter(e => /방학식|종업식/.test(e.label || "")).map(e => e.date).filter(d => d > (data?.baseDate || today)).sort()[0] || "", [academicCalendar, data?.baseDate, today]);
  const endDate = data?.endDate || endGuess;
  const days = useMemo(() => { if (!data?.baseDate || !endDate) return []; const d = dateOf(data.baseDate); d.setDate(d.getDate() + 1); return schoolDays(isoOf(d), endDate, off); }, [data?.baseDate, endDate, off]);
  const leftDays = days.filter(d => d >= today).length;
  const sids = useMemo(() => Object.keys(data?.students || {}).sort(), [data?.students]);
  const weeklyCache = useMemo(() => { const out = {}; if (weeklyOf) sids.forEach(sid => { try { out[sid] = weeklyOf(sid); } catch { out[sid] = null; } }); return out; }, [weeklyOf, sids]);
  const sessionsFor = subject => Object.entries(data?.sessions || {}).filter(([s]) => sameSubject(s, subject)).flatMap(([, list]) => list);
  const statusOf = (sid, row) => {
    const sess = sessionHours(sessionsFor(row.subject), sid).total;
    const prog = programHours(data.programs?.[sid], row.subject);
    const abs = Object.fromEntries(Object.entries(data.absences?.[sid] || {}).filter(([d]) => d > data.baseDate));
    return { ...subjectStatus({ row, days, today, absences: abs, weekly: weeklyCache[sid], extra: prog + sess }), sess, prog };
  };
  const subjects = useMemo(() => { const set = []; sids.forEach(sid => (data.students[sid].subjects || []).forEach(r => { if (!set.some(s => sameSubject(s, r.subject))) set.push(r.subject); })); return set.sort((a, b) => a.localeCompare(b, "ko")); }, [data?.students, sids]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!data) return <div className="kpa"><style>{CSS}</style><p className="nil"><Loader2 size={15} className="spin" /> 불러오는 중이에요.</p></div>;
  const nameOf = sid => data.students[sid]?.name || roster?.[sid]?.name || sid;
  const label = sid => `${Number(sid.slice(1, 3))}-${Number(sid.slice(3, 5))} ${nameOf(sid)}`;
  const all = sids.flatMap(sid => (data.students[sid].subjects || []).map(row => statusOf(sid, row)));
  const failN = all.filter(s => s.status === "fail").length, riskN = all.filter(s => s.status === "possible" && s.safe <= 2).length;
  const sessN = Object.values(data.sessions || {}).reduce((a, l) => a + l.length, 0);
  const cur = step || (sids.length ? "status" : "upload");
  const STEPS = [["upload", "자료 올리기", sids.length ? `학생 ${sids.length}명 · 기준일 ${data.baseDate ? md(data.baseDate) : "-"}` : "나이스 파일 3종"], ["status", "현황 보기", sids.length ? `미도달 ${failN} · 위험 ${riskN}` : "자료를 먼저 올려요"], ["attend", "출결 입력", endDate ? `남은 등교일 ${leftDays}일` : "학기 끝 날짜 필요"], ["book", "추가학습 출석부", `차시 ${sessN}개`]];
  const next = { upload: "status", status: "attend", attend: "book" }[cur];
  const common = { data, save, sids, label, nameOf, statusOf, days, off, today, subjects, endDate, by, showToast, year, sem };

  return <div className="kpa"><style>{CSS}</style>
    <div className="kpa-head">
      <div className="kpa-title"><b>출결·추가학습</b><span>출석 2/3 이수 기준까지 남은 여유를 세고, 등교한 날로 추가학습 출석부를 만들어요.</span></div>
      <div className="kpa-meta">
        <label><span>학기</span><select value={sem} onChange={e => setSem(e.target.value)}><option value="1">{year}학년도 1학기</option><option value="2">{year}학년도 2학기</option></select></label>
        <label><span>마지막 수업일</span><input type="date" value={endDate || ""} onChange={e => save(v => ({ ...v, endDate: e.target.value }))} /></label>
        <div className="big"><span>남은 등교일</span><b>{endDate ? `${leftDays}일` : "-"}</b></div>
      </div>
    </div>
    <nav className="kpa-steps" aria-label="단계">{STEPS.map(([k, l, note], i) => <button key={k} type="button" data-kdn-bare aria-current={cur === k ? "step" : undefined} className={cur === k ? "on" : ""} onClick={() => setStep(k)}><i>{i + 1}</i><span><b>{l}</b><small>{note}</small></span></button>)}</nav>
    {!sids.length && cur !== "upload" && <p className="nil">아직 대상 학생이 없어요. ① 자료 올리기에서 나이스 '과목별 이수 현황'을 올려 주세요.</p>}
    {cur === "upload" && <UploadStep {...common} resolveName={resolveName} />}
    {cur === "status" && sids.length > 0 && <StatusStep {...common} failN={failN} riskN={riskN} leftDays={leftDays} />}
    {cur === "attend" && sids.length > 0 && <AttendStep {...common} />}
    {cur === "book" && sids.length > 0 && <BookStep {...common} sessionsFor={sessionsFor} />}
    {next && (cur === "upload" ? sids.length > 0 : true) && <div className="kpa-next"><button type="button" data-kdn-bare onClick={() => setStep(next)}>다음: {STEPS.find(s => s[0] === next)[1]} <ArrowRight size={15} /></button></div>}
  </div>;
}

// ── ① 자료 올리기: 파일 3종 + 학생별 반영 상태표 ──
function UploadStep({ data, save, sids, label, resolveName, showToast, by }) {
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState("");
  const stamp = kind => ({ [kind]: { at: new Date().toISOString(), by } });
  const run = async (files, kind) => {
    setBusy(kind); const notes = [];
    try {
      for (const file of files) {
        const sheets = await readSheets(file);
        if (kind === "status") {
          const r = parseSubjectStatusSheets(sheets, { resolveName }); const n = Object.keys(r.students).length;
          if (!n) { notes.push(`${file.name}: 과목별 이수 현황(머리글 '과목명'·'총 수업시수')을 찾지 못했어요.`); continue; }
          await save(v => ({ ...v, students: { ...v.students, ...Object.fromEntries(Object.entries(r.students).map(([sid, s]) => [sid, { ...s, uploadedAt: new Date().toISOString() }])) }, uploads: { ...v.uploads, ...stamp("status") } }));
          notes.push(`${file.name}: 학생 ${n}명${r.unmatched.length ? ` (이름으로 못 찾은 시트 ${r.unmatched.length}개)` : ""}`);
        } else if (kind === "att") {
          let n = 0;
          for (const sh of sheets) {
            const r = parseAttendanceRows(sh.rows, { resolveName }); const ids = Object.keys(r.absences); if (!ids.length) continue; n += ids.length;
            await save(v => { const abs = { ...(v.absences || {}) }; const att = { ...(v.attBase || {}) }; ids.forEach(sid => { const kept = Object.fromEntries(Object.entries(abs[sid] || {}).filter(([d, e]) => e.src === "web" && d > (r.to || ""))); abs[sid] = { ...Object.fromEntries(Object.entries(r.absences[sid]).map(([d, e]) => [d, { ...e, src: "neis" }])), ...kept }; att[sid] = r.to || ""; }); return { ...v, absences: abs, attBase: att, baseDate: r.to && r.to > (v.baseDate || "") ? r.to : v.baseDate, attFrom: r.from && (!v.attFrom || r.from < v.attFrom) ? r.from : v.attFrom, uploads: { ...v.uploads, ...stamp("att") } }; });
          }
          notes.push(n ? `${file.name}: 학생 ${n}명 출결` : `${file.name}: 출결 현황(머리글 '출결일자'·'출결구분')을 찾지 못했어요.`);
        } else {
          const r = parseProgramRows(sheets[0]?.rows || []); const n = Object.keys(r).length;
          if (!n) { notes.push(`${file.name}: 학번·프로그램 열을 찾지 못했어요.`); continue; }
          await save(v => ({ ...v, programs: r, uploads: { ...v.uploads, ...stamp("prog") } }));
          notes.push(`${file.name}: 학생 ${n}명 프로그램 시수`);
        }
      }
    } catch (e) { notes.push(`읽지 못했어요: ${e.message}`); }
    setBusy(""); setMsg(notes.join(" · "));
  };
  const up = data.uploads || {};
  const card = (kind, n, title, desc, done) => <label className={`kpa-up${done ? " done" : ""}`}>
    <span className="no">{done ? <Check size={16} /> : n}</span>
    <span className="tx"><b>{title}</b><small>{desc}</small>{done && <em>반영됨 · {new Date(up[kind]?.at || 0).toLocaleDateString("ko-KR")} {up[kind]?.by || ""}</em>}</span>
    <span className="bt">{busy === kind ? <Loader2 size={15} className="spin" /> : <FileUp size={15} />} 파일 고르기</span>
    <input type="file" accept=".xlsx,.xls" multiple hidden disabled={!!busy} onChange={e => { const f = Array.from(e.target.files || []); e.target.value = ""; if (f.length) run(f, kind); }} />
  </label>;
  return <>
    <div className="kpa-ups">
      {card("status", 1, "과목별 이수 현황", "나이스에서 학생마다 내려받은 파일. 여러 개를 한 번에 골라도 돼요. 이 학생들이 대상이에요.", sids.length > 0)}
      {card("att", 2, "개인별 출결 현황", "나이스 '개인별 출결 현황'. 기간 끝날이 기준일이 되고, 그다음 날부터는 ③ 출결 입력에서 이어서 적어요.", !!data.baseDate)}
      {card("prog", 3, "학생별 프로그램 시수", "교수부 파일. 괄호 안 과목은 그 과목에만, 과목이 없는 시수는 모든 과목에 인정 시수로 더해요.", Object.keys(data.programs || {}).length > 0)}
    </div>
    {msg && <p className="kpa-msg">{msg}</p>}
    <div className="kpa-card">
      <div className="kpa-card-h"><b>반영 상태</b><small>학생마다 세 자료가 들어갔는지 확인해요</small></div>
      <div className="kpa-tw"><table className="kpa-table"><thead><tr><th>학생</th><th>과목 이수 현황</th><th>출결 현황</th><th>프로그램 시수</th><th /></tr></thead>
        <tbody>{sids.length ? sids.map(sid => { const s = data.students[sid]; const abs = Object.values(data.absences?.[sid] || {}); const p = data.programs?.[sid];
          return <tr key={sid}><th>{label(sid)}</th>
            <td><span className="pill ok"><Check size={12} /> {s.subjects.length}과목</span></td>
            <td>{abs.length ? <span className="pill ok"><Check size={12} /> {abs.filter(e => absenceEffect(e).whole).length}일 결석 · 기준 {data.attBase?.[sid] ? md(data.attBase[sid]) : md(data.baseDate)}</span> : <span className="pill no">없음</span>}</td>
            <td>{p ? <span className="pill ok"><Check size={12} /> 공통 {p.general}h{Object.keys(p.subj || {}).length ? ` · ${Object.entries(p.subj).map(([k, h]) => `${k} ${h}h`).join(", ")}` : ""}</span> : <span className="pill no">없음(0시간)</span>}</td>
            <td><button type="button" data-kdn-bare className="kpa-x" onClick={() => { if (window.confirm(`${label(sid)} 학생을 대상에서 뺄까요?`)) save(v => { const st = { ...v.students }; delete st[sid]; return { ...v, students: st }; }); }}><X size={13} /> 빼기</button></td></tr>; })
          : <tr><td colSpan={5} className="empty">아직 올린 학생이 없어요.</td></tr>}</tbody></table></div>
    </div>
  </>;
}

// ── ② 현황: 학생마다 카드, 과목은 위험한 순서로 ──
function StatusStep({ data, sids, label, statusOf, failN, riskN, leftDays, year, sem, nameOf }) {
  const [onlyRisk, setOnlyRisk] = useState(false);
  const cards = sids.map(sid => { const list = (data.students[sid].subjects || []).map(row => ({ row, st: statusOf(sid, row) })).sort((a, b) => (a.st.status === "fail" ? -1000 + a.st.safe : a.st.status === "ok" ? 1000 : a.st.safe) - (b.st.status === "fail" ? -1000 + b.st.safe : b.st.status === "ok" ? 1000 : b.st.safe)); return { sid, list, fail: list.filter(x => x.st.status === "fail").length, risk: list.filter(x => x.st.status === "possible" && x.st.safe <= 2).length }; })
    .filter(c => !onlyRisk || c.fail || c.risk);
  return <>
    <div className="kpa-sum">
      <div className={`s${failN ? " bad" : ""}`}><b>{failN}</b><span>미도달 확정 과목</span></div>
      <div className={`s${riskN ? " mid" : ""}`}><b>{riskN}</b><span>위험(결석 여유 2시간 이하)</span></div>
      <div className="s"><b>{leftDays}</b><span>남은 등교일</span></div>
      <div className="tools"><label className="ck"><input type="checkbox" checked={onlyRisk} onChange={e => setOnlyRisk(e.target.checked)} /> 위험한 학생만</label>
        <button type="button" data-kdn-bare className="kpa-btn" onClick={() => printGuides({ cards, label, nameOf, year, sem })}><Printer size={15} /> 학생별 안내문 인쇄</button></div>
    </div>
    <p className="kpa-help">큰 숫자는 <b>앞으로 결석해도 되는 시수</b>예요. 학점당 시수의 2/3 이상(올림) 출석해야 하고, 프로그램·추가학습 인정 시수를 더해서 세요.</p>
    {cards.map(({ sid, list, fail, risk }) => <section key={sid} className="kpa-stu">
      <header><b>{label(sid)}</b>{fail > 0 && <em className="bad">미도달 확정 {fail}</em>}{risk > 0 && <em className="mid">위험 {risk}</em>}{!fail && !risk && <em className="ok">안정</em>}</header>
      <div className="tiles">{list.filter(x => x.st.status !== "ok").map(({ row, st }) => <div key={row.subject} className={`tile ${toneOf(st)}`} title={guidanceText(st)}>
        <span className="sj">{row.subject}</span>
        <span className="num"><small>{st.status === "fail" ? "부족" : "결석 여유"}</small><b>{st.status === "fail" ? st.short : st.safe}</b><small>시간</small></span>
        <span className="bar"><i style={{ width: `${Math.min(100, ((st.att + st.extra) / Math.max(1, st.need)) * 100)}%` }} /></span>
        <small className="sub">{st.status === "fail" ? "미도달 확정" : `남은 수업 ${st.future}`} · 출석 {st.att + st.extra}/{st.need}</small>
      </div>)}</div>
      {list.some(x => x.st.status === "ok") && <div className="oks"><span>충족</span>{list.filter(x => x.st.status === "ok").map(({ row, st }) => <em key={row.subject} title={guidanceText(st)}>{row.subject} <small>{st.att + st.extra}/{st.need}</small></em>)}</div>}
    </section>)}
  </>;
}
function printGuides({ cards, label, year, sem }) {
  const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const w = window.open("", "_blank"); if (!w) return;
  const body = cards.map(({ sid, list }) => `<section><h1>${esc(label(sid))} · ${year}학년도 ${sem}학기 과목별 출석 이수 현황</h1><p class="d">${new Date().toLocaleDateString("ko-KR")} 기준</p>
  <table><thead><tr><th>과목명</th><th>총 수업시수</th><th>필요 출석</th><th>출석(인정 포함)</th><th>남은 수업</th><th>결석 여유</th><th>안내</th></tr></thead><tbody>${list.map(({ row, st }) => `<tr class="${toneOf(st)}"><td>${esc(row.subject)}</td><td>${row.total}${row.credit ? `(${row.credit})` : ""}</td><td>${st.need}</td><td>${st.att + st.extra}</td><td>${st.future}</td><td><b>${st.status === "fail" ? `−${st.short}` : st.status === "ok" ? "충족" : st.safe}</b></td><td class="g">${esc(guidanceText(st))}</td></tr>`).join("")}</tbody></table></section>`).join("");
  w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>학생별 출석 이수 안내</title><style>@page{size:A4;margin:14mm}body{font-family:"Malgun Gothic","Apple SD Gothic Neo",sans-serif;color:#111;font-size:12px}section{page-break-after:always}h1{font-size:17px;margin:0 0 4px}.d{margin:0 0 10px;color:#555}table{border-collapse:collapse;width:100%}th,td{border:1px solid #333;padding:6px 5px;text-align:center}th{background:#eee}td.g{text-align:left}tr.bad td{background:#fde2e2}tr.mid td{background:#fff3d6}tr.ok td{background:#e6f6ea}</style></head><body>${body}<script>window.onload=()=>window.print()</script></body></html>`);
  w.document.close();
}

// ── ③ 출결 입력: 남은 등교일 표(학생 × 날짜) + 고른 학생 큰 달력 ──
const CYCLE = [null, { kind: "미인정결석" }, { kind: "질병결석" }, { kind: "출석인정결석" }];
function AttendStep({ data, save, sids, label, days, off, today, by }) {
  const [sel, setSel] = useState(sids[0]);
  const [pick, setPick] = useState(null); // { sid, iso }
  const setEntry = (sid, iso, entry) => save(v => { const abs = { ...(v.absences || {}) }; const mine = { ...(abs[sid] || {}) }; if (entry) mine[iso] = { ...entry, by, at: new Date().toISOString(), src: "web" }; else delete mine[iso]; abs[sid] = mine; return { ...v, absences: abs }; });
  const cycle = (sid, iso) => { const e = data.absences?.[sid]?.[iso]; const i = e ? CYCLE.findIndex(c => c && c.kind === e.kind) : 0; const nextE = CYCLE[(Math.max(0, i) + 1) % CYCLE.length]; setEntry(sid, iso, nextE ? { ...nextE, periods: [] } : null); };
  const weeks = []; days.forEach(iso => { const d = dateOf(iso); const monday = new Date(d); monday.setDate(d.getDate() - ((d.getDay() + 6) % 7)); const k = isoOf(monday); const w = weeks.find(x => x.k === k); if (w) w.days.push(iso); else weeks.push({ k, days: [iso] }); });
  const mark = e => { if (!e) return ""; const eff = absenceEffect(e); if (/출석인정/.test(e.kind || "")) return "인"; if (eff.whole) return /질병/.test(e.kind) ? "병" : "결"; if (eff.periods.length) return `${eff.periods[0]}~${eff.periods[eff.periods.length - 1]}`; return ""; };
  const cls = e => { if (!e) return ""; const eff = absenceEffect(e); return /출석인정/.test(e.kind || "") ? "ack" : eff.whole ? "abs" : eff.periods.length ? "part" : ""; };
  return <>
    <p className="kpa-help">기준일 다음 날부터 마지막 수업일까지의 <b>등교일</b>이에요. 칸을 누를 때마다 <b>등교 → 미인정결석 → 질병결석 → 출석인정 → 등교</b> 순서로 바뀌어요. 지각·조퇴는 아래 달력에서 날짜를 눌러 교시를 골라요. 앞으로의 날은 미리 적을 수 없어요.</p>
    <div className="kpa-card scroll">
      <table className="kpa-att"><thead>
        <tr><th rowSpan={2} className="st">학생</th>{weeks.map(w => <th key={w.k} colSpan={w.days.length} className="wk">{md(w.days[0]).split("(")[0]} 주</th>)}<th rowSpan={2}>결석</th></tr>
        <tr>{days.map(iso => <th key={iso} className={iso === today ? "today" : ""}>{dateOf(iso).getDate()}<small>{WD[dateOf(iso).getDay()]}</small></th>)}</tr></thead>
        <tbody>{sids.map(sid => { const abs = data.absences?.[sid] || {}; const n = days.filter(iso => absenceEffect(abs[iso]).whole && !/출석인정/.test(abs[iso]?.kind || "")).length;
          return <tr key={sid}><th className="st"><button type="button" data-kdn-bare className={sel === sid ? "on" : ""} onClick={() => setSel(sid)}>{label(sid)}</button></th>
            {days.map(iso => { const e = abs[iso]; const future = iso > today; return <td key={iso} className={`${cls(e)}${future ? " fut" : ""}${iso === today ? " today" : ""}`}><button type="button" data-kdn-bare disabled={future} title={`${md(iso)} ${e?.kind || (future ? "아직" : "등교")}`} onClick={() => cycle(sid, iso)}>{mark(e) || (future ? "" : "·")}</button></td>; })}
            <td className="n"><b>{n}</b></td></tr>; })}</tbody></table>
    </div>
    <div className="kpa-legend"><span><i className="abs" />결석(결·병)</span><span><i className="part" />지각·조퇴(교시)</span><span><i className="ack" />출석인정</span><span><i className="fut" />앞으로</span></div>
    <BigCalendar sid={sel} sids={sids} setSel={setSel} label={label} data={data} days={days} off={off} today={today} onPick={iso => setPick({ sid: sel, iso })} />
    {pick && <DayEditor pick={pick} label={label} entry={data.absences?.[pick.sid]?.[pick.iso]} onClose={() => setPick(null)} onSave={entry => { setEntry(pick.sid, pick.iso, entry); setPick(null); }} />}
  </>;
}
function BigCalendar({ sid, sids, setSel, label, data, days, off, today, onPick }) {
  const abs = data.absences?.[sid] || {};
  const [month, setMonth] = useState(() => { const d = dateOf(today); return new Date(d.getFullYear(), d.getMonth(), 1); });
  const editable = new Set(days.filter(d => d <= today));
  const cells = []; for (let i = 0; i < month.getDay(); i++) cells.push(null); for (let d = new Date(month); d.getMonth() === month.getMonth(); d.setDate(d.getDate() + 1)) cells.push(isoOf(d));
  const list = Object.entries(abs).filter(([, e]) => absenceEffect(e).whole || absenceEffect(e).periods.length || /출석인정/.test(e.kind || "")).sort(([a], [b]) => b.localeCompare(a));
  const monthAbs = list.filter(([iso]) => iso.startsWith(isoOf(month).slice(0, 7)));
  return <div className="kpa-cal">
    <div className="kpa-cal-main">
      <div className="h"><select value={sid} onChange={e => setSel(e.target.value)}>{sids.map(s => <option key={s} value={s}>{label(s)}</option>)}</select>
        <span className="nav"><button type="button" data-kdn-bare onClick={() => setMonth(m => new Date(m.getFullYear(), m.getMonth() - 1, 1))}><ChevronLeft size={16} /></button><b>{month.getFullYear()}년 {month.getMonth() + 1}월</b><button type="button" data-kdn-bare onClick={() => setMonth(m => new Date(m.getFullYear(), m.getMonth() + 1, 1))}><ChevronRight size={16} /></button></span>
        <small>이번 달 결석·지각 {monthAbs.length}건</small></div>
      <div className="g">{WD.map((w, i) => <span key={w} className={`wd${i === 0 || i === 6 ? " we" : ""}`}>{w}</span>)}{cells.map((iso, i) => { if (!iso) return <span key={i} />; const e = abs[iso]; const eff = absenceEffect(e); const w = dateOf(iso).getDay(); const weekend = w === 0 || w === 6; const isOff = weekend || off.has(iso);
        const c = e ? (/출석인정/.test(e.kind || "") ? "ack" : eff.whole ? "abs" : eff.periods.length ? "part" : "") : isOff ? "off" : iso > today ? "fut" : "";
        return <button key={iso} type="button" data-kdn-bare disabled={!editable.has(iso)} className={`day ${c}${weekend ? " wkend" : ""}${iso === today ? " today" : ""}${iso === data.baseDate ? " base" : ""}`} onClick={() => onPick(iso)} title={e ? `${e.kind}${e.reason ? ` · ${e.reason}` : ""}` : ""}>
          <b>{dateOf(iso).getDate()}</b><small>{e ? (eff.periods.length && !eff.whole ? `${e.kind?.replace(/지각|조퇴|결과/, m => m) || ""} ${eff.periods.join(",")}교시` : e.kind) : isOff && !weekend ? "휴업일" : iso === data.baseDate ? "나이스 기준일" : ""}</small></button>; })}</div>
    </div>
    <aside className="kpa-cal-side"><b>결석·지각 기록 {list.length}건</b><ul>{list.slice(0, 40).map(([iso, e]) => <li key={iso}><span>{md(iso)}</span><em className={/출석인정/.test(e.kind || "") ? "ack" : absenceEffect(e).whole ? "abs" : "part"}>{e.kind}{absenceEffect(e).periods.length && !absenceEffect(e).whole ? ` ${absenceEffect(e).periods.join(",")}교시` : ""}</em><small>{e.src === "web" ? "홈페이지" : "나이스"}</small></li>)}</ul></aside>
  </div>;
}
function DayEditor({ pick, label, entry, onClose, onSave }) {
  const [kind, setKind] = useState(entry?.kind || "등교");
  const [periods, setPeriods] = useState(entry?.periods || []);
  const partial = /지각|조퇴|결과/.test(kind);
  return <div className="kpa-modal" role="dialog" aria-label="출결 고치기" onClick={e => { if (e.target === e.currentTarget) onClose(); }}><div className="box">
    <header><b>{label(pick.sid)} · {md(pick.iso)}</b><button type="button" data-kdn-bare onClick={onClose}><X size={16} /></button></header>
    <div className="opts">{["등교", "미인정결석", "질병결석", "기타결석", "출석인정결석", "미인정지각", "질병지각", "미인정조퇴", "질병조퇴", "미인정결과"].map(k => <button key={k} type="button" data-kdn-bare className={kind === k ? "on" : ""} onClick={() => setKind(k)}>{k}</button>)}</div>
    {partial && <div className="per"><span>빠진 교시</span>{[1, 2, 3, 4, 5, 6, 7].map(p => <button key={p} type="button" data-kdn-bare className={periods.includes(p) ? "on" : ""} onClick={() => setPeriods(v => (v.includes(p) ? v.filter(x => x !== p) : [...v, p].sort()))}>{p}</button>)}</div>}
    <footer><button type="button" data-kdn-bare className="kpa-btn" onClick={onClose}>취소</button><button type="button" data-kdn-bare className="kpa-btn pri" onClick={() => onSave(kind === "등교" ? null : { kind, periods: partial ? periods : [] })}>저장</button></footer>
  </div></div>;
}

// ── ④ 추가학습 출석부: 과목별 최대 인정 시수만큼 등교한 날로 자동 채우기, 직접 더하기, 인쇄 ──
function BookStep({ data, save, sids, label, nameOf, statusOf, days, off, today, subjects, year, sem }) {
  const [subject, setSubject] = useState(subjects[0] || "");
  const takers = sids.filter(sid => (data.students[sid].subjects || []).some(r => sameSubject(r.subject, subject)));
  const rowOf = sid => (data.students[sid].subjects || []).find(r => sameSubject(r.subject, subject));
  const sessions = data.sessions?.[subject] || [];
  const credit = creditOf(rowOf(takers[0]));
  const maxH = Number(data.maxHours?.[subject]) || credit * 3;
  const [opt, setOpt] = useState({ mode: "order", method: "번갈아", from: "", to: "" });
  const [form, setForm] = useState({ date: today, method: PREVENT_METHODS[0], hours: 1 });
  const absentOn = (sid, iso) => absenceEffect(data.absences?.[sid]?.[iso]).whole;
  const isSchool = iso => { const w = dateOf(iso).getDay(); return w !== 0 && w !== 6 && !off.has(iso); };
  const setSessions = fn => save(v => ({ ...v, sessions: { ...(v.sessions || {}), [subject]: fn(v.sessions?.[subject] || []) } }));
  const teacher = data.teachers?.[subject] || rowOf(takers[0])?.teacher || "";
  // 학생마다 더 인정받을 수 있는 시수: 최대 − 프로그램 − 이미 받은 추가학습
  const room = sid => Math.max(0, maxH - programHours(data.programs?.[sid], subject) - sessionHours(sessions, sid).total);
  const autoFill = () => {
    const need = Math.max(0, ...takers.map(room));
    if (!need) { window.alert("모든 학생이 최대 인정 시수를 이미 채웠어요."); return; }
    // 미래 날짜는 쓰지 않아요. 먼저 나이스 출결 파일 기간 안에서 고르고, 모자라면 기준일 다음 날~오늘에서 더 골라요.
    const inRange = iso => iso <= today && (!opt.from || iso >= opt.from) && (!opt.to || iso <= opt.to);
    const excelDays = data.attFrom && data.baseDate ? schoolDays(data.attFrom, data.baseDate, off).filter(inRange) : [];
    const laterDays = days.filter(inRange);
    const used = sessions.map(s => s.date); const seed = Date.now() % 100000;
    const first = pickSessionDates({ days: excelDays, sids: takers, absences: data.absences, used, count: need, mode: opt.mode, need: "any", seed });
    const second = first.length < need ? pickSessionDates({ days: laterDays, sids: takers, absences: data.absences, used: [...used, ...first], count: need - first.length, mode: opt.mode, need: "any", seed: seed + 7 }) : [];
    const dates = [...first, ...second].sort();
    if (!dates.length) { window.alert("고를 수 있는 등교일이 없어요. 기간을 넓혀 주세요(오늘 이후 날짜는 쓰지 않아요)."); return; }
    const methods = opt.method === "번갈아" ? PREVENT_METHODS.filter(m => m !== "정서지원") : [opt.method];
    const left = Object.fromEntries(takers.map(sid => [sid, room(sid)]));
    const added = dates.map((iso, i) => { const attend = {}; takers.forEach(sid => { if (left[sid] > 0 && !absentOn(sid, iso)) { attend[sid] = true; left[sid] -= 1; } }); return { id: `s${Date.now().toString(36)}${i}`, date: iso, method: methods[i % methods.length], hours: 1, attend, auto: true }; }).filter(s => Object.keys(s.attend).length);
    setSessions(list => [...list, ...added].sort((a, b) => a.date.localeCompare(b.date)));
    window.setTimeout(() => window.alert(`${added.length}차시를 등교한 날로 채웠어요.${dates.length < need ? ` (등교일이 모자라 ${need}차시 중 ${dates.length}차시만)` : ""}`), 50);
  };
  const add = () => { if (!isSchool(form.date) || form.date > today) return; const attend = Object.fromEntries(takers.filter(sid => !absentOn(sid, form.date)).map(sid => [sid, true])); setSessions(list => [...list, { id: `s${Date.now().toString(36)}`, ...form, hours: Number(form.hours) || 1, attend }].sort((a, b) => a.date.localeCompare(b.date))); };
  const toggle = (id, sid) => setSessions(list => list.map(s => (s.id === id ? { ...s, attend: { ...s.attend, [sid]: !s.attend?.[sid] } } : s)));
  const remove = id => setSessions(list => list.filter(s => s.id !== id));
  return <>
    <div className="kpa-card">
      <div className="kpa-row">
        <label className="fld"><span>과목</span><select value={subject} onChange={e => setSubject(e.target.value)}>{subjects.map(s => <option key={s}>{s}</option>)}</select></label>
        <label className="fld"><span>담당교사</span><input value={teacher} placeholder="이름" onChange={e => save(v => ({ ...v, teachers: { ...(v.teachers || {}), [subject]: e.target.value } }))} /></label>
        <label className="fld"><span>최대 인정 시수</span><input type="number" min="0" value={maxH} onChange={e => save(v => ({ ...v, maxHours: { ...(v.maxHours || {}), [subject]: Number(e.target.value) || 0 } }))} style={{ width: 80 }} /></label>
        <small className="hint">기본은 {credit}학점 × 3 = {credit * 3}시간이에요. 학교 기준에 맞게 바꿔 주세요(프로그램 시수 포함).</small>
        <button type="button" data-kdn-bare className="kpa-btn" style={{ marginLeft: "auto" }} onClick={() => printBook({ year, sem, subject, teacher, sessions, takers, nameOf, data, credit })}><Printer size={15} /> 출석부·총괄표 인쇄</button>
      </div>
    </div>
    <div className="kpa-auto">
      <div className="t"><Wand2 size={17} /><b>최대 인정 시수만큼 자동 채우기</b><small>학생마다 남은 인정 시수(최대 − 프로그램 − 받은 추가학습)만큼, 결석하지 않은 등교일에 1시간씩 채워요. 나이스 출결 파일 기간{data.attFrom && data.baseDate ? `(${md(data.attFrom)}~${md(data.baseDate)})` : ""} 안의 날짜를 먼저 쓰고, 오늘 이후 날짜는 넣지 않아요.</small></div>
      <div className="kpa-row">
        <label className="fld"><span>날짜 고르기</span><select value={opt.mode} onChange={e => setOpt(o => ({ ...o, mode: e.target.value }))}><option value="order">앞에서부터 순서대로</option><option value="random">무작위</option></select></label>
        <label className="fld"><span>운영방법</span><select value={opt.method} onChange={e => setOpt(o => ({ ...o, method: e.target.value }))}><option value="번갈아">보충과제·온라인 번갈아</option>{PREVENT_METHODS.map(m => <option key={m}>{m}</option>)}</select></label>
        <label className="fld"><span>기간 시작</span><input type="date" value={opt.from} onChange={e => setOpt(o => ({ ...o, from: e.target.value }))} /></label>
        <label className="fld"><span>기간 끝</span><input type="date" value={opt.to} onChange={e => setOpt(o => ({ ...o, to: e.target.value }))} /></label>
        <button type="button" data-kdn-bare className="kpa-btn pri" onClick={autoFill}>{opt.mode === "random" ? <Shuffle size={15} /> : <CalendarDays size={15} />} 자동 채우기</button>
      </div>
    </div>
    <div className="kpa-row add">
      <b>직접 더하기</b>
      <label className="fld"><span>날짜</span><input type="date" max={today} value={form.date} onChange={e => setForm(f => ({ ...f, date: e.target.value }))} /></label>
      <label className="fld"><span>운영방법</span><select value={form.method} onChange={e => setForm(f => ({ ...f, method: e.target.value }))}>{PREVENT_METHODS.map(m => <option key={m}>{m}</option>)}</select></label>
      <label className="fld"><span>시수</span><input type="number" min="1" max="8" value={form.hours} onChange={e => setForm(f => ({ ...f, hours: e.target.value }))} style={{ width: 64 }} /></label>
      <button type="button" data-kdn-bare className="kpa-btn" disabled={!isSchool(form.date) || form.date > today} onClick={add}><Plus size={15} /> 더하기</button>
      {sessions.length > 0 && <button type="button" data-kdn-bare className="kpa-x" onClick={() => { if (window.confirm(`${subject} 차시 ${sessions.length}개를 모두 지울까요?`)) setSessions(() => []); }}><Trash2 size={13} /> 모두 지우기</button>}
    </div>
    <div className="kpa-card scroll">
      <table className="kpa-book"><thead><tr><th className="st">학생</th>{sessions.map((s, i) => <th key={s.id}><b>{i + 1}</b><small>{md(s.date)}</small><small>{s.method}{s.hours > 1 ? ` ${s.hours}h` : ""}</small><button type="button" data-kdn-bare className="del" onClick={() => remove(s.id)} title="이 차시 지우기"><X size={11} /></button></th>)}<th>추가학습</th><th>프로그램</th><th>남은 인정</th><th>현황</th></tr></thead>
        <tbody>{takers.map(sid => { const st = statusOf(sid, rowOf(sid)); const h = sessionHours(sessions, sid);
          return <tr key={sid}><th className="st">{label(sid)}</th>{sessions.map(s => { const abs = absentOn(sid, s.date); return <td key={s.id} className={abs ? "absd" : ""}>{abs ? <small>결석</small> : <button type="button" data-kdn-bare className={`chk${s.attend?.[sid] ? " on" : ""}`} onClick={() => toggle(s.id, sid)}>{s.attend?.[sid] ? <Check size={13} /> : ""}</button>}</td>; })}
            <td><b>{h.total}</b></td><td>{programHours(data.programs?.[sid], subject)}</td><td>{room(sid)}</td><td className={`st-${toneOf(st)}`}><b>{st.status === "fail" ? `−${st.short}` : st.status === "ok" ? "충족" : st.safe}</b></td></tr>; })}</tbody></table>
      {!sessions.length && <p className="empty"><ClipboardCheck size={16} /> 아직 차시가 없어요. 위의 '자동 채우기'를 눌러 보세요.</p>}
    </div>
  </>;
}

function printBook({ year, sem, subject, teacher, sessions, takers, nameOf, data, credit }) {
  const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const n = Math.max(12, sessions.length);
  const col = i => sessions[i];
  const sumBy = m => sessions.filter(s => s.method === m).reduce((a, s) => a + (Number(s.hours) || 0), 0);
  const rowsHtml = takers.map((sid, k) => `<tr><td>${k + 1}</td><td>${sid}</td><td class="nm">${esc(nameOf(sid))}</td>${Array.from({ length: n }, (_, i) => `<td>${col(i) ? (col(i).attend?.[sid] ? col(i).hours : (absenceEffect(data.absences?.[sid]?.[col(i).date]).whole ? "결" : "0")) : ""}</td>`).join("")}<td><b>${sessionHours(sessions, sid).total}</b></td></tr>`).join("");
  const sum = takers.map((sid, k) => { const h = sessionHours(sessions, sid); const prog = programHours(data.programs?.[sid], subject); return `<tr><td>${k + 1}</td><td>${sid}</td><td class="nm">${esc(nameOf(sid))}</td><td>${prog + h["정서지원"]}</td><td>${h["보충과제"]}</td><td>${h["온라인 콘텐츠"]}</td><td><b>${prog + h.total}</b></td></tr>`; }).join("");
  const w = window.open("", "_blank"); if (!w) return;
  w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${esc(subject)} 추가학습 출석부</title><style>
  @page{size:A4 landscape;margin:12mm}body{font-family:"Malgun Gothic","Apple SD Gothic Neo",sans-serif;color:#111;font-size:11.5px}h1{text-align:center;font-size:20px;margin:0 0 6px}.t{text-align:right;margin:0 0 10px;font-size:13px}
  table{border-collapse:collapse;width:100%;margin-bottom:14px}th,td{border:1px solid #333;padding:4px 3px;text-align:center}th{background:#eee}.nm{min-width:60px}.info td,.info th{padding:6px}.pb{page-break-before:always}</style></head><body>
  <h1>${year}학년도 ${sem}학기 ( ${esc(subject)} ) 추가학습 출석부</h1><p class="t">담당교사 : ${esc(teacher) || "&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;"} (인)</p>
  <table class="info"><tr><th>학점</th><th>구분</th><th>정서적 지원 프로그램(학년 공통)</th><th>보충과제 부여</th><th>온라인 콘텐츠 수강</th></tr><tr><td>${credit || ""}</td><th>시수</th><td>${sumBy("정서지원") || ""}</td><td>${sumBy("보충과제") || ""}</td><td>${sumBy("온라인 콘텐츠") || ""}</td></tr></table>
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

const CSS = `
.kpa{--ka:var(--kdn-accent,#ea580c);--kl:var(--kdn-line,#e5e7eb);--ks:var(--kdn-surface,#fff);--ks2:var(--kdn-surface-2,#f4f5f7);--ki:var(--kdn-ink,#111827);--kis:var(--kdn-ink-soft,#4b5563);--km:var(--kdn-muted,#6b7280);
  --bad:#dc2626;--bad-bg:color-mix(in srgb,#dc2626 9%,var(--ks));--mid:#c2410c;--mid-bg:color-mix(in srgb,#f59e0b 12%,var(--ks));--good:#15803d;--good-bg:color-mix(in srgb,#16a34a 10%,var(--ks));--info:#2563eb;
  display:grid;grid-template-columns:minmax(0,1fr);gap:16px;min-width:0;max-width:100%;font-size:14px;line-height:1.5;color:var(--ki);font-variant-numeric:tabular-nums;letter-spacing:-.005em}
[data-kd-ui="dark"] .kpa,.dark .kpa{--bad:#f87171;--mid:#fbbf24;--good:#4ade80;--info:#60a5fa}
.kpa b{font-weight:800}
.kpa .nil{display:flex;align-items:center;gap:8px;margin:0;padding:16px;border-radius:12px;background:var(--ks2);color:var(--kis)}
.kpa-head{display:flex;flex-wrap:wrap;align-items:flex-end;justify-content:space-between;gap:12px 16px}
.kpa-title{display:grid;gap:4px;min-width:0}.kpa-title b{font-size:20px;letter-spacing:-.02em}.kpa-title span{font-size:13px;color:var(--kis)}
.kpa-meta{display:flex;flex-wrap:wrap;gap:8px;align-items:stretch}
.kpa-meta label,.kpa-meta .big{display:grid;gap:4px;align-content:start;padding:8px 12px;border-radius:12px;background:var(--ks);border:1px solid var(--kl)}
.kpa-meta span{font-size:12px;font-weight:700;color:var(--km)}.kpa-meta .big b{font-size:24px;line-height:34px;color:var(--ka)}
.kpa select,.kpa input[type=date],.kpa input[type=number],.kpa input:not([type]){height:34px;border-radius:8px;border:1px solid var(--kl);background:var(--ks);color:var(--ki);font:inherit;font-size:13px;padding:0 8px;min-width:0}
.kpa select:focus-visible,.kpa input:focus-visible,.kpa button:focus-visible{outline:2px solid var(--ka);outline-offset:1px}
.kpa-steps{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));border:1px solid var(--kl);border-radius:14px;overflow:hidden;background:var(--ks)}
.kpa-steps button{position:relative;display:flex;align-items:center;gap:10px;min-width:0;padding:12px 14px;border:0;border-left:1px solid var(--kl);background:transparent;color:var(--kis);font:inherit;text-align:left;cursor:pointer;transition:background .15s}
.kpa-steps button:first-child{border-left:0}.kpa-steps button:hover{background:var(--ks2)}
.kpa-steps i{flex:none;width:26px;height:26px;border-radius:99px;display:grid;place-items:center;font-style:normal;font-weight:800;font-size:13px;background:var(--ks2);color:var(--km);border:1px solid var(--kl)}
.kpa-steps span{display:grid;gap:1px;min-width:0}.kpa-steps b{font-size:14px;color:var(--ki)}.kpa-steps small{font-size:12px;color:var(--km);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.kpa-steps button.on{background:color-mix(in srgb,var(--ka) 8%,var(--ks));box-shadow:inset 0 -3px 0 var(--ka)}.kpa-steps button.on i{background:var(--ka);border-color:var(--ka);color:#fff}.kpa-steps button.on b{color:var(--ka)}
.kpa-next{display:flex;justify-content:flex-end;padding-right:72px}
.kpa-next button{display:inline-flex;align-items:center;gap:6px;height:38px;padding:0 16px;border-radius:10px;border:1px solid var(--ka);background:var(--ks);color:var(--ka);font:inherit;font-size:14px;font-weight:800;cursor:pointer}
.kpa-help{margin:0;font-size:13px;line-height:1.6;color:var(--kis)}.kpa-help b{color:var(--ki)}
.kpa-card{border:1px solid var(--kl);border-radius:14px;background:var(--ks);padding:14px 16px}.kpa-card.scroll{overflow:auto;padding:0}
.kpa-card-h{display:flex;flex-wrap:wrap;gap:4px 10px;align-items:baseline;margin-bottom:10px}.kpa-card-h b{font-size:16px}.kpa-card-h small{color:var(--km);font-size:13px}
.kpa-ups{display:grid;grid-template-columns:repeat(auto-fit,minmax(250px,1fr));gap:10px}
.kpa-up{display:grid;grid-template-columns:auto 1fr;gap:8px 12px;padding:14px 16px;border-radius:14px;border:1.5px dashed var(--kl);background:var(--ks);cursor:pointer;transition:border-color .15s}
.kpa-up:hover{border-color:var(--ka)}.kpa-up .no{grid-row:span 2;width:28px;height:28px;border-radius:99px;display:grid;place-items:center;font-weight:800;font-size:13px;background:var(--ks2);color:var(--kis)}
.kpa-up .tx{display:grid;gap:4px}.kpa-up .tx b{font-size:15px}.kpa-up .tx small{font-size:13px;line-height:1.55;color:var(--kis)}.kpa-up .tx em{font-style:normal;font-size:12px;font-weight:700;color:var(--good)}
.kpa-up .bt{justify-self:start;display:inline-flex;align-items:center;gap:6px;height:32px;padding:0 12px;border-radius:8px;border:1px solid var(--kl);background:var(--ks);font-size:13px;font-weight:700}
.kpa-up.done{border-style:solid;border-color:color-mix(in srgb,var(--good) 40%,var(--kl))}.kpa-up.done .no{background:var(--good);color:#fff}
.kpa-msg{margin:0;padding:8px 12px;border-radius:10px;background:var(--ks2);font-size:13px;color:var(--kis)}
.kpa-tw{overflow-x:auto;margin:0 -4px;padding:0 4px}.kpa .kpa-table{width:100%;border-collapse:collapse;font-size:13px}
.kpa .kpa-table th,.kpa .kpa-table td{padding:10px 12px;border:0;border-top:1px solid var(--kl);text-align:left;background:transparent;vertical-align:middle;font-weight:500}
.kpa .kpa-table thead th{border-top:0;font-size:12px;font-weight:700;color:var(--km);background:var(--ks2)}
.kpa .kpa-table tbody th{font-weight:800;white-space:nowrap}.kpa .kpa-table :is(th,td){text-align:left!important}.kpa .kpa-table td:last-child{width:1%;text-align:right!important}.kpa .kpa-table .empty{text-align:center;color:var(--km)}
.kpa .pill{display:inline-flex;align-items:center;gap:4px;padding:3px 10px;border-radius:99px;font-size:12px;font-weight:700;white-space:nowrap}.kpa .pill.ok{background:var(--good-bg);color:var(--good)}.kpa .pill.no{background:var(--ks2);color:var(--km)}
.kpa-x{display:inline-flex;align-items:center;gap:4px;border:0;background:transparent;color:var(--km);cursor:pointer;font:inherit;font-size:13px;white-space:nowrap}.kpa-x:hover{color:var(--bad)}
.kpa-btn{display:inline-flex;align-items:center;gap:6px;height:36px;padding:0 14px;border-radius:10px;border:1px solid var(--kl);background:var(--ks);color:var(--ki);font:inherit;font-size:13px;font-weight:700;cursor:pointer;white-space:nowrap}.kpa-btn:hover{border-color:var(--ka)}
.kpa-btn.pri{background:var(--ka);border-color:var(--ka);color:#fff}.kpa-btn:disabled{opacity:.45;cursor:not-allowed}
.kpa-sum{display:flex;flex-wrap:wrap;gap:8px;align-items:stretch}.kpa-sum .s{display:grid;gap:2px;min-width:120px;padding:10px 14px;border-radius:12px;background:var(--ks);border:1px solid var(--kl)}
.kpa-sum .s b{font-size:24px;line-height:1.15}.kpa-sum .s span{font-size:12px;color:var(--km);font-weight:700}
.kpa-sum .s.bad{border-color:color-mix(in srgb,var(--bad) 35%,var(--kl))}.kpa-sum .s.bad b{color:var(--bad)}.kpa-sum .s.mid{border-color:color-mix(in srgb,var(--mid) 35%,var(--kl))}.kpa-sum .s.mid b{color:var(--mid)}
.kpa-sum .tools{margin-left:auto;display:flex;flex-wrap:wrap;gap:10px;align-items:center}.kpa .ck{display:inline-flex;gap:6px;align-items:center;font-size:13px;font-weight:700;color:var(--kis)}
.kpa-stu{border:1px solid var(--kl);border-radius:14px;background:var(--ks);padding:14px 16px;display:grid;gap:10px}
.kpa-stu header{display:flex;align-items:center;gap:8px}.kpa-stu header b{font-size:16px}.kpa-stu header em{font-style:normal;padding:2px 9px;border-radius:99px;font-size:12px;font-weight:700}
.kpa-stu header em.bad{background:var(--bad-bg);color:var(--bad)}.kpa-stu header em.mid{background:var(--mid-bg);color:var(--mid)}.kpa-stu header em.ok{background:var(--good-bg);color:var(--good)}
.kpa-stu .tiles{display:grid;grid-template-columns:repeat(auto-fill,minmax(190px,1fr));gap:8px}.kpa-stu .tiles:empty{display:none}
.kpa-stu .tile{display:grid;gap:4px;padding:10px 12px;border-radius:12px;border:1px solid var(--kl);background:var(--ks)}
.kpa-stu .tile .sj{font-size:13px;font-weight:700;color:var(--kis);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.kpa-stu .tile .num{display:flex;align-items:baseline;gap:4px}.kpa-stu .tile .num b{font-size:26px;line-height:1.1;color:var(--c)}.kpa-stu .tile .num small{font-size:12px;color:var(--km);font-weight:700}
.kpa-stu .tile .bar{height:4px;border-radius:99px;background:var(--ks2);overflow:hidden}.kpa-stu .tile .bar i{display:block;height:100%;background:var(--c)}
.kpa-stu .tile .sub{font-size:12px;color:var(--km);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.kpa-stu .tile.fine{--c:var(--info)}.kpa-stu .tile.mid{--c:var(--mid);background:var(--mid-bg);border-color:color-mix(in srgb,var(--mid) 35%,var(--kl))}.kpa-stu .tile.bad{--c:var(--bad);background:var(--bad-bg);border-color:color-mix(in srgb,var(--bad) 40%,var(--kl))}
.kpa-stu .oks{display:flex;flex-wrap:wrap;align-items:center;gap:6px}.kpa-stu .oks>span{font-size:12px;font-weight:800;color:var(--good);margin-right:2px}
.kpa-stu .oks em{font-style:normal;font-size:12px;font-weight:700;padding:3px 9px;border-radius:99px;background:var(--ks2);color:var(--kis)}.kpa-stu .oks em small{color:var(--km);font-weight:600}
.kpa .kpa-att{border-collapse:separate;border-spacing:0;font-size:12px}
.kpa .kpa-att th,.kpa .kpa-att td{border:0;border-bottom:1px solid var(--kl);border-left:1px solid var(--kl);text-align:center;padding:0;background:var(--ks)}
.kpa .kpa-att thead th{background:var(--ks2);padding:4px 2px;font-weight:700;color:var(--kis);min-width:30px}.kpa .kpa-att thead th small{display:block;font-size:11px;color:var(--km);font-weight:600}
.kpa .kpa-att thead th.wk{font-size:12px;color:var(--ki)}
.kpa .kpa-att th.st{position:sticky;left:0;z-index:1;text-align:left;border-left:0;padding:0 6px;white-space:nowrap;background:var(--ks)}.kpa .kpa-att thead th.st{background:var(--ks2)}
.kpa .kpa-att th.st button{border:0;background:transparent;font:inherit;font-size:13px;font-weight:700;color:var(--ki);cursor:pointer;padding:6px 8px;border-radius:7px}.kpa .kpa-att th.st button.on{background:color-mix(in srgb,var(--ka) 14%,transparent);color:var(--ka)}
.kpa .kpa-att td button{width:30px;height:34px;border:0;background:transparent;font:inherit;font-size:12px;font-weight:800;color:var(--km);cursor:pointer}.kpa .kpa-att td button:not(:disabled):hover{background:var(--ks2)}
.kpa .kpa-att td.abs button{background:var(--bad);color:#fff}.kpa .kpa-att td.part button{background:#f59e0b;color:#111}.kpa .kpa-att td.ack button{background:#60a5fa;color:#fff}
.kpa .kpa-att td.fut button{background:repeating-linear-gradient(135deg,transparent 0 4px,color-mix(in srgb,var(--ki) 6%,transparent) 4px 8px);cursor:default}
.kpa .kpa-att .today{box-shadow:inset 0 0 0 2px var(--ka)}.kpa .kpa-att td.n{padding:0 10px}.kpa .kpa-att td.n b{color:var(--bad)}
.kpa-legend{display:flex;flex-wrap:wrap;gap:6px 14px;font-size:12px;color:var(--kis)}.kpa-legend i{display:inline-block;width:12px;height:12px;border-radius:4px;margin-right:5px;vertical-align:-1px}
.kpa-legend .abs{background:var(--bad)}.kpa-legend .part{background:#f59e0b}.kpa-legend .ack{background:#60a5fa}.kpa-legend .fut{background:repeating-linear-gradient(135deg,transparent 0 3px,var(--kl) 3px 6px);border:1px solid var(--kl)}
.kpa-cal{display:grid;grid-template-columns:minmax(0,1fr) 260px;gap:12px}@media (max-width:900px){.kpa-cal{grid-template-columns:1fr}}
.kpa-cal-main{border:1px solid var(--kl);border-radius:14px;background:var(--ks);padding:14px}
.kpa-cal-main .h{display:flex;flex-wrap:wrap;align-items:center;gap:10px;margin-bottom:12px}.kpa-cal-main .h small{margin-left:auto;font-size:12px;color:var(--km)}
.kpa-cal-main .nav{display:inline-flex;align-items:center;gap:6px}.kpa-cal-main .nav b{min-width:100px;text-align:center;font-size:16px}
.kpa-cal-main .nav button{width:32px;height:32px;border-radius:8px;border:1px solid var(--kl);background:var(--ks);color:var(--ki);cursor:pointer;display:grid;place-items:center}
.kpa-cal-main .g{display:grid;grid-template-columns:.6fr repeat(5,minmax(0,1fr)) .6fr;gap:4px}
.kpa-cal-main .wd{text-align:center;font-size:12px;font-weight:700;color:var(--kis);padding:2px 0 4px}.kpa-cal-main .wd.we{color:var(--km);opacity:.7}
.kpa-cal-main .day{min-height:56px;display:flex;flex-direction:column;align-items:flex-start;gap:2px;padding:6px 8px;border-radius:9px;border:1px solid var(--kl);background:var(--ks);font:inherit;text-align:left;color:var(--ki);cursor:pointer;min-width:0}
.kpa-cal-main .day:not(:disabled):hover{border-color:var(--ka)}.kpa-cal-main .day:disabled{cursor:default}
.kpa-cal-main .day b{font-size:13px;font-weight:700}.kpa-cal-main .day small{font-size:11px;font-weight:700;line-height:1.3;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.kpa-cal-main .day.wkend{background:transparent;border-color:transparent;color:var(--km);opacity:.6;min-height:0}
.kpa-cal-main .day.off:not(.wkend){background:var(--ks2);border-color:transparent;color:var(--km)}.kpa-cal-main .day.fut{border-style:dashed;color:var(--kis)}
.kpa-cal-main .day.abs{background:var(--bad-bg);border-color:var(--bad);color:var(--bad)}.kpa-cal-main .day.part{background:var(--mid-bg);border-color:#f59e0b;color:var(--mid)}.kpa-cal-main .day.ack{background:color-mix(in srgb,#60a5fa 14%,var(--ks));border-color:#60a5fa;color:var(--info)}
.kpa-cal-main .day.today{box-shadow:0 0 0 2px var(--ka)}.kpa-cal-main .day.base{border-bottom:3px solid var(--ki)}
.kpa-cal-side{border:1px solid var(--kl);border-radius:14px;background:var(--ks);padding:14px;max-height:460px;overflow:auto}.kpa-cal-side>b{font-size:14px}
.kpa-cal-side ul{list-style:none;margin:10px 0 0;padding:0;display:grid;gap:2px}
.kpa-cal-side li{display:grid;grid-template-columns:72px 1fr auto;gap:6px;align-items:center;font-size:12px;padding:6px 4px;border-bottom:1px solid var(--kl)}.kpa-cal-side li:last-child{border-bottom:0}
.kpa-cal-side em{font-style:normal;font-weight:700}.kpa-cal-side em.abs{color:var(--bad)}.kpa-cal-side em.part{color:var(--mid)}.kpa-cal-side em.ack{color:var(--info)}.kpa-cal-side small{color:var(--km);font-size:11px}
.kpa-modal{position:fixed;inset:0;z-index:90;display:grid;place-items:center;background:rgba(15,18,26,.45);padding:16px}
.kpa-modal .box{width:min(460px,100%);display:grid;gap:14px;padding:18px;border-radius:16px;background:var(--ks);color:var(--ki);box-shadow:0 20px 50px rgba(0,0,0,.25)}
.kpa-modal header{display:flex;justify-content:space-between;align-items:center}.kpa-modal header b{font-size:16px}.kpa-modal header button{border:0;background:transparent;color:var(--km);cursor:pointer}
.kpa-modal .opts{display:flex;flex-wrap:wrap;gap:6px}.kpa-modal .opts button,.kpa-modal .per button{height:34px;padding:0 12px;border-radius:8px;border:1px solid var(--kl);background:var(--ks);color:var(--ki);font:inherit;font-size:13px;font-weight:700;cursor:pointer}
.kpa-modal .opts button.on,.kpa-modal .per button.on{background:var(--ki);border-color:var(--ki);color:var(--ks)}.kpa-modal .per{display:flex;flex-wrap:wrap;gap:6px;align-items:center}.kpa-modal .per span{font-size:12px;font-weight:700;color:var(--km);margin-right:4px}
.kpa-modal footer{display:flex;justify-content:flex-end;gap:8px}
.kpa-row{display:flex;flex-wrap:wrap;align-items:flex-end;gap:10px 12px}.kpa-row .hint{color:var(--km);font-size:12px;padding-bottom:9px;flex:1 1 220px}
.kpa-row.add{padding:12px 16px;border-radius:12px;border:1px solid var(--kl);background:var(--ks2)}.kpa-row.add>b{align-self:center;font-size:14px;margin-right:4px}
.kpa .fld{display:grid;gap:4px;font-size:12px;font-weight:700;color:var(--km)}
.kpa-auto{display:grid;gap:12px;padding:14px 16px;border-radius:14px;border:1px solid var(--kl);border-left:4px solid var(--ka);background:var(--ks)}
.kpa-auto .t{display:flex;flex-wrap:wrap;align-items:center;gap:4px 8px;color:var(--ka)}.kpa-auto .t b{font-size:16px;color:var(--ki)}.kpa-auto .t small{flex-basis:100%;font-size:13px;line-height:1.55;color:var(--kis)}
.kpa .kpa-book{border-collapse:separate;border-spacing:0;font-size:12px}
.kpa .kpa-book th,.kpa .kpa-book td{border:0;border-bottom:1px solid var(--kl);border-left:1px solid var(--kl);padding:6px 8px;text-align:center;white-space:nowrap;background:var(--ks)}
.kpa .kpa-book thead th{position:relative;background:var(--ks2);font-weight:700;color:var(--kis);padding-top:8px}.kpa .kpa-book thead th b{font-size:13px;color:var(--ki)}.kpa .kpa-book thead th small{display:block;font-size:11px;font-weight:600;color:var(--km)}
.kpa .kpa-book thead th .del{position:absolute;top:2px;right:2px;border:0;background:transparent;color:var(--km);cursor:pointer;padding:0;opacity:.5}.kpa .kpa-book thead th:hover .del{opacity:1}
.kpa .kpa-book th.st{position:sticky;left:0;z-index:1;text-align:left;border-left:0;font-size:13px;font-weight:700}.kpa .kpa-book thead th.st{background:var(--ks2)}
.kpa .kpa-book td b{font-size:13px}
.kpa .kpa-book .chk{width:24px;height:24px;border-radius:6px;border:1.5px solid var(--kl);background:var(--ks);color:#fff;cursor:pointer;display:inline-grid;place-items:center}.kpa .kpa-book .chk.on{background:#16a34a;border-color:#16a34a}
.kpa .kpa-book td.absd{background:var(--bad-bg);color:var(--bad);font-weight:700}
.kpa .kpa-book td.st-bad b{color:var(--bad)}.kpa .kpa-book td.st-mid b{color:var(--mid)}.kpa .kpa-book td.st-ok b{color:var(--good)}
.kpa .empty{display:flex;align-items:center;gap:8px;justify-content:center;margin:0;padding:18px;color:var(--km);font-size:13px}
@media (max-width:860px){.kpa-steps{grid-template-columns:1fr 1fr}.kpa-steps button:nth-child(3){border-left:0}.kpa-steps button:nth-child(n+3){border-top:1px solid var(--kl)}}
@media (max-width:640px){
  .kpa-head{align-items:stretch}.kpa-meta{display:grid;grid-template-columns:1fr 1fr;width:100%}.kpa-meta label:first-child{grid-column:1/-1}.kpa-meta select,.kpa-meta input{width:100%}
  .kpa-steps button{padding:10px 12px;gap:8px}.kpa-steps small{display:none}
  .kpa-sum .s{min-width:0;flex:1 1 30%}.kpa-sum .tools{margin-left:0;width:100%;justify-content:space-between}
  .kpa-row .fld{flex:1 1 140px}.kpa-row .fld select,.kpa-row .fld input{width:100%!important}.kpa-row .hint{padding-bottom:0}
  .kpa-next{padding-right:0}.kpa-next button{width:100%;justify-content:center}
  .kpa-cal-main{padding:10px}.kpa-cal-main .day{min-height:44px;padding:4px 5px}.kpa-cal-main .day small{font-size:10px}
}
`;
