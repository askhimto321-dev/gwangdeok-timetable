import test from "node:test";
import assert from "node:assert/strict";
import { inventoryHandler } from "../netlify/functions/backup-keys.mjs";
import { HttpError } from "../netlify/lib/kdServer.mjs";
import { backupLabel, backupExportKeys, backupFileStamp, collectBackupData } from "../src/backupPolicy.js";

const allowed = [
  "kd_tt", "kd_rec_hr_v1:2026:2-1", "kd_rec_sj_v1:2026:2-sem2-기하-A",
  "kd_susi_support_plan_v1:20101", "kd_volunteer_v1:2026", "kd_addplan_v1:2026:2:g2",
];
const excluded = [
  "kd_accounts", "kd_accounts_public", "kd_auth_session", "kd_teacher_signups",
  "kd_personal_events_u_test", "kd_teacher_planner_v1:test", "kd_teacher_grade_workspace_v2_test_1",
  "kd_volunteer_pdf_test", "kd_volunteer_img_v1:test", "kd_classroom_attachment_test",
  "kd_unknown", "kd_susi_support_plan_v1:20101/session", "kd_roster/session", "kd_session",
];
const req = (session = "test", method = "POST") => new Request("https://example.invalid/api/backup/keys", {
  method, body: method === "POST" ? JSON.stringify({ session, kind: "admin" }) : undefined,
});

test("서명 검증 오류·일반 교사·GET 요청은 현재 문서 목록을 조회하지 않는다", async () => {
  let queries = 0;
  const endpoint = inventoryHandler(async session => {
    if (session !== "test") throw new HttpError(401, "만료");
    return { kind: "teacher", id: "demo", extras: [{ kind: "classView", id: "demo" }] };
  }, () => { queries++; throw new Error("unexpected"); });
  assert.equal((await endpoint(req("bad"))).status, 401);
  assert.equal((await endpoint(req())).status, 403);
  assert.equal((await endpoint(req("test", "GET"))).status, 405);
  assert.equal(queries, 0);
});

test("관리자와 확인된 추가 관리자 역할은 업무 ID와 제외 건수만 받고 최초 저장 자료도 포함한다", async () => {
  for (const role of [{ kind: "admin", id: "demo" }, { kind: "teacher", id: "demo", extras: [{ kind: "admin", id: "demo" }] }]) {
    const source = {
      where() { return this; },
      select(...fields) { assert.deepEqual(fields, []); return this; },
      async *stream() {
        for (const id of [...allowed, ...excluded, "kd_tt__chunk__abc__0001"]) {
          yield { id, data: () => { throw new Error("본문 읽기 금지"); } };
        }
      },
    };
    const endpoint = inventoryHandler(async () => role, () => ({ db: { collection: name => {
      assert.equal(name, "kd_timetable_kv");
      return source;
    } } }));
    const response = await endpoint(req());
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("cache-control"), "no-store");
    assert.deepEqual(await response.json(), { ok: true, keys: allowed, excluded: excluded.length });
  }
});

test("색인에 시간표만 있어도 스냅샷의 생기부와 수시를 찾고 모든 출처에서 비공개 키를 거른다", () => {
  const keys = backupExportKeys(excluded, ["kd_tt", ...excluded], [{ keys: [...allowed, ...excluded].map(key => ({ key })) }], 2026);
  assert.ok(allowed.every(key => keys.includes(key)));
  assert.ok(excluded.every(key => !keys.includes(key)));
  assert.equal(backupLabel("kd_susi_support_plan_v1:20101"), "수시 지원 카드 · 2학년 1반 1번");
  assert.equal(backupFileStamp("2026-12-31T15:35:00Z"), "2027-01-01_0035_KST");
});

test("목록 조회 직후 사라진 자료도 누락으로 기록하며 동시에 네 개 이하로 읽는다", async () => {
  let peak = 0, active = 0;
  const result = await collectBackupData(allowed, async key => {
    peak = Math.max(peak, ++active);
    await Promise.resolve();
    active--;
    return key === "kd_tt" ? undefined : 0;
  }, { allowPartial: true, requirePresent: true });
  assert.equal(peak, 4);
  assert.deepEqual(result.failed, ["kd_tt"]);
  assert.equal(Object.keys(result.data).length, allowed.length - 1);
});
