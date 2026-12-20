import React, { useEffect, useMemo, useState } from "react";
import { CalendarOff, Check, Clock, Pencil, Plus, Trash2, Users, X } from "lucide-react";
import { blockLabels, blockedDate, defaultRules, validateRules } from "./projectRules.js";
import "./projectSettings.css";

const dayNames = ["일","월","화","수","목","금","토"];
const weekdays = [1,2,3,4,5];
const scopeLabel = {all:"학교 전체",teacher:"교사 지정",student:"학생 지정"};
const scopeOf = b => b.teacherId ? "teacher" : b.sid ? "student" : "all";
const newDraft = () => ({kind:"closed",scope:"all",date:"",endDate:"",start:"16:30",end:"17:30",
  label:"",teacherId:"",sid:""});
const limitDates = year => [year+"-03-01",new Date(Date.UTC(year+1,2,0)).toISOString().slice(0,10)];
const shortDate = d => d.slice(5).replace("-",".")+" ("+dayNames[new Date(d).getUTCDay()]+")";
const timeText = b => b.kind==="closed" ? "종일" : b.start+" ~ "+b.end;
const personId = person => String(person.sid || person.id);
const personText = person => person.sid ? person.sid+" "+person.name : person.name+" · "+person.id;
const matches = (value,filter) => value.replace(/\s/g,"").toLowerCase().includes(filter.replace(/\s/g,"").toLowerCase());
const same = (a,b) => JSON.stringify(a)===JSON.stringify(b);

function PersonPicker({people,value,onPick,student=false}) {
  const [filter,setFilter] = useState("");
  const person = people.find(p=>personId(p)===value);
  const choices = people.filter(p=>matches(personText(p),filter));
  const role = student ? "학생" : "교사";
  return <div className="vps-picker">
    <label className="vp-field"><span>{role} 검색</span>
      <input type="search" placeholder={student?"학번 또는 이름":"이름 또는 아이디"} value={filter}
        onChange={e=>{setFilter(e.target.value);onPick("");}}/>
    </label>
    <label className="vp-field"><span>{role} 선택</span>
      <select aria-label={role+" 선택"} value={value} onChange={e=>onPick(e.target.value)}>
        <option value="">{choices.length ? "선택하세요 · "+choices.length+"명" : "검색 결과 없음"}</option>
        {value && !person && <option value={value} disabled>명단 확인 필요</option>}
        {choices.map(p=><option key={personId(p)} value={personId(p)}>{personText(p)}</option>)}
      </select>
    </label>
  </div>;
}

function TimePair({label,value,onChange}) {
  return <div className="vps-pair">
    <input type="time" aria-label={label+" 시작"} value={value[0]} onChange={e=>onChange([e.target.value,value[1]])}/>
    <span>~</span>
    <input type="time" aria-label={label+" 종료"} value={value[1]} onChange={e=>onChange([value[0],e.target.value])}/>
  </div>;
}

function Week({rules,patch}) {
  const {week,lunch} = rules;
  const change = (day,ranges) => patch({week:{...week,[day]:ranges}});
  const defaults = defaultRules();
  return <details className="vp-card">
    <summary><Clock size={17}/>요일별 수업과 점심시간</summary>
    <div className="vps-sub">
      <span className="vp-note">점심시간은 수업이 있는 날의 학주프에만 적용합니다.</span>
      <div className="vp-actions">
        <button type="button" className="vp-btn small" onClick={()=>patch({week:{...week,...Object.fromEntries(weekdays.map(d=>[d,week[1]]))}})}>월요일 시간표를 평일에 적용</button>
        <button type="button" className="vp-btn small" onClick={()=>patch({week:defaults.week,lunch:defaults.lunch})}>기본 시간표</button>
      </div>
    </div>
    <div className="vp-tablewrap"><table aria-label="수업 및 점심 시간 설정">
      <thead><tr><th>구분</th><th>활동할 수 없는 시간</th></tr></thead>
      <tbody>
        <tr><th>점심</th><td><TimePair label="점심" value={lunch} onChange={lunch=>patch({lunch})}/></td></tr>
        {weekdays.map(day=>{
          const name=dayNames[day]+"요일", ranges=week[day];
          return <tr key={day}><th>{name}</th><td>
            <div className="vps-ranges">
              {ranges.map((pair,i)=><div className="vps-range" key={i}>
                <TimePair label={name+" "+(i+1)+"구간"} value={pair}
                  onChange={next=>change(day,ranges.map((p,j)=>j===i?next:p))}/>
                <button type="button" className="vp-btn small plain" aria-label={name+" "+(i+1)+"구간 삭제"}
                  onClick={()=>change(day,ranges.filter((_,j)=>i!==j))}><X size={15}/></button>
              </div>)}
              {!ranges.length && <span className="vp-note">수업 없음</span>}
              <button type="button" className="vp-btn small" disabled={ranges.length>=6}
                aria-label={name+" 시간 추가"} onClick={()=>change(day,[...ranges,["",""]])}><Plus size={14}/>구간</button>
            </div>
          </td></tr>;
        })}
      </tbody>
    </table></div>
  </details>;
}

function AutoCalendar({year,events}) {
  const dates=useMemo(()=>{
    const [first,last]=limitDates(year), result=[], defaults=defaultRules();
    for (let t=Date.parse(first);t<=Date.parse(last);t+=86400000) {
      const day=new Date(t), date=day.toISOString().slice(0,10);
      const reason=blockedDate(date,events,defaults);
      if (reason && day.getUTCDay()!==0) result.push([date,reason]);
    }
    return result;
  },[year,events]);
  return <details className="vp-card">
    <summary><CalendarOff size={17}/>자동 제한일<span className="vp-badge">일요일 외 {dates.length}일</span>
      <span className={events.length?"vp-note":"vp-badge amber"}>{events.length?"학사일정 "+events.length+"건 연동":"학사일정 미등록"}</span></summary>
    <p className="vp-note">일요일과 공휴일, 학사일정에 등록된 휴업일과 휴교일을 제외합니다. 목록에 없는 날은 제한 일정에 추가하세요.</p>
    <div className="vp-tablewrap vps-list"><table aria-label="공휴일과 학사일정 자동 제한일">
      <thead><tr><th>날짜</th><th>제한 사유</th></tr></thead>
      <tbody>{dates.map(([date,reason])=><tr key={date}><td>{shortDate(date)}</td><td>{reason}</td></tr>)}</tbody>
    </table></div>
  </details>;
}

function Reviewers({teachers,ids,onChange}) {
  const [id,select]=useState("");
  const remaining=teachers.filter(t=>!ids.includes(t.id));
  return <details className="vp-card">
    <summary><Users size={17}/>교육과정부 검토 교사<span className="vp-badge">{ids.length}명 지정</span></summary>
    <p className="vp-note">지정한 교사는 모든 프로젝트의 명단과 보고서를 보고 심의 결과와 제한 일정을 관리할 수 있습니다.</p>
    <div className="vps-add-person">
      <PersonPicker key={ids.length} people={remaining} value={id} onPick={select}/>
      <button type="button" className="vp-btn" disabled={!id} onClick={()=>{onChange([...ids,id]);select("");}}><Plus size={15}/>교사 추가</button>
    </div>
    {ids.length>0 && <div className="vps-people">{ids.map(key=>{
      const teacher=teachers.find(t=>t.id===key);
      return <button type="button" key={key} className="vp-btn small" title="검토 교사에서 제외"
        onClick={()=>onChange(ids.filter(item=>item!==key))}>{teacher?personText(teacher):"명단 확인 필요"}<X size={14} aria-label="제외"/></button>;
    })}</div>}
  </details>;
}

export default function ProjectSettings({data,onSave,busy,saving=busy,onClose,onDirty}) {
  const {year,teachers,roster,events,actor}=data;
  const [rules,setRules]=useState(()=>data.rules||defaultRules());
  const [draft,setDraft]=useState(null), [error,setError]=useState("");
  const [query,setQuery]=useState(""), [scope,setScope]=useState("all");
  const changed=!same(rules,data.rules);
  const unsaved=changed||!!draft;
  useEffect(()=>{
    onDirty?.(unsaved);
    return ()=>onDirty?.(false);
  },[unsaved,onDirty]);
  if (!actor.reviewer) return null;
  const [first,last]=limitDates(year), {blocks}=rules;
  const patch=next=>setRules(old=>({...old,...next}));
  const edit=next=>{setDraft(next);setError("");};
  const update=part=>edit({...draft,...part});
  const person=b=>b.teacherId ? teachers.find(t=>String(t.id)===b.teacherId)?.name||"교사 확인 필요"
    : b.sid ? b.sid+" "+(roster.find(s=>s.sid===b.sid)?.name||"학생 확인 필요") : "학교 전체";
  const rows=blocks.filter(b=>(scope==="all"||scopeOf(b)===scope) &&
    matches([b.label,blockLabels[b.kind],person(b),b.date,b.endDate].join(" "),query))
    .sort((a,b)=>a.date.localeCompare(b.date)||a.start.localeCompare(b.start));
  const issues=validateRules(rules,year);
  function add() {
    if (draft.scope==="teacher" && !teachers.some(t=>String(t.id)===draft.teacherId))
      return setError("대상 교사를 선택하세요.");
    if (draft.scope==="student" && !roster.some(s=>s.sid===draft.sid))
      return setError("대상 학생을 명단에서 선택하세요.");
    const closed=draft.kind==="closed";
    const block={id:draft.id||crypto.randomUUID(),kind:draft.kind,date:draft.date,endDate:draft.endDate||draft.date,
      start:closed?"00:00":draft.start,end:closed?"23:59":draft.end,label:draft.label.trim()||blockLabels[draft.kind],
      teacherId:draft.scope==="teacher"?draft.teacherId:"",sid:draft.scope==="student"?draft.sid:""};
    if (blocks.some(b=>b.id!==block.id && b.kind===block.kind && b.date===block.date && (b.endDate||b.date)===block.endDate &&
        b.start===block.start && b.end===block.end && b.teacherId===block.teacherId && b.sid===block.sid))
      return setError("같은 대상과 시간에 이미 등록한 일정이 있습니다.");
    const next=draft.id?blocks.map(b=>b.id===draft.id?block:b):[...blocks,block];
    const errors=validateRules({...rules,blocks:next},year);
    if (errors.length) return setError(errors[0]);
    patch({blocks:next});edit(null);setQuery("");setScope("all");
  }
  const cancel=()=>{if ((!changed&&!draft)||window.confirm("저장하지 않은 설정을 버리고 닫을까요?")) onClose();};
  return <fieldset className="vp-stack vps" disabled={busy}>
    <div className="vp-card">
      <div className="vp-head">
        <h3>{year}학년도 활동 제한 설정</h3>
        <div className="vp-actions">
          <button type="button" className="vp-btn" onClick={cancel}>닫기</button>
          <button type="button" className="vp-btn primary" disabled={!changed||!!draft||!!issues.length}
            onClick={()=>onSave(rules)}><Check size={16}/>{saving?"저장 중":"설정 저장"}</button>
        </div>
      </div>
      <div className="vps-sub">
        <div className="vps-filter">
          <select aria-label="제한 대상 필터" value={scope} onChange={e=>setScope(e.target.value)}>
            <option value="all">전체 대상</option><option value="teacher">교사 지정</option><option value="student">학생 지정</option>
          </select>
          <input aria-label="제한 일정 검색" type="search" placeholder="일정·이름·학번 검색" value={query} onChange={e=>setQuery(e.target.value)}/>
          <span className="vp-note" aria-live="polite">{rows.length} / {blocks.length}건</span>
        </div>
        {!draft && <button type="button" className="vp-btn" onClick={()=>edit(newDraft())}><Plus size={16}/>제한 일정 추가</button>}
      </div>
      {draft && <div className="vps-edit">
        <div className="vps-fields">
          <label className="vp-field"><span>제한 유형</span>
            <select aria-label="제한 유형" value={draft.kind} onChange={e=>update({kind:e.target.value,scope:e.target.value==="leave"?"teacher":e.target.value==="closed"?"all":draft.scope,teacherId:"",sid:""})}>
              {Object.entries(blockLabels).map(([key,name])=><option key={key} value={key}>{key==="closed"?"휴교·휴업·공휴일":name}</option>)}
            </select>
          </label>
          <label className="vp-field"><span>일정명</span><input maxLength={40} value={draft.label}
            placeholder={blockLabels[draft.kind]} onChange={e=>update({label:e.target.value})}/></label>
          <label className="vp-field"><span>시작일</span><input type="date" min={first} max={last} value={draft.date}
            onChange={e=>update({date:e.target.value,...(draft.endDate===draft.date?{endDate:""}:{})})}/></label>
          <label className="vp-field"><span>종료일 · 하루면 생략</span><input type="date" min={draft.date||first} max={last}
            value={draft.endDate||""} onChange={e=>update({endDate:e.target.value})}/></label>
          <label className="vp-field"><span>적용 대상</span><select aria-label="적용 대상" value={draft.scope} onChange={e=>update({scope:e.target.value,teacherId:"",sid:""})}>
            {Object.entries(scopeLabel).map(([key,name])=><option key={key} value={key}>{name}</option>)}
          </select></label>
          {draft.scope!=="all" && <PersonPicker key={draft.scope} student={draft.scope==="student"}
            people={draft.scope==="student"?roster:teachers} value={draft.scope==="student"?draft.sid:draft.teacherId}
            onPick={id=>update(draft.scope==="student"?{sid:id}:{teacherId:id})}/>}
          {draft.kind==="closed"?<span className="vp-badge vps-all">종일 제한</span>:
            <div className="vps-hours"><strong>제한 시간</strong><TimePair label="제한 시간" value={[draft.start,draft.end]} onChange={([start,end])=>update({start,end})}/></div>}
        </div>
        {error && <div role="alert" className="vp-warn">{error}</div>}
        <div className="vp-actions">
          <button type="button" className="vp-btn" onClick={()=>edit(null)}>취소</button>
          <button type="button" className="vp-btn" onClick={add}>{draft.id?"수정 반영":"목록에 추가"}</button>
        </div>
      </div>}
      {rows.length>0?<div className="vp-tablewrap vps-list vps-manual">
        <table aria-label="직접 등록한 제한 일정">
          <thead><tr><th>기간<span className="vps-mobile">·시간</span></th><th className="vps-wide">시간</th><th>제한 일정<span className="vps-mobile">·대상</span></th><th className="vps-wide">대상</th><th>관리</th></tr></thead>
          <tbody>{rows.map(b=><tr key={b.id}><td>{shortDate(b.date)}{b.endDate&&b.endDate!==b.date?" ~ "+shortDate(b.endDate):""}<span className="vps-mobile vp-note">{timeText(b)}</span></td>
            <td className="vps-wide">{timeText(b)}</td>
            <td>{b.label||blockLabels[b.kind]}{b.label&&b.label!==blockLabels[b.kind]&&<div className="vp-note">{blockLabels[b.kind]}</div>}<span className="vps-mobile">{person(b)}</span></td>
            <td className="vps-wide">{person(b)}</td><td><div className="vps-tools">
              <button type="button" className="vp-btn small" disabled={!!draft} aria-label={b.date+" "+b.label+" 수정"}
                onClick={()=>edit({...b,scope:scopeOf(b)})}><Pencil size={14}/><span>수정</span></button>
              <button type="button" className="vp-btn small danger" disabled={!!draft} aria-label={b.date+" "+b.label+" 삭제"}
                onClick={()=>patch({blocks:blocks.filter(item=>item.id!==b.id)})}><Trash2 size={14}/><span>삭제</span></button>
            </div></td></tr>)}</tbody>
        </table>
      </div>:<p className="vp-note">{blocks.length?"조건에 맞는 일정이 없습니다.":"교직원회의, 교과 보충, 공동교육과정, 복무 등 겹치면 안 되는 일정을 추가하세요."}</p>}
      {issues.length>0 && <div role="alert" className="vp-warn">{issues[0]}</div>}
    </div>
    <AutoCalendar year={year} events={events}/>
    <Week rules={rules} patch={patch}/>
    {actor.admin && <Reviewers teachers={teachers} ids={rules.reviewerIds||[]} onChange={reviewerIds=>patch({reviewerIds})}/>}
  </fieldset>;
}
