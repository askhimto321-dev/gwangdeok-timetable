import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";
import { transform } from "esbuild";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import * as icons from "lucide-react";
import * as metrics from "../src/admissionMetrics.js";

async function component(file, exports, context = {}) {
  const source = await readFile(new URL("../src/" + file + ".jsx", import.meta.url), "utf8");
  const { code } = await transform(source + "\nexport { " + exports + " }", { loader:"jsx", format:"cjs" });
  const module = { exports:{} };
  const imports = { react:React, "./admissionMetrics.js":metrics, "lucide-react":icons, "./uiMode.js":{ isNewUi:()=>true } };
  runInNewContext(code, { module, require:key=>imports[key] || {}, ...context });
  return module.exports;
}

const { CaseSearch, emptyCaseFilters } = await component("AdmissionCases","CaseSearch, emptyCaseFilters");
const rows = ["간호학과","교육학과"].map((department, i)=>({
  caseId:"sample"+i, university:"가상대학교", universityNormalized:"가상대학교",
  department, admissionType:"학생부교과", detailType:"지역균형", overallGrade:1.8,
}));
const cases = props => renderToStaticMarkup(React.createElement(CaseSearch, {
  commonFilters:emptyCaseFilters(), rows, comparisonRows:rows, ...props,
}));

test("사례 검색은 공통 필터가 제외한 연결 학과를 다시 표시하거나 대학 전체로 넓히지 않는다", () => {
  const html = cases({ rows:[rows[1]], focusUniversity:"가상대학교", focusDepartment:"간호학과" });
  assert.match(html,/검색 결과 0건/);
  assert.match(html,/disabled="" title="인쇄할 사례가 없습니다/);
  assert.doesNotMatch(html,/<table|전체에서 검색|교육학과/);
});

test("연결 범위는 별도 표시하고 추가 검색어를 비워 두며, 조회 중에는 인쇄용 전체 표를 만들지 않는다", () => {
  const html = cases({ focusUniversity:"가상대학교", focusDepartment:"간호학과" });
  assert.match(html,/검색 결과 1건/);
  assert.match(html,/연결 범위/);
  assert.match(html,/aria-label="대입 사례 검색"[^>]*value=""/);
  assert.doesNotMatch(html,/교육학과|print-portrait-only|print-landscape-only/);
  assert.equal((html.match(/<table /g)||[]).length,1);
});

test("수시 NAVI 대학 상세 인쇄는 본문 행이 없으면 인쇄용 프레임을 만들지 않는다", async () => {
  const document = {
    querySelector(selector) {
      assert.equal(selector,".susi-beta-print-sheet");
      return {querySelector(row) { assert.equal(row,"tbody tr"); return null }};
    },
    createElement(){assert.fail("빈 인쇄 프레임 생성")},
  };
  const { triggerSectionPrint } = await component("SusiNaviBeta","triggerSectionPrint",{document});
  triggerSectionPrint("kd-print-target-result");
});

test("업무용 사례 검색은 대학과 모집단위를 나누고 모바일에서도 인쇄 방향과 관심 저장 방식을 제공한다", () => {
  const html = cases({ desk:true });
  assert.match(html,/<th>대학<\/th><th>모집단위<\/th>/);
  assert.match(html,/<td class="ac-major">간호학과<\/td>/);
  assert.match(html,/aria-label="인쇄 용지와 방향"/);
  assert.match(html,/aria-label="관심 저장 방식"/);
  assert.match(html,/class="ac-options" aria-expanded="false"/);
  assert.equal((html.match(/<table /g)||[]).length,1);
});

test("대입 결과 단계에서 현재 위치와 아직 열 수 없는 상세 화면을 구분한다", async () => {
  const {StepTabs} = await component("AdmissionCases","StepTabs");
  const html = renderToStaticMarkup(React.createElement(StepTabs,{
    value:"student",items:[["student","학생"],["detail","대학 상세"]],blocked:["detail"],
  }));
  assert.equal((html.match(/aria-selected="true"/g)||[]).length,1);
  assert.match(html,/disabled=""[^>]*aria-selected="false"/);
});

test("수시 NAVI는 학교 반영본의 조회 상태와 새 파일의 분석 상태를 구분한다", async () => {
  const {DataSummary} = await component("SusiNaviBeta","DataSummary");
  const summary = props => renderToStaticMarkup(React.createElement(DataSummary, props));
  assert.match(summary({tone:"school"}),/>조회 중</);
  assert.match(summary({tone:"school",data:null}),/>없음</);
  assert.match(summary({tone:"school",failed:true}),/>조회 실패</);
  assert.match(summary({tone:"draft"}),/>미선택</);
  assert.match(summary({tone:"draft",file:{}}),/>미분석</);
});

test("수시 NAVI 학교 반영본 조회가 끝나야 저장할 수 있고 조회 실패 시 다시 시도할 수 있다", async () => {
  const {schoolLoadIssue, DataSummary} = await component("SusiNaviBeta","schoolLoadIssue, DataSummary");
  assert.match(schoolLoadIssue(undefined,false),/조회하고 있습니다/);
  assert.match(schoolLoadIssue(undefined,true),/다시 조회/);
  assert.match(schoolLoadIssue(null,true),/다시 조회/);
  assert.equal(schoolLoadIssue(null,false),"");
  assert.equal(schoolLoadIssue({stats:{records:2}},false),"");
  const summary = failed => renderToStaticMarkup(React.createElement(DataSummary,{tone:"school",failed}));
  assert.match(summary(true),/학교 반영본 다시 조회/);
  assert.doesNotMatch(summary(false),/다시 조회/);
});
