import React, { useState } from "react";
import { changeLessonChecks } from "./preventEdit.js";
import "./neisLessons.css";

const slot = item => `${item.iso}-${item.period}`;
const when = item => `${item.iso.slice(5).replace("-", "/")} · ${item.period}교시`;

function LessonRows({ sid, subject, st, data, save }) {
  const [draft, setDraft] = useState({});
  const [busy, setBusy] = useState(false);
  const { lessons = [], history = [] } = st;
  const edit = (item, state) => {
    const next = { ...draft };
    if (state === (item.state || "")) delete next[slot(item)];
    else next[slot(item)] = state;
    setDraft(next);
  };
  const submit = async () => {
    setBusy(true);
    try {
      const ok = await save(current => changeLessonChecks(current, data, sid, subject, draft), "수업 상태를 저장했습니다.");
      if (ok) setDraft({});
    } finally { setBusy(false); }
  };
  return <details>
    <summary>날짜·교시별 내역</summary>
    <p>수업 상태는 예상 시수에만 반영합니다. 확정 출석은 나이스 과목 자료를 다시 올리면 바뀝니다.</p>
    {lessons.length > 0 && <>
      <table aria-label={subject + " 예상 시수 내역"}>
        <thead><tr><th scope="col">날짜·교시</th><th scope="col">수업 상태</th><th scope="col">예상</th></tr></thead>
        <tbody>{lessons.map(item => <tr key={slot(item)}>
          <th scope="row">{when(item)}{item.changed && <span>변경</span>}</th>
          <td><select aria-label={when(item) + " 수업 상태"} disabled={busy}
            value={draft[slot(item)] ?? item.state ?? ""} onChange={e => edit(item, e.target.value)}>
            <option value="">미확인</option><option value="held">진행</option><option value="canceled">미실시</option>
          </select></td>
          <td>{draft[slot(item)] !== undefined ? "저장 전" : !item.included ? "제외" : item.missed ? "결석" : "+1"}</td>
        </tr>)}</tbody>
      </table>
      {Object.keys(draft).length > 0 && <div className="neis-actions">
        <button type="button" data-kdn-bare disabled={busy} onClick={() => setDraft({})}>취소</button>
        <button type="button" data-kdn-bare disabled={busy} onClick={submit}>수업 상태 저장</button>
      </div>}
    </>}
    {!st.registered ? <p>등록일이 없어 시간표를 집계하지 않았습니다.</p> : st.unassigned > 0 && <p>시간표에서 확인할 수 없는 {st.unassigned}시수는 예상에서 제외했습니다.</p>}
    {st.registered && !lessons.length && !st.unassigned && <p>등록일 이후 예정된 수업이 없습니다.</p>}
    {history.length > 0 && <>
      <b>이전 자동 합산 후보 · 중복 가산 제외</b>
      <table aria-label={subject + " 이전 자동 합산 후보"}>
        <thead><tr><th scope="col">날짜·교시</th><th scope="col">이전 계산</th></tr></thead>
        <tbody>{history.map(item => <tr key={slot(item)}>
          <th scope="row">{when(item)}</th><td>{item.missed ? "결석" : "출석 추정"}</td>
        </tr>)}</tbody>
      </table>
    </>}
  </details>;
}

export default function NeisLessons(props) {
  const { sid, subject, st, data } = props;
  const version = [sid, subject, st.registered, data.students[sid]?.uploadedAt, data.lessonChecks?.[sid]?.[subject]];
  return <div className="neis-lessons">
    <div>나이스 등록 <b>{st.registered || "날짜 미확인"}</b> · 수업 진행 <b>{st.cur}/{st.total}</b></div>
    <div data-warn={st.forecastOnly}>시간표 예상 <b>+{st.projected}시수</b> · {st.forecastOnly ? "예상으로만 충족" : "판정 제외"}</div>
    <LessonRows key={JSON.stringify(version)} {...props} />
  </div>;
}
