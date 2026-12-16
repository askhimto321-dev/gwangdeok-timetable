// 화면과 출력물 모두 0부터 만점까지를 10구간으로 나눕니다. 만점은 마지막 구간에 포함합니다.
export function scoreBins(rows, maximum = 100, combined = false) {
  const max = Number(maximum) > 0 ? Number(maximum) : 100;
  const bins = Array.from({ length: 10 }, (_, i) => ({
    lo: +(max * i / 10).toFixed(6), hi: +(max * (i + 1) / 10).toFixed(6),
    count: 0, byGrade: {},
  }));
  for (const row of rows) {
    const score = combined ? row.convertedScore : row.score;
    if (score == null || score === "" || !Number.isFinite(+score)) continue;
    const bin = bins[Math.max(0, Math.min(9, Math.floor((+score * 10) / max)))];
    bin.count++;
    const g = Number(row.grade) || 0;
    bin.byGrade[g] = (bin.byGrade[g] || 0) + 1;
  }
  return bins;
}
