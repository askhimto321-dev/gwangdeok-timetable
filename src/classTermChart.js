// 추이에서는 누적을 한 학기로 취급하지 않는다. 전체에 빠진 학기도 선을 끊는다.
const indexOfTerm = key => Number(key[0]) * 2 + Number(key[2]);
export function chartTerms(columns) {
  const terms = columns.filter(col => col.term !== "rank");
  if (!terms.length) return [];
  const start = indexOfTerm(terms[0].term);
  const end = indexOfTerm(terms.at(-1).term);
  return Array.from({ length: end - start + 1 }, (_, i) => {
    const index = start + i;
    const term = Math.floor((index - 1) / 2) + "-" + ((index - 1) % 2 + 1);
    return terms.find(c => c.term === term) ?? { term, ranks:new Map(), value:() => null };
  });
}

export const chartLimit = 4;
export function selectedTermRows(ranking, ids) {
  const rows = ranking.ordered;
  if (!ids) return rows.filter(row => ranking.columns.some(col => col.term !== "rank" && col.ranks.has(row.sid))).slice(0, 3);
  return Array.from(new Set(ids)).map(id => rows.find(row => row.sid === id)).filter(Boolean).slice(0, chartLimit);
}

export function matchTermRows(rows, search) {
  const q = String(search ?? "").replace(/\s/g, "").toLowerCase();
  if (!q) return rows;
  return rows.filter(row => {
    const room = row.classNumber && row.number != null ? row.classNumber + "반" + row.number + "번" : "";
    const student = String(row.sid ?? "") + " " + String(row.name ?? "");
    return student.replace(/\s/g, "").toLowerCase().includes(q)
      || (/^\d+반/.test(q) ? room.startsWith(q) : room.includes(q));
  });
}

// 검색으로 다른 반을 잠시 보더라도 기존에 고른 반과 전체 반 선택을 덮어쓰지 않는다.
export function classSearchScope(rows, picked, query) {
  if (!query || picked === "all") return picked;
  const matches = matchTermRows(rows,query);
  if (!matches.length || matches.some(row => String(row.classNumber) === picked)) return picked;
  const rooms = new Set(matches.map(row => String(row.classNumber)));
  return rooms.size === 1 ? String(matches[0].classNumber) : "all";
}

export function termSeries(terms, row, grades) {
  return terms.map(col => col.ranks.has(row.sid) ? (grades ? col.value(row) : col.ranks.get(row.sid)) : null);
}

export function latestRise(values) {
  const a = values.at(-2), b = values.at(-1);
  return a == null || b == null ? null : Math.round((a - b) * 100) / 100;
}

// 등급과 순위 모두 위쪽이 상위. 소수 등급은 눈금이 겹치지 않도록 0.1 단위까지 확대한다.
export function chartAxis(series, grades, limit = Infinity) {
  const values = series.flat().filter(Number.isFinite);
  const low = values.length ? Math.min(...values) : 1;
  const high = values.length ? Math.max(...values) : 1;
  const step = (grades ? [0.1,0.2,0.25,0.5,1,2] : [1,2,5,10,20,25,50,100,200,500])
    .find(unit => high - low <= unit * 5) ?? Math.ceil((high - low) / 5);
  const start = Math.floor(low / step + 1e-8) * step;
  const count = Math.max(1, Math.ceil((high - start) / step - 1e-8));
  const top = Math.max(high,limit);
  const ticks = Array.from({length:count + 1}, (_, i) => Math.min(top, Math.max(1, Math.round((start + i * step) * 100) / 100)));
  // 양쪽 끝의 눈금이 이웃한 눈금에 붙는 경우 하나로 합친다.
  if (ticks.length > 2 && ticks[1] - ticks[0] < 0.7 * step) ticks.splice(1,1);
  if (ticks.length > 2 && ticks.at(-1) - ticks.at(-2) < 0.7 * step) ticks.splice(-2,1);
  if (ticks[0] === ticks[1]) {
    if (ticks[0] === 1) return {ticks:[1], y:() => 50};
    ticks[0] = Math.round((ticks[1] - step) * 100) / 100;
  }
  return { ticks, y: value => (value - ticks[0]) / (ticks.at(-1) - ticks[0]) * 100 };
}
