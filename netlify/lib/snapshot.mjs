// 홈페이지 자료 전체 스냅샷(서버가 정해진 시각에 찍는 복사본)
// - 원본(kd_timetable_kv)의 자료 문서와 그 분할 조각을 '__snap__<시각>__<키>' 이름으로 그대로 복사해요.
// - 계정 원본(kd_accounts)은 비밀번호 암호가 있어 빼요(스냅샷 문서는 화면에서 읽을 수 있으므로).
// - 자동 백업(__bk__), 그 목록, 다른 스냅샷은 복사하지 않아요.
// - 봉사활동 확인서 원본 조각 그림(kd_volunteer_img_)·PDF 원본(kd_volunteer_pdf_)은 커서 빼요(확인서 기록 자체는 들어가요).
// - 목록(__snapindex__)에 스냅샷마다 자료 이름·크기를 적고, 오래된 스냅샷은 지워요(최근 KEEP개).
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
export function planSnapshot(docs = []) {
  const byId = new Map(docs.map(d => [d.id, d.data]));
  const out = [];
  docs.forEach(({ id, data }) => {
    if (!data || id.startsWith("__") || id.includes("__chunk__") || isPrivateKey(id) || isBulkKey(id)) return;
    if (!data.chunked && typeof data.value !== "string") return;
    const chunks = [];
    if (data.chunked) {
      for (let i = 0; i < (Number(data.chunks) || 0); i += 1) {
        const cid = chunkId(id, data.batchId, i);
        if (!byId.has(cid)) return; // 조각이 빠진 자료는 건너뛰어요(깨진 복사본을 만들지 않게)
        chunks.push({ id: cid, data: byId.get(cid) });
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

export async function runSnapshot(db, { collection = "kd_timetable_kv", now = new Date() } = {}) {
  const col = db.collection(collection);
  const all = await col.get();
  const docs = all.docs.map(d => ({ id: d.id, data: d.data() }));
  const plan = planSnapshot(docs);
  const snapId = snapIdOf(now);
  const at = now.toISOString();
  const writer = db.bulkWriter();
  const keys = [];
  plan.forEach(({ key, data, chunks }) => {
    writer.set(col.doc(snapDocId(snapId, key)), { ...data, snapOf: key, snapAt: at });
    chunks.forEach(c => writer.set(col.doc(snapDocId(snapId, c.id)), c.data));
    keys.push({ key, bytes: Number(data.byteLength) || (typeof data.value === "string" ? data.value.length : 0), chunked: !!data.chunked, chunks: chunks.length, batchId: data.batchId || "", updatedAt: data.updatedAt || "" });
  });
  await writer.close();
  // 목록 고치기 + 오래된 스냅샷 지우기
  const indexRef = col.doc("__snapindex__");
  const prev = await indexRef.get();
  let list = []; try { list = JSON.parse(prev.exists ? prev.data().value || "[]" : "[]"); } catch { list = []; }
  const { kept, removed } = pruneSnapshots([{ id: snapId, at, keys }, ...list.filter(s => s.id !== snapId)]);
  await indexRef.set({ value: JSON.stringify(kept), chunked: false, updatedAt: at });
  if (removed.length) {
    const del = db.bulkWriter();
    removed.forEach(s => (s.keys || []).forEach(k => {
      del.delete(col.doc(snapDocId(s.id, k.key)));
      for (let i = 0; i < (Number(k.chunks) || 0); i += 1) del.delete(col.doc(snapDocId(s.id, chunkId(k.key, k.batchId, i))));
    }));
    await del.close();
  }
  return { snapId, keys: keys.length, removed: removed.length };
}
