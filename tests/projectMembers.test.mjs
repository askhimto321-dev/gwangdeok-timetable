import test from "node:test";
import assert from "node:assert/strict";
import {projectMembers,memberRole,setMemberRole,toggleMember} from "../src/projectMembers.js";

const members=["10101","10102","10103"].map((sid,i)=>({sid,name:"예시 "+(i+1)}));
const roles=project=>projectMembers(project).map(m=>[m.sid,memberRole(project,m)]);

test("기존 프로젝트의 첫 학생은 대표로 유지하고 부대표는 한 명만 지정하거나 해제한다",()=>{
  assert.deepEqual(roles({members}),[["10101","대표"],["10102","참여"],["10103","참여"]]);
  const p=setMemberRole(members,"10102","10103","부대표");
  assert.deepEqual(roles(p),[["10101","대표"],["10102","참여"],["10103","부대표"]]);
  assert.deepEqual(setMemberRole(members,p.deputySid,"10101","부대표"),p);
  assert.deepEqual(setMemberRole(members,p.deputySid,"99999","대표"),p);
  assert.equal(setMemberRole(members,p.deputySid,"10103","참여").deputySid,"");
});

test("부대표를 대표로 올리면 두 역할을 맞바꾸고 일반 참여자를 올리면 부대표를 유지한다",()=>{
  const swapped=setMemberRole(members,"10103","10103","대표");
  assert.deepEqual(roles(swapped),[["10103","대표"],["10101","부대표"],["10102","참여"]]);
  const newLeader=setMemberRole(members,"10103","10102","대표");
  assert.deepEqual(roles(newLeader),[["10102","대표"],["10101","참여"],["10103","부대표"]]);
  assert.equal(members[0].sid,"10101");
});

test("대표를 제외하면 부대표가 승계하고, 학생을 다시 넣어도 옛 역할은 남지 않는다",()=>{
  const p=toggleMember(members,"10103",members[0]);
  assert.equal(p.deputySid,"");
  assert.deepEqual(roles(p),[["10103","대표"],["10102","참여"]]);
  assert.equal(roles(toggleMember(p.members,p.deputySid,members[0]))[2][1],"참여");
  assert.equal(toggleMember(members,"10103",members[2]).deputySid,"");
  assert.deepEqual(toggleMember([members[0]],"",members[0]),{members:[],deputySid:""});
});

test("2026 임시 명단은 2027 초안에서만 사용하며 정식 명단과 섞지 않는다",()=>{
  const p={year:2027,status:"draft",members:[],previousMembers:members,deputySid:"10103"};
  assert.deepEqual(roles(p),[["10101","대표"],["10102","참여"],["10103","부대표"]]);
  for (const status of ["approved","applied","withdrawn"]) assert.deepEqual(projectMembers({...p,status}),[]);
  assert.deepEqual(projectMembers({...p,year:2028}),[]);
  assert.deepEqual(projectMembers({...p,members:[members[1]]}),[members[1]]);
});
