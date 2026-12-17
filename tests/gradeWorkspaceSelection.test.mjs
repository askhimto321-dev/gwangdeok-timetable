import test from "node:test";
import assert from "node:assert/strict";
import { hasScoreFiles, matchesWorkspace, savedSubjectId, workspaceScope } from "../src/gradeWorkspaceSelection.js";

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
