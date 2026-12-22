// 날짜 표시만 통일한다. 확인서와 나이스의 원래 값은 대조와 저장에 그대로 쓴다.
function dateParts(value) {
  const text = String(value ?? "").trim();
  if (!text || /^(?:[\s.\-–—―−~]+|0000-00-00|N\/A|없음|미입력)$/i.test(text)) return null;
  const match = /^(\d{4})[-./](\d{1,2})[-./](\d{1,2})\.?$/.exec(text);
  if (!match) return { full: text, short: text };
  const [, year, month, day] = match;
  return {
    year,
    full: `${year}.${month.padStart(2, "0")}.${day.padStart(2, "0")}.`,
    short: `${Number(month)}.${Number(day)}`,
  };
}

export const neisDot = value => dateParts(value)?.full || "";

export function volunteerPeriod(start, end, { compact = false, multiline = false } = {}) {
  const from = dateParts(start), to = dateParts(end);
  if (!from) return to ? `종료 ${to.full}` : "";
  if (!to || from.full === to.full) return compact ? from.short : from.full;
  const showYear = compact && from.year && to.year && from.year !== to.year;
  const show = d => !compact ? d.full : showYear ? `${d.year.slice(-2)}.${d.short}` : d.short;
  return show(from) + (multiline ? "\n~ " : " ~ ") + show(to);
}

export const shortPeriod = (start, end) => volunteerPeriod(start, end, { compact: true });

// 학생별 대조 표. 단일 날짜는 두 칸의 가운데에 한 번만 표시한다.
export function ledgerDates(start, end, { split = false } = {}) {
  const from = neisDot(start), to = neisDot(end);
  if (!split && (!to || from === to)) return [from || "–"];
  return [from || "–", to || "–"];
}
