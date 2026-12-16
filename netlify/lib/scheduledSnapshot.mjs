import { randomUUID } from "node:crypto";
import { runSnapshot, snapshotIndex } from "./snapshot.mjs";
import { snapshotWindow, SNAP_RUN_KEY, SNAP_ATTEMPTS, SNAP_INTERVAL } from "../../src/snapshotSchedule.js";

const unpack = doc => doc.exists ? JSON.parse(doc.data().value) : null;
const encode = (run, at) => ({ value: JSON.stringify(run), updatedAt: at, chunked: false });

// 직전 예약부터 지금까지의 최신 상태를 한 번 보관한다. 과거 시각으로 소급해서 저장하지 않는다.
export async function runScheduledSnapshot(db, { now = new Date(), copy = runSnapshot } = {}) {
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
    const tries = same ? last.tries : 0;
    if (tries >= SNAP_ATTEMPTS || (same && +now - Date.parse(last.started) < SNAP_INTERVAL - 15000)) return null;
    const run = { slot, started, token, tries:tries + 1, state:"running" };
    tx.set(ref, encode(run, started));
    return run;
  });
  if (!claim) return { skipped:true };

  async function finish(state, cleanupWarning = false) {
    await db.runTransaction(async tx => {
      if (unpack(await tx.get(ref))?.token !== token) return;
      tx.set(ref, encode({ slot, started, tries:claim.tries, state, cleanupWarning }, new Date().toISOString()));
    });
  }
  let result;
  try {
    result = await copy(db, { scheduled:true, now });
  } catch (err) {
    await finish("failed");
    throw err;
  }
  await finish("complete", !!result.cleanupWarning);
  return result;
}
