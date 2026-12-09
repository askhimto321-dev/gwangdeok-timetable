// 생기부 자료(반·분반 문서) 되살리기: 백업에서 '지금 비어 있는 칸'만 채워요. 지금 적힌 글은 건드리지 않아요.
// 문서 모양: { students: { 학번: { 칸: { t, at, by } } }, activities: [...] }
const textOf = cell => String(cell?.t ?? "").trim();
export function mergeRecordBlanks(now = {}, bak = {}, { fields = null } = {}) {
  const students = { ...(now?.students || {}) };
  const restored = [];
  const cleared = {}; // 지운 사람·시각: 백업에는 글이 있고 지금은 빈 칸
  Object.entries(bak?.students || {}).forEach(([sid, cells]) => {
    Object.entries(cells || {}).forEach(([field, cell]) => {
      if (fields && !fields.includes(field)) return;
      if (!textOf(cell)) return;
      const cur = students[sid]?.[field];
      if (textOf(cur)) return;
      students[sid] = { ...(students[sid] || {}), [field]: { ...cell } };
      restored.push({ sid, field });
      if (cur) { const k = `${cur.by || "알 수 없음"}|${String(cur.at || "").slice(0, 16)}`; cleared[k] = (cleared[k] || 0) + 1; }
    });
  });
  return { merged: { ...(now || {}), students }, restored, cleared: Object.entries(cleared).map(([k, n]) => { const [by, at] = k.split("|"); return { by, at, n }; }) };
}
export const isRecordKey = key => /^kd_rec_(hr|sj)_v1:/.test(String(key || ""));
export const recordLabel = key => { const m = String(key || "").match(/^kd_rec_hr_v1:(\d{4}):(\d)-(\w+)$/); if (m) return `생기부 학급담임 · ${m[1]}학년도 ${m[2]}학년 ${m[3]}반`; const s = String(key || "").match(/^kd_rec_sj_v1:(\d{4}):(.+)$/); return s ? `생기부 교과 · ${s[1]}학년도 ${s[2]}` : ""; };
