import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { runYearArchive, readYearArchive, readYearArchiveIndex, readYearArchivePart, inspectYearArchive, readCheckedRoster } from "../netlify/lib/yearArchive.mjs";
import { closeLastYear } from "../netlify/lib/annualClose.mjs";
import { chunkId } from "../netlify/lib/snapshot.mjs";

const start = new Date("2027-02-28T15:00:00.000Z");
const opts = { year: 2026, now: start };
const source = "kd_timetable_kv/";
const target = "kd_year_archive/2026";
const direct = value => ({ value: JSON.stringify(value) });
const roster = name => direct({ "2-sem2": { "20101": { name } } });
const sha = data => createHash("sha256").update(data).digest("hex");

function memoryDb() {
  const rows = new Map([[source + "kd_roster", roster("예시 A")]]);
  const reads = [];
  let tail = Promise.resolve();
  const revisions = new WeakMap();
  let tick=0;
  function stamp(row) {
    if (!row) return undefined;
    if (!revisions.has(row)) revisions.set(row, ++tick);
    return {seconds:100, nanoseconds:revisions.get(row), isEqual(other){return other?.nanoseconds===this.nanoseconds;}};
  }
  const collection = path => ({
    where() { return this; },
    select(...fields) { assert.ok(fields.every(f=>["batchId","chunked","chunks"].includes(f))); return this; },
    async get(){const docs=[];for await(const row of this.stream())docs.push(row);return {docs};},
    async *stream() {
      for (const [key, row] of rows) if (key.startsWith(path + "/")) {
        yield { id: key.slice(path.length + 1), updateTime: stamp(row), data:()=>row };
      }
    },
    doc(id) {
      assert.ok(!id.includes("/"));
      const key = path + "/" + id;
      return {
        id,
        collection: child => collection(key + "/" + child),
        async get() {
          reads.push(key);
          return { id, exists: rows.has(key), updateTime:stamp(rows.get(key)), data: () => rows.get(key) };
        },
        create(value) {
          assert.ok(key.startsWith("kd_year_archive/") && !rows.has(key));
          rows.set(key, db.badCopy && key.includes("/parts/") ? { data: "AA==" } : value);
        },
        async delete() {
          assert.match(key, /^kd_year_archive\/\d{4}\/parts\//);
          rows.delete(key);
        },
      };
    },
  });
  const db = {
    rows, reads, collection, getAll: (...refs) => Promise.all(refs.reverse().map(ref => ref.get())),
    runTransaction(fn) {
      const work = tail.then(async () => {
        db.beforeTransaction?.();
        const result = await fn({ get: ref => ref.get(), create: (ref, value) => ref.create(value) });
        if (db.lostReply) throw new Error("응답 유실");
        return result;
      });
      tail = work.catch(() => {});
      return work;
    },
  };
  return db;
}

test("한국 기준 3월이 되기 전에는 보관하지 않고, 다음 해 검토일까지 한 번만 확정한다", async () => {
  const db = memoryDb();
  for (const year of [2025, 2027, 2026.5, "2026", NaN]) await assert.rejects(runYearArchive(db, { year, now: start }));
  await assert.rejects(runYearArchive(db, { year: 2026, now: new Date(+start - 1) }));
  assert.equal(await readYearArchive(db, 2026), null);
  const [a, b] = await Promise.all([runYearArchive(db, opts), runYearArchive(db, opts)]);
  assert.deepEqual(a, b);
  assert.deepEqual(a, { year: 2026, count: 1, at: start.toISOString(), bytes: Buffer.byteLength(roster("예시 A").value),
    reviewAt: "2028-02-29T15:00:00.000Z" });
  assert.equal(db.rows.size, 3);
  db.rows.set(source + "kd_roster", roster("예시 B"));
  assert.deepEqual(await runYearArchive(db, { year: 2026, now: new Date("2028-03-02") }), a);
  assert.deepEqual(await readYearArchive(db, 2026), a);
  assert.equal(Buffer.from((await readYearArchivePart(db, 2026, "kd_roster")).data, "base64").toString(), roster("예시 A").value);
  assert.equal(db.rows.get(source + "kd_roster").value, roster("예시 B").value);
});

test("두 학년도의 같은 학번을 분리하고 사적 자료·첨부·다른 학년도 본문을 읽지 않는다", async () => {
  const db = memoryDb();
  const other = "kd_y2027__kd_roster";
  db.rows.set(source + other, roster("예시 B"));
  const excluded = ["kd_accounts", "kd_accounts_public", "kd_teacher_signups", "kd_teacher_planner_v1:test",
    "kd_volunteer_pdf_test", "kd_volunteer_img_test", "kd_other", "__snapindex__v2"];
  for (const key of excluded) db.rows.set(source + key, direct({}));
  await runYearArchive(db, opts);
  assert.deepEqual(db.reads.filter(id => id.startsWith(source)), [source + "kd_roster"]);
  for (const key of [...excluded, other, "../kd_roster", "kd_roster/abc", "kd_tt", "kd_roster__chunk__b__0000"]) {
    await assert.rejects(readYearArchivePart(db, 2026, key));
  }
  for (const index of [-1, 1, 0.5, "0"]) await assert.rejects(readYearArchivePart(db, 2026, "kd_roster", index));
  await runYearArchive(db, { year: 2027, now: new Date("2028-02-29T15:00:00.000Z") });
  const part = await readYearArchivePart(db, 2027, other);
  assert.equal(Buffer.from(part.data, "base64").toString(), roster("예시 B").value);
  assert.deepEqual(db.rows.get(source + "__snapindex__v2"), direct({}));
});

test("여러 조각을 한국어 글자 경계와 무관하게 읽고, 확정 후 훼손된 사본도 내보내지 않는다", async () => {
  const db = memoryDb();
  const key = "kd_tt";
  const data = Buffer.from(JSON.stringify("수업".repeat(80000)));
  db.rows.set(source + key, { chunked: true, chunks: 2, batchId: "v1", byteLength: data.length });
  const parts = [data.subarray(0, 200000), data.subarray(200000)];
  parts.forEach((part, index) => db.rows.set(source + chunkId(key, "v1", index), {
    data: part.toString("base64"), index, key, batchId: "v1",
  }));
  await runYearArchive(db, opts);
  const items = await readYearArchiveIndex(db, 2026);
  assert.deepEqual(items.find(r => r.key === key), { key, byteLength: data.length, chunks: 2 });
  const saved = await Promise.all([0, 1].map(i => readYearArchivePart(db, 2026, key, i)));
  assert.deepEqual(Buffer.concat(saved.map(part => Buffer.from(part.data, "base64"))), data);
  const ref = [...db.rows.keys()].find(id => id.startsWith(target + "/parts/") && id.endsWith("-1-1"));
  db.rows.set(ref, { data: "AA==" });
  await assert.rejects(readYearArchivePart(db, 2026, key, 1));
  db.rows.get(target).index = '[]';
  await assert.rejects(readYearArchiveIndex(db, 2026));
});

test("명단 누락·변경, 조각 누락·형식 오류, 복사 검증 실패 시 완료로 표시하지 않는다", async () => {
  for (const value of [null, direct({}), direct({ "2-sem1": {} }), direct({ "2-sem1": { "10101": {} } }),
    { value: "broken" }, { chunked: true, chunks: 1, batchId: "x" }]) {
    const db = memoryDb();
    if (value) db.rows.set(source + "kd_roster", value);
    else db.rows.delete(source + "kd_roster");
    await assert.rejects(runYearArchive(db, opts));
    assert.equal(await readYearArchive(db, 2026), null);
  }
  for (const badCopy of [true, false]) {
    const db = memoryDb();
    db.badCopy = badCopy;
    await assert.rejects(runYearArchive(db, { ...opts, onProgress: stage => {
      if (stage === "indexing") db.rows.set(source + "kd_roster", roster("예시 B"));
    } }));
    assert.equal(db.rows.size, 1);
    assert.equal(await readYearArchive(db, 2026), null);
  }
});

test("확정 직후 응답을 잃어도 확정 자료를 지우거나 다시 복사하지 않는다", async () => {
  const db = memoryDb();
  db.lostReply = true;
  await assert.rejects(runYearArchive(db, opts), /응답 유실/);
  assert.equal((await runYearArchive(db, opts)).count, 1);
  assert.equal((await readYearArchivePart(db, 2026, "kd_roster")).chunks, 1);
  assert.equal(db.rows.size, 3);
});

test("크기 또는 내용이 맞지 않는 분할 문서는 부분 저장하지 않고 보관을 중단한다", async () => {
  for (const [byteLength, data] of [
    [1, "e30="], [3, "e30="], [2, "!!=="], [1, "/w=="], [2 ** 31, "e30="],
  ]) {
    const db = memoryDb();
    db.rows.set(source + "kd_tt", { chunked: true, chunks: 1, batchId: "v", byteLength });
    const id = source + chunkId("kd_tt", "v", 0);
    db.rows.set(id, { data });
    await assert.rejects(runYearArchive(db, opts));
    assert.equal(await readYearArchive(db, 2026), null);
    assert.equal(db.rows.size, 3);
    if (byteLength > 2 ** 30) assert.equal(db.reads.includes(id), false);
  }
});

test("원본을 다 읽은 뒤 확정 직전 발생한 추가·수정·삭제를 놓치지 않고 재시도한다",async()=>{
  for (const op of ["insert","change","remove","chunk","archived"]) {
    const db = memoryDb();
    const key = source+"kd_tt";
    const chunk = source+chunkId("kd_grades_semesters","v",0);
    db.rows.set(key,direct(["첫째"]));
    db.rows.set(source+"kd_grades_semesters",{chunked:true,batchId:"v",chunks:1,byteLength:3});
    db.rows.set(chunk,{data:Buffer.from("[1]").toString("base64")});
    db.beforeTransaction=()=>{
      db.beforeTransaction=null;
      if(op==="insert") db.rows.set(source+"kd_enroll",direct(["추가"]));
      if(op==="change") db.rows.set(key,direct(["둘째"]));
      if(op==="remove") db.rows.delete(key);
      if(op==="chunk") db.rows.set(chunk,{data:Buffer.from("[2]").toString("base64")});
      if(op==="archived") db.rows.delete([...db.rows.keys()].find(k=>k.includes("/parts/")));
    };
    await assert.rejects(runYearArchive(db,opts),undefined,op);
    assert.equal(await readYearArchive(db,2026),null);
    const archive=await runYearArchive(db,opts);
    assert.equal(archive.count,op==="insert"?4:op==="remove"?2:3);
    if(op!=="remove")assert.equal(Buffer.from((await readYearArchivePart(db,2026,"kd_tt")).data,"base64").toString(),db.rows.get(key).value);
    assert.equal(Buffer.from((await readYearArchivePart(db,2026,"kd_grades_semesters")).data,"base64").toString(),op==="chunk"?"[2]":"[1]");
  }
});
test("같은 크기의 정상 자료 이름·검증값이 서로 바뀐 색인은 유효한 확정본으로 쓰지 않는다",async()=>{
  const db=memoryDb();
  db.rows.set(source+"kd_tt",direct([1]));
  db.rows.set(source+"kd_enroll",direct([2]));
  await runYearArchive(db,opts);
  const meta=db.rows.get(target);
  const index=JSON.parse(meta.index);
  [index[1].key,index[2].key]=[index[2].key,index[1].key];
  meta.index=JSON.stringify(index);
  await assert.rejects(readYearArchiveIndex(db,2026));
});

test("전환 뒤 원본 추가·삭제와 확정본 훼손을 구별하고, 전환 직전에 사라진 학번도 보고한다",async()=>{
  const db=memoryDb();
  const prior="20270228-1800-00000-abcdef123456";
  db.rows.set(source+"__snapindex__v2",direct([{id:prior,at:"2027-02-28T09:00:00.000Z",count:2}]));
  db.rows.set(source+"__snapmeta__"+prior,direct([{key:"kd_roster",chunks:0},{key:"kd_enroll",chunks:0}]));
  db.rows.set(source+"__snap__"+prior+"__kd_roster",{snapOf:"kd_roster",...direct({"2-2":{"20101":{name:"예시 A"},"20102":{name:"예시 B"}}})});
  await runYearArchive(db,opts);
  const get=()=>inspectYearArchive(db,2026);
  const status=await get();
  assert.equal(status.integrity,"verified");
  assert.equal(status.baseline.state,"review");
  assert.equal(status.baseline.changed,1);
  assert.equal(status.baseline.missing,1);
  db.rows.set(source+"kd_y2027__kd_tt",direct(["무관"]));
  assert.equal((await get()).integrity,"verified");
  db.rows.set(source+"kd_tt",direct(["늦은 입력"]));
  assert.equal((await get()).integrity,"changed");
  assert.equal((await get()).baseline.changed,1);
  db.rows.delete(source+"kd_roster");
  assert.equal((await get()).integrity,"unverified");
  assert.equal((await get()).baseline.missing,1);
  db.rows.delete([...db.rows.keys()].find(k=>k.includes("/parts/")));
  assert.equal((await get()).integrity,"damaged");
});

function priorSnapshot(db, {legacy=false}={}) {
  const id="20270228-1800-00000-abcdef123456", at="2027-02-28T09:00:00.000Z";
  const entries=[];
  for (const key of ["kd_roster","kd_grades_semesters","kd_grades_admission_counseling"]) {
    const {value}=db.rows.get(source+key);
    const hash=legacy?{}:{sha256:sha(value)};
    entries.push({key,bytes:Buffer.byteLength(value),chunks:0,...hash});
    db.rows.set(source+"__snap__"+id+"__"+key,{snapOf:key,snapAt:at,value,...hash});
  }
  const manifest=direct(entries);
  db.rows.set(source+"__snapmeta__"+id,manifest);
  db.rows.set(source+"__snapindex__v2",direct([{id,at,count:entries.length,...(legacy?{}:{manifestSha256:sha(manifest.value)})}]));
  return source+"__snap__"+id+"__kd_roster";
}

test("마감 직전 같은 크기로 바뀐 성적과 일부 비운 상담 기록을 명단과 별도로 집계한다",async()=>{
  const db=memoryDb();
  const grades=source+"kd_grades_semesters", counseling=source+"kd_grades_admission_counseling";
  db.rows.set(grades,direct({score:80}));
  db.rows.set(counseling,direct(["진학 상담".repeat(30000)]));
  priorSnapshot(db);
  db.rows.set(grades,direct({score:90}));
  db.rows.set(counseling,direct([]));
  await runYearArchive(db,opts);
  const {baseline}=await inspectYearArchive(db,2026);
  assert.equal(baseline.state,"review");
  assert.equal(baseline.modified,2);
  assert.equal(baseline.missing,0);
  assert.equal(baseline.changed,0);
  assert.deepEqual(baseline.differences,["kd_grades_semesters","kd_grades_admission_counseling"]);
  assert.deepEqual(db.rows.get(grades),direct({score:90}));
  assert.deepEqual(db.rows.get(counseling),direct([]));
});

test("스냅샷 검증값이 없거나 다른 회차의 명단이 섞인 경우 일치로 표시하지 않는다",async()=>{
  for (const mode of ["same","legacy","other","corrupt","missing"]) {
    const db=memoryDb();
    db.rows.set(source+"kd_grades_semesters",direct({score:0}));
    db.rows.set(source+"kd_grades_admission_counseling",direct(["진학 상담".repeat(30000)]));
    const key=priorSnapshot(db,{legacy:mode==="legacy"});
    if(mode==="other") db.rows.get(key).snapAt="2027-02-28T03:00:00.000Z";
    if(mode==="corrupt") db.rows.get(key).sha256=sha("잘못된 검증값");
    if(mode==="missing") db.rows.delete(key);
    await runYearArchive(db,opts);
    const {baseline}=await inspectYearArchive(db,2026);
    assert.equal(baseline.state,mode==="same"?"matched":"unavailable",mode);
  }
});

test("명단 대조가 불가능해도 마감본에서 사라진 성적 자료 경고를 유지한다",async()=>{
  const db=memoryDb();
  const grades=source+"kd_grades_semesters";
  db.rows.set(grades,direct({score:0}));
  db.rows.set(source+"kd_grades_admission_counseling",direct({}));
  db.rows.delete(priorSnapshot(db));
  db.rows.delete(grades);
  await runYearArchive(db,opts);
  const {baseline}=await inspectYearArchive(db,2026);
  assert.equal(baseline.state,"review");
  assert.equal(baseline.missing,1);
  assert.equal(baseline.incomplete,true);
  assert.equal(baseline.changed,null);
  assert.deepEqual(baseline.differences,["kd_grades_semesters"]);
});

test("학번 연결 직전에 명단과 모든 조각을 동일한 트랜잭션에서 재검증한다",async()=>{
  const db=memoryDb(), key="kd_roster";
  const bytes=Buffer.from(roster("예시 B").value);
  const ids=[key,chunkId(key,"tx",0),chunkId(key,"tx",1)];
  const rows=new Map([[key,{chunked:true,batchId:"tx",chunks:2,sha256:sha(bytes)}]]);
  const pivot=bytes.indexOf("예") + 1;
  [bytes.subarray(0,pivot),bytes.subarray(pivot)].forEach((b,index)=>{
    rows.set(ids[index+1],{data:b.toString("base64"),index});
  });
  const tx={get:async ({id})=>({id,data:()=>rows.get(id)}),
    getAll:async (...refs)=>Promise.all(refs.reverse().map(ref=>tx.get(ref)))};
  assert.deepEqual(await readCheckedRoster(db,2026,tx),JSON.parse(roster("예시 B").value));
  rows.delete(ids[2]);
  await assert.rejects(readCheckedRoster(db,2026,tx));
  assert.deepEqual(db.reads,[]);
});

function closeDb(state) {
  const ref={get:async()=>({data:()=>state}),set:async value=>{state=value;}};
  return {collection:()=>({doc:()=>ref}),runTransaction:fn=>fn({get:r=>r.get(),set:(r,v)=>r.set(v)}),
    get state(){return state;}};
}

test("만료된 마감 작업의 늦은 실패가 다음 작업의 완료 상태를 덮어쓰지 않는다",async()=>{
  const db=closeDb();
  const read=async()=>null;
  const later=new Date(+start+17*60000);
  const seal=async()=>{
    await closeLastYear(db,{now:later,read,seal:async()=>({count:1})});
    throw new Error("이전 작업 실패");
  };
  await assert.rejects(closeLastYear(db,{now:start,read,seal}),/이전 작업 실패/);
  assert.deepEqual(db.state,{state:"complete",at:later.toISOString()});
});

test("완료한 학년도의 색인이 사라져도 현재 원본으로 재확정하지 않는다",async()=>{
  const db=closeDb({state:"complete",at:start.toISOString()});
  const result=await closeLastYear(db,{now:new Date(+start+86400000),read:async()=>null,
    seal:async()=>assert.fail("기존 확정본 복구가 필요합니다.")});
  assert.deepEqual(result,{skipped:true});
  assert.deepEqual(db.state,{state:"complete",at:start.toISOString()});
});

test("마감 응답을 잃었더라도 확정된 회차를 재확인하고 완료 표시한다",async()=>{
  const db=closeDb();
  let saved;
  const result=await closeLastYear(db,{now:start,read:async()=>saved,
    seal:async()=>{saved={year:2026,count:1};throw new Error("확정 응답 유실");}});
  assert.deepEqual(result,saved);
  assert.deepEqual(db.state,{state:"complete",at:start.toISOString()});
});

test("크기가 같고 문법이 맞아도 저장한 검증값과 다르면 보관하지 않는다",async()=>{
  const sha256=sha("[1]");
  for(const chunked of [true,false]){
    const db=memoryDb(),k="kd_tt";
    db.rows.set(source+k,{...(chunked?{chunks:1,batchId:"x"}:{value:"[2]"}),chunked,sha256});
    if(chunked)db.rows.set(source+chunkId(k,"x",0),{data:Buffer.from("[2]").toString("base64")});
    await assert.rejects(runYearArchive(db,opts));
    assert.equal(await readYearArchive(db,2026),null);
  }
});

test("120회 연속 전환·재시도 후 1,920개 원문을 다시 조립해 바이트 단위로 대조한다",async()=>{
  const {schoolStorageKey}=await import("../src/schoolYear.js");
  let checked=0;
  for(let round=0;round<40;round++){
    const db=memoryDb();
    const expected = new Map();
    for(const year of [2026,2027,2028]){
      const next = new Date(Date.UTC(year+1,2,1,-9));
      const options = {year,now:next};
      const sourceKeys = ["kd_roster","kd_tt","kd_enroll","kd_grades_semesters","kd_grades_mocks",
        "kd_teacher_grade_workspaces","kd_academic_calendar","kd_grades_admission_counseling",
        "kd_susi_compare_tray_v1:20101","kd_susi_support_plan_v1:20101","kd_stamps__2-sem2-수학",
        "kd_volunteer_v1:"+year,"kd_club_v1:"+year,"kd_rec_hr_v1:"+year+":2-1",
        "kd_min_prevent_v1:"+year+":2","kd_class_placement_v1:"+year];
      const current=new Map();
      for (const [i,logical] of sourceKeys.entries()) {
        const key=schoolStorageKey(logical,year);
        const payload=i===0?{"2-sem2":{"20101":{name:"예시 "+year}}}:
          {year,round,position:i,score:round%2?100:0,empty:null,off:false,
            content:"한글🌱\n".repeat(i===3 && round%5===0?70000:1+round)};
        const raw=Buffer.from(JSON.stringify(payload));
        const meta={byteLength:raw.length,sha256:sha(raw)};
        if((i+round)%3===0){
          const batchId="r_"+round;
          const pivot=1+((i*199+round*37)%(raw.length-1));
          const parts=[raw.subarray(0,pivot),raw.subarray(pivot)];
          db.rows.set(source+key,{...meta,batchId,chunked:true,chunks:parts.length});
          for(const [index,bytes] of parts.entries())db.rows.set(source+chunkId(key,batchId,index),
            {data:bytes.toString("base64"),key,index,batchId});
        } else db.rows.set(source+key,{...meta,value:raw.toString()});
        current.set(key,raw);
      }
      db.rows.set(source+schoolStorageKey("kd_roster",year+1),roster("다른 학년도"));
      db.rows.set(source+"kd_accounts",direct({}));
      const originals=structuredClone([...db.rows].filter(([k])=>k.startsWith(source)));
      await assert.rejects(runYearArchive(db,{...options,now:new Date(+next-1)}));
      const fault=round%5;
      if(fault===0){
        db.badCopy=true;await assert.rejects(runYearArchive(db,options));db.badCopy=false;
      } else if(fault===1){
        db.lostReply=true;await assert.rejects(runYearArchive(db,options));db.lostReply=false;
      } else {
        await assert.rejects(runYearArchive(db,{...options,onProgress:s=>{
          if(s===["reading","copying","indexing"][fault-2]) throw new Error("중단");
        }}),/중단/);
      }
      const result=await Promise.all([runYearArchive(db,options),runYearArchive(db,options)]);
      assert.deepEqual(result[0],result[1]);
      assert.equal(result[0].count,current.size);
      assert.deepEqual([...db.rows].filter(([k])=>k.startsWith(source)),originals);
      expected.set(year,current);
      assert.equal((await inspectYearArchive(db,year)).integrity,"verified");
    }
    for(const [year,items] of expected){
      const entries=await readYearArchiveIndex(db,year);
      assert.equal(entries.length,items.size);
      for(const entry of entries){
        const parts=[];
        for(let index=0;index<entry.chunks;index++){
          const part=await readYearArchivePart(db,year,entry.key,index);
          parts.push(Buffer.from(part.data,"base64"));
        }
        assert.deepEqual(Buffer.concat(parts),items.get(entry.key));
        checked++;
      }
    }
  }
  assert.equal(checked,1920);
});
