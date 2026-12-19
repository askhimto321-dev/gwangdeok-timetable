// 관리자가 명시한 구학번·신학번 쌍만 검증한다. 이름은 일치 확인에만 사용한다.
const isRecord = value => value !== null && typeof value === "object" && !Array.isArray(value);
const sidText = value => typeof value === "string" ? value.trim() : Number.isSafeInteger(value) ? String(value) : "";
const validSid = sid => /^[123]\d{4}$/.test(sid) && +sid.slice(1, 3) >= 1 && +sid.slice(1, 3) <= 30 && +sid.slice(3) >= 1;

// 보관 시 허용한 두 종류의 학기 표기를 모두 읽되, 같은 학생의 이름이 다르면 연결하지 않는다.
export function rosterName(roster, sid, year, line) {
  const names = new Set();
  for (const semester of ["sem1", "sem2", "1", "2"]) {
    const key = `${sid[0]}-${semester}`;
    if (!Object.hasOwn(roster, key)) continue;
    const scope = roster[key];
    if (!isRecord(scope)) throw new Error(`${line}행의 ${year}학년도 명단 형식을 확인하세요.`);
    if (!Object.hasOwn(scope, sid)) continue;
    const student = scope[sid];
    const name = typeof student?.name === "string" ? student.name.normalize("NFC").trim() : "";
    if (!name || (student.sid != null && sidText(student.sid) !== sid)
      || (student.class != null && +sidText(student.class) !== +sid.slice(1, 3))
      || (student.number != null && +sidText(student.number) !== +sid.slice(3))) {
      throw new Error(`${line}행의 ${year}학년도 명단에서 이름·학번·반·번호를 확인하세요.`);
    }
    names.add(name);
  }
  if (!names.size) throw new Error(`${line}행의 학번을 ${year}학년도 명단에서 찾을 수 없습니다.`);
  if (names.size > 1) throw new Error(`${line}행의 ${year}학년도 1·2학기 이름이 서로 다릅니다.`);
  return [...names][0];
}

export function buildStudentYearLinks({ previousYear, previousRoster, currentRoster, pairs, previousIds = {} } = {}) {
  if (!Number.isInteger(previousYear) || previousYear < 2026 || previousYear > 9998) throw new Error("이전 학년도를 확인하세요.");
  if (!isRecord(previousRoster) || !isRecord(currentRoster)) throw new Error("두 학년도의 학생 명단이 모두 필요합니다.");
  if (!Array.isArray(pairs) || !pairs.length) throw new Error("구학번과 신학번을 한 쌍 이상 입력하세요.");
  if (!isRecord(previousIds)) throw new Error("이전 학생 ID 목록을 확인하세요.");

  // 이전 연결표가 잘못된 경우 새 ID를 발급해 기존 기록을 끊지 않는다.
  const owners = new Map();
  for (const [sid, id] of Object.entries(previousIds)) {
    if (!validSid(sid) || typeof id !== "string" || !id.trim() || id !== id.trim() || owners.has(id)) {
      throw new Error("이전 학생 ID에 누락 또는 중복이 있습니다.");
    }
    owners.set(id, sid);
  }
  const year = previousYear + 1;
  const oldKeys = new Set(), ids = {}, links = [];
  for (const [i, pair] of pairs.entries()) {
    const line = i + 1;
    if (!Array.isArray(pair) || pair.length !== 2) throw new Error(`${line}행에는 구학번과 신학번 두 칸이 필요합니다.`);
    const [oldSid, newSid] = pair.map(sidText);
    if (!validSid(oldSid) || !validSid(newSid)) throw new Error(`${line}행의 5자리 학번과 반·번호를 확인하세요.`);
    if (+newSid[0] !== +oldSid[0] + 1) throw new Error(`${line}행의 신학년은 이전보다 한 학년 높아야 합니다.`);
    if (oldKeys.has(oldSid) || Object.hasOwn(ids, newSid)) throw new Error(`${line}행의 구학번 또는 신학번이 중복됩니다.`);
    if (rosterName(previousRoster, oldSid, previousYear, line) !== rosterName(currentRoster, newSid, year, line)) {
      throw new Error(`${line}행의 두 학년도 이름이 일치하지 않습니다.`);
    }
    // 최초 확인 시점과 당시 학번으로 구분해 다른 학년도에 같은 학번을 재사용해도 충돌하지 않는다.
    const studentId = Object.hasOwn(previousIds, oldSid) ? previousIds[oldSid] : `sy${previousYear}-${oldSid}`;
    if (owners.has(studentId) && owners.get(studentId) !== oldSid) throw new Error(`${line}행의 학생 ID가 기존 기록과 중복됩니다.`);
    oldKeys.add(oldSid);
    ids[newSid] = studentId;
    links.push({ oldSid, newSid, studentId });
  }
  return { previousYear, year, count: links.length, links, ids };
}
