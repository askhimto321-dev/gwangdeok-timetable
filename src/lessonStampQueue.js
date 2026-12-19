import { WORK_YEAR, localYearKey } from "./schoolYear.js";

// 저장 대기 건은 기기에 우선 기록한다. 기기 쓰기가 실패한 동안에는 메모리 사본이 최신이다.
// 화면을 바꿔도 실패한 건을 유지하되 다른 계정의 도장부에 섞지 않는다.
const volatile = new Map();
const onLeave = event => { event.preventDefault(); event.returnValue = ""; };
const warnOnLeave = () => {
  if (typeof window === "undefined") return;
  if (Array.from(volatile.values()).some(ops => ops.length)) window.addEventListener("beforeunload", onLeave);
  else window.removeEventListener("beforeunload", onLeave);
};

// 2026학년도에 기기에 남겨 둔 미전송 건은 종전 주소에서 그대로 읽는다.
// 이후에는 교사별로도 분리한다. 콜론을 포함한 아이디도 다른 교사의 접두어가 되지 않게 한다.
export function stampLocalPrefix(kind, owner, year = WORK_YEAR) {
  const legacy = `kd_stamps_${kind}__`;
  const scoped = localYearKey(legacy, year);
  return scoped === legacy ? legacy : `${scoped}${encodeURIComponent(String(owner))}:`;
}

export function stampQueue(owner, storage = () => localStorage, year = WORK_YEAR) {
  const prefix = stampLocalPrefix("q", owner, year);
  const key = id => prefix + id;
  const memoryKey = id => JSON.stringify([owner, key(id)]);
  const pendingIds = () => {
    try {
      return Object.keys(storage()).filter(k => k.startsWith(prefix) && k.length > prefix.length)
        .map(k => k.slice(prefix.length));
    } catch { return []; }
  };
  const inMemory = id => volatile.has(memoryKey(id));
  const read = id => {
    if (inMemory(id)) return volatile.get(memoryKey(id));
    try {
      const ops = JSON.parse(storage().getItem(key(id)) || "[]");
      return Array.isArray(ops) ? ops : [];
    } catch { return []; }
  };
  const write = (id, ops) => {
    const k = memoryKey(id);
    try {
      if (ops.length) storage().setItem(key(id), JSON.stringify(ops));
      else storage().removeItem(key(id));
      if (volatile.delete(k)) warnOnLeave();
      return true;
    } catch {
      volatile.set(k, ops);
      warnOnLeave();
      return false;
    }
  };
  // 전송하는 동안 더 찍은 도장을 지우지 않는다. 다른 탭에서 이미 처리한 묶음도 제외한다.
  const acknowledge = (id, batch) => {
    const current = read(id);
    if (JSON.stringify(current.slice(0, batch.length)) !== JSON.stringify(batch)) return current;
    const rest = current.slice(batch.length);
    write(id, rest);
    return rest;
  };
  return { read, write, acknowledge, inMemory, pendingIds };
}
