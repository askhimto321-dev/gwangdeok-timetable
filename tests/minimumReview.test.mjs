import test from "node:test";
import assert from "node:assert/strict";
import { groupMinimumRows, minimumSummary, bulkAttendanceChanges } from "../src/minimumReview.js";
import { batchRows } from "../src/addPlanBatch.js";

const student = { sid:"20101", classNumber:1, name:"가상 학생", attendanceStatus:"확인필요" };
const rows = Array.from({ length:7 }, (_, i) => ({...student,workspaceId:String(i),overallStatus:i ? "check" : "fail"}));

test("학생 1명, 판정 7건. 미확정은 도달률에 포함하지 않는다", () => {
  assert.deepEqual(minimumSummary(rows), {students:1, subjects:7, reached:0, fail:1, risk:0, check:6, percent:0});
  assert.equal(minimumSummary([]).percent,null);
  assert.equal(minimumSummary([...rows,{...student,workspaceId:"7",overallStatus:"reached"}]).percent,13);
});

test("같은 이름과 학번의 수강 과목만 모으고 동명이인과 이름 충돌은 각각 구분한다", () => {
  const groups = groupMinimumRows([...rows,{...rows[1],sid:"20201"},{...rows[3],name:"다른 학생"}]);
  assert.deepEqual(groups.map(g=>g.rows.length),[7,1,1]);
});

test("출결 일괄 반영은 반과 과목 범위를 지키고 빈 사유로 기존 기록을 지우지 않는다", () => {
  const list = [{...rows[0],attendanceStatus:"미도달",attendanceNote:"기존 사유"},rows[1],rows[2],{...rows[1],sid:"20102",attendanceStatus:"미도달"},{...rows[1],sid:"20201",classNumber:2}];
  const result = bulkAttendanceChanges(list,"1",["0","1"],["20101"]," ");
  assert.equal(result.fail,2);
  assert.equal(result.reached,1);
  assert.equal(result.replaced,1);
  assert.deepEqual(result.changes.map(r=>[r.sid,r.workspaceId,r.status]),[["20101","1","미도달"],["20102","1","도달"]]);
});

test("화면 6열 엑셀을 역순으로 붙여넣어도 차시별로 입력하고 불일치·중복은 거절한다", () => {
  const slots = [{method:"task"},{method:"online"}];
  const header = "차시\t운영일\t운영 방법\t학습 내용\t콘텐츠 링크\t담당 교사\n";
  const second = "2\t2027/1/1\t온라인 콘텐츠 수강\t온라인 주제\thttps://example.org\t교사2";
  const paste = header+second+"\n1차시\t2026.12.31\t보충과제 부여\t과제\t\t교사1";
  const { rows: output } = batchRows(slots,{paste});
  assert.equal(output[0].teacher,"교사1");
  assert.equal(output[1].topic,"온라인 주제");
  assert.match(batchRows(slots,{paste:header+second+"\n"+second}).error,/중복/);
  assert.match(batchRows(slots,{paste:paste.replace("보충과제 부여","온라인")}).error,/운영 방법/);
  assert.match(batchRows(slots,{paste:header+second,end:1}).error,/범위/);
});
