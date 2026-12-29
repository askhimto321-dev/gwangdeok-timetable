import test from "node:test";
import assert from "node:assert/strict";
import { mergeActivities, checkRecordText } from "../src/recordText.js";
import { activityReview, issueSig } from "../src/recordReview.js";

const acts = [{id:"a"}, {id:"b"}, {id:"c"}];
function review(texts, accepted = []) {
  return activityReview(acts, texts, checkRecordText(mergeActivities(acts, texts)), accepted);
}

test("총합본의 위치를 빈 활동과 원문 앞뒤 공백까지 고려해 찾는다", () => {
  const texts = {a:"  직접 관찰함.  ", b:" \n ", c:"  \n 자료를 읽고 XYZ 및 XYZ 용어를 정리함. "};
  const [row] = review(texts);
  assert.equal(row.activity, 2);
  assert.equal(row.count, 2);
  assert.equal(row.offset, texts.c.indexOf("XYZ"));
  assert.equal(texts.c.slice(row.offset,row.offset + row.match.length), "XYZ");
});

test("같은 단어는 활동별로 묶고, 학생별 인정과 취소에는 기존 키를 사용한다", () => {
  const texts = {a:"XYZ 사례를 대조함.",b:"XYZ 원리를 소개함.",c:""};
  const rows = review(texts);
  assert.deepEqual(rows.map(row => row.activity),[0,1]);
  assert.equal(new Set(rows.map(row => row.key)).size,2);
  assert.equal(rows[0].sig, "영문|XYZ");
  const accepted = [issueSig(rows[0])];
  assert.ok(review(texts,accepted).every(row => row.accepted));
  assert.ok(review(texts,[]).every(row => !row.accepted));
  assert.deepEqual(accepted,["영문|XYZ"]);
});

test("기재 불가 항목부터 보여 주고 인정한 항목은 뒤로 보낸다", () => {
  const texts = {a:"XYZ 조건을 설정함.",b:"대상·자료를 분류함.",c:""};
  const rows = review(texts);
  assert.deepEqual(rows.map(row => row.level), ["block","warn"]);
  const next = review(texts, [rows[0].sig]);
  assert.equal(next[0].match, "XYZ");
  assert.equal(next[1].accepted,true);
  assert.deepEqual(review({a:"", b:"", c:""}),[]);
});

test("활동을 합친 뒤 생기는 문장 반복도 해당 활동에서 찾는다", () => {
  const sentence = "분석 자료를 바탕으로 측정 결과를 구체적으로 설명함.";
  const texts = {a:sentence,b:"  ",c:"  "+sentence};
  const repeated = review(texts).find(row => row.kind === "같은 문장 반복");
  assert.equal(repeated.activity,2);
  assert.equal(repeated.offset,2);
});
