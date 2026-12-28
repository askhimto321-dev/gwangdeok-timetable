import test from "node:test";
import assert from "node:assert/strict";
import { defaultRules,validateRules,validateSlots,slotMinutes,blockedDate,blockLabels } from "../src/projectRules.js";

const day="2027-03-02";
const slot=(start="16:20",end="17:20",date=day)=>({date,start,end});
const members=[{sid:"10101"},{sid:"20202"}];
const base={id:"one",teacherId:"t1",members,type:"research",year:2027,plan:[slot()],actual:[slot()]};
const errors=(patch={},context={},field="plan")=>validateSlots({...base,...patch},field,context);
const codes=(...args)=>errors(...args).map(item=>item.code);
const rulesFor=(...blocks)=>({...defaultRules(),blocks});
const block={id:"one",kind:"meeting",teacherId:"",sid:"",...slot()};

test("학년도 경계·실제 달력·한국 날짜와 시각 형식을 엄격하게 확인한다",()=>{
  for(const date of ["2026-12-31","2027-02-28","2028-03-01"])
    assert.deepEqual(codes({plan:[slot(undefined,undefined,date)]}),["year"]);
  for(const date of ["2027-02-29","2027-04-31","2028-2-28","2027-03-02T12:00:00Z",false,{},null])
    assert.deepEqual(codes({plan:[slot(undefined,undefined,date)]}),["date"]);
  assert.deepEqual(codes({plan:[slot("16:20","17:20","2028-02-29")]}),[]);
  for(const from of ["9:00","24:00","02:99","1a:00","23:45","17:20",{},null]){
    assert.equal(slotMinutes(slot(from)),0);
    assert.deepEqual(codes({plan:[slot(from)]}),["time"]);
  }
  assert.equal(slotMinutes(slot("00:00","23:59")),1439);
  assert.equal(slotMinutes(null),0);
  assert.deepEqual(codes({plan:[]}),["empty"]);
  assert.deepEqual(codes({plan:[null]}),["time","date"]);
  assert.deepEqual(codes({type:"unknown"}),["type"]);
  assert.equal(errors({year:2028},{year:2027})[0].code,"year");
});

test("학주프 점심·1시간 단위와 프봉 예외를 구분하고 수업·날짜 중복은 모두 차단한다",()=>{
  const lunch=slot("12:30","13:30"), half=slot("16:20","17:50");
  for (const type of ["service","research"]) {
    assert.deepEqual(codes({type,plan:[slot("15:30","16:30")]}),["class"]);
    assert.deepEqual(codes({type,plan:[slot("16:19","17:19")]}),["class"]);
    assert.deepEqual(codes({type,plan:[slot("07:40","08:40")]}),[]);
    assert.deepEqual(codes({type,plan:[slot(),slot("18:00","19:00")]}),["duplicate"]);
    assert.deepEqual(codes({type,actual:[lunch]},{},"actual"),type==="research"?["lunch"]:[]);
    assert.deepEqual(codes({type,actual:[half]},{},"actual"),type==="research"?["unit"]:[]);
  }
  const two=errors({plan:[slot("16:20","16:50"),slot("16:20","16:50","2027-03-03")]});
  assert.deepEqual(two.map(({index,code})=>[index,code]),[[0,"unit"],[1,"unit"]]);
  assert.deepEqual(codes({plan:[slot("16:20","18:20")]}),[]);
});

test("2027학년도 공휴일·대체공휴일·주말과 학사일정의 연속 휴업일 양 끝을 차단한다",()=>{
  for(const short of ["03-01","05-01","05-03","05-05","05-13","06-06","07-17","07-19","08-15",
      "08-16","09-14","09-15","09-16","10-03","10-04","10-09","10-11","12-25","12-27","03-06","03-07",
      "01-01","01-26","01-27","01-28"]){
    const date=(short.startsWith("01")?"2028-":"2027-")+short;
    assert.ok(blockedDate(date),date);
    assert.deepEqual(codes({plan:[slot("18:00","19:00",date)]}),["holiday"]);
  }
  assert.equal(blockedDate("2027-03-06"),"토요일에는 활동할 수 없습니다.");
  assert.equal(blockedDate("2027-03-08"),"");
  for(const event of [{label:"재량 휴업일"},{label:"미등교일"},{kind:"임시 공휴일"},{kind:"휴교"},{kind:"closed"}]){
    const events=[{date:day,endDate:"2027-03-04",...event}];
    for(const date of [day,"2027-03-03","2027-03-04"]){
      assert.ok(blockedDate(date,events));
      assert.deepEqual(codes({plan:[slot("18:00","19:00",date)]},{events}),["closed"]);
    }
    assert.equal(blockedDate("2027-03-05",events),"");
  }
});

test("수업시간을 요일별로 바꾸고 방학 기간과 방학식을 구분한다",()=>{
  const plan=[slot("09:00","10:00")],rules=defaultRules();
  rules.week[2]=[["10:00","11:00"]];
  assert.deepEqual(codes({plan},{rules}),[]);
  assert.deepEqual(codes({plan},{events:[{date:day,label:"여름방학식"}]}),["class"]);
  assert.deepEqual(codes({plan},{events:[{date:day,endDate:"2027-03-11",label:"여름방학"}]}),[]);
  assert.deepEqual(codes({plan}),["class"]);
  assert.deepEqual(codes({plan:[slot("10:00","11:00","2027-03-06")]}),["holiday"]);
});

test("필참 회의·교과 보충·공동교육과정·타 평가·복무·수업 제한을 대상별로 대조한다",()=>{
  for (const kind of Object.keys(blockLabels)){
    const entry={...block,kind,teacherId:"t1",sid:"10101",date:"2027-03-01",endDate:day,label:"비공개"};
    const context={rules:rulesFor(entry)};
    assert.deepEqual(codes({},context),[kind]);
    assert.doesNotMatch(errors({},context)[0].message,/비공개|10101|t1/);
    assert.deepEqual(codes({teacherId:"t2"},context),[]);
    assert.deepEqual(codes({members:[members[1]]},context),[]);
    assert.deepEqual(codes({actual:[{...slot(),absent:["10101"]}]},context,"actual"),[]);
    assert.deepEqual(codes({plan:[slot("17:20","18:20")]},context),kind==="closed"?["closed"]:[]);
  }
  assert.deepEqual(codes({},{rules:rulesFor({...block,end:"16:21"})}),["meeting"]);
  assert.deepEqual(codes({},{rules:rulesFor({...block,teacherId:"other"})}),[]);
  assert.deepEqual(codes({},{rules:rulesFor({...block,sid:"10101"})}),["meeting"]);
});

test("다른 프로젝트의 제출·검토·승인 및 반려 상태별로 실제 참여자를 비교한다",()=>{
  const check=(patch,context="projects")=>codes({},{[context]:[{...base,id:"two",...patch}]});
  for (const status of ["planSubmitted","planned","reportReturned","reportSubmitted","reviewed","approved"]){
    assert.deepEqual(check({status}),["teacher","student"]);
    assert.deepEqual(check({status,teacherId:"other"},"conflicts"),["student"]);
    assert.deepEqual(check({status,members:[]}),["teacher"]);
    assert.deepEqual(check({status,id:"one"}),[]);
    assert.deepEqual(check({status,year:2028}),[]);
  }
  for(const status of ["withdrawn","planReturned","applied"]) assert.deepEqual(check({status}),[]);
  assert.deepEqual(check({status:"planned",plan:[slot("17:20","18:20")]}),[]);
  assert.deepEqual(check({status:"approved",actual:[slot("17:20","18:20")]}),[]);
  assert.deepEqual(check({status:"reviewed",actual:[{...slot(),absent:["10101"]}],members:[members[0],{sid:"30101"}]}),["teacher"]);
  for (const absent of [["10101","20202"],["10101","10101"],["30101"],"10101"])
    assert.deepEqual(codes({actual:[{...slot(),absent}]},{},"actual"),["attendance"]);
  assert.deepEqual(codes({plan:[{...slot(),absent:["10101"]}]}),["attendance"]);
});

test("훼손된 학교 설정이나 빈 제한 일정을 정상으로 처리하지 않는다",()=>{
  assert.deepEqual(validateRules(defaultRules(),2027),[]);
  for(const change of [{kind:"typo"},{id:""},{start:"17:20"},{sid:"bad"},{teacherId:[]},
      {label:"가".repeat(41)},{date:"2028-03-01"},{endDate:"2027-03-01"},{date:"2027-02-30"}])
    assert.deepEqual(codes({},{rules:rulesFor({...block,...change})}),["rules"]);
  for(const rules of [null,{},rulesFor(null),rulesFor(block,block),{...defaultRules(),lunch:["14:00","12:00"]},
      {...defaultRules(),week:{1:[]}},{...defaultRules(),reviewerIds:["a","a"]}])
    assert.deepEqual(codes({},{rules}),["rules"]);
});

test("따라체험·어울림한마당·동아리발표회 날은 하루 종일 막는다",()=>{
  for(const label of ["2학년 따라체험","어울림 한마당","동아리 발표회"]){
    const events=[{date:day,label}];
    assert.match(blockedDate(day,events),/날에는 활동할 수 없습니다\.$/);
    assert.deepEqual(codes({plan:[slot("18:00","19:00",day)]},{events}),["event"]);
  }
});
