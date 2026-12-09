// '8/14(금)' · '2026-08-14' · '2026.8.14' → 나이스 모양 '2026.08.14.' (3월~12월은 그 학년도, 1~2월은 다음 해)
export function neisDate(raw, schoolYear) {
  const s = String(raw || "").trim();
  let y = null, m = null, d = null;
  let hit = s.match(/(\d{4})[-./]\s*(\d{1,2})[-./]\s*(\d{1,2})/);
  if (hit) [, y, m, d] = hit.map(Number);
  else if ((hit = s.match(/(\d{1,2})\s*[/.월]\s*(\d{1,2})/))) { m = Number(hit[1]); d = Number(hit[2]); y = m <= 2 ? Number(schoolYear) + 1 : Number(schoolYear); }
  if (!m || !d) return s;
  return `${y}.${String(m).padStart(2, "0")}.${String(d).padStart(2, "0")}.`;
}


// 요일: '2026.08.21.' → '금'
export function neisWeekday(nd) { const m = String(nd || "").match(/^(\d{4})\.(\d{2})\.(\d{2})\.$/); if (!m) return ""; return "일월화수목금토"[new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).getDay()]; }
