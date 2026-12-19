import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";
import { transform } from "esbuild";
import * as scope from "../src/yearScope.js";
import * as school from "../src/schoolYear.js";
import * as policy from "../src/backupPolicy.js";

// 화면 내부 함수 그대로 실행하되 브라우저와 실제 저장소에는 연결하지 않는다.
const source = await readFile(new URL("../src/AdminBackup.jsx", import.meta.url), "utf8");
const {code} = await transform(source + "\nexport {orderSnapshots,snapLabel,restorableKeys,snapshotRows,filteredRows,updatePick}", {loader:"jsx",format:"cjs"});
const imports = {"./yearScope.js":scope,"./schoolYear.js":school,"./backupPolicy.js":policy};
const module = {exports:{}};
runInNewContext(code, {module,require:key=>imports[key] || {}});
const {orderSnapshots,snapLabel,restorableKeys,snapshotRows,filteredRows,updatePick} = module.exports;
const byName = {field:"name",asc:true};

test("시점은 최신순이고 같은 분의 두 회차는 한국 시각과 예약·수동 구분을 함께 표시한다",()=>{
  const list = orderSnapshots([
    {id:"old",at:"2026-12-17T15:00:01.120Z",scheduled:true},
    {id:"new",at:"2026-12-17T15:00:01.900Z",scheduled:false},
  ]);
  assert.equal(list[0].id,"new");
  assert.equal(snapLabel(list[0]),"2026.12.18 00:00:01.900 · 수동");
  assert.equal(snapLabel(list[1]),"2026.12.18 00:00:01.120 · 예약");
});

test("선택 범위는 표시된 자료로 한정하고 이전 검색어로 고른 항목은 따로 확인한다",()=>{
  const grades = school.schoolStorageKey("kd_grades_semesters");
  const roster = school.schoolStorageKey("kd_roster");
  const other = school.schoolStorageKey("kd_roster",school.WORK_YEAR+1);
  const keys = [grades,roster,"kd_staff_notices",other,"kd_accounts"].map(key=>({key}));
  const rows = snapshotRows(restorableKeys({keys}));
  assert.equal(rows.length,3);
  const chosen = new Set([roster]);
  const visible = filteredRows(rows,"학 기성적","성적",chosen,byName);
  assert.equal(visible.length,1);
  const bulk = updatePick(chosen,visible,true);
  assert.deepEqual([...bulk],[roster,grades]);
  assert.deepEqual([...chosen],[roster]);
  assert.equal(filteredRows(rows,"","선택한 자료",bulk,byName).length,2);
  const search = filteredRows(rows,"KD_GRADES_","",bulk,byName);
  assert.deepEqual([...updatePick(bulk,search,false)],[roster]);
  assert.deepEqual([...updatePick(bulk,[],false)],[roster,grades]);
});

test("자료명은 반 번호를 숫자로 정렬하고 저장 시각이 없으면 양방향 모두 맨 뒤에 놓는다",()=>{
  const rows = snapshotRows([10,2,1].map(n=>({
    key:`kd_rec_hr_v1:${school.WORK_YEAR}:1-${n}`,
    updatedAt:n===2 ? null : new Date(2026,0,n).toISOString(),
  })));
  const order = sort => Array.from(filteredRows(rows,"","생기부",new Set(),sort),row=>Number(row.key.split("-").at(-1)));
  assert.deepEqual(order(byName),[1,2,10]);
  assert.deepEqual(order({field:"time",asc:false}),[10,1,2]);
  assert.deepEqual(order({field:"time",asc:true}),[1,10,2]);
});
