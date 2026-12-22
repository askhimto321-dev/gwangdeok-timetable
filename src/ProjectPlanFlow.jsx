import React from "react";
import { CalendarDays, ChevronLeft, ChevronRight, Table2 } from "lucide-react";
import { blockedDate } from "./projectRules.js";
import "./projectPlanFlow.css";

export function PlanStages({stage, onStage, project, accepted, time}) {
  const written = [project.purpose,project.method,project.expected].filter(v=>v?.trim()).length;
  const stages = [
    ["overview","개요 작성",written+" / 3항목"],
    ["schedule","회차별 활동",accepted+"회 · "+time],
    ["proof","계획서 확인","출력 미리보기"],
  ];
  return <nav aria-label="계획서 작성 단계" className="vp-flow-stages">
    {stages.map(([key,title,summary],i)=><button key={key} type="button" data-kdn-bare
      data-vp-stage={key} aria-pressed={stage===key} onClick={()=>onStage(key)}>
      <span>{i+1}</span>{title}<small>{summary}</small>
    </button>)}
  </nav>;
}

export function ScheduleMode({table, onChange, readOnly}) {
  return <div role="group" aria-label="일정 보기 방식" className="vp-flow-mode">
    <button type="button" data-kdn-bare aria-pressed={!table} onClick={()=>onChange(false)}>
      <CalendarDays size={16}/>달력</button>
    <button type="button" data-kdn-bare data-vp-grid aria-pressed={table} onClick={()=>onChange(true)}>
      <Table2 size={16}/>{readOnly ? "표 보기" : "표 입력"}</button>
  </div>;
}

// 빈 줄을 건너뛰어도 제출 서식의 회차 번호와 같게 표시한다.
// 같은 날짜를 중복 입력했거나 날짜가 비어 있어도 회차 선택으로 직접 수정할 수 있다.
export function SessionPicker({rows, layout, current, onSelect}) {
  const choices=layout.flatMap(({at},i)=>at>=0 || current===i ? [i] : []);
  const position=choices.indexOf(current);
  return <div className="vp-flow-picker">
    <button type="button" data-kdn-bare aria-label="이전 회차" disabled={position<=0}
      onClick={()=>onSelect(choices[position-1])}><ChevronLeft size={18}/></button>
    <select aria-label="회차 선택" value={current} onChange={e=>onSelect(Number(e.target.value))}>
      {choices.map(i=><option key={layout[i].key} value={i}>{layout[i].at<0 ? "새 회차" :
        (layout[i].at+1)+"회차 · "+(rows[i].date?.replaceAll("-",".") || "날짜 미정")}</option>)}
    </select>
    <button type="button" data-kdn-bare aria-label="다음 회차" disabled={position>=choices.length-1}
      onClick={()=>onSelect(choices[position+1])}><ChevronRight size={18}/></button>
  </div>;
}

export function PlanCalendar({project,data,month,onMonth,rows,layout,current,onSelect,onDate,readOnly,limit,rowErrors}) {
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
      <p>{readOnly ? "표시된 날짜를 눌러 회차를 확인하세요." :
        limit && !filling ? "등록 가능한 회차를 모두 사용했습니다." :
        filling ? "날짜를 누르면 현재 회차에 입력됩니다." : "빈 날짜를 누르면 새 회차가 추가됩니다."}</p>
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
        const number=slot ? (at+1)+"회" : "";
        const error=rowErrors[at]?.length;
        const label=[num+"월 "+day+"일",slot ? number+"차" : "",slot?.start,slot?.place,
          blocked || (error ? "입력 확인" : "")].filter(Boolean).join(" · ");
        return <button key={n} type="button" data-kdn-bare aria-label={label} title={label}
          data-planned={!!slot} data-error={!!error} data-blocked={!!blocked}
          aria-pressed={index===current} aria-current={date===data.today?"date":undefined}
          disabled={!slot && (readOnly || !!blocked || (limit && !filling))}
          onClick={()=>slot ? onSelect(index) : onDate(date)}>
          <span>{day}</span>
          {slot && <><b>{number}{slot.start && <em> · {slot.start}</em>}</b><small>{slot.place}</small></>}
        </button>;
      })}
    </div>
  </div>;
}
