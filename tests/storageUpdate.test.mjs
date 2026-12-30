// 실제 storage.js를 메모리 저장소(가짜 Firestore)에 붙여 650KB가 넘는 공용 자료 저장을 확인합니다.
import test from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";

const FAKE = {
  "firebase/app": "export const initializeApp = () => ({});",
  "firebase/auth": "export const getAuth = () => ({ currentUser: { uid: 't' } }); export const signInAnonymously = async () => ({ user: {} });",
  "firebase/storage": "const no = () => ({}); export { no as getStorage, no as ref, no as uploadBytes, no as uploadBytesResumable, no as getDownloadURL, no as deleteObject };",
  // 트랜잭션은 Firestore 웹 SDK처럼: 읽은 문서가 그사이 바뀌었으면 처음부터 다시
  "firebase/firestore": `
    const store = globalThis.__fakeDocs; const hooks = globalThis.__fakeHooks;
    const snapOf = id => { const hit = store.get(id); return { exists: () => !!hit, data: () => structuredClone(hit?.data) }; };
    const put = (id, data) => store.set(id, { data: structuredClone(data), v: (store.get(id)?.v || 0) + 1 });
    export const initializeFirestore = () => ({});
    export const doc = (db, col, id) => { if (/^__.*__$/.test(id)) throw new Error("예약된 문서 이름"); return id; };
    export const getDoc = async id => { await hooks.onRead?.(id); return snapOf(id); };
    export const setDoc = async (id, data) => { if (hooks.failSet?.(id)) throw new Error("끊김"); put(id, data); await hooks.afterSet?.(id, data); };
    export const deleteDoc = async id => { if (hooks.failDelete?.(id)) throw new Error('파일 삭제 중단'); store.delete(id); };
    export const runTransaction = async (db, fn) => {
      for (let i = 0; i < 5; i += 1) {
        const reads = new Map(); const writes = [];
        const result = await fn({
          get: async id => {
            if (writes.length) throw new Error("트랜잭션 첫 쓰기 후 읽기");
            reads.set(id, store.get(id)?.v || 0);
            return snapOf(id);
          },
          delete: id => writes.push([id,undefined]),
          set: (id, data) => {
            if (writes.some(([key]) => key === id)) throw new Error("한 트랜잭션 안에서 같은 문서 중복 저장");
            writes.push([id, data]);
          }
        });
        await hooks.beforeCommit?.(writes);
        if ([...reads].some(([id, v]) => (store.get(id)?.v || 0) !== v)) continue;
        if (writes.some(([id,data])=>data === undefined && hooks.failDelete?.(id))) throw new Error("파일 삭제 중단");
        writes.forEach(([id, data]) => data === undefined ? store.delete(id) : put(id, data));
        if (await hooks.afterCommit?.(writes) === "retry") continue;
        return result;
      }
      throw new Error("충돌");
    };`,
};
globalThis.__fakeDocs = new Map(); globalThis.__fakeHooks = {};
const docs = globalThis.__fakeDocs, hooks = globalThis.__fakeHooks;
const out = await build({ entryPoints: ["src/storage.js"], bundle: true, write: false, format: "esm", platform: "node", logLevel: "silent", define: { "import.meta.env": "{}" }, plugins: [{ name: "fake", setup(b) {
  b.onResolve({ filter: /^firebase\// }, a => ({ path: a.path, namespace: "fake" }));
  b.onLoad({ filter: /.*/, namespace: "fake" }, a => ({ contents: FAKE[a.path] }));
} }] });
const storageBundle = `data:text/javascript;base64,${Buffer.from(out.outputFiles[0].text).toString("base64")}`;
const { readStorage, updateStorage, updateStorageGroup, writeStorage, listBackups, listBackupKeys, listSnapshots, readBackup, restoreBackup, restoreSnapshotKey, saveVolunteerPdf, readVolunteerPdf, verifyVolunteerPdfCopy } = await import(storageBundle);

const big = (tag, kb) => tag + "가".repeat(Math.round(kb * 1024 / 3));
const chunksOf = key => [...docs.keys()].filter(id => id.startsWith(`${key}__chunk__`));
const settle = () => new Promise(resolve => setTimeout(resolve, 30));

test("650KB를 넘겨도 저장되고 다시 읽힘, 다시 줄면 한 문서로", async () => {
  await writeStorage("big", { a: big("a", 500) });
  const saved = await updateStorage("big", {}, cur => ({ ...cur, b: big("b", 900) }));
  assert.equal(saved.ok, true);
  assert.equal(docs.get("big").data.chunked, true);
  assert.deepEqual(Object.keys(await readStorage("big", {})), ["a", "b"]);
  await updateStorage("big", {}, cur => ({ ...cur, c: 1 }));
  const now = await readStorage("big", {});
  assert.deepEqual([now.a.length, now.b.length, now.c], [big("a", 500).length, big("b", 900).length, 1]);
  await updateStorage("big", {}, () => ({ small: 1 }));
  assert.equal(docs.get("big").data.chunked, false);
  assert.deepEqual(await readStorage("big", {}), { small: 1 });
});

test("큰 자료를 두 사람이 함께 저장해도 둘 다 남고 안 쓰는 조각은 지움", async () => {
  await writeStorage("both", { base: big("x", 800) });
  await Promise.all(["kim", "lee", "park"].map(who => updateStorage("both", {}, cur => ({ ...cur, [who]: 1 }))));
  const value = await readStorage("both", {});
  assert.deepEqual([value.kim, value.lee, value.park], [1, 1, 1]);
  await settle();
  const used = docs.get("both").data.batchId;
  const kept = new Set([...docs.values()].map(d => d.data.batchId && d.data.backupOf === "both" ? d.data.batchId : "").filter(Boolean));
  assert.ok(chunksOf("both").every(id => id.includes(used) || [...kept].some(b => id.includes(b))));
});

test("조각을 올리다 끊기면 실패로 알리고 기존 자료는 그대로", async () => {
  await writeStorage("cut", { keep: 1 });
  hooks.failSet = id => id.startsWith("cut__chunk__") && id.endsWith("0001");
  const result = await updateStorage("cut", {}, cur => ({ ...cur, more: big("m", 900) }));
  hooks.failSet = null;
  assert.equal(result.ok, false);
  assert.deepEqual(await readStorage("cut", {}), { keep: 1 });
  await settle();
  assert.deepEqual(chunksOf("cut"), []);
});

test("못 읽은 자료는 requireLoaded면 저장하지 않음", async () => {
  docs.set("broken", { v: 1, data: { chunked: true, chunks: 1, batchId: "none" } });
  const log = console.error; console.error = () => {};
  assert.deepEqual(await readStorage("broken", {}), {});
  console.error = log;
  const result = await updateStorage("broken", {}, () => ({ empty: 1 }), { requireLoaded: true });
  assert.equal(result.ok, false);
  assert.match(result.error, /불러오지 못한/);
});

test("일반 백업의 30분 제한 안에서도 복원 직전본을 따로 보존한다", async () => {
  const key = "restore-fast";
  for (const v of [1, 2, 3]) await writeStorage(key, { v });
  const entries = await listBackups(key);
  assert.equal(entries.length, 1);
  assert.equal((await restoreBackup(key, entries[0])).ok, true);
  assert.deepEqual(await readStorage(key), { v: 1 });
  const current = await listBackups(key);
  assert.equal(current.length, 2);
  assert.deepEqual(await readBackup(key, current[0]), { v: 3 });
});

test("스냅샷 복원 전 큰 자료와 조각을 보존하고 백업 목록에 등록한다", async () => {
  const key = "restore-large", id = "20260101-1200";
  const original = { v: big("a", 970) };
  await writeStorage(key, original);
  docs.set(`__snap__${id}__${key}`, { v: 1, data: { value: '{"v":"snapshot"}', snapOf: key } });
  const result = await restoreSnapshotKey(id, { key });
  assert.equal(result.ok, true);
  assert.deepEqual(await readStorage(key), { v: "snapshot" });
  const [entry] = await listBackups(key);
  assert.ok((await listBackupKeys()).includes(key));
  assert.deepEqual(await readBackup(key, entry), original);
});

test("복원 직전 백업의 트랜잭션이 실패하면 원본을 그대로 둔다", async () => {
  const key = "restore-interrupted";
  await writeStorage(key, { v: 1 });
  await writeStorage(key, { v: 2 });
  const [entry] = await listBackups(key);
  hooks.beforeCommit = writes => { if (writes.some(([id]) => id === "__bkindex__" + key)) throw new Error("목록 저장 실패"); };
  try {
    await assert.rejects(async () => {
      const result = await restoreBackup(key, entry);
      if (!result.ok) throw new Error(result.error);
    }, /목록 저장 실패/);
    assert.deepEqual(await readStorage(key), { v: 2 });
    assert.deepEqual(await listBackups(key), [entry]);
  } finally { hooks.beforeCommit = null; }
});

test("선택 키와 백업의 소속이 다르면 복원하지 않는다", async () => {
  await writeStorage("keyA", { v: "A" });
  await writeStorage("keyA", { v: "A2" });
  await writeStorage("keyB", { v: "B" });
  const [entry] = await listBackups("keyA");
  await assert.rejects(() => restoreBackup("keyB", entry), /선택한 자료/);
  assert.deepEqual(await readStorage("keyB"), { v: "B" });
});

test("손상된 백업 색인을 빈 목록으로 바꿔 덮지 않는다", async () => {
  const key = "corrupt-index";
  await writeStorage(key, { v: "keep" });
  docs.set("__bkindex__" + key, { v: 1, data: { value: "[{" } });
  await assert.rejects(() => listBackups(key), /목록/);
});

test("복원과 수정이 겹치면 재시도 시점의 최신 자료를 보존한다", async () => {
  const key = "restore-conflict";
  await writeStorage(key, { v: 1 });
  await writeStorage(key, { v: 2 });
  const [entry] = await listBackups(key);
  hooks.beforeCommit = writes => {
    if (!writes.some(([id]) => id === key)) return;
    hooks.beforeCommit = null;
    docs.set(key, { v: docs.get(key).v + 1, data: { value: '{"v":3}', chunked: false } });
  };
  try {
    assert.equal((await restoreBackup(key, entry)).ok, true);
    assert.deepEqual(await readStorage(key), { v: 1 });
    const [checkpoint] = await listBackups(key);
    assert.deepEqual(await readBackup(key, checkpoint), { v: 3 });
  } finally { hooks.beforeCommit = null; }
});

test("같은 원본을 동시에 교체해도 백업된 조각을 지우지 않는다", async () => {
  const key = "backup-race", source = { v: big("a", 750) };
  await writeStorage(key, source);
  await Promise.all([writeStorage(key, { v: 1 }), writeStorage(key, { v: 2 })]);
  const [entry] = await listBackups(key);
  assert.deepEqual(await readBackup(key, entry), source);
});

test("서버에서 만든 분할 스냅샷을 화면에서 열고 이전 값도 보관한다", async () => {
  const {runSnapshot} = await import("../netlify/lib/snapshot.mjs");
  const key = "kd_example_sync";
  const before = {body:big("backup", 710)};
  await writeStorage(key,before);
  const ref = id => ({id, exists:docs.has(id), data:()=>docs.get(id)?.data, get:async()=>ref(id)});
  const put = async (doc, data) => docs.set(doc.id,{v:1,data});
  const query = (ids, fields) => ({
    where(_, op, bound) {
      const test = { "<": id => id < bound, ">": id => id > bound, ">=": id => id >= bound }[op];
      return query(ids.filter(test), fields);
    },
    select: (...mask) => query(ids, mask),
    get: async () => ({docs: ids.map(id => ({ id, data: () => Object.fromEntries(
      Object.entries(ref(id).data()).filter(([field]) => fields.includes(field))
    ) }))}),
  });
  const col = {
    ...query([...docs.keys()].filter(k => k.startsWith(key))),
    doc: id => { assert.doesNotMatch(id,/^__.*__$/); return ref(id); },
  };
  const db = {
    collection:()=>col,
    getAll:async (...refs)=>refs.map(doc=>ref(doc.id)),
    bulkWriter:()=>({set:put,close:async()=>{}}),
    runTransaction:fn=>fn({get:doc=>doc.get(),set:put}),
  };
  const {snapId} = await runSnapshot(db,{scheduled:true});
  const [item] = await listSnapshots();
  assert.equal(item.id,snapId);
  assert.equal(item.scheduled,true);
  assert.equal(item.keys[0].key,key);
  await writeStorage(key,{body:"new"});
  assert.ok((await listBackupKeys()).includes(key));
  assert.equal((await restoreSnapshotKey(snapId,item.keys[0])).ok,true);
  assert.ok((await readStorage(key,{})).body===before.body);
  assert.equal((await readBackup(key,(await listBackups(key))[0])).body,"new");
  const index = docs.get("__snapindex__v2").data;
  const manifest = docs.get("__snapmeta__"+snapId).data;
  const previous = structuredClone(docs.get(key));
  for (const record of [index,manifest]) {
    const valid = record.value;
    record.value = valid+" ";
    await assert.rejects(listSnapshots,/검증값/);
    await assert.rejects(()=>restoreSnapshotKey(snapId,item.keys[0]),/검증값/);
    assert.deepEqual(docs.get(key),previous);
    record.value = valid;
  }
  const header = docs.get(`__snap__${snapId}__${key}`).data;
  const sha256 = header.sha256;
  delete header.sha256;
  await assert.rejects(()=>restoreSnapshotKey(snapId,item.keys[0]),/검증값/);
  assert.deepEqual(docs.get(key),previous);
  header.sha256 = sha256;
  docs.delete("__snapmeta__"+snapId);
  await assert.rejects(listSnapshots(),/개수/);
});

// URL 조각으로 모듈을 별도로 초기화한다. 같은 Firestore를 쓰는 두 창에서 작업 학년도는 각각 유지된다.
const openPage = page => import(`${storageBundle}#${page}`);
const switchAt = Date.parse("2027-03-01T00:00:00+09:00");

test("한국 시각 3월 1일 경계에서 이전 창의 저장을 막고 새 창의 명단을 따로 관리한다", async t => {
  t.mock.timers.enable({ apis: ["Date"], now: switchAt - 60000 });
  const previous = await openPage("roster-before");
  const key = "kd_roster", nextKey = "kd_y2027__kd_roster";
  const roster = tag => ({ "2-sem1": { "20101": { tag } } });
  assert.equal((await previous.writeStorage(key, roster("previous"))).ok, true);
  const original = structuredClone(docs.get(key));
  assert.deepEqual(JSON.parse(original.data.value), roster("previous"));
  t.mock.timers.setTime(switchAt);
  const next = await openPage("roster-after");
  for (const result of [
    await previous.writeStorage(key, roster("stale")),
    await previous.updateStorage(key, {}, () => roster("stale")),
  ]) {
    assert.equal(result.ok, false);
    assert.match(result.error, /학년도/);
  }
  assert.equal(docs.has(nextKey), false);
  assert.deepEqual(await next.readStorageInBackground(key, {}), {});
  assert.equal((await next.updateStorage(key, {}, current => {
    assert.deepEqual(current, {});
    return roster("current");
  })).ok, true);
  assert.deepEqual(await next.readStorage(key), roster("current"));
  assert.deepEqual(await next.readStorageInBackground(nextKey, {}), roster("current"));
  assert.deepEqual(JSON.parse(docs.get(nextKey).data.value), roster("current"));
  assert.deepEqual(docs.get(key), original);
  assert.ok(!docs.has("kd_y2027__" + nextKey));
});

test("같은 학번의 성적도 학년도별 조각과 복원 직전본을 따로 보관하고 다른 학년도 복원을 거절한다", async t => {
  t.mock.timers.enable({ apis: ["Date"], now: switchAt - 60000 });
  const previous = await openPage("grades-before");
  const firstKey = "kd_grades_semesters", nextKey = "kd_y2027__kd_grades_semesters";
  const grades = score => ({ "1-1": { students: { "10101": { score } } } });
  const initial = { ...grades(41), data: big("old", 720) };
  await previous.writeStorage(firstKey, initial);
  await previous.writeStorage(firstKey, grades(42));
  const [oldEntry] = await previous.listBackups(firstKey);
  assert.equal(oldEntry.chunked, true);
  const retained = chunksOf(firstKey);
  assert.ok(retained.length > 1);
  const oldSnap = "20270228-1800";
  docs.set(`__snap__${oldSnap}__${firstKey}`, { v: 1, data: { snapOf: firstKey, value: JSON.stringify(grades(40)) } });
  t.mock.timers.setTime(switchAt);
  const current = await openPage("grades-after");
  assert.deepEqual(await current.readStorage(firstKey, {}), {});
  const fresh = { ...grades(91), data: big("new", 720) };
  assert.equal((await current.writeStorage(firstKey, fresh)).ok, true);
  assert.ok(chunksOf(nextKey).length > 1);
  assert.ok(chunksOf(nextKey).every(id => docs.get(id).data.key === nextKey));
  assert.equal((await current.writeStorage(nextKey, grades(92))).ok, true);
  const [entry] = await current.listBackups(nextKey);
  assert.equal(entry.chunked, true);
  assert.deepEqual(await current.readBackup(nextKey, entry), fresh);
  await assert.rejects(() => current.restoreBackup(firstKey, oldEntry), /학년도/);
  await assert.rejects(() => current.restoreSnapshotKey(oldSnap, { key: firstKey }), /학년도/);
  await assert.rejects(() => current.restoreBackup(nextKey, oldEntry), /선택한 자료/);
  assert.deepEqual(await current.readStorage(firstKey), grades(92));
  assert.equal((await current.restoreBackup(nextKey, entry)).ok, true);
  assert.deepEqual(await current.readStorage(firstKey), fresh);
  const activeSnap = "20270301-1200";
  docs.set(`__snap__${activeSnap}__${nextKey}`, { v: 1, data: { snapOf: nextKey, value: JSON.stringify(grades(93)) } });
  assert.equal((await current.restoreSnapshotKey(activeSnap, { key: nextKey })).ok, true);
  assert.deepEqual(await current.readStorage(firstKey), grades(93));
  assert.deepEqual(await current.readBackup(nextKey, (await current.listBackups(nextKey))[0]), fresh);
  assert.deepEqual(JSON.parse(docs.get(firstKey).data.value), grades(42));
  assert.deepEqual(chunksOf(firstKey), retained);
  assert.deepEqual(await previous.readBackup(firstKey, oldEntry), initial);
  assert.ok(![...docs.keys()].some(id => id.includes("kd_y2027__" + nextKey)));
});

test("저장할 차례인 자동 백업에 실패하면 일반 덮어쓰기와 병합 저장 모두 원본을 유지한다", async () => {
  for (const direct of [true, false]) {
    const key = direct ? "checkpoint-write" : "checkpoint-update";
    assert.ok((await writeStorage(key, { score: 0 })).ok);
    hooks.beforeCommit = writes => {
      if (writes.some(([id]) => id === "__bkindex__" + key)) throw new Error("백업 색인 저장 실패");
    };
    try {
      const saved = direct ? await writeStorage(key, { grade: 1 }) : await updateStorage(key, {}, cur => ({ ...cur, grade: 1 }));
      assert.equal(saved.ok, false);
      assert.deepEqual(await readStorage(key), { score: 0 });
      assert.deepEqual(await listBackups(key), []);
    } finally { hooks.beforeCommit = null; }
  }
});

test("대용량 저장 응답 유실 직후 다른 창에서 복원해도 복원 직전본의 조각이 남는다", async () => {
  const key = "lost-reply", id = "20270228-1800";
  docs.set(`__snap__${id}__${key}`, { v: 1, data: { snapOf: key, value: '{"version":"earlier"}' } });
  const large = { text: big("분할🧪", 950), score: 0 };
  hooks.afterCommit = async writes => {
    if (!writes.some(([doc]) => doc === key)) return;
    hooks.afterCommit = null;
    assert.equal((await restoreSnapshotKey(id, {key})).ok, true);
    throw new Error("응답 유실");
  };
  try {
    const saved = await updateStorage(key, {}, () => large);
    assert.equal(saved.ok, false);
    assert.match(saved.error, /응답 유실/);
    await settle();
    assert.deepEqual(await readStorage(key), { version: "earlier" });
    const [entry] = await listBackups(key);
    assert.equal(entry.chunked, true);
    assert.deepEqual(await readBackup(key, entry), large);
  } finally { hooks.afterCommit = null; }
});

test("분할 첨부 파일의 목록 저장 응답이 유실되어도 서버에 확정된 원본을 지우지 않는다", async () => {
  const file = new File([big("가상PDF", 710)], "sample.pdf", {type:"application/pdf"});
  let key;
  function loseReply(id, data) {
    if (!id.startsWith("kd_volunteer_pdf_") || !data?.chunked) return;
    key = id;
    throw new Error("응답 유실");
  }
  hooks.afterSet = loseReply;
  hooks.afterCommit = writes => writes.forEach(([id, data]) => loseReply(id, data));
  try {
    await assert.rejects(() => saveVolunteerPdf(file), /응답 유실/);
    assert.ok(key);
    assert.deepEqual(await (await readVolunteerPdf(key)).arrayBuffer(), await file.arrayBuffer());
  } finally { hooks.afterSet = hooks.afterCommit = null; }
});

test("백업·스냅샷의 크기나 조각 소속이 다르면 JSON 형식이 맞더라도 복원하지 않는다", async () => {
  const key = "restore-guard", id = "20270228-1800", raw = '{"score":9}', live = { score:0 };
  await writeStorage(key, { score:90 });
  await writeStorage(key, live);
  const [entry] = await listBackups(key);
  docs.get(entry.id).data.value = raw;
  await assert.rejects(() => restoreBackup(key, entry), /크기/);
  const snap = `__snap__${id}__${key}`;
  docs.set(snap, {v:1,data:{snapOf:key, chunked:true, batchId:"test", chunks:1, byteLength:raw.length}});
  docs.set(snap+"__chunk__test__0000", {v:1,data:{key:"wrong", data:Buffer.from(raw).toString("base64")}});
  await assert.rejects(() => restoreSnapshotKey(id, {key}), /조각/);
  assert.deepEqual(await readStorage(key), live);
});

test("분할 저장 중 자정이 되면 진행 중이던 시도를 취소하고 두 학년도 원본을 보존한다", async t => {
  t.mock.timers.enable({ apis:["Date"], now:switchAt-1 });
  const old = await openPage("cutover-writing");
  for (const direct of [true, false]) {
    const key = direct ? "kd_enroll" : "kd_tt";
    t.mock.timers.setTime(switchAt-1);
    const previous = { day:"기존" };
    await old.writeStorage(key, previous);
    hooks.afterSet = id => { if (id.startsWith(key+"__chunk__")) t.mock.timers.setTime(switchAt); };
    try {
      const next = { day:big("변경",810) };
      const result = direct ? await old.writeStorage(key,next) : await old.updateStorage(key,{},()=>next);
      assert.equal(result.ok,false);
      assert.match(result.error,/학년도/);
      await settle();
      assert.deepEqual(await old.readStorage(key),previous);
      assert.equal(docs.has("kd_y2027__"+key),false);
      assert.deepEqual(chunksOf(key),[]);
    } finally { hooks.afterSet=null; }
  }
});

const changesFor = (keys, values) => keys.map((key, i) => ({key, fallback:{}, updater:() => values[i]}));

test("공용 문서 묶음은 같은 트랜잭션으로 저장·복원되며 직전본과 공통 색인을 모두 남긴다", async () => {
  const keys = ["group-roster","group-enroll","group-tt","group-grades"];
  const original = [{ year:1 },{ id:0 },{ text:big("대형", 790) },{ score:0 }];
  const next = [{ year:2 },{ id:1 },{ day:"목" },{ text:big("성적", 730) }];
  assert.deepEqual(await updateStorageGroup(changesFor(keys, original)), {ok:true, values:original});
  const commits = [];
  hooks.beforeCommit = writes => { commits.push(writes.map(([id]) => id)); };
  try {
    assert.deepEqual(await updateStorageGroup(changesFor(keys, next)), {ok:true, values:next});
    assert.equal(commits.length,1);
    assert.ok(keys.every(k => commits[0].includes(k) && commits[0].includes("__bkindex__"+k)));
    assert.equal(commits[0].filter(k => k === "__bkkeys__v2").length,1);
    const indexed = await listBackupKeys();
    assert.ok(keys.every(k => indexed.includes(k)));
    assert.equal((await updateStorageGroup(changesFor(keys, original), {backupBeforeRestore:true})).ok,true);
    assert.equal(commits.length,2);
    for (const [i,key] of keys.entries()) {
      assert.deepEqual(await readStorage(key),original[i]);
      const history = await listBackups(key);
      assert.equal(history.length,2);
      assert.deepEqual(await readBackup(key,history[0]),next[i]);
      assert.deepEqual(await readBackup(key,history[1]),original[i]);
    }
  } finally { hooks.beforeCommit=null; }
});

test("여러 문서 중 한 곳에서라도 오류가 나면 원본과 자동 백업 색인 모두 그대로 유지한다", async () => {
  const keys = ["atomic-a","atomic-b","atomic-c"];
  const before = [{a:1},{b:1},{c:1}];
  const after = [{a:2},{b:big("data",730)},{c:2}];
  await updateStorageGroup(changesFor(keys,before));
  const index = structuredClone(docs.get("__bkkeys__v2"));
  for (const mode of ["updater","chunk","backup","commit"]) {
    const changes = changesFor(keys,after);
    if (mode === "updater") changes[2].updater = () => { throw new Error("충돌"); };
    hooks.failSet = id => mode === "chunk" && id.startsWith(keys[1]+"__chunk__");
    hooks.beforeCommit = writes => {
      if (mode === "backup" && writes.some(([id])=>id === "__bkindex__"+keys[2])) throw new Error("색인 오류");
      if (mode === "commit") throw new Error("확정 직전 연결 종료");
    };
    try { assert.equal((await updateStorageGroup(changes)).ok,false,mode); }
    finally { hooks.failSet=hooks.beforeCommit=null; }
    assert.deepEqual(docs.get("__bkkeys__v2"),index);
    for (const [i,key] of keys.entries()) {
      assert.deepEqual(await readStorage(key),before[i]);
      assert.deepEqual(await listBackups(key),[]);
    }
  }
});

test("다른 교사가 중간에 수정하면 모든 관련 문서를 재검사하고 수정분을 보존한다", async () => {
  const keys = ["concurrent-a","concurrent-b"];
  await updateStorageGroup(changesFor(keys,[{score:0},{credit:2}]));
  let tries = 0;
  hooks.beforeCommit = () => {
    if (++tries > 1) return;
    docs.set(keys[1],{v:docs.get(keys[1]).v+1,data:{value:'{"credit":3}',chunked:false}});
  };
  try {
    const result = await updateStorageGroup(keys.map(key => ({key,updater: cur=>({...cur,mark:true})})));
    assert.deepEqual(result,{ok:true,values:[{score:0,mark:true},{credit:3,mark:true}]});
    assert.equal(tries,2);
    assert.deepEqual(await readBackup(keys[1],(await listBackups(keys[1]))[0]),{credit:3});
  } finally { hooks.beforeCommit=null; }
});

test("묶음 저장이 확정된 후 응답만 끊겨 SDK가 재시도하면 누적 연산은 한 번만 일어난다", async () => {
  const keys = ["replay-small","replay-big"];
  await updateStorageGroup(changesFor(keys,[{n:0},{n:0,text:big("memo",760)}]));
  let calls = 0;
  hooks.afterCommit = writes => {
    if (++calls === 1) return "retry";
    assert.equal(writes.length,0);
  };
  try {
    const result = await updateStorageGroup(keys.map(key => ({key,updater:cur=>({...cur,n:cur.n+1})})));
    assert.equal(result.ok,true);
    assert.equal(calls,2);
    await settle();
    for (const key of keys) {
      assert.equal((await readStorage(key)).n,1);
      const history = await listBackups(key);
      assert.equal(history.length,1);
      assert.equal((await readBackup(key,history[0])).n,0);
    }
  } finally { hooks.afterCommit=null; }
});

test("묶음으로 저장 중 자정이 되면 새 학년도와 이전 학년도 모두 건드리지 않는다", async t => {
  t.mock.timers.enable({apis:["Date"], now:switchAt-1});
  const old = await openPage("batch-before");
  const keys = ["kd_rooms","kd_grades_mocks"], initial = [{r:1},{score:0}];
  await old.updateStorageGroup(changesFor(keys,initial));
  hooks.afterSet = id => { if (id.startsWith("kd_grades_mocks__chunk__")) t.mock.timers.setTime(switchAt); };
  try {
    const interrupted = await old.updateStorageGroup(changesFor(keys,[{r:2},{blob:big("g",730)}]));
    assert.equal(interrupted.ok,false);
    assert.match(interrupted.error,/학년도/);
    for (const [i,key] of keys.entries()) {
      assert.deepEqual(await old.readStorage(key),initial[i]);
      assert.equal(docs.has("kd_y2027__"+key),false);
    }
  } finally { hooks.afterSet=null; }
  const page = await openPage("batch-after");
  assert.equal((await page.updateStorageGroup(changesFor(keys,initial),{backupBeforeRestore:true})).ok,false);
  assert.equal((await page.updateStorageGroup(changesFor([keys[0],"kd_y2027__"+keys[0]],initial))).ok,false);
  assert.equal(docs.has("kd_y2027__"+keys[0]),false);
  const scoped = keys.map(key => "kd_y2027__"+key);
  assert.equal((await page.updateStorageGroup(changesFor(scoped,initial),{backupBeforeRestore:true})).ok,true);
  for (const [i,key] of scoped.entries()) assert.deepEqual(await page.readStorage(key),initial[i]);
});

test("중복된 회차나 중복된 문서로 개수만 맞춘 스냅샷을 복원 목록에서 거절한다", async () => {
  const info = {id:"20270228-1800-00000-0123456789ab",at:"2027-02-28T09:00:00Z",count:2};
  const key = "__snapindex__v2", prior = docs.get(key);
  try {
    docs.set(key,{data:{value:JSON.stringify([info,info])}});
    await assert.rejects(listSnapshots(),/중복/);
    docs.set(key,{data:{value:JSON.stringify([info])}});
    docs.set("__snapmeta__"+info.id,{data:{value:JSON.stringify([{key:"kd_tt"},{key:"kd_tt"}])}});
    await assert.rejects(listSnapshots(),/중복/);
  } finally { docs.set(key,prior); }
});

test("이전 학사일정은 직전 연도 공용 달력만 읽고 자료 없음과 손상을 구분한다", async t => {
  t.mock.timers.enable({apis:["Date"],now:switchAt-1});
  const prev = await openPage("calendar-first"), key = "kd_academic_calendar";
  const source = {events:[{date:"2027-03-02",label:"개학일"}]};
  assert.equal(await prev.readPriorCalendar(),null);
  t.mock.timers.setTime(switchAt);
  const page = await openPage("calendar-next");
  assert.equal(await page.readPriorCalendar(),null);
  docs.set(key,{data:{value:JSON.stringify(source)}});
  const reads = [];
  hooks.onRead = id => reads.push(id);
  try {
    assert.deepEqual(await page.readPriorCalendar("kd_roster"),source);
    assert.deepEqual(reads,[key]);
    for (const value of ["{","[]",'{"events":[{"date":"2027-02-29","label":"행사"}]}']) {
      docs.set(key,{data:{value}});
      await assert.rejects(page.readPriorCalendar());
    }
  } finally { hooks.onRead=null; }
  const current = {events:[{date:"2028-02-29",label:"학년말"}]};
  await page.writeStorage(key,current);
  t.mock.timers.setTime(Date.parse("2028-03-01T00:00:00+09:00"));
  const last = await openPage("calendar-leap");
  assert.deepEqual(await last.readPriorCalendar(),current);
  await assert.rejects(page.readPriorCalendar(),/학년도/);
});

test("2027년 실제 공동 저장과 선택 복원 경로를 30회 반복해 중간 변경·손상·복원 직전본 보존을 확인한다", async t => {
  const { restoreSelection } = await import("../src/rolloverSafety.js");
  const { saveShared } = await import("../src/sharedSave.js");
  t.mock.timers.enable({ apis:["Date"], now:switchAt+1000 });
  const page = await openPage("repeat-real-flow");
  const keys = ["kd_meta","kd_notices","kd_materials"];
  const scoped = keys.map(k => "kd_y2027__" + k);
  const chosen = scoped.map(key => ({key}));
  const specs = Object.fromEntries(keys.map(key => [key,{key, empty:{}}]));
  let base = Object.fromEntries(keys.map(key => [key,{}]));
  for (let i=0; i<30; i++) {
    t.mock.timers.setTime(switchAt+(i+1)*60000);
    const patch = Object.fromEntries(keys.map((key, n) => [key, {i,n,source:"공동"}]));
    const result = await saveShared({specs, patch, base, update:page.updateStorage, updateGroup:page.updateStorageGroup});
    assert.equal(result.failed,null);
    assert.deepEqual(result.saved,patch);
    const before = Object.fromEntries(scoped.map((key,n) => [key,patch[keys[n]]]));
    const id = "20270301-" + i, values = keys.map((_,n)=>({i,n,source:"스냅샷"}));
    const snapIds = scoped.map(key => `__snap__${id}__${key}`);
    snapIds.forEach((name,n) => docs.set(name,{v:1,data:{snapOf:scoped[n],value:JSON.stringify(values[n])}}));
    const restore = () => restoreSelection({ id,chosen,before,year:2027,read:page.readSnapshotValue,updateGroup:page.updateStorageGroup });
    if (i % 2 === 0) {
      docs.get(snapIds[2]).data.value = "{";
      await assert.rejects(restore);
      docs.get(snapIds[2]).data.value = JSON.stringify(values[2]);
    } else {
      hooks.beforeCommit = () => {
        hooks.beforeCommit=null;
        docs.set(scoped[2],{v:docs.get(scoped[2]).v+1,data:{value:'{"edited":true}'}});
      };
      try { await assert.rejects(restore,/변경/); }
      finally { hooks.beforeCommit=null; }
      before[scoped[2]] = {edited:true};
    }
    for (const key of scoped) assert.deepEqual(await page.readStorage(key),before[key]);
    assert.equal(await restore(),3);
    base = Object.fromEntries(keys.map((key,n) => [key,values[n]]));
    for (const [n,key] of scoped.entries()) {
      assert.deepEqual(await page.readStorage(key),values[n]);
      const recent = (await page.listBackups(key))[0];
      assert.deepEqual(await page.readBackup(key,recent),before[key]);
    }
  }
});

test("한 자리만 변조된 원본, 백업과 스냅샷은 크기가 같아도 SHA-256 대조로 저장·복원을 중단한다", async () => {
  const { createHash } = await import("node:crypto");
  const key = "digest-plain", value = '{"score":0}', damaged = '{"score":9}';
  const sum = createHash("sha256").update(value).digest("hex");
  await writeStorage(key, {score:0});
  const current = docs.get(key).data;
  assert.equal(current.sha256,sum);
  current.value = damaged;
  const result = await updateStorage(key,{},()=>({score:3}));
  assert.equal(result.ok,false);
  assert.match(result.error,/검증값/);
  assert.equal(current.value,damaged);
  current.value = value;
  await writeStorage(key, {score:5});
  const [entry] = await listBackups(key);
  assert.equal(entry.sha256,sum);
  const backup=docs.get(entry.id).data;
  assert.equal(backup.sha256,sum);
  backup.value=damaged;
  await assert.rejects(() => restoreBackup(key,entry),/검증값/);
  delete backup.sha256;
  await assert.rejects(() => restoreBackup(key,entry),/검증값/);
  const id="20270228-1800";
  docs.set(`__snap__${id}__${key}`,{v:1,data:{snapOf:key,sha256:sum,value:damaged}});
  await assert.rejects(() => restoreSnapshotKey(id,{key,sha256:sum}),/검증값/);
  assert.deepEqual(await readStorage(key),{score:5});
});

test("큰 자료의 해시는 한글·이모지를 포함한 원문과 일치하며 한 바이트가 바뀐 백업은 복원하지 않는다", async () => {
  const { createHash } = await import("node:crypto");
  const key = "digest-parts", original = {score:0, text:big("🧪",920)};
  const sum = createHash("sha256").update(JSON.stringify(original)).digest("hex");
  assert.equal((await writeStorage(key, original)).ok,true);
  assert.equal(docs.get(key).data.sha256,sum);
  await writeStorage(key,{score:3});
  const [entry] = await listBackups(key);
  assert.equal(entry.sha256,sum);
  const part = docs.get(chunksOf(key).find(id=>id.endsWith("0000"))).data;
  const bytes = Buffer.from(part.data,"base64");
  const at = bytes.indexOf("0");
  assert.ok(at>0);
  bytes[at]=57;
  part.data=bytes.toString("base64");
  await assert.rejects(() => restoreBackup(key,entry),/검증값/);
  assert.deepEqual(await readStorage(key),{score:3});
});

test("해시가 없는 구버전 문서는 원본을 바꾸지 않고 읽고, 첫 자동 백업부터 해시를 남긴다", async () => {
  const { createHash } = await import("node:crypto");
  const key = "legacy-json", value = '{ "text": "이전 자료" }';
  docs.set(key,{v:1,data:{value}});
  assert.deepEqual(await readStorage(key),{text:"이전 자료"});
  assert.deepEqual(docs.get(key).data,{value});
  assert.equal((await writeStorage(key, {text:"새 자료"})).ok,true);
  const [entry] = await listBackups(key);
  assert.equal(entry.sha256,createHash("sha256").update(value).digest("hex"));
  assert.deepEqual(await readBackup(key,entry),{text:"이전 자료"});
});

test("성적·대입 전형표 혼합 업로드는 학년별 문서와 전체 목록까지 한 번에 확정한다", async () => {
  const {saveShared} = await import("../src/sharedSave.js");
  const key = "admissions-mixed", scores = "semester-mixed";
  const split = [1,2,3].map(g => key+"_grade_"+g);
  const original = [{id:"a",targetGrade:1},{id:"b",targetGrade:2}];
  const next = [...original,{id:"c",targetGrade:3}];
  await writeStorage(key,original);
  await writeStorage(scores,{score:0});
  const save = () => saveShared({
    specs:{semesterData:{key:scores,empty:{}}}, byGrade:[["admissionRows",key]],
    base:{admissionRows:original,semesterData:{score:0}},
    patch:{admissionRows:next,semesterData:{score:1}}, update:updateStorage,updateGroup:updateStorageGroup,
  });
  hooks.beforeCommit = writes => {
    if (writes.some(([k])=>k === split[2])) throw new Error("세 번째 학년 저장 중단");
  };
  try {
    const result = await save();
    assert.equal(result.failed?.ok,false);
    assert.deepEqual(result.saved,{});
    assert.deepEqual(await readStorage(scores),{score:0});
    assert.deepEqual(await readStorage(key),original);
    assert.ok(split.every(k=>!docs.has(k)));
  } finally { hooks.beforeCommit = null; }
  assert.deepEqual(await save(),{failed:null,saved:{admissionRows:next,semesterData:{score:1}}});
  const expected = docs.get(key).data.writeId;
  for (const [i,k] of split.entries()) {
    assert.equal(docs.get(k).data.writeId,expected);
    assert.deepEqual(await readStorage(k),[next[i]]);
  }
  assert.equal(docs.get(scores).data.writeId,expected);
  assert.deepEqual(await readStorage(key),next);
});

test("학년별 문서가 드문 대입 자료에서 동시 저장을 다시 읽고 상충한 목록은 덮지 않는다",async()=>{
  const {saveShared} = await import("../src/sharedSave.js");
  const key = "admissions-sparse", split = [1,2,3].map(g => key+"_grade_"+g);
  const row = (id,targetGrade) => ({id,targetGrade});
  const base = [row("a",1),row("b",2)];
  await writeStorage(key,base);
  await writeStorage(split[1],[base[1]]);
  const save = (change,original = base) => saveShared({
    specs:{},byGrade:[["admissionDocs",key]],base:{admissionDocs:original},
    patch:{admissionDocs:change},update:updateStorage,updateGroup:updateStorageGroup,
  });
  const other = row("other",2), mine = row("mine",3);
  hooks.beforeCommit = async () => {
    hooks.beforeCommit = null;
    await updateStorageGroup(changesFor([key,split[1]],[[...base,other],[base[1],other]]));
  };
  const expected = [...base,other,mine];
  try {
    const result = await save(list=>[...list,mine]);
    assert.deepEqual(result,{failed:null,saved:{admissionDocs:expected}});
    assert.deepEqual(await readStorage(key),expected);
    assert.deepEqual(await readStorage(split[0]),[base[0]]);
    assert.deepEqual(await readStorage(split[1]),[base[1],other]);
    assert.deepEqual(await readStorage(split[2]),[mine]);
  } finally {hooks.beforeCommit = null;}
  for (const k of [key,split[0]]) {
    const before = await readStorage(k);
    await writeStorage(k,[row("conflict",1)]);
    const prior = await Promise.all([key,...split].map(name=>readStorage(name)));
    assert.equal((await save([],expected)).failed?.ok,false);
    assert.deepEqual(await Promise.all([key,...split].map(name=>readStorage(name))),prior);
    await writeStorage(k,before);
  }
});

test("새 학년도 단건 부분 복원 시 구학년도 문서를 새 학년도 이름으로 다시 해석하지 않는다",async t=>{
  t.mock.timers.enable({apis:["Date"],now:switchAt});
  const page=await openPage("restore-one-scope");
  const key="kd_grades_cohorts";
  await page.writeStorage(key,{current:true});
  const result=await page.updateStorage(key,{},()=>({current:false}),{backupBeforeRestore:true});
  assert.equal(result.ok,false);
  assert.match(result.error,/학년도/);
  assert.deepEqual(await page.readStorage(key),{current:true});
});

test("첨부 목록 삭제에 실패하면 PDF 원본과 모든 조각을 유지하고 이전 창의 삭제도 차단한다",async t=>{
  t.mock.timers.enable({apis:["Date"],now:switchAt-1});
  const page=await openPage("delete-attachments");
  const file=new File([big("가상",745)],"sample.pdf",{type:"application/pdf"});
  const key=await page.saveVolunteerPdf(file);
  const admission=await page.uploadAdmissionDocument(file,"test","guide",{forceFirestoreFallback:true});
  const ids=[key,admission.dataKey];
  const remove=[()=>page.deleteVolunteerPdf(key),()=>page.deleteAdmissionPdf(admission.dataKey)];
  const saved=ids.map(id => [structuredClone(docs.get(id)),chunksOf(id)]);
  hooks.failDelete=id=>ids.includes(id);
  try {
    for (const del of remove) assert.equal((await del()).ok,false);
    for (const [i,id] of ids.entries()) assert.deepEqual([docs.get(id),chunksOf(id)],saved[i]);
  } finally {hooks.failDelete=null;}
  t.mock.timers.setTime(switchAt);
  for (const del of [...remove,()=>page.deleteClassroomAttachment("test/sample.pdf"),()=>page.deleteAdmissionPdf("test/sample.pdf")]) {
    const result=await del();
    assert.equal(result.ok,false);
    assert.match(result.error,/학년도/);
  }
  for (const [i,id] of ids.entries()) assert.deepEqual([docs.get(id),chunksOf(id)],saved[i]);
  t.mock.timers.setTime(switchAt-1);
  for (const del of remove) assert.equal((await del()).ok,true);
  for (const id of ids) {
    assert.equal(docs.has(id),false);
    assert.deepEqual(chunksOf(id),[]);
  }
});

test("첨부 원본은 같은 크기의 한 바이트 오류, 뒤바뀐 조각과 길이 변경을 탐지한다",async()=>{
  const file=new File([big("PDF",720)],"sample.pdf",{type:"application/pdf"});
  const key=await saveVolunteerPdf(file);
  const part=docs.get(chunksOf(key)[0]).data, original=structuredClone(part);
  const raw=Buffer.from(part.data,"base64");
  raw[123]^=1;
  part.data=raw.toString("base64");
  await assert.rejects(()=>readVolunteerPdf(key),/검증값/);
  Object.assign(part,original,{index:1});
  await assert.rejects(()=>readVolunteerPdf(key),/조각/);
  Object.assign(part,original);
  const manifest=docs.get(key).data;
  delete manifest.sha256;
  assert.deepEqual(await (await readVolunteerPdf(key)).arrayBuffer(),await file.arrayBuffer());
  manifest.byteLength++;
  await assert.rejects(()=>readVolunteerPdf(key),/크기/);
});

test("다른 회차의 목록이 손상돼도 직전 학년도 마지막 회차만 읽고 공통·다른 연도 문서는 제외한다",async t=>{
  const {createHash}=await import("node:crypto");
  const hash=value=>createHash("sha256").update(value).digest("hex");
  t.mock.timers.enable({apis:["Date"],now:switchAt});
  const page=await openPage("previous-index");
  const index="__snapindex__v2", previous=docs.get(index);
  const item=(id,at)=>({id:id+"-00000-abcdef123456",at,count:3});
  const latest=item("20270228-2359","2027-02-28T14:59:00.000Z");
  const earlier=item("20270228-1800","2027-02-28T09:00:00.000Z");
  const current=item("20270301-0000","2027-02-28T15:00:00.000Z");
  const manifest="__snapmeta__"+latest.id;
  const keys=["kd_y2027__kd_roster","kd_roster","kd_grades_admission"].map(key=>({key,chunks:0}));
  const setIndex=rows=>{
    const value=JSON.stringify(rows);
    docs.set(index,{data:{value,sha256:hash(value)}});
  };
  try {
    setIndex([current]);
    assert.equal(await page.readPriorSnapshotIndex(),null);
    const value=JSON.stringify(keys);
    latest.manifestSha256=hash(value);
    docs.set(manifest,{data:{value}});
    setIndex([earlier,latest,current]);
    await assert.rejects(page.listSnapshots);
    assert.deepEqual(await page.readPriorSnapshotIndex(),{...latest,keys:[keys[1]]});
    docs.get(manifest).data.value += " ";
    await assert.rejects(page.readPriorSnapshotIndex,/검증값/);
  } finally {
    if (previous) docs.set(index,previous); else docs.delete(index);
    docs.delete(manifest);
  }
});

test("같은 자료를 두 번 불러오면 마지막 읽기 전까지 저장을 막고 저장 도중 시작된 읽기도 재검사한다",async()=>{
  const page=await openPage("overlap-read"), key="background-overlap";
  await page.writeStorage(key,{score:0});
  const hold=()=>{let release;const wait=new Promise(resolve=>{release=resolve;});return {wait,release};};
  for (const startDuringSave of [false,true]) {
    const pending=hold();
    let reading, reads=0;
    hooks.onRead=id=>{if(id===key && (++reads===1)) return pending.wait;};
    try {
      let saved;
      if (startDuringSave) {
        hooks.afterSet=id=>{
          if (!reading && id.startsWith(key+"__chunk__")) reading=page.readStorageInBackground(key,{});
        };
        saved=await page.writeStorage(key,{text:big("분할",730)});
      } else {
        reading=page.readStorageInBackground(key,{});
        await page.readStorageInBackground(key,{});
        saved=await page.writeStorage(key,{score:1});
      }
      assert.equal(saved.ok,false);
      assert.match(saved.error,/불러오는 중/);
    } finally {
      pending.release();
      await reading;
      hooks.onRead=hooks.afterSet=null;
    }
    assert.deepEqual(await page.readStorage(key),{score:0});
  }
  assert.equal((await page.writeStorage(key,{score:1})).ok,true);
});

test("저장 응답이 사라진 뒤 다른 교사가 같은 자료를 다시 저장해도 이전 누적 요청을 중복 적용하지 않는다",async()=>{
  const key="lost-reply-after-edit";
  await writeStorage(key,{count:0});
  hooks.afterCommit=async writes=>{
    if (!writes.some(([id])=>id===key)) return;
    hooks.afterCommit=null;
    assert.equal((await updateStorage(key,{},cur=>({...cur,checked:true}))).ok,true);
    return "retry";
  };
  try {
    const result=await updateStorage(key,{},cur=>({...cur,count:cur.count+1}));
    assert.deepEqual(await readStorage(key),{count:1,checked:true});
    assert.equal(result.ok,false);
    assert.match(result.error,/최신/);
  } finally {hooks.afterCommit=null;}
});

test("2028년 검토 대상인 2026년 자료는 새 회차에 복사되더라도 내려받지 않는다",async t=>{
  t.mock.timers.enable({apis:["Date"],now:Date.parse("2028-03-01T00:00:00+09:00")});
  const page=await openPage("review-window");
  const index="__snapindex__v2", prev=docs.get(index);
  const old={id:"20270228-2359-00000-aabbee113355",at:"2027-02-28T14:59:00.000Z",count:1};
  const last={id:"20280229-2359-00000-aabbee113355",at:"2028-02-29T14:59:00.000Z",count:1};
  const meta={key:"kd_staff_notices",chunks:0};
  try {
    docs.set(index,{data:{value:JSON.stringify([old,last])}});
    for(const item of [old,last]) docs.set("__snapmeta__"+item.id,{data:{value:JSON.stringify([meta])}});
    assert.deepEqual((await page.listSnapshots()).map(row=>row.id),[last.id]);
    await assert.rejects(page.readSnapshotValue(old.id,meta),/보관 기간/);
    await assert.rejects(page.readSnapshotValue(last.id,{key:"kd_roster",chunks:0}),/보관 기간/);
    assert.equal(docs.has("__snapmeta__"+old.id),true);
  } finally {
    if (prev) docs.set(index,prev); else docs.delete(index);
    for(const item of [old,last]) docs.delete("__snapmeta__"+item.id);
  }
});

test("다운로드 도중 한국 시각 2028년 3월 1일이 되면 검토 대상 자료를 이전 창에 넘기지 않는다",async t=>{
  const cut=Date.parse("2028-03-01T00:00:00+09:00");
  t.mock.timers.enable({apis:["Date"],now:cut-1});
  const page=await openPage("midnight-download");
  const index="__snapindex__v2",prev=docs.get(index);
  const item={id:"20270228-2359-00000-ef123456aa11",at:"2027-02-28T14:59:00.000Z",count:1};
  const meta={key:"kd_roster",chunks:0};
  const header="__snapmeta__"+item.id, key="__snap__"+item.id+"__"+meta.key;
  try {
    docs.set(index,{data:{value:JSON.stringify([item])}});
    docs.set(header,{data:{value:JSON.stringify([meta])}});
    docs.set(key,{data:{snapOf:meta.key,value:'{"n":0}'}});
    assert.deepEqual(await page.readSnapshotValue(item.id,meta),{n:0});
    hooks.onRead=id=>{if(id===key)t.mock.timers.setTime(cut);};
    await assert.rejects(page.readSnapshotValue(item.id,meta),/학년도가 바뀌었습니다/);
    await assert.rejects(page.readSnapshotValue(item.id,meta),/학년도가 바뀌었습니다/);
  } finally {
    hooks.onRead=null;
    if(prev) docs.set(index,prev); else docs.delete(index);
    docs.delete(header);docs.delete(key);
  }
});

test("개별 자동 백업도 1년 경과 시 이전 창과 새 창에서 목록·본문을 차단하되 사본은 유지한다",async t=>{
  const cut=Date.parse("2028-03-01T00:00:00+09:00");
  t.mock.timers.enable({apis:["Date"],now:switchAt-1});
  const old=await openPage("backup-2026");
  const saved=new Map(docs);
  const key="kd_grades_semesters", embedded="kd_volunteer_v1:2026";
  const prior="kd_y2027__kd_roster", shared="kd_staff_notices";
  try {
    docs.clear();
    for (const k of [key,embedded,shared]) {
      assert.ok((await old.writeStorage(k,{score:0})).ok);
      assert.ok((await old.writeStorage(k,{score:80})).ok);
    }
    const [entry]=await old.listBackups(key);
    t.mock.timers.setTime(cut-1);
    const last=await openPage("backup-2027");
    assert.ok((await last.writeStorage(prior,{v:1})).ok);
    assert.ok((await last.writeStorage(prior,{v:2})).ok);
    assert.deepEqual(await old.readBackup(key,entry),{score:0});
    const originals=structuredClone(docs);
    t.mock.timers.setTime(cut);
    for(const page of [old,last,await openPage("backup-2028")]) {
      const reads=[];
      hooks.onRead=id=>reads.push(id);
      await assert.rejects(page.listBackups(key),/보관 기간/);
      await assert.rejects(page.listBackups(embedded),/보관 기간/);
      await assert.rejects(page.readBackup(key,entry),/보관 기간/);
      assert.deepEqual(reads,[]);
      assert.deepEqual(new Set(await page.listBackupKeys()),new Set([shared,prior]));
      assert.deepEqual(await page.readBackup(prior,(await page.listBackups(prior))[0]),{v:1});
      assert.deepEqual(await page.readBackup(shared,(await page.listBackups(shared))[0]),{score:0});
    }
    assert.deepEqual(docs,originals);
  } finally {
    hooks.onRead=null;
    docs.clear();
    for(const [id,row] of saved) docs.set(id,row);
  }
});

test("개별 자동 백업의 목록이나 마지막 조각을 읽는 동안 검토일 자정이 지나면 반환하지 않는다",async t=>{
  const cut=Date.parse("2028-03-01T00:00:00+09:00");
  t.mock.timers.enable({apis:["Date"],now:switchAt-1});
  const page=await openPage("backup-cutover");
  const saved=new Map(docs), key="kd_roster";
  try {
    docs.clear();
    await page.writeStorage(key,{text:big("모의",720)});
    await page.writeStorage(key,{text:"변경"});
    const [entry]=await page.listBackups(key);
    const last=chunksOf(key).sort().at(-1);
    assert.ok(last && entry.chunked);
    t.mock.timers.setTime(cut-1);
    hooks.onRead=id=>{ if(id==="__bkindex__"+key) t.mock.timers.setTime(cut); };
    await assert.rejects(page.listBackups(key),/보관 기간/);
    t.mock.timers.setTime(cut-1);
    hooks.onRead=id=>{ if(id===last) t.mock.timers.setTime(cut); };
    await assert.rejects(page.readBackup(key,entry),/보관 기간/);
    assert.ok(docs.has(last) && docs.has(entry.id));
  } finally {
    hooks.onRead=null;
    docs.clear();
    for(const [id,row] of saved) docs.set(id,row);
  }
});

test("이름 표시 전용으로 재조회해도 처음 명단을 못 읽은 화면의 저장 차단은 유지한다", async () => {
  const key = "roster-display-only";
  docs.set(key, { v: 1, data: { value: "{" } });
  const log = console.error;
  try {
    console.error = () => {};
    assert.deepEqual(await readStorage(key, {}), {});
  } finally { console.error = log; }
  docs.set(key, { v: 2, data: { value: '{"ok":true}' } });
  assert.deepEqual(await readStorage(key, {}, { displayOnly:true, throwOnError:true }), { ok:true });
  const result = await updateStorage(key, {}, () => ({}), { requireLoaded:true });
  assert.equal(result.ok, false);
  assert.match(result.error, /불러오지 못한/);
});

test("봉사 PDF를 다시 올릴 때 저장된 전체 파일과 동일한 복구본만 인정한다",async()=>{
  const file=new File(["example-1"],"sample.pdf",{type:"application/pdf"});
  const other=new File(["example-2"],"sample.pdf",{type:"application/pdf"});
  const key=await saveVolunteerPdf(file);
  docs.delete(chunksOf(key)[0]);
  await assert.rejects(()=>readVolunteerPdf(key),/누락/);
  assert.equal(await verifyVolunteerPdfCopy(key,file),true);
  assert.equal(await verifyVolunteerPdfCopy(key,other),false);
  assert.equal(await verifyVolunteerPdfCopy("other_key",file),false);
  delete docs.get(key).data.sha256;
  assert.equal(await verifyVolunteerPdfCopy(key,file),false);
  docs.delete(key);
  assert.equal(await verifyVolunteerPdfCopy(key,file),false);
});
