import { backupLabel, collectBackupData } from "./backupPolicy.js";
import { activeBackupKey, assertWorkYear, FIRST_YEAR, WORK_YEAR, schoolYearAt } from "./schoolYear.js";
import { restoreKeys, restoreNotice, restoreSelection } from "./rolloverSafety.js";

const bytes = text => new TextEncoder().encode(text).length;
const labelOrder = (a,b) => a.label.localeCompare(b.label,"ko");

// 복호화와 파일 검증은 driveClient에서 한다. 여기서는 학년도와 실제 저장 키를 다시 대조한다.
function entries(bundle, year) {
  if (bundle?.site !== "kdtime" || bundle.version !== 1 || !bundle.snapId ||
      bundle.year < FIRST_YEAR || ![year, year-1].includes(bundle.year) ||
      !Number.isFinite(Date.parse(bundle.exportedAt)) || schoolYearAt(Date.parse(bundle.exportedAt)) !== bundle.year ||
      !bundle.data || typeof bundle.data !== "object" || Array.isArray(bundle.data))
    throw new Error("현재 또는 직전 학년도의 KDTIME 백업 파일을 선택하세요.");
  const keys = Object.keys(bundle.data);
  if (!keys.length || keys.length !== bundle.count || !keys.every(k => activeBackupKey(k, bundle.year) && bundle.data[k] !== undefined))
    throw new Error("백업의 자료 수와 학년도별 항목을 확인할 수 없습니다.");
  return keys.map(key => ({ key, label:backupLabel(key), empty:bundle.data[key] == null })).sort(labelOrder);
}

export function driveRows(bundle, year = WORK_YEAR) {
  return entries(bundle,year).map(row => ({...row, bytes:bytes(JSON.stringify(bundle.data[row.key]))}));
}

// 복원 직전 화면에서 선택한 자료와 함께 갱신되는 사본만 읽는다.
// 미리보기 이후에 다른 교사가 바꾼 값은 restoreSelection의 트랜잭션 대조에서 걸러낸다.
export async function prepareDriveRestore({ bundle, keys, inventory, read, year = WORK_YEAR }) {
  assertWorkYear(year);
  const rows = entries(bundle, year);
  if (bundle.year !== year) throw new Error("직전 학년도 백업은 읽기 전용입니다.");
  const picked = new Set(Array.isArray(keys) ? keys : []);
  const chosen = rows.filter(row => picked.has(row.key));
  if (!Array.isArray(keys) || !chosen.length || chosen.length !== keys.length || chosen.some(row => row.empty))
    throw new Error("복원할 자료의 누락·중복 여부를 확인하세요.");
  const { snapId, exportedAt } = bundle;
  const incoming = new Map(chosen.map(({key}) => [key, JSON.stringify(bundle.data[key])]));
  const affected = restoreKeys(chosen);
  const touched = new Set(affected);
  const live = await inventory();
  if (live?.current !== true || !Array.isArray(live.keys) || !live.keys.every(k => activeBackupKey(k,year)))
    throw new Error("현재 자료 목록을 확인하지 못했습니다. 다시 조회하세요.");
  const existing = new Set(live.keys);
  const missing = live.keys.filter(k => !Object.hasOwn(bundle.data,k) && !touched.has(k))
    .map(backupLabel).sort((a,b) => a.localeCompare(b,"ko"));
  const { data:before } = await collectBackupData(affected, read);
  assertWorkYear(year);
  const comparison = affected.map(key => {
    if (existing.has(key) !== Object.hasOwn(before,key))
      throw new Error("자료 목록이 변경되었습니다. 복원할 자료를 다시 확인하세요.");
    const original = JSON.stringify(before[key]);
    if (original !== undefined) before[key] = JSON.parse(original);
    const source = incoming.get(key);
    return {
      key, label:backupLabel(key), before:original === undefined ? null : bytes(original),
      after:source === undefined ? null : bytes(source),
      state:source === undefined ? "함께 갱신" : original === undefined ? "새로 등록" : original === source ? "동일" : "교체",
    };
  });
  const notice = restoreNotice(chosen);
  let used = false;
  async function restore({ confirm, download, updateGroup }) {
    if (used) throw new Error("이미 확인한 복원 요청입니다. 미리보기부터 다시 진행하세요.");
    used = true;
    assertWorkYear(year);
    const stamp = new Date(exportedAt).toLocaleString("ko-KR",{timeZone:"Asia/Seoul"});
    if (await confirm(`${year}학년도 ${stamp} 백업에서 ${chosen.length}개 자료를 복원합니다.\n먼저 현재 자료의 안전 사본을 암호화하지 않은 JSON 파일로 내려받을까요? 학교가 지정한 곳에 보관하세요.`) !== true) return 0;
    const names = chosen.slice(0,10).map(row => row.label).join(", ") + (chosen.length>10 ? ` 외 ${chosen.length-10}개` : "");
    assertWorkYear(year);
    await download({ exportedAt:new Date().toISOString(), site:"kdtime", year, before:snapId, data:before });
    if (await confirm(`안전 사본을 내려받았는지 확인하세요.\n\n${names}\n\n${notice}선택한 ${chosen.length}개 자료를 ${stamp} 백업으로 되돌릴까요? 이후에 저장한 변경 사항은 덮어씁니다.`) !== true) return 0;
    return restoreSelection({
      id:snapId, year, chosen, before, read:(_,row) => JSON.parse(incoming.get(row.key)),
      confirmRosterLoss:confirm,
      updateGroup:(changes,options) => {
        assertWorkYear(year);
        return updateGroup(changes,options);
      },
    });
  }
  return { comparison, notice, missing, restore };
}
