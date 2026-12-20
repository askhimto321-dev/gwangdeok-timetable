import { mergeLatest, sameValue } from "./sharedSave.js";

// 완료 표시는 수신자별로만 수정합니다. 이미 처리한 요청을 다시 보내도 취소되지 않습니다.
export function markAssigned(list, owner, occurrence, at) {
  return list.map(item => {
    if (item.id !== occurrence.id || !item.to.includes(owner)) return item;
    const doneBy = { ...item.doneBy };
    if (occurrence.done) delete doneBy[owner];
    else if (!doneBy[owner]) doneBy[owner] = at;
    return { ...item, doneBy };
  });
}

export function saveAssignment(list, original, entry, owner) {
  const stored = list.find(item => item.id === entry.id);
  if (entry.from.owner !== owner || (stored && stored.from.owner !== owner))
    throw new Error("보낸 사람만 일정을 수정할 수 있습니다.");
  if (!original && !stored) return [...list, { ...entry, doneBy: {} }];
  if (!stored || !original || original.id !== entry.id) throw new Error("일정이 변경되었습니다. 다시 열어 확인해 주세요.");
  // 수신자의 체크 결과는 발신자가 처음 불러온 목록이 아니라 트랜잭션 안의 최신값입니다.
  const next = mergeLatest(original, { ...entry, doneBy: original.doneBy }, stored);
  return list.map(item => item === stored ? { ...next, doneBy: stored.doneBy } : item);
}

export function cancelAssignment(list, original, owner) {
  const stored = list.find(item => item.id === original?.id);
  if (!stored || stored.from.owner !== owner || !sameValue({ ...original, doneBy: stored.doneBy }, stored))
    throw new Error("보낸 일정이 달라졌습니다. 최신 일정을 다시 확인해 주세요.");
  return list.filter(item => item !== stored);
}
