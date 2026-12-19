import { test } from "node:test";
import assert from "node:assert/strict";
import { activeSessionRows, appendSessions, emptySession, initialSessionRows, copySessionRow } from "../src/projectSessionRows.js";
import { validateSlots } from "../src/projectRules.js";

const first = Object.freeze({
  date:"2027-04-06", start:"16:30", end:"17:30", place:"도서관",
  content:"그림 안내서 초안 작성", absent:Object.freeze([]),
});
const second = Object.freeze({...first, date:"2027-04-13", content:"안내서 검토"});

test("계획서 행 복사는 바로 아래에 날짜가 비어 있는 행을 추가하고 앞뒤 순서를 보존한다", () => {
  const original = Object.freeze([first, second]);
  const rows = copySessionRow(original, 0);
  assert.deepEqual(original, [first, second]);
  assert.deepEqual(rows, [first, {...first, date:""}, second]);
  assert.notEqual(rows[1].absent, first.absent);
  const check = () => validateSlots({type:"service", year:2027, plan:rows}, "plan").map(e=>[e.index,e.code]);
  assert.deepEqual(check(), [[1,"date"]]);
  rows[1].date = first.date;
  assert.deepEqual(check(), [[1,"duplicate"]]);
  rows[1].date = "2027-04-07";
  assert.deepEqual(check(), []);
});

test("보고서 복사 시 출결은 초기화하고 기존 회차의 불참 학생은 유지한다", () => {
  const report = Object.freeze({...second, absent:Object.freeze(["10101"])});
  const rows = copySessionRow([first, report], 1);
  assert.deepEqual(rows[2], {...second, date:""});
  rows[2].absent.push("10102");
  rows[2].content = "안내서 배부";
  assert.deepEqual(report.absent, ["10101"]);
  assert.equal(report.content, second.content);
});

test("60회에 도달하거나 복사할 행이 없으면 추가하지 않는다", () => {
  const rows = copySessionRow(Array(59).fill(first), 58);
  assert.equal(rows.length, 60);
  assert.equal(copySessionRow(rows, 0), rows);
  assert.deepEqual(copySessionRow([], 0), []);
  assert.deepEqual(copySessionRow([first], -1), [first]);
  assert.deepEqual(copySessionRow([first], 1), [first]);
});


test("프봉 계획서의 편집용 8줄은 저장·시간 집계에 포함되지 않는다",()=>{
  const project={type:"service",plan:[],actual:[]};
  const slots=initialSessionRows(project,"plan",false);
  assert.equal(slots.length,8);
  assert.deepEqual(activeSessionRows(slots,"plan"),[]);
  assert.deepEqual(project.plan,[]);
  assert.equal(initialSessionRows({...project,type:"research"},"plan",false).length,0);
  assert.equal(initialSessionRows(project,"actual",false).length,0);
  assert.equal(initialSessionRows({...project,plan:[first]},"plan",true).length,1);
  slots[7]=first;
  slots[2].place="도서관";
  slots[4].content="  ";
  assert.deepEqual(activeSessionRows(slots,"plan"),[{...emptySession(),place:"도서관"},first]);
  assert.equal(activeSessionRows(slots,"actual").length,8);
});

test("반복 일정은 기존 기록을 유지하고 뒤에 남은 줄을 활용한다",()=>{
  const rows=initialSessionRows({type:"service",plan:[first]},"plan",false);
  const next=appendSessions(rows,[second]);
  assert.equal(next.length,8);
  assert.deepEqual(activeSessionRows(next,"plan"),[first,second]);
  assert.deepEqual(activeSessionRows(rows,"plan"),[first]);
  assert.equal(appendSessions(rows,Array(8).fill(second)).length,9);
  assert.equal(appendSessions([...Array.from({length:59},emptySession),first],[second]).length,2);
});
