import test from "node:test";
import assert from "node:assert/strict";
import { gradeGapLabel, supportBandValue } from "../src/admissionMetrics.js";

test("공개 컷과 학생 등급의 차이를 지원 구간과 같은 소수점 기준으로 설명한다", () => {
  const read = (grade,cut) => gradeGapLabel(supportBandValue(grade, cut)?.diff);
  assert.equal(read(5.02, 6.91), "1.89 여유");
  assert.equal(read(6.91, 5.02), "1.89 부족");
  assert.equal(read(3.0001, 3), "컷과 동일");
  assert.equal(read(3, 3.0001), "컷과 동일");
  assert.equal(read(null, 3), "");
  assert.equal(read(2, 0), "");
});
