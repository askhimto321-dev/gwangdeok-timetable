import React from "react";
import { CalendarDays, Check, ClipboardCheck, MessageSquareText, X } from "lucide-react";
import { COMPLETE_MINUTES, formatMinutes, reportMembers, studentStats } from "./projectFlow.js";
import { memberRole } from "./projectMembers.js";
import { slotMinutes } from "./projectRules.js";

const day=d=>d ? Number(d.slice(5,7))+"/"+Number(d.slice(8)) : "날짜 전";
const sorted=members=>[...members].sort((a,b)=>a.sid.localeCompare(b.sid));

// 학교 출석부와 같은 방향(학생이 줄, 회차가 칸)으로 출석을 누른다.
export function AttendanceSheet({project,readOnly,update}) {
  const {actual,members}=project;
  const toggle=(i,sid)=>update({actual:actual.map((s,j)=>j!==i ? s :
    {...s,absent:s.absent?.includes(sid) ? s.absent.filter(v=>v!==sid) : [...s.absent || [],sid]})});
  return <section className="vp-card" data-vp-marks>
    <div className="vp-head"><h3><ClipboardCheck size={18}/>출석 확인</h3>
      <span className="vpt-rule">{COMPLETE_MINUTES/60}시간 이상 이수</span></div>
    {!actual.length || !members.length ? <p className="vpf-empty">{members.length?"활동 날짜를 먼저 추가하세요.":"참여 학생을 먼저 등록하세요."}</p> :
    <div className="vp-tablewrap"><table className="vpt-marks" aria-label="학생별 출석">
      <thead><tr><th scope="col">학번</th><th scope="col">이름</th>
        {actual.map((s,i)=><th scope="col" key={i}><b>{day(s.date)}</b><small>{s.start || "—"}~{s.end || "—"}</small></th>)}
        <th scope="col">시간계</th><th scope="col">이수</th></tr></thead>
      <tbody>{sorted(members).map(m=>{
        const {minutes}=studentStats(project,m.sid),done=minutes>=COMPLETE_MINUTES;
        return <tr key={m.sid}><td>{m.sid}</td><th scope="row">{m.name}</th>
          {actual.map((s,i)=>{
            const absent=!!s.absent?.includes(m.sid),Icon=absent?X:Check;
            const mark=<><Icon size={15} strokeWidth={2.4} aria-hidden="true"/>{absent?"불참":"출석"}</>;
            return <td key={i} data-absent={absent || undefined}>{readOnly ? <span className="vpt-mark">{mark}</span> :
              <button type="button" data-kdn-bare className="vpt-mark" aria-pressed={!absent}
                aria-label={(i+1)+"회차 "+m.sid+" "+m.name+" "+(absent?"불참":"출석")} onClick={()=>toggle(i,m.sid)}>{mark}</button>}</td>;
          })}
          <td><b>{formatMinutes(minutes)}</b></td><td data-done={done}>{done?"이수":"미이수"}</td></tr>;
      })}</tbody>
    </table></div>}
  </section>;
}

export function ReportSessions({project,readOnly,update}) {
  const edit=(i,patch)=>update({actual:project.actual.map((s,j)=>i===j ? {...s,...patch} : s)});
  return <section className="vp-card" data-vp-details>
    <div className="vp-head"><h3><CalendarDays size={18}/>세부 활동 내용</h3></div>
    {!project.actual.length ? <p className="vpf-empty">출석 입력 탭에서 활동 날짜를 먼저 추가하세요.</p> :
    <div className="vp-tablewrap"><table className="vpt-details" aria-label="회차별 장소와 활동 내용">
      <colgroup><col style={{width:"58px"}}/><col style={{width:"170px"}}/><col style={{width:"24%"}}/><col/></colgroup>
      <thead><tr><th scope="col">회차</th><th scope="col">일시</th><th scope="col">장소</th><th scope="col">활동 내용</th></tr></thead>
      <tbody>{project.actual.map((s,i)=><tr key={i} data-vp-detail={i+1}>
        <td>{i+1}</td>
        <td>{day(s.date)} <span>{s.start || "—"}~{s.end || "—"}</span><small>{slotMinutes(s)>0 && formatMinutes(slotMinutes(s))}</small></td>
        {[["place","장소",100],["content","활동 내용",1500]].map(([key,label,max])=><td key={key}>
          <textarea rows={1} maxLength={max} readOnly={readOnly} aria-label={(i+1)+"회차 "+label} value={s[key] || ""}
            placeholder={readOnly?"미작성":label+" 입력"} onChange={e=>edit(i,{[key]:e.target.value})}/></td>)}
      </tr>)}</tbody>
    </table></div>}
  </section>;
}

export function StudentThoughts({project,readOnly,update}) {
  const {members,reflections={},observations={},reflection}=project;
  const printed=new Set(reportMembers(project).map(m=>m.sid));
  const put=(key,values,sid,value)=>update({[key]:{...values,[sid]:value}});
  return <section className="vp-card" data-vp-thoughts>
    <div className="vp-head"><h3><MessageSquareText size={18}/>소감 및 느낀 점</h3></div>
    {!!reflection?.trim() && <label className="vpt-shared"><b>공동 소감</b>
      <textarea rows={2} maxLength={3000} readOnly={readOnly} value={reflection} onChange={e=>update({reflection:e.target.value})}/></label>}
    <div className="vp-tablewrap"><table className="vpt-thoughts" aria-label="학생별 소감과 관찰 기록">
      <colgroup><col style={{width:"76px"}}/><col style={{width:"112px"}}/><col style={{width:"96px"}}/><col/><col style={{width:"32%"}}/></colgroup>
      <thead><tr><th scope="col">학번</th><th scope="col">이름</th><th scope="col">활동 시간</th><th scope="col">소감 및 느낀 점</th>
        <th scope="col">교사 관찰 기록</th></tr></thead>
      <tbody>{sorted(members).map(m=>{
        const {minutes}=studentStats(project,m.sid),role=memberRole(project,m),shown=printed.has(m.sid);
        const cell=(key,values,label,max,hint)=>readOnly ? <div className="vpf-text">{values[m.sid] || "—"}</div> :
          <textarea rows={2} maxLength={max} aria-label={m.sid+" "+m.name+" "+label} placeholder={hint} value={values[m.sid] || ""}
            data-vp-thought={key==="reflections" ? m.sid : undefined} onChange={e=>put(key,values,m.sid,e.target.value)}/>;
        return <tr key={m.sid}><td>{m.sid}</td><th scope="row">{m.name}{role!=="참여" && <small>{role}</small>}</th>
          <td>{formatMinutes(minutes)}{!shown && <small>미이수</small>}</td>
          <td>{shown || reflections[m.sid] ? cell("reflections",reflections,"소감",3000,"배운 점과 달라진 점") : <span className="vpt-out">최종 보고서 명단 제외</span>}</td>
          <td>{cell("observations",observations,"관찰 기록",1500,"선택 · 보고서에 출력하지 않음")}</td></tr>;
      })}</tbody>
    </table></div>
  </section>;
}
