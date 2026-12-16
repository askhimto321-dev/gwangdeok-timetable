// 왼쪽 끝을 포함하는 5점 구간. 만점은 마지막 구간에만 포함한다.
// 반영 비율을 조정하는 중 100점을 넘는 경우에도 실제 범위만큼 축을 연장한다.
export function forecastBins(rows, now = []) {
  const peak = [...rows.map(row => row.fTotal), ...now]
    .reduce((max, score) => Number.isFinite(score) ? Math.max(max, score) : max, 100);
  const step = Math.ceil(peak / 200) * 5;
  const max = Math.ceil(peak / (2 * step)) * 2 * step;
  const bins = Array.from({ length: max / step }, (_, i) => ({
    lo: i * step, hi: (i + 1) * step, students: [], current: 0,
  }));
  const bin = score => bins[Math.min(bins.length - 1, Math.floor(score / step))];
  for (const row of rows) {
    if (Number.isFinite(row.fTotal) && row.fTotal >= 0) bin(row.fTotal).students.push(row);
  }
  for (const score of now) {
    if (Number.isFinite(score) && score >= 0) bin(score).current++;
  }
  return { max, step, bins };
}
