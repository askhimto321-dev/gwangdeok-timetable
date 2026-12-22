import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { buildAddBookHwpx } from "../src/addBookHwpx.js";
import { attendanceBook } from "../src/preventBook.js";
import { unzip, tablesOf, rowsOf, cellsOf } from "../src/addPlanHwpx.js";

const tpl = fs.readFileSync(new URL("../public/forms/addbook-template.hwpx", import.meta.url));
const cols = n => Array.from({ length: n }, (_, i) => ({ method: "보충과제", date: `12/${i + 1}`, hours: 1, vals: { A: 1 } }));
const studs = n => Array.from({ length: n }, (_, k) => ({ sid: `S${k}`, name: `학생${k}`, total: 3 }));
const sec = async (subjects, k, part) => { const files = await unzip(await buildAddBookHwpx(tpl, subjects, part)); const dec = new TextDecoder(); return { files, xml: dec.decode(files.find(f => f.name === `Contents/section${k}.xml`).bytes), all: files.map(f => f.name) }; };

test("출석부·총괄표: 과목마다 교사별 출석부 + 총괄표 구역", async () => {
  const { all, files } = await sec([{ year: 2026, sem: 2, subject: "물리학", books: [{ teacher: "교사A", cols: cols(3), students: studs(2) }, { teacher: "교사B", cols: cols(2), students: studs(1) }], sum: { rows: [] } }], 0);
  assert.deepEqual(all.filter(n => /section/.test(n)).sort(), ["Contents/section0.xml", "Contents/section1.xml", "Contents/section2.xml"]);
  const hpf = new TextDecoder().decode(files.find(f => f.name === "Contents/content.hpf").bytes);
  assert.equal((hpf.match(/<opf:itemref idref="section\d"/g) || []).length, 3);
});

test("출석부: 차시 14개면 칸을 늘리고, 학생 8명이면 줄을 늘려요", async () => {
  const { xml } = await sec([{ year: 2026, sem: 2, subject: "화학", books: [{ teacher: "교사A", credit: 4, cols: cols(14), students: studs(8) }], sum: { rows: [] } }], 0);
  assert.match(xml, /rowCnt="20" colCnt="22"/);
  assert.match(xml, /<hp:t>화학<\/hp:t>/); assert.match(xml, /<hp:t>교사A<\/hp:t>/);
  assert.match(xml, /<hp:cellAddr colAddr="21" rowAddr="18"\/>/);
  assert.doesNotMatch(xml, /김광덕|통합과학2|type="MEMO"/);
});

test("총괄표: 값 채우기 · 수식 칸 결과 · 40줄 넘으면 늘리기", async () => {
  const rows = Array.from({ length: 42 }, (_, k) => ({ sid: `S${k}`, name: `학생${k}`, emo: 4, sup: 1, on: 0, total: 5 }));
  const { xml } = await sec([{ year: 2026, sem: 2, subject: "화학", books: [], sum: { rows } }], 0);
  assert.match(xml, /rowCnt="43" colCnt="7"/);
  assert.match(xml, /LastResult">5</);
  assert.match(xml, /<hp:cellAddr colAddr="6" rowAddr="42"\/>/);
  assert.doesNotMatch(xml, /김○○/);
});

test("총괄표: 학생 수만큼만 줄 · 출석부/총괄표 따로 받기", async () => {
  const subj = [{ year: 2026, sem: 2, subject: "화학", books: [{ teacher: "교사A", cols: cols(2), students: studs(2) }], sum: { rows: [{ sid: "S1", name: "학생1", emo: 0, sup: 5, on: 0, total: 5 }, { sid: "S2", name: "학생2", emo: 4, sup: 0, on: 0, total: 4 }] } }];
  const sumOnly = await sec(subj, 0, "sum");
  assert.equal(sumOnly.all.filter(n => /section/.test(n)).length, 1);
  assert.match(sumOnly.xml, /rowCnt="3" colCnt="7"/);
  assert.doesNotMatch(sumOnly.xml, /rowAddr="3"/);
  const bookOnly = await sec(subj, 0, "book");
  assert.equal(bookOnly.all.filter(n => /section/.test(n)).length, 1);
  assert.match(bookOnly.xml, /예방지도 출석부/);
});

// 다운로드한 HWPX에서 병합된 셀의 위치와 값을 읽는다. 겹치거나 비어 있는 좌표가 없어야 한다.
function readTable(xml, index) {
  const table = xml.slice(...tablesOf(xml)[index]);
  const attr = (s, name) => Number(s.match(new RegExp(name + '="(\\d+)"'))[1]);
  const rows = rowsOf(table), width = attr(table, "colCnt");
  assert.equal(rows.length, attr(table, "rowCnt"));
  const matrix = rows.map(() => Array(width).fill(null));
  rows.forEach((range, r) => {
    const row = table.slice(...range);
    for (const at of cellsOf(row)) {
      const cell = row.slice(...at);
      assert.equal(attr(cell, "rowAddr"), r);
      const c = attr(cell, "colAddr"), w = attr(cell, "colSpan"), h = attr(cell, "rowSpan");
      const text = [...cell.matchAll(/<hp:t>([^<]*)<\/hp:t>/g)].map(m => m[1]).join("");
      const value = { text, w, h };
      for (let y = r; y < r + h; y++) for (let x = c; x < c + w; x++) {
        assert.equal(matrix[y][x], null);
        matrix[y][x] = value;
      }
    }
  });
  assert.ok(matrix.flat().every(Boolean));
  return matrix;
}

const sample = {
  year: 2026, sem: 2, subject: "스포츠 문화", credit: 1, teacher: "담당교사",
  takers: ["S1"], nameOf: sid => "예시 " + sid, data: {},
  sessions: [{ method: "보충과제", date: "2026-10-21", hours: 1, attend: { S1: true } }],
};
const render = book => sec([{ ...sample, books: [book] }], 0, "book");
const texts = cells => cells.map(cell => cell.text);

test("교수부 시수가 없어도 인쇄처럼 일반 12칸과 13~15차시, 0·0·0 및 총계가 남는다", async () => {
  const { xml } = await render(attendanceBook(sample));
  const info = readTable(xml, 0), grid = readTable(xml, 1);
  assert.equal(info.length, 3);
  assert.equal(info[0].length, 8);
  assert.equal(info[0][3].w, 3);
  assert.deepEqual(texts(info[1].slice(3, 6)), ["상담 프로그램", "학습코칭 프로그램", "두드림학교"]);
  assert.equal(info[2][3].text, "학생 선택에 따라 다름");
  assert.equal(info[2][3].w, 5);
  assert.equal(grid.length, 16);
  assert.equal(grid[0].length, 20);
  assert.deepEqual(texts(grid[0].slice(-4)), ["13", "14", "15", "총계"]);
  assert.deepEqual(texts(grid[1].slice(16, 19)), ["정서적지원", "학습멘토링", "기초학력"]);
  assert.deepEqual(grid[2][16], { text: "9/1~11/30", w: 3, h: 1 });
  assert.deepEqual(texts(grid[3].slice(16, 19)), ["개별", "", ""]);
  assert.deepEqual(texts(grid.slice(1, 5).map(r => r[4])), ["보충과제", "10/21", "1", "1"]);
  assert.equal(grid[4][4].h, 2);
  assert.deepEqual(texts(grid[4].slice(-4)), ["0", "0", "0", "1"]);
  assert.deepEqual(texts(grid[6].slice(-4)), ["", "", "", ""]);
  assert.doesNotMatch(xml, /교수부 프로그램|추가학습 출석부|통합과학2/);
});

test("공통 시수 한도와 과목별 교수부 시수를 항목별로 더하며, 기간 차시는 참여일을 보존한다", async () => {
  const subject = sample.subject;
  const data = { programs: { S1: { general: 5, subj: { [subject]: 3, 기하: 8 }, items: [
    { program: "학습코칭", hours: 5 }, { program: "멘토링", subject, hours: 2 },
    { program: "기초학력", subject, hours: 1 }, { program: "다른 과목", subject: "기하", hours: 8 },
  ] } } };
  const sessions = [
    { method: "두드림학교", date: "2026-10-24", hours: 1, attend: { S1: true } },
    { method: "온라인 콘텐츠", date: "2026-10-22", to: "2026-10-25", hours: 2, attend: { S1: 2 }, on: { S1: ["2026-10-22", "2026-10-24"] } },
    ...sample.sessions,
    { method: "학습멘토링", date: "2026-10-19", hours: 1, attend: { S2: true } },
  ];
  const source = { ...sample, data, sessions, takers: ["S1", "S2"] };
  const original = JSON.stringify(source);
  const { xml } = await render(attendanceBook(source));
  const grid = readTable(xml, 1);
  assert.equal(readTable(xml, 0)[0].length, 9);
  assert.deepEqual(texts(grid[1].slice(4, 7)), ["보충과제", "온라인 콘텐츠", ""]);
  assert.deepEqual(texts(grid[3].slice(16, 19)), ["개별", "2", "1"]);
  assert.deepEqual(texts(grid[4].slice(-4)), ["2", "2", "1", "8"]);
  assert.deepEqual(texts(grid[6].slice(-4)), ["0", "1", "0", "1"]);
  assert.equal(grid[4][5].h, 1);
  assert.equal(grid[5][5].text, "22일 24일");
  assert.equal(grid[6][5].h, 2);
  assert.equal(JSON.stringify(source), original);
  assert.doesNotMatch(xml, /교수부 프로그램/);
});

test("1학기 보충과제 개별 인정분은 임의 날짜 없이 표시하고 합계와 일치한다", async () => {
  const data = { programs: { S1: { general: 1, items: [{ program: "보충과제", hours: 1 }] } } };
  const book = attendanceBook({ ...sample, sem: 1, data, sessions: [
    { ...sample.sessions[0], date: "2026-04-08" },
    { method: "상담 프로그램", date: "2026-05-15", hours: 1, attend: { S1: true } },
  ] });
  const { xml } = await render(book);
  const grid = readTable(xml, 1);
  assert.equal(grid[2][16].text, "4/8~5/15");
  assert.deepEqual(texts(grid.slice(1, 5).map(r => r[5])), ["보충과제", "", "개별", "1"]);
  assert.deepEqual(texts(grid[4].slice(-4)), ["1", "0", "0", "3"]);
});
