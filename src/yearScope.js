// 저장 위치는 창을 열 때 한 번 정한다. 이전 창의 대기 중인 저장을 새 학년도로 넘기지 않는다.
export const FIRST_YEAR = 2026;
export function schoolYearAt(now = new Date()) {
  const kst = new Date(+now + 9 * 3600000);
  if (!Number.isFinite(+kst)) throw new RangeError("학년도 기준 날짜를 확인해 주세요.");
  return kst.getUTCFullYear() - (kst.getUTCMonth() < 2 ? 1 : 0);
}
export const WORK_YEAR = schoolYearAt();
const annualKeys = new Set([
  "kd_roster", "kd_enroll", "kd_tt", "kd_meta", "kd_rooms", "kd_notices", "kd_materials",
  "kd_teacher_grade_workspaces", "kd_minimum_achievement_settings", "kd_minimum_achievement_attendance",
  "kd_min_prevent_notice", "kd_grade_department_data", "kd_academic_calendar",
  "kd_grades_semesters", "kd_grades_mocks", "kd_grades_students_meta", "kd_grades_cohorts",
  "kd_grades_admission_counseling", "kd_grades_admission_favorites", "kd_grades_counsel_surveys",
  "kd_counsel_survey_open",
]);
const scoped = key => annualKeys.has(key) || /^kd_(?:personal_events_u_(?:student|monitor)_|abbrev_[123]$|stamps__|tgw_presence|susi_(?:support_plan(?:_presets)?|compare_tray)_v1:|grade_sim_presets_v1:|counsel_todos_v1:)/.test(key);
// 이미 연도를 포함하는 문서(생기부·최성보·봉사 등)는 기존 형식으로 유지한다.
const embeddedYear = key => Number(/^(?:kd_rec_events_v1_|kd_(?:rec_(?:hr|sj|refl)|addplan|min_prevent|class_placement(?:_review|_enroll)?|class_separation|club|volunteer(?:_img)?)_v1:)(\d{4})(?:[:_]|$)/.exec(key)?.[1]) || null;
const validYear = year => Number.isInteger(year) && year >= FIRST_YEAR && year <= 9999;
export function localYearKey(key, year = WORK_YEAR) {
  if (!validYear(year)) throw new RangeError("학년도를 확인해 주세요.");
  return year === FIRST_YEAR ? key : `kd_y${year}__${key}`;
}
// 물리 키를 검사할 때는 접두어가 없는 명단·시간표 등이 2026년 원본이라는 점을 보존한다.
export function storageScope(key) {
  if (typeof key !== "string" || !key || /[\/\\\r\n]/.test(key) || key.includes("__chunk__")) return null;
  if (key.startsWith("kd_y") && /^kd_y\d/.test(key)) {
    const m = /^kd_y(\d{4})__(kd_.+)$/.exec(key);
    if (!m || +m[1] <= FIRST_YEAR || !scoped(m[2])) return null;
    return { key:m[2], year:+m[1] };
  }
  return { key, year: scoped(key) ? FIRST_YEAR : embeddedYear(key) };
}
export function schoolStorageKey(key, year = WORK_YEAR) {
  const scope = storageScope(key);
  if (!scope || !validYear(year)) throw new Error("저장할 자료의 학년도를 확인해 주세요.");
  if (scope.key !== key || scope.year && !scoped(key)) {
    if (scope.year !== year) throw new Error("다른 학년도 자료를 현재 화면에서 열거나 변경할 수 없습니다.");
    return key;
  }
  return scoped(key) ? localYearKey(key, year) : key;
}
export const yearChangedMessage = "학년도가 바뀌었습니다. 작성 중인 내용을 별도로 보관한 뒤 새로고침해 주세요.";
export function assertWorkYear(year = WORK_YEAR, now = new Date()) {
  if (year !== schoolYearAt(now)) throw new Error(yearChangedMessage);
}
