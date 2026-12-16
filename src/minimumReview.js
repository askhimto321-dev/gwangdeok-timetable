// 학생 수와 과목별 판정 건수를 구분한다. 확인 전인 과목은 도달 건수에 넣지 않는다.
export function minimumSummary(rows) {
  const students = new Set();
  const subjects = new Set();
  const counts = { reached: 0, risk: 0, fail: 0, check: 0 };
  for (const row of rows) {
    students.add(row.sid);
    subjects.add(row.workspaceId);
    const key = Object.hasOwn(counts, row.overallStatus) ? row.overallStatus : "check";
    counts[key]++;
  }
  return {
    ...counts, students: students.size, subjects: subjects.size,
    percent: rows.length ? Math.round(counts.reached * 100 / rows.length) : null,
  };
}

export function groupMinimumRows(rows) {
  const groups = new Map();
  for (const row of rows) {
    const key = JSON.stringify([row.sid, row.name]);
    if (!groups.has(key)) groups.set(key, { key, rows: [] });
    groups.get(key).rows.push(row);
  }
  return [...groups.values()].sort((a, b) =>
    String(a.rows[0].sid).localeCompare(String(b.rows[0].sid), "ko", { numeric: true }));
}

// 현재 반에서 실제로 수강하는 과목만 반영한다. 빈 메모는 기존 사유를 지우지 않는다.
export function bulkAttendanceChanges(rows, classNumber, subjectIds, studentIds, note = "") {
  const selected = new Set(studentIds);
  const subjects = new Set(subjectIds);
  const changes = [];
  let fail = 0, reached = 0, replaced = 0;
  for (const row of rows) {
    if (String(row.classNumber) !== classNumber || !subjects.has(row.workspaceId)) continue;
    const isFail = selected.has(row.sid);
    if (isFail) fail++; else reached++;
    const status = isFail ? "미도달" : "도달";
    const memo = isFail ? note.trim() || row.attendanceNote || "" : "";
    if (row.attendanceStatus === status && (row.attendanceNote || "") === memo) continue;
    if (["미도달", "도달"].includes(row.attendanceStatus) || row.attendanceNote) replaced++;
    changes.push({ workspaceId: row.workspaceId, sid: row.sid, status, note: memo });
  }
  return { changes, fail, reached, replaced };
}
