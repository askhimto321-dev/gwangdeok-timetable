import { getAuthSession } from "./authClient.js";
import { READ_PART } from "./driveCodec.js";
import { WORK_YEAR, assertWorkYear } from "./schoolYear.js";

const unavailable = "검사 결과를 확인하지 못했습니다. 잠시 뒤 다시 시도하세요.";
const expired = "로그인 상태를 확인한 뒤 다시 시도하세요.";
const invalid = "이 연결에서 만든 올해의 암호화 백업 파일(.kdt)을 선택하세요.";
const countFields = ["total","restored","identical","normalized","different","missing","empty","linked","repeated","safety","sourceCount"];

async function encode(file) {
  if (!file?.size) throw new Error(invalid);
  if (file.size > READ_PART) throw new Error("3MB 이하의 파일 한 개만 검사할 수 있습니다. 분할 백업은 내려받은 파일 열기에서 확인하세요.");
  const bytes = new Uint8Array(await file.arrayBuffer().catch(()=>{throw new Error("파일을 읽지 못했습니다. 다시 선택하세요.");}));
  const marker = new TextEncoder().encode("KDTIME-KDT-1\n");
  if (bytes.length <= marker.length+28 || !marker.every((n,i)=>bytes[i]===n)) throw new Error(invalid);
  const chunks=[];
  for (let i=0; i<bytes.length; i+=16384)
    chunks.push(String.fromCharCode(...bytes.subarray(i,i+16384)));
  return btoa(chunks.join(""));
}

export async function checkDriveFile(file,revision,signal) {
  assertWorkYear();
  const session = getAuthSession();
  if (!session || !revision) throw new Error(expired);
  const data = await encode(file);
  assertWorkYear();
  if (getAuthSession()!==session || signal?.aborted) throw new Error(expired);
  const response = await fetch("/api/backup/script-check",{
    method:"POST", credentials:"same-origin", cache:"no-store", redirect:"error", signal,
    headers:{"content-type":"application/json"},
    body:JSON.stringify({op:"verify",session,workYear:WORK_YEAR,revision,data}),
  }).catch(()=>{throw new Error(unavailable);});
  const result = await response.json().catch(()=>null);
  assertWorkYear();
  if (getAuthSession()!==session || signal?.aborted) throw new Error(expired);
  if (!response.ok || result?.ok!==true) {
    if ([400,422].includes(response.status)) throw new Error(invalid);
    if ([401,403].includes(response.status)) throw new Error("드라이브를 연결한 관리자 계정으로 로그인하세요.");
    if (response.status===409) throw new Error("학년도와 연결 상태를 다시 확인하세요. 새로고침 후 다시 검사하세요.");
    throw new Error(unavailable);
  }
  if (result.year!==WORK_YEAR || !Number.isFinite(Date.parse(result.exportedAt)) ||
      typeof result.passed!=="boolean" || typeof result.issue!=="string" ||
      !["match","missing","different","unavailable"].includes(result.source) ||
      countFields.some(k=>!Number.isSafeInteger(result[k]) || result[k]<0) ||
      (result.passed && (result.source!=="match" || !result.total || result.different || result.missing ||
        result.empty || result.restored!==result.total || result.identical+result.normalized!==result.total ||
        result.repeated!==result.total || result.safety!==result.total || result.sourceCount!==result.total)))
    throw new Error(unavailable);
  return result;
}
