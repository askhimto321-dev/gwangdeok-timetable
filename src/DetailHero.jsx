// 자세히 머리 띠(공용): 뜻 색으로 채운 띠 + 고리(진행·D-day) + 기간 진행선(오늘) + 숫자 칸 + 넓은 여는 단추.
// 선생님 ZONE 홈 업무 자세히 창에서 시작해, 업무 인수인계 · 최성보 · 생기부 · 성적 산출 · 내 일정 · 시간표 등에 같은 모양으로 씁니다.
// tone: "w"(파랑·생기부/지필) "m"(청록·최성보) "r"(주황·성적/결과) "g"(초록·수행/완료) "p"(보라·모의고사) "k"(먹색·일반) "a"(호박·주의)
import React from "react";
import { ArrowRight } from "lucide-react";

const R = 34, C = 2 * Math.PI * R;

// 마감까지 남은 시간: 큰 숫자 칸(일 · 시간 · 분). to = 마감 시각(ms). 1분마다 다시 셉니다
function Countdown({ to, label = "마감까지" }) {
  const [now, setNow] = React.useState(() => Date.now());
  React.useEffect(() => { const id = setInterval(() => setNow(Date.now()), 30000); return () => clearInterval(id); }, []);
  let ms = Math.max(0, to - now); const d = Math.floor(ms / 864e5); ms -= d * 864e5; const h = Math.floor(ms / 36e5); ms -= h * 36e5; const m = Math.floor(ms / 6e4);
  const pad = n => String(n).padStart(2, "0");
  return <div className="cd" role="timer" aria-label={`${label} ${d}일 ${h}시간 ${m}분`}><span className="lb">{label}</span>
    <div className="dg" aria-hidden="true">{[[pad(d), "일"], [pad(h), "시간"], [pad(m), "분"]].map(([v, u], i) => <React.Fragment key={u}>{i > 0 && <i>:</i>}<span className={i === 0 ? "is-d" : ""}><b>{v}</b><small>{u}</small></span></React.Fragment>)}</div></div>;
}

export default function DetailHero({ tone = "k", chip = null, chipIcon = null, title, sub = "", ring = null, countdown = null, line = null, stats = [], action = null, children = null, compact = false, className = "" }) {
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
        {countdown && <Countdown to={countdown.to} label={countdown.label} />}
      </div>
      {ring && <svg className="ring" viewBox="0 0 84 84" role="img" aria-label={ring.aria || `${ring.label} · ${pct}%`}>
        <circle cx="42" cy="42" r={R} className="bg" />
        <circle cx="42" cy="42" r={R} className="fg" style={{ strokeDasharray: `${(shown / 100) * C} ${C}` }} />
        <text x="42" y={ring.small ? 42 : 47} textAnchor="middle" className={String(ring.label).length > 3 ? "sm" : ""}>{ring.label}</text>
        {ring.small && <text x="42" y="58" textAnchor="middle" className="u">{ring.small}</text>}
      </svg>}
    </div>
    {(line || stats.length > 0 || action || children) && <div className="body">
      {line?.days?.length > 0 ? (() => { const n = line.days.length; const at = i => `${((i + 0.5) / n) * 100}%`; const ti = line.days.findIndex(day => day.state === "today");
        return <div className={`tseg${ti >= 0 ? " has-today" : ""}`} aria-label={`${line.from}부터 ${line.to}까지`}>
          {ti >= 0 && <span className="pin" style={{ left: at(ti) }}>{line.days[ti].m ? `${line.days[ti].m}.${line.days[ti].d}` : `${line.days[ti].d}일`} {line.days[ti].w}</span>}
          <ol style={{ "--n": n }}>{line.days.map(day => <li key={day.key} className={`is-${day.state}${day.end ? " is-end" : ""}${day.off ? " is-off" : ""}`} title={`${day.d}일(${day.w})`} />)}</ol>
          <div className="lb">
            <span className="s">{line.from}</span>
            <span className={`e${line.hot ? " u" : ""}`}>{line.to}</span>
          </div>
        </div>; })() : line && <div className="tline" aria-label={`${line.from}부터 ${line.to}까지 · ${linePct}%`}>
        <div className="trk"><i style={{ width: `${Math.max(2, linePct)}%` }} />{line.mark !== false && <b style={{ left: `${Math.max(3, Math.min(97, linePct))}%` }}>{line.mark || "오늘"}</b>}</div>
        <div className="ends"><span>{line.from}</span><span className={line.hot ? "u" : ""}>{line.to}</span></div>
      </div>}
      {stats.length > 0 && <div className="stats" style={{ "--n": stats.length }}>{stats.map(([label, value, hot], index) => <div key={index}><small>{label}</small><b className={hot ? "u" : ""}>{value}</b></div>)}</div>}
      {children}
      {action && <button type="button" data-kdn-bare className="go" onClick={action.onClick}>{action.label}<ArrowRight size={16} aria-hidden="true" /></button>}
    </div>}
  </section>;
}
