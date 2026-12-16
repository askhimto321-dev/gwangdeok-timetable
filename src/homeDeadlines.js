import { recordWindow } from "./recordDeadlines.js";

const localDay = iso => new Date(iso + "T00:00:00").getTime();
const key = text => String(text).replace(/[\s·ㆍ]/g, "");

// 학사일정이 빽빽해도 시험과 제출 기한 자리는 먼저 확보한다.
export function homeDeadlines({ events, now, exam, openCalc, openRecords, calendar }) {
  const dates = recordWindow(now);
  const priority = [];
  const regular = [];
  if (openRecords && dates.toEnd >= 0 && dates.toStart <= 7) {
    priority.push({ title: "생기부 제출 마감", date: dates.end, days: dates.toEnd, open: openRecords });
  }
  if (exam?.phase === "after" && openCalc && exam.checkLeft >= 0) {
    priority.push({ title: "성적 산출 · 확인", date: localDay(exam.checkEnd), days: exam.checkLeft, open: openCalc, detail: exam.label });
  } else if (exam?.phase === "before" || exam?.phase === "today") {
    const date = localDay(exam.date);
    priority.push({ title: exam.label, date, end: localDay(exam.examEnd), days: Math.round((date - dates.today) / 86400000), open: calendar });
  }
  for (const event of events) {
    // 시험을 1일차, 2일차로 나눠 등록한 경우에도 하나의 기간으로 표시한다.
    const label = key(event.label);
    if (priority.some(item => event.start >= item.date && event.start <= (item.end ?? item.date) &&
      key(item.title) === (item.end ? label.replace(/\(?\d일차\)?$/, "") : label))) continue;
    if (regular.some(item => item.date === event.start && item.end === event.end && key(item.title) === label)) continue;
    regular.push({ title: event.label, days: event.days, date: event.start, end: event.end, open: calendar });
  }
  return [...priority.sort((a, b) => a.date - b.date).map(item => ({ ...item, priority: true })), ...regular].slice(0, 4);
}
