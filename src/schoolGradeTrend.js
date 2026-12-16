// 학기 사이에 자료가 없으면 선을 끊고 직전 학기 증감도 계산하지 않는다.
export function schoolGradeTrend(terms, keys, selected, scale) {
  const registered = new Map(terms.map(t => [t.key, t.value]));
  const visible = keys.filter(key => registered.has(key));
  const domain = visible.length ? keys.slice(keys.indexOf(visible[0]), keys.indexOf(visible.at(-1)) + 1) : [];
  const columns = domain.map((key, i) => {
    const v = Number(registered.get(key));
    const value = Number.isFinite(v) && v >= 1 && v <= scale ? Number(v.toFixed(2)) : null;
    return { key, value, available: registered.has(key), x: 100 * (i + .5) / domain.length };
  });
  const grades = columns.map(c => c.value).filter(v => v !== null);
  const current = columns.findIndex(c => c.key === selected);
  const prev = columns[current - 1];
  const grade = columns[current]?.value;
  const change = grade == null || prev?.value == null ? null : Math.round((prev.value - grade) * 100) / 100;
  // 동일 등급일 때도 세로 범위를 한 등급 이상 확보한다.
  const low = grades.length ? Math.floor(Math.min(...grades)) : 1;
  const high = grades.length ? Math.ceil(Math.max(...grades)) : 2;
  const span = Math.max(1, high - low);
  const top = Math.min(low, scale - span);
  const ticks = Array.from({ length: 5 }, (_, i) => (top + span * i / 4).toFixed(span % 4 === 0 ? 0 : span % 2 === 0 ? 1 : 2));
  const segments = [];
  for (const [i, c] of columns.entries()) {
    if (c.value == null) continue;
    c.y = 100 * (c.value - top) / span;
    if (columns[i - 1]?.value == null) segments.push([]);
    segments.at(-1).push(c);
  }
  return { columns, ticks, segments, change, prev };
}
