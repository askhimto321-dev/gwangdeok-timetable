import { createHash } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { MAX_FILE, READ_PART, sealBundle, unsealBundle } from "../../src/driveCodec.js";
import { snapshotBundle } from "./driveBundle.mjs";

// 응답 1개(최대 3 MiB)를 서버 전용 문서 최대 4개로 나눈다.
// 복구 키·학생 자료·파일 이름은 이 임시 저장소에 쓰지 않는다.
const PIECE = 768 * 1024;
const TTL = 7 * 24 * 60 * 60 * 1000;
const digest = bytes => createHash("sha256").update(bytes).digest("hex");
const pieces = db => db.collection("kd_auth").doc("script_backup_v1").collection("pieces");
const name = (id,index,sequence) => "kdt_" + id + "_" + index + "_" + sequence;
const valid = value => {
  if (!value) throw new Error("암호화 백업 조각을 확인하지 못했습니다.");
};
const isId = id => typeof id === "string" && /^[A-Za-z0-9_-]{43}$/.test(id);
const owned = (doc,id) => isId(id) && doc.id.startsWith("kdt_" + id + "_");

async function remove(db,docs) {
  for (let i=0; i<docs.length; i+=8) {
    const batch = db.batch();
    for (const doc of docs.slice(i,i+8)) batch.delete(doc.ref);
    await batch.commit();
  }
}

// 조각 본문을 내려받지 않고 정리한다. 다른 작업의 파일과 원본 스냅샷은 건드리지 않는다.
export async function clearScriptParts(db,id) {
  valid(isId(id));
  const {docs} = await pieces(db).where("jobId","==",id).select().get();
  await remove(db,docs.filter(doc => owned(doc,id)));
}

// Firestore TTL이 꺼져 있어도 예약 백업 때 만료된 조각을 회수한다.
export async function clearExpiredScriptParts(db) {
  const {docs} = await pieces(db).where("expiresAt","<=",new Date()).limit(120).select("jobId").get();
  await remove(db,docs.filter(doc => owned(doc,doc.data()?.jobId)));
}

// 작업마다 한 번만 봉인한다. 전송을 재개할 때는 같은 작업의 기존 조각과 검증값을 사용한다.
export async function stageScriptFile(db,{id,snapId,key,check},{collect=snapshotBundle}={}) {
  valid(isId(id));
  valid(typeof check === "function" && typeof key === "string" && /^[a-f0-9]{64}$/i.test(key));
  valid(typeof snapId === "string" && /^\d{8}-\d{4}-\d{5}-[a-f0-9]{12}$/.test(snapId));
  valid(await check() === true);
  const bundle = await collect(db,snapId);
  valid(bundle?.snapId === snapId);
  valid(await check() === true);
  const bytes = await sealBundle(bundle,key);
  valid(bytes.length > 0 && bytes.length <= MAX_FILE);
  valid(isDeepStrictEqual((await unsealBundle(bytes,key)).bundle,bundle));
  const collection = pieces(db);
  const expiresAt = new Date(Date.now()+TTL);
  const parts = [];
  try {
    for (let offset=0; offset<bytes.length; offset+=READ_PART) {
      const part = bytes.subarray(offset,offset+READ_PART);
      const index = parts.length;
      const batch = db.batch();
      for (let start=0; start<part.length; start+=PIECE) {
        const sequence = start / PIECE;
        const data = Buffer.from(part.subarray(start,start+PIECE));
        batch.set(collection.doc(name(id,index,sequence)),{jobId:id,index,sequence,data,expiresAt});
      }
      valid(await check() === true);
      await batch.commit();
      parts.push({size:part.length,sha256:digest(part)});
    }
    valid(await check() === true);
    return {year:bundle.year,count:bundle.count,parts};
  } catch {
    // 쓰기 응답이 유실됐거나 마지막 쓰기 도중 연결이 해제돼도 같은 작업만 회수한다.
    await clearScriptParts(db,id);
    throw new Error("암호화 백업을 준비하지 못했습니다.");
  }
}

export async function readScriptPart(db,id,index,part) {
  valid(isId(id));
  valid(Number.isSafeInteger(index) && index >= 0 && index < Math.ceil(MAX_FILE/READ_PART));
  valid(Number.isSafeInteger(part?.size) && part.size > 0 && part.size <= READ_PART &&
    index*READ_PART+part.size <= MAX_FILE && typeof part.sha256 === "string" && /^[a-f0-9]{64}$/.test(part.sha256));
  const collection = pieces(db);
  const refs = Array.from({length:Math.ceil(part.size/PIECE)},(_,n)=>collection.doc(name(id,index,n)));
  const result = await db.getAll(...refs);
  const found = new Map(result.map(doc => [doc.id,doc]));
  valid(result.length === refs.length && found.size === refs.length);
  const bytes = Buffer.concat(refs.map((ref,n)=>{
    const doc = found.get(ref.id);
    valid(doc?.exists);
    const piece = doc.data();
    valid(piece?.jobId === id && piece.index === index && piece.sequence === n);
    const expires = piece.expiresAt instanceof Date ? +piece.expiresAt : piece.expiresAt?.toMillis?.();
    valid(Number.isFinite(expires) && expires > Date.now());
    valid(piece.data instanceof Uint8Array && piece.data.length === Math.min(PIECE,part.size-n*PIECE));
    return piece.data;
  }));
  valid(bytes.length === part.size && digest(bytes) === part.sha256);
  return bytes.toString("base64");
}
