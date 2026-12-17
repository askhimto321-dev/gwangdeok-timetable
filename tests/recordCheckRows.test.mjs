import test from "node:test";
import assert from "node:assert/strict";
import { recordCheckRows } from "../src/recordText.js";

test("점검표는 선택 범위와 영역별 한도를 지키고 원본을 바꾸지 않는다", () => {
  const columns = ["behavior", "career"].map(key => ({ key, label:key }));
  const students = ["x","y"].map((sid, i) => ({ sid, number:i+1 }));
  const doc = { students:{ x:{ behavior:{ t:"A" }, ok:{ t:"[]" } }, z:{ career:{ t:"B" } } } };
  const before = JSON.stringify(doc);
  const check = grade => recordCheckRows({ columns, students, grade }, doc, 2026);
  const result = check("2");
  assert.deepEqual(result.rows.map(r => r.texts), [["A", ""], ["", ""]]);
  assert.equal(result.rows[0].accepted, "[]");
  assert.deepEqual(result.columns.map(c => c.limit), [900, 1500]);
  assert.deepEqual(check("3").columns.map(c => c.limit), [1500, 2100]);
  assert.equal(JSON.stringify(doc), before);
});

test("교과 점검은 삭제 항목을 제외하고 빈 문서에서도 행을 유지한다", () => {
  const scope = { students:[{ sid:"x", number:1 }], grade:"2", columns:[{ key:"subject" }] };
  const doc = { students:{ x:{ a:{ t:"A" }, b:{ t:"B" }, c:{ t:"C" } } },
    activities:[{ id:"b" }, { id:"c", removed:true }, { id:"a" }] };
  assert.deepEqual(recordCheckRows(scope, doc, 2026).rows[0].texts, ["B\nA"]);
  assert.deepEqual(recordCheckRows(scope, null, 2026).rows[0].texts, [""]);
});
