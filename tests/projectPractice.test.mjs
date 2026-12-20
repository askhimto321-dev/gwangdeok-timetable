import test from "node:test";
import assert from "node:assert/strict";
import { practice } from "../src/projectClient.js";
import {projectIssues} from "../src/projectFlow.js";

test("연습 내역은 화면마다 분리되며 역할별로 조회할 수 있고 새로 열면 초기화된다",async t=>{
  t.mock.method(globalThis,"fetch",()=>assert.fail("연습 자료는 전송하지 않습니다."));
  const demo=practice(), read=role=>demo({op:"list"},role);
  const sample=read("teacher");
  assert.equal(sample.projects.length,6);
  for(const type of ["service","research"]) {
    const group=sample.projects.filter(p=>p.type===type);
    assert.equal(group.length,3);
    assert.ok(group.every(p=>p.deputySid && p.history.length && p.teacherId===sample.actor.id));
  }
  // 연습 화면 기본 여섯 건 외에 다른 교사의 신청을 만들어 접근 범위를 확인한다.
  demo({op:"apply",project:{type:"service",teacherId:"demo2",title:"다른 교사 예시",members:sample.roster.slice(-2)}},"reviewer");
  const d=read("reviewer");
  assert.equal(d.projects.length,7);
  assert.equal(d.year,2027);
  assert.equal(d.preview,true);
  for(const p of d.projects.filter(p=>p.status!=="applied"||p.plan.length)) {
    assert.deepEqual(projectIssues(p,"plan",d),[]);
    if (p.actual.length) assert.deepEqual(projectIssues(p,"actual",d),[]);
  }
  const me=read("teacher");
  assert.ok(me.projects.length<d.projects.length && me.projects.every(p=>p.teacherId===me.actor.id));
  const own=read("student");
  assert.equal(own.projects[0].volunteerMinutes,120);
  assert.equal(own.projects.length,2);
  assert.equal(own.projects.find(p=>p.type==="research").volunteerMinutes,0);
  assert.equal(own.projects[0].members,undefined);
  const p=me.projects.find(p=>p.status==="applied");
  const result=demo({op:"apply",project:{...p,title:"수정한 예시"}},"teacher");
  assert.equal(result.projects[0].title,"수정한 예시");
  assert.equal(read("reviewer").projects.find(q=>q.id===p.id).title,"수정한 예시");
  assert.equal(practice()({op:"list"}).projects.find(q=>q.id===p.id).title,p.title);
  assert.equal(globalThis.fetch.mock.callCount(),0);
});
