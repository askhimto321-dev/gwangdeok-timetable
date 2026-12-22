import { test } from "node:test";
import assert from "node:assert/strict";
import { normalizeHandover, normalizeTask, schoolYearOf } from "../src/handover.js";
import { boardCounts, boardPeople, boardRows, boardUnits, filterRoles, personUnits, stepsForPerson, stepTiming } from "../src/handoverBoard.js";

const roles = normalizeHandover({ depts: [], roles: [
  { title: "기획", ownerId: "A", ownerName: "교사 A", duties: [
    { id: "a", text: "행사 준비", group: "shared" }, { id: "b", text: "정산" }] },
  { title: "운영", ownerId: "B", ownerName: "교사 B", duties: [
    { id: "c", text: "행사 진행", group: "shared", editors: [{ id: "A", name: "교사 A" }] },
    { id: "d", text: "현장 방문" }] },
  { title: "미정", duties: [{ id: "e", text: "기타" }] },
] }).roles;
const units = boardUnits(roles, "c");
const ids = rows => rows.map(row => row.duty.id);
const tasksFor = list => new Map(list.map((t, i) => [units[i].key, normalizeTask(t)]));
const step = (month, when, done = false) => ({ month, when, done, doneYear: schoolYearOf() });

test("내 업무는 담당·공동 편집 범위 안에서만 검색한다", () => {
  const find = (id, query) => filterRoles(roles, id, true, query).flatMap(r => r.duties.map(d => d.id));
  assert.deepEqual(find("A"), ["a", "b", "c"]);
  assert.deepEqual(find("A", "교사 b"), ["c"]);
  assert.deepEqual(find("A", " 현장방문 "), []);
  assert.deepEqual(find("A", "교사Ａ"), ["a", "b", "c"]);
  assert.deepEqual(find(""), []);
  assert.equal(roles[1].duties.length, 2);
});

test("공동 업무는 선택한 담당을 유지하고 같은 달 여러 단계도 업무 한 건으로 센다", () => {
  const tasks = tasksFor([{ steps: [step(3, "3일"), step(3, "8일"), step(0, "")] }, {}]);
  assert.deepEqual(ids(units), ["c", "b", "d", "e"]);
  assert.equal(units[0].members.length, 2);
  assert.deepEqual(ids(boardRows(units, tasks, 3, "행사준비")), ["c"]);
  assert.deepEqual(ids(boardRows(units, tasks, 0)), ["c"]);
  assert.deepEqual(boardRows(units, tasks, 4), []);
  const counts = boardCounts(units, tasks);
  assert.deepEqual([counts[-1], counts[0], counts[3], counts[4]], [4, 1, 1, 0]);
});

test("월별 목록은 미완료 단계 중 가장 이른 날, 완료 업무는 마지막 날로 정렬한다", () => {
  const tasks = tasksFor([
    { steps: [step(12, "말"), step(12, "10일", true), step(12, "12.22")] },
    { steps: [step(12, "중순")] },
    { steps: [step(12, "8일", true), step(12, "16일", true)] },
    { steps: [step(12, "초")] },
  ]);
  const rows = boardRows(units, tasks, 12);
  assert.deepEqual(ids(rows), ["e", "b", "c", "d"]);
  assert.equal(rows[2].next.when, "12.22");
  assert.equal(rows[2].done, 1);
  assert.equal(rows[3].next.when, "16일");
  assert.deepEqual(ids(boardRows(units, tasks, 12, "", "done")), ["d"]);
  assert.equal(tasks.get(units[0].key).steps[0].when, "말");
});

test("주차와 주간 범위는 시작 주 순으로 표시하며 예정일로 처리하지 않는다", () => {
  const labels = ["말", "1주", "1~2주", "2주", "하순"];
  const tasks = tasksFor([
    { steps: labels.map(when => step(3, when)) },
    { steps: [step(3, "하순")] },
    { steps: [step(3, "2주~3주")] },
    { steps: [step(3, "3월 1주차", true), step(3, "3주차")] },
  ]);
  const rows = boardRows(units, tasks, 3);
  assert.deepEqual(ids(rows), ["c", "d", "e", "b"]);
  assert.deepEqual(rows.map(r => r.next.when), ["1주", "2주~3주", "3주차", "하순"]);
  assert.deepEqual(rows[0].steps.map(s => s.when), ["1주", "1~2주", "2주", "말", "하순"]);
  assert.deepEqual(tasks.get(units[0].key).steps.map(s => s.when), labels);
  for (const row of rows) for (const s of row.steps) {
    assert.equal(stepTiming(s, new Date(2026, 2, 30)), "");
  }
});

test("단계 제목은 해당 달에서만 검색하고 전년도 완료 표시는 올해 미완료로 계산한다", () => {
  const tasks = tasksFor([
    { steps: [{ ...step(1, "2일", true), doneYear: schoolYearOf() - 1, title: "장소 섭외" }, step(12, "1일", true)] },
    { steps: [step(3, "20일")] },
    { steps: [step(3, "20일")] },
  ]);
  assert.deepEqual(ids(boardRows(units, tasks, -1, "", "todo")), ["b", "d", "c"]);
  assert.deepEqual(ids(boardRows(units, tasks, 1, "장소섭외")), ["c"]);
  assert.deepEqual(ids(boardRows(units, tasks, 12, "장소섭외")), []);
});

test("읽기 실패, 자료만 있는 업무, 미작성을 구분한다", () => {
  const tasks = tasksFor([{ changes: "변경" }, { files: [{}] }, { summary: "  " }]);
  assert.deepEqual(boardRows(units, tasks, -1).map(r => r.status), ["written", "written", "blank", "error"]);
  assert.deepEqual(ids(boardRows(units, tasks, -1, "", "blank")), ["d"]);
});

test("인수인계는 학년도에 맞는 명확한 미완료 예정일만 강조한다", () => {
  const today = new Date(2026, 11, 21, 15);
  const label = (when, extra = {}) => stepTiming({ month: 12, when, ...extra }, today);
  for (const when of ["20일", "12.20.", "2026-12-20"]) assert.equal(label(when), "지남");
  for (const when of ["21", "12월 21일", "12/21"]) assert.equal(label(when), "오늘");
  assert.equal(label("22일"), "내일");
  assert.equal(label("20일", { done: true, doneYear: 2026 }), "");
  assert.equal(label("20일", { done: true, doneYear: 2025 }), "지남");
  for (const when of ["중순", "매주", "1일~5일", "미정", "0일", "11/20", "2025-12-21", "12.32", "28일"]) {
    assert.equal(label(when), "", when);
  }
  assert.equal(label("1일", { month: 0 }), "");
  assert.equal(label("1일", { month: -1 }), "");
});

test("인수인계의 1·2월은 학년도 다음 해로 계산하고 존재하지 않는 날은 제외한다", () => {
  const dec31 = new Date(2026, 11, 31, 15);
  assert.equal(stepTiming({ month: 1, when: "1일" }, dec31), "내일");
  assert.equal(stepTiming({ month: 12, when: "31일" }, new Date(2027, 0, 1)), "지남");
  assert.equal(stepTiming({ month: 2, when: "29일" }, new Date(2027, 1, 28)), "");
  assert.equal(stepTiming({ month: 2, when: "29일" }, new Date(2028, 1, 28)), "내일");
});

test("담당자별 업무 수에서 공동 편집과 주 담당이 겹쳐도 하나의 문서로 센다", () => {
  const people = boardPeople(units, "B");
  assert.deepEqual(people.map(p => [p.value, p.mine, p.keys.size]), [
    ["owner:B", true, 2], ["owner:A", false, 2], ["unassigned", false, 1],
  ]);
  assert.deepEqual(ids(personUnits(units, "owner:A")), ["a", "b"]);
  assert.deepEqual(ids(personUnits(units, "owner:B")), ["c", "d"]);
  assert.deepEqual(ids(personUnits(units, "unassigned")), ["e"]);
  assert.deepEqual(ids(personUnits(units, "")), ["c", "b", "d", "e"]);
  assert.deepEqual(ids(personUnits(units, "owner:A", "c")), ["c", "b"]);
  assert.deepEqual(ids(personUnits(units, "owner:A", "d")), ["a", "b"]);
  assert.equal(units[0].duty.id, "c");
});

test("다른 담당의 한 문서만 공동 편집할 때 나머지 개인 업무는 섞이지 않는다", () => {
  const editOnly = boardUnits([roles[1]]);
  assert.deepEqual(ids(personUnits(editOnly, "owner:A")), ["c"]);
  assert.equal(boardPeople(editOnly, "A")[0].keys.size, 1);
  assert.deepEqual(ids(personUnits(editOnly, "owner:없는담당")), []);
});

test("따체는 따라체험 업무와 연결하고 코멘트만 있는 업무도 미작성에서 제외한다", () => {
  const sample = [{ ...roles[0], duties: [{ id: "camp", text: "따라 체험 1" }, { id: "other", text: "학년 기획" }] }];
  const list = boardUnits(sample);
  const tasks = new Map(list.map((unit, i) => [unit.key, normalizeTask(i ? {} : { comments: [{ text: "메모" }] })]));
  assert.deepEqual(ids(boardRows(list, tasks, -1, "따체", "written")), ["camp"]);
  assert.deepEqual(ids(boardRows(list, tasks, -1, "", "blank")), ["other"]);
  assert.deepEqual(filterRoles(sample, "A", true, "따 체")[0].duties.map(d => d.id), ["camp"]);
});

test("분담 단계 중 함께는 각각의 개인 보기에만 더하고 전체와 월별에서는 중복 집계하지 않는다", () => {
  const steps = [{ who: "a", month: 3 }, { who: "c", month: 4 }, { who: "all", month: 3 }, { who: "", month: 4 }];
  assert.deepEqual(stepsForPerson(steps, "a"), [steps[0], steps[2]]);
  assert.deepEqual(stepsForPerson(steps, "c"), [steps[1], steps[2]]);
  assert.deepEqual(stepsForPerson(steps, "none"), [steps[3]]);
  assert.deepEqual(stepsForPerson(steps, "all"), [steps[2]]);
  assert.equal(stepsForPerson(steps, "").length, 4);
  assert.deepEqual(stepsForPerson(steps.filter(s => s.month === 4), "a"), []);
});
