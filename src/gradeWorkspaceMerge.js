// 같은 과목을 여러 선생님이 동시에 작업할 때 학교 공동본을 합치는 3자 병합.
// ancestor = 내가 마지막으로 받아오거나 반영한 학교 공동본, mine = 지금 내 화면, theirs = 방금 읽은 학교 공동본.
// 항목(지필 시험·수행 파일·설정 키·학생별 보정값) 단위로 비교해서
// 학생 성적은 시험별로 병합하고, 같은 점수를 다르게 바꾼 경우에는 반드시 교사가 선택합니다.
// 그래서 A 선생님이 1~4반 수행, B 선생님이 5~8반 수행을 올려도 서로 지워지지 않습니다.

export const WORKSPACE_PARTS = ["written", "performance", "settings", "tieScores", "studentOverrides"];

const same = (a, b) => {
  if (a === b) return true;
  try { return JSON.stringify(a) === JSON.stringify(b); } catch { return false; }
};

const stamp = value => {
  const raw = value?.updatedAt || value?.uploadedAt || "";
  const time = Date.parse(raw);
  return Number.isFinite(time) ? time : 0;
};

function pick(a, m, t, conflicts, key) {
  if (same(m, t)) return m;
  if (same(m, a)) return t;
  if (same(t, a)) return m;
  conflicts.push(key);
  return stamp(t) > stamp(m) ? t : m;
}

function mergeMap(a = {}, m = {}, t = {}, conflicts, prefix) {
  const out = {};
  const keys = new Set([...Object.keys(a || {}), ...Object.keys(m || {}), ...Object.keys(t || {})]);
  for (const key of keys) {
    const value = pick(a?.[key], m?.[key], t?.[key], conflicts, `${prefix}:${key}`);
    if (value !== undefined) out[key] = value;
  }
  return out;
}

const byId = list => Object.fromEntries((Array.isArray(list) ? list : []).filter(item => item?.id).map(item => [item.id, item]));

// 실제 점수가 0점이거나 결시여도 학생 행이다. 영역별 수행도 화면에 쓰는 students를 기준으로 본다.
const fileHasRows = file => !!file?.students && typeof file.students === "object" &&
  Object.values(file.students).some(row => row != null);
const fileLists = ["written", "performance"];

export function hasStudentRows(item) {
  return fileLists.some(key => Array.isArray(item?.[key]) && item[key].some(fileHasRows));
}

// 저장 직전과 재시도 때마다 최신 공동본과 대조한다. 일부 파일을 명시적으로 삭제한 경우와
// 파일은 그대로인데 학생 행만 사라진 임시본을 구분한다.
export function wouldBlankScores(mine, school) {
  if (!hasStudentRows(school)) return false;
  if (!hasStudentRows(mine)) return true;
  return fileLists.some(key => {
    const own = byId(mine[key]);
    return Array.isArray(school[key]) && school[key].some(file =>
      file?.id && own[file.id] && !fileHasRows(own[file.id]) && fileHasRows(file));
  });
}

function mergeList(a, m, t, conflicts, prefix) {
  const mine = byId(m), school = byId(t);
  const merged = mergeMap(byId(a), mine, school, conflicts, prefix);
  // 같은 시험 파일에서 학생이 없는 쪽이 더 최신이어도 학생이 있는 파일 전체를 보존한다.
  // 한쪽에 파일 자체가 없으면 기존 삭제·추가 규칙을 따른다.
  for (const id of Object.keys(mine)) {
    if (!school[id]) continue;
    const ownRows = fileHasRows(mine[id]);
    if (ownRows !== fileHasRows(school[id])) merged[id] = ownRows ? mine[id] : school[id];
  }
  // 순서: 내 화면 순서 → 새로 생긴 것(상대 순서)
  const order = [...(m || []).map(item => item?.id), ...(t || []).map(item => item?.id)].filter(Boolean);
  return [...new Set(order)].filter(id => merged[id]).map(id => merged[id]);
}

export function workspacePayload(item) {
  return {
    written: Array.isArray(item?.written) ? item.written : [],
    performance: Array.isArray(item?.performance) ? item.performance : [],
    settings: item?.settings || {},
    tieScores: item?.tieScores || {},
    studentOverrides: item?.studentOverrides || {},
  };
}

export function samePayload(a, b) {
  return same(workspacePayload(a), workspacePayload(b));
}

// 추정분할 컷(manualCuts)은 고친 시각(manualCutsAt)이 있으면 더 최근에 고친 쪽을 써요.
// 예전엔 컷을 넣은 뒤 옛 공동본·옛 임시본과 합쳐지면서 컷이 기본값·빈칸으로 되돌아가는 일이 있었어요.
const cutTime = settings => { const time = Date.parse(settings?.manualCutsAt || ""); return Number.isFinite(time) ? time : 0; };
export function mergeCuts(merged, mine = {}, theirs = {}) {
  const tm = cutTime(mine), tt = cutTime(theirs);
  if (!tm && !tt) return merged;
  const newer = tt > tm ? theirs : mine;
  return { ...merged, manualCuts: newer.manualCuts, manualCutsAt: newer.manualCutsAt };
}

// 인정점 표시와 해당 지필 점수는 한 쌍이다. 삭제와 수정이 충돌해도 시간을 기준으로 버리지 않는다.
const SCORE_MAPS = ["writtenScores", "recognized", "areaScores"];
const META = ["updatedAt", "updatedBy"];
const keysOf = (...values) => [...new Set(values.flatMap(v => Object.keys(v || {})))];
const setOrDelete = (target, key, value) => {
  if (value === undefined) delete target[key];
  else target[key] = value;
};

export function mergeScoreEdits(base = {}, own = {}, remote = {}, decisions = {}) {
  const merged = {}, issues = [];
  for (const sid of keysOf(base, own, remote)) {
    const a = base[sid], m = own[sid], t = remote[sid];
    const select = (kind, id, before, mine, theirs) => {
      if (same(mine, theirs) || same(before, theirs)) return mine;
      if (same(before, mine)) return theirs;
      const key = JSON.stringify([sid, kind, id]);
      if (decisions[key] === "school") return theirs;
      if (decisions[key] !== "mine") issues.push({ sid, key, kind, id, mine, theirs });
      return mine;
    };
    if (!m || !t) {
      setOrDelete(merged, sid, select("student", "", a, m, t));
      continue;
    }
    if (same(m, t) || same(a, t)) { merged[sid] = m; continue; }
    if (same(a, m)) { merged[sid] = t; continue; }
    const next = { ...(stamp(t) > stamp(m) ? t : m) };
    const status = v => [v?.enrollmentStatus, v?.excludeScope];
    const [enrollmentStatus, excludeScope] = select("status", "", status(a), status(m), status(t));
    setOrDelete(next, "enrollmentStatus", enrollmentStatus);
    setOrDelete(next, "excludeScope", excludeScope);
    for (const key of keysOf(a, m, t)) {
      if ([...SCORE_MAPS, ...META, "enrollmentStatus", "excludeScope"].includes(key)) continue;
      setOrDelete(next, key, select("field", key, a?.[key], m[key], t[key]));
    }
    const written = {}, area = {}, recognized = {};
    for (const id of keysOf(...[a, m, t].flatMap(v => [v?.writtenScores, v?.recognized]))) {
      // undefined(원본 사용), null(미입력), 0(실제 0점)은 서로 다른 값이다.
      const cell = v => ({ score: v?.writtenScores?.[id], recognized: !!v?.recognized?.[id] });
      const result = select("written", id, cell(a), cell(m), cell(t));
      setOrDelete(written, id, result.score);
      if (result.recognized) recognized[id] = true;
    }
    for (const id of keysOf(a?.areaScores, m.areaScores, t.areaScores)) {
      setOrDelete(area, id, select("area", id, a?.areaScores?.[id], m.areaScores?.[id], t.areaScores?.[id]));
    }
    merged[sid] = { ...next, writtenScores: written, recognized, areaScores: area };
  }
  return { merged, issues };
}

export function mergeWorkspacePayload(ancestor, mine, theirs, decisions) {
  const conflicts = [];
  const a = workspacePayload(ancestor || {});
  const m = workspacePayload(mine || {});
  const t = workspacePayload(theirs || {});
  const scores = mergeScoreEdits(a.studentOverrides, m.studentOverrides, t.studentOverrides, decisions);
  const merged = {
    written: mergeList(a.written, m.written, t.written, conflicts, "written"),
    performance: mergeList(a.performance, m.performance, t.performance, conflicts, "performance"),
    settings: mergeCuts(mergeMap(a.settings, m.settings, t.settings, conflicts, "settings"), m.settings, t.settings),
    tieScores: mergeMap(a.tieScores, m.tieScores, t.tieScores, conflicts, "tieScores"),
    studentOverrides: scores.merged,
  };
  return { merged, conflicts, scoreConflicts: scores.issues };
}

// 함께 작업 중 표시: presence[workspaceId] = { [editorId]: { name, at } } 에서 최근(2분) 활동만.
export function activeEditors(presence, workspaceId, selfId, now = Date.now(), windowMs = 120000) {
  return Object.entries(presence?.[workspaceId] || {})
    .filter(([id, info]) => id !== selfId && now - Date.parse(info?.at || 0) <= windowMs)
    .map(([id, info]) => ({ id, name: info?.name || "선생님", at: info?.at }));
}
