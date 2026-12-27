import React, { useEffect, useRef, useState } from "react";
import { TrendLegend } from "./GradeTrendLine.jsx";
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, FileText, MessagesSquare } from "lucide-react";
import { rankLabel, rankSummary, TermPlot, TermSpark } from "./ClassTermChart.jsx";
import { termSeries } from "./classTermChart.js";

const gradeOf = (col, row) => col.ranks.has(row.sid) ? col.value(row).toFixed(2) : "–";

// A와 같은 순위·정렬·학기 분모를 사용한다. 검색 결과 수로 순위를 다시 매기지 않는다.
export function ClassTermFocus({ ranking, terms, scrollRef, onOpen, onCounsel, scale, focused, choose,
  grades, onGrades, onSort, metricLabel }) {
  const [hover,setHover] = useState(null);
  const { columns, ordered, key, descending, group } = ranking;
  const cumulative = columns[0];
  const active = columns.find(col => col.term === key) || cumulative;
  const termLabel = active.term === "rank" ? "누적" : active.term;
  const limit = Math.max(1,...terms.map(col => col.ranks.size));
  const index = ordered.indexOf(focused);
  const sid = focused?.sid;
  const previous = useRef(null);
  useEffect(() => {
    const box = scrollRef?.current;
    const row = box?.querySelector('[aria-current="true"]');
    if (!row || !box.clientHeight) return;
    // 돌아오면 저장한 목록 위치를 우선하고, 새 선택·정렬 때만 선택 행으로 이동한다.
    const restored = previous.current == null && box.scrollTop > 0;
    previous.current = sid;
    if (restored) return;
    const margin = box.firstElementChild.offsetHeight;
    if (row.offsetTop < box.scrollTop + margin || row.offsetTop + row.offsetHeight > box.scrollTop + box.clientHeight) {
      box.scrollTop = row.offsetTop - (box.clientHeight - row.offsetHeight) / 2;
    }
  }, [sid,index,scrollRef]);
  if (!focused) return <div role="status" className="cg-foot cg-no-match">조건에 맞는 학생이 없습니다.</div>;
  const { endpoints, direction, values } = rankSummary(terms,focused);
  return <div className="cg-split-detail">
    <aside className="cg-focus-list" aria-label="학생 명단" ref={scrollRef}>
      <div className="cg-focus-row cg-focus-label">
        <span>학번</span><span>이름</span>
        <button type="button" data-kdn-bare onClick={onSort}
          aria-label={termLabel+" 평균등급 "+(key !== "sid" && !descending ? "내림차순" : "오름차순")+"으로 정렬"}>
          <span><i>{termLabel} </i>평균등급</span>
          {key !== "sid" && (descending ? <ArrowDown size={13}/> : <ArrowUp size={13}/>)}
        </button>
        <span>순위</span><span>학기별 추이</span>
      </div>
      {ordered.map(row => {
        const spark = rankSummary(terms,row);
        return <button type="button" data-kdn-bare className="cg-focus-row cg-student" key={row.sid}
          aria-current={row.sid === sid} onClick={() => choose(row.sid)}>
          <span>{row.sid}</span><b>{row.name}</b><em>{gradeOf(active,row)}</em>
          <strong>{rankLabel(active.ranks.get(row.sid))}</strong>
          <span data-direction={spark.direction} title={spark.description}><TermSpark values={spark.values} limit={limit}/></span>
        </button>;
      })}
    </aside>
    <article className="cg-focus-card">
      <div className="cg-focus-intro">
        <div className="cg-focus-identity">
          <h4>{focused.name}<small>{sid} · {metricLabel}</small></h4>
          <select value={sid} aria-label="분석할 학생" onChange={event => choose(event.target.value)}>
            {ordered.map(row => <option key={row.sid} value={row.sid}>{row.sid} {row.name}</option>)}
          </select>
          <button type="button" data-kdn-bare disabled={!index} onClick={() => choose(ordered[index-1].sid)} aria-label="이전 학생"><ChevronLeft size={18}/></button>
          <button type="button" data-kdn-bare disabled={index === ordered.length-1} onClick={() => choose(ordered[index+1].sid)} aria-label="다음 학생"><ChevronRight size={18}/></button>
        </div>
        <div className="cg-focus-metrics" aria-live="polite">
          <div><span>누적 평균등급</span><strong>{gradeOf(cumulative,focused)}</strong></div>
          <div><span>누적 {group}</span><strong>{rankLabel(cumulative.ranks.get(sid))} <small>/ {cumulative.ranks.size}명</small></strong></div>
          <div><span>{terms.length>1 ? terms[0].term+" → "+terms.at(-1).term : terms[0]?.term} 순위</span><strong data-direction={direction}>{endpoints}</strong></div>
        </div>
      </div>
      <div className="cg-focus-body">
        <div className="cg-plot-head">
          <strong>학기별 {grades ? "평균등급" : group}</strong>
          {terms.length > 1 && <TrendLegend single/>}
          <div className="cg-seg" role="group" aria-label="학생 분석 기준">
            {["순위","평균등급"].map((text,i) => <button type="button" key={text} aria-pressed={grades===!!i} className={grades===!!i?"is-on":""} onClick={() => onGrades(!!i)}>{text}</button>)}
          </div>
        </div>
        <TermPlot single terms={terms} series={[grades ? termSeries(terms,focused,true) : values]} grades={grades}
          limit={grades ? scale : limit} ids={[sid]} label={grades ? "평균등급" : group} focus={hover} setFocus={setHover}/>
        <div className="cg-focus-values" data-terms={terms.length}>
          {terms.map(col => <div key={col.term} data-active={hover===col.term} title={col.term+" · "+col.ranks.size+"명 기준"}>
            <small>{col.term}</small><b>{gradeOf(col,focused)}</b><span>{rankLabel(col.ranks.get(sid))}</span>
          </div>)}
        </div>
        {(onOpen || onCounsel) && <div className="cg-focus-actions">
          {onOpen && <button type="button" data-kdn-bare onClick={() => onOpen(sid)}><FileText size={16}/>성적 리포트</button>}
          {onCounsel && <button type="button" data-kdn-bare onClick={() => onCounsel(sid)}><MessagesSquare size={16}/>이 학생 상담</button>}
        </div>}
      </div>
    </article>
  </div>;
}
