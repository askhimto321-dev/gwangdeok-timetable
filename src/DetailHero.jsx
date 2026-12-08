// 자세히 머리 띠(공용): 뜻 색으로 채운 띠 + 고리(진행·D-day) + 기간 진행선(오늘) + 숫자 칸 + 넓은 여는 단추.
// 선생님 ZONE 홈 업무 자세히 창에서 시작해, 업무 인수인계 · 최성보 · 생기부 · 성적 산출 · 내 일정 · 시간표 등에 같은 모양으로 씁니다.
// tone: "w"(파랑·생기부/지필) "m"(청록·최성보) "r"(주황·성적/결과) "g"(초록·수행/완료) "p"(보라·모의고사) "k"(먹색·일반) "a"(호박·주의)
import React from "react";
import { ArrowRight } from "lucide-react";

const R = 34, C = 2 * Math.PI * R;

export default function DetailHero({ tone = "k", chip = null, chipIcon = null, title, sub = "", ring = null, line = null, stats = [], action = null, children = null, compact = false, className = "" }) {
  const pct = ring ? Math.max(0, Math.min(100, Number(ring.value) || 0)) : 0;
  const [shown, setShown] = React.useState(0);
  React.useEffect(() => { const id = requestAnimationFrame(() => setShown(pct)); return () => cancelAnimationFrame(id); }, [pct]);
  const linePct = line ? Math.max(0, Math.min(100, Number(line.pct) || 0)) : 0;
  return <section className={`kdhx t-${tone}${compact ? " is-compact" : ""}${className ? ` ${className}` : ""}`} aria-label={typeof title === "string" ? title : undefined}>
    <div className="hero">
      <div className="tx">
        {chip && <span className="chip">{chipIcon}{chip}</span>}
        <h3>{title}</h3>
        {sub && <span className="sub">{sub}</span>}
      </div>
      {ring && <svg className="ring" viewBox="0 0 84 84" role="img" aria-label={ring.aria || `${ring.label} · ${pct}%`}>
        <circle cx="42" cy="42" r={R} className="bg" />
        <circle cx="42" cy="42" r={R} className="fg" style={{ strokeDasharray: `${(shown / 100) * C} ${C}` }} />
        <text x="42" y={ring.small ? 42 : 47} textAnchor="middle" className={String(ring.label).length > 5 ? "sm" : ""}>{ring.label}</text>
        {ring.small && <text x="42" y="58" textAnchor="middle" className="u">{ring.small}</text>}
      </svg>}
    </div>
    {(line || stats.length > 0 || action || children) && <div className="body">
      {line?.days?.length > 0 ? <ol className="tdays" aria-label={`${line.from}부터 ${line.to}까지`} style={{ "--n": line.days.length }}>{line.days.map(day => <li key={day.key} className={`is-${day.state}${day.end ? " is-end" : ""}${day.off ? " is-off" : ""}`}><b>{day.d}</b><small>{day.state === "today" ? "오늘" : day.end ? "마감" : day.w}</small></li>)}</ol> : line && <div className="tline" aria-label={`${line.from}부터 ${line.to}까지 · ${linePct}%`}>
        <div className="trk"><i style={{ width: `${Math.max(2, linePct)}%` }} />{line.mark !== false && <b style={{ left: `${Math.max(3, Math.min(97, linePct))}%` }}>{line.mark || "오늘"}</b>}</div>
        <div className="ends"><span>{line.from}</span><span className={line.hot ? "u" : ""}>{line.to}</span></div>
      </div>}
      {stats.length > 0 && <div className="stats" style={{ "--n": stats.length }}>{stats.map(([label, value, hot], index) => <div key={index}><small>{label}</small><b className={hot ? "u" : ""}>{value}</b></div>)}</div>}
      {children}
      {action && <button type="button" data-kdn-bare className="go" onClick={action.onClick}>{action.label}<ArrowRight size={16} aria-hidden="true" /></button>}
    </div>}
  </section>;
}
