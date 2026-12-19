import { assertGradeYear } from "./gradeYear.js";

// 학적(학생 명렬표) 엑셀 → 학생 명단(roster).
// 1학년처럼 이동수업이 없는 학년은 출석부 시트가 없어 명단을 만들 수 없었습니다.
// 시트마다 '성명/이름'과 ('학번' 또는 '반'+'번호')가 있는 머리글 줄을 찾아 읽습니다.
// 학번이 없으면 학년 + 반(2자리) + 번호(2자리)로 만듭니다(예: 1학년 3반 7번 → 10307).

const clean = value => String(value ?? "").replace(/\s+/g, "").trim();
const HEADERS = {
  sid: ["학번"],
  name: ["성명", "이름", "학생명", "학생이름"],
  grade: ["학년"],
  class: ["반", "학급"],
  number: ["번호", "출석번호", "번", "구분"],
  gender: ["성별"],
  status: ["학적상태", "학적변동", "상태", "비고"],
};
const toInt = value => {
  const match = String(value ?? "").match(/\d+/);
  return match ? Number(match[0]) : null;
};

function findHeader(rows) {
  for (let r = 0; r < Math.min(rows.length, 30); r++) {
    const row = (rows[r] || []).map(clean);
    const col = {};
    Object.entries(HEADERS).forEach(([key, names]) => {
      // 이름 목록 순서가 우선순위('구분'은 '번호'가 없을 때만 번호로 씀)
      for (const want of names) { const index = row.indexOf(want); if (index >= 0) { col[key] = index; break; } }
    });
    if (col.name != null && (col.sid != null || (col.class != null && col.number != null))) return { at: r, col };
  }
  return null;
}

// sheets: [{ name, rows: [[...]] }], grade: "1"
// → { roster: { sid: {name, class, number, gender} }, count, sheetsUsed, skipped: [문장], otherGrade }
export function parseRegisterSheets(sheets = [], grade = "", workYear) {
  const roster = {};
  const skipped = [];
  let sheetsUsed = 0;
  let otherGrade = 0;
  let serialNumber = false;
  const left = /전출|자퇴|퇴학|제적|유학|면제/;
  sheets.forEach(sheet => {
    const rows = sheet.rows || [];
    const header = findHeader(rows);
    if (!header) return;
    sheetsUsed += 1;
    const { at, col } = header;
    if (workYear != null) {
      assertGradeYear(sheet.name, workYear);
      assertGradeYear(rows.slice(0, at + 1).flat().join(" "), workYear);
    }
    // '구분'·'번호'가 반마다 다시 1부터 시작하지 않는 연번(1~263)이면 출석번호가 아니므로 쓰지 않습니다.
    // (반배정 명단의 순서는 실제 NEIS 번호와 달라, 추정하면 다른 학생 성적이 연결될 수 있습니다.)
    if (col.number != null) {
      const values = rows.slice(at + 1).map(row => toInt((row || [])[col.number])).filter(value => value != null);
      if (values.length && Math.max(...values) > 60) { serialNumber = true; delete col.number; }
    }
    for (let r = at + 1; r < rows.length; r++) {
      const row = rows[r] || [];
      const name = String(row[col.name] ?? "").normalize("NFC").trim();
      if (!name || clean(name) === "성명") continue;
      if (col.status != null && left.test(String(row[col.status] ?? ""))) { skipped.push(`${name}: ${String(row[col.status]).trim()} (제외)`); continue; }
      let sid = col.sid != null ? String(toInt(row[col.sid]) ?? "") : "";
      const classNo = col.class != null ? toInt(row[col.class]) : null;
      const number = col.number != null ? toInt(row[col.number]) : null;
      const rowGrade = col.grade != null ? toInt(row[col.grade]) : null;
      if (!sid && classNo != null && number != null) {
        const g = rowGrade ?? toInt(grade);
        if (g != null) sid = `${g}${String(classNo).padStart(2, "0")}${String(number).padStart(2, "0")}`;
      }
      if (!/^\d{5}$/.test(sid)) { skipped.push(`${name}: 학번·번호 없음`); continue; }
      if (rowGrade != null && rowGrade !== Number(sid[0])) throw new Error(`${sheet.name} ${r+1}행의 학번과 학년이 다릅니다.`);
      if (grade && sid.charAt(0) !== String(grade)) { otherGrade += 1; continue; }
      const room = Number(sid.slice(1,3)), seat = Number(sid.slice(3));
      if (!room || room > 30 || !seat || (classNo != null && classNo !== room) || (number != null && number !== seat)) {
        throw new Error(`${sheet.name} ${r+1}행의 학번과 반·번호를 확인해 주세요.`);
      }
      // 과목별 성적표의 반복 행은 한 학생으로 모으고, 나중 행의 빈칸으로 앞 행을 지우지 않는다.
      if (roster[sid] && roster[sid].name !== name) throw new Error(`${sheet.name} ${r+1}행에 같은 학번의 이름이 다르게 입력되었습니다.`);
      roster[sid] = {
        ...roster[sid],
        name, class:room, number:seat,
        ...(col.gender != null && row[col.gender] ? { gender: String(row[col.gender]).trim() } : {}),
      };
    }
  });
  return { roster, count: Object.keys(roster).length, sheetsUsed, skipped, otherGrade, serialNumber };
}
