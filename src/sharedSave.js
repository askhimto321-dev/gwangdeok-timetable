// 여러 선생님이 같이 쓰는 자료를 저장할 때, 화면이 들고 있던 옛 목록으로 덮어쓰지 않도록
// 저장소의 최신 내용에 '내가 바꾼 것'만 반영합니다.
// base: 내 화면이 알던 내용 · mine: 저장하려는 내용 · latest: 저장 직전 저장소의 최신 내용

export const sameValue = (a, b) => a === b || JSON.stringify(a) === JSON.stringify(b);

const isMap = value => !!value && typeof value === "object" && !Array.isArray(value);
const idOf = item => (isMap(item) && item.id !== undefined && item.id !== null && item.id !== "" ? String(item.id) : "");
// 모든 항목에 겹치지 않는 id가 있는 목록만 항목별로 합칠 수 있어요
const hasIds = list => Array.isArray(list) && list.every(idOf) && new Set(list.map(idOf)).size === list.length;

function conflict() {
  throw new Error("같은 자료가 다른 화면에서 변경되어 덮어쓰지 않았습니다. 작성 내용을 따로 보관한 뒤 새로고침하고 다시 확인해 주세요.");
}

// depth는 독립적으로 바꿀 수 있는 범위입니다. 명단·시간표는 한 학기(1)를 파일 단위로 교체하므로
// 그 학기가 미리보기 후 바뀌었으면 합치거나 덮어쓰지 않습니다. 같은 요청 재시도는 허용합니다.
export function mergeLatest(base, mine, latest, depth = Infinity) {
  if (sameValue(base, mine)) return latest;
  if (sameValue(base, latest)) return mine;
  if (sameValue(mine, latest)) return latest;
  if (depth <= 0) conflict();
  if (isMap(mine) && isMap(latest) && (base == null || isMap(base))) {
    const from = isMap(base) ? base : {};
    const out = { ...latest };
    Object.keys(from).forEach(key => {
      if (Object.hasOwn(mine, key)) return;
      if (Object.hasOwn(latest, key) && !sameValue(from[key], latest[key])) conflict();
      delete out[key];
    });
    Object.keys(mine).forEach(key => {
      const existed = Object.hasOwn(from, key);
      if (existed && sameValue(from[key], mine[key])) return;
      const present = Object.hasOwn(latest, key);
      if (existed && !present) conflict(); // 다른 창에서 지운 항목에 옛 내용을 다시 쓰지 않습니다.
      const value = present ? mergeLatest(existed ? from[key] : undefined, mine[key], latest[key], depth - 1) : mine[key];
      Object.defineProperty(out, key, { value, enumerable: true, configurable: true, writable: true });
    });
    return out;
  }
  if (hasIds(mine) && hasIds(latest) && (base == null || hasIds(base))) {
    const from = new Map((base || []).map(item => [idOf(item), item]));
    const own = new Map(mine.map(item => [idOf(item), item]));
    const there = new Map(latest.map(item => [idOf(item), item]));
    for (const [id, before] of from) {
      if (!own.has(id) && there.has(id) && !sameValue(before, there.get(id))) conflict();
      if (!there.has(id) && own.has(id) && !sameValue(before, own.get(id))) conflict();
    }
    // 서로 다른 항목이 새로 같은 id를 받았다면 하나의 항목으로 섞지 않습니다.
    for (const [id, item] of own) {
      if (!from.has(id) && there.has(id) && !sameValue(item, there.get(id))) conflict();
    }
    const kept = latest
      .filter(item => own.has(idOf(item)) || !from.has(idOf(item)))
      .map(item => (own.has(idOf(item)) ? mergeLatest(from.get(idOf(item)), own.get(idOf(item)), item, depth - 1) : item));
    const added = mine.filter(item => !there.has(idOf(item)) && !from.has(idOf(item)));
    // 내 목록이 새 항목을 앞에 넣었으면 앞에, 아니면 뒤에
    const front = added.length && idOf(mine[0]) === idOf(added[0]) && mine.length > added.length;
    return front ? [...added, ...kept] : [...kept, ...added];
  }
  conflict();
}

// change가 함수면 최신 내용에 바로 적용하고, 값이면 내가 바꾼 부분만 최신 내용에 합칩니다.
// 달라진 게 없으면 최신 내용을 그대로 돌려줘 저장을 건너뜁니다.
export function applyToLatest(change, base, latest, depth) {
  const next = typeof change === "function" ? change(latest) : mergeLatest(base, change, latest, depth);
  return sameValue(next, latest) ? latest : next;
}

// 한 요청의 일부 문서는 이미 저장되었을 수 있습니다. 응답을 받지 못한 항목까지
// 일괄 실패로 표시하면 사용자가 성공한 항목까지 다시 덮어쓸 위험이 있습니다.
async function saveOne(update, key, fallback, updater) {
  try {
    const result = await update(key, fallback, updater, { requireLoaded: true });
    if ((result?.ok === true && result.value !== undefined) || result?.ok === false) return result;
  } catch (error) {
    return { ok: false, error: error?.message || "저장 결과를 확인할 수 없습니다." };
  }
  return { ok: false, error: "저장 결과를 확인할 수 없습니다." };
}
function saveFailure(results) {
  const failures = results.filter(result => !result.ok);
  if (!failures.length) return null;
  if (failures.length === results.length) return failures[0];
  const count = results.length - failures.length;
  return { ...failures[0], partial: true,
    error: `일부 저장 확인(${count}/${results.length}). ${failures[0].error || ""} 다시 저장하기 전에 새로고침해 반영된 내용을 확인해 주세요.` };
}

// specs: { 화면 이름: { key, empty, depth } }. 바꿀 자료만 patch에 넣어요.
// 반환: { failed: 실패한 결과 또는 null, saved: 저장된 자료의 합쳐진 최신 내용 }
export async function saveShared({ specs, patch, base, update, updateGroup, byGrade = [] }) {
  const saved = {};
  const names = Object.keys(specs).filter(name => patch[name]);
  const changes = names.map(name => {
    const { key, empty, depth } = specs[name];
    return { key, fallback: empty, updater: latest => applyToLatest(patch[name], base?.[name] ?? empty, latest ?? empty, depth) };
  });
  const resultsByName = names.map((name, index) => [name,index]);
  for (const [name,key] of byGrade) {
    if (!patch[name]) continue;
    if (!updateGroup) return {failed:{ok:false,error:"학년별 자료를 함께 저장할 수 없습니다."},saved};
    resultsByName.push([name,changes.length]);
    changes.push(...gradeChanges(key,base?.[name] ?? [],patch[name]));
  }
  if (changes.length > 1 && updateGroup) {
    // 명단, 수강, 갱신 시각 등 연관 문서는 한 번에 바꿉니다. 응답이 불명확해도 개별 재시도하지 않습니다.
    try {
      const result = await updateGroup(changes);
      if (result?.ok === false) return { failed: result, saved };
      if (result?.ok !== true || !Array.isArray(result.values) || result.values.length !== changes.length ||
          changes.some((_, index) => result.values[index] === undefined)) {
        return { failed: { ok: false, error: "일괄 저장 결과를 확인할 수 없습니다. 새로고침 후 확인해 주세요." }, saved };
      }
      return { failed: null, saved: Object.fromEntries(resultsByName.map(([name,index]) => [name, result.values[index]])) };
    } catch (error) {
      return { failed: { ok: false, error: error?.message || "일괄 저장 결과를 확인할 수 없습니다." }, saved };
    }
  }
  const results = await Promise.all(changes.map(async ({ key, fallback, updater }, index) => {
    const name = names[index];
    const result = await saveOne(update, key, fallback, updater);
    if (result.ok) saved[name] = result.value;
    return result;
  }));
  return { failed: saveFailure(results), saved };
}

// 대입 전형·대학 자료: 학년별로 나뉜 자료(불러올 때 쓰는 것)를 각각 최신본에 합치고, 전체 목록을 그 결과로 다시 만듭니다.
const gradeOf = item => ([1, 2, 3].includes(Number(item?.targetGrade)) ? Number(item.targetGrade) : 2);
const ofGrade = (list, grade) => (list || []).map(item => ({ ...item, targetGrade: gradeOf(item) })).filter(item => item.targetGrade === grade);
// 구버전에는 전체본만 있는 경우도 있다. 학년별 문서가 실제로 없는 경우에만
// 전체본에서 가져오고 두 문서가 다르면 어느 쪽도 덮어쓰지 않는다.
function gradeChanges(key, base, change) {
  const keys = [key, ...[1,2,3].map(grade => `${key}_grade_${grade}`)];
  const byAttempt = new WeakMap();
  return keys.map((name,index) => ({key:name, withGroup:true, updater(current, group) {
    if (!byAttempt.has(group)) {
      const whole = group.get(key);
      if (whole !== undefined && !Array.isArray(whole)) conflict();
      const latest = [1,2,3].flatMap(grade => {
        const stored = group.get(keys[grade]);
        const combined = whole && ofGrade(whole,grade);
        if (stored === undefined) {
          if (!whole && ofGrade(base,grade).length) conflict();
          return combined || [];
        }
        if (!Array.isArray(stored) || stored.some(item => item?.targetGrade != null && Number(item.targetGrade) !== grade)) conflict();
        const scoped = stored.map(item => ({...item,targetGrade:grade}));
        if (combined && !sameValue(combined,scoped)) conflict();
        return scoped;
      });
      // 파일에 식별자가 없으면 학년 단위로 충돌을 판정한다.
      const next = typeof change === "function" || [base,change,latest].every(hasIds)
        ? applyToLatest(change,base,latest)
        : [1,2,3].flatMap(g => applyToLatest(ofGrade(change,g),ofGrade(base,g),ofGrade(latest,g)));
      if (!Array.isArray(next)) conflict();
      const split = [1,2,3].map(g => ofGrade(next,g));
      byAttempt.set(group,[split.flat(),...split]);
    }
    const value = byAttempt.get(group)[index];
    return sameValue(value,current) ? current : value;
  }}));
}

export async function saveByGrade({ key, change, base, update }) {
  const results = await Promise.all([1, 2, 3].map(grade => {
    const before = ofGrade(base, grade);
    const own = typeof change === "function" ? latest => ofGrade(change(latest), grade) : ofGrade(change, grade);
    return saveOne(update, `${key}_grade_${grade}`, before, latest => {
      const next = applyToLatest(own, before, latest || []);
      // latest가 before 그대로면 학년별 자료가 아직 없는 것: 바뀐 게 없어도 만들어 둬요(안 만들면 다음에 이 학년만 빠져 보여요)
      return latest === before ? [...next] : next;
    });
  }));
  const failed = saveFailure(results);
  if (failed) return { failed };
  const all = results.flatMap(result => result.value || []);
  const whole = await saveOne(update, key, [], () => all);
  return !whole.ok ? { failed: saveFailure([...results, whole]) } : { failed: null, value: all };
}
