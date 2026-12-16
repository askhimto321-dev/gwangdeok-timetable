// 홈페이지 자료 전체 스냅샷(서버가 정해진 시각에 찍는 복사본)
// - 원본(kd_timetable_kv)의 자료 문서와 그 분할 조각을 '__snap__<시각>__<키>' 이름으로 그대로 복사해요.
// - 계정 원본(kd_accounts)은 비밀번호 암호가 있어 빼요(스냅샷 문서는 화면에서 읽을 수 있으므로).
// - 자동 백업(__bk__), 그 목록, 다른 스냅샷은 복사하지 않아요.
// - 봉사활동 확인서 원본 조각 그림(kd_volunteer_img_)·PDF 원본(kd_volunteer_pdf_)은 커서 빼요(확인서 기록 자체는 들어가요).
// - 목록(__snapindex__v2)에 스냅샷마다 자료 이름·크기를 적고, 오래된 스냅샷은 지워요(최근 KEEP개).
import { randomUUID } from "node:crypto";
import { FieldPath } from "firebase-admin/firestore";
export const SNAP_KEEP = 28; // 하루 2번 × 14일
export const snapDocId = (snapId, key) => `__snap__${snapId}__${key}`;
const chunkId = (key, batchId, index) => `${key}__chunk__${batchId}__${String(index).padStart(4, "0")}`;

// 스냅샷 이름: 한국 시각 'YYYYMMDD-HHmm'
export function snapIdOf(date = new Date()) {
  const k = new Date(date.getTime() + 9 * 3600 * 1000);
  const p = n => String(n).padStart(2, "0");
  return `${k.getUTCFullYear()}${p(k.getUTCMonth() + 1)}${p(k.getUTCDate())}-${p(k.getUTCHours())}${p(k.getUTCMinutes())}`;
}

// 복사할 자료 고르기(순수 함수: 테스트용). docs: [{ id, data }]
export const isPrivateKey = id => /^kd_accounts(__chunk__|$)/.test(id);
export const isBulkKey = id => /^kd_volunteer_(img|pdf)_/.test(id);
export function planSnapshot(docs = [], { projected = false } = {}) {
  const byId = new Map(docs.map(d => [d.id, d.data]));
  const out = [];
  docs.forEach(({ id, data }) => {
    if (!data || id.startsWith("__") || id.includes("__chunk__") || isPrivateKey(id) || isBulkKey(id)) return;
    if (!data.chunked && typeof data.value !== "string") return;
    const chunks = [];
    if (data.chunked) {
      if (typeof data.batchId !== "string" || !data.batchId || !Number.isSafeInteger(data.chunks) || data.chunks < 1) return;
      for (let i = 0; i < (Number(data.chunks) || 0); i += 1) {
        const cid = chunkId(id, data.batchId, i);
        const part = byId.get(cid);
        if (!part || (!projected && (!part.data || typeof part.data !== "string"))) return;
        if ((part.key != null && part.key !== id) || (part.index != null && part.index !== i)
          || (part.batchId != null && part.batchId !== data.batchId)) return;
        chunks.push({ id: cid, data: part });
      }
    }
    out.push({ key: id, data, chunks });
  });
  return out;
}

// 오래된 스냅샷 고르기
export function pruneSnapshots(index = [], keep = SNAP_KEEP) {
  const sorted = [...index].sort((a, b) => String(b.id).localeCompare(String(a.id)));
  return { kept: sorted.slice(0, keep), removed: sorted.slice(keep) };
}

// 한 회차의 자료 목록을 별도 문서로 두어 28회 누적 시의 문서 크기를 제한합니다.
const manifestId = id => `__snapmeta__${id}`;
const validId = id => /^\d{8}-\d{4}-\d{5}-[a-f0-9]{12}$/.test(id);
export function snapshotIndex(snap) {
  if (!snap.exists) return [];
  const rows = JSON.parse(snap.data().value);
  if (!Array.isArray(rows) || !rows.every(r => validId(r?.id) && Number.isFinite(Date.parse(r.at))
    && Number.isSafeInteger(r.count) && r.count > 0)) {
    throw new Error("스냅샷 목록 형식 오류");
  }
  return rows;
}

// '_' 다음 문자는 U+0060입니다. 접두어 끝의 '_'만 올리면 한글을 비롯한
// 모든 접미어가 제외되고 경계 바로 다음의 문서는 유지됩니다.
function readSourceRanges(col) {
  const id = FieldPath.documentId();
  // 이전 버전을 위한 조각도 원본과 같은 범위에 있습니다. 이 단계에서는
  // 대용량 data를 빼고 일반 자료와 분할 목록, 첨부 파일의 메타데이터만 읽습니다.
  const read = query => query.select("value", "chunked", "chunks", "encoding", "batchId", "byteLength",
    "updatedAt", "binary", "fileName", "size", "contentType", "metadata", "key", "index").get();
  return Promise.all([
    read(col.where(id, "<", "__")),
    read(col.where(id, ">=", "_\u0060").where(id, "<", "kd_accounts")),
    // 계정 원본과 그 조각만 뺍니다. kd_accounts_public 같은 다른 자료는 보존합니다.
    read(col.where(id, ">", "kd_accounts").where(id, "<", "kd_accounts__chunk__")),
    read(col.where(id, ">=", "kd_accounts__chunk_\u0060").where(id, "<", "kd_volunteer_img_")),
    read(col.where(id, ">=", "kd_volunteer_img\u0060").where(id, "<", "kd_volunteer_pdf_")),
    read(col.where(id, ">=", "kd_volunteer_pdf\u0060")),
  ]);
}

// close()는 개별 작업 실패를 전달하지 않으므로 모든 쓰기의 결과를 검사합니다.
async function flush(writer, tasks) {
  const results = Promise.allSettled(tasks);
  await writer.close();
  if ((await results).some(r => r.status === "rejected")) throw new Error("스냅샷 문서 처리 실패");
}

// 원본 조각은 최대 8개씩 세 묶음만 메모리에 유지합니다. 한 묶음의 쓰기까지
// 끝나야 다음 묶음을 읽고, 실패하면 진행 중인 나머지 작업이 끝난 뒤 중단합니다.
const BATCH = 8;
async function inBatches(items, processBatch) {
  let cursor = 0, error;
  async function worker() {
    while (!error && cursor < items.length) {
      const batch = items.slice(cursor, cursor + BATCH);
      cursor += BATCH;
      try { await processBatch(batch); } catch (err) { error = err; }
    }
  }
  await Promise.all([worker(), worker(), worker()]);
  if (error) throw error;
}

async function copySnapshot(db, col, plan, snapId, at, onProgress) {
  const parts = plan.flatMap(row => row.chunks.map(({ id }, index) => ({ id, index, row })));
  const sizes = new Map();
  const attempted = [];
  async function write(batch) {
    const writer = db.bulkWriter();
    await flush(writer, batch.map(({ id, data }) => {
      const ref = col.doc(snapDocId(snapId, id));
      attempted.push(ref);
      return writer.set(ref, data);
    }));
  }
  try {
    await inBatches(parts, async batch => {
      const docs = await db.getAll(...batch.map(item => col.doc(item.id)));
      const found = new Map(docs.filter(d => d.exists).map(d => [d.id, d.data()]));
      await write(batch.map(({ id, index, row }) => {
        const part = found.get(id);
        if (typeof part?.data !== "string" || part.data.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(part.data)
          || (part.key != null && part.key !== row.key) || (part.index != null && part.index !== index)
          || (part.batchId != null && part.batchId !== row.data.batchId)) throw new Error("스냅샷 자료 조각 확인 실패");
        const size = sizes.get(row) || { count: 0, bytes: 0 };
        size.count++;
        size.bytes += Buffer.byteLength(part.data, "base64");
        if (size.count === row.chunks.length && row.data.byteLength != null && size.bytes !== row.data.byteLength)
          throw new Error("스냅샷 자료 조각 크기 불일치");
        sizes.set(row, size);
        return { id, data: part };
      }));
    });
    await inBatches(plan, batch => write(batch.map(({ key, data }) => ({
      id: key, data: { ...data, snapOf: key, snapAt: at },
    }))));
    await onProgress?.("indexing");
  } catch (err) {
    // 색인 트랜잭션 전, 이 회차에서 시도한 문서만 지웁니다. 커밋 응답이
    // 유실된 경우에는 유효한 사본일 수 있으므로 트랜잭션 후에는 지우지 않습니다.
    await inBatches(attempted, refs => {
      const writer = db.bulkWriter();
      return flush(writer, refs.map(ref => writer.delete(ref)));
    }).catch(() => console.warn("snapshot partial cleanup pending", snapId));
    throw err;
  }
}

export async function runSnapshot(db, { collection = "kd_timetable_kv", now = new Date(), scheduled = false, onProgress } = {}) {
  const col = db.collection(collection);
  const indexRef = col.doc("__snapindex__v2");
  await onProgress?.("reading");
  snapshotIndex(await indexRef.get());
  const ranges = await readSourceRanges(col);
  const docs = ranges.flatMap(part => part.docs.map(d => ({ id: d.id, data: d.data() })));
  const plan = planSnapshot(docs, { projected: true });
  const expected = docs.filter(d => !d.id.includes("__chunk__") && !isPrivateKey(d.id) && !isBulkKey(d.id)
    && (d.data?.chunked || typeof d.data?.value === "string"));
  if (!plan.length || plan.length !== expected.length) throw new Error("스냅샷 대상이 비었거나 일부 자료 조각이 없습니다.");
  const at = now.toISOString();
  // 같은 분에 수동 요청과 예약 작업이 겹쳐도 저장 중인 복사본이 섞이지 않습니다.
  const snapId = `${snapIdOf(now)}-${at.slice(17, 23).replace(".", "")}-${randomUUID().replaceAll("-", "").slice(0, 12)}`;
  const keys = [];
  plan.forEach(({ key, data, chunks }) => {
    if (!data.chunked) {
      // JSON 구문 오류에 포함될 수 있는 원본 내용은 로그에 남기지 않습니다.
      try { JSON.parse(data.value); } catch { throw new Error("스냅샷 원본 자료 형식 오류"); }
    }
    keys.push({ key, bytes: Number(data.byteLength) || (typeof data.value === "string" ? Buffer.byteLength(data.value) : 0), chunked: !!data.chunked, chunks: chunks.length, batchId: data.batchId || "", updatedAt: data.updatedAt || "" });
  });
  await onProgress?.("copying");
  await copySnapshot(db, col, plan, snapId, at, onProgress);
  const removed = await db.runTransaction(async tx => {
    const list = snapshotIndex(await tx.get(indexRef));
    const next = pruneSnapshots([{ id: snapId, at, scheduled, count: keys.length }, ...list]);
    if (!next.kept.some(s => s.id === snapId)) throw new Error("스냅샷 시각을 확인하세요.");
    tx.set(col.doc(manifestId(snapId)), { value: JSON.stringify(keys), updatedAt: at });
    tx.set(indexRef, { value: JSON.stringify(next.kept), chunked: false, updatedAt: at });
    return next.removed;
  });
  // 새 회차는 이미 등록됐습니다. 이전 회차 정리 실패로 중복 백업을 유도하지 않습니다.
  let pending = 0;
  for (const old of removed) {
    try {
      await removeExpired(db, col, old);
    } catch {
      pending += 1;
      console.warn("snapshot cleanup pending", old.id);
    }
  }
  const result = { snapId, keys: keys.length, removed: removed.length - pending };
  if (pending) result.cleanupWarning = `보관 기한이 지난 스냅샷 ${pending}건의 정리가 완료되지 않았습니다.`;
  return result;
}

async function removeExpired(db, col, old) {
  const ref = col.doc(manifestId(old.id));
  const prev = await ref.get();
  const archived = JSON.parse(prev.data()?.value || "null");
  if (!Array.isArray(archived) || archived.length !== old.count || archived.some(k => !k?.key || k.key.includes("/") || !Number.isSafeInteger(k.chunks) || k.chunks < 0)) throw new Error("보관 기한 경과 목록 확인 실패");
  const del = db.bulkWriter(), tasks = [];
  for (const k of archived) {
    tasks.push(del.delete(col.doc(snapDocId(old.id, k.key))));
    for (let i = 0; i < (Number(k.chunks) || 0); i += 1) tasks.push(del.delete(col.doc(snapDocId(old.id, chunkId(k.key, k.batchId, i)))));
  }
  await flush(del, tasks);
  await ref.delete();
}
