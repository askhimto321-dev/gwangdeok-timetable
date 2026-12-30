import React,{lazy,Suspense,useCallback,useLayoutEffect,useState} from "react";
import { projectMode } from "./commandPalette.js";
import { ProjectPending } from "./ProjectFrame.jsx";
import VolunteerCheck, { checkViews } from "./VolunteerCheck.jsx";
import "./projectWorkspace.css";
import "./volunteerDesk.css";
const Workspace=lazy(()=>import("./ProjectWorkspace.jsx"));

function ProjectTab({active,mode,onDirty,slot}) {
  const report=useCallback(value=>onDirty(prev=>({...prev,[mode]:value})),[mode,onDirty]);
  return <div hidden={!active}><Suspense fallback={<ProjectPending mode={mode}/>}>
    <Workspace mode={mode} onDirty={report} slot={active ? slot : null}/>
  </Suspense></div>;
}

export default function VolunteerHub({isAdmin,tabRequest,...props}) {
  const request = tabRequest?.recordTab === "volunteer" ? tabRequest.volunteerTab : null;
  const target = request === "project" ? projectMode(props.year, isAdmin) : "check";
  const [tab,setTab]=useState(target),[dirty,setDirty]=useState({});
  const [visited,setVisited]=useState(()=>({[target]:true}));
  const [checkNav,setCheckNav]=useState(null),[firstView,setFirstView]=useState("students");
  const open=useCallback(id=>{
    setVisited(prev=>prev[id] ? prev : {...prev,[id]:true});
    setTab(id);
  },[]);
  useLayoutEffect(()=>{
    if (request) open(target);
  },[tabRequest?.at,request,target,open]);
  const early=props.year<2027;
  const items=[
    ...(!early||isAdmin ? [[early?"prepare":"live",early?"2027 프로젝트 관리":"프로젝트 관리"]] : []),
    ...(early ? [["practice",isAdmin?"가상 자료 연습":"2027 프로젝트 미리보기"]] : []),
  ];
  // 프로젝트를 먼저 연 경우 확인서 자료는 해당 업무를 처음 선택할 때만 읽는다.
  // 이미 연 패널은 숨기기만 해서 작성 중인 내용과 필터를 보존한다.
  const [desktop,setDesktop]=useState(false),[extra,setExtra]=useState(null);
  useLayoutEffect(()=>{
    const screen=window.matchMedia("(min-width:1001px)");
    const update=()=>setDesktop(screen.matches);
    update();
    screen.addEventListener("change",update);
    return ()=>screen.removeEventListener("change",update);
  },[]);
  return <div className="vp-workspace">
    <nav className="vp-worknav no-print" aria-label="봉사활동 업무">
      <strong>봉사활동</strong>
      <div className="vp-checknav" role="tablist" aria-label="봉사활동 보기" ref={setCheckNav}>
        {!visited.check && checkViews.map(([id,label])=><button type="button" data-kdn-bare key={id} role="tab" aria-selected={false}
          onClick={()=>{setFirstView(id);open("check");}}>{label}</button>)}
      </div>
      {items.map(([id,title])=><button type="button" data-kdn-bare key={id} data-mode={id}
        title={id==="practice"?"프봉·학주프 가상 자료 연습":"프로젝트 봉사활동·학생주도성프로젝트 관리"}
        aria-pressed={tab===id} onClick={()=>open(id)}>
        {title}{dirty[id] && <small>저장 전</small>}
      </button>)}
    </nav>
    <div className="vph-extra no-print" ref={setExtra}/>
    {visited.check && <div hidden={tab!=="check"}>
      <VolunteerCheck {...props} navSlot={checkNav} active={tab==="check"} initialView={firstView} onEnter={()=>open("check")}/>
    </div>}
    {items.map(([id])=>visited[id] && <ProjectTab key={id} mode={id} active={tab===id} onDirty={setDirty} slot={desktop ? extra : null}/>)}
  </div>;
}
