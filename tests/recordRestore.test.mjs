import { test } from "node:test";
import assert from "node:assert/strict";
import { mergeRecordBlanks, recordLabel } from "../src/recordRestore.js";

test("생기부 되살리기: 빈 칸만 백업에서 채우고 지금 글은 그대로", () => {
  const bak = { students: { A: { auto: { t: "백업 글", at: "1", by: "가" }, career: { t: "옛 진로", at: "1", by: "가" } }, B: { auto: { t: "B 글", at: "1", by: "가" } } } };
  const now = { students: { A: { auto: { t: "", at: "2026-12-09T03:00:00", by: "나" }, career: { t: "새 진로", at: "3", by: "가" } } }, activities: [1] };
  const r = mergeRecordBlanks(now, bak);
  assert.equal(r.merged.students.A.auto.t, "백업 글");
  assert.equal(r.merged.students.A.career.t, "새 진로");
  assert.equal(r.merged.students.B.auto.t, "B 글");
  assert.deepEqual(r.merged.activities, [1]);
  assert.equal(r.restored.length, 2);
  assert.deepEqual(r.cleared, [{ by: "나", at: "2026-12-09T03:00", n: 1 }]);
  assert.equal(mergeRecordBlanks(now, bak, { fields: ["career"] }).restored.length, 0);
  assert.equal(recordLabel("kd_rec_hr_v1:2026:2-1"), "생기부 학급담임 · 2026학년도 2학년 1반");
});
