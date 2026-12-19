// 관리자에게만 이전 학년도 확정본을 제공한다. 마감본 수정·삭제·현재 자료로 복원하는 동작은 없다.
import { FIRST_YEAR, schoolStorageKey, schoolYearAt, schoolArchiveKey } from "../../src/schoolYear.js";
import { buildStudentYearLinks, rosterName } from "../../src/studentYearLinks.js";
import { inspectYearArchive, readYearArchiveIndex, readYearArchivePart, readYearArchive } from "../lib/yearArchive.mjs";
import { archiveStateRef } from "../lib/annualClose.mjs";
import { getExistingPair } from "../lib/studentYearLinks.mjs";
import { handle, readJson, json, admin, HttpError } from "../lib/kdServer.mjs";
import { requireSession, sessionRoles } from "../lib/session.mjs";
import { readCheckedRoster } from "../lib/yearArchive.mjs";

const missing = () => new HttpError(409, "확정본 또는 학번 연결 내역을 확인해 주세요.");
const endpoints = { summary:inspectYearArchive, list:readYearArchiveIndex, part:readYearArchivePart, pair:getExistingPair };
const isRecord = value => value !== null && typeof value === "object" && !Array.isArray(value);
async function archivedJson(api, db, year, entries, name) {
  const key = schoolStorageKey(name,year);
  const row = entries.find(i => i.key === key);
  if (!row) return null;
  const parts = [];
  for (let i=0;i<row.chunks;i++) {
    const part = await api.part(db,year,key,i);
    if (part.chunks !== row.chunks) throw missing();
    parts.push(Buffer.from(part.data,"base64"));
  }
  const data = Buffer.concat(parts);
  if (data.length !== row.byteLength) throw missing();
  const value = JSON.parse(new TextDecoder("utf-8", { fatal:true }).decode(data));
  if (!isRecord(value)) throw missing();
  return value;
}

async function studentHistory(api, db, year, sid) {
  if (typeof sid !== "string" || !/^[23]\d{4}$/.test(sid)) throw new HttpError(400,"현재 학번 다섯 자리를 확인해 주세요.");
  const link = await api.pair(db,year+1,sid);
  if (!link || link.newSid !== sid) throw missing();
  const entries = await api.list(db,year);
  const previousRoster = await archivedJson(api,db,year,entries,"kd_roster");
  const records = await archivedJson(api,db,year,entries,"kd_grades_semesters");
  const currentRoster = await (api.current ? api.current(schoolStorageKey("kd_roster",year+1)) : readCheckedRoster(db,year+1));
  const old = link.oldSid;
  let name;
  try {
    buildStudentYearLinks({previousYear:year, previousRoster, currentRoster, pairs:[[old,sid]]});
    name = rosterName(previousRoster,old,year,1);
  } catch { throw missing(); }
  const cohort = year - Number(old[0]) + 1;
  const subjects = [];
  for (let g=1;g<=Number(old[0]);g++) for (const sem of [1,2]) {
    const term = g+"-"+sem;
    const scopedKey = cohort+":"+term;
    // 기수가 불명확한 옛 파일을 같은 학번에 자동 연결하지 않는다.
    const scoped = records && Object.hasOwn(records,scopedKey);
    if (!scoped && Number(records?.[term]?.entryYear) !== cohort) continue;
    const row = records[scoped ? scopedKey : term];
    if (!isRecord(row?.students) || (row.entryYear != null && Number(row.entryYear) !== cohort)) throw missing();
    if (!Object.hasOwn(row.students,old)) continue;
    const record = row.students[old];
    if (typeof record?.name !== "string" || record.name.normalize("NFC").trim() !== name ||
        (record.sid != null && String(record.sid).trim() !== old) ||
        (record.entryYear != null && Number(record.entryYear) !== cohort) ||
        (record.class != null && Number(record.class) !== Number(old.slice(1,3))) ||
        (record.number != null && Number(record.number) !== Number(old.slice(3))) ||
        !Array.isArray(record.subjects)) throw missing();
    for (const item of record.subjects) {
      if (typeof item?.subject !== "string" || !item.subject.trim()) throw missing();
      const text = value => ["string","number"].includes(typeof value) ? String(value).slice(0,80) : "";
      subjects.push({term, subject:text(item.subject), credit:text(item.credit), score:text(item.score),
        grade:text(item.grade ?? item.grade5), achievement:text(item.achievement)});
    }
  }
  return {ok:true, year, subjects};
}

export function archiveHandler({ authenticate=requireSession, store=admin, clock=()=>new Date(), api=endpoints }={}) {
  return handle(async req => {
    const body = await readJson(req);
    const who = await authenticate(body?.session);
    if (!sessionRoles(who).some(r => r.kind==="admin")) throw new HttpError(403,"관리자만 학년도 확정본을 조회할 수 있습니다.");
    const active = schoolYearAt(clock());
    const {op, year, key, index} = body;
    if (body.workYear !== active) throw new HttpError(409,"서버 학년도와 다릅니다. 기기 날짜를 확인하고 새로고침해 주세요.");
    if (op === "status" && active === FIRST_YEAR) return json({ok:true,active,archives:[]});
    if (op !== "status" && (!Number.isInteger(year) || year < FIRST_YEAR || year >= active)) throw missing();
    if (op !== "status" && year < active-1)
      throw new HttpError(403,"1년 보관 기간이 지나 검토 중인 학년도입니다.");
    try {
      const {db} = store();
      const respond = data => {
        if (active !== schoolYearAt(clock())) throw new HttpError(409,"학년도가 바뀌었습니다. 새로고침해 주세요.");
        return json(data);
      };
      if (op === "status") {
        const archives = [];
        for (let y=active-1;y>=FIRST_YEAR;y--) {
          // 기한이 지나도 미확정·색인 손상은 계속 알린다. 상태 외에는 응답에 포함하지 않는다.
          if (y < active-1) {
            const header = await readYearArchive(db,y).catch(()=>null);
            archives.push({year:y,state:header?"review":"reviewMissing"});
            continue;
          }
          let saved;
          try { saved = await api.summary(db,y); }
          catch { archives.push({year:y,state:"unavailable"}); continue; }
          if (saved) archives.push({...saved, state:saved.integrity==="damaged"?"damaged":"complete"});
          else {
            const run = (await archiveStateRef(db,y).get()).data();
            const running = run?.state === "running" && +clock()-Date.parse(run.at) < 16*60000;
            archives.push({year:y, state:run?.state==="complete"?"damaged":running?"running":run?"failed":"pending"});
          }
        }
        return respond({ok:true,active,archives});
      }
      if (op === "index") return respond({ok:true, entries:await api.list(db,year)});
      if (op === "part" && schoolArchiveKey(key,year) && Number.isSafeInteger(index) && index >= 0)
        return respond({ok:true, ...await api.part(db,year,key,index)});
      if (op === "student" && year === active-1) return respond(await studentHistory(api,db,year,body.sid));
      throw new HttpError(400,"요청한 보관 자료를 확인해 주세요.");
    } catch (error) {
      if (error instanceof HttpError) throw error;
      throw new HttpError(503,"학년도 확정본을 읽을 수 없습니다. 잠시 뒤 다시 확인해 주세요.");
    }
  });
}
export default archiveHandler();
export const config = { path:"/api/school-year/archive" };
