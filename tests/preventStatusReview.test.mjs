import { test } from "node:test";
import assert from "node:assert/strict";
import { subjectStatus } from "../src/preventAttendance.js";
import { currentShortage, statusCsv } from "../src/preventStatusReview.js";

function example(att) {
  const row={subject:"스포츠 문화",credit:16,total:16,cur:14,att};
  const st=subjectStatus({row,registered:"2026-12-09",days:["2026-12-10"],weekly:{"목":[row.subject,row.subject]}});
  return {sid:"20101",row,st:{...st,prog:1,sess:1}};
}
test("현재 부족은 나이스 출석으로만 계산하고 예상·교수부·예방지도는 따로 내보낸다",()=>{
  const r=example(9);
  assert.equal(currentShortage(r.st),2);
  assert.equal(currentShortage(example(11).st),0);
  assert.equal(currentShortage(example(null).st),null);
  const csv=statusCsv([r],()=>"예시학생",s=>s.status,2026,2);
  assert.ok(csv.startsWith("\ufeff"));
  assert.equal(csv.split("\r\n")[1],'"2026-2","스포츠 문화","2026-12-09","20101","예시학생","9","11","2","2","2","possible","1","1"');
});
test("과목별 CSV는 쉼표·따옴표·수식 접두어를 안전한 텍스트로 기록한다",()=>{
  const csv=statusCsv([example(9)],()=>' =1,"값"',s=>s.status,2026,2);
  assert.ok(csv.includes(`"' =1,""값"""`));
});
