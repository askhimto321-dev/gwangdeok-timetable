import test from "node:test";
import assert from "node:assert/strict";
import { pruneBackups, backupExportKeys, collectBackupData } from "../src/backupPolicy.js";

test("백업 보관: 최근 20개 + 30일간 하루 1개, 그보다 오래된 건 정리", () => {
  const now = Date.parse("2026-10-20T12:00:00Z");
  const list = [];
  // 오늘 30개(30분 간격) + 지난 40일 하루 2개씩
  for (let i = 0; i < 30; i++) list.push({ id: `t${i}`, at: new Date(now - i * 30 * 60000).toISOString() });
  for (let d = 1; d <= 40; d++) for (const h of [3, 9]) list.push({ id: `d${d}-${h}`, at: new Date(now - d * 86400000 - h * 3600000).toISOString() });
  const { kept, removed } = pruneBackups(list, now);
  assert.ok(kept.some(item => item.id === "t0"));
  // 최근 20개는 모두 남고(그 뒤 것은 날짜별 대표만)
  for (let i = 0; i < 20; i++) assert.ok(kept.some(item => item.id === `t${i}`));
  assert.ok(kept.filter(item => item.id.startsWith("t")).length <= 22);
  // 30일 안 날짜는 하루 1개씩 남음(그 날 가장 늦은 것)
  assert.ok(kept.some(item => item.id === "d5-3"));
  assert.ok(!kept.some(item => item.id === "d5-9"));
  // 30일 넘은 건 정리
  assert.ok(!kept.some(item => item.id === "d35-3"));
  assert.equal(kept.length + removed.length, list.length);
});

test("전체 내려받기는 이번 학년도 추가학습과 최성보, 스냅샷에 남은 다른 학년도의 계획서를 포함한다", () => {
  const keys = backupExportKeys(["roster"], ["roster", "kd_addplan_v1:2026:1:g2"], [
    { keys: [{ key: "kd_addplan_v1:2025:2:g1" }, { key: "kd_accounts_public" }] },
  ], 2026);
  assert.equal(new Set(keys).size, keys.length);
  assert.ok(keys.includes("kd_addplan_v1:2026:2:g3"));
  assert.ok(keys.includes("kd_min_prevent_v1:2026:2"));
  assert.ok(keys.includes("kd_min_prevent_v1:2026:2:g1"));
  assert.ok(keys.includes("kd_addplan_v1:2025:2:g1"));
  assert.ok(!keys.includes("kd_accounts_public"));
});

test("복원 직전 사본을 만들다가 읽기 실패 시 중단하고, 부분 내려받기만 누락을 구분한다", async () => {
  const read = async (key, fallback, options) => {
    assert.equal(options.throwOnError, true);
    if (key === "error") throw new Error("연결 끊김");
    return key === "missing" ? fallback : 0;
  };
  const keys = ["missing", "error", "valid"];
  await assert.rejects(() => collectBackupData(keys, read), /연결 끊김/);
  const { data, failed } = await collectBackupData(keys, read, { allowPartial: true });
  assert.deepEqual({ ...data }, { valid: 0 });
  assert.deepEqual(failed, ["error"]);
});
