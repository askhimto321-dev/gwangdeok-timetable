import React, { useState } from "react";
import { linkChoices, locateLink } from "./volunteerLink.js";
import { checkWithRoster } from "./volunteerRoster.js";

const describe = row => [
  row.no ? row.no+"번" : "번호 미인식", row.name || "이름 미인식",
  row.struck ? "제외" : row.hours ? row.hours+"시간" : "시간 미인식",
].join(" · ");

export default function VolunteerLink({form,student,roster,src,viewer,onLink,disabled,renderStored}) {
  const [working,setWorking]=useState("");
  const [result,setResult]=useState(null);
  const [choice,setChoice]=useState("");
  const [hours,setHours]=useState("");
  const [error,setError]=useState("");
  const pageOffset=src.page ? src.page-Number(form.page) : 0;
  const options=linkChoices(form,student,roster);
  const {canAdd,message}=options;
  const choices=options.choices.filter(x=>!src.page || (x.row.pageOffset||0)===pageOffset);
  const selected=choices.find(x=>String(x.i)===choice);
  const add=choice==="add";
  const offset=selected?.row.pageOffset || 0;
  const busy=disabled || !!working;
  const target=student.cls+"반 "+student.no+"번 "+student.name;
  const time=Number(hours);
  const valid=Number.isInteger(time) && time>=1 && time<=80;
  const read=async()=>{
    setWorking("read");
    setError(""); setChoice(""); setHours(""); setResult(null);
    try {
      const {scanVolunteerPage}=await import("./volunteerScan.js");
      const scan=await scanVolunteerPage(await viewer.source(src.pdfKey),src.page);
      const match=locateLink(form,student,roster,scan,pageOffset);
      if (!match.row) {
        const checked=checkWithRoster(scan.rows,roster);
        const proposed=locateLink(form,student,roster,{rows:checked},pageOffset);
        if (proposed.row?.inferred) {
          setResult({...proposed,message:"명렬로 추정한 줄입니다. 원본의 번호와 이름을 직접 대조하세요."});
          return;
        }
      }
      setResult(match);
      if (match.choice) { setChoice(match.choice); setHours(String(match.row.hours)); }
    } catch {
      setError("원본에서 줄을 읽지 못했습니다. 저장된 명단을 직접 대조하거나 PDF를 다시 열어 주세요.");
    } finally { setWorking(""); }
  };
  function select(value) {
    const saved=choices.find(x=>String(x.i)===value)?.row;
    setChoice(value); setError("");
    setHours(!saved?.struck && saved?.hours>0 ? String(saved.hours) : "");
    if (result?.choice && result.choice!==value) setResult(null);
  }
  async function submit() {
    if (busy || !valid || message || !(selected || add)) return;
    const detail=add ? "명단 끝에 학생 한 명을 추가합니다." :
      "저장된 줄 "+describe(selected.row)+"을 고칩니다.";
    const page=src.page ? " · "+src.page+"쪽" : "";
    if (!window.confirm(form.content+page+"\n"+detail+
      "\n\n"+target+" · "+time+"시간으로 연결할까요?\n원본의 이름, 시간, 취소선을 확인하세요. 나이스 자료는 바뀌지 않습니다.")) return;
    setWorking("save"); setError("");
    try {
      const problem=await onLink(form,choice,time,add?pageOffset:offset);
      if (problem) setError(problem);
    } finally { setWorking(""); }
  }
  if (message) return <p role="status">{message}</p>;
  return <section className="kv-link" aria-label="학생 줄 연결">
    <div className="kv-link-heading">
      <b>{target}</b>
      {src.pdfKey && src.page>0 && <button type="button" data-kdn-bare className="kvt-btn" disabled={busy} onClick={read}>
        {working==="read" ? "원본 읽는 중…" : "원본에서 다시 찾기"}</button>}
    </div>
    {result && <div className="kv-link-match" role="status">
      {result.row?.crop && <img src={result.row.crop} alt="다시 읽은 원본 명단 줄" />}
      <span>{result.message}</span>
    </div>}
    {!canAdd && !choices.length ? <p>다른 쪽에 등록된 학생입니다. 원본 쪽을 바꿔 확인하세요.</p> : <label>저장된 확인서 명단
      <select aria-label="연결할 명단 줄" value={choice} disabled={busy} onChange={e=>select(e.target.value)}>
        <option value="">원본과 맞는 줄 선택</option>
        {choices.map(({i,row})=><option key={i} value={String(i)}>{describe(row)}{form.pages>1?" · "+(Number(form.page)+(row.pageOffset||0))+"쪽":""}</option>)}
        {canAdd && <option value="add">명단에 없는 학생 직접 추가</option>}
      </select>
    </label>}
    {selected && !result?.row?.crop && form.hasImg && renderStored(selected.i)}
    {add && <span>원본에 있는 학생이 저장된 명단에서 빠졌을 때만 추가하세요.</span>}
    {selected?.row.struck && <span>제외된 줄입니다. 취소선이 없는 경우에만 다시 포함하세요.</span>}
    {(selected || add) && <div className="kv-link-controls">
      <label>원본 인정 시간<input aria-label="원본 인정 시간" type="number" min="1" max="80" step="1" inputMode="numeric"
        value={hours} disabled={busy} onChange={e=>setHours(e.target.value)}/>시간</label>
      <button type="button" data-kdn-bare className="kvt-btn is-main" disabled={busy || !valid} onClick={submit}>
        {working==="save" ? "저장 중…" : add ? "추가하고 연결" : "이 학생으로 연결"}</button>
    </div>}
    {error && <p role="alert">{error}</p>}
  </section>;
}
