// 최성보 '추가학습 계획서': 학교 양식(2026학년도 2학기 (과목명) 추가학습 운영 계획)대로 과목마다 계획을 적고 한글(HWPX)로 받아요.
// 저장: kd_addplan_v1:{학년도}:{학기}:g{학년} → { [과목]: 계획 } (과목 대표 교사 1인이 작성, 같은 학년 선생님이 함께 봐요)
import React, { useEffect, useMemo, useRef, useState } from "react";
import { Check, Download, FileDown, Files, Loader2, Minus, Plus, RotateCcw, StickyNote, Wand2 } from "lucide-react";
import { readStorage, updateStorage } from "./storage.js";
import { ADD_METHODS, CREDIT_TABLE, EMO_CAP, DEFAULT_EMO_TOPIC, MEMO_GUIDE, hoursOf, defaultSplit, buildRows, checkPlan, freshPlan, buildAddPlanHwpx, buildAddPlanHwpxMany } from "./addPlanHwpx.js";

const keyOf = (year, sem, grade) => `kd_addplan_v1:${year}:${sem}:g${grade}`;
const METHOD_TONE = { emo: "m", task: "g", online: "w" };

export default function AddLearningPlan({ year, sem, grade, subjects = [], creditOf = () => 4, teachersOf = () => [], by = "", showToast = () => {} }) {
  const [all, setAll] = useState(null);
  const [subject, setSubject] = useState(subjects[0] || "");
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState("");
  const timer = useRef(0);
  const key = keyOf(year, sem, grade);
  useEffect(() => { let on = true; setAll(null); readStorage(key, {}).then(v => { if (on) setAll(v && typeof v === "object" ? v : {}); }).catch(() => on && setAll({})); return () => { on = false; }; }, [key]);
  useEffect(() => { if (!subject && subjects.length) setSubject(subjects[0]); }, [subjects, subject]);

  // 학점에 따라 자동 배정: 과목 자료의 학점으로 시수 · 방법별 시수 · 시수별 줄을 바로 만들어요
  const freshOf = s => freshPlan(s, Number(creditOf(s)) || 4, teachersOf(s).join(", "));
  const fresh = useMemo(() => freshOf(subject), [subject]); // eslint-disable-line react-hooks/exhaustive-deps
  const planOf = s => ({ ...freshOf(s), ...(all?.[s] || {}) });
  const [memoOpen, setMemoOpen] = useState(false);
  const plan = { ...fresh, ...(all?.[subject] || {}) };
  const credit = Number(plan.credit) || 4;
  const total = hoursOf(credit);
  const sum = (Number(plan.split.emo) || 0) + (Number(plan.split.task) || 0) + (Number(plan.split.online) || 0);
  const issues = checkPlan(plan);

  const save = next => {
    const value = { ...next, updatedAt: new Date().toISOString(), updatedBy: by };
    setAll(cur => ({ ...(cur || {}), [subject]: value }));
    setSaved("dirty");
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(async () => {
      setSaved("saving");
      const r = await updateStorage(key, {}, cur => ({ ...(cur || {}), [subject]: value })).catch(e => ({ ok: false, error: e?.message }));
      setSaved(r?.ok === false ? "error" : "saved");
      if (r?.ok === false) showToast(r.error || "저장하지 못했어요. 잠시 뒤 다시 적어 주세요.", "error");
    }, 800);
  };
  const edit = patch => save({ ...plan, ...patch });
  const setCredit = c => { const split = defaultSplit(c); edit({ credit: c, split, rows: buildRows(split, plan.rows) }); };
  const setSplit = (k, v) => { const split = { ...plan.split, [k]: Math.max(0, Math.min(total, v)) }; edit({ split, rows: buildRows(split, plan.rows) }); };
  const setRow = (i, patch) => edit({ rows: plan.rows.map((r, j) => (j === i ? { ...r, ...patch } : r)) });
  const setEmoAll = topic => edit({ rows: plan.rows.map(r => (r.method === "emo" ? { ...r, topic } : r)) });

  const resplit = () => { const split = defaultSplit(credit); edit({ split, rows: buildRows(split, plan.rows) }); };
  const fetchTemplate = async () => { const res = await fetch("/forms/addplan-template.hwpx"); if (!res.ok) throw new Error("양식 파일을 불러오지 못했어요"); return res.arrayBuffer(); };
  const saveFile = (bytes, name) => { const url = URL.createObjectURL(new Blob([bytes], { type: "application/hwp+zip" })); const a = document.createElement("a"); a.href = url; a.download = name; a.click(); window.setTimeout(() => URL.revokeObjectURL(url), 2000); };
  // 일괄 만들기: 아직 계획이 없는 과목을 학점대로 한 번에 만들어 저장해요(적어 둔 과목은 그대로)
  const makeAll = async () => {
    const missing = subjects.filter(s => !all?.[s]);
    if (!missing.length) { showToast("모든 과목에 계획이 이미 있어요.", "info"); return; }
    const stamp = { updatedAt: new Date().toISOString(), updatedBy: by };
    const add = Object.fromEntries(missing.map(s => [s, { ...freshOf(s), ...stamp }]));
    setAll(cur => ({ ...(cur || {}), ...add })); setSaved("saving");
    const r = await updateStorage(key, {}, cur => ({ ...add, ...(cur || {}) })).catch(e => ({ ok: false, error: e?.message }));
    setSaved(r?.ok === false ? "error" : "saved");
    showToast(r?.ok === false ? (r.error || "저장하지 못했어요.") : `${missing.length}과목 계획을 학점대로 만들었어요.`, r?.ok === false ? "error" : "success");
  };
  const downloadAll = async () => {
    setBusy(true);
    try {
      const list = (subjects.length ? subjects : [subject]).filter(Boolean).map(s => ({ ...planOf(s), subject: s, year, sem, grade }));
      saveFile(await buildAddPlanHwpxMany(await fetchTemplate(), list), `${year}학년도_${sem}학기_${grade}학년_추가학습_운영_계획_합본(${list.length}과목).hwpx`);
      const open = list.filter(p => checkPlan(p).length).length;
      showToast(open ? `합본을 받았어요. ${open}과목은 빈 곳이 있어요.` : `${list.length}과목 합본을 받았어요.`, open ? "info" : "success");
    } catch (e) { showToast(e.message || "합본을 만들지 못했어요.", "error"); } finally { setBusy(false); }
  };
  const downloadBlank = async () => { try { saveFile(new Uint8Array(await fetchTemplate()), `${year}학년도_${sem}학기_과목명_추가학습_운영_계획_양식.hwpx`); } catch (e) { showToast(e.message || "양식을 받지 못했어요.", "error"); } };
  const download = async () => {
    setBusy(true);
    try {
      saveFile(await buildAddPlanHwpx(await fetchTemplate(), { ...plan, year, sem, grade }), `${year}학년도_${sem}학기_${plan.subject || "과목"}_추가학습_운영_계획.hwpx`);
      showToast(issues.length ? `한글 파일을 받았어요. 빠진 곳 ${issues.length}개는 파일에서 채워 주세요.` : "한글 파일을 받았어요.", issues.length ? "info" : "success");
    } catch (e) { showToast(e.message || "한글 파일을 만들지 못했어요.", "error"); } finally { setBusy(false); }
  };

  if (all == null) return <section className="kpa-card kap"><p className="kap-load"><Loader2 size={16} className="spin" /> 불러오는 중이에요.</p></section>;
  const done = s => { const p = all?.[s]; return p && !checkPlan({ ...p, subject: s }).length; };
  const emoTopic = plan.rows.find(r => r.method === "emo")?.topic ?? DEFAULT_EMO_TOPIC;
  return <section className="kpa-card kap"><style>{CSS}</style>
    <div className="kap-subjects" role="tablist" aria-label="과목">{subjects.map(s => <button key={s} type="button" data-kdn-bare role="tab" aria-selected={s === subject} onClick={() => setSubject(s)}>{done(s) && <Check size={13} strokeWidth={3} aria-label="다 적음" />}{s}</button>)}
      {!subjects.length && <input className="kap-in" value={subject} placeholder="과목명" onChange={e => setSubject(e.target.value)} aria-label="과목명" />}
      <span className="kap-save">{saved === "saving" ? "저장 중" : saved === "dirty" ? "적는 중" : saved === "saved" ? "저장됨" : saved === "error" ? "저장 실패" : plan.updatedAt ? `${plan.updatedBy || ""} 저장` : ""}</span>
    </div>
    <div className="kap-bar">
      <span className="kap-prog" title="빈 곳 없이 다 적은 과목">다 적음 <b>{subjects.filter(done).length}</b> / {subjects.length}</span>
      <button type="button" data-kdn-bare className="kap-b" onClick={makeAll} disabled={!subjects.length}><Wand2 size={15} /> 전체 과목 학점대로 만들기</button>
      <button type="button" data-kdn-bare className="kap-b" onClick={() => setMemoOpen(v => !v)} aria-expanded={memoOpen}><StickyNote size={15} /> 양식 메모 {MEMO_GUIDE.length}</button>
      <button type="button" data-kdn-bare className="kap-b" onClick={downloadBlank}><FileDown size={15} /> 빈 양식 받기</button>
      <span className="sp" />
      <button type="button" data-kdn-bare className="kap-b is-strong" onClick={downloadAll} disabled={busy || !subjects.length}><Files size={15} /> 합본 한글 파일({subjects.length}과목)</button>
      <button type="button" data-kdn-bare className="kap-dl" onClick={download} disabled={busy || !plan.subject}>{busy ? <Loader2 size={15} className="spin" /> : <Download size={15} />} 이 과목 한글로 받기</button>
    </div>
    {memoOpen && <div className="kap-tw"><table className="kap-t kap-memo"><thead><tr><th>#</th><th>어디에</th><th>양식 메모</th></tr></thead><tbody>{MEMO_GUIDE.map(([where, text], i) => <tr key={where}><td className="num">{i + 1}</td><th scope="row">{where}</th><td className="l">{text}</td></tr>)}</tbody></table></div>}

    <h4 className="kap-h">1. 운영 개요</h4>
    <div className="kap-tw"><table className="kap-t">
      <thead><tr><th>과목명</th><th>학년</th><th>학점 수</th><th className="r">추가학습 시수</th><th>예방지도 인정</th><th>정서 지원 인정</th><th>이수 기준</th><th>담당교사</th></tr></thead>
      <tbody><tr>
        <td><b>{plan.subject || "-"}</b></td><td>{grade}</td>
        <td><span className="kap-seg" role="group" aria-label="학점 수">{[4, 3, 2, 1].map(c => <button key={c} type="button" data-kdn-bare aria-pressed={credit === c} onClick={() => setCredit(c)}>{c}</button>)}</span></td>
        <td className="r num">{CREDIT_TABLE[credit][0]}</td><td className="num">{CREDIT_TABLE[credit][1]}</td><td className="num">{CREDIT_TABLE[credit][2]}</td><td className="num">{CREDIT_TABLE[credit][3]}</td>
        <td><input className="kap-in w-t" value={plan.teachers || ""} placeholder="담당교사 모두" onChange={e => edit({ teachers: e.target.value })} aria-label="담당교사" title="과목 대표 교사 1인이 작성하고, 담당교사 성명은 모두 적어요(대상 학생 유무와 관계없이)" /></td>
      </tr></tbody>
    </table></div>

    <h4 className="kap-h">2. 운영 방법별 시수 <span className={`kap-sum${sum === total ? " ok" : " bad"}`}>{sum} / {total}</span><button type="button" data-kdn-bare className="kap-mini" onClick={resplit} title="학점에 맞게 정서 지원 · 보충과제 · 온라인 시수를 다시 나눠요(적은 내용은 그대로)"><RotateCcw size={13} /> 학점대로 다시 나누기</button></h4>
    <div className="kap-tw"><table className="kap-t">
      <thead><tr><th>구분</th>{ADD_METHODS.slice().reverse().map(([k, label]) => <th key={k} className={`m-${METHOD_TONE[k]}`}>{label}</th>)}</tr></thead>
      <tbody>
        <tr><th scope="row">시수</th>{ADD_METHODS.slice().reverse().map(([k]) => { const v = Number(plan.split[k]) || 0; const cap = k === "emo" ? EMO_CAP[credit] : total; return <td key={k}><span className="kap-step"><button type="button" data-kdn-bare onClick={() => setSplit(k, v - 1)} disabled={v <= 0} aria-label="하나 줄이기"><Minus size={14} /></button><b className={k === "emo" && v > cap ? "bad" : ""}>{v}</b><button type="button" data-kdn-bare onClick={() => setSplit(k, v + 1)} disabled={v >= cap} aria-label="하나 늘리기"><Plus size={14} /></button></span></td>; })}</tr>
        <tr><th scope="row">운영시기</th><td colSpan={2}><input className="kap-in" value={plan.when || ""} onChange={e => edit({ when: e.target.value })} aria-label="온라인·보충과제 운영시기" /></td><td><input className="kap-in" value={plan.emoWhen || ""} onChange={e => edit({ emoWhen: e.target.value })} aria-label="정서적 지원 프로그램 운영시기" /></td></tr>
      </tbody>
    </table></div>

    <h4 className="kap-h">3. 추가학습 내용</h4>
    <div className="kap-tw"><table className="kap-t is-rows">
      <thead><tr><th>시수</th><th>운영 방법</th><th>학습 내용</th><th>콘텐츠 링크</th></tr></thead>
      <tbody>{plan.rows.map((row, i) => <tr key={i} className={`m-${METHOD_TONE[row.method]}`}>
        <td className="num">{i + 1}</td>
        <td><span className="kap-tag">{ADD_METHODS.find(([k]) => k === row.method)?.[1]}</span></td>
        <td>{row.method === "emo" ? (i === 0 ? <input className="kap-in" value={emoTopic} onChange={e => setEmoAll(e.target.value)} aria-label="정서적 지원 프로그램 내용" title="학년 공통 프로그램: 여기서 고치면 정서 지원 줄이 모두 바뀌어요" /> : <span className="kap-same">{emoTopic}</span>)
          : <input className="kap-in" value={row.topic || ""} placeholder={row.method === "online" ? "강의 제목(20분 이상)" : "단원명 또는 학습 주제"} id={`kap-topic-${i}`} onChange={e => setRow(i, { topic: e.target.value })} aria-label={`${i + 1}시수 학습 내용`} />}</td>
        <td>{row.method === "online" ? <input className="kap-in mono" value={row.link || ""} placeholder="https://" id={`kap-link-${i}`} onChange={e => setRow(i, { link: e.target.value })} aria-label={`${i + 1}시수 콘텐츠 링크`} title="EBSi 최소 성취수준 보장지도 콘텐츠. 없는 과목은 20분 이상 콘텐츠 링크(학관위 심의 후 활용)" /> : <span className="kap-na">-</span>}</td>
      </tr>)}</tbody>
    </table></div>

    {issues.length > 0 && (() => { const noTopic = plan.rows.map((r, i) => (r.method !== "emo" && !String(r.topic || "").trim() ? i : -1)).filter(i => i >= 0); const noLink = plan.rows.map((r, i) => (r.method === "online" && !/^https?:\/\//.test(String(r.link || "").trim()) ? i : -1)).filter(i => i >= 0);
      const other = issues.filter(t => !t.startsWith("학습 내용") && !t.startsWith("온라인 콘텐츠 링크"));
      const jump = (i, what) => document.getElementById(`kap-${what}-${i}`)?.focus();
      return <div className="kap-check" role="status"><b className="hd">점검 {issues.length}</b>
        {other.map(t => <div key={t} className="row"><span className="tag">확인</span><span className="tx">{t}</span></div>)}
        {noTopic.length > 0 && <div className="row"><span className="tag">학습 내용</span><span className="chips">{noTopic.map(i => <button key={i} type="button" data-kdn-bare onClick={() => jump(i, "topic")}>{i + 1}시수</button>)}</span></div>}
        {noLink.length > 0 && <div className="row"><span className="tag">콘텐츠 링크</span><span className="chips">{noLink.map(i => <button key={i} type="button" data-kdn-bare onClick={() => jump(i, "link")}>{i + 1}시수</button>)}</span></div>}
      </div>; })()}
  </section>;
}

const CSS = `
.kap{display:grid;gap:12px}
.kap-load{display:flex;gap:8px;align-items:center;margin:0;color:var(--kis)}
.kap-subjects{display:flex;flex-wrap:wrap;align-items:center;gap:6px}
.kap-subjects>button[role=tab]{display:inline-flex;align-items:center;gap:5px;height:34px;padding:0 12px;border:1px solid color-mix(in srgb,var(--ki) 14%,transparent);border-radius:999px;background:var(--ks);font:inherit;font-size:14px;font-weight:600;color:var(--kis);cursor:pointer;transition:background-color .15s ease,border-color .15s ease}
.kap-subjects>button[role=tab][aria-selected=true]{background:var(--ki);border-color:var(--ki);color:var(--ks)}
.kap-subjects>button[role=tab] svg{color:#13804f}.kap-subjects>button[role=tab][aria-selected=true] svg{color:#5fd39a}
.kap-save{margin-left:auto;font-size:13px;color:var(--kis)}
.kap-dl{display:inline-flex;align-items:center;gap:6px;height:36px;padding:0 14px;border:0;border-radius:10px;background:#2457c5;font:inherit;font-size:14px;font-weight:700;color:#fff;cursor:pointer;transition:transform .16s cubic-bezier(.23,1,.32,1),filter .15s ease}
.kap-dl:hover{filter:brightness(.94)}.kap-dl:active{transform:scale(.97)}.kap-dl:disabled{opacity:.5;cursor:default}
.kap-bar{display:flex;flex-wrap:wrap;align-items:center;gap:6px;padding:8px;border:1px solid color-mix(in srgb,var(--ki) 12%,transparent);border-radius:12px;background:var(--ks2)}
.kap-bar .sp{flex:1}
.kap-prog{padding:0 8px;font-size:14px;color:var(--kis)}.kap-prog b{color:#13804f;font-variant-numeric:tabular-nums}
.kap-b{display:inline-flex;align-items:center;gap:6px;height:34px;padding:0 12px;border:1px solid color-mix(in srgb,var(--ki) 16%,transparent);border-radius:9px;background:var(--ks);font:inherit;font-size:14px;font-weight:600;color:var(--ki);cursor:pointer;transition:background-color .15s ease,transform .16s cubic-bezier(.23,1,.32,1)}
.kap-b:hover{background:color-mix(in srgb,var(--ki) 5%,var(--ks))}.kap-b:active{transform:scale(.97)}.kap-b:disabled{opacity:.5;cursor:default}
.kap-b[aria-expanded=true]{border-color:#a15c00;color:#a15c00;background:#fff4dc}
.kap-b.is-strong{border-color:#2457c5;color:#2457c5}
.kap-memo td.l{text-align:left;white-space:normal;line-height:1.55}
.kap-memo thead th{background:color-mix(in srgb,#a15c00 10%,var(--ks));color:#7a4500}
.kap-memo tbody th{min-width:130px;color:#a15c00}
.kap-mini{display:inline-flex;align-items:center;gap:4px;height:28px;margin-left:4px;padding:0 10px;border:1px solid color-mix(in srgb,var(--ki) 16%,transparent);border-radius:8px;background:var(--ks);font:inherit;font-size:13px;font-weight:600;color:var(--kis);cursor:pointer}
.kap-mini:hover{color:var(--ki)}
.kap-h{display:flex;align-items:center;gap:10px;margin:4px 0 0;font-size:15px;font-weight:700;color:var(--ki)}
.kap-sum{padding:1px 10px;border-radius:999px;font-size:13px;font-weight:700;font-variant-numeric:tabular-nums}
.kap-sum.ok{background:#e6f4ec;color:#13804f}.kap-sum.bad{background:#fff4dc;color:#a15c00}
.kap-tw{overflow-x:auto}
.kap-t{width:100%!important;border-collapse:collapse;font-size:14px;min-width:0}
.kap-t :is(th,td){height:44px;padding:4px 10px;border:1px solid color-mix(in srgb,var(--ki) 14%,transparent);text-align:center;vertical-align:middle;white-space:nowrap}
.kap-t thead th{height:38px;background:color-mix(in srgb,#0e7c86 9%,var(--ks));font-size:13px;font-weight:700;color:#0b5c63}
.kap-t tbody th{background:var(--ks2);font-size:13px;font-weight:700;color:var(--kis)}
.kap-t .num{font-variant-numeric:tabular-nums;font-weight:700}
.kap-t th.r,.kap-t td.r{background:color-mix(in srgb,#d9561a 8%,var(--ks));color:#b8430f}
.kap-t th.m-m{background:#e2f3f4;color:#0b5c63}.kap-t th.m-g{background:#e6f4ec;color:#0e6a40}.kap-t th.m-w{background:#eaf0fc;color:#1d3f8f}
.kap-t.is-rows tr.m-m td:nth-child(2){background:#f1f9fa}.kap-t.is-rows tr.m-g td:nth-child(2){background:#f2faf5}.kap-t.is-rows tr.m-w td:nth-child(2){background:#f3f6fd}
.kap-tag{font-size:13px;font-weight:600}
.kap-in{width:220px;height:34px;padding:0 10px;border:1px solid color-mix(in srgb,var(--ki) 16%,transparent);border-radius:8px;background:var(--ks);font:inherit;font-size:14px;color:var(--ki);text-align:center}
.kap-t td .kap-in{width:100%;min-width:140px}.kap-t td[colspan] .kap-in{min-width:260px}
.kap-in.w-t{min-width:200px}.kap-in.mono{min-width:220px;font-family:ui-monospace,Consolas,monospace;font-size:13px;text-align:left}
.kap-in:focus{outline:2px solid #2457c5;outline-offset:1px}
.kap-same{font-size:14px;color:var(--kis)}.kap-na{color:var(--kis)}
.kap-seg{display:inline-flex;padding:3px;border-radius:9px;background:var(--ks2)}
.kap-seg button{width:30px;height:28px;border:0;border-radius:7px;background:transparent;font:inherit;font-size:14px;font-weight:700;color:var(--kis);cursor:pointer;font-variant-numeric:tabular-nums}
.kap-seg button[aria-pressed=true]{background:var(--ks);color:var(--ki);box-shadow:0 1px 3px rgba(16,24,40,.14)}
.kap-step{display:inline-flex;align-items:center;gap:8px}
.kap-step button{display:grid;place-items:center;width:28px;height:28px;border:1px solid color-mix(in srgb,var(--ki) 16%,transparent);border-radius:7px;background:var(--ks);color:var(--ki);cursor:pointer}
.kap-step button:disabled{opacity:.35;cursor:default}
.kap-step b{min-width:22px;font-size:17px;font-variant-numeric:tabular-nums}.kap-step b.bad{color:#b42318}
.kap-check{display:grid;border:1px solid color-mix(in srgb,var(--ki) 14%,transparent);border-radius:12px;overflow:hidden;background:var(--ks)}
.kap-check .hd{padding:8px 14px;background:color-mix(in srgb,#a15c00 10%,var(--ks));font-size:14px;color:#7a4500;border-bottom:1px solid color-mix(in srgb,var(--ki) 10%,transparent)}
.kap-check .row{display:grid;grid-template-columns:120px minmax(0,1fr);gap:12px;align-items:center;min-height:42px;padding:6px 14px;border-top:1px solid color-mix(in srgb,var(--ki) 8%,transparent)}
.kap-check .hd+.row{border-top:0}
.kap-check .tag{justify-self:start;padding:2px 10px;border-radius:999px;background:#fff4dc;color:#a15c00;font-size:13px;font-weight:700}
.kap-check .tx{font-size:14px;color:var(--ki)}
.kap-check .chips{display:flex;flex-wrap:wrap;gap:6px}
.kap-check .chips button{height:28px;padding:0 10px;border:1px solid color-mix(in srgb,var(--ki) 16%,transparent);border-radius:8px;background:var(--ks);font:inherit;font-size:13px;font-weight:600;color:var(--ki);cursor:pointer;font-variant-numeric:tabular-nums}
.kap-check .chips button:hover{border-color:#2457c5;color:#2457c5}
:root[data-kd-ui="dark"] .kap-check .hd{color:#fcd27a}:root[data-kd-ui="dark"] .kap-check .tag{background:rgba(245,158,11,.16);color:#fcd27a}
:root[data-kd-ui="dark"] .kap-t thead th{background:#123033;color:#8fdde3}
@media (prefers-reduced-motion:reduce){.kap-dl{transition:none}}
`;
