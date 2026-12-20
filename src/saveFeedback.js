// 같은 자료의 실패 이후에 시작한 요청이 성공해야 경고를 지운다.
// 작업 A 실패와 무관한 작업 B의 성공, 뒤늦게 도착한 이전 응답은 별개다.
export function saveFeedback(current, detail) {
  const {key, state, requestId} = detail || {};
  if (!key || !["start", "ok", "error"].includes(state)) return current;
  // 생기부는 입력 칸별 초안·충돌·재시도 상태를 직접 표시한다.
  if (/^(?:kd_y\d{4}__)?kd_rec_(hr|sj)_v1:/.test(key)) return current;
  const next = new Map(current);
  const before = current.get(key) || { pending: [], failed: false };
  if (state === "start") {
    const request = { requestId, afterFailure: before.failed };
    next.set(key, { ...before, pending:[...before.pending, request] });
  } else {
    const i = before.pending.findIndex(req => req.requestId === requestId);
    const pending = before.pending.filter((_, j) => i !== j);
    if (state === "error") {
      next.set(key, { pending:pending.map(req => ({...req,afterFailure:false})), failed:true });
    } else {
      const failed = before.failed && !before.pending[i]?.afterFailure;
      if (failed || pending.length) next.set(key,{ pending, failed });
      else next.delete(key);
    }
  }
  return next;
}

export function feedbackLabel(entries) {
  const failed = Array.from(entries.values()).filter(v=>v.failed).length;
  if (failed) return failed > 1 ? `저장 실패 ${failed}건` : "저장 실패";
  return entries.size ? "저장 중…" : "";
}
