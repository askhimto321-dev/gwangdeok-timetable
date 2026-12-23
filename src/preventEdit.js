import { absenceEffect, programHours, progGenCap, sameSubject, sessionHours, spreadDays } from "./preventAttendance.js";

export class AttendanceConflict extends Error {
  constructor(field) {
    super(`${field} 정보가 다른 화면에서 바뀌었습니다. 최신 내용을 확인한 뒤 다시 입력해 주세요.`);
  }
}
const same = (a, b) => a === b || JSON.stringify(a) === JSON.stringify(b);
export function checkChange(before, current, desired, field) {
  if (same(current, desired)) return false;
  if (!same(current, before)) throw new AttendanceConflict(field);
  return true;
}

// 하루 저장을 되돌린다. 그 사이 다른 화면에서 다시 고친 날은 덮어쓰지 않는다.
export function undoDay(doc, before, after, iso) {
  const next = { ...doc };
  for (const [field, name] of [["absences", "출결"], ["dayTT", "시간표"]]) {
    for (const sid of new Set([...Object.keys(before[field] || {}), ...Object.keys(after[field] || {})])) {
      const old = before[field]?.[sid]?.[iso], saved = after[field]?.[sid]?.[iso];
      if (same(old, saved)) continue;
      if (!same(doc[field]?.[sid]?.[iso], saved)) throw new AttendanceConflict(`${sid} · ${iso} ${name}`);
      const mine = { ...next[field]?.[sid] };
      if (old === undefined) delete mine[iso];
      else mine[iso] = old;
      next[field] = { ...next[field], [sid]: mine };
    }
  }
  return next;
}

const absenceValue = e => e ? [e.kind, e.periods || [], !!e.noPeriods, e.reason || ""] : null;
export function changeAbsence(doc, opened, sid, iso, entry, by) {
  if (entry === undefined) return doc;
  const before = opened.absences?.[sid]?.[iso], current = doc.absences?.[sid]?.[iso];
  if (!checkChange(absenceValue(before), absenceValue(current), absenceValue(entry), `${sid} · ${iso} 출결`)) return doc;
  if (opened.students?.[sid] && !doc.students?.[sid]) throw new AttendanceConflict("대상 학생");
  const mine = { ...doc.absences?.[sid] };
  if (entry) mine[iso] = { ...entry, by, at: new Date().toISOString(), src: "web" };
  else delete mine[iso];
  return { ...doc, absences: { ...doc.absences, [sid]: mine } };
}

// 수업 진행 여부는 예상치에만 쓴다. 출결과 나이스 과목 원본에는 쓰지 않는다.
export function changeLessonChecks(doc, opened, sid, subject, edits) {
  const before = opened.students?.[sid], now = doc.students?.[sid];
  const course = student => student?.subjects?.find(row => row.subject === subject);
  if (!course(now) || !same(course(before), course(now)) || before.uploadedAt !== now.uploadedAt || before.neisDate !== now.neisDate) {
    throw new AttendanceConflict("나이스 과목 자료");
  }
  const mine = doc.lessonChecks?.[sid];
  const slots = { ...mine?.[subject] };
  let changed = false;
  for (const [key, state] of Object.entries(edits)) {
    if (!/^\d{4}-\d{2}-\d{2}-[1-9]\d*$/.test(key) || !["", "held", "canceled"].includes(state)) {
      throw new AttendanceConflict("수업 상태");
    }
    const iso = key.slice(0, 10);
    if (!same(opened.weekly?.[sid], doc.weekly?.[sid]) ||
        !same(opened.dayTT?.[sid]?.[iso], doc.dayTT?.[sid]?.[iso])) throw new AttendanceConflict("시간표");
    if (!checkChange(opened.lessonChecks?.[sid]?.[subject]?.[key], slots[key], state || undefined, "수업 상태")) continue;
    if (state) slots[key] = state;
    else delete slots[key];
    changed = true;
  }
  if (!changed) return doc;
  return { ...doc, lessonChecks: { ...doc.lessonChecks, [sid]: { ...mine, [subject]: slots } } };
}

const slot = s => s.id || [s.date, s.to || "", s.hours || 1, s.method].join("~");
const dimensions = s => [slot(s), s.date, s.to || "", s.hours || 1, s.method];
const cell = (s, sid) => [s?.attend?.[sid], s?.on?.[sid]];
const dates = (s, sid) => s.to && s.on?.[sid]?.length ? s.on[sid] : [s.date];
const occupied = (list, sid, day) => list.some(s => s.attend?.[sid] && dates(s, sid).includes(day));
const slots = (sessions, key) => Object.entries(sessions).filter(([k]) => sameSubject(k, key)).flatMap(([, list]) => list);
const ordered = list => list.sort((a, b) => a.date.localeCompare(b.date));
export const newSessionId = () => globalThis.crypto?.randomUUID?.() || `s${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
function writeCell(session, sid, [hours, on]) {
  const next = { ...session, attend: { ...session.attend } };
  if (hours === undefined) delete next.attend[sid]; else next.attend[sid] = hours;
  if (session.on || on !== undefined) {
    next.on = { ...session.on };
    if (on === undefined) delete next.on[sid]; else next.on[sid] = on;
  }
  return next;
}

// 클릭 당시의 입력을 전달한다. 공동본이 바뀌었다고 출석을 다시 반전시키지 않는다.
export function changeParticipation(list, shown, sid, available = []) {
  if (!shown || !list.some(x => slot(x) === slot(shown))) throw new AttendanceConflict("차시");
  const count = shown.to ? ((Number(shown.attend?.[sid]) || 0) + 1) % ((Number(shown.hours) || 1) + 1) : !shown.attend?.[sid];
  if (count && shown.to && !available.length) throw new AttendanceConflict("참여 가능한 날짜");
  const desired = [count || undefined, shown.to && count ? spreadDays(available, count) : undefined];
  return list.map(s => {
    if (slot(s) !== slot(shown)) return s;
    if (!same(dimensions(s), dimensions(shown))) throw new AttendanceConflict("차시");
    if (!checkChange(cell(shown, sid), cell(s, sid), desired, "참여")) return s;
    return writeCell(s, sid, desired);
  });
}

export function programCredit(prog, key, max) {
  const gen = Number(prog?.general) || 0;
  return Math.min(gen, progGenCap(max)) + Math.max(0, programHours(prog, key) - gen);
}

// 미리보기 이후 추가된 참여·결석·프로그램·한도 변경을 트랜잭션의 최신 자료로 판정한다.
// 재시도마다 새 변경 내역을 만들고 실제로 반영된 칸만 되돌리기에 남긴다.
export function addPlannedSessions(doc, items, { off = new Set(), allowOverlap = true, full = false } = {}) {
  const sessions = { ...doc.sessions }, changes = [];
  const rate = doc.linkRate == null || doc.linkRate === "" || !Number.isFinite(Number(doc.linkRate)) ? 60 : Number(doc.linkRate);
  for (const { key, sid, date, method, defaultMax, required } of items) {
    if (!doc.students?.[sid]) throw new AttendanceConflict("대상 학생");
    if (off.has(date) || doc.offDays?.includes(date) || absenceEffect(doc.absences?.[sid]?.[date]).whole) continue;
    const list = slots(sessions, key);
    if (occupied(allowOverlap ? list : Object.values(sessions).flat(), sid, date)) continue;
    const max = Number(doc.maxHours?.[key]) || defaultMax;
    const limit = full ? max : Math.floor(max * rate / 100);
    const got = sessionHours(list, sid).total;
    if (!(Math.max(required && !got ? 1 : 0, limit - programCredit(doc.programs?.[sid], key, max) - got) >= 1)) continue;
    const shared = list.find(s => s.date === date && !s.to && (Number(s.hours) || 1) === 1 && s.method === method);
    const name = shared ? Object.keys(sessions).find(k => sessions[k].includes(shared)) : key;
    const base = shared || { id: newSessionId(), date, method, hours: 1, attend: {}, auto: true };
    const next = writeCell(base, sid, [true, undefined]);
    sessions[name] = shared ? sessions[name].map(s => s === shared ? next : s) : ordered([...(sessions[name] || []), next]);
    changes.push({ name, sid, session: next, before: cell(base, sid), after: cell(next, sid), created: !shared });
  }
  return { value: changes.length ? { ...doc, sessions } : doc, changes };
}

export function clearParticipation(doc, shown, sid, subject) {
  const sessions = { ...doc.sessions }, changes = [];
  for (const [name, displayed] of Object.entries(shown.sessions || {})) {
    if (subject && !sameSubject(name, subject)) continue;
    for (const original of displayed.filter(s => s.attend?.[sid])) {
      const current = sessions[name]?.find(s => slot(s) === slot(original));
      if (!current?.attend?.[sid]) continue;
      if (!same(dimensions(original), dimensions(current)) || !same(cell(original, sid), cell(current, sid))) throw new AttendanceConflict("지울 차시");
      const next = writeCell(current, sid, [undefined, undefined]);
      const empty = !Object.values(next.attend).some(Boolean);
      sessions[name] = sessions[name].flatMap(s => s !== current ? [s] : empty ? [] : [next]);
      changes.push({ name, sid, session: current, before: cell(current, sid), after: cell(next, sid), removed: empty });
    }
  }
  return { value: changes.length ? { ...doc, sessions } : doc, changes };
}

export function undoParticipation(doc, changes) {
  const sessions = { ...doc.sessions };
  for (const { name, sid, session, before, after, created, removed } of changes.slice().reverse()) {
    const list = sessions[name] || [], current = list.find(s => slot(s) === slot(session));
    if (!doc.students?.[sid] || (!current && !removed) || (current && !same(dimensions(current), dimensions(session))))
      throw new AttendanceConflict("되돌릴 차시");
    if (current && !checkChange(after, cell(current, sid), before, "되돌릴 참여")) continue;
    if (before[0] && dates(session, sid).some(d => occupied(slots(sessions, name), sid, d)))
      throw new AttendanceConflict("같은 날짜의 참여");
    // 지우면서 사라졌던 차시도 이 학생의 값만 복원한다.
    const next = writeCell(current || { ...session, attend: {}, ...(session.on ? { on: {} } : {}) }, sid, before);
    if (!current) sessions[name] = ordered([...list, next]);
    else if (created && !Object.values(next.attend).some(Boolean)) sessions[name] = list.filter(s => s !== current);
    else sessions[name] = list.map(s => s === current ? next : s);
  }
  return { ...doc, sessions };
}

// 수동으로 추가한 차시는 이미 있던 같은 날 수업을 허용하되, 화면을 연 뒤 새로 생긴 중복은 거부한다.
export function appendManualSessions(current, shown, added) {
  const list = current.slice();
  const newest = current.filter(x => !shown.some(old => slot(old) === slot(x)));
  for (const s of added) {
    if (newest.some(x => slot(x) === slot(s))) throw new AttendanceConflict("중복 차시");
    for (const sid of Object.keys(s.attend || {}).filter(id => s.attend[id])) {
      const participating = current.filter(x => x.attend?.[sid] &&
        !shown.some(old => slot(old) === slot(x) && same(cell(old, sid), cell(x, sid))));
      if (dates(s, sid).some(day => occupied(participating, sid, day))) throw new AttendanceConflict("중복 참여");
    }
    list.push(s);
  }
  return ordered(list);
}
