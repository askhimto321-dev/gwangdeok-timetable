// 학교 양식 '추가학습 출석부 및 참여시수 총괄표'(한글 HWPX)를 채워요.
// 양식: 1구역 = 출석부(학점·구분 표 + 차시 표, 학생마다 2줄), 2구역 = 총괄표(순번·학번·이름·정서·보충과제·온라인·총계, 40줄)
// 과목 하나 = 담당교사마다 출석부 한 구역 + 과목 총괄표 한 구역. 여러 과목이면 한 파일에 이어 붙여요.
import { unzip, zipStored, setCellText, stripMemos, blackText, tablesOf, rowsOf, cellsOf, splice, escXml } from "./addPlanHwpx.js";

const TPL_SUBJECT = "통합과학2", TPL_TEACHER = "김광덕";
const BOOK_MIN_COLS = 12, BOOK_FIRST_COL = 4, BOOK_MIN_STUDENTS = 6;
const attr = (cell, name) => Number((cell.match(new RegExp(`${name}="(\\d+)"`)) || [])[1]);
const setAddr = (cell, col, row) => cell.replace(/<hp:cellAddr colAddr="\d+" rowAddr="\d+"\/>/, `<hp:cellAddr colAddr="${col}" rowAddr="${row}"/>`);
const setWidth = (cell, w) => cell.replace(/(<hp:cellSz width=")\d+"/, `$1${w}"`);
const cellList = row => cellsOf(row).map(r => row.slice(...r));
const rowWith = (row, cells) => { const c = cellsOf(row); return row.slice(0, c[0][0]) + cells.join("") + row.slice(c[c.length - 1][1]); };
const val = v => (v == null || v === "" ? "" : String(v));
// 수식 칸(총계 =SUM)은 수식은 두고 보이는 값만 바꿔요
const setFormulaText = (cell, text) => cell.replace(/(<hp:stringParam name="LastResult">)[^<]*(<\/hp:stringParam>)/, `$1${escXml(text || "0")}$2`)
  .replace(/(<\/hp:fieldBegin><\/hp:ctrl>)(?:<hp:t>[^<]*<\/hp:t>|<hp:t\/>)?/, `$1${text ? `<hp:t>${escXml(text)}</hp:t>` : ""}`).replace(/<hp:linesegarray>[\s\S]*?<\/hp:linesegarray>/g, "");
const setText = (cell, text) => (/type="FORMULA"/.test(cell) ? setFormulaText(cell, text) : setCellText(cell, text));
const tableAttrs = (tbl, rowCnt, colCnt, addH) => tbl.replace(/rowCnt="\d+" colCnt="\d+"/, `rowCnt="${rowCnt}" colCnt="${colCnt}"`)
  .replace(/(<hp:sz width="\d+" widthRelTo="\w+" height=")(\d+)"/, (m, p, h) => `${p}${Math.max(1000, Number(h) + addH)}"`);
const titleYear = (xml, year, sem) => (year && sem ? xml.replace(/<hp:t>\d{4}학년도 \d학기 \( <\/hp:t>/g, `<hp:t>${year}학년도 ${sem}학기 ( </hp:t>`) : xml);

// 출석부 구역: book = { year, sem, subject, teacher, credit, info: { emo, sup, on }, cols: [{ method, date, hours, vals: { sid: n } }], students: [{ sid, name, total }] }
export function fillBookSection(xml, book) {
  let out = titleYear(stripMemos(xml), book.year, book.sem);
  // 양식의 예시 과목명 · 담당교사 이름 자리
  out = out.replace(`<hp:t>${TPL_SUBJECT}</hp:t>`, `<hp:t>${escXml(book.subject || "")}</hp:t>`).replace(`<hp:t>${TPL_TEACHER}</hp:t>`, `<hp:t>${escXml(book.teacher || "")}</hp:t>`);
  let T = tablesOf(out);
  // 1) 학점 · 시수
  { const [a, b] = T[0]; let tbl = out.slice(a, b); const rs = rowsOf(tbl); const row = tbl.slice(...rs[1]); const c = cellList(row);
    const v = [val(book.credit), null, val(book.info?.emo), val(book.info?.sup), val(book.info?.on)];
    tbl = splice(tbl, rs[1], rowWith(row, c.map((x, i) => (v[i] == null ? x : setCellText(x, v[i])))));
    out = splice(out, [a, b], tbl); }
  T = tablesOf(out);
  // 2) 차시 표: 차시 칸 수 = max(12, 차시 수), 학생 = max(6, 학생 수) × 2줄
  { const [a, b] = T[1]; let tbl = out.slice(a, b); let rs = rowsOf(tbl);
    const cols = book.cols || [], studs = book.students || [];
    const n = Math.max(BOOK_MIN_COLS, cols.length), extra = n - BOOK_MIN_COLS;
    const first = cellList(tbl.slice(...rs[0])).filter(x => attr(x, "colAddr") >= BOOK_FIRST_COL && attr(x, "colAddr") < BOOK_FIRST_COL + BOOK_MIN_COLS);
    const span = first.reduce((t, x) => t + attr(x, "width"), 0) || 56388; const w = Math.floor(span / n);
    const head = [0, 1, 2, 3].map(i => tbl.slice(...rs[i]));
    const pair = [tbl.slice(...rs[4]), tbl.slice(...rs[5])];
    // 한 줄의 차시 칸을 n개로 맞추고(모자라면 마지막 칸 복제) 뒤 칸(총계) 번호를 밀어요. fill(i) = 그 차시 칸 글
    const shape = (row, r, fill, other = {}) => { const cs = cellList(row); const before = cs.filter(x => attr(x, "colAddr") < BOOK_FIRST_COL), mid = cs.filter(x => { const k = attr(x, "colAddr"); return k >= BOOK_FIRST_COL && k < BOOK_FIRST_COL + BOOK_MIN_COLS; }), after = cs.filter(x => attr(x, "colAddr") >= BOOK_FIRST_COL + BOOK_MIN_COLS);
      const fix = (x, col) => { const k = attr(x, "colAddr"); const t = other[k]; return setAddr(t == null ? x : setText(x, t), col, r); };
      const m2 = mid.length ? Array.from({ length: n }, (_, i) => setWidth(setAddr(setCellText(mid[Math.min(i, mid.length - 1)], fill(i)), BOOK_FIRST_COL + i, r), w)) : [];
      return rowWith(row, [...before.map(x => fix(x, attr(x, "colAddr"))), ...m2, ...after.map(x => fix(x, attr(x, "colAddr") + extra))]); };
    const newHead = [
      shape(head[0], 0, i => String(i + 1)),
      shape(head[1], 1, i => cols[i]?.method || ""),
      shape(head[2], 2, i => cols[i]?.date || ""),
      shape(head[3], 3, i => val(cols[i]?.hours)),
    ];
    const m = Math.max(BOOK_MIN_STUDENTS, studs.length); const body = [];
    for (let k = 0; k < m; k += 1) { const s = studs[k]; const top = 4 + 2 * k;
      body.push(shape(pair[0], top, i => (s && cols[i] ? val(cols[i].vals?.[s.sid] ?? 0) : ""), { 0: String(k + 1), 1: s ? s.sid : "", 2: s ? s.name : "", 3: "", [BOOK_FIRST_COL + BOOK_MIN_COLS]: s ? val(s.total) : "" }));
      body.push(shape(pair[1], top + 1, () => "", { 3: "" })); }
    const rowH = attr(pair[0], "height") + attr(pair[1], "height");
    const rows = [...newHead, ...body]; const all = rowsOf(tbl);
    tbl = tbl.slice(0, all[0][0]) + rows.join("") + tbl.slice(all[all.length - 1][1]);
    tbl = tableAttrs(tbl, 4 + 2 * m, BOOK_FIRST_COL + n + 1, (m - (rs.length - 4) / 2) * rowH);
    out = splice(out, [a, b], tbl); }
  return out;
}

// 총괄표 구역: sum = { year, sem, subject, rows: [{ sid, name, emo, sup, on, total }] }
export function fillSumSection(xml, sum) {
  let out = titleYear(stripMemos(xml), sum.year, sum.sem);
  out = out.replace(`<hp:t>${TPL_SUBJECT}</hp:t>`, `<hp:t>${escXml(sum.subject || "")}</hp:t>`);
  const T = tablesOf(out); const [a, b] = T[0]; let tbl = out.slice(a, b); const rs = rowsOf(tbl);
  // 학생 수만큼만 줄(남는 줄은 지워요)
  const list = sum.rows || []; const m = Math.max(1, list.length); const proto = tbl.slice(...rs[rs.length - 1]); const rowH = attr(proto, "height");
  const body = Array.from({ length: m }, (_, k) => { const src = k + 1 < rs.length ? tbl.slice(...rs[k + 1]) : proto; const r = list[k];
    const v = [String(k + 1), r?.sid, r?.name, r?.emo, r?.sup, r?.on, r?.total].map(val);
    return rowWith(src, cellList(src).map((x, i) => setAddr(setText(x, v[i] ?? ""), attr(x, "colAddr"), k + 1))); });
  tbl = tbl.slice(0, rs[1][0]) + body.join("") + tbl.slice(rs[rs.length - 1][1]);
  tbl = tableAttrs(tbl, m + 1, 7, (m - (rs.length - 1)) * rowH);
  return splice(out, [a, b], tbl);
}

// subjects: [{ year, sem, subject, books: [출석부...], sum: 총괄표 }] · part: "book"(출석부만) | "sum"(총괄표만) | "both"
export async function buildAddBookHwpx(templateBuf, subjects, part = "both") {
  const files = await unzip(templateBuf);
  const dec = new TextDecoder(), enc = new TextEncoder();
  const s0 = dec.decode(files.find(f => f.name === "Contents/section0.xml").bytes), s1 = dec.decode(files.find(f => f.name === "Contents/section1.xml").bytes);
  const secs = subjects.flatMap(x => [...(part !== "sum" ? (x.books || []).map(bk => fillBookSection(s0, { year: x.year, sem: x.sem, subject: x.subject, ...bk })) : []), ...(part !== "book" && x.sum ? [fillSumSection(s1, { year: x.year, sem: x.sem, subject: x.subject, ...x.sum })] : [])])
    .map((xml, k) => xml.replace(/<hp:tbl id="(\d+)"/g, (m, id) => `<hp:tbl id="${(Number(id) + k * 97) % 2147483000}"`));
  const out = files.filter(f => !/^Contents\/section\d+\.xml$/.test(f.name)).map(f => {
    if (f.name === "Contents/content.hpf") { let c = dec.decode(f.bytes);
      c = c.replace(/<opf:item id="section\d+"[^>]*\/>/g, "").replace(/<opf:itemref idref="section\d+"[^>]*\/>/g, "");
      c = c.replace(/(<opf:item id="header"[^>]*\/>)/, `$1${secs.map((_, k) => `<opf:item id="section${k}" href="Contents/section${k}.xml" media-type="application/xml"/>`).join("")}`)
        .replace(/(<opf:itemref idref="header"[^>]*\/>)/, `$1${secs.map((_, k) => `<opf:itemref idref="section${k}" linear="yes"/>`).join("")}`);
      return { name: f.name, bytes: enc.encode(c) }; }
    if (f.name === "Contents/header.xml") return { name: f.name, bytes: enc.encode(blackText(dec.decode(f.bytes)).replace(/secCnt="\d+"/, `secCnt="${secs.length}"`)) };
    if (f.name === "Preview/PrvText.txt") return { name: f.name, bytes: enc.encode(subjects.map(x => `${x.subject} 추가학습 ${part === "book" ? "출석부" : part === "sum" ? "참여시수 총괄표" : "출석부 · 참여시수 총괄표"}`).join("\n")) };
    return f;
  });
  secs.forEach((x, k) => out.push({ name: `Contents/section${k}.xml`, bytes: enc.encode(x) }));
  return zipStored(out);
}
