import test from "node:test";
import assert from "node:assert/strict";
import { filterPlacementRoster } from "../src/placementRosterFilters.js";
import { movableClasses } from "../src/classPlacement.js";

const students = {
  28101: { name: "가상가", cls: 1, no: 2, can: [1,2,3], gender: "남" },
  28102: { name: "가상나", cls: 2, no: 1, can: [1,2,3], gender: "여" },
  28201: { name: "가상다", cls: 1, no: 1, can: [1,3], gender: "여" },
  28202: { name: "가상라", cls: 3, no: 1, can: [], gender: "남" },
  28301: { name: "가상마", cls: 2, no: 2, can: null, gender: "남" },
};
const filters = [
  { key:"m", group:"gender", test: ([,x]) => x.gender === "남" },
  { key:"f", group:"gender", test: ([,x]) => x.gender === "여" },
  { key:"o81", group:"old", test: ([sid]) => sid.startsWith("281") },
  { key:"o82", group:"old", test: ([sid]) => sid.startsWith("282") },
  { key:"training", group:"mark", test: ([sid]) => sid.endsWith("01") },
  { key:"leader", group:"mark", test: ([sid]) => sid === "28102" },
  { key:"miss", group:"check", test: ([sid]) => sid.startsWith("282") },
];
function roster(options = {}) {
  return filterPlacementRoster({
    students, filters, current:1, all:false, query:"", selected:[], destination:0, classes:[1,2,3],
    oldLabel: id => Number(id.slice(1,3))+"-"+Number(id.slice(3)),
    nameOf:id => students[id].name, movable:id => movableClasses({students},id), ...options,
  });
}
const ids = view => view.list.map(([id]) => id);

test("이동할 반은 이름·학번·구반 번호 검색 중에도 유지한다", () => {
  for (const query of ["가상나","28102","81-2"]) {
    const view = roster({ query, destination:1 });
    assert.deepEqual(ids(view),["28102"]);
    assert.equal(view.to,1);
    assert.deepEqual(view.possible,[1,3]);
    assert.deepEqual([...view.counts.values()],[1,0,1]);
  }
  const miss = roster({ query:"가상다", destination:2 });
  assert.deepEqual(ids(miss),[]);
  assert.deepEqual(miss.possible,[3]);
  assert.deepEqual(ids(roster({query:"가상다"})),["28201"]);
});
test("구반 필터는 새 반 범위만 풀고, 이동 조건과 다른 필터를 함께 적용한다", () => {
  const view = roster({selected:["o81","o82","training","leader","f"],destination:3});
  assert.deepEqual(ids(view),["28102","28201"]);
  assert.equal(view.wide,true);
  assert.deepEqual(view.choices("old").map(x=>x.n),[1,1]);
  assert.deepEqual(view.choices("gender").map(x=>x.n),[1,2]);
  assert.deepEqual(ids(roster({selected:["o81","o82","training","leader","f","miss"],destination:3})),["28201"]);
});
test("반별 가능 인원과 실제 결과가 일치하고 배정된 반과 수강 불가 반은 제외한다", () => {
  const opts = { all:true, movable:id => id === "28101" ? [1,2,2] : movableClasses({students},id) };
  const view = roster(opts);
  assert.deepEqual([...view.counts.values()],[2,1,3]);
  for (const [c,n] of view.counts) {
    const filtered = roster({...opts,destination:c});
    assert.equal(filtered.list.length,n);
    assert.ok(filtered.list.every(([,x])=> x.cls!==c));
    assert.deepEqual(filtered.counts,view.counts);
  }
  assert.deepEqual(ids(roster({destination:2})),["28101"]);
  assert.deepEqual(ids(roster()),["28201","28101"]);
});
test("다른 조건으로 0명이 되어도 검색한 학생의 실제 이동 후보는 유지한다", () => {
  const v = roster({query:"가상가",selected:["f"]});
  assert.equal(v.list.length,0);
  assert.deepEqual(v.possible,[2,3]);
  assert.deepEqual(roster({query:"가상라"}).possible,[]);
  assert.deepEqual(roster({query:"학생없음"}).possible,[]);
  assert.equal(roster({destination:99}).to,0);
});
test("전체 학년에서도 학생별 이동 가능 여부를 한 번씩만 검사한다", () => {
  const seen = new Set();
  const v = roster({all:true,destination:2,movable:id=>{
    assert.ok(!seen.has(id)); seen.add(id); return [2,3];
  }});
  v.choices("old"); v.choices("gender");
  assert.equal(seen.size,5);
});
