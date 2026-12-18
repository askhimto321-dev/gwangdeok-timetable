import test from "node:test";
import assert from "node:assert/strict";
import { matchSubjectSheetRows, neisBytes, parseCheckSheet, recordFileDate } from "../src/recordText.js";

const roster = [
  { sid: "20101", number: 1, name: "가" },
  { sid: "20102", number: 2, name: "나" },
  { sid: "20103", number: 3, name: "나" },
];
const header = ["학년", "반", "번호", "학번", "성명", "실험"];
const plan = rows => matchSubjectSheetRows(parseCheckSheet([header, ...rows]).rows, roster);

test("과세특은 학번이 다르면 번호나 이름으로 대체하지 않고 정상 행만 가져온다", () => {
  const { rows, conflicts } = plan([
    [2, 2, 1, "20201", "다", "타 반"],
    [2, 1, 1, "20201", "가", "학번만 불일치"],
    [2, 1, 1, "20x101", "가", "잘못된 학번"],
    [2, 1, 1, "", "", "번호만 있음"],
    [2, 1, 2, "", "나", "동명이인"],
    ["2학년", "1반", "03번", "20103.0", "나", "정상"],
  ]);
  assert.deepEqual(rows.map(r => r.st.sid), ["20103"]);
  assert.deepEqual(rows[0].texts, ["정상"]);
  assert.deepEqual(conflicts.map(c => c.sheetRow), [2, 3, 4, 5, 6]);
});

test("과세특은 다른 필드도 대조하고 중복 학생은 모든 해당 행을 제외한다", () => {
  for (const row of [
    [3, 1, 1, "20101", "가", "학년"],
    [2, 2, 1, "20101", "가", "반"],
    [2, 1, 2, "20101", "가", "번호"],
    [2, 1, 1, "20101", "다", "이름"],
  ]) assert.equal(plan([row]).rows.length, 0);
  const single = [2, 1, 1, "", "가", "고유한 이름"];
  assert.equal(plan([single]).rows[0].st.sid, "20101");
  assert.equal(plan([single, [2, 1, 1, 20101, "가", "충돌"]]).rows.length, 0);
  assert.equal(plan([single, single]).conflicts.length, 2);
  assert.ok(parseCheckSheet([["학번", "학번", "실험"]]).error);
});

test("선택한 반과 다른 학년이나 혼합 학년은 학번·학년·선택 순으로 학생마다 한도를 적용한다", () => {
  const sheet = [
    ["이름", "학번", "학년", "진로활동", "행동특성 및 종합의견"],
    ["가", 30101, 2, "글", "글"],
    ["나", "20102", 2, "글", "글"],
    ["다", "", "3학년", "글", "글"],
    ["라", "", "", "글", "글"],
  ];
  const old = parseCheckSheet(sheet, { grade: 2, year: 2026 });
  assert.deepEqual(old.rows.map(r => r.limits), [[2100, 1500], [1500, 900], [2100, 1500], [1500, 900]]);
  assert.deepEqual(old.rows.map(r => r.gradeMismatch), [true, false, true, false]);
  assert.ok(old.columns.every(column => column.mixed));
  const next = parseCheckSheet(sheet, { grade: 2, year: 2027 });
  assert.ok(next.rows.every(r => r.limits[0] === 1500 && r.limits[1] === 900));
  assert.ok(next.columns.every(column => !column.mixed));
});

test("결과 다시 올리기에서 원본 행 번호·끝 공백은 보존하고 점검 열은 제외한다", () => {
  const text = "가".repeat(500) + " ";
  const parsed = parseCheckSheet([
    ["점검 자료"], ["학번", "자율", "바이트", "점검", "겹친 문장"],
    ["20101", text, 1501, "초과", "겹침"], [],
    [20101, " 다음\r\n내용", 15, "", ""],
  ]);
  assert.deepEqual(parsed.columns.map(c => c.label), ["자율"]);
  assert.deepEqual(parsed.rows.map(r => r.sheetRow), [3, 5]);
  assert.deepEqual(parsed.rows.map(r => r.duplicateSid), [true, true]);
  assert.equal(neisBytes(parsed.rows[0].texts[0]), 1501);
  assert.equal(parsed.rows[1].texts[0], " 다음\n내용");
});

test("백업 일자는 기기 시간대와 무관하게 한국 날짜를 따른다", () => {
  assert.equal(recordFileDate(new Date("2026-12-17T22:15:00Z")), "2026-12-18");
  assert.equal(recordFileDate(new Date("2026-12-31T14:59:59Z")), "2026-12-31");
  assert.equal(recordFileDate(new Date("2026-12-31T15:00:00Z")), "2027-01-01");
});
