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

// 등급 경계에서 점수를 역산하지 않는다. 동점 처리까지 마친 학생별 등급을 그대로 쓴다.
function ScorePlot({ rows, now, active, preview, nine, clear }) {
  const host = useRef(null);
  const [width, resize] = useState(600);
  const [hover, inspect] = useState(null);
  useEffect(() => {
    if (!window.ResizeObserver) return;
    const observer = new ResizeObserver(([entry]) => resize(Math.max(1, entry.contentRect.width)));
    observer.observe(host.current);
    return () => observer.disconnect();
  }, []);
  const { bins: allBins, step, max } = forecastBins(rows, now);
  // 첫 점수보다 낮은 빈 구간만 생략한다. 0이 아닌 시작점에는 축 생략 표시를 붙인다.
  const first = allBins.findIndex(bin => bin.students.length || bin.current);
  const start = Math.min(12, Math.max(0, Math.floor((first - 1) / 2) * 2));
  const bins = allBins.slice(start);
  const peak = Math.max(1, ...bins.map(b => b.students.length), ...bins.map(b => b.current));
  const xStep = width / bins.length;
  const height = preview ? 78 : nine ? 94 : 114;
  const reference = now.length > 0;
  const offset = reference ? Math.min(xStep * .22, 6) : 0;
  const available = xStep - offset;
  // 한 줄에 점을 1~4개씩 배치한다. 점이 너무 작아지면 인원 비례 막대로 바꾼다.
  const columns = Math.ceil(peak / Math.floor(height / 7));
  const dotSize = Math.min(10, (available - 2) / columns, height / Math.ceil(peak / columns));
  const dots = columns <= 4 && dotSize >= 5.6;
  const pitch = Math.min(11, height / Math.ceil(peak / columns));
  const y = count => height - (dots ? Math.ceil(count / columns) * pitch : count * height / peak);
  const tick = Math.ceil(46 / (2 * xStep)) * 2;
  const current = bins[hover];
  const marker = active?.min == null ? null : width*(active.min - bins[0].lo)/(max - bins[0].lo);
  const activeDetail = active?.grade
    ? (active.min == null ? "" : "최저 "+points(active.min)+"점")
    : active?.range?.replace("↑"," 이상");
  const description = bin => {
    const counts = new Map();
    for (const student of bin.students) counts.set(student.grade, (counts.get(student.grade) || 0) + 1);
    return [
      bin.lo + "점 이상 " + bin.hi + "점 " + (bin.hi === max ? "이하" : "미만"),
      "예상 " + bin.students.length + "명",
      ...Array.from(counts, ([grade,n]) => grade + "등급 " + n + "명"),
      ...(reference ? ["현재 " + bin.current + "명"] : []),
    ].join(" · ");
  };
  const cursor = event => {
    const index = current ? hover : 0;
    if (event.key === "Escape") inspect(null);
    const dest = { ArrowLeft: index - 1, ArrowDown: index - 1, ArrowRight: index + 1,
      ArrowUp: index + 1, Home: 0, End: bins.length - 1 };
    if (event.key in dest) {
      event.preventDefault();
      inspect(Math.min(bins.length - 1, Math.max(0, dest[event.key])));
    }
  };
  return <figure className="fp-plot">
    <figcaption>
      <span className="fp-key" data-dot={dots}>{dots ? "점 하나에 1명" : "예상 인원"}</span>
      {reference && <span className="fp-now">현재 득점률{now.length !== rows.length && " "+now.length+"명"}</span>}
      {active ? <button type="button" data-kdn-bare className="fp-reset" onClick={clear}>
        {groupLabel(active)} {active.count}명{activeDetail && " · " + activeDetail} <span>전체 보기</span>
      </button> : <span className="fp-step">{step}점 간격</span>}
    </figcaption>
    <div className="fp-axis" ref={host} role="slider" tabIndex={0}
      aria-label="점수 구간별 인원" aria-valuemin={0} aria-valuemax={bins.length - 1}
      aria-valuenow={current ? hover : 0} aria-valuetext={description(current || bins[0])}
      onKeyDown={cursor} onFocus={() => inspect(i => bins[i] ? i : 0)} onBlur={() => inspect(null)}
      onPointerLeave={e => {if (e.pointerType === "mouse") inspect(null);}}>
      <svg width="100%" height={height+41} aria-hidden="true">
        <g transform="translate(0 18)">
          {[.25,.5,.75].map(n => <line key={n} x2={width} y1={n*height} y2={n*height} className="fp-gridline"/>)}
          {marker != null && <line x1={marker} x2={marker} y2={height} stroke="#985300" strokeWidth="1.5" strokeDasharray="3 3"/>}
          {bins.map((bin,i) => {
            const count = bin.students.length;
            const students = active ? bin.students.filter(s => belongs(s, active)).length : count;
            const mid = (xStep + offset) / 2;
            const label = students;
            const fill = !active ? "#174a64" : students ? "#007969" : "#bfced6";
            return <g key={i} transform={`translate(${i*xStep} 0)`}>
              {reference && bin.current > 0 && <rect x=".5" width={Math.max(1,offset-1)} y={dots ? height-bin.current*pitch/columns : y(bin.current)}
                height={dots ? bin.current*pitch/columns : height-y(bin.current)} fill="#90a1ae" />}
              {dots ? bin.students.map((s,j) =>
                <circle key={j} r={dotSize*.39} cx={mid + (j%columns-(columns-1)/2)*dotSize}
                  cy={height-(Math.floor(j/columns)+.5)*pitch} fill={belongs(s,active) ? fill : "#cbd7de"}/>)
                : count > 0 && <>
                  <rect x={offset+available*.1} width={available*.8} y={y(count)} height={height-y(count)}
                    rx="1" fill={active ? "#d6e1e6" : fill}/>
                  {active && students > 0 && <rect x={offset+available*.1} width={available*.8} y={y(students)}
                    height={height-y(students)} rx="1" fill={fill}/>}
                </>}
              {label > 0 && xStep >= String(label).length * 7.5 + 1 &&
                <text x={mid} y={y(count)-4} textAnchor="middle"
                  style={{fill,paintOrder:"stroke",stroke:"white",strokeWidth:3}} className="fp-n">{label}</text>}
              {i%tick === 0 && (bins.length-i)*xStep>36 &&
                <text x={0} y={height+17} textAnchor={i===0?"start":"middle"}>{bin.lo}</text>}
              <rect x="0" y="-17" width={xStep} height={height+38} fill={i===hover ? "#00796913" : "transparent"}
                onPointerMove={() => inspect(i)} onClick={() => inspect(i)} />
            </g>;
          })}
          <line x2={width} y1={height} y2={height} stroke="#8fa2ae"/>
          {start>0 && <path d={`M0 ${height} l3 -4 4 8 3 -4`} fill="none" stroke="#536b7b" />}
          {marker != null && <g pointerEvents="none">
            <path d={`M${marker} ${height}l-4 6h8z`} fill="#985300"/>
          </g>}
          <text x={width} y={height+17} textAnchor="end">{max}점</text>
        </g>
      </svg>
      {current && <div className="fp-tip" aria-hidden="true">{description(current)}</div>}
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
      <div className="fp-compact">
        {grades.map(row => <button type="button" key={row.grade} data-kdn-bare aria-pressed={row===active}
          onClick={()=>choose(groupLabel(row))} title={groupLabel(row)+" 최저점"}>
          {groupLabel(row)}<strong>{points(row.min)}</strong>{row.count}명
        </button>)}
      </div>
      <div className="fc-sub"><h4>산출 대상 {total}명</h4><span>제외 {excluded}명 · 가상 점수 {filled}칸</span></div>
    </> : <>
      <div className="fp-heading">
        <span>등급·성취도를 선택하면 해당 인원을 강조합니다.</span>
        <span>가상 점수 {filled}칸</span>
        {hasTies && <span className="fp-ties">예상 등급은 총점이 같으면 동석차로 계산해 동점자 우선순위를 적용한 성적표와 다를 수 있습니다.</span>}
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
