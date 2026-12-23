// 자료가 아직 없거나 학생을 고르기 전 화면. 빈 상자 대신 화면 이름, 바로 할 일, 하는 순서를 보여 줍니다.
import React, { useMemo, useState } from "react";
import ToolMark from "./ToolMark.jsx";
import "./startPanel.css";

// tone: 뜻 색(blue 자료·지필, green 수업·수행, amber 결과, violet 진학)
export default function StartPanel({ tool = "", title = "", icon: Icon, tone = "green", headline, text = "", steps = [], children }) {
  return <section className="kd-start" data-tone={tone}>
    {title && <h2 className="kd-start-title">{tool && <ToolMark tool={tool}/>}{title}</h2>}
    <div className="kd-start-card" data-steps={steps.length > 0 || undefined}>
      <div className="kd-start-main">
        {Icon && <span className="ic" aria-hidden="true"><Icon size={24} /></span>}
        <b>{headline}</b>
        {text && <p>{text}</p>}
        {children && <div className="acts">{children}</div>}
      </div>
      {steps.length > 0 && <ol className="kd-start-steps" aria-label="하는 순서">
        {steps.map((step, i) => <li key={step}><i aria-hidden="true">{i + 1}</i><span>{step}</span></li>)}
      </ol>}
    </div>
  </section>;
}

// 학생 고르기: 반을 누르고 이름을 누릅니다. 담임이면 우리 반이 먼저 열려요.
export function ClassStudentPicker({ roster = {}, homeClass = "", picked = [], onPick, label = "학생 고르기" }) {
  const byClass = useMemo(() => {
    const map = new Map();
    Object.entries(roster || {}).forEach(([sid, info]) => {
      const cls = Number(info?.class);
      if (!cls || !info?.name) return;
      if (!map.has(cls)) map.set(cls, []);
      map.get(cls).push({ sid, ...info });
    });
    map.forEach(list => list.sort((a, b) => Number(a.number) - Number(b.number)));
    return map;
  }, [roster]);
  const classes = [...byClass.keys()].sort((a, b) => a - b);
  const [choice, setChoice] = useState(0);
  const shown = byClass.has(choice) ? choice : byClass.has(Number(homeClass)) ? Number(homeClass) : classes[0];
  if (!classes.length) return null;
  const list = byClass.get(shown) || [];
  return <section className="kd-pick" aria-label={label}>
    <header>
      <b>{label}</b>
      <div className="cls" role="group" aria-label="반">{classes.map(cls => <button key={cls} type="button" data-kdn-bare aria-pressed={cls === shown} onClick={() => setChoice(cls)}>{cls}반</button>)}</div>
      <span className="cnt">{list.length}명</span>
    </header>
    <div className="list">{list.map(st => {
      const on = picked.includes(String(st.sid));
      return <button key={st.sid} type="button" data-kdn-bare aria-pressed={picked.length || on ? on : undefined} onClick={() => onPick?.(String(st.sid))} title={String(st.sid)}><small>{Number(st.number) || ""}번</small><b>{st.name}</b></button>;
    })}</div>
  </section>;
}
