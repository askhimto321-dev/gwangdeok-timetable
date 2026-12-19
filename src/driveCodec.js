// 서버와 오프라인 열람기에서 같은 형식만 읽는다. 헤더·본문을 모두 인증하고 나서 압축을 푼다.
import { activeBackupKey, FIRST_YEAR, schoolYearAt } from "./schoolYear.js";

const encoder = new TextEncoder();
const marker = encoder.encode("KDTIME-KDT-1\n");
export const MAX_FILE = 64 * 1024 * 1024;
const MAX_TEXT = 192 * 1024 * 1024;
export const READ_PART = 3 * 1024 * 1024;
const invalid = () => new Error("KDTIME 백업 파일의 형식과 복구 키를 확인하세요.");
const valid = ok => { if (!ok) throw invalid(); };

export function validateBundle(b) {
  const ms = Date.parse(b?.exportedAt);
  valid(b?.site === "kdtime" && b.version === 1 && Number.isFinite(ms) &&
    new Date(ms).toISOString() === b.exportedAt && schoolYearAt(ms) === b.year && b.year >= FIRST_YEAR);
  const k = new Date(ms + 9*3600000).toISOString().replace(/[-:.TZ]/g,"");
  valid(typeof b.snapId === "string" && /^\d{8}-\d{4}-\d{5}-[a-f0-9]{12}$/.test(b.snapId) &&
    b.snapId.startsWith(k.slice(0,8)+"-"+k.slice(8,12)+"-"+k.slice(12)+"-"));
  valid(b.data && typeof b.data === "object" && !Array.isArray(b.data) && b.count > 0 &&
    b.count === Object.keys(b.data).length && Object.keys(b.data).every(key=>activeBackupKey(key,b.year)));
  return b;
}
async function transform(bytes, stream, max) {
  const reader = new Blob([bytes]).stream().pipeThrough(stream).getReader();
  const parts = [];
  let size = 0;
  for (;;) {
    const {done,value} = await reader.read();
    if (done) break;
    size += value.length;
    if (size > max) {
      await reader.cancel();
      throw new Error("백업 파일이 처리 가능한 크기를 초과했습니다.");
    }
    parts.push(value);
  }
  return new Uint8Array(await new Blob(parts).arrayBuffer());
}
async function keyFor(hex, op) {
  valid(typeof hex === "string" && /^[0-9a-f]{64}$/i.test(hex));
  const raw = Uint8Array.from(hex.match(/../g), s=>parseInt(s,16));
  try { return await crypto.subtle.importKey("raw",raw,"AES-GCM",false,[op]); }
  finally { raw.fill(0); }
}
export async function sealBundle(bundle, hex) {
  const text = encoder.encode(JSON.stringify(validateBundle(bundle)));
  valid(text.length <= MAX_TEXT);
  const packed = await transform(text,new CompressionStream("gzip"),MAX_FILE-64);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cipher = await crypto.subtle.encrypt({name:"AES-GCM",iv,additionalData:marker},
    await keyFor(hex,"encrypt"),packed);
  return new Uint8Array(await new Blob([marker,iv,cipher]).arrayBuffer());
}
export async function unpackBundle(bytes) {
  try {
    valid(bytes?.byteLength > 0 && bytes.byteLength <= MAX_FILE);
    const text = await transform(bytes,new DecompressionStream("gzip"),MAX_TEXT);
    return validateBundle(JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(text)));
  } catch { throw invalid(); }
}
export async function unsealBundle(bytes,hex) {
  try {
    const offset = marker.length+12;
    valid(bytes instanceof Uint8Array && bytes.length > offset+16 && bytes.length <= MAX_FILE &&
      marker.every((n,i)=>bytes[i]===n));
    const packed = new Uint8Array(await crypto.subtle.decrypt({
      name:"AES-GCM",iv:bytes.subarray(marker.length,offset),additionalData:marker,
    },await keyFor(hex,"decrypt"),bytes.subarray(offset)));
    return {packed,bundle:await unpackBundle(packed)};
  } catch { throw invalid(); }
}
