import { getAuthSession } from "./authClient.js";
import { WORK_YEAR, assertWorkYear } from "./schoolYear.js";
import { defaultRules } from "./projectRules.js";
import { blankProject, projectView, applyProjectAction } from "./projectFlow.js";

export async function projectCall(body,{prepare=false}={}) {
  assertWorkYear();
  const session=getAuthSession();
  if(!session || (prepare ? WORK_YEAR!==2026 : WORK_YEAR<2027)) throw new Error("현재 학년도와 로그인 상태를 확인하세요.");
  const prepareYear=prepare?2027:undefined;
  // 느린 조회만 중단한다. 제출·확정은 처리 결과가 오기 전에 재전송하지 않는다.
  const query=["list","photos","previousRoster"].includes(body.op);
  const controller=query?new AbortController():null;
  const timer=query?setTimeout(()=>controller.abort(),20000):null;
  let res,data;
  try {
    res=await fetch("/api/projects",{method:"POST",cache:"no-store",credentials:"same-origin",redirect:"error",
      signal:controller?.signal,headers:{"content-type":"application/json"},body:JSON.stringify({...body,session,workYear:WORK_YEAR,prepareYear})});
    data=await res.json().catch(()=>null);
  } catch(error) {
    if(!query) throw error;
    if(!controller.signal.aborted) throw new Error("연결을 확인한 뒤 다시 조회하세요.");
  } finally {
    if(timer!==null) clearTimeout(timer);
  }
  if(controller?.signal.aborted) throw new Error("응답 시간이 길어 조회를 중단했습니다. 다시 조회하세요.");
  assertWorkYear();
  if(getAuthSession()!==session) throw new Error("계정이 변경됐습니다. 다시 여세요.");
  if(!res.ok || !data?.ok || data.year!==(prepareYear??WORK_YEAR) || !!data.prepare!==prepare || (prepare && !data.actor?.admin))
    throw new Error(data?.error || "프로젝트를 불러오지 못했습니다. 잠시 후 다시 조회하세요.");
  return data;
}

// 2027년 3월 전 연습 화면. 학교 명단·세션·웹 저장소를 사용하지 않는다.
export function practice() {
  const year=2027;
  const teachers=["가상교사 가","가상교사 나","가상교사 다"].map((name,i)=>({id:"demo"+i,name}));
  const roster=Array.from({length:30},(_,i)=>({sid:String(10101+i%10+Math.floor(i/10)*10100),name:"예시학생 "+String(i+1).padStart(2,"0")}));
  const events=[{date:"2027-05-07",kind:"휴업",label:"재량휴업일"}];
  const rules=defaultRules();
  rules.blocks.push({id:"demo-meet",date:"2027-05-12",start:"16:30",end:"17:30",kind:"meeting",label:"교직원회의",teacherId:"",sid:""});
  const projects=[
    ["하천 생태 지도 만들기","service","applied",0,0],
    ["수학과 도시 교통 데이터 탐구","research","planSubmitted",1,10],
    ["쉬운 말로 만드는 도서관 안내서","service","planned",0,3],
    ["환경 센서로 읽는 교실 공기질","research","reportSubmitted",2,20],
    ["지역 아동 수학 멘토링","service","approved",1,6],
    ["빛과 색의 원리 탐구","research","approved",0,12],
  ].map(([title,type,status,owner,start],i)=>{
    const p={...blankProject(year),title,type,status,id:"practice-"+i,revision:1,teacherId:teachers[owner].id,
      teacherName:teachers[owner].name,members:roster.slice(start,start+3),updatedAt:"2027-05-0"+(7-i)+"T07:00:00.000Z"};
    if(i===0) return p;
    p.purpose=title+" 활동을 통해 학교와 지역의 문제를 살펴본다.";
    p.method="현장 자료를 수집하고 팀별로 결과를 정리해 공유한다.";
    p.expected="조사 결과를 바탕으로 실천할 수 있는 개선안을 제안한다.";
    p.plan=["2027-04-06","2027-04-13"].map((date,n)=>({date,start:"16:30",end:"17:30",place:"학교 도서관",
      content:n?"활동 결과 정리 및 공유":"기초 자료 조사와 역할 분담",absent:[]}));
    if(i>=3) {
      p.actual=p.plan.map((s,j)=>({...s,absent:j===1?[p.members[2].sid]:[]}));
      p.result="모둠별 자료를 정리해 안내 자료를 제작했다.";
      p.reflection="서로의 관점을 비교하며 자료를 설명하는 방법을 배웠다.";
    }
    return p;
  });
  // 같은 교사가 여럿을 맡은 경우에도 연습 예시가 겹치지 않게 한다.
  projects[4].actual.forEach((s,i)=>{s.date=projects[4].plan[i].date=["2027-04-08","2027-04-15"][i];});
  projects[5].actual.forEach((s,i)=>{s.date=projects[5].plan[i].date=["2027-04-09","2027-04-16"][i];});
  let state={year,projects,rules,rulesRevision:0}, serial=0;
  return (body,role="reviewer")=>{
    const actor=role==="student"?{...roster[6],id:roster[6].sid,student:true}:
      {...teachers[0],admin:role==="reviewer",teacher:true,reviewer:role==="reviewer"};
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
