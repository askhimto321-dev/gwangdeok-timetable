import assert from "node:assert/strict";
import test from "node:test";
import { paragraphCut } from "../src/homeroomPrint.js";

const cutAt = (text, capacity) => paragraphCut(Array.from(text), s => Array.from(s).length <= capacity);

test("진로활동 한 문단이 한 쪽에 들어가면 그대로 둔다", () => {
  const text = "활동 과정과 탐구 결과를 정리함.";
  assert.equal(cutAt(text, text.length), text.length);
  assert.equal(cutAt(text, 0), 0);
});

test("한 쪽을 넘으면 소수점 대신 가까운 문장 끝을 우선하고 다음 쪽에 한두 글자만 남기지 않는다", () => {
  const prefix = "가".repeat(400) + " 결과를 정리함.";
  const text = prefix + " 관측한 값은 3.14이며 " + "나".repeat(150);
  assert.equal(cutAt(text, prefix.length + 14), prefix.length);
  const long = "다".repeat(600);
  assert.equal(cutAt(long, 599), 500);
});

test("문장 끝이 없으면 어절을 우선하고 공백이 없는 긴 문구도 중복·누락 없이 나눈다", () => {
  const phrase = "서로 다른 측정값을 비교하고 ";
  assert.equal(cutAt(phrase + "근거".repeat(100), phrase.length + 3), phrase.length);
  const original = "가📝나".repeat(1900);
  const remaining = Array.from(original);
  const pages = [];
  while (remaining.length) {
    const n = paragraphCut(remaining, s => Array.from(s).length <= 700);
    assert.ok(n > 0 && n <= 700);
    pages.push(remaining.splice(0, n).join(""));
  }
  assert.equal(pages.join(""), original);
  assert.ok(pages.every(p => p.isWellFormed()));
});
