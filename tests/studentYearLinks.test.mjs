import assert from "node:assert/strict";
import test from "node:test";
import { buildStudentYearLinks } from "../src/studentYearLinks.js";

const person = name => ({ name });
const previousRoster = {
  "1-sem1": { 10101: person("예시 A"), 10102: person("예시 B"), 10103: person("예시 A") },
  "1-sem2": { 10101: { name: "예시 A ", class: 1, number: 1 } },
  "2-sem2": { 20202: person("예시 C") },
};
const currentRoster = {
  "1-sem1": { 10101: person("예시 A") },
  "2-sem1": { 20501: person("예시 A"), 20502: person("예시 B"), 20503: person("예시 A") },
  "3-sem1": { 31002: person("예시 C") },
};
const build = (pairs, changes = {}) => buildStudentYearLinks({ previousYear: 2026, previousRoster, currentRoster, pairs, ...changes });

test("구학번과 신학번을 직접 지정한 학생만 연결하고 원본과 이름은 저장하지 않는다", () => {
  const source = JSON.stringify({ previousRoster, currentRoster });
  const result = build([[10101, " 20503 "], ["20202", "31002"]]);
  assert.deepEqual(result, {
    previousYear: 2026, year: 2027, count: 2,
    ids: { 20503: "sy2026-10101", 31002: "sy2026-20202" },
    links: [
      { oldSid: "10101", newSid: "20503", studentId: "sy2026-10101" },
      { oldSid: "20202", newSid: "31002", studentId: "sy2026-20202" },
    ],
  });
  assert.equal(JSON.stringify({ previousRoster, currentRoster }), source);
});

test("연속 진급 시 기존 ID를 유지하고 동명이인과 재사용 학번을 분리한다", () => {
  const first = build([[10101, 20501], [10103, 20503]]);
  const next = build([[20501, 30101], [10101, 20501]], {
    previousYear: 2027, previousRoster: currentRoster, previousIds: first.ids,
    currentRoster: { "2-sem1": { 20501: person("예시 A") }, "3-sem1": { 30101: person("예시 A") } },
  });
  assert.equal(next.ids[30101], first.ids[20501]);
  assert.notEqual(first.ids[20501], first.ids[20503]);
  assert.notEqual(next.ids[20501], first.ids[20501]);
});

test("구학번과 신학번 어느 방향으로든 중복이 있으면 전체를 반영하지 않는다", () => {
  for (const pair of [[10103, 20501], [10101, 20503], [10101, 20501]]) {
    assert.throws(() => build([[10101, 20501], pair]), /2행.*중복/);
  }
  assert.throws(() => build([[10101, 20501]], { previousIds: { 10101: "A", 10103: "A" } }), /중복/);
  assert.throws(() => build([[10101, 20501]], { previousIds: { 10103: "sy2026-10101" } }), /중복/);
  assert.throws(() => build([[10101, 20501]], { previousIds: { 10101: "" } }), /누락/);
});

test("명단 누락, 이름 불일치, 학기 간 충돌, 잘못된 반·번호를 거절한다", () => {
  assert.throws(() => build([[10104, 20501]]), /2026학년도 명단/);
  assert.throws(() => build([[10101, 20504]]), /2027학년도 명단/);
  assert.throws(() => build([[10101, 20502]]), /이름이 일치하지/);
  assert.throws(() => build([[10101, 20501]], {
    currentRoster: { ...currentRoster, "2-sem2": { 20501: person("예시 B") } },
  }), /1·2학기/);
  for (const item of [{ name: "" }, { name: "예시 A", class: 2 }, { name: "예시 A", number: 2 }, { name: "예시 A", sid: 20502 }]) {
    assert.throws(() => build([[10101, 20501]], { currentRoster: { "2-sem1": { 20501: item } } }), /반·번호/);
  }
});

test("빈 표·불완전한 행·학번 형식·학년 변화·학년도를 검증한다", () => {
  for (const pairs of [null, [], [[]], [[10101]], [[10101, 20501, ""]]]) assert.throws(() => build(pairs));
  for (const id of [0, 10100, 10001, 13101, 201, -10101, "10101a", [10101], null]) {
    assert.throws(() => build([[id, 20501]]), /5자리/);
  }
  for (const grade of [10101, 31002]) assert.throws(() => build([[10101, grade]]), /한 학년/);
  assert.throws(() => build([[10101, 20501]], { previousYear: 2026.5 }), /학년도/);
  assert.throws(() => build([[10101, 20501]], { previousRoster: null }), /명단/);
});

test("보관된 간단 학기 표기를 연결하되, 다른 표기와 이름이 충돌하면 중단한다", () => {
  const old = { "1-2": { 10101: person("예시 A") } };
  const now = { "2-1": { 20501: person("예시 A") } };
  const pair = [[10101, 20501]];
  assert.equal(build(pair, { previousRoster:old, currentRoster:now }).count, 1);
  assert.equal(build(pair, { previousRoster:{...previousRoster, ...old} }).count, 1);
  assert.throws(() => build(pair, { currentRoster:{ ...currentRoster, "2-1":{20501:person("예시 B")} } }), /이름/);
  for (const invalid of [null, [], false]) {
    assert.throws(() => build(pair, { previousRoster:{...old, "1-sem2":invalid} }), /명단/);
  }
  for (const corrupt of [{class:[1]}, {number:true}]) {
    assert.throws(() => build(pair, { previousRoster:{"1-2":{10101:{...person("예시 A"), ...corrupt}}} }), /반·번호/);
  }
});
