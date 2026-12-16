import React, { useState } from "react";
import { ChevronDown, CircleAlert } from "lucide-react";
import { scoreBins } from "./scoreBins.js";

const scoreText = (v, digits = 1) => v == null || !Number.isFinite(+v) ? "—" : Number(v).toFixed(digits);

function Distribution({ rows, maxScore, combined, average, digits, gradeFilter, nine }) {
  const [active, setActive] = useState(null);
  const bins = scoreBins(rows, maxScore, combined);
  const peak = Math.max(1, ...bins.map(b => b.count));
  const mean = Math.max(0, Math.min(100, (average / maxScore) * 100));
  const selected = gradeFilter !== "all";
  const describe = (bin, i) => {
    const parts = Object.entries(bin.byGrade).map(([g, n]) => `${+g ? g + "등급" : "미지정"} ${n}명`);
    return [`${bin.lo}점 이상 ${bin.hi}점 ${i === 9 ? "이하" : "미만"}`, `총 ${bin.count}명`, ...parts].join(" · ");
  };
  return <section className="so-distribution" aria-label="점수 분포"
    style={selected ? { "--selected-grade": `var(--${nine ? "n" : "q"}${gradeFilter})` } : undefined}>
    <div className="so-heading"><strong>점수 분포</strong>
      <span className="so-series">{selected ? `${gradeFilter}등급 인원` : "학생 수"}</span>
      <span className="so-mean">평균 {scoreText(average, digits)}점</span>
    </div>
    <div className="so-plot" onMouseLeave={() => setActive(null)}>
      {bins.map((b, i) => {
        const count = b.byGrade[gradeFilter] || 0;
        return <button type="button" key={i} data-kdn-bare className="so-bin" aria-label={describe(b, i)}
          onMouseEnter={() => setActive(i)} onFocus={() => setActive(i)} onBlur={() => setActive(null)}
          onClick={() => setActive(i)} onKeyDown={e => { if (e.key === "Escape") setActive(null); }}>
          <span className="so-bar" data-peak={b.count === peak} data-filtered={selected}
            style={{ height: `${b.count / peak * 100}%` }}>
            {selected && count > 0 && <i style={{ height: `${count / b.count * 100}%` }}><b>{count}</b></i>}
            {!selected && b.count > 0 && <b>{b.count}</b>}
          </span>
        </button>;
      })}
      {Number.isFinite(mean) && <i className="so-marker" aria-hidden="true" style={{ left: `${mean}%` }}/>}
      {active !== null && <div className="so-tip" aria-hidden="true">{describe(bins[active], active)}</div>}
    </div>
    <div className="so-axis" aria-hidden="true">{bins.map((b, i) => i % 2 === 0 && <span key={i} style={{ left: `${10 * i}%` }}>{b.lo}</span>)}<span>{maxScore}점</span></div>
  </section>;
}

export default function ScoreOverview({ grades, gradeSystem, stats, rows, total, eligible, combined, achievements,
  achievementLabel, achievementWarn, maxScore, gradeFilter, onGrade, folded, onFold, median, sd }) {
  const digits = combined ? 2 : 1;
  const nine = grades.length > 5;
  const peak = Math.max(1, ...(achievements || []).map(item => item.count));
  const metrics = [["중앙값", median], ["표준편차", sd, 1], ["최저점", stats.min], ["최고점", stats.max]];
  return <aside className="tg-summary" data-nine={nine || undefined} data-folded={folded || undefined} aria-label="결과 요약">
    {achievementWarn && <div className="tg-cut-warn" role="alert"><CircleAlert size={14} aria-hidden="true"/>{achievementWarn}</div>}
    <section className="so-stat">
      <div className="so-heading"><strong>평균 점수</strong><span>{maxScore}점 만점</span>
        <button type="button" className="tg-fold" data-kdn-bare onClick={() => onFold(!folded)} aria-expanded={!folded}>
          {folded ? "요약 펼치기" : "요약 접기"}<ChevronDown size={14} aria-hidden="true"/>
        </button></div>
      <div className="so-key"><strong>{scoreText(stats.count ? stats.average : null, digits)}<small>점</small></strong>
        <span>산출 <b>{stats.count || 0}</b> / {eligible}명</span></div>
      <dl>{metrics.map(([name, v, d = digits]) => <div key={name}><dt>{name}</dt><dd>{scoreText(stats.count ? v : null, d)}</dd></div>)}</dl>
    </section>
    {!folded && <>
      <section className="so-cuts">
        <div className="so-heading"><strong>{gradeSystem}등급제 등급컷</strong>
          <span>{gradeFilter === "all" ? "등급별 학생 보기" : `${gradeFilter}등급 선택 중`}</span></div>
        {!total ? <p>산출된 등급이 없습니다.</p> : <div className="so-groups">
          {(nine ? [grades.slice(0,5), grades.slice(5)] : [grades]).map(group => <div key={group[0]?.grade}>
            <div className="so-cols"><span>등급</span><span>최저점</span><span>인원</span><span>비율</span></div>
            {group.map(item => {
              const diff = item.count - item.target;
              const pct = (item.count * 100 / total).toFixed(1);
              const current = gradeFilter === String(item.grade);
              const note = `${item.grade}등급 · 기준 ${item.target}명 · 실제 ${item.count}명${diff ? ` (${diff > 0 ? "+" : ""}${diff})` : ""}`;
              return <button type="button" className="so-cols" data-kdn-bare key={item.grade} aria-pressed={current}
                style={{ "--grade": `var(--${nine ? "n" : "q"}${item.grade})`, "--share": `${pct}%` }}
                onClick={() => onGrade(current ? "all" : String(item.grade))} title={note}
                aria-label={`${note} · 최저점 ${scoreText(item.min,2)} · ${pct}% · ${current ? "선택 해제" : "학생 보기"}`}>
                <span>{item.grade}</span>
                <b>{scoreText(item.min,2)}</b><span>{item.count}명{diff ? <sup title={note}>{diff > 0 ? "+" : "−"}{Math.abs(diff)}</sup> : null}</span><span className="so-pct">{pct}%</span>
              </button>;
            })}
          </div>)}
        </div>}
      </section>
      {total > 0 && <Distribution {...{ rows, combined, maxScore, average: stats.average, digits, gradeFilter, nine }}/>}
      {achievements && <section className="so-ach">
        <strong>성취도 <small>{achievementLabel}</small></strong>
        {achievements.map(item => <div key={item.label}><b>{item.label}</b><span><i style={{ width: `${item.count / peak * 100}%` }}/></span>{item.count}명</div>)}
      </section>}
    </>}
  </aside>;
}
