import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { snapshotBundle } from "../netlify/lib/driveBundle.mjs";
import { runSnapshot, chunkId, snapDocId } from "../netlify/lib/snapshot.mjs";

const index = "__snapindex__v2";
const cut = Date.parse("2027-03-01T00:00:00+09:00");
const leap = Date.parse("2028-03-01T00:00:00+09:00");
const hash = raw => createHash("sha256").update(raw).digest("hex");
const direct = value => ({value:JSON.stringify(value)});
const take = async (db,ms=cut) => (await runSnapshot(db,{now:new Date(ms),scheduled:true})).snapId;

// 실제 스냅샷 생성기와 내보내기를 함께 실행한다. 서버의 묶음 응답은 역순으로 돌려준다.
function memoryDb() {
  const rows = new Map(), reads = [];
  const query = (filters=[],fields=[]) => ({
    where(_,op,bound) {
      const f = {"<":id=>id<bound,">":id=>id>bound,">=":id=>id>=bound}[op];
      return query([...filters,f],fields);
    },
    select: (...mask) => query(filters,mask),
    async get() {
      return {docs:[...rows].filter(([id])=>filters.every(f=>f(id))).map(([id,row])=>({
        id, data:()=>Object.fromEntries(fields.filter(k=>Object.hasOwn(row,k)).map(k=>[k,row[k]])),
      }))};
    },
  });
  const col = {
    ...query(),
    doc(id) {
      assert.ok(!id.includes("/"));
      return { id, async get() {
        reads.push(id);
        const value = rows.get(id);
        return {id,exists:rows.has(id),data:()=>value};
      }, delete:async()=>rows.delete(id) };
    },
  };
  const set = (ref,v) => {rows.set(ref.id,v);};
  const db = {
    rows, reads, collection(name) { assert.equal(name,"kd_timetable_kv"); return col; },
    runTransaction:async fn=>fn({get:ref=>ref.get(),set}),
    bulkWriter:()=>({set,delete:ref=>ref.delete(),close:async()=>{}}),
    async getAll(...refs) {
      assert.ok(refs.length>0 && refs.length<=8);
      const result = await Promise.all(refs.reverse().map(ref=>ref.get()));
      await db.onRead?.();
      return result;
    },
  };
  return db;
}

function split(db,key,value,size=420*1024) {
  const bytes=Buffer.from(JSON.stringify(value)), batchId="set1";
  const chunks=Math.ceil(bytes.length/size);
  db.rows.set(key,{chunked:true,batchId,chunks,encoding:"base64-utf8",byteLength:bytes.length});
  for (let i=0;i<chunks;i++) {
    const data=bytes.subarray(i*size,(i+1)*size).toString("base64");
    db.rows.set(chunkId(key,batchId,i),{key,batchId,index:i,data});
  }
}

// 해시 검증 뒤에도 형식·중복·조각 크기 오류를 잡는지 확인하기 위한 모의 목록.
function replaceManifest(db,id,change) {
  const meta = db.rows.get("__snapmeta__"+id);
  const entries = JSON.parse(meta.value);
  change(entries);
  meta.value = JSON.stringify(entries);
  const list = db.rows.get(index);
  const records = JSON.parse(list.value);
  const record=records.find(r=>r.id===id);
  record.manifestSha256 = hash(meta.value);
  record.count = entries.length;
  list.value = JSON.stringify(records);
  list.sha256 = hash(list.value);
}

test("학년도 경계와 윤년을 40회 오가며 해당 회차의 업무·공통 설정만 원래 키와 값으로 보낸다", async () => {
  for (let n=0;n<40;n++) {
    const [time,year]=[[cut-1,2026],[cut,2027],[leap-1,2027],[leap,2028]][n%4];
    const db = memoryDb();
    const expected={kd_staff_notices:[n],kd_grades_admission_docs:[{name:"자료 목록"}]};
    for (const y of [2026,2027,2028]) {
      const key = k=>y===2026?k:"kd_y"+y+"__"+k;
      const selected = {
        [key("kd_roster")]:{"1-sem1":{"10101":{name:"모의"+y}}},
        [key("kd_grades_semesters")]:{"10101":0},
        [key("kd_meta")]:{num:n}, [key("kd_grades_cohorts")]:[1,2,3],
        [key("kd_counsel_survey_open")]:false, [key("kd_minimum_achievement_settings")]:{},
        [key("kd_teacher_grade_workspaces")]:[], [key("kd_susi_compare_tray_v1:10101")]:[],
        ["kd_volunteer_v1:"+y]:[{hours:n}], ["kd_rec_sj_v1:"+y+":1-sem2-모의"]:["기록"+n],
      };
      for (const [k,v] of Object.entries(selected)) db.rows.set(k,direct(v));
      if (y===year) Object.assign(expected,selected);
    }
    for (const [k,v] of Object.entries(expected)) db.rows.set(k,direct(v));
    const exclude = ["kd_accounts","kd_accounts_public","kd_auth_session","kd_teacher_signups",
      "kd_teacher_grade_workspace_v2_test_1","kd_personal_events_u_test","kd_teacher_planner_v1:test",
      "kd_volunteer_pdf_test","kd_volunteer_img_v1:test","kd_y2027__kd_personal_events_u_student_10101",
      "kd_site_settings","kd_drive_settings","kd_secret","kd_unknown"];
    for (const key of exclude) db.rows.set(key,direct({value:"제외용"}));
    const attachment="kd_classroom_attachment_test";
    db.rows.set(attachment,{binary:true,chunked:true,chunks:1,batchId:"a",byteLength:1});
    db.rows.set(chunkId(attachment,"a",0),{binary:true,data:"YQ=="});
    const snapId = await take(db,time);
    db.rows.set("kd_staff_notices",direct(["다른 회차"]));
    await take(db,time+10);
    db.reads.length=0;
    const before=structuredClone(db.rows);
    const bundle=await snapshotBundle(db,snapId);
    assert.deepEqual(bundle,{site:"kdtime",version:1,year,exportedAt:new Date(time).toISOString(),
      snapId,data:expected,count:Object.keys(expected).length});
    const allowed = new Set([index,"__snapmeta__"+snapId,...Object.keys(expected).map(key=>snapDocId(snapId,key))]);
    assert.ok(db.reads.every(id=>allowed.has(id)));
    assert.deepEqual(db.rows,before);
  }
});

test("8조각 이상으로 나뉜 대용량 한글과 이모지, 0점과 빈 문자열을 3차례 그대로 조립한다",async()=>{
  const db=memoryDb(), key="kd_y2027__kd_grades_semesters";
  const value={text:"한글🌱".repeat(500000),score:0,memo:""};
  split(db,key,value);
  assert.ok(db.rows.get(key).chunks>8);
  const id=await take(db);
  for (let n=0;n<3;n++) {
    const bundle=await snapshotBundle(db,id);
    assert.equal(bundle.count,1);
    assert.deepEqual(bundle.data[key],value);
    assert.equal(hash(JSON.stringify(bundle.data[key])),hash(JSON.stringify(value)));
  }
});

test("8천 개 업무 문서의 축약 목록에서도 개별 본문 검증값이 누락되면 전체를 거부한다",async()=>{
  const db=memoryDb();
  const key=n=>"kd_y2027__kd_grade_sim_presets_v1:"+(10000+n);
  for (let n=0;n<8000;n++) db.rows.set(key(n),{...direct({n}),updatedAt:"2027-03-01T03:00:00.000Z"});
  const id=await take(db);
  assert.equal(JSON.parse(db.rows.get("__snapmeta__"+id).value)[0].sha256,undefined);
  const bundle = await snapshotBundle(db,id);
  assert.equal(bundle.count,8000);
  for (let i=0;i<8000;i++) assert.equal(bundle.data[key(i)].n,i);
  delete db.rows.get(snapDocId(id,key(7999))).sha256;
  await assert.rejects(snapshotBundle(db,id),/백업 자료/);
});

test("미등록 번호, 검증값 없는 구회차, 중복 항목, 다른 학년도와 개인 자료만 있는 회차는 보내지 않는다",async()=>{
  const db=memoryDb();
  db.rows.set("kd_roster",direct({}));
  db.rows.set("kd_accounts_public",direct({}));
  const empty=await take(db);
  await assert.rejects(snapshotBundle(db,empty));
  db.rows.set("kd_y2027__kd_tt",direct([1]));
  const id=await take(db,cut+1);
  for (const request of ["../other",undefined,id+"a"]) await assert.rejects(snapshotBundle(db,request));
  const current=structuredClone(db.rows);
  const meta="__snapmeta__"+id;
  for (const damage of [
    ()=>db.rows.delete(index), ()=>db.rows.delete(meta),
    ()=>delete db.rows.get(index).sha256,
    ()=>{db.rows.get(index).value=db.rows.get(index).value.replace('"count":3','"count":2');},
    ()=>{db.rows.get(meta).value=db.rows.get(meta).value.replace("kd_tt","kd_bb");},
    ()=>{db.rows.get(meta).updatedAt="이전 시각";},
    ()=>replaceManifest(db,id,entries=>entries.push(entries.at(-1))),
    ()=>replaceManifest(db,id,entries=>{entries.at(-1).key="../other";}),
  ]) {
    damage();
    await assert.rejects(snapshotBundle(db,id));
    for (const [k,v] of current) db.rows.set(k,structuredClone(v));
  }
});

test("일반 문서와 분할 자료 중 단 한 건의 누락·바꿔치기·검증 오류도 부분 성공으로 처리하지 않는다",async()=>{
  const db=memoryDb(), key="kd_y2027__kd_grades_semesters";
  db.rows.set("kd_staff_notices",direct([1]));
  split(db,key,["국어","수학","영어"],4);
  const id=await take(db);
  const body=snapDocId(id,"kd_staff_notices"), header=snapDocId(id,key);
  const chunk=snapDocId(id,chunkId(key,"set1",1));
  const current=structuredClone(db.rows);
  for (const [target,changes] of [
    [body,[null,{value:"[2]"},{value:"[2]",sha256:hash("[2]")},{snapOf:key},{snapAt:"other"},
      {updatedAt:"other"},{binary:true},{byteLength:1},{chunked:true}]],
    [header,[null,{batchId:"other"},{chunks:1},{byteLength:0},{encoding:"base64-binary"},{value:"[]"}]],
    [chunk,[null,{key:"other"},{index:0},{batchId:"other"},{data:""},{data:"YQ="},{data:"e31="},
      {data:"YWFhYQ=="},{binary:true}]],
  ]) for (const changeset of changes) {
    if (changeset) db.rows.set(target,{...current.get(target),...changeset});
    else db.rows.delete(target);
    await assert.rejects(snapshotBundle(db,id),/백업 자료/);
    db.rows.set(target,current.get(target));
  }
});

test("검증값과 총 크기가 맞아도 깨진 JSON·잘못된 문자·420KiB 초과 조각은 내보내지 않는다",async()=>{
  const key="kd_y2027__kd_tt";
  for (const bytes of [Buffer.from('{"비공개예시":'),Buffer.from([34,255,34]),
    Buffer.from(JSON.stringify("a".repeat(420*1024)))]) {
    const db=memoryDb();
    split(db,key,[0]);
    const id=await take(db);
    const header = db.rows.get(snapDocId(id,key));
    header.sha256=hash(bytes);
    header.byteLength=bytes.length;
    db.rows.get(snapDocId(id,chunkId(key,"set1",0))).data=bytes.toString("base64");
    replaceManifest(db,id,([entry])=>{entry.sha256=header.sha256;entry.bytes=bytes.length;});
    await assert.rejects(snapshotBundle(db,id),err=>/백업 자료/.test(err.message) && !err.message.includes("비공개예시"));
  }
});

test("내보내던 회차가 중간에 사라지면 새 회차의 자료를 섞거나 먼저 읽은 자료만 보내지 않는다",async()=>{
  const db=memoryDb();
  db.rows.set("kd_staff_notices",direct(["원본"]));
  const id=await take(db);
  db.onRead=()=>db.rows.delete(index);
  await assert.rejects(snapshotBundle(db,id));
});
