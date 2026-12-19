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

test("다른 학기만 바뀌면 내 파일과 다른 학기 최신본을 모두 보존한다", () => {
  const base = { s1: { 1: "a" }, s2: { 1: "a" } };
  assert.deepEqual(mergeLatest(base, { s1: { 2: "b" }, s2: { 1: "a" } }, { s1: { 1: "a" }, s2: { 1: "c" } }, 1), { s1: { 2: "b" }, s2: { 1: "c" } });
});

test("같은 학기 명단을 교체·초기화·추가할 때 미리보기 이후 변경을 덮지 않는다", () => {
  const base = { s1: { 1: "a" } };
  const latest = { s1: { 1: "a", 9: "z" } };
  for (const mine of [{ s1: { 2: "b" } }, { s1: { 1:"a", 2:"b" } }, { s1: {} }, {}]) {
    assert.throws(() => mergeLatest(base, mine, latest, 1), /새로고침/);
  }
  assert.equal(mergeLatest(base, structuredClone(latest), latest, 1), latest);
  assert.throws(() => mergeLatest({}, { s1: { 1: "a" } }, latest, 1), /새로고침/);
});

test("항목 번호가 없는 목록은 양쪽이 다르게 바꿀 때만 중단한다", () => {
  assert.throws(() => mergeLatest([1], [1, 2], [1, 3]), /새로고침/);
  assert.deepEqual(mergeLatest([1], [1], [1, 3]), [1, 3]);
  assert.deepEqual(mergeLatest([1], [1, 2], [1, 2]), [1, 2]);
  assert.deepEqual(mergeLatest([1], [1, 2], [1]), [1, 2]);
});

test("삭제·수정 충돌, 같은 항목의 서로 다른 수정, 같은 번호의 새 항목 충돌은 양방향으로 차단한다", () => {
  for (const [base, a, b] of [
    [{ k: 1 }, {}, { k: 2 }],
    [{ k: 1 }, { k: 0 }, { k: 3 }],
    [[n("x")], [], [n("x", "edited")]],
    [[n("x")], [n("x", "a")], [n("x", "b")]],
    [[], [n("x", "a")], [n("x", "b")]],
  ]) {
    assert.throws(() => mergeLatest(base, a, b), /새로고침/);
    assert.throws(() => mergeLatest(base, b, a), /새로고침/);
  }
  assert.deepEqual(mergeLatest([n("x")], [n("a")], [n("b")]), [n("b"), n("a")]);
  assert.deepEqual(mergeLatest([], [n("a")], [n("a"), n("b")]), [n("a"), n("b")]);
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
  assert.equal(failed.partial, true);
  assert.match(failed.error, /일부 저장 확인\(1\/2\).*x.*새로고침/);
});

const specs = {
  roster: { key: "kd_roster", empty: {}, depth: 1 },
  enroll: { key: "kd_enroll", empty: {}, depth: 1 },
  meta: { key: "kd_meta", empty: {}, depth: 1 },
};
const original = { roster: { s1: { a: 1 } }, enroll: { s1: { a: "A" } }, meta: {} };
const changed = { meta: { s1: "modified" }, enroll: { s1: { a: "A", b: "B" } }, roster: { s1: { a: 1, b: 2 } } };
const documents = () => structuredClone({ kd_roster: original.roster, kd_enroll: original.enroll });
const grouped = (store, failAt = -1) => async changes => {
  const values = [];
  for (const [i, { key, fallback, updater }] of changes.entries()) {
    await Promise.resolve();
    if (i === failAt) return { ok: false, error: "중단" };
    values.push(updater(structuredClone(store[key] ?? fallback)));
  }
  changes.forEach(({ key }, i) => { store[key] = structuredClone(values[i]); });
  return { ok: true, values };
};

test("명단·수강·갱신 시각을 한 번에 저장하고 결과 순서대로 화면 상태를 돌려준다", async () => {
  const store = documents();
  store.kd_enroll.s2 = { c: "C" };
  const res = await saveShared({ specs, base: original, patch: changed, updateGroup: grouped(store) });
  assert.equal(res.failed, null);
  assert.deepEqual(res.saved, { ...changed, enroll: { ...changed.enroll, s2: { c: "C" } } });
  assert.deepEqual([store.kd_roster, store.kd_enroll, store.kd_meta], [res.saved.roster, res.saved.enroll, res.saved.meta]);
});

test("세 문서 중 어느 단계든 중단되면 기존 자료와 화면 상태를 유지한다", async () => {
  for (const step of [0, 1, 2]) {
    const db = memory(documents());
    const res = await saveShared({ specs, base: original, patch: changed, updateGroup: grouped(db.store, step), update: db.update });
    assert.deepEqual(res.saved, {});
    assert.equal(res.failed.error, "중단");
    assert.deepEqual(db.store, documents());
  }
});

test("다른 창의 같은 학기 저장이 발견되면 전체 묶음을 중단하고 재확인을 안내한다", async () => {
  const store = documents();
  store.kd_enroll.s1.c = "C";
  const before = structuredClone(store);
  const res = await saveShared({ specs, base: original, patch: changed, updateGroup: grouped(store) });
  assert.deepEqual(res.saved, {});
  assert.match(res.failed.error, /새로고침/);
  assert.deepEqual(store, before);
});

test("일괄 저장 응답 유실·불완전한 결과에서 개별 재저장을 하지 않는다", async () => {
  let singles = 0;
  for (const updateGroup of [
    async () => { throw new Error("응답 유실"); },
    async () => ({ ok: true, values: [1, 2] }),
    async () => ({ ok: true, values: [1, , 3] }),
    async () => undefined,
  ]) {
    const res = await saveShared({ specs, base: original, patch: changed, updateGroup, update: () => { singles++; } });
    assert.deepEqual(res.saved, {});
    assert.equal(res.failed.ok, false);
  }
  assert.equal(singles, 0);
});

test("개별 저장도 같은 학기 충돌을 거부하며 다른 학기 변경은 안전하게 병합한다", async () => {
  const db = memory(documents());
  let groups = 0;
  const save = patch => saveShared({ specs, base: original, patch, updateGroup: () => { groups++; }, update: db.update });
  db.store.kd_roster.s1.c = 3;
  const first = await save({ roster: changed.roster });
  assert.match(first.failed.error, /새로고침/);
  assert.deepEqual(first.saved, {});
  const second = await save({ roster: { ...original.roster, s2: { b: 2 } } });
  assert.equal(second.failed, null);
  assert.deepEqual(second.saved.roster, { s1: { a: 1, c: 3 }, s2: { b: 2 } });
  assert.equal(groups, 0);
});

test("두 항목의 미등록·0점·점수 변경 8,192가지 조합을 객체와 번호 있는 목록에서 대조한다", () => {
  const cases = [undefined, 0, 1, 2];
  const pairs = cases.flatMap(a => cases.map(b => [a, b]));
  const entries = pair => pair.map((v, i) => [String(i), v]).filter(([, v]) => v !== undefined);
  let blocked = 0, merged = 0;
  for (const list of [false, true]) {
    const encode = pair => list ? entries(pair).map(([id, v]) => ({ id, v })) : Object.fromEntries(entries(pair));
    const decode = value => list ? Object.fromEntries(value.map(({ id, v }) => [id, v])) : value;
    for (const base of pairs) for (const mine of pairs) for (const latest of pairs) {
      const run = () => mergeLatest(encode(base), encode(mine), encode(latest), list ? 2 : 1);
      if (base.some((v, i) => v !== mine[i] && v !== latest[i] && mine[i] !== latest[i])) {
        assert.throws(run, /새로고침/);
        blocked++;
      } else {
        const expected = base.map((v, i) => v !== mine[i] ? mine[i] : latest[i]);
        assert.deepEqual(decode(run()), Object.fromEntries(entries(expected)));
        merged++;
      }
    }
  }
  assert.deepEqual({ blocked, merged }, { blocked: 4992, merged: 3200 });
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
