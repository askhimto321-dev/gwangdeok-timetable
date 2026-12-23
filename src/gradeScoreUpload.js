import { readGradeTerm } from "./gradeResultFiles.js";
import { isAreaSheet, parseAreaSheet } from "./performanceAreas.js";

// 원본 파일을 읽을 때만 알 수 있는 중복과 변환 오류를 따로 둔다.
// 공동본·임시본·백업에 파일 점검 내역이나 원본 셀 값을 저장하지 않는다.
const issuesByFile = new WeakMap();
export function uploadStudentIssues(files) {
  return files.flatMap(file => issuesByFile.get(file) || []);
}

function checkSheet(XLSX, sheet, fileName) {
  const start = sheet["!ref"] ? XLSX.utils.decode_range(sheet["!ref"]).s : { r: 0, c: 0 };
  const address = (row, col) => XLSX.utils.encode_cell({ r: start.r + row, c: start.c + col });
  const seen = new Map();
  const issues = [];
  const note = (sid, reason, row, col) => {
    issues.push({ sid, fileName, reason, cells: address(row, col) });
  };
  const record = (sid, row, col) => {
    if (!/^[123]\d{4}$/.test(sid) || sid.slice(1, 3) === "00" || sid.endsWith("00")) {
      note("", "반·번호 형식 확인", row, col);
      return "";
    }
    if (!seen.has(sid)) seen.set(sid, []);
    seen.get(sid).push(address(row, col));
    return sid;
  };
  const finish = file => {
    for (const [sid, cells] of seen) {
      if (cells.length > 1) issues.push({ sid, fileName, reason: "같은 학번 중복", cells: cells.join(", ") });
    }
    // 중복 행 중 마지막에 읽힌 이름이 어느 학생의 것인지 추가로 추정하지 않는다.
    for (const issue of issues) issue.ambiguous = !issue.sid || seen.get(issue.sid)?.length > 1;
    if (issues.length) issuesByFile.set(file, issues);
    return file;
  };
  const fail = error => {
    finish(error);
    if (issues.length) {
      const examples = issues.slice(0, 3).map(i => [i.sid, i.cells, i.reason].filter(Boolean).join(" "));
      error.message += " " + examples.join(" · ") + (issues.length > 3 ? ` 외 ${issues.length - 3}건` : "");
    }
    throw error;
  };
  return { record, note, finish, fail };
}

function asNumber(value) {
  if (value == null || value === "") return null;
  const n = Number(String(value).replace(/,/g, "").trim());
  return Number.isFinite(n) ? n : null;
}
function text(value) { return String(value ?? "").trim(); }
function pad2(value) { return String(Number(value)).padStart(2, "0"); }
function normalizeToken(value) {
  return text(value).toLowerCase().replace(/[^0-9a-z가-힣]+/gi, "");
}
function stripSubject(value) {
  return text(value)
    .replace(/^.*?:/, "")
    .replace(/\(\s*\d+\s*\)\s*$/, "")
    .trim();
}
function parseYearSemesterGrade(rows, selected) {
  const head = rows.slice(0, 9).flat().map(text).filter(Boolean).join(" ");
  return { ...readGradeTerm(head, selected), head };
}
export function parseWrittenWorkbook(XLSX, workbook, fileName, selected) {
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: null, raw: true });
  const audit = checkSheet(XLSX, sheet, fileName);
  const { year, semester, grade, head } = parseYearSemesterGrade(rows, selected);
  const detail = rows.slice(0, 8).flat().map(text).find(value => /고사\s*:/.test(value) && /교과목\s*:/.test(value)) || head;
  const title = text(detail.match(/고사\s*:\s*(.+?)\s*교과목\s*:/)?.[1]) || text(fileName).replace(/\.xlsx?$/i, "") || "지필평가";
  const subject = stripSubject(detail.match(/교과목\s*:\s*(.+?)\s*만점\s*:/)?.[1] || "");
  const maxScore = asNumber(detail.match(/만점\s*:\s*([\d.]+)/)?.[1]) ?? 100;
  const headerIndex = rows.findIndex(row => row?.some(cell => normalizeToken(cell) === "반번호"));
  if (headerIndex < 0) throw new Error("지필평가의 '반번호' 표를 찾지 못했습니다.");
  const header = rows[headerIndex];
  const classColumns = [];
  for (let column = 1; column < header.length; column += 1) {
    const classNumber = asNumber(header[column]);
    if (classNumber == null) continue;
    classColumns.push({ column, classNumber: Number(classNumber) });
  }
  if (!classColumns.length) throw new Error("지필평가 반 정보를 읽지 못했습니다.");
  const students = {};
  for (let rowIndex = headerIndex + 1; rowIndex < rows.length; rowIndex += 1) {
    const row = rows[rowIndex] || [];
    const number = asNumber(row[0]);
    if (number == null || number < 1 || number > 99) {
      if (number != null && classColumns.some(({ column }) => text(row[column]))) {
        audit.note("", "번호 범위 확인", rowIndex, 0);
      }
      continue;
    }
    classColumns.forEach(({ column, classNumber }) => {
      const raw = row[column];
      if (raw == null || text(raw) === "") return;
      const score = asNumber(raw);
      const status = score == null ? text(raw) : "";
      const sid = grade ? `${grade}${pad2(classNumber)}${pad2(number)}` : `${pad2(classNumber)}${pad2(number)}`;
      audit.record(sid, rowIndex, column);
      students[sid] = {
        sid,
        classNumber,
        number: Number(number),
        score,
        status,
      };
    });
  }
  if (!Object.keys(students).length) audit.fail(new Error("지필평가 학생 점수를 읽지 못했습니다."));
  const id = `written:${year || "year"}:${semester || "sem"}:${grade || "grade"}:${normalizeToken(subject)}:${normalizeToken(title)}`;
  return audit.finish({
    id,
    kind: "written",
    fileName,
    title,
    subject: subject || "과목 미상",
    year,
    semester,
    grade,
    maxScore,
    weight: 25,
    students,
    uploadedAt: new Date().toISOString(),
  });
}
function parsePerformanceAreaHeader(value, index) {
  const raw = text(value);
  const match = raw.match(/^(.*?)\(\s*만점\s*([\d.]+)\s*,\s*([\d.]+)\s*%\s*\)\s*$/);
  if (match) {
    return { id: `area-${index}`, name: text(match[1]) || `수행 영역 ${index + 1}`, maxScore: Number(match[2]), weight: Number(match[3]), order: index };
  }
  return { id: `area-${index}`, name: raw || `수행 영역 ${index + 1}`, maxScore: 100, weight: 0, order: index };
}
// 이미 올린 한 파일(보통 한 반)만 새 파일로 바꾼다. 반이나 수행 영역이 다르면 바꾸지 않고 이유를 돌려준다.
// 지필 두 번의 비율을 아직 안 고쳤으면(처음 값 25·25) 수행평가를 뺀 나머지를 똑같이 나눕니다. 직접 고친 값은 그대로 둡니다.
export function spreadWrittenWeights(written, areas) {
  const rest = 100 - (areas || []).reduce((sum, area) => sum + (Number(area.weight) || 0), 0);
  if (written.length !== 2 || rest <= 0 || rest >= 100 || !written.every(item => Number(item.weight) === 25)) return written;
  return rest === 50 ? written : written.map(item => ({ ...item, weight: Math.round(rest * 50) / 100 }));
}

export function replacePerformanceFile(existing, file, others = []) {
  const classText = item => (item.classes || []).join(", ") + "반";
  const areaKey = item => (item.areas || []).map(area => normalizeToken(area.name) + ":" + area.maxScore).join("|");
  if (file.byArea) return { error: file.fileName + ": 영역별(전체 반) 파일이라 " + classText(existing) + " 파일과 바꿀 수 없습니다." };
  if (classText(existing) !== classText(file)) return { error: file.fileName + ": " + classText(file) + " 파일이라 " + classText(existing) + " 자리에 넣지 않았습니다." };
  if (others.some(item => areaKey(item) !== areaKey(file))) return { error: file.fileName + ": 다른 반과 수행평가 영역명 또는 만점이 달라 바꾸지 않았습니다." };
  const old = existing.areas || [];
  return { item: { ...file, id: existing.id, areas: file.areas.map((area, index) => ({ ...area, weight: old[index]?.weight ?? area.weight })) } };
}

export function parsePerformanceWorkbook(XLSX, workbook, fileName, selected) {
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: null, raw: true });
  const audit = checkSheet(XLSX, sheet, fileName);
  const { year, semester, grade, head } = parseYearSemesterGrade(rows, selected);
  const subjectLine = rows.slice(0, 8).flat().map(text).find(value => /교과목\s*:/.test(value)) || head;
  const subject = stripSubject(subjectLine.match(/교과목\s*:\s*(.+)$/)?.[1] || "");
  // 교과목별일람표조회-전체학급(영역 하나 · 반 전체)도 받아요.
  if (isAreaSheet(rows)) {
    try {
      const item = parseAreaSheet(rows, { year, semester, grade, subject: subject || "과목 미상" }, fileName,
        (sid, row, col, score) => {
          const validId = audit.record(sid, row, col);
          if (validId && score == null) audit.note(validId, "수행 점수 숫자 형식 확인", row, col);
        });
      return audit.finish(item);
    } catch (error) {
      audit.fail(error);
    }
  }
  const headerIndex = rows.findIndex(row => row?.some(cell => normalizeToken(cell) === "반번호") && row?.some(cell => normalizeToken(cell) === "성명"));
  if (headerIndex < 0) throw new Error("수행평가의 '반/번호·성명' 표를 찾지 못했습니다.");
  const header = rows[headerIndex];
  const totalColumn = header.findIndex(cell => normalizeToken(cell) === "합계");
  if (totalColumn < 4) throw new Error("수행평가 합계 열을 찾지 못했습니다.");
  const areas = [];
  for (let column = 3; column < totalColumn; column += 1) areas.push({ ...parsePerformanceAreaHeader(header[column], areas.length), column });
  const students = {};
  const classSet = new Set();
  for (let rowIndex = headerIndex + 1; rowIndex < rows.length; rowIndex += 1) {
    const row = rows[rowIndex] || [];
    const classNumberText = text(row[0]);
    const match = classNumberText.match(/(\d+)\s*\/\s*(\d+)/);
    if (!match) {
      if (/^[\d/ -]+$/.test(classNumberText) && text(row[2])) audit.note("", "반·번호 형식 확인", rowIndex, 0);
      continue;
    }
    const classNumber = Number(match[1]);
    const number = Number(match[2]);
    classSet.add(classNumber);
    const sid = grade ? `${grade}${pad2(classNumber)}${pad2(number)}` : `${pad2(classNumber)}${pad2(number)}`;
    const validId = audit.record(sid, rowIndex, 0);
    const scores = {};
    areas.forEach(area => {
      const raw = row[area.column];
      scores[area.id] = asNumber(raw);
      if (validId && text(raw) && scores[area.id] == null) {
        audit.note(validId, "수행 점수 숫자 형식 확인", rowIndex, area.column);
      }
    });
    if (validId && text(row[totalColumn]) && asNumber(row[totalColumn]) == null) {
      audit.note(validId, "수행 합계 숫자 형식 확인", rowIndex, totalColumn);
    }
    students[sid] = {
      sid,
      classNumber,
      number,
      neisId: text(row[1]),
      name: text(row[2]),
      scores,
      total: asNumber(row[totalColumn]),
      note: text(row[totalColumn + 1]),
    };
  }
  if (!Object.keys(students).length) audit.fail(new Error("수행평가 학생 점수를 읽지 못했습니다."));
  const classes = Array.from(classSet).sort((a, b) => a - b);
  const classToken = classes.join("-") || "class";
  const id = `performance:${year || "year"}:${semester || "sem"}:${grade || "grade"}:${normalizeToken(subject)}:${classToken}`;
  return audit.finish({
    id,
    kind: "performance",
    fileName,
    subject: subject || "과목 미상",
    year,
    semester,
    grade,
    classes,
    areas: areas.map(({ column, ...area }) => area),
    students,
    uploadedAt: new Date().toISOString(),
  });
}
