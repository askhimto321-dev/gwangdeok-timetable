import { isBackupKey } from "./backupPolicy.js";
import { FIRST_YEAR, WORK_YEAR, storageScope } from "./yearScope.js";
export { FIRST_YEAR, WORK_YEAR, schoolStorageKey, schoolYearAt, assertWorkYear, localYearKey, yearChangedMessage } from "./yearScope.js";

// 이 두 함수는 화면의 논리 이름이 아닌, 저장소·백업 색인에 기록된 실제 이름에만 쓴다.
export function schoolArchiveKey(key, year) {
  return Number.isInteger(year) && year >= FIRST_YEAR && storageScope(key)?.year === year && isBackupKey(key);
}
export function activeBackupKey(key, year = WORK_YEAR) {
  const scope = storageScope(key);
  return !!scope && (scope.year === null || scope.year === year) && isBackupKey(key);
}

export function yearSession(saved, year = WORK_YEAR) {
  if ((saved?.workYear ?? FIRST_YEAR) === year) return saved;
  const current = { ...saved, workYear: year };
  for (const key of ["selectedStudentSid","selectedStudentQuery","studentWorkspaceView","studentWorkspaceTabs","section","studentId","monitorId","classViewId"]) delete current[key];
  return current;
}
