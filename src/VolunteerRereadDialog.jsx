import React, { useEffect, useRef, useState } from "react";
import { neisDot, volunteerPeriod } from "./volunteerPeriod.js";
import "./volunteerReread.css";

function Values({row, before}) {
  if (row.struck && row.autoStruck==="여백") return <strong>이하 여백 · 제외</strong>;
  const cells=[["grade","학년"],["cls","반"],["no","번"],["name",""],["hours","시간"]];
  return <div className="vr-values">{cells.map(([k,u])=>
    <span key={k} className={before && String(row[k]??"")!==String(before[k]??"")?"vr-change":""}>{row[k] || row[k]===0 ? row[k] : "–"}{u}</span>)}
    {row.struck && <strong>제외</strong>}
  </div>;
}

export default function RereadDialog({plan, busy, onApply, onCancel}) {
  const dialog=useRef(null);
  const {entries,blocked,endDates=[]}=plan;
  const hasChoices=entries.length>0 || endDates.length>0;
  const changed=entries.filter(e=>e.changed);
  const confirmed=entries.filter(e=>e.old.checked);
  const [selected,setSelected]=useState(()=>new Set(entries.filter(e=>e.initial).map(e=>e.id)));
  const selectedEnds=endDates.filter(item=>selected.has(item.id)).length;
  const selectedRows=selected.size-selectedEnds;
  const [filter,setFilter]=useState(changed.length?"changes":"all");
  const [search,setSearch]=useState("");
  const [page,setPage]=useState(0);
  const [error,setError]=useState("");
  useEffect(()=>{
    const node=dialog.current;
    node.showModal();
    return ()=>node.close();
  },[]);
  const filtered=(filter==="changes"?changed:filter==="confirmed"?confirmed:entries).filter(({old,next,label})=>
    !search.trim() || [label,old.name,next.name,`${old.cls}반 ${old.no}번`,`${next.cls}반 ${next.no}번`].some(v=>String(v||"").includes(search.trim())));
  const size=20, pages=Math.ceil(filtered.length/size);
  const shown=filtered.slice(page*size,(page+1)*size);
  const canBulk=filtered.filter(e=>!e.manual && !e.next.suggestions?.length);
  const all=canBulk.length>0 && canBulk.every(e=>selected.has(e.id));
  const toggle=(items,on)=>{
    const next=new Set(selected);
    for (const item of items) on ? next.add(item.id) : next.delete(item.id);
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
    const manual=entries.filter(e=>selected.has(e.id) && e.manual && e.changed);
    if (manual.length && !window.confirm(`직접 수정했거나 제외 상태인 ${manual.length}줄도 새 인식값으로 바뀝니다. 원본과 대조하셨나요?`)) return;
    const msg=await onApply(selected);
    if (msg) setError(msg);
  };
  return <dialog ref={dialog} className="vr-dialog" aria-labelledby="vr-heading" onCancel={e=>{e.preventDefault();if(!busy)onCancel();}}>
    <header><h2 id="vr-heading">재인식 결과 비교</h2>
      {!!entries.length && <p>선택한 줄만 새 값으로 바꾸고 다시 확인합니다. 직접 수정한 줄과 제외한 줄은 개별 선택하세요.</p>}
    </header>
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
          <input type="checkbox" disabled={busy} checked={selected.has(item.id)} onChange={e=>toggle([item],e.target.checked)}/>
          <span><small>{item.label} · {item.content || "활동명 없음"}</small>
            {item.oldStart!==item.start ? <strong className="vr-start">시작일도 변경</strong> : <b>종료일 추가</b>}
            {" · 기존 "}{neisDot(item.oldStart)} (종료일 없음) → <b>{volunteerPeriod(item.start,item.end)}</b>
          </span>
        </label>
        {item.preview && <details><summary>원본 기간 보기</summary><img src={item.preview} alt={item.label+" 활동 기간 원본"}/></details>}
      </div>)}
    </section>}
    {!!entries.length && <div className="vr-toolbar">
      <select aria-label="재인식 결과 범위" value={filter} onChange={e=>{setFilter(e.target.value);setPage(0);}}>
        <option value="changes">값이 달라진 줄 {changed.length}</option>
        <option value="confirmed">이전 확인 완료 {confirmed.length}</option>
        <option value="all">비교 대상 전체 {entries.length}</option>
      </select>
      <input type="search" aria-label="재인식 결과 검색" placeholder="이름·번호·파일명 검색" value={search} onChange={e=>{setSearch(e.target.value);setPage(0);}}/>
      <button type="button" data-kdn-bare disabled={busy || !canBulk.length} onClick={()=>toggle(canBulk,!all)}>{all?"일괄 선택 해제":"일괄 선택"} {canBulk.length}줄</button>
    </div>}
    {!!entries.length && <div className="vr-scroll" key={page+"-"+filter+"-"+search}>
      <table><thead><tr><th>반영</th><th>확인서 원본</th><th>기존 값</th><th>새 인식값</th></tr></thead>
        <tbody>{shown.map(item=>{
          const {id,old,next,label,i}=item;
          return <tr key={id} data-selected={selected.has(id)}>
            <td><input type="checkbox" checked={selected.has(id)} disabled={busy} aria-label={label+" "+(i+1)+"번째 줄 반영"} onChange={e=>toggle([item],e.target.checked)}/></td>
            <td><small>{label} · {i+1}번째 줄</small>{next.crop?<img src={next.crop} alt="해당 줄 원본"/>:<span>사진 없음</span>}</td>
            <td data-label="기존 값"><Values row={old}/><small>{[old.memoed?"오류 메모":old.checked?"확인 완료":"",old.edited?"직접 수정":""].filter(Boolean).join(" · ")}</small></td>
            <td data-label="새 인식값"><Values row={next} before={old}/><small>{next.inferred || (next.suggestions?.length?"명렬 후보 확인 필요":item.changed?"":"기존 값과 같음")}</small></td>
          </tr>;
        })}</tbody>
      </table>
      {!shown.length && <p>조건에 맞는 줄이 없습니다.</p>}
    </div>}
    {pages>1 && <nav aria-label="재인식 결과 쪽"><button type="button" data-kdn-bare disabled={!page} onClick={()=>setPage(page-1)}>이전</button>{page+1} / {pages}<button type="button" data-kdn-bare disabled={page+1>=pages} onClick={()=>setPage(page+1)}>다음</button></nav>}
    {error && <p className="vr-notice" role="alert">{error}</p>}
    <footer>
      {selected.size>0 && <button type="button" data-kdn-bare disabled={busy} onClick={()=>toggle([...entries,...endDates],false)}>전체 해제</button>}
      <button type="button" data-kdn-bare disabled={busy} onClick={onCancel}>기존 값 유지</button>
      {canRefresh && hasChoices && <button type="button" data-kdn-bare disabled={busy} onClick={refresh}>원본만 갱신</button>}
      {plan.forms.length>0 && <button type="button" data-kdn-bare className="vr-apply" disabled={busy || (!selected.size && hasChoices)} onClick={apply}>
        {busy?"저장 중…":!selected.size && endDates.length ? "선택 후 반영" : selectedEnds ? `기간 ${selectedEnds}건${selectedRows?" · 학생 "+selectedRows+"줄":""} 반영`
          : entries.length ? `선택 ${selectedRows}줄 다시 확인` : hasChoices ? "활동 기간 반영" : "원본 갱신"}
      </button>}
    </footer>
  </dialog>;
}
