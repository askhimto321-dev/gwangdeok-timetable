// Google 웹 앱 JSON에서 연결에 쓰는 값만 전달한다. 파싱 오류에는 파일 본문이 포함될 수 있다.
export const CALLBACK_URI = "https://kdtime.netlify.app/api/backup/drive/callback";
export function parseWebClient(text, redirectUri = CALLBACK_URI) {
  let web;
  try { web = JSON.parse(text)?.web; } catch { /* 아래에서 안전한 안내만 표시 */ }
  if (typeof web?.client_id !== "string" || !/^[a-zA-Z0-9][a-zA-Z0-9-]{0,254}\.apps\.googleusercontent\.com$/.test(web.client_id) ||
      typeof web.client_secret !== "string" || !/^[a-zA-Z0-9._+\/~=-]{1,4096}$/.test(web.client_secret))
    throw new Error("Google Cloud에서 웹 애플리케이션의 OAuth 클라이언트 JSON을 내려받아 선택하세요.");
  if (!Array.isArray(web.redirect_uris) || !web.redirect_uris.includes(redirectUri))
    throw new Error("안내된 리디렉션 URI를 Google Cloud에 추가한 뒤 JSON을 다시 내려받으세요.");
  return {client_id:web.client_id, client_secret:web.client_secret, redirect_uris:[redirectUri]};
}

function googleUrl(value) {
  let url;
  try { url = new URL(value); } catch { /* 잘못된 주소를 표시하지 않는다. */ }
  if (url?.origin !== "https://accounts.google.com" || url.username || url.password)
    throw new Error("Google 동의 화면의 주소를 확인할 수 없습니다.");
  return url.href;
}

// 원래 탭에서만 완료를 확인한다. 동의 창을 닫거나 새 탭으로 옮겨도 요청을 이어 간다.
export function createDriveFlow({call, change}) {
  let phase = "idle", ticket, poll, timeout, deadline, cancelled = false;
  function emit(next, details = {}) {
    phase = next;
    change({phase,...details});
  }
  async function release() {
    clearTimeout(poll);
    clearTimeout(timeout);
    if (!ticket || cancelled) return;
    cancelled = true;
    try { await call("cancel",{ticket}); } catch { /* 미완료 요청은 서버에서도 만료된다. */ }
  }
  function fail(error) {
    if (phase === "ended") return;
    phase = "ended";
    release();
    change({phase:"error",message:error?.message || "구글 계정을 연결하지 못했습니다. 다시 시도하세요."});
  }
  const expire = () => fail(new Error("연결 시간이 10분을 넘었습니다. 구글 드라이브 연결을 다시 시작하세요."));
  function valid(step) {
    if (phase !== step) return false;
    if (Date.now() < deadline) return true;
    expire();
    return false;
  }
  async function finish() {
    if (!valid("pending")) return;
    try {
      const result = await call("finish",{ticket});
      if (!valid("pending")) return;
      if (result?.pending === true) {
        poll = setTimeout(finish, 2500);
        return;
      }
      if (result?.pending !== false || typeof result.account !== "string" || !result.account.trim() ||
          typeof result.folderName !== "string" || !result.folderName.trim() || typeof result.recoveryKey !== "string" ||
          !/^[a-f0-9]{64}$/i.test(result.recoveryKey))
        throw new Error("계정과 비공개 폴더를 확인하지 못했습니다. 다시 연결하세요.");
      const {account,folderName,recoveryKey,renewal} = result;
      emit("confirm",{account,folderName,recoveryKey,renewal});
    } catch (error) { fail(error); }
  }
  async function start() {
    if (phase !== "idle") return;
    deadline = Date.now()+600000;
    timeout = setTimeout(expire,600000);
    emit("starting");
    try {
      const result = await call("begin");
      ticket = result?.ticket;
      if (!valid("starting")) return release();
      if (typeof ticket !== "string" || !ticket) throw new Error("연결 요청을 확인할 수 없습니다.");
      emit("pending",{url:googleUrl(result.url)});
      poll = setTimeout(finish,2500);
    } catch (error) { fail(error); }
  }
  async function activate({automatic,authorized,keySaved}) {
    if (!valid("confirm") || typeof automatic !== "boolean" || authorized !== true || keySaved !== true) return;
    clearTimeout(timeout);
    emit("activating");
    try {
      const status = await call("activate",{ticket,automatic,authorized:true,keySaved:true});
      if (!status?.enabled || !status.web?.linked || !status.web.mine)
        throw new Error("연결 완료 여부를 확인하지 못했습니다. 백업 상태를 다시 조회하세요.");
      phase = "ended";
      change({phase:"complete",status});
    } catch (error) { fail(error); }
  }
  function cancel() {
    if (phase === "ended" || phase === "activating") return;
    phase = "ended";
    return release();
  }
  return {start, cancel, activate};
}
