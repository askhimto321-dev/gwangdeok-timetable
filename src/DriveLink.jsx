import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ChevronDown, ChevronUp, Copy, ExternalLink, RefreshCw } from "lucide-react";
import { driveCall } from "./driveClient.js";
import { CALLBACK_URI, createDriveFlow, parseWebClient } from "./driveLinkFlow.js";

function CopyField({label,value,secret=false}) {
  const [visible,setVisible] = useState(!secret);
  const [note,setNote] = useState("");
  const input = useRef(null);
  async function copy() {
    try { await navigator.clipboard.writeText(value); setNote("복사했습니다."); }
    catch {
      if (!visible) { setNote("복구 키 보기를 누른 뒤 직접 복사하세요."); return; }
      setNote("선택된 값을 직접 복사하세요.");
      requestAnimationFrame(()=>input.current?.select());
    }
  }
  return <div className="ya-actions dbk-copy">
    <textarea rows={1} aria-label={label} ref={input} readOnly autoComplete="off" spellCheck="false"
      value={visible ? value : "••••••••••••••••"} onFocus={e=>e.target.select()}/>
    {secret && <button type="button" data-kdn-bare onClick={()=>setVisible(!visible)}>{label} {visible?"숨기기":"보기"}</button>}
    <button type="button" data-kdn-bare onClick={copy}><Copy size={15}/>{label} 복사</button>
    {note && <span role="status">{note}</span>}
  </div>;
}

function GoogleSetup({redirectUri,registered,cancel}) {
  const input = useRef(null), lock = useRef(false);
  const [selected,setSelected] = useState(false), [saving,setSaving] = useState(false), [error,setError] = useState("");
  async function register() {
    if (lock.current) return;
    const file = input.current.files?.[0];
    input.current.value = "";
    setSelected(false); setError("");
    if (!file || !file.size || file.size > 65536) {
      setError("Google Cloud에서 받은 웹 앱 JSON 파일을 선택하세요.");
      return;
    }
    lock.current = true;
    setSaving(true);
    try {
      const text = await file.text().catch(()=>{throw new Error("파일을 읽지 못했습니다. JSON 파일을 다시 선택하세요.");});
      const web = parseWebClient(text,redirectUri);
      const status = await driveCall("register",{web});
      if (!status.web?.ready) throw new Error("웹 앱 등록 상태를 다시 확인하세요.");
      registered(status);
    } catch (e) { setError(e?.message || "웹 앱을 등록할 수 없습니다. 설정을 다시 확인하세요."); }
    finally { lock.current = false; setSaving(false); }
  }
  return <div className="ya-detail dbk-guide">
    <div className="ya-top"><b>처음 한 번만 Google 웹 앱 등록</b>
      <button type="button" data-kdn-bare disabled={saving} onClick={cancel}>닫기</button>
    </div>
    <ol>
      <li><div><a href="https://console.cloud.google.com/projectcreate" target="_blank" rel="noopener noreferrer">백업 전용 Google Cloud 프로젝트</a>를 만들고
        {" "}<a href="https://console.cloud.google.com/apis/library/drive.googleapis.com" target="_blank" rel="noopener noreferrer">Google Drive API</a>를 사용 설정하세요.</div></li>
      <li><div><a href="https://console.cloud.google.com/auth/overview" target="_blank" rel="noopener noreferrer">Google 인증 플랫폼</a>에서 동의 화면을 설정하고 ‘데이터 액세스’에 <code>drive.file</code> 권한만 추가하세요.
        외부 앱의 ‘테스트’ 상태에서는 7일 뒤 인증이 만료됩니다. 자동 백업을 계속하려면 ‘프로덕션’으로 게시하세요.</div></li>
      <li><div><a href="https://console.cloud.google.com/auth/clients/create" target="_blank" rel="noopener noreferrer">OAuth 클라이언트 만들기</a>에서 ‘웹 애플리케이션’을 선택하세요.
        아래 주소를 ‘승인된 리디렉션 URI’에 추가하고 JSON을 내려받으세요.
        <CopyField label="주소" value={redirectUri}/></div></li>
      <li><div>내려받은 JSON을 선택해 등록한 뒤 ‘구글 드라이브 연결’을 누르세요. 파일에 비밀키가 있으니 다른 사람에게 보내지 마세요.
        <div className="ya-actions">
          <input type="file" aria-label="Google 웹 앱 OAuth JSON" ref={input} accept=".json,application/json" disabled={saving}
            onChange={e=>{setSelected(!!e.target.files.length);setError("");}}/>
          <button type="button" data-kdn-bare disabled={!selected || saving} className="dbk-primary" onClick={register}>
            {saving?"등록 중":"OAuth JSON 등록"}
          </button>
        </div>
      </div></li>
    </ol>
    {error && <p role="alert">{error}</p>}
  </div>;
}

function ConfirmLink({details,activate,cancel}) {
  const [automatic,setAutomatic] = useState(true);
  const [authorized,setAuthorized] = useState(false), [keySaved,setKeySaved] = useState(false);
  return <div className="ya-detail dbk-confirm">
    <div className="ya-top"><b>{details.renewal?"기존 계정 재인증":"연결할 계정 확인"}</b><strong>{details.account}</strong>
      <span>비공개 전용 폴더 · {details.folderName}</span></div>
    <p>{details.renewal ? "기존 폴더와 복구 키를 그대로 사용합니다. Excel 사본이 필요하면 재인증 후 설정에서 다시 켜세요." : "내 드라이브에 전용 폴더를 만들었습니다. 아래에서 최종 승인한 뒤에만 학교 자료를 전송합니다."}</p>
    <b>암호화 백업용 복구 키</b>
    <p>복구 키를 백업 파일과 다른 안전한 곳에 보관하세요. 키를 잃어버리면 직접 받은 .kdt 파일을 열 수 없습니다.</p>
    <CopyField label="복구 키" value={details.recoveryKey} secret/>
    <div className="dbk-checks">
      <label><input type="checkbox" checked={keySaved} onChange={e=>setKeySaved(e.target.checked)}/>복구 키를 따로 보관했습니다</label>
      <label><input type="checkbox" checked={authorized} onChange={e=>setAuthorized(e.target.checked)}/>학교 기준 및 개인 계정 보관 승인 확인</label>
      <label><input type="checkbox" checked={automatic} onChange={e=>setAutomatic(e.target.checked)}/>매일 낮 12시·오후 6시 스냅샷 후 자동 백업</label>
    </div>
    <div className="ya-actions">
      <button type="button" data-kdn-bare className="dbk-primary" disabled={!keySaved || !authorized}
        onClick={()=>activate({automatic,authorized,keySaved})}>{automatic?"연결하고 자동 백업 켜기":"연결하고 수동 백업 켜기"}</button>
      <button type="button" data-kdn-bare onClick={cancel}>연결 취소</button>
    </div>
  </div>;
}

function closePopup(popup) {
  try { popup?.close(); } catch { /* Google 창은 사용자가 직접 닫을 수도 있다. */ }
}

export default function DriveLink({children,status,disabled,open,toggle,update,onBusy,notify,refresh,backup,inProgress}) {
  const [step,setStep] = useState({phase:"idle"});
  const flow = useRef(null), popup = useRef(null);
  const header = useRef(null);
  const web = status?.web;
  const legacy = web?.legacy || (!web && status?.configured);
  const readOnly = web?.linked && !web.mine;
  const otherApp = web?.ready && !web.linked && !web.env && !web.clientOwned;
  const linking = ["setup","starting","pending","confirm","activating"].includes(step.phase);
  const Chevron = open ? ChevronUp : ChevronDown;
  // 학년·학기 고정바는 작은 화면에서 본문으로 이동한다. 현재 높이를 기준으로 첫 단계를 보여 준다.
  useLayoutEffect(()=>{
    const panel = header.current?.closest(".dbk");
    if (!panel || !["setup","confirm"].includes(step.phase)) return;
    const bar = panel.closest(".kdr-page")?.querySelector(".admin-scope-sticky");
    let frame;
    function align() {
      const sticky = bar && ["fixed","sticky"].includes(getComputedStyle(bar).position);
      panel.style.setProperty("--dbk-sticky", (sticky ? bar.offsetHeight : 0)+"px");
      const top = parseFloat(getComputedStyle(panel).scrollMarginTop) || 0;
      const rect = panel.getBoundingClientRect();
      if (rect.top < top || rect.top + Math.min(300,rect.height) > window.innerHeight)
        panel.scrollIntoView({block:"start",behavior:"instant"});
    }
    function schedule() {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(align);
    }
    schedule();
    window.addEventListener("resize",schedule);
    return ()=>{
      cancelAnimationFrame(frame);
      window.removeEventListener("resize",schedule);
      panel.style.removeProperty("--dbk-sticky");
    };
  },[step.phase]);
  function reset() {
    flow.current?.cancel();
    flow.current = null;
    closePopup(popup.current);
    popup.current = null;
    onBusy(false);
    setStep({phase:"idle"});
  }
  useEffect(()=>()=>{ flow.current?.cancel(); flow.current=null; closePopup(popup.current); },[]);
  function registered(next) {
    reset();
    update(next);
    setStep({phase:"registered"});
  }
  function connect() {
    if (!status || legacy || readOnly || otherApp || linking || disabled || flow.current) return;
    onBusy(true);
    if (!web?.ready) { setStep({phase:"setup"}); return; }
    // 클릭 직후 빈 창을 먼저 연다. 팝업 차단 시에도 원래 탭에서 서버 확인을 계속한다.
    try {
      popup.current = window.open("about:blank","_blank","popup,width=520,height=720");
      if (popup.current) popup.current.opener = null;
    } catch { closePopup(popup.current); popup.current = null; }
    const call = (op,args) => op === "begin" ? driveCall(op,{revision:web?.revision}) : driveCall(op,args);
    const active = createDriveFlow({call,change:next=>{
      if (flow.current !== active) return;
      if (next.phase === "pending") {
        try { popup.current?.location.replace(next.url); } catch { closePopup(popup.current); popup.current = null; }
      }
      if (next.phase === "confirm") { closePopup(popup.current); popup.current=null; }
      if (next.phase === "complete" || next.phase === "error") {
        reset();
        if (next.phase === "complete") {
          update(next.status);
          notify?.(next.status.automatic ? "드라이브를 연결하고 자동 백업을 켰습니다." : "드라이브를 연결하고 수동 백업을 켰습니다.","success");
          return;
        }
      }
      setStep(next);
    }});
    flow.current=active;
    active.start();
  }
  return <>
    <div className="dbk-row" ref={header}>
      <div className="dbk-title">
        {children}
        {web?.linked && web.account && <span>{web.account}</span>}
        {legacy && <span>기존 서버 연결</span>}
      </div>
      {!linking && <div className="ya-actions dbk-nav">
        {!legacy && !web?.linked && !otherApp &&
          <button type="button" data-kdn-bare className="dbk-primary" disabled={disabled || !status} onClick={connect}>구글 드라이브 연결</button>}
        {!legacy && web?.linked && web.mine && open &&
          <button type="button" data-kdn-bare disabled={disabled || inProgress} onClick={connect}>구글 드라이브 재인증</button>}
        {!legacy && web?.ready && !web.linked && !web.env && web.clientOwned &&
          <button type="button" data-kdn-bare className="dbk-register" disabled={disabled} onClick={()=>{onBusy(true);setStep({phase:"setup"});}}>웹 앱 다시 등록</button>}
        {status?.enabled && !readOnly && <button type="button" data-kdn-bare className="dbk-primary" disabled={disabled || inProgress || !status.configured} onClick={backup}>지금 백업</button>}
        {(status?.configured || web?.linked) && <button type="button" data-kdn-bare disabled={disabled} aria-expanded={open} onClick={()=>{setStep({phase:"idle"});toggle();}}>
          {open?"접기":readOnly?"백업 열람":"설정·복원 열기"}<Chevron size={15}/>
        </button>}
        {!status && !disabled && <button type="button" data-kdn-bare onClick={refresh}><RefreshCw size={14}/>상태 다시 조회</button>}
      </div>}
    </div>
    {readOnly && <p>다른 관리자가 연결한 계정입니다. 백업을 열람할 수 있으며 연결과 설정은 해당 관리자가 변경합니다.</p>}
    {otherApp && <p>웹 앱을 등록한 관리자만 구글 계정을 연결할 수 있습니다.</p>}
    {step.phase === "setup" && <GoogleSetup redirectUri={web?.redirectUri || CALLBACK_URI} registered={registered} cancel={reset}/>}
    {step.phase === "registered" && <p role="status">웹 앱을 등록했습니다. ‘구글 드라이브 연결’을 눌러 Google 계정을 선택하세요.</p>}
    {["starting","pending"].includes(step.phase) && <div className="ya-detail">
      <b role="status">{step.phase === "starting" ? "Google 동의 화면을 준비하고 있습니다." : "Google에서 계정을 선택하고 동의한 뒤 이 탭으로 돌아오세요."}</b>
      {!web?.linked && <p>동의하면 내 드라이브에 비공개 전용 폴더를 만듭니다. 학교 자료는 이 탭에서 최종 승인한 뒤에만 전송합니다.</p>}
      <div className="ya-actions">
        {step.url && <a target="_blank" rel="noopener noreferrer" href={step.url}>새 탭에서 동의 화면 열기 <ExternalLink size={14}/></a>}
        <span>10분 동안 연결을 기다립니다.</span>
        <button type="button" data-kdn-bare onClick={reset}>연결 취소</button>
      </div>
    </div>}
    {step.phase === "confirm" && <ConfirmLink details={step} activate={options=>flow.current?.activate(options)} cancel={reset}/>}
    {step.phase === "activating" && <p role="status">연결한 계정과 백업 설정을 저장하고 있습니다.</p>}
    {step.phase === "error" && <p role="alert">{step.message}</p>}
  </>;
}
