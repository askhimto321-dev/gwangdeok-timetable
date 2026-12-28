import React, { useId } from "react";
import { GradeTrendLine, TrendLegend, labelBelow } from "./GradeTrendLine.jsx";
import { TrendingDown, TrendingUp } from "lucide-react";
import { schoolGradeTrend } from "./schoolGradeTrend.js";

export default function SchoolGradeTrend({ terms, keys, labels, selected, scale, onSelect }) {
  const id = "term" + useId().replace(/:/g, "");
  const { columns, ticks, segments, change, prev } = schoolGradeTrend(terms, keys, selected, scale);
  const direction = change > 0 ? "상승" : change < 0 ? "하락" : "동일";
  return <section className="v7-panel v7-chart" aria-label="학기별 내신 추이">
    <div className="v7-between"><h4>학기별 내신 추이</h4><span>{scale}등급제</span></div>
    {!segments.length ? <p>산출된 석차등급이 없습니다.</p> :
      <>{segments.some(part=>part.length>1) && <TrendLegend single/>}
      <div className="term-viewport">
        <div className="term-canvas" style={{"--term-count":columns.length}}>
          <div className="term-plot">
            {ticks.map((tick,i) => <div key={tick} className="term-rule" style={{top:i*25+"%"}} aria-hidden="true"><span>{tick}</span></div>)}
            <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
              <defs><linearGradient id={id} x1="0" y1="0" x2="0" y2="100%">
                <stop stopColor="#00977b" stopOpacity=".22"/><stop offset="1" stopColor="#00977b" stopOpacity=".025"/>
              </linearGradient></defs>
              {segments.map(s => {
                const path = "M"+s.map(c => c.x+","+c.y).join(" L");
                return s.length > 1 && <g key={s[0].key}>
                  <path fill={"url(#"+id+")"} d={path+" V100 H"+s[0].x+" Z"}/>
                  <GradeTrendLine points={s} stroke="#007661" strokeWidth={2.8}/>
                </g>;
              })}
            </svg>
            {columns.map((c,i) => <button key={c.key} type="button" data-kdn-bare className="term-select" disabled={!c.available}
              aria-pressed={selected===c.key} aria-label={labels[c.key]+(c.value==null?" 등급 없음":" "+c.value.toFixed(2)+"등급")}
              style={{left:c.x+"%","--term-y":(c.y??50)+"%"}}
              onClick={()=>onSelect(c.key)}>
              {c.value!=null && <i aria-hidden="true"/>}
              <b style={labelBelow(columns,i) ? {top:"calc(var(--term-y) + 10px)",bottom:"auto"} : undefined}>{c.value?.toFixed(2) ?? "–"}</b>
              <span>{c.key}</span>
            </button>)}
          </div>
        </div>
      </div></>}
    <div className="v7-between term-delta" aria-live="polite">
      <span>{change==null ? labels[selected] : prev.key+" → "+selected}</span>
      <strong data-direction={direction}>{change==null ? "직전 학기와 비교 불가" : change===0 ? "유지" : <>
        {change>0 ? <TrendingUp size={17} aria-hidden="true"/> : <TrendingDown size={17} aria-hidden="true"/>}
        {Math.abs(change).toFixed(2)}등급 {direction}</>}</strong>
    </div>
  </section>;
}
