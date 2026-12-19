import { admin } from "../lib/kdServer.mjs";
import { scriptBackup } from "../lib/scriptBackup.mjs";
import { scriptRequest } from "./backup-script.mjs";

export function scriptBackgroundHandler({store=admin,service=scriptBackup}={}) {
  return async req=>{
    try {
      const body=await scriptRequest(req);
      const backup=service(store().db);
      const job=await backup.verify(body);
      if (job) await backup.worker(job);
    } catch {
      // 서명·작업 내용·외부 오류는 로그에 남기지 않는다. 진행 상태는 작업 자체에서 기록한다.
    }
  };
}
export default scriptBackgroundHandler();
export const config={background:true};
