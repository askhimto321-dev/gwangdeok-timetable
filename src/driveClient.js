import { getAuthSession } from "./authClient.js";
import { WORK_YEAR, assertWorkYear, schoolYearAt, activeBackupKey } from "./schoolYear.js";
import { MAX_FILE, READ_PART, unsealBundle, unpackBundle, validateBundle } from "./driveCodec.js";

export async function driveCall(op,args={}) {
  assertWorkYear();
  const res = await fetch("/api/backup/drive", {
    method:"POST",credentials:"same-origin",cache:"no-store",redirect:"error",
    headers:{"content-type":"application/json"},
    body:JSON.stringify({...args,op,session:getAuthSession(),workYear:WORK_YEAR}),
  });
  const result = await res.json().catch(()=>null);
  if (!res.ok || result?.ok!==true) throw new Error(result?.error || "드라이브 백업 서버에 연결하지 못했습니다.");
  assertWorkYear();
  return result;
}

// Apps Script 분할본은 파일 이름과 크기를 먼저 검사하고, 복호화 후 실제 회차를 다시 대조한다.
const localName = /^KDTIME_(\d{4})학년도_(\d{8}-\d{4}-\d{5}-[a-f0-9]{12})\.kdt(?:\.(\d{3})-of-(\d{3}))?$/;
const maxParts = Math.ceil(MAX_FILE / READ_PART);
export function localFilePlan(input) {
  const files = typeof input?.arrayBuffer === "function" ? [input] : Array.from(input ?? []);
  if (!files.length || files.length>maxParts) throw new Error(`백업 한 회차만 선택하세요. 최대 ${maxParts}개까지 열 수 있습니다.`);
  let size = 0, year, snapId, total;
  const ordered = [];
  for (const file of files) {
    if (!Number.isSafeInteger(file?.size) || file.size<1) throw new Error("빈 파일은 열 수 없습니다.");
    size += file.size;
    if (size>MAX_FILE) throw new Error("백업 한 회차의 전체 크기는 64MB 이하여야 합니다.");
    const name = (file.name ?? "").normalize("NFC");
    const match = localName.exec(name);
    // 기존 PC·웹 앱 백업과 이름을 바꾼 단일 .kdt도 계속 지원한다.
    if (files.length===1 && (/\.kdt$/i.test(name) || file.name===undefined))
      return match ? {files, size, year:Number(match[1]), snapId:match[2]} : {files, size};
    if (/\.zip$/i.test(name)) throw new Error("압축을 먼저 풀고 같은 회차의 백업 파일을 모두 선택하세요.");
    if (!match?.[3]) throw new Error(".kdt 파일 하나 또는 같은 회차의 분할 파일 전체를 원래 이름으로 선택하세요.");
    const index = Number(match[3]), count = Number(match[4]);
    if (count<2 || count>maxParts || index<1 || index>count)
      throw new Error("분할 번호가 올바르지 않습니다. 드라이브에서 다시 내려받으세요.");
    if (!total) {
      year = Number(match[1]);
      snapId = match[2];
      total = count;
    } else if (year!==Number(match[1]) || snapId!==match[2] || total!==count) {
      throw new Error("다른 학년도나 회차의 파일이 섞였습니다. 같은 백업의 조각만 선택하세요.");
    }
    if (ordered[index-1]) throw new Error(`${index}번 조각이 중복되었습니다. 각 조각을 한 번씩만 선택하세요.`);
    if (file.size>READ_PART || (index<count && file.size!==READ_PART))
      throw new Error(`${index}번 조각의 크기가 맞지 않습니다. 드라이브에서 다시 내려받으세요.`);
    ordered[index-1] = file;
  }
  if (files.length!==total) {
    const missing = Array.from({length:total},(_,i)=>i+1).filter(i=>!ordered[i-1]);
    throw new Error(`총 ${total}개 중 ${missing.join(", ")}번이 빠졌습니다. 모든 조각을 한 번에 선택하세요.`);
  }
  return {files:ordered, size, year, snapId};
}
export async function openLocalBundle(input,key) {
  const {files, size, year, snapId} = localFilePlan(input);
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const file of files) {
    const part = new Uint8Array(await file.arrayBuffer());
    if (part.byteLength!==file.size) throw new Error("백업 파일을 끝까지 읽지 못했습니다.");
    bytes.set(part,offset);
    offset += part.byteLength;
  }
  const {bundle} = await unsealBundle(bytes,key.trim());
  if (snapId && (bundle.year!==year || bundle.snapId!==snapId))
    throw new Error("파일 이름과 백업의 학년도 또는 회차가 일치하지 않습니다.");
  return bundle;
}

// 함수 응답 크기를 제한한다. 같은 회차의 모든 조각이 도착한 뒤에만 자료를 열 수 있다.
export async function loadDriveBundle({year,id,snapId:expected},call=driveCall) {
  const invalid = () => new Error("백업을 끝까지 읽지 못했습니다. 목록을 다시 조회하세요.");
  let packed, digest, snapId;
  for (let index=0; ; index++) {
    const part = await call("read",{year,id,snapId:expected,index});
    if (!index) {
      if (!Number.isSafeInteger(part.size) || part.size<1 || part.size>MAX_FILE) throw invalid();
      packed = new Uint8Array(part.size);
      digest = part.digest;
      snapId = part.snapId;
    }
    const start = index*READ_PART;
    if (part.index!==index || part.size!==packed.length || part.digest!==digest || part.snapId!==snapId ||
        typeof part.data!=="string" || part.data.length>READ_PART*4/3) throw invalid();
    const bytes = Uint8Array.from(atob(part.data),c=>c.charCodeAt(0));
    if (bytes.length!==Math.min(READ_PART,packed.length-start)) throw invalid();
    packed.set(bytes,start);
    if (start+bytes.length===packed.length) break;
  }
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256",packed));
  if (Array.from(hash,b=>b.toString(16).padStart(2,"0")).join("")!==digest) throw invalid();
  const bundle = await unpackBundle(packed);
  if (bundle.year!==year || bundle.snapId!==snapId || snapId!==expected) throw invalid();
  return bundle;
}

// 드라이브 설정을 기다리지 않고도 관리자가 검증된 최근 스냅샷을 직접 보관할 수 있다.
export async function latestLocalBundle(list,read,year=WORK_YEAR) {
  assertWorkYear(year);
  const snapshots=await list();
  const item=snapshots.find(s=>schoolYearAt(Date.parse(s.at))===year);
  if (!item?.manifestSha256) throw new Error("검증 가능한 최근 스냅샷이 없습니다. 아래에서 ‘지금 스냅샷 찍기’를 먼저 진행하세요.");
  const selected=item.keys.filter(row=>activeBackupKey(row.key,year));
  if (!selected.length || selected.reduce((sum,row)=>sum+row.bytes,0)>192*1024*1024)
    throw new Error("보관할 자료가 없거나 파일이 너무 큽니다.");
  const data={}, checks=new Map();
  for (let start=0;start<selected.length;start+=6) {
    const group=selected.slice(start,start+6);
    const values=await Promise.all(group.map(row=>read(item.id,row,checks)));
    group.forEach(({key},i)=>{
      if (values[i]===undefined) throw new Error("스냅샷의 일부 자료가 없습니다.");
      data[key]=values[i];
    });
  }
  assertWorkYear(year);
  if (!(await list()).some(s=>s.id===item.id && s.at===item.at && s.manifestSha256===item.manifestSha256))
    throw new Error("스냅샷 등록 상태가 바뀌었습니다. 다시 조회하세요.");
  return validateBundle({site:"kdtime",version:1,year,exportedAt:item.at,snapId:item.id,count:selected.length,data});
}
