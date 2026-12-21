import test from "node:test";
import assert from "node:assert/strict";
import { practice } from "../src/projectClient.js";
import { canAct } from "../src/projectFlow.js";
import { validateSlots } from "../src/projectRules.js";
import { projectTeacherView, teacherChoices } from "../src/projectTeacherView.js";

test("교사·학생은 관리자 보기로 전환할 수 없고 원래 조회 범위가 유지된다",()=>{
  const demo=practice();
  for (const role of ["teacher","student"]) {
    const d=demo({op:"list"},role);
    assert.deepEqual(teacherChoices(d),[]);
    assert.equal(projectTeacherView(d,"demo0"),d);
  }
});

test("겸임 관리자는 자기 프로젝트만 작성하고 다른 담당교사의 프로젝트는 읽기만 한다",()=>{
  const demo=practice(), admin=demo({op:"list"},"reviewer");
  const d=demo({op:"apply",project:{type:"service",teacherId:admin.actor.id,title:"내 신청",members:admin.roster.slice(-2)}},"reviewer");
  const before=structuredClone(d);
  assert.deepEqual(teacherChoices(d).map(t=>[t.id,t.own]),[[admin.actor.id,true],["demo0",false]]);
  const mine=projectTeacherView(d,admin.actor.id);
  assert.equal(mine.projects.length,1);
  assert.equal(mine.projects[0].title,"내 신청");
  assert.equal(canAct(mine.projects[0],"savePlan",mine.actor),true);
  assert.equal(mine.actor.reviewer,false);
  const other=projectTeacherView(d,"demo0");
  assert.equal(other.actor.id,admin.actor.id);
  assert.equal(other.viewOnly,true);
  assert.equal(other.projects.length,6);
  for (const p of other.projects)
    for (const op of ["apply","savePlan","submitReport","acceptPlan","review","approve","withdraw"])
      assert.equal(canAct(p,op,other.actor),false);
  assert.equal(projectTeacherView(d,null),d);
  assert.deepEqual(d,before);
});

test("관리자 전용 계정은 담당교사와 같은 ID여도 담당교사로 저장할 수 없다",()=>{
  const d=practice()({op:"list"},"reviewer");
  d.actor={...d.actor,id:"demo0",teacher:false};
  const view=projectTeacherView(d,"demo0");
  assert.equal(view.viewOnly,true);
  assert.equal(canAct(view.projects.find(p=>p.status==="applied"),"apply",view.actor),false);
  assert.equal(projectTeacherView(d,"").projects.length,0);
});

test("담당교사 화면에서도 다른 교사가 지도하는 학생의 중복 일정을 검사한다",()=>{
  const d=practice()({op:"list"},"reviewer");
  const p=d.projects.find(p=>p.status==="planned");
  const mine={...p,id:"me",teacherId:d.actor.id};
  const view=projectTeacherView(d,d.actor.id);
  assert.equal(view.projects.length,0);
  const issues=validateSlots(mine,"plan",d);
  assert.ok(issues.length);
  assert.deepEqual(validateSlots(mine,"plan",view),issues);
});
