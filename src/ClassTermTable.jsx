import React, { useLayoutEffect } from "react";
import { TrendLegend } from "./GradeTrendLine.jsx";
import { ClassTermChart, RankChange, TermSearch } from "./ClassTermChart.jsx";
import { ClassTermFocus } from "./ClassTermFocus.jsx";
import { chartTerms } from "./classTermChart.js";
import { ArrowDown, ArrowUp } from "lucide-react";
import { buildTermRanks, classAverageRows, orderTermRows } from "./classTermRanks.js";

const termName = key => key === "rank" ? "누적" : key.replace("-", "학년 ") + "학기";

export function makeClassRanking({ rows, allRows, metric, byRoom, yearWide, sort }) {
  // 특정 반의 학년 순위는 학년 전체로 먼저 순위를 정하고 해당 반만 보여 준다.
  const visible = byRoom ? classAverageRows(allRows, metric) : rows;
  const model = buildTermRanks(!byRoom && yearWide ? allRows : visible, metric);
  const requested = sort?.replace(/:desc$/, "");
  const key = model.ranks.has(requested) || requested === "sid" ? requested : "rank";
  const descending = key === requested && sort.endsWith(":desc");
  const group = byRoom ? "학급 순위" : yearWide ? "학년 순위" : "반 순위";
  const columns = ["rank", ...model.terms].map(term => ({
    term, label: termName(term), ranks: term === "rank" ? model.cumulative : model.ranks.get(term),
    value: row => term === "rank" ? row[metric]?.primary : model.values.get(term).get(row.sid),
  }));
  return { group, byRoom, key, descending, columns, ordered: orderTermRows(visible, model, key, descending) };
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
function useTermViewport(scrollRef, inactive, expanded, mode) {
  useLayoutEffect(() => {
    const el = scrollRef?.current;
    if (!el || inactive || expanded || typeof ResizeObserver === "undefined") return;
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
  },[scrollRef,inactive,expanded,mode]);
}

export function ClassTermTable({ ranking, metricLabel, setSort, scrollRef, onOpen, lastSid, onScope,
    pageState = {}, onPage, pageKey, chart, onChart, search = "", setSearch, expanded, student, onAnalyze, chartLayout, mobileTerm, onMobileTerm }) {
  useTermViewport(scrollRef, !student, expanded, Boolean(student?.focused));
  const { columns, ordered, key, group, byRoom, descending } = ranking;
  const terms = chartTerms(columns);
  const showDelta = terms.length > 1 && onChart;
  const unit = byRoom ? "개 반" : "명";
  const numberLabel = byRoom ? "반 번호" : "학번";
  // 화면에서만 행을 나눈다. 검색·순위·엑셀·인쇄는 모든 일치 행을 사용한다.
  const pageSize = !byRoom && onPage ? (pageState.size ?? 10) : 0;
  const pages = pageSize ? Math.ceil(ordered.length / pageSize) : 1;
  const page = pageState.key === pageKey ? Math.max(0, Math.min(pageState.index || 0, pages - 1)) : 0;
  const first = page * pageSize;
  const showPage = (index, size = pageSize) => {
    onPage({key:pageKey,index,size});
    const table = scrollRef?.current;
    const desk = table?.closest(".cg-desk");
    const top = parseFloat(desk?.style.getPropertyValue("--cg-sticky-top")) || 0;
    if (desk && desk.getBoundingClientRect().top < top)
      window.scrollBy({ top:desk.getBoundingClientRect().top - top - 6, behavior:"instant" });
  };
  const active = columns.find(col => col.term === key);
  const visibleTerm = columns.find(col => col.term === mobileTerm)?.term || terms.at(-1)?.term;
  const direction = descending ? "descending" : "ascending";
  const toggle = value => setSort(value + (key === value && !descending ? ":desc" : ""));
  const ordering = (value, text) => <button type="button" data-kdn-bare onClick={() => toggle(value)}
    aria-label={text + "순 정렬"} aria-pressed={key === value}>
    {text}{key === value && (descending ? <ArrowDown size={14} aria-hidden="true"/> : <ArrowUp size={14} aria-hidden="true"/>)}
  </button>;
  return <section className="cg-card cg-period">
    <div className="cg-period-bar">
      <strong>{metricLabel} · {chart ? (byRoom ? "학급별 추이" : "학생별 추이") : group}
        {!chart && <small>{ordered.length}{unit} {pages > 1 && !student ? "조회" : "표시"} · 누적 {columns[0].ranks.size}{unit} 기준</small>}
      </strong>
      {!chart && setSearch && <TermSearch byRoom={byRoom} value={search} onChange={setSearch}/>}
      {onScope && <div className="cg-seg" role="group" aria-label="순위 범위">
        {["반 순위","학년 순위"].map((name,i) => <button type="button" key={name} aria-pressed={group===name}
          className={group===name ? "is-on" : ""} onClick={() => onScope(i===1)}>{name}</button>)}
      </div>}
      {!chart && !student && terms.length > 1 && <label className="cg-mobile-sem">비교 학기
        <select value={visibleTerm} aria-label="비교 학기" onChange={e => {
          onMobileTerm(e.target.value);
          if (key.includes("-")) setSort(e.target.value + (descending ? ":desc" : ""));
        }}>{columns.slice(1).map(col => <option key={col.term} value={col.term}>{col.term}</option>)}</select>
      </label>}
      <label className="cg-term-sort">{chart ? "목록 정렬" : "정렬"} <select aria-label="내신 정렬 기준" value={key + (descending ? ":desc" : "")} onChange={event => setSort(event.target.value)}>
        {columns.map(col => <option key={col.term} value={col.term}>{col.label} 순위순</option>)}
        <option value="sid">{numberLabel}순</option>
        {columns.map(col => <option key={col.term} value={col.term+":desc"}>{col.label} 역순</option>)}
        <option value="sid:desc">{numberLabel} 역순</option>
      </select></label>
    </div>
    {chart ? <ClassTermChart key={chart.context} ranking={ranking} terms={terms} onOpen={onOpen} layout={chartLayout} {...chart}/>
    : student ? <ClassTermFocus ranking={ranking} terms={terms} scrollRef={scrollRef} onOpen={onOpen}
        onSort={() => toggle(active?.term || "rank")} metricLabel={metricLabel} {...student} />
    : <>
    <div className="cg-period-scroll" ref={scrollRef} role="region" aria-label={group+" 비교표"}>
      <table className="cg-rankings" data-compact={Boolean(terms.length)} data-terms={terms.length} data-rooms={byRoom} aria-label={metricLabel+" 학기별 "+group} data-rise={Boolean(showDelta)}>
        <thead><tr>
          <th scope="col" aria-sort={key === "sid" ? direction : undefined} data-x={numberLabel}>
            {ordering("sid", byRoom ? "학급" : "학번")}
          </th>
          <th scope="col">{byRoom ? "누적 인원" : "이름"}</th>
          {columns.map(col => <th key={col.term} scope="col" aria-sort={key===col.term?direction:undefined}
            data-year-start={col.term.endsWith("-1")} data-shown={col.term === "rank" || col.term === visibleTerm} data-x-heads={JSON.stringify([col.label+" · 평균등급",col.label+" · "+group])}>
            <div className="cg-col-title">{ordering(col.term,col.label)}<small>{col.ranks.size}{unit}</small></div>
            <div className="cg-pair cg-pair-head"><span>평균등급</span><span>순위</span></div>
          </th>)}
          {showDelta && <th scope="col" className="cg-delta-head" data-x-heads="[]">순위 변화<small>{terms[0].term} → {terms.at(-1).term}</small></th>}
        </tr></thead>
        <tbody>{ordered.map((row, index) => {
          const open = onAnalyze || onOpen;
          const link = open ? <button type="button" data-kdn-bare title={byRoom ? "학생별 순위 보기" : onAnalyze ? "B 학생 분석 열기" : "성적 리포트 열기"}
            onClick={() => open(row.sid)}>{row.name}</button> : row.name;
          return <tr key={row.sid} hidden={Boolean(pageSize && (index < first || index >= first + pageSize))} data-current={row.sid === lastSid}>
            <td data-x={byRoom ? row.name : row.sid}>{byRoom ? <>{link}<small className="cg-mini-id">{row.count}명</small></> : onOpen ? <button type="button" data-kdn-bare title="성적 리포트 열기" onClick={() => onOpen(row.sid)}>{row.sid}</button> : row.sid}</td>
            <td data-x={byRoom ? row.count : row.name}>{byRoom ? row.count + "명" : <>{link}<small className="cg-mini-id">{row.sid}</small></>}</td>
            {columns.map(col => {
              const rank = col.ranks.get(row.sid);
              const value = col.value(row);
              return <td key={col.term} data-year-start={col.term.endsWith("-1")} data-shown={col.term === "rank" || col.term === visibleTerm} data-sorted={active===col} data-x-parts={JSON.stringify([value ?? "",rank ?? ""])}>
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
    {!byRoom && onPage && ordered.length > 10 && <nav className="cg-rank-pages no-print" aria-label="순위표 페이지">
      <span aria-live="polite">{first+1}–{pageSize ? Math.min(first + pageSize,ordered.length) : ordered.length} / {ordered.length}명</span>
      {pages > 1 && <div>
        <button type="button" disabled={!page} onClick={()=>showPage(page-1)}>이전</button>
        <select aria-label="순위표 페이지 이동" value={page} onChange={e=>showPage(Number(e.target.value))}>
          {Array.from({length:pages},(_,n)=><option key={n} value={n}>{n+1} / {pages}</option>)}
        </select>
        <button type="button" disabled={page===pages-1} onClick={()=>showPage(page+1)}>다음</button>
      </div>}
      <select aria-label="페이지당 학생 수" value={pageSize} onChange={e=>showPage(0,Number(e.target.value))}>
        <option value={10}>10명씩</option><option value={20}>20명씩</option><option value={0}>전체 보기</option>
      </select>
    </nav>}
    </>}
    <div className="cg-foot">{showDelta && !student && !chart && ordered.length > 0 && <TrendLegend single/>}{byRoom ? "현재 반별 학생 평균등급의 평균" : "현재 학급 편성 기준"} · 평균등급이 낮을수록 상위 · 동점은 공동 순위 · 미등록 학기 제외{!chart && !student && onAnalyze && " · 이름을 누르면 B 학생 분석이 열립니다."}</div>
  </section>;
}
