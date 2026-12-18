// 관리자 수동 백업에서만 현재 허용된 문서 ID를 조회한다. 데이터 값과 제외된 키는 보내지 않는다.
import { FieldPath } from "firebase-admin/firestore";
import { handle, readJson, json, admin, HttpError } from "../lib/kdServer.mjs";
import { requireSession, sessionRoles } from "../lib/session.mjs";
import { isBackupKey } from "../../src/backupPolicy.js";

export function inventoryHandler(authenticate = requireSession, store = admin) {
  return handle(async req => {
    const body = await readJson(req);
    const who = await authenticate(body?.session);
    if (!sessionRoles(who).some(r => r.kind === "admin")) throw new HttpError(403, "관리자만 백업 목록을 확인할 수 있어요.");
    const { db } = store();
    const id = FieldPath.documentId();
    const keys = [];
    let excluded = 0;
    // 빈 select()는 ID만 반환한다. 대용량 원본·분할 자료를 메모리에 한꺼번에 올리지 않는다.
    const source = db.collection("kd_timetable_kv").where(id, ">=", "kd_").where(id, "<", "kd\u0060").select();
    for await (const doc of source.stream()) {
      if (doc.id.includes("__chunk__")) continue;
      if (isBackupKey(doc.id)) keys.push(doc.id);
      else excluded++;
    }
    return json({ ok: true, keys, excluded });
  });
}
export default inventoryHandler();
export const config = { path: "/api/backup/keys" };
