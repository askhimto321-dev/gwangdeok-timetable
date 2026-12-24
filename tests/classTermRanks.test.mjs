import test from "node:test";
import assert from "node:assert/strict";
import { buildTermRanks, classAverageRows, orderTermRows } from "../src/classTermRanks.js";

function student(sid, classNumber, primary, grades) {
  const overall = Object.entries(grades).map(([key, value]) => ({ key, value }));
  return { sid, classNumber, gradeSystem: 5, overall: { primary }, trendsBy: { overall } };
}

const rows = [
  student("D", 2, null, { "2-2": 1.8 }),
  student("B", "01", 2, { "1-1": 3, "2-2": 2, "2-1": 2 }),
  student("A", 1, 2, { "1-1": 1, "1-2": 1, "2-1": 2 }),
  student("C", 2, 3, { "1-1": 2, "2-1": 3, "2-2": 1.8 }),
];

test("학기별로 해당 성적이 있는 학생만 순위를 매기고 누적은 원래 값을 쓴다", () => {
  const model = buildTermRanks(rows, "overall");
  assert.deepEqual(model.terms, ["1-1", "1-2", "2-1", "2-2"]);
  assert.deepEqual(Object.fromEntries(model.cumulative), { A:1, B:1, C:3 });
  assert.deepEqual(Object.fromEntries(model.ranks.get("1-1")), { A:1, C:2, B:3 });
  assert.deepEqual(Object.fromEntries(model.ranks.get("1-2")), { A:1 });
  assert.deepEqual(Object.fromEntries(model.ranks.get("2-2")), { C:1, D:1, B:3 });
  assert.equal(model.values.get("2-2").get("C"), 1.8);
  assert.equal(model.values.get("2-2").has("A"), false);
});

test("현재 반별로 매긴 순위는 같은 반만 선택해 매긴 순위와 같고 학년 순위와는 독립적이다", () => {
  const extra = student("E", "", 1, { "1-1": 1 });
  const classes = buildTermRanks([...rows, extra], "overall", { byClass: true });
  assert.equal(classes.cumulative.has("E"), false);
  assert.equal(classes.ranks.get("1-1").has("E"), false);
  for (const no of [1,2]) {
    const subset = rows.filter(row => Number(row.classNumber) === no);
    const local = buildTermRanks(subset, "overall");
    for (const { sid } of subset) {
      assert.equal(classes.cumulative.get(sid), local.cumulative.get(sid));
      for (const key of classes.terms) {
        assert.equal(classes.ranks.get(key).get(sid), local.ranks.get(key)?.get(sid));
      }
    }
  }
  const year = buildTermRanks(rows, "overall");
  assert.equal(year.ranks.get("2-2").get("B"), 3);
  assert.equal(classes.ranks.get("2-2").get("B"), 1);
});

test("교과 조합별로 실제 학기와 누적 성적을 구분하고 다른 조합으로 대체하지 않는다", () => {
  const science = { ...rows[1], coreScience: { primary: 1.75 },
    trendsBy: { ...rows[1].trendsBy, coreScience: [{ key: "2-1", value: 1.75 }] } };
  const model = buildTermRanks([science, { ...rows[2], trend: rows[2].trendsBy.overall }], "coreScience");
  assert.deepEqual(model.terms, ["2-1"]);
  assert.deepEqual(Object.fromEntries(model.cumulative), { B:1 });
  assert.deepEqual(Object.fromEntries(model.values.get("2-1")), { B:1.75 });
});

test("학기 순위 정렬은 동점이면 학번순, 빈 값은 마지막이며 원본 행과 순위를 바꾸지 않는다", () => {
  const original = structuredClone(rows);
  const model = buildTermRanks(rows);
  const ids = key => orderTermRows(rows, model, key).map(row => row.sid);
  assert.deepEqual(ids("2-2"), ["C","D","B","A"]);
  assert.deepEqual(ids("1-1"), ["A","C","B","D"]);
  assert.deepEqual(ids("rank"), ["A","B","C","D"]);
  assert.deepEqual(ids("sid"), ["A","B","C","D"]);
  assert.deepEqual(ids("3-1"), ids("rank"));
  assert.equal(model.ranks.get("2-2").get("B"), 3);
  assert.deepEqual(rows, original);
});

test("미산출·범위 밖 값은 순위에서 제외하고 9등급제 값은 유지한다", () => {
  const bad = student("A", 1, 0, { "1-1": null, "1-2": NaN, "2-1": 0, "2-2": 6 });
  const valid = { ...student("B", 1, 6, { "2-2": 6, "3-1": Infinity }), gradeSystem: 9 };
  const model = buildTermRanks([bad, valid]);
  assert.deepEqual(model.terms, ["2-2"]);
  assert.deepEqual(Object.fromEntries(model.ranks.get("2-2")), { B:1 });
  assert.deepEqual(orderTermRows([bad, valid], model, "rank"), [valid, bad]);
  assert.deepEqual(orderTermRows([valid, bad], model, "sid"), [bad, valid]);
  assert.deepEqual(buildTermRanks([]).terms, []);
});

test("반별 비교는 현재 반의 학기별 인원과 누적 인원을 따로 세고 빈 학기는 제외한다", () => {
  const classes = classAverageRows([...rows, student("E", null, 1, { "2-2": 1 })]);
  assert.deepEqual(classes, [
    { sid:"1", classNumber:"1", name:"1반", count:2, overall:{primary:2}, trendsBy:{ overall:[
      {key:"1-1", count:2, value:2}, {key:"1-2", count:1, value:1},
      {key:"2-1", count:2, value:2}, {key:"2-2", count:1, value:2},
    ] } },
    { sid:"2", classNumber:"2", name:"2반", count:1, overall:{primary:3}, trendsBy:{ overall:[
      {key:"1-1", count:1, value:2}, {key:"2-1", count:1, value:3}, {key:"2-2", count:2, value:1.8},
    ] } },
  ]);
  const model = buildTermRanks(classes);
  assert.equal(model.ranks.get("1-1").get("2"), 1);
  assert.equal(model.ranks.get("1-2").has("2"), false);
  assert.equal(model.ranks.get("2-2").get("2"), 1);
  assert.equal(model.cumulative.get("2"), 2);
});

test("선택한 교과 조합 반 평균은 소수 둘째 자리로 반올림한 뒤 동점과 미산출을 구분한다", () => {
  const entries = [[1,1.15],[1,1.16],[2,1.16],[10,1.17],[11,null]];
  const input = entries.map(([classNumber, value], i) => ({
    sid:String(i), classNumber, coreAll:{primary:value}, trendsBy:{coreAll:[{key:"1-1",value}]},
  }));
  const classes = classAverageRows(input, "coreAll");
  assert.deepEqual(classes.map(row => row.coreAll.primary), [1.16,1.16,1.17,null]);
  assert.equal(classes[3].count, 0);
  assert.deepEqual(classes[3].trendsBy.coreAll, []);
  const model = buildTermRanks(classes, "coreAll");
  assert.deepEqual(Object.fromEntries(model.cumulative), {"1":1,"2":1,"10":3});
  assert.deepEqual(model.ranks.get("1-1"), model.cumulative);
  assert.deepEqual(orderTermRows(classes.toReversed(), model, "sid").map(row => row.sid), ["1","2","10","11"]);
});
