import test from "node:test";
import assert from "node:assert/strict";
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
    if (ref.query) return {docs:[...docs.keys()].filter(k=>k.startsWith(rows)).map(k=>({
      id:k.slice(rows.length),data:()=>structuredClone(docs.get(k)),
    }))};
    return {exists:docs.has(ref.path),data:()=>structuredClone(docs.get(ref.path))};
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
        const result = await fn({get,set:(ref,v)=>changes.push([ref.path,structuredClone(v)])});
        for (const [path,data] of changes) { writes.push(path); docs.set(path,data); }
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
  const plan={purpose:"사례 조사",method:"함께 기록",expected:"홍보",plan:[slot,{...slot,date:"2027-03-30"}]};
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
  await advance("submitReport",user,{result:"공유",reflection:"배운 점",actual,observations:{"10101":"비공개 평가"}});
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
