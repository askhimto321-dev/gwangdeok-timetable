import { closeLastYear } from "../lib/annualClose.mjs";
import { admin, secret } from "../lib/kdServer.mjs";
import { executeJob, verifyJob } from "../lib/snapshotWorker.mjs";

export default async req => {
  if (req.method!=="POST") return;
  const job=verifyJob(await req.json().catch(()=>null),secret());
  if (!job) return;
  try {
    const { db } = admin();
    const result = await executeJob(db,job);
    if (job.scheduled && !result.skipped) {
      await closeLastYear(db).catch(() => console.error("year archive pending"));
    }
  } catch (err) {
    // 재시도는 예약 함수가 회차의 상태를 확인한 뒤 결정한다.
    console.error("snapshot worker failed",err?.code || "copy_failed");
  }
};
export const config = { background:true };
