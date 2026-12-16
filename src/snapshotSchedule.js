// 서버와 관리자 화면 모두 한국 시각 12시, 18시를 기준으로 계산한다.
export const SNAP_RUN_KEY = "__snaprun__v1";
export const MANUAL_RUN_KEY = "__snapmanual__v1";
export function jobActive(run, ms) {
  if (!run || !["running","queued"].includes(run.state)) return false;
  const start=Date.parse(run.claimedAt || run.started);
  return ms-start < (run.claimedAt ? 16*60000 : SNAP_INTERVAL);
}
export const stageLabel = run => ({
  reading:"자료 목록 확인", copying:"자료 복사", indexing:"복원 목록 등록", dispatch:"작업 접수",
})[run?.stage] || "서버 작업 대기";
export const SNAP_ATTEMPTS = 3;
export const SNAP_INTERVAL = 5 * 60000;
export function snapshotWindow(ms) {
  const hour = 3600000;
  const today = Math.floor(ms / (24 * hour)) * 24 * hour;
  const noon = today + 3 * hour;
  const evening = today + 9 * hour;
  if (ms < noon) return { due: evening - 24 * hour, next: noon };
  if (ms < evening) return { due: noon, next: evening };
  return { due: evening, next: noon + 24 * hour };
}

export function snapshotStatus(list, run, checkedAt) {
  const { due, next } = snapshotWindow(checkedAt);
  const auto = list.find(s => s.scheduled === true);
  const at = auto ? Date.parse(auto.at) : 0;
  const current = Date.parse(run?.slot) === due;
  const tries = current ? run.tries : 0;
  const result = (label, warn, note = "") => ({ label, warn, note, next, auto });
  if (!Number.isFinite(at) || at > checkedAt + 60000) return result("기록 시각 확인 필요", true);
  // 성공으로 표시할 때는 실제로 등록된 예약본이 있어야 한다.
  if (at >= due) return result("자동 백업 완료", false, current && run.cleanupWarning ? "기한이 지난 일부 사본을 정리하지 못했습니다." : "");
  if (current && jobActive(run,checkedAt)) return result("자동 백업 중", false, stageLabel(run)+" · 완료 시 목록에 표시됩니다.");
  if (current && run.state === "complete") return result("목록 확인 필요", true, "이번 예약본이 목록에 없습니다. 다시 조회하세요.");
  if (tries >= SNAP_ATTEMPTS) return result("자동 백업 실패", true, stageLabel(run)+" 단계에서 멈췄습니다. 수동 스냅샷을 시도해 주세요.");
  if (tries > 0) return result("자동 재시도 대기", true, stageLabel(run)+" 단계에서 중단됐습니다. "+tries+"회 시도 · 다음 점검 때 다시 시도합니다.");
  if (run?.unavailable) return result("예약 상태 조회 실패", true);
  if (checkedAt - due < 2 * SNAP_INTERVAL) return result("예약 기록 대기 중", false);
  return result(auto ? "자동 백업 지연" : "예약 기록 없음", true, "서버가 누락된 회차를 확인합니다.");
}
