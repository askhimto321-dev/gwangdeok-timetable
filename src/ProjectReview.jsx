import React,{useId,useState} from "react";
import { ArrowRight, ChevronDown, ClipboardCheck, History, CircleAlert } from "lucide-react";
import { actionLabels } from "./projectFlow.js";

const when=new Intl.DateTimeFormat("ko-KR",{timeZone:"Asia/Seoul",dateStyle:"medium",timeStyle:"short"});

export function ProjectHistory({records}){
  const [open,setOpen]=useState(false);
  const id=useId();
  if(!records.length)return null;
  return <div className="vp-history">
    <button type="button" data-kdn-bare className="vp-toggle" aria-expanded={open} aria-controls={id} onClick={()=>setOpen(!open)}>
      <History size={18}/>처리 이력 <span>{records.length}건</span><ChevronDown size={17}/>
    </button>
    <ol id={id} hidden={!open}>
      {[...records].reverse().map((r,i)=><li key={i}>
        <div><b>{actionLabels[r.action]}</b><span>{r.by}</span><time dateTime={r.at}>{when.format(new Date(r.at))}</time></div>
        {r.note && <p>{r.note}</p>}
      </li>)}
    </ol>
  </div>;
}

// 제출 검사가 돌려준 메시지를 그대로 쓰되, 같은 회차는 한 번만 표시한다.
export function groupIssues(errors){
  const groups=new Map();
  for(const text of errors){
    const row=/^(\d+)회차 · /.exec(text);
    const key=row?row[1]:text;
    if(!groups.has(key)) groups.set(key,{key,row:row?.[1],messages:[]});
    groups.get(key).messages.push(row?text.slice(row[0].length):text);
  }
  return Array.from(groups.values());
}

// 긴 사유는 해당 입력 칸에 남기고, 검토 목록에서는 고칠 항목을 먼저 보여 준다.
function taskFor(issue,p,step){
  const {row,messages}=issue;
  const text=messages[0];
  if(row){
    const reason=messages.map(s=>s==="장소와 활동 내용을 입력하세요."?"장소·활동 내용 확인":s.replace(/\.$/,"")).join(" · ");
    return {title:row+"회차",desc:reason,button:"회차 수정",selector:'[data-vp-row="'+row+'"]'};
  }
  const labels={purpose:"목적",method:"운영 방법",expected:"기대 효과",result:"활동 결과",reflection:"느낀 점"};
  if(text.startsWith("목적·") || text.startsWith("활동 결과와")){
    const fields=step==="plan"?["purpose","method","expected"]:["result","reflection"];
    const missing=fields.filter(k=>!p[k]?.trim());
    return {title:step==="plan"?"계획서 개요":"활동 후기",desc:missing.map(k=>labels[k]).join(" · ")+" 미작성",
      button:"작성하기",selector:'[data-vp-field="'+missing[0]+'"]'};
  }
  if(text.startsWith("활동 일정을")) return {title:"활동 일정",desc:"등록한 회차 없음",button:step==="plan"?"일정 입력":"활동 입력",selector:"[data-vp-sessions]"};
  const school=text.startsWith("신청 화면에서 2027") || text.startsWith("신청 탭에서 참여");
  if(school)return {title:"참여 학생",desc:p.previousMembers?.length?"2027학번 확인 필요":"2027 명단 등록 필요",
    button:p.previousMembers?.length?"2027 명단 전환":"학생 등록",application:true};
  const name=text.startsWith("프로젝트 유형");
  const teacher=text.startsWith("담당교사");
  const action=name?"프로젝트명":teacher?"담당교사":"참여 학생";
  return {title:action,desc:name?"이름 미입력":teacher?"담당교사 미선택":text,
    selector:name?".vp-basic input":teacher?".vp-basic select":'[data-vp-guide="members"]',
    application:step!=="apply",button:step!=="apply"?"신청서 확인":"확인하기"};
}

export function focusTask(root,selector){
  const target=root?.querySelector(selector);
  if(!target)return;
  const fields=Array.from(target.querySelectorAll('input:not([type=checkbox],[type=hidden],[hidden]),textarea,select'));
  const focus=target.matches("input,textarea,select")?target:
    target.querySelector(".vph-add:not(:disabled),.vph-thumb") ||
    target.querySelector("[data-vp-convert]:not(:disabled)") ||
    target.querySelector(".vpa-source button:not(:disabled)") || fields.find(f=>!f.value.trim()) || fields[0] ||
    target.querySelector("button:not(:disabled)") || target;
  if(focus===target && !target.matches("input,textarea,select,button"))target.tabIndex=-1;
  focus.focus({preventScroll:true});
  const el=target.offsetHeight>innerHeight*.55?focus:target;
  el.scrollIntoView({block:"center",behavior:matchMedia("(prefers-reduced-motion: reduce)").matches?"instant":"smooth"});
}

export function ProjectChecklist({errors,reviewing,project,step,goApply,dirty,busy,canReturn,rosterReady}){
  const [all,setAll]=useState(false);
  const groups=groupIssues(errors);
  const id=useId();
  return <div className="vp-checklist" data-single={groups.length===1}>
    <div className="vp-head">
      <b><ClipboardCheck size={18}/>{reviewing?"검토":"제출"} 전 확인 <span>{groups.length}건</span></b>
      {groups.length>3 && <button type="button" className="vp-toggle" data-kdn-bare aria-expanded={all}
        aria-controls={id} onClick={()=>setAll(!all)}>{all?"접기":"모두 보기"}<ChevronDown size={16}/></button>}
    </div>
    <ul id={id}>{(all?groups:groups.slice(0,3)).map(issue=>{
      const {title,desc,selector,application,button}=taskFor(issue,project,step);
      const link=application && dirty && canReturn?"임시 저장 후 신청서로":
        application && !rosterReady && project.status==="draft"?"신청 명단 보기":reviewing && !application?"위치 확인":button;
      return <li key={issue.key}>
        <button type="button" data-kdn-bare disabled={busy}
          onClick={e=>application?goApply(selector):focusTask(e.currentTarget.closest(".vp-editor"),selector)}>
          <b><CircleAlert size={16}/>{title}</b>
          <span>{desc}</span>
          <strong>{link}<ArrowRight size={15}/></strong>
        </button>
      </li>;
    })}</ul>
  </div>;
}
