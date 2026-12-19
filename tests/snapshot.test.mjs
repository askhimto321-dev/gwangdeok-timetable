import { createHash } from "node:crypto";
import { Timestamp } from "firebase-admin/firestore";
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

import { runSnapshot, snapshotIndex, parseManifest } from "../netlify/lib/snapshot.mjs";

function memoryDb() {
  const rows = new Map([["kd_demo", {value: '{"n":1}'}]]);
  const snapshot = id => ({ id, exists: rows.has(id), data: () => rows.get(id), updateTime:rows.get(id)?.stamp });
  const reads = [];
  const query = (filters = [], fields) => ({
    where(_, op, bound) {
      const test = { "<": id => id < bound, ">": id => id > bound, ">=": id => id >= bound }[op];
      assert.ok(test);
      return query([...filters, test], fields);
    },
    select: (...mask) => query(filters, mask),
    async get(view = rows) {
      assert.ok(fields.includes("value") && !fields.includes("data"));
      const ids = [...view.keys()].filter(id => filters.every(test => test(id)));
      reads.push(...ids);
      return { docs: ids.map(id => {
        const data = Object.fromEntries(fields.filter(field => Object.hasOwn(view.get(id), field))
          .map(field => [field, view.get(id)[field]]));
        return { id, data: () => data, updateTime:view.get(id).stamp };
      }) };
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
    rows, reads, collection: () => col, fetches: [], active: 0, peak: 0, writes: 0,
    async getAll(...refs) {
      db.fetches.push(refs.map(ref => ref.id));
      db.peak = Math.max(db.peak, ++db.active);
      await new Promise(resolve => setImmediate(resolve));
      db.active--;
      return refs.map(ref => snapshot(ref.id)).reverse();
    },
    bulkWriter: () => ({
      count: 0,
      async set(ref, data) {
        assert.ok(++this.count <= 8);
        db.writes++;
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
  db.writes = 0;
  db.rows.set("kd_demo_large", {chunked:true, chunks:2, batchId:"m"});
  await assert.rejects(runSnapshot(db), /조각/);
  db.rows.set("kd_demo_large", {value:"not-json"});
  await assert.rejects(runSnapshot(db), { message: "스냅샷 원본 자료 형식 오류" });
  db.rows.delete("kd_demo_large");
  db.rows.set(index, {value:"broken"});
  await assert.rejects(runSnapshot(db));
  assert.equal(db.rows.get(index).value,"broken");
  assert.equal(db.writes, 0);
});

test("초기 쓰기 실패 시 남은 조각을 불러오지 않는다", async () => {
  const db = memoryDb();
  db.rows.set("kd_big", { chunked: true, chunks: 80, batchId: "new", byteLength: 80 });
  for (let i = 0; i < 80; i++) {
    db.rows.set("kd_big__chunk__new__" + String(i).padStart(4, "0"), { data: "YQ==" });
  }
  db.fail = true;
  await assert.rejects(runSnapshot(db), /처리 실패/);
  assert.equal(db.fetches.length, 3);
  assert.ok(db.writes <= 24);
  assert.ok(!db.rows.has("__snapindex__v2"));
});

test("이전 조각 본문을 읽지 않고 현행 조각만 한정된 동시성으로 복사하며 첨부 속성을 보존한다", async () => {
  const db = memoryDb();
  const key = "kd_attachment";
  const manifest = { binary: true, encoding: "base64-binary", chunked: true, batchId: "live", chunks: 51,
    byteLength: 51, size: 51, contentType: "application/pdf", fileName: "보고서.pdf", metadata: { year: 2026 } };
  db.rows.set(key, manifest);
  const ids = Array.from({ length: manifest.chunks }, (_, index) => {
    const id = key + "__chunk__live__" + String(index).padStart(4, "0");
    db.rows.set(id, { data: Buffer.from([index]).toString("base64"), index, key, batchId: "live", binary: true });
    db.rows.set(id.replace("live", "old"), { get data() { throw new Error("이전 조각 본문 조회"); } });
    return id;
  });
  const stages = [];
  const { snapId } = await runSnapshot(db, { onProgress: stage => stages.push(stage) });
  assert.deepEqual(stages, ["reading", "copying", "indexing"]);
  assert.deepEqual(db.fetches.flat().sort(), ids);
  assert.ok(db.fetches.every(batch => batch.length <= 8));
  assert.equal(db.peak, 3);
  assert.equal(db.writes, ids.length + 2);
  const { snapOf, snapAt, ...saved } = db.rows.get(snapDocId(snapId, key));
  assert.equal(snapOf, key);
  assert.ok(snapAt);
  assert.deepEqual(saved, manifest);
  for (const id of ids) assert.deepEqual(db.rows.get(snapDocId(snapId, id)), db.rows.get(id));
});

test("조회 도중 누락·변경되거나 잘린 조각은 공개하지 않고 시도한 사본만 정리한다", async () => {
  for (const damage of ["missing", "batch", "size", "empty"]) {
    const db = memoryDb();
    const { snapId } = await runSnapshot(db);
    const prior = db.rows.get("__snapindex__v2").value;
    db.rows.set("kd_big", { chunked: true, chunks: 26, batchId: "new", byteLength: 26 });
    for (let i = 0; i < 26; i++) {
      db.rows.set("kd_big__chunk__new__" + String(i).padStart(4, "0"), { data: "YQ==" });
    }
    await assert.rejects(runSnapshot(db, { onProgress(stage) {
      if (stage !== "copying") return;
      const id = "kd_big__chunk__new__0025";
      if (damage === "missing") db.rows.delete(id);
      if (damage === "batch") db.rows.set(id, { data: "YQ==", batchId: "old" });
      if (damage === "size") db.rows.set(id, { data: "YWE=" });
      if (damage === "empty") db.rows.set(id, { data: "" });
    }}), /조각/);
    assert.equal(db.rows.get("__snapindex__v2").value, prior);
    assert.deepEqual([...db.rows.keys()].filter(key => key.startsWith("__snap__")), [snapDocId(snapId, "kd_demo")]);
  }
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

test("손상된 색인에 같은 회차가 두 번 있으면 만료 정리가 보관 중인 회차를 지우지 않는다", async () => {
  const db = memoryDb();
  const now = Date.parse("2027-02-28T14:00:00Z");
  for (let i = 0; i < 27; i++) await runSnapshot(db, { now:new Date(now + 60000 * i) });
  const key = "__snapindex__v2";
  const list = JSON.parse(db.rows.get(key).value);
  const id = list.at(-1).id;
  db.rows.set(key, { value: JSON.stringify([...list, list.at(-1)]) });
  const before = structuredClone(db.rows);
  await assert.rejects(runSnapshot(db, { now:new Date(now + 3600000) }), /목록/);
  assert.ok(db.rows.has(snapDocId(id,"kd_demo")));
  assert.deepEqual(db.rows, before);
});

test("전년도 명단과 올해 명단 중 하나라도 빠지거나 크기가 틀리면 완료가 아니다", async () => {
  for (const key of ["kd_roster", "kd_y2027__kd_roster"]) {
    for (const damaged of [{chunked:false}, {value: "{} ", byteLength:2}, {value:"[]", chunked:""}]) {
      const db = memoryDb();
      for (const id of ["kd_roster", "kd_y2027__kd_roster"]) db.rows.set(id,{value:'{"ok":1}'});
      await runSnapshot(db);
      db.rows.set(key, damaged);
      const before = structuredClone(db.rows);
      await assert.rejects(runSnapshot(db), /원본|대상/);
      assert.deepEqual(db.rows,before);
    }
  }
});

test("분할 자료는 길이가 맞아도 깨진 JSON·UTF-8·다른 인코딩·비정규 base64를 통과시키지 않는다", async () => {
  for (const [encoding, data] of [
    ["base64-utf8", Buffer.from('{"x":').toString("base64")],
    ["base64-utf8", Buffer.from([34, 255, 34]).toString("base64")],
    ["base64-binary", Buffer.from('{}').toString("base64")],
    ["base64-utf8", "e31="],
  ]) {
    const db = memoryDb();
    const key = "kd_y2027__kd_grades_semesters";
    await runSnapshot(db);
    db.rows.set(key, {chunked:true, chunks:1, batchId:"m", byteLength:Buffer.from(data,"base64").length, encoding});
    db.rows.set(key + "__chunk__m__0000", {data});
    const before = structuredClone(db.rows);
    await assert.rejects(runSnapshot(db), /조각|형식/);
    assert.deepEqual(db.rows,before);
  }
});

test("두 학년도의 분할 원본을 보존하며 예약 실패·복구·수동 백업을 반복한다", async () => {
  const { runScheduledSnapshot } = await import("../netlify/lib/scheduledSnapshot.mjs");
  const db = memoryDb();
  const start = Date.parse("2027-03-01T03:00:00Z");
  const originals = new Map();
  for (const [key, grade] of [["kd_grades_semesters", 0], ["kd_y2027__kd_grades_semesters", 100]]) {
    const raw = Buffer.from(JSON.stringify({ text: "한글🌱".repeat(75000), grade }));
    const parts = [raw.subarray(0,10), raw.subarray(10,430090), raw.subarray(430090)];
    originals.set(key, {chunked:true, batchId:"x", chunks:parts.length, byteLength:raw.length, encoding:"base64-utf8"});
    parts.forEach((part, index) => originals.set(key+"__chunk__x__000"+index, {key,index,data:part.toString("base64")}));
  }
  for (const [key, row] of originals) db.rows.set(key,structuredClone(row));
  const assertCopy = id => {
    for (const [key, row] of originals) {
      assert.deepEqual(db.rows.get(key),row);
      const { snapOf, snapAt, sha256, ...saved } = db.rows.get(snapDocId(id,key));
      if(row.chunked) {
        const bytes = Buffer.concat(Array.from({length:row.chunks},(_,i)=>Buffer.from(originals.get(key+"__chunk__x__000"+i).data,"base64")));
        assert.equal(sha256,createHash("sha256").update(bytes).digest("hex"));
      }
      assert.deepEqual(saved,row);
    }
  };
  for (let i = 0; i < 3; i++) {
    const slot = start + i * 86400000;
    const manual = await runSnapshot(db,{now:new Date(slot)});
    assertCopy(manual.snapId);
    const index = db.rows.get("__snapindex__v2").value;
    db.fail = true;
    await assert.rejects(runScheduledSnapshot(db,{now:new Date(slot)}), /처리 실패/);
    db.fail = false;
    assert.equal(JSON.parse(db.rows.get("__snaprun__v1").value).state,"failed");
    assert.equal(db.rows.get("__snapindex__v2").value,index);
    const retry = await runScheduledSnapshot(db,{now:new Date(slot + 300000)});
    assert.equal(JSON.parse(db.rows.get("__snaprun__v1").value).state,"complete");
    assertCopy(retry.snapId);
    assertCopy(manual.snapId);
  }
});

test("여러 학년도의 목록이 한 문서에 들어갈 수 없으면 미등록 사본을 대량으로 쓰기 전에 멈춘다", async () => {
  const db = memoryDb();
  for (let i=0; i<11000; i++) {
    const key = "kd_y2027__kd_grade_sim_presets_v1:"+String(i).padStart(5,"0");
    db.rows.set(key,{value:"{}",updatedAt:"2027-03-01T03:00:00.000Z"});
  }
  await assert.rejects(runSnapshot(db), /목록.*크기/);
  assert.equal(db.writes,0);
  assert.ok(!db.rows.has("__snapindex__v2"));
});

test("2028년 첫 회차부터 2026·2027학년도 마지막 수동·예약본을 최근 28회와 중복 없이 계속 보관한다", async () => {
  const db = memoryDb();
  const cut = Date.parse("2027-03-01T00:00:00+09:00");
  const list = () => JSON.parse(db.rows.get("__snapindex__v2").value);
  const take = async (ms,scheduled=true) => (await runSnapshot(db,{now:new Date(ms),scheduled})).snapId;
  db.rows.set("kd_roster", {value:'{"year":2026}'});
  const first = await take(cut-60000);
  const final = await take(cut-1,false);
  db.rows.set("kd_y2027__kd_roster", {value:'{"year":2027}'});
  for (let n=0;n<60;n++) {
    await take(cut + n*60000);
    const rows = list();
    assert.equal(rows.length,Math.min(n+3,n < 27 ? 28 : 29));
    assert.equal(rows.filter(r=>r.id===final).length,1);
    assert.equal(rows.at(-1).id,n < 26 ? first : final);
    assert.ok(db.rows.has("__snapmeta__"+final));
    assert.equal(db.rows.get(snapDocId(final,"kd_roster")).value,'{"year":2026}');
    assert.ok(!db.rows.has(snapDocId(final,"kd_y2027__kd_roster")));
  }
  assert.ok(!db.rows.has("__snapmeta__"+first));
  assert.ok(!db.rows.has(snapDocId(first,"kd_roster")));
  const leap = Date.parse("2028-03-01T00:00:00+09:00");
  const feb28 = await take(leap-86400001,false);
  const next = await take(leap-1);
  assert.match(next,/^20280229-2359-59999-/);
  assert.ok(list().some(r=>r.id===final));
  db.rows.set("kd_y2028__kd_roster", {value:'{"year":2028}'});
  for (let n=0;n<60;n++) {
    const latest = await take(leap+n*60000,n%2===0);
    const rows = snapshotIndex(await db.collection().doc("__snapindex__v2").get());
    assert.equal(rows.length,n<27 ? 29 : 30);
    assert.equal(rows[0].id,latest);
    assert.equal(rows.at(-1).id,final);
    assert.equal(rows.filter(row=>row.id===next).length,1);
    if (n>=27) assert.equal(rows.at(-2).id,next);
    for (const row of rows.filter(r=>r.id===final || r.id===next)) {
      const entries = parseManifest(await db.collection().doc("__snapmeta__"+row.id).get(),row);
      for (const entry of entries) {
        const saved = db.rows.get(snapDocId(row.id,entry.key));
        assert.equal(saved.value,db.rows.get(entry.key).value);
        assert.equal(saved.sha256,entry.sha256);
      }
      assert.ok(!db.rows.has(snapDocId(row.id,"kd_y2028__kd_roster")));
    }
  }
  assert.ok(!db.rows.has("__snapmeta__"+feb28));
  assert.ok(!db.rows.has(snapDocId(feb28,"kd_y2027__kd_roster")));
  assert.equal(db.rows.get("kd_roster").value,'{"year":2026}');
});

test("마감본 보호는 2026학년도부터 적용하고 누락 연도와 뒤늦게 등록된 회차를 구별한다", () => {
  const times = [
    "2026-02-28T23:59:59.999+09:00", // 서비스 시작 전
    "2027-02-28T23:59:59.999+09:00", // 2026학년도 마지막
    "2027-03-01T00:00:00.000+09:00", // 2027학년도 첫 회차
    "2028-02-29T23:59:59.999+09:00", // 2027학년도 마지막
    "2030-02-28T23:59:59.999+09:00", // 2029학년도 마지막
    "2030-03-01T00:00:00.000+09:00",
  ];
  const rows = times.map(at=>({at,id:snapIdOf(new Date(at))}));
  const {kept,removed} = pruneSnapshots([rows[1],rows[0],rows[5],rows[2],rows[4],rows[3]],1);
  assert.deepEqual(kept,[rows[5],rows[4],rows[3],rows[1]]);
  assert.deepEqual(removed,[rows[2],rows[0]]);
});

test("2028년 첫 백업에서 두 마감 연도 중 어느 한 목록이라도 손상·유실되면 새 회차 등록과 기존 삭제를 멈춘다", async () => {
  const db = memoryDb();
  const leap = Date.parse("2028-03-01T00:00:00+09:00");
  const take = async ms => (await runSnapshot(db,{now:new Date(ms)})).snapId;
  const y26 = await take(Date.parse("2027-02-28T23:59:59.999+09:00"));
  const first = await take(leap-28000);
  for (let i=27;i>1;i--) await take(leap-i*1000);
  const y27 = await take(leap-1);
  const original = structuredClone(db.rows);
  for (const id of [y26,y27]) {
    const key = "__snapmeta__"+id;
    const old = db.rows.get(key);
    db.rows.delete(key);
    const writes = db.writes;
    await assert.rejects(take(leap),/목록/);
    assert.equal(db.writes,writes);
    db.rows.set(key,old);
    assert.deepEqual(db.rows,original);
    await assert.rejects(runSnapshot(db,{now:new Date(leap), onProgress(stage) {
      if (stage==="indexing") db.rows.set(key,{value:old.value.replace("kd_demo","kd_fake")});
    }}),/목록 검증값/);
    db.rows.set(key,old);
    assert.deepEqual(db.rows,original);
  }
  const current = await take(leap);
  const list = snapshotIndex(await db.collection().doc("__snapindex__v2").get());
  assert.equal(list[0].id,current);
  assert.ok(list.some(row=>row.id===y26) && list.some(row=>row.id===y27));
  assert.ok(!db.rows.has("__snapmeta__"+first));
});

test("최근 28회 밖의 2026학년도 마지막 회차가 복사 중 색인에서 사라져도 자동 만료로 오인하지 않는다", async () => {
  const db = memoryDb(), index = "__snapindex__v2";
  const start = Date.parse("2028-03-01T00:00:00+09:00");
  const take = async ms => (await runSnapshot(db,{now:new Date(ms)})).snapId;
  const y26 = await take(Date.parse("2027-02-28T23:59:59.999+09:00"));
  await take(start-1);
  for (let n=0;n<28;n++) await take(start+n);
  const prior = structuredClone(db.rows);
  const rows = snapshotIndex(await db.collection().doc(index).get());
  assert.equal(rows.length,30);
  const value = JSON.stringify(rows.filter(row=>row.id!==y26));
  const incomplete = {value,sha256:createHash("sha256").update(value).digest("hex")};
  await assert.rejects(runSnapshot(db,{now:new Date(start+28),onProgress(stage) {
    if (stage==="indexing") db.rows.set(index,incomplete);
  }}),/목록이 유실/);
  assert.deepEqual(db.rows,prior.set(index,incomplete));
  assert.ok(db.rows.has(snapDocId(y26,"kd_demo")));
});

test("직전 학년도 최종본의 자료 목록이 손상되면 기존 회차를 만료 처리하지 않는다", async () => {
  const db = memoryDb();
  const cut = Date.parse("2027-03-01T00:00:00+09:00");
  const final = await runSnapshot(db,{now:new Date(cut-1)});
  for (let n=0; n<28; n++) await runSnapshot(db,{now:new Date(cut+n*60000)});
  db.rows.set("__snapmeta__"+final.snapId,{value:"[]"});
  const old = structuredClone(db.rows);
  await assert.rejects(runSnapshot(db,{now:new Date(cut+29*60000)}), /목록/);
  assert.deepEqual(db.rows,old);
});

test("학년도 누적으로 자료가 늘면 빈 속성만 생략하고 목록과 모든 사본을 보관한다", async () => {
  const db = memoryDb();
  for (let i=0; i<8000; i++) {
    const key = "kd_y2027__kd_grade_sim_presets_v1:"+String(i).padStart(5,"0");
    db.rows.set(key,{value:"{}",updatedAt:"2027-03-01T03:00:00.000Z"});
  }
  const { snapId } = await runSnapshot(db);
  const value = db.rows.get("__snapmeta__"+snapId).value;
  assert.ok(Buffer.byteLength(value) <= 960*1024);
  const rows = JSON.parse(value);
  assert.equal(rows.length,8001);
  for (const row of rows) {
    assert.equal(row.chunks,0);
    assert.equal(db.rows.get(snapDocId(snapId,row.key)).value,db.rows.get(row.key).value);
  }
});

test("분할 자료 조회 사이에 같은 길이의 다른 정상 JSON으로 바뀌면 혼합 사본을 등록하지 않는다", async () => {
  const db = memoryDb();
  const key = "kd_y2027__kd_tt", part = key+"__chunk__m__0000";
  db.rows.set(key, {chunked:true, chunks:1, batchId:"m", byteLength:2});
  const change = raw => db.rows.set(part, {
    data:Buffer.from(raw).toString("base64"), stamp:{raw, isEqual:other => raw===other.raw},
  });
  change("{}");
  await assert.rejects(runSnapshot(db, { onProgress(stage){ if (stage==="copying") change("[]"); } }), /조각이 변경/);
  assert.equal(db.rows.has("__snapindex__v2"),false);
  assert.equal(db.rows.get(part).data,Buffer.from("[]").toString("base64"));
});

test("색인 시각이 회차와 다른 경우와 연도를 붙인 금지 자료가 섞인 경우", async () => {
  const db = memoryDb();
  const omit = ["kd_y2027__kd_accounts", "kd_y2027__kd_volunteer_pdf_data", "kd_y2027__kd_volunteer_img_v1:2027"];
  for (const key of omit) db.rows.set(key,{value:"{}"});
  const {snapId} = await runSnapshot(db, { now:new Date("2027-02-28T14:59:00Z") });
  for (const key of omit) assert.equal(db.rows.has(snapDocId(snapId,key)),false);
  const row = { id:snapId, count:1, at:"2027-02-28T15:01:00Z" };
  db.rows.set("__snapindex__v2",{value:JSON.stringify([row])});
  await assert.rejects(runSnapshot(db), /목록/);
});

test("최종본이 최근 28회 안에 있어도 목록이 누락됐다면 더 이른 회차를 먼저 삭제하지 않는다", async () => {
  const db = memoryDb();
  const cut = Date.parse("2027-03-01T00:00:00+09:00");
  let final;
  for (let n=28; n>0; n--) final = await runSnapshot(db,{now:new Date(cut-n*60000)});
  db.rows.delete("__snapmeta__"+final.snapId);
  const previous = structuredClone(db.rows);
  await assert.rejects(runSnapshot(db,{now:new Date(cut)}), /목록/);
  assert.deepEqual(db.rows,previous);
});

test("같은 길이의 다른 JSON은 분할·일반 모두 거부하고, 이전 형식의 사본에는 검증값을 만든다",async()=>{
  const {createHash}=await import("node:crypto");
  const sha256=createHash("sha256").update("[1]").digest("hex");
  for(const chunked of [true,false]){
    const db=memoryDb(), k="kd_tt";
    const meta=chunked?{chunked,chunks:1,batchId:"test"}:{value:"[2]"};
    db.rows.set(k,{...meta,sha256});
    if(chunked)db.rows.set(k+"__chunk__test__0000",{data:Buffer.from("[2]").toString("base64")});
    await assert.rejects(runSnapshot(db),/검증값/);
    assert.ok(!db.rows.has("__snapindex__v2"));
    db.rows.set(k,meta);
    const snap=await runSnapshot(db);
    const expected = createHash("sha256").update("[2]").digest("hex");
    assert.equal(db.rows.get(snapDocId(snap.snapId,k)).sha256,expected);
    const [record] = snapshotIndex(await db.collection().doc("__snapindex__v2").get());
    const manifest = parseManifest(await db.collection().doc("__snapmeta__"+snap.snapId).get(),record);
    assert.equal(manifest.find(row => row.key===k).sha256,expected);
  }
});

test("자정 직전에 시작해 자정 이후 원본을 읽으면 같은 시점의 자료만 새 학년도 회차에 등록한다", async () => {
  const db = memoryDb(), normal = db.runTransaction;
  const cut = Date.parse("2027-03-01T00:00:00+09:00");
  const keys = ["kd_abbrev_1","kd_roster"];
  for (const key of keys) db.rows.set(key,{value:"[1]"});
  let reads = 0;
  db.runTransaction = (fn,opts) => {
    if (!opts?.readOnly) return normal(fn);
    const view = new Map(db.rows);
    return fn({async get(query) {
      if (++reads === 3) for (const key of keys) db.rows.set(key,{value:"[2]"});
      return {...await query.get(view),readTime:Timestamp.fromMillis(cut)};
    }});
  };
  const {snapId} = await runSnapshot(db,{now:new Date(cut-1)});
  assert.match(snapId,/^20270301-0000-/);
  assert.equal(reads,6);
  for (const key of keys) {
    assert.equal(db.rows.get(snapDocId(snapId,key)).value,"[1]");
    assert.equal(db.rows.get(key).value,"[2]");
  }
});

test("회차 수나 자료 수가 같아도 색인과 직전 학년도 목록의 내용이 바뀌면 만료 처리를 중단한다", async () => {
  const db = memoryDb(), index = "__snapindex__v2";
  const cut = Date.parse("2027-03-01T00:00:00+09:00");
  for (let n=28; n>0; n--) await runSnapshot(db,{now:new Date(cut-n*60000)});
  const list = db.rows.get(index);
  const [last] = JSON.parse(list.value);
  const manifest = "__snapmeta__"+last.id;
  for (const key of [index,manifest]) {
    const original = db.rows.get(key);
    const value = key === index ? original.value.replace('"count":1','"count":2') : original.value.replace("kd_demo","kd_fake");
    assert.notEqual(value,original.value);
    db.rows.set(key,{...original,value});
    const previous = structuredClone(db.rows);
    await assert.rejects(runSnapshot(db,{now:new Date(cut)}),/목록 검증값/);
    assert.deepEqual(db.rows,previous);
    db.rows.set(key,original);
  }
});

test("복사 중 색인이 사라지거나 과거 목록으로 되돌아가면 새 사본만 회수한다", async () => {
  for (const rollback of [true,false]) {
    const db = memoryDb(), index = "__snapindex__v2";
    const start = Date.parse("2027-03-01T00:00:00+09:00");
    await runSnapshot(db,{now:new Date(start-1)});
    const old = db.rows.get(index);
    await runSnapshot(db,{now:new Date(start)});
    const expected = structuredClone(db.rows);
    if (rollback) expected.set(index,old); else expected.delete(index);
    await assert.rejects(runSnapshot(db,{now:new Date(start+1),onProgress(stage) {
      if (stage !== "indexing") return;
      if (rollback) db.rows.set(index,old); else db.rows.delete(index);
    }}), /목록이 유실/);
    assert.deepEqual(db.rows,expected);
  }
});

test("복사 중 다른 회차가 먼저 등록되어 만료된 경우와 커밋 응답만 유실된 경우 모두 정상 사본을 보존한다", async () => {
  const db = memoryDb(), index = "__snapindex__v2";
  const cut = Date.parse("2027-03-01T00:00:00+09:00");
  const final = await runSnapshot(db,{now:new Date(cut-1)});
  for (let i=0;i<28;i++) await runSnapshot(db,{now:new Date(cut+i)});
  let first;
  const later = await runSnapshot(db,{now:new Date(cut+30),async onProgress(stage) {
    if (stage === "indexing") first = await runSnapshot(db,{now:new Date(cut+31)});
  }});
  const normal = db.runTransaction;
  db.runTransaction = async (fn,opts) => {
    const result = await normal(fn,opts);
    if (!opts?.readOnly) throw new Error("응답 유실");
    return result;
  };
  await assert.rejects(runSnapshot(db,{now:new Date(cut+32)}),/응답 유실/);
  const list = snapshotIndex(await db.collection().doc(index).get());
  assert.equal(list.length,29);
  assert.equal(list[0].at,new Date(cut+32).toISOString());
  assert.equal(list[1].id,first.snapId);
  assert.equal(list[2].id,later.snapId);
  assert.equal(list.at(-1).id,final.snapId);
  for (const {id} of list) assert.ok(db.rows.has(snapDocId(id,"kd_demo")));
});

test("복원할 수 없는 조각 이름과 조각 수는 사본을 쓰기 전에 거부한다", async () => {
  const db = memoryDb();
  db.rows.set("kd_demo",{chunked:true,chunks:1,batchId:"bad.part"});
  db.rows.set("kd_demo__chunk__bad.part__0000",{data:"e30="});
  await assert.rejects(runSnapshot(db), /조각/);
  db.rows.set("kd_demo",{chunked:true,chunks:4097,batchId:"many"});
  for (let n=0; n<4097; n++) db.rows.set("kd_demo__chunk__many__"+String(n).padStart(4,"0"),{data:"IA=="});
  await assert.rejects(runSnapshot(db), /조각/);
  assert.equal(db.writes,0);
  assert.equal(db.fetches.length,0);
});

test("한국 시각 2월 마지막 1마이크로초의 조회는 3월 1일로 반올림하지 않는다", async () => {
  const db = memoryDb(), normal = db.runTransaction;
  const cut = Date.parse("2028-03-01T00:00:00+09:00");
  const readTime = new Timestamp(cut/1000-1,999999000);
  db.runTransaction = (fn,opts) => opts?.readOnly
    ? fn({get:async query => ({...await query.get(),readTime})})
    : normal(fn);
  const result = await runSnapshot(db,{now:new Date(cut-5)});
  assert.match(result.snapId,/^20280229-2359-59999-/);
});

test("첨부 조각이 역순으로 도착해도 원래 순서로 검증하고 같은 길이의 훼손을 거부한다", async () => {
  const db = memoryDb(), getAll = db.getAll;
  const key="kd_attachment", chunks=49;
  const raw=Buffer.from(Array.from({length:chunks},(_,i)=>i));
  const sha256=createHash("sha256").update(raw).digest("hex");
  const id = i => key+"__chunk__file__"+String(i).padStart(4,"0");
  db.rows.set(key,{chunked:true,binary:true,chunks,batchId:"file",byteLength:chunks,sha256});
  for (let i=0;i<chunks;i++) db.rows.set(id(i),{data:raw.subarray(i,i+1).toString("base64"),binary:true});
  let release;
  const wait = new Promise(resolve=>{release=resolve;});
  db.getAll=async (...refs)=>{
    const docs = await getAll(...refs);
    if (refs[0].id===id(0)) await wait;
    if (refs[0].id===id(16)) release();
    return docs;
  };
  const {snapId}=await runSnapshot(db);
  assert.equal(db.peak,3);
  assert.equal(db.rows.get(snapDocId(snapId,key)).sha256,sha256);
  db.rows.set(id(32),{data:"AA==",binary:true});
  const prior=structuredClone(db.rows);
  await assert.rejects(runSnapshot(db), /첨부파일 검증값/);
  assert.deepEqual(db.rows,prior);
});
