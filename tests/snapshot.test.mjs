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

import { runSnapshot, snapshotIndex } from "../netlify/lib/snapshot.mjs";

function memoryDb() {
  const rows = new Map([["kd_demo", {value: '{"n":1}'}]]);
  const snapshot = id => ({ id, exists: rows.has(id), data: () => rows.get(id) });
  const reads = [];
  const query = (filters = []) => ({
    where(_, op, bound) {
      const test = { "<": id => id < bound, ">": id => id > bound, ">=": id => id >= bound }[op];
      assert.ok(test);
      return query([...filters, test]);
    },
    async get() {
      const ids = [...rows.keys()].filter(id => filters.every(test => test(id)));
      reads.push(...ids);
      return { docs: ids.map(snapshot) };
    },
  });
  const col = {
    ...query(),
    doc(id) {
      assert.doesNotMatch(id, /^__.*__$/);
      return { id, get: async () => snapshot(id), delete: async () => rows.delete(id) };
    },
  };
  const db = {
    rows, reads, collection: () => col,
    bulkWriter: () => ({
      set: async (ref, data) => {
        if (db.fail) throw new Error("쓰기 실패");
        rows.set(ref.id, data);
      },
      delete: async ref => {
        if (db.failDelete) throw new Error("정리 실패");
        rows.delete(ref.id);
      },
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

test("스냅샷 조회 단계에서 계정·증빙 원본과 과거 사본을 제외하되 인접 자료는 모두 읽는다", async () => {
  const db = memoryDb();
  const omit = ["__snap__prior", "__bkkeys__v2", "kd_accounts", "kd_accounts__chunk__x__0000",
    "kd_volunteer_img_사진", "kd_volunteer_img_v1:2026__chunk__x__0000", "kd_volunteer_pdf_",
    "kd_volunteer_pdf_demo__chunk__x__0000"];
  const keep = ["A", "_0", "_`", "kd_account", "kd_accounts!", "kd_accounts__chunk_", "kd_accounts__chunk_`",
    "kd_accounts_public", "kd_volunteer_img", "kd_volunteer_img`", "kd_volunteer_pdf", "kd_volunteer_pdf`",
    "kd_volunteer_records", "학기"];
  for (const key of [...omit, ...keep]) db.rows.set(key, { value: "{}" });
  const result = await runSnapshot(db);
  assert.deepEqual(db.reads.sort(), [...keep, "kd_demo"].sort());
  assert.equal(result.keys, keep.length + 1);
  assert.equal(result.cleanupWarning, undefined);
  for (const key of keep) assert.ok(db.rows.has(snapDocId(result.snapId, key)));
});

test("보관 기한 만료본 정리 실패는 새 회차를 보존하고 경고만 반환한다", async () => {
  const db = memoryDb();
  const start = Date.parse("2026-12-16T03:00:00Z");
  for (let i = 0; i < 28; i++) await runSnapshot(db, { now: new Date(start + 60000 * i) });
  db.failDelete = true;
  const result = await runSnapshot(db, { now: new Date(start + 60000 * 28), scheduled: true });
  const list = snapshotIndex(await db.collection().doc("__snapindex__v2").get());
  assert.equal(list.length, 28);
  assert.equal(list[0].id, result.snapId);
  assert.equal(list[0].scheduled, true);
  assert.equal(result.removed, 0);
  assert.match(result.cleanupWarning, /1건/);
  assert.ok(db.rows.has(snapDocId(result.snapId, "kd_demo")));
});

test("회차 확인부터 실제 문서 복사와 목록 등록까지 수동 사본과 함께 유지한다", async () => {
  const { runScheduledSnapshot } = await import("../netlify/lib/scheduledSnapshot.mjs");
  const db = memoryDb();
  const now = new Date("2026-12-17T03:10:00Z");
  const manual = await runSnapshot(db,{now});
  const auto = await runScheduledSnapshot(db,{now});
  assert.notEqual(manual.snapId, auto.snapId);
  assert.equal(db.rows.get(snapDocId(auto.snapId,"kd_demo")).value,'{"n":1}');
  assert.deepEqual(await runScheduledSnapshot(db,{now}),{skipped:true});
  const index = JSON.parse(db.rows.get("__snapindex__v2").value);
  assert.equal(index.length,2);
  assert.equal(index.find(row => row.scheduled).id,auto.snapId);
  assert.equal(JSON.parse(db.rows.get("__snaprun__v1").value).state,"complete");
  assert.equal(auto.keys,1);
});
