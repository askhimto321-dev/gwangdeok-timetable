// 비교할 때만 정규화한다. 일정 제목과 화면에 표시할 원문은 그대로 둔다.
export function searchKey(value) {
  return String(value ?? "").normalize("NFC").replace(/\s+/g, "").toLowerCase();
}

// 한글 조합을 마치는 Enter는 검색 결과 실행이나 일정 추가에 사용하지 않는다.
export function composing(event) {
  const key = event.nativeEvent ?? event;
  return key.isComposing || key.keyCode === 229;
}

export function moveSelection(list, current, step) {
  const rows = list?.querySelectorAll(".kdn-cmdk-row");
  if (!rows?.length) return 0;
  const next = Math.min(rows.length - 1, Math.max(0, current + step));
  rows[next].scrollIntoView({ block: "nearest", inline: "nearest", behavior: "instant" });
  return next;
}
