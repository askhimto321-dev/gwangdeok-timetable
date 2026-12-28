// 인쇄용 내신·모의고사 공통 좌표. 등급이 좋아질수록 종이 위쪽에 놓인다.
// 결측 구간은 남겨 두고, 미세한 변화를 그래프 전체 높이로 과장하지 않는다.
export function reportTrendPoints(values, minimumSpan = 1) {
  const grades = values.map(input => {
    const grade = Number(input);
    return Number.isFinite(grade) && grade > 0 ? Math.round(grade * 100) / 100 : null;
  });
  const valid = grades.filter(value => value !== null);
  if (!valid.length) return [];
  const low = Math.min(...valid);
  const high = Math.max(...valid);
  const span = Math.max(minimumSpan, high - low);
  const midpoint = (low + high) / 2;
  return grades.map((value, index) => {
    const previous = grades[index - 1];
    const change = value == null || previous == null ? null : Math.round((previous - value) * 100) / 100;
    return {
      value, change,
      x: 100 * (index + .5) / grades.length,
      y: value == null ? null : 50 + (value - midpoint) * 88 / span,
      direction: change === null ? "" : change > 0 ? "up" : change < 0 ? "down" : "flat",
    };
  });
}
