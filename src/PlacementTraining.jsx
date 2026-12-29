import React from "react";
import { X } from "lucide-react";
import { previewTraining, trainingCounts, trainingChange } from "./placementTraining.js";
import "./placementTraining.css";

export function TrainingPreview({ training, from, to, moving, swap }) {
  if (!training.marked.size || !to) return null;
  const change = trainingChange(training.counts, training.marked, from, to, moving, swap);
  return <div className="kpl-training-change" role="status">
    <strong>위탁 예정</strong>
    {change.map(x => <span key={x.cls}>{x.cls}반　{x.before} → <b>{x.after}명</b></span>)}
  </div>;
}

export default function PlacementTraining({ year, grade, students, roster, gone, classes, training, saving, onSave, onShow, onClose }) {
  const dialog = React.useRef(null);
  const [text, setText] = React.useState("");
  const [failed, setFailed] = React.useState(false);
  React.useEffect(() => {
    const el = dialog.current;
    el.showModal();
    return () => el.close();
  }, []);
  const { marked, counts } = training;
  const { rows, add } = previewTraining(text, { grade, students, roster, marked, gone });
  const extra = trainingCounts(students, add);
  const columns = classes.length > 5 && classes.length < 10 ? Math.ceil(classes.length / 2) : Math.min(5, classes.length);
  const max = Math.max(0, ...classes.map(c => (counts[c] || 0) + (extra[c] || 0)));
  const apply = async () => {
    if (saving || !add.length) return;
    if (await onSave(add, true)) onShow();
    else setFailed(true);
  };
  return <dialog ref={dialog} className="kpl-training" aria-label="위탁 예정 명단 관리"
    onCancel={e => { e.preventDefault(); if (!saving) onClose(); }}>
    <header>
      <h2>위탁 예정 <span>{marked.size}{add.length ? " → " + (marked.size + add.length) : ""}명</span></h2>
      <button type="button" data-kdn-bare aria-label="닫기" disabled={saving} onClick={onClose}><X size={18}/></button>
    </header>
    <div className="kt-body">
      <div className="kt-scope"><b>{year + 1}학년도 {Number(grade) + 1}학년</b>　{add.length ? "표시 전 → 표시 후" : "반별 인원"}</div>
      <div className="kt-distribution" style={{ "--kt-cols": columns }}>
        {classes.map(c => {
          const n = counts[c] || 0;
          const next = n + (extra[c] || 0);
          return <div key={c} className={next && next === max ? "kt-max" : ""}>
            <span>{c}반</span><b>{extra[c] ? n + " → " : ""}{next}명</b>
          </div>;
        })}
      </div>
      <label htmlFor="kpl-training-input">{year}학년도 구학번 붙여넣기</label>
      <textarea id="kpl-training-input" value={text} disabled={saving} rows={3} autoComplete="off" spellCheck={false}
        placeholder="구학번 5자리 또는 연번·구학번·이름·성별 표를 붙여넣으세요."
        onChange={e => { setText(e.target.value); setFailed(false); }} />
      {rows.length > 0 && <>
        <div className="kt-result" role="status">추가 {add.length}명　건너뜀 {rows.length - add.length}건</div>
        <div className="kt-list">
          <table aria-label="위탁 예정 표시 전 확인">
            <thead><tr><th>구학번</th><th>이름</th><th>새 반</th><th>확인 결과</th></tr></thead>
            <tbody>{rows.map(({id,name,cls,status},i) => <tr key={i}>
              <td>{id || "–"}</td><td>{name || "–"}</td><td>{cls ? cls + "반" : "–"}</td>
              <td className={status ? "kt-skip" : "kt-add"}>{status || "추가"}</td>
            </tr>)}</tbody>
          </table>
        </div>
      </>}
      <p>표시는 반편성 담당 교직원과 공유됩니다. 반 인원과 배정은 그대로 유지되며 결과 엑셀과 인쇄에는 표시하지 않습니다.</p>
      {failed && <p role="alert">저장하지 못했습니다. 명단을 확인하고 다시 시도해 주세요.</p>}
    </div>
    <footer>
      {marked.size > 0 && <button type="button" data-kdn-bare disabled={saving} onClick={onShow}>명단에서 보기</button>}
      <button type="button" data-kdn-bare disabled={saving || !add.length} className="kt-save" onClick={apply}>
        {saving ? "저장 중" : add.length + "명 표시"}
      </button>
    </footer>
  </dialog>;
}
