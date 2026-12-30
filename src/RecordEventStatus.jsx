import React, { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { RECORD_AREAS } from "./recordText.js";

function PendingStudents({ event, cls, ids, roster, onClose }) {
  const dialog = useRef(null);
  const title = React.useId();
  useEffect(() => {
    const el = dialog.current;
    el.showModal();
    return () => el.close();
  }, []);
  return <dialog className="rw-event-dialog" ref={dialog} aria-labelledby={title} onCancel={onClose}>
    <div><b id={title}>{event} · {cls}반</b>
      <button type="button" data-kdn-bare aria-label="닫기" onClick={onClose}><X size={18}/></button>
    </div>
    <p>{ids.length ? `미확인 ${ids.length}명` : "모두 확인했습니다."}</p>
    {!!ids.length && <table><thead><tr><th>학번</th><th>이름</th><th>상태</th></tr></thead>
      <tbody>{ids.slice().sort().map(sid => <tr key={sid}><td>{sid}</td><td>{roster[sid]?.name || "명렬 확인 필요"}</td><td>미확인</td></tr>)}</tbody></table>}
  </dialog>;
}

export default function RecordEventStatus({ events, classes, roster, ownClass, canManage, loading }) {
  const [pendingOnly, setPendingOnly] = useState(false);
  const [selection, setSelection] = useState(null);
  const selected = events.find(row => row.item.eventKey === selection?.eventKey);
  const cell = selected?.byClass[selection?.cls];
  const canSee = cls => canManage || (ownClass && String(ownClass) === cls);
  const list = events.filter(e => !pendingOnly || e.done < e.total);
  const pending = events.reduce((n, e) => n + e.total - e.done - e.unknown, 0);
  const missing = events.some(e => e.unknown);
  return <section className="rw-event-wrap" aria-busy={loading}>
    <div className="rw-event-heading">
      <h3>반별 확인 현황</h3>
      <strong>{loading ? "확인 중" : `미확인 ${pending}건`}</strong>
      <div role="group" aria-label="행사 범위">
        <button type="button" data-kdn-bare aria-pressed={!pendingOnly} onClick={() => setPendingOnly(false)}>전체 행사</button>
        <button type="button" data-kdn-bare aria-pressed={pendingOnly} onClick={() => setPendingOnly(true)}>미확인만</button>
      </div>
    </div>
    {!loading && missing && <p className="krw-alert">읽지 못한 반은 집계에서 제외했습니다. 확인 현황을 새로 불러 주세요.</p>}
    {!loading && (list.length ? <div className="rw-event-table"><table style={{"--class-count":classes.length}}>
      <thead><tr><th>행사</th><th>영역</th>{classes.map(c => <th key={c}>{c}반</th>)}<th>확인 합계</th></tr></thead>
      <tbody>{list.map(({ item, total, done, byClass, unknown }) => <tr key={item.eventKey}>
        <th scope="row">{item.event}</th><td><span className={`krw-refl-tag is-${item.area}`}>{RECORD_AREAS[item.area]?.short || item.area}</span></td>
        {classes.map(c => {
          const group = byClass[c];
          const title = `${item.event} · ${c}반`;
          if (!group || group.unknown) return <td key={c} data-key={c+"반"}>{group ? "조회 실패" : "–"}</td>;
          const progress = <><span>{group.done} <small>/ {group.total}</small></span><meter aria-label={title} min="0" max={group.total} value={group.done}/></>;
          return <td key={c} data-key={c+"반"} data-pending={group.done < group.total}>
            {canSee(c) ? <button type="button" data-kdn-bare aria-label={`${title} 미확인 ${group.pending.length}명 보기`} onClick={() => setSelection({eventKey:item.eventKey, cls:c})}>{progress}</button> : <div>{progress}</div>}
          </td>;
        })}
        <td data-key="확인 합계"><b>{unknown ? "일부 미집계" : `${done} / ${total}명`}</b></td>
      </tr>)}</tbody>
    </table></div> : <p>{events.length ? "모든 행사를 확인했습니다." : "불러온 행사 특기사항이 없어요."}</p>)}
    <small>담임이 반영 또는 제외를 확인한 학생 수 / 대상 학생 수</small>
    {cell && !cell.unknown && canSee(selection.cls) && <PendingStudents event={selected.item.event} cls={selection.cls} ids={cell.pending} roster={roster} onClose={() => setSelection(null)} />}
  </section>;
}
