// 관리 홈과 성적 화면에서 같은 입학연도의 자료를 조회합니다.
function getAcademicYear() {
  const now = new Date();
  return now.getMonth() < 2 ? now.getFullYear() - 1 : now.getFullYear();
}
const CURRENT_ACADEMIC_YEAR = getAcademicYear();
const DEFAULT_COHORT_SETTINGS = {
  academicYear: CURRENT_ACADEMIC_YEAR,
  cohorts: [
    { entryYear: CURRENT_ACADEMIC_YEAR - 2, currentGrade: 3, status: "재학" },
    { entryYear: CURRENT_ACADEMIC_YEAR - 1, currentGrade: 2, status: "재학" },
    { entryYear: CURRENT_ACADEMIC_YEAR, currentGrade: 1, status: "재학" },
  ],
};
function normalizeCohortSettings(value) {
  const academicYear = Number(value?.academicYear) || CURRENT_ACADEMIC_YEAR;
  const rows = Array.isArray(value?.cohorts) ? value.cohorts : DEFAULT_COHORT_SETTINGS.cohorts;
  const cohorts = rows.map(row => ({
    entryYear: Number(row?.entryYear),
    currentGrade: Number(row?.currentGrade) || null,
    status: row?.status || (Number(row?.currentGrade) ? "재학" : "졸업"),
  })).filter(row => Number.isFinite(row.entryYear));
  return { academicYear, cohorts: cohorts.length ? cohorts : DEFAULT_COHORT_SETTINGS.cohorts };
}
function cohortDataKey(entryYear, key) { return `${Number(entryYear)}:${key}`; }
// 입학연도 구분 없이 저장된 예전(legacy) 기록이 어느 입학생 것인지: entryYear가 있으면 그 값,
// 없으면 저장 시점 학년도와 학번 앞자리(그때 학년)로 계산합니다. 다른 입학생 화면에 섞이지 않게 합니다.
const legacyOwnerCache = new WeakMap();
function legacyOwnerYear(record) {
  if (!record || typeof record !== "object") return null;
  if (legacyOwnerCache.has(record)) return legacyOwnerCache.get(record);
  let owner = Number(record.entryYear) || null;
  if (!owner) {
    const counts = {};
    Object.keys(record.students || {}).forEach(sid => { const g = String(sid).charAt(0); if (/[1-3]/.test(g)) counts[g] = (counts[g] || 0) + 1; });
    const grade = Number(Object.entries(counts).sort((a, b) => b[1] - a[1])[0]?.[0]);
    const at = record.updatedAt ? new Date(record.updatedAt) : null;
    const schoolYear = at && !Number.isNaN(at.getTime()) ? (at.getMonth() + 1 >= 3 ? at.getFullYear() : at.getFullYear() - 1) : CURRENT_ACADEMIC_YEAR;
    owner = grade ? schoolYear - grade + 1 : null;
  }
  legacyOwnerCache.set(record, owner);
  return owner;
}
function legacyFor(data, entryYear, key) {
  const legacy = data?.[key];
  if (!legacy) return null;
  const owner = legacyOwnerYear(legacy);
  return !owner || owner === Number(entryYear) ? legacy : null;
}
function cohortRecord(data, entryYear, key) { return data?.[cohortDataKey(entryYear, key)] || legacyFor(data, entryYear, key); }

function entryYearForGrade(cohortSettings, grade) {
  const settings = normalizeCohortSettings(cohortSettings);
  return settings.cohorts.find(item => Number(item.currentGrade) === Number(grade) && item.status !== "졸업")?.entryYear || settings.academicYear - Number(grade) + 1;
}

export { CURRENT_ACADEMIC_YEAR, DEFAULT_COHORT_SETTINGS, normalizeCohortSettings, cohortDataKey, legacyFor, cohortRecord, entryYearForGrade };
