import { randomUUID, createHmac, timingSafeEqual } from "node:crypto";
import { runSnapshot, snapshotIndex } from "./snapshot.mjs";
import { SNAP_RUN_KEY, MANUAL_RUN_KEY, SNAP_INTERVAL, jobActive } from "../../src/snapshotSchedule.js";

// 복사본과 학생 자료는 요청에 담지 않는다. 서버가 서명한 일회성 작업 번호만 전달한다.
const destination = "https://kdtime.netlify.app/.netlify/functions/snapshot-background";
const signature = (payload, key) => createHmac("sha256", key).update("kd-snapshot-v1\n"+payload).digest("hex");
export function issueJob(run, key) {
  const payload = JSON.stringify({ token:run.token, scheduled:run.scheduled, started:run.started });
  return { payload, mac:signature(payload,key) };
}
export function verifyJob(body, key, now=Date.now()) {
  if (typeof body?.payload !== "string" || body.payload.length > 300 || !/^[a-f0-9]{64}$/.test(body?.mac || "")) return null;
  if (!timingSafeEqual(Buffer.from(signature(body.payload,key)),Buffer.from(body.mac))) return null;
  const job=JSON.parse(body.payload);
  const age=now-Date.parse(job.started);
  return typeof job.scheduled==="boolean" && job.token && age>=-30000 && age<SNAP_INTERVAL ? job : null;
}
export const encode = (run, at) => ({ value:JSON.stringify(run), updatedAt:at, chunked:false });
export const unpack = doc => doc.exists ? JSON.parse(doc.data().value) : null;
const runRef = (db,scheduled) => db.collection("kd_timetable_kv").doc(scheduled ? SNAP_RUN_KEY : MANUAL_RUN_KEY);
async function transition(db, job, state, changes) {
  const ref = runRef(db,job.scheduled);
  return db.runTransaction(async tx => {
    const prev = unpack(await tx.get(ref));
    if (prev?.token!==job.token || prev.state!==state || prev.started!==job.started) return false;
    tx.set(ref,encode({...prev,...changes},new Date().toISOString()));
    return true;
  });
}
export async function executeJob(db, job, copy=runSnapshot, startedAt) {
  const acquired = await transition(db,job,"queued",{state:"running",stage:"reading",claimedAt:new Date().toISOString()});
  if (!acquired) return { skipped:true };
  const onProgress = async stage => {
    if (stage !== "reading") await transition(db,job,"running",{stage}).catch(()=>{});
  };
  let result;
  try {
    // 대기열에 들어간 뒤 학년도가 바뀔 수 있다. 회차는 실제 복사를 시작한 시각으로 기록한다.
    result=await copy(db,{scheduled:job.scheduled,now:startedAt ?? new Date(),onProgress});
  } catch (err) {
    await transition(db,job,"running",{state:"failed"});
    throw err;
  }
  await transition(db,job,"running",{state:"complete",stage:"complete",snapId:result.snapId||"",cleanupWarning:!!result.cleanupWarning});
  return result;
}
export async function dispatchJob(db, run, key, request=fetch) {
  try {
    const result=await request(destination,{
      method:"POST",redirect:"error",signal:AbortSignal.timeout(9000),
      headers:{"content-type":"application/json"},body:JSON.stringify(issueJob(run,key)),
    });
    if (result.status!==202) throw new Error("백업 작업 접수 실패");
    return {queued:true,token:run.token};
  } catch (err) {
    await transition(db,run,"queued",{state:"failed",stage:"dispatch"});
    throw err;
  }
}

export async function requestManualSnapshot(db, key, now=new Date(), request=fetch) {
  const ref = runRef(db,false);
  const claim=await db.runTransaction(async tx=>{
    const prev=unpack(await tx.get(ref));
    if (jobActive(prev,+now)) return {token:prev.token,existing:true};
    snapshotIndex(await tx.get(db.collection("kd_timetable_kv").doc("__snapindex__v2")));
    const run={scheduled:false,started:now.toISOString(),token:randomUUID(),state:"queued"};
    tx.set(ref,encode(run,run.started));
    return run;
  });
  if (claim.existing) return {queued:true,token:claim.token};
  return dispatchJob(db,claim,key,request);
}
