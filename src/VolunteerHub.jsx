import React,{lazy,Suspense,useCallback,useState} from "react";
import { ClipboardList, FileCheck2, GraduationCap } from "lucide-react";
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

export default function VolunteerHub({isAdmin,...props}) {
  const [tab,setTab]=useState("check"),[dirty,setDirty]=useState({});
  const [visited,setVisited]=useState({});
  const early=props.year<2027;
  const items=[
    ["check","확인서·나이스 대조",FileCheck2],
    ...(!early||isAdmin ? [[early?"prepare":"live",early?"2027 프봉·학주프 관리":"프봉·학주프 관리",ClipboardList]] : []),
    ...(early ? [["practice",isAdmin?"가상 자료 연습":"2027 프봉·학주프 미리보기",GraduationCap]] : []),
  ];
  // 현재 업무는 제목으로 표시한다. 다른 업무로 전환해도 작성 중인 내용을 유지한다.
  const links=active=><div className="vp-switch" role="group" aria-label="다른 봉사활동 업무">
    {items.filter(([id])=>id!==active).map(([id,title,Icon])=><button type="button" data-kdn-bare key={id} data-mode={id}
      onClick={()=>{setVisited(prev=>({...prev,[id]:true}));setTab(id);}}>
      <Icon size={16} aria-hidden="true"/>{title}{dirty[id]?" · 저장 전":""}</button>)}
  </div>;
  return <>
    <div hidden={tab!=="check"}>
      <div className="vp-switch vp-entry"><h3>확인서·나이스 대조</h3>{links("check")}</div>
      <VolunteerCheck {...props}/>
    </div>
    {items.slice(1).map(([id])=>visited[id] && <ProjectTab key={id} mode={id} active={tab===id} onDirty={setDirty} switcher={links(id)}/>)}
  </>;
}
