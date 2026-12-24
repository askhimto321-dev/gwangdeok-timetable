import React from "react";
import { ChevronDown } from "lucide-react";
import { buildTermRanks, classAverageRows, orderTermRows } from "./classTermRanks.js";

const termName = key => key === "rank" ? "누적" : key.replace("-", "학년 ") + "학기";

export function makeClassRanking({ rows, allRows, metric, byRoom, yearWide, sort }) {
  // 특정 반의 학년 순위는 학년 전체로 먼저 순위를 정하고 해당 반만 보여 준다.
  const visible = byRoom ? classAverageRows(allRows, metric) : rows;
  const model = buildTermRanks(!byRoom && yearWide ? allRows : visible, metric);
  const key = model.ranks.has(sort) || sort === "sid" ? sort : "rank";
  const group = byRoom ? "학급 순위" : yearWide ? "학년 순위" : "반 순위";
  const columns = ["rank", ...model.terms].map(term => ({
    term, label: termName(term), ranks: term === "rank" ? model.cumulative : model.ranks.get(term),
    value: row => term === "rank" ? row[metric]?.primary : model.values.get(term).get(row.sid),
  }));
  return { group, byRoom, key, columns, ordered: orderTermRows(visible, model, key) };
}

export function classRankingSheet({ columns, ordered, byRoom, group }) {
  return {
    unit: byRoom ? "개 반" : "명",
    fixed: byRoom ? ["학급", "누적 인원"] : ["학번", "이름"],
    groups: columns.map(col => col.label),
    fields: ["평균등급", group],
    rows: ordered.map(row => [
      ...(byRoom ? [row.name, row.count] : [row.sid, row.name]),
      ...columns.flatMap(col => [col.value(row)?.toFixed(2) ?? "–", col.ranks.get(row.sid) ?? "–"]),
    ]),
  };
}

export function ClassTermTable({ ranking, metricLabel, setSort, scrollRef, onOpen, lastSid, onScope }) {
  const { columns, ordered, key, group, byRoom } = ranking;
  const numberLabel = byRoom ? "반 번호" : "학번";
  const active = columns.find(col => col.term === key);
  const ordering = (value, text) => <button type="button" data-kdn-bare onClick={() => setSort(value)}
    aria-label={text + "순 정렬"} aria-pressed={key === value}>
    {text}{key === value && <ChevronDown size={14} aria-hidden="true" />}
  </button>;
  return <section className="cg-card cg-period">
    <div className="cg-period-bar">
      <strong>{metricLabel} · {byRoom ? "반별 평균" : "평균등급"}과 {group}</strong>
      {onScope && <div className="cg-seg" role="group" aria-label="순위 범위">
        {["반 순위","학년 순위"].map((name,i) => <button type="button" key={name} aria-pressed={group===name}
          className={group===name ? "is-on" : ""} onClick={() => onScope(i===1)}>{name}</button>)}
      </div>}
      <label>정렬 <select aria-label="내신 정렬 기준" value={key} onChange={event => setSort(event.target.value)}>
        {columns.map(col => <option key={col.term} value={col.term}>{col.label} 순위순</option>)}
        <option value="sid">{numberLabel}순</option>
      </select></label>
    </div>
    <div className="cg-period-scroll" ref={scrollRef} tabIndex={0} role="region" aria-label={group+" 비교표"}>
      <table className="cg-rankings" aria-label={metricLabel+" 학기별 "+group} style={{"--term-count":columns.length}}>
        <thead><tr>
          <th scope="col" aria-sort={key === "sid" ? "ascending" : undefined} data-x={numberLabel}>
            {ordering("sid", byRoom ? "학급" : "학번")}
          </th>
          <th scope="col">{byRoom ? "누적 인원" : "이름"}</th>
          {columns.map(col => <th key={col.term} scope="col" aria-sort={key===col.term?"ascending":undefined}
            data-x-heads={JSON.stringify([col.label+" · 평균등급",col.label+" · "+group])}>
            {ordering(col.term,col.label)}<small>{col.ranks.size}{byRoom ? "개 반" : "명"}</small>
          </th>)}
        </tr></thead>
        <tbody>{ordered.map(row => {
          const link = onOpen ? <button type="button" data-kdn-bare title={byRoom ? "학생별 순위 보기" : "성적 리포트 열기"}
            onClick={() => onOpen(row.sid)}>{row.name}</button> : row.name;
          return <tr key={row.sid} data-current={row.sid === lastSid}>
            <td>{byRoom ? link : row.sid}</td>
            <td data-x={byRoom ? row.count : row.name}>{byRoom ? row.count + "명" : link}</td>
            {columns.map(col => {
              const rank = col.ranks.get(row.sid);
              const value = col.value(row);
              return <td key={col.term} data-sorted={active===col} data-x-parts={JSON.stringify([value ?? "",rank ?? ""])}>
                {rank == null ? <span className="cg-period-empty">–</span> : <div className="cg-pair">
                  <span>{value.toFixed(2)}</span>
                  <b title={`${col.ranks.size}${byRoom ? "개 반" : "명"} 중 ${rank}위`}>{rank}위</b>
                </div>}
              </td>;
            })}
          </tr>;
        })}</tbody>
      </table>
    </div>
    <div className="cg-foot">{byRoom ? "현재 반별 학생 평균등급의 평균" : "현재 학급 편성 기준"} · 평균등급이 낮을수록 상위 · 같은 값은 공동 순위 · 성적이 없는 학기는 순위에서 제외</div>
  </section>;
}
