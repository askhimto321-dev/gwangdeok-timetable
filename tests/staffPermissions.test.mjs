import test from "node:test";
import assert from "node:assert/strict";
import { accessGrades } from "../src/staffDirectory.js";
import { featureAllowed, toggleFeature, fixedGradeFeature, gradeHeadGrade, headsGrade, managesGradeSubjects } from "../src/staffPermissions.js";

test("역할별 기본값: 반별 성적은 모든 역할 기본 켜짐, 최소성취수준은 교과담임만 꺼짐", () => {
  assert.equal(featureAllowed({ teacherRole: "homeroom", homeroomClass: "3" }, "classGrades"), true);
  assert.equal(featureAllowed({ teacherRole: "gradeHead" }, "classGrades"), true);
  assert.equal(featureAllowed({ teacherRole: "other" }, "classGrades"), true);
  assert.equal(featureAllowed({ teacherRole: "other" }, "minimum"), false);
  assert.equal(featureAllowed({ accountType: "department" }, "classGrades"), true);
  assert.equal(featureAllowed({ teacherRole: "other" }, "gradeCompare"), true);
  assert.equal(featureAllowed(null, "classGrades", { admin: true }), true);
  assert.equal(featureAllowed(null, "classGrades"), false);
});

test("관리자가 켜고 끄면 계정값이 우선, 기본값으로 돌아오면 저장값 지움", () => {
  let t = { id: "baek", teacherRole: "other" };
  t = toggleFeature(t, "classGrades");
  assert.equal(featureAllowed(t, "classGrades"), false);
  assert.deepEqual(t.featureAccess, { classGrades: false });
  t = toggleFeature(t, "classGrades");
  assert.equal(featureAllowed(t, "classGrades"), true);
  assert.deepEqual(t.featureAccess, {});
  const h = toggleFeature({ teacherRole: "homeroom", homeroomClass: "2" }, "minimum");
  assert.equal(featureAllowed(h, "minimum"), false);
});

test("학년부장 성적 기능은 이전 역할의 제한이 있어도 켜지고 원래 설정은 보존된다", () => {
  const keys = ["classGrades", "gradeCompare", "mockAnalysis", "minimum"];
  const featureAccess = Object.freeze(Object.fromEntries(keys.map(key=>[key,false])));
  const head = Object.freeze({ teacherRole:"gradeHead", roleGrade:"2", featureAccess });
  for (const key of keys) {
    assert.equal(fixedGradeFeature(head, key), true);
    assert.equal(featureAllowed(head, key), true);
    assert.equal(toggleFeature(head, key), head);
    assert.equal(featureAllowed({...head, teacherRole:"homeroom"}, key), false);
    assert.equal(featureAllowed({...head, teacherRole:"other"}, key), false);
    assert.equal(featureAllowed({...head, accountType:"department"}, key), false);
  }
  assert.equal(featureAllowed(head, "accounts"), false);
  assert.equal(fixedGradeFeature(head, "admin"), false);
  assert.equal(head.adminPermissions, undefined);
});

test("학년부장 학년은 현재 담당 학년 하나로 고정하고 구형 역할 정보도 읽는다", () => {
  for (const key of ["roleGrade","gradeHeadGrade","homeroomGrade"]) {
    for (const grade of [1,2,3]) {
      const t = {teacherRole:"gradeHead", [key]:grade, gradeAccessGrades:["1","2","3"]};
      assert.equal(gradeHeadGrade(t),String(grade));
      assert.deepEqual(accessGrades(t,"gradeAccessGrades"),[String(grade)]);
      for (const selected of ["1","2","3"]) {
        assert.equal(headsGrade(t,selected),selected===String(grade));
        assert.equal(managesGradeSubjects("gradeHead",t,selected),selected===String(grade));
      }
    }
  }
  const moved = {teacherRole:"gradeHead",roleGrade:1,gradeHeadGrade:2,homeroomGrade:3};
  assert.equal(headsGrade(moved,1), true);
  assert.equal(headsGrade(moved,2), false);
  assert.equal(headsGrade(moved,3), false);
});

test("담당 학년 미지정이나 다른 역할에는 전 과목 편집을 부여하지 않는다", () => {
  for (const grade of [undefined,"",0,4,"2,3","2학년"]) {
    const account = {teacherRole:"gradeHead", roleGrade:grade, gradeAccessGrades:["2"]};
    assert.equal(gradeHeadGrade(account),"");
    assert.deepEqual(accessGrades(account, "gradeAccessGrades"), []);
    assert.equal(managesGradeSubjects("gradeHead",account,"2"), false);
    assert.equal(managesGradeSubjects("gradeHead",account,""), false);
  }
  const head={teacherRole:"gradeHead", roleGrade:2};
  for (const actor of [null,{...head, teacherRole:"homeroom"},{...head, teacherRole:"other"},{...head, accountType:"department"}]) {
    assert.equal(managesGradeSubjects("gradeHead",actor,2), false);
  }
  for (const role of ["monitor","department","teacher"]) {
    assert.equal(managesGradeSubjects(role,head,2), false);
  }
  assert.equal(managesGradeSubjects("admin",head,1), true);
});
