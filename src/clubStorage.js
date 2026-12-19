import { mergeLatest } from "./sharedSave.js";
import { schoolStorageKey, WORK_YEAR } from "./schoolYear.js";

export const emptyClub = { students:[], clubs:[], fix:{}, studentsSrc:null, clubsSrc:null };
function keyOf(year) {
  if (String(year) !== String(WORK_YEAR)) throw new Error("동아리 자료의 학년도를 확인하세요.");
  return schoolStorageKey("kd_club_v1:" + year, WORK_YEAR);
}
function checked(value) {
  if (!value || typeof value !== "object" || Array.isArray(value) ||
      !Array.isArray(value.students) || !Array.isArray(value.clubs) ||
      (value.fix !== undefined && (!value.fix || typeof value.fix !== "object" || Array.isArray(value.fix)))) {
    throw new Error("동아리 명단과 목록을 읽지 못했습니다. 저장된 자료를 확인하세요.");
  }
  return { ...emptyClub, ...value };
}

export async function loadClub(read, year) {
  return checked(await read(keyOf(year), emptyClub, {throwOnError:true}));
}
export async function saveClub(update, year, before, edit) {
  const base = checked(before);
  const mine = checked(edit(base));
  const result = await update(keyOf(year), emptyClub, latest =>
    mergeLatest(base, mine, checked(latest), 2), {requireLoaded:true});
  if (!result?.ok) throw new Error(result?.error || "동아리 자료의 저장 여부를 확인하지 못했습니다.");
  return checked(result.value);
}
