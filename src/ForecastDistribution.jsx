import React, { useEffect, useRef, useState } from "react";
import { forecastBins } from "./forecastBins.js";
import "./forecastDistribution.css";

const pct = (n, total) => total ? (100 * n / total).toFixed(1) + "%" : "—";
const points = n => n == null ? "—" : n.toFixed(2);

function groupLabel(row) {
  return row.grade ? row.grade + "등급" : row.label;
}

function belongs(student, row) {
  return !row || (row.grade ? student.grade === row.grade : student.fAch === row.label);
}

// 원본 행의 등급과 성취도를 사용한다. 좁은 차트에서는 이웃한 두 구간을 합치되
// 경계 점수와 만점의 소속은 forecastBins에서 결정한 그대로 유지한다.
function ScorePlot({ rows, now, active, preview, nine, clear }) {
  const host = useRef(null);
  const [width, resize] = useState(600);
  const [hover, inspect] = useState(null);
  const [pinned, pin] = useState(null);
  const selection = active ? groupLabel(active) : "";
  useEffect(() => {
    inspect(null);
    pin(null);
  }, [selection]);
  useEffect(() => {
    const element = host.current;
    resize(element.clientWidth);
    if (!window.ResizeObserver) return;
    const observer = new ResizeObserver(([entry]) => resize(entry.contentRect.width));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const { bins: allBins, step, max } = forecastBins(rows, now);
  const first = allBins.findIndex(bin => bin.students.length || bin.current);
  const start = Math.min(12, Math.max(0, Math.floor((first - 1) / 2) * 2));
  const stride = width / (allBins.length - start) < 27 ? 2 : 1;
  const bins = [];
  for (let i = start; i < allBins.length; i += stride) {
    const group = allBins.slice(i, i + stride);
    const students = group.flatMap(bin => bin.students);
    bins.push({
      lo: group[0].lo, hi: group[group.length - 1].hi,
      current: group.reduce((sum, bin) => sum + bin.current, 0),
      count: students.length,
      selected: active ? students.filter(s => belongs(s, active)).length : students.length,
      students,
    });
  }
  const peak = Math.max(1, ...bins.map(b => Math.max(b.count, b.current)));
  const xStep = Math.max(width, 1) / bins.length;
  const height = preview ? 100 : nine ? 105 : 126;
  const reference = now.length > 0;
  const barWidth = Math.min(58, xStep * (reference ? .51 : .74));
  const gap = reference ? Math.max(2, xStep * .06) : 0;
  const previousWidth = reference ? Math.min(16, xStep * .22) : 0;
  const left = (xStep - barWidth - gap - previousWidth) / 2;
  const y = count => height - (count * height / peak);
  const tick = Math.max(1, Math.ceil(44 / xStep));
  const position = score => bins.findIndex(b => b.lo === score);
  const pinnedAt = position(pinned);
  const hoveredAt = position(hover);
  const peakAt = bins.reduce((best, bin, i) => bin.selected > bins[best].selected ? i : best, 0);
  const index = hoveredAt >= 0 ? hoveredAt : pinnedAt >= 0 ? pinnedAt : peakAt;
  const current = bins[index];
  const marker = active?.min == null ? null : width * (active.min - bins[0].lo) / (max - bins[0].lo);
  const activeDetail = active?.grade
    ? (active.min == null ? "" : "최저 "+points(active.min)+"점")
    : active?.range?.replace("↑"," 이상");
  const interval = bin => bin.lo + "점 이상 " + bin.hi + "점 " + (bin.hi === max ? "이하" : "미만");
  const description = bin => {
    const counts = new Map();
    for (const student of bin.students) counts.set(student.grade, (counts.get(student.grade) || 0) + 1);
    return [
      interval(bin), "예상 " + bin.count + "명",
      ...(active ? [selection + " " + bin.selected + "명"] : []),
      ...Array.from(counts, ([grade,n]) => grade === active?.grade ? "" : grade + "등급 " + n + "명").filter(Boolean),
      ...(reference ? ["현재 " + bin.current + "명"] : []),
    ].join(" · ");
  };
  const cursor = event => {
    const dest = { ArrowLeft: index - 1, ArrowDown: index - 1, ArrowRight: index + 1,
      ArrowUp: index + 1, Home: 0, End: bins.length - 1 };
    if (event.key === "Escape") { inspect(null); pin(null); }
    if (Object.hasOwn(dest, event.key)) {
      event.preventDefault();
      inspect(null);
      pin(bins[Math.min(bins.length - 1, Math.max(0, dest[event.key]))].lo);
    }
  };
  return <figure className="fp-plot">
    <figcaption>
      {reference && <span className="fp-now">현재 득점률{now.length !== rows.length && " "+now.length+"명"}</span>}
      <span className="fp-key">예상 인원</span>
      {active && <button type="button" data-kdn-bare className="fp-reset" onClick={clear}>
        {groupLabel(active)} {active.count}명{activeDetail && " · " + activeDetail} <span>전체 보기</span>
      </button>}
      <span className="fp-step">{step * stride}점 간격</span>
    </figcaption>
    <div className="fp-axis" ref={host} role="slider" tabIndex={0}
      aria-label="점수 구간별 인원" aria-valuemin={0} aria-valuemax={bins.length - 1}
      aria-valuenow={index} aria-valuetext={description(current)} onKeyDown={cursor}
      onPointerLeave={() => inspect(null)} onBlur={() => inspect(null)}>
      <svg width="100%" height={height+42} aria-hidden="true">
        <g transform="translate(0 19)">
          {[.25,.5,.75].map(n => <line key={n} x2={width} y1={n*height} y2={n*height} className="fp-gridline"/>)}
          {marker != null && <line x1={marker} x2={marker} y2={height} className="fp-marker" strokeDasharray="3 3"/>}
          {bins.map((bin,i) => {
            const x = left + previousWidth + gap;
            const label = bin.selected;
            return <g key={bin.lo} transform={`translate(${i*xStep} 0)`} data-current={i === index}>
              {i === index && <rect y="-17" width={xStep} height={height+17} rx="4" className="fp-focus"/>}
              {reference && bin.current > 0 && <rect x={left} width={previousWidth} y={y(bin.current)}
                height={height-y(bin.current)} rx="2" className="fp-reference"/>}
              {bin.count > 0 && <rect x={x} width={barWidth} y={y(bin.count)} height={height-y(bin.count)}
                rx="3" className={active ? "fp-rest" : "fp-bar"}/>}
              {active && label > 0 && <rect x={x} width={barWidth} y={y(label)}
                height={height-y(label)} rx="2" className="fp-selected"/>}
              {label > 0 && xStep >= String(label).length * 7.5 + 1 &&
                <text x={Math.min(x + barWidth/2, xStep - String(label).length * 3.9)}
                  y={y(label)-4} textAnchor="middle" className="fp-n">{label}</text>}
              {i%tick === 0 && (bins.length-i)*xStep>34 &&
                <text x={0} y={height+18} textAnchor={i===0?"start":"middle"}>{bin.lo}</text>}
              <rect x="0" y="-17" width={xStep} height={height+38} fill="transparent"
                onPointerMove={e => { if (e.pointerType !== "touch") inspect(bin.lo); }}
                onClick={() => pin(pinnedAt === i ? null : bin.lo)}>
                <title>{description(bin)}</title>
              </rect>
            </g>;
          })}
          <line x2={width} y1={height} y2={height} className="fp-baseline"/>
          {start>0 && <path d={`M0 ${height} l3 -4 4 8 3 -4`} fill="none" className="fp-baseline"/>}
          {marker != null && <path d={`M${marker} ${height}l-4 6h8z`} className="fp-marker"/>}
          <text x={width} y={height+18} textAnchor="end">{max}점</text>
        </g>
      </svg>
    </div>
    <div className="fp-readout" aria-hidden="true">
      <strong>{interval(current)}</strong>
      {reference && <span>현재 <b>{current.current}명</b></span>}
      <span className="fp-count">예상 <b>{current.count}명</b></span>
      {active && <b>{groupLabel(active)} {current.selected}명</b>}
      {hoveredAt < 0 && pinnedAt < 0 && current.selected > 0 && <small>최다 구간</small>}
    </div>
  </figure>;
}

function SummaryTable({ grades, list, active, choose, total }) {
  return <table className="fp-values" aria-label={grades ? "예상 등급별 최저 점수와 인원" : "예상 성취도별 기준과 인원"}>
    <thead><tr><th scope="col">{grades ? "등급" : "성취도"}</th><th scope="col">{grades ? "최저점" : "기준"}</th>
      <th scope="col">인원</th><th scope="col">비율</th></tr></thead>
    <tbody>{list.map(row => {
      const label = groupLabel(row);
      const rate = pct(row.count, total);
      return <tr key={label} data-selected={row === active}>
        <th scope="row"><button type="button" data-kdn-bare aria-label={label+" 분포 강조"}
          aria-pressed={row === active} onClick={() => choose(label)}>{label}</button></th>
        <td>{grades ? points(row.min) : row.range || "—"}</td>
        <td>{row.count}명</td>
        <td><span><i aria-hidden="true" style={{"--rate":rate}}/>{rate}</span></td>
      </tr>;
    })}</tbody>
  </table>;
}

export default function ForecastDistribution({ preview, rows, now, grades, achievement, filled, excluded }) {
  const [selection, select] = useState("");
  const active = [...grades, ...achievement].find(row => groupLabel(row) === selection);
  const choose = label => select(current => current === label ? "" : label);
  const total = rows.length;
  const hasTies = rows.some(row => row.tieCount > 1);
  return <div className="fp" data-nine={grades.length>5 || undefined} data-preview={preview || undefined}
    onKeyDown={e => {if (e.key === "Escape") select("");}}>
    <ScorePlot rows={rows} now={now} active={active} preview={preview} nine={grades.length>5} clear={() => select("")}/>
    {preview ? <>
      <div className="fp-compact" role="group" aria-label="예상 등급별 최저점 및 인원">
        {grades.map(row => <button type="button" key={row.grade} data-kdn-bare aria-pressed={row===active}
          style={{"--level": `var(--${grades.length>5 ? "n" : "q"}${row.grade})`}}
          onClick={()=>choose(groupLabel(row))} title={groupLabel(row)+" 최저점"}
          aria-label={groupLabel(row)+" 최저점 "+points(row.min)+" · "+row.count+"명"}>
          <span>{groupLabel(row)}</span><strong>{points(row.min)}</strong><small>{row.count}명</small>
        </button>)}
      </div>
      <div className="fc-sub"><h4>산출 대상 {total}명</h4><span>제외 {excluded}명 · 가상 점수 {filled}칸</span></div>
    </> : <>
      <div className="fp-heading">
        <span>등급·성취도별 분포</span>
        <span>가상 점수 {filled}칸</span>
        {hasTies && <span className="fp-ties">예상 등급은 동점자를 같은 석차로 계산합니다. 동점자 우선순위에 따라 최종 등급이 달라질 수 있습니다.</span>}
      </div>
      <div className="fp-tables">
        <SummaryTable grades list={grades} active={active} choose={choose} total={total}/>
        {achievement.some(row => row.count) ?
          <SummaryTable list={achievement} active={active} choose={choose} total={total}/> :
          <p>성취도 분할 점수를 설정하면 예상 인원이 표시됩니다.</p>}
      </div>
    </>}
  </div>;
}
