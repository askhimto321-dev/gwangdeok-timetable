import React, { useId, useRef, useState } from "react";
import { AlertTriangle, CalendarDays, CalendarCheck, ClipboardCopy, Clock, FileInput, ChevronDown, CalendarPlus, MapPin, NotebookPen, Settings2, Copy, Plus, Repeat, Trash2 } from "lucide-react";
import { isProjectDate, slotMinutes, validateSlots } from "./projectRules.js";
import { activeSessionRows, appendSessions, copySessionRow, emptySession, hasSessionData, initialSessionRows, MAX_SESSIONS, previousSession, withUsualTime } from "./projectSessionRows.js";
import { serviceAreas } from "./serviceSources.js";
import { PlanOverview, ReportOverview } from "./ProjectWriting.jsx";
import ProjectWeekly from "./ProjectWeekly.jsx";
import { isNewUi } from "./uiMode.js";
import "./projectForms.css";
import { AddSessions, PlanCalendar, ScheduleMode, SessionPicker } from "./ProjectPlanFlow.jsx";
import ProjectPlanProof from "./ProjectPlanProof.jsx";
import ProjectHours from "./ProjectHours.jsx";
import ProjectRecords from "./ProjectRecords.jsx";
import { AttendanceSheet, ReportSessions, StudentThoughts } from "./ProjectResearch.jsx";
import "./projectResearch.css";

const duration = m => m < 60 ? m+"분" : Math.floor(m/60)+"시간"+(m%60 ? " "+m%60+"분" : "");
const validDate = d => /^\d{4}-\d{2}-\d{2}$/.test(d) && Number.isFinite(Date.parse(d)) && new Date(d).toISOString().slice(0,10) === d;
const dayName = d => validDate(d) ? "일월화수목금토"[new Date(d).getUTCDay()] : "";
const short = d => d.replace(/-/g,".");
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

// 보고서 인적 사항은 새 학년도 명단만 쓴다. 활동 기간과 시간은 검사를 통과한 실제 회차로 계산한다.
function ServiceReportHeader({project,dates,total}) {
  const days = [...new Set(dates)];
  const members = project.members || [];
  return <section className="vpf-report" aria-label="보고서 기본 정보">
    <dl className="vpf-facts">
      <div><dt>프로젝트명</dt><dd>{project.title}</dd></div>
      <div><dt>인적 사항 <b>{members.length}명</b></dt>
        <dd>{members.map(m=><span key={m.sid}><b>{m.sid}</b> {m.name}</span>)}</dd>
      </div>
      <div><dt>활동 기간</dt><dd aria-live="polite">{days.length ?
        <><span>{short(days[0])}{days.length>1 && " ~ "+short(days.at(-1))}</span>
          <strong>{days.length}일간 · 총 {duration(total)}</strong></> : "실제 활동 일정을 입력하면 자동 계산됩니다."}</dd>
      </div>
    </dl>
  </section>;
}

// 봉사시간과 생기부 문구는 회차 입력과 따로 저장하므로 화면도 나눈다.
export default function ProjectForms({onReport,...props}) {
  const {project,onChange,readOnly,stage}=props;
  const update=patch=>{if(!readOnly)onChange({...project,...patch});};
  if (stage==="hours") return <div className="vp-stack vpf"><ProjectHours {...{project,readOnly,update,onReport}}/></div>;
  if (stage==="records") return <div className="vp-stack vpf"><ProjectRecords {...{project,readOnly,update}}/></div>;
  return <SessionForms {...props}/>;
}

function SessionForms({data,project,field,onChange,readOnly=false,photoState,showSettings,autoFilled=false,stage}) {
  const [attendance,setAttendance] = useState(null);
  const [copied,setCopied] = useState(null);
  const list = useRef(null);
  const uid = useId();
  const report = field==="actual";
  const {members=[],plan=[],year} = project;
  const research = project.type==="research";
  const serviceReport = report && project.type==="service";
  const guided = field==="plan" && project.type==="service" && isNewUi();
  const [table,setTable] = useState(false);
  const calendar = guided && !table;
  const [selected,setSelected] = useState(0);
  const [month,setMonth] = useState(()=>{
    const first=plan[0]?.date;
    if (isProjectDate(first,year)) return first.slice(0,7);
    return isProjectDate(data.today,year) ? data.today.slice(0,7) : year+"-03";
  });
  const select = (i,date) => {
    setSelected(i);
    if (isProjectDate(date,year)) setMonth(date.slice(0,7));
  };
  const areaKey = report ? "reportArea" : "planArea";
  const copyHint = "시간·장소·활동 내용을 복사합니다. 날짜"+(report ? "와 불참 학생은" : "는")+" 다시 선택하세요.";
  const slots = project[field] || [];
  const [showRules,setShowRules]=useState(false);
  const [weekly,setWeekly]=useState(false);
  // 회차 입력 순서와 행의 위치를 분리한다. 중간 줄을 먼저 입력해도 커서가 이동하지 않는다.
  const [layout,setLayout]=useState(()=>initialSessionRows(project,field,readOnly).map((_,i)=>({
    key:i, at:i<slots.length?i:-1,
  })));
  const nextKey = useRef(layout.length);
  const rows = layout.map(({at})=>slots[at] || emptySession());
  const current = Math.min(selected,rows.length-1);
  const lastUsedIndex = layout.findLastIndex(row=>row.at>=0);
  const update = patch => { if (!readOnly) onChange({...project,...patch}); };
  const sync = (next,keys,patch) => {
    const active=activeSessionRows(next,field);
    let order=0;
    setLayout(next.map((row,i)=>({key:keys[i],at:(report || hasSessionData(row))?order++:-1})));
    if(patch || active.length!==slots.length || active.some((row,i)=>row!==slots[i])) update({[field]:active,...patch});
  };
  const replace = (next,copyIndex=null,patch) => {
    // 날짜·시간을 일부만 입력했을 때도 브라우저가 다른 줄의 값을 재사용하지 않도록 한다.
    const keys = new Map(rows.map((row,i)=>[row,layout[i].key]));
    sync(next,next.map(row=>keys.get(row) ?? nextKey.current++),patch);
    setAttendance(null);
    setCopied(copyIndex);
  };
  // 날짜를 고르면 앞 회차의 시간과 장소를 이어서 넣는다. 이미 적은 칸은 바꾸지 않는다.
  const edit = (i,patch) => sync(rows.map((s,j)=>i===j ?
    patch.date && !s.date ? withUsualTime(rows,i,{...s,...patch}) : {...s,...patch} : s),layout.map(r=>r.key));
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
    if (slots.some(hasSessionData) && !window.confirm("현재 입력한 실제 일정과 불참 기록을 지우고 계획서 일정으로 바꿀까요?")) return;
    const area=serviceReport && !project.reportArea && project.planArea ? {reportArea:project.planArea} : undefined;
    replace(plan.map(s=>({...s,absent:[]})),null,area);
  };
  const limit = slots.length>=MAX_SESSIONS;
  const focusDate = (i,date) => {
    if (guided) select(i,date);
    requestAnimationFrame(()=>{
      const row = list.current?.querySelectorAll(".vpf-session")[i];
      row?.scrollIntoView({block:"nearest"});
      const input = row?.querySelector("input[type=date]");
      input?.focus({preventScroll:true});
      input?.scrollIntoView({block:"nearest"});
    });
  };
  const chooseDate = date => {
    if (readOnly) return;
    if (!rows[current].date) {
      edit(current,{date});
      setCopied(null);
    } else if (!limit) {
      const item=withUsualTime(rows,rows.length,{...emptySession(),date});
      const next=appendSessions(rows,[item]);
      replace(next);
      select(next.indexOf(item),date);
    }
  };
  const copy = i => {
    if (readOnly || limit) return;
    const base = rows.slice();
    // 먼저 비워 둔 줄 한 개를 사용하고, 나머지 작성한 줄은 순서대로 밀어낸다.
    let at = i;
    if (!report) {
      let blank = base.findIndex((r,j)=>j>i && !hasSessionData(r));
      if(blank<0 && base.length>=MAX_SESSIONS) blank = base.findIndex(r=>!hasSessionData(r));
      if(blank>=0) {
        base.splice(blank,1);
        if(blank<i) at--;
      }
    }
    replace(copySessionRow(base,at),at+1);
    focusDate(at+1);
  };
  const add = repeat => {
    if (readOnly || limit) return;
    if (!repeat) {
      if (calendar && lastUsedIndex+1<rows.length) {
        focusDate(lastUsedIndex+1);
        return;
      }
      const blank=report ? -1 : rows.findIndex(row=>!hasSessionData(row));
      if(rows.length<MAX_SESSIONS) replace([...rows,emptySession()]);
      focusDate(rows.length<MAX_SESSIONS?rows.length:blank);
      return;
    }
    const item={...emptySession(),date:nextDate,start:last.start,end:last.end,place:last.place};
    const next=report?[...rows,item]:appendSessions(rows,[item]);
    replace(next);
    focusDate(next.indexOf(item),item.date);
  };
  const addWeekly = items => {
    if(readOnly || report || !items.length || slots.length+items.length>MAX_SESSIONS) return;
    const next=appendSessions(rows,items);
    replace(next);
    setWeekly(false);
    focusDate(next.indexOf(items[0]),items[0].date);
  };
  const remove = i => {
    if (hasSessionData(rows[i]) && !window.confirm((layout[i].at+1)+"회차를 삭제할까요?")) return;
    const next=rows.filter((_,j)=>j!==i);
    if (guided) {
      if (next.length<8) next.push(emptySession());
      const index=next.findIndex((s,j)=>j>=i && hasSessionData(s));
      const target=index>=0 ? index : Math.max(0,next.findLastIndex(hasSessionData));
      select(target,next[target].date);
    }
    replace(next);
  };

  const rulesButton = !readOnly && <button type="button" data-kdn-bare className={"vp-btn vpf-rules"+(!data.events?.length?" limited":"")}
    aria-expanded={showRules} aria-controls={uid+"-checks"} onClick={()=>setShowRules(!showRules)}>
    <CalendarCheck size={16}/>{data.events?.length?"점검 기준":"학사일정 미등록"}<ChevronDown size={14}/></button>;

  return <div className="vp-stack vpf" data-plan-flow={guided || undefined} data-report={report} data-readonly={readOnly} data-service-report={serviceReport} data-part={report && research ? stage : undefined}>

    {!report && <PlanOverview {...{project,readOnly,update,guided}} hidden={guided && stage!=="overview"}/>}
    {serviceReport && <ServiceReportHeader {...{project,dates,total}}/>}
    <section className="vp-card" data-vp-sessions hidden={guided && stage!=="schedule" || report && research && stage!=="attendance"}>
      <div className="vp-head">
        <div className="vpf-caption">
          <h3><CalendarDays size={18}/>{serviceReport ? "활동 내용" : report ? "활동 날짜와 시간" : "회차별 활동 계획"}</h3>
          <strong aria-live="polite">{serviceReport ? slots.length+"회" : accepted.length+"회 · "+duration(total)}</strong>
          {!research && <label className="vpf-area">봉사 영역
            {readOnly ? <strong>{project[areaKey] || "미선택"}</strong> :
              <select value={project[areaKey] || ""} aria-label={report?"보고서 봉사 영역":"계획서 봉사 영역"}
                onChange={e=>update({[areaKey]:e.target.value})}>
                <option value="">영역 선택</option>
                {serviceAreas.map(area=><option key={area}>{area}</option>)}
              </select>}
          </label>}
          {rejected>0 && <span className="vpf-excluded">합계 제외 {rejected}회</span>}
          {!serviceReport && !guided && dates.length>0 && <span className="vpf-range">{short(dates[0])}{dates.length>1 && " – "+short(dates.at(-1))}</span>}
        </div>
        {guided && <ScheduleMode table={table} onChange={setTable} readOnly={readOnly}/>}
        {!readOnly && <div className="vp-actions vpf-add">
          {!calendar && rulesButton}
          {report && plan.length>0 && !autoFilled && <button data-kdn-bare className="vp-btn vpf-from-plan" type="button" onClick={copyPlan}>
            <FileInput size={16}/>계획서 일정 불러오기</button>}
          <AddSessions disabled={limit} limit={MAX_SESSIONS} items={[
            {icon:Plus,label:"한 회차",hint:"날짜 직접 고르기",run:()=>add(false)},
            nextDate && nextDate<=lastDate && {icon:CalendarPlus,label:"한 주 뒤",hint:short(nextDate).slice(5)+" 같은 시간·장소",run:()=>add(true)},
            !report && {icon:Repeat,label:"반복 일정",hint:"매주·격주로 여러 회차",run:()=>setWeekly(true)},
          ]}/>
        </div>}
      </div>
      {!readOnly && <div className="vpf-rules-body" id={uid+"-checks"} hidden={!showRules}>
        <dl>
          <dt>자동 대조</dt><dd>공휴일 · 수업 시간 · 중복 날짜와 시간</dd>
          <dt>학교 일정</dt><dd>{data.events?.length?"등록한 휴교일과 휴업일":"미등록 · 휴교일과 휴업일을 따로 확인하세요."}</dd>
          <dt>등록한 제한 시간</dt><dd>교직원회의 · 보충 · 공동교육과정 · 복무 · 다른 평가 활동</dd>
          {research && <><dt>학주프</dt><dd>점심시간 제외 · 1시간 단위</dd></>}
        </dl>
        {showSettings && <button type="button" className="vp-btn small" data-kdn-bare onClick={showSettings}><Settings2 size={16}/>일정 설정</button>}
      </div>}
      {weekly && !report && !readOnly && <ProjectWeekly id={uid+"-weekly"}
        {...{data,project,nextDate,last,lastDate}} onAdd={addWeekly} onCancel={()=>setWeekly(false)}/>}
      {research && !readOnly && !showRules && <p className="vpf-hint">학주프 · 점심시간 제외 · 1시간 단위</p>}
      {!rows.length ? <p className="vpf-empty">{readOnly ? "등록한 일정이 없습니다." :
        report && plan.length ? "계획서 "+plan.length+"회 불러오기 가능" : "등록한 회차가 없습니다."}</p> :
      <div ref={list} className="vpf-grid" data-calendar={calendar || undefined}>
        {calendar ? <>
          <PlanCalendar {...{project,data,month,rows,layout,current,readOnly,limit,rowErrors}} tools={rulesButton}
            onMonth={setMonth} onDate={chooseDate} onSelect={i=>select(i,rows[i].date)}/>
          <SessionPicker {...{rows,layout,current}} time={slotMinutes(rows[current])>0 && duration(slotMinutes(rows[current]))} onSelect={i=>select(i,rows[i].date)}/>
        </> : <div className="vpf-labels" aria-hidden="true">
          <span>회차</span><span>날짜</span><span>시작</span><span>종료</span><span>시간</span>
          <span>장소</span><span>활동 내용</span>{report && <span>참여</span>}{!readOnly && <span>편집</span>}
        </div>}
        {rows.map((s,i)=>{
          const {key,at}=layout[i];
          const errors=rowErrors[at] || [];
          const empty=at<0;
          const number = empty ? (i<lastUsedIndex ? null : i+1) : at+1;
          const n = calendar && !empty ? (at+1)+"회차" : (i+1)+"회차";
          const canCopy=!!(s.start || s.end || s.place || s.content);
          const copiedRow = copied===i && !s.date;
          const pending = issue => (issue.code==="date" && !s.date) || (issue.code==="time" && !(s.start && s.end));
          const messages = errors.filter(issue=>!pending(issue));
          const needs = errors.filter(pending);
          const change = report ? differences(s,plan) : "";
          const earlier = calendar && !readOnly ? previousSession(rows,i,"content")?.content : "";
          const absent = s.absent || [];
          const expanded = attendance===i;
          const names = members.filter(m=>absent.includes(m.sid)).map(m=>m.name);
          const errId = uid+"-errors-"+i, panel = uid+"-absent-"+i;
          const props = (key,label) => ({
            "aria-label":n+" "+label, value:s[key] || "", required:!empty, readOnly,
            "aria-describedby":errors.length ? errId : undefined,
            onChange:e=>{
              if (key==="date" && copiedRow && e.target.value) setCopied(null);
              if (guided) select(i,key==="date" ? e.target.value : s.date);
              edit(i,{[key]:e.target.value});
            },
          });
          return <div key={key} data-vp-row={number} data-blank={!calendar && empty} role="group" aria-label={n}
            hidden={calendar && i!==current}
            className={"vpf-session"+(messages.length ? " vpf-invalid" : "")}>
            <div className="vpf-row">
              <b className="vpf-number">{number ?? "—"}{number && <span className="vpf-mobile">회차</span>}</b>
              <label className="vpf-date">
                <span className="vpf-mobile">{calendar && <CalendarDays size={15} aria-hidden="true"/>}날짜</span>
                {serviceReport && readOnly ? <time dateTime={s.date}>{short(s.date)}</time> :
                  <input type="date" {...props("date","날짜")} min={year+"-03-01"} max={lastDate}/>}
                {dayName(s.date) && <span className="vpf-day">{dayName(s.date)}</span>}
              </label>
              <label className="vpf-start"><span className="vpf-mobile">{calendar ? <><Clock size={15} aria-hidden="true"/>시간</> : "시작"}</span>
                {serviceReport && readOnly ? <time>{s.start}</time> : <input type="time" {...props("start","시작")} />}</label>
              <label className="vpf-end"><span className="vpf-mobile">{calendar ? "~" : "종료"}</span>
                {serviceReport && readOnly ? <time>{s.end}</time> : <input type="time" {...props("end","종료")} />}</label>
              <span className="vpf-duration">{slotMinutes(s)>0 ? duration(slotMinutes(s)) : "—"}</span>
              <label className="vpf-place"><span className="vpf-mobile">{calendar && <MapPin size={15} aria-hidden="true"/>}장소</span>
                {serviceReport ?
                  <textarea rows={1} {...props("place","장소")} maxLength={100} placeholder={readOnly ? "미작성" : "장소 입력"}/> :
                  <input {...props("place","장소")} maxLength={100} placeholder={readOnly ? "미작성" : "장소 입력"}/>}</label>
              <label className="vpf-content"><span className="vpf-mobile">{calendar ? <><NotebookPen size={15} aria-hidden="true"/>내용</> : "활동 내용"}</span>
                <textarea rows={1} {...props("content","활동 내용")} maxLength={1500} placeholder={readOnly ? "미작성" : "활동 내용 입력"}/></label>
              {report && <button data-kdn-bare type="button" className="vp-btn small vpf-attendance" data-partial={absent.length>0} aria-controls={expanded ? panel : undefined} aria-expanded={expanded}
                aria-label={n+" 참여 인원 "+(members.length-absent.length)+"명, 불참자 "+(readOnly ? "보기" : "선택")}
                onClick={()=>setAttendance(expanded ? null : i)}>
                <span className="vpf-mobile">참여</span>{members.length-absent.length}/{members.length}
                <ChevronDown size={14} aria-hidden="true"/></button>}
              {!readOnly && <div className="vpf-controls">
                {earlier && <button data-kdn-bare type="button" className="vp-btn small vpf-reuse" data-used={!!s.content?.trim()}
                  title={earlier} onClick={()=>edit(i,{content:earlier})}>
                  <ClipboardCopy size={14} aria-hidden="true"/>이전 내용</button>}
                <button data-kdn-bare type="button" className="vp-btn small vpf-copy" aria-label={n+" 행 복사"}
                  onClick={()=>copy(i)} title={limit ? "최대 "+MAX_SESSIONS+"회까지 추가할 수 있습니다." : copyHint} disabled={limit || !canCopy}>
                  <Copy size={14} aria-hidden="true"/>{calendar && "회차 복사"}</button>
                <button data-kdn-bare type="button" className="vp-btn small plain vpf-remove" aria-label={n+" 삭제"}
                  title={n+" 삭제"} disabled={calendar && empty} onClick={()=>remove(i)}><Trash2 size={15} aria-hidden="true"/>{calendar && "삭제"}</button>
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
              {change && <span>{change}</span>}{names.length>0 && <span className="vpf-missed">불참 {names.join(", ")}</span>}
            </div>}
            {errors.length>0 && <div className="vpf-status" id={errId}>
              {messages.map(issue=><p key={issue.code} className="vpf-error">
                <AlertTriangle size={16} aria-hidden="true"/>{issue.message}</p>)}
              {needs.length>0 && <p role="status" className={copiedRow ? "vpf-copied" : "vp-note"}>
                {copiedRow && <><b>{at}회차에서 시간·장소·활동 내용을 복사했습니다. </b>{report && "불참 학생은 다시 선택하세요. "}</>}
                {needs.length===2 ? "날짜와 시작·종료 시각을" : needs[0].code==="date" ? "날짜를" : "시작·종료 시각을"} 입력하세요.
              </p>}
            </div>}
          </div>;
        })}
      </div>}
      {missing.length>0 && <p className="vp-note vpf-missing">계획에만 있는 날짜 · {missing.map(p=>short(p.date)).join(", ")}</p>}
    </section>
    {guided && stage==="proof" && <ProjectPlanProof {...{project,data,readOnly,update}}/>}
    {report && research && stage==="attendance" && <AttendanceSheet {...{project,readOnly,update}}/>}
    {report && research && stage==="final" && <ReportSessions {...{project,readOnly,update}}/>}
    {report && (!research || stage==="final") && <ReportOverview {...{project,accepted,readOnly,update,duration,photoState}}/>}
    {report && research && stage==="final" && <StudentThoughts {...{project,readOnly,update}}/>}
  </div>;
}
