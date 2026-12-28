// 학생 성적 비교(교사용) 시각화와 인쇄. 값은 Grades.jsx의 buildStudentComparisonRow 결과를 그대로 씁니다.
import React from "react";
import { GradeTrendLine, TrendLegend, trendSegments, trendKeyText } from "./GradeTrendLine.jsx";

export const COMPARE_COLORS = ["#e2531a", "#2563eb", "#16a34a", "#9333ea", "#0891b2", "#ca8a04", "#db2777", "#475569"];
const SEMS = ["1-1", "1-2", "2-1", "2-2", "3-1", "3-2"];
const fmt = value => (value == null || !Number.isFinite(Number(value)) ? "-" : Number(value).toFixed(2));
const esc = value => String(value ?? "").replace(/[&<>"]/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[ch]));

function rowScale(rows) { return rows.some(row => row.gradeSystem === 9) ? 9 : 5; }

// 학기별 전과목 평균을 학생마다 다른 색 선으로 겹쳐 그립니다(세로축은 값이 있는 구간만 확대).
function trendSvg(rows, { width = 560, height = 230 } = {}) {
  const actual = SEMS.filter(key => rows.some(row => row.trend.some(item => item.key === key && Number.isFinite(item.value))));
  const used = SEMS.slice(SEMS.indexOf(actual[0]), SEMS.indexOf(actual.at(-1)) + 1);
  const values = rows.flatMap(row => row.trend.map(item => item.value)).filter(Number.isFinite);
  if (!used.length || !values.length) return null;
  const lo = Math.max(1, Math.floor((Math.min(...values) - 0.2) * 10) / 10);
  const hi = Math.max(lo + 0.6, Math.ceil((Math.max(...values) + 0.2) * 10) / 10);
  const padL = 38, padR = 16, top = 16, bottom = 30;
  const x = key => (used.length === 1 ? (padL + width - padR) / 2 : padL + (used.indexOf(key) * (width - padL - padR)) / (used.length - 1));
  const y = value => top + ((value - lo) / (hi - lo)) * (height - top - bottom);
  const ticks = [lo, (lo + hi) / 2, hi];
  return { width, height, used, x, y, ticks };
}

// 학기가 비었으면 양쪽 학기 사이를 잇지 않는다. 화면과 인쇄에 같은 선분을 그린다.
function trendPoints(row, chart) {
  const slots = chart.used.map(key => {
    const value = row.trend.find(item => item.key === key)?.value;
    return Number.isFinite(value) ? { x:chart.x(key), y:chart.y(value), key, value } : null;
  });
  return { points:slots.filter(Boolean), slots };
}

export function CompareOverview({ rows = [], ranked, group = "전과목", colors = COMPARE_COLORS, compact = false }) {
  const scale = rowScale(rows);
  const ordered = rows.slice().sort((a, b) => (ranked.get(a.sid) || 99) - (ranked.get(b.sid) || 99));
  // 다크 모드에서 범례의 배경만 자동 변환되지 않도록 선·점·막대에 같은 변수를 쓴다.
  const seriesColor = i => `var(--cmp-series-${i}, ${colors[i % colors.length]})`;
  const panelRef = React.useRef(null);
  const [width, setWidth] = React.useState(compact ? 660 : 560);
  const narrow = width < 470;
  const chart = trendSvg(rows, { width, height:narrow ? 184 : 220 });
  const hasChart = Boolean(chart);
  React.useEffect(() => {
    if (!hasChart || !panelRef.current || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(([entry]) => {
      // 뷰포트가 넓어도 학생 선택 목록이나 메뉴가 펼쳐지면 그래프 칸은 좁아진다.
      const next = Math.round(entry.contentRect.width);
      if (next > 0) setWidth(Math.max(180, Math.min(next,740)));
    });
    observer.observe(panelRef.current);
    return () => observer.disconnect();
  }, [hasChart]);
  return <div className="kdn-cmp">
    <section className="kdn-cmp-card">
      <div className="kdn-cmp-head"><b>선택 학생 내신 순위</b><span>{group} · 막대가 길수록 좋은 성적</span></div>
      <div className="kdn-cmp-bars">{ordered.map(row => {
        const color = seriesColor(rows.indexOf(row));
        const value = row.overall?.primary;
        const ratio = value == null ? 0 : Math.max(0.04, Math.min(1, (scale + 0.5 - value) / (scale - 0.5)));
        return <div key={row.sid} className="kdn-cmp-bar">
          <span className="rk">{ranked.get(row.sid) || "-"}</span>
          <span className="nm"><i style={{ background: color }} />{row.name}<small>{row.classNumber}반 {row.number}번</small></span>
          <span className="tr"><i style={{ width: `${ratio * 100}%`, background: color }} /></span>
          <span className="vl"><b>{fmt(value)}</b>{row.overall?.converted != null && <small>{row.overall.statistical ? "통계 Beta" : "기존 환산"} {fmt(row.overall.converted)}</small>}</span>
        </div>;
      })}</div>
    </section>
    {chart && <section className="kdn-cmp-card" ref={panelRef}>
      <div className="kdn-cmp-head"><b>학기별 {group} 평균</b><span>위로 갈수록 좋은 성적</span></div>
      {chart.used.length > 1 && <TrendLegend/>}
      <svg viewBox={`0 0 ${chart.width} ${chart.height}`} className="kdn-cmp-svg" role="img" aria-label={`학생별 학기 ${group} 평균 추이`}>
        {chart.ticks.map(tick => <g key={tick}><line x1={36} x2={chart.width - 12} y1={chart.y(tick)} y2={chart.y(tick)} className="grid" /><text x={2} y={chart.y(tick) + 4} className="axis">{tick.toFixed(1)}</text></g>)}
        {chart.used.map((key, i) => <text key={key} x={chart.x(key)} y={chart.height - 8} textAnchor={narrow ? "middle" : chart.used.length > 1 && i === 0 ? "start" : chart.used.length > 1 && i === chart.used.length - 1 ? "end" : "middle"} className="sem">{narrow ? key : key.replace("-", "학년 ")+"학기"}</text>)}
        {rows.map((row, index) => {
          const color = seriesColor(index);
          const { points, slots } = trendPoints(row, chart);
          return <g key={row.sid}>
            <GradeTrendLine points={slots} stroke={color} strokeWidth={2.5}/>
            {points.map(({ x, y, key, value }) => <circle key={key} cx={x} cy={y} r="4.5" fill={color} stroke="var(--kdn-surface, #fff)" strokeWidth="2"><title>{`${row.name} ${key} ${fmt(value)}`}</title></circle>)}
            {rows.length <= (compact || narrow ? 1 : 3) && points.map(({ x, y, key, value }, i) => <text key={`t${key}`} x={x} y={y - 9} textAnchor={narrow ? "middle" : i === 0 ? "start" : i === points.length - 1 ? "end" : "middle"} fontSize="13" fontWeight="800" fill={color}>{fmt(value)}</text>)}
          </g>;
        })}
      </svg>
      <div className="kdn-cmp-legend">{rows.map((row, index) => <span key={row.sid}><i style={{ background: seriesColor(index) }} />{row.name}{rows.some(other=>other!==row && other.name===row.name) && " "+row.sid}</span>)}</div>
    </section>}
  </div>;
}

// 학기별 평균 칩: 학기 이름(작은 회색)과 등급(굵은 숫자)을 칸으로 나눠 한눈에 구분합니다.
export function SemesterChips({ trend = [] }) {
  if (!trend.length) return <span style={{ color: "#a0a9b6" }}>-</span>;
  // 클래식 화면에는 새 UI 스타일시트가 없으므로 인라인 스타일(변수 + 기본값)로 그립니다.
  return <div style={{ display: "flex", gap: 5, flexWrap: "wrap" }}>{trend.map(item => <span key={item.key} style={{ display: "inline-flex", alignItems: "stretch", borderRadius: 8, overflow: "hidden", border: "1px solid var(--kdn-line, #dfe5ec)" }}>
    <small style={{ display: "flex", alignItems: "center", padding: "4px 7px", background: "var(--kdn-surface-2, #f1f5f9)", fontSize: 11.5, fontWeight: 600, color: "var(--kdn-muted, #64748b)" }}>{item.key.replace("-", "학년 ")}학기</small>
    <b style={{ display: "flex", alignItems: "center", padding: "4px 8px", fontSize: 14, fontWeight: 800, color: "var(--kdn-ink, #1f2430)", fontVariantNumeric: "tabular-nums" }}>{fmt(item.value)}</b>
  </span>)}</div>;
}

export function printGradeComparison(rows = [], ranked = new Map(), currentGrade = "", title = "", { metric = "overall", group = "전과목", colors = COMPARE_COLORS, keepOrder = false } = {}) {
  if (typeof document === "undefined" || !rows.length) return;
  // 선택한 기준은 순위와 추이에만 적용한다. 누적 내신 네 열은 각각의 원래 값이다.
  if (metric !== "overall") rows = rows.map(row => ({ ...row, trend: row.trendsBy?.[metric] || [] }));
  const chart = rows.length <= 8 ? trendSvg(rows, { width: 700, height: 230 }) : null;
  const svg = chart ? `<svg viewBox="0 0 ${chart.width} ${chart.height}" width="100%" style="max-height:62mm">${chart.ticks.map(t => `<line x1="36" x2="${chart.width - 12}" y1="${chart.y(t)}" y2="${chart.y(t)}" stroke="#dde3ea"/><text x="2" y="${chart.y(t) + 4}" font-size="11" fill="#64748b">${t.toFixed(1)}</text>`).join("")}${chart.used.map(k => `<text x="${chart.x(k)}" y="${chart.height - 8}" font-size="11" text-anchor="middle" fill="#475569">${k}</text>`).join("")}${rows.map((row, i) => { const c = colors[i % colors.length];
    const { points, slots } = trendPoints(row, chart);
    return trendSegments(slots).map(({coordinates,dash}) =>
      `<polyline points="${coordinates}" fill="none" stroke="${c}" stroke-width="2.5" stroke-linecap="round" stroke-dasharray="${dash}"/>`).join("") +
      points.map(({ x, y }) => `<circle cx="${x}" cy="${y}" r="3.5" fill="${c}"/>`).join("");
 }).join("")}</svg>` : "";
  const cell = value => (value ? `<b>${fmt(value.primary)}</b>${value.converted != null ? `<br><small>${value.statistical ? "통계 Beta" : "기존 환산"} ${fmt(value.converted)}</small>` : ""}` : "-");
  const ordered = keepOrder ? rows : rows.slice().sort((a, b) => (ranked.get(a.sid) || Infinity) - (ranked.get(b.sid) || Infinity));
  const body = ordered.map(row => `<tr><td class="c">${ranked.get(row.sid) || "-"}</td><td><span class="dot" style="background:${colors[rows.indexOf(row) % colors.length]}"></span><b>${esc(row.name)}</b><br><small>${esc(row.sid)} · ${esc(row.classNumber)}반 ${esc(row.number)}번</small></td><td class="c">${cell(row.overall)}</td><td class="c">${cell(row.coreAll)}</td><td class="c">${cell(row.coreScience)}</td><td class="c">${cell(row.coreSocial)}</td><td>${row.trend.map(it => `<span class="chip"><small>${esc(it.key)}</small> <b>${fmt(it.value)}</b></span>`).join(" ")}</td></tr>`).join("");
  const css = `@page{size:A4 landscape;margin:10mm}*{box-sizing:border-box}body{margin:0;font:9.5pt/1.4 Pretendard,"Malgun Gothic",sans-serif;color:#1f2430;-webkit-print-color-adjust:exact;print-color-adjust:exact}
    header{display:flex;justify-content:space-between;align-items:flex-end;border-bottom:2px solid #1f2430;padding-bottom:6px;margin-bottom:8px}h1{margin:0;font-size:15pt}header span{font-size:8.5pt;color:#64748b}
    table{width:100%;border-collapse:collapse;margin-top:8px}th,td{border:1px solid #cbd5e1;padding:5px 6px;vertical-align:middle}th{background:#f1f5f9;font-size:8.5pt}td.c{text-align:center}small{color:#64748b;font-size:7.5pt}
    .dot{display:inline-block;width:8px;height:8px;border-radius:99px;margin-right:5px}.chip{display:inline-block;border:1px solid #e2e8f0;border-radius:5px;padding:1px 5px;margin:1px;font-size:8pt}`;
  const html = `<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>학생 성적 비교</title><style>${css}</style></head><body><header><h1>${esc(title || `학생 성적 비교 · ${currentGrade}학년`)} ${rows.length}명</h1>${chart?.used.length>1 ? `<span>${trendKeyText}</span>` : ""}<span>순위·추이 기준 ${esc(group)} · 출력 ${new Date().toLocaleDateString("ko-KR")}</span></header>${svg}<table><thead><tr><th>순위</th><th>학생</th><th>전과목 누적</th><th>국·영·수·사·과</th><th>국·영·수·과</th><th>국·영·수·사</th><th>학기별 ${esc(group)} 평균</th></tr></thead><tbody>${body}</tbody></table></body></html>`;
  const frame = document.createElement("iframe");
  frame.title = "학생 성적 비교 인쇄";
  frame.style.cssText = "position:fixed;left:-10000px;top:0;width:1100px;height:760px;border:0";
  frame.onload = () => { try { frame.contentWindow?.focus(); frame.contentWindow?.print(); } catch { frame.remove(); } };
  frame.srcdoc = html;
  document.body.appendChild(frame);
  window.setTimeout(() => frame.remove(), 300000);
}
