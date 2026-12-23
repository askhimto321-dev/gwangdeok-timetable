import test from "node:test";
import assert from "node:assert/strict";
import { photo } from "./projectPhotoFixture.mjs";
import { projectsHandler,config } from "../netlify/functions/projects.mjs";

const base = "https://kdtime.netlify.app";
const root = "kd_auth/projects_2027", rows = root+"/projects/";
const roster = "kd_timetable_kv/kd_y2027__kd_roster", calendar = "kd_timetable_kv/kd_y2027__kd_academic_calendar";
const members = [{sid:"10101",name:"예시학생"},{sid:"10102",name:"다른학생"}];
const value = data => ({value:JSON.stringify(data)});
const teacher = {id:"t",name:"담당교사",pw:"비공개"};
const accounts = {
  teacher:[teacher,{id:"u",name:"다른교사"},{id:"v",name:"검토교사",department:"교육과정부"}],
  students:members.map(m=>({id:m.sid,name:m.name,grade:1,entryYear:2027})),
  departments:[{id:"c",name:"교육과정부"},{id:"d",name:"다른 부서"}],
  admin:[{id:"a",name:"관리자"}],
};

function fixture(options={}) {
  const docs = new Map([
    [roster,value({"1-sem1":Object.fromEntries(members.map(m=>[m.sid,m]))})],
    [calendar,value({events:[{date:"2027-04-01",label:"학교 휴업일"}]})],
  ]);
  const writes = [], reads = [];
  const get = async ref=>{
    reads.push(ref.path);
    if (ref.query) return {docs:[...docs.keys()].filter(k=>k.startsWith(rows)).map(k=>{
      const data=structuredClone(docs.get(k));
      return {id:k.slice(rows.length),data:()=>structuredClone(data)};
    })};
    const data=structuredClone(docs.get(ref.path));
    return {exists:docs.has(ref.path),updateTime:data?.revision,data:()=>structuredClone(data)};
  };
  function collection(path) {
    return {path,query:true,doc:id=>({path:path+"/"+id,get:()=>get({path:path+"/"+id}),
      collection:name=>collection(path+"/"+id+"/"+name)})};
  }
  let wait = Promise.resolve();
  const db = {
    collection,
    runTransaction:async fn=>{
      const run = wait.then(async ()=>{
        const changes = [];
        const set=(ref,v)=>changes.push([ref.path,structuredClone(v)]);
        const result = await fn({get,set,
          create(ref,v){
            if(docs.has(ref.path)) throw Object.assign(new Error("created"),{code:6});
            set(ref,v);
          },
          update(ref,v,{lastUpdateTime}){
            if(!docs.has(ref.path)||docs.get(ref.path).revision!==lastUpdateTime)
              throw Object.assign(new Error("changed"),{code:9});
            set(ref,{...docs.get(ref.path),...v});
          },
          delete:ref=>changes.push([ref.path,null])});
        for (const [path,data] of changes) { writes.push(path); if(data===null) docs.delete(path); else docs.set(path,data); }
        return result;
      });
      wait = run.catch(()=>{});
      return run;
    },
  };
  const f = {docs,reads,writes,accounts:structuredClone(accounts),at:"2027-04-02T00:00:00Z"};
  const handler = projectsHandler({
    authenticate:async token=>{
      const [kind,id] = token.split("/");
      return {kind,id,accounts:f.accounts,entry:f.accounts[kind]?.find(r=>r.id===id)};
    },
    clock:()=>new Date(f.at),store:()=>({db}),...options,
  });
  f.call=async (body={},session="teacher/t",origin=base)=>{
    const res=await handler(new Request(base+config.path,{method:"POST",headers:{"content-type":"application/json",origin},
      body:JSON.stringify({op:"list",session,workYear:2027,...body})}));
    assert.equal(res.headers.get("cache-control"),"no-store");
    const answer = await res.json();
    assert.equal(answer.ok,res.ok);
    return {status:res.status,...answer};
  };
  return f;
}

test("2026학년도·다른 학년도·미인증·다른 사이트에서는 저장소를 열지 않는다",async()=>{
  const f=fixture();
  assert.equal(config.path,"/api/projects");
  f.at="2027-02-28T14:59:59Z";
  for (const workYear of [2026,2027]) assert.equal((await f.call({workYear})).status,409);
  f.at="2027-02-28T15:00:00Z";
  assert.equal((await f.call({workYear:2026})).status,409);
  assert.equal((await f.call({session:null})).status,401);
  assert.equal((await f.call({},"teacher/t","https://example.invalid")).status,403);
  for (const token of ["departments/d","classView/c","teacher/other","monitors/10101"])
    assert.equal((await f.call({reviewer:true},token)).status,403);
  assert.deepEqual(f.reads,[]);
  assert.deepEqual(f.writes,[]);
});

test("교사와 교육과정부의 권한을 인증된 계정으로 확정하고 학년도별 명단과 일정을 읽는다",async()=>{
  const f=fixture();
  const result=await f.call({actor:{reviewer:true},roster:[],events:[]});
  assert.equal(result.status,200);
  assert.equal(result.actor.reviewer,false);
  assert.equal(result.actor.teacher,true);
  assert.deepEqual(result.roster,members);
  assert.equal((await f.call({},"admin/a")).actor.admin,true);
  assert.equal((await f.call({},"departments/c")).actor.admin,false);
  assert.equal(result.events[0].date,"2027-04-01");
  assert.doesNotMatch(JSON.stringify(result),/비공개/);
  for (const token of ["departments/c","teacher/v","admin/a"])
    assert.equal((await f.call({},token)).actor.reviewer,true);
  assert.ok(f.reads.includes(roster) && f.reads.includes(calendar));
  assert.ok(f.reads.every(k=>[roster,calendar,root,rows.slice(0,-1)].includes(k)));
  assert.deepEqual(f.writes,[]);
});

test("학생 조회는 현재 입학년도와 실제 명단을 대조하며 다른 학생이나 계정 정보를 반환하지 않는다",async()=>{
  const f=fixture();
  const student="students/10101";
  const result=await f.call({sid:"10102",actor:{id:"a",reviewer:true}},student);
  assert.equal(result.status,200);
  assert.equal(result.actor.sid,"10101");
  assert.equal(result.actor.reviewer,false);
  assert.doesNotMatch(JSON.stringify(result),/10102|다른학생|비공개/);
  for (const bad of [{name:"오류"},{class:2},{number:2},{entryYear:2026}]) {
    f.accounts.students[0]={...accounts.students[0],...bad};
    assert.equal((await f.call({},student)).status,403);
  }
  f.accounts.students=[accounts.students[0],accounts.students[0]];
  assert.equal((await f.call({},student)).status,403);
  assert.deepEqual(f.writes,[]);
});

test("학기별 명단 충돌, 손상된 저장 문서와 서버 예외는 덮어쓰지 않고 원문도 노출하지 않는다",async()=>{
  const f=fixture();
  const initial = f.docs.get(roster);
  f.docs.set(roster,value({"1-sem1":{"10101":members[0],"10102":members[1],"10000":{name:"오류"}},
    "1-sem2":{"10101":{name:"비공개"}}}));
  const checked=await f.call();
  assert.deepEqual(checked.roster,[members[1]]);
  assert.equal(checked.rosterExcluded,2);
  assert.doesNotMatch(JSON.stringify(checked),/비공개/);
  assert.equal((await f.call({},"students/10101")).status,403);
  assert.equal((await f.call({},"students/10102")).status,200);
  f.docs.set(roster,{...initial,sha256:"00"});
  assert.equal((await f.call()).status,503);
  f.docs.set(roster,initial);
  f.docs.set(rows+"old",{value:"비공개"});
  assert.equal((await f.call()).status,409);
  f.docs.set(root,{year:2027,revision:1,count:1,rulesRevision:0});
  const result=await f.call();
  assert.equal(result.status,503);
  assert.doesNotMatch(JSON.stringify(result),/비공개/);
  assert.deepEqual(f.writes,[]);
});

test("신청은 서버가 발급한 번호로 저장하고 담당교사의 동시 변경은 한 번만 반영한다",async()=>{
  const f=fixture();
  const project={year:2027,type:"service",title:"가상 환경 프로젝트",teacherId:"t",members};
  const added=await f.call({op:"apply",project});
  assert.equal(added.status,200);
  const p=added.projects[0];
  assert.ok(p.id && p.id===added.savedId);
  assert.deepEqual(f.writes,[rows+p.id,root]);
  const body={op:"savePlan",project:{...p,purpose:"환경을 조사합니다."}};
  const results=await Promise.all([f.call(body),f.call(body)]);
  assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);
  assert.equal(f.docs.get(root).revision,2);
  assert.equal(JSON.parse(f.docs.get(rows+p.id).value).revision,2);
  assert.equal((await f.call({},"teacher/u")).projects.length,0);
  assert.equal((await f.call({},"departments/c")).projects.length,1);
  const student=await f.call({},"students/10101");
  assert.doesNotMatch(JSON.stringify(student),/다른학생|10102|비공개/);
  assert.ok(f.writes.every(k=>k.startsWith(root)));
});

test("검사 일정은 검토자가 등록하고 중첩 시간표 저장과 낡은 변경 거부를 함께 확인한다",async()=>{
  const f=fixture();
  const reviewer="departments/c";
  const {rules,rulesRevision}=await f.call({},reviewer);
  const body={op:"rules",rules,rulesRevision};
  assert.equal((await f.call(body)).ok,false);
  assert.equal((await f.call(body,reviewer)).ok,true);
  assert.equal((await f.call(body,reviewer)).ok,false);
  assert.deepEqual(f.writes,[root]);
  const updated=await f.call({},reviewer);
  assert.equal(updated.rulesRevision,rulesRevision+1);
  assert.deepEqual(updated.rules,{reviewerIds:[],...rules});
});

test("분할 명단은 모든 조각을 확인하고 누락된 경우 프로젝트를 저장하지 않는다",async()=>{
  const f=fixture();
  const bytes=Buffer.from(f.docs.get(roster).value);
  const meta={chunked:true,chunks:2,batchId:"sample",encoding:"base64-utf8",byteLength:bytes.length};
  f.docs.set(roster,meta);
  const part=roster+"__chunk__sample__000";
  const middle=Math.floor(bytes.length/2);
  f.docs.set(part+"0",{index:0,data:bytes.subarray(0,middle).toString("base64")});
  f.docs.set(part+"1",{index:1,data:bytes.subarray(middle).toString("base64")});
  assert.deepEqual((await f.call()).roster,members);
  f.docs.delete(part+"0");
  assert.equal((await f.call({op:"apply"})).status,503);
  assert.deepEqual(f.writes,[]);
});

test("계정 조회 도중 학년도가 변경되면 저장소를 열지 않는다",async()=>{
  const f=fixture({authenticate:async()=>{
    f.at="2028-02-29T15:00:00Z";
    return {kind:"teacher",id:"t",accounts};
  }});
  assert.equal((await f.call()).status,409);
  assert.deepEqual(f.reads,[]);
  assert.deepEqual(f.writes,[]);
});

test("담당교사 신청부터 검토·확정까지 저장하고 학생에게는 출석한 회차와 인정 시간만 보여준다",async()=>{
  const f=fixture();
  const department="departments/c", user="teacher/t", other="teacher/u", student="students/10101";
  const data={year:2027,type:"service",title:"예시 주제",teacherId:"t",members};
  const attempt=async (op,project,session,note="")=>f.call({op,project,note},session);
  assert.equal((await attempt("apply",data,other)).ok,false);
  assert.equal((await attempt("apply",data,student)).ok,false);
  const start=await attempt("apply",data,user);
  let p=start.projects[0];
  const slot={date:"2027-03-29",start:"16:30",end:"17:30",place:"도서관",content:"표지 정리",absent:[]};
  const plan={planArea:"이웃돕기활동",purpose:"사례 조사",method:"함께 기록",expected:"홍보",plan:[slot,{...slot,date:"2027-03-30"}]};
  const advance=async (op,session,patch={},note="")=>{
    const r=await attempt(op,{...p,...patch},session,note);
    assert.equal(r.ok,true,r.error);
    const saved=JSON.parse(f.docs.get(rows+p.id).value);
    assert.deepEqual(saved,r.projects.find(q=>q.id===p.id));
    p=saved;
  };
  await advance("submitPlan",user,plan);
  assert.equal((await attempt("acceptPlan",p,user)).ok,false);
  await advance("acceptPlan",department);
  const actual=[slot,{...slot,date:"2027-03-30",absent:["10101"]}];
  await advance("submitReport",user,{reportArea:"이웃돕기활동",result:"공유",reflection:"배운 점",actual,observations:{"10101":"비공개 평가"}});
  assert.equal((await f.call({},student)).projects[0].volunteerMinutes,0);
  assert.equal((await attempt("review",p,other)).ok,false);
  await advance("review",department,{},"평가 검토");
  const savedRoster=f.docs.get(roster);
  f.docs.set(roster,value({"1-sem1":{"10101":{name:"변경됨"},"10102":members[1]}}));
  assert.equal((await attempt("approve",p,department)).ok,false);
  f.docs.set(roster,savedRoster);
  await advance("approve","admin/a",{members:[],actual:[]});
  assert.equal(p.status,"approved");
  assert.deepEqual(p.members,members);
  assert.deepEqual(p.actual,actual);
  assert.equal(p.observations["10101"],"비공개 평가");
  assert.deepEqual(p.history.map(h=>h.action),["apply","submitPlan","acceptPlan","submitReport","review","approve"]);
  assert.equal(p.history[4].note,"평가 검토");
  assert.equal(p.history[4].by,"교육과정부");
  assert.equal((await f.call({},other)).projects.length,0);
  const personal=await f.call({},student);
  assert.equal(personal.projects[0].volunteerMinutes,60);
  assert.equal(personal.projects[0].actual.length,1);
  assert.equal((await f.call({},"students/10102")).projects[0].volunteerMinutes,120);
  assert.doesNotMatch(JSON.stringify(personal),/비공개|다른학생|10102|평가 검토|표지 정리|history|observations|roster|rules/);
});

test("관리자만 교사에게 검토 권한을 부여하며 회수 후 즉시 조회 범위를 제한한다",async()=>{
  const f=fixture(), admin="admin/a", dept="departments/c", teacher="teacher/u";
  const {rules}=await f.call({},admin);
  const change=(reviewerIds,rulesRevision,session)=>f.call({op:"rules",rules:{...rules,reviewerIds},rulesRevision},session);
  assert.equal((await change(["u"],0,dept)).ok,false);
  assert.equal((await change(["u"],0,admin)).ok,true);
  assert.equal((await f.call({},teacher)).actor.reviewer,true);
  assert.equal((await change(["u","t"],1,teacher)).ok,false);
  assert.equal((await change([],1,admin)).ok,true);
  assert.equal((await f.call({},teacher)).actor.reviewer,false);
});

test("학생 역할도 함께 인증한 교과부장은 같은 학번으로만 본인 내역을 조회한다",async()=>{
  const role=id=>fixture({authenticate:async()=>({kind:"monitors",id:"10101",accounts,
    extras:id ? [{kind:"students",id}] : []})});
  assert.equal((await role("").call()).status,403);
  assert.equal((await role("10102").call()).status,403);
  const own=await role("10101").call();
  assert.equal(own.actor.sid,"10101");
  assert.equal(own.actor.student,true);
  assert.equal(own.teachers,undefined);
});

const preparation = {workYear:2026,prepareYear:2027};
const early = "2026-12-19T12:00:00Z";
const newYear = "2027-02-28T15:00:00Z";
const draftProject = {year:2027,title:"새 학년도 연구",type:"research",teacherId:"t",members:[]};
const draftPlan = {planArea:"이웃돕기활동",purpose:"관찰",method:"측정",expected:"질문 도출",plan:[
  {date:"2027-04-06",start:"16:30",end:"17:30",place:"도서관",content:"자료 정리"},
]};
test("준비 화면은 명시적인 2027 요청과 현재 로그인한 같은 아이디의 관리자 권한을 모두 요구한다",async()=>{
  const f=fixture();
  f.at=early;
  const admin="admin/a";
  for (const body of [{workYear:2026},{...preparation,prepareYear:2026},{...preparation,prepareYear:2028},
    {...preparation,prepareYear:"2027"},{...preparation,prepareYear:null},{...preparation,workYear:2027}])
    assert.equal((await f.call(body,admin)).status,409);
  for (const role of ["teacher/t","teacher/v","students/10101","departments/c","monitors/10101"])
    assert.equal((await f.call({...preparation,actor:{admin:true},admin:true,op:"apply",project:draftProject},role)).status,403);
  assert.equal((await f.call({...preparation,session:""})).status,401);
  f.at=newYear;
  assert.equal((await f.call(preparation,admin)).status,409);
  assert.equal((await f.call({prepareYear:2027},admin)).status,409);
  assert.deepEqual(f.reads,[]);
  assert.deepEqual(f.writes,[]);
  const other=fixture({authenticate:async()=>({kind:"teacher",id:"t",accounts,extras:[{kind:"admin",id:"a"}]})});
  other.at=early;
  assert.equal((await other.call(preparation)).status,403);
  assert.deepEqual(other.reads,[]);
});

test("관리자 겸임 교사의 현재 권한을 반영하며 2027년 준비 도중 학년도가 바뀌면 저장하지 않는다",async()=>{
  const {withImplied}=await import("../netlify/lib/session.mjs");
  const f=fixture({authenticate:async()=>({kind:"teacher",id:"t",accounts:f.accounts,
    extras:withImplied("teacher","t",[],f.accounts)})});
  f.at=early;
  f.accounts.teacher[0].adminPermissions=[];
  const data=await f.call(preparation);
  assert.equal(data.status,200);
  assert.equal(data.prepare,true);
  assert.equal(data.year,2027);
  assert.equal(data.actor.admin,true);
  assert.equal(data.actor.teacher,true);
  assert.deepEqual(data.teachers[0],{id:"t",name:teacher.name});
  assert.ok(f.reads.every(k=>[roster,calendar,root,rows.slice(0,-1)].includes(k)));
  delete f.accounts.teacher[0].adminPermissions;
  assert.equal((await f.call({...preparation,op:"apply",project:draftProject})).status,403);
  assert.deepEqual(f.writes,[]);
  const boundary=fixture({authenticate:async()=>{
    boundary.at=newYear;
    return {kind:"admin",id:"a",accounts};
  }});
  boundary.at=early;
  assert.equal((await boundary.call(preparation)).status,409);
  assert.deepEqual(boundary.reads,[]);
  assert.deepEqual(boundary.writes,[]);
});

test("2027 명단이 없어도 초안을 저장·재조회하고 개시 후 명단을 등록해 같은 계획을 이어 쓴다",async()=>{
  const f=fixture();
  f.at=early;
  const official=f.docs.get(roster);
  f.docs.delete(roster);
  f.docs.delete(calendar);
  f.docs.set("kd_timetable_kv/kd_roster",official);
  const run=(op="list",project)=>f.call({...preparation,op,project},"admin/a");
  const empty=await run();
  assert.deepEqual(empty.roster,[]);
  assert.deepEqual(empty.events,[]);
  for (const patch of [{teacherId:""},{teacherId:"x"},{year:2026},{members},{title:"  "}])
    assert.equal((await run("apply",{...draftProject,...patch})).status,409);
  assert.deepEqual(f.writes,[]);
  const added=await run("apply",draftProject);
  const p=added.projects[0];
  assert.equal(p.status,"draft");
  assert.equal(p.year,2027);
  assert.equal((await run("savePlan",{...p,...draftPlan})).status,200);
  const saved=(await run()).projects[0];
  assert.equal(saved.status,"draft");
  assert.equal(saved.purpose,draftPlan.purpose);
  assert.deepEqual(saved.members,[]);
  assert.deepEqual(JSON.parse(f.docs.get(rows+p.id).value),saved);
  assert.deepEqual(f.writes,[rows+p.id,root,rows+p.id,root]);
  assert.ok(f.reads.every(k=>[roster,calendar,root,rows.slice(0,-1)].includes(k)));
  for (const op of ["submitPlan","acceptPlan","submitReport","approve"]) {
    assert.equal((await run(op,{...saved,members})).status,409);
  }
  f.at=newYear;
  f.docs.set(roster,official);
  assert.equal((await run()).status,409);
  const current=await f.call();
  assert.equal(current.prepare,false);
  assert.deepEqual(current.projects[0],saved);
  assert.deepEqual((await f.call({},"students/10101")).projects,[]);
  assert.equal((await f.call({op:"apply",project:draftProject},"admin/a")).status,409);
  assert.equal((await f.call({op:"apply",project:{...saved,members:[{sid:"10101",name:"다른이름"}]}})).status,409);
  assert.equal((await f.call({op:"submitPlan",project:{...saved,members}})).status,409);
  const ready=(await f.call({op:"apply",project:{...saved,members}})).projects[0];
  assert.equal(ready.id,p.id);
  assert.equal(ready.status,"applied");
  assert.deepEqual(ready.members,members);
  assert.deepEqual(ready.plan,saved.plan);
  assert.equal((await f.call({op:"submitPlan",project:ready})).projects[0].status,"planSubmitted");
  assert.ok(f.writes.every(path=>path===root || path===rows+p.id));
});

test("준비 화면에서 검증된 명단으로 계획 검토까지 이어가되 미래 실적은 제출할 수 없다",async()=>{
  const f=fixture();
  f.at=early;
  const run=(op,project)=>f.call({...preparation,op,project},"admin/a");
  const draft=(await run("apply",draftProject)).projects[0];
  const saved=(await run("savePlan",{...draft,...draftPlan})).projects[0];
  assert.equal((await run("apply",{...saved,members:[{sid:"10101",name:"잘못된이름"}]})).status,409);
  const filled=(await run("apply",{...saved,members})).projects[0];
  assert.equal(filled.status,"applied");
  assert.deepEqual(filled.plan,saved.plan);
  const submitted=(await run("submitPlan",filled)).projects[0];
  const plan=(await run("acceptPlan",submitted)).projects[0];
  assert.equal(plan.status,"planned");
  assert.equal((await run("submitReport",{...plan,result:"결과",reflection:"성찰",actual:plan.plan})).status,409);
  assert.deepEqual((await run("list")).projects[0],plan);
  assert.ok(f.writes.every(path=>path===root || path===rows+plan.id));
});

const oldRoster = "kd_timetable_kv/kd_roster";
const provisional = {...draftProject,previousMembers:members,deputySid:members[1].sid};

test("2026 명단은 준비 화면에서 관리자가 요청할 때만 읽고 이름과 학번만 반환한다",async()=>{
  const f=fixture();
  f.at=early;
  f.docs.set(oldRoster,value({
    "1-sem1":{"10101":{...members[0],memo:"비공개"},"10102":members[1]},
    "1-sem2":{"10102":{name:"다른이름"}},
  }));
  const forged={actor:{admin:true},admin:true,previousRoster:members};
  for (const session of ["teacher/t","teacher/v","departments/c","students/10101"]) {
    for (const op of ["previousRoster","apply"])
      assert.equal((await f.call({...preparation,...forged,op,project:provisional},session)).status,403);
  }
  assert.deepEqual(f.reads,[]);
  const initial=await f.call({...preparation,...forged},"admin/a");
  assert.deepEqual(initial.roster,members);
  assert.equal(initial.previousRoster,undefined);
  assert.ok(!f.reads.includes(oldRoster));
  f.reads.length=0;
  const response=await f.call({...preparation,op:"previousRoster"},"admin/a");
  assert.equal(response.status,200);
  assert.equal(response.rosterYear,2026);
  assert.equal(response.year,2027);
  assert.deepEqual(response.roster,[members[0]]);
  assert.equal(response.rosterExcluded,1);
  assert.doesNotMatch(JSON.stringify(response),/비공개|다른이름/);
  assert.deepEqual(f.reads,[oldRoster]);
  f.at=newYear;
  assert.equal((await f.call({op:"previousRoster"},"admin/a")).status,403);
  assert.equal((await f.call({...preparation,op:"previousRoster"},"admin/a")).status,409);
  assert.equal((await f.call({op:"apply",project:provisional,...forged},"admin/a")).status,403);
  assert.deepEqual(f.reads,[oldRoster]);
  assert.deepEqual(f.writes,[]);
});

test("준비 명단 저장 시 2026 원본을 재확인하고 명단 혼합·중복·잘못된 부대표를 거절한다",async()=>{
  const f=fixture();
  f.at=early;
  const original=f.docs.get(roster);
  f.docs.set(oldRoster,original);
  const save=project=>f.call({...preparation,op:"apply",project,previousRoster:members},"admin/a");
  const loaded=await f.call({...preparation,op:"previousRoster"},"admin/a");
  f.docs.set(oldRoster,value({"1-sem1":{"10101":members[0],"10102":{name:"변경된이름"}}}));
  assert.equal((await save({...provisional,previousMembers:loaded.roster})).status,409);
  f.docs.set(oldRoster,original);
  for(const patch of [{members},{previousMembers:[members[0],members[0]]},{previousMembers:{}},
    {deputySid:"10101"},{deputySid:"10103"},{deputySid:10102}])
    assert.equal((await save({...provisional,...patch})).status,409);
  assert.deepEqual(f.writes,[]);
  const p=(await save({...provisional,previousMembers:members.map(m=>({...m,role:"대표"}))})).projects[0];
  assert.equal(p.status,"draft");
  assert.deepEqual(p.previousMembers,members);
  assert.deepEqual(p.members,[]);
  assert.equal(p.deputySid,"10102");
  assert.equal((await save({...provisional,title:"새학년도연구"})).status,409);
  assert.deepEqual(f.writes,[rows+p.id,root]);
  assert.equal(f.docs.get(oldRoster),original);
});

test("학번·이름이 양 학년도에 동일해도 준비 명단과 부대표는 명시적으로 전환하기 전까지 학생에게 연결되지 않는다",async()=>{
  const f=fixture();
  f.at=early;
  f.docs.set(oldRoster,f.docs.get(roster));
  const draft=(await f.call({...preparation,op:"apply",project:provisional},"admin/a")).projects[0];
  f.reads.length=0;
  const saved=(await f.call({...preparation,op:"savePlan",project:{...draft,...draftPlan}},"admin/a")).projects[0];
  f.at=newYear;
  assert.deepEqual((await f.call()).projects,[saved]);
  assert.deepEqual((await f.call({},"teacher/u")).projects,[]);
  for(const m of members) assert.deepEqual((await f.call({},"students/"+m.sid)).projects,[]);
  const resaved=(await f.call({op:"savePlan",project:{...saved,previousMembers:[],members,deputySid:"",purpose:"추가 관찰"}})).projects[0];
  assert.equal(resaved.purpose,"추가 관찰");
  assert.deepEqual(resaved.previousMembers,members);
  assert.deepEqual(resaved.members,[]);
  assert.equal(resaved.deputySid,"10102");
  assert.equal(resaved.status,"draft");
  const project={...resaved,previousMembers:[],members};
  delete project.deputySid;
  assert.equal((await f.call({op:"submitPlan",project,confirmNewRoster:true})).status,409);
  assert.equal((await f.call({op:"apply",project:{...project,confirmNewRoster:true}})).status,409);
  assert.equal((await f.call({op:"apply",project,confirmNewRoster:"true"})).status,409);
  assert.equal((await f.call({op:"apply",project:{...project,members:[{sid:"10101",name:"다른이름"}]},confirmNewRoster:true})).status,409);
  assert.deepEqual((await f.call()).projects,[resaved]);
  const current=(await f.call({op:"apply",project,confirmNewRoster:true})).projects[0];
  assert.equal(current.id,draft.id);
  assert.equal(current.status,"applied");
  assert.deepEqual(current.members,members);
  assert.equal(current.previousMembers,undefined);
  assert.equal(current.deputySid,undefined);
  assert.deepEqual(current.plan,saved.plan);
  assert.equal((await f.call({op:"submitPlan",project:current})).projects[0].status,"planSubmitted");
  assert.ok(!f.reads.includes(oldRoster));
  assert.ok(f.writes.every(k=>k===root || k===rows+draft.id));
});

test("대표와 부대표를 교체·해제하고 각 학생에게 자신의 역할만 표시하며 보고서 작성 뒤 변경을 막는다",async()=>{
  const f=fixture();
  const run=(op,project,session="teacher/t")=>f.call({op,project,note:"계획 보완"},session);
  const initial={...draftProject,members};
  for(const deputySid of ["10101","10103",10102])
    assert.equal((await run("apply",{...initial,deputySid})).status,409);
  const created=(await run("apply",{...initial,deputySid:"10102"})).projects[0];
  assert.equal((await run("apply",{...created,members:[members[0]]})).status,409);
  const cleared=(await run("apply",{...created,deputySid:""})).projects[0];
  assert.equal(cleared.deputySid,undefined);
  const swapped=(await run("apply",{...cleared,members:[...members].reverse(),deputySid:"10101"})).projects[0];
  for (const [m,other,role] of [[members[0],members[1],"부대표"],[members[1],members[0],"대표"]]) {
    const own=await f.call({},"students/"+m.sid);
    assert.equal(own.projects[0].role,role);
    assert.doesNotMatch(JSON.stringify(own),new RegExp("deputySid|"+other.sid+"|"+other.name));
  }
  const submitted=(await run("submitPlan",{...swapped,...draftPlan,deputySid:""})).projects[0];
  assert.equal(submitted.deputySid,"10101");
  const approved=(await run("acceptPlan",submitted,"teacher/v")).projects[0];
  f.at="2027-05-01T00:00:00Z";
  const report=(await run("saveReport",{...approved,result:"조사 결과",actual:approved.plan})).projects[0];
  const returned=(await run("returnPlan",report,"teacher/v")).projects[0];
  assert.equal(returned.status,"planReturned");
  assert.equal((await run("apply",{...returned,deputySid:""})).status,409);
  assert.deepEqual((await f.call()).projects,[returned]);
});

const photoQuery=p=>({op:"photos",id:p.id,revision:p.revision});
async function reportReady(type="service") {
  const f=fixture();
  const first=(await f.call({op:"apply",project:{...draftProject,type,members}})).projects[0];
  const plan=(await f.call({op:"submitPlan",project:{...first,...draftPlan}})).projects[0];
  const p=(await f.call({op:"acceptPlan",project:plan},"teacher/v")).projects[0];
  f.at="2027-05-01T00:00:00Z";
  f.reads.length=f.writes.length=0;
  return {f,p,path:root+"/photos/"+p.id};
}

test("보고서와 사진을 함께 저장하고 본인·검토자만 현재 버전으로 사진 한 묶음을 읽는다",async()=>{
  const {f,p,path}=await reportReady();
  const photos=[photo(8,5,"가상 안내서 시안"),photo(4,6,"가상 서가 배치도")];
  const saved=await f.call({op:"saveReport",project:{...p,photos,photoCount:77,photoRevision:99}});
  const draft=saved.projects[0];
  assert.equal(draft.photoCount,2);
  assert.equal(draft.photoRevision,draft.revision);
  assert.deepEqual(f.writes,[path,rows+p.id,root]);
  assert.equal(JSON.parse(f.docs.get(rows+p.id).value).photos,undefined);
  assert.doesNotMatch(JSON.stringify(saved),/가상 안내서|data:image/);
  const q=photoQuery(draft);
  f.reads.length=0;
  for (const session of ["teacher/t","admin/a","teacher/u","students/10101"]) {
    const listed=await f.call({},session);
    assert.doesNotMatch(JSON.stringify(listed),/가상 안내서|data:image/);
    if (session==="students/10101") assert.equal(listed.projects[0].photoCount,undefined);
  }
  for (const session of ["teacher/u","students/10101"])
    assert.equal((await f.call({...q,actor:{admin:true},reviewer:true},session)).status,403);
  assert.equal((await f.call({...q,id:"../wrong"})).status,403);
  assert.equal((await f.call({...q,workYear:2026})).status,409);
  assert.equal((await f.call(photoQuery(p))).status,409);
  assert.ok(!f.reads.includes(path));
  for (const session of ["teacher/t","admin/a","teacher/v","departments/c"]) {
    const result=await f.call(q,session);
    assert.equal(result.id,p.id);
    assert.equal(result.revision,draft.revision);
    assert.equal(result.year,2027);
    assert.equal(result.prepare,false);
    assert.deepEqual(result.photos,photos);
    assert.equal(result.projects,undefined);
  }
  const {rules}=await f.call({},"admin/a");
  const change=(reviewerIds,rulesRevision)=>f.call({op:"rules",rulesRevision,rules:{...rules,reviewerIds}},"admin/a");
  assert.ok((await change(["u"],0)).ok);
  assert.ok((await f.call(q,"teacher/u")).actor.reviewer);
  assert.ok((await change([],1)).ok);
  assert.equal((await f.call(q,"teacher/u")).status,403);
});

test("사진이 있는 학주프의 구버전 저장·제출·확정은 첨부를 보존하며 학생에게 공개하지 않는다",async()=>{
  const {f,p,path}=await reportReady("research");
  const photos=[photo(7,6,"가상 실험 준비")];
  const draft=(await f.call({op:"saveReport",project:{...p,photos}})).projects[0];
  const next=(await f.call({op:"saveReport",project:{...draft,photoCount:0,result:"활동 결과"}})).projects[0];
  assert.equal(next.photoCount,1);
  const done=(await f.call({op:"submitReport",project:{...next,actual:p.plan,reflection:Array.from({length:300},(_,i)=>"긴 소감문 "+i).join(" ")}})).projects[0];
  const reviewed=(await f.call({op:"review",project:{...done,photos:[]}},"teacher/v")).projects[0];
  const approved=(await f.call({op:"approve",project:{...reviewed,photos:[]}},"admin/a")).projects[0];
  assert.equal(approved.status,"approved");
  assert.deepEqual((await f.call(photoQuery(approved))).photos,photos);
  assert.equal(f.writes.filter(v=>v===path).length,1);
  assert.equal((await f.call({op:"saveReport",project:{...approved,photos:[]}})).status,409);
  const student=await f.call({},"students/10101");
  assert.equal(student.projects[0].status,"approved");
  assert.doesNotMatch(JSON.stringify(student),/photo|가상 실험|data:image/);
});

test("사진만 있는 초안도 참여자 변경을 막으며 사진 교체·제거는 최신 버전에만 반영한다",async()=>{
  const {f,p,path}=await reportReady();
  const photos=[photo(5,6,"가상 활동 기록")];
  const write=(project,photos)=>f.call({op:"saveReport",project:{...project,photos}});
  const draft=(await write(p,photos)).projects[0];
  const changed=[photo(6,5,"가상 수정 기록")];
  const results=await Promise.all([write(draft,changed),write(draft,[])]);
  assert.deepEqual(results.map(r=>r.status),[200,409]);
  const current=results[0].projects[0];
  assert.deepEqual((await f.call(photoQuery(current))).photos,changed);
  const returned=(await f.call({op:"returnPlan",project:current,note:"일정 교정"},"teacher/v")).projects[0];
  assert.equal((await f.call({op:"apply",project:{...returned,members:members.slice(1)}})).status,409);
  const submitted=(await f.call({op:"submitPlan",project:returned})).projects[0];
  const again=(await f.call({op:"acceptPlan",project:submitted},"teacher/v")).projects[0];
  const cleared=(await write(again,[])).projects[0];
  assert.equal(cleared.photoCount,0);
  assert.equal(f.docs.has(path),false);
  assert.deepEqual((await f.call(photoQuery(cleared))).photos,[]);
});

test("잘못된 첨부와 유실된 사진은 보고서나 첨부를 덮어쓰거나 내용을 응답하지 않는다",async()=>{
  const {f,p,path}=await reportReady();
  const item=photo(6,8,"공개 금지 가상 자료"), photos=[item];
  const write=(project,photos)=>f.call({op:"saveReport",project:{...project,photos}});
  for(const bad of [null,[{...item,width:3}],[{...item,dataUrl:"data:image/jpeg;base64,AAAA"}],Array(7).fill(item)]) {
    const reply=await write(p,bad);
    assert.equal(reply.status,409);
    assert.doesNotMatch(JSON.stringify(reply),/data:image|공개 금지/);
  }
  assert.deepEqual(f.writes,[]);
  const draft=(await write(p,photos)).projects[0];
  const original=JSON.parse(f.docs.get(path).value);
  f.writes.length=0;
  for (const broken of [null,{...original,year:2026},{...original,revision:0},{...original,id:"b"},{...original,photos:[]}]) {
    if (broken) f.docs.set(path,value(broken)); else f.docs.delete(path);
    assert.equal((await f.call(photoQuery(draft))).status,409);
    assert.equal((await write(draft,[])).status,409);
  }
  assert.deepEqual(f.writes,[]);
});

test("사진 요청은 길이 헤더가 없어도 바이트 수를 검사하며 2027년 준비 화면에서는 관리자만 읽는다",async()=>{
  const {f,p}=await reportReady();
  const photos=[photo(8,6,"연습 활동")];
  const draft=(await f.call({op:"saveReport",project:{...p,photos}})).projects[0];
  const query=photoQuery(draft);
  f.at=early;
  f.reads.length=0;
  assert.equal((await f.call({...preparation,...query})).status,403);
  assert.equal((await f.call({...preparation,...query,extra:"가".repeat(700000)},"admin/a")).status,413);
  assert.deepEqual(f.reads,[]);
  const result=await f.call({...preparation,...query},"admin/a");
  assert.equal(result.prepare,true);
  assert.equal(result.year,2027);
  assert.deepEqual(result.photos,photos);
  assert.ok(f.reads.every(path=>path===root || path.startsWith(root+"/")));
});

test("관리자의 같은 명칭 빈 초안 두 건은 하나만 남고, 다른 담당교사는 구분한다",async()=>{
  const f=fixture();
  f.at=early;
  const add=project=>f.call({...preparation,op:"apply",project},"admin/a");
  const pair=await Promise.all([add(draftProject),add({...draftProject,title:"새 학년도연구 "})]);
  assert.deepEqual(pair.map(r=>r.status).sort(),[200,409]);
  assert.equal(f.docs.get(root).count,1);
  assert.equal((await add({...draftProject,teacherId:"u"})).status,200);
  assert.equal((await add(pair.find(r=>r.status===200).projects[0])).status,200);
  assert.equal(f.docs.get(root).count,2);
});

test("응답 유실 후 같은 신청 번호를 조회하거나 재전송해도 한 번만 기록한다",async()=>{
  const f=fixture(), requestId="2027-apply-request-0001";
  const project={year:2027,type:"service",title:"학교숲",teacherId:"t",members};
  const req={op:"apply",project,requestId};
  const check={op:"checkRequest",requestId};
  assert.equal((await f.call(check)).recorded,false);
  const responses=await Promise.all([f.call(req),f.call(req)]);
  assert.equal(responses[0].savedId,responses[1].savedId);
  assert.equal(responses.filter(r=>r.recorded).length,1);
  assert.ok(responses.every(r=>r.status===200));
  assert.equal(f.docs.get(root).revision,1);
  assert.equal(f.docs.get(root).count,1);
  const saved=responses[0].projects[0];
  const before=f.writes.slice();
  const result=await f.call(check);
  assert.equal(result.recorded,true);
  assert.equal(result.savedId,saved.id);
  assert.deepEqual(result.projects,[saved]);
  const receipt=[...f.docs.keys()].find(k=>k.startsWith(root+"/requests/"));
  assert.deepEqual(Object.keys(f.docs.get(receipt)).sort(),["hash","revision","savedId"]);
  assert.doesNotMatch(JSON.stringify(result),/2027-apply-request-0001|"hash"/);
  assert.equal((await f.call(check,"teacher/u")).recorded,false);
  assert.equal((await f.call(check,"students/10101")).status,403);
  assert.equal((await f.call({...req,requestId:"../"})).status,400);
  assert.equal((await f.call({...req,project:{...project,title:"다른 제목"}})).status,409);
  assert.deepEqual(f.writes,before);
  assert.equal((await f.call({op:"savePlan",project:{...saved,purpose:"관찰"}})).status,200);
  assert.equal((await f.call(check)).status,409);
  assert.equal((await f.call(req)).status,409);
  assert.equal(f.docs.get(root).revision,2);
});

test("다른 실행 환경이 먼저 저장하면 새 목록으로 신청 중복을 재검사하고 쓰기 전체를 취소한다",async()=>{
  const {applyProjectAction}=await import("../src/projectFlow.js");
  let attempts=0;
  const f=fixture({apply(state,ctx,body){
    attempts++;
    const next=applyProjectAction(state,ctx,body);
    if(attempts===1){
      const other={...next.projects[0],id:"earlier"};
      f.docs.set(rows+other.id,value(other));
      f.docs.set(root,{year:2027,revision:1,count:1,rulesRevision:0});
    }
    return next;
  }});
  const request={op:"apply",project:{year:2027,type:"service",title:"교내 활동",teacherId:"t",members}};
  const result=await f.call(request);
  assert.equal(result.status,409);
  assert.match(result.error,/중복/);
  assert.equal(attempts,2);
  assert.deepEqual(f.writes,[]);
  assert.equal((await f.call()).projects[0].id,"earlier");
});
