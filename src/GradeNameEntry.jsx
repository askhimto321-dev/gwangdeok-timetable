import React, { useLayoutEffect, useRef, useState } from "react";
import { PencilLine, X } from "lucide-react";
import { gradeNameValue } from "./gradeStudentNames.js";

export function NameEntryButton({ row, open }) {
  return <button type="button" data-kdn-bare className="tg-add-name" aria-haspopup="dialog"
    aria-label={row.sid + " 이름 입력"} onClick={() => open(row.sid)}>
    <PencilLine size={14} aria-hidden="true"/>이름 입력
  </button>;
}

// 입력 중 명단을 다시 읽어도 선택 학번을 다른 학생으로 자동 변경하지 않는다.
export function GradeNameEntry({ subject, ids, initialId, onApply, onClose }) {
  const dialog = useRef(null);
  const [sid, select] = useState(initialId || ids[0]);
  const [text, edit] = useState("");
  const [composing, compose] = useState(false);
  const name = gradeNameValue(text);
  const available = ids.includes(sid);
  useLayoutEffect(() => {
    const element = dialog.current;
    element.showModal();
    element.querySelector("input").focus();
    return () => element.close();
  }, []);
  return <dialog ref={dialog} className="tg-name-dialog" aria-label="이름 입력" onCancel={onClose}>
    <form onSubmit={event => {
      event.preventDefault();
      if (available && name && !composing) onApply(sid, name);
    }}>
      <header><strong>이름 입력</strong>
        <button type="button" data-kdn-bare aria-label="닫기" onClick={onClose}><X size={18} aria-hidden="true"/></button>
      </header>
      <p>{subject}에 입력한 이름은 이번 학년도 다른 과목에서도 같은 학번의 이름이 비어 있을 때 표시됩니다. 원본 명단은 바뀌지 않습니다.</p>
      <div className="tg-name-fields">
        <label>학번
          {initialId || ids.length < 2 || !available ? <output>{sid}</output> :
            <select value={sid} onChange={event => { select(event.target.value); edit(""); }}>
              {ids.map(id => <option key={id}>{id}</option>)}
            </select>}
        </label>
        <label>학생 이름
          <input type="text" autoFocus autoComplete="off" value={text} required placeholder="이름을 입력하세요"
            onChange={event => edit(event.target.value)}
            onCompositionStart={() => compose(true)} onCompositionEnd={() => compose(false)}
            onKeyDown={event => {
              if (event.key === "Enter" && (event.nativeEvent.isComposing || event.keyCode === 229)) event.preventDefault();
            }}/>
        </label>
      </div>
      {!available ? <p role="alert">이 학생의 정보가 바뀌었습니다. 명단을 다시 확인하세요.</p> :
        text && !name && !composing && <p role="alert">이름을 확인하세요.</p>}
      <footer>
        <button type="button" data-kdn-bare onClick={onClose}>취소</button>
        <button type="submit" data-kdn-bare disabled={!available || !name || composing}>이름 적용</button>
      </footer>
    </form>
  </dialog>;
}
