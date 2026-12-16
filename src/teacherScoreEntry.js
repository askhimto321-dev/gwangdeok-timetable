// 학번이 완성되기 전에는 20112의 네 번째 자리만 읽어 '1번'을 확정하지 않는다.
export function studentDraft(sid, base = {}, existing = {}, info = {}) {
  const complete = /^\d{5}$/.test(sid);
  return {
    originalSid: complete ? sid : "",
    sid,
    name: existing.name || base.name || info.name || "",
    classNumber: existing.classNumber ?? base.classNumber ?? info.class ?? (complete ? Number(sid.slice(1, 3)) || "" : ""),
    number: existing.number ?? base.number ?? info.number ?? (complete ? Number(sid.slice(3)) || "" : ""),
    enrollmentStatus: existing.enrollmentStatus || base.enrollmentStatus || "active",
    excludeScope: existing.excludeScope || (existing.enrollmentStatus && existing.enrollmentStatus !== "active" ? "all" : "final"),
    writtenScores: { ...base.writtenScores, ...existing.writtenScores },
    areaScores: { ...base.areaScores, ...existing.areaScores },
    recognized: { ...existing.recognized },
    recognizedRate: 100,
  };
}

export function scoreEntryIssue(draft, written, areas) {
  for (const [items, scores] of [[written, draft.writtenScores], [areas, draft.areaScores]]) {
    for (const item of items) {
      const raw = scores?.[item.id];
      if (raw === "" || raw == null) continue;
      const value = Number(raw);
      const max = Number(item.maxScore) || 100;
      if (!Number.isFinite(value) || value < 0 || value > max) {
        return `${item.title || item.name} 점수는 0점부터 ${max}점까지 입력하세요.`;
      }
    }
  }
  return "";
}
