import React, { useId, useRef, useState } from "react";
import { AlertTriangle, ChevronDown, Copy, Plus, Trash2 } from "lucide-react";
import { slotMinutes, validateSlots } from "./projectRules.js";
import { copySessionRow, MAX_SESSIONS } from "./projectSessionRows.js";
import { PlanOverview, ReportOverview } from "./ProjectWriting.jsx";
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

export default function ProjectForms({data,project,field,onChange,readOnly=false}) {
  const [attendance,setAttendance] = useState(null);
  const [copied,setCopied] = useState(null);
  const list = useRef(null);
  const uid = useId();
  const report = field==="actual";
  const {members=[],plan=[],year} = project;
  const research = project.type==="research";
  const example = research ? "환기 전후 이산화탄소 농도 비교" : "책 빌리는 순서를 그림으로 정리";
  const copyHint = "시간·장소·활동 내용을 복사합니다. 날짜"+(report ? "와 불참 학생은" : "는")+" 다시 선택하세요.";
  const slots = project[field] || [];
  const [rowKeys,setRowKeys] = useState(()=>slots.map((_,i)=>i));
  const nextKey = useRef(slots.length);
  const update = patch => { if (!readOnly) onChange({...project,...patch}); };
  const replace = (rows,copyIndex=null) => {
    // 중간에 행을 삽입하거나 지울 때 브라우저의 날짜·시간 부분 입력이 다른 회차에 남지 않게 한다.
    const keys = new Map(slots.map((row,i)=>[row,rowKeys[i]]));
    setRowKeys(rows.map(row=>keys.get(row) ?? nextKey.current++));
    setAttendance(null);
    setCopied(copyIndex);
    update({[field]:rows});
  };
  const edit = (i,patch) => update({[field]:slots.map((s,j)=>i===j ? {...s,...patch} : s)});
  const end = new Date(Date.UTC(year+1,2,0)).toISOString().slice(0,10);
  const lastDate = report && data.today && data.today<end ? data.today : end;
  const issues = validateSlots(project,field,data);
  const rowErrors = slots.map((s,i)=>{
    const errors = issues.filter(v=>v.index===i);
    if (report && s.date>lastDate && s.date<=end) errors.push({code:"future",message:"아직 진행하지 않은 활동은 보고할 수 없습니다."});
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
  const limit = slots.length>=MAX_SESSIONS;
  const focusDate = i => requestAnimationFrame(()=>{
    const row = list.current?.querySelectorAll(".vpf-session")[i];
    row?.scrollIntoView({block:"nearest"});
    const input = row?.querySelector("input[type=date]");
    input?.focus({preventScroll:true});
    input?.scrollIntoView({block:"nearest"});
  });
  const copy = i => {
    if (readOnly || limit) return;
    replace(copySessionRow(slots,i),i+1);
    focusDate(i+1);
  };
  const add = repeat => {
    if (readOnly || limit) return;
    replace([...slots,repeat ? {...newSlot(),date:nextDate,start:last.start,end:last.end,place:last.place} : newSlot()]);
    focusDate(slots.length);
  };
  const remove = i => {
    if (hasValue(slots[i]) && !window.confirm((i+1)+"회차를 삭제할까요?")) return;
    replace(slots.filter((_,j)=>j!==i));
  };

  return <div className="vp-stack vpf" data-report={report} data-readonly={readOnly}>
    {!report && <PlanOverview {...{project,readOnly,update}}/>}
    <section className="vp-card" data-vp-sessions>
      <div className="vp-head">
        <div className="vpf-caption">
          <h3>{report ? "실제 활동 내역" : "회차별 활동 계획"}</h3>
          <strong aria-live="polite">{accepted.length}회 · {duration(total)}</strong>
          {rejected>0 && <span className="vpf-excluded">합계 제외 {rejected}회</span>}
          {dates.length>0 && <span className="vpf-range">{short(dates[0])}{dates.length>1 && " – "+short(dates.at(-1))}</span>}
        </div>
        {!readOnly && <div className="vp-actions vpf-add">
          {report && plan.length>0 && <button data-kdn-bare className="vp-btn" type="button" onClick={copyPlan}>
            계획서 일정 불러오기</button>}
          {nextDate && nextDate<=lastDate && !limit && <button data-kdn-bare type="button" className="vp-btn" onClick={()=>add(true)}
            title="마지막 회차의 시간과 장소를 복사합니다.">한 주 뒤 추가</button>}
          <button data-kdn-bare type="button" className="vp-btn vpf-new" disabled={limit} onClick={()=>add(false)}>
            <Plus size={15} aria-hidden="true"/>{limit ? "최대 "+MAX_SESSIONS+"회" : "회차 추가"}</button>
        </div>}
      </div>
      {!slots.length ? <p className="vpf-empty">{readOnly ? "등록한 일정이 없습니다." :
        report && plan.length ? "계획서에서 일정을 불러오거나 실제 회차를 추가하세요." : "첫 회차를 추가해 활동 날짜와 시간을 입력하세요."}</p> :
      <div ref={list} className="vpf-grid">
        <div className="vpf-labels" aria-hidden="true">
          <span>회차</span><span>날짜</span><span>시작</span><span>종료</span><span>시간</span>
          <span>장소</span><span>활동 내용</span>{report && <span>참여</span>}{!readOnly && <span>편집</span>}
        </div>
        {slots.map((s,i)=>{
          const n = (i+1)+"회차";
          const copiedRow = copied===i && !s.date;
          const pending = issue => (issue.code==="date" && !s.date) || (issue.code==="time" && !(s.start && s.end));
          const messages = rowErrors[i].filter(issue=>!pending(issue));
          const needs = rowErrors[i].filter(pending);
          const change = report ? differences(s,plan) : "";
          const absent = s.absent || [];
          const expanded = attendance===i;
          const names = members.filter(m=>absent.includes(m.sid)).map(m=>m.name);
          const errId = uid+"-errors-"+i, panel = uid+"-absent-"+i;
          const props = (key,label) => ({
            "aria-label":n+" "+label, value:s[key] || "", required:true, readOnly,
            "aria-describedby":rowErrors[i].length ? errId : undefined,
            onChange:e=>{
              if (key==="date" && copiedRow && e.target.value) setCopied(null);
              edit(i,{[key]:e.target.value});
            },
          });
          return <div key={rowKeys[i]} data-vp-row={i+1} role="group" aria-label={n}
            className={"vpf-session"+(messages.length ? " vpf-invalid" : "")}>
            <div className="vpf-row">
              <b className="vpf-number">{i+1}<span className="vpf-mobile">회차</span></b>
              <label className="vpf-date">
                <span className="vpf-mobile">날짜</span>
                <input type="date" {...props("date","날짜")} min={year+"-03-01"} max={lastDate}/>
                {dayName(s.date) && <span className="vpf-day">{dayName(s.date)}</span>}
              </label>
              <label className="vpf-start"><span className="vpf-mobile">시작</span>
                <input type="time" {...props("start","시작")} /></label>
              <label className="vpf-end"><span className="vpf-mobile">종료</span>
                <input type="time" {...props("end","종료")} /></label>
              <span className="vpf-duration">{slotMinutes(s)>0 ? duration(slotMinutes(s)) : "—"}</span>
              <label className="vpf-place"><span className="vpf-mobile">장소</span>
                <input {...props("place","장소")} maxLength={100} placeholder={readOnly ? "미작성" : research ? "예) 교실" : "예) 도서관"}/></label>
              <label className="vpf-content"><span className="vpf-mobile">활동 내용</span>
                <textarea rows={1} {...props("content","활동 내용")} maxLength={1500} placeholder={readOnly ? "미작성" : "예) "+example}/></label>
              {report && <button data-kdn-bare type="button" className="vp-btn small vpf-attendance" aria-controls={expanded ? panel : undefined} aria-expanded={expanded}
                aria-label={n+" 참여 인원 "+(members.length-absent.length)+"명, 불참자 "+(readOnly ? "보기" : "선택")}
                onClick={()=>setAttendance(expanded ? null : i)}>
                <span className="vpf-mobile">참여</span>{members.length-absent.length}/{members.length}
                <ChevronDown size={14} aria-hidden="true"/></button>}
              {!readOnly && <div className="vpf-controls">
                <button data-kdn-bare type="button" className="vp-btn small vpf-copy" aria-label={n+" 행 복사"}
                  onClick={()=>copy(i)} title={limit ? "최대 "+MAX_SESSIONS+"회까지 추가할 수 있습니다." : copyHint} disabled={limit}>
                  <Copy size={14} aria-hidden="true"/>행 복사</button>
                <button data-kdn-bare type="button" className="vp-btn small plain vpf-remove" aria-label={n+" 삭제"}
                  title={n+" 삭제"} onClick={()=>remove(i)}><Trash2 size={15} aria-hidden="true"/></button>
              </div>}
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
            {rowErrors[i].length>0 && <div className="vpf-status" id={errId}>
              {messages.map(issue=><p key={issue.code} className="vpf-error">
                <AlertTriangle size={16} aria-hidden="true"/>{issue.message}</p>)}
              {needs.length>0 && <p role="status" className={copiedRow ? "vpf-copied" : "vp-note"}>
                {copiedRow && <><b>{i}회차에서 시간·장소·활동 내용을 복사했습니다. </b>{report && "불참 학생은 다시 선택하세요. "}</>}
                {needs.length===2 ? "날짜와 시작·종료 시각을" : needs[0].code==="date" ? "날짜를" : "시작·종료 시각을"} 입력하세요.
              </p>}
            </div>}
          </div>;
        })}
      </div>}
      {missing.length>0 && <p className="vp-note vpf-missing">계획에만 있는 날짜 · {missing.map(p=>short(p.date)).join(", ")}</p>}
      {!readOnly && <div className="vpf-foot">
        {research && <span>학주프는 점심시간을 피해 1시간 단위로 입력하세요.</span>}
        <details>
          <summary>일정 점검 기준</summary>
          <p>휴일·수업 시간과 중복 일정을 확인합니다. 회의·보충·공동교육과정·복무·다른 평가 활동은 등록된 제한 시간만 대조합니다.</p>
        </details>
      </div>}
    </section>
    {report && <ReportOverview {...{project,accepted,readOnly,update,duration}}/>}
  </div>;
}
