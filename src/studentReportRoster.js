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
