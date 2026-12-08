import { test } from "node:test";
import assert from "node:assert/strict";
import { mergeEventItems } from "../src/recordText.js";

const it = (sid, ev, text) => ({ sid, eventKey: `self|${ev}`, event: ev, area: "self", text });
test("행사 세특 다시 올리기: 같으면 그대로 · 새로 · 바뀜 · 다른 파일 이름도 한 건", () => {
  const first = mergeEventItems([], [it("20101", "A", "가"), it("20101", "B", "나")], "f_1.xlsx", "t1");
  assert.deepEqual(first.tally, { add: 2, chg: 0, same: 0 });
  assert.equal(first.items[0].newAt, undefined);
  const second = mergeEventItems(first.items, [it("20101", "A", "가"), it("20101", "B", "나 고침"), it("20101", "C", "다")], "f_2.xlsx", "t2");
  assert.deepEqual(second.tally, { add: 1, chg: 1, same: 1 });
  assert.equal(second.items.length, 3);
  const byEv = Object.fromEntries(second.items.map(x => [x.event, x]));
  assert.equal(byEv.A.changedAt, undefined); assert.equal(byEv.A.addedAt, "t1");
  assert.equal(byEv.B.changedAt, "t2"); assert.equal(byEv.B.prevText, "나");
  assert.equal(byEv.C.newAt, "t2");
});
