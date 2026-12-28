// 학교 양식 '추가학습 출석부 및 참여시수 총괄표'를 원본 표 모양 그대로 채운다.
// 1구역은 담당교사별 출석부, 2구역은 과목별 총괄표다.
// 날짜와 참여시간은 홈페이지에서 정한 만큼 적는다. 운영시수는 차시마다 1이다.
import { cellsOf, escXml, planHoursError, rowsOf, setCellText, splice, tablesOf, unzip, blackText, defaultSplit } from "./addPlanHwpx.js";
import { packSections } from "./addBookHwpx.js";
import { hoursIn, methodHours, printDates } from "./addDates.js";

// 출석부의 차시 순서와 이름(양식 예시 순서)
const METHODS = [["task", "보충과제"], ["emo", "정서지원"], ["online", "온라인 콘텐츠"]];
const FIRST = 4, SESSIONS = 12, HEAD = 4; // 첫 차시 열 · 원본 차시 수 · 머리글 줄 수
export const PAGE_STUDENTS = 7, SUM_ROWS = 40; // 한 쪽에 들어가는 학생 수
const BLANK_STUDENTS = 6, SUM_ROW_MAX = 2150; // 명단이 없을 때 남기는 학생 칸 · 총괄표 한 줄의 가장 큰 높이

// 양식 뒤에 붙은 작성 메모
export const ATTEND_MEMO = [
  ["출석부 · 담당교사", "지도교사별로 각각 작성하되, 운영방법에 따른 시수는 과목별 추가학습 운영 계획에 따라 작성"],
  ["출석부 · 서명", "학생들이 직접 볼펜으로 서명"],
  ["출석부 · 차시", "학점에 따라 칸 조정 가능 (4학점 12차시, 3학점 9차시, 2학점 6차시)"],
  ["출석부 · 보충과제", "부여 가능 날짜는 12.14.(월)~12.31.(목) 중 학생이 등교한 날"],
  ["출석부 · 날짜와 시수", "날짜, 운영시수, 참여시간은 출력물에 교사가 수기로 작성"],
  ["총괄표", "지도교사별로 작성한 내용을 토대로 과목 대표 교사가 파일로 작성한 후 제출"],
];

const num = (xml, name) => Number(xml.match(new RegExp(`${name}="(\\d+)"`))?.[1]);
// 줄 배치 정보에도 height가 있어 칸 크기는 cellSz에서만 읽는다.
const size = (cell, name) => num(cell.match(/<hp:cellSz [^>]*>/)[0], name);
const place = (cell, col, row) => cell.replace(/<hp:cellAddr [^>]*\/>/, `<hp:cellAddr colAddr="${col}" rowAddr="${row}"/>`);
const parse = tbl => rowsOf(tbl).map(r => { const row = tbl.slice(...r); return cellsOf(row).map(c => row.slice(...c)); });
const chunk = (list, size) => Array.from({ length: Math.max(1, Math.ceil(list.length / size)) }, (_, i) => list.slice(i * size, (i + 1) * size));
const bySid = (a, b) => String(a.sid).localeCompare(String(b.sid), "ko", { numeric: true });

// 표를 글 너비에 꼭 맞춰 제목·담당교사 줄과 좌우 끝을 나란히 한다.
function pageWidth(xml) {
  const page = xml.match(/<hp:pagePr [\s\S]*?<\/hp:pagePr>/)[0];
  return num(page, page.includes('"NARROWLY"') ? "height" : "width") - num(page, "left") - num(page, "right");
}
const setHeight = (cell, height) => cell.replace(/(<hp:cellSz [^>]*height=")\d+"/, `$1${height}"`);
const setWidth = (cell, width) => cell.replace(/(<hp:cellSz width=")\d+"/, `$1${width}"`);
// 한 줄로 쓰는 칸: 좌우 여백을 줄이고, 그래도 넘치면 한글이 글자를 좁혀 한 줄에 맞춘다.
const oneLine = cell => cell.replace(/hasMargin="\d"/, 'hasMargin="1"').replace(/lineWrap="\w+"/, 'lineWrap="SQUEEZE"')
  .replace(/(<hp:cellMargin left=")\d+(" right=")\d+"/, '$1100$2100"');
// 이름 다섯 글자까지는 원래 크기, 더 길면 작은 글자(8pt)로 쓴다.
const SMALL = 36;
const nameCell = (cell, name = "") => oneLine(setCellText(cell, name, null, String(name).length > 5 ? SMALL : null));

function rebuild(tbl, rows, widths) {
  // 한 줄 높이 = 그 줄에서 한 줄짜리 칸의 높이
  const height = rows.reduce((n, row) => n + size(row.find(c => num(c, "rowSpan") === 1), "height"), 0);
  return tbl.replace(/<hp:tr>[\s\S]*<\/hp:tr>/, () => rows.map(row => `<hp:tr>${row.join("")}</hp:tr>`).join(""))
    .replace(/rowCnt="\d+" colCnt="\d+"/, `rowCnt="${rows.length}" colCnt="${widths.length}"`)
    .replace(/(<hp:sz width=")\d+(" widthRelTo="\w+" height=")\d+"/, (_, a, b) => `${a}${widths.reduce((n, w) => n + w, 0)}${b}${height}"`);
}
function heading(xml, { year, sem, subject }) {
  return xml.replace(/<hp:t>\d{4}학년도 \d학기 \( <\/hp:t>/, `<hp:t>${Number(year)}학년도 ${Number(sem)}학기 ( </hp:t>`)
    .replace("<hp:t>통합과학2</hp:t>", () => `<hp:t>${escXml(subject)}</hp:t>`);
}
// 칸 너비와 줄 수가 달라지므로 줄 배치는 한글이 다시 계산한다.
const relayout = xml => xml.replace(/<hp:linesegarray>[\s\S]*?<\/hp:linesegarray>/g, "");

export function sessionMethods(plan) {
  const split = plan.split || defaultSplit(plan.credit);
  return METHODS.flatMap(([key, name]) => Array(Number(split[key]) || 0).fill(name));
}

// 담당교사마다 한 묶음. 담당교사를 모르는 학생은 이름을 비운 출석부에 모은다.
export function attendancePages(targets = []) {
  const groups = new Map();
  targets.slice().sort(bySid).forEach(t => {
    const teacher = String(t.teacher || "").trim();
    groups.set(teacher, [...(groups.get(teacher) || []), t]);
  });
  if (!groups.size) return [{ teacher: "", from: 0, students: [] }];
  return [...groups].sort(([a], [b]) => (!a) - (!b) || a.localeCompare(b, "ko"))
    .flatMap(([teacher, list]) => chunk(list, PAGE_STUDENTS).map((students, i) => ({ teacher, from: i * PAGE_STUDENTS, students })));
}

function bookSection(xml, plan, { teacher, from, students }) {
  const split = plan.split || defaultSplit(plan.credit), methods = sessionMethods(plan), n = methods.length, dates = printDates(plan, teacher);
  let out = heading(xml, plan).replace("<hp:t>김광덕</hp:t>", () => `<hp:t>${escXml(teacher || "              ")}</hp:t>`);
  const [infoAt, gridAt] = tablesOf(out);

  const grid = out.slice(...gridAt), source = parse(grid);
  const base = [0, 1, 2, 3, FIRST + SESSIONS].map(col => size(source[0].find(c => num(c, "colAddr") === col), "width"));
  const room = pageWidth(xml) - base.reduce((sum, w) => sum + w, 0);
  const widths = [...base.slice(0, FIRST), ...methods.map((_, i) => Math.round((i + 1) * room / n) - Math.round(i * room / n)), base[FIRST]];
  const line = (cells, r, text) => cells.flatMap(cell => {
    const col = num(cell, "colAddr"), i = col - FIRST;
    if (i >= n && i < SESSIONS) return [];
    const session = i >= 0 && i < SESSIONS, to = i === SESSIONS ? FIRST + n : col;
    const value = text(col, session ? i : -1);
    let next = value == null ? cell : setCellText(cell, value);
    // 운영방법은 양식 예시 칸마다 자간이 달라 한 가지 글자 모양으로 통일한다.
    if (session && r === 1) next = oneLine(setCellText(cell, value, null, SMALL));
    if (col === 2 && r >= HEAD) next = nameCell(cell, value);
    if (col === 3 && r < HEAD) next = oneLine(cell); // 차시 · 운영방법 · 날짜 · 운영시수/참여시간
    return [place(setWidth(next, widths[to]), to, r)];
  });
  const rows = source.slice(0, HEAD).map((cells, r) => line(cells, r, (col, i) => i < 0 ? null : [i + 1, methods[i], dates[i], 1][r]));
  // 확정한 학생 수만큼만 줄을 만든다. 명단이 없으면 손으로 쓸 칸을 남긴다.
  for (let k = 0; k < (students.length || BLANK_STUDENTS); k++) {
    const s = students[k], row = source[HEAD + (k ? 2 : 0)];
    // 양식의 시간 칸은 위아래 두 줄이지만 하루에 한 차시라 한 칸으로 합친다. 서명은 이름 칸 아래쪽에 한다.
    rows.push(line(row, rows.length, (col, session) => (session >= 0 ? s?.hours?.[session] : { 0: from + k + 1, 1: s?.sid, 2: s?.name, [FIRST + SESSIONS]: hoursIn(s?.hours) }[col]) ?? "")
      .map(cell => setHeight(cell.replace(/rowSpan="\d+"/, 'rowSpan="1"'), size(row[0], "height"))));
  }
  out = splice(out, gridAt, rebuild(grid, rows, widths));

  const info = out.slice(...infoAt), cells = parse(info);
  cells[1] = cells[1].map((cell, i) => i === 1 ? cell
    : setCellText(cell, [plan.credit, null, split.emo, split.task, split.online][i] || 0));
  return relayout(splice(out, infoAt, rebuild(info, cells, cells[0].map(c => size(c, "width")))));
}

// 인쇄와 한글 파일은 과목별 같은 학생 순서, 쪽 구분, 학교 양식의 합계 수식을 따른다.
export function summaryPages(targets = []) {
  return chunk(targets.slice().sort(bySid), SUM_ROWS).map((students, i) => ({ students, from: i * SUM_ROWS }));
}
export function summaryHours(plan, student) {
  const by = methodHours(plan, student?.hours);
  const hours = [by.emo, by.task, by.online];
  return { hours, sum: hours.reduce((n, h) => n + (h || 0), 0) };
}

function sumSection(xml, plan, students, from) {
  const out = heading(xml, plan), [at] = tablesOf(out), tbl = out.slice(...at), source = parse(tbl);
  // 양식의 빈 줄(시수 0 · 합계 수식)을 모든 줄에 쓰고, 날짜를 다 정한 운영방법의 참여시수를 적는다.
  const blank = source[5];
  // 원본은 '정서적 지원 프로그램'과 '온라인 콘텐츠 수강'이 두 줄로 꺾인다. 두 열을 넓혀 한 줄로 쓴다.
  const widths = [3400, 4600, 5600, 11400, 8200, 10600];
  widths.push(pageWidth(xml) - widths.reduce((n, w) => n + w, 0));
  const head = source[0].map((cell, col) => setWidth(oneLine(cell), widths[col]));
  // 학생 수만큼만 줄을 만들고, 한 쪽을 넘지 않는 만큼 줄을 키운다.
  const count = students.length || SUM_ROWS, line = size(blank[0], "height");
  const height = Math.max(line, Math.min(SUM_ROW_MAX, Math.floor(line * SUM_ROWS / count)));
  const row = blank.map(cell => setHeight(cell, height));
  const rows = [head, ...Array.from({ length: count }, (_, k) => {
    const s = students[k], { hours, sum } = summaryHours(plan, s);
    const fill = (cell, col) => {
      if (col === 2) return nameCell(cell, s?.name);
      if (col < 2) return setCellText(cell, [from + k + 1, s?.sid][col] ?? "");
      if (col < 6) return hours[col - 3] == null ? cell : setCellText(cell, hours[col - 3]);
      // 합계 수식은 그대로 두고 저장된 결과와 보이는 값만 맞춘다.
      return cell.replace(/(%g,;;)\d+/, `$1${sum}`).replace(/(name="LastResult">)\d+/, `$1${sum}`).replace(/<hp:t>\d+<\/hp:t>/, `<hp:t>${sum}</hp:t>`);
    };
    return row.map((cell, col) => place(setWidth(fill(cell, col), widths[col]), col, k + 1));
  })];
  return relayout(splice(out, at, rebuild(tbl, rows, widths)));
}

// plans: [{ year, sem, subject, credit, split, targets: [{ sid, name, teacher, hours }] }] · part: "book" | "sum"
export async function buildAddAttendHwpx(templateBuf, plans, part = "book") {
  plans.forEach(plan => { const issue = planHoursError(plan); if (issue) throw new Error(`${plan.subject || "계획서"} · ${issue}`); });
  const files = await unzip(templateBuf), dec = new TextDecoder();
  const xml = dec.decode(files.find(f => f.name === `Contents/section${part === "sum" ? 1 : 0}.xml`).bytes);
  let field = 0;
  const secs = plans.flatMap(plan => part === "sum"
    ? summaryPages(plan.targets).map(({ students, from }) => sumSection(xml, plan, students, from))
    : attendancePages(plan.targets).map(page => bookSection(xml, plan, page)))
    // 합계 수식마다 번호가 달라야 한글이 줄마다 따로 계산한다.
    .map(sec => sec.replace(/(<hp:fieldBegin id=")\d+("[^>]*? fieldid=")\d+("[\s\S]*?<hp:fieldEnd beginIDRef=")\d+(" fieldid=")\d+"/g,
      (_, a, b, c, d) => { field += 1; return `${a}${field}${b}${field}${c}${field}${d}${field}"`; }));
  const title = part === "sum" ? "추가학습 참여시수 총괄표" : "추가학습 출석부";
  return packSections(files, secs, { title, preview: plans.map(p => `${p.subject} ${title}`).join("\n"), header: blackText });
}
