import test from "node:test";
import assert from "node:assert/strict";
import { defaultCourseType } from "../src/gradeEngine.js";

test("과목 구분은 과목명으로 정하고, 모르는 과목은 비워 둔다", () => {
  for (const name of ["공통국어1", "공통수학2", "통합사회1", "한국사1"]) assert.equal(defaultCourseType(name), "common", name);
  for (const name of ["미적분Ⅰ", "기하", "경제", "세계사"]) assert.equal(defaultCourseType(name), "elective", name);
  assert.equal(defaultCourseType(""), "");
  assert.equal(defaultCourseType(undefined), "");
});
