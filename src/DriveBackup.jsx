import React, { useEffect, useRef, useState } from "react";
import { ChevronDown, ChevronUp, Cloud, Download, FolderOpen, Monitor, RefreshCw, RotateCcw } from "lucide-react";
import DriveLink from "./DriveLink.jsx";
import ScriptBackup from "./ScriptBackup.jsx";
import { driveBackupLayout } from "./driveBackupLayout.js";
import { backupFileStamp } from "./backupPolicy.js";
import { sealBundle, unsealBundle } from "./driveCodec.js";
import { latestLocalBundle, driveCall, loadDriveBundle, localFilePlan, openLocalBundle } from "./driveClient.js";
import { driveRows, prepareDriveRestore } from "./driveRestore.js";
import { assertWorkYear, FIRST_YEAR, WORK_YEAR } from "./schoolYear.js";
import { listSnapshots, readSnapshotValue, readStorage, updateStorageGroup } from "./storage.js";
import "./yearArchive.css";
import "./driveBackup.css";

const labels = { queued:"접수됨", running:"백업 중", complete:"완료", failed:"실패", partial:"일부만 저장됨" };
const pending = last => ["queued","running"].includes(last?.state);
const when = at => new Date(at).toLocaleString("ko-KR", {timeZone:"Asia/Seoul", hourCycle:"h23",
  year:"numeric",month:"numeric",day:"numeric",hour:"2-digit",minute:"2-digit"});
const size = n => n >= 1048576 ? (n/1048576).toFixed(1)+" MB" : n >= 1024 ? (n/1024).toFixed(1)+" KB" : n+" B";

function downloadSafety(copy) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(copy)], {type:"application/json"}));
  const a = document.createElement("a");
  a.href = url;
  a.download = `kdtime-before-restore-${copy.year}-${backupFileStamp(copy.exportedAt)}.json`;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 2000);
}

async function downloadExcel(bundle) {
  if (!window.confirm(`${bundle.year}학년도 백업을 Excel로 받을까요? 학생 정보가 포함될 수 있고 파일은 암호화되지 않습니다. 학교가 지정한 곳에 보관하세요.`)) return;
  const [mod,{buildBackupWorkbook}] = await Promise.all([import("xlsx-js-style"), import("./backupWorkbook.js")]);
  const XLSX = mod.default?.utils ? mod.default : mod;
  const workbook = await buildBackupWorkbook(XLSX, bundle);
  assertWorkYear();
  XLSX.writeFile(workbook, `KDTIME_${bundle.year}학년도_${backupFileStamp(bundle.exportedAt)}.xlsx`, {compression:true});
}

function PcDownload({bundle,run,disabled}) {
  const [key,setKey]=useState("");
  const [saved,setSaved]=useState(false);
  function reset() { setKey(""); setSaved(false); }
  useEffect(()=>{
    if (!key) return;
    const timer=window.setTimeout(reset,5*60000);
    return ()=>window.clearTimeout(timer);
  },[key]);
  const create=()=>setKey(Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,"0")).join(""));
  const save=()=>run("복구 파일을 암호화하고 있습니다.",async()=>{
    if (!key || !saved) return;
    const bytes=await sealBundle(bundle,key);
    const check=await unsealBundle(bytes,key);
    if (JSON.stringify(check.bundle)!==JSON.stringify(bundle)) throw new Error("파일을 검증할 수 없습니다.");
    assertWorkYear();
    const url=URL.createObjectURL(new Blob([bytes],{type:"application/octet-stream"}));
    const a=document.createElement("a");
    a.download=`KDTIME_PC_${bundle.year}학년도_${bundle.snapId}.kdt`;
    a.href=url; a.click();
    window.setTimeout(()=>URL.revokeObjectURL(url),5000);
    reset();
  });
  if (!key) return <button type="button" data-kdn-bare className="dbk-primary" disabled={disabled} onClick={create}><Download size={15}/>PC용 암호화 백업 받기</button>;
  return <div className="dbk-save">
    <b>이 파일 전용 복구 키</b>
    <p>키를 복사해 백업과 다른 안전한 곳에 보관하세요. 잃어버리면 파일을 열 수 없습니다. 5분 뒤 또는 파일을 받으면 화면에서 지웁니다.</p>
    <input aria-label="PC 백업용 복구 키" readOnly value={key} onFocus={e=>e.target.select()} autoComplete="off" spellCheck="false"/>
    <div className="ya-actions">
      <label><input type="checkbox" disabled={disabled} checked={saved} onChange={e=>setSaved(e.target.checked)}/>복구 키를 따로 보관했습니다</label>
      <button type="button" data-kdn-bare className="dbk-primary" disabled={disabled || !saved} onClick={save}>.kdt 파일 받기</button>
      <button type="button" data-kdn-bare disabled={disabled} onClick={reset}>취소</button>
    </div>
  </div>;
}

function BackupContents({source, disabled, run, inventory, close, restored, readOnly}) {
  const {bundle, rows} = source;
  const current = bundle.year === WORK_YEAR;
  const selectable = current && !source.pc && !readOnly;
  const [selection,setSelection] = useState(new Set());
  const [plan,setPlan] = useState(null);
  const available = rows.filter(r => !r.empty);
  function toggle(key, checked) {
    const keys = new Set(selection);
    if (checked) keys.add(key); else keys.delete(key);
    setSelection(keys);
  }
  const preview = () => run("현재 자료를 대조하고 있습니다.",async () => {
    setPlan(await prepareDriveRestore({bundle, keys:[...selection], inventory, read:readStorage}));
  });
  const restore = () => run("선택한 자료를 복원하고 있습니다.",async () => {
    try {
      const count = await plan.restore({
        confirm:message => window.confirm(message), download:downloadSafety, updateGroup:updateStorageGroup,
      });
      if (count) restored(count);
    } finally { setPlan(null); }
  });
  return <div className="ya-detail">
    <div className="ya-top">
      <b>{bundle.year}학년도 · {when(bundle.exportedAt)}</b>
      <strong>파일 검증 완료 · {rows.length}개</strong>
      <button type="button" data-kdn-bare disabled={disabled} onClick={close}>백업 닫기</button>
    </div>
    {source.pc && <p>최근 스냅샷을 기준으로 저장합니다. 더 최근 변경분이 있으면 먼저 스냅샷을 새로 찍으세요.</p>}
    <div className="ya-actions">
      {source.pc && <PcDownload bundle={bundle} run={run} disabled={disabled}/>}
      <button type="button" data-kdn-bare disabled={disabled} onClick={()=>run("Excel 파일을 만들고 있습니다.",()=>downloadExcel(bundle))}><Download size={15}/>Excel 받기</button>
      {!current && <b>직전 학년도는 열람과 다운로드만 가능합니다.</b>}
      {selectable && !plan && <>
        <label><input type="checkbox" disabled={disabled || !available.length} checked={!!available.length && selection.size === available.length}
          onChange={e=>setSelection(new Set(e.target.checked ? available.map(r=>r.key) : []))}/>전체 선택</label>
        <button type="button" data-kdn-bare className="dbk-primary" disabled={disabled || !selection.size} onClick={preview}>복원 미리보기 · {selection.size}개</button>
      </>}
      {plan && <><b>복원 미리보기 · {selection.size}개 선택</b>
        <button type="button" data-kdn-bare disabled={disabled} onClick={()=>setPlan(null)}>선택 변경</button></>}
    </div>
    <div className="ya-table">
      {plan ? <table aria-label="복원 미리보기">
        <thead><tr><th>자료</th><th>현재</th><th>백업</th><th>복원 시</th></tr></thead>
        <tbody>{plan.comparison.map(row => <tr key={row.key}>
          <td>{row.label}</td><td>{row.before === null ? "없음" : size(row.before)}</td>
          <td>{row.after === null ? "연동" : size(row.after)}</td><td>{row.state}</td>
        </tr>)}</tbody>
      </table> : <table aria-label="백업 자료">
        <thead><tr>{selectable && <th>선택</th>}<th>자료</th><th>크기</th></tr></thead>
        <tbody>{rows.map(row => <tr key={row.key}>
          {selectable && <td><input type="checkbox" aria-label={row.label+" 선택"} checked={selection.has(row.key)}
            disabled={disabled || row.empty} onChange={e=>toggle(row.key,e.target.checked)}/></td>}
          <td title={row.key}>{row.label}</td><td>{row.empty ? "값 없음" : size(row.bytes)}</td>
        </tr>)}</tbody>
      </table>}
    </div>
    {selectable && plan && <>
      {plan.notice && <p>{plan.notice}</p>}
      {plan.missing.length > 0 && <details><summary>백업에 없어 유지하는 현재 자료 {plan.missing.length}개</summary>
        <p>{plan.missing.join(", ")}</p></details>}
      <div className="ya-actions">
        <button type="button" data-kdn-bare className="dbk-primary dbk-restore" disabled={disabled} onClick={restore}><RotateCcw size={15}/>선택 자료 복원</button>
        <span>복원 직전 자료를 안전 사본으로 받습니다. 미리보기 후 원본이 바뀌면 중단합니다.</span>
      </div>
    </>}
  </div>;
}

// 키는 이 입력칸에서만 읽는다. 서버 요청과 브라우저 저장소에 포함하지 않는다.
function LocalFile({disabled, run, show, clear}) {
  const fileInput = useRef(null), keyInput = useRef(null);
  const [count,setCount] = useState(0), [issue,setIssue] = useState("");
  useEffect(()=>{
    fileInput.current.focus({preventScroll:true});
    fileInput.current.scrollIntoView({block:"center"});
  },[]);
  function select(files) {
    clear(); setIssue(""); setCount(0);
    if (keyInput.current) keyInput.current.value="";
    if (!files.length) return;
    try { setCount(localFilePlan(files).files.length); }
    catch (e) { setIssue(e.message); }
  }
  const open = () => run("이 기기에서 파일을 확인하고 있습니다.",async () => {
    clear();
    const files = Array.from(fileInput.current.files);
    const key = keyInput.current.value.trim();
    keyInput.current.value = "";
    if (!/^[a-f0-9]{64}$/i.test(key)) throw new Error("복구 키는 숫자와 영문 A~F로 된 64자리입니다.");
    let bundle;
    try { bundle = await openLocalBundle(files, key); }
    catch { throw new Error("파일을 열 수 없습니다. 파일 이름과 내용, 복구 키를 다시 확인하세요."); }
    show(bundle);
  });
  return <div className="dbk-local">
    <div id="dbk-local-help">
      <p>Apps Script 백업은 내 드라이브의 <b>KDTIME 자동백업</b> 폴더에서 내려받으세요. ZIP은 먼저 압축을 푸세요.</p>
      <p><b>.kdt 파일 하나</b> 또는 <b>같은 회차의 모든 조각</b>을 한 번에 선택하세요. 조각 순서는 상관없습니다.</p>
    </div>
    <div className="ya-actions">
      <input type="file" aria-label="백업 파일" aria-describedby="dbk-local-help" multiple ref={fileInput} disabled={disabled}
        onChange={e=>select(e.target.files)}/>
      {count>0 && <input type="password" aria-label="복구 키" placeholder="64자리 복구 키" autoComplete="off" spellCheck="false" ref={keyInput} disabled={disabled}/>}
      <button type="button" data-kdn-bare className="dbk-primary" disabled={disabled || !count} onClick={open}>파일 열기</button>
    </div>
    {issue && <p role="alert">{issue}</p>}
    {count>0 && <p role="status">{count>1 && `조각 ${count}개가 모두 준비됐습니다. `}복구 키는 이 브라우저에서만 사용하며 서버에 보내지 않습니다.</p>}
  </div>;
}

export default function DriveBackup({busy, setBusy, onRestored, showToast, inventory}) {
  const [open,setOpen] = useState(false), [local,setLocal] = useState(false);
  const [status,setStatus] = useState(null), [checked,setChecked] = useState(null);
  const [automatic,setAutomatic] = useState(false), [excel,setExcel] = useState(false);
  const [year,setYear] = useState(WORK_YEAR), [files,setFiles] = useState(null), [fileId,setFileId] = useState("");
  const [skipped,setSkipped] = useState(0);
  const [source,setSource] = useState(null), [message,setMessage] = useState(""), [error,setError] = useState("");
  const [linking,setLinking] = useState(false), [loading,setLoading] = useState(true);
  const [scriptSetup,setScriptSetup] = useState(false), [localSession,setLocalSession] = useState(0);
  const [scriptView,setScriptView] = useState("loading"), [expanded,setExpanded] = useState(null);
  const methodId = React.useId();
  const lock = useRef(false);
  const scriptDisabled = !!busy || !!message || linking || loading;
  const disabled = scriptDisabled || scriptSetup;
  const readOnly = status?.web?.linked && !status.web.mine;
  const inProgress = pending(status?.last);
  const last = status?.last;
  const selected = files?.find(f=>f.id===fileId);
  const revision = status?.web?.revision;
  const driveRequest = (op,args={}) => driveCall(op,{...args,revision});
  function clear() { setSource(null); setError(""); }
  function clearFiles() { clear(); setFiles(null); setFileId(""); setSkipped(0); }
  function openLocal() {
    if (lock.current || disabled) return;
    clearFiles(); setOpen(false); setLocal(true); setLocalSession(i=>i+1);
  }
  async function run(label, action) {
    if (lock.current || busy || linking) return;
    lock.current = true;
    setBusy("drive"); setMessage(label); setError("");
    try { assertWorkYear(); await action(); }
    catch (e) {
      const text = e?.message || "작업을 완료하지 못했습니다. 상태를 다시 확인하세요.";
      setError(text); showToast?.(text,"error");
    } finally { setBusy(""); setMessage(""); lock.current=false; }
  }
  function applyStatus(data) {
    if (typeof data?.configured !== "boolean" || typeof data.enabled !== "boolean")
      throw new Error("드라이브 백업 설정을 확인하지 못했습니다. 다시 조회하세요.");
    if (revision !== data.web?.revision) clearFiles();
    setStatus(data);
    setAutomatic(data.enabled && !!data.automatic);
    setExcel(data.enabled && !!data.excel);
    setChecked(null);
  }
  function linked(next) {
    clearFiles();
    applyStatus(next);
    setLocal(false); setOpen(false);
  }
  useEffect(()=>{
    let active = true;
    driveCall("status").then(data=>{ if (active) applyStatus(data); })
      .catch(()=>{ if (active) setError("계정 연결 상태를 읽지 못했습니다. 상태를 다시 조회하세요."); })
      .finally(()=>{ if (active) setLoading(false); });
    return ()=>{ active=false; };
  },[]);
  const refresh = () => run("드라이브 상태를 확인하고 있습니다.",async () => {
    try {
      const next = await driveCall("status");
      applyStatus(next);
      if (!next.enabled || !next.configured) clearFiles();
    }
    catch (e) { setStatus(null); clearFiles(); throw e; }
  });
  function toggle() {
    if (open) { clearFiles(); setChecked(null); }
    else {setLocal(false);clearFiles();refresh();}
    setOpen(!open);
  }
  useEffect(() => {
    if (!inProgress || disabled) return;
    let stopped=false;
    const timer = window.setTimeout(async () => {
      try {
        const next = await driveCall("status");
        if (!stopped && !lock.current) {
          if (revision !== next.web?.revision) applyStatus(next);
          else setStatus(next);
          if (!next.enabled || !next.configured) clearFiles();
        }
      } catch { if (!stopped) setError("백업 상태를 확인하지 못했습니다. 다시 조회하세요."); }
    }, 8000);
    return () => { stopped=true; window.clearTimeout(timer); };
  }, [inProgress, disabled, status]);

  const check = () => run("저장 폴더에 연결하고 있습니다.",async () => {
    setChecked(null);
    const folder = await driveRequest("check");
    if (!folder?.name || folder.shared !== false || status.mode === "shared")
      throw new Error("개인 Google 계정의 내 드라이브에서 본인만 접근할 수 있는 전용 폴더를 사용하세요.");
    setChecked(folder);
  });
  function configure(enabled) {
    if (lock.current || disabled || readOnly) return;
    if (enabled) {
      if (!checked || !window.confirm(`내 드라이브의 ‘${checked.name}’ 폴더에 암호화한 학교 업무 백업을 저장합니다.\n${automatic ? "예약 스냅샷이 끝나면 자동으로 백업합니다." : "지금 백업을 누를 때만 저장합니다."}\n\n학생 자료를 개인 드라이브에 보관할 수 있는지 학교 기준과 승인을 확인했습니다.\n위 내용에 동의하고 백업 설정을 저장할까요?`)) return;
      if (excel && !window.confirm("Excel 사본은 암호화하지 않습니다. 폴더를 볼 수 있는 사람은 학생 이름과 성적 등 개인정보를 읽을 수 있습니다. Excel 사본도 저장할까요?")) return;
    } else if (!window.confirm("드라이브 백업만 끌까요? 구글 계정 연결과 이미 저장한 파일은 그대로 남습니다.")) return;
    run("백업 설정을 저장하고 있습니다.",async () => {
      setChecked(null);
      const next = await driveRequest("configure",{enabled, automatic:enabled && automatic, excel:enabled && excel,
        ...(enabled ? {authorized:true} : {})});
      applyStatus(next);
      clearFiles();
      showToast?.(next.enabled ? "드라이브 백업 설정을 저장했습니다." : "드라이브 백업을 껐습니다.","success");
    });
  }
  function disconnect() {
    if (disabled || !status?.web?.linked || !status.web.mine) return;
    if (!window.confirm("구글 드라이브 연결을 해제하고 백업을 중지할까요?\n\n이 계정에서 같은 Google Cloud 프로젝트를 사용하는 다른 앱의 권한도 취소될 수 있습니다.\n기존 파일은 남지만 다시 열려면 이전 복구 키가 필요합니다. 키를 따로 보관했는지 확인하세요.\n다시 연결하면 새 폴더와 새 키로 백업합니다. 기존 폴더와 키를 유지하려면 재인증을 선택하세요.")) return;
    run("구글 계정 연결을 해제하고 있습니다.",async()=>{
      const next=await driveRequest("disconnect",{confirm:true});
      linked(next);
      if (next.revoked) showToast?.("연결을 해제했습니다. 기존 파일은 드라이브에 남습니다.","success");
      else setError("사이트 연결은 해제했습니다. Google 계정에서 앱 접근 권한이 철회됐는지 확인하세요.");
    });
  }
  const backup = () => run("백업을 요청하고 있습니다.",async () => {
    const result = await driveRequest("now");
    if (!result.queued) throw new Error("백업 접수 여부를 확인할 수 없습니다. 다시 조회하세요.");
    setStatus(s=>({...s,last:{state:"queued"}}));
    clearFiles();
    showToast?.("드라이브 백업을 접수했습니다. 완료 여부는 상태에서 확인하세요.","info");
  });
  const list = () => run("백업 목록을 읽고 있습니다.",async () => {
    clearFiles();
    const data = await driveRequest("list",{year});
    if (!Array.isArray(data.files)) throw new Error("백업 목록을 확인할 수 없습니다.");
    setFiles(data.files); setFileId(data.files[0]?.id || ""); setSkipped(data.skipped || 0);
  });
  function show(bundle,fromPC=false) {
    assertWorkYear();
    setSource({bundle, rows:driveRows(bundle), fromPC});
    setLocal(false);
  }
  const latest = () => run("최근 스냅샷의 업무 자료를 확인하고 있습니다.",async()=>{
    clearFiles(); setLocal(false);setOpen(false);
    applyStatus(await driveCall("status"));
    const bundle=await latestLocalBundle(listSnapshots,readSnapshotValue);
    setSource({bundle,rows:driveRows(bundle),pc:true});
  });
  const view = () => run("백업 파일을 내려받아 검증하고 있습니다.",async () => {
    clear();
    const bundle = await loadDriveBundle({year, id:fileId, snapId:selected.snapId},driveRequest);
    if (bundle.year !== year || bundle.snapId !== selected.snapId) throw new Error("선택한 회차와 다른 백업입니다. 다시 조회하세요.");
    show(bundle);
  });
  function restored(count) {
    clear(); onRestored?.();
    showToast?.(`${count}개 자료를 복원했습니다. 새로고침하면 반영됩니다.`,"success");
  }
  const contents = source && <BackupContents key={source.bundle.snapId} source={source} disabled={disabled} run={run} inventory={inventory} close={clear} restored={restored} readOnly={readOnly}/>;
  const pcSource = source?.pc || source?.fromPC;
  const {order,alternate,waiting} = driveBackupLayout(scriptView, status, loading);
  const webPanel = <>
    <DriveLink status={status} disabled={!!busy || !!message || loading || scriptSetup} open={open} toggle={toggle}
      update={linked} onBusy={setLinking} notify={showToast} refresh={refresh} backup={backup} inProgress={inProgress}>
      <b><Cloud size={20} aria-hidden="true"/>내 드라이브 · 웹 앱</b>
      {status && <strong data-enabled={status.enabled}>{status.enabled ? status.automatic ? "자동 백업 켜짐" : "수동 백업" : status.configured ? "백업 꺼짐" : "연결 전"}</strong>}
      {status?.enabled && status.excel && <span>암호화하지 않은 Excel 포함</span>}
    </DriveLink>
    {!status && error && <p role="alert">{error}</p>}
    {last && !linking && <p role={["failed","partial"].includes(last.state) ? "alert" : "status"}>
      최근 백업 {labels[last.state] || "상태 미확인"}{last.at && " · "+when(last.at)}{last.count > 0 && ` · ${last.count}개`}
      {last.error && " · "+last.error}
    </p>}
    {open && !linking && status?.configured && <>
      <div className="ya-detail">
        <div className="ya-top">
          <b>{status?.configured && !readOnly ? "백업 설정" : "백업 상태"}</b>
          {status?.enabled && !last && <span>최근 백업 기록이 없습니다.</span>}
          <button type="button" data-kdn-bare disabled={disabled} onClick={refresh}><RefreshCw size={14}/>상태 다시 조회</button>
        </div>
        {status?.configured && !readOnly && <>
          <div className="ya-actions">
            <button type="button" data-kdn-bare disabled={disabled} onClick={check}>연결 확인</button>
            {checked ? <b role="status">연결됨 · 내 드라이브 · {checked.name}</b>
              : <span>{status.folderName || "저장 폴더"} · 설정을 저장하기 전에 연결을 확인하세요.</span>}
          </div>
          <div className="ya-actions">
            <label><input type="checkbox" checked={automatic} disabled={disabled || !checked} onChange={e=>setAutomatic(e.target.checked)}/>예약 스냅샷 후 자동 백업</label>
            <label><input type="checkbox" checked={excel} disabled={disabled || !checked} onChange={e=>setExcel(e.target.checked)}/>암호화하지 않은 Excel 사본도 저장</label>
            <button type="button" data-kdn-bare disabled={disabled || !checked || inProgress} onClick={()=>configure(true)}>{status.enabled ? "설정 저장" : "백업 활성화"}</button>
          </div>
          <p>본인만 접근할 수 있는 전용 폴더를 사용하세요. 복구용 .kdt 파일은 암호화되며, Excel은 열람용입니다. 계정·개인 임시본·첨부 원본은 제외됩니다.</p>
        </>}
        {!readOnly && (status.enabled || status.web?.linked) && <div className="ya-actions">
          {status.enabled && <button type="button" data-kdn-bare disabled={disabled} onClick={()=>configure(false)}>백업 끄기</button>}
          {status.web?.linked && <button type="button" data-kdn-bare disabled={disabled} onClick={disconnect}>연결 해제</button>}
          {status.web?.linked && <span>백업만 끄면 계정 연결은 유지됩니다.</span>}
        </div>}
      </div>
      {status?.enabled && status.configured && <div className="ya-detail">
        <div className="ya-actions"><b>드라이브 백업 열람</b>
          <select aria-label="드라이브 백업 학년도" value={year} disabled={disabled} onChange={e=>{clearFiles();setYear(Number(e.target.value));}}>
            <option value={WORK_YEAR}>{WORK_YEAR}학년도</option>
            {WORK_YEAR>FIRST_YEAR && <option value={WORK_YEAR-1}>{WORK_YEAR-1}학년도 · 읽기 전용</option>}
          </select>
          <button type="button" data-kdn-bare disabled={disabled} onClick={list}>백업 목록 조회</button>
        </div>
        {files && (files.length ? <div className="ya-actions">
          <select className="dbk-files" aria-label="드라이브 백업 파일" value={fileId} disabled={disabled} onChange={e=>{clear();setFileId(e.target.value);}}>
            {files.map(f=><option key={f.id} value={f.id}>{f.name} · {size(f.size)}</option>)}
          </select>
          <button type="button" data-kdn-bare disabled={disabled || !selected} onClick={view}>백업 열기</button>
        </div> : <p role="status">{year}학년도에 열 수 있는 백업이 없습니다.</p>)}
        {skipped > 0 && <p role="alert">무결성을 확인할 수 없는 백업 {skipped}개를 목록에서 제외했습니다.</p>}
      </div>}
      {!pcSource && contents}
    </>}
  </>;
  return <section className="ya-panel dbk" aria-label="Google 드라이브 백업과 PC 백업">
    {waiting && !linking && <p role="status" className="dbk-wait"><Cloud size={18} aria-hidden="true"/>드라이브 연결 상태 확인 중</p>}
    {order.map(kind=>{
      if (linking && kind==="script") return null;
      const isWeb = kind==="web";
      const secondary = !linking && alternate===kind;
      const isOpen = expanded===kind;
      const Chevron = isOpen ? ChevronUp : ChevronDown;
      // 두 응답을 기다리는 동안에는 연결 전 버튼을 먼저 노출하지 않는다.
      const pendingView = isWeb ? loading || (waiting && status && !status.configured && !status.enabled)
        : scriptView==="loading" || (waiting && scriptView==="off");
      return <div key={kind} className="dbk-method" hidden={!linking && pendingView}>
        {secondary && <button type="button" data-kdn-bare className="dbk-alternate"
          aria-expanded={isOpen} aria-controls={methodId+kind} disabled={disabled}
          onClick={()=>setExpanded(isOpen ? null : kind)}>
          <Chevron size={16} aria-hidden="true"/>다른 연결 방식 <span>{isWeb ? "웹 앱" : "간편 연결"}</span>
        </button>}
        <div className="dbk-method-body" id={methodId+kind} hidden={secondary && !isOpen}>
          {isWeb ? webPanel : <ScriptBackup disabled={scriptDisabled} webActive={!!status?.enabled}
            onViewChange={setScriptView} onSetupChange={setScriptSetup} onOpenLocal={openLocal}/>}
        </div>
      </div>;
    })}
    {!linking && <div className="ya-detail dbk-pc" role="region" aria-label="내 PC 백업">
      <div className="dbk-row">
        <div className="dbk-title"><b><Monitor size={20} aria-hidden="true"/>내 PC 백업</b><span>암호화 파일 · Excel</span></div>
        <div className="ya-actions dbk-nav">
          <button type="button" data-kdn-bare disabled={disabled || !status} onClick={latest}><Download size={16}/>PC에 저장</button>
          <button type="button" data-kdn-bare disabled={disabled || (!status && !local)} aria-expanded={local}
            onClick={local?()=>{clearFiles();setLocal(false);}:openLocal}><FolderOpen size={16}/>{local?"파일 선택 닫기":"백업 파일 열기"}</button>
        </div>
      </div>
      {local && <LocalFile key={localSession} disabled={disabled} run={run} show={bundle=>show(bundle,true)} clear={clear}/>}
      {pcSource && contents}
    </div>}
    {message && <p role="status">{message}</p>}
    {status && error && <p role="alert">{error}</p>}
  </section>;
}
