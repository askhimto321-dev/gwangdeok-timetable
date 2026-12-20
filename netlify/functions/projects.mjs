import { createHash, randomUUID } from "node:crypto";
import { admin, HttpError, json } from "../lib/kdServer.mjs";
import { requireSession, sessionRoles } from "../lib/session.mjs";
import { decodeStoredJson } from "../lib/kv.mjs";
import { schoolStorageKey, schoolYearAt } from "../../src/yearScope.js";
import { currentStudentAccounts } from "../../src/studentAccountYear.js";
import { rosterName } from "../../src/studentYearLinks.js";
import { defaultRules } from "../../src/projectRules.js";
import { MAX_PHOTOS, normalizeProjectPhotos } from "../../src/projectPhotos.js";
import { applyProjectAction, isProjectReviewer, projectView } from "../../src/projectFlow.js";

const text = value => typeof value === "string" ? value.normalize("NFC").trim() : "";
const valid = ok => { if (!ok) throw new HttpError(409,"프로젝트 자료 또는 학년도별 명단과 일정을 확인하세요."); };
const denied = () => new HttpError(403,"프로젝트 이용 권한과 현재 학년도 계정을 확인하세요.");
const curriculum = name => text(name).replace(/\s/g,"") === "교육과정부";
// 로그인 학년도는 그대로 둔다. 개시 전 관리자의 명시적인 2027 준비 요청만 별도 허용한다.
const permittedYear = (workYear,prepareYear,clock) => {
  if (workYear !== schoolYearAt(clock()) ||
      (prepareYear === undefined ? workYear < 2027 : workYear !== 2026 || prepareYear !== 2027))
    throw new HttpError(409,"프로젝트 학년도가 변경되었거나 현재 열 수 없습니다. 새로고침하세요.");
};

// 관리자의 학생 화면 전환이나 요청 본문의 역할·학번을 권한 근거로 사용하지 않는다.
function identity(who,year) {
  if (!who?.kind || who.id == null || !String(who.id).trim()) throw denied();
  const id = String(who.id);
  const accounts = who.accounts || {};
  if (who.kind === "students" || (who.kind === "monitors" && who.extras?.some(r=>r.kind==="students" && String(r.id)===id))) {
    const student = currentStudentAccounts(accounts.students,year).find(row=>String(row.id)===id);
    if (!student || !text(student.name) ||
        (student.class != null && student.class !== "" && +student.class !== +id.slice(1,3)) ||
        (student.number != null && student.number !== "" && +student.number !== +id.slice(3))) throw denied();
    return {id,sid:id,name:text(student.name),teacher:false,student:true,reviewer:false,admin:false};
  }
  const roles = sessionRoles(who).filter(role => role.id === id);
  const has = kind => roles.some(role => role.kind === kind);
  const teacher = (has("teacher") || (has("admin") && who.entry?.viaTeacher)) &&
    accounts.teacher?.find(row=>String(row.id)===id);
  const dept = has("departments") && accounts.departments?.find(row=>String(row.id)===id);
  const reviewer = has("admin") || curriculum(dept?.name) || curriculum(teacher?.department);
  if (!teacher && !reviewer) throw denied();
  return {id,name:text(teacher?.name) || text(who.entry?.name) || id,teacher:!!teacher,student:false,reviewer,admin:has("admin")};
}

function listRoster(source,year) {
  const ids = new Set(), excluded = new Set(), roster = [];
  for (const [term,rows] of Object.entries(source)) {
    if (!/^[123]-(sem)?[12]$/.test(term)) continue;
    valid(rows && typeof rows === "object" && !Array.isArray(rows));
    for (const [sid,row] of Object.entries(rows)) {
      ids.add(sid);
      if (!/^[123]\d{4}$/.test(sid) || term[0]!==sid[0] || !+sid.slice(1,3) || +sid.slice(1,3)>30 ||
          !+sid.slice(3) || (row?.grade!=null && Number(row.grade)!==+sid[0])) excluded.add(sid);
    }
  }
  // 이름이 충돌하는 학번은 양 학기에서 모두 제외한다. 다른 학생의 입력과 조회는 유지한다.
  for (const sid of [...ids].sort()) {
    if (excluded.has(sid)) continue;
    try { roster.push({sid,name:rosterName(source,sid,year,1)}); }
    catch { excluded.add(sid); }
  }
  return {roster,rosterExcluded:excluded.size};
}

async function schoolData(db,tx,year,key) {
  const docId = schoolStorageKey(key,year);
  const doc = await tx.get(db.collection("kd_timetable_kv").doc(docId));
  if (!doc.exists) return {};
  const value = await decodeStoredJson(db,docId,doc.data());
  valid(value && typeof value === "object" && !Array.isArray(value));
  return value;
}

// 규칙의 요일별 시간표에는 중첩 배열이 있어 JSON으로 저장한다.
// 학년도 문서를 매번 함께 갱신해 두 교사의 동시 신청도 최신 목록으로 다시 검사한다.
function encoded(value) {
  const json = JSON.stringify(value);
  if (Buffer.byteLength(json) > 900*1024)
    throw new HttpError(413,"입력한 자료가 한 문서의 저장 한도를 넘었습니다.");
  return json;
}

// 사진과 본문은 각각 900 KiB 이내다. 길이 헤더가 없어도 실제 전송량으로 제한한다.
async function projectRequest(req) {
  if (req.method!=="POST") throw new HttpError(405,"POST만 받습니다.");
  const max=2*1024*1024;
  const tooLarge=()=>new HttpError(413,"보고서와 사진의 크기를 줄여 다시 시도하세요.");
  if (Number(req.headers.get("content-length"))>max) throw tooLarge();
  const chunks=[];
  let size=0;
  for await (const chunk of req.body ?? []) {
    size+=chunk.byteLength;
    if (size>max) throw tooLarge();
    chunks.push(chunk);
  }
  try {
    return JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(Buffer.concat(chunks)));
  } catch { throw new HttpError(400,"요청 형식이 올바르지 않습니다."); }
}

function projectRules(meta) {
  const rules=meta.rulesRevision ? JSON.parse(meta.rules) : defaultRules();
  valid(rules && typeof rules==="object" && !Array.isArray(rules));
  valid(rules.reviewerIds==null || Array.isArray(rules.reviewerIds));
  return rules;
}

function projectRecord(row,id,year) {
  const p=JSON.parse(row.data().value);
  valid(p.year===year && p.id===id && Number.isSafeInteger(p.revision) && p.revision>0);
  // 목록에는 사진 파일과 설명이 들어가지 않는다. 첨부의 마지막 수정 버전만 남긴다.
  valid(!Object.hasOwn(p,"photos"));
  if (Object.hasOwn(p,"photoCount"))
    valid(Number.isInteger(p.photoCount) && p.photoCount>=0 && p.photoCount<=MAX_PHOTOS);
  if (p.photoCount)
    valid(Number.isSafeInteger(p.photoRevision) && p.photoRevision>0 && p.photoRevision<=p.revision);
  return p;
}

async function readPhotos(tx,root,p) {
  if (!p.photoCount) return [];
  const record=await tx.get(root.collection("photos").doc(p.id));
  const saved=record.exists && JSON.parse(record.data().value);
  if (!saved || saved.year!==p.year || saved.id!==p.id || saved.revision!==p.photoRevision ||
      !Array.isArray(saved.photos) || saved.photos.length!==p.photoCount)
    throw new HttpError(409,"보고서와 사진 정보가 일치하지 않습니다. 새로고침 후 다시 확인하세요.");
  return normalizeProjectPhotos(saved.photos);
}

// 해당 보고서와 검토 권한만 조회한다. 권한이나 화면 버전이 다르면 파일도 읽지 않는다.
async function photoView(tx,root,body,actor,year,prepare) {
  const {id,revision}=body;
  if (actor.student || typeof id!=="string" || !/^[a-zA-Z0-9_-]{1,90}$/.test(id)) throw denied();
  const [parent,row]=await Promise.all([tx.get(root),tx.get(root.collection("projects").doc(id))]);
  if (!parent.exists || !row.exists) throw denied();
  const p=projectRecord(row,id,year), meta=parent.data();
  valid(meta.year===year && Number.isSafeInteger(meta.rulesRevision) && meta.rulesRevision>=0);
  const reviewer=isProjectReviewer({rules:projectRules(meta)},actor);
  if (!reviewer && !(actor.teacher && actor.id===p.teacherId)) throw denied();
  if (revision!==p.revision) throw new HttpError(409,"보고서가 수정되었습니다. 새로 조회한 뒤 사진을 확인하세요.");
  return {ok:true,year,prepare,actor:{...actor,reviewer},id,revision,photos:await readPhotos(tx,root,p)};
}

const lookup=op=>["list","photos","previousRoster","checkRequest"].includes(op);
const digest=value=>createHash("sha256").update(JSON.stringify(value)).digest("hex");

const catalogue=(tx,root,receipt)=>Promise.all([
  tx.get(root),tx.get(root.collection("projects")),receipt && tx.get(receipt),
]);
// 여러 요청이 목록 전체의 읽기 잠금을 잡고 동시에 쓰기를 기다리면 모두 중단될 수 있다.
// 프로젝트·규칙·사진·저장 확인 기록은 항상 학년도 문서와 원자적으로 변경된다.
// 조회 전용 스냅샷으로 검사한 뒤 해당 학년도 문서의 updateTime이 그대로일 때만 쓴다.
// 명단과 학사일정은 기존대로 쓰기 트랜잭션 안에서 다시 읽는다.
function projectTransactions(){
  const tails=new Map();
  return async (db,root,receipt,op,checkYear,run)=>{
    if(lookup(op)) return db.runTransaction(run,{readOnly:true});
    const previous=tails.get(root.path) || Promise.resolve();
    const start=Date.now();
    const task=previous.then(async()=>{
      for(let i=0;i<14 && Date.now()-start<14000;i++){
        checkYear();
        try {
          const snapshot=await db.runTransaction(tx=>catalogue(tx,root,receipt),{readOnly:true});
          return await db.runTransaction(tx=>run(tx,snapshot),{maxAttempts:1});
        }
        catch(error){
          // ALREADY_EXISTS, FAILED_PRECONDITION, ABORTED만 전체 재검사한다.
          if(![6,9,10].includes(error.code) || i===13)throw error;
          await new Promise(done=>setTimeout(done,40+Math.random()*Math.min(1200,100*2**i)));
        }
      }
      throw new HttpError(503,"저장 요청이 많습니다. 잠시 후 저장 여부를 확인하세요.");
    });
    const tail=task.then(()=>{},()=>{});
    tails.set(root.path,tail);
    try{return await task;}
    finally{if(tails.get(root.path)===tail)tails.delete(root.path);}
  };
}

export function projectsHandler({authenticate=requireSession,store=admin,clock=()=>new Date(),
  apply=applyProjectAction,view=projectView}={}) {
  const transact=projectTransactions();
  return async req=>{
    try {
      if (req.headers.get("origin") !== new URL(req.url).origin) throw denied();
      if (req.headers.get("content-type")?.split(";")[0].trim().toLowerCase()!=="application/json")
        throw new HttpError(415,"JSON 요청만 받습니다.");
      const body = await projectRequest(req);
      const workYear = body?.workYear, prepareYear = body?.prepareYear;
      const checkYear = ()=>permittedYear(workYear,prepareYear,clock);
      checkYear();
      const prepare = prepareYear !== undefined, year = prepare ? prepareYear : workYear;
      if (!text(body.session)) throw new HttpError(401,"다시 로그인하세요.");
      const who = await authenticate(body.session);
      const actor = identity(who,workYear);
      if (prepare && !actor.admin) throw denied();
      const loadPrevious=body.op==="previousRoster";
      const checkPrevious=body.op==="apply" && !!body.project?.previousMembers?.length;
      if ((loadPrevious || checkPrevious) && (!prepare || !actor.admin)) throw denied();
      const teachers = (who.accounts?.teacher || []).filter(t=>t?.id && text(t.name))
        .map(t=>({id:String(t.id),name:text(t.name)}));
      valid(new Set(teachers.map(t=>t.id)).size===teachers.length);
      checkYear();
      const {db} = store();
      const root = db.collection("kd_auth").doc("projects_"+year);
      const entries = root.collection("projects");
      const id = randomUUID();
      // 세션과 학생·사진 원문은 영수증에 기록하지 않는다. 조회도 매번 본인과
      // 현재 권한을 재확인하고 현재 화면용 데이터만 반환한다.
      const checking=body.op==="checkRequest";
      let receipt, signature;
      if(checking || (!lookup(body.op) && body.requestId!==undefined)){
        if(actor.student)throw denied();
        if(typeof body.requestId!=="string" || !/^[a-zA-Z0-9_-]{16,80}$/.test(body.requestId))
          throw new HttpError(400,"저장 요청 번호를 확인하세요.");
        const key=digest([workYear,year,who.kind,actor.id,body.requestId]);
        receipt=root.collection("requests").doc(key);
        const {session,...payload}=body;
        if(!checking)signature=digest(payload);
      }
      const result = await transact(db,root,receipt,body.op,checkYear,async (tx,snapshot)=>{
        checkYear();
        if (body.op==="photos") {
          const result=await photoView(tx,root,body,actor,year,prepare);
          checkYear();
          return result;
        }
        // 요청한 경우에만 구학년도 명단을 읽고, 저장 시 같은 트랜잭션에서 재확인한다.
        const priorList=(loadPrevious || checkPrevious)
          ? listRoster(await schoolData(db,tx,workYear,"kd_roster"),workYear) : null;
        checkYear();
        if(loadPrevious) return {ok:true,prepare,year,actor,rosterYear:workYear,...priorList};
        const [[parent,rows,saved],source,calendar] = await Promise.all([
          snapshot || catalogue(tx,root,receipt),schoolData(db,tx,year,"kd_roster"),
          schoolData(db,tx,year,"kd_academic_calendar"),
        ]);
        const metadata = parent.exists ? parent.data() : {year,count:0,rulesRevision:0,revision:0};
        valid(metadata.year===year && metadata.count===rows.docs.length &&
          Number.isSafeInteger(metadata.rulesRevision) && metadata.rulesRevision>=0 &&
          Number.isSafeInteger(metadata.revision) && metadata.revision>=0);
        const {roster,rosterExcluded} = listRoster(source,year);
        if (actor.student && !roster.some(r=>r.sid===actor.sid && r.name===actor.name)) throw denied();
        const events = calendar.events ?? [];
        valid(Array.isArray(events));
        const projects = rows.docs.map(row=>projectRecord(row,row.id,year));
        const rules = projectRules(metadata);
        const state = {year,projects,rules,rulesRevision:metadata.rulesRevision};
        const context = {year,prepare,actor,teachers,previousRoster:priorList?.roster,roster,rosterExcluded,events,now:new Date(clock()).toISOString(),id};
        checkYear();
        if (body.op==="list") return view(state,context);
        if(receipt){
          checkYear();
          if(saved.exists){
            const {hash,savedId,revision}=saved.data();
            if(!checking && hash!==signature)
              throw new HttpError(409,"같은 요청 번호의 내용이 다릅니다. 최신 내역을 확인하세요.");
            const current=view({...state,savedId},context);
            const p=savedId && current.projects.find(p=>p.id===savedId);
            if(savedId ? !p : !current.actor.reviewer)throw denied();
            if((savedId?p.revision:current.rulesRevision)!==revision)
              throw new HttpError(409,"이미 저장한 뒤 다른 수정이 있었습니다. 최신 내역을 확인하세요.");
            return {...current,recorded:true};
          }
          if(checking)return {ok:true,year,prepare,actor,recorded:false};
        }
        const next = apply(state,context,body);
        checkYear();
        if (body.op==="rules") {
          valid(next.rulesRevision===state.rulesRevision+1);
        } else {
          const project = next.projects.find(p=>p.id===next.savedId);
          const prior = projects.find(p=>p.id===next.savedId);
          valid(project && project.year===year && (prior || project.id===id) &&
            project.revision===(prior?.revision || 0)+1);
          // 제출·검토 전 기존 첨부가 유실되지 않았는지 확인한다. 사진 변경은 보고서와
          // 같은 트랜잭션에서만 수행하고 응답이나 목록 문서에 원본을 싣지 않는다.
          if (prior?.photoCount && ["saveReport","submitReport","review","approve"].includes(body.op)) {
            await readPhotos(tx,root,prior);
            checkYear();
          }
          if (Object.hasOwn(project,"photos")) {
            valid(["saveReport","submitReport"].includes(body.op) && project.photos.length===project.photoCount);
            const ref=root.collection("photos").doc(project.id);
            if (project.photoCount) {
              project.photoRevision=project.revision;
              tx.set(ref,{value:encoded({id:project.id,year,revision:project.revision,photos:project.photos})});
            } else {
              delete project.photoRevision;
              if (prior?.photoCount) tx.delete(ref);
            }
            delete project.photos;
          }
          tx.set(entries.doc(project.id),{value:encoded(project)});
        }
        const changed={year,revision:metadata.revision+1,count:next.projects.length,
          rulesRevision:next.rulesRevision,rules:encoded(next.rules)};
        if(parent.exists)tx.update(root,changed,{lastUpdateTime:parent.updateTime});
        else tx.create(root,changed);
        if(receipt){
          const revision=body.op==="rules"?next.rulesRevision:next.projects.find(p=>p.id===next.savedId).revision;
          tx.set(receipt,{hash:signature,savedId:next.savedId,revision});
        }
        return view(next,context);
      });
      return json(result);
    } catch (error) {
      if (error instanceof HttpError) return json({ok:false,error:error.message},error.status);
      if (error?.projectError===true) return json({ok:false,error:error.message},409);
      // 파싱 오류에 학생 기록이 담길 수 있어 원문을 기록하거나 반환하지 않는다.
      return json({ok:false,error:"프로젝트 자료를 확인하지 못했습니다. 새로고침 후 다시 시도하세요."},503);
    }
  };
}
export default projectsHandler();
export const config = {path:"/api/projects"};
