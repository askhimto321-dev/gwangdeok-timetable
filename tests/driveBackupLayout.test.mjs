import test from "node:test";
import assert from "node:assert/strict";
import { driveBackupLayout } from "../src/driveBackupLayout.js";

const off = { enabled:false, configured:false };
const active = { enabled:true, configured:true };

test("연결 전에는 간편 연결을 먼저 보여 주고, 웹 앱을 등록했으면 다음 단계로 이어진다", () => {
  assert.deepEqual(driveBackupLayout("off", off, false),
    { order:["script","web"], alternate:"web", waiting:false });
  assert.equal(driveBackupLayout("off", {...off,web:{ ready:true, clientOwned:true }}, false).alternate, "script");
});

test("간편 연결 사용·정지·설정 중에는 두 번째 구글 연결 버튼을 접는다", () => {
  for (const state of ["active", "paused", "pending", "paired"]) {
    assert.deepEqual(driveBackupLayout(state, off, false),
      { order:["script","web"], alternate:"web", waiting:false });
  }
});

test("웹 앱 사용 중에는 간편 연결을 접고, 두 방식 모두 연동했다면 두 상태를 보여 준다", () => {
  assert.deepEqual(driveBackupLayout("off", active, false),
    { order:["web","script"], alternate:"script", waiting:false });
  for (const state of ["active", "paused", "pending", "paired", "notice"]) {
    const { order, alternate } = driveBackupLayout(state, active, false);
    assert.equal(alternate, null);
    if (state !== "active") assert.equal(order[0], "web");
  }
});

test("조회 대기·실패 및 최근 실패 기록을 연결 전 상태로 취급하지 않는다", () => {
  assert.equal(driveBackupLayout("loading", off, false).waiting, true);
  assert.equal(driveBackupLayout("active", null, true).waiting, true);
  assert.equal(driveBackupLayout("error", active, false).alternate, null);
  assert.equal(driveBackupLayout("error", off, false).alternate, "web");
  assert.equal(driveBackupLayout("off", null, false).alternate, "script");
  assert.equal(driveBackupLayout("error", null, false).alternate, null);
  assert.equal(driveBackupLayout("active", null, false).alternate, null);
  assert.equal(driveBackupLayout("active", {...off,last:{ state:"failed" }}, false).alternate, null);
  assert.equal(driveBackupLayout("active", {...off,web:{ linked:true, mine:false }}, false).alternate, null);
});
