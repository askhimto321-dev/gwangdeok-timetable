import test from "node:test";
import assert from "node:assert/strict";
import { hideWithdrawn, reviewClassMove } from "../src/classPlacement.js";
import { previewTraining, markedTraining, trainingCounts, trainingChange, setTraining } from "../src/placementTraining.js";

const ids = Array.from({length: 14}, (_, i) => String(28001 + i));
const students = Object.fromEntries(ids.map((id, i) => [id, { name: "가상" + (i+1), cls: i < 4 ? 5 : (i === 4 ? 1 : i+1) }]));
const options = { students, grade: "2", roster: {}, marked: new Set(), gone: new Set() };
const plan = ids.slice(0,13);
const marked = new Set(plan);
const me = {id:"test",name:"검증"};
const empty = { students: {}, classes:{}, groups:[] };

test("위탁 예정 · 표 머리글과 연번은 제외하고 구학번으로 확인한다", () => {
  const table = ["연번\t구학번\t이 름\t성별", ...plan.map((id,i) => [i+1, id, students[id].name, i%2?"남":"여"].join("\t"))];
  const result = previewTraining(table.join("\r\n"), options);
  assert.deepEqual(result.add, plan);
  assert.equal(result.rows.length, 13);
  assert.deepEqual(previewTraining(plan.join(", "), options).add, plan);
  assert.deepEqual(previewTraining(plan.join("\n"), options).add, plan);
  assert.equal(trainingCounts(students, new Set(result.add))[5],4);
});
test("위탁 예정 · 중복, 학적 제외, 이미 표시, 이름이 다른 학생은 추가하지 않는다", () => {
  const result = previewTraining("１ ２８００１ 가상1 남\n28001\n28002 가상3\n28003\n28004\n28099\n38001\n2800\n280010\n가상5", {
    ...options, gone:new Set(["28003"]), marked:new Set(["28004"])
  });
  assert.deepEqual(result.add, ["28001"]);
  assert.deepEqual(result.rows.map(x => x.status), ["","중복","이름 불일치","학적 제외","이미 표시","명단에 없음","다른 학년","구학번 확인","구학번 확인","구학번 확인"]);
});
test("위탁 예정 · 기존 명단, 타 교사 표시, 조합과 메모를 보존하고 재입력해도 한 번만 센다", () => {
  const other = {id:"another",name:"기존"};
  const initial = { ...empty, students:{28001:{marks:{leader:[{byId:"another"}]},memos:[{text:"유지"}]}}, groups:[{id:"g"}] };
  const old = setTraining(initial, ["28002"], true, other, "1");
  const original = structuredClone(old);
  const added = setTraining(old, plan, true, me, "2");
  assert.deepEqual(markedTraining(students, added), marked);
  assert.deepEqual(setTraining(added,plan,true,me,"3"),added);
  assert.deepEqual(added.students["28002"],old.students["28002"]);
  assert.deepEqual(setTraining(added, plan, false, me, "4").students["28001"],initial.students["28001"]);
  assert.deepEqual(markedTraining(students, setTraining(added, plan, false, me, "4")),new Set(["28002"]));
  assert.deepEqual(added.groups,initial.groups);
  assert.deepEqual(old,original);
  assert.equal(JSON.stringify(added).includes("가상1"),false);
});
test("위탁 예정 · 이동, 같이 이동, 양방향 맞교환에서 반별 인원 변화를 대조한다", () => {
  const counts = trainingCounts(students, marked);
  for (const [swap,mates,expected] of [["",[],[3,2]], ["",["28002"],[2,3]], ["28005",[],[4,1]]]) {
    const {moves} = reviewClassMove({students}, {sid:"28001",to:1,swap,mates});
    const change = trainingChange(counts,marked,5,1,["28001",...mates],swap);
    assert.deepEqual(change.map(v => v.after),expected);
    const after = structuredClone(students);
    moves.forEach(m => {after[m.id].cls=m.to;});
    const totals = trainingCounts(after,marked);
    change.forEach(v => assert.equal(v.after,totals[v.cls]));
    assert.equal(Object.values(totals).reduce((a,b)=>a+b,0),13);
  }
  assert.deepEqual(trainingChange(counts,marked,5,14,["28001"],"28014").map(v=>v.after),[3,1]);
  assert.deepEqual(trainingChange(counts,marked,14,5,["28014"],"28001").map(v=>v.after),[1,3]);
});
test("위탁 예정 · 학적 제외는 화면에서만 빼고 다시 포함하면 표시를 복구한다", () => {
  const saved = setTraining(empty,plan,true,me,"1");
  const visible = hideWithdrawn({students}, new Set(["28001"]));
  assert.equal(markedTraining(visible.students,saved).size,12);
  assert.equal(trainingCounts(visible.students,marked)[5],3);
  assert.equal(markedTraining(students,saved).size,13);
});
