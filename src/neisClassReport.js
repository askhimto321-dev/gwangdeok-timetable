// NEIS '전과목 성적 일람표 (받은점수기준)' → parseSemesterSheet와 같은 학기 성적 구조.
import { inferCategory, inferSubjectType, normalizeCategory } from "./gradeEngine.js";

const text = value => String(value ?? "").replace(/\s+/g, " ").trim();
const compact = value => text(value).replace(/\s/g, "");
const num = value => text(value) && Number.isFinite(Number(value)) ? Number(value) : null;
const FIELDS = new Map(Object.entries({
  합계: "raw", 원점수: "score", 과목평균: "subjectAverage", 성취도: "achievement",
  석차등급: "grade", "석차(동석차수)": "rank", 수강자수: "classSize",
}));

export function isNeisClassReport(rows = []) {
  return rows.slice(0, 8).some(row => (row || []).some(cell => /성적일람표/.test(compact(cell))));
}

// 한 시트 안에서 인쇄 쪽마다 과목과 열 위치가 달라진다. 마지막 쪽은 한 과목의 석차 열만 남을 수도 있다.
function reportPages(rows) {
  const pages = [];
  rows.forEach((row, index) => {
    if (!row || num(row[0]) != null) return;
    const marked = compact(row[0]).startsWith("평가방법");

    const blocks = [];
    row.forEach((cell, col) => {
      if (col < 2) return;
      const m = text(cell).match(/^([^%]+?)\s*\((\d+)\)$/);
      if (m) blocks.push({col, subject: text(m[1]), credit: Number(m[2])});
    });
    if (marked && !blocks.length) throw new Error(`${index+1}행의 일람표 과목과 학점을 확인해 주세요.`);
    if (blocks.length && (marked || blocks.length > 1 || (!text(row[0]) && !text(row[1])))) pages.push({index, blocks, marked});
  });
  // 표시가 있는 양식에서는 평가 항목명 끝의 괄호를 과목 학점으로 잘못 읽지 않는다.
  return pages.some(page => page.marked) ? pages.filter(page => page.marked) : pages;
}

function pageColumns(rows, page, end) {
  const {index, blocks} = page;
  for (let r=index+1; r<end; r++) {
    const row = rows[r] || [];
    if (num(row[0]) != null) break;
    const header = row.map(compact);
    if (!header.some(cell => FIELDS.has(cell)) && !/번호.*(성명|이름)/.test(header.slice(0,2).join(""))) continue;
    const columns = [];
    blocks.forEach((block, i) => {
      const stop = blocks[i+1]?.col ?? header.length;
      for (let col=block.col; col<stop; col++) {
        const field = FIELDS.get(header[col]);
        if (field) columns.push({col, block, field});
      }
    });
    return {start:r+1, columns};
  }
  throw new Error(`${index+1}행 아래의 성적 항목을 읽을 수 없습니다. 일람표가 잘리지 않았는지 확인해 주세요.`);
}

function semesterSubject({subject, credit}, values) {
  const raw = num(values.raw), score = num(values.score);
  if (raw == null && score == null) return null;
  const average = num(values.subjectAverage), grade = num(values.grade);
  return {
    subject, credit,
    category: normalizeCategory(inferCategory(subject), subject),
    subjectType: inferSubjectType(subject),
    raw, score,
    ...(average != null && average >= 0 && average <= 100 ? {subjectAverage:average} : {}),
    achievement: text(values.achievement) || null,
    grade, grade5: grade, rank: values.rank ?? null, classSize: values.classSize ?? null,
  };
}

export function parseNeisClassReport(rows = []) {
  if (!isNeisClassReport(rows)) return null;
  const pages = reportPages(rows);
  if (!pages.length) return null;
  let grade = null, classNo = null, semester = null, year = null;
  // 쪽마다 학급 머리말을 반복하는 양식에서 다른 반이나 다른 기간이 섞이면 중단한다.
  rows.forEach((row, i) => {
    if (!row || num(row[0]) != null) return;
    const label = row.map(compact).join(" ");
    const gc = label.match(/([1-3])학년0*(\d{1,2})반/);
    const y = label.match(/(20\d{2})학년도/);
    const sem = i < pages[0].index || y || gc ? label.match(/제?([12])학기/) : null;
    if ((gc && grade && (grade!==+gc[1] || classNo!==+gc[2])) ||
        (y && year && year!==+y[1]) || (sem && semester && semester!==+sem[1])) {
      throw new Error(`${i+1}행에 다른 학년도·학기 또는 학급의 일람표가 있습니다. 반별 파일을 확인해 주세요.`);
    }
    if (gc) { grade=+gc[1]; classNo=+gc[2]; }
    if (y) year=+y[1];
    if (sem) semester=+sem[1];
  });
  if (!grade || !classNo) return null;

  const subjects = new Map(), roster = new Map(), fields = new Set();
  pages.forEach((page, p) => {
    const end = pages[p+1]?.index ?? rows.length;
    const {start, columns} = pageColumns(rows, page, end);
    for (const column of columns) fields.add(column.field);
    for (const block of page.blocks) {
      const key = compact(block.subject);
      if (subjects.has(key) && subjects.get(key).credit !== block.credit)
        throw new Error(`${page.index+1}행에 같은 과목의 학점이 다릅니다.`);
      if (!subjects.has(key)) subjects.set(key, block);
    }
    const seen = new Set();
    for (let r=start; r<end; r++) {
      const row = rows[r] || [];
      const number = num(row[0]), name = text(row[1]);
      if (number == null) continue;
      if (!name || !Number.isInteger(number) || number<1 || number>99)
        throw new Error(`${r+1}행의 일람표 번호와 성명을 확인해 주세요.`);
      if (seen.has(number)) throw new Error(`${r+1}행의 일람표 번호가 중복되었습니다.`);
      seen.add(number);
      if (!roster.has(number)) roster.set(number, {name, courses:new Map()});
      const student = roster.get(number);
      if (student.name !== name) throw new Error(`${r+1}행에 같은 번호의 성명이 다릅니다.`);
      // 번호가 같은 다른 쪽의 새 과목이나, 쪽 경계에서 분리된 같은 과목의 나머지 열만 합친다.
      for (const block of page.blocks) {
        const key = compact(block.subject);
        if (!student.courses.has(key)) student.courses.set(key, {});
      }
      for (const {col, block, field} of columns) {
        const values = student.courses.get(compact(block.subject));
        if (Object.hasOwn(values, field))
          throw new Error(`${r+1}행에 같은 학생의 과목별 성적 항목이 중복되었습니다.`);
        // 공란(예체능의 빈 등급 등)과 쪽이 잘려 열 자체가 없는 경우를 구별한다.
        values[field] = text(row[col]) ? row[col] : null;
      }
    }
    if (!seen.size) throw new Error(`${page.index+1}행 아래에 일람표 학생이 없습니다.`);
  });
  if (!fields.has("raw") && !fields.has("score"))
    throw new Error("합계 또는 원점수 열을 찾지 못했습니다. 일람표의 모든 쪽을 함께 내려받아 주세요.");
  const students = {};
  for (const [number, {name, courses}] of roster) {
    const sid = `${grade}${String(classNo).padStart(2,"0")}${String(number).padStart(2,"0")}`;
    const results = [];
    for (const [key, values] of courses) {
      if (pages.length > 1 && !Object.keys(values).length)
        throw new Error("평가 항목만 있고 성적 열이 없는 과목이 있습니다. 일람표의 모든 쪽을 함께 내려받아 주세요.");
      const item = semesterSubject(subjects.get(key), values);
      if (!item) {
        if (pages.length > 1 && Object.values(values).some(value => value != null))
          throw new Error("점수 없이 성적 일부만 있는 과목이 있습니다. 일람표의 모든 쪽을 함께 내려받아 주세요.");
        continue;
      }
      if (["score", "classSize"].some(field => fields.has(field) && !Object.hasOwn(values, field)))
        throw new Error("과목 성적 열이 일부만 있습니다. 일람표의 모든 쪽을 함께 내려받아 주세요.");
      results.push(item);
    }
    students[sid] = {name, grade, class:classNo, number, subjects:results};
  }
  return {grade, classNo, semester, students, subjects:Array.from(subjects.values(), block=>block.subject)};
}

// 선택 과목이 달라도 학생별 수강 과목 수와 학점이 같으면 함께 보여 준다.
export function neisCourseLoads(students) {
  const groups = new Map();
  for (const student of Object.values(students)) {
    const count = student.subjects.length;
    const credits = student.subjects.reduce((sum, item) => sum + item.credit, 0);
    const key = `${count}:${credits}`;
    if (!groups.has(key)) groups.set(key, { classes: new Set(), students: 0, count, credits });
    const group = groups.get(key);
    group.classes.add(student.class);
    group.students++;
  }
  return Array.from(groups.values(), group => ({
    ...group, classes: [...group.classes].sort((a,b) => a-b),
  })).sort((a,b) => a.classes[0] - b.classes[0] || b.count - a.count || b.credits - a.credits);
}
