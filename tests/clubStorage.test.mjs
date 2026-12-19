import test from "node:test";
import assert from "node:assert/strict";
import { WORK_YEAR } from "../src/schoolYear.js";
import { loadClub, saveClub, emptyClub } from "../src/clubStorage.js";

test("동아리 읽기에 실패하거나 저장값이 손상되면 빈 목록으로 처리하지 않는다", async()=>{
  await assert.rejects(loadClub(async (key, fallback, opts)=>{
    assert.equal(opts.throwOnError, true);
    throw new Error("연결 실패");
  },WORK_YEAR),/연결 실패/);
  for (const bad of [null, false, {}, {students:[],clubs:{}}]) {
    await assert.rejects(loadClub(async()=>bad,WORK_YEAR),/명단/);
  }
  await assert.rejects(loadClub(async()=>emptyClub,WORK_YEAR-1),/학년도/);
});

test("동아리 저장 실패를 성공으로 표시하지 않고, 다른 반에서 바꾼 정보는 서버 결과에 남긴다", async()=>{
  const edit = doc=>({...doc, fix:{...doc.fix,수학:"담당 A"}});
  await assert.rejects(saveClub(async()=>({ok:false,error:"미저장"}),WORK_YEAR,emptyClub,edit),/미저장/);
  const latest={ ...emptyClub,fix:{과학:"담당 B"}, students:[{name:"모의 학생"}] };
  const result=await saveClub(async(key,fallback,fn,options)=>{
    assert.equal(options.requireLoaded,true);
    return {ok:true,value:fn(latest)};
  },WORK_YEAR,emptyClub,edit);
  assert.deepEqual(result,{...latest,fix:{수학:"담당 A",과학:"담당 B"}});
  await assert.rejects(saveClub(async(k,f,fn)=>({ok:true,value:fn({...latest, fix:{수학:"담당 C"}})}),
    WORK_YEAR,emptyClub,edit),/변경/);
});
