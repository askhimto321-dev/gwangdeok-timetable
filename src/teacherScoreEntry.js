// 성적 산출과 반별 조회가 같은 지필 보정값과 학적 제외 범위를 사용한다.
// 명시적으로 지운 칸(null)은 결시·미입력으로 남기고 0점은 유효한 점수로 본다.
export function writtenResult(item, sid, override = {}) {
  const scores = override.writtenScores;
  const raw = item?.id != null && Object.prototype.hasOwnProperty.call(scores || {}, item.id)
    ? scores[item.id] : item?.students?.[sid]?.score;
  const text = String(raw ?? "").replace(/,/g, "").trim();
  const score = text && Number.isFinite(Number(text)) ? Number(text) : null;
  const excluded = ["withdrawn", "transferred"].includes(override.enrollmentStatus)
    && !(override.excludeScope === "final" && score != null);
  return { score, excluded };
}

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

// 편집창을 열었을 때의 표시값은 비교에만 쓰고, 실제로 바뀐 칸만 보정값에 기록한다.
// 원본 성적은 원본 파일에 남겨 두므로 다른 시험 점수나 새로 올라온 파일을 가리지 않는다.
const mark = raw => raw == null || raw === "" ? null : Number(raw);
const scoreFields = ["writtenScores", "areaScores"];
const enrollment = d => [d.enrollmentStatus || "active", d.enrollmentStatus && d.enrollmentStatus !== "active" ? d.excludeScope || "final" : null];

export function studentEditPatch(opened, edited, latest, stored = {}) {
  const value = { ...stored }, conflicts = [];
  const put = (title, before, next, live, fn, id) => {
    if (JSON.stringify(before) === JSON.stringify(next)) return;
    if (JSON.stringify(before) !== JSON.stringify(live) && JSON.stringify(next) !== JSON.stringify(live)) {
      conflicts.push({ title, id, mine: next, theirs: live });
    }
    fn();
  };
  for (const [key, title] of [["name", "성명"], ["classNumber", "반"], ["number", "번호"]]) {
    const read = d => key === "name" ? String(d[key] || "").trim() : mark(d[key]);
    // 명단으로 보완한 이름은 점수만 수정할 때 수기 입력으로 고정하지 않는다.
    if (key !== "name" && !(key in stored)) value[key] = read(latest);
    put(title, read(opened), read(edited), read(latest), () => { value[key] = read(edited); });
  }
  put("학적", enrollment(opened), enrollment(edited), enrollment(latest), () => {
    const [status, scope] = enrollment(edited);
    value.enrollmentStatus = status;
    if (scope) value.excludeScope = scope;
    else delete value.excludeScope;
  });
  for (const key of scoreFields) {
    const written = key === "writtenScores";
    for (const id of new Set([...Object.keys(edited[key] || {}), ...Object.keys(written && edited.recognized || {})])) {
      const read = d => {
        const n = mark(d[key]?.[id]);
        return written ? [n, n !== null && !!d.recognized?.[id]] : n;
      };
      put(written ? "지필" : "수행", read(opened), read(edited), read(latest), () => {
        const n = mark(edited[key]?.[id]);
        value[key] = { ...value[key], [id]: n };
        if (written) {
          value.recognized = { ...value.recognized };
          if (n !== null && edited.recognized?.[id]) value.recognized[id] = true;
          else delete value.recognized[id];
        }
      }, id);
    }
  }
  return { value, conflicts };
}
