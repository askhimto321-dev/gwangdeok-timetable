import { normalizeTask } from "./handover.js";
import { mergeLatest, sameValue } from "./sharedSave.js";

export const taskFields = {
  summary: "업무 요약", must: "꼭 알아둘 것", changes: "달라진 점 · 내년 제안",
  steps: "타임라인", links: "링크", files: "첨부 파일",
};

// 트랜잭션 재시도 때마다 처음 읽은 내용, 편집본, 최신본을 비교합니다.
// 본문 저장은 코멘트와 내가 건드리지 않은 항목에 영향을 주지 않습니다.
export function handoverUpdate(base, draft, latest) {
  const merged = { ...latest };
  const conflicts = {};
  for (const field of Object.keys(taskFields)) {
    const before = base[field], mine = draft[field], theirs = latest[field];
    try {
      if (Array.isArray(before) && !sameValue(before, mine) && !sameValue(before, theirs)
          && !sameValue(mine, theirs)) {
        // mergeLatest는 최신 순서를 유지하므로, 내 순서 변경이 사라질 때는 직접 선택합니다.
        const currentIds = new Set(mine.map(x => x.id));
        const baseIds = new Set(before.map(x => x.id));
        const originalOrder = before.filter(x => currentIds.has(x.id)).map(x => x.id);
        if (!sameValue(originalOrder, mine.filter(x => baseIds.has(x.id)).map(x => x.id))) {
          throw new Error("순서가 바뀌었습니다.");
        }
      }
      merged[field] = mergeLatest(before, mine, theirs);
    } catch {
      merged[field] = mine;
      conflicts[field] = theirs;
    }
  }
  return { merged, conflicts: Object.keys(conflicts).length ? conflicts : null };
}

// 같은 창의 자동 저장은 한 번에 하나만 실행합니다. 저장 중의 입력은 서버 응답 위에 다시 반영합니다.
export function createTaskEditor({ initial, write, onSaved, onError }) {
  let base = initial;
  let task = initial;
  let state = "idle";
  let conflicts = null;
  let inFlight = null;
  let listener;
  const publish = next => { state = next; listener?.({ task, state, conflicts }); };
  const dirty = () => ["dirty", "saving", "conflict", "failed"].includes(state);
  const flush = async () => {
    while (dirty()) {
      if (conflicts) return false;
      const sent = task;
      publish("saving");
      let collision;
      let saved;
      try {
        saved = await write(current => {
          const result = handoverUpdate(base, sent, normalizeTask(current));
          collision = result.conflicts;
          if (collision) throw new Error("같은 항목을 다른 교사가 수정했습니다. 두 내용을 비교해 주세요.");
          return result.merged;
        });
        if (!saved) throw new Error("저장을 확인할 수 없습니다.");
      } catch (error) {
        conflicts = collision || null;
        publish(conflicts ? "conflict" : "failed");
        onError(error);
        return false;
      }
      base = normalizeTask(saved);
      const next = handoverUpdate(sent, task, base);
      // 별도의 코멘트 저장 결과가 먼저 도착했다면 최신 코멘트를 유지합니다.
      if (sent.comments !== task.comments) next.merged.comments = task.comments;
      task = next.merged;
      conflicts = next.conflicts;
      const changed = Object.keys(taskFields).some(k => !sameValue(base[k], task[k]));
      publish(conflicts ? "conflict" : changed ? "dirty" : "saved");
      onSaved(base);
    }
    return true;
  };
  return {
    subscribe(fn) { listener = fn; publish(state); return () => { if (listener === fn) listener = null; }; },
    dirty,
    edit(fn) { task = fn(task); publish(conflicts ? "conflict" : "dirty"); },
    comments(list) { task = { ...task, comments: list }; publish(state); },
    resolve(field, mine) {
      if (!conflicts || !Object.hasOwn(conflicts, field)) return;
      const { [field]: remote, ...rest } = conflicts;
      base = { ...base, [field]: remote };
      if (!mine) task = { ...task, [field]: remote };
      conflicts = Object.keys(rest).length ? rest : null;
      publish(conflicts ? "conflict" : "dirty");
    },
    save() {
      if (!inFlight) inFlight = flush().finally(() => { inFlight = null; });
      return inFlight;
    },
  };
}
