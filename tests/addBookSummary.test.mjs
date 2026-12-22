import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildAddBookHwpx } from "../src/addBookHwpx.js";
import { cellsOf, rowsOf, tablesOf, unzip } from "../src/addPlanHwpx.js";

const template = readFileSync(new URL("../public/forms/addbook-template.hwpx", import.meta.url));
const student = { sid: "20101", name: "가상학생", sup: 1, emo: 2, men: 3, base: 4, on: 0, total: 10 };
const subject = (name, online, rows) => ({ subject: name, year: 2027, sem: 1, sum: { online, rows } });

async function summaries(...subjects) {
  const files = await unzip(await buildAddBookHwpx(template, subjects, "sum"));
  const file = name => new TextDecoder().decode(files.find(f => f.name === name).bytes);
  assert.ok(!files.some(f => f.name === "Preview/PrvImage.png"));
  assert.match(file("Contents/content.hpf"), /<opf:title>예방지도 참여시수 총괄표<\/opf:title>/);
  assert.equal(file("Preview/PrvText.txt"), subjects.map(x => x.subject + " 예방지도 참여시수 총괄표").join("\n"));
  const header = file("Contents/header.xml");
  const sections = subjects.map((_, i) => file(`Contents/section${i}.xml`));
  const refs = new Set(sections.flatMap(xml => [...xml.matchAll(/<hp:run charPrIDRef="(\d+)"/g)].filter(m => xml.startsWith("<hp:t>", m.index + m[0].length + 1)).map(m => m[1])));
  assert.ok(refs.size >= 4);
  for (const id of refs) {
    const style = header.split(`<hh:charPr id="${id}"`)[1].split("</hh:charPr>")[0];
    assert.match(style, /<hh:fontRef hangul="1" latin="1"/, `글자 모양 ${id}은 맑은 고딕`);
  }
  return sections;
}

function grid(xml) {
  const table = xml.slice(...tablesOf(xml)[0]);
  const width = Number(table.match(/<hp:sz width="(\d+)"/)[1]);
  const result = rowsOf(table).map(([a, b], r) => {
    const row = table.slice(a, b);
    let totalWidth = 0;
    const text = cellsOf(row).map(([start, end], c) => {
      const cell = row.slice(start, end);
      assert.ok(cell.includes(`<hp:cellAddr colAddr="${c}" rowAddr="${r}"/>`));
      totalWidth += Number(cell.match(/<hp:cellSz width="(\d+)"/)[1]);
      return [...cell.matchAll(/<hp:t>([^<]*)<\/hp:t>/g)].map(m => m[1]).join(" ");
    });
    assert.equal(totalWidth, width);
    return text;
  });
  assert.ok(result.every(row => row.length === result[0].length));
  return result;
}

test("한글 총괄표는 멘토링과 기초학력을 보충 과제에서 분리하며 과목마다 온라인 열과 수식 범위를 맞춘다", async () => {
  const [plain, online] = await summaries(
    subject("스포츠 문화", false, [student]),
    subject("수학 & 과학", true, [{ ...student, on: 5, total: 15 }])
  );
  assert.match(plain, /2027학년도 1학기/);
  assert.match(plain, /예방지도 참여시수 총괄표/);
  assert.doesNotMatch(plain, /통합과학2|추가학습|김○○|온라인 콘텐츠/);
  assert.match(online, /수학 &amp; 과학/);
  assert.deepEqual(grid(plain), [
    ["순번", "학번", "이름", "보충 과제", "정서적지원", "학습멘토링", "기초학력 연계", "총계"],
    ["1", "20101", "가상학생", "1", "2", "3", "4", "10"],
  ]);
  assert.deepEqual(grid(online), [
    ["순번", "학번", "이름", "보충 과제", "온라인 콘텐츠", "정서적지원", "학습멘토링", "기초학력 연계", "총계"],
    ["1", "20101", "가상학생", "1", "5", "2", "3", "4", "15"],
  ]);
  for (const [xml, last, total] of [[plain, "G", 10], [online, "H", 15]]) {
    const formula = `=SUM(D?:${last}?)`;
    assert.ok(xml.includes(`name="Formula">${formula}</hp:stringParam>`));
    assert.ok(xml.includes(`name="Command">${formula}??%g,;;${total}</hp:stringParam>`));
    assert.ok(xml.includes(`name="LastResult">${total}</hp:stringParam>`));
  }
});

test("같은 파일에 여러 과목과 40명이 넘는 명단을 넣어도 수식 필드가 겹치지 않고 0을 유지한다", async () => {
  const rows = Array.from({ length: 43 }, (_, i) => ({ ...student, sid: String(20101 + i) }));
  const [first, second] = await summaries(subject("가", true, rows), subject("나", false, [
    { ...student, sup: 0, emo: 0, men: 0, base: 0, total: 0 },
  ]));
  assert.equal(grid(first).length, 44);
  assert.deepEqual(grid(second)[1].slice(3), ["0", "0", "0", "0", "0"]);
  const xml = first + second;
  const fields = [...xml.matchAll(/<hp:fieldBegin id="(\d+)" type="FORMULA"/g)].map(m => m[1]);
  const ends = [...xml.matchAll(/<hp:fieldEnd beginIDRef="(\d+)"/g)].map(m => m[1]);
  assert.equal(new Set(fields).size, 44);
  assert.deepEqual(fields, ends);
  assert.match(second, /name="LastResult">0<\/hp:stringParam>/);
});
