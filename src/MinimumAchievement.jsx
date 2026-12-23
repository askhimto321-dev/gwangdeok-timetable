import ToolMark from "./ToolMark.jsx";
import { gradeOverrideIds } from "./gradeStudentNames.js";
import "./minimumFlow.css";
import "./minimumDesktop.css";
import LoadState from "./LoadState.jsx";
import { minimumSummary, groupMinimumRows, bulkAttendanceChanges } from "./minimumReview.js";
import React, { Suspense, lazy, useCallback, useEffect, useMemo, useState } from "react";
const PreventAttendance = lazy(() => import("./PreventAttendance.jsx"));
import {
  AlertTriangle,
  BookOpenCheck,
  Check,
  ChevronDown,
  ChevronUp,
  Database,
  CalendarCheck,
  ListChecks,
  Printer,
  Save,
  Search,
  ShieldAlert,
  Trash2,
  ShieldCheck,
  Users,
  FileSpreadsheet,
} from "lucide-react";
import { isNewUi } from "./uiMode.js";
import WorkRail from "./WorkRail.jsx";
import MinimumPrint from "./MinimumPrint.jsx";
import DetailHero from "./DetailHero.jsx";

// 새 UI: 현재 환산 점수를 막대로, 이수 기준 40%를 흰 세로선으로 보여줍니다(화면 전용).
// 회색 바탕은 아직 실시·입력되지 않은 평가 비율(100 - 반영된 비율)입니다.
function AchievementBar({ value = 0, completed = 100 }) {
  const earned = Math.max(0, Math.min(100, Number(value) || 0));
  const done = Math.max(earned, Math.min(100, Number(completed) || 0));
  const color = earned >= 40 ? "#2f8a55" : "#c0473d";
  return <span className="no-print" role="img" aria-label={`현재 ${earned.toFixed(1)}% · 반영된 평가 ${done.toFixed(0)}% · 기준 40%`} style={{ position: "relative", display: "block", height: 8, marginTop: 6, borderRadius: 999, background: "#e3e6ec", minWidth: 90 }}>
    <span style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: `${done}%`, borderRadius: 999, background: "#cdd2da" }} />
    <span style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: `${earned}%`, borderRadius: 999, background: color }} />
    <span style={{ position: "absolute", left: "40%", top: -4, width: 2, height: 16, borderRadius: 1, background: "#1f2430" }} />
  </span>;
}

const FONT='"KDRound","Pretendard","SUIT","Noto Sans KR","Apple SD Gothic Neo","Malgun Gothic",sans-serif';
const round=(value,digits=1)=>{const n=Number(value);if(!Number.isFinite(n))return null;const f=10**digits;return Math.round((n+Number.EPSILON)*f)/f};
const num=value=>{if(value==null||value==="")return null;const n=Number(value);return Number.isFinite(n)?n:null};
const txt=value=>String(value??"").trim();
const courseLabel=type=>type==="elective"?"선택과목":"공통과목";
const plannedWritten=workspace=>Array.isArray(workspace?.settings?.plannedWritten)?workspace.settings.plannedWritten:[];
const workspaceWeight=workspace=>{
  const written=(workspace?.written||[]).reduce((sum,item)=>sum+(num(item.weight)||0),0);
  const planned=plannedWritten(workspace).reduce((sum,item)=>sum+(num(item.weight)||0),0);
  const areas=(workspace?.performance?.[0]?.areas||[]).reduce((sum,item)=>sum+(num(item.weight)||0),0);
  return round(written+planned+areas,2)||0;
};
function minimumSettings(workspace,stored={}){
  const embedded=workspace?.settings?.minimumAchievement||{};
  const planned=plannedWritten(workspace)[0];
  const configured=workspaceWeight(workspace);
  return {
    nextExamLabel:stored.nextExamLabel||embedded.nextExamLabel||planned?.title||"다음 정기시험",
    nextExamWeight:num(stored.nextExamWeight)??num(embedded.nextExamWeight)??num(planned?.weight)??Math.max(0,round(100-configured,2)||0),
    nextExamMax:num(stored.nextExamMax)??num(embedded.nextExamMax)??num(planned?.maxScore)??100,
  };
}
function compactMissing(missing=[]){
  const written=missing.filter(value=>/정기|지필|고사|시험/.test(value));
  const performance=missing.filter(value=>!written.includes(value));
  return [...written.slice(0,2),...(written.length>2?[`지필 ${written.length-2}건 추가`]:[]),...(performance.length?[`수행 ${performance.length}개 미입력`]:[])];
}
function analyzeWorkspace(workspace,roster={},storedSettings={},attendance={}){
  const settings=minimumSettings(workspace,storedSettings);
  const courseType=workspace?.settings?.courseType||"common";
  const written=workspace?.written||[];
  const planned=plannedWritten(workspace);
  const performance=workspace?.performance||[];
  const areas=performance[0]?.areas||[];
  const perfMap={};
  performance.forEach(file=>Object.entries(file.students||{}).forEach(([sid,student])=>{perfMap[sid]=student}));
  const overrides=workspace?.studentOverrides||{};
  const ids=new Set(gradeOverrideIds(overrides));
  written.forEach(item=>Object.keys(item.students||{}).forEach(sid=>ids.add(sid)));
  performance.forEach(item=>Object.keys(item.students||{}).forEach(sid=>ids.add(sid)));
  const configuredWeight=workspaceWeight(workspace);
  return Array.from(ids).map(sid=>{
    const override=overrides[sid]||{};
    if(["withdrawn","transferred"].includes(override.enrollmentStatus))return null;
    const perf=perfMap[sid];
    const info=roster[sid]||{};
    const hasOverride=(object,key)=>Object.prototype.hasOwnProperty.call(object||{},key);
    let earned=0,completedWeight=0;
    const currentMissing=[];
    written.forEach(item=>{
      const score=num(hasOverride(override.writtenScores,item.id)?override.writtenScores[item.id]:item.students?.[sid]?.score),weight=num(item.weight)||0,max=num(item.maxScore)||100;
      if(score==null){currentMissing.push(item.title||"지필평가");return}
      earned+=(score/max)*weight;completedWeight+=weight;
    });
    areas.forEach(area=>{
      const score=num(hasOverride(override.areaScores,area.id)?override.areaScores[area.id]:perf?.scores?.[area.id]),weight=num(area.weight)||0,max=num(area.maxScore)||100;
      if(score==null){currentMissing.push(area.name||"수행평가");return}
      earned+=(score/max)*weight;completedWeight+=weight;
    });
    earned=round(earned,2)||0;completedWeight=round(completedWeight,2)||0;
    const pending=planned.map(item=>`${item.title||"미등록 정기시험"}(미등록)`);
    const complete=currentMissing.length===0&&pending.length===0&&Math.abs(configuredWeight-100)<1e-9;
    const officialScore=complete?Math.round(earned):null;
    const nextWeight=Math.max(0,num(settings.nextExamWeight)||0);
    const nextMax=Math.max(1,num(settings.nextExamMax)||100);
    let needed=null,academicStatus="not-applicable",academicLabel="학업성취율 기준 미적용";
    if(courseType==="common"){
      if(complete){
        academicStatus=officialScore>=40?"reached":"fail";
        academicLabel=officialScore>=40?`학업성취율 도달 · ${officialScore}점`:`학업성취율 미도달 · ${officialScore}점`;
      }else if(currentMissing.length){
        academicStatus="check";academicLabel="현재까지 실시한 평가의 미입력 점수 확인 필요";
      }else if(nextWeight>0){
        needed=round(((40-earned)/nextWeight)*nextMax,1);
        if(needed<=0){academicStatus="reached";academicLabel="현재 입력 점수만으로 40% 도달"}
        else if(needed>nextMax){academicStatus="fail";academicLabel=`${settings.nextExamLabel} 만점으로도 40% 도달 불가`}
        else{academicStatus="risk";academicLabel=`${settings.nextExamLabel} ${needed}점 이상 필요`}
      }else{academicStatus="check";academicLabel="다음 시험 반영비율 또는 미입력 평가 확인 필요"}
    }
    const attend=attendance?.[sid]||{};
    const attendanceStatus=attend.status||"확인필요";
    let overallStatus="check",overall="확인 필요";
    if(attendanceStatus==="미도달"){overallStatus="fail";overall="출결 미도달"}
    else if(courseType==="common"&&academicStatus==="fail"){overallStatus="fail";overall="최소성취수준 미도달"}
    else if(courseType==="common"&&academicStatus==="risk"){overallStatus="risk";overall="최소성취수준 주의 대상자"}
    else if(attendanceStatus==="도달"&&(courseType==="elective"||academicStatus==="reached")){overallStatus="reached";overall="이수 기준 도달"}
    return {
      workspaceId:workspace.id,subject:workspace.subject,courseType,sid,
      name:override.name||perf?.name||info.name||"",classNumber:num(override.classNumber)||perf?.classNumber||Number(String(sid).slice(1,3))||info.class||null,
      number:num(override.number)||perf?.number||Number(String(sid).slice(3,5))||info.number||null,
      earned,completedWeight,officialScore,complete,currentMissing,pending,
      missing:compactMissing([...currentMissing,...pending]),needed,academicStatus,academicLabel,
      attendanceStatus,attendanceNote:attend.note||"",overall,overallStatus,settings,
    };
  }).filter(Boolean).sort((a,b)=>(a.classNumber||99)-(b.classNumber||99)||(a.number||99)-(b.number||99)||a.sid.localeCompare(b.sid));
}

export default function MinimumAchievement({weeklyOf=null,db={},accounts={},persist,actor,accessRole="teacher",grade="2",setGrade,allowedGrades=["1","2","3"],roster={},allRosters={},homeroomClass="",showToast,onOpenGradeCalc}){
  const mergedRoster=useMemo(()=>{const out={};Object.values(allRosters||{}).forEach(value=>Object.assign(out,value||{}));return Object.keys(out).length?out:roster},[allRosters,roster]);
  const isManager=["admin","department","monitor","gradeHead"].includes(accessRole)||actor?.teacherRole==="gradeHead";
  const isHomeroom=accessRole==="teacher"&&!!homeroomClass;
  const canManageAttendance=isManager||isHomeroom;
  const allWorkspaces=useMemo(()=>Object.values(db.teacherGradeWorkspaces||{})
    .filter(item=>String(item.grade)===String(grade))
    .filter(item=>isManager||isHomeroom||item.ownerId===actor?.id)
    .sort((a,b)=>String(a.subject||"").localeCompare(String(b.subject||""),"ko")),[db.teacherGradeWorkspaces,grade,isManager,isHomeroom,actor?.id]);
  // 새 UI: 현황 확인을 페이지(요약·주의 대상 → 학생별 최종 확인 → 출결 일괄 반영)로 나눕니다. 라이트(NEW)는 현재 페이지와 해당 조회 범위를 인쇄합니다.
  const [minPage,setMinPage]=useState("overview");
  const mOff=key=>isNewUi()&&minPage!==key?" kdn-mpage-off":"";
  const [subjectFilter,setSubjectFilter]=useState("all");
  const [classFilter,setClassFilter]=useState(isHomeroom?String(homeroomClass):"all");
  const [statusFilter,setStatusFilter]=useState("attention");
  const [query,setQuery]=useState("");
  const [showAllAttention,setShowAllAttention]=useState(false);
  const [saving,setSaving]=useState(false);
  const [attendanceDraft,setAttendanceDraft]=useState(db.minimumAchievementAttendance||{});
  const [bulkClass,setBulkClass]=useState(isHomeroom?String(homeroomClass):"all");
  const [bulkSubjectIds,setBulkSubjectIds]=useState([]);
  const [bulkStudentIds,setBulkStudentIds]=useState([]);
  const [bulkStudentQuery,setBulkStudentQuery]=useState("");
  const [bulkNote,setBulkNote]=useState("");
  useEffect(()=>{
    setBulkSubjectIds([]);
    setBulkStudentIds([]);
    setBulkStudentQuery("");
    setBulkNote("");
    setBulkClass(isHomeroom?String(homeroomClass):"all");
  },[grade,isHomeroom,homeroomClass]);
  const compact = isNewUi();
  const [route, setRoute] = useState(null);
  const [view, setView] = useState("prevent");
  const [preventStep, setPreventStep] = useState("");
  const onPreventView = useCallback((name, step) => { setView(name); setPreventStep(step || ""); }, []);
  const openPrevention = target => {setRoute({target});setPanelMode("prevent");};
  const [panelMode,setPanelMode]=useState("prevent");
  const [menuOpen, setMenuOpen] = useState(false);
  const scopeTitle = ({ prevent: view === "matrix" ? "과목별 현황" : view === "plan" ? "추가학습 계획서" : "출결·예방지도", status: "현황 확인", data: "데이터 관리" })[panelMode];
  const planVisible = compact && panelMode === "prevent" && view === "plan";
  useEffect(() => { setMenuOpen(false); }, [planVisible, grade]);
  const [dataSubjectFilter,setDataSubjectFilter]=useState("all");
  const [dataClassFilter,setDataClassFilter]=useState("all");
  useEffect(()=>setAttendanceDraft(db.minimumAchievementAttendance||{}),[db.minimumAchievementAttendance]);
  useEffect(()=>{if(isHomeroom){setClassFilter(String(homeroomClass));setBulkClass(String(homeroomClass))}},[isHomeroom,homeroomClass]);
  useEffect(()=>{if(subjectFilter!=="all"&&!allWorkspaces.some(item=>item.id===subjectFilter))setSubjectFilter("all")},[allWorkspaces,subjectFilter]);

  const allRows=useMemo(()=>allWorkspaces.flatMap(workspace=>analyzeWorkspace(
    workspace,mergedRoster,db.minimumAchievementSettings?.[workspace.id]||{},attendanceDraft?.[workspace.id]||{}
  )),[allWorkspaces,mergedRoster,db.minimumAchievementSettings,attendanceDraft]);
  // 출결·예방지도 탭에 넘길 학생별 공통과목 학업성취율(40%) 판정
  const academicsBySid=useMemo(()=>{const out={};allRows.forEach(row=>{(out[row.sid]=out[row.sid]||[]).push({subject:row.subject,courseType:row.courseType,status:row.academicStatus,label:row.academicLabel,score:row.complete&&Number.isFinite(row.officialScore)?row.officialScore:null})});return out},[allRows]);
  const classes=useMemo(()=>Array.from(new Set(allRows.map(row=>row.classNumber).filter(Boolean))).sort((a,b)=>a-b),[allRows]);
  const scopedRows=useMemo(()=>allRows.filter(row=>{
    if(isHomeroom&&String(row.classNumber)!==String(homeroomClass))return false;
    if(subjectFilter!=="all"&&row.workspaceId!==subjectFilter)return false;
    if(classFilter!=="all"&&String(row.classNumber)!==String(classFilter))return false;
    const q=txt(query).toLowerCase();if(q&&!`${row.sid} ${row.name} ${row.subject}`.toLowerCase().includes(q))return false;
    return true;
  }),[allRows,isHomeroom,homeroomClass,subjectFilter,classFilter,query]);
  const attentionRows=useMemo(()=>scopedRows.filter(row=>["risk","fail"].includes(row.overallStatus)),[scopedRows]);
  const visibleRows=useMemo(()=>scopedRows.filter(row=>{
    if(statusFilter==="attention")return ["risk","fail"].includes(row.overallStatus);
    return statusFilter==="all"||row.overallStatus===statusFilter;
  }),[scopedRows,statusFilter]);
  const summary=useMemo(()=>minimumSummary(scopedRows),[scopedRows]);
  const studentGroups=useMemo(()=>groupMinimumRows(visibleRows),[visibleRows]);
  const visibleStudents=new Set(visibleRows.map(row=>row.sid)).size;
  const canEditRow=row=>isManager||(isHomeroom&&String(row.classNumber)===String(homeroomClass));
  const updateAttendance=(row,patch)=>setAttendanceDraft(current=>({
    ...current,[row.workspaceId]:{...(current?.[row.workspaceId]||{}),[row.sid]:{...(current?.[row.workspaceId]?.[row.sid]||{}),...patch,updatedBy:actor?.name||actor?.id,updatedAt:new Date().toISOString()}}
  }));
  const saveAttendance=async()=>{
    if(!canManageAttendance){showToast?.("학급담임 또는 관리자만 과목별 출결을 저장할 수 있습니다.","error");return}
    setSaving(true);
    try {
      if (await persist({minimumAchievementAttendance:attendanceDraft})) showToast?.("최소성취수준 출결 확인 내용을 저장했습니다.","success");
    } catch { showToast?.("출결을 저장하지 못했습니다. 입력 내용을 확인하고 다시 저장해 주세요.","error"); }
    finally { setSaving(false); }
  };
  const printDashboard=()=>{
    document.body.classList.add("print-minimum-dashboard");
    let cleaned=false;
    const cleanup=()=>{if(cleaned)return;cleaned=true;document.body.classList.remove("print-minimum-dashboard")};
    window.addEventListener("afterprint",cleanup,{once:true});
    window.setTimeout(()=>window.print(),60);
    window.setTimeout(cleanup,4000);
  };
  const previewRows=showAllAttention?attentionRows:attentionRows.slice(0,12);

  // 학급·과목이 바뀔 때만 선택 범위를 재검증한다. 이름 검색은 표시할 명단만 좁힌다.
  const bulkCandidates=useMemo(()=>{
    const map=new Map();
    allRows.forEach(row=>{
      if(isHomeroom&&String(row.classNumber)!==String(homeroomClass))return;
      if(bulkClass!=="all"&&String(row.classNumber)!==String(bulkClass))return;
      if(bulkSubjectIds.length&&!bulkSubjectIds.includes(row.workspaceId))return;
      if(!map.has(row.sid))map.set(row.sid,{sid:row.sid,name:row.name,classNumber:row.classNumber,number:row.number});
    });
    return Array.from(map.values()).sort((a,b)=>(a.classNumber||99)-(b.classNumber||99)||(a.number||99)-(b.number||99));
  },[allRows,isHomeroom,homeroomClass,bulkClass,bulkSubjectIds]);
  const bulkStudents=useMemo(()=>{
    const q=txt(bulkStudentQuery).toLowerCase();
    return q ? bulkCandidates.filter(row=>`${row.sid} ${row.name} ${row.classNumber} ${row.number}`.toLowerCase().includes(q)) : bulkCandidates;
  },[bulkCandidates,bulkStudentQuery]);
  useEffect(()=>{
    const allowed=new Set(bulkCandidates.map(student=>student.sid));
    setBulkStudentIds(current=>current.filter(sid=>allowed.has(sid)));
  },[bulkCandidates]);
  const hiddenSelectionCount=bulkStudentIds.length-bulkStudents.filter(student=>bulkStudentIds.includes(student.sid)).length;
  const selectSearchResults=()=>setBulkStudentIds(current=>[...new Set([...current,...bulkStudents.map(student=>student.sid)])]);
  const toggleBulkSubject=id=>setBulkSubjectIds(current=>current.includes(id)?current.filter(value=>value!==id):[...current,id]);
  const toggleBulkStudent=sid=>setBulkStudentIds(current=>current.includes(sid)?current.filter(value=>value!==sid):[...current,sid]);
  const bulk = useMemo(()=>bulkAttendanceChanges(allRows,bulkClass,bulkSubjectIds,bulkStudentIds,bulkNote),
    [allRows,bulkClass,bulkSubjectIds,bulkStudentIds,bulkNote]);
  const applyBulkAttendance=async()=>{
    if(!canManageAttendance){showToast?.("학급담임 또는 관리자만 출결을 입력할 수 있습니다.","error");return}
    if(bulkClass==="all"){showToast?.("한 개 학급을 먼저 선택해주세요.","error");return}
    if(!bulkSubjectIds.length){showToast?.("출결을 반영할 과목을 한 개 이상 선택해주세요.","error");return}
    if(!bulk.changes.length)return;
    if(bulk.replaced && !window.confirm(`${bulkClass}반 출결 중 기존 기록 ${bulk.replaced}건이 바뀝니다. 미도달 ${bulk.fail}건, 도달 ${bulk.reached}건으로 반영할까요?`))return;
    const now=new Date().toISOString();
    const next={...attendanceDraft};
    const touched=new Set();
    for (const {workspaceId,sid,status,note} of bulk.changes) {
      if (!touched.has(workspaceId)) next[workspaceId]={...next[workspaceId]};
      touched.add(workspaceId);
      next[workspaceId][sid]={...next[workspaceId][sid],status,note,updatedBy:actor?.name||actor?.id,updatedAt:now};
    }
    setSaving(true);
    try {
      if(await persist({minimumAchievementAttendance:next})){
        showToast?.(`${bulkClass}반 출결 ${bulk.changes.length}건을 저장했습니다.`,"success");
      }
    } catch { showToast?.("출결을 저장하지 못했습니다. 다시 반영해 주세요.","error"); }
    finally { setSaving(false); }
  };

  const gradeTabs=Array.from(new Set((allowedGrades||[grade]).map(String))).filter(value=>["1","2","3"].includes(value));
  const managedRows=useMemo(()=>allRows.filter(row=>{
    if(dataSubjectFilter!=="all"&&row.workspaceId!==dataSubjectFilter)return false;
    if(dataClassFilter!=="all"&&String(row.classNumber)!==String(dataClassFilter))return false;
    return true;
  }),[allRows,dataSubjectFilter,dataClassFilter]);
  const managedGroups=useMemo(()=>{
    const groups=new Map();
    managedRows.forEach(row=>{const key=`${row.workspaceId}:${row.classNumber||"-"}`;if(!groups.has(key))groups.set(key,{workspaceId:row.workspaceId,subject:row.subject,classNumber:row.classNumber,total:0,risk:0,fail:0,check:0,reached:0});const item=groups.get(key);item.total+=1;item[row.overallStatus]=(item[row.overallStatus]||0)+1});
    return Array.from(groups.values()).sort((a,b)=>String(a.subject).localeCompare(String(b.subject),"ko")||(a.classNumber||99)-(b.classNumber||99));
  },[managedRows]);
  const resetMinimumData=async()=>{
    if(!isManager){showToast?.("관리자·부서·학년부장만 학년 데이터를 초기화할 수 있습니다.","error");return}
    if(!window.confirm(`${grade}학년 최성보 출결·설정 데이터를 초기화할까요? 성적 공동 저장본은 유지됩니다.`))return;
    const ids=new Set(allWorkspaces.map(item=>item.id));
    const nextAttendance={...(db.minimumAchievementAttendance||{})};
    const nextSettings={...(db.minimumAchievementSettings||{})};
    ids.forEach(id=>{delete nextAttendance[id];delete nextSettings[id]});
    const ok=await persist?.({minimumAchievementAttendance:nextAttendance,minimumAchievementSettings:nextSettings});
    if(ok!==false){setAttendanceDraft(nextAttendance);showToast?.(`${grade}학년 최성보 데이터를 초기화했습니다.`,"success")};
  };
  const resetFilteredAttendance=async()=>{
    if(!canManageAttendance)return;
    if(!window.confirm("현재 과목·학급 조건의 출결 확인 데이터를 초기화할까요?"))return;
    const next={...attendanceDraft};
    const targetIds=dataSubjectFilter==="all"?allWorkspaces.map(item=>item.id):[dataSubjectFilter];
    targetIds.forEach(workspaceId=>{
      if(dataClassFilter==="all"){delete next[workspaceId];return}
      const current={...(next[workspaceId]||{})};
      Object.keys(current).forEach(sid=>{const row=allRows.find(item=>item.workspaceId===workspaceId&&item.sid===sid);if(row&&String(row.classNumber)===String(dataClassFilter))delete current[sid]});
      if(Object.keys(current).length)next[workspaceId]=current;else delete next[workspaceId];
    });
    const ok=await persist?.({minimumAchievementAttendance:next});
    if(ok!==false){setAttendanceDraft(next);showToast?.("선택 조건의 출결 확인 데이터를 초기화했습니다.","success")};
  };

  // 출결 입력·출석부·계획서 단계에는 그 화면의 인쇄와 내려받기가 따로 있다.
  const stepPrints = compact && panelMode === "prevent" && ["attend", "book", "plan"].includes(preventStep);
  return <div className="minimum-achievement minimum-dashboard-print-area" data-plan={planVisible || undefined} style={ui.root}>
    <style>{css}</style>
    <header className="minimum-hero" style={ui.hero}>
      <div style={ui.heroCopy}><span style={ui.eyebrow}>최소성취수준</span><h2>{compact ? <>
        <span className="minimum-work-title"><ToolMark tool="minimum"/>최소성취수준</span>
        <span className="minimum-local-title">{scopeTitle}</span>
        <small className="kdr-h2-chip is-scope"><span>{grade}학년</span><span className="minimum-scope-title">{scopeTitle}</span></small>
      </> :`${grade}학년 최성보 현황`}</h2><p>{panelMode === "prevent" && view === "plan" ? "과목별 차시와 담당 교사를 입력하고 계획서를 한글 파일로 받습니다."
        : panelMode === "data" ? "과목별 성적과 출결 자료를 확인하고 관리합니다."
        : "학급별·과목별 주의 대상과 미도달 학생을 확인합니다."}</p></div>
      <div className="minimum-hero-actions" style={ui.heroActions}>
        {planVisible && <button type="button" className="minimum-switch" aria-expanded={menuOpen} onClick={()=>setMenuOpen(v=>!v)}>{grade}학년 · 메뉴 <ChevronDown size={14}/></button>}
        {!stepPrints && <button type="button" className="no-minimum-dashboard-print" style={ui.printButton} onClick={printDashboard}><Printer size={15}/>인쇄·PDF</button>}{panelMode==="status"&&(!isNewUi()||minPage==="detail")&&<button type="button" className="no-minimum-dashboard-print" style={{...ui.saveButton,...((!canManageAttendance||saving)?ui.saveButtonDisabled:{})}} disabled={!canManageAttendance||saving} onClick={saveAttendance}><Save size={15}/>{saving?"저장 중":"출결 확인 저장"}</button>}</div>
    </header>
    {isNewUi()&&<WorkRail label="최소성취수준 메뉴" groups={[
      {label:"최소성취수준",items:[
        ...(compact ? [{key:"matrix",label:"과목별 현황",icon:<ListChecks size={18}/>,active:panelMode==="prevent"&&view==="matrix",onClick:()=>openPrevention("matrix")}] : []),
        {key:"prevent",label:"출결·예방지도",icon:<CalendarCheck size={18}/>,active:panelMode==="prevent"&&view==="prevent",onClick:()=>compact?openPrevention("summary"):setPanelMode("prevent"),badge:new Date()<=new Date("2026-12-18T23:59:59")?{kind:"new",title:"예방지도 출석부가 새로 바뀌었어요"}:null},
        ...(compact ? [{key:"plan",label:"추가학습 계획서",icon:<BookOpenCheck size={18}/>,active:panelMode==="prevent"&&view==="plan",onClick:()=>openPrevention("plan")}] : []),
        {key:"status",label:"현황 확인",icon:<ShieldCheck size={18}/>,active:panelMode==="status",onClick:()=>setPanelMode("status")},
        {key:"data",label:"데이터 관리",icon:<Database size={18}/>,active:panelMode==="data",onClick:()=>setPanelMode("data")},
      ]},
      {label:"바로가기",items:[onOpenGradeCalc&&{key:"calc",label:"성적 산출",external:"선생님 ZONE",icon:<FileSpreadsheet size={18}/>,onClick:onOpenGradeCalc}]},
    ]} footer={gradeTabs.length>1?<div className="kdr-scope"><span className="kdr-h">보는 학년</span><div className="kdr-sel"><select aria-label="보는 학년" value={String(grade)} onChange={event=>setGrade?.(event.target.value)}>{gradeTabs.map(value=><option key={value} value={value}>{value}학년</option>)}</select></div></div>:null}/>}
    <div className="no-minimum-dashboard-print minimum-module-toolbar" data-expanded={menuOpen} style={ui.moduleToolbar}>
      <div style={ui.moduleTabs}><button type="button" onClick={()=>compact?openPrevention("summary"):setPanelMode("prevent")} style={{...ui.moduleTab,...(panelMode==="prevent"?ui.moduleTabActive:{})}}><CalendarCheck size={14}/> 출결·예방지도</button><button type="button" onClick={()=>setPanelMode("status")} style={{...ui.moduleTab,...(panelMode==="status"?ui.moduleTabActive:{})}}><ShieldCheck size={14}/> 현황 확인</button><button type="button" onClick={()=>setPanelMode("data")} style={{...ui.moduleTab,...(panelMode==="data"?ui.moduleTabActive:{})}}><Database size={14}/> 데이터 관리</button>{onOpenGradeCalc&&<button type="button" className="minimum-open-gradecalc" title="선생님 ZONE 성적 산출로 이동" onClick={onOpenGradeCalc} style={{...ui.moduleTab,marginLeft:6}}><FileSpreadsheet size={14}/> 성적 산출 ↗</button>}</div>
      <div style={ui.gradeTabs}><span>학년</span>{gradeTabs.map(value=><button key={value} type="button" onClick={()=>setGrade?.(value)} style={{...ui.gradeTab,...(String(grade)===value?ui.gradeTabActive:{})}}>{value}학년</button>)}</div>
    </div>
    {panelMode==="prevent"&&<Suspense fallback={<LoadState title="예방지도 출결"/>}><PreventAttendance route={route} onView={onPreventView} grade={grade} siteDb={db} accounts={accounts} academics={academicsBySid} roster={mergedRoster} academicCalendar={db.academicCalendar||{}} weeklyOf={weeklyOf} actor={actor} showToast={showToast}/></Suspense>}
    {panelMode==="status"&&<>
    {isNewUi() && <MinimumPrint>{()=>{
      const attendance = minPage === "attendance" && canManageAttendance;
      const overview = minPage === "overview";
      const title = attendance ? "출결 일괄 반영" : overview ? "요약 · 주의 대상" : "학생별 최종 확인";
      const selectedClass = attendance ? bulkClass : classFilter;
      const selectedIds = new Set(bulkStudents.map(student=>student.sid));
      const selectedFail = new Set(bulkStudentIds);
      // 출결 탭은 별도 학급·과목·검색 조건을 사용한다. 선택 전에는 다른 탭의 명단을 출력하지 않는다.
      const scope = attendance ? allRows.filter(row=>String(row.classNumber)===bulkClass &&
        bulkSubjectIds.includes(row.workspaceId) && selectedIds.has(row.sid)) : scopedRows;
      const rows = attendance ? scope : overview ? attentionRows : visibleRows;
      const {risk,fail,check,reached,percent}=minimumSummary(scope);
      const pct = percent == null ? "—" : percent+"%";
      const subject = attendance ? allWorkspaces.filter(w=>bulkSubjectIds.includes(w.id)).map(w=>w.subject).join(", ") || "과목 미선택"
        : allWorkspaces.find(w=>w.id===subjectFilter)?.subject || "전체 과목";
      const search = txt(attendance ? bulkStudentQuery : query);
      const status = {attention:"주의·미도달",risk:"주의 대상자",fail:"미도달",check:"확인 필요",reached:"도달",all:"전체"};
      return <>
        <h1>최소성취수준 · {grade}학년 · {title}</h1>
        <p>{selectedClass==="all"?"전체 학급":selectedClass+"반"} · {subject}{search && " · 검색 “"+search+"”"}</p>
        <div className="ln-min-summary">
          <p><strong>공통과목</strong> 출석 2/3 이상 및 성취율 40% 이상　 <strong>선택과목</strong> 출석 2/3 이상</p>
          <p>조회 범위 · 과목 {new Set(scope.map(r=>r.workspaceId)).size}개 · 학생 {new Set(scope.map(r=>r.sid)).size}명 · 판정 {scope.length}건</p>
          <p>도달률 {pct} · 도달 {reached}건 · 주의 {risk}건 · 미도달 {fail}건 · 확인 필요 {check}건</p>
        </div>
        {attendance ? <>
          <h2>출결 반영 전 확인 · 조회 {rows.length}건</h2>
          {!rows.length ? <p>{bulkClass==="all"||!bulkSubjectIds.length ? "학급과 과목을 선택한 후 인쇄해 주세요." : "조회 조건에 맞는 학생이 없습니다."}</p> : <>
            <p>저장 전 선택 기준입니다.{search && " 검색 결과만 표시합니다."}{hiddenSelectionCount>0 && ` 검색 밖의 미도달 선택 ${hiddenSelectionCount}명은 표에서 제외했습니다.`}</p>
            <table style={{lineHeight:1.14}}>
              <thead><tr><th>학번</th><th>이름</th><th>과목</th><th>현재 출결</th><th>반영 예정</th></tr></thead>
              <tbody>{rows.map(r=><tr key={r.workspaceId+"-"+r.sid}>
                <td>{r.sid}</td><td>{r.name || "이름 미연결"}</td><td>{r.subject}</td>
                <td>{r.attendanceStatus}</td><td>{selectedFail.has(r.sid)?"미도달":"도달"}</td>
              </tr>)}</tbody>
            </table>
          </>}
        </> : <>
          <h2>{overview ? "주의·미도달" : status[statusFilter]} · 조회 {rows.length}건</h2>
          {!rows.length ? <p>조회 조건에 맞는 학생이 없습니다.</p> : <table>
            <thead><tr><th>학번</th><th>이름</th><th>과목</th><th>유형</th><th>현재 환산</th><th>학업 판정</th><th>과목 출결</th><th>최종 판정</th></tr></thead>
            <tbody>{rows.map(r=><tr key={r.workspaceId+"-"+r.sid}>
              <td>{r.sid}</td><td>{r.name || "이름 미연결"}</td><td>{r.subject}</td><td>{courseLabel(r.courseType)}</td>
              <td>{r.earned.toFixed(2)}{r.missing.length>0 && <small>미입력 {r.missing.length}건</small>}</td>
              <td>{r.academicLabel}</td><td>{r.attendanceStatus}</td><td>{r.overall}</td>
            </tr>)}</tbody>
          </table>}
        </>}
      </>;
    }}</MinimumPrint>}
    {isNewUi()&&!!allWorkspaces.length&&<div className="kdn-search-steps kdn-substeps no-minimum-dashboard-print" role="tablist" aria-label="최성보 현황 페이지" style={{margin:"4px 0 14px"}}>
      {[["overview","요약 · 주의 대상",`주의·미도달 ${attentionRows.length}건`],["detail","학생별 최종 확인",`${visibleRows.length}건`],...(canManageAttendance?[["attendance","출결 일괄 반영","학급별 출결 처리"]]:[])].map(([key,label,note],index)=><button key={key} type="button" role="tab" aria-selected={minPage===key} className={minPage===key?"is-active":""} onClick={()=>setMinPage(key)}><span>{index+1}</span><b>{label}</b><small>{note}</small></button>)}
    </div>}
    {isNewUi()&&!!allWorkspaces.length&&minPage==="overview"&&
      <DetailHero tone="m" chip={isHomeroom?`${homeroomClass}반 담임`:`${grade}학년`} chipIcon={<ShieldCheck aria-hidden="true"/>} title="최소성취수준 현황" sub="공통과목 출석 2/3 + 성취율 40% · 선택과목 출석 2/3"
        ring={{value:summary.percent??0,label:summary.percent==null?"—":summary.percent+"%",small:"도달",aria:`판정 ${scopedRows.length}건 중 도달 ${summary.reached}건`}}
        stats={[["과목",`${summary.subjects}개`],["학생",`${summary.students}명`],["주의",`${summary.risk}건`,summary.risk>0],["미도달",`${summary.fail}건`,summary.fail>0]]}/>}
    <section className={`minimum-rule-grid${mOff("overview")}`} style={ui.ruleGrid}>
      <div style={ui.ruleCard}><span style={ui.ruleIcon}><ShieldCheck size={18}/></span><div style={ui.ruleCopy}><span style={ui.commonRuleBadge}>공통과목</span><strong>출석 2/3 이상 + 성취율 40% 이상</strong><small>두 기준을 모두 충족해야 합니다.</small></div></div>
      <div style={ui.ruleCard}><span style={{...ui.ruleIcon,...ui.electiveIcon}}><BookOpenCheck size={18}/></span><div style={ui.ruleCopy}><span style={ui.electiveRuleBadge}>선택과목</span><strong>출석 2/3 이상</strong><small>학업성취율 기준은 적용하지 않습니다.</small></div></div>
    </section>
    {!allWorkspaces.length?<div style={ui.empty}><BookOpenCheck size={34}/><b>학교에 반영된 과목 성적이 없습니다.</b><span>과목 담당 교사가 선생님 ZONE에서 ‘공동 작업 저장’을 눌러야 표시됩니다.</span>{onOpenGradeCalc&&<button type="button" onClick={onOpenGradeCalc} style={ui.emptyAction}>성적 산출로 이동 ›</button>}</div>:<>
      <section className={`no-minimum-dashboard-print minimum-filter-section${isNewUi()&&minPage==="attendance"?" kdn-mpage-off":""}`} style={ui.section}>
        <div style={ui.filterHeader}><div className="minimum-filter-title"><b>최종 확인 필터</b><span>학생·과목·판정 상태를 조합해 확인합니다.</span></div><span style={ui.roleBadge}>{isHomeroom?`${homeroomClass}반 담임`:"학년 전체 권한"}</span></div>
        <div style={ui.toolbar}>
          <div className="minimum-search-box" style={ui.search}><span style={ui.searchIcon}><Search size={15}/></span><label><b>학생·과목 검색</b><input value={query} onChange={event=>setQuery(event.target.value)} placeholder="이름 또는 과목명 입력"/></label></div>
          <select aria-label="과목 필터" value={subjectFilter} onChange={event=>setSubjectFilter(event.target.value)}><option value="all">전체 과목</option>{allWorkspaces.map(item=><option key={item.id} value={item.id}>{item.subject} · {courseLabel(item.settings?.courseType)}</option>)}</select>
          {!isHomeroom&&<select aria-label="학급 필터" value={classFilter} onChange={event=>setClassFilter(event.target.value)}><option value="all">전체 반</option>{classes.map(value=><option key={value} value={String(value)}>{value}반</option>)}</select>}
          <select aria-label="상태 필터" value={statusFilter} onChange={event=>setStatusFilter(event.target.value)}><option value="attention">주의·미도달</option><option value="risk">주의 대상자</option><option value="fail">미도달</option><option value="check">확인 필요</option><option value="reached">도달</option><option value="all">전체</option></select>
        </div>
        <div className="minimum-metric-grid" style={ui.metrics}><Metric label="조회 학생" value={`${visibleStudents}명`} caption="현재 필터 결과"/><Metric label="주의" value={`${summary.risk}건`} tone="warn" caption="다음 평가 점수 확인"/><Metric label="미도달" value={`${summary.fail}건`} tone="bad" caption="학업 또는 출결 미도달"/><Metric label="확인 필요" value={`${summary.check}건`} caption="출결·미입력 자료 확인"/><Metric label="도달" value={`${summary.reached}건`} tone="good" caption="이수 기준 충족"/></div>
      </section>

      {canManageAttendance&&<section className={`no-minimum-dashboard-print${mOff("attendance")}`} style={{...ui.section,...ui.bulkSection}}>
        <div style={ui.bulkHeader}><div className="minimum-bulk-title"><span style={ui.bulkIcon}><ListChecks size={18}/></span><div><b>학급별 출결 일괄 반영</b><small>출결 미도달 학생만 선택하면, 같은 학급의 나머지 학생은 자동으로 출결 도달 처리됩니다.</small></div></div><span style={ui.roleBadge}>{isHomeroom?`${homeroomClass}반 입력`:"전체 학급 입력"}</span></div>
        <div className="minimum-bulk-grid" style={ui.bulkGrid}>
          <div className="minimum-bulk-target-panel">
            <label className="minimum-bulk-step"><b><em>1</em> 학급 선택</b><select value={bulkClass} disabled={isHomeroom} onChange={event=>{setBulkClass(event.target.value);setBulkStudentIds([]);setBulkStudentQuery("");setBulkNote("")}}><option value="all">전체 반</option>{classes.map(value=><option key={value} value={String(value)}>{value}반</option>)}</select></label>
            <div className="minimum-bulk-step"><b><em>2</em> 과목 선택 <small>{bulkSubjectIds.length}개 선택</small></b><div className="bulk-subject-grid" style={ui.checkGrid}>{allWorkspaces.map(item=><button key={item.id} type="button" aria-pressed={bulkSubjectIds.includes(item.id)} className={bulkSubjectIds.includes(item.id)?"is-selected":""} onClick={()=>toggleBulkSubject(item.id)}><span>{bulkSubjectIds.includes(item.id)?<Check size={12}/>:null}</span><b>{item.subject}</b><small>{courseLabel(item.settings?.courseType)}</small></button>)}</div></div>
          </div>
          <div className="minimum-bulk-student-panel">
            <div className="bulk-student-head" style={ui.bulkStudentHead}><b><em>3</em> 출결 미도달 학생 선택 <small aria-live="polite">{bulkStudentIds.length}명 선택{hiddenSelectionCount>0 && ` · 검색 밖 ${hiddenSelectionCount}명`}</small></b><div><button type="button" onClick={selectSearchResults}>검색 결과 전체</button><button type="button" onClick={()=>setBulkStudentIds([])}>전체 선택 해제</button></div></div>
            <div className="minimum-mini-search" style={ui.miniSearch}><Search size={13}/><input value={bulkStudentQuery} onChange={event=>setBulkStudentQuery(event.target.value)} placeholder="이름 또는 반·번호 검색"/></div>
            <div className="bulk-student-grid" style={ui.studentCheckGrid}>{bulkStudents.map(student=><button key={student.sid} type="button" aria-pressed={bulkStudentIds.includes(student.sid)} className={bulkStudentIds.includes(student.sid)?"is-selected":""} onClick={()=>toggleBulkStudent(student.sid)}><span>{bulkStudentIds.includes(student.sid)?<Check size={11}/>:null}</span><b>{student.name||student.sid}</b><small>{student.classNumber}반 {student.number}번</small></button>)}</div>
          </div>
          <div className="minimum-bulk-apply-row is-class-apply">
            <b><em>4</em> 학급 반영</b>
            <div className="minimum-auto-attendance-note"><strong>미도달</strong><span>{bulk.fail}건</span><strong>도달</strong><span>{bulk.reached}건</span></div>
            <input value={bulkNote} onChange={event=>setBulkNote(event.target.value)} placeholder="미도달 공통 사유·메모 (선택)"/>
            <button type="button" style={{...ui.bulkApplyButton,...((!bulk.changes.length||saving)?{opacity:.58,cursor:"not-allowed"}:{})}} disabled={!bulk.changes.length||saving} onClick={applyBulkAttendance}>{saving?"저장 중":bulkClass==="all"?"학급 선택 필요":!bulkSubjectIds.length?"과목 선택 필요":!bulk.changes.length?"변경 없음":`${bulkClass}반 출결 ${bulk.changes.length}건 저장·반영`}</button>
          </div>
        </div>
      </section>}

      {isNewUi()&&!!attentionRows.length&&(()=>{
        // 한눈에 보기: 과목 × 반 색 칸(미도달은 빨강, 주의는 주황 · 많을수록 진하게). 칸을 누르면 그 과목·반 학생 확인으로.
        const subs=[...new Map(attentionRows.map(row=>[row.workspaceId,row.subject])).entries()];
        const cls=[...new Set(attentionRows.map(row=>row.classNumber).filter(Boolean))].sort((a,b)=>a-b);
        const cell=(ws,c)=>{const list=attentionRows.filter(row=>row.workspaceId===ws&&String(row.classNumber)===String(c));return {fail:list.filter(row=>row.overallStatus==="fail").length,risk:list.filter(row=>row.overallStatus==="risk").length}};
        const max=Math.max(1,...subs.flatMap(([ws])=>cls.map(c=>{const v=cell(ws,c);return v.fail+v.risk})));
        return <section className={`kdm-heat no-minimum-dashboard-print${mOff("overview")}`} aria-label="과목·반별 주의·미도달">
          <div className="hd"><b>어디가 급한가요</b><span className="lg"><i className="f"/>미도달<i className="r"/>주의 · 진할수록 많아요</span></div>
          <div className="tw"><table className="ln-room-grid" style={{"--room-count":cls.length}}><thead><tr><th scope="col">과목</th>{cls.map(c=><th key={c} scope="col">{c}반</th>)}<th scope="col">합계</th></tr></thead>
            <tbody>{subs.map(([ws,name])=>{let tf=0,tr=0;return <tr key={ws}><th scope="row">{name}</th>{cls.map(c=>{const v=cell(ws,c);tf+=v.fail;tr+=v.risk;const n=v.fail+v.risk;return <td key={c}>{n?<button type="button" className={v.fail?"f":"r"} style={{"--a":(0.14+0.41*n/max).toFixed(2)}} title={`${name} ${c}반 · 미도달 ${v.fail} · 주의 ${v.risk}`} onClick={()=>{setSubjectFilter(ws);setClassFilter(String(c));setStatusFilter("attention");setMinPage?.("detail")}}>{v.fail?<b>{v.fail}</b>:null}{v.risk?<em>{v.risk}</em>:null}</button>:<span className="z">·</span>}</td>})}<td className="sum"><b>{tf}</b> · {tr}</td></tr>})}</tbody></table></div>
        </section>})()}
      {!!attentionRows.length&&<section className={`minimum-attention-panel${mOff("overview")}`} style={ui.attentionPanel}>
        <div style={ui.attentionHead}><div className="minimum-attention-title"><span><ShieldAlert size={17}/></span><div><b>{isHomeroom?`${homeroomClass}반`:"학년 전체"} 주의·미도달</b><small>주의 대상자와 미도달 학생을 과목별로 우선 확인합니다.</small></div></div><strong>{attentionRows.length}건</strong></div>
        <div className="minimum-attention-list" style={ui.attentionList}>{previewRows.map(row=><div key={`${row.workspaceId}-${row.sid}`} className={`minimum-attention-chip is-${row.overallStatus}`} style={{...ui.attentionChip,...(row.overallStatus==="fail"?ui.attentionChipFail:{})}}><span>{row.classNumber}반 {row.number}번</span><b>{row.name||row.sid}</b><small>{row.subject}</small><em>{row.overall}</em></div>)}</div>
        {attentionRows.length>12&&<button type="button" className="no-minimum-dashboard-print" style={ui.moreButton} onClick={()=>setShowAllAttention(value=>!value)}>{showAllAttention?<><ChevronUp size={14}/>접기</>:<><ChevronDown size={14}/>전체보기 ({attentionRows.length}건)</>}</button>}
      </section>}
      <section className={`minimum-final-section${mOff("detail")}`} style={ui.section}>
        <div style={ui.tableTitle}><div><Users size={16}/><b>학생별·과목별 최종 확인</b></div><span>{visibleRows.length}건</span></div>
        <div style={ui.tableWrap}><table className="minimum-final-table"><thead><tr><th>학번</th><th>이름</th><th>과목</th><th>유형</th><th>현재 환산</th><th>학업 판정</th><th>과목 출결</th><th>최종 판정</th></tr></thead>{studentGroups.map(({key,rows})=><tbody key={key}>{rows.map((row,index)=><tr key={row.workspaceId} className={`row-${row.overallStatus}`}>{index===0&&<><td rowSpan={rows.length} className="minimum-class-cell"><b title={`${row.classNumber}반 ${row.number}번`}>{row.sid}</b></td><td rowSpan={rows.length} className="minimum-name-cell"><b>{row.name||"이름 미연결"}</b></td></>}<td className="minimum-subject-cell"><b title={row.subject}>{row.subject}</b></td><td><CourseBadge type={row.courseType}/></td><td className="minimum-score-cell"><b>{row.earned.toFixed(2)}</b>{isNewUi()&&<AchievementBar value={row.earned} completed={row.completedWeight}/>}{row.missing.length?<small className="minimum-input-warning">미입력 {row.missing.length}건</small>:<small className="minimum-input-complete"><Check size={10}/>입력 완료</small>}</td><td><StatusBadge status={row.academicStatus}>{row.academicLabel}</StatusBadge></td><td>{canEditRow(row)?<select disabled={saving} aria-label={`${row.sid} ${row.subject} 출결`} className="minimum-attendance-select" value={attendanceDraft?.[row.workspaceId]?.[row.sid]?.status||"확인필요"} onChange={event=>updateAttendance(row,{status:event.target.value})}><option value="확인필요">확인 필요</option><option value="도달">출결 도달</option><option value="미도달">출결 미도달</option></select>:<span className={`minimum-attendance-text is-${row.attendanceStatus}`}>{row.attendanceStatus}</span>}</td><td><StatusBadge status={row.overallStatus}>{row.overall}</StatusBadge></td></tr>)}</tbody>)}</table></div>
        {!visibleRows.length&&<div style={ui.noRows}>선택한 조건에 해당하는 학생이 없습니다.</div>}
      </section>
    </>}
    </>}
    {panelMode==="data"&&<section className="minimum-data-management" style={ui.section}>
      <div style={ui.dataHeader}><div><b>{grade}학년 최성보 데이터 관리</b><span className="kdn-hide-new">과목·학급별 최성보 판정과 출결 저장 현황을 확인합니다.</span></div><div><button type="button" style={ui.resetScopeButton} disabled={!canManageAttendance} onClick={resetFilteredAttendance}><Trash2 size={14}/> 선택 조건 출결 초기화</button><button type="button" style={ui.resetGradeButton} disabled={!isManager} onClick={resetMinimumData}><Trash2 size={14}/> {grade}학년 데이터 초기화</button></div></div>
      <div style={ui.dataFilters}><label>과목<select value={dataSubjectFilter} onChange={event=>setDataSubjectFilter(event.target.value)}><option value="all">전체 과목</option>{allWorkspaces.map(item=><option key={item.id} value={item.id}>{item.subject}</option>)}</select></label><label>학급<select value={dataClassFilter} onChange={event=>setDataClassFilter(event.target.value)}><option value="all">전체 학급</option>{classes.map(value=><option key={value} value={String(value)}>{value}반</option>)}</select></label><span>{managedRows.length}건</span></div>
      {isNewUi()?(()=>{const subjectsList=[];const byKey={};managedGroups.forEach(g=>{if(!subjectsList.some(x=>x.id===g.workspaceId))subjectsList.push({id:g.workspaceId,subject:g.subject});byKey[`${g.workspaceId}|${g.classNumber}`]=g;});const cols=Array.from(new Set(managedGroups.map(g=>String(g.classNumber||"")))).sort((a,b)=>(Number(a)||99)-(Number(b)||99));
        const sum=list=>list.reduce((t,g)=>({total:t.total+(g?.total||0),fail:t.fail+(g?.fail||0),risk:t.risk+(g?.risk||0),check:t.check+(g?.check||0),reached:t.reached+(g?.reached||0)}),{total:0,fail:0,risk:0,check:0,reached:0});
        const all=sum(managedGroups);
        const cell=(g,key)=>{if(!g||!g.total)return <td key={key} className="na">·</td>;const pct=n=>`${(n/g.total)*100}%`;return <td key={key} className={g.fail?"is-fail":g.risk?"is-risk":""} title={`${g.subject} ${g.classNumber}반 · ${g.total}명 · 도달 ${g.reached||0} · 확인 ${g.check||0} · 주의 ${g.risk||0} · 미도달 ${g.fail||0}`}><b>{g.total}</b><span className="mb" aria-hidden="true"><i className="r" style={{width:pct(g.reached||0)}}/><i className="c" style={{width:pct(g.check||0)}}/><i className="k" style={{width:pct(g.risk||0)}}/><i className="f" style={{width:pct(g.fail||0)}}/></span>{(g.fail||g.risk)?<small>{g.fail?<em className="f">미도달 {g.fail}</em>:null}{g.risk?<em className="k">주의 {g.risk}</em>:null}</small>:null}</td>;};
        return <>
          {compact && <MinimumPrint>{()=><>
            <h1>{grade}학년 최소성취수준 · 과목별 판정 현황</h1>
            <p>{subjectsList.length}과목 · 판정 {all.total}건 · 도달 {all.reached} · 확인 {all.check} · 주의 {all.risk} · 미도달 {all.fail}</p>
            <table><thead><tr><th>과목</th><th>학급</th><th>인원</th><th>도달</th><th>확인</th><th>주의</th><th>미도달</th></tr></thead>
              <tbody>{managedGroups.map(g=><tr key={g.workspaceId+"-"+g.classNumber}>
                <td>{g.subject}</td><td>{g.classNumber?g.classNumber+"반":"미확인"}</td><td>{g.total}</td><td>{g.reached}</td><td>{g.check}</td><td>{g.risk}</td><td>{g.fail}</td>
              </tr>)}</tbody>
            </table>
          </>}</MinimumPrint>}
          <div className="kmd-sum"><div><small>과목</small><b>{subjectsList.length}</b></div><div><small>판정</small><b>{all.total}</b></div><div className="r"><small>도달</small><b>{all.reached}</b></div><div className="c"><small>확인</small><b>{all.check}</b></div><div className="k"><small>주의</small><b>{all.risk}</b></div><div className="f"><small>미도달</small><b>{all.fail}</b></div>
            <p className="kmd-leg"><i className="r"/>도달<i className="c"/>확인<i className="k"/>주의<i className="f"/>미도달</p></div>
          {managedGroups.length>0&&<div className="kmd-tw"><table className="kmd-t ln-room-grid" style={{"--room-count":cols.length}}><thead><tr><th>과목</th>{cols.map(c=><th key={c}>{c?`${c}반`:"미확인"}</th>)}<th className="tot">합계</th></tr></thead>
            <tbody>{subjectsList.map(sj=>{const row=cols.map(c=>byKey[`${sj.id}|${c}`]);const t=sum(row);return <tr key={sj.id}><th scope="row">{sj.subject}</th>{row.map((g,i)=>cell(g,cols[i]))}<td className={`tot${t.fail?" is-fail":t.risk?" is-risk":""}`}><b>{t.total}</b>{(t.fail||t.risk)?<small>{t.fail?<em className="f">미도달 {t.fail}</em>:null}{t.risk?<em className="k">주의 {t.risk}</em>:null}</small>:null}</td></tr>;})}</tbody>
          </table></div>}
        </>;})():<div style={ui.dataGrid}>{managedGroups.map(group=><article key={`${group.workspaceId}-${group.classNumber}`} style={ui.dataCard}><div><b>{group.subject}</b><span>{group.classNumber?`${group.classNumber}반`:"학급 미확인"}</span></div><strong>{group.total}명</strong><div><span>주의 {group.risk||0}</span><span>미도달 {group.fail||0}</span><span>확인 {group.check||0}</span><span>도달 {group.reached||0}</span></div></article>)}</div>}
      {!managedGroups.length&&<div style={ui.empty}><Database size={32}/><b>조건에 맞는 데이터가 없습니다.</b><span>과목 또는 학급 조건을 바꿔 확인해주세요.</span></div>}
    </section>}
  </div>;
}
function Metric({label,value,tone,caption}){return <div className={`minimum-metric-card ${tone?`is-${tone}`:""}`} style={{...ui.metric,...(tone?ui[`metric_${tone}`]:{})}}><span>{label}</span><b>{value}</b>{caption&&<small>{caption}</small>}</div>}
function CourseBadge({type}){return <span className={`course-badge ${type==="elective"?"is-elective":"is-common"}`}>{courseLabel(type)}</span>}
function StatusBadge({status,children}){return <span className={`minimum-status is-${status||"check"}`}>{children}</span>}
const css=`
.minimum-achievement *{box-sizing:border-box}.minimum-achievement{width:100%;max-width:100%;min-width:0;overflow:hidden}.minimum-achievement>*,.minimum-achievement section,.minimum-achievement header{min-width:0;max-width:100%}.minimum-achievement{letter-spacing:-.025em}.minimum-achievement .minimum-hero h2{margin:4px 0 3px;font-size:21px;line-height:1.2;letter-spacing:-.04em}.minimum-achievement .minimum-hero p{margin:0;font-size:11.5px;line-height:1.45;opacity:.9}.minimum-achievement .minimum-rule-grid strong{font-size:12.2px;line-height:1.35}.minimum-achievement .minimum-rule-grid small{font-size:9.8px;line-height:1.35;color:#7b8797}.minimum-achievement h2,.minimum-achievement p,.minimum-achievement b,.minimum-achievement strong,.minimum-achievement small{word-break:keep-all}.minimum-achievement button,.minimum-achievement input,.minimum-achievement select{font-family:${FONT};letter-spacing:-.028em}.minimum-achievement button:disabled{cursor:not-allowed}
.minimum-achievement h2{margin:6px 0 7px;font-size:22px;line-height:1.25;letter-spacing:-.045em}.minimum-achievement header p{margin:0;font-size:12px;line-height:1.5;opacity:.9}.minimum-achievement .minimum-rule-grid strong{display:block;color:#283c56;font-size:12.6px;line-height:1.35;word-break:keep-all}.minimum-achievement .minimum-rule-grid small{display:block;color:#758398;font-size:10.2px;line-height:1.38;word-break:keep-all}
.minimum-achievement table{width:100%;border-collapse:separate;border-spacing:0;min-width:900px;font-size:11.6px;line-height:1.42}.minimum-achievement th{position:sticky;top:0;z-index:1;background:#edf3f9;color:#344b67;font-weight:950;padding:11px 8px;border-right:1px solid #d6dfe9;border-bottom:1px solid #cbd6e3;white-space:nowrap}.minimum-achievement th:last-child{border-right:0}.minimum-achievement td{padding:10px 8px;border-right:1px solid #e3e9f0;border-bottom:1px solid #e1e7ee;text-align:center;color:#304159;vertical-align:middle;background:#fff}.minimum-achievement td:last-child{border-right:0}.minimum-achievement td small{display:block;margin-top:4px;color:#8190a3;font-size:9.8px;line-height:1.4}.minimum-achievement tbody tr:nth-child(even) td{background:#fbfcfe}.minimum-achievement tbody tr:hover td{background:#f2f7fd}.minimum-achievement tr.row-risk td{background:#fffbf1}.minimum-achievement tr.row-fail td{background:#fff5f3}
.minimum-status{display:inline-flex;max-width:245px;align-items:center;justify-content:center;border-radius:999px;padding:5px 8px;font-size:10.3px;font-weight:900;line-height:1.35;white-space:normal}.minimum-status.is-reached{color:#286842;background:#e8f6ed}.minimum-status.is-risk{color:#8a5d18;background:#fff1cf}.minimum-status.is-fail{color:#a23d35;background:#fde8e6}.minimum-status.is-check{color:#5f6875;background:#edf1f5}.minimum-status.is-not-applicable{color:#41617e;background:#edf3f9}
.minimum-achievement select,.minimum-achievement input{border:1px solid #ccd8e6;border-radius:11px;background:#fff;color:#30445b;padding:9px 10px;min-width:0;font-size:11.5px;font-weight:750}.minimum-achievement .course-badge{display:inline-flex;border-radius:999px;padding:5px 8px;font-size:10.4px;font-weight:950;white-space:nowrap}.minimum-achievement .course-badge.is-common{color:#315d90;background:#e7f1fc}.minimum-achievement .course-badge.is-elective{color:#6a4f87;background:#f1eafa}.minimum-achievement .ok{display:inline-flex;align-items:center;gap:3px;color:#2f7047;font-weight:900}.minimum-achievement .bad{color:#a33d35;font-weight:950}.minimum-achievement .na{color:#667485;background:#eef1f5;border-radius:999px;padding:4px 7px;font-size:10.3px;font-weight:850}
.minimum-achievement .bulk-subject-grid button,.minimum-achievement .bulk-student-grid button{font-family:${FONT};border:1px solid #d3deeb;background:#fff;color:#465a72;border-radius:10px;cursor:pointer;padding:8px 9px;text-align:left}.minimum-achievement .bulk-subject-grid button{display:grid;grid-template-columns:18px 1fr auto;gap:5px;align-items:center;font-weight:900}.minimum-achievement .bulk-subject-grid button small{font-size:9px;color:#8290a2}.minimum-achievement .bulk-student-grid button{display:grid;grid-template-columns:18px 1fr;gap:2px 5px;align-items:center}.minimum-achievement .bulk-student-grid button small{grid-column:2;color:#8290a2;font-size:9px}.minimum-achievement .bulk-subject-grid button.is-selected,.minimum-achievement .bulk-student-grid button.is-selected{border-color:#78a2ce;background:#eaf3fc;color:#285c93;box-shadow:0 3px 9px rgba(44,91,145,.08)}.minimum-achievement .bulk-student-head button{border:1px solid #d1dce9;border-radius:8px;padding:5px 7px;color:#49647f;background:#fff;font-size:9.5px;font-weight:850;cursor:pointer}
@media(max-width:1180px){.minimum-achievement .minimum-bulk-grid{grid-template-columns:minmax(120px,.65fr) minmax(190px,1fr)!important minmax(230px,1.25fr)!important minmax(170px,.8fr)!important}.minimum-achievement .bulk-subject-grid button,.minimum-achievement .bulk-student-grid button{overflow:hidden}.minimum-achievement .bulk-subject-grid button,.minimum-achievement .bulk-student-grid button b,.minimum-achievement .bulk-subject-grid button small,.minimum-achievement .bulk-student-grid button small{min-width:0;overflow:hidden;text-overflow:ellipsis}}
@media(max-width:850px){.minimum-achievement .minimum-auto-attendance-note{grid-template-columns:auto 1fr}.minimum-achievement .minimum-rule-grid{grid-template-columns:1fr!important}.minimum-achievement .minimum-hero{grid-template-columns:1fr!important;align-items:flex-start!important}.minimum-achievement .minimum-hero-actions{justify-content:flex-start!important}.minimum-achievement .minimum-bulk-grid{grid-template-columns:1fr!important}}

/* 데이터 관리(다시): 숫자 칸 한 줄 + 과목 × 반 표(칸마다 인원 · 도달/확인/주의/미도달 막대) */
.minimum-achievement .kmd-sum{display:flex;flex-wrap:wrap;align-items:stretch;border:1px solid #dfe5ec;border-radius:12px;overflow:hidden;margin:0 0 12px;background:#fff}
.minimum-achievement .kmd-sum>div{display:grid;justify-items:center;gap:2px;min-width:96px;padding:10px 14px;border-right:1px solid #e6ebf1}
.minimum-achievement .kmd-sum small{font-size:13px;color:#6b7684;font-weight:600}.minimum-achievement .kmd-sum b{font-size:20px;font-weight:700;color:#191f28;font-variant-numeric:tabular-nums}
.minimum-achievement .kmd-sum .r b{color:#13804f}.minimum-achievement .kmd-sum .c b{color:#5f6875}.minimum-achievement .kmd-sum .k b{color:#a15c00}.minimum-achievement .kmd-sum .f b{color:#b42318}
.minimum-achievement .kmd-leg{display:flex;align-items:center;gap:6px;margin:0 0 0 auto;padding:0 14px;font-size:13px;color:#6b7684}
.minimum-achievement .kmd-leg i{display:inline-block;width:10px;height:10px;border-radius:3px;margin-left:8px}
.minimum-achievement :is(.kmd-leg,.kmd-t) i.r{background:#3bb273}.minimum-achievement :is(.kmd-leg,.kmd-t) i.c{background:#c3cad4}.minimum-achievement :is(.kmd-leg,.kmd-t) i.k{background:#f0a53a}.minimum-achievement :is(.kmd-leg,.kmd-t) i.f{background:#e5484d}
.minimum-achievement .kmd-tw{overflow-x:auto;border:1px solid #dfe5ec;border-radius:12px}
.minimum-achievement table.kmd-t{min-width:0;width:100%;font-size:14px}
.minimum-achievement .kmd-t thead th{position:static;background:#e2f3f4;color:#0b5c63;font-size:13px;font-weight:700;padding:9px 8px}
.minimum-achievement .kmd-t tbody th{position:sticky;left:0;z-index:1;background:#f7f9fb;color:#191f28;font-size:14px;font-weight:700;text-align:center;padding:8px 12px;border-right:1px solid #d6dfe9;border-bottom:1px solid #e1e7ee}
.minimum-achievement .kmd-t td{padding:7px 8px;min-width:76px}
.minimum-achievement .kmd-t td b{display:block;font-size:16px;font-weight:700;color:#191f28;font-variant-numeric:tabular-nums}
.minimum-achievement .kmd-t td .mb{display:flex;height:5px;margin:4px auto 0;max-width:64px;border-radius:3px;overflow:hidden;background:#eef1f4}
.minimum-achievement .kmd-t td .mb i{display:block;height:100%}
.minimum-achievement .kmd-t td small{display:flex;justify-content:center;gap:4px;margin-top:4px}
.minimum-achievement .kmd-t td em{font-style:normal;font-size:12.5px;font-weight:700;padding:0 5px;border-radius:4px}
.minimum-achievement .kmd-t td em.f{background:#fdecea;color:#b42318}.minimum-achievement .kmd-t td em.k{background:#fff4dc;color:#a15c00}
.minimum-achievement .kmd-t td.is-fail{background:#fff7f6}.minimum-achievement .kmd-t td.is-risk{background:#fffaf0}
.minimum-achievement .kmd-t td.na{color:#c3cad4;background:#fafbfc}
.minimum-achievement .kmd-t .tot{background:#f3f6f9;border-left:2px solid #c9d3de}
/* Ver13: compact filters, bulk attendance and one-page final confirmation */
.minimum-achievement .minimum-filter-title{display:grid;gap:3px;min-width:0}
.minimum-achievement .minimum-filter-title>b{font-size:14px;color:#263a52;font-weight:950}
.minimum-achievement .minimum-filter-title>span{font-size:10.5px;color:#748297;font-weight:700;line-height:1.4}
.minimum-achievement .minimum-search-box{gap:10px!important;padding:7px 11px!important}
.minimum-achievement .minimum-search-box>label{display:grid;grid-template-columns:auto minmax(0,1fr);align-items:center;gap:0 10px;flex:1;min-width:0}
.minimum-achievement .minimum-search-box>label>b{font-size:11px;color:#3b526d;font-weight:950;white-space:nowrap}
.minimum-achievement .minimum-search-box input{width:100%;border:0!important;border-left:1px solid #dde5ee!important;border-radius:0!important;padding:4px 0 4px 10px!important;background:transparent!important;font-size:12px!important;outline:0}
.minimum-achievement .minimum-metric-card{min-height:82px;align-content:center;justify-items:center;text-align:center;gap:4px!important;padding:12px 10px!important}
.minimum-achievement .minimum-metric-card>span{font-size:11.5px;color:#64748a;font-weight:900;line-height:1.25}
.minimum-achievement .minimum-metric-card>b{font-size:22px;line-height:1.05;color:#243c58;font-weight:950;font-variant-numeric:tabular-nums}
.minimum-achievement .minimum-metric-card>small{font-size:9.5px;line-height:1.35;color:#7d8998;font-weight:750}
.minimum-achievement .minimum-metric-card.is-warn>b{color:#9a6518}.minimum-achievement .minimum-metric-card.is-bad>b{color:#a43e37}.minimum-achievement .minimum-metric-card.is-good>b{color:#2f7047}
.minimum-achievement .minimum-bulk-title{display:flex;align-items:center;gap:10px;min-width:0}
.minimum-achievement .minimum-bulk-title>div{display:grid;gap:3px;min-width:0}
.minimum-achievement .minimum-bulk-title b{font-size:14px;color:#2c415a;font-weight:950}
.minimum-achievement .minimum-bulk-title small{font-size:10.5px;color:#738297;font-weight:700;line-height:1.4}
.minimum-achievement .minimum-bulk-grid{display:grid!important;grid-template-columns:minmax(250px,.9fr) minmax(390px,1.45fr)!important;gap:12px!important}
.minimum-achievement .minimum-bulk-target-panel,.minimum-achievement .minimum-bulk-student-panel{display:grid;gap:10px;min-width:0;padding:12px;border:1px solid #dbe4ee;border-radius:14px;background:#fff}
.minimum-achievement .minimum-bulk-step{display:grid;gap:7px;min-width:0}
.minimum-achievement .minimum-bulk-step>b,.minimum-achievement .bulk-student-head>b,.minimum-achievement .minimum-bulk-apply-row>b{display:flex;align-items:center;gap:6px;color:#334a64;font-size:12px;font-weight:950}
.minimum-achievement .minimum-bulk-step b>em,.minimum-achievement .bulk-student-head b>em,.minimum-achievement .minimum-bulk-apply-row>b>em{display:inline-flex;align-items:center;justify-content:center;width:21px;height:21px;border-radius:7px;background:#e8f1fb;color:#315d90;font-style:normal;font-size:10px}
.minimum-achievement .minimum-bulk-step b>small,.minimum-achievement .bulk-student-head b>small{margin-left:auto;color:#637892;font-size:9.5px;font-weight:850}
.minimum-achievement .bulk-subject-grid{grid-template-columns:repeat(2,minmax(0,1fr))!important;max-height:194px!important;scrollbar-gutter:stable;scroll-snap-type:y proximity}
.minimum-achievement .bulk-student-grid{grid-template-columns:repeat(3,minmax(0,1fr))!important;max-height:250px!important;scrollbar-gutter:stable;scroll-snap-type:y proximity}
.minimum-achievement .bulk-subject-grid button,.minimum-achievement .bulk-student-grid button{scroll-snap-align:start}
.minimum-achievement .bulk-student-grid button{min-height:58px;padding:9px 10px!important}
.minimum-achievement .bulk-student-grid button b{font-size:12.4px;line-height:1.25;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.minimum-achievement .bulk-student-grid button small{width:fit-content;margin-top:3px;padding:3px 6px;border-radius:999px;background:#f1f5f9;color:#58708a!important;font-size:10px!important;font-weight:850!important;line-height:1.15}
.minimum-achievement .minimum-mini-search{min-height:39px;padding:0 10px!important}
.minimum-achievement .minimum-mini-search input{border:0!important;padding:5px 0!important;outline:0;width:100%}
.minimum-achievement .minimum-bulk-apply-row{grid-column:1/-1;display:grid;grid-template-columns:auto minmax(240px,1fr) minmax(220px,1fr) minmax(210px,.85fr);gap:9px;align-items:center;padding:11px 12px;border:1px solid #d6e1ed;border-radius:13px;background:#f7fafe}.minimum-achievement .minimum-auto-attendance-note{display:grid;grid-template-columns:auto 1fr auto 1fr;gap:5px 7px;align-items:center;padding:8px 10px;border:1px solid #dbe5ef;border-radius:10px;background:#fff;font-size:10px}.minimum-achievement .minimum-auto-attendance-note strong{color:#3c5169;font-weight:950}.minimum-achievement .minimum-auto-attendance-note span{color:#6b7d91;font-weight:800}.minimum-achievement .minimum-auto-attendance-note span:first-of-type{color:#a23d35}.minimum-achievement .minimum-auto-attendance-note span:last-of-type{color:#2f7047}
.minimum-achievement .minimum-attention-title{display:flex;align-items:flex-start;gap:9px;min-width:0}
.minimum-achievement .minimum-attention-title>span{display:inline-flex;width:32px;height:32px;align-items:center;justify-content:center;border-radius:10px;color:#9b4b3e;background:#fdece8;flex:0 0 auto}
.minimum-achievement .minimum-attention-title>div{display:grid;gap:3px}
.minimum-achievement .minimum-attention-title b{font-size:14px;line-height:1.25;color:#8e4337;font-weight:950}
.minimum-achievement .minimum-attention-title small{font-size:10.5px;line-height:1.4;color:#98645b;font-weight:700}
.minimum-achievement .minimum-attention-chip{grid-template-columns:auto 1fr;align-items:center}
.minimum-achievement .minimum-attention-chip>span{font-size:9.5px;color:#8a776f;font-weight:850}
.minimum-achievement .minimum-attention-chip>b{font-size:12px;color:#633c35;font-weight:950}
.minimum-achievement .minimum-attention-chip>small{grid-column:1/2;font-size:9.5px;color:#7f6d68}
.minimum-achievement .minimum-attention-chip>em{grid-column:2/3;justify-self:end;padding:3px 6px;border-radius:999px;background:#fff1cf;color:#8a5d18;font-size:9px;font-style:normal;font-weight:950}
.minimum-achievement .minimum-attention-chip.is-fail>em{background:#fde8e6;color:#a23d35}
.minimum-achievement .minimum-final-table tbody+tbody tr:first-child td{border-top:2px solid #a0b4bd!important}
.minimum-achievement .minimum-final-table tbody td[rowspan] b{display:block;position:sticky;top:44px;line-height:1.4;white-space:normal;word-break:keep-all;overflow-wrap:anywhere}
html:root .minimum-achievement .minimum-final-table tbody td[rowspan]{vertical-align:top!important;padding-top:18px!important;background:color-mix(in srgb,currentColor 4%,transparent)!important}
.minimum-achievement .minimum-final-table{table-layout:fixed!important;min-width:760px!important}
.minimum-achievement .minimum-final-table th,.minimum-achievement .minimum-final-table td{padding:8px 6px!important}
.minimum-achievement .minimum-final-table th:nth-child(1){width:72px}.minimum-achievement .minimum-final-table th:nth-child(2){width:82px}.minimum-achievement .minimum-final-table th:nth-child(3){width:105px}.minimum-achievement .minimum-final-table th:nth-child(4){width:72px}.minimum-achievement .minimum-final-table th:nth-child(5){width:86px}.minimum-achievement .minimum-final-table th:nth-child(6){width:185px}.minimum-achievement .minimum-final-table th:nth-child(7){width:104px}.minimum-achievement .minimum-final-table th:nth-child(8){width:128px}
.minimum-achievement .minimum-class-cell,.minimum-achievement .minimum-name-cell,.minimum-achievement .minimum-score-cell{white-space:nowrap}
.minimum-achievement .minimum-subject-cell b{display:block;white-space:normal;word-break:keep-all;overflow-wrap:anywhere;line-height:1.35}
.minimum-achievement .minimum-attendance-select{width:100%;padding:7px 6px!important;font-size:10.5px!important}
.minimum-achievement .minimum-final-table .minimum-status{max-width:140px;font-size:9.5px;padding:4px 6px}

.minimum-achievement .minimum-module-toolbar button,.minimum-achievement .minimum-data-management button{font-family:${FONT}}
.minimum-achievement .minimum-data-management label{display:grid;gap:5px;color:#6a788b;font-size:10px;font-weight:900}.minimum-achievement .minimum-data-management select{min-height:38px;border:1px solid #d2dce8;border-radius:9px;padding:7px 9px;background:#fff;color:#344a63;font-weight:850}
.minimum-achievement .minimum-data-management article>div:first-child{display:grid;gap:2px}.minimum-achievement .minimum-data-management article>div:first-child b{font-size:13px;color:#334b67}.minimum-achievement .minimum-data-management article>div:first-child span{font-size:9.5px;color:#7b8796}.minimum-achievement .minimum-data-management article>div:last-child{display:flex;gap:5px;flex-wrap:wrap}.minimum-achievement .minimum-data-management article>div:last-child span{padding:4px 6px;border-radius:999px;background:#f1f4f8;color:#607186;font-size:9px;font-weight:850}
@media(max-width:980px){
  .minimum-achievement .minimum-bulk-grid{grid-template-columns:1fr!important}
  .minimum-achievement .minimum-bulk-apply-row{grid-column:auto;grid-template-columns:1fr 1fr}
  .minimum-achievement .minimum-bulk-apply-row>b{grid-column:1/-1}
}
@media(max-width:680px){
  .minimum-achievement .bulk-student-grid{grid-template-columns:repeat(2,minmax(0,1fr))!important}
  .minimum-achievement .minimum-bulk-apply-row{grid-template-columns:1fr}
}

.minimum-achievement .minimum-input-warning{color:#a05b22!important;font-weight:900!important}.minimum-achievement .minimum-input-complete{display:inline-flex!important;align-items:center;justify-content:center;gap:3px;color:#2f7047!important;font-weight:900!important}.minimum-achievement .minimum-attendance-text{display:inline-flex;padding:5px 8px;border-radius:999px;background:#eef2f6;color:#626d79;font-size:10px;font-weight:900}.minimum-achievement .minimum-attendance-text.is-도달{background:#e8f6ed;color:#286842}.minimum-achievement .minimum-attendance-text.is-미도달{background:#fde8e6;color:#a23d35}

@media print{body.print-minimum-dashboard *{visibility:hidden!important}body.print-minimum-dashboard .minimum-dashboard-print-area,body.print-minimum-dashboard .minimum-dashboard-print-area *{visibility:visible!important}body.print-minimum-dashboard .minimum-dashboard-print-area{position:absolute;inset:0;width:100%;gap:8px!important}body.print-minimum-dashboard .no-minimum-dashboard-print{display:none!important}body.print-minimum-dashboard .minimum-achievement table{min-width:0!important;font-size:7.8pt;table-layout:fixed!important}body.print-minimum-dashboard .minimum-achievement th,body.print-minimum-dashboard .minimum-achievement td{padding:4px 3px!important}body.print-minimum-dashboard .minimum-achievement header{padding:14px 16px!important;box-shadow:none!important}body.print-minimum-dashboard .minimum-achievement .minimum-attention-list{grid-template-columns:repeat(4,1fr)!important}}
`;
const ui={
  emptyAction:{marginTop:6,minHeight:42,padding:"0 18px",borderRadius:11,border:0,background:"#cf4a12",color:"#fff",fontSize:14,fontWeight:800,cursor:"pointer"},
  root:{fontFamily:FONT,display:"grid",gap:14,color:"#253244",width:"100%",maxWidth:"100%",minWidth:0,overflow:"hidden"},hero:{display:"grid",gridTemplateColumns:"minmax(0,1fr) auto",alignItems:"center",justifyContent:"space-between",gap:18,padding:"18px 22px",borderRadius:20,color:"#fff",background:"linear-gradient(135deg,#76536f,#8f6076 55%,#9d7169)",boxShadow:"0 14px 32px rgba(112,70,100,.18)"},heroCopy:{minWidth:0,wordBreak:"keep-all"},heroActions:{display:"flex",gap:8,flexWrap:"wrap",justifyContent:"flex-end"},moduleToolbar:{display:"flex",justifyContent:"space-between",alignItems:"center",gap:10,flexWrap:"wrap",padding:"8px 10px",border:"1px solid #e0d8e5",borderRadius:14,background:"linear-gradient(135deg,#fffafd,#fbf8fc)"},moduleTabs:{display:"flex",gap:6},moduleTab:{display:"inline-flex",alignItems:"center",gap:6,border:"1px solid transparent",borderRadius:9,padding:"8px 11px",color:"#755c78",background:"transparent",fontSize:11.5,fontWeight:900,cursor:"pointer"},moduleTabActive:{color:"#fff",background:"#805f82",borderColor:"#805f82",boxShadow:"0 5px 12px rgba(128,95,130,.2)"},gradeTabs:{display:"flex",alignItems:"center",gap:5,color:"#74677a",fontSize:10.5,fontWeight:900},gradeTab:{border:"1px solid #dccfe0",borderRadius:999,padding:"6px 9px",color:"#765e79",background:"#fff",fontWeight:900,cursor:"pointer"},gradeTabActive:{color:"#fff",background:"#8b6b8e",borderColor:"#8b6b8e"},eyebrow:{fontSize:11.5,fontWeight:950,opacity:.82,letterSpacing:".04em"},saveButton:{display:"inline-flex",alignItems:"center",gap:6,border:"1px solid rgba(255,255,255,.8)",borderRadius:11,padding:"10px 13px",background:"#fff",color:"#315d90",fontWeight:950,cursor:"pointer",whiteSpace:"nowrap",boxShadow:"0 7px 18px rgba(36,61,111,.14)"},printButton:{display:"inline-flex",alignItems:"center",gap:6,border:"1px solid rgba(255,255,255,.42)",borderRadius:11,padding:"10px 13px",background:"rgba(255,255,255,.13)",color:"#fff",fontWeight:950,cursor:"pointer",whiteSpace:"nowrap"},saveButtonDisabled:{opacity:.45},ruleGrid:{display:"grid",gridTemplateColumns:"repeat(2,minmax(0,1fr))",gap:10,minWidth:0},ruleCard:{display:"flex",gap:11,alignItems:"center",padding:"12px 14px",border:"1px solid #d9e3ef",borderRadius:15,background:"linear-gradient(135deg,#fff,#f8fbff)",boxShadow:"0 5px 16px rgba(55,72,110,.04)"},ruleCopy:{display:"grid",gridTemplateColumns:"auto minmax(0,1fr)",gap:"3px 9px",alignItems:"center",minWidth:0},commonRuleBadge:{gridRow:"1 / span 2",display:"inline-flex",alignItems:"center",borderRadius:999,padding:"5px 8px",color:"#315d90",background:"#e8f1fb",fontSize:10.5,fontWeight:950,whiteSpace:"nowrap"},electiveRuleBadge:{gridRow:"1 / span 2",display:"inline-flex",alignItems:"center",borderRadius:999,padding:"5px 8px",color:"#6a4f87",background:"#f1eafa",fontSize:10.5,fontWeight:950,whiteSpace:"nowrap"},ruleIcon:{width:38,height:38,display:"inline-flex",alignItems:"center",justifyContent:"center",borderRadius:12,color:"#3568a3",background:"#e8f1fb"},electiveIcon:{color:"#6a4f87",background:"#f1eafa"},section:{border:"1px solid #d9e3ee",borderRadius:17,padding:15,background:"#fff",boxShadow:"0 7px 20px rgba(55,72,110,.05)",minWidth:0,maxWidth:"100%",overflow:"hidden"},filterHeader:{display:"flex",justifyContent:"space-between",gap:12,alignItems:"center",marginBottom:12},roleBadge:{border:"1px solid #c8d9ea",borderRadius:999,padding:"6px 9px",color:"#315d90",background:"#eef5fc",fontSize:10.5,fontWeight:900},toolbar:{display:"flex",gap:8,alignItems:"stretch",flexWrap:"wrap",marginBottom:12},search:{display:"flex",alignItems:"center",gap:9,flex:"1 1 280px",minHeight:46,border:"1.5px solid #c8d7e8",borderRadius:14,padding:"6px 12px",background:"linear-gradient(180deg,#fff,#f8fbff)"},searchIcon:{width:30,height:30,display:"inline-flex",alignItems:"center",justifyContent:"center",borderRadius:9,color:"#3568a3",background:"#e9f2fc"},metrics:{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(125px,1fr))",gap:8},metric:{display:"grid",gap:3,padding:"11px 12px",border:"1px solid #e0e6ef",borderRadius:12,background:"#fafbfd"},metric_good:{borderColor:"#c5e2cf",background:"#f0f8f3"},metric_warn:{borderColor:"#ecd59d",background:"#fff9ea"},metric_bad:{borderColor:"#ecc6c1",background:"#fff4f2"},bulkSection:{background:"linear-gradient(135deg,#fbfdff,#f7fbff)"},bulkHeader:{display:"flex",justifyContent:"space-between",alignItems:"center",gap:12,marginBottom:13},bulkIcon:{width:36,height:36,display:"inline-flex",alignItems:"center",justifyContent:"center",borderRadius:11,color:"#315d90",background:"#e8f1fb"},bulkGrid:{display:"grid",gridTemplateColumns:"minmax(250px,.9fr) minmax(390px,1.45fr)",gap:12,alignItems:"start",minWidth:0,maxWidth:"100%"},bulkColumn:{display:"grid",gap:8,minWidth:0},bulkSubjectColumn:{},bulkStudentColumn:{},checkGrid:{display:"grid",gridTemplateColumns:"repeat(2,minmax(0,1fr))",gap:6,maxHeight:194,overflowY:"auto",overflowX:"hidden",minWidth:0},bulkStudentHead:{display:"flex",justifyContent:"space-between",gap:8,alignItems:"center"},miniSearch:{display:"flex",alignItems:"center",gap:6,border:"1px solid #d1dce9",borderRadius:10,padding:"0 8px",background:"#fff"},studentCheckGrid:{display:"grid",gridTemplateColumns:"repeat(3,minmax(0,1fr))",gap:6,maxHeight:250,overflowY:"auto",overflowX:"hidden",minWidth:0},bulkApplyButton:{border:0,borderRadius:10,padding:"10px 11px",color:"#fff",background:"#3568a3",fontWeight:950,cursor:"pointer"},attentionPanel:{border:"1px solid #edc8c2",borderRadius:16,padding:15,background:"linear-gradient(135deg,#fff8f6,#fffdf9)"},attentionHead:{display:"flex",justifyContent:"space-between",alignItems:"flex-start",gap:12,color:"#8f453a",flexWrap:"wrap"},attentionList:{display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(155px,1fr))",gap:7,marginTop:10},attentionChip:{display:"grid",gap:2,padding:"9px 10px",border:"1px solid #ecd4cf",borderRadius:11,background:"#fff"},attentionChipFail:{borderColor:"#e8b9b2",background:"#fff4f2"},moreButton:{display:"inline-flex",alignItems:"center",gap:5,marginTop:10,border:"1px solid #d8c0bb",borderRadius:9,padding:"7px 10px",color:"#875045",background:"#fff",fontWeight:900,cursor:"pointer"},tableTitle:{display:"flex",justifyContent:"space-between",alignItems:"center",gap:10,marginBottom:10,color:"#344b67"},tableWrap:{width:"100%",maxWidth:"100%",minWidth:0,overflowX:"auto",border:"1px solid #cfd9e5",borderRadius:14,background:"#fff",boxShadow:"0 5px 16px rgba(47,70,103,.04)"},attendanceEdit:{display:"grid",gridTemplateColumns:"112px minmax(125px,1fr)",gap:5},missing:{display:"grid",gap:3,color:"#9c493b"},noRows:{padding:24,textAlign:"center",color:"#778497",fontWeight:800},dataHeader:{display:"flex",justifyContent:"space-between",alignItems:"flex-start",gap:12,flexWrap:"wrap",marginBottom:12},dataFilters:{display:"flex",alignItems:"end",gap:8,flexWrap:"wrap",padding:"10px 11px",border:"1px solid #e0e5ec",borderRadius:12,background:"#fafbfd",marginBottom:12},dataGrid:{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(220px,1fr))",gap:9},dataCard:{display:"grid",gridTemplateColumns:"1fr auto",gap:9,padding:"12px 13px",border:"1px solid #dce3ec",borderRadius:13,background:"linear-gradient(180deg,#fff,#fafbfd)"},resetScopeButton:{display:"inline-flex",alignItems:"center",gap:5,border:"1px solid #d7c5d9",borderRadius:9,padding:"8px 10px",color:"#76567a",background:"#fff",fontWeight:900,cursor:"pointer"},resetGradeButton:{display:"inline-flex",alignItems:"center",gap:5,marginLeft:6,border:"1px solid #e1bbb5",borderRadius:9,padding:"8px 10px",color:"#9a493f",background:"#fff7f5",fontWeight:900,cursor:"pointer"},empty:{minHeight:240,display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center",gap:8,padding:"20px 18px",textAlign:"center",border:"1px dashed #d5deea",borderRadius:15,color:"#738095",background:"#fafbfd"}
};
