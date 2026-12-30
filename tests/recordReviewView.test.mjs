import test from "node:test";
import assert from "node:assert/strict";
import { duplicateExamples, reviewFilters, reviewLabels } from "../src/recordReviewView.js";
import { findDuplicateSentences } from "../src/recordText.js";

test("점검 사유가 겹쳐도 통과로 집계하지 않고 모두 표시한다", () => {
  const row = { cells:[{ issues:[{ level:"warn" }], over:true }], problem:true, gradeMismatch:true, dups:[{}] };
  assert.deepEqual(reviewLabels(row), ["학년 확인", "겹친 문장", "한도 초과", "고치기 권장"]);
  assert.deepEqual(reviewFilters.filter(([, , matches]) => matches(row)).map(([id]) => id), ["all", "problem", "dup", "over", "warn"]);
  assert.deepEqual(reviewLabels({ cells:[], dups:[], empty:true }), ["미작성"]);
  assert.deepEqual(reviewLabels({ cells:[], dups:[] }), ["통과"]);
});

test("학생별 원문에서 같은 문장과 앞뒤 문장을 찾아 띄어쓰기와 구두점을 보존한다", () => {
  const entries = [
    { sid:"r1", area:"0", text:"발표함. 실험 결과를 도표로 정리하고 자료의 분포에 따라 달라지는 경향을 설명함. 요약함." },
    { sid:"r2", area:"1", text:"실험결과를 도표로 정리하고, 자료의 분포에 따라 달라지는 경향을 설명함." },
  ];
  const [dupe] = findDuplicateSentences(entries);
  const rows = entries.map(({ sid, text }, i) => ({ personId:sid, cells:i ? [{ text:"다른 영역" }, { text }] : [{ text }] }));
  rows.push({ personId:"r1", cells:[{ text:"동일한 학번의 다른 엑셀 행" }] });
  const examples = duplicateExamples(dupe, rows);
  assert.equal(examples.length, 2);
  assert.equal(examples[0].before, "발표함.");
  assert.equal(examples[0].after, "요약함.");
  assert.equal(examples[1].sentence, entries[1].text);
  assert.equal(examples[1].index, 1);
});

test("비슷한 문장을 비교할 때도 각자 쓴 표현을 사용한다", () => {
  const first = "여러 모형을 대조하고 측정 결과의 차이를 표로 정리한 뒤 수학적으로 분석함.";
  const second = first.replace("대조", "비교");
  const rows = [first, second].map((text,i) => ({ personId:String(i), cells:[{ text }] }));
  const dup = { sentence:first, variants:[second], people:rows.map(row => ({ sid:row.personId, area:"0" })) };
  assert.deepEqual(duplicateExamples(dup, rows).map(item => item.sentence), [first, second]);
});
