import test from "node:test";
import assert from "node:assert/strict";
import { startOfWeek, makeAgenda, compactDate } from "../src/zoneAgenda.js";

const today = "2026-12-30";
const agenda = args => makeAgenda({today, monday:startOfWeek(today), personal:[], work:[], deadlines:[], ...args});

test("월요일부터 일요일까지 연말 주간을 같은 주로 묶는다", () => {
  assert.equal(startOfWeek("2027-01-03"),"2026-12-28");
  assert.equal(startOfWeek("2027-01-04"),"2027-01-04");
  assert.equal(agenda({}).week.at(-1).date,"2027-01-03");
  assert.equal(compactDate("2027-01-01"),"1.1 (금)");
});

test("연속 행사는 한번 표시하고 날짜 선택 시 매일 표시한다. 같은 이름의 별개 행사는 유지한다", () => {
  const calendar = {events:[
    {date:"2026-12-29", endDate:"2026-12-31", label:"시험"},
    {date:today, label:"회의"}, {date:"2026-12-31", label:"회의"},
    {date:"2027-01-01", label:"새해"}
  ]};
  const {all,week} = agenda({calendar});
  assert.deepEqual(all.map(r=>r.title),["시험","회의","회의","새해"]);
  assert.deepEqual(week[3].entries.map(r=>r.title),["시험","회의"]);
});

test("최근 미완료와 남은 반복 일정, 진행 업무만 마감 순으로 나열한다", () => {
  const personal = [
    {id:"a",date:"2026-12-28",title:"미완료"},
    {id:"b",date:"2026-12-28",title:"완료",done:true},
    {id:"c",date:"2026-12-16",title:"반복",repeat:"weekly",doneDates:[today],repeatUntil:"2027-01-10"},
    {id:"d",date:"2026-11-01",title:"지난 일정"}
  ];
  const work=[{key:"past",left:-1,title:"마감"},{key:"new",left:2,title:"산출"}];
  const {all} = agenda({personal,work});
  assert.deepEqual(all.map(r=>[r.title,r.diff]),[["미완료",-2],["산출",2],["반복",7]]);
  assert.equal(agenda({personal, monday:"2026-10-26"}).week[6].entries[0].title,"지난 일정");
  assert.equal(agenda({personal, monday:"2027-01-11"}).week[2].entries.length,0);
});

test("title만 있는 학사일정은 다가오는 일정과 해당 날짜 양쪽에 나타난다",()=>{
  const { all, week } = agenda({calendar:{events:[{date:"2026-12-31",title:"학년 마무리"}]}});
  assert.equal(all[0].title,"학년 마무리");
  assert.equal(week[3].entries[0].title,"학년 마무리");
});
