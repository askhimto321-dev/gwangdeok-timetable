import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, mkdir, writeFile, readFile, stat, rm, chmod } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { prepareDrive } from "../scripts/connect-drive.mjs";

const scope = "https://www.googleapis.com/auth/drive.file";
const installed = { client_id:"test.apps.googleusercontent.com", client_secret:"sample", token_uri:"https://example.invalid/" };
const folderId = "example_0123456789";
async function fixture(t, json = { installed }) {
  const home = await mkdtemp(join(tmpdir(),"kd-connect-"));
  t.after(() => rm(home,{ recursive:true,force:true }));
  const file = join(home,"input.json");
  await writeFile(file,JSON.stringify(json),{mode:0o600});
  return { home, file, output:join(home,".kdtime-drive","backup.env") };
}

test("권한이 열린 기존 설정 경로에서는 동의를 시작하지 않는다",{ skip:process.platform === "win32" },async t => {
  const { file,home } = await fixture(t);
  await mkdir(join(home,".kdtime-drive"));
  await chmod(join(home,".kdtime-drive"),0o755);
  await assert.rejects(prepareDrive([file],{ home, request:assert.fail, report:assert.fail }),/비공개 폴더/);
});

// 브라우저 요청은 루프백으로만 보내고 토큰 및 폴더 생성 요청에는 대역을 사용한다.
function mocks(failure) {
  let query;
  const calls = [];
  return { calls, report:async url => {
    assert.match(url,/^http:\/\/127\.0\.0\.1:\d+\/start$/);
    const start = await fetch(url,{ redirect:"manual" });
    assert.equal(start.status,302);
    const oauth = new URL(start.headers.get("location"));
    assert.equal(oauth.origin,"https://accounts.google.com");
    query = oauth.searchParams;
    assert.equal(query.get("scope"),scope);
    assert.equal(query.get("access_type"),"offline");
    assert.equal(query.get("code_challenge_method"),"S256");
    assert.match(query.get("prompt"),/consent/);
    assert.ok(!query.has("client_secret"));
    const callback = new URL(query.get("redirect_uri"));
    assert.equal(callback.href,new URL("/",url).href);
    callback.searchParams.set("state","invalid");
    callback.searchParams.set("code","test-code");
    assert.equal((await fetch(callback)).status,400);
    callback.searchParams.set("state",query.get("state"));
    if (failure === "cancel") callback.searchParams.set("error","access_denied");
    const done = await fetch(callback);
    assert.equal(done.status,200);
    assert.doesNotMatch(await done.text(),/test-code/);
  }, request:async (url,init) => {
    calls.push(url);
    assert.equal(init.redirect,"error");
    if (calls.length === 1) {
      assert.equal(url,"https://oauth2.googleapis.com/token");
      const form = init.body;
      assert.equal(form.get("code"),"test-code");
      assert.equal(form.get("redirect_uri"),query.get("redirect_uri"));
      assert.equal(createHash("sha256").update(form.get("code_verifier")).digest("base64url"),query.get("code_challenge"));
      return Response.json({ access_token:"temporary", refresh_token:failure === "expired" ? undefined : "example/renew",
        scope:failure === "scope" ? "https://www.googleapis.com/auth/drive" : scope });
    }
    assert.equal(new URL(url).origin,"https://www.googleapis.com");
    assert.equal(new URL(url).pathname,"/drive/v3/files");
    assert.equal(init.headers.authorization,"Bearer temporary");
    const folder = JSON.parse(init.body);
    assert.equal(new URL(url).searchParams.get("ignoreDefaultVisibility"),"true");
    assert.deepEqual(folder,{ name:"KDTIME 백업",mimeType:"application/vnd.google-apps.folder", appProperties:{ kdtime:"v1",kind:"root" } });
    const permissions = [{ role:"owner",type:"user" }];
    if (failure === "extra") permissions.push({ role:"reader",type:"anyone" });
    if (failure === "drive") folder.driveId = "another";
    if (failure === "tag") delete folder.appProperties;
    return Response.json({ id:folderId, ...folder, permissions, ownedByMe:true, shared:failure === "shared" });
  } };
}

test("내 드라이브는 데스크톱 앱 동의와 새 비공개 폴더를 확인해야 설정 파일을 만든다",async t => {
  const { file,home,output } = await fixture(t);
  const api = mocks();
  assert.equal(await prepareDrive([file],{home,...api}),output);
  assert.equal(api.calls.length,2);
  const env = await readFile(output,"utf8");
  assert.equal(env.trim().split("\n").length,5);
  assert.match(env,/KDTIME_DRIVE_REFRESH_TOKEN=example\/renew\n/);
  assert.match(env,/KDTIME_DRIVE_BACKUP_KEY=[a-f0-9]{64}\n$/);
  assert.doesNotMatch(env,/temporary|test-code/);
  if (process.platform !== "win32") {
    assert.equal((await stat(output)).mode & 0o777,0o600);
    assert.equal((await stat(join(home,".kdtime-drive"))).mode & 0o777,0o700);
  }
  await assert.rejects(prepareDrive([file],{home,report:assert.fail,request:assert.fail}),/기존 backup.env/);
  assert.ok((await readFile(output,"utf8")) === env);
});

for (const [failure,count] of [["cancel",0],["expired",1],["scope",1],["shared",2],["extra",2],["drive",2],["tag",2]]) {
  test("내 드라이브 연결 실패 시 설정 파일 미생성 · "+failure,async t => {
    const { file,home,output } = await fixture(t);
    const api = mocks(failure);
    await assert.rejects(prepareDrive([file],{home,...api}),/동의|비공개 폴더/);
    assert.equal(api.calls.length,count);
    await assert.rejects(stat(output),{ code:"ENOENT" });
  });
}
