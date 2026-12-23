import React,{lazy,Suspense,useCallback,useLayoutEffect,useState} from "react";
import { createPortal } from "react-dom";
import { ClipboardList, FileCheck2, GraduationCap } from "lucide-react";
import { projectMode } from "./commandPalette.js";
import { ProjectPending } from "./ProjectFrame.jsx";
import VolunteerCheck from "./VolunteerCheck.jsx";
import "./projectWorkspace.css";
const Workspace=lazy(()=>import("./ProjectWorkspace.jsx"));

function ProjectTab({active,mode,onDirty,switcher,slot}) {
  const report=useCallback(value=>onDirty(prev=>({...prev,[mode]:value})),[mode,onDirty]);
  return <div hidden={!active}><Suspense fallback={<ProjectPending mode={mode} switcher={switcher}/>}>
    <Workspace mode={mode} onDirty={report} switcher={switcher} slot={active ? slot : null}/>
  </Suspense></div>;
}

export default function VolunteerHub({isAdmin,tabRequest,taskSlot,...props}) {
  const request = tabRequest?.recordTab === "volunteer" ? tabRequest.volunteerTab : null;
  const target = request === "project" ? projectMode(props.year, isAdmin) : "check";
  const [tab,setTab]=useState(target),[dirty,setDirty]=useState({});
  const [visited,setVisited]=useState(()=>({[target]:true}));
  const open=useCallback(id=>{
    setVisited(prev=>prev[id] ? prev : {...prev,[id]:true});
    setTab(id);
  },[]);
  // 같은 검색 결과를 다시 눌러도 요청마다 이동한다. 일반 메뉴로 복귀할 때는 작성하던 업무를 유지한다.
  useLayoutEffect(()=>{
    if (request) open(target);
  },[tabRequest?.at,request,target,open]);
  const early=props.year<2027;
  const items=[
    ["check","확인서·나이스 대조",FileCheck2],
    ...(!early||isAdmin ? [[early?"prepare":"live",early?"2027 프봉·학주프 관리":"프봉·학주프 관리",ClipboardList]] : []),
    ...(early ? [["practice",isAdmin?"가상 자료 연습":"2027 프봉·학주프 미리보기",GraduationCap]] : []),
  ];
  // PC에서는 제목 옆에 같은 순서로 둔다. 기존 패널은 숨기기만 하므로 작성 중인 내용은 유지된다.
  const [desktop,setDesktop]=useState(false),[extra,setExtra]=useState(null);
  useLayoutEffect(()=>{
    const screen=window.matchMedia("(min-width:1001px)");
    const update=()=>setDesktop(screen.matches);
    update();
    screen.addEventListener("change",update);
    return ()=>screen.removeEventListener("change",update);
  },[]);
  const header=desktop && taskSlot;
  const links=active=><div className="vp-switch" role="group" aria-label="다른 봉사활동 업무">
    {items.filter(([id])=>id!==active).map(([id,title,Icon])=><button type="button" data-kdn-bare key={id} data-mode={id}
      onClick={()=>open(id)}>
      <Icon size={16} aria-hidden="true"/>{title}{dirty[id]?" · 저장 전":""}</button>)}
  </div>;
  return <>
    {header && createPortal(<><div className="vp-switch vph-tasks" role="group" aria-label="봉사활동 업무">
      {items.map(([id,title,Icon])=><button type="button" data-kdn-bare key={id} data-mode={id}
        aria-pressed={tab===id} onClick={()=>{if(tab!==id)open(id);}}>
        <Icon size={17} aria-hidden="true"/>{title}{dirty[id] && <small>저장 전</small>}
      </button>)}
    </div><div className="vph-extra" ref={setExtra}/></>,taskSlot)}
    {visited.check && <div hidden={tab!=="check"}>
      <VolunteerCheck {...props} entry={!header && <div className="vp-switch vp-entry">
        <h3>확인서·나이스 대조</h3>{links("check")}
      </div>}/>
    </div>}
    {items.slice(1).map(([id])=>visited[id] && <ProjectTab key={id} mode={id} active={tab===id} onDirty={setDirty} switcher={!header && links(id)} slot={header ? extra : null}/>)}
  </>;
}
