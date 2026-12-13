// POST /api/backup/now { session } — 관리자가 '지금 스냅샷 찍기'를 누르면 바로 전체 스냅샷을 찍어요.
import { handle, readJson, json, admin, HttpError } from "../lib/kdServer.mjs";
import { requireSession } from "../lib/session.mjs";
import { runSnapshot } from "../lib/snapshot.mjs";

export default handle(async req => {
  const body = await readJson(req);
  const who = await requireSession(body.session);
  const roles = [{ kind: who.kind }, ...(who.extras || [])];
  if (!roles.some(r => r.kind === "admin")) throw new HttpError(403, "관리자만 스냅샷을 찍을 수 있어요.");
  const { db } = admin();
  return json({ ok: true, ...(await runSnapshot(db)) });
});

export const config = { path: "/api/backup/now" };
