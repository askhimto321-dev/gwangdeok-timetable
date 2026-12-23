import React from "react";
import { Check } from "lucide-react";

// 미도달 확정 표의 '확정' 칸. 고른 것이 바뀌면 버튼, 저장된 뒤에는 상태만 보여 준다.
export function ConfirmCell({ who, entries, saved, left, unit = "", saving, onConfirm }) {
  if (entries.length) {
    const name = left ? "확정" : "확정 해제";
    return <button type="button" data-kdn-bare className="kap-fail-go" disabled={saving} aria-label={`${who} ${name}`} onClick={() => onConfirm(entries)}>{name}</button>;
  }
  return saved ? <span className="kap-fail-done"><Check size={15} aria-hidden="true" />{unit ? `${saved}${unit}` : "확정됨"}</span> : <span className="kap-fail-none">–</span>;
}

export function ConfirmAll({ entries, saving, onConfirm }) {
  const people = new Set(entries.map(e => e.sid)).size;
  return <button type="button" data-kdn-bare className="kap-b kap-fail-all" disabled={!people || saving} onClick={() => onConfirm(entries)}>
    <Check size={15} aria-hidden="true" />모두 확정{people ? ` ${people}명` : ""}</button>;
}
