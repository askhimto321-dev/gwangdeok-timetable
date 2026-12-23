// 학교 양식 '예방지도 출석부 및 참여시수 총괄표'를 과목별로 채운다.
// 1구역은 담당교사별 출석부, 2구역은 과목별 총괄표의 원본이다.
// 과목 하나 = 담당교사마다 출석부 한 구역 + 과목 총괄표 한 구역. 여러 과목이면 한 파일에 이어 붙여요.
import { unzip, zipStored, setCellText, stripMemos, blackText, tablesOf, rowsOf, cellsOf, splice, escXml } from "./addPlanHwpx.js";

const TPL_SUBJECT = "통합과학2", TPL_TEACHER = "김광덕";
const BOOK_MIN_COLS = 12, BOOK_FIRST_COL = 4, BOOK_MIN_STUDENTS = 6;
const attr = (cell, name) => Number((cell.match(new RegExp(`${name}="(\\d+)"`)) || [])[1]);
const setAddr = (cell, col, row) => cell.replace(/<hp:cellAddr colAddr="\d+" rowAddr="\d+"\/>/, `<hp:cellAddr colAddr="${col}" rowAddr="${row}"/>`);
const cellList = row => cellsOf(row).map(r => row.slice(...r));
const val = v => (v == null || v === "" ? "" : String(v));
const titleYear = (xml, year, sem) => (year && sem ? xml.replace(/<hp:t>\d{4}학년도 \d학기 \( <\/hp:t>/g, `<hp:t>${year}학년도 ${sem}학기 ( </hp:t>`) : xml);

// 양식의 셀 서식은 유지하되, 두 표 모두 인쇄 화면과 같은 열 너비 비율과 병합 구조로 만든다.
// 서식 번호는 addbook-template.hwpx의 가운데 정렬 문단과 굵은/보통 글자 모양이다.
const sum = values => values.reduce((n, v) => n + v, 0);
const distribute = (width, count) => Array.from({ length: count }, (_, i) =>
  Math.round((i + 1) * width / count) - Math.round(i * width / count));

function bookTable(tbl, widths, heights, draw) {
  const rows = heights.map(() => []);
  const prototype = cellList(tbl.slice(...rowsOf(tbl)[0]))[0];
  const cell = (r, c, value, { across = 1, down = 1, header = false, shade = header, font = 26, formula } = {}) => {
    const w = sum(widths.slice(c, c + across)), h = sum(heights.slice(r, r + down));
    const xml = setAddr(prototype, c, r)
      .replace(/header="\d+"/, `header="${header ? 1 : 0}"`)
      .replace(/borderFillIDRef="\d+"/, `borderFillIDRef="${shade ? 30 : 3}"`)
      .replace(/lineWrap="\w+"/, 'lineWrap="BREAK"')
      .replace(/<hp:cellSpan[^>]*\/>/, `<hp:cellSpan colSpan="${across}" rowSpan="${down}"/>`)
      .replace(/<hp:cellSz[^>]*\/>/, `<hp:cellSz width="${w}" height="${h}"/>`)
      .replace(/<hp:cellMargin[^>]*\/>/, '<hp:cellMargin left="100" right="100" top="80" bottom="80"/>');
    const text = setCellText(xml, val(value), 18, font);
    rows[r].push(formula ? summaryFormula(text, formula.id, formula.endColumn, value) : text);
  };
  draw(cell);
  const body = rows.map(row => `<hp:tr>${row.join("")}</hp:tr>`).join("");
  return tbl.replace(/<hp:tr>[\s\S]*<\/hp:tr>/, () => body)
    .replace(/rowCnt="\d+" colCnt="\d+"/, `rowCnt="${heights.length}" colCnt="${widths.length}"`)
    .replace(/(<hp:sz width=")\d+(" widthRelTo="\w+" height=")\d+"/, (_, a, b) => a + sum(widths) + b + sum(heights) + '"')
    .replace(/<hp:inMargin[^>]*\/>/, '<hp:inMargin left="100" right="100" top="80" bottom="80"/>');
}

function bookInfo(tbl, width, book) {
  const { sup = 0, on = 0, online = false } = book.info || {};
  const fixed = ["학점", "구분", "보충과제", ...(online ? ["온라인 콘텐츠"] : [])];
  const start = fixed.length;
  const narrow = Math.round(width * .07), wide = Math.round(width * .15);
  const widths = [narrow, narrow, ...distribute(width - 2 * narrow - wide, start + 2), wide];
  return bookTable(tbl, widths, [1940, 1940, 2070], cell => {
    const head = { header: true, font: 32 };
    fixed.forEach((label, i) => cell(0, i, label, { ...head, down: 2 }));
    cell(0, start, "정서적지원 프로그램", { ...head, across: 3 });
    cell(0, start + 3, "학습멘토링", { ...head, down: 2 });
    cell(0, start + 4, "기초학력 연계\n(향상도 검사 실시)", { ...head, down: 2 });
    ["상담 프로그램", "학습코칭 프로그램", "두드림학교"].forEach((s, i) => cell(1, start + i, s, head));
    [book.credit, "시수", sup, ...(online ? [on] : [])].forEach((v, i) => cell(2, i, v, { font: 27 }));
    cell(2, start, "학생 선택에 따라 다름", { across: 5, font: 27 });
  });
}

function bookGrid(tbl, width, book) {
  const { cols = [], students = [] } = book;
  const top = key => Math.max(0, ...students.map(s => Number(s[key]) || 0)) || "";
  const groups = book.aggregates || [
    { label: "정서적지원", key: "emo", hours: "개별" },
    { label: "학습멘토링", key: "men", hours: top("men") },
    { label: "기초학력", key: "base", hours: top("base") },
  ];
  const n = Math.max(BOOK_MIN_COLS, cols.length), count = Math.max(BOOK_MIN_STUDENTS, students.length);
  const firstGroup = BOOK_FIRST_COL + n, totalCol = firstGroup + groups.length;
  const left = [2150, 4270, 5900, 4900], right = [...groups.map(() => 4600), 3200];
  const widths = [...left, ...distribute(width - sum(left) - sum(right), n), ...right];
  const heights = [1530, 1510, 1510, 2440, ...Array(count * 2).fill(1740)];
  return bookTable(tbl, widths, heights, cell => {
    const head = { header: true, font: 33 };
    const dataHead = { ...head, shade: false, font: 36 };
    ["순\n번", "학번", "이름\n(서명)"].forEach((v, i) => cell(0, i, v, { ...head, down: 4 }));
    ["차시", "운영방법", "날짜", "운영시수\n(참여시간)"].forEach((v, i) => cell(i, 3, v, head));
    for (let i = 0; i < n; i++) {
      const c = BOOK_FIRST_COL + i, session = cols[i];
      cell(0, c, i + 1, head);
      cell(1, c, session?.method, dataHead);
      cell(2, c, session?.date, { ...dataHead, font: 20 });
      cell(3, c, session?.hours, { ...dataHead, font: 26 });
    }
    groups.forEach(({ label, hours }, i) => {
      cell(0, firstGroup + i, n + i + 1, head);
      cell(1, firstGroup + i, label, { ...dataHead, font: 33 });
      cell(3, firstGroup + i, hours, { ...dataHead, font: 26 });
    });
    cell(2, firstGroup, book.aggRange ?? (Number(book.sem) === 2 ? "9/1~11/30" : ""), { ...dataHead, across: groups.length, font: 32 });
    cell(0, totalCol, "총계", { ...head, down: 4 });

    for (let i = 0; i < count; i++) {
      const student = students[i], r = 4 + 2 * i;
      cell(r, 0, i + 1, { down: 2 });
      cell(r, 1, student?.sid, { down: 2 });
      cell(r, 2, student?.name);
      cell(r + 1, 2, "");
      cell(r, 3, "", { down: 2 });
      for (let j = 0; j < n; j++) {
        const c = BOOK_FIRST_COL + j, session = cols[j];
        const hours = student && session ? session.vals?.[student.sid] ?? 0 : "";
        // 빈 칸과 참여한 기간 차시는 두 줄을 두고, 하루 차시와 불참(0)은 두 줄을 합친다.
        if (hours === "" || (session.period && Number(hours) > 0)) {
          cell(r, c, hours);
          cell(r + 1, c, hours === "" ? "" : session.days?.[student.sid], { font: 20 });
        } else cell(r, c, hours, { down: 2 });
      }
      groups.forEach(({ key }, j) => cell(r, firstGroup + j, student ? student[key] ?? 0 : "", { down: 2, font: 32 }));
      cell(r, totalCol, student?.total, { down: 2, font: 32 });
    }
  });
}

export function fillBookSection(xml, book) {
  let out = titleYear(stripMemos(xml), book.year, book.sem)
    .replace(") 추가학습 출석부</hp:t>", ") 예방지도 출석부</hp:t>")
    .replace(`<hp:t>${TPL_SUBJECT}</hp:t>`, () => `<hp:t>${escXml(book.subject || "")}</hp:t>`)
    .replace(`<hp:t>${TPL_TEACHER}</hp:t>`, () => `<hp:t>${escXml(book.teacher || "")}</hp:t>`);
  const [info, grid] = tablesOf(out);
  const table = out.slice(...grid), width = attr(table, "width");
  out = splice(out, grid, bookGrid(table, width, book));
  out = splice(out, info, bookInfo(out.slice(...info), width, book));
  // 표의 행 수와 높이가 바뀌므로 표 바깥 문단의 배치도 한글에서 다시 계산한다.
  return out.replace(/<hp:linesegarray>[\s\S]*?<\/hp:linesegarray>/g, "");
}

// 한글의 ?는 같은 행을 가리킨다. 시간 열만 더하고, 수식·캐시·화면에 같은 총계를 기록한다.
function summaryFormula(cell, id, endColumn, total) {
  const formula = `=SUM(D?:${endColumn}?)`;
  const begin = `<hp:ctrl><hp:fieldBegin id="${id}" type="FORMULA" name="" editable="0" dirty="0" zorder="-1" fieldid="${id}" metaTag="">`
    + '<hp:parameters cnt="5" name=""><hp:integerParam name="Prop">8</hp:integerParam>'
    + `<hp:stringParam name="Command">${formula}??%g,;;${total}</hp:stringParam>`
    + `<hp:stringParam name="Formula">${formula}</hp:stringParam>`
    + `<hp:stringParam name="ResultFormat">%g,</hp:stringParam><hp:stringParam name="LastResult">${total}</hp:stringParam>`
    + '</hp:parameters></hp:fieldBegin></hp:ctrl>';
  const end = `<hp:ctrl><hp:fieldEnd beginIDRef="${id}" fieldid="${id}"/></hp:ctrl><hp:t/>`;
  return cell.replace(/<hp:t>[^<]*<\/hp:t>/, text => begin + text + end);
}

// 구형 자료는 이미 멘토링·기초학력을 보충 과제에 합쳤으므로 기존 7열을 유지한다.
export function fillSumSection(xml, summary, fieldOffset = 0) {
  const { year, sem, subject, rows = [], online } = summary;
  let out = titleYear(stripMemos(xml), year, sem)
    .replace(" ) 추가학습 참여시수 </hp:t><hp:t>총괄표", " ) 예방지도 참여시수 총괄표")
    .replace(`<hp:t>${TPL_SUBJECT}</hp:t>`, () => `<hp:t>${escXml(subject || "")}</hp:t>`);
  const area = tablesOf(out)[0], source = out.slice(...area);
  const methods = online == null
    ? [["emo", "정서적 지원 프로그램\n(학년 공통)"], ["sup", "보충과제 부여"], ["on", "온라인 콘텐츠 수강"]]
    : [["sup", "보충 과제"], ...(online ? [["on", "온라인 콘텐츠"]] : []),
       ["emo", "정서적지원"], ["men", "학습멘토링"], ["base", "기초학력 연계"]];
  const head = ["순번", "학번", "이름", ...methods.map(([, title]) => title), "총계"];
  const endColumn = String.fromCharCode("D".charCodeAt(0) + methods.length - 1);
  const left = [3000, 4200, 5300], totalWidth = 3500;
  // 9pt 한글 6자와 띄어쓰기가 한 줄에 들어가도록 두 긴 항목에 한 글자씩 더 배정한다.
  const extra = methods.map(([key]) => online != null && (key === "on" || key === "base") ? 900 : 0);
  const equal = distribute(attr(source, "width") - sum(left) - totalWidth - sum(extra), methods.length);
  const widths = [...left, ...equal.map((width, i) => width + extra[i]), totalWidth];
  const count = Math.max(1, rows.length);
  const rowHeight = Math.max(1500, Math.min(2150, Math.floor(63600 / count)));
  const table = bookTable(source, widths, [2500, ...Array(count).fill(rowHeight)], cell => {
    head.forEach((label, col) => cell(0, col, label, { header: true, font: 32 }));
    for (let i = 0; i < count; i++) {
      const student = rows[i];
      const hours = methods.map(([key]) => student ? Number(student[key]) || 0 : "");
      const values = [i + 1, student?.sid, student?.name, ...hours];
      values.forEach((v, col) => cell(i + 1, col, v, { font: 1 }));
      const total = student ? sum(hours) : "";
      cell(i + 1, values.length, total, { font: 27, formula: student && { id: fieldOffset + i + 1, endColumn } });
    }
  });
  return splice(out, area, table).replace(/<hp:linesegarray>[\s\S]*?<\/hp:linesegarray>/g, "");
}

// subjects: [{ year, sem, subject, books: [출석부...], sum: 총괄표 }] · part: "book"(출석부만) | "sum"(총괄표만) | "both"
export async function buildAddBookHwpx(templateBuf, subjects, part = "both") {
  const files = await unzip(templateBuf);
  const dec = new TextDecoder();
  const s0 = dec.decode(files.find(f => f.name === "Contents/section0.xml").bytes), s1 = dec.decode(files.find(f => f.name === "Contents/section1.xml").bytes);
  const title = part === "book" ? "예방지도 출석부" : part === "sum" ? "예방지도 참여시수 총괄표" : "예방지도 출석부 · 참여시수 총괄표";
  let fieldOffset = 0;
  const secs = subjects.flatMap(x => {
    const info = { year: x.year, sem: x.sem, subject: x.subject };
    const pages = part === "sum" ? [] : (x.books || []).map(bk => fillBookSection(s0, { ...info, ...bk }));
    if (part !== "book" && x.sum) {
      pages.push(fillSumSection(s1, { ...info, ...x.sum }, fieldOffset));
      fieldOffset += x.sum.rows?.length || 0;
    }
    return pages;
  });
  return packSections(files, secs, { title, preview: subjects.map(x => `${x.subject} ${title}`).join("\n"), header: bookHeader });
}

function bookHeader(xml) {
  let header = blackText(xml);
  // 학교 출석부 양식의 모든 문자권에 맑은 고딕(1)이 있다. 크기와 굵기는 셀마다 유지한다.
  const faces = header.match(/<hh:fontface\b[\s\S]*?<\/hh:fontface>/g) || [];
  if (faces.length === 7 && faces.every(f => /<hh:font id="1" face="맑은 고딕"/.test(f))) {
    header = header.replace(/<hh:fontRef\b[^>]*\/>/g, ref => ref.replace(/="3"/g, '="1"'));
  }
  // 출석부와 총괄표의 머리글 배경을 학교 인쇄 양식의 회색으로 맞춘다.
  return header.replace(/<hh:borderFill id="30"[\s\S]*?<\/hh:borderFill>/,
    style => style.replace(/faceColor="#[\da-f]+"/i, 'faceColor="#E8E8E8"'));
}

// 채운 구역들을 한글 파일 하나로 묶는다(출석부·총괄표 양식 공용). 표 번호는 구역마다 겹치지 않게 바꾼다.
export function packSections(files, sections, { title, preview, header }) {
  const dec = new TextDecoder(), enc = new TextEncoder();
  const secs = sections.map((xml, k) => xml.replace(/<hp:tbl id="(\d+)"/g, (m, id) => `<hp:tbl id="${(Number(id) + k * 97) % 2147483000}"`));
  const out = files.filter(f => !/^Contents\/section\d+\.xml$/.test(f.name) && f.name !== "Preview/PrvImage.png").map(f => {
    if (f.name === "Contents/content.hpf") { let c = dec.decode(f.bytes);
      c = c.replace(/<opf:title>[^<]*<\/opf:title>/, `<opf:title>${title}</opf:title>`);
      c = c.replace(/<opf:item id="section\d+"[^>]*\/>/g, "").replace(/<opf:itemref idref="section\d+"[^>]*\/>/g, "");
      c = c.replace(/(<opf:item id="header"[^>]*\/>)/, `$1${secs.map((_, k) => `<opf:item id="section${k}" href="Contents/section${k}.xml" media-type="application/xml"/>`).join("")}`)
        .replace(/(<opf:itemref idref="header"[^>]*\/>)/, `$1${secs.map((_, k) => `<opf:itemref idref="section${k}" linear="yes"/>`).join("")}`);
      return { name: f.name, bytes: enc.encode(c) }; }
    if (f.name === "Contents/header.xml") {
      return { name: f.name, bytes: enc.encode(header(dec.decode(f.bytes)).replace(/secCnt="\d+"/, `secCnt="${secs.length}"`)) };
    }
    if (f.name === "META-INF/container.rdf") {
      // 한 과목만 받거나 여러 교사의 출석부를 묶을 때 실제 구역 수에 맞춰 참조도 갱신한다.
      const rdf = dec.decode(f.bytes).replace(/<rdf:Description\b[^>]*>[\s\S]*?<\/rdf:Description>/g, entry => {
        const section = entry.match(/Contents\/section(\d+)\.xml/);
        if (!section) return entry;
        return section[1] === "0" ? secs.map((_, k) => entry.replace(/section0\.xml/g, `section${k}.xml`)).join("") : "";
      });
      return { name: f.name, bytes: enc.encode(rdf) };
    }
    if (f.name === "Preview/PrvText.txt") return { name: f.name, bytes: enc.encode(preview) };
    return f;
  });
  secs.forEach((x, k) => out.push({ name: `Contents/section${k}.xml`, bytes: enc.encode(x) }));
  return zipStored(out);
}
