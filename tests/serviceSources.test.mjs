import test from "node:test";
import assert from "node:assert/strict";
import { certificateDefaults } from "../src/serviceForms.js";
import { initialServiceReport, serviceDefaults, serviceSource } from "../src/serviceSources.js";

const row=(date,place,content)=>({date,place,content,start:"16:30",end:"17:30",absent:[]});
const p={type:"service",status:"planned",title:"자료 정리",planArea:"캠페인활동",
  plan:[row("2027-05-08","학교","책 분류"),row("2027-05-11","학교","캠페인 준비")],
  actual:[],history:[{action:"acceptPlan"}]};

test("새 프봉 보고서에만 계획서의 회차와 영역을 복사하고 저장된 데이터와 출결을 공유하지 않는다",()=>{
  const before=structuredClone(p);
  const draft=initialServiceReport(p);
  assert.deepEqual(draft.actual,p.plan);
  assert.equal(draft.reportArea,p.planArea);
  draft.actual[0].absent.push("10101");
  draft.actual[0].place="도서관";
  assert.deepEqual(p,before);
  for(const patch of [
    {type:"research"},{status:"reportReturned"},{status:"approved"},{reportArea:""},
    {history:[{action:"saveReport"}]},{history:[{action:"submitReport"}]},
    {photoCount:1},{result:"중간 기록"},{reflection:"소감"},{observations:{"10101":"관찰 기록"}},
    {actual:[row("2027-06-11","운동장","정리")]},
  ]) {
    const record={...p,...patch};
    assert.equal(initialServiceReport(record),record);
  }
});

test("확인서 원문을 활동일 순으로 정리하고 중복 장소·내용은 한 번만, 원문 줄바꿈은 그대로 표시한다",()=>{
  const record={...p,reportArea:"이웃돕기활동",observations:{"10101":"교사용 관찰 내용"},
    actual:[row("2027-05-08"," 도서관 ","책 분류"),row("2027-05-11","도서관","책 분류"),
      row("2027-05-04","학교","서가 확인\r\n자료 검색")]};
  const before=structuredClone(record);
  assert.deepEqual(serviceSource(record,"plan"),{area:"캠페인활동",place:"학교",content:"책 분류\n캠페인 준비"});
  const actual={area:"이웃돕기활동",place:"학교, 도서관",content:"서가 확인\n자료 검색\n책 분류"};
  assert.deepEqual(serviceSource(record,"actual"),actual);
  assert.deepEqual(serviceDefaults(record),actual);
  const {options}=certificateDefaults({...record,members:[]});
  for(const key of Object.keys(actual))assert.equal(options[key],actual[key]);
  assert.deepEqual(record,before);
});

test("예전 보고서에 없는 항목은 계획서에서만 보충하고 봉사 영역을 임의로 결정하지 않는다",()=>{
  assert.deepEqual(serviceDefaults({...p,actual:[row("2027-05-04","", "담당 구역 확인")]}),
    {area:"캠페인활동",place:"학교",content:"담당 구역 확인"});
  assert.deepEqual(serviceDefaults({title:"환경 캠페인",planArea:"임의 선택"}),
    {area:"",place:"",content:"환경 캠페인"});
});
