// 예약 백업: 매일 한국 시각 12:00 · 18:00에 홈페이지 자료 전체 스냅샷을 찍어요(최근 14일치 보관).
// 관리자 › 백업·복원 › '시각 기준 되돌리기'에서 이 스냅샷으로 자료를 되살릴 수 있어요.
import { admin } from "../lib/kdServer.mjs";
import { runSnapshot } from "../lib/snapshot.mjs";

export default async () => {
  try {
    const { db } = admin();
    const result = await runSnapshot(db, { scheduled: true });
    return new Response(JSON.stringify({ ok: true, ...result }), { headers: { "content-type": "application/json" } });
  } catch (error) {
    console.error("snapshot failed", error?.message || error);
    return new Response(JSON.stringify({ ok: false }), { status: 500, headers: { "content-type": "application/json" } });
  }
};
// UTC 03:00 · 09:00 = 한국 12:00 · 18:00
export const config = { schedule: "0 3,9 * * *" };
