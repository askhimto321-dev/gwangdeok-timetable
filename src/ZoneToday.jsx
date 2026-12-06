// 선생님 ZONE 홈 맨 위: 오늘 날짜 + 지금 몇 교시인지(남은 시간 원) + 다음 교시 + 1~7교시 띠.
// 학교 종 시간(PERIOD_TIMES)만으로 계산해서, 선생님별 시간표가 없어도 정확히 맞아요.
import React from "react";
import { Check } from "lucide-react";
import { PERIOD_TIMES } from "./lessonStamps.js";

const WEEK = "일월화수목금토";
const toMin = hm => { const [h, m] = String(hm).split(":").map(Number); return h * 60 + m; };
const SLOTS = PERIOD_TIMES.map(([from, to], index) => ({ no: index + 1, from, to, start: toMin(from), end: toMin(to) }));

// 지금 상태: 수업 중 / 쉬는 시간(점심 포함) / 수업 전 / 방과 후 / 주말
export function schoolDayState(now = new Date()) {
  const day = now.getDay();
  if (day === 0 || day === 6) return { kind: "weekend" };
  const m = now.getHours() * 60 + now.getMinutes();
  const first = SLOTS[0], last = SLOTS[SLOTS.length - 1];
  if (m < first.start) return { kind: "before", next: first, left: first.start - m };
  if (m >= last.end) return { kind: "after" };
  const cur = SLOTS.find(slot => m >= slot.start && m < slot.end);
  if (cur) return { kind: "class", cur, next: SLOTS[cur.no] || null, left: cur.end - m, total: cur.end - cur.start };
  const next = SLOTS.find(slot => slot.start > m);
  const prev = SLOTS[next.no - 2];
  return { kind: next.start - prev.end >= 40 ? "lunch" : "break", next, left: next.start - m, total: next.start - prev.end };
}

function Ring({ left, total, label, short = "분" }) {
  const ratio = total > 0 ? Math.max(0, Math.min(1, left / total)) : 0;
  const [shown, setShown] = React.useState(0);
  React.useEffect(() => { const id = requestAnimationFrame(() => setShown(ratio)); return () => cancelAnimationFrame(id); }, [ratio]);
  return <div className="kdz-ring" role="img" aria-label={`${left}${label}`}>
    <svg viewBox="0 0 84 84" aria-hidden="true"><circle cx="42" cy="42" r="36" className="bg" /><circle cx="42" cy="42" r="36" className="fg" pathLength="100" style={{ strokeDasharray: `${Math.round(shown * 100)} 100` }} /></svg>
    <span aria-hidden="true"><b>{left}</b><small>{short}</small></span>
  </div>;
}

export default function ZoneTodayBand({ chips = null }) {
  const [now, setNow] = React.useState(() => new Date());
  React.useEffect(() => { const id = window.setInterval(() => setNow(new Date()), 30000); return () => window.clearInterval(id); }, []);
  const state = schoolDayState(now);
  const title = `${now.getMonth() + 1}월 ${now.getDate()}일 ${WEEK[now.getDay()]}요일`;
  const m = now.getHours() * 60 + now.getMinutes();
  let main = null, side = null;
  if (state.kind === "class") {
    main = { tag: `지금 · ${state.cur.no}교시`, live: true, title: `${state.cur.no}교시 수업 중`, sub: `${state.cur.from} – ${state.cur.to}`, ring: [state.left, state.total, "분 남음"] };
    side = state.next ? { tag: `다음 · ${state.next.no}교시`, title: `${state.next.from} 시작`, sub: state.next.no === 5 ? "점심시간 뒤" : `${state.next.start - state.cur.end}분 쉬고 시작` } : { tag: "다음", title: "오늘 마지막 교시", sub: `${state.cur.to}에 끝나요` };
  } else if (state.kind === "break" || state.kind === "lunch") {
    main = { tag: state.kind === "lunch" ? "점심시간" : "쉬는 시간", title: `다음은 ${state.next.no}교시`, sub: `${state.next.from} – ${state.next.to}`, ring: [state.left, state.total, "분 뒤 시작"] };
    side = { tag: "오늘 남은 수업", title: `${SLOTS.length - state.next.no + 1}개 교시`, sub: `${SLOTS[SLOTS.length - 1].to}에 끝나요` };
  } else if (state.kind === "before") {
    main = { tag: "수업 전", title: `1교시 ${state.next.from} 시작`, sub: `오늘 ${SLOTS.length}개 교시`, ring: state.left <= 60 ? [state.left, 60, "분 뒤 시작"] : null };
    side = { tag: "마지막 교시", title: `${SLOTS[SLOTS.length - 1].no}교시`, sub: `${SLOTS[SLOTS.length - 1].to}에 끝나요` };
  } else if (state.kind === "after") {
    main = { tag: "방과 후", title: "오늘 수업이 끝났어요", sub: `${SLOTS[SLOTS.length - 1].to}에 7교시가 끝났어요` };
    side = { tag: "내일", title: `1교시 ${SLOTS[0].from}`, sub: now.getDay() === 5 ? "다음 주 월요일" : `${WEEK[(now.getDay() + 1) % 7]}요일` };
  } else {
    main = { tag: "주말", title: "오늘은 수업이 없어요", sub: "월요일 1교시 08:40" };
  }
  return <section className="kdz-today" aria-label="오늘">
    <header className="kdz-head"><h2>{title}</h2>{chips && <span className="kdz-chips">{chips}</span>}</header>
    <div className={`kdz-cards${side ? "" : " is-one"}`}>
      <div className="kdz-now">
        <div className="tx"><span className={`kdz-tag${main.live ? " is-live" : ""}`}>{main.live && <i aria-hidden="true" />}{main.tag}</span><b>{main.title}</b><span className="sub">{main.sub}</span></div>
        {main.ring && <Ring left={main.ring[0]} total={main.ring[1]} label={main.ring[2]} />}
      </div>
      {side && <div className="kdz-next"><span className="kdz-tag is-quiet">{side.tag}</span><b>{side.title}</b><span className="sub">{side.sub}</span></div>}
    </div>
    {state.kind !== "weekend" && <ol className="kdz-periods" aria-label="오늘 교시">
      {SLOTS.map(slot => {
        const done = m >= slot.end, on = state.kind === "class" && state.cur.no === slot.no;
        return <li key={slot.no} className={done ? "is-done" : on ? "is-on" : ""} aria-current={on ? "time" : undefined}>
          <i>{done ? <Check size={13} strokeWidth={3} aria-label="끝남" /> : slot.no}</i>
          <b>{slot.no}교시</b><small title={`${slot.from} – ${slot.to}`}>{slot.from}</small>
        </li>;
      })}
    </ol>}
  </section>;
}
