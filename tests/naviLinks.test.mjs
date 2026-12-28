import test, { mock } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";
import { transform } from "esbuild";
import * as identity from "../src/universityIdentity.js";
import * as admission from "../src/favoriteAdmission.js";
import * as audit from "../src/naviCutAudit.js";
import * as metrics from "../src/admissionMetrics.js";

const source = await readFile(new URL("../src/SusiNaviBeta.jsx", import.meta.url), "utf8");
const { code } = await transform(source + "\nexport { naviFavoriteTarget, cutForRow, linkedSupportResults, minimumEvaluationSummary, minimumSummaryLabel, naviListContext }", { loader:"jsx",format:"cjs" });
const module = { exports:{} };
const imports = { "./uiMode.js":{isNewUi:()=>false}, "./universityIdentity.js":identity, "./favoriteAdmission.js":admission, "./naviCutAudit.js":audit, "./admissionMetrics.js":metrics };
runInNewContext(code, { module, require:key=>imports[key] || {} });
const { naviFavoriteTarget, buildSupportRouteResolver } = module.exports;
const dept = { university:"한양대", region:"서울", department:"수학과", admissionType:"" };
const favorite = { ...dept, admissionType:"학교장추천" };
const legacy = { ...favorite, track:"학교장추천" };
const campus = { ...favorite, university:"한양대(ERICA)", region:"경기" };
const records = (other=[]) => ({ records:[["수도권","서울","","한양대","수학과","수학과","자연",[["학교장추천",2.1,2.4]],other,[]]] });

test("학과 별은 저장된 전형의 실제 키를 사용하고 다른 학과, 캠퍼스, 개별 사례는 유지한다", () => {
  const others = [campus, {...favorite,department:"응용수학과"}, {...favorite,caseId:"abc"}, {...favorite,department:""}];
  assert.equal(naviFavoriteTarget([...others,favorite],dept),favorite);
  assert.equal(naviFavoriteTarget(others,dept),dept);
  assert.equal(naviFavoriteTarget([favorite,{...dept,admissionType:"일반"}],dept),null);
  assert.equal(naviFavoriteTarget([favorite,dept],dept),dept);
});

test("전형명이 유형에 남아 있는 지원 카드와 새 관심 대학을 같은 전형에 연결한다", () => {
  const resolve = buildSupportRouteResolver(records());
  const normalized = resolve(legacy);
  assert.equal(normalized.admissionType,"교과");
  assert.equal(normalized.track,"학교장추천");
  assert.equal(legacy.admissionType,"학교장추천");
  assert.equal(admission.consultationPool([resolve(favorite)],[normalized]).length,0);
  assert.equal(resolve(campus),campus);
  assert.equal(resolve(dept),dept);
});

test("동일한 교과·종합 전형명이 있으면 명시된 유형만 사용한다", () => {
  const resolve = buildSupportRouteResolver(records([["학교장추천",2.0,2.3]]));
  assert.equal(resolve(legacy),legacy);
  assert.equal(resolve({...favorite,admissionType:"학생부종합(학교장추천)"}).admissionType,"종합");
});

test("NAVI 환산은 내신 미등록·범위 밖 입력과 실제 1등급을 구분한다", async () => {
  mock.module("../src/storage.js", { namedExports: { readStorage: async () => null } });
  const { conversionDetails } = await import("../src/susiNaviData.js");
  const data = { conversions:[[1,"","",1], [2,"","",3.15], [5,"","",9]] };
  for (const method of ["legacy", "statistical"]) {
    const convert = grade => conversionDetails(data, method, "전교과", grade);
    for (const missing of [null, undefined, "", "  ", 0, "0", false, true, NaN, -1, 0.8, 5.01, "6"]) {
      assert.equal(convert(missing), null);
    }
    assert.equal(convert("1.00").value, 1);
    assert.equal(convert(2).value, method === "legacy" ? 3 : 3.15);
    assert.equal(convert(5).value, 9);
  }
  assert.equal(conversionDetails({conversions:[[1,"","",0]]}, "statistical", "전교과", 1), null);
});

test("NAVI 컷 정렬에서 미등록 컷은 제외하고, 내신 미입력 시 지원 후보를 만들지 않는다", () => {
  const { cutForRow, linkedSupportResults } = module.exports;
  const row = records([["일반", null, 0]]).records[0];
  assert.equal(cutForRow({row}, "50"), 2.1);
  assert.equal(cutForRow({row}, "70"), 2.4);
  row[7] = [];
  assert.equal(cutForRow({row}, "70"), Infinity);
  assert.equal(linkedSupportResults([{referenceCut:1}], null, 1).total, 0);
});

test("NAVI 수능최저 자료 미연결과 요강상 미적용은 서로 다른 표시를 쓴다", () => {
  const { minimumSummaryLabel, minimumEvaluationSummary } = module.exports;
  const label = (...values) => minimumSummaryLabel(minimumEvaluationSummary(values.map(status => ({status}))));
  assert.equal(label(), "최저 자료 미연결");
  assert.equal(label("no-minimum","no-minimum"), "최저 없음");
  assert.equal(label("manual"), "");
  assert.equal(label("no-minimum","unsatisfied"), "");
});

test("NAVI 목록은 현재 페이지에 공통인 미연결 상태만 묶어 표시한다", () => {
  const { naviListContext } = module.exports;
  const empty = [{ minimumEvaluations:[] }, { minimumEvaluations:[null] }];
  assert.equal(naviListContext(empty, null).hasMinimum, false);
  for (const grade of [null, "", 0, 10]) assert.equal(naviListContext(empty,grade).hasGrade, false);
  for (const grade of [1, 3.74, 9]) assert.equal(naviListContext(empty,grade).hasGrade, true);
  for (const status of ["no-minimum", "manual", "unavailable", "satisfied", "unsatisfied"]) {
    const items = [...empty, { minimumEvaluations:[{status}] }];
    assert.equal(naviListContext(items, null).hasMinimum, true);
  }
});
