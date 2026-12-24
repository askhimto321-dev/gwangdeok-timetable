import React, { useLayoutEffect } from "react";
import { ClassTermChart, RankChange, TermSearch } from "./ClassTermChart.jsx";
import { chartTerms } from "./classTermChart.js";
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

// 표가 화면 밖으로 밀려 상단 메뉴 뒤로 필터가 숨지 않게, 실제 필터 높이와 배율을 반영한다.
function useTermViewport(scrollRef, chart, expanded) {
  useLayoutEffect(() => {
    const el = scrollRef?.current;
    if (!el || chart || expanded || typeof ResizeObserver === "undefined") return;
    const desk = el.closest(".cg-desk");
    const card = el.closest(".cg-period");
    if (!desk || !card) return;
    const update = () => {
      const rect = el.getBoundingClientRect();
      if (!rect.width) return;
      const zoom = el.currentCSSZoom || (el.offsetWidth ? rect.width / el.offsetWidth : 1);
      const foot = card.querySelector(":scope > .cg-foot")?.getBoundingClientRect().height || 0;
      const available = window.innerHeight - rect.top - window.scrollY - foot;
      el.style.setProperty("--term-space", Math.floor(available / zoom - 29) + "px");
    };
    const observer = new ResizeObserver(update);
    for (const element of [...document.querySelectorAll(".kdn-top-nav,.kdn-work-bar,.kdn-trail"),
      ...desk.querySelectorAll(".cg-hero,.cg-tools-row,.cg-period-bar,.cg-period > .cg-foot")]) observer.observe(element);
    update();
    window.addEventListener("resize",update);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize",update);
      el.style.removeProperty("--term-space");
    };
  },[scrollRef,chart,expanded]);
}

export function ClassTermTable({ ranking, metricLabel, setSort, scrollRef, onOpen, lastSid, onScope,
    chart, onChart, search = "", setSearch, expanded }) {
  useTermViewport(scrollRef, Boolean(chart), expanded);
  const { columns, ordered, key, group, byRoom } = ranking;
  const terms = chartTerms(columns);
  const showDelta = terms.length > 1 && onChart;
  const unit = byRoom ? "개 반" : "명";
  const numberLabel = byRoom ? "반 번호" : "학번";
  const active = columns.find(col => col.term === key);
  const ordering = (value, text) => <button type="button" data-kdn-bare onClick={() => setSort(value)}
    aria-label={text + "순 정렬"} aria-pressed={key === value}>
    {text}{key === value && <ChevronDown size={14} aria-hidden="true" />}
  </button>;
  return <section className="cg-card cg-period">
    <div className="cg-period-bar">
      <strong>{metricLabel} · {chart ? (byRoom ? "학급별 추이" : "학생별 추이") : group}
        {!chart && <small>{ordered.length}{unit}</small>}
      </strong>
      {!chart && setSearch && <TermSearch byRoom={byRoom} value={search} onChange={setSearch}/>}
      {onScope && <div className="cg-seg" role="group" aria-label="순위 범위">
        {["반 순위","학년 순위"].map((name,i) => <button type="button" key={name} aria-pressed={group===name}
          className={group===name ? "is-on" : ""} onClick={() => onScope(i===1)}>{name}</button>)}
      </div>}
      <label className="cg-term-sort">{chart ? "목록 정렬" : "정렬"} <select aria-label="내신 정렬 기준" value={key} onChange={event => setSort(event.target.value)}>
        {columns.map(col => <option key={col.term} value={col.term}>{col.label} 순위순</option>)}
        <option value="sid">{numberLabel}순</option>
      </select></label>
    </div>
    {chart ? <ClassTermChart key={chart.context} ranking={ranking} terms={terms} onOpen={onOpen} {...chart}/> : <>
    <div className="cg-period-scroll" ref={scrollRef} tabIndex={0} role="region" aria-label={group+" 비교표"}>
      <table className="cg-rankings" aria-label={metricLabel+" 학기별 "+group} style={{"--term-count":columns.length}} data-rise={Boolean(showDelta)}>
        <thead><tr>
          <th scope="col" aria-sort={key === "sid" ? "ascending" : undefined} data-x={numberLabel}>
            {ordering("sid", byRoom ? "학급" : "학번")}
          </th>
          <th scope="col">{byRoom ? "누적 인원" : "이름"}</th>
          {columns.map(col => <th key={col.term} scope="col" aria-sort={key===col.term?"ascending":undefined}
            data-year-start={col.term.endsWith("-1")} data-x-heads={JSON.stringify([col.label+" · 평균등급",col.label+" · "+group])}>
            <div className="cg-col-title">{ordering(col.term,col.label)}<small>{col.ranks.size}{unit}</small></div>
            <div className="cg-pair cg-pair-head"><span>평균등급</span><span>순위</span></div>
          </th>)}
          {showDelta && <th scope="col" className="cg-delta-head" data-x-heads="[]">순위 추이<small>{terms.at(-2).term} → {terms.at(-1).term}</small></th>}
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
              return <td key={col.term} data-year-start={col.term.endsWith("-1")} data-sorted={active===col} data-x-parts={JSON.stringify([value ?? "",rank ?? ""])}>
                {rank == null ? <span className="cg-period-empty">–</span> : <div className="cg-pair">
                  <span>{value.toFixed(2)}</span>
                  <b title={`${col.ranks.size}${byRoom ? "개 반" : "명"} 중 ${rank}위`}>{rank}위</b>
                </div>}
              </td>;
            })}
            {showDelta && <td data-x-parts="[]"><RankChange row={row} terms={terms} onChart={onChart}/></td>}
          </tr>;
        })}</tbody>
      </table>
      {!ordered.length && <div className="cg-foot cg-no-match" role="status">조건에 맞는 {byRoom ? "학급" : "학생"}이 없습니다.</div>}
    </div>
    </>}
    <div className="cg-foot">{byRoom ? "현재 반별 학생 평균등급의 평균" : "현재 학급 편성 기준"} · 평균등급이 낮을수록 상위 · 동점은 공동 순위 · 미등록 학기 제외{!chart && showDelta && " · 추이 그래프를 누르면 크게 볼 수 있어요."}</div>
  </section>;
}
