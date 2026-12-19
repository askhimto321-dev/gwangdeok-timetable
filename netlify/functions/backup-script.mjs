import { admin, HttpError, json } from "../lib/kdServer.mjs";
import { requireSession, sessionRoles } from "../lib/session.mjs";
import { scriptBackup } from "../lib/scriptBackup.mjs";
import { schoolYearAt, yearChangedMessage } from "../../src/yearScope.js";

const site = "https://kdtime.netlify.app";
const maxRequest = 32 * 1024;
// 복원 검사에서만 3 MiB 파일의 Base64 본문과 세션 등 부가 정보를 받는다.
const maxCheckRequest = 4 * 1024 * 1024 + maxRequest;

// 요청 길이 헤더가 없거나 틀려도 실제 읽은 크기로 제한한다.
export async function scriptRequest(req,{browser=false,maxRequestBytes=maxRequest}={}) {
  if (req.method!=="POST") throw new HttpError(405,"POST만 받습니다.");
  if (new URL(req.url).origin!==site || (browser && req.headers.get("origin")!==site))
    throw new HttpError(403,"KDTIME 운영 홈페이지에서 구글 드라이브를 연결하세요.");
  if (req.headers.get("content-type")?.split(";")[0].trim().toLowerCase()!=="application/json")
    throw new HttpError(415,"JSON 요청만 받습니다.");
  const tooLarge = () => new HttpError(413,"요청이 너무 큽니다.");
  if (Number(req.headers.get("content-length"))>maxRequestBytes) throw tooLarge();
  const chunks=[];
  let length=0;
  for await (const chunk of req.body ?? []) {
    length+=chunk.byteLength;
    if (length>maxRequestBytes) throw tooLarge();
    chunks.push(chunk);
  }
  try {
    const body=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(Buffer.concat(chunks)));
    if (body && typeof body==="object" && !Array.isArray(body)) return body;
  } catch { /* 구문 오류에 입력 내용이 포함될 수 있다. */ }
  throw new HttpError(400,"요청 형식이 올바르지 않습니다.");
}

export function scriptHandler({authenticate=requireSession,store=admin,service=scriptBackup,checkOnly=false}={}) {
  return async req=>{
    try {
      const body=await scriptRequest(req,{browser:true,maxRequestBytes:checkOnly ? maxCheckRequest : maxRequest});
      if (typeof body.session!=="string" || !body.session.trim())
        throw new HttpError(401,"관리자 계정으로 다시 로그인하세요.");
      const who=await authenticate(body.session);
      // sessionRoles가 역할 ID를 문자열로 바꾸기 전에 누락된 ID를 거른다.
      if (who?.id==null || who.extras?.some(r=>r?.id==null))
        throw new HttpError(401,"관리자 계정으로 다시 로그인하세요.");
      const operator=sessionRoles(who).find(r=>r.kind==="admin" && r.id.trim());
      if (!operator) throw new HttpError(403,"관리자만 드라이브 백업을 사용할 수 있습니다.");
      if (body.workYear!==schoolYearAt()) throw new HttpError(409,yearChangedMessage);
      if (checkOnly) {
        if (body.op!=="verify") throw new HttpError(400,"복원 검사 요청만 받습니다.");
        return json(await service(store().db).verifyFile(operator.id,body));
      }
      if (body.op==="verify") throw new HttpError(400,"복원 검사 전용 주소를 사용하세요.");
      return json(await service(store().db).action(operator.id,body));
    } catch (error) {
      if (error instanceof HttpError) return json({ok:false,error:error.message},error.status);
      return json({ok:false,error:"드라이브 백업 상태를 확인하지 못했습니다. 잠시 뒤 다시 시도하세요."},502);
    }
  };
}
export default scriptHandler();
export const config={path:"/api/backup/script"};
