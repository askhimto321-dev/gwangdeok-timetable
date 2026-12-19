import { admin, secret } from "../lib/kdServer.mjs";
import { verifyJob } from "../lib/snapshotWorker.mjs";
import { runSnapshot } from "../lib/snapshot.mjs";
import { snapshotBundle } from "../lib/driveBundle.mjs";
import { connectDrive } from "../lib/driveConnection.mjs";
import { activeDriveSettings } from "../lib/driveWeb.mjs";
import { jobSecret, changeDriveJob, finishDriveJob } from "../lib/driveJobs.mjs";
import { sealBundle, unsealBundle, MAX_FILE } from "../../src/driveCodec.js";

async function workbook(bundle) {
  const [mod,{buildBackupWorkbook}]=await Promise.all([import("xlsx-js-style"),import("../../src/backupWorkbook.js")]);
  const XLSX=mod.default?.utils ? mod.default : mod;
  const wb=buildBackupWorkbook(XLSX,bundle);
  const bytes=Buffer.from(XLSX.write(wb,{bookType:"xlsx",type:"buffer",compression:true,cellStyles:true}));
  if (!bytes.length || bytes.length>MAX_FILE) throw new Error();
  return bytes;
}

export async function backupToDrive(db,job,cfg,{
  connect=connectDrive,copy=runSnapshot,collect=snapshotBundle,excelFile=workbook,
  signingKey=secret,request=fetch,googleRequest=fetch,
}={}) {
  const change=(from,patch)=>changeDriveJob(db,cfg,job,from,patch);
  const state=await change("queued",{state:"running",claimedAt:new Date().toISOString()});
  if (!state) return {skipped:true};
  let saved=false, count=0, snapId=state.last.snapId, result;
  const checkActive=async()=>{
    const current=await change("running",null);
    if (!current || (saved && current.excel!==true)) throw new Error();
  };
  // 토큰 갱신·폴더 조회·분할 업로드·재개 요청까지 각 전송 직전 같은 연결과 작업인지 확인한다.
  const send=async(...args)=>{
    await checkActive();
    return googleRequest(...args);
  };
  let error="개인 드라이브 연결과 전용 폴더의 공유 설정을 확인하세요.";
  try {
    const drive=await connect(cfg,send);
    await checkActive();
    const folder=await drive.check();
    if (folder.shared!==false) throw new Error();
    await checkActive();
    error="원본 스냅샷을 검증하지 못해 전송하지 않았습니다.";
    if (!job.scheduled) ({snapId}=await copy(db,{scheduled:false}));
    const bundle=await collect(db,snapId);
    if (!snapId || bundle.snapId!==snapId) throw new Error();
    const {year}=bundle;
    error="복구 파일을 만들지 못했습니다. 자료 크기와 복구 키를 확인하세요.";
    const bytes=Buffer.from(await sealBundle(bundle,cfg.key));
    await checkActive();
    error="드라이브에 복구 파일이 온전히 저장됐는지 확인하지 못했습니다. 공유 설정과 용량을 확인하세요.";
    const file=await drive.upload({year,snapId,bytes,kind:"backup"});
    // 업로드 응답만으로 성공 처리하지 않는다. 실제 복구 경로로 다시 열고 원본과 대조한다.
    await checkActive();
    const stored=await drive.read({year,id:file.id,snapId});
    const reopened=await unsealBundle(stored,cfg.key);
    if (JSON.stringify(reopened.bundle)!==JSON.stringify(bundle)) throw new Error();
    saved=true;
    count=bundle.count;
    if (state.excel===true) {
      error="암호화한 복구 파일은 확인했습니다. Excel 사본은 저장 여부를 확인하지 못했습니다.";
      await checkActive();
      const sheet=await excelFile(bundle);
      await checkActive();
      await drive.upload({year,snapId,bytes:sheet,kind:"excel"});
    }
    result={state:"complete",count,snapId};
  } catch {
    result={state:saved ? "partial" : "failed",count,snapId:snapId||null,error};
  }
  const finished=await finishDriveJob(db,cfg,job,result,{signingKey,request});
  return finished ? result : {skipped:true};
}

export default async req=>{
  if (req.method!=="POST") return;
  try {
    const job=verifyJob(await req.json().catch(()=>null),jobSecret(secret()));
    if (!job) return;
    const {db}=admin();
    const cfg=await activeDriveSettings(db);
    if (cfg.configured) await backupToDrive(db,job,cfg);
  } catch { console.error("drive backup state unavailable"); }
};
export const config={background:true};
