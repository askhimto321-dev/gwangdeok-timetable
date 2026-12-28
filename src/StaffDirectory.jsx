import React, { useEffect, useRef, useState } from "react";
import { ArrowLeft, Check, ChevronRight, Download, Eye, FileSpreadsheet, KeyRound, Link2, Plus, RotateCcw, Save, Search, ShieldCheck, Trash2, X } from "lucide-react";
import { isHashedPw } from "./accountSecret.js";
import { SocialLinkCard } from "./SocialLogin.jsx";
import { featureAllowed, featureDefault, fixedGradeFeature, STAFF_FEATURES, staffRoleOf, toggleFeature } from "./staffPermissions.js";
import { accessGrades, adminDirectory, invalidStaffRow, roleLabels, staffLabels, staffRows, subjectNames } from "./staffDirectory.js";
import "./staffDirectory.css";
import "./adminWorkspace.css";

const years = ["1","2","3"];
const blankFilter = {query:"",role:"",grade:""};
const matrixRows = [["gradeAccessGrades","성적"],["timetableAccessGrades","시간표"]];
function roleName(item) {
  const role = staffRoleOf(item);
  if (role === "homeroom") return item.homeroomClass ? item.roleGrade+"-"+item.homeroomClass+" 담임" : item.roleGrade+"학년 담임";
  return role === "gradeHead" ? item.roleGrade+"학년 부장" : roleLabels[role];
}
function GradeMatrix({item,automatic,patch}) {
  return <div className="staff-matrix">
    <span>학생 정보 조회</span>{years.map(g=><span key={g}>{g}학년</span>)}
    {matrixRows.map(([key,label]) => {
      const allowed = accessGrades(item,key);
      return <React.Fragment key={key}><b>{label}</b>{years.map(g=>
        <label key={g}><input type="checkbox" aria-label={g+"학년 "+label+" 조회"} disabled={automatic}
          checked={allowed.includes(g)} onChange={()=>patch({[key]:allowed.includes(g) ? allowed.filter(v=>v!==g) : [...allowed,g]})}/></label>
      )}</React.Fragment>;
    })}
  </div>;
}
// 목록과 편집기에 같은 메뉴 순서를 사용한다. 전용 계정과 겸임 계정은 저장 경로가 다르다.
function AccessColumns({tabs,selected}) {
  const header = !selected;
  const allowed = !header && tabs.filter(([key])=>selected.includes(key));
  const summary = header ? "시간표 관리 메뉴" : allowed.map(t=>t[2]).join(", ") || "허용한 메뉴 없음";
  return <span className="staff-access" aria-label={summary} title={summary}>
    <span className="staff-access-count">{header ? "허용" : <><b>{allowed.length}</b>/{tabs.length}</>}</span>
    {tabs.map(([key,,label])=>{
      const on = !header && selected.includes(key);
      return <span key={key} data-on={on} title={header ? label : label+(on?" 허용":" 미허용")}>
        {header ? label : on ? <Check size={17} strokeWidth={2.8} aria-hidden="true"/> : "–"}
      </span>;
    })}
  </span>;
}
function TabChecks({tabs,selected,onChange}) {
  const count = tabs.filter(([key])=>selected.includes(key)).length;
  return <div className="staff-access-editor">
    <h4>시간표 관리 메뉴 <span aria-live="polite">{count} / {tabs.length} 허용</span></h4>
    <div className="staff-checks">{tabs.map(([key,,label])=>{
      const checked = selected.includes(key);
      return onChange ? <label key={key} data-on={checked}>
        <input type="checkbox" checked={checked} onChange={()=>onChange(checked?selected.filter(k=>k!==key):[...selected,key])}/>
        {label}
      </label> : <span key={key} data-on={checked}>
        {checked ? <Check size={17} aria-label="허용"/> : <span aria-label="미허용">–</span>}{label}
      </span>;
    })}</div>
  </div>;
}
function TeacherFeatures({item, patch, tabs}) {
  const admin = Array.isArray(item.adminPermissions);
  return <>
    <h4>선생님 ZONE</h4>
    {staffRoleOf(item)==="gradeHead" && <p>학년부장은 담당 학년의 모든 과목 성적을 산출·수정할 수 있습니다. 아래 권한은 자동으로 적용됩니다.</p>}
    <div className="staff-checks">{STAFF_FEATURES.map(f => {
      const checked=featureAllowed(item,f.key);
      return <label key={f.key} title={f.hint}>
        <input type="checkbox" checked={checked} disabled={fixedGradeFeature(item,f.key)} onChange={()=>patch(toggleFeature(item,f.key))}/>
        {f.label}{checked!==featureDefault(staffRoleOf(item),f.key) && <small>개별</small>}
      </label>;
    })}</div>
    <h4>관리자 화면</h4>
    <label className="staff-elevate"><input type="checkbox" checked={admin} onChange={()=>{
      if (!admin) patch({adminPermissions:[]});
      else if (window.confirm("이 선생님의 관리자 권한을 해제할까요?")) patch({adminPermissions:undefined});
    }}/>선생님 계정으로 관리자 화면 사용</label>
    {admin && <TabChecks tabs={tabs} selected={item.adminPermissions} onChange={adminPermissions=>patch({adminPermissions})}/>}
  </>;
}
function DirectoryTools({mode,close,showToast,dirty,reset,download,upload,busy}) {
  const ref=useRef(null);
  const file=useRef(null);
  useEffect(()=>{const el=ref.current;el.showModal();return ()=>el.close();},[]);
  return <dialog ref={ref} className="staff-modal" aria-labelledby="staff-tools-name" onCancel={close}>
    <header><b id="staff-tools-name">{mode==="social" ? "내 로그인 설정" : "교직원 일괄 관리"}</b>
      <button type="button" aria-label="닫기" onClick={close}><X size={18}/></button></header>
    {mode==="social" ? <SocialLinkCard showToast={showToast}/> : <>
      <h3>선생님 계정 엑셀 등록</h3>
      <p>같은 아이디의 담당 과목은 합치고, 이미 있는 계정은 건너뜁니다. 추가한 명단은 저장 전에 확인할 수 있습니다.</p>
      <input type="file" accept=".xlsx,.xls" hidden ref={file} onChange={e=>{
        const selected=e.currentTarget.files[0];e.currentTarget.value="";if (selected) upload(selected);
      }}/>
      <div><button type="button" onClick={download} disabled={busy}><Download size={15}/>양식 다운로드</button>
        <button type="button" onClick={()=>file.current.click()} disabled={busy}><FileSpreadsheet size={15}/>{busy?"등록 중…":"엑셀 업로드"}</button></div>
      <hr/><h3>비밀번호 일괄 관리</h3>
      <p>관리자·부서·선생님 계정 전체에 새 비밀번호를 발급하고 목록을 내려받습니다. 학생 계정은 유지됩니다.</p>
      <button type="button" className="staff-remove" disabled={dirty||busy} onClick={reset}><KeyRound size={15}/>전체 비밀번호 초기화</button>
      {dirty && <p>초기화하려면 변경 사항을 먼저 저장해 주세요.</p>}
    </>}
  </dialog>;
}

function DirectoryRow({row,kind,tabs,active,choose}) {
  const {item}=row;
  const subjects = subjectNames(item).join(" · ");
  const isTeacher=kind==="teacher";
  const admin=kind==="admin";
  const primary=item.name || (admin && item.id) || "신규 입력";
  return <button type="button" className="staff-row" aria-pressed={active} onClick={choose}>
    <b title={primary}>{primary}{admin && item.name && <span className="staff-id" title={item.id}>{item.id}</span>}</b>
    {admin && <span className="staff-role">{item.teacherIndex!=null?"교사 겸임":"전용"}</span>}
    {!admin && <span className="staff-id" title={item.id}>{item.id||"—"}</span>}
    {isTeacher && <span className="staff-role">{roleName(item)}{Array.isArray(item.adminPermissions)&&<ShieldCheck size={14} aria-label="관리자 겸임"/>}</span>}
    {admin ? <AccessColumns tabs={tabs} selected={item.permissions||[]}/> :
      kind!=="departments" && <span className="staff-classes" title={subjects}>{subjects || "—"}</span>}
    {(isTeacher||kind==="departments") && matrixRows.map(([key,label])=>{
      const values = accessGrades(item,key);
      return <span className="staff-years" key={key} data-empty={!values.length} title={label+" · "+(values.length?values.join(", ")+"학년":"선택 없음")}>
        {values.length===3 ? "전체" : values.join("·") || "—"}
      </span>;
    })}
    <ChevronRight size={15} aria-hidden="true"/>
  </button>;
}

export default function StaffDirectory({accounts,drafts,setters,addTeacher,updateTeacherRole,adminTabs,classOptions,renderAssignments,
  accountsDirty,save,revert,resetAll,approve,reject,onViewAs,downloadTeacherAccountTemplate,handleTeacherExcel,teacherUploadBusy,showToast,guard}) {
  // 아이디를 편집하는 동안에도 원래 계정을 기준으로 비밀번호와 저장 상태를 판단한다.
  const [originals,setOriginals]=useState(accounts);
  useEffect(()=>setOriginals(accounts),[accounts]);
  const [kind,setKind]=useState("teacher");
  const [filters,setFilters]=useState(blankFilter);
  const [selected,setSelected]=useState(null);
  const [section,setSection]=useState("info");
  const [tool,setTool]=useState("");
  const [detail,setDetail]=useState(false);
  const [saving,setSaving]=useState(false);
  const [issue,setIssue]=useState(null);
  const scroller=useRef(null);
  const list=useRef(null);
  const lock=useRef(false);
  const teacher=kind==="teacher",pending=kind==="teacherPending",admin=kind==="admin",department=kind==="departments";
  const admins=adminDirectory(drafts);
  const items=admin ? admins : drafts[kind];
  const rows=staffRows(items,{...filters,kind});
  // 검색어에 걸린 이름을 수정하더라도 현재 편집 중인 행은 유지한다.
  const pinned=selected!=null && items[selected] && !rows.some(row=>row.index===selected);
  const displayRows=pinned?[{item:items[selected],index:selected},...rows]:rows;
  const index=selected!=null && items[selected] ? selected : rows[0]?.index;
  const teacherAdmin=admin && items[index]?.teacherIndex!=null;
  const item=teacherAdmin ? items[index] : drafts[kind][index];
  const role=staffRoleOf(item);
  const automatic=role==="gradeHead"||role==="homeroom";
  const busy=teacherUploadBusy||saving;
  const label=staffLabels[kind];
  const saved=!teacherAdmin && item && originals[kind]?.[index];
  const renamed=saved && saved.id!==item.id.trim();
  const activeId=useRef(null);
  useEffect(()=>{
    if(activeId.current?.kind===kind && !accountsDirty) {
      const i=items.findIndex(row=>row.id===activeId.current.id);
      activeId.current=null;
      if(i>=0) setSelected(i);
    }
  },[items,kind,accountsDirty]);
  const classes=teacher && item && role==="homeroom" ? Array.from(new Set([...classOptions(item.roleGrade), item.homeroomClass].filter(Boolean).map(String))) : [];
  const patch=partial=>{
    setSelected(index);
    setters[kind](current=>current.map((row,i)=>i===index?{...row,...partial}:row));
  };
  useEffect(()=>{
    guard.current={dirty:accountsDirty,busy};
    const warn=e=>{e.preventDefault();e.returnValue="";};
    if(accountsDirty||busy) window.addEventListener("beforeunload",warn);
    return ()=>{guard.current=null;window.removeEventListener("beforeunload",warn);};
  },[guard,accountsDirty,busy]);
  useEffect(()=>{if(scroller.current)scroller.current.scrollTop=0;},[kind,index,section]);
  function change(next,position=null,tab="info") {
    setKind(next);setSelected(position);setFilters(blankFilter);setSection(tab);setDetail(position!=null);
    if(list.current) list.current.scrollTop=0;
    if(position!=null) requestAnimationFrame(()=>list.current?.querySelector('[aria-pressed=true]')?.scrollIntoView({block:"nearest"}));
  }
  function filter(partial) {
    setFilters({...filters,...partial});setSelected(null);setDetail(false);
    if(list.current) list.current.scrollTop=0;
  }
  function add() {
    if(teacher) addTeacher();
    else setters[kind](prev=>[...prev,admin ? {id:"",pw:"",permissions:[]} : {id:"",pw:"",name:"",gradeAccessGrades:[],timetableAccessGrades:[]}]);
    change(kind,drafts[kind].length);
    requestAnimationFrame(()=>scroller.current?.querySelector("input")?.focus({preventScroll:true}));
  }
  function remove() {
    if (!window.confirm((item.name||item.id||"새 계정")+"을 목록에서 삭제할까요? 저장할 때 반영됩니다.")) return;
    setOriginals(prev=>({...prev,[kind]:(prev[kind]||[]).filter((_,i)=>i!==index)}));
    setters[kind](prev=>prev.filter((_,i)=>i!==index));setSelected(null);setDetail(false);setIssue(null);
  }
  async function run(task) {
    if(lock.current) return;
    lock.current=true;setSaving(true);
    try { return await task(); }
    catch { showToast("처리를 마치지 못했습니다. 변경 내용을 확인한 뒤 다시 시도해 주세요.","error"); }
    finally {lock.current=false;setSaving(false);}
  }
  function commit() {
    const bad=invalidStaffRow(drafts,originals);
    setIssue(bad);
    if(bad) { change(bad.kind,bad.index);return; }
    run(async()=>{
      const id=item?.id?.trim();
      activeId.current=id ? {kind,id} : null;
      try {
        if(await save()) {
          setIssue(null);
          if(!rows.some(row=>row.index===index)) setFilters(blankFilter);
        } else activeId.current=null;
      } catch(error) { activeId.current=null;throw error; }
    });
  }
  const selfAction=!accountsDirty && !busy;
  const activate=fn=>run(async()=>{if(await fn(item)) { setSelected(null);setDetail(false); }});
  const cols=teacher?["이름","아이디","역할","담당 과목","성적","시간표"]:department?["부서명","아이디","성적 설정","시간표 설정"]:admin?["이름·아이디","구분","시간표 관리 메뉴"]:["신청자","아이디","담당 과목"];
  const saveBar=<div className="staff-save">
          <span role="status" data-dirty={accountsDirty}>{saving ? "처리 중…" : accountsDirty ? "저장 전 변경 있음" : "변경 사항 없음"}</span>
          {accountsDirty && <button type="button" disabled={busy} className="staff-quiet" onClick={()=>{
            if(window.confirm("저장하지 않은 모든 계정 변경을 취소할까요?")) {setOriginals(accounts);revert();setIssue(null);change(kind);}
          }}><RotateCcw size={14}/>변경 취소</button>}
          <button type="button" disabled={busy||!accountsDirty} className="staff-fill" onClick={commit}><Save size={15}/>계정·권한 저장</button>
        </div>;
  return <section className="staff-desk" data-detail={detail&&!!item} data-kind={kind} aria-label="교직원 계정 관리">
    <div className="staff-top">
      <div className="staff-switch" role="group" aria-label="계정 유형">{Object.entries(staffLabels).map(([key,text])=>
        <button type="button" key={key} aria-pressed={key===kind} onClick={()=>change(key)}>{text}<b>{key==="admin"?admins.length:drafts[key].length}</b></button>
      )}</div>
      <div className="staff-actions">
        <button type="button" className="staff-quiet" onClick={()=>setTool("social")}><Link2 size={16}/>간편 로그인</button>
        <button type="button" onClick={()=>setTool("batch")} disabled={busy}><FileSpreadsheet size={15}/>일괄 관리</button>
        {!pending && <button type="button" className="staff-fill" onClick={add} disabled={busy}><Plus size={16}/>{label} 추가</button>}
      </div>
    </div>
    {!adminDirectory(accounts).length && <div role="alert" className="staff-note">관리자 계정이 없습니다. 관리자 탭에서 첫 계정을 등록해 주세요.</div>}
    <div className="staff-main">
      <section className="staff-roster" aria-label={label+" 목록"}>
        <div className="staff-filters">
          <label><Search size={16}/><input type="search" aria-label="계정 검색" placeholder={admin?"이름·아이디·구분 검색":department?"부서명·아이디 검색":"이름·아이디·과목 검색"} value={filters.query} onChange={e=>filter({query:e.target.value})}/></label>
          {teacher && <><select aria-label="역할 필터" value={filters.role} onChange={e=>filter({role:e.target.value})}>
            <option value="">전체 역할</option>{Object.entries(roleLabels).map(([key,text])=><option key={key} value={key}>{text}</option>)}<option value="admin">관리자 겸임</option>
          </select><select aria-label="조회 학년 필터" value={filters.grade} onChange={e=>filter({grade:e.target.value})}>
            <option value="">전체 학년</option>{years.map(g=><option key={g} value={g}>{g}학년 조회</option>)}
          </select></>}
        </div>
        <div className="staff-list" ref={list} onKeyDown={event=>{
          if (!["ArrowDown","ArrowUp"].includes(event.key)) return;
          const adjacent=event.key==="ArrowDown"?event.target.nextElementSibling:event.target.previousElementSibling;
          if(adjacent?.matches(".staff-row")) { event.preventDefault();adjacent.focus();adjacent.click(); }
        }}>
          <div className="staff-labels">{cols.map((col,i)=>admin && i===2 ?
            <AccessColumns key={col} tabs={adminTabs}/> : <span key={col}>{col}</span>)}</div>
          {displayRows.map(row=><DirectoryRow key={row.index} row={row} kind={kind} tabs={adminTabs} active={index===row.index}
            choose={()=>{setSelected(row.index);setDetail(true);}}/>)}
          {!displayRows.length && <div className="staff-empty">{items.length ? <>검색 결과가 없습니다.<button type="button" onClick={()=>filter(blankFilter)}>필터 지우기</button></> :
            pending ? "승인할 가입 신청이 없습니다." : "등록된 계정이 없습니다."}</div>}
        </div>
        <div className="staff-foot"><span aria-live="polite">{pinned?"편집 중 · ":""}{label} <b>{displayRows.length}</b> / {items.length}</span>
          {teacher && <span>성적·시간표 열은 조회 가능 학년입니다.</span>}</div>
        {accountsDirty && <div className="staff-mobile-save">{saveBar}</div>}
      </section>
      <section className="staff-editor" aria-label="선택한 계정">
        {!item ? <div className="staff-empty">목록에서 {label==="승인 대기" ? "신청을" : "계정을"} 선택하세요.</div> : <>
          <header className="staff-head">
            <button type="button" className="staff-back" onClick={()=>setDetail(false)}><ArrowLeft size={15}/>목록</button>
            <div><strong>{(admin ? items[index].name || item.id : item.name) || label+" 추가"}</strong>
              {teacher && <span>{roleName(item)}</span>}
              {admin && <span className="staff-identity"><ShieldCheck size={16} aria-hidden="true"/>{teacherAdmin?"교사 겸임":"전용 관리자"}</span>}</div>
            {teacher && onViewAs && <button type="button" className="staff-quiet" disabled={!saved||!selfAction||renamed}
              title={selfAction?"저장된 계정으로 보기":"편집을 마친 뒤 볼 수 있습니다."} onClick={()=>onViewAs("teacher",saved)}>
              <Eye size={16}/>이 계정으로 보기</button>}
          </header>
          {teacher && <div className="staff-sections" role="group" aria-label="계정 설정">
            {[["info","기본 정보"],["permissions","기능 권한"],["subjects","담당 과목"]].map(([key,text])=>
              <button key={key} type="button" aria-pressed={section===key} onClick={()=>setSection(key)}>
                {text}{key==="subjects" && <small>{subjectNames(item).length}</small>}
              </button>)}
          </div>}
          <fieldset key={kind+index} disabled={busy} ref={scroller} className="staff-scroll">
            {issue?.kind===kind && issue.index===index && <div className="staff-issue" role="alert">{issue.message}</div>}
            {teacherAdmin ? <>
              <dl><dt>아이디</dt><dd>{item.id}</dd></dl>
              <TabChecks tabs={adminTabs} selected={item.permissions}/>
              <button type="button" className="staff-manage" onClick={()=>change("teacher",item.teacherIndex,"permissions")}><ShieldCheck size={16}/>선생님 계정에서 권한 관리</button>
            </> : pending ? <>
              <h4>가입 신청</h4>
              <dl><dt>아이디</dt><dd>{item.id}</dd><dt>학교 역할</dt><dd>{roleName(item)}</dd><dt>담당 과목</dt>
                <dd>{(item.assignments||[]).map(a=>[a.subject,a.targets].filter(Boolean).join(" · ")).join(", ")||"—"}</dd></dl>
              {accountsDirty && <p>다른 계정의 변경 사항을 저장한 뒤 처리해 주세요.</p>}
              <div className="staff-actions">
                <button type="button" disabled={!selfAction} onClick={()=>{if(window.confirm("이 가입 신청을 거절할까요?")) activate(reject);}}>거절</button>
                <button type="button" disabled={!selfAction} className="staff-fill" onClick={()=>activate(approve)}><Check size={16}/>가입 승인</button>
              </div>
            </> : section==="permissions" && teacher ?
              <TeacherFeatures item={item} patch={patch} tabs={adminTabs}/> : section==="subjects" && teacher ?
              <div className="staff-subjects">{renderAssignments(item,assignments=>patch({assignments}))}</div> : <>
              <div className="staff-fields">
                {!admin && <label>{teacher?"이름":"부서명"}<input autoComplete="off" value={item.name||""} onChange={e=>patch({name:e.target.value})}/></label>}
                <label>아이디<input autoComplete="off" value={item.id||""} onChange={e=>{setIssue(null);patch({id:e.target.value});}}/></label>
                {teacher && <label>학교 역할<select value={role} onChange={e=>{setSelected(index);updateTeacherRole(index,e.target.value);}}>
                    {Object.entries(roleLabels).map(([k,text])=><option key={k} value={k}>{text}</option>)}
                  </select></label>}
                {teacher && automatic && <div className="staff-grades">
                  <label>담당 학년<select value={item.roleGrade} onChange={e=>patch({roleGrade:e.target.value,homeroomClass:""})}>
                    {!item.roleGrade && <option value="">학년 선택</option>}
                    {years.map(g=><option key={g} value={g}>{g}학년</option>)}
                  </select></label>
                  {role==="homeroom" && <label>담임반<select value={item.homeroomClass||""} onChange={e=>patch({homeroomClass:e.target.value})}>
                    <option value="">미지정</option>{classes.map(c=><option key={c} value={c}>{c}반</option>)}
                  </select></label>}
                </div>}
                <label className="staff-password">{saved ? "비밀번호 변경" : "비밀번호"}
                  <input type="password" autoComplete="new-password" placeholder={renamed?"아이디 변경 시 새 비밀번호 필요":saved?"변경할 때만 입력":"초기 비밀번호 입력"}
                    value={item.pw===saved?.pw || isHashedPw(item.pw) || item.pw===undefined ? "" : item.pw}
                    onChange={e=>{setIssue(null);patch({pw:e.target.value || saved?.pw || ""});}}/></label>
              </div>
              {admin ? <TabChecks tabs={adminTabs} selected={item.permissions||[]} onChange={permissions=>patch({permissions})}/> :
                <>
                  <GradeMatrix item={item} automatic={automatic} patch={patch}/>
                  {automatic && <p>{roleLabels[role]}은 담당 학년의 성적과 시간표를 자동으로 조회할 수 있습니다.</p>}
                  {department && <p className="staff-warning">부서 공용 계정은 현재 모든 학년을 조회할 수 있습니다. 위 설정을 저장해도 조회 범위는 제한되지 않습니다.</p>}
                </>}
              <button type="button" className="staff-remove" onClick={remove}><Trash2 size={14}/>{saved?"계정 삭제":"목록에서 삭제"}</button>
            </>}
          </fieldset>
        </>}
        {saveBar}
      </section>
    </div>
    {tool && <DirectoryTools mode={tool} close={()=>setTool("")} showToast={showToast} dirty={accountsDirty}
      busy={busy} reset={()=>run(resetAll)} download={downloadTeacherAccountTemplate}
      upload={async file=>{const n=items.length;const count=await handleTeacherExcel(file);if(count){setTool("");change("teacher",kind==="teacher"?n:drafts.teacher.length);}}}/>}
  </section>;
}
