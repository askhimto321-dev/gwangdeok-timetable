import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { ATTEND_MEMO, attendancePages, buildAddAttendHwpx, sessionMethods } from "../src/addAttendHwpx.js";
import { attendHtml } from "../src/addPrint.js";
import { cellsOf, rowsOf, splitFor, tablesOf, unzip } from "../src/addPlanHwpx.js";

const tpl = fs.readFileSync(new URL("../public/forms/addbook-template.hwpx", import.meta.url));
const people = (n, teacher = "교사A") => Array.from({ length: n }, (_, i) => ({ sid: String(20101 + i), name: `학생${i + 1}`, teacher }));
const plan = (credit, targets = [], extra = {}) => ({ year: 2027, sem: 1, subject: "화학 & 생활", credit, split: splitFor(credit), targets, ...extra });
const text = xml => [...xml.matchAll(/<hp:t>([^<]*)<\/hp:t>/g)].map(m => m[1]).join("");
const num = (xml, name) => Number(xml.match(new RegExp(`${name}="(-?\\d+)"`))[1]);

async function sections(plans, part) {
  const files = await unzip(await buildAddAttendHwpx(tpl, plans, part)), dec = new TextDecoder();
  const get = name => dec.decode(files.find(f => f.name === name).bytes);
  return { get, secs: files.filter(f => /section\d+\.xml$/.test(f.name)).map((_, k) => get(`Contents/section${k}.xml`)) };
}
// 병합까지 펼친 표. 겹치거나 빈 자리가 있으면 한글에서 표가 깨지므로 여기서 잡는다.
function readTable(xml, index) {
  const tbl = xml.slice(...tablesOf(xml)[index]), rows = rowsOf(tbl), cols = num(tbl, "colCnt");
  assert.equal(rows.length, num(tbl, "rowCnt"));
  const grid = rows.map(() => Array(cols).fill(null)), widths = Array(cols).fill(0), cells = [];
  rows.forEach((at, r) => {
    const row = tbl.slice(...at);
    cellsOf(row).forEach(c => {
      const cell = row.slice(...c), col = num(cell, "colAddr"), span = num(cell, "colSpan");
      assert.equal(num(cell, "rowAddr"), r);
      const width = num(cell.match(/<hp:cellSz [^>]*>/)[0], "width");
      if (span === 1) { assert.ok(!widths[col] || widths[col] === width, `${col}열 너비가 줄마다 다름`); widths[col] = width; }
      cells.push({ r, col, width, cell });
      for (let y = r; y < r + num(cell, "rowSpan"); y++) for (let x = col; x < col + span; x++) {
        assert.equal(grid[y][x], null, `겹친 칸 ${y},${x}`);
        grid[y][x] = text(cell);
      }
    });
  });
  assert.ok(grid.flat().every(v => v !== null));
  return { grid, cells, width: widths.reduce((a, b) => a + b, 0), sized: num(tbl.match(/<hp:sz [^>]*>/)[0], "width") };
}
// 한 문단이 차지할 줄 수: 한글·전각 1em, 빈칸·영문·숫자 반각에 장평과 자간을 반영한다.
function lineCounts(header, { cell, width }) {
  const margin = /hasMargin="1"/.test(cell) ? num(cell.match(/<hp:cellMargin [^>]*>/)[0], "left") : 510;
  if (/lineWrap="SQUEEZE"/.test(cell)) return [1];
  return [...cell.matchAll(/<hp:p\b[^>]*>([\s\S]*?)<\/hp:p>/g)].map(p => {
    const id = p[1].match(/charPrIDRef="(\d+)"/)[1];
    const style = header.match(new RegExp(`<hh:charPr id="${id}" height="(\\d+)"[\\s\\S]*?ratio hangul="(\\d+)"[\\s\\S]*?spacing hangul="(-?\\d+)"`));
    const em = Number(style[1]) * (Number(style[2]) / 100 + Number(style[3]) / 100);
    return Math.max(1, Math.ceil([...text(p[1]).trim()].reduce((w, c) => w + (c < "\x80" ? em / 2 : em), 0) / (width - 2 * margin)));
  });
}

test("추가학습 출석부: 학점에 맞춰 차시 칸을 만들고 표는 글 너비에 꼭 맞춘다", async () => {
  for (const [credit, count] of [[4, 12], [3, 9], [2, 6], [1, 3]]) {
    const { secs } = await sections([plan(credit, people(2))], "book");
    const { grid, width, sized } = readTable(secs[0], 1);
    assert.equal(grid[0].length, 4 + count + 1);
    assert.deepEqual(grid[0].slice(4, -1), Array.from({ length: count }, (_, i) => String(i + 1)));
    assert.deepEqual(grid[1].slice(4, -1), sessionMethods(plan(credit)));
    assert.equal(grid[0].at(-1), "총계");
    assert.deepEqual([width, sized], [77384, 77384]);
  }
});

test("추가학습 출석부: 시수와 명단, 차시마다 운영시수 1을 적고 정하지 않은 날짜·참여시간은 비운다", async () => {
  const { secs, get } = await sections([plan(3, people(2))], "book");
  assert.match(text(secs[0]), /2027학년도 1학기 \( 화학 &amp; 생활 \) 추가학습 출석부/);
  assert.match(text(secs[0]), /담당교사 : +교사A +\(인\)/);
  assert.deepEqual(readTable(secs[0], 0).grid[1], ["3", "시수", "4", "3", "2"]);
  const { grid } = readTable(secs[0], 1);
  assert.equal(grid.length, 4 + 2); // 학생 한 명 = 한 줄(위아래 칸을 합친다)
  assert.deepEqual(grid[4].slice(0, 3), ["1", "20101", "학생1"]);
  assert.deepEqual(grid[5].slice(0, 3), ["2", "20102", "학생2"]);
  for (const row of [grid[2], ...grid.slice(4)]) assert.ok(row.slice(4).every(v => v === "" || v === "총계"));
  assert.deepEqual(grid[3].slice(4, 13), Array(9).fill("1"));
  assert.doesNotMatch(secs[0], /김광덕|통합과학2|○|12\/14|type="MEMO"/);
  assert.doesNotMatch(get("Contents/header.xml"), /textColor="#0000FF"/i);
});

test("추가학습 출석부: 담당교사마다 나누고 8명부터 다음 쪽에 번호를 이어 쓴다", async () => {
  const targets = [...people(8), { sid: "20301", name: "학생가", teacher: "" }, { sid: "20302", name: "학생나", teacher: "교사B" }];
  assert.deepEqual(attendancePages(targets).map(p => [p.teacher, p.from, p.students.length]), [["교사A", 0, 7], ["교사A", 7, 1], ["교사B", 0, 1], ["", 0, 1]]);
  const { secs, get } = await sections([plan(4, targets)], "book");
  assert.equal(secs.length, 4);
  assert.equal(readTable(secs[0], 1).grid.length, 4 + 7);
  assert.deepEqual(readTable(secs[1], 1).grid[4].slice(0, 3), ["8", "20108", "학생8"]);
  assert.match(get("Contents/header.xml"), /secCnt="4"/);
  assert.equal(get("Contents/content.hpf").match(/<opf:itemref idref="section\d/g).length, 4);
});

test("추가학습 총괄표: 학생 수만큼 줄과 합계 수식을 만들고 40명이 넘으면 다음 쪽으로 잇는다", async () => {
  const { secs } = await sections([plan(4, people(41)), plan(2)], "sum");
  assert.equal(secs.length, 3);
  assert.match(text(secs[0]), /추가학습 참여시수 총괄표/);
  const first = readTable(secs[0], 0);
  assert.equal(first.grid.length, 41);
  assert.deepEqual([first.width, first.sized], [48190, 48190]);
  assert.deepEqual(first.grid[1], ["1", "20101", "학생1", "0", "0", "", "0"]);
  assert.deepEqual(readTable(secs[1], 0).grid.slice(1).map(row => row.slice(0, 3)), [["41", "20141", "학생41"]]);
  // 명단이 없으면 손으로 쓸 줄을 남긴다.
  assert.equal(readTable(secs[2], 0).grid.length, 41);
  assert.deepEqual(readTable(secs[2], 0).grid[1].slice(0, 3), ["1", "", ""]);
  const all = secs.join(""), begins = [...all.matchAll(/<hp:fieldBegin id="(\d+)"/g)].map(m => m[1]);
  assert.equal(begins.length, 81);
  assert.equal(new Set(begins).size, 81);
  assert.deepEqual([...all.matchAll(/<hp:fieldEnd beginIDRef="(\d+)"/g)].map(m => m[1]), begins);
  assert.equal(all.match(/=SUM\(D\?:F\?\)<\/hp:stringParam>/g).length, 81);
});

test("추가학습 출석부·총괄표: 긴 이름과 머리글도 한 줄이고 모든 칸이 가운데 정렬이다", async () => {
  const names = ["김학생", "남궁학생", "선우학생이", "알렉산드리아학생"];
  const targets = names.map((name, i) => ({ sid: String(20101 + i), name, teacher: "교사A" }));
  for (const [part, tables] of [["book", [0, 1]], ["sum", [0]]]) for (const credit of [4, 3, 2, 1]) {
    const { secs, get } = await sections([plan(credit, targets)], part), header = get("Contents/header.xml");
    for (const index of tables) for (const c of readTable(secs[0], index).cells) {
      const label = `${part} ${credit}학점 ${c.r}줄 ${c.col}열 ${text(c.cell)}`;
      // '순번'은 원본처럼 좁은 칸에 세로로, 운영시수/참여시간은 대각선 양쪽에 쓴다.
      if (text(c.cell) === "순번" && part === "book") continue;
      assert.ok(lineCounts(header, c).every(n => n === 1), `${label} 줄바꿈`);
      if (text(c.cell) === "운영시수참여시간") continue;
      for (const p of c.cell.matchAll(/<hp:p\b[^>]*paraPrIDRef="(\d+)"/g)) {
        assert.match(header.match(new RegExp(`<hh:paraPr id="${p[1]}"[\\s\\S]*?horizontal="\\w+"`))[0], /"CENTER"$/, `${label} 정렬`);
      }
    }
  }
});

test("추가학습 출석부: 시수가 맞지 않는 계획서는 과목 이름을 알려 주고 만들지 않는다", async () => {
  await assert.rejects(buildAddAttendHwpx(tpl, [plan(4, [], { split: { emo: 4, task: 1, online: 1 } })]), /화학 & 생활 · 시수 합계가 6시수/);
});

test("양식 메모에는 제출받는 사람의 이름을 넣지 않는다", () => {
  assert.ok(ATTEND_MEMO.every(([where, memo]) => where && memo && !/[가-힣]{3}T/.test(memo)));
});

test("추가학습 인쇄: 확정한 학생이 있는 과목만 학생 수만큼 줄을 그린다", () => {
  const plans = [plan(3, [...people(8), { sid: "20301", name: "<b>", teacher: "교사B" }]), plan(2, [], { subject: "경제" })];
  const book = attendHtml(plans, "book"), sum = attendHtml(plans, "sum");
  assert.equal(book.match(/<section/g).length, 3);
  assert.equal(book.match(/<tr class="hi">/g).length, 9);
  assert.equal(book.match(/<td class="mt">/g).length, 9 * 3);
  assert.match(book, /2027학년도 1학기 \( 화학 &amp; 생활 \) 추가학습 출석부/);
  assert.match(book, /&lt;b&gt;/);
  assert.doesNotMatch(book, /경제/);
  assert.equal(sum.match(/<section/g).length, 1);
  assert.equal(sum.match(/<tbody>[\s\S]*<\/tbody>/)[0].match(/<tr>/g).length, 9);
  assert.equal(attendHtml([plan(2)], "book"), "");
});

test("추가학습 출석부·총괄표: 참여시간과 합계를 적고, 날짜를 덜 정한 운영방법은 비운다", async () => {
  const hours = [[1, 1, 0, 1, 1, 1, 1, 1, 1], [1, 1, 1, 0, 0, 0, 0, 1, null]];
  const p = plan(3, people(2).map((s, i) => ({ ...s, hours: hours[i] })));
  const grid = readTable((await sections([p], "book")).secs[0], 1).grid;
  assert.deepEqual(grid[4].slice(4), ["1", "1", "0", "1", "1", "1", "1", "1", "1", "8"]);
  assert.deepEqual(grid[5].slice(4), ["1", "1", "1", "0", "0", "0", "0", "1", "", ""]);
  const { secs } = await sections([p], "sum"), sum = readTable(secs[0], 0).grid;
  assert.deepEqual(sum[1].slice(3), ["4", "2", "2", "8"]);
  assert.deepEqual(sum[2].slice(3), ["0", "3", "", "3"]);
  assert.deepEqual([...secs[0].matchAll(/name="LastResult">(\d+)/g)].map(m => m[1]), ["8", "3"]);
  assert.match(secs[0], /=SUM\(D\?:F\?\)\?\?%g,;;8</);
  const cells = html => [...html.matchAll(/<tr class="hi">[\s\S]*?<\/tr>/g)].map(m => [...m[0].matchAll(/<td[^>]*>(?:<b>)?([^<]*)(?:<\/b>)?<\/td>/g)].slice(4).map(x => x[1]).join(","));
  assert.deepEqual(cells(attendHtml([p], "book")), ["1,1,0,1,1,1,1,1,1,8", "1,1,1,0,0,0,0,1,,"]);
  assert.match(attendHtml([p], "sum"), /학생1<\/td><td>4<\/td><td>2<\/td><td>2<\/td><td>8<\/td>/);
});

test("참여시수 총괄표는 PDF와 한글 모두 40명씩 묶고 일부 방법을 못 채우면 나머지 방법만 합산한다", async () => {
  const targets = people(41).map(s => ({ ...s, hours: [1, 1, 1, 0, 0, 0, 0, 1, null] }));
  const p = plan(3, targets.reverse());
  const html = attendHtml([p], "sum");
  const pages = [...html.matchAll(/<tbody>([\s\S]*?)<\/tbody>/g)].map(m => m[1]);
  const { secs } = await sections([p], "sum");
  assert.deepEqual(pages.map(text => text.match(/<tr>/g).length), [40, 1]);
  assert.equal(pages.length, secs.length);
  for (let i = 0; i < pages.length; i++) {
    const values = [...pages[i].matchAll(/<tr>(.*?)<\/tr>/g)].map(r => [...r[1].matchAll(/<td>(.*?)<\/td>/g)].map(cell => cell[1]));
    assert.deepEqual(values, readTable(secs[i], 0).grid.slice(1));
  }
  assert.match(pages[1], /<td>41<\/td><td>20141<\/td>/);
});
