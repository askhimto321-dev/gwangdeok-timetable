import { test } from "node:test";
import assert from "node:assert/strict";
import { practice } from "../src/projectClient.js";
import { projectFileOptions } from "../src/projectFileOptions.js";

function setup(){
  const data=practice()({op:"list"},"reviewer");
  const find=(type,status)=>data.projects.find(p=>p.type===type && p.status===status);
  const files=(project,step,extra={})=>projectFileOptions({project,step,data,...extra});
  return {data,files,service:find("service","approved"),research:find("research","approved"),planned:find("service","planned")};
}
const kinds=files=>files.options.map(d=>d.kind);

test("학주프 확정 직후 같은 프로젝트의 보고서가 선택되고 프봉 확인서는 섞이지 않는다",()=>{
  const {files,research,service}=setup();
  const result=files(research,"results");
  assert.equal(result.projectId,research.id);
  assert.equal(result.item.title,"학주프 최종 보고서 · 작성본");
  assert.deepEqual(kinds(result),["plan","attendance","report"]);
  assert.ok(result.options.every(d=>d.record===research));
  const changed=files(research,"results",{projectId:service.id});
  assert.equal(changed.item.title,"프봉 실시 확인서 · 작성본");
  assert.deepEqual(kinds(changed),["plan","report","certificate"]);
  assert.ok(changed.options.every(d=>d.record===service));
  assert.equal(files(service,"results",{projectId:research.id,choice:changed.item.id}).item,null);
});

test("결과에서 미확정 신청, 해제한 선택, 없어진 프로젝트를 다른 확정 건으로 대체하지 않는다",()=>{
  const {files,planned,service}=setup();
  const unselected=files(planned,"results");
  assert.ok(unselected.projects.length && unselected.projects.every(p=>p.status==="approved"));
  assert.equal(unselected.item,null);
  assert.equal(unselected.projectId,"");
  for(const projectId of ["",planned.id,"removed"]){
    const result=files(service,"results",{projectId});
    assert.equal(result.item,null);
    assert.deepEqual(result.options,[]);
  }
});

test("문서 출력은 현재 프로젝트의 저장본으로 제한하며 빈 양식이나 다른 종류를 대신 내보내지 않는다",()=>{
  const {files,planned,service}=setup();
  const pending=files(planned,"actual");
  assert.equal(pending.item,null);
  assert.deepEqual(kinds(pending),["plan"]);
  assert.equal(files(planned,"actual",{choice:pending.options[0].id}).item.title,"프봉 계획서 · 작성본");
  const shown=files({...service,title:"저장하지 않은 편집"},"actual",{projectId:planned.id});
  assert.equal(shown.item.record,service);
  assert.equal(shown.item.title,"프봉 운영 보고서 · 작성본");
  assert.equal(files(service,"plan").item.kind,"plan");
  for(const blocked of [
    files(service,"plan",{dirty:true}),files({...service,revision:0},"actual"),
    files({...service,id:""},"plan"),files(service,"plan",{data:{actor:{student:true},projects:[service]}}),
  ]){
    assert.equal(blocked.item,null);
    assert.deepEqual(blocked.options,[]);
  }
});

test("명단 등록 전에는 내용이 있는 신청 초안만 출력하며 철회 건은 막는다",()=>{
  const {files,planned}=setup();
  planned.status="draft";
  planned.members=[];
  assert.equal(files(planned,"plan").item.title,"프봉 계획서 · 초안");
  Object.assign(planned,{purpose:"",method:"",expected:"",plan:[]});
  assert.equal(files(planned,"plan").item,null);
  planned.purpose="도서관 이용 안내";
  assert.deepEqual(kinds(files(planned,"plan")),["plan"]);
  planned.status="withdrawn";
  assert.deepEqual(kinds(files(planned,"plan")),[]);
});

test("날짜가 겹치는 계획과 필수 항목이 빠진 보고서는 작성본에 포함되지 않는다",()=>{
  const {files,research}=setup();
  research.plan[1].date=research.plan[0].date;
  assert.deepEqual(kinds(files(research,"plan")),["attendance","report"]);
  assert.equal(files(research,"plan").item,null);
  research.result="";
  assert.deepEqual(kinds(files(research,"results")),["attendance"]);
  assert.equal(files(research,"results").item,null);
});
