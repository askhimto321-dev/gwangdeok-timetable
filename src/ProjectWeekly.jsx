import React,{useState} from "react";
import { MAX_SESSIONS, USUAL_TIME } from "./projectSessionRows.js";
import { suggestWeekly } from "./projectRecurrence.js";
import "./projectWeekly.css";

const weekdays=["일","월","화","수","목","금","토"];
// 활동할 수 없는 주말을 고르면 월요일부터 시작한다.
const schoolDay=date=>{const day=new Date(date).getUTCDay();return day%6 ? day : 1;};
const stamp=(date,year)=>date.slice(date.startsWith(year+"-")?5:0).replaceAll("-",".");

function initialOptions(project,data,nextDate,last,lastDate){
  const first=project.year+"-03-02";
  const today=!data.preview && data.today>first && data.today<=lastDate ? data.today : first;
  const startDate=nextDate && nextDate<=lastDate ? nextDate : today;
  return {startDate,weekday:schoolDay(startDate),interval:1,
    count:Math.min(8,MAX_SESSIONS-project.plan.length),start:last?.start||USUAL_TIME.start,end:last?.end||USUAL_TIME.end,
    place:last?.place||"",content:""};
}

export default function ProjectWeekly({project,data,nextDate,last,lastDate,onAdd,onCancel,id}){
  const [options,setOptions]=useState(()=>initialOptions(project,data,nextDate,last,lastDate));
  const [pickedDay,setPickedDay]=useState(false);
  const {rows,skipped,error}=suggestWeekly(project,data,options);
  const groups=new Map();
  for (const {date,reason} of skipped) {
    if(!groups.has(reason))groups.set(reason,[]);
    groups.get(reason).push(stamp(date,project.year));
  }
  function control(key,label){
    return {"aria-label":label,value:options[key],onChange:event=>{
      const value=event.target.value;
      const patch={[key]:value};
      if(key==="weekday")setPickedDay(true);
      if(key==="startDate" && value && !pickedDay)patch.weekday=schoolDay(value);
      setOptions(current=>({...current,...patch}));
    }};
  }
  return <section className="vpf-week" id={id} aria-label="반복 일정 설정">
    <div className="vpf-week-fields">
      <label>시작일<input type="date" {...control("startDate","반복 시작일")} min={project.year+"-03-01"} max={lastDate}/></label>
      <label>주기<select {...control("interval","반복 주기")}>
        <option value="1">매주</option><option value="2">격주</option>
      </select></label>
      <label>요일<select {...control("weekday","반복 요일")}>
        {weekdays.slice(1,6).map((day,i)=><option key={day} value={i+1}>{day}요일</option>)}
      </select></label>
      <label>추가 횟수<input type="number" {...control("count","반복 횟수")} min={1} max={MAX_SESSIONS-project.plan.length}/></label>
      <label>시작<input type="time" {...control("start","반복 시작 시각")}/></label>
      <label>종료<input type="time" {...control("end","반복 종료 시각")}/></label>
    </div>
    <div className="vpf-week-text">
      <label>장소 (선택)<input {...control("place","반복 장소")} maxLength={100} placeholder="예) 학교 도서관"/></label>
      <label>공통 활동 내용 (선택)<input {...control("content","공통 활동 내용")} maxLength={1500} placeholder="회차마다 다르면 비워 두세요."/></label>
    </div>
    <div className="vpf-week-preview" aria-live="polite">
      {!!rows.length && <div>
        <strong>예정 {rows.length}회</strong>
        <span>{rows.map(s=>stamp(s.date,project.year)).join("  ·  ")}</span>
      </div>}
      {!!skipped.length && <div className="vpf-skip">
        <strong>제외 {skipped.length}일</strong>
        <ul>{Array.from(groups,([reason,days])=><li key={reason}><b>{days.join(", ")}</b> {reason}</li>)}</ul>
      </div>}
      {error && <p className="vpf-error">{error}</p>}
    </div>
    <div className="vpf-week-actions">
      <p>{!data.events?.length ? "학사일정 미등록 · 학교 휴업일을 별도로 확인하세요." :
        "공휴일과 등록된 제한 일정은 건너뛰고 다음 활동일을 찾습니다."}
        {!!project.plan.length && <b> 기존 {project.plan.length}회는 유지됩니다.</b>}</p>
      <div className="vp-actions">
        <button type="button" data-kdn-bare className="vp-btn" onClick={onCancel}>취소</button>
        <button type="button" data-kdn-bare className="vp-btn primary" disabled={!!error || !rows.length}
          onClick={()=>onAdd(rows)}>일정 적용</button>
      </div>
    </div>
  </section>;
}
