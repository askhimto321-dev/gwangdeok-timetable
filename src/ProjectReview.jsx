import React,{useId,useState} from "react";
import { ArrowUpRight, ChevronDown, ClipboardCheck, History } from "lucide-react";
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
function groupIssues(errors){
  const groups=new Map();
  for(const text of errors){
    const row=/^(\d+)회차 · /.exec(text);
    const key=row?row[1]:text;
    if(!groups.has(key)) groups.set(key,{key,row:row?.[1],messages:[]});
    groups.get(key).messages.push(row?text.slice(row[0].length):text);
  }
  return Array.from(groups.values());
}

function jumpToRow(event,row){
  const target=event.currentTarget.closest(".vp-editor").querySelector('[data-vp-row="'+row+'"]');
  if(!target)return;
  const reduce=matchMedia("(prefers-reduced-motion: reduce)").matches;
  target.scrollIntoView({block:"center",behavior:reduce?"instant":"smooth"});
  const fields=Array.from(target.querySelectorAll('input:not([type=checkbox]),textarea'));
  const focus=fields.find(f=>!f.value.trim()) || fields[0];
  focus?.focus({preventScroll:true});
}

export function ProjectChecklist({errors,reviewing}){
  const [all,setAll]=useState(false);
  const groups=groupIssues(errors);
  const id=useId();
  return <div className="vp-checklist">
    <div className="vp-head">
      <b><ClipboardCheck size={18}/>{reviewing?"검토":"제출"} 전 확인 <span>{errors.length}건</span></b>
      {groups.length>3 && <button type="button" className="vp-toggle" data-kdn-bare aria-expanded={all}
        aria-controls={id} onClick={()=>setAll(!all)}>{all?"접기":"모두 보기"}<ChevronDown size={16}/></button>}
    </div>
    <ul id={id}>{(all?groups:groups.slice(0,3)).map(({key,row,messages})=><li key={key}>
      {row?<button type="button" data-kdn-bare onClick={e=>jumpToRow(e,row)}>
        <b>{row}회차<ArrowUpRight size={15}/></b>
        <span>{messages.join(" ")}</span>
      </button>:<span>{messages[0]}</span>}
    </li>)}</ul>
  </div>;
}
