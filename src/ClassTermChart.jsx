import React, { useState } from "react";
import { Check, Search, X } from "lucide-react";
import { chartAxis, chartLimit, latestRise, matchTermRows, termSeries } from "./classTermChart.js";

const xAt = (i, n) => n < 2 ? 50 : 100 * i / (n - 1);
function SeriesLine({ values, y, miniature = false }) {
  const points = values.map((v, i) => v == null ? null : [xAt(i,values.length), y(v)]);
  const d = points.map((p,i) => p ? (points[i-1] ? "L" : "M") + p.join(",") : "").join(" ");
  return <div className={miniature ? "cg-mini-line" : "cg-curve"} aria-hidden="true">
    <svg viewBox="0 0 100 100" preserveAspectRatio="none" focusable="false">
      <path d={d} stroke="currentColor" fill="none" vectorEffect="non-scaling-stroke" />
    </svg>
    {points.map((p,i) => p && <i key={i} style={{left:p[0]+"%",top:p[1]+"%"}} />)}
  </div>;
}

export function RankChange({ terms, row, onChart }) {
  const values = termSeries(terms, row, false);
  const rise = latestRise(values);
  const label = rise == null ? "–" : rise === 0 ? "유지" : (rise > 0 ? "▲ " : "▼ ") + Math.abs(rise);
  const note = rise == null ? "직전 비교 자료 없음" : rise === 0 ? "순위 유지" : Math.abs(rise) + "계단 " + (rise > 0 ? "상승" : "하락");
  const ranks = values.filter(Number.isFinite);
  const min = Math.min(...ranks), max = Math.max(...ranks);
  return <button type="button" data-kdn-bare className="cg-rank-rise" data-direction={rise > 0 ? "up" : rise < 0 ? "down" : "same"}
    title={note + " · 그래프로 보기"} aria-label={row.name+" 순위 그래프 보기, "+note} onClick={() => onChart(row.sid)}>
    {ranks.length > 0 && <SeriesLine miniature values={values} y={v => max === min ? 50 : 100*(v-min)/(max-min)} />}
    <span>{label}</span>
  </button>;
}

export function TermSearch({ byRoom, value, onChange }) {
  const placeholder = byRoom ? "반 검색" : "학번·이름 검색";
  return <label className="cg-term-search"><Search size={16} aria-hidden="true"/>
    <input type="search" aria-label={placeholder} placeholder={placeholder} autoComplete="off"
      value={value} onChange={e=>onChange(e.target.value)} />
  </label>;
}

export function ClassTermChart({ ranking, terms, selected, onPick, grades, onGrades, onOpen, scale }) {
  const { group, byRoom, ordered } = ranking;
  const [search,setSearch] = useState("");
  const [focus,setFocus] = useState(null);
  const list = matchTermRows(ordered,search);
  const ids = selected.map(row => row.sid);
  const toggle = sid => {
    if (ids.includes(sid)) onPick(ids.filter(id => id !== sid));
    else if (ids.length < chartLimit) onPick([...ids,sid]);
    setFocus(null);
  };
  const series = selected.map(row => termSeries(terms,row,grades));
  const axis = chartAxis(series, grades, grades ? scale : Math.max(...terms.map(col => col.ranks.size)));
  const format = value => value == null ? "–" : grades ? value.toFixed(2) : value + "위";
  const unit = byRoom ? "개 반" : "명";
  const label = grades ? "평균등급" : group;
  const hasValues = series.some(line => line.some(Number.isFinite));
  const active = term => term === focus;
  return <div className="cg-graph">
    <aside className="cg-picker">
      <div className="cg-pick-title">
        <strong>{byRoom ? "학급" : "학생"} 선택</strong>
        <span aria-live="polite">{ids.length} / {chartLimit}{unit}</span>
        <button type="button" data-kdn-bare disabled={!ids.length} onClick={() => onPick([])}>전체 해제</button>
      </div>
      <TermSearch byRoom={byRoom} value={search} onChange={setSearch}/>
      <div className="cg-pick-list" role="group" aria-label="그래프 비교 대상">
        {list.map(row => {
          const index = ids.indexOf(row.sid);
          const rank = ranking.columns[0].ranks.get(row.sid);
          const hasTerm = terms.some(col => col.ranks.has(row.sid));
          return <button type="button" key={row.sid} data-kdn-bare aria-pressed={index >= 0} data-series={index}
            disabled={index < 0 && (!hasTerm || ids.length >= chartLimit)} onClick={() => toggle(row.sid)}>
            <i>{index >= 0 && <Check size={13} strokeWidth={3}/>}</i>
            <b>{row.name}</b>{!byRoom && <span>{row.sid}</span>}
            <small>{!hasTerm ? "자료 없음" : rank == null ? "–" : "누적 "+rank+"위"}</small>
          </button>;
        })}
        {!list.length && <div className="cg-foot">검색 결과가 없습니다.</div>}
      </div>
    </aside>
    <div className="cg-plot-panel">
      <div className="cg-plot-head">
        <div className="cg-seg" role="group" aria-label="그래프 기준">
          {[group,"평균등급"].map((item,i) => <button type="button" key={item} aria-pressed={grades === Boolean(i)}
            className={grades === Boolean(i) ? "is-on" : ""} onClick={() => onGrades(Boolean(i))}>{item}</button>)}
        </div>
        <span>{terms.length === 1 ? "성적이 있는 학기가 하나입니다." : "위로 갈수록 상위 · 성적이 없는 학기는 선이 끊겨요."}</span>
      </div>
      {hasValues ? <div className="cg-plot" role="img" aria-label={"학기별 "+label+" 추이. 자세한 수치는 그래프 아래 표에서 확인할 수 있습니다."}>
        {axis.ticks.map(v => <div className="cg-tick" key={v} style={{top:axis.y(v)+"%"}}><span>{format(v)}</span></div>)}
        {terms.map((col,i) => <div className="cg-guide" key={col.term} data-active={active(col.term)}
            style={{left:xAt(i,terms.length)+"%"}}><span>{col.term}</span></div>)}
        {series.map((values,i) => <div key={ids[i]} data-series={i}>
          <SeriesLine values={values} y={axis.y}/>
        </div>)}
        {terms.map((col,i) => <div key={col.term} className="cg-hit" aria-hidden="true"
          style={{left:(i ? xAt(i-0.5,terms.length) : 0)+"%", right:(i === terms.length-1 ? 0 : 100-xAt(i+0.5,terms.length))+"%"}}
          onMouseEnter={() => setFocus(col.term)} onMouseLeave={() => setFocus(null)}
          onClick={() => setFocus(col.term)} />)}
      </div> : <div className="cg-plot-empty" role="status">{!ids.length ? "비교할 "+(byRoom ? "학급을" : "학생을")+" 선택하세요." : "선택한 교과의 학기 성적이 없습니다."}</div>}
      {selected.length > 0 && <div className="cg-data-scroll">
        <table className="cg-graph-data" aria-label={"그래프 · "+label}>
          <thead><tr><th data-x={byRoom ? "학급" : "학번·이름"}>{byRoom ? "학급" : "학생"}</th>
            {terms.map(col => <th key={col.term} data-active={active(col.term)} data-x={col.term+" · "+label}>
              <button type="button" data-kdn-bare aria-pressed={active(col.term)} onClick={() => setFocus(active(col.term) ? null : col.term)}>{col.term}</button>
            </th>)}
            <th>누적</th></tr></thead>
          <tbody>{selected.map((row,i) => <tr key={row.sid} data-series={i}>
            <td data-x={byRoom ? row.name : row.sid+" "+row.name}><div>
              <button type="button" data-kdn-bare className="cg-remove" onClick={() => toggle(row.sid)} aria-label={row.name+" 비교 해제"}><X size={13}/></button>
              {onOpen ? <button type="button" data-kdn-bare onClick={() => onOpen(row.sid)}>{row.name}</button> : <b>{row.name}</b>}
              {!byRoom && <small>{row.sid}</small>}
            </div></td>
            {terms.map((col,j) => <td key={col.term} data-active={active(col.term)} data-x={series[i][j] ?? ""}
              onMouseEnter={() => setFocus(col.term)} onMouseLeave={() => setFocus(null)}>{format(series[i][j])}</td>)}
            <td>{format(termSeries(ranking.columns.slice(0,1),row,grades)[0])}</td>
          </tr>)}</tbody>
        </table>
      </div>}
    </div>
  </div>;
}
