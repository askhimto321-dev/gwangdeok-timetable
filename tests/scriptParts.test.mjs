import test from "node:test";
import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { clearExpiredScriptParts, clearScriptParts, readScriptPart, stageScriptFile } from "../netlify/lib/scriptParts.mjs";
import { MAX_FILE, READ_PART, unsealBundle } from "../src/driveCodec.js";

const jobId = () => randomBytes(32).toString("base64url");
const snapId = "20261219-1200-00000-aabbccddeeff";
const job = () => ({id:jobId(),snapId,key:randomBytes(32).toString("hex"),check:async()=>true});
const bundle = () => ({site:"kdtime",version:1,year:2026,exportedAt:"2026-12-19T03:00:00.000Z",
  snapId,data:{kd_staff_notices:["모의 자료 🌱"]},count:1});
const sha256 = b => createHash("sha256").update(b).digest("hex");

function memoryDb() {
  const rows = new Map();
  const collection = {
    doc:id=>({id}),
    where(key,op,val) {
      assert.ok((key==="jobId" && op==="==") || (key==="expiresAt" && op==="<=" && val instanceof Date));
      let limit=Infinity;
      return {
        limit(n) {limit=n;return this;},
        select(...mask) {
          assert.deepEqual(mask,key==="jobId" ? [] : ["jobId"]);
          const items=[...rows].filter(([,row])=>op==="==" ? row[key]===val : row[key]<=val);
          return {get:async()=>({docs:items.slice(0,limit).map(([id,row])=>({
            id,ref:{id},data:()=>Object.fromEntries(mask.map(k=>[k,row[k]])),
          }))})};
        },
      };
    },
  };
  const db = {
    rows,reads:0,writes:0,deletes:0,
    collection(name) {
      assert.equal(name,"kd_auth");
      return {doc(id) {
        assert.equal(id,"script_backup_v1");
        return {collection(name) {assert.equal(name,"pieces");return collection;}};
      }};
    },
    async getAll(...refs) {
      db.reads++;
      assert.ok(refs.length>0 && refs.length<=4);
      const docs=refs.reverse().map(({id})=>({id,exists:rows.has(id),data:()=>rows.get(id)}));
      return db.onRead?.(docs) ?? docs;
    },
    batch() {
      const sets=[],drops=[];
      return {
        set(ref,value) {sets.push([ref.id,value]);},
        delete(ref) {drops.push(ref.id);},
        async commit() {
          assert.ok(sets.length<=4 && drops.length<=8);
          for (const [id,value] of sets) rows.set(id,value);
          for (const id of drops) rows.delete(id);
          db.deletes+=drops.length;
          if (sets.length) {db.writes++;db.afterWrite?.();}
        },
      };
    },
  };
  return db;
}

test("역순으로 받은 조각도 같은 .kdt로 다시 열리며 복구 키와 평문은 저장하지 않는다",async()=>{
  const db=memoryDb(), args=job(), data=bundle();
  data.data.kd_staff_notices.push(randomBytes(READ_PART+65536).toString("base64"));
  const start=Date.now();
  const {year,count,parts}=await stageScriptFile(db,args,{collect:async (store,id)=>{
    assert.equal(store,db);
    assert.equal(id,args.snapId);
    return data;
  }});
  assert.deepEqual([year,count,parts.length,parts[0].size,db.writes,db.rows.size],[2026,1,2,READ_PART,2,5]);
  for (const row of db.rows.values()) {
    assert.deepEqual(Object.keys(row).sort(),["data","expiresAt","index","jobId","sequence"]);
    assert.equal(row.jobId,args.id);
    assert.ok(row.expiresAt instanceof Date && row.expiresAt-7*86400000>=start && row.expiresAt-7*86400000<=Date.now());
    assert.ok(Buffer.isBuffer(row.data) && row.data.length<=768*1024);
    assert.ok(!row.data.includes("모의 자료") && !row.data.includes(args.key) && !row.data.includes(args.snapId));
    const ms=+row.expiresAt;
    row.expiresAt={toMillis:()=>ms};
  }
  const encoded=[];
  for (const [i,part] of parts.entries()) {
    const text=await readScriptPart(db,args.id,i,part);
    const bytes=Buffer.from(text,"base64");
    assert.ok(bytes.toString("base64")===text);
    assert.deepEqual(part,{size:bytes.length,sha256:sha256(bytes)});
    assert.ok(text===await readScriptPart(db,args.id,i,part));
    encoded.push(text);
  }
  const file=Buffer.from(encoded.join(""),"base64");
  assert.equal(sha256(JSON.stringify((await unsealBundle(file,args.key)).bundle)),sha256(JSON.stringify(data)));
  await assert.rejects(unsealBundle(file,job().key));
  db.onRead=docs=>[docs[0],...docs.slice(0,-1)];
  await assert.rejects(readScriptPart(db,args.id,0,parts[0]));
});

test("작업·회차·키·허용 목록·봉인 전후 원본이 잘못됐으면 전송 조각을 쓰지 않는다",async()=>{
  const db=memoryDb(), args=job();
  let collected=false;
  for (const patch of [{id:"other/path"},{id:args.id+"a"},{key:"x".repeat(64)},{snapId:"../snap"},
    {check:null},{check:async()=>false},{check:async()=>{throw new Error("취소");}}]) {
    await assert.rejects(stageScriptFile(db,{...args,...patch},{collect:()=>{collected=true;return bundle();}}));
  }
  assert.equal(collected,false);
  for (const patch of [{snapId:snapId.slice(0,-1)+"0"},{data:{kd_accounts:[]}},
    {year:2027},{count:2},{data:{kd_staff_notices:[undefined]}}]) {
    await assert.rejects(stageScriptFile(db,args,{collect:()=>({...bundle(),...patch})}));
  }
  assert.equal(db.writes,0);
});

test("저장 직전 취소, 쓰기 응답 유실, 저장 후 연결 해제 시 해당 작업만 회수한다",async()=>{
  const db=memoryDb(), first=job();
  const {parts}=await stageScriptFile(db,first,{collect:bundle});
  for (const mode of ["before","lost","after","throw"]) {
    const args=job();
    let calls=0,committed=false;
    args.check=async()=>{
      if (committed && mode==="throw") throw new Error("취소");
      return !committed && !(mode==="before" && ++calls===3);
    };
    db.afterWrite=()=>{
      committed=true;
      if (mode==="lost") throw new Error("모의 내부 오류");
    };
    await assert.rejects(stageScriptFile(db,args,{collect:bundle}),err=>!err.message.includes("모의 내부 오류"));
    assert.equal(committed,mode!=="before");
    assert.equal(db.rows.size,1);
    assert.ok(await readScriptPart(db,first.id,0,parts[0]));
  }
});

test("최대 크기와 순서를 벗어난 요청은 조회 전 거부하고 만료·누락·변조 조각은 반환하지 않는다",async()=>{
  const db=memoryDb(), args=job();
  const {parts:[part]}=await stageScriptFile(db,args,{collect:bundle});
  for (const [i,size] of [[-1,1],[0.5,1],["0",1],[22,1],[21,MAX_FILE-21*READ_PART+1],
    [0,READ_PART+1],[0,0],[0,1.5]]) await assert.rejects(readScriptPart(db,args.id,i,{...part,size}));
  await assert.rejects(readScriptPart(db,"../",0,part));
  await assert.rejects(readScriptPart(db,args.id,0,{...part,sha256:"x"}));
  assert.equal(db.reads,0);
  const [[id,row]]=[...db.rows];
  await assert.rejects(readScriptPart(db,args.id,0,{...part,sha256:"0".repeat(64)}));
  await assert.rejects(readScriptPart(db,args.id,0,{...part,size:part.size-1}));
  for (const patch of [{jobId:jobId()},{sequence:1},{index:1},{data:Buffer.alloc(part.size)},
    {data:row.data.toString("base64")},{expiresAt:new Date(0)},{expiresAt:null}]) {
    db.rows.set(id,{...row,...patch});
    await assert.rejects(readScriptPart(db,args.id,0,part));
  }
  db.rows.delete(id);
  await assert.rejects(readScriptPart(db,args.id,0,part));
});

test("작업 정리는 고아 조각까지 지우고 만료 정리는 한 번에 120개만 삭제한다",async()=>{
  const db=memoryDb(), a=jobId(), b=jobId();
  const seed=(id,i,expiresAt)=>db.rows.set("kdt_"+id+"_"+Math.floor(i/4)+"_"+i%4,{jobId:id,expiresAt});
  for (let i=0;i<65;i++) for (const id of [a,b]) seed(id,i,new Date(0));
  seed(b,65,new Date(Date.now()+86400000));
  db.rows.set("other",{jobId:a,expiresAt:new Date(0)});
  db.rows.set("kdt_"+b+"_99_0",{jobId:a,expiresAt:new Date(0)});
  await assert.rejects(clearScriptParts(db,""));
  await clearExpiredScriptParts(db);
  assert.equal(db.deletes,120);
  await clearScriptParts(db,a);
  await clearScriptParts(db,a);
  assert.equal(db.deletes,125);
  await clearExpiredScriptParts(db);
  assert.equal(db.deletes,130);
  assert.deepEqual([...db.rows.keys()],["kdt_"+b+"_16_1","other","kdt_"+b+"_99_0"]);
});
