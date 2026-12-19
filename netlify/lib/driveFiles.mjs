// 지정된 폴더에서만 작업한다. 기존 파일의 본문·이름·권한은 수정하지 않는다.
import { createHash } from "node:crypto";
import { FIRST_YEAR } from "../../src/yearScope.js";

const HOST = "https://www.googleapis.com";
const API = "/drive/v3/files";
const FOLDER = "application/vnd.google-apps.folder";
const TYPES = { backup:"application/octet-stream", excel:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" };
const MAX_BYTES = 64 * 1024 * 1024;
const CHUNK = 8 * 1024 * 1024;
const FIELDS = "id,name,mimeType,parents,trashed,driveId,ownedByMe,shared,appProperties,size,sha256Checksum,md5Checksum,capabilities(canListChildren,canAddChildren,canDownload)";
const WITH_PERMISSIONS = FIELDS+",permissions(type,role)";
const PRIVATE_ONLY = "개인 내 드라이브의 소유자 1명만 접근할 수 있어야 합니다. 공개 링크와 모든 공유 권한을 해제하세요.";
const idOK = id => typeof id === "string" && /^[A-Za-z0-9_-]{1,256}$/.test(id);
const hash = (bytes,algorithm="sha256") => createHash(algorithm).update(bytes).digest("hex");
const check = (ok,message="드라이브 자료의 위치 또는 검증값을 확인할 수 없습니다.") => {
  if (!ok) throw new Error(message);
};
function validateYear(year) {
  check(Number.isInteger(year) && year>=FIRST_YEAR && year<=9999,"백업 학년도를 확인하세요.");
}
function fileName(year,snapId,kind) {
  const m = typeof snapId==="string" && /^(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})-(\d{2})(\d{3})-([a-f0-9]{12})$/.exec(snapId);
  check(m && typeof kind==="string" && Object.hasOwn(TYPES,kind),"백업 회차와 파일 종류를 확인하세요.");
  const [,y,month,day,h,min,s,ms,suffix] = m;
  const at = y+"-"+month+"-"+day+"T"+h+":"+min+":"+s+"."+ms+"Z";
  // 회차 이름은 이미 한국 시각이다. 없는 날짜 및 다른 학년도 회차를 거른다.
  check(Number.isFinite(Date.parse(at)) && new Date(at).toISOString()===at && +y-(+month<3?1:0)===year,
    "백업 회차의 날짜와 학년도가 다릅니다.");
  return "KDTIME_"+year+"학년도_"+y+month+day+"_"+h+min+s+"_"+ms+"_"+suffix+(kind==="backup"?".kdt":".xlsx");
}

const isPrivate = file => file?.driveId==null && file?.ownedByMe===true && file?.shared===false;
const onlyOwner = rows => Array.isArray(rows) && rows.length===1 && rows[0]?.type==="user" && rows[0].role==="owner";
const isChild = (file,folder) => Array.isArray(file?.parents) && file.parents.length===1 && file.parents[0]===folder.id;
const tags = (year,kind) => ({kdtime:"v1",year:String(year),kind});
const marked = (file,year,kind) => Object.entries(tags(year,kind)).every(([k,v])=>file?.appProperties?.[k]===v);
function describe(file,folder,year,kind) {
  check(isPrivate(file),PRIVATE_ONLY);
  check(idOK(file?.id) && file.trashed===false && isChild(file,folder) && marked(file,year,kind));
  const {snapId,sha256,md5,size} = file.appProperties;
  check(file.mimeType===TYPES[kind] && file.name===fileName(year,snapId,kind) && file.capabilities?.canDownload===true);
  check(typeof size==="string" && /^[1-9]\d{0,7}$/.test(size) && +size<=MAX_BYTES && String(file.size)===size);
  // 이진 파일에서 Drive가 제공하는 검증값을 확인한다. SHA-256이 없는 경우에도
  // 내려받은 본문은 아래에서 앱에 기록한 SHA-256과 다시 비교한다.
  check(typeof sha256==="string" && /^[a-f0-9]{64}$/.test(sha256) && typeof md5==="string" && /^[a-f0-9]{32}$/.test(md5) &&
    (file.sha256Checksum || file.md5Checksum) &&
    (!file.sha256Checksum || file.sha256Checksum===sha256) && (!file.md5Checksum || file.md5Checksum===md5));
  return {id:file.id,name:file.name,size:+size,snapId,kind};
}

// 한 프로세스에서 같은 폴더를 동시에 만드는 일을 피한다. 다른 실행은 서버 예약 작업과
// 회차별 appProperties 대조로 중복을 막는다.
const queues = new Map();
async function exclusive(id,task) {
  const running = (queues.get(id) ?? Promise.resolve()).catch(()=>{}).then(task);
  queues.set(id,running);
  try { return await running; } finally { if (queues.get(id)===running) queues.delete(id); }
}

export function driveFiles({token,folderId,request=fetch}) {
  check(typeof token==="string" && /^[!-~]+$/.test(token) && idOK(folderId),"드라이브 연결 정보를 확인하세요.");
  const endpoint = (path,params={}) => HOST+path+"?"+new URLSearchParams({supportsAllDrives:"true",...params});
  async function send(url,{method="GET",headers,body}={}) {
    try {
      return await request(url,{method,headers:{Authorization:"Bearer "+token,...headers},body,
        redirect:"manual",signal:AbortSignal.timeout(60000)});
    } catch {
      // 외부 오류의 URL, 업로드 세션, 인증 정보, 응답 본문을 사용자나 로그에 노출하지 않는다.
      throw new Error("드라이브 통신을 완료하지 못했습니다. 연결을 다시 확인하세요.");
    }
  }
  function requireSuccess(res) {
    if (res?.status===401 || res?.status===403) throw new Error("드라이브 연결과 폴더 접근 권한을 확인하세요.");
    check(res?.status===200 || res?.status===201,"드라이브 요청을 완료하지 못했습니다. 잠시 후 다시 시도하세요.");
  }
  async function json(res) {
    requireSuccess(res);
    let data;
    try { data=await res.json(); } catch { /* 빈 응답은 성공으로 보지 않는다. */ }
    check(data && typeof data==="object" && !Array.isArray(data),"드라이브 응답을 확인할 수 없습니다.");
    return data;
  }
  async function pages(path,params,property) {
    const results=[], seen=new Set();
    let pageToken;
    do {
      const data=await json(await send(endpoint(path,{pageSize:"100",...params,...(pageToken?{pageToken}:{})})));
      check(Array.isArray(data[property]) && !data.incompleteSearch,"드라이브 목록을 끝까지 확인하지 못했습니다.");
      results.push(...data[property]);
      pageToken=data.nextPageToken;
      check(pageToken==null || (typeof pageToken==="string" && pageToken && !seen.has(pageToken)));
      seen.add(pageToken);
    } while(pageToken);
    return results;
  }
  async function metadata(id) {
    check(idOK(id));
    const file=await json(await send(endpoint(API+"/"+id,{fields:WITH_PERMISSIONS,includePermissionsForView:"published"})));
    check(file.id===id && file.trashed===false);
    check(isPrivate(file),PRIVATE_ONLY);
    // files.get에 전체 권한이 포함되지 않았을 때만 별도로 모든 페이지를 조회한다.
    const rows=file.permissions ?? await pages(API+"/"+id+"/permissions",{
      fields:"nextPageToken,permissions(type,role)",includePermissionsForView:"published",
    },"permissions");
    check(onlyOwner(rows),PRIVATE_ONLY);
    return file;
  }
  function folderAccess(folder,write) {
    check(folder.mimeType===FOLDER && typeof folder.name==="string" && folder.name.trim() &&
      folder.capabilities?.canListChildren===true &&
      (!write || folder.capabilities.canAddChildren===true),"드라이브 폴더의 조회·추가 권한을 확인하세요.");
    return folder;
  }
  async function root(write) {
    const folder=await metadata(folderId);
    check(folder.appProperties?.kdtime==="v1" && folder.appProperties?.kind==="root",
      "KDTIME에서 만든 전용 백업 폴더인지 확인하세요.");
    return folderAccess(folder,write);
  }
  const children = (folder,query) => pages(API,{
    q:"'"+folder.id+"' in parents and trashed = false and "+query,
    spaces:"drive",corpora:"user",includeItemsFromAllDrives:"false",includePermissionsForView:"published",
    fields:"nextPageToken,incompleteSearch,files("+WITH_PERMISSIONS+")",
  },"files");
  const create = (url,meta,headers={}) => send(url,{method:"POST",headers:{"Content-Type":"application/json; charset=UTF-8",...headers},
    body:JSON.stringify(meta)});
  const createFields = {fields:FIELDS,ignoreDefaultVisibility:"true"};
  function verifyFolder(folder,parent,year,write) {
    check(folder.name==="KDTIME_"+year+"학년도" && isChild(folder,parent) && marked(folder,year,"folder"),
      "같은 이름의 폴더가 KDTIME에서 만든 학년도 폴더인지 확인하세요.");
    return folderAccess(folder,write);
  }
  async function yearFolder(year,write=false) {
    validateYear(year);
    const parent=await root(write);
    const name="KDTIME_"+year+"학년도";
    const matches=await children(parent,"mimeType = '"+FOLDER+"' and name = '"+name+"'");
    check(matches.length<=1,"같은 이름의 학년도 폴더가 여러 개입니다. 폴더를 확인하세요.");
    let [found]=matches;
    if (!matches.length) {
      if (!write) return null;
      found=await json(await create(endpoint(API,createFields),{
        name,parents:[parent.id],mimeType:FOLDER,appProperties:tags(year,"folder"),
      }));
    }
    return verifyFolder(await metadata(found?.id),parent,year,write);
  }
  // 전송 중 폴더 이동·공유 설정 변경이 생긴 경우에도 성공으로 보고하지 않는다.
  async function verifyPath(id,folder,year) {
    const [parent,current,file]=await Promise.all([root(false),metadata(folder.id),metadata(id)]);
    verifyFolder(current,parent,year,false);
    return file;
  }

  // 새 파일 생성 세션에만 PUT한다. 전송 중 응답을 잃으면 서버가 받은 범위를 조회하고
  // 이어 보낸다. 외부 주소로 토큰을 전달하거나 기존 파일을 수정하는 경로는 허용하지 않는다.
  async function transfer(meta,bytes) {
    const start=await create(endpoint("/upload"+API,{...createFields,uploadType:"resumable"}),meta,{
      "X-Upload-Content-Type":meta.mimeType,"X-Upload-Content-Length":String(bytes.length),
    });
    requireSuccess(start);
    const location=start.headers?.get("location");
    const url=URL.canParse(location) && new URL(location);
    check(url && url.origin===HOST && !url.username && !url.password && url.pathname==="/upload"+API &&
      url.searchParams.get("upload_id"),"드라이브의 업로드 주소를 확인할 수 없습니다.");
    let offset=0, probe=false, tries=0, rounds=0;
    while (offset<bytes.length) {
      check(++rounds<=Math.ceil(bytes.length/CHUNK)*3+4,"드라이브 업로드가 반복 중단되었습니다.");
      const end=Math.min(offset+CHUNK,bytes.length);
      const res=await send(location,{method:"PUT",headers:{
        "Content-Type":meta.mimeType,
        "Content-Range":probe?"bytes */"+bytes.length:"bytes "+offset+"-"+(end-1)+"/"+bytes.length,
      },body:probe?Buffer.alloc(0):bytes.subarray(offset,end)}).catch(()=>null);
      if (!res || res.status>=500) {
        check(++tries<=2,"업로드 완료 여부를 확인하지 못했습니다. 같은 회차를 다시 확인하세요.");
        probe=true;
        continue;
      }
      if (res.status!==308) {
        check(probe || end===bytes.length);
        return json(res);
      }
      const range=res.headers.get("range");
      const next=range==null ? 0 : Number(/^bytes=0-(\d+)$/.exec(range)?.[1])+1;
      check(Number.isSafeInteger(next) && next>=offset && next<=end && next<bytes.length);
      if (next===offset) check(++tries<=2,"드라이브 업로드가 진행되지 않습니다.");
      else tries=0;
      offset=next;
      probe=false;
    }
  }
  async function upload({year,snapId,bytes,kind}) {
    validateYear(year);
    const name=fileName(year,snapId,kind);
    check(Buffer.isBuffer(bytes) && bytes.length>0 && bytes.length<=MAX_BYTES,"백업 파일의 크기를 확인하세요. (최대 64 MiB)");
    const folder=await yearFolder(year,true);
    const matches=await children(folder,"appProperties has { key='snapId' and value='"+snapId+"' } and "+
      "appProperties has { key='kind' and value='"+kind+"' }");
    check(matches.length<=1,"같은 회차의 파일이 여러 개입니다. 원본은 변경하지 않았습니다.");
    let [file]=matches;
    if (!matches.length) {
      const appProperties={...tags(year,kind),snapId,size:String(bytes.length),sha256:hash(bytes),md5:hash(bytes,"md5")};
      file=await transfer({name,parents:[folder.id],appProperties,mimeType:TYPES[kind]},bytes);
      describe(file,folder,year,kind);
      check(file.appProperties.sha256===appProperties.sha256 && file.appProperties.md5===appProperties.md5 &&
        +file.size===bytes.length,"업로드한 파일의 크기나 검증값이 다릅니다.");
    }
    const stored=await verifyPath(file?.id,folder,year);
    const item=describe(stored,folder,year,kind);
    check(item.snapId===snapId && stored.appProperties.sha256===file.appProperties?.sha256);
    return item;
  }
  async function list(year) {
    const folder=await yearFolder(year);
    const docs=folder ? await children(folder,"appProperties has { key='kind' and value='backup' }") : [];
    // 목록 응답에 권한 전체를 포함해 파일마다 추가 요청하지 않는다. 손상·권한 이상·중복 회차는 제외한다.
    const unique=new Map();
    for (const file of docs) {
      if (!onlyOwner(file?.permissions)) continue;
      let item;
      try { item=describe(file,folder,year,"backup"); } catch { continue; }
      unique.set(item.snapId,unique.has(item.snapId)?null:item);
    }
    const rows=[...unique.values()].filter(Boolean).sort((a,b)=>b.snapId.localeCompare(a.snapId));
    return {files:rows,skipped:docs.length-rows.length};
  }
  async function read({year,id,snapId}) {
    check(idOK(id));
    const folder=await yearFolder(year);
    check(folder);
    const file=await metadata(id);
    const item=describe(file,folder,year,"backup");
    check(snapId===undefined || snapId===item.snapId,"요청한 백업 회차와 파일의 회차가 다릅니다.");
    const res=await send(endpoint(API+"/"+id,{alt:"media"}));
    requireSuccess(res);
    const length=res.headers.get("content-length");
    check(res.body && (length==null || Number(length)===item.size));
    const bytes=Buffer.alloc(item.size);
    let offset=0;
    try {
      for await (const part of res.body) {
        if (offset+part.length>item.size) throw new Error();
        bytes.set(part,offset);
        offset+=part.length;
      }
    } catch { throw new Error("드라이브 파일을 끝까지 읽지 못했습니다."); }
    check(offset===item.size && hash(bytes)===file.appProperties.sha256,"복구 파일의 크기나 검증값이 일치하지 않습니다.");
    const current=await verifyPath(id,folder,year);
    check(describe(current,folder,year,"backup").snapId===item.snapId && current.appProperties.sha256===file.appProperties.sha256);
    return bytes;
  }
  return {
    async check() {
      const folder=await root(true);
      return {name:folder.name,shared:false};
    },
    upload:params=>exclusive(folderId,()=>upload(params)),list,read,
  };
}
