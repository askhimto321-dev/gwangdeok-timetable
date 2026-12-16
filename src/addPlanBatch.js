// 차시별 값만 고친다. 학년 공통 프로그램과 과목의 운영 방법은 별도 설정에서 관리한다.
export const PLAN_COLUMNS = { date: "운영일", topic: "학습 내용", link: "콘텐츠 링크", teacher: "담당 교사" };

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
    const header = grid[0].map(name => columns.find(k => PLAN_COLUMNS[k].replace(/\s/g, "") === name.replace(/\s/g, "")));
    const withHeader = header.every(Boolean);
    if (withHeader) grid.shift();
    const keys = withHeader ? header : columns.slice(columns.indexOf(column));
    if (new Set(keys).size !== keys.length) return { error: "첫 줄에 같은 열 이름이 두 번 있습니다." };
    if (grid.some(row => row.length > keys.length)) return { error: "열 수가 맞지 않습니다. 복사 범위와 첫 열을 확인하세요." };
    if (grid.length > slots.length) return { error: `선택한 ${slots.length}차시보다 붙여넣은 ${grid.length}행이 많습니다.` };
    inputs = grid.map(row => Object.fromEntries(row.map((v, i) => [keys[i], v])));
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
      if (field === "link" && !/^https?:\/\/\S+$/i.test(value)) return { error: `${i + 1}차시 콘텐츠 링크를 확인하세요.` };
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
