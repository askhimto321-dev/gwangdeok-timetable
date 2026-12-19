import test from "node:test";
import assert from "node:assert/strict";
import { checkRosterNames, calendarCarry, preventionSemester, restoreSelection, restoreKeys } from "../src/rolloverSafety.js";

test("진급 직전 입력한 행사와 윤일을 중복 없이 옮기며 기존 날짜·일정·미저장 행을 보존한다",()=>{
  const prior={sem1Start:"2027-03-03",sem2Start:"2027-08-20",events:[
    {id:"a",date:"2027-02-28",label:"종료"},
    {id:"b",date:"2027-02-28",endDate:"2027-03-02",label:"준비"},
    {id:"c",date:"2027-03-02",label:"개학식"},
    {id:"j",date:"2028-02-29",label:"점검"},
    {id:"k",date:"2028-03-01",label:"다음"},
  ]};
  const current={sem1Start:"2027-03-02",sem2Start:"",events:[
    {id:"b",date:"2027-03-02",label:"개학식",kind:"직접 입력"},{id:"d",label:"작성 중"}]};
  const before=structuredClone({prior,current});
  const got=calendarCarry(prior,current,2027);
  assert.equal(got.count,2);assert.equal(got.skipped,1);
  assert.deepEqual(got.starts,{sem2Start:prior.sem2Start});
  assert.deepEqual(got.events.slice(0,2),current.events);
  assert.equal(new Set(got.events.map(e=>e.id)).size,4);
  assert.equal(calendarCarry(prior,got,2027).count,0);
  assert.deepEqual({prior,current},before);
});
test("최성보는 UTC 날짜와 상관없이 한국 기준 자정에 대상 학기를 전환한다",()=>{
  for(const time of ["2027-02-28","2028-02-29","2029-02-28"]){
    const after=Date.parse(time+"T15:00:00Z");
    assert.equal(preventionSemester(new Date(after-1)),"2");
    assert.equal(preventionSemester(new Date(after)),"1");
  }
});
test("여러 자료 복원은 전체 읽기와 검사를 마친 경우에만 한 번 실행한다",async()=>{
  let reads=0,calls=0;
  const chosen=["kd_roster","kd_tt"].map(key=>({key:"kd_y2027__"+key}));
  const before={[chosen[0].key]:{},[chosen[1].key]:[1]};
  const incoming={[chosen[0].key]:{"1-sem1":{"10101":{name:"예시"}}},[chosen[1].key]:[2]};
  const opts={year:2027,chosen,before,id:"mock",read:async(_,row)=>{reads++;return incoming[row.key];},
    updateGroup:async(changes,o)=>{
      calls++;assert.equal(o.backupBeforeRestore,true);
      return {ok:true,values:changes.map(c=>c.updater(before[c.key]))};
    }};
  for(const key of ["kd_roster",chosen[0].key,"kd_accounts","kd_volunteer_v1:2026"])
    await assert.rejects(restoreSelection({...opts,chosen:[chosen[0],{key}]}));
  assert.equal(reads,0);
  await assert.rejects(restoreSelection({...opts,read:async()=>{if(++reads===2)throw new Error("중단");return [2];}}));
  assert.equal(calls,0);
  await assert.rejects(restoreSelection({...opts,updateGroup:async c=>c[1].updater([9])}),/원본이 변경/);
  assert.equal(await restoreSelection(opts),2);
  assert.equal(calls,1);
});

test("학년별 대입 자료 복원은 다른 학년을 보존하고 전체본과 사본을 함께 대조한다",async()=>{
  for (const base of ["kd_grades_admission","kd_grades_admission_docs"]) {
    const ids=[1,2,3].map(g=>base+"_grade_"+g);
    const all=ids.map((_,i)=>({title:"예시",targetGrade:i+1}));
    const before={ [base]:all, [ids[0]]:[all[0]], [ids[2]]:[all[2]] };
    const chosen=[{key:ids[1]}];
    assert.deepEqual(new Set(restoreKeys(chosen)),new Set([base,...ids]));
    let count=0;
    const changed={title:"수정",targetGrade:2};
    const run=(selection,original,incoming)=>restoreSelection({
      chosen:selection,before,read:async(_,r)=>incoming[r.key],updateGroup:async changes=>{
        const values=changes.map(c=>c.updater(original[c.key]));
        const next=Object.fromEntries(changes.map((c,i)=>[c.key,values[i]]));
        assert.deepEqual(next[base],[all[0],changed,all[2]]);
        assert.deepEqual(ids.flatMap(k=>next[k]),next[base]);
        count++;
        return {ok:true,values};
      }});
    const data={[ids[1]]:[changed]};
    assert.equal(await run(chosen,before,data),1);
    await assert.rejects(run(chosen,{...before,[ids[2]]:[]},data),/원본이 변경/);
    await assert.rejects(run([...chosen,{key:base}],before,{...data,[base]:all}),/대조/);
    await assert.rejects(run(chosen,before,{[ids[1]]:[all[0]]}),/대조/);
    assert.equal(await run([{key:base}],before,{[base]:[all[0],changed,all[2]]}),1);
    assert.equal(count,2);
  }
});

test("이름이 다른 학생의 학적 명단에 기존 학번으로 저장된 수강·상담 자료를 연결하지 않는다",()=>{
  const roster={"10101":{name:" 모의 가 "}};
  assert.doesNotThrow(()=>checkRosterNames(roster,{"10101":{name:"모의 가".normalize("NFD")},"10102":{name:"모의 나"}}));
  assert.throws(()=>checkRosterNames(roster,{"10101":{name:"모의 나"}}),/다른 이름/);
  assert.equal(roster["10101"].name," 모의 가 ");
});

const example = {name:"예시 가", class:1, number:1, gender:"여"};
const sampleRoster = {"1-sem1":{"10101":example}, "1-sem2":{"10101":{name:"예시 가"}}};
function rosterRestore({year=2028, bundle=false, current, incoming, confirmRosterLoss, live=current}) {
  const roster = year===2026?"kd_roster":`kd_y${year}__kd_roster`;
  const keys = bundle? [roster.replace("kd_roster","kd_tt"),roster]: [roster];
  const before = {[roster]:current};
  const saved = [];
  const promise = restoreSelection({
    year, chosen:keys.map(key=>({key})), before, id:bundle?"snapshot":undefined, confirmRosterLoss,
    read:async (_,row)=> row.key===roster ? incoming : {"1-sem1":{}},
    updateGroup:async (changes,options)=>{
      assert.equal(options.backupBeforeRestore,true);
      const values=changes.map(c=>c.updater(c.key===roster?live:undefined));
      saved.push(...values);
      return {ok:true,values};
    },
  });
  return {promise,saved};
}

test("학생 명단 단건·일괄 복원은 학년도별 저장 이름을 확인하고 빈 원본을 정상 명단으로 복구한다",async()=>{
  for (const year of [2026,2027,2028]) for (const bundle of [false,true]) {
    for (const current of [undefined,null,{},{"1-sem1":{}},sampleRoster]) {
      const incoming = {"1-1":{"10101":{...example,name:"  예시 가 ".normalize("NFD"),sid:10101,class:"01"}},
        "1-sem2":{"10101":{name:"예시 가"},"10102":{name:"예시 나"}}};
      const copy=structuredClone(incoming);
      const {promise,saved}=rosterRestore({year,bundle,current,incoming,confirmRosterLoss:()=>assert.fail("감소 없음")});
      assert.equal(await promise,bundle?2:1);
      assert.deepEqual(saved.at(-1),{"1-sem1":incoming["1-1"],"1-sem2":incoming["1-sem2"]});
      assert.deepEqual(incoming,copy);
    }
  }
});

test("학번 소유자가 달라지거나 같은 학번의 학기별 이름이 다르면 다른 복원 대상도 저장하지 않는다",async()=>{
  const other={"10101":{name:"예시 나"}};
  for (const bundle of [false,true]) for (const incoming of [
    {"1-sem1":other},{"1-2":other},{"1-sem1":sampleRoster["1-sem1"],"1-sem2":other},
  ]) {
    const {promise,saved}=rosterRestore({bundle,current:{"1-sem1":sampleRoster["1-sem1"]},incoming,confirmRosterLoss:()=>true});
    await assert.rejects(promise,/이름/);
    assert.deepEqual(saved,[]);
  }
});

test("비었거나 손상된 학생 명단 및 학년·반·번호가 다른 명단은 단건·일괄 복원 모두 거부한다",async()=>{
  for (const bundle of [false,true]) for (const incoming of [
    null,[],{},{"1-sem1":{}},{"1-sem1":null},{"1-sem1":[]},{"1-sem3":{"10101":example}},
    {"1-sem1":{"20101":example}},{"1-sem1":{"10000":{name:"예시"}}},{"1-sem1":{"1011":example}},
    {"1-1":{"10101":example},"1-sem1":{"10102":{name:"다른 행"}}},
    ...[null,{},[],{name:123},{name:"  "},{...example,sid:10102},{...example,class:2},
      {...example,number:2},{...example,number:true},{...example,class:[1]}].map(row=>({"1-sem1":{"10101":row}})),
  ]) {
    const {promise,saved}=rosterRestore({bundle,current:sampleRoster,incoming,confirmRosterLoss:()=>true});
    await assert.rejects(promise,/명단/);
    assert.deepEqual(saved,[]);
  }
});

test("명단 복원 후 학생 수가 같아도 학기별로 빠지는 학번은 사전 확인하며 취소하거나 도중 원본이 바뀌면 전체 중단한다",async()=>{
  const incoming={"1-sem1":{"10102":{name:"예시 나"}}};
  for (const bundle of [false,true]) {
    const options={bundle,incoming,current:sampleRoster};
    const unconfirmed=rosterRestore(options);
    await assert.rejects(unconfirmed.promise,/확인/);
    assert.deepEqual(unconfirmed.saved,[]);
    const cancelled=rosterRestore({...options,confirmRosterLoss:message=>{
      assert.match(message,/1학년 1학기.*제외 1명/);
      assert.match(message,/1학년 2학기.*제외 1명/);
      assert.doesNotMatch(message,/10101|예시/);
      return false;
    }});
    assert.equal(await cancelled.promise,0);
    assert.deepEqual(cancelled.saved,[]);
    const confirmed=rosterRestore({...options,confirmRosterLoss:()=>true});
    assert.equal(await confirmed.promise,bundle?2:1);
    assert.deepEqual(confirmed.saved.at(-1),incoming);
    const changed=rosterRestore({...options,confirmRosterLoss:()=>true,live:{"1-sem1":{"10101":{name:"변경"}}}});
    await assert.rejects(changed.promise,/원본이 변경/);
    assert.deepEqual(changed.saved,[]);
  }
});
