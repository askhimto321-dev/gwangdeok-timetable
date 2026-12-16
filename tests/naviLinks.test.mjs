import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";
import { transform } from "esbuild";
import * as identity from "../src/universityIdentity.js";
import * as admission from "../src/favoriteAdmission.js";
import * as audit from "../src/naviCutAudit.js";
import * as metrics from "../src/admissionMetrics.js";

const source = await readFile(new URL("../src/SusiNaviBeta.jsx", import.meta.url), "utf8");
const { code } = await transform(source + "\nexport { naviFavoriteTarget }", { loader:"jsx",format:"cjs" });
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
