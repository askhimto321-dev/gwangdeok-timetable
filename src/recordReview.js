// 인정 기록은 학생별로 같은 표현 전체에 적용되므로 기존 저장 키를 유지한다.
export const issueSig = item => `${item.kind}|${item.match}`;

// 총합본은 공백을 다듬은 활동을 줄바꿈 하나로 잇는다. 원문에서 이동할 위치도 함께 구한다.
export function activityReview(acts, texts, issues, accepted) {
  const groups = new Map();
  let start = 0;
  const ranges = [];
  acts.forEach(({ id }, index) => {
    const raw = texts[id] || "";
    const length = raw.trim().length;
    if (!length) return;
    ranges.push({ index, start, end: start + length, indent: raw.length - raw.trimStart().length });
    start += length + 1;
  });
  for (const item of issues) {
    const range = ranges.find(r => r.start <= item.index && item.index < r.end);
    const sig = issueSig(item);
    const key = JSON.stringify([range?.index, sig]);
    const previous = groups.get(key);
    if (previous) { previous.count++; continue; }
    groups.set(key, { ...item, sig, key, count: 1, accepted: accepted.includes(sig),
      activity: range?.index, offset: range ? range.indent + item.index - range.start : null });
  }
  const priority = row => row.accepted ? 2 : row.level === "block" ? 0 : 1;
  return Array.from(groups.values()).sort((a,b) => priority(a) - priority(b));
}
