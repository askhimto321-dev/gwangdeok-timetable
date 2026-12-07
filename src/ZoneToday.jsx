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

// 학급 시간표 칸 글자: 이동수업("A_확통")은 과목 + 반 묶음으로 보여 줘요.
export function cellText(cell) {
  const raw = String(cell || "").trim();
  if (!raw) return "";
  const m = raw.match(/^([A-Z])(?:\((\d+)\))?_(.+)$/);
  return m ? `${m[3]} · 이동${m[1]}` : raw;
}
const DAY_KEYS = ["월", "화", "수", "목", "금"];
// 칸에는 줄임말만(괄호 안 풀이는 마우스를 올리면 보여요): "미창22(미술창작)" → "미창22"
const shortName = text => String(text || "").replace(/\s*\([^)]*\)\s*$/, "") || String(text || "");
// 시간표 줄임말 → 과목 이름(관리자의 줄임말 표 기준). 표에 없으면 괄호 안 풀이, 그것도 없으면 줄임말 그대로.
export function fullSubject(abbrev, names = {}) {
  const raw = String(abbrev || "").trim();
  if (!raw) return "";
  const paren = raw.match(/\(([^)]+)\)\s*$/);
  const key = raw.replace(/\s*\([^)]*\)\s*$/, "");
  return names[raw] || names[key] || names[key.replace(/\s+/g, "")] || (paren ? paren[1] : key);
}
const moveOf = raw => String(raw || "").trim().match(/^([A-Z])(?:\((\d+)\))?_(.+)$/);

// 담임 학급의 이번 주 시간표(오늘 열·지금 교시 강조)
export function ClassWeekCard({ grid, label = "", names = {}, now = new Date() }) {
  if (!grid || !DAY_KEYS.some(day => (grid[day] || []).some(Boolean))) return null;
  const today = WEEK[now.getDay()];
  const state = schoolDayState(now);
  return <section className="kdz-card kdz-week" aria-label={`${label} 이번 주 시간표`}>
    <h3 className="kdz-h">{label} 시간표<small>이번 주</small></h3>
    <div className="kdz-week-tw"><table>
      <thead><tr><th scope="col">교시</th>{DAY_KEYS.map(day => <th key={day} scope="col" className={day === today ? "is-today" : ""}>{day}{day === today ? " · 오늘" : ""}</th>)}</tr></thead>
      <tbody>{SLOTS.map(slot => <tr key={slot.no}><th scope="row"><b>{slot.no}</b><small>{slot.from}</small></th>{DAY_KEYS.map(day => {
        const on = day === today && state.kind === "class" && state.cur.no === slot.no;
        const raw = String((grid[day] || [])[slot.no - 1] || "").trim();
        const mv = moveOf(raw);
        const name = fullSubject(mv ? mv[3] : raw, names);
        return <td key={day} className={`${day === today ? "is-today" : ""}${on ? " is-now" : ""}`} title={raw ? `${name}${mv ? ` · 이동수업 ${mv[1]}` : ""}` : undefined}>{!raw ? <span className="none">–</span> : <><span className="s">{name}</span>{mv && <small aria-label={`이동수업 ${mv[1]}`}>{mv[1]}</small>}</>}</td>;
      })}</tr>)}</tbody>
    </table></div>
  </section>;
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

export default function ZoneTodayBand({ chips = null, grid = null, names = {}, showPeriods = true }) {
  const [now, setNow] = React.useState(() => new Date());
  React.useEffect(() => { const id = window.setInterval(() => setNow(new Date()), 30000); return () => window.clearInterval(id); }, []);
  const state = schoolDayState(now);
  const title = `${now.getMonth() + 1}월 ${now.getDate()}일 ${WEEK[now.getDay()]}요일`;
  const m = now.getHours() * 60 + now.getMinutes();
  const weekend = state.kind === "weekend";
  // 담임이면 그 학급 오늘(주말엔 월요일) 과목을 교시 띠·지금 카드에 같이 보여 줘요.
  const dayKey = weekend ? "월" : WEEK[now.getDay()];
  const subj = no => { const raw = grid?.[dayKey]?.[no - 1]; if (!raw) return ""; const mv = moveOf(raw); return fullSubject(mv ? mv[3] : raw, names); };
  // 교시 띠 칸은 좁아서 과목 이름만(이동수업 묶음 글자는 빼요)
  const subjShort = no => String(grid?.[dayKey]?.[no - 1] || "").trim().replace(/^[A-Z](?:\(\d+\))?_/, "");
  const clock = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
  let main = null, side = null;
  if (state.kind === "class") {
    main = { tag: `지금 · ${state.cur.no}교시`, live: true, title: subj(state.cur.no) ? `${state.cur.no}교시 · ${subj(state.cur.no)}` : `${state.cur.no}교시 수업 중`, sub: `${state.cur.from} – ${state.cur.to}`, ring: [state.left, state.total, "분 남음"] };
    side = state.next ? { tag: `다음 · ${state.next.no}교시`, title: subj(state.next.no) ? `${subj(state.next.no)} · ${state.next.from}` : `${state.next.from} 시작`, sub: state.next.no === 5 ? "점심시간 뒤" : `${state.next.start - state.cur.end}분 쉬고 시작` } : { tag: "다음", title: "오늘 마지막 교시", sub: `${state.cur.to}에 끝나요` };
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
    main = { tag: "주말", title: "오늘은 수업이 없어요", sub: "푹 쉬세요" };
    side = { tag: "다음 수업일", title: `월요일 1교시 ${SLOTS[0].from}`, sub: subj(1) ? `1교시 ${subj(1)}` : `${SLOTS.length}개 교시` };
  }
  return <section className="kdz-today" aria-label="오늘">
    <header className="kdz-head"><h2>{title}<time className="kdz-clock" dateTime={now.toISOString()}>{clock}</time></h2>{chips && <span className="kdz-chips">{chips}</span>}</header>
    <div className={`kdz-cards${side ? "" : " is-one"}`}>
      <div className="kdz-now">
        <div className="tx"><span className={`kdz-tag${main.live ? " is-live" : ""}`}>{main.live && <i aria-hidden="true" />}{main.tag}</span><b>{main.title}</b><span className="sub">{main.sub}</span></div>
        {main.ring && <Ring left={main.ring[0]} total={main.ring[1]} label={main.ring[2]} />}
      </div>
      {side && <div className="kdz-next"><span className="kdz-tag is-quiet">{side.tag}</span><b>{side.title}</b><span className="sub">{side.sub}</span></div>}
    </div>
    {showPeriods && <ol className="kdz-periods" aria-label={weekend ? "월요일 교시" : "오늘 교시"}>
      {SLOTS.map(slot => {
        const done = !weekend && m >= slot.end, on = state.kind === "class" && state.cur.no === slot.no;
        return <li key={slot.no} className={done ? "is-done" : on ? "is-on" : ""} aria-current={on ? "time" : undefined}>
          <i>{done ? <Check size={13} strokeWidth={3} aria-label="끝남" /> : slot.no}</i>
          <b title={subj(slot.no) || undefined}>{subj(slot.no) || `${slot.no}교시`}</b><small title={`${slot.from} – ${slot.to}`}>{slot.from}</small>
        </li>;
      })}
    </ol>}
  </section>;
}

// 선생님 ZONE 홈 맨 위(사진판): 시간대 사진 + 큰 시계 + 지금 상태 + 1~7교시 줄 + 하루 진행선.
// 사진은 천천히 확대되고(움직임 줄이기 설정이면 멈춤), 지금 교시 칸은 남은 시간만큼 채워져요.
export function ZoneHero({ chips = null, grid = null, names = {}, credit = "" }) {
  const [now, setNow] = React.useState(() => new Date());
  const [ready, setReady] = React.useState(false);
  React.useEffect(() => { const id = window.setInterval(() => setNow(new Date()), 30000); const r = requestAnimationFrame(() => setReady(true)); return () => { window.clearInterval(id); cancelAnimationFrame(r); }; }, []);
  const state = schoolDayState(now);
  const m = now.getHours() * 60 + now.getMinutes();
  const weekend = state.kind === "weekend";
  const dayKey = weekend ? "월" : WEEK[now.getDay()];
  const subj = no => { const raw = grid?.[dayKey]?.[no - 1]; if (!raw) return ""; const mv = moveOf(raw); return fullSubject(mv ? mv[3] : raw, names); };
  const first = SLOTS[0], last = SLOTS[SLOTS.length - 1];
  const photo = weekend || state.kind === "after" ? "after" : state.kind === "before" ? "morning" : "class";
  const dayPct = weekend ? 0 : Math.max(0, Math.min(100, ((m - first.start) / (last.end - first.start)) * 100));
  const clock = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
  let tag = "", line = "", live = false;
  if (state.kind === "class") { live = true; tag = `${state.cur.no}교시`; line = subj(state.cur.no) ? `${subj(state.cur.no)} · ${state.left}분 남음` : `${state.left}분 남음`; }
  else if (state.kind === "break" || state.kind === "lunch") { tag = state.kind === "lunch" ? "점심시간" : "쉬는 시간"; line = `${state.next.no}교시${subj(state.next.no) ? ` ${subj(state.next.no)}` : ""} · ${state.left}분 뒤`; }
  else if (state.kind === "before") { tag = "수업 전"; line = `1교시 ${first.from} 시작`; }
  else if (state.kind === "after") { tag = "방과 후"; line = `오늘 수업이 끝났어요 · 내일 1교시 ${first.from}`; }
  else { tag = "주말"; line = `월요일 1교시 ${first.from}`; }
  return <section className={`kdh5${ready ? " is-ready" : ""}`} aria-label="오늘">
    <img className="ph" src={`/home/${photo}.jpg`} srcSet={`/home/${photo}-960.jpg 960w, /home/${photo}.jpg 1280w`} sizes="(max-width: 900px) 100vw, 1280px" alt="" aria-hidden="true" decoding="async" />
    <div className="sh" aria-hidden="true" />
    <div className="tx">
      <span className="dt">{now.getMonth() + 1}월 {now.getDate()}일 {WEEK[now.getDay()]}요일</span>
      <time className="clk" dateTime={now.toISOString()}>{clock}</time>
      <span className="st"><em className={live ? "is-live" : ""}>{live && <i aria-hidden="true" />}{tag}</em>{line}</span>
      {chips && <span className="chips">{chips}</span>}
    </div>
    <ol className="tl" aria-label={weekend ? "월요일 교시" : "오늘 교시"}>{SLOTS.map(slot => {
      const done = !weekend && m >= slot.end, on = state.kind === "class" && state.cur.no === slot.no;
      const fill = on ? Math.round(((m - slot.start) / (slot.end - slot.start)) * 100) : done ? 100 : 0;
      return <li key={slot.no} className={done ? "is-done" : on ? "is-on" : ""} aria-current={on ? "time" : undefined} style={{ "--f": `${ready ? fill : 0}%` }}>
        <span className="n">{done ? <Check size={12} strokeWidth={3} aria-label="끝남" /> : slot.no}</span>
        <b title={subj(slot.no) || undefined}>{subj(slot.no) || `${slot.no}교시`}</b><small>{slot.from}</small>
      </li>;
    })}</ol>
    <div className="dp" aria-hidden="true"><i style={{ width: `${ready ? dayPct : 0}%` }} /></div>
    {credit && <small className="cr">{credit}</small>}
  </section>;
}
