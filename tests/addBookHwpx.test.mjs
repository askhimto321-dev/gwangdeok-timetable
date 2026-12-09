import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { buildAddBookHwpx } from "../src/addBookHwpx.js";
import { unzip } from "../src/addPlanHwpx.js";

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
  assert.match(xml, /rowCnt="20" colCnt="19"/);
  assert.match(xml, /<hp:t>화학<\/hp:t>/); assert.match(xml, /<hp:t>교사A<\/hp:t>/);
  assert.match(xml, /<hp:cellAddr colAddr="18" rowAddr="18"\/>/);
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
  assert.match(bookOnly.xml, /추가학습 출석부/);
});
