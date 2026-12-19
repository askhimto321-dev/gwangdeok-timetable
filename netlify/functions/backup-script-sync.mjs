import { admin, HttpError, json } from "../lib/kdServer.mjs";
import { scriptBackup } from "../lib/scriptBackup.mjs";
import { scriptRequest } from "./backup-script.mjs";

// Apps Script에는 브라우저 세션이 없다. 연결 확인과 전송 요청의 인증은 sync에서 처리한다.
export function scriptSyncHandler({store=admin,service=scriptBackup}={}) {
  return async req=>{
    let body;
    try {
      body=await scriptRequest(req);
    } catch (error) {
      return json({ok:false},error instanceof HttpError ? error.status : 400);
    }
    try {
      const result=await service(store().db).sync(body);
      if (result?.ok===true) return json(result);
      return json(result?.stop===true ? {ok:false,stop:true} : {ok:false});
    } catch {
      // 일시적 장애가 스크립트 실행 중단이나 비밀값 노출로 이어지지 않게 한다.
      return json({ok:false});
    }
  };
}
export default scriptSyncHandler();
export const config={path:"/api/backup/script-sync"};
