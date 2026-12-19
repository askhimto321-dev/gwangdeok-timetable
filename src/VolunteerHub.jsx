import React,{lazy,Suspense,useCallback,useState} from "react";
import {ClipboardList,Files,GraduationCap} from "lucide-react";
import VolunteerCheck from "./VolunteerCheck.jsx";
import "./projectWorkspace.css";
const Workspace=lazy(()=>import("./ProjectWorkspace.jsx"));

function ProjectTab({active,mode,onDirty}) {
  const report=useCallback(value=>onDirty(prev=>({...prev,[mode]:value})),[mode,onDirty]);
  return <div hidden={!active}><Suspense fallback={<p>프로젝트를 불러오는 중입니다.</p>}>
    <Workspace mode={mode} onDirty={report}/>
  </Suspense></div>;
}

export default function VolunteerHub({isAdmin,...props}) {
  const [tab,setTab]=useState("check"),[dirty,setDirty]=useState({});
  const [visited,setVisited]=useState({});
  const early=props.year<2027;
  const items=[
    ["check","확인서·나이스 대조",Files],
    ...(!early||isAdmin ? [[early?"prepare":"live",early?"2027 프봉·학주프 관리":"프봉·학주프 관리",ClipboardList]] : []),
    ...(early ? [["practice",isAdmin?"가상 자료 연습":"2027 프봉·학주프 미리보기",GraduationCap]] : []),
  ];
  return <>
    <div className="vp-switch" role="group" aria-label="봉사활동 업무">
      {items.map(([id,title,Icon])=><button type="button" data-kdn-bare key={id} aria-pressed={tab===id}
        onClick={()=>{setVisited(prev=>({...prev,[id]:true}));setTab(id);}}>
        <Icon size={17} aria-hidden="true"/>{title}{dirty[id]?" · 저장 전":""}</button>)}
    </div>
    <div hidden={tab!=="check"}><VolunteerCheck {...props}/></div>
    {items.slice(1).map(([id])=>visited[id] && <ProjectTab key={id} mode={id} active={tab===id} onDirty={setDirty}/>)}
  </>;
}
