import { test } from "node:test";
import assert from "node:assert/strict";
import { planSnapshot, pruneSnapshots, snapIdOf, snapDocId } from "../netlify/lib/snapshot.mjs";

test("스냅샷: 자료와 조각은 복사, 계정 원본·백업·조각 빠진 자료는 빼요", () => {
  const docs = [
    { id: "kd_roster", data: { value: "{}", chunked: false, byteLength: 2, updatedAt: "t" } },
    { id: "kd_big", data: { chunked: true, batchId: "b1", chunks: 2, byteLength: 9 } },
    { id: "kd_big__chunk__b1__0000", data: { data: "AA" } },
    { id: "kd_big__chunk__b1__0001", data: { data: "BB" } },
    { id: "kd_broken", data: { chunked: true, batchId: "b2", chunks: 2 } },
    { id: "kd_broken__chunk__b2__0000", data: { data: "AA" } },
    { id: "kd_accounts", data: { value: "{\"pw\":1}", chunked: false } },
    { id: "kd_accounts__chunk__x__0000", data: { data: "x" } },
    { id: "kd_accounts_public", data: { value: "{}", chunked: false } },
    { id: "__bk__kd_roster__abc", data: { value: "{}", chunked: false } },
    { id: "__snap__20261213-1800__kd_roster", data: { value: "{}", chunked: false } },
  ];
  const plan = planSnapshot(docs);
  assert.deepEqual(plan.map(p => p.key).sort(), ["kd_accounts_public", "kd_big", "kd_roster"]);
  assert.equal(plan.find(p => p.key === "kd_big").chunks.length, 2);
});

test("스냅샷 이름은 한국 시각, 오래된 것은 지워요", () => {
  assert.equal(snapIdOf(new Date("2026-12-13T09:00:00Z")), "20261213-1800");
  assert.equal(snapDocId("20261213-1800", "kd_roster"), "__snap__20261213-1800__kd_roster");
  const index = Array.from({ length: 30 }, (_, i) => ({ id: `202612${String(i + 1).padStart(2, "0")}-1200` }));
  const { kept, removed } = pruneSnapshots(index, 28);
  assert.equal(kept.length, 28); assert.equal(removed.length, 2);
  assert.equal(kept[0].id, "20261230-1200"); assert.deepEqual(removed.map(r => r.id), ["20261202-1200", "20261201-1200"]);
});
