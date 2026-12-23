import test from "node:test";
import assert from "node:assert/strict";
import { activePatchNotes } from "../src/patchNotes.js";

const notes = [
  { id: "b", date: "2026-10-27", title: "B", items: [{ audience: "staff", text: "선생님용" }, { audience: "all", text: "모두" }] },
  { id: "a", date: "2026-10-20", title: "A", items: [{ audience: "all", text: "예전" }] },
  { id: "c", date: "2026-10-27", title: "C", items: [{ audience: "staff", text: "선생님만" }] },
];

test("배포일부터 2일 동안만, 대상에 맞는 항목만 보여 준다", () => {
  const at = new Date("2026-10-28T15:00:00");
  assert.deepEqual(activePatchNotes({ notes, now: at, audience: "staff" }).map(n => n.id), ["b", "c"]);
  const student = activePatchNotes({ notes, now: at, audience: "student" });
  assert.deepEqual(student.map(n => n.id), ["b"]);
  assert.equal(student[0].items.length, 1);
  assert.equal(activePatchNotes({ notes, now: new Date("2026-10-29T00:00:01"), audience: "staff" }).length, 0);
});

test("확인한 안내는 다시 보여 주지 않는다", () => {
  assert.deepEqual(activePatchNotes({ notes, now: new Date("2026-10-27T09:00:00"), audience: "staff", seen: ["b"] }).map(n => n.id), ["c"]);
});

test("같은 날 안내는 화면별로 묶고 제목 머리는 뗀다", async () => {
  const { groupPatchNotes } = await import("../src/patchNotes.js");
  const g = groupPatchNotes([
    { id: "1", title: "성적 산출: 등급 색 맞추기", items: [] },
    { id: "2", title: "봉사활동 표 다듬기", items: [] },
    { id: "3", title: "예상 결과: 순서 맞추기", items: [] },
    { id: "4", title: "알 수 없는 개선", items: [] },
  ]);
  assert.deepEqual(g.map(x => x.area), ["성적 산출", "봉사활동", "그 밖의 개선"]);
  assert.deepEqual(g[0].notes.map(n => n.short), ["등급 색 맞추기", "예상 결과: 순서 맞추기"]);
  assert.equal(g[1].notes[0].short, "봉사활동 표 다듬기");
});

test("여러 업무를 다룬 안내는 '그 밖의 개선'으로 맨 뒤에 둔다", async () => {
  const { groupPatchNotes, patchFamily } = await import("../src/patchNotes.js");
  assert.equal(patchFamily({ title: "프봉 계획서 다듬기" })[0], "volunteer");
  assert.equal(patchFamily({ area: "최소성취수준", title: "성적 산출과 맞추기" })[0], "minimum");
  assert.equal(patchFamily({ title: "봉사활동과 성적 산출 단추 정리" })[0], "common");
  assert.equal(patchFamily({ title: "생기부 봉사활동 표" })[0], "volunteer");
  assert.equal(patchFamily(null)[0], "common");
  const g = groupPatchNotes([{ id: "1", title: "여러 화면 정리" }, { id: "2", title: "예방지도 출석부" }, { id: "3", title: "다른 개선" }]);
  assert.deepEqual(g.map(x => [x.key, x.notes.length]), [["minimum", 1], ["common", 2]]);
});

test("화면 이름으로 시작하는 문장은 이름과 내용을 나눈다", async () => {
  const { patchItemParts } = await import("../src/patchNotes.js");
  assert.deepEqual(patchItemParts("성적 산출: 표를 넓혔습니다."), { label: "성적 산출", text: "표를 넓혔습니다." });
  assert.deepEqual(patchItemParts("오전 9:30부터 열립니다."), { label: "", text: "오전 9:30부터 열립니다." });
  assert.deepEqual(patchItemParts(undefined), { label: "", text: "" });
});
