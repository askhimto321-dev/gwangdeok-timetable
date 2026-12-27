import { test } from "node:test";
import assert from "node:assert/strict";
import { assignDates, awayOf, clashes, dateGroups, dateScope, daysOf, readProgramPeriod, validDate, hourOf, methodHours, patchBook, pathKey, periodOf, printDates, programDate, withDate, withHours } from "../src/addDates.js";
import { dropStudent } from "../src/leaveStudent.js";

const s = (sid, teacher = "교사A") => ({ sid, name: `학생${sid}`, teacher });
const plan = (subject, targets, extra = {}) => ({ subject, credit: 4, split: { task: 4, emo: 4, online: 4 }, emoWhen: "12월 31일(목) 1-4교시", targets, ...extra });
const days = daysOf({ from: "2026-12-14", to: "2026-12-31" });
const none = () => false;
let seed = 7; const random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const list = d => ["task", "emo", "online"].flatMap(k => d[k]);

test("기본 기간은 12.14.~12.31.이고 주말·성탄절·쉬는 날·마지막 수업일 뒤를 뺀다", () => {
  assert.deepEqual(periodOf({}, { year: 2026, sem: "2" }), { from: "2026-12-14", to: "2026-12-31" });
  assert.deepEqual(periodOf({ from: "2026-12-16" }, { year: 2026, sem: "2" }), { from: "2026-12-16", to: "2026-12-31" });
  assert.deepEqual(periodOf({}, { year: 2026, sem: "1", endDate: "2026-07-17" }), { from: "2026-07-04", to: "2026-07-17" });
  assert.deepEqual(periodOf({}, { year: 2026, sem: "1" }), { from: "", to: "" });
  assert.equal(days.length, 13);
  assert.ok(!days.includes("2026-12-25") && !days.includes("2026-12-19"));
  assert.equal(daysOf({ from: "2026-12-14", to: "2026-12-31" }, new Set(["2026-12-14"]), "2026-12-30").length, 11);
  assert.deepEqual(daysOf({ from: "2026-12-31", to: "2026-12-14" }), []);
});

test("결석은 출결에서 가져오고 직접 고친 날이 먼저다", () => {
  const away = awayOf({ away: { 20101: { "2026-12-15": false, "2026-12-16": true } } }, { 20101: { "2026-12-15": { kind: "질병결석" }, "2026-12-17": { kind: "질병결석" }, "2026-12-18": { kind: "지각", periods: [1] } } });
  assert.deepEqual(["15", "16", "17", "18"].map(d => away("20101", `2026-12-${d}`)), [false, true, true, false]);
});

test("모두 등교한 날에서만 배정하고, 정서지원은 계획서의 운영시기를 쓴다", () => {
  const absent = { 20101: ["2026-12-14", "2026-12-15"], 20102: ["2026-12-16"] };
  const away = (sid, d) => (absent[sid] || []).includes(d);
  const [group] = dateGroups([plan("경제", [s("20101"), s("20102")])], {}, 2026);
  for (const mode of ["random", "spread"]) {
    const [{ dates }] = assignDates([group], { days, away, mode, random });
    assert.deepEqual(dates.emo, Array(4).fill("2026-12-31"));
    const rest = [...dates.task, ...dates.online];
    assert.equal(new Set(rest).size, 8);
    assert.ok(rest.every(d => days.includes(d) && !["14", "15", "16"].includes(d.slice(8))));
    assert.deepEqual(dates.task, [...dates.task].sort());
  }
});

test("여러 과목을 듣는 학생은 날짜가 고르게 흩어지고, 날이 모자라면 같은 날을 다시 쓴다", () => {
  const groups = dateGroups(["가", "나", "다"].map(x => plan(x, [s("20101", x)], { split: { task: 4, emo: 0, online: 0 } })), {}, 2026);
  const out = assignDates(groups, { days, away: none, random }).flatMap(x => list(x.dates).filter(Boolean));
  assert.equal(new Set(out).size, 12);
  const two = days.slice(0, 2), [{ dates }] = assignDates([groups[0]], { days: two, away: none, random });
  assert.deepEqual(dates.task, [two[0], two[0], two[1], two[1]]);
  const [{ dates: empty }] = assignDates([groups[0]], { days: [], away: none });
  assert.deepEqual(empty.task, ["", "", "", ""]);
});

test("빈 칸 배정은 결석일을 포함해 기존 일정을 모두 유지하고 날짜가 없는 차시만 배정한다", () => {
  const book = { dates: { 경제: { 교사A: { task: ["2026-12-14", "2026-12-15", ""], emo: ["2026-12-30"] } } } };
  const away = (sid, d) => d === "2026-12-15";
  const [group] = dateGroups([plan("경제", [s("20101")])], book, 2026);
  assert.deepEqual(group.sessions.filter(x => clashes(group, x, { days, away })).map(x => x.no), [2]);
  const [{ dates }] = assignDates([group], { days, away, blanksOnly: true, random });
  assert.deepEqual(dates.task.slice(0, 2), ["2026-12-14", "2026-12-15"]);
  assert.ok(!dates.task.slice(2).includes("2026-12-15"));
  assert.ok(!assignDates([group], { days, away, random })[0].dates.task.includes("2026-12-15"));
  assert.deepEqual(dates.emo, ["2026-12-30", "2026-12-31", "2026-12-31", "2026-12-31"]);
  assert.ok(list(dates).every(Boolean));
});

test("고친 값만 최신 자료에 얹고, 빈 가지는 남기지 않는다", () => {
  const book = { away: { 20101: { "2026-12-15": true } }, dates: { 경제: { 교사A: { task: ["2026-12-14"] } } } };
  const next = patchBook(book, { [pathKey("away", "20101", "2026-12-15")]: null, [pathKey("skip", "2026-12-18")]: true, [pathKey("dates", "경제", "교사B")]: { task: ["2026-12-16"] } });
  assert.deepEqual(next, { skip: { "2026-12-18": true }, dates: { 경제: { 교사A: { task: ["2026-12-14"] }, 교사B: { task: ["2026-12-16"] } } } });
  assert.ok(book.away[20101]);
  assert.deepEqual(patchBook(undefined), {});
});

test("출석부에는 차시 순서대로 적고, 학생을 빼면 등교일도 지운다", () => {
  const p = plan("경제", [s("20101")], { split: { task: 2, emo: 1, online: 1 } });
  const [group] = dateGroups([p], {}, 2026);
  assert.deepEqual(printDates({ ...p, dates: { 교사A: withDate(group, group.sessions[1], "2026-12-21") } }, "교사A"), ["", "12/21", "", ""]);
  assert.deepEqual(printDates(p, "교사A"), ["", "", "", ""]);
  assert.equal(programDate(p, 2026), "2026-12-31");
  assert.equal(programDate({ emoWhen: "1/5(화)" }, 2026), "2027-01-05");
  assert.equal(programDate({ emoWhen: "학기 말" }, 2026), "");
  assert.deepEqual(dropStudent({ students: { 20101: {} }, addBook: { away: { 20101: { "2026-12-15": true }, 20102: {} }, join: { 20101: { 경제: {} } } } }, "20101").addBook, { away: { 20102: {} }, join: {} });
});

test("담당 미정일 때 정한 날짜는 선생님을 정한 뒤에도 남는다", () => {
  const dates = { "": { task: ["2026-12-21"] } }, first = (targets, extra) => dateGroups([plan("경제", targets)], { dates: { 경제: { ...dates, ...extra } } }, 2026).find(g => g.teacher === "교사A").sessions[0].date;
  assert.equal(first([s("20101")]), "2026-12-21");
  assert.equal(first([s("20101")], { 교사A: { task: [""] } }), "");
  assert.equal(first([s("20101"), s("20102", "")]), "");
  assert.equal(printDates(plan("경제", [s("20101")], { dates }), "교사A")[0], "12/21");
});

test("참여시간은 등교 1·결석 0이고 직접 입력한 0은 날짜를 옮겨도 유지한다", () => {
  const p = plan("경제", [s("20101"), s("20102")], { split: { task: 2, emo: 1, online: 0 } });
  const book = { dates: { 경제: { 교사A: { task: ["2026-12-21", "2026-12-22"], emo: ["2026-12-31"] } } }, join: { 20101: { 경제: { task0: { d: "2026-12-21", v: 0 }, task1: { d: "2026-12-18", v: 0 } } } } };
  const away = (sid, d) => sid === "20102" && d === "2026-12-31";
  const out = withHours(p, book, 2026, away);
  assert.deepEqual(out.targets.map(t => t.hours), [[0, 0, 1], [1, 1, 0]]);
  assert.deepEqual(methodHours(p, out.targets[1].hours), { task: 2, emo: 0, online: 0 });
  assert.deepEqual(withHours(p, {}, 2026, away).targets[0].hours, [null, null, null]);
  assert.deepEqual(methodHours(p), { task: null, emo: null, online: null });
  // 계획서로 정해진 정서지원 날의 결석은 참여시간 0으로 끝나고, 다시 정할 칸이 아니다.
  const [group] = dateGroups([p], book, 2026);
  assert.ok(group.sessions.every(x => !clashes(group, x, { days, away })));
  assert.equal(hourOf("경제", group.sessions[2], "20102", { away }), 0);
});

test("학년도 3월부터 다음 해 2월까지 실제로 있는 날짜만 인정한다", () => {
  let rejected = 0;
  for (const year of [2026, 2027]) {
    for (let month = 1; month <= 12; month++) for (let day = 1; day <= 31; day++) {
      const y = year + Number(month < 3);
      const real = day <= new Date(Date.UTC(y, month, 0)).getUTCDate();
      const iso = [y, String(month).padStart(2, "0"), String(day).padStart(2, "0")].join("-");
      assert.equal(programDate({ emoWhen: `${month}월 ${day}일` }, year), real ? iso : "");
      assert.equal(validDate(iso), real);
      if (!real) rejected++;
    }
  }
  assert.equal(rejected, 13);
  assert.equal(programDate({ emoWhen: "2027-02-28" }, 2026), "2027-02-28");
  assert.equal(programDate({ emoWhen: "2027. 2. 28. 1-4교시" }, 2026), "2027-02-28");
  assert.equal(programDate({ emoWhen: "2028년 2월 29일" }, 2027), "2028-02-29");
  assert.equal(programDate({ emoWhen: "2028년 2월 29일" }, 2026), "");
  assert.ok(readProgramPeriod("2/25 ~ 2/29", 2026).error);
  assert.equal(readProgramPeriod("학기 말 1-4교시", 2026).error, "");
  assert.deepEqual(daysOf({ from: "2027-02-29", to: "2027-03-04" }), []);
});

test("없는 날짜를 보충 임의 날짜로 바꾸거나 1시수로 집계하지 않고 저장 원본도 건드리지 않는다", () => {
  const p = plan("스포츠 문화", [s("20101")], { split: { task: 2, emo: 1 }, emoWhen: "2월 29일" });
  for (const stored of ["", "2027-02-29"]) {
    const book = { dates: { [p.subject]: { 교사A: { emo: [stored] } } } };
    const original = structuredClone(book);
    const [group] = dateGroups([p], book, 2026);
    for (const blanksOnly of [true, false]) {
      const [{ dates }] = assignDates([group], { days, away: none, blanksOnly, random });
      assert.equal(dates.emo[0], stored);
      const updated = { dates: { [p.subject]: { 교사A: dates } } };
      const [target] = withHours(p, updated, 2026, none).targets;
      assert.deepEqual(target.hours, [1, 1, null]);
      assert.equal(methodHours(p, target.hours).emo, null);
      assert.equal(printDates({ ...p, dates: updated.dates[p.subject] }, "교사A")[2], "");
    }
    assert.deepEqual(book, original);
  }
  assert.equal(hourOf("기하", { key:"task", k:0, date:"2027-02-29" }, "20101", { away:none }), null);
  const marked = { 20101: { 기하: { task0: { d: "2026-12-16", v: 1 } } } };
  assert.equal(hourOf("기하", { key:"task", k:0, date:"2026-12-17" }, "20101", { away:()=>true, join:marked }), 0);
});

test("선택한 과목만 출력·저장·되돌릴 때 다른 과목과 다른 학생의 변경을 남긴다", () => {
  const groups = dateGroups([plan("기하", [s("20101")]), plan("경제", [s("20102")])], {}, 2026);
  const own = { [pathKey("dates", "기하", "교사A")]: { task:[days[0]] }, [pathKey("join","20101","기하","task0")]:null, [pathKey("away","20101",days[1])]:true, [pathKey("skip",days[2])]:null };
  const other = { [pathKey("dates","경제","교사A")]:{ task:[days[4]] }, [pathKey("join","20102","경제","task0")]:null, [pathKey("away","20102",days[1])]:true };
  const draft = { ...own, ...other };
  const scope = dateScope(draft, groups, ["기하"]);
  assert.deepEqual(scope.patch, own);
  assert.deepEqual(scope.rest, other);
  assert.deepEqual(scope.names, ["기하"]);
  assert.equal(scope.common, 2);
  assert.deepEqual(dateScope(draft, groups).patch, draft);
  assert.equal(dateScope(other, groups, ["기하"]).dirty, false);
});
