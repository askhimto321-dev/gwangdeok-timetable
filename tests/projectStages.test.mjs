import test from "node:test";
import assert from "node:assert/strict";
import { practice } from "../src/projectClient.js";
import { creditLimit, savedCredit, studentStats } from "../src/projectFlow.js";
import { neisSid, projectLedger } from "../src/projectNeis.js";
import { certificateDefaults, certificateHours } from "../src/serviceForms.js";
import { forms, hoursIssue, projectStages, saveOp, stageDone, stageForm, stageGroups } from "../src/projectStages.js";

function setup(){
  const run=practice();
  const find=(type,status)=>run({op:"list"},"reviewer").projects.find(p=>p.type===type && p.status===status);
  return {run,find};
}

test("단계마다 채우는 학교 양식이 정해져 있고 같은 양식의 탭은 한 묶음으로 이어진다",()=>{
  const groups=type=>stageGroups(projectStages(type,true)).map(({form,stages})=>[form && forms[type][form].name,stages.map(s=>s.label)]);
  assert.deepEqual(groups("service"),[[undefined,["프로젝트 신청"]],["계획서",["개요 작성","회차별 활동","확인·제출"]],
    ["운영 보고서",["보고서 입력"]],["실시 확인서",["봉사시간"]],[undefined,["결과 확인"]]]);
  assert.deepEqual(groups("research"),[[undefined,["프로젝트 신청"]],["계획서",["계획서 입력"]],["출석부",["출석 입력"]],
    ["최종 보고서",["보고서 입력"]],[undefined,["생기부 내용"]],[undefined,["결과 확인"]]]);
  assert.ok(!projectStages("research").some(s=>s.part==="hours"));
  assert.equal(projectStages().length,4);
  assert.deepEqual(["report","hours","attendance","final","records"].map(part=>stageForm("actual",part)),
    ["report","certificate","attendance","report",null]);
  assert.deepEqual(["hours","records","report","final"].map(part=>saveOp("actual",part)),
    ["saveCredits","saveRecord","saveReport","saveReport"]);
});

test("일괄로 넣은 봉사시간은 상태를 바꾸지 않고 저장되어 학생 실적과 나이스 자료에 같은 값으로 쓰인다",()=>{
  const {run,find}=setup();
  const before=find("service","approved"), [a,b,c]=before.members.map(m=>m.sid);
  assert.equal(savedCredit(before,a),null);
  assert.equal(stageDone(before,{key:"actual",part:"hours"},{}),false);
  run({op:"saveCredits",project:{...before,title:"바꾸지 않을 제목",credits:{[a]:0,[b]:30,[c]:creditLimit(before,c)}}},"reviewer");
  const after=find("service","approved");
  assert.equal(after.title,before.title);
  assert.equal(after.status,"approved");
  assert.deepEqual([a,b,c].map(sid=>studentStats(after,sid).volunteerMinutes),[0,30,creditLimit(before,c)]);
  assert.equal(stageDone(after,{key:"actual",part:"hours"},{}),true);
  assert.deepEqual(projectLedger([after],2027).map(s=>[neisSid(s),s.total]),[[b,0.5],[c,creditLimit(before,c)/60]]);
});

test("참여한 시간을 넘는 값, 확정 뒤 담당교사의 수정, 학주프의 봉사시간은 저장하지 않는다",()=>{
  const {run,find}=setup();
  const p=find("service","approved"), sid=p.members[0].sid, over=creditLimit(p,sid)+1;
  assert.match(hoursIssue({...p,credits:{[sid]:over}}),new RegExp(sid));
  assert.match(hoursIssue({...p,credits:{[sid]:-1}}),new RegExp(sid));
  assert.equal(hoursIssue({...p,credits:{[sid]:0}}),"");
  assert.throws(()=>run({op:"saveCredits",project:{...p,credits:{[sid]:over}}},"reviewer"));
  assert.throws(()=>run({op:"saveCredits",project:{...p,credits:{[sid]:0}}},"teacher"));
  const research=find("research","approved");
  assert.throws(()=>run({op:"saveCredits",project:{...research,credits:{}}},"reviewer"));
  assert.ok(research.members.every(m=>studentStats(research,m.sid).volunteerMinutes===0));
});

test("확정된 확인서의 인정 시간은 관리자만 창에서 고치고, 저장한 값이 확정 기록과 확인서에 같이 쓰인다",()=>{
  const {run,find}=setup();
  const p=find("service","approved"), sid=p.members[0].sid;
  const teacher={id:p.teacherId,teacher:true}, reviewer={...teacher,reviewer:true}, admin={...reviewer,admin:true};
  assert.deepEqual([teacher,reviewer,admin,{student:true},undefined].map(a=>certificateHours(p,a)),
    ["locked","tab","edit","locked","locked"]);
  assert.equal(certificateHours({...p,status:"reviewed"},teacher),"free");
  const credits={...certificateDefaults(p).options.minutes,[sid]:10};
  run({op:"saveCredits",project:{...p,credits}},"reviewer");
  const after=find("service","approved");
  assert.equal(after.history.at(-1).action,"saveCredits");
  assert.equal(certificateDefaults(after).options.minutes[sid],10);
  assert.equal(studentStats(after,sid).volunteerMinutes,10);
});

test("학주프 생기부 문구는 따로 저장되고 학생 화면의 자료에는 들어가지 않는다",()=>{
  const {run,find}=setup();
  const p=find("research","approved"), [m]=p.members;
  run({op:"saveRecord",project:{...p,result:"바꾸지 않을 결과",records:{[m.sid]:"탐구 과정을 정리함.",99999:"다른 학생"}}},"teacher");
  const after=find("research","approved");
  assert.deepEqual(after.records,{[m.sid]:"탐구 과정을 정리함."});
  assert.equal(after.result,p.result);
  assert.doesNotMatch(JSON.stringify(run({op:"list"},"student")),/탐구 과정을 정리함/);
  assert.throws(()=>run({op:"saveRecord",project:{...find("service","approved"),records:{}}},"teacher"));
});
