import React, { useState } from "react";
import { GradeTrendLine, TrendLegend, termLabelPosition } from "./GradeTrendLine.jsx";
import { Check, Search, X } from "lucide-react";
import { chartAxis, chartLimit, matchTermRows, termSeries } from "./classTermChart.js";

const xAt = (i, n) => n < 2 ? 50 : 100 * i / (n - 1);
function SeriesLine({ values, y, miniature = false, label }) {
  const points = values.map((value, i) => Number.isFinite(value)
    ? { x:xAt(i,values.length), y:y(value), value } : null);
  return <div className={miniature ? "cg-mini-line" : "cg-curve"} aria-hidden="true">
    <svg viewBox="0 0 100 100" preserveAspectRatio="none" focusable="false">
      <GradeTrendLine points={points} miniature={miniature} stroke="currentColor"/>
    </svg>
    {points.map((p,i) => {
      if (!p) return null;
      const position = label && termLabelPosition(points,i);
      return <i key={i} style={{left:p.x+"%",top:p.y+"%"}}>
        {position && <b data-below={position.below} data-side={position.side}
          style={position.side ? {"--line-clearance":position.clearance+"cqw"} : undefined}>{label(p.value)}</b>}
      </i>;
    })}
  </div>;
}

export const rankLabel = n => n == null ? "–" : n+"위";
export function rankSummary(terms, row) {
  const values = termSeries(terms,row,false);
  const start = values[0], end = values.at(-1);
  const change = start == null || end == null ? 0 : start-end;
  return {
    values, direction:change > 0 ? "up" : change < 0 ? "down" : "same",
    endpoints:terms.length > 1 ? rankLabel(start)+" → "+rankLabel(end) : rankLabel(start),
    description:terms.map((col,i) => col.term+" "+rankLabel(values[i])).join(", "),
  };
}

export function TermSpark({ values, limit }) {
  return values.some(Number.isFinite)
    ? <SeriesLine miniature values={values} y={v => limit <= 1 ? 50 : 100*(v-1)/(limit-1)}/>
    : <span aria-hidden="true">–</span>;
}

export function RankChange({ terms, row, onChart }) {
  const { values, direction, endpoints, description } = rankSummary(terms,row);
  const limit = Math.max(...terms.map(col => col.ranks.size));
  return <button type="button" data-kdn-bare className="cg-rank-rise" data-direction={direction}
    title={endpoints+" · "+description+" · 추이 비교"} aria-label={row.name+" 순위 그래프 보기, "+description} onClick={() => onChart(row.sid)}>
    <TermSpark values={values} limit={limit}/>
    <small>{terms[0].term} → {terms.at(-1).term}</small>
    <span aria-hidden="true"><b>{rankLabel(values[0])}</b> → <b>{rankLabel(values.at(-1))}</b></span>
  </button>;
}

export function TermSearch({ byRoom, value, onChange }) {
  const placeholder = byRoom ? "반 검색" : "학번·이름 검색";
  return <label className="cg-term-search"><Search size={16} aria-hidden="true"/>
    <input type="search" aria-label={placeholder} placeholder={placeholder} autoComplete="off"
      value={value} onChange={e=>onChange(e.target.value)} />
  </label>;
}

export function ClassTermChart({ ranking, terms, selected, onPick, grades, onGrades, onOpen, scale, layout }) {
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
  const limit = grades ? (scale || 9) : Math.max(1,...terms.map(col => col.ranks.size));
  const format = value => value == null ? "–" : grades ? value.toFixed(2) : value + "위";
  const unit = byRoom ? "개 반" : "명";
  const label = grades ? "평균등급" : group;

  const active = term => term === focus;
  const compact = !byRoom && layout === "table";
  const options = ordered.filter(row => terms.some(col => col.ranks.has(row.sid)));
  return <div className="cg-graph" data-layout={layout}>
    {compact && <div className="cg-quick-pick">
      <strong>비교 학생</strong>
      {[...ids, ...(ids.length < chartLimit ? [""] : [])].map((id,i) =>
        <label key={i} data-series={i}>
          <i aria-hidden="true" />
          <select aria-label={"비교 학생 "+(i+1)} value={id} onChange={event => {
            const next = ids.slice();
            next[i] = event.target.value;
            onPick(next.filter(Boolean));
            setFocus(null);
          }}>
            <option value="">{id ? "선택 해제" : "학생 추가"}</option>
            {options.map(row => <option key={row.sid} value={row.sid} disabled={ids.includes(row.sid) && id!==row.sid}>{row.sid} {row.name}</option>)}
          </select>
        </label>)}
      {!!ids.length && <button type="button" data-kdn-bare onClick={() => onPick([])}>전체 해제</button>}
    </div>}
    <details className="cg-more-pick" open={!compact || undefined}>
      <summary>이름으로 찾기 · {ids.length} / {chartLimit}명</summary>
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
    </details>
    <div className="cg-plot-panel">
      <div className="cg-plot-head">
        <div className="cg-seg" role="group" aria-label="그래프 기준">
          {[group,"평균등급"].map((item,i) => <button type="button" key={item} aria-pressed={grades === Boolean(i)}
            className={grades === Boolean(i) ? "is-on" : ""} onClick={() => onGrades(Boolean(i))}>{item}</button>)}
        </div>
        {terms.length > 1 && selected.length > 0 && <TrendLegend/>}
        <span>{terms.length === 1 ? "성적이 있는 학기가 하나입니다." : "위쪽이 상위 · 미등록 학기는 선을 잇지 않습니다."}</span>
      </div>
      <TermPlot {...{ terms, series, ids, grades, label, limit, byRoom, focus, setFocus }}/>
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

// 비교 그래프는 선택 학생이 바뀌어도 같은 눈금을 유지한다. 한 명의 상세만 실제 범위에 맞춘다.
export function TermPlot({ terms, series, ids, grades, label, limit, byRoom, focus, setFocus, single = false }) {
  const hasValues = series.some(line => line.some(Number.isFinite));
  const axis = chartAxis(single ? series : [[1,limit]], grades, limit);
  const active = term => term === focus;
  const format = value => grades ? value.toFixed(2) : rankLabel(value);
  return <>
      {hasValues ? <div className="cg-plot" data-terms={terms.length} role="img" aria-label={"학기별 "+label+" 추이. 자세한 수치는 그래프 아래 표에서 확인할 수 있습니다."}>
        {axis.ticks.map(v => <div className="cg-tick" key={v} style={{top:axis.y(v)+"%"}}><span>{format(v)}</span></div>)}
        {terms.map((col,i) => <div className="cg-guide" key={col.term} data-active={active(col.term)}
            style={{left:xAt(i,terms.length)+"%"}}><span>{col.term}</span></div>)}
        {series.map((values,i) => <div key={ids[i]} data-series={i}>
          <SeriesLine values={values} y={axis.y} label={single ? value => grades ? format(value) : <>{value}<span>위</span></> : undefined}/>
        </div>)}
        {terms.map((col,i) => <div key={col.term} className="cg-hit" aria-hidden="true"
          style={{left:(i ? xAt(i-0.5,terms.length) : 0)+"%", right:(i === terms.length-1 ? 0 : 100-xAt(i+0.5,terms.length))+"%"}}
          onMouseEnter={() => setFocus(col.term)} onMouseLeave={() => setFocus(null)}
          onClick={() => setFocus(col.term)} />)}
      </div> : <div className="cg-plot-empty" role="status">{!ids.length ? "비교할 "+(byRoom ? "학급을" : "학생을")+" 선택하세요." : "선택한 교과의 학기 성적이 없습니다."}</div>}
  </>;
}
