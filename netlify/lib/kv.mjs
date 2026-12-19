import {createHash} from "node:crypto";
// 서버에서 앱 자료(kd_timetable_kv)를 읽고 쓰기 — 화면(storage.js)과 같은 저장 형식(직접 저장 또는 분할 저장)
import { admin } from "./kdServer.mjs";
import { ACCOUNT_LISTS } from "./accountsCore.mjs";

const KV = "kd_timetable_kv";
const DIRECT_LIMIT = 650 * 1024;
const CHUNK_BYTES = 420 * 1024;
const chunkId = (key, batchId, index) => `${key}__chunk__${batchId}__${String(index).padStart(4, "0")}`;

class InvalidStoredData extends Error {}
function check(ok) {
  if (!ok) throw new InvalidStoredData("저장된 자료의 일부가 없거나 형식이 맞지 않습니다.");
}

// 조각 하나가 없어져도 JSON 문법이 맞을 수 있다. 불완전한 자료는 빈 목록으로 대체하지 않는다.
export async function decodeStoredJson(db, key, data) {
  check(data && !data.binary && (data.chunked == null || typeof data.chunked === "boolean"));
  let bytes;
  if (!data.chunked) {
    check(typeof data.value === "string");
    bytes = Buffer.from(data.value);
  } else {
    const {chunks,batchId} = data;
    check(Number.isSafeInteger(chunks) && chunks > 0 && chunks <= 4096 &&
      typeof batchId === "string" && /^[\w-]+$/.test(batchId) && (!data.encoding || data.encoding === "base64-utf8"));
    const parts = [];
    for (let start=0;start<chunks;start+=8) {
      const group = await Promise.all(Array.from({length:Math.min(8,chunks-start)}, async (_,i) => {
        const index = start+i;
        const part = (await db.collection(KV).doc(chunkId(key,batchId,index)).get()).data();
        check(part && !part.binary && typeof part.data === "string" && part.data &&
          (part.index == null || part.index === index) && (part.key == null || part.key === key) &&
          (part.batchId == null || part.batchId === batchId));
        const buf = Buffer.from(part.data,"base64");
        check(buf.toString("base64") === part.data);
        return buf;
      }));
      parts.push(...group);
    }
    bytes = Buffer.concat(parts);
  }
  check(data.byteLength == null || data.byteLength === bytes.length);
  check(data.sha256 == null || data.sha256 === createHash("sha256").update(bytes).digest("hex"));
  let parsed;
  try { parsed = JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes)); }
  catch { throw new InvalidStoredData("저장된 자료를 읽을 수 없습니다."); }
  if (key === "kd_accounts" || key === "kd_accounts_public") {
    check(parsed && typeof parsed === "object" && !Array.isArray(parsed));
    // 예전 계정에 비어 있는 교과부장 목록만 null로 남아 있을 수 있다.
    if (parsed.monitors === null) parsed.monitors = [];
    check(ACCOUNT_LISTS.every(k => !Object.hasOwn(parsed,k) || Array.isArray(parsed[k])));
  }
  return parsed;
}

export async function readKv(key, fallback = null) {
  const { db } = admin();
  const snap = await db.collection(KV).doc(key).get();
  return snap.exists ? decodeStoredJson(db, key, snap.data()) : fallback;
}

// 새 내용을 다 쓴 뒤 목록(manifest)을 바꾸고, 그다음 예전 조각을 지웁니다(중간 실패 때 예전 자료 유지).
export async function writeKv(key, value, { rebuildPublicAccounts = false } = {}) {
  const { db } = admin();
  const ref = db.collection(KV).doc(key);
  const before = await ref.get();
  let old = before.exists ? before.data() : null;
  if (before.exists) {
    try { await decodeStoredJson(db, key, old); }
    catch (error) {
      // 검증된 원본에서 다시 만든 공개 목록만 교체한다. 손상된 목록의 조각은 지우지 않는다.
      if (!rebuildPublicAccounts || key !== "kd_accounts_public" || !(error instanceof InvalidStoredData)) throw error;
      old = null;
    }
  }
  const text = JSON.stringify(value);
  const bytes = Buffer.from(text, "utf8");
  const at = new Date().toISOString();
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  if (bytes.length <= DIRECT_LIMIT) {
    await ref.set({ value: text, chunked: false, byteLength: bytes.length, sha256, updatedAt: at });
  } else {
    const batchId = `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
    const count = Math.ceil(bytes.length / CHUNK_BYTES);
    for (let index = 0; index < count; index += 1) {
      await db.collection(KV).doc(chunkId(key, batchId, index)).set({ data: bytes.subarray(index * CHUNK_BYTES, (index + 1) * CHUNK_BYTES).toString("base64"), index, batchId, key });
    }
    await ref.set({ chunked: true, encoding: "base64-utf8", chunks: count, batchId, byteLength: bytes.length, sha256, updatedAt: at });
  }
  if (old?.chunked && old.batchId) {
    await Promise.all(Array.from({ length: Number(old.chunks) || 0 }, (_, index) => db.collection(KV).doc(chunkId(key, old.batchId, index)).delete().catch(() => null)));
  }
}
