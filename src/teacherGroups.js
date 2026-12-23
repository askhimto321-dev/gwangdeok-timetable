// 학생마다 과목 담당 선생님을 모은다. 같은 선생님이 맡은 과목은 붙여서 보여 준다.
// entries: [{ sid, label, subject, teacher, status }] → [{ sid, label, count, teachers: [{ teacher, items }] }]
export function studentTeachers(entries = [], { status = "", query = "" } = {}) {
  const word = query.trim().toLowerCase(), students = new Map();
  entries.filter(e => !status || e.status === status).forEach(e => {
    if (!students.has(e.sid)) students.set(e.sid, { sid: e.sid, label: e.label, groups: new Map() });
    const { groups } = students.get(e.sid), teacher = String(e.teacher || "").trim();
    groups.set(teacher, [...(groups.get(teacher) || []), { subject: e.subject, status: e.status }]);
  });
  return [...students.values()]
    .map(({ groups, ...s }) => ({
      ...s,
      count: [...groups.values()].reduce((n, items) => n + items.length, 0),
      // 담당 선생님이 없는 과목은 맨 아래에 둔다.
      teachers: [...groups].map(([teacher, items]) => ({ teacher, items })).sort((a, b) => (!a.teacher) - (!b.teacher) || a.teacher.localeCompare(b.teacher, "ko")),
    }))
    .filter(s => !word || `${s.sid} ${s.label} ${s.teachers.map(t => t.teacher).join(" ")}`.toLowerCase().includes(word))
    .sort((a, b) => String(a.sid).localeCompare(String(b.sid), "ko", { numeric: true }));
}
