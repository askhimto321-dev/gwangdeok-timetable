// 추가학습 출석부 날짜: 학생이 등교한 날을 정하고, 그날 가운데서 차시별 날짜를 배정한다.
// 참여시간은 등교한 날이면 1, 결석한 날이면 0으로 채우고, 다를 때만 직접 고친 값을 쓴다.
// 저장: 최성보 자료의 addBook
//   { from, to, skip: { [날짜]: true }, away: { [학번]: { [날짜]: 결석 여부 } }, dates: { [과목]: { [담당교사]: { task, emo, online } } },
//     join: { [학번]: { [과목]: { [차시]: { d: 날짜, v: 0 | 1 } } } } }
import { absenceEffect, isoOf, dateOf, schoolDays } from "./preventAttendance.js";
import { defaultSplit, EMO_BLOCK, programPeriod } from "./addPlanHwpx.js";

const record = v => (v && typeof v === "object" && !Array.isArray(v) ? v : {});
const ISO = /^\d{4}-\d\d-\d\d$/;
// Date는 2월 29일이나 4월 31일이 없는 해에 다음 달로 넘기므로, 변환 뒤 원문과 대조한다.
export const validDate = iso => typeof iso === "string" && ISO.test(iso) && isoOf(dateOf(iso)) === iso;
export const SESSION_KEYS = [["task", "보충"], ["emo", "정서"], ["online", "온라인"]];
export const teacherKey = t => String(t?.teacher || "").trim();
export const shortDate = iso => (validDate(iso) ? `${Number(iso.slice(5, 7))}/${Number(iso.slice(8))}` : "");

// 양식 메모: 보충과제는 12.14.~12.31. 가운데 학생이 등교한 날. 1학기는 마지막 수업일까지 두 주를 기본으로 둔다.
export function periodOf(book, { year, sem, endDate = "" }) {
  let from = `${year}-12-14`, to = `${year}-12-31`;
  if (String(sem) === "1") {
    to = endDate; from = "";
    if (validDate(to)) { const d = dateOf(to); d.setDate(d.getDate() - 13); from = isoOf(d); }
  }
  return { from: validDate(book?.from) ? book.from : from, to: validDate(book?.to) ? book.to : to };
}
// 기간 안의 수업일. 학사일정에 없어도 성탄절과 신정은 뺀다.
export function daysOf({ from, to }, off = new Set(), endDate = "") {
  if (!validDate(from) || !validDate(to) || from > to || (endDate && !validDate(endDate))) return [];
  return schoolDays(from, endDate && endDate < to ? endDate : to, off).filter(iso => !/-(12-25|01-01)$/.test(iso)).slice(0, 60);
}
export const awayOf = (book, absences) => (sid, iso) => record(record(book?.away)[sid])[iso] ?? absenceEffect(absences?.[sid]?.[iso]).whole;

export function countsOf(plan) {
  const split = plan.split || defaultSplit(plan.credit);
  return Object.fromEntries(SESSION_KEYS.map(([k]) => [k, Number(split[k]) || 0]));
}
// 정서적 지원 프로그램은 계획서의 운영시기에 적은 날짜를 따른다.
// 날짜 미지정은 자동 배정 대상이다. 잘못 쓴 날짜는 임의로 다른 날에 배정하지 않는다.
export function readProgramPeriod(text, year) {
  const normalized = String(text || "").replace(/(\d{4})-(\d{1,2})-(\d{1,2})/g, "$1/$2/$3");
  const dates = normalized.matchAll(/(?:^|[^\d])(?:(\d{4})\s*(?:년|[./])\s*)?(\d+)\s*(?:월|[./])\s*(\d+)/g);
  let date = "";
  for (const [, stated, m, d] of dates) {
    const y = Number(year) + Number(Number(m) <= 2);
    const iso = `${y}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`;
    if (!validDate(iso) || (stated && Number(stated) !== y)) {
      return { date: "", error: `${stated || y}년 ${Number(m)}월 ${Number(d)}일은 ${year}학년도에 없는 날짜입니다.` };
    }
    if (!date) date = iso;
  }
  return { date, error: "" };
}
export function programDate(plan, year, k = 0) {
  return readProgramPeriod(programPeriod(plan, Math.floor(k / EMO_BLOCK)), year).date;
}

// 담당 미정일 때 정한 날짜는 선생님을 정한 뒤에도 이어서 쓴다.
const savedOf = (plan, dates, teacher) => {
  const own = record(dates)[teacher];
  return record(own || ((plan.targets || []).every(teacherKey) ? record(dates)[""] : null));
};

// 과목마다 담당교사별 출석부 한 묶음: { id, subject, teacher, students, sessions: [{ key, k, no, name, date, fixed }] }
export function dateGroups(plans, book, year) {
  return plans.flatMap(plan => {
    const teachers = new Map(), counts = countsOf(plan);
    (plan.targets || []).forEach(t => teachers.set(teacherKey(t), [...(teachers.get(teacherKey(t)) || []), t]));
    return [...teachers].sort(([a], [b]) => (!a) - (!b) || a.localeCompare(b, "ko")).map(([teacher, students]) => {
      const saved = savedOf(plan, record(book?.dates)[plan.subject], teacher);
      let no = 0;
      return { id: `${plan.subject}|${teacher}`, subject: plan.subject, teacher, students,
        sessions: SESSION_KEYS.flatMap(([key, name]) => Array.from({ length: counts[key] }, (_, k) => {
          const period = key === "emo" && readProgramPeriod(programPeriod(plan, Math.floor(k / EMO_BLOCK)), year);
          const stored = saved[key]?.[k];
          const date = validDate(stored) ? stored : "";
          const invalid = stored && !date ? String(stored) : "";
          return { key, k, no: ++no, name, date, fixed: period?.date || "", invalid, periodError: period?.error || "" };
        })) };
    });
  });
}
export const absentees = (group, iso, away) => (iso ? group.students.filter(s => away(s.sid, iso)) : []);
// 다시 정해야 하는 칸: 학생이 결석한 날이거나 수업일이 아닌 날. 계획서로 정해진 정서지원 날은 결석이면 참여시간만 0이 된다.
export const clashes = (group, session, { days, away }) => !!session.invalid || (!session.date && !!session.periodError) || (!!session.date && session.date !== session.fixed
  && (absentees(group, session.date, away).length > 0 || !days.includes(session.date)));

const datesFrom = sessions => sessions.reduce((all, s) => { (all[s.key] ||= [])[s.k] = s.invalid || s.date; return all; }, {});
export const withDate = (group, session, date) => datesFrom(group.sessions.map(s => (s === session ? { ...s, invalid: "", date } : s)));

function pickOne(list, score, random) {
  const least = Math.min(...list.map(score)), best = list.filter(d => score(d) === least);
  return best[Math.min(best.length - 1, Math.floor(random() * best.length))];
}
// 배정: 출석부의 학생이 모두 등교한 날에서 고른다. 그런 날이 없으면 가장 많이 등교한 날을 쓴다.
// 한 출석부에서는 날짜를 겹치지 않게, 한 학생의 여러 과목은 서로 다른 날로 흩어지게 한다.
// groups: 배정할 출석부 · others: 같은 학생의 다른 출석부(겹침 계산용) → [{ group, dates }]
export function assignDates(groups, { days, away, others = [], mode = "random", blanksOnly = false, random = Math.random }) {
  const load = new Map(), at = (sid, iso) => `${sid}|${iso}`;
  const add = (group, iso) => iso && group.students.forEach(s => load.set(at(s.sid, iso), (load.get(at(s.sid, iso)) || 0) + 1));
  const open = s => !s.invalid && !s.periodError && (!blanksOnly || !s.date);
  days = days.filter(validDate);
  others.forEach(g => g.sessions.forEach(s => add(g, s.date)));
  groups.forEach(g => g.sessions.forEach(s => { if (!open(s)) add(g, s.date); }));
  return groups.map(group => {
    const sessions = group.sessions.map(s => (open(s) ? { ...s, date: s.fixed, wait: !s.fixed } : s));
    sessions.forEach((s, i) => { if (s.fixed && s.date && open(group.sessions[i])) add(group, s.date); });
    const missing = new Map(days.map(d => [d, absentees(group, d, away).length])), fewest = Math.min(...missing.values());
    const pool = days.filter(d => missing.get(d) === fewest), waiting = sessions.filter(s => s.wait), used = new Map();
    sessions.forEach(s => { if (s.date) used.set(s.date, (used.get(s.date) || 0) + 1); });
    if (pool.length) {
      const busy = d => (used.get(d) || 0) * 1000 + group.students.reduce((n, s) => n + (load.get(at(s.sid, d)) || 0), 0) / group.students.length;
      const picked = waiting.map((_, i) => {
        const goal = ((i + .5) * pool.length) / waiting.length - .5;
        const d = pickOne(pool, mode === "spread" ? x => (used.get(x) || 0) * 1000 + Math.abs(pool.indexOf(x) - goal) : busy, mode === "spread" ? () => 0 : random);
        used.set(d, (used.get(d) || 0) + 1); add(group, d);
        return d;
      });
      // 같은 운영방법 안에서는 앞 차시가 앞 날짜가 되게 한다.
      let from = 0;
      const mixed = mode === "spread" ? picked.sort() : picked;
      SESSION_KEYS.forEach(([key]) => {
        const mine = waiting.filter(s => s.key === key), own = mixed.slice(from, from += mine.length).sort();
        mine.forEach((s, i) => { s.date = own[i]; });
      });
    }
    return { group, dates: datesFrom(sessions) };
  });
}

// 참여시간: 1 · 0, 날짜를 정하지 않았으면 null. 미참여로 직접 고친 0은 날짜를 옮겨도 유지하고, 1은 원래 날짜에만 인정한다.
export const slotOf = session => `${session.key}${session.k}`;
export const autoHour = (session, sid, away) => (validDate(session.date) ? Number(!away(sid, session.date)) : null);
export function hourOf(subject, session, sid, { away, join }) {
  const own = record(record(record(join)[sid])[subject])[slotOf(session)];
  if (!validDate(session.date)) return null;
  if (own?.v === 0) return 0;
  return own?.d === session.date ? Number(!!own.v) : autoHour(session, sid, away);
}
export const hoursIn = hours => (hours?.length && hours.every(h => h != null) ? hours.reduce((n, h) => n + h, 0) : null);
// 출석부·총괄표에 적을 학생별 참여시간을 붙인다.
export function withHours(plan, book, year, away) {
  const groups = new Map(dateGroups([plan], book, year).map(g => [g.teacher, g.sessions]));
  return { ...plan, targets: (plan.targets || []).map(t => ({ ...t, hours: groups.get(teacherKey(t)).map(s => hourOf(plan.subject, s, t.sid, { away, join: book?.join })) })) };
}
// 운영방법별 참여시수: 그 방법의 날짜를 다 정했을 때만 합계를 낸다.
export function methodHours(plan, hours = []) {
  let from = 0;
  return Object.fromEntries(Object.entries(countsOf(plan)).map(([key, n]) => { const own = hours.slice(from, from += n); return [key, n ? hoursIn(own) : hours.length ? 0 : null]; }));
}

// 저장 전 바뀐 값: { '["away","20101","2026-12-15"]': true }. 값이 null이면 지운다.
export const pathKey = (...path) => JSON.stringify(path);
export function patchBook(book, draft = {}) {
  const put = (node, [head, ...rest], value) => {
    const { [head]: old, ...others } = record(node);
    const next = rest.length ? put(old, rest, value) : value;
    return next == null || (rest.length && !Object.keys(next).length) ? others : { ...others, [head]: next };
  };
  return Object.entries(draft).reduce((all, [key, value]) => put(all, JSON.parse(key), value), record(book));
}
// 과목별 저장·되돌리기·출력은 선택한 과목과 그 학생의 등교일만 처리한다.
// 기간·수업일·등교일은 다른 과목에도 영향을 주므로 별도로 알린다.
export function dateScope(draft, groups, subjects) {
  const selected = subjects && new Set(subjects);
  const students = new Set(groups.filter(g => !selected || selected.has(g.subject)).flatMap(g => g.students.map(t => t.sid)));
  const patch = {}, rest = {}, names = new Set();
  let common = 0;
  for (const [key, value] of Object.entries(draft)) {
    const [kind, first, second] = JSON.parse(key);
    const subject = kind === "dates" ? first : kind === "join" ? second : "";
    if (selected && (subject ? !selected.has(subject) : kind === "away" && !students.has(first))) {
      rest[key] = value;
    } else {
      patch[key] = value;
      if (subject) names.add(subject);
      else common++;
    }
  }
  return { patch, rest, common, names: [...names], dirty: Object.keys(patch).length > 0 };
}
// 출석부에 적을 날짜: 차시 순서대로 '12/14'
export function printDates(plan, teacher) {
  const saved = savedOf(plan, plan.dates, String(teacher || "").trim()), counts = countsOf(plan);
  return SESSION_KEYS.flatMap(([key]) => Array.from({ length: counts[key] }, (_, k) => shortDate(saved[key]?.[k])));
}
