import test from "node:test";
import assert from "node:assert/strict";
import { mergeScoreEdits, mergeWorkspacePayload } from "../src/gradeWorkspaceMerge.js";
import { studentDraft, studentEditPatch } from "../src/teacherScoreEntry.js";
import {
  addPlannedSessions, appendManualSessions, AttendanceConflict, changeAbsence, changeParticipation,
  clearParticipation, undoDay, undoParticipation,
} from "../src/preventEdit.js";
import { sessionHours } from "../src/preventAttendance.js";

const a = "20101", b = "20102", day = "2026-12-14", next = "2026-12-15";
const form = studentDraft(a, { writtenScores: { w: 70 }, areaScores: { p: 80 } });
const written = { ...form, writtenScores: { w: "85" } };
const perf = { ...form, areaScores: { p: "95" } };
const input = (edit, latest = form, stored) => studentEditPatch(form, edit, latest, stored);

test("입력창을 연 뒤 공동본이 바뀌어도 다른 시험의 변경은 보존", () => {
  const myEdit = input(perf);
  assert.equal(myEdit.value.writtenScores?.w, undefined);
  const prior = input(written).value;
  const stale = input(perf, studentDraft(a, form, prior), prior);
  assert.deepEqual(stale.conflicts, []);
  assert.deepEqual(stale.value.writtenScores, { w: 85 });
  assert.deepEqual(stale.value.areaScores, { p: 95 });
  const changed = input({ ...written, writtenScores: { w: 90 } }, studentDraft(a, form, prior), prior);
  assert.equal(changed.conflicts.length, 1);
});

test("같은 학생의 지필·수행 편집은 저장 순서와 관계없이 병합", () => {
  const one = { studentOverrides: { [a]: input(written).value } };
  const two = { studentOverrides: { [a]: input(perf).value } };
  for (const [x, y] of [[one, two], [two, one]]) {
    const { merged, scoreConflicts } = mergeWorkspacePayload({}, x, y);
    assert.equal(scoreConflicts.length, 0);
    assert.deepEqual(merged.studentOverrides[a].writtenScores, { w: 85 });
    assert.deepEqual(merged.studentOverrides[a].areaScores, { p: 95 });
  }
});

test("같은 지필 점수와 인정점 표시는 한 번에 선택하며, 0점·미입력·원본을 구분", () => {
  const own = { [a]: input({ ...form, writtenScores: { w: 0 }, recognized: { w: true } }).value };
  const other = { [a]: input({ ...form, writtenScores: { w: "" } }).value };
  const { issues } = mergeScoreEdits({}, own, other);
  assert.equal(issues.length, 1);
  for (const choice of ["mine", "school"]) {
    const result = mergeScoreEdits({}, own, other, { [issues[0].key]: choice });
    assert.deepEqual(result.issues, []);
    assert.equal(result.merged[a].writtenScores.w, choice === "mine" ? 0 : null);
    assert.equal(!!result.merged[a].recognized.w, choice === "mine");
  }
  assert.equal(mergeScoreEdits(own, {}, other).issues[0].kind, "student");
});

const doc = { students: { [a]: {}, [b]: {} }, sessions: {}, absences: {} };
const request = (sid, date, key = "수학") => ({ sid, date, key, method: "보충과제", defaultMax: 6 });
const hours = (d, sid, key = "수학") => sessionHours(d.sessions[key], sid).total;

test("같은 셀에 동시에 입력한 결석은 한 번만 반영하고 다른 사유의 덮어쓰기는 거부", () => {
  const reason = { kind: "미인정결석", periods: [] };
  const saved = changeAbsence(doc, doc, a, day, reason, "A");
  assert.equal(changeAbsence(saved, doc, a, day, reason, "B"), saved);
  assert.equal(changeAbsence(saved, doc, a, day, undefined, "B"), saved);
  assert.throws(() => changeAbsence(saved, doc, a, day, { kind: "질병결석" }, "B"), AttendanceConflict);
  assert.equal(changeAbsence(saved, doc, b, day, reason, "B").absences[a][day].by, "A");
});

test("출석부 같은 칸의 동시 참여 입력·취소와 기간 차시는 최신 상태를 다시 반전하지 않음", () => {
  const s = { id: "one", date: day, attend: {}, hours: 1 };
  const [entered] = changeParticipation([s], s, a);
  assert.deepEqual(changeParticipation([entered], s, a), [entered]);
  const [both] = changeParticipation([entered], s, b);
  const [removed] = changeParticipation([both], entered, a);
  assert.deepEqual(changeParticipation([removed], entered, a)[0].attend, { [b]: true });
  const period = { ...s, to: next, hours: 2 };
  const first = changeParticipation([period], period, a, [day, next]);
  assert.deepEqual(changeParticipation(first, period, a, [day, next]), first);
  assert.throws(() => changeParticipation([{ ...s, hours: 2 }], s, a), AttendanceConflict);
});

test("자동 채우기 재시도 시 같은 학생·기간을 중복하지 않고 변경된 결석과 한도를 반영", () => {
  const requests = [day, next, "2026-12-16", "2026-12-17"].map(date => request(a, date));
  const first = addPlannedSessions(doc, requests);
  assert.equal(hours(first.value, a), 3);
  assert.equal(addPlannedSessions(first.value, requests).changes.length, 0);
  const changed = changeAbsence({ ...doc, maxHours: { 수학: 3 } }, doc, a, day, { kind: "질병결석" }, "A");
  assert.deepEqual(addPlannedSessions(changed, requests).changes.map(c => c.session.date), [next]);
  const registered = { ...doc, programs: { [a]: { general: 3 } } };
  assert.equal(addPlannedSessions(registered, requests).changes.length, 0);
});

test("되돌리기는 내가 만든 참여만 취소하고 같은 차시의 다른 학생과 다른 과목은 유지", () => {
  const first = addPlannedSessions(doc, [request(a, day)]);
  const after = addPlannedSessions(first.value, [request(a, day, "영어"), request(b, day)]).value;
  assert.equal(after.sessions.수학.length, 1);
  const undone = undoParticipation(after, first.changes);
  assert.deepEqual([hours(undone, a), hours(undone, a, "영어"), hours(undone, b)], [0, 1, 1]);
  const conflict = { ...after, sessions: { 수학: [{ ...after.sessions.수학[0], method: "온라인 콘텐츠" }] } };
  assert.throws(() => undoParticipation(conflict, first.changes), AttendanceConflict);
});

test("학생별 초기화는 확인한 범위만 지우고 복원 시 나중에 입력된 차시를 유지", () => {
  const first = addPlannedSessions(doc, [request(a, day)]).value;
  const after = addPlannedSessions(first, [request(a, next)]).value;
  const clear = clearParticipation(after, first, a);
  assert.equal(hours(clear.value, a), 1);
  assert.equal(hours(undoParticipation(clear.value, clear.changes), a), 2);
  const other = addPlannedSessions(clear.value, [request(a, day)]).value;
  assert.throws(() => undoParticipation(other, clear.changes), AttendanceConflict);
  assert.throws(() => appendManualSessions(other.sessions.수학, [], first.sessions.수학), AttendanceConflict);
});

test("출결 저장 되돌리기는 그 날짜만 되돌리고, 그 뒤 다른 사람이 고친 칸은 덮어쓰지 않는다", () => {
  const saved = changeAbsence(doc, doc, a, day, { kind: "미인정결석", periods: [] }, "A");
  const later = changeAbsence(saved, saved, a, next, { kind: "질병결석", periods: [] }, "B");
  const undone = undoDay(later, doc, saved, day);
  assert.equal(undone.absences[a][day], doc.absences?.[a]?.[day]);
  assert.equal(undone.absences[a][next].kind, "질병결석");
  assert.equal(later.absences[a][day].kind, "미인정결석");
  const changed = changeAbsence(saved, saved, a, day, { kind: "기타결석", periods: [] }, "B");
  assert.throws(() => undoDay(changed, doc, saved, day), AttendanceConflict);
});
