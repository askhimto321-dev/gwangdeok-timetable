// 공지를 실제로 받는 학생의 원소속 반으로 분류한다. 개설반은 소속반이 아니다.
export function noticeAudiences(roster = {}, enrollments = {}, commonSubjects = []) {
  const index = new Map();
  const add = (key, cls) => {
    if (!index.has(key)) index.set(key, new Set());
    index.get(key).add(cls ? String(cls) : "");
  };
  for (const [sid, list] of Object.entries(enrollments)) {
    if (!Array.isArray(list)) continue;
    for (const course of list) {
      const cls = roster[sid]?.class;
      add(`${course.subject}_${course.group}`, cls);
      add(`SUBJECT_${String(course.subject || "").trim()}`, cls);
    }
  }
  for (const [cls, subject] of commonSubjects) add(`SUBJECT_${subject}`, cls);
  return index;
}

export function noticeScope(key, sel, roster, audiences) {
  const cls = String(sel);
  const room = key.match(/^HOMEROOM_(\d+)$/) || key.match(/^COMMON_.+_(\d+)$/);
  if (room) return room[1] === cls ? "exclusive" : "other";
  if (key.startsWith("STUDENT_")) {
    const assigned = roster[key.slice(8)]?.class;
    return !assigned ? "unknown" : String(assigned) === cls ? "exclusive" : "other";
  }
  const recipients = audiences.get(key);
  if (!recipients?.size || recipients.has("")) return "unknown";
  if (!recipients.has(cls)) return "other";
  // 전체 수강생 공지는 시간표나 명단이 바뀌면 다른 반에도 보이므로 항상 개별 확인한다.
  return key.startsWith("SUBJECT_") || recipients.size > 1 ? "shared" : "exclusive";
}

// 확인한 내용이 바뀌었거나 식별자가 중복되면 부분 삭제 없이 한 번에 중단한다.
export function removeConfirmedNotices(latest, selected) {
  const pending = new Set();
  for (const item of selected) {
    const matching = latest.filter(n => n.id === item.id);
    if (matching.length !== 1 || JSON.stringify(matching[0]) !== item.snapshot) {
      throw new Error("공지가 변경되었습니다. 목록을 새로고침한 뒤 다시 선택해 주세요.");
    }
    pending.add(item.id);
  }
  return latest.filter(n => !pending.has(n.id));
}
