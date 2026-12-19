import { handle, readJson, json, admin, secret, HttpError } from "../lib/kdServer.mjs";
import { requireSession, sessionRoles } from "../lib/session.mjs";
import { driveWeb } from "../lib/driveWeb.mjs";
import { REDIRECT_URI } from "../lib/googleDriveGrant.mjs";
import { connectDrive, digest } from "../lib/driveConnection.mjs";
import { configureDrive, driveStatus, getDriveState, isEnabled, queueDrive } from "../lib/driveJobs.mjs";
import { schoolYearAt, FIRST_YEAR, yearChangedMessage } from "../../src/yearScope.js";
import { READ_PART, MAX_FILE, unsealBundle } from "../../src/driveCodec.js";

const webActions=new Set(["register","begin","finish","cancel","activate","disconnect"]);
const official=new URL(REDIRECT_URI).origin;
function sameSite(req) {
  if (new URL(req.url).origin!==official || req.headers.get("origin")!==official ||
    req.headers.get("content-type")?.split(";")[0].trim().toLowerCase()!=="application/json")
    throw new HttpError(403,"KDTIME 운영 홈페이지에서 구글 연결을 진행하세요.");
}

export function driveHandler({authenticate=requireSession,store=admin,settings,webService=driveWeb,
  connect=connectDrive,request=fetch,signingKey=secret}={}) {
  return handle(async req=>{
    const body=await readJson(req);
    const who=await authenticate(body?.session);
    const operator=sessionRoles(who).find(r=>r.kind==="admin");
    if (!operator) throw new HttpError(403,"관리자만 드라이브 백업을 사용할 수 있습니다.");
    const current=schoolYearAt();
    if (body.workYear!==current) throw new HttpError(409,yearChangedMessage);
    const {op,year,id,index,snapId}=body;
    const {db}=store();
    try {
      const service=settings ? null : webService(db);
      let outcome;
      if (webActions.has(op)) {
        sameSite(req);
        outcome=await service.action(operator.id,body);
        if (outcome.value) return json({ok:true,...outcome.value},200,outcome.headers);
      }
      const {cfg,web}=service ? await service.profile(operator.id) : {cfg:settings()};
      const state=cfg.configured ? await getDriveState(db) : {};
      if (op==="status" || outcome) return json({ok:true,...driveStatus(state,cfg),web,...outcome?.status});
      if (web && (body.revision??"")!==web.revision)
        throw new HttpError(409,"드라이브 연결이 변경됐습니다. 상태를 다시 조회하세요.");
      if (web?.linked && !web.mine && !["list","read"].includes(op))
        throw new HttpError(403,"드라이브에 연결한 관리자만 백업 설정을 변경하거나 전송할 수 있습니다.");
      if (op==="configure") return json({ok:true,...await configureDrive(db,cfg,body,connect),web});
      if (op==="check") {
        const folder=await (await connect(cfg)).check();
        return json({ok:true,name:folder.name,shared:folder.shared});
      }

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
        if (schoolYearAt()!==current || !isEnabled(await getDriveState(db),cfg)) throw new HttpError(409,"백업 상태를 다시 확인하세요.");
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
