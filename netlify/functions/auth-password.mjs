// POST /api/auth/password  { session, current, next } — 내 비밀번호 바꾸기
import { checkLoginAll } from "../lib/authCore.mjs";
import { handle, readJson, json, loadPasswordHash, storePasswordHash, markVisibleHashed, HttpError, authOptions } from "../lib/kdServer.mjs";
import { requireSession } from "../lib/session.mjs";
import { HASHED_PW } from "../../src/accountSecret.js";

export default handle(async req => {
  const body = await readJson(req);
  const { kind, id, accounts } = await requireSession(body.session);
  const next = String(body.next || "");
  if (next.length < 4) throw new HttpError(400, "새 비밀번호는 4자 이상 입력해주세요.");
  if (next === HASHED_PW) throw new HttpError(400, "쓸 수 없는 비밀번호입니다.");
  // 관리자 권한이 있는 선생님(관리자로 로그인)은 선생님 계정의 비밀번호를 씁니다.
  const matches = await checkLoginAll(accounts, id, String(body.current || ""), loadPasswordHash, authOptions());
  const match = matches.find(m => m.kind === kind);
  if (!match) throw new HttpError(401, "현재 비밀번호가 올바르지 않습니다.");
  const hashKind = match.entry?.hashKind || kind;
  // 새 암호 저장 → 목록에 평문이 남아 있으면 '암호화됨' 표시로(나눠 저장된 큰 목록도). 평문이 남으면 예전 비밀번호가 먼저 맞춰져요.
  await storePasswordHash(hashKind, id, next, { replaceVisible: false });
  if (match.via === "plain") await markVisibleHashed(match.entry?.viaTeacher ? "teacher" : kind, id, String(body.current));
  return json({ ok: true });
});

export const config = { path: "/api/auth/password" };
