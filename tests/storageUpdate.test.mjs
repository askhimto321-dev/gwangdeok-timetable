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
    export const getDoc = async id => snapOf(id);
    export const setDoc = async (id, data) => { if (hooks.failSet?.(id)) throw new Error("끊김"); put(id, data); };
    export const deleteDoc = async id => { store.delete(id); };
    export const runTransaction = async (db, fn) => {
      for (let i = 0; i < 5; i += 1) {
        const reads = new Map(); const writes = [];
        const result = await fn({ get: async id => { reads.set(id, store.get(id)?.v || 0); return snapOf(id); }, set: (id, data) => writes.push([id, data]) });
        await hooks.beforeCommit?.(writes);
        if ([...reads].some(([id, v]) => (store.get(id)?.v || 0) !== v)) continue;
        writes.forEach(([id, data]) => put(id, data));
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
const { readStorage, updateStorage, writeStorage, listBackups, listBackupKeys, listSnapshots, readBackup, restoreBackup, restoreSnapshotKey, readAdmissionDocument } = await import(`data:text/javascript;base64,${Buffer.from(out.outputFiles[0].text).toString("base64")}`);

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
    runTransaction:fn=>fn({get:doc=>ref(doc.id),set:put}),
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
  docs.delete("__snapmeta__"+snapId);
  await assert.rejects(listSnapshots(),/개수/);
});

function attachmentFixture(suffix) {
  const key = "kd_admission_document_demo_" + suffix;
  const id = "20261217-1200-00000-abc123abc123";
  const path = "__snap__"+id+"__"+key;
  const data = [Buffer.from("%PDF-1.7\n"), Buffer.from([0,255,10,45,33])];
  const bytes = Buffer.concat(data);
  const meta = { key, bytes:bytes.length, chunks:2, batchId:"first", updatedAt:"2026-12-17T03:00:00Z" };
  const part = i => path + "__chunk__first__000" + i;
  docs.set(path,{v:1,data:{snapOf:key,snapAt:meta.updatedAt,updatedAt:meta.updatedAt,chunked:true,binary:true,encoding:"base64-binary",
    contentType:"application/pdf",fileName:"test.pdf",byteLength:bytes.length,batchId:meta.batchId,chunks:2}});
  data.forEach((buf,index)=>docs.set(part(index),{v:1,data:{index,key,batchId:meta.batchId,binary:true,data:buf.toString("base64")}}));
  return {key,id,path,meta,part,bytes};
}
test("대입 문서는 JSON으로 해석하지 않고 누락된 파일만 복구한다",async()=>{
  const {key,id,meta,bytes} = attachmentFixture("a");
  const result = await restoreSnapshotKey(id,meta);
  assert.equal(result.ok,true);
  const saved = docs.get(key).data;
  assert.equal(saved.fileName,"test.pdf");
  assert.equal(saved.snapOf,undefined);
  assert.notEqual(saved.batchId,meta.batchId);
  assert.deepEqual(Buffer.from(await (await readAdmissionDocument(key)).arrayBuffer()),bytes);
  const again = await restoreSnapshotKey(id,meta);
  assert.equal(again.kept,true);
  assert.equal(chunksOf(key).length,2);
});
test("잘못된 첨부 조각, 용량 불일치 또는 쓰기 중단은 새 원본으로 등록하지 않는다",async()=>{
  for (const what of ["key","bytes","missing","failed"]) {
    const {key,id,meta,part}=attachmentFixture(what);
    if (what==="key") docs.get(part(1)).data.key="other";
    if (what==="bytes") docs.get(part(1)).data.data="AQ==";
    if (what==="missing") docs.delete(part(1));
    if (what==="failed") hooks.failSet=n=>n.startsWith(key+"__chunk__") && n.endsWith("0001");
    try { await assert.rejects(restoreSnapshotKey(id,meta)); } finally { hooks.failSet=null; }
    assert.equal(docs.has(key),false);
    assert.equal(chunksOf(key).length,0);
  }
});
test("복구 도중 등록된 대입 파일을 덮어쓰거나 지우지 않는다",async()=>{
  const {key,id,meta}=attachmentFixture("busy");
  hooks.beforeCommit=async writes=>{
    if (writes.some(([path])=>path===key)) {
      docs.set(key,{v:1,data:{binary:true,batchId:"concurrent"}});
      hooks.beforeCommit=null;
    }
  };
  try { assert.equal((await restoreSnapshotKey(id,meta)).kept,true); } finally { hooks.beforeCommit=null; }
  assert.equal(docs.get(key).data.batchId,"concurrent");
  assert.equal(chunksOf(key).length,0);
});
