// 새 버전이 배포되면 이전 화면이 불러오려던 코드 조각(assets/*.js) 이름이 바뀌어
// "Failed to fetch dynamically imported module" 오류가 납니다. 이 경우 한 번만 자동으로 새로고침해
// 최신 버전을 받습니다(15초 안에 반복되면 무한 새로고침을 막기 위해 멈추고 오류 화면을 보여 줍니다).
const KEY = "kd_chunk_reload_at";
// 새 버전을 받으려고 새로고침하는 중인지(코드 조각을 못 받아 생긴 다른 오류도 이때는 업데이트로 봐요)
export const reloadingForNewVersion = () => typeof window !== "undefined" && !!window.__kdReloading;
export function isChunkLoadError(error) {
  const text = String(error?.message || error || "");
  return /Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module|Unable to preload CSS|ChunkLoadError|Loading chunk [\w-]+ failed/i.test(text);
}
export function reloadForNewVersion() {
  if (typeof window === "undefined") return false;
  let last = 0;
  try { last = Number(window.sessionStorage.getItem(KEY) || 0); } catch { /* storage unavailable */ }
  if (Date.now() - last < 15000) return false;
  try { window.sessionStorage.setItem(KEY, String(Date.now())); } catch { /* storage unavailable */ }
  window.__kdReloading = true; // 새로고침 직전: 그 사이 생긴 화면 오류는 '업데이트 중'으로 보여 줘요
  window.location.reload();
  return true;
}
export function installChunkReloadHandler() {
  if (typeof window === "undefined") return;
  window.addEventListener("vite:preloadError", event => { if (reloadForNewVersion()) event.preventDefault(); });
  window.addEventListener("unhandledrejection", event => { if (isChunkLoadError(event.reason)) reloadForNewVersion(); });
}
