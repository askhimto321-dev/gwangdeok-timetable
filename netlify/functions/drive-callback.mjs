import { randomBytes } from "node:crypto";
import { admin } from "../lib/kdServer.mjs";
import { driveWeb } from "../lib/driveWeb.mjs";
import { REDIRECT_URI } from "../lib/googleDriveGrant.mjs";

const headers={"cache-control":"no-store","referrer-policy":"no-referrer","x-content-type-options":"nosniff"};
const results={
  done:"구글 동의를 받았습니다. 원래 KDTIME 창에서 폴더 확인과 백업 설정을 마쳐 주세요.",
  denied:"구글 동의를 취소했습니다. 기존 백업 설정은 유지됩니다.",
  expired:"연결 요청을 확인할 수 없습니다. 원래 KDTIME 창에서 다시 시작하세요.",
};
function page(message) {
  const nonce=randomBytes(18).toString("base64");
  return new Response(`<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <title>KDTIME 드라이브 연결</title><body><main><h1>KDTIME</h1><p>${message}</p><p>이 창을 닫고 돌아가세요.</p></main>
    <script nonce="${nonce}">window.close()</script></body></html>`,{headers:{...headers,
    "content-type":"text/html; charset=utf-8",
    "content-security-policy":"default-src 'none'; frame-ancestors 'none'; base-uri 'none'; script-src 'nonce-"+nonce+"'"}});
}

export function callbackHandler(service=()=>driveWeb(admin().db)) {
  return async req=>{
    const url=new URL(req.url);
    if (req.method!=="GET" || url.origin+url.pathname!==REDIRECT_URI) return new Response(null,{status:400,headers});
    const result=url.searchParams.get("result");
    if (result && Object.hasOwn(results,result) && url.searchParams.size===1) return page(results[result]);
    let next="expired", clear;
    try {
      const response=await service().callback(req);
      next=response.ok?"done":"denied";
      clear=response.cookie;
    } catch { /* 주소·코드·응답 본문을 로그나 브라우저로 돌려주지 않는다. */ }
    return new Response(null,{status:303,headers:{...headers,location:REDIRECT_URI+"?result="+next,
      ...(clear?{"set-cookie":clear}:{})}});
  };
}
export default callbackHandler();
export const config={path:"/api/backup/drive/callback"};
