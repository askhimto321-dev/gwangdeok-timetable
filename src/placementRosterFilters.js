// 같은 종류의 조건은 합집합, 다른 종류는 교집합으로 계산한다.
// 구반과 학생 검색은 새 반 선택 범위만 풀고 이동할 반·다른 조건은 유지한다.
export const ROSTER_GROUPS = [
  ["mark", "학생 표시"], ["check", "배정 점검"], ["old", "구반"], ["gender", "성별"],
];

export function filterPlacementRoster({ students, classes, current, all, query, filters, selected, destination, nameOf, oldLabel, movable }) {
  const q = query.trim();
  const picked = filters.filter(f => selected.includes(f.key));
  const grouped = ROSTER_GROUPS.map(([group]) => [group, picked.filter(f => f.group === group)]);
  const oldOn = picked.some(f => f.group === "old");
  const wide = !!q || all || oldOn;
  const to = classes.includes(destination) ? destination : 0;
  const matches = (entry, except) => grouped.every(([group, tests]) =>
    group === except || !tests.length || tests.some(f => f.test(entry)));
  const entries = Object.entries(students);
  const base = entries.filter(([id, s]) => q
    ? String(nameOf(id)).includes(q) || id === q || oldLabel(id).includes(q)
    : wide || Number(s.cls) === current);
  const byStudent = new Map();
  function targets(id) {
    if (!byStudent.has(id)) {
      const source = Number(students[id].cls);
      byStudent.set(id, new Set(movable(id).filter(c => c !== source)));
    }
    return byStudent.get(id);
  }
  const canEnter = ([id]) => !to || targets(id).has(to);
  const eligible = base.filter(entry => matches(entry));
  // 각 목적지의 인원은 현재 고른 목적지만 빼고 계산해야 다른 반도 바로 고를 수 있다.
  const counts = new Map(classes.map(c => [c, 0]));
  for (const [id] of eligible) {
    for (const c of targets(id)) {
      if (counts.has(c)) counts.set(c, counts.get(c) + 1);
    }
  }
  const list = eligible.filter(canEnter).sort(([a, x], [b, y]) =>
    (oldOn && !all && !q ? a.localeCompare(b) : 0) ||
    (wide ? x.cls - y.cls : 0) || (x.no || 99) - (y.no || 99) || a.localeCompare(b));
  function choices(group) {
    const rows = (group === "old" && !wide ? entries : base)
      .filter(entry => matches(entry, group) && canEnter(entry));
    return filters.filter(f => f.group === group).map(f => ({
      ...f, n: rows.filter(f.test).length, active: selected.includes(f.key),
    }));
  }
  // 다른 조건으로 명단이 비더라도 한 학생 본인의 이동 가능 반은 그대로 보여 준다.
  const possible = q && base.length === 1 ? classes.filter(c => targets(base[0][0]).has(c)) : [];
  return { base, wide, oldOn, picked, list, to, counts, choices, possible };
}
