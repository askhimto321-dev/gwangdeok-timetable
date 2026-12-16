import React, { useMemo, useRef, useState } from "react";
import { Bold, Italic, List, ListOrdered, School, CirclePlus, Printer, Save, Loader2, ChevronLeft, ChevronRight, Search, X } from "lucide-react";
import { printElement } from "./tableExport.js";
import { minimumDisplay, minimumYearLabel } from "./naviMinimum.js";
import { favoriteAdmissionSelection, favoriteTrackKey } from "./favoriteAdmission.js";
import { supportBandFor } from "./naviVisuals.jsx";
import { counselingFactsForFavorite, buildCounselingFactIndex, studentNaviGrade } from "./SusiNaviBeta.jsx";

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
    <div className="v7-between"><b>학생 목록</b><small>{rows.length}명</small></div>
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

export function CounselDesk({ sid, identity, roster, onSelect, records, notes, survey, count, onCards, onPrint,
  date, setDate, text, setText, onSave, saving, attachments, onHistory, pending, meta, setMeta }) {
  const ref=useRef(null);
  function format(action) {
    const area=ref.current;
    const start=area.selectionStart, end=area.selectionEnd;
    const selected=text.slice(start,end);
    const markers=action<2 ? (action===0?"**":"*") : "";
    const changed=markers ? markers+selected+markers : selected.split("\n").map((s,i)=>(action===2?"• ":(i+1)+". ")+s).join("\n");
    setText(text.slice(0,start)+changed+text.slice(end));
    requestAnimationFrame(()=>{area.focus();area.setSelectionRange(start+changed.length-markers.length,start+changed.length-markers.length)});
  }
  function choose(id) {
    if (sid!==id && (!pending || window.confirm("작성 중인 상담 기록을 저장하지 않고 학생을 바꿀까요?"))) onSelect(id);
  }
  const interests=survey?.answers?.interests || survey?.answers?.topChoice;
  return <section className="v7-notes no-print">
    {roster && <Roster sid={sid} roster={roster} records={records} onSelect={choose} disabled={saving}/>}
    <div className="v7-compose">
      <div className="v7-between"><h4>{identity.name} <small>{sid}</small></h4><input type="date" aria-label="상담일" value={date} onChange={e=>setDate(e.target.value)}/></div>
      <div className="v7-between"><div className="v7-seg">{["학생 상담","학부모 상담","기타"].map(kind=><button type="button" data-kdn-bare key={kind} aria-label={kind} aria-pressed={meta.kind===kind} onClick={()=>setMeta({...meta,kind})}>{kind}</button>)}</div>
      <select value={meta.topic} onChange={e=>setMeta({...meta,topic:e.target.value})} aria-label="상담 주제">{["수시 지원","진로 탐색","교과 선택","모의고사","학습 상담","기타"].map(t=><option key={t}>{t}</option>)}</select></div>
      <div className="v7-editor"><div className="v7-between"><div>{[Bold,Italic,List,ListOrdered].map((Icon,i)=><button type="button" key={i} data-kdn-bare title={["굵게","기울임","글머리표","번호 매기기"][i]} onClick={()=>format(i)}><Icon size={16}/></button>)}</div><small>상담 기록</small></div>
      <textarea ref={ref} value={text} onChange={e=>setText(e.target.value)} placeholder="상담 내용과 다음 상담 전 확인할 일을 적어 주세요." aria-label="상담 내용"/>
      {attachments}</div>
      <div className="v7-between"><label htmlFor="v7-next">다음 상담</label><input type="date" id="v7-next" aria-label="다음 상담" min={date} value={meta.nextDate} onChange={e=>setMeta({...meta,nextDate:e.target.value})}/></div>
      <div className="v7-between"><small role="status">{saving ? "상담 내용을 저장하고 있습니다." : meta.nextDate && meta.nextDate<date ? "다음 상담일을 확인하세요." : pending ? "저장 전" : "저장된 기록 "+notes.length+"건"}</small>
      <div><button type="button" data-kdn-bare onClick={onPrint}><Printer size={15}/> 인쇄</button><button type="button" data-kdn-bare className="v7-save" disabled={saving || !pending || !!(meta.nextDate && meta.nextDate<date)} onClick={onSave}>{saving ? <Loader2 aria-hidden="true" className="v7-saving" size={15}/> : <Save size={15}/>}{saving?"저장 중":"기록 저장"}</button></div></div>
    </div>
    <div className="v7-history">
      <div><small>관심 학과·직업</small><b>{interests || "설문 응답 없음"}</b><div className="v7-between"><span>지원 카드 <b>{count ?? "–"} / 6</b></span><button data-kdn-bare type="button" onClick={onCards}>카드 보기 ›</button></div></div>
      <aside><h4>이전 기록</h4>{notes.slice(0,3).map(note=><button type="button" data-kdn-bare key={note.id} onClick={()=>onHistory(note.id)}><div className="v7-between"><b>{note.topic || note.kind || "상담 기록"}</b><small>{note.date?.slice(5).replace("-",".")}</small></div><span>{note.text ? <NoteBody note={note}/> : "첨부 파일"}</span></button>)}
      {notes.length===0?<p>아직 저장한 기록이 없습니다.</p>:<button type="button" data-kdn-bare onClick={()=>onHistory()}>전체 기록 {notes.length}건 보기 ›</button>}</aside>
    </div>
  </section>;
}

// The theme stylesheet only applies to screens. The dedicated print frame copies this section.
const cardPrint = `
.v7-card-sheet{display:grid;width:calc(100% - 3px);gap:18px;font:15px/1.4 Pretendard,"Malgun Gothic",sans-serif;color:#172f40;letter-spacing:0}
.v7-card-sheet .no-print{display:none!important}
.v7-card-sheet .v7-between{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px}
.v7-card-sheet>.v7-between{padding:12px 0;border-bottom:3px solid #006d59}
.v7-card-sheet h4{font-size:23px;margin:0}
.v7-card-sheet strong{font-size:18px;color:#006d59;padding-left:12px}
.v7-card-sheet small,.v7-card-sheet p{color:#435e74;font-size:14px}
.v7-card-sheet .v7-card-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:14px}
.v7-card-sheet article{display:grid;align-content:start;gap:16px;min-height:218px;box-sizing:border-box;padding:17px;break-inside:avoid;border:1px solid #8cabb9;border-radius:13px;overflow-wrap:anywhere}
.v7-card-sheet .v7-choice{display:grid;grid-template-columns:auto minmax(0,1fr) auto;align-items:start;gap:9px;min-height:73px}
.v7-card-sheet .v7-choice i{display:grid;place-items:center;width:33px;height:33px;background:#e7effb;color:#295588;border-radius:8px}
.v7-card-sheet .v7-choice b{display:block;font-size:17px;margin-bottom:5px}
.v7-card-sheet em{background:#e3f6ef;color:#006556;font-weight:700;padding:3px 6px;border-radius:5px;font-style:normal;font-size:14px}
.v7-card-sheet em:is([data-band="상향"],[data-band="소신"]){background:#fff1e0;color:#944710}
.v7-card-sheet .v7-min{padding:10px 12px;border-radius:7px;background:#edf3f7}
.v7-card-sheet p{margin:0}
`;

export function CounselCards({ items, student, identity, sid, data, state, cutRows, onRemove, busy, onOpen, onNotes, onAdd, error, pool, onPick }) {
  const printRef=useRef(null);
  const grade=useMemo(()=>studentNaviGrade(data,student || {sid}),[data,student,sid]);
  const cards=useMemo(()=>{
    const indexes=buildCounselingFactIndex(data,null);
    return items.map(item=>{
      const {type,track}=favoriteAdmissionSelection(item);
      const cuts=cutRows(data,item.university,item.region,item.department,type).filter(row=>
        (!type||row.kind===type) && (!track||favoriteTrackKey(row.name)===favoriteTrackKey(track)));
      const cut=cuts.length===1 ? cuts[0][grade.cutoffBasis==="50"?"cut50":"cut70"] : null;
      const band=supportBandFor(grade.value,cut);
      const facts=counselingFactsForFavorite({favorite:item,student:student || {},data:data || {},indexes});
      const ev=facts.minimums.length===1 ? facts.minimums[0].evaluation : null;
      const minimum=minimumDisplay(ev);
      return {item,type,track,cut,band,ev,minimum};
    });
  },[data,student,items,grade.value,grade.cutoffBasis,cutRows]);
  return <section className="v7-cards no-print">
    <style media="print">{cardPrint}</style>
    <div ref={printRef} className="v7-card-sheet">
      <div className="v7-between"><h4>수시지원 카드 <small>{student?.admissionYear ? student.admissionYear+"학년도" : ""}</small></h4>
        <div><b>{identity.name}</b> <small>{sid}</small> <strong>{items.length} / 6</strong></div>
        <div className="no-print"><button data-kdn-bare type="button" onClick={onNotes}>상담 기록</button>
          <button data-kdn-bare type="button" className="v7-print" disabled={!items.length||state==="loading"} onClick={()=>printElement(printRef.current,{title:"수시지원 카드",landscape:true})}><Printer size={15}/> 한 장으로 인쇄</button></div></div>
      <div className="v7-card-grid">{Array.from({length:6},(_,i)=>{
        const card=cards[i];
        if (!card) return <button key={i} className="v7-empty no-print" type="button" data-kdn-bare onClick={onAdd}><CirclePlus size={28}/><b>{i+1}번째 대학 추가</b><small>수시 NAVI에서 선택</small></button>;
        const {item,type,track,cut,band,ev,minimum}=card;
        return <article key={i}><div className="v7-choice"><i><School size={21}/></i><div><b>{item.university}</b><span>{item.department||"학과 미선택"}</span></div>
          <em data-band={band?.label}>{band?.label || "컷 미연결"}</em></div>
          <div className="v7-between"><b>{[type,track].filter(Boolean).join(" · ") || "전형 미지정"}</b><small>{grade.cutoffBasis}%컷 {cut??"–"}</small></div>
          <div className="v7-between v7-min"><span>수능 최저</span><b data-state={minimum.status}>{minimum.label}</b></div>
          {ev?.year && <small>{minimumYearLabel(ev,student)}</small>}
          <div className="v7-between no-print"><button type="button" data-kdn-bare onClick={()=>onOpen(item.university,item.department)}>NAVI에서 상세 보기 ›</button>
          <button data-kdn-bare type="button" aria-label={item.university+" 빼기"} disabled={!!busy} onClick={()=>onRemove(i,item)}><X size={15}/>빼기</button></div></article>;
      })}</div>
      <p>{student?.latestMockLabel ? student.latestMockLabel+" 모의고사 기준" : "모의고사 미등록"} · 2026 공개컷 비교는 참고 자료입니다. 전형별 최저 기준은 해당 연도 모집 요강을 확인하세요.</p>
    </div>
    {state!=="ready" && <div role="status">{state==="loading"?"지원 자료 연결 중…":"연결되지 않은 지원 자료가 있습니다. 다시 열어 주세요."}</div>}
    {error && <p role="alert">{error}</p>}
    {!!pool.length && items.length<6 && <div className="v7-pool"><b>관심 대학에서 담기</b>{pool.map((item,i)=><button type="button" key={i} data-kdn-bare disabled={!!busy} onClick={()=>onPick(i,item)}>+ {item.university} · {item.department}</button>)}</div>}
    <button type="button" data-kdn-bare onClick={onAdd}>NAVI 지원 구성 관리 ›</button>
  </section>;
}
