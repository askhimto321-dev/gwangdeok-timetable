import React, { useEffect, useRef, useState } from "react";
import { ChevronDown, ChevronUp, FileCheck } from "lucide-react";
import { checkDriveFile } from "./driveRestoreCheckClient.js";
import { WORK_YEAR } from "./schoolYear.js";
import "./driveRestoreCheck.css";

function Result({report:r}) {
  const at = new Date(r.exportedAt).toLocaleString("ko-KR",{timeZone:"Asia/Seoul",hourCycle:"h23"});
  const source = {
    match:"예약 백업과 "+r.sourceCount+"개 일치",
    missing:"보관 중인 예약 백업이 없어 원본 대조를 생략했습니다.",
    different:"같은 시각의 예약 백업과 내용이 다릅니다.",
    unavailable:"예약 백업을 읽지 못해 원본 대조를 완료하지 못했습니다.",
  };
  return <div className="drc-result" role={r.passed?"status":"alert"}>
    <div className="ya-top">
      <b>{r.passed?"복원 검사 통과":"복원 검사 확인 필요"}</b>
      <span>{at} · 파일 자료 {r.total}개</span>
    </div>
    <p>{source[r.source]}</p>
    {r.issue && <p>{r.issue}</p>}
    <div className="ya-table">
      <table aria-label="임시 복원 검사 결과">
        <thead><tr><th>임시 복원</th><th>파일과 일치</th><th>형식 변환</th><th>불일치</th><th>누락</th></tr></thead>
        <tbody><tr><td>{r.restored}개</td><td>{r.identical}개</td><td>{r.normalized}개</td><td>{r.different}개</td><td>{r.missing}개</td></tr></tbody>
      </table>
    </div>
    <p>재복원 {r.repeated}개 · 안전 사본 대조 {r.safety}개 · 빈 자료 {r.empty}개 · 추가 연동 자료 {r.linked}개</p>
  </div>;
}

export default function DriveRestoreCheck({revision,disabled}) {
  const [open,setOpen] = useState(false), [file,setFile] = useState(null);
  const [report,setReport] = useState(null), [error,setError] = useState("");
  const [busy,setBusy] = useState(false);
  const request = useRef(null);
  useEffect(()=>()=>request.current?.abort(),[]);

  function reset(next) {
    setFile(next);
    setReport(null);
    setError("");
  }
  async function check() {
    if (request.current || !file || disabled) return;
    const controller = new AbortController();
    request.current = controller;
    setBusy(true); setError(""); setReport(null);
    try {
      const result = await checkDriveFile(file,revision,controller.signal);
      if (!controller.signal.aborted) setReport(result);
    } catch (e) {
      if (!controller.signal.aborted) setError(e.message);
    } finally {
      request.current=null;
      if (!controller.signal.aborted) setBusy(false);
    }
  }
  const Chevron = open ? ChevronUp : ChevronDown;
  return <div className="ya-detail drc">
    <div className="ya-actions">
      <button type="button" data-kdn-bare aria-expanded={open} disabled={disabled || busy}
        onClick={()=>{reset(null);setOpen(!open);}}>
        <FileCheck size={16} aria-hidden="true"/>백업 복원 검사<Chevron size={15} aria-hidden="true"/>
      </button>
      <span>운영 자료와 드라이브는 변경하지 않습니다.</span>
    </div>
    {open && <>
      <p>{WORK_YEAR}학년도 암호화 백업 파일(.kdt) 한 개를 선택하세요. 검사를 실행하면 파일을 KDTIME 서버로 보내 메모리에서만 임시 복원하고 같은 시각의 예약 백업과 대조합니다.</p>
      <div className="ya-actions">
        <input type="file" disabled={disabled || busy} aria-label="검사할 백업 파일"
          onChange={event=>reset(event.target.files?.[0] || null)}/>
        <button type="button" data-kdn-bare className="dbk-primary" disabled={disabled || busy || !file}
          onClick={check}>복원 검사 실행</button>
      </div>
      {busy && <p role="status">임시 복원과 원본 대조를 진행 중입니다.</p>}
      {error && <p role="alert">{error}</p>}
      {report && <Result report={report}/>}
    </>}
  </div>;
}
