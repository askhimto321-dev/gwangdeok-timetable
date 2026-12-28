// 최성보 대상에서 학생을 뺄 때 함께 정리할 것: 담당 선생님 지정, 미도달 확정, 계획서의 담당교사.
import { marksOf } from "./addFail.js";

const record = v => (v && typeof v === "object" && !Array.isArray(v) ? v : {});
const eq = (a, b) => a === b;
export const splitNames = text => String(text || "").split(/[,·、/]\s*|\s{2,}/).map(x => x.trim()).filter(Boolean);

const without = (all, sid) => Object.fromEntries(Object.entries(record(all)).map(([subject, m]) => {
  const { [sid]: _, ...rest } = record(m);
  return [subject, rest];
}));

const drop = (all, sid) => { const { [sid]: _, ...rest } = record(all); return rest; };

export function dropStudent(data, sid) {
  const book = data.addBook;
  return { ...data, students: drop(data.students, sid), teacherOf: without(data.teacherOf, sid), addFail: without(data.addFail, sid), ...(book ? { addBook: { ...book, away: drop(book.away, sid), join: drop(book.join, sid) } } : {}) };
}

// 그 과목의 대상 학생: 등록한 학생 + 명단 밖에서 직접 확정한 학생
export function takersOf(data, subject, same = eq) {
  const students = record(data.students);
  return [...new Set([
    ...Object.keys(students).filter(sid => (students[sid]?.subjects || []).some(r => same(r.subject, subject))),
    ...Object.entries(marksOf(data, subject, same)).filter(([, m]) => m?.on).map(([sid]) => sid),
  ])];
}
export function subjectsOf(data) {
  return [...new Set([
    ...Object.values(record(data.students)).flatMap(s => (s?.subjects || []).map(r => r.subject)),
    ...Object.entries(record(data.addFail)).filter(([, m]) => Object.values(record(m)).some(x => x?.on)).map(([subject]) => subject),
  ])];
}

// 직접 적은 담당 선생님 가운데 지금 대상 학생이 있는 이름만
export function assignedTeachers(data, same = eq) {
  const subjects = subjectsOf(data);
  return [
    ...Object.entries(record(data.teacherOf)).flatMap(([subject, m]) => {
      const takers = new Set(takersOf(data, subject, same));
      return Object.entries(record(m)).filter(([sid]) => takers.has(sid)).map(([, name]) => name);
    }),
    ...Object.entries(record(data.teachers)).filter(([subject]) => subjects.some(s => same(s, subject))).map(([, name]) => name),
  ];
}

// 학생이 빠지면서 대상 학생이 없어진 담당 선생님: [{ subject, names }]
export function goneTeachers(before, sid, { teacherFor, official = () => [], same = eq }) {
  const after = dropStudent(before, sid);
  return subjectsOf(before).filter(subject => takersOf(before, subject, same).includes(sid)).map(subject => {
    const stay = new Set([...official(subject), ...takersOf(after, subject, same).flatMap(x => splitNames(teacherFor(after, subject, x)))]);
    return { subject, names: splitNames(teacherFor(before, subject, sid)).filter(name => !stay.has(name)) };
  }).filter(x => x.names.length);
}

// 저장된 계획서의 담당교사에서 뺀다. '더하기'로 직접 넣은 선생님(teacherPool)은 남긴다.
export function stripPlanTeachers(plans, gone, same = eq) {
  let changed = false;
  const next = Object.fromEntries(Object.entries(record(plans)).map(([subject, plan]) => {
    const drop = new Set(gone.filter(g => same(g.subject, subject)).flatMap(g => g.names));
    const names = splitNames(plan?.teachers), pool = new Set(plan?.teacherPool || []);
    const left = names.filter(name => !drop.has(name) || pool.has(name));
    if (left.length === names.length) return [subject, plan];
    changed = true;
    return [subject, { ...plan, teachers: left.join(", ") }];
  }));
  return changed ? next : plans;
}
