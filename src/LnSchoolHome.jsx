import React, { useState } from "react";
import { ArrowUpRight, CalendarDays, ChevronRight, Search } from "lucide-react";
import { CampusScenes } from "./LightNewCampus.jsx";
import { schoolDayState, cellText, fullSubject } from "./ZoneToday.jsx";
import { PERIOD_TIMES } from "./lessonStamps.js";
import { recordWindow } from "./recordDeadlines.js";
import { fireOverlay } from "./AppOverlays.jsx";

const week = "일월화수목금토";
const dayNumber = time => {
  const d = new Date(time);
  return d.getMonth()+1 + "." + d.getDate() + "(" + week[d.getDay()] + ")";
};
const calendar = () => fireOverlay("kd:calendar");
const search = () => fireOverlay("kd:search");
function dueItems(events, now, exam, examZone, onOpenRecords) {
  const window = recordWindow(now);
  const items = events.map(e => ({title:e.label, days:e.days, date:e.start, end:e.end, open:calendar}));
  if (onOpenRecords && window.toEnd >= 0 && window.toStart <= 7) {
    items.push({title:"생기부 제출 마감", days:window.toEnd, date:window.end, open:onOpenRecords});
  }
  if (exam?.phase === "after" && examZone.length) {
    const date = new Date(exam.checkEnd+"T00:00:00").getTime();
    const days = Math.round((date-window.today)/86400000);
    if (days>=0) items.push({title:"성적 산출 · 확인", days, date, open:examZone[0].onClick});
  }
  return items.sort((a,b)=>a.days-b.days || Number(a.open===calendar)-Number(b.open===calendar)).slice(0,4);
}

export default function LnSchoolHome({ schoolDay, now, events, exam, examZone, shortcuts, onOpenRecords }) {
  const { tables, grade, names, room, notices, canSearch } = schoolDay;
  const groups = Object.keys(tables).filter(key=>tables[key] && [..."월화수목금"].some(d=>tables[key][d]?.some(Boolean))).sort((a,b)=>Number(a)-Number(b));
  const [picked, choose] = useState("");
  const selected = groups.includes(picked) ? picked : groups.includes(String(room)) ? String(room) : groups[0];
  const state = schoolDayState(now);
  const weekday = state.kind==="weekend" ? "월" : week[now.getDay()];
  const lessons = tables[selected]?.[weekday] || [];
  const course = no => cellText(lessons[no-1]);
  const period = state.cur || state.next;
  const status = state.cur ? "수업 중" : {before:"수업 전",lunch:"점심시간",break:"쉬는 시간",weekend:"주말",after:"방과 후"}[state.kind];
  const due = dueItems(events,now,exam,examZone,onOpenRecords);
  const route = key => shortcuts.find(s=>s.key===key);
  const quick = [...(exam ? examZone : []), ...shortcuts].filter((s,i,all)=>{
    const key = s.key==="minimumAchievement" && examZone.some(a=>a.key==="minimum") && exam ? "minimum" : s.key;
    return all.findIndex(a=>a.key===key)===i;
  });
  const clock = now.toLocaleTimeString("ko-KR",{hour12:false,hour:"2-digit",minute:"2-digit"});
  return <main className="ln-school-home">
    <div className="ln-day-column">
      <header className="ln-home-hero">
        <CampusScenes/>
        <span>{now.getMonth()+1}월 {now.getDate()}일 {week[now.getDay()]}요일{selected && "　·　"+grade+"학년 "+selected+"반"}</span>
        <h1>{period ? (state.cur ? "" : "다음 ") + period.no+"교시 "+course(period.no) : clock} <small>{status}</small></h1>
        <span>{period ? period.from+" – "+period.to+"　·　"+state.left+"분 후 "+(state.cur?"종료":"시작") : state.kind==="weekend" ? "월요일 학급 시간표를 확인하세요." : "오늘 수업이 끝났습니다."}</span>
      </header>
      <section className="ln-home-box ln-home-classes">
        <div className="ln-home-title"><h2>{selected ? (state.kind==="weekend" ? "월요일" : "오늘")+" 시간표" : "학급 시간표"}</h2>
          {selected && <select value={selected} onChange={e=>choose(e.target.value)} aria-label="시간표 학급">{groups.map(key=><option key={key} value={key}>{grade}학년 {key}반</option>)}</select>}
          {route("timetable") && <button onClick={route("timetable").onClick}>시간표 열기 <ArrowUpRight size={15}/></button>}
        </div>
        {selected ? <table aria-label={grade+"학년 "+selected+"반 "+weekday+"요일 학급 시간표"}>
          <thead><tr><th>교시</th><th>시간</th><th>과목</th><th>수업 형태</th></tr></thead>
          <tbody>{PERIOD_TIMES.map(([from,to],i)=>{
            const raw=String(lessons[i] || "").trim();
            const move=raw.match(/^([A-Z])(?:\(\d+\))?_(.+)$/);
            return <tr key={from} aria-current={state.cur?.no===i+1 ? "time" : undefined}>
              <th scope="row">{i+1}교시</th><td>{from} – {to}</td><td>{fullSubject(move?.[2] || raw,names) || "—"}</td>
              <td>{move ? "이동 "+move[1] : raw ? "학급" : "—"}</td>
            </tr>;
          })}</tbody>
        </table> : <p>표시할 학급 시간표가 없습니다.</p>}
      </section>
    </div>
    <div className="ln-day-column">
      <section className="ln-home-box ln-home-events">
        <div className="ln-home-title"><h2>다가오는 일정</h2><button onClick={calendar}><CalendarDays size={15}/> 달력 열기</button></div>
        {due.map(({title,date,days,end,open},i)=><button className="ln-home-event" onClick={open} key={title+date+i}>
          <b data-urgent={days<=2}>{days<0?"진행 중":days===0?"오늘":"D-"+days}</b>
          <span>{title}<small>{dayNumber(date)}{end>date && " – "+dayNumber(end)}</small></span><ChevronRight size={16}/>
        </button>)}
        {!due.length && <p>45일 안에 예정된 학사일정이 없습니다.</p>}
      </section>
      <section className="ln-home-box ln-home-news">
        <div className="ln-home-title"><h2>교직원 공지</h2>{canSearch && <button onClick={search}><Search size={15}/> 학생·메뉴 찾기</button>}</div>
        {notices.length ? notices.slice(0,3).map((n,i)=><details key={n.id||i}>
          <summary>{n.title || "공지사항"}</summary><div>{n.text || n.content || n.body || "알림함에서 자세한 내용을 확인하세요."}</div>
        </details>) : <p>현재 표시할 교직원 공지가 없습니다.</p>}
      </section>
      <nav aria-label="업무 바로가기" className="ln-home-tools">{quick.map(s=><button key={s.key} onClick={s.onClick}>{s.icon}{s.title}</button>)}</nav>
    </div>
  </main>;
}
