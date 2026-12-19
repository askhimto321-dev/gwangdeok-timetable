import { FIRST_YEAR, schoolYearAt } from "../../src/schoolYear.js";
import { handle, readJson, json, admin, secret, HttpError } from "../lib/kdServer.mjs";
import { requireSession, sessionRoles } from "../lib/session.mjs";
import { linkStudents } from "../lib/studentYearLinks.mjs";

export function yearLinksHandler({
  authenticate = requireSession, store = admin, getKey = secret, clock = () => new Date(),
  readCurrent, readIndex, readPart,
} = {}) {
  return handle(async req => {
    const body = await readJson(req);
    const year = schoolYearAt(clock());
    if (year <= FIRST_YEAR || year !== body?.year) throw new HttpError(409, "현재 학년도에만 진급 학번을 연결할 수 있습니다.");
    const who = await authenticate(body.session);
    if (!sessionRoles(who).some(r => r.kind === "admin")) throw new HttpError(403, "관리자만 학번을 연결할 수 있습니다.");
    try {
      const result = await linkStudents(store().db, body, {
        actor: [who.kind, String(who.id)], signingKey: getKey(), clock, readCurrent, readIndex, readPart,
      });
      return json(result);
    } catch (error) {
      if (error instanceof HttpError) throw error;
      // 원본을 해석하는 중 발생한 예외에는 명단 일부가 포함될 수 있다.
      throw new HttpError(503, "학번 연결 내역을 확인할 수 없습니다. 잠시 뒤 다시 시도해 주세요.");
    }
  });
}
export default yearLinksHandler();
export const config = { path: "/api/school-year/links" };
