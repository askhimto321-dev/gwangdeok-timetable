import { randomUUID } from "node:crypto";
import { snapshotIndex } from "./snapshot.mjs";
import { snapshotWindow, SNAP_RUN_KEY, SNAP_ATTEMPTS, SNAP_INTERVAL, jobActive } from "../../src/snapshotSchedule.js";

import { unpack, encode, executeJob } from "./snapshotWorker.mjs";

// 직전 예약부터 지금까지의 최신 상태를 한 번 보관한다. 과거 시각으로 소급해서 저장하지 않는다.
export async function runScheduledSnapshot(db, { now = new Date(), copy, enqueue } = {}) {
  const col = db.collection("kd_timetable_kv");
  const ref = col.doc(SNAP_RUN_KEY);
  const index = col.doc("__snapindex__v2");
  const { due } = snapshotWindow(+now);
  const slot = new Date(due).toISOString();
  const started = now.toISOString();
  const token = randomUUID();
  const claim = await db.runTransaction(async tx => {
    const last = unpack(await tx.get(ref));
    if (Date.parse(last?.slot) > due) return null;
    const same = last?.slot === slot;
    if (same && last.state === "complete") return null;
    // 예약본이 목록에 올라간 직후 함수가 중단됐더라도 이중 복사하지 않는다.
    const saved = snapshotIndex(await tx.get(index)).find(row => row.scheduled === true && Date.parse(row.at) >= due);
    if (saved) {
      tx.set(ref, encode({ slot, started:saved.at, state:"complete", tries:same ? last.tries : 1 }, started));
      return null;
    }
    // 구버전 동기 실행이 중단된 회차는 백그라운드 전환 후 한 번 다시 시작한다.
    const tries = same && last.worker ? last.tries : 0;
    if (same && jobActive(last,+now)) return null;
    if (tries >= SNAP_ATTEMPTS || (same && +now - Date.parse(last.started) < SNAP_INTERVAL - 15000)) return null;
    const run = { slot, started, token, tries:tries + 1, state:"queued", scheduled:true, worker:true };
    tx.set(ref, encode(run, started));
    return run;
  });
  if (!claim) return { skipped:true };

  return enqueue ? enqueue(db,claim) : executeJob(db,claim,copy,now);
}
