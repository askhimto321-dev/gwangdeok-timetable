import LoadState from "./LoadState.jsx";
import React, {useState} from "react";
import { ChevronDown, ChevronUp, ClipboardList } from "lucide-react";
import { formatMinutes, statusLabels, typeLabels } from "./projectFlow.js";
import { slotMinutes } from "./projectRules.js";
import { projectCall } from "./projectClient.js";
import "./projectWorkspace.css";

export function StudentLedger({data}) {
  const {projects}=data;
  return <section className="vp-card vp-stack">
    <div className="vp-head"><h3>내 프로젝트 {projects.length}건</h3>
      <b className="vp-badge">확정 봉사시간 {formatMinutes(projects.reduce((a,p)=>a+p.volunteerMinutes,0))}</b></div>
    {!projects.length && <p className="vp-note">담당교사가 등록한 참여 내역이 없습니다.</p>}
    {projects.map(p=><article key={p.id} className="vp-stack">
      <div><b>{p.title}</b> <span className="vp-badge">{statusLabels[p.status]}</span>
        <p className="vp-note">{typeLabels[p.type]} · {p.teacherName} 선생님 · {p.role} · {p.type==="research"?"봉사시간 미반영":p.status==="approved"?"봉사 "+formatMinutes(p.volunteerMinutes):"확정 후 시간 반영"}</p></div>
      {!!p.actual.length && <div className="vp-tablewrap"><table><thead><tr><th>참여일</th><th>시각</th><th>장소</th><th>활동 시간</th></tr></thead>
        <tbody>{p.actual.map(s=><tr key={s.date}><td>{s.date}</td><td>{s.start}–{s.end}</td><td>{s.place}</td><td>{formatMinutes(slotMinutes(s))}</td></tr>)}</tbody></table></div>}
    </article>)}
  </section>;
}

export default function StudentProjects({sid}) {
  const [open,setOpen]=useState(false),[data,setData]=useState(null),[error,setError]=useState("");
  const [attempt,retry]=React.useReducer(n=>n+1,0);
  React.useEffect(()=>{
    if(!open) return;
    let active=true;
    projectCall({op:"list"}).then(result=>{
      if(!result.actor.student || result.actor.sid!==String(sid)) throw new Error("본인 학생 계정으로 로그인하세요.");
      if(active) setData(result);
    }).catch(e=>{if(active)setError(e.message || "다시 조회하세요.");});
    return ()=>{active=false;};
  },[open,sid,attempt]);
  function toggle(){setOpen(!open);setError("");setData(null);}
  return <div className="vp vp-mine no-print">
    <button type="button" className="vp-btn" data-kdn-bare onClick={toggle} aria-expanded={open}><ClipboardList size={16}/>내 프로젝트·봉사시간 {open?<ChevronUp size={16}/>:<ChevronDown size={16}/>}</button>
    {open && (data?.actor.sid===String(sid)?<StudentLedger data={data}/>:
      <LoadState title="내 프로젝트·봉사시간" compact error={error} onRetry={()=>{setError("");retry();}}/>)}
  </div>;
}
