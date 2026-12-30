import { FIRST_YEAR, WORK_YEAR, assertWorkYear, schoolStorageKey, storageScope, schoolYearAt } from "./yearScope.js";
import { schoolArchiveKey } from "./schoolYear.js";
import { initializeApp } from "firebase/app";
import { initializeFirestore, doc, getDoc, setDoc, deleteDoc, runTransaction } from "firebase/firestore";
import { getStorage, ref as storageRef, uploadBytes, uploadBytesResumable, getDownloadURL, deleteObject } from "firebase/storage";
import { getAuth, signInAnonymously } from "firebase/auth";
import { firebaseConfig } from "./firebaseConfig.js";
import { pruneBackups } from "./backupPolicy.js";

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

// 분할 전의 원문 바이트를 검사합니다. 조각 경계나 Base64 표기와 무관하게 서버와 같은 값입니다.
async function sha256Hex(bytes) {
  if (!globalThis.crypto?.subtle) throw new Error("자료 무결성을 확인할 수 없습니다. HTTPS로 다시 접속해 주세요.");
  const hash = await globalThis.crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2, "0")).join("");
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
const BACKUP_SKIP = /^(__|(?:kd_y\d{4}__)?kd_tgw_presence)/;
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

// 자료별 백업 목록을 먼저 읽고 공통 색인은 한 번만 갱신합니다. Firestore 트랜잭션은
// 첫 쓰기 뒤에 추가로 읽을 수 없으므로 묶음에 든 모든 문서의 읽기를 먼저 마칩니다.
async function stageBackups(transaction, rows) {
  const now = Date.now();
  const plans = [];
  for (const row of rows) {
    const { key, previous, backupBeforeRestore: force } = row;
    if (!previous || (!force && BACKUP_SKIP.test(key))) continue;
    if (!force && !previous.chunked && now - (lastBackupAt.get(key) || 0) < BACKUP_INTERVAL_MS) continue;
    const indexDoc = doc(db, COLLECTION, backupIndexId(key));
    const index = backupRows(await transaction.get(indexDoc), key);
    const latest = index.reduce((max, item) => Math.max(max, Date.parse(item.at)), 0);
    if (!force && now - latest < BACKUP_INTERVAL_MS) {
      // 이전 버전의 화면이 같은 묶음을 이미 보관했다면 정리하지 않습니다.
      if (previous.chunked && index.some(i => i.batchId === previous.batchId))
        row.checkpoint = { now: latest, kept: index, removed: [] };
      continue;
    }
    plans.push({row, indexDoc, index});
  }
  if (!plans.length) return;
  const keysDoc = doc(db, COLLECTION, BACKUP_KEYS_DOC);
  const keys = new Set(backupKeys(await transaction.get(keysDoc)));
  const size = keys.size;
  const at = new Date(now).toISOString();
  for (const {row, indexDoc, index} of plans) {
    const { key, previous } = row;
    const id = `__bk__${key}__${newBatchId()}`;
    const entry = { id, at, chunked: !!previous.chunked, bytes: Number(previous.byteLength) || 0, sourceAt: previous.updatedAt || "", sha256: previous.sha256 };
    if (previous.chunked) Object.assign(entry, { batchId: previous.batchId, chunks: Number(previous.chunks) || 0 });
    const { kept, removed } = pruneBackups([entry, ...index], now);
    if (!kept.includes(entry)) throw new Error("백업 시각을 확인할 수 없습니다.");
    const contents = entry.chunked
      ? { batchId: entry.batchId, chunks: entry.chunks, encoding: previous.encoding || "base64-utf8" }
      : { value: previous.value };
    transaction.set(doc(db, COLLECTION, id), { ...contents, backupOf: key, chunked: entry.chunked, byteLength: entry.bytes, sha256: entry.sha256, createdAt: at, sourceAt: entry.sourceAt });
    transaction.set(indexDoc, { value: JSON.stringify(kept), chunked: false, updatedAt: at });
    keys.add(key);
    row.checkpoint = { now, kept, removed };
  }
  if (keys.size !== size) transaction.set(keysDoc, { value: JSON.stringify([...keys].sort()), chunked: false, updatedAt: at });
}

async function finishBackup(key, result) {
  lastBackupAt.set(key, result.now);
  await Promise.all(result.removed.map(async item => {
    await deleteDoc(doc(db, COLLECTION, item.id)).catch(() => null);
    if (item.chunked && !result.kept.some(k => k.batchId === item.batchId)) await removeChunkBatch(key, item);
  }));
}

// 이전 창에서도 실제 한국 시각으로 보관 기한을 판단한다. 공통 자료는 학년도와 무관하다.
function backupInReview(key, year = schoolYearAt()) {
  const sourceYear = storageScope(key)?.year;
  return sourceYear != null && sourceYear < year - 1;
}
function checkBackupRead(key) {
  if (backupInReview(key)) throw new Error("보관 기간이 지난 학년도입니다.");
}

export async function listBackupKeys() {
  await ensureStorageIdentity(); // 보안 규칙: 로그인(익명 또는 계정)한 화면만 자료를 읽고 씁니다
  const snap = await withTimeout(getDoc(doc(db, COLLECTION, BACKUP_KEYS_DOC)), 15000, "백업 목록 읽기");
  const year = schoolYearAt();
  return backupKeys(snap).filter(key => !backupInReview(key, year));
}
export async function listBackups(key) {
  checkBackupRead(key);
  await ensureStorageIdentity(); // 보안 규칙: 로그인(익명 또는 계정)한 화면만 자료를 읽고 씁니다
  const snap = await withTimeout(getDoc(doc(db, COLLECTION, backupIndexId(key))), 15000, "백업 목록 읽기");
  checkBackupRead(key);
  return backupRows(snap, key).sort((a, b) => String(b.at).localeCompare(String(a.at)));
}
export async function readBackup(key, entry) {
  checkBackupRead(key);
  await ensureStorageIdentity(); // 보안 규칙: 로그인(익명 또는 계정)한 화면만 자료를 읽고 씁니다
  const snap = await withTimeout(getDoc(doc(db, COLLECTION, entry.id)), 20000, "백업 읽기");
  if (!snap.exists()) throw new Error("백업 문서를 찾지 못했습니다.");
  const data = snap.data();
  if (data.backupOf !== key) throw new Error("선택한 자료와 백업이 일치하지 않습니다. 목록을 다시 불러오세요.");
  const value = await readStoredJson(key, data, { expected: entry });
  checkBackupRead(key);
  return value;
}
// ── 서버 스냅샷(매일 12:00 · 18:00, 관리자 '지금 찍기') ──
// 목록: [{ id: 'YYYYMMDD-HHmm', at, keys: [{ key, bytes, chunked, chunks, batchId, updatedAt }] }] (최근 것부터)
const snapshotIdPattern = /^\d{8}-\d{4}-\d{5}-[a-f0-9]{12}$/;
async function snapshotIndex() {
  const snap = await withTimeout(getDoc(doc(db, COLLECTION, "__snapindex__v2")), 15000, "스냅샷 목록 읽기");
  const index = snap.data();
  if (index?.sha256 !== undefined && index.sha256 !== await sha256Hex(utf8Bytes(index.value)))
    throw new Error("스냅샷 목록 검증값이 일치하지 않습니다.");
  const list = parseList(snap, "스냅샷 목록", item => snapshotIdPattern.test(item?.id) &&
    Number.isFinite(Date.parse(item.at)) && Number.isSafeInteger(item.count) && item.count > 0);
  if (new Set(list.map(item => item.id)).size !== list.length) throw new Error("스냅샷 회차가 중복되었습니다.");
  return list;
}
async function snapshotManifest(item) {
  const meta = await withTimeout(getDoc(doc(db, COLLECTION, `__snapmeta__${item.id}`)), 15000, "스냅샷 자료 목록 읽기");
  if (!meta.exists()) throw new Error("스냅샷 자료 개수가 일치하지 않습니다.");
  if (item.manifestSha256 !== undefined && item.manifestSha256 !== await sha256Hex(utf8Bytes(meta.data().value)))
    throw new Error("스냅샷 자료 목록 검증값이 일치하지 않습니다.");
  const keys = parseList(meta, "스냅샷 자료 목록", k => typeof k?.key === "string" && !!k.key);
  if (keys.length !== item.count) throw new Error("스냅샷 자료 개수가 일치하지 않습니다.");
  if (new Set(keys.map(k => k.key)).size !== keys.length) throw new Error("스냅샷에 같은 자료가 중복되었습니다.");
  if (keys.some(k => k.key.includes("/") || k.key.startsWith("__") || k.key.includes("__chunk__") ||
      !Number.isSafeInteger(k.chunks) || k.chunks < 0 || k.chunks > 4096 ||
      (k.chunked != null && k.chunked !== (k.chunks > 0)) ||
      (k.chunks > 0 && (typeof k.batchId !== "string" || !/^[\w-]+$/.test(k.batchId))) ||
      (k.sha256 !== undefined && !/^[a-f0-9]{64}$/.test(k.sha256))))
    throw new Error("스냅샷 자료 목록 형식을 확인할 수 없습니다.");
  return keys;
}
const inReview = item => schoolYearAt(Date.parse(item.at)) < WORK_YEAR - 1;
export async function listSnapshots() {
  assertWorkYear();
  await ensureStorageIdentity();
  const list = (await snapshotIndex()).filter(item => !inReview(item));
  return Promise.all(list.sort((a, b) => b.id.localeCompare(a.id)).map(async item =>
    ({...item,keys:await snapshotManifest(item)})));
}
// 다른 회차의 목록에 문제가 있어도 직전 학년도 마지막 자료의 대조와 내려받기는 유지한다.
export async function readPriorSnapshotIndex() {
  assertWorkYear();
  await ensureStorageIdentity();
  const year = WORK_YEAR - 1;
  if (year < FIRST_YEAR) return null;
  const latest = (await snapshotIndex()).filter(item => schoolYearAt(Date.parse(item.at)) === year)
    .sort((a,b) => b.id.localeCompare(a.id))[0];
  if (!latest) return null;
  const keys = (await snapshotManifest(latest)).filter(meta => schoolArchiveKey(meta.key,year));
  assertWorkYear();
  return {...latest,keys};
}
const snapDocId = (snapId, key) => `__snap__${snapId}__${key}`;
export async function readSnapshotValue(snapId, meta, checks = new Map()) {
  await ensureStorageIdentity();
  assertWorkYear();
  const key = meta.key;
  checkBackupRead(key);
  // 현재 형식의 회차는 복원 직전에도 등록 여부와 목록을 검증한다. 확인 결과는 이번 선택에만 공유한다.
  let record;
  if (snapshotIdPattern.test(snapId)) {
    if (!checks.has(snapId)) {
      const item = (await snapshotIndex()).find(r => r.id === snapId);
      if (!item) throw new Error("해당 스냅샷이 보관 목록에서 사라졌습니다.");
      const keys = await snapshotManifest(item);
      checks.set(snapId,{item, keys:new Map(keys.map(k => [k.key,k]))});
    }
    record = checks.get(snapId);
    if (inReview(record.item)) throw new Error("보관 기간이 지난 스냅샷입니다.");
    const selected = record.keys.get(key);
    if (!selected || Object.keys(meta).some(field => meta[field] !== selected[field]))
      throw new Error("선택한 스냅샷 자료 목록이 변경됐습니다. 목록을 다시 불러오세요.");
    meta = selected;
  }
  const snap = await withTimeout(getDoc(doc(db, COLLECTION, snapDocId(snapId, key))), 20000, "스냅샷 읽기");
  if (!snap.exists()) throw new Error(`스냅샷에 ${key} 자료가 없어요.`);
  const data = snap.data();
  if (record?.item.manifestSha256 && (data.snapAt !== record.item.at || !data.sha256))
    throw new Error("스냅샷의 보관 시각 또는 검증값을 확인할 수 없습니다.");
  if (data.snapOf !== key || (meta.updatedAt && meta.updatedAt !== data.updatedAt)) throw new Error("선택한 자료와 백업이 일치하지 않습니다. 목록을 다시 불러오세요.");
  const value = await readStoredJson(key, data, { expected: meta, snapId });
  assertWorkYear();
  return value;
}
// 스냅샷 내용으로 되돌리기(지금 내용은 저장 과정에서 자동 백업으로 남아요)
// 색인의 이름은 이미 물리 키다. 예전 명단을 새 연도의 논리 이름으로 다시 해석하지 않는다.
function checkRestoreYear(key) {
  assertWorkYear();
  const scope = storageScope(key);
  if (!scope || scope.year !== null && scope.year !== WORK_YEAR) throw new Error("다른 학년도 자료는 복원할 수 없습니다.");
}
export async function restoreSnapshotKey(snapId, meta) {
  checkRestoreYear(meta.key);
  const value = await readSnapshotValue(snapId, meta);
  return updateStorage(meta.key, undefined, () => value, { requireLoaded: true, backupBeforeRestore: true });
}
// 되돌리기: 백업 내용을 다시 저장합니다(지금 내용은 그 저장 과정에서 또 백업됨).
export async function restoreBackup(key, entry) {
  checkRestoreYear(key);
  await ensureStorageIdentity(); // 보안 규칙: 로그인(익명 또는 계정)한 화면만 자료를 읽고 씁니다
  const value = await readBackup(key, entry);
  return updateStorage(key, undefined, () => value, { requireLoaded: true, backupBeforeRestore: true });
}

const failedReadKeys = new Set();

// 불러오기 기록(자료 이름·크기·걸린 시간만, 내용 없음): 로그인 속도 점검용 — 개발자 도구에서 window.__kdLoadStats
function noteLoad(key, started, data) {
  try { (window.__kdLoadStats ||= {})[key] = { bytes: Number(data?.byteLength) || (typeof data?.value === "string" ? data.value.length : 0), chunks: Number(data?.chunks) || 0, ms: Math.round(performance.now() - started) }; } catch { /* 기록은 편의 기능 */ }
}
// 원본과 복원본 모두 저장 당시 크기와 조각 소속을 먼저 확인합니다. 누락된 값이 우연히
// 올바른 JSON이 되거나 잘린 UTF-8 문자가 대체 문자로 바뀌어 저장되는 것을 방지합니다.
async function readStoredJson(key, data, { expected, snapId, prepareBackup = false } = {}) {
  if (data.binary || (data.chunked != null && typeof data.chunked !== "boolean")
      || (expected?.chunked != null && expected.chunked !== !!data.chunked))
    throw new Error("자료의 저장 방식이 일치하지 않습니다.");
  const verify = async bytes => {
    // 예전 백업은 원본 크기가 없을 때 0으로 기록했습니다.
    for (const n of [data.byteLength, expected?.bytes]) {
      if (n != null && n !== 0 && n !== bytes.length) throw new Error("자료의 저장 크기가 일치하지 않습니다.");
    }
    if (expected?.sha256 !== undefined && data.sha256 !== expected.sha256) throw new Error("백업 목록과 자료의 검증값이 일치하지 않습니다.");
    if (data.sha256 !== undefined) {
      if (data.sha256 !== await sha256Hex(bytes)) throw new Error("저장된 자료의 검증값과 내용이 일치하지 않습니다.");
    } else if (prepareBackup) {
      // 구버전 원본은 수정하지 않고 복원 직전 사본에 넣을 값을 계산합니다.
      data.sha256 = await sha256Hex(bytes);
      data.byteLength = bytes.length;
    }
  };
  if (!data.chunked) {
    if (typeof data.value !== "string") throw new Error("저장 데이터 형식을 확인할 수 없습니다.");
    await verify(utf8Bytes(data.value));
    return JSON.parse(data.value);
  }
  const count = data.chunks;
  if (!Number.isSafeInteger(count) || count < 1 || count > 4096 || typeof data.batchId !== "string" || !/^[\w-]+$/.test(data.batchId)
      || (data.encoding && data.encoding !== "base64-utf8") || (expected?.batchId && data.batchId !== expected.batchId)
      || (expected?.chunks && count !== expected.chunks)) throw new Error("자료 조각 목록이 일치하지 않습니다.");
  const snaps = await withTimeout(Promise.all(Array.from({ length: count }, (_, index) => {
    const id = chunkDocumentId(key, data.batchId, index);
    return getDoc(doc(db, COLLECTION, snapId ? snapDocId(snapId, id) : id));
  })), Math.max(expected ? 60000 : 30000, count * 7000), "자료 조각 읽기");
  const parts = snaps.map((snap, index) => {
    if (!snap.exists()) throw Object.assign(new Error(`자료 조각 ${index + 1}/${count} 누락`), { chunkMissing: true });
    const part = snap.data();
    if (!part?.data || typeof part.data !== "string" || part.binary || (part.index != null && part.index !== index)
        || (part.batchId != null && part.batchId !== data.batchId) || (part.key != null && part.key !== key))
      throw new Error("자료 조각 소속이 일치하지 않습니다.");
    const bytes = base64ToBytes(part.data);
    if (expected && bytesToBase64(bytes) !== part.data) throw new Error("백업 조각 형식이 올바르지 않습니다.");
    return bytes;
  });
  const size = parts.reduce((sum, bytes) => sum + bytes.length, 0);
  const merged = new Uint8Array(size);
  let offset = 0;
  parts.forEach(bytes => { merged.set(bytes, offset); offset += bytes.length; });
  await verify(merged);
  return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(merged));
}
const CHUNK_READ_TRIES = 3;

// 새 학년도에 미리 등록한 일정을 대조할 때만 씁니다. 조회 키나 학년도는 외부에서 받지 않습니다.
export async function readPriorCalendar() {
  if (WORK_YEAR <= FIRST_YEAR) return null;
  assertWorkYear();
  await ensureStorageIdentity();
  const key = schoolStorageKey("kd_academic_calendar", WORK_YEAR - 1);
  const data = await readManifest(key);
  if (!data) return null;
  const calendar = await readStoredJson(key, data);
  const isDate = value => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)
    && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().startsWith(value);
  if (!calendar || typeof calendar !== "object" || Array.isArray(calendar)
    || [calendar.sem1Start, calendar.sem2Start].some(v => v != null && v !== "" && !isDate(v))
    || (calendar.events !== undefined && (!Array.isArray(calendar.events) || calendar.events.some(event =>
      !isDate(event?.date) || typeof event?.label !== "string" || !event.label.trim()
      || (event.endDate != null && event.endDate !== "" && (!isDate(event.endDate) || event.endDate < event.date))))))
    throw new Error("지난 학년도 학사일정의 날짜와 행사명을 확인해 주세요.");
  assertWorkYear();
  return calendar;
}

// 확인된 서버 변경만 전달합니다. 큰 자료를 읽는 동안 다음 버전이 오면 앞선 응답은 폐기합니다.
export function watchStorage(key, fallback, onData, onError = () => {}) {
  const target = schoolStorageKey(key);
  let stopped = false, cancel, version = 0;
  const report = error => { if (!stopped) onError(error); };
  Promise.all([ensureStorageIdentity(), import("firebase/firestore")]).then(([, { onSnapshot }]) => {
    if (stopped) return;
    cancel = onSnapshot(doc(db, COLLECTION, target), { includeMetadataChanges: true }, async snap => {
      if (stopped || snap.metadata.fromCache || snap.metadata.hasPendingWrites) return;
      const reading = ++version;
      try {
        const value = snap.exists() ? await readStoredJson(target, snap.data()) : fallback;
        if (stopped || version !== reading) return;
        assertWorkYear();
        failedReadKeys.delete(target);
        onData(value);
      } catch (error) {
        if (reading === version) report(error);
      }
    }, report);
  }).catch(report);
  return () => { stopped = true; cancel?.(); };
}

export async function readStorage(key, fallback, options = {}) {
  // 표시용 재조회는 편집 화면의 첫 로드 실패에 따른 저장 차단을 해제하지 않는다.
  key = schoolStorageKey(key);
  const started = typeof performance !== "undefined" ? performance.now() : 0;
  await ensureStorageIdentity(); // 보안 규칙: 로그인(익명 또는 계정)한 화면만 자료를 읽고 씁니다
  try {
    for (let attempt = 1; ; attempt += 1) {
      const data = await readManifest(key);
      if (!data) { if (!options.displayOnly) failedReadKeys.delete(key); return fallback; }
      try {
        const value = await readStoredJson(key, data);
        if (!options.displayOnly) failedReadKeys.delete(key);
        noteLoad(key, started, data);
        return value;
      } catch (error) {
        // 읽는 사이 다른 화면이 새로 저장한 경우: 새 목록으로 다시 읽어요
        if (!error?.chunkMissing || attempt >= CHUNK_READ_TRIES) throw error;
      }
    }
  } catch (error) {
    console.error("storage read failed", key, error);
    if (!options.displayOnly) failedReadKeys.add(key);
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
const RECENT_WRITE_LIMIT = 16;
const newBatchId = () => globalThis.crypto?.randomUUID?.().replaceAll("-", "") || `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 14)}`;

// 전체 교체, 최신본 병합, 묶음 저장 모두 이 경로로 확정합니다. 큰 자료는 새 묶음으로
// 미리 올립니다. 기존 자료와 백업 색인은 마지막 트랜잭션이 성공할 때만 함께 바뀝니다.
async function commitChanges(changes) {
  if (new Set(changes.map(c => c.key)).size !== changes.length) throw new Error("저장할 자료가 중복되었습니다.");
  await ensureStorageIdentity();
  const batches = [];
  const writeId = newBatchId();
  let submitted;
  const attempt = () => runTransaction(db, async transaction => {
    assertWorkYear();
    const rows = await Promise.all(changes.map(async change => {
      const { key, requireLoaded } = change;
      const blocked = requireLoaded && blockedReason(key);
      if (blocked) throw new Error(blocked);
      const target = doc(db, COLLECTION, key);
      const snap = await transaction.get(target);
      return { ...change, target, previous: snap.exists() ? snap.data() : null };
    }));
    // 승인 응답만 사라져 SDK가 같은 요청을 다시 보내는 경우 누적 연산을 중복 실행하지 않습니다.
    // 재시도 전에 다른 창에서 먼저 저장한 경우도 최근 요청 ID로 확인한다.
    if (submitted && rows.some(({previous}) => previous?.writeId === writeId ||
        (Array.isArray(previous?.recentWrites) && previous.recentWrites.includes(writeId)))) {
      if (submitted.some((r, i) => (r.manifest || r.previous)?.writeId !== rows[i].previous?.writeId))
        throw new Error("저장 직후 다른 변경이 발생했습니다. 최신 자료를 확인해 주세요.");
      return submitted;
    }
    // 학년별 대입 자료는 하나의 최신 목록에서 전체본과 학년별 사본을 함께 만든다.
    // 트랜잭션 재시도 때마다 새로 읽어 다른 화면의 변경분을 포함한다.
    const group = new Map();
    for (const row of rows) if (row.withGroup) {
      group.set(row.key, row.previous ? await readStoredJson(row.key, row.previous, {prepareBackup:true}) : row.fallback);
    }
    for (const [i, row] of rows.entries()) {
      const { key, previous, fallback, updater, replace } = row;
      if (replace) {
        const original = changes[i].original;
        if (original === undefined) changes[i].original = previous;
        else if (original?.batchId !== previous?.batchId || original?.updatedAt !== previous?.updatedAt || original?.value !== previous?.value)
          throw new Error("저장 중 다른 화면에서 자료를 수정했습니다. 최신 자료를 확인하고 다시 저장해 주세요.");
      }
      const current = row.withGroup ? group.get(key) : previous ? await readStoredJson(key, previous, {prepareBackup:true}) : fallback;
      const value = row.value = row.withGroup ? updater(current, group) : updater(current);
      if (row.grouped && value === undefined) throw new Error("묶음 안에 저장할 값이 없는 자료가 있습니다.");
      if (!replace && value === current) continue;
      const serialized = JSON.stringify(value);
      if (typeof serialized !== "string" || typeof value?.then === "function") throw new Error("저장할 자료의 형식을 확인할 수 없습니다.");
      const bytes = utf8Bytes(serialized);
      if (bytes.length <= DIRECT_VALUE_LIMIT_BYTES) {
        row.manifest = { value: serialized, chunked: false, byteLength: bytes.length, updatedAt: new Date().toISOString() };
      } else {
        row.batch = { key, chunked: true, batchId: newBatchId(), chunks: Math.ceil(bytes.length / CHUNK_RAW_BYTES) };
        batches.push(row.batch);
        row.manifest = await writeChunkBatch(key, bytes, row.batch.batchId);
      }
      row.manifest.sha256 = await sha256Hex(bytes);
      row.manifest.writeId = writeId;
      if (previous?.writeId) {
        const recent = Array.isArray(previous.recentWrites) ? previous.recentWrites : [];
        row.manifest.recentWrites = [previous.writeId, ...recent].slice(0, RECENT_WRITE_LIMIT);
      }
    }
    const changed = rows.filter(row => row.manifest);
    await stageBackups(transaction, changed);
    assertWorkYear();
    for (const row of rows) {
      const blocked = row.requireLoaded && blockedReason(row.key);
      if (blocked) throw new Error(blocked);
    }
    for (const row of changed) transaction.set(row.target, row.manifest);
    for (const row of changed) if (row.batch) row.batch.submitted = true;
    submitted = rows;
    return rows;
  });
  try {
    let rows;
    for (let tries = 1; !rows; tries += 1) {
      try { rows = await attempt(); } catch (error) { if (!error?.chunkMissing || tries >= CHUNK_READ_TRIES) throw error; }
    }
    // 확정한 뒤, 새 원본이나 백업이 참조하지 않는 묶음만 정리합니다.
    Promise.allSettled(rows.map(async ({ key, manifest, previous, checkpoint }) => {
      if (checkpoint) await finishBackup(key, checkpoint);
      else if (manifest && previous?.chunked) await removeChunkBatch(key, previous);
      const active = manifest || previous;
      const unused = batches.filter(b => b.key === key && b.batchId !== active?.batchId);
      if (!unused.length) return;
      const kept = await listBackups(key);
      await Promise.all(unused.filter(b => !kept.some(k => k.batchId === b.batchId)).map(b => removeChunkBatch(key, b)));
    }));
    return rows;
  } catch (error) {
    // 응답이 끊긴 사이 실제로 확정되어 다른 창의 복원 직전본이 되었을 수도 있습니다.
    // 현재 원본만 보고 지우지 않고, 확정 요청을 보내지 않은 묶음만 정리합니다.
    Promise.allSettled(batches.filter(b => !b.submitted).map(b => removeChunkBatch(b.key, b)));
    throw error;
  }
}

// 공통 저장 알림. 자동 접속 기록은 표시하지 않는다.
const QUIET_SAVE = /^(__|(?:kd_y\d{4}__)?kd_tgw_presence)/;
let saveSequence = 0;
function announceSave(key, state, error, requestId) {
  if (typeof window === "undefined" || QUIET_SAVE.test(String(key || ""))) return;
  try { window.dispatchEvent(new CustomEvent("kd:save", { detail: { key: String(key), state, error, requestId } })); } catch { /* 알림 실패는 저장과 무관 */ }
}
async function withSaveSignals(keys, run) {
  const requestId = ++saveSequence;
  for (const key of keys) announceSave(key, "start", "", requestId);
  let result;
  try {
    assertWorkYear();
    result = await run(keys.map(key => schoolStorageKey(key)));
  } catch (error) {
    result = { ok: false, error: error?.message || "저장할 수 없습니다." };
  }
  for (const key of keys) announceSave(key, result.ok ? "ok" : "error", result.error || "", requestId);
  return result;
}
export const writeStorage = (key, value) => withSaveSignals([key], async ([target]) => {
  const [{manifest}] = await commitChanges([{ key:target, replace:true, requireLoaded:true, updater:() => value }]);
  return { ok:true, mode:manifest.chunked ? "chunked" : "direct", bytes:manifest.byteLength,
    ...(manifest.chunked && {chunks:manifest.chunks}) };
});
export const updateStorage = (key, fallback, updater, options = {}) => withSaveSignals([key], async ([target]) => {
  if (options.backupBeforeRestore) checkRestoreYear(key);
  const [row] = await commitChanges([{ key:target, fallback, updater, requireLoaded:options.requireLoaded, backupBeforeRestore:options.backupBeforeRestore }]);
  return { ok:true, changed:!!row.manifest, value:row.value };
});
export async function updateStorageGroup(changes, { requireLoaded = true, backupBeforeRestore = false } = {}) {
  if (!Array.isArray(changes) || !changes.length || changes.some(c => typeof c?.updater !== "function"))
    return { ok:false, error:"저장할 자료 목록을 확인해 주세요." };
  return withSaveSignals(changes.map(c => c.key), async keys => {
    for (const c of changes) if (c.backupBeforeRestore ?? backupBeforeRestore) checkRestoreYear(c.key);
    const rows = await commitChanges(changes.map((c, i) => ({
      key:keys[i], fallback:c.fallback, updater:c.updater, grouped:true, withGroup:c.withGroup,
      requireLoaded:c.requireLoaded ?? requireLoaded, backupBeforeRestore:c.backupBeforeRestore ?? backupBeforeRestore,
    })));
    return { ok:true, values:rows.map(row => row.value) };
  });
}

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
  if (!bytes.length || bytes.length !== file.size) throw new Error("첨부파일 크기를 확인해 주세요.");
  assertWorkYear();
  const batchId = newBatchId();
  let submitted = false, cancelled = false;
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
    const manifest = {
      binary: true,
      chunked: true,
      encoding: "base64-binary",
      sha256: await sha256Hex(bytes),
      chunks: chunks.length,
      batchId,
      byteLength: bytes.length,
      fileName: file.name || "document.pdf",
      size: file.size || bytes.length,
      contentType: metadata.contentType || attachmentContentType(file),
      metadata,
      updatedAt: new Date().toISOString(),
    };
    // 파일 키는 업로드마다 새로 발급합니다. 이미 존재하는 키는 교체하지 않습니다.
    await withTimeout(runTransaction(db, async tx => {
      const ref = doc(db, COLLECTION, key);
      if ((await tx.get(ref)).exists()) throw new Error("같은 파일 키가 존재합니다. 다시 저장해 주세요.");
      if (cancelled) throw new Error("파일 저장이 취소되었습니다.");
      assertWorkYear();
      tx.set(ref, manifest);
      submitted = true;
    }), 30000, "파일 목록 저장");
    return { ok: true, chunks: chunks.length, bytes: bytes.length };
  } catch (error) {
    cancelled = true;
    if (!submitted) await removeChunkBatch(key, { chunked: true, batchId, chunks: chunks.length }).catch(() => null);
    throw error;
  }
}

function verifyBinaryManifest(manifest) {
  if (!manifest?.binary || !manifest.chunked || typeof manifest.batchId !== "string" || !/^[\w-]+$/.test(manifest.batchId)
      || !Number.isSafeInteger(manifest.chunks) || manifest.chunks < 1 || manifest.chunks > 4096
      || (manifest.encoding && manifest.encoding !== "base64-binary")) {
    throw new Error("저장된 파일 정보를 확인할 수 없습니다.");
  }
}

// 먼저 목록을 원자적으로 삭제한다. 삭제가 확정되지 않으면 원본 조각을 건드리지 않는다.
async function deleteBinaryAttachment(key) {
  try {
    assertWorkYear();
    await ensureStorageIdentity();
    const target = doc(db, COLLECTION, key);
    let initial;
    const removed = await runTransaction(db, async tx => {
      const snap = await tx.get(target);
      if (!snap.exists()) return null;
      const manifest = snap.data();
      verifyBinaryManifest(manifest);
      if (initial && initial !== manifest.batchId) throw new Error("삭제 중 첨부 원본이 변경되었습니다.");
      initial = manifest.batchId;
      assertWorkYear();
      tx.delete(target);
      return manifest;
    });
    if (removed) await removeChunkBatch(key, removed);
    return { ok:true };
  } catch (error) { return { ok:false, error:error?.code || error?.message || String(error) }; }
}

async function readBinaryAttachment(key) {
  const manifest = await readManifest(key);
  verifyBinaryManifest(manifest);
  const chunkCount = manifest.chunks;
  const snaps = await withTimeout(Promise.all(Array.from({ length: chunkCount }, (_, index) => (
    getDoc(doc(db, COLLECTION, chunkDocumentId(key, manifest.batchId, index)))
  ))), Math.max(30000, chunkCount * 7000), "저장 파일 읽기");
  const parts = snaps.map((snap, index) => {
    if (!snap.exists()) throw new Error(`저장 파일 ${index + 1}/${chunkCount} 누락`);
    const part = snap.data();
    if (!part?.data || typeof part.data !== "string" || (part.binary != null && part.binary !== true)
        || (part.key != null && part.key !== key) || (part.index != null && part.index !== index)
        || (part.batchId != null && part.batchId !== manifest.batchId)) throw new Error("저장 파일 조각 소속이 일치하지 않습니다.");
    return base64ToBytes(part.data);
  });
  const totalLength = parts.reduce((sum, bytes) => sum + bytes.length, 0);
  const merged = new Uint8Array(totalLength);
  let offset = 0;
  parts.forEach(bytes => { merged.set(bytes, offset); offset += bytes.length; });
  if ([manifest.byteLength, manifest.size].some(n => n != null && n !== totalLength)) throw new Error("저장 파일 크기가 일치하지 않습니다.");
  if (manifest.sha256 !== undefined && manifest.sha256 !== await sha256Hex(merged)) throw new Error("저장 파일 검증값이 일치하지 않습니다.");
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
// 일부 조각을 읽지 못해도 저장 시 기록한 전체 파일의 검증값으로 동일한 재업로드인지 확인할 수 있다.
export async function verifyVolunteerPdfCopy(dataKey,file) {
  if (!String(dataKey || "").startsWith("kd_volunteer_pdf_") || !file?.size || file.size>30*1024*1024) return false;
  await ensureStorageIdentity();
  const manifest=await readManifest(dataKey);
  if (!manifest?.binary || !manifest.sha256 || manifest.byteLength!==file.size) return false;
  return manifest.sha256===await sha256Hex(new Uint8Array(await file.arrayBuffer()));
}
export async function readVolunteerPdf(dataKey) {
  await ensureStorageIdentity();
  return readBinaryAttachment(dataKey);
}
// 저장된 확인서 PDF 원본 지우기(나눠 저장한 조각까지)
export async function deleteVolunteerPdf(dataKey) {
  if (!String(dataKey || "").startsWith("kd_volunteer_pdf_")) return { ok: false, error: "봉사 확인서 파일이 아니에요." };
  return deleteBinaryAttachment(String(dataKey));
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
    assertWorkYear();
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
    return deleteBinaryAttachment(String(identifier));
  }
  try {
    assertWorkYear();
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
const backgroundKeys = new Map();
export function readStorageInBackground(key, fallback) {
  key = schoolStorageKey(key);
  backgroundKeys.set(key, (backgroundKeys.get(key) || 0) + 1);
  return readStorage(key, fallback).finally(() => {
    const left = backgroundKeys.get(key) - 1;
    if (left) backgroundKeys.set(key,left);
    else backgroundKeys.delete(key);
  });
}
