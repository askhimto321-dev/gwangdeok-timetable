// 학년도 마감 사본은 순환 스냅샷과 다른 컬렉션에 둔다. 검증이 끝난 한 회차만
// 생성 전용 문서로 확정한다. 보관 검토일이 지나도 이 경로에서는 삭제하지 않는다.
import { createHash, randomUUID } from "node:crypto";
import { FieldPath } from "firebase-admin/firestore";
import { schoolArchiveKey, schoolStorageKey, schoolYearAt } from "../../src/schoolYear.js";
import { chunkId, snapDocId, snapshotIndex, parseManifest } from "./snapshot.mjs";

const digest = bytes => createHash("sha256").update(bytes).digest("hex");
const validHash = value => typeof value === "string" && /^[a-f0-9]{64}$/.test(value);
const reviewAt = year => new Date(Date.UTC(year + 2, 2, 1, -9)).toISOString();
const PART_BYTES = 420 * 1024;
// 문서별 UTF-8 복호화와 JSON 검증에 필요한 메모리를 제한한다. 초과 시 누락시키지 않고 확정을 중단한다.
const MAX_BYTES = 64 * 1024 * 1024;
function checkSize(size) {
  if (!Number.isSafeInteger(size) || size < 1 || size > MAX_BYTES) throw new Error("학년도 보관 자료 한 건의 크기를 확인해 주세요. (최대 64 MiB)");
}
const isObject = value => !!value && typeof value === "object" && !Array.isArray(value);
const validKey = (key, year) => typeof key === "string" && !/[/\\\x00-\x1f]|__chunk__/.test(key) && schoolArchiveKey(key, year);
const partRef = (root, run, row, i) => root.collection("parts").doc(`${run}-${row}-${i}`);
const requireValid = ok => {
  if (!ok) throw new Error("학년도 보관 자료 형식 또는 무결성을 확인할 수 없습니다.");
};

function rootRef(db, year) {
  requireValid(Number.isInteger(year) && year >= 2026 && year <= 9997);
  return db.collection("kd_year_archive").doc(String(year));
}

// 목록 자체도 보호한다. 본문 조각이 온전하더라도 같은 크기의 자료 이름이
// 바뀌거나 다른 학년도의 색인이 붙으면 한 건도 내보내지 않는다.
function sealHash(year, {run,at,count,bytes,index,sourceStamp,copyStamp}) {
  return digest(JSON.stringify([year,run,at,count,bytes,index,sourceStamp,copyStamp]));
}
function unpack(doc, year) {
  if (!doc.exists) return null;
  const meta = doc.data();
  const { run, at, count, bytes, index, sourceStamp, copyStamp } = meta;
  requireValid(typeof index === "string" && typeof sourceStamp === "string" && typeof copyStamp === "string"
    && meta.seal === sealHash(year, meta));
  requireValid(typeof run === "string" && /^[a-f0-9]{32}$/.test(run) && typeof at === "string"
    && Number.isFinite(Date.parse(at)) && Number.isSafeInteger(count) && count > 0);
  let items;
  try { items = JSON.parse(index); } catch { requireValid(false); }
  const keys = new Set();
  requireValid(Array.isArray(items) && items.length === count);
  for (const item of items) {
    requireValid(validKey(item?.key, year) && !keys.has(item.key)
      && Number.isSafeInteger(item.byteLength) && item.byteLength > 0 && item.byteLength <= MAX_BYTES
      && Array.isArray(item.hashes) && item.hashes.length === Math.ceil(item.byteLength / PART_BYTES)
      && item.hashes.every(validHash) && (item.sha256 === undefined || validHash(item.sha256)));
    keys.add(item.key);
  }
  requireValid(keys.has(schoolStorageKey("kd_roster", year)) && bytes === items.reduce((sum, i) => sum + i.byteLength, 0));
  return { run, items, sourceStamp, copyStamp, summary: { year, at, count, bytes, reviewAt: reviewAt(year) } };
}

export async function readYearArchive(db, year) {
  return unpack(await rootRef(db, year).get(), year)?.summary ?? null;
}

export async function readYearArchiveIndex(db, year) {
  const archive = unpack(await rootRef(db, year).get(), year);
  requireValid(archive);
  return archive.items.map(({ key, byteLength, hashes }) => ({ key, byteLength, chunks: hashes.length }));
}

// 요청 키는 검증된 색인의 위치를 찾는 데만 쓴다. 경로에는 서버가 정한 숫자만 더한다.
export async function readYearArchivePart(db, year, key, index = 0) {
  const root = rootRef(db, year);
  requireValid(validKey(key, year) && Number.isSafeInteger(index) && index >= 0);
  const archive = unpack(await root.get(), year);
  const row = archive?.items.findIndex(item => item.key === key);
  requireValid(row >= 0);
  return checkedPart(root,archive,row,index);
}

async function checkedPart(root,archive,row,index) {
  const { hashes } = archive.items[row];
  requireValid(index < hashes.length);
  const doc = await partRef(root, archive.run, row, index).get();
  const data = doc.data()?.data;
  requireValid(typeof data === "string" && digest(data) === hashes[index]);
  return { data, chunks: hashes.length };
}

// 전체 내용 대신 수정 시각을 비교한다. 자료 본문을 가리키는 분할 목록과
// 그 목록에 실제로 연결된 조각만 포함하므로 이전 백업 조각의 정리는 영향이 없다.
const fingerprint = versions => digest(JSON.stringify([...versions].sort(([a],[b])=>a<b?-1:a>b?1:0)));
function version(doc) {
  const stamp = doc?.updateTime;
  requireValid(Number.isSafeInteger(stamp?.seconds) && Number.isSafeInteger(stamp.nanoseconds));
  return [stamp.seconds,stamp.nanoseconds];
}
const queryDocs = async (query, tx) => (await (tx ? tx.get(query) : query.get())).docs;
async function inventory(col, year, tx) {
  const id = FieldPath.documentId();
  const query = col.where(id, ">=", "kd_").where(id, "<", "kd\u0060").select("chunked","batchId","chunks");
  const docs = await queryDocs(query, tx);
  const all = new Map(docs.map(d=>[d.id,d]));
  const keys = [], stamps = new Map();
  for (const doc of docs) {
    if (!validKey(doc.id, year)) continue;
    keys.push(doc.id);
    stamps.set(doc.id, version(doc));
    const { chunked, batchId, chunks } = doc.data();
    if (chunked) {
      requireValid(typeof batchId === "string" && /^[\w-]+$/.test(batchId)
        && Number.isSafeInteger(chunks) && chunks > 0 && chunks <= 4096);
      for (let i=0;i<chunks;i++) {
        const key = chunkId(doc.id,batchId,i);
        stamps.set(key,version(all.get(key)));
      }
    }
  }
  if (!stamps.has(schoolStorageKey("kd_roster", year))) throw new Error("학년도 명단이 없어 보관할 수 없습니다.");
  return { keys, stamp:fingerprint(stamps) };
}

async function copyFingerprint(root, run, tx) {
  const id = FieldPath.documentId();
  const q = root.collection("parts").where(id, ">=", run+"-").where(id, "<", run+".").select();
  const docs = await queryDocs(q, tx);
  return fingerprint(docs.filter(d=>d.id.startsWith(run+"-")).map(d=>[d.id,version(d)]));
}

// 관리자가 열 때 마지막 검증 이후의 삭제와 수정도 구별한다. 원본과 사본은 모두 그대로 두고,
// 원본과 대조가 불가능해도 정상적인 확정본의 조회를 막지는 않는다.
export async function inspectYearArchive(db, year) {
  const root = rootRef(db, year);
  const archive = unpack(await root.get(), year);
  if (!archive) return null;
  const { summary, sourceStamp, copyStamp, run } = archive;
  if (await copyFingerprint(root,run) !== copyStamp) return {...summary, integrity:"damaged"};
  const current = await inventory(db.collection("kd_timetable_kv"),year).catch(()=>null);
  const integrity = !current ? "unverified" : current.stamp===sourceStamp ? "verified" : "changed";
  // 보관이 시작되기 전에 없어진 문서는 마감본끼리 비교하면 발견할 수 없다.
  // 전환 직전 회차의 목록과 학기별 학생을 별도로 대조한다. 의도한 정정일 수 있어 자동 복원하지 않는다.
  const baseline = await compareLastSnapshot(db,year,archive).catch(()=>({state:"unavailable"}));
  return {...summary,integrity,baseline};
}

// 명단은 조회 시점의 원본 대신 검증된 확정본으로 대조한다.
async function sealedRoster(db,year,archive,key) {
  const root=rootRef(db,year);
  const row=archive.items.findIndex(i=>i.key===key);
  const item=archive.items[row];
  const parts=[];
  for (let i=0;i<item.hashes.length;i++) {
    const part=await checkedPart(root,archive,row,i);
    parts.push(Buffer.from(part.data,"base64"));
  }
  const raw=Buffer.concat(parts);
  requireValid(raw.length===item.byteLength && (!item.sha256 || digest(raw)===item.sha256));
  return JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(raw));
}

// 학기 표기의 차이는 무시하지만 같은 학기·학번의 이름이 서로 다르면 대조를 중지한다.
function rosterNames(roster) {
  const names=new Map();
  for (const [term,students] of Object.entries(roster)) {
    for (const [sid,student] of Object.entries(students)) {
      const id=term.replace("-sem","-")+":"+sid;
      const name=student.name.normalize("NFC").trim();
      requireValid(!names.has(id) || names.get(id)===name);
      names.set(id,name);
    }
  }
  return names;
}

async function compareRosters(db,year,archive,snapshot,entry) {
  const prior=await readSource(db,db.collection("kd_timetable_kv"),entry.key,true,{snapshot});
  requireValid((!entry.sha256 || entry.sha256===digest(prior)) && (!entry.bytes || entry.bytes===prior.length));
  const previous=rosterNames(JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(prior)));
  const current=rosterNames(await sealedRoster(db,year,archive,entry.key));
  let changed=0;
  for (const [id,name] of previous) if (current.get(id)!==name) changed++;
  return changed;
}

async function compareLastSnapshot(db,year,archive) {
  const col=db.collection("kd_timetable_kv");
  const snapshots=snapshotIndex(await col.doc("__snapindex__v2").get());
  const last=snapshots.filter(s=>schoolYearAt(new Date(s.at))===year).sort((a,b)=>b.id.localeCompare(a.id))[0];
  if (!last) return {state:"absent"};
  const keys=parseManifest(await col.doc("__snapmeta__"+last.id).get(),last);
  const stored = new Map(archive.items.map(i=>[i.key,i]));
  const key=schoolStorageKey("kd_roster",year);
  const roster=keys.find(k=>k.key===key);
  // 성적·상담 등은 문서가 남아 있어도 일부만 비었을 수 있다. 두 목록의 원문 검증값을
  // 대조해 본문 전체를 다시 읽지 않는다. 검증값이 없는 구버전은 일치로 표시하지 않는다.
  let missing=0, modified=0, incomplete=!last.manifestSha256;
  const differences=[], missingKeys=[];
  for (const entry of keys) {
    if (entry.key===key || !validKey(entry.key,year)) continue;
    const item=stored.get(entry.key);
    if (!item) { missing++; missingKeys.push(entry.key); differences.push(entry.key); continue; }
    const comparable=!!entry.sha256 && !!item.sha256;
    if (!comparable) incomplete=true;
    if ((entry.bytes>0 && entry.bytes!==item.byteLength) ||
        (comparable && entry.sha256!==item.sha256)) {
      modified++;
      differences.push(entry.key);
    }
  }
  // 명단을 읽을 수 없어도 이미 확인한 다른 자료의 누락 경고를 유지한다.
  const changed=roster ? await compareRosters(db,year,archive,last,roster).catch(()=>null) : null;
  if (changed===null || !roster?.sha256) incomplete=true;
  const state=missing||changed||modified?"review":incomplete?"unavailable":"matched";
  return {state,at:last.at,missing,changed,modified,incomplete,...(differences.length?{differences,missingKeys}:{})};
}

function checkRoster(value) {
  let students = 0;
  requireValid(isObject(value));
  for (const [scope, roster] of Object.entries(value)) {
    requireValid(/^[123]-(?:sem)?[12]$/.test(scope) && isObject(roster));
    for (const [sid, info] of Object.entries(roster)) {
      requireValid(/^[123]\d{4}$/.test(sid) && sid[0] === scope[0] && isObject(info)
        && typeof info.name === "string" && info.name.trim());
      students++;
    }
  }
  if (!students) throw new Error("학년도 명단이 비어 있어 보관할 수 없습니다.");
}

// 저장 당시 묶음에 속한 조각만 읽어, UTF-8 문자가 조각 경계에서 갈려도 합친 뒤 검사한다.
async function readSource(db, col, key, roster, {snapshot,tx}={}) {
  const refFor = id=>col.doc(snapshot?snapDocId(snapshot.id,id):id);
  const ref = refFor(key);
  const data = (await (tx ? tx.get(ref) : ref.get())).data();
  if (snapshot) requireValid(data?.snapOf===key && (data.snapAt===snapshot.at ||
    (data.snapAt==null && !snapshot.manifestSha256)));
  requireValid(data && !data.binary && (data.chunked == null || typeof data.chunked === "boolean"));
  if (data.byteLength != null) checkSize(data.byteLength);
  let raw;
  if (!data.chunked) {
    requireValid(typeof data.value === "string");
    raw = Buffer.from(data.value);
  } else {
    const { batchId, chunks } = data;
    requireValid(typeof batchId === "string" && /^[\w-]+$/.test(batchId) && Number.isSafeInteger(chunks)
      && chunks > 0 && chunks <= 4096 && (!data.encoding || data.encoding === "base64-utf8"));
    // 일반 문서는 하나의 버퍼에 바로 채운다. 크기가 기록되지 않은 이전 자료만 조각을 모은다.
    raw = data.byteLength == null ? null : Buffer.alloc(data.byteLength);
    const parts = [];
    let length = 0, index = 0;
    for (let start = 0; start < chunks; start += 8) {
      const refs = Array.from({ length: Math.min(8, chunks - start) }, (_, i) => refFor(chunkId(key, batchId, start + i)));
      const docs = new Map((await (tx ?? db).getAll(...refs)).map(doc => [doc.id, doc.data()]));
      for (const ref of refs) {
        const part = docs.get(ref.id);
        requireValid(!part?.binary && typeof part?.data === "string" && part.data
          && (part.index == null || part.index === index) && (part.key == null || part.key === key)
          && (part.batchId == null || part.batchId === batchId));
        const bytes = Buffer.from(part.data, "base64");
        requireValid(bytes.toString("base64") === part.data);
        checkSize(length + bytes.length);
        if (raw) {
          requireValid(length + bytes.length <= raw.length);
          bytes.copy(raw, length);
        } else parts.push(bytes);
        length += bytes.length;
        index++;
      }
    }
    if (!raw) raw = Buffer.concat(parts);
    requireValid(length === raw.length);
  }
  checkSize(raw.length);
  requireValid(data.byteLength == null || raw.length === data.byteLength);
  requireValid(data.sha256 == null || data.sha256 === digest(raw));
  let parsed;
  try { parsed = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(raw)); }
  catch { throw new Error("학년도 보관 원본의 자료 형식 오류"); }
  if (roster) checkRoster(parsed);
  return raw;
}

export async function runYearArchive(db, { year, now = new Date(), onProgress } = {}) {
  const root = rootRef(db, year);
  if (!(now instanceof Date) || !Number.isFinite(+now) || !(schoolYearAt(now) > year))
    throw new Error("학년도가 끝난 뒤에 확정본을 보관할 수 있습니다.");
  const saved = await readYearArchive(db, year);
  if (saved) return saved;
  await onProgress?.("reading");
  const col = db.collection("kd_timetable_kv");
  const source = await inventory(col, year);
  const run = randomUUID().replaceAll("-", "");
  const items = [], created = [], copies = new Map();
  let bytes = 0, publishing = false;
  const cleanup = async () => {
    for (let i = 0; i < created.length; i += 8) {
      await Promise.allSettled(created.slice(i, i + 8).map(ref => ref.delete()));
    }
  };
  try {
    await onProgress?.("copying");
    const roster = schoolStorageKey("kd_roster", year);
    for (const key of [roster, ...source.keys.filter(k => k !== roster)]) {
      const raw = await readSource(db, col, key, key === roster);
      const hashes = [];
      for (let offset = 0; offset < raw.length; offset += PART_BYTES) {
        const data = raw.subarray(offset, offset + PART_BYTES).toString("base64");
        const ref = partRef(root, run, items.length, hashes.length);
        await ref.create({ data });
        created.push(ref);
        const check = await ref.get();
        requireValid(check.data()?.data === data);
        copies.set(ref.id,version(check));
        hashes.push(digest(data));
      }
      bytes += raw.length;
      items.push({ key, byteLength: raw.length, hashes, sha256:digest(raw) });
    }
    await onProgress?.("indexing");
    let index = JSON.stringify(items);
    // 검증값을 추가하면서 종전 크기 한도에 걸리면 기존 색인으로 보관하고 대조 불가를 알린다.
    if (Buffer.byteLength(index) >= 960 * 1024)
      index = JSON.stringify(items.map(({key,byteLength,hashes})=>({key,byteLength,hashes})));
    requireValid(Buffer.byteLength(index) < 960 * 1024);
    const meta = { run, at: now.toISOString(), bytes, count: items.length, index,
      sourceStamp:source.stamp, copyStamp:fingerprint(copies) };
    meta.seal = sealHash(year,meta);
    // 응답 유실 시 실제로 커밋되었을 수 있다. 확실히 미공개인 회차만 정리한다.

    const winner = await db.runTransaction(async tx => {
      const existing = unpack(await tx.get(root), year);
      if (existing) return existing;
      // 최초 목록 조회와 복사 사이뿐 아니라 마지막 확인 직후의 경쟁도 검사한다.
      const current = await inventory(col, year, tx);
      if (current.stamp !== source.stamp) throw new Error("보관 중에 원본이 변경되었습니다. 다시 시도해 주세요.");
      requireValid(await copyFingerprint(root,run,tx) === meta.copyStamp);
      publishing = true;
      tx.create(root, meta);
      return { run, summary: { year, at: meta.at, bytes, count: items.length, reviewAt: reviewAt(year) } };
    });
    if (winner.run !== run) await cleanup();
    return winner.summary;
  } catch (error) {
    if (!publishing) await cleanup();
    throw error;
  }
}

// 일반 조회의 빈 객체 대체 경로를 쓰지 않고, 보관과 동일한 기준으로 완전한 명단만 읽는다.
export async function readCheckedRoster(db, year, tx) {
  const key = schoolStorageKey("kd_roster", year);
  const bytes = await readSource(db, db.collection("kd_timetable_kv"), key, true, {tx});
  return JSON.parse(new TextDecoder("utf-8", {fatal:true}).decode(bytes));
}
