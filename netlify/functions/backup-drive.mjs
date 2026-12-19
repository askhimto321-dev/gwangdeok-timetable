import { handle, readJson, json, admin, secret, HttpError } from "../lib/kdServer.mjs";
import { requireSession, sessionRoles } from "../lib/session.mjs";
import { driveSettings, connectDrive, digest } from "../lib/driveConnection.mjs";
import { configureDrive, driveStatus, getDriveState, isEnabled, queueDrive } from "../lib/driveJobs.mjs";
import { schoolYearAt, FIRST_YEAR, yearChangedMessage } from "../../src/yearScope.js";
import { READ_PART, MAX_FILE, unsealBundle } from "../../src/driveCodec.js";

export function driveHandler({authenticate=requireSession,store=admin,settings=driveSettings,
  connect=connectDrive,request=fetch,signingKey=secret}={}) {
  return handle(async req=>{
    const body=await readJson(req);
    const who=await authenticate(body?.session);
    if (!sessionRoles(who).some(r=>r.kind==="admin")) throw new HttpError(403,"관리자만 드라이브 백업을 사용할 수 있습니다.");
    const current=schoolYearAt();
    if (body.workYear!==current) throw new HttpError(409,yearChangedMessage);
    const cfg=settings();
    const {op,year,id,index,snapId}=body;
    if (op==="status" && !cfg.configured) return json({ok:true,...driveStatus({},cfg)});
    const {db}=store();
    try {
      if (op==="configure") return json({ok:true,...await configureDrive(db,cfg,body,connect)});
      if (op==="check") {
        const folder=await (await connect(cfg)).check();
        return json({ok:true,name:folder.name,shared:folder.shared});
      }
      const state=await getDriveState(db);
      if (op==="status") return json({ok:true,...driveStatus(state,cfg)});
      if (!isEnabled(state,cfg)) throw new HttpError(409,"드라이브 백업을 먼저 활성화하세요.");
      if (op==="now") {
        const result=await queueDrive(db,cfg,signingKey(),{request});
        if (!result.queued) throw new HttpError(409,"백업 설정을 다시 확인하세요.");
        return json({ok:true,queued:true});
      }
      if (!["list","read"].includes(op) || year<FIRST_YEAR || ![current,current-1].includes(year))
        throw new HttpError(400,"현재 또는 직전 학년도의 백업을 선택하세요.");
      if (op==="list") {
        const {files,skipped}=await (await connect(cfg)).list(year);
        return json({ok:true,files,skipped});
      }
      if (!Number.isSafeInteger(index) || index<0 || index*READ_PART>=MAX_FILE ||
        typeof id!=="string" || !/^[\w-]{1,256}$/.test(id) || typeof snapId!=="string" ||
        !/^\d{8}-\d{4}-\d{5}-[a-f0-9]{12}$/.test(snapId)) throw new HttpError(400,"복원할 파일을 다시 선택하세요.");
      const bytes=await (await connect(cfg)).read({year,id,snapId});
      const {bundle,packed}=await unsealBundle(bytes,cfg.key);
      if (bundle.year!==year || bundle.snapId!==snapId || index*READ_PART>=packed.length)
        throw new HttpError(409,"선택한 회차와 백업 파일이 다릅니다.");
      if (schoolYearAt()!==current || !isEnabled(await getDriveState(db),cfg)) throw new HttpError(409,"백업 상태를 다시 확인하세요.");
      const data=Buffer.from(packed.subarray(index*READ_PART,(index+1)*READ_PART)).toString("base64");
      return json({ok:true,index,snapId,size:packed.length,digest:digest(packed),data});
    } catch (error) {
      if (error instanceof HttpError) throw error;
      throw new HttpError(502,"백업을 확인하지 못했습니다. 전용 폴더의 공유 해제 여부와 연결, 파일 상태를 확인하세요.");
    }
  });
}
export default driveHandler();
export const config={path:"/api/backup/drive"};
