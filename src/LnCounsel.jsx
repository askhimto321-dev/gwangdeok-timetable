import React, { useMemo, useRef, useState } from "react";
import { Bold, Italic, List, ListOrdered, ArrowUpRight, Plus, NotebookPen, Bookmark, Printer, Save, Loader2, ChevronLeft, ChevronRight, ChevronDown, Search, X } from "lucide-react";
import "./lnCounsel.css";
import { NaviBandBadge, NaviTypeBadge } from "./NaviBadges.jsx";
import { AdmissionStatusIcon } from "./AdmissionStatusIcon.jsx";
import { gradeGapLabel, validGrade } from "./admissionMetrics.js";
import { printElement } from "./tableExport.js";
import { minimumDisplay, minimumYearLabel } from "./naviMinimum.js";
import { favoriteAdmissionSelection, cutsForFavorite } from "./favoriteAdmission.js";
import { supportBandFor } from "./naviVisuals.jsx";
import { counselingFactsForFavorite, buildCounselingFactIndex, useStudentNaviGrade } from "./SusiNaviBeta.jsx";

// Only interpret the two inline styles offered by the editor. All saved text remains React text.
export function NoteBody({ note }) {
  if (note.format !== "inline-v1") return note.text;
  return note.text.split(/(\*\*[^*\n]+\*\*|\*[^*\n]+\*)/g).map((part,i) =>
    i%2 === 0 ? part : part.startsWith("**") ? <strong key={i}>{part.slice(2,-2)}</strong> : <i key={i}>{part.slice(1,-1)}</i>);
}

function Roster({ roster, sid, onSelect, records, disabled }) {
  const [query,setQuery] = useState("");
  const [page,setPage] = useState(null);
  const rows = Object.entries(roster || {}).filter(([id,info]) => id.includes(query.trim()) || info?.name?.includes(query.trim()));
  const current = Math.max(0,Math.min(Math.ceil(rows.length/8)-1,page ?? Math.floor(rows.findIndex(([id])=>id===sid)/8)));
  return <aside className="v7-roster">
    <label><Search size={16}/><input type="search" value={query} placeholder="이름 또는 학번" aria-label="상담 학생 검색" onChange={e=>{setQuery(e.target.value);setPage(0)}}/></label>
    <div className="v7-between"><b>상담 중 · {sid} {roster?.[sid]?.name}</b><small>검색 결과 {rows.length}명</small></div>
    <div className="v7-roster-list">{rows.slice(current*8,current*8+8).map(([id,info])=>{
      const recent=(records?.[id]||[]).map(n=>n.date).filter(Boolean).sort().pop();
      return <button type="button" data-kdn-bare key={id} onClick={()=>onSelect(id)} aria-pressed={sid===id} disabled={disabled}>
        <small>{id}</small><b>{info?.name||"이름 없음"}</b><small>{recent?.slice(5).replace("-",".")}</small></button>;
    })}</div>
    <div className="v7-between"><small>{rows.length?current*8+1:0}–{Math.min(rows.length,current*8+8)} / {rows.length}명</small>
      <div><button type="button" data-kdn-bare aria-label="앞 학생 목록" disabled={current===0} onClick={()=>setPage(current-1)}><ChevronLeft size={16}/></button>
      <button type="button" data-kdn-bare aria-label="뒤 학생 목록" disabled={(current+1)*8>=rows.length} onClick={()=>setPage(current+1)}><ChevronRight size={16}/></button></div></div>
  </aside>;
}

export function CounselDesk({ compact = false, sid, identity, roster, onSelect, records, notes, surveyCard, count, onCards,
  date, setDate, text, setText, onSave, saving, failed, saved, attachments, onHistory, pending, meta, setMeta }) {
  const ref=useRef(null);
  function format(action) {
    const area=ref.current;
    const start=area.selectionStart, end=area.selectionEnd;
    const selected=text.slice(start,end);
    const markers=action<2 ? (action===0?"**":"*") : "";
    const changed=markers ? markers+selected+markers : selected.split("\n").map((s,i)=>(action===2?"• ":(i+1)+". ")+s).join("\n");
    setText(text.slice(0,start)+changed+text.slice(end));
    requestAnimationFrame(()=>{if(!area.isConnected) return;area.focus();area.setSelectionRange(start+changed.length-markers.length,start+changed.length-markers.length)});
  }
  function choose(id) {
    if (sid!==id && (!pending || window.confirm("학생을 바꿀까요? 작성 중인 내용은 이 화면에서만 임시로 유지됩니다."))) onSelect(id);
  }
  const [showRoster,setShowRoster]=useState(false);
  const [focus,setFocus]=useState(false);
  const [more,setMore]=useState(false);
  const folded=focus && !more;
  return <section data-writing={focus} data-folded={folded} className={`v7-notes${compact ? " ln-side-notes no-print" : " ac-notes"}`} data-tour="cs-notes">
    <fieldset disabled={saving} className="v7-compose no-print" aria-label="상담 기록 작성">
      <div className="v7-between"><div><h4>{compact ? identity.name : "새 상담 기록"}</h4>
        {!compact && <div className="v7-seg" role="group" aria-label="상담 기록 화면">
          <button type="button" data-kdn-bare aria-pressed={!focus} onClick={()=>setFocus(false)}>A 이력과 기록</button>
          <button type="button" data-kdn-bare aria-pressed={focus} onClick={()=>{setFocus(true);setMore(false)}}>B 작성 중심</button>
        </div>}
        {focus && <button type="button" data-kdn-bare aria-expanded={more} onClick={()=>setMore(!more)}>{date} · {meta.kind} · {meta.topic} {more?"접기":"변경"}</button>}
        {focus && <button type="button" data-kdn-bare onClick={()=>onHistory()}>이전 기록 {notes.length}건</button>}
        {!compact && roster && <button type="button" data-kdn-bare aria-expanded={showRoster} onClick={()=>setShowRoster(!showRoster)}><Search size={14}/> 학생 목록</button>}
      </div>{!folded && <input type="date" aria-label="상담일" value={date} onChange={e=>setDate(e.target.value)}/>}</div>
      {!compact && roster && showRoster && <Roster sid={sid} roster={roster} records={records} onSelect={choose} disabled={saving}/>}
      {!folded && <div className="v7-between"><div className="v7-seg">{["학생 상담","학부모 상담","기타"].map(kind=><button type="button" data-kdn-bare key={kind} aria-label={kind} aria-pressed={meta.kind===kind} onClick={()=>setMeta({...meta,kind})}>{kind}</button>)}</div>
      <select value={meta.topic} onChange={e=>setMeta({...meta,topic:e.target.value})} aria-label="상담 주제">{["수시 지원","진로 탐색","교과 선택","모의고사","학습 상담","기타"].map(t=><option key={t}>{t}</option>)}</select></div>}
      <div className="v7-editor"><div className="v7-between"><div>{[Bold,Italic,List,ListOrdered].map((Icon,i)=><button type="button" key={i} data-kdn-bare title={["굵게","기울임","글머리표","번호 매기기"][i]} onClick={()=>format(i)}><Icon size={16}/></button>)}</div><small>상담 기록</small></div>
      <textarea ref={ref} value={text} onChange={e=>setText(e.target.value)} placeholder="상담 내용과 다음에 확인할 사항" aria-label="상담 내용"/>
      {attachments}</div>
      <div className="v7-between"><label htmlFor="v7-next">다음 상담</label><input type="date" id="v7-next" aria-label="다음 상담" min={date} value={meta.nextDate} onChange={e=>setMeta({...meta,nextDate:e.target.value})}/></div>
      <div className="v7-between"><small role="status">{saving ? "상담 내용을 저장하고 있습니다." : meta.nextDate && meta.nextDate<date ? "다음 상담일을 확인하세요." : failed ? "저장 실패" : pending ? "저장 전" : saved ? "상담 기록 저장 완료" : "저장된 기록 "+notes.length+"건"}</small>
      <div><button type="button" data-kdn-bare className="v7-save" disabled={saving || !pending || !!(meta.nextDate && meta.nextDate<date)} onClick={onSave}>{saving ? <Loader2 aria-hidden="true" className="v7-saving" size={15}/> : <Save size={15}/>}{saving?"저장 중":failed?"다시 저장":"기록 저장"}</button></div></div>
    </fieldset>
    {!compact && !focus && <div className="v7-history">
      {surveyCard || <aside className="no-print"><h4>사전 설문</h4><small>아직 제출한 설문이 없습니다.</small></aside>}
      <aside className="no-print"><h4>이전 기록 <small>{notes.length}건</small></h4>{notes.slice(0,3).map((note,index)=><button type="button" data-kdn-bare key={note.id+":"+index} onClick={()=>onHistory(index)}><div className="v7-between"><b>{note.topic || note.kind || "상담 기록"}</b><small>{note.date?.slice(5).replace("-",".")}</small></div><span>{note.text ? <NoteBody note={note}/> : "첨부 파일"}</span></button>)}
      {notes.length===0?<p>아직 저장한 기록이 없습니다.</p>:<button type="button" data-kdn-bare onClick={()=>onHistory()}>전체 기록 보기 ›</button>}</aside>
      <aside className="no-print"><div className="v7-between"><span>수시지원 카드 <b>{count ?? "–"} / 6</b></span><button data-kdn-bare type="button" onClick={onCards}>카드 보기 ›</button></div></aside>
    </div>}
  </section>;
}

function displayGrade(value) {
  return validGrade(value)?.toFixed(2) ?? "—";
}

function ChoiceTrack({type, track}) {
  const name = track && track !== type ? track : "";
  return <span className="ln-route">
    {type && <small><NaviTypeBadge kind={type}/></small>}
    {(name || !type) && <span>{name || "전형 미지정"}</span>}
  </span>;
}

function PlanPool({ pool, full, locked, busy, onPick, onAdd }) {
  const [query, setQuery] = useState("");
  const matches = pool.map((item,i)=>({item,i,...favoriteAdmissionSelection(item)}))
    .filter(({item,type,track})=>[item.university,item.department,type,track].join("").replace(/\s/g,"").includes(query.replace(/\s/g,"")));
  return <aside className="ln-pool" aria-label="관심 대학에서 담기">
    <div className="ln-pool-head"><Bookmark size={17}/><b>관심 대학에서 담기</b><span>{pool.length}</span></div>
    {(pool.length>5 || query) && <label><Search size={16}/><input type="search" value={query} onChange={e=>setQuery(e.target.value)} aria-label="지원 후보 검색" placeholder="대학·학과·전형 찾기"/></label>}
    {full && <small>6곳을 모두 담았습니다. 다른 곳을 담으려면 한 곳을 빼 주세요.</small>}
    <div className="ln-candidates">
      {matches.map(({item,i,type,track})=>{
        const detail=[item.department,type,track].filter(Boolean).join(" · ");
        return <button type="button" data-kdn-bare key={i} disabled={locked || full} aria-label={item.university+" "+detail+" 담기"} onClick={()=>onPick(i,item)}>
          <span className="ln-candidate-info">
            <span><b>{item.university}</b> {item.department}</span>
            <ChoiceTrack type={type} track={track}/>
          </span>
          <span className="ln-pick">{busy==="add-"+i ? <Loader2 className="v7-saving" size={16}/> : <Plus size={15}/>}담기</span>
        </button>;
      })}
      {!matches.length && <p>{query ? "일치하는 후보가 없습니다." : "담을 수 있는 관심 학과가 없습니다. 수시 NAVI에서 모집단위를 찾아보세요."}</p>}
    </div>
    {onAdd && <button type="button" data-kdn-bare onClick={onAdd} className="ln-to-navi">수시 NAVI에서 지원 구성 <ArrowUpRight size={16}/></button>}
  </aside>;
}

export function CounselCards({ items, student, identity, sid, data, state, cutRows, onRemove, busy, onOpen, onNotes, onAdd, error, pool, onPick }) {
  const printRef=useRef(null);
  const [openReason,setOpenReason]=useState(null);
  const reasonId=React.useId();
  const grade=useStudentNaviGrade(data, student);
  const indexes=useMemo(()=>buildCounselingFactIndex(data,null),[data]);
  const cards=useMemo(()=>{
    return items.map(item=>{
      const {type,track}=favoriteAdmissionSelection(item);
      const cuts=cutsForFavorite(item,cutRows(data,item.university,item.region,item.department,type));
      const cut=cuts.length===1 ? cuts[0][grade.cutoffBasis==="50"?"cut50":"cut70"] : null;
      const band=supportBandFor(grade.value,cut);
      const facts=counselingFactsForFavorite({favorite:item,student:student || {},data:data || {},indexes});
      const ev=facts.minimums.length===1 ? facts.minimums[0].evaluation : null;
      const minimum=minimumDisplay(ev);
      const reason = facts.needsDepartment ? "모집단위를 선택하면 전형별 최저 기준을 확인할 수 있습니다."
        : facts.minimums.length>1 ? "여러 전형의 기준이 있습니다. NAVI에서 세부 전형을 확인하세요."
        : minimum.reason;
      return {item,type,track:track===type?"":track,cut,band,ev,minimum,reason};
    });
  },[data,indexes,student,items,grade.value,grade.cutoffBasis,cutRows]);
  const locked=!!busy || state!=="ready";
  const count=cards.length;
  const basis=grade.cutoffBasis+"% 컷";
  return <section className="v7-cards ln-plan no-print" data-compact={count>=5}>
    <div className="ln-plan-sheet" ref={printRef}>
      <div className="ln-plan-title">
        <div>
          <div className="ln-plan-who">{student?.admissionYear && <span>{student.admissionYear}학년도</span>}{identity.name} · {sid}</div>
          <h4>수시지원 카드 <span aria-live="polite">{count} / 6</span>
            <span className="ln-capacity no-print" aria-hidden="true">{Array.from({length:6},(_,i)=><i key={i} data-filled={i<count}/>)}</span>
          </h4>
        </div>
        <div className="ln-plan-actions no-print">
          <button data-kdn-bare type="button" onClick={onNotes}><NotebookPen size={16}/>상담 기록</button>
          <button data-kdn-bare type="button" disabled={!count||locked} onClick={()=>printElement(printRef.current,{title:"수시지원 카드",landscape:true})}><Printer size={16}/>인쇄·PDF</button>
        </div>
      </div>
      <div className="ln-plan-meta">
        <span>{grade.method === "native" ? "9등급제 원등급" : grade.method === "statistical" ? `통계 Beta · ${grade.group}` : "기존 환산"} <b>{displayGrade(grade.value)}</b></span>
        <span>2026 공개 {basis}</span>
        <span>{student?.latestMockLabel ? student.latestMockLabel+" 모의고사 기준" : "모의고사 미등록"}</span>
      </div>
      {state!=="ready" && <p role="status">{state==="loading"?"지원 자료를 불러오는 중입니다.":"지원 자료를 불러오지 못했습니다. 화면을 다시 열어 주세요."}</p>}
      {error && <p role="alert">{error}</p>}
      {count>0 ? <table className="ln-choices" aria-label="수시 지원 전형 비교">
        <colgroup><col/><col/><col/><col/><col/><col/><col className="no-print"/></colgroup>
        <thead><tr><th scope="col">순번</th><th scope="col">대학 · 모집단위</th><th scope="col">전형</th>
          <th scope="col">{basis}</th><th scope="col">지원 구간</th><th scope="col">수능 최저</th><th scope="col" className="no-print">빼기</th></tr></thead>
        <tbody>{cards.map(({item,type,track,cut,band,ev,minimum,reason},i)=>{
          const label=[item.university,item.department,type,track].filter(Boolean).join(" ");
          const year=minimumYearLabel(ev,student);
          const sameYear=ev?.year && year===student?.admissionYear+"학년도 기준";
          const key=JSON.stringify([sid,item.region,label,i]);
          const expanded=openReason===key;
          const sourceUrl=ev?.linkCode==="hannam-2028" && /^https:\/\/ibsi\.hannam\.ac\.kr\//.test(ev.sourceUrl) ? ev.sourceUrl : null;
          const statusLabel=ev?.label || minimum.label;
          const explain=!!sourceUrl || (["manual","unlinked","not-listed","source-pending","unavailable"].includes(minimum.status) && !!reason);
          const verdict=<span title={reason} data-state={minimum.status}>
            <AdmissionStatusIcon status={minimum.status}/><span>{statusLabel}</span>
            {explain && <ChevronDown className="no-print" size={14} aria-hidden="true"/>}
          </span>;
          return <React.Fragment key={key}><tr>
            <td>{String(i+1).padStart(2,"0")}</td>
            <th scope="row"><button type="button" data-kdn-bare className="ln-choice-link" title="수시 NAVI에서 상세 보기" onClick={()=>onOpen(item.university,item.department)} aria-label={label+" NAVI에서 상세 보기"}>
              <b>{item.university} <span className="no-print cs-navi">NAVI <ArrowUpRight size={13}/></span></b>
              <span>{item.department||"학과 미선택"}</span>
            </button></th>
            <td><ChoiceTrack type={type} track={track}/></td>
            <td data-label={basis}>{displayGrade(cut)}</td>
            <td><span className="ln-band-gap"><b>{band ? <NaviBandBadge label={band.label}/> : validGrade(cut) ? "환산 필요" : "컷 미연결"}</b>
              {band && <small data-gap={Math.sign(Math.round(band.diff*100))}>{gradeGapLabel(band.diff)}</small>}</span></td>
            <td>{explain ? <button type="button" data-kdn-bare className="ln-reason" aria-expanded={expanded}
              aria-controls={expanded ? reasonId : undefined} aria-label={label+" "+statusLabel+" 사유"}
              onClick={()=>setOpenReason(expanded ? null : key)}>{verdict}</button> : verdict}
              {ev?.year && !sameYear && <small>{year}</small>}</td>
            <td className="no-print"><button data-kdn-bare type="button" aria-label={label+" 빼기"} disabled={locked}
              onClick={()=>{if(window.confirm(label+" 지원안을 뺄까요?"))onRemove(i,item);}}>
              {busy==="rm-"+i ? <Loader2 className="v7-saving" size={15}/> : <X size={16}/>}</button></td>
          </tr>
          {explain && expanded && <tr className="ln-reason-row no-print">
            <td colSpan={7} id={reasonId}><strong>수능 최저 안내</strong> {reason}
              {sourceUrl && <> <a href={sourceUrl} target="_blank" rel="noopener noreferrer">{ev.source || "입학처 원문"} <ArrowUpRight size={14}/></a></>}
            </td>
          </tr>}
          </React.Fragment>;
        })}</tbody>
      </table> : state==="ready" && <div className="ln-plan-empty">
        <b>첫 지원 대학을 선택해 주세요.</b><span>관심 대학에서 담거나 수시 NAVI에서 모집단위를 찾아 추가할 수 있습니다.</span>
        {onAdd && <button type="button" data-kdn-bare onClick={onAdd}>수시 NAVI 열기 <ArrowUpRight size={15}/></button>}
      </div>}
      {count>0 && <p>지원 구간은 공개 컷과 환산 등급을 비교한 참고값입니다. 최저 기준은 해당 학년도 모집 요강에서 확인하세요.</p>}
    </div>
    <PlanPool pool={pool} full={count>=6} locked={locked} busy={busy} onPick={onPick} onAdd={onAdd}/>
  </section>;
}
