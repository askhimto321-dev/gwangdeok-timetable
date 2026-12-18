// 저장 대기 건은 기기에 우선 기록한다. 기기 쓰기가 실패한 동안에는 메모리 사본이 최신이다.
// 화면을 바꿔도 실패한 건을 유지하되 다른 계정의 도장부에 섞지 않는다.
const volatile = new Map();
const onLeave = event => { event.preventDefault(); event.returnValue = ""; };
const warnOnLeave = () => {
  if (typeof window === "undefined") return;
  if (Array.from(volatile.values()).some(ops => ops.length)) window.addEventListener("beforeunload", onLeave);
  else window.removeEventListener("beforeunload", onLeave);
};

export function stampQueue(owner, storage = () => localStorage) {
  const key = id => "kd_stamps_q__" + id;
  const memoryKey = id => JSON.stringify([owner, id]);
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
  return { read, write, acknowledge, inMemory };
}
