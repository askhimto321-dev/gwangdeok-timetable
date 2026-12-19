import { randomUUID } from "node:crypto";
import { HttpError } from "./kdServer.mjs";
import { issueJob } from "./snapshotWorker.mjs";
import { jobActive } from "../../src/snapshotSchedule.js";

const destination="https://kdtime.netlify.app/.netlify/functions/drive-backup-background";
const configRef=db=>db.collection("kd_auth").doc("drive_backup_v1");
export const jobSecret=key=>"kdtime-drive-v1\n"+key;
export const getDriveState=async db=>(await configRef(db).get()).data() || {};
export const isEnabled=(state,settings)=>settings.configured && state.enabled===true && state.binding===settings.binding;

export function driveStatus(state,settings) {
  const {configured,missing}=settings, enabled=isEnabled(state,settings);
  const last = enabled && state.last;
  const stale=last && ["running","queued"].includes(last.state) && !jobActive(last,Date.now());
  return {configured,missing,enabled,mode:configured ? "personal" : "",
    automatic:enabled && state.automatic===true,excel:enabled && state.excel===true,
    folderName:enabled ? state.folderName : "",
    last:last ? {state:stale ? "failed" : last.state,at:last.at,count:last.count||0,
      error:stale ? "완료 여부를 확인하지 못했습니다. 백업 목록을 확인하세요." : last.error||""} : null};
}

export async function configureDrive(db,settings,body,connect) {
  const {enabled,automatic,excel,authorized}=body;
  if (typeof enabled!=="boolean" || (enabled && (!settings.configured || authorized!==true ||
      typeof automatic!=="boolean" || typeof excel!=="boolean"))) throw new HttpError(400,"드라이브 설정과 개인 계정 보관 승인을 확인하세요.");
  const folder=enabled && await (await connect(settings)).check();
  if (enabled && (!folder?.name || folder.shared!==false)) throw new HttpError(409,"비공개 내 드라이브 폴더를 확인하세요.");
  const ref=configRef(db);
  return db.runTransaction(async tx=>{
    const old=(await tx.get(ref)).data()||{};
    if (enabled && isEnabled(old,settings) && jobActive(old.last,Date.now()))
      throw new HttpError(409,"현재 백업이 끝난 뒤 설정을 변경하세요.");
    const next=enabled ? {enabled,automatic,excel,folderName:folder.name,binding:settings.binding,
      authorizedAt:new Date().toISOString(),last:isEnabled(old,settings) ? old.last||null : null} : {enabled:false};
    tx.set(ref,next);
    return driveStatus(next,settings);
  });
}

// 서버 전용 작업을 한 번만 가져간다. 재요청·중복 호출·설정 해제 시 예전 작업은 쓸 수 없다.
export async function changeDriveJob(db,settings,job,from,changes) {
  const ref=configRef(db);
  return db.runTransaction(async tx=>{
    const state=(await tx.get(ref)).data()||{};
    const last=state.last;
    if (!isEnabled(state,settings) || last?.state!==from || last.token!==job.token ||
      last.started!==job.started || last.scheduled!==job.scheduled) return null;
    if (changes) {
      state.last={...last,...changes,at:new Date().toISOString()};
      tx.set(ref,state);
    }
    return state;
  });
}

export async function queueDrive(db,settings,key,{snapId=null,request=fetch}={}) {
  if (!settings.configured) return {queued:false};
  const scheduled=snapId!==null;
  const ref=configRef(db);
  const job=await db.runTransaction(async tx=>{
    const state=(await tx.get(ref)).data()||{};
    if (!isEnabled(state,settings) || (scheduled && (!snapId || state.automatic!==true))) return null;
    if (jobActive(state.last,Date.now())) {
      if (scheduled) return null;
      throw new HttpError(409,"드라이브 백업이 이미 진행 중입니다.");
    }
    if (scheduled && state.last?.snapId===snapId && state.last.state==="complete") return null;
    const started=new Date().toISOString();
    const run={token:randomUUID(),scheduled,started,at:started,state:"queued",snapId};
    tx.set(ref,{...state,last:run});
    return run;
  });
  if (!job) return {queued:false};
  try {
    const res=await request(destination,{method:"POST",redirect:"error",signal:AbortSignal.timeout(9000),
      headers:{"content-type":"application/json"},body:JSON.stringify(issueJob(job,jobSecret(key)))});
    if (res.status===202) return {queued:true};
  } catch { /* 작업 번호와 오류 본문을 기록하지 않는다. */ }
  const error="드라이브 백업을 접수하지 못했습니다. 다시 시도하세요.";
  await changeDriveJob(db,settings,job,"queued",{state:"failed",error});
  throw new HttpError(503,error);
}
