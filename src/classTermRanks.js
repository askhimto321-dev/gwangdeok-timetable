// 학기별 평균과 누적 평균은 성적 리포트에서 계산한 원등급 값을 그대로 쓴다.
function competitionRanks(values, groups) {
  const buckets = new Map();
  for (const [sid, value] of values) {
    const group = groups.get(sid);
    if (!buckets.has(group)) buckets.set(group, []);
    buckets.get(group).push({ sid, value });
  }
  const ranks = new Map();
  for (const items of buckets.values()) {
    items.sort((a, b) => a.value - b.value);
    let rank = 0, previous = -Infinity;
    items.forEach(({ sid, value }, index) => {
      // 동점 다음 순위는 동점자 수를 반영한다 (1, 1, 3).
      if (value - previous > 1e-9) {
        rank = index + 1;
        previous = value;
      }
      ranks.set(sid, rank);
    });
  }
  return ranks;
}

function collectValues(rows, metric, byClass) {
  const groups = new Map(), totals = new Map(), values = new Map();
  for (const row of rows) {
    const { sid, classNumber, gradeSystem } = row;
    const group = byClass ? Number(classNumber) : 1;
    if (sid == null || sid === "" || !Number.isInteger(group) || group < 1) continue;
    groups.set(sid, group);
    const scale = Number(gradeSystem) === 5 ? 5 : 9;
    const valid = value => Number.isFinite(value) && value >= 1 && value <= scale;
    const primary = row[metric]?.primary;
    if (valid(primary)) totals.set(sid, primary);
    const trend = row.trendsBy?.[metric] ?? (metric === "overall" ? row.trend : null);
    for (const { key, value } of trend || []) {
      if (!/^[1-3]-[12]$/.test(key) || !valid(value)) continue;
      if (!values.has(key)) values.set(key, new Map());
      values.get(key).set(sid, value);
    }
  }
  const terms = [...values.keys()].sort();
  return { terms, groups, totals, values };
}

export function buildTermRanks(rows, metric = "overall", { byClass = false } = {}) {
  const { terms, groups, totals, values } = collectValues(rows, metric, byClass);
  const ranks = new Map(terms.map(key => [key, competitionRanks(values.get(key), groups)]));
  return { terms, cumulative: competitionRanks(totals, groups), ranks, values };
}

// 반 평균은 각 학기에 성적이 있는 학생만 같은 비중으로 계산한다.
// 누적은 학생별 누적 평균을 사용하므로 학기별 인원이 달라도 학기 평균을 다시 평균내지 않는다.
export function classAverageRows(rows, metric = "overall") {
  const { terms, groups, totals, values } = collectValues(rows, metric, true);
  const classes = new Map();
  for (const [sid, no] of groups) {
    if (!classes.has(no)) classes.set(no, []);
    classes.get(no).push(sid);
  }
  return [...classes.keys()].sort((a,b) => a - b).map(no => {
    const members = classes.get(no);
    const average = source => {
      const grades = members.map(sid => source.get(sid)).filter(Number.isFinite);
      const count = grades.length;
      const sum = grades.reduce((total, grade) => total + grade, 0);
      return { count, value: count ? Math.round(sum * 100 / count + 1e-9) / 100 : null };
    };
    const classNumber = String(no);
    const { count, value: primary } = average(totals);
    const trend = terms.map(key => ({ key, ...average(values.get(key)) })).filter(item => item.count > 0);
    return {
      sid: classNumber, classNumber, name: `${classNumber}반`, count,
      [metric]: { primary }, trendsBy: { [metric]: trend },
    };
  });
}

const idOrder = new Intl.Collator("ko", { numeric: true });

// 정렬은 표시 순서만 바꾸며 전체 집단에서 이미 매긴 순위는 유지한다.
export function orderTermRows(rows, model, sortKey = "rank", descending = false) {
  const ranks = sortKey === "sid" ? null : model.ranks.get(sortKey) ?? model.cumulative;
  return rows.slice().sort((a, b) => {
    const left = ranks?.get(a.sid) ?? Infinity;
    const right = ranks?.get(b.sid) ?? Infinity;
    if (left === right) return idOrder.compare(a.sid, b.sid) * (!ranks && descending ? -1 : 1);
    // 역순에서도 미등록 학생은 마지막에 둔다.
    if (left === Infinity || right === Infinity) return left - right;
    return descending ? right - left : left - right;
  });
}
