// 생기부 제출 일정(선생님 ZONE 홈 · 생기부 업무 머리 띠가 함께 씀)
export const RECORD_DEADLINES = [{ key: "submitStart", label: "생기부 제출 시작", date: "2026-12-07" }, { key: "submitEnd", label: "생기부 제출 마감", date: "2026-12-14" }];
export function recordWindow(now = new Date()) {
  const day = 86400000;
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const start = new Date(`${RECORD_DEADLINES[0].date}T00:00:00`).getTime();
  const end = new Date(`${RECORD_DEADLINES[RECORD_DEADLINES.length - 1].date}T00:00:00`).getTime();
  const md = t => { const d = new Date(t); return `${d.getMonth() + 1}.${d.getDate()}`; };
  return { start, end, today, toStart: Math.round((start - today) / day), toEnd: Math.round((end - today) / day), pct: Math.round(Math.max(0, Math.min(1, (today - start) / Math.max(day, end - start))) * 100), from: md(start), to: md(end) };
}
