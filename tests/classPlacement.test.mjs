import { test } from "node:test";
import assert from "node:assert/strict";
import { parseOldSid, parsePlacementSheets, checkPairs, studentResults } from "../src/classPlacement.js";

const roster = { "20101": { name: "가나", gender: "남" }, "20102": { name: "다라", gender: "여" }, "20201": { name: "마바", gender: "남" }, "20202": { name: "사아", gender: "여" }, "20203": { name: "가나", gender: "여" } };

test("반편성: 이전 학번 여러 모양", () => {
  assert.equal(parseOldSid("20415"), "20415");
  assert.equal(parseOldSid("2-4-15"), "20415");
  assert.equal(parseOldSid("2학년 4반 15번"), "20415");
  assert.equal(parseOldSid("30415"), "");
});
test("반편성: 반·번호·성명 + 이전학적 열", () => {
  const aoa = [["2027학년도 3학년 반편성"], ["반", "번호", "성명", "성별", "이전학적"], ["1", "1", "가나", "남", "2-1-1"], ["1", "2", "마바", "남", "2-2-1"], ["2", "1", "다라", "여", "2-1-2"]];
  const r = parsePlacementSheets([{ name: "Sheet1", aoa }], roster);
  assert.deepEqual(r.bySid, { "20101": 1, "20201": 1, "20102": 2 });
});
test("반편성: 반마다 시트, 새 학번만 있고 이름으로 맞추기(동명이인은 성별로)", () => {
  const s1 = { name: "1반", aoa: [["번호", "이름", "성별"], ["1", "가나", "여"], ["2", "마바", "남"]] };
  const s2 = { name: "2반", aoa: [["학번", "이름", "성별"], ["30201", "사아", "여"], ["30202", "없는학생", "남"]] };
  const r = parsePlacementSheets([s1, s2], roster);
  assert.deepEqual(r.bySid, { "20203": 1, "20201": 1, "20202": 2 });
  assert.equal(r.stats.unmatched.length, 1);
});
test("반편성: 분리 쌍 반영 확인", () => {
  const checked = checkPairs([{ a: "20101", b: "20201", level: "반드시 분리" }, { a: "20101", b: "20102", level: "참고" }, { a: "20102", b: "20999", level: "참고" }], { "20101": 1, "20201": 1, "20102": 2 });
  assert.deepEqual(checked.map(p => p.status), ["same", "ok", "unknown"]);
  const st = Object.fromEntries(studentResults(checked).map(s => [s.sid, s.status]));
  assert.deepEqual(st, { "20101": "same", "20201": "same", "20102": "unknown", "20999": "unknown" });
});
import { parseAssignmentSheet, parsePlacementFile, movableClasses, swapCandidates, applyMove, undoMove, classSummary, normalizePlacement } from "../src/classPlacement.js";
test("반편성 프로그램 시트: 구반·구번호·원반·배정가능학급", () => {
  const aoa = [[], [], [], ["", "", "", "", "", "", "", "", "", "", "1학기_선택1_택5", "", "배정가능학급", "", "", ""], ["", "연번", "구반", "구번호", "반", "번호", "이름", "성별", "성적", "비고", "윤리", "지리", "합", "1", "2", "3"], [],
    ["", "1", "1", "1", "1", "1", "가나", "남", "", "", "A", "", "2", "1", "", "1"],
    ["", "2", "2", "1", "2", "1", "마바", "남", "", "", "원반", "B", "2", "", "1", "1"],
    ["", "3", "1", "2", "3", "1", "다라", "여", "", "", "B", "", "1", "", "", "1"]];
  const r = parseAssignmentSheet(aoa);
  assert.deepEqual(Object.keys(r.students).sort(), ["20101", "20102", "20201"]);
  assert.deepEqual(r.students["20101"].can, [1, 3]);
  assert.deepEqual(r.students["20201"].ob, ["1학기 윤리"]);
  assert.deepEqual(r.classOb[2], ["1학기 윤리"]);
  const f = parsePlacementFile([{ name: "대시보드", aoa: [["x"]] }, { name: "학생배정현황", aoa }], {});
  assert.equal(f.kind, "program");
  let p = normalizePlacement({ students: f.students });
  assert.deepEqual(movableClasses(p, "20101"), [3]);
  assert.deepEqual(swapCandidates(p, "20101", 3).map(x => x.sid), []); // 3반 학생은 1반으로 못 감
  assert.deepEqual(swapCandidates(p, "20201", 3).map(x => x.sid), []);
  p = applyMove(p, { sid: "20101", to: 3, by: "t" });
  assert.equal(p.students["20101"].cls, 3);
  const s = Object.fromEntries(classSummary(p).map(x => [x.cls, x]));
  assert.equal(s[3].n, 2); assert.equal(s[3].inn, 1); assert.equal(s[1].out, 1);
  p = undoMove(p, p.moves[0].id);
  assert.equal(p.students["20101"].cls, 1); assert.equal(p.moves.length, 0);
});

import { parseRoomSheet, courseCheck } from "../src/classPlacement.js";
test("시간표: 그룹마다 한 과목씩, 새 반이 듣는 그룹 시간에 그 수업이 열려 있으면 수강 가능", () => {
  const room = parseRoomSheet([
    [], ["연번", "선택구분", "운영학기", "과목", "동시그룹", "세부그룹", "1", "2", "합계"],
    [1, "선택1", "1학기", "화학", "A", 1, 5, 5, 10],
    [2, "선택1", "1학기", "물리", "B", 1, 5, 0, 5],
    [3, "선택1", "1학기", "지리", "원반", "", 0, 24, 24],
    [4, "선택1", "1학기", "지리", "A", 1, 3, 0, 3],
    [5, "선택1", "1학기", "물리", "A", 1, 0, 2, 2],
  ]);
  assert.deepEqual(room.letters, { 1: ["A", "B"] });
  assert.deepEqual(room.ob, { 2: { 1: ["지리"] } });
  const placement = { rooms: room, students: {
    s1: { cls: 1, orig: 1, sj: [{ sem: "1", n: "화학", g: "A" }, { sem: "1", n: "물리", g: "B" }] },
    s2: { cls: 1, orig: 1, sj: [{ sem: "1", n: "지리", g: "A" }, { sem: "1", n: "물리", g: "B" }] },
    t1: { cls: 2, orig: 2, sj: [{ sem: "1", n: "지리", g: "원반" }, { sem: "1", n: "화학", g: "A" }] },
    t2: { cls: 2, orig: 2, sj: [{ sem: "1", n: "지리", g: "원반" }, { sem: "1", n: "물리", g: "A" }] },
  } };
  // s1 → 2반: 원반 '지리'를 안 골랐고, 2반은 B가 원반 시간 · 화학 A는 2반 학생이 들으니 가능, 물리는 A에 넣으면 화학과 겹침
  const a = courseCheck(placement, "s1", 2);
  assert.equal(a.ok, false);
  assert.ok(a.issues.some(i => i.kind === "ob"));
  assert.equal(a.tt[1].by.A, "화학");
  // s2 → 2반: 지리는 원반, 물리는 2반 학생이 듣는 A로 옮겨 들어요
  const b = courseCheck(placement, "s2", 2);
  assert.equal(b.ok, true);
  assert.deepEqual(b.tt[1].by, { A: "물리" });
  assert.deepEqual(b.plan.map(x => `${x.n}:${x.from}>${x.to}`).sort(), ["물리:B>A", "지리:A>원반"]);
  // 2반에서 물리 A를 듣던 학생이 다른 반으로 가도, 물리 A 수업이 열려 있으니 s2는 들을 수 있어요(다른 반 학생과 함께)
  placement.students.t2 = { ...placement.students.t2, cls: 1 };
  assert.equal(courseCheck(placement, "s2", 2).ok, true);
  // 그 그룹 시간에 아예 안 열리는 과목은 수강 불가
  const c = courseCheck({ ...placement, students: { ...placement.students, s3: { cls: 1, orig: 1, sj: [{ sem: "1", n: "생명", g: "A" }] } } }, "s3", 2);
  assert.equal(c.ok, false);
  assert.ok(c.issues.some(i => i.kind === "none" && i.n === "생명"));
  assert.ok(courseCheck(placement, "s1", 1).ok);
});

import { subjectCatalog, trySubjectChange, applySubjectChange, resetSubjects, subjectDiff } from "../src/classPlacement.js";
test("선택과목 바꾸기: 그 그룹 시간에 열리는 수업이면 같은 반 학생이 없어도 되고, 기록·되돌리기", () => {
  const room = parseRoomSheet([
    [], ["연번", "선택구분", "운영학기", "과목", "동시그룹", "세부그룹", "1", "2", "합계"],
    [1, "선택1", "1학기", "화학", "A", 1, 5, 5, 10],
    [2, "선택1", "1학기", "물리", "B", 1, 5, 0, 5],
    [3, "선택1", "1학기", "생명", "A", 1, 0, 4, 4],
    [4, "선택1", "1학기", "지구", "B", 1, 3, 0, 3],
  ]);
  const p = { rooms: room, students: {
    s1: { cls: 1, orig: 1, sj: [{ sem: "1", n: "화학", g: "A" }, { sem: "1", n: "물리", g: "B" }] },
    s2: { cls: 1, orig: 1, sj: [{ sem: "1", n: "화학", g: "A" }, { sem: "1", n: "지구", g: "B" }] },
    t1: { cls: 2, orig: 2, sj: [{ sem: "1", n: "생명", g: "A" }] },
  } };
  assert.deepEqual(subjectCatalog(p)[1].지구, ["B"]);
  // s1 물리 → 지구: 1반에 지구 B 듣는 학생(s2)이 있어 가능
  const ok = trySubjectChange(p, "s1", "1", "물리", "지구");
  assert.equal(ok.g, "B"); assert.equal(ok.check.ok, true);
  // s1 화학 → 생명: 1반 학생은 없지만 생명 A 수업이 열려 있어 가능(2반 학생과 함께)
  const also = trySubjectChange(p, "s1", "1", "화학", "생명");
  assert.equal(also.check.ok, true);
  const q = applySubjectChange(p, { sid: "s2", sem: "1", from: "지구", to: "물리", g: "B", by: "t" });
  assert.equal(trySubjectChange(q, "s1", "1", "물리", "지구").check.ok, true);
  assert.deepEqual(subjectDiff(q.students.s2), [{ sem: "1", from: "지구", to: "물리" }]);
  assert.equal(q.subjChanges.length, 1);
  const r = resetSubjects(q, "s2");
  assert.equal(r.students.s2.sj[1].n, "지구"); assert.equal(r.students.s2.sj0, undefined); assert.equal(r.subjChanges.length, 0);
});

test("선택과목 바꾸기: 원반 과목 대신 원반 시간에 열리는 다른 반 수업 듣기", () => {
  // 2반은 B 그룹 시간에 원반(화학). B 시간에 1반·3반 학생들이 듣는 물리·지구 수업이 열려요.
  const room = parseRoomSheet([
    [], ["연번", "선택구분", "운영학기", "과목", "동시그룹", "세부그룹", "1", "2", "3", "합계"],
    [1, "s", "1학기", "생명", "A", 1, 3, 3, 3, 9],
    [2, "s", "1학기", "물리", "B", 1, 3, 0, 3, 6],
    [3, "s", "1학기", "지구", "B", 1, 3, 0, 0, 3],
    [4, "s", "1학기", "화학", "원반", "", 0, 20, 0, 20],
    [5, "s", "1학기", "정치", "A", 1, 0, 0, 2, 2],
  ]);
  const p = { rooms: room, students: {
    a: { cls: 2, orig: 2, sj: [{ sem: "1", n: "화학", g: "원반" }, { sem: "1", n: "생명", g: "A" }] },
    b: { cls: 2, orig: 2, sj: [{ sem: "1", n: "화학", g: "원반" }, { sem: "1", n: "생명", g: "A" }] },
    c: { cls: 1, orig: 1, sj: [{ sem: "1", n: "생명", g: "A" }, { sem: "1", n: "물리", g: "B" }] },
  } };
  const r = trySubjectChange(p, "a", "1", "화학", "물리");
  assert.equal(r.g, "B"); assert.equal(r.ox, true); assert.equal(r.check.ok, true);
  // 원반 시간(B)에 정치 수업은 없어요
  assert.equal(trySubjectChange(p, "a", "1", "화학", "정치").check.ok, false);
  const q = applySubjectChange(p, { sid: "a", sem: "1", from: "화학", to: "물리", g: r.g, ox: r.ox, by: "t" });
  assert.deepEqual(q.students.a.sj[0], { sem: "1", n: "물리", g: "B", ox: true });
  assert.equal(courseCheck(q, "a", 2).ok, true);
  // 다시 화학(원반)으로
  const back = trySubjectChange(q, "a", "1", "물리", "화학");
  assert.equal(back.g, "원반"); assert.equal(back.check.ok, true);
});

test("선택과목 바꾸기: 새 과목에 맞춰 다른 과목 그룹까지 다시 배정", () => {
  // 1반: 화학은 A·B 둘 다, 물리는 A만 열려요. s1은 화학 A · 지구 B → 지구를 물리로 바꾸면 물리 A, 화학 B로 옮겨요.
  const room = parseRoomSheet([
    [], ["연번", "선택구분", "운영학기", "과목", "동시그룹", "세부그룹", "1", "합계"],
    [1, "s", "1학기", "화학", "A", 1, 5, 5], [2, "s", "1학기", "화학", "B", 1, 5, 5],
    [3, "s", "1학기", "물리", "A", 1, 5, 5], [4, "s", "1학기", "지구", "B", 1, 5, 5],
  ]);
  const p = { rooms: room, students: {
    s1: { cls: 1, orig: 1, sj: [{ sem: "1", n: "화학", g: "A" }, { sem: "1", n: "지구", g: "B" }] },
    a: { cls: 1, orig: 1, sj: [{ sem: "1", n: "화학", g: "B" }, { sem: "1", n: "물리", g: "A" }] },
    b: { cls: 1, orig: 1, sj: [{ sem: "1", n: "화학", g: "A" }, { sem: "1", n: "지구", g: "B" }] },
  } };
  const r = trySubjectChange(p, "s1", "1", "지구", "물리");
  assert.equal(r.check.ok, true);
  assert.equal(r.g, "A");
  assert.deepEqual(r.moved, [{ n: "화학", from: "A", to: "B" }]);
  const q = applySubjectChange(p, { sid: "s1", sem: "1", from: "지구", to: "물리", g: r.g, sj: r.sj, by: "t" });
  assert.deepEqual(q.students.s1.sj.map(x => `${x.n}${x.g}`).sort(), ["물리A", "화학B"]);
});

import { arrangeSubjectSet, applySubjectSet } from "../src/classPlacement.js";
test("선택과목 다시 고르기: 고른 과목으로 그룹 자동 배정, 원반 대신까지", () => {
  const room = parseRoomSheet([
    [], ["연번", "선택구분", "운영학기", "과목", "동시그룹", "세부그룹", "1", "2", "합계"],
    [1, "s", "1학기", "화학", "A", 1, 5, 5, 10], [2, "s", "1학기", "물리", "A", 1, 5, 5, 10],
    [3, "s", "1학기", "지구", "B", 1, 5, 0, 5], [4, "s", "1학기", "생명", "B", 1, 5, 0, 5],
    [5, "s", "1학기", "윤리", "원반", "", 0, 20, 20],
  ]);
  const p = { rooms: room, students: {
    s: { cls: 2, orig: 2, sj: [{ sem: "1", n: "윤리", g: "원반" }, { sem: "1", n: "화학", g: "A" }] },
    a: { cls: 2, orig: 2, sj: [{ sem: "1", n: "윤리", g: "원반" }, { sem: "1", n: "물리", g: "A" }] },
    b: { cls: 1, orig: 1, sj: [{ sem: "1", n: "지구", g: "B" }, { sem: "1", n: "화학", g: "A" }] },
  } };
  // 윤리(원반) 빼고 물리·지구: 물리는 A, 지구는 2반 원반 시간(B)에 1반 수업으로
  const r = arrangeSubjectSet(p, "s", "1", ["물리", "지구"]);
  assert.equal(r.ok, true);
  assert.deepEqual(r.sj.map(x => `${x.n}${x.g}${x.ox ? "*" : ""}`).sort(), ["물리A", "지구B*"]);
  const q = applySubjectSet(p, { sid: "s", sem: "1", sj: r.sj, by: "t" });
  assert.equal(q.subjChanges[0].from.n, "윤리, 화학");
  // 화학·물리 둘 다 A만 열려 겹쳐요
  assert.equal(arrangeSubjectSet(p, "s", "1", ["윤리", "화학", "물리"]).ok, false);
});

import { checkManualGroups } from "../src/classPlacement.js";
test("선택과목 그룹 직접 고르기: 칸마다 확인", () => {
  const room = parseRoomSheet([
    [], ["연번", "선택구분", "운영학기", "과목", "동시그룹", "세부그룹", "1", "2", "합계"],
    [1, "s", "1학기", "화학", "A", 1, 5, 5, 10], [2, "s", "1학기", "물리", "A", 1, 5, 5, 10],
    [3, "s", "1학기", "지구", "B", 1, 5, 0, 5], [4, "s", "1학기", "윤리", "원반", "", 0, 20, 20],
  ]);
  const p = { rooms: room, students: {
    s: { cls: 2, orig: 2, sj: [{ sem: "1", n: "윤리", g: "원반" }, { sem: "1", n: "화학", g: "A" }] },
    a: { cls: 2, orig: 2, sj: [{ sem: "1", n: "윤리", g: "원반" }, { sem: "1", n: "물리", g: "A" }] },
  } };
  const ok = checkManualGroups(p, "s", "1", { letters: { A: "물리", B: "지구" }, ob: [] });
  assert.equal(ok.ok, true); assert.equal(ok.cells.B.ox, true);
  const also = checkManualGroups(p, "s", "1", { letters: { A: "화학" }, ob: ["윤리"] });
  assert.equal(also.ok, true); // 2반에 화학 A 듣는 다른 학생은 없지만 수업이 열려 있어요
  const bad = checkManualGroups(p, "s", "1", { letters: { A: "지구" }, ob: ["윤리"] });
  assert.equal(bad.ok, false); assert.equal(bad.cells.A.ok, false); // 지구는 A에 안 열림
});

import { mergePlacementFile, studentCourseCheck } from "../src/classPlacement.js";
test("반편성 파일 다시 올리기: 새 파일 반·과목 반영, 옮긴 반·바꾼 과목은 살림", () => {
  const sj = n => [{ sem: "1", n, g: "A" }];
  const old = { moves: [{ id: "m1", sid: "b", from: 1, to: 2 }], students: {
    a: { cls: 1, orig: 1, sj: sj("화학") },
    b: { cls: 2, orig: 1, sj: sj("화학") },
    c: { cls: 1, orig: 1, sj: sj("물리"), sj0: sj("화학") },
    d: { cls: 1, orig: 1, sj: sj("물리"), sj0: sj("화학") },
    gone: { cls: 1, orig: 1, sj: sj("화학") },
  } };
  const file = { students: {
    a: { cls: 3, sj: sj("화학") },          // 파일에서 반이 바뀜 → 3반
    b: { cls: 1, sj: sj("화학") },          // 옮긴 학생 → 2반 그대로
    c: { cls: 1, sj: sj("화학") },          // 파일 과목 그대로 → 선생님이 바꾼 물리 유지
    d: { cls: 1, sj: sj("지구") },          // 파일에서 과목이 바뀜 → 지구
    e: { cls: 2, sj: sj("화학") },
  } };
  const { value, stats } = mergePlacementFile(old, file);
  assert.equal(value.students.a.cls, 3); assert.equal(value.students.a.orig, 3);
  assert.equal(value.students.b.cls, 2); assert.equal(value.students.b.orig, 1);
  assert.equal(value.students.c.sj[0].n, "물리"); assert.ok(value.students.c.sj0);
  assert.equal(value.students.d.sj[0].n, "지구"); assert.equal(value.students.d.sj0, undefined);
  assert.ok(value.students.e); assert.equal(value.students.gone, undefined);
  assert.deepEqual(stats, { cls: 1, subj: 1, added: 1, removed: 1, keptMoves: 1, keptSubj: 1, changedSubj: 1 });
  const fresh = mergePlacementFile(old, file, {}, { keepMoves: false, keepSubj: false }).value;
  assert.equal(fresh.students.b.cls, 1); assert.equal(fresh.students.c.sj[0].n, "화학"); assert.equal(fresh.students.c.sj0, undefined); assert.equal(fresh.moves.length, 0);
});
test("과목 바꾼 학생 점검: 그 그룹 시간에 열리는 수업이면 같은 반 학생이 없어도 가능", () => {
  const room = parseRoomSheet([[], ["연번", "선택구분", "운영학기", "과목", "동시그룹", "세부그룹", "1", "합계"], [1, "s", "1학기", "화학", "A", 1, 5, 5], [2, "s", "1학기", "물리", "A", 1, 5, 5]]);
  const p = { rooms: room, students: { s: { cls: 1, orig: 1, sj: [{ sem: "1", n: "물리", g: "A" }], sj0: [{ sem: "1", n: "화학", g: "A" }] }, t: { cls: 1, orig: 1, sj: [{ sem: "1", n: "화학", g: "A" }] }, u: { cls: 1, orig: 1, sj: [{ sem: "1", n: "화학", g: "A" }] } } };
  assert.equal(studentCourseCheck(p, "s").ok, true);
  assert.equal(studentCourseCheck(p, "t").ok, true);
  const p2 = { ...p, students: { ...p.students, s: { ...p.students.s, sj: [{ sem: "1", n: "지구", g: "A" }] } } };
  assert.equal(studentCourseCheck(p2, "s").ok, false, "열리지 않는 과목");
});

test("반편성 파일 다시 올리기: 홈페이지에서 고친 것이 새 파일에 반영됐는지 비교", async () => {
  const { placementVersionDiff } = await import("../src/classPlacement.js");
  const s = (cls, orig, sj, sj0) => ({ name: "", cls, orig, sj, ...(sj0 ? { sj0 } : {}) });
  const A = [{ sem: 1, n: "물리", g: "B" }], B = [{ sem: 1, n: "화학", g: "C" }];
  const prev = { fileName: "v1.xlsx", students: { a: s(5, 3, A), b: s(4, 2, A), c: s(1, 1, B, A), d: s(1, 1, B, A), e: s(2, 2, A), gone: s(1, 1, A) } };
  const file = { students: { a: { cls: 5, sj: A }, b: { cls: 2, sj: A }, c: { cls: 1, sj: B }, d: { cls: 1, sj: A }, e: { cls: 6, sj: B }, z: { cls: 3, sj: A } } };
  const d = placementVersionDiff(prev, file, { fileName: "v2.xlsx" });
  assert.deepEqual(d.moveReq.map(x => [x.id, x.ok]), [["a", true], ["b", false]]);
  assert.deepEqual(d.subjReq.map(x => [x.id, x.ok]), [["c", true], ["d", false]]);
  assert.deepEqual(d.fileMoves.map(x => [x.id, x.from, x.to]), [["e", 2, 6]]);
  assert.equal(d.fileSubj[0].changes[0].in[0], "화학(C)");
  assert.deepEqual(d.added.map(x => x.id), ["z"]); assert.deepEqual(d.removed.map(x => x.id), ["gone"]);
});

test("학적 변동: 뺀 학생은 화면용 반편성·명단에서만 숨고 원본은 그대로", async () => {
  const { hideWithdrawn, omitSids, withdrawnSet, enrollmentKey } = await import("../src/classPlacement.js");
  const placement = { students: { "20101": { cls: 1 }, "20102": { cls: 2 } }, moves: [] };
  const gone = withdrawnSet({ entries: { "20102": { kind: "자퇴" } } });
  const shown = hideWithdrawn(placement, gone);
  assert.deepEqual(Object.keys(shown.students), ["20101"]);
  assert.deepEqual(Object.keys(placement.students), ["20101", "20102"]);
  assert.equal(hideWithdrawn(placement, new Set()), placement);
  assert.deepEqual(Object.keys(omitSids({ a: 1, "20102": 2 }, gone)), ["a"]);
  assert.equal(enrollmentKey(2026, "2"), "kd_class_placement_enroll_v1:2026");
  assert.equal(enrollmentKey(2026, "1"), "kd_class_placement_enroll_v1:2026:g1");
});

test("과목을 바꾼 학생: 엑셀 배정가능학급 대신 시간표로 갈 반을 찾고, 옮길 때 그룹을 그 반에 맞게 다시 짠다", async () => {
  const { movableClasses, rearrangeForClass, applyMove, undoMove, trySubjectChange } = await import("../src/classPlacement.js");
  const rooms = { letters: { "1": ["A", "B"] }, part: { "1": { A: [1, 9], B: [1, 9] } }, sections: ["1|수학|B", "1|미적|B", "1|지리|A"], ob: {} };
  const placement = { rooms, moves: [], students: {
    s1: { cls: 1, orig: 1, can: [1, 2], sj: [{ sem: "1", n: "수학", g: "A" }, { sem: "1", n: "지리", g: "B" }], sj0: [{ sem: "1", n: "수학", g: "A" }, { sem: "1", n: "미적", g: "B" }] },
    m1: { cls: 1, orig: 1, sj: [{ sem: "1", n: "수학", g: "A" }, { sem: "1", n: "지리", g: "B" }] },
    n9: { cls: 9, orig: 9, sj: [{ sem: "1", n: "수학", g: "B" }, { sem: "1", n: "지리", g: "A" }] },
  } };
  assert.ok(movableClasses(placement, "s1").includes(9), "과목을 바꾸면 처음 배정가능학급(1·2반)에 없던 반도 후보");
  const r = rearrangeForClass(placement, "s1", placement.students.s1.sj, 9);
  assert.equal(r.check.ok, true);
  assert.deepEqual(r.sj.map(x => `${x.n}${x.g}`).sort(), ["수학B", "지리A"]);
  const moved = applyMove(placement, { sid: "s1", to: 9, by: "t" });
  assert.equal(moved.students.s1.cls, 9);
  assert.deepEqual(moved.students.s1.sj.map(x => `${x.n}${x.g}`).sort(), ["수학B", "지리A"]);
  const back = undoMove(moved, moved.moves[0].id);
  assert.deepEqual(back.students.s1.sj.map(x => `${x.n}${x.g}`).sort(), ["수학A", "지리B"], "되돌리면 원래 그룹");
  // 바꾸면서 옮기기: 9반 기준으로 그룹을 다시 짬
  const t = trySubjectChange({ ...placement, students: { ...placement.students, s1: { ...placement.students.s1, sj: placement.students.s1.sj0 } } }, "s1", "1", "미적", "지리", 9);
  assert.equal(t.check.ok, true);
  assert.deepEqual(t.sj.map(x => `${x.n}${x.g}`).sort(), ["수학B", "지리A"]);
});

test("원반 과목이 있는 학생을 다른 반으로: 원반 대신 수업이 있으면 그대로, 없으면 새 반 원반 과목으로 바꿔 조합을 찾는다", async () => {
  const { rearrangeForClass, applyMove, trySubjectChange } = await import("../src/classPlacement.js");
  const rooms = { letters: { "1": ["A", "B", "C"] }, part: { "1": { A: [1, 9], B: [1, 9], C: [5] } }, sections: ["1|수학|A", "1|지리|B", "1|한지|A", "1|미적|A"], ob: { 1: { "1": ["사문"] }, 9: { "1": ["정치"] } } };
  const students = {
    s1: { cls: 1, orig: 1, sj: [{ sem: "1", n: "미적", g: "A" }, { sem: "1", n: "지리", g: "B" }, { sem: "1", n: "사문", g: "원반" }] },
    n9: { cls: 9, orig: 9, sj: [{ sem: "1", n: "한지", g: "A" }, { sem: "1", n: "지리", g: "B" }, { sem: "1", n: "정치", g: "원반" }] },
    m9: { cls: 9, orig: 9, sj: [{ sem: "1", n: "수학", g: "A" }, { sem: "1", n: "지리", g: "B" }, { sem: "1", n: "정치", g: "원반" }] },
  };
  const placement = { rooms, moves: [], students };
  // 사문이 9반 원반 시간(C)에 열리지 않음 → 이동만 하면 막히고, swapOb면 9반 원반 과목(정치)으로
  assert.equal(rearrangeForClass(placement, "s1", students.s1.sj, 9).check.ok, false);
  const r = rearrangeForClass(placement, "s1", students.s1.sj, 9, { swapOb: true });
  assert.equal(r.check.ok, true, "미적 A 수업이 열려 있으면 9반 학생이 없어도 돼요");
  assert.deepEqual(r.swapped, [{ sem: "1", from: "사문", to: "정치" }]);
  // 미적 → 한지로 바꾸면서 9반으로: 사문은 원반으로 남지 않고 정치로 바뀌어 조합이 나와요
  const t = trySubjectChange(placement, "s1", "1", "미적", "한지", 9);
  assert.equal(t.check.ok, true);
  assert.deepEqual(t.sj.map(x => `${x.n}${x.g}`).sort(), ["정치원반", "지리B", "한지A"]);
  assert.deepEqual(t.swapped, [{ sem: "1", from: "사문", to: "정치" }]);
  // 사문이 C 시간(9반이 빠지는 그룹)에 열리면 원반 대신으로 그대로 들어요
  const p2 = { ...placement, rooms: { ...rooms, sections: [...rooms.sections, "1|사문|C"] } };
  const t2 = trySubjectChange(p2, "s1", "1", "미적", "한지", 9);
  assert.equal(t2.check.ok, true);
  assert.deepEqual(t2.sj.map(x => `${x.n}${x.g}${x.ox ? "*" : ""}`).sort(), ["사문C*", "지리B", "한지A"]);
  assert.deepEqual(t2.swapped, []);
  // 원반 과목(사문)을 직접 9반 원반 과목으로 바꾸기
  const t3 = trySubjectChange(placement, "s1", "1", "사문", "정치", 9);
  assert.equal(t3.g, "원반");
  // 옮기기(swapOb)도 같은 결과로 저장
  const sw = { ...placement, students: { ...students, s1: { ...students.s1, sj: [{ sem: "1", n: "한지", g: "A" }, { sem: "1", n: "지리", g: "B" }, { sem: "1", n: "사문", g: "원반" }] } } };
  const mv = applyMove(sw, { sid: "s1", to: 9, by: "t", swapOb: true });
  assert.deepEqual(mv.students.s1.sj.map(x => `${x.n}${x.g}`).sort(), ["정치원반", "지리B", "한지A"]);
  assert.equal(applyMove(sw, { sid: "s1", to: 9, by: "t" }).students.s1.sj.some(x => x.n === "사문"), true, "다른 이동 화면은 과목을 몰래 바꾸지 않아요");
});

test("이미 옮긴 학생: 처음 반 원반·그룹이 남아 있으면 지금 반에 맞게 다시 짠다", async () => {
  const { realignToClass, misalignedStudents, applyRealign } = await import("../src/classPlacement.js");
  const rooms = { letters: { "1": ["A", "B", "C"] }, part: { "1": { A: [4, 9], B: [4, 9], C: [5] } }, sections: ["1|수학|B", "1|지리|A", "1|한지|A"], ob: { 4: { "1": ["사문"] }, 9: { "1": ["정치"] } } };
  const students = {
    s1: { cls: 9, orig: 4, sj: [{ sem: "1", n: "수학", g: "A" }, { sem: "1", n: "지리", g: "B" }, { sem: "1", n: "사문", g: "원반" }] },
    n9: { cls: 9, orig: 9, sj: [{ sem: "1", n: "수학", g: "B" }, { sem: "1", n: "지리", g: "A" }, { sem: "1", n: "정치", g: "원반" }] },
  };
  const placement = { rooms, moves: [], students };
  const r = realignToClass(placement, "s1");
  assert.equal(r.check.ok, true);
  assert.deepEqual(r.sj.map(x => `${x.n}${x.g}`).sort(), ["수학B", "정치원반", "지리A"]);
  assert.equal(misalignedStudents(placement).length, 1);
  const q = applyRealign(placement, { sid: "s1", sj: r.sj, by: "t" });
  assert.equal(misalignedStudents(q).length, 0);
  assert.ok(q.students.s1.sj0, "처음 과목은 남겨 둬요");
});

test("옮긴 학생: 새 반 원반 시간에 듣던 과목은 원반 대신으로, 자리가 없는 과목은 새 반 원반 과목으로 채운다", async () => {
  const { realignToClass } = await import("../src/classPlacement.js");
  // 6반은 원반 없이 A~C를 다 들어요. 9반은 C가 원반 시간(유전).
  const rooms = { letters: { "1": ["A", "B", "C"] }, part: { "1": { A: [6, 9], B: [6, 9], C: [6] } }, sections: ["1|전자|A", "1|화학|B", "1|심리|C", "1|심리|A"], ob: { 9: { "1": ["유전"] } } };
  const s1 = { cls: 9, orig: 6, sj: [{ sem: "1", n: "전자", g: "A" }, { sem: "1", n: "화학", g: "B" }, { sem: "1", n: "심리", g: "C" }] };
  const r = realignToClass({ rooms, students: { s1 } }, "s1");
  assert.equal(r.check.ok, true);
  assert.deepEqual(r.sj.map(x => `${x.n}${x.g}${x.ox ? "*" : ""}`).sort(), ["심리C*", "전자A", "화학B"], "C 시간 심리 수업이 열려 있으니 원반 대신");
  // C 시간 심리 수업이 없으면: 심리는 A로 가려 해도 전자와 겹쳐 자리가 없으니 유전(원반)으로
  const rooms2 = { ...rooms, sections: ["1|전자|A", "1|화학|B", "1|심리|A"] };
  const r2 = realignToClass({ rooms: rooms2, students: { s1 } }, "s1");
  assert.equal(r2.check.ok, true);
  assert.deepEqual(r2.sj.map(x => `${x.n}${x.g}`).sort(), ["유전원반", "전자A", "화학B"]);
  assert.deepEqual(r2.swapped, [{ sem: "1", from: "심리", to: "유전" }]);
});

test("옮긴 학생: 원반 시간에 듣는 과목이 없으면 새 반 원반 과목을 더한다", async () => {
  const { realignToClass, misalignedStudents } = await import("../src/classPlacement.js");
  const rooms = { letters: { "1": ["A", "B", "C", "D"] }, part: { "1": { A: [6, 9], B: [6, 9], C: [6], D: [6, 9] } }, sections: ["1|한지|A", "1|심리|B", "1|화학|D"], ob: { 9: { "1": ["유전"] } } };
  const s1 = { cls: 9, orig: 6, sj: [{ sem: "1", n: "한지", g: "A" }, { sem: "1", n: "심리", g: "B" }, { sem: "1", n: "화학", g: "D" }] };
  const p = { rooms, students: { s1 } };
  const r = realignToClass(p, "s1");
  assert.equal(r.check.ok, true);
  assert.deepEqual(r.sj.map(x => `${x.n}${x.g}`).sort(), ["심리B", "유전원반", "한지A", "화학D"]);
  assert.deepEqual(r.swapped, [{ sem: "1", from: "", to: "유전" }]);
  assert.equal(misalignedStudents(p).length, 1);
});
