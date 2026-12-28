import { normalizeProjectPhotos } from "./projectPhotos.js";
import { serviceAreas } from "./serviceSources.js";
import { memberRole, sidProblem } from "./projectMembers.js";
import { contentIssues, defaultRules, isFiller, orderIssues, validateRules, validateSlots, slotMinutes } from "./projectRules.js";

export const statusLabels={draft:"신청 초안",applied:"신청 완료",planSubmitted:"계획 검토 중",planned:"계획 승인",reportSubmitted:"보고서 검토 중",
  reviewed:"최종 확인 대기",approved:"확정",planReturned:"계획 보완",reportReturned:"보고서 보완",withdrawn:"철회"};
export const typeLabels={service:"프로젝트 봉사활동",research:"학생주도성프로젝트"};
export const actionLabels={apply:"신청 등록",savePlan:"계획 임시 저장",submitPlan:"계획 제출",returnPlan:"계획 보완 요청",acceptPlan:"계획 승인",
  saveReport:"보고서 임시 저장",submitReport:"보고서 제출",review:"검토 완료",returnReport:"보고서 보완 요청",cancelPlan:"계획 제출 취소",cancelReport:"보고서 제출 취소",approve:"결과 확정",withdraw:"신청 철회",
  saveCredits:"봉사시간 저장",saveRecord:"생기부 문구 저장"};
export const blankSlot=()=>({date:"",start:"16:30",end:"17:30",place:"",content:"",absent:[]});
export const blankProject=year=>({year,id:"",type:"service",title:"",members:[],teacherId:"",teacherName:"",
  purpose:"",method:"",expected:"",plan:[],actual:[],result:"",reflection:"",observations:{},status:"applied",revision:0,history:[],note:""});
// 학교 기준: 학주프는 10시간 중 7시간 이상 참여하면 이수.
export const COMPLETE_MINUTES=420;
const timeOf=rows=>(rows||[]).reduce((n,s)=>n+slotMinutes(s),0);
// 인정 시간은 계획과 실제 참여 시간을 넘지 못한다. 보고서가 바뀌면 저장한 값도 새 한도에 맞춘다.
export function creditLimit(p,sid) {
  const attendance=timeOf(p.actual?.filter(s=>!s.absent?.includes(sid)));
  const plan=timeOf(p.plan);
  return plan ? Math.min(plan,attendance) : attendance;
}
export const savedCredit=(p,sid)=>Number.isInteger(p.credits?.[sid]) ? Math.min(p.credits[sid],creditLimit(p,sid)) : null;
// 이수자가 아직 없으면(활동 진행 중) 참여 학생을 모두 보여 준다.
export function reportMembers(p) {
  const members=[...p.members || []].sort((a,b)=>a.sid.localeCompare(b.sid));
  const complete=members.filter(m=>studentStats(p,m.sid).minutes>=COMPLETE_MINUTES);
  return complete.length ? complete : members;
}
export function studentStats(p,sid) {
  const sessions=p.members.some(m=>m.sid===sid) ? p.actual.filter(a=>!a.absent?.includes(sid)) : [];
  const minutes=sessions.reduce((v,s)=>v+slotMinutes(s),0);
  return {count:sessions.length,minutes,volunteerMinutes:p.type==="service" && p.status==="approved" ? savedCredit(p,sid) ?? minutes : 0};
}
export const formatMinutes=n=>[n>=60?Math.floor(n/60)+"시간":"",n%60?n%60+"분":""].filter(Boolean).join(" ") || "0시간";
const today=ctx=>ctx.today || new Date(Date.parse(ctx.now)+32400000).toISOString().slice(0,10);
function ensure(ok,message="입력 항목의 형식을 확인하세요.") {
  if (!ok) throw Object.assign(new Error(message),{projectError:true});
}
const text=(v,max)=>{
  ensure(v==null || typeof v==="string");
  const s=(v||"").normalize("NFC").trim();
  ensure(s.length<=max && !/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(s),"입력 길이와 특수문자를 확인하세요.");
  return s;
};
const unique=values=>new Set(values).size===values.length;
export const isProjectReviewer=(state,actor)=>!actor.student && !!(actor.admin || actor.reviewer || (actor.teacher && state.rules.reviewerIds?.includes(actor.id)));
const plans=["draft","applied","planReturned"], reports=["planned","reportReturned"];
const moves={
  apply:[plans,"applied"], savePlan:[plans,"applied"], submitPlan:[plans,"planSubmitted"],
  acceptPlan:[["planSubmitted"],"planned"],returnPlan:[["planSubmitted","planned","reportSubmitted","reviewed","reportReturned"],"planReturned"],
  saveReport:[reports,"planned"],submitReport:[reports,"reportSubmitted"],
  review:[["reportSubmitted"],"reviewed"],returnReport:[["reportSubmitted","reviewed"],"reportReturned"],
  approve:[["reviewed"],"approved"],
  // 검토를 시작하기 전에 담당교사가 되돌려 고친다. 돌아갈 상태는 beforeSubmit이 정한다.
  cancelPlan:[["planSubmitted"],"applied"],cancelReport:[["reportSubmitted"],"planned"],
  // 봉사시간과 생기부 문구는 보고서와 따로 저장하며 진행 상태를 바꾸지 않는다.
  saveCredits:[["planned","reportReturned","reportSubmitted","reviewed","approved"],null],
  saveRecord:[["planned","reportReturned","reportSubmitted","reviewed","approved"],null],
  withdraw:[["draft","applied","planSubmitted","planReturned","planned","reportReturned"],"withdrawn"],
};
const cancels=["cancelPlan","cancelReport"];
// 보완 요청을 받고 다시 제출한 문서는 보완 상태와 요청 내용으로 되돌린다.
function beforeSubmit(p,op) {
  const [from,returned]=op==="cancelPlan"?["returnPlan","planReturned"]:["returnReport","reportReturned"];
  const last=p.history.findLast(r=>["returnPlan","acceptPlan","returnReport","review"].includes(r.action));
  return last?.action===from ? {status:returned,note:last.note||""} : {status:moves[op][1],note:""};
}
export function canAct(p,op,actor) {
  if (!actor || actor.student || !Object.hasOwn(moves,op) || !moves[op][0].includes(p.status)) return false;
  if (!p.id && op!=="apply") return false;
  if (op==="saveCredits" && (p.type!=="service" || !p.actual?.length) || op==="saveRecord" && p.type!=="research") return false;
  // 심의를 마친 봉사시간은 실적에 들어가므로 검토 담당자만 고친다.
  if (op==="saveCredits" && p.status==="approved") return !!actor.reviewer;
  if (["review","acceptPlan","returnPlan","returnReport","approve"].includes(op)) return !!actor.reviewer;
  if (cancels.includes(op)) return !!actor.teacher && p.teacherId===actor.id;
  return !!(actor.reviewer || (actor.teacher && (!p.id || p.teacherId===actor.id)));
}
// 어느 학생의 학번이 왜 틀렸는지 한 줄로 모은다.
function sidErrors(members,roster) {
  const wrong=members.map(m=>[m,sidProblem(m,roster)]).filter(([,why])=>why);
  return wrong.length ? "학번 확인 · "+wrong.slice(0,3).map(([m,why])=>[m.sid,m.name].filter(Boolean).join(" ")+"("+why+")").join(", ")+(wrong.length>3 ? " 외 "+(wrong.length-3)+"명" : "") : "";
}
function applicationIssues(p,ctx,allowDraft=false) {
  const errors=[];
  if (!Object.hasOwn(typeLabels,p.type) || !p.title?.trim()) errors.push("프로젝트 유형과 명칭을 입력하세요.");
  if (!ctx.teachers.some(t=>t.id===p.teacherId && t.name===p.teacherName)) errors.push("담당교사를 현재 교사 명단에서 선택하세요.");
  const provisional=!!p.previousMembers?.length;
  const draftAllowed=allowDraft && (ctx.prepare && ctx.actor?.admin || provisional && p.status==="draft");
  if(provisional && p.members.length) errors.push("2026학년도 명단과 새 명단을 함께 등록할 수 없습니다.");
  if(!p.members.length && !draftAllowed && provisional)
    errors.push("신청 화면에서 2027학년도 학번을 확인하고 학생을 등록한 뒤 제출하세요.");
  else if (!p.members.length && !draftAllowed)
    errors.push(p.status==="draft"?"신청 탭에서 참여 학생을 등록한 뒤 계획서를 제출하세요.":"참여 학생을 한 명 이상 선택하세요.");
  if (!unique(p.members.map(m=>m.sid))) errors.push("중복된 학번을 확인하세요.");
  const listed=provisional?p.previousMembers:p.members;
  if(p.deputySid && !listed.slice(1).some(m=>m.sid===p.deputySid))
    errors.push("부대표는 대표를 제외한 참여 학생 중 한 명을 지정하세요.");
  const norm=s=>s.replace(/\s/g,"").toLowerCase();
  if(!listed.length && ctx.projects?.some(q=>q.id!==p.id && q.status==="draft" && q.type===p.type &&
      q.teacherId===p.teacherId && !q.members.length && !q.previousMembers?.length && norm(q.title)===norm(p.title)))
    errors.push("같은 담당교사·유형·명칭으로 저장한 빈 초안이 있습니다. 기존 초안을 열어 수정하세요.");
  if(provisional && ctx.projects?.some(q=>q.id!==p.id && q.status==="draft" && q.type===p.type &&
      norm(q.title)===norm(p.title) &&
      q.previousMembers?.some(a=>listed.some(b=>a.sid===b.sid))))
    errors.push("같은 유형과 명칭에 이미 등록한 2026학년도 학생이 있습니다.");
  const wrong=sidErrors(p.members,ctx.roster);
  if (wrong) errors.push(wrong);
  if (ctx.projects?.some(q=>q.id!==p.id && q.status!=="withdrawn" && q.type===p.type &&
      norm(q.title)===norm(p.title) && q.members.some(a=>p.members.some(b=>a.sid===b.sid))))
    errors.push("같은 유형과 명칭에 이미 신청한 학생이 있습니다. 중복 신청을 확인하세요.");
  return errors;
}
const written={plan:[["purpose","활동 목적을"],["method","운영 방법을"],["expected","기대 효과를"]],
  actual:[["result","활동 결과를"],["reflection","느낀 점을"]]};
export function projectIssues(p,field,ctx) {
  const errors=applicationIssues(p,ctx,field==="apply");
  // 작성 중일 때만 보는 항목이다. 이미 제출하거나 승인한 문서의 검토와 출력을 새 기준으로 막지 않는다.
  const writing=(field==="actual" ? reports : plans).includes(p.status);
  // 임시 저장은 막지 않도록 신청 등록과 제출에서만 본다.
  const leaving=p.previousMembers?.length ? sidErrors(p.previousMembers) : "";
  if (leaving) errors.push(leaving);
  if (writing && field!=="actual" && isFiller(p.title)) errors.push("프로젝트명을 구체적으로 적으세요.");
  if (field==="apply"){
    if(p.previousMembers?.length && !(ctx.prepare && ctx.actor?.admin))
      errors.push("신청을 수정하려면 2027학년도 명단으로 전환하세요.");
    return errors;
  }
  const actual=field==="actual";
  if (!actual && (!p.purpose || !p.method || !p.expected)) errors.push("목적·운영 방법·기대 효과를 모두 입력하세요.");
  if (actual && p.type==="research") {
    if (!p.result) errors.push("활동 결과를 입력하세요.");
    // 예전 보고서는 느낀 점을 한 칸에 모아 적었다. 그 기록이 있으면 학생별 소감을 다시 요구하지 않는다.
    const empty=p.reflection ? [] : reportMembers(p).filter(m=>!p.reflections?.[m.sid]?.trim());
    if (empty.length) errors.push("소감 및 느낀 점을 입력하세요. 미작성 "+empty.length+"명");
  } else if (actual && (!p.result || !p.reflection)) errors.push("활동 결과와 느낀 점을 모두 입력하세요.");
  if (writing) for (const [key,label] of written[field]) if (isFiller(p[key])) errors.push(label+" 구체적으로 적으세요.");
  if (writing && p.type==="service" && !p[actual?"reportArea":"planArea"]) errors.push("봉사 영역을 선택하세요.");
  for(const {index,message} of validateSlots(p,field,ctx)) errors.push((p[field].length?(index+1)+"회차 · ":"")+message);
  for(const {index,code,message} of [...(writing ? orderIssues(p[field]) : []),...contentIssues(p[field])])
    if (writing || code!=="filler") errors.push((index+1)+"회차 · "+message);
  p[field].forEach((row,i)=>{
    if (actual && row.date>today(ctx)) errors.push((i+1)+"회차 · 미래 날짜로 실적을 제출할 수 없습니다.");
  });
  return [...new Set(errors)];
}

// 봉사 영역이 없던 버전의 저장 요청은 기존 선택을 그대로 유지한다.
function saveArea(project,input,key) {
  if (project.type!=="service" || !Object.hasOwn(input,key)) return;
  const value=text(input[key],30);
  ensure(!value || serviceAreas.includes(value),"봉사 영역을 확인하세요.");
  project[key]=value;
}

function slots(rows,actual) {
  ensure(Array.isArray(rows) && rows.length<=60,"일정은 최대 60회까지 등록할 수 있습니다.");
  return rows.map(r=>{
    ensure(r && (!actual || Array.isArray(r.absent??[])));
    return {date:text(r.date,10),start:text(r.start,5),end:text(r.end,5),place:text(r.place,100),content:text(r.content,1500),
      absent:actual ? (r.absent||[]).map(s=>text(s,5)) : []};
  });
}
const byStudent=(p,values,read)=>Object.fromEntries(p.members.flatMap(({sid})=>{
  const value=values && Object.hasOwn(values,sid) ? read(values[sid],sid) : "";
  return value==="" ? [] : [[sid,value]];
}));
function setRules(state,ctx,body) {
  const {rules}=body;
  ensure(isProjectReviewer(state,ctx.actor),"검토 담당자만 설정할 수 있습니다.");
  ensure(body.rulesRevision===state.rulesRevision,"다른 담당자가 설정을 변경했습니다. 새로고침해 주세요.");
  const issue=validateRules(rules,state.year)[0];
  ensure(!issue,issue);
  const ids=rules.reviewerIds??[];
  ensure(Array.isArray(ids) && unique(ids) && ids.every(id=>ctx.teachers.some(t=>t.id===id)),"검토 담당 교사를 확인하세요.");
  ensure(ctx.actor.admin || JSON.stringify(ids)===JSON.stringify(state.rules.reviewerIds||[]),"관리자만 검토 담당자를 변경할 수 있습니다.");
  const blocks=rules.blocks.map(b=>{
    ensure((!b.teacherId || ctx.teachers.some(t=>t.id===b.teacherId)) && (!b.sid || ctx.roster.some(m=>m.sid===b.sid)),"제한 일정에 등록된 교사와 학번을 확인하세요.");
    return {id:text(b.id,90),kind:b.kind,label:text(b.label,100),date:b.date,endDate:b.endDate||"",start:text(b.start,5),end:text(b.end,5),teacherId:b.teacherId||"",sid:b.sid||""};
  });
  const clean={blocks,week:rules.week,lunch:rules.lunch,reviewerIds:ids};
  ensure(!validateRules(clean,state.year).length);
  return {...state,savedId:"",rules:clean,rulesRevision:state.rulesRevision+1};
}

// 전이는 항상 서버가 읽은 직전 버전 기준이다. 검토 요청으로 계획·참여자·시간을 동시에 바꿀 수 없다.
export function applyProjectAction(state,ctx,body) {
  ensure(state.year===ctx.year && ctx.year>=2027 && !ctx.actor.student,"교직원만 현재 학년도 자료를 변경할 수 있습니다.");
  const {op,project:input}=body;
  if (op==="rules") return setRules(state,ctx,body);
  ensure(input && typeof input==="object" && typeof op==="string");
  ensure(input.year==null || input.year===ctx.year,"다른 학년도의 프로젝트는 등록할 수 없습니다.");
  const found=state.projects.find(p=>p.id===input.id);
  ensure(found || (!input.id && op==="apply" && ctx.id),"등록된 신청 내역을 찾지 못했습니다.");
  const p=found?{...found}:blankProject(state.year);
  ensure((input.revision??0)===p.revision,"다른 화면에서 수정했습니다. 새로 조회한 뒤 다시 확인하세요.");
  const actor={...ctx.actor,reviewer:isProjectReviewer(state,ctx.actor)};
  ensure(canAct(p,op,actor),"이 단계는 담당교사 또는 검토 담당자만 처리할 수 있습니다.");
  const context={...ctx,projects:state.projects,rules:state.rules};
  let field="apply";
  if(op==="apply"){
    ensure(typeof input.type==="string" && Object.hasOwn(typeLabels,input.type));
    const t=ctx.teachers.find(t=>t.id===input.teacherId);
    ensure(t && (actor.reviewer || t.id===actor.id),"담당교사를 확인하세요.");
    ensure(Array.isArray(input.members) && input.members.length<=ctx.roster.length,"참여 명단과 중복 학번을 확인하세요.");
    const members=input.members.map(m=>({sid:text(m?.sid,5),name:text(m?.name,100)}));
    const previous=input.previousMembers??[];
    ensure(Array.isArray(previous),"준비 명단을 확인하세요.");
    const hadPrevious=!!found?.previousMembers?.length;
    const previousMembers=[];
    if(previous.length){
      ensure(ctx.prepare && ctx.actor.admin && ctx.year===2027 && !members.length &&
        (!found || found.status==="draft") && previous.length<=(ctx.previousRoster?.length||0),
        "2026학년도 명단은 관리자가 2027학년도 준비 초안에만 등록할 수 있습니다.");
      const original=new Map(ctx.previousRoster.map(m=>[m.sid,m.name]));
      for(const row of previous){
        const sid=text(row?.sid,5),name=text(row?.name,100);
        ensure(name && /^[123]\d{4}$/.test(sid) && original.get(sid)===name,"2026학년도 명단의 학번과 이름을 다시 확인하세요.");
        previousMembers.push({sid,name});
      }
      ensure(unique(previousMembers.map(m=>m.sid)),"2026학년도 명단에 중복된 학번이 있습니다.");
    }else if(hadPrevious){
      ensure(members.length ? body.confirmNewRoster===true : ctx.prepare && ctx.actor.admin && Array.isArray(input.previousMembers),
        "기존 2026학년도 명단을 확인한 뒤 새 명단으로 전환하세요.");
    }
    const deputySid=text(input.deputySid ?? (hadPrevious!==!!previousMembers.length ? "" : p.deputySid),5);
    // 학생이 바뀌어도 기존 보고서가 새 학번에 자동 연결되지 않도록 한다.
    if(found && (p.actual.length || p.result || p.reflection || p.photoCount ||
        [p.observations,p.reflections,p.records,p.credits].some(v=>v && Object.keys(v).length)))
      ensure(p.type===input.type && p.teacherId===t.id && (p.deputySid||"")===deputySid && JSON.stringify(members)===JSON.stringify(p.members),"보고서 작성 후에는 참여자·유형·담당교사를 교체할 수 없습니다.");
    if(previousMembers.length) p.previousMembers=previousMembers;
    else delete p.previousMembers;
    if(deputySid) p.deputySid=deputySid;
    else delete p.deputySid;
    if(input.type!==p.type) {
      delete p.planArea;
      delete p.reportArea;
    }
    Object.assign(p,{title:text(input.title,120),type:input.type,teacherId:t.id,teacherName:t.name,members});
  } else if (["submitPlan","savePlan"].includes(op)){
    saveArea(p,input,"planArea");
    Object.assign(p,{purpose:text(input.purpose,3000),method:text(input.method,3000),expected:text(input.expected,3000),plan:slots(input.plan,false)});
    field="plan";
  } else if (["submitReport","saveReport"].includes(op)){
    saveArea(p,input,"reportArea");
    const observations={};
    for (const {sid} of p.members) if (input.observations?.[sid]) observations[sid]=text(input.observations[sid],1500);
    Object.assign(p,{result:text(input.result,3000),reflection:text(input.reflection,3000),observations,actual:slots(input.actual,true)});
    if (p.type==="research" && Object.hasOwn(input,"reflections"))
      p.reflections=byStudent(p,input.reflections,v=>text(v,3000));
    // 이전 화면이 사진 없이 보고서를 보내도 저장된 첨부를 유지한다. []만 전체 제거다.
    if (Object.hasOwn(input,"photos")) {
      p.photos=normalizeProjectPhotos(input.photos);
      p.photoCount=p.photos.length;
    }
    field="actual";
  } else if (op==="saveCredits"){
    ensure(input.credits && typeof input.credits==="object","봉사시간을 입력하세요.");
    p.credits=byStudent(p,input.credits,(n,sid)=>{
      const limit=creditLimit(p,sid);
      ensure(Number.isInteger(n) && n>=0 && n<=limit,sid+" 학생의 봉사시간은 최대 "+formatMinutes(limit)+"입니다.");
      return n;
    });
  } else if (op==="saveRecord"){
    ensure(input.records && typeof input.records==="object","생기부 문구를 확인하세요.");
    p.records=byStudent(p,input.records,v=>text(v,1500));
  } else if (op==="acceptPlan") field="plan";
  else if (["review","approve"].includes(op)) field="actual";
  const note=text(body.note,600);
  if (["returnPlan","returnReport","withdraw"].includes(op)) ensure(note,"보완 또는 철회 사유를 입력하세요.");
  else if (moves[op][1] && !cancels.includes(op)) {
    const issue=["savePlan","saveReport"].includes(op) ? applicationIssues(p,context,op==="savePlan")[0] : projectIssues(p,field,context)[0];
    ensure(!issue,issue);
    if (op==="savePlan" || op==="saveReport") {
      const invalid=validateSlots(p,field,context).filter(x=>!["empty","date","time"].includes(x.code) ||
        (x.code==="date" && p[field][x.index]?.date) || (x.code==="time" && p[field][x.index]?.start && p[field][x.index]?.end));
      // 고칠 회차를 한 번에 알려 준다.
      ensure(!invalid.length,"저장하지 못했습니다. "+[...new Set(invalid.map(x=>(x.index+1)+"회차 · "+x.message))].join(" "));
    }
  }
  // 미리 작성한 초안은 명단 대조를 통과한 신청과 구분한다. 계획 저장만으로는 신청이 완료되지 않는다.
  let status=["savePlan","saveReport"].includes(op) || (found && op==="apply") ? p.status : moves[op][1] ?? p.status;
  if (op==="apply") {
    if (!p.members.length) status="draft";
    else if (p.status==="draft") status="applied";
  }
  const back=cancels.includes(op) ? beforeSubmit(p,op) : null;
  if (back) status=back.status;
  const record={action:op,by:actor.name,at:ctx.now,note};
  p.history=[...p.history,record];
  Object.assign(p,{id:p.id||ctx.id,revision:p.revision+1,status,updatedAt:ctx.now,note:back?back.note:status===p.status?p.note:note});
  return {...state,savedId:p.id,projects:[p,...state.projects.filter(q=>q.id!==p.id)]};
}

export function projectView(state,ctx) {
  const actor={...ctx.actor,reviewer:isProjectReviewer(state,ctx.actor)};
  const year=state.year;
  const base={ok:true,actor,year,today:today(ctx),prepare:!!ctx.prepare};
  const ordered=[...state.projects].sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt));
  if (actor.student) {
    const projects=ordered.filter(p=>p.status!=="withdrawn" && p.status!=="draft" && p.members.some(m=>m.sid===actor.sid && m.name===actor.name))
      .map(p=>({id:p.id,type:p.type,title:p.title,status:p.status,teacherName:p.teacherName,role:memberRole(p,actor),...studentStats(p,actor.sid),
        actual:p.status==="approved"?p.actual.filter(s=>!s.absent.includes(actor.sid)).map(({date,start,end,place})=>({date,start,end,place})):[]}));
    return {...base,projects:projects.map(p=>p.status==="approved"?p:{...p,minutes:0,count:0})};
  }
  const projects=ordered.filter(p=>actor.reviewer || p.teacherId===actor.id);
  const assigned=new Set(projects.filter(p=>p.status!=="withdrawn").flatMap(p=>p.members.map(m=>m.sid)));
  const conflicts=[];
  if (!actor.reviewer) for (const p of ordered) {
    if (p.teacherId===actor.id || !["planSubmitted","planned","reportReturned","reportSubmitted","reviewed","approved"].includes(p.status)) continue;
    const members=p.members.filter(m=>assigned.has(m.sid)).map(({sid})=>({sid}));
    if (!members.length) continue;
    const times=rows=>rows.map(({date,start,end,absent})=>({date,start,end,absent:absent.filter(s=>assigned.has(s))}));
    conflicts.push({status:p.status,members,plan:times(p.plan),actual:times(p.actual)});
  }
  const rules=state.rules||defaultRules();
  const visible=actor.reviewer?rules:{week:rules.week,lunch:rules.lunch,blocks:rules.blocks.filter(b=>
    (!b.teacherId || b.teacherId===actor.id) && (!b.sid || assigned.has(b.sid))).map(b=>({...b,label:""}))};
  return {...base,projects,conflicts,rules:visible,rulesRevision:state.rulesRevision,teachers:ctx.teachers,roster:ctx.roster,
    rosterExcluded:ctx.rosterExcluded||0,events:ctx.events,savedId:state.savedId||""};
}
export const inReview=p=>["planSubmitted","reportSubmitted","reviewed"].includes(p.status);
