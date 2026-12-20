import { sameValue } from "./sharedSave.js";

// 관심 대학을 연달아 선택하면 같은 창의 저장은 순서대로 처리합니다.
// 구독이 없는 학생 화면에는 모든 저장 결과가 반영되어야 합니다.
export function createAdmissionSync() {
  let pending;
  const versions = { admissionFavorites: 0, admissionCounseling: 0 };
  return {
    observed(name) { versions[name]++; },
    async save(patch, write) {
      const run = async () => {
        const start = { ...versions };
        const { failed, saved } = await write();
        const visible = { ...saved };
        for (const name of Object.keys(versions)) {
          if (versions[name] !== start[name]) delete visible[name];
        }
        return { failed, saved: visible };
      };
      if (!patch.admissionFavorites) return run();
      const saving = pending ? pending.then(run, run) : run();
      pending = saving;
      try { return await saving; }
      finally { if (pending === saving) pending = null; }
    },
  };
}

export function newConsultationId() {
  return "consult_" + (globalThis.crypto?.randomUUID?.() ||
    [Date.now().toString(36), Math.random().toString(36).slice(2), Math.random().toString(36).slice(2)].join("_"));
}

export function addConsultation(all, sid, note) {
  const list = all?.[sid] || [];
  const existing = list.find(item => item.id === note.id);
  if (existing) {
    if (sameValue(existing, note)) return all;
    throw new Error("상담 번호가 겹쳤습니다. 다시 저장해 주세요.");
  }
  return { ...all, [sid]: [note, ...list] };
}

// 예전 기록은 같은 밀리초에 같은 id를 받았습니다. 선택한 내용과 일치하는 한 건만 지웁니다.
export function removeConsultation(all, sid, target) {
  const list = all?.[sid] || [];
  const matches = list.filter(note => note.id === target.id && sameValue(note, target));
  if (matches.length !== 1) throw new Error("삭제할 상담 기록을 구분할 수 없습니다. 최신 기록을 다시 확인해 주세요.");
  const index = list.indexOf(matches[0]);
  const next = { ...all, [sid]: [...list.slice(0, index), ...list.slice(index + 1)] };
  const unused = new Set((target.attachments || []).map(file => file.path || file.dataKey).filter(Boolean));
  if (unused.size) {
    for (const items of Object.values(next)) {
      for (const note of items || []) {
        for (const file of note.attachments || []) unused.delete(file.path || file.dataKey);
      }
    }
  }
  return { next, unused: [...unused] };
}

export function changeFavorite(all, sid, entry, before, itemKey) {
  const list = all?.[sid] || [];
  const matches = item => itemKey(item) === entry.id;
  const current = list.filter(matches);
  if (!before.length) {
    // 두 교사가 같은 대학을 담아도 먼저 기록된 출처와 추가 시각을 남깁니다.
    if (current.length) return all;
    return { ...all, [sid]: [...list, entry] };
  }
  if (!current.length) return all;
  if (!sameValue(current, before)) throw new Error("다른 화면에서 관심 대학을 변경했습니다. 목록을 확인해 주세요.");
  return { ...all, [sid]: list.filter(item => !matches(item)) };
}
