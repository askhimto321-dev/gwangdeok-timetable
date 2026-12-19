import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { FIRST_YEAR, schoolStorageKey, schoolYearAt } from "../../src/schoolYear.js";
import { buildStudentYearLinks } from "../../src/studentYearLinks.js";
import { HttpError } from "./kdServer.mjs";
import { readCheckedRoster, readYearArchiveIndex, readYearArchivePart } from "./yearArchive.mjs";

const missing = () => new HttpError(409, "이전 학년도 확정 명단을 확인할 수 없습니다.");
const stale = () => new HttpError(409, "명단이나 연결 내역이 바뀌었습니다. 다시 미리보기 해 주세요.");
const validYear = (year, now) => Number.isInteger(year) && year > FIRST_YEAR && year === schoolYearAt(now);
const revision = snap => snap.exists ? [snap.updateTime.seconds, snap.updateTime.nanoseconds] : null;
const checksum = text => createHash("sha256").update(text).digest("hex");

async function readPreviousRoster(db, year, statusOnly, readIndex, readPart) {
  try {
    const key = schoolStorageKey("kd_roster", year);
    const meta = (await readIndex(db, year)).find(row => row.key === key);
    if (!meta || !Number.isSafeInteger(meta.chunks) || meta.chunks < 1) throw missing();
    if (statusOnly) return;
    const parts = [];
    for (let i = 0; i < meta.chunks; i++) {
      const part = await readPart(db, year, key, i);
      if (part.chunks !== meta.chunks) throw missing();
      parts.push(Buffer.from(part.data, "base64"));
    }
    const bytes = Buffer.concat(parts);
    if (bytes.length !== meta.byteLength) throw missing();
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  } catch { throw missing(); }
}

// 이름이나 원본 명단은 연결표에 저장하지 않는다. 한쪽 학번이라도 이미 등록됐으면 추가하지 않는다.
function parseLinks(snap, year, previousIds) {
  const old = new Set(), ids = {}, students = new Set();
  const stored = snap.exists ? snap.data() : null;
  if (snap.exists && (stored?.year !== year || typeof stored.links !== "string"
    || (stored.checksum !== undefined && stored.checksum !== checksum(stored.links)))) throw stale();
  const rows = snap.exists ? JSON.parse(stored.links) : [];
  const sid = value => typeof value === "string" && /^[123]\d{4}$/.test(value)
    && +value.slice(1, 3) >= 1 && +value.slice(1, 3) <= 30 && +value.slice(3) >= 1;
  if (!Array.isArray(rows) || (snap.exists && (!rows.length || (stored.count !== undefined && stored.count !== rows.length)))) throw stale();
  for (const { oldSid, newSid, studentId } of rows) {
    if (!sid(oldSid) || !sid(newSid) || +newSid[0] !== +oldSid[0] + 1
      || typeof studentId !== "string" || !/^sy\d{4}-[123]\d{4}$/.test(studentId)
      || !sid(studentId.slice(7)) || +studentId.slice(2, 6) < FIRST_YEAR
      || +studentId.slice(2, 6) > year - 1 || +studentId[7] + year - +studentId.slice(2, 6) !== +newSid[0]
      || (+studentId.slice(2, 6) === year - 1 && studentId.slice(7) !== oldSid)
      || (previousIds && studentId !== (previousIds[oldSid] || `sy${year - 1}-${oldSid}`))
      || old.has(oldSid) || Object.hasOwn(ids, newSid) || students.has(studentId)) throw stale();
    old.add(oldSid);
    ids[newSid] = studentId;
    students.add(studentId);
  }
  return { rows, old, ids, students };
}

// 연결표는 일반 스냅샷 대상 밖에 있다. 두 문서를 한 번에 저장하고 하나가 사라져도
// 빈 명단으로 간주해 새 ID를 발급하거나 남은 사본을 덮어쓰지 않는다.
const copyRef = (table, year) => table.doc("copy-" + year);
async function checkedTable(tx, table, year) {
  const [primary, copy] = await Promise.all([tx.get(table.doc(String(year))), tx.get(copyRef(table, year))]);
  const original = primary.data(), mirror = copy.data();
  if (copy.exists || original?.mirrored) {
    if (!primary.exists || !copy.exists || original.mirrored !== true || mirror.mirrored !== true ||
        typeof original.checksum !== "string" || !Number.isSafeInteger(original.count) ||
        ["year", "at", "count", "checksum", "links"].some(k => original[k] !== mirror[k])) {
      throw new HttpError(409, "학번 연결표와 보관 사본이 일치하지 않습니다. 두 자료를 확인하기 전까지 연결을 중단합니다.");
    }
  }
  return primary;
}
async function readLinks(db, year) {
  const table = db.collection("kd_student_year_links");
  return db.runTransaction(async tx => {
    const [saved, prior] = await Promise.all([
      checkedTable(tx,table,year), year > FIRST_YEAR + 1 ? checkedTable(tx,table,year-1) : null,
    ]);
    return parseLinks(saved, year, prior ? parseLinks(prior, year - 1).ids : {});
  }, {readOnly:true});
}

// 이전 자료 조회도 관리자가 확정한 연결만 따른다. 같은 번호나 이름으로 대신 찾지 않는다.
export async function getExistingPair(db, year, newSid) {
  const sid = Number.isSafeInteger(newSid) ? String(newSid) : newSid;
  if (!Number.isInteger(year) || year <= FIRST_YEAR || year > 9999
    || typeof sid !== "string" || !/^[23]\d{4}$/.test(sid)) return null;
  const links = await readLinks(db, year);
  const row = links.rows.find(item => item.newSid === sid);
  return row ? { oldSid: row.oldSid, newSid: row.newSid, studentId: row.studentId } : null;
}

export async function linkStudents(db, { year, op, pairs, confirm }, {
  actor, signingKey, clock, readCurrent, readIndex = readYearArchiveIndex, readPart = readYearArchivePart,
}) {
  if (!validYear(year, clock())) throw new HttpError(409, "현재 학년도에만 진급 학번을 연결할 수 있습니다.");
  if (!["status", "preview", "save"].includes(op)) throw new HttpError(400, "요청한 작업을 확인하세요.");
  if (op !== "status" && (!Array.isArray(pairs) || !pairs.length || pairs.length > 5940)) {
    throw new HttpError(400, "구학번과 신학번을 한 쌍 이상 확인해 주세요.");
  }
  if (op === "save" && (typeof confirm !== "string" || !/^[0-9a-f]{64}$/.test(confirm))) throw stale();

  const previousYear = year - 1;
  const previousRoster = await readPreviousRoster(db, previousYear, op === "status", readIndex, readPart);
  const table = db.collection("kd_student_year_links");
  const target = table.doc(String(year));
  if (op === "status") return { ok: true, count: 0, total: (await readLinks(db, year)).rows.length };

  const key = schoolStorageKey("kd_roster", year);
  const rosterRef = db.collection("kd_timetable_kv").doc(key);
  const before = await rosterRef.get();
  if (!before.exists) throw new HttpError(409, "현재 학년도 명단을 먼저 등록해 주세요.");
  const currentRoster = await (readCurrent ? readCurrent(key) : readCheckedRoster(db, year));
  // 명단 조각만 바뀌면 상위 문서의 수정 시각이 그대로일 수 있다. 양쪽 명단 내용도 확인값에 묶는다.
  const sources = [previousRoster, currentRoster].map(value => checksum(JSON.stringify(value ?? null)));
  // 대용량 명단은 조각을 먼저 읽고, 최종 반영 트랜잭션에서 같은 개정본인지 재확인한다.
  return db.runTransaction(async tx => {
    const [roster, prior, saved] = await Promise.all([
      tx.get(rosterRef), checkedTable(tx,table,previousYear), checkedTable(tx,table,year),
    ]);
    if (!roster.exists || !before.updateTime.isEqual(roster.updateTime)) throw stale();
    if (op === "save" && roster.data().chunked) {
      const latest = await readCheckedRoster(db, year, tx);
      if (checksum(JSON.stringify(latest)) !== sources[1]) throw stale();
    }
    const previousIds = parseLinks(prior, previousYear).ids;
    const existing = parseLinks(saved, year, previousIds);
    let proposal;
    try {
      proposal = buildStudentYearLinks({ previousYear, previousRoster, currentRoster, pairs, previousIds });
    } catch (error) {
      // 순수 검증 함수는 입력값 대신 오류가 있는 행 번호만 알려 준다.
      if (error.constructor !== Error) throw new HttpError(400, "학번과 명단 형식을 확인하세요.");
      throw new HttpError(400, error.message);
    }
    if (proposal.links.some(({ oldSid, newSid, studentId }) =>
      existing.old.has(oldSid) || Object.hasOwn(existing.ids, newSid) || existing.students.has(studentId))) {
      throw new HttpError(409, "이미 연결된 학생이 있습니다. 기존 연결은 바꾸지 않았습니다.");
    }
    const result = { ok: true, count: proposal.count, total: existing.rows.length };
    const digest = createHmac("sha256", signingKey).update("kd-year-link-v1\n").update(JSON.stringify([
      actor, year, revision(roster), revision(prior), revision(saved), sources, proposal.links,
    ])).digest("hex");
    const now = clock();
    if (!validYear(year, now)) throw stale();
    if (op === "preview") return { ...result, confirm: digest };
    if (!timingSafeEqual(Buffer.from(digest), Buffer.from(confirm))) throw stale();
    const links = JSON.stringify([...existing.rows, ...proposal.links]);
    const data = { year, at:now.toISOString(), links, count:existing.rows.length + proposal.count,
      checksum:checksum(links), mirrored:true };
    tx.set(target, data, {merge:true});
    tx.set(copyRef(table, year), data);
    return result;
  });
}
