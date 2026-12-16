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

// 누적 그래프의 각 계단은 같은 점수 전체를 한 번에 지난다.
// '이상'이므로 문턱과 같은 점수는 포함하며, 마지막 만점에서 선을 0까지 내리지 않는다.
export function cumulativeScores(rows, maximum, combined, grade = "all") {
  const max = +maximum > 0 ? +maximum : 100;
  const counts = new Map();
  let total = 0;
  for (const row of rows) {
    if (grade !== "all" && String(row.grade) !== String(grade)) continue;
    const v = combined ? row.convertedScore : row.score;
    if (v == null || v === "" || !Number.isFinite(+v)) continue;
    counts.set(+v, (counts.get(+v) || 0) + 1);
    total++;
  }
  const groups = Array.from(counts, ([score,n]) => ({score,n})).sort((a,b) => a.score-b.score);
  let below = 0;
  let path = "M0 0";
  for (const {score,n} of groups) {
    if (score >= max) break;
    below += n;
    path += " H" + Math.max(0,score/max*100) + " V" + below/total*100;
  }
  const atLeast = threshold => {
    let count = total;
    for (const {score,n} of groups) {
      if (score >= threshold) break;
      count -= n;
    }
    return count;
  };
  return { total, path: total ? path + " H100" : "", atLeast };
}
