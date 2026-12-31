import test from "node:test";
import assert from "node:assert/strict";
import { splitDrafts, detachDrafts, officialSpacing, memoGroups, formatDetail, stepTemplate, taskAsText, newStep } from "../src/handover.js";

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

test("인계 메모: 묶음 제목, 이름·설명, 딸린 항목으로 나눈다", () => {
  const g = memoGroups("역할 구분\n· 담당교사: 기안합니다.\n· 행정실: 협조합니다.\n\n품의\n· 품의는 나눠 기안합니다.\n  1) 활동비: 한 건으로\n  2) 물품비: 따로");
  assert.deepEqual(g.map(x => x.title), ["역할 구분", "품의"]);
  assert.deepEqual(g[0].items.map(x => [x.term, x.text]), [["담당교사", "기안합니다."], ["행정실", "협조합니다."]]);
  assert.deepEqual(g[1].items[0].sub, [{ term: "활동비", text: "한 건으로" }, { term: "물품비", text: "따로" }]);
});

test("인계 메모: 평범한 글, 시각, 주소는 쪼개지 않는다", () => {
  assert.deepEqual(memoGroups("점심시간 13:05에 모임\nhttps://example.com/a").flatMap(g => g.items.map(i => [i.term, i.text])), [["", "점심시간 13:05에 모임"], ["", "https://example.com/a"]]);
  assert.deepEqual(memoGroups(""), []);
  assert.deepEqual(memoGroups("1) 첫째\n2) 둘째")[0].items.map(i => i.text), ["첫째", "둘째"]);
});

test("기안 본문: 공문 띄어쓰기(가. 2칸, 1) 4칸, 붙임·끝.)를 맞춘다", () => {
  assert.equal(officialSpacing("1. 관련: ○○\n2. 다음과 같이 품의합니다.\n가. 인원: 2명\n나. 비용: 총 ○원\n1) 1일차: ○원\n2) 2일차: ○원. 끝."),
    "1. 관련: ○○\n2. 다음과 같이 품의합니다.\n  가. 인원: 2명\n  나. 비용: 총 ○원\n    1) 1일차: ○원\n    2) 2일차: ○원.  끝.");
  assert.equal(officialSpacing("2. 공개합니다.\n붙임 1. 보고서 1부.\n2. 보고서 1부. 끝."), "2. 공개합니다.\n붙임  1. 보고서 1부.\n      2. 보고서 1부.  끝.");
  assert.equal(officialSpacing("  가. 이미 띄운 줄"), "  가. 이미 띄운 줄");
  assert.equal(officialSpacing("보도일시: ○\n\n◦ 장소: ○"), "보도일시: ○\n\n◦ 장소: ○");
});

test("편집: 할 일과 기안 예시를 나눠도 예시는 적힌 그대로다", () => {
  const draft = "[기안 예시] 품의\n1. 관련: ○\n\n가. 인원";
  assert.deepEqual(detachDrafts(`- 할 일\n${draft}`), { body: "- 할 일", drafts: draft });
  assert.deepEqual(detachDrafts("- 할 일"), { body: "- 할 일", drafts: "" });
});
