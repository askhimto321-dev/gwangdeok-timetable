import React, { useId, useRef, useState } from "react";
import { AlertTriangle, CalendarDays, ChevronDown, ClipboardCopy, Plus, Trash2, Users } from "lucide-react";
import { slotMinutes, validateSlots } from "./projectRules.js";
import "./projectForms.css";

const duration = m => m < 60 ? m+"분" : Math.floor(m/60)+"시간"+(m%60 ? " "+m%60+"분" : "");
const validDate = d => /^\d{4}-\d{2}-\d{2}$/.test(d) && Number.isFinite(Date.parse(d)) && new Date(d).toISOString().slice(0,10) === d;
const dayName = d => validDate(d) ? "일월화수목금토"[new Date(d).getUTCDay()] : "";
const short = d => d.replace(/-/g,".");
const newSlot = () => ({date:"",start:"",end:"",place:"",content:"",absent:[]});
const hasValue = s => !!(s.date || s.start || s.end || s.place || s.content || s.absent?.length);
const differences = (slot, plan) => {
  if (!slot.date) return "";
  const before = plan.find(p => p.date === slot.date);
  if (!before) return "계획에 없던 날짜";
  const changes = [];
  if (slot.start !== before.start || slot.end !== before.end) changes.push("계획 시간 "+before.start+"~"+before.end);
  if (slot.place !== before.place) changes.push("계획 장소 "+before.place);
  if (slot.content !== before.content) changes.push("활동 내용 변경");
  return changes.join(" · ");
};

const fields = {
  plan:[
    ["purpose","활동 목적","어떤 문제를 해결할 계획인가요?"],
    ["method","운영 방법","역할과 진행 과정을 적어 주세요."],
    ["expected","기대 효과","활동으로 기대하는 변화를 적어 주세요."],
  ],
  actual:[
    ["result","활동 결과","실제로 수행한 활동과 성과를 적어 주세요."],
    ["reflection","느낀 점","참여 학생들의 경험과 배운 점을 적어 주세요."],
  ],
};

function Description({project,field,readOnly,update}) {
  return <section className="vp-card">
    <div className="vp-head"><h3>{field==="plan" ? "계획서 개요" : "운영 보고서"}</h3></div>
    <div className="vpf-description">
      {fields[field].map(([key,label,hint])=><label key={key} className="vp-field">
        <span>{label}</span>
        <textarea rows={3} maxLength={3000} required readOnly={readOnly} value={project[key] || ""}
          placeholder={readOnly ? "미작성" : hint} onChange={e=>update({[key]:e.target.value})}/>
      </label>)}
    </div>
  </section>;
}

function Participation({project,accepted,readOnly,update}) {
  const {members=[],observations={}} = project;
  const service = project.type==="service";
  return <section className="vp-card">
    <div className="vp-head">
      <h3>학생별 참여 내역</h3>
      <span className="vp-note">{service ? "봉사시간은 심의 승인 후 반영됩니다." : "학주프는 봉사시간에 포함되지 않습니다."}</span>
    </div>
    <div className="vp-tablewrap">
      <table aria-label="학생별 참여 내역" className="vpf-people">
        <thead><tr><th scope="col">학번</th><th scope="col">이름</th><th scope="col">참여</th>
          <th scope="col">활동 시간</th><th scope="col">개별 관찰 기록{!readOnly && " (선택)"}</th></tr></thead>
        <tbody>{members.map(({sid,name})=>{
          const present = accepted.filter(s=>!s.absent?.includes(sid));
          return <tr key={sid}>
            <td>{sid}</td><th scope="row">{name}</th><td>{present.length}회</td>
            <td>{duration(present.reduce((m,s)=>m+slotMinutes(s),0))}</td>
            <td>{readOnly ? <div className="vpf-text">{observations[sid] || "—"}</div> :
              <textarea aria-label={sid+" "+name+" 개별 관찰 기록"} maxLength={1500} rows={1}
                value={observations[sid] || ""} onChange={e=>update({observations:{...observations,[sid]:e.target.value}})}/>}</td>
          </tr>;
        })}</tbody>
      </table>
    </div>
  </section>;
}

export default function ProjectForms({data,project,field,onChange,readOnly=false}) {
  const [attendance,setAttendance] = useState(null);
  const list = useRef(null);
  const uid = useId();
  const report = field==="actual";
  const {members=[],plan=[],year} = project;
  const slots = project[field] || [];
  const update = patch => { if (!readOnly) onChange({...project,...patch}); };
  const replace = rows => { setAttendance(null); update({[field]:rows}); };
  const edit = (i,patch) => update({[field]:slots.map((s,j)=>i===j ? {...s,...patch} : s)});
  const end = new Date(Date.UTC(year+1,2,0)).toISOString().slice(0,10);
  const lastDate = report && data.today && data.today<end ? data.today : end;
  const issues = validateSlots(project,field,data);
  const rowErrors = slots.map((s,i)=>{
    const errors = issues.filter(v=>v.index===i).map(v=>v.message);
    if (report && s.date>lastDate && s.date<=end) errors.push("아직 진행하지 않은 활동은 보고할 수 없습니다.");
    return errors;
  });
  const rejected = rowErrors.filter(r=>r.length).length;
  const accepted = slots.filter((s,i)=>!rowErrors[i].length);
  const dates = accepted.map(s=>s.date).sort();
  const total = accepted.reduce((m,s)=>m+slotMinutes(s),0);
  const last = slots.at(-1);
  const nextDate = validDate(last?.date) ? new Date(Date.parse(last.date)+7*86400000).toISOString().slice(0,10) : "";
  const missing = report && slots.some(s=>s.date) ? plan.filter(p=>p.date && !slots.some(s=>s.date===p.date)) : [];
  const copyPlan = () => {
    if (slots.some(hasValue) && !window.confirm("현재 입력한 실제 일정과 불참 기록을 지우고 계획서 일정으로 바꿀까요?")) return;
    replace(plan.map(s=>({...s,absent:[]})));
  };
  const add = repeat => {
    if (slots.length>=60) return;
    replace([...slots,repeat ? {...newSlot(),date:nextDate,start:last.start,end:last.end,place:last.place} : newSlot()]);
    requestAnimationFrame(()=>list.current?.querySelectorAll("input[type=date]")[slots.length]?.focus());
  };
  const remove = i => {
    if (hasValue(slots[i]) && !window.confirm((i+1)+"회차를 삭제할까요?")) return;
    replace(slots.filter((_,j)=>j!==i));
  };

  return <div className="vp-stack vpf" data-report={report} data-readonly={readOnly}>
    {!report && <Description {...{project,field,readOnly,update}}/>}
    <section className="vp-card">
      <div className="vp-head">
        <div className="vpf-caption">
          <h3>{report ? "실제 활동 내역" : "회차별 활동 계획"}</h3>
          <span className="vp-badge" aria-live="polite">{accepted.length}회 · {duration(total)}</span>
          {dates.length>0 && <span className="vp-note">{short(dates[0])}{dates.length>1 && " ~ "+short(dates.at(-1))}</span>}
        </div>
        {report && !readOnly && plan.length>0 && <button className="vp-btn" type="button" onClick={copyPlan}>
          <ClipboardCopy size={16} aria-hidden="true"/>계획서 일정 불러오기</button>}
      </div>
      {!readOnly && <p className="vp-note vpf-hint">{project.type==="research"?"학주프는 점심시간을 피해 회차마다 1시간 단위로 입력하세요. ":""}회의·보충·공동교육과정·복무·다른 평가 활동은 등록된 제한 시간만 자동으로 대조합니다.</p>}
      {rejected>0 && <p className="vp-warn vpf-hint" role="status">날짜·시간·참여 인원을 확인할 {rejected}개 회차는 합계에서 제외했습니다.</p>}
      {!slots.length ? <p className="vpf-empty">{readOnly ? "등록한 일정이 없습니다." :
        report && plan.length ? "계획서에서 일정을 불러오거나 실제 회차를 추가하세요." : "첫 회차를 추가해 활동 날짜와 시간을 입력하세요."}</p> :
      <div ref={list} className="vpf-grid">
        <div className="vpf-row vpf-labels" aria-hidden="true">
          <span>회차</span><span>날짜</span><span>시작</span><span>종료</span><span>시간</span><span>장소</span>
          <span>활동 내용</span>{report && <span>참여 인원</span>}{!readOnly && <span>삭제</span>}
        </div>
        {slots.map((s,i)=>{
          const n = (i+1)+"회차";
          const messages = rowErrors[i];
          const change = report ? differences(s,plan) : "";
          const absent = s.absent || [];
          const expanded = attendance===i;
          const names = members.filter(m=>absent.includes(m.sid)).map(m=>m.name);
          const errId = uid+"-errors-"+i, panel = uid+"-absent-"+i;
          const props = (key,label) => ({
            "aria-label":n+" "+label, value:s[key] || "", required:true, readOnly,
            "aria-describedby":messages.length ? errId : undefined,
            onChange:e=>edit(i,{[key]:e.target.value}),
          });
          return <div key={i} role="group" aria-label={n} className={"vpf-session"+(messages.length ? " vpf-invalid" : "")}>
            <div className="vpf-row">
              <b className="vpf-number">{i+1}회</b>
              <label className="vpf-date"><span>날짜</span>
                <input type="date" {...props("date","날짜")} min={year+"-03-01"} max={lastDate}/>
                {dayName(s.date) && <b>{dayName(s.date)}</b>}</label>
              <label><span>시작</span><input type="time" {...props("start","시작")} /></label>
              <label><span>종료</span><input type="time" {...props("end","종료")} /></label>
              <b className="vpf-duration">{slotMinutes(s) ? duration(slotMinutes(s)) : "—"}</b>
              <label className="vpf-place"><span>장소</span><input {...props("place","장소")} maxLength={100}/></label>
              <label className="vpf-content"><span>활동 내용</span>
                <textarea rows={1} {...props("content","활동 내용")} maxLength={1500}/></label>
              {report && <div className="vpf-attendance">
                <button type="button" className="vp-btn small" aria-controls={panel} aria-expanded={expanded}
                  aria-label={n+" 참여 인원 "+(members.length-absent.length)+"명, 불참자 "+(readOnly ? "보기" : "선택")}
                  onClick={()=>setAttendance(expanded ? null : i)}>
                  <Users size={14} aria-hidden="true"/>{members.length-absent.length}/{members.length}
                  <ChevronDown size={14} aria-hidden="true"/></button>
              </div>}
              {!readOnly && <div className="vpf-remove"><button type="button" className="vp-btn small plain" aria-label={n+" 삭제"}
                onClick={()=>remove(i)}><Trash2 size={16} aria-hidden="true"/></button></div>}
            </div>
            {report && expanded && <div id={panel} className="vpf-absent">
              <strong>{readOnly ? "불참 학생" : "불참한 학생만 선택하세요."}</strong>
              {readOnly ? <span>{names.join(", ") || "없음"}</span> :
                members.map(m=><label key={m.sid}>
                  <input type="checkbox" checked={absent.includes(m.sid)}
                    onChange={e=>edit(i,{absent:e.target.checked ? [...absent,m.sid] : absent.filter(sid=>sid!==m.sid)})}/>
                  {m.sid} {m.name}</label>)}
            </div>}
            {(change || names.length>0) && <div className="vpf-change">
              {change && <span>{change}</span>}{names.length>0 && <span>불참 {names.join(", ")}</span>}
            </div>}
            {!!messages.length && <div className="vpf-error" id={errId}><AlertTriangle size={15} aria-hidden="true"/>
              <span>{messages.join(" ")}</span></div>}
          </div>;
        })}
      </div>}
      {missing.length>0 && <p className="vp-note vpf-missing">계획에만 있는 날짜 · {missing.map(p=>short(p.date)).join(", ")}</p>}
      {!readOnly && <div className="vp-actions vpf-add">
        {nextDate && nextDate<=lastDate && slots.length<60 && <button type="button" className="vp-btn" onClick={()=>add(true)}
          title="마지막 회차의 시간과 장소를 복사합니다."><CalendarDays size={16} aria-hidden="true"/>한 주 뒤 추가</button>}
        <button type="button" className="vp-btn" disabled={slots.length>=60} onClick={()=>add(false)}>
          <Plus size={16} aria-hidden="true"/>{slots.length>=60 ? "최대 60회" : "회차 추가"}</button>
      </div>}
    </section>
    {report && <>
      <Description {...{project,field,readOnly,update}}/>
      <Participation {...{project,accepted,readOnly,update}}/>
    </>}
  </div>;
}
