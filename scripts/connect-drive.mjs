// 실행은 관리자 PC에서만 합니다. 이 파일을 Netlify 빌드에 포함하거나 설정 파일을 저장소에 두지 마세요.
// 내 드라이브    node scripts/connect-drive.mjs 데스크톱OAuth.json
import { createHash, randomBytes } from "node:crypto";
import { lstat, mkdir, readFile, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { homedir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const scope = "https://www.googleapis.com/auth/drive.file";
const folderType = "application/vnd.google-apps.folder";
const random = () => randomBytes(32).toString("base64url");
const validId = value => typeof value === "string" && /^[a-zA-Z0-9_-]{10,200}$/.test(value);
const single = value => typeof value === "string" && /^[a-zA-Z0-9._+\/=~-]+$/.test(value);
class SetupError extends Error {}
function check(ok, message) {
  if (!ok) throw new SetupError(message);
}

async function destination(home) {
  const dir = join(home, ".kdtime-drive");
  await mkdir(dir, { mode:0o700, recursive:true });
  const stat = await lstat(dir);
  check(stat.isDirectory() && (process.platform === "win32" ||
    (stat.uid === process.getuid() && !(stat.mode & 0o077))),
    "홈의 .kdtime-drive 폴더가 본인만 사용하는 비공개 폴더인지 확인하세요.");
  const path = join(dir, "backup.env");
  const previous = await lstat(path).catch(e => { if (e.code !== "ENOENT") throw e; });
  check(!previous, "기존 backup.env를 보호하기 위해 중단했습니다. 기존 복구 키와 설정을 안전한 곳에 별도로 보관하세요.");
  return path;
}

// 콘솔에는 일회용 동의 코드, state, 토큰 등이 담기지 않은 로컬 시작 주소만 표시합니다.
function authorize(clientId, verifier, report) {
  const state = random();
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  return new Promise((resolve, reject) => {
    let address;
    const server = createServer((req, res) => {
      res.setHeader("Cache-Control","no-store");
      res.setHeader("Referrer-Policy","no-referrer");
      res.setHeader("Content-Type","text/plain; charset=UTF-8");
      res.setHeader("Connection","close");
      const invalid = () => { res.writeHead(400).end("요청 주소가 올바르지 않습니다."); };
      if (req.method !== "GET" || req.headers.host !== address?.host || !req.url.startsWith("/")) return invalid();
      let url;
      try { url = new URL(req.url, address); } catch { return invalid(); }
      if (url.origin !== address.origin) return invalid();
      if (url.pathname === "/start") {
        const params = new URLSearchParams({
          client_id:clientId, redirect_uri:address.href, response_type:"code", scope,
          code_challenge:challenge, code_challenge_method:"S256", state,
          access_type:"offline", prompt:"consent select_account",
        });
        res.writeHead(302, { Location:"https://accounts.google.com/o/oauth2/v2/auth?" + params }).end();
        return;
      }
      const query = url.searchParams;
      if (url.pathname !== "/" || query.get("state") !== state) return invalid();
      const code = query.get("code");
      res.end("구글 응답을 받았습니다. 이 창을 닫고 터미널에서 결과를 확인하세요.");
      stop();
      if (!code || query.has("error")) reject(new SetupError("동의가 취소됐거나 이 계정에서 앱을 사용할 수 없습니다."));
      else resolve({ code, redirect_uri:address.href });
    });
    const stop = () => { clearTimeout(timer); server.close(); };
    const timer = setTimeout(() => {
      stop();
      reject(new SetupError("5분 안에 동의하지 않아 종료했습니다."));
    }, 300000);
    server.on("error", e => { stop(); reject(e); });
    server.listen(0,"127.0.0.1", () => {
      address = new URL("http://127.0.0.1:" + server.address().port);
      Promise.resolve().then(() => report(address.href + "start")).catch(e => { stop(); reject(e); });
    });
  });
}

async function personalSettings(client, report, request) {
  check(single(client?.client_id) && client.client_id.endsWith(".apps.googleusercontent.com") && single(client.client_secret),
    "내 드라이브에는 데스크톱 앱용 OAuth 클라이언트 JSON이 필요합니다.");
  const verifier = random();
  const auth = await authorize(client.client_id, verifier, report);
  // 입력 파일의 URI를 사용하지 않습니다. 코드와 토큰은 지정된 구글 주소에만 전송합니다.
  const exchange = await request("https://oauth2.googleapis.com/token", {
    method:"POST", redirect:"error", signal:AbortSignal.timeout(20000),
    body:new URLSearchParams({ ...auth, client_id:client.client_id, client_secret:client.client_secret,
      grant_type:"authorization_code", code_verifier:verifier }),
  });
  const token = exchange.ok && await exchange.json();
  check(token?.scope === scope && single(token.refresh_token) && single(token.access_token),
    "전용 파일 권한 또는 갱신용 토큰을 받지 못했습니다. 앱 권한과 동의 상태를 확인하세요.");
  const query = new URLSearchParams({
    fields:"id,mimeType,driveId,ownedByMe,shared,permissions(type,role),appProperties",
    ignoreDefaultVisibility:"true",
  });
  const response = await request("https://www.googleapis.com/drive/v3/files?" + query, {
    method:"POST", redirect:"error", signal:AbortSignal.timeout(20000),
    headers:{ authorization:"Bearer " + token.access_token, "content-type":"application/json" },
    body:JSON.stringify({ name:"KDTIME 백업", mimeType:folderType, appProperties:{ kdtime:"v1",kind:"root" } }),
  });
  const folder = response.ok && await response.json();
  check(validId(folder?.id) && folder.mimeType === folderType && folder.ownedByMe === true && !folder.driveId
    && folder.shared === false && folder.permissions?.length === 1 && folder.permissions[0]?.role === "owner"
    && folder.permissions[0]?.type === "user" && folder.appProperties?.kdtime === "v1" && folder.appProperties?.kind === "root",
    "내 드라이브에 새 비공개 폴더를 확인하지 못했습니다. Drive API 사용 설정과 계정 권한을 확인하세요.");
  return { FOLDER_ID:folder.id, OAUTH_CLIENT_ID:client.client_id, OAUTH_CLIENT_SECRET:client.client_secret,
    REFRESH_TOKEN:token.refresh_token };
}

export async function prepareDrive(args, { home = homedir(), request = fetch, report = console.log } = {}) {
  check(args.length === 1, "사용법  node scripts/connect-drive.mjs 데스크톱OAuth.json");
  const config = JSON.parse(await readFile(args[0],"utf8"));
  const path = await destination(home);
  const entries = await personalSettings(config.installed,report,request);
  entries.BACKUP_KEY = randomBytes(32).toString("hex");
  const contents = Object.entries(entries).map(([key,value]) => "KDTIME_DRIVE_" + key + "=" + value + "\n").join("");
  await writeFile(path, contents, { flag:"wx", mode:0o600 });
  return path;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const path = await prepareDrive(process.argv.slice(2), {
      report:url => console.log("같은 PC에서 아래 주소를 열고 동의하면 내 드라이브에 새 비공개 폴더 ‘KDTIME 백업’을 만듭니다.\n" + url),
    });
    console.log("서버 등록용 설정을 저장했습니다.\n" + path +
      "\n본인만 읽을 수 있도록 파일 권한을 확인하고, 복구 키는 별도로 보관하세요. 설정은 채팅·저장소·드라이브에 올리지 마세요.");
  } catch (e) {
    // JSON 파싱·통신 예외에는 인증 정보가 포함될 수 있어 원문을 표시하지 않습니다.
    console.error(e instanceof SetupError ? e.message : "준비하지 못했습니다. 입력 파일 형식과 네트워크, 홈 폴더 쓰기 권한을 확인하세요.");
    process.exitCode = 1;
  }
}
