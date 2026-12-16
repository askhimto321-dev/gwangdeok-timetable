import test from "node:test";
import assert from "node:assert/strict";
import { consultationPool, cutsForFavorite } from "../src/favoriteAdmission.js";

test("a different admission route at the same department stays available", () => {
  const item={university:"예시대학교",department:"수학과",admissionType:"교과",track:"학교장 추천"};
  const alias={...item,admissionType:"학생부교과(학교장추천전형)",track:""};
  const other={...item,admissionType:"종합",track:"일반"};
  assert.deepEqual(consultationPool([item,alias,other,other,{...other,department:"대학 전체"}],[item]),[other]);
});

test("campus and department are both part of the application identity", () => {
  const seoul={university:"한양대",region:"서울",department:"수학과"};
  const erica={...seoul,university:"한양대(ERICA)",region:"경기"};
  const physics={...seoul,department:"물리학과"};
  assert.deepEqual(consultationPool([erica,physics,seoul],[seoul]),[erica,physics]);
});

test("a track-specific favorite cannot inherit cuts from a different route", () => {
  const rows=[{kind:"종합",name:"일반"},{kind:"교과",name:"일반"},{kind:"교과",name:"추천"}];
  assert.deepEqual(cutsForFavorite({admissionType:"학생부교과",track:"일반전형"},rows),[rows[1]]);
  assert.deepEqual(cutsForFavorite({admissionType:"교과",track:"지역인재"},rows),[]);
  assert.deepEqual(cutsForFavorite({admissionType:"교과"},rows),rows.slice(1));
});
