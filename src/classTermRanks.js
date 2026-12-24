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
export function orderTermRows(rows, model, sortKey = "rank") {
  const ranks = sortKey === "sid" ? null : model.ranks.get(sortKey) ?? model.cumulative;
  return rows.slice().sort((a, b) => {
    const left = ranks?.get(a.sid) ?? Infinity;
    const right = ranks?.get(b.sid) ?? Infinity;
    return left === right ? idOrder.compare(a.sid, b.sid) : left - right;
  });
}

const termName = key => key === "rank" ? "누적" : key.replace("-", "학년 ") + "학기";

export function makeClassRanking({ rows, allRows, metric, byRoom, yearWide, sort }) {
  // 특정 반의 학년 순위는 학년 전체로 먼저 순위를 정하고 해당 반만 보여 준다.
  const visible = byRoom ? classAverageRows(allRows, metric) : rows;
  const model = buildTermRanks(!byRoom && yearWide ? allRows : visible, metric);
  const key = model.ranks.has(sort) || sort === "sid" ? sort : "rank";
  const group = byRoom ? "학급 순위" : yearWide ? "학년 순위" : "반 순위";
  const columns = ["rank", ...model.terms].map(term => ({
    term, label: termName(term), ranks: term === "rank" ? model.cumulative : model.ranks.get(term),
    value: row => term === "rank" ? row[metric]?.primary : model.values.get(term).get(row.sid),
  }));
  return { group, byRoom, key, columns, ordered: orderTermRows(visible, model, key) };
}

export function classRankingSheet({ columns, ordered, byRoom, group }) {
  return {
    unit: byRoom ? "개 반" : "명",
    fixed: byRoom ? ["학급", "누적 인원"] : ["학번", "이름"],
    groups: columns.map(col => col.label),
    fields: ["평균등급", group],
    rows: ordered.map(row => [
      ...(byRoom ? [row.name, row.count] : [row.sid, row.name]),
      ...columns.flatMap(col => [col.value(row)?.toFixed(2) ?? "–", col.ranks.get(row.sid) ?? "–"]),
    ]),
  };
}
