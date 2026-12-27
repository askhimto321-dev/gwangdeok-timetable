import test from "node:test";
import assert from "node:assert/strict";
import { writtenPreview } from "../src/gradeWrittenPreview.js";
import { rankAndGrade } from "../src/gradeQuota.js";

function sample() {
  const rows = [97,97,96,95,94,93,100].map((score,index)=>({
    sid:String(20101+index), classNumber:index<3 ? 1 : 2, score, excluded:index===6, vector:[score,null]
  }));
  rankAndGrade(rows, {system:5, vectorOf:r=>r.vector, isEligible:r=>!r.excluded});
  return rows;
}
const preview = (rows, score, fields={}) => writtenPreview([{id:"exam",title:"1차"}], {exam:rows},
  "20101", {writtenScores:{exam:score}, ...fields}, 5);

test("수정 전후의 석차는 과목 전체, 평균은 소속 반 기준이며 원본 행은 변경하지 않는다",()=>{
  const rows=sample(), original=structuredClone(rows);
  const [result]=preview(rows,"92.5");
  assert.deepEqual([result.before.rank,result.before.tieCount,result.after.rank,result.after.tieCount],[1,2,6,1]);
  assert.equal(result.oldMean,(97+97+96)/3);
  assert.equal(result.newMean,(92.5+97+96)/3);
  assert.deepEqual(rows,original);
  assert.deepEqual(preview(rows,97),[]);
});

test("0점, 미입력, 산출 제외와 지필 응시를 구분한다",()=>{
  const rows=sample();
  assert.equal(preview(rows,0)[0].after.rank,6);
  assert.equal(preview(rows,"")[0].after.rank,null);
  assert.equal(preview(rows,98,{enrollmentStatus:"withdrawn"})[0].newMean,96.5);
  assert.equal(preview(rows,98,{enrollmentStatus:"transferred",excludeScope:"final"})[0].after.rank,1);
});
