import React,{lazy,Suspense,useCallback,useLayoutEffect,useState} from "react";
import { ClipboardList, FileCheck2, GraduationCap } from "lucide-react";
import { projectMode } from "./commandPalette.js";
import { ProjectPending } from "./ProjectFrame.jsx";
import VolunteerCheck from "./VolunteerCheck.jsx";
import "./projectWorkspace.css";
const Workspace=lazy(()=>import("./ProjectWorkspace.jsx"));

function ProjectTab({active,mode,onDirty,switcher}) {
  const report=useCallback(value=>onDirty(prev=>({...prev,[mode]:value})),[mode,onDirty]);
  return <div hidden={!active}><Suspense fallback={<ProjectPending mode={mode} switcher={switcher}/>}>
    <Workspace mode={mode} onDirty={report} switcher={switcher}/>
  </Suspense></div>;
}

export default function VolunteerHub({isAdmin,tabRequest,...props}) {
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
  // 현재 업무는 제목으로 표시한다. 다른 업무로 전환해도 작성 중인 내용을 유지한다.
  const links=active=><div className="vp-switch" role="group" aria-label="다른 봉사활동 업무">
    {items.filter(([id])=>id!==active).map(([id,title,Icon])=><button type="button" data-kdn-bare key={id} data-mode={id}
      onClick={()=>open(id)}>
      <Icon size={16} aria-hidden="true"/>{title}{dirty[id]?" · 저장 전":""}</button>)}
  </div>;
  return <>
    {visited.check && <div hidden={tab!=="check"}>
      <VolunteerCheck {...props} entry={<div className="vp-switch vp-entry">
        <h3>확인서·나이스 대조</h3>{links("check")}
      </div>}/>
    </div>}
    {items.slice(1).map(([id])=>visited[id] && <ProjectTab key={id} mode={id} active={tab===id} onDirty={setDirty} switcher={links(id)}/>)}
  </>;
}
