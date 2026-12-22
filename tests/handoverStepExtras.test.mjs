import { test } from "node:test";
import assert from "node:assert/strict";
import { normalizeTask, newStep, taskAsText, mergeTasks, schoolYearOf } from "../src/handover.js";
import { handoverUpdate } from "../src/handoverEdit.js";

test("기존 단계의 원문과 첨부는 유지하고 별도 유의사항과 완료 기준은 비워 둔다", () => {
  const legacy = {
    id: "old", month: 4, when: "1주", title: "장소 조사", detail: "① 희망지 취합\n* 비용 확인",
    links: [{ id: "doc", label: "계획", url: "https://example.com/d" }],
    files: [{ id: "file", fileName: "일정.pdf", dataKey: "a" }],
  };
  const task = normalizeTask({ steps: [legacy] });
  assert.deepEqual(task.steps[0], newStep(legacy));
  assert.equal(task.steps[0].caution, "");
  assert.equal(task.steps[0].result, "");
  assert.doesNotMatch(taskAsText(task), /유의사항|완료 기준/);
  assert.ok(!Object.hasOwn(legacy, "result"));
});

test("업무를 합쳐도 유의사항과 완료 기준은 해당 단계와 함께 저장·복사된다", () => {
  const step = newStep({ id: "a", title: "장소 조사", month: 4, when: "1주", who: "team",
    caution: "예약 전 확인\n비용 구분", result: "장소 확정표", done: true, doneYear: schoolYearOf() });
  const merged = mergeTasks([{ steps: [step] }, { steps: [newStep({ id: "b", title: "운영", month: 5 })] }]);
  const saved = normalizeTask(JSON.parse(JSON.stringify(merged)));
  assert.deepEqual(saved.steps[0], step);
  const text = taskAsText(saved, "체험", who => who === "team" ? "담당 1" : "");
  assert.ok(text.includes("4월 1주 ✓ [담당 1] 장소 조사\n  유의사항: 예약 전 확인\n비용 구분\n  완료 기준: 장소 확정표\n5월 운영"));
  assert.doesNotMatch(taskAsText({ steps: [{ ...step, doneYear: schoolYearOf() - 1 }] }), /✓/);
});

test("같은 단계의 다른 칸은 합치고 같은 완료 기준을 동시에 고치면 선택을 기다린다", () => {
  const task = normalizeTask({ steps: [newStep({ id: "a", title: "정산" })] });
  const withPatch = patch => ({ ...task, steps: [{ ...task.steps[0], ...patch }] });
  const local = withPatch({ result: "결재 확인" });
  const remote = withPatch({ caution: "원본 보관", who: "two" });
  const { merged, conflicts } = handoverUpdate(task, local, remote);
  assert.equal(conflicts, null);
  assert.deepEqual(merged.steps[0], { ...remote.steps[0], result: "결재 확인" });
  const latest = withPatch({ result: "증빙 수합" });
  assert.deepEqual(handoverUpdate(task, local, latest).conflicts.steps, latest.steps);
});
