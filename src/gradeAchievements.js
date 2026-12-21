// 학기말 성취도 분포는 명단 검색·등급 필터와 무관하게 실제로 판정된 학생만 센다.
export function summarizeAchievements(rows, courseType) {
  const labels = ["A", "B", "C", "D", "E"];
  if (courseType === "common") labels.push("미도달");
  const counts = new Map(labels.map(label => [label, 0]));
  let total = 0;
  for (const { complete, excluded, achievement } of rows) {
    if (!complete || excluded || !counts.has(achievement)) continue;
    counts.set(achievement, counts.get(achievement) + 1);
    total++;
  }
  const items = labels.map(label => {
    const count = counts.get(label);
    return { label, count, percent: total ? (count / total * 100).toFixed(1) + "%" : null };
  });
  return { items, total };
}
