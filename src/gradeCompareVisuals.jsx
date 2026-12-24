// 학생별 비교(교사용) 시각화와 인쇄. 값은 Grades.jsx의 buildStudentComparisonRow 결과를 그대로 씁니다.
import React from "react";
import { Rank } from "./ClassGradeScreens.jsx";

const COMPARE_COLORS = ["#e2531a", "#2563eb", "#16a34a", "#9333ea", "#0891b2", "#ca8a04", "#db2777", "#475569"];
const SEMS = ["1-1", "1-2", "2-1", "2-2", "3-1", "3-2"];
const fmt = value => (value == null || !Number.isFinite(Number(value)) ? "-" : Number(value).toFixed(2));
const esc = value => String(value ?? "").replace(/[&<>"]/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[ch]));


// 값이 있는 구간만 보이는 세로축과 딱 떨어지는 눈금.
function gradeRange(values) {
  const lo = Math.max(1, Math.floor((Math.min(...values) - 0.2) * 10) / 10);
  const hi = Math.max(lo + 0.6, Math.ceil((Math.max(...values) + 0.2) * 10) / 10);
  const step = hi - lo > 3 ? 1 : hi - lo > 1.2 ? 0.5 : 0.2;
  const ticks = [];
  for (let tick = Math.ceil(lo / step - 1e-9) * step; tick <= hi + 1e-9; tick += step) ticks.push(Math.round(tick * 10) / 10);
  return { lo, hi, ticks };
}

// 학기별 전과목 평균을 학생마다 다른 색 선으로 겹쳐 그립니다(세로축은 값이 있는 구간만 확대).
function trendSvg(rows, { width = 560, height = 230 } = {}) {
  const used = SEMS.filter(key => rows.some(row => row.trend.some(item => item.key === key)));
  const values = rows.flatMap(row => row.trend.map(item => Number(item.value))).filter(Number.isFinite);
  if (!used.length || !values.length) return null;
  const { lo, hi, ticks } = gradeRange(values);
  const padL = 38, padR = 16, top = 16, bottom = 30;
  const x = key => (used.length === 1 ? (padL + width - padR) / 2 : padL + (used.indexOf(key) * (width - padL - padR)) / (used.length - 1));
  const y = value => top + ((value - lo) / (hi - lo)) * (height - top - bottom);
  return { width, height, used, x, y, ticks };
}

// 화면의 비교 그래프: 왼쪽은 누적 내신 순위, 오른쪽은 학기별 추이(선 끝에 이름).
export function CompareOverview({ items = [], terms = [], group = "전교과" }) {
  const scale = items.some(item => item.scale === 9) ? 9 : 5;
  const values = items.flatMap(item => item.terms).filter(value => value != null);
  const width = 700, height = 330, left = 40, right = 128, top = 14, bottom = 34;
  const range = values.length ? gradeRange(values) : null;
  const x = index => terms.length === 1 ? left + 40 : left + 14 + index * (width - left - right - 14) / (terms.length - 1);
  const y = value => top + (value - range.lo) / (range.hi - range.lo) * (height - top - bottom);
  const lines = !range ? [] : items.map(item => ({ ...item, points: item.terms.map((value, index) => value == null ? null : [x(index), y(value), value]) }));
  // 선 끝 이름이 겹치지 않게 위아래로 17px씩 벌린다.
  const names = lines.map(line => { const last = line.points.filter(Boolean).at(-1); return last && { ...line, at: last, y: last[1] }; }).filter(Boolean).sort((a, b) => a.y - b.y);
  names.forEach((name, index) => { if (index) name.y = Math.max(name.y, names[index - 1].y + 17); });
  for (let index = names.length - 1, floor = height - bottom + 4; index >= 0; index--) { names[index].y = Math.min(names[index].y, floor); floor = names[index].y - 17; }
  return <div className="kg-compare">
    <section className="kg-card kg-side"><h4>누적 내신 순위</h4>
      <ol className="kg-bars is-people" style={{ "--n": items.length }}>{items.map(item => <li key={item.sid} title={item.nine != null ? `9등급 환산 ${fmt(item.nine)}` : undefined}>
        <Rank value={item.rank} /><span><b>{item.name}</b><small>{item.classNumber}반 {item.number}번</small></span>
        <u aria-hidden="true"><i data-tone={item.tone} style={{ width: `${item.value == null ? 0 : Math.max(4, Math.min(100, (scale + 0.5 - item.value) / (scale - 0.5) * 100))}%` }} /></u>
        <strong>{item.value == null ? "–" : fmt(item.value)}</strong></li>)}</ol>
    </section>
    {range && <section className="kg-card kg-side"><h4>학기별 {group} 평균</h4>
      <svg viewBox={`0 0 ${width} ${height}`} className="kg-lines" role="img" aria-label={`학생별 학기 ${group} 평균 추이`}>
        {range.ticks.map(tick => <g key={tick}><line x1={left} x2={width - right + 10} y1={y(tick)} y2={y(tick)} className="grid" /><text x={left - 8} y={y(tick) + 5} textAnchor="end">{tick.toFixed(1)}</text></g>)}
        {terms.map((term, index) => <text key={term} x={x(index)} y={height - 8} textAnchor={index ? index === terms.length - 1 ? "end" : "middle" : "start"}>{term}</text>)}
        {lines.map(line => <g key={line.sid} data-tone={line.tone}>
          <path d={line.points.map((point, index) => point ? `${line.points[index - 1] ? "L" : "M"}${point[0]},${point[1]}` : "").join(" ")} />
          {line.points.map((point, index) => point && <circle key={index} cx={point[0]} cy={point[1]} r="5"><title>{`${line.name} ${terms[index]} ${fmt(point[2])}`}</title></circle>)}
          {items.length === 1 && line.points.map((point, index) => point && <text key={`v${index}`} className="val" x={point[0]} y={point[1] - 12} textAnchor="middle">{fmt(point[2])}</text>)}
        </g>)}
        {names.map(name => <g key={name.sid} data-tone={name.tone}><path className="tie" d={`M${name.at[0] + 8},${name.at[1]}L${width - right + 16},${name.y}`} /><text className="who" x={width - right + 21} y={name.y + 5}>{name.name}</text></g>)}
      </svg>
    </section>}
  </div>;
}

export function printGradeComparison(rows = [], ranked = new Map(), currentGrade = "", title = "", { metric = "overall", group = "전과목", colors = COMPARE_COLORS, keepOrder = false } = {}) {
  if (typeof document === "undefined" || !rows.length) return;
  // 선택한 기준은 순위와 추이에만 적용한다. 누적 내신 네 열은 각각의 원래 값이다.
  if (metric !== "overall") rows = rows.map(row => ({ ...row, trend: row.trendsBy?.[metric] || [] }));
  const chart = rows.length <= 8 ? trendSvg(rows, { width: 700, height: 230 }) : null;
  const svg = chart ? `<svg viewBox="0 0 ${chart.width} ${chart.height}" width="100%" style="max-height:62mm">${chart.ticks.map(t => `<line x1="36" x2="${chart.width - 12}" y1="${chart.y(t)}" y2="${chart.y(t)}" stroke="#dde3ea"/><text x="2" y="${chart.y(t) + 4}" font-size="11" fill="#64748b">${t.toFixed(1)}</text>`).join("")}${chart.used.map(k => `<text x="${chart.x(k)}" y="${chart.height - 8}" font-size="11" text-anchor="middle" fill="#475569">${k}</text>`).join("")}${rows.map((row, i) => { const c = colors[i % colors.length]; const pts = row.trend.filter(it => chart.used.includes(it.key)).map(it => [chart.x(it.key), chart.y(Number(it.value))]); return (pts.length > 1 ? `<polyline points="${pts.map(p => p.join(",")).join(" ")}" fill="none" stroke="${c}" stroke-width="2.5"/>` : "") + pts.map(([px, py]) => `<circle cx="${px}" cy="${py}" r="3.5" fill="${c}"/>`).join(""); }).join("")}</svg>` : "";
  const cell = value => (value ? `<b>${fmt(value.primary)}</b>${value.converted != null ? `<br><small>9환산 ${fmt(value.converted)}</small>` : ""}` : "-");
  const ordered = keepOrder ? rows : rows.slice().sort((a, b) => (ranked.get(a.sid) || Infinity) - (ranked.get(b.sid) || Infinity));
  const body = ordered.map(row => `<tr><td class="c">${ranked.get(row.sid) || "-"}</td><td><span class="dot" style="background:${colors[rows.indexOf(row) % colors.length]}"></span><b>${esc(row.name)}</b><br><small>${esc(row.sid)} · ${esc(row.classNumber)}반 ${esc(row.number)}번</small></td><td class="c">${cell(row.overall)}</td><td class="c">${cell(row.coreAll)}</td><td class="c">${cell(row.coreScience)}</td><td class="c">${cell(row.coreSocial)}</td><td>${row.trend.map(it => `<span class="chip"><small>${esc(it.key)}</small> <b>${fmt(it.value)}</b></span>`).join(" ")}</td></tr>`).join("");
  const css = `@page{size:A4 landscape;margin:10mm}*{box-sizing:border-box}body{margin:0;font:9.5pt/1.4 Pretendard,"Malgun Gothic",sans-serif;color:#1f2430;-webkit-print-color-adjust:exact;print-color-adjust:exact}
    header{display:flex;justify-content:space-between;align-items:flex-end;border-bottom:2px solid #1f2430;padding-bottom:6px;margin-bottom:8px}h1{margin:0;font-size:15pt}header span{font-size:8.5pt;color:#64748b}
    table{width:100%;border-collapse:collapse;margin-top:8px}th,td{border:1px solid #cbd5e1;padding:5px 6px;vertical-align:middle}th{background:#f1f5f9;font-size:8.5pt}td.c{text-align:center}small{color:#64748b;font-size:7.5pt}
    .dot{display:inline-block;width:8px;height:8px;border-radius:99px;margin-right:5px}.chip{display:inline-block;border:1px solid #e2e8f0;border-radius:5px;padding:1px 5px;margin:1px;font-size:8pt}`;
  const html = `<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>학생별 비교</title><style>${css}</style></head><body><header><h1>${esc(title || `학생별 비교 · ${currentGrade}학년`)} ${rows.length}명</h1><span>순위·추이 기준 ${esc(group)} · 출력 ${new Date().toLocaleDateString("ko-KR")}</span></header>${svg}<table><thead><tr><th>순위</th><th>학생</th><th>전과목 누적</th><th>국·영·수·사·과</th><th>국·영·수·과</th><th>국·영·수·사</th><th>학기별 ${esc(group)} 평균</th></tr></thead><tbody>${body}</tbody></table></body></html>`;
  const frame = document.createElement("iframe");
  frame.title = "학생별 비교 인쇄";
  frame.style.cssText = "position:fixed;left:-10000px;top:0;width:1100px;height:760px;border:0";
  frame.onload = () => { try { frame.contentWindow?.focus(); frame.contentWindow?.print(); } catch { frame.remove(); } };
  frame.srcdoc = html;
  document.body.appendChild(frame);
  window.setTimeout(() => frame.remove(), 300000);
}
