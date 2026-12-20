import { getAuthSession } from "./authClient.js";
import { WORK_YEAR, assertWorkYear } from "./schoolYear.js";
import { defaultRules } from "./projectRules.js";
import { makePracticeState } from "./projectPractice.js";
import { projectView, applyProjectAction } from "./projectFlow.js";

export async function projectCall(body,{prepare=false}={}) {
  assertWorkYear();
  const session=getAuthSession();
  if(!session || (prepare ? WORK_YEAR!==2026 : WORK_YEAR<2027)) throw new Error("현재 학년도와 로그인 상태를 확인하세요.");
  const prepareYear=prepare?2027:undefined;
  // 느린 조회만 중단한다. 제출·확정은 처리 결과가 오기 전에 재전송하지 않는다.
  const query=["list","photos","previousRoster","checkRequest"].includes(body.op);
  const uncertain=()=>Object.assign(new Error("저장 결과를 받지 못했습니다. 입력한 내용은 이 창에 남아 있습니다."),{unconfirmed:true});
  const controller=query?new AbortController():null;
  const timer=query?setTimeout(()=>controller.abort(),20000):null;
  let res,data;
  try {
    res=await fetch("/api/projects",{method:"POST",cache:"no-store",credentials:"same-origin",redirect:"error",
      signal:controller?.signal,headers:{"content-type":"application/json"},body:JSON.stringify({...body,session,workYear:WORK_YEAR,prepareYear})});
    data=await res.json().catch(()=>null);
  } catch(error) {
    if(!query) throw body.requestId ? uncertain() : error;
    if(!controller.signal.aborted) throw new Error("연결을 확인한 뒤 다시 조회하세요.");
  } finally {
    if(timer!==null) clearTimeout(timer);
  }
  if(controller?.signal.aborted) throw new Error("응답 시간이 길어 조회를 중단했습니다. 다시 조회하세요.");
  assertWorkYear();
  if(getAuthSession()!==session) throw new Error("계정이 변경됐습니다. 다시 여세요.");
  if(!query && body.requestId && (res.status>=500 || res.status===408 || !data)) throw uncertain();
  if(!res.ok || !data?.ok || data.year!==(prepareYear??WORK_YEAR) || !!data.prepare!==prepare || (prepare && !data.actor?.admin))
    throw new Error(data?.error || "프로젝트를 불러오지 못했습니다. 잠시 후 다시 조회하세요.");
  return data;
}

// 세션과 전송할 내용을 처음 누른 시점에 고정한다. 재시도는 같은 요청 번호로만 한다.
// 확인 조회에는 원문과 첨부를 다시 보내지 않는다.
export function projectSubmission(body,{prepare=false}={}){
  const session=getAuthSession(),requestId=crypto.randomUUID();
  const payload=structuredClone({...body,requestId});
  return async function send(check=false){
    if(!session || getAuthSession()!==session)throw new Error("계정이 변경됐습니다. 다시 여세요.");
    const result=await projectCall(check?{op:"checkRequest",requestId}:payload,{prepare});
    if(check && typeof result.recorded!=="boolean")throw new Error("저장 여부를 확인하지 못했습니다.");
    return result;
  };
}

// 2027년 3월 전 연습 화면. 학교 명단·세션·웹 저장소를 사용하지 않는다.
export function practice() {
  const year=2027;
  const teachers=["가상교사 가","가상교사 나","가상교사 다"].map((name,i)=>({id:"demo"+i,name}));
  const roster=Array.from({length:30},(_,i)=>({sid:String(10101+i%10+Math.floor(i/10)*10100),name:"예시학생 "+String(i+1).padStart(2,"0")}));
  const events=[{date:"2027-05-07",kind:"휴업",label:"재량휴업일"}];
  const rules=defaultRules();
  rules.blocks.push({id:"demo-meet",date:"2027-05-12",start:"16:30",end:"17:30",kind:"meeting",label:"교직원회의",teacherId:"",sid:""});
  let state=makePracticeState({year,teachers,roster,events,rules}), serial=0;
  return (body,role="reviewer")=>{
    const actor=role==="student"?{...roster[6],id:roster[6].sid,student:true}:
      {...teachers[role==="reviewer"?1:0],admin:role==="reviewer",teacher:true,reviewer:role==="reviewer"};
    const ctx={actor,year,roster,teachers,events,id:"new-"+(++serial),now:new Date(Date.UTC(2027,11,20,6,0,serial)).toISOString()};
    if(body.op!=="list") state=applyProjectAction(state,ctx,body);
    return {...projectView(state,ctx),preview:true};
  };
}

// 목록에는 장수만 담고, 보고서 열람·출력 시 저장된 버전의 사진만 가져온다.
export async function reportPhotos(project,{prepare=false,preview=false}={}) {
  const count=project.photoCount || 0;
  if(!count) return [];
  if(preview){
    if(project.photos?.length===count)return project.photos;
    throw new Error("연습 보고서의 사진을 확인하세요.");
  }
  const {id,revision}=project;
  const result=await projectCall({op:"photos",id,revision},{prepare});
  if(result.id!==id || result.revision!==revision || !Array.isArray(result.photos) || result.photos.length!==count)
    throw new Error("보고서의 사진이 변경되었습니다. 새로고침 후 다시 확인하세요.");
  return result.photos;
}
