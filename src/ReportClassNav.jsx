import React from "react";
import { ChevronLeft, ChevronRight, Printer, UsersRound } from "lucide-react";
import "./reportClassNav.css";

export default function ReportClassNav({ rooms, grade, homeClass, sid, onPick, onPrint, onRoster }) {
  const current = rooms.find(group => group.students.some(row => row.sid === sid));
  const home = rooms.find(group => Number(group.room) === Number(homeClass));
  const students = current?.students || [];
  const pos = students.findIndex(row => row.sid === sid);
  const pickRoom = room => {
    const first = room?.students[0];
    if (first && current !== room) onPick(first.sid);
  };
  if (!rooms.length) return null;
  return <nav className="report-class-nav no-print" aria-label="반별 성적 리포트">
    <div className="rc-room">
      <UsersRound size={17} aria-hidden="true"/>
      <select aria-label="리포트 학급" value={current?.room || ""} onChange={e=>pickRoom(rooms.find(item=>item.room===e.target.value))}>
        {!current && <option value="" disabled>반 선택</option>}
        {rooms.map(group=><option key={group.room} value={group.room}>{grade}학년 {group.room}반{group===home ? " · 우리 반" : ""}</option>)}
      </select>
      {home && current!==home && <button type="button" onClick={()=>pickRoom(home)}>우리 반</button>}
    </div>
    {current && <div className="rc-students">
      <button type="button" aria-label="이전 학생" disabled={pos<=0} onClick={()=>onPick(students[pos-1].sid)}>
        <ChevronLeft size={16} aria-hidden="true"/><span>이전</span>
      </button>
      <select aria-label="리포트 학생" value={sid} onChange={e=>onPick(e.target.value)}>
        {students.map(row=><option key={row.sid} value={row.sid}>{row.number}번 {row.name} · {row.sid}</option>)}
      </select>
      <button type="button" aria-label="다음 학생" disabled={pos>=students.length-1} onClick={()=>onPick(students[pos+1].sid)}>
        <span>다음</span><ChevronRight size={16} aria-hidden="true"/>
      </button>
      <span aria-live="polite" aria-atomic="true">{pos+1} / {students.length}명</span>
    </div>}
    <div className="rc-actions">
      {onRoster && <button type="button" className="rc-roster" onClick={onRoster}>반 명단</button>}
      <button type="button" className="rc-print" onClick={()=>onPrint(current?.room || "")}><Printer size={16} aria-hidden="true"/>반 인쇄</button>
    </div>
  </nav>;
}
