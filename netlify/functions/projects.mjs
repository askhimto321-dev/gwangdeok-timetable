import { randomUUID } from "node:crypto";
import { admin, HttpError, json, readJson } from "../lib/kdServer.mjs";
import { requireSession, sessionRoles } from "../lib/session.mjs";
import { decodeStoredJson } from "../lib/kv.mjs";
import { schoolStorageKey, schoolYearAt } from "../../src/yearScope.js";
import { currentStudentAccounts } from "../../src/studentAccountYear.js";
import { rosterName } from "../../src/studentYearLinks.js";
import { defaultRules } from "../../src/projectRules.js";
import { applyProjectAction, projectView } from "../../src/projectFlow.js";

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

export function projectsHandler({authenticate=requireSession,store=admin,clock=()=>new Date(),
  apply=applyProjectAction,view=projectView}={}) {
  return async req=>{
    try {
      if (req.headers.get("origin") !== new URL(req.url).origin) throw denied();
      if (req.headers.get("content-type")?.split(";")[0].trim().toLowerCase()!=="application/json")
        throw new HttpError(415,"JSON 요청만 받습니다.");
      const body = await readJson(req);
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
      const result = await db.runTransaction(async tx=>{
        checkYear();
        // 요청한 경우에만 구학년도 명단을 읽고, 저장 시 같은 트랜잭션에서 재확인한다.
        const priorList=(loadPrevious || checkPrevious)
          ? listRoster(await schoolData(db,tx,workYear,"kd_roster"),workYear) : null;
        checkYear();
        if(loadPrevious) return {ok:true,prepare,year,actor,rosterYear:workYear,...priorList};
        const [parent,source,calendar,rows] = await Promise.all([
          tx.get(root),schoolData(db,tx,year,"kd_roster"),
          schoolData(db,tx,year,"kd_academic_calendar"),tx.get(entries),
        ]);
        const metadata = parent.exists ? parent.data() : {year,count:0,rulesRevision:0,revision:0};
        valid(metadata.year===year && metadata.count===rows.docs.length &&
          Number.isSafeInteger(metadata.rulesRevision) && metadata.rulesRevision>=0 &&
          Number.isSafeInteger(metadata.revision) && metadata.revision>=0);
        const {roster,rosterExcluded} = listRoster(source,year);
        if (actor.student && !roster.some(r=>r.sid===actor.sid && r.name===actor.name)) throw denied();
        const events = calendar.events ?? [];
        valid(Array.isArray(events));
        const projects = rows.docs.map(row=>{
          const project = JSON.parse(row.data().value);
          valid(project.year===year && project.id===row.id && Number.isSafeInteger(project.revision) && project.revision>0);
          return project;
        });
        const rules = metadata.rulesRevision ? JSON.parse(metadata.rules) : defaultRules();
        valid(rules && typeof rules === "object" && !Array.isArray(rules));
        const state = {year,projects,rules,rulesRevision:metadata.rulesRevision};
        const context = {year,prepare,actor,teachers,previousRoster:priorList?.roster,roster,rosterExcluded,events,now:new Date(clock()).toISOString(),id};
        checkYear();
        if (body.op==="list") return view(state,context);
        const next = apply(state,context,body);
        checkYear();
        if (body.op==="rules") {
          valid(next.rulesRevision===state.rulesRevision+1);
        } else {
          const project = next.projects.find(p=>p.id===next.savedId);
          const prior = projects.find(p=>p.id===next.savedId);
          valid(project && project.year===year && (prior || project.id===id) &&
            project.revision===(prior?.revision || 0)+1);
          tx.set(entries.doc(project.id),{value:encoded(project)});
        }
        tx.set(root,{year,revision:metadata.revision+1,count:next.projects.length,
          rulesRevision:next.rulesRevision,rules:encoded(next.rules)});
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
