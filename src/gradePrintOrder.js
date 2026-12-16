// 인쇄 학생 표 순서: 학번순(반 → 번호 → 학번) 또는 석차순(석차 → 학번순, 석차 없는 학생은 맨 뒤)
const last = value => Number(value) || Infinity;
const diff = (a, b) => (a === b ? 0 : a < b ? -1 : 1);
const bySid = (a, b) => diff(last(a.classNumber), last(b.classNumber)) || diff(last(a.number), last(b.number)) || diff(String(a.sid ?? ""), String(b.sid ?? ""));

export function sortPrintRows(rows, order = "sid") {
  return [...rows].sort(order === "rank" ? (a, b) => diff(last(a.rank), last(b.rank)) || bySid(a, b) : bySid);
}
