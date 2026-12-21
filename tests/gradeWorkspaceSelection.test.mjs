import test from "node:test";
import assert from "node:assert/strict";
import { hasScoreFiles, matchesWorkspace, savedSubjectId, workspaceScope, workspaceEntry, nextResultView, replacedWrittenExam } from "../src/gradeWorkspaceSelection.js";

const scope = { year: 2026, semester: 2, grade: 2, subject: "생명과학" };
const entry = (overrides = {}) => ({ ...scope, written: [{ id: "exam" }], performance: [], ...overrides });
const tab = (id, overrides) => ({ id, shared: entry(overrides) });

test("새 기기도 저장한 동일 학기 공동본을 찾고 빈 임시본에 가리지 않는다", () => {
  const school = tab("school");
  const empty = { id: "draft", local: entry({ written: [] }) };
  assert.equal(savedSubjectId([school], scope), "school");
  assert.equal(savedSubjectId([empty, school], scope), "school");
  assert.equal(savedSubjectId([{ ...school, local: empty.local }], scope), "school");
  assert.equal(savedSubjectId([{ id: "draft", local: entry() }], scope), "draft");
  assert.equal(hasScoreFiles({ performance: [{ id: "project" }] }), true);
  assert.equal(hasScoreFiles(empty.local), false);
});

test("다른 학기·학년·연도와 누락된 자료는 자동으로 고르지 않는다", () => {
  const others = [{ year: 2025 }, { semester: 1 }, { grade: 3 }, { year: null }, { subject: "" }];
  for (const change of others) {
    assert.equal(savedSubjectId([tab("wrong", change)], scope), "");
    assert.equal(matchesWorkspace(entry(change), scope), false);
  }
  assert.equal(matchesWorkspace(entry({ semester: "sem2", grade: "2" }), scope), true);
  assert.equal(savedSubjectId([tab("a"), tab("b")], scope), "");
  assert.equal(savedSubjectId([tab("a")], { ...scope, subject: "" }), "");
});

test("이전 임시본에서는 화면 메타데이터보다 파일의 학기를 우선한다", () => {
  const file = { ...scope, semester: 1 };
  const old = { written: [file], settings: { workspaceMeta: scope } };
  assert.deepEqual(workspaceScope(old), file);
  assert.equal(matchesWorkspace(old, scope), false);
  assert.equal(matchesWorkspace(old, file), true);
  assert.equal(matchesWorkspace({ performance: [scope] }, scope), true);
  assert.equal(matchesWorkspace(entry({ written: [scope, file] }), scope), false);
  assert.equal(matchesWorkspace(entry({ performance: [{ subject: "화학" }] }), scope), false);
});

test("저장 키가 같아도 다른 과목이나 과목 번호를 합치지 않는다", () => {
  for (const subject of ["생명과학Ⅰ", "생명과학Ⅱ", "생명", "생명과학 실험"]) {
    const item = tab("same", { subject });
    assert.equal(savedSubjectId([item], scope), "");
    assert.equal(savedSubjectId([{ ...item, local: entry() }], scope), "");
  }
  assert.equal(savedSubjectId([tab("space", { subject: "생명 과학" })], scope), "space");
  assert.equal(savedSubjectId([tab("roman", { subject: "생명과학Ⅱ" })], { ...scope, subject: "생명과학 II" }), "roman");
});

test("약칭은 이번 학기·학년의 담당 과목에 명시됐을 때만 사용한다", () => {
  const alias = tab("alias", { subject: "생과" });
  const assignment = { subject: scope.subject, grade: "2", semester: "sem2", label: "생과" };
  assert.equal(savedSubjectId([alias], scope), "");
  assert.equal(savedSubjectId([alias], scope, [{ ...assignment, grade: "1" }]), "");
  assert.equal(savedSubjectId([alias], scope, [{ ...assignment, semester: "sem1" }]), "");
  assert.equal(savedSubjectId([alias], scope, [assignment]), "alias");
  assert.equal(savedSubjectId([alias, tab("exact")], scope, [assignment]), "exact");
});

test("구형 기하 공동본의 학기와 과목을 복원하되 명시적인 불일치는 거부한다", () => {
  const geo = { ...scope, subject: "기하" };
  const legacy = { id: "old", written: [{ ...geo, id: "first" }] };
  const restored = workspaceEntry("current", legacy);
  assert.equal(restored.id, "current");
  assert.equal(restored.subject, geo.subject);
  assert.ok(matchesWorkspace(restored, geo));
  assert.ok(matchesWorkspace(workspaceEntry("meta", { settings: { workspaceMeta: geo } }), geo));
  assert.equal(matchesWorkspace(workspaceEntry("old", { ...legacy, semester: 1 }), geo), false);
  assert.equal(matchesWorkspace(workspaceEntry("old", { ...legacy, subject: "대수" }), geo), false);
  assert.equal(legacy.subject, undefined);
});

test("같은 과목의 파일만 있는 임시본보다 0점·결시도 포함한 학생 명단을 먼저 연다", () => {
  const empty = { id: "empty", local: entry({ written: [{ id: "a", students: {} }] }) };
  for (const row of [{ score: 0 }, { score: null, status: "결시" }]) {
    const school = tab("school", { written: [{ id: "b", students: { demo: row } }] });
    assert.equal(savedSubjectId([empty, school], scope), "school");
    assert.equal(savedSubjectId([empty, school, { ...school, id: "other" }], scope), "");
  }
});

test("재등록된 시험을 이름으로 다시 열고 중복·삭제·개명 시 학기말 성적으로 이동한다", () => {
  const first = { id: "first", title: "1차 정기시험" };
  const second = { id: "second", title: "2차 정기시험" };
  const next = { id: "updated", title: "１차정기시험" };
  const old = [first, second];
  assert.equal(nextResultView(first.id, old, [second, next]), next.id);
  assert.equal(nextResultView(first.id, old, [second]), "combined");
  assert.equal(nextResultView(first.id, old, [{ ...next, title: "수정" }]), "combined");
  assert.equal(nextResultView(first.id, old, [next, { ...next, id: "again" }]), "combined");
  for (const key of ["combined", "forecast", "minimum", second.id]) {
    assert.equal(nextResultView(key, old, [next, second]), key);
  }
  assert.equal(replacedWrittenExam({ written: old }, { written: [second, next] }), true);
  assert.equal(replacedWrittenExam({ written: old }, { written: [second] }), false);
  assert.equal(replacedWrittenExam({ written: old }, { written: [next, ...old] }), false);
});
