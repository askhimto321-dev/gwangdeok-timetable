import test from "node:test";
import assert from "node:assert/strict";
import { DIGIT_PROTOS } from "../src/volunteerDigits.js";
import { GLYPH_W, GLYPH_H, readDigitCell, readForm, tidyRows, matchPerson, fixByRoster } from "../src/volunteerOcr.js";

// 확인서 숫자 모양만으로 만든 회색조 칸. 스캔 시 획 사이가 합쳐진 상황을 재현한다.
function drawCell(text, gap) {
  const w = 80, h = 40, g = new Uint8Array(w*h).fill(255);
  let dx = 15;
  for (const ch of text) {
    const proto = DIGIT_PROTOS.find(p => p.d === Number(ch));
    const ink = Array.from({ length: GLYPH_W * GLYPH_H }, (_, i) => i).filter(i => proto.c[i] >= 0.5);
    const xs = ink.map(i => i % GLYPH_W);
    const left = Math.min(...xs), right = Math.max(...xs);
    for (const i of ink) g[(10 + Math.floor(i / GLYPH_W)) * w + dx + i % GLYPH_W - left] = 0;
    dx += right - left + 1 + gap;
  }
  return { g, w, x0:0, x1:w, y0:0, y1:h };
}
const digitCell = (text, gap) => readDigitCell(drawCell(text, gap), DIGIT_PROTOS);

test("붙어 있는 두 자리 번호를 나누되 재분리한 번호에 확인 표시를 남긴다", () => {
  for (const text of ["11", "17", "21", "23", "31", "42"]) {
    for (const gap of [0, 1]) {
      const result = digitCell(text, gap);
      assert.equal(result.text, text);
      assert.ok(result.conf < 60);
    }
    assert.equal(digitCell(text, 3).text, text);
  }
  for (const text of "0123456789") assert.equal(digitCell(text, 0).text, text);
});

test("같은 줄에서 첫 글자를 더 읽은 이름과 유효한 번호 대안을 함께 보존한다", async () => {
  const w = 650, h = 50, g = new Uint8Array(w*h).fill(255);
  const V = Array.from({ length:13 }, (_, i) => 10 + i*50);
  for (const i of [1, 2, 3, 4, 5]) {
    for (let y=12; y<32; y++) g.fill(0, y*w+V[i]+20, y*w+V[i]+23);
  }
  const ocr = async () => ({ text:"나다", conf:92, alts:["가 나 다", "나다"] });
  const digits = cell => cell.x0 === V[3]+6 ? { text:"21", conf:40, alts:["23", "91", "23"] } : { text:"1", conf:95 };
  const read = await readForm(g, w, h, { V, rows:[[1,49]] }, ocr, { digits });
  const [row] = tidyRows(read.rows);
  assert.equal(row.name, "가나다");
  assert.deepEqual(row.nameAlts, ["나다"]);
  assert.deepEqual(row.noAlts, [23]);
  assert.deepEqual(row.warn.sort(), ["name","no"]);
});

const roster = [
  { grade:1, cls:1, no:21, name:"가나다" },
  { grade:1, cls:1, no:7, name:"라바마" },
];
test("성만 빠진 이름은 확실한 반·번호에서만 보완하고 학생을 임의로 바꾸지 않는다", () => {
  const row = { grade:1, cls:1, no:21, name:"나다" };
  assert.equal(matchPerson(row, roster).status, "renamed");
  assert.equal(matchPerson({ ...row, no:7, warn:["no","name"] }, roster).status, "unknown");
  const competing = [...roster, { grade:1, cls:1, no:6, name:"나다" }];
  assert.equal(matchPerson({ ...row, no:6, warn:["no"] }, competing).status, "unknown");
  assert.equal(matchPerson({ ...row, no:7, name:"가나자", warn:["no","name"] }, roster).status, "unknown");
});

test("확인·편집·재확인 대기 중인 행을 누가기록 생성 때 다른 명렬 값으로 덮어쓰지 않는다", () => {
  const source = { grade:1, cls:1, no:7, name:"가나다", warn:["hours"] };
  const rows = [{checked:true}, {edited:true}, {recheck:true}, {inferred:"번호 일치"}, {suggestions:[roster[0]]}]
    .map(flags => ({ ...source, ...flags }));
  const [form] = fixByRoster([{rows}], roster);
  assert.deepEqual(form.rows, rows);
});

test("반·번호·시간의 붙은 두 자리 숫자 세 칸을 빗금으로 자동 제외하지 않는다", async () => {
  const w = 1000, h = 50, g = new Uint8Array(w*h).fill(255);
  const V = Array.from({ length:13 }, (_, i) => 10 + i*80);
  for (const [i, text] of ["1","1","10","21","1","10"].entries()) {
    const src = drawCell(text, 1);
    for (let y = 0; y < src.y1; y++) g.set(src.g.subarray(y*src.w, (y+1)*src.w), (5+y)*w+V[i]);
  }
  const ocr = async () => ({text:"가나다", conf:95});
  const digits = cell => readDigitCell(cell, DIGIT_PROTOS);
  const read = await readForm(g, w, h, { V, rows:[[1,49]] }, ocr, { digits });
  const [row] = tidyRows(read.rows);
  assert.deepEqual([row.cls,row.no,row.hours,row.struck], [10,21,10,false]);
});
