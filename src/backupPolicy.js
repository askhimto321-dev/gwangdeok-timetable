import { storageScope, schoolStorageKey } from "./yearScope.js";
// 자동 백업 보관 규칙(순수 함수, node 테스트용): 최근 20개 + 30일 동안 날짜마다 가장 늦은 1개.
export const BACKUP_KEEP_RECENT = 20;
export const BACKUP_KEEP_DAYS = 30;
export function pruneBackups(list, now = Date.now()) {
  const sorted = list.slice().sort((a, b) => String(b.at).localeCompare(String(a.at)));
  const keep = new Set(sorted.slice(0, BACKUP_KEEP_RECENT).map(item => item.id));
  const days = new Set();
  sorted.forEach(item => {
    const age = now - Date.parse(item.at || 0);
    // 날짜는 한국 시간 기준
    const day = new Date((Date.parse(item.at || 0) || 0) + 9 * 3600000).toISOString().slice(0, 10);
    if (age <= BACKUP_KEEP_DAYS * 86400000 && !days.has(day)) { days.add(day); keep.add(item.id); }
  });
  return { kept: sorted.filter(item => keep.has(item.id)), removed: sorted.filter(item => !keep.has(item.id)) };
}

// 수동 JSON의 허용 목록은 서버(현행 문서 ID만)와 화면(개별·이전 자료 포함)이 공유한다.
// 계정·인증, 개인 일정/개인 임시본, 첨부 원본, 분할 조각 등은 기본 제외한다.
export const BACKUP_LABELS = {
  kd_roster: "학생 명단", kd_enroll: "이동수업 출석부(수강 명단)", kd_tt: "시간표",
  kd_meta: "시간표 설정", kd_rooms: "교실 이름", kd_teacher_grade_workspaces: "성적 산출 학교 공동본",
  kd_grades_semesters: "학기 성적", kd_grades_mocks: "모의고사 성적", kd_grades_students_meta: "성적 학생 정보",
  kd_grades_cohorts: "성적 기수 설정", kd_grades_minimum_catalog_v1: "수능 최저 기준",
  kd_grades_admission: "대입 전형표", kd_grades_admission_docs: "대입 자료 목록",
  kd_grades_admission_case_sources: "대입 사례 출처", kd_grades_admission_cases: "대입 사례",
  kd_grades_admission_counseling: "상담 기록", kd_grades_counsel_surveys: "진학상담 사전 설문",
  kd_grades_admission_favorites: "관심 대학", kd_counsel_survey_open: "상담 설문 공개 설정",
  kd_counsel_survey_form_v1: "상담 설문 양식", kd_2028_recommended_subjects_v1: "2028 권장과목",
  kd_minimum_achievement_settings: "최성보 설정", kd_minimum_achievement_attendance: "최성보 출결",
  kd_min_prevent_notice: "최성보 공지", kd_notices: "공지", kd_materials: "수업 자료",
  kd_staff_notices: "교직원 공지", kd_site_announcements: "사이트 공지", kd_feedback: "의견",
  kd_academic_calendar: "학사일정", kd_grade_department_data: "학년부 자료",
  kd_handover_v1: "인수인계", kd_planner_assign_v1: "공유 일정", kd_quick_links_default: "공통 바로가기",
};
const student = id => id === "staff" ? "교직원 공용" :
  id.replace(/^([123])(\d\d)(\d\d)$/, (_, g, c, n) => `${g}학년 ${Number(c)}반 ${Number(n)}번`);
const patterns = [
  [/^kd_abbrev_([123])$/, g => `약어 매핑 · ${g}학년`],
  [/^kd_grades_admission(_docs)?_grade_([123])$/, (docs, g) => `${docs ? "대입 자료 목록" : "대입 전형표"} · ${g}학년`],
  [/^kd_addplan_v1:(\d{4}):([12]):g([123])$/, (y, s, g) => `추가학습 계획서 · ${y}학년도 ${s}학기 ${g}학년`],
  [/^kd_min_prevent_v1:(\d{4}):([12])(?::g([123]))?$/, (y, s, g = 2) => `최성보 출결·예방지도 · ${y}학년도 ${s}학기 ${g}학년`],
  [/^kd_rec_(hr|refl)_v1:(\d{4}):([123])-(\d{1,2})$/, (kind, y, g, c) => `생기부 ${kind === "hr" ? "학급담임" : "소감문"} · ${y}학년도 ${g}학년 ${c}반`],
  [/^kd_rec_events_v1_(\d{4})_([123])$/, (y, g) => `생기부 행사 · ${y}학년도 ${g}학년`],
  [/^kd_rec_sj_v1:(\d{4}):([123]-sem[12]-.+)$/, (y, book) => `생기부 교과 · ${y}학년도 ${book}`],
  [/^kd_stamps__([123])-sem([12])-(.+)$/, (g, s, name) => `수업 포트폴리오 · ${g}학년 ${s}학기 ${name}`],
  [/^kd_susi_support_plan(_presets)?_v1:(\d{5}|staff)$/, (preset, id) => `수시 지원 ${preset ? "구성" : "카드"} · ${student(id)}`],
  [/^kd_susi_compare_tray_v1:(\d{5}|staff)$/, id => `수시 대학 비교 · ${student(id)}`],
  [/^kd_counsel_todos_v1:(\d{5})$/, id => `상담 확인할 일 · ${student(id)}`],
  [/^kd_grade_sim_presets_v1:(\d{5})$/, id => `성적 시뮬레이션 · ${student(id)}`],
  [/^kd_class_placement(_review|_enroll)?_v1:(\d{4})(?::g([123]))?$/, (type, y, g = 2) => `반편성${type === "_review" ? " 점검" : type ? " 수강" : ""} · ${y}학년도 ${g}학년`],
  [/^kd_class_separation_v1:(\d{4}):([123]):(\d{1,2})$/, (y, g, c) => `분리 희망 · ${y}학년도 ${g}학년 ${c}반`],
  [/^kd_(volunteer|club)_v1:(\d{4})$/, (kind, y) => `${kind === "club" ? "동아리" : "봉사활동"} · ${y}학년도`],
  [/^kd_handover_task_v1_([\w-]+)$/, id => `인수인계 업무 · ${id}`],
];

export function backupLabel(key) {
  if (typeof key !== "string" || !key.startsWith("kd_") || key.includes("__chunk__") || /[\/\\\r\n]/.test(key)) return "";
  const scope = storageScope(key);
  if (!scope) return "";
  if (scope.key !== key) {
    const title = backupLabel(scope.key);
    return title ? `${scope.year}학년도 · ${title}` : "";
  }
  if (Object.hasOwn(BACKUP_LABELS, key)) return BACKUP_LABELS[key];
  for (const [pattern, label] of patterns) {
    const match = key.match(pattern);
    if (match) return label(...match.slice(1));
  }
  return "";
}
export const isBackupKey = key => !!backupLabel(key);
export const backupFileStamp = (date = new Date()) =>
  new Date(new Date(date).getTime() + 9 * 3600000).toISOString().slice(0, 16).replace("T", "_").replace(":", "") + "_KST";

// 새 계획서는 두 번째 저장 전까지 자동 백업 색인에 없을 수 있습니다.
export function backupExportKeys(core, indexed, snapshots, year) {
  const keys = new Set([...core.filter(isBackupKey).map(key => schoolStorageKey(key, year)), ...indexed]);
  for (const sem of [1, 2]) for (const grade of [1, 2, 3]) {
    keys.add(`kd_addplan_v1:${year}:${sem}:g${grade}`);
    keys.add(`kd_min_prevent_v1:${year}:${sem}${grade === 2 ? "" : `:g${grade}`}`);
  }
  for (const snapshot of snapshots) {
    for (const { key } of snapshot.keys) keys.add(key);
  }
  return [...keys].filter(isBackupKey);
}

// 자료 없음은 건너뛰고, 읽기 실패는 누락으로 명시합니다. 복원 전 사본은 한 건만 실패해도 중단합니다.
export async function collectBackupData(keys, read, { allowPartial = false, requirePresent = false } = {}) {
  const data = Object.create(null), failed = [];
  const pending = new Set(keys).values();
  // 복원 전에는 순서대로 확인하고, 내려받기만 동시 읽기 수를 제한해 병렬 처리한다.
  const worker = async () => {
    for (const key of pending) {
      try {
        const value = await read(key, undefined, { throwOnError: true });
        if (value !== undefined) data[key] = value;
        else if (requirePresent) throw new Error("조회한 자료가 사라졌습니다.");
      } catch (error) {
        if (!allowPartial) throw error;
        failed.push(key);
      }
    }
  };
  await Promise.all(Array.from({ length: allowPartial ? 4 : 1 }, worker));
  return { data, failed };
}
