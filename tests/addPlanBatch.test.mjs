import test from "node:test";
import assert from "node:assert/strict";
import { batchRows } from "../src/addPlanBatch.js";

const rows = [
  { method:"emo", topic:"학년 공통" },
  { method:"task", topic:"기존 단원" },
  { method:"task", date:"2026-12-25" },
  { method:"online" },
];

test("일괄 입력은 기존 셀과 정서 지원 공통 주제를 보호한다", () => {
  const result = batchRows(rows, { values: { date:"2026. 12. 31.", topic:"학습 자료", teacher:"교사" } });
  assert.equal(result.kept, 2);
  assert.equal(result.skipped, 1);
  assert.equal(result.rows[0].topic,"학년 공통");
  assert.equal(result.rows[1].topic,"기존 단원");
  assert.equal(result.rows[2].date,"2026-12-25");
  assert.equal(result.rows[3].date,"2026-12-31");
  assert.equal(rows[3].date,undefined);
});

test("범위와 운영 방법을 모두 적용하고 온라인 수업에만 링크 입력", () => {
  const result = batchRows(rows,{ start:2, method:"task", overwrite:true, values:{ topic:"주제", link:"https://example.com" } });
  assert.equal(result.replaced,1);
  assert.deepEqual(result.changed,[2,3]);
  assert.equal(result.rows[2].link,undefined);
  assert.equal(batchRows(rows,{values:{link:"https://example.com"}}).rows[3].link,"https://example.com");
});

test("엑셀 헤더 순서를 인식하고 중간 빈 행은 유지한다", () => {
  const result = batchRows(rows,{ start:2, overwrite:true, paste:"담당 교사\t학습내용\t운영일\r\n담당1\t\t2026/12/31\r\n\t\t\r\n담당2\t활동\t2027.1.4\r\n" });
  assert.deepEqual(result.changed,[2,4]);
  assert.equal(result.rows[1].topic,"기존 단원");
  assert.equal(result.rows[3].date,"2027-01-04");
  assert.equal(result.rows[3].teacher,"담당2");
});

test("한 열 붙여넣기는 선택한 차시에서 시작한다", () => {
  const result = batchRows(rows,{start:3, column:"teacher", paste:"교사1\n교사2\n"});
  assert.deepEqual(result.changed,[3,4]);
  assert.equal(result.rows[2].teacher,"교사1");
  assert.equal(result.rows[3].teacher,"교사2");
});

test("날짜 오류, 초과 행·열 또는 알맞지 않은 링크가 있으면 일부만 반영하지 않는다", () => {
  for (const data of [
    { paste:"2026-12-01\n2026-02-29" },
    { paste:"a\nb\nc", start:3, column:"teacher" },
    { paste:"a\tb", column:"teacher" },
    { paste:"주제\t잘못된 링크", start:4, column:"topic" },
    { paste:"운영일\t운영일\n2026-01-21\t2026-02-25" },
  ]) {
    const result = batchRows(rows, data);
    assert.ok(result.error);
    assert.equal(result.rows,undefined);
  }
});

test("개별 점검과 일괄 입력은 호스트가 있는 HTTP(S) 링크만 허용한다", async () => {
  const { freshPlan, checkPlan } = await import("../src/addPlanHwpx.js");
  const plan = freshPlan("수학", 1, "담당");
  for (const [link, ok] of [
    ["https://",false], ["https://?id=1",false], ["https:///lecture",false],
    ["https://host invalid",false], ["ftp://example.org",false],
    ["https://example.org:abc",false], ["HTTP://example.org/path?x=2&y=3",true],
    ["https://예시.한국/강의",true],
  ]) {
    plan.rows[2].link = link;
    assert.equal(!checkPlan(plan).some(i => i.includes("콘텐츠 링크")), ok, link);
    assert.equal(!batchRows(rows, { values:{ link } }).error, ok, link);
  }
});
