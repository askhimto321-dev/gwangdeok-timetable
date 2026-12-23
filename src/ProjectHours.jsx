import React,{useState} from "react";
import { ArrowRight, Clock, ListChecks, RotateCcw } from "lucide-react";
import { creditLimit, formatMinutes, savedCredit } from "./projectFlow.js";
import { slotMinutes } from "./projectRules.js";
import "./projectHours.css";

export const asTime=n=>({hour:String(Math.floor(n/60)),minute:String(n%60)});
export const readTime=({hour,minute})=>/^\d+$/.test(hour) && /^\d{1,2}$/.test(minute) && +minute<60 ? +hour*60+Number(minute) : NaN;
const units=[["hour","시간"],["minute","분"]];

function TimeFields({value,onChange,label,invalid,max}) {
  return <div className="vhr-time">{units.map(([key,unit])=><label key={key}>
    <input type="number" min="0" step="1" inputMode="numeric" max={key==="hour"?max:59} aria-label={label+" "+unit}
      aria-invalid={invalid || undefined} value={value[key]} onChange={e=>onChange({...value,[key]:e.target.value})}/>{unit}</label>)}</div>;
}

// 봉사시간 탭과 확인서가 같은 입력 표를 쓴다. rows: {sid,name,attendance,limit}, values: 학번별 {hour,minute} 글자
export function HoursEditor({rows,values,setValues,readOnly=false,children}) {
  const longest=Math.max(0,...rows.map(m=>m.limit));
  const [bulk,setBulk]=useState(()=>asTime(longest)),[message,setMessage]=useState("");
  const minutes=readTime(bulk);
  const fill=pick=>setValues(Object.fromEntries(rows.map(m=>[m.sid,asTime(pick(m))])));
  function apply() {
    if(!Number.isInteger(minutes))return;
    fill(m=>Math.min(minutes,m.limit));
    const short=rows.filter(m=>m.limit<minutes).length;
    setMessage(rows.length+"명에게 "+formatMinutes(minutes)+" 입력"+(short?" · 참여 시간이 짧은 "+short+"명은 각자 최대 시간으로 맞춤":""));
  }
  return <div className="vhr">
    {!readOnly && <div className="vhr-bulk" role="group" aria-label="봉사시간 일괄 입력">
      <strong><ListChecks size={17} aria-hidden="true"/>일괄 입력</strong>
      <TimeFields label="일괄 입력" value={bulk} onChange={v=>{setBulk(v);setMessage("");}} invalid={!Number.isInteger(minutes)}/>
      <button type="button" data-kdn-bare className="vp-btn vhr-apply" disabled={!Number.isInteger(minutes)} onClick={apply}>
        {rows.length}명에게 적용<ArrowRight size={15} aria-hidden="true"/></button>
      <button type="button" data-kdn-bare className="vp-btn" onClick={()=>{fill(m=>m.limit);setMessage("출석한 시간대로 "+rows.length+"명 입력");}}>
        <RotateCcw size={15} aria-hidden="true"/>참여 시간대로</button>
      <span role="status">{message}</span>
    </div>}
    {children}
    <div className="vp-tablewrap">
      <table aria-label="학생별 봉사 인정 시간" className="vhr-table">
        <colgroup><col style={{width:"15%"}}/><col/><col style={{width:"18%"}}/><col style={{width:"18%"}}/><col style={{width:"30%"}}/></colgroup>
        <thead><tr><th scope="col">학번</th><th scope="col">성명</th><th scope="col">참여 시간</th><th scope="col">최대 인정</th><th scope="col">인정 시간</th></tr></thead>
        <tbody>{rows.map(m=>{
          const n=readTime(values[m.sid]),wrong=!Number.isInteger(n) || n>m.limit;
          return <tr key={m.sid} data-zero={n===0 || undefined}>
            <td>{m.sid}</td><th scope="row">{m.name}</th><td>{formatMinutes(m.attendance)}</td><td>{formatMinutes(m.limit)}</td>
            <td>{readOnly ? <b>{formatMinutes(n)}</b> : <>
              <TimeFields label={m.sid+" 인정"} max={Math.floor(m.limit/60)} value={values[m.sid]} invalid={wrong}
                onChange={v=>{setMessage("");setValues({...values,[m.sid]:v});}}/>
              {wrong ? <strong role="alert">최대 {formatMinutes(m.limit)} · 분은 0~59</strong> : n===0 ? <small>확인서 명단 제외</small> : null}
            </>}</td>
          </tr>;
        })}</tbody>
      </table>
    </div>
  </div>;
}

export default function ProjectHours({project,readOnly,update,onReport}) {
  const present=sid=>project.actual.filter(s=>!s.absent?.includes(sid)).reduce((n,s)=>n+slotMinutes(s),0);
  const rows=[...project.members].sort((a,b)=>a.sid.localeCompare(b.sid)).map(({sid,name})=>
    ({sid,name,attendance:present(sid),limit:creditLimit(project,sid)}));
  const [values,setValues]=useState(()=>Object.fromEntries(rows.map(m=>[m.sid,asTime(savedCredit(project,m.sid) ?? m.limit)])));
  const change=next=>{
    setValues(next);
    // 고치는 중인 빈 칸은 0시간으로 바꾸지 않는다. -1은 저장 전 검사에서 걸린다.
    update({credits:Object.fromEntries(rows.map(m=>{const n=readTime(next[m.sid]);return [m.sid,Number.isInteger(n)?n:-1];}))});
  };
  if(!rows.length || !project.actual.length)return <div className="vp-card vp-empty"><Clock size={28}/>
    <h3>보고서에 실제 활동을 저장하면 봉사시간을 입력할 수 있습니다.</h3>
    <button type="button" data-kdn-bare className="vp-btn primary" onClick={onReport}>보고서 입력<ArrowRight size={15}/></button></div>;
  const saved=rows.filter(m=>savedCredit(project,m.sid)!==null).length;
  return <section className="vp-card" data-vp-hours>
    <div className="vp-head">
      <h3><Clock size={18}/>학생별 봉사시간</h3>
      {!saved && <span className="vhr-saved">저장한 시간 없음 · 출석한 시간으로 채움</span>}
    </div>
    <HoursEditor {...{rows,values,readOnly}} setValues={change}/>
  </section>;
}
