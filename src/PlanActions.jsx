import React, { useId, useRef } from 'react';
import { ArrowUpRight, BookOpen, Trash2 } from 'lucide-react';

import { universityCampus } from './universityIdentity.js';

export function planUniversityLabel({university,region}) {
  const campus=universityCampus(university,region || '');
  return campus === '단일' || universityCampus(university) === campus ? university : `${university} (${campus})`;
}

export default function PlanActions({item, busy, onRemove, onOpenCases, extra}) {
  const {university,department,admissionType,track,source}=item.stored;
  const label=[planUniversityLabel(item.stored),department,admissionType,track].filter(Boolean).join(' · ');
  const title=useId();
  const confirm=useRef(null);
  return <>
    <span className="kdn-pv-acts">
      {extra}
      {onOpenCases && (source==='광덕고 별도 사례' || item.schoolMatch?.total>0) &&
        <button type="button" data-kdn-bare className="case" onClick={()=>onOpenCases(university,department,track)}>
          <BookOpen size={15} aria-hidden="true"/>광덕고 사례<ArrowUpRight size={14} aria-hidden="true"/>
        </button>}
      <button type="button" data-kdn-bare className="pv-remove" disabled={busy} aria-haspopup="dialog"
        aria-label={label+' 지원 구성에서 빼기'} onClick={()=>confirm.current?.showModal()}>
        <Trash2 size={14} aria-hidden="true"/>빼기
      </button>
    </span>
    <dialog key={label} className="pv-confirm" ref={confirm} aria-labelledby={title}>
      <h3 id={title}>지원 구성에서 뺄까요?</h3>
      <p>{label}</p>
      <div>
        <button type="button" onClick={()=>confirm.current.close()}>취소</button>
        <button type="button" disabled={busy} className="pv-remove" onClick={()=>{
          confirm.current.close();
          onRemove(item.stored);
        }}>지원 구성에서 빼기</button>
      </div>
    </dialog>
  </>;
}
