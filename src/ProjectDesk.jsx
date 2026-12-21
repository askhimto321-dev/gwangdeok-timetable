import React from "react";
import { CheckCircle2, ChevronRight, CircleDashed, Clock3, ClipboardCheck, FilePenLine, Plus, Search, Undo2 } from "lucide-react";
import { formatMinutes, statusLabels } from "./projectFlow.js";
import { projectMembers } from "./projectMembers.js";
import { slotMinutes } from "./projectRules.js";
import { ProjectFiles } from "./ProjectTools.jsx";

const waiting = ["planSubmitted","reportSubmitted","reviewed"];
const toFix = ["planReturned","reportReturned"];
const category=p=>p.status==="withdrawn"?"closed":p.status==="approved"?"done":waiting.includes(p.status)?"wait":"write";
const groupOf=p=>toFix.includes(p.status)?"fix":category(p);
const icons={write:FilePenLine,fix:Undo2,wait:Clock3,done:CheckCircle2,closed:CircleDashed};
const tasks = {
  draft:["apply","신청 계속"],applied:["plan","계획 작성"],planReturned:["plan","계획 보완"],
  planned:["actual","보고서 작성"],reportReturned:["actual","보고서 보완"],
  planSubmitted:["plan","계획 보기","계획 검토"],reportSubmitted:["actual","보고서 보기","보고서 검토"],
  reviewed:["actual","보고서 보기","확정 검토"],approved:["results","결과 보기"],withdrawn:["apply","신청 보기"]
};
export const projectStep=p=>(tasks[p.status]||tasks.draft)[0];
const matches=(p,query)=>[p.title,p.teacherName,...projectMembers(p).flatMap(m=>[m.sid,m.name])]
  .some(value=>String(value||"").replace(/\s/g,"").toLowerCase().includes(query));
const dateText=row=>row?.date ? row.date.slice(5).replace("-",".") : "";
function Summary({project:p}){
  const actual=p.actual || [];
  const rows=actual.length?actual:p.plan;
  if (!rows.length) return <span className="vp-note">일정 미입력</span>;
  if (rows.some(s=>!s.date || !slotMinutes(s))) return <span className="vp-note">일정 작성 중</span>;
  const sorted=rows.slice().sort((a,b)=>a.date.localeCompare(b.date));
  const total=rows.reduce((sum,s)=>sum+Math.max(0,slotMinutes(s)||0),0);
  return <div className="vpd-date"><span>{dateText(sorted[0])}{sorted.length>1?" – "+dateText(sorted.at(-1)):""}</span>
    <small>{actual.length?"실시":"계획"} {rows.length}회 · {formatMinutes(total)}</small></div>;
}

export function DeskActions({data,busy,open}){
  const result=data.projects.find(p=>p.status==="approved")||data.projects[0];
  return <div className="vpd-buttons">
    <ProjectFiles templatesOnly data={data} project={{}} step="apply" saving={busy}/>
    <button type="button" data-kdn-bare className="vp-btn" disabled={busy} data-vp-guide="results"
      onClick={()=>open(result,"results")}><ClipboardCheck size={17}/>결과·실적</button>
    <button type="button" data-kdn-bare className="vp-btn primary vp-project-new" disabled={busy} data-vp-guide="create"
      onClick={()=>open(null,"apply")}><Plus size={17}/>새 신청</button>
  </div>;
}

export default function ProjectDesk({data,busy,open,filters,setFilters}){
  const review=data.actor.reviewer;
  const {q="",kind="all",state="all"}=filters;
  const filter=values=>setFilters(prev=>({...prev,...values}));
  const labels={all:"전체",write:"작성 중",wait:review?"검토 대기":"검토 중",done:"확정",closed:"철회"};
  const priority=review ? ["wait","fix","write","done","closed"] : ["fix","write","wait","done","closed"];
  const order=p=>priority.indexOf(groupOf(p));
  const query=q.replace(/\s/g,"").toLowerCase();
  const filtered=data.projects.filter(p=>(kind==="all"||(kind==="mine"?p.teacherId===data.actor.id:p.type===kind)) &&
    (!query || matches(p,query)));
  const tasksOf=key=>filtered.filter(p=>key==="all"||category(p)===key);
  const projects=tasksOf(state).sort((a,b)=>order(a)-order(b));
  const active=data.projects.filter(p=>p.status!=="withdrawn");
  const count=type=>active.filter(p=>p.type===type).length;
  const tabs=review?["all","wait","write","done"]:["all","write","wait","done"];
  if(state==="closed"||tasksOf("closed").length)tabs.push("closed");
  return <section className="vpd" aria-label={review?"전체 프로젝트 목록":"내 프로젝트 목록"}>
    <div className="vpd-filters">
      <div className="vpd-tabs" role="group" aria-label="진행 상태" data-vp-guide="desk">
        {tabs.map(key=><button type="button" key={key} data-kdn-bare aria-pressed={key===state} onClick={()=>filter({state:key})}>
          {labels[key]}<b>{tasksOf(key).length}</b></button>)}
      </div>
      <div className="vpd-query">
        <div className="vpd-count" aria-label="철회 제외">
          <span>프봉 <b>{count("service")}</b></span><span>학주프 <b>{count("research")}</b></span>
        </div>
        <select aria-label="목록 필터" value={kind} onChange={e=>filter({kind:e.target.value})}>
          <option value="all">전체 유형</option><option value="service">프봉</option><option value="research">학주프</option>
          {review && data.actor.teacher && <option value="mine">내 담당</option>}
        </select>
        <label><Search size={16} aria-hidden="true"/><input type="search" aria-label="프로젝트 검색" placeholder={review?"프로젝트·교사·학생 검색":"프로젝트·학생 검색"} value={q} onChange={e=>filter({q:e.target.value})}/></label>
      </div>
    </div>
    {projects.length?<div className="vpd-scroll"><table aria-label="프로젝트별 활동 현황">
      <thead><tr><th scope="col">유형</th><th scope="col">프로젝트명</th>
        <th scope="col">{review?"담당교사":"대표 학생"}</th><th scope="col">참여</th>
        <th scope="col">활동 일정</th><th scope="col">진행 상태</th><th scope="col">다음 업무</th>
      </tr></thead>
      <tbody>{projects.map(p=>{
        const group=groupOf(p),Icon=icons[group],members=projectMembers(p);
        const [where,action,check]=tasks[p.status]||tasks.draft;
        const label=review&&check?check:action;
        const run=()=>open(p,where);
        return <tr key={p.id} data-group={group} onClick={busy?undefined:run}>
          <td><span className={"vp-kind "+p.type}>{p.type==="service"?"프봉":"학주프"}</span></td>
          <td><button type="button" data-kdn-bare disabled={busy} className="vpd-name" onClick={e=>{e.stopPropagation();open(p,"apply");}} title="신청 정보와 참여 명단 보기">{p.title}</button>
            {p.note && group==="fix" && <small title={p.note}>{p.note}</small>}</td>
          <td>{review?p.teacherName:members[0]?.name||"미지정"}</td>
          <td>{p.previousMembers?.length>0&&<small>2026 명단</small>}{members.length}명</td>
          <td><Summary project={p}/></td>
          <td><span className="vpd-status"><Icon size={16} aria-hidden="true"/>{statusLabels[p.status]}</span></td>
          <td><button type="button" className="vp-index-open" data-kdn-bare disabled={busy} aria-label={p.title+" "+label}
              onClick={e=>{e.stopPropagation();run();}}>{label}<ChevronRight size={16} aria-hidden="true"/></button></td>
        </tr>;
      })}</tbody>
    </table></div>:<div className="vp-empty vpd-empty" role="status"><h3>{data.projects.length?"조건에 맞는 프로젝트가 없습니다.":"아직 등록한 프로젝트가 없습니다."}</h3>
      {data.projects.length?<button className="vp-btn" data-kdn-bare type="button" onClick={()=>setFilters({})}>전체 목록 보기</button>:<button className="vp-btn" data-kdn-bare type="button" disabled={busy} onClick={()=>open(null,"apply")}>첫 프로젝트 신청</button>}
    </div>}
  </section>;
}
