import { initializeApp } from "firebase/app";
import { initializeFirestore, doc, getDoc, setDoc, deleteDoc, runTransaction } from "firebase/firestore";
import { getStorage, ref as storageRef, uploadBytes, uploadBytesResumable, getDownloadURL, deleteObject } from "firebase/storage";
import { getAuth, signInAnonymously } from "firebase/auth";
import { firebaseConfig } from "./firebaseConfig.js";
import { pruneBackups, isAdmissionFile } from "./backupPolicy.js";

const app = initializeApp(firebaseConfig);
// 학교·기관 네트워크에서 Firestore 스트리밍 연결이 막히는 경우를 대비해
// HTTPS long-polling을 자동 감지합니다. 로컬 영속 캐시는 사용하지 않아
// 화면의 저장 성공 메시지가 실제 서버 저장 성공을 의미하도록 합니다.
const db = initializeFirestore(app, { experimentalAutoDetectLongPolling: true });
const fileStorage = getStorage(app);
const admissionStorageInstances = new Map();
let preferredAdmissionBucket = String(firebaseConfig.storageBucket || "").replace(/^gs:\/\//, "");

function normalizeBucketName(value) {
  return String(value || "").trim().replace(/^gs:\/\//, "").replace(/\/$/, "");
}

function admissionBucketCandidates() {
  const projectId = String(firebaseConfig.projectId || "").trim();
  return Array.from(new Set([
    normalizeBucketName(firebaseConfig.storageBucket),
    projectId ? `${projectId}.firebasestorage.app` : "",
    projectId ? `${projectId}.appspot.com` : "",
  ].filter(Boolean)));
}

function getAdmissionStorage(bucketName = preferredAdmissionBucket) {
  const bucket = normalizeBucketName(bucketName) || normalizeBucketName(firebaseConfig.storageBucket);
  if (!admissionStorageInstances.has(bucket)) {
    admissionStorageInstances.set(bucket, getStorage(app, `gs://${bucket}`));
  }
  return admissionStorageInstances.get(bucket);
}

const auth = getAuth(app);
const COLLECTION = "kd_timetable_kv";

const DIRECT_VALUE_LIMIT_BYTES = 650 * 1024;
const CHUNK_RAW_BYTES = 420 * 1024;
const STORAGE_UPLOAD_TIMEOUT_MS = 120000;
let anonymousAuthPromise = null;

function withTimeout(promise, ms, label) {
  let timer;
  return Promise.race([
    promise,
    new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(`${label} 응답 없음 (연결 시간 초과)`)), ms); }),
  ]).finally(() => clearTimeout(timer));
}

function utf8Bytes(text) {
  return new TextEncoder().encode(String(text || ""));
}

function bytesToBase64(bytes) {
  let binary = "";
  const block = 0x8000;
  for (let index = 0; index < bytes.length; index += block) {
    binary += String.fromCharCode(...bytes.subarray(index, Math.min(index + block, bytes.length)));
  }
  return btoa(binary);
}

function base64ToBytes(value) {
  const binary = atob(String(value || ""));
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

function chunkDocumentId(key, batchId, index) {
  return `${key}__chunk__${batchId}__${String(index).padStart(4, "0")}`;
}

async function readManifest(key) {
  const snap = await withTimeout(getDoc(doc(db, COLLECTION, key)), 20000, "읽기");
  return snap.exists() ? snap.data() : null;
}

async function removeChunkBatch(key, manifest) {
  if (!manifest?.chunked || !manifest?.batchId || !Number(manifest?.chunks)) return;
  const jobs = [];
  for (let index = 0; index < Number(manifest.chunks); index += 1) {
    jobs.push(deleteDoc(doc(db, COLLECTION, chunkDocumentId(key, manifest.batchId, index))).catch(() => null));
  }
  await Promise.all(jobs);
}

// ── 자동 백업 ──────────────────────────────────────────────────────────────
// 자료를 덮어쓸 때 바로 전 내용을 같은 컬렉션의 백업 문서(__bk__키__시각)로 남깁니다.
// 같은 자료는 30분에 한 번만 남기고, 최근 20개 + 30일 동안 하루 1개씩 보관합니다.
// 큰(분할) 자료는 이전 조각을 지우지 않고 그대로 백업으로 돌려 씁니다.
const BACKUP_INTERVAL_MS = 30 * 60 * 1000;
const BACKUP_SKIP = /^(__|kd_tgw_presence)/;
const backupIndexId = key => `__bkindex__${key}`;
const BACKUP_KEYS_DOC = "__bkkeys__v2";
const lastBackupAt = new Map();

function parseList(snap, label, valid) {
  if (!snap.exists()) return [];
  try {
    const list = JSON.parse(snap.data()?.value);
    if (Array.isArray(list) && list.every(valid)) return list;
  } catch { /* 깨진 색인을 빈 목록으로 덮지 않습니다. */ }
  throw new Error(`${label} 형식을 확인할 수 없습니다.`);
}
const backupRows = (snap, key) => parseList(snap, "백업 목록", item =>
  typeof item?.id === "string" && item.id.startsWith(`__bk__${key}__`) && Number.isFinite(Date.parse(item.at)));
const backupKeys = snap => parseList(snap, "백업 자료 목록", key => typeof key === "string" && !!key);

// 복원 시에는 이 쓰기들을 원본 교체와 같은 트랜잭션에 넣습니다.
// 일반 백업도 같은 색인을 읽고 갱신하므로 동시 저장이 복원 직전본을 목록에서 지우지 않습니다.
async function stageBackup(transaction, key, previous, force) {
  const indexDoc = doc(db, COLLECTION, backupIndexId(key));
  const index = backupRows(await transaction.get(indexDoc), key);
  const latest = index.reduce((max, item) => Math.max(max, Date.parse(item.at)), 0);
  const now = Date.now();
  if (!force && now - latest < BACKUP_INTERVAL_MS) {
    // 두 창이 같은 원본을 교체했다면 다른 창이 이미 보관한 조각을 삭제하면 안 됩니다.
    const retained = previous.chunked && index.some(row => row.chunked && row.batchId === previous.batchId);
    return retained ? { now: latest, kept: index, removed: [] } : null;
  }

  const keysDoc = doc(db, COLLECTION, BACKUP_KEYS_DOC);
  const keys = backupKeys(await transaction.get(keysDoc));
  const at = new Date(now).toISOString();
  const id = `__bk__${key}__${newBatchId()}`;
  const entry = { id, at, chunked: !!previous.chunked, bytes: Number(previous.byteLength) || 0, sourceAt: previous.updatedAt || "" };
  if (previous.chunked) Object.assign(entry, { batchId: previous.batchId, chunks: Number(previous.chunks) || 0 });
  const { kept, removed } = pruneBackups([entry, ...index], now);
  if (!kept.includes(entry)) throw new Error("백업 시각을 확인할 수 없습니다.");
  const contents = entry.chunked
    ? { batchId: entry.batchId, chunks: entry.chunks, encoding: previous.encoding || "base64-utf8" }
    : { value: previous.value };
  transaction.set(doc(db, COLLECTION, id), { ...contents, backupOf: key, chunked: entry.chunked, byteLength: entry.bytes, createdAt: at, sourceAt: entry.sourceAt });
  transaction.set(indexDoc, { value: JSON.stringify(kept), chunked: false, updatedAt: at });
  if (!keys.includes(key)) transaction.set(keysDoc, { value: JSON.stringify([...keys, key].sort()), chunked: false, updatedAt: at });
  return { now, kept, removed };
}

async function finishBackup(key, result) {
  lastBackupAt.set(key, result.now);
  await Promise.all(result.removed.map(async item => {
    await deleteDoc(doc(db, COLLECTION, item.id)).catch(() => null);
    if (item.chunked && !result.kept.some(k => k.batchId === item.batchId)) await removeChunkBatch(key, item);
  }));
}

async function backupPrevious(key, previous) {
  if (!previous || BACKUP_SKIP.test(key)) return false;
  if (!previous.chunked && typeof previous.value !== "string") return false;
  if (!previous.chunked && Date.now() - (lastBackupAt.get(key) || 0) < BACKUP_INTERVAL_MS) return false;
  try {
    const result = await runTransaction(db, tx => stageBackup(tx, key, previous, false));
    if (!result) return false;
    await finishBackup(key, result);
    return true;
  } catch (error) {
    console.warn("backup skipped", key, error);
    // 색인을 확인하지 못했으면 백업이 참조할 수 있는 조각은 유지합니다.
    return !!previous.chunked;
  }
}
export async function listBackupKeys() {
  await ensureStorageIdentity(); // 보안 규칙: 로그인(익명 또는 계정)한 화면만 자료를 읽고 씁니다
  const snap = await withTimeout(getDoc(doc(db, COLLECTION, BACKUP_KEYS_DOC)), 15000, "백업 목록 읽기");
  return backupKeys(snap);
}
export async function listBackups(key) {
  await ensureStorageIdentity(); // 보안 규칙: 로그인(익명 또는 계정)한 화면만 자료를 읽고 씁니다
  const snap = await withTimeout(getDoc(doc(db, COLLECTION, backupIndexId(key))), 15000, "백업 목록 읽기");
  return backupRows(snap, key).sort((a, b) => String(b.at).localeCompare(String(a.at)));
}
export async function readBackup(key, entry) {
  await ensureStorageIdentity(); // 보안 규칙: 로그인(익명 또는 계정)한 화면만 자료를 읽고 씁니다
  const snap = await withTimeout(getDoc(doc(db, COLLECTION, entry.id)), 20000, "백업 읽기");
  if (!snap.exists()) throw new Error("백업 문서를 찾지 못했습니다.");
  const data = snap.data();
  if (data.backupOf !== key) throw new Error("선택한 자료와 백업이 일치하지 않습니다. 목록을 다시 불러오세요.");
  if (!data.chunked) return JSON.parse(data.value);
  const parts = await withTimeout(Promise.all(Array.from({ length: Number(data.chunks) || 0 }, (_, index) => getDoc(doc(db, COLLECTION, chunkDocumentId(key, data.batchId, index))))), 60000, "백업 조각 읽기");
  const bytes = parts.map((part, index) => { if (!part.exists()) throw new Error(`백업 조각 ${index + 1} 누락`); return base64ToBytes(part.data()?.data || ""); });
  const merged = new Uint8Array(bytes.reduce((sum, b) => sum + b.length, 0));
  let offset = 0;
  bytes.forEach(b => { merged.set(b, offset); offset += b.length; });
  return JSON.parse(new TextDecoder().decode(merged));
}
// ── 서버 스냅샷(매일 12:00 · 18:00, 관리자 '지금 찍기') ──
// 목록: [{ id: 'YYYYMMDD-HHmm', at, keys: [{ key, bytes, chunked, chunks, batchId, updatedAt }] }] (최근 것부터)
export async function listSnapshots() {
  await ensureStorageIdentity();
  const snap = await withTimeout(getDoc(doc(db, COLLECTION, "__snapindex__v2")), 15000, "스냅샷 목록 읽기");
  const list = parseList(snap, "스냅샷 목록", item => /^\d{8}-\d{4}-\d{5}-[a-f0-9]{12}$/.test(item?.id) &&
    Number.isFinite(Date.parse(item.at)) && Number.isSafeInteger(item.count) && item.count > 0);
  return Promise.all(list.sort((a, b) => b.id.localeCompare(a.id)).map(async item => {
    const meta = await withTimeout(getDoc(doc(db, COLLECTION, `__snapmeta__${item.id}`)), 15000, "스냅샷 자료 목록 읽기");
    const keys = parseList(meta, "스냅샷 자료 목록", k => typeof k?.key === "string" && !!k.key);
    if (keys.length !== item.count) throw new Error("스냅샷 자료 개수가 일치하지 않습니다.");
    return { ...item, keys };
  }));
}
const snapDocId = (snapId, key) => `__snap__${snapId}__${key}`;
export async function readSnapshotValue(snapId, meta) {
  await ensureStorageIdentity();
  const key = meta.key;
  const snap = await withTimeout(getDoc(doc(db, COLLECTION, snapDocId(snapId, key))), 20000, "스냅샷 읽기");
  if (!snap.exists()) throw new Error(`스냅샷에 ${key} 자료가 없어요.`);
  const data = snap.data();
  if (data.snapOf !== key || (meta.updatedAt && meta.updatedAt !== data.updatedAt)) throw new Error("선택한 자료와 백업이 일치하지 않습니다. 목록을 다시 불러오세요.");
  if (!data.chunked) return JSON.parse(data.value);
  const parts = await withTimeout(Promise.all(Array.from({ length: Number(data.chunks) || 0 }, (_, index) => getDoc(doc(db, COLLECTION, snapDocId(snapId, chunkDocumentId(key, data.batchId, index)))))), 60000, "스냅샷 조각 읽기");
  const bytes = parts.map((part, index) => { if (!part.exists()) throw new Error(`스냅샷 조각 ${index + 1} 누락`); return base64ToBytes(part.data()?.data || ""); });
  const merged = new Uint8Array(bytes.reduce((sum, b) => sum + b.length, 0));
  let offset = 0;
  bytes.forEach(b => { merged.set(b, offset); offset += b.length; });
  return JSON.parse(new TextDecoder().decode(merged));
}
// 대입 원본은 업로드할 때마다 새 키가 생긴다. 현재 파일은 유지하고, 사라진 파일만
// 별도 조각으로 준비한 뒤 해당 키가 여전히 비어 있을 때만 등록한다.
async function restoreAdmissionFile(snapId, meta) {
  await ensureStorageIdentity();
  const { key } = meta;
  const kept = { ok:true, kept:true };
  if (await readManifest(key)) return kept;
  const saved = await readManifest(snapDocId(snapId,key));
  if (!saved?.binary || !saved.chunked || saved.encoding !== "base64-binary" || saved.snapOf !== key
    || saved.updatedAt !== meta.updatedAt || saved.batchId !== meta.batchId || !saved.batchId
    || !Number.isSafeInteger(saved.byteLength) || saved.byteLength < 1 || saved.byteLength > ADMISSION_FIRESTORE_FILE_LIMIT_BYTES
    || saved.byteLength !== meta.bytes || !Number.isSafeInteger(saved.chunks) || saved.chunks < 1
    || saved.chunks !== meta.chunks || saved.chunks > 128) throw new Error("첨부파일 정보가 스냅샷 목록과 일치하지 않습니다.");
  const batchId = crypto.randomUUID();
  const target = { ...saved, batchId, updatedAt:new Date().toISOString() };
  delete target.snapOf;
  delete target.snapAt;
  let length = 0, attempted = 0;
  const discard = () => removeChunkBatch(key,{...target,chunks:attempted});
  try {
    for (let index = 0; index < saved.chunks; index++) {
      const part = await readManifest(snapDocId(snapId,chunkDocumentId(key,saved.batchId,index)));
      if (!part?.binary || part.key !== key || part.index !== index || part.batchId !== saved.batchId
        || !part.data || typeof part.data !== "string") throw new Error("잘못된 첨부파일 조각입니다.");
      length += base64ToBytes(part.data).length;
      if (length > saved.byteLength) throw new Error("첨부파일의 크기가 다릅니다.");
      attempted++;
      await withTimeout(setDoc(doc(db,COLLECTION,chunkDocumentId(key,batchId,index)),{...part,batchId}),45000,"첨부파일 복구");
    }
    if (length !== saved.byteLength) throw new Error("첨부파일의 크기가 다릅니다.");
  } catch (error) {
    await discard();
    throw error;
  }
  // 응답만 유실되었을 수 있으므로 트랜잭션 자체가 실패했을 때 조각을 지우지 않는다.
  const created = await runTransaction(db,async tx=>{
    const ref = doc(db,COLLECTION,key);
    if ((await tx.get(ref)).exists()) return false;
    tx.set(ref,target);
    return true;
  });
  if (!created) { await discard(); return kept; }
  return { ok:true };
}

// 스냅샷 내용으로 되돌리기(지금 내용은 저장 과정에서 자동 백업으로 남아요)
export async function restoreSnapshotKey(snapId, meta) {
  if (isAdmissionFile(meta.key)) return restoreAdmissionFile(snapId,meta);
  const value = await readSnapshotValue(snapId, meta);
  return updateStorage(meta.key, undefined, () => value, { requireLoaded: true, backupBeforeRestore: true });
}
// 되돌리기: 백업 내용을 다시 저장합니다(지금 내용은 그 저장 과정에서 또 백업됨).
export async function restoreBackup(key, entry) {
  await ensureStorageIdentity(); // 보안 규칙: 로그인(익명 또는 계정)한 화면만 자료를 읽고 씁니다
  const value = await readBackup(key, entry);
  return updateStorage(key, undefined, () => value, { requireLoaded: true, backupBeforeRestore: true });
}

const failedReadKeys = new Set();

// 불러오기 기록(자료 이름·크기·걸린 시간만, 내용 없음): 로그인 속도 점검용 — 개발자 도구에서 window.__kdLoadStats
function noteLoad(key, started, data) {
  try { (window.__kdLoadStats ||= {})[key] = { bytes: Number(data?.byteLength) || (typeof data?.value === "string" ? data.value.length : 0), chunks: Number(data?.chunks) || 0, ms: Math.round(performance.now() - started) }; } catch { /* 기록은 편의 기능 */ }
}
// 나눠 저장된 자료(650KB 초과)의 조각을 모아 읽기. 그사이 다른 화면이 새로 저장해 옛 조각이 지워졌으면 chunkMissing으로 알려요
async function readChunkedValue(key, data) {
  const chunkCount = Number(data.chunks || 0);
  if (!chunkCount || !data.batchId) throw new Error("분할 데이터 목록이 올바르지 않습니다.");
  const snaps = await withTimeout(Promise.all(Array.from({ length: chunkCount }, (_, index) => (
    getDoc(doc(db, COLLECTION, chunkDocumentId(key, data.batchId, index)))
  ))), Math.max(30000, chunkCount * 7000), "분할 데이터 읽기");
  const parts = snaps.map((snap, index) => {
    if (!snap.exists()) throw Object.assign(new Error(`분할 데이터 ${index + 1}/${chunkCount} 누락`), { chunkMissing: true });
    return base64ToBytes(snap.data()?.data || "");
  });
  const merged = new Uint8Array(parts.reduce((sum, bytes) => sum + bytes.length, 0));
  let offset = 0;
  parts.forEach(bytes => { merged.set(bytes, offset); offset += bytes.length; });
  return JSON.parse(new TextDecoder().decode(merged));
}
const CHUNK_READ_TRIES = 3;

export async function readStorage(key, fallback, options = {}) {
  const started = typeof performance !== "undefined" ? performance.now() : 0;
  await ensureStorageIdentity(); // 보안 규칙: 로그인(익명 또는 계정)한 화면만 자료를 읽고 씁니다
  try {
    for (let attempt = 1; ; attempt += 1) {
      const data = await readManifest(key);
      if (!data) { failedReadKeys.delete(key); return fallback; }
      if (!data.chunked && typeof data.value !== "string") throw new Error("저장 데이터 형식을 확인할 수 없습니다.");
      try {
        const value = data.chunked ? await readChunkedValue(key, data) : JSON.parse(data.value);
        failedReadKeys.delete(key);
        noteLoad(key, started, data);
        return value;
      } catch (error) {
        // 읽는 사이 다른 화면이 새로 저장한 경우: 새 목록으로 다시 읽어요
        if (!error?.chunkMissing || attempt >= CHUNK_READ_TRIES) throw error;
      }
    }
  } catch (error) {
    console.error("storage read failed", key, error);
    failedReadKeys.add(key);
    if (options.throwOnError) throw error;
    return fallback;
  }
}

// 다 불러오지 못한 자료는 저장하지 않아요(빈 화면 값으로 덮어쓰기 방지)
function blockedReason(key) {
  if (failedReadKeys.has(key)) return "자료를 불러오지 못한 상태에서는 저장할 수 없습니다. 새로고침 후 다시 시도해주세요.";
  if (backgroundKeys.has(key)) return "자료를 아직 불러오는 중이에요. 잠시 뒤 다시 저장해 주세요.";
  return "";
}

// 조각을 새 묶음으로 모두 저장하고, 원본 키에 넣을 목록을 돌려줘요. 목록을 바꾸기 전까지 기존 자료는 그대로예요.
async function writeChunkBatch(key, bytes, batchId) {
  const chunks = [];
  for (let offset = 0; offset < bytes.length; offset += CHUNK_RAW_BYTES) {
    chunks.push(bytes.subarray(offset, Math.min(offset + CHUNK_RAW_BYTES, bytes.length)));
  }
  const concurrency = 3;
  for (let start = 0; start < chunks.length; start += concurrency) {
    await Promise.all(chunks.slice(start, start + concurrency).map((chunk, localIndex) => {
      const index = start + localIndex;
      return withTimeout(setDoc(doc(db, COLLECTION, chunkDocumentId(key, batchId, index)), {
        data: bytesToBase64(chunk),
        index,
        batchId,
        key,
      }), 45000, `분할 저장 ${index + 1}/${chunks.length}`);
    }));
  }
  return { chunked: true, encoding: "base64-utf8", chunks: chunks.length, batchId, byteLength: bytes.length, updatedAt: new Date().toISOString() };
}
const newBatchId = () => `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;

async function writeStorageRaw(key, value) {
  await ensureStorageIdentity(); // 보안 규칙: 로그인(익명 또는 계정)한 화면만 자료를 읽고 씁니다
  const blocked = blockedReason(key);
  if (blocked) return { ok: false, error: blocked };
  let previousManifest = null;
  try {
    const serialized = JSON.stringify(value);
    const bytes = utf8Bytes(serialized);
    previousManifest = await readManifest(key);

    if (bytes.length <= DIRECT_VALUE_LIMIT_BYTES) {
      await withTimeout(setDoc(doc(db, COLLECTION, key), {
        value: serialized,
        chunked: false,
        byteLength: bytes.length,
        updatedAt: new Date().toISOString(),
      }), 30000, "저장");
      const keptAsBackup = await backupPrevious(key, previousManifest);
      if (!(keptAsBackup && previousManifest?.chunked)) await removeChunkBatch(key, previousManifest);
      return { ok: true, mode: "direct", bytes: bytes.length };
    }

    // 새 청크를 먼저 모두 저장한 뒤 마지막에 원본 키의 manifest를 교체합니다.
    // 중간 실패 시 기존 데이터가 그대로 남아 있어 대용량 성적 업로드가 원자적으로 동작합니다.
    const manifest = await writeChunkBatch(key, bytes, newBatchId());
    await withTimeout(setDoc(doc(db, COLLECTION, key), manifest), 30000, "분할 데이터 목록 저장");
    const keptAsBackup = await backupPrevious(key, previousManifest);
    if (!(keptAsBackup && previousManifest?.chunked)) await removeChunkBatch(key, previousManifest);
    return { ok: true, mode: "chunked", bytes: bytes.length, chunks: manifest.chunks };
  } catch (error) {
    console.error("storage write failed", key, error);
    const detail = error?.code || error?.message || String(error);
    return { ok: false, error: detail };
  }
}

// 여러 선생님이 같이 쓰는 자료: 화면의 옛 사본이 아니라 저장소의 최신 값에 고쳐 넣어요.
// 650KB가 넘으면 조각으로 나눠 저장해요(조각을 먼저 올리고, 목록만 트랜잭션으로 바꿔 그사이 저장된 내용을 덮지 않아요).
// requireLoaded: 화면이 그 자료를 다 불러오지 못했으면 저장하지 않아요.
async function updateStorageRaw(key, fallback, updater, { requireLoaded = false, backupBeforeRestore = false } = {}) {
  await ensureStorageIdentity(); // 보안 규칙: 로그인(익명 또는 계정)한 화면만 자료를 읽고 씁니다
  const blocked = requireLoaded ? blockedReason(key) : "";
  if (blocked) return { ok: false, error: blocked };
  const batches = []; // 이번에 올린 조각 묶음(다시 시도하면 여러 개)
  const attempt = () => runTransaction(db, async transaction => {
    const target = doc(db, COLLECTION, key);
    const snap = await transaction.get(target);
    const data = snap.exists() ? snap.data() : null;
    if (data && !data.chunked && typeof data.value !== "string") throw new Error("저장 목록 형식을 확인할 수 없습니다. 기존 자료는 유지됩니다.");
    const current = !data ? fallback : data.chunked ? await readChunkedValue(key, data) : JSON.parse(data.value);
    const value = updater(current);
    if (value === current) return { value, changed: false };
    const serialized = JSON.stringify(value);
    const bytes = utf8Bytes(serialized);
    let manifest = { value: serialized, chunked: false, byteLength: bytes.length, updatedAt: new Date().toISOString() };
    if (bytes.length > DIRECT_VALUE_LIMIT_BYTES) {
      const batchId = newBatchId();
      batches.push({ chunked: true, batchId, chunks: Math.ceil(bytes.length / CHUNK_RAW_BYTES) });
      manifest = await writeChunkBatch(key, bytes, batchId);
    }
    // 백업 기록 하나라도 실패하면 원본도 바뀌지 않습니다. 복원은 30분 간격을 적용하지 않습니다.
    const checkpoint = data && backupBeforeRestore ? await stageBackup(transaction, key, data, true) : null;
    transaction.set(target, manifest);
    return { value, changed: true, previous: data, batchId: manifest.batchId || "", checkpoint };
  });
  try {
    let result = null;
    for (let tries = 1; !result; tries += 1) {
      try { result = await attempt(); } catch (error) { if (!error?.chunkMissing || tries >= CHUNK_READ_TRIES) throw error; }
    }
    const { previous, batchId, checkpoint, ...rest } = result;
    // 정리는 저장 뒤에 따로: 이전 값 백업, 안 쓰는 조각 지우기
    (async () => {
      if (checkpoint) await finishBackup(key, checkpoint);
      else if (result.changed && previous) {
        const kept = await backupPrevious(key, previous);
        if (previous.chunked && !kept) await removeChunkBatch(key, previous);
      }
      await Promise.all(batches.filter(batch => batch.batchId !== batchId).map(batch => removeChunkBatch(key, batch)));
    })().catch(() => null);
    return { ok: true, ...rest };
  } catch (error) {
    // 실패로 보여도 서버에는 저장됐을 수 있어요(응답만 끊긴 경우): 지금 쓰는 조각이 아닌 것만 지워요
    if (batches.length) {
      readManifest(key).then(now => Promise.all(batches.filter(batch => batch.batchId !== now?.batchId).map(batch => removeChunkBatch(key, batch)))).catch(() => null);
    }
    return { ok: false, error: error?.message || error?.code || "목록 저장 실패" };
  }
}

// 저장 상태 알림(시안 3): 화면 위쪽 '저장 중… / 저장됨 · 방금'이 듣는 신호. 접속 표시 같은 자동 기록은 빼고 알립니다.
const QUIET_SAVE = /^(__|kd_tgw_presence)/;
function announceSave(key, state, error = "") {
  if (typeof window === "undefined" || QUIET_SAVE.test(String(key || ""))) return;
  try { window.dispatchEvent(new CustomEvent("kd:save", { detail: { key: String(key), state, error } })); } catch { /* 알림 실패는 저장과 무관 */ }
}
async function withSaveSignal(key, run) {
  announceSave(key, "start");
  const result = await run();
  announceSave(key, result?.ok === false ? "error" : "ok", result?.error || "");
  return result;
}
export const writeStorage = (key, value) => withSaveSignal(key, () => writeStorageRaw(key, value));
export const updateStorage = (key, fallback, updater, options) => withSaveSignal(key, () => updateStorageRaw(key, fallback, updater, options));

function safeFilePart(value) {
  return String(value || "file")
    .normalize("NFKC")
    .replace(/[^0-9A-Za-z가-힣._-]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 100) || "file";
}


function fileToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("첨부파일을 브라우저에서 읽지 못했습니다."));
    reader.onload = () => resolve(String(reader.result || ""));
    reader.readAsDataURL(file);
  });
}

function attachmentContentType(file) {
  const supplied = String(file?.type || "").trim();
  if (supplied && supplied !== "application/octet-stream") return supplied;
  const name = String(file?.name || "").toLowerCase();
  if (name.endsWith(".pdf")) return "application/pdf";
  if (name.endsWith(".hwp")) return "application/x-hwp";
  if (name.endsWith(".hwpx")) return "application/vnd.hancom.hwpx";
  if (name.endsWith(".doc")) return "application/msword";
  if (name.endsWith(".docx")) return "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
  if (name.endsWith(".ppt")) return "application/vnd.ms-powerpoint";
  if (name.endsWith(".pptx")) return "application/vnd.openxmlformats-officedocument.presentationml.presentation";
  if (name.endsWith(".xls")) return "application/vnd.ms-excel";
  if (name.endsWith(".xlsx")) return "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
  if (name.endsWith(".zip")) return "application/zip";
  if (/\.(png)$/i.test(name)) return "image/png";
  if (/\.(jpe?g)$/i.test(name)) return "image/jpeg";
  if (/\.(webp)$/i.test(name)) return "image/webp";
  return supplied || "application/octet-stream";
}

// 자료를 읽고 쓰기 전에 Firebase 로그인 상태를 만듭니다. 계정 로그인(서버 토큰)이 남아 있으면 그대로 쓰고,
// 아니면 익명 로그인. 새로고침 직후에는 저장된 로그인 상태가 복원될 때까지 기다립니다.
let authStateReady = null;
async function ensureStorageIdentity() {
  if (!authStateReady) authStateReady = (typeof auth.authStateReady === "function" ? withTimeout(auth.authStateReady(), 5000, "로그인 상태 확인") : Promise.resolve()).catch(() => null);
  await authStateReady;
  if (auth.currentUser) return auth.currentUser;
  if (!anonymousAuthPromise) {
    anonymousAuthPromise = withTimeout(signInAnonymously(auth), 8000, "익명 인증")
      .then(result => result.user)
      .catch(error => {
        // 공개 Storage 규칙을 사용하는 기존 설치도 동작해야 하므로 인증 실패 자체로 업로드를 막지는 않습니다.
        console.warn("anonymous auth unavailable", error?.code || error?.message || error);
        return null;
      });
  }
  return anonymousAuthPromise;
}

function uploadResumableWithTimeout(target, file, metadata, timeoutMs = STORAGE_UPLOAD_TIMEOUT_MS, onProgress = null) {
  return new Promise((resolve, reject) => {
    const task = uploadBytesResumable(target, file, metadata);
    let settled = false;
    let timer = null;
    const resetTimer = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        try { task.cancel(); } catch {}
        const error = new Error("첨부파일 업로드 응답 없음 (연결 시간 초과)");
        error.code = "storage/retry-limit-exceeded";
        reject(error);
      }, timeoutMs);
    };
    resetTimer();
    task.on("state_changed", snapshot => {
      resetTimer();
      if (typeof onProgress === "function") {
        const totalBytes = Number(snapshot.totalBytes || file?.size || 0);
        const bytesTransferred = Number(snapshot.bytesTransferred || 0);
        onProgress({
          phase: "firebase-storage",
          bytesTransferred,
          totalBytes,
          percent: totalBytes ? Math.round((bytesTransferred / totalBytes) * 100) : 0,
        });
      }
    }, error => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(error);
    }, () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(task.snapshot);
    });
  });
}

async function uploadFile(path, file, metadata, timeoutMs = STORAGE_UPLOAD_TIMEOUT_MS, options = {}) {
  await ensureStorageIdentity();
  const storageInstance = options.storageInstance || fileStorage;
  const target = storageRef(storageInstance, path);
  const snapshot = await uploadResumableWithTimeout(target, file, metadata, timeoutMs, options.onProgress);
  const url = await withTimeout(getDownloadURL(snapshot.ref), 30000, "다운로드 주소 발급");
  return { snapshot, url };
}

async function probeAdmissionBucket(bucket, file, timeoutMs) {
  const path = `diagnostics/${Date.now()}_${Math.random().toString(36).slice(2, 8)}.txt`;
  try {
    const storageInstance = getAdmissionStorage(bucket);
    const { snapshot, url } = await uploadFile(path, file, { contentType: "text/plain", cacheControl: "no-store" }, timeoutMs, { storageInstance });
    await deleteObject(snapshot.ref).catch(() => null);
    return { ok: true, bucket, url };
  } catch (error) {
    return { ok: false, bucket, code: error?.code || "", error: error?.message || String(error) };
  }
}

export async function diagnoseStorageConnection(options = {}) {
  const body = new Blob([`storage test ${new Date().toISOString()}`], { type: "text/plain" });
  const file = new File([body], "storage-connection-test.txt", { type: "text/plain" });
  const timeoutMs = Number(options.timeoutMs || 7000);
  await ensureStorageIdentity().catch(() => null);
  const attempts = await Promise.all(admissionBucketCandidates().map(bucket => probeAdmissionBucket(bucket, file, timeoutMs)));
  const success = attempts.find(item => item.ok);
  if (success) {
    preferredAdmissionBucket = success.bucket;
    return {
      ok: true,
      url: success.url,
      authenticated: !!auth.currentUser,
      bucket: success.bucket,
      configuredBucket: normalizeBucketName(firebaseConfig.storageBucket),
      attempts,
    };
  }
  const first = attempts[0] || {};
  return {
    ok: false,
    code: first.code || "storage/unavailable",
    error: attempts.map(item => `${item.bucket}: ${item.code || item.error || "연결 실패"}`).join(" / "),
    authenticated: !!auth.currentUser,
    bucket: normalizeBucketName(firebaseConfig.storageBucket),
    configuredBucket: normalizeBucketName(firebaseConfig.storageBucket),
    attempts,
  };
}

const ADMISSION_FIRESTORE_FILE_LIMIT_BYTES = 30 * 1024 * 1024;

async function writeBinaryAttachment(key, file, metadata = {}, options = {}) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const previousManifest = await readManifest(key);
  const batchId = `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  const chunks = [];
  for (let offset = 0; offset < bytes.length; offset += CHUNK_RAW_BYTES) {
    chunks.push(bytes.subarray(offset, Math.min(offset + CHUNK_RAW_BYTES, bytes.length)));
  }
  const concurrency = Math.max(1, Math.min(2, Number(options.concurrency || 1)));
  if (typeof options.onProgress === "function") options.onProgress({ phase: "firestore-binary", completedChunks: 0, totalChunks: chunks.length, percent: 0 });
  try {
    for (let start = 0; start < chunks.length; start += concurrency) {
      await Promise.all(chunks.slice(start, start + concurrency).map((chunk, localIndex) => {
        const index = start + localIndex;
        return withTimeout(setDoc(doc(db, COLLECTION, chunkDocumentId(key, batchId, index)), {
          data: bytesToBase64(chunk),
          index,
          batchId,
          key,
          binary: true,
        }), 45000, `파일 분할 저장 ${index + 1}/${chunks.length}`);
      }));
      if (typeof options.onProgress === "function") {
        const completedChunks = Math.min(start + concurrency, chunks.length);
        options.onProgress({
          phase: "firestore-binary",
          completedChunks,
          totalChunks: chunks.length,
          percent: chunks.length ? Math.round((completedChunks / chunks.length) * 100) : 100,
        });
      }
    }
    await withTimeout(setDoc(doc(db, COLLECTION, key), {
      binary: true,
      chunked: true,
      encoding: "base64-binary",
      chunks: chunks.length,
      batchId,
      byteLength: bytes.length,
      fileName: file.name || "document.pdf",
      size: file.size || bytes.length,
      contentType: metadata.contentType || attachmentContentType(file),
      metadata,
      updatedAt: new Date().toISOString(),
    }), 30000, "파일 목록 저장");
    await removeChunkBatch(key, previousManifest);
    return { ok: true, chunks: chunks.length, bytes: bytes.length };
  } catch (error) {
    await removeChunkBatch(key, { chunked: true, batchId, chunks: chunks.length }).catch(() => null);
    throw error;
  }
}

async function readBinaryAttachment(key) {
  const manifest = await readManifest(key);
  if (!manifest?.binary || !manifest?.chunked || !manifest?.batchId || !Number(manifest?.chunks)) {
    throw new Error("저장된 파일 정보를 찾지 못했습니다.");
  }
  const chunkCount = Number(manifest.chunks);
  const snaps = await withTimeout(Promise.all(Array.from({ length: chunkCount }, (_, index) => (
    getDoc(doc(db, COLLECTION, chunkDocumentId(key, manifest.batchId, index)))
  ))), Math.max(30000, chunkCount * 7000), "저장 파일 읽기");
  const parts = snaps.map((snap, index) => {
    if (!snap.exists()) throw new Error(`저장 파일 ${index + 1}/${chunkCount} 누락`);
    return base64ToBytes(snap.data()?.data || "");
  });
  const totalLength = parts.reduce((sum, bytes) => sum + bytes.length, 0);
  const merged = new Uint8Array(totalLength);
  let offset = 0;
  parts.forEach(bytes => { merged.set(bytes, offset); offset += bytes.length; });
  return new Blob([merged], { type: manifest.contentType || "application/pdf" });
}

async function saveAdmissionDocumentInFirestore(file, university, documentType, storageWarning = "", options = {}) {
  if (file.size > ADMISSION_FIRESTORE_FILE_LIMIT_BYTES) {
    throw new Error("Firebase Storage 연결이 되지 않아 Firestore 대체 저장을 시도했지만, 파일이 30MB를 초과합니다.");
  }
  const dataKey = `kd_admission_document_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 9)}`;
  const contentType = attachmentContentType(file);
  await writeBinaryAttachment(dataKey, file, {
    university: String(university || ""),
    documentType,
    targetGrade: [1,2,3].includes(Number(options.targetGrade)) ? Number(options.targetGrade) : 2,
    admissionYear: String(options.admissionYear || ""),
    campus: String(options.campus || ""),
    region: String(options.region || ""),
    contentType,
    storageWarning,
  }, { onProgress: options.onProgress, concurrency: options.firestoreConcurrency || 1 });
  return {
    path: "",
    dataKey,
    url: "",
    fileName: file.name,
    size: file.size,
    contentType,
    documentType,
    storageMode: "firestore-binary",
    storageWarning,
  };
}

// 봉사활동 확인서 PDF 원본: 나중에 읽는 방법이 나아지면 사이트에서 바로 다시 읽을 수 있게 저장해요(분할 문서)
export async function saveVolunteerPdf(file) {
  await ensureStorageIdentity();
  if (file.size > 30 * 1024 * 1024) throw new Error("PDF가 30MB보다 커서 원본은 저장하지 않았어요.");
  const dataKey = `kd_volunteer_pdf_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  await writeBinaryAttachment(dataKey, file, { contentType: "application/pdf", fileName: file.name || "" }, { concurrency: 2 });
  return dataKey;
}
export async function readVolunteerPdf(dataKey) {
  await ensureStorageIdentity();
  return readBinaryAttachment(dataKey);
}
// 저장된 확인서 PDF 원본 지우기(나눠 저장한 조각까지)
export async function deleteVolunteerPdf(dataKey) {
  if (!String(dataKey || "").startsWith("kd_volunteer_pdf_")) return { ok: false, error: "봉사 확인서 파일이 아니에요." };
  await ensureStorageIdentity();
  try {
    const manifest = await readManifest(dataKey).catch(() => null);
    await removeChunkBatch(dataKey, manifest);
    await deleteDoc(doc(db, COLLECTION, dataKey));
    return { ok: true };
  } catch (error) { return { ok: false, error: error?.code || error?.message || String(error) }; }
}

export async function readAdmissionDocument(dataKey) {
  await ensureStorageIdentity(); // 보안 규칙: 로그인(익명 또는 계정)한 화면만 자료를 읽고 씁니다
  return readBinaryAttachment(dataKey);
}

async function diagnoseFirestoreFileFallback(options = {}) {
  const timeoutMs = Number(options.timeoutMs || 12000);
  const testFile = new File([new Uint8Array(2048)], "firestore-file-test.pdf", { type: "application/pdf" });
  const dataKey = `kd_admission_document_diagnostic_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  try {
    await withTimeout(writeBinaryAttachment(dataKey, testFile, { diagnostic: true, contentType: "application/pdf" }, { concurrency: 1 }), timeoutMs, "Firestore 파일 저장 진단");
    const manifest = await readManifest(dataKey).catch(() => null);
    await removeChunkBatch(dataKey, manifest).catch(() => null);
    await deleteDoc(doc(db, COLLECTION, dataKey)).catch(() => null);
    return { ok: true };
  } catch (error) {
    const manifest = await readManifest(dataKey).catch(() => null);
    await removeChunkBatch(dataKey, manifest).catch(() => null);
    await deleteDoc(doc(db, COLLECTION, dataKey)).catch(() => null);
    return { ok: false, code: error?.code || "", error: error?.message || String(error) };
  }
}

export async function diagnoseAdmissionFileBackends(options = {}) {
  const storageTimeoutMs = Number(options.storageTimeoutMs || 6000);
  const firestoreTimeoutMs = Number(options.firestoreTimeoutMs || 12000);
  const storagePromise = withTimeout(
    diagnoseStorageConnection({ timeoutMs: storageTimeoutMs }),
    storageTimeoutMs + 2500,
    "Storage 전체 진단",
  ).catch(error => ({ ok: false, code: error?.code || "storage/diagnostic-timeout", error: error?.message || String(error), bucket: normalizeBucketName(firebaseConfig.storageBucket), configuredBucket: normalizeBucketName(firebaseConfig.storageBucket), attempts: [] }));
  const firestorePromise = withTimeout(
    diagnoseFirestoreFileFallback({ timeoutMs: firestoreTimeoutMs }),
    firestoreTimeoutMs + 1500,
    "Firestore 파일 저장 전체 진단",
  ).catch(error => ({ ok: false, code: error?.code || "firestore/diagnostic-timeout", error: error?.message || String(error) }));
  const [storage, firestore] = await Promise.all([storagePromise, firestorePromise]);
  return {
    ok: !!(storage.ok || firestore.ok),
    storage,
    firestore,
    recommendedMode: storage.ok ? "firebase-storage" : (firestore.ok ? "firestore-binary" : "none"),
    selectedBucket: storage.ok ? storage.bucket : "",
  };
}

// 모집요강·교과 반영표는 Firebase Storage를 우선 사용하고,
// Storage가 차단된 학교 네트워크에서는 파일별 Firestore 분할 저장으로 자동 전환합니다.
export async function uploadAdmissionDocument(file, university, documentType = "guide", options = {}) {
  if (!file) throw new Error("파일을 선택해주세요.");
  const contentType = attachmentContentType(file);
  const name = String(file.name || "");
  const isPdf = contentType === "application/pdf" || /\.pdf$/i.test(name);
  const isImage = contentType.startsWith("image/") || /\.(png|jpe?g|webp)$/i.test(name);
  if (documentType === "guide" && !isPdf) throw new Error("모집요강은 PDF 파일만 업로드할 수 있습니다.");
  if (documentType === "reflection" && !isPdf && !isImage) throw new Error("반영표는 PDF 또는 PNG·JPG·WEBP 이미지만 업로드할 수 있습니다.");
  if (file.size > 30 * 1024 * 1024) throw new Error("파일은 개별 30MB 이하만 업로드할 수 있습니다.");

  const universityPart = safeFilePart(university || "대학");
  const typePart = documentType === "reflection" ? "reflection-tables" : "admission-guides";
  const targetGrade = [1,2,3].includes(Number(options.targetGrade)) ? Number(options.targetGrade) : 2;
  const gradePart = `grade-${targetGrade}`;
  const filePart = safeFilePart(file.name || "자료");
  const path = `${typePart}/${gradePart}/${universityPart}/${Date.now()}_${Math.random().toString(36).slice(2, 7)}_${filePart}`;
  const inline = isPdf || isImage;
  const allowFirestoreFallback = options.allowFirestoreFallback !== false;
  if (options.forceFirestoreFallback) {
    try {
      return await saveAdmissionDocumentInFirestore(file, university, documentType, options.storageWarning || "Storage 사전 진단 실패", options);
    } catch (fallbackError) {
      const fallbackDetail = fallbackError?.code || fallbackError?.message || String(fallbackError);
      throw new Error(`파일 저장 실패 · 대상 경로 ${path} · Firestore 대체 저장 ${fallbackDetail}`);
    }
  }
  try {
    const bucket = normalizeBucketName(options.storageBucket || preferredAdmissionBucket || firebaseConfig.storageBucket);
    const storageInstance = getAdmissionStorage(bucket);
    const { snapshot, url } = await uploadFile(path, file, {
      contentType,
      contentDisposition: `${inline ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(file.name || "document")}`,
      customMetadata: {
        university: String(university || ""),
        documentType,
        targetGrade: String(targetGrade),
        admissionYear: String(options.admissionYear || ""),
        campus: String(options.campus || ""),
        region: String(options.region || ""),
      },
    }, Number(options.storageTimeoutMs || STORAGE_UPLOAD_TIMEOUT_MS), { storageInstance, onProgress: options.onProgress });
    preferredAdmissionBucket = bucket;
    return { path: snapshot.ref.fullPath, url, fileName: file.name, size: file.size, contentType, documentType, storageMode: "firebase-storage", storageBucket: bucket };
  } catch (error) {
    const detail = error?.code || error?.message || String(error);
    if (allowFirestoreFallback) {
      try {
        return await saveAdmissionDocumentInFirestore(file, university, documentType, detail, options);
      } catch (fallbackError) {
        const fallbackDetail = fallbackError?.code || fallbackError?.message || String(fallbackError);
        throw new Error(`파일 저장 실패 · 대상 경로 ${path} · Firebase Storage ${detail} · Firestore 대체 저장 ${fallbackDetail}`);
      }
    }
    throw new Error(`Firebase Storage 업로드 실패 · 대상 경로 ${path} · ${detail}`);
  }
}

export async function uploadAdmissionPdf(file, university) {
  return uploadAdmissionDocument(file, university, "guide");
}

// 선생님 ZONE 공지 게시글의 첨부파일을 Firebase Storage에 저장합니다.
async function saveClassroomAttachmentInFirestore(file, contentType, storageWarning = "") {
  const dataUrl = await fileToDataUrl(file);
  const dataKey = `kd_classroom_attachment_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 9)}`;
  const fallback = await writeStorage(dataKey, {
    dataUrl,
    fileName: file.name || "첨부파일",
    size: file.size || 0,
    contentType,
    createdAt: new Date().toISOString(),
  });
  if (!fallback?.ok) throw new Error(fallback?.error || "Firestore 첨부파일 저장 실패");
  return {
    path: "",
    dataKey,
    url: "",
    fileName: file.name || "첨부파일",
    size: file.size || 0,
    contentType,
    storageMode: "firestore-attachment",
    download: true,
    storageWarning,
  };
}

export async function uploadClassroomAttachment(file, meta = {}) {
  if (!file) throw new Error("첨부파일을 선택해주세요.");
  if (file.size > 30 * 1024 * 1024) throw new Error("첨부파일은 개별 30MB 이하만 업로드할 수 있습니다.");

  const scopePart = safeFilePart(meta.scopeKey || "학기");
  const subjectPart = safeFilePart(meta.subject || "공지자료");
  const targetPart = safeFilePart(meta.target || "전체");
  const filePart = safeFilePart(file.name || "첨부파일");
  const path = `classroom-materials/${scopePart}/${subjectPart}/${targetPart}/${Date.now()}_${Math.random().toString(36).slice(2, 7)}_${filePart}`;
  const contentType = attachmentContentType(file);
  const inline = contentType === "application/pdf" || contentType.startsWith("image/");

  // 일반적인 HWP·HWPX·PDF 수업자료는 Storage 연결을 먼저 기다리지 않고
  // Firestore 분할 문서에 바로 저장합니다. 이 방식은 홈페이지 자체 로그인 환경에서도
  // 안정적으로 동작하며, 작은 파일이 업로드 로딩 상태에서 오래 멈추는 문제를 방지합니다.
  const directFirestoreLimit = 8 * 1024 * 1024;
  let firestoreError = null;
  if (file.size <= directFirestoreLimit) {
    try {
      return await saveClassroomAttachmentInFirestore(file, contentType);
    } catch (error) {
      firestoreError = error;
      console.warn("direct Firestore attachment save failed; trying Firebase Storage", error);
    }
  }

  try {
    const { snapshot, url } = await uploadFile(path, file, {
      contentType,
      contentDisposition: `${inline ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(file.name || "attachment")}`,
      customMetadata: {
        scopeKey: String(meta.scopeKey || ""),
        subject: String(meta.subject || ""),
        target: String(meta.target || ""),
        teacherName: String(meta.teacherName || ""),
      },
    });
    return {
      path: snapshot.ref.fullPath,
      url,
      fileName: file.name || "첨부파일",
      size: file.size || 0,
      contentType,
      storageMode: "firebase-storage",
    };
  } catch (storageError) {
    // 8~10MB 파일은 Storage가 막힌 경우에 한해 Firestore 대체 저장을 마지막으로 시도합니다.
    if (file.size <= 10 * 1024 * 1024 && file.size > directFirestoreLimit) {
      try {
        return await saveClassroomAttachmentInFirestore(file, contentType, storageError?.code || storageError?.message || String(storageError));
      } catch (fallbackError) {
        firestoreError = fallbackError;
      }
    }
    const storageDetail = storageError?.code || storageError?.message || String(storageError);
    const firestoreDetail = firestoreError?.message || firestoreError || "시도하지 않음";
    throw new Error(`첨부 저장 실패: Firestore (${firestoreDetail}) / Firebase Storage (${storageDetail}). 관리자 화면의 첨부 연결 진단을 확인해주세요.`);
  }
}

export async function deleteClassroomAttachment(identifier) {
  if (!identifier) return { ok: true };
  if (String(identifier).startsWith("kd_classroom_attachment_")) {
    const result = await writeStorage(String(identifier), null);
    return result?.ok ? { ok: true } : { ok: false, error: result?.error || "대체 첨부파일 삭제 실패" };
  }
  try {
    await deleteObject(storageRef(fileStorage, identifier));
    return { ok: true };
  } catch (error) {
    if (error?.code === "storage/object-not-found") return { ok: true };
    return { ok: false, error: error?.code || error?.message || String(error) };
  }
}

export async function deleteAdmissionPdf(identifier, bucketName = "") {
  if (!identifier) return { ok: true };
  if (String(identifier).startsWith("kd_admission_document_")) {
    try {
      const manifest = await readManifest(String(identifier)).catch(() => null);
      await removeChunkBatch(String(identifier), manifest);
      await deleteDoc(doc(db, COLLECTION, String(identifier)));
      return { ok: true };
    } catch (error) {
      return { ok: false, error: error?.code || error?.message || String(error) };
    }
  }
  try {
    const targetStorage = bucketName ? getAdmissionStorage(bucketName) : getAdmissionStorage(firebaseConfig.storageBucket);
    await deleteObject(storageRef(targetStorage, identifier));
    return { ok: true };
  } catch (error) {
    if (error?.code === "storage/object-not-found") return { ok: true };
    return { ok: false, error: error?.code || error?.message || String(error) };
  }
}

// 로그인 서버(authClient.js)가 같은 Firebase 로그인 상태를 쓰도록 내보냅니다.
export function getFirebaseAuth() { return auth; }
export function resetAnonymousAuth() { anonymousAuthPromise = null; }
// 로그인 전에 권한이 없어 못 읽은 자료가 있으면, 로그인 뒤에는 다시 읽고 저장할 수 있게 표시를 지웁니다.
export function resetReadFailures() { failedReadKeys.clear(); }
// 로그인 뒤 첫 화면을 빨리 띄우려고 나중에 받는 큰 자료: 다 받기 전에는 그 자료를 저장하지 않아요(빈 값으로 덮어쓰기 방지).
const backgroundKeys = new Set();
export function readStorageInBackground(key, fallback) {
  backgroundKeys.add(key);
  return readStorage(key, fallback).finally(() => backgroundKeys.delete(key));
}
