// 차시별 값만 고친다. 학년 공통 프로그램과 과목의 운영 방법은 별도 설정에서 관리한다.
export const PLAN_COLUMNS = { date: "운영일", topic: "학습 내용", link: "콘텐츠 링크", teacher: "담당 교사" };

// URL은 https:///path처럼 호스트가 비어도 경로를 호스트로 보정하므로 앞부분도 검사한다.
export function isContentLink(value) {
  const text = String(value ?? "").trim();
  if (!/^https?:\/\/[^/?#\s]/i.test(text) || /[\s\\]/.test(text)) return false;
  try {
    const url = new URL(text);
    return Boolean(url.hostname && url.hostname !== ".");
  } catch {
    return false;
  }
}

function normalDate(text) {
  const match = /^(\d{4})[./-]\s*(\d{1,2})[./-]\s*(\d{1,2})\.?$/.exec(text);
  if (!match) return "";
  const [, y, m, d] = match.map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d
    ? date.toISOString().slice(0, 10) : "";
}

export function batchRows(rows, { start = 1, end = rows.length, method = "", overwrite = false, values = {}, paste, column = "date" }) {
  const slots = rows.map((r, i) => i).filter(i => i + 1 >= start && i + 1 <= end && (!method || rows[i].method === method));
  if (!slots.length) return { error: "선택한 범위에 해당하는 차시가 없습니다." };
  const columns = Object.keys(PLAN_COLUMNS);
  let inputs;
  if (paste != null) {
    const grid = paste.replace(/\r\n?/g, "\n").split("\n").map(line => line.split("\t").map(v => v.trim()));
    while (grid.length && !grid.at(-1).some(Boolean)) grid.pop();
    if (!grid.length) return { error: "표에서 복사한 내용을 붙여넣으세요." };
    const names = { ...PLAN_COLUMNS, slot:"차시", method:"운영 방법" };
    const clean = value => value.replace(/\s/g,"").replace(/^시수$/,"차시");
    const header = grid[0].map(name => Object.keys(names).find(k => clean(names[k]) === clean(name)));
    const withHeader = header.every(Boolean);
    if (withHeader) grid.shift();
    const keys = withHeader ? header : columns.slice(columns.indexOf(column));
    if (new Set(keys).size !== keys.length) return { error: "첫 줄에 같은 열 이름이 두 번 있습니다." };
    if (grid.some(row => row.length > keys.length)) return { error: "열 수가 맞지 않습니다. 복사 범위와 첫 열을 확인하세요." };
    if (grid.length > slots.length) return { error: `선택한 ${slots.length}차시보다 붙여넣은 ${grid.length}행이 많습니다.` };
    inputs = [];
    for (const [i,row] of grid.entries()) {
      if (!row.some(Boolean)) continue;
      const input = Object.fromEntries(row.map((v, j) => [keys[j], v]));
      const n = keys.includes("slot") ? Number((input.slot || "").replace(/\s*(차시|시수)$/, "")) : slots[i]+1;
      const position = slots.indexOf(n-1);
      if (position < 0) return {error:`${i+1}행의 차시 번호와 적용 범위를 확인하세요.`};
      if (inputs[position]) return {error:`${n}차시가 중복되었습니다.`};
      const methods = {emo:/^정서(적)?지원(프로그램)?(\(학년공통\))?$/, task:/^보충과제(부여)?$/, online:/^온라인(콘텐츠수강)?$/};
      if (input.method && !methods[rows[n-1].method]?.test(clean(input.method))) return {error:`${n}차시 운영 방법이 계획서와 다릅니다.`};
      inputs[position] = input;
    }
  }
  const next = rows.slice();
  let count = 0, replaced = 0, kept = 0, skipped = 0;
  for (const [index, i] of slots.entries()) {
    const input = inputs ? inputs[index] : values;
    if (!input) continue;
    const row = rows[i];
    for (const field of columns) {
      let value = String(input[field] || "").trim();
      if (!value) continue;
      if ((field === "topic" && row.method === "emo") || (field === "link" && row.method !== "online")) {
        skipped++;
        continue;
      }
      if (field === "date") {
        value = normalDate(value);
        if (!value) return { error: `${i + 1}차시 운영일을 확인하세요. 연도부터 입력해 주세요.` };
      }
      if (field === "link" && !isContentLink(value)) return { error: `${i + 1}차시 콘텐츠 링크를 확인하세요.` };
      if (value === row[field]) continue;
      if (String(row[field] || "").trim()) {
        if (!overwrite) { kept++; continue; }
        replaced++;
      }
      next[i] = { ...next[i], [field]: value };
      count++;
    }
  }
  return { rows: next, count, replaced, kept, skipped, changed: slots.filter(i => next[i] !== rows[i]).map(i => i + 1) };
}
