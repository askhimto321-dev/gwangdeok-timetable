import test from "node:test";
import assert from "node:assert/strict";
import { suggestWeekly } from "../src/projectRecurrence.js";
import { blockedDate, defaultRules, validateSlots } from "../src/projectRules.js";

const base={id:"one",year:2027,type:"service",teacherId:"a",members:[{sid:"10101"}],plan:[]};
const options={startDate:"2027-04-30",weekday:3,interval:1,count:3,start:"16:30",end:"17:30"};
const choose=(patch={},ctx={},project=base)=>suggestWeekly(project,ctx,{...options,...patch});
const slot=(date,start="16:30",end="17:30")=>({date,start,end,place:"",content:"",absent:[]});
const dates=out=>out.rows.map(s=>s.date);

test("매주 수요일은 어린이날과 교직원회의를 건너뛰고 실제 활동 8회를 채운다",()=>{
  const ctx={events:[{date:"2027-05-12",label:"교직원 회의 16:00~17:00"}]};
  const out=choose({count:"8",weekday:"3",interval:"1",place:"도서관",content:"안내도 제작"},ctx);
  assert.equal(out.error,"");
  assert.deepEqual(dates(out),["2027-05-19","2027-05-26","2027-06-02","2027-06-09",
    "2027-06-16","2027-06-23","2027-06-30","2027-07-07"]);
  assert.deepEqual(out.skipped.map(s=>s.date),["2027-05-05","2027-05-12"]);
  assert.match(out.skipped[0].reason,/어린이날/);
  assert.match(out.skipped[1].reason,/교직원/);
  assert.equal(out.rows[0].place,"도서관");
  assert.equal(out.rows[7].content,"안내도 제작");
  assert.notEqual(out.rows[0].absent,out.rows[1].absent);
  assert.deepEqual(validateSlots({...base,plan:out.rows},"plan",ctx),[]);
});

test("격주는 대체공휴일과 여러 날 이어지는 휴업일을 건너뛰어도 처음 선택한 주기를 지킨다",()=>{
  const events=[{date:"2027-05-15",endDate:"2027-05-17",title:"재량 휴업일"},
    {date:"2027-06-14",label:" ",title:"전학공 16:00～17:00"},{date:"2027-07-12",title:"휴교"}];
  const out=choose({startDate:"2027-05-03",weekday:1,interval:2,count:2},{events});
  assert.deepEqual(dates(out),["2027-05-31","2027-06-28"]);
  assert.deepEqual(out.skipped.map(s=>s.date),["2027-05-03","2027-05-17","2027-06-14"]);
  assert.match(out.skipped[0].reason,/대체공휴일/);
  assert.match(out.skipped[1].reason,/휴업일/);
  assert.match(out.skipped[2].reason,/필수 행사/);
  assert.match(blockedDate("2027-05-17",events),/휴업일/);
  assert.deepEqual(validateSlots({...base,plan:out.rows},"plan",{events}),[]);
});

test("기존 회차와 같은 날짜, 교사 복무, 다른 활동의 교사·학생 중복을 빼고 불참 학생은 허용한다",()=>{
  const project={...base,plan:[slot("2027-03-02","07:00","08:00")]};
  const rules=defaultRules();
  rules.blocks.push({...slot("2027-03-09"),kind:"leave",id:"leave",teacherId:"a",label:"비공개"});
  const ctx={rules,projects:[
    {...project,id:"two",members:[],status:"planned",plan:[slot("2027-03-16")]},
    {...project,id:"three",teacherId:"b",status:"approved",actual:[{...slot("2027-03-30"),absent:["10101"]}]},
  ],conflicts:[{status:"planSubmitted",members:base.members,plan:[slot("2027-03-23")]}]};
  const copy=structuredClone({project,ctx});
  const out=choose({startDate:"2027-03-02",weekday:2,count:1},ctx,project);
  assert.deepEqual({project,ctx},copy);
  assert.deepEqual(out.rows,[slot("2027-03-30")]);
  assert.deepEqual(out.skipped.map(s=>s.date),["2027-03-02","2027-03-09","2027-03-16","2027-03-23"]);
  for(const [i,reason] of [/1회차/,/출장/,/담당교사/,/참여 학생/].entries())
    assert.match(out.skipped[i].reason,reason);
  assert.doesNotMatch(JSON.stringify(out.skipped),/비공개|10101/);
});

test("프봉과 학주프의 점심·시간 단위, 방학 중 수업 제외 조건이 수동 입력과 같다",()=>{
  const research={...base,type:"research"};
  const lunch={start:"12:30",end:"13:30"};
  assert.equal(choose(lunch).error,"");
  assert.equal(choose({end:"18:00"}).error,"");
  const out=choose(lunch,{},research);
  assert.ok(out.error);
  assert.equal(out.rows.length,0);
  assert.match(out.skipped[1].reason,/점심시간/);
  assert.match(choose({end:"18:00"},{},research).error,/1시간 단위/);
  const ctx={events:[{date:"2027-05-19",title:"방학식"},{date:"2027-05-26",title:"여름방학"}]};
  const morning=choose({start:"09:00",end:"10:00",count:1},ctx,research);
  assert.deepEqual(dates(morning),["2027-05-26"]);
  assert.match(morning.skipped[2].reason,/수업시간/);
});

test("학년도 끝, 윤년 2월 29일과 최대 회차를 지키며 부족한 회차는 오류와 함께 미리 보여 준다",()=>{
  const last={startDate:"2028-02-29",weekday:2,count:2};
  const out=choose(last);
  assert.deepEqual(dates(out),["2028-02-29"]);
  assert.match(out.error,/2회 중 1회/);
  assert.match(choose({...last,weekday:3}).error,/학년도/);
  const p={...base,plan:Array.from({length:59},(_,i)=>slot(new Date(Date.UTC(2027,2,i+1)).toISOString().slice(0,10)))};
  assert.match(choose(last,{},p).error,/1회/);
  assert.equal(choose({...last,count:1},{},p).error,"");
  assert.match(choose({...last,count:1},{},{...p,plan:[...p.plan,slot("2027-05-04")]}).error,/60회/);
});

test("잘못된 날짜·시간·주기나 깨진 설정으로 일정을 만들지 않는다",()=>{
  for (const patch of [{startDate:"2027-02-28"},{startDate:"2028-03-01"},{startDate:"2027-04-31"},
      {startDate:"2027-04-30T00:00Z"},{start:null},{end:"16:29"},{end:"24:00"},{count:0},{count:61},
      {count:"1.5"},{count:true},{weekday:7},{weekday:0},{weekday:null},{interval:0},{interval:3},
      {place:[]},{content:"가".repeat(1501)}]) {
    const out=choose(patch);
    assert.ok(out.error,JSON.stringify(patch));
    assert.deepEqual(out.rows,[]);
  }
  assert.ok(choose({},{year:2026}).error);
  assert.ok(choose({},{rules:{}},{...base,plan:[slot("2027-04-28")]}).error);
  assert.deepEqual(dates(choose({weekday:6,count:1})),["2027-05-08"]);
});
