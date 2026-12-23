// 비교 기준은 서버 문서가 아닌 브라우저 초안에만 보관한다.
// 저장 시에는 트랜잭션이 돌려준 최신 문서와 처음 편집한 값, 내 초안을 대조한다.
const same = (a, b) => a === b || JSON.stringify(a) === JSON.stringify(b);
const listField = path => path === "acts" ? "activities" : path === "files" ? "files" : null;
const parts = path => {
  const [, sid, ...fields] = path.split("|");
  return [sid, fields.join("|")];
};

export function recordValue(doc, path) {
  const list = listField(path);
  if (list) return doc?.[list] || [];
  const [sid, field] = parts(path);
  return doc?.students?.[sid]?.[field]?.t ?? "";
}

// 활동·첨부는 지우지 않고 숨김으로 표시하는 기존 형식을 유지한다.
// 순서는 양쪽에 남은 기존 항목끼리만 비교하고 새 항목은 ID로 합친다.
function mergeList(base, mine, shared, choose) {
  const before = new Map(base.map(item => [item.id, item]));
  const local = new Map(mine.map(item => [item.id, item]));
  const remote = new Map(shared.map(item => [item.id, item]));
  const common = arr => arr.filter(item => before.has(item.id) && local.has(item.id) && remote.has(item.id)).map(item => item.id);
  const order = choose(common(base), common(mine), common(shared));
  const ids = [...new Set([...order, ...remote.keys(), ...local.keys()])];
  return ids.flatMap(id => {
    const old = before.get(id), draft = local.get(id), latest = remote.get(id);
    if (!draft) return latest ? [latest] : [];
    if (!latest) {
      // 복원 등으로 사라진 항목은 사용자가 직접 확인하기 전에는 되살리지 않는다.
      const item = old ? choose(old, draft, undefined) : draft;
      return item ? [item] : [];
    }
    if (!old) return [choose(undefined, draft, latest)];
    const item = { ...latest };
    for (const field of Object.keys(draft)) {
      const picked = choose(old[field], draft[field], latest[field]);
      if (picked !== undefined) item[field] = picked;
    }
    return [item];
  });
}

function resolvePath(doc, path, entry, preferShared) {
  const remote = recordValue(doc, path);
  let conflict = false;
  function choose(base, local, server) {
    if (same(local, server)) return server;
    if (same(local, base)) return server;
    if (same(server, base)) return local;
    conflict = true;
    return preferShared ? server : local;
  }
  const list = listField(path);
  let value;
  if (entry.base === undefined) {
    // 이전 버전 초안에는 기준값이 없다. 날짜만으로 덮어쓰지 않는다.
    conflict = !same(entry.value, remote);
    if (preferShared) value = remote;
    else if (list) {
      const ids = new Set(entry.value.map(item => item.id));
      value = [...entry.value, ...remote.filter(item => !ids.has(item.id))];
    } else value = entry.value;
  } else {
    value = list ? mergeList(entry.base, entry.value, remote, choose) : choose(entry.base, entry.value, remote);
  }
  return { conflict, value, remote };
}

export function recordConflicts(doc, pending) {
  const conflicts = [];
  for (const [path, entry] of Object.entries(pending)) {
    const ours = resolvePath(doc, path, entry, false);
    if (ours.conflict) conflicts.push({
      path, local: ours.value, shared: resolvePath(doc, path, entry, true).value,
      base: ours.remote, legacy: entry.base === undefined,
    });
  }
  return conflicts;
}

export function applyPending(doc, pending, by, { preview = false } = {}) {
  const next = { ...doc, students: { ...doc?.students } };
  let changed = false;
  for (const [path, entry] of Object.entries(pending)) {
    const { conflict, value, remote } = resolvePath(doc, path, entry, false);
    if (conflict && !preview) {
      const error = new Error("생기부 변경 내용을 비교한 뒤 저장하세요.");
      error.recordConflict = true;
      throw error;
    }
    if (same(value, remote)) continue; // 응답 유실 후 재시도에서도 수정자와 시각은 유지
    changed = true;
    const list = listField(path);
    if (list) next[list] = value;
    else {
      const [sid, field] = parts(path);
      next.students[sid] = { ...next.students[sid], [field]: { t: value, at: entry.at, by } };
    }
  }
  if (!changed) return doc;
  next.updatedAt = new Date().toISOString();
  return next;
}

// 저장 요청 직후 이어 쓴 글의 기준은 직전 전송값이다. 요청 중 다른 칸에
// 입력한 글은 새로 받은 서버값으로 기준을 바꾸지 않는다.
export function remainingDrafts(pending, sent) {
  const left = {};
  for (const [path, entry] of Object.entries(pending)) {
    if (sent[path] === entry) continue;
    left[path] = sent[path] ? { ...entry, base: sent[path].value } : entry;
  }
  return left;
}

export async function loadRecordBooks(books, load) {
  const results = await Promise.allSettled(books.map(async book => {
    const doc = await load(book);
    if (!doc || typeof doc !== "object" || Array.isArray(doc)) throw new Error("잘못된 생기부 문서");
    return { b: book, rd: { activities: doc.activities || [], textOf: (sid, field) => doc.students?.[sid]?.[field]?.t || "" }, list: book.students };
  }));
  const missing = books.filter((_, i) => results[i].status === "rejected");
  if (missing.length) throw new Error(missing.map(b => [b.subject, b.label].filter(Boolean).join(" ")).join(", ") + " 기록을 불러오지 못했습니다. 전체 출력을 중단했습니다. 다시 시도하세요.");
  return results.map(item => item.value);
}

// 필터를 직접 고를 때만 편집 대상을 맞춘다. 입력 중 필터에서 빠져도 작성 중인 학생을 유지한다.
export function studentForFilter(students, sid, matches, test) {
  const inList = s => matches(s) && test(s);
  return students.find(s => s.sid === sid && inList(s)) || students.find(inList);
}

// 기재 완료: 영역·활동이 여러 개여도 쓰기로 한 칸만 채우고 마칠 수 있다.
// 모두 쓴 학생은 저절로 완료이고, 한 글자도 없는 학생은 표시가 남아 있어도 완료로 세지 않는다.
// 취소는 빈칸이 아니라 "0"으로 남겨 '빈 칸 되살리기'가 이전 표시를 되돌리지 않게 한다.
export const DONE_FIELD = "done";
export function recordCompletion(textOf, sid, keys) {
  const written = keys.filter(key => String(textOf(sid, key) || "").trim()).length;
  const all = keys.length > 0 && written === keys.length;
  const marked = textOf(sid, DONE_FIELD) === "1";
  return { written, total: keys.length, all, marked, done: all || (marked && written > 0) };
}
