// 여러 선생님이 같이 쓰는 자료를 저장할 때, 화면이 들고 있던 옛 목록으로 덮어쓰지 않도록
// 저장소의 최신 내용에 '내가 바꾼 것'만 반영합니다.
// base: 내 화면이 알던 내용 · mine: 저장하려는 내용 · latest: 저장 직전 저장소의 최신 내용

export const sameValue = (a, b) => a === b || JSON.stringify(a) === JSON.stringify(b);

const isMap = value => !!value && typeof value === "object" && !Array.isArray(value);
const idOf = item => (isMap(item) && item.id !== undefined && item.id !== null && item.id !== "" ? String(item.id) : "");
// 모든 항목에 겹치지 않는 id가 있는 목록만 항목별로 합칠 수 있어요
const hasIds = list => Array.isArray(list) && list.every(idOf) && new Set(list.map(idOf)).size === list.length;

// depth: 몇 단계 안쪽까지 나눠 합칠지(0이면 통째로 내 값). 명단·시간표처럼 파일로 바꿔 넣는 자료는 학기 단위(1)까지만 나눠요.
export function mergeLatest(base, mine, latest, depth = Infinity) {
  if (sameValue(base, mine)) return latest;
  if (depth <= 0 || sameValue(base, latest)) return mine;
  if (isMap(mine) && isMap(latest)) {
    const from = isMap(base) ? base : {};
    const out = { ...latest };
    Object.keys(from).forEach(key => { if (!(key in mine)) delete out[key]; });
    Object.keys(mine).forEach(key => {
      if (key in from && sameValue(from[key], mine[key])) return; // 내가 안 바꿈: 최신 그대로(그사이 지워졌으면 지워진 대로)
      out[key] = key in latest ? mergeLatest(from[key], mine[key], latest[key], depth - 1) : mine[key];
    });
    return out;
  }
  if (hasIds(mine) && hasIds(latest) && (base == null || hasIds(base))) {
    const from = new Map((base || []).map(item => [idOf(item), item]));
    const own = new Map(mine.map(item => [idOf(item), item]));
    const there = new Set(latest.map(idOf));
    const kept = latest
      .filter(item => own.has(idOf(item)) || !from.has(idOf(item)))
      .map(item => (own.has(idOf(item)) ? mergeLatest(from.get(idOf(item)), own.get(idOf(item)), item, depth - 1) : item));
    const changed = item => !from.has(idOf(item)) || !sameValue(from.get(idOf(item)), item);
    const added = mine.filter(item => !there.has(idOf(item)) && changed(item));
    // 내 목록이 새 항목을 앞에 넣었으면 앞에, 아니면 뒤에
    const front = added.length && idOf(mine[0]) === idOf(added[0]) && mine.length > added.length;
    return front ? [...added, ...kept] : [...kept, ...added];
  }
  return mine;
}

// change가 함수면 최신 내용에 바로 적용하고, 값이면 내가 바꾼 부분만 최신 내용에 합칩니다.
// 달라진 게 없으면 최신 내용을 그대로 돌려줘 저장을 건너뜁니다.
export function applyToLatest(change, base, latest, depth) {
  const next = typeof change === "function" ? change(latest) : mergeLatest(base, change, latest, depth);
  return sameValue(next, latest) ? latest : next;
}

// specs: { 화면 이름: { key, empty, depth } }. 바꿀 자료만 patch에 넣어요.
// 반환: { failed: 실패한 결과 또는 null, saved: 저장된 자료의 합쳐진 최신 내용 }
export async function saveShared({ specs, patch, base, update }) {
  const saved = {};
  const results = await Promise.all(Object.entries(specs).filter(([name]) => patch[name]).map(async ([name, spec]) => {
    const result = await update(spec.key, spec.empty, latest => applyToLatest(patch[name], base?.[name] ?? spec.empty, latest ?? spec.empty, spec.depth), { requireLoaded: true });
    if (result?.ok !== false) saved[name] = result.value;
    return result;
  }));
  return { failed: results.find(result => result?.ok === false) || null, saved };
}

// 대입 전형·대학 자료: 학년별로 나뉜 자료(불러올 때 쓰는 것)를 각각 최신본에 합치고, 전체 목록을 그 결과로 다시 만듭니다.
const gradeOf = item => ([1, 2, 3].includes(Number(item?.targetGrade)) ? Number(item.targetGrade) : 2);
const ofGrade = (list, grade) => (list || []).map(item => ({ ...item, targetGrade: gradeOf(item) })).filter(item => item.targetGrade === grade);
export async function saveByGrade({ key, change, base, update }) {
  const results = await Promise.all([1, 2, 3].map(grade => {
    const before = ofGrade(base, grade);
    const own = typeof change === "function" ? latest => ofGrade(change(latest), grade) : ofGrade(change, grade);
    return update(`${key}_grade_${grade}`, before, latest => {
      const next = applyToLatest(own, before, latest || []);
      // latest가 before 그대로면 학년별 자료가 아직 없는 것: 바뀐 게 없어도 만들어 둬요(안 만들면 다음에 이 학년만 빠져 보여요)
      return latest === before ? [...next] : next;
    }, { requireLoaded: true });
  }));
  const failed = results.find(result => result?.ok === false);
  if (failed) return { failed };
  const all = results.flatMap(result => result.value || []);
  const whole = await update(key, [], () => all, { requireLoaded: true });
  return whole?.ok === false ? { failed: whole } : { failed: null, value: all };
}
