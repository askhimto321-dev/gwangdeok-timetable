import React, { useState } from "react";
import { BarChart3, ChevronDown, CircleAlert, Filter, Gauge, Layers, PanelRightClose, PanelRightOpen, Target, X } from "lucide-react";
import { SectionMark } from "./ToolMark.jsx";
import { scoreBins, cumulativeScores } from "./scoreBins.js";
import { gradeColor, gradeFill } from "./gradeResultViews.jsx";

const scoreText = (v, digits = 1) => v == null || !Number.isFinite(+v) ? "—" : Number(v).toFixed(digits);

function ScoreAxis({ maximum }) {
  return <div className="so-axis" aria-hidden="true">
    {[0,1,2,3,4,5].map(i=><span key={i}>{+(maximum*i/5).toFixed(6)}{i===5 && "점"}</span>)}
  </div>;
}

function Staircase({ rows, maxScore, combined, gradeFilter, digits, average }) {
  const curve = React.useMemo(()=>cumulativeScores(rows,maxScore,combined,gradeFilter), [rows,maxScore,combined,gradeFilter]);
  const [value,choose] = useState(null);
  if (!curve.total) return <p>선택한 등급에 학생이 없습니다.</p>;
  const fallback = +Number(average ?? 0).toFixed(digits);
  const threshold = Math.min(maxScore, Math.max(0, value === "" || value === null ? fallback : +value));
  const count = curve.atLeast(threshold);
  const share = 100*count/curve.total;
  const step = digits===2 ? .01 : .1;
  const text = threshold+"점 이상 "+count+"명 / "+curve.total+"명";
  return <div className="so-step">
    <div className="so-readout" aria-live="polite">
      <label><input aria-label="누적 기준 점수" type="number" min="0" max={maxScore} step={step}
        value={value ?? threshold} onChange={e=>{
          const next = e.currentTarget.value;
          choose(next === "" ? "" : +next > maxScore ? maxScore : +next < 0 ? 0 : next);
        }} onBlur={()=>choose(threshold)}
        onKeyDown={e=>{if (e.key==="Enter") e.currentTarget.blur();}}/>점 이상</label>
      <span><b>{count}명</b> / {curve.total}명　{share.toFixed(1)}%</span>
    </div>
    <div className="so-curve" style={{"--point":threshold/maxScore*100+"%", "--share":share+"%"}}>
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        <path d={curve.path+" V100 H0Z"} fill="#d5eee7"/>
        <path d={curve.path} vectorEffect="non-scaling-stroke" stroke="#0a665f" strokeWidth="2" fill="none"/>
      </svg>
      <i aria-hidden="true"/><b aria-hidden="true"/>
      <input type="range" min="0" max={maxScore} step={step} value={threshold} aria-label="점수별 누적 인원" aria-valuetext={text}
        title="끌거나 방향키를 눌러 기준 점수 변경" onChange={e=>choose(e.target.value)}/>
    </div>
    <ScoreAxis maximum={maxScore}/>
  </div>;
}

function Histogram({ rows, maxScore, combined, average, digits, gradeFilter }) {
  const [active, setActive] = useState(null);
  const bins = scoreBins(rows,maxScore,combined);
  const selected = gradeFilter!=="all";
  const mean = Math.min(100,Math.max(0,average/maxScore*100));
  const peak = Math.max(1,...bins.map(b=>b.count));
  const size = b => selected ? b.byGrade[gradeFilter] || 0 : b.count;
  const range = i => {
    const b = bins[i];
    return b.lo+"점 이상 "+b.hi+"점 "+(i===9 ? "이하" : "미만");
  };
  const describe = (b,i) => {
    const parts=Object.entries(b.byGrade).map(([g,n]) => (+g ? g+"등급" : "미지정")+" "+n+"명");
    return [range(i),"총 "+b.count+"명",...parts].join(" · ");
  };
  const hovered=active===null ? null : bins[active];
  return <>
    <div className="so-bin-head">
      <span className="so-series">{hovered ? range(active)+" · "+size(hovered)+"명" : selected ? gradeFilter+"등급 인원" : "구간별 인원"}</span>
      <span className="so-mean">평균 {scoreText(average,digits)}점</span>
    </div>
    <div className="so-plot" onMouseLeave={()=>setActive(null)}>
      {bins.map((b,i)=>{
        const n = size(b);
        return <button type="button" key={i} data-kdn-bare className="so-bin" aria-label={describe(b,i)} title={describe(b,i)}
          onMouseEnter={()=>setActive(i)} onFocus={()=>setActive(i)} onBlur={()=>setActive(null)}
          onClick={()=>setActive(i)} onKeyDown={e=>{
            if(e.key==="Escape") setActive(null);
            if(e.key==="ArrowRight") e.currentTarget.nextElementSibling?.focus();
            if(e.key==="ArrowLeft") e.currentTarget.previousElementSibling?.focus();
          }}>
          <span className="so-stick">
            <i data-peak={b.count===peak} data-filtered={selected} style={{height:b.count/peak*100+"%"}}/>
            {selected && <i data-choice="" style={{height:n/peak*100+"%"}}/>}
          </span>
          <b data-empty={!n}>{n}</b>
        </button>;
      })}
      {Number.isFinite(mean) && <i className="so-marker" aria-hidden="true" style={{left:mean+"%"}}/>}
    </div>
    <ScoreAxis maximum={maxScore}/>
  </>;
}

function Distribution(props) {
  const [cumulative, setCumulative] = useState(false);
  const {maxScore,combined,gradeFilter}=props;
  return <section className="so-distribution" aria-label="점수 분포">
    <div className="so-heading"><strong><SectionMark icon={BarChart3}/>점수 분포</strong>
      {cumulative && gradeFilter!=="all" && <span>{gradeFilter}등급</span>}
      <div role="group" aria-label="분포 표시 방식">
        <button type="button" data-kdn-bare aria-pressed={!cumulative} onClick={()=>setCumulative(false)}>구간별</button>
        <button type="button" data-kdn-bare aria-pressed={cumulative} onClick={()=>setCumulative(true)} title="기준 점수 이상인 인원 보기">누적</button>
      </div>
    </div>
    {cumulative ? <Staircase key={String(combined)+maxScore} {...props}/> : <Histogram {...props}/>}
  </section>;
}

export default function ScoreOverview({ pendingShown, onPending, grades, gradeSystem, stats, rows, total, eligible, combined, achievements,
  achievementLabel, achievementWarn, maxScore, gradeFilter, onGrade, folded, onFold, median, sd }) {
  const digits = combined ? 2 : 1;
  const nine = grades.length > 5;
  const meanRatio = stats.count > 0 && Number.isFinite(stats.average) && maxScore > 0
    ? Math.min(100, Math.max(0, stats.average / maxScore * 100)) : null;
  const FoldIcon = folded ? PanelRightOpen : PanelRightClose;
  const metrics = [["중앙값", median], ["표준편차", sd, 1], ["최저점", stats.min], ["최고점", stats.max]];
  return <aside className="tg-summary" data-nine={nine || undefined} data-folded={folded || undefined} aria-label="결과 요약">
    {achievementWarn && <div className="tg-cut-warn" role="alert"><CircleAlert size={14} aria-hidden="true"/>{achievementWarn}</div>}
    <section className="so-stat">
      <div className="so-heading"><strong><SectionMark icon={Gauge}/>평균 점수</strong><span>{maxScore}점 만점</span>
        <button type="button" className="tg-fold" data-kdn-bare onClick={() => onFold(!folded)} aria-expanded={!folded}>
          {folded ? "요약 펼치기" : "요약 접기"}<ChevronDown size={14} aria-hidden="true"/><FoldIcon className="so-side-icon" size={16} aria-hidden="true"/>
        </button></div>
      <div className="so-key"><strong>{scoreText(stats.count ? stats.average : null, digits)}<small>점</small></strong>
        <span className="so-count"><span>산출 <b>{total}</b> / {eligible}명</span>
          {eligible > total && <button type="button" className="so-pending" data-kdn-bare aria-expanded={pendingShown}
            onClick={onPending} title="미산출 학생과 사유 확인">미산출 {eligible - total}명 <ChevronDown size={14} aria-hidden="true"/></button>}
        </span></div>
      {!folded && meanRatio !== null && <div className="so-scale" aria-hidden="true"
        title={`평균 ${scoreText(stats.average, digits)}점 / ${maxScore}점 만점`}>
        <i style={{ width: meanRatio + "%" }}/>
      </div>}
      <dl>{metrics.map(([name, v, d = digits]) => <div key={name}><dt>{name}</dt><dd>{scoreText(stats.count ? v : null, d)}</dd></div>)}</dl>
    </section>
    {!folded && <>
      <section className="so-cuts">
        <div className="so-heading"><strong><SectionMark icon={Layers} tone="orange"/>{gradeSystem}등급제 등급컷</strong>
          {gradeFilter === "all" ? <span><Filter size={13} aria-hidden="true"/>등급별 학생 보기</span> :
            <button type="button" data-kdn-bare onClick={() => onGrade("all")} aria-label="등급 필터 해제">{gradeFilter}등급 선택 <X size={14} aria-hidden="true"/></button>}</div>
        {!total ? <p>산출된 등급이 없습니다.</p> : <div className="so-groups" data-has-diff={grades.some(item => item.count - item.target !== 0) || undefined}>
          {(nine ? [grades.slice(0,5), grades.slice(5)] : [grades]).map(group => <div key={group[0]?.grade}>
            <div className="so-cols"><span>등급</span><span>최저점</span><span>인원</span><span title="기준 인원과 실제 인원의 차이">차이</span><span>비율</span></div>
            {group.map(item => {
              const diff = item.count - item.target;
              const pct = (item.count * 100 / total).toFixed(1);
              const current = gradeFilter === String(item.grade);
              const note = `${item.grade}등급 · 기준 ${item.target}명 · 실제 ${item.count}명${diff ? ` (${diff > 0 ? "+" : ""}${diff})` : ""}`;
              return <button type="button" className="so-cols" data-kdn-bare key={item.grade} aria-pressed={current}
                style={{ "--share": `${pct}%`, "--level": gradeColor(item.grade, grades.length), "--fill": gradeFill(item.grade, grades.length) }}
                onClick={() => onGrade(current ? "all" : String(item.grade))} title={note}
                aria-label={`${note} · 최저점 ${scoreText(item.min,2)} · ${pct}% · ${current ? "선택 해제" : "학생 보기"}`}>
                <span><i>{item.grade}</i></span>
                <b>{scoreText(item.min,2)}</b><span>{item.count}명</span>
                <span className="so-diff" data-sign={Math.sign(diff)}>{diff ? (diff > 0 ? "+" : "−") + Math.abs(diff) : "–"}</span>
                <span className="so-pct">{pct}%</span>
              </button>;
            })}
          </div>)}
        </div>}
      </section>
      {achievements && <section className="so-ach" aria-label="성취도 분포">
        <strong><SectionMark icon={Target} tone="green"/>성취도 <small>{achievementLabel}</small>{achievements.total > 0 && <small>전체 {achievements.total}명</small>}</strong>
        {achievements.total ? achievements.items.map(({ label, count, percent }) =>
          <div key={label} data-fail={label === "미도달" && count > 0 || undefined}>
            <b>{label}</b><em>{percent}</em>{count}명
            <span aria-hidden="true"><i style={{ width: percent }}/></span>
          </div>
        ) : <p>{total ? "성취도 기준을 입력해 주세요." : "산출된 성취도가 없습니다."}</p>}
      </section>}
      {total > 0 && <Distribution {...{ rows, combined, maxScore, average: stats.average, digits, gradeFilter }}/>}
    </>}
  </aside>;
}
