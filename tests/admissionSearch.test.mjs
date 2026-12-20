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
