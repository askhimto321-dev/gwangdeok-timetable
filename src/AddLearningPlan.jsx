// 최성보 '추가학습 계획서': 학교 양식(2026학년도 2학기 (과목명) 추가학습 운영 계획)대로 과목마다 계획을 적고 한글(HWPX)로 받아요.
// 저장: kd_addplan_v1:{학년도}:{학기}:g{학년} → { [과목]: 계획 } (과목 대표 교사 1인이 작성, 같은 학년 선생님이 함께 봐요)
import React, { useEffect, useMemo, useRef, useState } from "react";
import { Check, Download, Loader2, Minus, Plus } from "lucide-react";
import { readStorage, updateStorage } from "./storage.js";
import { ADD_METHODS, CREDIT_TABLE, EMO_CAP, DEFAULT_EMO_TOPIC, hoursOf, defaultSplit, buildRows, checkPlan, buildAddPlanHwpx } from "./addPlanHwpx.js";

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

  const fresh = useMemo(() => { const credit = Number(creditOf(subject)) || 4; const split = defaultSplit(credit); return { subject, credit, teachers: teachersOf(subject).join(", "), split, rows: buildRows(split), when: "학기 말(SLAT 포함), 방학 중", emoWhen: "12월 31일(목) 1-4교시" }; }, [subject]); // eslint-disable-line react-hooks/exhaustive-deps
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

  const download = async () => {
    setBusy(true);
    try {
      const res = await fetch("/forms/addplan-template.hwpx");
      if (!res.ok) throw new Error("양식 파일을 불러오지 못했어요");
      const bytes = await buildAddPlanHwpx(await res.arrayBuffer(), { ...plan, year, sem, grade });
      const url = URL.createObjectURL(new Blob([bytes], { type: "application/hwp+zip" }));
      const a = document.createElement("a"); a.href = url; a.download = `${year}학년도_${sem}학기_${plan.subject || "과목"}_추가학습_운영_계획.hwpx`; a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 2000);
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
      <button type="button" data-kdn-bare className="kap-dl" onClick={download} disabled={busy || !plan.subject}>{busy ? <Loader2 size={15} className="spin" /> : <Download size={15} />} 한글(HWPX)로 받기</button>
    </div>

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

    <h4 className="kap-h">2. 운영 방법별 시수 <span className={`kap-sum${sum === total ? " ok" : " bad"}`}>{sum} / {total}</span></h4>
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
          : <input className="kap-in" value={row.topic || ""} placeholder={row.method === "online" ? "강의 제목(20분 이상)" : "단원명 또는 학습 주제"} onChange={e => setRow(i, { topic: e.target.value })} aria-label={`${i + 1}시수 학습 내용`} />}</td>
        <td>{row.method === "online" ? <input className="kap-in mono" value={row.link || ""} placeholder="https://" onChange={e => setRow(i, { link: e.target.value })} aria-label={`${i + 1}시수 콘텐츠 링크`} title="EBSi 최소 성취수준 보장지도 콘텐츠. 없는 과목은 20분 이상 콘텐츠 링크(학관위 심의 후 활용)" /> : <span className="kap-na">-</span>}</td>
      </tr>)}</tbody>
    </table></div>

    {issues.length > 0 && <ul className="kap-issues">{issues.slice(0, 6).map(t => <li key={t}>{t}</li>)}{issues.length > 6 && <li>그 밖에 {issues.length - 6}개</li>}</ul>}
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
.kap-h{display:flex;align-items:center;gap:10px;margin:4px 0 0;font-size:15px;font-weight:700;color:var(--ki)}
.kap-sum{padding:1px 10px;border-radius:999px;font-size:13px;font-weight:700;font-variant-numeric:tabular-nums}
.kap-sum.ok{background:#e6f4ec;color:#13804f}.kap-sum.bad{background:#fff4dc;color:#a15c00}
.kap-tw{overflow-x:auto}
.kap-t{width:auto!important;border-collapse:collapse;font-size:14px;min-width:0}
.kap-t :is(th,td){height:44px;padding:4px 10px;border:1px solid color-mix(in srgb,var(--ki) 14%,transparent);text-align:center;vertical-align:middle;white-space:nowrap}
.kap-t thead th{height:38px;background:color-mix(in srgb,#0e7c86 9%,var(--ks));font-size:13px;font-weight:700;color:#0b5c63}
.kap-t tbody th{background:var(--ks2);font-size:13px;font-weight:700;color:var(--kis)}
.kap-t .num{font-variant-numeric:tabular-nums;font-weight:700}
.kap-t th.r,.kap-t td.r{background:color-mix(in srgb,#d9561a 8%,var(--ks));color:#b8430f}
.kap-t th.m-m{background:#e2f3f4;color:#0b5c63}.kap-t th.m-g{background:#e6f4ec;color:#0e6a40}.kap-t th.m-w{background:#eaf0fc;color:#1d3f8f}
.kap-t.is-rows tr.m-m td:nth-child(2){background:#f1f9fa}.kap-t.is-rows tr.m-g td:nth-child(2){background:#f2faf5}.kap-t.is-rows tr.m-w td:nth-child(2){background:#f3f6fd}
.kap-tag{font-size:13px;font-weight:600}
.kap-in{width:220px;height:34px;padding:0 10px;border:1px solid color-mix(in srgb,var(--ki) 16%,transparent);border-radius:8px;background:var(--ks);font:inherit;font-size:14px;color:var(--ki);text-align:center}
.kap-t td[colspan] .kap-in{width:100%;min-width:260px}
.kap-in.w-t{width:240px}.kap-in.mono{width:260px;font-family:ui-monospace,Consolas,monospace;font-size:13px;text-align:left}
.kap-in:focus{outline:2px solid #2457c5;outline-offset:1px}
.kap-same{font-size:14px;color:var(--kis)}.kap-na{color:var(--kis)}
.kap-seg{display:inline-flex;padding:3px;border-radius:9px;background:var(--ks2)}
.kap-seg button{width:30px;height:28px;border:0;border-radius:7px;background:transparent;font:inherit;font-size:14px;font-weight:700;color:var(--kis);cursor:pointer;font-variant-numeric:tabular-nums}
.kap-seg button[aria-pressed=true]{background:var(--ks);color:var(--ki);box-shadow:0 1px 3px rgba(16,24,40,.14)}
.kap-step{display:inline-flex;align-items:center;gap:8px}
.kap-step button{display:grid;place-items:center;width:28px;height:28px;border:1px solid color-mix(in srgb,var(--ki) 16%,transparent);border-radius:7px;background:var(--ks);color:var(--ki);cursor:pointer}
.kap-step button:disabled{opacity:.35;cursor:default}
.kap-step b{min-width:22px;font-size:17px;font-variant-numeric:tabular-nums}.kap-step b.bad{color:#b42318}
.kap-issues{display:grid;gap:4px;margin:0;padding:10px 14px 10px 30px;border-radius:10px;background:#fff4dc;color:#7a4500;font-size:14px}
:root[data-kd-ui="dark"] .kap-issues{background:rgba(245,158,11,.14);color:#fcd27a}
:root[data-kd-ui="dark"] .kap-t thead th{background:#123033;color:#8fdde3}
@media (prefers-reduced-motion:reduce){.kap-dl{transition:none}}
`;
