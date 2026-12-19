export const MAX_SESSIONS = 60;

// 날짜와 출결은 매 회차 새로 확인한다. 원래 행은 변경하지 않는다.
export function copySessionRow(rows, index) {
  if (rows.length >= MAX_SESSIONS || !Number.isInteger(index) || !rows[index]) return rows;
  const { start, end, place, content } = rows[index];
  const copy = { date:"", start, end, place, content, absent:[] };
  return [...rows.slice(0, index + 1), copy, ...rows.slice(index + 1)];
}
