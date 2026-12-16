// 성적 산출 결과 인쇄: 인쇄할 항목을 골라 A4 세로 한 장(넘치면 여러 장)으로 깔끔하게 뽑습니다.
// 화면 스타일(다크 모드 포함)을 가져가지 않고, 인쇄 전용 밝은 스타일만 써서 어느 화면에서 눌러도 같은 모양이 나옵니다.
import React from "react";
import { Printer, X } from "lucide-react";
import { sortPrintRows } from "./gradePrintOrder.js";

const Q5 = ["#d15c56", "#e18344", "#e1b850", "#42a878", "#4682cc"];
const N9 = ["#bc484b", "#d15d4d", "#df7940", "#e49839", "#deba50", "#8fb763", "#3da97b", "#0099ae", "#407bc5"];
const gradeHex = (grade, system) => (Number(system) > 5 ? N9 : Q5)[Math.max(0, Math.min(Number(system) > 5 ? 8 : 4, (Number(grade) || 1) - 1))];
const esc = value => String(value ?? "").replace(/[&<>"]/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[ch]));
const fmt = (value, digits = 1) => (value == null || !Number.isFinite(Number(value)) ? "-" : Number(value).toFixed(digits));

export const PRINT_ITEMS = [
  ["summary", "요약 지표"],
  ["cutoffs", "등급컷 표"],
  ["histogram", "점수 분포 그래프"],
  ["classes", "반별 비교(평균 등)"],
  ["achievement", "성취도 분포"],
  ["students", "학생 표"],
];

function statsOf(values) {
  const list = values.filter(Number.isFinite).sort((a, b) => a - b);
  if (!list.length) return { count: 0 };
  const mean = list.reduce((t, v) => t + v, 0) / list.length;
  const median = list.length % 2 ? list[(list.length - 1) / 2] : (list[list.length / 2 - 1] + list[list.length / 2]) / 2;
  const sd = Math.sqrt(list.reduce((t, v) => t + (v - mean) ** 2, 0) / list.length);
  return { count: list.length, mean, median, sd, max: list[list.length - 1], min: list[0] };
}

function histogramSvg(points, cutoffs, system, maxScore, average) {
  if (!points.length) return "";
  const scores = points.map(p => p.score);
  const low = Math.max(0, Math.floor(Math.min(...scores) / 10) * 10);
  const high = Math.min(Number(maxScore) || 100, Math.ceil(Math.max(...scores) / 10) * 10) || 100;
  const span = Math.max(10, high - low);
  const step = span > 40 ? 5 : 2;
  const bins = Array.from({ length: Math.ceil(span / step) }, (_, i) => ({ lo: low + i * step, count: 0, by: {} }));
  points.forEach(p => { const b = bins[Math.min(bins.length - 1, Math.max(0, Math.floor((p.score - low) / step)))]; b.count += 1; b.by[p.grade || 0] = (b.by[p.grade || 0] || 0) + 1; });
  const W = 680, H = 200, L = 34, R = 10, T = 46, B = 22, plotH = H - T - B, plotW = W - L - R;
  const rawMax = Math.max(1, ...bins.map(b => b.count));
  const tickStep = [1, 2, 5, 10, 20, 25, 50, 100].find(v => v >= rawMax / 4) || 100;
  const maxCount = Math.ceil(rawMax / tickStep) * tickStep;
  const X = v => L + ((v - low) / span) * plotW;
  const bw = (step / span) * plotW;
  let out = `<svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="점수 분포" xmlns="http://www.w3.org/2000/svg" font-family="inherit">`;
  for (let v = 0; v <= maxCount; v += tickStep) { const y = T + plotH - (v / maxCount) * plotH; out += `<line x1="${L}" x2="${W - R}" y1="${y}" y2="${y}" stroke="#e6e8ec" stroke-width="1"/><text x="${L - 6}" y="${y + 4}" font-size="10" text-anchor="end" fill="#6b7684">${v}</text>`; }
  bins.forEach(b => {
    if (!b.count) return;
    let y = T + plotH;
    Object.entries(b.by).sort((p, q) => Number(q[0]) - Number(p[0])).forEach(([g, n]) => {
      const h = (n / maxCount) * plotH; y -= h;
      out += `<rect x="${X(b.lo) + 1.5}" y="${y}" width="${Math.max(1, bw - 3)}" height="${h}" fill="${g === "0" ? "#9aa3af" : gradeHex(g, system)}"/>`;
    });
    out += `<text x="${X(b.lo) + bw / 2}" y="${y - 4}" font-size="10.5" font-weight="700" text-anchor="middle" fill="#191f28">${b.count}</text>`;
  });
  // 등급컷 라벨: 진한 알약에 흰 글자(점수는 주황)로, 이웃 라벨과 겹치면 두 줄로 엇갈려 놓아요
  const pill = (cx, cy, text, score, fill, ink, accent) => {
    const w = (text.length + score.length) * 6.6 + 18;
    const x0 = Math.max(L, Math.min(W - R - w, cx - w / 2));
    return `<rect x="${x0}" y="${cy - 11}" width="${w}" height="18" rx="9" fill="${fill}"/><text x="${x0 + w / 2}" y="${cy + 2}" font-size="11" font-weight="700" text-anchor="middle" fill="${ink}">${text} <tspan fill="${accent}" font-weight="800">${score}</tspan></text>`;
  };
  let lastX = -999, row = 0;
  cutoffs.filter(c => c.grade < cutoffs.length && c.min != null && c.min > low && c.min < high).sort((a, b) => a.min - b.min).forEach(c => {
    const x = X(c.min);
    row = x - lastX < 92 ? 1 - row : 0; lastX = x;
    const cy = row ? 32 : 12;
    out += `<line x1="${x}" x2="${x}" y1="${cy + 7}" y2="${T + plotH}" stroke="#191f28" stroke-width="1.3" stroke-dasharray="4 3"/>`;
    out += pill(x, cy, `${c.grade}등급컷`, fmt(c.min, 1), "#191f28", "#ffffff", "#ffb089");
  });
  out += `<line x1="${L}" x2="${W - R}" y1="${T + plotH}" y2="${T + plotH}" stroke="#8b95a1" stroke-width="1.2"/>`;
  for (let v = low; v <= high; v += 10) out += `<text x="${X(v)}" y="${T + plotH + 16}" font-size="10.5" text-anchor="middle" fill="#4e5968">${v}</text>`;
  return `${out}</svg>`;
}

// 여백은 문서 안(바깥 표의 좌우 안쪽 여백 + 쪽마다 되풀이되는 빈 머리·꼬리 줄)에 둡니다.
// @page 여백에 맡기면 인쇄 창에서 여백을 '없음'으로 두었을 때 양옆이 종이 끝에 붙어 잘려요.
const CSS = `@page{size:A4 portrait;margin:0}
*{box-sizing:border-box}
html,body{margin:0;background:#fff;color:#191f28;-webkit-print-color-adjust:exact;print-color-adjust:exact}
body{font-family:"Pretendard","Apple SD Gothic Neo","Malgun Gothic",sans-serif;font-size:11pt;line-height:1.45}
header{display:flex;justify-content:space-between;align-items:flex-end;gap:12px;padding-bottom:6px;margin-bottom:9px;border-bottom:2px solid #191f28}
header h1{margin:0;font-size:16pt;font-weight:800;letter-spacing:-.01em}
header p{margin:2px 0 0;font-size:10pt;color:#4e5968}
header time{font-size:9.5pt;color:#6b7684;font-variant-numeric:tabular-nums}
section{margin:0 0 7px;break-inside:avoid}
section.long{break-inside:auto}section+section.long{break-before:page}
h2{display:flex;align-items:center;gap:6px;margin:0 0 4px;font-size:11.5pt;font-weight:800}
.avgkey{display:inline-flex;align-items:center;gap:5px;margin-left:auto;font-size:9.5pt;font-weight:600;color:#4e5968}.avgkey i{width:18px;border-top:2px dashed #c2410c}.avgkey b{color:#c2410c;font-weight:800}
h2::before{content:"";width:4px;height:13px;border-radius:2px;background:var(--c,#c2410c)}
table{width:100%;border-collapse:collapse;font-variant-numeric:tabular-nums}
th,td{border:1px solid #c9d0db;padding:2px 6px;text-align:center;vertical-align:middle}
th{font-weight:700;font-size:9.5pt;background:var(--h,#f3f5f8)}
td{font-size:9.5pt}
thead{display:table-header-group}tr{break-inside:avoid}
.sheet>thead>tr>td,.sheet>tbody>tr>td,.sheet>tfoot>tr>td{border:0;padding:0 11mm;text-align:left;vertical-align:top;font-size:inherit}
.sheet>thead>tr>td{height:12mm}.sheet>tfoot>tr>td{height:10mm}.sheet>tfoot{display:table-footer-group}.sheet>tbody>tr{break-inside:auto}
.kpi th{width:16.6%}.kpi td{font-size:12pt;font-weight:800}
.dot{display:inline-block;width:8px;height:8px;margin-right:4px;border-radius:50%;vertical-align:1px}
.mean{display:flex;align-items:center;gap:6px}.mean i{flex:1;height:8px;border-radius:4px;background:#eef0f3;position:relative;overflow:hidden}.mean i b{position:absolute;left:0;top:0;bottom:0;background:#2457c5;border-radius:4px}.mean span{min-width:38px;text-align:right;font-weight:700}
.up{color:#13804f;font-weight:700}.down{color:#c2410c;font-weight:700}
.g{display:inline-block;min-width:34px;padding:0 5px;border-radius:5px;font-weight:700;font-size:9.5pt}
.students td,.students th{padding:2.5px 5px;font-size:9.5pt}
.students tbody tr:nth-child(even) td{background:#fafbfc}
.note{margin:4px 0 0;font-size:9pt;color:#6b7684}`;

export function buildGradePrintHtml({ items, subject, viewTitle, rows, allRows, scoreOf, cutoffs, system, maxScore, combined, achievement, studentScope, studentOrder = "sid" }) {
  const scored = allRows.map(row => ({ row, score: scoreOf(row), grade: row.grade })).filter(p => Number.isFinite(p.score));
  const st = statsOf(scored.map(p => p.score));
  const digits = combined ? 2 : 1;
  const now = new Date();
  const stamp = `${now.getFullYear()}.${String(now.getMonth() + 1).padStart(2, "0")}.${String(now.getDate()).padStart(2, "0")} ${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
  const parts = [];
  if (items.summary) parts.push(`<section style="--c:#c2410c"><h2>요약 지표</h2><table class="kpi" style="--h:#fff1e8"><thead><tr><th>산출 인원</th><th>평균</th><th>중앙값</th><th>표준편차</th><th>최고</th><th>최저</th></tr></thead><tbody><tr><td>${st.count}명</td><td>${fmt(st.mean, 1)}</td><td>${fmt(st.median, 1)}</td><td>${fmt(st.sd, 1)}</td><td>${fmt(st.max, digits)}</td><td>${fmt(st.min, digits)}</td></tr></tbody></table></section>`);
  if (items.cutoffs) {
    const total = cutoffs.reduce((t, c) => t + c.count, 0);
    parts.push(`<section style="--c:#c2410c"><h2>등급컷</h2><table style="--h:#fff1e8"><thead><tr><th>등급</th><th>기준 인원</th><th>실제 인원</th><th>비율</th><th>등급컷(최저)</th><th>최고</th></tr></thead><tbody>${cutoffs.map(c => `<tr><td><span class="dot" style="background:${gradeHex(c.grade, system)}"></span>${c.grade}등급</td><td>${c.target}명</td><td><b>${c.count}명</b></td><td>${total ? ((c.count / total) * 100).toFixed(1) : "0.0"}%</td><td><b>${fmt(c.min, digits)}</b></td><td>${fmt(c.max, digits)}</td></tr>`).join("")}</tbody></table></section>`);
  }
  if (items.histogram) parts.push(`<section style="--c:#2457c5"><h2 title="막대 = 점수 구간별 학생 수 · 막대 색 = 등급 · 점선 = 등급컷">점수 분포<span class="avgkey"><i></i>평균 <b>${fmt(st.mean, 1)}</b></span></h2>${histogramSvg(scored, cutoffs, system, maxScore, st.mean)}</section>`);
  if (items.classes) {
    const groups = new Map();
    scored.forEach(p => { const k = Number(p.row.classNumber) || 0; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(p); });
    const list = [...groups.entries()].sort((a, b) => a[0] - b[0]).map(([cls, ps]) => ({ cls, s: statsOf(ps.map(p => p.score)), by: ps.reduce((acc, p) => { acc[p.grade] = (acc[p.grade] || 0) + 1; return acc; }, {}) }));
    const top = Number(maxScore) || 100;
    parts.push(`<section style="--c:#2457c5"><h2>반별 비교</h2><table style="--h:#eef3fc"><thead><tr><th>반</th><th>인원</th><th style="width:28%">평균</th><th>전체 대비</th><th>중앙값</th><th>최고</th><th>최저</th>${cutoffs.map(c => `<th><span class="dot" style="background:${gradeHex(c.grade, system)}"></span>${c.grade}</th>`).join("")}</tr></thead><tbody>${list.map(({ cls, s, by }) => { const diff = s.mean - st.mean; return `<tr><td><b>${cls ? `${cls}반` : "-"}</b></td><td>${s.count}</td><td><div class="mean"><i><b style="width:${Math.max(0, Math.min(100, (s.mean / top) * 100))}%"></b></i><span>${fmt(s.mean, 1)}</span></div></td><td class="${diff >= 0 ? "up" : "down"}">${diff >= 0 ? "+" : ""}${fmt(diff, 1)}</td><td>${fmt(s.median, 1)}</td><td>${fmt(s.max, digits)}</td><td>${fmt(s.min, digits)}</td>${cutoffs.map(c => `<td>${by[c.grade] || 0}</td>`).join("")}</tr>`; }).join("")}</tbody></table></section>`);
  }
  if (items.achievement && combined && achievement?.length) {
    const total = achievement.reduce((t, a) => t + a.count, 0);
    parts.push(`<section style="--c:#c2410c"><h2>성취도 분포</h2><table style="--h:#fff1e8"><thead><tr><th>성취도</th>${achievement.map((a, i) => `<th><span class="dot" style="background:${a.label === "미도달" ? "#3d4148" : Q5[i]}"></span>${esc(a.label)}</th>`).join("")}<th>합계</th></tr></thead><tbody><tr><td>인원</td>${achievement.map(a => `<td><b>${a.count}</b></td>`).join("")}<td>${total}</td></tr><tr><td>비율</td>${achievement.map(a => `<td>${total ? ((a.count / total) * 100).toFixed(1) : "0.0"}%</td>`).join("")}<td>100%</td></tr></tbody></table></section>`);
  }
  if (items.students) {
    const list = (studentScope === "filtered" ? rows : allRows).filter(row => !row.excluded);
    const sorted = sortPrintRows(list, studentOrder);
    parts.push(`<section class="long" style="--c:#191f28"><h2>학생 표 · ${sorted.length}명 · ${studentOrder === "rank" ? "석차순" : "학번순"}</h2><table class="students"><thead><tr><th>반</th><th>번호</th><th>학번</th><th>이름</th><th>${combined ? "환산점수" : "점수"}</th>${combined ? "<th>원점수</th>" : ""}<th>석차</th><th>등급</th>${combined ? "<th>성취도</th>" : ""}</tr></thead><tbody>${sorted.map(row => `<tr><td>${esc(row.classNumber || "-")}</td><td>${esc(row.number || "-")}</td><td>${esc(row.sid)}</td><td>${esc(row.name || "")}</td><td><b>${fmt(scoreOf(row), digits)}</b></td>${combined ? `<td>${esc(row.officialScore ?? "-")}</td>` : ""}<td>${row.rank || "-"}${row.tieCount > 1 ? ` (${row.tieCount})` : ""}</td><td>${row.grade ? `<span class="g" style="background:${gradeHex(row.grade, system)}22;color:#191f28;box-shadow:inset 0 0 0 1px ${gradeHex(row.grade, system)}">${row.grade}</span>` : "-"}</td>${combined ? `<td>${esc(row.achievement || "-")}</td>` : ""}</tr>`).join("")}</tbody></table>${studentScope === "filtered" ? `<p class="note">화면에서 걸러 본 학생만 인쇄했습니다.</p>` : ""}</section>`);
  }
  const title = `${subject || "과목"} · ${viewTitle}`;
  return `<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>${esc(title)} 성적</title><style>${CSS}</style></head><body><table class="sheet"><thead><tr><td></td></tr></thead><tfoot><tr><td></td></tr></tfoot><tbody><tr><td><header><div><h1>${esc(subject || "과목")} 성적 결과</h1><p>${esc(viewTitle)} · 산출 ${st.count}명</p></div><time>${stamp} 출력</time></header>${parts.join("") || "<p>인쇄할 항목을 골라 주세요.</p>"}</td></tr></tbody></table></body></html>`;
}

export function printHtml(html, title = "성적 인쇄") {
  if (typeof document === "undefined") return;
  const frame = document.createElement("iframe");
  frame.title = title;
  frame.style.cssText = "position:fixed;left:-10000px;top:0;width:900px;height:1200px;border:0";
  frame.onload = () => { window.setTimeout(() => { try { frame.contentWindow?.focus(); frame.contentWindow?.print(); } catch { frame.remove(); } }, 300); };
  frame.srcdoc = html;
  document.body.appendChild(frame);
  window.setTimeout(() => frame.remove(), 300000);
}

const PREF_KEY = "kd_grade_print_items_v1";
const readPrefs = () => { try { return JSON.parse(localStorage.getItem(PREF_KEY) || "null") || null; } catch { return null; } };

export function GradePrintDialog({ open, onClose, onPrint, combined, filtered, total }) {
  const [items, setItems] = React.useState(() => readPrefs()?.items || { summary: true, cutoffs: true, histogram: true, classes: true, achievement: true, students: false });
  const [scope, setScope] = React.useState(() => readPrefs()?.scope || "all");
  const [order, setOrder] = React.useState(() => (readPrefs()?.order === "rank" ? "rank" : "sid"));
  const firstRef = React.useRef(null);
  React.useEffect(() => {
    if (!open) return undefined;
    firstRef.current?.focus();
    const onKey = event => { if (event.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);
  if (!open) return null;
  const list = PRINT_ITEMS.filter(([key]) => key !== "achievement" || combined);
  const any = list.some(([key]) => items[key]);
  const go = () => { try { localStorage.setItem(PREF_KEY, JSON.stringify({ items, scope, order })); } catch { /* 기억 못 해도 인쇄는 그대로 */ } onPrint(items, scope, order); onClose(); };
  return <div className="kpd-back" onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}>
    <div className="kpd" role="dialog" aria-modal="true" aria-labelledby="kpd-title">
      <div className="kpd-head"><b id="kpd-title"><Printer size={17} aria-hidden="true" /> 인쇄할 항목</b><button type="button" data-kdn-bare className="kpd-x" onClick={onClose} aria-label="닫기"><X size={18} /></button></div>
      <div className="kpd-list">
        {list.map(([key, label], index) => <label key={key} className={items[key] ? "is-on" : ""}>
          <input ref={index === 0 ? firstRef : undefined} type="checkbox" checked={!!items[key]} onChange={event => setItems(current => ({ ...current, [key]: event.target.checked }))} />
          <span>{label}</span>
        </label>)}
      </div>
      {items.students && filtered > 0 && <div className="kpd-scope" role="radiogroup" aria-label="학생 표 범위">
        <span>학생 표</span>
        <button type="button" data-kdn-bare role="radio" aria-checked={scope === "all"} className={scope === "all" ? "is-on" : ""} onClick={() => setScope("all")}>전체 {total}명</button>
        <button type="button" data-kdn-bare role="radio" aria-checked={scope === "filtered"} className={scope === "filtered" ? "is-on" : ""} onClick={() => setScope("filtered")}>걸러 본 {filtered}명</button>
      </div>}
      {items.students && <div className="kpd-scope" role="radiogroup" aria-label="학생 표 순서">
        <span>학생 순서</span>
        {[["sid", "학번순"], ["rank", "석차순"]].map(([key, label]) => <button key={key} type="button" data-kdn-bare role="radio" aria-checked={order === key} className={order === key ? "is-on" : ""} onClick={() => setOrder(key)}>{label}</button>)}
      </div>}
      <div className="kpd-foot"><button type="button" className="kpd-cancel" onClick={onClose}>취소</button><button type="button" className="kpd-go" disabled={!any} onClick={go}><Printer size={15} aria-hidden="true" /> 인쇄·PDF</button></div>
    </div>
  </div>;
}
