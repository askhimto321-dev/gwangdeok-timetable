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

import { runSnapshot } from "../netlify/lib/snapshot.mjs";

function memoryDb() {
  const rows = new Map([["kd_demo", {value: '{"n":1}'}]]);
  const snapshot = id => ({ id, exists: rows.has(id), data: () => rows.get(id) });
  const col = {
    doc(id) {
      assert.doesNotMatch(id, /^__.*__$/);
      return { id, get: async () => snapshot(id), delete: async () => rows.delete(id) };
    },
    where(_, op, key) {
      return {get: async () => ({docs: [...rows.keys()].filter(id => op === "<" ? id < key : id >= key).map(snapshot)})};
    },
  };
  const db = {
    rows, collection: () => col,
    bulkWriter: () => ({
      set: async (ref, data) => {
        if (db.fail) throw new Error("쓰기 실패");
        rows.set(ref.id, data);
      },
      delete: async ref => rows.delete(ref.id),
      close: async () => {},
    }),
    runTransaction: async fn => fn({get: ref => ref.get(), set: (ref, d) => rows.set(ref.id, d)}),
  };
  return db;
}

test("같은 시각의 수동·예약본은 독립적이고 28회까지 보관한다", async () => {
  const db = memoryDb();
  const now = new Date("2026-12-16T03:00:00Z");
  const a = await runSnapshot(db, { now, scheduled: true });
  db.rows.set("kd_demo", {value: '{"n":2}'});
  const b = await runSnapshot(db, { now });
  assert.notEqual(a.snapId, b.snapId);
  const list = () => JSON.parse(db.rows.get("__snapindex__v2").value);
  assert.equal(list().find(s => s.scheduled).id, a.snapId);
  assert.equal(list().find(s => !s.scheduled).id, b.snapId);
  assert.equal(db.rows.get(snapDocId(a.snapId, "kd_demo")).value, '{"n":1}');
  assert.equal(db.rows.get(snapDocId(b.snapId, "kd_demo")).value, '{"n":2}');
  for (let n = 1; n <= 28; n++) await runSnapshot(db, { now: new Date(+now + n*60000) });
  assert.equal(list().length, 28);
  assert.ok(!db.rows.has(snapDocId(a.snapId, "kd_demo")));
  assert.equal(db.rows.size, 58);
});

test("개별 쓰기 실패, 조각 누락, 색인 손상 시 완료 목록을 덮지 않는다", async () => {
  const db = memoryDb();
  const index = "__snapindex__v2";
  db.fail = true;
  await assert.rejects(runSnapshot(db), /처리 실패/);
  assert.equal(db.rows.has(index), false);
  db.fail = false;
  db.rows.set("kd_demo_large", {chunked:true, chunks:2, batchId:"m"});
  await assert.rejects(runSnapshot(db), /조각/);
  db.rows.delete("kd_demo_large");
  db.rows.set(index, {value:"broken"});
  await assert.rejects(runSnapshot(db));
  assert.equal(db.rows.get(index).value,"broken");
});
