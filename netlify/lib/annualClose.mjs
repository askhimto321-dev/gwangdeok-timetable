// 매년 3월 첫 예약 백업 뒤 마감본을 별도 보관한다. 정기 스냅샷 결과와 실패 상태를 섞지 않는다.
import { FIRST_YEAR, schoolYearAt } from "../../src/schoolYear.js";
import { readYearArchive, runYearArchive } from "./yearArchive.mjs";

export const archiveStateRef = (db, year) => db.collection("kd_year_archive_runs").doc(String(year));
export async function closeLastYear(db, {
  now = new Date(), read = readYearArchive, seal = runYearArchive,
} = {}) {
  const year = schoolYearAt(now) - 1;
  if (year < FIRST_YEAR) return { skipped:true };
  if (await read(db, year)) return { skipped:true };
  const ref = archiveStateRef(db, year);
  const at = now.toISOString();
  const started = await db.runTransaction(async tx => {
    const prev = (await tx.get(ref)).data();
    // 이미 마감한 학년도에서 색인이 사라졌다면 관리자가 기존 사본을 확인해야 한다.
    if (prev?.state === "complete") return false;
    if (prev?.state === "running" && +now - Date.parse(prev.at) < 16 * 60000) return false;
    tx.set(ref, { state:"running", at });
    return true;
  });
  if (!started) return { skipped:true };
  // 제한 시간이 지나 새 회차가 작업권을 얻었다면 앞선 작업이 그 상태를 바꾸지 않는다.
  const finish = state => db.runTransaction(async tx => {
    const current = (await tx.get(ref)).data();
    if (current?.state === "running" && current.at === at) tx.set(ref, { state, at });
  });
  let done;
  try {
    done = await seal(db, {year, now});
  } catch (error) {
    // 확정 직후 응답만 유실됐는지 읽어 보고, 기존 확정본은 다시 작성하지 않는다.
    done = await read(db, year).catch(() => null);
    if (!done) {
      await finish("failed").catch(() => {});
      throw error;
    }
  }
  await finish("complete");
  return done;
}
