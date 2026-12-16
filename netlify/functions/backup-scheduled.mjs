// 한국 시각 12시·18시 기준. 매 점검 때 완료된 회차는 복사하지 않는다.
import { dispatchJob } from "../lib/snapshotWorker.mjs";
import { admin, secret } from "../lib/kdServer.mjs";
import { runScheduledSnapshot } from "../lib/scheduledSnapshot.mjs";

export default async () => {
  try {
    const { db } = admin();
    const result = await runScheduledSnapshot(db, { enqueue:(store,run)=>dispatchJob(store,run,secret()) });
    return new Response(JSON.stringify({ ok: true, ...result }), { headers: { "content-type": "application/json" } });
  } catch (error) {
    console.error("snapshot failed", error?.code || "snapshot_error");
    return new Response(JSON.stringify({ ok: false }), { status: 500, headers: { "content-type": "application/json" } });
  }
};
// UTC 03:00 · 09:00 = 한국 12:00 · 18:00
export const config = { schedule: "*/5 * * * *" };
