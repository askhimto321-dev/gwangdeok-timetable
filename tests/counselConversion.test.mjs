import test from "node:test";
import assert from "node:assert/strict";
import { counselGrade, counselRawGrade, CONVERSION_GROUPS, readPreference, statisticalComparisonRow, selectConversion } from "../src/counselConversion.js";

const student = { gradeSystem:5, grade5:2, grade5ByGroup:{ 전교과:2, 국수영사과:2.5, 국수영과:3, 국수영사:4 } };
const data = { conversions:[2, 2.5, 3, 4].map(n => [n, null, "", n + 1, "", n + 1.25, "", n + 1.5, "", n + 1.75]) };
const stat = group => ({method:"statistical", group});

test("상담 환산은 해당 교과 조합의 원등급과 통계 열을 함께 바꾼다", () => {
  for (const [i,group] of CONVERSION_GROUPS.entries()) {
    const result = counselGrade(data, student, stat(group));
    assert.equal(result.raw, student.grade5ByGroup[group]);
    assert.equal(result.value, [3,3.75,4.5,5.75][i]);
    assert.equal(counselGrade(null, student, {method:"legacy",group}).value, 3);
  }
});

test("선택한 교과 또는 통계표가 비어 있으면 다른 교과·기존 환산을 쓰지 않는다", () => {
  const pref = stat("국수영과");
  const empty = { ...student, grade5ByGroup:{전교과:2} };
  assert.equal(counselRawGrade(empty,pref), null);
  assert.equal(counselGrade(data,empty,pref).value, null);
  for (const conversions of [null, [], [null], [[3,0,"",4]], [[3,0,"",4,"",4,"",10]]]) {
    assert.equal(counselGrade({conversions},student,pref).value, null);
  }
});

test("9등급제 학생은 기존·통계 선택과 관계없이 전교과 원등급을 쓴다", () => {
  for (const grade9 of [1, 2.99, 3, 6.22, 9, null]) {
    for (const pref of [stat("국수영과"),{method:"legacy",group:"전교과"}]) {
      const result = counselGrade(data, { ...student, gradeSystem:9, grade9 }, pref);
      assert.equal(result.value, grade9);
      assert.equal(result.method, "native");
    }
  }
});

test("저장값에는 환산 방식과 교과 조합만 남기고 저장이 불가능해도 오류가 없다", () => {
  let stored;
  globalThis.window = {localStorage:{setItem:(_,value) => { stored = JSON.parse(value); }}};
  try {
    selectConversion("statistical","국수영사");
    assert.deepEqual(stored,stat("국수영사"));
    selectConversion("legacy");
    assert.deepEqual(stored,{method:"legacy",group:"국수영사"});
    window.localStorage.setItem = () => { throw Error("blocked"); };
    assert.doesNotThrow(() => selectConversion("statistical","전교과"));
  } finally {
    delete globalThis.window;
  }
});

test("이전 자동 저장은 통계로 시작하고 이번에 직접 고른 기존 환산은 유지한다", () => {
  const saved = new Map();
  const previous = "kd_susi_navi_conversion_pref_v1";
  const key = "kd_susi_navi_conversion_pref_v2";
  globalThis.window = {localStorage:{getItem:k => saved.get(k) ?? null, setItem:(k,v) => saved.set(k,v)}};
  try {
    assert.deepEqual(readPreference(),stat("전교과"));
    saved.set(previous, JSON.stringify({method:"legacy", group:"국수영과"}));
    assert.deepEqual(readPreference(),stat("전교과"));
    assert.equal(saved.has(key),false);
    saved.set(previous, JSON.stringify(stat("국수영사과")));
    assert.deepEqual(readPreference(),stat("국수영사과"));
    selectConversion("legacy", "국수영과");
    assert.deepEqual(readPreference(), {method:"legacy", group:"국수영과"});
    assert.deepEqual(JSON.parse(saved.get(previous)),stat("국수영사과"));
    saved.set(key,"{");
    assert.deepEqual(readPreference(),stat("전교과"));
  } finally {
    delete globalThis.window;
  }
});

test("성적 비교는 조합마다 대응하는 통계 열만 사용하고 원본과 순위 자료를 보존한다", () => {
  const metrics = [["overall","전교과"],["coreAll","국수영사과"],["coreSocial","국수영사"],["coreScience","국수영과"]];
  const source = {
    gradeSystem:5, latestPrimary:2.5, latestConverted:4, trend:[{key:"1-1",value:2.5}],
    ...Object.fromEntries(metrics.map(([key,group])=>[key,{primary:student.grade5ByGroup[group],converted:7}]))
  };
  const before = structuredClone(source);
  const result = statisticalComparisonRow(source,data,metrics);
  assert.deepEqual(metrics.map(([key])=>result[key].converted), [3,3.75,5.75,4.5]);
  assert.equal(result.latestConverted,3.5);
  assert.deepEqual(metrics.map(([key])=>result[key].primary), [2,2.5,4,3]);
  assert.equal(result.trend,source.trend);
  assert.deepEqual(source,before);
  const missing = statisticalComparisonRow(source,null,metrics);
  assert.equal(missing.latestConverted,null);
  assert.ok(metrics.every(([key])=>missing[key].converted === null));
  const native = {...source,gradeSystem:9};
  assert.equal(statisticalComparisonRow(native,data,metrics),native);
});
