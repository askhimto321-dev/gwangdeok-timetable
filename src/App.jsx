import { WorkSummary } from "./workSummary.js";
import { reportStudentAddress, permittedReportRosters } from "./studentReportRoster.js";
import ToolMark from "./ToolMark.jsx";
import { NoticeCenter, NoticeItem, useCloseNotices } from "./NoticeCenter.jsx";
import { volunteerMenus } from "./commandPalette.js";
import LoadState from "./LoadState.jsx";
import { calendarCarry } from "./rolloverSafety.js";
import { assertVacantPosition, currentStudentAccount, currentStudentAccounts, visibleAccounts } from "./studentAccountYear.js";
import { gradeNameSummary } from "./gradeStudentNames.js";
import { assertGradeYear } from "./gradeYear.js";
import { WORK_YEAR, localYearKey, yearSession, schoolYearAt, yearChangedMessage } from "./schoolYear.js";
import React, { lazy, Suspense, useState, useEffect, useCallback, useMemo, useRef } from "react";
import { createPortal } from "react-dom";
import { parseMoveRoster, rosterPreview, validRoom, parseTimetableWorkbook, timetableChanges } from "./timetableImport.js";
import { checkRosterNames } from "./rolloverSafety.js";
import { parseRegisterSheets } from "./registerImport.js";
import AccountSwitcher, { ImpersonationBar } from "./AccountSwitcher.jsx";
import { latestMockUpload } from "./mockImport.js";
import { entryYearForGrade, cohortRecord } from "./gradeCohorts.js";
import "./adminAccounts.css";
import "./workspaceFlow.css";
import "./pageFrame.css";
import { ClassStudentPicker } from "./StartPanel.jsx";
import StaffDirectory from "./StaffDirectory.jsx";
import { adminDirectory, staffRows } from "./staffDirectory.js";
import { featureAllowed, STAFF_FEATURES, featureDefault, toggleFeature, staffRoleOf, fixedGradeFeature, gradeHeadGrade, headsGrade } from "./staffPermissions.js";
import { mergeAccounts } from "./accountsMerge.js";
import { officialSubjectName, checkClassAgainstCurriculum, curriculumApplies, curriculumColumn, curriculumSubjects, ALTERNATE_PAIRS, subjectCategory } from "./curriculum.js";
import { examPeriodFromCalendar, gradeCheckDone } from "./examPeriod.js";
import { activePatchNotes, groupPatchNotes, PATCH_NOTES } from "./patchNotes.js";
import { currentRelease, previousRelease } from "./currentRelease.js";
import { noticeAudiences, noticeScope, removeConfirmedNotices } from "./adminNoticeScope.js";
import { calendarChanges, calendarRowIssue, mergeCalendarDraft, parseCalendarRows, semesterStartsFromEvents } from "./academicCalendarImport.js";
import { useIsMobile } from "./useMobile.js";
import { FabHub, CommandPalette, AcademicCalendarModal, fireOverlay, SaveStatus, MobileTabBar, MobileMoreSheet, PageTrail } from "./AppOverlays.jsx";
import { parseQuickTodo, todayItems as plannerTodayItems, schoolEventsByDate, shiftKey as plannerShiftKey, dateKey as plannerDateKey } from "./teacherPlanner.js";
import { readViewPrefs, saveViewPrefs, FONT_SCALES, DENSITIES, HERO_STYLES, FONT_FACES } from "./viewPrefs.js";
import { Phone, Moon, Sun, ChevronDown, ChevronRight, UserRound, UserCog, LogOut, GraduationCap, ShieldCheck, BarChart3, LayoutGrid, UserX, CalendarDays, ArrowLeftRight, Home as HomeIcon, User as UserIcon, Clock as ClockIcon, MoreHorizontal, Compass, Star, Trophy, Layers } from "lucide-react";
import { Search, Printer, Settings, AlertTriangle, ArrowRight, Users, Upload, FileSpreadsheet, FileText, Loader2, Check, X, Save, Database, Trash2, Lock, KeyRound, Eye, ClipboardList, Calendar, Paperclip, BookOpen, Download, Bug, MessageSquare, Send, Link2, Sparkles, Bell, BellRing, Megaphone, CheckCheck, Archive } from "lucide-react";
import { saveShared, sameValue as sameSharedValue } from "./sharedSave.js";
import { watchStorage } from "./storage.js";
import { createAdmissionSync } from "./admissionEdits.js";
import { readStorage, writeStorage, updateStorage, updateStorageGroup, readPriorCalendar, resetReadFailures, uploadClassroomAttachment, deleteClassroomAttachment, diagnoseStorageConnection, readStorageInBackground } from "./storage.js";
import { UI_MODES, getUiMode, setUiMode, isNewUi, rawColors } from "./uiMode.js";
import { TILE_TONES } from "./counselVisuals.jsx";

// 큰 분석 화면은 실제로 열 때 내려받습니다. 로그인 화면에서 NAVI·대입결과·성적분석
// 전체 코드를 한꺼번에 파싱하던 비용을 없애고, 같은 모듈 요청은 하나의 Promise로 공유합니다.
let gradesModulePromise;
let susiNaviModulePromise;
const loadGradesModule = () => gradesModulePromise || (gradesModulePromise = import("./Grades.jsx").catch(error => { gradesModulePromise=null; throw error; }));
const loadGradesData = () => loadGradesModule().then(module => module.loadGradesDB());
const loadSusiNaviModule = () => susiNaviModulePromise || (susiNaviModulePromise = import("./SusiNaviBeta.jsx").catch(error => { susiNaviModulePromise = null; throw error; }));
const preloadSusiNaviSafely = () => { loadSusiNaviModule().catch(() => {}); };
const GradesSection = lazy(() => loadGradesModule().then(module => ({ default: module.default })));
const AdminGradesUpload = lazy(() => loadGradesModule().then(module => ({ default: module.AdminGradesUpload })));
const ClassGradeOverviewPanel = lazy(() => loadGradesModule().then(module => ({ default: module.ClassGradeOverview })));
const ClassSeparationTool = lazy(() => import("./ClassSeparationTool.jsx"));
import TeacherPlanner, { PlannerHomeStrip, PlannerReminders, usePlannerData, plannerResume } from "./TeacherPlanner.jsx";
import WorkRail, { RailBadge, WorkspaceNavigation, useDesktopRail } from "./WorkRail.jsx";
import ZoneTodayBand, { ClassWeekCard, ZoneHero, schoolDayState } from "./ZoneToday.jsx";
import { RECORD_DEADLINES } from "./recordDeadlines.js";
import DetailHero from "./DetailHero.jsx";
import { PersonalAlerts, SchoolNotice, Updates } from "./LightNewNotices.jsx";
import { AcademicMonth, FeedbackColumns, PopupDraftPreview, PublishedNotices, StaffReadProgress } from "./LightNewNoticeWork.jsx";
import LnTeacherWeek from "./LnTeacherWeek.jsx";
import LnSchoolHome from "./LnSchoolHome.jsx";
import { LightNewTransition } from "./LightNewCampus.jsx";
import LightNewZone, { zoneDirectory } from "./LightNewZone.jsx";
import { CampusLoading, CampusMark, CampusFlight, CampusScenes } from "./LightNewCampus.jsx";
import SideRails from "./SideRails.jsx";
// 내 일정 주인 키: 로그인한 본인(관리자가 다른 선생님 화면을 볼 때도 본인 것)
const plannerOwnerOf = ({ loggedInTeacher, loggedInDepartment, loggedInMonitor, loggedInAdmin }) => { const user = loggedInTeacher || loggedInDepartment || loggedInMonitor || loggedInAdmin; return user ? `${loggedInTeacher ? "teacher" : loggedInDepartment ? "dept" : loggedInMonitor ? "monitor" : "admin"}.${user.id || user.name || ""}` : ""; };
const MockAnalysisPanel = lazy(() => loadGradesModule().then(module => ({ default: module.MockAnalysisDashboard })));
const AdminStudentAccounts = lazy(() => loadGradesModule().then(module => ({ default: module.AdminStudentAccounts })));
const TeacherGradeAnalyzer = lazy(() => import("./TeacherGradeAnalyzer.jsx"));
// 메뉴에 마우스를 올리거나(키보드로 가면) 그 화면 코드를 미리 받아 둬서, 누를 때 '불러오는 중'이 길게 뜨지 않게 해요.
const WORK_CHUNKS = { grades: () => import("./TeacherGradeAnalyzer.jsx"), stamps: () => import("./LessonStamps.jsx"), contacts: () => import("./GradeDepartmentTools.jsx"), placement: () => import("./ClassPlacement.jsx"), records: () => import("./RecordWriter.jsx"), handover: () => import("./Handover.jsx"), minimum: () => import("./MinimumAchievement.jsx"), admissionCases: () => import("./AdmissionCases.jsx") };
const prefetchedWork = new Set();
function prefetchWork(key) { if (!WORK_CHUNKS[key] || prefetchedWork.has(key)) return; prefetchedWork.add(key); WORK_CHUNKS[key]().catch(() => prefetchedWork.delete(key)); }
const MinimumAchievement = lazy(() => import("./MinimumAchievement.jsx"));
const GradeDepartmentTools = lazy(() => import("./GradeDepartmentTools.jsx"));
const AdminBackup = lazy(() => import("./AdminBackup.jsx"));
const LessonStamps = lazy(() => import("./LessonStamps.jsx"));
const StudentProjects = lazy(() => import("./StudentProjects.jsx"));
const RecordWriter = lazy(() => import("./RecordWriter.jsx"));
const Handover = lazy(() => import("./Handover.jsx"));
const ClassPlacement = lazy(() => import("./ClassPlacement.jsx"));
const PlacementNotice = lazy(() => import("./PlacementNotice.jsx"));
const PreventNotice = lazy(() => import("./PreventNotice.jsx"));
import InstallPrompt from "./InstallPrompt.jsx";
import { serverLogin, exchangeTicket, googleAuth, kakaoAuth, signOutAccount, takeAuthReturn, KAKAO_ERRORS, changePassword, verifySession, isLocalDev, submitTeacherSignup, saveAccountsOnServer, syncPublicAccounts, finishPasswordSealing } from "./authClient.js";
import { HASHED_PW, isHashedPw, randomInitialPassword } from "./accountSecret.js";
import { SocialLoginButtons, SocialLinkCard } from "./SocialLogin.jsx";
const SusiNaviBetaAdmin = lazy(() => loadSusiNaviModule().then(module => ({ default: module.SusiNaviBetaAdmin })));

const COLORS = { ink: "#2b2620", paper: "#faf8f3", line: "#e6e1d3", accent: "#3d5c3a", accentSoft: "#eaf0e8" };

const DAYS = ["월", "화", "수", "목", "금"];
const PERIODS = [1, 2, 3, 4, 5, 6, 7];
const PERIOD_TIME = { 1: "08:40", 2: "09:40", 3: "10:40", 4: "11:40", 5: "13:30", 6: "14:30", 7: "15:30" };
const FIXED_LABELS = { "자율": "자율/자치 시간", "자율학습": "자율/자치 시간", "진로": "진로활동", "스과": "스포츠과학" };
const GRADES = ["1", "2", "3"];
const DISABLED_GRADES = [];
// 로그인 기록(kd_session)에 들어가는 계정 칸: 서버 계정 종류 → 기록 이름
const LOGIN_SESSION_KEYS = { admin: "adminId", teacher: "teacherId", departments: "departmentId", monitors: "monitorId", classView: "classViewId", students: "studentId" };
// 관리자 계정이 하나도 없을 때 서버의 첫 관리자(ADMIN_BOOTSTRAP_PASSWORD)로 들어온 경우의 화면용 계정(비밀번호 없음)
const BOOTSTRAP_ADMIN = { id: "admin", name: "관리자" };
// 관리자 역할 계정 찾기: 관리자 전용 계정 또는 '관리자 권한'이 있는 선생님(사람 한 명 = 아이디 하나)
function adminAccountFor(list, id) {
  const own = (list?.admin || []).find(item => String(item?.id) === String(id));
  if (own) return own;
  const teacher = (list?.teacher || []).find(item => String(item?.id) === String(id) && Array.isArray(item.adminPermissions));
  if (teacher) return { id: teacher.id, name: teacher.name || "", permissions: teacher.adminPermissions, viaTeacher: true };
  const noAdmins = !(list?.admin || []).length && !(list?.teacher || []).some(item => Array.isArray(item?.adminPermissions));
  return noAdmins && String(id) === BOOTSTRAP_ADMIN.id ? BOOTSTRAP_ADMIN : null;
}
// 계정 목록 읽기: 서버가 만든 공개용 목록(비밀번호 칸 없음)을 읽고, 아직 없으면 서버에 만들어 달라고 합니다.
// 서버가 없을 때(개발 화면·옮기기 전)만 예전 원본을 읽습니다.
async function readAccountsList(fallback) {
  const missing = {};
  const shown = await readStorage("kd_accounts_public", missing);
  if (shown !== missing && shown && typeof shown === "object") return shown;
  const synced = await syncPublicAccounts();
  if (synced.status === "ok" && synced.data?.accounts) { finishPasswordSealing(synced); return synced.data.accounts; }
  return readStorage("kd_accounts", fallback);
}
const SITE_TITLE = "광덕고 데이터베이스 [BETA]";
const STUDENT_WORKSPACE_VIEWS = [
  ["grades", "성적 리포트"],
  ["admission", "대학 탐색"],
  ["consultation", "관심대학·상담"],
  ["timetable", "개인 시간표"],
  ["susiNaviBeta", "NAVI 분석"],
  ["admissionCases", "광덕고 대입 결과"],
];
const STUDENT_WORKSPACE_GROUPS = [
  // 학생 조회 = 그 학생 자체의 기록, 진학 상담 = 대학·전형을 찾고 비교하는 도구(광덕고 대입 결과·NAVI 포함).
  { label: "학생 조회", views: ["grades", "timetable"] },
  { label: "진학 상담", views: ["admission", "consultation", "susiNaviBeta", "admissionCases"] },
];
const STUDENT_WORKSPACE_VIEW_KEYS = STUDENT_WORKSPACE_VIEWS.map(([key]) => key);

export function safeRestoredWorkspaceView(savedView, savedSection = "") {
  if (!["grades", "timetable"].includes(savedView)) return savedSection === "timetable" ? "timetable" : "grades";
  return savedView;
}

// 약어 매핑(kd_abbrev_학년)은 학기마다 다를 수 있어요(예: 2학년 1학기 '일본'=일본어, 2학기 '일본'=일본어 회화).
// 학기 매핑은 __bySem[sem1|sem2]에 두고, 없으면 예전처럼 학년 공통 매핑을 써요.
export function abbrevForSemester(stored = {}, semester = "") {
  const bySem = stored && typeof stored.__bySem === "object" ? stored.__bySem : null;
  const sem = String(semester) === "sem2" || String(semester) === "2" ? "sem2" : "sem1";
  if (bySem?.[sem] && typeof bySem[sem] === "object") return bySem[sem];
  const { __bySem, ...plain } = stored || {};
  return plain;
}
export function collectEnrolledSubjectsByStudent(allEnrollments = {}, allAbbrevMaps = {}, allRosters = {}, allTimetables = {}) {
  const result = {};
  const seenByStudent = new Map();
  const normalizedAbbrevMaps = new Map();
  const scopeInfo = scopeKey => {
    const match = String(scopeKey).normalize("NFKC").trim().match(/^([1-3])\s*(?:학년)?\s*[-_ ]*\s*(?:sem)?\s*([12])\s*(?:학기)?$/i);
    return match ? { grade: match[1], semesterKey: `${match[1]}-${match[2]}` } : { grade: "", semesterKey: "" };
  };
  const normalizedSid = value => String(value ?? "").normalize("NFKC").trim().replace(/\.0$/, "");
  const abbreviationMapForGrade = (grade, semesterKey = "") => {
    const key = `${String(grade || "")}|${semesterKey}`;
    if (normalizedAbbrevMaps.has(key)) return normalizedAbbrevMaps.get(key);
    const index = new Map();
    Object.entries(abbrevForSemester(allAbbrevMaps?.[String(grade || "")] || {}, `sem${String(semesterKey).split("-")[1] || "1"}`)).forEach(([abbrev, fullName]) => {
      const abbrevKey = normalizeSubjectMatch(abbrev);
      const subject = String(fullName || "").normalize("NFKC").trim();
      if (abbrevKey && subject) index.set(abbrevKey, subject);
    });
    normalizedAbbrevMaps.set(key, index);
    return index;
  };
  const appendSubject = (rawSid, sourceSubjectValue, grade, semesterKey, extra = {}) => {
    const sid = normalizedSid(rawSid);
    const sourceSubject = String(sourceSubjectValue || "").normalize("NFKC").trim();
    if (!sid || !sourceSubject) return;
    if (!result[sid]) result[sid] = [];
    if (!seenByStudent.has(sid)) seenByStudent.set(sid, new Set());
    const seen = seenByStudent.get(sid);
    const subject = abbreviationMapForGrade(grade, semesterKey).get(normalizeSubjectMatch(sourceSubject)) || sourceSubject;
    const key = `${normalizeSubjectMatch(subject)}|${semesterKey}`;
    if (seen.has(key)) return;
    seen.add(key);
    result[sid].push({
      subject,
      sourceSubject: subject !== sourceSubject ? sourceSubject : "",
      semesterKey,
      source: "timetable",
      enrollmentStatus: "enrolled",
      ...extra,
    });
  };
  Object.entries(allEnrollments || {}).forEach(([scopeKey, scopeEnrollments]) => {
    const scope = scopeInfo(scopeKey);
    Object.entries(scopeEnrollments || {}).forEach(([rawSid, courses]) => {
      (Array.isArray(courses) ? courses : []).forEach(course => {
        const sourceSubject = String(typeof course === "string" ? course : (course?.subject || course?.subjectName || course?.name || "")).normalize("NFKC").trim();
        if (!sourceSubject) return;
        const sid = normalizedSid(rawSid);
        const grade = scope.grade || (/^[1-3]/.test(sid) ? sid.charAt(0) : "");
        appendSubject(sid, sourceSubject, grade, String(course?.semesterKey || scope.semesterKey || ""), {
          group: course?.group || "",
          hostClass: course?.hostClass || "",
        });
      });
    });
  });

  // 이동수업 출석부에 없는 공통/학급 과목도 실제 학생 시간표에는 존재합니다. 이전 구현은
  // enrollments만 읽었기 때문에 학급 시간표의 `미적`을 관리자가 `미적분I`로 매핑해도 NAVI
  // 이수 목록으로 전달되지 않았습니다. 학급별 고정 칸을 한 번만 추출한 뒤 해당 반 학생에게
  // 합치며, 이동수업 칸은 학생별 출석부 없이는 소속 그룹을 알 수 없으므로 여기서 제외합니다.
  Object.entries(allRosters || {}).forEach(([scopeKey, scopeRoster]) => {
    const scope = scopeInfo(scopeKey);
    const scopeTimetables = allTimetables?.[scopeKey] || {};
    const fixedSubjectsByClass = new Map();
    Object.values(scopeRoster || {}).forEach(student => {
      const classKey = String(student?.class ?? "").trim();
      if (!classKey || fixedSubjectsByClass.has(classKey)) return;
      const grid = scopeTimetables[classKey];
      const subjects = [];
      if (grid) DAYS.forEach(day => (grid[day] || []).forEach(cell => {
        if (!cell || isMoveSlot(cell)) return;
        const subject = parseCompositeLabel(cell).subject;
        if (subject && !IGNORED_COMMON_LABELS.has(displaySubjectLabel(subject))) subjects.push(subject);
      }));
      fixedSubjectsByClass.set(classKey, subjects);
    });
    Object.entries(scopeRoster || {}).forEach(([rawSid, student]) => {
      const sid = normalizedSid(rawSid);
      const grade = scope.grade || (/^[1-3]/.test(sid) ? sid.charAt(0) : "");
      const classKey = String(student?.class ?? "").trim();
      // 같은 과목이 주에 몇 번 있는지(주당 시수)를 함께 넘겨 성적 시뮬레이터의 학점 기본값으로 씁니다.
      const counts = new Map();
      (fixedSubjectsByClass.get(classKey) || []).forEach(subject => counts.set(subject, (counts.get(subject) || 0) + 1));
      counts.forEach((weeklyHours, subject) => appendSubject(sid, subject, grade, scope.semesterKey, { timetableKind: "fixed", hostClass: classKey, weeklyHours }));
    });
  });
  return result;
}

const EMPTY_ACCOUNTS = { admin: [], classView: [], departments: [], teacher: [], teacherPending: [], monitors: [], students: [] };
// 공용 자료가 저장되는 곳. depth: 내가 바꾼 것을 몇 단계까지 나눠 합칠지(명단·시간표는 파일로 바꿔 넣으니 학기 단위까지만)
const SHARED_DB = {
  roster: { key: "kd_roster", empty: {}, depth: 1 },
  enrollments: { key: "kd_enroll", empty: {}, depth: 1 },
  timetables: { key: "kd_tt", empty: {}, depth: 1 },
  meta: { key: "kd_meta", empty: {}, depth: 1 },
  roomNames: { key: "kd_rooms", empty: {}, depth: 1 },
  announcements: { key: "kd_notices", empty: {} },
  materials: { key: "kd_materials", empty: {} },
  feedback: { key: "kd_feedback", empty: [] },
  staffNotices: { key: "kd_staff_notices", empty: [] },
  siteAnnouncements: { key: "kd_site_announcements", empty: [] },
  academicCalendar: { key: "kd_academic_calendar", empty: {} },
  teacherGradeWorkspaces: { key: "kd_teacher_grade_workspaces", empty: {} },
  minimumAchievementSettings: { key: "kd_minimum_achievement_settings", empty: {} },
  minimumAchievementAttendance: { key: "kd_minimum_achievement_attendance", empty: {} },
  gradeDepartmentData: { key: "kd_grade_department_data", empty: {} },
};
const SHARED_GRADES = {
  minimumCatalog: { key: "kd_grades_minimum_catalog_v1", empty: {}, depth: 0 },
  semesterData: { key: "kd_grades_semesters", empty: {}, depth: 1 },
  mockData: { key: "kd_grades_mocks", empty: {}, depth: 1 },
  cohortSettings: { key: "kd_grades_cohorts", empty: {}, depth: 0 },
  admissionCaseSources: { key: "kd_grades_admission_case_sources", empty: [], depth: 0 },
  admissionCases: { key: "kd_grades_admission_cases", empty: [], depth: 0 },
  admissionFavorites: { key: "kd_grades_admission_favorites", empty: {} },
  admissionCounseling: { key: "kd_grades_admission_counseling", empty: {} },
  counselSurveys: { key: "kd_grades_counsel_surveys", empty: {} },
};
const EMPTY_DB = { roster: {}, enrollments: {}, timetables: {}, meta: {}, roomNames: {}, announcements: {}, materials: {}, feedback: [], staffNotices: [], siteAnnouncements: [], teacherGradeWorkspaces: {}, minimumAchievementSettings: {}, minimumAchievementAttendance: {}, gradeDepartmentData: {} };
const TEACHER_ROLE_LABELS = { homeroom: "학급담임", gradeHead: "학년부장", other: "교과담임" };
function normalizeGradeAccessList(value) {
  const values = Array.isArray(value) ? value : (value ? [value] : []);
  return Array.from(new Set(values.map(String).filter(item => GRADES.includes(item))));
}
function normalizedTeacherRole(teacher) {
  if (teacher?.teacherRole && TEACHER_ROLE_LABELS[teacher.teacherRole]) return teacher.teacherRole;
  return teacher?.homeroomClass ? "homeroom" : "other";
}
function teacherRoleGrade(teacher) {
  if (staffRoleOf(teacher) === "gradeHead") return gradeHeadGrade(teacher);
  const candidate = String(teacher?.roleGrade || teacher?.homeroomGrade || teacher?.gradeHeadGrade || "2");
  return GRADES.includes(candidate) ? candidate : "2";
}
function teacherGradeAccess(teacher) {
  if (!teacher) return [];
  const role = normalizedTeacherRole(teacher);
  if (role === "homeroom" || role === "gradeHead") return [teacherRoleGrade(teacher)].filter(Boolean);
  return normalizeGradeAccessList(teacher.gradeAccessGrades || teacher.studentGradeAccessGrades);
}
function teacherTimetableAccess(teacher) {
  if (!teacher) return [];
  const role = normalizedTeacherRole(teacher);
  if (role === "homeroom" || role === "gradeHead") return [teacherRoleGrade(teacher)].filter(Boolean);
  return normalizeGradeAccessList(teacher.timetableAccessGrades || teacher.studentTimetableAccessGrades);
}
// 부서 공용 계정: 전 학년 조회(고치기는 교과담임 수준까지, 생기부는 조회 전용)
function departmentGradeAccess(account) {
  return account ? [...GRADES] : [];
}
function departmentTimetableAccess(account) {
  return account ? [...GRADES] : [];
}
function applyAutomaticTeacherAccess(teacher, fallbackGrade = "2") {
  const role = normalizedTeacherRole(teacher);
  const roleGrade = role === "gradeHead" ? gradeHeadGrade(teacher)
    : GRADES.includes(String(teacher?.roleGrade || "")) ? String(teacher.roleGrade) : String(fallbackGrade);
  const base = {
    ...teacher,
    teacherRole: role,
    roleGrade,
    gradeAccessGrades: normalizeGradeAccessList(teacher?.gradeAccessGrades || teacher?.studentGradeAccessGrades),
    timetableAccessGrades: normalizeGradeAccessList(teacher?.timetableAccessGrades || teacher?.studentTimetableAccessGrades),
  };
  if (role === "homeroom" || role === "gradeHead") {
    base.gradeAccessGrades = [roleGrade].filter(Boolean);
    base.timetableAccessGrades = [roleGrade].filter(Boolean);
  }
  if (role !== "homeroom") base.homeroomClass = "";
  return base;
}

/* ---------- helpers ---------- */
function parseMoveSlot(cell) {
  if (!cell) return null;
  const m = String(cell).trim().match(/^([A-Z])(?:\((\d+)\))?_(.+)$/);
  if (!m) return null;
  return { group: m[1], subgroup: m[2] || null, abbrev: m[3], rawGroup: m[2] ? `${m[1]}(${m[2]})` : m[1] };
}
function isMoveSlot(cell) { return !!parseMoveSlot(cell); }
function moveSlotAbbrev(cell) { return parseMoveSlot(cell)?.abbrev || null; }
function moveSlotGroup(cell) { return parseMoveSlot(cell)?.group || null; }
function normalizeGroupCode(value) {
  const m = String(value || "").trim().toUpperCase().match(/^([A-Z])/);
  return m ? m[1] : "";
}
function displaySubjectLabel(value) {
  const subject = String(value || "").trim();
  return FIXED_LABELS[subject] || subject;
}
function parseCompositeLabel(raw) {
  const m = raw.match(/^(.+?)\((.+)\)$/);
  if (m) return { subject: m[1].trim(), location: m[2].trim() };
  return { subject: raw };
}
function emptyGrid() { const g = {}; DAYS.forEach(d => { g[d] = Array(7).fill(null); }); return g; }
function normalizeSubjectMatch(value) {
  return String(value || "")
    .normalize("NFKC")
    .replace(/\s+/g, "")
    .replace(/[·ㆍ:：,./\\\-_[\]{}()]/g, "")
    .replace(/[Ⅰ]/g, "I")
    .replace(/[Ⅱ]/g, "II")
    .toLowerCase();
}
function subseqScore(abbrev, clean) {
  const a = normalizeSubjectMatch(abbrev);
  const c = normalizeSubjectMatch(clean);
  if (!a || !c) return 0;
  if (a === c) return 180;
  if (c.startsWith(a)) return 145 + Math.min(a.length, 12);
  if (c.includes(a)) return 130 + Math.min(a.length, 12);
  let i = 0; for (const ch of c) { if (i < a.length && ch === a[i]) i++; }
  return i === a.length ? 75 + Math.min(a.length, 12) : 0;
}
function subjectWordInitials(value) {
  return String(value || "").normalize("NFKC").trim().split(/\s+/).map(word => normalizeSubjectMatch(word)).filter(Boolean).map(word => word[0]).join("");
}
function abbreviationSubjectScore(abbrev, subject) {
  const raw = normalizeSubjectMatch(abbrev);
  const a = raw.replace(/\d+$/g, "") || raw;
  const c = normalizeSubjectMatch(subject);
  const initials = subjectWordInitials(subject);
  if (!a || !c) return 0;
  if (a === c) return 320;
  if (c.startsWith(a)) return 280 + Math.min(a.length, 12);
  if (initials && initials === a) return 270 + Math.min(a.length, 12);
  if (initials && initials.startsWith(a)) return 250 + Math.min(a.length, 12);
  // 과목명 중간의 일반 단어가 우연히 같다는 이유만으로 연결하지 않도록 낮은 점수만 줍니다.
  if (c.includes(a)) return 105 + Math.min(a.length, 12);
  const seq = subseqScore(a, c);
  return seq ? Math.min(120, seq) : 0;
}
function abbreviationLooksCompatible(abbrev, subject) {
  const raw = normalizeSubjectMatch(abbrev);
  const a = raw.replace(/\d+$/g, "") || raw;
  const c = normalizeSubjectMatch(subject);
  const initials = subjectWordInitials(subject);
  if (!a || !c) return false;
  // 예: "물질" → "세포와 물질대사"는 중간 단어 일치일 뿐이므로 명시 매핑이어도 신뢰하지 않습니다.
  if (c.includes(a) && !c.startsWith(a) && !(initials && initials.startsWith(a))) return false;
  return abbreviationSubjectScore(a, subject) >= 75;
}
function subjectNameScore(left, right) {
  const a = normalizeSubjectMatch(left), b = normalizeSubjectMatch(right);
  if (!a || !b) return 0;
  if (a === b) return 260;
  if (a.includes(b) || b.includes(a)) return 210 + Math.min(a.length, b.length, 20);
  return Math.max(subseqScore(a, b), subseqScore(b, a));
}
function collectMoveAbbrevs(grid) {
  const found = new Set();
  if (!grid) return [];
  DAYS.forEach(day => (grid[day] || []).forEach(cell => {
    if (isMoveSlot(cell)) {
      const value = moveSlotAbbrev(cell);
      if (value) found.add(value);
    }
  }));
  return Array.from(found);
}
function resolveSubjectAbbrev(subject, abbrevMap = {}, grid = null) {
  const candidates = collectMoveAbbrevs(grid);
  const pool = candidates.length ? candidates : Object.keys(abbrevMap || {});
  if (!normalizeSubjectMatch(subject)) return null;

  // 1) 약어 자체가 과목명의 시작/단어 머리글자와 강하게 맞으면 저장된 예전 매핑보다 우선합니다.
  //    세포와 물질대사에서 "세포"가 "물질"보다 우선되어 I/J 블록이 뒤바뀌는 오류를 막습니다.
  let lexicalBest = null, lexicalScore = 0, lexicalTied = false;
  pool.forEach(abbr => {
    const score = abbreviationSubjectScore(abbr, subject);
    if (score > lexicalScore) { lexicalBest = abbr; lexicalScore = score; lexicalTied = false; }
    else if (score === lexicalScore && score > 0 && abbr !== lexicalBest) lexicalTied = true;
  });
  if (lexicalBest && lexicalScore >= 220 && (!lexicalTied || lexicalScore >= 280)) return lexicalBest;

  // 2) 관리자 저장 매핑은 약어와 과목명이 의미상 호환될 때만 사용합니다.
  let explicit = null, explicitScore = 0;
  Object.entries(abbrevMap || {}).forEach(([abbr, mapped]) => {
    if (candidates.length && !candidates.includes(abbr)) return;
    if (!abbreviationLooksCompatible(abbr, subject)) return;
    const score = subjectNameScore(mapped, subject);
    if (score > explicitScore) { explicitScore = score; explicit = abbr; }
  });
  if (explicit && explicitScore >= 210) return explicit;

  // 3) 마지막으로 보수적으로 점수가 가장 높은 약어만 선택합니다.
  let best = null, bestScore = 0, tied = false;
  pool.forEach(abbr => {
    const mapped = abbrevMap?.[abbr];
    const semantic = abbreviationSubjectScore(abbr, subject);
    const mappedScore = mapped && abbreviationLooksCompatible(abbr, subject) ? subjectNameScore(mapped, subject) : 0;
    const score = Math.max(semantic, mappedScore >= 210 ? 200 : 0);
    if (score > bestScore) { best = abbr; bestScore = score; tied = false; }
    else if (score === bestScore && score > 0 && abbr !== best) tied = true;
  });
  if (!best || bestScore < 75 || (tied && bestScore < 220)) return null;
  return best;
}
function suggestAbbrevMapping(abbrevs, subjects) {
  const out = {};
  [...abbrevs].forEach(a => {
    let best = null, bestScore = 0, tied = false;
    subjects.forEach(s => {
      const sc = abbreviationSubjectScore(a, s);
      if (sc > bestScore) { bestScore = sc; best = s; tied = false; }
      else if (sc === bestScore && sc > 0 && s !== best) tied = true;
    });
    // 중간 단어 포함 정도의 약한 유사도는 자동 저장하지 않습니다.
    if (best && bestScore >= 180 && (!tied || bestScore >= 250)) out[a] = best;
  });
  return out;
}

const IGNORED_COMMON_LABELS = new Set(["자율학습", "진로활동", "자율", "진로"]);
function extractCommonSubjects(db, scopeKey) {
  const s = new Set();
  const classes = (db.timetables || {})[scopeKey] || {};
  Object.values(classes).forEach(grid => {
    DAYS.forEach(day => (grid[day] || []).forEach(cell => {
      if (!cell || isMoveSlot(cell)) return;
      const { subject } = parseCompositeLabel(cell);
      const label = displaySubjectLabel(subject);
      if (!IGNORED_COMMON_LABELS.has(label)) s.add(subject);
    }));
  });
  return Array.from(s).sort((a, b) => a.localeCompare(b, "ko"));
}
function extractClasses(db, scopeKey) {
  const classes = (db.timetables || {})[scopeKey] || {};
  return Object.keys(classes).sort((a, b) => a - b);
}
function extractElectiveSubjects(db, scopeKey) {
  const s = new Set();
  const sc = (db.enrollments || {})[scopeKey] || {};
  Object.values(sc).forEach(list => list.forEach(c => s.add(c.subject)));
  return Array.from(s).sort((a, b) => a.localeCompare(b, "ko"));
}
function extractElectiveGroups(db, scopeKey, subject) {
  const s = new Set();
  const sc = (db.enrollments || {})[scopeKey] || {};
  Object.values(sc).forEach(list => list.forEach(c => { if (c.subject === subject) s.add(c.group); }));
  return Array.from(s).sort();
}
function targetKeyFor(kind, subject, target) {
  return kind === "common" ? `COMMON_${subject}_${target}` : `${subject}_${target}`;
}
function subjectKeyFor(subject) {
  return `SUBJECT_${String(subject || "").trim()}`;
}
function homeroomKeyFor(classNum) {
  return `HOMEROOM_${classNum}`;
}
// Defensive normalizer: older data was stored as a single {text,...} object per key;
// newer data is an array of such objects. This safely handles both plus missing/null.
function asNoticeArray(v) {
  if (!v) return [];
  if (Array.isArray(v)) return v;
  if (typeof v === "object" && v.text) return [v];
  return [];
}
// 공지 한 칸(학기 › 대상)만 고치기: 저장 직전 최신 공지에 적용해 다른 선생님 공지를 지우지 않아요
const editNotices = (scope, target, change) => all => {
  const inScope = all?.[scope] || {};
  return { ...(all || {}), [scope]: { ...inScope, [target]: change(asNoticeArray(inScope[target])) } };
};
// 남은 공지가 쓰는 첨부파일 경로(지운 공지의 파일을 정리할 때 다른 공지가 쓰는 파일은 남겨요)
function noticeFilePaths(all) {
  const paths = new Set();
  Object.values(all || {}).forEach(targets => Object.values(targets || {}).forEach(list => asNoticeArray(list).forEach(entry => (entry.attachments || []).forEach(file => {
    if (file.path || file.dataKey) paths.add(file.path || file.dataKey);
  }))));
  return paths;
}
function asMaterialArray(v) {
  if (!v) return [];
  if (Array.isArray(v)) return v;
  if (typeof v === "object" && (v.title || v.text || v.attachments)) return [v];
  return [];
}
function getReadIds(sid) {
  try { return new Set(JSON.parse(localStorage.getItem(localYearKey(`kd_read_${sid}`)) || "[]")); }
  catch { return new Set(); }
}
function markRead(sid, ids) {
  try {
    const cur = getReadIds(sid);
    ids.forEach(id => cur.add(id));
    localStorage.setItem(localYearKey(`kd_read_${sid}`), JSON.stringify(Array.from(cur)));
    window.dispatchEvent(new CustomEvent("kd-notice-read", { detail: { sid } }));
  } catch { /* localStorage unavailable */ }
}
const NOTICE_CATEGORIES = ["공지", "수업자료", "수행평가", "과제"];
const HOMEROOM_CATEGORIES = ["공지사항", "제출", "신청", "상담"];
const NOTICE_CATEGORY_COLOR = {
  "공지": { bg: "#fff8e6", border: "#f0dca0", text: "#8a6d1f" },
  "수업자료": { bg: "#edf4fb", border: "#c7d9ee", text: "#315f8a" },
  "수행평가": { bg: "#fdeeee", border: "#f0b8b8", text: "#a3402b" },
  "과제": { bg: "#eaf1fb", border: "#b8d0f0", text: "#2b5aa3" },
  "공지사항": { bg: "#f2eefb", border: "#cdb8f0", text: "#5c2ba3" },
  "제출": { bg: "#eafbf0", border: "#b8f0cd", text: "#1f7d43" },
  "신청": { bg: "#fbf3ea", border: "#f0d5b8", text: "#a3641f" },
  "상담": { bg: "#eaf7fb", border: "#b8e5f0", text: "#1f7a9c" },
};

function classroomUploadErrorMessage(error) {
  const code = String(error?.code || "");
  const message = String(error?.message || error || "");
  if (code.includes("storage/unauthorized")) return "첨부파일 업로드 권한이 없습니다. Firebase Authentication의 익명 로그인 제공업체와 Storage 규칙(request.auth != null)을 확인해주세요.";
  if (code.includes("storage/bucket-not-found") || code.includes("storage/unknown") || /bucket/i.test(message)) {
    return "Firebase Storage가 아직 활성화되지 않았거나 저장소 설정이 올바르지 않습니다.";
  }
  if (code.includes("storage/quota-exceeded")) return "Firebase Storage 사용량 한도를 초과했습니다.";
  if (code.includes("storage/retry-limit-exceeded")) return "첨부파일 업로드 연결이 중단되었습니다. 관리자 → 계정 관리 → 양식·연결 진단에서 Storage 연결을 확인해주세요.";
  if (code.includes("auth/operation-not-allowed")) return "Firebase 익명 로그인이 비활성화되어 있습니다. Authentication → 로그인 방법에서 익명 로그인을 활성화해주세요.";
  return message || "첨부파일 업로드 중 오류가 발생했습니다. 관리자 화면의 Storage 연결 진단을 실행해주세요.";
}

function describeNoticeTarget(targetKey, storedLabel = "") {
  if (storedLabel) return storedLabel;
  const key = String(targetKey || "");
  if (key.startsWith("HOMEROOM_")) return `${key.replace("HOMEROOM_", "")}반 학급`;
  if (key.startsWith("STUDENT_")) return `학생 ${key.replace("STUDENT_", "")}`;
  if (key.startsWith("SUBJECT_")) return `${key.replace("SUBJECT_", "")} 전체 수강생`;
  if (key.startsWith("COMMON_")) {
    const body = key.replace("COMMON_", "");
    const lastUnderscore = body.lastIndexOf("_");
    if (lastUnderscore > 0) return `${body.slice(0, lastUnderscore)} · ${body.slice(lastUnderscore + 1)}반`;
  }
  const lastUnderscore = key.lastIndexOf("_");
  if (lastUnderscore > 0) return `${key.slice(0, lastUnderscore)} · ${key.slice(lastUnderscore + 1)}그룹`;
  return key || "대상 미상";
}

function noticeAuthoredBy(notice, teacher) {
  if (!notice || !teacher) return false;
  if (notice.teacherId && teacher.id) return String(notice.teacherId) === String(teacher.id);
  return String(notice.teacherName || "").trim() === String(teacher.name || "").trim();
}

/* ============================================================
   Pure-JS DEFLATE (raw) decoder — no browser API / no external lib.
   Needed because DecompressionStream support/behavior can vary by
   embedding context; this guarantees identical results everywhere.
   ============================================================ */
function inflateRaw(input) {
  let pos = 0, bitBuf = 0, bitCnt = 0;
  const out = [];
  function getBit() { if (bitCnt === 0) { bitBuf = input[pos++]; bitCnt = 8; } const b = bitBuf & 1; bitBuf >>= 1; bitCnt--; return b; }
  function getBits(n) { let v = 0; for (let i = 0; i < n; i++) v |= getBit() << i; return v; }
  function buildTree(lengths) {
    const maxBits = Math.max(0, ...lengths);
    const blCount = new Array(maxBits + 1).fill(0);
    lengths.forEach(l => { if (l > 0) blCount[l]++; });
    const nextCode = new Array(maxBits + 1).fill(0);
    let code = 0;
    for (let bits = 1; bits <= maxBits; bits++) { code = (code + blCount[bits - 1]) << 1; nextCode[bits] = code; }
    const codes = new Array(lengths.length).fill(0);
    for (let n = 0; n < lengths.length; n++) { const len = lengths[n]; if (len > 0) { codes[n] = nextCode[len]; nextCode[len]++; } }
    const map = new Map();
    for (let n = 0; n < lengths.length; n++) { if (lengths[n] > 0) map.set(lengths[n] + ":" + codes[n], n); }
    return { map, maxBits };
  }
  function decodeSymbol(tree) {
    let code = 0, len = 0;
    while (len < tree.maxBits) { code = (code << 1) | getBit(); len++; const sym = tree.map.get(len + ":" + code); if (sym !== undefined) return sym; }
    throw new Error("invalid huffman code");
  }
  const LEN_BASE = [3,4,5,6,7,8,9,10,11,13,15,17,19,23,27,31,35,43,51,59,67,83,99,115,131,163,195,227,258];
  const LEN_EXTRA = [0,0,0,0,0,0,0,0,1,1,1,1,2,2,2,2,3,3,3,3,4,4,4,4,5,5,5,5,0];
  const DIST_BASE = [1,2,3,4,5,7,9,13,17,25,33,49,65,97,129,193,257,385,513,769,1025,1537,2049,3073,4097,6145,8193,12289,16385,24577];
  const DIST_EXTRA = [0,0,0,0,1,1,2,2,3,3,4,4,5,5,6,6,7,7,8,8,9,9,10,10,11,11,12,12,13,13];
  const CLEN_ORDER = [16,17,18,0,8,7,9,6,10,5,11,4,12,3,13,2,14,1,15];
  function fixedLitTree() {
    const lengths = new Array(288);
    for (let i = 0; i <= 143; i++) lengths[i] = 8;
    for (let i = 144; i <= 255; i++) lengths[i] = 9;
    for (let i = 256; i <= 279; i++) lengths[i] = 7;
    for (let i = 280; i <= 287; i++) lengths[i] = 8;
    return buildTree(lengths);
  }
  function fixedDistTree() { return buildTree(new Array(30).fill(5)); }
  let finalBlock = false;
  while (!finalBlock) {
    finalBlock = getBit() === 1;
    const type = getBits(2);
    if (type === 0) {
      bitCnt = 0;
      const len = input[pos] | (input[pos + 1] << 8); pos += 4;
      for (let i = 0; i < len; i++) out.push(input[pos++]);
    } else {
      let litTree, distTree;
      if (type === 1) { litTree = fixedLitTree(); distTree = fixedDistTree(); }
      else if (type === 2) {
        const hlit = getBits(5) + 257, hdist = getBits(5) + 1, hclen = getBits(4) + 4;
        const clLengths = new Array(19).fill(0);
        for (let i = 0; i < hclen; i++) clLengths[CLEN_ORDER[i]] = getBits(3);
        const clTree = buildTree(clLengths);
        const lengths = [];
        while (lengths.length < hlit + hdist) {
          const sym = decodeSymbol(clTree);
          if (sym < 16) lengths.push(sym);
          else if (sym === 16) { const rep = getBits(2) + 3; const prev = lengths[lengths.length - 1]; for (let i = 0; i < rep; i++) lengths.push(prev); }
          else if (sym === 17) { const rep = getBits(3) + 3; for (let i = 0; i < rep; i++) lengths.push(0); }
          else { const rep = getBits(7) + 11; for (let i = 0; i < rep; i++) lengths.push(0); }
        }
        litTree = buildTree(lengths.slice(0, hlit));
        distTree = buildTree(lengths.slice(hlit));
      } else throw new Error("invalid deflate block type");
      while (true) {
        const sym = decodeSymbol(litTree);
        if (sym < 256) out.push(sym);
        else if (sym === 256) break;
        else {
          const li = sym - 257;
          const length = LEN_BASE[li] + getBits(LEN_EXTRA[li]);
          const dsym = decodeSymbol(distTree);
          const dist = DIST_BASE[dsym] + getBits(DIST_EXTRA[dsym]);
          const start = out.length - dist;
          for (let i = 0; i < length; i++) out.push(out[start + i]);
        }
      }
    }
  }
  return new Uint8Array(out);
}

/* ---------- pure JS OLE/CFB reader (no external deps) ---------- */
function readCFB(buf) {
  const dv = new DataView(buf);
  if (dv.byteLength < 512) throw new Error("파일이 너무 작아 올바른 한글 문서가 아닙니다.");
  const sig = [0, 1, 2, 3, 4, 5, 6, 7].map(i => dv.getUint8(i));
  const expected = [0xD0, 0xCF, 0x11, 0xE0, 0xA1, 0xB1, 0x1A, 0xE1];
  if (!sig.every((b, i) => b === expected[i])) throw new Error("올바른 한글(.hwp 5.0) 파일이 아닙니다. (OLE 서명 불일치)");
  const sectorShift = dv.getUint16(30, true);
  const miniSectorShift = dv.getUint16(32, true);
  const sectorSize = 1 << sectorShift;
  const miniSectorSize = 1 << miniSectorShift;
  const firstDirSector = dv.getUint32(48, true);
  const miniCutoff = dv.getUint32(56, true);
  const firstMiniFatSector = dv.getUint32(60, true);
  const firstDifatSector = dv.getUint32(68, true);
  const numDifatSectors = dv.getUint32(72, true);
  const FREESECT = 0xFFFFFFFF, ENDOFCHAIN = 0xFFFFFFFE;

  function sectorOffset(sec) { return 512 + sec * sectorSize; }
  function readSector(sec) { const off = sectorOffset(sec); return buf.slice(off, off + sectorSize); }

  let difat = [];
  for (let i = 0; i < 109; i++) { const v = dv.getUint32(76 + i * 4, true); if (v !== FREESECT) difat.push(v); }
  let difatSec = firstDifatSector;
  for (let i = 0; i < numDifatSectors && difatSec !== ENDOFCHAIN && difatSec !== FREESECT; i++) {
    const s = readSector(difatSec); const sdv = new DataView(s);
    const perSector = sectorSize / 4 - 1;
    for (let j = 0; j < perSector; j++) { const v = sdv.getUint32(j * 4, true); if (v !== FREESECT) difat.push(v); }
    difatSec = sdv.getUint32(sectorSize - 4, true);
  }

  const fat = new Uint32Array(difat.length * (sectorSize / 4));
  let idx = 0;
  difat.forEach(sec => { const s = readSector(sec); const sdv = new DataView(s); for (let j = 0; j < sectorSize / 4; j++) fat[idx++] = sdv.getUint32(j * 4, true); });

  function getChain(startSec) {
    const chain = []; let sec = startSec, guard = 0;
    while (sec !== ENDOFCHAIN && sec !== FREESECT && sec < fat.length && guard < 1000000) { chain.push(sec); sec = fat[sec]; guard++; }
    return chain;
  }
  function readStreamBySectorChain(startSec, size) {
    const chain = getChain(startSec); const out = new Uint8Array(size); let pos = 0;
    for (const sec of chain) { const s = new Uint8Array(readSector(sec)); const take = Math.min(sectorSize, size - pos); out.set(s.subarray(0, take), pos); pos += take; if (pos >= size) break; }
    return out;
  }

  const dirChain = getChain(firstDirSector);
  const entriesPerSector = sectorSize / 128;
  const entries = [];
  dirChain.forEach(sec => {
    const s = readSector(sec); const sdv = new DataView(s);
    for (let i = 0; i < entriesPerSector; i++) {
      const base = i * 128;
      const nameLen = sdv.getUint16(base + 64, true);
      let name = ""; for (let c = 0; c < Math.max(0, (nameLen / 2) - 1); c++) name += String.fromCharCode(sdv.getUint16(base + c * 2, true));
      const type = sdv.getUint8(base + 66);
      const left = sdv.getUint32(base + 68, true), right = sdv.getUint32(base + 72, true), child = sdv.getUint32(base + 76, true);
      const startSec = sdv.getUint32(base + 116, true), sizeLow = sdv.getUint32(base + 120, true);
      entries.push({ name, type, left, right, child, startSec, size: sizeLow });
    }
  });

  const root = entries.find(e => e.type === 5);
  if (!root) throw new Error("루트 디렉터리를 찾지 못했습니다.");
  const miniStreamChain = getChain(root.startSec);
  function readMiniStreamBytes() {
    const out = new Uint8Array(root.size); let pos = 0;
    for (const sec of miniStreamChain) { const s = new Uint8Array(readSector(sec)); const take = Math.min(sectorSize, root.size - pos); out.set(s.subarray(0, take), pos); pos += take; if (pos >= root.size) break; }
    return out;
  }
  const fullMiniStream = root.size > 0 ? readMiniStreamBytes() : new Uint8Array(0);

  const miniFatChain = getChain(firstMiniFatSector);
  const miniFat = new Uint32Array(miniFatChain.length * (sectorSize / 4));
  let midx = 0;
  miniFatChain.forEach(sec => { const s = readSector(sec); const sdv = new DataView(s); for (let j = 0; j < sectorSize / 4; j++) miniFat[midx++] = sdv.getUint32(j * 4, true); });
  function getMiniChain(startSec) { const chain = []; let sec = startSec, guard = 0; while (sec !== ENDOFCHAIN && sec !== FREESECT && sec < miniFat.length && guard < 1000000) { chain.push(sec); sec = miniFat[sec]; guard++; } return chain; }
  function readMiniStreamEntry(entry) {
    const chain = getMiniChain(entry.startSec); const out = new Uint8Array(entry.size); let pos = 0;
    for (const sec of chain) { const off = sec * miniSectorSize; const take = Math.min(miniSectorSize, entry.size - pos); out.set(fullMiniStream.subarray(off, off + take), pos); pos += take; if (pos >= entry.size) break; }
    return out;
  }

  const paths = {};
  function walk(entryIdx, prefix) {
    if (entryIdx === 0xFFFFFFFF || entryIdx === undefined) return;
    const e = entries[entryIdx]; if (!e) return;
    walk(e.left, prefix);
    const fullName = prefix ? prefix + "/" + e.name : e.name;
    if (e.type === 2) paths[fullName] = e;
    if (e.type === 1 && e.child !== 0xFFFFFFFF) walk(e.child, fullName);
    walk(e.right, prefix);
  }
  if (root.child !== 0xFFFFFFFF) walk(root.child, "");

  function getStream(name) {
    let found = null;
    for (const p in paths) { if (p === name || p.endsWith("/" + name)) { found = paths[p]; break; } }
    if (!found) return null;
    if (found.size < miniCutoff) return readMiniStreamEntry(found);
    return readStreamBySectorChain(found.startSec, found.size);
  }
  return { getStream };
}

function parseHwpSection(data, tables) {
  const dv = new DataView(data.buffer, data.byteOffset, data.byteLength);
  let i = 0, curTable = null, curCell = null, lastParas = [];
  const paraText = (off, len) => {
    let s = "", j = 0;
    while (j + 1 < len) {
      const code = dv.getUint16(off + j, true);
      if (code < 32) {
        if (code === 10 || code === 13) { s += "\n"; j += 2; }
        else if ([1, 2, 3, 11, 12, 14, 15, 16, 17, 18, 21, 22, 23].includes(code)) j += 16;
        else j += 2;
      } else { s += String.fromCharCode(code); j += 2; }
    }
    return s;
  };
  while (i < data.length) {
    const hdr = dv.getUint32(i, true);
    const tag = hdr & 0x3FF, lvl = (hdr >> 10) & 0x3FF;
    let size = (hdr >> 20) & 0xFFF;
    i += 4;
    if (size === 0xFFF) { size = dv.getUint32(i, true); i += 4; }
    const off = i; i += size;
    if (tag === 77) {
      const nRows = dv.getUint16(off + 4, true), nCols = dv.getUint16(off + 6, true);
      let title = null;
      for (let k = lastParas.length - 1; k >= 0; k--) { if (lastParas[k].trim()) { title = lastParas[k].trim(); break; } }
      curTable = { rows: nRows, cols: nCols, cells: {}, title };
      tables.push(curTable); curCell = null;
    } else if (tag === 72 && size >= 16 && curTable) {
      const col = dv.getUint16(off + 8, true), row = dv.getUint16(off + 10, true);
      curCell = row + "," + col;
      if (!curTable.cells[curCell]) curTable.cells[curCell] = [];
    } else if (tag === 67) {
      const txt = paraText(off, size).replace(/\n/g, "").trim();
      if (curTable && curCell) curTable.cells[curCell].push(txt);
      else { lastParas.push(txt); if (lastParas.length > 5) lastParas.shift(); }
    } else if (tag === 66 && lvl === 0) curCell = null;
  }
}
function parseHwpTimetables(arrayBuffer) {
  const cfb = readCFB(arrayBuffer);
  const fh = cfb.getStream("FileHeader");
  if (!fh) throw new Error("FileHeader 스트림을 찾지 못했습니다.");
  const compressed = !!(new DataView(fh.buffer, fh.byteOffset, fh.byteLength).getUint32(36, true) & 1);
  const tables = [];
  let secIdx = 0;
  while (true) {
    const s = cfb.getStream("BodyText/Section" + secIdx);
    if (!s) break;
    const data = compressed ? inflateRaw(s) : s;
    parseHwpSection(data, tables);
    secIdx++;
  }
  if (secIdx === 0) throw new Error("본문(BodyText) 영역을 찾지 못했습니다. 한글 5.0 형식으로 저장했는지 확인해주세요.");
  const out = {};
  tables.forEach(t => {
    if (!t.title) return;
    const m = t.title.match(/(\d)\s*학년\s*(\d+)\s*반/);
    if (!m) return;
    const grade = m[1], cls = m[2];
    const grid = emptyGrid();
    for (let r = 1; r < t.rows; r++) {
      for (let c = 1; c < t.cols && c <= 5; c++) {
        const parts = (t.cells[r + "," + c] || []).filter(Boolean);
        if (!parts.length) continue;
        grid[DAYS[c - 1]][r - 1] = parts[1] ? `${parts[0]}(${parts[1]})` : parts[0];
      }
    }
    if (!out[grade]) out[grade] = {};
    out[grade][cls] = grid;
  });
  return out;
}

/* ---------- PDF timetable parsing (Hancom PDF / text-layer PDF) ---------- */
let _pdfJsModule = null;
async function loadPdfJs() {
  if (_pdfJsModule) return _pdfJsModule;
  const urls = [
    "https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.min.mjs",
    "https://unpkg.com/pdfjs-dist@4.10.38/build/pdf.min.mjs",
  ];
  let lastError = null;
  for (const url of urls) {
    try {
      // Vite가 외부 ESM 주소를 번들 대상으로 해석하지 않도록 런타임에서 불러옵니다.
      const mod = await import(/* @vite-ignore */ url);
      const base = url.replace(/pdf\.min\.mjs(?:\?.*)?$/, "");
      mod.GlobalWorkerOptions.workerSrc = `${base}pdf.worker.min.mjs`;
      _pdfJsModule = mod;
      return mod;
    } catch (error) { lastError = error; }
  }
  throw new Error(`PDF 분석 모듈을 불러오지 못했습니다. 네트워크 연결을 확인해주세요. (${lastError?.message || lastError || "unknown"})`);
}
function pdfItemPoint(item, viewport) {
  const x = Number(item?.transform?.[4] || 0);
  const y = Number(viewport?.height || 0) - Number(item?.transform?.[5] || 0);
  const width = Number(item?.width || 0);
  return {
    text: String(item?.str || "").normalize("NFKC").trim(),
    x,
    y,
    cx: x + width / 2,
  };
}
function compactPdfText(value) {
  return String(value || "")
    .normalize("NFKC")
    .replace(/[\u00a0\u2000-\u200b\u202f\u3000]/g, "")
    .replace(/\s+/g, "")
    .trim();
}
function groupPdfLines(points, tolerance = 5) {
  const lines = [];
  [...points].sort((a, b) => (a.y - b.y) || (a.x - b.x)).forEach(point => {
    let line = lines.find(item => Math.abs(item.y - point.y) <= tolerance);
    if (!line) { line = { y: point.y, items: [] }; lines.push(line); }
    line.items.push(point);
    line.y = line.items.reduce((sum, item) => sum + item.y, 0) / line.items.length;
  });
  return lines
    .map(line => {
      const items = line.items.sort((a, b) => a.x - b.x);
      const text = items.map(item => item.text).join("");
      return { ...line, items, text, compact: compactPdfText(text) };
    })
    .sort((a, b) => a.y - b.y);
}
function clusterPdfAxis(values, count) {
  const nums = values.filter(Number.isFinite).sort((a, b) => a - b);
  if (nums.length < count) return [];
  let centers = Array.from({ length: count }, (_, i) => {
    const idx = Math.min(nums.length - 1, Math.round(((i + 0.5) / count) * (nums.length - 1)));
    return nums[idx];
  });
  for (let iter = 0; iter < 12; iter++) {
    const groups = Array.from({ length: count }, () => []);
    nums.forEach(value => {
      let best = 0;
      let dist = Math.abs(value - centers[0]);
      for (let i = 1; i < centers.length; i++) {
        const next = Math.abs(value - centers[i]);
        if (next < dist) { best = i; dist = next; }
      }
      groups[best].push(value);
    });
    centers = centers.map((center, i) => groups[i].length ? groups[i].reduce((a, b) => a + b, 0) / groups[i].length : center);
    centers.sort((a, b) => a - b);
  }
  return centers;
}
function joinPdfCellParts(parts) {
  if (!parts?.length) return null;
  const sorted = [...parts].sort((a, b) => (a.y - b.y) || (a.x - b.x));
  const lines = [];
  sorted.forEach(part => {
    let line = lines.find(item => Math.abs(item.y - part.y) <= 4.8);
    if (!line) { line = { y: part.y, items: [] }; lines.push(line); }
    line.items.push(part);
  });
  lines.sort((a, b) => a.y - b.y);
  const texts = lines.map(line => line.items.sort((a, b) => a.x - b.x).map(item => item.text).join("").trim()).filter(Boolean);
  if (!texts.length) return null;
  if (texts.length === 1) return texts[0];
  // 한컴 PDF 시간표는 같은 셀의 두 번째 줄에 특별실(운동장/음악실/미술실)을 둡니다.
  return `${texts[0]}(${texts.slice(1).join(" / ")})`;
}
function parsePdfTimetablePage(items, viewport) {
  const points = items.map(item => pdfItemPoint(item, viewport)).filter(item => item.text);
  const pageWidth = Number(viewport?.width || 595);
  const pageHeight = Number(viewport?.height || 842);

  // PDF.js는 같은 글자를 여러 item으로 쪼개기도 하므로 제목/머리글은 item 단위가 아니라 같은 줄 단위로 다시 합칩니다.
  const titleLines = groupPdfLines(points.filter(item => item.y < Math.min(190, pageHeight * 0.24)), 6);
  const compactTitle = titleLines.map(line => line.compact).join("");
  const titleMatch = compactTitle.match(/([1-3])학년(\d+)반시간표/);
  if (!titleMatch) return null;

  const headerCandidates = points.filter(item => item.y >= 105 && item.y <= Math.min(220, pageHeight * 0.3));
  const headers = {};
  DAYS.forEach(day => {
    const found = headerCandidates
      .filter(item => compactPdfText(item.text) === day)
      .sort((a, b) => Math.abs(a.y - 150) - Math.abs(b.y - 150))[0];
    if (found) headers[day] = found.cx;
  });

  // 요일 글자가 PDF.js에서 비정상적으로 합쳐진 경우에는 실제 본문 셀 x좌표를 5개 열로 군집화해 복구합니다.
  let dayCenters = DAYS.map(day => headers[day]).filter(Number.isFinite);
  if (dayCenters.length !== DAYS.length) {
    const bodyX = points
      .filter(item => item.y > 170 && item.y < pageHeight * 0.78 && item.cx > pageWidth * 0.26)
      .filter(item => !/^\(?\d{2}:\d{2}\)?$/.test(compactPdfText(item.text)))
      .map(item => item.cx);
    const clustered = clusterPdfAxis(bodyX, 5);
    if (clustered.length === 5) dayCenters = clustered;
  } else {
    dayCenters = DAYS.map(day => headers[day]);
  }
  if (dayCenters.length !== 5 || dayCenters.some((x, i) => i > 0 && x <= dayCenters[i - 1])) {
    return { grade: titleMatch[1], cls: titleMatch[2], error: "요일 열 위치를 인식하지 못했습니다." };
  }

  const firstGap = dayCenters[1] - dayCenters[0];
  const firstDayLeft = dayCenters[0] - Math.max(30, firstGap * 0.52);
  const leftLines = groupPdfLines(points.filter(item => item.cx < firstDayLeft && item.y >= 150 && item.y <= pageHeight * 0.82), 5.2);
  const periodCenters = {};
  PERIODS.forEach(period => {
    const label = leftLines.find(line => line.compact === `${period}교시` || line.compact.startsWith(`${period}교시`));
    const expectedTime = PERIOD_TIME[period];
    const time = leftLines.find(line => line.compact.replace(/[()]/g, "") === expectedTime);
    if (label && time) periodCenters[period] = (label.y + time.y) / 2;
    else if (label) periodCenters[period] = label.y;
    else if (time) periodCenters[period] = time.y;
  });

  // 일부 행의 글자가 분리/누락돼도 다른 행의 간격으로 보간합니다.
  const known = PERIODS.filter(period => Number.isFinite(periodCenters[period]));
  if (known.length >= 2 && known.length < PERIODS.length) {
    const slopes = [];
    for (let i = 0; i < known.length; i++) {
      for (let j = i + 1; j < known.length; j++) {
        slopes.push((periodCenters[known[j]] - periodCenters[known[i]]) / (known[j] - known[i]));
      }
    }
    slopes.sort((a, b) => a - b);
    const step = slopes[Math.floor(slopes.length / 2)];
    const anchors = known.map(period => periodCenters[period] - (period - 1) * step).sort((a, b) => a - b);
    const start = anchors[Math.floor(anchors.length / 2)];
    PERIODS.forEach(period => { if (!Number.isFinite(periodCenters[period])) periodCenters[period] = start + (period - 1) * step; });
  }

  let rowCenters = PERIODS.map(period => periodCenters[period]);
  if (rowCenters.some(value => !Number.isFinite(value))) {
    // 마지막 안전장치: 왼쪽 시간표 영역의 (08:40)~(15:30) 줄 위치를 순서대로 사용합니다.
    const timeRows = leftLines
      .filter(line => /^\(?\d{2}:\d{2}\)?$/.test(line.compact))
      .map(line => line.y)
      .sort((a, b) => a - b);
    if (timeRows.length === 7) rowCenters = timeRows;
  }
  if (rowCenters.length !== 7 || rowCenters.some(value => !Number.isFinite(value)) || rowCenters.some((y, i) => i > 0 && y <= rowCenters[i - 1])) {
    return { grade: titleMatch[1], cls: titleMatch[2], error: `교시 행 위치를 인식하지 못했습니다. (${known.length}/7개 확인)` };
  }

  const dayBounds = [-Infinity, ...dayCenters.slice(0, -1).map((x, i) => (x + dayCenters[i + 1]) / 2), Infinity];
  const rowBounds = [-Infinity, ...rowCenters.slice(0, -1).map((y, i) => (y + rowCenters[i + 1]) / 2), Infinity];
  const cells = {};
  PERIODS.forEach(period => DAYS.forEach(day => { cells[`${period}|${day}`] = []; }));
  const ignore = new Set(["교시", ...DAYS, ...PERIODS.map(period => `${period}교시`)]);
  const headerY = headerCandidates.length ? Math.max(...headerCandidates.map(item => item.y)) : 155;
  const bodyTop = Math.min(rowCenters[0] - 18, (headerY + rowCenters[0]) / 2);

  points.forEach(item => {
    const compact = compactPdfText(item.text);
    if (item.y < bodyTop || item.cx < firstDayLeft || ignore.has(compact) || /^\(?\d{2}:\d{2}\)?$/.test(compact)) return;
    let dayIndex = -1;
    for (let i = 0; i < DAYS.length; i++) if (item.cx >= dayBounds[i] && item.cx < dayBounds[i + 1]) { dayIndex = i; break; }
    let periodIndex = -1;
    for (let i = 0; i < PERIODS.length; i++) if (item.y >= rowBounds[i] && item.y < rowBounds[i + 1]) { periodIndex = i; break; }
    if (dayIndex < 0 || periodIndex < 0) return;
    cells[`${PERIODS[periodIndex]}|${DAYS[dayIndex]}`].push(item);
  });

  const grid = emptyGrid();
  PERIODS.forEach((period, pi) => DAYS.forEach(day => {
    const value = joinPdfCellParts(cells[`${period}|${day}`]);
    if (value && value !== "-") grid[day][pi] = value;
  }));

  // 최소한의 구조 검증: 정상적인 학급 시간표라면 35칸 중 일정 수 이상의 수업이 있어야 합니다.
  const filled = DAYS.reduce((sum, day) => sum + grid[day].filter(Boolean).length, 0);
  if (filled < 12) return { grade: titleMatch[1], cls: titleMatch[2], error: `표 셀을 충분히 읽지 못했습니다. (${filled}/35칸)` };
  return { grade: titleMatch[1], cls: titleMatch[2], grid };
}
async function parsePdfTimetables(arrayBuffer) {
  const pdfjsLib = await loadPdfJs();
  const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(arrayBuffer) });
  const doc = await loadingTask.promise;
  const pageCount = doc.numPages;
  const out = {};
  const failures = [];
  try {
    for (let pageNo = 1; pageNo <= pageCount; pageNo++) {
      const page = await doc.getPage(pageNo);
      const viewport = page.getViewport({ scale: 1 });
      const text = await page.getTextContent({ normalizeWhitespace: true });
      const parsed = parsePdfTimetablePage(text.items || [], viewport);
      if (!parsed) { failures.push(`${pageNo}쪽: 시간표 제목 미인식`); continue; }
      if (parsed.error) { failures.push(`${pageNo}쪽: ${parsed.error}`); continue; }
      if (!out[parsed.grade]) out[parsed.grade] = {};
      out[parsed.grade][parsed.cls] = parsed.grid;
    }
  } finally {
    try { await doc.destroy(); } catch {}
  }
  if (!Object.keys(out).length) throw new Error(`PDF에서 시간표 표를 인식하지 못했습니다.${failures.length ? ` (${failures.slice(0, 3).join(" · ")})` : ""}`);
  return { byGrade: out, failures, pageCount };
}

let _xlsxModule = null;
// 새로 만든 비밀번호 목록을 관리자에게 파일로(화면 밖으로 전달용). 파일은 전달 뒤 지워 주세요.
async function downloadPasswordList(rows, name) {
  try {
    const XLSX = await loadXLSX();
    const book = XLSX.utils.book_new();
    const sheet = XLSX.utils.aoa_to_sheet(rows);
    sheet["!cols"] = rows[0].map(() => ({ wch: 16 }));
    XLSX.utils.book_append_sheet(book, sheet, "비밀번호");
    XLSX.writeFile(book, `${name}_${new Date().toISOString().slice(0, 10)}.xlsx`);
  } catch { /* 파일을 못 만들면 화면 알림만 */ }
}
async function loadXLSX() {
  if (!_xlsxModule) _xlsxModule = await import("xlsx");
  return _xlsxModule;
}

/* ---------- Excel-style clipboard grid parsing (quote-aware TSV + HTML table) ---------- */
function parseTSV(text) {
  // Handles Excel's clipboard TSV with quoted multi-line cells.
  const rows = [];
  let row = [], cell = "", inQuotes = false, i = 0;
  while (i < text.length) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') { cell += '"'; i += 2; continue; }
        inQuotes = false; i++; continue;
      }
      cell += ch; i++; continue;
    }
    if (ch === '"') { inQuotes = true; i++; continue; }
    if (ch === '\t') { row.push(cell); cell = ""; i++; continue; }
    if (ch === '\r') { i++; continue; }
    if (ch === '\n') { row.push(cell); rows.push(row); row = []; cell = ""; i++; continue; }
    cell += ch; i++;
  }
  row.push(cell); rows.push(row);
  return rows.filter(r => r.some(c => c !== ""));
}
function clipboardToGrid(e) {
  const html = e.clipboardData.getData("text/html");
  if (html) {
    const doc = new DOMParser().parseFromString(html, "text/html");
    const table = doc.querySelector("table");
    if (table) {
      const rows = Array.from(table.querySelectorAll("tr")).map(tr =>
        Array.from(tr.querySelectorAll("td,th")).map(td => {
          const lines = (td.innerText || td.textContent || "").split("\n").map(s => s.trim()).filter(Boolean);
          if (!lines.length) return "";
          return lines[1] ? `${lines[0]}(${lines[1]})` : lines[0];
        })
      );
      if (rows.length) return rows;
    }
  }
  const text = e.clipboardData.getData("text/plain");
  if (text) return parseTSV(text);
  return null;
}

function AppHistoryEdgeControls({ depth = 0, maxDepth = 0 }) {
  const canBack = Number(depth) > 0;
  const canForward = Number(depth) < Number(maxDepth);
  return (
    <>
      <button
        type="button"
        className="kd-history-edge kd-history-edge-left no-print"
        disabled={!canBack}
        onClick={() => canBack && window.history.back()}
        title={canBack ? "홈페이지 안의 이전 화면" : "이전 화면 기록 없음"}
        aria-label="홈페이지 이전 화면"
      >←</button>
      <button
        type="button"
        className="kd-history-edge kd-history-edge-right no-print"
        disabled={!canForward}
        onClick={() => canForward && window.history.forward()}
        title={canForward ? "홈페이지 안의 다음 화면" : "다음 화면 기록 없음"}
        aria-label="홈페이지 다음 화면"
      >→</button>
    </>
  );
}

// 업무 바로가기: '학교 공용'(관리자가 편집)과 '내 바로가기'(이용자 계정마다 저장)를 함께 보여 줍니다.
// 저장 위치: kd_quick_links_default(학교 공용), kd_quick_links_u_<계정>(개인). 어느 기기에서 로그인해도 같습니다.
const QUICK_LINK_SEED = [
  { id: "seed-1", title: "2학년부 업무시트", description: "학년부 공용 업무 자료", href: "https://docs.google.com/spreadsheets/d/1cY_hmwPuFlFgsuAOr9MJnLSTvpR5vGnAv2t4XTKZUYw/edit?gid=0#gid=0" },
  { id: "seed-2", title: "학생부 종합 전형 사례집", description: "학교 공용 계정으로 로그인", href: "https://goejinhak.kr/jinhak_login1.php" },
  { id: "seed-3", title: "경기도교육청 클라우드서비스", description: "교육청 업무용 클라우드", href: "https://www.goedu.kr/" },
];
const quickLinkKey = userKey => `kd_quick_links_u_${String(userKey || "shared").replace(/[^0-9A-Za-z가-힣_-]+/g, "_").slice(0, 80)}`;
function normalizeQuickHref(value) {
  const raw = String(value || "").trim();
  if (!raw) return "";
  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(raw) ? raw : `https://${raw}`;
  try { const url = new URL(withScheme); return ["http:", "https:"].includes(url.protocol) ? url.href : ""; } catch { return ""; }
}
function QuickLinksDock({ userKey = "", isAdmin = false, showToast, homeSlot }) {
  const [open, setOpen] = useState(false);
  useEffect(() => { const toggle = () => setOpen(value => !value); window.addEventListener("kd:quicklinks", toggle); return () => window.removeEventListener("kd:quicklinks", toggle); }, []);
  const [editing, setEditing] = useState(false);
  const [shared, setShared] = useState(null);
  const [mine, setMine] = useState(null);
  const [linkError, setLinkError] = useState(false);
  const [retry, setRetry] = useState(0);
  const retryLinks = <button type="button" data-kdn-bare className="ln-dock-empty" onClick={()=>setRetry(n=>n+1)}>불러오기 실패 · 다시 시도</button>;
  const [draft, setDraft] = useState({ title: "", href: "", target: "mine" });
  useEffect(() => {
    if ((!open && !homeSlot) || (shared && mine)) return;
    let alive = true;
    setLinkError(false);
    // 읽기 실패를 빈 목록으로 편집해 덮어쓰지 않도록 두 목록 모두 준비되면 표시한다.
    const options = { throwOnError: true };
    Promise.all([readStorage("kd_quick_links_default", null, options), readStorage(quickLinkKey(userKey), [], options)]).then(([defaults, own]) => {
      if (!alive) return;
      setShared(Array.isArray(defaults) ? defaults : QUICK_LINK_SEED);
      setMine(Array.isArray(own) ? own : []);
    }).catch(()=>{ if (alive) setLinkError(true); });
    return () => { alive = false; };
  }, [open, userKey, homeSlot, retry]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!open) return;
    const esc = e => { if (e.key==="Escape") { setOpen(false); setEditing(false); } };
    document.addEventListener("keydown",esc);
    return () => document.removeEventListener("keydown",esc);
  },[open]);
  const save = async (which, list) => {
    const before = which === "shared" ? shared : mine;
    (which === "shared" ? setShared : setMine)(list);
    const result = await writeStorage(which === "shared" ? "kd_quick_links_default" : quickLinkKey(userKey), list);
    if (result && result.ok === false) { (which === "shared" ? setShared : setMine)(before); showToast?.(`바로가기를 저장하지 못했습니다. (${result.error})`, "error"); }
  };
  const move = (which, index, step) => { const list = [...(which === "shared" ? shared : mine)]; const to = index + step; if (to < 0 || to >= list.length) return; [list[index], list[to]] = [list[to], list[index]]; save(which, list); };
  const remove = (which, id) => save(which, (which === "shared" ? shared : mine).filter(item => item.id !== id));
  const add = event => {
    event.preventDefault();
    const href = normalizeQuickHref(draft.href);
    if (!href) { showToast?.("주소를 확인해 주세요. (예: https://www.neis.go.kr)", "error"); return; }
    const title = draft.title.trim() || new URL(href).hostname.replace(/^www\./, "");
    const which = isAdmin && draft.target === "shared" ? "shared" : "mine";
    save(which, [...((which === "shared" ? shared : mine) || []), { id: `ql-${Date.now()}`, title: title.slice(0, 40), href, description: "" }]);
    setDraft({ title: "", href: "", target: draft.target });
  };
  const section = (which, label, list) => {
    const canEdit = editing && (which === "mine" || isAdmin);
    return <div className="kd-ql-sec">
      <div className="kd-ql-sec-h"><b>{label}</b>{which === "shared" && <small>{isAdmin ? "관리자가 모두에게 보여 줄 링크" : "관리자가 정한 링크"}</small>}</div>
      {!list?.length ? <p className="kd-ql-empty">{which === "mine" ? "자주 가는 사이트를 '편집'에서 추가해 보세요." : "아직 없어요."}</p> :
        <div className="kd-quick-links-list">{list.map((item, index) => <div key={item.id} className={`kd-ql-row${canEdit ? " is-edit" : ""}`}>
          <a href={item.href} target="_blank" rel="noreferrer">
            <span className="kd-quick-links-icon"><Link2 size={16}/></span>
            <span className="kd-quick-links-copy"><b>{item.title}</b><small>{item.description || (() => { try { return new URL(item.href).hostname; } catch { return item.href; } })()}</small></span>
            {!canEdit && <ArrowRight size={14}/>}
          </a>
          {canEdit && <span className="kd-ql-tools"><button type="button" onClick={() => move(which, index, -1)} disabled={!index} aria-label="위로">↑</button><button type="button" onClick={() => move(which, index, 1)} disabled={index === list.length - 1} aria-label="아래로">↓</button><button type="button" className="del" onClick={() => remove(which, item.id)} aria-label={`${item.title} 삭제`}>✕</button></span>}
        </div>)}</div>}
    </div>;
  };
  return (<>
    {homeSlot && createPortal(<section className="ln-dock-links">
      <button type="button" data-kdn-bare className="ln-dock-heading" aria-expanded={open}
        onClick={()=>setOpen(!open)}>
        <Link2 size={16}/>업무 바로가기<small>전체</small><ChevronRight size={14}/>
      </button>
      {mine && shared ? <>
        {!(mine.length + shared.length) && <button type="button" data-kdn-bare className="ln-dock-empty" onClick={()=>{ setOpen(true); setEditing(true); }}>바로가기 추가</button>}
        {[...mine,...shared].slice(0,6).map((item,i)=>
          <a key={i+"-"+item.id} href={normalizeQuickHref(item.href)||undefined} rel="noopener noreferrer" target="_blank" title={item.title+" (새 창)"}>
            <span>{item.title}</span><ArrowRight size={15} aria-hidden="true"/>
          </a>)}
      </> : linkError ? retryLinks : <span className="ln-dock-empty">불러오는 중…</span>}
    </section>,homeSlot)}
    <aside className={`kd-quick-links no-print ${open ? "is-open" : ""}`} aria-label="업무 바로가기">
      {open && <div className="kd-quick-links-panel">
        <div className="kd-quick-links-head"><div><b>업무 바로가기</b><span>내 계정에 저장돼 어느 기기에서나 같아요.</span></div>
          <span style={{ display: "flex", gap: 6 }}><button type="button" className="kd-ql-edit" onClick={() => setEditing(value => !value)}>{editing ? "완료" : "편집"}</button><button type="button" onClick={() => { setOpen(false); setEditing(false); }} aria-label="바로가기 닫기"><X size={15}/></button></span></div>
        {linkError ? retryLinks : shared == null || mine == null ? <p className="kd-ql-empty">불러오는 중…</p> : <>
          {section("mine", "내 바로가기", mine)}
          {section("shared", "학교 공용", shared)}
          {editing && <form className="kd-ql-add" onSubmit={add}>
            <input value={draft.title} onChange={event => setDraft(current => ({ ...current, title: event.target.value }))} placeholder="이름 (예: 나이스)" maxLength={40} aria-label="바로가기 이름" />
            <input value={draft.href} onChange={event => setDraft(current => ({ ...current, href: event.target.value }))} placeholder="주소 (예: neis.go.kr)" aria-label="바로가기 주소" required />
            {isAdmin && <select value={draft.target} onChange={event => setDraft(current => ({ ...current, target: event.target.value }))} aria-label="추가할 곳"><option value="mine">내 바로가기</option><option value="shared">학교 공용</option></select>}
            <button type="submit">추가</button>
          </form>}
        </>}
      </div>}
      <button type="button" className="kd-quick-links-trigger" onClick={() => setOpen(value => !value)} aria-expanded={open} title="업무 바로가기">
        <Link2 size={19}/><span>바로가기</span>
      </button>
    </aside></>
  );
}


function DeferredPanel({ children, label = "화면" }) {
  return <Suspense fallback={<LoadState title={label}/>}>{children}</Suspense>;
}

/* ============================================================ */
export default function App() {
  const onDesktop = useDesktopRail();
  const staffGuard = useRef(null);
  const [section, setSection] = useState(null); // null = not chosen yet | "grades" | "timetable"
  const [tab, setTab] = useState("student");
  const [homeClass, setHomeClass] = useState(null);
  const [loading, setLoading] = useState(true);
  const [grade, setGrade] = useState("2");
  const [semester, setSemester] = useState(() => semesterForDate());
  useEffect(() => {
    let warned = false;
    const checkYear = () => {
      if (!warned && schoolYearAt() !== WORK_YEAR) {
        warned = true;
        window.alert(yearChangedMessage);
      }
    };
    const timer = window.setInterval(checkYear, 60000);
    window.addEventListener("focus", checkYear);
    return () => { window.clearInterval(timer); window.removeEventListener("focus", checkYear); };
  }, []);
  const [plannerSlot, setPlannerSlot] = useState(null);
  const [homeSlot, setHomeSlot] = useState(null);
  const [db, setDb] = useState(EMPTY_DB);
  const [gradeFailed,setGradeFailed] = useState(false);
  const [gradeAttempt,retryGrades] = React.useReducer(n=>n+1,0);
  const gradeWait = <LoadState title="성적 자료" error={gradeFailed && "연결을 확인한 뒤 다시 불러오세요."} onRetry={retryGrades}/>;
  const [gdb, setGdb] = useState(null); // 성적 데이터 (lazily loaded when first needed)
  const [abbrevMaps, setAbbrevMaps] = useState({});
  const [accounts, setAccounts] = useState({ admin: [], classView: [], departments: [], teacher: [], teacherPending: [], monitors: [], students: [] });
  const [loggedInAdmin, setLoggedInAdmin] = useState(null);
  const [classAuthed, setClassAuthed] = useState(false);
  const [loggedInTeacher, setLoggedInTeacher] = useState(null);
  const [loggedInDepartment, setLoggedInDepartment] = useState(null);
  // 관리자 계정 전환(보기 모드) 상태 — 훅은 아래 로딩 return보다 위에 있어야 합니다.
  const availableAccounts = useMemo(() => visibleAccounts(accounts), [accounts]);
  const [impersonation, setImpersonation] = useState(null); // { admin, kind, id }
  const [loggedInMonitor, setLoggedInMonitor] = useState(null);
  const [loggedInStudent, setLoggedInStudent] = useState(null);
  const [viewedTeacher, setViewedTeacher] = useState(null); // admin "view as teacher" (no separate login needed)
  const [selectedStudentSid, setSelectedStudentSid] = useState(null);
  const [selectedStudentQuery, setSelectedStudentQuery] = useState("");
  const [studentWorkspaceView, setStudentWorkspaceView] = useState("grades");
  // 같은 작업 탭을 다시 눌러도(예: 학생 성적 비교를 보다가 성적 리포트) 성적 화면이 그 보기로 돌아가도록 요청 번호를 올립니다.
  const [workspaceViewNonce, setWorkspaceViewNonce] = useState(0);
  const [studentWorkspaceTabs, setStudentWorkspaceTabs] = useState(() => {
    try {
      const saved = yearSession(JSON.parse(localStorage.getItem("kd_session") || "{}"));
      const restored = Array.isArray(saved.studentWorkspaceTabs)
        ? saved.studentWorkspaceTabs.filter(view => STUDENT_WORKSPACE_VIEW_KEYS.includes(view))
        : [];
      return restored.length ? Array.from(new Set(restored)) : ["grades"];
    } catch { return ["grades"]; }
  });
  const [showMyProfile, setShowMyProfile] = useState(false);
  const sessionRestoredRef = useRef(false);
  const [toast, setToast] = useState(null);
  // action: { label, onClick } — 알림 안에 '되돌리기' 같은 버튼 하나(시안 3). 버튼이 있으면 조금 더 오래(7초) 보여 줍니다.
  const toastTimer = useRef(null);
  const showToast = useCallback((msg, type = "info", action = null) => { setToast({ msg, type, action }); window.clearTimeout(toastTimer.current); toastTimer.current = window.setTimeout(() => setToast(null), action ? 7000 : 4200); }, []);
  const historyApplyingRef = useRef(false);
  const [historyMeta, setHistoryMeta] = useState({ depth: 0, maxDepth: 0 });
  const workspaceScrollPositionsRef = useRef({});
  const workspaceScrollRestoreTokenRef = useRef(0);
  const studentWorkspaceViewRef = useRef(studentWorkspaceView);
  useEffect(() => { studentWorkspaceViewRef.current = studentWorkspaceView; }, [studentWorkspaceView]);
  const rememberWorkspaceScroll = useCallback((view = studentWorkspaceViewRef.current) => {
    if (typeof window === "undefined" || !view) return;
    workspaceScrollPositionsRef.current[view] = Math.max(0, window.scrollY || window.pageYOffset || 0);
  }, []);
  const restoreWorkspaceScroll = useCallback((view) => {
    if (typeof window === "undefined" || !view) return;
    const token = ++workspaceScrollRestoreTokenRef.current;
    const stored = Number(workspaceScrollPositionsRef.current[view]);
    const target = Number.isFinite(stored) ? Math.max(0, stored) : 0;
    window.requestAnimationFrame(() => window.requestAnimationFrame(() => {
      if (workspaceScrollRestoreTokenRef.current !== token) return;
      window.scrollTo({ top: target, left: 0, behavior: "auto" });
      // 데이터가 많은 탭은 표시 직후 높이가 한 번 더 변할 수 있어 다음 프레임에 재확인합니다.
      window.requestAnimationFrame(() => {
        if (workspaceScrollRestoreTokenRef.current === token) window.scrollTo({ top: target, left: 0, behavior: "auto" });
      });
    }));
  }, []);
  const prepareWorkspaceViewChange = useCallback((nextView) => {
    const previousView = studentWorkspaceViewRef.current;
    if (previousView && previousView !== nextView) rememberWorkspaceScroll(previousView);
    studentWorkspaceViewRef.current = nextView;
    if (previousView !== nextView) restoreWorkspaceScroll(nextView);
  }, [rememberWorkspaceScroll, restoreWorkspaceScroll]);

  // 앱 자료 불러오기: 로그인(서버가 확인한 계정)한 뒤에만 부릅니다. 로그인 전 화면은 자료를 읽지 않아요.
  const loadAppData = useCallback(async () => {
    resetReadFailures();
    setLoadDone(0);
    const track = promise => Promise.resolve(promise).finally(() => setLoadDone(n => n + 1));
    const [roster, enrollments, timetables, meta, abbrev1, abbrev2, abbrev3, accts, roomNames, announcements, materials, feedback, staffNotices, siteAnnouncements, teacherGradeWorkspaces, minimumAchievementSettings, minimumAchievementAttendance, academicCalendar, teacherSignups] = await Promise.all([
      track(readStorage("kd_roster", {})),
      track(readStorage("kd_enroll", {})),
      track(readStorage("kd_tt", {})),
      track(readStorage("kd_meta", {})),
      track(readStorage("kd_abbrev_1", {})),
      track(readStorage("kd_abbrev_2", {})),
      track(readStorage("kd_abbrev_3", {})),
      track(readAccountsList({ admin: [], classView: [], departments: [], teacher: [], teacherPending: [], monitors: [], students: [] })),
      track(readStorage("kd_rooms", {})),
      track(readStorage("kd_notices", {})),
      track(readStorage("kd_materials", {})),
      track(readStorage("kd_feedback", [])),
      track(readStorage("kd_staff_notices", [])),
      track(readStorage("kd_site_announcements", [])),
      track(readStorage("kd_teacher_grade_workspaces", {})),
      track(readStorage("kd_minimum_achievement_settings", {})),
      track(readStorage("kd_minimum_achievement_attendance", {})),
      track(readStorage("kd_academic_calendar", {})),
      track(readStorage("kd_teacher_signups", [])),
    ]);
    setDb({ roster, enrollments, timetables, meta, roomNames, announcements, materials, feedback, staffNotices, siteAnnouncements, teacherGradeWorkspaces, minimumAchievementSettings, minimumAchievementAttendance, gradeDepartmentData: {}, academicCalendar: academicCalendar || {} });
    // 학년부 자료(큼)는 첫 화면 뒤에 받아요. 다 받기 전에는 저장하지 않아요(storage.js readStorageInBackground).
    readStorageInBackground("kd_grade_department_data", {}).then(value => setDb(prev => ({ ...prev, gradeDepartmentData: value || {} })));
    setAbbrevMaps({ "1": abbrev1, "2": abbrev2, "3": abbrev3 });
    const normalizedAccounts = { admin: [], classView: [], departments: [], teacher: [], teacherPending: [], monitors: [], students: [], ...(accts || {}) };
    // 서버가 받은 가입 신청(kd_teacher_signups)을 승인 대기 목록에 합칩니다(이미 계정이 된 아이디는 뺌).
    if (Array.isArray(teacherSignups) && teacherSignups.length) {
      const taken = new Set([...(normalizedAccounts.teacher || []), ...(normalizedAccounts.teacherPending || [])].map(item => String(item?.id)));
      normalizedAccounts.teacherPending = [...(normalizedAccounts.teacherPending || []), ...teacherSignups.filter(item => item?.id && !taken.has(String(item.id)))];
    }
    setAccounts(normalizedAccounts);
    return normalizedAccounts;
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const [dataLoaded, setDataLoaded] = useState(false);
  const [loadDone, setLoadDone] = useState(0);

  useEffect(() => {
    (async () => {
      // 새로고침 때 로그인 되살리기: 브라우저에 남은 기록만 믿지 않고 로그인 서버가 세션을 확인한 계정만 되살립니다.
      let verifiedLogin = null;
      try {
        const savedLogin = yearSession(JSON.parse(localStorage.getItem("kd_session") || "{}"));
        if (Object.values(LOGIN_SESSION_KEYS).some(key => savedLogin[key])) {
          const check = await verifySession();
          if (check.status === "ok") verifiedLogin = { roles: (check.data.roles?.length ? check.data.roles : [{ kind: check.data.kind, id: check.data.id }]).map(r => ({ kind: r.kind, id: String(r.id) })) };
          else if (check.status === "unavailable" && isLocalDev()) {
            const roles = Object.keys(LOGIN_SESSION_KEYS).filter(key => savedLogin[LOGIN_SESSION_KEYS[key]]).map(key => ({ kind: key, id: String(savedLogin[LOGIN_SESSION_KEYS[key]]) }));
            if (roles.length) verifiedLogin = { roles };
          }
          if (!verifiedLogin) {
            Object.values(LOGIN_SESSION_KEYS).forEach(key => { delete savedLogin[key]; });
            localStorage.setItem("kd_session", JSON.stringify(savedLogin));
            if (check.status === "fail") signOutAccount();
          }
        }
      } catch { verifiedLogin = null; }
      // 서버가 확인한 로그인이 있을 때만 자료를 불러옵니다.
      let normalizedAccounts = { ...EMPTY_ACCOUNTS };
      if (verifiedLogin) {
        try { normalizedAccounts = await loadAppData(); setDataLoaded(true); } catch { verifiedLogin = null; }
      }
      setLoading(false);

      // Restore login session (survives page refresh) — validate saved ids still exist.
      if (!sessionRestoredRef.current) {
        sessionRestoredRef.current = true;
        try {
          const saved = yearSession(JSON.parse(localStorage.getItem("kd_session") || "{}"));
          if (verifiedLogin) {
            let restored = 0;
            const available = visibleAccounts(normalizedAccounts);
            verifiedLogin.roles.forEach(({ kind, id }) => {
              const acc = kind === "admin" ? adminAccountFor(normalizedAccounts, id) : (available[kind] || []).find(item => String(item?.id) === id) || null;
              if (!acc) return;
              restored += 1;
              if (kind === "admin") setLoggedInAdmin(acc);
              else if (kind === "teacher") setLoggedInTeacher(acc);
              else if (kind === "departments") setLoggedInDepartment(acc);
              else if (kind === "monitors") setLoggedInMonitor(acc);
              else if (kind === "classView") setClassAuthed(true);
              else if (kind === "students") {
                const studentGrade = String(acc.id || "").charAt(0);
                if (GRADES.includes(studentGrade)) setGrade(studentGrade);
                setLoggedInStudent(acc);
              }
            });
            if (!restored) { try { localStorage.removeItem("kd_session"); } catch { /* ignore */ } }
          }
          if (saved.selectedStudentSid) {
            setSelectedStudentSid(String(saved.selectedStudentSid));
            setSelectedStudentQuery(String(saved.selectedStudentQuery || saved.selectedStudentSid));
            const selectedGrade = String(saved.selectedStudentSid).charAt(0);
            if (GRADES.includes(selectedGrade) && !DISABLED_GRADES.includes(selectedGrade)) setGrade(selectedGrade);
          }
          // 새 UI: 사이트에 새로 들어올 때는 항상 대시보드부터 보여줍니다.
          // 새로고침·뒤로/앞으로 가기로 다시 열린 경우에만 마지막 화면을 이어서 엽니다.
          let showDashboardIntro = false;
          try {
            const navType = performance.getEntriesByType?.("navigation")?.[0]?.type || "navigate";
            showDashboardIntro = isNewUi() && navType !== "reload" && navType !== "back_forward";
          } catch { /* performance API unavailable */ }
          if (showDashboardIntro) setSection("home");
          else if (saved.section) setSection(saved.section);
          if (STUDENT_WORKSPACE_VIEW_KEYS.includes(saved.studentWorkspaceView)) {
            // NAVI·대학 탐색·대입 결과는 데이터량이 큰 작업 화면입니다. 마지막 작업을 탭으로는
            // 남겨두되 새 접속/새로고침 때 자동으로 다시 열지 않아 첫 진입 로딩을 막습니다.
            const safeRestoredView = safeRestoredWorkspaceView(saved.studentWorkspaceView, saved.section);
            setStudentWorkspaceView(safeRestoredView);
          }
          if (Array.isArray(saved.studentWorkspaceTabs)) {
            const restoredTabs = Array.from(new Set(saved.studentWorkspaceTabs.filter(view => STUDENT_WORKSPACE_VIEW_KEYS.includes(view))));
            if (restoredTabs.length) setStudentWorkspaceTabs(restoredTabs);
          }
        } catch { /* ignore malformed session */ }
      }
    })();
  }, []);

  // 로그인하면 그때 앱 자료를 불러옵니다(새로고침 복원은 위에서 이미 불러옴).
  useEffect(() => {
    const authenticated = Boolean(loggedInAdmin || loggedInTeacher || loggedInDepartment || loggedInMonitor || classAuthed || loggedInStudent);
    if (loading || !authenticated || dataLoaded) return undefined;
    let alive = true;
    loadAppData().catch(() => null).finally(() => { if (alive) setDataLoaded(true); });
    return () => { alive = false; };
  }, [loading, loggedInAdmin, loggedInTeacher, loggedInDepartment, loggedInMonitor, classAuthed, loggedInStudent, dataLoaded, loadAppData]);

  // 성적 DB도 인증 전에는 읽지 않습니다. 시간표나 로그인만 필요한 첫 화면의 네트워크·파싱
  // 경합을 줄이고, 로그인 직후 필요한 순간에 한 번만 불러옵니다.
  useEffect(() => {
    const authenticated = Boolean(loggedInAdmin || loggedInTeacher || loggedInDepartment || loggedInMonitor || classAuthed || loggedInStudent);
    // 첫 화면 자료(dataLoaded)를 다 받은 뒤에 불러와 로그인 직후 화면이 먼저 뜨게 해요.
    if (loading || !authenticated || gdb || !dataLoaded) return undefined;
    let active = true;
    setGradeFailed(false);
    loadGradesData()
      .then(value => { if (active) setGdb(value); })
      .catch(() => { if (active) setGradeFailed(true); });
    return () => { active = false; };
  }, [loading, loggedInAdmin, loggedInTeacher, loggedInDepartment, loggedInMonitor, classAuthed, loggedInStudent, gdb, dataLoaded, gradeAttempt]);

  useEffect(() => {
    if (typeof window === "undefined") return undefined;
    const browserHistory = window.history;
    const originalPushState = browserHistory.pushState.bind(browserHistory);
    const originalReplaceState = browserHistory.replaceState.bind(browserHistory);
    const originalScrollRestoration = browserHistory.scrollRestoration;
    try { browserHistory.scrollRestoration = "manual"; } catch { /* browser does not support it */ }
    let currentDepth = Number(browserHistory.state?.kdDepth);
    if (!Number.isFinite(currentDepth) || currentDepth < 0) {
      currentDepth = 0;
      originalReplaceState({ ...(browserHistory.state || {}), kdDepth: 0, kdAppInternal: true }, "", window.location.href);
    }
    let maxDepth = currentDepth;
    let restoringDepth = null;
    const syncMeta = () => {
      const depth = Math.max(0, Number(browserHistory.state?.kdDepth || 0));
      currentDepth = depth;
      setHistoryMeta({ depth, maxDepth });
    };
    browserHistory.pushState = function patchedPushState(state, title, url) {
      const baseDepth = Math.max(0, Number(browserHistory.state?.kdDepth || 0));
      const nextDepth = baseDepth + 1;
      maxDepth = nextDepth;
      originalPushState({ ...(state || {}), kdDepth: nextDepth, kdAppInternal: true }, title, url);
      syncMeta();
    };
    const handlePopState = event => {
      const depth = Math.max(0, Number(event.state?.kdDepth || 0));
      // 취소하면 이전 기록 위치로 돌아간다. 복귀 이벤트에서 화면을 다시 열면 입력이 사라진다.
      if (restoringDepth === depth) { restoringDepth = null; return; }
      const route = event.state?.kdAppRoute;
      if (route && currentDepth !== depth && !mayLeaveStaff(staffGuard)) {
        restoringDepth = currentDepth;
        browserHistory.go(currentDepth - depth);
        return;
      }
      restoringDepth = null;
      currentDepth = depth;
      maxDepth = Math.max(maxDepth, depth);
      setHistoryMeta({ depth, maxDepth });
      if (!route) return;
      historyApplyingRef.current = true;
      if (route.section !== undefined) setSection(route.section);
      if (route.tab !== undefined) setTab(route.tab);
      setHomeClass(route.homeClass || null);
      if (route.studentWorkspaceView !== undefined) {
        prepareWorkspaceViewChange(route.studentWorkspaceView);
        setStudentWorkspaceView(route.studentWorkspaceView);
        if (STUDENT_WORKSPACE_VIEW_KEYS.includes(route.studentWorkspaceView)) {
          setStudentWorkspaceTabs(prev => prev.includes(route.studentWorkspaceView) ? prev : [...prev, route.studentWorkspaceView]);
        }
      }
      if (route.grade !== undefined && GRADES.includes(String(route.grade))) setGrade(String(route.grade));
      if (route.semester !== undefined) setSemester(route.semester);
      queueMicrotask(() => { historyApplyingRef.current = false; });
    };
    window.addEventListener("popstate", handlePopState);
    syncMeta();
    return () => {
      window.removeEventListener("popstate", handlePopState);
      browserHistory.pushState = originalPushState;
      browserHistory.replaceState = originalReplaceState;
      try { browserHistory.scrollRestoration = originalScrollRestoration; } catch { /* ignore */ }
    };
  }, [prepareWorkspaceViewChange]);

  useEffect(() => {
    if (typeof window === "undefined" || historyApplyingRef.current || historyMeta.depth !== 0) return;
    const current = window.history.state || {};
    window.history.replaceState({
      ...current,
      kdDepth: 0,
      kdAppInternal: true,
      kdAppRoute: { section, tab, studentWorkspaceView, grade, semester },
    }, "", window.location.href);
  }, [section, tab, studentWorkspaceView, grade, semester, historyMeta.depth]);

  const pushAppRoute = useCallback((patch = {}) => {
    if (typeof window === "undefined" || historyApplyingRef.current) return;
    const route = {
      section: patch.section !== undefined ? patch.section : section,
      tab: patch.tab !== undefined ? patch.tab : tab,
      studentWorkspaceView: patch.studentWorkspaceView !== undefined ? patch.studentWorkspaceView : studentWorkspaceView,
      grade: patch.grade !== undefined ? patch.grade : grade,
      semester: patch.semester !== undefined ? patch.semester : semester,
      ...(patch.homeClass ? { homeClass: patch.homeClass } : {}),
    };
    const currentRoute = window.history.state?.kdAppRoute;
    if (currentRoute && JSON.stringify(currentRoute) === JSON.stringify(route)) return;
    window.history.pushState({ kdAppRoute: route }, "", window.location.href);
  }, [section, tab, studentWorkspaceView, grade, semester]);

  const saveSession = (patch) => {
    if (["adminId", "teacherId", "departmentId", "monitorId", "classViewId", "studentId"].some(key => key in patch && patch[key] == null)) signOutAccount();
    try {
      const current = yearSession(JSON.parse(localStorage.getItem("kd_session") || "{}"));
      localStorage.setItem("kd_session", JSON.stringify({ ...current, ...patch, workYear: WORK_YEAR }));
    } catch { /* localStorage unavailable */ }
  };

  const clearStudentWorkspaceSelection = () => {
    setSelectedStudentSid(null);
    setSelectedStudentQuery("");
    setStudentWorkspaceView("grades");
    setStudentWorkspaceTabs(["grades"]);
    saveSession({ selectedStudentSid: null, selectedStudentQuery: "", studentWorkspaceView: "grades", studentWorkspaceTabs: ["grades"] });
  };

  // Unified login: one credential check tried against every account type, regardless of
  // which tab's login form triggered it. Whichever role matches gets activated immediately,
  // unlocking every tab that role has access to — no more separate logins per tab.
  // 확인은 로그인 서버(/api/auth/login)에서 합니다. 서버가 없거나 응답하지 않을 때만 예전처럼 화면에서
  // 확인합니다(이때도 암호화된 비밀번호 계정은 화면에서 확인할 수 없음).
  const activateAccount = (kind, account) => {
    if (!account) return null;
    clearStudentWorkspaceSelection();
    if (kind === "admin") { setLoggedInAdmin(account); saveSession({ adminId: account.id }); return "admin"; }
    if (kind === "teacher") { setViewedTeacher(null); setLoggedInTeacher(account); saveSession({ teacherId: account.id }); return "teacher"; }
    if (kind === "departments") { setLoggedInDepartment(account); saveSession({ departmentId: account.id }); return "department"; }
    if (kind === "monitors") { setLoggedInMonitor(account); saveSession({ monitorId: account.id }); return "monitor"; }
    if (kind === "classView") { setClassAuthed(true); saveSession({ classViewId: account.id }); return "classView"; }
    if (kind === "students") {
      const studentGrade = String(account.id || "").charAt(0);
      if (GRADES.includes(studentGrade)) setGrade(studentGrade);
      setLoggedInStudent(account);
      saveSession({ studentId: account.id });
      return "student";
    }
    return null;
  };
  // 서버가 확인한 계정을 최신 계정 목록에서 찾아 로그인 상태로 만듭니다.
  // roles: 서버가 확인한 역할 모두(예: 관리자이면서 선생님). 첫 역할의 이름을 돌려줍니다.
  const applyServerLogin = async ({ kind, id, roles }) => {
    const unread = {};
    const fresh = await readAccountsList(unread);
    let list = accountsRef.current;
    if (fresh !== unread && fresh && typeof fresh === "object") { list = { ...EMPTY_ACCOUNTS, ...fresh }; setAccounts(list); }
    const available = visibleAccounts(list);
    const findIn = (k, i) => (k === "admin" ? adminAccountFor(list, i) : (available[k] || []).find(item => String(item.id) === String(i)) || null);
    const all = Array.isArray(roles) && roles.length ? roles : [{ kind, id }];
    const others = all.filter(r => !(r.kind === kind && String(r.id) === String(id)));
    others.forEach(r => activateAccount(r.kind, findIn(r.kind, r.id)));
    return activateAccount(kind, findIn(kind, id)) || { error: "계정 정보를 불러오지 못했습니다. 새로고침 후 다시 시도해주세요." };
  };
  // 로그인 서버 없이 화면에서 확인하는 예전 방식은 개발 화면(내 컴퓨터)에서만 씁니다.
  const localLogin = (id, pw) => {
    if (!isLocalDev()) return { error: "로그인 서버에 연결하지 못했어요. 잠시 뒤 다시 시도해 주세요." };
    const ok = a => a.id === id && a.pw === pw && !isHashedPw(a.pw);
    const adminList = accounts.admin;
    for (const [kind, entries] of [["admin", adminList], ["teacher", accounts.teacher], ["departments", accounts.departments], ["monitors", availableAccounts.monitors], ["classView", accounts.classView], ["students", availableAccounts.students]]) {
      const match = (entries || []).find(ok);
      if (match) return activateAccount(kind, match);
    }
    return null;
  };
  // 결과: 역할 이름(성공) · { error } · null(틀림). 첫 인자가 { provider }면 구글·카카오 로그인.
  const attemptLogin = useCallback(async (idRaw, pw) => {
    if (idRaw && typeof idRaw === "object") {
      if (idRaw.provider === "kakao") {
        const result = await kakaoAuth("login");
        return result.status === "redirect" ? "redirect" : { error: result.error || "카카오 로그인 서버에 연결하지 못했습니다." };
      }
      const result = await googleAuth("login");
      if (result.status === "cancel") return { error: "" };
      if (result.status !== "ok") return { error: result.error || "구글 로그인 서버에 연결하지 못했습니다." };
      return applyServerLogin(result.data);
    }
    const id = (idRaw || "").trim();
    const result = await serverLogin(id, pw);
    if (result.status === "ok") return applyServerLogin(result.data);
    if (result.status === "fail") return result.http === 401 ? null : { error: result.error };
    return localLogin(id, pw);
  }, [accounts]); // eslint-disable-line react-hooks/exhaustive-deps

  // 공용 자료 저장: 화면의 옛 목록으로 덮어쓰지 않고, 저장소의 최신 내용에 바꾼 것만 반영합니다(sharedSave).
  // 값 대신 함수(최신 내용 => 새 내용)를 주면 최신 내용에 바로 적용해요.
  const dbRef = useRef(db);
  dbRef.current = db;
  const persist = useCallback(async (patch) => {
    const { failed, saved } = await saveShared({ updateGroup:updateStorageGroup, specs: SHARED_DB, patch, base: dbRef.current, update: updateStorage });
    if (Object.keys(saved).length) setDb(d => ({ ...d, ...saved })); // 저장된 것만, 그사이 다른 선생님이 바꾼 내용까지 함께 보여요
    if (failed) { showToast(`실패했습니다. (${failed.error})`, "error"); return false; }
    return true;
  }, [showToast]);
  // 지금 보고 있는 학기의 매핑만 저장해요(다른 학기 매핑은 그대로).
  const persistAbbrev = useCallback(async (grade, m) => {
    const sem = String(semester) === "sem2" ? "sem2" : "sem1";
    const { __bySem: _ignored, ...clean } = m || {};
    let next = null;
    const r = await updateStorage(`kd_abbrev_${grade}`, {}, current => {
      const stored = current && typeof current === "object" ? current : {};
      next = { ...stored, __bySem: { ...(stored.__bySem || {}), [sem]: clean } };
      return next;
    });
    if (!r.ok) { showToast(`실패했습니다. (${r.error})`, "error"); return false; }
    setAbbrevMaps(prev => ({ ...prev, [grade]: r.value || next }));
    return true;
  }, [showToast, semester]);
  // 계정 저장: 저장 직전 최신 계정을 다시 읽어 '내가 바꾼 계정'만 합칩니다(accountsMerge).
  // 다른 화면의 옛 계정 목록으로 통째로 덮어써서 관리자가 준 권한이 사라지던 문제를 막습니다.
  const accountsRef = useRef(accounts);
  accountsRef.current = accounts;
  const persistAccounts = useCallback(async (a, options = {}) => {
    const base = options.base || accountsRef.current;
    let value = a;
    const unread = {};
    const fresh = await readAccountsList(unread);
    if (fresh !== unread && fresh && typeof fresh === "object") value = mergeAccounts(base, a, { ...EMPTY_ACCOUNTS, ...fresh });
    // 저장은 로그인 서버가 합니다(역할에 맞는 변경만 반영, 새 비밀번호는 암호화 보관).
    const result = await saveAccountsOnServer(value);
    if (result.status === "ok") { setAccounts({ ...EMPTY_ACCOUNTS, ...(result.data.accounts || {}) }); finishPasswordSealing(result); return true; }
    if (result.status === "fail") { showToast(`실패했습니다. (${result.error})`, "error"); return false; }
    if (!isLocalDev()) { showToast("로그인 서버에 연결하지 못해 계정을 저장하지 못했어요. 잠시 뒤 다시 시도해 주세요.", "error"); return false; }
    const r = await writeStorage("kd_accounts", value);
    if (!r.ok) { showToast(`실패했습니다. (${r.error})`, "error"); return false; }
    setAccounts(value);
    return true;
  }, [showToast]);
  // 교사·부서 계정은 화면으로 돌아올 때 최신 권한을 다시 읽습니다(새로고침 없이 관리자가 준 권한 반영).
  useEffect(() => {
    if (!loggedInTeacher && !loggedInDepartment) return undefined;
    let last = 0;
    const refresh = async () => {
      if (document.visibilityState === "hidden" || Date.now() - last < 30000) return;
      last = Date.now();
      const unread = {};
      const fresh = await readAccountsList(unread);
      if (fresh === unread || !fresh || typeof fresh !== "object") return;
      setAccounts(current => (JSON.stringify(current) === JSON.stringify({ ...EMPTY_ACCOUNTS, ...fresh }) ? current : { ...EMPTY_ACCOUNTS, ...fresh }));
    };
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => { window.removeEventListener("focus", refresh); document.removeEventListener("visibilitychange", refresh); };
  }, [loggedInTeacher?.id, loggedInDepartment?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const gdbRef = useRef(gdb);
  gdbRef.current = gdb;
  const admissionSync = useMemo(createAdmissionSync, [loggedInAdmin?.id, loggedInTeacher?.id, loggedInDepartment?.id, loggedInStudent?.id, loggedInStudent?.sid]);
  const currentSync = useRef(admissionSync);
  currentSync.current = admissionSync;
  const persistGrades = useCallback(async (patch) => {
    const base = gdbRef.current || {};
    const byGrade = [["admissionRows", "kd_grades_admission"], ["admissionDocs", "kd_grades_admission_docs"]].filter(([name]) => patch[name]);
    const { failed:problem, saved } = await admissionSync.save(patch, () => {
      if (admissionSync !== currentSync.current) return { failed: true, saved: {} };
      return saveShared({
        updateGroup:updateStorageGroup, specs:SHARED_GRADES, patch, base, update:updateStorage, byGrade,
      });
    });
    if (admissionSync !== currentSync.current) return false;
    if (Object.keys(saved).length) setGdb(d => d && ({ ...d, ...saved }));
    if (problem) {
      showToast(`성적 데이터 저장에 실패했습니다. (${problem.error || "원인 미상"})`, "error");
      return false;
    }
    return true;
  }, [showToast, admissionSync]);

  const scopeKey = `${grade}-${semester}`;
  const roster = db.roster[scopeKey] || {};
  const enrollments = db.enrollments[scopeKey] || {};
  const timetables = db.timetables[scopeKey] || {};
  const roomNames = db.roomNames[scopeKey] || {};
  const abbrevMap = useMemo(() => abbrevForSemester(abbrevMaps[grade] || {}, semester), [abbrevMaps, grade, semester]);
  const announcements = db.announcements[scopeKey] || {};
  const materials = db.materials[scopeKey] || {};
  const enrolledSubjectsByStudent = useMemo(
    () => collectEnrolledSubjectsByStudent(db.enrollments || {}, abbrevMaps, db.roster || {}, db.timetables || {}),
    [db.enrollments, db.roster, db.timetables, abbrevMaps],
  );

  // 관리자 역할이 함께 켜진 선생님(관리자 권한 선생님)은 모든 학년을 봐요.
  const teacherGradeAccessList = useMemo(() => (loggedInAdmin ? [...GRADES] : teacherGradeAccess(loggedInTeacher)), [loggedInTeacher, loggedInAdmin]);
  const teacherTimetableAccessList = useMemo(() => (loggedInAdmin ? [...GRADES] : teacherTimetableAccess(loggedInTeacher)), [loggedInTeacher, loggedInAdmin]);
  const departmentGradeAccessList = useMemo(() => departmentGradeAccess(loggedInDepartment), [loggedInDepartment]);
  const departmentTimetableAccessList = useMemo(() => departmentTimetableAccess(loggedInDepartment), [loggedInDepartment]);
  const staffGradeAccessList = loggedInTeacher ? teacherGradeAccessList : departmentGradeAccessList;
  const staffTimetableAccessList = loggedInTeacher ? teacherTimetableAccessList : departmentTimetableAccessList;
  const teacherCanViewTimetable = !loggedInTeacher || teacherTimetableAccessList.includes(String(grade));
  const departmentCanViewTimetable = !loggedInDepartment || departmentTimetableAccessList.includes(String(grade));

  // 성적·진학 권한이 있는 교직원 화면에서만 구독합니다. 작성 중인 학생별 초안은 건드리지 않습니다.
  const liveCounsel = !!(gdb && (section || (isNewUi() ? "home" : "grades")) === "grades"
    && (loggedInAdmin || ((loggedInTeacher || loggedInDepartment) && staffGradeAccessList.includes(String(grade)))));
  useEffect(() => {
    if (!liveCounsel) return;
    let warned = false;
    const stop = ["admissionCounseling", "admissionFavorites"].map(name => {
      const { key, empty } = SHARED_GRADES[name];
      return watchStorage(key, empty, value => {
        admissionSync.observed(name);
        setGdb(prev => !prev || sameSharedValue(prev[name], value) ? prev : { ...prev, [name]: value });
      }, () => {
        if (!warned) showToast("상담 기록과 관심 대학 갱신이 지연됩니다. 연결을 확인하고 성적·진학을 다시 열어 주세요.", "error");
        warned = true;
      });
    });
    return () => stop.forEach(unsubscribe => unsubscribe());
  }, [liveCounsel, showToast, admissionSync]);

  // 검색·최근 학생·정확한 학번으로 바로 여는 경로에 같은 담당 학년을 적용한다.
  const headScope = !loggedInAdmin && staffRoleOf(loggedInTeacher) === "gradeHead" ? gradeHeadGrade(loggedInTeacher) : null;
  const workspaceAllowedGrades = useMemo(() => {
    if (loggedInAdmin) return GRADES;
    if (headScope !== null) return headScope ? [headScope] : [];
    if (section === "grades" || (!section && !isNewUi())) return staffGradeAccessList;
    if (section === "timetable") return staffTimetableAccessList;
    return Array.from(new Set([...staffGradeAccessList, ...staffTimetableAccessList]));
  }, [loggedInAdmin, headScope, section, staffGradeAccessList, staffTimetableAccessList]);
  const workspaceRosters = useMemo(() => permittedReportRosters(db.roster, workspaceAllowedGrades),
    [db.roster, workspaceAllowedGrades]);
  useEffect(() => {
    if ((loggedInTeacher || loggedInDepartment) && selectedStudentSid
        && !workspaceAllowedGrades.includes(String(selectedStudentSid)[0])) {
      setSelectedStudentSid(null);
      setSelectedStudentQuery("");
      saveSession({ selectedStudentSid: null, selectedStudentQuery: "" });
    }
  }, [workspaceAllowedGrades, loggedInTeacher, loggedInDepartment, selectedStudentSid]);
  const updateSelectedStudentSid = useCallback((sid) => {
    const value = sid ? String(sid).trim() : null;
    if (value && !workspaceAllowedGrades.includes(value[0])) return;
    workspaceScrollPositionsRef.current = {};
    workspaceScrollRestoreTokenRef.current += 1;
    setSelectedStudentSid(value);
    if (value) {
      setSelectedStudentQuery(value);
      const inferredGrade = value.charAt(0);
      if (GRADES.includes(inferredGrade) && !DISABLED_GRADES.includes(inferredGrade)) setGrade(inferredGrade);
      saveSession({ selectedStudentSid: value, selectedStudentQuery: value });
    } else {
      saveSession({ selectedStudentSid: null });
    }
  }, [workspaceAllowedGrades]);

  const allStudentSidSet = useMemo(() => {
    const set = new Set();
    Object.values(workspaceRosters || {}).forEach(scopeRoster => Object.keys(scopeRoster || {}).forEach(sid => set.add(String(sid))));
    return set;
  }, [workspaceRosters]);

  const updateSelectedStudentQuery = useCallback((queryValue) => {
    const value = String(queryValue ?? "");
    setSelectedStudentQuery(value);
    const exactSid = value.trim();
    if (exactSid && allStudentSidSet.has(exactSid)) {
      workspaceScrollPositionsRef.current = {};
      workspaceScrollRestoreTokenRef.current += 1;
      setSelectedStudentSid(exactSid);
      const inferredGrade = exactSid.charAt(0);
      if (GRADES.includes(inferredGrade) && !DISABLED_GRADES.includes(inferredGrade)) setGrade(inferredGrade);
      saveSession({ selectedStudentSid: exactSid, selectedStudentQuery: exactSid });
      return;
    }
    if (!exactSid) {
      if (selectedStudentSid) setSelectedStudentSid(null);
      saveSession({ selectedStudentSid: null, selectedStudentQuery: "" });
      return;
    }
    // 부분 입력 중에는 기존 학생 화면을 유지합니다. 예전에는 백스페이스 한 번에도 학생 선택을
    // 해제해 열어둔 NAVI·대입결과 탭이 동시에 재계산되며 오류와 입력 지연이 발생했습니다.
    // 정확한 학번을 선택하거나 지우기 버튼으로 비웠을 때만 선택 상태를 바꿉니다.
  }, [allStudentSidSet, selectedStudentSid]);

  useEffect(() => {
    if (!loggedInTeacher) return;
    const refreshed = (accounts.teacher || []).find(item => item.id === loggedInTeacher.id);
    if (refreshed && refreshed !== loggedInTeacher) setLoggedInTeacher(refreshed);
  }, [accounts, loggedInTeacher]);

  useEffect(() => {
    if (!loggedInDepartment) return;
    const refreshed = (accounts.departments || []).find(item => item.id === loggedInDepartment.id);
    if (refreshed && refreshed !== loggedInDepartment) setLoggedInDepartment(refreshed);
  }, [accounts, loggedInDepartment]);

  useEffect(() => {
    if (!loggedInTeacher) return;
    const available = Array.from(new Set([...teacherGradeAccessList, ...teacherTimetableAccessList]));
    if (available.length && !available.includes(String(grade))) {
      const next = available.find(item => !DISABLED_GRADES.includes(item)) || available[0];
      if (next && next !== String(grade)) setGrade(next);
    }
  }, [loggedInTeacher, teacherGradeAccessList, teacherTimetableAccessList, grade]);

  useEffect(() => {
    if (!loggedInDepartment) return;
    const available = Array.from(new Set([...departmentGradeAccessList, ...departmentTimetableAccessList]));
    if (available.length && !available.includes(String(grade))) {
      const next = available.find(item => !DISABLED_GRADES.includes(item)) || available[0];
      if (next && next !== String(grade)) setGrade(next);
    }
  }, [loggedInDepartment, departmentGradeAccessList, departmentTimetableAccessList, grade]);

  // 지금 학년 시간표 권한이 없으면 시간표 화면만 선생님 ZONE으로 돌려보내요(성적·진학은 학년 성적 권한으로 따로 봐요).
  useEffect(() => {
    if (loggedInTeacher && !teacherCanViewTimetable && section === "timetable") setSection("teacherZone");
  }, [loggedInTeacher, teacherCanViewTimetable, section]);
  // 성적·진학: 지금 학년 성적 권한이 없으면 볼 수 있는 학년으로 바꿔요(선생님 ZONE에서 다른 학년을 골라 둔 경우).
  useEffect(() => {
    if (!loggedInTeacher || section !== "grades" || !teacherGradeAccessList.length || teacherGradeAccessList.includes(String(grade))) return;
    const next = teacherGradeAccessList.find(item => !DISABLED_GRADES.includes(item)) || teacherGradeAccessList[0];
    if (next) setGrade(next);
  }, [loggedInTeacher, section, teacherGradeAccessList, grade]);

  useEffect(() => {
    if (section === "timetable" && tab === "teacherZone" && (loggedInAdmin || loggedInTeacher || loggedInDepartment || loggedInMonitor)) {
      setSection("teacherZone");
      setTab("student");
    }
  }, [section, tab, loggedInAdmin, loggedInTeacher, loggedInDepartment, loggedInMonitor]);

  const buildScopedTimetable = useCallback((sid, {
    roster, enrollments, timetables, abbrevMap, roomNames, grade, semester, announcements = {}, materials = {},
  }) => {
    const info = roster[sid];
    if (!info) return null;
    const homeTT = timetables[String(info.class)];
    const rev = {}; Object.entries(abbrevMap).forEach(([k, v]) => { rev[v] = k; });
    const roomLabel = (cls) => roomNames[String(cls)] || `${cls}반`;
    const grid = emptyGrid();
    if (homeTT) DAYS.forEach(day => (homeTT[day] || []).forEach((c, pi) => { if (c && !isMoveSlot(c)) grid[day][pi] = { type: "pf", raw: c }; }));
    const warnings = [];
    const notices = [];
    const classroomCourseMap = new Map();
    const registerClassroomCourse = (key, subject, label, kind, compatibleKeys = []) => {
      if (!key || classroomCourseMap.has(key)) return;
      const sourceKeys = Array.from(new Set([key, ...compatibleKeys].filter(Boolean)));
      const noticePosts = sourceKeys.flatMap(sourceKey => asNoticeArray(announcements[sourceKey])).map(item => ({
        ...item,
        title: item.title || (item.category === "수업자료" ? "수업자료" : item.category || "공지"),
        sourceType: "notice",
      }));
      const noticeMaterialIds = new Set(noticePosts.map(item => item.materialId).filter(Boolean));
      const legacyMaterialPosts = sourceKeys.flatMap(sourceKey => asMaterialArray(materials[sourceKey]))
        .filter(item => !noticeMaterialIds.has(item.id))
        .map(item => ({ ...item, category: "수업자료", sourceType: "legacy-material" }));
      const seen = new Set();
      const posts = [...noticePosts, ...legacyMaterialPosts]
        .filter(item => { const token = item.id || `${item.title}-${item.updatedAt}`; if (seen.has(token)) return false; seen.add(token); return true; })
        .sort((a, b) => String(b.updatedAt || "").localeCompare(String(a.updatedAt || "")));
      classroomCourseMap.set(key, { key, subject, label, kind, posts });
    };

    (enrollments[sid] || []).forEach(course => {
      const legacyNoticeKey = targetKeyFor("elective", course.subject, course.group);
      const noticeKey = subjectKeyFor(course.subject);
      registerClassroomCourse(noticeKey, course.subject, course.subject, "elective", [legacyNoticeKey]);
      [...asNoticeArray(announcements[noticeKey]), ...asNoticeArray(announcements[legacyNoticeKey])].forEach(n => notices.push({ subject: course.subject, group: "전체 수강생", ...n }));
      const hostTT = timetables[String(course.hostClass)];
      if (!hostTT) { warnings.push(`"${course.subject}"이 개설되는 ${roomLabel(course.hostClass)} 시간표가 없습니다.`); return; }
      const exactAb = rev[course.subject];
      const exactCompatible = exactAb && abbreviationLooksCompatible(exactAb, course.subject);
      const ab = (exactCompatible && collectMoveAbbrevs(hostTT).includes(exactAb)) ? exactAb : resolveSubjectAbbrev(course.subject, abbrevMap, hostTT);
      if (!ab) { warnings.push(`"${course.subject}" 과목을 ${roomLabel(course.hostClass)} 시간표의 이동수업 약어와 연결하지 못했습니다.`); return; }
      const expectedGroup = normalizeGroupCode(course.group);
      let placed = 0;
      const sameSubjectOtherGroups = new Set();
      DAYS.forEach(day => (hostTT[day] || []).forEach((c, pi) => {
        if (!c) return;
        const bare = parseCompositeLabel(c).subject;
        if (isMoveSlot(c)) {
          const slotGroup = moveSlotGroup(c);
          const sameSubject = moveSlotAbbrev(c) === ab;
          if (sameSubject && expectedGroup && slotGroup !== expectedGroup) sameSubjectOtherGroups.add(slotGroup);
          const match = sameSubject && (!expectedGroup || slotGroup === expectedGroup);
          if (match) { grid[day][pi] = { type: "move", subject: displaySubjectLabel(course.subject), group: course.group, hostClass: course.hostClass, roomLabel: roomLabel(course.hostClass), moved: course.hostClass !== info.class }; placed++; }
          return;
        }
        const match = !expectedGroup && normalizeSubjectMatch(bare) === normalizeSubjectMatch(ab);
        if (match) { grid[day][pi] = { type: "move", subject: displaySubjectLabel(course.subject), group: course.group, hostClass: course.hostClass, roomLabel: roomLabel(course.hostClass), moved: course.hostClass !== info.class }; placed++; }
      }));
      if (placed === 0) {
        if (expectedGroup && sameSubjectOtherGroups.size) {
          warnings.push(`"${course.subject}"은 출석부에서 ${course.group}그룹인데 ${roomLabel(course.hostClass)} 시간표에는 ${Array.from(sameSubjectOtherGroups).join("/")}그룹으로 배치되어 있습니다. 그룹 코드와 개설반을 확인해주세요.`);
        } else {
          warnings.push(`"${course.subject}(${course.group})"의 시간대를 ${roomLabel(course.hostClass)} 시간표에서 찾지 못했습니다. (해석 약어: ${ab}${expectedGroup ? ` · 그룹: ${expectedGroup}` : ""})`);
        }
      }
    });
    DAYS.forEach(day => { grid[day] = grid[day].map(c => { if (c && c.type === "pf") { const { subject, location } = parseCompositeLabel(c.raw); const label = displaySubjectLabel(subject); return { type: "fixed", subject: label, displaySubject: officialSubjectName(label, grade, semester), location }; } return c; }); });
    const seenCommon = new Set();
    DAYS.forEach(day => grid[day].forEach(c => {
      if (!c || c.type !== "fixed" || IGNORED_COMMON_LABELS.has(c.subject)) return;
      const legacyKey = targetKeyFor("common", c.subject, info.class);
      const key = subjectKeyFor(c.subject);
      if (seenCommon.has(key)) return;
      seenCommon.add(key);
      registerClassroomCourse(key, c.subject, c.displaySubject || c.subject, "common", [legacyKey]);
      [...asNoticeArray(announcements[key]), ...asNoticeArray(announcements[legacyKey])].forEach(n => notices.push({ subject: c.subject, group: "전체 수강생", ...n }));
    }));
    const personalNotices = asNoticeArray(announcements[`STUDENT_${sid}`]).map(n => ({ ...n, origin: "personal" }));
    const homeroomOnly = asNoticeArray(announcements[homeroomKeyFor(info.class)]).map(n => ({ ...n, origin: "homeroom" }));
    const homeroomNotices = [...homeroomOnly, ...personalNotices];
    const classroomCourses = Array.from(classroomCourseMap.values()).sort((a, b) => a.label.localeCompare(b.label, "ko"));
    return { student: info, grid, warnings, notices, homeroomNotices, classroomCourses, hasTimetable: !!homeTT };
  }, []);
  const buildPersonalTimetable = useCallback(sid => buildScopedTimetable(sid, {
    roster, enrollments, timetables, abbrevMap, roomNames, announcements, materials, grade, semester,
  }), [buildScopedTimetable, roster, enrollments, timetables, abbrevMap, roomNames, announcements, materials, grade, semester]);

  // 최성보는 시간표 화면과 별개로 학기를 고른다. 선택한 학기의 명단과 시간표만 사용한다.
  const weeklyForPrevention = useCallback((sid, sem, targetGrade) => {
    if (String(targetGrade) !== String(grade) || !["1", "2"].includes(String(sem))) return null;
    const term = `sem${sem}`;
    const scope = `${grade}-${term}`;
    if (!db.roster[scope]?.[sid] || !db.timetables[scope]) return null;
    const { grid } = buildScopedTimetable(sid, {
      grade, semester: term, roster: db.roster[scope], timetables: db.timetables[scope],
      enrollments: db.enrollments[scope] || {}, roomNames: db.roomNames[scope] || {},
      abbrevMap: abbrevForSemester(abbrevMaps[grade], term),
    });
    if (!DAYS.some(day => grid[day].some(Boolean))) return null;
    return Object.fromEntries(DAYS.map(day => [day, grid[day].map(c => c?.displaySubject || c?.subject || c?.raw || "")]));
  }, [buildScopedTimetable, grade, db.roster, db.timetables, db.enrollments, db.roomNames, abbrevMaps]);

  const hasAnyData = Object.keys(roster).length > 0;
  const teacherWeekOwner = loggedInTeacher?.id || loggedInAdmin?.id;
  const anyLoggedIn = !!(loggedInAdmin || loggedInTeacher || loggedInDepartment || loggedInMonitor || classAuthed || loggedInStudent);
  const canViewStudentTimetableTools = !!(loggedInAdmin || classAuthed || loggedInMonitor || (loggedInTeacher && teacherCanViewTimetable) || (loggedInDepartment && departmentCanViewTimetable));
  const feedbackReporter = loggedInAdmin
    ? { role: "관리자", id: "", name: "관리자" }
    : loggedInTeacher
      ? { role: "선생님", id: loggedInTeacher.id, name: loggedInTeacher.name }
      : loggedInDepartment
        ? { role: "부서 계정", id: loggedInDepartment.id, name: loggedInDepartment.name || loggedInDepartment.id }
        : loggedInMonitor
          ? { role: "교과부장", id: loggedInMonitor.id, name: loggedInMonitor.studentName || loggedInMonitor.id }
          : loggedInStudent
            ? { role: "학생", id: loggedInStudent.id, name: loggedInStudent.name }
            : { role: classAuthed ? "공용 조회" : "이용자", id: "", name: "" };

  // 대시보드 바로가기에서 성적·진학의 특정 탭(예: 반별 성적)을 바로 열 때 씁니다(훅이므로 loading 조기 반환보다 먼저).
  const [gradeTabRequest, setGradeTabRequest] = useState({ tab: "", nonce: 0, preset: "" });
  const [mobileMoreOpen, setMobileMoreOpen] = useState(false);
  const [studentGradeTabHint, setStudentGradeTabHint] = useState("grades");
  // 상단 탭 바의 '교사용 분석' 묶음에서 연 도구(학생 탭을 누르면 비웁니다).
  const [teacherTool, setTeacherTool] = useState("");
  // 로그인한 동안만 화면 선택을 기억한다. 관리자 메뉴와 교사 메뉴는 서로 덮지 않는다.
  const classViews = useMemo(() => ({ staff: new Map(), admin: new Map() }), [
    loggedInAdmin?.id, !!loggedInAdmin, loggedInTeacher?.id ?? loggedInTeacher?.name, loggedInDepartment?.id ?? loggedInDepartment?.name,
  ]);
  // 상단에서 직접 찾은 학생만 반별 성적에 적용한다. 리포트를 열 때의 학생 선택과 구분한다.
  const [classLookup, setClassLookup] = useState(null);
  useEffect(() => { setClassLookup(null); }, [classViews]);
  const searchClass = (text, sid) => {
    const query = String(text || "").trim();
    setClassLookup(query ? { owner:classViews, grade:sid ? String(sid)[0] : String(grade), query } : null);
  };
  const recentWork = useMemo(() => new Map(), [classViews, grade, semester, viewedTeacher?.id]);
  const syncClassTool = useCallback(tab => {
    if (tab === "classGrades") workspaceScrollRestoreTokenRef.current += 1;
    setTeacherTool(tool => tab === "classGrades" ? tab : tool === "classGrades" ? "" : tool);
  }, []);
  // 새 UI 대시보드용 값(훅이라 아래 loading 조기 반환보다 먼저 호출합니다).
  const dashboardActive = isNewUi() && (section || "home") === "home";
  const dashboardLessonSlot = useLessonSlot(dashboardActive && !!loggedInStudent);
  const dashboardStudentTimetable = useMemo(
    () => (dashboardActive && loggedInStudent ? buildPersonalTimetable(loggedInStudent.id) : null),
    [dashboardActive, loggedInStudent, buildPersonalTimetable],
  );
  const dashboardOpenStudent = useMemo(() => {
    if (!dashboardActive || !selectedStudentSid) return null;
    const info = Object.values(db.roster || {}).map(scopeRoster => scopeRoster?.[selectedStudentSid]).find(Boolean) || {};
    return { sid: selectedStudentSid, name: info.name || "", classLabel: info.class ? `${info.class}반 ${info.number || ""}${info.number ? "번" : ""}`.trim() : "" };
  }, [dashboardActive, selectedStudentSid, db.roster]);

  const [teacherZoneRequest, setTeacherZoneRequest] = useState(null);
  const [teacherZoneMode, setTeacherZoneMode] = useState("home");
  // 시험 결과는 현재 교사의 이 학기 화면에서만 연결한다. 세션이나 학생부에 복사하지 않는다.
  const [linkedExam, setLinkedExam] = useState(null);
  useEffect(() => { setLinkedExam(null); }, [classViews, grade, semester]);
  useEffect(() => {
    if (section === "teacherZone" && teacherZoneMode === "grades") setLinkedExam(null);
  }, [section, teacherZoneMode]);
  // 날짜로 고른 학기에 아직 시간표가 없고 다른 학기에는 있으면(예: 2학기 시간표 업로드 전) 처음 한 번만 자료가 있는 학기로 맞춥니다.
  const semesterAutoCheckedRef = useRef(false);
  useEffect(() => {
    if (loading || semesterAutoCheckedRef.current) return;
    semesterAutoCheckedRef.current = true;
    const hasData = sem => Object.keys((db.timetables || {})[`${grade}-${sem}`] || {}).length > 0;
    const byCalendar = semesterForDate(new Date(), db.academicCalendar);
    const other = byCalendar === "sem1" ? "sem2" : "sem1";
    setSemester(!hasData(byCalendar) && hasData(other) ? other : byCalendar);
  }, [loading]); // eslint-disable-line react-hooks/exhaustive-deps
  // 카카오 로그인·연결에서 돌아왔을 때(주소 # 뒤 결과) 처리
  useEffect(() => {
    if (loading) return;
    const back = takeAuthReturn();
    if (!back) return;
    if (back.error) { showToast(KAKAO_ERRORS[back.error] || "카카오 로그인을 하지 못했어요.", "error"); return; }
    if (back.linked) { showToast("카카오 계정을 연결했어요. 다음부터 카카오로 로그인할 수 있어요.", "success"); return; }
    if (back.ticket) exchangeTicket(back.ticket).then(async result => {
      if (result.status !== "ok") { showToast(result.error || "카카오 로그인을 하지 못했어요.", "error"); return; }
      const role = await applyServerLogin(result.data);
      if (typeof role === "string") showToast("카카오 계정으로 로그인했어요.", "success");
      else showToast(role?.error || "로그인하지 못했어요.", "error");
    });
  }, [loading]); // eslint-disable-line react-hooks/exhaustive-deps
  // 업무 인수인계 공유 링크(?handover=업무): 교직원으로 로그인하면 선생님 ZONE › 업무 인수인계로 열어요(업무는 화면이 주소를 읽어 엽니다).
  // 훅은 아래 로딩 화면 return보다 위에 있어야 해요. switchSection은 그 아래에서 만들어지니 ref로 불러요.
  const switchSectionRef = useRef(null);
  const handoverLinkStaff = !!(loggedInAdmin || loggedInTeacher || loggedInDepartment);
  useEffect(() => {
    if (loading || !dataLoaded || !handoverLinkStaff || !switchSectionRef.current) return;
    let linked = "";
    try { linked = new URLSearchParams(window.location.search).get("handover") || ""; } catch { /* 주소 읽기 실패는 무시 */ }
    if (!linked) return;
    setTeacherZoneRequest({ mode: "handover", at: Date.now() });
    switchSectionRef.current("teacherZone");
  }, [loading, dataLoaded, handoverLinkStaff]);
  const [adminRequest, setAdminRequest] = useState("");
  if (loading || (anyLoggedIn && !dataLoaded)) return <LoadingScreen done={loadDone} total={LOAD_KEYS_TOTAL} />;

  // 관리자 계정 전환(보기 모드): 비밀번호 없이 다른 계정 화면으로 들어갑니다. 메모리에만 두고
  // 로그인 기록(kd_session)은 관리자 그대로 둬서, 새로고침하면 관리자 화면으로 돌아옵니다.
  const clearAllLogins = () => {
    setLoggedInAdmin(null); setLoggedInTeacher(null); setLoggedInDepartment(null); setLoggedInMonitor(null); setClassAuthed(false); setLoggedInStudent(null); setViewedTeacher(null);
    setSelectedStudentSid(null); setSelectedStudentQuery(""); setStudentWorkspaceView("grades"); setStudentWorkspaceTabs(["grades"]);
    setGradeTabRequest({ tab: "", nonce: 0, preset: "" });
    setTeacherTool(""); setSection(null);
  };
  const viewAsAccount = (kind, account) => {
    const admin = impersonation?.admin || loggedInAdmin;
    if ((kind === "student" || kind === "monitor") && !currentStudentAccount(account)) return;
    if (!admin || !account || !mayLeaveStaff(staffGuard)) return;
    clearAllLogins();
    if (kind === "teacher") setLoggedInTeacher(account);
    else if (kind === "department") setLoggedInDepartment(account);
    else if (kind === "monitor") setLoggedInMonitor(account);
    else if (kind === "student") {
      const studentGrade = String(account.id || "").charAt(0);
      if (GRADES.includes(studentGrade)) setGrade(studentGrade);
      setLoggedInStudent(account);
    } else return;
    setImpersonation({ admin, kind, id: String(account.id) });
    try { window.scrollTo(0, 0); } catch { /* ignore */ }
  };
  const returnToAdmin = () => {
    if (!impersonation) return;
    const { admin } = impersonation;
    clearAllLogins();
    setLoggedInAdmin(admin);
    setImpersonation(null);
    setSection("admin");
  };
  const impersonatedAccount = impersonation ? ({ teacher: loggedInTeacher, department: loggedInDepartment, monitor: loggedInMonitor, student: loggedInStudent })[impersonation.kind] : null;
  const globalLogout = () => {
    if (!mayLeaveStaff(staffGuard)) return;
    setImpersonation(null);
    setLoggedInAdmin(null); setLoggedInTeacher(null); setLoggedInDepartment(null); setLoggedInMonitor(null); setClassAuthed(false); setLoggedInStudent(null); setViewedTeacher(null);
    setSelectedStudentSid(null);
    setSelectedStudentQuery("");
    setStudentWorkspaceView("grades");
    setStudentWorkspaceTabs(["grades"]);
    setGradeTabRequest({ tab: "", nonce: 0, preset: "" });
    setTeacherTool("");
    setSection(null);
    signOutAccount();
    try { localStorage.removeItem("kd_session"); } catch { /* ignore */ }
    // 공용 컴퓨터에 자료가 남지 않게 화면에 불러온 자료를 비웁니다(다음 로그인 때 다시 불러옴).
    setDb(EMPTY_DB); setAbbrevMaps({}); setAccounts({ ...EMPTY_ACCOUNTS }); setGdb(null); setDataLoaded(false);
  };
  const activeSection = section || (isNewUi() ? "home" : "grades");
  // 탭 표시용 학생 화면: 시간표 화면에서만 '개인 시간표'를 켜고, 성적 화면인데 저장된 값이 시간표면 '성적 리포트'로 보여 줍니다.
  const shownWorkspaceView = activeSection === "timetable" ? "timetable" : studentWorkspaceView === "timetable" ? "grades" : studentWorkspaceView;
  const staffWorkspaceEnabled = !!(loggedInAdmin || loggedInTeacher || loggedInDepartment);
  const staffToolAccess = !!loggedInAdmin || ((loggedInTeacher || loggedInDepartment) && (staffGradeAccessList || []).map(String).includes(String(grade)));
  // 기능 권한(staffPermissions): 역할 기본값 + 관리자가 계정별로 켜고 끈 값
  const staffAccount = loggedInTeacher || (loggedInDepartment ? { ...loggedInDepartment, accountType: "department" } : null);
  const canUseFeature = key => featureAllowed(staffAccount, key, { admin: !!loggedInAdmin });
  const canOpenClassGrades = staffToolAccess && canUseFeature("classGrades");
  const staffHomeClass = staffRoleOf(loggedInTeacher) === "gradeHead" ? "" : loggedInTeacher?.homeroomClass;
  const classGradesLabel = staffHomeClass ? `우리 반(${staffHomeClass}반) 성적` : "반별 성적";
  const teacherTools = !isNewUi() || !staffToolAccess ? [] : [
    ...(canUseFeature("gradeCompare") ? [{ key: "gradeCompare", label: "학생 성적 비교" }] : []),
    ...(canUseFeature("mockAnalysis") ? [{ key: "mockAnalysis", label: "모의고사 분석" }] : []),
    ...(canOpenClassGrades ? [{ key: "classGrades", label: classGradesLabel }] : []),
    ...(staffHomeClass ? [{ key: "class", label: "담임반 계정" }] : []),
  ];
  const openTeacherTool = (key, preset = "") => { setTeacherTool(key); setGradeTabRequest(current => ({ tab: key, nonce: current.nonce + 1, preset })); switchSection("grades"); };
  const changeStudentWorkspaceView = (view, originStudent = null) => {
    if (!STUDENT_WORKSPACE_VIEW_KEYS.includes(view) || !mayLeaveStaff(staffGuard)) return;
    if (originStudent) {
      updateSelectedStudentSid(originStudent.sid);
      setLinkedExam(originStudent.exam || null);
    }
    setTeacherTool("");
    prepareWorkspaceViewChange(view);
    const nextTabs = studentWorkspaceTabs.includes(view) ? studentWorkspaceTabs : [...studentWorkspaceTabs, view];
    if (!studentWorkspaceTabs.includes(view)) setStudentWorkspaceTabs(nextTabs);
    const nextSection = view === "timetable" ? "timetable" : "grades";
    const nextTab = view === "timetable" ? "student" : tab;
    pushAppRoute({ section: nextSection, studentWorkspaceView: view, tab: nextTab });
    setStudentWorkspaceView(view);
    setWorkspaceViewNonce(value => value + 1);
    if (view === "timetable") {
      setSection("timetable");
      setTab("student");
    } else {
      setSection("grades");
    }
    saveSession({ section: nextSection, studentWorkspaceView: view, studentWorkspaceTabs: nextTabs,
      selectedStudentSid: originStudent?.sid || selectedStudentSid, selectedStudentQuery: originStudent?.sid || selectedStudentQuery });
  };
  const syncStudentWorkspaceView = (view) => {
    if (!STUDENT_WORKSPACE_VIEW_KEYS.includes(view)) return;
    setTeacherTool("");
    prepareWorkspaceViewChange(view);
    setStudentWorkspaceView(view);
    setStudentWorkspaceTabs(prev => {
      const next = prev.includes(view) ? prev : [...prev, view];
      saveSession({ studentWorkspaceView: view, studentWorkspaceTabs: next });
      return next;
    });
  };
  const closeStudentWorkspaceTab = (view) => {
    if (studentWorkspaceTabs.length <= 1) return;
    const index = studentWorkspaceTabs.indexOf(view);
    if (index < 0) return;
    const nextTabs = studentWorkspaceTabs.filter(item => item !== view);
    setStudentWorkspaceTabs(nextTabs);
    if (studentWorkspaceView === view) {
      const nextView = nextTabs[Math.min(index, nextTabs.length - 1)] || nextTabs[0] || "grades";
      const nextSection = nextView === "timetable" ? "timetable" : "grades";
      const nextTab = nextView === "timetable" ? "student" : tab;
      prepareWorkspaceViewChange(nextView);
      pushAppRoute({ section: nextSection, studentWorkspaceView: nextView, tab: nextTab });
      setStudentWorkspaceView(nextView);
      setSection(nextSection);
      if (nextView === "timetable") setTab("student");
      saveSession({ section: nextSection, studentWorkspaceView: nextView, studentWorkspaceTabs: nextTabs, selectedStudentSid, selectedStudentQuery });
    } else {
      saveSession({ studentWorkspaceTabs: nextTabs });
    }
  };
  const switchSection = (s, room = "") => {
    if (s === "admin" && section === s) return;
    if (s !== section && !mayLeaveStaff(staffGuard)) return false;
    // 홈의 성적 확인을 다시 열 때 이전 모바일 바로가기 요청을 반복하지 않는다.
    if (loggedInStudent && !staffWorkspaceEnabled && s !== "grades" && gradeTabRequest.tab) {
      setGradeTabRequest(current => ({ ...current, tab: "" }));
    }
    const targetClass = s === "timetable" && room && canViewStudentTimetableTools && timetables[room]
      ? { scopeKey, room } : null;
    setHomeClass(targetClass);
    let nextWorkspaceView = studentWorkspaceView;
    let nextTab = tab;
    if (staffWorkspaceEnabled) {
      if (s === "timetable") nextWorkspaceView = "timetable";
      if (s === "grades" && studentWorkspaceView === "timetable") nextWorkspaceView = "grades";
      if (["grades", "timetable"].includes(s)) {
        setStudentWorkspaceTabs(prev => prev.includes(nextWorkspaceView) ? prev : [...prev, nextWorkspaceView]);
      }
    }
    if (staffWorkspaceEnabled && selectedStudentSid && s === "timetable") nextTab = "student";
    if (targetClass) nextTab = "classPrint";
    pushAppRoute({ section: s, studentWorkspaceView: nextWorkspaceView, tab: nextTab, homeClass: targetClass });
    if (staffWorkspaceEnabled) setStudentWorkspaceView(nextWorkspaceView);
    if (targetClass) {
      setTab(nextTab);
      updateSelectedStudentQuery("");
    } else if (staffWorkspaceEnabled && selectedStudentSid) {
      const inferredGrade = String(selectedStudentSid).charAt(0);
      if (GRADES.includes(inferredGrade) && !DISABLED_GRADES.includes(inferredGrade)) setGrade(inferredGrade);
      if (s === "timetable") setTab("student");
    }
    setSection(s);
    saveSession({
      section: s,
      selectedStudentSid: targetClass ? null : selectedStudentSid,
      selectedStudentQuery: targetClass ? "" : selectedStudentQuery,
    });
  };

  // 새 UI 대시보드(로그인 후 첫 화면)에 넘길 값. 훅은 로그인 여부와 관계없이 항상 같은 순서로 호출합니다.
  const canSeeMinimum = !!(loggedInAdmin || loggedInMonitor || (staffAccount && canUseFeature("minimum") && (headScope === null || (!!headScope && headScope === String(grade)))));
  const canSeeTeacherZone = !!(loggedInAdmin || loggedInTeacher || loggedInDepartment || loggedInMonitor);
  switchSectionRef.current = switchSection;
  // 자료가 없는 화면의 '자료 올리기' → 관리자의 해당 메뉴를 바로 엽니다.
  const openAdminData = loggedInAdmin ? (menu = "grades") => { setAdminRequest(menu); switchSectionRef.current?.("admin"); } : undefined;
  // 최성보 화면의 '성적 산출' 버튼 → 선생님 ZONE을 성적 산출 탭으로 엽니다.
  const openGradeCalc = canSeeTeacherZone ? () => { setTeacherZoneRequest({ mode: "grades", at: Date.now() }); switchSection("teacherZone"); } : undefined;
  const dashboardNavigate = (target, options = {}) => {
    // 큰 메뉴는 항상 업무 보드로 간다. 과목·공지·일정 바로가기는 각자의 요청을 유지한다.
    if (target === "teacherZone" && isNewUi()) {
      setTeacherZoneRequest({ mode: "home", at: Date.now() });
    }
    if (switchSection(target) === false) return;
    // 학생 검색창(새 UI 작업 줄)으로 이동합니다. 화면 전환 직후라 그려질 때까지 몇 번 다시 시도합니다.
    if (options.focusSearch) {
      let tries = 0;
      const focusSearch = () => {
        const input = document.getElementById("kdn-student-search") || document.querySelector('input[placeholder*="통합 검색"]');
        if (input) { input.scrollIntoView({ block: "center" }); input.focus(); input.select?.(); return; }
        if (++tries < 12) window.setTimeout(focusSearch, 120);
      };
      window.setTimeout(focusSearch, 60);
    }
  };
  // 새 UI 빠른 메뉴·검색·학사일정에서 쓰는 값
  const canUseMockAnalysis = !!(loggedInAdmin || (staffAccount && staffGradeAccessList.length && canUseFeature("mockAnalysis")));
  const overlayUserKey = loggedInStudent ? `student_${loggedInStudent.sid || loggedInStudent.id || ""}` : (loggedInAdmin || loggedInTeacher || loggedInDepartment || loggedInMonitor) ? (loggedInAdmin ? `admin_${loggedInAdmin.id || "admin"}` : loggedInTeacher ? `teacher_${loggedInTeacher.id}` : loggedInDepartment ? `dept_${loggedInDepartment.id}` : loggedInMonitor ? `monitor_${loggedInMonitor.id}` : "shared") : "";
  const paletteStudents = staffWorkspaceEnabled ? Object.entries(workspaceRosters?.[scopeKey] || {}).map(([sid, info]) => ({ sid, name: info?.name, class: info?.class, number: info?.number })).filter(student => student.name) : [];
  const openZone = (mode, extra = {}) => {
    if (switchSection("teacherZone") === false) return false;
    setTeacherZoneRequest({ mode, ...extra, at: Date.now() });
    return true;
  };
  // 반편성·분리희망을 볼 수 있는 학년(관리자는 모두, 부서는 맡은 학년, 선생님은 그 학년 담임·부장)
  const placementGradesOf = ["1", "2"].filter(g => loggedInAdmin || (loggedInDepartment && (!departmentGradeAccess(loggedInDepartment).length || departmentGradeAccess(loggedInDepartment).includes(g))) || (loggedInTeacher && teacherRoleGrade(loggedInTeacher) === g && ["homeroom", "gradeHead"].includes(normalizedTeacherRole(loggedInTeacher))));
  const zoneStaff = !!(loggedInAdmin || loggedInTeacher || loggedInDepartment);
  // 선생님 ZONE 안의 업무: 왼쪽 메뉴와 같은 권한으로 빠른 찾기에 나와요
  const zoneMenus = !canSeeTeacherZone ? [] : [
    { key: "z-grades", label: "성적 산출", sub: "선생님 ZONE · 지필 · 수행 · 반영비율 · 등급", run: () => openZone("grades") },
    { key: "z-notice", label: "공지·수업자료", sub: "선생님 ZONE · 학급 · 과목 공지 쓰기", run: () => openZone("notice") },
    ...(loggedInAdmin || loggedInTeacher ? [{ key: "z-stamps", label: "수업 포트폴리오", sub: "선생님 ZONE", run: () => openZone("stamps") }] : []),
    ...(placementGradesOf.includes("2") ? [{ key: "z-contacts", label: "학생 비상연락망", sub: "선생님 ZONE · 2학년 연락처", run: () => { if (openZone("contacts")) setGrade("2"); } }] : []),
    ...(placementGradesOf.length ? [{ key: "z-placement", label: "반편성·분리희망", sub: "선생님 ZONE", run: () => openZone("placement") }] : []),
    ...(zoneStaff ? [
      { key: "z-records", label: "생기부 작성", sub: "선생님 ZONE · 세특 · 자율 · 진로 · 행발", run: () => openZone("records") },
      ...volunteerMenus(WORK_YEAR, !!loggedInAdmin, openZone),
      { key: "z-rec-club", label: "동아리", sub: "생기부 작성 › 학생별 동아리 · 지도교사", run: () => openZone("records", { recordTab: "club" }) },
      { key: "z-rec-check", label: "생기부 점검", sub: "생기부 작성 › 엑셀로 한 번에 점검", run: () => openZone("records", { recordTab: "check" }) },
      { key: "z-handover", label: "업무 인수인계", sub: "선생님 ZONE", run: () => openZone("handover") },
    ] : []),
  ];
  const paletteMenus = [
    { key: "home", label: "대시보드", sub: "처음 화면", run: () => switchSection("home") },
    { key: "grades", label: "성적 · 진학", sub: "학생 성적 리포트 · 진학 상담", run: () => switchSection("grades") },
    { key: "timetable", label: "시간표", sub: "학생별 · 학급별 · 이동수업", run: () => switchSection("timetable") },
    ...(canSeeTeacherZone ? [{ key: "teacherZone", label: "선생님 ZONE", sub: "성적 산출 · 공지·자료 · 생기부", run: () => dashboardNavigate("teacherZone") }] : []),
    ...(canSeeMinimum ? [{ key: "minimum", label: "최소성취수준", sub: "최성보 판정 · 출결", run: () => switchSection("minimumAchievement") }] : []),
    ...(loggedInAdmin ? [{ key: "admin", label: "관리자", sub: "데이터 · 계정·권한 · 학사일정", run: () => switchSection("admin") }] : []),
    ...teacherTools.filter(tool => tool.key !== "class").map(tool => ({ key: `tool-${tool.key}`, label: tool.label, sub: "성적 · 진학", run: () => openTeacherTool(tool.key) })),
    ...STUDENT_WORKSPACE_VIEWS.filter(([view]) => view !== "grades" && view !== "timetable").map(([view, label]) => ({ key: `view-${view}`, label, sub: "학생 작업 탭", run: () => changeStudentWorkspaceView(view) })),
    ...zoneMenus,
    { key: "calendar", label: "학사일정", sub: "달력 · 내 일정", run: () => fireOverlay("kd:calendar") },
    ...(!loggedInStudent ? [{ key: "links", label: "업무 바로가기", sub: "나이스 · 에듀파인", run: () => fireOverlay("kd:quicklinks") }] : []),
    { key: "notices", label: "안내 모아보기", sub: "학교 공지 · 업무 알림 · 업데이트", run: () => fireOverlay("kd:notices") },
    { key: "feedback", label: "건의 · 버그 보내기", sub: "관리자에게", run: () => fireOverlay("kd:feedback") },
    ...(canSeeTeacherZone ? [
      { key: "planner", group: "할 일", label: "내 일정 열기", sub: "선생님 ZONE › 내 일정", run: () => { setTeacherZoneRequest({ mode: "planner", at: Date.now() }); switchSection("teacherZone"); } },
      { key: "planner-add", group: "할 일", label: "일정 추가", sub: "검색 칸에 '11/5 협의회'처럼 적으면 날짜까지 채워요", run: () => { setTeacherZoneRequest({ mode: "planner", draft: { date: "", title: "" }, at: Date.now() }); switchSection("teacherZone"); } },
    ] : []),
  ];
  // 모바일 '더보기' 창 묶음: 아래 탭에 없는 메뉴(진학 상담·교사용 분석·선생님 ZONE·그 밖)
  const zoneGo = mode => () => openZone(mode);
  const openExamStudent = staffToolAccess && staffWorkspaceEnabled ? (id, view = "grades", exam) => {
    const sid = String(id || "");
    if (!["grades", "consultation"].includes(view) || !roster?.[sid] || sid[0] !== String(grade)
      || (headScope !== null && sid[0] !== headScope)) return showToast("현재 학년 명단에서 학생을 확인해 주세요.", "error");
    changeStudentWorkspaceView(view, { sid, exam: exam && String(exam.sid) === sid ? { ...exam, sid } : null });
  } : undefined;
  const canOpenRecord = sid => !!(loggedInTeacher && loggedInTeacher.homeroomClass
    && normalizedTeacherRole(loggedInTeacher) === "homeroom"
    && teacherRoleGrade(loggedInTeacher) === String(grade) && String(sid)[0] === String(grade)
    && String(roster?.[sid]?.class) === String(loggedInTeacher.homeroomClass));
  const openStudentRecord = sid => canOpenRecord(sid) && openZone("records", {recordTab:"homeroom", recordSid:String(sid)});
  const openStudentGradeTab = tab => {
    if (switchSection("grades") === false) return;
    setStudentGradeTabHint(tab);
    setGradeTabRequest(current => ({ tab, nonce: current.nonce + 1, preset: "" }));
  };
  const mobileMoreSections = [
    // 학생은 본인의 성적 화면 안에서 이동한다. 교직원용 학생 작업 탭과 중복해서 표시하지 않는다.
    { title: "진학 상담", items: staffWorkspaceEnabled
      ? paletteMenus.filter(item => item.key.startsWith("view-")).map(item => ({ key: item.key, label: item.label, run: item.run }))
      : loggedInStudent ? STUDENT_WORKSPACE_VIEWS.filter(([tab]) => ["admission", "consultation", "susiNaviBeta"].includes(tab))
        .map(([tab, label]) => ({ key: `st-${tab}`, label, run: () => openStudentGradeTab(tab) })) : [] },
    { title: "교사용 분석", items: paletteMenus.filter(item => item.key.startsWith("tool-")).map(item => ({ key: item.key, label: item.label, run: item.run })) },
    ...(canSeeTeacherZone ? [{ title: "선생님 ZONE", grid: true, items: [
      { key: "z-home", label: getUiMode()==="light-new" ? "업무 보드" : "ZONE 홈", run: zoneGo("home") },
      { key: "z-grades", label: "성적 산출", run: zoneGo("grades") },
      { key: "z-notice", label: "공지·자료", run: zoneGo("notice") },
      ...zoneMenus.filter(item=>item.key==="z-contacts"),
      ...(loggedInAdmin || loggedInDepartment || (loggedInTeacher && ["1", "2"].includes(teacherRoleGrade(loggedInTeacher)) && ["gradeHead", "homeroom"].includes(normalizedTeacherRole(loggedInTeacher))) ? [{ key: "z-placement", label: "반편성 · 분리희망", run: zoneGo("placement") }] : []),
      ...zoneMenus.filter(item=>["z-records","z-rec-volunteer","z-rec-project","z-rec-club","z-rec-check","z-handover","z-stamps"].includes(item.key)),
    ] }] : []),
    { title: "그 밖", items: paletteMenus.filter(item => ["minimum", "notices", "calendar", "links", "feedback"].includes(item.key)).map(item => ({ key: item.key, label: item.label, run: item.run }))
      .concat(loggedInAdmin ? [{ key: "admin", label: "관리자", badge: "PC 권장", run: () => switchSection("admin") }] : []) },
  ];
  // 시안 3 경로 표시: 홈 › 큰 메뉴 › (선생님 ZONE 업무 | 선생님 도구 | 학생 작업 탭 · 학생)
  const SECTION_LABELS = { grades: "성적 · 진학", timetable: "시간표", teacherZone: "선생님 ZONE", minimumAchievement: "최소성취수준", admin: "관리자" };
  const trailStudent = selectedStudentSid ? (roster?.[selectedStudentSid]?.name ? `${roster[selectedStudentSid].name} (${selectedStudentSid})` : String(selectedStudentSid)) : "";
  const pageTrailItems = [
    { key: "home", label: "홈", onClick: () => switchSection("home") },
    ...(SECTION_LABELS[activeSection] ? [{ key: activeSection, label: SECTION_LABELS[activeSection], onClick: activeSection === "teacherZone" ? () => setTeacherZoneRequest({ mode: "home", at: Date.now() }) : () => switchSection(activeSection) }] : []),
    ...(activeSection === "teacherZone" && teacherZoneMode && teacherZoneMode !== "home" ? [{ key: "tz", label: TEACHER_ZONE_MODE_LABELS[teacherZoneMode] || teacherZoneMode }] : []),
    ...(activeSection === "grades" && teacherTool ? [{ key: "tool", label: teacherTools.find(tool => tool.key === teacherTool)?.label || "선생님 도구" }] : []),
    ...(activeSection === "grades" && !teacherTool && staffWorkspaceEnabled && trailStudent ? [{ key: "student", label: trailStudent, onClick: () => changeStudentWorkspaceView("grades") }, { key: "view", label: (STUDENT_WORKSPACE_VIEWS.find(([view]) => view === shownWorkspaceView) || [, "성적 리포트"])[1] }] : []),
  ];
  const staffViewer = loggedInTeacher || (loggedInDepartment ? {...loggedInDepartment, accountType:"department"} : null);
  const renderGradeStart = isNewUi() && staffWorkspaceEnabled && activeSection === "grades" && !teacherTool
    && (!studentWorkspaceView || ["grades", "admission"].includes(studentWorkspaceView))
    ? report => <WorkspaceEmptyState allRosters={workspaceRosters} tools={teacherTools} onOpenTool={openTeacherTool}
        onOpenView={changeStudentWorkspaceView} pendingView={studentWorkspaceView} grade={grade} report={report}
        homeroom={staffHomeClass ? {grade:teacherRoleGrade(loggedInTeacher) || grade, cls:staffHomeClass} : null}
        onSelect={sid => { setClassLookup(null); updateSelectedStudentSid(String(sid)); }} />
    : null;
  const dashboardProps = {
    schoolDay: {
      setHomeSlot, recentWork, pinOwner:overlayUserKey, actions:paletteMenus.filter(item => staffWorkspaceEnabled || !item.key.startsWith("view-")),
      grade, tables:canViewStudentTimetableTools ? timetables : {}, names:abbrevMap,
      room:loggedInTeacher?.homeroomClass, canSearch:staffWorkspaceEnabled,
      openClass: room => switchSection("timetable", room),
      notices:(db.staffNotices || []).filter(item=>staffNoticeAudience(item,staffViewer)).sort((a,b)=>String(b.createdAt || "").localeCompare(String(a.createdAt || ""))),
    },
    semester,
    academicCalendar: db.academicCalendar,
    kind: loggedInStudent && !staffWorkspaceEnabled && !loggedInMonitor ? "student" : "staff",
    name: loggedInStudent?.name || "",
    roleLabel: loggedInAdmin ? "관리자 계정으로 접속 중"
      : loggedInTeacher ? `${loggedInTeacher.name || loggedInTeacher.id} 선생님${loggedInTeacher.homeroomClass ? ` · ${loggedInTeacher.homeroomClass}반 담임` : ""}`
      : loggedInDepartment ? `${loggedInDepartment.name || loggedInDepartment.id} 부서 계정`
      : loggedInMonitor ? "모니터 계정"
      : loggedInStudent ? `${loggedInStudent.class ? `${loggedInStudent.class}반 ${loggedInStudent.number || ""}번 · ` : ""}학번 ${loggedInStudent.id}`
      : "",
    lesson: dashboardStudentTimetable ? { grid: dashboardStudentTimetable.grid, hasTimetable: dashboardStudentTimetable.hasTimetable, slot: dashboardLessonSlot } : null,
    openStudent: dashboardOpenStudent,
    onNavigate: dashboardNavigate,
    onOpenStudentView: view => (staffWorkspaceEnabled ? changeStudentWorkspaceView(view) : switchSection(view === "timetable" ? "timetable" : "grades")),
    // 생기부 마감 띠(교직원만): 누르면 선생님 ZONE › 생기부 작성
    onOpenRecords: canSeeTeacherZone ? zoneGo("records") : null,
    // 정기시험 기간에 바로가기 맨 앞에 묶어 보여 줄 성적 메뉴(교직원만).
    examZone: canSeeTeacherZone ? [
      { key: "calc", title: "성적 산출", text: "선생님 ZONE", icon: <FileSpreadsheet size={20} />, onClick: openGradeCalc },
      ...(canOpenClassGrades ? [{ key: "classGrades", title: classGradesLabel, text: "성적 · 진학", icon: <BarChart3 size={20} />, onClick: () => openTeacherTool("classGrades") }] : []),
      ...(canSeeMinimum ? [{ key: "minimum", title: "최소성취수준", text: "최성보 대상 · 출결", icon: <ShieldCheck size={20} />, onClick: () => switchSection("minimumAchievement") }] : []),
      { key: "report", title: "성적 리포트", text: "성적 · 진학", icon: <FileText size={20} />, onClick: () => switchSection("grades") },
    ] : [],
    shortcuts: [
      { key: "grades", tone: "blue", title: "성적 · 진학", text: "성적 리포트, 대학 탐색, 관심대학·상담, 수시 NAVI 분석", chips: ["성적 리포트", "대학 탐색", "수시 NAVI"], icon: <BookOpen size={22} />, onClick: () => switchSection("grades") },
      (canOpenClassGrades && (loggedInAdmin || staffHomeClass || headsGrade(loggedInTeacher, grade)))
        ? { key: "classGrades", tone: "sky", title: "반별 성적", chips: ["누적 내신", "분포", "반 비교"], text: loggedInAdmin || !staffHomeClass ? "학기별 내신과 학년 순위, 반별 평균 비교" : `${staffHomeClass}반 누적 내신·분포·학기별 변화와 반 비교`, icon: <BarChart3 size={22} />, onClick: () => openTeacherTool("classGrades") }
        : { key: "gradeLookup", tone: "sky", title: "성적 확인", chips: ["내신", "모의고사"], text: loggedInStudent ? "내 내신·모의고사 성적 리포트" : "학생 내신·모의고사 성적 리포트를 바로 열기", icon: <BarChart3 size={22} />, onClick: () => (loggedInStudent ? switchSection("grades") : staffWorkspaceEnabled ? changeStudentWorkspaceView("grades") : switchSection("grades")) },
      { key: "timetable", tone: "teal", title: "시간표", text: "학생별 · 학급별 · 이동수업반별 시간표와 학급 공지", chips: ["학생별", "학급별", "이동수업"], icon: <Calendar size={22} />, onClick: () => switchSection("timetable") },
      ...(canSeeTeacherZone ? [{ key: "teacherZone", tone: "purple", title: "선생님 ZONE", text: "성적 산출, 공지·수업자료, 비상연락망, 생기부 작성", chips: ["성적 산출", "공지·자료", "생기부"], icon: <Users size={22} />, onClick: () => dashboardNavigate("teacherZone") }] : []),
      ...(canSeeMinimum ? [{ key: "minimumAchievement", tone: "amber", title: "최소성취수준", text: "과목·학급별 최성보 판정과 출결 확인", chips: ["최성보 판정", "출결"], icon: <Check size={22} />, onClick: () => switchSection("minimumAchievement") }] : []),
      ...(loggedInAdmin ? [{ key: "admin", tone: "accent", title: "관리자", text: "시간표·성적 데이터, 계정·권한, 공지 관리", chips: ["데이터", "계정·권한", "학사일정"], icon: <Settings size={22} />, onClick: () => switchSection("admin") }] : []),
    ],
  };

  const renderSignup = () => <TeacherZoneGate accounts={accounts} persistAccounts={persistAccounts} showToast={showToast} db={db} grade={grade} scopeKey={scopeKey} semester={semester} attemptLogin={attemptLogin} initialMode="signup" />;

  if (!anyLoggedIn) {
    // 로그인 전 화면에도 알림(가입 신청·카카오 로그인 결과 등)을 보여 줍니다.
    const landingToast = toast && <div role="status" data-ln-toast={toast.type} className="no-print" style={{ ...styles.toast, background: toast.type === "error" ? "#b3401f" : toast.type === "success" ? "#3d5c3a" : "#2b2620" }}>{toast.msg}</div>;
    return (
      isNewUi() ? <><NewUiLanding attemptLogin={attemptLogin} showToast={showToast} renderSignup={renderSignup} />{landingToast}<InstallPrompt /></> :
      <div className="kdn-app" style={styles.app}>
        {landingToast}
        <InstallPrompt />
        <style>{globalCss}</style>
        <div style={{ display: "flex", justifyContent: "flex-end", padding: "14px 20px 0" }}><UiModeSwitch compact /></div>
        <div style={{ padding: "26px 20px 40px" }}>
          <div style={{ textAlign: "center", marginBottom: 24 }}>
            <div style={{ fontWeight: 900, fontSize: 24, letterSpacing: "-.035em" }}>{SITE_TITLE}</div>
            <div style={{ fontSize: 13, color: "#8a8578", marginTop: 6 }}>먼저 로그인해주세요. (학생 / 선생님 / 관리자 계정 모두 아래에서 로그인합니다)</div>
          </div>
          <LoginOrSignup attemptLogin={attemptLogin} showToast={showToast} renderSignup={renderSignup} />
        </div>
      </div>
    );
  }

  const showTeacherSection = !!(loggedInAdmin || loggedInTeacher || loggedInDepartment || loggedInMonitor);
  const sectionItems = [
    { key: "grades", label: "성적 · 진학" },
    { key: "timetable", label: "시간표" },
    ...(showTeacherSection ? [{ key: "teacherZone", label: "선생님 ZONE" }] : []),
    ...(canSeeMinimum ? [{ key: "minimumAchievement", label: "최소성취수준" }] : []),
    ...(loggedInAdmin ? [{ key: "admin", label: "관리자" }] : []),
  ];
  const staffDesktop = onDesktop && showTeacherSection && !loggedInStudent && isNewUi();
  const toolsInHeader = staffDesktop || getUiMode() === "light-new";
  const workNavigation = staffDesktop
    ? { items: sectionItems, current: activeSection, navigate: dashboardNavigate,
        search: staffWorkspaceEnabled ? () => fireOverlay("kd:search") : null }
    : null;

  const alertsDock = <>
      {toolsInHeader && <FabHub depth={historyMeta.depth} maxDepth={historyMeta.maxDepth} hasQuickLinks={!loggedInStudent} hasSearch={staffWorkspaceEnabled} />}
      {toolsInHeader && canSeeTeacherZone && !loggedInStudent && <span ref={setPlannerSlot} style={{ display: "contents" }} />}
      {(loggedInTeacher || loggedInDepartment) && <TeacherPersonalAlertDock
        account={loggedInTeacher || { ...loggedInDepartment, accountType: "department" }}
        notices={db.staffNotices || []}
        announcements={db.announcements || {}}
        persist={persist}
        showToast={showToast}
        offsetTop={212}
      />}
      {loggedInStudent && <StudentPersonalAlertDock sid={loggedInStudent.id} result={buildPersonalTimetable(loggedInStudent.id)} offsetTop={88} />}
  </>;
  return (
    <WorkspaceNavigation.Provider value={workNavigation}>
    <div className="kdn-app" data-kd-sec={isNewUi() ? activeSection : undefined}
      data-ln-view={getUiMode() === "light-new" && activeSection === "grades" ? teacherTool || shownWorkspaceView : undefined} style={styles.app}>
      <style>{globalCss}</style>
      {getUiMode() === "light-new" && <LightNewTransition section={activeSection} view={activeSection === "grades" ? teacherTool || shownWorkspaceView : ""} />}
      <InstallPrompt />
      {overlayUserKey && <NoticeCenter key={"notices:" + overlayUserKey} classic={!isNewUi()}>
        <SiteAnnouncementModal announcements={db.siteAnnouncements || []} viewer={loggedInAdmin?{...loggedInAdmin,role:"admin"}:loggedInTeacher?{...loggedInTeacher,role:"teacher"}:loggedInDepartment?{...loggedInDepartment,role:"department"}:loggedInMonitor?{...loggedInMonitor,role:"monitor"}:loggedInStudent?{...loggedInStudent,role:"student"}:null} />
        {isNewUi() && <>
          <PatchNotesPopup userKey={overlayUserKey} audience={loggedInStudent ? "student" : "staff"} />
          {canSeeTeacherZone && !loggedInStudent && !loggedInAdmin && canUseMockAnalysis && gdb?.mockData && <MockUploadPopup mockData={gdb.mockData} userKey={overlayUserKey}
            onOpen={latest => { const year = WORK_YEAR; const g = latest.entryYear ? String(year - latest.entryYear + 1) : ""; if (["1", "2", "3"].includes(g)) setGrade(g); setTeacherZoneRequest({ mode: "mock", at: Date.now() }); switchSection("teacherZone"); }} />}
          {!loggedInStudent && (() => { const noticeGrades = placementGradesOf; return noticeGrades.length > 0 && <Suspense fallback={null}><PlacementNotice userKey={overlayUserKey} grades={noticeGrades} onOpen={g => { setTeacherZoneRequest({ mode: "placement", placementGrade: g, at: Date.now() }); switchSection("teacherZone"); }} /></Suspense>; })()}
          {loggedInTeacher && <Suspense fallback={null}><PreventNotice userKey={overlayUserKey} teacherName={loggedInTeacher.name || ""} homeroom={loggedInTeacher.homeroomClass && teacherRoleGrade(loggedInTeacher) ? `${teacherRoleGrade(loggedInTeacher)}-${Number(loggedInTeacher.homeroomClass)}` : ""} canOpen={canSeeMinimum} onOpen={() => switchSection("minimumAchievement")} /></Suspense>}
          {canSeeTeacherZone && !loggedInStudent && <PlannerReminders key={overlayUserKey} homeSlot={homeSlot} headerSlot={plannerSlot} owner={plannerOwnerOf({ loggedInTeacher, loggedInDepartment, loggedInMonitor, loggedInAdmin })} onOpen={date => { setTeacherZoneRequest({ mode: "planner", plannerDate: typeof date === "string" ? date : "", at: Date.now() }); switchSection("teacherZone"); }} />}
          {canSeeTeacherZone && !loggedInStudent && <GradeCheckPopup calendar={db.academicCalendar} workspaces={db.teacherGradeWorkspaces} teacher={loggedInTeacher || viewedTeacher} isAdmin={!!loggedInAdmin} semester={semester} userKey={overlayUserKey}
            homeroomClass={staffHomeClass && canUseFeature("classGrades") ? staffHomeClass : ""} homeroomGrade={staffHomeClass ? (teacherRoleGrade(loggedInTeacher) || grade) : ""}
            onOpenClassExam={() => { const g = teacherRoleGrade(loggedInTeacher); if (g) setGrade(String(g)); openTeacherTool("classGrades", "examAll"); }}
            onOpen={(step, id, toGrade) => { if (openZone("grades", { step, id }) && toGrade) setGrade(String(toGrade)); }} />}
        </>}
      </NoticeCenter>}
      {isNewUi() ? <>
        {!toolsInHeader && <FabHub depth={historyMeta.depth} maxDepth={historyMeta.maxDepth} hasQuickLinks={!loggedInStudent} hasSearch={staffWorkspaceEnabled} />}
        {overlayUserKey && !toolsInHeader && <SideRails owner={canSeeTeacherZone && !loggedInStudent ? plannerOwnerOf({ loggedInTeacher, loggedInDepartment, loggedInMonitor, loggedInAdmin }) : ""} calendar={db.academicCalendar}
          canSearch={staffWorkspaceEnabled}
          onOpenPlanner={canSeeTeacherZone ? () => { setTeacherZoneRequest({ mode: "planner", at: Date.now() }); switchSection("teacherZone"); } : undefined} />}
        {overlayUserKey && <MobileTabBar items={[
          { key: "home", label: "홈", icon: <HomeIcon size={21} />, active: section === "home" && !mobileMoreOpen, onClick: () => switchSection("home") },
          ...(loggedInStudent && !staffWorkspaceEnabled ? [
            { key: "timetable", label: "시간표", icon: <ClockIcon size={21} />, active: section === "timetable" && !mobileMoreOpen, onClick: () => switchSection("timetable") },
            { key: "grades", label: "내 성적", icon: <BarChart3 size={21} />, active: section === "grades" && studentGradeTabHint === "grades" && !mobileMoreOpen, onClick: () => openStudentGradeTab("grades") },
            { key: "admission", label: "진학", icon: <GraduationCap size={21} />, active: section === "grades" && studentGradeTabHint !== "grades" && !mobileMoreOpen, onClick: () => openStudentGradeTab("admission") },
          ] : [
            { key: "grades", label: "학생", icon: <UserIcon size={21} />, active: section === "grades" && !mobileMoreOpen, onClick: () => switchSection("grades") },
            { key: "timetable", label: "시간표", icon: <ClockIcon size={21} />, active: section === "timetable" && !mobileMoreOpen, onClick: () => switchSection("timetable") },
            ...(canSeeTeacherZone ? [{ key: "planner", label: "내 일정", icon: <CalendarDays size={21} />, active: section === "teacherZone" && teacherZoneMode === "planner" && !mobileMoreOpen, onClick: () => { setTeacherZoneRequest({ mode: "planner", at: Date.now() }); switchSection("teacherZone"); } }] : []),
          ]),
          { key: "more", label: "더보기", icon: <MoreHorizontal size={21} />, active: mobileMoreOpen || (!["home", "grades", "timetable"].includes(section) && !(section === "teacherZone" && teacherZoneMode === "planner")), onClick: () => setMobileMoreOpen(true) },
        ]} />}
        {overlayUserKey && <MobileMoreSheet open={mobileMoreOpen} onClose={() => setMobileMoreOpen(false)}
          profile={{ name: loggedInStudent?.name || loggedInTeacher?.name || loggedInDepartment?.name || (loggedInAdmin ? "관리자" : "") || "사용자", role: dashboardProps.roleLabel || "" }}
          sections={mobileMoreSections}
          footer={[{ key: "logout", label: impersonation ? "관리자 화면으로 돌아가기" : "로그아웃", danger: !impersonation, run: impersonation ? returnToAdmin : globalLogout }]} />}
        {staffWorkspaceEnabled && <CommandPalette students={paletteStudents} menus={paletteMenus} recentSids={readRecentStudents()} onClearRecent={() => forgetRecentStudents()} onPickStudent={(sid, view = "grades") => { updateSelectedStudentSid(sid); changeStudentWorkspaceView(view); }}
          parseTodo={canSeeTeacherZone ? parseQuickTodo : undefined} onQuickTodo={canSeeTeacherZone ? draft => { setTeacherZoneRequest({ mode: "planner", draft, at: Date.now() }); switchSection("teacherZone"); } : undefined} />}
        <AcademicCalendarModal calendar={db.academicCalendar || {}} userKey={overlayUserKey} canEditSchool={!!loggedInAdmin} onOpenSchoolEditor={() => switchSection("admin")} />
      </> : <AppHistoryEdgeControls depth={historyMeta.depth} maxDepth={historyMeta.maxDepth} />}
      {!loggedInStudent && <QuickLinksDock key={overlayUserKey} homeSlot={homeSlot} isAdmin={!!loggedInAdmin} showToast={showToast} userKey={loggedInAdmin ? `admin_${loggedInAdmin.id || "admin"}` : loggedInTeacher ? `teacher_${loggedInTeacher.id}` : loggedInDepartment ? `dept_${loggedInDepartment.id}` : loggedInMonitor ? `monitor_${loggedInMonitor.id}` : "shared"} />}
      {impersonation && <ImpersonationBar kind={impersonation.kind} account={impersonatedAccount} adminId={impersonation.admin?.id} accounts={availableAccounts} onPick={viewAsAccount} onReturn={returnToAdmin} />}
      <MegaNav items={sectionItems} alertsDock={toolsInHeader ? alertsDock : null} accountSwitcher={loggedInAdmin ? <AccountSwitcher accounts={availableAccounts} onPick={viewAsAccount} /> : null} semester={semester} primaryAction={staffWorkspaceEnabled ? { label: "학생 검색", onClick: () => dashboardNavigate("grades", { focusSearch: true }) } : null} active={activeSection} onSwitch={dashboardNavigate} onLogout={impersonation ? returnToAdmin : globalLogout} onEditProfile={loggedInTeacher ? () => setShowMyProfile(true) : null} showAdmin={!!loggedInAdmin} showTeacherZone={showTeacherSection} showMinimumAchievement={canSeeMinimum} />
      {showMyProfile && loggedInTeacher && <div className="no-print" style={styles.profileOverlay}><div style={styles.profileModal}><TeacherProfileEditor teacher={loggedInTeacher} db={db} grade={grade} scopeKey={scopeKey} accounts={accounts} persistAccounts={persistAccounts} showToast={showToast} onDone={(updated)=>{if(updated)setLoggedInTeacher(updated);setShowMyProfile(false)}} /></div></div>}
      {WORK_YEAR>=2027 && loggedInStudent && !staffWorkspaceEnabled && !impersonation && (activeSection==="home" || activeSection==="timetable") &&
        <Suspense fallback={null}><StudentProjects key={loggedInStudent.id} sid={loggedInStudent.id}/></Suspense>}
      {isNewUi() && activeSection !== "home" && <PageTrail items={pageTrailItems} />}
      {staffWorkspaceEnabled && activeSection !== "home" && activeSection !== "admin" && activeSection !== "teacherZone" && activeSection !== "minimumAchievement" && <StaffStudentWorkspaceBar
        allRosters={workspaceRosters}
        allowedGrades={workspaceAllowedGrades}
        grade={grade}
        onGradeChange={next => {
          if (activeSection === "grades" && String(grade) !== String(next)) {
            setClassLookup(null);
            updateSelectedStudentQuery("");
          }
          setGrade(next);
        }}
        selectedSid={selectedStudentSid}
        query={selectedStudentQuery}
        onQueryChange={value => { if (teacherTool !== "classGrades") setClassLookup(null); updateSelectedStudentQuery(value); }}
        onSelect={sid => { if (teacherTool !== "classGrades") setClassLookup(null); updateSelectedStudentSid(sid); }}
        onClassSearch={teacherTool === "classGrades" && activeSection === "grades" ? searchClass : undefined}
        activeView={shownWorkspaceView}
        onViewChange={changeStudentWorkspaceView}
        openTabs={studentWorkspaceTabs}
        onCloseTab={closeStudentWorkspaceTab}
        teacherTools={teacherTools}
        activeTool={activeSection === "grades" ? teacherTool : ""}
        onTool={openTeacherTool}
        hideViewTabs={activeSection === "timetable"}
      />}
      {staffWorkspaceEnabled && activeSection !== "home" && activeSection !== "admin" && activeSection !== "teacherZone" && activeSection !== "minimumAchievement" && <div className="ln-grades-root" style={{ display: activeSection === "grades" ? "block" : "none" }}>
        <DeferredPanel label="성적·진학">{!gdb ? gradeWait : <GradesSection
          loggedInAdmin={loggedInAdmin} loggedInTeacher={loggedInTeacher || (loggedInDepartment ? { ...loggedInDepartment, accountType: "department" } : null)} loggedInStudent={loggedInStudent}
          roster={roster} accounts={accounts} showToast={showToast} onLogout={globalLogout}
          gdb={gdb} examWorkspaces={db.teacherGradeWorkspaces} currentGrade={grade} teacherGradeAccess={staffGradeAccessList}
          renderGradeStart={renderGradeStart}
          reportScope={scopeKey}
          selectedStudentSid={selectedStudentSid}
          onSelectedStudentSidChange={updateSelectedStudentSid}
          selectedStudentQuery={selectedStudentQuery}
          onSelectedStudentQueryChange={updateSelectedStudentQuery}
          requestedStudentView={studentWorkspaceView}
          requestedStudentViewNonce={workspaceViewNonce}
          requestedGradeTab={teacherTool ? gradeTabRequest.tab : ""}
          requestedGradeTabNonce={gradeTabRequest.nonce}
          requestedGradePreset={gradeTabRequest.preset}
          onWorkspaceViewChange={syncStudentWorkspaceView}
          examContext={staffToolAccess && linkedExam?.sid === selectedStudentSid ? linkedExam : null}
          canOpenRecord={canOpenRecord} onOpenRecord={openStudentRecord}
          viewMemory={classViews.staff} onStudentTabChange={syncClassTool}
          classQuery={classLookup?.owner === classViews && classLookup.grade === String(grade) ? classLookup.query : ""}
          clearClassQuery={() => { setClassLookup(null); updateSelectedStudentQuery(""); }}
          onGradeChange={setGrade}
          enrolledSubjectsByStudent={enrolledSubjectsByStudent}
          persistGrades={persistGrades} onOpenAdminData={openAdminData}
        />}</DeferredPanel>
      </div>}
      {activeSection === "home" ? (
        <>
          {toolsInHeader && canSeeTeacherZone && !loggedInStudent && !loggedInMonitor &&
            <WorkRail label="홈 바로가기" groups={[
              { label: "오늘의 학교", items: [
                { key: "home", label: "홈", active: true, icon: <HomeIcon size={18} />, onClick: () => switchSection("home") },
                { key: "planner", label: "내 일정", icon: <CalendarDays size={18} />, onClick: zoneGo("planner") },
                { key: "timetable", label: "시간표", icon: <ClockIcon size={18} />, onClick: () => switchSection("timetable") },
              ] },
              { label: "성적·진학", items: [
                { key: "grades", label: "성적 리포트", icon: <FileText size={18} />, onClick: () => dashboardProps.onOpenStudentView("grades") },
                ...STUDENT_WORKSPACE_VIEWS.filter(([key]) => staffWorkspaceEnabled && COUNSEL_VIEWS.includes(key)).map(([key, label]) => {
                  const Icon = TOOL_LOOK[key]?.[1] || Compass;
                  return { key, label, icon: <Icon size={18} />, onClick: () => changeStudentWorkspaceView(key) };
                }),
              ] },
              { label: "선생님 ZONE", items: zoneMenus.filter(item => ["z-grades", "z-stamps", "z-records", "z-rec-volunteer", "z-handover"].includes(item.key)).map(item => {
                const Icon = { "z-grades": FileSpreadsheet, "z-stamps": ClipboardList, "z-records": BookOpen, "z-rec-volunteer": CheckCheck, "z-handover": ArrowLeftRight }[item.key];
                return { key: item.key, label: item.label, icon: <Icon size={18} />, onClick: item.run };
              }) },
            ]} />}
          <NewUiDashboard {...dashboardProps} desktopHome={staffDesktop} />
        </>
      ) : activeSection === "admin" ? (
        <AdminConsole viewMemory={classViews.admin} staffGuard={staffGuard} gradeWait={gradeWait} openRequest={adminRequest} onOpened={() => setAdminRequest("")}
          onViewAs={viewAsAccount}
          db={db} persist={persist} showToast={showToast} grade={grade} setGrade={setGrade} semester={semester} setSemester={setSemester}
          scopeKey={scopeKey} roster={roster} enrollments={enrollments} timetables={timetables} abbrevMap={abbrevMap} persistAbbrev={persistAbbrev}
          accounts={accounts} persistAccounts={persistAccounts} build={buildPersonalTimetable} loggedInAdmin={loggedInAdmin}
          gdb={gdb} persistGrades={persistGrades}
        />
      ) : activeSection === "teacherZone" ? (
        <WorkSummary.Provider value={recentWork}><TeacherZoneWorkspace onOpenStudent={openExamStudent} gradeWait={gradeWait} enrolledSubjectsByStudent={enrolledSubjectsByStudent}
          recordPlannerSlot={!toolsInHeader && getUiMode() === "dark" ? setPlannerSlot : undefined}
          subjectNames={abbrevForSemester(abbrevMaps[String((loggedInTeacher && teacherRoleGrade(loggedInTeacher)) || grade)] || {}, semester)}
          onModeChange={setTeacherZoneMode}
          onBoard={() => setTeacherZoneRequest({ mode: "home", at: Date.now() })}
          modeRequest={teacherZoneRequest}
          gdb={gdb} onOpenAdminData={openAdminData}
          mockGradeOptions={loggedInAdmin ? GRADES : (staffGradeAccessList || []).map(String).sort()}
          canUseMock={canUseMockAnalysis}
          onEditProfile={loggedInTeacher ? () => setShowMyProfile(true) : undefined}
          onOpenMinimum={canSeeMinimum ? () => switchSection("minimumAchievement") : undefined}
          loggedInAdmin={loggedInAdmin} loggedInTeacher={loggedInTeacher} loggedInDepartment={loggedInDepartment} loggedInMonitor={loggedInMonitor}
          viewedTeacher={viewedTeacher} setViewedTeacher={setViewedTeacher}
          db={db} persist={persist} showToast={showToast} accounts={accounts} persistAccounts={persistAccounts}
          grade={grade} setGrade={setGrade} semester={semester} setSemester={setSemester} scopeKey={scopeKey}
          roster={roster} allRosters={db.roster} enrollments={enrollments}
          allowedGrades={loggedInAdmin ? GRADES : Array.from(new Set([...(staffGradeAccessList || []), ...(staffTimetableAccessList || []), grade]))}
          onUpdateTeacher={(teacher) => { if (loggedInTeacher) setLoggedInTeacher(teacher); else setViewedTeacher(teacher); }}
          onTeacherLogout={() => { if (loggedInTeacher) { setLoggedInTeacher(null); setViewedTeacher(null); saveSession({ teacherId: null }); } else if (viewedTeacher) setViewedTeacher(null); }}
          onMonitorLogout={() => { setLoggedInMonitor(null); saveSession({ monitorId: null }); }}
        /></WorkSummary.Provider>
      ) : activeSection === "minimumAchievement" ? (
        canSeeMinimum && <div className="kdr-page" style={styles.body}>
          <DeferredPanel label="최소성취수준"><MinimumAchievement
            weeklyOf={weeklyForPrevention}
            db={db} persist={persist} showToast={showToast} grade={grade} roster={roster} allRosters={db.roster} accounts={accounts}
            actor={loggedInTeacher || loggedInDepartment || loggedInMonitor || loggedInAdmin}
            accessRole={loggedInAdmin ? "admin" : loggedInDepartment ? "department" : loggedInMonitor ? "monitor" : (loggedInTeacher && normalizedTeacherRole(loggedInTeacher) === "gradeHead") ? "gradeHead" : "teacher"}
            homeroomClass={loggedInTeacher?.homeroomClass || ""}
            setGrade={setGrade}
            onOpenGradeCalc={openGradeCalc}
            allowedGrades={(loggedInAdmin || loggedInDepartment || loggedInMonitor) ? GRADES : (["homeroom", "gradeHead"].includes(normalizedTeacherRole(loggedInTeacher || {})) || !staffGradeAccessList.length ? [teacherRoleGrade(loggedInTeacher || {})] : staffGradeAccessList)}
          /></DeferredPanel>
        </div>
      ) : activeSection === "grades" ? (
        staffWorkspaceEnabled ? null : <DeferredPanel label="성적·진학">{!gdb ? gradeWait : <GradesSection
          loggedInAdmin={loggedInAdmin} loggedInTeacher={loggedInTeacher || (loggedInDepartment ? { ...loggedInDepartment, accountType: "department" } : null)} loggedInStudent={loggedInStudent}
          roster={roster} accounts={accounts} showToast={showToast} onLogout={globalLogout}
          gdb={gdb} examWorkspaces={db.teacherGradeWorkspaces} currentGrade={grade} teacherGradeAccess={staffGradeAccessList}
          selectedStudentSid={undefined}
          onSelectedStudentSidChange={undefined}
          selectedStudentQuery={undefined}
          onSelectedStudentQueryChange={undefined}
          onStudentTabChange={loggedInStudent ? setStudentGradeTabHint : undefined}
          requestedStudentView={studentWorkspaceView}
          requestedStudentViewNonce={workspaceViewNonce}
          requestedGradeTab={gradeTabRequest.tab}
          requestedGradeTabNonce={gradeTabRequest.nonce}
          requestedGradePreset={gradeTabRequest.preset}
          enrolledSubjectsByStudent={enrolledSubjectsByStudent}
          persistGrades={persistGrades}
        />}</DeferredPanel>
      ) : (loggedInStudent && !loggedInAdmin && !loggedInTeacher && !loggedInDepartment && !loggedInMonitor && !classAuthed) ? (
        <div style={styles.body} className="ln-own-schedule">
          <h1 style={styles.h1}>{loggedInStudent.name} 학생 시간표</h1>
          <StudentOwnTimetable student={loggedInStudent} build={buildPersonalTimetable} grade={grade} setGrade={setGrade} />
        </div>
      ) : (
        <>
          <TopBar
            tab={tab} setTab={nextTab => { pushAppRoute({ section: "timetable", tab: nextTab }); setTab(nextTab); }} grade={grade} setGrade={setGrade}
            semester={semester} setSemester={setSemester} meta={db.meta[scopeKey]}
            canViewStudentTools={canViewStudentTimetableTools} teacherWeek={Boolean(teacherWeekOwner && canViewStudentTimetableTools)}
            allowedGrades={(loggedInTeacher || loggedInDepartment) ? staffTimetableAccessList : null}
            compact={staffWorkspaceEnabled}
          />
          <div style={styles.body} className="ln-tt-body">
            {tab === "teacherWeek" && <style>{CLASS_WEEK_PRINT}</style>}
            {tab === "student" && (canViewStudentTimetableTools
              ? <StudentView
                  key={scopeKey}
                  roster={roster}
                  build={buildPersonalTimetable}
                  hasAnyData={hasAnyData}
                  selectedSid={staffWorkspaceEnabled ? selectedStudentSid : undefined}
                  onSelectedSidChange={staffWorkspaceEnabled ? updateSelectedStudentSid : undefined}
                  homeClass={loggedInTeacher?.homeroomClass || ""}
                  searchInHeader={staffDesktop && staffWorkspaceEnabled}
                  sharedQuery={staffWorkspaceEnabled ? selectedStudentQuery : undefined}
                  onSharedQueryChange={staffWorkspaceEnabled ? updateSelectedStudentQuery : undefined}
                />
              : <div style={styles.warnBanner}><AlertTriangle size={14} /> {grade}학년 학생 시간표 조회 권한이 없습니다.</div>)}
            {tab === "teacherWeek" && (teacherWeekOwner && canViewStudentTimetableTools
              ? <LnTeacherWeek key={scopeKey+":"+teacherWeekOwner} tables={timetables} grade={grade}
                  others={teacherTimetableAccessList.filter(g=>g!==String(grade)).map(g=>({ grade:g, tables:db.timetables[g+"-"+semester] || {}, names:abbrevForSemester(abbrevMaps[g] || {}, semester) }))}
                  semester={semester} names={abbrevMap} owner={teacherWeekOwner} plannerOwner={canSeeTeacherZone && !loggedInStudent ? plannerOwnerOf({loggedInTeacher,loggedInDepartment,loggedInMonitor,loggedInAdmin}) : ""} onPlanner={canSeeTeacherZone ? zoneGo("planner") : null}/>
              : <div style={styles.warnBanner}>이 학년의 교사 시간표를 조회할 수 없습니다.</div>)}
            {tab === "classPrint" && (canViewStudentTimetableTools
              ? <ClassPrintView initialRoom={homeClass?.scopeKey === scopeKey ? homeClass.room : null} grade={grade} semester={semester} tables={timetables} names={abbrevMap} key={scopeKey} selectedSid={staffWorkspaceEnabled ? selectedStudentSid : undefined} onSelectStudent={staffWorkspaceEnabled ? updateSelectedStudentSid : undefined} onClearStudent={staffWorkspaceEnabled ? () => updateSelectedStudentQuery("") : undefined} roster={roster} build={buildPersonalTimetable} hasAnyData={hasAnyData} onLogout={(loggedInAdmin || loggedInTeacher || loggedInDepartment || loggedInMonitor) ? null : () => { setClassAuthed(false); saveSession({ classViewId: null }); }} />
              : <div style={styles.warnBanner}><AlertTriangle size={14} /> {grade}학년 학생 시간표 조회 권한이 없습니다.</div>)}
            {tab === "subjectGroup" && (canViewStudentTimetableTools
              ? <SubjectGroupView key={scopeKey} roster={roster} enrollments={enrollments} hasAnyData={hasAnyData} announcements={announcements} />
              : <div style={styles.warnBanner}><AlertTriangle size={14} /> {grade}학년 학생 시간표 조회 권한이 없습니다.</div>)}
            {tab === "teacherZone" && (
              (loggedInTeacher || loggedInMonitor || viewedTeacher)
                ? (loggedInMonitor
                    ? <MonitorZoneView monitor={loggedInMonitor} db={db} persist={persist} showToast={showToast} scopeKey={scopeKey} onLogout={() => { setLoggedInMonitor(null); saveSession({ monitorId: null }); }} />
                    : <TeacherZoneView key={`${scopeKey}-${(loggedInTeacher || viewedTeacher)?.id || "teacher"}`} teacher={loggedInTeacher || viewedTeacher} db={db} persist={persist} showToast={showToast} scopeKey={scopeKey} grade={grade} roster={roster} enrollments={enrollments} accounts={accounts} persistAccounts={persistAccounts} onUpdateTeacher={(t) => { if (loggedInTeacher) setLoggedInTeacher(t); else setViewedTeacher(t); }} viewingAsAdmin={!!viewedTeacher && !loggedInTeacher} onLogout={() => { if (loggedInTeacher) { setLoggedInTeacher(null); setViewedTeacher(null); saveSession({ teacherId: null }); } else if (viewedTeacher) setViewedTeacher(null); }} />)
                : loggedInAdmin
                  ? <AdminTeacherPicker accounts={accounts} onSelect={(t) => setViewedTeacher(t)} />
                  : <TeacherZoneGate accounts={accounts} persistAccounts={persistAccounts} showToast={showToast} db={db} grade={grade} scopeKey={scopeKey} semester={semester} attemptLogin={attemptLogin} onOk={() => {}} />
            )}
          </div>
        </>
      )}
      {!toolsInHeader && alertsDock}
      <FeedbackLauncher
        feedback={db.feedback || []}
        persist={persist}
        showToast={showToast}
        reporter={feedbackReporter}
        context={{ section: activeSection, tab, grade, semester }}
      />
      {toast && <div role="status" data-ln-toast={toast.type} style={{ ...styles.toast, background: toast.type === "error" ? "#b3401f" : toast.type === "success" ? "#3d5c3a" : "#2b2620", display: "flex", alignItems: "center", gap: 12 }}><span>{toast.msg}</span>{toast.action && <button type="button" data-kdn-bare onClick={() => { setToast(null); toast.action.onClick?.(); }} style={{ border: 0, background: "transparent", color: "#fdba74", font: "inherit", fontWeight: 800, cursor: "pointer", minHeight: 32, padding: "0 4px" }}>{toast.action.label}</button>}</div>}
    </div>
    </WorkspaceNavigation.Provider>
  );
}

function ClassMultiSelect({ value, onChange, classOptions, light, suffix = "반" }) {
  const selected = new Set((value || "").split(",").map(s => s.trim()).filter(item => item && item !== "전체"));
  const toggle = (c) => {
    const s = new Set(selected);
    if (s.has(c)) s.delete(c); else s.add(c);
    onChange(Array.from(s).sort((a, b) => (isNaN(a) || isNaN(b)) ? a.localeCompare(b) : a - b).join(","));
  };
  if (!classOptions.length) return <div style={{ fontSize: 11.5, color: "#a39d8c" }}>선택 가능한 항목이 없습니다.</div>;
  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
      {classOptions.map(c => (
        <button
          key={c} type="button" aria-pressed={selected.has(c)} onClick={() => toggle(c)}
          style={{
            border: `1px solid ${COLORS.line}`, borderRadius: 14, padding: light ? "5px 10px" : "3px 8px",
            fontSize: light ? 12 : 11, fontWeight: 700, cursor: "pointer",
            background: selected.has(c) ? COLORS.accent : "#fff", color: selected.has(c) ? "#fff" : "#8a8578",
          }}
        >{c}{suffix}</button>
      ))}
    </div>
  );
}

// 담당 과목 편집: 1학기·2학기 과목 목록을 골라 볼 수 있습니다. 담당 과목은 과목명으로만 연결되므로
// 2학기 과목도 그대로 공지·성적 산출 대상에 쓰입니다. 2학기 시간표가 아직 없으면 과목명을 직접 입력합니다.
const SEMESTER_OPTIONS = [["sem1", "1학기"], ["sem2", "2학기"]];
function SubjectSectionTitle({ note }) {
  return <div className="kd-subj-title"><b><BookOpen size={15} /> 담당 과목</b>{note && <span>{note}</span>}</div>;
}
function AssignmentsEditor({ assignments, setAssignments, db, scopeKey, semesterLabel }) {
  const [scopeGrade, scopeSemester = "sem1"] = String(scopeKey || "").split("-");
  const [semesterView, setSemesterView] = useState(scopeSemester === "sem2" ? "sem2" : "sem1");
  // 학년도 고를 수 있게(1학년 과목을 2학년 화면에서도 담당 과목으로 추가). 예전 저장값은 학년이 없어 현재 학년으로 봅니다.
  const [gradeView, setGradeView] = useState(GRADES.includes(scopeGrade) ? scopeGrade : "2");
  const gradeOf = item => String(item?.grade || scopeGrade);
  const scopeFor = (sem, g = gradeView) => `${g}-${sem}`;
  const listsFor = useMemo(() => {
    const cache = {};
    return (sem, g = gradeView) => {
      const key = `${g}-${sem}`;
      if (!cache[key]) {
        const elective = extractElectiveSubjects(db, key);
        const common = extractCommonSubjects(db, key);
        // 그 학년·학기 시간표가 아직 없으면 교육과정 편제표 과목으로 대신 보여 줍니다.
        const fallback = !elective.length && !common.length ? curriculumSubjects(g, sem) : [];
        cache[key] = {
          elective: fallback.length ? fallback.filter(item => item.kind === "elective").map(item => item.name) : elective,
          common: fallback.length ? fallback.filter(item => item.kind === "common").map(item => item.name) : common,
          classes: extractClasses(db, key),
          fromCurriculum: fallback.length > 0,
        };
      }
      return cache[key];
    };
  }, [db, gradeView]); // eslint-disable-line react-hooks/exhaustive-deps

  const addBlock = () => setAssignments([...assignments, { kind: "elective", subject: "", targets: "", semester: semesterView, grade: gradeView }]);
  const updateBlock = (i, patch) => setAssignments(assignments.map((a, j) => j === i ? { ...a, ...patch } : a));
  const removeBlock = (i) => setAssignments(assignments.filter((_, j) => j !== i));
  const semesterName = sem => sem === "sem2" ? "2학기" : "1학기";
  // 시간표 이름("미적")은 저장값으로 두고, 화면에는 편제표 정식 이름("미적분Ⅰ")을 보여줍니다.
  const officialOf = (subject, sem, g = gradeView) => officialSubjectName(subject, g, sem);
  const optionLabel = (subject, sem, g = gradeView) => { const official = officialOf(subject, sem, g); const category = subjectCategory(official); return `${official !== subject ? `${official} (시간표: ${subject})` : subject}${category !== "기타" ? ` · ${category}` : ""}`; };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
        <span style={{ fontSize: 12, color: "#6f6a5e", fontWeight: 600 }}>새 과목 목록</span>
        {GRADES.map(g => (
          <button key={g} type="button" aria-pressed={gradeView === g} onClick={() => setGradeView(g)}
            style={{ ...styles.classChip, padding: "5px 12px", fontSize: 12.5, ...(gradeView === g ? styles.classChipActive : {}) }}>{g}학년</button>
        ))}
        <span style={{ width: 1, height: 18, background: COLORS.line, margin: "0 2px" }} aria-hidden="true" />
        {SEMESTER_OPTIONS.map(([value, label]) => (
          <button key={value} type="button" aria-pressed={semesterView === value} onClick={() => setSemesterView(value)}
            style={{ ...styles.classChip, padding: "5px 12px", fontSize: 12.5, ...(semesterView === value ? styles.classChipActive : {}) }}>{label}</button>
        ))}
        {semesterLabel && <span style={{ fontSize: 11.5, color: "#a39d8c" }}>현재 화면: {semesterLabel}</span>}
      </div>
      {(() => {
        // 과목 칩: 눌러서 담당 과목으로 추가, 다시 누르면 빼기(대상 반은 아래 칸에서 고릅니다).
        const lists = listsFor(semesterView);
        const inView = item => (item.semester || semesterView) === semesterView && gradeOf(item) === gradeView;
        const picked = new Set(assignments.filter(item => item.subject && inView(item)).map(item => `${item.kind}::${item.subject}`));
        const toggle = (kind, subject) => {
          const key = `${kind}::${subject}`;
          if (picked.has(key)) setAssignments(assignments.filter(item => !(inView(item) && `${item.kind}::${item.subject}` === key)));
          else setAssignments([...assignments.filter(item => item.subject), { kind, subject, targets: "", semester: semesterView, grade: gradeView }]);
        };
        if (!lists.elective.length && !lists.common.length) return null;
        return <div className="kd-subj-pick">
          <div className="kd-subj-pick-h"><b>{gradeView}학년 {semesterName(semesterView)} 과목을 눌러 고르세요{lists.fromCurriculum ? " · 시간표가 없어 편제표 과목으로 보여요" : ""}</b><span>선택 {picked.size}개 · 다시 누르면 빠져요</span></div>
          {/* 묶음은 시간표 기준(이동수업 / 학급 고정 수업)이고, 과목마다 2022 개정 구분(공통과목·일반선택·진로선택·융합선택)을 붙입니다. */}
          {[["elective", "이동수업 과목", lists.elective], ["common", "학급 고정 수업", lists.common]].filter(([, , list]) => list.length).map(([kind, label, list]) => <div key={kind} className="kd-subj-pick-g"><small>{label}</small><div>{list.map(subject => <button key={subject} type="button" aria-pressed={picked.has(`${kind}::${subject}`)} className={picked.has(`${kind}::${subject}`) ? "is-on" : ""} onClick={() => toggle(kind, subject)} title={officialOf(subject, semesterView) !== subject ? `시간표 이름: ${subject}` : undefined}>{picked.has(`${kind}::${subject}`) ? "✓ " : ""}{officialOf(subject, semesterView)}{officialOf(subject, semesterView) !== subject && <small className="kd-subj-alias"> {subject}</small>}<small className="kd-subj-cat"> {subjectCategory(officialOf(subject, semesterView)).replace("과목", "")}</small></button>)}</div></div>)}
        </div>;
      })()}
      {assignments.some(item => item.subject) && <div style={{ fontSize: 12, color: "#6f6a5e", fontWeight: 600 }}>고른 과목의 대상 반·그룹</div>}
      {assignments.map((a, i) => {
        const sem = a.semester === "sem2" ? "sem2" : a.semester === "sem1" ? "sem1" : semesterView;
        const g = gradeOf(a);
        const lists = listsFor(sem, g);
        const hasLists = lists.elective.length > 0 || lists.common.length > 0;
        const known = (a.kind === "common" ? lists.common : lists.elective).includes(a.subject);
        const groupOptions = a.kind === "elective" && a.subject ? extractElectiveGroups(db, scopeFor(sem, g), a.subject) : [];
        return (
          <div key={i} className="kd-assignment-row" style={{ border: `1px solid ${COLORS.line}`, borderRadius: 8, padding: 10, background: "#fff" }}>
            <div style={{ display: "flex", gap: 6, alignItems: "center", marginBottom: 8 }}>
              <select aria-label="학년" value={g} onChange={e => updateBlock(i, { grade: e.target.value, subject: "", targets: "" })}
                style={{ ...styles.cellInput, border: `1px solid ${COLORS.line}`, borderRadius: 6, flex: "0 0 auto", width: 76, padding: "7px 6px" }}>
                {GRADES.map(value => <option key={value} value={value}>{value}학년</option>)}
              </select>
              <select aria-label="학기" value={sem} onChange={e => updateBlock(i, { semester: e.target.value, subject: "", targets: "" })}
                style={{ ...styles.cellInput, border: `1px solid ${COLORS.line}`, borderRadius: 6, flex: "0 0 auto", width: 84, padding: "7px 6px" }}>
                {SEMESTER_OPTIONS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
              {hasLists ? (
                <select
                  value={a.subject ? `${a.kind}::${a.subject}` : ""}
                  onChange={e => { const [kind, subject] = e.target.value.split("::"); updateBlock(i, { kind, subject: subject || "", targets: "", semester: sem }); }}
                  style={{ ...styles.cellInput, border: `1px solid ${COLORS.line}`, borderRadius: 6, flex: 1, padding: "7px 8px" }}
                >
                  <option value="">{semesterName(sem)} 과목 선택</option>
                  {a.subject && !known && <option value={`${a.kind}::${a.subject}`}>{optionLabel(a.subject, sem, g)} (저장된 과목)</option>}
                  {lists.elective.length > 0 && <optgroup label="이동수업 과목">{lists.elective.map(s => <option key={"e" + s} value={`elective::${s}`}>{optionLabel(s, sem, g)}</option>)}</optgroup>}
                  {lists.common.length > 0 && <optgroup label="학급 고정 수업">{lists.common.map(s => <option key={"c" + s} value={`common::${s}`}>{optionLabel(s, sem, g)}</option>)}</optgroup>}
                </select>
              ) : (
                <input value={a.subject || ""} onChange={e => updateBlock(i, { kind: a.kind || "elective", subject: e.target.value, semester: sem })}
                  placeholder={`${semesterName(sem)} 과목명 직접 입력`} aria-label="과목명"
                  style={{ ...styles.cellInput, border: `1px solid ${COLORS.line}`, borderRadius: 6, flex: 1, padding: "7px 8px" }} />
              )}
              <button type="button" aria-label="담당 과목 삭제" style={styles.iconBtn} onClick={() => removeBlock(i)}><X size={14} /></button>
            </div>
            {!hasLists && <div style={{ fontSize: 11.5, color: "#8a6d2b", marginBottom: a.subject ? 8 : 0 }}>{g}학년 {semesterName(sem)} 시간표가 아직 등록되지 않아 과목명을 직접 입력합니다. 대상은 '전체'로 저장됩니다.</div>}
            {a.subject && hasLists && (
              a.kind === "common"
                ? <ClassMultiSelect value={a.targets} onChange={v => updateBlock(i, { targets: v })} classOptions={lists.classes} suffix="반" />
                : <ClassMultiSelect value={a.targets} onChange={v => updateBlock(i, { targets: v })} classOptions={groupOptions} suffix="그룹" />
            )}
          </div>
        );
      })}
      <button style={styles.secondaryBtn} onClick={addBlock}>+ {gradeView}학년 {semesterName(semesterView)} 과목 직접 추가</button>
    </div>
  );
}

const ROLE_LABEL = { admin: "관리자", teacher: "선생님", department: "부서", monitor: "교과부장", classView: "학급별조회" };
function UnifiedLoginGate({ label, attemptLogin, showToast, satisfies, hint, variant = "" }) {
  const [id, setId] = useState(() => { try { return localStorage.getItem("kd_saved_login_id") || ""; } catch { return ""; } });
  const [pw, setPw] = useState(""), [err, setErr] = useState("");
  const [rememberId, setRememberId] = useState(() => { try { return !!localStorage.getItem("kd_saved_login_id"); } catch { return false; } });
  const [busy, setBusy] = useState(false);
  const afterLogin = role => {
    if (role === "redirect") return;
    if (typeof role !== "string") { if (role?.error !== "") setErr(role?.error || "아이디 또는 비밀번호가 올바르지 않습니다."); return; }
    setErr("");
    if (satisfies && !satisfies(role)) showToast(`${ROLE_LABEL[role] || "학생"} 계정으로 로그인되었습니다. 해당 메뉴에서 이용해주세요.`, "info");
  };
  const social = async provider => { setBusy(true); try { afterLogin(await attemptLogin({ provider })); } finally { setBusy(false); } };
  const submit = async () => {
    if (busy) return;
    setBusy(true);
    let role;
    try { role = await attemptLogin(id.trim(), pw); } finally { setBusy(false); }
    if (typeof role !== "string") { setErr(role?.error || "아이디 또는 비밀번호가 올바르지 않습니다."); return; }
    setErr("");
    try {
      if (rememberId) localStorage.setItem("kd_saved_login_id", id.trim());
      else localStorage.removeItem("kd_saved_login_id");
    } catch { /* localStorage unavailable */ }
    if (satisfies && !satisfies(role)) {
      showToast(`${ROLE_LABEL[role]} 계정으로 로그인되었습니다. 해당 메뉴에서 이용해주세요.`, "info");
    }
  };
  if (variant === "photo") {
    // 첫 화면(사진 배경)용: 칸 이름을 위에 두는 단정한 로그인 카드
    return (
      <form className="kdl-form" onSubmit={e => { e.preventDefault(); submit(); }}>
        <h2>로그인</h2>
        <p className="kdl-lead">학생 · 선생님 모두 학교 계정 하나로 들어와요.</p>
        <label className="kdl-field"><span>아이디</span><input value={id} onChange={e => setId(e.target.value)} placeholder="아이디 입력" autoComplete="username" /></label>
        <label className="kdl-field"><span>비밀번호</span><input value={pw} onChange={e => setPw(e.target.value)} placeholder="비밀번호 입력" type="password" autoComplete="current-password" /></label>
        <label className="kdl-check"><input type="checkbox" checked={rememberId} onChange={e => setRememberId(e.target.checked)} /> 아이디 저장</label>
        {err && <div className="kdl-err" role="alert">{err}</div>}
        <button type="submit" data-kdn-bare className="kdl-go" disabled={busy}>{busy ? <Loader2 size={16} className="spin" /> : null}로그인 <ArrowRight size={17} /></button>
        <SocialLoginButtons onPick={social} disabled={busy} />
      </form>
    );
  }
  return (
    <div style={styles.loginBox}>
      <Lock size={22} color="#8a8578" />
      <div style={{ fontWeight: 700, marginTop: 10, fontSize: 15 }}>{label} 로그인</div>
      <div style={{ fontSize: 11.5, color: "#a39d8c", margin: "6px 0 0", textAlign: "center" }}>한 번 로그인하면 계정 종류에 맞는 모든 메뉴에 자동으로 접근할 수 있습니다.</div>
      {hint && <div style={{ fontSize: 12, color: "#8a8578", margin: "6px 0 0", textAlign: "center" }}>{hint}</div>}
      <div style={{ height: 14 }} />
      <input value={id} onChange={e => setId(e.target.value)} placeholder="아이디" style={styles.loginInput} onKeyDown={e => e.key === "Enter" && submit()} />
      <input value={pw} onChange={e => setPw(e.target.value)} placeholder="비밀번호" type="password" style={styles.loginInput} onKeyDown={e => e.key === "Enter" && submit()} />
      <label style={{ display: "flex", alignItems: "center", gap: 7, width: "100%", margin: "-2px 0 7px", fontSize: 11.5, color: "#6f6a61", cursor: "pointer" }}>
        <input type="checkbox" checked={rememberId} onChange={e => setRememberId(e.target.checked)} /> 아이디 저장
      </label>
      {err && <div style={{ color: "#b3401f", fontSize: 12, marginBottom: 6 }}>{err}</div>}
      <button style={styles.primaryBtn} onClick={submit} disabled={busy}>{busy ? <Loader2 size={14} className="spin" /> : <KeyRound size={14} />} 로그인</button>
      <SocialLoginButtons onPick={social} disabled={busy} />
    </div>
  );
}

function MonitorZoneView({ monitor, db, persist, showToast, scopeKey, onLogout }) {
  const targetKey = monitor.targetKey;
  const label = `${monitor.subject} (${monitor.group}그룹)`;
  const currentNotices = asNoticeArray((db.announcements[scopeKey] || {})[targetKey]);
  const [category, setCategory] = useState(NOTICE_CATEGORIES[0]);
  const [text, setText] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [saving, setSaving] = useState(false);
  const [savingStage, setSavingStage] = useState("");

  const writeNotices = updater => persist({ announcements: editNotices(scopeKey, targetKey, updater) });

  const addNotice = async () => {
    if (!text.trim()) { showToast("내용을 입력해주세요.", "error"); return; }
    setSaving(true);
    try {
      const newEntry = { id: Date.now() + "_" + Math.random().toString(36).slice(2, 7), category, text: text.trim(), dueDate: dueDate || null, teacherName: `${monitor.studentName} (교과부장)`, updatedAt: new Date().toISOString() };
      const ok = await writeNotices(list => [...list, newEntry]);
      if (ok) { showToast("저장했습니다.", "success"); setText(""); setDueDate(""); }
    } catch (e) {
      showToast(`오류가 발생했습니다: ${e.message}`, "error");
    }
    setSaving(false);
  };
  const deleteNotice = async (id) => {
    const ok = await writeNotices(list => list.filter(n => n.id !== id));
    if (ok) showToast("삭제했습니다.", "success");
  };

  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 4 }}>
        <div>
          <h1 style={styles.h1}>선생님 ZONE — 교과부장</h1>
          <p style={styles.pMuted}>{monitor.studentName} 학생 · {label}</p>
        </div>
        <button style={styles.secondaryBtn} onClick={onLogout}>로그아웃</button>
      </div>
      <div style={styles.card}>
        <div style={{ fontWeight: 700, marginBottom: 8 }}>{label} 공지 작성</div>
        <div style={{ fontSize: 12.5, color: "#8a8578", marginBottom: 10 }}>이 항목은 {label}인 학생의 개인 시간표와 "이동수업반별 명단" 페이지에 표시됩니다.</div>
        <div style={{ display: "flex", gap: 6, marginBottom: 8, flexWrap: "wrap" }}>
          {NOTICE_CATEGORIES.map(c => <button key={c} onClick={() => setCategory(c)} style={{ ...styles.classChip, ...(category === c ? styles.classChipActive : {}) }}>{c}</button>)}
        </div>
        <textarea value={text} onChange={e => setText(e.target.value)} rows={5} style={styles.textareaInput} placeholder="예: 다음 시간 준비물을 챙겨주세요." />
        <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 8 }}>
          <span style={{ fontSize: 12, color: "#8a8578" }}>마감기한 (선택)</span>
          <input type="date" value={dueDate} onChange={e => setDueDate(e.target.value)} style={{ ...styles.cellInput, border: `1px solid ${COLORS.line}`, borderRadius: 6, width: 160 }} />
          {dueDate && <button style={styles.iconBtn} onClick={() => setDueDate("")}><X size={13} /></button>}
        </div>
        <button style={{ ...styles.primaryBtn, marginTop: 10 }} onClick={addNotice} disabled={saving}>{saving ? <Loader2 size={14} className="spin" /> : <Save size={14} />} 공지 추가</button>
        {currentNotices.length > 0 && (
          <div style={{ marginTop: 18 }}>
            <div style={{ fontWeight: 700, marginBottom: 8, fontSize: 13 }}>등록된 공지</div>
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {currentNotices.slice().reverse().map(n => (
                <NoticeCard key={n.id} n={n} labelText={new Date(n.updatedAt).toLocaleString("ko-KR")} onDelete={() => deleteNotice(n.id)} />
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// 관리자 계정으로 수업 포트폴리오를 열 때: 한 번 고른 '내 선생님 계정'을 기억해 다음부터 바로 엽니다.
// (관리자 아이디와 같은 아이디의 선생님 계정이 있으면 그것을 씁니다.)
function AdminOwnTeacher({ accounts, admin, onSelect }) {
  const key = `kd_admin_teacher_${admin?.id || "admin"}`;
  const teachers = accounts?.teacher || [];
  useEffect(() => {
    let saved = "";
    try { saved = localStorage.getItem(key) || ""; } catch { saved = ""; }
    const mine = teachers.find(t => t.id === saved) || teachers.find(t => t.id === admin?.id);
    if (mine) onSelect(mine);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return <AdminTeacherPicker accounts={accounts} title="내 선생님 계정 고르기" note="한 번 고르면 기억해서, 다음부터는 이 화면 없이 바로 열려요." onSelect={teacher => { try { localStorage.setItem(key, teacher.id); } catch { /* 기억 못 해도 이번엔 열림 */ } onSelect(teacher); }} />;
}

function AdminTeacherPicker({ accounts, onSelect, title = "선생님 화면 보기", note = "" }) {
  const teachers = (accounts.teacher || []).slice().sort((a, b) => a.name.localeCompare(b.name, "ko"));
  return (
    <div style={styles.loginBox}>
      <Users size={22} color="#8a8578" />
      <div style={{ fontWeight: 700, marginTop: 10, fontSize: 15 }}>{title}</div>
      <div style={{ fontSize: 12, color: "#8a8578", margin: "6px 0 14px", textAlign: "center" }}>{note || "관리자 권한으로, 비밀번호 없이 선생님 계정 화면을 보고 관리할 수 있습니다."}</div>
      {teachers.length === 0 ? (
        <div style={{ fontSize: 12.5, color: "#a39d8c" }}>등록된 선생님 계정이 없습니다.</div>
      ) : (
        <div style={{ width: "100%", display: "flex", flexDirection: "column", gap: 6 }}>
          {teachers.map(t => (
            <button key={t.id} onClick={() => onSelect(t)} style={{ ...styles.matchItem, border: `1px solid ${COLORS.line}`, borderRadius: 8 }}>
              <span style={{ fontWeight: 700 }}>{t.name}</span>
              <span style={styles.matchMeta}>{t.homeroomClass ? `${t.homeroomClass}반 담임` : ""}{t.homeroomClass && (t.assignments || []).length ? " · " : ""}{(t.assignments || []).map(a => a.subject).join(", ")}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}


function TeacherZoneGate({ accounts, persistAccounts, showToast, db, grade, scopeKey, semester, attemptLogin, initialMode = "login" }) {
  const [mode, setMode] = useState(initialMode); // login | signup
  const [id, setId] = useState(""), [pw, setPw] = useState(""), [err, setErr] = useState("");
  const [name, setName] = useState("");
  const [assignments, setAssignments] = useState([{ kind: "elective", subject: "", targets: "" }]);
  const [homeroomClass, setHomeroomClass] = useState("");
  const [submitted, setSubmitted] = useState(false);

  const [busy, setBusy] = useState(false);
  const submitLogin = async () => {
    if (busy) return;
    setBusy(true);
    let role;
    try { role = await attemptLogin(id.trim(), pw); } finally { setBusy(false); }
    if (typeof role === "string") setErr("");
    else setErr(role?.error || "아이디 또는 비밀번호가 올바르지 않습니다. (승인 대기 중일 수 있습니다)");
  };
  const social = async provider => {
    setBusy(true);
    try { const role = await attemptLogin({ provider }); if (role !== "redirect" && typeof role !== "string" && role?.error) setErr(role.error); } finally { setBusy(false); }
  };

  const submitSignup = async () => {
    const validAssignments = assignments.filter(a => String(a.subject || "").trim()).map(a => ({ ...a, subject: String(a.subject).trim(), targets: String(a.targets || "").trim() || "전체" }));
    if (!name.trim() || !id.trim() || !pw) { showToast("이름·아이디·비밀번호를 입력해주세요.", "error"); return; }
    if (!homeroomClass && !validAssignments.length) { showToast("학급담임 반 또는 담당 과목을 하나 이상 선택해주세요.", "error"); return; }
    const idTaken = [...(accounts.teacher || []), ...(accounts.teacherPending || [])].some(a => a.id === id.trim());
    if (idTaken) { showToast("이미 사용 중인 아이디입니다.", "error"); return; }
    const req = applyAutomaticTeacherAccess({
      id: id.trim(), pw, name: name.trim(), homeroomClass, assignments: validAssignments,
      teacherRole: homeroomClass ? "homeroom" : "other", roleGrade: grade,
      gradeAccessGrades: [], timetableAccessGrades: [],
    }, grade);
    // 가입 신청은 로그인 서버가 받습니다(비밀번호 암호화 보관). 개발 화면에서만 서버 없이 예전 방식.
    const { pw: password, ...entry } = req;
    const result = await submitTeacherSignup(entry, password);
    if (result.status === "ok") { setSubmitted(true); showToast("가입 신청이 접수되었습니다.", "success"); return; }
    if (result.status === "fail") { showToast(result.error, "error"); return; }
    if (!isLocalDev()) { showToast("로그인 서버에 연결하지 못했어요. 잠시 뒤 다시 시도해주세요.", "error"); return; }
    const ok = await persistAccounts({ ...accounts, teacherPending: [...(accounts.teacherPending || []), req] });
    if (ok) { setSubmitted(true); showToast("가입 신청이 접수되었습니다.", "success"); }
  };

  if (submitted) {
    return (
      <div style={styles.loginBox}>
        <Check size={22} color="#3d5c3a" />
        <div style={{ fontWeight: 700, marginTop: 10, fontSize: 15 }}>가입 신청 완료</div>
        <div style={{ fontSize: 12.5, color: "#8a8578", margin: "8px 0 0", textAlign: "center" }}>관리자 승인 후 로그인하실 수 있습니다.</div>
      </div>
    );
  }

  return (
    <div className={mode === "signup" ? "kd-teacher-signup" : undefined} style={{ ...styles.loginBox, maxWidth: mode === "signup" ? 420 : 320 }}>
      <Lock size={22} color="#8a8578" />
      <div style={{ fontWeight: 700, marginTop: 10, fontSize: 15 }}>선생님 ZONE</div>
      <div style={{ display: "flex", gap: 4, margin: "10px 0" }}>
        <button style={{ ...styles.scopeBtn, ...(mode === "login" ? styles.scopeBtnActive : {}) }} aria-pressed={mode === "login"} onClick={() => setMode("login")}>로그인</button>
        <button style={{ ...styles.scopeBtn, ...(mode === "signup" ? styles.scopeBtnActive : {}) }} aria-pressed={mode === "signup"} onClick={() => setMode("signup")}>회원가입</button>
      </div>
      {mode === "login" ? (
        <>
          <select
            value={id}
            onChange={e => setId(e.target.value)}
            style={styles.loginInput}
          >
            <option value="">— 이름 선택 —</option>
            {(accounts.teacher || []).slice().sort((a, b) => a.name.localeCompare(b.name, "ko")).map(t => (
              <option key={t.id} value={t.id}>{t.name}</option>
            ))}
          </select>
          <input value={pw} onChange={e => setPw(e.target.value)} placeholder="비밀번호" type="password" style={styles.loginInput} onKeyDown={e => e.key === "Enter" && submitLogin()} />
          {err && <div style={{ color: "#b3401f", fontSize: 12, marginBottom: 6 }}>{err}</div>}
          <button style={styles.primaryBtn} onClick={submitLogin} disabled={busy}>{busy ? <Loader2 size={14} className="spin" /> : <KeyRound size={14} />} 로그인</button>
          <SocialLoginButtons onPick={social} disabled={busy} />
        </>
      ) : (
        <div className="kd-signup-fields" style={{ width: "100%" }}>
          <input value={name} onChange={e => setName(e.target.value)} aria-label="이름" placeholder="이름" style={styles.loginInput} />
          <input value={id} onChange={e => setId(e.target.value)} aria-label="사용할 아이디" placeholder="사용할 아이디" style={styles.loginInput} />
          <input value={pw} onChange={e => setPw(e.target.value)} aria-label="사용할 비밀번호" placeholder="사용할 비밀번호" type="password" style={styles.loginInput} />
          <div style={{ textAlign: "left", marginTop: 6 }}>
            <div style={{ fontSize: 11.5, color: "#8a8578", margin: "8px 0 6px" }}>학급담임 (담당 반, 해당 시에만 선택)</div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 4, marginBottom: 10 }}>
              <button type="button" aria-pressed={!homeroomClass} onClick={() => setHomeroomClass("")} style={{ ...styles.classChip, padding: "5px 10px", fontSize: 12, ...(!homeroomClass ? styles.classChipActive : {}) }}>없음</button>
              {extractClasses(db, scopeKey).map(c => (
                <button key={c} type="button" aria-pressed={homeroomClass === c} onClick={() => setHomeroomClass(c)} style={{ ...styles.classChip, padding: "5px 10px", fontSize: 12, ...(homeroomClass === c ? styles.classChipActive : {}) }}>{c}반</button>
              ))}
            </div>
            <SubjectSectionTitle note="성적 산출과 공지에 사용할 과목을 선택하세요. 담임만 맡으면 생략할 수 있습니다." />
            <AssignmentsEditor assignments={assignments} setAssignments={setAssignments} db={db} scopeKey={scopeKey} semesterLabel={`${grade}학년 ${semester === "sem2" ? "2학기" : "1학기"}`} />
          </div>
          <button style={{ ...styles.primaryBtn, marginTop: 12 }} onClick={submitSignup}>가입 신청</button>
        </div>
      )}
    </div>
  );
}

function StaffStudentWorkspaceBar({
  allRosters,
  allowedGrades,
  grade = "",
  onGradeChange,
  selectedSid,
  query,
  onQueryChange,
  onSelect,
  onClassSearch,
  activeView,
  onViewChange,
  openTabs = ["grades"],
  onCloseTab,
  teacherTools = [],
  activeTool = "",
  onTool,
  hideViewTabs = false,
}) {
  const allowedGradeKey = useMemo(() => (allowedGrades || []).map(String).sort().join("|"), [allowedGrades]);
  const mergedStudents = useMemo(() => {
    const map = new Map();
    const allowed = new Set(allowedGradeKey ? allowedGradeKey.split("|") : []);
    Object.entries(allRosters || {}).forEach(([scope, scopeRoster]) => {
      const scopeGrade = String(scope).split("-")[0];
      if (allowed.size && !allowed.has(scopeGrade)) return;
      Object.entries(scopeRoster || {}).forEach(([sid, student]) => {
        if (!map.has(sid)) map.set(sid, { ...student, sid, grade: scopeGrade });
      });
    });
    return Array.from(map.values()).sort((a,b) => Number(b.grade === String(grade)) - Number(a.grade === String(grade)));
  }, [allRosters, allowedGradeKey, grade]);
  const studentBySid = useMemo(() => new Map(mergedStudents.map(student => [String(student.sid), student])), [mergedStudents]);
  const [draftQuery, setDraftQuery] = useState(() => String(query || ""));
  const [queryEditing, setQueryEditing] = useState(false);
  const previousSearch = useRef({ query, selectedSid });
  useEffect(() => {
    const previous = previousSearch.current;
    previousSearch.current = { query, selectedSid };
    // 자동 완성을 고른 뒤 입력칸에 남아 있는 포커스로 바로 다시 검색할 수 있다.
    // 편집 시작만으로 기존 학번이 새 입력을 덮지 않게 외부 변경만 동기화한다.
    if (query === previous.query && selectedSid === previous.selectedSid) return;
    const external = String(query || "");
    if (!queryEditing || (selectedSid && external === String(selectedSid))) setDraftQuery(external);
  }, [query, selectedSid, queryEditing]);
  const matches = useMemo(() => {
    const q = String(draftQuery || "").trim().toLowerCase();
    if (!q || selectedSid === q) return [];
    const address = reportStudentAddress(q, grade);
    if (address) return mergedStudents.filter(st => st.sid === address);
    const compact = q.replace(/\s/g, "");
    return mergedStudents.filter(student => (
      String(student.sid).includes(q)
      || String(student.name || "").replace(/\s/g, "").toLowerCase().includes(compact)
      || (/^\d+반/.test(compact) ? `${student.class}반${student.number}번`.startsWith(compact)
        : `${student.class}반${student.number}번`.includes(compact))
    )).slice(0, 8);
  }, [mergedStudents, draftQuery, selectedSid, grade]);
  const labelFor = view => STUDENT_WORKSPACE_VIEWS.find(([key]) => key === view)?.[1] || view;
  const newUi = isNewUi();
  const searchInputRef = useRef(null);
  // 최근 본 학생은 왼쪽 패널과 Ctrl+K 찾기에서 보여 주므로 여기서는 기록만 합니다.
  useEffect(() => {
    if (!newUi || !selectedSid) return;
    rememberRecentStudent(selectedSid);
  }, [newUi, selectedSid]);
  useEffect(() => {
    if (!newUi) return undefined;
    // GitHub·Notion처럼 "/" 키로 어디서든 학생 검색창으로 이동합니다(입력 중일 때는 무시).
    const onKey = event => {
      if (event.key !== "/" || event.metaKey || event.ctrlKey || event.altKey) return;
      const tag = String(event.target?.tagName || "").toLowerCase();
      if (["input", "textarea", "select"].includes(tag) || event.target?.isContentEditable) return;
      event.preventDefault();
      searchInputRef.current?.focus();
      searchInputRef.current?.select();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [newUi]);
  // 입력과 자동 완성은 바로 그리고, 결과 표 갱신은 마지막 입력에 대해서만 실행한다.
  const pendingSearch = useRef(null);
  const cancelSearch = useCallback(() => {
    if (pendingSearch.current) clearTimeout(pendingSearch.current.timer);
    pendingSearch.current = null;
  }, []);
  React.useLayoutEffect(() => cancelSearch, [cancelSearch, grade, activeTool, activeView, selectedSid, query, allowedGradeKey, allRosters]);

  const pickStudent = sid => {
    cancelSearch();
    setDraftQuery(String(sid));
    setQueryEditing(false);
    onClassSearch?.(sid,sid);
    onSelect?.(String(sid));
  };
  const clearStudent = () => {
    cancelSearch();
    setDraftQuery("");
    setQueryEditing(false);
    onClassSearch?.("");
    onQueryChange?.("");
    onSelect?.(null);
  };
  const editQuery = event => {
    cancelSearch();
    const value = event.target.value;
    const sid = value.trim();
    setQueryEditing(true);
    setDraftQuery(value);
    if (event.nativeEvent.isComposing) return;
    const exact = /^\d{5}$/.test(sid) && studentBySid.has(sid);
    if (!exact && !onClassSearch) return;
    const apply = () => {
      pendingSearch.current = null;
      onClassSearch?.(value, exact ? sid : null);
      if (onClassSearch && !sid) onQueryChange?.("");
      if (exact && sid !== String(selectedSid)) onSelect?.(sid);
    };
    // 다섯 자리를 완성하면 다음 프레임에, 부분 검색은 잠시 멈췄을 때 반영한다.
    pendingSearch.current = { timer: setTimeout(apply, exact ? 32 : 150), apply, exact };
  };
  const finishQuery = event => {
    const pending = pendingSearch.current;
    cancelSearch();
    setQueryEditing(false);
    // 탭 이동 직전까지 입력한 검색어는 한 번만 반영한다.
    pending?.apply();
    const value = event.currentTarget.value;
    if (!pending?.exact && value !== String(query || "")) onQueryChange?.(value);
  };
  if (newUi) {
    const selected = selectedSid ? studentBySid.get(String(selectedSid)) : null;
    // 넓은 화면: 학생 화면 탭은 왼쪽 메뉴로(위쪽 줄에는 학년·검색·고른 학생만). 폰에서는 위쪽 탭 그대로.
    const viewIcon = { grades: <FileText size={18} />, timetable: <ClockIcon size={18} />, admission: <Compass size={18} />, consultation: <Star size={18} />, susiNaviBeta: <Sparkles size={18} />, admissionCases: <Trophy size={18} /> };
    const toolIcon = { gradeCompare: <Users size={18} />, mockAnalysis: <BarChart3 size={18} />, classGrades: <Layers size={18} />, class: <KeyRound size={18} /> };
    const gradesRail = hideViewTabs ? null : <WorkRail compact={getUiMode() === "light-new"} label="성적·진학 메뉴" groups={[
      ...STUDENT_WORKSPACE_GROUPS.map(group => ({ label: group.label, items: group.views.map(key => ({ key, label: labelFor(key), icon: viewIcon[key], active: !activeTool && activeView === key, external: key === "timetable" ? "시간표 메뉴" : undefined, onClick: () => onViewChange(key), onHover: key === "susiNaviBeta" ? preloadSusiNaviSafely : key === "admissionCases" ? () => prefetchWork("admissionCases") : undefined })) })),
      { label: "교사용 분석", items: teacherTools.map(tool => ({ key: tool.key, label: tool.label, icon: toolIcon[tool.key] || <BarChart3 size={18} />, active: activeTool === tool.key, onClick: () => onTool?.(tool.key) })) },
    ]} />;
    return <>{gradesRail}<div className="no-print kdn-work-bar" style={newBar.wrap}>
      <div style={newBar.inner}>
        <div style={newBar.topRow}>
          {/* 학년 선택: 반별 성적·모의고사 분석·학생 비교 등 학년 단위 화면이 이 학년을 봅니다. */}
          {onGradeChange && (allowedGrades || []).length > 0 && <div className="kdn-grade-pick" role="group" aria-label="학년 선택" style={newBar.gradePick}>
            <span style={newBar.gradePickLabel}>학년</span>
            {GRADES.filter(g => (allowedGrades || []).map(String).includes(g)).map(g => <button key={g} type="button" data-kdn-bare aria-pressed={String(grade) === g} onClick={() => onGradeChange(g)}
              style={{ ...newBar.gradePickBtn, ...(String(grade) === g ? newBar.gradePickOn : {}) }}>{g}학년</button>)}
          </div>}
          <div style={newBar.search}>
            <Search size={18} color="currentColor" />
            <input id="kdn-student-search" ref={searchInputRef} value={draftQuery} onFocus={() => setQueryEditing(true)} onChange={editQuery} onCompositionEnd={editQuery} onBlur={finishQuery}
              onKeyDown={event => { if (event.key === "Enter" && !event.nativeEvent.isComposing && matches[0]) { event.preventDefault(); pickStudent(matches[0].sid); } if (event.key === "Escape") event.currentTarget.blur(); }}
              placeholder="이름·학번 검색" title="이름, 학번, 반과 번호(예: 4반 5번)로 찾을 수 있어요" aria-label="학생 검색" style={newBar.input} />
            {draftQuery ? <button type="button" aria-label="검색어 지우기" onMouseDown={event => event.preventDefault()} onClick={clearStudent} style={newBar.clear}><X size={15} /></button>
              : <kbd style={newBar.kbd} title="어디서든 / 키를 누르면 검색창으로 이동">/</kbd>}
            {hideViewTabs && queryEditing && draftQuery.trim() && draftQuery.trim() !== selectedSid && !matches.length &&
              <div role="status" style={{ ...newBar.matches, padding:12 }}>일치하는 학생이 없습니다.</div>}
            {matches.length > 0 && (!onClassSearch || queryEditing) && <div role="listbox" style={newBar.matches}>{matches.map((student, index) => <button key={student.sid} type="button" role="option" aria-selected={index === 0} onMouseDown={event => event.preventDefault()} onClick={() => pickStudent(student.sid)} style={{ ...newBar.match, ...(index === 0 ? newBar.matchFirst : {}) }}>
              <b style={newBar.matchName}>{student.name || "이름 없음"}</b><span style={newBar.matchMeta}>{student.sid} · {student.class}반 {student.number}번</span>{index === 0 && <small style={newBar.matchHint}>Enter</small>}
            </button>)}</div>}
          </div>
          {/* 현재 학생: 검색칸 옆의 한 줄 알약(아바타 · 이름 · 학번 · 학년반번호 · ✕). 아래 요약 카드가 자세한 정보를 보여 줍니다. */}
          {selected && (!onClassSearch || draftQuery.trim() === String(selected.sid)) ? <div className="kdn-current-student" style={newBar.selected} title="현재 학생">
            <span style={newBar.selectedAvatar} aria-hidden="true">{String(selected.name || "?").charAt(0)}</span>
            <b style={newBar.selectedName}>{selected.name}</b>
            <span style={newBar.selectedSid}>{selected.sid}</span>
            <small className="kdn-current-meta" style={newBar.selectedMeta}>{selected.grade || String(selected.sid || "").charAt(0)}학년 {selected.class}반 {selected.number}번</small>
            <button type="button" data-kdn-bare aria-label="학생 선택 해제" title="학생 선택 해제" onClick={clearStudent} style={newBar.selectedClear}><X size={14} /></button>
          </div> : null}
        </div>
        {!hideViewTabs && <div role="tablist" aria-label="학생 화면" className="kdn-wtabs" style={newBar.tabs}>
          {/* 학생 조회 / 진학 상담을 색이 다른 묶음(알약 모양 그룹)으로 나눠, 어떤 탭이 어느 일에 속하는지 한눈에 보이게 합니다. */}
          {STUDENT_WORKSPACE_GROUPS.map(group => {
            return <div key={group.label} role="presentation" className="kdn-wgroup" style={newBar.group}>
              <span style={newBar.groupLabel}>{group.label === "진학 상담" ? <GraduationCap size={15} aria-hidden="true" /> : <Search size={15} aria-hidden="true" />}{group.label}</span>
              {group.views.map(key => {
                const active = !activeTool && activeView === key;
                const preload = key === "susiNaviBeta" ? preloadSusiNaviSafely : undefined;
                return <button key={key} data-kdn-bare type="button" role="tab" aria-selected={active} onMouseEnter={preload} onFocus={preload} onClick={() => onViewChange(key)} className="kdn-wtab" style={{ ...newBar.tab, ...(active ? newBar.tabActive : {}) }}>{labelFor(key)}</button>;
              })}
            </div>;
          })}
          {/* 교사용 분석: 학생을 고르지 않아도 쓰는 도구라 학생 탭과 다른 색 묶음으로 따로 둡니다. */}
          {teacherTools.length > 0 && <div role="presentation" className="kdn-wgroup" style={newBar.group}>
            <span style={newBar.groupLabel}><BarChart3 size={15} aria-hidden="true" />교사용 분석</span>
            {teacherTools.map(tool => <button key={tool.key} data-kdn-bare type="button" role="tab" aria-selected={activeTool === tool.key} onClick={() => onTool?.(tool.key)} className="kdn-wtab" style={{ ...newBar.tab, ...(activeTool === tool.key ? newBar.tabActive : {}) }}>{tool.label}</button>)}
          </div>}
        </div>}
      </div>
    </div></>;
  }
  return <div className="no-print" style={styles.workspaceBarWrap}>
    <div style={styles.workspaceBarInner}>
      <div className="kd-workspace-top-row" style={styles.workspaceBarTopRow}>
        <div className="kdn-search-wrap" style={styles.workspaceSearchWrap}>
          <Search size={16} color="#788397" />
          <input value={draftQuery} onFocus={() => setQueryEditing(true)} onChange={editQuery} onCompositionEnd={editQuery} onBlur={finishQuery} placeholder="학생 학번·이름 통합 검색" style={styles.workspaceSearchInput} />
          {draftQuery && <button type="button" onMouseDown={event => event.preventDefault()} onClick={clearStudent} style={styles.workspaceClearBtn}><X size={14} /></button>}
          {matches.length > 0 && <div style={styles.workspaceMatches}>{matches.map(student => <button key={student.sid} type="button" onMouseDown={event => event.preventDefault()} onClick={() => pickStudent(student.sid)} style={styles.workspaceMatchItem}><b>{student.name}</b><span>{student.grade}학년 {student.class}반 {student.number}번 · {student.sid}</span></button>)}</div>}
        </div>
        <div className="kd-workspace-openers kdn-openers" style={styles.workspaceOpeners}>
          <div className="kdn-hide-new" style={styles.workspaceOpenersHeader}><span style={styles.workspaceOpenersLabel}>새 작업 열기</span><small>화면을 열어두고 빠르게 전환</small></div>
          <div style={styles.workspaceOpenerRows}>
            {STUDENT_WORKSPACE_GROUPS.map(group => <div key={group.label} className="kd-workspace-opener-row" style={styles.workspaceOpenerRow}>
              <span style={{...styles.workspaceOpenerGroupLabel,...(group.label === "진학 상담" ? styles.workspaceOpenerGroupLabelCounsel : {})}}>{group.label}</span>
              <div style={styles.workspaceOpenerGrid}>{group.views.map(key => {
                const label = labelFor(key);
                const counselView = group.label === "진학 상담";
                const preload = key === "susiNaviBeta" ? preloadSusiNaviSafely : undefined;
                return <button key={key} type="button" onMouseEnter={preload} onFocus={preload} onClick={() => onViewChange(key)} style={{ ...styles.workspaceOpenerBtn, ...(counselView ? styles.workspaceOpenerBtnCounsel : {}), ...(openTabs.includes(key) ? (counselView ? styles.workspaceOpenerBtnCounselOpened : styles.workspaceOpenerBtnOpened) : {}) }}><span>{openTabs.includes(key) ? "✓" : "+"}</span>{label}</button>;
              })}</div>
            </div>)}
          </div>
        </div>
        <div className="kdn-hide-new" style={styles.workspaceStudentState}>{selectedSid ? <><span>선택 학생</span><strong>{selectedSid}</strong></> : <span>학생을 검색한 뒤 필요한 화면을 탭으로 열어두세요.</span>}</div>
      </div>
      <div className="kd-workspace-tab-strip" style={styles.workspaceTabStrip}>
        <span style={styles.workspaceTabStripLabel}>작업 탭</span>
        <div style={styles.workspaceViewTabs}>
          {openTabs.map(view => <div key={view} style={{ ...styles.workspaceTabShell, ...(activeView === view ? styles.workspaceTabShellActive : {}) }}>
            <button type="button" onMouseEnter={view === "susiNaviBeta" ? preloadSusiNaviSafely : undefined} onFocus={view === "susiNaviBeta" ? preloadSusiNaviSafely : undefined} onClick={() => onViewChange(view)} style={{ ...styles.workspaceViewBtn, ...(activeView === view ? styles.workspaceViewBtnActive : {}) }}>{labelFor(view)}</button>
            {openTabs.length > 1 && <button type="button" aria-label={`${labelFor(view)} 탭 닫기`} title="탭 닫기" onClick={() => onCloseTab?.(view)} style={styles.workspaceTabClose}><X size={12}/></button>}
          </div>)}
        </div>
        <span className="kd-workspace-tab-hint kdn-hide-new" style={styles.workspaceTabHint}>열어둔 화면은 학생을 바꾸기 전까지 상태를 유지합니다.</span>
      </div>
    </div>
  </div>;
}

// 새 UI 성적·진학 첫 화면(학생을 아직 고르지 않았을 때): 진한 머리 띠 안 큰 검색 + 교사용 분석 바로 가기 + 우리 반 명단 + 최근 학생.
const TOOL_LOOK = { classGrades: ["o", BarChart3], gradeCompare: ["b", Users], mockAnalysis: ["t", ClipboardList], class: ["n", KeyRound], admission: ["v", Compass], consultation: ["v", Star], susiNaviBeta: ["v", Sparkles], admissionCases: ["v", Trophy] };
// 성적·진학 사진 띠의 시계: 날짜 · 시각 · 지금 교시(30초마다)
function GsClock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => { const id = window.setInterval(() => setNow(new Date()), 30000); return () => window.clearInterval(id); }, []);
  const st = schoolDayState(now);
  const tag = st.kind === "class" ? `${st.cur.no}교시 수업 중 · ${st.left}분 남음` : st.kind === "break" ? `쉬는 시간 · ${st.next.no}교시 ${st.left}분 뒤` : st.kind === "lunch" ? `점심시간 · ${st.next.no}교시 ${st.left}분 뒤` : st.kind === "before" ? "수업 전" : st.kind === "after" ? "방과 후" : "주말";
  return <div className="clock" aria-label="지금 시각">
    <span className="dt">{now.getMonth() + 1}월 {now.getDate()}일 {WEEKDAY_KO[now.getDay()]}요일</span>
    <time dateTime={now.toISOString()}>{String(now.getHours()).padStart(2, "0")}:{String(now.getMinutes()).padStart(2, "0")}</time>
    <span className={`tag${st.kind === "class" ? " is-live" : ""}`}>{st.kind === "class" && <i aria-hidden="true" />}{tag}</span>
  </div>;
}
// 학생 얼굴 동그라미 색: 이름으로 고르는 옅은 색 8가지(같은 학생은 늘 같은 색)
const GS_TINTS = [["#fde2e4", "#9d174d"], ["#dcefe6", "#166534"], ["#dfe7fd", "#1e40af"], ["#fff0c2", "#8a5a00"], ["#ebe2f7", "#5b21b6"], ["#ffe5d9", "#9a3412"], ["#dff1fb", "#075985"], ["#e9ecef", "#374151"]];
const gsInitial = name => String(name || "").replace(/^[^\p{L}]+/u, "").charAt(0) || "?";
const gsTint = name => { let h = 0; for (const ch of String(name || "")) h = (h * 31 + ch.codePointAt(0)) >>> 0; const [bg, fg] = GS_TINTS[h % GS_TINTS.length]; return { "--g": bg, "--gi": fg }; };
const COUNSEL_VIEWS = STUDENT_WORKSPACE_GROUPS.find(group => group.label === "진학 상담")?.views || [];
function ReportStartBar({report, onSelect}) {
  const {rooms, grade, current, home, onRoom, onPrint} = report;
  return <div className="gs-report-bar">
    <b><FileText size={18} aria-hidden="true"/>성적 리포트</b>
    {current && <>
      <div className="gs-room">
        <select aria-label="리포트 학급" value={current.room} onChange={event => onRoom(event.target.value)}>
          {rooms.map(group => <option key={group.room} value={group.room}>{grade}학년 {group.room}반{group === home ? " · 우리 반" : ""}</option>)}
        </select>
        {home && home !== current && <button type="button" data-kdn-bare onClick={() => onRoom(home.room)}>우리 반</button>}
        <span className="meta" aria-live="polite">{current.students.length}명</span>
      </div>
      <div className="gs-actions">
        <button type="button" data-kdn-bare className="gs-open" onClick={() => onSelect(current.students[0].sid)}>첫 학생부터 보기<ArrowRight size={15} aria-hidden="true"/></button>
        <button type="button" data-kdn-bare onClick={() => onPrint(current.room)}><Printer size={15} aria-hidden="true"/>반 인쇄</button>
      </div>
    </>}
  </div>;
}
function WorkspaceEmptyState({ allRosters, onSelect, grade, report, homeroom = null, tools = [], onOpenTool, onOpenView, pendingView = "grades" }) {
  const [q, setQ] = useState("");
  const inputRef = useRef(null);
  const waitLabel = pendingView && pendingView !== "grades" ? STUDENT_WORKSPACE_VIEWS.find(([key]) => key === pendingView)?.[1] : "";
  const [hi, setHi] = useState(0);
  const everyone = useMemo(() => {
    const map = new Map();
    Object.values(allRosters || {}).forEach(scope => Object.entries(scope || {}).forEach(([sid, info]) => { if (info?.name && !map.has(sid)) map.set(sid, { sid, ...info }); }));
    return [...map.values()];
  }, [allRosters]);
  const recent = useMemo(() => readRecentStudents().map(sid => everyone.find(st => st.sid === sid)).filter(Boolean).slice(0, 6), [everyone]);
  // 성적 리포트는 반 인쇄와 같은 현재 학기 명단을 쓴다. 다른 보기는 기존 학생 찾기를 유지한다.
  const classmates = useMemo(() => {
    if (report) return report.current?.students || [];
    if (!homeroom?.cls) return [];
    const scope = Object.entries(allRosters || {}).filter(([key]) => key.startsWith(`${homeroom.grade}-`)).map(([, value]) => value || {});
    const merged = Object.assign({}, ...scope);
    return Object.entries(merged).map(([sid, info]) => ({ sid, ...(info || {}) })).filter(st => String(Number(st.class)) === String(Number(homeroom.cls)) && st.name).sort((a, b) => (Number(a.number) || 0) - (Number(b.number) || 0));
  }, [report, allRosters, homeroom?.grade, homeroom?.cls]);
  const term = q.trim();
  const matches = useMemo(() => {
    if (!term) return [];
    const address = reportStudentAddress(term, grade);
    if (address) return everyone.filter(st => st.sid === address);
    return everyone.filter(st => String(st.name).includes(term) || st.sid.startsWith(term))
      .sort((a, b) => Number(b.sid[0] === String(grade)) - Number(a.sid[0] === String(grade)) || a.sid.localeCompare(b.sid)).slice(0, 8);
  }, [term, everyone, grade]);
  const pick = sid => { setQ(""); onSelect(sid); };
  return <section className="no-print kdn-gs">
    <div className="kdn-gs-hero">
      <img className="ph" src="/home/morning.jpg" srcSet="/home/morning-960.jpg 960w, /home/morning.jpg 1280w" sizes="(max-width: 900px) 100vw, 1280px" alt="" aria-hidden="true" decoding="async" title={HOME_PHOTO_CREDIT} />
      <div className="sh" aria-hidden="true" />
      <div className="tx">
        <h2 className="sr-only">성적 · 진학 — 학생 찾기</h2>
        <GsClock />
        <div className="kdn-gs-find" role="combobox" aria-expanded={matches.length > 0} aria-haspopup="listbox">
          <Search size={20} aria-hidden="true" />
          <input ref={inputRef} value={q} autoComplete="off" onChange={event => { setQ(event.target.value); setHi(0); }} placeholder={waitLabel ? `${waitLabel}: 학생 이름 · 학번 · 반-번호` : "학생 이름 · 학번 · 반-번호"} aria-label="학생 찾기"
            onKeyDown={event => { if (event.key === "ArrowDown") { event.preventDefault(); setHi(i => Math.min(i + 1, matches.length - 1)); } else if (event.key === "ArrowUp") { event.preventDefault(); setHi(i => Math.max(i - 1, 0)); } else if (event.key === "Enter" && !event.nativeEvent.isComposing && matches[hi]) pick(matches[hi].sid); else if (event.key === "Escape") setQ(""); }} />
          <kbd title="어디서든 / 키로 위쪽 검색창">/</kbd>
          {term && <div className="kdn-gs-list" role="listbox">{matches.length ? matches.map((st, i) => <button key={st.sid} type="button" role="option" aria-selected={i === hi} data-kdn-bare onMouseEnter={() => setHi(i)} onClick={() => pick(st.sid)}><b>{st.name}</b><span>{st.class}반 {st.number}번</span><em>{st.sid}</em></button>) : <p>찾는 학생이 없어요</p>}</div>}
        </div>
      </div>
    </div>
    <div className="kdn-gs-board">
      <nav className="go" aria-label="바로 가기">
        {tools.length > 0 && <div className="grp" role="group" aria-label="교사용 분석"><h5>교사용 분석</h5><ul>{tools.map(tool => { const [tone, Icon] = TOOL_LOOK[tool.key] || ["n", BarChart3]; return <li key={tool.key}><button type="button" data-kdn-bare className={`t-${tone}`} onClick={() => onOpenTool?.(tool.key)}><i><Icon size={17} aria-hidden="true" /></i><span>{tool.label}</span><ChevronRight className="ch" size={16} aria-hidden="true" /></button></li>; })}</ul></div>}
        {onOpenView && <div className="grp" role="group" aria-label="진학 상담"><h5>진학 상담</h5><ul>{COUNSEL_VIEWS.map(view => { const [tone, Icon] = TOOL_LOOK[view] || ["v", Compass]; const label = STUDENT_WORKSPACE_VIEWS.find(([key]) => key === view)?.[1] || view; return <li key={view}><button type="button" data-kdn-bare className={`t-${tone}${pendingView === view ? " is-on" : ""}`} onClick={() => { onOpenView(view); if (view === "admission") requestAnimationFrame(() => inputRef.current?.focus()); }}><i><Icon size={17} aria-hidden="true" /></i><span>{label}</span><ChevronRight className="ch" size={16} aria-hidden="true" /></button></li>; })}</ul></div>}
      </nav>
      <section className={report ? "cls gs-reports" : "cls"} aria-label={report ? "성적 리포트" : classmates.length ? "우리 반" : "최근 학생"}>
        <header>
          {report ? <ReportStartBar report={report} onSelect={onSelect} /> : <>
            <b>{classmates.length ? "우리 반" : "최근에 연 학생"}</b>
            {classmates.length > 0 && <span className="meta">{homeroom.grade}학년 {Number(homeroom.cls)}반 {classmates.length}명</span>}
          </>}
          {classmates.length > 0 && recent.length > 0 && <span className="stack" aria-label="최근에 연 학생">
            <small>최근</small>
            {recent.slice(0, 5).map(st => {
              const where = st.class ? `${st.sid[0]}학년 ${st.class}반 ${st.number || Number(st.sid.slice(-2))}번` : st.sid;
              const label = `${st.name} (${where})`;
              return <button key={st.sid} type="button" data-kdn-bare onClick={() => onSelect(st.sid)}
                title={label} aria-label={label} style={gsTint(st.name)}>{gsInitial(st.name)}</button>;
            })}
          </span>}
        </header>
        {report && !report.current ? <p className="none">{report.grade}학년의 이번 학기 명단이 없습니다.</p>
          : (classmates.length ? classmates : recent).length > 0 ? <div className="kdn-gs-roster">{(classmates.length ? classmates : recent).map(st => { const seen = recent.some(x => x.sid === st.sid); return <button key={st.sid} type="button" data-kdn-bare onClick={() => onSelect(st.sid)} title={`${st.sid} ${waitLabel || "성적 리포트"} 열기`} className={seen ? "is-seen" : ""}><i style={gsTint(st.name)}>{gsInitial(st.name)}</i><b>{st.name}</b><small>{classmates.length ? `${st.number}번` : st.class ? `${st.class}반 ${st.number || ""}번` : st.sid}</small></button>; })}</div>
          : <p className="none">위 검색창에 이름이나 학번을 넣으면 그 학생 화면이 열려요</p>}
      </section>
    </div>
  </section>;
}

// 새 UI 학생 작업 줄: 최근 연 학생(이 브라우저에만 저장, 최대 8명).
const RECENT_STUDENTS_KEY = localYearKey("kd_recent_students_v1");
function readRecentStudents() {
  try { const value = JSON.parse(localStorage.getItem(RECENT_STUDENTS_KEY) || "[]"); return Array.isArray(value) ? value.map(String).slice(0, 8) : []; } catch { return []; }
}
function forgetRecentStudents(sid = null) {
  const next = sid == null ? [] : readRecentStudents().filter(value => value !== String(sid));
  try { localStorage.setItem(RECENT_STUDENTS_KEY, JSON.stringify(next)); } catch { /* localStorage unavailable */ }
  return next;
}
function rememberRecentStudent(sid) {
  const next = [String(sid), ...readRecentStudents().filter(value => value !== String(sid))].slice(0, 8);
  try { localStorage.setItem(RECENT_STUDENTS_KEY, JSON.stringify(next)); } catch { /* localStorage unavailable */ }
  return next;
}

const newBar = {
  wrap: { position: "sticky", top: 68, zIndex: 35, background: "var(--kdn-bg)", borderBottom: "1px solid var(--kdn-line)" },
  inner: { maxWidth: 1240, margin: "0 auto", padding: "14px 24px 0", display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 8 },
  topRow: { display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap" },
  gradePick: { display: "inline-flex", alignItems: "center", gap: 4, minHeight: 46, padding: "0 5px 0 12px", borderRadius: 14, background: "var(--kdn-surface)", border: "1px solid var(--kdn-line)" },
  gradePickLabel: { fontSize: 12.5, fontWeight: 800, color: "var(--kdn-muted)", marginRight: 4 },
  gradePickBtn: { height: 34, padding: "0 12px", borderRadius: 10, border: 0, background: "transparent", color: "var(--kdn-ink-soft)", font: "inherit", fontSize: 14, fontWeight: 800, cursor: "pointer" },
  gradePickOn: { background: "var(--kdn-accent)", color: "var(--kdn-accent-ink)" },
  search: { position: "relative", flex: "0 1 300px", maxWidth: 300, display: "flex", alignItems: "center", gap: 8, minHeight: 46, padding: "0 10px 0 14px", borderRadius: 14, background: "var(--kdn-surface)", border: "1px solid var(--kdn-line)", color: "var(--kdn-muted)" },
  input: { flex: 1, minWidth: 0, border: 0, outline: "none", background: "transparent", color: "var(--kdn-ink)", fontSize: 15, fontWeight: 600 },
  kbd: { minWidth: 24, height: 24, display: "inline-flex", alignItems: "center", justifyContent: "center", borderRadius: 7, border: "1px solid var(--kdn-line)", fontSize: 13, fontWeight: 800, color: "var(--kdn-muted)", fontFamily: "inherit" },
  clear: { width: 30, height: 30, border: 0, borderRadius: 9, background: "var(--kdn-surface-2)", color: "var(--kdn-ink-soft)", display: "inline-flex", alignItems: "center", justifyContent: "center", cursor: "pointer" },
  matches: { position: "absolute", left: 0, right: 0, top: "calc(100% + 6px)", zIndex: 50, padding: 6, borderRadius: 14, background: "var(--kdn-surface)", border: "1px solid var(--kdn-line)", boxShadow: "0 18px 40px rgba(0,0,0,.3)", display: "grid", gap: 2 },
  match: { display: "flex", alignItems: "center", gap: 10, minHeight: 44, padding: "0 12px", border: 0, borderRadius: 10, background: "transparent", color: "var(--kdn-ink)", cursor: "pointer", textAlign: "left" },
  matchFirst: { background: "var(--kdn-surface-2)" },
  matchName: { fontSize: 15, fontWeight: 800 },
  matchMeta: { fontSize: 13.5, fontWeight: 600, color: "var(--kdn-muted)" },
  matchHint: { marginLeft: "auto", fontSize: 12, fontWeight: 800, color: "var(--kdn-muted)" },
  selected: { display: "flex", alignItems: "center", gap: 8, minHeight: 46, padding: "0 6px 0 6px", borderRadius: 999, background: "color-mix(in srgb, var(--kdn-accent) 8%, var(--kdn-surface))", border: "1px solid color-mix(in srgb, var(--kdn-accent) 28%, var(--kdn-line))", boxSizing: "border-box", whiteSpace: "nowrap" },
  selectedAvatar: { width: 32, height: 32, borderRadius: 999, display: "inline-flex", alignItems: "center", justifyContent: "center", background: "linear-gradient(135deg, #ff9a5c, #e2531a)", color: "#ffffff", fontSize: 14, fontWeight: 800, flex: "none" },
  selectedName: { fontSize: 15.5, fontWeight: 800, color: "var(--kdn-ink)", letterSpacing: "-.01em" },
  selectedSid: { fontSize: 13.5, fontWeight: 600, color: "var(--kdn-ink-soft)", fontVariantNumeric: "tabular-nums" },
  selectedMeta: { fontSize: 13, fontWeight: 500, color: "var(--kdn-muted)", paddingLeft: 8, borderLeft: "1px solid var(--kdn-line)" },
  selectedClear: { width: 30, height: 30, marginLeft: "auto", border: 0, borderRadius: 999, background: "transparent", color: "var(--kdn-muted)", display: "inline-flex", alignItems: "center", justifyContent: "center", cursor: "pointer", flex: "none" },
  // 학생 화면 탭: 묶음마다 색 상자를 씌우지 않고, 넉넉한 간격과 회색 작은 묶음 이름으로만 나눈 탭(고른 탭은 강조색 밑줄 하나). 줄이 넘어가도 어색하지 않아요.
  tabs: { display: "flex", alignItems: "stretch", columnGap: 28, flexWrap: "wrap", rowGap: 0, marginBottom: -1 },
  group: { flex: "none", display: "flex", alignItems: "stretch", gap: 2, padding: 0, maxWidth: "100%", boxSizing: "border-box", overflowX: "auto", scrollbarWidth: "none" },
  groupLookup: { bg: "var(--kdn-surface-2)", border: "var(--kdn-line)", label: "#1c4aa8" },
  groupCounsel: { bg: "var(--kdn-surface-2)", border: "var(--kdn-line)", label: "#ad3b0a" },
  groupTeacher: { bg: "var(--kdn-surface-2)", border: "var(--kdn-line)", label: "#17663a" },
  groupLabel: { display: "inline-flex", alignItems: "center", gap: 5, padding: "0 8px 0 0", fontSize: 13, fontWeight: 700, color: "var(--kdn-muted)", whiteSpace: "nowrap" },
  tab: { flex: "none", minHeight: 44, padding: "0 12px", border: 0, borderRadius: 0, background: "transparent", color: "var(--kdn-ink-soft)", fontSize: 15, fontWeight: 650, cursor: "pointer", boxShadow: "inset 0 -2px 0 transparent" },
  tabActive: { color: "var(--kdn-ink)", fontWeight: 800, boxShadow: "inset 0 -2px 0 var(--kdn-accent)" },
};

// 선생님 ZONE 안의 업무 이름(경로 표시용)
const TEACHER_ZONE_MODE_LABELS = { home: "홈", grades: "성적 산출", stamps: "수업 포트폴리오", mock: "모의고사 분석", notice: "공지·수업자료", contacts: "학생 비상연락망", separation: "분리희망학생", records: "생기부 작성", volunteer: "봉사활동", club: "동아리", planner: "내 일정", handover: "업무 인수인계", placement: "반편성 · 분리희망" };
// 선생님 ZONE 메뉴 표시. 새로 바뀐 기능(N)은 적어 둔 날짜까지만 보여 줍니다.
const ZONE_RAIL_NEW = { minimum: "2026-12-18" };
// 최성보 예방지도·추가학습 진행 기간(이번 학기: 학기 시작 ~ 마지막 수업일)
const MINIMUM_WORK = { from: "2026-08-13", to: "2027-01-06" };
const localDateKey = (date = new Date()) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
function recordDeadlineNext(now = new Date()) {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  return RECORD_DEADLINES.map(item => ({ ...item, left: Math.round((new Date(`${item.date}T00:00:00`).getTime() - today) / 86400000) })).find(item => item.left >= 0) || null;
}
export function zoneRailBadge(key, { exam, lastMode, current, plannerPending = 0, now = new Date() } = {}) {
  if (key === "grades" && exam && exam.d > 0 && exam.d <= 30) return { kind: "dday", value: exam.dLabel, title: `${exam.label} ${exam.dLabel}` };
  if (key === "grades" && exam && exam.d <= 0 && exam.checkLeft >= 0) return { kind: "dday", value: exam.checkLeft === 0 ? "오늘" : `D-${exam.checkLeft}`, title: `성적 산출·확인 ${exam.checkEnd.slice(5).replace("-", ".")}까지` };
  if (key === "records") { const next = recordDeadlineNext(now); if (next && next.left <= 30) return { kind: "dday", value: next.left === 0 ? "오늘" : `D-${next.left}`, title: `${next.label}` }; }
  if (key === "planner" && plannerPending > 0) return { kind: "cnt", value: plannerPending, title: `오늘 할 일 ${plannerPending}건` };
  const until = ZONE_RAIL_NEW[key];
  if (until && localDateKey(now) <= until) return { kind: "new", title: "새로 바뀐 기능이 있어요" };
  if (key === lastMode && key !== current) return { kind: "recent", title: "최근에 하던 작업" };
  return null;
}
// 새로고침·화면 모드 바꾸기로 다시 열린 경우에만 보던 업무를 이어서 엽니다(새로 로그인하면 업무 보드부터).
const ZONE_MODES = ["grades", "stamps", "mock", "notice", "contacts", "records", "separation", "placement", "planner", "handover"];
let zoneReloaded = false;
try { zoneReloaded = performance.getEntriesByType?.("navigation")?.[0]?.type === "reload"; } catch { /* performance API unavailable */ }
function zoneOnReload(key) {
  if (!zoneReloaded || !isNewUi()) return "";
  try { return sessionStorage.getItem(key) || ""; } catch { return ""; }
}
function TeacherZoneWorkspace({
  onOpenStudent, recordPlannerSlot, enrolledSubjectsByStudent,
  subjectNames = {},
  onModeChange, modeRequest, onBoard, onOpenMinimum, onEditProfile, gdb, gradeWait, canUseMock = false, mockGradeOptions = [], onOpenAdminData,
  loggedInAdmin, loggedInTeacher, loggedInDepartment, loggedInMonitor,
  viewedTeacher, setViewedTeacher, db, persist, showToast, accounts, persistAccounts,
  grade, setGrade, semester, setSemester, scopeKey, roster, allRosters, enrollments, allowedGrades,
  onUpdateTeacher, onTeacherLogout, onMonitorLogout,
}) {
  const activeTeacher = loggedInTeacher || viewedTeacher || null;
  const actor = activeTeacher || loggedInDepartment || loggedInMonitor || loggedInAdmin || { id: "teacher-zone", name: "선생님" };
  const canUseNotice = !!(loggedInAdmin || loggedInTeacher || loggedInDepartment || loggedInMonitor || viewedTeacher);
  const activeAccessRole = loggedInAdmin ? "admin" : loggedInDepartment ? "department" : loggedInMonitor ? "monitor" : (activeTeacher && normalizedTeacherRole(activeTeacher) === "gradeHead") ? "gradeHead" : "teacher";
  const activeTeacherIsSecondGradeStaff = !!(activeTeacher && teacherRoleGrade(activeTeacher) === "2" && ["homeroom", "gradeHead"].includes(normalizedTeacherRole(activeTeacher)));
  const departmentGrades = loggedInDepartment ? departmentGradeAccess(loggedInDepartment) : [];
  const departmentCanUseSecondGradeTools = !!(loggedInDepartment && (!departmentGrades.length || departmentGrades.includes("2")));
  const canUseGradeDepartmentTools = String(grade) === "2" && !!(loggedInAdmin || departmentCanUseSecondGradeTools || activeTeacherIsSecondGradeStaff);
  // 반편성 분리희망학생: 2학년 학급담임(자기 반 입력)·2학년부장·2학년부 부서 계정(전체 보기)·관리자(전체 보기·입력)만
  // 모든 반 보기: 관리자·2학년 부서·2학년 부장, 그리고 2학년 담임(보기만 전체, 입력·수정은 자기 반만).
  // 반편성·분리희망: 지금 1학년(→2학년)과 2학년(→3학년)을 따로 다뤄요. 그 학년 담임·부장·그 학년 부서는 자기 학년만, 관리자는 모두.
  const deptCanPlacementGrade = g => !!(loggedInDepartment && (!departmentGrades.length || departmentGrades.includes(g)));
  const staffOfGrade = (g, roles = ["gradeHead", "homeroom"]) => !!(activeTeacher && teacherRoleGrade(activeTeacher) === g && roles.includes(normalizedTeacherRole(activeTeacher)));
  const sepViewAllOf = g => !!(loggedInAdmin || deptCanPlacementGrade(g) || staffOfGrade(g));
  const sepHomeroomOf = g => (staffOfGrade(g, ["homeroom"]) && activeTeacher.homeroomClass ? String(activeTeacher.homeroomClass) : "");
  const placementGrades = ["1", "2"].filter(g => sepViewAllOf(g) || sepHomeroomOf(g));
  const [placementGradePick, setPlacementGrade] = useState("");
  const placementGradeFocus = useRef(null);
  const placementGrade = placementGrades.includes(placementGradePick) ? placementGradePick : placementGrades.includes(String(grade)) ? String(grade) : placementGrades[placementGrades.length - 1] || "2";
  const separationViewAll = sepViewAllOf(placementGrade);
  const separationHomeroom = sepHomeroomOf(placementGrade);
  const separationEligible = placementGrades.length > 0;
  // 분리희망·반편성 명단: 그 학년 명단(지금 학기 명단이 비어 있으면 다른 학기)
  const separationRoster = useMemo(() => [`${placementGrade}-${semester}`, `${placementGrade}-sem2`, `${placementGrade}-sem1`].map(key => allRosters?.[key]).find(item => item && Object.keys(item).length) || (String(grade) === placementGrade ? roster : {}) || {}, [allRosters, semester, grade, roster, placementGrade]);
  const canUseSeparation = separationEligible;
  const desktopZone = React.useContext(WorkspaceNavigation);
  const lightNewZone = !!desktopZone || getUiMode() === "light-new";
  const modeStorageKey = `kd_teacher_zone_mode_${actor?.id || actor?.name || "shared"}`;
  const zoneHereKey = modeStorageKey.replace("_mode_", "_here_");
  const [resumeMenu] = useState(() => zoneOnReload(zoneHereKey));
  useEffect(() => { zoneReloaded = false; }, []);
  const [recordJump, setRecordJump] = useState(() => (["volunteer", "club"].includes(resumeMenu) ? { mode: "records", recordTab: resumeMenu, at: 1 } : null));
  const [shownRecordTab, setShownRecordTab] = useState("");
  const recordRequest = recordJump && recordJump.at > (modeRequest?.at || 0) ? recordJump : modeRequest;
  const openRecords = (recordTab = "") => {
    setRecordJump({
      mode: "records",
      recordTab,
      at: Date.now(),
    });
    setWorkspaceMode("records");
  };
  const openWorkspaceMode = mode => { setWorkspaceMode(mode); };
  // 내 일정: 로그인한 본인 것만(관리자가 다른 선생님 화면을 볼 때도 관리자 본인 일정).
  const plannerUser = loggedInTeacher || loggedInDepartment || loggedInMonitor || loggedInAdmin || null;
  const plannerOwner = plannerOwnerOf({ loggedInTeacher, loggedInDepartment, loggedInMonitor, loggedInAdmin });
  // 일정 보내기: 관리자·부서 계정·학년부장. 받는 사람은 선생님 계정 목록.
  const canAssignPlanner = !!(loggedInAdmin || loggedInDepartment || (loggedInTeacher && normalizedTeacherRole(loggedInTeacher) === "gradeHead"));
  const plannerRecipients = useMemo(() => (accounts?.teacher || []).filter(t => t?.id && t?.name).map(t => { const role = normalizedTeacherRole(t); const g = teacherRoleGrade(t); return { owner: `teacher.${t.id}`, name: String(t.name), grade: role === "other" ? "" : g, role, label: role === "homeroom" ? `${g}-${t.homeroomClass} 담임` : role === "gradeHead" ? `${g}학년부장` : "" }; }).sort((a, b) => a.name.localeCompare(b.name, "ko")), [accounts?.teacher]);
  const [workspaceMode, setWorkspaceMode] = useState(() => {
    try {
      const saved = localStorage.getItem(modeStorageKey);
      if (isNewUi()) return plannerResume(plannerOwner) ? "planner" : ["volunteer", "club"].includes(resumeMenu) ? "records" : ZONE_MODES.includes(resumeMenu) ? resumeMenu : "home";
      return saved === "gradeData" ? "contacts" : ["grades", "stamps", "mock", "notice", "contacts", "records", "separation", "placement", "planner", "handover"].includes(saved) ? saved : "grades";
    } catch { return isNewUi() ? "home" : "grades"; }
  });
  const [lastWorkMode] = useState(() => { try { const saved = localStorage.getItem(modeStorageKey); return ["grades", "stamps", "mock", "notice", "contacts", "records", "gradeData", "separation", "placement", "handover"].includes(saved) ? saved : ""; } catch { return ""; } });
  const [visitedWorkspaceModes, setVisitedWorkspaceModes] = useState(() => [workspaceMode]);
  // 업무 인수인계 단계 → 내 일정에 넣기: 내 일정을 열고 날짜·제목을 채운 새 일정 창을 띄워요
  const [plannerDraft, setPlannerDraft] = useState(null);
  React.useLayoutEffect(() => { if (modeRequest?.mode) openWorkspaceMode(modeRequest.mode); if (modeRequest?.placementGrade) setPlacementGrade(String(modeRequest.placementGrade)); }, [modeRequest?.at]); // eslint-disable-line react-hooks/exhaustive-deps
  // 홈에서 성적 산출 단계·과목으로 바로 가기: { step, id, nonce }를 성적 산출 화면에 넘깁니다.
  // 이전에 선택한 계정이나 학기의 과목으로 다시 열리지 않도록 요청도 같은 범위로 제한합니다.
  const gradeScope = (g = grade) => JSON.stringify([activeAccessRole, actor?.id, String(g), semester]);
  const [gradeJump, setGradeJump] = useState(null);
  const openGradeAt = (step, id = "", toGrade = "") => { if (toGrade && String(toGrade) !== String(grade)) setGrade(String(toGrade)); setGradeJump({ step, id, nonce: Date.now(), scope: gradeScope(toGrade || grade) }); setWorkspaceMode("grades"); };
  // 바깥(성적 확인 팝업 등)에서 단계·과목까지 정해 열어 달라고 하면 그대로 이어 줍니다.
  useEffect(() => { if (modeRequest?.step) setGradeJump({ step: modeRequest.step, id: modeRequest.id || "", nonce: modeRequest.at, scope: gradeScope() }); }, [modeRequest?.at]); // eslint-disable-line react-hooks/exhaustive-deps
  const [lastDepartmentToolView, setLastDepartmentToolView] = useState(() => ["contacts", "records", "gradeData"].includes(workspaceMode) ? workspaceMode : "contacts");
  React.useLayoutEffect(() => {
    setVisitedWorkspaceModes(current => current.includes(workspaceMode) ? current : [...current, workspaceMode]);
    if (["contacts", "records", "gradeData"].includes(workspaceMode)) setLastDepartmentToolView(workspaceMode);
  }, [workspaceMode]);
  useEffect(() => {
    if ((!canUseNotice && workspaceMode === "notice") || (!canUseMock && workspaceMode === "mock") || (!canUseGradeDepartmentTools && ["contacts", "gradeData"].includes(workspaceMode)) || (!(activeTeacher || loggedInAdmin || loggedInDepartment) && ["records", "handover"].includes(workspaceMode)) || (!canUseSeparation && ["separation", "placement"].includes(workspaceMode))) setWorkspaceMode("grades");
  }, [canUseNotice, canUseMock, canUseGradeDepartmentTools, canUseSeparation, workspaceMode]);
  const activeMenu = workspaceMode === "records" && ["volunteer", "club"].includes(shownRecordTab) ? shownRecordTab : workspaceMode;
  useEffect(() => { onModeChange?.(activeMenu); }, [activeMenu, onModeChange]);
  useEffect(() => { try { sessionStorage.setItem(zoneHereKey, activeMenu); } catch { /* sessionStorage unavailable */ } }, [zoneHereKey, activeMenu]);
  useEffect(() => {
    if (workspaceMode === "home") return;
    try { localStorage.setItem(modeStorageKey, workspaceMode); } catch { /* localStorage unavailable */ }
  }, [modeStorageKey, workspaceMode]); // eslint-disable-line react-hooks/exhaustive-deps
  const mergedRoster = useMemo(() => {
    const output = {};
    Object.values(allRosters || {}).forEach(value => Object.assign(output, value || {}));
    return Object.keys(output).length ? output : (roster || {});
  }, [allRosters, roster]);
  const hasSubjectAssignments = !!(activeTeacher?.assignments || []).some(item => String(item?.subject || "").trim());
  const visibleGrades = activeAccessRole === "gradeHead"
    ? [gradeHeadGrade(activeTeacher)].filter(Boolean)
    : ((loggedInAdmin || loggedInDepartment || loggedInMonitor || hasSubjectAssignments) ? GRADES : (allowedGrades?.length ? allowedGrades : [grade])).map(String).filter(item => GRADES.includes(item));
  // 왼쪽 메뉴 표시: 마감(D-n) · 새 알림 수 · 최근 작업 · 새로 바뀐 기능
  const { all: plannerAll } = usePlannerData(isNewUi() ? plannerOwner : "");
  const plannerPending = useMemo(() => (plannerAll ? plannerTodayItems(plannerAll).filter(item => !item.done).length : 0), [plannerAll]);
  const zoneExam = examPeriodFromCalendar(db?.academicCalendar);
  // 담임이면 그 학급 시간표(홈의 교시 띠 과목 · 이번 주 시간표에 씀)
  const homeroomGrid = activeTeacher?.homeroomClass ? (db?.timetables?.[`${teacherRoleGrade(activeTeacher) || grade}-${semester}`] || {})[String(Number(activeTeacher.homeroomClass))] || null : null;
  const homeroomLabel = activeTeacher?.homeroomClass ? `${teacherRoleGrade(activeTeacher) || grade}학년 ${Number(activeTeacher.homeroomClass)}반` : "";
  const zoneBadge = key => zoneRailBadge(key, { exam: zoneExam, lastMode: lastWorkMode, current: workspaceMode, plannerPending });
  const noticeContent = loggedInMonitor
    ? <MonitorZoneView monitor={loggedInMonitor} db={db} persist={persist} showToast={showToast} scopeKey={scopeKey} onLogout={onMonitorLogout} />
    : activeTeacher
      ? <TeacherZoneView key={`${scopeKey}-${activeTeacher.id || activeTeacher.name}`} teacher={activeTeacher} db={db} persist={persist} showToast={showToast} scopeKey={scopeKey} grade={grade} roster={roster} enrollments={enrollments} accounts={accounts} persistAccounts={persistAccounts} onUpdateTeacher={onUpdateTeacher} viewingAsAdmin={!!viewedTeacher && !loggedInTeacher} onLogout={onTeacherLogout} />
      : loggedInAdmin
        ? <AdminTeacherPicker accounts={accounts} onSelect={setViewedTeacher} />
        : loggedInDepartment
          ? <div style={styles.warnBanner}><AlertTriangle size={14} /> 부서 계정은 성적 자료와 최성보 현황을 열람할 수 있습니다. 과목 공지 작성은 담당 교사 계정에서 진행해주세요.</div>
          : <div style={styles.warnBanner}><AlertTriangle size={14} /> 공지 관리 권한이 없습니다.</div>;
  // 홈이 뜬 뒤 한가할 때 자주 여는 업무 화면 코드를 미리 받아 둬요(메뉴를 눌렀을 때 바로 열리게).
  useEffect(() => {
    if (!isNewUi()) return undefined;
    const run = () => ["grades", "records", "stamps", "minimum"].forEach(prefetchWork);
    const id = typeof window.requestIdleCallback === "function" ? window.requestIdleCallback(run, { timeout: 4000 }) : window.setTimeout(run, 2500);
    return () => (typeof window.cancelIdleCallback === "function" ? window.cancelIdleCallback(id) : window.clearTimeout(id));
  }, []);
  const zoneGroups = [
    { label: "", items: [{ key: "home", label: lightNewZone ? "업무 보드" : "홈", icon: <HomeIcon size={18} />, active: workspaceMode === "home", onClick: onBoard }] },
    { label: "수업·평가", items: [
      { key: "grades", label: "성적 산출", icon: <FileSpreadsheet size={18} />, active: workspaceMode === "grades", onClick: () => setWorkspaceMode("grades"), onHover: () => prefetchWork("grades"), badge: zoneBadge("grades") },
      onOpenMinimum && { key: "minimum", label: "최소성취수준", external: "최소성취수준 메뉴", icon: <ShieldCheck size={18} />, onClick: onOpenMinimum, onHover: () => prefetchWork("minimum"), badge: zoneBadge("minimum") },
      (activeTeacher || loggedInAdmin) && { key: "stamps", label: "수업 포트폴리오", icon: <ClipboardList size={18} />, active: workspaceMode === "stamps", onClick: () => setWorkspaceMode("stamps"), onHover: () => prefetchWork("stamps"), badge: zoneBadge("stamps") },
      canUseMock && { key: "mock", label: "모의고사 분석", icon: <BarChart3 size={18} />, active: workspaceMode === "mock", onClick: () => setWorkspaceMode("mock"), badge: zoneBadge("mock") },
      canUseNotice && { key: "notice", label: "공지·수업자료", icon: <Megaphone size={18} />, active: workspaceMode === "notice", onClick: () => setWorkspaceMode("notice"), badge: zoneBadge("notice") },
    ] },
    { label: "학생·학년", items: [
      canUseGradeDepartmentTools && { key: "contacts", label: "학생 비상연락망", icon: <Phone size={18} />, active: workspaceMode === "contacts", onClick: () => setWorkspaceMode("contacts"), onHover: () => prefetchWork("contacts"), badge: zoneBadge("contacts") },
      separationEligible && { key: "placement", label: "반편성·분리희망", icon: <LayoutGrid size={18} />, active: ["placement", "separation"].includes(workspaceMode), onClick: () => openWorkspaceMode("placement"), onHover: () => prefetchWork("placement"), badge: zoneBadge("placement") },
    ] },
    { label: "내 업무", items: [
      (activeTeacher || loggedInAdmin || loggedInDepartment) && { key: "records", label: "생기부 작성", icon: <BookOpen size={18} />, active: activeMenu === "records", onClick: () => openRecords(), onHover: () => prefetchWork("records"), badge: zoneBadge("records") },
      (activeTeacher || loggedInAdmin || loggedInDepartment) && { key: "volunteer", label: "봉사활동", icon: <CheckCheck size={18} />, active: activeMenu === "volunteer", onClick: () => openRecords("volunteer"), onHover: () => prefetchWork("records") },
      (activeTeacher || loggedInAdmin || loggedInDepartment) && { key: "club", label: "동아리", icon: <Users size={18} />, active: activeMenu === "club", onClick: () => openRecords("club"), onHover: () => prefetchWork("records") },
      (activeTeacher || loggedInAdmin || loggedInDepartment) && { key: "handover", label: "업무 인수인계", icon: <ArrowLeftRight size={18} />, active: workspaceMode === "handover", onClick: () => setWorkspaceMode("handover"), onHover: () => prefetchWork("handover"), badge: zoneBadge("handover") },
      plannerOwner && { key: "planner", label: "내 일정", icon: <CalendarDays size={18} />, active: workspaceMode === "planner", onClick: () => setWorkspaceMode("planner"), badge: zoneBadge("planner") },
    ] },
  ];
  const zoneItems = new Map(zoneGroups.flatMap(group => group.items).filter(Boolean).map(item => [item.key, item]));
  const zoneRail = isNewUi() ? <WorkRail compact={lightNewZone} label="선생님 ZONE 메뉴" groups={lightNewZone ? [
    zoneGroups[0],
    ...zoneDirectory.map(([label,keys]) => ({label, items: keys.map(key => zoneItems.get(key))})),
  ] : zoneGroups} footer={<div className="kdr-scope"><span className="kdr-h">{WORK_YEAR}학년도</span><div className="kdr-sel">
    <select aria-label="보는 학년" value={String(grade)} onChange={event => setGrade(event.target.value)}>{visibleGrades.map(item => <option key={item} value={item}>{item}학년</option>)}</select>
    {setSemester && <select aria-label="보는 학기" value={semester} onChange={event => setSemester(event.target.value)}><option value="sem1">1학기</option><option value="sem2">2학기</option></select>}
  </div></div>} /> : null;
  return <div className="kdr-page" data-ln-zone={lightNewZone ? workspaceMode : undefined} style={styles.body}>
    {zoneRail}
    {getUiMode() === "light-new" && <LightNewTransition section="teacherZone" view={workspaceMode} />}
    <div className="no-print kd-tz-toolbar" style={teacherZoneWorkspaceStyles.toolbar}>
      <div className="kd-tz-tabs" style={teacherZoneWorkspaceStyles.modeTabs}>
        {isNewUi() && <div className="kd-tz-group" data-tone="home" style={teacherZoneWorkspaceStyles.modeGroup}><small className="kd-tz-label" style={teacherZoneWorkspaceStyles.modeGroupLabel}>&nbsp;</small><div className="kd-tz-row" style={teacherZoneWorkspaceStyles.modeRow}>
            {isNewUi() && <button type="button" data-kdn-bare className="kd-tz-tab" onClick={() => setWorkspaceMode("home")} aria-current={workspaceMode === "home" ? "page" : undefined} style={{ ...teacherZoneWorkspaceStyles.modeButton, ...(workspaceMode === "home" ? teacherZoneWorkspaceStyles.modeButtonActive : {}) }}><LayoutGrid size={15} /> {lightNewZone ? "업무 보드" : "홈"}</button>}
        </div></div>}
        {true && <div className="kd-tz-group" data-tone="class" style={teacherZoneWorkspaceStyles.modeGroup}>
          <small className="kd-tz-label" style={teacherZoneWorkspaceStyles.modeGroupLabel}>수업·평가</small>
          <div className="kd-tz-row" style={teacherZoneWorkspaceStyles.modeRow}>
            <button type="button" data-kdn-bare className="kd-tz-tab" onClick={() => setWorkspaceMode("grades")} aria-current={workspaceMode === "grades" ? "page" : undefined} style={{ ...teacherZoneWorkspaceStyles.modeButton, ...(workspaceMode === "grades" ? teacherZoneWorkspaceStyles.modeButtonActive : {}) }}><FileSpreadsheet size={15} /> 성적 산출</button>
            {onOpenMinimum && <button type="button" data-kdn-bare className="kd-tz-tab" onClick={onOpenMinimum} title="최소성취수준 화면으로 이동" style={teacherZoneWorkspaceStyles.modeButton}><ShieldCheck size={15} /> 최성보 ↗</button>}
            {(activeTeacher || loggedInAdmin) && <button type="button" data-kdn-bare className="kd-tz-tab" onClick={() => setWorkspaceMode("stamps")} aria-current={workspaceMode === "stamps" ? "page" : undefined} style={{ ...teacherZoneWorkspaceStyles.modeButton, ...(workspaceMode === "stamps" ? teacherZoneWorkspaceStyles.modeButtonActive : {}) }}><ClipboardList size={15} /> 수업 포트폴리오</button>}
            {canUseMock && <button type="button" data-kdn-bare className="kd-tz-tab" onClick={() => setWorkspaceMode("mock")} aria-current={workspaceMode === "mock" ? "page" : undefined} style={{ ...teacherZoneWorkspaceStyles.modeButton, ...(workspaceMode === "mock" ? teacherZoneWorkspaceStyles.modeButtonActive : {}) }}><BarChart3 size={15} /> 모의고사 분석</button>}
            {canUseNotice && <button type="button" data-kdn-bare className="kd-tz-tab" onClick={() => setWorkspaceMode("notice")} aria-current={workspaceMode === "notice" ? "page" : undefined} style={{ ...teacherZoneWorkspaceStyles.modeButton, ...(workspaceMode === "notice" ? teacherZoneWorkspaceStyles.modeButtonActive : {}) }}><Megaphone size={15} /> 공지·수업자료</button>}
          </div>
        </div>}
        {(canUseGradeDepartmentTools || separationEligible) && <div className="kd-tz-group" data-tone="student" style={teacherZoneWorkspaceStyles.modeGroup}>
          <small className="kd-tz-label" style={teacherZoneWorkspaceStyles.modeGroupLabel}>학생·학년</small>
          <div className="kd-tz-row" style={teacherZoneWorkspaceStyles.modeRow}>
            {canUseGradeDepartmentTools && <button type="button" data-kdn-bare className="kd-tz-tab" onClick={() => setWorkspaceMode("contacts")} aria-current={workspaceMode === "contacts" ? "page" : undefined} style={{ ...teacherZoneWorkspaceStyles.modeButton, ...(workspaceMode === "contacts" ? teacherZoneWorkspaceStyles.modeButtonActive : {}) }}><Users size={15} /> 학생 비상연락망</button>}
            {separationEligible && <button type="button" data-kdn-bare className="kd-tz-tab" onClick={() => openWorkspaceMode("placement")} aria-current={["placement", "separation"].includes(workspaceMode) ? "page" : undefined} style={{ ...teacherZoneWorkspaceStyles.modeButton, ...(["placement", "separation"].includes(workspaceMode) ? teacherZoneWorkspaceStyles.modeButtonActive : {}) }}><LayoutGrid size={15} /> 반편성 · 분리희망</button>}
          </div>
        </div>}
        {(plannerOwner || activeTeacher || loggedInAdmin || loggedInDepartment) && <div className="kd-tz-group" data-tone="work" style={teacherZoneWorkspaceStyles.modeGroup}>
          <small className="kd-tz-label" style={teacherZoneWorkspaceStyles.modeGroupLabel}>내 업무</small>
          <div className="kd-tz-row" style={teacherZoneWorkspaceStyles.modeRow}>
            {(activeTeacher || loggedInAdmin || loggedInDepartment) && <button type="button" data-kdn-bare className="kd-tz-tab" onClick={() => setWorkspaceMode("records")} aria-current={workspaceMode === "records" ? "page" : undefined} style={{ ...teacherZoneWorkspaceStyles.modeButton, ...(workspaceMode === "records" ? teacherZoneWorkspaceStyles.modeButtonActive : {}) }}><BookOpen size={15} /> 생기부 작성</button>}
            {(activeTeacher || loggedInAdmin || loggedInDepartment) && <button type="button" data-kdn-bare className="kd-tz-tab" onClick={() => setWorkspaceMode("handover")} aria-current={workspaceMode === "handover" ? "page" : undefined} style={{ ...teacherZoneWorkspaceStyles.modeButton, ...(workspaceMode === "handover" ? teacherZoneWorkspaceStyles.modeButtonActive : {}) }}><ArrowLeftRight size={15} /> 업무 인수인계</button>}
            {plannerOwner && <button type="button" data-kdn-bare className="kd-tz-tab" onClick={() => setWorkspaceMode("planner")} aria-current={workspaceMode === "planner" ? "page" : undefined} style={{ ...teacherZoneWorkspaceStyles.modeButton, ...(workspaceMode === "planner" ? teacherZoneWorkspaceStyles.modeButtonActive : {}) }}><CalendarDays size={15} /> 내 일정</button>}
          </div>
        </div>}
      </div>
      <div className="kd-tz-scope kd-tz-group" style={teacherZoneWorkspaceStyles.gradeGroup}>
        <small className="kd-tz-label" style={teacherZoneWorkspaceStyles.modeGroupLabel}>{WORK_YEAR}학년도</small>
        <div className="kd-tz-sel">
          <select aria-label="보는 학년" value={String(grade)} onChange={event => setGrade(event.target.value)}>{visibleGrades.map(item => <option key={item} value={item}>{item}학년</option>)}</select>
          {setSemester && <select aria-label="보는 학기" value={semester} onChange={event => setSemester(event.target.value)}><option value="sem1">1학기</option><option value="sem2">2학기</option></select>}
        </div>
      </div>
    </div>
    {workspaceMode === "home" && <TeacherZoneHome desktopZone={!!desktopZone} key={modeRequest?.mode === "home" ? modeRequest.at : "board"} subjectNames={subjectNames} homeroomGrid={homeroomGrid} homeroomLabel={homeroomLabel} zoneBadge={zoneBadge} plannerOwner={plannerOwner} onOpenPlanner={() => setWorkspaceMode("planner")} calendar={db?.academicCalendar} actor={actor} activeTeacher={activeTeacher} grade={grade} lastMode={lastWorkMode} canUseMock={canUseMock} canUseNotice={canUseNotice} canUseDept={canUseGradeDepartmentTools} canUseSeparation={separationEligible} canUsePlacement={!!separationEligible} canUseHandover={!!(activeTeacher || loggedInAdmin || loggedInDepartment)} isAdmin={!!loggedInAdmin} onOpen={lightNewZone ? mode => mode === "records" ? openRecords() : openWorkspaceMode(mode) : openWorkspaceMode} onRecordTab={openRecords} onOpenMinimum={onOpenMinimum}  onEditProfile={onEditProfile} onOpenGrade={openGradeAt} workspaces={db?.teacherGradeWorkspaces} semester={semester} />}
    {visitedWorkspaceModes.includes("grades") && (activeAccessRole !== "gradeHead" || headsGrade(activeTeacher, grade)) && <div style={{ display: workspaceMode === "grades" ? "block" : "none" }} aria-hidden={workspaceMode !== "grades"}>
      <DeferredPanel label="성적 산출 도구"><TeacherGradeAnalyzer onOpenStudent={onOpenStudent} key={gradeScope()} enrolledSubjectsByStudent={enrolledSubjectsByStudent} teacher={actor} teacherAccounts={accounts?.teacher || []} roster={roster} semesterData={gdb?.semesterData} grade={grade} semester={semester} showToast={showToast} db={db} persist={persist}
        accessRole={activeAccessRole}
        homeroomClass={activeTeacher?.homeroomClass || ""}
        jumpRequest={gradeJump?.scope === gradeScope() ? gradeJump : null}
        canViewAllSubjects={!!(loggedInAdmin || loggedInDepartment || loggedInMonitor || (activeTeacher && ["homeroom","gradeHead"].includes(normalizedTeacherRole(activeTeacher))))} /></DeferredPanel>
    </div>}
    {(activeTeacher || loggedInAdmin) && visitedWorkspaceModes.includes("stamps") && <div style={{ display: workspaceMode === "stamps" ? "block" : "none" }} aria-hidden={workspaceMode !== "stamps"}>
      {activeTeacher
        ? <DeferredPanel label="수업 포트폴리오"><LessonStamps key={`ls-${grade}-${semester}-${activeTeacher.id || ""}`} teacher={activeTeacher} accounts={accounts} db={db} grade={grade} semester={semester} showToast={showToast} onEditProfile={onEditProfile} /></DeferredPanel>
        // 관리자: 수업 포트폴리오는 선생님 담당 과목별이라, 볼 선생님을 먼저 고릅니다.
        : <AdminOwnTeacher accounts={accounts} admin={loggedInAdmin} onSelect={setViewedTeacher} />}
    </div>}
    {canUseMock && visitedWorkspaceModes.includes("mock") && <div style={{ display: workspaceMode === "mock" ? "block" : "none" }} aria-hidden={workspaceMode !== "mock"}>
      {gdb
        ? <DeferredPanel label="모의고사 분석"><MockAnalysisPanel gdb={gdb} roster={mergedRoster} currentGrade={mockGradeOptions.includes(String(grade)) ? String(grade) : (mockGradeOptions[0] || String(grade))} onGradeChange={value => setGrade(String(value))} gradeOptions={mockGradeOptions} onOpenData={onOpenAdminData} /></DeferredPanel>
        : gradeWait}
    </div>}
    {canUseNotice && visitedWorkspaceModes.includes("notice") && <div style={{ display: workspaceMode === "notice" ? "block" : "none" }} aria-hidden={workspaceMode !== "notice"}>{noticeContent}</div>}
    {plannerOwner && workspaceMode === "planner" && <TeacherPlanner initialDate={modeRequest?.plannerDate} initialDraft={plannerDraft && !((modeRequest?.draft || modeRequest?.plannerDate) && modeRequest.at > plannerDraft.nonce) ? plannerDraft : (modeRequest?.draft ? { ...modeRequest.draft, nonce: modeRequest.at } : null)} owner={plannerOwner} ownerName={plannerUser?.name || ""} calendar={db?.academicCalendar} showToast={showToast} canAssign={canAssignPlanner} recipients={plannerRecipients} />}
    {canUseSeparation && ["placement", "separation"].includes(workspaceMode) && <DeferredPanel label="반편성">
      <ClassPlacement key={`pl-${placementGrade}`} grade={placementGrade} gradeOptions={placementGrades} gradeFocus={placementGradeFocus} onGradeChange={setPlacementGrade} roster={separationRoster} actor={actor} homeroomClass={separationHomeroom} canManage={!!(loggedInAdmin || deptCanPlacementGrade(placementGrade) || staffOfGrade(placementGrade, ["gradeHead"]))} showToast={showToast}
      initialView={workspaceMode === "separation" ? "sep" : ""} viewRequest={workspaceMode === "separation" ? 1 : 0}
      separation={<DeferredPanel label="분리희망 입력"><ClassSeparationTool key={`sep-${placementGrade}`} grade={placementGrade} roster={separationRoster} homeroomClass={separationHomeroom} canViewAll={separationViewAll} canEditAll={!!loggedInAdmin} actor={actor} showToast={showToast} /></DeferredPanel>} /></DeferredPanel>}
    {canUseGradeDepartmentTools && visitedWorkspaceModes.some(mode => ["contacts", "gradeData"].includes(mode)) && <div style={{ display: ["contacts", "gradeData"].includes(workspaceMode) ? "block" : "none" }} aria-hidden={!(["contacts", "gradeData"].includes(workspaceMode))}>
      <DeferredPanel label="학년부 도구"><GradeDepartmentTools view={lastDepartmentToolView === "records" ? "contacts" : lastDepartmentToolView} db={db} persist={persist} showToast={showToast} actor={actor} accessRole={activeAccessRole} homeroomClass={activeTeacher?.homeroomClass || ""} /></DeferredPanel>
    </div>}
    {(activeTeacher || loggedInAdmin || loggedInDepartment) && workspaceMode === "handover" && <DeferredPanel label="업무 인수인계"><Handover onAddToPlanner={plannerOwner ? draft => { setPlannerDraft({ ...draft, nonce: Date.now() }); openWorkspaceMode("planner"); } : null} actor={loggedInTeacher || loggedInDepartment || loggedInAdmin || actor} accounts={accounts} isTeacher={!!loggedInTeacher} canManage={!!(loggedInAdmin || loggedInDepartment || (loggedInTeacher && normalizedTeacherRole(loggedInTeacher) === "gradeHead"))} canEditStructure={!!(loggedInAdmin || loggedInDepartment || loggedInTeacher)} showToast={showToast} /></DeferredPanel>}
    {(activeTeacher || loggedInAdmin || loggedInDepartment) && visitedWorkspaceModes.includes("records") && <div style={{ display: workspaceMode === "records" ? "block" : "none" }} aria-hidden={workspaceMode !== "records"}>
      <DeferredPanel label={recordRequest?.recordTab==="volunteer"?"봉사활동":recordRequest?.recordTab==="club"?"동아리":"생기부 작성"}><RecordWriter onEditProfile={onEditProfile} plannerSlot={workspaceMode === "records" ? recordPlannerSlot : undefined} tabRequest={recordRequest} onTabChange={setShownRecordTab} teacher={activeTeacher} isAdmin={!!loggedInAdmin || (!!loggedInDepartment && !activeTeacher)} readOnly={!!loggedInDepartment && !loggedInAdmin && !activeTeacher} accounts={accounts} db={db} grade={grade} semester={semester} actor={actor} showToast={showToast}
        legacy={canUseGradeDepartmentTools ? <GradeDepartmentTools view="records" db={db} persist={persist} showToast={showToast} actor={actor} accessRole={activeAccessRole} homeroomClass={activeTeacher?.homeroomClass || ""} /> : null} /></DeferredPanel>
    </div>}
  </div>;
}

// 새 UI 선생님 ZONE 홈: 쓸 수 있는 업무를 카드로 모으고, 마지막으로 하던 업무를 '이어서 하기'로 강조합니다.
// 홈 '결과 바로 보기': 이번 학기 학교 공동본 중 내 과목(관리자는 전부). 담당 과목 이름은 띄어쓰기·로마숫자만 맞춰 비교합니다.
const zoneSubjectKey = value => String(value || "").normalize("NFC").replace(/Ⅰ/g, "1").replace(/Ⅱ/g, "2").replace(/[\s·ㆍ()]/g, "").toLowerCase();
function myGradeWorkspaces(workspaces, teacher, grade, semester, isAdmin) {
  const year = WORK_YEAR;
  const semNo = String(semester) === "sem2" ? 2 : 1;
  const mine = (teacher?.assignments || []).map(item => zoneSubjectKey(item?.subject)).filter(Boolean);
  return Object.values(workspaces || {})
    .filter(ws => ws?.id && (!grade || String(ws.grade || "") === String(grade)) && (!ws.year || Number(ws.year) === year) && (!ws.semester || Number(ws.semester) === semNo))
    .filter(ws => {
      if (isAdmin) return true;
      if (staffRoleOf(teacher) === "gradeHead") return headsGrade(teacher, ws.grade);
      return ws.ownerId === teacher?.id || (ws.editorIds || []).includes(teacher?.id) || mine.some(key => { const own = zoneSubjectKey(ws.subject); return own && (own === key || own.includes(key) || key.includes(own)); });
    })
    // 최근에 고친 과목 먼저
    .sort((a, b) => String(b.updatedAt || "").localeCompare(String(a.updatedAt || "")) || String(a.subject || "").localeCompare(String(b.subject || ""), "ko"));
}
// 학년별로 묶기: [[학년, [작업…]], …] (학년 순)
const groupByGrade = list => Array.from(list.reduce((map, ws) => { const g = String(ws.grade || ""); if (!map.has(g)) map.set(g, []); map.get(g).push(ws); return map; }, new Map())).sort((a, b) => Number(a[0]) - Number(b[0]));

// 업데이트 확인은 사용자가 직접 확인한 경우에만 이 브라우저에 기록한다.
function PatchNotesPopup({ userKey, audience }) {
  const seenKey = `kd_patch_seen_${userKey || "anon"}`;
  const [seen, setSeen] = useState(() => { try { return JSON.parse(localStorage.getItem(seenKey) || "[]"); } catch { return []; } });
  const notes = activePatchNotes({ notes: [currentRelease, previousRelease, ...PATCH_NOTES], audience, seen: Array.isArray(seen) ? seen : [] });
  const close = () => {
    // 본 안내 id는 넉넉히 기억해요. 하루에 안내가 많으면(40개 넘게) 일부를 잊어서 팝업이 닫히지 않던 문제를 막아요.
    const next = Array.from(new Set([...(Array.isArray(seen) ? seen : []), ...notes.map(note => note.id)])).slice(-Math.max(200, notes.length));
    try { localStorage.setItem(seenKey, JSON.stringify(next)); } catch { /* 저장 못 해도 이번엔 닫힘 */ }
    setSeen(next);
  };
  if (!userKey || !notes.length) return null;
  const groups = groupPatchNotes(notes);
  const fmtDay = value => String(value || "").replace(/^(\d{4})-(\d{2})-(\d{2})$/, (_, y, m, d) => `${Number(m)}월 ${Number(d)}일`);
  const days = Array.from(new Set(notes.map(note => note.date)));
  return <Updates groups={groups} days={days.map(fmtDay)} count={notes.length} close={close} />;
}

// 모의고사 성적이 새로 올라오면(7일 안) 선생님에게 한 번 알려 줍니다. 회차·저장 시각마다 한 번만 떠요.
function MockUploadPopup({ mockData, userKey, onOpen }) {
  const closeAll = useCloseNotices();
  const latest = latestMockUpload(mockData);
  const seenKey = latest ? `kd_mock_seen_${userKey || "staff"}_${latest.dataKey}_${latest.at}` : "";
  const [seen, setSeen] = useState(false);
  const already = (() => { if (!seenKey) return true; try { return localStorage.getItem(seenKey) === "1"; } catch { return false; } })();
  if (!latest || already || seen) return null;
  const close = () => { try { localStorage.setItem(seenKey, "1"); } catch { /* 저장 못 해도 이번엔 닫힘 */ } setSeen(true); };
  const date = new Date(latest.at);
  return <NoticeItem kind="mock" title={`${latest.label} 모의고사 성적`} detail={`${date.getMonth()+1}월 ${date.getDate()}일 반영`}>
    <p>{latest.entryYear ? `${latest.entryYear}년 입학생 · ` : ""}{latest.count}명의 성적이 올라왔습니다. 등급 분포와 반별 평균, 미응시 학생을 확인하세요.</p>
    <div className="ki-actions">
      <button type="button" data-kdn-bare onClick={close}>확인했어요</button>
      <button type="button" data-kdn-bare className="ki-main" onClick={() => { closeAll(); onOpen?.(latest); }}>모의고사 분석 보기 <ArrowRight size={15}/></button>
    </div>
  </NoticeItem>;
}

// 성적 확인 기간(정기시험이 끝난 뒤 D+6까지) 팝업: 내 과목 결과로 바로 가는 버튼을 학년별로 보여 줍니다. 하루 한 번, '오늘 그만 보기'로 닫을 수 있어요.
function GradeCheckPopup({ calendar, workspaces, teacher, isAdmin, semester, userKey, onOpen, homeroomClass = "", homeroomGrade = "", onOpenClassExam }) {
  const closeAll = useCloseNotices();
  const exam = examPeriodFromCalendar(calendar);
  const today = new Date();
  const dayKey = `kd_grade_check_popup_${userKey || "staff"}_${today.getFullYear()}-${today.getMonth() + 1}-${today.getDate()}`;
  const [hidden, setHidden] = useState(() => { try { return localStorage.getItem(dayKey) === "1"; } catch { return false; } });
  // '산출 끝났어요'를 누르면 이번 시험(시작일 기준) 동안은 다시 띄우지 않습니다.
  const doneKey = `kd_grade_check_done_${userKey || "staff"}_${exam?.date || ""}`;
  const [doneHidden, setDoneHidden] = useState(() => { try { return !!exam?.date && localStorage.getItem(doneKey) === "1"; } catch { return false; } });
  // 성적 확인 기간 팝업은 시험이 끝난 다음 날부터 다음 주 수요일(성적 확인 기간 끝)까지만 띄웁니다.
  if (!exam || exam.phase !== "after" || hidden || doneHidden) return null;
  const mineAll = myGradeWorkspaces(workspaces, teacher, null, semester, isAdmin);
  // 담당 과목을 모두 시험 뒤에 저장했으면(성적 산출 끝) 띄우지 않습니다.
  // 성적을 직접 산출하는 선생님에게만 띄웁니다(관리자·부서 계정은 담당 과목이 없어 '산출 끝'을 알 수 없으므로 띄우지 않음).
  if (!teacher) return null;
  const ownSubjects = (teacher.assignments || []).map(item => item?.subject).filter(Boolean);
  const ownWorkspaces = mineAll.filter(ws => ws.ownerId === teacher.id || (ws.editorIds || []).includes(teacher.id));
  const checkSubjects = ownSubjects.length ? ownSubjects : ownWorkspaces.map(ws => ws.subject);
  if (!checkSubjects.length) return null;
  if (gradeCheckDone(checkSubjects, mineAll, exam.endDate || exam.date)) return null;
  const groups = groupByGrade(mineAll);
  const markDone = () => { try { localStorage.setItem(doneKey, "1"); } catch { /* 저장 못 해도 이번엔 닫힘 */ } setDoneHidden(true); };
  // 학급담임: 우리 반 정기시험 결과(반별 성적 › 정기시험 전 과목)로 바로
  const headGrade = gradeHeadGrade(teacher);
  const classGrade = headGrade || (homeroomClass && homeroomGrade);
  const classExamCount = classGrade ? myGradeWorkspaces(workspaces, null, classGrade, semester, true).length : 0;
  const hideToday = () => { try { localStorage.setItem(dayKey, "1"); } catch { /* 저장 못 해도 이번엔 닫힘 */ } setHidden(true); };
  const go = (step, id, grade) => { closeAll(); onOpen?.(step, id, grade); };
  return <NoticeItem kind="grade" title="성적 확인 기간입니다" detail={`${exam.label} ${exam.dLabel}`}>
    {classGrade && onOpenClassExam && <div className="kdn-gcp-class">
        <div><b>{headGrade ? headGrade + "학년 전체 반" : `우리 반(${homeroomGrade}학년 ${homeroomClass}반)`} 정기시험 결과</b><span>{classExamCount ? `선생님들이 저장한 ${classExamCount}과목 점수·참고 등급을 학생별로 한 표에` : "아직 저장된 과목이 없어요. 과목 선생님들이 저장하면 여기서 볼 수 있어요."}</span></div>
        <button type="button" data-kdn-bare onClick={() => { closeAll(); onOpenClassExam(); }}>반별 성적 열기 <ArrowRight size={14} /></button>
      </div>}
      {!(classGrade && !groups.length) && (groups.length ? <div className="kdn-gcp-groups">{groups.map(([grade, list]) => <div key={grade} className="kdn-gcp-row"><small>{grade}학년</small><div>{list.slice(0, 8).map(ws => <button key={ws.id} type="button" data-kdn-bare onClick={() => go(3, ws.id, grade)}>{ws.subject}<ArrowRight size={13} /></button>)}</div></div>)}</div>
        : <p className="kdn-gcp-empty">이번 학기 학교 공동 저장한 과목이 아직 없어요. 성적 산출에서 지필 파일을 올려 주세요.</p>)}
    <div className="ki-actions">
      <button type="button" data-kdn-bare onClick={markDone} title="이번 시험 기간에는 다시 띄우지 않습니다">산출 끝났어요</button>
      <button type="button" data-kdn-bare onClick={hideToday}>오늘 그만 보기</button>
      <button type="button" data-kdn-bare className="ki-main" onClick={() => go(groups.length ? 3 : 1, groups[0]?.[1]?.[0]?.id || "", groups[0]?.[0] || "")}>성적 산출 열기 <ArrowRight size={15}/></button>
    </div>
  </NoticeItem>;
}

function TeacherZoneHome({ desktopZone, subjectNames = {}, homeroomGrid = null, homeroomLabel = "", zoneBadge = () => null, plannerOwner = "", onOpenPlanner, calendar, actor, activeTeacher, grade, lastMode, canUseMock = false, canUseNotice, canUseDept, canUseSeparation = false, canUsePlacement = false, canUseHandover = false, isAdmin, onOpen, onRecordTab, onOpenMinimum, onEditProfile, onOpenGrade, workspaces, semester }) {
  const { all: plannerAll } = usePlannerData(plannerOwner || "");
  const [zoneSel, setZoneSel] = useState("");
  const [zoneTab, setZoneTab] = useState("");
  const myResults = myGradeWorkspaces(workspaces, activeTeacher, grade, semester, isAdmin);
  const exam = examPeriodFromCalendar(calendar);
  const homeroom = activeTeacher?.homeroomClass ? `${grade}학년 ${activeTeacher.homeroomClass}반 담임` : isAdmin ? "관리자" : `${grade}학년`;
  const cards = [
    { key: "grades", icon: <FileSpreadsheet size={20} />, tone: "#c2410c", soft: "#fff0e6", title: "성적 산출 · 최성보", tag: "학기말", text: "NEIS 지필·수행 파일을 올려 반영비율대로 학기말 성적을 계산합니다.", points: ["① 파일 업로드 → ② 산출 기준 → ③ 결과 확인", "개인 임시 저장 · 학교 공동 저장"], primary: "성적 산출 열기", show: true },
    { key: "stamps", icon: <ClipboardList size={20} />, tone: "#c2410c", soft: "#fff0e6", title: "수업 포트폴리오", tag: "수업마다", text: "학생 명단·이동수업 출석부로 차시마다 도장을 찍고, 도장판·오답노트 등 여러 항목으로 포트폴리오를 채점하고 최성보까지 봅니다.", points: ["학생 × 차시 도장판 · 찍은 시각 기록", "포트폴리오 채점 · 최성보 판정"], primary: "도장 찍기", show: !!(activeTeacher || isAdmin) },
    { key: "mock", icon: <BarChart3 size={20} />, tone: "#1d4ed8", soft: "#e0ecff", title: "모의고사 분석", tag: "회차별", text: "회차별 모의고사 등급 분포와 반별 평균, 학생별 성적을 봅니다.", points: ["과목별 등급 분포 · 반별 평균", "미응시 학생 확인"], primary: "분석 보기", show: canUseMock },
    { key: "notice", icon: <Megaphone size={20} />, tone: "#1d4ed8", soft: "#e0ecff", title: "공지·수업자료", tag: "학생에게 전달", text: "담당 반 학생에게 공지·제출·신청 안내와 수업자료를 보냅니다.", points: ["마감일 · 첨부파일 · 읽음 확인", "과목별 · 반별 대상 선택"], primary: "공지 쓰기", show: canUseNotice },
    { key: "contacts", icon: <Users size={20} />, tone: "#0e7490", soft: "#dff4f7", title: "학생 비상연락망", tag: "2학년부", text: "학교에 반영된 2학년 비상연락망을 반별로 확인합니다.", points: ["반·번호·이름으로 찾기", "자료 관리에서 반영한 최신본"], primary: "연락망 보기", show: canUseDept },
    { key: "placement", icon: <LayoutGrid size={20} />, tone: "#1d4ed8", soft: "#e0ecff", title: "반편성 · 분리희망", tag: "새 학년 반", text: "분리희망학생을 입력하고, 반편성 결과를 올려 새 반 명단 · 이동 · 분리희망 반영을 확인합니다.", points: ["분리희망 입력 · 학교 양식 엑셀", "원반 과목 안에서 이동 · 검토 표시 · 결과 엑셀"], primary: "반편성 열기", show: canUsePlacement },
    { key: "records", icon: <BookOpen size={20} />, tone: "#6d28d9", soft: "#ede9fe", title: "생기부 작성", tag: "담임·교과", text: "학급담임은 자율·자치·진로·행발을, 교과담임은 반·분반별 과세특을 씁니다.", points: ["나이스 바이트 · 기재요령 점검", "자동 저장 · 인쇄·엑셀"], primary: "생기부 작성 열기", show: true },
    { key: "handover", icon: <ArrowLeftRight size={20} />, tone: "#0f766e", soft: "#dcf3ef", title: "업무 인수인계", tag: "부서별", text: "맡은 업무를 타임라인으로 정리하고 시트·파일·코멘트를 남겨 다음 담당에게 넘깁니다.", points: ["부서별 업무분장 · 내 담당", "달별 타임라인 · 자료함 · 코멘트"], primary: "업무 인수인계 열기", show: canUseHandover },
  ].filter(card => card.show);
  // 정기시험 기간: 성적 산출을 맨 앞(크게), 최성보 현황을 바로 옆에 둡니다.
  if (exam) { const rank = key => key === "grades" ? 0 : key === "minimum" ? 1 : 2; cards.sort((a, b) => rank(a.key) - rank(b.key)); }
  // 카드: 흰 카드 + 아이콘·제목·태그 한 줄 + 한 줄 설명 + 바로가기. 장식 그림은 빼고(업무 화면은 중립색 + 강조색 하나) 카드 전체가 버튼입니다.
  const SHORT = { grades: ["학기말 성적 계산 · 최소성취수준 점검", "classGrades", "il-classGrades"], stamps: ["차시별 도장·포트폴리오 채점·최성보", "grades", "il-grades"], notice: ["학생에게 공지·수업자료 보내기", "notice", "il-grades"], contacts: ["반별 비상연락망 확인", "contacts", "il-timetable"], mock: ["회차별 등급 분포 · 반별 평균", "classGrades", "il-classGrades"], records: ["진로 활동 배정 · 소감문 정리", "records", "il-teacherZone"], handover: ["업무 타임라인 · 자료 · 코멘트 남기기", "folder", "il-admin"], separation: ["반편성 분리희망학생 입력", "contacts", "il-minimumAchievement"], placement: ["새 반 명단 · 이동 · 분리희망 확인", "contacts", "il-timetable"], gradeData: ["업무 파일을 학교 자료로 반영", "folder", "il-admin"], minimum: ["주의·미도달 학생 확인", "minimum", "il-minimumAchievement"] };
  const stepIndex = exam ? (exam.phase === "before" ? 0 : exam.phase === "today" ? 1 : 2) : -1;
  const tip = exam ? (exam.phase === "before" ? "시험 전 · 반영비율과 산출 기준을 미리 확인해 두세요." : exam.phase === "today" ? "시험 기간 · 결시자 인정점 입력을 준비하세요." : "시험 후 · 지필 파일을 올려 등급과 학기말 성적을 산출하세요.") : "";
  // 할 일·마감: 생기부 마감 · 오늘 일정 · 담당 과목 안내를 한 카드의 줄로 모읍니다(따로 띠를 여러 개 쌓지 않게).
  const nowDate = new Date();
  const todayStart = new Date(nowDate.getFullYear(), nowDate.getMonth(), nowDate.getDate()).getTime();
  const deadlines = RECORD_DEADLINES.map(item => { const d = new Date(`${item.date}T00:00:00`); return { ...item, d, left: Math.round((d.getTime() - todayStart) / 86400000) }; }).filter(item => item.left >= 0 && item.left <= 30);
  const todays = plannerAll ? plannerTodayItems(plannerAll).filter(item => !item.done) : [];
  const needSubject = !!(onEditProfile && activeTeacher && !headsGrade(activeTeacher, grade) && !(activeTeacher.assignments || []).some(item => item?.subject));
  const dd = left => (left === 0 ? "오늘" : `D-${left}`);
  // 지금 한창 진행 중인 업무(생기부 제출 기간 · 최성보 예방지도 학기)는 맨 위에 진행 막대로 강조합니다.
  const dayMs = 86400000;
  const fmt = d => `${d.getMonth() + 1}.${d.getDate()}`;
  const ongoing = [];
  const recStart = new Date(`${RECORD_DEADLINES[0].date}T00:00:00`), recEnd = new Date(`${RECORD_DEADLINES[RECORD_DEADLINES.length - 1].date}T00:00:00`);
  if (todayStart >= recStart.getTime() - 7 * dayMs && todayStart <= recEnd.getTime()) {
    const toStart = Math.round((recStart.getTime() - todayStart) / dayMs), toEnd = Math.round((recEnd.getTime() - todayStart) / dayMs);
    ongoing.push({ key: "records", title: "생기부 제출", from: recStart.getTime(), to: recEnd.getTime(), range: `${fmt(recStart)} – ${fmt(recEnd)}`, left: toStart > 0 ? toStart : toEnd, badge: toStart > 0 ? `시작 D-${toStart}` : toEnd === 0 ? "오늘 마감" : `마감 D-${toEnd}`, pct: toStart > 0 ? 0 : Math.round(Math.min(1, (todayStart - recStart.getTime()) / Math.max(dayMs, recEnd.getTime() - recStart.getTime())) * 100), note: toStart > 0 ? `${toStart}일 뒤 제출이 시작돼요` : "담임·교과 기록을 마감 전에 제출해요", cta: "생기부 작성", open: () => onOpen("records") });
  }
  if (onOpenMinimum) {
    const mFrom = new Date(`${MINIMUM_WORK.from}T00:00:00`), mTo = new Date(`${MINIMUM_WORK.to}T00:00:00`);
    if (todayStart >= mFrom.getTime() && todayStart <= mTo.getTime()) {
      const toEnd = Math.round((mTo.getTime() - todayStart) / dayMs);
      ongoing.push({ key: "minimum", title: "최성보 예방지도 · 추가학습", range: `${fmt(mFrom)} – ${fmt(mTo)}`, left: toEnd, badge: toEnd === 0 ? "오늘 마감" : `학기 말 D-${toEnd}`, pct: Math.round(((todayStart - mFrom.getTime()) / Math.max(dayMs, mTo.getTime() - mFrom.getTime())) * 100), note: "출결 입력 · 예방지도 출석부를 학기 말까지 채워요", cta: "최소성취수준", open: () => onOpenMinimum?.() });
    }
  }
  const events = (() => { const map = schoolEventsByDate(calendar); const out = []; for (let i = 0; i <= 21 && out.length < 4; i += 1) { const key = plannerShiftKey(plannerDateKey(nowDate), i); (map[key] || []).forEach(label => { if (!out.some(e => e.label === label)) out.push({ key, label, left: i }); }); } return out.slice(0, 4); })();
  const eventsCard = events.length > 0 && <section className="kdz-card kdz-events" aria-label="다가오는 학사일정">
        <h3 className="kdz-h">다가오는 학사일정</h3>
        <ul>{events.map(event => <li key={`${event.key}-${event.label}`} className={/시험|고사|평가/.test(event.label) ? "is-exam" : ""}><span className="d"><b>{Number(event.key.slice(8))}</b><small>{Number(event.key.slice(5, 7))}월</small></span><span className="l">{event.label}<small>{"일월화수목금토"[new Date(`${event.key}T00:00:00`).getDay()]}요일</small></span><span className={`kdr-b dd${event.left <= 3 ? " hot" : ""}`}>{event.left === 0 ? "오늘" : `D-${event.left}`}</span></li>)}</ul>
      </section>;
  // 선생님 ZONE 홈(다시): 오늘 띠 → [진행 중인 업무 | 할 일·일정] → 바로가기 한 줄 → 담임 학급 시간표.
  // 같은 일을 여러 번 보여 주지 않아요(생기부 제출이 진행 중이면 할 일 목록의 생기부 마감 줄은 빼요).
  const work = [
    ...ongoing.map(item => ({ ...item, tone: item.key === "records" ? "w" : "m" })),
    ...(exam && cards.some(card => card.key === "grades") ? [{ key: "grades", tone: "r", title: exam.phase === "before" ? "성적 산출" : "성적 산출 · 확인", range: exam.phase === "before" ? exam.label : `${exam.label} · ${Number(exam.checkEnd.slice(5, 7))}.${Number(exam.checkEnd.slice(8))}(${"일월화수목금토"[new Date(exam.checkEnd+"T00:00:00").getDay()]})까지`, badge: exam.phase === "before" ? exam.dLabel : `D-${exam.checkLeft}`, left: exam.phase === "before" ? exam.d : exam.checkLeft, pct: null, cta: "성적 산출", open: () => onOpen("grades"),
      steps: [["산출 기준", () => onOpenGrade?.(2, myResults[0]?.id || "")], ["파일 올리기", () => onOpenGrade?.(1)], ["결과 확인", () => onOpenGrade?.(3, myResults[0]?.id || "")]] }] : []),
  ];
  const todoDeadlines = ongoing.some(item => item.key === "records") ? [] : deadlines;
  // 선생님 ZONE 홈(E·H 섞음): 왼쪽 업무 목록(세로) · 가운데 오늘 띠 → 진행 중(고르면 오른쪽에 단계) · 할 일·일정 → 담임 시간표.
  // 성적 산출이 진행 중이면 목록 맨 위·오른쪽 자세히에 먼저 보여 줘요
  work.sort((a, b) => (a.key === "grades" ? -1 : 0) - (b.key === "grades" ? -1 : 0));
  const selItem = work.find(item => item.key === zoneSel) || work.find(item => item.key === "grades") || work[0] || null;
  const WORK_META = { records: ["생기부", FileText], minimum: ["최성보", ShieldCheck], grades: ["성적", FileSpreadsheet] };
  // 짧은 기간(16일 이하) 업무는 진행선 대신 날짜 칸으로: 지난 날 · 오늘 · 마감일
  const workDays = item => { if (!item.from || !item.to || item.to - item.from > 16 * dayMs) return null; const out = []; for (let t = item.from; t <= item.to; t += dayMs) { const d = new Date(t); const off = d.getDay() === 0 || d.getDay() === 6; out.push({ key: t, m: d.getMonth() + 1, d: d.getDate(), w: WEEKDAY_KO[d.getDay()], state: t < todayStart ? "done" : t === todayStart ? "today" : "next", end: t === item.to, off }); } return out; };
  const progressOf = item => item.steps ? Math.round((Math.max(0, stepIndex) / 3) * 100) : item.pct || 0;
  const todoCount = (needSubject ? 1 : 0) + todoDeadlines.length + (plannerOwner ? todays.slice(0, 3).length : 0);
  // H(Linear식) 업무 판: 왼쪽 보기·업무 목록 | 가운데 묶음 목록 | 오른쪽 자세히. 뜻 색(성적 주황 · 생기부 파랑 · 최성보 청록)으로 꼬리표를 칠해요.
  const tab = zoneTab || (work.length ? "work" : events.length ? "cal" : "todo");
  const dueOf = left => { const d = new Date(todayStart + left * dayMs); return `${d.getMonth() + 1}.${d.getDate()}`; };
  const prio = left => left <= 7 ? "!!!" : left <= 30 ? "!!" : "!";
  const VIEWS = [["work", "진행 중", work.length, <ClipboardList size={16} />], ["cal", "학사일정", events.length, <CalendarDays size={16} />], ["todo", "할 일", todoCount, <CheckCheck size={16} />]];
  const soon = work.filter(item => item.left <= 7), later = work.filter(item => item.left > 7);
  const workRow = item => { const [cat, Icon] = WORK_META[item.key] || ["업무", ClipboardList]; const p = progressOf(item); const si = Math.min(Math.max(0, stepIndex), 2);
    const sub = item.steps ? `${si + 1}/3 단계 · ${item.steps[si][0]}` : item.range || item.badge || "";
    return <li key={item.key} className={`wk t-${item.tone}`}><button type="button" data-kdn-bare aria-pressed={selItem?.key === item.key} onClick={() => setZoneSel(item.key)} aria-label={`${item.title}, 중요도 ${prio(item.left).length}, ${dueOf(item.left)} 마감, 진행 ${p}%`}>
    <span className="ic" aria-hidden="true"><Icon size={19} /></span>
    <span className="tt"><b>{item.title}</b>{sub && <small>{sub}</small>}
      <span className="bar" aria-hidden="true">{item.steps ? item.steps.map((_, k) => <i key={k} className={k < si ? "on" : k === si ? "now" : ""} />) : <i className="fill" style={{ "--p": `${p}%` }} />}</span></span>
    <span className="lab"><i aria-hidden="true" />{cat}</span>
    <span className={`due${item.left <= 7 ? " u" : ""}`}><em>{item.left === 0 ? <b className="t">오늘</b> : <><b>{item.left}</b><span>일</span></>}</em><small>{dueOf(item.left)}</small></span>
  </button></li>; };
  const evRow = event => { const exam = /시험|고사|평가/.test(event.label); return <li key={`${event.key}-${event.label}`} className={exam ? "t-r" : "t-k"}><div className="r">
    <span className={`pr${event.left <= 7 ? " u" : ""}`}>{prio(event.left)}</span>
    <span className="ring" aria-hidden="true" />
    <b>{event.label}</b>
    <span className="lab"><i aria-hidden="true" />{exam ? "시험" : "학사"}</span>
    <span className={`due${event.left <= 7 ? " u" : ""}`}>{Number(event.key.slice(5, 7))}.{Number(event.key.slice(8))}</span>
  </div></li>; };
  if (desktopZone || getUiMode() === "light-new") {
    // 업무 판의 권한은 왼쪽 메뉴와 동일하게 유지합니다. 수업·학사일정은 기존 자료만 사용합니다.
    return <LightNewZone pinOwner={plannerOwner}
      homeLabel={homeroomLabel ? `${homeroomLabel} 담임` : homeroom}
      grid={homeroomGrid} gridLabel={homeroomLabel} names={subjectNames}
      cards={cards.filter(card => card.key !== "records" || canUseHandover)}
      work={work.filter(item => item.key !== "records" || canUseHandover)}
      events={events} calendar={calendar} personal={plannerOwner ? plannerAll : null} deadlines={canUseHandover ? deadlines : []}
      exam={exam}
      results={myResults} zoneBadge={zoneBadge} lastMode={lastMode}
      onOpen={onOpen} onOpenGrade={onOpenGrade} onOpenMinimum={onOpenMinimum}
      onPlanner={plannerOwner ? onOpenPlanner : null} onRecordTab={canUseHandover ? onRecordTab : null}
      onProfile={needSubject ? onEditProfile : null}
    />;
  }
  return <div className={`kdz4 kdz5${exam ? " is-exam" : ""}`}>
    <ZoneHero grid={homeroomGrid} names={subjectNames} credit={HOME_PHOTO_CREDIT} chips={<><em>{homeroom}</em>{exam && <em className="ex">{exam.label} {exam.dLabel}</em>}</>} />
    <section className={`kh${tab === "work" && selItem ? ` has-det sel-${selItem.tone}` : ""}`} aria-label="내 업무">
      <aside className="kh-side">
        <div className="who"><i aria-hidden="true">{activeTeacher?.homeroomClass || grade}</i>{homeroom}</div>
        {VIEWS.map(([key, label, n, icon]) => <button key={key} type="button" data-kdn-bare className="v" aria-pressed={tab === key} onClick={() => setZoneTab(key)}>{icon}<span className="nm">{label}</span><span className="n">{n}</span></button>)}
      </aside>
      <div className="kh-list" key={tab}>
        <div className="kh-top"><span className="tab on">{VIEWS.find(v => v[0] === tab)[1]}</span><span className="kh-asof">{nowDate.getMonth() + 1}.{nowDate.getDate()}({WEEKDAY_KO[nowDate.getDay()]}) 기준</span>{plannerOwner && <button type="button" data-kdn-bare className="lk" onClick={() => onOpenPlanner?.()}>내 일정 <ArrowRight size={14} aria-hidden="true" /></button>}</div>
        {tab === "work" && (work.length ? <>
          {soon.length > 0 && <><div className="gh hot">이번 주 마감 <span>{soon.length}</span></div><ul>{soon.map(workRow)}</ul></>}
          {later.length > 0 && <><div className="gh">다음 <span>{later.length}</span></div><ul>{later.map(workRow)}</ul></>}
        </> : <p className="empty">진행 중인 업무가 없어요</p>)}
        {tab === "cal" && (events.length ? <>
          {events.some(e => e.left <= 7) && <><div className="gh hot">이번 주 <span>{events.filter(e => e.left <= 7).length}</span></div><ul>{events.filter(e => e.left <= 7).map(evRow)}</ul></>}
          {events.some(e => e.left > 7) && <><div className="gh">다음 <span>{events.filter(e => e.left > 7).length}</span></div><ul>{events.filter(e => e.left > 7).map(evRow)}</ul></>}
        </> : <p className="empty">3주 안에 학사일정이 없어요</p>)}
        {tab === "todo" && <ul>
          {needSubject && <li className="t-r"><div className="r"><span className="pr u">!!!</span><i className="bx" aria-hidden="true" /><b>담당 과목 고르기</b><span /><button type="button" data-kdn-bare className="lk" onClick={onEditProfile}>고르기</button></div></li>}
          {todoDeadlines.map(item => <li key={item.key} className="t-w"><div className="r"><span className={`pr${item.left <= 7 ? " u" : ""}`}>{prio(item.left)}</span><i className="bx" aria-hidden="true" /><b>{item.label}</b><span className="lab"><i aria-hidden="true" />생기부</span><span className={`due${item.left <= 7 ? " u" : ""}`}>{item.d.getMonth() + 1}.{item.d.getDate()}</span></div></li>)}
          {plannerOwner && todays.slice(0, 3).map(item => <li key={item.occKey || item.id} className="t-g"><div className="r"><span className={`pr${item.overdue ? " u" : ""}`}>{item.overdue ? "!!!" : "!!"}</span><i className="bx" aria-hidden="true" /><b>{item.title}</b><span className="lab"><i aria-hidden="true" />내 일정</span><span className={`due${item.overdue ? " u" : ""}`}>{item.overdue ? "지남" : "오늘"}</span></div></li>)}
          {!todoCount && <li className="empty-li"><p className="empty">오늘 할 일이 없어요{plannerOwner && <button type="button" data-kdn-bare className="lk" onClick={() => onOpenPlanner?.()}>적기</button>}</p></li>}
        </ul>}
      </div>
      {tab === "work" && selItem && (() => { const [cat, Icon] = WORK_META[selItem.key] || ["업무", ClipboardList]; const p = progressOf(selItem); const [from, to] = String(selItem.range || "").split(/\s*–\s*/);
        const due = new Date(todayStart + selItem.left * dayMs); const dueText = `${due.getMonth() + 1}.${due.getDate()}(${WEEKDAY_KO[due.getDay()]})`;
        // 머리 띠(뜻 색·고리) 그대로, 같은 말을 되풀이하던 숫자 칸(마감·단계·남은 날)은 빼고 마감일은 부제에
        return <div key={selItem.key} className="kh-det2"><DetailHero tone={selItem.tone} chip={cat} chipIcon={<Icon aria-hidden="true" />} title={selItem.title} sub={<>{homeroom && <span className="who">{homeroom}</span>}<span className="dt"><CalendarDays aria-hidden="true" />{dueText} 마감</span></>}
          countdown={{ to: todayStart + (selItem.left + 1) * dayMs }}
          line={selItem.pct != null && to ? { from, to: `${to} 마감`, pct: p, hot: selItem.left <= 7, days: workDays(selItem) } : null}
          action={{ label: `${selItem.cta} 열기`, onClick: selItem.open }}>
          {selItem.key === "records" && deadlines.filter(item => item.d.getTime() !== selItem.to).length > 0 && <ul className="kdb-rc">{deadlines.filter(item => item.d.getTime() !== selItem.to).slice(0, 3).map(item => <li key={item.key} className={item.left <= 3 ? "hot" : ""}><span>{item.label}<small>{item.d.getMonth() + 1}.{item.d.getDate()}({WEEKDAY_KO[item.d.getDay()]})</small></span><em>{item.left === 0 ? "오늘" : `D-${item.left}`}</em></li>)}</ul>}
          {selItem.steps && <div className="kh-steps">{selItem.steps.map(([label, go], index) => <button key={label} type="button" data-kdn-bare className={index < stepIndex ? "is-done" : index === stepIndex ? "is-now" : ""} onClick={go}><i aria-hidden="true">{index < stepIndex ? <Check size={12} strokeWidth={3} /> : index + 1}</i><span>{label}</span><small>{index < stepIndex ? "끝" : index === stepIndex ? "지금" : "다음"}</small></button>)}</div>}
        </DetailHero></div>; })()}
    </section>
    {homeroomGrid ? <ClassWeekCard grid={homeroomGrid} label={homeroomLabel} names={subjectNames} /> : null}
  </div>;
}

const teacherZoneWorkspaceStyles = {
  // 새 UI: 업무 탭을 묶음(수업·평가 / 학생·학년 / 내 업무)으로, 묶음은 옅은 바탕 안에 테두리 없는 탭. 학년·학기까지 한 줄에(좁으면 아이콘을 숨기고, 아주 좁을 때만 줄을 바꿔요).
  toolbar: { display: "flex", alignItems: "flex-end", gap: "10px 12px", marginBottom: 16, padding: "8px 10px", border: "1px solid var(--kdn-line, #e5e7eb)", borderRadius: 16, background: "var(--kdn-surface, #ffffff)", flexWrap: "wrap" },
  modeTabs: { display: "flex", alignItems: "flex-end", gap: "8px 6px", flexWrap: "wrap", flex: "1 1 auto", minWidth: 0 },
  modeGroup: { display: "grid", gap: 4 },
  modeGroupLabel: { fontSize: 11, fontWeight: 800, color: "var(--kdn-muted, #9ca3af)", letterSpacing: ".02em", paddingLeft: 6, lineHeight: 1.2 },
  modeRow: { display: "flex", gap: 0, flexWrap: "nowrap", padding: 3, borderRadius: 12, background: "var(--kdn-surface-2, #f3f4f6)", border: "1px solid var(--kdn-line, #e5e7eb)" },
  modeButton: { display: "inline-flex", alignItems: "center", gap: 5, border: 0, borderRadius: 9, padding: "6px 9px", color: "var(--kdn-ink-soft, #374151)", background: "transparent", fontFamily: '"KDRound","Pretendard","SUIT","Noto Sans KR","Malgun Gothic",sans-serif', fontSize: 13.5, whiteSpace: "nowrap", fontWeight: 800, cursor: "pointer", lineHeight: 1.3 },
  modeButtonActive: { color: "var(--kdn-accent-text, #c2410c)", background: "var(--kdn-surface, #ffffff)", boxShadow: "0 1px 3px rgba(15,23,42,.14), inset 0 -2px 0 var(--kdn-accent, #ea580c)" },
  gradeGroup: { display: "grid", gap: 4, marginLeft: "auto" },
};

function MegaNav(props) {
  return isNewUi() ? <NewUiMegaNav {...props} /> : <ClassicMegaNav {...props} />;
}

// 화면 모드 선택(기존 UI / 새 UI 다크 / 새 UI 라이트). 고르면 저장 후 새로고침해 화면 전체에 적용합니다.
function UiModeSwitch({ compact = false }) {
  const current = getUiMode();
  const newUi = isNewUi(current);
  // 기존 UI에서는 상단 메뉴 배치가 예전과 같도록 작은 선택 상자로만 보여줍니다.
  if (!newUi) return (
    <label className="no-print" style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 11.5, fontWeight: 900, color: "#52627a" }}>
      화면
      <select value={current} onChange={event => setUiMode(event.target.value)} aria-label="화면 모드" style={{ border: "1px solid #d6deea", background: "#fff", color: "#52627a", borderRadius: 8, padding: "6px 6px", fontSize: 11.5, fontWeight: 900, fontFamily: "inherit", cursor: "pointer" }}>
        {UI_MODES.map(mode => <option key={mode.key} value={mode.key}>{mode.label}</option>)}
      </select>
    </label>
  );
  const wrap = { display: "inline-flex", padding: 3, borderRadius: 12, background: "var(--kdn-surface-2)", border: "1px solid var(--kdn-line)", gap: 2 };
  const button = active => ({ minHeight: compact ? 32 : 36, padding: compact ? "0 9px" : "0 12px", borderRadius: 9, border: 0, cursor: "pointer", fontSize: compact ? 12 : 13, fontWeight: 800, whiteSpace: "nowrap", background: active ? "var(--kdn-accent)" : "transparent", color: active ? "var(--kdn-accent-ink)" : "var(--kdn-ink-soft)" });
  return (
    <div role="radiogroup" aria-label="화면 모드" className="no-print" style={wrap}>
      {UI_MODES.map(mode => (
        <button key={mode.key} type="button" role="radio" aria-checked={current === mode.key} onClick={() => setUiMode(mode.key)} style={button(current === mode.key)}><span className="kdn-mode-long">{mode.label}</span><span className="kdn-mode-short">{mode.short}</span></button>
      ))}
    </div>
  );
}

const newUiNavStyles = {
  wrap: { position: "sticky", top: 0, zIndex: 40, background: "var(--kdn-bg)", borderBottom: "1px solid var(--kdn-line)" },
  inner: { maxWidth: 1280, margin: "0 auto", padding: "0 24px", minHeight: 64, display: "flex", alignItems: "center", gap: 20, flexWrap: "wrap" },
  brand: { display: "flex", alignItems: "center", gap: 11, color: "var(--kdn-ink)", background: "none", border: 0, padding: 0, cursor: "default" },
  logo: { width: 38, height: 38, borderRadius: 13, background: "var(--kdn-accent)", color: "var(--kdn-accent-ink)", display: "inline-flex", alignItems: "center", justifyContent: "center", fontWeight: 900, fontSize: 16 },
  tabs: { display: "flex", gap: 2, flex: 1, flexWrap: "wrap", alignItems: "stretch" },
  // borderBottom 축약형과 borderBottomColor를 섞으면 탭 전환 때 React가 색만 지워 흰 밑줄이 남으므로 각각 지정합니다.
  tab: { background: "none", border: 0, borderBottomWidth: 3, borderBottomStyle: "solid", borderBottomColor: "transparent", padding: "20px 11px 17px", fontSize: 15, whiteSpace: "nowrap", fontWeight: 800, color: "var(--kdn-ink-soft)", cursor: "pointer" },
  tabActive: { color: "var(--kdn-accent)", borderBottomColor: "var(--kdn-accent)" },
  actions: { display: "flex", alignItems: "center", gap: 8, marginLeft: "auto", flexWrap: "wrap" },
  ghost: { display: "inline-flex", alignItems: "center", gap: 6, minHeight: 38, padding: "0 13px", borderRadius: 12, border: "1px solid var(--kdn-line)", background: "transparent", color: "var(--kdn-ink)", fontSize: 13, fontWeight: 800, cursor: "pointer" },
};

function NewUiMegaNav({ alertsDock, active, onSwitch, onLogout, onEditProfile, items, primaryAction, semester, accountSwitcher = null }) {
  const navRow = useRef(null);
  // 계정 권한, 저장 표시와 글꼴에 따라 같은 해상도에서도 탭이 차지하는 폭이 달라진다.
  React.useLayoutEffect(() => {
    const row = navRow.current;
    if (!row || typeof ResizeObserver === "undefined") return;
    const [brand, tabs, actions] = row.children;
    const fit = () => {
      const style = getComputedStyle(row);
      const available = row.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
      const needed = brand.offsetWidth + tabs.offsetWidth + actions.offsetWidth + 2 * parseFloat(style.columnGap);
      row.toggleAttribute("data-stack-tabs", tabs.offsetWidth > 0 && needed + 2 > available);
    };
    let frame = 0;
    const observer = new ResizeObserver(() => {
      if (!frame) frame = requestAnimationFrame(() => { frame = 0; fit(); });
    });
    for (const el of [row, brand, tabs, actions]) observer.observe(el);
    fit();
    return () => { observer.disconnect(); cancelAnimationFrame(frame); };
  }, []);
  return (
    <nav className="no-print kdn-top-nav" aria-label="주 메뉴" style={newUiNavStyles.wrap}>
      <div ref={navRow} className="kdn-nav-inner" style={newUiNavStyles.inner}>
        {/* 로고(KDTIME)를 누르면 대시보드로 갑니다. 별도 '대시보드' 메뉴는 없앴습니다. */}
        <button type="button" data-kdn-bare className="kdn-brand-home" onClick={() => onSwitch("home")} aria-label="KDTIME 대시보드로 이동" aria-current={active === "home" ? "page" : undefined} style={{ ...newUiNavStyles.brand, border: 0, background: "transparent", padding: 0, font: "inherit", textAlign: "left", cursor: "pointer" }} title={`${SITE_TITLE} · 대시보드`}>
          {getUiMode() === "light-new" ? <CampusMark /> : <span className="kd-word-logo" style={newUiNavStyles.logo}>KD</span>}
          <span style={{ display: "flex", flexDirection: "column", lineHeight: 1.15 }}>
            <span className="kdn-brand-name" style={{ fontWeight: 900, fontSize: 19, letterSpacing: ".02em" }}>KDTIME</span>
            <span className="kdn-work-path" hidden><HomeIcon size={16} aria-hidden="true" /><ChevronRight size={14} aria-hidden="true" />{items.find(item => item.key === active)?.label || "업무 홈"}</span>
            <SaveStatus />
            {semester ? <NavClock semester={semester} /> : <span className="kdn-brand-sub" style={{ fontSize: 11.5, color: "var(--kdn-muted)", fontWeight: 700 }}>{SITE_TITLE}</span>}
          </span>
        </button>
        <div className="kdn-nav-tabs" style={newUiNavStyles.tabs}>
          {items.map(it => (
            <button key={it.key} type="button" aria-current={active === it.key ? "page" : undefined} onClick={() => onSwitch(it.key)} style={{ ...newUiNavStyles.tab, ...(active === it.key ? newUiNavStyles.tabActive : {}) }}>{it.label}</button>
          ))}
        </div>
        <div className="kdn-nav-actions" style={newUiNavStyles.actions}>
          {alertsDock}
          <UiModeMenu />
          {accountSwitcher}
          <AccountMenu onEditProfile={onEditProfile} onLogout={onLogout} />
          {/* 눈에 보이는 찾기 칸: 누르면 Ctrl+K 찾기 창이 열립니다(학생·메뉴·할 일). */}
          {primaryAction && <button type="button" className="kdn-nav-find" onClick={() => fireOverlay("kd:search")} aria-label="학생·메뉴 찾기 (Ctrl+K)"><Search size={16} /><span>학생·메뉴 찾기</span><kbd>Ctrl K</kbd></button>}
        </div>
      </div>
    </nav>
  );
}

// 상단 '내 계정' 메뉴: 내 정보·과목, 로그아웃을 한 버튼에 묶어 상단 메뉴가 한 줄에 들어가게 해요.
function AccountMenu({ onEditProfile, onLogout }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const close = event => { if (ref.current && !ref.current.contains(event.target)) setOpen(false); };
    const escape = event => { if (event.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", close); document.addEventListener("keydown", escape);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", escape); };
  }, [open]);
  const item = { display: "flex", alignItems: "center", gap: 10, width: "100%", minHeight: 42, padding: "0 12px", border: 0, borderRadius: 11, cursor: "pointer", background: "transparent", color: "var(--kdn-ink)", fontSize: 14, fontWeight: 800, textAlign: "left" };
  return <div ref={ref} className="no-print kdn-account-menu" style={{ position: "relative" }}>
    <button type="button" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(v => !v)} style={newUiNavStyles.ghost} aria-label="내 계정" title="내 계정 · 안내 모아보기"><UserRound size={16} /><span className="kdn-nav-label">내 계정</span><ChevronDown size={15} /></button>
    {open && <div role="menu" aria-label="내 계정" style={{ position: "absolute", right: 0, top: "calc(100% + 8px)", zIndex: 60, width: 220, padding: 6, borderRadius: 14, background: "var(--kdn-surface)", border: "1px solid var(--kdn-line)", boxShadow: "0 18px 40px rgba(0,0,0,.3)" }}>
      <button type="button" data-kdn-bare role="menuitem" style={item} onClick={() => { setOpen(false); fireOverlay("kd:notices"); }}><Bell size={16} /> 안내 모아보기</button>
      {onEditProfile && <button type="button" data-kdn-bare role="menuitem" style={item} onClick={() => { setOpen(false); onEditProfile(); }}><UserCog size={16} /> 내 정보·과목·비밀번호</button>}
      <button type="button" data-kdn-bare role="menuitem" style={{ ...item, color: "#dc2626" }} onClick={() => { setOpen(false); onLogout?.(); }}><LogOut size={16} /> 로그아웃</button>
    </div>}
  </div>;
}

// 새 UI 상단 오른쪽 톱니바퀴: 화면 모드(기존 / 다크 / 라이트)를 고르는 작은 메뉴.
function UiModeMenu() {
  const [open, setOpen] = useState(false);
  const [prefs, setPrefs] = useState(readViewPrefs);
  const setPref = patch => setPrefs(current => saveViewPrefs({ ...current, ...patch }));
  const ref = useRef(null);
  const current = getUiMode();
  const selectedMode = UI_MODES.find(mode => mode.key === current);
  useEffect(() => {
    if (!open) return undefined;
    const close = event => { if (ref.current && !ref.current.contains(event.target)) setOpen(false); };
    const escape = event => { if (event.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", escape);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", escape); };
  }, [open]);
  return (
    <div ref={ref} className="no-print kdn-mode-wrap" style={{ position: "relative" }}>
      <button type="button" aria-label={`화면 모드: ${selectedMode?.short || "기존 UI"} (바꾸기)`} aria-haspopup="menu" aria-expanded={open} title="화면 모드 바꾸기" onClick={() => setOpen(value => !value)} style={{ ...newUiNavStyles.ghost, gap: 7, padding: "0 12px" }}>
        {current !== "dark" ? <Sun size={17} /> : <Moon size={17} />}
        <span className="kdn-mode-long">{selectedMode?.label || "기존 UI"}</span>
        <ChevronDown size={15} />
      </button>
      {open && <div role="menu" aria-label="화면 모드" style={{ position: "absolute", right: 0, top: "calc(100% + 8px)", zIndex: 60, width: "min(280px, calc(100vw - 24px))", maxHeight: "calc(100dvh - 92px)", overflowY: "auto", overscrollBehavior: "contain", padding: 8, borderRadius: 16, background: "var(--kdn-surface)", border: "1px solid var(--kdn-line)", boxShadow: "0 18px 40px rgba(0,0,0,.35)" }}>
        <div style={{ padding: "6px 10px 8px", fontSize: 13, fontWeight: 800, color: "var(--kdn-muted)" }}>화면 모드</div>
        {UI_MODES.map(mode => (
          <button key={mode.key} type="button" role="menuitemradio" aria-checked={current === mode.key} onClick={() => setUiMode(mode.key)} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", width: "100%", minHeight: 42, padding: "0 12px", border: 0, borderRadius: 11, cursor: "pointer", fontSize: 14.5, fontWeight: 800, background: current === mode.key ? "var(--kdn-accent-soft)" : "transparent", color: current === mode.key ? "var(--kdn-accent-text)" : "var(--kdn-ink)" }}>
            {mode.label}{current === mode.key && <Check size={16} />}
          </button>
        ))}
        {/* 보기 설정(이 기기에만 저장, 인쇄물은 그대로) */}
        <div className="kdn-viewprefs">
          <div className="hd">화면 대비</div>
          <div className="seg kd-contrast-switch" role="group" aria-label="화면 대비">
            {[[false,"기본"],[true,"고대비"]].map(([high,label]) =>
              <button key={label} type="button" data-kdn-bare aria-pressed={prefs.contrast===high} onClick={()=>setPref({contrast:high})}>
                {prefs.contrast===high && <Check aria-hidden="true" size={15}/>}{label}
              </button>)}
          </div>
          <div className="hd">글꼴</div>
          <div className="seg">{FONT_FACES.map(([key, label]) => <button key={key} type="button" data-kdn-bare aria-pressed={prefs.face === key} onClick={() => setPref({ face: key })} style={{ fontFamily: key === "round" ? "NanumSquareRound, Pretendard, sans-serif" : "Pretendard, sans-serif" }}>{label}</button>)}</div>
          <div className="hd">글자 크기</div>
          <div className="seg">{FONT_SCALES.map(([key, label]) => <button key={key} type="button" data-kdn-bare aria-pressed={prefs.font === key} onClick={() => setPref({ font: key })} className={`f-${key}`}>{label}</button>)}</div>
          <div className="hd">표 줄 간격</div>
          <div className="seg">{DENSITIES.map(([key, label, hint]) => <button key={key} type="button" data-kdn-bare aria-pressed={prefs.density === key} title={hint} onClick={() => setPref({ density: key })}>{label}</button>)}</div>
          <div className="hd">머리 띠 모양</div>
          <div className="seg is-grid">{HERO_STYLES.map(([key, label]) => <button key={key} type="button" data-kdn-bare aria-pressed={prefs.hero === key} onClick={() => setPref({ hero: key })}>{label}</button>)}</div>
          <small>이 기기에만 저장돼요 · 인쇄물은 그대로예요</small>
        </div>
      </div>}
    </div>
  );
}

// 새 UI 로그인 후 첫 화면(대시보드). 참고 사이트 구성: 큰 3줄 제목 + 버튼 2개 + 안내 한 줄,
// 오른쪽 그림 위에 떠 있는 핵심 카드 1장, 아래 큰 바로가기 카드 줄.
function NewUiDashboard({ desktopHome, schoolDay, kind, name, roleLabel, lesson, openStudent, onNavigate, onOpenStudentView, shortcuts = [], examZone = [], semester, academicCalendar, onOpenRecords = null }) {
  const now = useNow(1000);
  const student = kind === "student";
  const mobileDash = useIsMobile("(max-width: 760px)");
  // 정기시험 7일 전 ~ 끝난 뒤 6일: 상단 D-day 띠 + 바로가기 맨 앞에 성적 ZONE 묶음.
  const exam = !student && examZone.length ? examPeriodFromCalendar(academicCalendar, now) : null;
  const zoneKeys = new Set(["classGrades", "gradeLookup"]);
  const listedShortcuts = exam ? shortcuts.filter(item => !zoneKeys.has(item.key)) : shortcuts;
  if ((desktopHome || isNewUi()) && !student && schoolDay) return <LnSchoolHome key={schoolDay.pinOwner + ":" + schoolDay.grade} schoolDay={schoolDay}
    openStudent={openStudent} onOpenStudentView={onOpenStudentView} onNavigate={onNavigate}
    now={now} exam={exam} examZone={examZone} shortcuts={shortcuts} onOpenRecords={onOpenRecords} events={upcomingAcademicEvents(academicCalendar,now,8)} />;
  if (mobileDash) return <MobileDashboard setHomeSlot={schoolDay?.setHomeSlot} onOpenRecords={onOpenRecords} student={student} name={name} lesson={lesson} openStudent={openStudent} onNavigate={onNavigate} onOpenStudentView={onOpenStudentView}
    shortcuts={student ? listedShortcuts : listedShortcuts.filter(item => !["timetable", "grades"].includes(item.key))}
    exam={exam} examZone={examZone} now={now} academicCalendar={academicCalendar} />;
  const headline = student
    ? [`${name || ""} 학생,`, "오늘 수업과 공지를", "한 번에 확인해요."]
    : ["성적 확인부터", "지원 전략까지,", "한 흐름으로."];
  const sub = student
    ? "내 시간표, 이동수업 교실, 학급 공지와 성적 리포트를 이곳에서 바로 열 수 있어요."
    : "학생을 검색하면 성적 리포트 · 대학 탐색 · 관심대학·상담 · NAVI 분석이 같은 작업 탭으로 이어집니다.";
  return (
    <main className={`kdn-dash-tight${exam ? " is-exam" : ""}`} style={{ ...dash.page, paddingTop: exam ? 22 : 36, paddingBottom: 28 }}>
      {exam && student && <DashboardExamStrip exam={exam} now={now} onStart={examZone[0].onClick} />}
      {!student && <StaffToday name={name} roleLabel={roleLabel} now={now} semester={semester} academicCalendar={academicCalendar} openStudent={openStudent} onNavigate={onNavigate} onOpenStudentView={onOpenStudentView} exam={exam} onExam={examZone[0]?.onClick} onOpenRecords={onOpenRecords} />}
      {student && <section style={dash.hero}>
        <div style={dash.heroText}>
          <h1 style={dash.h1}>
            <span style={{ display: "block" }}>{headline[0]}</span>
            <span style={{ display: "block", color: "var(--kdn-accent)" }}>{headline[1]}</span>
            <span style={{ display: "block", color: "var(--kdn-accent)" }}>{headline[2]}</span>
          </h1>
          <p style={dash.sub}>{sub}</p>
          <div style={dash.ctaRow}>
            {student
              ? <><button type="button" style={dash.cta} onClick={() => onNavigate("timetable")}>내 시간표 보기 <ArrowRight size={18} /></button>
                  <button type="button" style={dash.ctaGhost} onClick={() => onNavigate("grades")}><BookOpen size={18} /> 성적 리포트</button></>
              : <><button type="button" style={dash.cta} onClick={() => onNavigate("grades", { focusSearch: true })}>학생 찾아 상담 시작 <ArrowRight size={18} /></button>
                  <button type="button" style={dash.ctaGhost} onClick={() => onOpenStudentView("susiNaviBeta")}><BookOpen size={18} /> 2027 수시 NAVI</button></>}
          </div>
          {upcomingAcademicEvents(academicCalendar, now).length ? <DashboardUpcoming calendar={academicCalendar} now={now} /> : <p style={dash.note}><Users size={16} /> {roleLabel}</p>}
        </div>
        <div style={dash.heroSide}>
          <div style={{ position: "relative" }}>
            {getUiMode() === "light-new" ? <div className="ln-student-scene" style={dash.art}><CampusScenes /></div> : <div aria-hidden="true" style={dash.art} dangerouslySetInnerHTML={{ __html: heroSvgForHour(now.getHours()) }} />}
            <HeroClockBadge now={now} semester={semester} calendar={academicCalendar} />
          </div>
          <div className="kdn-dash-float" style={dash.floatCard}>
            {student ? <DashboardLessonCard lesson={lesson} onOpen={() => onNavigate("timetable")} />
              : <DashboardStudentCard student={openStudent} onSearch={() => onNavigate("grades", { focusSearch: true })} onOpenStudentView={onOpenStudentView} />}
          </div>
        </div>
      </section>}
      {shortcuts.length > 0 && !student && <section aria-labelledby="kdn-dash-shortcuts" className="kdhx t-k kdb-p kdb-dock">
        <div className="hero"><div className="tx"><h3 id="kdn-dash-shortcuts">바로가기</h3></div>{exam && <span className="kdb-dock-tag">{exam.phase === "after" ? "성적 처리 기간" : "시험 기간"}</span>}</div>
        <div className="body">
          {exam && examZone.length > 0 && <div className="kdb-tiles is-zone" style={{ "--n": Math.min(examZone.length, 4) }}>{examZone.map(item => <button key={item.key} type="button" data-kdn-bare className="kdb-tile" onClick={item.onClick} title={item.text}>{item.icon && <span className="ic" aria-hidden="true">{item.icon}</span>}<b>{item.title}</b><small>{item.text}</small><ArrowRight size={16} className="ar" aria-hidden="true" /></button>)}</div>}
          <div className="kdb-tiles" style={{ "--n": listedShortcuts.length <= 6 ? listedShortcuts.length : Math.ceil(listedShortcuts.length / 2) }}>{listedShortcuts.map(item => <button key={item.key} type="button" data-kdn-bare className="kdb-tile" onClick={item.onClick} title={item.text}>
            {item.icon && <span className="ic" aria-hidden="true">{item.icon}</span>}<b>{item.title}</b><small>{(item.chips || [item.text]).join(" · ")}</small><ArrowRight size={16} className="ar" aria-hidden="true" /></button>)}</div>
        </div>
      </section>}
      {shortcuts.length > 0 && student && <section aria-labelledby="kdn-dash-shortcuts" className={student ? "" : "kdh-shortcuts"} style={{ ...dash.shortcuts, marginTop: exam ? 16 : 28, gap: 12 }}>
        <h2 id="kdn-dash-shortcuts" style={dash.h2}>바로가기{exam && <small className="kdn-dash-zone-note">시험 기간이라 성적 메뉴를 앞으로 꺼냈어요</small>}</h2>
        <div style={exam ? { ...dash.grid, gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))" } : dash.grid}>
          {exam && <div className="kdn-dash-zone">
            <span className="kdn-sc-illo is-zone" aria-hidden="true" dangerouslySetInnerHTML={{ __html: SHORTCUT_ILLOS.zone }} />
            <div className="kdn-dash-zone-head">
              <em className="kdn-dash-zone-badge">{exam.phase === "after" ? "성적 처리" : "시험 기간"}</em>
              <b className="kdn-sc-title">성적 ZONE</b>
              <span className="kdn-dash-zone-sub">시험 기간 동안 맨 앞에 고정돼요</span>
            </div>
            <div className="kdn-dash-zone-items">
              {examZone.map(item => <button key={item.key} type="button" onClick={item.onClick}><b>{item.title}</b><span>{item.text}</span></button>)}
            </div>
          </div>}
          {listedShortcuts.map(item => (
            <button key={item.key} type="button" onClick={item.onClick} className={`kdn-sc il-${SHORTCUT_ILLOS[item.key] ? item.key : "grades"}`} title={item.text}>
              <span className="kdn-sc-head"><b className="kdn-sc-title">{item.title}</b><ArrowRight size={17} className="kdn-sc-arrow" /></span>
              <span className="kdn-sc-desc">{(item.chips || [item.text]).join(" · ")}</span>
              <span className="kdn-sc-illo" aria-hidden="true" dangerouslySetInnerHTML={{ __html: SHORTCUT_ILLOS[item.key] || SHORTCUT_ILLOS.grades }} />
            </button>
          ))}
        </div>
      </section>}
    </main>
  );
}

// 선생님 홈 위쪽(design-taste-frontend): 학교 사진 위 큰 시계 + 지금 교시 진행 막대, 아래 '다가오는 일정' 표와 '학생 바로 찾기'.
// 사진은 public/school-corridor.webp(Wikimedia Commons "Habu Elementary School 1st Building Corridor", Sanjo, CC BY-SA 4.0 — 아래 한 줄 출처, 광덕고 사진으로 바꿀 자리). 사진은 아주 천천히 다가오고(30초), 멈춤 버튼과 '움직임 줄이기' 설정을 따라요.
function StaffToday({ name, roleLabel, now, semester, academicCalendar, openStudent, onNavigate, onOpenStudentView, exam = null, onExam = null, onOpenRecords = null }) {
  const slot = lessonSlotAt(now);
  const status = slot ? (slot.state === "now" ? `${slot.period}교시 수업 중` : `다음 ${slot.period}교시 ${clockText(slot.start)}`) : (now.getDay() === 0 || now.getDay() === 6 ? "주말" : "오늘 수업 끝");
  const mins = now.getHours() * 60 + now.getMinutes() + now.getSeconds() / 60;
  const progress = slot && slot.state === "now" ? Math.min(100, Math.max(0, ((mins - slot.start) / LESSON_MINUTES) * 100)) : null;
  const left = slot && slot.state === "now" ? Math.max(0, Math.ceil(slot.start + LESSON_MINUTES - mins)) : null;
  const events = upcomingAcademicEvents(academicCalendar, now, 5);
  const md = time => { const d = new Date(time); return `${d.getMonth() + 1}.${d.getDate()}(${WEEKDAY_KO[d.getDay()]})`; };
  const hour = now.getHours();
  const hello = hour < 11 ? "좋은 아침이에요" : hour < 17 ? "오늘도 힘내세요" : "오늘도 수고 많으셨어요";
  const [still, setStill] = useState(() => { try { return localStorage.getItem("kd_home_still") === "1"; } catch { return false; } });
  const toggleStill = () => setStill(v => { const nv = !v; try { localStorage.setItem("kd_home_still", nv ? "1" : "0"); } catch { /* 이 기기에만 */ } return nv; });
  // 칠판(학교의 진짜 사물)을 머리로: 큰 시계 + 하루 교시 띠(시간 비례, 지금 위치 표시) + 바로 찾기. 사진·그라데이션 없이.
  const DAY_START = 8 * 60 + 40, DAY_END = 16 * 60 + 20;
  const pos = m => `${Math.min(100, Math.max(0, ((m - DAY_START) / (DAY_END - DAY_START)) * 100))}%`;
  const PERIODS = [["08:40", 1], ["09:40", 2], ["10:40", 3], ["11:40", 4], ["13:30", 5], ["14:30", 6], ["15:30", 7]].map(([t, no]) => { const [h, m] = t.split(":").map(Number); return { no, t, start: h * 60 + m }; });
  const weekend = now.getDay() === 0 || now.getDay() === 6;
  const nowPos = !weekend && mins >= DAY_START && mins <= DAY_END ? pos(mins) : null;
  const [drawn, setDrawn] = useState(false);
  useEffect(() => { const id = requestAnimationFrame(() => setDrawn(true)); return () => cancelAnimationFrame(id); }, []);
  const md2 = time => { const d = new Date(time); return { m: d.getMonth() + 1, d: d.getDate(), w: WEEKDAY_KO[d.getDay()] }; };
  // 시간대마다 교실 사진(수업 전 아침 교실 · 수업 시간 밝은 교실 · 방과 후 의자 올린 교실). public/home/ — 광덕고 사진으로 바꿀 자리
  const photo = weekend || mins >= DAY_END ? "after" : mins < DAY_START ? "morning" : "class";
  return <section className="kdb" aria-label="오늘">
    <div className="kdb-board is-photo" title={getUiMode() === "light-new" ? undefined : HOME_PHOTO_CREDIT}>
      {getUiMode() === "light-new" ? <CampusScenes /> : <>
      <img className="kdb-photo" src={`/home/${photo}.jpg`} srcSet={`/home/${photo}-960.jpg 960w, /home/${photo}.jpg 1280w`} sizes="(max-width: 900px) 100vw, 1280px" alt="" aria-hidden="true" decoding="async" />
      <i className="kdb-shade" aria-hidden="true" />
      </>}
      <div className="kdb-top">
        <p className="kdb-date">{now.getMonth() + 1}월 {now.getDate()}일 {WEEKDAY_KO[now.getDay()]}요일<span>{semester === "sem2" ? "2학기" : "1학기"}</span>{roleLabel && <span>{roleLabel}</span>}</p>
        <button type="button" data-kdn-bare className="kdb-find" onClick={() => fireOverlay("kd:search")}><Search size={17} aria-hidden="true" /><span>학생이나 메뉴 찾기</span><kbd>Ctrl K</kbd></button>
      </div>
      <div className="kdb-mid">
        <span className="kdb-clock" aria-label={`지금 ${now.getHours()}시 ${now.getMinutes()}분`}>{twoDigits(now.getHours())}<i>:</i>{twoDigits(now.getMinutes())}</span>
        <div className="kdb-say">
          <b>{weekend ? "오늘은 수업이 없어요" : status}</b>
          <span>{left !== null ? `${left}분 남았어요` : name ? `${name} 선생님, ${hello}` : hello}</span>
        </div>
      </div>
      <div className={`kdb-rail${drawn ? " is-drawn" : ""}${weekend ? " is-off" : ""}`} aria-hidden="true">
        <div className="track"><i className="fill" style={{ width: nowPos || (mins > DAY_END && !weekend ? "100%" : "0%") }} />{PERIODS.map(p => <span key={p.no} className={`blk${slot && slot.period === p.no && slot.state === "now" ? " on" : ""}${!weekend && mins >= p.start + LESSON_MINUTES ? " done" : ""}`} style={{ left: pos(p.start), width: `calc(${pos(p.start + LESSON_MINUTES)} - ${pos(p.start)})` }} />)}{nowPos && <em className="now" style={{ left: nowPos }} />}</div>
        <div className="lbl">{PERIODS.map(p => <span key={p.no} style={{ left: pos(p.start) }}><b>{p.no}교시</b>{p.t}</span>)}<span className="lunch" style={{ left: pos(12 * 60 + 30) }}>점심</span></div>
      </div>
    </div>
    <div className="kdb-row is-hud">
      <section className="kdhx t-w kdb-p kdb-tl" aria-labelledby="kdb-ev-h">
        <div className="hero"><div className="tx"><span className="chip"><Calendar aria-hidden="true" />학사일정</span><h3 id="kdb-ev-h">다가오는 일정</h3></div><button type="button" data-kdn-bare className="kdb-hlink" onClick={() => fireOverlay("kd:calendar")}>달력 <ArrowRight size={14} /></button></div>
        <div className="body">{events.length ? <ol className="kdb-tl2">{events.map((event, idx) => { const t = md2(event.start); const e2 = event.end && event.end !== event.start ? md2(event.end) : null; const exam = /시험|고사|평가/.test(event.label); const newMonth = idx === 0 || md2(events[idx - 1].start).m !== t.m;
          return <li key={`${event.date}-${event.label}`} className={`${exam ? "is-exam" : ""}${idx === 0 ? " is-next" : ""}${event.ongoing ? " is-now" : ""}`}>
            {newMonth && <span className="mo">{t.m}월</span>}
            <span className="node" aria-hidden="true" />
            <div className="card">
              <span className="day"><b>{t.d}</b><small>{t.w}</small></span>
              <span className="tx"><b>{event.label}</b>{e2 && <small>{t.m}.{t.d} – {e2.m}.{e2.d} · {Math.round((event.end - event.start) / 86400000) + 1}일</small>}</span>
              <em className={event.ongoing || event.days <= 7 ? "hot" : ""}>{event.ongoing ? "진행 중" : event.days === 0 ? "오늘" : `D-${event.days}`}</em>
            </div>
          </li>; })}</ol>
          : <p className="none">45일 안에 등록된 학사일정이 없어요.</p>}</div>
      </section>
      <HomeDueCard now={now} exam={exam} onExam={onExam} onOpenRecords={onOpenRecords} />
      <section className="kdhx t-k kdb-p kdb-find2" aria-label="학생 바로 찾기">
        <div className="hero"><div className="tx"><span className="chip"><Search aria-hidden="true" />학생 찾기</span><h3>{openStudent ? (openStudent.name || "이름 미등록") : "학생 바로 찾기"}</h3>{openStudent && <span className="sub">{[openStudent.sid, openStudent.classLabel].filter(Boolean).join(" · ")}</span>}</div></div>
        <div className="body">
          <button type="button" data-kdn-bare className="kdb-console" onClick={() => onNavigate("grades", { focusSearch: true })}><span className="pr">›</span><span className="ph">학번이나 이름 검색</span><kbd>Enter</kbd></button>
          <div className="kdb-qlinks">{(openStudent ? [["grades", "성적 리포트"], ["consultation", "관심대학 · 상담"], ["susiNaviBeta", "NAVI 분석"], ["timetable", "개인 시간표"]] : [["susiNaviBeta", "2027 수시 NAVI"]]).map(([view, label]) => <button key={view} type="button" data-kdn-bare onClick={() => onOpenStudentView(view)}>{label}<ArrowRight size={14} aria-hidden="true" /></button>)}</div>
        </div>
      </section>
    </div>
  </section>;
}
const PHOTO_CREDIT = "배경 사진: Sanjo, Wikimedia Commons, CC BY-SA 4.0";
const HOME_PHOTO_CREDIT = "교실 사진(Wikimedia Commons): Douglas P Perkins CC BY 3.0 · Harrison Keely CC BY 4.0 · Onderwijsgek CC BY-SA 3.0 nl";
// 홈 가운데 카드: 정기시험(D-day·시험 날 진행) + 생기부 마감. 둘 다 없으면 그리지 않아요.
function HomeDueCard({ now, exam, onExam, onOpenRecords }) {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const fmt = t => { const d = new Date(t); return `${d.getMonth() + 1}.${d.getDate()}(${WEEKDAY_KO[d.getDay()]})`; };
  let days = [], range = "";
  if (exam) {
    const start = new Date(`${exam.date}T00:00:00`).getTime(); const end = exam.endDate ? new Date(`${exam.endDate}T00:00:00`).getTime() : start;
    for (let t = start; t <= end && days.length < 10; t += 86400000) { const d = new Date(t); if (d.getDay() === 0 || d.getDay() === 6) continue; days.push({ t, state: t < today ? "done" : t === today ? "today" : "next" }); }
    range = `${fmt(start)}${end !== start ? ` ~ ${fmt(end)}` : ""}`;
  }
  const recs = onOpenRecords ? RECORD_DEADLINES.map(item => { const d = new Date(`${item.date}T00:00:00`); return { ...item, d, left: Math.round((d.getTime() - today) / 86400000) }; }).filter(item => item.left >= 0) : [];
  if (!exam && !recs.length) return null;
  const dLabel = left => left === 0 ? "오늘" : `D-${left}`;
  const examTitle = !exam ? "" : exam.phase === "before" ? exam.label : exam.phase === "today" ? `${exam.label} · 시험 중` : `${exam.label} · 성적 처리`;
  const doneDays = days.filter(day => day.state === "done").length;
  const exPct = days.length ? Math.round(((doneDays + (days.some(day => day.state === "today") ? 0.5 : 0)) / days.length) * 100) : 0;
  const recNext = recs[0];
  const recList = recs.length > 0 && <ul className="kdb-rc">{recs.slice(0, 2).map(item => <li key={item.key} className={item.left <= 3 ? "hot" : ""}><span>{item.label}<small>{fmt(item.d.getTime())}</small></span><em>{dLabel(item.left)}</em></li>)}</ul>;
  if (!exam) return <DetailHero className="kdb-p" tone="w" chip="생기부" chipIcon={<FileText aria-hidden="true" />} title={recNext.label} sub={fmt(recNext.d.getTime())}
    ring={{ value: Math.max(0, 100 - recNext.left * 10), label: dLabel(recNext.left), aria: `${recNext.label}까지 ${recNext.left}일` }}
    action={{ label: "생기부 작성 열기", onClick: onOpenRecords }}>{recList}</DetailHero>;
  return <DetailHero className="kdb-p" tone="r" chip={exam.phase === "after" ? "성적 처리" : "정기시험"} chipIcon={<FileSpreadsheet aria-hidden="true" />} title={examTitle} sub={range}
    ring={{ value: exam.phase === "before" ? Math.max(4, 100 - (exam.d || 0) * 7) : exam.phase === "today" ? exPct : 100, label: exam.phase === "after" ? "끝" : exam.dLabel === "D-day" ? "D-DAY" : exam.dLabel, aria: `${exam.label} ${exam.dLabel}` }}
    line={days.length > 1 ? { from: fmt(days[0].t), to: fmt(days[days.length - 1].t), pct: exam.phase === "after" ? 100 : exPct, mark: exam.phase === "today" ? "오늘" : false } : null}
    stats={[["시험 일수", `${days.length}일`], ...(recNext ? [["생기부 마감", dLabel(recNext.left), recNext.left <= 3]] : [])]}
    action={onExam ? { label: "성적 산출 열기", onClick: onExam } : null}>
    {recList}{recList && <button type="button" data-kdn-bare className="kdb-hlink is-body" onClick={onOpenRecords}>생기부 작성 열기 <ArrowRight size={14} /></button>}
  </DetailHero>;
}
const STAFF_HOME_CSS = `
.kdh-credit{margin:0;font-size:13px;color:var(--kdn-muted);text-align:left}
.kdh{display:grid;gap:16px;margin-top:6px;--kdh-k:18 16 14;--kdh-w:255 255 255}
.kdh-hero{position:relative;min-height:340px;border-radius:20px;overflow:hidden;isolation:isolate;background:rgb(var(--kdh-k));display:flex;align-items:flex-end}
.kdh-photo{position:absolute;inset:0;z-index:-1;background:radial-gradient(120% 120% at 80% 10%,#5b4a3a 0%,#2a2622 70%)}
.kdh-photo img{width:100%;height:100%;object-fit:cover;object-position:center 55%;transform-origin:50% 55%;animation:kdh-drift 30s ease-in-out infinite alternate}
.kdh-hero.is-still .kdh-photo img{animation:none}
@keyframes kdh-drift{from{transform:scale(1)}to{transform:scale(1.07) translate(-1%,0)}}
.kdh-hero[data-enter] .kdh-panel{animation:kdh-in .6s cubic-bezier(.2,.7,.2,1) both}
@keyframes kdh-in{from{opacity:0;transform:translateY(12px)}to{opacity:1;transform:none}}
.kdh-panel{margin:24px;padding:22px 26px 20px;min-width:min(420px,calc(100% - 48px));border-radius:14px;background:rgb(var(--kdh-k) / .88);color:rgb(var(--kdh-w));display:grid;gap:6px}
.kdh-panel .date{font-size:14px;font-weight:600;color:rgb(var(--kdh-w) / .82)}
.kdh-panel .clock{color:rgb(var(--kdh-w));font-size:clamp(56px,6vw,84px);font-weight:800;line-height:1;letter-spacing:-.03em;font-variant-numeric:tabular-nums}
.kdh-panel .clock i{font-style:normal;animation:kdh-blink 2s steps(1) infinite}
.kdh-panel .clock small{margin-left:8px;font-size:22px;font-weight:700;color:rgb(var(--kdh-w) / .62)}
@keyframes kdh-blink{50%{opacity:.35}}
.kdh-panel .hi{margin:6px 0 0;font-size:19px;font-weight:700;color:rgb(var(--kdh-w))}
.kdh-panel .now{display:grid;gap:10px;margin-top:6px}
.kdh-panel .st{display:flex;flex-wrap:wrap;gap:6px}
.kdh-panel .st b,.kdh-panel .st em{font-style:normal;padding:4px 10px;border-radius:99px;font-size:13px;font-weight:700;background:rgb(var(--kdh-w) / .14);color:rgb(var(--kdh-w))}
.kdh-panel .st b{background:var(--kdn-accent,#cf4a12)}
.kdh-panel .bar{display:block;height:4px;border-radius:99px;background:rgb(var(--kdh-w) / .2);overflow:hidden}
.kdh-panel .bar i{display:block;height:100%;border-radius:99px;background:rgb(var(--kdh-w));transition:width 1s linear}
.kdh-pause{position:absolute;right:16px;bottom:16px;width:40px;height:40px;border-radius:99px;border:0;background:rgb(var(--kdh-k) / .62);color:rgb(var(--kdh-w));font-size:12px;cursor:pointer;transition:background .15s,transform .12s}
.kdh-pause:hover{background:rgb(var(--kdh-k) / .86)}.kdh-pause:active{transform:scale(.94)}
.kdh-row{display:grid;grid-template-columns:1.35fr 1fr;gap:16px}
.kdh-card{display:flex;flex-direction:column;gap:12px;min-width:0;padding:20px 22px;border-radius:16px;background:var(--kdn-surface);border:1px solid var(--kdn-line)}
.kdh-card header{display:flex;align-items:center;justify-content:space-between;gap:12px}
.kdh-card h2{margin:0;font-size:17px;font-weight:800;color:var(--kdn-ink)}
.kdh-link{display:inline-flex;align-items:center;gap:4px;align-self:flex-start;border:0;background:none;padding:0;color:var(--kdn-accent-text,var(--kdn-accent));font:inherit;font-size:14px;font-weight:700;cursor:pointer;background-image:linear-gradient(currentColor,currentColor);background-size:0 1.5px;background-position:0 100%;background-repeat:no-repeat;transition:background-size .2s}
.kdh-link:hover{background-size:100% 1.5px}
.kdh-st .kdh-link{margin-top:auto}
.kdh-table{width:100%;border-collapse:collapse;font-size:15px}
.kdh .kdh-table th{padding:0 12px 8px;text-align:left!important;font-size:13px;font-weight:600;color:var(--kdn-muted);border-bottom:1px solid color-mix(in srgb,var(--kdn-ink) 16%,transparent)}
.kdh .kdh-table td{text-align:left!important;padding:11px 12px;border-bottom:1px solid color-mix(in srgb,var(--kdn-ink) 10%,transparent);color:var(--kdn-ink)}
.kdh-table tr:last-child td{border-bottom:0}
.kdh-table th+th,.kdh-table td+td{border-left:1px solid color-mix(in srgb,var(--kdn-ink) 10%,transparent)}
.kdh-table td.dt{width:96px;font-size:14px;font-weight:600;color:var(--kdn-ink-soft);font-variant-numeric:tabular-nums;white-space:nowrap}
.kdh-table td.nm{font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:0}
.kdh .kdh-table .r{width:92px;text-align:right!important}
.kdh-table td em{font-style:normal;font-size:13px;font-weight:800;color:var(--kdn-ink-soft);font-variant-numeric:tabular-nums}
.kdh-table td em.soon{color:#b45309}.kdh-table td em.now{color:#15803d}
[data-kd-ui="dark"] .kdh-table td em.soon{color:#fbbf24}[data-kd-ui="dark"] .kdh-table td em.now{color:#4ade80}
.kdh-table tbody tr{transition:background .15s}.kdh-table tbody tr:hover{background:color-mix(in srgb,var(--kdn-ink) 3%,transparent)}
.kdh .none{margin:0;font-size:15px;color:var(--kdn-ink-soft)}
/* 바로가기: 만화 그림 빼고 글자 중심 카드(마우스 올리면 2px 떠오름) */
.kdh-shortcuts h2{font-size:20px!important;font-weight:800!important}
.kdh-shortcuts .kdn-sc{min-height:0!important;padding:18px 20px!important;border-radius:16px!important;gap:6px!important;background:var(--kdn-surface)!important;border:1px solid var(--kdn-line)!important;box-shadow:none!important;transition:transform .18s ease,border-color .18s ease,box-shadow .18s ease!important}
.kdh-shortcuts .kdn-sc:hover{transform:translateY(-2px);border-color:color-mix(in srgb,var(--kdn-ink) 28%,var(--kdn-line))!important;box-shadow:0 6px 18px rgba(20,24,33,.08)!important}
.kdh-shortcuts .kdn-sc:active{transform:translateY(0) scale(.99)}
.kdh-shortcuts .kdn-sc-illo{display:none!important}
.kdh-shortcuts .kdn-sc-title{font-size:17px!important;font-weight:800!important;color:var(--kdn-ink)!important}
.kdh-shortcuts .kdn-sc-desc{font-size:14px!important;line-height:1.5!important;color:var(--kdn-ink-soft)!important;max-width:none!important}
.kdh-shortcuts .kdn-sc-arrow{transition:transform .18s ease}.kdh-shortcuts .kdn-sc:hover .kdn-sc-arrow{transform:translateX(3px)}
@media (prefers-reduced-motion:reduce){.kdh-shortcuts .kdn-sc,.kdh-shortcuts .kdn-sc-arrow{transition:none!important}.kdh-shortcuts .kdn-sc:hover{transform:none}}
@media (prefers-reduced-motion:reduce){.kdh-photo img,.kdh-panel .clock i,.kdh-hero[data-enter] .kdh-panel{animation:none}.kdh-panel .bar i{transition:none}}
@media (max-width:1100px){.kdh-row{grid-template-columns:1fr}}
@media (max-width:640px){.kdh-hero{min-height:280px}.kdh-panel{margin:12px;padding:16px 18px;min-width:0;width:calc(100% - 24px)}}
`;

const WEEK_EN = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];
function MobileDashboard({ setHomeSlot, onOpenRecords = null, student, name, lesson, openStudent, onNavigate, onOpenStudentView, shortcuts = [], exam, examZone = [], now, academicCalendar }) {
  const date = `${WEEK_EN[now.getDay()]} · ${String(now.getMonth() + 1).padStart(2, "0")}.${String(now.getDate()).padStart(2, "0")}`;
  return <main className="kdm-dash">
    <header className="kdm-dash-head">{getUiMode() === "light-new" && <CampusScenes />}<small>{date}</small><b>{student ? `${name || ""}님, 안녕하세요` : `안녕하세요${name ? `, ${name}` : ""}`}</b></header>
    {!student && getUiMode()==="light-new" && <aside ref={setHomeSlot} className="ln-home-dock no-print" aria-label="오늘 할 일과 바로가기" />}
    {exam && <DashboardExamStrip exam={exam} now={now} onStart={examZone[0]?.onClick} />}
    {!student && onOpenRecords && <RecordDeadlineStrip now={now} onOpen={onOpenRecords} />}
    <section className={`kdm-hero${student ? " is-lesson" : ""}`}>
      {student ? <MobileLessonHero lesson={lesson} now={now} onOpen={() => onNavigate("timetable")} />
        : <DashboardStudentCard student={openStudent} onSearch={() => onNavigate("grades", { focusSearch: true })} onOpenStudentView={onOpenStudentView} />}
    </section>
    {shortcuts.length > 0 && <section className="kdm-quick" aria-label="바로가기">
      {shortcuts.slice(0, 8).map(item => <button key={item.key} type="button" onClick={item.onClick} title={item.text}>
        <span className={`ic il-${SHORTCUT_ILLOS[item.key] ? item.key : "grades"}`} aria-hidden="true" dangerouslySetInnerHTML={{ __html: SHORTCUT_ILLOS[item.key] || SHORTCUT_ILLOS.grades }} />
        <span className="lb">{item.title}</span>
      </button>)}
    </section>}
    {upcomingAcademicEvents(academicCalendar, now).length > 0 && <section className="kdm-upcoming"><DashboardUpcoming calendar={academicCalendar} now={now} /></section>}
  </main>;
}

// 휴대폰 학생 홈 진한 카드: 다음(지금) 수업을 크게, 아래에 오늘 수업 띠.
function MobileLessonHero({ lesson, now, onOpen }) {
  const slot = lesson?.slot;
  const dayIdx = now.getDay() - 1;
  const day = slot?.day || (dayIdx >= 0 && dayIdx <= 4 ? DAYS[dayIdx] : null);
  const cells = day ? PERIODS.map((p, pi) => ({ p, pi, c: lesson?.grid?.[day]?.[pi] })) : [];
  const cell = slot ? lesson.grid?.[slot.day]?.[slot.pi] : null;
  const place = !cell ? "" : cell.type === "move" ? (cell.roomLabel || (cell.group ? `이동수업 ${cell.group}` : "")) : (cell.location || "우리 반 교실");
  return <button type="button" className="kdm-lesson" onClick={onOpen}>
    <span className="k"><b>{!slot ? "오늘 수업" : slot.state === "now" ? `지금 수업 · ${slot.period}교시` : `다음 수업 · ${slot.period}교시`}</b>{slot && <time>{clockText(slot.start)}</time>}</span>
    <strong>{slot ? (cell ? (cell.displaySubject || cell.subject) : "수업 없음") : lesson?.hasTimetable === false ? "등록된 시간표가 없어요" : "오늘 남은 수업이 없어요"}{place && <small>{place}</small>}</strong>
    {cells.length > 0 && <span className="strip">{cells.map(item => <i key={item.p} className={slot && item.pi === slot.pi ? "on" : slot && day === slot.day && item.pi < slot.pi ? "past" : ""}>{item.c ? String(item.c.displaySubject || item.c.subject).slice(0, 3) : "-"}</i>)}</span>}
  </button>;
}

// 대시보드 바로가기 카드 오른쪽 아래의 둥근 도형 그림. 색은 CSS 변수(--i1 옅은 면, --i2 진한 면, --i3 주황 점)로 모드별로 바꿉니다.
const SHORTCUT_ILLOS = (() => {
  const f = n => `style="fill:var(--i${n})"`;
  const svg = (w, h, body) => `<svg viewBox="0 0 ${w} ${h}" width="100%" height="100%">${body}</svg>`;
  const book = svg(96, 80, `<rect x="10" y="18" width="40" height="52" rx="10" ${f(1)}/><rect x="44" y="18" width="40" height="52" rx="10" ${f(2)}/><rect x="18" y="30" width="22" height="5" rx="2.5" style="fill:var(--kdn-surface)"/><rect x="18" y="40" width="16" height="5" rx="2.5" style="fill:var(--kdn-surface)"/><circle cx="74" cy="16" r="10" ${f(3)}/>`);
  const chart = svg(96, 80, `<rect x="14" y="44" width="18" height="30" rx="7" ${f(1)}/><rect x="39" y="28" width="18" height="46" rx="7" ${f(2)}/><rect x="64" y="12" width="18" height="62" rx="7" ${f(3)}/>`);
  const cells = Array.from({ length: 12 }, (_, i) => `<rect x="${22 + (i % 4) * 14}" y="${38 + Math.floor(i / 4) * 12}" width="9" height="7" rx="3" ${i === 6 ? f(3) : 'style="fill:var(--kdn-surface)"'}/>`).join("");
  const cal = svg(96, 80, `<rect x="14" y="14" width="64" height="58" rx="14" ${f(1)}/><rect x="14" y="14" width="64" height="16" rx="8" ${f(2)}/>${cells}`);
  const users = svg(96, 80, `<circle cx="36" cy="30" r="13" ${f(1)}/><rect x="16" y="46" width="40" height="26" rx="13" ${f(1)}/><circle cx="62" cy="26" r="11" ${f(2)}/><rect x="46" y="40" width="34" height="24" rx="12" ${f(2)}/><circle cx="80" cy="14" r="7" ${f(3)}/>`);
  const shield = svg(96, 80, `<path d="M48 8 76 18v20c0 18-14 30-28 36C34 68 20 56 20 38V18z" ${f(1)}/><path d="m36 40 9 9 17-18" style="stroke:var(--i2);fill:none" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>`);
  const sliders = svg(96, 80, `<rect x="12" y="20" width="72" height="12" rx="6" ${f(1)}/><circle cx="62" cy="26" r="10" ${f(2)}/><rect x="12" y="46" width="72" height="12" rx="6" ${f(1)}/><circle cx="34" cy="52" r="10" ${f(3)}/>`);
  const notice = svg(96, 80, `<rect x="12" y="16" width="62" height="42" rx="16" ${f(1)}/><path d="M28 56 22 70 40 58z" ${f(1)}/><rect x="24" y="30" width="30" height="6" rx="3" ${f(2)}/><rect x="24" y="41" width="20" height="6" rx="3" ${f(2)}/><circle cx="78" cy="18" r="8" ${f(3)}/>`);
  const folder = svg(96, 80, `<rect x="14" y="22" width="66" height="48" rx="12" ${f(1)}/><path d="M14 30a10 10 0 0 1 10-10h16l8 8h22a10 10 0 0 1 10 10v2H14z" ${f(2)}/><circle cx="72" cy="56" r="8" ${f(3)}/>`);
  return { grades: book, classGrades: chart, gradeLookup: chart, timetable: cal, teacherZone: users, minimumAchievement: shield, admin: sliders, zone: chart, notice, folder, contacts: users, records: book, minimum: shield };
})();

// 생기부 마감 띠: 입력 완료·제출 날짜와 D-day. 제출일이 지나면 저절로 사라집니다(날짜는 해마다 여기서 바꿔요).
function RecordDeadlineStrip({ now = new Date(), onOpen }) {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const items = RECORD_DEADLINES.map(item => { const d = new Date(`${item.date}T00:00:00`); return { ...item, d, left: Math.round((d.getTime() - today) / 86400000) }; });
  if (items.every(item => item.left < 0)) return null;
  const next = items.find(item => item.left >= 0);
  const tone = next.left <= 3 ? "is-hot" : next.left <= 14 ? "is-near" : "";
  const dLabel = left => left === 0 ? "D-DAY" : left > 0 ? `D-${left}` : "지남";
  return <section className={`kdn-recdl ${tone}`} aria-label="생기부 마감 일정">
    <div className="t"><em>생기부 마감</em><b>{next.label}까지 {next.left === 0 ? "오늘이 마감이에요" : `${next.left}일 남았어요`}</b></div>
    <ol>{items.map(item => <li key={item.key} className={item.left < 0 ? "is-done" : item === next ? "is-next" : ""}><span>{item.label}</span><b>{item.d.getMonth() + 1}.{item.d.getDate()}({"일월화수목금토"[item.d.getDay()]})</b><i>{dLabel(item.left)}</i></li>)}</ol>
    {onOpen && <button type="button" data-kdn-bare onClick={onOpen}>생기부 작성 열기 <ArrowRight size={16} /></button>}
  </section>;
}

// 대시보드 상단 정기시험 띠: D-day, 시험 날짜별 진행(완료·오늘·예정), 끝난 뒤엔 성적 처리 단계.
function DashboardExamStrip({ exam, now, onStart }) {
  const dayMs = 86400000;
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const start = new Date(`${exam.date}T00:00:00`).getTime();
  const end = exam.endDate ? new Date(`${exam.endDate}T00:00:00`).getTime() : start;
  const days = [];
  for (let t = start; t <= end && days.length < 10; t += dayMs) {
    const d = new Date(t);
    if (d.getDay() === 0 || d.getDay() === 6) continue;
    days.push({ t, label: `${d.getMonth() + 1}.${d.getDate()}(${WEEKDAY_KO[d.getDay()]})`, state: t < today ? "done" : t === today ? "today" : "next" });
  }
  const dayIndex = days.findIndex(day => day.state === "today");
  const fmt = t => { const d = new Date(t); return `${d.getMonth() + 1}.${d.getDate()}(${WEEKDAY_KO[d.getDay()]})`; };
  const title = exam.phase === "before" ? (exam.d === 1 ? "내일부터 시험 기간이에요" : `시험까지 ${exam.d}일 남았어요`)
    : exam.phase === "today" ? (dayIndex >= 0 ? `오늘은 시험 ${dayIndex + 1}일차예요` : "시험 기간이에요")
    : "시험이 끝났어요 · 성적 처리 기간";
  const sub = exam.phase === "after" ? "성적 산출과 결과 확인을 이어서 하세요" : "시험이 끝난 다음 주 수요일까지 성적 메뉴를 먼저 보여줘요";
  return <section className="kdn-dash-exam" aria-label="정기시험 일정">
    <div className="kdn-dash-exam-dd"><small>정기시험</small><b>{exam.dLabel === "D-day" ? "D-DAY" : exam.dLabel}</b></div>
    <div className="kdn-dash-exam-text">
      <small>{exam.label} · {fmt(start)}{end !== start ? ` ~ ${fmt(end)}` : ""}</small>
      <b>{title}</b>
      <span>{sub}</span>
    </div>
    <ol className="kdn-dash-exam-days">
      {days.map((day, index) => <li key={day.t} className={`is-${day.state}`}><i />{day.state === "today" ? `오늘 · ${index + 1}일차` : day.label}</li>)}
      <li className={exam.phase === "after" ? "is-today" : "is-step"}><i />성적 산출</li>
      <li className="is-step"><i />결과 확인</li>
    </ol>
    <button type="button" className="kdn-dash-exam-go" onClick={onStart}>성적 산출 바로가기 <ArrowRight size={16} /></button>
  </section>;
}

// 수업 카운트다운: 지금 수업이면 끝나기까지, 다음 수업이면 시작까지 남은 시간을 큰 고정폭 숫자로(1초마다 갱신).
function LessonCountdown({ slot }) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => { const timer = window.setInterval(() => setNow(new Date()), 1000); return () => window.clearInterval(timer); }, []);
  const targetMinutes = slot.state === "now" ? slot.start + LESSON_MINUTES : slot.start;
  const left = Math.max(0, targetMinutes * 60 - (now.getHours() * 3600 + now.getMinutes() * 60 + now.getSeconds()));
  const parts = [["시", Math.floor(left / 3600)], ["분", Math.floor(left / 60) % 60], ["초", left % 60]].filter(([unit, value], index) => index > 0 || value > 0);
  return <div style={dash.countdown} aria-label={`${slot.state === "now" ? "수업 종료" : "수업 시작"}까지 남은 시간`}>
    <span style={dash.countdownLabel}>{slot.state === "now" ? "끝나기까지" : "시작까지"}</span>
    <span style={dash.countdownDigits}>
      {parts.map(([unit, value], index) => <React.Fragment key={unit}>
        {index > 0 && <span style={dash.countdownSep} aria-hidden="true">:</span>}
        <span style={dash.countdownCell}><b style={{ ...dash.countdownNum, ...(index === 0 ? dash.countdownNumLead : {}) }}>{String(value).padStart(2, "0")}</b><small style={dash.countdownUnit}>{unit}</small></span>
      </React.Fragment>)}
    </span>
  </div>;
}

function DashboardLessonCard({ lesson, onOpen }) {
  const slot = lesson?.slot;
  const cell = slot ? lesson.grid?.[slot.day]?.[slot.pi] : null;
  const place = !cell ? "" : cell.type === "move" ? [cell.group && `이동수업 ${cell.group}`, cell.roomLabel && (cell.moved ? `${cell.roomLabel}로 이동` : cell.roomLabel)].filter(Boolean).join(" · ") : (cell.location || "우리 반 교실");
  return <>
    <span style={dash.cardKicker}>{!slot ? "오늘 수업" : slot.state === "now" ? "지금 수업" : "다음 수업"}</span>
    {slot ? <>
      <b style={dash.cardBig}>{slot.period}교시</b>
      <span style={dash.cardTime}>{slot.day}요일 · {clockText(slot.start)}–{clockText(slot.start + LESSON_MINUTES)}</span>
      <LessonCountdown slot={slot} />
      <div style={dash.cardRow}><span style={dash.cardLabel}>과목</span><b style={dash.cardValue}>{cell ? cell.displaySubject || cell.subject : "수업 없음"}</b></div>
      {place && <div style={dash.cardRow}><span style={dash.cardLabel}>교실</span><b style={dash.cardValue}>{place}</b></div>}
    </> : <b style={dash.cardValue}>{lesson?.hasTimetable === false ? "등록된 시간표가 없어요." : "오늘 남은 수업이 없어요."}</b>}
    <button type="button" onClick={onOpen} style={dash.cardButton}>시간표 전체 보기 <ArrowRight size={15} /></button>
  </>;
}

function DashboardStudentCard({ student, onSearch, onOpenStudentView }) {
  if (!student) return <>
    <span style={dash.cardKicker}>학생 바로 찾기</span>
    <b style={dash.cardValue}>아직 연 학생이 없어요.</b>
    <span style={dash.cardTime}>학번이나 이름으로 검색하면 성적부터 NAVI까지 한 번에 열립니다.</span>
    <button type="button" onClick={onSearch} style={dash.cardButtonAccent}><Search size={16} /> 학생 검색하기</button>
  </>;
  const views = [["grades", "성적 리포트"], ["consultation", "관심대학 · 상담"], ["susiNaviBeta", "NAVI 분석"], ["timetable", "개인 시간표"]];
  return <>
    <span style={dash.cardKicker}>최근 연 학생</span>
    <b style={dash.cardBig}>{student.name || "이름 미등록"}</b>
    <span style={dash.cardTime}>{[student.sid, student.classLabel].filter(Boolean).join(" · ")}</span>
    <div style={dash.cardLinks}>
      {views.map(([view, label]) => <button key={view} type="button" onClick={() => onOpenStudentView(view)} style={dash.cardLink}>{label}<ArrowRight size={14} /></button>)}
    </div>
  </>;
}

const dash = {
  page: { maxWidth: 1240, margin: "0 auto", padding: "56px 24px 72px", color: "var(--kdn-ink)" },
  hero: { display: "flex", flexWrap: "wrap", gap: 48, alignItems: "center" },
  heroText: { flex: "1 1 460px", minWidth: 0, display: "flex", flexDirection: "column", gap: 24 },
  h1: { margin: 0, fontSize: "clamp(38px, 5.6vw, 64px)", lineHeight: 1.18, fontWeight: 900, letterSpacing: "-.025em" },
  sub: { margin: 0, maxWidth: 520, fontSize: 18.5, lineHeight: 1.7, color: "var(--kdn-ink-soft)" },
  ctaRow: { display: "flex", gap: 12, flexWrap: "wrap" },
  cta: { display: "inline-flex", alignItems: "center", gap: 10, minHeight: 54, padding: "0 26px", borderRadius: 14, border: 0, background: "var(--kdn-accent)", color: "var(--kdn-accent-ink)", fontSize: 17, fontWeight: 900, cursor: "pointer" },
  ctaGhost: { display: "inline-flex", alignItems: "center", gap: 10, minHeight: 54, padding: "0 24px", borderRadius: 14, border: "1px solid var(--kdn-line)", background: "transparent", color: "var(--kdn-ink)", fontSize: 17, fontWeight: 900, cursor: "pointer" },
  note: { margin: 0, display: "flex", alignItems: "center", gap: 8, fontSize: 14.5, fontWeight: 700, color: "var(--kdn-muted)" },
  heroSide: { flex: "1 1 460px", minWidth: 0, position: "relative", paddingBottom: 8 },
  art: { height: 300, borderRadius: 26, overflow: "hidden" },
  floatCard: { position: "relative", margin: "-150px 0 0 28px", width: "min(400px, calc(100% - 28px))", display: "grid", gap: 10, padding: "24px 24px 20px", borderRadius: 24, background: "var(--kdn-surface)", border: "1px solid var(--kdn-line)", boxShadow: "0 24px 60px rgba(0,0,0,.35)" },
  cardKicker: { fontSize: 14, fontWeight: 800, color: "var(--kdn-muted)" },
  countdown: { display: "grid", gap: 6, padding: "12px 14px", borderRadius: 14, background: "var(--kdn-surface-2)", border: "1px solid var(--kdn-line)" },
  countdownLabel: { fontSize: 12.5, fontWeight: 600, color: "var(--kdn-muted)", letterSpacing: ".04em" },
  countdownDigits: { display: "flex", alignItems: "flex-start", gap: 6 },
  countdownCell: { display: "grid", justifyItems: "center", gap: 2 },
  countdownNum: { fontFamily: "var(--kdn-num-font)", fontSize: 30, fontWeight: 700, lineHeight: 1, color: "var(--kdn-ink)", fontVariantNumeric: "tabular-nums" },
  countdownNumLead: { color: "var(--kdn-accent)" },
  countdownSep: { fontSize: 22, lineHeight: "30px", color: "var(--kdn-muted)" },
  countdownUnit: { fontSize: 11.5, fontWeight: 500, color: "var(--kdn-muted)" },
  cardBig: { fontSize: 40, fontWeight: 950, lineHeight: 1.05, letterSpacing: "-.02em" },
  cardTime: { fontSize: 15, fontWeight: 700, color: "var(--kdn-ink-soft)", lineHeight: 1.5 },
  cardRow: { display: "grid", gap: 3, paddingTop: 12, borderTop: "1px solid var(--kdn-line)" },
  cardLabel: { fontSize: 13.5, fontWeight: 800, color: "var(--kdn-muted)" },
  cardValue: { fontSize: 20, fontWeight: 900, lineHeight: 1.35 },
  cardButton: { display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 6, minHeight: 44, marginTop: 6, borderRadius: 12, border: "1px solid var(--kdn-line)", background: "transparent", color: "var(--kdn-ink)", fontSize: 14.5, fontWeight: 900, cursor: "pointer" },
  cardButtonAccent: { display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 8, minHeight: 48, marginTop: 6, borderRadius: 12, border: 0, background: "var(--kdn-accent)", color: "var(--kdn-accent-ink)", fontSize: 15.5, fontWeight: 900, cursor: "pointer" },
  cardLinks: { display: "grid", gap: 6, paddingTop: 12, borderTop: "1px solid var(--kdn-line)" },
  cardLink: { display: "flex", alignItems: "center", justifyContent: "space-between", minHeight: 42, padding: "0 12px", borderRadius: 11, border: 0, background: "var(--kdn-surface-2)", color: "var(--kdn-ink)", fontSize: 15, fontWeight: 800, cursor: "pointer" },
  shortcuts: { marginTop: 64, display: "grid", gap: 18 },
  h2: { margin: 0, fontSize: 24, fontWeight: 900 },
  grid: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 16 },
  shortcut: { display: "grid", gap: 10, alignContent: "start", textAlign: "left", padding: 22, borderRadius: 22, background: "var(--kdn-surface)", border: "1px solid var(--kdn-line)", color: "var(--kdn-ink)", cursor: "pointer", font: "inherit" },
  shortcutIcon: { width: 46, height: 46, borderRadius: 15, display: "inline-flex", alignItems: "center", justifyContent: "center", background: "var(--kdn-accent-soft)", color: "var(--kdn-accent-text)" },
  shortcutTitle: { fontSize: 18.5, fontWeight: 900 },
  shortcutText: { fontSize: 15, lineHeight: 1.6, color: "var(--kdn-ink-soft)" },
  shortcutGo: { display: "inline-flex", alignItems: "center", gap: 4, marginTop: 4, fontSize: 14, fontWeight: 900, color: "var(--kdn-accent-text)" },
};

// 로그인 전 화면: 로그인 창 아래 '선생님 가입 신청'으로 가입(담당 과목 선택 포함) 화면을 바로 엽니다.
function LoginOrSignup({ attemptLogin, showToast, renderSignup, variant = "" }) {
  const [signup, setSignup] = useState(false);
  if (signup && renderSignup) {
    return (
      <div>
        {renderSignup()}
        <button type="button" className="kd-signup-link" onClick={() => setSignup(false)}>← 로그인으로 돌아가기</button>
      </div>
    );
  }
  return (
    <div>
      <UnifiedLoginGate label={SITE_TITLE} attemptLogin={attemptLogin} showToast={showToast} satisfies={() => true} hint={null} variant={variant} />
      {renderSignup && <button type="button" className="kd-signup-link" onClick={() => setSignup(true)}>{variant === "photo" ? <>학교 계정이 없으신가요? <b>선생님 계정 신청 →</b></> : <>선생님 계정이 없나요? <b>가입 신청 →</b></>}</button>}
    </div>
  );
}

// 첫 화면: 학교 사진 배경 + 왼쪽 소개 글 + 오른쪽 로그인 카드.
// 배경 사진은 public/school-corridor.webp(없으면 따뜻한 햇살 색 배경). 학교 사진으로 바꾸려면 그 파일과 PHOTO_CREDIT만 바꾸면 돼요.
function NewUiLanding({ attemptLogin, showToast, renderSignup }) {
  const [guide, setGuide] = useState(false);
  useEffect(() => { if (!guide) return undefined; const esc = e => { if (e.key === "Escape") setGuide(false); }; window.addEventListener("keydown", esc); return () => window.removeEventListener("keydown", esc); }, [guide]);
  return (
    <div className="kdl" style={{ fontFamily: "'Pretendard','KDRound','Apple SD Gothic Neo',sans-serif" }}>
      <style>{globalCss}{LANDING_CSS}</style>
      <div className="kdl-bg" aria-hidden="true" />
      {getUiMode() === "light-new" && <CampusFlight />}
      <header className="kdl-top">
        <div className="kdl-brand">{getUiMode() === "light-new" ? <CampusMark inverse /> : <span className="kdl-logo">KD</span>}<b>KDTIME</b><i /><span>광덕고등학교</span></div>
        <div className="kdl-tools"><button type="button" data-kdn-bare className="kdl-guide-btn" onClick={() => setGuide(true)}>이용 안내</button><i /><div className="kdl-mode"><UiModeMenu /></div></div>
      </header>
      <main className="kdl-main">
        <section className="kdl-copy">
          <p className="kdl-kicker">{getUiMode()==="light-new" ? "광덕고등학교" : "GWANGDEOK HIGH SCHOOL"}</p>
          <h1>{getUiMode()==="light-new" ? "오늘의 학교, 한눈에." : <>오늘의 수업부터,<br />내일의 진로까지.</>}</h1>
          <p className="kdl-sub">이동수업 시간표와 학급 공지,<br />성적·진학 상담 자료를 한곳에서 확인해요.</p>
        </section>
        <section className="kdl-card" aria-label="로그인">
          <LoginOrSignup attemptLogin={attemptLogin} showToast={showToast} renderSignup={renderSignup} variant="photo" />
        </section>
      </main>
      <footer className="kdl-foot">
        <span>광덕고등학교 · KDTIME{SITE_TITLE.includes("BETA") ? " [BETA]" : ""}{getUiMode() === "light-new" ? "" : ` · ${PHOTO_CREDIT}`}</span>
        <span>이동수업 시간표 · 성적·진학 · 학급 공지 · 선생님 ZONE</span>
      </footer>
      {guide && <div className="kdl-modal" role="dialog" aria-modal="true" aria-label="이용 안내" onClick={e => { if (e.target === e.currentTarget) setGuide(false); }}>
        <div className="kdl-sheet">
          <header><b>KDTIME 이용 안내</b><button type="button" data-kdn-bare onClick={() => setGuide(false)} aria-label="닫기"><X size={18} /></button></header>
          <ul>{LANDING_FEATURES.map(item => <li key={item.title}><span className="ic">{item.icon}</span><span><b>{item.title}</b><small>{item.text}</small></span></li>)}</ul>
          <p>학생 · 선생님 · 관리자 모두 같은 로그인 창을 써요. 로그인이 안 되면 담임 선생님이나 관리자에게 문의해 주세요.</p>
        </div>
      </div>}
    </div>
  );
}
const LANDING_CSS = `
.kdl *,.kdl *::before,.kdl *::after{box-sizing:border-box}
.kdl-field input{width:100%;min-width:0}.kdl .kd-social-row>*{min-width:0}
.kdl{position:relative;min-height:100vh;display:flex;flex-direction:column;color:#fff;isolation:isolate;overflow:hidden}
.kdl-bg{position:absolute;inset:0;z-index:-1;background-color:#3b2c20;
  background-image:linear-gradient(90deg,rgba(18,14,10,.78) 0%,rgba(18,14,10,.52) 38%,rgba(18,14,10,.12) 70%,rgba(18,14,10,.05) 100%),url(/school-corridor.webp),
  repeating-linear-gradient(115deg,rgba(255,226,170,.0) 0 70px,rgba(255,226,170,.10) 70px 110px,rgba(255,226,170,0) 110px 190px),
  radial-gradient(120% 90% at 78% 30%,#d9a066 0%,#8a5a34 38%,#3b2c20 75%);
  background-size:cover,cover,auto,cover;background-position:center,center,center,center;background-repeat:no-repeat,no-repeat,repeat,no-repeat}
.kdl-top{display:flex;align-items:center;justify-content:space-between;gap:16px;padding:22px clamp(18px,3vw,40px)}
.kdl-brand{display:flex;align-items:center;gap:12px;font-size:15px;font-weight:600;color:rgba(255,255,255,.92)}
.kdl-logo{width:40px;height:40px;border-radius:6px;background:#c2410c;color:#fff;display:grid;place-items:center;font-weight:800;font-size:15px;letter-spacing:.02em}
.kdl-brand b{font-size:22px;font-weight:700;letter-spacing:.08em;color:#fff}
.kdl-brand i,.kdl-tools i{width:1px;height:18px;background:rgba(255,255,255,.5)}
.kdl-tools{display:flex;align-items:center;gap:14px}
.kdl-guide-btn{border:0;background:transparent;color:#fff;font:inherit;font-size:15px;font-weight:600;cursor:pointer;padding:6px 4px}.kdl-guide-btn:hover{text-decoration:underline;text-underline-offset:4px}
.kdl-mode{color:var(--kdn-ink)}
.kdl-mode>div>button[aria-haspopup]{background:rgba(0,0,0,.22)!important;border-color:rgba(255,255,255,.55)!important;color:#fff!important}
.kdl-mode>div>button[aria-haspopup] svg{color:#fff!important}
.kdl-main{flex:1;display:flex;align-items:center;justify-content:space-between;gap:40px;padding:24px clamp(18px,4.5vw,72px) 40px;flex-wrap:wrap}
.kdl-copy{flex:1 1 420px;max-width:620px;text-shadow:0 2px 18px rgba(0,0,0,.35)}
.kdl-kicker{margin:0 0 18px;font-size:15px;font-weight:600;letter-spacing:.22em;color:rgba(255,255,255,.9)}
.kdl-copy h1{margin:0 0 22px;font-family:'Noto Serif KR','Nanum Myeongjo',serif;font-weight:600;font-size:clamp(40px,5vw,66px);line-height:1.22;letter-spacing:-.02em;color:#fff;word-break:keep-all}
.kdl-sub{margin:0;font-size:clamp(16px,1.4vw,19px);line-height:1.7;color:rgba(255,255,255,.92);word-break:keep-all}
.kdl-card{flex:0 1 460px;width:100%;max-width:460px;margin-right:clamp(0px,4vw,60px);padding:40px 40px 30px;border-radius:12px;background:var(--kdn-surface,#fff);color:var(--kdn-ink,#1f2430);box-shadow:0 24px 60px rgba(0,0,0,.28);text-shadow:none}
.kdl-form{display:grid;gap:0}
.kdl-form h2{margin:0;font-size:34px;font-weight:800;letter-spacing:-.03em}
.kdl-lead{margin:8px 0 26px;font-size:15.5px;color:var(--kdn-ink-soft,#3a4150)}
.kdl-field{display:grid;gap:8px;margin-bottom:18px}.kdl-field span{font-size:15px;font-weight:800}
.kdl-field input{height:48px;padding:0 16px;border-radius:6px;border:1px solid var(--kdn-control-line,#c3c9d3);background:var(--kdn-surface,#fff);color:var(--kdn-ink,#1f2430);font:inherit;font-size:16px;outline:none;transition:border-color .15s,box-shadow .15s}
.kdl-field input:focus{border-color:#c2410c;box-shadow:0 0 0 3px rgba(194,65,12,.16)}
.kdl-check{display:flex;align-items:center;gap:9px;margin:2px 0 20px;font-size:15px;cursor:pointer;color:var(--kdn-ink,#1f2430)}.kdl-check input{width:18px;height:18px;accent-color:#c2410c}
.kdl-err{margin:-8px 0 14px;font-size:13.5px;font-weight:700;color:#b3261e}
.kdl-go{display:flex;align-items:center;justify-content:center;gap:10px;height:52px;border:0;border-radius:6px;background:#c2410c;color:#fff;font:inherit;font-size:17px;font-weight:700;cursor:pointer;transition:background .15s}.kdl-go:hover{background:#a8360a}.kdl-go:disabled{opacity:.7;cursor:wait}
.kdl .kd-social{margin-top:20px;gap:14px}.kdl .kd-social-or{font-size:14px}
.kdl .kd-social-row{display:grid;grid-template-columns:1fr 1fr;gap:12px}
.kdl .kd-social-btn{height:50px!important;border-radius:6px!important;border:1px solid var(--kdn-control-line,#c3c9d3)!important;background:var(--kdn-surface,#fff)!important;color:var(--kdn-ink,#1f2430)!important;font-size:15.5px!important;font-weight:600!important}
.kdl .kd-social-btn:hover{border-color:var(--kdn-ink,#1f2430)!important}
.kdl .kd-social-note{display:none}
.kdl .kd-signup-link{margin:18px 0 0;padding:0;text-align:left;font-size:14.5px;color:var(--kdn-ink-soft,#3a4150)}.kdl .kd-signup-link b{color:#c2410c;text-decoration:underline;text-underline-offset:4px;font-weight:700}
.kdl-foot{display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;padding:18px clamp(18px,3vw,40px) 24px;font-size:15px;font-weight:500;color:rgba(255,255,255,.9);text-shadow:0 1px 8px rgba(0,0,0,.4)}
.kdl-modal{position:fixed;inset:0;z-index:50;background:rgba(10,8,6,.5);display:grid;place-items:center;padding:20px}
.kdl-sheet{width:min(560px,100%);padding:24px;border-radius:14px;background:var(--kdn-surface,#fff);color:var(--kdn-ink,#1f2430);box-shadow:0 24px 60px rgba(0,0,0,.3)}
.kdl-sheet header{display:flex;align-items:center;justify-content:space-between;margin-bottom:14px}.kdl-sheet header b{font-size:19px}.kdl-sheet header button{border:0;background:transparent;color:inherit;cursor:pointer;padding:4px}
.kdl-sheet ul{list-style:none;margin:0;padding:0;display:grid;gap:12px}.kdl-sheet li{display:flex;gap:12px;align-items:flex-start}
.kdl-sheet .ic{flex:none;width:40px;height:40px;border-radius:10px;display:grid;place-items:center;background:var(--kdn-accent-soft,#fff0e6);color:var(--kdn-accent-text,#b23e0c)}
.kdl-sheet li b{display:block;font-size:15.5px}.kdl-sheet li small{display:block;font-size:14px;line-height:1.55;color:var(--kdn-ink-soft,#3a4150)}
.kdl-sheet p{margin:16px 0 0;font-size:13.5px;color:var(--kdn-muted,#5d6574)}
@media (max-width:860px){.kdl-main{padding-top:8px;gap:26px}.kdl-copy{flex-basis:100%}.kdl-card{margin:0 auto;padding:28px 22px 22px}.kdl-brand>span:last-child,.kdl-brand>i{display:none}.kdl-foot span:last-child{display:none}
  .kdl-bg{background-image:linear-gradient(180deg,rgba(18,14,10,.75) 0%,rgba(18,14,10,.45) 50%,rgba(18,14,10,.6) 100%),url(/school-corridor-1280.webp),repeating-linear-gradient(115deg,rgba(255,226,170,0) 0 70px,rgba(255,226,170,.10) 70px 110px,rgba(255,226,170,0) 110px 190px),radial-gradient(120% 90% at 78% 30%,#d9a066 0%,#8a5a34 38%,#3b2c20 75%)}}
`;

const LANDING_FEATURES = [
  { title: "이동수업 시간표", text: "학생별 · 학급별 · 이동수업반별 시간표와 명단을 바로 조회해요.", icon: <Calendar size={22} /> },
  { title: "성적 · 진학", text: "내신 추이, 대학 탐색, 수시 NAVI 분석과 지원 구성을 한 흐름으로 봐요.", icon: <BookOpen size={22} /> },
  { title: "학급 공지", text: "공지사항 · 제출 · 신청 · 상담 알림과 수업자료를 한곳에서 받아요.", icon: <Bell size={22} /> },
  { title: "선생님 ZONE", text: "성적 산출, 공지·수업자료, 최소성취수준 관리를 선생님 계정으로.", icon: <Users size={22} /> },
];

// 고정 색 그림이라 화면 모드 색 변환을 거치지 않도록 문자열로 넣습니다(밤하늘 + 학교 건물).
/* 날짜·시간: 학기 자동 판단, 1초/30초 시계, 시간대별 대시보드 그림 */
// 학기 기준: 3월 1일 ~ 8월 15일 = 1학기, 8월 16일 ~ 다음 해 2월 = 2학기(여름방학까지는 1학기 시간표 유지).
function semesterForDate(date = new Date(), calendar = null) {
  // 관리자 > 학사일정에 개학일이 있으면 그 날짜(월·일)를 기준으로, 없으면 기본 규칙으로 판단합니다.
  const md = value => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value || "")); return m ? Number(m[2]) * 100 + Number(m[3]) : null; };
  const s1 = md(calendar?.sem1Start), s2 = md(calendar?.sem2Start);
  const kst = new Date(+date + 9 * 3600000);
  if (s1 && s2) {
    const today = (kst.getUTCMonth() + 1) * 100 + kst.getUTCDate();
    return today >= s1 && today < s2 ? "sem1" : "sem2";
  }
  const month = kst.getUTCMonth() + 1, day = kst.getUTCDate();
  if (month >= 3 && month <= 7) return "sem1";
  if (month === 8) return day <= 15 ? "sem1" : "sem2";
  return "sem2";
}
function useNow(intervalMs = 1000) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => { const timer = window.setInterval(() => setNow(new Date()), intervalMs); return () => window.clearInterval(timer); }, [intervalMs]);
  return now;
}
const WEEKDAY_KO = ["일", "월", "화", "수", "목", "금", "토"];
const twoDigits = value => String(value).padStart(2, "0");
// 시간대별 장면: 낮(7~16시) 파란 하늘과 해, 저녁(17~18시) 노을, 밤(19~6시) 달과 별.
function heroSceneFor(hour) {
  if (hour >= 7 && hour < 17) return { sky: "#7fb2e5", sky2: "#bcd8f2", ground: "#5f7fa8", building: "#e9eef6", tower: "#f6f8fb", window: "#b8c7da", lit: "#ff9a5c", body: '<circle cx="384" cy="54" r="24" fill="#ffd36b"/><circle cx="384" cy="54" r="36" fill="#ffd36b" opacity=".22"/>', stars: "", clockFace: "#7fb2e5", clockHand: "#ffffff", door: "#5f7fa8" };
  if (hour >= 17 && hour < 19) return { sky: "#f0915f", sky2: "#f6c58f", ground: "#5b3c4e", building: "#7a4d5c", tower: "#8b5866", window: "#a36c74", lit: "#ffd36b", body: '<circle cx="384" cy="118" r="26" fill="#ffd36b" opacity=".95"/>', stars: "", clockFace: "#5b3c4e", clockHand: "#ffd36b", door: "#5b3c4e" };
  return null;
}
function heroSvgForHour(hour) {
  const scene = heroSceneFor(hour);
  if (!scene) return LANDING_HERO_SVG;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="100%" viewBox="0 0 460 230" preserveAspectRatio="xMidYMax slice">
<defs><linearGradient id="kdsky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${scene.sky}"/><stop offset="1" stop-color="${scene.sky2}"/></linearGradient></defs>
<rect width="460" height="230" fill="url(#kdsky)"/>${scene.body}
<g fill="#ffffff" opacity=".7"><ellipse cx="90" cy="54" rx="34" ry="10"/><ellipse cx="118" cy="46" rx="22" ry="9"/><ellipse cx="270" cy="38" rx="26" ry="8"/></g>
<rect x="0" y="196" width="460" height="34" fill="${scene.ground}"/><rect x="100" y="112" width="260" height="86" rx="6" fill="${scene.building}"/><rect x="200" y="82" width="60" height="116" rx="6" fill="${scene.tower}"/>
<circle cx="230" cy="106" r="12" fill="${scene.clockFace}"/><path d="M230 99v7l4 3" stroke="${scene.clockHand}" stroke-width="2.2" fill="none" stroke-linecap="round"/>
<rect x="120" y="128" width="22" height="18" rx="4" fill="${scene.lit}"/><rect x="152" y="128" width="22" height="18" rx="4" fill="${scene.window}"/><rect x="120" y="158" width="22" height="18" rx="4" fill="${scene.window}"/><rect x="152" y="158" width="22" height="18" rx="4" fill="${scene.lit}"/>
<rect x="286" y="128" width="22" height="18" rx="4" fill="${scene.window}"/><rect x="318" y="128" width="22" height="18" rx="4" fill="${scene.lit}"/><rect x="286" y="158" width="22" height="18" rx="4" fill="${scene.lit}"/><rect x="318" y="158" width="22" height="18" rx="4" fill="${scene.window}"/>
<rect x="218" y="166" width="24" height="32" rx="10" fill="${scene.door}"/></svg>`;
}
// 상단 메뉴의 날짜·시간 알약: 학기 · 월.일(요일) · 시:분 (+ 수업 중이면 교시)
function NavClock({ semester }) {
  const now = useNow(1000);
  const slot = lessonSlotAt(now);
  return <div className="kdn-nav-clock" aria-label={`${now.getMonth() + 1}월 ${now.getDate()}일 ${WEEKDAY_KO[now.getDay()]}요일 ${now.getHours()}시 ${now.getMinutes()}분`}>
    {semester && <span className="kdn-nav-clock-sem">{semester === "sem2" ? "2학기" : "1학기"}</span>}
    <span className="kdn-nav-clock-date">{twoDigits(now.getMonth() + 1)}.{twoDigits(now.getDate())} <small>{WEEKDAY_KO[now.getDay()]}</small></span>
    <span className="kdn-nav-clock-time">{twoDigits(now.getHours())}<i>:</i>{twoDigits(now.getMinutes())}</span>
    {slot?.state === "now" && <span className="kdn-nav-clock-period">{slot.period}교시</span>}
  </div>;
}
// 대시보드 그림 위 시계 배지
// 학사일정에서 오늘 이후 가장 가까운 일정(60일 이내)
function nextAcademicEvent(calendar, now = new Date()) {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  return (calendar?.events || [])
    // 여러 날 일정(시험·방학)은 진행 중이면 오늘(D-DAY)로 봅니다.
    .map(event => { const start = new Date(`${event.date}T00:00:00`).getTime(); const end = event.endDate ? new Date(`${event.endDate}T00:00:00`).getTime() : start; return { ...event, time: start <= today && today <= end ? today : start }; })
    .filter(event => event.label && Number.isFinite(event.time) && event.time >= today && event.time - today <= 60 * 86400000)
    .sort((a, b) => a.time - b.time)
    .map(event => ({ ...event, days: Math.round((event.time - today) / 86400000) }))[0] || null;
}
// 대시보드 '다가오는 일정': 진행 중이거나 45일 안의 학사일정 최대 3개(작게, 한 줄씩).
function upcomingAcademicEvents(calendar, now = new Date(), limit = 3) {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  return (calendar?.events || []).map(event => {
    const start = new Date(`${event.date}T00:00:00`).getTime();
    const end = event.endDate ? new Date(`${event.endDate}T00:00:00`).getTime() : start;
    return { ...event, start, end, ongoing: start <= today && today <= end, days: Math.round((start - today) / 86400000) };
  }).filter(event => event.label && Number.isFinite(event.start) && event.end >= today && event.start - today <= 45 * 86400000)
    .sort((a, b) => a.start - b.start).slice(0, limit);
}
function DashboardUpcoming({ calendar, now }) {
  const events = upcomingAcademicEvents(calendar, now, 2);
  if (!events.length) return null;
  const md = time => { const d = new Date(time); return `${d.getMonth() + 1}.${d.getDate()}(${WEEKDAY_KO[d.getDay()]})`; };
  return <div className="kdn-dash-upcoming" aria-label="다가오는 학사일정">
    <button type="button" data-kdn-bare className="hd" onClick={() => fireOverlay("kd:calendar")} title="학사일정 달력 열기"><Calendar size={14} /> 다가오는 일정 ›</button>
    <ul>{events.map(event => <li key={`${event.date}-${event.label}`} title={`${md(event.start)}${event.end > event.start ? `~${md(event.end)}` : ""} ${event.label}`}>
      <span className="dt">{md(event.start)}</span>
      <b>{event.label}</b>
      <em className={event.ongoing ? "is-now" : event.days <= 7 ? "is-soon" : ""}>{event.ongoing ? "진행 중" : event.days === 0 ? "D-DAY" : `D-${event.days}`}</em>
    </li>)}</ul>
  </div>;
}

function HeroClockBadge({ now, semester, calendar }) {
  const slot = lessonSlotAt(now);
  const upcoming = nextAcademicEvent(calendar, now);
  const status = slot ? (slot.state === "now" ? `${slot.period}교시 수업 중` : `다음 ${slot.period}교시 ${clockText(slot.start)}`) : (now.getDay() === 0 || now.getDay() === 6 ? "주말" : "오늘 수업 끝");
  return <div className="kdn-hero-clock" aria-hidden="true">
    <span className="kdn-hero-clock-date">{now.getFullYear()}. {now.getMonth() + 1}. {now.getDate()}. {WEEKDAY_KO[now.getDay()]}요일</span>
    <b className="kdn-hero-clock-time">{twoDigits(now.getHours())}<i>:</i>{twoDigits(now.getMinutes())}<small>{twoDigits(now.getSeconds())}</small></b>
    <span className="kdn-hero-clock-chips"><em>{semester === "sem2" ? "2학기" : "1학기"}</em><em>{status}</em>{upcoming && <em className="is-dday">{upcoming.label} {upcoming.days === 0 ? "D-DAY" : `D-${upcoming.days}`}</em>}</span>
  </div>;
}

const LANDING_HERO_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="100%" viewBox="0 0 460 230" preserveAspectRatio="xMidYMax slice">
<rect width="460" height="230" fill="#1f2238"/><circle cx="380" cy="56" r="24" fill="#f7d9a8"/><circle cx="390" cy="49" r="22" fill="#1f2238"/>
<g fill="#e9e3d6" opacity=".85"><circle cx="60" cy="40" r="1.8"/><circle cx="140" cy="76" r="1.4"/><circle cx="236" cy="32" r="1.8"/><circle cx="300" cy="96" r="1.4"/><circle cx="440" cy="120" r="1.4"/><circle cx="30" cy="120" r="1.4"/></g>
<rect x="0" y="196" width="460" height="34" fill="#181a2b"/><rect x="100" y="112" width="260" height="86" rx="6" fill="#2d3050"/><rect x="200" y="82" width="60" height="116" rx="6" fill="#383c62"/>
<circle cx="230" cy="106" r="12" fill="#1f2238"/><path d="M230 99v7l4 3" stroke="#f7d9a8" stroke-width="2.2" fill="none" stroke-linecap="round"/>
<rect x="120" y="128" width="22" height="18" rx="4" fill="#ff9a5c"/><rect x="152" y="128" width="22" height="18" rx="4" fill="#4a4e78"/><rect x="120" y="158" width="22" height="18" rx="4" fill="#4a4e78"/><rect x="152" y="158" width="22" height="18" rx="4" fill="#ff9a5c"/>
<rect x="286" y="128" width="22" height="18" rx="4" fill="#4a4e78"/><rect x="318" y="128" width="22" height="18" rx="4" fill="#ff9a5c"/><rect x="286" y="158" width="22" height="18" rx="4" fill="#ff9a5c"/><rect x="318" y="158" width="22" height="18" rx="4" fill="#4a4e78"/>
<rect x="218" y="166" width="24" height="32" rx="10" fill="#1f2238"/></svg>`;


function ClassicMegaNav({ active, onSwitch, onLogout, onEditProfile, showAdmin, showTeacherZone, showMinimumAchievement, accountSwitcher = null }) {
  const items = [
    { key: "grades", label: "성적", icon: "📊", activeBg:"linear-gradient(135deg,#e9f3ff,#eef4ff)", activeColor:"#2d5f96" },
    { key: "timetable", label: "시간표", icon: "🗓️", activeBg:"linear-gradient(135deg,#eef8f4,#e7f5ee)", activeColor:"#34705a" },
    ...(showTeacherZone ? [{ key: "teacherZone", label: "선생님 ZONE", icon: "🧮", activeBg:"linear-gradient(135deg,#fff3e8,#fbe9df)", activeColor:"#8a5740" }] : []),
    ...(showMinimumAchievement ? [{ key: "minimumAchievement", label: "최소성취수준", icon: "🛡️", activeBg:"linear-gradient(135deg,#f7eef8,#f1e9f7)", activeColor:"#765285" }] : []),
    ...(showAdmin ? [{ key: "admin", label: "관리자", icon: "⚙️", activeBg:"linear-gradient(135deg,#f0f2f8,#e8edf7)", activeColor:"#4f6387" }] : []),
  ];
  return (
    <div className="no-print" style={megaNavStyles.wrap}>
      <div style={megaNavStyles.inner}>
        <div style={megaNavStyles.brand}>
          <span style={{ width: 41, height: 41, display: "inline-flex", alignItems: "center", justifyContent: "center", borderRadius: 13, color: "#fff", background: "linear-gradient(135deg,#2f6fb0,#7167b5)", boxShadow: "0 8px 20px rgba(55,83,150,0.26)" }}><Sparkles size={20} /></span>
          <span style={{ fontWeight: 950, fontSize: 17.5, letterSpacing: "-.035em" }}>{SITE_TITLE}</span>
        </div>
        <div style={megaNavStyles.tabs}>
          {items.map(it => (
            <button
              key={it.key}
              onClick={() => onSwitch(it.key)}
              style={{ ...megaNavStyles.tab, ...(active === it.key ? { ...megaNavStyles.tabActive, background:it.activeBg, color:it.activeColor, borderColor:`${it.activeColor}33` } : {}) }}
            >
              <span style={{ marginRight: 6 }}>{it.icon}</span>{it.label}
            </button>
          ))}
        </div>
        <div style={megaNavStyles.accountActions}><UiModeSwitch compact />{accountSwitcher}<button type="button" aria-label="안내 모아보기" title="안내 모아보기" style={megaNavStyles.profileButton} onClick={() => fireOverlay("kd:notices")}><Bell size={16}/></button>{onEditProfile && <button style={megaNavStyles.profileButton} onClick={onEditProfile}><Settings size={13}/>내 정보 수정</button>}<button style={styles.secondaryBtn} onClick={onLogout}>로그아웃</button></div>
      </div>
    </div>
  );
}
const megaNavStyles = {
  wrap: { position: "sticky", top: 0, zIndex: 40, background: "rgba(250,251,253,.94)", backdropFilter: "blur(18px)", borderBottom: "1px solid #e4e9f0", boxShadow: "0 8px 28px rgba(55,72,110,0.08)" },
  inner: { maxWidth: 1160, margin: "0 auto", padding: "13px 20px", display: "flex", alignItems: "center", gap: 20, flexWrap: "wrap" },
  brand: { display: "flex", alignItems: "center", gap: 12, marginRight: 10, fontWeight: 950, letterSpacing: "-0.4px" },
  tabs: { display: "flex", gap: 7, flex: 1, alignItems: "center", flexWrap:"wrap" },
  // borderColor를 따로 적어 두어야 활성 탭이 풀릴 때 테두리가 검게 바뀌지 않습니다.
  tab: { border: "1px solid #e0e6ee", borderColor: "#e0e6ee", background: "rgba(255,255,255,.9)", padding: "10px 15px", borderRadius: 13, fontSize: 13.5, fontWeight: 875, color: "#667386", cursor: "pointer", transition: "all 0.16s ease", boxShadow:"0 3px 10px rgba(55,72,110,.04)" },
  tabActive: { boxShadow: "0 7px 18px rgba(55,83,150,0.13)", transform:"translateY(-1px)" },
  accountActions: { display:"flex",alignItems:"center",gap:7,marginLeft:"auto" },
  profileButton: { display:"inline-flex",alignItems:"center",gap:5,border:"1px solid #d6deea",background:"#fff",padding:"8px 11px",borderRadius:10,color:"#52627a",fontSize:11.5,fontWeight:900,cursor:"pointer" },
};

// 로그인 뒤 자료 불러오기 화면: 몇 개를 받았는지 막대로 보여 줘요(멈춘 게 아니라는 걸 알 수 있게).
const LOAD_KEYS_TOTAL = 19;
function LoadingScreen({ done = 0, total = LOAD_KEYS_TOTAL }) {
  return <CampusLoading done={done} total={total} />;
}

function TopBar({ teacherWeek = false, tab, setTab, grade, setGrade, semester, setSemester, meta, onBackToSections, canViewStudentTools = true, allowedGrades = null, compact = false }) {
  // 새 UI 넓은 화면: 시간표도 다른 업무 화면처럼 왼쪽 메뉴로(위쪽 탭은 폰에서만).
  const ttRail = isNewUi() && canViewStudentTools ? <WorkRail label="시간표 메뉴" groups={[{ label: "시간표 조회", items: [
    ...(teacherWeek ? [{key:"teacherWeek", label:"교사 시간표",icon:<Calendar size={18}/>, active:tab==="teacherWeek",onClick:()=>setTab("teacherWeek")}] : []),
    { key: "student", label: "학생 조회", icon: <Search size={18} />, active: tab === "student", onClick: () => setTab("student") },
    { key: "classPrint", label: "학급별 조회", icon: <Users size={18} />, active: tab === "classPrint", onClick: () => setTab("classPrint") },
    { key: "subjectGroup", label: "이동수업반별 명단", icon: <ClipboardList size={18} />, active: tab === "subjectGroup", onClick: () => setTab("subjectGroup") },
  ] }]} footer={<div className="kdr-scope"><span className="kdr-h">{WORK_YEAR}학년도</span><div className="kdr-sel"><select aria-label="보는 학기" value={semester} onChange={event => setSemester(event.target.value)}><option value="sem1">1학기</option><option value="sem2">2학기</option></select></div></div>} /> : null;
  const navigation = <nav className="kdr-legacy-nav" style={{ ...styles.nav, ...(compact ? styles.navCompact : {}) }}>
    {onBackToSections && <NavBtn active={false} onClick={onBackToSections} icon={<ArrowRight size={15} style={{ transform: "rotate(180deg)" }} />} label="메뉴로" />}
    {teacherWeek && <NavBtn active={tab === "teacherWeek"} onClick={()=>setTab("teacherWeek")} icon={<Calendar size={15} />} label="교사 시간표" />}
    {canViewStudentTools && <NavBtn active={tab === "student"} onClick={() => setTab("student")} icon={<Search size={15} />} label="학생 조회" />}
    {canViewStudentTools && <NavBtn active={tab === "classPrint"} onClick={() => setTab("classPrint")} icon={<Users size={15} />} label="학급별 조회" />}
    {canViewStudentTools && <NavBtn active={tab === "subjectGroup"} onClick={() => setTab("subjectGroup")} icon={<ClipboardList size={15} />} label="이동수업반별 명단" />}
  </nav>;
  // 선생님 화면(compact)은 위 학생 작업 줄에 학년 선택이 있어 여기서는 학기만 둬요(학년 선택이 두 군데 생기지 않게).
  const scopes = <>
    {!compact && <ScopeGroup label="학년">{GRADES.map(g => {
      const permissionDisabled = Array.isArray(allowedGrades) && !allowedGrades.map(String).includes(String(g));
      const disabled = DISABLED_GRADES.includes(g) || permissionDisabled;
      return <ScopeBtn key={g} active={grade === g} disabled={disabled} onClick={() => setGrade(g)}>{g}학년{DISABLED_GRADES.includes(g) ? " (준비중)" : permissionDisabled ? " (권한없음)" : ""}</ScopeBtn>;
    })}</ScopeGroup>}
    <SemesterScope semester={semester} setSemester={setSemester} />
  </>;
  if (compact) return (<>{ttRail}
    <div style={{ ...styles.topbar, ...styles.topbarCompact }} className="no-print kdr-tt-bar">
      <div style={styles.compactToolbarSingle}>
        <div style={styles.compactMenuGroup}>{navigation}</div>
        <span style={styles.compactToolbarDivider} />
        <div style={styles.compactScopeGroup}>{scopes}</div>
      </div>
    </div></>
  );
  return (
    <div style={styles.topbar} className="no-print">
      <div style={styles.topbarRow}>
        <div style={styles.brand}>
          <span style={{ width: 40, height: 40, display: "inline-flex", alignItems: "center", justifyContent: "center", borderRadius: 13, color: "#fff", background: "linear-gradient(135deg,#2f6fb0,#7167b5)", boxShadow: "0 7px 17px rgba(49,91,56,0.22)" }}><Sparkles size={19} /></span>
          <div>
            <div style={{ ...styles.brandTitle, fontWeight: 900 }}>{SITE_TITLE}</div>
            <div style={styles.brandSub}>{meta?.updatedAt ? `최근 업데이트 · ${new Date(meta.updatedAt).toLocaleString("ko-KR")}` : "데이터 없음"}</div>
          </div>
        </div>
        {navigation}
      </div>
      <div style={styles.scopeRow}>{scopes}</div>
    </div>
  );
}
function AdminTemplateDownloads({ showToast }) {
  const [diagnosing, setDiagnosing] = useState(false);
  const [diagnosis, setDiagnosis] = useState(null);

  const downloadWorkbook = async (type) => {
    try {
      const XLSX = await loadXLSX();
      const workbook = XLSX.utils.book_new();
      const addSheet = (name, rows, widths = []) => {
        const sheet = XLSX.utils.aoa_to_sheet(rows);
        if (widths.length) sheet["!cols"] = widths.map(width => ({ wch: width }));
        XLSX.utils.book_append_sheet(workbook, sheet, name.slice(0, 31));
      };
      let fileName = "광덕고_업로드양식.xlsx";
      if (type === "teacher") {
        fileName = "선생님_계정_업로드양식.xlsx";
        addSheet("선생님 계정", [
          ["이름", "아이디", "비밀번호", "학교역할", "담당학년", "담임반", "성적조회학년", "시간표조회학년", "담당과목", "대상반"],
        ], [14, 16, 14, 13, 10, 10, 16, 16, 18, 16]);
        addSheet("작성 안내", [["학교역할", "학급담임 / 학년부장 / 교과담임 중 하나"], ["권한 학년", "여러 학년은 1,2처럼 쉼표로 구분"], ["담당과목·대상반", "여러 과목은 행을 나누어 등록하거나 홈페이지에서 추가 수정"]], [22, 58]);
      } else if (type === "student") {
        fileName = `${WORK_YEAR}학년도_학생_계정_업로드양식.xlsx`;
        addSheet("학생 계정", [["학번", "이름", "초기비밀번호", "학년", "반", "번호", "입학연도"]], [12, 14, 16, 9, 9, 9, 12]);
        addSheet("작성 안내", [["입력 방법", "열 제목을 유지하고 두 번째 줄부터 한 학생씩 작성합니다."], ["학번", "학교에서 사용하는 다섯 자리 학번을 입력합니다."], ["초기비밀번호", "빈칸으로 두면 새 계정마다 다른 코드가 생성됩니다."]], [20, 64]);
      } else if (type === "roster") {
        fileName = `${WORK_YEAR}학년도_이동수업_명단_업로드양식.xlsx`;
        addSheet("학생 명단", [["학번", "이름", "원소속반", "번호", "과목", "분반", "개설반"]], [12, 14, 12, 9, 18, 10, 10]);
        addSheet("작성 안내", [["입력 방법", "시트 이름과 열 제목을 유지하고 두 번째 줄부터 학생별 수강 과목을 한 줄씩 입력합니다."], ["원소속반", "학생의 소속 학급 번호를 숫자로 입력합니다."], ["분반·개설반", "분반에는 이동수업 기호를, 개설반에는 수업이 열리는 반 번호를 입력합니다."]], [20, 70]);
      } else if (type === "grades") {
        fileName = `${WORK_YEAR}학년도_성적_통합_업로드양식.xlsx`;
        addSheet("1-1 성적", [["학번", "이름", "반", "번호", "과목", "학점", "원점수", "성취도", "석차등급", "석차", "수강자수", "과목유형"]], [12, 14, 8, 8, 20, 8, 10, 10, 12, 9, 11, 13]);
        addSheet("2학년 3월 모의고사", [["학번", "이름", "반", "번호", "국어 등급", "국어 원점수", "수학 등급", "수학 원점수", "영어 등급", "영어 원점수", "한국사 등급", "통합사회 등급", "통합과학 등급"]], [12, 14, 8, 8, 12, 13, 12, 13, 12, 13, 13, 15, 15]);
        addSheet("업로드 안내", [["시트명", "예: 1-1 성적, 2-1 성적, 2학년 3월 모의고사"], ["교과 성적", "학생별로 과목마다 한 줄씩 작성합니다."], ["모의고사", "시트 이름에 학년과 응시 월을 적고 한 학생을 한 줄에 작성합니다."]], [20, 64]);
      } else if (type === "admission") {
        fileName = "대입전형표_업로드양식.xlsx";
        addSheet("대입 전형", [["대학교", "지역", "계열구분", "모집단위", "전형", "교과반영비율", "공통과목 반영여부", "일반선택 반영여부", "진로선택 반영여부", "융합선택 반영여부", "수능최저 반영 과목수", "수능최저 합", "수능최저 반영 과목", "전형특이사항"], ["광덕대학교", "경기", "자연", "전체 모집단위", "지역균형", "교과 90% + 출결 10%", "석차등급", "석차등급", "성취도", "성취도", 2, 6, "국,수,영,(사,과)", "예시 문구"]], [18, 10, 12, 22, 18, 22, 18, 18, 18, 18, 25, 15, 23, 38]);
      }
      XLSX.writeFile(workbook, fileName);
      showToast(`${fileName} 다운로드를 시작했습니다.`, "success");
    } catch (error) {
      showToast(`양식 생성 실패: ${error?.message || error}`, "error");
    }
  };

  const runDiagnosis = async () => {
    setDiagnosing(true);
    setDiagnosis(null);
    const result = await diagnoseStorageConnection();
    setDiagnosis(result);
    showToast(result.ok ? "Firebase Storage 연결이 정상입니다." : `Storage 연결 실패: ${result.code || result.error}`, result.ok ? "success" : "error");
    setDiagnosing(false);
  };

  const items = [
    ["teacher", "선생님 계정", "교직원 계정과 역할·권한 일괄 등록"],
    ["student", "학생 계정", "학번·이름·초기비밀번호·반·번호"],
    ["roster", "이동수업 명단", "과목·분반·개설반 명단"],
    ["grades", "성적·모의고사", "학기 성적과 모의고사 원점수·등급 입력"],
    ["admission", "대입 전형표", "최저·반영과목·선택과목 반영 방식"],
  ];
  return (
    <div>
      <div style={accountConsole.panel}>
        <div style={accountConsole.panelHeader}><div><div style={accountConsole.panelTitle}>엑셀 업로드 양식 다운로드</div><div style={accountConsole.panelDescription}>열 제목은 그대로 두고 두 번째 줄부터 입력하세요. 대입 전형 양식의 예시 행은 실제 자료로 교체하세요.</div></div></div>
        <div style={accountConsole.templateGrid}>
          {items.map(([key, title, description]) => (
            <button key={key} type="button" onClick={() => downloadWorkbook(key)} style={accountConsole.templateCard}>
              <span style={accountConsole.templateIcon}><FileSpreadsheet size={19} /></span>
              <span style={accountConsole.templateContent}>
                <strong style={accountConsole.templateTitle}>{title}</strong>
                <small style={accountConsole.templateDescription}>{description}</small>
                <span style={accountConsole.templateAction}><Download size={13} /> XLSX 다운로드</span>
              </span>
            </button>
          ))}
        </div>
      </div>
      <div style={accountConsole.panel}>
        <div style={accountConsole.panelHeader}><div><div style={accountConsole.panelTitle}>양식·첨부파일 연결 진단</div><div style={accountConsole.panelDescription}>버그리포트 이미지와 교과 반영표 등 첨부파일 저장 경로를 실제 업로드·삭제 방식으로 확인합니다.</div></div></div>
        <div style={accountConsole.diagnosticCard}>
          <span style={accountConsole.diagnosticIcon}>{diagnosis?.ok ? <Check size={19} /> : <Upload size={19} />}</span>
          <div style={accountConsole.diagnosticCopy}>
            <strong>Firebase Storage 연결 상태</strong>
            <span>익명 인증, 업로드 권한, 삭제 권한을 한 번에 검사합니다. 테스트 파일은 확인 직후 자동 삭제됩니다.</span>
          </div>
          <button style={{ ...styles.primaryBtn, ...accountConsole.diagnosticButton }} onClick={runDiagnosis} disabled={diagnosing}>{diagnosing ? <Loader2 size={14} className="spin" /> : <Upload size={14} />} {diagnosing ? "진단 중" : "연결 테스트"}</button>
        </div>
        {diagnosis && <div style={{ ...(diagnosis.ok ? styles.okBanner : styles.warnBanner), marginTop: 10, lineHeight: 1.5 }}>{diagnosis.ok ? <Check size={14} /> : <AlertTriangle size={14} />}{diagnosis.ok ? `정상 연결 · ${diagnosis.bucket}${diagnosis.authenticated ? " · 익명 인증 확인" : ""}` : `${diagnosis.code || "연결 오류"} · ${diagnosis.error}`}</div>}
      </div>
    </div>
  );
}

// 학년·학기 선택: 시간표·관리자·선생님 ZONE이 모두 이 부품을 씁니다(새 UI에서는 uiMode.js의 .kd-scope 묶음 버튼 모양).
function ScopeGroup({ label, children }) { return <div className="kd-scope" role="group" aria-label={label} style={styles.scopeGroup}><span className="kd-scope-label" style={styles.scopeLabel}>{label}</span><div className="kd-scope-row" style={styles.scopeBtnRow}>{children}</div></div>; }
function ScopeBtn({ active, onClick, children, disabled }) { return <button type="button" className="kd-scope-btn" aria-pressed={!!active && !disabled} onClick={disabled ? undefined : onClick} disabled={disabled} style={{ ...styles.scopeBtn, ...(active && !disabled ? styles.scopeBtnActive : {}), ...(disabled ? styles.scopeBtnDisabled : {}) }}>{children}</button>; }
function SemesterScope({ semester, setSemester }) { return <ScopeGroup label="학기"><ScopeBtn active={semester === "sem1"} onClick={() => setSemester("sem1")}>1학기</ScopeBtn><ScopeBtn active={semester === "sem2"} onClick={() => setSemester("sem2")}>2학기</ScopeBtn></ScopeGroup>; }
function NavBtn({ active, onClick, icon, label }) { return <button aria-pressed={active} onClick={onClick} style={{ ...styles.navBtn, ...(active ? styles.navBtnActive : {}) }}>{icon}<span>{label}</span></button>; }

function EmptyState() { return <div style={styles.emptyBox}><Database size={28} color="#c4bfae" /><div style={{ fontWeight: 700, marginTop: 10 }}>등록된 데이터가 없습니다</div><div style={{ fontSize: 13, color: "#8a8578", marginTop: 4 }}>관리자 탭에서 이동수업 명단(엑셀)과 학급 시간표(PDF/한글/엑셀)를 업로드하면 조회가 가능해집니다.</div></div>; }

function StudentOwnTimetable({ student, build, grade, setGrade }) {
  const result = build(student.id);
  return (
    <div>
      {!result ? (
        <div style={{ fontSize: 13, color: "#8a8578" }}>아직 {grade}학년 시간표 데이터가 준비되지 않았습니다. 학년을 바꿔서 확인해보세요.</div>
      ) : (
        <TimetableCard result={result} sid={student.id} />
      )}
      <div style={{ marginTop: 12 }}>
        <ScopeGroup label="학년">{GRADES.map(g => <ScopeBtn key={g} active={grade === g} disabled={DISABLED_GRADES.includes(g)} onClick={() => setGrade(g)}>{g}학년{DISABLED_GRADES.includes(g) ? " (준비중)" : ""}</ScopeBtn>)}</ScopeGroup>
      </div>
    </div>
  );
}

function StudentView({
  roster,
  build,
  hasAnyData,
  selectedSid,
  onSelectedSidChange,
  homeClass = "",
  searchInHeader = false,
  sharedQuery,
  onSharedQueryChange,
}) {
  const [localQuery, setLocalQuery] = useState("");
  const [localSid, setLocalSid] = useState(null);
  const controlledSid = selectedSid !== undefined;
  const controlledQuery = sharedQuery !== undefined;
  const sid = controlledSid ? selectedSid : localSid;
  const query = controlledQuery ? sharedQuery : localQuery;
  const setSid = value => controlledSid ? onSelectedSidChange?.(value) : setLocalSid(value);
  const setQuery = value => controlledQuery ? onSharedQueryChange?.(value) : setLocalQuery(value);
  useEffect(() => {
    const exactId = query.trim();
    if (!sid && exactId && roster?.[exactId]) setSid(exactId);
  }, [query, sid, roster]); // eslint-disable-line

  const matches = useMemo(() => {
    if (!query.trim()) return [];
    const q = query.trim();
    return Object.entries(roster).filter(([id, student]) => (
      id.includes(q)
      || (student.name || "").includes(q)
      || `${student.class}반${student.number}번`.includes(q.replace(/\s/g, ""))
    )).slice(0, 8);
  }, [query, roster]);
  const result = sid ? build(sid) : null;
  if (!hasAnyData) return <EmptyState />;
  return (
    <div>
      {searchInHeader ? !sid && <div className="no-print kd-tt-search-hint">
        <h1 style={styles.h1}><ToolMark tool="student"/>학생 조회</h1>
        <ClassStudentPicker roster={roster} homeClass={homeClass} onPick={id => { setSid(id); setQuery(id); }} />
      </div> : <div className={getUiMode() === "light-new" && controlledSid && controlledQuery && result ? "no-print ln-tt-repeat" : "no-print"}>
        <h1 style={styles.h1}>학생 시간표 조회</h1>
        <p style={styles.pMuted}>학번, 이름, 또는 "3반 12번"처럼 입력해 검색하세요.</p>
        <div style={styles.searchBox}>
          <Search size={16} color="#a39d8c" />
          <input
            value={query}
            onChange={event => {
              const nextValue = event.target.value;
              setQuery(nextValue);
              const trimmed = nextValue.trim();
              if (!/^\d{5}$/.test(trimmed) && trimmed !== String(sid || "")) setSid(null);
            }}
            placeholder="학번 또는 이름"
            style={styles.searchInput}
          />
          {query && <X size={16} color="#a39d8c" style={{ cursor: "pointer" }} onClick={() => { setQuery(""); setSid(null); }} />}
        </div>
        {matches.length > 0 && !sid && (
          <div style={styles.matchList}>
            {matches.map(([id, student]) => (
              <button key={id} style={styles.matchItem} onClick={() => { setSid(id); setQuery(id); }}>
                <span style={{ fontWeight: 600 }}>{student.name}</span>
                <span style={styles.matchMeta}>{student.class}반 {student.number}번 · {id}</span>
              </button>
            ))}
          </div>
        )}
        {query && matches.length === 0 && !sid && <div style={{ fontSize: 12.5, color: "#a39d8c", marginTop: 8 }}>일치하는 학생이 없습니다.</div>}
      </div>}
      {sid && !result && <div style={styles.warnBanner}><AlertTriangle size={14} /> 선택한 학생의 현재 학년·학기 시간표 데이터가 없습니다.</div>}
      {result && getUiMode() === "light-new" && <style>{"@page classTimetable {size:A4 portrait;margin:6mm 10mm}"}</style>}
      {result && <TimetableCard result={result} sid={sid} />}
    </div>
  );
}

// 주간표와 학생별 일괄 출력은 대상이 다르다. 브라우저의 인쇄 단축키도 열린 보기만 출력한다.
const CLASS_WEEK_PRINT = `
@media print {
  @page classWeek {size:A4 portrait;margin:14mm 11mm}
  body:has(.ln-class-preview, .ln-teacher-week) :not(:has(#print-area), #print-area, #print-area *) {display:none!important}
  body:has(.ln-class-preview, .ln-teacher-week), body:has(.ln-class-preview, .ln-teacher-week) :has(#print-area) {
    display:block!important;position:static!important;overflow:visible!important;width:auto!important;max-width:none!important;height:auto!important;min-height:0!important;margin:0!important;padding:0!important;border:0!important;background:white!important;transform:none!important
  }
  .ln-tt-body #print-area {page:classWeek;color:#153347;font:11pt/1.4 Pretendard,"Malgun Gothic",sans-serif;print-color-adjust:exact;-webkit-print-color-adjust:exact}
  .ln-tt-body #print-area :is(h1,h2) {font-size:20pt;margin:0 0 5mm;border-bottom:1.5pt solid #006b58;padding:3mm 0}
  .ln-tt-body #print-area :is(h1,h2) small {float:right;font:10pt/2.8 Pretendard,sans-serif}
  .ln-tt-body #print-area .kdz-week tbody th :is(b,small) {display:block!important;margin:0}
  .ln-tt-body #print-area .kdz-week h3 {display:none}
  .ln-tt-body #print-area table {border-collapse:collapse;table-layout:fixed;width:100%;font:inherit}
  .ln-tt-body #print-area :is(th,td) {text-align:center;vertical-align:middle;padding:2mm;border:.75pt solid #9cb2bf;white-space:normal;word-break:keep-all;overflow-wrap:anywhere}
  .ln-tt-body #print-area th {background:#e8eff3;font-weight:700}
  .ln-tt-body #print-area thead th:first-child {width:18mm}
  .ln-tt-body #print-area tbody tr {height:29mm;break-inside:avoid}
  .ln-tt-body #print-area tbody tr:nth-child(4) > * {border-bottom:1.6pt solid #7799a5}
  .ln-tt-body #print-area tbody th b::after {content:"교시"}
  .ln-tt-body #print-area tbody small {display:block;font-size:9pt;color:#406277}
  .ln-tt-body #print-area td small::before {content:"이동 "}
  .ln-tt-body #print-area .is-today {background:#edf8f4}
}
`;

function ClassPrintView({ initialRoom, grade, semester, tables, names, roster, build, hasAnyData, onLogout, selectedSid, onSelectStudent, onClearStudent }) {
  const classes = useMemo(() => {
    const rooms = new Set(Object.values(roster).map(r => String(r.class)));
    // 명렬표보다 먼저 등록된 시간표도 홈에서 그대로 엽니다.
    Object.keys(tables || {}).forEach(room => {
      if ([..."월화수목금"].some(day => tables[room]?.[day]?.some(Boolean))) rooms.add(room);
    });
    return Array.from(rooms).sort((a, b) => a - b);
  }, [roster, tables]);
  const [sel, setSel] = useState(() => classes.includes(initialRoom) ? initialRoom : classes[0]);
  const [weekMode, setWeekMode] = useState(!selectedSid);
  const [printPerPage, setPrintPerPage] = useState(1);
  const [printPaper, setPrintPaper] = useState("A4");
  // 화면에서는 고른 학생 한 명만 미리 보여 주고(세로로 수십 장 쌓이지 않게), 인쇄할 때는 반 전체가 나와요.
  const [previewSid, setPreviewSid] = useState("");
  const [studentFilter, filterStudents] = useState("");
  const light = getUiMode() === "light-new";
  // 위쪽에서 고른 학생과 본문을 맞춰요: 학생을 고르면 그 반·그 학생으로, 여기서 다른 반을 누르면 위쪽 선택을 비워요
  const selectedClass = selectedSid && roster[selectedSid] ? String(roster[selectedSid].class) : undefined;
  useEffect(() => {
    if (selectedClass === undefined) return;
    setSel(selectedClass);
    setPreviewSid(String(selectedSid));
    setWeekMode(false);
    filterStudents("");
  }, [selectedSid, selectedClass]);
  const pickClass = c => { filterStudents(""); setSel(c); if (c === selectedClass) { setPreviewSid(String(selectedSid)); return; } setPreviewSid(""); if (selectedSid) onClearStudent?.(); };
  const pickPreview = id => { setPreviewSid(id); onSelectStudent?.(id); };
  useEffect(() => { if (classes.length) setSel(current => (current === null || !classes.includes(current) ? classes[0] : current)); }, [classes]);
  const students = useMemo(() => Object.entries(roster).filter(([, s]) => String(s.class) === sel).sort((a, b) => a[1].number - b[1].number), [roster, sel]);
  const weekAvailable = [..."월화수목금"].some(day=>tables?.[sel]?.[day]?.some(Boolean));
  const showingWeek = weekAvailable && (weekMode || !students.length);
  const printableStudents = useMemo(() => showingWeek ? [] : students.map(([id]) => ({ id, result: build(id) })).filter(item => item.result), [showingWeek, students, build]);
  const shownSid = printableStudents.some(item => item.id === previewSid) ? previewSid : printableStudents[0]?.id;
  const selectedButton = useRef(null);
  useEffect(() => {
    // 명단만 스크롤한다. 학생 선택으로 본문의 스크롤 위치를 바꾸지 않는다.
    const button = selectedButton.current;
    if (!button || studentFilter) return;
    const list = button.parentElement;
    const rect = button.getBoundingClientRect();
    const frame = list.getBoundingClientRect();
    if (rect.top < frame.top || rect.bottom > frame.bottom) list.scrollTop += rect.top - frame.top;
    if (rect.left < frame.left || rect.right > frame.right) list.scrollLeft += rect.left - frame.left;
  }, [shownSid, studentFilter, showingWeek]);
  const query = studentFilter.replace(/\s/g, "").toLowerCase();
  // 검색은 화면의 학생 선택만 좁힌다. 반 전체 인쇄 대상과 페이지 순서는 유지한다.
  const matches = query ? printableStudents.filter(({id}) => {
    const s = roster[id];
    return [id, s?.number, s?.name].some(text => String(text ?? "").replace(/\s/g, "").toLowerCase().includes(query));
  }) : printableStudents;
  const printPages = useMemo(() => {
    const size = printPerPage === 2 ? 2 : 1;
    const pages = [];
    for (let index = 0; index < printableStudents.length; index += size) pages.push(printableStudents.slice(index, index + size));
    return pages;
  }, [printableStudents, printPerPage]);
  if (!hasAnyData && !weekAvailable) return <EmptyState />;
  const printOptions = <>
    <div className={light ? "ln-class-choice" : "class-print-layout-control"}>
      <span>용지</span>
      <button type="button" aria-pressed={printPaper==="A4"} className={printPaper==="A4"?"active":""} onClick={()=>setPrintPaper("A4")}>A4</button>
      <button type="button" aria-pressed={printPaper==="B4"} className={printPaper==="B4"?"active":""} onClick={()=>setPrintPaper("B4")}>B4</button>
    </div>
    <div className={light ? "ln-class-choice" : "class-print-layout-control"}>
      <span>한 페이지</span>
      <button type="button" aria-pressed={printPerPage===1} className={printPerPage===1?"active":""} onClick={()=>setPrintPerPage(1)}>1명</button>
      <button type="button" aria-pressed={printPerPage===2} className={printPerPage===2?"active":""} onClick={()=>setPrintPerPage(2)}>2명</button>
    </div>
  </>;
  const printClass = <button type="button" disabled={!printableStudents.length} style={styles.printBtn} onClick={() => printTimetableDocument(printPaper)}><Printer size={14} /> {sel}반 전체 인쇄·PDF</button>;
  const viewSwitch = weekAvailable && <div className={light ? "ln-class-views" : "ln-class-switch"} role="group" aria-label="학급별 조회 방식">
    <button type="button" aria-pressed={showingWeek} onClick={()=>setWeekMode(true)}>학급 시간표</button>
    <button type="button" disabled={!students.length} aria-pressed={!showingWeek} onClick={()=>setWeekMode(false)}>학생별 조회</button>
  </div>;
  return (
    <div className={light ? "ln-class-desk"+(showingWeek ? " ln-class-preview" : "") : showingWeek ? "ln-class-preview" : undefined}>
      {light ? <>
        <header className="ln-class-head no-print">
          <div className="ln-class-title">
            <h1><ToolMark tool="classPrint"/>학급별 조회</h1>
            <select value={sel || ""} onChange={e=>pickClass(e.target.value)} aria-label="조회할 학급">
              {classes.map(room=><option key={room} value={room}>{grade}학년 {room}반</option>)}
            </select>
            <span>{students.length}명</span>
            {onLogout && <button type="button" style={styles.secondaryBtn} onClick={onLogout}>로그아웃</button>}
          </div>
          {showingWeek
            ? <button type="button" style={styles.printBtn} onClick={()=>window.print()}><Printer size={15}/> 인쇄·PDF</button>
            : printClass}
          <div className="ln-class-actions">
            {viewSwitch}
            {!showingWeek && <details className="ln-class-options">
              <summary>인쇄 설정　{printPaper} · <span>한 면에 </span>{printPerPage}명 <ChevronDown size={14}/></summary>
              <div>{printOptions}</div>
            </details>}
          </div>
        </header>
        {!showingWeek && !!printableStudents.length && <aside className="no-print ln-class-students">
          <input type="search" aria-label="반에서 학생 찾기" placeholder="이름·학번 검색" value={studentFilter} onChange={e=>filterStudents(e.target.value)}/>
          <div role="group" aria-label="미리 볼 학생" className="kdc-pick">
            {matches.map(({id}) => {
              const info=roster[id];
              return <button key={id} type="button" data-kdn-bare ref={shownSid===id ? selectedButton : null} aria-pressed={shownSid===id} onClick={()=>pickPreview(id)}>
                <em>{info.number}</em>{info.name || id}{info.name && <small>{id}</small>}
              </button>;
            })}
            {!matches.length && <p role="status">검색 결과 없음</p>}
          </div>
        </aside>}
        {!showingWeek && !printableStudents.length && <p className="ln-class-unavailable no-print">이 학급에는 출력할 학생 시간표가 없습니다.</p>}
      </> : <div className="no-print">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
          <div>
            <h1 style={styles.h1}><ToolMark tool="classPrint"/>{showingWeek ? "학급 시간표" : "학급별 일괄 조회"}</h1>
            {!showingWeek && <p style={styles.pMuted}>학급을 선택하면 그 반 학생 전체의 시간표를 인쇄할 수 있습니다.</p>}
            {viewSwitch}
            {showingWeek && <button type="button" style={styles.printBtn} onClick={() => window.print()}><Printer size={15} /> 인쇄·PDF</button>}
          </div>
          {onLogout && <button style={styles.secondaryBtn} onClick={onLogout}>로그아웃</button>}
        </div>
        <div style={styles.classChips}>{classes.map(c => <button key={c} onClick={() => pickClass(c)} style={{ ...styles.classChip, ...(sel === c ? styles.classChipActive : {}) }}>{c}반</button>)}</div>
        {!showingWeek && sel != null && <div style={{...styles.printBar,alignItems:"center",flexWrap:"wrap"}}>
          <div style={{ color: "#8a8578", fontSize: 13 }}>{sel}반 학생 {students.length}명</div>
          {printOptions}{printClass}
        </div>}
        {!showingWeek && sel != null && isNewUi() && printableStudents.length > 0 && <div className="kdc-pick" role="group" aria-label="미리 볼 학생">{printableStudents.map(item => { const info = roster[item.id] || {}; const on = shownSid === item.id; return <button key={item.id} type="button" data-kdn-bare aria-pressed={on} onClick={() => pickPreview(item.id)}><em>{info.number}</em>{info.name || item.id}</button>; })}</div>}
      </div>}
      {showingWeek && <div className="ln-class-week">
        <style>{CLASS_WEEK_PRINT}</style>
        <div id="print-area" style={{minWidth:0}}>
          <h2 className="print-only">{grade}학년 {sel}반 시간표 <small>{semester === "sem2" ? "2학기" : "1학기"} · {new Date().toLocaleDateString("ko-KR")} 기준</small></h2>
          <ClassWeekCard grid={tables[sel]} label={sel+"반"} names={names}/>
        </div>
        <aside><h3>이동수업 편성</h3>{[..."월화수목금"].map(d=>{
          const moves = (tables[sel][d]||[]).flatMap((lesson,i)=>{
            const m=String(lesson||"").match(/^([A-Z])(?:\(\d+\))?_(.+)$/);
            return m ? [(i+1)+"교시 · "+m[1]+" "+m[2]] : [];
          });
          return <div key={d}><strong>{d}요일</strong>{moves.length ? moves.map(t=><span key={t}>{t}</span>) : <span>—</span>}</div>;
        })}</aside>
      </div>}
      {!showingWeek && getUiMode() === "light-new" && <style>{`@page classTimetable {size:${printPaper} portrait;margin:${printPaper === "B4" ? "7mm 9mm" : "5mm 7mm"}}`}</style>}
      {!showingWeek && <div id="print-area" className={`class-print-root per-page-${printPerPage}`}>{sel != null && printPages.map((page,pageIndex) => <section key={`page-${pageIndex}`} className={`class-print-sheet ${printPerPage===2?"is-two":"is-one"}${isNewUi() && page.some(item => item.id === shownSid) ? " is-preview" : ""}`}>
        {page.map(item => <div key={item.id} className="class-print-slot" data-preview={light && item.id===shownSid || undefined}><TimetableCard result={item.result} sid={item.id} classPreview={light} /></div>)}
        {printPerPage===2 && page.length===1 && <div className="class-print-slot is-empty" aria-hidden="true"/>}
      </section>)}</div>}
    </div>
  );
}

function SubjectGroupView({ roster, enrollments, hasAnyData, announcements }) {
  const bySubject = useMemo(() => {
    const m = {};
    Object.entries(enrollments).forEach(([sid, list]) => {
      list.forEach(c => {
        const key = `${c.subject} (${c.group}) · ${c.hostClass}반개설`;
        if (!m[key]) m[key] = { subject: c.subject, group: c.group, students: [] };
        m[key].students.push({ sid, ...(roster[sid] || {}) });
      });
    });
    Object.values(m).forEach(v => v.students.sort((a, b) => (a.class - b.class) || (a.number - b.number)));
    return Object.entries(m).sort((a, b) => a[0].localeCompare(b[0], "ko"));
  }, [enrollments, roster]);
  const [term, setTerm] = useState("");
  const [chosen, setSel] = useState(null);
  const light = getUiMode()==="light-new";
  const keyword = term.replace(/\s/g,"").toLowerCase();
  const filtered = keyword ? bySubject.filter(([key]) => key.replace(/\s/g,"").toLowerCase().includes(keyword)) : bySubject;
  // 제목과 명단, 인쇄 대상은 항상 같은 검색 결과에서 고른다.
  const [studentQuery,setStudentQuery] = useState("");
  const [sel, selected] = filtered.find(([key]) => key === chosen) || filtered[0] || [];
  const query = studentQuery.trim().replace(/\s/g,"").toLowerCase();
  const matches = (selected?.students || []).filter(s=>!query ||
    [s.sid,s.name].some(v=>String(v||"").replace(/\s/g,"").toLowerCase().includes(query)));
  const notices = selected ? (announcements || {})[targetKeyFor("elective", selected.subject, selected.group)] || [] : [];
  if (!hasAnyData) return <EmptyState />;
  return (
    <div className={light ? "ln-roster" : undefined}>
      {light && <header className="ln-roster-head no-print">
        <h1><ToolMark tool="subjectGroup"/>이동수업반별 명단</h1>
        {selected && <button type="button" style={styles.printBtn} disabled={!matches.length} onClick={() => matches.length && window.print()}><Printer size={15} /> 인쇄·PDF</button>}
      </header>}
      {light && <aside className="no-print">
        <h2>이동수업반</h2>
        <input type="search" placeholder="과목 또는 그룹 검색" aria-label="과목 또는 그룹 검색" value={term} onChange={e=>setTerm(e.target.value)}/>
        <div>{filtered.map(([key,v])=><button type="button" key={key} onClick={()=>setSel(key)} aria-pressed={key===sel}><span>{key}</span><small>{v.students.length}명</small></button>)}
          {!filtered.length && <p role="status">일치하는 수업이 없습니다.</p>}
        </div>
      </aside>}
      <div className="no-print">
        {!light && <h1 style={styles.h1}>이동수업반별 명단 확인하기</h1>}
        <p style={styles.pMuted}>이동수업 과목·그룹을 선택하면 그 수업을 듣는 학생 명단(원소속반 포함)을 확인하고 인쇄할 수 있습니다.</p>
        <div style={{marginBottom: 8}}>
          <input type="search" placeholder="과목 또는 그룹 검색" aria-label="과목 또는 그룹 검색" value={term}
            onChange={e => setTerm(e.target.value)} style={{...styles.loginInput, maxWidth: 420, boxSizing: "border-box"}}/>
          {!filtered.length && <p role="status">일치하는 수업이 없습니다.</p>}
        </div>
        <select aria-label="이동수업반" disabled={!filtered.length} value={sel || ""} onChange={e => { setSel(e.target.value); }} style={{ ...styles.loginInput, maxWidth: 420, boxSizing: "border-box", marginBottom: 12 }}>
          {!selected && <option value="" disabled>{bySubject.length ? "이동수업반 선택" : "등록된 이동수업반이 없습니다."}</option>}
          {filtered.map(([key, v]) => <option key={key} value={key}>{key} — {v.students.length}명</option>)}
        </select>
        {!light && selected && <div style={styles.printBar}><div style={{ color: "#8a8578", fontSize: 13 }}>{`${sel} · ${matches.length}명`}</div><button type="button" style={styles.printBtn} disabled={!matches.length} onClick={() => matches.length && window.print()}><Printer size={14} /> 인쇄·PDF</button></div>}
      </div>
      <div id="print-area" className="elective-print">
        {selected && (
          <div style={styles.subjectRosterCard}>
            <div className="no-print" style={styles.subjectRosterHeader}><div style={{display:"grid",gap:3}}><span style={{fontSize:10.5,fontWeight:850,opacity:.78,letterSpacing:".04em"}}>이동수업 출석부</span><strong style={{fontSize:18}}>{sel}</strong></div><em style={{fontStyle:"normal",fontSize:13,fontWeight:900,padding:"5px 9px",borderRadius:999,background:"rgba(255,255,255,.16)",border:"1px solid rgba(255,255,255,.22)"}}>{matches.length}명</em></div>
            <div className="no-print kd-group-filter">
              <input aria-label="명단에서 학생 찾기" placeholder="학번·이름 검색" type="search" value={studentQuery} onChange={e=>setStudentQuery(e.target.value)}/>
              <strong role="status">{matches.length ? `전체 ${selected.students.length}명 중 ${matches.length}명 인쇄` : "검색된 학생이 없습니다. 조건을 해제해 주세요."}</strong>
              {studentQuery && <button type="button" onClick={()=>setStudentQuery("")}>조건 해제</button>}
            </div>
            {matches.length > 0 && notices.length > 0 && (
              <div style={{ display: "flex", flexDirection: "column", gap: 8, marginBottom: 10 }}>
                {notices.map((n, i) => {
                  const cat = NOTICE_CATEGORY_COLOR[n.category] || NOTICE_CATEGORY_COLOR["공지"];
                  return (
                    <div key={i} style={{ background: cat.bg, border: `1px solid ${cat.border}`, borderRadius: 8, padding: "10px 14px" }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 4 }}>
                        <span style={{ fontSize: 10.5, fontWeight: 700, color: cat.text, background: "#fff", border: `1px solid ${cat.border}`, borderRadius: 4, padding: "1px 6px" }}>{n.category || "공지"}</span>
                        <span style={{ fontSize: 12, fontWeight: 700, color: cat.text }}>{n.teacherName ? `${n.teacherName} 선생님` : "공지"}</span>
                      </div>
                      {n.title && <div style={{ fontSize: 13, fontWeight: 900, color: cat.text, marginBottom: n.text ? 4 : 0 }}>{n.title}</div>}
                      {n.text && <div style={{ fontSize: 12.5, color: cat.text, whiteSpace: "pre-wrap", lineHeight: 1.6 }}>{n.text}</div>}
                      <AttachmentLinks attachments={n.attachments} />
                    </div>
                  );
                })}
              </div>
            )}
            {light && matches.length > 0 && <div className="kd-byclass no-print">
              {[...new Set(matches.map(student => student.class))].sort((a, b) => a - b).map(cls => {
                const list = matches.filter(student => student.class === cls);
                return <section key={cls}><h3>{cls}반<small>{list.length}명</small></h3>
                  <div className="list">{list.map(student => <div key={student.sid} title={student.sid}><small>{student.number}번</small><b>{student.name}</b></div>)}</div></section>;
              })}
            </div>}
            {matches.length>0 && <table className="subject-roster-table" style={styles.subjectRosterTable}>
              <thead>
                <tr className="elective-repeat" style={{ display: "none" }}><th colSpan={4}>이동수업 출석부 · {sel} · {matches.length}명{query && " (검색 결과)"}</th></tr>
                <tr><th>학번</th><th>이름</th><th>원소속반</th><th>번호</th></tr>
              </thead>
              <tbody>{matches.map((student,index) => <tr key={student.sid}><td>{student.sid}</td><td><b>{student.name}</b></td><td><span>{student.class}반</span></td><td>{student.number}</td></tr>)}</tbody>
            </table>}
          </div>
        )}
      </div>
    </div>
  );
}

function TeacherZoneView({ teacher, db, persist, showToast, scopeKey, grade, onLogout, roster, enrollments, accounts, persistAccounts, onUpdateTeacher, viewingAsAdmin }) {
  const [editingProfile, setEditingProfile] = useState(false);

  const flatTargets = useMemo(() => {
    const out = [];
    if (teacher.homeroomClass) out.push({ kind: "homeroom", target: teacher.homeroomClass, label: `${teacher.homeroomClass}반`, categories: HOMEROOM_CATEGORIES });
    const subjects = new Map();
    (teacher.assignments || []).forEach(assignment => {
      const subject = String(assignment.subject || "").trim();
      if (!subject) return;
      if (!subjects.has(subject)) subjects.set(subject, { kind: "subject", subject, target: "ALL", label: `${subject} 전체 수강생`, categories: NOTICE_CATEGORIES });
    });
    out.push(...Array.from(subjects.values()).sort((a, b) => a.subject.localeCompare(b.subject, "ko")));
    return out;
  }, [teacher]);

  const homeroomTargets = flatTargets.filter(target => target.kind === "homeroom");
  const subjectTargets = flatTargets.filter(target => target.kind === "subject");
  const initialMode = homeroomTargets.length ? "homeroom" : subjectTargets.length ? "subject" : "manage";
  const [zoneMode, setZoneMode] = useState(initialMode);
  const [selectedTargetToken, setSelectedTargetToken] = useState("");
  const activeTargets = zoneMode === "homeroom" ? homeroomTargets : zoneMode === "subject" ? subjectTargets : [];
  const targetTokenFor = target => `${target.kind}::${target.subject || ""}::${target.target}`;

  useEffect(() => {
    if (zoneMode === "homeroom" && !homeroomTargets.length) setZoneMode(subjectTargets.length ? "subject" : "manage");
    if (zoneMode === "subject" && !subjectTargets.length) setZoneMode(homeroomTargets.length ? "homeroom" : "manage");
  }, [zoneMode, homeroomTargets.length, subjectTargets.length]);

  useEffect(() => {
    if (!activeTargets.length) { setSelectedTargetToken(""); return; }
    const selectionIsValid = activeTargets.some(target => targetTokenFor(target) === selectedTargetToken);
    if (selectionIsValid) return;
    // 대상이 하나뿐이면 바로 작성할 수 있게 선택하고, 여러 개이면 사용자가 먼저 대상을 고르게 합니다.
    setSelectedTargetToken(activeTargets.length === 1 ? targetTokenFor(activeTargets[0]) : "");
  }, [zoneMode, flatTargets, selectedTargetToken]); // eslint-disable-line

  const sel = activeTargets.find(target => targetTokenFor(target) === selectedTargetToken) || null;
  // 새 UI: 공지 작성을 페이지로 나눕니다(① 대상 선택 → ② 공지 작성 → ③ 등록 확인).
  const [noticeStage, setNoticeStage] = useState("auto");
  const stagedNotice = isNewUi();
  const publishMode = homeroomTargets.length ? "homeroom" : subjectTargets.length ? "subject" : "personal";
  const onSelectPage = stagedNotice && (zoneMode === "homeroom" || zoneMode === "subject") && (noticeStage === "select" || !sel);
  const categories = sel?.categories || NOTICE_CATEGORIES;
  const targetKey = sel ? (sel.kind === "homeroom" ? homeroomKeyFor(sel.target) : subjectKeyFor(sel.subject)) : null;
  const currentNotices = targetKey ? asNoticeArray((db.announcements[scopeKey] || {})[targetKey]) : [];
  const currentLegacyMaterials = targetKey ? asMaterialArray((db.materials?.[scopeKey] || {})[targetKey]) : [];

  const [category, setCategory] = useState(categories[0] || "공지");
  // Only the title and body live in this component. Unmounting discards all drafts.
  const draftKey = getUiMode() === "light-new" && teacher.id && sel && targetKey
    ? JSON.stringify([teacher.id, !!viewingAsAdmin, scopeKey, sel.kind, targetKey]) : "";
  const [drafts, setDrafts] = useState(() => new Map());
  const [plainTitle, setPlainTitle] = useState("");
  const [plainText, setPlainText] = useState("");
  const draft = drafts.get(draftKey);
  const title = draftKey ? draft?.title || "" : plainTitle;
  const text = draftKey ? draft?.text || "" : plainText;
  const editDraft = (key, value) => {
    if (!draftKey) return key === "title" ? setPlainTitle(value) : setPlainText(value);
    setDrafts(previous => {
      const next = new Map(previous);
      const updated = { ...next.get(draftKey), [key]: value };
      if (updated.title || updated.text) next.set(draftKey, updated);
      else next.delete(draftKey);
      return next;
    });
  };
  const [dueDate, setDueDate] = useState("");
  const [noticeFiles, setNoticeFiles] = useState([]);
  const [noticeLinks, setNoticeLinks] = useState("");
  const [saving, setSaving] = useState(false);
  const [savingStage, setSavingStage] = useState("");
  const [attachmentDiagnostic, setAttachmentDiagnostic] = useState(null);
  const [diagnosingAttachment, setDiagnosingAttachment] = useState(false);
  const noticeFileRef = useRef(null);

  useEffect(() => {
    setCategory(categories[0] || "공지");
    setPlainTitle(""); setPlainText(""); setDueDate(""); setNoticeFiles([]); setNoticeLinks("");
    if (noticeFileRef.current) noticeFileRef.current.value = "";
  }, [targetKey]); // eslint-disable-line

  const authoredNotices = useMemo(() => {
    const rows = [];
    Object.entries(db.announcements || {}).forEach(([noticeScopeKey, targetMap]) => {
      Object.entries(targetMap || {}).forEach(([noticeTargetKey, rawList]) => {
        asNoticeArray(rawList).forEach(notice => {
          if (!noticeAuthoredBy(notice, teacher)) return;
          rows.push({
            scopeKey: noticeScopeKey,
            targetKey: noticeTargetKey,
            targetLabel: describeNoticeTarget(noticeTargetKey, notice.targetLabel),
            notice,
          });
        });
      });
    });
    return rows.sort((a, b) => String(b.notice.updatedAt || "").localeCompare(String(a.notice.updatedAt || "")));
  }, [db.announcements, teacher]);

  const removeNoticeAt = async item => {
    const noticeScopeKey = item.scopeKey;
    const noticeTargetKey = item.targetKey;
    const notice = item.notice;
    const drop = editNotices(noticeScopeKey, noticeTargetKey, list => list.filter(entry => entry.id !== notice.id));
    let remaining = null;
    const ok = await persist({ announcements: all => (remaining = drop(all)) });
    if (!ok) return;
    const referencedPaths = noticeFilePaths(remaining);
    const removableFiles = (notice.attachments || []).filter(file => (file.path || file.dataKey) && !referencedPaths.has(file.path || file.dataKey));
    const deleted = await Promise.all(removableFiles.map(file => deleteClassroomAttachment(file.path || file.dataKey)));
    if (deleted.some(result => !result.ok)) showToast("공지는 삭제했지만 일부 첨부파일 정리에 실패했습니다.", "info");
    else showToast("공지를 삭제했습니다.", "success");
  };

  const addNotice = async () => {
    if (!targetKey || !sel) { showToast("학급 또는 과목을 먼저 선택해주세요.", "error"); return; }
    if (!title.trim() && !text.trim() && !noticeFiles.length && !noticeLinks.trim()) { showToast("제목·내용을 입력하거나 파일 또는 링크를 첨부해주세요.", "error"); return; }
    setSaving(true);
    setSavingStage(noticeFiles.length ? "첨부파일 저장 중" : "게시글 저장 중");
    const uploaded = [];
    let submittedForSave = false;
    try {
      for (let index = 0; index < noticeFiles.length; index += 1) {
        const file = noticeFiles[index];
        setSavingStage(`첨부 ${index + 1}/${noticeFiles.length} 저장 중 · ${formatAttachmentSize(file.size)}`);
        uploaded.push(await uploadClassroomAttachment(file, {
          scopeKey,
          subject: sel.subject || `${sel.target}반`,
          target: sel.target,
          teacherName: teacher.name,
        }));
      }
      const linkAttachments = noticeLinks.split(/\n+/).map(value => value.trim()).filter(Boolean).map((value, index) => {
        const normalized = /^https?:\/\//i.test(value) ? value : `https://${value}`;
        let fileName = `링크 ${index + 1}`;
        try { fileName = new URL(normalized).hostname.replace(/^www\./, "") || fileName; } catch {}
        return { url: normalized, fileName, size: 0, contentType: "text/uri-list", isLink: true };
      });
      const now = new Date().toISOString();
      const entry = {
        id: Date.now() + "_" + Math.random().toString(36).slice(2, 8),
        category,
        title: title.trim(),
        text: text.trim(),
        dueDate: dueDate || null,
        attachments: [...uploaded, ...linkAttachments],
        teacherId: teacher.id || "",
        teacherName: teacher.name,
        targetKey,
        targetLabel: sel.label,
        targetKind: sel.kind,
        updatedAt: now,
      };
      setSavingStage("게시글 저장 중");
      submittedForSave = true;
      const ok = await persist({ announcements: editNotices(scopeKey, targetKey, list => [...list, entry]) });
      if (!ok) return; // 게시 응답이 끊겼더라도 이미 연결된 첨부일 수 있습니다.
      const fallbackCount = uploaded.filter(file => file.storageMode === "firestore-attachment").length;
      showToast(uploaded.length
        ? (fallbackCount ? `공지와 첨부파일을 등록했습니다. (${fallbackCount}개는 Firestore 대체 저장)` : "공지와 첨부파일을 등록했습니다.")
        : "공지를 등록했습니다.", "success");
      if (draftKey) setDrafts(previous => {
        if (previous.get(draftKey) !== draft) return previous;
        const next = new Map(previous);
        next.delete(draftKey);
        return next;
      });
      setPlainTitle(""); setPlainText(""); setDueDate(""); setNoticeFiles([]); setNoticeLinks("");
      if (noticeFileRef.current) noticeFileRef.current.value = "";
      // 등록 결과를 바로 확인할 수 있도록 내 공지 관리 화면으로 이동합니다.
      setZoneMode("manage");
    } catch (error) {
      if (!submittedForSave) await Promise.all(uploaded.map(file => deleteClassroomAttachment(file.path || file.dataKey)));
      showToast(`등록 오류: ${classroomUploadErrorMessage(error)}`, "error");
    } finally {
      setSaving(false);
      setSavingStage("");
    }
  };

  const runAttachmentDiagnostic = async () => {
    setDiagnosingAttachment(true);
    const result = await diagnoseStorageConnection();
    setAttachmentDiagnostic(result);
    showToast(result.ok ? "첨부파일 저장소 연결이 정상입니다." : `Storage 연결 실패: ${result.code || result.error || "원인 미상"}`, result.ok ? "success" : "error");
    setDiagnosingAttachment(false);
  };

  const deleteLegacyMaterial = async material => {
    const dropNotices = editNotices(scopeKey, targetKey, list => list.filter(item => item.materialId !== material.id));
    let remaining = null;
    const ok = await persist({
      materials: all => ({ ...all, [scopeKey]: { ...(all?.[scopeKey] || {}), [targetKey]: asMaterialArray(all?.[scopeKey]?.[targetKey]).filter(item => item.id !== material.id) } }),
      announcements: all => (remaining = dropNotices(all)),
    });
    if (!ok) return;
    const referencedPaths = noticeFilePaths(remaining);
    await Promise.all((material.attachments || []).filter(file => (file.path || file.dataKey) && !referencedPaths.has(file.path || file.dataKey)).map(file => deleteClassroomAttachment(file.path || file.dataKey)));
    showToast("이전 수업자료를 삭제했습니다.", "success");
  };

  if (editingProfile) {
    return (
      <TeacherProfileEditor
        teacher={teacher} db={db} grade={grade} scopeKey={scopeKey}
        accounts={accounts} persistAccounts={persistAccounts} showToast={showToast}
        onDone={(updated) => { setEditingProfile(false); if (updated) onUpdateTeacher(updated); }}
      />
    );
  }

  const modeButton = (mode, label, count) => (
    <button
      type="button"
      onClick={() => {
        if (mode !== zoneMode && (mode === "homeroom" || mode === "subject")) setSelectedTargetToken("");
        setZoneMode(mode);
        setNoticeStage(mode === "homeroom" || mode === "subject" ? "select" : "auto");
      }}
      style={{ ...styles.teacherZoneModeBtn, ...(zoneMode === mode ? styles.teacherZoneModeBtnActive : {}) }}
    >
      {label}{count != null && <span style={styles.teacherZoneModeCount}>{count}</span>}
    </button>
  );

  const workflowStep = zoneMode === "manage" ? 3 : (zoneMode === "personal" || sel ? 2 : 1);
  const workflowSteps = [
    [1, "대상 선택", "학급·과목·학생"],
    [2, "공지 작성", "내용·기한·첨부"],
    [3, "등록 확인", "내 공지 관리"],
  ];

  return (
    <div className={stagedNotice ? `kdn-notice-layout kdn-notice-staged ${zoneMode === "manage" ? "is-manage" : onSelectPage ? "is-select" : "is-compose"}` : undefined}>
      <div className="kdn-notice-hero" style={styles.noticeHero}>
        <div style={{minWidth:0}}>
          <span style={styles.noticeHeroEyebrow}>공지·수업자료</span>
          <h1 style={styles.noticeHeroTitle}><ToolMark tool="notice"/>공지·수업자료</h1>
          <p style={styles.noticeHeroText}>{teacher.name} 선생님{teacher.homeroomClass ? ` · ${teacher.homeroomClass}반 담임` : ""}{viewingAsAdmin ? " · 관리자 열람" : ""}</p>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap:"wrap" }}>
          {(viewingAsAdmin || !isNewUi()) && <button style={styles.noticeHeroButton} onClick={onLogout}>{viewingAsAdmin ? "돌아가기" : "로그아웃"}</button>}
        </div>
      </div>

      {stagedNotice && <div className="kdn-search-steps kdn-notice-steps kd-progress-nav" onKeyDown={focusStep} role="tablist" aria-label="공지 작성 단계">
        {[[1, "대상 선택", sel && zoneMode !== "personal" ? sel.label : zoneMode === "personal" ? "학생 개별" : "학급·과목·학생"], [2, "공지 작성", "내용·기한·첨부"], [3, "등록 확인", `내 공지 ${authoredNotices.length}건`]].map(([step, label, note]) => {
          const current = zoneMode === "manage" ? 3 : onSelectPage ? 1 : 2;
          const go = () => {
            if (step === 3) { setZoneMode("manage"); return; }
            if (zoneMode === "manage") setZoneMode(publishMode);
            if (step === 1) setNoticeStage("select");
            if (step === 2) setNoticeStage("compose");
          };
          const disabled = step === 2 && zoneMode !== "personal" && !sel && zoneMode !== "manage";
          return <button key={step} type="button" data-kdn-bare role="tab" aria-selected={current === step} disabled={disabled} className={current === step ? "is-active" : ""} onClick={go} title={note} aria-description={note}>
            <span aria-hidden="true">{step === 1 && current === 2 && (sel || zoneMode === "personal") ? "✓" : step}</span>
            <b>{label}</b>{step === 3 && !!authoredNotices.length && <small>{authoredNotices.length}건</small>}</button>;
        })}
      </div>}
      {stagedNotice && !onSelectPage && zoneMode !== "manage" && <div className="kdn-notice-compose-bar">
        <span>{zoneMode === "personal" ? "학생 개별 공지" : sel ? <>대상 <b>{sel.label}</b> · {sel.kind === "subject" ? "전체 수강생" : "학급 전체"}</> : "대상을 선택해주세요"}</span>
        <button type="button" onClick={() => setNoticeStage("select")}>‹ 대상 변경</button>
      </div>}
      <div className="kdn-notice-side" style={styles.teacherWorkflow}>
        <div className="teacher-workflow-steps" style={styles.teacherWorkflowSteps}>
          {workflowSteps.map(([step, label, caption]) => (
            <div key={step} style={{ ...styles.teacherWorkflowStep, ...(workflowStep === step ? styles.teacherWorkflowStepActive : {}), ...(workflowStep > step ? styles.teacherWorkflowStepDone : {}) }}>
              <span style={styles.teacherWorkflowNumber}>{workflowStep > step ? "✓" : step}</span>
              <span style={{ display: "flex", flexDirection: "column", minWidth: 0 }}><b style={{ fontSize: 11, lineHeight: 1.25 }}>{label}</b><small style={{ marginTop: 2, color: "#9a9385", fontSize: 9, lineHeight: 1.25 }}>{caption}</small></span>
            </div>
          ))}
        </div>
        <div style={styles.teacherZoneNav}>
          <div style={styles.teacherZoneModeRow}>
            {homeroomTargets.length > 0 && modeButton("homeroom", "학급담임 공지", homeroomTargets.length)}
            {subjectTargets.length > 0 && modeButton("subject", "교과 전체 공지", subjectTargets.length)}
            {modeButton("personal", "학생 개별 공지", null)}
            {modeButton("manage", "내 공지 관리", authoredNotices.length)}
          </div>
          {(zoneMode === "homeroom" || zoneMode === "subject") && (
            <div className="teacher-zone-target-row" style={styles.teacherTargetRow}>
              <div>
                <div style={styles.teacherTargetLabel}>{zoneMode === "homeroom" ? "담임 학급 선택" : "담당 과목 선택"}</div>
                <div style={styles.teacherTargetHint}>{activeTargets.length > 1 ? "공지 대상을 먼저 선택하면 작성 화면이 열립니다." : "등록 대상"}</div>
              </div>
              <div style={styles.classChips}>
                {activeTargets.map(target => {
                  const token = targetTokenFor(target);
                  return <button key={token} type="button" onClick={() => { setSelectedTargetToken(token); setNoticeStage("compose"); }} style={{ ...styles.teacherTargetChoice, ...(token === selectedTargetToken ? styles.teacherTargetChoiceActive : {}) }}><span>{target.label}</span><small>{target.kind === "subject" ? "전체 수강생" : "학급 전체"}</small></button>;
                })}
              </div>
            </div>
          )}
        </div>
        {onSelectPage && <div className="kdn-step-next"><span>{sel ? `${sel.label}을(를) 선택했습니다.` : "공지할 대상을 선택하세요."}</span><button type="button" disabled={!sel} onClick={() => setNoticeStage("compose")} style={!sel ? { opacity: .45, cursor: "not-allowed" } : undefined}>다음: 공지 작성 ›</button></div>}
      </div>

      {!flatTargets.length && zoneMode !== "personal" && zoneMode !== "manage" && (
        <div style={styles.warnBanner}><AlertTriangle size={14} /> 담당 학급/과목이 등록되어 있지 않습니다. "내 정보 수정"에서 직접 설정해주세요.</div>
      )}

      {!stagedNotice && (zoneMode === "homeroom" || zoneMode === "subject") && activeTargets.length > 1 && !sel && (
        <div style={styles.teacherTargetEmpty}>
          <BookOpen size={22} />
          <div><b>먼저 공지 대상을 선택해주세요.</b><span>대상을 선택하면 공지 작성 화면이 열립니다.</span></div>
        </div>
      )}

      {(zoneMode === "homeroom" || zoneMode === "subject") && sel && !onSelectPage && (
        <>
          <div style={{ ...styles.card, padding: 0, overflow: "hidden" }}>
            <div className="kdn-ntc-head" style={styles.teacherComposerHeader}>
              <div>
                <span className="kdn-hide-new" style={styles.teacherComposerEyebrow}>2단계 · 공지 작성</span>
                <div style={styles.teacherComposerTitle}>{isNewUi() && <span className="kdn-ntc-to">받는 사람</span>}{sel.label}</div>
                <div className="kdn-hide-new" style={styles.teacherComposerDescription}>공지·과제·수업자료를 하나의 게시글로 등록합니다.</div>
              </div>
              <span style={styles.teacherComposerTargetBadge}>{sel.kind === "subject" ? "전체 수강생" : "학급 전체"}</span>
            </div>

            <div className="teacher-composer-grid" style={styles.teacherComposerGrid}>
              <section style={styles.teacherComposerMain}>
                <div className="kd-field-name" style={styles.teacherFieldLabel}>공지 종류</div>
                <div style={{ display: "flex", gap: 6, marginBottom: 12, flexWrap: "wrap" }}>
                  {categories.map((item, index) => <button key={item} type="button" className={`kdn-kind k${index}`} aria-pressed={category === item} onClick={() => setCategory(item)} style={{ ...styles.classChip, ...(category === item ? styles.classChipActive : {}) }}>{item}</button>)}
                </div>
                <label style={styles.teacherFormField}>
                  <span>제목 <span className="kd-opt">선택</span>{draftKey && draft && <small className="ln-draft-note">제목·내용만 임시 보관 · 새로고침 시 삭제</small>}</span>
                  <input value={title} onChange={event => editDraft("title", event.target.value)} placeholder={`생략 시 ‘${category}’로 표시`} style={{ ...styles.loginInput, maxWidth: "none", marginBottom: 0 }} />
                </label>
                <label style={styles.teacherFormField}>
                  <span>내용 <span className="kd-opt">선택</span></span>
                  <textarea value={text} onChange={event => editDraft("text", event.target.value)} rows={7} style={{ ...styles.textareaInput, minHeight: 170 }} placeholder={sel.kind === "homeroom" ? "학급 공지 내용을 작성하세요." : "수업 안내, 준비물, 과제 또는 자료 설명을 작성하세요."} />
                </label>
              </section>

              <aside className="teacher-composer-aside" style={styles.teacherComposerAside}>
                {isNewUi() && <div className="kdn-ntc-prev" aria-label="학생 화면 미리보기">
                  <small>학생 화면 미리보기</small>
                  <div className="post"><header>{title.trim() && <span className={`k k${Math.max(0, categories.indexOf(category))}`}>{category}</span>}<span>{sel.label}{dueDate ? ` · 마감 ${dueDate.slice(5).replace("-", ".")}` : ""}</span></header>
                    <b>{title.trim() || category}</b>
                    <p>{text.trim() ? (text.length > 140 ? `${text.slice(0, 140)}…` : text) : "내용 미입력"}</p>
                    {(noticeFiles.length > 0 || noticeLinks.trim()) && <footer>{noticeFiles.length > 0 && <span><Paperclip size={12} /> 파일 {noticeFiles.length}개</span>}{noticeLinks.trim() && <span><Link2 size={12} /> 링크 {noticeLinks.split(/\n+/).filter(Boolean).length}개</span>}</footer>}
                  </div>
                </div>}
                <div style={styles.teacherAsideSection}>
                  <div className="kd-field-name kd-field-group" style={styles.teacherFieldLabel}>게시 설정</div>
                  <label style={styles.teacherFormField}>
                    <span>마감일자 <span className="kd-opt">선택</span></span>
                    <input type="date" value={dueDate} onChange={event => setDueDate(event.target.value)} style={{ ...styles.cellInput, border: `1px solid ${COLORS.line}`, borderRadius: 8 }} />
                  </label>
                </div>

                <div style={styles.teacherAsideSection}>
                  <div className="kd-field-name" style={styles.teacherFieldLabel}>첨부파일</div>
                  <input ref={noticeFileRef} type="file" multiple accept=".pdf,.hwp,.hwpx,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.zip,image/*,video/*,audio/*" style={{ display: "none" }} onChange={event => setNoticeFiles(Array.from(event.target.files || []))} />
                  <button type="button" style={{ ...styles.secondaryBtn, width: "100%", justifyContent: "center" }} onClick={() => noticeFileRef.current?.click()}><Paperclip size={14} /> 파일 선택</button>
                  {noticeFiles.length > 0 && (
                    <div style={{ ...styles.selectedFileList, marginTop: 8 }}>
                      {noticeFiles.map(file => <span key={`${file.name}-${file.size}`} style={{ ...styles.selectedFileChip, width: "100%", justifyContent: "flex-start" }}><Paperclip size={11} /><span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{file.name}</span><small style={{ color: "#746d61" }}>{formatAttachmentSize(file.size)}</small></span>)}
                      <button type="button" style={{ ...styles.iconBtn, alignSelf: "flex-end" }} onClick={() => { setNoticeFiles([]); if (noticeFileRef.current) noticeFileRef.current.value = ""; }}><X size={14} /></button>
                    </div>
                  )}
                </div>

                <label style={{ ...styles.teacherFormField, ...styles.teacherAsideSection }}>
                  <span><Link2 size={12} /> 링크 첨부 <span className="kd-opt">한 줄에 하나</span></span>
                  <textarea value={noticeLinks} onChange={event => setNoticeLinks(event.target.value)} rows={3} style={{ ...styles.textareaInput, minHeight: 78 }} placeholder="Google Drive, YouTube, 학습자료 링크" />
                </label>

                <div className="kdn-ntc-diag" style={styles.teacherUploadGuide}>
                  <div className="kdn-hide-new">8MB 이하 파일은 Firestore에 바로 저장합니다. 큰 파일만 Firebase Storage를 사용합니다.</div>
                  {attachmentDiagnostic && <span style={{ color: attachmentDiagnostic.ok ? "#24613a" : "#a13e38", fontWeight: 850 }}>{attachmentDiagnostic.ok ? `Storage 정상 · ${attachmentDiagnostic.bucket || "확인됨"}` : `Storage 실패 · ${attachmentDiagnostic.code || attachmentDiagnostic.error || "원인 미상"}`}</span>}
                  <button type="button" style={{ ...styles.secondaryBtn, width: "100%", justifyContent: "center" }} onClick={runAttachmentDiagnostic} disabled={diagnosingAttachment}>{diagnosingAttachment ? <Loader2 size={13} className="spin" /> : <Upload size={13} />} 첨부 연결 진단</button>
                </div>
              </aside>
            </div>

            <div className="kdn-ntc-foot" style={styles.teacherComposerFooter}>
              <div className="kdn-hide-new" style={styles.teacherComposerFooterText}>제목·내용·기한은 선택 항목입니다. 파일이나 링크만으로도 등록할 수 있습니다.</div>
              <button style={{ ...styles.primaryBtn, minWidth: saving ? 220 : 132, justifyContent: "center" }} onClick={addNotice} disabled={saving}>{saving ? <Loader2 size={14} className="spin" /> : <Save size={14} />} {saving ? (savingStage || "저장 중") : "게시글 등록"}</button>
            </div>
          </div>

          <div style={{ ...styles.card, marginTop: 12 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, marginBottom: 10 }}>
              <div><div style={{ fontWeight: 900, fontSize: 14 }}>이 대상의 최근 게시글</div><div style={{ fontSize: 11, color: "#8a8578", marginTop: 3 }}>최근 3개만 표시합니다. 전체 게시글은 ‘내 공지 관리’에서 확인하세요.</div></div>
              <button type="button" style={styles.secondaryBtn} onClick={() => setZoneMode("manage")}>전체 관리</button>
            </div>
            {currentNotices.length ? (
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {currentNotices.slice(-3).reverse().map(notice => (
                  <NoticeCard key={notice.id} n={notice} labelText={notice.updatedAt ? new Date(notice.updatedAt).toLocaleString("ko-KR") : teacher.name} onDelete={() => removeNoticeAt({ scopeKey, targetKey, notice })} />
                ))}
              </div>
            ) : <div style={styles.materialEmpty}>아직 등록된 게시글이 없습니다.</div>}
            {currentLegacyMaterials.length > 0 && (
              <details style={{ marginTop: 12 }}>
                <summary style={{ cursor: "pointer", fontSize: 11.5, fontWeight: 850, color: "#746d61" }}>이전 버전 수업자료 {currentLegacyMaterials.length}개</summary>
                <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 8 }}>
                  {currentLegacyMaterials.slice().reverse().map(material => <MaterialCard key={material.id} material={material} onDelete={() => deleteLegacyMaterial(material)} />)}
                </div>
              </details>
            )}
          </div>

        </>
      )}

      {zoneMode === "personal" && (
        <PersonalNoticeComposer roster={roster} db={db} persist={persist} showToast={showToast} scopeKey={scopeKey} teacher={teacher} />
      )}

      {zoneMode === "manage" && (isNewUi() ?
        <PublishedNotices items={authoredNotices} onDelete={removeNoticeAt}
          renderAttachments={files => <AttachmentLinks attachments={files} />}
          onCreate={() => setZoneMode(subjectTargets.length ? "subject" : homeroomTargets.length ? "homeroom" : "personal")} />
      : <div style={styles.card}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, marginBottom: 12 }}>
            <div>
              <div style={{ fontWeight: 900, fontSize: 15 }}>내가 올린 모든 공지</div>
              <div style={{ fontSize: 11.5, color: "#8a8578", marginTop: 3 }}>학년·학기와 대상에 관계없이 본인이 작성한 공지를 확인하고 삭제할 수 있습니다.</div>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
              <span style={styles.classroomCount}>{authoredNotices.length}개</span>
              <button type="button" style={styles.primaryBtn} onClick={() => setZoneMode(subjectTargets.length ? "subject" : homeroomTargets.length ? "homeroom" : "personal")}><Save size={13} /> 새 공지 작성</button>
            </div>
          </div>
          {isNewUi() && authoredNotices.length > 0 && (() => { const todayIso = new Date().toISOString().slice(0, 10); const withDue = authoredNotices.filter(item => item.notice.dueDate); const open = withDue.filter(item => String(item.notice.dueDate) >= todayIso).length; const past = withDue.length - open; const pct = withDue.length ? Math.round((open / withDue.length) * 100) : 0; const attach = authoredNotices.filter(item => (item.notice.attachments || item.notice.files || []).length || item.notice.link).length;
            return <DetailHero compact className="is-row" tone="a" chip={`${teacher.name} 선생님`} chipIcon={<Megaphone aria-hidden="true" />} title={`내가 올린 공지 ${authoredNotices.length}건`} sub="학년·학기 · 대상과 관계없이 모아 보여요"
              ring={{ value: pct, label: `${open}건`, small: "진행 중", aria: `마감이 있는 공지 ${withDue.length}건 중 ${open}건 진행 중` }}
              stats={[["전체", `${authoredNotices.length}건`], ["마감 남음", `${open}건`], ["마감 지남", `${past}건`], ["첨부·링크", `${attach}건`]]} />; })()}
          {authoredNotices.length ? (
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              {authoredNotices.map(item => {
                const [scopeGrade, scopeSemester] = String(item.scopeKey).split("-");
                const scopeLabel = `${scopeGrade || "?"}학년 ${scopeSemester === "sem2" ? "2학기" : "1학기"}`;
                return (
                  <div key={`${item.scopeKey}-${item.targetKey}-${item.notice.id}`} style={styles.teacherNoticeManageRow}>
                    <div style={styles.teacherNoticeManageMeta}>
                      <span>{scopeLabel}</span><span>{item.targetLabel}</span>
                    </div>
                    <NoticeCard n={item.notice} labelText={item.notice.updatedAt ? new Date(item.notice.updatedAt).toLocaleString("ko-KR") : teacher.name} onDelete={() => removeNoticeAt(item)} />
                  </div>
                );
              })}
            </div>
          ) : <div style={styles.materialEmpty}>아직 작성한 공지가 없습니다.</div>}
        </div>
      )}
    </div>
  );
}

function MonitorManager({ targetKey, subject, group, label, roster, enrollments, accounts, persistAccounts, showToast, teacherName }) {
  const [query, setQuery] = useState("");
  const monitors = currentStudentAccounts(accounts.monitors).filter(m => m.targetKey === targetKey);

  // Candidates: students actually enrolled in this exact subject+group, not already a monitor here.
  const candidates = useMemo(() => {
    if (!query.trim()) return [];
    const q = query.trim();
    const already = new Set(monitors.map(m => m.id));
    return Object.entries(enrollments)
      .filter(([sid, list]) => !already.has(sid) && list.some(c => c.subject === subject && c.group === group))
      .map(([sid]) => [sid, roster[sid]])
      .filter(([sid, s]) => s && (sid.includes(q) || s.name.includes(q) || `${s.class}반${s.number}번`.includes(q.replace(/\s/g, ""))))
      .slice(0, 8);
  }, [query, enrollments, roster, subject, group, monitors]);

  const genPw = () => Math.random().toString(36).slice(2, 8);

  const addMonitor = async (sid, s) => {
    if (monitors.length >= 2) { showToast("교과부장은 최대 2명까지 지정할 수 있습니다.", "error"); return; }
    const pw = genPw();
    const idTaken = [...(accounts.admin || []), ...(accounts.teacher || []), ...(accounts.monitors || [])].some(a => String(a.id) === String(sid));
    if (idTaken) { showToast("이미 사용 중인 아이디(학번)입니다.", "error"); return; }
    const newMonitor = { id: sid, pw, targetKey, subject, group, studentName: s.name, teacherName, entryYear: WORK_YEAR - Number(sid[0]) + 1 };
    if (!currentStudentAccount(newMonitor)) { showToast("교과부장의 학번을 확인하세요.", "error"); return; }
    const ok = await persistAccounts({ ...accounts, monitors: [...(accounts.monitors || []), newMonitor] });
    if (ok) { showToast(`${s.name} 학생을 교과부장으로 지정했습니다. (비밀번호: ${pw})`, "success"); setQuery(""); }
  };

  const removeMonitor = async (id) => {
    if (!monitors.some(m => m.id === id)) return;
    const ok = await persistAccounts({ ...accounts, monitors: (accounts.monitors || []).filter(m => m.id !== id) });
    if (ok) showToast("교과부장 지정을 해제했습니다.", "success");
  };

  const resetMonitorPw = async (id) => {
    if (!monitors.some(m => m.id === id)) return;
    const pw = genPw();
    const ok = await persistAccounts({ ...accounts, monitors: (accounts.monitors || []).map(m => m.id === id ? { ...m, pw } : m) });
    if (ok) showToast(`비밀번호가 초기화되었습니다: ${pw}`, "success");
  };

  return (
    <div>
      <div style={{ fontWeight: 900, marginBottom: 6, fontSize: 14 }}>교과부장 학생 관리</div>
      <div style={{ fontSize: 11, color: "#6f685d", fontWeight: 800, marginBottom: 4 }}>{label}</div>
      <div style={{ fontSize: 11.5, color: "#8a8578", marginBottom: 10 }}>이 반을 수강하는 학생 중 최대 2명을 교과부장으로 지정하면, 그 학생도 이 반에 공지를 올릴 수 있습니다.</div>
      {monitors.length > 0 && (
        <div style={{ display: "flex", flexDirection: "column", gap: 6, marginBottom: 10 }}>
          {monitors.map(m => (
            <div key={m.id} style={styles.issueRow}>
              <span style={{ fontWeight: 700 }}>{m.studentName}</span>
              <span style={{ color: "#8a8578", fontSize: 12 }}>({m.id})</span>
              <span style={{ fontSize: 12, color: "#8a8578" }}>비밀번호: {isHashedPw(m.pw) ? "암호화됨(재발급으로 새로 받기)" : m.pw}</span>
              <div style={{ display: "flex", gap: 6, marginLeft: "auto" }}>
                <button style={{ ...styles.secondaryBtn, padding: "4px 10px", fontSize: 11.5 }} onClick={() => resetMonitorPw(m.id)}>비밀번호 재발급</button>
                <button style={{ ...styles.dangerBtn, padding: "4px 10px", fontSize: 11.5, marginTop: 0 }} onClick={() => removeMonitor(m.id)}>해제</button>
              </div>
            </div>
          ))}
        </div>
      )}
      {monitors.length < 2 ? (
        <div>
          <div style={styles.searchBox}>
            <Search size={16} color="#a39d8c" />
            <input value={query} onChange={e => setQuery(e.target.value)} placeholder="학번, 이름으로 검색 (이 과목 수강생만 표시)" style={styles.searchInput} />
          </div>
          {candidates.length > 0 && (
            <div style={styles.matchList}>
              {candidates.map(([sid, s]) => (
                <button key={sid} style={styles.matchItem} onClick={() => addMonitor(sid, s)}>
                  <span style={{ fontWeight: 600 }}>{s.name}</span>
                  <span style={styles.matchMeta}>{s.class}반 {s.number}번 · {sid}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div style={{ fontSize: 11.5, color: "#a39d8c" }}>이미 2명이 지정되어 있습니다. 해제 후 새로 지정할 수 있습니다.</div>
      )}
    </div>
  );
}

function TeacherProfileEditor({ teacher, db, grade, scopeKey, accounts, persistAccounts, showToast, onDone }) {
  const [homeroomClass, setHomeroomClass] = useState(teacher.homeroomClass || "");
  const [assignments, setAssignments] = useState(teacher.assignments && teacher.assignments.length ? teacher.assignments : [{ kind: "elective", subject: "", targets: "" }]);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [saving, setSaving] = useState(false);
  const role = normalizedTeacherRole(teacher);
  const canEditHomeroom = role === "homeroom";
  const classOptions = useMemo(() => extractClasses(db, scopeKey), [db, scopeKey]);

  const save = async () => {
    const wantsPasswordChange = currentPassword || newPassword || confirmPassword;
    if (wantsPasswordChange) {
      if (!currentPassword) { showToast("현재 비밀번호를 입력해주세요.", "error"); return; }
      if (String(newPassword).length < 4) { showToast("새 비밀번호는 4자 이상 입력해주세요.", "error"); return; }
      if (newPassword !== confirmPassword) { showToast("새 비밀번호 확인이 일치하지 않습니다.", "error"); return; }
      if (newPassword === currentPassword) { showToast("새 비밀번호는 현재 비밀번호와 다르게 입력해주세요.", "error"); return; }
    }
    setSaving(true);
    try {
      // 비밀번호는 로그인 서버에서 바꿉니다(암호화 보관). 서버가 없을 때만 예전처럼 계정 목록에 저장.
      let localPassword = null;
      if (wantsPasswordChange) {
        const result = await changePassword(currentPassword, newPassword);
        if (result.status === "fail") { showToast(result.error, "error"); setSaving(false); return; }
        if (result.status === "unavailable" && !isLocalDev()) { showToast("로그인 서버에 연결하지 못해 비밀번호를 바꾸지 못했어요. 잠시 뒤 다시 시도해 주세요.", "error"); setSaving(false); return; }
        if (result.status === "unavailable") {
          if (isHashedPw(teacher.pw) || String(currentPassword) !== String(teacher.pw || "")) { showToast(isHashedPw(teacher.pw) ? "지금은 비밀번호를 바꿀 수 없어요. 잠시 뒤 다시 시도해주세요." : "현재 비밀번호가 올바르지 않습니다.", "error"); setSaving(false); return; }
          localPassword = newPassword;
        }
      }
      const cleanAssignments = assignments.filter(a => String(a.subject || "").trim()).map(a => ({ ...a, subject: String(a.subject).trim(), targets: String(a.targets || "").trim() || "전체" }));
      // pw는 화면이 가진 계정 목록 값 그대로 둬서(바꾸지 않음) 저장 때 서버의 최신 값이 유지되게 합니다.
      const baseEntry = (accounts.teacher || []).find(t => t.id === teacher.id) || teacher;
      const updatedTeacher = applyAutomaticTeacherAccess({
        ...teacher,
        pw: localPassword != null ? localPassword : baseEntry.pw,
        homeroomClass: canEditHomeroom ? homeroomClass : teacher.homeroomClass,
        assignments: cleanAssignments,
      }, teacherRoleGrade(teacher));
      const newTeacherList = (accounts.teacher || []).map(t => t.id === teacher.id ? updatedTeacher : t);
      const ok = await persistAccounts({ ...accounts, teacher: newTeacherList });
      if (ok) { showToast("저장했습니다.", "success"); onDone(updatedTeacher); }
    } catch (e) {
      showToast(`오류가 발생했습니다: ${e.message}`, "error");
    }
    setSaving(false);
  };

  return (
    <div>
      <style>{`.teacher-profile-password-card{display:grid;gap:12px;margin-top:16px;padding:14px;border:1px solid #d9e2ed;border-radius:13px;background:#f8fafc}.teacher-profile-password-card>div:first-child{display:grid;gap:3px}.teacher-profile-password-card>div:first-child b{font-size:14px;color:#2c4058}.teacher-profile-password-card>div:first-child span,.teacher-profile-password-card>p{margin:0;color:#7a8797;font-size:10.5px;line-height:1.45}.teacher-profile-password-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:9px}.teacher-profile-password-grid label{display:grid;gap:5px;color:#5f6d7d;font-size:10.5px;font-weight:850}.teacher-profile-password-grid input{min-width:0;border:1px solid #cfd9e5;border-radius:9px;padding:9px 10px;background:#fff;font:inherit;color:#2d4057;outline:none}.teacher-profile-password-grid input:focus{border-color:#6f8fb3;box-shadow:0 0 0 3px rgba(76,117,163,.10)}@media(max-width:760px){.teacher-profile-password-grid{grid-template-columns:1fr}}`}</style>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 4 }}>
        <div>
          <h1 style={styles.h1}>내 정보 수정</h1>
          <p style={styles.pMuted}>담임 학급·담당 과목을 확인하고 비밀번호를 변경합니다.</p>
        </div>
        <button style={styles.secondaryBtn} onClick={() => onDone(null)}>취소</button>
      </div>
      <div style={styles.card}>
        <div style={{ ...styles.infoBox, padding: 10, marginBottom: 14 }}>
          <strong style={{ fontSize: 12 }}>관리자 지정 역할: {TEACHER_ROLE_LABELS[role]}</strong>
          <div style={{ fontSize: 11, color: "#8a8578", marginTop: 4 }}>학생 성적·시간표 접근 권한과 역할은 관리자 계정관리에서만 변경할 수 있습니다.</div>
        </div>
        {canEditHomeroom && (
          <>
            <div style={{ fontSize: 11.5, color: "#8a8578", marginBottom: 6 }}>학급담임 반</div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 4, marginBottom: 16 }}>
              <button type="button" onClick={() => setHomeroomClass("")} style={{ ...styles.classChip, padding: "5px 10px", fontSize: 12, ...(!homeroomClass ? styles.classChipActive : {}) }}>미지정</button>
              {classOptions.map(c => (
                <button key={c} type="button" onClick={() => setHomeroomClass(c)} style={{ ...styles.classChip, padding: "5px 10px", fontSize: 12, ...(homeroomClass === c ? styles.classChipActive : {}) }}>{c}반</button>
              ))}
            </div>
          </>
        )}
        <SubjectSectionTitle note="과목을 바꾸면 성적 산출·공지 대상도 바로 바뀌어요." />
        <AssignmentsEditor assignments={assignments} setAssignments={setAssignments} db={db} scopeKey={scopeKey} semesterLabel={null} />
        <div className="teacher-profile-password-card">
          <div><b>비밀번호 변경</b><span>현재 비밀번호를 확인한 뒤 새 비밀번호를 입력하세요.</span></div>
          <div className="teacher-profile-password-grid">
            <label><span>현재 비밀번호</span><input type="password" autoComplete="current-password" value={currentPassword} onChange={event=>setCurrentPassword(event.target.value)} placeholder="현재 비밀번호"/></label>
            <label><span>새 비밀번호</span><input type="password" autoComplete="new-password" value={newPassword} onChange={event=>setNewPassword(event.target.value)} placeholder="4자 이상"/></label>
            <label><span>새 비밀번호 확인</span><input type="password" autoComplete="new-password" value={confirmPassword} onChange={event=>setConfirmPassword(event.target.value)} placeholder="한 번 더 입력"/></label>
          </div>
          <p>비밀번호를 잊은 경우 학교 관리자 또는 시스템 담당자에게 초기화를 요청하세요.</p>
        </div>
        <SocialLinkCard showToast={showToast} />
        <button style={{ ...styles.primaryBtn, marginTop: 14 }} onClick={save} disabled={saving}>{saving ? <Loader2 size={14} className="spin" /> : <Save size={14} />} 내 정보 저장</button>
      </div>
    </div>
  );
}

function PersonalNoticeComposer({ roster, db, persist, showToast, scopeKey, teacher }) {
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState([]); // array of {sid, name, class, number}
  const [category, setCategory] = useState("공지");
  const [title, setTitle] = useState("");
  const [text, setText] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [files, setFiles] = useState([]);
  const [saving, setSaving] = useState(false);
  const fileRef = useRef(null);

  const matches = useMemo(() => {
    if (!query.trim()) return [];
    const q = query.trim();
    return Object.entries(roster)
      .filter(([sid, student]) => !selected.some(item => item.sid === sid) && (
        sid.includes(q)
        || student.name.includes(q)
        || `${student.class}반${student.number}번`.includes(q.replace(/\s/g, ""))
      ))
      .slice(0, 8);
  }, [query, roster, selected]);

  const addStudent = (sid, student) => { setSelected(previous => [...previous, { sid, ...student }]); setQuery(""); };
  const removeStudent = sid => setSelected(previous => previous.filter(student => student.sid !== sid));

  const send = async () => {
    if (!title.trim() && !text.trim() && !files.length) { showToast("제목·내용을 입력하거나 파일을 첨부해주세요.", "error"); return; }
    if (!selected.length) { showToast("학생을 한 명 이상 선택해주세요.", "error"); return; }
    setSaving(true);
    const uploaded = [];
    let submittedForSave = false;
    try {
      for (const file of files) {
        uploaded.push(await uploadClassroomAttachment(file, {
          scopeKey,
          subject: "학생개별공지",
          target: selected.map(student => student.sid).join("_"),
          teacherName: teacher.name,
        }));
      }
      const noticeId = Date.now() + "_" + Math.random().toString(36).slice(2, 8);
      const newEntry = {
        id: noticeId,
        category,
        title: title.trim(),
        text: text.trim(),
        dueDate: dueDate || null,
        attachments: uploaded,
        teacherId: teacher.id || "",
        teacherName: teacher.name,
        targetKind: "personal",
        targetLabel: `${selected.length}명 개인 공지`,
        updatedAt: new Date().toISOString(),
      };
      submittedForSave = true;
      const ok = await persist({ announcements: all => selected.reduce((next, student) => {
        const key = `STUDENT_${student.sid}`;
        return editNotices(scopeKey, key, list => [...list, { ...newEntry, targetKey: key }])(next);
      }, all) });
      if (!ok) return; // 게시 응답이 끊겼더라도 이미 연결된 첨부일 수 있습니다.
      showToast(`${selected.length}명에게 전송했습니다.`, "success");
      setTitle(""); setText(""); setDueDate(""); setSelected([]); setFiles([]);
      if (fileRef.current) fileRef.current.value = "";
    } catch (error) {
      if (!submittedForSave) await Promise.all(uploaded.map(file => deleteClassroomAttachment(file.path || file.dataKey)));
      showToast(`전송 오류: ${classroomUploadErrorMessage(error)}`, "error");
    }
    setSaving(false);
  };

  return (
    <div style={styles.card}>
      <div style={{ fontWeight: 900, marginBottom: 6, fontSize: 15 }}>학생 개별 공지</div>
      <div style={{ fontSize: 11.5, color: "#8a8578", marginBottom: 12 }}>특정 학생을 지정해 제목·내용·마감일·첨부파일이 있는 공지를 보냅니다.</div>
      <div style={styles.searchBox}>
        <Search size={16} color="#a39d8c" />
        <input value={query} onChange={event => setQuery(event.target.value)} placeholder="학번, 이름, 또는 '3반 12번'으로 검색" style={styles.searchInput} />
      </div>
      {matches.length > 0 && (
        <div style={styles.matchList}>
          {matches.map(([sid, student]) => (
            <button key={sid} style={styles.matchItem} onClick={() => addStudent(sid, student)}>
              <span style={{ fontWeight: 600 }}>{student.name}</span>
              <span style={styles.matchMeta}>{student.class}반 {student.number}번 · {sid}</span>
            </button>
          ))}
        </div>
      )}
      {selected.length > 0 && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 6, margin: "10px 0" }}>
          {selected.map(student => (
            <span key={student.sid} style={{ display: "flex", alignItems: "center", gap: 4, background: COLORS.accentSoft, color: COLORS.accent, borderRadius: 14, padding: "4px 10px", fontSize: 12, fontWeight: 700 }}>
              {student.name} ({student.class}반 {student.number}번)
              <X size={12} style={{ cursor: "pointer" }} onClick={() => removeStudent(student.sid)} />
            </span>
          ))}
        </div>
      )}
      <div style={{ display: "flex", gap: 6, margin: "10px 0", flexWrap: "wrap" }}>
        {[...NOTICE_CATEGORIES, ...HOMEROOM_CATEGORIES].filter((item, index, array) => array.indexOf(item) === index).map(item => (
          <button key={item} type="button" onClick={() => setCategory(item)} style={{ ...styles.classChip, ...(category === item ? styles.classChipActive : {}) }}>{item}</button>
        ))}
      </div>
      <input value={title} onChange={event => setTitle(event.target.value)} placeholder="제목 (선택)" style={{ ...styles.loginInput, maxWidth: "none", marginBottom: 8 }} />
      <textarea value={text} onChange={event => setText(event.target.value)} rows={4} style={styles.textareaInput} placeholder="예: 지난주 결석에 대한 사유서를 제출해주세요." />
      <div style={styles.noticeOptionGrid}>
        <label style={styles.noticeOptionField}>
          <span>마감일자 (선택)</span>
          <input type="date" value={dueDate} onChange={event => setDueDate(event.target.value)} style={{ ...styles.cellInput, border: `1px solid ${COLORS.line}`, borderRadius: 7 }} />
        </label>
        <div style={styles.noticeOptionField}>
          <span>첨부파일 (선택)</span>
          <input ref={fileRef} type="file" multiple style={{ display: "none" }} onChange={event => setFiles(Array.from(event.target.files || []))} />
          <button type="button" style={styles.secondaryBtn} onClick={() => fileRef.current?.click()}><Paperclip size={14} /> 파일 선택</button>
        </div>
      </div>
      {files.length > 0 && <div style={styles.selectedFileList}>{files.map(file => <span key={`${file.name}-${file.size}`} style={styles.selectedFileChip}><Paperclip size={11} />{file.name}</span>)}</div>}
      <button style={{ ...styles.primaryBtn, marginTop: 10 }} onClick={send} disabled={saving}>{saving ? <Loader2 size={14} className="spin" /> : <Send size={14} />} {selected.length > 0 ? `${selected.length}명에게 전송` : "전송"}</button>
    </div>
  );
}

function printTimetableDocument(paper = "A4", beforePrint) {
  if (typeof window === "undefined" || typeof document === "undefined") return;
  const normalizedPaper = String(paper).toUpperCase() === "B4" ? "B4" : "A4";
  let pageStyle = document.getElementById("timetable-dynamic-page-size");
  if (!pageStyle) { pageStyle = document.createElement("style"); pageStyle.id = "timetable-dynamic-page-size"; document.body.appendChild(pageStyle); }
  pageStyle.textContent = `@page classTimetable { size: ${normalizedPaper}; margin: ${normalizedPaper === "B4" ? "7mm 9mm" : "5mm 7mm"}; } @page { size: ${normalizedPaper}; margin: ${normalizedPaper === "B4" ? "8mm 12mm" : "6mm 10mm"}; }`;
  document.body.classList.toggle("print-paper-b4", normalizedPaper === "B4");
  beforePrint?.();
  let cleaned = false;
  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    document.body.classList.remove("print-paper-b4");
    pageStyle?.remove();
  };
  window.addEventListener("afterprint", cleanup, { once: true });
  window.setTimeout(() => window.print(), 60);
  window.setTimeout(cleanup, 15000);
}

function printSingleTimetableCard(cardElement, paper = "A4") {
  if (!cardElement) {
    window.print();
    return;
  }

  document.querySelectorAll(".single-timetable-print-clone").forEach(node => node.remove());
  const clone = cardElement.cloneNode(true);
  clone.classList.add("single-timetable-print-clone");
  clone.querySelectorAll(".no-print").forEach(node => node.remove());
  document.body.appendChild(clone);
  document.body.classList.add("print-single-timetable");

  let cleaned = false;
  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    document.body.classList.remove("print-single-timetable");
    clone.remove();
  };

  const normalizedPaper = String(paper).toUpperCase() === "B4" ? "B4" : "A4";
  let pageStyle = document.getElementById("timetable-single-dynamic-page-size");
  if (!pageStyle) { pageStyle = document.createElement("style"); pageStyle.id = "timetable-single-dynamic-page-size"; document.body.appendChild(pageStyle); }
  pageStyle.textContent = `@page { size: ${normalizedPaper}; margin: ${normalizedPaper === "B4" ? "8mm 12mm" : "6mm 10mm"}; }`;
  document.body.classList.toggle("print-paper-b4", normalizedPaper === "B4");
  const finalCleanup = () => { cleanup(); document.body.classList.remove("print-paper-b4"); pageStyle?.remove(); };
  window.addEventListener("afterprint", finalCleanup, { once: true });
  window.setTimeout(() => window.print(), 60);
  window.setTimeout(finalCleanup, 15000);
}

// 새 UI: 지금(또는 다음) 교시를 계산합니다. 교시는 PERIOD_TIME 시작 시각부터 50분입니다.
const LESSON_MINUTES = 50;
function lessonSlotAt(now = new Date()) {
  const dayIndex = now.getDay() - 1;
  if (dayIndex < 0 || dayIndex > 4) return null;
  const minutes = now.getHours() * 60 + now.getMinutes();
  for (const p of PERIODS) {
    const [h, m] = String(PERIOD_TIME[p]).split(":").map(Number);
    const start = h * 60 + m;
    if (minutes >= start && minutes < start + LESSON_MINUTES) return { day: DAYS[dayIndex], pi: p - 1, period: p, start, state: "now" };
    if (minutes < start) return { day: DAYS[dayIndex], pi: p - 1, period: p, start, state: "next" };
  }
  return null;
}
function useLessonSlot(enabled) {
  const [slot, setSlot] = useState(() => (enabled ? lessonSlotAt() : null));
  useEffect(() => {
    if (!enabled) return undefined;
    const tick = () => setSlot(lessonSlotAt());
    tick();
    const timer = window.setInterval(tick, 60 * 1000);
    return () => window.clearInterval(timer);
  }, [enabled]);
  return slot;
}
const clockText = minutes => `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

function NowLessonCard({ grid, slot }) {
  if (!slot) return null;
  const cell = grid?.[slot.day]?.[slot.pi];
  const next = slot.state === "now" ? grid?.[slot.day]?.slice(slot.pi + 1).map((c, i) => ({ c, period: slot.period + 1 + i })).find(item => item.c) : null;
  const place = !cell ? "" : cell.type === "move" ? [cell.group && `이동수업 ${cell.group}`, cell.roomLabel && (cell.moved ? `${cell.roomLabel}로 이동` : cell.roomLabel)].filter(Boolean).join(" · ") : (cell.location || "우리 반 교실");
  return (
    <section className="no-print" aria-label={slot.state === "now" ? "지금 수업" : "다음 수업"} style={nowCardStyles.wrap}>
      <div style={nowCardStyles.main}>
        <span style={nowCardStyles.kicker}>{slot.state === "now" ? "지금 수업" : "다음 수업"} · {slot.day}요일 {slot.period}교시 {clockText(slot.start)}–{clockText(slot.start + LESSON_MINUTES)}</span>
        <b style={nowCardStyles.subject}>{cell ? (cell.displaySubject || cell.subject) : "수업 없음"}</b>
        {place && <span style={nowCardStyles.place}>{place}</span>}
      </div>
      {next && <div style={nowCardStyles.next}><span>다음</span><b>{next.period}교시 · {next.c.displaySubject || next.c.subject}</b></div>}
    </section>
  );
}
const nowCardStyles = {
  wrap: { display: "flex", justifyContent: "space-between", alignItems: "center", gap: 14, flexWrap: "wrap", margin: "4px 0 12px", padding: "16px 18px", borderRadius: 18, background: "var(--kdn-accent-soft)", border: "1px solid var(--kdn-accent)" },
  main: { display: "grid", gap: 4, minWidth: 0 },
  kicker: { fontSize: 13, fontWeight: 800, color: "var(--kdn-accent-text)" },
  subject: { fontSize: 24, fontWeight: 950, color: "var(--kdn-ink)", letterSpacing: "-.02em" },
  place: { fontSize: 14, fontWeight: 700, color: "var(--kdn-ink-soft)" },
  next: { display: "grid", gap: 2, fontSize: 13, fontWeight: 700, color: "var(--kdn-ink-soft)", textAlign: "right" },
};

// 새 UI 시간표 보드: 과목별 색, 오늘·지금 수업 강조, 이동수업 배지, 오른쪽 '지금 수업'·'오늘 동선' 카드.
// 인쇄는 기존 표(GridTable)를 그대로 씁니다.
const TT_TONES = [
  [/진로|자율|자치|동아리|창체|봉사/, "#f1f5f9", "#475569"],
  [/인문|윤리|한국사|역사|사회|지리|경제|정치|법|세계|동아시아|문화/, "#fff1d6", "#a16207"],
  [/국어|문학|독서|독작|화법|작문|언어|매체/, "#fde8e8", "#b42318"],
  [/수학|대수|미적|확률|기하|수Ⅰ|수Ⅱ|수1|수2/, "#e0ecff", "#1d4ed8"],
  [/영어|English|영미/, "#e6f6ec", "#15803d"],
  [/물리|화학|생명|지구|과학|역학|에너지|물질|우주|행성|천체|생태/, "#dff4f7", "#0e7490"],
  [/체육|운동|스포츠|스문/, "#ede9fe", "#6d28d9"],
  [/미술|음악|예술|연극|디자인|미창|연주|창작/, "#fce7f3", "#be185d"],
  [/정보|기술|가정|프로그래밍|인공지능|데이터|코딩/, "#e8eef9", "#3b5b9a"],
  [/일본|중국|독일|프랑스|스페인|한문|외국/, "#f0f7e4", "#4d7c0f"],
];
function ttTone(subject = "") {
  const hit = TT_TONES.find(([re]) => re.test(String(subject)));
  return hit ? { bg: hit[1], fg: hit[2] } : { bg: "#f1f5f9", fg: "#475569" };
}
function ttPlace(c) {
  if (!c) return "";
  if (c.type === "move") return c.roomLabel || "";
  return c.location || "";
}
// 주간표의 과목 강조. 한 번만 Tab으로 진입하고 방향키로 빈 시간을 건너뛴다.
function moveWeekFocus(event, di, pi) {
  const delta = {ArrowUp:[0,-1], ArrowDown:[0,1], ArrowLeft:[-1,0], ArrowRight:[1,0]}[event.key];
  if (!delta || event.altKey || event.metaKey || event.ctrlKey || event.shiftKey) return;
  event.preventDefault();
  const grid = event.currentTarget.parentElement;
  for (;;) {
    di += delta[0]; pi += delta[1];
    if (!DAYS[di] || !PERIODS[pi]) return;
    const target = grid.querySelector(`button[data-period="${pi}-${di}"]`);
    if (target) { target.focus(); return; }
  }
}
function TimetableBoard({ grid, slot, homeroomLabel, print = false }) {
  const [filter, highlight] = useState(null);
  const [anchor, remember] = useState("");
  const mobile = useIsMobile();
  if (mobile && !print) return <MobileDayTimetable grid={grid} slot={slot} homeroomLabel={homeroomLabel} />;
  if (print) slot = null;
  const lightPrint = print && getUiMode() === "light-new";
  const interactiveWeek = !print && isNewUi();
  const todayIdx = print ? -1 : slot ? DAYS.indexOf(slot.day) : (() => { const d = new Date().getDay() - 1; return d >= 0 && d <= 4 ? d : -1; })();
  const nowPi = slot?.state === "now" ? slot.pi : -1;
  const passedPi = slot ? slot.pi : (todayIdx >= 0 ? PERIODS.length : -1);
  const lessons = interactiveWeek ? DAYS.flatMap((d,di) => PERIODS.flatMap((p,pi) => {
    const c = grid?.[d]?.[pi];
    return c ? [{ key:`${pi}-${di}`, when:`${d} ${p}교시`, subject:c.displaySubject || c.subject, move:c.type === "move" && c.moved }] : [];
  })) : [];
  const matches = filter ? lessons.filter(l => filter.move ? l.move : l.subject === filter.subject) : [];
  const moveCount = lessons.filter(l => l.move).length;
  const tabStop = [anchor, `${nowPi}-${todayIdx}`].find(key => lessons.some(l => l.key === key)) ?? lessons[0]?.key;
  const Cell = interactiveWeek ? "button" : "div";
  return rawColors(() => <div className={print ? "kdn-ttb is-print" : "kdn-ttb"}
    onKeyDown={interactiveWeek && filter ? e => { if (e.key === "Escape") highlight(null); } : undefined}>
    <div className="kdn-ttb-grid" role={interactiveWeek ? "group" : undefined} aria-label={interactiveWeek ? "주간 시간표. 방향키로 이동하고 과목을 선택해 같은 수업을 강조합니다." : undefined}>
      <div>{(interactiveWeek || lightPrint) && "교시"}</div>
      {DAYS.map((d, di) => <div key={d} className={`kdn-ttb-dh${di === todayIdx ? " is-today" : ""}`}>{d}{di === todayIdx && <span>오늘</span>}</div>)}
      {PERIODS.map((p, pi) => <React.Fragment key={p}>
        <div className="kdn-ttb-pt" data-tt-live={interactiveWeek && pi === nowPi ? "now" : undefined}><b>{p}{interactiveWeek && "교시"}</b><small>{PERIOD_TIME[p]}</small></div>
        {DAYS.map((d, di) => {
          const c = grid?.[d]?.[pi];
          const today = di === todayIdx;
          if (!c) return <div key={d} className={`kdn-ttb-cell is-empty${today ? " is-today" : ""}`}>{interactiveWeek && <span aria-label="수업 없음">—</span>}</div>;
          const tone = interactiveWeek ? null : lightPrint ? { bg:"#fff", fg:"#1c3545" } : ttTone(c.subject);
          const now = today && pi === nowPi;
          const past = today && pi < passedPi && !now;
          const place = ttPlace(c);
          const subject = c.displaySubject || c.subject;
          const key = `${pi}-${di}`;
          const next = interactiveWeek && today && slot?.state === "next" && slot.pi === pi;
          const selected = !!filter && !filter.move && filter.subject === subject;
          const mark = interactiveWeek && (filter?.move ? c.type === "move" && c.moved : selected);
          return <Cell key={d} className={`kdn-ttb-cell${today ? " is-today" : ""}${now ? " is-now" : ""}${past ? " is-past" : ""}${next ? " is-next" : ""}${mark ? " is-marked" : ""}`}
            title={[subject, c.group, place].filter(Boolean).join(" · ")}
            {...(interactiveWeek ? {
              type:"button", "data-kdn-bare":true, "data-period":key, "data-tt-subject":subject,
              "aria-label":[d+"요일 "+p+"교시", now ? "지금" : next ? "다음" : "", subject, c.group && c.group+"반", c.moved && "이동", place || (c.type === "move" ? "교실 확인" : homeroomLabel)].filter(Boolean).join(" · "),
              "aria-current":now ? "time" : undefined, "aria-pressed":mark,
              tabIndex:tabStop === key ? 0 : -1,
              onFocus:() => remember(key), onKeyDown:e => moveWeekFocus(e, di, pi),
              onClick:() => highlight(selected ? null : {subject}),
            } : {style:{ "--bg":tone.bg, "--fg":tone.fg }})}>
            <b>{renderTimetableSubject(subject)}</b>
            {c.type === "move" ? <span className="mv">{c.group && <span className="g">{c.group}반</span>}<span className={c.moved ? "rm go" : "rm"}>{c.moved ? (interactiveWeek ? "이동 · " : "→ ") : ""}{place || "교실 확인"}</span></span> : <small>{place || homeroomLabel}</small>}
            {!interactiveWeek && c.type === "move" && c.moved && <em>이동</em>}
            {now && !interactiveWeek && <i>지금</i>}
          </Cell>;
        })}
      </React.Fragment>)}
    </div>
    {interactiveWeek ? <div className="ln-week-key">
      <span role="status">{matches.length ? <>
        <strong>{filter.move ? "교실 이동" : filter.subject}</strong> 주 {matches.length}회
        {matches.length <= 4 && <small>{matches.map(l => l.when).join(" · ")}</small>}
      </> : lessons.length ? <><Search size={15} aria-hidden="true"/>과목을 누르면 같은 수업이 표시됩니다.</> : "등록된 수업이 없습니다."}</span>
      {filter && !filter.move && <button type="button" data-kdn-bare onClick={() => highlight(null)}><X size={14}/>강조 해제</button>}
      {moveCount > 0 && <button type="button" data-kdn-bare className="ln-move-only" aria-pressed={!!filter?.move}
        onClick={() => highlight(filter?.move ? null : {move:true})}>
        {filter?.move ? <><X size={14}/>강조 해제</> : <><ArrowLeftRight size={15}/>교실 이동 {moveCount}회</>}
      </button>}
    </div> : lightPrint ? <div className="kdn-ttb-legend">→ 교실 이동　·　빗금은 수업이 없는 시간입니다.</div> :
    <div className="kdn-ttb-legend"><span><i style={{ background: "#dff4f7", borderColor: "#0e7490" }} />과학</span><span><i style={{ background: "#e0ecff", borderColor: "#1d4ed8" }} />수학</span><span><i style={{ background: "#fde8e8", borderColor: "#b42318" }} />국어</span><span><i style={{ background: "#e6f6ec", borderColor: "#15803d" }} />영어</span><span className="em">이동 = 교실 이동 수업</span>{print ? <span className="r">→ 표시 = 그 교실로 이동 · 빗금 = 수업 없음</span> : <span className="r">흐린 칸 = 지난 수업 · 빗금 = 수업 없음</span>}</div>}
  </div>);
}
function LessonFocus({ grid, slot, homeroomLabel, now }) {
  if (!slot) return null;
  const current = slot.state === "now";
  const minutes = now.getHours() * 60 + now.getMinutes();
  const day = grid?.[slot.day];
  const cell = day?.[slot.pi];
  const following = PERIODS.find(p => p > slot.period && day?.[p-1]);
  const next = following && day[following-1];
  const end = slot.start + LESSON_MINUTES;
  const room = c => ttPlace(c) || (c.type === "move" ? "교실 확인" : homeroomLabel);
  const subject = c => c.displaySubject || c.subject;
  return <section className="ln-lesson-focus" aria-label={current ? "현재 교시" : "다음 교시"}>
    <div><span>{now.getMonth()+1}월 {now.getDate()}일 {slot.day}요일</span><b>{current ? "지금" : "다음"} {slot.period}교시</b></div>
    <div><strong>{cell ? subject(cell) : "수업 없음"}</strong>{cell && <b>{room(cell)}</b>}</div>
    <div><time>{clockText(slot.start)} – {clockText(end)}</time><span>{Math.max(0,(current ? end : slot.start)-minutes)}분 {current ? "남음" : "뒤 시작"}</span></div>
    {next && <div className="ln-lesson-next"><span>{current ? "다음" : following+"교시"}　{PERIOD_TIME[following]}　<b>{subject(next)}</b></span><span>{room(next)}</span></div>}
  </section>;
}
// 휴대폰 세로 시간표: 요일을 고르고 그날 수업을 위에서 아래로 봅니다. 가로로 돌리면 주간 표가 나옵니다.
function MobileDayTimetable({ grid, slot, homeroomLabel }) {
  const lightWeek = getUiMode() === "light-new";
  const now = new Date();
  const todayIdx = (() => { const d = now.getDay() - 1; return d >= 0 && d <= 4 ? d : -1; })();
  const [dayIdx, setDayIdx] = useState(todayIdx >= 0 ? todayIdx : 0);
  const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7) + (todayIdx < 0 ? 7 : 0));
  const day = DAYS[dayIdx];
  const isToday = dayIdx === todayIdx;
  const minutes = now.getHours() * 60 + now.getMinutes();
  const focusPi = isToday && slot ? slot.pi : -1;
  return rawColors(() => <div className="kdm-tt">
    {lightWeek && isToday && <LessonFocus grid={grid} slot={slot} homeroomLabel={homeroomLabel} now={now}/>}
    <div className="kdm-tt-days" role="group" aria-label="요일">
      {DAYS.map((d, di) => { const date = new Date(monday); date.setDate(monday.getDate() + di);
        return <button key={d} type="button" aria-pressed={di === dayIdx} className={di === todayIdx ? "is-today" : undefined} onClick={() => setDayIdx(di)}><span>{d}</span><b>{date.getDate()}</b></button>; })}
    </div>
    <ol className="kdm-tt-list">
      {PERIODS.map((p, pi) => {
        const c = grid?.[day]?.[pi];
        const start = (() => { const [h, m] = String(PERIOD_TIME[p]).split(":").map(Number); return h * 60 + m; })();
        const focus = pi === focusPi;
        const past = !focus && isToday && minutes >= start + LESSON_MINUTES;
        const place = c ? (ttPlace(c) || (c.type === "move" ? "교실 확인" : homeroomLabel)) : "";
        const tone = c && !lightWeek ? ttTone(c.subject) : null;
        const row = <li key={p} className={`${past ? "is-past" : ""}${focus ? " is-focus" : ""}`}>
          <time>{PERIOD_TIME[p]}</time>
          {!c ? <div className="cell is-empty"><b>{p}</b><span>수업 없음</span></div>
            : <div className="cell" data-tt-subject={lightWeek ? c.displaySubject || c.subject : undefined} aria-current={lightWeek && focus && slot.state === "now" ? "time" : undefined} style={tone ? { "--fg": tone.fg, "--bg": tone.bg } : undefined}>
              <b>{p}{lightWeek && "교시"}</b>
              <div className="tx"><strong>{c.displaySubject || c.subject}</strong><small>{c.type === "move" && c.group ? `${c.group}반 · ` : ""}{c.type === "move" && c.moved ? "→ " : ""}{place}{focus && !lightWeek ? ` · ~${clockText(start + LESSON_MINUTES)}` : ""}</small></div>
              {focus ? <em>{slot.state === "now" ? "지금" : `${Math.max(0, start - minutes)}분 뒤`}</em> : c.type === "move" && c.moved ? <i>이동</i> : null}
            </div>}
        </li>;
        return p === 5 ? [<li key="lunch" className="is-lunch"><time>12:30</time><span>점심</span></li>, row] : row;
      })}
    </ol>
    <p className="kdm-hint">휴대폰을 가로로 돌리면 한 주 전체 표로 볼 수 있어요</p>
  </div>);
}
function LiveLessonCard({ grid, slot }) {
  if (!slot) return <DetailHero compact className="kdn-ttl-x" tone="k" chip="오늘 수업" chipIcon={<ClockIcon aria-hidden="true" />} title="지금은 수업 시간이 아니에요" sub="주말이거나 오늘 수업이 끝났어요" />;
  const cell = grid?.[slot.day]?.[slot.pi];
  const now = new Date();
  const minutes = now.getHours() * 60 + now.getMinutes();
  const elapsed = slot.state === "now" ? Math.max(0, minutes - slot.start) : 0;
  const left = slot.state === "now" ? Math.max(0, LESSON_MINUTES - elapsed) : Math.max(0, slot.start - minutes);
  const place = !cell ? "" : cell.type === "move" ? [cell.roomLabel, cell.group && `이동수업 ${cell.group}`].filter(Boolean).join(" · ") : (cell.location || "우리 반 교실");
  const pct = slot.state === "now" ? Math.round(Math.min(100, (elapsed / LESSON_MINUTES) * 100)) : 0;
  return <DetailHero compact className="kdn-ttl-x" tone={slot.state === "now" ? "r" : "w"} chip={slot.state === "now" ? "지금" : "다음 수업"} chipIcon={<ClockIcon aria-hidden="true" />} title={cell ? (cell.displaySubject || cell.subject) : "수업 없음"} sub={place}
    ring={{ value: slot.state === "now" ? pct : 0, label: `${left}분`, small: slot.state === "now" ? "남음" : "뒤 시작", aria: slot.state === "now" ? `${left}분 남음` : `${left}분 뒤 시작` }}
    line={slot.state === "now" ? { from: clockText(slot.start), to: clockText(slot.start + LESSON_MINUTES), pct, mark: "지금" } : null}
    stats={[["교시", `${slot.period}교시`], ["시작", clockText(slot.start)], ["끝", clockText(slot.start + LESSON_MINUTES)]]} />;
}
function TodayRoute({ grid, slot, homeroomLabel }) {
  const dayIdx = slot ? DAYS.indexOf(slot.day) : new Date().getDay() - 1;
  if (dayIdx < 0 || dayIdx > 4) return null;
  const day = DAYS[dayIdx];
  const items = PERIODS.map((p, pi) => ({ p, pi, c: grid?.[day]?.[pi] })).filter(item => item.c);
  if (!items.length) return null;
  const nowPi = slot?.state === "now" ? slot.pi : -1, nextPi = slot ? slot.pi : 99;
  return <section className="kdn-ttr">
    <b className="h">오늘 이동 동선 · {day}요일</b>
    {items.map(item => {
      const place = item.c.type === "move" ? (item.c.roomLabel || "교실 확인") : (item.c.location || homeroomLabel);
      const state = item.pi === nowPi ? "cur" : item.pi < nextPi ? "done" : "";
      return <div key={item.p} className={`row ${state}`}><b>{item.p}교시</b><i /><span>{item.c.displaySubject || item.c.subject}{item.c.type === "move" && item.c.moved ? <em>{place}</em> : <small>{place}</small>}</span></div>;
    })}
  </section>;
}

function TimetableCard({ result, sid, classPreview = false }) {
  const { student, grid, warnings, hasTimetable, notices, homeroomNotices, classroomCourses = [] } = result;
  const hasNotices = (notices && notices.length > 0) || (homeroomNotices && homeroomNotices.length > 0);
  const [view, setView] = useState("timetable");
  const lessonSlot = useLessonSlot(isNewUi());
  const focus = classPreview && lessonSlot && grid?.[lessonSlot.day]?.[lessonSlot.pi];
  const lessonDetails = hasTimetable && isNewUi() && <>
    <LiveLessonCard grid={grid} slot={lessonSlot}/>
    <TodayRoute grid={grid} slot={lessonSlot} homeroomLabel={`${student.class}반 교실`}/>
  </>;
  return (
    <div style={styles.card} className="print-card student-timetable-card">
      <div style={styles.printHeader} className="print-header timetable-print-header">
        <div className="timetable-print-identity">
          <div className="timetable-print-kicker print-only">광덕고등학교 · 개인 시간표</div>
          <div style={styles.cardTitle} className="timetable-print-title">{student.name} <span style={styles.cardSub} className="timetable-print-class">{student.class}반 {student.number}번</span></div>
          <div style={styles.cardMeta} className="timetable-print-meta">학번 {sid}</div>
        </div>
        {focus && view === "timetable" && <span className="no-print ln-class-next">
          {lessonSlot.state === "now" ? "지금" : "다음"} {lessonSlot.period}교시　{focus.displaySubject || focus.subject} · {ttPlace(focus) || (focus.type === "move" ? "교실 확인" : student.class+"반 교실")}
        </span>}
        <button type="button" className="no-print" style={styles.printBtn} onClick={event => printSingleTimetableCard(event.currentTarget.closest(".student-timetable-card"))}><Printer size={14} /> {classPreview ? "이 학생 인쇄·PDF" : "인쇄·PDF"}</button>
      </div>
      <div className="no-print" style={styles.studentViewTabs}>
        <button type="button" aria-pressed={view==="timetable"} onClick={() => setView("timetable")} style={{ ...styles.studentViewTab, ...(view === "timetable" ? styles.studentViewTabActive : {}) }}><Calendar size={14} /> 시간표</button>
        <button type="button" aria-pressed={view==="classroom"} onClick={() => setView("classroom")} style={{ ...styles.studentViewTab, ...(view === "classroom" ? styles.studentViewTabActive : {}) }}><BookOpen size={14} /> 내 강의실</button>
      </div>
      {isNewUi() && hasTimetable && <div className="print-only kdn-ttb-printwrap">
        <TimetableBoard grid={grid} homeroomLabel={`${student.class}반 교실`} print />
      </div>}
      {view === "timetable" ? (
        <>
          {!hasTimetable && <div style={styles.warnBanner}><AlertTriangle size={14} /> {student.class}반 시간표 데이터가 없습니다.</div>}
          {hasTimetable && !isNewUi() && <NowLessonCard grid={grid} slot={lessonSlot} />}
          {isNewUi() && hasTimetable && <div className="kdn-ttb-layout no-print">
            <TimetableBoard key={sid} grid={grid} slot={lessonSlot} homeroomLabel={`${student.class}반 교실`} />
            <aside className="kdn-ttb-side">
              {classPreview ? <details className="ln-class-route">
                <summary>오늘 이동 동선</summary>
                {lessonDetails}
              </details> : lessonDetails}
              {hasNotices && <NoticesTabs notices={notices} homeroomNotices={homeroomNotices} className="no-print" sid={sid} />}
            </aside>
          </div>}
          <div className={isNewUi() && hasTimetable ? "kdn-hide-new" : isNewUi() && hasNotices ? "kdn-tt-layout" : undefined}>
          <div className="kdn-tt-main">
          <GridTable grid={grid} nowSlot={lessonSlot?.state === "now" ? lessonSlot : null} />
          <div style={styles.legend} className="timetable-legend">
            <span style={styles.legendItem}><span style={{ ...styles.legendDot, background: "#c7d2c4" }} /> 공통수업</span>
            <span style={styles.legendItem}><span style={{ ...styles.legendDot, background: "#e7dfc7" }} /> 이동수업 (이동 없음)</span>
            <span style={styles.legendItem}><span style={{ ...styles.legendDot, background: "#e3c6ae" }} /> 이동수업 (교실 이동)</span>
          </div>
          </div>
          {hasNotices && !(isNewUi() && hasTimetable) && <aside className="kdn-tt-side no-print"><NoticesTabs notices={notices} homeroomNotices={homeroomNotices} className="no-print" sid={sid} /></aside>}
          </div>
          {warnings.length > 0 && <div style={styles.warnBox} className="no-print"><div style={styles.warnBoxTitle}><AlertTriangle size={13} /> 확인 필요 {warnings.length}건</div><ul style={styles.warnUl}>{warnings.map((w, i) => <li key={i}>{w}</li>)}</ul></div>}
        </>
      ) : (
        <div className={isNewUi() && hasTimetable ? "no-print" : undefined}><ClassroomMaterialsView courses={classroomCourses} /></div>
      )}
    </div>
  );
}

function formatAttachmentSize(size) {
  const value = Number(size || 0);
  if (!value) return "";
  if (value < 1024) return `${value}B`;
  if (value < 1024 * 1024) return `${Math.round(value / 102.4) / 10}KB`;
  return `${Math.round(value / 1024 / 102.4) / 10}MB`;
}

function AttachmentLinks({ attachments }) {
  const files = Array.isArray(attachments) ? attachments : [];
  const [openingKey, setOpeningKey] = useState("");
  const [openError, setOpenError] = useState("");
  if (!files.length) return null;

  const openStoredAttachment = async (file, index) => {
    const key = file.dataKey || `${file.fileName}-${index}`;
    setOpeningKey(key);
    setOpenError("");
    try {
      const stored = await readStorage(file.dataKey, null);
      if (!stored?.dataUrl) throw new Error("저장된 첨부파일 데이터를 찾지 못했습니다.");
      const anchor = document.createElement("a");
      anchor.href = stored.dataUrl;
      anchor.download = file.fileName || stored.fileName || "첨부파일";
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
    } catch (error) {
      setOpenError(error?.message || "첨부파일을 여는 중 오류가 발생했습니다.");
    }
    setOpeningKey("");
  };

  return (
    <div>
      <div style={styles.attachmentList}>
        {files.map((file, index) => {
          const key = `${file.path || file.dataKey || file.url || file.fileName}-${index}`;
          const content = <><>{file.isLink ? <Link2 size={12} /> : (openingKey === (file.dataKey || `${file.fileName}-${index}`) ? <Loader2 size={12} className="spin" /> : <Download size={12} />)}</><span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{file.fileName || (file.isLink ? "링크" : "첨부파일")}</span>{file.size ? <small>{formatAttachmentSize(file.size)}</small> : null}</>;
          if (file.dataKey) {
            return <button key={key} type="button" onClick={() => openStoredAttachment(file, index)} disabled={!!openingKey} style={{ ...styles.attachmentLink, cursor: "pointer" }} title={`${file.fileName || "첨부파일"} · Firestore 대체 저장`}>{content}</button>;
          }
          return <a key={key} href={file.url} target={file.download ? undefined : "_blank"} rel="noreferrer" download={file.download ? (file.fileName || "첨부파일") : undefined} style={styles.attachmentLink} title={file.fileName || "첨부파일"}>{content}</a>;
        })}
      </div>
      {openError && <div style={{ marginTop: 5, fontSize: 10.5, color: "#a13e38" }}>{openError}</div>}
    </div>
  );
}

function MaterialCard({ material, onDelete }) {
  const updatedLabel = material.updatedAt ? new Date(material.updatedAt).toLocaleString("ko-KR", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" }) : "";
  return (
    <article style={styles.materialCard}>
      <div style={styles.materialCardHeader}>
        <div style={{ minWidth: 0 }}>
          <div style={styles.materialTitle}>{material.title || "수업자료"}</div>
          <div style={styles.materialMeta}>{material.teacherName ? `${material.teacherName} 선생님` : "담당 선생님"}{updatedLabel ? ` · ${updatedLabel}` : ""}</div>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          {material.publishAsNotice && <span style={styles.materialNoticeBadge}>공지 등록</span>}
          {onDelete && <button type="button" style={styles.iconBtn} onClick={onDelete}><Trash2 size={14} /></button>}
        </div>
      </div>
      {material.text && <div style={styles.materialBody}>{material.text}</div>}
      <AttachmentLinks attachments={material.attachments} />
    </article>
  );
}

function ClassroomMaterialsView({ courses }) {
  const availableCourses = Array.isArray(courses) ? courses : [];
  const [selectedKey, setSelectedKey] = useState(availableCourses[0]?.key || "");
  useEffect(() => {
    if (!availableCourses.length) { setSelectedKey(""); return; }
    if (!availableCourses.some(course => course.key === selectedKey)) setSelectedKey(availableCourses[0].key);
  }, [availableCourses, selectedKey]);
  const selected = availableCourses.find(course => course.key === selectedKey) || availableCourses[0];
  const totalPosts = availableCourses.reduce((sum, course) => sum + (course.posts?.length || 0), 0);
  return (
    <section className="no-print" style={styles.classroomPanel}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 10, marginBottom: 12 }}>
        <div>
          <div style={{ fontWeight: 900, fontSize: 15 }}>내 강의실</div>
          <div style={{ fontSize: 11.5, color: "#8a8578", marginTop: 3 }}>과목별 공지·과제·수업자료와 첨부파일을 한 곳에서 확인하세요.</div>
        </div>
        <span style={styles.classroomCount}>{totalPosts}개 게시글</span>
      </div>
      {!availableCourses.length ? (
        <div style={styles.materialEmpty}>현재 시간표에서 확인할 수 있는 과목이 없습니다.</div>
      ) : (
        <>
          <div style={styles.classroomCourseTabs}>
            {availableCourses.map(course => (
              <button key={course.key} type="button" onClick={() => setSelectedKey(course.key)} style={{ ...styles.classroomCourseTab, ...(selected?.key === course.key ? styles.classroomCourseTabActive : {}) }}>
                <span>{course.label}</span><small>{course.posts?.length || 0}</small>
              </button>
            ))}
          </div>
          <div style={styles.classroomMaterialsList}>
            {selected?.posts?.length ? selected.posts.map(post => (
              <NoticeCard
                key={post.id || `${post.title}-${post.updatedAt}`}
                n={post}
                labelText={`${post.teacherName ? `${post.teacherName} 선생님` : "담당 선생님"}${post.updatedAt ? ` · ${new Date(post.updatedAt).toLocaleString("ko-KR", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" })}` : ""}`}
              />
            )) : <div style={styles.materialEmpty}>{selected?.label}에 등록된 게시글이 없습니다.</div>}
          </div>
        </>
      )}
    </section>
  );
}

function NoticeCard({ n, labelText, unread, onDelete }) {
  const cat = NOTICE_CATEGORY_COLOR[n.category] || NOTICE_CATEGORY_COLOR["공지"];
  const dueInfo = n.dueDate ? formatDueDate(n.dueDate) : null;
  return (
    <div style={{ background: cat.bg, border: `1px solid ${cat.border}`, borderRadius: 8, padding: "10px 14px", position: "relative" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 4, flexWrap: "wrap" }}>
        <span style={{ fontSize: 10.5, fontWeight: 700, color: cat.text, background: "#fff", border: `1px solid ${cat.border}`, borderRadius: 4, padding: "1px 6px" }}>{n.category || "공지"}</span>
        {unread && <span style={{ fontSize: 10, fontWeight: 700, color: "#fff", background: "#b3401f", borderRadius: 4, padding: "1px 6px" }}>안 읽음</span>}
        <span style={{ fontSize: 12, fontWeight: 700, color: cat.text }}>{labelText}</span>
        {onDelete && <button style={{ ...styles.iconBtn, marginLeft: "auto", color: cat.text }} onClick={onDelete}><X size={14} /></button>}
      </div>
      {n.title && <div style={{ fontSize: 13, fontWeight: 900, color: cat.text, marginBottom: n.text ? 4 : 0 }}>{n.title}</div>}
      {n.text && <div style={{ fontSize: 12.5, color: cat.text, whiteSpace: "pre-wrap", lineHeight: 1.6 }}>{n.text}</div>}
      <AttachmentLinks attachments={n.attachments} />
      {dueInfo && (
        <div style={{ display: "flex", alignItems: "center", gap: 4, marginTop: 6, fontSize: 11.5, fontWeight: 700, color: dueInfo.overdue ? "#b3401f" : cat.text }}>
          <Calendar size={12} /> 마감 {dueInfo.label}{dueInfo.overdue ? " (마감됨)" : ""}
        </div>
      )}
    </div>
  );
}
function formatDueDate(dateStr) {
  const due = new Date(dateStr + "T23:59:59");
  const now = new Date();
  const label = due.toLocaleDateString("ko-KR", { month: "long", day: "numeric", weekday: "short" });
  return { label, overdue: due < now };
}

function homeroomNoticeLabel(student, n) {
  return `${n.origin === "personal" ? "개인 지정 공지" : `${student.class}반 담임`}${n.teacherName ? ` — ${n.teacherName} 선생님` : ""}`;
}
function subjectNoticeLabel(n) {
  return `${n.subject} (${n.group}) — ${n.teacherName ? `${n.teacherName} 선생님` : "공지"}`;
}

// Interactive, on-screen only: tab switcher between "수강 중인 과목 공지사항" and "학급 공지사항"
function NoticesTabs({ notices, homeroomNotices, className, sid }) {
  const hasSubject = notices && notices.length > 0;
  const hasClass = homeroomNotices && homeroomNotices.length > 0;
  const [tab, setTab] = useState(hasClass ? "class" : "subject");
  const [readIds, setReadIds] = useState(() => getReadIds(sid));

  useEffect(() => {
    const allIds = [...(notices || []), ...(homeroomNotices || [])].map(n => n.id).filter(Boolean);
    if (!allIds.length) return;
    const timer = setTimeout(() => { markRead(sid, allIds); setReadIds(getReadIds(sid)); }, 2000);
    return () => clearTimeout(timer);
  }, [sid, notices, homeroomNotices]);

  return (
    <div className={className} style={styles.noticesSection}>
      <div style={styles.noticesTabRow}>
        {hasSubject && <button onClick={() => setTab("subject")} style={{ ...styles.noticesTabBtn, ...(tab === "subject" ? styles.noticesTabBtnActive : {}) }}>수강 중인 과목 공지사항 ({notices.length})</button>}
        {hasClass && <button onClick={() => setTab("class")} style={{ ...styles.noticesTabBtn, ...(tab === "class" ? styles.noticesTabBtnActive : {}) }}>학급 공지사항 ({homeroomNotices.length})</button>}
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        {tab === "subject" && hasSubject && notices.map((n, i) => <NoticeCard key={i} n={n} labelText={subjectNoticeLabel(n)} unread={n.id && !readIds.has(n.id)} />)}
        {tab === "class" && hasClass && homeroomNotices.slice().reverse().map((n, i) => <NoticeCard key={i} n={n} labelText={homeroomNoticeLabelFor(n)} unread={n.id && !readIds.has(n.id)} />)}
      </div>
    </div>
  );
}
function homeroomNoticeLabelFor(n) {
  return `${n.origin === "personal" ? "개인 지정 공지" : "학급 담임"}${n.teacherName ? ` — ${n.teacherName} 선생님` : ""}`;
}


function GridTable({ grid, nowSlot = null }) {
  return (
    <table className="student-timetable-table" style={styles.table}>
      <colgroup><col style={{ width: "13%" }} />{DAYS.map(d => <col key={d} style={{ width: "17.4%" }} />)}</colgroup>
      <thead><tr><th style={styles.thPeriod}>교시</th>{DAYS.map(d => <th key={d} style={styles.th}>{d}</th>)}</tr></thead>
      <tbody>{PERIODS.map((p, pi) => <tr key={p}><td style={styles.tdPeriod}><div>{p}교시</div><div style={styles.tdTime}>{PERIOD_TIME[p]}</div></td>{DAYS.map(day => { const c = grid[day][pi]; return <td key={day} className={nowSlot && nowSlot.day === day && nowSlot.pi === pi ? "kdn-now-cell" : undefined} style={{ ...styles.td, ...cellBg(c) }}>{renderCell(c)}</td>; })}</tr>)}</tbody>
    </table>
  );
}
function cellBg(c) { if (!c) return {}; if (c.type === "fixed") return { background: "#f4f6f2" }; if (c.type === "move") return { background: c.moved ? "#fbf0e6" : "#faf6e8" }; return {}; }
function renderTimetableSubject(subject) {
  const value = String(subject || "").trim();
  const normalized = value.replace(/\s+/g, " ");
  const compact = normalized.replace(/\s+/g, "");
  if (compact === "역사로탐구하는현대세계") {
    return <><span>역사로 탐구하는<span className="timetable-long-subject-space"> </span></span><br className="timetable-long-subject-break" /><span>현대 세계</span></>;
  }
  return value;
}
function renderCell(c) {
  if (!c) return <span style={{ color: "#d8d3c6" }}>–</span>;
  if (c.type === "move") return <div className="student-timetable-cell is-move"><div className="student-timetable-subject" style={styles.cellSubject}>{renderTimetableSubject(c.subject)}</div><div style={styles.cellRow}><span style={styles.cellTag}>{c.group}</span>{c.moved ? <span style={styles.cellMoveTag}><ArrowRight size={9} /> {c.roomLabel}</span> : <span style={styles.cellStayTag}>{c.roomLabel}</span>}</div></div>;
  if (c.type === "fixed") return <div className="student-timetable-cell is-fixed"><div className="student-timetable-subject" style={styles.cellFixed}>{renderTimetableSubject(c.displaySubject || c.subject)}</div>{c.location && <div style={styles.cellLocation}>{c.location}</div>}</div>;
  return null;
}

function FeedbackLauncher({ feedback, persist, showToast, reporter, context }) {
  const [open, setOpen] = useState(false);
  useEffect(() => { const show = () => setOpen(true); window.addEventListener("kd:feedback", show); return () => window.removeEventListener("kd:feedback", show); }, []);
  const [type, setType] = useState("버그 신고");
  const [title, setTitle] = useState("");
  const [text, setText] = useState("");
  const [images, setImages] = useState([]);
  const [busy, setBusy] = useState(false);
  const imageInputRef = useRef(null);

  const clearImages = () => {
    images.forEach(item => { try { URL.revokeObjectURL(item.preview); } catch { /* ignore */ } });
    setImages([]);
  };
  const close = () => {
    if (busy) return;
    setOpen(false);
  };
  const addImages = files => {
    const candidates = Array.from(files || []).filter(file => String(file.type || "").startsWith("image/"));
    if (!candidates.length) { showToast("이미지 파일만 첨부할 수 있습니다.", "error"); return; }
    setImages(current => {
      const next = [...current];
      candidates.forEach(file => {
        if (next.length >= 5) return;
        if (file.size > 10 * 1024 * 1024) { showToast(`${file.name || "이미지"}: 10MB 이하만 첨부할 수 있습니다.`, "error"); return; }
        const duplicate = next.some(item => item.file.name === file.name && item.file.size === file.size && item.file.lastModified === file.lastModified);
        if (!duplicate) next.push({ id: `IMG_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`, file, preview: URL.createObjectURL(file) });
      });
      return next;
    });
  };
  const handlePaste = event => {
    const pasted = Array.from(event.clipboardData?.items || []).filter(item => item.kind === "file" && String(item.type || "").startsWith("image/")).map(item => item.getAsFile()).filter(Boolean);
    if (!pasted.length) return;
    event.preventDefault();
    const stamped = pasted.map((file, index) => new File([file], `화면캡처_${new Date().toISOString().replace(/[:.]/g, "-")}_${index + 1}.${String(file.type).split("/")[1] || "png"}`, { type: file.type || "image/png" }));
    addImages(stamped);
    showToast("클립보드 화면 캡처를 첨부했습니다.", "success");
  };
  const removeImage = id => setImages(current => {
    const target = current.find(item => item.id === id);
    if (target) { try { URL.revokeObjectURL(target.preview); } catch { /* ignore */ } }
    return current.filter(item => item.id !== id);
  });

  const submit = async event => {
    event?.preventDefault?.();
    if (!title.trim()) { showToast("제목을 입력해주세요.", "error"); return; }
    if (!text.trim()) { showToast("내용을 입력해주세요.", "error"); return; }
    setBusy(true);
    const uploaded = [];
    let submittedForSave = false;
    try {
      for (const image of images) {
        uploaded.push(await uploadClassroomAttachment(image.file, {
          scopeKey: `feedback-${context?.grade || "school"}`,
          subject: type,
          target: reporter?.id || reporter?.name || "anonymous",
          teacherName: reporter?.name || reporter?.id || "이용자",
        }));
      }
      const entry = {
        id: `FB_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        type,
        title: title.trim(),
        text: text.trim(),
        attachments: uploaded,
        status: "접수",
        reporter: {
          role: reporter?.role || "이용자",
          id: reporter?.role === "관리자" ? "" : (reporter?.id || ""),
          name: reporter?.role === "관리자" ? "관리자" : (reporter?.name || ""),
        },
        context: {
          section: context?.section || "",
          tab: context?.tab || "",
          grade: context?.grade || "",
          semester: context?.semester || "",
          userAgent: typeof navigator !== "undefined" ? navigator.userAgent : "",
        },
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      submittedForSave = true;
      const ok = await persist({ feedback: list => [...list, entry] });
      if (!ok) throw new Error("제보 내용을 저장하지 못했습니다.");
      showToast("건의사항이 관리자에게 접수되었습니다.", "success");
      setTitle(""); setText(""); setType("버그 신고"); clearImages(); setOpen(false);
    } catch (error) {
      if (!submittedForSave) await Promise.all(uploaded.map(file => deleteClassroomAttachment(file.path || file.dataKey)).filter(Boolean));
      showToast(`접수 실패: ${error?.message || error}`, "error");
    }
    setBusy(false);
  };

  return (
    <>
      <button type="button" className="no-print kd-feedback-fab" onClick={() => setOpen(true)} style={styles.feedbackFloatingButton}>
        <MessageSquare size={16} />
        <span>건의·버그</span>
      </button>
      {open && (
        <div className="no-print" style={styles.feedbackOverlay} onMouseDown={event => { if (event.target === event.currentTarget) close(); }}>
          <form role="dialog" aria-label="건의사항·버그 제보" onKeyDown={event => {
            if(event.key==="Escape" && !event.nativeEvent.isComposing && event.keyCode!==229) {
              event.stopPropagation();
              close();
            }
          }} onSubmit={submit} onPaste={handlePaste} autoComplete="off" style={styles.feedbackModal}>
            <div style={styles.feedbackModalHeader}>
              <div>
                <div style={{ fontSize: 16, fontWeight: 950 }}>건의사항·버그 제보</div>
                <div style={{ fontSize: 11.5, color: "#8a8578", marginTop: 3 }}>화면 캡처 후 Ctrl+V로 바로 이미지를 붙여넣을 수 있습니다.</div>
              </div>
              <button type="button" aria-label="제보 창 닫기" style={styles.iconBtn} onClick={close}><X size={17} /></button>
            </div>
            <div style={{ display: "flex", gap: 6, marginBottom: 10 }}>
              {["버그 신고", "개선 건의", "기타 문의"].map(item => (
                <button key={item} type="button" onClick={() => setType(item)} style={{ ...styles.classChip, ...(type === item ? styles.classChipActive : {}) }}>{item}</button>
              ))}
            </div>
            <label style={styles.feedbackField}>
              <span>제목</span>
              <input autoFocus name="feedback_title_text" autoComplete="new-password" data-lpignore="true" value={title} onChange={event => setTitle(event.target.value)} maxLength={80} placeholder="예: 학생 시간표가 열리지 않습니다." style={styles.loginInput} />
            </label>
            <label style={styles.feedbackField}>
              <span>내용</span>
              <textarea name="feedback_body_text" autoComplete="new-password" data-lpignore="true" value={text} onChange={event => setText(event.target.value)} rows={7} maxLength={2000} placeholder="발생한 화면, 상황, 기대한 동작을 구체적으로 적어주세요." style={styles.textareaInput} />
            </label>
            <div tabIndex={0} style={{ border: "1px dashed #b9c9dd", borderRadius: 12, padding: 11, background: "#f7faff", outline: "none" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
                <div style={{ display: "grid", gap: 2 }}><b style={{ fontSize: 12.5 }}>화면 캡처 첨부</b><small style={{ color: "#748195" }}>Win+Shift+S → 이 창에서 Ctrl+V · 최대 5장</small></div>
                <input ref={imageInputRef} type="file" accept="image/*" multiple style={{ display: "none" }} onChange={event => { addImages(event.target.files); event.target.value = ""; }} />
                <button type="button" style={styles.secondaryBtn} onClick={() => imageInputRef.current?.click()}><Paperclip size={14}/> 이미지 선택</button>
              </div>
              {!!images.length && <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(105px,1fr))", gap: 7, marginTop: 9 }}>{images.map(item => <div key={item.id} style={{ position: "relative", border: "1px solid #d8e1ed", borderRadius: 9, overflow: "hidden", background: "#fff" }}><img src={item.preview} alt="첨부 미리보기" style={{ display: "block", width: "100%", height: 82, objectFit: "cover" }}/><button type="button" onClick={() => removeImage(item.id)} style={{ position: "absolute", top: 4, right: 4, width: 23, height: 23, display: "inline-flex", alignItems: "center", justifyContent: "center", border: 0, borderRadius: 999, color: "#fff", background: "rgba(25,31,42,.78)", cursor: "pointer" }}><X size={13}/></button></div>)}</div>}
            </div>
            <div style={styles.feedbackReporterInfo}>
              <span>{reporter?.role || "이용자"}</span>
              <strong>{reporter?.name || reporter?.id || "이름 미확인"}</strong>
              {reporter?.id && reporter?.role !== "관리자" && <small>{reporter.id}</small>}
            </div>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 13 }}>
              <button type="button" style={styles.secondaryBtn} onClick={close}>취소</button>
              <button type="submit" style={styles.primaryBtn} disabled={busy}>{busy ? <Loader2 size={14} className="spin" /> : <Send size={14} />} {busy ? "이미지 저장 중" : "접수하기"}</button>
            </div>
          </form>
        </div>
      )}
    </>
  );
}

function FeedbackAttachmentGallery({ attachments = [] }) {
  const [sources, setSources] = useState({});
  useEffect(() => {
    let cancelled = false;
    Promise.all((attachments || []).map(async (file, index) => {
      if (!String(file?.contentType || "").startsWith("image/")) return null;
      if (file.url) return [index, file.url];
      if (file.dataKey) {
        const stored = await readStorage(file.dataKey, null);
        return stored?.dataUrl ? [index, stored.dataUrl] : null;
      }
      return null;
    })).then(entries => { if (!cancelled) setSources(Object.fromEntries(entries.filter(Boolean))); });
    return () => { cancelled = true; };
  }, [attachments]);
  const images = (attachments || []).map((file, index) => ({ file, index, src: sources[index] || file.url || "" })).filter(item => String(item.file?.contentType || "").startsWith("image/") && item.src);
  if (!images.length) return attachments?.length ? <AttachmentLinks attachments={attachments}/> : null;
  return <div><div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(150px,1fr))", gap: 8, marginTop: 10 }}>{images.map(({ file, index, src }) => <a key={`${file.dataKey || file.path || index}`} href={src} target="_blank" rel="noreferrer" style={{ display: "block", border: "1px solid #dce3ed", borderRadius: 10, overflow: "hidden", background: "#f8fafc" }}><img src={src} alt={file.fileName || "첨부 화면"} style={{ width: "100%", height: 115, display: "block", objectFit: "cover" }}/><span style={{ display: "block", padding: "6px 8px", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", color: "#566579", fontSize: 10.5, fontWeight: 800 }}>{file.fileName || "화면 캡처"}</span></a>)}</div>{attachments.some(file => !String(file?.contentType || "").startsWith("image/")) && <AttachmentLinks attachments={attachments.filter(file => !String(file?.contentType || "").startsWith("image/"))}/>}</div>;
}

function FeedbackAdminPanel({ feedback, persist, showToast }) {
  const [statusFilter, setStatusFilter] = useState("전체");
  const [typeFilter, setTypeFilter] = useState("전체");
  const statuses = ["접수", "확인중", "처리완료"];
  const board = getUiMode() === "light-new";
  const statusOf = item => board ? item.status || "접수" : item.status;
  const matchingType = (feedback || []).filter(item => typeFilter === "전체" || item.type === typeFilter);
  const rows = matchingType
    .filter(item => statusFilter === "전체" || statusOf(item) === statusFilter)
    .slice()
    .sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || "")));

  const updateStatus = async (id, status) => {
    const updatedAt = new Date().toISOString();
    const ok = await persist({ feedback: list => list.map(item => item.id === id ? { ...item, status, updatedAt } : item) });
    if (ok) showToast(`처리 상태를 "${status}"로 변경했습니다.`, "success");
  };
  const remove = async id => {
    const target = (feedback || []).find(item => item.id === id);
    const ok = await persist({ feedback: list => list.filter(item => item.id !== id) });
    if (ok) {
      await Promise.all((target?.attachments || []).map(file => deleteClassroomAttachment(file.path || file.dataKey)).filter(Boolean));
      showToast("제보를 삭제했습니다.", "success");
    }
  };

  const count = status => (board ? matchingType : feedback || []).filter(item => status === "전체" || statusOf(item) === status).length;

  return (
    <div>
      <div style={styles.feedbackAdminSummary}>
        {["전체", ...statuses].map(status => (
          <button key={status} type="button" aria-pressed={statusFilter === status} onClick={() => setStatusFilter(status)} style={{ ...styles.feedbackSummaryCard, ...(statusFilter === status ? styles.feedbackSummaryCardActive : {}) }}>
            <span>{status}</span><strong>{count(status)}</strong>
          </button>
        ))}
      </div>
      <div style={{ display: "flex", gap: 6, marginBottom: 13, flexWrap: "wrap" }}>
        {["전체", "버그 신고", "개선 건의", "기타 문의"].map(type => (
          <button key={type} type="button" aria-pressed={typeFilter === type} onClick={() => setTypeFilter(type)} style={{ ...styles.classChip, ...(typeFilter === type ? styles.classChipActive : {}) }}>{type}</button>
        ))}
      </div>
      {!rows.length ? (
        <div style={styles.emptyBox}><MessageSquare size={24} color="#b5afa2" /><div style={{ marginTop: 8, fontWeight: 800 }}>접수된 내용이 없습니다.</div></div>
      ) : (
        <FeedbackColumns onMove={updateStatus} rows={rows} statuses={statuses} filter={statusFilter} enabled={board}>
          {item => {
            const reporterLabel = [item.reporter?.role, item.reporter?.name, item.reporter?.role === "관리자" ? null : item.reporter?.id].filter(Boolean).join(" · ");
            const contextLabel = [
              item.context?.grade ? `${item.context.grade}학년` : null,
              item.context?.semester === "sem2" ? "2학기" : item.context?.semester === "sem1" ? "1학기" : null,
              item.context?.section,
              item.context?.tab,
            ].filter(Boolean).join(" / ");
            return (
              <article key={item.id} style={styles.feedbackAdminCard}>
                <div style={styles.feedbackAdminCardHeader}>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                      <span style={{ ...styles.feedbackTypeBadge, ...(item.type === "버그 신고" ? styles.feedbackTypeBug : item.type === "개선 건의" ? styles.feedbackTypeIdea : {}) }}>{item.type}</span>
                      <span style={styles.feedbackStatusBadge}>{item.status || "접수"}</span>
                    </div>
                    <div style={{ fontSize: 14, fontWeight: 950, marginTop: 7 }}>{item.title}</div>
                  </div>
                  <button type="button" style={styles.iconBtn} aria-label="제보 삭제" onClick={() => remove(item.id)}><Trash2 size={14} /></button>
                </div>
                <div style={{ whiteSpace: "pre-wrap", fontSize: 12.5, lineHeight: 1.65, color: "#4f493f", marginTop: 8 }}>{item.text}</div>
                <FeedbackAttachmentGallery attachments={item.attachments || []} />
                <div style={styles.feedbackAdminMeta}>
                  <span>{reporterLabel || "작성자 미상"}</span>
                  {contextLabel && <span>{contextLabel}</span>}
                  <span>{item.createdAt ? new Date(item.createdAt).toLocaleString("ko-KR") : ""}</span>
                </div>
                <div style={{ display: "flex", gap: 6, marginTop: 10, flexWrap: "wrap" }}>
                  {statuses.map(status => (
                    <button key={status} type="button" aria-pressed={statusOf(item) === status} onClick={() => updateStatus(item.id, status)} style={{ ...styles.classChip, ...(statusOf(item) === status ? styles.classChipActive : {}) }}>{status}</button>
                  ))}
                </div>
              </article>
            );
          }}
        </FeedbackColumns>
      )}
    </div>
  );
}


function staffNoticeAudience(notice, account) {
  if (!notice || !account) return false;
  if (notice.targetType === "all") return true;
  const token = `${account.accountType || "teacher"}:${account.id}`;
  const targets = (notice.targetIds || []).map(String);
  return targets.includes(token) || targets.includes(String(account.id));
}

function siteAnnouncementAudience(item, viewer){
  if(!item||!viewer||item.enabled===false)return false;
  if(item.audience==="all"||!item.audience)return true;
  const staffRoles=["admin","teacher","department","monitor"];
  if(item.audience==="staff")return staffRoles.includes(viewer.role);
  if(item.audience==="student")return viewer.role==="student";
  return false;
}
function announcementDismissKey(viewer){return `kd_site_announcement_dismissed_${viewer?.role||"user"}_${viewer?.id||viewer?.name||"anonymous"}`}
function SiteAnnouncementModal({ announcements = [], viewer }) {
  const key = announcementDismissKey(viewer);
  const [dismissed, setDismissed] = useState(() => {
    try { return new Set(JSON.parse(localStorage.getItem(key) || "[]")); } catch { return new Set(); }
  });
  if (!viewer) return null;
  const active = announcements.filter(item => siteAnnouncementAudience(item, viewer) && !dismissed.has(item.id))
    .sort((a,b) => String(b.createdAt || "").localeCompare(String(a.createdAt || "")));
  const never = id => {
    const next = new Set(dismissed);
    next.add(id);
    try { localStorage.setItem(key, JSON.stringify([...next])); } catch { /* 이번 접속에서만 숨김 */ }
    setDismissed(next);
  };
  return active.map((item, order) => <SchoolNotice key={item.id} item={item} order={order} never={() => never(item.id)} />);
}

function AdminSiteAnnouncementPanel({announcements=[],persist,showToast}){
  const [title,setTitle]=useState("");const [body,setBody]=useState("");const [audience,setAudience]=useState("all");const [busy,setBusy]=useState(false);
  const submit=async()=>{if(!title.trim()||!body.trim()){showToast("제목과 내용을 입력해주세요.","error");return}setBusy(true);const entry={id:`SITE_${Date.now()}_${Math.random().toString(36).slice(2,7)}`,title:title.trim(),body:body.trim(),audience,enabled:true,createdAt:new Date().toISOString()};const ok=await persist({siteAnnouncements:list=>[entry,...list]});setBusy(false);if(ok){setTitle("");setBody("");showToast("전체 공지 팝업을 등록했습니다.","success")}};
  const toggle=async item=>persist({siteAnnouncements:list=>list.map(value=>value.id===item.id?{...value,enabled:item.enabled===false}:value)});
  const remove=async id=>{if(!window.confirm("이 공지를 삭제할까요?"))return;await persist({siteAnnouncements:list=>list.filter(item=>item.id!==id)})};
  return <div style={{display:"grid",gap:14}}><section style={styles.card}><div style={{fontSize:16,fontWeight:950}}>전체 이용자 공지 팝업</div><div style={{marginTop:4,color:"#81796d",fontSize:11,lineHeight:1.5}}>현재 계정뿐 아니라 앞으로 새로 가입하는 이용자에게도 표시됩니다. 이용자는 공지별로 ‘다시 보지 않음’을 선택할 수 있습니다.</div><div style={{display:"grid",gridTemplateColumns:"150px minmax(0,1fr)",gap:8,marginTop:12}}><select aria-label="표시 대상" value={audience} onChange={e=>setAudience(e.target.value)} style={styles.loginInput}><option value="all">전체 이용자</option><option value="staff">교직원</option><option value="student">학생</option></select><input value={title} onChange={e=>setTitle(e.target.value)} placeholder="공지 제목" style={styles.loginInput}/></div><textarea value={body} onChange={e=>setBody(e.target.value)} rows={5} placeholder="자동으로 보여줄 안내 내용을 입력하세요." style={{...styles.textareaInput,marginTop:8}}/><button type="button" disabled={busy} onClick={submit} style={{...styles.primaryBtn,marginTop:9}}>{busy?<Loader2 className="spin" size={14}/>:<BellRing size={14}/>} 팝업 공지 등록</button></section>
    {getUiMode() === "light-new" && <PopupDraftPreview audience={audience} title={title} body={body} />}
    <section style={styles.card}><div style={{fontSize:14,fontWeight:950,marginBottom:9}}>등록된 팝업 공지</div>{!announcements.length?<div style={styles.materialEmpty}>등록된 공지가 없습니다.</div>:<div style={{display:"grid",gap:8}}>{announcements.map(item=><article key={item.id} style={{display:"grid",gridTemplateColumns:"1fr auto",gap:10,padding:12,border:"1px solid #dce3ec",borderRadius:12,background:item.enabled===false?"#f5f5f5":"#fff"}}><div><div style={{display:"flex",gap:6,alignItems:"center",flexWrap:"wrap"}}><span style={styles.staffNoticeAudienceBadge}>{item.audience==="staff"?"교직원":item.audience==="student"?"학생":"전체"}</span><b>{item.title}</b>{item.enabled===false&&<span style={{fontSize:9,color:"#8a8f98"}}>비활성</span>}</div><p style={{margin:"6px 0 0",fontSize:11.5,lineHeight:1.5,color:"#5f6570",whiteSpace:"pre-wrap"}}>{item.body}</p></div><div style={{display:"flex",gap:5,alignItems:"start"}}><button type="button" style={styles.iconTextBtn} onClick={()=>toggle(item)}>{item.enabled===false?"활성화":"숨김"}</button><button type="button" style={styles.iconBtn} onClick={()=>remove(item.id)}><Trash2 size={14}/></button></div></article>)}</div>}</section></div>;
}

function AdminStaffNoticePanel({ accounts, notices, persist, showToast }) {
  const staff = [
    ...(accounts.teacher || []).map(item => ({ ...item, accountType: "teacher", displayRole: "선생님" })),
    ...(accounts.departments || []).map(item => ({ ...item, accountType: "department", displayRole: "부서" })),
  ].sort((a, b) => String(a.name || a.id).localeCompare(String(b.name || b.id), "ko"));
  const [targetType, setTargetType] = useState("all");
  const [targetId, setTargetId] = useState("");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    if (!title.trim() && !body.trim()) { showToast("제목 또는 내용을 입력해주세요.", "error"); return; }
    if (targetType === "individual" && !targetId) { showToast("공지 대상 교직원을 선택해주세요.", "error"); return; }
    setBusy(true);
    const selected = staff.find(item => `${item.accountType}:${item.id}` === String(targetId));
    const entry = {
      id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      targetType,
      targetIds: targetType === "all" ? [] : [targetId],
      targetLabel: targetType === "all" ? "전체 교직원" : `${selected?.name || selected?.id || targetId} 개인`,
      title: title.trim() || "관리자 공지",
      body: body.trim(),
      dueDate: dueDate || null,
      createdAt: new Date().toISOString(),
      readBy: [],
    };
    const ok = await persist({ staffNotices: list => [entry, ...list] });
    setBusy(false);
    if (ok) { setTitle(""); setBody(""); setDueDate(""); showToast("교직원 공지를 등록했습니다.", "success"); }
  };
  const remove = async id => {
    const ok = await persist({ staffNotices: list => list.filter(item => item.id !== id) });
    if (ok) showToast("공지를 삭제했습니다.", "success");
  };
  return <div style={{ display: "grid", gap: 14 }}>
    <section style={styles.staffNoticeComposer}>
      <div style={{ display: "flex", gap: 12, alignItems: "flex-start", justifyContent: "space-between", flexWrap: "wrap" }}>
        <div><div style={{ fontSize: 16, fontWeight: 950 }}>교직원 공지 보내기</div><div style={{ marginTop: 4, color: "#81796d", fontSize: 11 }}>전체 선생님 또는 특정 선생님·부서 계정에 개인 공지를 보냅니다.</div></div>
        <Megaphone size={22} color="#546a9a" />
      </div>
      <div style={{ display: "flex", gap: 6, marginTop: 14, flexWrap: "wrap" }}>
        <button type="button" onClick={() => setTargetType("all")} style={{ ...styles.classChip, ...(targetType === "all" ? styles.classChipActive : {}) }}>전체 공지</button>
        <button type="button" onClick={() => setTargetType("individual")} style={{ ...styles.classChip, ...(targetType === "individual" ? styles.classChipActive : {}) }}>개인 공지</button>
      </div>
      {targetType === "individual" && <select value={targetId} onChange={event => setTargetId(event.target.value)} style={{ ...styles.loginInput, marginTop: 10 }}><option value="">— 대상 선택 —</option>{staff.map(item => <option key={`${item.accountType}-${item.id}`} value={`${item.accountType}:${item.id}`}>{item.name || item.id} · {item.displayRole}</option>)}</select>}
      <input value={title} onChange={event => setTitle(event.target.value)} placeholder="공지 제목" style={{ ...styles.loginInput, marginTop: 10 }} />
      <textarea value={body} onChange={event => setBody(event.target.value)} rows={5} placeholder="공지 내용을 입력하세요." style={styles.textareaInput} />
      <label style={{ display: "grid", gap: 5, marginTop: 10, maxWidth: 230, fontSize: 11, fontWeight: 850, color: "#6d665c" }}>
        마감일자 <span style={{ fontSize: 13, fontWeight: 650, color: "#999184" }}>선택 · 마감 3일 전부터 개인 알림 표시</span>
        <input type="date" value={dueDate} onChange={event => setDueDate(event.target.value)} style={{ ...styles.loginInput, marginTop: 0 }} />
      </label>
      <button type="button" disabled={busy} onClick={submit} style={{ ...styles.primaryBtn, marginTop: 10 }}>{busy ? <Loader2 className="spin" size={14} /> : <Send size={14} />} 공지 보내기</button>
    </section>
    <section style={styles.card}>
      <div style={{ fontSize: 14, fontWeight: 950, marginBottom: 10 }}>등록한 교직원 공지</div>
      {!(notices || []).length ? <div style={styles.materialEmpty}>등록된 교직원 공지가 없습니다.</div> : <div style={{ display: "grid", gap: 8 }}>{(notices || []).map(item => <article key={item.id} style={styles.staffNoticeManageCard}><div style={{ display: "flex", justifyContent: "space-between", gap: 10 }}><div><div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}><span style={styles.staffNoticeAudienceBadge}>{item.targetLabel || (item.targetType === "all" ? "전체 교직원" : "개인")}</span><b>{item.title}</b></div><div style={{ marginTop: 6, fontSize: 11.5, color: "#625b50", whiteSpace: "pre-wrap" }}>{item.body || "내용 없음"}</div><div style={{ marginTop: 7, fontSize: 9.8, color: "#9a9386" }}>{item.createdAt ? new Date(item.createdAt).toLocaleString("ko-KR") : ""}{getUiMode() !== "light-new" && <> · 읽음 {(item.readBy || []).length}명</>}{item.dueDate ? ` · 마감 ${item.dueDate}` : ""}</div>
        {getUiMode() === "light-new" && <StaffReadProgress item={item} staff={staff} audience={staffNoticeAudience} />}
      </div><button type="button" aria-label="교직원 공지 삭제" onClick={() => remove(item.id)} style={styles.iconBtn}><Trash2 size={14} /></button></div></article>)}</div>}
    </section>
  </div>;
}
function deadlineAlertMeta(dateStr) {
  if (!dateStr) return null;
  const due = new Date(`${dateStr}T23:59:59`);
  if (Number.isNaN(due.getTime())) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const dueDay = new Date(due);
  dueDay.setHours(0, 0, 0, 0);
  const days = Math.round((dueDay - today) / 86400000);
  const label = days === 0 ? "오늘 마감" : days === 1 ? "내일 마감" : days > 1 ? `D-${days}` : `마감 ${Math.abs(days)}일 지남`;
  return { days, label, dueSoon: days >= 0 && days <= 3, overdue: days < 0 };
}
function noticeIdentity(item, fallback = "") {
  return String(item?.id || `${item?.title || ""}|${item?.text || item?.body || ""}|${item?.dueDate || ""}|${fallback}`);
}
function alertPreview(item) {
  return String(item?.text || item?.body || "").trim().slice(0, 120) || "내용 없음";
}
function TeacherPersonalAlertDock({ account, notices, announcements, persist, showToast, offsetTop = 210 }) {
  const [open, setOpen] = useState(false);
  const relevantAdmin = (notices || []).filter(item => staffNoticeAudience(item, account));
  const readKey = `${account?.accountType || "teacher"}:${account?.id}`;
  const authoredDue = [];
  Object.entries(announcements || {}).forEach(([noticeScope, targetMap]) => {
    Object.entries(targetMap || {}).forEach(([targetKey, rawList]) => {
      asNoticeArray(rawList).forEach(item => {
        const due = deadlineAlertMeta(item.dueDate);
        if (noticeAuthoredBy(item, account) && due?.dueSoon) authoredDue.push({ ...item, _scope: noticeScope, _targetKey: targetKey, _due: due });
      });
    });
  });
  const alertMap = new Map();
  relevantAdmin.forEach(item => {
    const unread = !(item.readBy || []).includes(readKey);
    const due = deadlineAlertMeta(item.dueDate);
    if (!unread && !due?.dueSoon) return;
    alertMap.set(`admin:${noticeIdentity(item)}`, { kind: "admin", item, unread, due: due?.dueSoon ? due : null });
  });
  authoredDue.forEach(item => alertMap.set(`own:${noticeIdentity(item, item._targetKey)}`, { kind: "own", item, unread: false, due: item._due }));
  const alerts = Array.from(alertMap.values()).sort((a, b) => ((a.due?.days ?? 99) - (b.due?.days ?? 99)) || Number(b.unread) - Number(a.unread));
  if (!alerts.length) return null;
  const unreadAdminCount = alerts.filter(alert => alert.kind === "admin" && alert.unread).length;
  const markOne = async id => {
    await persist({ staffNotices: list => list.map(item => item.id === id ? { ...item, readBy: Array.from(new Set([...(item.readBy || []), readKey])) } : item) });
  };
  const markAll = async () => {
    const unreadIds = new Set(relevantAdmin.filter(item => !(item.readBy || []).includes(readKey)).map(item => item.id));
    const ok = await persist({ staffNotices: list => list.map(item => unreadIds.has(item.id) ? { ...item, readBy: Array.from(new Set([...(item.readBy || []), readKey])) } : item) });
    if (ok) showToast("관리자 공지를 모두 읽음 처리했습니다.", "success");
  };
  if (getUiMode() === "light-new") return <PersonalAlerts alerts={alerts} markOne={markOne} markAll={markAll} preview={alertPreview} />;
  return <div className="staff-notice-dock no-print" style={{ ...styles.staffNoticeDock, top: offsetTop }}>
    <button type="button" onClick={() => setOpen(value => !value)} style={{ ...styles.staffNoticeDockButton, ...styles.personalAlertDockButton }}>
      <BellRing size={17} /><span>개인 알림</span><strong style={styles.staffNoticeCount}>{alerts.length}</strong>
    </button>
    {open && <div style={styles.staffNoticePopup}>
      <div style={styles.staffNoticePopupHeader}>
        <div><b>개인 알림</b><div style={{ fontSize: 10, color: "#8b8390", marginTop: 2 }}>미확인 공지와 마감 임박 알림</div></div>
        {unreadAdminCount > 0 && <button type="button" onClick={markAll} style={styles.iconTextBtn}><CheckCheck size={13} /> 관리자 공지 모두 읽음</button>}
      </div>
      <div style={{ display: "grid", gap: 8, maxHeight: 390, overflowY: "auto" }}>
        {alerts.map((alert, index) => {
          const item = alert.item;
          const title = item.title || (alert.kind === "own" ? "내가 게시한 공지" : "관리자 공지");
          return <article key={`${alert.kind}-${noticeIdentity(item)}-${index}`} style={{ ...styles.personalAlertItem, ...(alert.unread ? styles.personalAlertItemUnread : {}) }}>
            <div style={{ display: "flex", alignItems: "center", gap: 5, flexWrap: "wrap" }}>
              <span style={{ ...styles.personalAlertType, ...(alert.kind === "own" ? styles.personalAlertTypeOwn : styles.personalAlertTypeAdmin) }}>{alert.kind === "own" ? "내 공지" : "관리자"}</span>
              {alert.unread && <span style={styles.staffNoticeNew}>NEW</span>}
              {alert.due && <span style={styles.personalAlertDue}><Calendar size={10} /> {alert.due.label}</span>}
            </div>
            <div style={{ marginTop: 7, fontSize: 11.5, fontWeight: 900, color: "#302d35" }}>{title}</div>
            <div style={{ marginTop: 4, color: "#65606a", fontSize: 10.5, lineHeight: 1.45, whiteSpace: "pre-wrap" }}>{alertPreview(item)}</div>
            {alert.kind === "admin" && alert.unread && <button type="button" onClick={() => markOne(item.id)} style={styles.personalAlertAction}><Check size={11} /> 읽음 처리</button>}
          </article>;
        })}
      </div>
    </div>}
  </div>;
}
function StudentPersonalAlertDock({ sid, result, offsetTop = 88 }) {
  const [open, setOpen] = useState(false);
  const [readIds, setReadIds] = useState(() => getReadIds(sid));
  useEffect(() => {
    setReadIds(getReadIds(sid));
    const refresh = event => { if (!event?.detail?.sid || String(event.detail.sid) === String(sid)) setReadIds(getReadIds(sid)); };
    window.addEventListener("kd-notice-read", refresh);
    return () => window.removeEventListener("kd-notice-read", refresh);
  }, [sid]);
  if (!result) return null;
  const subjectNotices = result.notices || [];
  const allNotices = [...subjectNotices, ...(result.homeroomNotices || [])];
  const alertMap = new Map();
  subjectNotices.forEach(item => {
    if (!item.id || readIds.has(item.id)) return;
    alertMap.set(noticeIdentity(item), { item, unread: true, due: deadlineAlertMeta(item.dueDate), source: item.subject ? `${item.subject} 공지` : "과목 공지" });
  });
  allNotices.forEach(item => {
    const due = deadlineAlertMeta(item.dueDate);
    if (!due?.dueSoon) return;
    const key = noticeIdentity(item);
    const previous = alertMap.get(key);
    alertMap.set(key, { item, unread: previous?.unread || false, due, source: previous?.source || (item.subject ? `${item.subject} 공지` : item.origin === "personal" ? "개인 공지" : "학급 공지") });
  });
  const alerts = Array.from(alertMap.values()).sort((a, b) => ((a.due?.days ?? 99) - (b.due?.days ?? 99)) || Number(b.unread) - Number(a.unread));
  if (!alerts.length) return null;
  const markOne = id => { markRead(sid, [id]); setReadIds(getReadIds(sid)); };
  if (getUiMode() === "light-new") return <PersonalAlerts alerts={alerts} markOne={markOne} preview={alertPreview} />;
  return <div className="staff-notice-dock no-print" style={{ ...styles.staffNoticeDock, top: offsetTop }}>
    <button type="button" onClick={() => setOpen(value => !value)} style={{ ...styles.staffNoticeDockButton, ...styles.studentAlertDockButton }}>
      <BellRing size={17} /><span>개인 알림</span><strong style={styles.staffNoticeCount}>{alerts.length}</strong>
    </button>
    {open && <div style={styles.staffNoticePopup}>
      <div style={styles.staffNoticePopupHeader}><div><b>개인 알림</b><div style={{ fontSize: 10, color: "#8b8390", marginTop: 2 }}>수강 과목 미확인 공지와 마감 임박 일정</div></div></div>
      <div style={{ display: "grid", gap: 8, maxHeight: 390, overflowY: "auto" }}>
        {alerts.map((alert, index) => <article key={`${noticeIdentity(alert.item)}-${index}`} style={{ ...styles.personalAlertItem, ...(alert.unread ? styles.personalAlertItemUnread : {}) }}>
          <div style={{ display: "flex", alignItems: "center", gap: 5, flexWrap: "wrap" }}>
            <span style={{ ...styles.personalAlertType, ...styles.personalAlertTypeStudent }}>{alert.source}</span>
            {alert.unread && <span style={styles.staffNoticeNew}>NEW</span>}
            {alert.due && <span style={styles.personalAlertDue}><Calendar size={10} /> {alert.due.label}</span>}
          </div>
          <div style={{ marginTop: 7, fontSize: 11.5, fontWeight: 900, color: "#302d35" }}>{alert.item.title || alert.item.category || "공지사항"}</div>
          <div style={{ marginTop: 4, color: "#65606a", fontSize: 10.5, lineHeight: 1.45, whiteSpace: "pre-wrap" }}>{alertPreview(alert.item)}</div>
          {alert.unread && <button type="button" onClick={() => markOne(alert.item.id)} style={styles.personalAlertAction}><Check size={11} /> 읽음 처리</button>}
        </article>)}
      </div>
    </div>}
  </div>;
}

/* ============ ADMIN ============ */
// 방향키로 위치만 이동한다. Enter/Space를 눌러야 입력 중인 화면이 바뀐다.
function focusStep(event) {
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  const tabs = Array.from(event.currentTarget.querySelectorAll("button:not(:disabled)"));
  const i = tabs.indexOf(event.target);
  if (i < 0) return;
  const target = { Home:0, End:tabs.length-1, ArrowLeft:(i+tabs.length-1)%tabs.length, ArrowRight:(i+1)%tabs.length }[event.key];
  if (target == null) return;
  event.preventDefault();
  tabs[target].focus();
}
const FLOW_NOTES = { roster: "출석부 엑셀 업로드", timetable: "PDF·한글·엑셀 업로드", abbrev: "약어 → 과목 연결", verify: "누락·충돌 확인" };
const ADMIN_TABS = [
  ["overview", <Database size={14} />, "현황"],
  ["roster", <FileSpreadsheet size={14} />, "이동수업 명단"],
  ["timetable", <FileText size={14} />, "학급 시간표"],
  ["abbrev", <Settings size={14} />, "약어 매핑"],
  ["notices", <ClipboardList size={14} />, "공지 현황"],
  ["verify", <Check size={14} />, "검증"],
];
// 처리할 항목과 운영 중인 항목을 분리한다. 조회 중인 자료는 미등록으로 세지 않는다.
function AdminHome({ db = {}, gdb, grade, semester, roster = {}, timetables = {}, accounts = {}, onOpen }) {
  const nameStats = useMemo(() => gradeNameSummary(db.teacherGradeWorkspaces, grade, semester, db.roster, gdb?.semesterData),
    [db.teacherGradeWorkspaces, grade, semester, db.roster, gdb?.semesterData]);
  const semLabel = semester === "sem1" ? "1학기" : "2학기";
  const classes = Array.from(new Set(Object.values(roster || {}).map(info => String(info?.class || "")).filter(Boolean)));
  const ttClasses = Object.keys(timetables || {}).filter(key => timetables[key] && Object.keys(timetables[key] || {}).length);
  const linked = classes.filter(no => ttClasses.includes(no) || ttClasses.includes(Number(no)) || ttClasses.some(key => String(key).replace(/\D/g, "") === no)).length;
  const semKey = `${grade}-${semester === "sem1" ? 1 : 2}`;
  const entryYear = entryYearForGrade(gdb?.cohortSettings, grade);
  const gradeStudents = Object.keys(cohortRecord(gdb?.semesterData, entryYear, semKey)?.students || {}).length;
  const gradeCountLabel = !gdb ? "확인 중" : gradeStudents ? `${gradeStudents}명` : "없음";
  const cases = (gdb?.admissionCases || []).length;
  const pending = (accounts?.teacherPending || []).length;
  const teachers = (accounts?.teacher || accounts?.teachers || []).length;
  const openFeedback = (db.feedback || []).filter(item => !item.status || item.status === "접수").length;
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const nextEvent = (db.academicCalendar?.events || []).map(event => { const d = Math.round((new Date(`${event.date}T00:00:00`) - today) / 86400000); const dEnd = event.endDate ? Math.round((new Date(`${event.endDate}T00:00:00`) - today) / 86400000) : d; return { ...event, ongoing: d < 0 && dEnd >= 0, d: d < 0 && dEnd >= 0 ? 0 : d }; }).filter(event => event.d >= 0).sort((a, b) => a.d - b.d)[0];
  const rows = [
    { key:"timetable", icon:ClipboardList, title:"시간표 연결", value:classes.length ? `${linked} / ${classes.length}개 반` : "명단 없음",
      issue: !classes.length ? "학생 명단 미등록" : linked < classes.length ? `시간표 미연결 ${classes.length-linked}개 반` : "",
      hint:`${grade}학년 ${semLabel}`, action:classes.length ? "시간표 확인" : "명단 확인" },
    { key:"grades", icon:FileSpreadsheet, title:"학기 성적", value:gradeCountLabel,
      issue:gdb && !gradeStudents && "학기 성적 미등록", hint:`${entryYear}년 입학생 · ${grade}학년 ${semLabel}`, action:"성적 등록" },
    { key:"admissionCases", icon:GraduationCap, title:"광덕고 대입 사례", value:gdb ? `${cases.toLocaleString()}건` : "확인 중",
      issue:gdb && !cases && "광덕고 대입 사례 미등록", hint:"광덕고 대입 결과에 표시할 자료", action:"사례 등록" },
    { key:"academicCalendar", icon:Calendar, title:nextEvent?.label || nextEvent?.title || "학사일정", value:!nextEvent ? "없음" : nextEvent.ongoing ? "진행 중" : nextEvent.d === 0 ? "오늘" : `D-${nextEvent.d}`,
      issue:!nextEvent && (db.academicCalendar?.events?.length ? "예정된 학사일정 없음" : "학사일정 미등록"), hint:"정기시험 · 수능 · 방학 일정", action:"일정 등록" },
    { key:"accounts", icon:Lock, title:"승인 대기", value:`${pending}명`, issue:pending > 0 && `승인 대기 ${pending}명`, hint:`교직원 계정 ${teachers}명`, action:"계정 검토" },
    { key:"feedback", icon:Bug, title:"미처리 건의", value:`${openFeedback}건`, issue:openFeedback > 0 && `미처리 건의 ${openFeedback}건`, hint:`전체 건의·버그 ${(db.feedback || []).length}건`, action:"건의 확인" },
  ];
  const todos = rows.filter(row => row.issue);
  const running = rows.filter(row => !row.issue);
  const shortcuts = [
    ["staffNotices", "교직원 공지", (db.staffNotices || []).length + "건"],
    ["siteAnnouncements", "전체 공지 팝업", (db.siteAnnouncements || []).length + "건"],
    ["classGrades", "반별 성적", "조회"],
  ];
  return <div className="kd-admin-desk">
    <section aria-label="오늘 확인할 일">
      <h2>확인할 일 <strong>{todos.length}건</strong><small>{grade}학년 {semLabel}</small></h2>
      {todos.map(({key, icon:Icon, issue, hint, action}) =>
        <button className="kd-action-row" key={key} type="button" data-kdn-bare onClick={()=>onOpen(key)}>
          <Icon size={21} aria-hidden="true"/><span><b>{issue}</b><small>{hint}</small></span>
          <strong>{action}<ArrowRight size={15} aria-hidden="true"/></strong>
        </button>)}
      {!todos.length && <p role="status">{gdb ? "지금 확인할 일이 없습니다." : "성적과 대입 사례 확인 중"}</p>}
      {!!nameStats.length && <details className="kd-name-audit">
        <summary>성적 산출 · 이름 연결 점검 <small>{grade}학년 {semLabel} 공동본 {nameStats.length}과목</small></summary>
        <table aria-label="과목별 이름 연결 현황">
          <thead><tr><th scope="col">과목</th><th scope="col">대상</th><th scope="col">연결</th><th scope="col">미연결</th></tr></thead>
          <tbody>{nameStats.map(({subject,total,missing}, i) =>
            <tr key={i}><th scope="row">{subject}</th><td>{total}명</td><td>{total - missing}명</td>
              <td data-missing={!!missing}>{missing}명</td></tr>)}</tbody>
        </table>
      </details>}
    </section>
    <div>
      <section aria-label="운영 현황"><h2>운영 현황</h2>
        {running.map(row=><button key={row.key} type="button" data-kdn-bare onClick={()=>onOpen(row.key)}><span>{row.title}</span><b>{row.value}</b></button>)}
        <button type="button" data-kdn-bare onClick={()=>onOpen("accounts")}><span>교직원 계정</span><b>{teachers}명</b></button>
      </section>
      <section aria-label="관리 바로가기"><h2>바로가기</h2>
        {shortcuts.map(([key,title,value])=><button key={key} type="button" data-kdn-bare onClick={()=>onOpen(key)}><span>{title}</span><b>{value} <ArrowRight size={14} aria-hidden="true"/></b></button>)}
      </section>
    </div>
  </div>;
}
function AdminConsole(props) {
  const { staffGuard } = props;
  const [section, setSection] = useState(() => (isNewUi() ? "home" : "timetable"));
  const { openRequest = "", onOpened } = props;
  useEffect(() => { if (openRequest) { setSection(openRequest); onOpened?.(); } }, [openRequest]); // eslint-disable-line react-hooks/exhaustive-deps
  const setSub = next => {
    if (next !== section && !mayLeaveStaff(staffGuard)) return;
    setSection(next);
  };
  const sub = section === "admissionCases" ? "grades" : section;
  return (
    <div className="kdr-page" style={styles.body}>
      <h1 className="kdr-hide-wide" style={styles.h1}>통합 관리자</h1>
      <p className="kdr-hide-wide" style={styles.pMuted}>시간표·성적 데이터와 계정·접근 권한을 한 곳에서 관리합니다.</p>
      <div className="admin-scope-sticky" style={styles.adminScopePanel}>
        <div style={styles.adminScopeIdentity}><Calendar size={16} /><div><b style={{ display: "block", fontSize: 11 }}>{isNewUi() && <ToolMark tool={`admin-${sub}`}/>}{isNewUi() ? ({home:"관리 홈",timetable:"시간표 관리",grades:"성적 데이터",classGrades:"반별 성적",accounts:"계정 관리",staffNotices:"교직원 공지",academicCalendar:"학사일정",siteAnnouncements:"전체 공지 팝업",susiNaviBeta:"수시NAVI Beta",feedback:"건의·버그",backup:"백업·복원"})[sub] || "관리 범위" : "관리 범위"}</b>{!isNewUi() && <span style={{ display: "block", marginTop: 2, fontSize: 9.5, color: "#8a8578" }}>관리자 메뉴 공통 학년·학기</span>}</div></div>
        <ScopeGroup label="학년">{GRADES.map(g => <ScopeBtn key={g} active={props.grade === g} disabled={DISABLED_GRADES.includes(g)} onClick={() => { if (g !== props.grade && mayLeaveStaff(staffGuard)) props.setGrade(g); }}>{g}학년{DISABLED_GRADES.includes(g) ? " (준비중)" : ""}</ScopeBtn>)}</ScopeGroup>
        <SemesterScope semester={props.semester} setSemester={next => { if (next !== props.semester && mayLeaveStaff(staffGuard)) props.setSemester(next); }} />
        <div style={styles.adminScopeCaption}><span>현재</span><strong>{props.grade}학년 · {props.semester === "sem1" ? "1학기" : "2학기"}</strong></div>
      </div>
      {isNewUi() && <WorkRail label="관리자 메뉴" compact={getUiMode() === "light-new"} groups={[
        { label: "", items: [{ key: "home", label: "관리 홈", icon: <HomeIcon size={18} />, active: sub === "home", onClick: () => setSub("home") }] },
        { label: "데이터", items: [
          { key: "timetable", label: "시간표 관리", icon: <ClipboardList size={18} />, active: sub === "timetable", onClick: () => setSub("timetable") },
          { key: "grades", label: "성적 데이터", icon: <FileSpreadsheet size={18} />, active: sub === "grades", onClick: () => setSub("grades") },
          { key: "classGrades", label: "반별 성적", icon: <BarChart3 size={18} />, active: sub === "classGrades", onClick: () => setSub("classGrades") },
        ] },
        { label: "사람·권한", items: [{ key: "accounts", label: "계정 관리", icon: <Lock size={18} />, active: sub === "accounts", onClick: () => setSub("accounts") }] },
        { label: "소통·설정", items: [
          { key: "staffNotices", label: "교직원 공지", icon: <Megaphone size={18} />, active: sub === "staffNotices", onClick: () => setSub("staffNotices") },
          { key: "academicCalendar", label: "학사일정", icon: <Calendar size={18} />, active: sub === "academicCalendar", onClick: () => setSub("academicCalendar") },
          { key: "siteAnnouncements", label: "전체 공지 팝업", icon: <BellRing size={18} />, active: sub === "siteAnnouncements", onClick: () => setSub("siteAnnouncements") },
          { key: "susiNaviBeta", label: "수시NAVI Beta", icon: <BookOpen size={18} />, active: sub === "susiNaviBeta", onClick: () => setSub("susiNaviBeta") },
          { key: "feedback", label: "건의·버그", icon: <Bug size={18} />, active: sub === "feedback", onClick: () => setSub("feedback") },
          { key: "backup", label: "백업·복원", icon: <Archive size={18} />, active: sub === "backup", onClick: () => setSub("backup") },
        ] },
      ]} />}
      <div className="kdn-admin-layout">
      <div className="kdn-admin-nav" style={styles.adminTabs}>
        {isNewUi() && <button onClick={() => setSub("home")} style={{ ...styles.adminTabBtn, ...(sub === "home" ? styles.adminTabBtnActive : {}) }}><LayoutGrid size={14} /> 관리 홈</button>}
        <button onClick={() => setSub("timetable")} style={{ ...styles.adminTabBtn, ...(sub === "timetable" ? styles.adminTabBtnActive : {}) }}><ClipboardList size={14} /> 시간표 관리</button>
        <button onClick={() => setSub("grades")} style={{ ...styles.adminTabBtn, ...(sub === "grades" ? styles.adminTabBtnActive : {}) }}><FileSpreadsheet size={14} /> 성적 데이터</button>
        <button onClick={() => setSub("classGrades")} style={{ ...styles.adminTabBtn, ...(sub === "classGrades" ? styles.adminTabBtnActive : {}) }}><BarChart3 size={14} /> 반별 성적</button>
        <button onClick={() => setSub("accounts")} style={{ ...styles.adminTabBtn, ...(sub === "accounts" ? styles.adminTabBtnActive : {}) }}><Lock size={14} /> 계정 관리</button>
        <button onClick={() => setSub("staffNotices")} style={{ ...styles.adminTabBtn, ...(sub === "staffNotices" ? styles.adminTabBtnActive : {}) }}><Megaphone size={14} /> 교직원 공지</button>
        <button onClick={() => setSub("academicCalendar")} style={{ ...styles.adminTabBtn, ...(sub === "academicCalendar" ? styles.adminTabBtnActive : {}) }}><Calendar size={14} /> 학사일정</button>
        <button onClick={() => setSub("siteAnnouncements")} style={{ ...styles.adminTabBtn, ...(sub === "siteAnnouncements" ? styles.adminTabBtnActive : {}) }}><BellRing size={14} /> 전체 공지 팝업</button>
        <button onClick={() => setSub("susiNaviBeta")} style={{ ...styles.adminTabBtn, ...(sub === "susiNaviBeta" ? styles.adminTabBtnActive : {}) }}><BookOpen size={14} /> 수시NAVI Beta</button>
        <button onClick={() => setSub("feedback")} style={{ ...styles.adminTabBtn, ...(sub === "feedback" ? styles.adminTabBtnActive : {}) }}><Bug size={14} /> 건의·버그</button>
        <button onClick={() => setSub("backup")} style={{ ...styles.adminTabBtn, ...(sub === "backup" ? styles.adminTabBtnActive : {}) }}><Archive size={14} /> 백업·복원</button>
      </div>
      <div className="kdn-admin-main" data-ln-admin={sub}>
      {sub === "home" && <AdminHome db={props.db} gdb={props.gdb} grade={props.grade} semester={props.semester} roster={props.roster} timetables={props.timetables} accounts={props.accounts} onOpen={setSub} />}
      {sub === "timetable" && <AdminView key={props.scopeKey} {...props} onLogout={null} />}
      {sub === "backup" && <DeferredPanel label="백업 목록"><AdminBackup showToast={props.showToast} /></DeferredPanel>}
      {sub === "grades" && (
        props.gdb ? <DeferredPanel label="성적 데이터 관리"><AdminGradesUpload initialTab={section === "admissionCases" ? "admissionCases" : "bulk"} gdb={props.gdb} persistGrades={props.persistGrades} showToast={props.showToast} roster={props.roster} currentGrade={props.grade} currentSemester={props.semester} /></DeferredPanel>
          : props.gradeWait
      )}
      {sub === "classGrades" && (props.gdb
        ? <DeferredPanel label="반별 성적"><ClassGradeOverviewPanel viewMemory={props.viewMemory} gdb={props.gdb} examWorkspaces={props.db?.teacherGradeWorkspaces} roster={props.roster} currentGrade={props.grade} isAdmin /></DeferredPanel>
        : props.gradeWait)}
      {sub === "accounts" && <AdminAccountConsole {...props} staffGuard={staffGuard} />}
      {sub === "staffNotices" && <AdminStaffNoticePanel accounts={props.accounts} notices={props.db.staffNotices || []} persist={props.persist} showToast={props.showToast} />}
      {sub === "academicCalendar" && <AdminAcademicCalendar calendar={props.db.academicCalendar || {}} persist={props.persist} showToast={props.showToast} />}
      {sub === "siteAnnouncements" && <AdminSiteAnnouncementPanel announcements={props.db.siteAnnouncements || []} persist={props.persist} showToast={props.showToast} />}
      {sub === "susiNaviBeta" && <DeferredPanel label="수시NAVI 관리"><SusiNaviBetaAdmin showToast={props.showToast} /></DeferredPanel>}
      {sub === "feedback" && <FeedbackAdminPanel feedback={props.db.feedback || []} persist={props.persist} showToast={props.showToast} />}
      </div>
      </div>
    </div>
  );
}

// 관리자 > 학사일정: 1·2학기 개학일(시간표 학기 자동 선택 기준)과 주요 일정(대시보드 D-day)을 관리합니다.
function AdminAcademicCalendar({ calendar, persist, showToast }) {
  const [sem1Start, setSem1Start] = useState(calendar.sem1Start || "");
  const [sem2Start, setSem2Start] = useState(calendar.sem2Start || "");
  const [events, setEvents] = useState(() => (calendar.events || []).map((event, index) => ({ id: event.id || `ev-${index}`, ...event })));
  const [saving, setSaving] = useState(false);
  const eventInputs = useRef([]);
  const importPanel = useRef(null);
  const latestDraft = useRef(null);
  latestDraft.current = { events, sem1Start, sem2Start, saving };
  const addEvent = () => {
    const index = events.length;
    setEvents(list => [...list, { id: `ev-${Date.now()}`, date: "", label: "" }]);
    requestAnimationFrame(() => focusEvent(index));
  };
  const [prior,setPrior]=useState(null);
  const [priorError,setPriorError]=useState("");
  useEffect(()=>{
    if (WORK_YEAR<=2026) return;
    let active=true;
    readPriorCalendar().then(value=>{
      if (!active || !value) return;
      calendarCarry(value,{events:[]});
      setPrior(value);
    }).catch(()=>{if(active)setPriorError("이전 학년도 일정을 읽지 못했습니다. 새로고침 후 다시 확인하세요.");});
    return ()=>{active=false;};
  },[]);
  const carry = prior && calendarCarry(prior,{events,sem1Start,sem2Start});
  const focusEvent = index => {
    const field = eventInputs.current[index];
    field?.focus({ preventScroll: true });
    field?.scrollIntoView({ block: "center" });
  };
  // 저장하면 그사이 다른 선생님이 넣은 일정까지 합쳐진 내용이 돌아와요: 화면도 그 내용으로 맞춰요
  useEffect(() => {
    setSem1Start(calendar.sem1Start || "");
    setSem2Start(calendar.sem2Start || "");
    setEvents((calendar.events || []).map((event, index) => ({ id: event.id || `ev-${index}`, ...event })));
  }, [calendar.updatedAt]); // eslint-disable-line react-hooks/exhaustive-deps
  const autoNow = semesterForDate(new Date(), sem1Start && sem2Start ? { sem1Start, sem2Start } : null);
  const invalid = sem1Start && sem2Start && sem1Start.slice(5) >= sem2Start.slice(5);
  const save = async () => {
    if (invalid) { showToast("2학기 개학일은 1학기 개학일보다 뒤여야 합니다.", "error"); return; }
    for (const [index, event] of events.entries()) {
      const fields = eventInputs.current[index]?.parentElement?.querySelectorAll('input[type="date"]');
      const invalidField = [...(fields || [])].find(input => !input.validity.valid);
      const problem = calendarRowIssue(event) || (invalidField ? "날짜를 끝까지 입력해 주세요." : "");
      if (problem) {
        showToast(`일정 ${index + 1}행 · ${problem}`, "error");
        (invalidField || (!event.date ? fields?.[0] : eventInputs.current[index]))?.focus();
        return;
      }
    }
    const clean = events.map(({ endDate, ...event }) => ({ ...event, ...(endDate && endDate > event.date ? { endDate } : {}), label: event.label.trim() })).sort((a, b) => a.date.localeCompare(b.date));
    const changes = calendarChanges((calendar.events || []).map((row, i) => ({ ...row, id: row.id || `ev-${i}` })), clean);
    if (changes.length && !window.confirm(`일정 변경 ${changes.length}건을 확인해 주세요.\n\n${changes.join("\n")}\n\n저장할까요?`)) return;
    setSaving(true);
    const ok = await persist({ academicCalendar: { sem1Start, sem2Start, events: clean, updatedAt: new Date().toISOString() } });
    setSaving(false);
    if (ok) { showToast("학사일정을 저장했습니다. 다음에 접속할 때부터 학기가 이 기준으로 자동 선택됩니다.", "success"); }
  };
  // 파일로 불러오기: 엑셀/CSV의 '날짜·종료일·일정·구분' 열을 읽어 일정 목록을 바꾸고, 개학식으로 학기 기준일을 채웁니다(저장 버튼을 눌러야 반영).
  const [importNote, setImportNote] = useState("");
  const importFile = async file => {
    if (!file) return;
    try {
      const XLSX = await loadXLSX();
      const workbook = XLSX.read(await file.arrayBuffer(), { type: "array", cellDates: false });
      const sheet = workbook.Sheets[workbook.SheetNames[0]];
      const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, raw: true, defval: "" });
      const { events: loaded, errors } = parseCalendarRows(rows);
      if (errors.length || !loaded.length) { setImportNote(errors.length ? `오류 ${errors.length}건 · ${errors[0]} 파일은 반영하지 않았습니다.` : "불러올 일정이 없습니다."); showToast(errors[0] || "불러올 일정이 없습니다.", "error"); return; }
      const starts = semesterStartsFromEvents(loaded);
      // 다시 불러와도 직접 적은 일정은 남겨요: 같은 날짜·같은 이름은 파일 것으로, 나머지는 그대로 합쳐요
      const nextEvents = mergeCalendarDraft(events, loaded);
      const changes = calendarChanges(events, nextEvents);
      if (changes.length && !window.confirm(`파일에서 바뀌는 일정 ${changes.length}건\n\n${changes.join("\n")}\n\n편집 중인 목록에 적용할까요?`)) return;
      setEvents(nextEvents);
      if (starts.sem1Start) setSem1Start(starts.sem1Start);
      if (starts.sem2Start) setSem2Start(starts.sem2Start);
      setImportNote(`${file.name}에서 일정 ${loaded.length}개를 불러왔습니다${starts.sem1Start || starts.sem2Start ? " · 개학일 자동 입력" : ""}. 확인 후 '학사일정 저장'을 누르세요.`);
    } catch (error) {
      setImportNote(`파일을 읽지 못했습니다: ${error?.message || error}`);
      showToast("파일을 읽지 못했습니다. 엑셀(.xlsx) 또는 CSV 파일인지 확인해 주세요.", "error");
    }
  };
  const field = { display: "grid", gap: 6, fontSize: 13, fontWeight: 700, color: "#3a4150" };
  const input = { ...styles.cellInput, width: "auto", textAlign: "left", border: `1px solid ${COLORS.line}`, borderRadius: 8, padding: "8px 10px", fontSize: 14 };
  const calToday = new Date(); calToday.setHours(0, 0, 0, 0);
  const upcoming = events.filter(event => event.date).map(event => {
    const days = Math.round((new Date(`${event.date}T00:00:00`) - calToday) / 86400000);
    const ongoing = getUiMode() === "light-new" && days < 0 && event.endDate && new Date(`${event.endDate}T00:00:00`) >= calToday;
    return { ...event, d: ongoing ? 0 : days };
  }).filter(event => event.d >= 0).sort((a, b) => a.d - b.d);
  const nextCal = upcoming[0];
  const semStartIso = sem2Start && new Date(`${sem2Start}T00:00:00`) <= calToday ? sem2Start : sem1Start;
  const showImport = () => {
    importPanel.current?.focus({preventScroll:true});
    importPanel.current?.scrollIntoView({block:"center"});
  };
  return <div style={{ display: "grid", gap: 16 }}>
    {isNewUi() && (nextCal || getUiMode() !== "light-new") && <DetailHero compact className="is-row" tone="g" chip="학사일정" chipIcon={<Calendar aria-hidden="true" />} title={nextCal ? nextCal.label : "예정된 일정 없음"} sub={nextCal ? `${Number(nextCal.date.slice(5, 7))}월 ${Number(nextCal.date.slice(8))}일${nextCal.endDate ? ` – ${Number(nextCal.endDate.slice(5, 7))}월 ${Number(nextCal.endDate.slice(8))}일` : ""}` : ""}
      ring={nextCal ? { value: Math.max(0, 100 - Math.min(100, nextCal.d * 100 / 30)), label: nextCal.d === 0 ? "D-DAY" : `D-${nextCal.d}`, small: "30일 안", aria: `${nextCal.label}까지 ${nextCal.d}일` } : null}
      stats={[["전체 일정", `${events.length}개`], ["30일 안", `${upcoming.filter(event => event.d <= 30).length}개`], ["학기 시작", semStartIso ? `${Number(semStartIso.slice(5, 7))}.${Number(semStartIso.slice(8))}` : "-"]]} />}
    {getUiMode() === "light-new" ? <AcademicMonth events={events} sem1Start={sem1Start} sem2Start={sem2Start} focusEvent={focusEvent}
      onAdd={addEvent} saving={saving} onImport={showImport} /> : isNewUi() && <div className="kd-month-actions">
        <strong>학사일정</strong>
        <button type="button" data-kdn-bare disabled={saving} onClick={addEvent}>+ 일정 추가</button>
        <button type="button" data-kdn-bare onClick={showImport}>파일 불러오기</button>
      </div>}
    <div ref={importPanel} tabIndex={-1} role="region" aria-label="학사일정 파일 가져오기" style={{ ...styles.card, border: `1.5px dashed ${COLORS.line}` }}>
      {priorError && <p role="alert">{priorError}</p>}
      {carry && (carry.count>0 || Object.keys(carry.starts).length>0) && <div style={{marginBottom:14}}>
        <button type="button" style={styles.smallBtn} disabled={saving} onClick={()=>{
          setEvents(carry.events);
          if (carry.starts.sem1Start) setSem1Start(carry.starts.sem1Start);
          if (carry.starts.sem2Start) setSem2Start(carry.starts.sem2Start);
          setImportNote(`일정 ${carry.count}개와 개학일 ${Object.keys(carry.starts).length}개를 추가했습니다. 중복·형식 오류 ${carry.skipped}개는 제외했습니다. 확인 후 학사일정을 저장하세요.`);
        }}>전년도에 미리 등록한 올해 일정 가져오기 · 일정 {carry.count}개 · 개학일 {Object.keys(carry.starts).length}개</button>
        <p style={styles.pMuted}>현재 목록에 추가한 뒤 저장할 수 있습니다. 전년도 자료는 그대로 남습니다.</p>
      </div>}
      <div style={{ fontWeight: 800, fontSize: 16, marginBottom: 4 }}>학사일정 파일로 불러오기</div>
      <p style={{ ...styles.pMuted, marginTop: 0 }}>엑셀·CSV 첫 시트의 <b>날짜 · 종료일 · 일정 · 구분</b>을 읽습니다. 날짜와 이름이 같은 일정은 파일 내용으로 바뀝니다. 종료일과 구분을 비워 두면 기존 값을 유지합니다. <b>학사일정 저장</b>을 눌러야 반영됩니다.</p>
      <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
        <button type="button" style={styles.primaryBtn} disabled={saving} onClick={() => importPanel.current?.querySelector('input[type="file"]')?.click()}><Upload size={14} /> 파일 선택</button>
        <input type="file" accept=".xlsx,.xls,.csv" hidden onChange={event => { importFile(event.target.files?.[0]); event.target.value = ""; }} />
        <a href={`${import.meta.env.BASE_URL || "/"}academic-calendar-template.csv`} download style={{ fontSize: 13.5, fontWeight: 700, color: "#c2410c" }}>양식 내려받기 (CSV)</a>
        {importNote && <span style={{ fontSize: 13.5, fontWeight: 700, color: "#3a4150" }}>{importNote}</span>}
      </div>
    </div>
    <div style={styles.card}>
      <div style={{ fontWeight: 800, fontSize: 16, marginBottom: 4 }}>학기 기준일</div>
      <p style={{ ...styles.pMuted, marginTop: 0 }}>개학일을 넣으면 시간표·선생님 ZONE 등이 오늘 날짜에 맞는 학기로 자동으로 열립니다. 월·일만 비교하므로 해마다 날짜가 바뀌면 다시 저장해 주세요.</p>
      <div style={{ display: "flex", gap: 14, flexWrap: "wrap", alignItems: "end" }}>
        <label style={field}>1학기 개학일<input type="date" value={sem1Start} onChange={event => setSem1Start(event.target.value)} style={input} /></label>
        <label style={field}>2학기 개학일<input type="date" value={sem2Start} onChange={event => setSem2Start(event.target.value)} style={input} /></label>
        <span style={{ fontSize: 13.5, fontWeight: 700, color: invalid ? "#b42318" : "#3a4150", paddingBottom: 9 }}>{invalid ? "2학기 개학일이 1학기보다 빨라요." : `오늘 기준: ${autoNow === "sem2" ? "2학기" : "1학기"}${sem1Start && sem2Start ? "" : " (기본 규칙: 3/1~8/15 = 1학기)"}`}</span>
      </div>
    </div>
    <div style={styles.card}>
      <div style={{ fontWeight: 800, fontSize: 16, marginBottom: 4 }}>주요 일정</div>
      <p style={{ ...styles.pMuted, marginTop: 0 }}>중간·기말고사, 수능, 방학식 등을 넣으면 대시보드 시계에 가장 가까운 일정이 D-day로 표시됩니다(60일 이내).</p>
      <div className="kda-evlist" style={{ display: "grid", gap: 8 }}>
        {events.map((event, index) => <div key={event.id} className="kda-ev" style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          <input type="date" value={event.date || ""} onChange={e => setEvents(list => list.map(item => item.id === event.id ? { ...item, date: e.target.value } : item))} style={{ ...input, flex: "0 0 170px", width: 170 }} aria-label="일정 날짜" />
          <span style={{ fontSize: 13, color: "#5d6574" }}>~</span>
          <input type="date" value={event.endDate || ""} min={event.date || undefined} onChange={e => setEvents(list => list.map(item => item.id === event.id ? { ...item, endDate: e.target.value } : item))} style={{ ...input, flex: "0 0 170px", width: 170 }} aria-label="종료일(선택)" title="여러 날 일정이면 종료일" />
          <input ref={node => { eventInputs.current[index] = node; }} value={event.label || ""} maxLength={30} placeholder="예: 2학기 기말고사" onChange={e => setEvents(list => list.map(item => item.id === event.id ? { ...item, label: e.target.value } : item))} style={{ ...input, flex: "1 1 220px", minWidth: 0 }} aria-label="일정 이름" />
          <button type="button" style={styles.iconBtn} onClick={() => setEvents(list => list.filter(item => item.id !== event.id))} aria-label="일정 삭제"><X size={14} /></button>
        </div>)}
        {!events.length && <div style={{ fontSize: 13.5, color: "#5d6574" }}>아직 등록된 일정이 없습니다.</div>}
      </div>
      <button type="button" style={{ ...styles.secondaryBtn, marginTop: 10 }} onClick={addEvent} disabled={saving}>+ 일정 추가</button>
    </div>
    <div><button type="button" style={styles.primaryBtn} onClick={save} disabled={saving}>{saving ? <Loader2 size={14} className="spin" /> : <Save size={14} />} 학사일정 저장</button></div>
  </div>;
}

function mayLeaveStaff(guard) {
  if (guard?.current?.busy) return false;
  return !guard?.current?.dirty || window.confirm("저장하지 않은 계정 변경을 취소하고 이동할까요?");
}

function AdminAccountConsole(props) {
  const [sub, setSub] = useState("staff");
  const modern = isNewUi();
  return (
    <div className={modern ? "account-workspace" : undefined}>
      <nav className={modern ? "account-nav" : undefined} style={modern ? undefined : { ...styles.adminTabs, marginBottom: 14 }} aria-label="계정 관리">
        {[["staff","교직원 계정·권한",Users],["students","학생 계정",Users],["templates","양식·연결 진단",Download]].map(([key,label,Icon])=>
          <button key={key} type="button" aria-pressed={sub===key}
            onClick={()=>{ if(key!==sub && mayLeaveStaff(props.staffGuard)) setSub(key); }}
            style={modern ? undefined : {...styles.adminTabBtn,...(sub===key ? styles.adminTabBtnActive : {})}}>
            <Icon size={15}/>{label}
          </button>)}
      </nav>
      {sub === "staff" && <AdminAccounts {...props} />}
      {sub === "students" && (
        <DeferredPanel label="학생 계정"><AdminStudentAccounts
          staffGuard={props.staffGuard}
          accounts={props.accounts}
          persistAccounts={props.persistAccounts}
          showToast={props.showToast}
          roster={props.roster}
          db={props.db}
          persist={props.persist}
          scopeKey={props.scopeKey}
        /></DeferredPanel>
      )}
      {sub === "templates" && <AdminTemplateDownloads showToast={props.showToast} />}
    </div>
  );
}

function AdminView(props) {
  const perms = props.loggedInAdmin && Array.isArray(props.loggedInAdmin.permissions) ? props.loggedInAdmin.permissions : null; // null = full access
  const visibleTabs = ADMIN_TABS.filter(([k]) => !perms || perms.includes(k));
  const [selectedTab, setSub] = useState(null);
  const sub = visibleTabs.some(([key]) => key === selectedTab) ? selectedTab : visibleTabs[0]?.[0];
  const flowSteps = ["roster", "timetable", "abbrev", "verify"];
  const flowTabs = flowSteps.map(key => visibleTabs.find(([k]) => k === key)).filter(Boolean);
  const flowIndex = flowTabs.findIndex(([k]) => k === sub);
  const nextFlowStep = () => { if (flowIndex >= 0 && flowIndex < flowTabs.length - 1) setSub(flowTabs[flowIndex + 1][0]); };
  return (
    <div data-ln-admin-tool={sub}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
        <div>
          <h1 style={styles.h1}>관리자</h1>
          <p style={styles.pMuted}>{props.grade}학년 {props.semester === "sem1" ? "1학기" : "2학기"} 데이터를 관리합니다. 약어 매핑·계정은 전체 공통입니다.</p>
        </div>
        {props.onLogout && <button style={styles.secondaryBtn} onClick={props.onLogout}>로그아웃</button>}
      </div>
      {isNewUi() ? <>
        {/* 새 UI: 데이터 반영 순서(명단 → 시간표 → 약어 → 검증)를 단계로, 현황·공지 현황은 별도 보기 탭으로 */}
        <div className="kdn-admin-aux-tabs">{visibleTabs.filter(([k]) => !flowSteps.includes(k)).map(([k, ic, lb]) => <button key={k} type="button" aria-pressed={sub === k} onClick={() => setSub(k)}>{ic}{lb}</button>)}</div>
        {flowTabs.length > 0 && <div className="kdn-search-steps kdn-admin-steps kd-progress-nav" onKeyDown={focusStep} role="tablist" aria-label="시간표 데이터 반영 단계">
          {flowTabs.map(([k, , lb], index) => <button key={k} type="button" data-kdn-bare role="tab" aria-selected={sub === k} className={sub === k ? "is-active" : ""} onClick={() => setSub(k)} title={FLOW_NOTES[k]} aria-description={FLOW_NOTES[k]}><span aria-hidden="true">{index + 1}</span><b>{lb}</b></button>)}
        </div>}
      </> : <div style={styles.adminTabs}>
        {visibleTabs.map(([k, ic, lb]) => (
          <button key={k} onClick={() => setSub(k)} style={{ ...styles.adminTabBtn, ...(sub === k ? styles.adminTabBtnActive : {}) }}>{ic}{lb}</button>
        ))}
      </div>}
      {visibleTabs.length === 0 && <div style={styles.warnBanner}><AlertTriangle size={14} /> 접근 가능한 메뉴가 없습니다. 관리자에게 문의해주세요.</div>}
      {sub === "overview" && <AdminOverview {...props} />}
      {sub === "roster" && <AdminRoster key={props.scopeKey} {...props} onNextStep={nextFlowStep} />}
      {sub === "timetable" && <AdminTimetable key={props.scopeKey} {...props} onNextStep={nextFlowStep} />}
      {sub === "abbrev" && <AdminAbbrev {...props} />}
      {sub === "notices" && <AdminNoticesViewer {...props} />}
      {sub === "verify" && <AdminVerify {...props} />}
      {isNewUi() && flowIndex >= 0 && <div className="kdn-step-next">
        {flowIndex > 0 && <button type="button" className="kdn-step-prev" onClick={() => setSub(flowTabs[flowIndex - 1][0])}>‹ 이전: {flowTabs[flowIndex - 1][2]}</button>}
        <span style={{ flex: 1 }} />
        {flowIndex < flowTabs.length - 1 && <button type="button" onClick={nextFlowStep}>다음: {flowTabs[flowIndex + 1][2]} ›</button>}
      </div>}
    </div>
  );
}
function StatCard({ label, value, unit }) { return <div style={styles.statCard}><div style={styles.statValue}>{value}<span style={styles.statUnit}>{unit}</span></div><div style={styles.statLabel}>{label}</div></div>; }

function ReadOnlyGrid({ grid }) {
  if (!grid) return null;
  const lightWeek = getUiMode() === "light-new";
  return (
    <table className={lightWeek ? "kd-tt-source" : "kd-work-table kd-grid-editor"} style={styles.editTable}>
      <colgroup><col style={{ width: "13%" }} />{DAYS.map(d => <col key={d} style={{ width: "17.4%" }} />)}</colgroup>
      <thead><tr><th style={styles.thPeriod}>교시</th>{DAYS.map(d => <th key={d} style={styles.th}>{d}</th>)}</tr></thead>
      <tbody>{PERIODS.map((p, pi) => <tr key={p}><td style={styles.tdPeriod}>{p}교시</td>{DAYS.map(day => <td key={day} data-tt-subject={lightWeek ? grid[day]?.[pi] : undefined} style={styles.tdReadonly}>{(grid[day] || [])[pi] || <span style={{ color: "#d8d3c6" }}>–</span>}</td>)}</tr>)}</tbody>
    </table>
  );
}
function CurrentTimetableViewer({ timetables }) {
  const classes = Object.keys(timetables).sort((a, b) => a - b);
  const [view, setView] = useState(null);
  useEffect(() => { if (classes.length && (!view || !classes.includes(view))) setView(classes[0]); }, [classes]); // eslint-disable-line
  if (!classes.length) return <div style={{ fontSize: 12.5, color: "#a39d8c" }}>아직 등록된 시간표가 없습니다.</div>;
  return (
    <div>
      <div style={styles.classChips}>{classes.map(c => <button key={c} onClick={() => setView(c)} style={{ ...styles.classChip, ...(view === c ? styles.classChipActive : {}) }}>{c}반</button>)}</div>
      {view && <ReadOnlyGrid grid={timetables[view]} />}
    </div>
  );
}

function scopeLabel(key) {
  const [grade, term] = key.split("-");
  return `${grade}학년 ${term === "sem2" ? "2학기" : "1학기"}`;
}

function AdminOverview({ roster, enrollments, timetables, scopeKey, db, persist, showToast }) {
  const classes = Object.keys(timetables).sort((a, b) => a - b);
  const clearAll = async () => {
    if (!window.confirm(`${scopeLabel(scopeKey)} 명단 ${Object.keys(roster).length}명, 수강 기록과 시간표 ${classes.length}개 반을 모두 삭제할까요?`)) return;
    const ok = await persist({ roster: { ...db.roster, [scopeKey]: {} }, enrollments: { ...db.enrollments, [scopeKey]: {} }, timetables: { ...db.timetables, [scopeKey]: {} } });
    if (ok) showToast("이 학년/학기의 모든 데이터를 삭제했습니다.", "success");
  };
  return (
    <div>
      <div style={styles.statGrid}>
        <StatCard label="등록 학생 수" value={Object.keys(roster).length} unit="명" />
        <StatCard label="선택과목 기록" value={Object.values(enrollments).reduce((a, l) => a + l.length, 0)} unit="건" />
        <StatCard label="시간표 등록 반" value={classes.length} unit="개 반" />
      </div>
      <div style={styles.infoBox}>
        <div style={{ fontWeight: 700, marginBottom: 10, display: "flex", alignItems: "center", gap: 6 }}><Eye size={15} /> 현재 반영된 학급 시간표</div>
        <CurrentTimetableViewer timetables={timetables} />
      </div>
      {(Object.keys(roster).length > 0 || classes.length > 0) && <button style={styles.dangerBtn} onClick={clearAll}><Trash2 size={14} /> 이 학년/학기 데이터 전체 삭제</button>}
    </div>
  );
}

// 업로드 화면 안의 단계 표시(새 UI): 파일 선택 → 미리보기 확인 → 반영 완료
function UploadStageBar({ stage, labels = ["파일 선택", "미리보기 확인", "반영 완료"] }) {
  if (!isNewUi()) return null;
  return <div className="kd-file-progress" role="list" aria-label="업로드 단계">
    {labels.map((label, index) => {
      const step = index + 1;
      return <span key={label} role="listitem" aria-current={stage === step ? "step" : undefined} className={stage === step ? "is-active" : stage > step ? "is-done" : ""}>{stage > step && <b aria-label="완료">✓ </b>}{label}</span>;
    })}
  </div>;
}

// 학적(학생 명렬표) 업로드: 이동수업이 없는 학년(1학년)도 학생 명단을 만들 수 있게 합니다.
function RegisterUpload({ scopeKey, db, persist, showToast }) {
  const [gradeKey, semKey] = String(scopeKey || "").split("-");
  const fileRef = useRef(null);
  const [preview, setPreview] = useState(null);
  const [busy, setBusy] = useState(false);
  const [bothSemesters, setBothSemesters] = useState(true);
  const handleFile = async file => {
    setBusy(true);
    setPreview(null);
    try {
      assertGradeYear(file.name, WORK_YEAR);
      const XLSX = await loadXLSX();
      const wb = XLSX.read(await file.arrayBuffer(), { type: "array" });
      const sheets = wb.SheetNames.map(name => ({ name, rows: XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, defval: null }) }));
      const result = parseRegisterSheets(sheets, gradeKey, WORK_YEAR);
      if (!result.count) {
        showToast(result.serialNumber
          ? "이 파일의 '구분(번호)'은 반별 출석번호가 아니라 전체 연번이라 학번을 만들 수 없어요. 반배정 순서는 실제 번호와 달라 추정하지 않습니다. 학번이 들어 있는 파일(성적·모의고사 엑셀 등)을 올려 주세요."
          : result.sheetsUsed ? `${gradeKey}학년 학생을 찾지 못했습니다.${result.otherGrade ? ` (다른 학년 ${result.otherGrade}명)` : ""}` : "'성명(이름)'과 '학번' 또는 '반·번호' 머리글을 찾지 못했습니다.", "error");
        return;
      }
      setPreview({ ...result, fileName: file.name });
    } catch (e) { showToast(`실패했습니다. (${e.message})`, "error"); } finally { setBusy(false); if (fileRef.current) fileRef.current.value = ""; }
  };
  const apply = async () => {
    if (busy || !preview) return;
    const scopes = bothSemesters ? [`${gradeKey}-sem1`, `${gradeKey}-sem2`] : [scopeKey];
    for (const scope of scopes) {
      try { checkRosterNames(db.roster?.[scope], preview.roster); }
      catch (e) { showToast(e.message, "error"); return; }
    }
    const summary = scopes.map(key => {
      const current = Object.keys(db.roster?.[key] || {});
      return `${scopeLabel(key)} ${current.length}명 → ${preview.count}명 (제외 ${current.filter(id => !preview.roster[id]).length}명)`;
    });
    if (!preview.count || !window.confirm(`${WORK_YEAR}학년도 학적 파일로 명단을 교체할까요?\n${summary.join("\n")}\n이동수업 출석부(선택과목 기록)는 그대로 둡니다.`)) return;
    const nextRoster = { ...db.roster };
    const nextMeta = { ...db.meta };
    scopes.forEach(key => { nextRoster[key] = Object.fromEntries(Object.entries(preview.roster).map(([sid, st]) => [sid, { ...(db.roster?.[key]?.[sid] || {}), ...st }])); nextMeta[key] = { ...(db.meta?.[key] || {}), updatedAt: new Date().toISOString(), rosterSource: "register" }; });
    setBusy(true);
    try {
      const ok = await persist({ roster: nextRoster, meta: nextMeta });
      if (ok) { showToast(`${gradeKey}학년 학생 ${preview.count}명을 ${bothSemesters ? "1·2학기" : semKey === "sem2" ? "2학기" : "1학기"} 명단에 반영했습니다.`, "success"); setPreview(null); }
    } finally { setBusy(false); }
  };
  const classCounts = preview ? Object.values(preview.roster).reduce((acc, st) => { acc[st.class] = (acc[st.class] || 0) + 1; return acc; }, {}) : {};
  return <div style={{ ...styles.uploadBox, marginTop: 12, alignItems: "stretch", textAlign: "left" }}>
    <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
      <Users size={20} color="#8a8578" />
      <div style={{ flex: 1, minWidth: 220 }}>
        <div style={{ fontWeight: 700 }}>학적(학생 명렬표) 엑셀로 명단 만들기</div>
        <div style={{ fontSize: 12.5, color: "#8a8578", marginTop: 3 }}>이동수업이 없는 학년(1학년)용 · '성명(이름)' + '학번'(또는 반별 '반·번호') 열이 있는 엑셀 · 학번이 든 성적·모의고사 파일도 됩니다 · 전출·자퇴 표시는 빼고 반영</div>
      </div>
      <input ref={fileRef} type="file" accept=".xlsx,.xls" style={{ display: "none" }} onChange={e => e.target.files[0] && handleFile(e.target.files[0])} />
      <button style={styles.uploadBtn} onClick={() => fileRef.current.click()} disabled={busy}>{busy ? <Loader2 size={14} className="spin" /> : <Upload size={14} />}{busy ? "분석 중…" : "학적 파일 선택"}</button>
    </div>
    {preview && <div style={{ ...styles.previewBox, marginTop: 12 }}>
      <div style={{ fontWeight: 700, marginBottom: 8 }}>{preview.fileName} · {gradeKey}학년 {preview.count}명</div>
      <div style={{ fontSize: 12.5, color: "#5d6574", marginBottom: 8 }}>{Object.entries(classCounts).sort((a, b) => Number(a[0]) - Number(b[0])).map(([cls, n]) => `${cls}반 ${n}명`).join(" · ")}</div>
      {(preview.skipped.length > 0 || preview.otherGrade > 0) && <div style={{ fontSize: 12, color: "#9a3412", marginBottom: 8 }}>{preview.otherGrade ? `다른 학년 ${preview.otherGrade}명 제외 · ` : ""}{preview.skipped.slice(0, 6).join(" · ")}{preview.skipped.length > 6 ? ` 외 ${preview.skipped.length - 6}명` : ""}</div>}
      <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13, marginBottom: 10 }}><input type="checkbox" disabled={busy} checked={bothSemesters} onChange={e => setBothSemesters(e.target.checked)} /> 1·2학기 명단에 모두 반영 (학적은 학기와 상관없이 같음)</label>
      <div style={{ display: "flex", gap: 8 }}><button style={styles.primaryBtn} disabled={busy} onClick={apply}><Save size={14} /> 명단 반영</button><button style={styles.secondaryBtn} disabled={busy} onClick={() => setPreview(null)}>취소</button></div>
    </div>}
  </div>;
}

function AdminRoster({ scopeKey, db, persist, showToast, roster, enrollments, semester, onNextStep }) {
  const fileRef = useRef(null);
  const [parsed, setParsed] = useState(null);
  const [selectedLetters, setSelectedLetters] = useState(new Set());
  const [busy, setBusy] = useState(false);
  const [applied, setApplied] = useState(false);
  const [replace, setReplace] = useState(false);
  const handleFile = async (file) => {
    setBusy(true);
    setApplied(false);
    setParsed(null);
    setReplace(false);
    try {
      const XLSX = await loadXLSX();
      assertGradeYear(file.name,WORK_YEAR);
      const wb = XLSX.read(await file.arrayBuffer(), { type: "array" });
      const sheets = parseMoveRoster(XLSX, wb, scopeKey.split("-")[0], WORK_YEAR);
      const letters = [...new Set(sheets.map(s => s.letter))].sort();
      // 1·2학기 통합 출석부는 선택 학기 그룹부터 제안한다.
      const semesterGroup = semester === "sem2" ? /^[G-L]/ : /^[A-F]/;
      const proposed = letters.filter(letter => semesterGroup.test(letter));
      setParsed({ sheets, letters });
      setSelectedLetters(new Set(proposed.length ? proposed : letters));
      showToast("파일을 읽었습니다. 반영 범위를 확인하세요.", "success");
    } catch (e) { showToast(`실패했습니다. (${e.message})`, "error"); } finally { setBusy(false); }
  };

  const filteredStats = useMemo(() => parsed && rosterPreview(parsed.sheets, selectedLetters, roster, enrollments, replace),
    [parsed, selectedLetters, roster, enrollments, replace]);

  const toggleLetter = (letter) => setSelectedLetters(prev => { const s = new Set(prev); if (s.has(letter)) s.delete(letter); else s.add(letter); return s; });

  const apply = async () => {
    if (busy || !filteredStats?.incoming || filteredStats.error) return;
    const action = replace ? "학기 명단과 수강 내역 전체를 선택한 자료로 교체" : "기존 명단에 추가";
    if (!window.confirm(`${WORK_YEAR}학년도 ${scopeLabel(scopeKey)} · ${action}할까요?\n${filteredStats.summary}`)) return;
    setBusy(true);
    try {
      const ok = await persist({
        roster: { ...db.roster, [scopeKey]: filteredStats.nr },
        enrollments: { ...db.enrollments, [scopeKey]: filteredStats.ne },
        meta: { ...db.meta, [scopeKey]: { ...db.meta[scopeKey], updatedAt: new Date().toISOString() } }
      });
      if (ok) { showToast("저장했습니다.", "success"); setParsed(null); setApplied(true); }
    } finally { setBusy(false); }
  };
  return (
    <div>
      <UploadStageBar stage={parsed ? 2 : applied ? 3 : 1} />
      {applied && !parsed && isNewUi() && <div className="kdn-upload-done"><span><b>이동수업 명단을 반영했습니다.</b> 다음으로 학급 시간표를 올려 주세요.</span>{onNextStep && <button type="button" onClick={onNextStep}>다음: 학급 시간표 ›</button>}</div>}
      <div className={parsed && isNewUi() ? "kdn-upload-box is-collapsed" : "kdn-upload-box"} style={styles.uploadBox}>
        <FileSpreadsheet size={22} color="#8a8578" />
        <div style={{ fontWeight: 700, marginTop: 8 }}>이동수업 명단(출석부) 엑셀 업로드</div>
        <details className="kd-file-rules">
          <summary>엑셀 시트 작성 기준</summary>
          <div><b>공식 양식</b>　‘학생 명단’ 시트에 과목별로 한 줄씩 입력합니다.</div>
          <div><b>기존 출석부</b>　시트 이름은 ‘과목명_N반_그룹’입니다. N반은 개설반입니다.</div>
          <div>미리보기에서 반영할 그룹과 학기를 고를 수 있습니다.</div>
        </details>
        <input ref={fileRef} type="file" accept=".xlsx,.xls" style={{ display: "none" }} onChange={e => { const file = e.target.files[0]; e.target.value = ""; if (file) handleFile(file); }} />
        <button style={styles.uploadBtn} onClick={() => fileRef.current.click()} disabled={busy}>{busy ? <Loader2 size={14} className="spin" /> : <Upload size={14} />}{busy ? "분석 중…" : "파일 선택"}</button>
      </div>
      {!parsed && <RegisterUpload scopeKey={scopeKey} db={db} persist={persist} showToast={showToast} />}
      {parsed && filteredStats && (
        <div style={styles.previewBox}>
          <div style={{ fontWeight: 700, marginBottom: 8 }}>포함할 그룹 선택</div>
          <div style={{ fontSize: 12, color: "#8a8578", marginBottom: 10 }}>{semester === "sem2" ? "2학기 G~L" : "1학기 A~F"} 그룹을 우선 선택합니다. 해당 그룹이 없으면 모두 선택하니 반영 전 확인하세요.</div>
          <div style={styles.classChips}>
            {parsed.letters.map(letter => (
              <button key={letter} disabled={busy} aria-pressed={selectedLetters.has(letter)} onClick={() => toggleLetter(letter)} style={{ ...styles.classChip, ...(selectedLetters.has(letter) ? styles.classChipActive : {}) }}>
                {selectedLetters.has(letter) ? "✓ " : ""}{letter}그룹
              </button>
            ))}
          </div>
          <fieldset disabled={busy} style={{border:0, padding:0, margin:"12px 0", display:"flex", flexWrap:"wrap", gap:16}}>
            <legend style={{padding:0,marginBottom:6,fontWeight:700}}>{scopeLabel(scopeKey)} · 선택한 수업 {filteredStats.sheetCount}개 · 학생 {filteredStats.incoming}명</legend>
            <label><input type="radio" name="move-roster-mode" checked={!replace} onChange={()=>setReplace(false)} /> 기존 유지·추가</label>
            <label><input type="radio" name="move-roster-mode" checked={replace} onChange={()=>setReplace(true)} /> 학기 전체 교체</label>
          </fieldset>
          <div role="status" style={{whiteSpace:"pre-line",lineHeight:1.7,marginBottom:12}}>
            {filteredStats.error || filteredStats.summary}
            {replace && <div><b>주의</b> 선택한 그룹에 없는 학생과 수강 기록은 삭제됩니다.</div>}
          </div>
          <div style={{ display: "flex", gap: 8 }}><button style={styles.primaryBtn} onClick={apply} disabled={busy || !!filteredStats.error}><Save size={14} /> 반영하기</button><button style={styles.secondaryBtn} disabled={busy} onClick={() => setParsed(null)}>취소</button></div>
        </div>
      )}
      {!parsed && Object.keys(roster).length > 0 && <CurrentRosterViewer roster={roster} enrollments={enrollments} scopeKey={scopeKey} db={db} persist={persist} showToast={showToast} />}
      {Object.keys(roster).length > 0 && !parsed && <button style={styles.dangerBtn} onClick={async () => { if (!window.confirm(`${scopeLabel(scopeKey)} 명단 ${Object.keys(roster).length}명과 수강 내역을 모두 삭제할까요?`)) return; const ok = await persist({ roster: { ...db.roster, [scopeKey]: {} }, enrollments: { ...db.enrollments, [scopeKey]: {} } }); if (ok) showToast("명단을 삭제했습니다.", "success"); }}><Trash2 size={14} /> 명단 삭제</button>}
    </div>
  );
}

function CurrentRosterViewer({ roster, enrollments, scopeKey, db, persist, showToast }) {
  const [tab, setTab] = useState("class");
  const [selectedClass, setSelectedClass] = useState(null);
  const [selectedSubjectKey, setSelectedSubjectKey] = useState(null);
  const [editingSid, setEditingSid] = useState(null);
  const [editClass, setEditClass] = useState("");
  const [editNumber, setEditNumber] = useState("");
  const [savingStudent, setSavingStudent] = useState(false);

  const isValidClass = (value) => /^\d+$/.test(String(value ?? "").trim()) && Number(value) >= 1 && Number(value) <= 30;
  const isValidNumber = (value) => /^\d+$/.test(String(value ?? "").trim()) && Number(value) >= 1 && Number(value) <= 99;
  const needsRosterFix = (student) => !isValidClass(student?.class) || !isValidNumber(student?.number);

  const byClass = useMemo(() => {
    const m = {};
    Object.entries(roster).forEach(([sid, s]) => {
      const classKey = isValidClass(s?.class) ? String(Number(s.class)) : "미입력/확인필요";
      (m[classKey] = m[classKey] || []).push({ sid, ...s });
    });
    Object.values(m).forEach(list => list.sort((a, b) => (Number(a.number) || 999) - (Number(b.number) || 999)));
    return Object.entries(m).sort((a, b) => {
      if (a[0] === "미입력/확인필요") return 1;
      if (b[0] === "미입력/확인필요") return -1;
      return Number(a[0]) - Number(b[0]);
    });
  }, [roster]);

  const bySubject = useMemo(() => {
    const m = {};
    Object.entries(enrollments).forEach(([sid, list]) => {
      list.forEach(c => {
        const key = `${c.subject} (${c.group}) · ${c.hostClass}반개설`;
        (m[key] = m[key] || []).push({ sid, ...(roster[sid] || {}) });
      });
    });
    Object.values(m).forEach(list => list.sort((a, b) => (Number(a.class) || 999) - (Number(b.class) || 999) || (Number(a.number) || 999) - (Number(b.number) || 999)));
    return Object.entries(m).sort((a, b) => b[1].length - a[1].length);
  }, [enrollments, roster]);

  const missingInfoCount = useMemo(() => Object.values(roster).filter(needsRosterFix).length, [roster]);

  useEffect(() => {
    if (!byClass.length) return;
    if (!selectedClass || !byClass.some(([c]) => c === selectedClass)) setSelectedClass(byClass[0][0]);
  }, [byClass, selectedClass]);
  useEffect(() => {
    if (!bySubject.length) return;
    if (!selectedSubjectKey || !bySubject.some(([k]) => k === selectedSubjectKey)) setSelectedSubjectKey(bySubject[0][0]);
  }, [bySubject, selectedSubjectKey]);

  const beginStudentEdit = (student) => {
    setEditingSid(student.sid);
    setEditClass(isValidClass(student.class) ? String(Number(student.class)) : "");
    setEditNumber(isValidNumber(student.number) ? String(Number(student.number)) : "");
  };

  const cancelStudentEdit = () => {
    setEditingSid(null);
    setEditClass("");
    setEditNumber("");
  };

  const saveStudentInfo = async (sid) => {
    const classValue = String(editClass || "").trim().replace(/반$/, "").trim();
    const numberValue = String(editNumber || "").trim().replace(/번$/, "").trim();
    if (!isValidClass(classValue)) {
      showToast("반은 숫자로 입력해주세요. (예: 5)", "error");
      return;
    }
    if (!isValidNumber(numberValue)) {
      showToast("번호는 숫자로 입력해주세요. (예: 1)", "error");
      return;
    }
    setSavingStudent(true);
    try {
      const ok = await persist({
        roster: all => {
          const row = all[scopeKey]?.[sid];
          if (!row) throw new Error("명단이 변경됐습니다. 학생 정보를 다시 확인하세요.");
          assertVacantPosition(all[scopeKey], sid, classValue, numberValue);
          return { ...all, [scopeKey]: { ...all[scopeKey], [sid]: { ...row, class: Number(classValue), number: Number(numberValue) } } };
        },
        meta: { ...db.meta, [scopeKey]: { ...(db.meta?.[scopeKey] || {}), updatedAt: new Date().toISOString() } },
      });
      if (ok) {
        showToast(`${roster[sid]?.name || sid} 학생의 반·번호를 저장했습니다.`, "success");
        cancelStudentEdit();
      }
    } finally {
      setSavingStudent(false);
    }
  };

  // 한 글자씩 입력할 때 표를 새 컴포넌트로 인식해 편집 칸의 초점이 풀리지 않도록 한다.
  const renderStudentTable = list => (
    <table className="kd-work-table" style={styles.editTable}>
      <thead><tr><th style={styles.th}>학번</th><th style={styles.th}>이름</th><th style={styles.th}>반</th><th style={styles.th}>번호</th><th style={{ ...styles.th, width: 110 }}>수정</th></tr></thead>
      <tbody>{list.map(s => {
        const editing = editingSid === s.sid;
        const needsFix = needsRosterFix(s);
        return (
          <tr key={s.sid} style={needsFix ? { background: "#fff7f5" } : undefined}>
            <td style={styles.tdReadonly}>{s.sid}</td>
            <td style={styles.tdReadonly}>{s.name}</td>
            <td style={styles.tdReadonly}>
              {editing ? (
                <input value={editClass} onChange={e => setEditClass(e.target.value.replace(/[^0-9]/g, ""))} inputMode="numeric" placeholder="예: 5" style={{ ...styles.cellInput, minWidth: 70, textAlign: "center" }} />
              ) : (
                <span style={needsFix && !isValidClass(s.class) ? { color: "#b42318", fontWeight: 800 } : undefined}>{isValidClass(s.class) ? `${Number(s.class)}반` : "미입력"}</span>
              )}
            </td>
            <td style={styles.tdReadonly}>
              {editing ? (
                <input value={editNumber} onChange={e => setEditNumber(e.target.value.replace(/[^0-9]/g, ""))} inputMode="numeric" placeholder="예: 1" style={{ ...styles.cellInput, minWidth: 70, textAlign: "center" }} />
              ) : (
                <span style={needsFix && !isValidNumber(s.number) ? { color: "#b42318", fontWeight: 800 } : undefined}>{isValidNumber(s.number) ? Number(s.number) : "미입력"}</span>
              )}
            </td>
            <td style={styles.tdReadonly}>
              {editing ? (
                <div style={{ display: "flex", justifyContent: "center", gap: 5, flexWrap: "wrap" }}>
                  <button type="button" onClick={() => saveStudentInfo(s.sid)} disabled={savingStudent} style={{ ...styles.primaryBtn, padding: "6px 9px", fontSize: 12 }}><Save size={12} /> 저장</button>
                  <button type="button" onClick={cancelStudentEdit} disabled={savingStudent} style={{ ...styles.secondaryBtn, padding: "6px 9px", fontSize: 12 }}><X size={12} /> 취소</button>
                </div>
              ) : (
                <button type="button" onClick={() => beginStudentEdit(s)} style={{ ...styles.secondaryBtn, padding: "6px 10px", fontSize: 12 }}>직접 수정</button>
              )}
            </td>
          </tr>
        );
      })}</tbody>
    </table>
  );

  return (
    <div style={styles.infoBox}>
      <div style={{ fontWeight: 700, marginBottom: 10, display: "flex", alignItems: "center", gap: 6 }}><Eye size={15} /> 현재 저장된 출석부 (실제 반영된 데이터)</div>
      <div style={styles.statGrid}>
        <StatCard label="전체 학생" value={Object.keys(roster).length} unit="명" />
        <StatCard label="반 수" value={byClass.filter(([cls]) => cls !== "미입력/확인필요").length} unit="개" />
        <StatCard label="개설 과목·그룹" value={bySubject.length} unit="개" />
        {missingInfoCount > 0 && <StatCard label="반·번호 확인 필요" value={missingInfoCount} unit="명" />}
      </div>
      {missingInfoCount > 0 && (
        <div style={{ ...styles.infoBox, padding: "10px 12px", marginBottom: 12, background: "#fff7f5", borderColor: "#f3c7bf", color: "#8f2f24", fontSize: 12.5, lineHeight: 1.55 }}>
          <b>반·번호가 누락되거나 잘못 인식된 학생이 {missingInfoCount}명 있습니다.</b> 아래 표의 <b>직접 수정</b>을 눌러 반과 번호를 입력하면 실제 저장된 출석부에 바로 반영됩니다. 학번과 이름, 이동수업 과목 정보는 그대로 유지됩니다.
        </div>
      )}
      <div style={{ display: "flex", gap: 6, marginBottom: 10 }}>
        <button style={{ ...styles.classChip, ...(tab === "class" ? styles.classChipActive : {}) }} onClick={() => setTab("class")}>반별 명단</button>
        <button style={{ ...styles.classChip, ...(tab === "subject" ? styles.classChipActive : {}) }} onClick={() => setTab("subject")}>과목·그룹별 명단</button>
      </div>
      {tab === "class" && (
        <div>
          <div style={styles.classChips}>{byClass.map(([cls, list]) => <button key={cls} onClick={() => setSelectedClass(cls)} style={{ ...styles.classChip, ...(selectedClass === cls ? styles.classChipActive : {}), ...(cls === "미입력/확인필요" ? { borderColor: "#d92d20", color: "#b42318", fontWeight: 800 } : {}) }}>{cls === "미입력/확인필요" ? `확인 필요 (${list.length}명)` : `${cls}반 (${list.length}명)`}</button>)}</div>
          {selectedClass && <div style={{ maxHeight: 360, overflowY: "auto" }}>{renderStudentTable(byClass.find(([c]) => c === selectedClass)?.[1] || [])}</div>}
        </div>
      )}
      {tab === "subject" && (
        <div>
          <select value={selectedSubjectKey || ""} onChange={e => setSelectedSubjectKey(e.target.value)} style={{ ...styles.loginInput, marginBottom: 10, width: "100%" }}>
            {bySubject.map(([key, list]) => <option key={key} value={key}>{key} — {list.length}명</option>)}
          </select>
          {selectedSubjectKey && <div style={{ maxHeight: 360, overflowY: "auto" }}>{renderStudentTable(bySubject.find(([k]) => k === selectedSubjectKey)?.[1] || [])}</div>}
        </div>
      )}
    </div>
  );
}

/* ---------- spreadsheet-style editable grid with native paste ---------- */
function EditableTimetableGrid({ grid, setGrid }) {
  const handlePaste = (e, dayIdx, periodIdx) => {
    const rows = clipboardToGrid(e);
    if (!rows) return; // let default paste happen (single cell text)
    e.preventDefault();
    setGrid(g => {
      const copy = {}; DAYS.forEach(d => { copy[d] = [...g[d]]; });
      rows.forEach((rowCells, ri) => {
        const p = periodIdx + ri;
        if (p > 6) return;
        rowCells.forEach((val, ci) => {
          const d = dayIdx + ci;
          if (d > 4) return;
          const v = (val || "").trim();
          copy[DAYS[d]][p] = v && v !== "-" ? v : null;
        });
      });
      return copy;
    });
  };
  const lightWeek = getUiMode() === "light-new";
  return (
    <table className={lightWeek ? "kd-tt-source" : "kd-work-table kd-grid-editor"} style={styles.editTable}>
      <colgroup><col style={{ width: "13%" }} />{DAYS.map(d => <col key={d} style={{ width: "17.4%" }} />)}</colgroup>
      <thead><tr><th style={styles.thPeriod}>교시</th>{DAYS.map(d => <th key={d} style={styles.th}>{d}</th>)}</tr></thead>
      <tbody>
        {PERIODS.map((p, pi) => (
          <tr key={p}>
            <td style={styles.tdPeriod}>{p}교시</td>
            {DAYS.map((day, di) => (
              <td key={day} data-tt-subject={lightWeek ? grid[day][pi] : undefined} style={styles.tdEdit}>
                <input
                  aria-label={`${day}요일 ${p}교시`}
                  value={grid[day][pi] || ""}
                  onChange={e => setGrid(g => { const c = { ...g, [day]: [...g[day]] }; c[day][pi] = e.target.value || null; return c; })}
                  onPaste={e => handlePaste(e, di, pi)}
                  style={styles.cellInput}
                  placeholder="-"
                />
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function AdminTimetable({ scopeKey, db, persist, showToast, timetables, grade, enrollments, abbrevMap, persistAbbrev, onNextStep }) {
  const fileRef = useRef(null);
  const [busy, setBusy] = useState(false);
  const [applied, setApplied] = useState(false);
  const [pasteClass, setPasteClass] = useState("");
  const [pasteGrid, setPasteGrid] = useState(null);
  const [filePreview, setFilePreview] = useState(null);
  const [editing, setEditing] = useState(null);

  const [skipped, setSkipped] = useState([]);
  const changes = useMemo(() => timetableChanges(timetables, pasteGrid ? { [pasteClass]: pasteGrid } : filePreview),
    [timetables, pasteClass, pasteGrid, filePreview]);
  const changeSummary = <div role="status" style={{ whiteSpace: "pre-line", lineHeight: 1.7, margin: "10px 0" }}>
    {skipped.length > 0 && filePreview && <div><strong>빈 시트 제외</strong> · {skipped.join(", ")}반 기존 시간표를 유지합니다.</div>}
    {changes.error || changes.summary}
  </div>;
  const handleFile = async (file) => {
    if (pasteGrid || busy) return;
    setBusy(true);
    setFilePreview(null);
    setApplied(false);
    setSkipped([]);
    try {
      assertGradeYear(file.name,WORK_YEAR);
      const buf = await file.arrayBuffer();
      let result;
      if (/\.hwp$/i.test(file.name)) {
        const byGrade = parseHwpTimetables(buf);
        result = byGrade[grade] || {};
        if (!Object.keys(result).length) { showToast(`한글 파일에서 ${grade}학년 시간표를 찾지 못했습니다. (파일에 있는 학년: ${Object.keys(byGrade).join(", ") || "없음"})`, "error"); setBusy(false); return; }
      } else if (/\.pdf$/i.test(file.name)) {
        const parsedPdf = await parsePdfTimetables(buf);
        const byGrade = parsedPdf.byGrade || {};
        result = byGrade[grade] || {};
        if (!Object.keys(result).length) { showToast(`PDF에서 ${grade}학년 시간표를 찾지 못했습니다. (파일에 있는 학년: ${Object.keys(byGrade).join(", ") || "없음"})`, "error"); setBusy(false); return; }
        if (parsedPdf.failures?.length) console.warn("PDF 시간표 일부 페이지 인식 경고", parsedPdf.failures);
      } else {
        const XLSX = await loadXLSX();
        const parsed = parseTimetableWorkbook(XLSX, XLSX.read(buf, { type: "array" }), WORK_YEAR);
        result = parsed.grids;
        setSkipped(parsed.skipped);
      }
      const check = timetableChanges(timetables, result);
      if (check.error) throw new Error(check.error);
      setFilePreview(result); setEditing(Object.keys(result).sort((a, b) => a - b)[0]);
      showToast(`${Object.keys(result).length}개 반 시간표를 인식했습니다. 반영 전 미리보기를 확인해주세요.`, "success");
    } catch (e) { showToast(`실패했습니다. (${e.message})`, "error"); console.error(e); } finally { setBusy(false); }
  };

  const startPasteEntry = () => {
    if (busy || filePreview || pasteGrid) return;
    if (!validRoom(pasteClass)) { showToast("반 번호는 1~30 사이의 정수로 입력하세요.", "error"); return; }
    const room = String(Number(pasteClass));
    setPasteClass(room);
    setApplied(false);
    const existing = timetables[room];
    setPasteGrid(existing ? JSON.parse(JSON.stringify(existing)) : emptyGrid());
  };

  const commitAny = async (gridsMap) => {
    if (busy) return false;
    const check = timetableChanges(timetables, gridsMap);
    if (check.error) { showToast(check.error, "error"); return false; }
    if (!window.confirm(`${WORK_YEAR}학년도 ${scopeLabel(scopeKey)} 시간표를 반영할까요?\n${check.summary}`)) return false;
    setBusy(true);
    try { return await saveGrids(check.grids); }
    finally { setBusy(false); }
  };

  const saveGrids = async (gridsMap) => {
    const merged = { ...(db.timetables[scopeKey] || {}), ...gridsMap };
    const ok = await persist({ timetables: { ...db.timetables, [scopeKey]: merged }, meta: { ...db.meta, [scopeKey]: { ...db.meta[scopeKey], updatedAt: new Date().toISOString() } } });
    if (!ok) return false;
    const used = new Set();
    Object.values(merged).forEach(g => DAYS.forEach(d => (g[d] || []).forEach(c => { if (isMoveSlot(c)) used.add(moveSlotAbbrev(c)); })));
    const subjects = new Set(); Object.values(enrollments).forEach(l => l.forEach(c => subjects.add(c.subject)));
    const missing = Array.from(used).filter(a => !abbrevMap[a]);
    if (missing.length && subjects.size) {
      const sug = suggestAbbrevMapping(missing, Array.from(subjects));
      if (Object.keys(sug).length) { await persistAbbrev(grade, { ...abbrevMap, ...sug }); showToast("저장했습니다.", "success"); return true; }
    }
    showToast("저장했습니다.", "success");
    return true;
  };

  const applyFilePreview = async () => { if (await commitAny(filePreview)) { setFilePreview(null); setApplied(true); } };
  const applyPasteGrid = async () => { if (await commitAny({ [pasteClass.trim()]: pasteGrid })) { setPasteGrid(null); setPasteClass(""); setApplied(true); } };

  const updFilePreviewCell = (cls, day, pi, v) => setFilePreview(p => { const c = { ...p }; c[cls] = { ...c[cls], [day]: [...c[cls][day]] }; c[cls][day][pi] = v || null; return c; });

  return (
    <div>
      <UploadStageBar stage={filePreview || pasteGrid ? 2 : applied ? 3 : 1} />
      {applied && !filePreview && !pasteGrid && isNewUi() && <div className="kdn-upload-done"><span><b>학급 시간표를 반영했습니다.</b> 약어 매핑을 확인한 뒤 검증하세요.</span>{onNextStep && <button type="button" onClick={onNextStep}>다음: 약어 매핑 ›</button>}</div>}
      <div className={filePreview && isNewUi() ? "kdn-upload-box is-collapsed" : "kdn-upload-box"} style={styles.uploadBox}>
        <FileText size={22} color="#8a8578" />
        <div style={{ fontWeight: 700, marginTop: 8 }}>학급 시간표 업로드 (PDF .pdf / 한글 .hwp / 엑셀 .xlsx)</div>
        <div className="kd-file-limit">KDTIME에서 인쇄한 PDF는 다시 등록할 수 없습니다.</div>
        <details className="kd-file-rules">
          <summary>PDF·한글·엑셀 작성 기준</summary>
          <div><b>한컴 PDF</b>　쪽마다 ‘N학년 N반 시간표’ 제목과 표가 있어야 합니다.</div>
          <div><b>한글</b>　‘N학년 N반 시간표’ 제목과 표가 있는 HWP 파일을 사용합니다.</div>
          <div><b>엑셀</b>　시트 이름은 반 번호입니다. 첫 행에 ‘교시 월 화 수 목 금’, 2~8행에 1~7교시를 넣습니다.</div>
        </details>
        <input ref={fileRef} type="file" accept=".pdf,.hwp,.xlsx,.xls" style={{ display: "none" }} onChange={e => { const file = e.target.files?.[0]; if (file) handleFile(file); e.target.value = ""; }} />
        <button style={styles.uploadBtn} onClick={() => fileRef.current.click()} disabled={busy || !!pasteGrid}>{busy ? <Loader2 size={14} className="spin" /> : <Upload size={14} />}{busy ? "분석 중…" : "파일 선택"}</button>
      </div>

      {filePreview && (
        <div style={styles.previewBox}>
          <div style={{ fontWeight: 700, marginBottom: 8 }}>파일에서 인식된 반: {Object.keys(filePreview).sort((a, b) => a - b).join(", ")}반 (반영 전 미리보기)</div>
          <div style={styles.classChips}>{Object.keys(filePreview).sort((a, b) => a - b).map(c => <button key={c} onClick={() => setEditing(c)} style={{ ...styles.classChip, ...(editing === c ? styles.classChipActive : {}) }}>{c}반</button>)}</div>
          {changeSummary}
          {editing && filePreview[editing] && (
            <table className="kd-work-table" style={styles.editTable}>
              <colgroup><col style={{ width: "13%" }} />{DAYS.map(d => <col key={d} style={{ width: "17.4%" }} />)}</colgroup>
              <thead><tr><th style={styles.thPeriod}>교시</th>{DAYS.map(d => <th key={d} style={styles.th}>{d}</th>)}</tr></thead>
              <tbody>{PERIODS.map((p, pi) => <tr key={p}><td style={styles.tdPeriod}>{p}교시</td>{DAYS.map(day => <td key={day} style={styles.tdEdit}><input aria-label={`${editing}반 ${day}요일 ${p}교시`} disabled={busy} value={filePreview[editing][day][pi] || ""} onChange={e => updFilePreviewCell(editing, day, pi, e.target.value)} style={styles.cellInput} placeholder="-" /></td>)}</tr>)}</tbody>
            </table>
          )}
          <div style={{ display: "flex", gap: 8, marginTop: 12 }}><button style={styles.primaryBtn} disabled={busy || !!changes.error} onClick={applyFilePreview}><Save size={14} /> 반영하기 (약어 자동매핑 포함)</button><button style={styles.secondaryBtn} disabled={busy} onClick={() => setFilePreview(null)}>취소</button></div>
        </div>
      )}

      <div style={styles.pasteBox}>
        <div style={{ fontWeight: 700, fontSize: 13, marginBottom: 8 }}>표 붙여넣기로 등록 (엑셀·한글에서 표를 복사해 아래 표에 그대로 붙여넣기)</div>
        <div style={{ fontSize: 12, color: "#8a8578", marginBottom: 8 }}>반 번호를 입력하고 "시작"을 누르면 빈 시간표 칸이 나타납니다. 첫 칸(월요일 1교시)을 클릭한 뒤, 엑셀·한글에서 복사한 표를 그대로 붙여넣으면(Ctrl+V) 내용이 칸마다 자동으로 채워집니다.</div>
        <div style={{ display: "flex", gap: 8, marginBottom: 8, alignItems: "center" }}>
          <span style={{ fontSize: 12.5, color: "#8a8578" }}>반 번호:</span>
          <input disabled={busy || !!pasteGrid || !!filePreview} inputMode="numeric" aria-label="붙여넣을 반 번호" value={pasteClass} onChange={e => setPasteClass(e.target.value)} placeholder="예: 4" style={{ ...styles.cellInput, border: `1px solid ${COLORS.line}`, width: 70, borderRadius: 6 }} />
          {pasteGrid ? <span>편집 중인 반은 고정됩니다. 다른 반은 취소 후 열어 주세요.</span> :
            <button disabled={busy || !!filePreview || !validRoom(pasteClass)} style={styles.secondaryBtn} onClick={startPasteEntry}>시작</button>}
        </div>
        {pasteGrid && (
          <>
            {changeSummary}
            <fieldset disabled={busy} style={{margin:0,padding:0,border:0,minWidth:0}}><EditableTimetableGrid grid={pasteGrid} setGrid={setPasteGrid} /></fieldset>
            <div style={{ display: "flex", gap: 8, marginTop: 12 }}><button style={styles.primaryBtn} disabled={busy || !!changes.error} onClick={applyPasteGrid}><Save size={14} /> {pasteClass}반 시간표 반영</button><button style={styles.secondaryBtn} disabled={busy} onClick={() => setPasteGrid(null)}>취소</button></div>
          </>
        )}
      </div>

      {!filePreview && !pasteGrid && (
        <div style={styles.infoBox}>
          <div style={{ fontWeight: 700, marginBottom: 10, display: "flex", alignItems: "center", gap: 6 }}><Eye size={15} /> 현재 등록된 학급 시간표</div>
          <CurrentTimetableViewer timetables={timetables} />
          {Object.keys(timetables).length > 0 && <button style={styles.dangerBtn} onClick={async () => { if (!window.confirm(`${scopeLabel(scopeKey)} ${Object.keys(timetables).length}개 반의 시간표를 모두 삭제할까요?`)) return; const ok = await persist({ timetables: { ...db.timetables, [scopeKey]: {} } }); if (ok) showToast("시간표를 삭제했습니다.", "success"); }}><Trash2 size={14} /> 시간표 삭제</button>}
        </div>
      )}

      {!filePreview && !pasteGrid && Object.keys(timetables).length > 0 && (
        <RoomNameEditor scopeKey={scopeKey} db={db} persist={persist} showToast={showToast} timetables={timetables} />
      )}
    </div>
  );
}

function RoomNameEditor({ scopeKey, db, persist, showToast, timetables }) {
  const classes = Object.keys(timetables).sort((a, b) => a - b);
  const [rows, setRows] = useState(() => classes.map(c => [c, (db.roomNames[scopeKey] || {})[c] || ""]));
  const prevScopeRef = useRef(scopeKey);
  useEffect(() => {
    if (prevScopeRef.current !== scopeKey) {
      prevScopeRef.current = scopeKey;
      setRows(classes.map(c => [c, (db.roomNames[scopeKey] || {})[c] || ""]));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scopeKey]);

  const save = async () => {
    const current = db.roomNames[scopeKey] || {};
    const map = { ...current };
    rows.forEach(([c, label]) => { if (label.trim()) map[c] = label.trim(); else delete map[c]; });
    const ok = await persist({ roomNames: { ...db.roomNames, [scopeKey]: map } });
    if (ok) showToast("저장했습니다.", "success");
  };

  return (
    <div style={styles.infoBox}>
      <div style={{ fontWeight: 700, marginBottom: 6 }}>특별실 명칭 지정</div>
      <div style={{ fontSize: 12, color: "#8a8578", marginBottom: 10 }}>실제 학급이 아닌 이동수업 전용실(예: 11반 → 인문사회교과실2)처럼, 시간표에 표시될 이름을 반별로 바꿀 수 있습니다. 비워두면 "N반"으로 표시됩니다.</div>
      <table className="kd-work-table" style={styles.editTable}>
        <thead><tr><th style={styles.th}>반 번호</th><th style={styles.th}>표시될 이름</th></tr></thead>
        <tbody>
          {rows.map(([c, label], i) => (
            <tr key={c}>
              <td style={styles.tdReadonly}>{c}반</td>
              <td style={styles.tdEdit}><input value={label} onChange={e => setRows(rs => { const copy = [...rs]; copy[i] = [c, e.target.value]; return copy; })} style={styles.cellInput} placeholder={`${c}반`} /></td>
            </tr>
          ))}
        </tbody>
      </table>
      <button style={{ ...styles.primaryBtn, marginTop: 10 }} onClick={save}><Save size={14} /> 저장</button>
    </div>
  );
}

function AdminAbbrev({ abbrevMap, persistAbbrev, showToast, db, grade }) {
  const [rows, setRows] = useState(Object.entries(abbrevMap));
  useEffect(() => { setRows(Object.entries(abbrevMap)); }, [abbrevMap]);
  const used = useMemo(() => {
    const s = new Set();
    Object.entries(db.timetables || {}).forEach(([sk, sc]) => {
      if (!sk.startsWith(grade + "-")) return;
      Object.values(sc).forEach(g => DAYS.forEach(d => (g[d] || []).forEach(c => { if (isMoveSlot(c)) s.add(moveSlotAbbrev(c)); })));
    });
    return s;
  }, [db, grade]);
  const missing = Array.from(used).filter(a => !abbrevMap[a]);
  const autoFill = async () => {
    const subjects = new Set();
    Object.entries(db.enrollments || {}).forEach(([sk, sc]) => { if (sk.startsWith(grade + "-")) Object.values(sc).forEach(l => l.forEach(c => subjects.add(c.subject))); });
    if (!subjects.size) { showToast("먼저 이동수업 명단을 업로드해주세요.", "error"); return; }
    const sug = suggestAbbrevMapping(missing, Array.from(subjects));
    if (!Object.keys(sug).length) { showToast("자동으로 매칭할 수 있는 항목이 없습니다.", "error"); return; }
    const ok = await persistAbbrev(grade, { ...abbrevMap, ...sug });
    if (ok) showToast(`${Object.keys(sug).length}개 약어를 자동 매핑했습니다.`, "success");
  };
  const save = async () => { const m = {}; rows.forEach(([k, v]) => { if (k.trim()) m[k.trim()] = v.trim(); }); const ok = await persistAbbrev(grade, m); if (ok) showToast("저장했습니다.", "success"); };
  return (
    <div>
      <div style={styles.infoBox}><div style={{ fontSize: 12.5, color: "#5c574a" }}>이 매핑은 {grade}학년의 1학기·2학기에 공통 적용됩니다. (다른 학년과는 별도로 관리됩니다)</div></div>
      {missing.length > 0 && (
        <div style={styles.warnBanner}>
          <AlertTriangle size={14} /> 매핑 없는 약어: {missing.join(", ")}
          <button style={{ ...styles.secondaryBtn, padding: "4px 10px", fontSize: 11.5, marginLeft: "auto" }} onClick={autoFill}>자동 매핑</button>
        </div>
      )}
      <table className="kd-work-table" style={styles.editTable}>
        <thead><tr><th style={styles.th}>약어</th><th style={styles.th}>정식 과목명</th><th style={{ ...styles.th, width: 40 }}></th></tr></thead>
        <tbody>{rows.map(([k, v], i) => <tr key={i}><td style={styles.tdEdit}><input value={k} onChange={e => setRows(rs => { const c = [...rs]; c[i] = [e.target.value, v]; return c; })} style={styles.cellInput} /></td><td style={styles.tdEdit}><input value={v} onChange={e => setRows(rs => { const c = [...rs]; c[i] = [k, e.target.value]; return c; })} style={styles.cellInput} /></td><td style={styles.tdEdit}><button style={styles.iconBtn} onClick={() => setRows(rs => rs.filter((_, x) => x !== i))}><X size={14} /></button></td></tr>)}</tbody>
      </table>
      <div style={{ display: "flex", gap: 8, marginTop: 10 }}><button style={styles.secondaryBtn} onClick={() => setRows(rs => [...rs, ["", ""]])}>+ 행 추가</button><button style={styles.primaryBtn} onClick={save}><Save size={14} /> 저장</button></div>
    </div>
  );
}

function ImeSafeInput({ value, onValueChange, ...props }) {
  const [draft, setDraft] = useState(String(value ?? ""));
  const composingRef = useRef(false);
  const inputRef = useRef(null);

  useEffect(() => {
    if (!composingRef.current && document.activeElement !== inputRef.current) setDraft(String(value ?? ""));
  }, [value]);

  return (
    <input
      {...props}
      ref={inputRef}
      value={draft}
      lang="ko"
      onCompositionStart={() => { composingRef.current = true; }}
      onCompositionEnd={event => {
        composingRef.current = false;
        const next = event.currentTarget.value;
        setDraft(next);
        onValueChange(next);
      }}
      onChange={event => {
        const next = event.target.value;
        setDraft(next);
        if (!composingRef.current) onValueChange(next);
      }}
      onBlur={() => onValueChange(draft)}
    />
  );
}

function AdminAccounts({ accounts, persistAccounts, showToast, db, grade, scopeKey, semester, onViewAs, staffGuard }) {
  const normalizeTeachers = list => (list || []).map(teacher => applyAutomaticTeacherAccess(teacher, teacherRoleGrade(teacher) || grade));
  const [admins, setAdmins] = useState(accounts.admin);
  const [departments, setDepartments] = useState(() => (accounts.departments || []).map(item => ({
    ...item,
    gradeAccessGrades: normalizeGradeAccessList(item.gradeAccessGrades),
    timetableAccessGrades: normalizeGradeAccessList(item.timetableAccessGrades),
  })));
  const [teachers, setTeachers] = useState(() => normalizeTeachers(accounts.teacher));
  const [teacherSearch, setTeacherSearch] = useState("");
  const [teacherRoleFilter, setTeacherRoleFilter] = useState("all");
  const accountsDirty = JSON.stringify(teachers) !== JSON.stringify(normalizeTeachers(accounts.teacher))
    || JSON.stringify(admins) !== JSON.stringify(accounts.admin)
    || JSON.stringify(departments.map(item => ({ ...item, gradeAccessGrades: normalizeGradeAccessList(item.gradeAccessGrades), timetableAccessGrades: normalizeGradeAccessList(item.timetableAccessGrades) }))) !== JSON.stringify((accounts.departments || []).map(item => ({ ...item, gradeAccessGrades: normalizeGradeAccessList(item.gradeAccessGrades), timetableAccessGrades: normalizeGradeAccessList(item.timetableAccessGrades) })));
  const revert = () => {
    setAdmins(accounts.admin);
    setDepartments((accounts.departments || []).map(item => ({
      ...item,
      gradeAccessGrades: normalizeGradeAccessList(item.gradeAccessGrades),
      timetableAccessGrades: normalizeGradeAccessList(item.timetableAccessGrades),
    })));
    setTeachers(normalizeTeachers(accounts.teacher));
  };
  useEffect(revert, [accounts]); // eslint-disable-line

  const save = async () => {
    const cleanAdmins = list => list.filter(item => item.id.trim() && item.pw).map(item => ({ id: item.id.trim(), pw: item.pw, permissions: item.permissions || [] }));
    const cleanDepartments = list => list.filter(item => String(item.id || "").trim() && item.pw).map(item => ({
      name: String(item.name || "").trim() || "부서 계정",
      id: String(item.id || "").trim(),
      pw: item.pw,
      gradeAccessGrades: normalizeGradeAccessList(item.gradeAccessGrades),
      timetableAccessGrades: normalizeGradeAccessList(item.timetableAccessGrades),
    }));
    const cleanTeacher = teacher => {
      const normalized = applyAutomaticTeacherAccess(teacher, grade);
      // 바로가기 등 다른 화면이 계정에 저장한 값은 그대로 두고 아래 항목만 정리합니다.
      const { studentGradeAccessGrades, studentTimetableAccessGrades, ...rest } = normalized; // eslint-disable-line no-unused-vars
      return {
        ...rest,
        id: normalized.id.trim(), pw: normalized.pw, name: (normalized.name || "").trim(),
        teacherRole: normalized.teacherRole, roleGrade: normalized.roleGrade,
        homeroomClass: normalized.homeroomClass || "",
        gradeAccessGrades: normalized.gradeAccessGrades,
        timetableAccessGrades: normalized.timetableAccessGrades,
        assignments: (normalized.assignments || []).filter(assignment => String(assignment?.subject || "").trim()).map(assignment => ({ ...assignment, subject: String(assignment.subject).trim(), targets: String(assignment.targets || "").trim() || "전체" })),
      };
    };
    const cleanTeachers = list => list.filter(teacher => String(teacher.id || "").trim() && teacher.pw).map(cleanTeacher);
    // 합칠 때의 기준: 이 화면이 받은 계정을 같은 방식으로 정리한 것(안 바꾼 선생님은 최신본 유지)
    const base = { ...accounts, admin: cleanAdmins(accounts.admin || []), departments: cleanDepartments(accounts.departments || []), teacher: cleanTeachers(normalizeTeachers(accounts.teacher)) };
    const ok = await persistAccounts({
      admin: cleanAdmins(admins), classView: accounts.classView || [], departments: cleanDepartments(departments), teacher: cleanTeachers(teachers),
      teacherPending: accounts.teacherPending || [], monitors: accounts.monitors || [], students: accounts.students || [],
    }, { base });
    if (ok) showToast("저장했습니다.", "success");
    return ok;
  };

  // 전체 초기화: 같은 비밀번호 하나로 바꾸지 않고 계정마다 다른 코드로 바꾼 뒤 목록 파일을 내려받습니다.
  const resetAll = async () => {
    if (!window.confirm("관리자·부서·선생님 계정의 비밀번호를 모두 계정마다 다른 새 코드로 바꿀까요? 바뀐 목록 파일이 내려받아져요. 각자에게 직접 전달해 주세요.")) return;
    const issued = [];
    const withCode = kindLabel => item => { const pw = randomInitialPassword(); issued.push([kindLabel, item.name || "", item.id || "", pw]); return { ...item, pw }; };
    const nextAdmins = admins.map(withCode("관리자"));
    const nextDepartments = departments.map(withCode("부서"));
    const nextTeachers = teachers.map(withCode("선생님"));
    const ok = await persistAccounts({
      admin: nextAdmins, classView: accounts.classView || [], departments: nextDepartments, teacher: nextTeachers,
      teacherPending: accounts.teacherPending || [], monitors: accounts.monitors || [], students: accounts.students || [],
    });
    if (ok) {
      showToast(`비밀번호 ${issued.length}개를 새 코드로 바꿨어요. 목록 파일을 내려받아요.`, "success");
      await downloadPasswordList([["구분", "이름", "아이디", "새 비밀번호"], ...issued], "계정_새비밀번호");
    }
  };

  const approve = async req => {
    const approved = applyAutomaticTeacherAccess({
      ...req,
      teacherRole: req.teacherRole || (req.homeroomClass ? "homeroom" : "other"),
      roleGrade: req.roleGrade || grade,
    }, grade);
    const newTeachers = [...teachers, approved];
    const newPending = (accounts.teacherPending || []).filter(item => item.id !== req.id);
    const ok = await persistAccounts({
      admin: accounts.admin, classView: accounts.classView, departments: accounts.departments || [], teacher: newTeachers,
      teacherPending: newPending, monitors: accounts.monitors || [], students: accounts.students || [],
    });
    if (ok) { await clearSignup(req.id); showToast(`${req.name} 선생님 계정을 승인했습니다.`, "success"); }
    return ok;
  };
  // 서버가 받은 가입 신청 목록에서도 지웁니다.
  const clearSignup = id => updateStorage("kd_teacher_signups", [], list => (Array.isArray(list) ? list.filter(item => String(item?.id) !== String(id)) : [])).catch(() => null);
  const reject = async req => {
    const newPending = (accounts.teacherPending || []).filter(item => item.id !== req.id);
    const ok = await persistAccounts({ ...accounts, teacherPending: newPending });
    if (ok) { await clearSignup(req.id); showToast("가입 신청을 거절했습니다.", "success"); }
    return ok;
  };

  const addTeacher = () => setTeachers(current => [...current, applyAutomaticTeacherAccess({
    name: "", id: "", pw: "", teacherRole: "other", roleGrade: grade,
    homeroomClass: "", gradeAccessGrades: [], timetableAccessGrades: [],
    assignments: [{ kind: "elective", subject: "", targets: "" }],
  }, grade)]);
  const updateTeacherField = (index, key, value) => setTeachers(current => current.map((teacher, itemIndex) => (
    itemIndex === index ? { ...teacher, [key]: value } : teacher
  )));
  const updateTeacherRole = (index, role) => setTeachers(current => current.map((teacher, itemIndex) => {
    if (itemIndex !== index) return teacher;
    return applyAutomaticTeacherAccess({
      ...teacher, teacherRole: role, roleGrade: teacher.roleGrade || grade,
      homeroomClass: role === "homeroom" ? teacher.homeroomClass : "",
    }, teacher.roleGrade || grade);
  }));
  const toggleTeacherAccess = (index, field, gradeKey) => setTeachers(current => current.map((teacher, itemIndex) => {
    if (itemIndex !== index) return teacher;
    const values = normalizeGradeAccessList(teacher[field]);
    return { ...teacher, [field]: values.includes(gradeKey) ? values.filter(item => item !== gradeKey) : [...values, gradeKey] };
  }));
  const addDepartment = () => setDepartments(current => [...current, {
    name: "", id: "", pw: randomInitialPassword(), gradeAccessGrades: [], timetableAccessGrades: [],
  }]);
  const updateDepartmentField = (index, field, value) => setDepartments(current => current.map((item, itemIndex) => (
    itemIndex === index ? { ...item, [field]: value } : item
  )));
  const toggleDepartmentAccess = (index, field, gradeKey) => setDepartments(current => current.map((item, itemIndex) => {
    if (itemIndex !== index) return item;
    const values = normalizeGradeAccessList(item[field]);
    return { ...item, [field]: values.includes(gradeKey) ? values.filter(value => value !== gradeKey) : [...values, gradeKey] };
  }));

  const teacherFileRef = useRef(null);
  const [teacherUploadBusy, setTeacherUploadBusy] = useState(false);
  const downloadTeacherAccountTemplate = async () => {
    try {
      const XLSX = await loadXLSX();
      const workbook = XLSX.utils.book_new();
      const sheet = XLSX.utils.aoa_to_sheet([
        ["이름", "아이디", "비밀번호", "학교역할", "담당학년", "담임반", "성적조회학년", "시간표조회학년", "담당과목", "대상반"],
      ]);
      sheet["!cols"] = [14,16,14,13,10,10,16,16,18,16].map(width => ({ wch: width }));
      XLSX.utils.book_append_sheet(workbook, sheet, "선생님 계정");
      const guide = XLSX.utils.aoa_to_sheet([
        ["학교역할", "학급담임 / 학년부장 / 교과담임 중 하나"],
        ["권한 학년", "여러 학년은 1,2처럼 쉼표로 구분"],
        ["담당과목·대상반", "같은 아이디를 여러 행에 입력하면 담당과목을 합쳐 등록"],
        ["비밀번호", "비워 두면 선생님마다 다른 8자리 코드가 자동으로 만들어지고, 등록 뒤 '초기 비밀번호 목록' 파일이 내려받아져요."],
      ]);
      guide["!cols"] = [{ wch: 22 }, { wch: 62 }];
      XLSX.utils.book_append_sheet(workbook, guide, "작성 안내");
      XLSX.writeFile(workbook, "선생님_계정_업로드양식.xlsx");
      showToast("선생님 계정 업로드 양식 다운로드를 시작했습니다.", "success");
    } catch (error) {
      showToast(`양식 생성 실패: ${error?.message || error}`, "error");
    }
  };
  const handleTeacherExcel = async file => {
    let imported = 0;
    setTeacherUploadBusy(true);
    try {
      const XLSX = await loadXLSX();
      const workbook = XLSX.read(await file.arrayBuffer(), { type: "array" });
      const rows = XLSX.utils.sheet_to_json(workbook.Sheets[workbook.SheetNames[0]], { header: 1, defval: null });
      const headerIndex = rows.findIndex(row => row && row.some(cell => ["이름", "아이디", "비밀번호"].includes(String(cell || "").trim())));
      if (headerIndex === -1) { showToast('첫 행에 "이름", "아이디", "비밀번호" 열 헤더가 있어야 합니다.', "error"); setTeacherUploadBusy(false); return; }
      const indexes = {};
      rows[headerIndex].forEach((header, index) => { if (header) indexes[String(header).trim()] = index; });
      if (indexes["이름"] == null || indexes["아이디"] == null || indexes["비밀번호"] == null) {
        showToast('"이름", "아이디", "비밀번호" 열을 모두 찾지 못했습니다.', "error");
        setTeacherUploadBusy(false); return;
      }
      const cellText = (row, ...headers) => {
        const header = headers.find(name => indexes[name] != null);
        return header ? String(row[indexes[header]] ?? "").trim() : "";
      };
      const parseGradeList = value => Array.from(new Set(String(value || "")
        .split(/[,/\s]+/).map(item => item.replace(/학년/g, "").trim()).filter(item => GRADES.includes(item))));
      const parseRole = value => {
        const text = String(value || "").replace(/\s+/g, "");
        if (text.includes("학급담임") || text === "담임") return "homeroom";
        if (text.includes("학년부장") || text.includes("학년부")) return "gradeHead";
        return "other";
      };
      const parseClass = value => String(value || "").replace(/반/g, "").trim();
      const existingIds = new Set(teachers.map(teacher => String(teacher.id || "").trim()));
      const pendingById = new Map();
      const issuedPasswords = []; // 비밀번호 칸이 비어 자동으로 만든 코드
      for (let rowIndex = headerIndex + 1; rowIndex < rows.length; rowIndex++) {
        const row = rows[rowIndex]; if (!row) continue;
        const name = cellText(row, "이름", "성명");
        const idString = cellText(row, "아이디", "ID", "계정");
        let pw = cellText(row, "비밀번호", "초기비밀번호", "패스워드");
        if (!name || !idString || existingIds.has(idString)) continue;
        if (!pw && !pendingById.has(idString)) { pw = randomInitialPassword(); issuedPasswords.push([name, idString, pw]); }
        const role = parseRole(cellText(row, "학교역할", "역할"));
        const roleGrade = parseGradeList(cellText(row, "담당학년", "역할학년", "학년"))[0] || grade;
        const subject = cellText(row, "담당과목", "과목");
        const targets = cellText(row, "대상반", "담당반", "반");
        const assignment = subject ? { kind: "elective", subject, targets: targets || "전체" } : null;
        if (pendingById.has(idString)) {
          const current = pendingById.get(idString);
          if (assignment && !current.assignments.some(item => item.subject === assignment.subject && item.targets === assignment.targets)) {
            current.assignments.push(assignment);
          }
          continue;
        }
        const teacher = applyAutomaticTeacherAccess({
          name, id: idString, pw, teacherRole: role, roleGrade,
          homeroomClass: role === "homeroom" ? parseClass(cellText(row, "담임반", "학급")) : "",
          gradeAccessGrades: parseGradeList(cellText(row, "성적조회학년", "성적권한학년")),
          timetableAccessGrades: parseGradeList(cellText(row, "시간표조회학년", "시간표권한학년")),
          assignments: assignment ? [assignment] : [],
        }, roleGrade);
        pendingById.set(idString, teacher);
      }
      const added = Array.from(pendingById.values());
      if (!added.length) { showToast("추가할 새 계정을 찾지 못했습니다. (아이디 중복 또는 필수값 누락)", "error"); setTeacherUploadBusy(false); return; }
      imported = added.length;
      setTeachers(current => [...current, ...added]);
      showToast(`${added.length}명의 선생님 계정을 추가했습니다. 역할·학년·담당 과목을 확인한 뒤 저장해주세요.${issuedPasswords.length ? " 자동으로 만든 초기 비밀번호 목록을 내려받아요." : ""}`, "success");
      if (issuedPasswords.length) await downloadPasswordList([["이름", "아이디", "초기 비밀번호"], ...issuedPasswords], "선생님_초기비밀번호");
    } catch (error) {
      showToast(`파일 오류: ${error.message}`, "error");
    }
    setTeacherUploadBusy(false);
    return imported;
  };

  if (isNewUi()) return <StaffDirectory
    accounts={accounts} guard={staffGuard} adminTabs={ADMIN_TABS}
    drafts={{admin:admins,departments,teacher:teachers,teacherPending:accounts.teacherPending||[]}}
    setters={{admin:setAdmins,departments:setDepartments,teacher:setTeachers}}
    classOptions={g=>extractClasses(db,`${g}-${semester}`)}
    renderAssignments={(item,change)=><AssignmentsEditor assignments={item.assignments||[]} setAssignments={change} db={db} scopeKey={scopeKey}
      semesterLabel={`${grade}학년 ${semester==="sem1"?"1학기":"2학기"}`}/>}
    {...{addTeacher,updateTeacherRole,accountsDirty,save,revert,resetAll,approve,reject,onViewAs,
      downloadTeacherAccountTemplate,handleTeacherExcel,teacherUploadBusy,showToast}}/>;

  const adminEntries = adminDirectory({admin:admins,teacher:teachers});
  const visibleTeachers = teachers
    .map((teacher, index) => ({ teacher, index }))
    .filter(({ teacher }) => {
      const query = teacherSearch.trim().toLowerCase();
      const role = normalizedTeacherRole(teacher);
      if (teacherRoleFilter !== "all" && role !== teacherRoleFilter) return false;
      if (!query) return true;
      return [teacher.name, teacher.id, TEACHER_ROLE_LABELS[role], ...(teacher.assignments || []).map(item => item.subject)]
        .filter(Boolean).join(" ").toLowerCase().includes(query);
    });

  return (
    <div>
      {!adminDirectory(accounts).length && <div style={styles.warnBanner}><AlertTriangle size={14} /> 관리자 계정이 없어 서버의 첫 관리자 비밀번호로 접속 중입니다. 지금 관리자 계정을 등록해 주세요.</div>}

      <SocialLinkCard showToast={showToast} />
      <div style={accountConsole.summaryGrid}>
        {[
          ["관리자", adminEntries.length, "전용·교사 겸임"],
          ["부서 계정", departments.length, "성적·시간표 개별 권한"],
          ["선생님", teachers.length, "역할 기반 권한"],
        ].map(([label, count, caption]) => (
          <div key={label} style={accountConsole.summaryCard}>
            <div style={accountConsole.summaryLabel}>{label}</div>
            <div style={accountConsole.summaryValue}>{count}</div>
            <div style={accountConsole.summaryCaption}>{caption}</div>
          </div>
        ))}
      </div>

      <div style={accountConsole.panel}>
        <div style={accountConsole.panelHeader}>
          <div>
            <div style={accountConsole.panelTitle}>관리자 계정</div>
            <div style={accountConsole.panelDescription}>교사 겸임 관리자의 권한은 아래 선생님 계정에서 설정하세요.</div>
          </div>
          <span style={accountConsole.count}>{adminEntries.length}개</span>
        </div>
        <AdminAccountTable list={admins} entries={adminEntries} setList={setAdmins} />
      </div>

      <div style={accountConsole.panel}>
        <div style={accountConsole.panelHeader}>
          <div>
            <div style={accountConsole.panelTitle}>부서별 성적·시간표 계정</div>
            <div style={accountConsole.panelDescription}>학년부·교육과정부·진로부 등 부서별 아이디를 만들고, 성적과 학생 시간표 권한을 학년별로 각각 부여합니다.</div>
          </div>
          <span style={accountConsole.count}>{departments.length}개</span>
        </div>
        {!departments.length && <div style={accountConsole.empty}>등록된 부서 계정이 없습니다.</div>}
        <div style={accountConsole.cardGrid}>
          {departments.map((department, index) => (
            <div key={`department-${index}`} style={accountConsole.accountCard}>
              <div style={accountConsole.identityRow}>
                <ImeSafeInput value={department.name || ""} onValueChange={value => updateDepartmentField(index, "name", value)} placeholder="부서명 (예: 2학년부)" style={accountConsole.input} autoComplete="off" spellCheck={false} />
                <button type="button" aria-label={`${department.name || index + 1} 부서 계정 삭제`} style={styles.iconBtn} onClick={() => setDepartments(current => current.filter((_, itemIndex) => itemIndex !== index))}><Trash2 size={14} /></button>
              </div>
              <div style={accountConsole.credentials}>
                <label style={accountConsole.field}><span>아이디</span><ImeSafeInput value={department.id || ""} onValueChange={value => updateDepartmentField(index, "id", value)} placeholder="영문·숫자 또는 한글 아이디" style={accountConsole.input} autoComplete="off" spellCheck={false} /></label>
                <label style={accountConsole.field}><span>비밀번호</span><ImeSafeInput value={pwShown(department.pw)} onValueChange={value => updateDepartmentField(index, "pw", pwInput(value, department.pw))} placeholder={pwHint(department.pw)} style={accountConsole.input} autoComplete="new-password" /></label>
              </div>
              <TeacherAccessMatrix teacher={department} index={index} onToggle={toggleDepartmentAccess} />
            </div>
          ))}
        </div>
        <button style={{ ...styles.secondaryBtn, marginTop: 10 }} onClick={addDepartment}>+ 부서 계정 추가</button>
      </div>

      {(accounts.teacherPending || []).length > 0 && (
        <div style={styles.infoBox}>
          <div style={{ fontWeight: 700, marginBottom: 6 }}>선생님 가입 승인 대기 ({accounts.teacherPending.length}건)</div>
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            {accounts.teacherPending.map((request, index) => (
              <div key={index} style={styles.issueRow}>
                <span style={{ fontWeight: 700 }}>{request.name}</span>
                <span style={{ color: "#8a8578", fontSize: 12 }}>({request.id})</span>
                <span style={{ fontSize: 12 }}>
                  {[
                    request.homeroomClass ? `학급담임(${request.roleGrade || grade}학년 ${request.homeroomClass}반)` : null,
                    (request.assignments || []).length > 0 ? (request.assignments || []).map(assignment => `${assignment.subject}(${assignment.targets})`).join(", ") : null,
                  ].filter(Boolean).join(" · ")}
                </span>
                <div style={{ display: "flex", gap: 6, marginLeft: "auto" }}>
                  <button style={{ ...styles.secondaryBtn, padding: "4px 10px", fontSize: 11.5 }} onClick={() => approve(request)}>승인</button>
                  <button style={{ ...styles.dangerBtn, padding: "4px 10px", fontSize: 11.5, marginTop: 0 }} onClick={() => reject(request)}>거절</button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <div style={accountConsole.panel}>
        <div style={accountConsole.panelHeader}>
          <div>
            <div style={accountConsole.panelTitle}>선생님 계정 및 학생정보 접근 권한</div>
            <div style={accountConsole.panelDescription}>학급담임·학년부장은 담당 학년 권한이 자동 부여되고, 교과담임 선생님은 필요한 권한만 직접 선택합니다.</div>
          </div>
          <span style={accountConsole.count}>{teachers.length}명</span>
        </div>
        <div style={{ fontSize: 12, color: "#8a8578", marginBottom: 10, lineHeight: 1.55 }}>
          학급담임과 학년부장은 지정 학년의 전체 학생 성적과 시간표 권한이 자동으로 부여됩니다. 교과담임 역할은 관리자가 학년별 성적·시간표 권한을 직접 체크해야 합니다.
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 12, padding: 10, border: `1px dashed ${COLORS.line}`, borderRadius: 8 }}>
          <FileSpreadsheet size={18} color="#8a8578" />
          <div style={{ fontSize: 11.5, color: "#8a8578", flex: 1 }}>엑셀 일괄 등록: 이름·아이디·비밀번호는 필수이며, 학교역할·담당학년·권한학년·담당과목도 함께 읽습니다. 같은 아이디를 여러 행에 입력하면 담당과목을 합쳐 등록합니다.</div>
          <input ref={teacherFileRef} type="file" accept=".xlsx,.xls" style={{ display: "none" }} onChange={event => event.target.files[0] && handleTeacherExcel(event.target.files[0])} />
          <div style={{display:"flex",gap:7,flexWrap:"wrap"}}><button type="button" style={styles.secondaryBtn} onClick={downloadTeacherAccountTemplate} disabled={teacherUploadBusy}><Download size={14}/>양식 다운로드</button><button style={styles.secondaryBtn} onClick={() => teacherFileRef.current.click()} disabled={teacherUploadBusy}>{teacherUploadBusy ? <Loader2 size={14} className="spin" /> : <Upload size={14} />} 엑셀 업로드</button></div>
        </div>
        <div style={accountConsole.teacherToolbar}>
          <div style={{ ...styles.searchBox, flex: "1 1 280px", marginBottom: 0 }}><Search size={15} color="#9a9589" /><input value={teacherSearch} onChange={event => setTeacherSearch(event.target.value)} placeholder="이름·아이디·담당과목 검색" style={styles.searchInput} /></div>
          <select value={teacherRoleFilter} onChange={event => setTeacherRoleFilter(event.target.value)} style={{ ...styles.cellInput, width: 140, border: `1px solid ${COLORS.line}`, borderRadius: 8, padding: "8px 10px" }}><option value="all">전체 역할</option><option value="homeroom">학급담임</option><option value="gradeHead">학년부장</option><option value="other">교과담임</option></select>
          <span style={accountConsole.count}>{visibleTeachers.length}/{teachers.length}명</span>
        </div>
        {!teachers.length && <div style={{ fontSize: 12, color: "#a39d8c", marginBottom: 8 }}>등록된 선생님 계정이 없습니다.</div>}
        {!!teachers.length && !visibleTeachers.length && <div style={accountConsole.empty}>검색 조건에 맞는 선생님이 없습니다.</div>}
        <div className="kda-tlist" style={{ display: "flex", flexDirection: "column", gap: 9 }}>
          {visibleTeachers.map(({ teacher, index }) => {
            const role = normalizedTeacherRole(teacher);
            const roleGrade = teacherRoleGrade(teacher);
            const roleScopeKey = `${roleGrade}-${semester}`;
            const classOptions = extractClasses(db, roleScopeKey);
            const automatic = role === "homeroom" || role === "gradeHead";
            return (
              <details key={`teacher-${index}`} style={accountConsole.teacherCard}>
                <summary style={accountConsole.teacherSummary}>
                  <span style={accountConsole.teacherAvatar}>{String(teacher.name || "?").slice(0, 1)}</span>
                  <span style={{ minWidth: 0, flex: 1, display:"grid", gap:3 }}><strong>{teacher.name || "이름 미입력"}</strong><small style={{display:"flex",gap:6,alignItems:"center",flexWrap:"wrap"}}><span style={accountConsole.idBadge}><b>ID</b><span>{teacher.id || "아이디 미입력"}</span></span><span>{TEACHER_ROLE_LABELS[role]}</span>{automatic && <span style={accountConsole.autoBadge}>{roleGrade}학년 자동 권한</span>}</small></span>
                  <span style={accountConsole.teacherSubjectSummary}>{(teacher.assignments || []).map(item => item.subject).filter(Boolean).slice(0, 3).join(" · ") || "담당과목 미지정"}</span>
                </summary>
                <div style={accountConsole.teacherBody}>
                <div style={{ display: "flex", gap: 8, marginBottom: 12, alignItems: "center", flexWrap: "wrap" }}>
                  <input value={teacher.name || ""} onChange={event => updateTeacherField(index, "name", event.target.value)} placeholder="이름" style={{ ...styles.cellInput, border: `1px solid ${COLORS.line}`, borderRadius: 6, flex: "1 1 130px" }} />
                  <input value={teacher.id || ""} onChange={event => updateTeacherField(index, "id", event.target.value)} placeholder="아이디" style={{ ...styles.cellInput, border: `1px solid ${COLORS.line}`, borderRadius: 6, flex: "1 1 130px" }} />
                  <input value={pwShown(teacher.pw)} onChange={event => updateTeacherField(index, "pw", pwInput(event.target.value, teacher.pw))} placeholder={pwHint(teacher.pw)} style={{ ...styles.cellInput, border: `1px solid ${COLORS.line}`, borderRadius: 6, flex: "1 1 130px" }} />
                  {onViewAs && <button type="button" style={{ ...styles.secondaryBtn, padding: "6px 12px" }} title="비밀번호 없이 이 선생님 화면으로 들어가 봅니다(저장된 계정 기준)" onClick={() => { const saved = (accounts.teacher || []).find(item => item.id === teacher.id); if (!saved) { showToast("먼저 '계정·권한 저장'을 눌러 주세요.", "error"); return; } if (accountsDirty) { showToast("저장하지 않은 변경은 반영되지 않아요. 저장된 계정으로 봅니다.", "info"); } onViewAs("teacher", saved); }}><Eye size={14} /> 이 계정으로 보기</button>}
                  <button style={styles.iconBtn} onClick={() => setTeachers(current => current.filter((_, itemIndex) => itemIndex !== index))}><Trash2 size={14} /></button>
                </div>

                <TeacherCardTabs storageKey={`t-${index}`} sections={[
                  { key: "role", label: "역할·학년", hint: `${TEACHER_ROLE_LABELS[role]}${role === "homeroom" && teacher.homeroomClass ? ` · ${roleGrade}학년 ${teacher.homeroomClass}반` : automatic ? ` · ${roleGrade}학년` : ""}`, content: <>
                <div style={{ display: "grid", gridTemplateColumns: "minmax(150px, 0.8fr) minmax(260px, 1.5fr)", gap: 12, marginBottom: 12 }}>
                  <div>
                    <div style={{ fontSize: 11.5, color: "#8a8578", marginBottom: 6 }}>학교 역할</div>
                    <select value={role} onChange={event => updateTeacherRole(index, event.target.value)} style={{ ...styles.cellInput, width: "100%", border: `1px solid ${COLORS.line}`, borderRadius: 6, padding: "7px 8px" }}>
                      <option value="homeroom">학급담임</option>
                      <option value="gradeHead">학년부장</option>
                      <option value="other">교과담임</option>
                    </select>
                  </div>
                  <div>
                    {automatic ? (
                      <>
                        <div style={{ fontSize: 11.5, color: "#8a8578", marginBottom: 6 }}>담당 학년</div>
                        <div style={{ display: "flex", gap: 5, flexWrap: "wrap" }}>
                          {GRADES.map(gradeKey => <button key={gradeKey} type="button" onClick={() => updateTeacherField(index, "roleGrade", gradeKey)} style={{ ...styles.classChip, padding: "5px 11px", fontSize: 11.5, ...(roleGrade === gradeKey ? styles.classChipActive : {}) }}>{gradeKey}학년</button>)}
                        </div>
                        <div style={{ ...styles.okBanner, marginTop: 8, padding: "7px 10px", fontSize: 11.5 }}><Check size={13} /> {roleGrade}학년 전체 학생 성적 + 학생 시간표 자동 권한</div>
                      </>
                    ) : (
                      <TeacherAccessMatrix teacher={teacher} index={index} onToggle={toggleTeacherAccess} />
                    )}
                  </div>
                </div>

                {role === "homeroom" && (
                  <div style={{ marginBottom: 12 }}>
                    <div style={{ fontSize: 11.5, color: "#8a8578", marginBottom: 6 }}>{roleGrade}학년 담임반</div>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
                      <button type="button" onClick={() => updateTeacherField(index, "homeroomClass", "")} style={{ ...styles.classChip, padding: "4px 10px", fontSize: 11.5, ...(!teacher.homeroomClass ? styles.classChipActive : {}) }}>미지정</button>
                      {classOptions.map(classNumber => (
                        <button key={classNumber} type="button" onClick={() => updateTeacherField(index, "homeroomClass", classNumber)} style={{ ...styles.classChip, padding: "4px 10px", fontSize: 11.5, ...(String(teacher.homeroomClass) === String(classNumber) ? styles.classChipActive : {}) }}>{classNumber}반</button>
                      ))}
                    </div>
                  </div>
                )}

                  </> },
                  { key: "perm", label: "권한", hint: Array.isArray(teacher.adminPermissions) ? "관리자 권한 있음" : "기능 권한", content: <>
                <TeacherFeatureAccess teacher={teacher} onToggle={key => setTeachers(current => current.map((item, itemIndex) => itemIndex === index ? toggleFeature(item, key) : item))} />
                <TeacherAdminAccess teacher={teacher} onChange={next => setTeachers(current => current.map((item, itemIndex) => itemIndex === index ? next : item))} />

                  </> },
                  { key: "subj", label: "담당 과목", hint: `${(teacher.assignments || []).filter(item => item.subject).length}개`, content: <>
                <div>
                  <SubjectSectionTitle note="여러 개 고를 수 있어요. 같은 과목 선생님들은 성적 산출을 함께 작업해요." />
                  <AssignmentsEditor assignments={teacher.assignments || []} setAssignments={assignments => updateTeacherField(index, "assignments", assignments)} db={db} scopeKey={scopeKey} semesterLabel={`${grade}학년 ${semester === "sem2" ? "2학기" : "1학기"}`} />
                </div>
                  </> },
                ]} />
                </div>
              </details>
            );
          })}
        </div>
        <button style={{ ...styles.secondaryBtn, marginTop: 10 }} onClick={addTeacher}>+ 선생님 계정 추가</button>
      </div>
      <details className="kda-password-admin">
        <summary><KeyRound size={15} aria-hidden="true" /> 비밀번호 일괄 관리</summary>
        <div>
          <p>관리자·부서·선생님 계정의 비밀번호를 모두 새로 발급하고 목록을 내려받습니다. 학생 계정은 유지됩니다.</p>
          {accountsDirty && <p>계정 변경 사항을 먼저 저장하세요.</p>}
          <button type="button" style={styles.dangerBtn} onClick={resetAll} disabled={accountsDirty}>전체 비밀번호 초기화</button>
        </div>
      </details>
      <div className="kda-account-save" data-dirty={accountsDirty}>
        <span role="status">{accountsDirty ? "저장하지 않은 변경이 있습니다" : "변경 사항 없음"}</span>
        <button type="button" style={styles.primaryBtn} onClick={save}><Save size={15} aria-hidden="true" /> 계정·권한 저장</button>
      </div>
    </div>
  );
}

// 선생님 계정 카드 안쪽: 역할·학년 / 권한 / 담당 과목을 탭으로 나눠 한 번에 하나만 보여요.
function TeacherCardTabs({ sections }) {
  const [active, setActive] = useState(sections[0]?.key);
  const current = sections.find(item => item.key === active) || sections[0];
  return <div className="kd-tcard">
    <div className="kd-tcard-tabs" role="tablist">{sections.map(item => <button key={item.key} type="button" role="tab" aria-selected={item.key === current.key} onClick={() => setActive(item.key)}><b>{item.label}</b>{item.hint && <small>{item.hint}</small>}</button>)}</div>
    <div className="kd-tcard-body">{current.content}</div>
  </div>;
}
// 기능 권한: 역할 기본값에서 켜고 끈 것만 계정에 저장(featureAccess). '기본과 다름'은 점으로 표시합니다.
function TeacherFeatureAccess({ teacher, onToggle }) {
  const role = staffRoleOf(teacher);
  return (
    <div style={{ marginBottom: 12 }}>
      <div style={{ fontSize: 11.5, color: "#8a8578", marginBottom: 6 }}>기능 권한 <span style={{ color: "#a39d8c" }}>· {role === "gradeHead" ? "학년부장의 성적 기능은 담당 학년에 자동 적용됩니다." : (TEACHER_ROLE_LABELS[role] || "역할") + " 기본값에서 바꿀 수 있어요 (권한 학년 안에서 적용)"}</span></div>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
        {STAFF_FEATURES.map(feature => {
          const on = featureAllowed(teacher, feature.key);
          const fixed = fixedGradeFeature(teacher, feature.key);
          const custom = !fixed && typeof teacher.featureAccess?.[feature.key] === "boolean" && teacher.featureAccess[feature.key] !== featureDefault(role, feature.key);
          return <button key={feature.key} type="button" disabled={fixed} title={`${feature.hint}${custom ? " · 기본값에서 바꿈" : " · 역할 기본값"}`} aria-pressed={on} onClick={() => onToggle(feature.key)}
            style={{ ...styles.classChip, padding: "5px 11px", fontSize: 11.5, ...(on ? styles.classChipActive : {}), ...(custom ? { boxShadow: "0 0 0 2px #f59e0b" } : {}) }}>{on ? "✓ " : ""}{feature.label}</button>;
        })}
      </div>
    </div>
  );
}

// 관리자 권한: 켜면 이 선생님 아이디·비밀번호로 관리자 화면도 열려요(관리자 계정을 따로 만들지 않음).
function TeacherAdminAccess({ teacher, onChange }) {
  const on = Array.isArray(teacher.adminPermissions);
  const perms = on ? teacher.adminPermissions : [];
  const toggleTab = key => onChange({ ...teacher, adminPermissions: perms.includes(key) ? perms.filter(p => p !== key) : [...perms, key] });
  return (
    <div style={{ marginBottom: 12, padding: "8px 10px", borderRadius: 10, background: on ? "#fff7ed" : "transparent", border: on ? "1px solid #fdba74" : "1px dashed #e2dfd8" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
        <button type="button" aria-pressed={on} onClick={() => { if (on && !window.confirm(`${teacher.name || teacher.id} 선생님의 관리자 권한을 끌까요?`)) return; onChange(on ? (({ adminPermissions, ...rest }) => rest)(teacher) : { ...teacher, adminPermissions: [] }); }}
          style={{ ...styles.classChip, padding: "5px 11px", fontSize: 11.5, ...(on ? styles.classChipActive : {}) }}>{on ? "✓ 관리자 권한" : "+ 관리자 권한 주기"}</button>
        <span style={{ fontSize: 11.5, color: "#8a8578" }}>{on ? "이 선생님 아이디·비밀번호 하나로 관리자 화면도 열려요." : "관리자 계정을 따로 만들지 않고 이 선생님 계정에 관리자 권한을 줘요."}</span>
      </div>
      {on && <div style={{ display: "flex", flexWrap: "wrap", gap: 4, marginTop: 8 }}>
        <span style={{ fontSize: 11, color: "#8a8578", alignSelf: "center" }}>관리 탭(예전 관리자 계정과 같은 방식):</span>
        {ADMIN_TABS.map(([key, , label]) => <button key={key} type="button" onClick={() => toggleTab(key)} style={{ ...styles.classChip, padding: "4px 10px", fontSize: 11, ...(perms.includes(key) ? styles.classChipActive : {}) }}>{label}</button>)}
      </div>}
    </div>
  );
}

function TeacherAccessMatrix({ teacher, index, onToggle }) {
  const gradeAccess = normalizeGradeAccessList(teacher.gradeAccessGrades);
  const timetableAccess = normalizeGradeAccessList(teacher.timetableAccessGrades);
  return (
    <div>
      <div style={{ fontSize: 11.5, color: "#8a8578", marginBottom: 6 }}>학년별 학생정보 접근 권한</div>
      <div style={{ border: `1px solid ${COLORS.line}`, borderRadius: 8, overflow: "hidden", background: "#fff" }}>
        {GRADES.map((gradeKey, rowIndex) => (
          <div key={gradeKey} style={{ display: "grid", gridTemplateColumns: "70px 1fr 1fr", alignItems: "center", gap: 6, padding: "7px 9px", borderTop: rowIndex ? `1px solid ${COLORS.line}` : "none" }}>
            <strong style={{ fontSize: 11.5 }}>{gradeKey}학년</strong>
            <button type="button" onClick={() => onToggle(index, "gradeAccessGrades", gradeKey)} style={{ ...styles.classChip, padding: "4px 8px", fontSize: 11, ...(gradeAccess.includes(gradeKey) ? styles.classChipActive : {}) }}>성적 조회</button>
            <button type="button" onClick={() => onToggle(index, "timetableAccessGrades", gradeKey)} style={{ ...styles.classChip, padding: "4px 8px", fontSize: 11, ...(timetableAccess.includes(gradeKey) ? styles.classChipActive : {}) }}>시간표 조회</button>
          </div>
        ))}
      </div>
      {!gradeAccess.length && !timetableAccess.length && <div style={{ fontSize: 10.8, color: "#a3402b", marginTop: 6 }}>별도 권한 없음: 학생 성적과 학생 시간표에 접근할 수 없습니다.</div>}
    </div>
  );
}

// 관리자 계정 편집: 암호화된 비밀번호는 칸을 비워 보여 주고, 새로 적을 때만 바뀝니다(비우면 그대로 유지).
const pwShown = value => (isHashedPw(value) ? "" : value || "");
const pwHint = (value, plain = "비밀번호") => (isHashedPw(value) ? "암호화됨 · 바꿀 때만 입력" : plain);
const pwInput = (typed, previous) => (typed === "" && isHashedPw(previous) ? HASHED_PW : typed);

function AccountTable({ list, setList }) {
  if (!list.length) return <div style={{ fontSize: 12, color: "#a39d8c", marginBottom: 8 }}>등록된 계정이 없습니다.</div>;
  return (
    <table className="kd-work-table" style={{ ...styles.editTable, marginBottom: 8 }}>
      <thead><tr><th style={styles.th}>아이디</th><th style={styles.th}>비밀번호</th><th style={{ ...styles.th, width: 40 }}></th></tr></thead>
      <tbody>{list.map((a, i) => <tr key={i}><td style={styles.tdEdit}><input value={a.id} onChange={e => setList(l => l.map((x, j) => j === i ? { ...x, id: e.target.value } : x))} style={styles.cellInput} /></td><td style={styles.tdEdit}><input value={pwShown(a.pw)} placeholder={pwHint(a.pw, "")} onChange={e => setList(l => l.map((x, j) => j === i ? { ...x, pw: pwInput(e.target.value, x.pw) } : x))} style={styles.cellInput} /></td><td style={styles.tdEdit}><button style={styles.iconBtn} onClick={() => setList(l => l.filter((_, j) => j !== i))}><X size={14} /></button></td></tr>)}</tbody>
    </table>
  );
}
function AdminAccountTable({ list, entries, setList }) {
  const [query,setQuery] = useState("");
  const [editing,setEditing] = useState(null);
  const rows = staffRows(entries,{kind:"admin",query});
  if (editing != null && list[editing] && !rows.some(r=>r.index===editing))
    rows.unshift({index:editing,item:entries[editing]});
  const togglePerm = (i, key) => setList(l => l.map((x, j) => {
    if (j !== i) return x;
    const perms = x.permissions || [];
    const has = perms.includes(key);
    return { ...x, permissions: has ? perms.filter(p => p !== key) : [...perms, key] };
  }));
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      <input aria-label="관리자 검색" type="search" style={accountConsole.input} placeholder="이름·아이디·구분 검색" value={query}
        onChange={e=>{setQuery(e.target.value);setEditing(null);}}/>
      {!rows.length && <div style={accountConsole.empty}>{entries.length?"검색 결과가 없습니다.":"등록된 계정이 없습니다."}</div>}
      {rows.map(({item,index:i}) => item.teacherIndex!=null ? (
        <div key={"linked-"+i} style={{...accountConsole.identityRow,flexWrap:"wrap",overflowWrap:"anywhere"}}>
          <strong>{item.name || item.id}</strong>{item.name && <span>{item.id}</span>}
          <span style={accountConsole.autoBadge}>교사 겸임</span>
          <span>{ADMIN_TABS.filter(([key])=>item.permissions.includes(key)).map(t=>t[2]).join(" · ") || "선택한 탭 없음"}</span>
        </div>
      ) : (
        <div key={i} style={{ border: `1px solid ${COLORS.line}`, borderRadius: 8, padding: 10, background: "#fff" }}>
          {item.name && <strong>{item.name}</strong>}
          <div style={{ display: "flex", gap: 6, alignItems: "center", marginBottom: 8 }}>
            <input value={item.id} onFocus={()=>setEditing(i)} onChange={e => setList(l => l.map((x, j) => j === i ? { ...x, id: e.target.value } : x))} placeholder="아이디" style={{ ...styles.cellInput, border: `1px solid ${COLORS.line}`, borderRadius: 6, flex: 1 }} />
            <input value={pwShown(list[i].pw)} onChange={e => setList(l => l.map((x, j) => j === i ? { ...x, pw: pwInput(e.target.value, x.pw) } : x))} placeholder={pwHint(list[i].pw)} style={{ ...styles.cellInput, border: `1px solid ${COLORS.line}`, borderRadius: 6, flex: 1 }} />
            <button aria-label="전용 관리자 삭제" style={styles.iconBtn} onClick={() => {setEditing(null);setList(l => l.filter((_, j) => j !== i));}}><X size={14} /></button>
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
            {ADMIN_TABS.map(([key, , label]) => {
              const active = item.permissions.includes(key);
              return <button key={key} type="button" onClick={() => togglePerm(i, key)} style={{ ...styles.classChip, padding: "4px 10px", fontSize: 11, ...(active ? styles.classChipActive : {}) }}>{label}</button>;
            })}
          </div>
        </div>
      ))}
      <button type="button" style={styles.secondaryBtn} onClick={() => {setQuery("");setEditing(null);setList(current => [...current, { id: "", pw: "", permissions: [] }]);}}>+ 관리자 추가</button>
    </div>
  );
}

function AdminNoticesViewer({ db, persist, showToast, scopeKey, roster, timetables }) {
  const announcements = db.announcements[scopeKey] || {};
  const classes = useMemo(() => Array.from(new Set(Object.values(roster).map(r => r.class))).sort((a, b) => a - b), [roster]);
  const [sel, setSel] = useState(null);
  useEffect(() => { if (classes.length && (sel === null || !classes.includes(sel))) setSel(classes[0]); }, [classes]); // eslint-disable-line

  const [picks, setPicks] = useState(new Map());
  const [busy, setBusy] = useState(false);
  const items = useMemo(() => {
    if (sel == null) return [];
    const common = [];
    for (const [cls, grid] of Object.entries(timetables || {})) {
      for (const day of DAYS) for (const cell of grid[day] || []) {
        if (cell && !isMoveSlot(cell)) common.push([cls, parseCompositeLabel(cell).subject]);
      }
    }
    const audiences = noticeAudiences(roster, db.enrollments?.[scopeKey], common);
    const out = [];
    for (const [key, rawList] of Object.entries(announcements)) {
      const scope = noticeScope(key, sel, roster, audiences);
      if (scope === "other") continue;
      const list = asNoticeArray(rawList);
      const student = key.startsWith("STUDENT_") && roster[key.slice(8)];
      const scopeLabel = student ? `${student.name} (${student.class}반 ${student.number}번) 개인 지정` : describeNoticeTarget(key);
      for (const n of list) {
        const unique = list.filter(row => row.id === n.id).length === 1;
        out.push({ ...n, scopeLabel, scope, storageKey: key, unique, snapshot: JSON.stringify(n),
          token: JSON.stringify([scopeKey, sel, key, n.id]), selectable: unique && !!n.id && scope === "exclusive" });
      }
    }
    return out.sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt));
  }, [announcements, sel, roster, timetables, scopeKey, db.enrollments]);

  const eligible = items.filter(item => item.selectable);
  const selected = eligible.filter(item => picks.get(item.token) === item.snapshot);
  const deleteItems = async targets => {
    if (busy || !targets.length) return;
    const warning = targets.some(n => n.scope !== "exclusive")
      ? "다른 반에서도 사라질 수 있는 공지입니다." : `${sel}반 전용 공지입니다.`;
    const preview = targets.map(n => `${n.scopeLabel} · ${String(n.title || n.text || "첨부 자료").slice(0, 45)}`);
    if (!window.confirm(`${warning}\n${preview.join("\n")}\n\n선택한 ${targets.length}건을 삭제할까요?`)) return;
    const keys = [...new Set(targets.map(n => n.storageKey))];
    setBusy(true);
    try {
      const ok = await persist({ announcements: all => keys.reduce((next, key) =>
        editNotices(scopeKey, key, list => removeConfirmedNotices(list, targets.filter(n => n.storageKey === key)))(next), all) });
      if (ok) {
        setPicks(old => { const next = new Map(old); targets.forEach(n => next.delete(n.token)); return next; });
        showToast(`공지 ${targets.length}건을 삭제했습니다.`, "success");
      }
    } finally { setBusy(false); }
  };

  return (
    <div>
      <p style={styles.pMuted}>일괄 삭제는 선택한 반 전용 공지만 가능합니다. 공유·소속 미확인 공지는 개별 확인해 주세요.</p>
      <div style={styles.classChips}>{classes.map(c => <button key={c} onClick={() => { setSel(c); setPicks(new Map()); }} style={{ ...styles.classChip, ...(sel === c ? styles.classChipActive : {}) }}>{c}반</button>)}</div>
      {eligible.length > 0 && <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap", marginBottom: 12 }}>
        <label><input type="checkbox" disabled={busy} checked={selected.length === eligible.length} onChange={e => setPicks(e.target.checked ? new Map(eligible.map(n => [n.token, n.snapshot])) : new Map())}/> {sel}반 전용 {eligible.length}건 모두 선택</label>
        <button style={{ ...styles.dangerBtn, marginTop: 0 }} disabled={!selected.length || busy} onClick={() => deleteItems(selected)}><Trash2 size={14} /> 선택 {selected.length}건 삭제</button>
      </div>}
      {items.length === 0 ? (
        <div style={{ fontSize: 12.5, color: "#a39d8c" }}>현재 반영된 공지가 없습니다.</div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {items.map((n, i) => {
            const cat = NOTICE_CATEGORY_COLOR[n.category] || NOTICE_CATEGORY_COLOR["공지"];
            const dueInfo = n.dueDate ? formatDueDate(n.dueDate) : null;
            return (
              <div key={i} style={{ background: cat.bg, border: `1px solid ${cat.border}`, borderRadius: 8, padding: "10px 14px" }}>
                <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 4, flexWrap: "wrap" }}>
                  {n.selectable && <input type="checkbox" aria-label={`${n.scopeLabel} ${n.title || n.text || "공지"} 선택`} disabled={busy} checked={picks.get(n.token) === n.snapshot}
                    onChange={e => { const checked = e.target.checked; setPicks(old => { const next = new Map(old); if (checked) next.set(n.token, n.snapshot); else next.delete(n.token); return next; }); }}/>}
                  <strong style={{ fontSize: 13, color: cat.text }}>{n.category}</strong>
                  <span style={{ fontSize: 13, fontWeight: 700, color: cat.text }}>{n.scopeLabel} · {n.scope === "unknown" ? "소속 미확인" : n.scope === "shared" ? "공유" : "전용"}</span>
                  <span style={{ fontSize: 13, color: cat.text }}>{n.teacherName ? `${n.teacherName} 선생님 · ` : ""}{new Date(n.updatedAt).toLocaleString("ko-KR")}</span>
                  <button style={{ ...styles.iconBtn, marginLeft: "auto", color: cat.text }} disabled={busy || !n.unique} aria-label={`${n.scopeLabel} ${n.title || "공지"} 삭제`} onClick={() => deleteItems([n])}><Trash2 size={14} /></button>
                </div>
                {n.title && <div style={{ fontSize: 13, fontWeight: 900, color: cat.text, marginBottom: n.text ? 4 : 0 }}>{n.title}</div>}
                {n.text && <div style={{ fontSize: 12.5, color: cat.text, whiteSpace: "pre-wrap", lineHeight: 1.6 }}>{n.text}</div>}
                <AttachmentLinks attachments={n.attachments} />
                {dueInfo && <div style={{ display: "flex", alignItems: "center", gap: 4, marginTop: 6, fontSize: 11.5, fontWeight: 700, color: dueInfo.overdue ? "#b3401f" : cat.text }}><Calendar size={12} /> 마감 {dueInfo.label}{dueInfo.overdue ? " (마감됨)" : ""}</div>}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function AdminVerify({ roster, enrollments, timetables, build, abbrevMap, persistAbbrev, grade, semester, showToast }) {
  const [report, setReport] = useState(null);
  const run = () => {
    const issues = []; let checked = 0;
    const scoped = new Set();
    let hasMoveSlots = false;
    const enrolledSubjects = Array.from(new Set(Object.values(enrollments || {}).flatMap(list => (list || []).map(course => course.subject).filter(Boolean))));
    Object.values(timetables).forEach(g => DAYS.forEach(d => (g[d] || []).forEach(c => { if (isMoveSlot(c)) scoped.add(moveSlotAbbrev(c)); })));
    hasMoveSlots = scoped.size > 0;
    const suggested = {};
    Array.from(scoped).forEach(a => {
      const current = abbrevMap[a];
      const inferred = suggestAbbrevMapping([a], enrolledSubjects)[a];
      if (inferred && (!current || normalizeSubjectMatch(current) !== normalizeSubjectMatch(inferred))) {
        suggested[a] = inferred;
        if (current) issues.push({ sid: "-", name: "(공통)", cls: "-", type: "mapping", detail: `저장된 약어 "${a}" → "${current}" 매핑이 현재 출석부와 맞지 않습니다. "${inferred}"로 교정할 수 있습니다.` });
      } else if (!current && !inferred) {
        issues.push({ sid: "-", name: "(공통)", cls: "-", type: "mapping", detail: `이 학기 시간표의 약어 "${a}"를 어떤 선택과목과 연결해야 하는지 판단할 수 없습니다.` });
      } else if (current && !abbreviationLooksCompatible(a, current)) {
        issues.push({ sid: "-", name: "(공통)", cls: "-", type: "mapping", detail: `저장된 약어 "${a}" → "${current}" 매핑은 약어 의미와 맞지 않아 학생 시간표에서 사용하지 않습니다.` });
      }
    });
    Object.keys(roster).forEach(sid => {
      const r = build(sid); checked++;
      if (!r.hasTimetable) issues.push({ sid, name: r.student.name, cls: r.student.class, type: "timetable", detail: "학급 시간표 없음" });
      r.warnings.forEach(w => issues.push({ sid, name: r.student.name, cls: r.student.class, type: w.includes("시간표") ? "slot" : "mapping", detail: w }));
      // 이동수업이 없는 학년(1학년 등)은 선택과목 기록이 없는 게 정상입니다.
      if (hasMoveSlots && !(enrollments[sid] || []).length) issues.push({ sid, name: r.student.name, cls: r.student.class, type: "roster", detail: "명단에 선택과목 기록 없음" });
    });
    // 학급 시간표(고정 칸)를 교육과정 편제표 학점과 맞춰 봅니다(과목 누락·시수·편제표에 없는 과목명).
    const curriculumRows = [];
    Object.keys(timetables || {}).sort((a, b) => Number(a) - Number(b)).forEach(cls => {
      const grid = timetables[cls];
      const labels = DAYS.flatMap(d => (grid?.[d] || []).filter(c => c && !isMoveSlot(c)).map(c => displaySubjectLabel(parseCompositeLabel(c).subject)));
      if (!labels.length) return;
      const check = checkClassAgainstCurriculum(labels, grade, semester);
      curriculumRows.push({ cls, counts: check.counts, issues: check.issues });
      check.issues.forEach(detail => issues.push({ sid: "-", name: `${cls}반 시간표`, cls, type: "curriculum", detail: `편제표 대조: ${detail}` }));
    });
    Object.keys(enrollments).forEach(sid => { if (!roster[sid]) issues.push({ sid, name: "(명단 외)", cls: "-", type: "roster", detail: "출석부엔 있으나 학생 명단에 없는 학번" }); });

    // 같은 학생에게 같은 원인이 중복 출력되는 경우를 제거하고, 원인별 건수를 같이 보여줍니다.
    const seen = new Set();
    const deduped = issues.filter(item => {
      const key = `${item.sid}|${item.detail}`;
      if (seen.has(key)) return false;
      seen.add(key); return true;
    });
    const causes = {};
    deduped.forEach(item => {
      const key = item.detail
        .replace(/"[^"]+"/g, '"과목"')
        .replace(/\([^)]*\)/g, "")
        .replace(/\d+반/g, "N반");
      causes[key] = (causes[key] || 0) + 1;
    });
    const causeRows = Object.entries(causes).sort((a, b) => b[1] - a[1]).slice(0, 8);
    setReport({ checked, issues: deduped, suggested, causeRows, curriculumRows, hasMoveSlots, curriculumOn: curriculumApplies(grade) && !!curriculumColumn(grade, semester) });
  };
  const applySuggested = async () => {
    if (!report?.suggested || !Object.keys(report.suggested).length || !persistAbbrev) return;
    const ok = await persistAbbrev(grade, { ...abbrevMap, ...report.suggested });
    if (ok) {
      showToast?.(`${Object.keys(report.suggested).length}개 시간표 약어를 자동 매핑했습니다.`, "success");
      setReport(null);
    }
  };
  return (
    <div>
      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
        <button style={styles.primaryBtn} onClick={run}><Check size={14} /> 전체 검증 실행</button>
        <span style={{ fontSize: 12, color: "#8a8578" }}>이동수업 약어·출석부 과목명 연결과, 학급 시간표 과목·주당 시수를 교육과정 편제표와 함께 비교합니다.</span>
      </div>
      {report && (
        <div style={{ marginTop: 16 }}>
          <div style={styles.statGrid}><StatCard label="검사 학생" value={report.checked} unit="명" /><StatCard label="실제 문제" value={report.issues.length} unit="건" /><StatCard label="자동 연결 가능" value={Object.keys(report.suggested || {}).length} unit="개" /></div>
          {Object.keys(report.suggested || {}).length > 0 && (
            <div style={{ ...styles.infoBox, marginTop: 10, borderColor: "#c9deef", background: "#f4f9fd" }}>
              <div style={{ fontWeight: 850, color: "#315f86", marginBottom: 5 }}>약어 매핑 누락 중 자동으로 판단 가능한 항목</div>
              <div style={{ fontSize: 12, color: "#5c6f82", lineHeight: 1.65 }}>{Object.entries(report.suggested).map(([a, subject]) => `${a} → ${subject}`).join(" · ")}</div>
              {persistAbbrev && <button type="button" style={{ ...styles.secondaryBtn, marginTop: 8 }} onClick={applySuggested}><Save size={13} /> 자동 매핑 저장</button>}
            </div>
          )}
          {report.causeRows?.length > 0 && (
            <div style={{ ...styles.infoBox, marginTop: 10 }}>
              <div style={{ fontWeight: 850, marginBottom: 7 }}>문제 원인 요약</div>
              <div style={{ display: "grid", gap: 5 }}>{report.causeRows.map(([label, count]) => <div key={label} style={{ display: "flex", justifyContent: "space-between", gap: 12, fontSize: 12 }}><span style={{ color: "#665f55" }}>{label}</span><b style={{ color: "#b3401f", whiteSpace: "nowrap" }}>{count}건</b></div>)}</div>
            </div>
          )}
          {report.curriculumOn && report.curriculumRows?.length > 0 && <CurriculumCheckTable rows={report.curriculumRows} grade={grade} semester={semester} />}
          {!report.curriculumOn && <div style={{ ...styles.infoBox, marginTop: 10, fontSize: 12 }}>{grade}학년 {semester === "sem2" ? 2 : 1}학기는 편제표(2022 개정, 2025 입학생부터) 대조 대상이 아니라 과목·시수 검사는 건너뛰었습니다.</div>}
          {report.issues.length === 0
            ? <div style={styles.okBanner}><Check size={14} /> 모든 학생의 시간표 연결이 정상입니다.{Object.keys(report.suggested || {}).length ? " 자동 연결 가능한 약어는 위에서 저장할 수 있습니다." : ""}</div>
            : <div style={styles.issueList}>{report.issues.map((x, i) => <div key={i} style={styles.issueRow}><span style={styles.issueBadge}>{x.cls}반</span><span style={{ fontWeight: 700 }}>{x.name}</span><span style={{ color: "#8a8578", fontSize: 12 }}>({x.sid})</span><span style={{ color: "#b3401f", fontSize: 12 }}>{x.detail}</span></div>)}</div>}
        </div>
      )}
    </div>
  );
}

// 검증: 반별 과목 시수 표(편제표 학점과 다르면 빨강)
function CurriculumCheckTable({ rows, grade, semester }) {
  const column = curriculumColumn(grade, semester);
  if (!column) return null;
  const subjects = column.common.map(([name, credit]) => ({ name, credit }));
  const pairOf = name => ALTERNATE_PAIRS.find(pair => pair.includes(name));
  return <div style={{ ...styles.infoBox, marginTop: 10, overflowX: "auto" }}>
    <div style={{ fontWeight: 850, marginBottom: 7 }}>편제표 대조 · {grade}학년 {semester === "sem2" ? 2 : 1}학기 반별 주당 시수 <span style={{ fontWeight: 600, fontSize: 11.5, color: "#8a8578" }}>숫자 = 시간표 칸 수 · 빨강 = 편제표 학점과 다름 · ↔ 과목은 둘 중 하나</span></div>
    <table className="kd-work-table kd-curriculum-check" style={{ borderCollapse: "collapse", fontSize: 12, minWidth: "100%" }}>
      <thead><tr><th style={{ textAlign: "left", padding: "4px 8px", borderBottom: "1px solid #ddd" }}>과목 (학점)</th>{rows.map(row => <th key={row.cls} style={{ padding: "4px 6px", borderBottom: "1px solid #ddd" }}>{row.cls}반</th>)}</tr></thead>
      <tbody>{subjects.map(({ name, credit }) => {
        const pair = pairOf(name);
        return <tr key={name}><td style={{ padding: "4px 8px", borderBottom: "1px solid #eee", whiteSpace: "nowrap" }}>{name}{pair ? " ↔" : ""} <small style={{ color: "#8a8578" }}>({credit})</small></td>
          {rows.map(row => {
            const count = row.counts[name] || 0;
            const pairCount = pair ? pair.reduce((sum, other) => sum + (row.counts[other] || 0), 0) : count;
            const bad = pair ? (count ? count !== credit : pairCount === 0) : count !== credit;
            return <td key={row.cls} style={{ padding: "4px 6px", textAlign: "center", borderBottom: "1px solid #eee", fontWeight: bad ? 800 : 500, color: bad ? "#c0262d" : count ? "#2b2620" : "#b8b2a6" }}>{count || "-"}</td>;
          })}
        </tr>;
      })}</tbody>
    </table>
  </div>;
}

/* ============ STYLES ============ */
const globalCss = `
  * { box-sizing: border-box; } body { margin: 0; } input, textarea, button { font-family: inherit; }
  label small { display: block; margin-top: 2px; color: #7d897a; font-weight: 500; line-height: 1.4; }
  .spin { animation: spin 1s linear infinite; }
  .kd-history-edge{position:fixed;top:50%;z-index:120;width:36px;height:58px;transform:translateY(-50%);border:1px solid #cad5e5;background:rgba(255,255,255,.94);color:#315a86;border-radius:12px;box-shadow:0 8px 24px rgba(45,66,96,.15);font-size:20px;font-weight:900;cursor:pointer;backdrop-filter:blur(8px)}
  .kd-history-edge-left{left:8px}.kd-history-edge-right{right:8px}
  .kd-history-edge:hover:not(:disabled){background:#315a86;color:#fff;border-color:#315a86}
  .kd-history-edge:disabled{opacity:.24;cursor:default;box-shadow:none}
  .kd-quick-links{position:fixed;right:18px;bottom:78px;z-index:125;display:flex;align-items:flex-end;gap:9px;font-family:KDRound,Pretendard,"Noto Sans KR","Apple SD Gothic Neo","Malgun Gothic",sans-serif}
  .kd-quick-links-trigger{display:inline-flex;align-items:center;justify-content:center;gap:6px;min-height:42px;padding:9px 12px;border:1px solid #cfd9e7;border-radius:13px;background:linear-gradient(135deg,#315f95,#6c62a9);color:#fff;box-shadow:0 9px 26px rgba(42,63,94,.22);font-size:11px;font-weight:900;cursor:pointer;white-space:nowrap}
  .kd-quick-links-trigger:hover{transform:translateY(-1px);filter:brightness(1.04)}
  .kd-quick-links-panel{width:min(330px,calc(100vw - 82px));padding:11px;border:1px solid #d5deea;border-radius:15px;background:rgba(255,255,255,.98);box-shadow:0 15px 38px rgba(36,52,76,.20);backdrop-filter:blur(12px)}
  .kd-quick-links-head{display:flex;align-items:flex-start;justify-content:space-between;gap:8px;padding:2px 2px 9px;border-bottom:1px solid #e5eaf0}
  .kd-quick-links-head>div{display:grid;gap:1px}.kd-quick-links-head b{font-size:13px;color:#243a55}.kd-quick-links-head span{font-size:9.5px;color:#7a8797}
  .kd-quick-links-head button{display:inline-flex;align-items:center;justify-content:center;width:28px;height:28px;border:0;border-radius:8px;background:#f1f4f8;color:#617087;cursor:pointer}
  .kd-quick-links-list{display:grid;gap:7px;margin-top:9px}
  .kd-subj-title{display:grid;gap:3px;margin:6px 0 8px}.kd-subj-title b{display:inline-flex;align-items:center;gap:6px;font-size:14px;font-weight:800;color:#2d3a4c}.kd-subj-title span{font-size:12px;color:#7a7568;line-height:1.5}
  .kd-signup-link{display:block;margin:10px auto 0;padding:8px 12px;border:0;background:none;color:#6f6a61;font-size:13px;cursor:pointer;font-family:inherit}.kd-signup-link b{color:#c2410c}.kd-signup-link:hover{text-decoration:underline}
  .kd-subj-pick{display:grid;gap:8px;padding:12px;border:1px solid #e3ddd0;border-radius:12px;background:#fffdf9}
  .kd-subj-pick-h{display:flex;flex-wrap:wrap;align-items:baseline;gap:4px 10px}.kd-subj-pick-h b{font-size:13px;color:#2d3a4c}.kd-subj-pick-h span{font-size:11.5px;color:#8a8578}
  .kd-subj-pick-g{display:grid;gap:5px}.kd-subj-pick-g small{font-size:11px;font-weight:700;color:#8a8578}.kd-subj-pick-g>div{display:flex;flex-wrap:wrap;gap:6px}
  .kd-subj-pick-g button{min-height:34px;padding:0 12px;border:1px solid #d9d2c3;border-radius:99px;background:#fff;color:#3b3a36;font:inherit;font-size:13px;font-weight:700;cursor:pointer}
  .kd-subj-pick-g button.is-on{background:#e2531a;border-color:#e2531a;color:#fff}
  .kd-subj-pick-g button .kd-subj-alias{font-size:10.5px;font-weight:600;opacity:.65}
  .kd-subj-pick-g button .kd-subj-cat{font-size:10px;font-weight:800;opacity:.55;margin-left:2px}
  .kd-ql-sec{margin-top:10px}.kd-ql-sec-h{display:flex;align-items:baseline;gap:6px}.kd-ql-sec-h b{font-size:12px;color:#243a55}.kd-ql-sec-h small{font-size:10.5px;color:#8a95a5}
  .kd-ql-sec .kd-quick-links-list{margin-top:6px}
  .kd-ql-empty{margin:6px 0 0;padding:9px;border-radius:10px;background:#f6f8fb;font-size:11.5px;color:#7a8797}
  .kd-ql-row{display:flex;align-items:center;gap:6px}.kd-ql-row>a{flex:1;min-width:0}
  .kd-ql-tools{display:flex;gap:3px}.kd-ql-tools button{width:26px;height:26px;border:1px solid #dfe5ee;border-radius:7px;background:#fff;color:#5d6b7e;font-size:12px;cursor:pointer}.kd-ql-tools button:disabled{opacity:.35;cursor:default}.kd-ql-tools button.del{color:#c0262d}
  .kd-ql-edit{width:auto!important;padding:0 10px!important;font-size:11.5px;font-weight:800}
  .kd-ql-add{display:grid;gap:6px;margin-top:10px;padding-top:10px;border-top:1px solid #e5eaf0}
  .kd-ql-add input,.kd-ql-add select{min-height:34px;padding:0 10px;border:1px solid #d5deea;border-radius:9px;font:inherit;font-size:12.5px;background:#fff;color:#243a55}
  .kd-ql-add button{min-height:34px;border:0;border-radius:9px;background:#e2531a;color:#fff;font:inherit;font-size:12.5px;font-weight:800;cursor:pointer}
  .kd-quick-links-list a{display:grid;grid-template-columns:34px minmax(0,1fr) auto;align-items:center;gap:9px;min-width:0;padding:9px;border:1px solid #e0e6ee;border-radius:11px;background:#fbfcfe;color:#2d4058;text-decoration:none;transition:.15s}
  .kd-quick-links-list a:hover{border-color:#aebfd4;background:#f1f6fc;transform:translateX(-2px)}
  .kd-quick-links-icon{display:inline-flex;align-items:center;justify-content:center;width:34px;height:34px;border-radius:10px;background:#eaf1fb;color:#315f95}
  .kd-quick-links-copy{display:grid;gap:2px;min-width:0}.kd-quick-links-copy b{font-size:11.5px;line-height:1.25;white-space:normal;word-break:keep-all}.kd-quick-links-copy small{font-size:9.2px;line-height:1.35;color:#7a8797;white-space:normal;overflow-wrap:anywhere}
  @media (max-width: 1180px){.kd-workspace-top-row{grid-template-columns:minmax(250px,.9fr) minmax(0,1.35fr)!important}.kd-workspace-top-row>div:last-child{grid-column:1/-1;justify-content:flex-start!important;text-align:left!important}.kd-workspace-tab-hint{display:none!important}}
  @media (max-width: 760px){.kd-workspace-top-row{grid-template-columns:1fr!important}.kd-workspace-opener-row{grid-template-columns:54px minmax(0,1fr)!important}.kd-workspace-tab-strip{grid-template-columns:auto minmax(0,1fr)!important}.kd-workspace-tab-hint{display:none!important}}
.subject-roster-table th{padding:10px 12px;background:#eaf2fb;color:#294f7f;border:1px solid #d4e0ef;font-size:12px;font-weight:900}
.subject-roster-table td{padding:10px 12px;border:1px solid #e0e7f0;text-align:center;color:#33445b}
.subject-roster-table tbody tr:nth-child(even){background:#f8fbff}
.subject-roster-table tbody tr:hover{background:#eef5ff} @keyframes spin { to { transform: rotate(360deg); } }
  .student-timetable-card { font-family: KDRound,Pretendard, "Noto Sans KR", "Apple SD Gothic Neo", "Malgun Gothic", sans-serif; letter-spacing: -0.014em; }
  .timetable-print-header { padding: 2px 2px 13px; margin-bottom: 3px; border-bottom: 1px solid #dfe5ed; }
  .timetable-print-identity { display: grid; gap: 3px; min-width: 0; }
  .timetable-print-title { color: #1f2d3d; letter-spacing: -0.028em; }
  .timetable-print-class { display: inline-flex; align-items: center; margin-left: 7px; padding: 3px 7px; border-radius: 999px; background: #f0f4f9; border: 1px solid #d8e1ec; color: #52647b; font-weight: 800; vertical-align: middle; }
  .timetable-print-meta { letter-spacing: .01em; }
  .student-timetable-table { font-family: KDRound,Pretendard, "Noto Sans KR", "Apple SD Gothic Neo", "Malgun Gothic", sans-serif; letter-spacing: -0.012em; line-height: 1.36; }
  .student-timetable-table th { letter-spacing: -0.018em; }
  .student-timetable-subject { text-wrap: balance; }
  .timetable-long-subject-break { display: none; }
  .print-only { display: none; }
  .single-timetable-print-clone { display: none !important; }
  .class-print-layout-control{display:inline-flex;align-items:center;gap:5px;margin-left:auto;padding:4px;border:1px solid #d7e0ea;border-radius:10px;background:#f7f9fc}
  .class-print-layout-control span{padding:0 5px;color:#68788d;font-size:10.5px;font-weight:850}
  .class-print-layout-control button{min-width:44px;border:1px solid transparent;border-radius:7px;padding:6px 8px;background:transparent;color:#586d84;font-size:10.5px;font-weight:900;cursor:pointer}
  .class-print-layout-control button.active{background:#315f95;color:#fff;box-shadow:0 3px 8px rgba(49,95,149,.18)}
  @media print {
    /* 학생 조회에서 브라우저로 바로 인쇄할 때 화면용 최소 높이가 표를 다음 장으로 밀지 않게 한다. */
    :is(body:not(.print-single-timetable),body:not(.print-single-timetable) *):has(.ln-tt-body > div > :is(.student-timetable-card,.class-print-root)),
    .ln-tt-body:has(> div > :is(.student-timetable-card,.class-print-root)) {
      display:block!important;position:static!important;overflow:visible!important;width:auto!important;max-width:none!important;height:auto!important;min-height:0!important;margin:0!important;padding:0!important;background:white!important;
    }
    .ln-tt-body > div > :is(.student-timetable-card,.class-print-root) {page:classTimetable}
    html[data-kd-theme="light-new"] .kdn-ttb.is-print .kdn-ttb-cell em {display:none}
    html[data-kd-theme="light-new"] .kdn-ttb.is-print .kdn-ttb-grid {gap:0!important;border:1px solid #acbcc3;border-width:1px 0 0 1px}
    html[data-kd-theme="light-new"] .kdn-ttb.is-print .kdn-ttb-grid > div {
      display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;
      border:1px solid #acbcc3!important;border-width:0 1px 1px 0!important;border-radius:0!important;min-width:0;
    }
    html[data-kd-theme="light-new"] .kdn-ttb.is-print .kdn-ttb-grid > div:nth-child(n+25):nth-child(-n+30) {border-bottom:2px solid #79909e!important}
    html[data-kd-theme="light-new"] .kdn-ttb.is-print .kdn-ttb-pt {background:#f3f6f7}
    html[data-kd-theme="light-new"] .kdn-ttb.is-print .kdn-ttb-cell .mv {justify-content:center}
    body.print-single-timetable #root { display: none !important; }
    body.print-single-timetable > .single-timetable-print-clone {
      display: block !important;
      width: 100% !important;
      max-width: none !important;
      margin: 0 !important;
      padding: 0 !important;
      position: static !important;
    }
    body.print-single-timetable > .single-timetable-print-clone .no-print { display: none !important; }
    .no-print { display: none !important; }
    .print-only { display: block !important; }
    #print-area { display: block !important; }
    @page electiveList { size:A4 portrait; margin:12mm; }
    body:has(.elective-print) :not(:has(.elective-print), .elective-print, .elective-print *) { display:none!important }
    body:has(.elective-print),body:has(.elective-print) :has(.elective-print),#print-area.elective-print,#print-area.elective-print>div {
      display:block!important;position:static!important;overflow:visible!important;width:auto!important;max-width:none!important;
      height:auto!important;min-height:0!important;max-height:none!important;margin:0!important;padding:0!important;
      border:0!important;background:white!important;transform:none!important;break-inside:auto!important
    }
    #print-area.elective-print {page:electiveList}
    #print-area.elective-print table {display:table!important;width:100%;border-collapse:collapse;table-layout:fixed;break-inside:auto!important}
    #print-area.elective-print thead {display:table-header-group!important;break-inside:avoid}
    #print-area.elective-print tr {display:table-row!important;break-inside:avoid}
    #print-area.elective-print :is(td,th) {height:8mm;padding:1.2mm 2mm;font-size:10pt;color:#163146;border:.6pt solid #9eafbc;overflow-wrap:anywhere}
    #print-area.elective-print .elective-repeat th {height:13mm;text-align:left;font-size:14pt;border:none;background:white}

    .class-print-sheet { page: classTimetable; break-after: page; page-break-after: always; width:100%; position:relative; }
    .class-print-sheet:last-child { break-after:auto; page-break-after:auto; }
    .class-print-slot { min-width:0; }
    .class-print-slot.is-empty { display:block; }
    .kdn-app:has(#print-area.class-print-root.per-page-2),
    .kdn-app :has(#print-area.class-print-root.per-page-2) {
      padding-block:0!important;
      margin-block:0!important;
    }
    .class-print-root.per-page-2 { width:100% !important; margin:0 !important; padding:0 !important; }
    .class-print-sheet.is-two { box-sizing:border-box !important; height:276mm !important; max-height:276mm !important; display:block !important; overflow:hidden !important; margin:0 !important; padding:0 !important; position:relative; break-inside:avoid !important; page-break-inside:avoid !important; }
    .class-print-sheet.is-two::after { content:"✂  절취선"; position:absolute; z-index:4; left:0; right:0; top:50%; transform:translateY(-50%); height:0; border-top:1px dashed #8291a2; color:#718094; font-size:6.7pt; font-weight:850; text-align:center; line-height:1; }
    .class-print-sheet.is-two::before { content:""; position:absolute; z-index:3; left:41%; right:41%; top:50%; transform:translateY(-50%); height:6mm; background:#fff; }
    .class-print-sheet.is-two .class-print-slot { box-sizing:border-box !important; position:absolute !important; left:0; right:0; height:134mm !important; min-height:0 !important; overflow:hidden !important; padding:0 !important; }
    .class-print-sheet.is-two .class-print-slot:first-child { top:0; padding-bottom:2.2mm !important; }
    .class-print-sheet.is-two .class-print-slot:nth-child(2) { top:142mm; padding-top:2.2mm !important; }
    .class-print-sheet.is-two .print-card { box-sizing:border-box !important; height:131.8mm !important; max-height:131.8mm !important; display:flex !important; flex-direction:column !important; padding:1mm 2mm .8mm !important; overflow:hidden !important; }
    .class-print-sheet.is-two .timetable-print-header { padding:.55mm .4mm 1.05mm !important; margin-bottom:.8mm !important; border-bottom-width:1.2px !important; }
    .class-print-sheet.is-two .timetable-print-kicker { margin-bottom:.3mm !important; font-size:6.6pt !important; }
    .class-print-sheet.is-two .timetable-print-title { font-size:14.8pt !important; line-height:1.02 !important; }
    .class-print-sheet.is-two .timetable-print-class { margin-left:1.4mm !important; padding:.5mm 1.35mm !important; font-size:7pt !important; }
    .class-print-sheet.is-two .timetable-print-meta { margin-top:.3mm !important; font-size:6.55pt !important; }
    .class-print-sheet.is-two .student-timetable-table { table-layout:fixed !important; font-size:8.15pt !important; height:99mm !important; flex:0 0 99mm !important; min-height:99mm !important; }
    .class-print-sheet.is-two .student-timetable-table col:first-child { width:12% !important; }
    .class-print-sheet.is-two .student-timetable-table col:not(:first-child) { width:17.6% !important; }
    .class-print-sheet.is-two .student-timetable-table th,.class-print-sheet.is-two .student-timetable-table td { padding:2.8px 2.4px !important; line-height:1.12 !important; }
    .class-print-sheet.is-two .student-timetable-table thead tr { height:7mm !important; }
    .class-print-sheet.is-two .student-timetable-table tbody tr { height:13.1mm !important; }
    .class-print-sheet.is-two .student-timetable-table .student-timetable-subject { font-size:8.15pt !important; line-height:1.08 !important; }
    .class-print-sheet.is-two .student-timetable-table .student-timetable-cell.is-fixed .student-timetable-subject { font-size:8.75pt !important; font-weight:900 !important; }
    .class-print-sheet.is-two .student-timetable-table .student-timetable-cell.is-fixed > div:not(.student-timetable-subject) { font-size:7.1pt !important; }
    .class-print-sheet.is-two .student-timetable-table .student-timetable-cell.is-move .student-timetable-subject { font-size:7.8pt !important; }
    .class-print-sheet.is-two .student-timetable-table .student-timetable-cell.is-move > div:last-child { gap:.7mm !important; transform:scale(.96); transform-origin:center; }
    .class-print-sheet.is-two .timetable-legend { margin-top:.65mm !important; padding-top:.55mm !important; gap:2.5mm !important; font-size:6.35pt !important; line-height:1.05 !important; flex:0 0 auto !important; }
    .class-print-sheet.is-two .is-empty { background:linear-gradient(180deg,#fff,#fdfdfd); }
    body.print-paper-b4 .class-print-sheet.is-two { height:333mm !important; max-height:333mm !important; }
    body.print-paper-b4 .class-print-sheet.is-two .class-print-slot { height:160mm !important; }
    body.print-paper-b4 .class-print-sheet.is-two .class-print-slot:nth-child(2) { top:171mm !important; }
    body.print-paper-b4 .class-print-sheet.is-two .print-card { height:157.5mm !important; max-height:157.5mm !important; padding:2mm 3mm 1.5mm !important; }
    body.print-paper-b4 .class-print-sheet.is-two .student-timetable-table { height:119mm !important; flex-basis:119mm !important; min-height:119mm !important; font-size:9pt !important; }
    body.print-paper-b4 .class-print-sheet.is-two .student-timetable-table thead tr { height:8mm !important; }
    body.print-paper-b4 .class-print-sheet.is-two .student-timetable-table tbody tr { height:15.6mm !important; }
    body.print-paper-b4 .class-print-sheet.is-one .student-timetable-table { font-size:10.2pt !important; }
    body.print-paper-b4 .class-print-sheet.is-one .timetable-print-title { font-size:22pt !important; }
    * { -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; color-adjust: exact !important; }
    @page classTimetable { size: A4; margin: 5mm 7mm; }
    @page { size: A4; margin: 6mm 10mm; }
    body { margin: 0; }
    table tr { break-inside: avoid; page-break-inside: avoid; }
    .print-card { width: 100% !important; max-width: none !important; padding: 3mm 4mm 4mm !important; margin: 0 !important; overflow: visible !important; border: 0 !important; border-radius: 0 !important; box-shadow: none !important; }
    .print-header { margin-bottom: 0 !important; }
    .timetable-print-header { align-items: flex-end !important; padding: 2mm 1mm 4mm !important; margin-bottom: 5mm !important; border-bottom: 2px solid #315f95 !important; }
    .timetable-print-kicker { margin-bottom: 2mm !important; color: #315f95 !important; font-size: 8.5pt !important; font-weight: 900 !important; letter-spacing: .08em !important; }
    .timetable-print-title { font-size: 19pt !important; line-height: 1.08 !important; font-weight: 900 !important; color: #17283d !important; letter-spacing: -0.04em !important; }
    .timetable-print-class { margin-left: 3mm !important; padding: 1.2mm 2.4mm !important; border: 1px solid #c9d7e8 !important; background: #edf4fc !important; color: #315a86 !important; font-size: 9pt !important; font-weight: 900 !important; }
    .timetable-print-meta { margin-top: 1.6mm !important; color: #6c7888 !important; font-size: 8.5pt !important; font-weight: 700 !important; }
    .student-timetable-table { width: 100% !important; max-width: 100% !important; table-layout: fixed !important; border-collapse: collapse !important; margin-top: 0 !important; font-size: 8.4pt !important; font-family: 'Noto Sans KR','Apple SD Gothic Neo','Malgun Gothic',sans-serif !important; letter-spacing: -0.012em !important; border: 1.2px solid #aebdce !important; }
    .student-timetable-table th { background: #eaf1f8 !important; color: #29445f !important; border-color: #becbd8 !important; font-weight: 900 !important; }
    .student-timetable-table th,.student-timetable-table td { box-sizing: border-box !important; min-width: 0 !important; padding: 5.5px 3px !important; line-height: 1.24 !important; word-break: keep-all !important; overflow-wrap: anywhere !important; vertical-align: middle !important; border-color: #cfd7df !important; }
    .timetable-legend { margin-top: 4mm !important; padding-top: 2.5mm !important; border-top: 1px solid #dce3ea !important; gap: 5mm !important; }
    .student-timetable-table tr { break-inside: avoid !important; page-break-inside: avoid !important; }
    .student-timetable-table .student-timetable-cell { width: 100% !important; max-width: 100% !important; min-width: 0 !important; overflow: hidden !important; }
    .student-timetable-table .student-timetable-subject { width: 100% !important; max-width: 100% !important; font-size: 8.2pt !important; line-height: 1.2 !important; white-space: normal !important; word-break: keep-all !important; overflow-wrap: anywhere !important; text-wrap: balance !important; }
    .student-timetable-table .student-timetable-subject span { white-space: nowrap !important; }
    .timetable-long-subject-break { display: initial !important; }
    .timetable-long-subject-space { display: none !important; }
    .admission-print-root { width: 100% !important; max-width: none !important; }
    .admission-print-root table { font-size: 7pt !important; }
    .admission-print-root th, .admission-print-root td { padding: 3px 2px !important; }
    .admission-print-root .reflection-badge { max-width: 68% !important; padding: 0 2px !important; font-size: 5.5pt !important; line-height: 1 !important; border-left-width: 1px !important; }
  }
  @media (max-width: 900px) {
    .teacher-composer-grid { grid-template-columns: 1fr !important; }
  }
  @media (max-width: 900px) {
    .staff-notice-dock { left: 10px !important; top: auto !important; bottom: 74px !important; width: min(300px, calc(100vw - 20px)) !important; }
    .kd-history-edge{top:auto;bottom:12px;transform:none;width:40px;height:40px;border-radius:999px}
    .kd-history-edge-left{left:12px}.kd-history-edge-right{right:12px}
    .kd-quick-links{right:12px;bottom:76px}.kd-quick-links-trigger span{display:none}.kd-quick-links-trigger{width:42px;height:42px;padding:0;border-radius:999px}.kd-quick-links-panel{width:min(310px,calc(100vw - 72px))}
  }
    @media (max-width: 720px) {
    .teacher-zone-target-row { grid-template-columns: 1fr !important; }
    .teacher-workflow-steps { grid-template-columns: 1fr !important; }
    .teacher-composer-aside { border-left: 0 !important; border-top: 1px solid #e6e1d3 !important; }
    .admin-scope-sticky { position: static !important; }
  }
`;
const accountConsole = {
  summaryGrid: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 10, marginBottom: 14 },
  summaryCard: { border: `1px solid ${COLORS.line}`, borderRadius: 12, padding: "12px 13px", background: "linear-gradient(135deg, #fff 0%, #f7f5ef 100%)" },
  summaryLabel: { fontSize: 10.5, color: "#746d61", fontWeight: 850 },
  summaryValue: { fontSize: 23, fontWeight: 950, color: "#2f4b32", lineHeight: 1.15, marginTop: 3 },
  summaryCaption: { fontSize: 9.8, color: "#9a9385", marginTop: 2 },
  panel: { border: `1px solid ${COLORS.line}`, borderRadius: 13, padding: 14, background: "#fff", marginBottom: 14, boxShadow: "0 3px 12px rgba(61,55,45,0.035)" },
  panelHeader: { display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 10, marginBottom: 12 },
  panelTitle: { fontSize: 14, fontWeight: 900, color: "#2f2a24" },
  panelDescription: { marginTop: 3, fontSize: 10.8, color: "#8a8578", lineHeight: 1.5 },
  count: { display: "inline-flex", alignItems: "center", justifyContent: "center", minWidth: 38, borderRadius: 999, padding: "5px 8px", background: "#edf4eb", border: "1px solid #d1dfce", color: "#3d5c3a", fontSize: 10.5, fontWeight: 900 },
  cardGrid: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(310px, 100%), 1fr))", gap: 10 },
  accountCard: { border: `1px solid ${COLORS.line}`, borderRadius: 11, padding: 12, background: "#fbfaf6" },
  teacherCard: { border: `1px solid ${COLORS.line}`, borderRadius: 12, background: "#fff", overflow: "hidden" },
  teacherSummary: { display: "flex", alignItems: "center", gap: 10, padding: "11px 13px", cursor: "pointer", listStyle: "none", background: "linear-gradient(135deg,#f7f8f4,#fff)", borderBottom: `1px solid ${COLORS.line}` },
  teacherBody: { padding: 13 },
  teacherAvatar: { width: 30, height: 30, borderRadius: 9, display: "inline-flex", alignItems: "center", justifyContent: "center", background: "#eaf0e8", color: "#315a35", fontWeight: 950 },
  idBadge:{display:"inline-flex",alignItems:"center",gap:5,borderRadius:7,padding:"3px 7px",background:"#eef3fa",color:"#40536b",fontWeight:800,border:"1px solid #d9e2ef"},
  autoBadge:{display:"inline-flex",alignItems:"center",borderRadius:999,padding:"2px 7px",background:"#eaf4ec",color:"#356541",fontWeight:850},
  teacherSubjectSummary: { maxWidth: 220, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", color: "#746d61", fontSize: 11.5, fontWeight: 750 },
  teacherToolbar: { display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", padding: 10, marginBottom: 10, border: `1px solid ${COLORS.line}`, borderRadius: 10, background: "#faf9f5" },
  templateGrid: { display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(230px,1fr))", gap: 10 },
  templateCard: { minWidth: 0, border: `1px solid ${COLORS.line}`, borderRadius: 13, background: "linear-gradient(145deg,#fff,#f8faf6)", padding: 13, display: "grid", gridTemplateColumns: "42px minmax(0,1fr)", alignItems: "start", textAlign: "left", gap: 11, cursor: "pointer", color: COLORS.ink, boxShadow: "0 3px 10px rgba(58,75,49,.035)" },
  templateIcon: { width: 40, height: 40, borderRadius: 11, display: "inline-flex", alignItems: "center", justifyContent: "center", background: "#eaf3e8", border: "1px solid #d3e2cf", color: "#3d653e" },
  templateContent: { minWidth: 0, display: "flex", flexDirection: "column", alignItems: "flex-start", gap: 4 },
  templateTitle: { fontSize: 13, lineHeight: 1.3, fontWeight: 930, color: "#2f392d", wordBreak: "keep-all" },
  templateDescription: { display: "block", width: "100%", fontSize: 10.8, lineHeight: 1.45, color: "#7d786e", fontWeight: 650, wordBreak: "keep-all", overflowWrap: "anywhere" },
  templateAction: { display: "inline-flex", alignItems: "center", gap: 4, borderRadius: 999, padding: "4px 7px", background: "#edf4eb", color: COLORS.accent, fontSize: 10.5, fontWeight: 880, marginTop: 4 },
  diagnosticCard: { display: "grid", gridTemplateColumns: "46px minmax(0,1fr) auto", alignItems: "center", gap: 12, border: "1px solid #dbe4ef", borderRadius: 13, padding: 13, background: "linear-gradient(135deg,#f8fbff,#fff)" },
  diagnosticIcon: { width: 44, height: 44, borderRadius: 12, display: "inline-flex", alignItems: "center", justifyContent: "center", background: "#e9f2fc", border: "1px solid #cbdced", color: "#3568a3" },
  diagnosticCopy: { minWidth: 0, display: "flex", flexDirection: "column", gap: 3, color: "#657286", fontSize: 10.8, lineHeight: 1.5 },
  diagnosticButton: { whiteSpace: "nowrap", justifySelf: "end" },
  identityRow: { display: "flex", alignItems: "center", gap: 7, marginBottom: 9 },
  credentials: { display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 10 },
  field: { display: "grid", gap: 4, fontSize: 10.2, color: "#746d61", fontWeight: 800 },
  input: { width: "100%", boxSizing: "border-box", border: `1px solid ${COLORS.line}`, borderRadius: 7, padding: "8px 9px", background: "#fff", color: "#2b2620", fontSize: 12, outline: "none" },
  empty: { padding: "12px", border: `1px dashed ${COLORS.line}`, borderRadius: 9, color: "#9a9385", fontSize: 11.5, textAlign: "center" },
};

const styles = {
  subjectRosterCard: { border:"1px solid #c9d9ee", borderRadius:14, background:"#f7faff", overflow:"hidden", boxShadow:"0 7px 20px rgba(45,83,131,.08)" },
  subjectRosterHeader: { display:"flex", justifyContent:"space-between", alignItems:"center", gap:12, padding:"15px 18px", background:"linear-gradient(135deg,#294f7f,#4e78ad)", color:"#fff" },
  subjectRosterTable: { width:"100%", borderCollapse:"collapse", background:"#fff", fontSize:13 },

  app: { minHeight: "100vh", background: COLORS.paper, color: COLORS.ink, fontFamily: "'KDRound','Pretendard','Apple SD Gothic Neo',sans-serif" },
  loginBox: { textAlign: "center", padding: "36px 20px", background: "#fff", border: `1px solid ${COLORS.line}`, borderRadius: 12, maxWidth: 320, margin: "20px auto", display: "flex", flexDirection: "column", alignItems: "center" },
  sectionCard: { width: 180, padding: "28px 16px", background: "#fff", border: `1px solid ${COLORS.line}`, borderRadius: 14, cursor: "pointer", textAlign: "center" },
  loginInput: { width: "100%", border: `1px solid ${COLORS.line}`, borderRadius: 8, padding: "9px 12px", fontSize: 13, marginBottom: 8 },
  topbar: { background: "#fff", borderBottom: `1px solid ${COLORS.line}` },
  topbarCompact: { position: "relative", top: "auto", zIndex: 20, margin: "10px auto 0", maxWidth: 1080, border: "1px solid #e2ded3", borderRadius: 14, padding: "9px 12px", background: "linear-gradient(135deg,#fafbfc,#fff)" },
  topbarRowCompact: { justifyContent: "flex-start", gap: 10 },
  navCompact: { flex: "1 1 auto", justifyContent: "flex-start", flexWrap: "nowrap", gap: 4 },
  topbarRow: { maxWidth: 1040, margin: "0 auto", padding: "15px 20px 10px", display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 12 },
  scopeRow: { maxWidth: 1040, margin: "0 auto", padding: "0 20px 12px", display: "flex", gap: 20, flexWrap: "wrap" },
  scopeGroup: { display: "flex", alignItems: "center", gap: 8 },
  scopeLabel: { fontSize: 11.5, color: "#a39d8c", fontWeight: 700 },
  scopeBtnRow: { display: "flex", gap: 4 },
  scopeBtn: { borderWidth: 1, borderStyle: "solid", borderColor: COLORS.line, background: "#fff", padding: "4px 10px", borderRadius: 14, fontSize: 11.5, cursor: "pointer", fontWeight: 700, color: "#8a8578" },
  scopeBtnActive: { background: COLORS.ink, color: "#fff", borderColor: COLORS.ink },
  scopeBtnDisabled: { opacity: 0.4, cursor: "not-allowed" },
  brand: { display: "flex", alignItems: "center", gap: 10 },
  brandMark: { width: 30, height: 30, borderRadius: 8, background: COLORS.accent, color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 700, fontSize: 14 },
  brandTitle: { fontWeight: 900, fontSize: 17, lineHeight: 1.25, letterSpacing: "-.035em" },
  betaBadge: { fontSize: 9.5, background: "#eef0ec", color: "#6b6754", padding: "1px 6px", borderRadius: 5, marginLeft: 5, fontWeight: 700 },
  brandSub: { fontSize: 11, color: "#8f8a7d", marginTop: 2 },
  nav: { display: "flex", gap: 4 },
  navBtn: { display: "flex", alignItems: "center", gap: 6, border: "none", background: "transparent", padding: "8px 12px", borderRadius: 7, fontSize: 13, cursor: "pointer", color: "#8a8578", fontWeight: 700, whiteSpace: "nowrap", flex: "none" },
  navBtnActive: { background: COLORS.accentSoft, color: COLORS.accent },
  // 좁은 화면(휴대폰)에서는 메뉴와 학년·학기 선택이 두 줄로 나뉘고, 메뉴는 가로로 밀어 볼 수 있습니다.
  compactToolbarSingle: { maxWidth: 1040, margin: "0 auto", width: "100%", display: "flex", alignItems: "center", gap: 10, padding: "0", flexWrap: "wrap" },
  compactMenuGroup: { display: "flex", alignItems: "center", minWidth: 0, flex: "1 1 320px", overflowX: "auto", padding: 4, border: "1px solid #e1e5ea", borderRadius: 11, background: "#f7f9fb" },
  compactScopeGroup: { display: "flex", alignItems: "center", gap: 14, flex: "0 1 auto", maxWidth: "100%", overflowX: "auto", whiteSpace: "nowrap", padding: "6px 10px", border: "1px solid #e2ded3", borderRadius: 11, background: "#fffdf9" },
  compactToolbarDivider: { width: 1, alignSelf: "stretch", minHeight: 38, background: "#d8dde4", flex: "0 0 1px" },
  body: { maxWidth: 1040, margin: "0 auto", padding: "28px 20px 60px" },
  h1: { fontSize: 18, fontWeight: 700, margin: "0 0 4px" },
  pMuted: { fontSize: 13, color: "#8a8578", margin: "0 0 12px" },
  searchBox: { display: "flex", alignItems: "center", gap: 8, background: "#fff", border: `1px solid ${COLORS.line}`, borderRadius: 10, padding: "9px 13px", maxWidth: 420 },
  searchInput: { border: "none", outline: "none", flex: 1, fontSize: 13.5, background: "transparent" },
  matchList: { marginTop: 8, maxWidth: 420, background: "#fff", border: `1px solid ${COLORS.line}`, borderRadius: 10, overflow: "hidden" },
  matchItem: { display: "flex", alignItems: "center", gap: 10, width: "100%", textAlign: "left", padding: "9px 13px", border: "none", background: "transparent", cursor: "pointer", borderBottom: `1px solid ${COLORS.line}`, fontSize: 13 },
  matchMeta: { color: "#a39d8c", fontSize: 11.5 },
  emptyBox: { textAlign: "center", padding: "48px 20px", background: "#fff", border: `1px solid ${COLORS.line}`, borderRadius: 12 },
  card: { background: "#fff", border: `1px solid ${COLORS.line}`, borderRadius: 12, padding: 20, marginTop: 16 },
  printHeader: { display: "flex", justifyContent: "space-between", alignItems: "flex-start" },
  cardTitle: { fontSize: 17, fontWeight: 700 },
  cardSub: { fontSize: 13, color: "#8a8578", fontWeight: 500, marginLeft: 6 },
  cardMeta: { fontSize: 12, color: "#a39d8c", marginTop: 2 },
  printBtn: { display: "flex", alignItems: "center", gap: 6, border: `1px solid ${COLORS.line}`, background: "#fff", padding: "7px 13px", borderRadius: 8, fontSize: 13, cursor: "pointer", fontWeight: 700 },
  printBar: { display: "flex", justifyContent: "space-between", alignItems: "center", margin: "12px 0" },
  table: { width: "100%", tableLayout: "fixed", borderCollapse: "collapse", fontSize: 12.8, marginTop: 14 },
  editTable: { width: "100%", tableLayout: "fixed", borderCollapse: "collapse", fontSize: 12.5, marginTop: 10 },
  th: { border: `1px solid ${COLORS.line}`, padding: "8px 4px", background: "#f8f5ef", color: "#4c4336", fontWeight: 800, fontSize: 12.1, letterSpacing: "-0.01em", wordBreak: "keep-all" },
  thPeriod: { border: `1px solid ${COLORS.line}`, padding: "8px 4px", background: "#f8f5ef", color: "#4c4336", fontWeight: 800, fontSize: 12.1, letterSpacing: "-0.01em" },
  td: { border: `1px solid ${COLORS.line}`, padding: "9px 5px", textAlign: "center", verticalAlign: "middle", color: "#2f2a23", wordBreak: "keep-all", overflowWrap: "break-word" },
  tdEdit: { border: `1px solid ${COLORS.line}`, padding: 2 },
  tdReadonly: { border: `1px solid ${COLORS.line}`, padding: "7px 4px", textAlign: "center", fontSize: 11.5, wordBreak: "keep-all" },
  cellInput: { width: "100%", border: "none", outline: "none", padding: "6px 4px", fontSize: 12, textAlign: "center", background: "transparent" },
  tdPeriod: { border: `1px solid ${COLORS.line}`, padding: "6px 4px", textAlign: "center", background: "#fcfaf5", color: "#5d5648", fontSize: 11, fontWeight: 700 },
  tdTime: { fontSize: 9.2, color: "#9e9687", letterSpacing: "-0.01em" },
  cellSubject: { fontWeight: 800, fontSize: 12.1, lineHeight: 1.34, letterSpacing: "-0.01em", color: "#2f2a23" },
  cellRow: { display: "flex", alignItems: "center", justifyContent: "center", gap: 4, marginTop: 4, flexWrap: "wrap" },
  cellTag: { fontSize: 9, background: "#f1eee4", color: "#6b6754", padding: "1px 5px", borderRadius: 999, fontWeight: 700 },
  cellMoveTag: { display: "flex", alignItems: "center", gap: 2, fontSize: 9, background: "#f3ded0", color: "#9c4a1f", padding: "1px 5px", borderRadius: 999, fontWeight: 700 },
  cellStayTag: { fontSize: 9, background: COLORS.accentSoft, color: COLORS.accent, padding: "1px 5px", borderRadius: 999, fontWeight: 700 },
  cellFixed: { fontSize: 12.1, color: "#2f2a23", fontWeight: 700, lineHeight: 1.34, letterSpacing: "-0.01em" },
  cellLocation: { fontSize: 10.4, color: "#645d4f", fontWeight: 600, marginTop: 3 },
  legend: { display: "flex", gap: 14, marginTop: 12, flexWrap: "wrap" },
  legendItem: { display: "flex", alignItems: "center", gap: 5, fontSize: 11.2, color: "#7f786a" },
  legendDot: { width: 9, height: 9, borderRadius: 3, display: "inline-block" },
  warnBanner: { display: "flex", alignItems: "center", gap: 8, background: "#fdf3e9", border: "1px solid #ecd3b1", color: "#8a4d1f", padding: "8px 12px", borderRadius: 8, fontSize: 12, margin: "10px 0" },
  okBanner: { display: "flex", alignItems: "center", gap: 8, background: "#eef4ec", border: "1px solid #c7d9c2", color: COLORS.accent, padding: "10px 14px", borderRadius: 8, fontSize: 13, marginTop: 12 },
  warnBox: { marginTop: 12, background: "#fdf9ec", border: "1px solid #ecdfa8", borderRadius: 8, padding: "8px 12px" },
  warnBoxTitle: { display: "flex", alignItems: "center", gap: 6, fontSize: 11.5, fontWeight: 700, color: "#7d5f1a" },
  warnUl: { margin: "6px 0 0", paddingLeft: 16, fontSize: 11, color: "#7d5f1a" },
  classChips: { display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 14 },
  classChip: { border: `1px solid ${COLORS.line}`, background: "#fff", padding: "7px 13px", borderRadius: 20, fontSize: 12, cursor: "pointer", fontWeight: 700, color: "#8a8578" },
  classChipActive: { background: COLORS.accent, color: "#fff", border: `1px solid ${COLORS.accent}` },
  adminScopePanel: { position: "sticky", top: 66, zIndex: 18, display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap", padding: "10px 12px", margin: "12px 0 14px", border: `1px solid ${COLORS.line}`, borderRadius: 13, background: "rgba(251,250,246,.94)", backdropFilter: "blur(12px)", boxShadow: "0 7px 22px rgba(43,38,32,.08)" },
  adminScopeIdentity: { display: "flex", alignItems: "center", gap: 8, minWidth: 150, color: "#315337" },
  adminScopeCaption: { marginLeft: "auto", display: "inline-flex", alignItems: "center", gap: 7, fontSize: 10.5, color: "#6f695d", fontWeight: 850, whiteSpace: "nowrap", background: "#fff", border: `1px solid ${COLORS.line}`, borderRadius: 999, padding: "5px 9px" },
  adminTabs: { display: "flex", gap: 6, marginBottom: 16, flexWrap: "wrap" },
  adminTabBtn: { display: "flex", alignItems: "center", gap: 6, border: `1px solid ${COLORS.line}`, background: "#fff", padding: "7px 12px", borderRadius: 8, fontSize: 12, cursor: "pointer", fontWeight: 700, color: "#8a8578" },
  adminTabBtnActive: { background: COLORS.ink, color: "#fff", border: `1px solid ${COLORS.ink}` },
  statGrid: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(120px, 1fr))", gap: 10, marginBottom: 14 },
  statCard: { background: "#fff", border: `1px solid ${COLORS.line}`, borderRadius: 10, padding: "12px 14px" },
  statValue: { fontSize: 20, fontWeight: 700, color: COLORS.accent },
  statUnit: { fontSize: 11, fontWeight: 500, color: "#a39d8c", marginLeft: 4 },
  statLabel: { fontSize: 11, color: "#8a8578", marginTop: 2 },
  infoBox: { background: "#fff", border: `1px solid ${COLORS.line}`, borderRadius: 10, padding: 14, marginBottom: 14 },
  uploadBox: { display: "flex", flexDirection: "column", alignItems: "center", background: "#fff", border: `1.5px dashed ${COLORS.line}`, borderRadius: 12, padding: "28px 18px", marginBottom: 14 },
  uploadBtn: { display: "flex", alignItems: "center", gap: 6, border: "none", background: COLORS.accent, color: "#fff", padding: "8px 16px", borderRadius: 8, fontSize: 13, cursor: "pointer", fontWeight: 700 },
  previewBox: { background: "#fff", border: `1px solid ${COLORS.line}`, borderRadius: 10, padding: 14, marginBottom: 14 },
  primaryBtn: { display: "flex", alignItems: "center", gap: 6, border: "none", background: COLORS.accent, color: "#fff", padding: "8px 14px", borderRadius: 8, fontSize: 13, cursor: "pointer", fontWeight: 700 },
  secondaryBtn: { border: `1px solid ${COLORS.line}`, background: "#fff", color: COLORS.ink, padding: "8px 14px", borderRadius: 8, fontSize: 13, cursor: "pointer", fontWeight: 700 },
  dangerBtn: { display: "flex", alignItems: "center", gap: 6, border: "1px solid #e0b0a8", background: "#fdf1ee", color: "#a3402b", padding: "8px 14px", borderRadius: 8, fontSize: 13, cursor: "pointer", fontWeight: 700, marginTop: 8 },
  iconBtn: { border: "none", background: "transparent", cursor: "pointer", padding: 4, display: "flex", color: "#a39d8c" },
  pasteBox: { background: "#fff", border: `1px solid ${COLORS.line}`, borderRadius: 10, padding: 14, marginBottom: 14 },
  noticeBox: { background: "#fff8e6", border: "1px solid #f0dca0", borderRadius: 8, padding: "10px 14px" },
  noticeTitle: { fontSize: 12, fontWeight: 700, color: "#8a6d1f", marginBottom: 4 },
  noticeText: { fontSize: 12.5, color: "#5c4a12", whiteSpace: "pre-wrap", lineHeight: 1.6 },
  textareaInput: { width: "100%", border: `1px solid ${COLORS.line}`, borderRadius: 8, padding: 10, fontSize: 13, resize: "vertical", fontFamily: "inherit" },
  noticesSection: { marginTop: 24, paddingTop: 20, borderTop: `1px solid ${COLORS.line}` },
  noticesTabRow: { display: "flex", gap: 6, marginBottom: 14, flexWrap: "wrap" },
  noticesTabBtn: { border: `1px solid ${COLORS.line}`, background: "#fff", padding: "7px 14px", borderRadius: 20, fontSize: 12.5, cursor: "pointer", fontWeight: 700, color: "#8a8578" },
  noticesTabBtnActive: { background: COLORS.ink, color: "#fff", borderColor: COLORS.ink },
  noticesPrintHeading: { fontSize: 13, fontWeight: 700, marginBottom: 8, color: COLORS.ink },
  studentViewTabs: { display: "inline-flex", gap: 4, padding: 4, marginTop: 14, marginBottom: 4, border: `1px solid ${COLORS.line}`, borderRadius: 10, background: "#f7f5ef" },
  studentViewTab: { display: "flex", alignItems: "center", gap: 5, border: "none", background: "transparent", color: "#777064", borderRadius: 7, padding: "7px 12px", fontSize: 12, fontWeight: 800, cursor: "pointer" },
  studentViewTabActive: { background: COLORS.accent, color: "#fff", boxShadow: "0 2px 6px rgba(61,92,58,0.18)" },
  classroomPanel: { marginTop: 14, borderTop: `1px solid ${COLORS.line}`, paddingTop: 16 },
  classroomCount: { border: "1px solid #d3dfd0", background: "#eef4ec", color: COLORS.accent, borderRadius: 999, padding: "5px 9px", fontSize: 10.5, fontWeight: 900, whiteSpace: "nowrap" },
  classroomCourseTabs: { display: "flex", gap: 6, overflowX: "auto", paddingBottom: 7, marginBottom: 10 },
  classroomCourseTab: { display: "inline-flex", alignItems: "center", gap: 6, flex: "0 0 auto", border: `1px solid ${COLORS.line}`, background: "#fff", color: "#6f695d", borderRadius: 9, padding: "7px 10px", fontSize: 11.5, fontWeight: 800, cursor: "pointer" },
  classroomCourseTabActive: { background: "#303c31", color: "#fff", borderColor: "#303c31" },
  classroomMaterialsList: { display: "flex", flexDirection: "column", gap: 9 },
  materialComposer: { border: `1px solid ${COLORS.line}`, borderRadius: 10, padding: 12, background: "#fbfaf6" },
  selectedFileList: { display: "flex", flexWrap: "wrap", gap: 5, marginTop: 8 },
  selectedFileChip: { display: "inline-flex", alignItems: "center", gap: 4, maxWidth: "100%", padding: "4px 8px", borderRadius: 7, background: "#eef1f3", color: "#4f5961", fontSize: 10.5, fontWeight: 700 },
  noticePublishCheck: { display: "flex", alignItems: "flex-start", gap: 8, marginTop: 12, padding: "9px 10px", border: "1px solid #dbe4d8", borderRadius: 8, background: "#f3f7f2", color: "#3d5c3a", fontSize: 11.5, cursor: "pointer" },
  materialCard: { border: `1px solid ${COLORS.line}`, borderRadius: 10, padding: "12px 13px", background: "#fff" },
  materialCardHeader: { display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 10 },
  materialTitle: { fontSize: 13.5, fontWeight: 900, color: "#2f2a24", overflowWrap: "anywhere" },
  materialMeta: { marginTop: 3, fontSize: 10.5, color: "#948d80" },
  materialBody: { marginTop: 9, fontSize: 12.2, lineHeight: 1.65, color: "#514b42", whiteSpace: "pre-wrap" },
  materialNoticeBadge: { border: "1px solid #d3dfd0", borderRadius: 999, background: "#eef4ec", color: COLORS.accent, padding: "3px 7px", fontSize: 9.5, fontWeight: 900, whiteSpace: "nowrap" },
  materialEmpty: { border: `1px dashed ${COLORS.line}`, borderRadius: 9, padding: "20px 12px", textAlign: "center", color: "#9b9487", fontSize: 11.5, background: "#fbfaf6" },
  attachmentList: { display: "flex", flexWrap: "wrap", gap: 6, marginTop: 9 },
  attachmentLink: { display: "inline-flex", alignItems: "center", gap: 5, maxWidth: "100%", border: "1px solid #d9dee1", background: "#f7f9fa", color: "#46535b", borderRadius: 7, padding: "5px 8px", textDecoration: "none", fontSize: 10.8, fontWeight: 800 },
  teacherWorkflow: { marginBottom: 14 },
  teacherWorkflowSteps: { display: "grid", gridTemplateColumns: "repeat(3,minmax(0,1fr))", gap: 7, marginBottom: 8 },
  teacherWorkflowStep: { display: "flex", alignItems: "center", gap: 8, minWidth: 0, padding: "9px 10px", border: `1px solid ${COLORS.line}`, borderRadius: 11, background: "#f6f4ee", color: "#8a8578" },
  teacherWorkflowStepActive: { background: "#eef4ec", color: "#2f5134", borderColor: "#b9cfb8", boxShadow: "0 3px 12px rgba(47,81,52,.08)" },
  teacherWorkflowStepDone: { background: "#f7faf6", color: "#59705b", borderColor: "#d4dfd2" },
  teacherWorkflowNumber: { width: 24, height: 24, flex: "0 0 auto", display: "grid", placeItems: "center", borderRadius: 8, background: "#fff", border: `1px solid ${COLORS.line}`, fontSize: 11, fontWeight: 950 },
  noticeHero:{display:"flex",justifyContent:"space-between",alignItems:"center",gap:14,flexWrap:"wrap",marginBottom:14,padding:"17px 20px",borderRadius:18,color:"#fff",background:"linear-gradient(135deg,#8a6543,#a06f50 55%,#9c625e)",boxShadow:"0 12px 28px rgba(120,78,57,.18)"},
  noticeHeroEyebrow:{display:"block",fontSize:10.5,fontWeight:900,opacity:.82,letterSpacing:".05em"},
  noticeHeroTitle:{margin:"3px 0 2px",fontSize:21,fontWeight:950,letterSpacing:"-.04em",lineHeight:1.2},
  noticeHeroText:{margin:0,fontSize:11.5,fontWeight:750,opacity:.9},
  noticeHeroButton:{border:"1px solid rgba(255,255,255,.42)",borderRadius:10,padding:"8px 11px",color:"#fff",background:"rgba(255,255,255,.12)",fontWeight:900,cursor:"pointer"},
  teacherZoneNav: { border: `1px solid ${COLORS.line}`, borderRadius: 12, background: "#fff", padding: 11, marginBottom: 14, boxShadow: "0 2px 10px rgba(43,38,32,0.035)" },
  teacherZoneModeRow: { display: "flex", gap: 7, flexWrap: "wrap", alignItems: "center" },
  teacherZoneModeBtn: { display: "inline-flex", alignItems: "center", gap: 6, border: `1px solid ${COLORS.line}`, background: "#fff", color: "#6f695d", borderRadius: 9, padding: "8px 12px", fontSize: 12, fontWeight: 850, cursor: "pointer" },
  teacherZoneModeBtnActive: { background: "#2f4932", color: "#fff", borderColor: "#2f4932", boxShadow: "0 2px 6px rgba(47,73,50,0.18)" },
  teacherZoneModeCount: { display: "inline-flex", minWidth: 19, height: 19, alignItems: "center", justifyContent: "center", borderRadius: 999, background: "rgba(128,128,128,0.14)", fontSize: 9.5, fontWeight: 900 },
  teacherTargetRow: { display: "grid", gridTemplateColumns: "130px 1fr", alignItems: "start", gap: 12, marginTop: 10, paddingTop: 10, borderTop: `1px solid ${COLORS.line}` },
  teacherTargetLabel: { fontSize: 11, color: "#4f493f", fontWeight: 950, paddingTop: 4 },
  teacherTargetHint: { fontSize: 9.8, color: "#9a9385", marginTop: 3, lineHeight: 1.4 },
  teacherTargetChoice: { display: "flex", flexDirection: "column", alignItems: "flex-start", gap: 2, minWidth: 130, border: `1px solid ${COLORS.line}`, background: "#fff", borderRadius: 10, padding: "8px 11px", color: "#514b42", fontSize: 12, fontWeight: 900, cursor: "pointer" },
  teacherTargetChoiceActive: { background: "#2f4932", borderColor: "#2f4932", color: "#fff", boxShadow: "0 4px 12px rgba(47,73,50,.18)" },
  teacherTargetEmpty: { minHeight: 150, border: `1px dashed ${COLORS.line}`, borderRadius: 13, background: "#fbfaf6", display: "flex", alignItems: "center", justifyContent: "center", gap: 12, color: "#7f786b", marginBottom: 14 },
  teacherComposerHeader: { display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 12, padding: "16px 18px", background: "linear-gradient(135deg,#f3f7f1,#fff)", borderBottom: `1px solid ${COLORS.line}` },
  teacherComposerEyebrow: { fontSize: 9.5, fontWeight: 950, color: "#648066", letterSpacing: ".04em" },
  teacherComposerTitle: { fontSize: 17, fontWeight: 950, marginTop: 3, color: "#263b2d" },
  teacherComposerDescription: { fontSize: 11, color: "#7d776b", marginTop: 4 },
  teacherComposerTargetBadge: { display: "inline-flex", alignItems: "center", borderRadius: 999, background: "#2f4932", color: "#fff", padding: "5px 9px", fontSize: 10, fontWeight: 900, whiteSpace: "nowrap" },
  teacherComposerGrid: { display: "grid", gridTemplateColumns: "minmax(0,1.65fr) minmax(260px,.72fr)", alignItems: "stretch" },
  teacherComposerMain: { padding: 18, minWidth: 0 },
  teacherComposerAside: { padding: 16, minWidth: 0, background: "#fbfaf6", borderLeft: `1px solid ${COLORS.line}`, display: "flex", flexDirection: "column", gap: 12 },
  teacherAsideSection: { paddingBottom: 12, borderBottom: `1px solid ${COLORS.line}` },
  teacherFieldLabel: { fontSize: 10.5, color: "#645e53", fontWeight: 950, marginBottom: 7 },
  teacherFormField: { display: "flex", flexDirection: "column", gap: 6, marginBottom: 12, fontSize: 13, color: "#645e53", fontWeight: 900 },
  teacherUploadGuide: { display: "flex", flexDirection: "column", gap: 7, padding: "9px 10px", borderRadius: 9, background: "#f3f1eb", color: "#746d61", fontSize: 9.7, lineHeight: 1.45 },
  teacherComposerFooter: { position: "sticky", bottom: 0, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, padding: "11px 16px", background: "rgba(255,255,255,.96)", borderTop: `1px solid ${COLORS.line}`, backdropFilter: "blur(10px)" },
  teacherComposerFooterText: { fontSize: 10.5, color: "#8a8578", lineHeight: 1.45 },
  noticeOptionGrid: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 10, alignItems: "end", marginTop: 10 },
  noticeOptionField: { display: "grid", gap: 5, fontSize: 11, color: "#766f63", fontWeight: 800 },
  teacherNoticeManageRow: { border: `1px solid ${COLORS.line}`, borderRadius: 10, padding: 9, background: "#fbfaf6" },
  teacherNoticeManageMeta: { display: "flex", alignItems: "center", gap: 5, flexWrap: "wrap", marginBottom: 6, fontSize: 10.5, color: "#756e62", fontWeight: 800 },
  siteAnnouncementOverlay: { position:"fixed",inset:0,zIndex:145,display:"grid",placeItems:"center",padding:18,background:"rgba(26,31,42,.38)",backdropFilter:"blur(4px)" },
  siteAnnouncementModal: { width:"min(620px,calc(100vw - 32px))",display:"grid",gridTemplateColumns:"48px minmax(0,1fr)",gap:13,padding:20,borderRadius:20,background:"#fff",boxShadow:"0 24px 70px rgba(22,31,48,.28)",border:"1px solid #dce3ec" },
  siteAnnouncementIcon: { width:44,height:44,display:"inline-flex",alignItems:"center",justifyContent:"center",borderRadius:14,color:"#fff",background:"linear-gradient(135deg,#566fa2,#79659a)" },
  siteAnnouncementEyebrow: { fontSize:10,fontWeight:950,color:"#6c7890",letterSpacing:".06em" },
  siteAnnouncementTitle: { margin:"4px 0 7px",fontSize:20,lineHeight:1.25,color:"#24334a" },
  siteAnnouncementBody: { margin:0,fontSize:13,lineHeight:1.7,color:"#4f5a69",whiteSpace:"pre-wrap",wordBreak:"keep-all" },
  siteAnnouncementMeta: { marginTop:9,fontSize:9.5,color:"#8b94a0" },
  siteAnnouncementActions: { gridColumn:"1/-1",display:"flex",justifyContent:"flex-end",gap:7,marginTop:3 },
  profileOverlay: { position:"fixed",inset:0,zIndex:150,display:"grid",placeItems:"center",padding:20,background:"rgba(25,31,42,.42)",backdropFilter:"blur(4px)" },
  profileModal: { width:"min(880px,calc(100vw - 32px))",maxHeight:"calc(100vh - 40px)",overflowY:"auto",padding:18,borderRadius:18,background:"#fff",boxShadow:"0 24px 70px rgba(20,28,42,.28)" },
  feedbackFloatingButton: { position: "fixed", right: 18, bottom: 22, zIndex: 45, display: "inline-flex", alignItems: "center", gap: 7, border: "1px solid #29442d", background: "#365b3b", color: "#fff", borderRadius: 999, padding: "10px 14px", fontSize: 12, fontWeight: 900, cursor: "pointer", boxShadow: "0 7px 20px rgba(35,57,38,0.28)" },
  feedbackOverlay: { position: "fixed", inset: 0, zIndex: 80, background: "rgba(30,28,24,0.38)", display: "flex", alignItems: "center", justifyContent: "center", padding: 18 },
  feedbackModal: { width: "min(560px, 100%)", maxHeight: "calc(100vh - 36px)", overflowY: "auto", borderRadius: 14, background: "#fff", border: `1px solid ${COLORS.line}`, boxShadow: "0 18px 55px rgba(0,0,0,0.23)", padding: 18 },
  feedbackModalHeader: { display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 12, marginBottom: 13 },
  feedbackField: { display: "grid", gap: 5, marginBottom: 10, fontSize: 11.5, color: "#6f685d", fontWeight: 850 },
  feedbackReporterInfo: { display: "flex", alignItems: "center", gap: 7, flexWrap: "wrap", borderRadius: 8, padding: "8px 10px", background: "#f5f3ed", border: `1px solid ${COLORS.line}`, fontSize: 11, color: "#716b5f" },
  feedbackAdminSummary: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 110px), 1fr))", gap: 8, marginBottom: 12 },
  feedbackSummaryCard: { display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 8, border: `1px solid ${COLORS.line}`, borderRadius: 10, padding: "10px 12px", background: "#fff", color: "#6f695d", cursor: "pointer", fontSize: 11.5, fontWeight: 800 },
  feedbackSummaryCardActive: { background: "#edf4eb", border: "1px solid #bdd1b9", color: "#315a35" },
  feedbackAdminCard: { border: `1px solid ${COLORS.line}`, borderRadius: 11, padding: 13, background: "#fff" },
  feedbackAdminCardHeader: { display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 10 },
  feedbackTypeBadge: { display: "inline-flex", padding: "3px 7px", borderRadius: 999, background: "#f2f0ea", color: "#655f55", border: `1px solid ${COLORS.line}`, fontSize: 9.8, fontWeight: 900 },
  feedbackTypeBug: { background: "#fff0f0", color: "#994242", borderColor: "#edcaca" },
  feedbackTypeIdea: { background: "#edf4fb", color: "#38658c", borderColor: "#c9daea" },
  feedbackStatusBadge: { display: "inline-flex", padding: "3px 7px", borderRadius: 999, background: "#edf4eb", color: "#315a35", border: "1px solid #cadbc7", fontSize: 9.8, fontWeight: 900 },
  feedbackAdminMeta: { display: "flex", gap: 8, flexWrap: "wrap", marginTop: 10, paddingTop: 8, borderTop: `1px solid ${COLORS.line}`, color: "#918a7d", fontSize: 10.5 },
  issueList: { marginTop: 10, display: "flex", flexDirection: "column", gap: 4, maxHeight: 400, overflowY: "auto" },
  issueRow: { display: "flex", alignItems: "center", gap: 8, background: "#fff", border: `1px solid ${COLORS.line}`, borderRadius: 8, padding: "7px 10px", fontSize: 12, flexWrap: "wrap" },
  issueBadge: { background: "#f3f1e9", padding: "2px 8px", borderRadius: 6, fontSize: 10.5, fontWeight: 700, color: "#8a8578" },
  staffNoticeComposer: { border: "1px solid #d9dfec", borderRadius: 14, background: "linear-gradient(135deg,#f6f8fd,#ffffff)", padding: 17, boxShadow: "0 4px 18px rgba(68,84,120,.06)" },
  staffNoticeManageCard: { border: `1px solid ${COLORS.line}`, borderRadius: 10, padding: 12, background: "#fff" },
  staffNoticeAudienceBadge: { display: "inline-flex", borderRadius: 999, padding: "3px 7px", background: "#edf1fa", color: "#4c628f", border: "1px solid #ced8eb", fontSize: 9.5, fontWeight: 900 },
  workspaceBarWrap: { position: "sticky", top: 55, zIndex: 35, background: "rgba(248,251,255,.97)", backdropFilter: "blur(13px)", borderBottom: "1px solid #dbe4ef", boxShadow:"0 5px 18px rgba(55,74,104,.05)" },
  workspaceBarInner: { maxWidth: 1280, margin: "0 auto", padding: "9px 18px 10px", display: "grid", gap: 8 },
  workspaceBarTopRow: { display: "grid", gridTemplateColumns: "minmax(280px,1.02fr) minmax(585px,1.9fr) minmax(145px,.42fr)", alignItems: "center", gap: 12 },
  workspaceSearchWrap: { position: "relative", minWidth: 0, height: 42, borderRadius: 13, border: "1px solid #d3dce7", background: "#fff", display: "flex", alignItems: "center", gap: 9, padding: "0 12px", boxShadow: "0 3px 12px rgba(55,70,90,.05)" },
  workspaceSearchInput: { flex: 1, minWidth: 0, border: 0, outline: 0, fontSize: 13.5, fontWeight: 800, background: "transparent", color: "#26364b" },
  workspaceClearBtn: { border: 0, background: "transparent", color: "#8a909a", cursor: "pointer", padding: 3, display: "grid", placeItems: "center" },
  workspaceMatches: { position: "absolute", left: 0, right: 0, top: 43, zIndex: 70, background: "#fff", border: "1px solid #dce2ea", borderRadius: 12, padding: 6, boxShadow: "0 14px 32px rgba(46,56,72,.16)", display: "grid", gap: 3 },
  workspaceMatchItem: { border: 0, borderRadius: 9, background: "transparent", padding: "8px 10px", textAlign: "left", cursor: "pointer", display: "grid", gridTemplateColumns: "minmax(0,1fr) auto", alignItems: "center", gap: 10, fontSize: 11.5, color: "#6b7280" },
  workspaceOpeners: { display: "grid", gap: 5, padding: "6px 8px", borderRadius: 12, background: "#f2f6fa", border: "1px solid #e0e7ef" },
  workspaceOpenersHeader: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, minHeight: 18, padding: "0 2px", color: "#8692a1", fontSize: 9.3, fontWeight: 800 },
  workspaceOpenersLabel: { fontSize: 10.5, fontWeight: 950, color: "#53667d", whiteSpace: "nowrap" },
  workspaceOpenerRows: { display: "grid", gap: 4 },
  workspaceOpenerRow: { minWidth: 0, display: "grid", gridTemplateColumns: "62px minmax(0,1fr)", gap: 6, alignItems: "center" },
  workspaceOpenerGroupLabel: { display: "inline-flex", alignItems: "center", justifyContent: "center", minHeight: 29, borderRadius: 8, background: "#e8eef5", color: "#6a788a", fontSize: 9.4, fontWeight: 950, whiteSpace: "nowrap" },
  workspaceOpenerGroupLabelCounsel: { background: "#e8f2fb", color: "#315f91" },
  workspaceOpenerGrid: { minWidth: 0, display: "grid", gridTemplateColumns: "repeat(3,minmax(0,1fr))", gap: 5 },
  workspaceOpenerBtn: { minHeight:30, minWidth:0, display:"inline-flex", alignItems:"center", justifyContent:"center", gap:5, border:"1px solid #d5dee9", borderRadius:8, background:"#fff", color:"#53657a", padding:"0 8px", fontSize:10.4, fontWeight:900, cursor:"pointer", whiteSpace:"nowrap", overflow:"hidden", textOverflow:"ellipsis" },
  workspaceOpenerBtnOpened: { background:"#eef5fb", borderColor:"#bfd3e6", color:"#315f91" },
  workspaceOpenerBtnCounsel: { borderColor:"#d5e1ed", background:"#fbfdff", color:"#48657f" },
  workspaceOpenerBtnCounselOpened: { background:"#315f91", borderColor:"#315f91", color:"#fff" },
  workspaceTabStrip: { display:"grid", gridTemplateColumns:"auto minmax(0,1fr) auto", alignItems:"center", gap:9, paddingTop:8, borderTop:"1px solid #dde6ef" },
  workspaceTabStripLabel: { fontSize:11, fontWeight:950, color:"#42566f", whiteSpace:"nowrap" },
  workspaceTabHint: { fontSize:10, fontWeight:750, color:"#8a96a6", whiteSpace:"nowrap" },
  workspaceViewTabs: { display: "flex", gap: 6, overflowX:"auto", minWidth:0, padding:"2px 0" },
  workspaceTabShell: { display:"inline-flex", alignItems:"center", flex:"0 0 auto", borderWidth:1, borderStyle:"solid", borderColor:"#d5dfea", borderRadius:10, background:"#f6f8fb", overflow:"hidden" },
  workspaceTabShellActive: { background:"#fff", borderColor:"#6f98c2", boxShadow:"0 3px 10px rgba(48,65,90,.12)" },
  workspaceViewBtn: { minHeight:31, border: 0, borderRadius: 0, background: "transparent", color: "#607187", padding: "0 10px 0 12px", fontSize: 11.2, fontWeight: 900, cursor: "pointer", whiteSpace: "nowrap" },
  workspaceViewBtnActive: { background: "#fff", color: "#244f86" },
  workspaceTabClose: { display:"grid", placeItems:"center", width:25, height:27, border:0, borderLeft:"1px solid #e1e7ee", background:"transparent", color:"#98a3b1", cursor:"pointer" },
  workspaceStudentState: { minWidth: 0, fontSize: 10.5, color: "#8a8578", textAlign: "right", display: "flex", justifyContent: "flex-end", alignItems: "center", gap: 6 },
  staffNoticeDock: { position: "fixed", left: 18, top: 212, zIndex: 44, width: 300 },
  staffNoticeDockButton: { display: "inline-flex", alignItems: "center", gap: 7, borderRadius: 999, padding: "9px 12px", border: "1px solid #d2d5df", background: "#fff", color: "#526079", fontSize: 11.5, fontWeight: 900, cursor: "pointer", boxShadow: "0 7px 22px rgba(40,46,60,.12)" },
  staffNoticeDockUnread: { background: "#2f3e62", color: "#fff", borderColor: "#2f3e62" },
  personalAlertDockButton: { background: "linear-gradient(135deg,#314d7a,#5f6f9b)", color: "#fff", borderColor: "#314d7a", fontSize: 12.2, padding: "10px 14px" },
  studentAlertDockButton: { background: "linear-gradient(135deg,#315d62,#4f8790)", color: "#fff", borderColor: "#315d62", fontSize: 12.2, padding: "10px 14px" },
  personalAlertItem: { border: "1px solid #e5e1da", borderRadius: 11, padding: 10, background: "#fbfaf7" },
  personalAlertItemUnread: { borderColor: "#c7d3eb", background: "#f3f6fc", boxShadow: "inset 3px 0 #5471a5" },
  personalAlertType: { display: "inline-flex", alignItems: "center", borderRadius: 999, padding: "2px 6px", fontSize: 8.8, fontWeight: 950, border: "1px solid" },
  personalAlertTypeAdmin: { color: "#485c89", background: "#edf1fa", borderColor: "#ced8eb" },
  personalAlertTypeOwn: { color: "#7c5624", background: "#fff5e6", borderColor: "#ecd6ad" },
  personalAlertTypeStudent: { color: "#315f64", background: "#eaf4f4", borderColor: "#c9dddd" },
  personalAlertDue: { display: "inline-flex", alignItems: "center", gap: 3, borderRadius: 999, padding: "2px 6px", fontSize: 8.8, fontWeight: 950, color: "#9a453d", background: "#fff0ee", border: "1px solid #ecc7c2" },
  personalAlertAction: { marginTop: 8, display: "inline-flex", alignItems: "center", gap: 4, border: "1px solid #ccd4e4", borderRadius: 7, background: "#fff", color: "#53698f", padding: "4px 7px", fontSize: 9.5, fontWeight: 900, cursor: "pointer" },
  staffNoticeCount: { minWidth: 20, height: 20, display: "inline-grid", placeItems: "center", borderRadius: 999, background: "#ffd978", color: "#25314d", fontSize: 10 },
  staffNoticePopup: { marginTop: 8, width: "100%", borderRadius: 13, background: "#fff", border: "1px solid #d9dbe3", boxShadow: "0 14px 40px rgba(34,38,50,.2)", padding: 11 },
  staffNoticePopupHeader: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, padding: "2px 2px 9px", borderBottom: "1px solid #ece9e2", marginBottom: 8 },
  iconTextBtn: { display: "inline-flex", alignItems: "center", gap: 4, border: 0, background: "transparent", color: "#546a9a", fontSize: 9.5, fontWeight: 900, cursor: "pointer" },
  staffNoticeItem: { width: "100%", textAlign: "left", border: "1px solid #e6e1d8", borderRadius: 9, padding: 9, background: "#faf9f6", color: "#343039", fontSize: 10.5, cursor: "pointer" },
  staffNoticeItemUnread: { background: "#f2f5fc", borderColor: "#cbd5eb", boxShadow: "inset 3px 0 #5b70a4" },
  staffNoticeNew: { borderRadius: 999, background: "#f4c95d", color: "#2f3545", padding: "2px 5px", fontSize: 8, fontWeight: 950 },
  toast: { position: "fixed", bottom: 22, left: "50%", transform: "translateX(-50%)", color: "#fff", padding: "10px 18px", borderRadius: 8, fontSize: 13, boxShadow: "0 4px 16px rgba(0,0,0,0.2)", zIndex: 50 },
};
