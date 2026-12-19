import test from "node:test";
import assert from "node:assert/strict";
import { stampLocalPrefix, stampQueue } from "../src/lessonStampQueue.js";
import { localYearKey } from "../src/schoolYear.js";

function device() {
  return {
    getItem(k) { return this[k] ?? null; },
    setItem(k, value) { this[k] = value; },
    removeItem(k) { delete this[k]; },
  };
}

test("작업 학년도에 따라 기기 임시본과 학생별 화면 상태를 나누고 종전 저장값을 유지한다", () => {
  for (const key of [
    "kd_contact_role_draft_v32_demo_1", "kd_grade_department_draft_v22_demo",
    "kd_neis_record_done_v1", "kd_club_ui_v1", "kd_susi_navi_view_state_patch64:demo",
    "kd_susi_support_plan_signal_v67", "kd_stamps_last_demo", "kd_stamps_sync_demo_2-sem2",
  ]) {
    assert.equal(localYearKey(key, 2026), key);
    assert.notEqual(localYearKey(key, 2027), key);
    assert.notEqual(localYearKey(key, 2027), localYearKey(key, 2028));
  }
});

test("종전 도장과 같은 반·과목의 새 도장은 저장 대기분을 서로 전송하거나 지우지 않는다", () => {
  const store = device();
  const id = "2-sem2-example";
  const old = [{ t: "before" }];
  const fresh = [{ t: "after" }];
  store.setItem("kd_stamps_q__" + id, JSON.stringify(old));
  const before = stampQueue("demo", () => store, 2026);
  const after = stampQueue("demo", () => store, 2027);
  assert.deepEqual(before.read(id), old);
  assert.deepEqual(after.read(id), []);
  assert.deepEqual(after.pendingIds(), []);
  assert.ok(after.write(id, fresh));
  assert.ok(after.write("other", fresh));
  assert.deepEqual(before.pendingIds(), [id]);
  assert.deepEqual(after.pendingIds().sort(), [id, "other"]);
  assert.deepEqual(after.acknowledge(id, fresh), []);
  assert.deepEqual(before.read(id), old);
  assert.deepEqual(after.pendingIds(), ["other"]);
});

test("새 학년도 도장 대기열·오프라인 사본·충돌 기록은 교사별로 분리한다", () => {
  const store = device();
  const owner = stampQueue("demo", () => store, 2027);
  const other = stampQueue("demo:other", () => store, 2027);
  owner.write("book", [{ t: "mark" }]);
  other.write("book", [{ t: "edit" }]);
  assert.deepEqual(owner.pendingIds(), ["book"]);
  assert.deepEqual(other.pendingIds(), ["book"]);
  assert.deepEqual(owner.read("book"), [{ t: "mark" }]);
  assert.deepEqual(other.read("book"), [{ t: "edit" }]);
  for (const kind of ["copy", "conflicts", "q"]) {
    assert.equal(stampLocalPrefix(kind, "demo", 2026), `kd_stamps_${kind}__`);
    const prefix = stampLocalPrefix(kind, "demo", 2027);
    assert.ok(!stampLocalPrefix(kind, "demo:other", 2027).startsWith(prefix));
    assert.ok(!stampLocalPrefix(kind, "demo", 2028).startsWith(prefix));
  }
});

test("기기 저장이 막힌 경우에도 전년도 미전송 도장은 올해 대기열과 섞이지 않는다", () => {
  const denied = () => { throw new Error("blocked"); };
  const before = stampQueue("demo", denied, 2026);
  const after = stampQueue("demo", denied, 2027);
  const batch = [{ t: "example" }];
  assert.equal(before.write("test", batch), false);
  assert.equal(before.inMemory("test"), true);
  assert.equal(after.inMemory("test"), false);
  assert.deepEqual(after.read("test"), []);
  assert.deepEqual(after.pendingIds(), []);
  assert.deepEqual(before.acknowledge("test", batch), []);
  assert.deepEqual(before.read("test"), []);
  const available = stampQueue("demo", device, 2026);
  assert.ok(available.write("test", []));
  assert.equal(available.inMemory("test"), false);
});
