import { createHash } from "node:crypto";
import { env } from "./env.mjs";
import { driveFiles } from "./driveFiles.mjs";
import { HttpError } from "./kdServer.mjs";

export const digest = bytes => createHash("sha256").update(bytes).digest("hex");
// 연결 정보와 복구 키는 서버 함수에만 둔다. 폴더·계정·키를 교체하면 새로 승인해야 한다.
export function driveSettings(get=env) {
  const read = name=>get("KDTIME_DRIVE_"+name)?.trim() || "";
  const folderId=read("FOLDER_ID"), key=read("BACKUP_KEY");
  const client=read("OAUTH_CLIENT_ID"), secret=read("OAUTH_CLIENT_SECRET"), refresh=read("REFRESH_TOKEN");
  const missing=[];
  if (!/^[\w-]{10,200}$/.test(folderId)) missing.push("전용 폴더");
  if (!/^[0-9a-f]{64}$/i.test(key)) missing.push("64자리 복구 키");
  if (!client.endsWith(".apps.googleusercontent.com") || !secret || !refresh) missing.push("구글 계정 연결");
  const configured = missing.length===0;
  const binding = configured ? digest(JSON.stringify([folderId,client,secret,refresh,key])) : "";
  return {configured,missing,binding,folderId,key,client,secret,refresh};
}

export async function connectDrive(settings,request=fetch) {
  if (!settings.configured) throw new HttpError(409,"드라이브 연결 설정을 먼저 완료하세요.");
  const {folderId,client,secret,refresh} = settings;
  try {
    const res=await request("https://oauth2.googleapis.com/token",{
      method:"POST",redirect:"error",signal:AbortSignal.timeout(10000),
      body:new URLSearchParams({grant_type:"refresh_token",client_id:client,client_secret:secret,refresh_token:refresh}),
    });
    const data=res.ok && await res.json();
    if (!data?.access_token || data.token_type!=="Bearer" ||
      (data.scope && data.scope!=="https://www.googleapis.com/auth/drive.file")) throw new Error();
    return driveFiles({token:data.access_token,folderId,request});
  } catch {
    throw new HttpError(502,"구글 계정 연결에 실패했습니다. 연결 권한과 서버 설정을 확인하세요.");
  }
}
