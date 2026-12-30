import test from "node:test";
import assert from "node:assert/strict";
import { relatedForms } from "../src/volunteerRelated.js";

const activity = {start:"2026-03-02", content:"교내 도서 정리"};
const student = {grade:1, cls:2, no:3, name:"가상학생"};
const neis = {...activity, ...student};
const make = (id, row, extra={}) => ({id, ...activity, rows:[{...student,...row}], ...extra});

test("이미 짝지은 확인서와 다른 반·학년은 동명이거나 활동이 같아도 제외한다", () => {
  const forms = [make("a",{}),make("b",{cls:3}),make("c",{grade:2}),make("d",{cls:null})];
  assert.deepEqual(relatedForms(forms,neis,new Set(["a"])),[]);
  assert.deepEqual(relatedForms(forms,{...neis,grade:null}),[]);
});

test("제외된 줄, 번호 누락, 다른 번호의 같은 이름을 사유와 함께 표시한다", () => {
  const forms = [make("a",{no:13}),make("b",{no:null}),make("c",{struck:true})];
  const copy = structuredClone(forms);
  const result = relatedForms(forms,neis);
  assert.deepEqual(result.map(x=>x.form.id),["c","a","b"]);
  assert.match(result[0].reason,/제외/);
  assert.match(result[1].reason,/번호 다름/);
  assert.match(result[2].reason,/번호 누락/);
  assert.deepEqual(forms,copy);
});

test("같은 반의 다른 학생은 시작일과 활동이 모두 유사할 때만 확인서 단위로 안내한다", () => {
  const other = {no:8,name:"별도가상인"};
  const forms = [make("a",other),make("b",other,{start:""}),make("c",other,{content:"기타"})];
  const result = relatedForms(forms,neis);
  assert.equal(result.length,1);
  assert.equal(result[0].rowIndex,null);
  assert.ok(!result[0].reason.includes(other.name));
  assert.deepEqual(relatedForms(forms,{...neis,start:""}),[]);
});

test("이름만으로 연결하지 않으며, 한 확인서에서 가장 일치하는 행의 원래 위치를 반환한다", () => {
  const form = make("a",{no:9},{content:"다른 활동",start:""});
  assert.deepEqual(relatedForms([form],neis),[]);
  form.rows.push({...student,no:"03",cls:"02"});
  const result = relatedForms([form],neis);
  assert.equal(result.length,1);
  assert.equal(result[0].rowIndex,1);
});

test("짧은 목록으로 자르지 않고 정확한 학생과 활동을 먼저 제시한다", () => {
  const forms = Array.from({length:20},(_,i)=>make(String(i),{no:null},{start:""}));
  forms.push(make("exact",{}));
  const result = relatedForms(forms,neis);
  assert.equal(result.length,21);
  assert.equal(result[0].form.id,"exact");
});

test("날짜와 활동이 모두 다르면 같은 학번이라도 무관한 원본을 후보로 표시하지 않는다",()=>{
  assert.deepEqual(relatedForms([make("other",{},{content:"다른 활동",start:"2026-09-10"})],neis),[]);
});
