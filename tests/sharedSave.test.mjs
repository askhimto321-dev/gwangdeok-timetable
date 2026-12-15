import test from "node:test";
import assert from "node:assert/strict";
import { applyToLatest, mergeLatest, saveByGrade, saveShared } from "../src/sharedSave.js";

const n = (id, text = id) => ({ id, text });

test("두 선생님이 같은 화면에서 시작해 공지를 올리면 둘 다 남음", () => {
  const base = { "2-sem2": { A: [n("1")] } };
  const mine = { "2-sem2": { A: [n("1"), n("mine")] } };
  const latest = { "2-sem2": { A: [n("1"), n("other")], B: [n("b")] } };
  assert.deepEqual(mergeLatest(base, mine, latest), { "2-sem2": { A: [n("1"), n("other"), n("mine")], B: [n("b")] } });
});

test("내가 지운 것은 지워지고, 남이 지운 것은 되살아나지 않음", () => {
  const base = [n("1"), n("2"), n("3")];
  assert.deepEqual(mergeLatest(base, [n("2"), n("3")], [n("1"), n("2")]), [n("2")]);
});

test("앞에 넣은 새 항목은 앞에, 다른 칸을 고치면 둘 다 반영", () => {
  assert.deepEqual(mergeLatest([n("1")], [n("new"), n("1")], [n("x"), n("1")]).map(i => i.id), ["new", "x", "1"]);
  assert.deepEqual(mergeLatest([{ id: "1", a: 1, b: 1 }], [{ id: "1", a: 2, b: 1 }], [{ id: "1", a: 1, b: 2 }]), [{ id: "1", a: 2, b: 2 }]);
});

test("명단은 학기 단위까지만: 내가 바꾼 학기는 내 파일 그대로, 다른 학기는 최신 그대로", () => {
  const base = { s1: { 1: "a" }, s2: { 1: "a" } };
  assert.deepEqual(mergeLatest(base, { s1: { 2: "b" }, s2: { 1: "a" } }, { s1: { 1: "a", 9: "z" }, s2: { 1: "c" } }, 1), { s1: { 2: "b" }, s2: { 1: "c" } });
});

test("id가 없는 목록을 둘 다 바꾸면 내 값, 안 바꿨으면 최신 값", () => {
  assert.deepEqual(mergeLatest([1], [1, 2], [1, 3]), [1, 2]);
  assert.deepEqual(mergeLatest([1], [1], [1, 3]), [1, 3]);
});

test("달라진 게 없으면 최신 내용을 그대로 돌려줌(저장 건너뜀)", () => {
  const latest = [n("1")];
  assert.equal(applyToLatest(list => list.filter(i => i.id !== "9"), [], latest), latest);
});

const memory = initial => {
  const store = structuredClone(initial); const failing = new Set();
  return { store, failing, update: async (key, fallback, updater, options) => {
    assert.equal(options.requireLoaded, true);
    if (failing.has(key)) return { ok: false, error: "x" };
    const current = key in store ? structuredClone(store[key]) : fallback;
    const value = updater(current);
    if (value !== current) store[key] = value;
    return { ok: true, value };
  } };
};

test("saveShared: 함수는 최신 내용에 적용, 하나가 실패해도 저장된 것은 알려 줌", async () => {
  const db = memory({ kn: [n("other")] }); db.failing.add("kf");
  const specs = { notices: { key: "kn", empty: [] }, feedback: { key: "kf", empty: [] } };
  const { failed, saved } = await saveShared({ specs, patch: { notices: list => [...list, n("mine")], feedback: list => [...list, n("f")] }, base: {}, update: db.update });
  assert.deepEqual(db.store.kn.map(i => i.id), ["other", "mine"]);
  assert.deepEqual(saved, { notices: db.store.kn });
  assert.equal(failed.error, "x");
});

test("saveByGrade: 다른 학년에 그사이 올라온 자료를 지우지 않고, 학년을 옮기는 수정도 반영", async () => {
  const d = (id, targetGrade) => ({ id, targetGrade });
  const db = memory({ k_grade_1: [], k_grade_2: [d("a", 2)], k_grade_3: [d("new", 3)], k: [d("a", 2)] });
  const added = await saveByGrade({ key: "k", change: list => [...list, d("mine", 2)], base: [d("a", 2)], update: db.update });
  assert.deepEqual(added.value.map(i => i.id), ["a", "mine", "new"]);
  const moved = await saveByGrade({ key: "k", change: [d("a", 1), d("mine", 2), d("new", 3)], base: added.value, update: db.update });
  assert.deepEqual([db.store.k_grade_1, db.store.k_grade_2].map(l => l.map(i => i.id)), [["a"], ["mine"]]);
  assert.deepEqual(db.store.k, moved.value);
});

test("saveByGrade: 학년별 자료가 아직 없으면 전체 목록에서 만들어 둠", async () => {
  const d = (id, targetGrade) => ({ id, targetGrade });
  const old = [d("a", 1), d("b", 2)];
  const db = memory({ k: old });
  await saveByGrade({ key: "k", change: [...old, d("c", 2)], base: old, update: db.update });
  assert.deepEqual([db.store.k_grade_1, db.store.k_grade_2, db.store.k_grade_3].map(l => l.map(i => i.id)), [["a"], ["b", "c"], []]);
});
