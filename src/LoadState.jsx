import React, { useEffect, useState } from "react";
import { AlertCircle, RefreshCw } from "lucide-react";
import "./loadState.css";

// 자료 수를 알 수 없는 조회는 임의의 진행률 대신 움직이는 선으로 표시한다.
function Folder() {
  return <svg className="kd-fetch-art" aria-hidden="true" viewBox="0 0 104 84" fill="none">
    <ellipse cx="52" cy="77" rx="41" ry="3" fill="currentColor" opacity=".12"/>
    <path d="M11 66V22q0-6 6-6h21l8 8h39q6 0 6 6v36q0 6-6 6H17q-6 0-6-6" fill="#065447"/>
    <g className="kd-fetch-papers">
      <rect x="19" y="14" width="56" height="46" rx="4" transform="rotate(-8 19 14)" fill="#a4daca"/>
      <g transform="rotate(6 60 29)">
        <rect x="30" y="8" width="54" height="52" rx="4" fill="#fbfffe" stroke="#81c2ae"/>
        <path d="M39 18h15m-15 7h35m-35 6h27" stroke="#77afa2" strokeWidth="2.6" strokeLinecap="round"/>
      </g>
    </g>
    <path d="M11 39q0-4 5-4h29l7 5h38q5 0 4 6l-4 21q-1 6-7 6H19q-6 0-6-6Z" fill="#0b816e"/>
    <path d="M13 40q0-3 4-3h27l7 5h39" stroke="#5ebca4" strokeWidth="2"/>
    <path d="M69 53h11m-11 5h7" stroke="#d9f4ec" strokeWidth="2.8" strokeLinecap="round"/>
  </svg>;
}

export default function LoadState({title, compact=false, error, onRetry, action="다시 불러오기"}) {
  const [slow,setSlow] = useState(false);
  useEffect(() => {
    setSlow(false);
    if (error) return;
    const id = setTimeout(() => setSlow(true), 8000);
    return () => clearTimeout(id);
  }, [title,error]);
  const failed = Boolean(error);
  return <div className={"kd-fetch"+(compact?" kd-fetch-compact":"")+(failed?" kd-fetch-failed":"")}>
    {failed ? <AlertCircle aria-hidden="true" size={compact?20:32}/> : <Folder/>}
    <div className="kd-fetch-body">
      <div role={failed?"alert":"status"} aria-atomic="true">
        <strong>{title} {failed?"조회 실패":"불러오는 중"}</strong>
        {failed ? <div className="kd-fetch-note">{error}</div> :
          slow && <div className="kd-fetch-note">연결이 평소보다 오래 걸리고 있습니다.</div>}
      </div>
      {!failed && <div className="kd-fetch-track" aria-hidden="true"><i/></div>}
    </div>
    {failed && onRetry && <button type="button" data-kdn-bare className="kd-fetch-retry" onClick={onRetry}>
      <RefreshCw size={16} aria-hidden="true"/>{action}
    </button>}
  </div>;
}
