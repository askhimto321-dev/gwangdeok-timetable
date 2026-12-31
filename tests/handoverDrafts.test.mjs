import test from "node:test";
import assert from "node:assert/strict";
import { splitDrafts, formatDetail, stepTemplate, taskAsText, newStep } from "../src/handover.js";

const text = "- 결재라인 확인\n* 참고할 점\n[기안 예시] 운영 계획(안)\n1. 관련: ○○\n가. 일자\n\n[기안 예시] 수정안\n2. 수정 사유";

test("기안 예시는 할 일과 나뉘고 제목·본문이 그대로 남는다", () => {
  const { body, drafts } = splitDrafts(text);
  assert.equal(body, "- 결재라인 확인\n* 참고할 점");
  assert.deepEqual(drafts, [{ title: "운영 계획(안)", text: "1. 관련: ○○\n가. 일자" }, { title: "수정안", text: "2. 수정 사유" }]);
  assert.deepEqual(splitDrafts("- 할 일만"), { body: "- 할 일만", drafts: [] });
  assert.deepEqual(splitDrafts(undefined), { body: "", drafts: [] });
  assert.equal(splitDrafts("할 일\n[기안 예시] 빈 예시").drafts.length, 0);
});

test("줄 편집으로 다시 저장해도 기안 예시가 사라지지 않는다", () => {
  const saved = formatDetail(text).map(r => (r.type === "li" ? `${r.marker === "•" ? "-" : r.marker} ${r.text}` : r.type === "note" ? `* ${r.text}` : r.text)).join("\n");
  assert.deepEqual(splitDrafts(saved), splitDrafts(text.replace("\n\n", "\n")));
});

test("글로 복사에는 긴 기안 예시를 넣지 않는다", () => {
  const out = taskAsText({ steps: [newStep({ month: 4, title: "운영 계획", detail: text })] }, "따라체험");
  assert.match(out, /결재라인 확인/); assert.doesNotMatch(out, /기안 예시|수정 사유/);
});

test("따라체험 예시: 운영 물품과 평가회 물품을 나누고 보도자료를 넣는다", () => {
  const steps = stepTemplate("따라체험(꿈따라 세상 속으로) 1");
  assert.match(steps.find(s => s.title === "물품 품의").caution, /운영 물품과 평가회 물품/);
  assert.ok(steps.some(s => /보도자료/.test(s.title)));
});
