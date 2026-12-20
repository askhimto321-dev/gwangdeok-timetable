import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Check, ChevronDown, ChevronUp, Cloud, Copy, ExternalLink, FolderOpen, RefreshCw } from "lucide-react";
import { scriptCall } from "./scriptBackupClient.js";
import DriveRestoreCheck from "./DriveRestoreCheck.jsx";
import "./scriptBackup.css";

const states = {off:"연결 전", pending:"연결 중", paired:"승인 대기", active:"자동 백업 켜짐", paused:"일시 정지"};
const progress = {preparing:"준비 중", ready:"드라이브 저장 대기", failed:"실패", complete:"저장 완료"};
const clock = (ms,date=true) => new Date(ms).toLocaleString("ko-KR",{
  timeZone:"Asia/Seoul", hourCycle:"h23", hour:"2-digit", minute:"2-digit",
  ...(date && {month:"numeric", day:"numeric"}),
});

function PrivateCopy({label,value,disabled,children}) {
  const field = useRef(null);
  const [shown,setShown] = useState(false), [note,setNote] = useState("");
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setNote("복사했습니다.");
      setShown(false);
    } catch {
      setShown(true);
      setNote("선택된 내용을 직접 복사해 주세요.");
      requestAnimationFrame(()=>field.current?.select());
    }
  }
  return <div className="skb-copy">
    <div className="ya-actions">
      <button type="button" data-kdn-bare className={children?"dbk-primary":""} disabled={disabled}
        onClick={copy}><Copy size={16} aria-hidden="true"/>{label} 복사</button>
      <button type="button" data-kdn-bare aria-expanded={shown} disabled={disabled}
        onClick={()=>{setShown(!shown);setNote("");}}>{label} {shown?"숨기기":"보기"}</button>
      {children}
      {note && <span role="status">{note}</span>}
    </div>
    {shown && <textarea readOnly aria-label={label} ref={field} autoComplete="off" spellCheck="false"
      value={value} rows={children?7:2} onFocus={event=>event.target.select()}/>}
  </div>;
}

function Setup({setup,expiresAt,disabled,run}) {
  const [keySaved,setKeySaved] = useState(false), [install,setInstall] = useState(false);
  const [pin,setPin] = useState(""), [authorized,setAuthorized] = useState(false), [includeLatest,setLatest] = useState(false);
  const heading = useRef(null);
  useLayoutEffect(()=>{
    const target = heading.current;
    target.focus({preventScroll:true});
    const {top} = target.getBoundingClientRect();
    if (top < 130 || top + 240 > window.innerHeight) target.scrollIntoView({block:"start",behavior:"instant"});
  },[install]);
  return <div className="ya-detail">
    <div className="ya-top">
      <strong>{install?"2 / 2":"1 / 2"}</strong>
      <b tabIndex={-1} ref={heading}>{install?"개인 구글 계정 연결":"복구 키 보관"}</b>
      <span>한국 시간 {clock(expiresAt,false)}까지 · 이 창을 열어 두세요</span>
    </div>
    {!install ? <>
      <p>백업 파일을 열 때 필요한 64자리 키입니다. 이 화면에서만 볼 수 있으니 드라이브와 다른 안전한 곳에 저장하세요.</p>
      <PrivateCopy key="key" label="복구 키" value={setup.recoveryKey} disabled={disabled}/>
      <label><input type="checkbox" checked={keySaved} disabled={disabled}
        onChange={event=>setKeySaved(event.target.checked)}/>복구 키를 따로 보관했습니다</label>
      <div className="ya-actions">
        <button type="button" data-kdn-bare className="dbk-primary" disabled={disabled || !keySaved}
          onClick={()=>setInstall(true)}>다음 단계</button>
      </div>
    </> : <>
      <div className="dbk-guide">
        <ol>
          <li><div>코드를 복사하고 Apps Script에서 새 비공개 프로젝트를 여세요.
            <PrivateCopy key="code" label="연결 코드" value={setup.script} disabled={disabled}>
              <a href="https://script.google.com/home/projects/create" target="_blank" rel="noopener noreferrer">Apps Script 열기 <ExternalLink size={14} aria-hidden="true"/></a>
            </PrivateCopy>
          </div></li>
          <li><div>기본 코드를 모두 지우고 붙여넣은 뒤 저장하세요. <code>installKDTIME</code>을 선택해 <b>실행</b>하고 계정과 권한을 확인하세요.
            <p>스크립트가 드라이브 전체에 접근합니다. 프로젝트를 배포하거나 코드와 확인 번호를 공유하지 마세요.</p></div></li>
          <li><div>실행 로그에 표시된 <b>KDTIME 연결 확인 번호</b>를 입력하세요.
            <div className="ya-actions"><input className="skb-pin" type="text" inputMode="numeric" maxLength={6}
              aria-label="KDTIME 연결 확인 번호" placeholder="숫자 6자리" autoComplete="off" spellCheck="false"
              disabled={disabled} value={pin} onChange={event=>setPin(event.target.value.replace(/\D/g,""))}/></div>
          </div></li>
        </ol>
      </div>
      <div className="dbk-checks">
        <label><input type="checkbox" checked={authorized} disabled={disabled}
          onChange={event=>setAuthorized(event.target.checked)}/>학생 자료를 이 개인 계정에 보관하도록 학교 승인을 받았습니다</label>
        <label><input type="checkbox" checked={includeLatest} disabled={disabled}
          onChange={event=>setLatest(event.target.checked)}/>가장 최근 예약 스냅샷도 한 번 백업하기 (선택)</label>
      </div>
      <div className="ya-actions">
        <button type="button" data-kdn-bare disabled={disabled} onClick={()=>setInstall(false)}>이전 단계</button>
        <button type="button" data-kdn-bare className="dbk-primary" disabled={disabled || !keySaved || !authorized || pin.length!==6}
          onClick={()=>run("activate",{pin,keySaved,authorized,includeLatest})}><Check size={16} aria-hidden="true"/>연결하고 자동 백업 켜기</button>
      </div>
    </>}
  </div>;
}

function Manage({status,disabled,run,openLocal}) {
  const paused = status.state === "paused";
  function disconnect() {
    if (window.confirm("내 드라이브 자동 백업을 해제할까요? 저장한 파일은 남습니다. 기존 파일을 열려면 복구 키를 보관해야 합니다."))
      run("disconnect",{confirm:true});
  }
  function resume() {
    if (window.confirm("학생 자료를 이 개인 계정에 보관할 학교 승인이 유효한지 확인하세요. 자동 백업을 다시 시작할까요?"))
      run("resume",{authorized:true});
  }
  return <div className="ya-detail">
    <div className="ya-top">
      <b>매일 12시 · 18시 예약 스냅샷</b>
      <span>{status.lastSeen ? "스크립트 마지막 접속 "+clock(status.lastSeen) : "스크립트 접속 대기"}</span>
    </div>
    <p>{paused ? "일시 정지 중에는 새 예약분을 건너뜁니다. 이미 준비한 파일은 재개 후 저장합니다." :
      "Apps Script가 약 10분마다 새 백업을 확인합니다."} 내 드라이브의 ‘KDTIME 자동백업’ 폴더를 비공개로 유지하세요.</p>
    {status.mine && <div className="ya-actions">
      {!paused && <button type="button" data-kdn-bare className="dbk-primary"
        disabled={disabled || status.queued || ["preparing","ready"].includes(status.last?.state)}
        onClick={()=>run("latest")}>최근 예약분 백업</button>}
      <button type="button" data-kdn-bare className={paused?"dbk-primary":""} disabled={disabled || status.keyChanged}
        onClick={paused?resume:()=>run("pause",{authorized:true})}>{paused?"자동 백업 재개":"일시 정지"}</button>
      <button type="button" data-kdn-bare disabled={disabled} onClick={disconnect}>간편 연결 해제</button>
    </div>}
    {status.mine && !status.keyChanged && <DriveRestoreCheck key={status.revision} revision={status.revision} disabled={disabled}/>}
    <div className="ya-actions">
      <button type="button" data-kdn-bare disabled={disabled} onClick={openLocal}><FolderOpen size={16} aria-hidden="true"/>내려받은 파일 열기</button>
      <span>.kdt 파일을 내려받고 복구 키로 여세요. .kdt.001-of-…로 나뉜 파일은 같은 회차의 조각을 모두 선택하세요.</span>
    </div>
  </div>;
}

export default function ScriptBackup({disabled,webActive,onOpenLocal,onSetupChange,onViewChange}) {
  const [status,setStatus] = useState(null), [setup,setSetup] = useState(null);
  const [open,setOpen] = useState(false), [busy,setBusy] = useState("");
  const [error,setError] = useState(""), [notice,setNotice] = useState("");
  const request = useRef(null);
  const state = status?.state, last = status?.last;
  const waiting = state === "pending" || state === "paired";
  const linked = state === "active" || state === "paused";
  const blocked = !!disabled || !!busy;
  const editing = !!setup || (open && state === "off");

  function update({status:next,setup:issued}) {
    setStatus(next);
    const sameSetup = next.mine && next.revision===status?.revision && ["pending","paired"].includes(next.state);
    if (!sameSetup || issued) setSetup(issued || null);
    if (next.state==="off" && waiting) setOpen(false);
  }

  async function run(op,args={}) {
    if (request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setBusy(op); setError(""); setNotice("");
    try {
      const next = await scriptCall(op,{...args,revision:status?.revision},controller.signal);
      if (controller.signal.aborted) return;
      update(next);
      if (op === "begin") setOpen(true);
      if (op === "cancel" || op === "disconnect") {
        setOpen(false);
        setNotice("연결을 중단했습니다. 이미 설치했다면 Apps Script에서 stopKDTIME을 실행해 예약을 정리하세요.");
      }
      if (op === "latest" || (op === "activate" && args.includeLatest)) {
        const {queued,last} = next.status;
        if (queued || ["preparing","ready"].includes(last?.state))
          setNotice("최근 예약분을 요청했습니다. 저장까지 10분 이상 걸릴 수 있습니다.");
        else if (op === "activate" && !last)
          setNotice("완료된 예약분이 없어 다음 예약 스냅샷부터 백업합니다.");
      }
    } catch (e) {
      // 번호 오류로 연결이 취소됐거나 승인 응답만 유실됐을 수 있다. 승인을 반복하지 않고 상태만 확인한다.
      if (op==="activate" && !controller.signal.aborted) {
        const fresh = await scriptCall("status",{},controller.signal).catch(()=>null);
        if (fresh && !controller.signal.aborted) {
          update(fresh);
          if (fresh.status.state==="active" && fresh.status.mine) return;
        }
      }
      if (!controller.signal.aborted) setError(e.message);
    } finally {
      if (request.current === controller) { request.current=null;setBusy(""); }
    }
  }
  useEffect(()=>{
    run("status");
    return ()=>{ request.current?.abort();request.current=null; };
  },[]);
  useLayoutEffect(()=>{onSetupChange?.(editing);},[editing,onSetupChange]);
  // 계정 정보나 연결 코드는 넘기지 않고 표시 순서에 필요한 상태만 알린다.
  const view = state === "off" && (error || notice) ? "notice" : state || (error ? "error" : "loading");
  useLayoutEffect(()=>{onViewChange?.(view);},[view,onViewChange]);
  useEffect(()=>{
    if (!setup) return;
    const timer = setTimeout(()=>{
      setSetup(null);
      setOpen(false);
      setError("연결 시간이 지났습니다. 상태를 다시 조회하고 새 코드로 시작하세요.");
    },Math.max(0,status.expiresAt-Date.now()));
    return ()=>clearTimeout(timer);
  },[setup,status?.expiresAt]);

  const Chevron = open ? ChevronUp : ChevronDown;
  return <section className="skb" aria-label="내 드라이브 자동 백업" aria-busy={!!busy}>
    <div className="dbk-row">
      <div className="dbk-title">
        <b><Cloud size={20} aria-hidden="true"/>내 드라이브 · 간편 연결</b>
        {status && <strong data-enabled={state==="active" && !status.keyChanged}>{linked && status.keyChanged ? "전송 중지" : states[state]}</strong>}
        {status && !status.mine ? <span>연결한 관리자만 변경 가능</span> :
          !open && state==="off" && <span>Google Cloud 설정 없이 · 매일 12시·18시</span>}
      </div>
      <div className="ya-actions dbk-nav">
        {(linked || error || (waiting && !setup) || !status) &&
          <button type="button" data-kdn-bare disabled={blocked}
            onClick={()=>run("status")}><RefreshCw size={15} aria-hidden="true"/>{busy==="status"?"조회 중":"상태 다시 조회"}</button>}
        {waiting && status.mine && <button type="button" data-kdn-bare disabled={blocked}
          onClick={()=>run("cancel")}>간편 연결 취소</button>}
        {(state==="off" || linked) && <button type="button" data-kdn-bare disabled={blocked}
          aria-expanded={open} className={!open && !webActive ? "dbk-primary":""}
          onClick={()=>{setOpen(!open); setNotice("");}}>{open?"접기":linked?"백업 관리":"간편 연결 시작"}<Chevron size={15} aria-hidden="true"/></button>}
      </div>
    </div>
    {linked && status.keyChanged && <p role="alert">서버 보호 설정이 변경돼 전송을 중지했습니다. 기존 설정을 복구하거나 새로 연결하세요. 이전 파일은 원래 복구 키로 열 수 있습니다.</p>}
    {linked && !status.keyChanged && state==="active" && status.lastSeen>0 && Date.now()-status.lastSeen>30*60000 &&
      <p role="alert">30분 넘게 접속이 없습니다. Apps Script에서 syncKDTIME 예약과 실행 기록을 확인하세요.</p>}
    {linked && status.missed && <p role="alert">최근 저장을 확인하지 못한 회차 · {clock(status.missed.at)} · 사이트의 예약 백업과 내 드라이브를 확인하세요.</p>}
    {linked && last && <p role={last.state==="failed"?"alert":"status"}>최근 백업 {progress[last.state]}
      {!!last.at && " · "+clock(last.at)}{last.count>0 && " · 자료 "+last.count+"개"}{last.parts>1 && " · 파일 "+last.parts+"개"}
      {last.error && " · "+last.error}</p>}
    {linked && status.queued && !notice && <p role="status">다음 백업 대기 중</p>}
    {webActive && (open || waiting || linked) && <p>웹 앱 백업이 켜져 있습니다. 두 방식은 따로 저장됩니다.</p>}
    {open && state==="off" && <div className="ya-detail">
      <div className="ya-top"><b>Google Cloud 설정 없이 연결</b><span>복구 키 보관 → Apps Script 실행 → 확인 번호 입력</span></div>
      <p>개인 구글 계정의 새 비공개 프로젝트에서만 실행하세요. 스크립트에 드라이브 전체 접근 권한이 필요합니다.
        {" "}코드와 프로젝트를 공유하지 마세요. 학교 승인을 확인하고 자동 백업을 켠 뒤부터 암호화한 자료를 전송합니다.</p>
      <div className="ya-actions">
        <button type="button" data-kdn-bare className="dbk-primary" disabled={blocked || !status.mine}
          onClick={()=>run("begin")}>연결 코드 만들기</button>
        <span>15분 안에 완료해 주세요.</span>
      </div>
    </div>}
    {setup && <Setup setup={setup} expiresAt={status.expiresAt} disabled={blocked} run={run}/>}
    {waiting && !setup && status.mine && <p>이 화면에서는 이전 복구 키를 다시 볼 수 없습니다. 기존 연결을 취소하고 처음부터 진행하세요.</p>}
    {open && linked && <Manage status={status} disabled={blocked} run={run} openLocal={()=>{setOpen(false);onOpenLocal();}}/>}
    {error && <p role="alert">{error}</p>}
    {notice && <p role="status">{notice}</p>}
  </section>;
}
