// 인쇄·PDF와 한글에서 동일한 차시 순서, 프로그램별 시수와 합계를 사용한다.
import { attendHours, methodGroup, programByMethod, sameSubject, sessionHours } from "./preventAttendance.js";

const md = iso => iso ? `${Number(iso.slice(5, 7))}/${Number(iso.slice(8, 10))}` : "";
export const spanLabel = ({ date, to }) => to && date
  ? `${md(date)}~${to.slice(0, 7) === date.slice(0, 7) ? Number(to.slice(8, 10)) : md(to)}`
  : md(date);

export function partOf({ data, subject, sessions, sid, credit }) {
  const max = Number(Object.entries(data.maxHours || {}).find(([k]) => sameSubject(k, subject))?.[1]) || (credit || 1) * 3;
  const h = sessionHours(sessions, sid);
  const pm = programByMethod(data.programs?.[sid], subject, max);
  const g = m => pm[m] || 0;
  return {
    sup: h["보충과제"] + g("보충과제"),
    on: h["온라인 콘텐츠"],
    emo: h["정서지원"] + g("상담 프로그램") + g("학습코칭 프로그램") + g("두드림학교") + g("정서지원"),
    men: h["학습멘토링"] + g("학습멘토링"),
    base: h["기초학력 연계"] + g("기초학력 연계"),
    total: h.total + Object.values(pm).reduce((a, b) => a + b, 0),
    programTasks: g("보충과제"),
  };
}

const grouped = new Set(["정서지원", "학습멘토링", "기초학력 연계"]);
const rank = { 보충과제: 0, "온라인 콘텐츠": 1 };

export function attendanceBook({ year, sem, subject, teacher, sessions, takers, nameOf, data, credit }) {
  const students = takers.map(sid => ({
    sid, name: nameOf(sid), ...partOf({ data, subject, sessions, sid, credit }),
  }));
  const dates = sessions.flatMap(s => [s.date, s.to]).filter(Boolean).sort();
  const aggRange = Number(sem) === 2 ? "9/1~11/30"
    : spanLabel({ date: dates[0], to: dates.at(-1) !== dates[0] ? dates.at(-1) : "" });
  const max = key => Math.max(0, ...students.map(r => r[key])) || "";
  const aggregates = [
    { label: "정서적지원", key: "emo", hours: "개별" },
    { label: "학습멘토링", key: "men", hours: max("men") },
    { label: "기초학력", key: "base", hours: max("base") },
  ];
  const dated = sessions.filter(s => !grouped.has(methodGroup(s.method)))
    .sort((a, b) => String(a.date).localeCompare(String(b.date)) || (rank[a.method] ?? 9) - (rank[b.method] ?? 9));
  const cols = dated.map(s => ({
    method: s.method, date: spanLabel(s), hours: s.hours, period: !!s.to,
    vals: Object.fromEntries(takers.map(sid => [sid, attendHours(s, sid)])),
    days: s.to ? Object.fromEntries(takers.map(sid => [sid, (s.on?.[sid] || []).map(d => Number(d.slice(8)) + "일").join(" ")])) : {},
  }));
  // 교수부가 보충과제로 명시한 개별 시수에는 수업 날짜를 임의로 붙이지 않는다.
  if (students.some(r => r.programTasks)) {
    cols.push({ method: "보충과제", date: "", hours: "개별", period: false, days: {},
      vals: Object.fromEntries(students.map(r => [r.sid, r.programTasks])) });
  }
  const operated = method => dated.filter(s => s.method === method).reduce((n, s) => n + (Number(s.hours) || 0), 0);
  const info = { sup: operated("보충과제"), on: operated("온라인 콘텐츠"), online: dated.some(s => s.method === "온라인 콘텐츠") };
  return { year, sem, subject, teacher, credit, info, aggRange, aggregates, cols, students };
}
