import React, { useEffect, useId, useRef, useState } from "react";
import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight, Plus, Table2 } from "lucide-react";
import { blockedDate } from "./projectRules.js";
import "./projectPlanFlow.css";


// 회차를 늘리는 방법은 여러 가지지만 단추는 하나만 둔다.
export function AddSessions({items, disabled, limit}) {
  const [open,setOpen]=useState(false);
  const box=useRef(null), trigger=useRef(null), id=useId();
  useEffect(()=>{
    if(!open)return;
    const close=e=>{if(!box.current?.contains(e.target))setOpen(false);};
    document.addEventListener("pointerdown",close);
    document.addEventListener("focusin",close);
    return ()=>{
      document.removeEventListener("pointerdown",close);
      document.removeEventListener("focusin",close);
    };
  },[open]);
  return <div className="vp-flow-add" ref={box} onKeyDown={e=>{
    if(open && e.key==="Escape"){e.stopPropagation();setOpen(false);trigger.current?.focus();}
  }}>
    <button type="button" data-kdn-bare className="vp-btn vpf-new" ref={trigger} aria-expanded={open} aria-controls={id}
      disabled={disabled} onClick={()=>setOpen(!open)}>
      <Plus size={16} aria-hidden="true"/>{disabled ? "최대 "+limit+"회" : "회차 추가"}<ChevronDown size={15} aria-hidden="true"/></button>
    <div id={id} hidden={!open || disabled} className="vp-flow-menu">
      {items.filter(Boolean).map(({icon:Icon,label,hint,run})=><button key={label} type="button" data-kdn-bare
        onClick={()=>{setOpen(false);run();}}><Icon size={17} aria-hidden="true"/><b>{label}</b>{hint && <small>{hint}</small>}</button>)}
    </div>
  </div>;
}

export function ScheduleMode({table, onChange, readOnly}) {
  return <div role="group" aria-label="일정 보기 방식" className="vp-flow-mode">
    <button type="button" data-kdn-bare aria-pressed={!table} onClick={()=>onChange(false)}>
      <CalendarDays size={16}/>달력</button>
    <button type="button" data-kdn-bare data-vp-grid aria-pressed={table} onClick={()=>onChange(true)}>
      <Table2 size={16}/>표</button>
  </div>;
}

// 빈 줄을 건너뛰어도 제출 서식의 회차 번호와 같게 표시한다.
// 같은 날짜를 중복 입력했거나 날짜가 비어 있어도 회차 선택으로 직접 수정할 수 있다.
export function SessionPicker({rows, layout, current, onSelect, time}) {
  const choices=layout.flatMap(({at},i)=>at>=0 || current===i ? [i] : []);
  const place=choices.indexOf(current);
  return <div className="vp-flow-picker">
    <button type="button" data-kdn-bare aria-label="이전 회차" title="이전 회차" disabled={place<=0} onClick={()=>onSelect(choices[place-1])}><ChevronLeft size={17}/></button>
    <select aria-label="회차 선택" value={current} onChange={e=>onSelect(Number(e.target.value))}>
      {choices.map(i=><option key={layout[i].key} value={i}>{layout[i].at<0 ? "새 회차" :
        (layout[i].at+1)+"회차 "+(rows[i].date?.slice(5).replace("-",".") || "날짜 미정")}</option>)}
    </select>
    <button type="button" data-kdn-bare aria-label="다음 회차" title="다음 회차" disabled={place>=choices.length-1} onClick={()=>onSelect(choices[place+1])}><ChevronRight size={17}/></button>
    {time && <span>{time}</span>}
  </div>;
}

export function PlanCalendar({project,data,month,onMonth,rows,layout,current,onSelect,onDate,readOnly,limit,rowErrors,writing=[],tools}) {
  const [year,num]=month.split("-").map(Number);
  const first=new Date(Date.UTC(year,num-1,1)).getUTCDay();
  const count=new Date(Date.UTC(year,num,0)).getUTCDate();
  const weeks=Math.ceil((first+count)/7);
  const move=delta=>onMonth(new Date(Date.UTC(year,num-1+delta,1)).toISOString().slice(0,7));
  const filling=!rows[current].date;
  const dates=new Map();
  rows.forEach((s,i)=>{
    if (s.date && (!dates.has(s.date) || i===current)) dates.set(s.date,i);
  });
  return <div className="vp-flow-calendar">
    <div className="vp-flow-toolbar">
      <div className="vp-flow-month">
        <button type="button" data-kdn-bare aria-label="이전 달" disabled={month===project.year+"-03"}
          onClick={()=>move(-1)}><ChevronLeft size={18}/></button>
        <strong aria-live="polite">{year}년 {num}월</strong>
        <button type="button" data-kdn-bare aria-label="다음 달" disabled={month===(project.year+1)+"-02"}
          onClick={()=>move(1)}><ChevronRight size={18}/></button>
      </div>
      {!readOnly && filling && <p>날짜를 누르면 회차가 들어갑니다.</p>}
      {tools}
    </div>
    <div className="vp-flow-days" data-weeks={weeks}>
      {Array.from("일월화수목금토",day=><b key={day}>{day}</b>)}
      {Array.from({length:weeks*7},(_,n)=>{
        const day=n-first+1;
        if (day<1 || day>count) return <span key={n}/>;
        const date=month+"-"+String(day).padStart(2,"0");
        const index=dates.get(date);
        const slot=rows[index];
        const at=layout[index]?.at;
        const blocked=blockedDate(date,data.events,data.rules,project);
        const holiday=blocked.match(/^(.+?)(?: 날)?에는 활동할 수 없습니다\.$/)?.[1] || (blocked ? "휴업일" : "");
        const weekend=holiday==="일요일" || holiday==="토요일";
        const number=slot ? (at+1)+"회" : "";
        const error=rowErrors[at]?.length || writing.some(v=>v.index===at && v.code!=="blank");
        const blank=slot && !slot.content?.trim();
        const label=[num+"월 "+day+"일",slot ? number+"차" : "",slot?.start,slot?.place,blank && "활동 내용 없음",
          blocked || (error ? "입력 확인" : "")].filter(Boolean).join(" · ");
        return <button key={n} type="button" data-kdn-bare aria-label={label} title={label}
          data-planned={!!slot} data-error={!!error} data-blocked={!!blocked} data-weekend={/^[토일]요일$/.test(holiday)}
          aria-pressed={index===current} aria-current={date===data.today?"date":undefined}
          disabled={!slot && (readOnly || !!blocked || (limit && !filling))}
          onClick={()=>slot ? onSelect(index) : onDate(date)}>
          <span>{day}</span>
          {slot ? <><b>{number}{slot.start && <em> {slot.start}</em>}</b><small data-blank={blank || undefined}>{blank ? "내용 없음" : slot.place}</small></> :
            holiday && !/^[토일]요일$/.test(holiday) && <small>{holiday}</small>}
        </button>;
      })}
    </div>
  </div>;
}
