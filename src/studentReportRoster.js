// 학년 선택, 검색, 최근 학생을 같은 범위로 제한한다. 권한이 비어 있으면 명단도 비운다.
export function permittedReportRosters(rosters, allowedGrades) {
  const allowed = new Set((allowedGrades || []).map(String));
  return Object.fromEntries(Object.entries(rosters || {}).filter(([key]) => allowed.has(key.split("-")[0])));
}

// 현재 학년·학기의 명렬표가 유일한 대상 목록이다. 성적이 없는 학생도 순서대로 조회할 수 있다.
export function reportRooms(roster, grade) {
  const grouped = new Map();
  for (const [sid, info] of Object.entries(roster || {})) {
    if (!info || !/^[123]\d{4}$/.test(sid) || sid[0] !== String(grade)) continue;
    if (info.grade && Number(info.grade) !== Number(grade)) continue;
    const room = Number(info.class);
    if (!Number.isInteger(room) || room < 1) continue;
    const number = Number(info.number) || Number(sid.slice(-2));
    if (!grouped.has(room)) grouped.set(room, []);
    grouped.get(room).push({sid, number, name:info.name || "이름 미등록"});
  }
  return [...grouped].sort(([a],[b]) => a-b).map(([room, students]) => ({
    room: String(room), students:students.sort((a,b) => a.number-b.number || a.sid.localeCompare(b.sid))
  }));
}

// 학기별로 기억한 반이 현재 명단에서 사라지면 담임반, 그다음 번호가 빠른 반을 보여 준다.
export function reportStartRoom(rooms, homeClass, selected) {
  const home = rooms.find(group => Number(group.room) === Number(homeClass));
  const current = rooms.find(group => group.room === selected) || home || rooms[0];
  return {home, current};
}

// 10-23은 10반 23번이다. 학년을 붙일 때는 2-10-23 또는 210-23처럼 구분한다.
export function reportStudentAddress(query, currentGrade) {
  const text = String(query || "").replace(/\s/g, "");
  const parts = text.match(/^(?:([123])-)?(\d{1,2})-(\d{1,2})$/) || text.match(/^([123])(\d{2})-(\d{1,2})$/);
  if (!parts || !Number(parts[2]) || !Number(parts[3])) return null;
  const grade = parts[1] || String(currentGrade);
  return grade + parts[2].padStart(2,"0") + parts[3].padStart(2,"0");
}

export const defaultReportSections = { category:true, trend:true, mockChart:true, mock:true };

export function reportPrintTargets(profiles, options) {
  const includeMock = options.mockChart || options.mock;
  const included = [], excluded = [];
  for (const profile of profiles) {
    if (profile.availableSemesters.length || (includeMock && profile.hasMock)) included.push(profile);
    else excluded.push(profile);
  }
  return {included, excluded};
}

// 미응시 등으로 합계를 구할 수 없는 회차를 0점으로 판정하지 않는다.
export function minimumMark(sum, limit) {
  if (!Number.isFinite(sum)) return "–";
  return sum <= limit ? "●" : "·";
}
