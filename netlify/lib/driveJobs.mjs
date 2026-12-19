import { randomUUID } from "node:crypto";
import { HttpError } from "./kdServer.mjs";
import { issueJob } from "./snapshotWorker.mjs";
import { jobActive } from "../../src/snapshotSchedule.js";

const destination="https://kdtime.netlify.app/.netlify/functions/drive-backup-background";
const configRef=db=>db.collection("kd_auth").doc("drive_backup_v1");
export const jobSecret=key=>"kdtime-drive-v1\n"+key;
export const getDriveState=async db=>(await configRef(db).get()).data() || {};
const sameMode=(state,settings)=>(state.web===true)===(settings.web===true);
export const isEnabled=(state,settings)=>settings.configured===true && state.enabled===true &&
  sameMode(state,settings) && !!settings.binding && state.binding===settings.binding;
const active=state=>jobActive(state.last,Date.now()) && (!state.last.scheduled || state.automatic===true);

export function driveStatus(state,settings) {
  const {configured,missing}=settings, enabled=isEnabled(state,settings);
  const last = enabled && state.last;
  const stale=last && ["running","queued"].includes(last.state) && !active(state);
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
    // 폴더 확인 도중 웹 연결을 해제하거나 새로 승인한 경우 이전 창에서 덮어쓰지 못한다.
    if (!sameMode(old,settings) || (settings.web===true && (!settings.binding || old.binding!==settings.binding)))
      throw new HttpError(409,"드라이브 연결이 변경됐습니다. 다시 확인하세요.");
    if (enabled && isEnabled(old,settings) && active(old))
      throw new HttpError(409,"현재 백업이 끝난 뒤 설정을 변경하세요.");
    const link=settings.web===true ? {web:true,binding:old.binding} : {};
    const next=enabled ? {...link,enabled,automatic,excel,folderName:folder.name,binding:settings.binding,
      authorizedAt:new Date().toISOString(),last:isEnabled(old,settings) ? old.last||null : null} : {...link,enabled:false};
    tx.set(ref,next);
    return driveStatus(next,settings);
  });
}

function createJob(snapId) {
  const started=new Date().toISOString();
  return {token:randomUUID(),scheduled:snapId!==null,started,at:started,state:"queued",snapId};
}

// 서버 전용 작업을 한 번만 가져간다. 재요청·중복 호출·설정 해제 시 예전 작업은 쓸 수 없다.
export async function changeDriveJob(db,settings,job,from,changes,advance=false) {
  const owns=state=>isEnabled(state,settings) && active(state) && state.last.state===from &&
    state.last.token===job.token && state.last.started===job.started && state.last.scheduled===job.scheduled;
  if (!changes) {
    const state=await getDriveState(db);
    return owns(state) ? state : null;
  }
  const ref=configRef(db);
  return db.runTransaction(async tx=>{
    const state=(await tx.get(ref)).data()||{};
    if (!owns(state)) return null;
    // 완료 처리와 대기 회차 인계를 한 번에 확정한다. 다음 작업은 별도 서명·유효시간을 쓴다.
    const {pendingSnapId}=state;
    if (advance) delete state.pendingSnapId;
    if (advance && pendingSnapId && state.automatic===true && pendingSnapId!==state.last.snapId) {
      state.last=createJob(pendingSnapId);
    } else {
      state.last={...state.last,...changes,at:new Date().toISOString()};
    }
    tx.set(ref,state);
    return state;
  });
}

const dispatchError="드라이브 백업을 접수하지 못했습니다. 다시 시도하세요.";
async function send(job,{signingKey,request}) {
  try {
    const res=await request(destination,{method:"POST",redirect:"error",signal:AbortSignal.timeout(9000),
      headers:{"content-type":"application/json"},body:JSON.stringify(issueJob(job,jobSecret(signingKey())))});
    return res.status===202;
  } catch { /* 작업 번호와 오류 본문을 기록하지 않는다. */ }
  return false;
}

async function dispatch(db,settings,job,options) {
  if (await send(job,options)) return true;
  // 접수 응답을 기다리던 중 예약이 들어온 경우에도 한 번만 넘긴다. 실패한 회차 자체는 반복하지 않는다.
  const failure={state:"failed",error:dispatchError};
  const state=await changeDriveJob(db,settings,job,"queued",failure,true);
  if (state?.last.state==="queued" && !await send(state.last,options))
    await changeDriveJob(db,settings,state.last,"queued",failure);
  return false;
}

export async function finishDriveJob(db,settings,job,result,options) {
  const state=await changeDriveJob(db,settings,job,"running",result,true);
  if (!state) return false;
  if (state.last.state==="queued") await dispatch(db,settings,state.last,options);
  return true;
}

export async function queueDrive(db,settings,key,{snapId=null,request=fetch}={}) {
  if (!settings.configured) return {queued:false};
  const scheduled=snapId!==null;
  const ref=configRef(db);
  const claim=await db.runTransaction(async tx=>{
    const state=(await tx.get(ref)).data()||{};
    if (!isEnabled(state,settings) || (scheduled && (!snapId || state.automatic!==true))) return null;
    if (active(state)) {
      if (!scheduled) throw new HttpError(409,"드라이브 백업이 이미 진행 중입니다.");
      if (state.last.snapId===snapId) return null;
      // 회차명은 한국 시각순이다. 중복 요청이나 늦게 도착한 과거 회차가 대기를 덮지 않는다.
      if (!state.pendingSnapId || state.pendingSnapId<snapId) tx.set(ref,{...state,pendingSnapId:snapId});
      return {pending:true};
    }
    if (scheduled && state.last?.snapId===snapId && state.last.state==="complete") return null;
    // 이전 작업이 시간 초과로 종료 처리를 못한 경우 다음 수동 작업 뒤에도 예약을 보존한다.
    const target=scheduled && state.pendingSnapId>snapId ? state.pendingSnapId : snapId;
    if (scheduled || state.automatic!==true) delete state.pendingSnapId;
    const job=createJob(target);
    tx.set(ref,{...state,last:job});
    return {job};
  });
  if (!claim) return {queued:false};
  if (claim.pending) return {queued:true,pending:true};
  if (await dispatch(db,settings,claim.job,{signingKey:()=>key,request})) return {queued:true};
  throw new HttpError(503,dispatchError);
}
