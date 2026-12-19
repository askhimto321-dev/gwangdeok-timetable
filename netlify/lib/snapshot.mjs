// 홈페이지 자료 전체 스냅샷(서버가 정해진 시각에 찍는 복사본)
// - 원본(kd_timetable_kv)의 자료 문서와 그 분할 조각을 '__snap__<시각>__<키>' 이름으로 그대로 복사해요.
// - 계정 원본(kd_accounts)은 비밀번호 암호가 있어 빼요(스냅샷 문서는 화면에서 읽을 수 있으므로).
// - 자동 백업(__bk__), 그 목록, 다른 스냅샷은 복사하지 않아요.
// - 봉사활동 확인서 원본 조각 그림(kd_volunteer_img_)·PDF 원본(kd_volunteer_pdf_)은 커서 빼요(확인서 기록 자체는 들어가요).
// - 최근 28회와 마감된 각 학년도의 마지막 정상 등록본을 보관합니다. 같은 회차는 중복하지 않습니다.
import { randomUUID, createHash } from "node:crypto";
import { FieldPath } from "firebase-admin/firestore";
import { FIRST_YEAR, schoolYearAt } from "../../src/yearScope.js";
export const SNAP_KEEP = 28; // 하루 2번 × 14일
export const snapDocId = (snapId, key) => `__snap__${snapId}__${key}`;
export const chunkId = (key, batchId, index) => `${key}__chunk__${batchId}__${String(index).padStart(4, "0")}`;
const digest = value => createHash("sha256").update(value).digest("hex");
const validHash = value => typeof value === "string" && /^[a-f0-9]{64}$/.test(value);
const validBatch = value => typeof value === "string" && /^[\w-]+$/.test(value);

// 스냅샷 이름: 한국 시각 'YYYYMMDD-HHmm'
export function snapIdOf(date = new Date()) {
  const k = new Date(date.getTime() + 9 * 3600 * 1000);
  const p = n => String(n).padStart(2, "0");
  return `${k.getUTCFullYear()}${p(k.getUTCMonth() + 1)}${p(k.getUTCDate())}-${p(k.getUTCHours())}${p(k.getUTCMinutes())}`;
}

// 복사할 자료 고르기(순수 함수: 테스트용). docs: [{ id, data }]
export const isPrivateKey = id => /^(?:kd_y\d{4}__)?kd_accounts(__chunk__|$)/.test(id);
export const isBulkKey = id => /^(?:kd_y\d{4}__)?kd_volunteer_(img|pdf)_/.test(id);
export function planSnapshot(docs = [], { projected = false } = {}) {
  const byId = new Map(docs.map(d => [d.id, d]));
  const out = [];
  docs.forEach(({ id, data }) => {
    if (!data || id.startsWith("__") || id.includes("__chunk__") || isPrivateKey(id) || isBulkKey(id)) return;
    if (!data.chunked && typeof data.value !== "string") return;
    const chunks = [];
    if (data.chunked) {
      if (!validBatch(data.batchId) || !Number.isSafeInteger(data.chunks) || data.chunks < 1 || data.chunks > 4096) return;
      for (let i = 0; i < (Number(data.chunks) || 0); i += 1) {
        const cid = chunkId(id, data.batchId, i);
        const source = byId.get(cid);
        const part = source?.data;
        if (!part || (!projected && (!part.data || typeof part.data !== "string"))) return;
        if ((part.key != null && part.key !== id) || (part.index != null && part.index !== i)
          || (part.batchId != null && part.batchId !== data.batchId)) return;
        chunks.push({ id: cid, data: part, ...(source.updateTime && {updateTime:source.updateTime}) });
      }
    }
    out.push({ key: id, data, chunks });
  });
  return out;
}

// 촬영 시각 내림차순으로 처음 만나는 회차가 그 학년도의 마지막 정상 등록본이다.
// 예약·수동 작업의 완료 순서, 백업을 건너뛴 연도와 무관하게 마감된 각 연도에 하나씩 남긴다.
function closedYearFinals(sorted) {
  const finals = new Set();
  const newest = Date.parse(sorted[0]?.at);
  if (!Number.isFinite(newest)) return finals;
  let boundary = schoolYearAt(newest);
  for (const row of sorted) {
    if (boundary <= FIRST_YEAR) break;
    const year = schoolYearAt(Date.parse(row.at));
    if (year >= FIRST_YEAR && year < boundary) {
      finals.add(row);
      boundary = year;
    }
  }
  return finals;
}

// 오래된 스냅샷 고르기
export function pruneSnapshots(index = [], keep = SNAP_KEEP) {
  const sorted = [...index].sort((a, b) => String(b.id).localeCompare(String(a.id)));
  const finals = closedYearFinals(sorted);
  const kept = [], removed = [];
  sorted.forEach((row, i) => {
    if (i < keep || finals.has(row)) kept.push(row);
    else removed.push(row);
  });
  return { kept, removed };
}

// 한 회차의 자료 목록을 별도 문서로 두어 28회 누적 시의 문서 크기를 제한합니다.
const manifestId = id => `__snapmeta__${id}`;
const validId = id => /^\d{8}-\d{4}-\d{5}-[a-f0-9]{12}$/.test(id);
export function snapshotIndex(snap) {
  if (!snap.exists) return [];
  const {value, sha256} = snap.data();
  if (typeof value !== "string" || (sha256 !== undefined && digest(value) !== sha256))
    throw new Error("스냅샷 목록 검증값이 일치하지 않습니다.");
  const rows = JSON.parse(value);
  if (!Array.isArray(rows) || !rows.every(r => typeof r?.id === "string" && validId(r.id) && Number.isFinite(Date.parse(r.at))
    && r.id.startsWith(snapIdOf(new Date(r.at)) + "-")
    && (r.manifestSha256 === undefined || validHash(r.manifestSha256))
    && Number.isSafeInteger(r.count) && r.count > 0) || new Set(rows.map(r => r.id)).size !== rows.length) {
    throw new Error("스냅샷 목록 형식 오류");
  }
  return rows;
}

// '_' 다음 문자는 U+0060입니다. 접두어 끝의 '_'만 올리면 한글을 비롯한
// 모든 접미어가 제외되고 경계 바로 다음의 문서는 유지됩니다.
function readSourceRanges(col, tx) {
  const id = FieldPath.documentId();
  // 이전 버전을 위한 조각도 원본과 같은 범위에 있습니다. 이 단계에서는
  // 대용량 data를 빼고 일반 자료와 분할 목록, 첨부 파일의 메타데이터만 읽습니다.
  const read = query => tx.get(query.select("value", "sha256", "chunked", "chunks", "encoding", "batchId", "byteLength",
    "updatedAt", "binary", "fileName", "size", "contentType", "metadata", "key", "index"));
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

// 한 번에 8개씩 세 묶음을 읽고 쓴다. JSON은 한 자료의 조각이 모이면 검증하고 즉시 해제한다.
// 첨부 파일은 본문을 모으지 않는다. 실패하면 이미 시작한 작업이 끝난 뒤 중단한다.
const BATCH = 8;
const MAX_JSON_BYTES = 64 * 1024 * 1024;
const MANIFEST_LIMIT = 960 * 1024;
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

function snapshotDigest(data, bytes) {
  const sha256 = digest(bytes);
  if (data.sha256 != null && data.sha256 !== sha256) throw new Error("스냅샷 원본 검증값이 일치하지 않습니다.");
  return sha256;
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
  const cleanup = () => inBatches(attempted, refs => {
    const writer = db.bulkWriter();
    return flush(writer, refs.map(ref => writer.delete(ref)));
  }).catch(() => console.warn("snapshot partial cleanup pending", snapId));
  try {
    let previous = Promise.resolve();
    await inBatches(parts, async batch => {
      // 읽기와 쓰기는 각각 병렬로 하되, 첨부파일 해시는 조각 순서대로 갱신한다.
      const reading = db.getAll(...batch.map(item => col.doc(item.id)));
      previous = Promise.all([previous,reading]).then(([,docs]) => docs);
      const docs = await previous;
      const found = new Map(docs.filter(d => d.exists).map(d => [d.id, d]));
      await write(batch.map(({ id, index, row }) => {
        const doc = found.get(id);
        const stamp = row.chunks[index].updateTime;
        if (stamp && (!doc?.updateTime || !stamp.isEqual(doc.updateTime))) throw new Error("스냅샷 자료 조각이 변경되었습니다.");
        const part = doc?.data();
        if (typeof part?.data !== "string" || part.data.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(part.data)
          || (part.key != null && part.key !== row.key) || (part.index != null && part.index !== index)
          || (part.batchId != null && part.batchId !== row.data.batchId)) throw new Error("스냅샷 자료 조각 확인 실패");
        const bytes = Buffer.from(part.data, "base64");
        if (bytes.toString("base64") !== part.data || (part.binary != null && part.binary !== !!row.data.binary))
          throw new Error("스냅샷 자료 조각 형식 오류");
        const size = sizes.get(row) || { count: 0, bytes: 0, parts: [] };
        size.count++;
        size.bytes += bytes.length;
        if (row.data.binary && row.data.sha256 !== undefined) {
          size.hash ??= createHash("sha256");
          size.hash.update(bytes);
        } else if (!row.data.binary) {
          if (size.bytes > MAX_JSON_BYTES) throw new Error("스냅샷 자료 조각 검증 한도 초과");
          size.parts[index] = bytes;
        }
        if (size.count === row.chunks.length) {
          if (row.data.byteLength != null && size.bytes !== row.data.byteLength)
            throw new Error("스냅샷 자료 조각 크기 불일치");
          if (size.hash && size.hash.digest("hex") !== row.data.sha256)
            throw new Error("스냅샷 첨부파일 검증값이 일치하지 않습니다.");
          if (!row.data.binary) {
            // 같은 크기의 깨진 JSON도 거른다. UTF-8 문자가 조각 경계에서 나뉠 수 있다.
            const raw = Buffer.concat(size.parts);
            row.data = {...row.data,sha256:snapshotDigest(row.data,raw)};
            try { JSON.parse(new TextDecoder("utf-8", { fatal:true }).decode(raw)); }
            catch { throw new Error("스냅샷 자료 조각 형식 오류"); }
          }
          sizes.delete(row);
        } else sizes.set(row, size);
        return { id, data: part };
      }));
    });
    await inBatches(plan, batch => write(batch.map(({ key, data }) => ({
      id: key, data: { ...data, snapOf: key, snapAt: at },
    }))));
    await onProgress?.("indexing");
    return cleanup;
  } catch (err) {
    await cleanup();
    throw err;
  }
}

// 수동·예약 작업이 겹치면 앞서 완료된 쪽에서 만료본을 이미 비웠을 수 있다.
// 그 밖의 회차가 사라졌거나 같은 회차의 내용이 바뀌면 남은 목록으로 덮지 않는다.
function checkIndexContinuity(initial, list) {
  const current = new Map(list.map(row => [row.id,row]));
  const missing = initial.filter(row => !current.has(row.id));
  const altered = initial.some(row => {
    const next = current.get(row.id);
    return next && (row.count !== next.count || row.at !== next.at || row.manifestSha256 !== next.manifestSha256);
  });
  if (altered || (missing.length && pruneSnapshots([...list, ...missing]).kept.some(row => !current.has(row.id))))
    throw new Error("백업 도중 이전 스냅샷 목록이 유실되거나 변경되었습니다.");
}

export async function runSnapshot(db, { collection = "kd_timetable_kv", now = new Date(), scheduled = false, onProgress } = {}) {
  const col = db.collection(collection);
  const indexRef = col.doc("__snapindex__v2");
  await onProgress?.("reading");
  const initial = snapshotIndex(await indexRef.get());
  // 명단과 성적이 서로 다른 구간에 있어도 같은 시점의 원본을 읽는다.
  const ranges = await db.runTransaction(tx => readSourceRanges(col, tx), {readOnly:true});
  const docs = ranges.flatMap(part => part.docs.map(d => ({ id: d.id, data: d.data(), updateTime:d.updateTime })));
  const plan = planSnapshot(docs, { projected: true });
  const expected = docs.filter(d => !d.id.startsWith("__") && !d.id.includes("__chunk__") && !isPrivateKey(d.id) && !isBulkKey(d.id));
  if (!plan.length || plan.length !== expected.length) throw new Error("스냅샷 대상이 비었거나 일부 자료 조각이 없습니다.");
  // 작업을 시작한 뒤 원본 조회 전에 자정이 지났다면 실제 조회 시각으로 기록한다.
  // Timestamp.toDate()는 마지막 0.5ms를 다음 날로 반올림하므로 밀리초 아래는 버린다.
  const captured = ranges[0].readTime ? new Date(ranges[0].readTime.toMillis()) : now;
  const at = captured.toISOString();
  // 같은 분에 수동 요청과 예약 작업이 겹쳐도 저장 중인 복사본이 섞이지 않습니다.
  const snapId = `${snapIdOf(captured)}-${at.slice(17, 23).replace(".", "")}-${randomUUID().replaceAll("-", "").slice(0, 12)}`;
  const keys = [];
  plan.forEach(({ key, data, chunks }) => {
    if ((data.chunked != null && typeof data.chunked !== "boolean") || (data.binary != null && typeof data.binary !== "boolean")
      || (data.binary && !data.chunked) || (data.chunked && data.encoding && data.encoding !== (data.binary ? "base64-binary" : "base64-utf8")))
      throw new Error("스냅샷 원본 자료 형식 오류");
    if (!data.chunked) {
      if (data.byteLength != null && data.byteLength !== Buffer.byteLength(data.value)) throw new Error("스냅샷 원본 자료 크기 불일치");
      data.sha256 = snapshotDigest(data,data.value);
      // JSON 구문 오류에 포함될 수 있는 원본 내용은 로그에 남기지 않습니다.
      try { JSON.parse(data.value); } catch { throw new Error("스냅샷 원본 자료 형식 오류"); }
    }
    keys.push({ key, bytes: Number(data.byteLength) || (typeof data.value === "string" ? Buffer.byteLength(data.value) : 0), chunked: !!data.chunked, chunks: chunks.length, batchId: data.batchId || "", updatedAt: data.updatedAt || "" });
  });
  let manifest = JSON.stringify(keys);
  // 두 학년도 목록이 커지면 분할하지 않은 자료의 빈 조각 정보만 생략한다.
  if (Buffer.byteLength(manifest) > MANIFEST_LIMIT) {
    manifest = JSON.stringify(keys.map(k => k.chunked ? k : {key:k.key, bytes:k.bytes, chunks:0, updatedAt:k.updatedAt}));
    if (Buffer.byteLength(manifest) > MANIFEST_LIMIT) throw new Error("스냅샷 자료 목록 크기 한도 초과");
  }
  const record = { id:snapId, at, scheduled, count:keys.length };
  const verifyProtected = async (next, reader) => {
    // 최근 28회 안의 마감본까지 전부 확인한다. 하나라도 검증에 실패하면 만료 삭제를 시작하지 않는다.
    if (!next.removed.length) return;
    for (const last of closedYearFinals(next.kept)) {
      if (last.id !== snapId) parseManifest(await reader(col.doc(manifestId(last.id))), last);
    }
  };
  // 보호할 색인이 깨졌을 때 회차마다 임시 사본이 쌓이지 않도록 쓰기 전에도 확인한다.
  await verifyProtected(pruneSnapshots([record, ...initial]), ref => ref.get());
  await onProgress?.("copying");
  const cleanup = await copySnapshot(db, col, plan, snapId, at, onProgress);
  // 조각을 모두 모은 뒤에만 각 JSON의 검증값이 확정된다. 큰 목록은 본문에만 검증값을 둔다.
  const withHashes = JSON.stringify(keys.map((row,i) => ({...row,sha256:plan[i].data.sha256})));
  if (Buffer.byteLength(withHashes) <= MANIFEST_LIMIT) manifest = withHashes;
  record.manifestSha256 = digest(manifest);
  let removed, publishing = false;
  try {
    removed = await db.runTransaction(async tx => {
      const list = snapshotIndex(await tx.get(indexRef));
      if (list.some(s => s.id === snapId)) return [];
      checkIndexContinuity(initial,list);
      const next = pruneSnapshots([record, ...list]);
      if (!next.kept.some(s => s.id === snapId)) throw new Error("스냅샷 시각을 확인하세요.");
      await verifyProtected(next, ref => tx.get(ref));
      const value = JSON.stringify(next.kept);
      publishing = true;
      tx.set(col.doc(manifestId(snapId)), { value: manifest, updatedAt: at });
      tx.set(indexRef, { value, sha256:digest(value), chunked: false, updatedAt: at });
      return next.removed;
    });
  } catch (err) {
    // 커밋 응답만 유실됐다면 이미 정상 공개된 사본일 수 있다.
    if (!publishing) await cleanup();
    throw err;
  }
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

export function parseManifest(prev, old) {
  const value = prev.data()?.value;
  if (typeof value !== "string" || (old.manifestSha256 !== undefined && old.manifestSha256 !== digest(value)))
    throw new Error("스냅샷 자료 목록 검증값이 일치하지 않습니다.");
  const archived = JSON.parse(value);
  if (!Array.isArray(archived) || archived.length !== old.count || archived.some(k => typeof k?.key !== "string"
      || !k.key || k.key.includes("/") || k.key.startsWith("__") || k.key.includes("__chunk__")
      || (k.sha256 !== undefined && !validHash(k.sha256)) || (k.chunked != null && k.chunked !== (k.chunks > 0))
      || !Number.isSafeInteger(k.chunks) || k.chunks < 0 || k.chunks > 4096 || (k.chunks > 0 && !validBatch(k.batchId)))
    || new Set(archived.map(k => k.key)).size !== archived.length) throw new Error("스냅샷 자료 목록 확인 실패");
  return archived;
}

async function removeExpired(db, col, old) {
  const ref = col.doc(manifestId(old.id));
  const archived = parseManifest(await ref.get(), old);
  const del = db.bulkWriter(), tasks = [];
  for (const k of archived) {
    tasks.push(del.delete(col.doc(snapDocId(old.id, k.key))));
    for (let i = 0; i < (Number(k.chunks) || 0); i += 1) tasks.push(del.delete(col.doc(snapDocId(old.id, chunkId(k.key, k.batchId, i)))));
  }
  await flush(del, tasks);
  await ref.delete();
}
