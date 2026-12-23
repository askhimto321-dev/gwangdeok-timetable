import React, { useEffect, useMemo, useRef, useState } from "react";
import { Check, CircleAlert, Download, KeyRound, Loader2, Printer, RotateCcw, Save, Search, Upload, X } from "lucide-react";
import { printElement } from "./tableExport.js";
import "./studentAccounts.css";

// 목록, 인쇄와 확인창에는 비밀번호를 포함하지 않는다.
const num = n => Number.isInteger(+n) && +n > 0 ? +n : null;
const label = (n, unit) => n ? n + unit : "—";
const position = (cls, no) => cls || no ? label(cls, "반") + " " + label(no, "번") : "미입력";
const compare = (a, b) => (a ?? Infinity) - (b ?? Infinity);
function accountInfo(student, entry, current) {
  const id = String(student.id);
  const normal = /^[1-3]\d{4}$/.test(id);
  const grade = entry ? current : num(student.grade) || (normal ? +id[0] : null);
  const accountClass = num(student.class), accountNumber = num(student.number);
  const rosterClass = num(entry?.class), rosterNumber = num(entry?.number);
  const cls = rosterClass || accountClass || (normal ? num(id.slice(1,3)) : null);
  const no = rosterNumber || accountNumber || (normal ? num(id.slice(3)) : null);
  const elsewhere = grade && grade !== current;
  const status = elsewhere ? "다른 학년" : !entry ? "명단 없음"
    : !rosterClass || !rosterNumber || !accountClass || !accountNumber ? "배정 누락"
    : rosterClass !== accountClass || rosterNumber !== accountNumber ? "배정 다름"
    : entry.name && entry.name !== student.name ? "이름 다름" : "일치";
  return { id, name: student.name, grade, cls, no, status, elsewhere, review: !elsewhere && status !== "일치",
    account: position(accountClass, accountNumber), roster: entry ? position(rosterClass, rosterNumber) : "등록 전",
    rosterName: entry?.name, year: num(student.entryYear) };
}

function Confirmation({ review, onClose }) {
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current;
    el.showModal();
    return () => el.close();
  }, []);
  const upload = "added" in review;
  return <dialog className="stu-confirm" ref={ref} aria-labelledby="stu-confirm-title" onCancel={e=>{e.preventDefault();onClose(false);}}>
    <h3 id="stu-confirm-title">{upload ? "학생 계정 등록 확인" : "비밀번호 초기화"}</h3>
    {upload ? <>
      <p>{review.fileName}</p>
      <dl>
        <div><dt>신규 발급</dt><dd>{review.added}명</dd></div>
        <div><dt>기존 계정 갱신</dt><dd>{review.updated}명</dd></div>
        <div><dt>비밀번호 자동 발급</dt><dd>{review.issued}명</dd></div>
      </dl>
      {review.issued>0 && <p>등록 후 자동 발급한 초기 비밀번호 목록이 내려받아집니다.</p>}
      {review.resets>0 && <p className="warn">기존 학생 {review.resets}명의 비밀번호가 파일에 입력한 값으로 변경됩니다.</p>}
      {review.skipped>0 && <p className="warn">학번 또는 이름이 없는 {review.skipped}개 행은 제외됩니다.</p>}
    </> : <>
      <p><b>{review.name}</b>　{review.id} · {position(review.cls,review.no)}</p>
      <p>기존 비밀번호로는 로그인할 수 없게 됩니다. 새 비밀번호는 학생에게 직접 전달해 주세요.</p>
    </>}
    <footer>
      <button type="button" onClick={()=>onClose(false)}>취소</button>
      <button type="button" className={upload ? "primary" : "danger"} onClick={()=>onClose(true)}>{upload ? "계정 등록" : "초기화 실행"}</button>
    </footer>
  </dialog>;
}

export default function StudentAccountDesk({ students, scopeKey, roster, guard, busy, onSave, onReset, onTemplate, onUpload, showToast }) {
  const [scope, semester] = (scopeKey || "").split("-");
  const term = scope+"학년 "+(semester==="sem2" ? "2" : "1")+"학기";
  const rows = useMemo(()=>students.map(student=>accountInfo(student,roster?.[student.id],+scope))
    .sort((a,b)=>compare(a.grade,b.grade)||compare(a.cls,b.cls)||compare(a.no,b.no)||a.id.localeCompare(b.id)),[students,roster,scope]);
  const [grade,setGrade] = useState(()=>rows.some(s=>s.grade===+scope) ? scope : "");
  const [room,setRoom] = useState("");
  const [query,setQuery] = useState("");
  const [reviewOnly,setReviewOnly] = useState(false);
  const [picked,setPicked] = useState(null);
  const [edits,setEdits] = useState({});
  const [saving,setSaving] = useState(false);
  const [review,setReview] = useState(null);
  const input = useRef(null), list = useRef(null), paper = useRef(null), decide = useRef(null);
  const grades = [...new Set(rows.map(s=>s.grade).filter(Boolean))].sort(compare);
  const group = rows.filter(s=>!grade || s.grade===+grade);
  const rooms = [...new Set(group.map(s=>s.cls).filter(Boolean))].sort(compare);
  const filter = query.trim().replace(/\s+/g,"").toLowerCase();
  const found = group.filter(s=>(!room||s.cls===+room)&&(!filter||s.id.toLowerCase().includes(filter)||String(s.name).replace(/\s+/g,"").toLowerCase().includes(filter)));
  const issues = found.filter(s=>s.review);
  const matches = reviewOnly ? issues : found;
  const selected = matches.find(s=>s.id===picked) || matches[0];
  const sid = selected?.id;
  const initial = { cls: String(selected?.cls || ""), no: String(selected?.no || "") };
  const draft = edits[sid] ?? initial;
  const pending = rows.filter(s=>edits[s.id] && (edits[s.id].cls!==String(s.cls||"") || edits[s.id].no!==String(s.no||"")));
  const locked = saving || busy;
  const canSync = selected?.review && selected.status !== "이름 다름";
  const dirty = draft.cls !== initial.cls || draft.no !== initial.no;
  const edit = (field,value) => setEdits(prev=>({...prev,[sid]:{ ...draft,[field]:value.replace(/\D/g,"") }}));
  const undo = () => setEdits(prev=>{ const next={...prev};delete next[sid];return next; });
  const clear = ()=>{setGrade("");setRoom("");setQuery("");setReviewOnly(false);};
  useEffect(()=>{
    const dirty = pending.length > 0;
    if (guard) guard.current = { dirty, busy:locked };
    const warn = event => { event.preventDefault();event.returnValue=""; };
    if (dirty || locked) window.addEventListener("beforeunload",warn);
    return ()=>{
      if (guard) guard.current = null;
      window.removeEventListener("beforeunload",warn);
    };
  },[guard,pending.length,locked]);
  useEffect(()=>{ if (list.current) list.current.scrollTop=0; },[grade,room,query,reviewOnly]);
  // 반·번호를 저장하면 행의 순서가 달라져도 선택한 학생이 보이도록 명단만 스크롤한다.
  useEffect(()=>{
    const wrap = list.current;
    const row = wrap?.querySelector('tr[data-active="true"]');
    if (!row) return;
    const top = row.getBoundingClientRect().top - wrap.getBoundingClientRect().top;
    if (top<36 || top+row.offsetHeight>wrap.clientHeight) wrap.scrollTop+=top-38;
  },[sid,selected?.cls,selected?.no,grade,room,query,reviewOnly]);
  useEffect(()=>()=>decide.current?.(false),[]);
  const ask = details => new Promise(resolve=>{ decide.current=resolve; setReview(details); });
  const close = answer => { decide.current?.(answer); decide.current=null; setReview(null); };
  const run = async fn => {
    if (locked) return;
    setSaving(true);
    try { await fn(); }
    catch { showToast("저장하지 못했습니다. 잠시 뒤 다시 시도해 주세요.","error"); }
    finally { setSaving(false); }
  };
  const save = event => {
    event.preventDefault();
    const account = students.find(s=>String(s.id)===sid);
    if (!account || selected.elsewhere) return;
    run(async()=>{
      if (await onSave(account,draft.cls,draft.no)) { undo();setPicked(sid); }
    });
  };
  const reset = async () => {
    const account = students.find(s=>String(s.id)===sid);
    if (account && await ask(selected)) run(()=>onReset(account.id));
  };
  const choose = (e,index) => {
    const n = {ArrowUp:index-1,ArrowDown:index+1,Home:0,End:matches.length-1}[e.key];
    if (n===undefined) return;
    e.preventDefault();
    if (matches[n]) {
      setPicked(matches[n].id);
      list.current.querySelectorAll("tbody button")[n]?.focus();
    }
  };
  const print = () => {
    const copy = paper.current.cloneNode(true);
    copy.querySelectorAll(".stu-mobile-only").forEach(node=>node.remove());
    copy.querySelectorAll("button").forEach(btn=>btn.replaceWith(btn.textContent));
    printElement(copy,{ title:"학생 계정 명단", landscape:false });
  };
  return <section className="stu-desk" aria-label="학생 계정 관리">
    <header>
      <h3>학생 명단 <span aria-live="polite">{matches.length} <small>/ {students.length}명</small></span>
        {pending.length>0 && <button type="button" className="stu-pending" onClick={()=>{clear();setPicked(pending[0].id);}}>
          저장 전 {pending.length}명
        </button>}
      </h3>
      <div>
        <button type="button" onClick={print} disabled={!matches.length} aria-label="명단 인쇄"><Printer size={15}/><span>인쇄<span className="stu-wide">·PDF</span></span></button>
        <button type="button" disabled={locked} onClick={onTemplate} aria-label="양식 다운로드"><Download size={15}/><span>양식<span className="stu-wide"> 다운로드</span></span></button>
        <input ref={input} type="file" hidden accept=".xlsx,.xls" onChange={e=>{
          const file=e.target.files[0]; e.target.value="";
          if (file) onUpload(file,ask);
        }}/>
        <button type="button" className="primary" disabled={locked} onClick={()=>input.current.click()}>
          {busy ? <Loader2 className="spin" size={15}/> : <Upload size={15}/>}엑셀 업로드
        </button>
      </div>
    </header>
    {!students.length ? <div className="stu-empty"><b>등록된 학생 계정이 없습니다.</b>
      <span>양식에 학번과 이름을 채워 업로드하세요. 초기비밀번호 열을 비워 두면 자동으로 발급됩니다.</span></div> :
    <div className="stu-work">
      <div className="stu-directory">
        <div className="stu-tools">
          <label><Search size={16}/><input aria-label="이름·학번 검색" value={query} placeholder="이름·학번 검색" onChange={e=>setQuery(e.target.value)}/>
            {query && <button type="button" aria-label="검색 지우기" onClick={()=>setQuery("")}><X size={15}/></button>}
          </label>
          <select aria-label="학생 학년" value={grade} onChange={e=>{setGrade(e.target.value);setRoom("");setReviewOnly(false);}}>
            <option value="">전체 학년</option>{grades.map(g=><option key={g} value={g}>{g}학년</option>)}
          </select>
          <select aria-label="학생 반" value={room} onChange={e=>setRoom(e.target.value)}>
            <option value="">전체 반</option>{rooms.map(c=><option key={c} value={c}>{c}반</option>)}
          </select>
          <button type="button" className="stu-review" aria-pressed={reviewOnly} onClick={()=>setReviewOnly(!reviewOnly)}>
            <CircleAlert size={15}/><span>확인<span className="stu-wide"> 필요</span></span> <strong>{issues.length}</strong>
          </button>
        </div>
        <div className="stu-list" ref={list}>
          {matches.length ? <div ref={paper} className="stu-paper">
            <h2>학생 계정 명단 · {matches.length}명</h2>
            <table aria-label="학생 계정 명단">
              <thead><tr><th>학번</th><th>이름</th><th>학년</th><th>반</th><th>번호</th><th className="stu-mobile-only" aria-label="학년·반·번호">학급·번호</th><th>명단 대조</th></tr></thead>
              <tbody>{matches.map((s,i)=><tr key={s.id} data-active={s.id===sid} onClick={()=>setPicked(s.id)}>
                <td>{s.id}</td>
                <td><button type="button" aria-label={s.name+" "+s.id+" 선택"} aria-pressed={s.id===sid} tabIndex={s.id===sid?0:-1} onKeyDown={e=>choose(e,i)}>{s.name}</button></td>
                <td>{s.grade || "—"}</td><td>{s.cls || "—"}</td><td>{s.no || "—"}</td>
                <td className="stu-mobile-only">{s.grade||"—"}-{s.cls||"—"}-{s.no||"—"}</td>
                <td><span className={s.review ? "warn" : s.elsewhere ? "" : "match"}>{!s.review && !s.elsewhere && <Check size={14}/>}{s.status}</span></td>
              </tr>)}</tbody>
            </table>
          </div> : <div className="stu-empty"><b>조건에 맞는 학생이 없습니다.</b>
            <button type="button" onClick={clear}><RotateCcw size={14}/>필터 초기화</button></div>}
        </div>
      </div>
      {selected && <aside aria-label="선택 학생 정보">
        <header><h4>{selected.name}</h4><span>{sid}</span></header>
        <dl>
          <div><dt>입학연도</dt><dd>{label(selected.year,"년")}</dd></div>
          <div><dt>계정 배정</dt><dd>{selected.account}</dd></div>
          {!selected.elsewhere && <div><dt>{term} 명단</dt><dd>{selected.roster}</dd></div>}
        </dl>
        {selected.elsewhere ? <p>화면 상단에서 {selected.grade}학년을 선택하면 반과 번호를 수정할 수 있습니다.</p> :
        <form onSubmit={save}>
          <b>반·번호 수정</b>
          <div className="stu-fields">
            <label>반<input inputMode="numeric" required disabled={locked} aria-label="반" value={draft.cls} onChange={e=>edit("cls",e.target.value)}/></label>
            <label>번호<input inputMode="numeric" required disabled={locked} aria-label="번호" value={draft.no} onChange={e=>edit("no",e.target.value)}/></label>
          </div>
          <p>{selected.rosterName && selected.rosterName!==selected.name && <span className="warn">명단에 등록된 이름은 {selected.rosterName}입니다. </span>}
            {selected.status==="명단 없음" ? term+" 명단에 학생을 추가하고 계정에 반영합니다." : term+" 명단과 학생 계정에 함께 반영합니다."}
          </p>
          <div className="stu-save">
            <button type="button" disabled={!dirty||locked} onClick={undo}>되돌리기</button>
            <button type="submit" className="primary" disabled={locked||(!dirty&&!canSync)}>
              {saving ? <Loader2 size={15} className="spin"/>:<Save size={15}/>}반·번호 저장
            </button>
          </div>
        </form>}
        <footer><button type="button" className="stu-reset" disabled={locked} onClick={reset}><KeyRound size={15}/>비밀번호 초기화</button></footer>
      </aside>}
    </div>}
    {review && <Confirmation review={review} onClose={close}/>}
  </section>;
}
