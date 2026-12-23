import { projectIssues } from "./projectFlow.js";
import { forms } from "./projectStages.js";
import { certificateAvailable } from "./serviceForms.js";

export const kindName=(type,kind)=>forms[type]?.[kind]?.name || "문서";

// 편집 중인 사본이나 다른 프로젝트를 대신 출력하지 않는다.
// 결과 화면만 사용자가 확정된 프로젝트를 별도로 선택할 수 있다.
export function projectFileOptions({data,project,step,dirty,projectId,choice,kind}){
  const results=step==="results";
  const visible=data.actor?.student ? [] : data.projects;
  const projects=results ? visible.filter(p=>p.id && p.status==="approved") : [];
  const id=results ? projectId ?? project?.id : project?.id;
  const saved=id && (results ? projects : visible).find(p=>p.id===id);
  const options=[];
  const empty=hint=>({projects,projectId:saved?.id||"",options,hint,item:null});
  if(dirty)return empty("변경 사항 저장 후 출력");
  if(!saved)return empty(results ? "확정 프로젝트 선택" : "저장된 문서 없음");
  if(saved.status==="withdrawn")return empty("철회된 프로젝트");
  if(saved.id===project?.id && saved.revision!==project.revision)return empty("새로고침 후 출력");

  const service=saved.type==="service";
  function add(kind,draft=false){
    const title=(service?"프봉 ":"학주프 ")+kindName(saved.type,kind)+(draft?" · 초안":" · 작성본");
    options.push({id:saved.id+"-"+kind,kind,title,record:saved});
  }
  if(saved.status==="draft"){
    if(saved.purpose || saved.method || saved.expected || saved.plan.length)add("plan",true);
  }else{
    if(saved.plan.length && !projectIssues(saved,"plan",data).length)add("plan");
    if(!service && saved.actual.length && saved.members.length)add("attendance");
    if(saved.actual.length && !projectIssues(saved,"actual",data).length)add("report");
    // 심의 전 확인서는 봉사시간 탭에서만 검토용으로 만든다.
    if(service && saved.actual.length && (saved.status==="approved" || kind==="certificate" && certificateAvailable(saved)))add("certificate");
  }
  const preferred=kind || (results ? (service?"certificate":"report") : step==="actual"?"report":"plan");
  const item=options.find(d=>choice ? d.id===choice : d.kind===preferred);
  // 보고서가 아직 없으면 계획서는 직접 고를 수 있지만 자동 출력은 하지 않는다.
  if(!item){
    if(choice)return empty("출력할 문서 선택");
    if(preferred==="report" && !saved.actual.length)return empty("보고서 저장 후 출력");
    if(["attendance","certificate"].includes(preferred))return empty(preferred==="attendance"?"출석 저장 후 출력":"보고서 저장 후 출력");
    if(preferred==="plan" && !saved.plan.length)return empty("계획서 저장 후 출력");
    return empty(kindName(saved.type,preferred)+" 입력 내용 확인");
  }
  return {projects,projectId:saved.id,options,item,hint:""};
}
