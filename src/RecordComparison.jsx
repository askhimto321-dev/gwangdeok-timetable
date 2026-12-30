import React, { useMemo, useState } from "react";
import { CopyCheck } from "lucide-react";
import { duplicateExamples } from "./recordReviewView.js";

function Example({ item, columns }) {
  const { row, index, before, sentence, after } = item;
  return <div>
    <b>{row.no && `${row.no}번 `}{row.name || row.sid}</b> <small>{columns[index]?.label}</small>
    <p>{before && before + " "}<mark>{sentence}</mark>{after && " " + after}</p>
  </div>;
}

function ComparePair({ rows, columns, current, duplicate, onPick }) {
  const [peerId, setPeer] = useState("");
  const examples = useMemo(() => duplicateExamples(duplicate, rows), [duplicate, rows]);
  const me = examples.find(item => item.row.id === current.id);
  const others = examples.filter(item => item.row.personId !== current.personId);
  const peer = others.find(item => item.row.id === peerId) || others[0];
  if (!me || !peer) return null;
  return <section>
    <div className="rw-peer">
      <strong>{duplicate.similar ? "비슷한 문장" : "같은 문장"}</strong>
      {others.length > 1 && <select aria-label="비교할 학생" value={peer.row.id} onChange={e => setPeer(e.target.value)}>
        {others.map(({ row }) => <option key={row.id} value={row.id}>{row.no && `${row.no}번 `}{row.name || row.sid}{row.duplicateSid && ` · ${row.sheetRow}행`}</option>)}
      </select>}
      <button type="button" data-kdn-bare onClick={() => onPick(peer.row.id)}>이 학생 보기 <span aria-hidden="true">→</span></button>
    </div>
    <div className="rw-examples"><Example item={me} columns={columns} /><Example item={peer} columns={columns} /></div>
  </section>;
}

export default function RecordComparison({ row, rows, columns, onPick }) {
  return <details className="rw-compare" open>
    <summary><CopyCheck size={16} /> 겹친 문장 {row.dups.length}건</summary>
    {row.dups.map((duplicate, i) => <ComparePair key={i} duplicate={duplicate} current={row} rows={rows} columns={columns} onPick={onPick} />)}
  </details>;
}
