import React, { useMemo, useState } from "react";
import { ChevronRight, FileSpreadsheet, ListOrdered, Search } from "lucide-react";
import StartPanel from "./StartPanel.jsx";
import { tieGroupsOf } from "./gradeTieReview.js";

export default function GradeTieReview({ studentLinks, rows, cutoffs, combined, onPriority, onBack }) {
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState("");
  const [boundaryOnly, setBoundaryOnly] = useState(false);
  const groups = useMemo(() => tieGroupsOf(rows, cutoffs), [rows, cutoffs]);
  const score = row => (combined ? row.convertedScore : row.score).toFixed(combined ? 2 : 1);
  const search = query.trim();
  const visible = groups.filter(group => (!boundaryOnly || group.boundaries.length)
    && (!search || group.members.some(row => [row.sid, row.name, score(row)].some(value => String(value ?? "").includes(search)))));
  const selected = visible.find(group => group.members.some(row => row.sid === picked)) || visible[0];
  const count = groups.reduce((n, group) => n + group.members.length, 0);
  if (!groups.length) return <StartPanel icon={ListOrdered} tone="amber" headline="동석차가 없어요" text="점수가 같은 학생이 생기면 여기서 순서를 정해요.">
    {onBack && <button type="button" data-kdn-bare className="go" onClick={onBack}><FileSpreadsheet size={16} aria-hidden="true"/>성적표 보기</button>}
  </StartPanel>;
  return <section className="tg-tie-review" aria-label="동석차 비교">
    <header>
      <strong>동석차 {groups.length}그룹 · {count}명</strong>
      <label><input type="checkbox" checked={boundaryOnly} onChange={event => setBoundaryOnly(event.target.checked)}/>등급 경계만</label>
      <label className="tg-review-query"><Search size={15} aria-hidden="true"/>
        <input type="search" value={query} onChange={event => setQuery(event.target.value)} aria-label="동석차 검색" placeholder="학번 · 이름 · 점수"/>
      </label>
    </header>
    {selected ? <div className="tg-review-grid">
      <div className="tg-review-options" role="group" aria-label="동석차 그룹 선택">
        {visible.map(group => <button type="button" data-kdn-bare className="tg-review-item" key={group.first.sid}
          aria-pressed={selected === group} onClick={() => setPicked(group.first.sid)}>
          <b>{group.first.rank}등</b>
          <span>{score(group.first)}점</span>
          <strong>{group.first.tieCount}명</strong>
          <small>{group.members.map(row => row.name || row.sid).join(" · ")}</small>
          {group.boundaries.length > 0 && <em>등급 경계</em>}
        </button>)}
      </div>
      <div className="tg-review-main">
        <header>
          <strong>{selected.first.rank}등 · 동석차 {selected.first.tieCount}명</strong>
          {onPriority && <button type="button" data-kdn-bare className="tg-reveal-priority" onClick={() => onPriority(selected.first.sid)}>
            <ListOrdered size={16} aria-hidden="true"/>우선순위 입력<ChevronRight size={14} aria-hidden="true"/>
          </button>}
        </header>
        <div className="tg-review-context">
          <span>석차 범위 <b>{selected.first.rank}~{selected.lastRank}등</b></span>
          <span>중간석차 <b>{selected.first.midRank}</b></span>
          <span>산출 등급 <b>{selected.first.grade || "–"}등급</b></span>
        </div>
        {selected.boundaries.length > 0 && <p>{selected.boundaries.map(item => item.grade + "등급 누적 " + item.cumulativeTarget + "명").join(" · ")} 경계에 걸쳐 있습니다.</p>}
        <div className="tg-review-scroll">
          <table aria-label="동석차와 앞뒤 석차 비교">
            <thead><tr>{["석차", "학번", "이름", combined ? "환산점수" : "점수", "동석차", "등급"].map(title => <th key={title} scope="col">{title}</th>)}{studentLinks && <th scope="col">학생별 보기</th>}</tr></thead>
            <tbody>{[selected.before, ...selected.members, selected.after].filter(Boolean).map(row =>
              <tr key={row.sid} className={row.rank === selected.first.rank ? "is-member" : "is-neighbor"}>
                <td>{row.rank}</td><td>{row.sid}</td><td>{row.name || "–"}</td><td>{score(row)}</td>
                <td>{row.tieCount > 1 ? row.tieCount + "명" : "–"}</td><td>{row.grade || "–"}</td>{studentLinks && <td>{studentLinks(row) || "–"}</td>}
              </tr>
            )}</tbody>
          </table>
        </div>
        {(selected.before || selected.after) && <small>비교를 위해 앞뒤 석차에서 한 명씩 함께 표시합니다.</small>}
      </div>
    </div> : <div className="kdn-gr-empty">조건에 맞는 동석차 그룹이 없습니다.</div>}
  </section>;
}
