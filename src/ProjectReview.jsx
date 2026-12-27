import React,{useId,useState} from "react";
import { ArrowRight, ChevronDown, ClipboardCheck, History, CircleAlert, CircleCheck, CircleDashed, ChevronRight, ListChecks } from "lucide-react";
import { actionLabels, reportMembers } from "./projectFlow.js";
import { projectMembers } from "./projectMembers.js";
import { isFiller } from "./projectRules.js";

const when=new Intl.DateTimeFormat("ko-KR",{timeZone:"Asia/Seoul",dateStyle:"medium",timeStyle:"short"});
const sections={plan:["purpose","method","expected"],actual:["result","reflection"]};
const labels={purpose:"활동 목적",method:"운영 방법",expected:"기대 효과",result:"활동 결과",reflection:"느낀 점"};
const fieldsOf=(p,step)=>step==="actual" && p.type==="research" ? ["result"] : sections[step];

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

// 제출 검사가 돌려준 메시지를 그대로 쓰되, 같은 회차는 한 번만 표시한다. 고칠 점이 같은 회차끼리는 한 줄로 묶는다.
export function groupIssues(errors){
  const groups=new Map();
  for(const text of errors){
    const row=/^(\d+)회차 · /.exec(text);
    const key=row?row[1]:text;
    if(!groups.has(key)) groups.set(key,{key,row:row?.[1],messages:[]});
    groups.get(key).messages.push(row?text.slice(row[0].length):text);
  }
  const merged=new Map();
  for(const {key,row,messages} of groups.values()){
    const same=row?messages.join("|"):key;
    if(row && merged.has(same))merged.get(same).rows.push(Number(row));
    else merged.set(same,{key,row,rows:row?[Number(row)]:[],messages});
  }
  return Array.from(merged.values());
}
// 1, 2, 3, 5 → 1~3·5회차
const rowsLabel=rows=>rows.reduce((list,n)=>{
  const last=list.at(-1);
  if(last?.[1]===n-1)last[1]=n;
  else list.push([n,n]);
  return list;
},[]).map(([a,b])=>a===b?a:a+"~"+b).join("·")+"회차";

// 긴 사유는 해당 입력 칸에 남기고, 검토 목록에서는 고칠 항목을 먼저 보여 준다.
export function taskFor(issue,p,step){
  const {row,rows,messages}=issue;
  const text=messages[0];
  if(row){
    const research=step==="actual" && p.type==="research";
    // 학주프는 날짜·시간은 출석부 탭, 장소·내용은 최종 보고서 탭에서 고친다.
    if(research && messages.every(s=>/^(장소|활동 내용)[를을와]/.test(s)))
      return {title:rowsLabel(rows),desc:messages.map(s=>s.replace(/\.$/,"")).join(" · "),button:"내용 작성",selector:'[data-vp-detail="'+row+'"]'};
    const reason=messages.map(s=>s.replace(/\.$/,"")).join(" · ");
    return {title:rowsLabel(rows),desc:reason,button:"회차 수정",selector:'[data-vp-row="'+row+'"]'};
  }
  const vague=Object.entries(labels).find(([,label])=>text.startsWith(label) && text.endsWith("구체적으로 적으세요."));
  if(vague)return {title:vague[1],desc:"구체적인 내용으로 수정",button:"수정하기",selector:'[data-vp-field="'+vague[0]+'"]'};
  if(text.startsWith("목적·") || text.startsWith("활동 결과")){
    const missing=fieldsOf(p,step).filter(k=>!p[k]?.trim());
    return {title:step==="plan"?"계획서 개요":p.type==="service"?"실천 결과 및 느낀 점":"활동 결과",desc:missing.map(k=>labels[k]).join(" · ")+" 미작성",
      button:"작성하기",selector:'[data-vp-field="'+missing[0]+'"]'};
  }
  if(text.startsWith("봉사 영역"))return {title:"봉사 영역",desc:"영역 미선택",button:"선택하기",selector:"[data-vp-area]"};
  if(text.startsWith("소감 및"))return {title:"소감 및 느낀 점",desc:text.split(". ")[1],button:"작성하기",selector:"[data-vp-thoughts]"};
  if(text.startsWith("활동 일정을")) return {title:"활동 일정",desc:"등록한 회차 없음",button:step==="plan"?"일정 입력":"활동 입력",selector:"[data-vp-sessions]"};
  const school=text.startsWith("신청 화면에서 2027") || text.startsWith("신청 탭에서 참여");
  if(school)return {title:"참여 학생",desc:p.previousMembers?.length?"2027학번 확인 필요":"2027 명단 등록 필요",
    button:p.previousMembers?.length?"2027 명단 전환":"학생 등록",application:true};
  if(text.startsWith("학번 확인 · "))return {title:"학번 확인",desc:text.slice(8),button:"명단 고치기",
    selector:'[data-vp-guide="members"]',application:step!=="apply"};
  const vagueName=text.startsWith("프로젝트명을"),name=vagueName || text.startsWith("프로젝트 유형");
  const teacher=text.startsWith("담당교사");
  const action=name?"프로젝트명":teacher?"담당교사":"참여 학생";
  return {title:action,desc:vagueName?"구체적인 이름으로 수정":name?"이름 미입력":teacher?"담당교사 미선택":text,
    selector:name?".vp-basic input":teacher?".vp-basic select":'[data-vp-guide="members"]',
    application:step!=="apply",button:step!=="apply"?"신청서 확인":"확인하기"};
}

export function focusTask(root,selector){
  // 점검 항목의 입력란이 다른 단계에 있으면 먼저 해당 단계를 연다.
  const row=selector.startsWith("[data-vp-row=");
  const parts=row || ["[data-vp-sessions]","[data-vp-area]"].includes(selector) ? ["schedule","attendance","report"] :
    /^\[data-vp-(field|detail|thoughts|photos)/.test(selector) ? ["overview","final","report"] : [];
  const steps=root?.closest(".vp");
  const here=steps?.querySelector("[data-vp-stage][aria-current]");
  const wanted=here && parts.map(part=>steps.querySelector('[data-vp-key="'+here.dataset.vpKey+'"][data-vp-stage="'+part+'"]')).find(Boolean);
  const tab=wanted && wanted!==here && wanted;
  const grid=row && root?.querySelector('[data-vp-grid][aria-pressed="false"]');
  if(tab || grid){
    if(tab)tab.click();
    if(grid)grid.click();
    requestAnimationFrame(()=>focusField(root,selector));
  }else focusField(root,selector);
}

function focusField(root,selector,reveal=true){
  const match=root?.querySelector(selector);
  // 항목별 계획서도 점검에서 선택한 칸과 해당 예시를 함께 연다.
  const part=reveal && match?.dataset.vpField;
  const tab=part && root.querySelector('[data-vp-part="'+part+'"][aria-pressed="false"]');
  if(tab && !tab.matches(":disabled")) {
    tab.click();
    requestAnimationFrame(()=>focusField(root,selector,false));
    return;
  }
  const target=match?.disabled?match.closest("label"):match;
  if(!target)return;
  const fields=Array.from(target.querySelectorAll('input:not([type=checkbox],[type=hidden],[hidden],:disabled),textarea:enabled,select:enabled'));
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

// 회차별 판정은 제출 전 확인과 같은 결과를 쓴다. 빈 기본 행은 집계하지 않는다.
export function ProjectProgress({project:p,step,busy,groups}){
  const apply=step==="apply",report=step==="actual";
  const members=projectMembers(p);
  const rows=apply?[
    ["프로젝트명",p.title?.trim(),".vp-basic input"],
    ["담당교사",p.teacherId,".vp-basic select"],
    [p.previousMembers?.length?"2026 명단":"참여 학생",members.length,'[data-vp-guide="members"]',members.length+"명"],
  ]:fieldsOf(p,step).map(key=>[labels[key],p[key]?.trim() && !isFiller(p[key]),'[data-vp-field="'+key+'"]']);
  if(!apply){
    const slots=p[step];
    const filled=slots.length-groups.reduce((n,issue)=>n+issue.rows.length,0);
    rows.push([report?"실제 활동":"활동 계획",slots.length>0 && filled===slots.length,
      "[data-vp-sessions]",slots.length?filled+" / "+slots.length+"회":"미등록"]);
    if(report && p.type==="research"){
      const people=reportMembers(p),done=p.reflection ? people.length : people.filter(m=>p.reflections?.[m.sid]?.trim()).length;
      rows.push(["소감 및 느낀 점",people.length>0 && done===people.length,"[data-vp-thoughts]",done+" / "+people.length+"명"]);
    }
  }
  const count=rows.filter(([,done])=>done).length;
  return <div className="vp-progress">
    <div className="vp-head"><h3><ListChecks size={16} aria-hidden="true"/>{apply?"신청서":report?"보고서":"계획서"} 입력 현황</h3>
      <b>{count} / {rows.length}</b>
    </div>
    <progress value={count} max={rows.length} aria-label="작성한 항목 수"/>
    {rows.map(([label,done,selector,detail])=><button key={label} type="button" data-kdn-bare disabled={busy}
      data-filled={!!done} onClick={e=>focusTask(e.currentTarget.closest(".vp-editor"),selector)}>
      {done?<CircleCheck size={16} aria-label="작성"/>:<CircleDashed size={16} aria-label="미작성"/>}
      {label}<span>{detail}</span><ChevronRight size={15} aria-hidden="true"/>
    </button>)}
  </div>;
}

export function ProjectChecklist({groups,reviewing,project,step,goApply,dirty,busy,canReturn,rosterReady}){
  const [all,setAll]=useState(false);
  const id=useId();
  return <div className="vp-checklist" data-single={groups.length===1}>
    <div className="vp-head">
      <b><ClipboardCheck size={18}/>{reviewing?"검토":"제출"} 전 확인 <span>{groups.length}건</span></b>
      {groups.length>3 && <button type="button" className="vp-toggle" data-kdn-bare aria-expanded={all}
        aria-controls={id} onClick={()=>setAll(!all)}>{all?"접기":"모두 보기"}<ChevronDown size={16}/></button>}
    </div>
    <ul id={id}>{(all?groups:groups.slice(0,3)).map(issue=>{
      const {title,desc,selector,application,button}=taskFor(issue,project,step);
      const link=application && dirty && canReturn?"저장 후 신청서로":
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
