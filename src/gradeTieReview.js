// 동점자 우선순위 적용 후의 실제 석차로 묶는다. 표시 점수가 같아도 다른 석차면 별개다.
export function tieGroupsOf(rows, cutoffs = []) {
  const ordered = rows.filter(row => !row.excluded && row.rank > 0).sort((a, b) => a.rank - b.rank);
  const groups = [];
  for (let start = 0; start < ordered.length;) {
    const first = ordered[start];
    let end = start + 1;
    while (ordered[end]?.rank === first.rank) end++;
    if (first.tieCount > 1 && end > start + 1) {
      const lastRank = first.rank + first.tieCount - 1;
      groups.push({
        first, lastRank, members: ordered.slice(start, end),
        before: ordered[start - 1], after: ordered[end],
        boundaries: cutoffs.filter(item => item.cumulativeTarget >= first.rank && item.cumulativeTarget < lastRank),
      });
    }
    start = end;
  }
  return groups;
}
