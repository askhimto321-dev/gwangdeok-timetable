// 외부 백업의 원본은 등록이 완료된 한 회차뿐이다. 현재 작업 자료나 다른 회차로 빈 곳을 채우지 않는다.
import { createHash } from "node:crypto";
import { FIRST_YEAR, activeBackupKey, schoolYearAt } from "../../src/schoolYear.js";
import { chunkId, parseManifest, snapDocId, snapshotIndex } from "./snapshot.mjs";

const PART_BYTES = 420 * 1024;
const MAX_JSON_BYTES = 64 * 1024 * 1024;
const BATCH = 8;
const check = ok => {
  if (!ok) throw new Error("학교 업무 백업 자료가 누락되었거나 검증값이 일치하지 않습니다.");
};

// 사용자가 보낸 문자열을 문서 경로에 직접 넣지 않는다. 해시를 기록하기 전의 회차는 보내지 않는다.
async function catalog(col, snapId) {
  const index = await col.doc("__snapindex__v2").get();
  check(index.exists && index.data()?.sha256);
  const record = snapshotIndex(index).find(row => row.id === snapId);
  check(record?.manifestSha256 && new Date(record.at).toISOString() === record.at
    && record.id.slice(14,19) === record.at.slice(17,23).replace(".",""));
  const manifest = await col.doc("__snapmeta__" + record.id).get();
  check(manifest.exists && manifest.data()?.updatedAt === record.at);
  return { record, entries: parseManifest(manifest,record) };
}

// Firestore가 요청 순서와 다르게 응답해도 각 ID를 확인한 뒤 원래 순서로 돌려준다.
async function ordered(db, col, ids) {
  const docs = await db.getAll(...ids.map(id => col.doc(id)));
  const found = new Map(docs.map(doc => [doc.id,doc]));
  check(docs.length === ids.length && found.size === ids.length);
  return ids.map(id => {
    const doc = found.get(id);
    check(doc?.exists);
    return doc.data();
  });
}

async function readParts(db, col, record, entry) {
  const { key, batchId, chunks, bytes } = entry;
  check(bytes > 0 && bytes <= chunks * PART_BYTES && chunks <= bytes);
  const raw = Buffer.alloc(bytes);
  let offset = 0;
  for (let start = 0; start < chunks; start += BATCH) {
    const ids = Array.from({length:Math.min(BATCH,chunks-start)}, (_,i) =>
      snapDocId(record.id,chunkId(key,batchId,start+i)));
    const parts = await ordered(db,col,ids);
    for (const [i,part] of parts.entries()) {
      check(part && !part.binary && typeof part.data === "string" && part.data.length > 0
        && part.data.length <= 4 * Math.ceil(PART_BYTES / 3) && part.data.length % 4 === 0
        && (part.key === undefined || part.key === key)
        && (part.index === undefined || part.index === start+i)
        && (part.batchId === undefined || part.batchId === batchId));
      const block = Buffer.from(part.data,"base64");
      check(block.length > 0 && block.length <= PART_BYTES && offset+block.length <= bytes
        && block.toString("base64") === part.data);
      offset += block.copy(raw,offset);
    }
  }
  check(offset === bytes);
  return raw;
}

async function readRecord(db, col, record, entry, header) {
  const chunked = entry.chunks > 0;
  check(header && header.snapOf === entry.key && header.snapAt === record.at
    && (header.updatedAt ?? "") === entry.updatedAt && (header.binary ?? false) === false
    && (header.chunked ?? false) === chunked && (header.chunks ?? 0) === entry.chunks
    && (header.batchId ?? "") === (entry.batchId ?? "")
    && Number.isSafeInteger(entry.bytes) && entry.bytes > 0 && entry.bytes <= MAX_JSON_BYTES
    && (header.byteLength === undefined || header.byteLength === entry.bytes)
    && (entry.sha256 === undefined || entry.sha256 === header.sha256));
  if (chunked) check(header.value === undefined && (!header.encoding || header.encoding === "base64-utf8"));
  else check(typeof header.value === "string" && !header.encoding);
  const raw = chunked ? await readParts(db,col,record,entry) : Buffer.from(header.value);
  // 큰 목록은 항목별 해시를 생략할 수 있다. 본문 해시는 항상 있어야 한다.
  check(raw.length === entry.bytes && createHash("sha256").update(raw).digest("hex") === header.sha256);
  try {
    return JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(raw));
  } catch {
    // 파싱 예외에는 학생 자료 일부가 포함될 수 있다.
    throw new Error("학교 업무 백업 자료의 문자 인코딩 또는 JSON 형식을 확인해 주세요.");
  }
}

export async function snapshotBundle(db, snapId) {
  const col = db.collection("kd_timetable_kv");
  const { record, entries } = await catalog(col,snapId);
  const year = schoolYearAt(Date.parse(record.at));
  check(year >= FIRST_YEAR);
  // 관리자 전체 백업과 같은 허용 목록으로 먼저 걸러서 제외 문서의 본문은 읽지 않는다.
  const selected = entries.filter(({key}) => activeBackupKey(key,year));
  check(selected.length && selected.reduce((sum,row)=>sum+row.bytes,0) <= 192 * 1024 * 1024);
  const data = {};
  for (let start = 0; start < selected.length; start += BATCH) {
    const group = selected.slice(start,start+BATCH);
    const headers = await ordered(db,col,group.map(row => snapDocId(record.id,row.key)));
    for (const [i,entry] of group.entries()) data[entry.key] = await readRecord(db,col,record,entry,headers[i]);
  }
  // 내보내는 동안 다른 회차가 추가돼도 이 회차의 등록과 목록은 그대로여야 한다.
  const { record:current } = await catalog(col,snapId);
  check(current.at === record.at && current.manifestSha256 === record.manifestSha256);
  return { site:"kdtime", version:1, year, exportedAt:record.at, snapId, data, count:selected.length };
}
