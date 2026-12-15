import test from "node:test";
import assert from "node:assert/strict";
import { parseClubStudents, parseClubList, matchClub, clubTable, sheetCsvUrl, parseCsv } from "../src/clubFinder.js";

const head = ["학년", "반", "번호", "이름", "동아리", "장소"];

test("학생 신청 결과: 반별 시트를 모으고 같은 줄은 한 번만", () => {
  const sheets = [
    { name: "1-1", rows: [["동아리 신청 결과"], head, ["1", "1", "1", "[학생A]", "로봇반", "과학실"], ["1", "1", "1", "[학생A]", "로봇반", "과학실"], ["1", "1", "2", "[학생B]", "독서반", "도서관"]] },
    { name: "2-3", rows: [head, ["", "", "5", "[학생C]", "로봇반", ""]] },
  ];
  const list = parseClubStudents(sheets);
  assert.equal(list.length, 3);
  const c = list.find(s => s.name === "[학생C]");
  assert.equal(c.grade, 2); assert.equal(c.cls, 3); assert.equal(c.no, 5);
});

test("동아리 목록: 지도교사·폐지 읽기", () => {
  const rows = [["No", "구분", "지도교사", "대분류", "동아리 이름", "희망장소"], ["1", "기존", "[교사A]", "학술", "로봇반", "과학실"], ["2", "폐지", "[교사B]", "학술", "독서반", ""], ["3", "신규", "[교사C]", "문화", "독서반", "도서관"]];
  const list = parseClubList(rows);
  assert.equal(list.length, 3);
  assert.equal(list[1].closed, true);
  assert.equal(matchClub("독서반", list).club.teacher, "[교사C]");
});

test("동아리 이름 맞추기: 같은 이름 · 기본 이름 · 비슷한 이름", () => {
  const list = [{ name: "언론미디어반(방송반)", teacher: "[교사A]" }, { name: "과학탐구1반", teacher: "[교사B]" }, { name: "영상 컨텐츠 제작반", teacher: "[교사C]" }];
  assert.equal(matchClub("언론미디어반", list).how, "base");
  assert.equal(matchClub("과학탐구1반_화학", list).club.teacher, "[교사B]");
  assert.equal(matchClub("영상콘텐츠제작반", list).how, "exact");
  assert.equal(matchClub("전혀다른반", list).club, null);
});

test("동아리별 표: 학년별 인원과 직접 적은 지도교사", () => {
  const students = [{ grade: 1, cls: 1, no: 1, name: "[학생A]", club: "로봇반", place: "과학실" }, { grade: 3, cls: 2, no: 4, name: "[학생B]", club: "로봇반", place: "과학실" }, { grade: 2, cls: 1, no: 2, name: "[학생C]", club: "새반", place: "" }];
  const t = clubTable(students, [{ name: "로봇반", teacher: "[교사A]" }], { 새반: "[교사D]" });
  const robot = t.find(c => c.name === "로봇반");
  assert.deepEqual(robot.count, [2, 1, 0, 1]);
  assert.equal(robot.teacher, "[교사A]");
  const fresh = t.find(c => c.name === "새반");
  assert.equal(fresh.teacher, "[교사D]"); assert.equal(fresh.fixed, true);
});

test("구글 시트 주소 → CSV, CSV 읽기", () => {
  assert.equal(sheetCsvUrl("https://docs.google.com/spreadsheets/d/abc_123/edit?gid=42#gid=42"), "https://docs.google.com/spreadsheets/d/abc_123/gviz/tq?tqx=out:csv&gid=42");
  assert.equal(sheetCsvUrl("https://example.com"), "");
  assert.deepEqual(parseCsv('a,"b, c"\r\n"x ""y""",z'), [["a", "b, c"], ['x "y"', "z"]]);
});
