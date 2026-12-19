import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { Timestamp } from "firebase-admin/firestore";
import { schoolStorageKey, schoolYearAt } from "../src/schoolYear.js";
import { runSnapshot, SNAP_KEEP, chunkId, snapDocId, snapshotIndex, parseManifest } from "../netlify/lib/snapshot.mjs";
import { closeLastYear } from "../netlify/lib/annualClose.mjs";
import { inspectYearArchive, readYearArchiveIndex, readYearArchivePart } from "../netlify/lib/yearArchive.mjs";
import { getExistingPair, linkStudents } from "../netlify/lib/studentYearLinks.mjs";
import { archiveHandler } from "../netlify/functions/school-year.mjs";

const kv = "kd_timetable_kv";
const links = "kd_student_year_links";
const digest = data => createHash("sha256").update(data).digest("hex");

// 저장소만 대체한다. 범위 조회, 필드 선택, 문서 수정 시각, 트랜잭션 쓰기를 모사한다.
function memoryDb() {
  const rows = new Map();
  let version = 0;
  const put = (path, data) => rows.set(path, { data:structuredClone(data), updateTime:Timestamp.fromMillis(++version) });
  function read(path, fields) {
    const row = rows.get(path);
    const data = fields ? Object.fromEntries(fields.filter(k => Object.hasOwn(row.data,k)).map(k=>[k,row.data[k]])) : row?.data;
    return { id:path.split("/").at(-1), exists:!!row, updateTime:row?.updateTime, data:()=>structuredClone(data) };
  }
  function collection(path, filters=[], fields) {
    return {
      doc(id) {
        const p = path + "/" + id;
        return { id, path:p, get:async()=>read(p), collection:name=>collection(p+"/"+name),
          create:async data=>{ assert.ok(!rows.has(p)); put(p,data); },
          delete:async()=>rows.delete(p) };
      },
      where(_,op,bound) {
        const predicate = { "<":s=>s<bound, ">":s=>s>bound, ">=":s=>s>=bound }[op];
        assert.ok(predicate);
        return collection(path, [...filters,predicate], fields);
      },
      select(...mask) { return collection(path,filters,mask); },
      async get() {
        const docs=[];
        for (const p of rows.keys()) {
          if (!p.startsWith(path+"/")) continue;
          const id=p.slice(path.length+1);
          if (!id.includes("/") && filters.every(test=>test(id))) docs.push(read(p,fields));
        }
        return {docs,readTime:Timestamp.fromDate(db.now)};
      },
    };
  }
  const db = {
    rows, put, collection, getAll:(...refs)=>Promise.all(refs.reverse().map(ref=>ref.get())),
    bulkWriter:()=>({set:async(ref,data)=>put(ref.path,data),delete:ref=>ref.delete(),close:async()=>{}}),
    async runTransaction(fn,{readOnly}={}) {
      const pending = new Map();
      const stage = (ref,data,options) => {
        assert.ok(!readOnly);
        pending.set(ref.path,options?.merge ? {...rows.get(ref.path)?.data,...data} : data);
      };
      const result = await fn({
        get:ref=>{ assert.equal(pending.size,0); return ref.get(); },
        getAll:db.getAll, set:stage,
        create:(ref,data)=>{ assert.ok(!rows.has(ref.path)); stage(ref,data); },
      });
      for (const [path,data] of pending) put(path,data);
      return result;
    },
  };
  return db;
}

function seed(db, year, round, sid) {
  // 각 학년의 같은 번호에 매년 다른 학생이 들어오고 일부 회차는 이름까지 같다.
  const roster = {}, grades = {};
  for (const grade of [1,2,3]) {
    const entryYear = year-grade+1;
    const name = "모의"+(round%2 ? "동명" : entryYear);
    const student = { name, sid:sid(grade), class:round+1, number:1 };
    roster[grade+"-sem2"] = { [student.sid]:student };
    grades[entryYear+":"+grade+"-2"] = {entryYear, students:{[student.sid]:{...student,
      subjects:[{subject:"수학"+year, grade5:2, score:grade===1 ? 0 : 50+round}]}}};
  }
  const expected = new Map();
  function add(logical, value, split=false) {
    const key=schoolStorageKey(logical,year);
    assert.ok(!db.rows.has(kv+"/"+key));
    const bytes=Buffer.from(JSON.stringify(value));
    expected.set(key,bytes);
    const header={sha256:digest(bytes),byteLength:bytes.length};
    if (!split) return db.put(kv+"/"+key,{...header,value:bytes.toString()});
    const batchId="batch_"+year;
    const pivot=bytes.findIndex(byte=>byte>=128)+1; // 한글 글자의 중간
    assert.ok(pivot>0);
    const parts=[bytes.subarray(0,pivot)];
    for(let pos=pivot;pos<bytes.length;pos+=420*1024) parts.push(bytes.subarray(pos,pos+420*1024));
    db.put(kv+"/"+key,{...header,chunked:true,batchId,chunks:parts.length,encoding:"base64-utf8"});
    parts.forEach((part,index)=>{
      db.put(kv+"/"+chunkId(key,batchId,index),{key,index,batchId,data:part.toString("base64")});
    });
  }
  add("kd_roster",roster,(year+round)%2===0);
  add("kd_grades_semesters",grades,(year+round)%2!==0);
  add("kd_tt",{year,round,rooms:["교실"]});
  add("kd_rec_hr_v1:"+year+":1-"+(round+1),{[sid(1)]:{year,record:"기록"}});
  add("kd_susi_compare_tray_v1:"+sid(1),{year,round,items:[]});
  add("kd_grades_admission_counseling",{[sid(2)]:{year,text:"상담🌱".repeat(round===1?45000:1)}},true);
  return expected;
}

async function snapshot(db, now, expected) {
  db.now=now;
  const {snapId,keys,cleanupWarning}=await runSnapshot(db,{now,scheduled:true});
  assert.equal(cleanupWarning,undefined);
  assert.equal(keys,expected.size);
  const col=db.collection(kv);
  const list=snapshotIndex(await col.doc("__snapindex__v2").get());
  const saved=list.find(s=>s.id===snapId);
  assert.equal(saved.at,now.toISOString());
  await verifySnapshot(db,saved,expected);
  return list;
}

async function verifySnapshot(db,saved,expected) {
  const entries=parseManifest(await db.collection(kv).doc("__snapmeta__"+saved.id).get(),saved);
  assert.deepEqual(new Set(entries.map(e=>e.key)),new Set(expected.keys()));
  for (const entry of entries) {
    const get=id=>db.rows.get(kv+"/"+snapDocId(saved.id,id)).data;
    const header=get(entry.key);
    assert.equal(header.snapOf,entry.key);
    assert.equal(header.snapAt,saved.at);
    const raw=header.chunked ? Buffer.concat(Array.from({length:header.chunks},(_,i)=>
      Buffer.from(get(chunkId(entry.key,header.batchId,i)).data,"base64"))) : Buffer.from(header.value);
    assert.deepEqual(raw,expected.get(entry.key));
    assert.equal(entry.sha256,digest(raw));
  }
}

function adminApi(db,workYear) {
  const handler=archiveHandler({authenticate:async()=>({kind:"admin",id:"mock"}),clock:()=>db.now,store:()=>({db})});
  return async (op,year,options={},status=200)=>{
    const response=await handler(new Request("https://example.invalid/api/school-year/archive",{
      method:"POST",body:JSON.stringify({op,workYear,year,...options}),
    }));
    assert.equal(response.status,status,op+" "+year);
    const body=await response.json();
    if(status!==200) assert.deepEqual(Object.keys(body).sort(),["error","ok"]);
    return body;
  };
}

async function checkArchive(db,year,expected,api) {
  const entries=api ? (await api("index",year)).entries : await readYearArchiveIndex(db,year);
  assert.deepEqual(new Set(entries.map(e=>e.key)),new Set(expected.keys()));
  for (const {key,byteLength,chunks} of entries) {
    const parts=[];
    for(let index=0;index<chunks;index++) {
      const part=api ? await api("part",year,{key,index}) : await readYearArchivePart(db,year,key,index);
      assert.equal(part.chunks,chunks);
      parts.push(Buffer.from(part.data,"base64"));
    }
    assert.equal(byteLength,expected.get(key).length);
    assert.deepEqual(Buffer.concat(parts),expected.get(key));
  }
}

async function cycle(round) {
  const db=memoryDb();
  const sid=g=>g+String(round+1).padStart(2,"0")+"01";
  const all=new Map(), originals=new Map(), preserved=new Map(), finals=new Map();
  db.put(kv+"/kd_accounts",{value:"{}"});
  const install=year=>{
    const data=seed(db,year,round,sid);
    all.set(year,data);
    for(const [key,raw] of data) originals.set(key,raw);
    // 이전 회차 자료는 처음 저장한 상태와 수정 시각을 계속 비교한다.
    for(const [path,row] of db.rows) {
      if (path.startsWith(kv+"/__") || preserved.has(path)) continue;
      preserved.set(path,row);
    }
  };
  install(2026);
  for(const year of [2027,2028]) {
    const old=year-1;
    const march=new Date(year+"-03-01T00:00:00+09:00");
    const prior=new Date(+march-1);
    assert.equal(schoolYearAt(prior),old);
    assert.equal(schoolYearAt(march),year);
    if(year===2028) assert.equal(prior.toISOString(),"2028-02-29T14:59:59.999Z");
    const [last]=await snapshot(db,prior,originals);
    finals.set(last.id,new Map(originals));
    assert.deepEqual(await closeLastYear(db,{now:prior}),{skipped:true});
    assert.equal(await inspectYearArchive(db,old),null);
    if (year===2028) {
      const before=adminApi(db,2027);
      const {subjects}=await before("student",2026,{sid:sid(2)});
      assert.equal(subjects[0].score,"0");
      await checkArchive(db,2026,all.get(2026),before);
    }
    install(year);
    await snapshot(db,march,originals);
    const closed=await closeLastYear(db,{now:march});
    assert.equal(closed.year,old);
    assert.equal(closed.count,all.get(old).size);
    assert.deepEqual(await closeLastYear(db,{now:march}),{skipped:true});
    const status=await inspectYearArchive(db,old);
    assert.equal(status.integrity,"verified");
    assert.equal(status.baseline.state,"matched");
    assert.equal(status.baseline.at,last.at);
    const api=adminApi(db,year);
    // 검토일 자정부터 두 학년도 전 자료의 관리자 조회가 차단된다.
    if(year===2028) {
      await api("student",2026,{sid:sid(3)},403);
      await api("index",2026,{},403);
      await api("part",2026,{key:"kd_roster",index:0},403);
    }
    await api("student",old,{sid:sid(2)},409);
    const pairs=[[sid(1),sid(2)],[sid(2),sid(3)]];
    const context={clock:()=>db.now,actor:"mock",signingKey:Buffer.alloc(32,1)};
    const {confirm}=await linkStudents(db,{year,op:"preview",pairs},context);
    const save={year,op:"save",pairs,confirm};
    assert.equal((await linkStudents(db,save,context)).count,2);
    await assert.rejects(linkStudents(db,save,context),{status:409});
    const table=db.rows.get(links+"/"+year).data;
    assert.deepEqual(table,db.rows.get(links+"/copy-"+year).data);
    assert.equal(table.count,2);
    for(const g of [2,3]) {
      const studentId=g===3 && year===2028 ? "sy2026-"+sid(1) : "sy"+old+"-"+sid(g-1);
      assert.deepEqual(await getExistingPair(db,year,sid(g)),{oldSid:sid(g-1),newSid:sid(g),studentId});
      const {subjects}=await api("student",old,{sid:sid(g)});
      assert.deepEqual(subjects,[{term:(g-1)+"-2",subject:"수학"+old,credit:"",score:g===2?"0":String(50+round),grade:"2",achievement:""}]);
    }
    // 한 회차는 최근 28회를 모두 교체해 각 학년도의 마지막 스냅샷이 별도로 남는지 확인한다.
    if(round===0) {
      for(let n=1;n<=SNAP_KEEP;n++) {
        const list=await snapshot(db,new Date(+march+n*12*3600000),originals);
        if(n===SNAP_KEEP) assert.equal(list.length,SNAP_KEEP+finals.size);
      }
    }
    const kept=snapshotIndex(await db.collection(kv).doc("__snapindex__v2").get());
    for(const [id,expected] of finals) {
      const record=kept.find(s=>s.id===id);
      assert.ok(record);
      await verifySnapshot(db,record,expected);
    }
    // 검토일이 지난 확정본과 첫 진급의 연결표가 삭제되거나 바뀌지 않아야 한다.
    assert.equal((await getExistingPair(db,2027,sid(2))).studentId,"sy2026-"+sid(1));
    const {archives}=await api("status");
    assert.deepEqual(archives.map(a=>a.year),year===2027?[2026]:[2027,2026]);
    for(const summary of archives) {
      const review=summary.year<old;
      if(review) assert.deepEqual(summary,{year:2026,state:"review"});
      else assert.equal(summary.state,"complete");
      const item=await inspectYearArchive(db,summary.year);
      assert.equal(item.integrity,"verified");
      assert.equal(item.baseline.state,"matched");
      await checkArchive(db,item.year,all.get(item.year),review?null:api);
    }
    for(const [path,row] of preserved) assert.deepEqual(db.rows.get(path),row,path);
    for(const [path,row] of db.rows) if(!path.startsWith(kv+"/__")) preserved.set(path,row);
  }
}

test("2026→2027→2028 연속 전환 8회에 걸쳐 스냅샷·확정본·학번 연결과 0점을 보존한다",async()=>{
  for(let round=0;round<8;round++) await cycle(round);
});
