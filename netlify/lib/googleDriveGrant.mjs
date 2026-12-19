import { createHash } from "node:crypto";
import { HttpError } from "./kdServer.mjs";
import { driveFiles } from "./driveFiles.mjs";

export const REDIRECT_URI = "https://kdtime.netlify.app/api/backup/drive/callback";
const SCOPE = "https://www.googleapis.com/auth/drive.file";
const OAUTH = "https://oauth2.googleapis.com";
const DRIVE = "https://www.googleapis.com/drive/v3";
const FOLDER = "application/vnd.google-apps.folder";

const clientOK = value => typeof value==="string" && /^[a-zA-Z0-9][a-zA-Z0-9-]{0,254}\.apps\.googleusercontent\.com$/.test(value);
const verifierOK = value => typeof value==="string" && /^[a-zA-Z0-9._~-]{43,128}$/.test(value);
const tokenOK = value => typeof value==="string" && /^[a-zA-Z0-9._+\/~=-]{1,4096}$/.test(value);
const folderOK = value => typeof value==="string" && /^[a-zA-Z0-9_-]{10,200}$/.test(value);
const ownerOK = value => typeof value==="string" && /^[a-zA-Z0-9_-]{1,256}$/.test(value);

export function parseWebClient(web) {
  const {client_id:client,client_secret:secret,redirect_uris:uris}=web??{};
  if (web?.installed || !clientOK(client) || !tokenOK(secret) || !Array.isArray(uris) || !uris.includes(REDIRECT_URI))
    throw new HttpError(400,"웹 애플리케이션용 구글 OAuth 클라이언트와 KDTIME 리디렉션 주소를 확인하세요.");
  return {client,secret};
}

export function googleConsentUrl(input) {
  const {client,state,verifier}=input??{};
  if (!clientOK(client) || typeof state!=="string" || !/^[a-zA-Z0-9._~-]{16,512}$/.test(state) || !verifierOK(verifier))
    throw new HttpError(400,"드라이브 연결을 처음부터 다시 시작하세요.");
  const params=new URLSearchParams({
    client_id:client,redirect_uri:REDIRECT_URI,response_type:"code",scope:SCOPE,
    access_type:"offline",prompt:"consent select_account",include_granted_scopes:"false",
    state,code_challenge_method:"S256",code_challenge:createHash("sha256").update(verifier).digest("base64url"),
  });
  return "https://accounts.google.com/o/oauth2/v2/auth?"+params;
}

const form = body => ({
  method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams(body),
});

// 입력 JSON의 서버 주소는 사용하지 않는다. 외부 예외나 응답 본문에는 인증 정보가 들어갈 수 있다.
async function googleJson(request,url,init,message) {
  try {
    const res=await request(url,{...init,redirect:"error",signal:AbortSignal.timeout(10000)});
    if (res.status===200 || res.status===201) {
      const data=await res.json();
      if (data && typeof data==="object" && !Array.isArray(data) && !data.error) return data;
    }
  } catch { /* 고정 문구만 전달한다. */ }
  throw new HttpError(502,message);
}

export async function grantDrive(input,request=fetch) {
  const {client,secret,code,verifier,previous}=input??{};
  if (!clientOK(client) || !tokenOK(secret) || !tokenOK(code) || !verifierOK(verifier))
    throw new HttpError(400,"구글 인증 요청이 올바르지 않습니다. 드라이브 연결을 다시 시작하세요.");
  if (previous!=null && (!ownerOK(previous.ownerId) || !folderOK(previous.folderId)))
    throw new HttpError(409,"기존 드라이브 계정과 폴더 정보를 확인하세요.");

  const credentials={client_id:client,client_secret:secret};
  const consent=await googleJson(request,OAUTH+"/token",form({...credentials,grant_type:"authorization_code",
    code,code_verifier:verifier,redirect_uri:REDIRECT_URI}),"구글 인증 코드를 확인하지 못했습니다. 다시 동의하세요.");
  if (consent.scope!==SCOPE || consent.token_type!=="Bearer" || !tokenOK(consent.access_token) || !tokenOK(consent.refresh_token))
    throw new HttpError(403,"전용 파일 권한과 자동 백업에 필요한 구글 동의를 확인하세요.");

  // 실제 예약 작업과 같은 방식으로 갱신한 토큰으로만 계정과 폴더를 확인한다.
  const renewed=await googleJson(request,OAUTH+"/token",form({...credentials,grant_type:"refresh_token",
    refresh_token:consent.refresh_token}),"구글 계정의 자동 백업 권한을 갱신하지 못했습니다.");
  const token=renewed.access_token;
  const refresh=renewed.refresh_token===undefined ? consent.refresh_token : renewed.refresh_token;
  if (renewed.token_type!=="Bearer" || !tokenOK(token) || !tokenOK(refresh) ||
      (renewed.scope!==undefined && renewed.scope!==SCOPE))
    throw new HttpError(403,"갱신된 구글 권한을 확인하지 못했습니다. 전용 파일 권한으로 다시 동의하세요.");

  const headers={Authorization:"Bearer "+token};
  const about=await googleJson(request,DRIVE+"/about?fields=user(permissionId,emailAddress)",
    {method:"GET",headers},"구글 계정을 확인하지 못했습니다. Drive API 사용 설정을 확인하세요.");
  const {permissionId:ownerId,emailAddress:email}=about.user??{};
  if (!ownerOK(ownerId) || typeof email!=="string" || email.length>254 || !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email))
    throw new HttpError(502,"드라이브 소유자 정보를 확인하지 못했습니다.");
  if (previous && previous.ownerId!==ownerId)
    throw new HttpError(409,"기존 백업을 보관한 구글 계정으로 다시 연결하세요.");

  let folderId=previous?.folderId;
  if (!previous) {
    const folder=await googleJson(request,DRIVE+"/files?ignoreDefaultVisibility=true&fields=id",{
      method:"POST",headers:{...headers,"Content-Type":"application/json"},
      body:JSON.stringify({name:"KDTIME 백업",mimeType:FOLDER,appProperties:{kdtime:"v1",kind:"root"}}),
    },"내 드라이브에 비공개 백업 폴더를 만들지 못했습니다.");
    folderId=folder.id;
    if (!folderOK(folderId)) throw new HttpError(502,"생성된 드라이브 폴더를 확인하지 못했습니다.");
  }
  // 새 폴더도 다시 읽어 단독 소유자·전용 태그·추가 권한을 확인한다. 기존 폴더 오류 시 새로 만들지 않는다.
  try {
    const {name}=await driveFiles({token,folderId,request}).check();
    return {refresh,folderId,ownerId,email,folderName:name};
  } catch {
    throw new HttpError(409,"전용 폴더가 내 드라이브에 있고 소유자 외 공유가 모두 해제되었는지 확인하세요.");
  }
}

// 프로젝트의 다른 권한까지 해제될 수 있어 관리자가 명시적으로 연결을 해제할 때만 호출한다.
export async function revokeDrive(refresh,request=fetch) {
  if (!tokenOK(refresh)) return false;
  try {
    const res=await request(OAUTH+"/revoke",{...form({token:refresh}),redirect:"error",signal:AbortSignal.timeout(10000)});
    return res.status===200;
  } catch { return false; }
}
