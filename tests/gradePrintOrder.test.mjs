import test from "node:test";
import assert from "node:assert/strict";
import { sortPrintRows } from "../src/gradePrintOrder.js";

const rows = [
  { sid: "20203", classNumber: 2, number: 3, rank: 1 },
  { sid: "20110", classNumber: 1, number: 10, rank: 2 },
  { sid: "20102", classNumber: 1, number: 2, rank: null },
  { sid: "20109", classNumber: 1, number: 9, rank: 2 },
];
const ids = order => sortPrintRows(rows, order).map(row => row.sid);

test("학번순은 반·번호 순", () => assert.deepEqual(ids("sid"), ["20102", "20109", "20110", "20203"]));
test("석차순은 동석차를 학번순으로, 석차 없는 학생은 맨 뒤", () => assert.deepEqual(ids("rank"), ["20203", "20109", "20110", "20102"]));
test("원래 목록은 바꾸지 않음", () => { sortPrintRows(rows, "rank"); assert.equal(rows[0].sid, "20203"); assert.equal(rows[2].sid, "20102"); });
