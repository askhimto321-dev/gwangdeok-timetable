import React, { useEffect, useRef, useState } from "react";
import { CalendarRange, ChevronDown, ChevronUp, Download, LockKeyhole, RefreshCw, Search } from "lucide-react";
import { assertWorkYear, WORK_YEAR, FIRST_YEAR, schoolArchiveKey, schoolStorageKey } from "./schoolYear.js";
import { backupLabel } from "./backupPolicy.js";
import { readPriorSnapshotIndex, readSnapshotValue } from "./storage.js";
import { getAuthSession } from "./authClient.js";
import "./yearArchive.css";

async function request(op, args={}, path="archive") {
  const res = await fetch("/api/school-year/"+path, {
    method:"POST", headers:{"content-type":"application/json"}, credentials:"same-origin",
    body: JSON.stringify({session:getAuthSession(),workYear:WORK_YEAR,op,...args}),
  });
  const data = await res.json().catch(()=>null);
  if (!res.ok || data?.ok !== true) throw new Error(data?.error || "학년도 보관 상태를 확인할 수 없습니다.");
  return data;
}
const shortDate = date => new Date(date).toLocaleDateString("ko-KR", {timeZone:"Asia/Seoul"});
const states = {
  reviewMissing:"보관 기간이 지났으나 확정본 목록을 확인할 수 없습니다. 원본과 마지막 백업을 점검하세요.",
  review:"1년 보관 기간 종료 · 보관 연장 또는 삭제 검토 전까지 열람 중지", running:"보관 중", pending:"첫 예약 백업 대기", failed:"마감본 미확정 · 다음 예약 때 재시도",
  unavailable:"확정본을 확인할 수 없습니다. 다시 조회하고 마지막 스냅샷을 확인하세요.",
  damaged:"확정본의 일부가 사라졌거나 변경됐습니다. 원본과 직전 학년도 마지막 스냅샷을 확인하세요." };

function saveFile(file,year,key,source) {
  assertWorkYear();
  const url=URL.createObjectURL(file);
  const a=document.createElement("a");
  a.href=url;
  a.download=`KDTIME_${year}학년도_${source}_${backupLabel(key).replace(/[\\/:*?"<>|]/g,"_")}.json`;
  a.click();
  setTimeout(()=>URL.revokeObjectURL(url),2000);
}

// 직전 학년도 백업은 현재 자료의 복원 목록에서 제외한다. 확정본이 없어도 원래 회차에서 조회할 수 있다.
function PriorSnapshot() {
  const year=WORK_YEAR-1;
  const [snapshot,setSnapshot]=useState(null), [key,setKey]=useState("");
  const [busy,setBusy]=useState(false), [error,setError]=useState("");
  async function load() {
    if (snapshot) {setSnapshot(null);setError("");return;}
    setBusy(true);setError("");
    try {
      const last=await readPriorSnapshotIndex();
      if (!last?.keys.length) throw new Error("직전 학년도의 마지막 스냅샷에 조회할 자료가 없습니다.");
      setSnapshot(last);setKey(last.keys[0].key);
    } catch(e) {setError(e.message);} finally {setBusy(false);}
  }
  async function download() {
    const entry=snapshot?.keys.find(row=>row.key===key);
    if (!entry || !schoolArchiveKey(key,year) ||
        !window.confirm(`${year}학년도 마지막 스냅샷에서 ${backupLabel(key)} 자료를 받을까요? 학교에서 지정한 위치에 보관하세요.`)) return;
    setBusy(true);setError("");
    try {
      const value=await readSnapshotValue(snapshot.id,entry);
      if (value===undefined) throw new Error("선택한 자료를 확인할 수 없습니다.");
      saveFile(new Blob([JSON.stringify(value)],{type:"application/json"}),year,key,"마지막_스냅샷_"+snapshot.id.slice(0,13));
    } catch {setError("자료를 확인할 수 없어 다운로드를 중단했습니다. 스냅샷을 다시 열어 확인하세요.");}
    finally {setBusy(false);}
  }
  return <div className="ya-closed">
    <div className="ya-top"><b>{year}학년도 마지막 스냅샷</b>
      <span>읽기 전용{snapshot && ` · ${new Date(snapshot.at).toLocaleString("ko-KR",{timeZone:"Asia/Seoul"})} · ${snapshot.keys.length}개 자료`}</span>
      <button type="button" data-kdn-bare onClick={load} disabled={busy} aria-expanded={!!snapshot}>{snapshot?"스냅샷 닫기":"마지막 스냅샷 열기"}</button></div>
    {snapshot && <div className="ya-actions">
      <select aria-label="직전 학년도 스냅샷 자료" value={key} disabled={busy} onChange={e=>{setKey(e.target.value);setError("");}}>
        {snapshot.keys.map(k=><option key={k.key} value={k.key}>{backupLabel(k.key)}</option>)}</select>
      <button type="button" data-kdn-bare disabled={busy} onClick={download}><Download size={15}/>스냅샷 자료 받기</button>
    </div>}
    {busy && <p role="status">스냅샷을 확인하고 있습니다.</p>}
    {error && <p role="alert">{error}</p>}
  </div>;
}

function LinkReview({needsReview}) {
  const [input,setInput]=useState(""), [check,setCheck]=useState(null);
  const [busy,setBusy]=useState(false), [message,setMessage]=useState("");
  const [sid,setSid]=useState(""), [history,setHistory]=useState(null);
  const [count,setCount]=useState(null), [retry,setRetry]=useState(0);
  const links = (op,args) => request(op,{year:WORK_YEAR,...args},"links");
  useEffect(()=>{
    let active=true;
    setMessage("");
    links("status").then(d=>active && setCount(n=>n ?? d.total)).catch(e=>active && setMessage(e.message));
    return ()=>{active=false;};
  },[retry]);
  async function verify() {
    const pairs = input.trim().split(/\r?\n/).filter(v=>v.trim()).map(v=>v.trim().split(/\s+|,/));
    const save = !!check;
    if (save && !window.confirm(`${needsReview ? "마지막 스냅샷과의 차이 또는 미확인 항목이 있습니다. 원본을 먼저 확인하세요.\n" : ""}${check.count}명의 학번을 연결할까요? 동명이인은 이름만으로 구별할 수 없습니다. 원본의 구학번과 신학번을 다시 확인하세요. 저장한 연결은 이 화면에서 바꾸거나 삭제할 수 없습니다.`)) return;
    setBusy(true); setMessage("");
    try {
      const data = await links(save?"save":"preview",{pairs,confirm:check?.confirm});
      setCount(data.total+(save?data.count:0));
      if (save) {
        setMessage(`${data.count}명의 학번을 연결했습니다.`); setInput(""); setCheck(null);
      } else {
        setCheck(data); setMessage(`${data.count}명의 학번과 이름이 두 명단에서 일치합니다. 구학번과 신학번을 최종 확인해 주세요.`);
      }
    } catch (e) {setCheck(null);setMessage(e.message);}
    finally {setBusy(false);}
  }
  async function lookup(e) {
    e.preventDefault(); setBusy(true); setHistory(null); setMessage("");
    try { setHistory(await request("student",{year:WORK_YEAR-1,sid})); }
    catch (err) {setMessage(err.message);} finally {setBusy(false);}
  }
  return <div className="ya-links">
    <div className="ya-top"><b>진급 학번 연결{count!==null?` · ${count}명`:""}</b>
      <span>엑셀에서 구학번과 신학번 두 열을 제목 없이 복사해 붙여 넣으세요.</span></div>
    <div className="ya-actions"><textarea rows={3} disabled={busy || count===null} aria-label="구학번과 신학번" value={input}
      onChange={e=>{setInput(e.target.value);setMessage("");setCheck(null);}}
      placeholder={`${WORK_YEAR-1}학년도 구학번    ${WORK_YEAR}학년도 신학번`}/>
      <button type="button" data-kdn-bare disabled={busy || !input.trim() || count===null} onClick={verify}>{check?`${check.count}명 연결 저장`:"두 명단 대조"}</button>
    </div>
    {message && <p role={count===null?"alert":"status"}>{message}</p>}
    {count===null && message && <button type="button" data-kdn-bare onClick={()=>setRetry(n=>n+1)}>연결표 다시 확인</button>}
    <form className="ya-actions" onSubmit={lookup}><label htmlFor="ya-sid">연결한 학생의 이전 내신</label>
      <input id="ya-sid" type="text" inputMode="numeric" maxLength={5} value={sid} placeholder="현재 학번" disabled={busy || count===null}
        onChange={e=>{setSid(e.target.value.replace(/\D/g,""));setHistory(null);setMessage("");}}/>
      <button type="submit" data-kdn-bare disabled={busy || count===null || !/^[23]\d{4}$/.test(sid)}><Search size={15}/>조회</button>
    </form>
    {history && (history.subjects.length ? <div className="ya-table"><table>
      <caption>{history.year}학년도 확정본 · 읽기 전용</caption>
      <thead><tr>{["학기","과목","학점","원점수","성취도","등급"].map(v=><th key={v}>{v}</th>)}</tr></thead>
      <tbody>{history.subjects.map((r,i)=><tr key={i}>{[r.term,r.subject,r.credit,r.score,r.achievement,r.grade].map((x,k)=><td key={k}>{x||"–"}</td>)}</tr>)}</tbody>
    </table></div> : <p>입학연도와 학번을 확인할 수 있는 이전 내신이 없습니다.</p>)}
  </div>;
}

function ClosedYear({item}) {
  const {year,state,baseline}=item;
  const [open,setOpen]=useState(false), [entries,setEntries]=useState(null),[key,setKey]=useState("");
  const [progress,setProgress]=useState(""),[error,setError]=useState("");
  const toggle = async () => {
    setOpen(!open);
    if (open || entries) return;
    setError(""); setProgress("자료 목록 확인 중");
    try {
      const data = await request("index",{year});
      if (!data.entries?.length || !data.entries.every(row=>schoolArchiveKey(row.key,year))) throw new Error("확정본 목록을 확인해 주세요.");
      setEntries(data.entries); setKey(data.entries[0].key);
    } catch (e) {setError(e.message);} finally {setProgress("");}
  };
  const download = async () => {
    const entry=entries.find(row=>row.key===key);
    if (!entry || !window.confirm(`${year}학년도 ${backupLabel(key)} 자료를 JSON으로 받을까요? 학생 정보는 학교의 지정된 저장 위치에 보관하세요.`)) return;
    setError("");
    try {
      const parts=[];
      for (let i=0;i<entry.chunks;i++) {
        setProgress(`${i+1} / ${entry.chunks} 읽는 중`);
        const part=await request("part",{year,key,index:i});
        if (part.chunks!==entry.chunks) throw new Error("저장된 자료의 크기를 다시 확인해 주세요.");
        parts.push(Uint8Array.from(atob(part.data),char=>char.charCodeAt(0)));
      }
      const file = new Blob(parts,{type:"application/json"});
      if (file.size!==entry.byteLength) throw new Error("자료가 일부 누락되어 다운로드를 중단했습니다.");
      saveFile(file,year,key,"확정본");
    } catch(e) {setError(e.message);} finally {setProgress("");}
  };
  return <div className="ya-closed">
    <div className="ya-top"><b><LockKeyhole size={16}/>{year}학년도</b>
      {state==="complete" ? <><span>읽기 전용 · {item.count}개 자료 · {shortDate(+new Date(item.reviewAt)-1)}까지 보관 후 검토</span>
        <button type="button" data-kdn-bare onClick={toggle} disabled={!!progress} aria-expanded={open}>{open?"접기":"확정본 열기"}</button></>
        : <span role={["damaged","unavailable","failed","reviewMissing"].includes(state)?"alert":"status"}>{states[state]}</span>}</div>
    {state==="complete" && item.integrity==="verified" && baseline?.state==="matched" && <p>마감 후 원본과 확정본에서 변경된 항목이 없습니다. 마지막 스냅샷 대조를 마쳤습니다.</p>}
    {baseline?.state==="review" && <div role="alert">
      마지막 스냅샷과 확정본에 차이가 있습니다. 확정본에 없는 자료 {baseline.missing}개, 내용이 달라진 자료 {baseline.modified ?? 0}개입니다.
      {baseline.changed!=null && ` 학기별 명단에서 빠지거나 이름이 바뀐 항목은 ${baseline.changed}건입니다.`}
      {baseline.differences?.length>0 && <details><summary>확인할 자료 보기</summary>
        {baseline.differences.map(k=><p key={k}>{backupLabel(k)} · {baseline.missingKeys?.includes(k)?"확정본에 없음":"내용 변경"}</p>)}</details>}
    </div>}
    {(baseline?.incomplete || ["absent","unavailable"].includes(baseline?.state)) && <p role="alert">마지막 스냅샷과의 대조를 완료하지 못했습니다. 이전 명단과 보관 목록을 확인하세요.</p>}
    {item.integrity==="changed" && <p role="alert">마감 이후 원본이 변경됐습니다. 확정본에는 이후 변경분이 없습니다. 학번 연결 전에 관리자에게 확인하세요.</p>}
    {item.integrity==="unverified" && <p role="alert">이전 원본과 대조할 수 없습니다. 확정본과 직전 학년도 스냅샷을 확인하세요.</p>}
    {state==="complete" && open && entries && <>
      <div className="ya-actions">
        <select aria-label="보관 자료 선택" value={key} disabled={!!progress} onChange={e=>{setKey(e.target.value);setError("");}}>
          {entries.map(row=><option key={row.key} value={row.key}>{backupLabel(row.key)}</option>)}</select>
        <button type="button" data-kdn-bare onClick={download} disabled={!!progress}><Download size={15}/>선택 자료 받기</button>
      </div>
      {year===WORK_YEAR-1 && item.integrity==="verified" && <LinkReview needsReview={baseline?.state!=="matched"}/>}
    </>}
    {(progress||error) && <p role="status">{progress||error}</p>}
  </div>;
}

export default function YearArchive({inventory}) {
  const [archives,setArchives]=useState([]),[error,setError]=useState("");
  const [check,setCheck]=useState(null), [open,setOpen]=useState(false), [busy,setBusy]=useState(false);
  const revision=useRef(0);
  async function refresh(inspect=false) {
    const id=++revision.current;
    setBusy(true); setError(""); setCheck(null);
    try {
      const info = await request("status");
      if (revision.current!==id) return;
      if (info.active!==WORK_YEAR || !Array.isArray(info.archives)) throw new Error("학년도를 다시 확인해 주세요.");
      setArchives(info.archives);
      if (inspect) {
        const data = await inventory();
        if (revision.current!==id) return;
        if (!data?.current) throw new Error("현재 자료 목록을 확인할 수 없습니다.");
        setCheck(new Set(data.keys.filter(k=>schoolArchiveKey(k,WORK_YEAR))));
      }
    } catch(e) {if (revision.current===id) setError(e.message);}
    finally {if (revision.current===id) setBusy(false);}
  }
  useEffect(()=>{if (WORK_YEAR>FIRST_YEAR) refresh();},[]);
  const toggle = () => {
    if (!open) refresh(true);
    setOpen(!open);
  };
  const Icon = open ? ChevronUp : ChevronDown;
  return <section className="ya-panel" aria-label="학년도별 보관">
    <div className="ya-top">
      <b><CalendarRange size={18}/>학년도별 보관</b>
      <strong>{WORK_YEAR}학년도 사용 중</strong>
      <span>{WORK_YEAR+1}. 3. 1. 첫 예약 백업 후 자동 보관</span>
      <button type="button" data-kdn-bare onClick={toggle} aria-expanded={open}>{open?"접기":"보관 대상 확인"}<Icon size={15}/></button>
    </div>
    {open && <div className="ya-detail">
      <div className="ya-top"><b>{check?`현재 보관 대상 ${check.size}개`:"마감 전 점검"}</b>
        <button type="button" data-kdn-bare disabled={busy} onClick={()=>refresh(true)}><RefreshCw size={14}/>다시 조회</button></div>
      {check && <ul>{[["학생 명단","kd_roster"],["수강 명단","kd_enroll"],["시간표","kd_tt"],["공동 성적 산출","kd_teacher_grade_workspaces"],["학기 성적","kd_grades_semesters"],["모의고사","kd_grades_mocks"]].map(([label,k])=>{
        const found=check.has(schoolStorageKey(k));
        return <li key={k}><span>{label}</span><b data-found={found}>{found?"등록됨":"미등록"}</b></li>;
      })}</ul>}
      <p>현재 저장된 자료의 이름만 확인합니다. 전환 전에 미전송 임시본과 저장 오류를 확인하세요. 마감 시 비어 있거나 손상된 학생 명단은 확정하지 않습니다.</p>
      <p>연간 확정본은 최근 28회 스냅샷 및 각 학년도 마지막 스냅샷과 별도입니다. 1년 뒤 열람을 중지하고 보관 연장 또는 삭제를 검토합니다. 자동 삭제하지 않습니다. 계정, 개인 임시본, 첨부 원본은 제외됩니다.</p>
    </div>}
    {busy && <p role="status">학년도 자료를 확인하고 있습니다.</p>}
    {error && <div className="ya-top" role="alert"><span>{error}</span><button type="button" data-kdn-bare onClick={()=>refresh(open)}>재시도</button></div>}
    {archives.map(a=><ClosedYear key={a.year} item={a}/>)}
    {WORK_YEAR>FIRST_YEAR && <PriorSnapshot/>}
    {archives.length>0 && <button type="button" data-kdn-bare onClick={()=>refresh(open)} disabled={busy}>보관 상태 새로고침</button>}
  </section>;
}
