import test from "node:test";
import assert from "node:assert/strict";
import XLSX from "xlsx";
import { parseMoveRoster, rosterPreview, parseTimetableWorkbook, timetableChanges, validRoom } from "../src/timetableImport.js";

// 실제 양식처럼 XLSX로 직렬화해 숫자형 셀과 빈 시트의 왕복까지 검사한다.
function workbook(sheets) {
  const book = XLSX.utils.book_new();
  for (const [title, rows] of Object.entries(sheets)) XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(rows), title);
  return XLSX.read(XLSX.write(book, { type: "array", bookType: "xlsx" }), { type: "array" });
}
const official = ["학번", "이름", "원소속반", "번호", "과목", "분반", "개설반"];
const student = [20101, "가상학생", 1, 1, "기하", "A", 2];
const parse = sheets => parseMoveRoster(XLSX, workbook(sheets), 2);
const officialSheet = { "학생 명단": [official, student], "작성 안내": [["입력 방법"]] };

test("이동수업 공식 양식, 제목만 바꾼 양식, 기존 출석부가 같은 수강 명단을 만든다", () => {
  const result = parse(officialSheet);
  assert.deepEqual(result, [{ subject: "기하", group: "A", letter: "A", host: 2,
    students: [{ sid: "20101", name: "가상학생", class: 1, number: 1 }] }]);
  assert.deepEqual(parse({ "기하_2반_A": [official, student] }), result);
  assert.deepEqual(parse({ "기하_2반_A": [["학번","성명","반","번호"],student.slice(0,4)] }), result);
});

test("공식·기존 명단에 잘못된 시트나 행이 하나라도 있으면 적용하지 않는다", () => {
  for (const bad of [
    [official], [["학번", "성명"], student], [official, student, student],
    [official, [20101,"",1,1,"기하","A",2]], [official, [30101,"예시",1,1,"기하","A",2]],
    [official, [20101,"예시",2,1,"기하","A",2]], [official, student,[20102,"예시",1,2,"기하","A",0]],
  ]) assert.throws(() => parse({ "학생 명단": bad }));
  assert.throws(() => parse({ ...officialSheet, "영어_2반_B": [["학번","성명","반","번호"]] }));
  assert.throws(() => parse({ "기하_1반_A": [official, student] }));
});

test("기존 유지와 학기 전체 교체를 구분하고 빠지는 학생·수강 건수를 계산한다", () => {
  const roster = { "20102": { name:"재학생", class:1, number:2 } };
  const enrolled = { "20102": [{subject:"영어",group:"B",hostClass:1}] };
  const plan = replace => rosterPreview(parse(officialSheet), new Set(["A"]), roster, enrolled, replace);
  const append = plan(false);
  assert.equal(append.error, "");
  assert.equal(Object.keys(append.nr).length, 2);
  assert.equal(Object.keys(append.ne).length, 2);
  assert.equal(append.ne["20102"], enrolled["20102"]);
  assert.equal(plan(true).nr["20102"], undefined);
  assert.match(plan(true).summary, /제외 1명.*\n.*제외 1건/);
  assert.equal(Object.keys(roster).length, 1);
  assert.equal(Object.keys(enrolled).length, 1);
  const repeat = rosterPreview(parse(officialSheet), new Set(["A"]), append.nr, append.ne, false);
  assert.deepEqual(repeat.ne, append.ne);
  assert.ok(rosterPreview(parse(officialSheet), new Set(), roster, enrolled, true).error);
  assert.ok(rosterPreview(parse(officialSheet), new Set(["A"]), { "20101": {name:"다른학생", class:1, number:1} }, enrolled, false).error);
});

const header = ["교시","월","화","수","목","금"];
const periods = Array.from({ length:7 },(_,i) => [`${i+1}교시`, "수학","국어","영어","미술","체육"]);
const timetable = sheets => parseTimetableWorkbook(XLSX, workbook(sheets));
test("2반만 담은 시간표로 기존 3반 34칸을 지우지 않는다", () => {
  const source = timetable({3:[header,...periods]}).grids;
  source[3].금[6] = null;
  const {grids, skipped} = timetable({2:[header,...periods],3:[]});
  assert.deepEqual(skipped, ["3"]);
  const merged = { ...source, ...grids };
  assert.equal(Object.values(merged[3]).flat().filter(Boolean).length, 34);
  assert.throws(() => timetable({3:[]}));
  assert.throws(() => timetable({3:[header,...periods.map(([p]) => [p])]}));
  assert.throws(() => timetable({3:[header,...periods.slice(1)]}));
  assert.throws(() => timetable({3:[header.toReversed(),...periods]}));
  assert.throws(() => timetable({3:[header,...periods], "03반":[header,...periods]}));
});

test("반영 직전에도 번호, 빈 시간표, 개별 변경량을 확인한다", () => {
  const source = timetable({1:[header,...periods]}).grids;
  source[1].월[0] = null;
  const target = structuredClone(source);
  target[1].월[0] = "수학";
  target[1].화[0] = "영어";
  target[1].금[4] = null;
  assert.match(timetableChanges(source,target).summary, /1반 .*추가 1 · 변경 1 · 삭제 1칸/);
  for (const room of [""," ",0,"31","-2", "1.5", "1e1"]) {
    assert.equal(validRoom(room), false);
    assert.ok(timetableChanges(source, { [room]: target[1] }).error);
  }
  Object.values(target[1]).forEach(row => row.fill(" "));
  assert.ok(timetableChanges(source,target).error);
  assert.ok(timetableChanges(source,{}).error);
});

test("시간표·이동수업 명단의 대상 시트 제목과 머리글에서 잘못된 학년도만 차단한다",()=>{
  const title=["2026학년도 2학기"];
  const move=sheets=>parseMoveRoster(XLSX,workbook(sheets),2,2027);
  const schedule=sheets=>parseTimetableWorkbook(XLSX,workbook(sheets),2027);
  assert.throws(()=>move({"학생 명단":[title,official,student]}),/2026학년도.*2027학년도/);
  assert.throws(()=>move({...officialSheet,"2026학년도 학생 명단":[official,student]}),/2026학년도/);
  assert.throws(()=>move({"2026학년도 기하_2반_A":[official,student]}),/2026학년도/);
  assert.throws(()=>schedule({"1반":[title,header,...periods]}),/2026학년도.*2027학년도/);
  assert.throws(()=>schedule({"2026학년도 1반":[header,...periods]}),/2026학년도/);
  assert.deepEqual(move({"2027학년도 학생 명단":[official,student],"2026학년도 안내":[title]}),parse(officialSheet));
  assert.deepEqual(schedule({"2027학년도 1반":[header,...periods],"2026학년도 안내":[title]}),timetable({1:[header,...periods]}));
  assert.deepEqual(move({"2027학년도 기하_2반_A":[official,student]}),parse(officialSheet));
});

test("이동수업 명단 전체 교체 시 학번이 재사용된 학생에게 이전 학생의 정보를 넘기지 않는다",()=>{
  const prior={20101:{name:"기존 학생",class:1,number:1,memo:"이전 기록"}};
  const plan=rosterPreview(parse(officialSheet),new Set(["A"]),prior,{},true);
  assert.match(plan.error,/이름/);
  assert.equal(plan.nr[20101]?.memo,undefined);
  assert.equal(prior[20101].memo,"이전 기록");
  const known={20101:{...prior[20101],name:"가상학생"}};
  const valid=rosterPreview(parse(officialSheet),new Set(["A"]),known,{},true);
  assert.equal(valid.error,"");
  assert.equal(valid.nr[20101].memo,"이전 기록");
});
