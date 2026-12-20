import test from "node:test";
import assert from "node:assert/strict";
import { composing, matchesMenu, moveSelection, projectMode, searchKey, volunteerMenus } from "../src/commandPalette.js";

test("통합 찾기에서 메뉴 대소문자와 띄어쓰기, 한글 조합 차이를 무시한다", () => {
  assert.ok(searchKey("NAVI 분석").includes(searchKey(" navi ")));
  assert.equal(searchKey("봉사 활동".normalize("NFD")), searchKey("봉사활동"));
  assert.equal(searchKey("2-5"), "2-5");
});

test("한글을 조합하는 동안의 Enter와 일반 Enter를 구별한다", () => {
  assert.equal(composing({ nativeEvent: { key: "Enter", isComposing: true } }), true);
  assert.equal(composing({ nativeEvent: { key: "Enter", isComposing: false, keyCode: 229 } }), true);
  assert.equal(composing({ key: "Enter", keyCode: 13 }), false);
});

test("방향키로 고른 결과가 보이고 양 끝과 빈 목록에서 범위를 벗어나지 않는다", () => {
  const seen = [];
  const rows = Array.from({ length: 14 }, (_, index) => ({
    scrollIntoView: options => seen.push([index, options.block]),
  }));
  const list = { querySelectorAll: () => rows };
  assert.equal(moveSelection(list, 12, 1), 13);
  assert.equal(moveSelection(list, 13, 1), 13);
  assert.equal(moveSelection(list, 0, -1), 0);
  assert.equal(moveSelection({ querySelectorAll: () => [] }, 0, 1), 0);
  assert.deepEqual(seen, [[13, "nearest"], [13, "nearest"], [0, "nearest"]]);
});

test("확인서 대조와 프로젝트의 검색어·이동 경로가 구분된다", () => {
  const opened = [];
  const menus = volunteerMenus(2026, true, (...args) => opened.push(args));
  const results = query => menus.filter(item => matchesMenu(item, searchKey(query)));
  for (const query of ["프봉", "학주프", "프봉 학주프", "프봉 관리", "학생 주도성 프로젝트", "프로젝트 봉사활동".normalize("NFD")]) {
    assert.deepEqual(results(query).map(m => m.key), ["z-rec-project"]);
  }
  for (const query of ["확인서", "나이스 대조", "neis", "인식 확인", "확인 대기"]) {
    assert.deepEqual(results(query).map(m => m.key), ["z-rec-volunteer"]);
  }
  assert.equal(results("봉사활동")[0].key, "z-rec-volunteer");
  results("프봉")[0].run();
  results("나이스")[0].run();
  assert.deepEqual(opened, [
    ["records", { recordTab: "volunteer", volunteerTab: "project" }],
    ["records", { recordTab: "volunteer", volunteerTab: "check" }],
  ]);
});

test("교직원은 사전 체험, 관리자는 실제 준비, 2027년부터는 해당 학년도 업무로 안내한다", () => {
  for (const [year, admin, mode, label] of [
    [2026, false, "practice", "가상 자료 연습"],
    [2026, true, "prepare", "관리자 실제 저장"],
    [2027, false, "live", "2027학년도"],
    [2028, true, "live", "2028학년도"],
  ]) {
    assert.equal(projectMode(year, admin), mode);
    assert.ok(volunteerMenus(year, admin)[1].sub.includes(label));
  }
});
