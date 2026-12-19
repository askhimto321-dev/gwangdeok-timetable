import { getAuthSession } from "./authClient.js";
import { WORK_YEAR, assertWorkYear } from "./schoolYear.js";
import { googleScript } from "./googleScript.js";

// 발급받은 스크립트와 복구 키를 상태 조회나 승인 요청에 되돌려 보내지 않는다.
export async function scriptCall(op, args={}, signal) {
  assertWorkYear();
  const body = {op, session:getAuthSession(), workYear:WORK_YEAR};
  if (op !== "status") body.revision = args.revision;
  if (op === "activate") {
    const {pin, keySaved, authorized, includeLatest} = args;
    if (typeof pin !== "string" || !/^\d{6}$/.test(pin) || keySaved !== true || authorized !== true)
      throw new Error("실행 로그의 확인 번호와 복구 키 보관, 학교 승인을 확인하세요.");
    Object.assign(body,{pin,keySaved,authorized,includeLatest:includeLatest === true});
  }
  if (op === "resume" || op === "pause") body.authorized = args.authorized === true;
  if (op === "disconnect") body.confirm = args.confirm === true;
  const unavailable = "간편 연결 상태를 확인하지 못했습니다. 다시 조회해 주세요.";
  const response = await fetch("/api/backup/script", {
    method:"POST", credentials:"same-origin", cache:"no-store", redirect:"error", signal,
    headers:{"content-type":"application/json"}, body:JSON.stringify(body),
  }).catch(()=>{ throw new Error(unavailable); });
  const result = await response.json().catch(()=>null);
  assertWorkYear();
  if (!response.ok || result?.ok !== true)
    throw new Error(typeof result?.error === "string" ? result.error : unavailable);
  const {pairCode, recoveryKey, ...status} = result;
  if (!["off","pending","paired","active","paused"].includes(status.state) ||
      typeof status.mine !== "boolean" || typeof status.revision !== "string")
    throw new Error(unavailable);
  if (op !== "begin") return {status};
  if (!status.mine || status.state !== "pending" || !status.revision ||
      !Number.isFinite(status.expiresAt) || typeof recoveryKey !== "string" || !/^[0-9a-f]{64}$/i.test(recoveryKey))
    throw new Error(unavailable);
  return {status, setup:{script:googleScript(pairCode),recoveryKey}};
}
