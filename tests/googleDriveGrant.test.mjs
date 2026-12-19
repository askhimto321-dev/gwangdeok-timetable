import test from "node:test";
import assert from "node:assert/strict";
import { HttpError } from "../netlify/lib/kdServer.mjs";
import { REDIRECT_URI, parseWebClient, googleConsentUrl, grantDrive, revokeDrive } from "../netlify/lib/googleDriveGrant.mjs";

const client="123456789-test.apps.googleusercontent.com", secret="mock-secret-private";
const verifier="dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk", state="example-state-only-for-test";
const code="4/test-private-code", refresh="1//mock-renewal", token="mock-renewed-token";
const folderId="demo_private_folder", ownerId="1234567890", email="test@example.invalid";
const previous={ownerId,folderId}, input={client,secret,code,verifier};
const web={client_id:client,client_secret:secret,redirect_uris:[REDIRECT_URI],token_uri:"https://example.invalid/token"};
const scope="https://www.googleapis.com/auth/drive.file";
const folderType="application/vnd.google-apps.folder";
const oauth="https://oauth2.googleapis.com", drive="https://www.googleapis.com/drive/v3";
const meta={name:"KDTIME 백업",mimeType:folderType,appProperties:{kdtime:"v1",kind:"root"}};

function fixture() {
  const calls=[];
  const mock={calls,
    consent:{scope,token_type:"Bearer",access_token:"mock-ephemeral",refresh_token:refresh},
    renewed:{scope,token_type:"Bearer",access_token:token},
    about:{user:{permissionId:ownerId,emailAddress:email}},
    created:{id:folderId},
    folder:{...meta,id:folderId,ownedByMe:true,shared:false,trashed:false,
      permissions:[{type:"user",role:"owner"}],capabilities:{canAddChildren:true,canListChildren:true}},
  };
  mock.request=async (address,opt)=>{
    const url=new URL(address);
    const endpoint=url.origin+url.pathname;
    calls.push({url,...opt});
    if (mock.failAt===calls.length) return mock.failure();
    if (endpoint===oauth+"/token")
      return Response.json(opt.body.get("grant_type")==="authorization_code"?mock.consent:mock.renewed);
    if (endpoint===drive+"/about") return Response.json(mock.about);
    if (endpoint===drive+"/files" && opt.method==="POST") return Response.json(mock.created);
    if (endpoint===drive+"/files/"+folderId && opt.method==="GET") return Response.json(mock.folder);
    throw new Error("예상하지 못한 모의 요청");
  };
  return mock;
}

function isSafe(error) {
  assert.ok(error instanceof HttpError);
  assert.ok([400,403,409,502].includes(error.status));
  assert.match(error.message,/[가-힣]/);
  for(const value of [secret,code,verifier,refresh,token,email,"mock-ephemeral","원격오류"])
    assert.equal(error.message.includes(value),false);
  return true;
}

test("웹용 JSON에서 고정 콜백 등록과 클라이언트 정보만 확인하고 임의 서버 주소는 사용하지 않는다",()=>{
  assert.equal(REDIRECT_URI,"https://kdtime.netlify.app/api/backup/drive/callback");
  assert.deepEqual(parseWebClient(web),{client,secret});
  assert.deepEqual(parseWebClient({...web,redirect_uris:["https://example.invalid",REDIRECT_URI]}),{client,secret});
  for(const bad of [null,{}, {installed:web},{web}, {...web,installed:true},
    {...web,client_id:"evil.apps.googleusercontent.com.invalid"},{...web,client_id:"https://"+client},
    {...web,client_secret:""},{...web,client_secret:[secret]},{...web,client_secret:secret+"\n"},
    {...web,redirect_uris:REDIRECT_URI},{...web,redirect_uris:["http://localhost"]},
    {...web,redirect_uris:[REDIRECT_URI+"/"]},{...web,redirect_uris:[REDIRECT_URI+"?go=elsewhere"]}])
    assert.throws(()=>parseWebClient(bad),isSafe);
});

test("동의 주소에는 한 가지 파일 권한과 S256 검증값만 넣고 비밀값과 검증 원문을 제외한다",()=>{
  const url=new URL(googleConsentUrl({client,state,verifier}));
  assert.equal(url.origin+url.pathname,"https://accounts.google.com/o/oauth2/v2/auth");
  assert.deepEqual(Object.fromEntries(url.searchParams),{
    client_id:client,redirect_uri:REDIRECT_URI,response_type:"code",scope,access_type:"offline",
    prompt:"consent select_account",include_granted_scopes:"false",state,code_challenge_method:"S256",
    code_challenge:"E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM",
  });
  assert.ok(!url.href.includes(verifier) && !url.href.includes(secret));
  for(const bad of [{client:"x"},{state:""},{state:state+"&scope=drive"},{verifier:"x".repeat(42)},
    {verifier:"x".repeat(129)},{verifier:"+"+verifier}])
    assert.throws(()=>googleConsentUrl({client,state,verifier,...bad}),isSafe);
});

test("코드와 갱신 토큰 교환 후 갱신한 권한으로 소유자 확인, 폴더 생성, 재검사를 순서대로 수행한다",async()=>{
  const mock=fixture();
  assert.deepEqual(await grantDrive(input,mock.request),{refresh,folderId,ownerId,email,folderName:meta.name});
  const {calls}=mock;
  assert.deepEqual(calls.map(c=>[c.method,c.url.origin+c.url.pathname]),[
    ["POST",oauth+"/token"],["POST",oauth+"/token"],["GET",drive+"/about"],
    ["POST",drive+"/files"],["GET",drive+"/files/"+folderId],
  ]);
  for (const call of calls) {
    assert.ok(call.signal instanceof AbortSignal);
    assert.ok(["error","manual"].includes(call.redirect));
    for(const value of [secret,verifier,code,token,refresh]) assert.ok(!decodeURIComponent(call.url.href).includes(value));
  }
  const credentials={client_id:client,client_secret:secret};
  assert.deepEqual(Object.fromEntries(calls[0].body),{...credentials,grant_type:"authorization_code",
    code,code_verifier:verifier,redirect_uri:REDIRECT_URI});
  assert.deepEqual(Object.fromEntries(calls[1].body),{...credentials,grant_type:"refresh_token",refresh_token:refresh});
  for(const call of calls.slice(2)) assert.equal(call.headers.Authorization,"Bearer "+token);
  assert.equal(calls[2].url.searchParams.get("fields"),"user(permissionId,emailAddress)");
  assert.equal(calls[3].url.searchParams.get("ignoreDefaultVisibility"),"true");
  assert.deepEqual(JSON.parse(calls[3].body),meta);
  assert.match(calls[4].url.searchParams.get("fields"),/permissions\(type,role\)/);
});

test("기존 소유자는 주소나 폴더 이름이 바뀌어도 같은 폴더를 확인하고 새 갱신 토큰을 사용한다",async()=>{
  const mock=fixture();
  mock.about.user.emailAddress="changed@example.invalid";
  mock.folder.name="이름을 바꾼 보관함";
  mock.renewed.refresh_token="1//mock-rotated";
  delete mock.renewed.scope;
  assert.deepEqual(await grantDrive({...input,previous},mock.request),
    {...previous,email:mock.about.user.emailAddress,folderName:mock.folder.name,refresh:mock.renewed.refresh_token});
  assert.equal(mock.calls.length,4);
  assert.ok(!mock.calls.some(c=>c.url.pathname==="/drive/v3/files"));
});

test("잘못된 요청과 불완전한 이전 연결 정보는 외부 요청 전에 중단한다",async()=>{
  const mock=fixture();
  for(const bad of [null,{...input,client:"not-google"},{...input,secret:null},{...input,code:"\n"+code},
    {...input,verifier:"short"},{...input,previous:{}},{...input,previous:{ownerId,folderId:"../unknown"}}])
    await assert.rejects(grantDrive(bad,mock.request),isSafe);
  assert.equal(mock.calls.length,0);
});

test("권한 확대, 갱신 실패, 불완전한 계정 응답 및 계정 변경 시 폴더를 만들지 않는다",async()=>{
  for(const [key,bad,steps] of [
    ["consent",{scope:scope+" openid"},1],["consent",{scope:undefined},1],["consent",{refresh_token:""},1],
    ["consent",{access_token:null},1],["consent",{token_type:"Other"},1],
    ["renewed",{scope:"https://www.googleapis.com/auth/drive"},2],["renewed",{scope:null},2],
    ["renewed",{token_type:"Other"},2],["renewed",{access_token:"bad\r\nvalue"},2],
    ["renewed",{refresh_token:""},2],["about",{user:{emailAddress:email}},3],
    ["about",{user:{permissionId:ownerId}},3],["about",{user:{permissionId:"other",emailAddress:email}},3],
  ]) {
    const mock=fixture();
    Object.assign(mock[key],bad);
    await assert.rejects(grantDrive({...input,previous},mock.request),isSafe);
    assert.equal(mock.calls.length,steps);
    assert.ok(!mock.calls.some(c=>c.url.pathname==="/revoke"));
  }
});

test("공유, 권한 누락, 태그 변경, 휴지통 이동 시 기존 폴더를 대체하거나 성공으로 처리하지 않는다",async()=>{
  for (const old of [undefined,previous]) {
    for (const patch of [{shared:true},{driveId:"shared-drive"},{ownedByMe:false},{appProperties:{}},{trashed:true},
      {id:"another-folder"},{capabilities:{canAddChildren:false,canListChildren:true}},
      {permissions:[{type:"user",role:"owner"},{type:"user",role:"reader"}]}]) {
      const mock=fixture();
      Object.assign(mock.folder,patch);
      await assert.rejects(grantDrive({...input,previous:old},mock.request),isSafe);
      assert.equal(mock.calls.filter(c=>c.url.pathname==="/drive/v3/files").length,old?0:1);
    }
  }
  const mock=fixture();
  mock.created.id="../redirect";
  await assert.rejects(grantDrive(input,mock.request),isSafe);
  assert.equal(mock.calls.length,4);
});

test("응답 본문, 통신 예외와 구글 인증 정보가 사용자 오류에 포함되지 않고 임의로 권한을 해제하지 않는다",async()=>{
  const detail=["원격오류",secret,code,verifier,token,refresh,email].join(" ");
  for (const failure of [()=>new Response(detail,{status:403}),()=>new Response(detail),
    ()=>Response.json({error:detail}),()=>{throw new HttpError(400,detail);},()=>{throw new Error(detail); }]) {
    for(let failAt=1;failAt<=5;failAt++) {
      const mock=fixture();
      Object.assign(mock,{failAt,failure});
      await assert.rejects(grantDrive(input,mock.request),isSafe);
      assert.equal(mock.calls.length,failAt);
      assert.ok(mock.calls.every(c=>c.url.pathname!=="/revoke"));
    }
  }
});

test("명시적 해제는 토큰을 요청 본문에만 넣으며 200 응답을 확인한 경우에만 성공한다",async()=>{
  const calls=[];
  async function revoke(url,init) {calls.push({url,...init});return new Response(null,{status:200});}
  assert.equal(await revokeDrive("",revoke),false);
  assert.equal(await revokeDrive(refresh,revoke),true);
  assert.equal(calls.length,1);
  const [call]=calls;
  assert.equal(call.url,oauth+"/revoke");
  assert.equal(call.method,"POST");
  assert.equal(call.redirect,"error");
  assert.equal(call.headers["Content-Type"],"application/x-www-form-urlencoded");
  assert.deepEqual(Object.fromEntries(call.body),{token:refresh});
  for (const status of [202,204,302,400,503])
    assert.equal(await revokeDrive(refresh,async()=>new Response(null,{status})),false);
  assert.equal(await revokeDrive(refresh,async()=>{throw new Error(refresh);}),false);
});
