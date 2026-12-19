import test from "node:test";
import assert from "node:assert/strict";
import { activeBackupKey, schoolArchiveKey, schoolStorageKey, schoolYearAt, yearSession } from "../src/schoolYear.js";
import { backupExportKeys, backupLabel } from "../src/backupPolicy.js";
import { closeLastYear } from "../netlify/lib/annualClose.mjs";
import { archiveHandler } from "../netlify/functions/school-year.mjs";
import { HttpError } from "../netlify/lib/kdServer.mjs";

const before = new Date("2027-02-28T14:59:59.999Z");
const after = new Date(+before+1);
test("한국 시각 3월 1일 기준으로 연도와 학생 선택을 초기화한다",()=>{
  assert.equal(schoolYearAt(before),2026);
  assert.equal(schoolYearAt(after),2027);
  assert.equal(schoolYearAt(new Date("2028-02-29T14:59:59.999Z")),2027);
  assert.equal(schoolYearAt(new Date("2028-02-29T15:00:00Z")),2028);
  const saved = { selectedStudentSid:"20101", selectedStudentQuery:"검색", studentId:"20101",
    section:"grades", teacherId:"demo", studentWorkspaceTabs:["grades"] };
  assert.deepEqual(yearSession(saved,2026),saved);
  assert.deepEqual(yearSession(saved,2027),{teacherId:"demo",workYear:2027});
});

test("연도별 저장과 공통 설정을 구분하고 이미 연도가 붙은 키는 이중 변환하지 않는다",()=>{
  for (const name of ["kd_roster","kd_tt","kd_enroll","kd_meta","kd_rooms","kd_abbrev_3","kd_teacher_grade_workspaces",
    "kd_minimum_achievement_settings","kd_minimum_achievement_attendance","kd_grade_department_data",
    "kd_grades_semesters","kd_grades_mocks","kd_grades_admission_counseling","kd_grades_admission_favorites",
    "kd_grade_sim_presets_v1:20101","kd_susi_support_plan_v1:20101","kd_stamps__2-sem2-기하"]) {
    assert.equal(schoolStorageKey(name,2026),name);
    const key=schoolStorageKey(name,2027);
    assert.equal(key,"kd_y2027__"+name);
    assert.equal(schoolStorageKey(key,2027),key);
    assert.throws(()=>schoolStorageKey(key,2028));
    assert.ok(schoolArchiveKey(name,2026) && schoolArchiveKey(key,2027),name);
    assert.equal(activeBackupKey(name,2027),false);
    assert.equal(activeBackupKey(key,2026),false);
    assert.match(backupLabel(key),/^2027학년도/);
  }
  const fallback = backupExportKeys(["kd_tt","kd_grade_department_data"], [], [], 2027);
  assert.ok(fallback.includes("kd_y2027__kd_tt") && !fallback.includes("kd_tt"));
  for (const id of ["kd_staff_notices","kd_quick_links_default","kd_handover_v1"]) {
    assert.equal(schoolStorageKey(id,2027),id);
    assert.equal(activeBackupKey(id,2027),true);
    assert.equal(schoolArchiveKey(id,2027),false);
  }
  for (const id of ["kd_volunteer_v1:2027","kd_addplan_v1:2027:1:g2","kd_rec_hr_v1:2027:2-3",
    "kd_rec_events_v1_2027_3","kd_class_placement_v1:2027","kd_rec_sj_v1:2027:1-sem1-국어"]) {
    assert.equal(schoolStorageKey(id,2027),id);
    assert.ok(schoolArchiveKey(id,2027));
    assert.throws(()=>schoolStorageKey(id,2026));
  }
  for (const key of ["kd_y2027__kd_accounts","kd_y2026__kd_tt","kd_y2027__kd_volunteer_v1:2026",
    "kd_y2027__kd_y2027__kd_tt","kd_y2027__kd_tt__chunk__1","kd_y2027__kd_roster/path",
    "kd_y2027__kd_tgw_presence","kd_volunteer_pdf_example","kd_personal_events_u_example"]) {
    assert.equal(backupLabel(key),"");
    assert.equal(schoolArchiveKey(key,2027),false);
    assert.equal(activeBackupKey(key,2027),false);
  }
});

test("정기 보관은 학년 종료 이후에만 실행하고 중복 작업과 실패를 구분한다",async()=>{
  let state, sealed, calls=0;
  const ref={get:async()=>({data:()=>state}),set:async v=>{state=v;}};
  const db={collection:name=>{assert.equal(name,"kd_year_archive_runs");return {doc:id=>{assert.equal(id,"2026");return ref;}};},
    runTransaction:fn=>fn({get:r=>r.get(),set:(r,v)=>r.set(v)})};
  const read=async()=>sealed;
  const seal=async(_db,{year})=>{calls++;assert.equal(year,2026);if(calls===1)throw new Error("보관 실패");return sealed={count:9,year};};
  const run=now=>closeLastYear(db,{now,read,seal});
  assert.deepEqual(await run(before),{skipped:true});
  assert.equal(calls,0);
  await assert.rejects(run(after),/보관 실패/);
  assert.equal(state.state,"failed");
  state={state:"running",at:after.toISOString()};
  assert.deepEqual(await run(new Date(+after+1000)),{skipped:true});
  assert.deepEqual(await run(new Date(+after+21600000)),{count:9,year:2026});
  assert.equal(state.state,"complete");
  assert.deepEqual(await run(new Date(+after+86400000)),{skipped:true});
  assert.equal(calls,2);
});

const request = (body,method="POST")=>new Request("https://example.invalid/api/school-year/archive",{
  method,body:method==="POST"?JSON.stringify({workYear:2027,year:2026,...body}):undefined,
});
const admin=async()=>({kind:"admin",id:"mock"});
test("관리자 인증·서버 학년도·자료 범위가 맞아야 확정본을 읽을 수 있다",async()=>{
  let touched=0;
  const handler=authenticate=>archiveHandler({clock:()=>after,authenticate,store:()=>({db:{}}),
    api:{summary:async()=>({year:2026,count:2}),part:async()=>{touched++;return {chunks:1,data:"e30="};}}});
  for(const [auth,status] of [[async()=>{throw new HttpError(401,"만료");},401],[async()=>({kind:"teacher"}),403]]) {
    assert.equal((await handler(auth)(request({op:"part",key:"kd_roster",index:0}))).status,status);
  }
  const run=handler(admin);
  assert.equal((await run(request({},"GET"))).status,405);
  for (const args of [{year:2027},{workYear:2026},{year:2025},{op:"restore"},{key:"kd_accounts"},{key:"kd_y2027__kd_tt"},{index:-1}]) {
    assert.ok((await run(request({op:"part",key:"kd_tt",index:0,...args}))).status>=400);
  }
  assert.equal(touched,0);
  const data=await run(request({op:"part",key:"kd_tt",index:0}));
  assert.equal(data.headers.get("cache-control"),"no-store");
  assert.equal(touched,1);
  const status=await (await run(request({op:"status"}))).json();
  assert.equal(status.archives[0].state,"complete");
});

test("확인된 구학번·같은 입학연도의 이전 내신만 조회하고 다른 학생 필드는 반환하지 않는다",async()=>{
  const payload={
    kd_roster:{"1-sem2":{"10101":{name:"예시 A"}}},
    kd_grades_semesters:{"2026:1-2":{students:{"10101":{name:"예시 A",subjects:[{subject:"수학",score:0,grade5:2,other:"제외"}]},
      "20101":{name:"다른 학생",subjects:[{subject:"국어",score:100}]}}},"2025:1-2":{students:{"10101":{name:"이전 학생"}}}}
  };
  let currentName="예시 A";
  const raw=k=>Buffer.from(JSON.stringify(payload[k]));
  const run=archiveHandler({clock:()=>after,authenticate:admin,store:()=>({db:{}}),api:{
    list:async()=>Object.keys(payload).map(key=>({key,byteLength:raw(key).length,chunks:1})),
    part:async(_,y,k)=>({data:raw(k).toString("base64"),chunks:1}),
    pair:async(_,year,id)=>id==="20101"?{oldSid:"10101",newSid:id}:null,
    current:async k=>{assert.equal(k,"kd_y2027__kd_roster");return {"2-sem1":{"20101":{name:currentName}}};}
  }});
  const get=sid=>run(request({op:"student",sid}));
  assert.equal((await get("20202")).status,409);
  assert.deepEqual(await (await get("20101")).json(),{ok:true,year:2026,subjects:[
    {term:"1-2",subject:"수학",score:"0",grade:"2",credit:"",achievement:""}
  ]});
  currentName="다른 이름";
  assert.equal((await get("20101")).status,409);
});

test("새 학년도에는 이전 로그인과 함께 연결한 역할을 이어받지 않는다",async()=>{
  const { currentYearSession }=await import("../netlify/lib/session.mjs");
  assert.equal(currentYearSession(null,after),false);
  assert.equal(currentYearSession({},before),true);
  assert.equal(currentYearSession({},after),false);
  assert.equal(currentYearSession({y:2026},after),false);
  assert.equal(currentYearSession({y:2027},before),false);
  assert.equal(currentYearSession({y:2027},after),true);
});

test("수시 대학 비교 목록도 양쪽 학년도의 각 보관 대상이고 학생·교과부장의 개인 일정은 학번 재사용과 분리한다",()=>{
  for (const id of ["20101","staff"]) {
    const name="kd_susi_compare_tray_v1:"+id;
    for(const year of [2026,2027,2028])assert.ok(schoolArchiveKey(schoolStorageKey(name,year),year));
  }
  for(const role of ["student","monitor"]){
    const name="kd_personal_events_u_"+role+"_20101";
    assert.notEqual(schoolStorageKey(name,2026),schoolStorageKey(name,2027));
    assert.ok(!schoolArchiveKey(schoolStorageKey(name,2027),2027));
  }
  const shared="kd_personal_events_u_teacher_mock";
  assert.equal(schoolStorageKey(shared,2026),schoolStorageKey(shared,2027));
});

test("완료 기록이 있는데 마감 목록이 사라지면 재시도 대기로 안내하지 않는다", async()=>{
  const db={collection:()=>({doc:()=>({get:async()=>({data:()=>({state:"complete"})})})})};
  const handler=archiveHandler({clock:()=>after,authenticate:admin,store:()=>({db}),api:{summary:async()=>null}});
  const reply=await handler(request({op:"status"}));
  assert.equal((await reply.json()).archives[0].state,"damaged");
});

test("2028년 검토 기한이 지난 미확정 학년도는 경고를 유지하고 학생 자료를 열지 않는다",async()=>{
  const db={collection:()=>({doc:()=>({get:async()=>({exists:false})})})};
  const api={summary:async(_,year)=>{ assert.equal(year,2027);return {year,integrity:"verified"}; }};
  const handler=archiveHandler({clock:()=>new Date("2028-03-01T00:00:00+09:00"),authenticate:admin,store:()=>({db}),api});
  const data=await (await handler(request({op:"status",workYear:2028}))).json();
  assert.equal(data.archives[0].state,"complete");
  assert.deepEqual(data.archives[1],{year:2026,state:"reviewMissing"});
});

test("보관본 요청을 처리하는 사이 학년도가 바뀌면 마지막 조각도 전송하지 않는다",async()=>{
  const cut=Date.parse("2028-03-01T00:00:00+09:00");
  let time=cut-1;
  const handler=archiveHandler({clock:()=>new Date(time),authenticate:admin,store:()=>({db:{}}),
    api:{part:async()=>{ time=cut; return {data:"e30=",chunks:1}; }}});
  const reply=await handler(request({op:"part",key:"kd_roster",index:0}));
  assert.equal(reply.status,409);
  assert.equal("data" in await reply.json(),false);
});
