import test from "node:test";
import assert from "node:assert/strict";
import { driveRows, prepareDriveRestore } from "../src/driveRestore.js";
import { schoolStorageKey } from "../src/schoolYear.js";

const bundle = (data, year = 2026) => ({
  site:"kdtime", version:1, snapId:"test", year, exportedAt:`${year}-03-01T00:00:00+09:00`,
  data, count:Object.keys(data).length,
});
const clock = (t, now = "2026-12-01T00:00:00Z") => t.mock.timers.enable({apis:["Date"], now:Date.parse(now)});

// 실제 저장처럼 최신본에 모든 변경을 대조한 뒤 한 번에 반영한다.
function setup(live, backup, keys = Object.keys(backup.data)) {
  const events = [], copies = [];
  const prepare = (overrides = {}) => prepareDriveRestore({
    bundle:backup, year:backup.year, keys,
    inventory:async () => ({current:true, keys:Object.keys(live)}),
    read:async (key, fallback, options) => {
      assert.equal(options.throwOnError,true);
      return structuredClone(Object.hasOwn(live,key) ? live[key] : fallback);
    },
    ...overrides,
  });
  const actions = {
    confirm:() => { events.push("확인"); return true; },
    download:copy => { events.push("사본"); copies.push(structuredClone(copy)); },
    updateGroup:async (changes,options) => {
      assert.deepEqual(options,{requireLoaded:true, backupBeforeRestore:true});
      const values = changes.map(c => c.updater(live[c.key]));
      changes.forEach((c,i) => { live[c.key] = values[i]; });
      events.push("저장");
      return {ok:true, values};
    },
  };
  return {prepare, actions, events, copies};
}

test("직전 학년도는 조회만 허용하고 2027·2028년 3월 1일 자정에 이전 창의 복원을 중단한다", async t => {
  clock(t, "2027-02-28T14:59:59.999Z");
  for (const year of [2026,2027]) {
    if (year === 2027) t.mock.timers.setTime(Date.parse("2028-02-29T14:59:59.999Z"));
    const key = schoolStorageKey("kd_tt",year);
    const backup = bundle({[key]:{}},year);
    const {prepare,actions,events} = setup({},backup);
    const plan = await prepare();
    t.mock.timers.tick(1);
    await assert.rejects(plan.restore(actions), /학년도/);
    assert.deepEqual(events,[]);
    assert.equal(driveRows(backup,year+1)[0].key,key);
    await assert.rejects(prepare({year:year+1}), /읽기 전용/);
    assert.throws(() => driveRows(backup,year+2));
    assert.throws(() => driveRows(bundle({[key]:{}},year+1),year+1));
  }
});

test("누락·중복·빈 값, 다른 학년도나 허용되지 않은 키는 원본을 읽기 전에 거절한다", async t => {
  clock(t);
  const backup = bundle({kd_tt:{},kd_roster:null});
  const {prepare} = setup({},backup);
  assert.equal(driveRows(backup,2026).find(row => row.key === "kd_roster").empty,true);
  for (const keys of [null,[],["kd_tt","kd_tt"],["kd_rooms"],["kd_roster"]])
    await assert.rejects(prepare({keys,inventory:assert.fail}),/누락/);
  for (const patch of [{site:"other"},{count:3},{exportedAt:"2026-02-28T14:59:59Z"},
    {data:{kd_tt:{},kd_accounts:{}}},{data:{kd_tt:{},kd_y2027__kd_roster:{}}}])
    assert.throws(() => driveRows({...backup,...patch},2026));
});

test("현재 목록이 불완전하거나 도중에 원본이 사라지거나 읽지 못하면 미리보기를 중단한다", async t => {
  clock(t);
  const {prepare} = setup({kd_tt:{}},bundle({kd_tt:{}}));
  for (const result of [null,{current:false,keys:["kd_tt"]},{current:true,keys:["kd_accounts"]},{current:true,keys:[]}])
    await assert.rejects(prepare({inventory:async () => result}), /목록/);
  await assert.rejects(prepare({read:async () => undefined}),/목록/);
  await assert.rejects(prepare({read:async () => { throw new Error("읽기 실패"); }}),/읽기 실패/);
});

test("미리보기 그대로 두 번 확인하고 선택한 원본의 사본을 받은 뒤 한 번만 저장한다", async t => {
  clock(t);
  const live = {kd_tt:{v:"원본"},kd_rooms:{room:"교실"}};
  const backup = bundle({kd_tt:{v:"복원"},kd_meta:{v:1},kd_notices:[]});
  const {prepare,actions,events,copies} = setup(live,backup,["kd_tt","kd_meta"]);
  const plan = await prepare();
  assert.deepEqual(plan.missing,["교실 이름"]);
  assert.equal(plan.comparison.find(row => row.key === "kd_meta").before,null);
  backup.data.kd_tt.v = "미리보기 후 변경";
  const first = plan.restore(actions);
  await assert.rejects(plan.restore(actions),/이미/);
  assert.equal(await first,2);
  assert.deepEqual(events,["확인","사본","확인","저장"]);
  assert.deepEqual(copies[0].data,{kd_tt:{v:"원본"}});
  assert.equal(copies[0].year,2026);
  assert.deepEqual(live,{kd_tt:{v:"복원"},kd_rooms:{room:"교실"},kd_meta:{v:1}});
});

test("확인을 한 번이라도 취소하거나 안전 사본을 받지 못하면 저장하지 않는다", async t => {
  clock(t);
  const live = {kd_tt:{v:1}};
  const {prepare,actions,events} = setup(live,bundle({kd_tt:{v:2}}));
  for (const decisions of [[false],[true,false]]) {
    const plan = await prepare();
    assert.equal(await plan.restore({...actions,confirm:() => decisions.shift()}),0);
  }
  const plan = await prepare();
  await assert.rejects(plan.restore({...actions,download:async () => { throw new Error("다운로드 실패"); }}),/다운로드 실패/);
  assert.deepEqual(events,["사본","확인"]);
  assert.deepEqual(live,{kd_tt:{v:1}});
});

test("선택한 명단의 학번·이름 충돌과 미리보기 뒤 다른 교사의 수정을 감지해 묶음 전체를 보존한다", async t => {
  clock(t);
  const roster = name => ({"1-sem1":{"10101":{name}}});
  const live = {kd_roster:roster("예시 가"),kd_tt:{v:1}};
  const backup = bundle({kd_roster:roster("예시 나"),kd_tt:{v:2}});
  const {prepare,actions,events} = setup(live,backup);
  await assert.rejects((await prepare()).restore(actions),/이름/);
  backup.data.kd_roster = roster("예시 가");
  const plan = await prepare();
  live.kd_tt = {v:3};
  await assert.rejects(plan.restore(actions),/원본이 변경/);
  assert.ok(!events.includes("저장"));
  assert.deepEqual(live,{kd_roster:roster("예시 가"),kd_tt:{v:3}});
});

test("대입 한 학년을 복원할 때 전체본과 모든 학년 사본을 먼저 보관하고 다른 학년은 유지한다", async t => {
  clock(t);
  const base = "kd_grades_admission", parts = [1,2,3].map(g => base+"_grade_"+g);
  const all = [1,2,3].map(targetGrade => ({targetGrade,title:"기존"}));
  const live = {[base]:all,...Object.fromEntries(parts.map((key,i) => [key,[all[i]]]))};
  const before = structuredClone(live);
  const next = {targetGrade:2,title:"복원"};
  const {prepare,actions,copies} = setup(live,bundle({[parts[1]]:[next]}));
  const plan = await prepare();
  assert.equal(plan.comparison.length,4);
  assert.deepEqual(plan.missing,[]);
  assert.equal(await plan.restore(actions),1);
  assert.deepEqual(copies[0].data,before);
  assert.deepEqual(live[base],[all[0],next,all[2]]);
  assert.deepEqual(parts.flatMap(key => live[key]),live[base]);
});
