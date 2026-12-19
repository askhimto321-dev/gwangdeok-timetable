import React,{lazy,Suspense,useState} from "react";
import {ClipboardList,Files} from "lucide-react";
import VolunteerCheck from "./VolunteerCheck.jsx";
import "./projectWorkspace.css";
const Workspace=lazy(()=>import("./ProjectWorkspace.jsx"));

export default function VolunteerHub(props) {
  const [show,setShow]=useState(false),[dirty,setDirty]=useState(false);
  const [visited,setVisited]=useState(false);
  return <>
    <div className="vp-switch" role="group" aria-label="봉사활동 업무">
      <button type="button" data-kdn-bare aria-pressed={!show} onClick={()=>setShow(false)}>
        <Files size={16}/>확인서·나이스 대조</button>
      <button type="button" data-kdn-bare aria-pressed={show} onClick={()=>{setVisited(true);setShow(true);}}>
        <ClipboardList size={16}/>{props.year<2027?"2027 프봉·학주프 미리보기":"프봉·학주프 관리"}{dirty?" · 저장 전":""}</button>
    </div>
    <div hidden={show}><VolunteerCheck {...props}/></div>
    {visited && <div hidden={!show}><Suspense fallback={<p>프로젝트를 불러오는 중입니다.</p>}><Workspace onDirty={setDirty}/></Suspense></div>}
  </>;
}
