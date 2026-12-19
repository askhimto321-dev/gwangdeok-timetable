import { admin, secret } from "../lib/kdServer.mjs";
import { verifyJob } from "../lib/snapshotWorker.mjs";
import { runSnapshot } from "../lib/snapshot.mjs";
import { snapshotBundle } from "../lib/driveBundle.mjs";
import { driveSettings, connectDrive } from "../lib/driveConnection.mjs";
import { jobSecret, changeDriveJob } from "../lib/driveJobs.mjs";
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
}={}) {
  const change=(from,patch)=>changeDriveJob(db,cfg,job,from,patch);
  const state=await change("queued",{state:"running",claimedAt:new Date().toISOString()});
  if (!state) return {skipped:true};
  let saved=false, count=0, snapId=state.last.snapId;
  let error="개인 드라이브 연결과 전용 폴더의 공유 설정을 확인하세요.";
  try {
    const drive=await connect(cfg);
    const folder=await drive.check();
    if (folder.shared!==false) throw new Error();
    error="원본 스냅샷을 검증하지 못해 전송하지 않았습니다.";
    if (!job.scheduled) ({snapId}=await copy(db,{scheduled:false}));
    const bundle=await collect(db,snapId);
    if (!snapId || bundle.snapId!==snapId) throw new Error();
    const {year}=bundle;
    error="복구 파일을 만들지 못했습니다. 자료 크기와 복구 키를 확인하세요.";
    const bytes=Buffer.from(await sealBundle(bundle,cfg.key));
    if (!await change("running",null)) return {skipped:true};
    error="드라이브에 복구 파일이 온전히 저장됐는지 확인하지 못했습니다. 공유 설정과 용량을 확인하세요.";
    const file=await drive.upload({year,snapId,bytes,kind:"backup"});
    // 업로드 응답만으로 성공 처리하지 않는다. 실제 복구 경로로 다시 열고 원본과 대조한다.
    const stored=await drive.read({year,id:file.id,snapId});
    const reopened=await unsealBundle(stored,cfg.key);
    if (JSON.stringify(reopened.bundle)!==JSON.stringify(bundle)) throw new Error();
    saved=true;
    count=bundle.count;
    if (state.excel===true) {
      error="암호화한 복구 파일은 확인했습니다. Excel 사본은 저장 여부를 확인하지 못했습니다.";
      const sheet=await excelFile(bundle);
      if (!await change("running",null)) return {skipped:true};
      await drive.upload({year,snapId,bytes:sheet,kind:"excel"});
    }
  } catch {
    const result={state:saved ? "partial" : "failed",count,snapId:snapId||null,error};
    await change("running",result);
    return result;
  }
  const result={state:"complete",count,snapId};
  await change("running",result);
  return result;
}

export default async req=>{
  if (req.method!=="POST") return;
  try {
    const cfg=driveSettings();
    if (!cfg.configured) return;
    const job=verifyJob(await req.json().catch(()=>null),jobSecret(secret()));
    if (job) await backupToDrive(admin().db,job,cfg);
  } catch { console.error("drive backup state unavailable"); }
};
export const config={background:true};
