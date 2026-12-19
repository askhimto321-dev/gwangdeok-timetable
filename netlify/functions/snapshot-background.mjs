import { queueDrive } from "../lib/driveJobs.mjs";
import { activeDriveSettings } from "../lib/driveWeb.mjs";
import { closeLastYear } from "../lib/annualClose.mjs";
import { admin, secret } from "../lib/kdServer.mjs";
import { executeJob, verifyJob } from "../lib/snapshotWorker.mjs";

// 연결 정보 조회나 접수가 지연·실패해도 원본 백업과 학년도 마감은 독립적으로 처리한다.
export async function afterScheduledSnapshot(db,snapId,{
  settings=activeDriveSettings,queue=queueDrive,signingKey=secret,close=closeLastYear,
}={}) {
  const drive=async()=>{
    if (snapId) await queue(db,await settings(db),signingKey(),{snapId});
  };
  const [sent,closed]=await Promise.allSettled([drive(),Promise.resolve().then(()=>close(db))]);
  if (sent.status==="rejected") console.error("drive backup dispatch pending");
  if (closed.status==="rejected") console.error("year archive pending");
}

export default async req => {
  if (req.method!=="POST") return;
  const job=verifyJob(await req.json().catch(()=>null),secret());
  if (!job) return;
  try {
    const { db } = admin();
    const result = await executeJob(db,job);
    if (job.scheduled && !result.skipped) await afterScheduledSnapshot(db,result.snapId);
  } catch (err) {
    // 재시도는 예약 함수가 회차의 상태를 확인한 뒤 결정한다.
    console.error("snapshot worker failed",err?.code || "copy_failed");
  }
};
export const config = { background:true };
