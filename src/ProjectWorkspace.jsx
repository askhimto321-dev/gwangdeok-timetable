import React,{useEffect,useMemo,useRef,useState} from "react";
import { createPortal } from "react-dom";
import { ArrowLeft, ArrowRight, Camera, Check, ChevronDown, ChevronRight, CircleAlert, ClipboardList, Compass, Eye, FileText, FolderOpen, ListFilter, ListOrdered, PanelRightClose, PanelRightOpen, Plus, RefreshCw, Save, Search, Settings2, Undo2, X } from "lucide-react";
import { getUiMode, isNewUi } from "./uiMode.js";
import { WORK_YEAR } from "./schoolYear.js";
import { actionLabels, blankProject, canAct, creditLimit, inReview, projectIssues, statusLabels } from "./projectFlow.js";
import { practice,projectCall,projectSubmission,reportPhotos } from "./projectClient.js";
import { projectMembers,memberRole } from "./projectMembers.js";
import { projectTeacherView,teacherChoices } from "./projectTeacherView.js";
import ProjectDesk, {DeskActions,projectStep} from "./ProjectDesk.jsx";
import ProjectApplication from "./ProjectApplication.jsx";
import { ProjectHistory, ProjectChecklist, ProjectProgress, focusTask, groupIssues, taskFor } from "./ProjectReview.jsx";
import ProjectSettings from "./ProjectSettings.jsx";
import ProjectResults, { ProjectOutcome } from "./ProjectResults.jsx";
import ProjectNeis from "./ProjectNeis.jsx";
import { initialServiceReport } from "./serviceSources.js";
import { certificateAvailable, certificateHours } from "./serviceForms.js";
import { firstPart, hoursIssue, saveOp, sideOps, stageForm } from "./projectStages.js";
import ProjectCertificate from "./ProjectCertificate.jsx";
import ProjectForms from "./ProjectForms.jsx";
import { StudentLedger } from "./StudentProjects.jsx";
import "./projectWorkspace.css";
import { ProjectHeading, ProjectPending, ProjectSteps } from "./ProjectFrame.jsx";
import { ProjectTour,ProjectFiles,projectOutput } from "./ProjectTools.jsx";
import "./projectProgress.css";
import "./projectTone.css";

const nextStep=p=>["planned","reportReturned","reportSubmitted","reviewed","approved"].includes(p.status)?"actual":"plan";
const theme=p=>p.type==="service"?"프봉":"학주프";

function OtherTasks({switcher}){
  const [expanded,setExpanded]=useState(false);
  const menu=useRef(null),trigger=useRef(null);
  const id=React.useId();
  useEffect(()=>{
    if(!expanded)return;
    const close=e=>{if(!menu.current?.contains(e.target))setExpanded(false);};
    document.addEventListener("pointerdown",close);
    document.addEventListener("focusin",close);
    return ()=>{
      document.removeEventListener("pointerdown",close);
      document.removeEventListener("focusin",close);
    };
  },[expanded]);
  if(!switcher) return null;
  return <div className="vp-other" ref={menu} onKeyDown={e=>{
    if(expanded && e.key==="Escape"){e.stopPropagation();setExpanded(false);trigger.current?.focus();}
  }}>
    <button type="button" data-kdn-bare ref={trigger} className="vp-btn vp-switch-toggle" aria-expanded={expanded}
      aria-controls={id} onClick={()=>setExpanded(!expanded)}>
      다른 업무<ChevronDown size={15} aria-hidden="true"/>
    </button>
    <div id={id} className="vp-other-tasks" onClick={e=>{if(e.target.closest("button"))setExpanded(false);}}>{switcher}</div>
  </div>;
}

function DeskList({data,selected,open,create,disabled,picker}){
  const [q,setQ]=useState(""),[filter,setFilter]=useState("all");
  const [expanded,setExpanded]=useState(false);
  const rail=useRef(null),toggle=useRef(null);
  const id=React.useId();
  useEffect(()=>{
    if(!picker || !expanded)return;
    const outside=e=>{if(!rail.current?.contains(e.target))setExpanded(false);};
    document.addEventListener("pointerdown",outside);
    document.addEventListener("focusin",outside);
    return ()=>{
      document.removeEventListener("pointerdown",outside);
      document.removeEventListener("focusin",outside);
    };
  },[picker,expanded]);
  const title=data.actor.reviewer?"프로젝트":data.viewOnly?"담당 프로젝트":"내 프로젝트";
  const rows=data.projects.filter(p=>(filter==="mine"?p.teacherId===data.actor.id:filter==="pending"?inReview(p):filter==="all"||p.type===filter) &&
    [p.title,p.teacherName,...projectMembers(p).flatMap(m=>[m.sid,m.name])].some(v=>v.toLowerCase().includes(q.trim().toLowerCase())));
  const createButton=<button className="vp-btn small primary" type="button" data-kdn-bare data-vp-guide="create" disabled={disabled} onClick={()=>{if(create())setExpanded(false);}}><Plus size={17}/>새 신청</button>;
  return <aside className="vp-rail" data-expanded={expanded} ref={rail} onKeyDown={e=>{
    if(expanded && e.key==="Escape"){setExpanded(false);toggle.current?.focus();}
  }}>
    <div className="vp-head"><h3>{title} <span>{data.projects.length}</span></h3>
      <button type="button" data-kdn-bare className="vp-toggle vp-list-toggle" aria-expanded={expanded} aria-controls={id} ref={toggle} onClick={()=>setExpanded(!expanded)}>
        {title} 목록 <span>{data.projects.length}</span><ChevronDown size={16}/>
      </button>
      {!data.viewOnly && !picker && createButton}</div>
    <div className="vp-pick-body" id={id}>
    <label className="vp-search"><Search size={16}/><input aria-label="프로젝트 검색" placeholder={data.actor.reviewer?"프로젝트·교사·학생 검색":"프로젝트·학생 검색"} type="search" value={q} onChange={e=>setQ(e.target.value)}/></label>
    <div className="vp-filter"><ListFilter size={17}/><select aria-label="목록 필터" value={filter} onChange={e=>setFilter(e.target.value)}>
      <option value="all">전체 유형</option>{data.actor.reviewer && data.actor.teacher && <option value="mine">내 담당</option>}
      <option value="service">프로젝트 봉사활동</option><option value="research">학생주도성프로젝트</option>
      <option value="pending">검토 대기</option>
    </select></div>
    <div className="vp-choices">{rows.map(p=><button type="button" data-kdn-bare key={p.id} disabled={disabled} className={p.type} data-status={p.status} aria-pressed={selected===p.id} onClick={()=>{if(open(p,projectStep(p)))setExpanded(false);}}>
      <span><em className={p.type}>{theme(p)}</em> <small>{statusLabels[p.status]}</small></span>
      <b>{p.title}</b><span className="vp-owner">{p.teacherName} · {p.previousMembers?.length?"2026 명단 ":""}{projectMembers(p).length}명
</span>
    </button>)}{!rows.length && <div className="vp-no-projects">
      <FolderOpen size={24}/><p>{data.projects.length?"검색 결과가 없습니다.":"아직 등록한 프로젝트가 없습니다."}</p>
      {(q || filter!=="all") && <button type="button" data-kdn-bare className="vp-btn small" onClick={()=>{setQ("");setFilter("all");}}><X size={15}/>검색 초기화</button>}
    </div>}</div>
    {!data.viewOnly && picker && createButton}
    </div>
  </aside>;
}

// 저장하지 않고 넘어갈 수 있는 이웃 탭. 같은 초안을 나눠 쓰는 탭끼리만 잇는다.
const nextStage={overview:["schedule","회차별 활동"],schedule:["proof","확인·제출"],attendance:["final","최종 보고서"]};
const prevStage={schedule:"overview",proof:"schedule",final:"attendance"};

function SideActions({p,op,data,dirty,busy,run,open}) {
  const able=canAct(p,op,data.actor),issue=op==="saveCredits"?hoursIssue(p):"";
  const blank=op==="saveCredits" && !Object.keys(p.credits || {}).length;
  return <div className="vp-commit"><div className="vp-actions">
    {issue?<span className="vp-note" role="alert">{issue}</span>:!able && op==="saveCredits" && p.status==="approved" &&
      <span className="vp-note">확정 뒤에는 검토 담당자가 수정합니다.</span>}
    {able && <button type="button" data-kdn-bare className="vp-btn primary" disabled={busy||!!issue||!dirty&&!blank}
      onClick={()=>run(op,blank?{project:{...p,credits:Object.fromEntries(p.members.map(m=>[m.sid,creditLimit(p,m.sid)]))}}:{})}>
      <Save size={16}/>{actionLabels[op]}</button>}
    {p.status==="approved" && <button type="button" data-kdn-bare className="vp-btn" disabled={busy} onClick={()=>open(p,"results")}>결과 확인 <ChevronRight size={15}/></button>}
  </div></div>;
}

function Actions({p,step,data,checks,dirty,busy,run,open,wide,folded,setFolded,panelId,stage,goStage,joined}){
  const [reason,setReason]=useState(""),[note,setNote]=useState("");
  const [tried,setTried]=useState(false);
  const able=op=>canAct(p,op,data.actor);
  const plan=step==="plan", apply=step==="apply";
  const submit=apply?"apply":plan?"submitPlan":"submitReport";
  const errors=projectIssues(p,step,checks);
  const pristine=apply && !p.id && !dirty;
  const editable=able(submit);
  const reviewOp=plan?"acceptPlan":p.status==="reviewed"?"approve":"review";
  const reviewing=!apply && able(reviewOp);
  const reviewText=reviewOp!=="approve"?actionLabels[reviewOp]:p.type==="service"?"봉추위 심의 후 확정":"학주프 실적 확정";
  const send=(op,label)=>{
    if (op==="approve" && !window.confirm(p.type==="service"?"봉사활동추진위원회 심의를 마쳤나요? 확정하면 실제 참여자의 봉사시간에 반영됩니다.":"검토를 마치고 학주프 실적을 확정할까요? 봉사시간은 반영되지 않습니다.")) return;
    run(op,{note:label||""});
  };
  const tone=op=>op==="withdraw"?"danger":"ask";
  const cancelOp=plan?"cancelPlan":"cancelReport";
  const recall=()=>{
    if(window.confirm((plan?"계획서":"보고서")+" 제출을 취소할까요? 고친 뒤 다시 제출할 수 있습니다."))run(cancelOp,{note:""});
  };
  const refuse=op=><button key={op} type="button" data-kdn-bare className={"vp-btn "+tone(op)} disabled={busy||dirty} onClick={()=>setReason(op)}>{actionLabels[op]}</button>;
  const check=(!pristine || tried) && (editable || reviewing) && errors.length>0;
  const pending=!editable && !reviewing && inReview(p);
  const review=useRef(null);
  const canReturn=editable && !apply;
  const writing=editable && stage;
  const groups=groupIssues(errors);
  const reveal=()=>{
    setFolded(false);
    requestAnimationFrame(()=>{
      const el=review.current;
      if(!el)return;
      el.focus({preventScroll:true});
      if(wide)el.scrollTop=0;
      el.scrollIntoView({block:wide?"nearest":"center"});
    });
  };
  // 단추를 잠가 두면 이유를 알 수 없다. 고칠 항목이 있으면 누를 때 그 목록을 보여 준다.
  const attempt=op=>{
    if(!errors.length)return send(op);
    setTried(true);
    reveal();
  };
  const first=tried && check && taskFor(groups[0],p,step);
  const goApply=async(selector='[data-vp-guide="members"]')=>{
    if(dirty && canReturn){
      await run(plan?"savePlan":"saveReport",{},undefined,selector);
    }else open(p,"apply",selector);
  };
  return <>
    {(wide || check || pending || !!p.history.length) && <section className="vp-stack vp-review" ref={review} tabIndex={-1}
      hidden={wide && folded} id={panelId} aria-label="진행 상황 및 점검">
      {wide && <ProjectProgress project={p} step={step} busy={busy} groups={groups}/>}
      {check && <ProjectChecklist project={p} {...{groups,reviewing,step,goApply,dirty,busy,canReturn}} rosterReady={!!data.roster.length}/>}
      {wide && !pristine && !errors.length && (editable || reviewing) && <p className="vp-check-ok">
        <Check size={16}/>{apply && data.prepare && !p.members.length?"신청 초안 저장 가능":"자동 점검 통과"}
      </p>}
      {pending && <p className="vp-note">교육과정부 검토 중</p>}
      <ProjectHistory records={p.history}/>
    </section>}
    <div className="vp-commit">
    {reason?<div className="vp-stack"><label className="vp-field"><span>{actionLabels[reason]} 사유</span><textarea autoFocus rows={2} maxLength={600} value={note} disabled={busy} onChange={e=>setNote(e.target.value)}/></label>
      <div className="vp-actions"><button className="vp-btn" data-kdn-bare disabled={busy} onClick={()=>{setNote("");setReason("");}}>취소</button>
        <button className={"vp-btn "+tone(reason)} data-kdn-bare disabled={!note.trim()||busy} onClick={()=>send(reason,note)}>{actionLabels[reason]} 확인</button></div></div>:
    <>
    {first && <p className="vp-blocked" role="alert"><CircleAlert size={16} aria-hidden="true"/>
      <span><b>{first.title}</b> {first.desc}{groups.length>1 && " 외 "+(groups.length-1)+"건"}</span></p>}
    <div className="vp-actions">
      {check && <button type="button" data-kdn-bare className="vp-toggle vp-summary" onClick={reveal} aria-controls={panelId}>
        {reviewing?"검토":"제출"} 전 확인 {groups.length}건{wide?<ChevronRight size={16}/>:<ChevronDown size={16}/>}</button>}
      {pristine && !tried && <span className="vp-note">{data.viewOnly?"전체 관리에서 프로젝트를 신청할 수 있습니다.":data.prepare?"프로젝트명과 담당교사를 입력하세요.":"프로젝트명 · 참여 학생 필수"}</span>}
      {apply && able("withdraw") && refuse("withdraw")}
      {!apply && able(cancelOp) && <button type="button" data-kdn-bare className="vp-btn recall" disabled={busy||dirty} onClick={recall}><Undo2 size={16} aria-hidden="true"/>제출 취소</button>}
      {(plan || reviewing) && able("returnPlan") && refuse("returnPlan")}
      {reviewing && !plan && refuse("returnReport")}
      {reviewing && <button type="button" data-kdn-bare className="vp-btn primary" disabled={busy} onClick={()=>attempt(reviewOp)}><Check size={16}/>{reviewText}</button>}
      {writing && !joined && prevStage[stage] && <button type="button" className="vp-btn" data-kdn-bare disabled={busy}
        onClick={()=>goStage(prevStage[stage])}><ArrowLeft size={16}/>이전</button>}
      {!apply && editable && <button type="button" className="vp-btn" data-kdn-bare disabled={busy||!dirty} onClick={()=>send(plan?"savePlan":"saveReport")}><Save size={16}/>임시 저장</button>}
      {writing && nextStage[stage] && <button type="button" className="vp-btn primary" data-kdn-bare disabled={busy}
        onClick={()=>goStage(nextStage[stage][0])}>다음: {nextStage[stage][1]}<ArrowRight size={16}/></button>}
      {editable && !(writing && nextStage[stage]) && (!apply || dirty || !p.id) && <button className="vp-btn primary" data-kdn-bare disabled={busy} onClick={()=>attempt(submit)}>
        {apply?(data.prepare&&!p.members.length?"신청 초안 저장":p.id&&p.status!=="draft"?"신청 수정":"신청 등록"):actionLabels[submit]}<ArrowRight size={16}/></button>}
      {apply && p.id && !dirty && <button data-kdn-bare className="vp-btn primary" onClick={()=>open(p,"plan")}>계획서로 <ChevronRight size={15}/></button>}
      {plan && p.id && nextStep(p)==="actual" && <button data-kdn-bare className="vp-btn primary" onClick={()=>open(p,"actual")}>보고서로 <ChevronRight size={15}/></button>}
    </div></>}
      {step==="actual" && p.status==="approved" && <button data-kdn-bare className="vp-btn primary" onClick={()=>open(p,"results")}>결과 확인 <ChevronRight size={15}/></button>}
    </div>
  </>;
}

export default function ProjectWorkspace({onDirty,switcher,slot=null,mode=WORK_YEAR<2027?"practice":"live"}){
  const preview=mode==="practice",prepare=mode==="prepare";
  const [tour,setTour]=useState(false);
  const [certificate,setCertificate]=useState(null);
  const practiceRef=useRef(null), guard=useRef(false),ticket=useRef(0);
  if(preview&&!practiceRef.current) practiceRef.current=practice();
  const [source,setSource]=useState(null),[draft,setP]=useState(null),[step,setStep]=useState("apply");
  const [planStage,setPlanStage]=useState(null);
  const [planWhole,setPlanWhole]=useState(false);
  const [teacherId,setTeacherId]=useState(null);
  const choices=useMemo(()=>teacherChoices(source),[source]);
  const data=useMemo(()=>projectTeacherView(source,teacherId),[source,teacherId]);
  const [overview,setOverview]=useState(true),[filters,setFilters]=useState({});
  const [role,setRole]=useState(preview?"teacher":"reviewer"),[saving,setBusy]=useState(false),[dirty,setDirty]=useState(false);
  const [error,setError]=useState(""),[notice,setNotice]=useState(""),[settings,setSettings]=useState(false);
  const [converting,setConverting]=useState(false),[photoError,setPhotoError]=useState("");
  const [retry,refreshPhotos]=React.useReducer(n=>n+1,0);
  const [pending,setPending]=useState(null);
  const busy=saving || converting || !!pending;
  const side=step==="actual" && sideOps[planStage];
  const p=useMemo(()=>step==="actual" && !side && draft && !dirty && canAct(draft,"submitReport",data?.actor)
    ? initialServiceReport(draft) : draft,[draft,step,side,dirty,data?.actor]);
  const awaiting=step==="actual" && !side && !!p?.photoCount && !Array.isArray(p.photos);
  const top=useRef(null);
  const panelId=React.useId();
  const [wide,setWide]=useState(false),[reviewFold,setReviewFold]=useState({});
  // 일정표는 가로를 모두 쓰고, 신청과 검토는 점검 목록을 먼저 보여 준다.
  const folded=reviewFold[step] ?? (step!=="apply" && !data?.actor.reviewer);
  const setFolded=value=>setReviewFold(prev=>({...prev,[step]:value}));
  const office=!!data && !data.actor.student && ["light-new","dark"].includes(getUiMode());
  // 메뉴 접기와 큰 글자 설정으로 바뀌는 실제 편집 폭을 기준으로 배치한다.
  React.useLayoutEffect(()=>{
    if(!office || !top.current || typeof ResizeObserver==="undefined"){setWide(false);return;}
    const el=top.current;
    const update=()=>setWide(el.clientWidth>=940);
    update();
    const observer=new ResizeObserver(update);
    observer.observe(el);
    return ()=>observer.disconnect();
  },[office]);
  const [editorVersion,resetEditor]=React.useReducer(n=>n+1,0);
  const fresh=d=>({...blankProject(d.year),teacherId:d.actor.teacher?d.actor.id:"",teacherName:d.actor.teacher?d.actor.name:""});
  useEffect(()=>{onDirty?.(dirty||converting||!!pending);if(!dirty && !converting && !pending) return;
    const prevent=e=>{e.preventDefault();e.returnValue="";};
    window.addEventListener("beforeunload",prevent);
    return ()=>{onDirty?.(false);window.removeEventListener("beforeunload",prevent);};
  },[dirty,converting,pending,onDirty]);
  useEffect(()=>{
    setPhotoError("");
    if(!awaiting || settings || data?.actor.student)return;
    let active=true;
    const {id,revision}=p;
    reportPhotos(p,{prepare,preview}).then(photos=>{
      if(active)setP(cur=>cur?.id===id && cur.revision===revision?{...cur,photos}:cur);
    }).catch(e=>{if(active)setPhotoError(e.message || "사진을 불러오지 못했습니다.");});
    return ()=>{active=false;};
  },[awaiting,p?.id,p?.revision,step,prepare,preview,settings,role,retry,editorVersion]);
  const leave=()=>!converting && !pending && !guard.current && (!dirty || window.confirm("아직 저장하지 않은 입력이 있습니다. 입력을 취소하고 이동할까요?"));
  function open(item,where=step,focus){
    if(!leave()) return;
    setPlanStage(null);
    setOverview(where==="overview");
    resetEditor();setDirty(false);setP(item||fresh(data));setSettings(false);setStep(where==="overview"?"apply":where);setNotice("");setError("");
    if(focus)requestAnimationFrame(()=>focusTask(top.current,focus));
    else if (overview || where==="overview" || step==="results" || matchMedia("(max-width:760px)").matches || top.current?.getBoundingClientRect().top < 0)
      requestAnimationFrame(()=>top.current?.querySelector(".vp-panel")?.scrollIntoView({block:"start",behavior:matchMedia("(prefers-reduced-motion: reduce)").matches?"instant":"smooth"}));
    return true;
  }
  async function run(op,extra={},as=role,focus,resume=null){
    if(converting || guard.current || (pending && !resume) || op==="list"&&!leave()) return;
    if(data?.teacherView && op!=="list" && !canAct(p,op,data.actor))return;
    const priorCount=op==="apply" && data.projects.find(old=>old.id===p.id)?.previousMembers?.length;
    if(!resume && priorCount && !p.members.length && !p.previousMembers?.length &&
      !window.confirm("기존 2026학년도 명단 "+priorCount+"명을 모두 제외하고 빈 명단으로 저장할까요?"))return;
    const replacing=priorCount && p.members.length>0 ? priorCount : 0;
    if(!resume && replacing && !window.confirm("기존 2026학년도 명단 "+replacing+"명을 새 명단 "+p.members.length+"명으로 전환할까요? 새 학번과 대표·부대표를 확인하세요."))return;
    const token=++ticket.current;
    guard.current=true;setBusy(true);setError("");setNotice("");
    let send=resume?.send;
    const checking=resume && !resume.retry;
    try{
      const body={op,...(replacing?{confirmNewRoster:true}:{}),...(op!=="list" && op!=="rules"?{project:p}:{}),...extra};
      if(body.project && !["saveReport","submitReport"].includes(op)){
        const {photos,...record}=body.project;
        body.project=record;
      }
      if(!preview && op!=="list" && !send)send=projectSubmission(body,{prepare});
      const d=preview?practiceRef.current(body,as):send?await send(!!checking):await projectCall(body,{prepare});
      if(ticket.current!==token) return;
      if(checking && !d.recorded){
        setPending({...resume,retry:true});
        return;
      }
      setPending(null);
      const reset=as!==role || (teacherId!==null && !d.actor.reviewer);
      if(reset){setOverview(true);setFilters({});setTeacherId(null);}
      setSource(d);setRole(as);setDirty(false);setSettings(false);
      if(d.actor.student) return;
      const shown=projectTeacherView(d,reset?null:teacherId);
      const saved=shown.projects.find(v=>v.id===(op==="list"||op==="rules"?p?.id:d.savedId)) || shown.projects[0] || fresh(shown);
      const keepPhotos=["saveReport","submitReport"].includes(op) && saved.id===p.id && saved.photoCount && saved.photoCount===p.photos?.length;
      setP(keepPhotos?{...saved,photos:p.photos}:saved);
      if(op==="list") resetEditor();
      if(op==="apply" || op==="list") setPlanStage(null);
      if(op==="submitPlan") setPlanStage("proof");
      if(op==="acceptPlan") setPlanStage(null);
      if(op==="apply") setStep("plan");
      // 검토자는 승인한 계획에 머문다. 보고서 작성은 담당교사 몫이라 자기 프로젝트일 때만 넘어간다.
      if(op==="acceptPlan" && saved.teacherId===d.actor.id) setStep("actual");
      if(op==="approve") setStep("results");
      if(op==="list" && (role==="student" || p?.id!==saved.id)) setStep("apply");
      if(op!=="list"){
        const label=op==="rules"?"일정 설정 저장":op==="apply" && saved.status==="draft"?"신청 초안 저장":actionLabels[op];
        setNotice((preview?"연습 · ":"")+(op==="review" || op==="approve"?label:label+" 완료")+(d.recorded?" · 저장 기록 확인됨":""));
        if(focus){
          setStep("apply");
          requestAnimationFrame(()=>focusTask(top.current,focus));
        }else top.current?.scrollIntoView({block:"start"});
      }
      return saved;
    } catch(e){
      if(ticket.current!==token)return;
      if(send && e.unconfirmed)setPending({op,send,focus,retry:false});
      else{
        if(!checking)setPending(null);
        setError(e.message||"요청을 처리하지 못했습니다.");
      }
      top.current?.scrollIntoView({block:"start"});
    }
    finally{if(ticket.current===token){guard.current=false;setBusy(false);}}
  }
  useEffect(()=>{run("list");return ()=>{ticket.current++;guard.current=false;};},[]);
  function openCertificate(record,format="hwp"){
    const project=data.projects.find(x=>x.id===record.id);
    if(!project || project.revision!==record.revision || busy || dirty || data.actor.student ||
      !certificateAvailable(project))return;
    setCertificate({project:{...project,preview},format});
  }
  // 확정 뒤 관리자가 고친 인정 시간은 확인서뿐 아니라 확정 기록에도 남긴다.
  async function saveCertificateHours(credits){
    const {id,revision}=certificate.project;
    const project=data.projects.find(x=>x.id===id && x.revision===revision);
    const saved=project && await run("saveCredits",{project:{...project,credits}});
    // 저장하지 못한 까닭은 화면 위쪽 안내에 나오므로 가리고 있는 창을 닫는다.
    setCertificate(saved ? {...certificate,project:{...saved,preview}} : null);
    if(!project)setError("다른 사람이 먼저 고쳤습니다. 새로고침한 뒤 다시 여세요.");
  }
  if(!data) return <ProjectPending mode={mode} switcher={switcher} error={error} onRetry={()=>run("list")}/>;
  const change=project=>{setP(project);setDirty(true);setError("");setNotice("");};
  const instructor=data.actor;
  const editor=step==="apply"?"apply":step==="plan"?"submitPlan":side || "submitReport";
  const selected=data.projects.find(v=>v.id===p?.id);
  const teacherTarget=(!overview && selected?.teacherId) || choices[0]?.id || "";
  function switchView(id,stage){
    if(!source.actor.reviewer || source.actor.student || busy || id===teacherId)return;
    const next=projectTeacherView(source,id);
    const current=!overview && next.projects.find(item=>item.id===p?.id);
    const target=current || next.projects[0] || fresh(next);
    if(open(target,id===null?"overview":stage || (current?step:"apply")))setTeacherId(id);
  }
  function showSettings(){
    if(!leave())return;
    setDirty(false);setP(selected||fresh(data));setSettings(true);setError("");setNotice("");
  }
  const formReady=step==="apply" || p?.id && (step==="plan" || nextStep(p)==="actual" || (p.status==="withdrawn" && (p.actual.length>0 || !!p.photoCount || p.result || p.reflection)));
  const waiting=data.projects.filter(inReview).length;
  const upNext=data.projects.find(x=>inReview(x) && x.id!==p?.id);
  const canReviewNow=!!p && inReview(p);
  const deskList=<DeskList key={teacherId} data={data} selected={p?.id} open={open} disabled={busy} create={()=>open(null,"apply")} picker={wide}/>;
  const practiceRole=preview && <div className="vp-practice">
    <b title="페이지를 닫으면 연습 기록이 사라집니다.">2027 가상 자료</b>
    <select aria-label="미리보기 권한" disabled={busy} value={role} onChange={e=>run("list",{},e.target.value)}>
      <option value="reviewer">교육과정부·관리자</option><option value="teacher">담당교사</option><option value="student">학생 본인</option>
    </select>

  </div>;
  // PC에서는 누구의 자료를 보는지를 봉사활동 제목 줄에 두어 작성 칸을 위로 올린다.
  const who=<>{practiceRole}
    {!prepare && !preview && <span>{source.actor.name} · {source.actor.admin?"관리자":source.actor.reviewer?"검토 담당":"담당교사"}</span>}</>;
  const heading=slot && createPortal(<div className="vp vph-who">{prepare && <strong className="vp-real">관리자 · 실제 저장</strong>}{who}</div>,slot);
  if(instructor.student) return <div className="vp vp-stack" ref={top}>{heading}
    {(!slot || switcher) && <div className="vp-head">{!slot && practiceRole}{switcher}</div>}<StudentLedger data={data}/></div>;
  const guidedPlan=step==="plan" && p.type==="service" && formReady && isNewUi();
  const writable=canAct(p,editor,instructor);
  const currentStage=planStage ?? (step==="actual" ? firstPart(p.type,writable) : writable ? "overview" : "proof");
  const joined=guidedPlan && planWhole && currentStage!=="proof";
  const paper=formReady && stageForm(step,currentStage);
  const goStage=value=>{
    setPlanStage(value);
    requestAnimationFrame(()=>{
      if(guidedPlan && planWhole && value!=="proof"){
        const block=top.current?.querySelector(value==="schedule" ? "[data-vp-sessions]" : ".vpw.service");
        if(block) {block.scrollIntoView({block:"start"});return;}
      }
      const el=top.current?.querySelector(".vp-panel");
      if(el?.getBoundingClientRect().top<0)el.scrollIntoView({block:"start"});
    });
  };
  // 같은 초안을 쓰는 탭끼리는 입력을 유지하고, 따로 저장하는 탭으로 갈 때만 저장 여부를 묻는다.
  const goStep=(key,part)=>{
    if(overview)switchView(teacherTarget,key);
    else if(key===step && (!dirty || saveOp(key,part)===saveOp(step,currentStage)))goStage(part);
    else if(open(selected,key) && part)setPlanStage(part);
  };
  const compact=!!slot && wide && !overview && !settings;
  const files=<ProjectFiles menu={wide && step!=="results"} form={paper || undefined} onCertificate={openCertificate} key={[step,currentStage,p.id,p.revision,p.type,role].join("-")} data={data} project={p} step={step} dirty={dirty||converting} preview={preview} saving={saving}
    outcome={step==="results"?item=><ProjectOutcome key={item.id} project={item}/>:null}/>;
  const teacherScope=data.teacherView && <div className="vp-teacher-scope">
    <label>담당교사
      <select value={teacherId} disabled={busy || !choices.length} onChange={e=>switchView(e.target.value)}>
        {!choices.some(t=>t.id===teacherId) && <option value={teacherId}>담당 프로젝트 없음</option>}
        {choices.map(t=><option key={t.id} value={t.id}>{t.name}{t.own?" (나)":""}{choices.some(x=>x.id!==t.id && x.name===t.name)?" · "+t.id:""}</option>)}
      </select>
    </label>
    {data.viewOnly && <strong><Eye size={16} aria-hidden="true"/>조회 전용</strong>}
  </div>;
  const tools=<div className="vp-actions">
    {!settings && <button type="button" data-kdn-bare className="vp-btn vp-start" title="둘러보기" aria-label="둘러보기" disabled={busy} onClick={()=>setTour(true)}><Compass size={17}/>{overview && <span>둘러보기</span>}</button>}
    {instructor.reviewer && !settings && <button type="button" data-kdn-bare data-vp-guide="settings" className="vp-btn" title="일정·권한 설정" aria-label="일정·권한 설정" disabled={busy} onClick={showSettings}><Settings2 size={16}/>{!compact && "일정·권한 설정"}</button>}
    <button type="button" className="vp-btn" data-kdn-bare disabled={busy} onClick={()=>run("list")} aria-label="새로고침" title="새로고침"><RefreshCw className={saving?"spin":undefined} size={16}/></button>
    <OtherTasks switcher={switcher}/>
    {overview && !settings && <DeskActions data={data} open={open} busy={busy}/>}
  </div>;
  return <div className="vp vp-office" data-review={!!instructor.reviewer} data-wide={wide} ref={top} aria-busy={saving||converting}>
    {certificate && <ProjectCertificate {...certificate} close={()=>setCertificate(null)}
      hours={certificateHours(certificate.project,data.actor)} saveHours={saveCertificateHours}
      onOutput={(format,settings)=>projectOutput(certificate.project,"certificate",format,{prepare,certificate:{...settings,review:certificate.project.status!=="approved"}})}/>}
    {heading}
    {tour && <ProjectTour root={top} close={()=>setTour(false)} prepare={prepare}/>}
    <div className="vp-panel">
      {!compact && <div className="vp-band">
        <ProjectHeading mode={mode} year={data.year} real={!slot && prepare} scope={overview && !settings?(instructor.reviewer?"전체 프로젝트":"내 프로젝트"):null}>
          {!slot && who}{teacherScope}
        </ProjectHeading>
        {tools}
      </div>}
      {!settings && (source.actor.reviewer || !overview) && <div className="vp-path" data-compact={compact || undefined}>
        {source.actor.reviewer && (!compact || data.teacherView) && <div className="vp-perspective" role="group" aria-label="프로젝트 업무 화면" data-vp-guide="perspective">
          <button type="button" data-kdn-bare disabled={busy} aria-pressed={!data.teacherView} onClick={()=>switchView(null)}>
            <ClipboardList size={17} aria-hidden="true"/>전체 관리
          </button>
          <button type="button" data-kdn-bare disabled={busy} aria-pressed={!!data.teacherView} onClick={()=>switchView(teacherTarget)}>
            <ListOrdered size={17} aria-hidden="true"/>담당교사 단계
          </button>
        </div>}
        {compact && teacherScope}
        {!overview && !data.teacherView && <button type="button" className="vp-btn vpd-back" data-kdn-bare disabled={busy} onClick={()=>open(selected,"overview")}><ArrowLeft size={16}/>목록</button>}
        <ProjectSteps project={overview?{}:p} step={overview?null:step} data={data}
          split={isNewUi()} stage={overview ? undefined : currentStage} go={goStep}
          waiting={!overview && instructor.reviewer?waiting:0} busy={busy}/>
        {wide && !overview && step!=="results" && deskList}
        {compact && tools}
      </div>}
    </div>
    {notice && <div role="status" className="vp-good">{notice}
      {!overview && !settings && instructor.reviewer && upNext && upNext.id!==p?.id && !canReviewNow &&
        <button type="button" className="vp-btn small" data-kdn-bare disabled={busy} onClick={()=>open(upNext,projectStep(upNext))}>
          다음 검토: {upNext.title}{waiting>1?" 외 "+(waiting-1)+"건":""}<ChevronRight size={15} aria-hidden="true"/></button>}
    </div>}
    {error && <div className="vp-warn" role="alert">{error}</div>}
    {pending && <div className="vp-warn vp-head" role="alert">
      <span>{pending.retry?"아직 저장 기록이 없습니다. 같은 요청 번호로 다시 보낼 수 있습니다.":"저장 응답을 받지 못했습니다. 입력한 내용은 이 창에 남아 있습니다."}</span>
      <div className="vp-actions">
        <button type="button" className="vp-btn" data-kdn-bare disabled={saving} onClick={()=>{
          if(window.confirm("처음 보낸 요청이 이미 저장됐을 수 있습니다. 저장 여부 확인을 중단하고 입력 화면으로 돌아갈까요?")){setPending(null);setError("");}
        }}>확인 중단</button>
        <button type="button" className="vp-btn primary" data-kdn-bare disabled={saving}
          onClick={()=>run(pending.op,{},role,pending.focus,pending)}>
          {saving?"처리 중":pending.retry?"같은 요청 다시 보내기":"저장 여부 확인"}
        </button>
      </div>
    </div>}
    {settings?<ProjectSettings data={data} busy={busy} saving={saving} onDirty={setDirty} onClose={()=>{setDirty(false);setSettings(false);}} onSave={rules=>run("rules",{rules,rulesRevision:data.rulesRevision})}/>:overview?
        <ProjectDesk data={data} busy={busy} open={open} filters={filters} setFilters={setFilters}/>:<>
      {step==="results"?<div className="vp-results">
        <div className="vp-result-files">{files}</div>
        <ProjectResults data={data} onOpen={open} onDocument={openCertificate}/>
        {instructor.reviewer && !prepare && <ProjectNeis data={data}/>}
      </div>:<div className="vp-desk">
        {!wide && deskList}
        <div className="vp-stack vp-editor" key={[editorVersion,step,p.id,p.revision,role].join("-")}>
          <div className="vp-sheet-top">
            <header className="vp-head vp-project-title">
              <div><span className={"vp-kind "+p.type}>{theme(p)}</span><h3>{p.id?p.title:"새 프로젝트 신청"}</h3></div>
              <div className="vp-meta">
                {step==="actual" && paper==="report" && (writable || p.photoCount>0) &&
                  <button type="button" data-kdn-bare className="vp-btn vp-photos-link" onClick={()=>focusTask(top.current,"[data-vp-photos]")}>
                    <Camera size={16}/>{p.photoCount?"사진 "+p.photoCount+"장":"활동 사진"}</button>}
                {step!=="apply" && p.id && <span>{p.teacherName} 선생님</span>}
                {step!=="apply" && !!projectMembers(p).length && <details>
                  <summary>{p.previousMembers?.length?"2026 명단":"참여"} {projectMembers(p).length}명</summary>
                  <ul>{projectMembers(p).map(m=><li key={m.sid}>{m.sid} {m.name} · {memberRole(p,m)}</li>)}</ul>
                </details>}
                {dirty?<strong>저장 전</strong>:p.id && <b data-status={p.status}>{statusLabels[p.status]}</b>}

                {wide && paper && files}
                {wide && formReady && !side && !(data.viewOnly && !p.id) && <button type="button" className="vp-btn vp-review-toggle" data-kdn-bare
                  aria-expanded={!folded} aria-controls={panelId} onClick={()=>setFolded(!folded)}>
                  {folded?<PanelRightOpen size={16}/>:<PanelRightClose size={16}/>}점검 {folded?"열기":"접기"}
                </button>}
              </div>
            </header>
            {!wide && paper && files}
          </div>
          {!!p.note && <div className="vp-warn">{p.status==="withdrawn"?"철회":"보완 요청"} · {p.note}</div>}
          {data.viewOnly && !p.id?<div className="vp-card vp-empty">
            <FolderOpen size={28}/><h3>담당 프로젝트가 없습니다.</h3>
            <button type="button" className="vp-btn primary" data-kdn-bare disabled={busy} onClick={()=>switchView(null)}>전체 관리로 돌아가기</button>
          </div>:formReady?<><fieldset className="vp-fieldset" disabled={busy}>
            {step==="apply"?<ProjectApplication data={data} project={p} onChange={change} readOnly={!writable}/>:
              <ProjectForms realProject={!preview} stage={currentStage} planWhole={joined} setPlanWhole={setPlanWhole} onReport={()=>goStep("actual","report")}
                autoFilled={p!==draft} data={data} project={p} field={step} onChange={change} readOnly={!writable} photoState={{awaiting,photoError,refreshPhotos,onBusy:setConverting}} showSettings={instructor.reviewer?showSettings:null}/>}
            </fieldset>
            {side ? <SideActions p={p} op={side} {...{data,dirty,busy,run,open}}/> : <Actions key={(p.id||"new")+step} p={p} step={step} data={data} checks={source} dirty={dirty} busy={busy||awaiting} run={run} open={open}
              {...{wide,folded,setFolded,panelId}} stage={joined?"schedule":guidedPlan || step==="actual"?currentStage:null} joined={joined} goStage={goStage}/>}
          </>:<div className="vp-card vp-empty"><FileText size={28}/><h3>{p.id?"계획 승인 후 보고서를 입력할 수 있습니다.":"먼저 신청 정보를 등록하세요."}</h3>
            <button className="vp-btn primary" data-kdn-bare onClick={()=>open(selected,p.id?"plan":"apply")}>{p.id?"계획서 확인":"신청하기"}<ChevronRight size={15}/></button></div>}
        </div>
      </div>}
    </>}

  </div>;
}
