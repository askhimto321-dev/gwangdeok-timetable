// 학사일정 파일 불러오기: 엑셀/CSV 첫 시트에서 '날짜(시작일)·종료일·일정·구분' 열을 찾아 일정 목록으로 바꿉니다.
// 날짜는 엑셀 날짜값, 2026-03-03, 2026.3.3, 2026/3/3, 20260303 형식을 받습니다.
const pad = n => String(n).padStart(2, "0");
const iso = (y, m, d) => {
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d ? `${y}-${pad(m)}-${pad(d)}` : "";
};
export function normalizeCalendarDate(value) {
  if (value == null || value === "") return "";
  // 엑셀 라이브러리가 만든 Date는 한국 시간대에서 옛 표준시(+8:27:52) 보정 때문에 전날 23:59로 당겨질 수 있어
  // 12시간을 더한 뒤 날짜만 취합니다(정상 자정 값은 그대로 같은 날).
  if (value instanceof Date && !Number.isNaN(value.getTime())) { const fixed = new Date(value.getTime() + 12 * 3600000); return iso(fixed.getFullYear(), fixed.getMonth() + 1, fixed.getDate()); }
  if (typeof value === "number" && value > 20000 && value < 80000) {
    const date = new Date(Date.UTC(1899, 11, 30) + Math.round(value) * 86400000);
    return iso(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate());
  }
  const text = String(value).trim();
  let m = text.match(/^(\d{4})\s*[-./년]\s*(\d{1,2})\s*[-./월]\s*(\d{1,2})(?!\d)/);
  if (m) return iso(+m[1], +m[2], +m[3]);
  m = text.match(/^(\d{4})(\d{2})(\d{2})$/);
  if (m) return iso(+m[1], +m[2], +m[3]);
  return "";
}
const HEAD = {
  date: /^(날짜|일자|시작일|시작|date)$/i,
  end: /^(종료일|종료|끝|end)$/i,
  label: /^(일정|행사|내용|일정명|label|title)$/i,
  kind: /^(구분|종류|분류|type)$/i,
};
export function parseCalendarRows(rows = []) {
  const clean = v => String(v ?? "").replace(/\s/g, "");
  const headerIndex = rows.findIndex(row => (row || []).some(cell => HEAD.date.test(clean(cell))) && (row || []).some(cell => HEAD.label.test(clean(cell))));
  if (headerIndex < 0) return { events: [], errors: ["'날짜'와 '일정' 열이 있는 머리글 줄을 찾지 못했습니다."] };
  const header = rows[headerIndex].map(clean);
  const col = key => header.findIndex(cell => HEAD[key].test(cell));
  const c = { date: col("date"), end: col("end"), label: col("label"), kind: col("kind") };
  const events = [], errors = [];
  rows.slice(headerIndex + 1).forEach((row, index) => {
    const label = String(row?.[c.label] ?? "").trim();
    const rawDate = row?.[c.date];
    const rawEnd = c.end >= 0 ? row?.[c.end] : "";
    if (![label, rawDate, rawEnd, row?.[c.kind]].some(v => String(v ?? "").trim())) return;
    const date = normalizeCalendarDate(rawDate);
    if (!date || !label) { errors.push(`${headerIndex + index + 2}행: 날짜 또는 일정이 비어 있거나 형식이 맞지 않습니다.`); return; }
    const endDate = normalizeCalendarDate(rawEnd);
    if (String(rawEnd ?? "").trim() && (!endDate || endDate < date)) {
      errors.push(`${headerIndex + index + 2}행 종료일을 확인해 주세요. 시작일보다 빠르거나 없는 날짜입니다.`);
      return;
    }
    events.push({ id: `ev-${date}-${events.length}`, date, ...(endDate ? { endDate } : {}), label: label.slice(0, 30), ...(c.kind >= 0 && row?.[c.kind] ? { kind: String(row[c.kind]).trim() } : {}) });
  });
  events.sort((a, b) => a.date.localeCompare(b.date));
  return { events, errors };
}
// '개학식'·'입학식' 일정으로 1·2학기 개학일을 추정합니다(2~4월 → 1학기, 7~9월 → 2학기).
export function semesterStartsFromEvents(events = []) {
  const starts = {};
  events.filter(event => /개학/.test(event.label)).forEach(event => {
    const month = Number(event.date.slice(5, 7));
    if (month >= 2 && month <= 4 && !starts.sem1Start) starts.sem1Start = event.date;
    if (month >= 7 && month <= 9 && !starts.sem2Start) starts.sem2Start = event.date;
  });
  return starts;
}

// 파일을 연 시점에는 편집 중인 목록만 합친다. 날짜 미입력 행과 기존 일정의 식별자를 유지한다.
export function mergeCalendarDraft(current, incoming) {
  const key = row => row.date + "|" + String(row.label || "").trim();
  const fresh = new Set(incoming.map(key));
  const kept = current.filter(row => !row.date || !fresh.has(key(row)));
  const known = new Map(current.map(row => [key(row), row]));
  const replaced = current.filter(row => fresh.has(key(row)));
  if (incoming.length !== fresh.size || replaced.length !== new Set(replaced.map(key)).size) {
    throw new Error("날짜와 이름이 같은 일정이 여러 건입니다. 일정 이름을 구분해 주세요.");
  }
  const used = new Set(kept.map(row => row.id));
  const next = incoming.map(row => {
    const old = known.get(key(row));
    const base = old?.id || row.id;
    let id = base;
    for (let suffix = 1; used.has(id); suffix++) id = base + "-" + suffix;
    used.add(id);
    // 파일의 빈 선택 칸으로 입력해 둔 기간과 구분을 지우지 않는다.
    return { ...old, ...row, id };
  });
  return [...kept, ...next].sort((a, b) => String(a.date || "").localeCompare(String(b.date || "")));
}


// 누락된 초안을 조용히 제외하면 해당 일정이 삭제된 것으로 저장될 수 있다.
export function calendarRowIssue({date, label, endDate}) {
  if (!date || normalizeCalendarDate(date) !== date) return "시작일을 확인해 주세요.";
  if (!String(label || "").trim()) return "일정 이름을 입력해 주세요.";
  if (endDate && (normalizeCalendarDate(endDate) !== endDate || endDate < date)) {
    return "종료일을 확인해 주세요. 시작일보다 빠르거나 없는 날짜입니다.";
  }
  return "";
}

export function calendarChanges(current, next) {
  const byId = new Map(next.map(item => [item.id, item]));
  const describe = row => [row.label, row.date, row.endDate && row.endDate !== row.date ? " ~ " + row.endDate : "", row.kind].filter(Boolean).join(" ");
  return current.flatMap(row => {
    const after = byId.get(row.id);
    if (!after) return [`${describe(row)} → 삭제`];
    if (row.date === after.date && (row.endDate || row.date) === (after.endDate || after.date) && (row.kind || "") === (after.kind || "")) return [];
    return [`${describe(row)} → ${describe(after)}`];
  });
}
