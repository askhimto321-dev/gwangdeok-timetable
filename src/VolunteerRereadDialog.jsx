import React, { useEffect, useRef, useState } from "react";
import { neisDot, volunteerPeriod } from "./volunteerPeriod.js";
import { setRereadChoice } from "./volunteerReread.js";
import "./volunteerReread.css";

function Values({row, before}) {
  if (row.struck && row.autoStruck==="여백") return <strong>이하 여백 · 제외</strong>;
  const cells=[["grade","학년"],["cls","반"],["no","번"],["name",""],["hours","시간"]];
  return <span className="vr-values">{cells.map(([k,u])=>
    <span key={k} className={before && String(row[k]??"")!==String(before[k]??"")?"vr-change":""}>{row[k] || row[k]===0 ? row[k] : "–"}{u}</span>)}
    {row.struck && <strong>제외</strong>}
  </span>;
}

function RosterStatus({old,next,rosterName}) {
  const name=rosterName(next.grade,next.cls,next.no);
  const match=name && name.replace(/\s/g,"")===String(next.name||"").replace(/\s/g,"");
  const reason=old.struck?"제외 이력":next.struck?"제외 표시":next.inferred || next.suggestions?.length?"명렬 후보 확인":
    !name?"명렬 미연결":!match?"이름 확인 필요":"";
  return <span className="vr-roster" data-check={!!reason}>{reason || "번호·이름 일치"}</span>;
}

export default function RereadDialog({plan, busy, onApply, onCancel, rosterName}) {
  const dialog=useRef(null);
  const {entries,blocked,endDates=[]}=plan;
  const hasChoices=entries.length>0 || endDates.length>0;
  const changed=entries.filter(e=>e.changed);
  const confirmed=entries.filter(e=>e.old.checked);
  const [selected,setSelected]=useState(()=>new Set(entries.filter(e=>e.initial).map(e=>e.id)));
  const selectedEnds=endDates.filter(item=>selected.has(item.id)).length;
  const selectedRows=selected.size-selectedEnds;
  const [marked,setMarked]=useState(new Set());
  const [filter,setFilter]=useState(changed.length?"changes":"all");
  const [search,setSearch]=useState("");
  const [page,setPage]=useState(0);
  const [error,setError]=useState("");
  useEffect(()=>{
    const node=dialog.current;
    node.showModal();
    node.querySelector("h2").focus({preventScroll:true});
    return ()=>node.close();
  },[]);
  const filtered=(filter==="changes"?changed:filter==="confirmed"?confirmed:entries).filter(({old,next,label})=>
    !search.trim() || [label,old.name,next.name,`${old.cls}반 ${old.no}번`,`${next.cls}반 ${next.no}번`].some(v=>String(v||"").includes(search.trim())));
  const size=20, pages=Math.ceil(filtered.length/size);
  const shown=filtered.slice(page*size,(page+1)*size);
  const batch=filtered.filter(e=>marked.has(e.id));
  const outside=selectedRows-filtered.filter(e=>selected.has(e.id)).length;
  const all=filtered.length>0 && batch.length===filtered.length;
  const choose=(items,useNext)=>{
    setSelected(cur=>setRereadChoice(cur,items,useNext));
    setMarked(cur=>setRereadChoice(cur,items,false));
    setError("");
  };
  const changeScope=()=>{
    setMarked(new Set());
    setPage(0);
  };
  const togglePeriod=(id,on)=>{
    const next=new Set(selected);
    if (on) next.add(id);
    else next.delete(id);
    setSelected(next);
    setError("");
  };
  const canRefresh=plan.forms.length>0 && !plan.pendingIds && plan.forms.every(f=>f.refreshable);
  const refresh=async()=>{
    if (!window.confirm(`비교한 확인서 ${plan.forms.length}장의 원본 연결과 사진만 갱신할까요? 활동 기간과 학생 기록, 확인 상태는 변경하지 않습니다.`)) return;
    const msg=await onApply(new Set(),true);
    if (msg) setError(msg);
  };
  const apply=async()=>{
    if (busy || batch.length) return;
    const changes=entries.filter(e=>selected.has(e.id));
    const sensitive=changes.filter(e=>e.manual || e.next.suggestions?.length || e.next.inferred);
    const same=changes.filter(e=>!e.changed);
    const notes=[
      sensitive.length && ("직접 수정·제외, 표기 인정 또는 명렬 확인 대상이 "+sensitive.length+"줄 포함됩니다."),
      same.length && ("값이 같은 "+same.length+"줄도 확인 대기로 돌아갑니다."),
      outside && ("현재 필터 밖에서 고른 "+outside+"줄도 반영됩니다."),
    ].filter(Boolean);
    if (notes.length && !window.confirm([...notes,"",
      "인식값을 선택한 "+changes.length+"줄을 저장하고 다시 확인할까요?"].join("\n"))) return;
    const msg=await onApply(selected);
    if (msg) setError(msg);
  };
  return <dialog ref={dialog} className="vr-dialog" aria-labelledby="vr-heading" onCancel={e=>{e.preventDefault();if(!busy)onCancel();}}>
    <header><h2 id="vr-heading" tabIndex={-1}>재인식 결과 비교</h2>
      {!!entries.length && <p>줄마다 값을 고르거나 여러 줄을 한꺼번에 선택하세요. 인식값으로 저장한 줄만 다시 확인합니다.</p>}
    </header>
    {plan.freshCount>0 && <p className="vr-fresh">새로 찾은 확인서 {plan.freshCount}장은 이 창을 닫은 뒤 ‘확인 대기’에서 별도로 검토하고 저장하세요.</p>}
    {!!blocked.length && <details className="vr-notice" open={!hasChoices}>
      <summary>기존 명단 유지 · {blocked.length}장</summary>
      {blocked.map((text,i)=><p key={i}>{text}</p>)}
      <p>학생 순서나 인원이 달라진 경우 ‘확인서 파일’에서 수정본을 올려 주세요.</p>
    </details>}
    {!!endDates.length && <section className="vr-ends" aria-label="활동 기간 보완">
      <strong>활동 기간 보완 · {endDates.length}장</strong>
      <small>원본을 확인하고 기간을 선택하세요. 기간만 반영하면 학생별 시간은 유지됩니다.</small>
      {endDates.map(item=><div key={item.id}>
        <label>
          <input type="checkbox" disabled={busy} checked={selected.has(item.id)} onChange={e=>togglePeriod(item.id,e.target.checked)}/>
          <span><small>{item.label} · {item.content || "활동명 없음"}</small>
            {item.oldStart!==item.start ? <strong className="vr-start">시작일도 변경</strong> : <b>종료일 추가</b>}
            {" · 기존 "}{neisDot(item.oldStart)} (종료일 없음) → <b>{volunteerPeriod(item.start,item.end)}</b>
          </span>
        </label>
        {item.preview && <details><summary>원본 기간 보기</summary><img src={item.preview} alt={item.label+" 활동 기간 원본"}/></details>}
      </div>)}
    </section>}
    {!!entries.length && <div className="vr-toolbar">
      <select aria-label="재인식 결과 범위" value={filter} disabled={busy} onChange={e=>{setFilter(e.target.value);changeScope();}}>
        <option value="changes">값이 달라진 줄 {changed.length}</option>
        <option value="confirmed">이전 확인 완료 {confirmed.length}</option>
        <option value="all">비교 대상 전체 {entries.length}</option>
      </select>
      <input type="search" aria-label="재인식 결과 검색" placeholder="이름·번호·파일명 검색" value={search}
        disabled={busy} onChange={e=>{setSearch(e.target.value);changeScope();}}/>
      <div className="vr-batch" role="group" aria-label="선택한 줄 일괄 설정">
        <label title="현재 검색 결과의 모든 쪽을 선택합니다">
          <input type="checkbox" aria-label={"전체 선택 "+filtered.length+"줄"} checked={all} disabled={busy || !filtered.length}
            ref={el=>{if(el) el.indeterminate=batch.length>0 && !all;}}
            onChange={e=>setMarked(e.target.checked?new Set(filtered.map(r=>r.id)):new Set())}/>
          전체 선택 <b>{batch.length}/{filtered.length}</b>
        </label>
        <button type="button" data-kdn-bare disabled={busy || !batch.length} onClick={()=>choose(batch,false)}>기존 값 유지</button>
        <button type="button" data-kdn-bare className="vr-use" disabled={busy || !batch.length} onClick={()=>choose(batch,true)}>인식값으로 변경</button>
      </div>
    </div>}
    {!!entries.length && <div className="vr-scroll" key={page+"-"+filter+"-"+search}>
      <table><thead><tr><th scope="col">선택</th><th scope="col">확인서 원본</th><th scope="col">기존 값 유지</th><th scope="col">인식값으로 변경</th><th scope="col" className="vr-head-status">명렬 대조</th></tr></thead>
        <tbody>{shown.map(item=>{
          const {id,old,next,label,i}=item;
          const useNext=selected.has(id);
          const line=label+" · "+(i+1)+"번째 줄";
          return <tr key={id} data-marked={marked.has(id)}>
            <td><label><input type="checkbox" checked={marked.has(id)} disabled={busy} aria-label={line+" 선택"}
              onChange={e=>setMarked(setRereadChoice(marked,[item],e.target.checked))}/></label></td>
            <td><small>{line}</small>{next.crop?<img src={next.crop} alt="해당 줄 원본"/>:<span>사진 없음</span>}</td>
            <td className="vr-old" data-chosen={!useNext}><label className="vr-option">
              <input type="radio" name={"vr-"+id} checked={!useNext} disabled={busy} aria-label={line+" 기존 값 유지"}
                onChange={()=>choose([item],false)}/>
              <span><b className="vr-mobile">기존 값 유지</b><Values row={old}/>
                <small>{[old.memoed?"오류 메모":old.checked?"확인 완료":"",old.edited?"직접 수정":"",old.acceptedSpelling?"표기 인정":""].filter(Boolean).join(" · ")}</small>
              </span>
            </label></td>
            <td className="vr-new" data-chosen={useNext}><label className="vr-option">
              <input type="radio" name={"vr-"+id} checked={useNext} disabled={busy} aria-label={line+" 인식값으로 변경"}
                onChange={()=>choose([item],true)}/>
              <span><b className="vr-mobile">인식값으로 변경</b><Values row={next} before={old}/>
                <small>{next.inferred || (next.suggestions?.length?"명렬 후보 확인 필요":item.changed?"":"기존 값과 같음")}</small>
              </span>
            </label></td>
            <td className="vr-status"><RosterStatus old={old} next={next} rosterName={rosterName}/></td>
          </tr>;
        })}</tbody>
      </table>
      {!shown.length && <p>조건에 맞는 줄이 없습니다.</p>}
    </div>}
    {pages>1 && <nav aria-label="재인식 결과 쪽"><button type="button" data-kdn-bare disabled={busy || !page} onClick={()=>setPage(page-1)}>이전</button>{page+1} / {pages}<button type="button" data-kdn-bare disabled={busy || page+1>=pages} onClick={()=>setPage(page+1)}>다음</button></nav>}
    {error && <p className="vr-notice" role="alert">{error}</p>}
    <footer>
      {hasChoices && <div className="vr-summary" role="status">
        {batch.length>0 ? <b>{batch.length}줄에 쓸 값을 위에서 선택하세요.</b> : <>
          {!!entries.length && <><span>기존 유지 <b>{entries.length-selectedRows}줄</b></span><span>인식값 <b>{selectedRows}줄</b></span></>}
          {!!selectedEnds && <span>기간 <b>{selectedEnds}건</b></span>}
          {outside>0 && <small>필터 밖 {outside}줄 포함</small>}
        </>}
      </div>}
      {canRefresh && hasChoices && <button type="button" data-kdn-bare disabled={busy || !!batch.length} onClick={refresh}>원본만 갱신</button>}
      <button type="button" data-kdn-bare disabled={busy} onClick={onCancel}>변경 없이 닫기</button>
      {plan.forms.length>0 && <button type="button" data-kdn-bare className="vr-apply" disabled={busy || !!batch.length || (!selected.size && hasChoices)} onClick={apply}>
        {busy?"저장 중…":!hasChoices?"원본 갱신":selectedEnds&&!selectedRows?"기간 "+selectedEnds+"건 저장":selectedRows&&!selectedEnds?"인식값 "+selectedRows+"줄 저장":"변경 사항 저장"}
      </button>}
    </footer>
  </dialog>;
}
