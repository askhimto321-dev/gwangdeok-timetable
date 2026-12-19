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
export async function openLocalBundle(file,key) {
  if (!file?.size || file.size > MAX_FILE) throw new Error("64MB 이하의 KDTIME 백업 파일을 선택하세요.");
  const bytes = new Uint8Array(await file.arrayBuffer());
  return (await unsealBundle(bytes,key.trim())).bundle;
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
