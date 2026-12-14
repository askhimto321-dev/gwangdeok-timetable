import test from "node:test";
import assert from "node:assert/strict";
import { isAreaSheet, parseAreaSheet, mergeAreaFiles, removeAreaFile, moveAreaFile, syncAreaFiles } from "../src/performanceAreas.js";

// 나이스 '교과목별일람표조회-전체학급' XLS data 모양(가짜 점수)
const sheet = (area, max, grid) => [
  [null, null, null, null, null, null, null, null, null, null, null, null, "2026.12.15."],
  [null, null, null, null, "수행평가 교과목별 일람표"],
  ["2026학년도   2학기   주간   일반계   2학년"],
  ["교과목 : 수학:미적분Ⅰ(4)"],
  [`영   역 : ${area}   영역만점 : ${max.toFixed(2)}`, "교과담당교사 : [교사]"],
  ["반번호", "01", "02", "03"],
  ...grid.map((row, i) => [i + 1, ...row]),
  ["응시생수", "2 명", "2 명", "1 명"],
  ["총      점", 1, 2, 3],
];
const meta = { year: 2026, semester: 2, grade: 2, subject: "미적분Ⅰ" };

test("영역별 일람표를 알아보고 반×번호 점수를 학번으로 읽어요", () => {
  const rows = sheet("탐구 과정 기록", 10, [[8, 10, 6], [4, null, null]]);
  assert.equal(isAreaSheet(rows), true);
  const parsed = parseAreaSheet(rows, meta, "a.xlsx");
  assert.deepEqual(parsed.area, { name: "탐구 과정 기록", maxScore: 10 });
  assert.deepEqual(parsed.classes, [1, 2, 3]);
  assert.equal(parsed.scores["20101"].score, 8);
  assert.equal(parsed.scores["20201"].score, 10);
  assert.equal(parsed.scores["20102"].score, 4);
  assert.equal(parsed.scores["20202"], undefined);
  assert.equal(Object.keys(parsed.scores).length, 4);
});

test("강의실별 일람표(성명 칸 있음)는 영역별로 보지 않아요", () => {
  assert.equal(isAreaSheet([["반/번호", "학번", "성명", "영역1", "합계"]]), false);
});

test("영역 파일을 모으면 영역 여러 개 자료가 되고, 같은 영역은 바꿔 넣어요", () => {
  const a = parseAreaSheet(sheet("영역 가", 20, [[18, 20, 19], [16, 15, null]]), meta, "a.xlsx");
  const b = parseAreaSheet(sheet("영역 나", 10, [[8, 10, 6], [4, 9, null]]), meta, "b.xlsx");
  let { item, results } = mergeAreaFiles(null, [a, b]);
  assert.deepEqual(results.map(r => r.type), ["added", "added"]);
  assert.equal(item.areas.length, 2);
  assert.deepEqual(item.areas.map(area => area.maxScore), [20, 10]);
  assert.equal(item.students["20101"].scores["area-0"], 18);
  assert.equal(item.students["20101"].scores["area-1"], 8);
  assert.equal(item.students["20101"].total, 26);
  assert.deepEqual(item.classes, [1, 2, 3]);
  // 비율을 정한 뒤 같은 영역을 다시 올리면 비율은 그대로, 점수만 바뀌어요
  item = syncAreaFiles({ ...item, areas: item.areas.map(area => ({ ...area, weight: area.id === "area-1" ? 15 : 25 })) });
  const b2 = parseAreaSheet(sheet("영역 나", 10, [[7, 10, 6], [4, 9, null]]), meta, "b2.xlsx");
  ({ item, results } = mergeAreaFiles(item, [b2]));
  assert.equal(results[0].type, "replaced");
  assert.equal(item.areas.length, 2);
  assert.equal(item.areas[1].weight, 15);
  assert.equal(item.students["20101"].scores["area-1"], 7);
});

test("예정 영역 이름과 맞으면 그 순서·비율을 따라요", () => {
  const a = parseAreaSheet(sheet("영역 가", 20, [[18, 20, 19]]), meta, "a.xlsx");
  const b = parseAreaSheet(sheet("영역 나", 10, [[8, 10, 6]]), meta, "b.xlsx");
  const planned = [{ name: "영역 나", weight: 10 }, { name: "영역 가", weight: 30 }];
  const { item } = mergeAreaFiles(null, [a, b], planned);
  assert.deepEqual(item.areas.map(area => [area.name, area.weight]), [["영역 나", 10], ["영역 가", 30]]);
});

test("영역 하나를 빼거나 순서를 바꿔도 점수가 영역을 따라가요", () => {
  const a = parseAreaSheet(sheet("영역 가", 20, [[18, 20, 19]]), meta, "a.xlsx");
  const b = parseAreaSheet(sheet("영역 나", 10, [[8, 10, 6]]), meta, "b.xlsx");
  const { item } = mergeAreaFiles(null, [a, b]);
  const moved = moveAreaFile(item, "area-1", -1);
  assert.deepEqual(moved.areas.map(area => area.name), ["영역 나", "영역 가"]);
  assert.equal(moved.students["20101"].scores["area-0"], 8);
  const removed = removeAreaFile(moved, "area-0");
  assert.deepEqual(removed.areas.map(area => area.name), ["영역 가"]);
  assert.equal(removed.students["20101"].scores["area-0"], 18);
  assert.equal(removeAreaFile(removed, "area-0"), null);
});
