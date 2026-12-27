import ToolMark, { SectionMark } from "./ToolMark.jsx";
import { managesGradeSubjects } from "./staffPermissions.js";
import { WORK_YEAR, localYearKey } from "./schoolYear.js";
import { assertGradeYear, isGradeWorkspace, removeGradeWorkspaces } from "./gradeYear.js";
import { writtenPreview } from "./gradeWrittenPreview.js";
import "./gradeExamLinks.css";
import { studentDraft, scoreEntryIssue, studentEditPatch, writtenResult } from "./teacherScoreEntry.js";
import { GradeNameEntry, NameEntryButton } from "./GradeNameEntry.jsx";
import { gradeStudentIndex, gradeNameHints, hasGradeRoster, gradeOverrideIds, addGradeName } from "./gradeStudentNames.js";
import "./teacherScoreEntry.css";
import "./teacherResults.css";
import "./gradeRegistration.css";
import "./gradeWorkbench.css";
import "./gradeDetail.css";
import GradeTieReview from "./GradeTieReview.jsx";
import "./gradeReadability.css";
import "./gradeFit.css";
import { useFitTop } from "./useFitTop.js";
import { gradeStudentChecks } from "./gradeStudentChecks.js";
import GradeIssueNotice from "./GradeIssueNotice.jsx";
import { parseWrittenWorkbook, parsePerformanceWorkbook, replacePerformanceFile, spreadWrittenWeights, uploadStudentIssues } from "./gradeScoreUpload.js";
import { uploadTermIssue, selectResultRows, resultFileName } from "./gradeResultFiles.js";
import "./gradePrint.css";
import React, { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { subjectToken, officialSubjectName, curriculumSubjects, curriculumApplies } from "./curriculum.js";
import { inferSubjectType, defaultCourseType } from "./gradeEngine.js";
import { hasScoreFiles, matchesWorkspace, savedSubjectId, workspaceScope, workspaceEntry, nextResultView, replacedWrittenExam } from "./gradeWorkspaceSelection.js";
import SubjectPicker, { GradeSubjectMenu } from "./SubjectPicker.jsx";
import {
  AlertTriangle,
  LayoutDashboard,
  List,
  Columns3,
  Lock,
  BarChart3,
  Check,
  ChevronDown,
  CircleAlert,
  Download,
  FileSpreadsheet,
  PencilLine,
  Percent,
  Database,
  Plus,
  Printer,
  RotateCcw,
  Save,
  Search,
  Trash2,
  PieChart,
  Settings2,
  ShieldCheck,
  Upload,
  Users,
  ChevronRight,
  X,
  Pencil,
  PanelRightClose,
  PanelRightOpen,
  Filter,
  UserCheck,
} from "lucide-react";
import { getUiMode, isNewUi } from "./uiMode.js";
import { mergeAreaFiles, removeAreaFile, moveAreaFile } from "./performanceAreas.js";
import CriteriaPresets from "./CriteriaPresets.jsx";
import TourGuide, { TourButton } from "./TourGuide.jsx";
import { readStorage, updateStorage } from "./storage.js";
import { mergeScoreEdits, mergeWorkspacePayload, workspacePayload, samePayload, activeEditors, hasStudentRows, wouldBlankScores } from "./gradeWorkspaceMerge.js";
import { isSplitWritten, defaultWrittenSplit, splitWritten, unsplitWritten, setWrittenPart, removeWrittenPart, recombineWritten, pickWrittenPart, partLabel, countOverMax, replaceWholeWritten } from "./writtenParts.js";
import { gradeQuotaCumulative, compareVectors, vectorKey, rankAndGrade } from "./gradeQuota.js";
import { gradeColor, ResultListDetail, ResultDistribution, ResultClassCompare, ResultStudentLookup } from "./gradeResultViews.jsx";
import ForecastDistribution from "./ForecastDistribution.jsx";
import ScoreOverview from "./ScoreOverview.jsx";
import { summarizeAchievements } from "./gradeAchievements.js";
import { GradePrintDialog, buildCriteriaPrintHtml, buildWorkspacePrintHtml, buildGradePrintHtml, buildMinimumPrintHtml, buildForecastPrintHtml, printHtml } from "./gradePrint.jsx";

const FONT_STACK = '"KDRound","Pretendard", "SUIT", "Noto Sans KR", "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';
const FIXED_COMMON_CUTS = { ab: 90, bc: 80, cd: 70, de: 60, ei: 40 };
const FIXED_ELECTIVE_CUTS = { ab: 90, bc: 80, cd: 70, de: 60, ei: null };

function roundTo(value, digits = 2) {
  if (!Number.isFinite(Number(value))) return null;
  const factor = 10 ** digits;
  return Math.round((Number(value) + Number.EPSILON) * factor) / factor;
}
function asNumber(value) {
  if (value == null || value === "") return null;
  const n = Number(String(value).replace(/,/g, "").trim());
  return Number.isFinite(n) ? n : null;
}
function text(value) { return String(value ?? "").trim(); }
function normalizeToken(value) {
  return text(value).toLowerCase().replace(/[^0-9a-z가-힣]+/gi, "");
}
function contextKey(item) {
  return [item?.year, item?.semester, item?.grade, subjectToken(item?.subject)].join(":");
}
function writtenOrder(item) {
  const title = text(item?.title);
  const direct = Number(title.match(/(\d+)\s*차/)?.[1]);
  if (direct) return direct;
  return 99;
}
function achievementFromScore(score, courseType, mode, manualCuts) {
  if (!Number.isFinite(score)) return "-";
  const cuts = mode === "manual"
    ? manualCuts
    : (courseType === "elective" ? FIXED_ELECTIVE_CUTS : FIXED_COMMON_CUTS);
  const ab = asNumber(cuts.ab), bc = asNumber(cuts.bc), cd = asNumber(cuts.cd), de = asNumber(cuts.de), ei = asNumber(cuts.ei);
  if (mode === "manual" && [ab, bc, cd, de].every(value => value == null)) return "-";
  if (ab != null && score >= ab) return "A";
  if (bc != null && score >= bc) return "B";
  if (cd != null && score >= cd) return "C";
  if (de != null && score >= de) return "D";
  if (courseType === "common" && ei != null) return score >= ei ? "E" : "미도달";
  return "E";
}
function assessmentStats(values) {
  const clean = values.filter(Number.isFinite);
  if (!clean.length) return { count: 0, average: null, max: null, min: null };
  return {
    count: clean.length,
    average: roundTo(clean.reduce((sum, value) => sum + value, 0) / clean.length, 1),
    max: Math.max(...clean),
    min: Math.min(...clean),
  };
}
function defaultWorkspace() {
  return {
    written: [],
    performance: [],
    settings: {
      gradeSystem: 5,
      courseType: "common",
      achievementMode: "fixed",
      manualCuts: { ...FIXED_COMMON_CUTS },
      tieItemCount: 3,
      plannedWritten: [],
      plannedPerformance: [],
      // 학년도·학기는 비워 두고 화면에서 고른 학기(사이트 상단 학기)를 씁니다. 예전에는 1학기로 고정돼 2학기에도 1학기 작업이 만들어졌습니다.
      workspaceMeta: { year: null, semester: null, grade: null, subject: "" },
    },
    tieScores: {},
    studentOverrides: {},
  };
}
function normalizeWorkspaceSnapshot(parsed = {}) {
  return {
    ...defaultWorkspace(),
    ...parsed,
    settings: {
      ...defaultWorkspace().settings,
      ...(parsed.settings || {}),
      manualCuts: { ...FIXED_COMMON_CUTS, ...(parsed.settings?.manualCuts || {}) },
      plannedWritten: Array.isArray(parsed.settings?.plannedWritten) ? parsed.settings.plannedWritten : [],
      plannedPerformance: Array.isArray(parsed.settings?.plannedPerformance) ? parsed.settings.plannedPerformance : [],
      workspaceMeta: { ...defaultWorkspace().settings.workspaceMeta, ...(parsed.settings?.workspaceMeta || {}) },
    },
    written: Array.isArray(parsed.written) ? parsed.written : [],
    performance: Array.isArray(parsed.performance) ? parsed.performance : [],
    tieScores: parsed.tieScores || {},
    studentOverrides: parsed.studentOverrides || {},
  };
}
// 임시본·공동본 내용 비교(화면 학기 표시용 workspaceMeta는 빼고, 같은 형식으로 맞춘 뒤 비교)
function sameWorkspaceContent(a, b) {
  const pick = item => { const n = normalizeWorkspaceSnapshot(item); const { workspaceMeta, ...settings } = n.settings || {}; return { ...n, settings }; };
  return samePayload(pick(a), pick(b));
}
function workspaceIdFromContext(item, fallbackGrade = "") {
  if (!item) return "";
  return `${item.year || "year"}-${item.semester || "sem"}-${item.grade || fallbackGrade || "grade"}-${normalizeToken(String(item.subject || "subject").normalize("NFKC"))}`;
}
function safeLoadWorkspaceStore(key, legacyKey, fallbackGrade) {
  const empty = { activeId: "", workspaces: {} };
  try {
    const raw = localStorage.getItem(key);
    if (raw) {
      const parsed = JSON.parse(raw);
      // 예전에 작업 학년을 바꿀 때 다른 학년 임시본이 이 학년 칸에 섞여 저장된 적이 있어,
      // 학년이 다른 작업은 제 학년 칸으로 옮기고(그쪽에 없을 때만) 여기서는 뺍니다.
      const all = Object.entries(parsed?.workspaces || {});
      const misplaced = all.filter(([, value]) => value?.grade && fallbackGrade && String(value.grade) !== String(fallbackGrade) && isGradeWorkspace(value, WORK_YEAR, value.grade));
      misplaced.forEach(([id, value]) => {
        const otherKey = key.replace(/_[123]$/, `_${value.grade}`);
        if (otherKey === key) return;
        try {
          const other = JSON.parse(localStorage.getItem(otherKey) || "null") || { activeId: "", workspaces: {} };
          if (!other.workspaces?.[id]) localStorage.setItem(otherKey, JSON.stringify({ activeId: other.activeId || id, workspaces: { ...(other.workspaces || {}), [id]: value } }));
        } catch { /* 옮기지 못해도 이 학년 화면에서는 빼 둡니다 */ }
      });
      const misplacedIds = new Set(misplaced.map(([id]) => id));
      const workspaces = Object.fromEntries(all.filter(([id]) => !misplacedIds.has(id)).map(([id, value]) => [id, normalizeWorkspaceSnapshot(workspaceEntry(id, value))]));
      const activeId = workspaces[parsed?.activeId] ? parsed.activeId : "";
      return { activeId, workspaces };
    }
    const legacyRaw = localStorage.getItem(legacyKey);
    if (!legacyRaw) return empty;
    const legacy = normalizeWorkspaceSnapshot(JSON.parse(legacyRaw));
    const context = legacy.written[0] || legacy.performance[0] || null;
    const id = workspaceIdFromContext(context, fallbackGrade);
    if (!id) return empty;
    return { activeId: id, workspaces: { [id]: { ...legacy, id, subject: context?.subject, year: context?.year, semester: context?.semester, grade: context?.grade || Number(fallbackGrade), updatedAt: new Date().toISOString() } } };
  } catch { return empty; }
}
function formatScore(value, digits = 1) {
  return Number.isFinite(Number(value)) ? Number(value).toFixed(digits) : "-";
}
function ratioLabel(count, total) { return total ? `${count}명 · ${((count / total) * 100).toFixed(1)}%` : "0명"; }
function normalizeSubjectName(value) { return normalizeToken(value).replace(/과목$/g, ""); }
// 담당 과목은 시간표 이름("미적")으로 저장돼 있어 편제표 정식 이름("미적분Ⅰ")으로 바꿔 씁니다.
// 저장값(공지 연결 키)은 그대로 두고 official/aliasToken만 덧붙입니다.
function teacherSubjectAssignments(teacher, grade = "", currentSemester = "sem1") {
  const raw = [
    ...(Array.isArray(teacher?.assignments) ? teacher.assignments : []),
    ...(Array.isArray(teacher?.subjects) ? teacher.subjects.map(subject => typeof subject === "string" ? { subject, targets: "전체" } : subject) : []),
    ...(Array.isArray(teacher?.subjectPermissions) ? teacher.subjectPermissions.map(subject => typeof subject === "string" ? { subject, targets: "전체" } : subject) : []),
  ];
  return raw
    .map(item => typeof item === "string" ? { subject: item, targets: "전체" } : item)
    .map(item => {
      const label = text(item?.subject || item?.name || item?.course);
      // 담당 과목에 학년이 저장돼 있으면(1학년 과목 등) 그 학년 편제표로 이름을 맞춥니다.
      const itemGrade = String(item?.grade || grade || "");
      const official = itemGrade ? officialSubjectName(label, itemGrade, item?.semester || currentSemester) : label;
      return { ...item, label, grade: itemGrade, subject: official || label, semester: item?.semester || "", targets: text(item?.targets || item?.classes || "전체") || "전체", token: normalizeSubjectName(official || label), aliasToken: normalizeSubjectName(label) };
    })
    .filter(item => item.token);
}
function teacherHandlesSubject(teacher, subject, grade = "", semester = "sem1") {
  const token = normalizeSubjectName(subject);
  if (!token) return false;
  return teacherSubjectAssignments(teacher, grade, semester).some(item => [item.token, item.aliasToken].some(own => own && (own === token || own.includes(token) || token.includes(own))));
}
function compactMissingLabels(values = []) {
  const list = values.filter(Boolean);
  if (!list.length) return [];
  const written = list.filter(value => /정기|지필|고사|시험/.test(value));
  const performance = list.filter(value => !written.includes(value));
  return [
    ...written.slice(0, 2),
    ...(written.length > 2 ? [`지필 ${written.length - 2}건 추가`] : []),
    ...(performance.length ? [`수행 ${performance.length}개 미입력`] : []),
  ];
}
function summarizeManagedWorkspace(item, source, fallbackGrade) {
  const studentIds = new Set();
  const classNumbers = new Set();
  (item?.written || []).forEach(assessment => {
    Object.entries(assessment?.students || {}).forEach(([sid, student]) => {
      studentIds.add(String(sid));
      const classNumber = asNumber(student?.classNumber) ?? asNumber(String(sid).slice(1, 3));
      if (classNumber != null) classNumbers.add(Number(classNumber));
    });
  });
  (item?.performance || []).forEach(file => {
    (file?.classes || []).forEach(value => { const number = asNumber(value); if (number != null) classNumbers.add(Number(number)); });
    Object.entries(file?.students || {}).forEach(([sid, student]) => {
      studentIds.add(String(sid));
      const classNumber = asNumber(student?.classNumber) ?? asNumber(String(sid).slice(1, 3));
      if (classNumber != null) classNumbers.add(Number(classNumber));
    });
  });
  gradeOverrideIds(item?.studentOverrides).forEach(sid => {
    const student = item.studentOverrides[sid];
    studentIds.add(String(sid));
    const classNumber = asNumber(student?.classNumber) ?? asNumber(String(sid).slice(1, 3));
    if (classNumber != null) classNumbers.add(Number(classNumber));
  });
  return {
    ...item,
    id: item?.id || contextKey(item),
    source,
    sourceLabel: source === "shared" ? "학교 공동본" : "개인 임시본",
    grade: asNumber(item?.grade) ?? asNumber(item?.settings?.workspaceMeta?.grade) ?? Number(fallbackGrade),
    year: asNumber(item?.year) ?? asNumber(item?.settings?.workspaceMeta?.year),
    semester: asNumber(item?.semester) ?? asNumber(item?.settings?.workspaceMeta?.semester),
    subject: text(item?.subject || item?.settings?.workspaceMeta?.subject),
    classNumbers: Array.from(classNumbers).sort((a, b) => a - b),
    studentCount: studentIds.size,
  };
}

function defaultMinimumSettings(settings, totalWeight = 0) {
  const stored = settings?.minimumAchievement || {};
  const planned = Array.isArray(settings?.plannedWritten) ? settings.plannedWritten[0] : null;
  return {
    nextExamLabel: stored.nextExamLabel || planned?.title || "다음 정기시험",
    nextExamWeight: asNumber(stored.nextExamWeight) ?? asNumber(planned?.weight) ?? Math.max(0, roundTo(100 - totalWeight, 2) || 0),
    nextExamMax: asNumber(stored.nextExamMax) ?? asNumber(planned?.maxScore) ?? 100,
  };
}

const GRADE_CALC_TOUR = [
  { target: "tg-subject", title: "1. 과목 고르기", body: "상단 과목명을 눌러 저장 과목을 열거나 ‘과목 찾기’에서 담당 과목을 선택하세요. 열람 전용 과목은 결과만 볼 수 있어요." },
  { target: "tg-steps", title: "2. 세 단계로 진행", body: "NEIS 파일 업로드 → 산출 기준 설정 → 결과 확인 순서예요. 기준 저장과 학교 공동 저장을 마치면 결과 확인이 열려요." },
  { target: "tg-upload", title: "3. 평가 자료 등록", body: "1차만 봤으면 1차만, 수행은 끝난 반부터 올려도 됩니다. 논술형 점수는 나중에 따로 넣을 수 있어요." },
  { target: "tg-save", title: "4. 자동 저장", body: "고친 내용은 이 브라우저에 바로 저장되고, 학교 공동 저장을 한 과목은 같은 과목 선생님과 자동으로 합쳐져요." },
];
// 결과를 보면서도 자동 반영 여부는 늘 보이고, 저장 세부 내역과 드물게 쓰는 작업만 펼칩니다.
function GradeSaveDetails({ label, icon, tour, children }) {
  const [open, setOpen] = useState(false);
  const host = useRef(null);
  const toggle = useRef(null);
  const panelId = React.useId();
  useEffect(() => {
    if (!open) return;
    const outside = event => {
      if (!host.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
    };
  }, [open]);
  return <div className="tg-save-details" ref={host} onKeyDown={event => {
    if (event.key === "Escape" && open) {
      event.stopPropagation();
      setOpen(false);
      toggle.current?.focus();
    }
  }}>
    <button type="button" data-kdn-bare ref={toggle} data-tour={tour ? "tg-save" : undefined} aria-expanded={open} aria-controls={panelId}
      title={tour ? "저장 상태 · 공동 작업 · 개인 임시 저장 · 초기화 · 사용법" : "개인 임시 저장 · 초기화"} onClick={() => setOpen(!open)}>
      {icon}{label}<ChevronDown size={14} aria-hidden="true"/>
    </button>
    <div id={panelId} hidden={!open} className="tg-save-pop" onClick={event => {
      if (event.target.closest("button")) { setOpen(false); toggle.current?.focus(); }
    }}>{children}</div>
  </div>;
}

export default function TeacherGradeAnalyzer({ onOpenStudent, enrolledSubjectsByStudent, teacher, teacherAccounts = [], roster, semesterData, grade = "2", semester = "sem1", showToast, db = {}, persist, accessRole = "teacher", homeroomClass = "", canViewAllSubjects = false, jumpRequest = null }) {
  const storageKey = localYearKey(`kd_teacher_grade_workspace_v2_${teacher?.id || "shared"}_${grade}`);
  const legacyStorageKey = localYearKey(`kd_teacher_grade_workspace_v1_${teacher?.id || "shared"}_${grade}`);
  const initialRef = useRef(null);
  const currentSemesterNumber = semester === "sem2" ? 2 : 1;
  const activeTerm = { year: WORK_YEAR, semester: currentSemesterNumber, grade: Number(grade) };
  if (!initialRef.current) {
    const store = safeLoadWorkspaceStore(storageKey, legacyStorageKey, grade);
    // 학년별 임시 저장소에는 여러 학기가 함께 들어 있다. 과거 자료는 그대로 두고 현재 학기만 자동 선택한다.
    if (!matchesWorkspace(store.workspaces[store.activeId], activeTerm)) store.activeId = "";
    initialRef.current = store;
  }
  const initialSnapshot = initialRef.current.workspaces[initialRef.current.activeId] || defaultWorkspace();
  const [localWorkspaces, setLocalWorkspaces] = useState(initialRef.current.workspaces);
  const [selectedLocalId, setSelectedLocalId] = useState(initialRef.current.activeId || "");
  const [written, setWritten] = useState(initialSnapshot.written);
  const [performance, setPerformance] = useState(initialSnapshot.performance);
  const [settings, setSettings] = useState(initialSnapshot.settings);
  const [tieScores, setTieScores] = useState(initialSnapshot.tieScores);
  const [studentOverrides, setStudentOverrides] = useState(initialSnapshot.studentOverrides || {});
  const [studentEditor, setStudentEditor] = useState(null);
  const [scoreReview, setScoreReview] = useState(null);
  const editingBase = useRef(null);
  const [activeView, setActiveView] = useState("combined");
  const [search, setSearch] = useState("");
  const deferredSearch = useDeferredValue(search);
  const [classFilter, setClassFilter] = useState("all");
  const [gradeFilter, setGradeFilter] = useState("all");
  // 결과표 정렬: 석차순(기본) · 학번순 · 반·번호순. 브라우저에 기억합니다.
  const [rowSort, setRowSortState] = useState(() => { try { return ["rank", "sid", "class"].includes(localStorage.getItem(localYearKey("kd_grade_row_sort"))) ? localStorage.getItem(localYearKey("kd_grade_row_sort")) : "rank"; } catch { return "rank"; } });
  const setRowSort = value => { setRowSortState(value); try { localStorage.setItem(localYearKey("kd_grade_row_sort"), value); } catch { /* 저장 실패해도 정렬은 됨 */ } };
  const [minimumFilter, setMinimumFilter] = useState("all");
  const [schoolOnly, setSchoolOnly] = useState(false);
  const [selectedSharedId, setSelectedSharedId] = useState("");
  const [uploadMessages, setUploadMessages] = useState([]);
  const [uploadChecks, setUploadChecks] = useState([]);
  const [perfGuide, setPerfGuide] = useState(null);
  const [busy, setBusy] = useState(false);
  const [criteriaSaving, setCriteriaSaving] = useState(false);
  const [panelMode, setPanelMode] = useState("analysis");
  const newUi = isNewUi();
  const [wideScreen, setWideScreen] = useState(() => window.matchMedia("(min-width:1001px)").matches);
  useEffect(() => {
    const screen = window.matchMedia("(min-width:1001px)");
    const update = () => setWideScreen(screen.matches);
    screen.addEventListener("change", update);
    return () => screen.removeEventListener("change", update);
  }, []);
  const [calcStep, setCalcStep] = useState(1);
  // 결과 확인은 두 테마에서 같은 표·요약·보기 전환을 사용한다.
  const lightNew = getUiMode() === "light-new" || (getUiMode() === "dark" && (wideScreen || (panelMode === "analysis" && calcStep === 3)));
  const [gradeToolsOpen, setGradeToolsOpen] = useState(false);
  const [tourToken, setTourToken] = useState(0);
  // 새 UI 과목 바: 과목 이름을 누르면 저장된 과목·새 과목 고르기가 펼쳐져요(바깥 누르기·Esc로 닫기)
  const [subjOpen, setSubjOpen] = useState(false);
  // 결과 종류·보기 방식을 바꿀 때: 탭 줄은 그대로 두고 아래 내용만 짧게 나타나게(0.18초, 움직임 줄이기 설정이면 안 움직임)
  const rsHeadRef = useRef(null);
  const subjectTrigger = useRef(null);
  // 결과 확인 보기: 대시보드(A, 기본) · 학생 목록+상세(B) · 분포 차트(C). 고른 보기는 이 브라우저에 기억합니다.
  const [printOpen, setPrintOpen] = useState(false);
  const forecastPrintRef = useRef(null);
  const exportDialogRef = useRef(null);
  const [resultLook, setResultLookState] = useState(() => { try { const saved = localStorage.getItem(localYearKey("kd_grade_result_look")); return ["dashboard", "list", "chart", "classes", "lookup", "ties"].includes(saved) ? saved : "dashboard"; } catch { return "dashboard"; } });
  useEffect(() => {
    const head = rsHeadRef.current; if (!head || typeof window === "undefined") return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    let el = head.nextElementSibling; const list = [];
    while (el && list.length < 6) { list.push(el); el = el.nextElementSibling; }
    list.forEach(node => node.animate?.([{ opacity: 0.35, transform: "translateY(4px)" }, { opacity: 1, transform: "none" }], { duration: 180, easing: "cubic-bezier(.23,1,.32,1)" }));
  }, [activeView, resultLook]);
  const setResultLook = useCallback(value => { setResultLookState(value); try { localStorage.setItem(localYearKey("kd_grade_result_look"), value); } catch { /* 저장 실패해도 화면 전환은 됨 */ } }, []);
  const [dataSubjectFilter, setDataSubjectFilter] = useState("all");
  const [dataClassFilter, setDataClassFilter] = useState("all");
  const writtenInputRef = useRef(null);
  const performanceInputRef = useRef(null);
  const performanceSwapRef = useRef(null);
  const performanceSwapId = useRef("");
  const [perfFilesOpen, setPerfFilesOpen] = useState(false);
  // 2단계에서 특정 시험의 객관식/논술형(또는 전체) 파일을 올리거나 바꿀 때 쓰는 숨은 파일 입력.
  const writtenPartInputRef = useRef(null);
  const writtenPartTargetRef = useRef(null);
  const workspaceStorageSnapshotRef = useRef(null);
  // 공동본을 잠시 조회해도 다음 접속 때 마지막으로 편집하던 개인본을 연다.
  const previousLocalId = workspaceStorageSnapshotRef.current?.selectedLocalId;
  const activeLocalId = schoolOnly && localWorkspaces[previousLocalId] ? previousLocalId : selectedLocalId;
  workspaceStorageSnapshotRef.current = { storageKey, selectedLocalId: activeLocalId, localWorkspaces };

  useEffect(() => {
    const flush = () => {
      const snapshot = workspaceStorageSnapshotRef.current;
      if (!snapshot) return;
      try { localStorage.setItem(snapshot.storageKey, JSON.stringify({ activeId: snapshot.selectedLocalId, workspaces: snapshot.localWorkspaces })); } catch { /* browser storage unavailable */ }
    };
    window.addEventListener("beforeunload", flush);
    return () => { window.removeEventListener("beforeunload", flush); flush(); };
  }, []);

  const managesSubjects = managesGradeSubjects(accessRole, teacher, grade);
  const assignedSubjects = useMemo(() => teacherSubjectAssignments(teacher, grade, semester), [teacher, grade, semester]);
  // 이 화면 학년의 담당 과목만(학년 없이 저장된 예전 과목은 그대로 포함)
  const editableSubjectNames = useMemo(() => Array.from(new Set(assignedSubjects.filter(item => !item.grade || String(item.grade) === String(grade)).map(item => text(item.subject)).filter(Boolean))).sort((a, b) => a.localeCompare(b, "ko")), [assignedSubjects, grade]);
  const allKnownSubjectNames = useMemo(() => Array.from(new Set((teacherAccounts || []).flatMap(account => teacherSubjectAssignments(account, grade, semester)
    .filter(item => accessRole !== "gradeHead" || item.grade === String(grade)).map(item => text(item.subject))).filter(Boolean))).sort((a, b) => a.localeCompare(b, "ko")), [teacherAccounts, grade, semester, accessRole]);
  // 저장된 옛 이름("미적")으로 연 작업도 내 과목으로 봅니다.
  const ownsSubjectName = name => { const token = normalizeSubjectName(name); return !!token && assignedSubjects.some(item => item.token === token || item.aliasToken === token); };
  const defaultSubject = editableSubjectNames.find(name => assignedSubjects.some(item => item.subject === name
    && String(item.grade) === String(grade) && (!item.semester || item.semester === semester || Number(item.semester) === currentSemesterNumber))) || editableSubjectNames[0] || "";
  const [draftSubject, setDraftSubject] = useState(() => workspaceScope(initialSnapshot).subject || defaultSubject);
  useEffect(() => {
    if (accessRole !== "teacher") return;
    if (!editableSubjectNames.length) { setDraftSubject(""); return; }
    if (!ownsSubjectName(draftSubject)) setDraftSubject(defaultSubject);
  }, [accessRole, editableSubjectNames, draftSubject, defaultSubject]);
  const canCreateWorkspace = managesSubjects || (accessRole === "teacher" && editableSubjectNames.length > 0);
  const canStartSelectedSubject = canCreateWorkspace && (!managesSubjects || !!text(draftSubject));
  const canEditSubject = subject => managesSubjects || (accessRole === "teacher" && teacherHandlesSubject(teacher, subject, grade, semester));
  // 학교 공동본 삭제는 열람·수정과 분리한다. 부장 역할만으로 다른 교사의 공동본을 삭제할 수 없다.
  const canDeleteSubject = subject => accessRole === "admin" || (accessRole === "teacher" && canEditSubject(subject));
  const [refreshed, setRefreshed] = useState(null);
  const [refreshing, setRefreshing] = useState(false);
  const schoolWorkspaces = refreshed && refreshed.base === db?.teacherGradeWorkspaces ? refreshed.map : db?.teacherGradeWorkspaces;
  const sharedWorkspaces = useMemo(() => Object.entries(schoolWorkspaces || {}).map(([id, item]) => workspaceEntry(id, item))
    // 성적 권한으로 이 화면에 들어온 선생님은 그 학년 학교 공동본을 모두 열람합니다(수정은 담당 학년부장·담당 교사·관리자).
    .filter(item => isGradeWorkspace(item, WORK_YEAR, grade))
    .sort((a, b) => String(a?.subject || "").localeCompare(String(b?.subject || ""), "ko") || String(b?.updatedAt || "").localeCompare(String(a?.updatedAt || ""))), [schoolWorkspaces, grade]);
  const selectedShared = sharedWorkspaces.find(item => item.id === selectedSharedId) || null;

  useEffect(() => {
    // 점수 입력 중 큰 작업공간을 매 키 입력마다 직렬화하면 메인 스레드가 멈춥니다.
    // 짧게 모아서 저장하되, 입력을 멈추면 동일한 형식으로 그대로 보존합니다.
    const timer = window.setTimeout(() => {
      try { localStorage.setItem(storageKey, JSON.stringify({ activeId: activeLocalId, workspaces: localWorkspaces })); } catch { /* browser storage unavailable */ }
    }, 320);
    return () => window.clearTimeout(timer);
  }, [storageKey, activeLocalId, localWorkspaces]);

  useEffect(() => {
    setSettings(current => {
      const nextMeta = {
        ...(current.workspaceMeta || {}),
        // 파일이 들어온 작업은 파일(written/performance)의 학기가 기준이라, 메타는 화면 학기를 따라가게 둡니다.
        year: WORK_YEAR,
        semester: semester === "sem2" ? 2 : 1,
        grade: Number(grade),
        subject: draftSubject || current.workspaceMeta?.subject || "",
      };
      return JSON.stringify(nextMeta) === JSON.stringify(current.workspaceMeta || {}) ? current : { ...current, workspaceMeta: nextMeta };
    });
  }, [draftSubject, grade, semester]);

  useEffect(() => {
    if (!selectedLocalId || !localWorkspaces[selectedLocalId]) return;
    const saveContext = written[0] || performance[0] || (draftSubject ? {
      year: WORK_YEAR,
      semester: semester === "sem2" ? 2 : 1,
      grade: Number(grade),
      subject: draftSubject,
    } : null);
    setLocalWorkspaces(current => ({
      ...current,
      [selectedLocalId]: {
        ...current[selectedLocalId],
        scoreBase: ancestorRef.current.id === selectedLocalId ? ancestorRef.current.payload?.studentOverrides : current[selectedLocalId]?.scoreBase,
        id: selectedLocalId,
        subject: saveContext?.subject || current[selectedLocalId]?.subject,
        year: saveContext?.year || current[selectedLocalId]?.year,
        semester: saveContext?.semester || current[selectedLocalId]?.semester,
        grade: saveContext?.grade || current[selectedLocalId]?.grade || Number(grade),
        written,
        performance,
        settings,
        tieScores,
        studentOverrides,
        updatedAt: new Date().toISOString(),
      },
    }));
  }, [selectedLocalId, written, performance, settings, tieScores, studentOverrides, draftSubject, semester, grade]);

  const sortedWritten = useMemo(() => [...written].sort((a, b) => writtenOrder(a) - writtenOrder(b) || text(a.title).localeCompare(text(b.title), "ko")), [written]);
  const uploadedAreas = useMemo(() => performance[0]?.areas || [], [performance]);
  const plannedPerformance = useMemo(() => Array.isArray(settings.plannedPerformance) ? settings.plannedPerformance : [], [settings.plannedPerformance]);
  const canonicalAreas = uploadedAreas.length ? uploadedAreas : plannedPerformance;
  // 수행 영역의 반영비율 묶음이 만점 묶음과 같은데 짝만 엇갈린 경우(예: 10점 만점 영역에 20%, 20점 만점 영역에 10%) — 순서가 섞여 들어간 것으로 보고 알려요.
  const areaWeightSwap = useMemo(() => {
    if (uploadedAreas.length < 2) return false;
    const weights = uploadedAreas.map(area => Number(area.weight) || 0), maxes = uploadedAreas.map(area => Number(area.maxScore) || 0);
    if (weights.every((value, index) => value === maxes[index])) return false;
    const a = [...weights].sort((x, y) => x - y), b = [...maxes].sort((x, y) => x - y);
    return a.every((value, index) => value === b[index]);
  }, [uploadedAreas]);
  const manualContext = draftSubject ? {
    ...activeTerm,
    subject: draftSubject,
  } : null;
  const firstFile = written[0] || performance[0];
  const context = firstFile ? workspaceEntry(firstFile.id, { ...manualContext, ...firstFile }) : manualContext;
  const selectedId = selectedLocalId || selectedSharedId;
  // 이미 저장된 작업은 원래 키를 유지한다. 새 작업은 과목 번호(Ⅰ, Ⅱ 등)를 구분한다.
  const workspaceId = selectedId && matchesWorkspace(schoolWorkspaces?.[selectedId] || localWorkspaces[selectedId], context)
    ? selectedId : workspaceIdFromContext(context, grade);
  const canEditCurrentSubject = !schoolOnly && (context ? isGradeWorkspace(context, WORK_YEAR, grade) && canEditSubject(context.subject) : canCreateWorkspace);
  const readOnlyWorkspace = !canEditCurrentSubject;
  const plannedWritten = useMemo(() => Array.isArray(settings.plannedWritten) ? settings.plannedWritten : [], [settings.plannedWritten]);
  const subjectCollaborators = useMemo(() => {
    if (!context?.subject) return [];
    return (teacherAccounts || []).filter(account => teacherHandlesSubject(account, context.subject, grade, semester));
  }, [teacherAccounts, context?.subject]);
  const localWorkspaceList = useMemo(() => Object.values(localWorkspaces || {})
    .filter(item => isGradeWorkspace(item, WORK_YEAR, grade))
    .sort((a, b) => String(a?.subject || "").localeCompare(String(b?.subject || ""), "ko") || String(b?.updatedAt || "").localeCompare(String(a?.updatedAt || ""))), [localWorkspaces, grade]);
  const managedWorkspaces = useMemo(() => [
    ...localWorkspaceList.map(item => summarizeManagedWorkspace(item, "local", grade)),
    ...sharedWorkspaces.map(item => summarizeManagedWorkspace(item, "shared", grade)),
  ], [localWorkspaceList, sharedWorkspaces, grade]);
  const sharedCounts = useMemo(() => new Map(managedWorkspaces
    .filter(item => item.source === "shared").map(item => [item.id, item.studentCount])), [managedWorkspaces]);
  const dataSubjects = useMemo(() => Array.from(new Set(managedWorkspaces.map(item => item.subject).filter(Boolean))).sort((a, b) => a.localeCompare(b, "ko")), [managedWorkspaces]);
  const dataClasses = useMemo(() => Array.from(new Set(managedWorkspaces.flatMap(item => item.classNumbers || []))).sort((a, b) => a - b), [managedWorkspaces]);
  const filteredManagedWorkspaces = useMemo(() => managedWorkspaces.filter(item => {
    if (dataSubjectFilter !== "all" && item.subject !== dataSubjectFilter) return false;
    if (dataClassFilter !== "all" && !(item.classNumbers || []).map(String).includes(String(dataClassFilter))) return false;
    return true;
  }), [managedWorkspaces, dataSubjectFilter, dataClassFilter]);
  const workspaceSelection = selectedLocalId ? `local:${selectedLocalId}` : selectedSharedId ? `shared:${selectedSharedId}` : "";
  // 저장된 과목 작업 탭: 지금 화면 학년도·학기의 작업만, 같은 작업(id)의 개인 임시본·학교 공동본을 한 탭으로 묶습니다.
  // 작업 탭은 관리자·담당 학년부장·그 과목 담당 교사에게, 나머지 학교 공동본은 '조회'(결과 확인 바로 열기)로 보여 줍니다.
  const inThisTerm = item => {
    const { semester: term, year } = workspaceScope(item);
    return (!term || term === currentSemesterNumber) && (!year || year === activeTerm.year);
  };
  const workspaceTabs = useMemo(() => {
    const map = new Map();
    const entry = item => map.get(item.id) || { id: item.id, subject: item.subject, year: item.year, semester: item.semester, local: null, shared: null };
    localWorkspaceList.forEach(item => { if (item?.id && inThisTerm(item) && canEditSubject(item.subject)) map.set(item.id, { ...entry(item), local: item }); });
    sharedWorkspaces.forEach(item => {
      if (!item?.id || !inThisTerm(item) || !canEditSubject(item.subject)) return;
      // 다른 과목의 개인본 이름 아래에 공동본 조회 버튼을 붙이지 않는다.
      if (map.has(item.id) && !matchesWorkspace(map.get(item.id).local, workspaceScope(item))) map.delete(item.id);
      map.set(item.id, { ...entry(item), shared: item });
    });
    const populated = tab => hasStudentRows(tab.shared) || hasStudentRows(tab.local);
    return [...map.values()].sort((a, b) => String(a.subject || "").localeCompare(String(b.subject || ""), "ko") ||
      Number(populated(b)) - Number(populated(a)));
  }, [localWorkspaceList, sharedWorkspaces, currentSemesterNumber, accessRole, teacher, grade, semester]); // eslint-disable-line react-hooks/exhaustive-deps
  const viewTabs = useMemo(() => sharedWorkspaces.filter(item => item?.id && inThisTerm(item) && !canEditSubject(item.subject)), [sharedWorkspaces, currentSemesterNumber, accessRole, teacher, grade, semester]); // eslint-disable-line react-hooks/exhaustive-deps
  const currentSnapshot = () => {
    const existing = schoolWorkspaces?.[workspaceId] || selectedShared || null;
    return {
      id: workspaceId,
      ownerId: existing?.ownerId || teacher?.id || accessRole,
      ownerName: existing?.ownerName || teacher?.name || "담당 교사",
      editorIds: subjectCollaborators.map(item => item.id).filter(Boolean),
      editorNames: subjectCollaborators.map(item => item.name).filter(Boolean),
      lastEditedBy: teacher?.id || accessRole,
      lastEditedName: teacher?.name || "담당 교사",
      year: context?.year,
      semester: context?.semester,
      grade: context?.grade || Number(grade),
      subject: context?.subject,
      written,
      performance,
      settings,
      tieScores,
      studentOverrides,
      updatedAt: new Date().toISOString(),
    };
  };
  // 자동 저장: 성적 파일이 들어오면 개인 임시본을 바로 만들고(이후 변경은 위 effect가 이어서 저장),
  // 이미 학교 공동 저장을 한 과목은 수정 내용을 잠시 뒤 학교 공동본에도 자동 반영합니다.
  const [autoSave, setAutoSave] = useState({ local: "", shared: "", syncing: false });
  const sharedHere = matchesWorkspace(schoolWorkspaces?.[workspaceId], context);
  const hasGradeData = written.length > 0 || performance.length > 0;
  const emptyFileBlocked = useMemo(() => sharedHere && hasGradeData &&
    wouldBlankScores({ written, performance }, schoolWorkspaces[workspaceId]),
  [sharedHere, hasGradeData, written, performance, schoolWorkspaces, workspaceId]);
  useEffect(() => {
    if (selectedLocalId || !hasGradeData || !workspaceId || !canEditCurrentSubject) return undefined;
    const timer = window.setTimeout(() => {
      setLocalWorkspaces(current => ({ ...current, [workspaceId]: { ...currentSnapshot(), scoreBase: ancestorFor(workspaceId)?.studentOverrides, dirty: true } }));
      setSelectedLocalId(workspaceId);
    }, 800);
    return () => window.clearTimeout(timer);
  }, [selectedLocalId, hasGradeData, workspaceId, canEditCurrentSubject, written, performance]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (hasGradeData && selectedLocalId) setAutoSave(current => ({ ...current, local: new Date().toISOString() }));
  }, [written, performance, settings, tieScores, studentOverrides, selectedLocalId, hasGradeData]);
  // 동시 작업(같은 과목 선생님 2~3명): 학교 공동본은 저장 직전에 최신본을 다시 읽어 항목별로 합치고(gradeWorkspaceMerge),
  // 30초마다 다른 선생님 변경을 가져오며, 같은 과목을 열어 둔 선생님을 '함께 작업 중'으로 보여 줍니다.
  const ancestorRef = useRef({ id: "", payload: null });
  const workspaceEpoch = useRef(0);
  useEffect(() => () => { workspaceEpoch.current += 1; }, []);
  // 초기화한 뒤에는 화면에 없는 지필·수행을 '내가 지운 것'으로 보지 않아요(같은 과목 다른 선생님 자료가 공동본에서 지워지지 않게)
  const freshStartRef = useRef(false);
  const mineRef = useRef(null);
  const selectedLocalIdRef = useRef("");
  selectedLocalIdRef.current = selectedLocalId;
  const syncingRef = useRef(false);
  const [remoteNote, setRemoteNote] = useState("");
  const [coEditors, setCoEditors] = useState([]);
  const selfId = String(teacher?.id || accessRole || "me");
  const minePayload = () => workspacePayload({ written, performance, settings, tieScores, studentOverrides });
  mineRef.current = minePayload();
  const applyPayload = payload => {
    setActiveView(current => nextResultView(current, written, payload.written));
    setWritten(payload.written);
    setPerformance(payload.performance);
    setSettings(normalizeWorkspaceSnapshot({ settings: payload.settings }).settings);
    setTieScores(payload.tieScores);
    setStudentOverrides(payload.studentOverrides);
  };
  // '다른 선생님 변경' 알림: 마지막으로 고친 사람이 내가 아니고, 화면 설정(작업 정보·기준 저장 시각)이 아닌 실제 내용이 달라졌을 때만
  const selfEditorId = teacher?.id || accessRole;
  const contentOf = payload => { const p = workspacePayload(payload); const { workspaceMeta, criteriaSavedAt, criteriaSavedBy, criteriaSavedSig, ...rest } = p.settings || {}; return { ...p, settings: rest }; };
  const otherEdit = (theirs, merged, mine) => !!theirs?.lastEditedBy && theirs.lastEditedBy !== selfEditorId && !samePayload(contentOf(merged), contentOf(mine));
  const ancestorFor = id => (ancestorRef.current.id === id ? ancestorRef.current.payload : null);
  const reviewScores = (base, theirs, issues) => {
    setScoreReview({ id: workspaceId, base: base?.studentOverrides || {}, remote: theirs.studentOverrides || {}, issues, decisions: {} });
    setRemoteNote("같은 학생의 변경 사항을 확인할 때까지 자동 반영을 멈췄습니다.");
  };
  const acceptScores = () => {
    if (!scoreReview || scoreReview.id !== workspaceId || !canEditCurrentSubject) return;
    // 비교하는 동안 화면에서 다시 고친 점수에는 이전 선택을 적용하지 않는다.
    const pending = mergeScoreEdits(scoreReview.base, studentOverrides, scoreReview.remote).issues;
    if (pending.length && JSON.stringify(pending) !== JSON.stringify(scoreReview.issues)) {
      setScoreReview({ ...scoreReview, issues: pending, decisions: {} });
      return;
    }
    const { merged, issues } = mergeScoreEdits(scoreReview.base, studentOverrides, scoreReview.remote, scoreReview.decisions);
    if (issues.length) { setScoreReview({ ...scoreReview, issues }); return; }
    ancestorRef.current = { id: workspaceId, payload: { ...ancestorFor(workspaceId), studentOverrides: scoreReview.remote } };
    setStudentOverrides(merged);
    setScoreReview(null);
    setRemoteNote("선택한 점수를 반영했습니다. 저장할 때 공동본을 다시 확인합니다.");
  };
  const syncShared = async (draft = currentSnapshot()) => {
    if (scoreReview) { showToast?.("공동본과 다른 점수를 먼저 확인하세요.", "error"); return false; }
    if (!context || !workspaceId || !persist || !canEditCurrentSubject || syncingRef.current) return false;
    // 읽기와 저장 사이에 과목을 바꾸더라도 시작할 때의 자료만 같은 과목에 반영한다.
    const epoch = workspaceEpoch.current;
    const mine = workspacePayload(draft);
    const ancestor = ancestorFor(workspaceId);
    const unsafe = entry => entry && (!matchesWorkspace(entry, context) ||
      (!hasScoreFiles(mine) && hasScoreFiles(entry)) || wouldBlankScores(mine, entry));
    const warn = () => showToast?.("저장된 과목 또는 성적 파일이 현재 작업과 다릅니다. 학교 공동본을 다시 확인해 주세요.", "error");
    if (!isGradeWorkspace(draft, WORK_YEAR, grade) || !matchesWorkspace(draft, context) || unsafe(schoolWorkspaces?.[workspaceId])) { warn(); return false; }
    syncingRef.current = true;
    setAutoSave(current => ({ ...current, syncing: true }));
    try {
      // 최신 학교 공동본을 못 읽었으면(네트워크 등) 옛 내용으로 덮어쓰지 않도록 이번 저장은 미룹니다.
      const unread = {};
      const fresh = await readStorage("kd_teacher_grade_workspaces", unread);
      if (workspaceEpoch.current !== epoch) return false;
      if (fresh === unread && Object.keys(schoolWorkspaces || {}).length) { showToast?.("학교 공동본을 읽지 못해 저장을 잠시 미뤘어요. 잠시 뒤 다시 시도합니다.", "error"); return false; }
      const map = fresh && typeof fresh === "object" && fresh !== unread ? fresh : {};
      const theirs = map[workspaceId];
      if (unsafe(theirs)) { warn(); return false; }
      let blocked = false;
      let pending = null;
      let { merged, conflicts, scoreConflicts } = theirs ? mergeWorkspacePayload(ancestor, mine, theirs) : { merged: mine, conflicts: [] };
      if (scoreConflicts?.length) { reviewScores(ancestor, theirs, scoreConflicts); return false; }
      if (wouldBlankScores(merged, theirs)) { warn(); return false; }
      let snapshot = { ...draft, ...merged };
      // 저장은 저장소의 최신 공동본에 이 과목만 고쳐 넣어요(읽은 뒤 다른 선생님이 다른 과목을 저장했어도 지워지지 않게).
      // 그사이 이 과목도 누가 바꿨으면 그 최신본과 다시 합쳐요.
      const ok = await persist({ teacherGradeWorkspaces: current => {
        const latest = current[workspaceId];
        blocked = !!unsafe(latest) || (!latest && !!(theirs || ancestor));
        if (blocked) throw new Error("공동본이 삭제되거나 다른 과목으로 변경되어 저장을 중단했습니다.");
        // 트랜잭션 재시도 때마다 처음 편집한 값에서 출발한다.
        if (latest) {
          const again = mergeWorkspacePayload(ancestor, mine, latest);
          if (again.scoreConflicts.length) {
            pending = { latest, issues: again.scoreConflicts };
            throw new Error("같은 점수가 수정되어 공동 저장을 멈췄습니다. 두 점수를 비교하세요.");
          }
          if (wouldBlankScores(again.merged, latest)) {
            blocked = true;
            throw new Error("학생 명단이 비어 학교 공동본 저장을 중단했습니다.");
          }
          merged = again.merged;
          conflicts = again.conflicts;
          snapshot = { ...draft, ...merged };
        }
        return { ...current, [workspaceId]: snapshot };
      } });
      if (workspaceEpoch.current !== epoch) return false;
      if (pending) { reviewScores(ancestor, pending.latest, pending.issues); return false; }
      if (ok === false) return false;
      if (blocked) { warn(); return false; }
      ancestorRef.current = { id: workspaceId, payload: workspacePayload(snapshot) }; freshStartRef.current = false;
      // 올렸으니 임시본은 이 공동본 기준으로 '수정 없음'
      const localId = selectedLocalId || workspaceId;
      const editedSince = !samePayload(mineRef.current, mine);
      setLocalWorkspaces(current => current[localId] ? { ...current, [localId]: { ...current[localId], dirty: editedSince, syncedAt: snapshot.updatedAt, scoreBase: merged.studentOverrides } } : current);
      if (!samePayload(merged, mine)) {
        const current = editedSince ? mergeWorkspacePayload(mine, mineRef.current, merged) : null;
        if (current?.scoreConflicts.length) {
          ancestorRef.current.payload = { ...merged, studentOverrides: mine.studentOverrides };
          reviewScores(mine, merged, current.scoreConflicts);
          return false;
        }
        applyPayload(current?.merged || merged);
        if (otherEdit(theirs, merged, mine)) setRemoteNote(`${theirs?.lastEditedName || "다른"} 선생님 변경 내용을 합쳤어요`);
      }
      if (conflicts.length) showToast?.(`같은 항목을 함께 고친 ${conflicts.length}곳은 더 최근에 고친 내용으로 저장했어요.`, "info");
      setAutoSave(current => ({ ...current, shared: new Date().toISOString() }));
      return true;
    } finally {
      syncingRef.current = false;
      setAutoSave(current => ({ ...current, syncing: false }));
    }
  };
  // 내가 이 화면에서 고친 내용이 있으면(마지막으로 받은 학교 공동본과 다르면) 잠시 뒤 합쳐서 반영합니다.
  useEffect(() => {
    if (scoreReview || !sharedHere || !canEditCurrentSubject || !persist || !hasGradeData || emptyFileBlocked) return undefined;
    if (ancestorRef.current.id !== workspaceId) ancestorRef.current = { id: workspaceId, payload: freshStartRef.current ? null : workspacePayload(schoolWorkspaces[workspaceId]) };
    if (ancestorRef.current.payload && sameWorkspaceContent(mineRef.current, ancestorRef.current.payload)) return undefined;
    // 아직 학교 공동본에 못 올린 수정이 있다고 임시본에 표시(올리면 지움). 다음에 열 때 공동본보다 이걸 살립니다.
    const localId = selectedLocalId || workspaceId;
    if (localWorkspaces[localId] && !localWorkspaces[localId].dirty) setLocalWorkspaces(current => current[localId] ? { ...current, [localId]: { ...current[localId], dirty: true } } : current);
    const timer = window.setTimeout(() => { syncShared(); }, 2500);
    return () => window.clearTimeout(timer);
  }, [scoreReview, sharedHere, canEditCurrentSubject, hasGradeData, emptyFileBlocked, workspaceId, written, performance, settings, tieScores, studentOverrides]); // eslint-disable-line react-hooks/exhaustive-deps
  // 30초마다 학교 공동본을 다시 읽어 다른 선생님 변경을 내 화면에 합칩니다.
  useEffect(() => {
    if (schoolOnly || scoreReview || !sharedHere || !workspaceId) return undefined;
    let stopped = false;
    const pull = async () => {
      if (stopped || syncingRef.current || document.hidden || freshStartRef.current) return;
      const epoch = workspaceEpoch.current;
      const fresh = await readStorage("kd_teacher_grade_workspaces", null);
      const theirs = fresh?.[workspaceId];
      if (stopped || epoch !== workspaceEpoch.current || !matchesWorkspace(theirs, context) || syncingRef.current) return;
      const ancestor = ancestorFor(workspaceId);
      if (ancestor && samePayload(theirs, ancestor)) return;
      const { merged, scoreConflicts } = mergeWorkspacePayload(ancestor, mineRef.current, theirs);
      if (scoreConflicts.length) { reviewScores(ancestor, theirs, scoreConflicts); return; }
      ancestorRef.current = { id: workspaceId, payload: workspacePayload(theirs) };
      if (samePayload(merged, theirs)) { const localId = selectedLocalIdRef.current || workspaceId; setLocalWorkspaces(current => current[localId] ? { ...current, [localId]: { ...current[localId], dirty: false, syncedAt: theirs.updatedAt || "" } } : current); }
      if (!samePayload(merged, mineRef.current)) {
        const shown = otherEdit(theirs, merged, mineRef.current);
        applyPayload(merged);
        if (shown) setRemoteNote(`${theirs.lastEditedName || "다른"} 선생님 변경 내용을 가져왔어요 · ${clockOf(theirs.updatedAt)}`);
      }
    };
    const timer = window.setInterval(pull, 30000);
    return () => { stopped = true; window.clearInterval(timer); };
  }, [schoolOnly, scoreReview, sharedHere, workspaceId]); // eslint-disable-line react-hooks/exhaustive-deps
  // 함께 작업 중: 같은 과목 화면을 연 선생님 표시(30초마다 접속 기록, 2분 안 활동만).
  useEffect(() => {
    if (!workspaceId || !context || !canEditCurrentSubject) { setCoEditors([]); return undefined; }
    let stopped = false;
    const beat = async () => {
      if (document.hidden) return;
      const now = new Date().toISOString();
      const result = await updateStorage("kd_tgw_presence", {}, current => {
        const next = {};
        Object.entries(current || {}).forEach(([id, editors]) => {
          const kept = Object.fromEntries(Object.entries(editors || {}).filter(([, info]) => Date.now() - Date.parse(info?.at || 0) < 6 * 3600000));
          if (Object.keys(kept).length) next[id] = kept;
        });
        next[workspaceId] = { ...(next[workspaceId] || {}), [selfId]: { name: teacher?.name || (accessRole === "admin" ? "관리자" : "선생님"), at: now } };
        return next;
      });
      if (!stopped && result?.ok) setCoEditors(activeEditors(result.value, workspaceId, selfId));
    };
    beat();
    const timer = window.setInterval(beat, 30000);
    return () => { stopped = true; window.clearInterval(timer); };
  }, [workspaceId, context?.subject, canEditCurrentSubject, selfId]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!remoteNote) return undefined; const timer = window.setTimeout(() => setRemoteNote(""), 12000); return () => window.clearTimeout(timer); }, [remoteNote]);
  const clockOf = iso => { if (!iso) return ""; const d = new Date(iso); return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; };
  const wouldReplaceFiles = () => {
    const saved = [localWorkspaces[workspaceId], schoolWorkspaces?.[workspaceId]];
    if (!saved.some(item => (!hasGradeData && hasScoreFiles(item)) || wouldBlankScores(mineRef.current, item))) return false;
    showToast?.("저장된 성적 파일이 있어 빈 작업으로 덮어쓰지 않았습니다. 과목 변경에서 저장본을 열어 주세요.", "error");
    return true;
  };
  const saveLocalWorkspace = () => {
    if (!context || !workspaceId) { showToast?.("담당 과목을 먼저 선택해주세요.", "error"); return; }
    if (!canEditCurrentSubject) { showToast?.("이 과목의 성적 산출 자료를 저장할 권한이 없습니다.", "error"); return; }
    if (wouldReplaceFiles()) return;
    const snapshot = { ...currentSnapshot(), scoreBase: ancestorFor(workspaceId)?.studentOverrides, dirty: !sharedHere || !sameWorkspaceContent(mineRef.current, ancestorFor(workspaceId) || {}) };
    setLocalWorkspaces(current => ({ ...current, [workspaceId]: snapshot }));
    setSelectedLocalId(workspaceId);
    setSelectedSharedId("");
    showToast?.(`${context.subject} 개인 임시본을 저장했습니다.`, "success");
  };
  const publishWorkspace = async () => {
    if (!context || !workspaceId) { showToast?.("담당 과목을 먼저 선택해주세요.", "error"); return; }
    if (!canEditCurrentSubject) { showToast?.("이 과목의 학교 공동본을 수정할 권한이 없습니다.", "error"); return; }
    if (wouldReplaceFiles()) return;
    setLocalWorkspaces(current => ({ ...current, [workspaceId]: { ...currentSnapshot(), scoreBase: ancestorFor(workspaceId)?.studentOverrides, dirty: true } }));
    const ok = await syncShared();
    if (ok !== false) { setSelectedSharedId(workspaceId); setSelectedLocalId(""); showToast?.(`${context.subject} 자료를 학교 공동 저장본으로 반영했습니다. 같은 과목 선생님 작업과 자동으로 합쳐져요.`, "success"); }
  };
  const saveCriteriaSettings = async () => {
    if (!context || !workspaceId) { showToast?.("담당 과목을 먼저 선택해주세요.", "error"); return; }
    if (!canEditCurrentSubject) { showToast?.("이 과목의 산출 기준을 저장할 권한이 없습니다.", "error"); return; }
    if (wouldReplaceFiles()) return;
    setCriteriaSaving(true);
    try {
      const savedSettings = { ...settings, criteriaSavedSig: criteriaSignature, criteriaSavedAt: new Date().toISOString(), criteriaSavedBy: teacher?.name || (accessRole === "admin" ? "관리자" : "") };
      setSettings(savedSettings);
      const snapshot = { ...currentSnapshot(), settings: savedSettings };
      setLocalWorkspaces(current => ({ ...current, [workspaceId]: { ...snapshot, scoreBase: ancestorFor(workspaceId)?.studentOverrides, dirty: true } }));
      setSelectedLocalId(workspaceId);
      const alreadyShared = sharedHere || !!selectedSharedId;
      if (alreadyShared && persist) {
        const ok = await syncShared(snapshot);
        if (ok === false) return;
      }
      showToast?.(`${context.subject} 산출 기준을 저장했습니다.`, "success");
    } finally {
      setCriteriaSaving(false);
    }
  };
  const applyWorkspace = (item, viewOnly = false) => {
    setSchoolOnly(viewOnly);
    workspaceEpoch.current += 1;
    freshStartRef.current = false;
    setRemoteNote("");
    setScoreReview(null);
    setNameEntry(null);
    setAutoSave({ local: "", shared: "", syncing: false });
    const normalized = normalizeWorkspaceSnapshot(item);
    ancestorRef.current = { id: "", payload: null };
    if (item?.subject) setDraftSubject(item.subject);
    setWritten(normalized.written);
    setPerformance(normalized.performance);
    setSettings(normalized.settings);
    setTieScores(normalized.tieScores);
    setStudentOverrides(normalized.studentOverrides || {});
    setStudentEditor(null);
    const first = [...normalized.written].sort((a, b) => writtenOrder(a) - writtenOrder(b))
      .find(file => hasStudentRows({ written: [file] }));
    setActiveView(first?.id || "combined");
    setClassFilter("all");
    setGradeFilter("all");
    setMinimumFilter("all");
    setSearch("");
    setUploadMessages([]); setUploadChecks([]);
  };
  // 과목 작업 열기(편집 가능한 과목): 개인 임시본과 학교 공동본 중 무엇을 열지 정합니다.
  //  - 임시본에 아직 공동본에 못 올린 수정(dirty)이 없으면 → 학교 공동본(최신)을 엽니다.
  //    (예전엔 임시본을 먼저 열어서, 다른 컴퓨터·다른 선생님이 고친 최신본을 옛 임시본이 다시 덮어쓰는 일이 있었습니다.)
  //  - 임시본에 못 올린 수정이 있고 그사이 공동본도 바뀌었으면 → 둘을 합쳐서(항목별로 더 최근 것) 엽니다.
  //  - 공동본이 없으면 임시본을 엽니다.
  // 백업: 학교 공동본으로 바꾸기 전, 내용이 다른 이 컴퓨터의 임시본을 과목마다 최근 3개까지 따로 보관합니다.
  const backupKey = `${storageKey}_backup`;
  const [lastBackup, setLastBackup] = useState(null);
  const backupLocal = (item, label) => {
    if (!item?.id) return;
    const entry = { savedAt: new Date().toISOString(), item, label };
    try {
      const all = JSON.parse(localStorage.getItem(backupKey) || "{}") || {};
      all[item.id] = [entry, ...(Array.isArray(all[item.id]) ? all[item.id] : [])].slice(0, 3);
      localStorage.setItem(backupKey, JSON.stringify(all));
    } catch { /* 저장 공간이 부족하면 이번 화면에서만 되돌리기 가능 */ }
    setLastBackup(entry);
  };
  const restoreBackup = () => {
    const item = lastBackup?.item;
    if (!item?.id || !isGradeWorkspace(item,WORK_YEAR,grade)) return;
    if (!window.confirm(`${clockOf(lastBackup.savedAt)}에 보관한 이 컴퓨터의 이전 임시본으로 되돌릴까요? 되돌린 내용이 학교 공동본에도 반영됩니다.`)) return;
    const shared = sharedWorkspaces.find(entry => entry.id === item.id);
    applyWorkspace(item);
    if (shared) ancestorRef.current = { id: item.id, payload: workspacePayload(shared) };
    setSelectedLocalId(item.id);
    setLastBackup(null);
    showToast?.("이전 임시본으로 되돌렸어요. 잠시 뒤 학교 공동본에도 반영됩니다.", "success");
  };
  // 열람 전용은 임시본과 병합하지 않고 학교에 저장된 학생과 점수를 그대로 보여 준다.
  const viewSchool = item => {
    if (!matchesWorkspace(item, activeTerm)) return false;
    restoredRef.current = true;
    setPendingJump(null);
    setSelectedLocalId("");
    setSelectedSharedId(item.id);
    setLastBackup(null);
    applyWorkspace(item, true);
    setPanelMode("analysis");
    setResultLookState("dashboard");
    setCalcStep(3);
    setSubjOpen(false);
    return true;
  };
  const inspectSchool = async item => {
    if (refreshing || !matchesWorkspace(item, activeTerm)) return;
    const epoch = workspaceEpoch.current;
    const before = mineRef.current;
    setRefreshing(true);
    try {
      const map = await readStorage("kd_teacher_grade_workspaces", null, { throwOnError: true, displayOnly: true });
      if (epoch !== workspaceEpoch.current || !samePayload(before, mineRef.current) || !subjectTrigger.current?.isConnected ||
          subjectTrigger.current.getAttribute("aria-expanded") !== "true") return;
      const latest = map?.[item.id];
      if (!matchesWorkspace(latest, workspaceScope(item)) || !viewSchool(workspaceEntry(item.id, latest))) {
        setSubjOpen(false);
        showToast?.("공동본이 변경되었습니다. 현재 학기와 과목을 다시 확인해 주세요.", "error");
        return;
      }
      setRefreshed({ base: db?.teacherGradeWorkspaces, map });
    } catch {
      if (epoch === workspaceEpoch.current) {
        setSubjOpen(false);
        showToast?.("공동본을 읽지 못했습니다. 현재 화면의 자료를 유지합니다.", "error");
      }
    } finally {
      setRefreshing(false);
    }
  };
  const openWorkspace = (id, shared = sharedWorkspaces.find(entry => entry.id === id)) => {
    const local = localWorkspaces[id];
    // 같은 키의 이전 학기 개인본 또는 비어 있는 미전송 파일은 별도로 남겨 둔다.
    if (local && shared && matchesWorkspace(shared, activeTerm) && hasStudentRows(shared) &&
        (!matchesWorkspace(local, activeTerm) || (local.dirty && matchesWorkspace(local, workspaceScope(shared))
          && (wouldBlankScores(local, shared) || replacedWrittenExam(local, shared))))) {
      showToast?.("이 컴퓨터의 임시본은 그대로 두고 학교 공동본을 열람합니다.", "info");
      return viewSchool(shared);
    }
    if ([local, shared].some(item => item && !isGradeWorkspace(item, WORK_YEAR, grade))) {
      showToast?.(`${WORK_YEAR}학년도 ${grade}학년 자료만 열 수 있습니다.`, "error");
      return false;
    }
    if (local && shared && !matchesWorkspace(local, workspaceScope(shared))) {
      showToast?.("같은 저장 키의 과목 정보가 달라 두 자료를 합치지 않았습니다. 데이터 관리에서 확인해 주세요.", "error");
      return false;
    }
    if (!local && !shared) return false;
    setSelectedLocalId(id);
    setSelectedSharedId("");
    setLastBackup(null);
    const differs = local && shared && !sameWorkspaceContent(local, shared);
    // 빈 임시본의 기본 설정을 실제 성적이 있는 공동본에 다시 올리지 않는다.
    // 반대 경우에도 파일이 있는 임시본이 화면에서 사라지지 않게 한다.
    const useShared = hasStudentRows(local) !== hasStudentRows(shared) ? hasStudentRows(shared)
      : hasScoreFiles(local) === hasScoreFiles(shared) ? !local?.dirty : hasScoreFiles(shared);
    if (shared && useShared) {
      if (differs) backupLocal(local, "최신 학교 공동본으로 열었어요");
      // 이 컴퓨터에서 더 나중에 고친 추정분할 컷이 있으면 그 컷을 살려요(공동본에 못 올라간 채 닫았을 때)
      const keepCuts = Date.parse(local?.settings?.manualCutsAt || "") > (Date.parse(shared?.settings?.manualCutsAt || "") || 0);
      if (keepCuts) { applyWorkspace({ ...shared, settings: { ...(shared.settings || {}), manualCuts: local.settings.manualCuts, manualCutsAt: local.settings.manualCutsAt } }); ancestorRef.current = { id, payload: workspacePayload(shared) }; setLocalWorkspaces(current => ({ ...current, [id]: { ...shared, settings: { ...(shared.settings || {}), manualCuts: local.settings.manualCuts, manualCutsAt: local.settings.manualCutsAt }, id, dirty: true, syncedAt: shared.updatedAt || "" } })); return true; }
      applyWorkspace(shared);
      ancestorRef.current = { id, payload: workspacePayload(shared) };
      setLocalWorkspaces(current => ({ ...current, [id]: { ...shared, id, dirty: false, syncedAt: shared.updatedAt || "" } }));
      return true;
    }
    const scoresChanged = shared && local.scoreBase &&
      JSON.stringify(local.scoreBase) !== JSON.stringify(shared.studentOverrides || {});
    if (shared && (scoresChanged || local.syncedAt !== (shared.updatedAt || "") || hasScoreFiles(local) !== hasScoreFiles(shared))) {
      if (differs) backupLocal(local, "합치기 전 임시본도 보관했어요");
      const scoreBase = local.scoreBase || {};
      const { merged, scoreConflicts } = mergeWorkspacePayload({ studentOverrides: scoreBase }, local, shared);
      applyWorkspace({ ...shared, ...merged });
      ancestorRef.current = { id, payload: workspacePayload(shared) };
      if (scoreConflicts.length) {
        ancestorRef.current.payload.studentOverrides = scoreBase;
        setScoreReview({ id, base: scoreBase, remote: shared.studentOverrides || {}, issues: scoreConflicts, decisions: {} });
        return true;
      }
      setRemoteNote("이 컴퓨터에 남아 있던 수정과 최신 학교 공동본을 합쳤어요");
      return true;
    }
    applyWorkspace(local);
    if (shared) ancestorRef.current = { id, payload: workspacePayload(shared) };
    return true;
  };
  const loadWorkspaceSelection = value => {
    setSubjOpen(false);
    if (!value) { startNewWorkspace(); return; }
    const [source, ...idParts] = value.split(":");
    const id = idParts.join(":");
    const sharedItem = sharedWorkspaces.find(entry => entry.id === id);
    const subjectOfId = (source === "shared" ? sharedItem : localWorkspaces[id] || sharedItem)?.subject;
    if (source === "shared" && sharedItem && localWorkspaces[id] &&
        !matchesWorkspace(localWorkspaces[id], workspaceScope(sharedItem)) && viewSchool(sharedItem)) return;
    if (canEditSubject(subjectOfId)) {
      if (!openWorkspace(id)) return;
      setCalcStep(1);
      setPendingJump({ step: 3, soft: true, id, tries: 0 });
      return;
    }
    if (source === "local") {
      const item = localWorkspaces[id];
      if (!item) return;
      setSelectedLocalId(id);
      setSelectedSharedId("");
      applyWorkspace(item);
      setCalcStep(1);
      setPendingJump({ step: 3, soft: true, id, tries: 0 });
      return;
    }
    const item = sharedWorkspaces.find(entry => entry.id === id);
    if (!item) return;
    setSelectedSharedId(id);
    setSelectedLocalId("");
    applyWorkspace(item);
    // 담당이 아닌 과목은 조회만 하므로 결과 확인으로 바로 갑니다. 담당 과목도 입력이 끝났으면 결과 확인부터.
    if (!canEditSubject(item.subject)) setCalcStep(3);
    else { setCalcStep(1); setPendingJump({ step: 3, soft: true, id, tries: 0 }); }
  };
  const startNewWorkspace = subjectOverride => {
    setSchoolOnly(false);
    workspaceEpoch.current += 1;
    setPendingJump(null);
    setRemoteNote("");
    setScoreReview(null);
    setNameEntry(null);
    setAutoSave({ local: "", shared: "", syncing: false });
    ancestorRef.current = { id: "", payload: null }; freshStartRef.current = true;
    const fresh = defaultWorkspace();
    const requested = text(subjectOverride);
    const nextSubject = requested || (accessRole === "teacher"
      ? (ownsSubjectName(draftSubject) ? draftSubject : editableSubjectNames[0] || "")
      : draftSubject);
    setDraftSubject(nextSubject);
    // 같은 과목으로 다시 시작하면 아래 과목 구분 효과가 다시 돌지 않으므로 여기서 바로 정합니다.
    fresh.settings.courseType = defaultCourseType(nextSubject) || fresh.settings.courseType;
    fresh.settings.workspaceMeta = {
      year: WORK_YEAR,
      semester: semester === "sem2" ? 2 : 1,
      grade: Number(grade),
      subject: nextSubject,
    };
    setSelectedLocalId(""); setSelectedSharedId(""); setWritten([]); setPerformance([]); setSettings(fresh.settings); setTieScores({}); setStudentOverrides({}); setStudentEditor(null);
    setActiveView("combined"); setClassFilter("all"); setGradeFilter("all"); setMinimumFilter("all"); setSearch(""); setUploadMessages([]); setUploadChecks([]);
  };
  const chooseSubject = subject => {
    const target = { ...activeTerm, subject };
    if (!subject || !canEditSubject(subject)) return;
    const id = savedSubjectId(workspaceTabs, target, assignedSubjects);
    if (!schoolOnly && hasStudentRows(mineRef.current) && (id ? id === selectedId : matchesWorkspace(context, target))) { setSubjOpen(false); return; }
    if (id) { loadWorkspaceSelection(`${workspaceTabs.find(tab => tab.id === id)?.local ? "local" : "shared"}:${id}`); return; }
    startNewWorkspace(subject);
    setCalcStep(1);
    setSubjOpen(false);
  };
  const refreshSchool = async () => {
    if (refreshing || !context || !canEditCurrentSubject || (hasGradeData && !emptyFileBlocked)) return;
    const epoch = workspaceEpoch.current;
    const before = mineRef.current;
    setRefreshing(true);
    try {
      const map = await readStorage("kd_teacher_grade_workspaces", {}, { throwOnError: true });
      if (epoch !== workspaceEpoch.current || !samePayload(before, mineRef.current)) return;
      const tabs = Object.entries(map || {}).map(([id, item]) => ({ id, shared: workspaceEntry(id, item) }))
        .filter(({ shared }) => matchesWorkspace(shared, activeTerm) && canEditSubject(shared.subject));
      const id = savedSubjectId(tabs, context, assignedSubjects);
      if (!id || !hasScoreFiles(map[id])) {
        showToast?.(`${context.semester}학기 ${context.subject} 학교 공동본에서 성적 파일을 찾지 못했습니다. 올린 기기에서 학교 공동 저장을 확인해 주세요.`, "info");
        return;
      }
      const latest = workspaceEntry(id, map[id]);
      if (emptyFileBlocked ? !viewSchool(latest) : !openWorkspace(id, latest)) return;
      setRefreshed({ base: db?.teacherGradeWorkspaces, map });
      setPendingJump({ step: 3, soft: true, id, tries: 0 });
      showToast?.(`${context.subject} 학교 공동본을 불러왔습니다.`, "success");
    } catch {
      showToast?.("학교 공동본을 읽지 못했습니다. 연결을 확인하고 다시 시도해 주세요.", "error");
    } finally {
      setRefreshing(false);
    }
  };
  const deleteLocalWorkspaceById = item => {
    const id = item?.id;
    if (!id || !isGradeWorkspace(localWorkspaces[id], WORK_YEAR, grade)) return;
    if (!window.confirm(`${item.subject || "이 과목"} 개인 임시본을 삭제할까요?`)) return;
    setLocalWorkspaces(current => { const next = { ...current }; delete next[id]; return next; });
    if (selectedLocalId === id) startNewWorkspace();
    showToast?.("개인 임시본을 삭제했습니다.", "success");
  };
  const deleteSharedWorkspace = async item => {
    const id = item?.id;
    if (!id || !isGradeWorkspace(schoolWorkspaces?.[id], WORK_YEAR, grade)) return;
    if (!canDeleteSubject(schoolWorkspaces[id].subject)) { showToast?.("이 과목 담당 교사 또는 관리자만 학교 공동본을 삭제할 수 있습니다.", "error"); return; }
    if (!window.confirm(`${item.subject || "이 과목"} 학교 공동본을 삭제할까요? 같은 과목 담당 교사 화면에서도 제거됩니다.`)) return;
    // 그사이 다른 선생님이 저장한 다른 과목을 덮어쓰지 않도록 최신본을 다시 읽어 이 과목만 뺍니다.
    const unread = {};
    const fresh = await readStorage("kd_teacher_grade_workspaces", unread);
    if (fresh === unread) { showToast?.("학교 공동본을 읽지 못해 삭제를 미뤘어요. 잠시 뒤 다시 시도해 주세요.", "error"); return; }
    const ok = await persist?.({ teacherGradeWorkspaces: current => removeGradeWorkspaces(current, [id], WORK_YEAR, grade) });
    if (ok === false) return;
    if (selectedSharedId === id) startNewWorkspace();
    showToast?.("학교 공동본을 삭제했습니다.", "success");
  };
  const clearCurrentGradeLocalData = () => {
    const count = localWorkspaceList.length;
    if (!count) return;
    if (!window.confirm(`${WORK_YEAR}학년도 ${grade}학년 개인 임시본 ${count}개를 모두 삭제할까요? 학교 공동본은 유지됩니다.`)) return;
    const ids = localWorkspaceList.map(item => item.id);
    setLocalWorkspaces(current => removeGradeWorkspaces(current, ids, WORK_YEAR, grade));
    startNewWorkspace();
    showToast?.(`${grade}학년 개인 임시본을 모두 초기화했습니다.`, "success");
  };
  const clearCurrentGradeSharedData = async () => {
    if (accessRole !== "admin") return;
    const targetIds = sharedWorkspaces.map(item => item.id);
    if (!targetIds.length) return;
    if (!window.confirm(`${WORK_YEAR}학년도 ${grade}학년 학교 공동본 ${targetIds.length}개를 모두 삭제할까요? 이 작업은 모든 담당 교사에게 적용됩니다.`)) return;
    // 확인한 목록만 지운다. 그사이 추가된 과목과 다른 학년도 자료는 보존한다.
    const ok = await persist?.({ teacherGradeWorkspaces: current => removeGradeWorkspaces(current, targetIds, WORK_YEAR, grade) });
    if (ok === false) return;
    if (targetIds.includes(selectedSharedId)) startNewWorkspace();
    showToast?.(`${grade}학년 학교 공동본을 모두 초기화했습니다.`, "success");
  };
  const weightTotal = useMemo(() => {
    const uploadedWritten = sortedWritten.reduce((sum, item) => sum + (asNumber(item.weight) || 0), 0);
    const planned = plannedWritten.reduce((sum, item) => sum + (asNumber(item.weight) || 0), 0);
    const performanceWeight = canonicalAreas.reduce((sum, area) => sum + (asNumber(area.weight) || 0), 0);
    return {
      uploadedWritten: roundTo(uploadedWritten, 2),
      plannedWritten: roundTo(planned, 2),
      written: roundTo(uploadedWritten + planned, 2),
      performance: roundTo(performanceWeight, 2),
      total: roundTo(uploadedWritten + planned + performanceWeight, 2),
    };
  }, [sortedWritten, plannedWritten, canonicalAreas]);
  // 산출 기준 저장 여부: 저장할 때의 기준(비율·만점·등급·성취도 방식·동점자)과 지금 기준이 같으면 '저장됨'.
  // 추정분할 A~D 컷은 NEIS 확정 뒤 나중에 넣는 값이라 기준에서 뺍니다(컷을 넣거나 비워도 다시 저장할 필요 없음).
  // 숫자는 Number로 맞춰, 공동본과 합칠 때 "30"/30처럼 형태만 달라져도 '바뀜'으로 보지 않게 합니다.
  const criteriaSignature = useMemo(() => {
    const n = value => (Number.isFinite(Number(value)) ? Number(value) : 0);
    return JSON.stringify([
      Number(settings.gradeSystem) || 5, settings.courseType || "", settings.achievementMode || "", Number(settings.tieItemCount) || 0,
      (settings.plannedWritten || []).map(item => [text(item.title), n(item.weight), n(item.maxScore)]),
      sortedWritten.map(item => [text(item.title), n(item.weight), n(item.maxScore)]),
      canonicalAreas.map(area => [text(area.name), n(area.weight), n(area.maxScore)]),
    ]);
  }, [settings.gradeSystem, settings.courseType, settings.achievementMode, settings.tieItemCount, settings.plannedWritten, sortedWritten, canonicalAreas]);
  const criteriaSaved = !!settings.criteriaSavedSig && settings.criteriaSavedSig === criteriaSignature;
  const criteriaChanged = !!settings.criteriaSavedSig && !criteriaSaved;
  const weightsOk = Math.abs(weightTotal.total - 100) < 1e-9;
  // 결과 확인(3단계)으로 넘어가기 전 필수: 반영비율 100% · 산출 기준 저장 · 학교 공동 저장(수정 권한이 있을 때만)
  const gateRequired = !!context && canEditCurrentSubject;
  const gatePassed = !gateRequired || (weightsOk && criteriaSaved && (sharedHere || !persist));
  // 한 번 기준을 저장한 작업은 이후 비율·만점을 고쳐도(합계 100%일 때) 잠시 뒤 기준을 자동으로 다시 저장합니다.
  // 매번 '다시 저장'을 누르지 않아도 되고, 공동 저장된 과목은 자동 반영으로 같은 과목 선생님께도 전해집니다.
  useEffect(() => {
    if (!gateRequired || !settings.criteriaSavedSig || criteriaSaved || !weightsOk) return undefined;
    const timer = window.setTimeout(() => {
      setSettings(current => ({ ...current, criteriaSavedSig: criteriaSignature, criteriaSavedAt: new Date().toISOString(), criteriaSavedBy: teacher?.name || (accessRole === "admin" ? "관리자" : "") }));
    }, 1200);
    return () => window.clearTimeout(timer);
  }, [gateRequired, settings.criteriaSavedSig, criteriaSaved, weightsOk, criteriaSignature]); // eslint-disable-line react-hooks/exhaustive-deps
  const gateRef = useRef(null);
  const resultsRef = useFitTop();
  // 선생님 ZONE 홈의 바로가기는 같은 학기의 지정 과목 작업을 연 뒤 요청한 단계로 이동한다.
  const [pendingJump, setPendingJump] = useState(null);
  const restoredRef = useRef(false);
  useEffect(() => {
    if (!jumpRequest?.nonce) return;
    const { id } = jumpRequest;
    if (id) {
      const source = matchesWorkspace(localWorkspaces[id], activeTerm) ? "local"
        : matchesWorkspace(sharedWorkspaces.find(item => item.id === id), activeTerm) ? "shared" : "";
      if (!source) return;
      restoredRef.current = true;
      loadWorkspaceSelection(`${source}:${id}`);
    }
    setPendingJump({ ...jumpRequest, tries: 0 });
  }, [jumpRequest?.nonce]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!pendingJump) return;
    // 작업을 연 상태가 반영될 때까지(최대 몇 번의 렌더) 기다렸다가 단계 이동. 결과 확인은 저장 단계 확인을 거칩니다.
    if (pendingJump.id && workspaceId !== pendingJump.id && pendingJump.tries < 3) { setPendingJump(current => current && { ...current, tries: current.tries + 1 }); return; }
    setPendingJump(null);
    // soft: 입력·저장이 끝난 과목(기준 저장 + 공동 저장)만 결과 확인으로 열고, 아니면 지금 단계 그대로 둡니다.
    if (pendingJump.soft) { if (schoolOnly || (hasGradeData && settings.criteriaSavedSig && gatePassed)) setCalcStep(3); return; }
    if (pendingJump.step === 3) goToStep(3); else setCalcStep(pendingJump.step || 1);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, [pendingJump, workspaceId]); // eslint-disable-line react-hooks/exhaustive-deps
  // 개인 임시본이 없는 기기에서도 현재 학기 담당 과목 공동본을 즉시 연다.
  // 과목 없이 단계만 지정한 바로가기도 같은 복구를 거친다.
  useEffect(() => {
    if (restoredRef.current || freshStartRef.current || !context?.subject || !canEditCurrentSubject) return;
    const id = (hasStudentRows(mineRef.current) && selectedLocalId) || savedSubjectId(workspaceTabs, context, assignedSubjects) || selectedLocalId;
    if (!id) return;
    restoredRef.current = true;
    if (openWorkspace(id) && !(jumpRequest?.nonce && !jumpRequest.id)) {
      setPendingJump({ step: 3, soft: true, id, tries: 0 });
    }
  }, [sharedWorkspaces, draftSubject]); // eslint-disable-line react-hooks/exhaustive-deps
  const jumpToGate = () => { setCalcStep(2); window.setTimeout(() => gateRef.current?.scrollIntoView({ behavior: "smooth", block: "center" }), 60); };
  const goToStep = step => {
    if (step === 3 && !gatePassed) {
      setCalcStep(2);
      showToast?.(!weightsOk ? "반영비율을 100%로 맞춘 뒤 산출 기준을 저장해 주세요." : !criteriaSaved ? "산출 기준 저장을 먼저 해 주세요." : "학교 공동 저장을 해야 결과 확인으로 넘어갈 수 있어요.", "error");
      window.setTimeout(() => gateRef.current?.scrollIntoView({ behavior: "smooth", block: "center" }), 60);
      return;
    }
    setCalcStep(step);
  };

  // 선택과목도 고정분할(A 90 · B 80 · C 70 · D 60 · 60 미만 E)과 추정분할(A/B~D/E 컷, 미도달 없음)을 모두 씁니다.
  // 추정분할로 바꿀 때 컷이 공통과목 고정분할 기본값 그대로면 비워서 NEIS 추정분할점수를 입력하게 합니다.
  const toElectiveCuts = cuts => (["ab", "bc", "cd", "de"].every(key => Number(cuts?.[key]) === FIXED_COMMON_CUTS[key]) ? { ab: "", bc: "", cd: "", de: "", ei: null } : cuts);
  const changeCourseType = (courseType, manual = true) => setSettings(current => ({ ...current, courseType, ...(manual ? { courseTypeManual: true } : {}), ...(courseType === "elective" && current.achievementMode === "manual" ? { manualCuts: toElectiveCuts(current.manualCuts) } : {}) }));
  // 과목 구분 기본값: 2022 개정 교육과정 구분으로 정합니다(공통과목만 '공통과목', 일반·진로·융합선택은 '선택과목').
  // 예전엔 모든 과목이 공통과목으로 시작해 대수·미적분Ⅰ 같은 일반선택에도 '미도달'이 붙었습니다. 선생님이 직접 바꾸면 그대로 둡니다.
  const inferredCourseType = useMemo(() => defaultCourseType(context?.subject), [context?.subject]);
  useEffect(() => {
    if (ancestorRef.current.id || !inferredCourseType || settings.courseTypeManual || readOnlyWorkspace || settings.courseType === inferredCourseType) return;
    changeCourseType(inferredCourseType, false);
  }, [inferredCourseType, settings.courseTypeManual, readOnlyWorkspace]); // eslint-disable-line react-hooks/exhaustive-deps
  const updateWrittenWeight = (id, value) => setWritten(current => current.map(item => item.id === id ? { ...item, weight: asNumber(value) ?? 0 } : item));
  const addPlannedWritten = () => setSettings(current => {
    const list = Array.isArray(current.plannedWritten) ? current.plannedWritten : [];
    const usedOrders = new Set([...sortedWritten.map(writtenOrder), ...list.map(item => Number(item.order) || 99)]);
    let order = 1;
    while (usedOrders.has(order)) order += 1;
    const item = { id: `planned-${Date.now()}`, title: `${order}차 정기시험`, order, maxScore: 100, weight: Math.max(0, roundTo(100 - weightTotal.total, 2) || 0) };
    return {
      ...current,
      plannedWritten: [...list, item],
      minimumAchievement: list.length ? current.minimumAchievement : { ...(current.minimumAchievement || {}), nextExamLabel: item.title, nextExamWeight: item.weight, nextExamMax: item.maxScore },
    };
  });
  const updatePlannedWritten = (id, patch) => setSettings(current => {
    const list = (Array.isArray(current.plannedWritten) ? current.plannedWritten : []).map(item => item.id === id ? { ...item, ...patch } : item);
    const first = list[0];
    return {
      ...current,
      plannedWritten: list,
      minimumAchievement: first ? {
        ...(current.minimumAchievement || {}),
        nextExamLabel: first.title,
        nextExamWeight: first.weight,
        nextExamMax: first.maxScore,
      } : current.minimumAchievement,
    };
  });
  const removePlannedWritten = id => setSettings(current => {
    const list = (Array.isArray(current.plannedWritten) ? current.plannedWritten : []).filter(item => item.id !== id);
    const first = list[0];
    return {
      ...current,
      plannedWritten: list,
      minimumAchievement: first ? {
        ...(current.minimumAchievement || {}),
        nextExamLabel: first.title,
        nextExamWeight: first.weight,
        nextExamMax: first.maxScore,
      } : { ...(current.minimumAchievement || {}), nextExamWeight: 0 },
    };
  });
  const updateMinimumPlanning = patch => setSettings(current => {
    const currentMinimum = defaultMinimumSettings(current, weightTotal.total);
    const nextMinimum = { ...currentMinimum, ...patch };
    const planned = Array.isArray(current.plannedWritten) ? [...current.plannedWritten] : [];
    if (planned[0]) planned[0] = {
      ...planned[0],
      ...(Object.prototype.hasOwnProperty.call(patch, "nextExamLabel") ? { title: patch.nextExamLabel } : {}),
      ...(Object.prototype.hasOwnProperty.call(patch, "nextExamWeight") ? { weight: asNumber(patch.nextExamWeight) ?? 0 } : {}),
      ...(Object.prototype.hasOwnProperty.call(patch, "nextExamMax") ? { maxScore: asNumber(patch.nextExamMax) ?? 100 } : {}),
    };
    return { ...current, plannedWritten: planned, minimumAchievement: nextMinimum };
  });
  const removeWritten = id => { const it = written.find(item => item.id === id); if (!window.confirm(`${it?.label || it?.name || "이 지필"} 자료를 지울까요? 학교 공동본에도 반영돼요.`)) return; setWritten(current => current.filter(item => item.id !== id)); if (activeView === id) setActiveView("combined"); };
  // 객관식 + 논술형 나누기: 올린 파일은 객관식으로 두고, 논술형 파일은 나중에 올리거나 바꿀 수 있습니다.
  const toggleWrittenSplit = id => setWritten(current => current.map(item => item.id !== id ? item : isSplitWritten(item) ? unsplitWritten(item) : splitWritten(item)));
  const updateWrittenSplit = (id, patch) => setWritten(current => current.map(item => {
    if (item.id !== id || !isSplitWritten(item)) return item;
    const next = { ...item.split, ...patch };
    return recombineWritten({ ...item, split: { mcMax: Math.max(1, asNumber(next.mcMax) ?? 1), essayMax: Math.max(1, asNumber(next.essayMax) ?? 1) } });
  }));
  const clearWrittenPart = (id, part) => setWritten(current => current.map(item => item.id === id ? removeWrittenPart(item, part) : item));
  const pickWrittenFile = (id, part = "") => { writtenPartTargetRef.current = { id, part }; writtenPartInputRef.current?.click(); };
  const writtenPartsEditor = item => <WrittenPartsEditor inline={lightNew} item={item} readOnly={readOnlyWorkspace} onToggle={() => toggleWrittenSplit(item.id)} onSplit={patch => updateWrittenSplit(item.id, patch)} onPick={part => pickWrittenFile(item.id, part)} onClear={part => clearWrittenPart(item.id, part)} />;
  const plannedPartsEditor = item => <PlannedSplitEditor inline={lightNew} item={item} readOnly={readOnlyWorkspace} onToggle={() => togglePlannedSplit(item)} onSplit={patch => updatePlannedSplit(item, patch)} />;
  const togglePlannedSplit = item => updatePlannedWritten(item.id, item.split ? { split: null, maxScore: item.split.mcMax + item.split.essayMax } : { split: defaultWrittenSplit(item.maxScore), maxScore: 100 });
  const updatePlannedSplit = (item, patch) => {
    const next = { ...item.split, ...patch };
    const split = { mcMax: Math.max(1, asNumber(next.mcMax) ?? 1), essayMax: Math.max(1, asNumber(next.essayMax) ?? 1) };
    updatePlannedWritten(item.id, { split, maxScore: split.mcMax + split.essayMax });
  };
  const byAreaItem = performance.find(item => item.byArea) || null;
  const classFiles = performance.filter(item => !item.byArea).sort((a, b) => (a.classes[0] || 0) - (b.classes[0] || 0));
  const performanceCount = byAreaItem ? byAreaItem.areas.length : performance.reduce((sum, item) => sum + item.classes.length, 0);
  const performanceHint = byAreaItem ? `수행 영역 ${performanceCount}개` : `수행 ${performanceCount}반`;
  const removeArea = areaId => { const area = byAreaItem?.areas.find(item => item.id === areaId); if (!area || !window.confirm(`수행 영역 '${area.name}'을 지울까요? 학교 공동본에도 반영돼요.`)) return; setPerformance(current => current.flatMap(item => { if (!item.byArea) return [item]; const next = removeAreaFile(item, areaId); return next ? [next] : []; })); };
  const moveArea = (areaId, delta) => setPerformance(current => current.map(item => item.byArea ? moveAreaFile(item, areaId, delta) : item));
  const removePerformance = id => { const it = performance.find(item => item.id === id); if (!window.confirm(`${it?.classes?.length ? `${it.classes.join(", ")}반 수행평가` : "이 수행평가"} 파일을 지울까요? 학교 공동본에도 반영돼요.`)) return; setPerformance(current => current.filter(item => item.id !== id)); };
  const addPlannedPerformance = () => setSettings(current => {
    const list = Array.isArray(current.plannedPerformance) ? current.plannedPerformance : [];
    const order = list.length;
    return {
      ...current,
      plannedPerformance: [...list, { id: `planned-area-${Date.now()}`, name: `수행평가 영역 ${order + 1}`, maxScore: 20, weight: 0, order }],
    };
  });
  const updatePlannedPerformance = (id, patch) => setSettings(current => ({
    ...current,
    plannedPerformance: (Array.isArray(current.plannedPerformance) ? current.plannedPerformance : []).map((area, index) => area.id === id ? { ...area, ...patch, order: index } : { ...area, order: index }),
  }));
  const removePlannedPerformance = id => setSettings(current => ({
    ...current,
    plannedPerformance: (Array.isArray(current.plannedPerformance) ? current.plannedPerformance : []).filter(area => area.id !== id).map((area, index) => ({ ...area, order: index })),
  }));
  // 산출 기준 프리셋: 등급·성취도 설정과 지필/수행 반영비율을 이름(시험명·영역명)으로 저장합니다.
  // 불러올 때는 이름이 같은 시험·영역에 비율을 채우고, 아직 성적 파일이 없는 항목은 '예정' 항목으로 만듭니다.
  const captureCriteriaPreset = () => ({
    settings: { gradeSystem: settings.gradeSystem, courseType: settings.courseType, achievementMode: settings.achievementMode, manualCuts: settings.manualCuts, tieItemCount: settings.tieItemCount },
    written: [...sortedWritten.map(item => ({ title: text(item.title), order: writtenOrder(item), maxScore: item.maxScore, weight: asNumber(item.weight) ?? 0, ...(isSplitWritten(item) ? { split: item.split } : {}) })), ...plannedWritten.map(item => ({ title: text(item.title), order: Number(item.order) || 99, maxScore: item.maxScore, weight: asNumber(item.weight) ?? 0, ...(item.split ? { split: item.split } : {}) }))],
    areas: canonicalAreas.map(area => ({ name: text(area.name), maxScore: area.maxScore, weight: asNumber(area.weight) ?? 0 })),
  });
  const applyCriteriaPreset = preset => {
    const writtenByTitle = new Map((preset.written || []).map(item => [item.title, item]));
    const uploadedTitles = new Set(sortedWritten.map(item => text(item.title)));
    setWritten(current => current.map(item => {
      const saved = writtenByTitle.get(text(item.title));
      if (!saved) return item;
      const weighted = { ...item, weight: saved.weight };
      if (saved.split && !isSplitWritten(weighted)) return splitWritten(weighted, saved.split);
      if (saved.split) return recombineWritten({ ...weighted, split: saved.split });
      return weighted;
    }));
    const nextPlannedWritten = (preset.written || []).filter(item => !uploadedTitles.has(item.title)).map((item, index) => ({ id: `planned-${Date.now()}-${index}`, title: item.title, order: item.order, maxScore: item.maxScore ?? 100, weight: item.weight, ...(item.split ? { split: item.split } : {}) }));
    const areaByName = new Map((preset.areas || []).map(area => [area.name, area]));
    if (uploadedAreas.length) setPerformance(current => current.map(file => ({ ...file, areas: (file.areas || []).map(area => areaByName.has(text(area.name)) ? { ...area, weight: areaByName.get(text(area.name)).weight } : area) })));
    setSettings(current => ({
      ...current,
      ...preset.settings,
      manualCuts: { ...(current.manualCuts || {}), ...(preset.settings?.manualCuts || {}) },
      plannedWritten: nextPlannedWritten,
      plannedPerformance: uploadedAreas.length ? (current.plannedPerformance || []) : (preset.areas || []).map((area, index) => ({ id: `planned-area-${Date.now()}-${index}`, name: area.name, maxScore: area.maxScore ?? 20, weight: area.weight, order: index })),
    }));
  };
  // 반영비율을 각 영역 만점과 같게 맞춰요(엇갈림 알림의 '만점대로 맞추기').
  const fixAreaWeights = () => setPerformance(current => current.map(file => ({ ...file, areas: (file.areas || []).map(area => ({ ...area, weight: Number(area.maxScore) || 0 })) })));
  const weightSwapNote = areaWeightSwap ? <div className="kdn-wswap" role="status"><AlertTriangle size={15} aria-hidden="true" /><span title={uploadedAreas.map(area => `${area.name}: ${area.maxScore}점 만점 · 반영 ${area.weight}%`).join("\n")}>수행 반영비율이 만점과 엇갈려 있어요 <b>{uploadedAreas.map(area => `${area.maxScore}점→${area.weight}%`).join(" · ")}</b></span>{!readOnlyWorkspace && <button type="button" onClick={fixAreaWeights}>만점대로 맞추기</button>}</div> : null;
  const updateAreaWeight = (areaId, value) => {
    const next = asNumber(value) ?? 0;
    if (uploadedAreas.length) {
      setPerformance(current => current.map(file => ({ ...file, areas: file.areas.map(area => area.id === areaId ? { ...area, weight: next } : area) })));
    } else {
      updatePlannedPerformance(areaId, { weight: next });
    }
  };

  const addUploadMessage = message => setUploadMessages(current => [message, ...current].slice(0, 10));
  const parseFiles = async (files, kind, target = null) => {
    if (!files?.length) return;
    const epoch = workspaceEpoch.current;
    setBusy(true);
    try {
      const XLSX = await import("xlsx");
      const parsed = [];
      for (const file of Array.from(files)) {
        try {
          assertGradeYear(file.name, WORK_YEAR);
        } catch (error) {
          addUploadMessage({ type: "error", text: error.message });
          showToast?.(error.message, "error");
          return;
        }
        try {
          const workbook = XLSX.read(await file.arrayBuffer(), { type: "array" });
          const item = kind === "written" ? parseWrittenWorkbook(XLSX, workbook, file.name, activeTerm) : parsePerformanceWorkbook(XLSX, workbook, file.name, activeTerm);
          parsed.push(item);
        } catch (error) {
          if (epoch !== workspaceEpoch.current) return;
          addUploadMessage({ type: "error", text: `${file.name}: ${error.message || error}` });
        }
      }
      if (epoch !== workspaceEpoch.current || !parsed.length) return;
      // 비어 있는 작업도 첫 파일 때문에 다른 학기의 공동본으로 전환되면 안 된다.
      const termIssue = uploadTermIssue(parsed, activeTerm);
      if (termIssue) {
        addUploadMessage({ type: "error", text: termIssue });
        showToast?.(termIssue, "error");
        return;
      }
      const unauthorized = parsed.find(item => !canEditSubject(item.subject));
      if (unauthorized) {
        addUploadMessage({ type: "error", text: `${unauthorized.subject}: 해당 학년과 과목에 성적 파일을 올릴 권한이 없습니다.` });
        return;
      }
      if ((accessRole === "teacher" || accessRole === "gradeHead") && draftSubject) {
        const selectedToken = normalizeSubjectName(draftSubject);
        // "미적"(시간표 이름)과 "미적분Ⅰ"(NEIS 이름)처럼 한쪽이 다른 쪽을 포함하면 같은 과목으로 봅니다.
        const sameSubject = name => { const token = normalizeSubjectName(name); return token === selectedToken || token.includes(selectedToken) || selectedToken.includes(token); };
        const mismatch = parsed.find(item => !sameSubject(item.subject));
        if (mismatch) {
          addUploadMessage({ type: "error", text: `현재 담당과목은 ${draftSubject}입니다. ${mismatch.subject} 파일은 별도 과목 작업에서 올려주세요.` });
          return;
        }
      }
      // 학년도·학기·학년 확인 후, 빈 작업에서만 첫 파일의 정식 과목명을 적용한다.
      const emptyWorkspace = !written.length && !performance.length;
      const baseItem = emptyWorkspace ? parsed[0] : (context || parsed[0]);
      const baseContext = contextKey(baseItem);
      const describe = item => `${item?.grade || "?"}학년 ${item?.semester || "?"}학기 ${item?.subject || ""}`.trim();
      const accepted = parsed.filter(item => {
        if (contextKey(item) !== baseContext) {
          addUploadMessage({ type: "error", text: `${item.fileName}: 파일은 ${describe(item)}, 지금 작업은 ${describe(baseItem)}이라 제외했습니다. 다른 과목·학기는 '과목 작업 시작'으로 새 작업을 만든 뒤 올려 주세요.` });
          return false;
        }
        return true;
      });
      if (!accepted.length) return;
      const keepChecks = file => {
        const checks = uploadStudentIssues([file]);
        setUploadChecks(current => [...current.filter(issue => issue.fileName !== file.fileName), ...checks]);
      };
      if (emptyWorkspace) {
        const first = accepted[0];
        if (first.subject) setDraftSubject(first.subject);
        setSettings(current => ({ ...current, workspaceMeta: { ...(current.workspaceMeta || {}), year: first.year ?? current.workspaceMeta?.year, semester: first.semester ?? current.workspaceMeta?.semester, grade: first.grade ?? current.workspaceMeta?.grade, subject: first.subject || current.workspaceMeta?.subject } }));
      }
      if (kind === "written" && target?.id) {
        // 2단계 버튼으로 고른 시험의 파일 바꾸기(나뉜 시험이면 객관식/논술형 한쪽만).
        const file = accepted[0];
        const existing = written.find(item => item.id === target.id);
        if (!file || !existing) return;
        const messages = [];
        if (accepted.length > 1) messages.push({ type: "warn", text: `파일을 여러 개 골라 첫 파일(${file.fileName})만 반영했습니다.` });
        if (normalizeToken(file.title) !== normalizeToken(existing.title)) messages.push({ type: "warn", text: `${file.fileName}: 시험명(${file.title})이 ${existing.title}과 달라요. 맞는 파일인지 확인해 주세요.` });
        let updated;
        if (isSplitWritten(existing) && (target.part === "whole" || (!target.part && pickWrittenPart(existing, file.maxScore) === "whole"))) {
          updated = replaceWholeWritten(existing, file);
          messages.push({ type: "ok", text: `${existing.title} · 객관식+논술형 합산 파일(${file.maxScore}점)로 바꿨습니다(${Object.values(file.students).filter(student => student.score != null).length}명).` });
        } else if (target.part && target.part !== "whole" && isSplitWritten(existing)) {
          const limit = existing.split[target.part === "essay" ? "essayMax" : "mcMax"];
          const over = countOverMax(file, limit);
          if (over) messages.push({ type: "warn", text: `${file.fileName}: ${over}명의 점수가 ${partLabel(target.part)} 배점(${limit}점)보다 커요. 배점이나 파일을 확인해 주세요.` });
          updated = setWrittenPart(existing, target.part, file);
          messages.push({ type: "ok", text: `${existing.title} ${partLabel(target.part)} · ${Object.values(file.students).filter(student => student.score != null).length}명 점수를 ${existing.parts?.[target.part] ? "바꿨습니다" : "불러왔습니다"}.` });
        } else {
          updated = replaceWholeWritten(existing, file);
          messages.push({ type: "ok", text: `${existing.title} · 파일을 바꿨습니다(${Object.values(file.students).filter(student => student.score != null).length}명).` });
        }
        keepChecks(file);
        setWritten(current => current.map(item => item.id === existing.id ? updated : item));
        setUploadMessages(current => [...messages.reverse(), ...current].slice(0, 10));
      } else if (kind === "written") {
        const ids = new Set(written.map(item => item.id));
        const next = [...written];
        const messages = [];
        const matchedPlannedIds = new Set();
        accepted.forEach(item => {
          if (ids.has(item.id)) {
            // 같은 시험이 이미 있으면: 객관식/논술형으로 나뉜 시험은 파일 만점으로 파트를 골라 넣고, 아니면 2단계에서 바꾸도록 안내합니다.
            const index = next.findIndex(existing => existing.id === item.id);
            const existing = next[index];
            const part = pickWrittenPart(existing, item.maxScore);
            if (part === "whole") {
              keepChecks(item);
              next[index] = replaceWholeWritten(existing, item);
              messages.push({ type: "ok", text: `${item.title} · 객관식+논술형 합산 파일(${item.maxScore}점)로 바꿨습니다(${Object.values(item.students).filter(student => student.score != null).length}명).` });
              return;
            }
            if (part) {
              keepChecks(item);
              next[index] = setWrittenPart(existing, part, item);
              messages.push({ type: "ok", text: `${item.title} ${partLabel(part)}(${item.maxScore}점) · ${Object.values(item.students).filter(student => student.score != null).length}명 점수를 ${existing.parts?.[part] ? "바꿨습니다" : "불러왔습니다"}.` });
              return;
            }
            messages.push({ type: "warn", text: isSplitWritten(existing)
              ? `${item.fileName}: 객관식인지 논술형인지 알 수 없어요(파일 만점 ${item.maxScore}점). 2단계 산출 기준에서 ‘${existing.title}’의 객관식/논술형 버튼으로 올려 주세요.`
              : `${item.fileName}: 같은 지필평가가 이미 있어요. 바꾸려면 2단계 산출 기준에서 ‘파일 바꾸기’를, 논술형을 따로 넣으려면 ‘객관식·논술형 나누기’를 눌러 주세요.` });
            return;
          }
          keepChecks(item);
          const order = writtenOrder(item);
          const plannedMatch = plannedWritten.find(plan => !matchedPlannedIds.has(plan.id) && ((Number(plan.order) || 99) === order || normalizeToken(plan.title) === normalizeToken(item.title)));
          const existingCount = next.length;
          const withWeight = { ...item, weight: asNumber(plannedMatch?.weight) ?? (existingCount < 2 ? 25 : 0) };
          // 예정 시험에 객관식·논술형 배점을 정해 두었으면 처음 올린 파일을 그 배점에 맞는 파트로 넣습니다(모르면 객관식).
          if (plannedMatch?.split) {
            const shell = { ...withWeight, split: plannedMatch.split, parts: {}, wholeMax: item.maxScore };
            next.push(setWrittenPart(shell, pickWrittenPart(shell, item.maxScore) || "mc", item));
          } else next.push(withWeight);
          if (plannedMatch) matchedPlannedIds.add(plannedMatch.id);
          ids.add(item.id);
          messages.push({ type: "ok", text: `${item.title} · ${Object.values(item.students).filter(student => student.score != null).length}명 점수를 불러왔습니다.` });
        });
        setWritten(plannedWritten.length ? next : spreadWrittenWeights(next, performance[0]?.areas));
        if (matchedPlannedIds.size) setSettings(current => {
          const remaining = (Array.isArray(current.plannedWritten) ? current.plannedWritten : []).filter(item => !matchedPlannedIds.has(item.id));
          const first = remaining[0];
          return {
            ...current,
            plannedWritten: remaining,
            minimumAchievement: first ? { ...(current.minimumAchievement || {}), nextExamLabel: first.title, nextExamWeight: first.weight, nextExamMax: first.maxScore } : { ...(current.minimumAchievement || {}), nextExamWeight: 0 },
          };
        });
        if (messages.length) setUploadMessages(current => [...messages.reverse(), ...current].slice(0, 10));
      } else if (kind === "performance" && target?.id) {
        // 2단계 ‘반별 파일’에서 고른 반만 바꾼다.
        const existing = performance.find(item => item.id === target.id);
        if (!existing) return;
        const { item, error } = replacePerformanceFile(existing, accepted[0], performance.filter(file => file.id !== existing.id));
        const messages = accepted.length > 1 ? [{ type: "warn", text: `파일을 여러 개 골라 첫 파일(${accepted[0].fileName})만 확인했습니다.` }] : [];
        if (error) {
          messages.push({ type: "error", text: error });
          showToast?.(error, "error");
        } else {
          keepChecks(item);
          setPerformance(current => current.map(file => file.id === existing.id ? item : file));
          const done = `${item.classes.join(", ")}반 수행평가 · 파일을 바꿨습니다(${Object.keys(item.students).length}명).`;
          messages.push({ type: "ok", text: done });
          showToast?.(done, "success");
        }
        setUploadMessages(current => [...messages.reverse(), ...current].slice(0, 10));
      } else if (accepted.some(item => item.byArea)) {
        // 영역별 일람표(반 전체): 영역마다 한 파일을 모아 하나의 수행 자료로 만들어요.
        const areaItems = accepted.filter(item => item.byArea);
        const messages = [];
        if (accepted.length > areaItems.length) messages.push({ type: "warn", text: "강의실별(반별) 일람표와 교과목별(영역별) 일람표는 따로 올려 주세요. 이번에는 영역별 파일만 반영했어요." });
        if (performance.some(item => !item.byArea)) {
          messages.push({ type: "error", text: "이미 반별 수행평가 파일이 있어요. 영역별 파일로 바꾸려면 2단계에서 반별 파일을 지운 뒤 올려 주세요." });
        } else {
          const existing = performance.find(item => item.byArea) || null;
          const { item, results } = mergeAreaFiles(existing, areaItems, existing ? [] : plannedPerformance);
          areaItems.forEach(keepChecks);
          setPerformance([item]);
          if (!plannedWritten.length) setWritten(current => spreadWrittenWeights(current, item.areas));
          if (plannedPerformance.length) setSettings(current => ({ ...current, plannedPerformance: [] }));
          results.forEach(result => messages.push({ type: "ok", text: `수행 영역 '${result.name}' · ${result.count}명 점수를 ${result.type === "replaced" ? "바꿨습니다" : "불러왔습니다"}.` }));
          const skipped = areaItems.reduce((sum, file) => sum + (file.skipped || 0), 0);
          if (skipped) messages.push({ type: "warn", text: `숫자가 아닌 칸 ${skipped}개는 빈 점수로 두었어요.` });
        }
        if (messages.length) setUploadMessages(current => [...messages.reverse(), ...current].slice(0, 10));
      } else {
        const occupiedClasses = new Set(performance.flatMap(item => item.classes.map(classNumber => `${contextKey(item)}:${classNumber}`)));
        const next = [...performance];
        const messages = [];
        let registeredPerformance = false;
        if (performance.some(item => item.byArea)) {
          setUploadMessages(current => [{ type: "error", text: "이미 영역별(전체 반) 수행평가 파일이 있어요. 반별 파일을 쓰려면 2단계에서 영역 파일을 지운 뒤 올려 주세요." }, ...current].slice(0, 10));
          return;
        }
        accepted.forEach(item => {
          const duplicateClasses = item.classes.filter(classNumber => occupiedClasses.has(`${contextKey(item)}:${classNumber}`));
          if (duplicateClasses.length) {
            messages.push({ type: "warn", text: `${item.fileName}: ${duplicateClasses.join(", ")}반 수행평가가 이미 등록되어 중복 저장하지 않았습니다.` });
            return;
          }
          if (next.length) {
            const baseAreas = next[0].areas.map(area => `${normalizeToken(area.name)}:${area.maxScore}`).join("|");
            const incomingAreas = item.areas.map(area => `${normalizeToken(area.name)}:${area.maxScore}`).join("|");
            if (baseAreas !== incomingAreas) {
              messages.push({ type: "error", text: `${item.fileName}: 다른 반과 수행평가 영역명 또는 만점이 달라 제외했습니다.` });
              return;
            }
            item.areas = item.areas.map((area, index) => ({ ...area, weight: next[0].areas[index]?.weight ?? area.weight }));
          } else if (plannedPerformance.length) {
            item.areas = item.areas.map((area, index) => ({
              ...area,
              weight: asNumber(plannedPerformance[index]?.weight) ?? area.weight,
            }));
          }
          keepChecks(item);
          next.push(item);
          registeredPerformance = true;
          item.classes.forEach(classNumber => occupiedClasses.add(`${contextKey(item)}:${classNumber}`));
          messages.push({ type: "ok", text: `${item.classes.join(", ")}반 수행평가 · ${Object.keys(item.students).length}명을 불러왔습니다.` });
        });
        setPerformance(next);
        if (registeredPerformance && !plannedWritten.length) setWritten(current => spreadWrittenWeights(current, next[0]?.areas));
        if (registeredPerformance && plannedPerformance.length) {
          setSettings(current => ({ ...current, plannedPerformance: [] }));
        }
        if (messages.length) setUploadMessages(current => [...messages.reverse(), ...current].slice(0, 10));
      }
    } finally {
      setBusy(false);
      if (kind === "written" && writtenInputRef.current) writtenInputRef.current.value = "";
      if (kind === "written" && writtenPartInputRef.current) writtenPartInputRef.current.value = "";
      if (target) writtenPartTargetRef.current = null;
      if (kind === "performance" && performanceInputRef.current) performanceInputRef.current.value = "";
      if (kind === "performance" && performanceSwapRef.current) performanceSwapRef.current.value = "";
    }
  };

  const [nameEntry, setNameEntry] = useState(null);
  const [nameRefresh, setNameRefresh] = useState(null);
  const [checkingNames, setCheckingNames] = useState(false);
  const reloaded = nameRefresh?.base === db.roster ? nameRefresh?.value : null;
  // 재조회한 공동본은 이름 대조에만 사용한다. 편집 중인 성적과 자동 저장 기준은 그대로 둔다.
  const nameSources = nameRefresh?.schoolBase === schoolWorkspaces ? nameRefresh?.school ?? schoolWorkspaces : schoolWorkspaces;
  const nameHints = useMemo(() => gradeNameHints({
    grade, shared: nameSources,
    drafts: teacher?.id ? workspaceTabs.map(tab => tab.local).filter(Boolean) : [],
  }), [grade, nameSources, teacher?.id, workspaceTabs]);
  const { index: rosterNames } = useMemo(() => gradeStudentIndex({
    grade, semester, roster: reloaded ? null : roster, rosters: reloaded || db.roster,
    semesterData, written: sortedWritten, performance, studentOverrides, subject: context?.subject, hints: nameHints,
  }), [grade, semester, roster, db.roster, reloaded, semesterData, sortedWritten, performance, studentOverrides, context?.subject, nameHints]);
  const checkNames = async () => {
    if (checkingNames) return;
    const epoch = workspaceEpoch.current;
    setCheckingNames(true);
    try {
      const read = key => readStorage(key, null, { throwOnError: true, displayOnly: true }).catch(() => null);
      const [value, school] = await Promise.all([read("kd_roster"), read("kd_teacher_grade_workspaces")]);
      if (epoch !== workspaceEpoch.current) return;
      const gotRoster = hasGradeRoster(value, grade);
      const gotSchool = school && typeof school === "object" && !Array.isArray(school);
      setNameRefresh(previous => ({
        ...previous,
        ...(gotRoster ? { base: db.roster, value } : {}),
        ...(gotSchool ? { schoolBase: schoolWorkspaces, school } : {}),
      }));
      if (!gotSchool || !value) showToast?.(
        "다시 읽지 못한 자료는 기존 이름을 유지했습니다.", "error");
    } finally {
      setCheckingNames(false);
    }
  };

  const combinedRows = useMemo(() => {
    const studentIds = new Set(gradeOverrideIds(studentOverrides));
    sortedWritten.forEach(item => Object.keys(item.students || {}).forEach(sid => studentIds.add(sid)));
    performance.forEach(item => Object.keys(item.students || {}).forEach(sid => studentIds.add(sid)));
    const performanceStudentMap = {};
    performance.forEach(file => Object.entries(file.students || {}).forEach(([sid, student]) => { performanceStudentMap[sid] = student; }));
    const secondExam = sortedWritten.find(item => writtenOrder(item) === 2) || sortedWritten[1] || null;
    const firstExam = sortedWritten.find(item => writtenOrder(item) === 1) || sortedWritten[0] || null;
    const performanceOnly = weightTotal.written === 0 && Math.abs(weightTotal.performance - 100) < 1e-9;
    const hasOverrideValue = (object, key) => Object.prototype.hasOwnProperty.call(object || {}, key);
    const rows = Array.from(studentIds).map(sid => {
      const override = studentOverrides?.[sid] || {};
      const perfStudent = performanceStudentMap[sid];
      const info = rosterNames[sid] || {};
      const enrollmentStatus = override.enrollmentStatus || "active";
      const excluded = ["withdrawn", "transferred"].includes(enrollmentStatus);
      const writtenScores = {};
      let weightedWritten = 0;
      let completedWeight = 0;
      const currentMissing = [];
      sortedWritten.forEach(item => {
        const student = item.students?.[sid];
        const { score } = writtenResult(item, sid, override);
        writtenScores[item.id] = score;
        if (score == null) currentMissing.push(`${item.title}${student?.status && student.status !== "미입력" ? `(${student.status})` : ""}`);
        else { const itemWeight=asNumber(item.weight) || 0; weightedWritten += (score / (item.maxScore || 100)) * itemWeight; completedWeight += itemWeight; }
      });
      let weightedPerformance = 0;
      const areaScores = {};
      uploadedAreas.forEach(area => {
        const rawScore = hasOverrideValue(override.areaScores, area.id) ? override.areaScores[area.id] : perfStudent?.scores?.[area.id];
        const score = asNumber(rawScore);
        areaScores[area.id] = score;
        if (score == null) currentMissing.push(area.name);
        else { const areaWeight=asNumber(area.weight) || 0; weightedPerformance += (score / (area.maxScore || 100)) * areaWeight; completedWeight += areaWeight; }
      });
      const pendingAssessments = [
        ...plannedWritten.map(item => `${item.title || "미등록 정기시험"}(미등록)`),
        ...plannedPerformance.map(item => `${item.name || "수행평가 영역"}(미등록)`),
      ];
      const complete = !excluded && currentMissing.length === 0 && pendingAssessments.length === 0 && Math.abs(weightTotal.total - 100) < 1e-9;
      const convertedScore = complete ? roundTo(weightedWritten + weightedPerformance, 2) : null;
      const officialScore = convertedScore == null ? null : Math.round(convertedScore);
      const tie = tieScores[sid] || {};
      const baseVector = [
        convertedScore,
        roundTo(weightedWritten, 2),
        roundTo(weightedPerformance, 2),
        writtenScores[secondExam?.id],
        writtenScores[firstExam?.id],
        ...uploadedAreas.map(area => areaScores[area.id]),
      ];
      const secondTieItems = Array.from({ length: 3 }, (_, index) => asNumber(tie.secondItems?.[index]));
      const firstTieItems = Array.from({ length: 3 }, (_, index) => asNumber(tie.firstItems?.[index]));
      const preManualVector = performanceOnly ? baseVector : [...baseVector, ...secondTieItems, ...firstTieItems];
      const manualPriority = asNumber(tie.manualPriority);
      const fullVector = [...preManualVector, manualPriority == null ? null : 1000 - manualPriority];
      return {
        sid,
        name: info.name || "", nameFrom: info.nameFrom,
        classNumber: asNumber(override.classNumber) || perfStudent?.classNumber || Number(sid.slice(1, 3)) || info.class || null,
        number: asNumber(override.number) || perfStudent?.number || Number(sid.slice(3, 5)) || info.number || null,
        neisId: override.neisId || perfStudent?.neisId || "",
        enrollmentStatus,
        excluded,
        writtenScores,
        areaScores,
        weightedWritten: roundTo(weightedWritten, 4),
        weightedPerformance: roundTo(weightedPerformance, 4),
        completedWeight: roundTo(completedWeight, 2),
        progressRate: completedWeight > 0 ? roundTo(((weightedWritten + weightedPerformance) / completedWeight) * 100, 1) : null,
        convertedScore,
        officialScore,
        recognizedTitles: sortedWritten.filter(item => override.recognized?.[item.id] && writtenScores[item.id] != null).map(item => item.title),
        complete,
        currentMissing,
        pendingAssessments,
        missing: excluded ? [enrollmentStatus === "withdrawn" ? "자퇴 처리" : "전출 처리"] : [...currentMissing, ...pendingAssessments],
        baseVector,
        preManualVector,
        manualPriority,
        fullVector,
      };
    });
    const completeRows = rankAndGrade(rows, { vectorOf: row => row.fullVector, isEligible: row => row.complete && !row.excluded, system: settings.gradeSystem });
    completeRows.forEach(row => {
      row.achievement = achievementFromScore(settings.achievementMode === "fixed" ? row.officialScore : row.convertedScore, settings.courseType, settings.achievementMode, settings.manualCuts);
    });
    return [...completeRows, ...rows.filter(row => !row.complete || row.excluded).sort((a, b) => Number(a.excluded) - Number(b.excluded) || a.sid.localeCompare(b.sid))];
  }, [sortedWritten, performance, uploadedAreas, plannedWritten, plannedPerformance, weightTotal, tieScores, studentOverrides, rosterNames, settings.gradeSystem, settings.courseType, settings.achievementMode, settings.manualCuts]);

  const writtenRowsById = useMemo(() => {
    const result = {};
    sortedWritten.forEach(item => {
      const ids = new Set([...Object.keys(item.students || {}), ...gradeOverrideIds(studentOverrides)]);
      const rows = Array.from(ids).map(sid => {
        const student = item.students?.[sid] || {};
        const info = rosterNames[sid] || {};
        const override = studentOverrides?.[sid] || {};
        const enrollmentStatus = override.enrollmentStatus || "active";
        const { score, excluded } = writtenResult(item, sid, override);
        return {
          sid,
          name: info.name || "", nameFrom: info.nameFrom,
          classNumber: asNumber(override.classNumber) || student.classNumber || Number(sid.slice(1,3)) || info.class || null,
          number: asNumber(override.number) || student.number || Number(sid.slice(3,5)) || info.number || null,
          score,
          status: excluded ? (enrollmentStatus === "withdrawn" ? "자퇴" : "전출") : enrollmentStatus !== "active" ? `${enrollmentStatus === "withdrawn" ? "자퇴" : "전출"}(이 시험은 응시)` : student.status,
          recognized: Boolean(override.recognized?.[item.id]) && score != null,
          enrollmentStatus,
          excluded,
        };
      });
      rows.forEach(row => {
        const priority = asNumber(tieScores[row.sid]?.writtenPriorities?.[item.id]);
        row.manualPriority = priority;
        row.vector = [row.score, priority == null ? null : 1000 - priority];
      });
      const complete = rankAndGrade(rows, { vectorOf: row => row.vector, isEligible: row => Number.isFinite(row.score) && !row.excluded, system: settings.gradeSystem });
      result[item.id] = [...complete, ...rows.filter(row => !Number.isFinite(row.score) || row.excluded).sort((a,b)=>Number(a.excluded)-Number(b.excluded)||a.sid.localeCompare(b.sid))];
    });
    return result;
  }, [sortedWritten, rosterNames, studentOverrides, settings.gradeSystem, tieScores]);

  const minimumSettings = useMemo(() => defaultMinimumSettings(settings, weightTotal.total), [settings, weightTotal.total]);
  const minimumRows = useMemo(() => {
    const attendance = db?.minimumAchievementAttendance?.[workspaceId] || {};
    return combinedRows.map(row => {
      if (row.excluded) return { ...row, attendanceStatus: "제외", attendanceNote: "", needed: null, academicStatus: "not-applicable", academicLabel: row.enrollmentStatus === "withdrawn" ? "자퇴 학생 · 학기말 인원 제외" : "전출 학생 · 학기말 인원 제외", minimumStatus: "not-applicable", minimumLabel: "산출 제외", compactMissing: [] };
      const attend = attendance[row.sid] || {};
      const attendanceStatus = attend.status || "확인필요";
      const nextWeight = Math.max(0, asNumber(minimumSettings.nextExamWeight) || 0);
      const nextMax = Math.max(1, asNumber(minimumSettings.nextExamMax) || 100);
      let needed = null;
      let academicStatus = "not-applicable";
      let academicLabel = "선택과목은 학업성취율 40% 기준을 적용하지 않음";
      if (settings.courseType === "common") {
        if (row.complete) {
          academicStatus = Number(row.officialScore) >= 40 ? "reached" : "fail";
          academicLabel = Number(row.officialScore) >= 40 ? `학업성취율 도달 · ${row.officialScore}점` : `학업성취율 미도달 · ${row.officialScore}점`;
        } else if (row.currentMissing?.length) {
          academicStatus = "check";
          academicLabel = "현재까지 실시한 평가의 미입력 점수를 먼저 확인해야 함";
        } else if (nextWeight > 0) {
          needed = roundTo(((40 - Number(row.weightedWritten || 0) - Number(row.weightedPerformance || 0)) / nextWeight) * nextMax, 1);
          if (needed <= 0) { academicStatus = "reached"; academicLabel = "현재 입력 점수만으로 40% 도달"; }
          else if (needed > nextMax) { academicStatus = "fail"; academicLabel = `${minimumSettings.nextExamLabel} 만점으로도 40% 도달 불가`; }
          else { academicStatus = "risk"; academicLabel = `${minimumSettings.nextExamLabel} ${needed}점 이상 필요`; }
        } else {
          academicStatus = "check"; academicLabel = "미입력 평가 또는 다음 시험 반영비율 확인 필요";
        }
      }
      let minimumStatus = "check";
      let minimumLabel = "확인 필요";
      if (attendanceStatus === "미도달") { minimumStatus = "fail"; minimumLabel = "출결 미도달"; }
      else if (settings.courseType === "common" && academicStatus === "fail") { minimumStatus = "fail"; minimumLabel = "최소성취수준 미도달"; }
      else if (settings.courseType === "common" && academicStatus === "risk") { minimumStatus = "risk"; minimumLabel = "최소성취수준 주의 대상자"; }
      else if (attendanceStatus === "도달" && (settings.courseType === "elective" || academicStatus === "reached")) { minimumStatus = "reached"; minimumLabel = "이수 기준 도달"; }
      return { ...row, attendanceStatus, attendanceNote: attend.note || "", needed, academicStatus, academicLabel, minimumStatus, minimumLabel, compactMissing: compactMissingLabels(row.missing) };
    });
  }, [combinedRows, db?.minimumAchievementAttendance, workspaceId, minimumSettings, settings.courseType]);

  const activeRows = activeView === "combined" ? combinedRows : activeView === "minimum" ? minimumRows : (writtenRowsById[activeView] || []);
  const filteredRows = useMemo(() => selectResultRows(activeRows, {
    activeView, classFilter, gradeFilter, minimumFilter, search: deferredSearch, rowSort,
  }), [activeRows, activeView, classFilter, gradeFilter, minimumFilter, deferredSearch, rowSort]);
  const eligibleActiveRows = useMemo(() => activeRows.filter(row => !row.excluded), [activeRows]);
  const completeActiveRows = useMemo(() => eligibleActiveRows.filter(row => activeView === "combined" ? row.complete : activeView === "minimum" ? true : Number.isFinite(row.score)), [eligibleActiveRows, activeView]);
  const noMinimumTab = settings.courseType === "elective";
  useEffect(() => { if (noMinimumTab && activeView === "minimum") setActiveView("combined"); }, [noMinimumTab, activeView]);
  const [detailSid, setDetailSid] = useState("");
  useEffect(() => { setDetailSid(""); }, [workspaceId]);
  const resultModes = lightNew
    ? [["dashboard", "성적표", FileSpreadsheet], ["list", "학생 상세", List], ["lookup", "등급 조회", Search], ["chart", "분포", BarChart3], ["classes", "반별", Columns3], ["ties", "동석차", Users]]
    : [["dashboard", "요약", LayoutDashboard], ["lookup", "학생 조회", Search], ["list", "목록", List], ["chart", "분포", BarChart3], ["classes", "반별", Columns3], ["ties", "동석차", Users]];
  // 성적표와 학생 상세는 검색·반·등급·정렬을 공유하고, 학번으로 원래 행을 찾는다.
  const showResult = useCallback((mode, studentId) => {
    setResultLook(mode);
    if (!newUi) return;
    const restoreSelection = mode === "list" || (mode === "dashboard" && resultLook === "list");
    const sid = studentId ?? (restoreSelection ? detailSid : "");
    if (!sid) return;
    setDetailSid(sid);
    window.requestAnimationFrame(() => {
      const host = rsHeadRef.current?.closest(".minimum-print-area");
      const rowKey = CSS.escape(String(sid));
      const target = mode === "list"
        ? host?.querySelector(".kdn-gr-list [aria-selected=true]")
        : host?.querySelector(`.tg-student-link[data-sid="${rowKey}"]`) ?? host?.querySelector(`tr[data-sid="${rowKey}"]`);
      target?.focus({ preventScroll: true });
      target?.scrollIntoView({ block: "center", inline: "nearest" });
    });
  }, [setResultLook, newUi, resultLook, detailSid]);
  const selectDetail = useCallback(sid => showResult("list", sid), [showResult]);
  const openDetail = lightNew ? selectDetail : null;
  const dashSide = isNewUi() && activeView !== "minimum" && resultLook === "dashboard";
  const studentDetail = newUi && activeView !== "minimum" && resultLook === "list";
  // 등급을 고르기 전의 반·검색 결과를 세어, 버튼 인원과 해당 등급 목록을 일치시킨다.
  const detailCounts = useMemo(() => {
    if (!studentDetail) return null;
    const matches = selectResultRows(activeRows, {
      activeView, classFilter, search: deferredSearch, gradeFilter: "all", rowSort: "rank",
    });
    const counts = { all: matches.length };
    for (const row of matches) if (row.grade) counts[row.grade] = (counts[row.grade] || 0) + 1;
    return counts;
  }, [studentDetail, activeRows, activeView, classFilter, deferredSearch]);
  const chartView = newUi && activeView !== "minimum" && ["chart", "classes", "ties"].includes(resultLook);
  const openResultList = ({ grade = "all", classNo = "all" } = {}) => {
    setClassFilter(String(classNo));
    setGradeFilter(String(grade));
    setSearch("");
    setResultLook(lightNew ? "dashboard" : "list");
    window.requestAnimationFrame(() => rsHeadRef.current?.querySelector('[aria-pressed="true"]')?.focus());
  };
  // 시험별·학기말 보기에서 오른쪽 요약의 펼침 상태를 각각 기억합니다.
  const [sideFold, setSideFold] = useState(() => { try { return { ...(JSON.parse(localStorage.getItem(localYearKey("kd_grade_side_fold_v2")) || "{}") || {}) }; } catch { return {}; } });
  const foldKey = activeView === "combined" ? "combined" : "written";
  // 작은 화면은 점수표를 먼저 보여 주고, 데스크톱과 별도로 펼침 상태를 기억한다.
  const summaryKey = !wideScreen && newUi ? "compact-" + foldKey : foldKey;
  const sideFolded = sideFold[summaryKey] ?? (!wideScreen && newUi);
  const setSideFolded = value => setSideFold(current => { const next = { ...current, [summaryKey]: value }; try { localStorage.setItem(localYearKey("kd_grade_side_fold_v2"), JSON.stringify(next)); } catch { /* 저장 못 해도 화면은 그대로 */ } return next; });
  const classes = useMemo(() => Array.from(new Set(activeRows.map(row => row.classNumber).filter(Boolean))).sort((a, b) => a - b), [activeRows]);
  const activeStats = useMemo(() => activeView === "combined"
    ? assessmentStats(completeActiveRows.map(row => row.convertedScore))
    : activeView === "minimum"
      ? assessmentStats(completeActiveRows.map(row => row.needed).filter(Number.isFinite))
      : assessmentStats(completeActiveRows.map(row => row.score)), [activeView, completeActiveRows]);

  const gradeDistribution = useMemo(() => {
    const maxGrade = Number(settings.gradeSystem);
    const cumulative = gradeQuotaCumulative(completeActiveRows.length, settings.gradeSystem);
    return Array.from({ length: maxGrade }, (_, index) => {
      const gradeValue = index + 1;
      const rows = activeView === "minimum" ? [] : completeActiveRows.filter(row => row.grade === gradeValue);
      const previousLimit = index > 0 ? cumulative[index - 1] : 0;
      return {
        grade: gradeValue,
        count: rows.length,
        target: Math.max(0, (cumulative[index] || 0) - previousLimit),
        cumulativeTarget: cumulative[index] || 0,
        min: rows.length ? Math.min(...rows.map(row => activeView === "combined" ? row.convertedScore : row.score)) : null,
        max: rows.length ? Math.max(...rows.map(row => activeView === "combined" ? row.convertedScore : row.score)) : null,
      };
    });
  }, [completeActiveRows, settings.gradeSystem, activeView]);
  const achievementDistribution = useMemo(() => summarizeAchievements(combinedRows, settings.courseType), [combinedRows, settings.courseType]);
  const minimumSummary = useMemo(() => ({
    risk: minimumRows.filter(row => !row.excluded && row.minimumStatus === "risk").length,
    fail: minimumRows.filter(row => !row.excluded && row.minimumStatus === "fail").length,
    check: minimumRows.filter(row => !row.excluded && row.minimumStatus === "check").length,
    reached: minimumRows.filter(row => !row.excluded && row.minimumStatus === "reached").length,
  }), [minimumRows]);
  const unresolvedTieGroups = useMemo(() => {
    if (activeView !== "combined" || (weightTotal.written === 0 && Math.abs(weightTotal.performance - 100) < 1e-9)) return [];
    const groups = new Map();
    combinedRows.filter(row => row.complete && !row.excluded).forEach(row => {
      const key = vectorKey(row.baseVector);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(row);
    });
    return Array.from(groups.values()).filter(rows => rows.length > 1).sort((a, b) => compareVectors(a[0].baseVector, b[0].baseVector));
  }, [combinedRows, activeView, weightTotal]);
  const selectedWrittenForTie = sortedWritten.find(item => item.id === activeView) || null;
  const writtenTieGroups = useMemo(() => {
    if (!selectedWrittenForTie) return [];
    const groups = new Map();
    (writtenRowsById[selectedWrittenForTie.id] || []).filter(row => Number.isFinite(row.score) && !row.excluded).forEach(row => {
      const key = Number(row.score).toFixed(6);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(row);
    });
    return Array.from(groups.values()).filter(rows => rows.length > 1).sort((a, b) => Number(b[0].score) - Number(a[0].score));
  }, [selectedWrittenForTie, writtenRowsById]);

  // 학적 변동 확인: 앞 시험엔 있는데 뒤 시험 파일에 없는 학생(자퇴·전출?), 앞 시험 파일엔 없고 뒤에 나타난 학생(전입?)
  const enrollmentChecks = useMemo(() => {
    if (sortedWritten.length < 2) return [];
    const ids = new Set();
    sortedWritten.forEach(item => Object.keys(item.students || {}).forEach(sid => ids.add(sid)));
    const list = [];
    ids.forEach(sid => {
      const override = studentOverrides?.[sid] || {};
      if (override.enrollmentChecked || (override.enrollmentStatus && override.enrollmentStatus !== "active")) return;
      const present = sortedWritten.map(item => Boolean(item.students?.[sid]) || asNumber(override.writtenScores?.[item.id]) != null);
      const first = present.indexOf(true), last = present.lastIndexOf(true);
      const info = rosterNames[sid] || {};
      const base = { sid, name: info.name || "", classNumber: asNumber(override.classNumber) || info.class || Number(sid.slice(1, 3)) || null, number: asNumber(override.number) || info.number || Number(sid.slice(3, 5)) || null };
      if (last < present.length - 1) list.push({ ...base, kind: "left", exam: sortedWritten[last + 1].title, took: sortedWritten[last].title });
      else if (first > 0) {
        const missingExams = sortedWritten.slice(0, first).filter(item => !Object.prototype.hasOwnProperty.call(override.writtenScores || {}, item.id) || override.writtenScores[item.id] == null);
        if (missingExams.length) list.push({ ...base, kind: "joined", exam: missingExams.map(item => item.title).join("·"), took: sortedWritten[first].title });
      }
    });
    return list.sort((a, b) => (a.classNumber || 99) - (b.classNumber || 99) || (a.number || 99) - (b.number || 99));
  }, [sortedWritten, studentOverrides, rosterNames]);
  const setEnrollment = (sid, patch) => setStudentOverrides(current => ({ ...current, [sid]: { ...(current?.[sid] || {}), ...patch, updatedBy: teacher?.name || teacher?.id || accessRole, updatedAt: new Date().toISOString() } }));

  const checks = useMemo(() => {
    const files = new Set([...sortedWritten, ...performance].flatMap(file =>
      [file.fileName, ...Object.values(file.parts || {}).map(part => part?.fileName), ...(file.areaFiles || []).map(area => area.fileName)]));
    return gradeStudentChecks({ rows: combinedRows, written: sortedWritten, performance, areas: uploadedAreas,
      overrides: studentOverrides, grade, semester, subject: context?.subject,
      enrollments: !readOnlyWorkspace ? enrolledSubjectsByStudent : undefined,
      names: rosterNames, uploads: uploadChecks.filter(item => files.has(item.fileName)) });
  }, [combinedRows, sortedWritten, performance, uploadedAreas, studentOverrides, grade, semester,
    context?.subject, readOnlyWorkspace, enrolledSubjectsByStudent, rosterNames, uploadChecks]);
  const [pendingOnly, setPendingOnly] = useState(false);
  const checkCounts = useMemo(() => {
    if (!checks.length && !pendingOnly) return [];
    const assessment = (id, label, rows) => {
      const status = new Map();
      let count = 0;
      for (const row of rows) {
        const included = !row.excluded && (id === "combined" ? row.complete : Number.isFinite(row.score));
        if (included) count++;
        status.set(row.sid, included ? "산출" : row.excluded ? "제외" : "미산출");
      }
      return { id, label, count, status };
    };
    const results = sortedWritten.map(item => assessment(item.id, item.title, writtenRowsById[item.id]));
    if (pendingOnly || (!plannedWritten.length && !plannedPerformance.length && weightsOk))
      results.push(assessment("combined", "학기말", combinedRows));
    return results;
  }, [pendingOnly, checks, combinedRows, writtenRowsById, sortedWritten, plannedWritten, plannedPerformance, weightsOk]);

  const preparing = newUi && panelMode === "analysis" && calcStep < 3;
  const printingData = newUi && panelMode === "data";
  const printable = printingData ? filteredManagedWorkspaces.length > 0 : preparing || activeView === "forecast" || activeRows.length > 0;
  const printActive = () => {
    const subject = context?.subject;
    if (printingData) {
      printHtml(buildWorkspacePrintHtml(filteredManagedWorkspaces, grade), "성적 데이터 관리");
    } else if (preparing) {
      const cuts = settings.achievementMode === "manual" ? settings.manualCuts :
        (settings.courseType === "elective" ? FIXED_ELECTIVE_CUTS : FIXED_COMMON_CUTS);
      printHtml(buildCriteriaPrintHtml({
        subject, grade: context?.grade, semester: currentSemesterNumber, step: calcStep, written: sortedWritten,
        plannedWritten, areas: canonicalAreas, classes: performance.length, settings, cuts, weightTotal,
        warning: manualCutIssue(settings),
      }), calcStep === 1 ? "자료 등록 현황" : "성적 산출 기준");
    } else if (activeView === "minimum") {
      const rows = filteredRows.map(row => ({ ...row, missingLabels: compactMissingLabels(row.missing || []) }));
      printHtml(buildMinimumPrintHtml({ subject, rows, total: activeRows.length, summary: minimumSummary,
        courseType: settings.courseType, next: minimumSettings }), "최소성취수준 인쇄");
    } else if (activeView === "forecast") {
      const html = forecastPrintRef.current?.(subject);
      if (html) printHtml(html, "예상 결과 인쇄");
      else showToast?.("반영비율이 있는 평가를 먼저 등록해 주세요.");
    } else setPrintOpen(true);
  };
  const printHint = printingData ? "현재 조회한 과목과 학급의 저장 현황을 인쇄하거나 PDF로 저장합니다" :
    preparing ? (calcStep === 1 ? "등록한 평가 현황을 인쇄하거나 PDF로 저장합니다" : "반영비율과 성취도 기준을 인쇄하거나 PDF로 저장합니다") :
    activeView === "minimum" ? "지금 조회한 학생의 최소성취수준 판정을 인쇄해요" :
    activeView === "forecast" ? "예상 결과를 인쇄해요. 학생별 예상 보기를 펼치면 표도 함께 인쇄해요" :
    "인쇄할 항목을 골라 인쇄하거나 PDF로 저장해요";

  const showingForecast = !printingData && !preparing && activeView === "forecast";
  const printButton = <button type="button" className="no-minimum-print tg-print-now"
    style={lightNew ? undefined : ui.lightButton}
    aria-haspopup={!printingData && !preparing && !["minimum", "forecast"].includes(activeView) ? "dialog" : undefined}
    disabled={!printable}
    onClick={printActive} title={printable ? printHint : "인쇄할 평가 자료가 없습니다"}>
    <Printer size={16} aria-hidden="true" /> {showingForecast ? "예상 결과 인쇄·PDF" : "인쇄·PDF"}
  </button>;

  // 항목을 골라 인쇄: 화면을 그대로 찍지 않고 인쇄 전용 밝은 시트(요약·등급컷·분포·반별·성취도·학생 표)를 만들어 뽑아요
  const printResult = (items, scope, order) => {
    const scoreOf = activeView === "combined" ? row => (row.complete ? row.convertedScore : null) : row => row.score;
    const viewTitle = activeView === "combined" ? "학기말 성적" : (selectedWritten?.title || "지필평가");
    printHtml(buildGradePrintHtml({ items, subject: context?.subject, viewTitle, rows: filteredRows, allRows: eligibleActiveRows, scoreOf, cutoffs: gradeDistribution, system: settings.gradeSystem,
      maxScore: activeView === "combined" ? 100 : (Number(selectedWritten?.maxScore) || 100), combined: activeView === "combined", achievement: achievementDistribution.items, studentScope: scope, studentOrder: order }), `${context?.subject || "성적"} 인쇄`);
  };

  const resetWorkspace = () => {
    if (!window.confirm("현재 화면의 지필·수행 자료와 설정을 비울까요? 저장된 다른 과목 자료는 유지됩니다.")) return;
    startNewWorkspace();
    showToast?.("현재 성적 산출 화면을 초기화했습니다.", "success");
  };

  const selectedWritten = sortedWritten.find(item => item.id === activeView) || null;
  const studentLinks = onOpenStudent && newUi ? row => {
    const sid = String(row?.sid || "");
    const combined = activeView === "combined";
    const score = combined ? row?.convertedScore : row?.score;
    if (!roster?.[sid] || !row?.rank || !Number.isFinite(score) || row.excluded) return null;
    const open = target => onOpenStudent(sid, target, {
      sid, target, subject:context?.subject || "과목", title:combined ? "학기말 환산점수" : selectedWritten?.title || "지필",
      score, digits:combined ? 2 : 1, rank:row.rank, total:completeActiveRows.length, tied:row.tieCount
    });
    return <div className="tg-exam-links no-print">
      <button type="button" data-kdn-bare onClick={()=>open("grades")} aria-label={sid+" 성적 리포트"}>성적 리포트</button>
      <button type="button" data-kdn-bare onClick={()=>open("consultation")} aria-label={sid+" 상담 기록"}>상담 기록</button>
    </div>;
  } : undefined;
  const exportTitle = activeView === "combined" ? "학기말성적" : activeView === "minimum" ? "최성보" : selectedWritten?.title || "지필결과";
  const hasResultFilter = classFilter !== "all" || !!search.trim() || (activeView === "minimum" ? minimumFilter !== "all" : gradeFilter !== "all");
  const exportBlocked = search !== deferredSearch || activeView === "forecast" || !filteredRows.length || !weightsOk || (newUi && !gatePassed);
  const exportHint = search !== deferredSearch ? "검색 결과를 갱신하고 있습니다." :
    !activeRows.length ? "내보낼 성적 자료가 없습니다." :
    !filteredRows.length ? "조회한 학생이 없습니다. 검색 조건을 확인해 주세요." :
    !weightsOk ? "반영비율 합계를 100%로 맞춰 주세요." :
    newUi && !gatePassed ? "산출 기준과 학교 공동 저장 단계를 완료해 주세요." :
    hasResultFilter ? `조회한 ${filteredRows.length}명 또는 전체 ${activeRows.length}명을 선택해 저장합니다.` : `전체 ${activeRows.length}명을 저장합니다.`;
  const exportWorkbook = async (scope = "filtered") => {
    exportDialogRef.current?.close();
    if (exportBlocked) { showToast?.(exportHint, "error"); return; }
    const rows = scope === "all" ? activeRows : filteredRows;
    const range = scope === "all" || !hasResultFilter ? "전체" : classFilter === "all" ? "조회" : `${classFilter}반 조회`;
    const epoch = workspaceEpoch.current;
    const XLSX = await import("xlsx");
    if (epoch !== workspaceEpoch.current) return;
    const workbook = XLSX.utils.book_new();
    const headers = activeView === "combined"
      ? ["학번", "성명", "반", "번호", ...sortedWritten.map(item => item.title), ...canonicalAreas.map(area => area.name), "수행 환산", "학기말 환산점수", "원점수", "석차", "동석차", "중간석차", "석차등급", "성취도", "학적 상태", "확인사항"]
      : activeView === "minimum"
        ? ["학번", "성명", "반", "번호", "과목 유형", "현재 환산", "입력 비율", "다음 시험 필요점수", "학업 상태", "과목 출결", "최성보 판정", "학적 상태", "확인사항"]
        : ["학번", "성명", "반", "번호", selectedWritten?.title || "지필 점수", "석차", "동석차", "중간석차", "석차등급", "학적 상태", "상태"];
    const data = rows.map(row => activeView === "combined"
      ? [row.sid, row.name, row.classNumber, row.number, ...sortedWritten.map(item => row.writtenScores[item.id]), ...canonicalAreas.map(area => row.areaScores[area.id]), row.weightedPerformance, row.convertedScore, row.officialScore, row.rank, row.tieCount, row.midRank, row.grade, row.achievement, row.enrollmentStatus === "withdrawn" ? "자퇴" : row.enrollmentStatus === "transferred" ? "전출" : "재학", [row.missing.join(", "), row.recognizedTitles?.length ? `인정점: ${row.recognizedTitles.join(", ")}` : ""].filter(Boolean).join(" · ")]
      : activeView === "minimum"
        ? [row.sid, row.name, row.classNumber, row.number, settings.courseType === "common" ? "공통" : "선택", row.convertedScore, row.completedWeight, row.needed, row.academicLabel, row.attendanceStatus, row.minimumLabel, row.enrollmentStatus === "withdrawn" ? "자퇴" : row.enrollmentStatus === "transferred" ? "전출" : "재학", row.compactMissing.join(", ")]
        : [row.sid, row.name, row.classNumber, row.number, row.score, row.rank, row.tieCount, row.midRank, row.grade, row.enrollmentStatus === "withdrawn" ? "자퇴" : row.enrollmentStatus === "transferred" ? "전출" : "재학", row.recognized ? "결시 인정점" : row.status]);
    const sheet = XLSX.utils.aoa_to_sheet([headers, ...data]);
    XLSX.utils.book_append_sheet(workbook, sheet, activeView === "combined" ? "학기말 성적" : activeView === "minimum" ? "최소성취수준" : "지필평가");
    const settingsSheet = XLSX.utils.aoa_to_sheet([
      ["항목", "설정값"], ["과목", context?.subject || ""], ["학년도", context?.year || ""], ["학기", context?.semester || ""],
      ["등급제", `${settings.gradeSystem}등급제`], ["성취도 방식", settings.achievementMode === "fixed" ? "고정분할" : "추정분할"],
      ["지필 반영비율", `${weightTotal.written}%`], ["수행 반영비율", `${weightTotal.performance}%`], ["합계", `${weightTotal.total}%`],
      ["내보낸 자료", exportTitle], ["내보낸 범위", range], ["내보낸 학생", `${rows.length}명`],
      ["석차·통계 기준", "전체 응시자"], ["학기말 산출 인원", `${combinedRows.filter(row=>row.complete&&!row.excluded).length}명`], ["자퇴·전출 제외", `${combinedRows.filter(row=>row.excluded).length}명`],
    ]);
    XLSX.utils.book_append_sheet(workbook, settingsSheet, "산출 설정");
    XLSX.writeFile(workbook, resultFileName({ ...activeTerm, subject: context?.subject, title: exportTitle, scope: range, count: rows.length }));
  };

  const unnamedIds = useMemo(() => combinedRows.filter(row =>
    !row.name && /^[123]\d{4}$/.test(row.sid) && Number(row.sid[0]) === Number(grade)
  ).map(row => row.sid).sort(), [combinedRows, grade]);
  const canName = !readOnlyWorkspace && !scoreReview && !!workspaceId;
  const nameControls = useMemo(() => canName && unnamedIds.length ? {
    ids: new Set(unnamedIds),
    open: sid => setNameEntry({ id: workspaceId, sid }),
  } : null, [canName, unnamedIds, workspaceId]);
  const applyName = (sid, name) => {
    if (nameEntry?.id !== workspaceId || !nameControls?.ids.has(sid) || rosterNames[sid]?.name) return;
    setStudentOverrides(current => addGradeName(current, sid, name, teacher?.name || teacher?.id || accessRole));
    setNameEntry(null);
    // 적용 후 입력 버튼 대신 같은 학생의 이름 또는 미연결 목록으로 돌아간다.
    window.requestAnimationFrame(() => {
      const host = rsHeadRef.current?.closest(".minimum-print-area");
      if (!host || document.activeElement !== document.body) return;
      const target = nameEntry.sid
        ? host.querySelector(`.tg-student-link[data-sid="${sid}"],.kdn-gr-list [data-sid="${sid}"]`)
        : host.querySelector(".tg-enter-names");
      (target || host.querySelector(".teacher-grade-analyzer-search-input") ||
        host.querySelector('[role="tab"][aria-selected="true"]'))?.focus({preventScroll:true});
    });
    showToast?.(sharedHere ? "이름을 적용했습니다. 공동본에 자동 저장됩니다." :
      "이름을 적용했습니다. 학교에 반영하려면 공동 저장하세요.", "success");
  };
  const editorFor = useCallback((sid, row) => ({
    ...studentDraft(sid, combinedRows.find(item => String(item.sid) === sid) || row, studentOverrides?.[sid], rosterNames[sid]),
    name: rosterNames[sid]?.name || "",
  }), [combinedRows, studentOverrides, rosterNames]);
  const openStudentEditor = useCallback((row = null, recognitionExam = "") => {
    const sid = String(row?.sid || "");
    const initial = editorFor(sid, row || undefined);
    editingBase.current = initial;
    // 인정결 바로가기는 입력창만 연다. 점수는 교사가 입력 후 적용할 때까지 비워 둔다.
    const recognized = recognitionExam ? { ...initial.recognized, [recognitionExam]: true } : initial.recognized;
    setStudentEditor({ ...initial, recognized, recognitionExam, openedOverride: studentOverrides?.[sid], lockedSid: !!sid });
  }, [editorFor, studentOverrides]);
  const hydrateStudentEditor = sidValue => {
    const sid = String(sidValue || "").trim();
    if (studentEditor?.lockedSid || sid === studentEditor?.sid) return;
    // 학번을 바꿀 때 이전 학생의 성적·학적·인정점이 다음 학생에게 복사되지 않게 한다.
    if (studentEditor?.originalSid || /^\d{5}$/.test(sid)) {
      const previous = editingBase.current || editorFor(studentEditor.originalSid);
      const edited = Object.keys(previous).some(key => key !== "sid" && JSON.stringify(previous[key]) !== JSON.stringify(studentEditor[key]));
      if (edited && !window.confirm("학번을 바꾸면 아직 적용하지 않은 입력이 사라집니다. 다른 학생을 불러올까요?")) return;
      editingBase.current = editorFor(sid);
      setStudentEditor({ ...editingBase.current, openedOverride: studentOverrides?.[sid] });
    }
    else setStudentEditor(current => ({ ...current, sid }));
  };
  const scoreIssue = studentEditor && scoreEntryIssue(studentEditor, sortedWritten, canonicalAreas);
  const scorePreview = useMemo(() => {
    const sid = studentEditor?.originalSid;
    if (!sid || !editingBase.current || scoreIssue || !newUi) return [];
    const {value} = studentEditPatch(editingBase.current, studentEditor, editorFor(sid), studentOverrides[sid]);
    return writtenPreview(sortedWritten, writtenRowsById, sid, value, settings.gradeSystem);
  }, [studentEditor, scoreIssue, newUi, editorFor, studentOverrides, sortedWritten, writtenRowsById, settings.gradeSystem]);
  const saveStudentEditor = () => {
    if (!studentEditor || scoreIssue) return;
    const sid = String(studentEditor.sid || "").trim();
    if (!/^\d{5}$/.test(sid)) { showToast?.("학번은 5자리 숫자로 입력해주세요.", "error"); return; }
    if (readOnlyWorkspace) { showToast?.("열람 전용 화면에서는 학생 성적을 수정할 수 없습니다.", "error"); return; }
    // 입력창을 연 뒤 30초 갱신이 있어도 내가 수정한 점수만 적용한다.
    const latest = editorFor(sid);
    const { value, conflicts } = studentEditPatch(editingBase.current, studentEditor, latest, studentOverrides[sid]);
    if (conflicts.length) {
      const display = x => Array.isArray(x) ? x.length === 2 && typeof x[1] === "boolean" ? `${x[0] ?? "미입력"}${x[1] ? " (인정점)" : ""}` : x.join(" / ") : x ?? "미입력";
      const detail = conflicts.map(c => {
        const title = c.title === "지필" ? sortedWritten.find(x => x.id === c.id)?.title :
          c.title === "수행" ? canonicalAreas.find(x => x.id === c.id)?.name : c.title;
        return `${title || c.title} · 현재 ${display(c.theirs)} → 내 입력 ${display(c.mine)}`;
      }).join("\n");
      if (!window.confirm(`${sid} 학생의 같은 항목이 변경됐습니다.\n${detail}\n내 입력으로 바꿀까요? 취소하면 작성 중인 입력창이 유지됩니다.`)) return;
    }
    setStudentOverrides(current => ({ ...current, [sid]: {
      ...value, updatedBy: teacher?.name || teacher?.id || accessRole, updatedAt: new Date().toISOString(),
    } }));
    setStudentEditor(null);
    showToast?.(`${sid} 학생 성적·학적 정보를 저장했습니다.`, "success");
  };
  const clearStudentOverride = sid => {
    if (!studentOverrides?.[sid]) { setStudentEditor(null); return; }
    if (JSON.stringify(studentEditor?.openedOverride) !== JSON.stringify(studentOverrides[sid])) {
      showToast?.("수정창을 연 뒤 변경된 성적이 있습니다. 최신 점수를 다시 확인해 주세요.", "error"); return;
    }
    if (!window.confirm(`${sid} 학생의 수기 수정값을 삭제하고 업로드 원본으로 되돌릴까요?`)) return;
    setStudentOverrides(current => { const next = { ...current }; delete next[sid]; return next; });
    setStudentEditor(null);
  };
  const rangeWarnings = useMemo(() => {
    const students = new Map();
    for (const entry of checks) {
      const issues = entry.issues.filter(item => item.kind === "range" &&
        (activeView === "combined" || item.examId === activeView));
      if (issues.length) students.set(entry.sid, issues.map(item => item.label + " " + item.reason).join(" · "));
    }
    return students;
  }, [checks, activeView]);
  // 미산출 인원은 요약과 같은 모수만 사용한다. 명단 대조·학적 제외·수강 인원과 구분한다.
  useEffect(() => setPendingOnly(false), [activeView, workspaceId, calcStep, resultLook]);
  const pendingRows = useMemo(() => {
    if (!pendingOnly || preparing) return [];
    const checked = new Map(checks.map(entry => [entry.sid, entry]));
    const missing = eligibleActiveRows.filter(row => activeView === "combined" ? !row.complete : !Number.isFinite(row.score));
    return missing.map(row => {
      const entry = checked.get(row.sid);
      const issues = entry?.issues.filter(issue => activeView === "combined" || issue.examId === activeView) || [];
      if (activeView === "combined" && row.pendingAssessments.length)
        issues.push({kind:"waiting", label:"학기말", reason:row.pendingAssessments.join(" · ")});
      if (activeView === "combined" && !weightsOk)
        issues.push({kind:"waiting", label:"학기말", reason:"반영비율 확인"});
      if (!issues.length) issues.push({kind:"waiting", label:selectedWritten?.title || "학기말", reason:"점수 등록 대기"});
      return { sid:row.sid, name:entry ? entry.name : row.name, editable:!!entry?.editable, issues };
    });
  }, [pendingOnly, preparing, activeView, eligibleActiveRows, checks, weightsOk, selectedWritten]);
  const pendingShown = pendingRows.length > 0;
  const issueNotice = (checks.length > 0 || pendingShown) && <GradeIssueNotice key={workspaceId + activeView + pendingShown}
    pendingOnly={pendingShown} onClosePending={() => setPendingOnly(false)} entries={pendingShown ? pendingRows : checks}
    counts={checkCounts} activeView={preparing ? "" : activeView}
    nameControls={nameControls} refreshing={checkingNames} onRefresh={checkNames}
    onEdit={readOnlyWorkspace || scoreReview ? null : (sid, exam) => openStudentEditor({ sid }, exam)} />;
  const resultPanel = dashSide && activeView !== "forecast" && <ResultSidePanel extended={lightNew} pendingShown={pendingShown}
            onPending={() => { setPendingOnly(!pendingShown); window.requestAnimationFrame(() => {
              rsHeadRef.current?.closest(".minimum-print-area")?.querySelector(".gi-trigger")?.focus();
            }); }} gradeSystem={settings.gradeSystem} grades={gradeDistribution} total={completeActiveRows.length} stats={activeStats} rows={completeActiveRows} combined={activeView === "combined"} eligible={eligibleActiveRows.length}
            achievements={activeView === "combined" ? achievementDistribution : null} achievementLabel={settings.achievementMode === "fixed" ? "고정분할" : "추정분할"} achievementWarn={activeView === "combined" ? manualCutIssue(settings) : ""} maxScore={activeView === "combined" ? 100 : (Number(selectedWritten?.maxScore) || 100)}
            gradeFilter={gradeFilter} onGrade={setGradeFilter} folded={sideFolded} onFold={setSideFolded} />;
  const calcSteps = newUi && panelMode === "analysis" && <nav className="kdn-calc-steps tg-stage-nav" role="tablist" aria-label="성적 산출 단계" data-tour="tg-steps">
    {["자료 등록", "산출 기준", "결과 확인"].map((name, i) => {
      const step = i + 1;
      const locked = step === 3 && !gatePassed;
      const done = step < calcStep && (step === 1 ? hasGradeData : gatePassed && criteriaSaved);
      const hint = [`지필 ${sortedWritten.length}개 · ${performanceHint}`, `반영비율 ${weightTotal.total}%`, locked ? "기준 저장 · 공동 저장 후 확인" : `학생 ${activeRows.length}명`][i];
      return <button key={name} type="button" data-kdn-bare role="tab" aria-selected={calcStep === step}
        aria-current={calcStep === step ? "step" : undefined} aria-label={`${step}단계 ${name}${locked ? " · 저장 필요" : done ? " · 완료" : ""}`}
        className={step === calcStep ? "is-active" : done ? "is-done" : ""} title={hint} onClick={() => goToStep(step)}>
        <span aria-hidden="true">{locked ? <Lock size={13}/> : done ? <Check size={15}/> : step}</span>{name}
      </button>;
    })}
  </nav>;
  const compactResults = lightNew && panelMode === "analysis" && calcStep === 3;
  // PC에서는 확인이 필요한 항목만 한 줄에 모으고, 학생별 결과 아래에 과목 통계를 둔다.
  const deskResults = compactResults && wideScreen;
  const detailOverview = deskResults && studentDetail && filteredRows.length > 0;
  const resultSummary = {
    title: activeView === "combined" ? "학기말 성적" : (selectedWritten?.title || "지필평가"),
    stats: activeStats, eligible: eligibleActiveRows.length, excluded: activeRows.length - eligibleActiveRows.length,
    pending: activeView === "combined" ? eligibleActiveRows.length - completeActiveRows.length : 0,
    maxScore: activeView === "combined" ? 100 : (Number(selectedWritten?.maxScore) || 100),
    digits: activeView === "combined" ? 2 : 1,
  };
  const summaryNotes = activeView === "combined" ? [
    ...(Math.abs(weightTotal.total - 100) > 1e-9 ? [`반영비율 합계가 ${weightTotal.total}%예요 · 100%로 맞추기 전에는 검토용이에요`] : []),
    ...((plannedWritten.length || plannedPerformance.length) ? [`아직 없는 성적 파일: ${[...plannedWritten.map(item => item.title), ...plannedPerformance.map(item => item.name)].filter(Boolean).join(", ")}`] : []),
  ] : [];
  const hasTieEditor = activeView === "combined" ? unresolvedTieGroups.length > 0 : writtenTieGroups.length > 0;
  // 동점자 순서는 '동석차' 보기에서 정한다. 다른 보기에서는 탭의 숫자로만 알려 화면을 밀지 않는다.
  const tieGroupCount = activeView === "combined" ? unresolvedTieGroups.length : writtenTieGroups.length;
  const showTieEditor = hasTieEditor && resultLook === "ties";
  const revealPriority = sid => {
    const target = rsHeadRef.current?.closest(".minimum-print-area")?.querySelector(`.kdn-tie [data-tie-sid="${CSS.escape(String(sid))}"]`);
    if (!target) return;
    target.closest("details").open = true;
    window.requestAnimationFrame(() => {
      target.querySelector("select, input")?.focus({ preventScroll: true });
      target.scrollIntoView({ block: "center", inline: "nearest" });
    });
  };
  const renderTieEditor = () => <>
    {activeView === "combined" && unresolvedTieGroups.length > 0 && (() => {
      const tieN = unresolvedTieGroups.reduce((sum, rows) => sum + rows.length, 0);
      const filled = unresolvedTieGroups.flat().filter(row => { const t = tieScores[row.sid] || {}; return [...(t.secondItems || []), ...(t.firstItems || [])].some(v => v !== "" && v != null) || (t.manualPriority ?? "") !== ""; }).length;
      const setItem = (sid, key, index, value) => setTieScores(current => { const rowTie = current[sid] || {}; const nextItems = [...(rowTie[key] || [])]; nextItems[index] = value; return { ...current, [sid]: { ...rowTie, [key]: nextItems } }; });
      // 동점자 입력: 접어 두고(필요할 때만 열기) 열면 한 학생 한 줄 표. 세로로 길어지지 않게 그룹은 왼쪽 칸 하나로 묶어요.
      return <details className="kdn-tie" style={newUi ? undefined : ui.tieDetails}>
        <summary style={newUi ? undefined : ui.tieSummary} title="고배점 문항 점수나 직접 순위로 동석차를 풀 때 열어요"><span>{compactResults ? "동점자" : <><AlertTriangle size={15} /> 동점자 문항 점수</>}</span><em>{compactResults ? `${unresolvedTieGroups.length}그룹` : `동점 그룹 ${unresolvedTieGroups.length}개`} · {tieN}명{filled ? ` · ${filled}명 입력함` : ""}</em><small>고배점 문항 점수나 직접 순위로 동석차를 풀 때만 열어요</small>{deskResults && <span className="tg-tie-action">순서 정하기<ChevronDown size={15} aria-hidden="true"/></span>}</summary>
        <div className="kdn-tie-body" style={newUi ? undefined : ui.tieBody}>
          <p>학교 규정의 고배점 문항 점수를 넣어요. 그래도 같으면 직접 우선순위를 고르고, 비우면 동석차로 남아요.</p>
          <div className="kdn-tie-scroll"><table className="kdn-tie-table">
            <thead><tr><th scope="col">동점 그룹</th><th scope="col">학생</th><th scope="col" colSpan={3}>2차 고배점 문항</th><th scope="col" colSpan={3}>1차 고배점 문항</th><th scope="col">직접 순위</th></tr></thead>
            {unresolvedTieGroups.map((rows, groupIndex) => <tbody key={vectorKey(rows[0].baseVector)}>{rows.map((row, rowIndex) => <tr key={row.sid} data-tie-sid={row.sid}>
              {rowIndex === 0 && <th scope="rowgroup" rowSpan={rows.length}><b>{groupIndex + 1}</b><small>환산 {formatScore(rows[0].convertedScore, 2)}</small></th>}
              <td className="who"><b>{row.name || row.sid}</b><small>{row.sid} · {row.classNumber}반 {row.number}번</small></td>
              {[0, 1, 2].map(index => <td key={`s${index}`} className="num"><input type="number" min="0" step="0.1" aria-label={`${row.name || row.sid} 2차 ${index + 1}번 문항`} value={tieScores[row.sid]?.secondItems?.[index] ?? ""} disabled={readOnlyWorkspace} onChange={event => setItem(row.sid, "secondItems", index, event.target.value)} /></td>)}
              {[0, 1, 2].map(index => <td key={`f${index}`} className="num"><input type="number" min="0" step="0.1" aria-label={`${row.name || row.sid} 1차 ${index + 1}번 문항`} value={tieScores[row.sid]?.firstItems?.[index] ?? ""} disabled={readOnlyWorkspace} onChange={event => setItem(row.sid, "firstItems", index, event.target.value)} /></td>)}
              <td><select aria-label={`${row.name || row.sid} 직접 우선순위`} value={tieScores[row.sid]?.manualPriority ?? ""} disabled={readOnlyWorkspace} onChange={event => setTieScores(current => { const rowTie = current[row.sid] || {}; return { ...current, [row.sid]: { ...rowTie, manualPriority: event.target.value } }; })}><option value="">동석차</option>{rows.map((_, index) => <option key={index + 1} value={index + 1}>{index + 1}순위</option>)}</select></td>
            </tr>)}</tbody>)}
          </table></div>
        </div>
      </details>;
    })()}
    {selectedWrittenForTie && writtenTieGroups.length > 0 && <details className="kdn-tie" style={newUi ? undefined : ui.tieDetails}>
      <summary style={newUi ? undefined : ui.tieSummary} title="같은 점수 학생의 순서를 직접 정할 때만 열어요"><span>{compactResults ? "동점자" : <><AlertTriangle size={15} /> {selectedWrittenForTie.title} 동점자 우선순위</>}</span><em><b>{writtenTieGroups.length}</b>그룹</em><em><b>{writtenTieGroups.reduce((sum, rows) => sum + rows.length, 0)}</b>명</em>{!newUi && <small>같은 점수 학생의 순서를 직접 정할 때만 열어요</small>}{deskResults && <span className="tg-tie-action">순서 정하기<ChevronDown size={15} aria-hidden="true"/></span>}</summary>
      <div className="kdn-tie-body" style={newUi ? undefined : ui.tieBody}><p title="같은 순위를 고르거나 비워 두면 동석차로 남아요.">같은 점수 학생 중 먼저 둘 학생에게 순위를 정해요. 비워 두면 동석차예요.</p>
        {/* 동점 그룹 표: 그룹 · 점수 · 학생 · 우선순위(한 줄에 한 학생, 그룹 칸은 합침) */}
        <div className="tg-tie-wrap"><table className="tg-tie-table"><thead><tr><th scope="col">그룹</th><th scope="col">점수</th><th scope="col" title="동석차 학생들의 평균 석차">중간석차</th><th scope="col">학번</th><th scope="col">이름</th><th scope="col">반·번호</th><th scope="col">우선순위</th></tr></thead>
        <tbody>{writtenTieGroups.map((rows, groupIndex) => rows.map((row, k) => <tr key={row.sid} data-tie-sid={row.sid} className={k === 0 ? "is-first" : ""}>
          {k === 0 && <td rowSpan={rows.length} className="g"><b>{groupIndex + 1}</b></td>}
          {k === 0 && <td rowSpan={rows.length} className="sc">{formatScore(rows[0].score, 1)}</td>}
          {k === 0 && <td rowSpan={rows.length} className="num">{rows[0].midRank ?? "-"}</td>}
          <td className="num">{row.sid}</td><td className="nm">{row.name || row.sid}</td><td className="num">{row.classNumber}반 {row.number}번</td>
          <td><select aria-label={`${row.name || row.sid} 우선순위`} value={tieScores[row.sid]?.writtenPriorities?.[selectedWrittenForTie.id] ?? ""} disabled={readOnlyWorkspace} onChange={event => setTieScores(current => { const rowTie = current[row.sid] || {}; return { ...current, [row.sid]: { ...rowTie, writtenPriorities: { ...(rowTie.writtenPriorities || {}), [selectedWrittenForTie.id]: event.target.value } } }; })}><option value="">동석차</option>{rows.map((_, index) => <option key={index + 1} value={index + 1}>{index + 1}순위</option>)}</select></td>
        </tr>))}</tbody></table></div></div>
    </details>}
  </>;
  const localSaveButton = <button type="button" style={ui.lightButton} onClick={saveLocalWorkspace} disabled={!canEditCurrentSubject}><Save size={15} /> 개인 임시 저장</button>;
  const resetButton = <button type="button" className="kgr-danger" style={{ ...ui.lightButton, color: "#b91c1c" }} onClick={resetWorkspace} title="지금 화면의 지필·수행 자료와 설정을 비워요(묻고 나서)"><RotateCcw size={15} /> 초기화</button>;
  const pinnedStatus = !readOnlyWorkspace && (!sharedHere || scoreReview || remoteNote || !hasGradeData || emptyFileBlocked || (lastBackup && lastBackup.item?.id === workspaceId));
  const workspaceStatus = <>
    {context && canEditCurrentSubject && <div className="gs-status" data-tour="tg-save">
      <div className="gs-save" role="status">
        <span>{hasGradeData && autoSave.local && <Check size={15} aria-hidden="true" />}{hasGradeData ? `개인 임시본 자동 저장${autoSave.local ? " " + clockOf(autoSave.local) : ""}` : "파일 업로드 시 개인 임시 저장"}</span>
        <span title={sharedHere ? "같은 과목 선생님의 변경 사항은 항목별로 합쳐집니다." : undefined}>
          {!hasGradeData ? (sharedHere ? (hasScoreFiles(schoolWorkspaces[workspaceId]) ? "저장된 공동본 있음" : "공동본에 성적 파일 없음") : "학교 공동 저장 전")
            : emptyFileBlocked ? <b className="tg-unpublished">학생 명단이 빈 파일이 있어 공동 저장을 멈췄습니다.</b>
            : scoreReview ? <b className="tg-unpublished">점수 확인 필요 · 공동 저장 보류</b> : sharedHere ? `학교 공동본 ${autoSave.syncing ? "반영 중…" : "자동 반영" + (autoSave.shared ? " " + clockOf(autoSave.shared) : "")}` : <b className="tg-unpublished">학교 미반영</b>}
        </span>
      </div>
      {(!hasGradeData || emptyFileBlocked) && <button type="button" data-kdn-bare onClick={refreshSchool} disabled={refreshing}>{refreshing ? "확인 중…" : "학교 공동본 다시 확인"}</button>}
      {!sharedHere && calcStep !== 2 && <button type="button" data-kdn-bare onClick={jumpToGate}>저장 단계로 ›</button>}
      {remoteNote && <span role="status">{remoteNote}</span>}
      {lastBackup && lastBackup.item?.id === workspaceId && <span>{lastBackup.label || "이전 임시본 보관됨"} <button type="button" data-kdn-bare onClick={restoreBackup}><RotateCcw size={13} />되돌리기</button></span>}
    </div>}
    <div className="gs-info">
      {context && canEditCurrentSubject && <span><Users size={15} aria-hidden="true" />{coEditors.length
        ? "함께 작업 중 · " + coEditors.map(item => item.name).join(", ")
        : "공동 작업 · " + (subjectCollaborators.map(item => item.name).filter(Boolean).join(", ") || (accessRole === "admin" ? "관리자" : "담당 교사"))}</span>}
      {context && readOnlyWorkspace && <span><Lock size={14} />열람 전용</span>}
      <TourButton onClick={() => setTourToken(Date.now())} />
    </div>
  </>;
  const subjectPickerProps = {
    value: draftSubject, onChange: chooseSubject, grade, semester,
    mine: assignedSubjects.filter(item => !item.grade || String(item.grade) === String(grade)),
    allowFree: managesSubjects,
    curriculum: managesSubjects && curriculumApplies(grade) ? curriculumSubjects(grade, semester) : [],
    others: managesSubjects ? allKnownSubjectNames : [],
  };
  const subjectBar = newUi && <div className="teacher-grade-workspace-browser tg-subj-bar" data-tour="tg-subject">
    <button type="button" data-kdn-bare className="tg-subj-cur" ref={subjectTrigger} title="과목 변경" aria-haspopup="dialog" aria-expanded={subjOpen} onClick={() => setSubjOpen(true)}>
      <span>{WORK_YEAR}학년도 · {context?.grade || grade}학년 · {currentSemesterNumber}학기</span>
      <b>{context?.subject || "과목 선택"}</b>
      <ChevronDown size={16} aria-hidden="true" />
    </button>
    {!compactResults && workspaceStatus}
    {subjOpen && <GradeSubjectMenu triggerRef={subjectTrigger} close={() => setSubjOpen(false)} tabs={workspaceTabs} viewTabs={viewTabs} selectedId={selectedId}
      onOpen={loadWorkspaceSelection} onInspect={inspectSchool} inspecting={refreshing} sharedCounts={sharedCounts} onRemoveLocal={deleteLocalWorkspaceById} onRemoveShared={deleteSharedWorkspace} canRemoveShared={item => canDeleteSubject(item.subject)}>
      {canCreateWorkspace && <SubjectPicker inline {...subjectPickerProps} />}
    </GradeSubjectMenu>}
  </div>;
  const moduleTabs = <div className="teacher-grade-module-tabs no-print" style={ui.moduleTabs}>
    {lightNew && <ToolMark tool="grades"/>}
    <button type="button" aria-pressed={lightNew ? panelMode === "analysis" : undefined} onClick={()=>setPanelMode("analysis")} style={{...ui.moduleTab,...(panelMode==="analysis"?ui.moduleTabActive:{})}}><FileSpreadsheet size={14}/> 성적 산출{lightNew && panelMode==="data" ? "로 돌아가기" : ""}</button>
    <button type="button" aria-pressed={lightNew ? panelMode === "data" : undefined} onClick={()=>setPanelMode("data")} style={{...ui.moduleTab,...(panelMode==="data"?ui.moduleTabActive:{})}}><Database size={14}/> 데이터 관리</button>
  </div>;
  return (
    <div className="teacher-grade-analyzer" data-grade-system={settings.gradeSystem} data-compact-results={compactResults && !wideScreen || undefined} data-grade-layout={lightNew ? "workspace" : undefined} style={ui.root}>
      <style>{gradeAnalyzerCss}</style>
      {isNewUi() && !lightNew && <p className="kdm-pc-note">성적 산출은 표가 넓어서 PC나 휴대폰 가로 화면을 권장해요. 결과 확인은 휴대폰에서도 할 수 있어요.</p>}
      <div className="teacher-grade-hero" data-panel={panelMode} style={ui.hero}>
        <div className="teacher-grade-hero-copy">
          {!newUi && <div style={ui.eyebrow}>선생님 ZONE · 성적 산출</div>}
          {!lightNew && <h2 style={ui.heroTitle}>성적 산출</h2>}
          {newUi ? moduleTabs : <p style={ui.heroDescription}>지필·수행 성적을 검증하고 학기말 결과를 확인합니다.</p>}
        </div>
        {lightNew && calcSteps}
        {lightNew && panelMode === "analysis" && <GradeSaveDetails key={workspaceId} tour={compactResults}
          icon={!compactResults ? <Save size={15}/> : readOnlyWorkspace ? <Lock size={15}/> : coEditors.length ? <Users size={15}/> : <Save size={15}/>}
          label={!compactResults ? "저장 옵션" : schoolOnly ? "공동본 조회 중" : readOnlyWorkspace ? "열람 전용" : pinnedStatus ? "저장 옵션" : coEditors.length
            ? `함께 작업 중 · ${coEditors.length}명` : autoSave.syncing ? "공동 반영 중…" : "공동 자동 반영"}>
          {compactResults && !pinnedStatus && <div className="tg-subj-bar">{workspaceStatus}</div>}
          <div className="tg-save-actions">{localSaveButton}{resetButton}</div>
        </GradeSaveDetails>}
        {lightNew && (!compactResults || activeView !== "forecast") && <button className="tg-actions-trigger" type="button" data-kdn-bare aria-expanded={gradeToolsOpen}
          onClick={() => setGradeToolsOpen(open => !open)}>엑셀 <ChevronDown size={14}/></button>}
        <div className="teacher-grade-hero-actions" data-open={gradeToolsOpen} style={ui.heroActions}>
          {!lightNew && localSaveButton}
          {!newUi && <button type="button" className="is-primary" style={ui.publishButton} onClick={publishWorkspace} disabled={!context || !canEditCurrentSubject}><Check size={15} /> 학교 공동 저장</button>}
          {!printingData && activeView !== "forecast" && <button type="button" style={ui.lightButton} disabled={exportBlocked}
            title={exportHint} aria-haspopup={hasResultFilter ? "dialog" : undefined}
            onClick={() => hasResultFilter ? exportDialogRef.current?.showModal() : exportWorkbook()}>
            <Download size={15} /> 결과 엑셀
          </button>}
          {newUi && !lightNew && printButton}
          {!lightNew && <><span className="kgr-act-sep" aria-hidden="true" />{resetButton}</>}
        </div>
        {lightNew && printButton}
      </div>

      <dialog className="tg-export-dialog" ref={exportDialogRef} aria-labelledby="tg-export-label">
        <strong id="tg-export-label">결과 엑셀 저장 범위</strong>
        <p>{context?.subject} · {exportTitle}</p>
        <p>{activeView === "minimum" ? "조회한 학생만 저장하거나 전체 학생을 저장할 수 있습니다." : "조회한 학생만 저장해도 석차와 등급은 전체 응시자 기준입니다."}</p>
        <button type="button" disabled={exportBlocked} onClick={() => exportWorkbook()}>현재 조회 {filteredRows.length}명 저장</button>
        <button type="button" disabled={exportBlocked} onClick={() => exportWorkbook("all")}>필터와 관계없이 전체 {activeRows.length}명 저장</button>
        <button type="button" onClick={() => exportDialogRef.current?.close()}>취소</button>
      </dialog>
      {!newUi && moduleTabs}

      <div style={{display:panelMode==="analysis"?"contents":"none"}}>
      {scoreReview && scoreReview.id === workspaceId && <section className="tg-score-review" role="alert" aria-label="공동 저장 전 점수 비교">
        <strong>같은 항목이 변경됐습니다. 반영할 값을 확인하세요.</strong>
        {scoreReview.issues.map(issue => {
          const title = issue.kind === "written" ? sortedWritten.find(x => x.id === issue.id)?.title || "지필" :
            issue.kind === "area" ? canonicalAreas.find(x => x.id === issue.id)?.name || "수행" :
            issue.kind === "student" ? "수기 수정" : issue.kind === "status" ? "학적" :
            ({ name: "성명", classNumber:"반", number:"번호", enrollmentChecked:"학적 확인" })[issue.id] || "학생 정보";
          const label = v => issue.kind === "student" ? (v ? "유지" : "삭제") : issue.kind === "written"
            ? (v.score === undefined ? "원본" : v.score ?? "미입력") + (v.recognized ? " (인정점)" : "")
            : issue.kind === "status" ? ({ active:"재학", withdrawn:"자퇴", transferred:"전출" })[v[0]] || "원본"
            : v === undefined ? "원본" : String(v ?? "미입력");
          return <div key={issue.key}>
            <span>{issue.sid} {issue.id !== "name" && rosterNames[issue.sid]?.name} · {title}</span>
            {[["school","공동본",issue.theirs],["mine","내 입력",issue.mine]].map(([id,name,val]) =>
              <button type="button" key={id} data-kdn-bare aria-pressed={scoreReview.decisions[issue.key] === id}
                onClick={() => setScoreReview(s => ({...s, decisions: {...s.decisions, [issue.key]:id}}))}>{name}　{label(val)}</button>)}
          </div>;
        })}
        <button type="button" data-kdn-bare disabled={!scoreReview.issues.every(i => scoreReview.decisions[i.key])} onClick={acceptScores}>선택한 값 적용</button>
      </section>}
      {newUi && <TourGuide id="gradeCalc" startToken={tourToken} steps={GRADE_CALC_TOUR} />}
      {compactResults && pinnedStatus && <div className="tg-subj-bar">{workspaceStatus}</div>}
      {schoolOnly && (!weightsOk || !criteriaSaved) && <div className="tg-subj-bar no-print" role="status">
        <AlertTriangle size={16} aria-hidden="true" />산출 기준이 확정되지 않았습니다. 학기말 성적은 참고용입니다.
      </div>}
      {newUi ? (!compactResults && subjectBar) : <div className="teacher-grade-workspace-browser" style={ui.workspaceBrowser} data-tour="tg-subject">
        <div style={ui.workspaceIntro}><b>과목별 공동 작업</b><span>{managesSubjects ? `${grade}학년 모든 과목을 생성·수정할 수 있습니다.` : canViewAllSubjects ? `${grade}학년 전체 과목을 열람하며, 담당 과목만 수정합니다.` : "같은 과목 담당 교사가 하나의 화면을 함께 사용합니다."}</span></div>
        <div style={ui.saveTypeLegend} className="tg-pop-legend"><span className="is-local"><i style={ui.localDot}/>개인 임시본</span><span className="is-shared"><i style={ui.sharedDot}/>학교 공동본</span></div>
        <div className="tg-pop-start" style={{ display: "contents" }}>
        {managesSubjects || accessRole === "teacher" ? <SubjectPicker {...subjectPickerProps} disabled={!canCreateWorkspace} /> : <span style={ui.adminEditBadge}>열람 전용</span>}
        <button type="button" style={ui.secondaryButton} onClick={() => chooseSubject(draftSubject)} disabled={!canStartSelectedSubject}>{managesSubjects ? "과목 작업 시작" : "담당과목 작업 시작"}</button>
        </div>
        {workspaceTabs.length > 0 && <div className="tg-ws-tabs" role="tablist" aria-label="저장된 과목 작업">
          <small className="tg-ws-tabs-label">{currentSemesterNumber}학기 작업 <em>{workspaceTabs.length}</em></small>
          {workspaceTabs.map(tab => {
            const on = tab.id === selectedLocalId || tab.id === selectedSharedId;
            const shared = tab.shared;
            const canDeleteShared = !!shared && canDeleteSubject(shared.subject);
            const editor = shared ? (shared.lastEditedName || shared.ownerName || "") : "";
            const when = (shared || tab.local)?.updatedAt ? new Date((shared || tab.local).updatedAt).toLocaleDateString("ko-KR", { month: "numeric", day: "numeric" }) : "";
            return <div key={tab.id} className={`tg-ws-tab${on ? " is-on" : ""}`} role="tab" aria-selected={on}>
              <button type="button" data-kdn-bare className="tg-ws-open" onClick={() => loadWorkspaceSelection(tab.local ? `local:${tab.id}` : `shared:${tab.id}`)} title={`${tab.subject} · ${tab.year || "-"}학년도 ${tab.semester || "-"}학기${editor ? ` · 마지막 수정 ${editor}` : ""}`}>
                <b>{tab.subject || "과목 미정"}</b>
                <small>{when ? `${when} 수정` : `${tab.semester || "-"}학기`}</small>
              </button>
              <span className="tg-ws-badges">
                {tab.local && <span className="tg-ws-badge is-local">개인<button type="button" data-kdn-bare aria-label={`${tab.subject} 개인 임시본 삭제`} title="개인 임시본 삭제" onClick={() => deleteLocalWorkspaceById(tab.local)}>×</button></span>}
                {shared && <span className="tg-ws-badge is-shared">공동{canDeleteShared && <button type="button" data-kdn-bare aria-label={`${tab.subject} 학교 공동본 삭제`} title="학교 공동본 삭제(같은 과목 선생님 화면에서도 사라짐)" onClick={() => deleteSharedWorkspace(shared)}>×</button>}</span>}
              </span>
            </div>;
          })}
        </div>}
        {viewTabs.length > 0 && <div className="tg-ws-tabs is-view" role="tablist" aria-label="조회할 과목">
          <small className="tg-ws-tabs-label">{currentSemesterNumber}학기 조회 <em>{viewTabs.length}</em></small>
          {viewTabs.map(item => {
            const on = item.id === selectedSharedId;
            return <div key={item.id} className={`tg-ws-tab${on ? " is-on" : ""}`} role="tab" aria-selected={on}>
              <button type="button" data-kdn-bare className="tg-ws-open" onClick={() => loadWorkspaceSelection(`shared:${item.id}`)} title={`${item.subject} 결과 보기${item.lastEditedName ? ` · 마지막 수정 ${item.lastEditedName}` : ""}`}>
                <b>{item.subject || "과목 미정"}</b>
                <small>결과 보기{item.updatedAt ? ` · ${new Date(item.updatedAt).toLocaleDateString("ko-KR", { month: "numeric", day: "numeric" })}` : ""}</small>
              </button>
            </div>;
          })}
        </div>}
        {context && canEditCurrentSubject && <span style={ui.collaborationBadge}>공동 작업 · {subjectCollaborators.map(item => item.name).filter(Boolean).join(" · ") || (accessRole === "admin" ? "관리자" : "담당 교사")}</span>}{context && readOnlyWorkspace && <span style={ui.readOnlyBadge}>열람 전용</span>}
      </div>}

      {!lightNew && calcSteps}
      {preparing && issueNotice}
      <div style={{display: !newUi || calcStep === 1 ? "contents" : "none"}}>
      <section style={ui.section}>
        {newUi ? <header className="tg-register-heading">
          <h3><SectionMark icon={FileSpreadsheet}/>평가 자료 등록</h3>
          {context && canEditCurrentSubject && !sharedHere && persist && hasGradeData && <span><CircleAlert size={16} />{criteriaSaved ? "학교 공동 저장이 필요합니다." : "산출 기준 저장 후 학교 공동 저장이 필요합니다."}</span>}
        </header> : <div style={ui.sectionHeader}>
          <div><span style={ui.stepBadge}>1</span><strong style={ui.sectionTitle}>NEIS 파일 업로드</strong>{!newUi && <p style={ui.sectionHint}>아래 경로에서 내려받은 XLSX Data 파일을 그대로 올려주세요.</p>}</div>
          <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>{context && <span style={ui.contextBadge}>{context.year}학년도 {context.semester}학기 · {context.grade}학년 · {context.subject}</span>}</div>
        </div>}
        {!newUi && <div className="neis-download-guide" aria-label="NEIS 성적 파일 다운로드 경로">
          <article><span>정기시험</span><div><b>교과담임 → 지필평가조회</b><p>교과목별일람표조회(전체 학급) → XLSX Data 다운로드</p></div></article>
          <article><span>수행평가</span><div><b>교과담임 → 수행평가조회</b><p>강의실별일람표조회(전체 영역) → XLSX Data 다운로드</p></div></article>
        </div>}
        <div className={newUi ? "tg-register" : undefined} style={newUi ? undefined : ui.uploadGrid} data-tour={newUi ? "tg-upload" : undefined}>
          {newUi && <div className="tg-register-labels" aria-hidden="true">
            <span>평가 구분</span><span>등록 자료</span><span>수량</span><span>상태</span><span>자료 관리</span>
          </div>}
          <UploadCard compact={newUi} unit="회"
            pending={sortedWritten.some(item => isSplitWritten(item) && item.essayPending)}
            title="지필평가"
            description={newUi ? "NEIS 정기시험조회 → 교과목별일람표(전체 학급) → XLS data" : "1차·2차 정기시험 전 학급 일람표"}
            count={written.length}
            detail={sortedWritten.length ? sortedWritten.map(item => item.title + (isSplitWritten(item) && item.essayPending ? " (논술형 대기)" : "")).join(" · ") : "등록된 시험 없음"}
            inputRef={writtenInputRef}
            onFiles={files => parseFiles(files, "written")}
            busy={busy}
            readOnly={readOnlyWorkspace}
          />
          <UploadCard compact={newUi} unit={byAreaItem ? "개 영역" : "개 반"}
            title="수행평가"
            description={newUi ? "NEIS 수행평가조회 → 교과목별일람표(전체 학급·영역마다) → XLS data" : "영역별 교과목 일람표 또는 반별 강의실 일람표"}
            count={performanceCount}
            detail={byAreaItem ? `영역 ${byAreaItem.areas.length}개 · ${byAreaItem.classes.join(", ")}반` : performance.length ? `${performance.flatMap(item => item.classes).sort((a, b) => a - b).join(", ")}반 등록` : "등록된 반 없음"}
            inputRef={performanceInputRef}
            onFiles={files => parseFiles(files, "performance")}
            busy={busy}
            readOnly={readOnlyWorkspace}
          />
        </div>
        <input ref={writtenPartInputRef} type="file" accept=".xlsx,.xls" style={{ display: "none" }} onChange={event => parseFiles(event.target.files, "written", writtenPartTargetRef.current)} />
        {newUi && plannedWritten.length > 0 && <p className="tg-register-planned">예정 시험 · {plannedWritten.map(item => item.title || "시험명 미정").join(" · ")}</p>}
        {newUi && <div className="tg-register-next">
          <details key={hasGradeData ? "loaded" : "initial"} open={!hasGradeData}>
            <summary>나이스에서 파일 받기 <ChevronDown size={15} /></summary>
            <div className="tg-guide-row">{[["written", "지필(정기시험)"], ["performance", "수행평가"]].map(([key, label]) => <button key={key} type="button" data-kdn-bare className="tg-guide-link" aria-expanded={perfGuide === key} onClick={() => setPerfGuide(open => open === key ? null : key)}>{label} 경로</button>)}</div>
            {perfGuide && <NeisFileGuide kind={perfGuide} onClose={() => setPerfGuide(null)} />}
          </details>
          <details>
            <summary>일부 자료로 시작하기 <ChevronDown size={15} /></summary>
            <ul>
              <li>지필은 1차부터, 수행은 완료한 반부터 등록할 수 있습니다.</li>
              <li>수행평가는 영역별 전체 학급 일람표를 여러 개 선택할 수 있습니다.</li>
              <li>예정 시험 등록, 논술형 분리, 파일 교체는 ‘산출 기준’에서 진행합니다.</li>
            </ul>
          </details>
          <button type="button" data-kdn-bare onClick={() => goToStep(2)}>산출 기준 설정 <ChevronRight size={16} /></button>
        </div>}
        {newUi && !!uploadMessages.length && <UploadLog messages={uploadMessages} onClear={setUploadMessages} />}
        {!newUi && !!uploadMessages.length && <div style={ui.messageList}>{uploadMessages.map((message, index) => <div key={`${message.text}-${index}`} style={{ ...ui.message, ...(message.type === "error" ? ui.messageError : message.type === "warn" ? ui.messageWarn : ui.messageOk) }}>{message.type === "ok" ? <Check size={13} /> : <AlertTriangle size={13} />}{message.text}</div>)}</div>}
      </section>
      </div>

      <div style={{display: !newUi || calcStep === 2 ? "contents" : "none"}}>
      <section className={lightNew ? "tg-weight-panel" : undefined} style={ui.section}>
        {newUi ? <div className="kdn-cc">
          {/* 새 UI 산출 기준: 반영비율 막대 한 줄 + 지필/수행 두 칸 + 등급 옵션 한 줄, 규칙 문장은 접어 둡니다. */}
          <div className="kdn-cc-top">
            <div className="kdn-cc-head"><div><b>{lightNew && <SectionMark icon={Percent} tone="orange"/>}{lightNew ? "평가별 반영비율" : !weightsOk ? "반영비율을 100%로 맞추세요" : !gateRequired ? "반영비율 100%" : criteriaSaved ? (sharedHere ? "기준 저장 · 공동 저장 완료" : "기준 저장됨 · 아래에서 학교 공동 저장") : "반영비율 100% · 아래에서 산출 기준 저장"}</b></div>
              <span className={`kdn-cc-total ${Math.abs(weightTotal.total - 100) < 1e-9 ? "is-ok" : "is-warn"}`}>비율 합계 {weightTotal.total}%{Math.abs(weightTotal.total - 100) < 1e-9 ? "" : ` · ${weightTotal.total < 100 ? `${+(100 - weightTotal.total).toFixed(2)}% 부족` : `${+(weightTotal.total - 100).toFixed(2)}% 초과`}`}</span>
              {lightNew && gateRequired && !gatePassed && <button type="button" data-kdn-bare className="tg-save-link" onClick={jumpToGate}>저장 단계로 ↓</button>}
              {gateRequired && <span className={`kdn-cc-savestate ${criteriaSaved ? "is-ok" : criteriaChanged ? "is-warn" : ""}`}>{criteriaSaved ? <><Check size={14} strokeWidth={2.6} aria-hidden="true" />{`기준 저장됨${settings.criteriaSavedAt ? ` ${clockOf(settings.criteriaSavedAt)}` : ""}`}</> : criteriaChanged ? (weightsOk ? "기준 바뀜 · 자동 저장 중" : "기준 바뀜 · 비율 100% 맞추기") : "기준 미저장"}</span>}</div>
            <div className="kdn-cc-bar">{[...sortedWritten.map(item => ({ key: item.id, label: item.title, weight: Number(item.weight) || 0, kind: "w" })), ...plannedWritten.map(item => ({ key: item.id, label: item.title || "예정 시험", weight: Number(item.weight) || 0, kind: "w" })), ...(uploadedAreas.length ? uploadedAreas : plannedPerformance).map((area, areaIndex) => ({ key: area.id, label: `수행${(Number.isFinite(Number(area.order)) && area.order !== "" && area.order != null ? Number(area.order) : areaIndex) + 1}`, weight: Number(area.weight) || 0, kind: "p" }))].filter(seg => seg.weight > 0).map((seg, index, list) => <i key={seg.key} className={`is-${seg.kind} n${list.slice(0, index).filter(other => other.kind === seg.kind).length % 3}`} style={{ flex: seg.weight }} title={`${seg.label} ${seg.weight}%`}>{seg.weight >= 8 ? `${seg.label} ${seg.weight}%` : `${seg.weight}%`}</i>)}{weightTotal.total < 100 && <i className="is-empty" style={{ flex: 100 - weightTotal.total }}>미배정 {+(100 - weightTotal.total).toFixed(2)}%</i>}</div>
          </div>
          {/* 넓은 화면: 왼쪽 = 비율 표·규칙·프리셋, 오른쪽 = 등급 기준·저장 단계(따라 내려오는 옆 패널) */}
          <div className="tg-split"><div className="tg-split-main">
          <div className="kdn-cc-cols">
            <section className="kdn-cc-sec is-w"><h4><span className="dot" />지필평가<span className="sum">{weightTotal.written}%</span></h4>
              <div className="kdn-cc-row is-hd" aria-hidden="true"><span>정기시험</span><span>만점</span><span>상태</span><span>반영비율</span><span /></div>
              {sortedWritten.map(item => <React.Fragment key={item.id}><div className="kdn-cc-row"><div className="nm"><b>{item.title}</b>{lightNew && !isSplitWritten(item) && writtenPartsEditor(item)}</div><div className="mx">{!lightNew && isSplitWritten(item) ? `객${item.split.mcMax}+논${item.split.essayMax}=${item.maxScore}` : `${item.maxScore}점`}</div><div className="stt">{isSplitWritten(item) && item.essayPending ? <span className="tag is-plan">논술형 미입력</span> : <span className="tag is-ok">성적 등록</span>}</div><label className="kdn-cc-inp"><input type="number" min="0" max="100" step="0.01" value={item.weight ?? 0} disabled={readOnlyWorkspace} onChange={event => updateWrittenWeight(item.id, event.target.value)} aria-label={`${item.title} 반영비율`} />%</label><button type="button" className="kdn-cc-x" title="이 시험 제거" aria-label={`${item.title} 제거`} disabled={readOnlyWorkspace} onClick={() => removeWritten(item.id)}><X size={15} strokeWidth={2.4} aria-hidden="true" /></button></div>{(!lightNew || isSplitWritten(item)) && writtenPartsEditor(item)}</React.Fragment>)}
              {plannedWritten.map(item => <React.Fragment key={item.id}><div className="kdn-cc-row is-planned"><div className="nm"><input className="kdn-cc-name" type="text" value={item.title || ""} disabled={readOnlyWorkspace} onChange={event => updatePlannedWritten(item.id, { title: event.target.value })} aria-label="예정 시험 이름" />{lightNew && !item.split && plannedPartsEditor(item)}</div><div className="mx"><label className="kdn-cc-max"><input type="number" min="1" step="1" value={item.maxScore ?? 100} disabled={readOnlyWorkspace || !!item.split} onChange={event => updatePlannedWritten(item.id, { maxScore: asNumber(event.target.value) ?? 100 })} aria-label="만점" />점</label></div><div className="stt"><span className="tag is-plan">예정</span></div><label className="kdn-cc-inp"><input type="number" min="0" max="100" step="0.01" value={item.weight ?? 0} disabled={readOnlyWorkspace} onChange={event => updatePlannedWritten(item.id, { weight: asNumber(event.target.value) ?? 0 })} aria-label="예정 시험 반영비율" />%</label><button type="button" className="kdn-cc-x" title="예정 시험 제거" aria-label="예정 시험 제거" disabled={readOnlyWorkspace} onClick={() => removePlannedWritten(item.id)}><X size={15} strokeWidth={2.4} aria-hidden="true" /></button></div>{(!lightNew || item.split) && plannedPartsEditor(item)}</React.Fragment>)}
              {!sortedWritten.length && !plannedWritten.length && <p className="kdn-cc-empty">지필평가 파일을 올리거나 예정 시험을 추가하세요.</p>}
              {!readOnlyWorkspace && <button type="button" className="kdn-cc-add" onClick={addPlannedWritten}>＋ 예정 시험 추가</button>}
            </section>
            <section className="kdn-cc-sec is-p"><h4><span className="dot" />수행평가{classFiles.map(file => <span key={file.id} className="kdn-cc-class" title={file.fileName}>{file.classes.join(", ")}반</span>)}
              {classFiles.length > 0 && !readOnlyWorkspace && <button type="button" data-kdn-bare className="kdn-cc-files-btn" aria-expanded={perfFilesOpen} onClick={() => setPerfFilesOpen(open => !open)}>파일 관리 <ChevronDown size={14} aria-hidden="true" /></button>}<span className="sum">{weightTotal.performance}%</span></h4>
              {perfFilesOpen && classFiles.length > 0 && !readOnlyWorkspace && <table className="kdn-cc-files" aria-label="수행평가 반별 파일"><thead><tr><th>반</th><th>올린 파일</th><th>학생</th><th>파일 교체</th><th>삭제</th></tr></thead>
                <tbody>{classFiles.map(file => <tr key={file.id}><td><b>{file.classes.join(", ")}반</b></td><td className="fn" title={file.fileName}>{file.fileName}</td><td>{Object.keys(file.students || {}).length}명</td>
                  <td><button type="button" data-kdn-bare className="swap" disabled={busy} aria-label={`${file.classes.join(", ")}반 수행평가 파일 교체`} onClick={() => { performanceSwapId.current = file.id; performanceSwapRef.current?.click(); }}>파일 교체</button></td>
                  <td><button type="button" data-kdn-bare className="del" disabled={busy} title={`${file.classes.join(", ")}반 파일 삭제`} aria-label={`${file.classes.join(", ")}반 수행평가 파일 삭제`} onClick={() => removePerformance(file.id)}><Trash2 size={16} aria-hidden="true" /></button></td></tr>)}</tbody></table>}
              <input ref={performanceSwapRef} type="file" accept=".xlsx,.xls" hidden aria-label="수행평가 교체 파일" onChange={event => parseFiles(event.target.files, "performance", { id: performanceSwapId.current })} />
              <div className="kdn-cc-row is-hd" aria-hidden="true"><span>수행평가 영역</span><span>만점</span><span>상태</span><span>반영비율</span><span /></div>
              {weightSwapNote}
              {uploadedAreas.length ? uploadedAreas.map(area => <div key={area.id} className="kdn-cc-row"><div className="nm"><b title={area.name}>{area.name}</b></div><div className="mx">{area.maxScore}점</div><div className="stt"><span className="tag is-ok">성적 등록</span></div><label className="kdn-cc-inp"><input type="number" min="0" max="100" step="0.01" value={area.weight ?? 0} disabled={readOnlyWorkspace} onChange={event => updateAreaWeight(area.id, event.target.value)} aria-label={`수행 ${area.order + 1} 반영비율`} />%</label>{byAreaItem ? <span className="kdn-cc-ord">{area.order > 0 && <button type="button" className="kdn-cc-up" disabled={readOnlyWorkspace} onClick={() => moveArea(area.id, -1)} title="영역 순서를 위로(동점자 처리 ⑤ 순서)" aria-label={`${area.name} 위로`}>↑</button>}<button type="button" className="kdn-cc-x" disabled={readOnlyWorkspace} onClick={() => removeArea(area.id)} title="이 영역 파일 지우기" aria-label={`${area.name} 지우기`}><X size={15} strokeWidth={2.4} aria-hidden="true" /></button></span> : <span />}</div>)
                : plannedPerformance.map(area => <div key={area.id} className="kdn-cc-row is-planned"><div className="nm"><input className="kdn-cc-name" type="text" value={area.name || ""} disabled={readOnlyWorkspace} onChange={event => updatePlannedPerformance(area.id, { name: event.target.value })} aria-label="수행 영역 이름" /></div><div className="mx"><label className="kdn-cc-max"><input type="number" min="1" step="1" value={area.maxScore ?? 100} disabled={readOnlyWorkspace} onChange={event => updatePlannedPerformance(area.id, { maxScore: asNumber(event.target.value) ?? 100 })} aria-label="만점" />점</label></div><div className="stt"><span className="tag is-plan">예정</span></div><label className="kdn-cc-inp"><input type="number" min="0" max="100" step="0.01" value={area.weight ?? 0} disabled={readOnlyWorkspace} onChange={event => updatePlannedPerformance(area.id, { weight: asNumber(event.target.value) ?? 0 })} aria-label="수행 영역 반영비율" />%</label><button type="button" className="kdn-cc-x" title="예정 수행 영역 제거" aria-label="예정 수행 영역 제거" disabled={readOnlyWorkspace} onClick={() => removePlannedPerformance(area.id)}><X size={15} strokeWidth={2.4} aria-hidden="true" /></button></div>)}
              {!uploadedAreas.length && !plannedPerformance.length && <p className="kdn-cc-empty">수행평가 파일을 올리거나 수행 영역을 추가하세요.</p>}
              {!readOnlyWorkspace && !uploadedAreas.length && <button type="button" className="kdn-cc-add" onClick={addPlannedPerformance}>＋ 수행 영역 추가</button>}
            </section>
          </div>
          <details className="kdn-cc-rules"><summary><b>산출 규칙</b><span>동점자 7단계 (정기시험 합계 → 수행 → 2차 → 1차 → …) · 석차는 소수 둘째 자리 · 원점수는 정수 표시</span></summary>
            <ol><li>정기시험 환산 합계</li><li>수행평가</li><li>2차 지필</li><li>1차 지필</li><li>수행평가 NEIS 영역 순</li><li>2차 고배점 문항(최대 3개)</li><li>1차 고배점 문항(최대 3개)</li></ol>
            <p>수행평가 100% 과목은 수행 영역 순서까지만 적용합니다. 모든 기준이 같은 학생은 동석차로 남기며, 등급 경계 인원에 걸린 동점자는 나누지 않고 모두 다음 등급으로 처리합니다.</p>
            <p>영역별 환산점수 합계는 소수 셋째 자리에서 반올림해 둘째 자리까지 석차 산출에 사용합니다. 공식 원점수는 학기말 환산점수를 소수 첫째 자리에서 반올림한 정수로 표시하며, 평균과 분포 비율은 소수 첫째 자리까지 표시합니다.</p>
          </details>
            <CriteriaPresets teacher={teacher} disabled={readOnlyWorkspace} capture={captureCriteriaPreset} apply={applyCriteriaPreset} />
          </div>
          <aside className="tg-split-side" aria-label="등급 기준과 저장">
          <section className="kdn-cc-opts">
            {[["석차등급", String(settings.gradeSystem), [["5", "5등급제"], ["9", "9등급제"]], value => setSettings(current => ({ ...current, gradeSystem: Number(value) }))],
              ["과목 구분", settings.courseType, [["common", "공통과목"], ["elective", "선택과목"]], changeCourseType],
              ["성취도", settings.achievementMode, [["fixed", "고정분할"], ["manual", "추정분할"]], achievementMode => setSettings(current => ({ ...current, achievementMode }))]].map(([label, value, options, onChange]) => <div key={label} className="kdn-cc-opt"><small>{label}</small><div className="kdn-cc-seg" role="group" aria-label={label}>{options.map(([key, text]) => <button key={key} type="button" data-kdn-bare aria-pressed={value === key} disabled={readOnlyWorkspace} onClick={() => onChange(key)}>{text}</button>)}</div></div>)}
            <div className="kdn-cc-rule"><b>{settings.achievementMode === "fixed" ? (settings.courseType === "common" ? "A 90 · B 80 · C 70 · D 60 · E 40 · 40 미만 미도달" : "A 90 · B 80 · C 70 · D 60 · 60 미만 E") : settings.courseType === "elective" ? "선택과목 추정분할: A/B · B/C · C/D · D/E 컷 입력 (미도달 없음)" : "추정분할: A/B · B/C · C/D · D/E · E/미도달 컷 입력"}</b><span>{context?.subject && inferSubjectType(context.subject) !== "기타" ? `${context.subject}: 2022 개정 ${inferSubjectType(context.subject)} · ` : ""}{settings.courseType === "common" ? "공통과목 최성보: 출석률 2/3 이상 · 학업성취율 40% 이상" : "선택과목 최성보: 출석률 2/3 이상 · 학업성취율 기준 미적용"}</span></div>
            {settings.achievementMode === "manual" && <div className="kdn-cc-manual"><ManualCutInputs settings={settings} setSettings={setSettings} disabled={readOnlyWorkspace} /></div>}
          </section>
            <div className="kdn-gate" ref={gateRef}>
          {gateRequired && <div className="kdn-gate-head"><b>결과 확인 전 꼭 저장</b>{gatePassed && <span className="is-ok"><Check size={14} strokeWidth={2.6} aria-hidden="true" />모두 완료</span>}</div>}
          {gateRequired && <ol className="kdn-gate-steps" aria-label="결과 확인 전 저장 단계">
            <li className={weightsOk ? "is-done" : "is-todo"}><i>{weightsOk ? <Check size={15} strokeWidth={3} aria-label="끝남" /> : "1"}</i><div><b>반영비율 합계 100%</b><small>{weightsOk ? "자동 확인 · 맞음" : `지금 ${weightTotal.total}% · 위에서 ${weightTotal.total < 100 ? "더 채우기" : "줄이기"}`}</small></div></li>
            <li className={`is-criteria ${criteriaSaved ? "is-done" : weightsOk ? "is-now" : "is-todo"}`}><i>{criteriaSaved ? <Check size={15} strokeWidth={3} aria-label="끝남" /> : "2"}</i><div><b>산출 기준 저장</b><small>{criteriaSaved ? `저장됨 ${clockOf(settings.criteriaSavedAt)}${settings.criteriaSavedBy ? ` · ${settings.criteriaSavedBy}` : ""}` : criteriaChanged ? (weightsOk ? "바뀐 기준을 자동으로 다시 저장해요" : "비율 합계 100%가 되면 자동으로 다시 저장해요") : settings.achievementMode === "manual" ? "추정분할 A~D 컷은 나중에 넣어도 돼요" : "비율·만점·성취도 기준을 확정"}</small></div>
              <button type="button" onClick={saveCriteriaSettings} disabled={!weightsOk || criteriaSaving || criteriaSaved}><Save size={14} />{criteriaSaving ? "저장 중" : criteriaSaved ? "저장됨" : criteriaChanged ? "다시 저장" : "기준 저장"}</button></li>
            {persist && <li className={`is-shared ${sharedHere ? "is-done" : criteriaSaved ? "is-now" : "is-todo"}`}><i>{sharedHere ? <Check size={15} strokeWidth={3} aria-label="끝남" /> : "3"}</i><div><b>학교 공동 저장</b><small>{sharedHere ? `같은 과목 선생님과 공유 중 · 자동 반영${autoSave.shared ? ` ${clockOf(autoSave.shared)}` : ""}` : "같은 과목 선생님과 공유 · 이후 자동 반영"}</small></div>
              <button type="button" onClick={publishWorkspace} disabled={!criteriaSaved || sharedHere || autoSave.syncing}><Check size={14} />{sharedHere ? "공유 중" : autoSave.syncing ? "저장 중" : "공동 저장"}</button></li>}
          </ol>}
          <div className="kdn-step-next"><button type="button" className="kdn-step-prev" onClick={() => setCalcStep(1)}>‹ 이전</button><span style={{flex:1}}>{gatePassed ? "" : "위 단계를 마치면 결과 확인으로 넘어갈 수 있어요"}</span><button type="button" disabled={!gatePassed} onClick={() => goToStep(3)}>다음: 결과 확인 ›</button></div>
        </div>
          {lightNew && calcStep === 2 && weightsOk && combinedRows.some(row => !row.excluded) &&
            <GradeForecast preview rows={combinedRows} written={sortedWritten} areas={uploadedAreas} plannedWritten={plannedWritten}
              plannedPerformance={plannedPerformance} settings={settings} weightTotal={weightTotal} />}
          </aside></div>
        </div> : <>
        <div style={ui.sectionHeader}><div><span style={ui.stepBadge}>2</span><strong style={ui.sectionTitle}>산출 기준 설정</strong><p style={ui.sectionHint}>반영비율 합계가 100%가 되어야 학기말 석차·등급을 확정합니다.</p></div><div style={ui.settingsHeaderActions}><span style={{ ...ui.totalBadge, ...(Math.abs(weightTotal.total - 100) < 1e-9 ? ui.totalBadgeOk : ui.totalBadgeWarn) }}>반영비율 {weightTotal.total}%</span><button type="button" style={ui.criteriaSaveButton} onClick={saveCriteriaSettings} disabled={readOnlyWorkspace || criteriaSaving}><Save size={14}/>{criteriaSaving ? "저장 중" : "산출 기준 저장"}</button></div></div>
        <div style={ui.settingsGrid}>
          <div className="teacher-grade-setting-card written-setting-card" style={ui.settingCard}>
            <div style={ui.settingTitleRow}><div><div style={ui.settingTitle}>지필평가 반영비율</div><small className="teacher-grade-setting-caption">성적 파일이 없어도 예정 시험을<br className="setting-caption-break"/> 먼저 등록할 수 있습니다.</small></div>{!readOnlyWorkspace&&<button type="button" style={ui.addAssessmentButton} onClick={addPlannedWritten}><Plus size={13}/> 미등록 시험 추가</button>}</div>
            {sortedWritten.map(item => <div key={item.id} className="teacher-grade-weight-row" style={ui.weightRow}><span><b>{item.title}</b><small>{item.maxScore}점 만점 · 성적 등록 완료</small></span><span style={ui.weightActions}><span style={ui.percentInput}><input type="number" min="0" max="100" step="0.01" value={item.weight ?? 0} disabled={readOnlyWorkspace} onChange={event => updateWrittenWeight(item.id, event.target.value)} />%</span><button type="button" title="이 시험 제거" style={ui.removeFileButton} disabled={readOnlyWorkspace} onClick={() => removeWritten(item.id)}>×</button></span></div>)}
            {plannedWritten.map(item => <div key={item.id} className="teacher-grade-weight-row planned-written-row" style={{...ui.weightRow,...ui.plannedWeightRow}}><span className="planned-written-name"><input type="text" value={item.title||""} disabled={readOnlyWorkspace} onChange={event=>updatePlannedWritten(item.id,{title:event.target.value})}/><small>성적 파일 미등록 · 최성보 필요점수 계산에 사용</small></span><span style={ui.weightActions}><label style={ui.compactScoreInput}><input type="number" min="1" step="1" value={item.maxScore??100} disabled={readOnlyWorkspace} onChange={event=>updatePlannedWritten(item.id,{maxScore:asNumber(event.target.value)??100})}/><small>만점</small></label><span style={ui.percentInput}><input type="number" min="0" max="100" step="0.01" value={item.weight??0} disabled={readOnlyWorkspace} onChange={event=>updatePlannedWritten(item.id,{weight:asNumber(event.target.value)??0})}/>%</span><button type="button" title="예정 시험 제거" style={ui.removeFileButton} disabled={readOnlyWorkspace} onClick={()=>removePlannedWritten(item.id)}>×</button></span></div>)}
            {!sortedWritten.length&&!plannedWritten.length&&<EmptyLine>지필평가 파일을 올리거나 ‘미등록 시험 추가’를 눌러주세요.</EmptyLine>}
            <div className="teacher-grade-subtotal" style={ui.subtotal}><span>지필 합계</span><b>{weightTotal.written}%</b><small>등록 {weightTotal.uploadedWritten}% · 예정 {weightTotal.plannedWritten}%</small></div>
          </div>
          <div className="teacher-grade-setting-card performance-setting-card" style={ui.settingCard}>
            <div style={ui.settingTitleRow}><div><div style={ui.settingTitle}>수행평가 영역 반영비율</div><small className="teacher-grade-setting-caption">파일 업로드 전에도 영역명·만점·반영비율을<br className="setting-caption-break"/> 먼저 등록할 수 있습니다.</small></div>{!readOnlyWorkspace&&!uploadedAreas.length&&<button type="button" style={ui.addAssessmentButton} onClick={addPlannedPerformance}><Plus size={13}/> 수행 영역 추가</button>}</div>
            {!!performance.length && <div style={ui.fileChipRow}>{performance.map(file => <button key={file.id} type="button" disabled={readOnlyWorkspace} onClick={() => removePerformance(file.id)} style={ui.fileChip} title={`${file.fileName} 제거`}>{file.classes.join(", ")}반 <span>×</span></button>)}</div>}
            {uploadedAreas.length ? uploadedAreas.map(area => <label key={area.id} className="teacher-grade-weight-row performance-area-row" style={ui.weightRow}><span className="performance-area-name"><b title={area.name} style={{fontSize: area.name.length > 42 ? 10.5 : area.name.length > 28 ? 11.2 : 12.2, lineHeight: 1.48}}>{area.name}</b><small>{area.maxScore}점 · 수행 {area.order + 1}</small></span><span style={ui.percentInput}><input type="number" min="0" max="100" step="0.01" value={area.weight ?? 0} disabled={readOnlyWorkspace} onChange={event => updateAreaWeight(area.id, event.target.value)} />%</span></label>) : plannedPerformance.length ? plannedPerformance.map(area => <div key={area.id} className="teacher-grade-weight-row planned-performance-row" style={{...ui.weightRow,...ui.plannedWeightRow}}><span className="planned-performance-name"><textarea className="planned-performance-textarea" rows={2} value={area.name||""} disabled={readOnlyWorkspace} onChange={event=>updatePlannedPerformance(area.id,{name:event.target.value})}/><small>수행 {area.order+1} · 파일 미등록</small></span><span style={ui.weightActions}><label style={ui.compactScoreInput}><input type="number" min="1" step="1" value={area.maxScore??100} disabled={readOnlyWorkspace} onChange={event=>updatePlannedPerformance(area.id,{maxScore:asNumber(event.target.value)??100})}/><small>만점</small></label><span style={ui.percentInput}><input type="number" min="0" max="100" step="0.01" value={area.weight??0} disabled={readOnlyWorkspace} onChange={event=>updatePlannedPerformance(area.id,{weight:asNumber(event.target.value)??0})}/>%</span><button type="button" title="예정 수행 영역 제거" style={ui.removeFileButton} disabled={readOnlyWorkspace} onClick={()=>removePlannedPerformance(area.id)}>×</button></span></div>) : <EmptyLine>수행평가 파일을 올리거나 ‘수행 영역 추가’를 눌러주세요.</EmptyLine>}
            <div className="teacher-grade-subtotal" style={ui.subtotal}><span>수행 합계</span><b>{weightTotal.performance}%</b><small>{uploadedAreas.length?"성적 파일 등록":"예정 영역"}</small></div>
          </div>
          <div className="teacher-grade-setting-card criteria-setting-card" style={ui.settingCard}>
            <div style={ui.settingTitle}>등급·성취도 기준</div>
            <div style={ui.choiceGroup}><span>석차등급</span><Toggle label="석차등급" disabled={readOnlyWorkspace} value={String(settings.gradeSystem)} options={[{ value: "5", label: "5등급제" }, { value: "9", label: "9등급제" }]} onChange={value => setSettings(current => ({ ...current, gradeSystem: Number(value) }))} /></div>
            <div style={ui.choiceGroup}><span>과목 구분</span><Toggle label="과목 구분" disabled={readOnlyWorkspace} value={settings.courseType} options={[{ value: "common", label: "공통과목" }, { value: "elective", label: "선택과목" }]} onChange={changeCourseType} /></div>
            <div style={ui.choiceGroup}><span>성취도</span><Toggle label="성취도" disabled={readOnlyWorkspace} value={settings.achievementMode} options={[{ value: "fixed", label: "고정분할" }, { value: "manual", label: "추정분할" }]} onChange={achievementMode => setSettings(current => ({ ...current, achievementMode }))} /></div>
            {settings.achievementMode === "manual" && <ManualCutInputs settings={settings} setSettings={setSettings} disabled={readOnlyWorkspace} />}
            {settings.achievementMode === "fixed" && <div style={ui.ruleNote}>{settings.courseType === "common" ? "A 90 · B 80 · C 70 · D 60 · E 40 · 40 미만 미도달" : "A 90 · B 80 · C 70 · D 60 · 60 미만 E"}</div>}<div className="minimum-course-rule" style={ui.minimumCourseRule}><span style={ui.minimumCourseIcon}><ShieldCheck size={13}/></span><div style={ui.minimumCourseCopy}><b>{settings.courseType === "common" ? "공통과목 최성보" : "선택과목 최성보"}</b><span>{settings.courseType === "common" ? "출석률 2/3 이상 · 학업성취율 40% 이상" : "출석률 2/3 이상 · 학업성취율 기준 미적용"}</span></div></div>
          </div>
        </div>
        <div style={ui.tieRuleBox}><b>동점자 처리 순서</b><span>학기말 환산점수가 같은 경우: ① 정기시험 환산 합계 → ② 수행평가 → ③ 2차 지필 → ④ 1차 지필 → ⑤ 수행평가 NEIS 영역 순 → ⑥ 2차 고배점 문항(최대 3개) → ⑦ 1차 고배점 문항(최대 3개)</span><small>수행평가 100% 과목은 수행 영역 순서까지만 적용합니다. 모든 기준이 같은 학생은 동석차로 남기며, 등급 경계 인원에 걸린 동점자는 나누지 않고 모두 다음 등급으로 처리합니다.</small></div>
        <div style={ui.roundingRuleBox}><b>소수점 처리</b><span>영역별 환산점수 합계는 소수 셋째 자리에서 반올림해 둘째 자리까지 석차 산출에 사용합니다.</span><span>공식 원점수는 학기말 환산점수를 소수 첫째 자리에서 반올림한 정수로 표시하며, 평균과 분포 비율은 소수 첫째 자리까지 표시합니다.</span></div>
        </>}
        {!newUi && <CriteriaPresets teacher={teacher} disabled={readOnlyWorkspace} capture={captureCriteriaPreset} apply={applyCriteriaPreset} />}
      </section>
      </div>

      <div style={{display: !newUi || calcStep === 3 ? "contents" : "none"}}>
      <section className="minimum-print-area" style={ui.section}>
        <div className={newUi ? "kdn-hide-new" : undefined} style={ui.sectionHeader}><div><span style={ui.stepBadge}>3</span><strong style={ui.sectionTitle}>결과 확인</strong><p className="kdn-hide-new" style={ui.sectionHint}>지필평가, 학기말 성적과 최소성취수준 예방지도를 한 화면에서 전환합니다.</p></div>{!newUi && <button type="button" className="no-minimum-print" style={ui.printButton} onClick={printActive}><Printer size={14}/> 인쇄·PDF</button>}</div>
        {sortedWritten.some(item => isSplitWritten(item) && item.essayPending) && <div style={{ ...ui.message, ...ui.messageWarn, margin: "0 0 12px" }}><AlertTriangle size={13} />논술형 점수가 아직 없어 객관식만으로 계산한 임시 결과예요: {sortedWritten.filter(item => isSplitWritten(item) && item.essayPending).map(item => item.title).join(", ")} · 논술형 파일은 2단계에서 올려 주세요.</div>}
        {newUi ? <div className="kdn-rs-head" ref={rsHeadRef}>
          {compactResults && subjectBar}
          {lightNew ? <select className="tg-view-pick no-minimum-print" aria-label="결과 종류" value={activeView} onChange={event => setActiveView(event.target.value)}>
            {sortedWritten.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}
            <option value="combined">학기말 성적</option>
            {!noMinimumTab && <option value="minimum">최성보</option>}
            <option value="forecast">예상 결과</option>
          </select> : <div className="kdn-rs-tabs no-minimum-print" role="tablist" aria-label="결과 종류">
          {sortedWritten.map(item => <button key={item.id} type="button" data-kdn-bare role="tab" aria-selected={activeView === item.id} onClick={() => setActiveView(item.id)}>{item.title}</button>)}
          <button type="button" data-kdn-bare role="tab" aria-selected={activeView === "combined"} onClick={() => setActiveView("combined")}>학기말 성적</button>
          {/* 선택과목은 학업성취율 기준이 없어 성적 산출과 최성보가 관계없어요 → 탭을 빼요(최성보는 최성보 메뉴에서) */}
          {!noMinimumTab && <button type="button" data-kdn-bare role="tab" aria-selected={activeView === "minimum"} className="is-min" onClick={() => setActiveView("minimum")}><ShieldCheck size={14}/> 최성보</button>}
          <button type="button" data-kdn-bare role="tab" aria-selected={activeView === "forecast"} className="is-fc" onClick={() => setActiveView("forecast")}><BarChart3 size={14}/> 예상 결과</button>
        </div>}
          {activeView !== "minimum" && activeView !== "forecast" && activeRows.length > 0 && <div className="kdn-view-switch kdn-rs-looks no-minimum-print" role="group" aria-label="결과 보기 방식">
            {resultModes.map(([key, label, Icon]) => (
              <button key={key} type="button" data-kdn-bare aria-pressed={resultLook === key}
                className={resultLook === key ? "is-on" : ""} onClick={() => showResult(key)}>
                <Icon size={15} aria-hidden="true" />{label}
                {key === "ties" && deskResults && tieGroupCount > 0 && <em className="tg-tab-count" title={`동점 ${tieGroupCount}그룹의 순서를 정할 수 있습니다`}>{tieGroupCount}</em>}
              </button>
            ))}
          </div>}
        </div> : <div style={ui.resultTabs}>
          {sortedWritten.map(item => <button key={item.id} type="button" onClick={() => setActiveView(item.id)} style={{ ...ui.resultTab, ...(activeView === item.id ? ui.resultTabActive : {}) }}>{item.title}</button>)}
          <button type="button" onClick={() => setActiveView("combined")} style={{ ...ui.resultTab, ...(activeView === "combined" ? ui.resultTabActive : {}) }}>학기말 성적</button>
          {!noMinimumTab && <button type="button" onClick={() => setActiveView("minimum")} style={{ ...ui.resultTab, ...ui.minimumResultTab, ...(activeView === "minimum" ? ui.resultTabActive : {}) }}><ShieldCheck size={14}/> 최성보</button>}
          <button type="button" onClick={() => setActiveView("forecast")} style={{ ...ui.resultTab, ...(activeView === "forecast" ? ui.resultTabActive : {}) }}><BarChart3 size={14}/> 예상 결과</button>
        </div>}
        {deskResults ? (issueNotice || showTieEditor) && <div className="tg-checkbar no-print no-minimum-print">
          {issueNotice}
          {showTieEditor && renderTieEditor()}
        </div> : (!newUi || calcStep === 3) && issueNotice}
        {activeView === "forecast" ? <GradeForecast printRef={forecastPrintRef} rows={combinedRows} written={sortedWritten} areas={uploadedAreas} plannedWritten={plannedWritten} plannedPerformance={plannedPerformance} settings={settings} weightTotal={weightTotal} /> : !activeRows.length ? <div style={ui.emptyState}><FileSpreadsheet size={30} /><b>분석할 파일을 업로드해주세요.</b><span>지필평가 파일부터 올리면 전 학급 학생 구조가 자동으로 만들어집니다.</span></div> : <>
          {!newUi && activeView === "combined" && Math.abs(weightTotal.total - 100) > 1e-9 && <div style={ui.warningBanner}><AlertTriangle size={16} /><span>반영비율 합계가 {weightTotal.total}%입니다. 100%로 맞추기 전 결과는 검토용입니다.</span></div>}
          {!newUi && activeView === "combined" && (plannedWritten.length > 0 || plannedPerformance.length > 0) && <div style={ui.warningBanner}><AlertTriangle size={16}/><span>{[...plannedWritten.map(item=>item.title),...plannedPerformance.map(item=>item.name)].filter(Boolean).join(", ")} 성적 파일이 아직 등록되지 않았습니다. 예정 반영비율은 최성보 계산과 사전 점검에 먼저 적용됩니다.</span></div>}
          {newUi && activeView !== "minimum" ? (activeView !== "combined" && resultLook === "dashboard" ? null :
            <ResultSummaryCard {...resultSummary} compact={studentDetail} notes={summaryNotes}
              notesOnly={detailOverview || resultLook === "ties" || resultLook === "dashboard" || (lightNew && ["chart", "classes", "lookup"].includes(resultLook))} />)
          : newUi && activeView === "minimum" ? <section className="kdg-sum is-min" aria-label="최성보 요약"><div className="kdg-sum-tiles" style={{ "--n": 4 }}>
              <div className="kdg-tile is-risk"><span className="k">주의</span><b className="v">{minimumSummary.risk}<small>명</small></b></div>
              <div className="kdg-tile is-fail"><span className="k">미도달</span><b className="v">{minimumSummary.fail}<small>명</small></b></div>
              <div className="kdg-tile"><span className="k">확인 필요</span><b className="v">{minimumSummary.check}<small>명</small></b></div>
              <div className="kdg-tile"><span className="k">조회 학생</span><b className="v">{activeRows.length}<small>명</small></b></div>
            </div></section>
          : <div style={ui.metricGrid}>
            {activeView === "minimum" ? <>
              <MetricCard label="조회 학생" value={`${activeRows.length}명`} caption={settings.courseType === "common" ? "공통과목 기준" : "선택과목 기준"} />
              <MetricCard label="주의 대상자" value={`${minimumSummary.risk}명`} caption="예방지도·다음 시험 점수 확인" danger={minimumSummary.risk > 0} />
              <MetricCard label="미도달" value={`${minimumSummary.fail}명`} caption="학업성취율 또는 출결 미도달" danger={minimumSummary.fail > 0} />
              <MetricCard label="확인 필요" value={`${minimumSummary.check}명`} caption="출결·미입력 자료 확인" />
            </> : <>
              <MetricCard label="산출 학생" value={`${activeStats.count}명`} caption={`학기말 대상 ${eligibleActiveRows.length}명${activeRows.length>eligibleActiveRows.length?` · 자퇴·전출 ${activeRows.length-eligibleActiveRows.length}명 제외`:""}`} />
              <MetricCard label="평균" value={formatScore(activeStats.average, 1)} caption="소수 첫째 자리" />
              <MetricCard label="최고점" value={formatScore(activeStats.max, 2)} caption="정상 산출 학생" />
              <MetricCard label="최저점" value={formatScore(activeStats.min, 2)} caption="정상 산출 학생" />
              {activeView === "combined" && <MetricCard label="미산출" value={`${eligibleActiveRows.filter(row => !row.complete).length}명`} caption="공란·결시 확인 필요" danger={eligibleActiveRows.some(row => !row.complete)} />}
            </>}
          </div>}
          {newUi && activeView !== "minimum" && resultLook === "ties" && <GradeTieReview studentLinks={studentLinks} onBack={() => setResultLook("dashboard")}
            key={workspaceId + activeView} rows={completeActiveRows} cutoffs={gradeDistribution} combined={activeView === "combined"}
            onPriority={!readOnlyWorkspace && hasTieEditor ? revealPriority : undefined} />}
          {newUi && activeView !== "minimum" && resultLook === "chart" && <ResultDistribution onGrade={grade => openResultList({ grade })} rows={eligibleActiveRows} scoreOf={activeView === "combined" ? row => (row.complete ? row.convertedScore : null) : row => row.score}
            maxScore={activeView === "combined" ? 100 : (Number(selectedWritten?.maxScore) || 100)} cutoffs={gradeDistribution} stats={activeStats} combined={activeView === "combined"} total={completeActiveRows.length} />}
          {newUi && activeView !== "minimum" && resultLook === "classes" && <ResultClassCompare onClass={classNo => openResultList({ classNo })} rows={eligibleActiveRows} scoreOf={activeView === "combined" ? row => (row.complete ? row.convertedScore : null) : row => row.score}
            maxScore={activeView === "combined" ? 100 : (Number(selectedWritten?.maxScore) || 100)} gradeSystem={settings.gradeSystem} written={sortedWritten} combined={activeView === "combined"} title={activeView === "combined" ? "학기말 환산 점수" : `${selectedWritten?.title || "지필"} 점수`} />}
          {newUi && activeView !== "minimum" && resultLook === "lookup" && <ResultStudentLookup rows={eligibleActiveRows} scoreOf={activeView === "combined" ? row => (row.complete ? row.convertedScore : null) : row => row.score}
            maxScore={activeView === "combined" ? 100 : (Number(selectedWritten?.maxScore) || 100)} cutoffs={gradeDistribution} written={sortedWritten} areas={canonicalAreas} combined={activeView === "combined"} total={completeActiveRows.length} gradeSystem={settings.gradeSystem} onEdit={readOnlyWorkspace ? null : openStudentEditor} />}
          {activeView !== "minimum" && !newUi && <div style={ui.summaryGrid}>
            <div style={ui.summaryPanel}><div style={ui.summaryTitle}><BarChart3 size={16} /> {settings.gradeSystem}등급제 등급컷{newUi && <small className="kdn-cutcards-hint">막대 길이 = 실제 인원 · 기준 = 수강자 × 비율(반올림)</small>}</div>{newUi ? <GradeCutCards rows={gradeDistribution} total={completeActiveRows.length}/> : <GradeCutoffTable rows={gradeDistribution} total={completeActiveRows.length}/>}<p className="kdn-hide-new" style={ui.quotaNote}>누적 인원은 수강자수×등급 비율을 반올림하며, 경계에 동점자가 걸리면 해당 동점자 전체를 다음 등급으로 넘깁니다.</p></div>
            {activeView === "combined" && <div style={ui.summaryPanel}><div style={ui.summaryTitle}><PieChart size={16} /> 성취도 분포</div><AchievementDonut rows={achievementDistribution.items} total={completeActiveRows.length} mode={settings.achievementMode} settings={settings}/></div>}
          </div>}

          {activeView === "minimum" && <div style={ui.minimumControlPanel}>
            <div><span style={ui.courseTypeBadge}>{settings.courseType === "common" ? "공통과목" : "선택과목"}</span><b>{settings.courseType === "common" ? "출석률 2/3 + 학업성취율 40%" : "출석률 2/3 · 학업성취율 기준 미적용"}</b><small>과목 구분에 따라 최소성취수준 판정 기준을 자동 적용합니다.</small></div>
            {settings.courseType === "common" && <div style={ui.minimumInputRow}>
              <label><span>다음 시험명</span><input type="text" value={minimumSettings.nextExamLabel} disabled={readOnlyWorkspace} onChange={event => updateMinimumPlanning({ nextExamLabel: event.target.value })}/></label>
              <label><span>반영비율</span><div><input type="number" min="0" max="100" step="0.01" value={minimumSettings.nextExamWeight} disabled={readOnlyWorkspace} onChange={event => updateMinimumPlanning({ nextExamWeight: event.target.value })}/><b>%</b></div></label>
              <label><span>만점</span><div><input type="number" min="1" step="1" value={minimumSettings.nextExamMax} disabled={readOnlyWorkspace} onChange={event => updateMinimumPlanning({ nextExamMax: event.target.value })}/><b>점</b></div></label>
            </div>}
          </div>}

          <div ref={resultsRef} className={lightNew && dashSide ? "kgr tg-results" : dashSide ? `kgr${sideFolded ? " is-folded" : ""}` : "kgr-off"}><div className={dashSide ? "kgr-main" : "kgr-off"}>
          {lightNew && resultPanel}
          <div className="tg-score-sheet">
          {activeView !== "minimum" && activeView !== "forecast" && enrollmentChecks.length > 0 && <details className="kdn-enroll">
            <summary title="앞뒤 시험 파일에서 사라지거나 새로 나타난 학생이에요. 자퇴·전출은 이미 본 시험 결과를 유지하고 학기말부터 빠져요."><span><UserCheck size={15} aria-hidden="true" /> 학적 변동 확인</span><em><b>{enrollmentChecks.length}</b>명</em></summary>
            <div className="kdn-enroll-scroll"><table className="kdn-enroll-table"><thead><tr><th scope="col">반·번호</th><th scope="col">학번</th><th scope="col">이름</th><th scope="col">무슨 일</th><th scope="col">처리</th></tr></thead><tbody>
              {enrollmentChecks.map(item => <tr key={item.sid} className={`is-${item.kind}`}>
                <td>{item.classNumber || "-"}반 {item.number || "-"}번</td><td className="num">{item.sid}</td><td>{item.name || "-"}</td>
                <td>{item.kind === "left" ? <><span className="tag is-left">빠짐</span>{item.took}까지 응시 · {item.exam} 파일에 없음</> : <><span className="tag is-joined">새로 나타남</span>{item.took}부터 있음 · {item.exam} 점수 없음</>}</td>
                <td><div className="acts">{item.kind === "left" ? <>
                  <button type="button" disabled={readOnlyWorkspace} onClick={() => setEnrollment(item.sid, { enrollmentStatus: "withdrawn", excludeScope: "final" })}>자퇴</button>
                  <button type="button" disabled={readOnlyWorkspace} onClick={() => setEnrollment(item.sid, { enrollmentStatus: "transferred", excludeScope: "final" })}>전출</button>
                  <button type="button" className="is-ghost" disabled={readOnlyWorkspace} onClick={() => setEnrollment(item.sid, { enrollmentChecked: true })} title="재학 중(결시 등) — 목록에서 숨겨요">재학</button>
                </> : <>
                  <button type="button" className="is-main" disabled={readOnlyWorkspace} onClick={() => openStudentEditor(combinedRows.find(row => row.sid === item.sid) || { sid: item.sid })}>인정점 입력</button>
                  <button type="button" className="is-ghost" disabled={readOnlyWorkspace} onClick={() => setEnrollment(item.sid, { enrollmentChecked: true })} title="확인했어요 — 목록에서 숨겨요">확인</button>
                </>}</div></td>
              </tr>)}
            </tbody></table></div>
          </details>}
          {!deskResults && renderTieEditor()}

          {activeView === "combined" && weightSwapNote}
          {chartView && !deskResults && <div className="tg-chart-links">
            <span>통계는 전체 응시자 기준입니다.</span>
            <button type="button" data-kdn-bare onClick={() => openResultList()}>{lightNew ? "전체 성적표" : "전체 학생 목록"} <ChevronRight size={14}/></button>
            <button type="button" data-kdn-bare disabled={readOnlyWorkspace} onClick={() => openStudentEditor()}><Plus size={14}/> 학생 성적 입력·수정</button>
          </div>}
          {!chartView && !(newUi && activeView !== "minimum" && resultLook === "lookup") && <div className={studentDetail ? "tg-detail-tools no-minimum-print" : "tg-table-tools"}>
            {studentDetail && <div className="kdg-gtabs" role="group" aria-label="등급별로 보기" data-system={gradeDistribution.length}>
              <button type="button" data-kdn-bare aria-pressed={gradeFilter === "all"} onClick={() => setGradeFilter("all")}>전체<em>{detailCounts.all}</em></button>
              {gradeDistribution.map(item => <button key={item.grade} type="button" data-kdn-bare aria-pressed={gradeFilter === String(item.grade)}
                style={{ "--c": gradeColor(item.grade, gradeDistribution.length) }} onClick={() => setGradeFilter(String(item.grade))}>
                <i aria-hidden="true" />{item.grade}등급<em>{detailCounts[item.grade] || 0}</em>
              </button>)}
            </div>}
            <div className="teacher-result-toolbar no-minimum-print" style={ui.tableToolbar}>
              <div style={ui.searchBox}><span style={ui.searchIcon}><Search size={15}/></span><div style={ui.searchField}><small style={ui.searchLabel}>학생 검색</small><input className="teacher-grade-analyzer-search-input" value={search} onChange={event => setSearch(event.target.value)} aria-label="학번 또는 이름 검색" placeholder={studentDetail || (lightNew && dashSide) ? "학번·이름 검색" : "학번 또는 이름을 입력하세요"} /></div></div>
              <select aria-label="반 선택" value={classFilter} onChange={event => setClassFilter(event.target.value)} style={ui.select}><option value="all">전체 반</option>{classes.map(classNumber => <option key={classNumber} value={String(classNumber)}>{classNumber}반</option>)}</select>
              {activeView === "minimum" ? <select value={minimumFilter} onChange={event => setMinimumFilter(event.target.value)} style={ui.select}><option value="all">전체</option><option value="risk">주의 대상자</option><option value="fail">미도달</option><option value="check">확인 필요</option><option value="reached">도달</option></select> : !studentDetail && <select aria-label="등급 선택" value={gradeFilter} onChange={event => setGradeFilter(event.target.value)} style={ui.select}><option value="all">전체 등급</option>{Array.from({length:Number(settings.gradeSystem)},(_,index)=><option key={index+1} value={String(index+1)}>{index+1}등급</option>)}</select>}
              <select value={rowSort} onChange={event => setRowSort(event.target.value)} style={ui.select} aria-label="정렬"><option value="rank">{activeView === "minimum" ? "기본 순서" : "석차순"}</option><option value="sid">학번순</option><option value="class">반·번호순</option></select>
              <button type="button" className="student-score-edit-launch" disabled={readOnlyWorkspace} onClick={()=>openStudentEditor()}><Plus size={13}/> {studentDetail ? "성적 입력" : <span><span className="tg-edit-prefix">학생 </span>성적 입력·수정</span>}</button>
              {lightNew && dashSide && <strong className="tg-table-title"><SectionMark icon={Users}/>학생별 성적</strong>}
              {!studentDetail && <span style={newUi ? undefined : ui.resultCount} className="kgr-count" title="지금 표에 보이는 학생 수"><b>{filteredRows.length}</b>명</span>}
              {!studentDetail && newUi && activeView !== "minimum" && gradeFilter !== "all" && <button type="button" data-kdn-bare className="kgr-fchip" onClick={() => setGradeFilter("all")} aria-label={`${gradeFilter}등급만 보기 해제`}><Filter size={13} aria-hidden="true" />{gradeFilter}등급만 보는 중<X size={14} aria-hidden="true" /></button>}
            </div>
          </div>}
          {newUi && hasResultFilter && activeRows.length > 0 && !filteredRows.length && !chartView && resultLook !== "lookup" &&
            <div className="tg-filter-empty no-print">조건에 맞는 학생이 없습니다.
              <button type="button" onClick={() => { setClassFilter("all"); setGradeFilter("all"); setMinimumFilter("all"); setSearch(""); }}>전체 {activeRows.length}명 보기</button>
            </div>}
          {studentDetail ? <ResultListDetail studentLinks={studentLinks} allRows={completeActiveRows} overview={detailOverview && <ResultSummaryCard compact {...resultSummary} />} onName={nameControls} initialSid={detailSid} onSelect={setDetailSid}
            onBack={sid => showResult("dashboard", sid)} rows={filteredRows} scoreOf={activeView === "combined" ? row => row.convertedScore : row => row.score}
            maxScore={activeView === "combined" ? 100 : (Number(selectedWritten?.maxScore) || 100)} written={sortedWritten} areas={canonicalAreas} combined={activeView === "combined"} total={completeActiveRows.length} cutoffs={gradeDistribution} onEdit={readOnlyWorkspace ? null : openStudentEditor} order={rowSort} />
          : (!newUi || (calcStep === 3 && !printingData)) && !chartView && !(newUi && activeView !== "minimum" && resultLook === "lookup") && <div className="tg-table-scroll" style={ui.tableScroll}>
            {activeView === "combined" ? <CombinedTable workspaceLayout={lightNew} rangeWarnings={rangeWarnings} onName={nameControls} onDetail={openDetail} rows={filteredRows} written={sortedWritten} areas={canonicalAreas} onEdit={readOnlyWorkspace?null:openStudentEditor} compact={dashSide && !sideFolded && !lightNew} /> : activeView === "minimum" ? <MinimumTable onName={nameControls} rows={filteredRows} settings={settings} minimumSettings={minimumSettings} onEdit={readOnlyWorkspace?null:openStudentEditor} /> : <WrittenTable rangeWarnings={rangeWarnings} onName={nameControls} onDetail={openDetail} rows={filteredRows} assessment={selectedWritten} comparison={newUi ? activeStats : null} onEdit={readOnlyWorkspace?null:openStudentEditor} />}
          </div>}
          </div>
          </div>{!lightNew && resultPanel}</div>
        </>}
        {newUi && !deskResults && <div className="kdn-step-next"><button type="button" className="kdn-step-prev" onClick={() => setCalcStep(2)}>‹ 이전</button><span style={{flex:1}} /></div>}
      </section>
      </div>
      </div>

      {panelMode==="data" && <section className="teacher-grade-data-management" style={ui.section}>
        <div style={ui.sectionHeader}><div><span style={ui.stepBadge}><Database size={13}/></span><strong style={ui.sectionTitle}>{WORK_YEAR}학년도 {grade}학년 성적 데이터 관리</strong></div><div style={{display:"flex",gap:6,flexWrap:"wrap"}}><button type="button" style={ui.dangerOutlineButton} onClick={clearCurrentGradeLocalData} disabled={!Object.keys(localWorkspaces||{}).length}><Trash2 size={14}/> 개인 임시본 전체 초기화</button>{accessRole==="admin"&&<button type="button" style={ui.dangerOutlineButton} onClick={clearCurrentGradeSharedData} disabled={!sharedWorkspaces.length}><Trash2 size={14}/> 학교 공동본 전체 초기화</button>}</div></div>
        <div style={ui.dataFilterBar}><label>과목<select value={dataSubjectFilter} onChange={event=>setDataSubjectFilter(event.target.value)}><option value="all">전체 과목</option>{dataSubjects.map(subject=><option key={subject} value={subject}>{subject}</option>)}</select></label><label>학급<select value={dataClassFilter} onChange={event=>setDataClassFilter(event.target.value)}><option value="all">전체 학급</option>{dataClasses.map(value=><option key={value} value={String(value)}>{value}반</option>)}</select></label><span style={ui.dataFilterCount}>{filteredManagedWorkspaces.length}개 저장본</span></div>
        {filteredManagedWorkspaces.length > 0 && <div className="kdm-wrap"><table className="kdm-t">
          <thead><tr><th>구분</th><th>과목</th><th>학년도·학기</th><th>학년</th><th>학급</th><th>학생</th><th>지필</th><th>수행</th><th>마지막 저장</th><th>지우기</th></tr></thead>
          <tbody>{filteredManagedWorkspaces.map(item=><tr key={`${item.source}-${item.id}`} className={item.source==="shared"?"is-shared":"is-local"}>
            <td><span className={`kdm-src ${item.source==="shared"?"is-shared":"is-local"}`}>{item.sourceLabel}</span></td>
            <td className="sub"><b title={item.subject||"과목 미상"}>{item.subject||"과목 미상"}</b></td>
            <td className="num">{item.year||"-"}·{item.semester||"-"}학기</td>
            <td className="num">{item.grade||grade}학년</td>
            <td className="cls" title={(item.classNumbers||[]).length?`${item.classNumbers.join(", ")}반`:"학급 미확인"}>{(item.classNumbers||[]).length?`${item.classNumbers.join(", ")}반`:<span className="none">미확인</span>}</td>
            <td className="num">{item.studentCount||0}<small>명</small></td>
            <td className="num is-w">{(item.written||[]).length}<small>개</small></td>
            <td className="num is-p">{(item.performance||[]).length}<small>개</small></td>
            <td className="num dt">{item.updatedAt?new Date(item.updatedAt).toLocaleString("ko-KR",{month:"numeric",day:"numeric",hour:"2-digit",minute:"2-digit"}):"-"}</td>
            <td><button type="button" className="kdm-del" title="삭제" aria-label={`${item.subject||"과목 미상"} ${item.sourceLabel} 삭제`} disabled={item.source==="shared"&&!canDeleteSubject(item.subject)} onClick={()=>item.source==="shared"?deleteSharedWorkspace(item):deleteLocalWorkspaceById(item)}><Trash2 size={15}/></button></td>
          </tr>)}</tbody>
        </table></div>}
        {!filteredManagedWorkspaces.length&&<div style={ui.emptyState}><Database size={30}/><b>조건에 맞는 저장 자료가 없습니다.</b><span>성적 산출 화면에서 개인 임시 저장 또는 학교 공동 저장을 진행해주세요.</span></div>}
      </section>}
      {printOpen && <GradePrintDialog open onClose={() => setPrintOpen(false)} onPrint={printResult}
        combined={activeView === "combined"} total={eligibleActiveRows.length}
        filtered={search === deferredSearch ? filteredRows.filter(row => !row.excluded).length : 0} />}
      {nameEntry && nameEntry.id === workspaceId && canName && <GradeNameEntry subject={context?.subject}
        initialId={nameEntry.sid} ids={unnamedIds} onApply={applyName} onClose={() => setNameEntry(null)}/>}
      {studentEditor && <div className="student-score-editor-overlay" role="dialog" aria-modal="true" aria-label="학생 성적 입력·수정" onMouseDown={event=>{ if(event.target===event.currentTarget) setStudentEditor(null); }}>
        <div className="student-score-editor kse">
          <div className="kse-head">
            <div className="kse-av" aria-hidden="true">{(studentEditor.name||"").replace(/[^가-힣A-Za-z]/g,"").slice(0,1)||"?"}</div>
            <div className="kse-title"><b>{studentEditor.name || (studentEditor.lockedSid ? "이름 미연결" : "새 학생")}{(studentEditor.classNumber||studentEditor.number)&&<small>{studentEditor.classNumber||"-"}반 {studentEditor.number||"-"}번</small>}</b><span title="수기 입력값은 업로드 원본보다 우선 적용돼요">학생 성적 입력·수정</span></div>
            <button type="button" data-kdn-bare className="kse-x" onClick={()=>setStudentEditor(null)} aria-label="닫기"><X size={18}/></button>
          </div>
          <div className="kse-body">
            <div className="kse-sec is-i"><h3>기본 정보</h3>
              <div className="kse-id">
                <label><span>학번</span><input className="num" inputMode="numeric" autoComplete="off" autoFocus={!studentEditor.lockedSid} readOnly={!!studentEditor.lockedSid} list={studentEditor.lockedSid ? undefined : "teacher-grade-roster-sids"} value={studentEditor.sid} onChange={event=>hydrateStudentEditor(event.target.value)} placeholder="5자리 학번"/></label>
                <datalist id="teacher-grade-roster-sids">{Object.entries(rosterNames).map(([sid,info])=><option key={sid} value={sid}>{info?.name||""}</option>)}</datalist>
                <label><span>성명</span><input value={studentEditor.name} onChange={event=>setStudentEditor(current=>({...current,name:event.target.value}))}/></label>
                <label><span>반</span><input className="num" type="number" min="1" value={studentEditor.classNumber} onChange={event=>setStudentEditor(current=>({...current,classNumber:event.target.value}))}/></label>
                <label><span>번호</span><input className="num" type="number" min="1" value={studentEditor.number} onChange={event=>setStudentEditor(current=>({...current,number:event.target.value}))}/></label>
              </div>
              {rosterNames[studentEditor.sid]?.nameFrom && studentEditor.name === rosterNames[studentEditor.sid].name ?
                <p className="kse-id-hint">{rosterNames[studentEditor.sid].nameFrom}에서 입력한 이름을 표시합니다. 원본 명단은 그대로입니다.</p> :
                !studentEditor.lockedSid && <p className="kse-id-hint">학번 다섯 자리를 입력하면 해당 학생의 학적과 점수를 불러옵니다.</p>}
              <div className="kse-status">
                <div className="kse-field"><span className="kse-lab">학적 상태</span>
                  <div className="kse-seg" role="radiogroup" aria-label="학적 상태">{[["active","재학"],["withdrawn","자퇴"],["transferred","전출"]].map(([value,label])=><button key={value} type="button" data-kdn-bare role="radio" aria-checked={studentEditor.enrollmentStatus===value} className={studentEditor.enrollmentStatus===value?`is-on is-${value}`:""} onClick={()=>setStudentEditor(current=>({...current,enrollmentStatus:value}))}>{label}</button>)}</div></div>
                {studentEditor.enrollmentStatus!=="active"&&<div className="kse-field"><span className="kse-lab">제외 범위</span>
                  <div className="kse-seg" role="radiogroup" aria-label="제외 범위">{[["final","본 시험 유지","이미 본 시험의 석차·등급에는 남고 학기말부터 빠져요"],["all","모든 시험에서 제외","모든 시험 석차·등급과 학기말에서 빠져요"]].map(([value,label,tip])=><button key={value} type="button" data-kdn-bare role="radio" title={tip} aria-checked={(studentEditor.excludeScope||"final")===value} className={(studentEditor.excludeScope||"final")===value?"is-on":""} onClick={()=>setStudentEditor(current=>({...current,excludeScope:value}))}>{label}</button>)}</div></div>}
              </div>
              {studentEditor.enrollmentStatus!=="active"&&<p className="kse-warn"><AlertTriangle size={14} aria-hidden="true"/>학기말 수강자수·등급·성취도 산출 인원에서 빠져요. 결과표에는 회색으로 남아요.</p>}
            </div>
            <div className="kse-sec is-w"><h3>지필평가</h3><div className="kse-cards">{sortedWritten.map(item=>{
              const recognized=Boolean(studentEditor.recognized?.[item.id]);
              // 인정점 계산 도우미: 같은 학생의 다른 정기시험 득점률 × 인정 비율(%) × 이 시험 만점.
              const others=sortedWritten.filter(other=>other.id!==item.id&&asNumber(studentEditor.writtenScores?.[other.id])!=null&&!studentEditor.recognized?.[other.id]);
              const otherRate=others.length?others.reduce((sum,other)=>sum+asNumber(studentEditor.writtenScores[other.id])/(other.maxScore||100),0)/others.length:null;
              const suggested=otherRate==null?null:Math.round(otherRate*(asNumber(studentEditor.recognizedRate)??100)/100*(item.maxScore||100)*10)/10;
              const empty=studentEditor.writtenScores?.[item.id]===""||studentEditor.writtenScores?.[item.id]==null;
              return <div key={item.id} className={`kse-card${recognized?" is-recog":""}${empty?" is-empty":""}`}>
                <label><span>{item.title}</span><div className="kse-inp"><input className="num" type="number" min="0" max={item.maxScore||100} step="0.1" autoFocus={studentEditor.recognitionExam === item.id} value={studentEditor.writtenScores?.[item.id]??""} placeholder="점수" onChange={event=>setStudentEditor(current=>({...current,writtenScores:{...(current.writtenScores||{}),[item.id]:event.target.value}}))}/><em>/ {item.maxScore||100}</em></div></label>
                <label className="kse-recog" title="결시·전입 등으로 이 시험 점수를 인정점으로 넣을 때 켜요"><input type="checkbox" checked={recognized} onChange={event=>setStudentEditor(current=>({...current,recognized:{...(current.recognized||{}),[item.id]:event.target.checked}}))}/>인정점</label>
                {recognized&&<div className="kse-helper"><span title="같은 학생의 다른 정기시험 득점률에 인정 비율을 곱해요">득점률 ×</span><input className="num" type="number" min="0" max="100" step="1" value={studentEditor.recognizedRate??100} onChange={event=>setStudentEditor(current=>({...current,recognizedRate:event.target.value}))} aria-label="인정 비율" title="학교 학업성적관리규정의 인정 비율"/><span>%</span><button type="button" disabled={suggested==null} title={suggested==null?"점수가 있는 다른 정기시험이 없어요":`${suggested}점으로 채우기`} onClick={()=>setStudentEditor(current=>({...current,writtenScores:{...(current.writtenScores||{}),[item.id]:String(suggested)}}))}>{suggested==null?"계산 불가":`${suggested}점 채우기`}</button></div>}
              </div>;})}</div>{!sortedWritten.length&&<p className="kse-none">등록된 지필평가가 없어요.</p>}</div>
            <div className="kse-sec is-p"><h3>수행평가</h3><div className="kse-cards">{canonicalAreas.map(area=>{ const empty=studentEditor.areaScores?.[area.id]===""||studentEditor.areaScores?.[area.id]==null; return <div key={area.id} className={`kse-card${empty?" is-empty":""}`}><label><span>{area.name}</span><div className="kse-inp"><input className="num" type="number" min="0" max={area.maxScore||100} step="0.1" value={studentEditor.areaScores?.[area.id]??""} placeholder="점수" onChange={event=>setStudentEditor(current=>({...current,areaScores:{...(current.areaScores||{}),[area.id]:event.target.value}}))}/><em>/ {area.maxScore||100}</em></div></label></div>; })}</div>{!canonicalAreas.length&&<p className="kse-none">등록된 수행평가 영역이 없어요.</p>}</div>
          </div>
          {!!scorePreview.length && <div className="tg-score-preview" role="status">
            <strong>적용 전 미리보기</strong>
            {scorePreview.map(({id,title,before,after,room,oldMean,newMean}) => {
              const place = row => row.rank ? (row.tieCount > 1 ? "공동 " : "") + row.rank + "위" : "–";
              return <div key={id}><b>{title}</b>
                <span>점수 {tableScore(before.score,1)} → {tableScore(after.score,1)}</span>
                <span>석차 {place(before)} → {place(after)}</span>
                <span>{room}반 평균 {tableScore(oldMean,2)} → {tableScore(newMean,2)}</span>
              </div>;
            })}
          </div>}
          {scoreIssue && <div className="tg-score-issue" role="alert">{studentEditor.sid} {studentEditor.name} · {scoreIssue}</div>}
          <div className="kse-foot">{studentEditor.originalSid&&studentOverrides?.[studentEditor.originalSid]&&<button type="button" className="kse-reset" onClick={()=>clearStudentOverride(studentEditor.originalSid)}><RotateCcw size={14} aria-hidden="true"/>수기값 삭제</button>}<span/><button type="button" className="kse-cancel" onClick={()=>setStudentEditor(null)}>취소</button><button type="button" className="kse-save" disabled={!!scoreIssue} onClick={saveStudentEditor}><Check size={15} aria-hidden="true"/>저장</button></div>
        </div>
      </div>}
    </div>
  );
}

// 새 UI 등급컷 카드: 등급마다 컷 점수를 크게, 실제 인원 막대와 기준 인원 눈금을 함께 보여줍니다.
const CUT_CARD_COLORS = ["#e2531a", "#f08a4b", "#f6b26b", "#94a3b8", "#64748b", "#475569", "#334155", "#1e293b", "#0f172a"];
// ── 예상 결과: 아직 없는 점수(예정 시험·미입력)를 가상 점수로 채워 성취도·등급컷을 미리 봐요. 저장하지 않아요. ──
function forecastRng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function forecastNormal(rand) { const u = Math.max(1e-9, rand()), v = rand(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }
function GradeForecast({ printRef, preview = false, rows = [], written = [], areas = [], plannedWritten = [], plannedPerformance = [], settings = {}, weightTotal = {} }) {
  const lightNew = getUiMode() === "light-new";
  const items = [
    ...written.map(item => ({ key: `w:${item.id}`, id: item.id, kind: "w", title: item.title, max: Number(item.maxScore) || 100, weight: asNumber(item.weight) || 0 })),
    ...areas.map(area => ({ key: `p:${area.id}`, id: area.id, kind: "p", title: area.name, max: Number(area.maxScore) || 100, weight: asNumber(area.weight) || 0 })),
    ...plannedWritten.map(item => ({ key: `pw:${item.id}`, kind: "pw", title: `${item.title || "정기시험"} (예정)`, max: Number(item.maxScore) || 100, weight: asNumber(item.weight) || 0 })),
    ...plannedPerformance.map(area => ({ key: `pp:${area.id}`, kind: "pp", title: `${area.name || "수행평가"} (예정)`, max: Number(area.maxScore) || 100, weight: asNumber(area.weight) || 0 })),
  ].filter(item => item.weight > 0);
  const real = rows.filter(row => !row.excluded);
  const [fakeN, setFakeN] = useState(150);
  const [seed, setSeed] = useState(1);
  const [overwrite, setOverwrite] = useState(false); // 이미 있는 점수도 가상 점수로
  const [cfg, setCfg] = useState({}); // { 항목: { mode: "keep"|"rand", adj, mean, sd } }
  const conf = key => ({ mode: real.length ? "keep" : "rand", adj: 0, mean: 70, sd: 15, ...(cfg[key] || {}) });
  const setConf = (key, patch) => setCfg(v => ({ ...v, [key]: { ...conf(key), ...patch } }));
  const scoreOf = (row, item) => (row.fake ? null : item.kind === "w" ? row.writtenScores?.[item.id] : item.kind === "p" ? row.areaScores?.[item.id] : null);
  const result = useMemo(() => {
    const rand = forecastRng(seed * 7919 + 17);
    const base = rows.length ? real.map(row => ({ ...row })) : Array.from({ length: Math.max(1, Math.min(600, Number(fakeN) || 0)) }, (_, i) => ({ sid: `가상${i + 1}`, name: `가상 학생 ${i + 1}`, fake: true, progressRate: null }));
    // 학생 실력 순서: 지금까지 비율(없으면 무작위)
    const skill = base.map(row => (Number.isFinite(row.progressRate) ? row.progressRate : null));
    const out = base.map(() => ({ total: 0, filled: 0 }));
    items.forEach(item => {
      const c = conf(item.key);
      const need = base.map((row, i) => { const v = asNumber(scoreOf(row, item)); return overwrite || v == null ? i : -1; }).filter(i => i >= 0);
      const pct = new Map();
      if (c.mode === "keep") need.forEach(i => { const own = skill[i] ?? (Number(c.mean) || 70); pct.set(i, own + (Number(c.adj) || 0)); });
      else {
        // 평균·표준편차로 점수를 뽑고, 지금까지 성적 순서대로 나눠 줘요(성적이 없으면 무작위)
        const draws = need.map(() => (Number(c.mean) || 0) + (Number(c.sd) || 0) * forecastNormal(rand)).sort((a, b) => b - a);
        const order = [...need].sort((a, b) => (skill[b] ?? -1 + rand()) - (skill[a] ?? -1 + rand()) || rand() - 0.5);
        order.forEach((i, k) => pct.set(i, draws[k]));
      }
      base.forEach((row, i) => {
        const v = asNumber(scoreOf(row, item));
        let p;
        if (pct.has(i)) { p = Math.max(0, Math.min(100, pct.get(i))); out[i].filled += 1; } else p = (v / item.max) * 100;
        out[i].total += (p / 100) * item.weight;
      });
    });
    const list = base.map((row, i) => ({ ...row, fTotal: roundTo(out[i].total, 2), fFilled: out[i].filled }));
    const ranked = rankAndGrade(list, { vectorOf: row => [row.fTotal], isEligible: () => true, system: settings.gradeSystem });
    ranked.forEach(row => { row.fAch = achievementFromScore(settings.achievementMode === "fixed" ? Math.round(row.fTotal) : row.fTotal, settings.courseType, settings.achievementMode, settings.manualCuts || {}); });
    return ranked;
  }, [rows, items.map(item => `${item.key}:${item.weight}:${item.max}`).join(","), cfg, seed, fakeN, overwrite, settings.gradeSystem, settings.achievementMode, settings.courseType, settings.manualCuts]); // eslint-disable-line react-hooks/exhaustive-deps
  const total = result.length;
  const cum = gradeQuotaCumulative(total, settings.gradeSystem);
  const cutRows = cum.map((limit, index) => { const g = index + 1; const these = result.filter(row => row.grade === g); return { grade: g, count: these.length, target: Math.max(0, limit - (index ? cum[index - 1] : 0)), min: these.length ? Math.min(...these.map(row => row.fTotal)) : null }; });
  const labels = settings.courseType === "common" ? ["A", "B", "C", "D", "E", "미도달"] : ["A", "B", "C", "D", "E"];
  const achRows = labels.map(label => ({ label, count: result.filter(row => row.fAch === label).length }));
  const filledN = items.reduce((sum, item) => sum + result.filter(row => overwrite || asNumber(scoreOf(row, item)) == null).length, 0);
  const avg = total ? roundTo(result.reduce((sum, row) => sum + row.fTotal, 0) / total, 1) : null;
  const now = !lightNew || filledN ? real.map(row => asNumber(row.progressRate)).filter(Number.isFinite) : [];
  const achSrc = settings.achievementMode === "manual" ? (settings.manualCuts || {}) : (settings.courseType === "elective" ? FIXED_ELECTIVE_CUTS : FIXED_COMMON_CUTS);
  const achCut = { A: asNumber(achSrc.ab), B: asNumber(achSrc.bc), C: asNumber(achSrc.cd), D: asNumber(achSrc.de), E: settings.courseType === "common" ? asNumber(achSrc.ei) : null };
  const achRange = label => (label === "미도달" ? (achCut.E != null ? `${formatScore(achCut.E, 1)} 미만` : "") : achCut[label] != null ? `${formatScore(achCut[label], 1)}↑` : label === "E" && achCut.D != null ? `${formatScore(achCut.D, 1)} 미만` : "");
  const studentList = useRef(null);
  React.useImperativeHandle(printRef, () => subject => {
    if (!items.length || !total) return null;
    const assumptions = items.map(item => {
      const c = conf(item.key);
      const fill = result.filter(row => overwrite || asNumber(scoreOf(row, item)) == null).length;
      const how = c.mode === "keep" ? `지금 비율 ${Number(c.adj) >= 0 ? "+" : ""}${Number(c.adj) || 0}점` :
        `평균 ${c.mean}점 · 표준편차 ${c.sd}`;
      return { ...item, note: fill ? `${fill}명 · ${how}` : "실제 점수 사용" };
    });
    return buildForecastPrintHtml({ subject, rows: result, assumptions, weight: weightTotal.total, fake: !real.length,
      filled: filledN, cutoffs: cutRows, achievement: achRows.map(a => ({ ...a, range: achRange(a.label) })),
      system: settings.gradeSystem, showStudents: studentList.current?.open });
  });
  if (rows.length && !real.length) return <p role="status">모든 학생이 학적 변동으로 제외되어 예상 성적을 산출할 수 없습니다.</p>;
  return <div className="kdn-fc kdn-fc2" data-preview={preview || undefined}><style>{FORECAST_CSS}</style>
    {Math.abs((weightTotal.total || 0) - 100) > 1e-9 && <p className="kdn-fc-warn">반영비율 합계가 {weightTotal.total}%예요. 2단계에서 예정 시험·수행 영역까지 넣어 100%로 맞추면 더 정확해요.</p>}
    {!items.length ? <p className="kdn-fc-warn">반영비율이 있는 시험·수행 영역이 없어요. 2단계에서 정기시험·수행평가 영역(예정 포함)과 비율을 넣어 주세요.</p> : <div className="fc-grid">
      {!preview && <section className="fc-card fc-as" aria-label="가정">
        <header><h3><SectionMark icon={PencilLine} tone="orange"/>평가별 점수 가정</h3></header>
        {items.map(item => { const c = conf(item.key); const n = result.filter(row => overwrite || asNumber(scoreOf(row, item)) == null).length; const kind = item.kind === "w" || item.kind === "pw" ? "w" : "p";
          return <div key={item.key} className={`fc-item is-${kind}`}>
            <div className="t"><b>{item.title}</b><em>{item.weight}% · 만점 {item.max}</em></div>
            {n ? <>
              <div className="m"><span className="fc-seg" role="group" aria-label={`${item.title} 채우는 방법`}>{real.length > 0 && <button type="button" data-kdn-bare aria-pressed={c.mode === "keep"} onClick={() => setConf(item.key, { mode: "keep" })}>지금 비율대로</button>}<button type="button" data-kdn-bare aria-pressed={c.mode === "rand"} onClick={() => setConf(item.key, { mode: "rand" })}>평균·편차</button></span><small title="가상 점수를 넣을 학생">{n}명</small></div>
              {c.mode === "keep" ? <label className="r"><input type="range" min="-30" max="30" step="1" value={c.adj} style={{ "--v": `${((Number(c.adj) || 0) + 30) / 60 * 100}%` }} onChange={e => setConf(item.key, { adj: e.target.value })} aria-label={`${item.title} 점수 더하거나 빼기(100점 기준)`} /><b className={Number(c.adj) > 0 ? "up" : Number(c.adj) < 0 ? "dn" : ""}>{Number(c.adj) > 0 ? "+" : ""}{Number(c.adj) || 0}점</b></label>
                : <div className="r2"><label>평균 <input type="number" value={c.mean} onChange={e => setConf(item.key, { mean: e.target.value })} />점</label><label>표준편차 <input type="number" value={c.sd} onChange={e => setConf(item.key, { sd: e.target.value })} /></label></div>}
            </> : <small className="ok">실제 점수 사용</small>}
          </div>; })}
        <footer>
          {!real.length && <label>가상 학생 수 <input type="number" min="1" max="600" value={fakeN} onChange={e => setFakeN(e.target.value)} /></label>}
          {real.length > 0 && <button type="button" data-kdn-bare role="switch" aria-checked={overwrite} className="fc-sw" onClick={() => setOverwrite(v => !v)}><i aria-hidden="true" />기존 점수도 가상으로 계산<span aria-hidden="true">{overwrite ? "켬" : "끔"}</span></button>}
          <button type="button" data-kdn-bare onClick={() => setSeed(v => v + 1)}><RotateCcw size={13} /> 다시 뽑기</button>
          <button type="button" data-kdn-bare onClick={() => setCfg({})}>가정 초기화</button>
        </footer>
      </section>}
      <section className="fc-card fc-main" aria-label="예상 결과">
        <header><h3><SectionMark icon={BarChart3}/>예상 학기말 점수 분포</h3><span className="tg-forecast-stats">
          {total}명{!real.length && " (가상)"} · <b>평균 {formatScore(avg, 1)}점</b>
        </span></header>
        <ForecastDistribution preview={preview} rows={result} now={now} grades={cutRows}
          achievement={achRows.map(a => ({ ...a, range: achRange(a.label) }))}
          filled={filledN} excluded={Math.max(0, rows.length - total)}/>
      </section>
    </div>}
      {!preview && real.length > 0 && <details className="kdn-fc-list" ref={studentList}><summary>학생별 예상 보기</summary><table><thead><tr><th>반-번호</th><th>이름</th><th>지금까지 비율</th><th>예상 총점</th><th>예상 등급</th><th>예상 성취도</th></tr></thead><tbody>{[...result].sort((a, b) => (a.rank || 0) - (b.rank || 0)).map(row => <tr key={row.sid}><td>{row.classNumber}-{row.number}</td><td>{row.name}</td><td>{row.progressRate == null ? "-" : `${formatScore(row.progressRate, 1)}%`}</td><td><b>{formatScore(row.fTotal, 2)}</b></td><td>{row.grade}등급</td><td>{row.fAch}</td></tr>)}</tbody></table></details>}
  </div>;
}
const FORECAST_CSS = `.kdn-fc{display:grid;gap:12px}
.kdn-fc-note{display:flex;flex-wrap:wrap;gap:4px 10px;align-items:baseline;padding:10px 14px;border-radius:12px;background:color-mix(in srgb,#7c3aed 8%,var(--kdn-surface,#fff));border:1px solid color-mix(in srgb,#7c3aed 25%,transparent);font-size:13px;color:var(--kdn-ink-soft,#4b5563)}.kdn-fc-note b{color:#5b21b6;font-size:14px}
.kdn-fc-warn{margin:0;padding:8px 12px;border-radius:10px;background:color-mix(in srgb,#d97706 12%,transparent);color:#92400e;font-size:13px}
.kdn-fc-opts{display:flex;flex-wrap:wrap;gap:8px 14px;align-items:center;font-size:13px}.kdn-fc-opts input[type=number]{width:72px;margin-left:6px}.kdn-fc-opts .ck{display:inline-flex;gap:6px;align-items:center}
.kdn-fc-opts button{display:inline-flex;align-items:center;gap:5px;height:32px;padding:0 12px;border-radius:9px;border:1px solid var(--kdn-line,#d1d5db);background:var(--kdn-surface,#fff);color:var(--kdn-ink,#111827);font:inherit;font-size:13px;font-weight:800;cursor:pointer}
.kdn-fc-items{overflow:auto;border:1px solid var(--kdn-line,#e5e7eb);border-radius:12px}.kdn-fc-items table,.kdn-fc-list table{width:100%;border-collapse:collapse;font-size:13px}
.kdn-fc-items th,.kdn-fc-list th{background:var(--kdn-surface-2,#f3f4f6);text-align:left;padding:8px 10px;font-size:12.5px;white-space:nowrap}.kdn-fc-items td,.kdn-fc-list td{padding:8px 10px;border-top:1px solid var(--kdn-line,#eef0f3);vertical-align:middle}
.kdn-fc-items td small{display:block;color:var(--kdn-muted,#6b7280);font-size:11.5px}.kdn-fc-items tr.done td{color:var(--kdn-muted,#6b7280)}.kdn-fc-items .ok{color:#15803d;font-weight:700}
.kdn-fc-items .cfg{display:flex;flex-wrap:wrap;gap:6px 10px;align-items:center}.kdn-fc-items .cfg select{height:30px}.kdn-fc-items .cfg input{width:64px;margin:0 4px}
.kdn-fc-kpi{display:flex;flex-wrap:wrap;gap:6px 18px;font-size:13.5px;color:var(--kdn-ink-soft,#4b5563)}.kdn-fc-kpi b{font-size:16px;color:var(--kdn-ink,#111827)}
.kdn-fc-h{margin:6px 0 0;font-size:14px}
.kdn-fc-list{border:1px solid var(--kdn-line,#e5e7eb);border-radius:12px;padding:0 12px}.kdn-fc-list summary{padding:10px 0;cursor:pointer;font-weight:800;font-size:13.5px}.kdn-fc-list table{margin-bottom:12px}`;
// ── 결과 요약 카드(새 UI): 산출 진행 · 평균 · 최고 · 최저를 한 상자에, 빠진 파일·비율 경고도 상자 안 한 줄로 ──
function ResultSummaryCard({ compact = false, notesOnly = false, stacked = false, rows = [], nine = false, title, stats, eligible, excluded = 0, pending = 0, maxScore = 100, digits = 1, notes = [] }) {
  const done = eligible ? Math.round((stats.count / eligible) * 100) : 0;
  const avgPct = stats.count ? Math.max(0, Math.min(100, (Number(stats.average) / maxScore) * 100)) : 0;
  const tiles = [
    { k: "산출", v: stats.count, unit: "명", sub: `대상 ${eligible}명${excluded ? ` · 학적 변동 ${excluded}명 제외` : ""}`, bar: done, tone: done >= 100 ? "ok" : "go" },
    { k: "평균", v: stats.count ? formatScore(stats.average, 1) : "-", sub: "", bar: avgPct },
    { k: "최고", v: stats.count ? formatScore(stats.max, digits) : "-", sub: "", bar: stats.count ? Math.max(0, Math.min(100, (Number(stats.max) / maxScore) * 100)) : 0 },
    { k: "최저", v: stats.count ? formatScore(stats.min, digits) : "-", sub: "", bar: stats.count ? Math.max(0, Math.min(100, (Number(stats.min) / maxScore) * 100)) : 0 },
    ...(pending ? [{ k: "미산출", v: pending, unit: "명", sub: "", tone: "warn" }] : []),
  ];
  if (stacked) {
    // 지필 결과 옆 '점수 요약': 큰 평균 + 0~만점 막대 위 최저·평균·최고 점 + 산출 인원 한 줄(칸 나누기 없이 여유 있게)
    const at = v => `${Math.max(0, Math.min(100, (Number(v) / maxScore) * 100))}%`;
    const has = stats.count > 0;
    // 점수 분포(10칸): 막대 색은 그 칸에 가장 많은 등급의 색, 막대 위 숫자는 인원
    const dist = (() => {
      const vals = rows.map(row => Number(row.score)).filter(Number.isFinite).sort((x, y) => x - y);
      const n = vals.length;
      const median = n ? (n % 2 ? vals[(n - 1) / 2] : (vals[n / 2 - 1] + vals[n / 2]) / 2) : null;
      const mean = n ? vals.reduce((t, v) => t + v, 0) / n : 0;
      const sd = n ? Math.sqrt(vals.reduce((t, v) => t + (v - mean) ** 2, 0) / n) : null;
      const bins = Array.from({ length: 10 }, (_, k) => ({ k, n: 0, g: {} }));
      rows.forEach(row => { const v = Number(row.score); if (!Number.isFinite(v)) return; const k = Math.max(0, Math.min(9, Math.floor((v / maxScore) * 10))); bins[k].n += 1; const g = Number(row.grade); if (g) bins[k].g[g] = (bins[k].g[g] || 0) + 1; });
      bins.forEach(bin => { const top = Object.entries(bin.g).sort((x, y) => y[1] - x[1])[0]; bin.grade = top ? Number(top[0]) : 0; });
      return { median, sd, bins, max: Math.max(1, ...bins.map(bin => bin.n)) };
    })();
    const step = maxScore / 10;
    return <section className="kdg-card kdg-sum2" aria-label={`${title} 점수 요약`}>
      <header><h3>점수 요약</h3></header>
      <table className="kdg-sumt">
        <tbody>
          <tr className="lbl"><th scope="col" className="av">평균</th><th scope="col">중앙값</th><th scope="col">표준편차</th></tr>
          <tr><td className="av">{has ? formatScore(stats.average, 1) : "-"}</td><td>{has ? formatScore(dist.median, 1) : "-"}</td><td>{has ? formatScore(dist.sd, 1) : "-"}</td></tr>
          <tr className="lbl"><th scope="col">최저</th><th scope="col">최고</th><th scope="col">산출</th></tr>
          <tr><td>{has ? formatScore(stats.min, digits) : "-"}</td><td>{has ? formatScore(stats.max, digits) : "-"}</td><td title={`대상 ${eligible}명 중 ${stats.count}명 산출`}>{stats.count}<small>/{eligible}명</small></td></tr>
        </tbody>
      </table>
      {has && rows.length > 0 && <div className={`kdg-hist${nine ? " is-9" : ""}`} role="img" aria-label={`점수 분포: ${dist.bins.map(bin => `${formatScore(bin.k * step, 0)}점대 ${bin.n}명`).join(", ")}`}>
        {dist.bins.map(bin => <div key={bin.k} className={`b g${bin.grade || 0}`} title={`${formatScore(bin.k * step, 0)}~${formatScore((bin.k + 1) * step, 0)}점 · ${bin.n}명${bin.grade ? ` · 주로 ${bin.grade}등급` : ""}`}>
          <span className="c">{bin.n || ""}</span><i style={{ height: `${(bin.n / dist.max) * 100}%` }} /><small>{formatScore(bin.k * step, 0)}</small>
        </div>)}
        <span className={`avl${Number(stats.average) / maxScore > 0.7 ? " r" : ""}`} style={{ left: `${Math.max(0, Math.min(100, (Number(stats.average) / maxScore) * 100))}%` }} aria-hidden="true"><b>평균 {formatScore(stats.average, 1)}</b></span>
        <small className="end">{maxScore}</small>
      </div>}
    </section>;
  }
  if (notesOnly) return notes.length ? <ul className="kdg-sum-notes kgr-notes">{notes.map(n => <li key={n}><AlertTriangle size={14} aria-hidden="true" />{n}</li>)}</ul> : null;
  if (compact) return <section className="tg-detail-summary" aria-label={title + " 전체 요약"}>
    <dl>
      <div><dt>전체 산출</dt><dd>{stats.count}명{stats.count !== eligible && <small> / 대상 {eligible}명</small>}</dd></div>
      {excluded > 0 && <div><dt>학적 제외</dt><dd>{excluded}명</dd></div>}
      {tiles.slice(1).map(t => <div key={t.k} data-tone={t.tone}><dt>{t.k}</dt><dd>{t.v}{t.unit || (stats.count ? "점" : "")}</dd></div>)}
    </dl>
    {notes.length > 0 && <ul className="kdg-sum-notes">{notes.map(n => <li key={n}><AlertTriangle size={14} aria-hidden="true" />{n}</li>)}</ul>}
  </section>;
  return <section className={`kdg-sum${stacked ? " is-stack" : ""}`} aria-label={`${title} 요약`}>
    <div className="kdg-sum-tiles" style={{ "--n": tiles.length }}>
      {tiles.map(t => <div key={t.k} className={`kdg-tile${t.tone ? ` is-${t.tone}` : ""}`}>
        <span className="k">{t.k}</span>
        <b className="v">{t.v}{t.unit && <small>{t.unit}</small>}</b>
        {t.bar != null && <span className="meter" aria-hidden="true"><i style={{ width: `${t.bar}%` }} /></span>}
        {t.sub && <span className="s">{t.sub}</span>}
      </div>)}
    </div>
    {notes.length > 0 && <ul className="kdg-sum-notes">{notes.map(n => <li key={n}><AlertTriangle size={14} aria-hidden="true" />{n}</li>)}</ul>}
  </section>;
}
// 라이트(NEW)에서는 하나의 요약을 표 위에 둬요. 기존 모드의 곁 칸과 동일한 집계·등급 필터를 사용합니다.
function ResultSidePanel({ extended = false, pendingShown, onPending, gradeSystem, grades = [], total = 0, stats = {}, rows = [], combined = false, eligible = 0, achievements = null, achievementLabel = "", achievementWarn = "", maxScore = 100, gradeFilter = "all", onGrade, folded = false, onFold }) {
  const vals = rows.map(row => combined ? row.convertedScore : row.score).filter(Number.isFinite).sort((x, y) => x - y);
  const n = vals.length;
  const median = n ? (n % 2 ? vals[(n - 1) / 2] : (vals[n / 2 - 1] + vals[n / 2]) / 2) : null;
  const mean = n ? vals.reduce((t, v) => t + v, 0) / n : 0;
  const sd = n ? Math.sqrt(vals.reduce((t, v) => t + (v - mean) ** 2, 0) / n) : null;
  const has = stats.count > 0;
  const digits = combined ? 2 : 1;
  // 두 테마 모두 이미 반올림된 통계값 대신 원평균을 한 번만 반올림해 표시합니다.
  if (extended) return <ScoreOverview {...{ pendingShown, onPending, gradeSystem, grades, total, stats: { ...stats, average: mean }, rows, combined, eligible, achievements,
    achievementLabel, achievementWarn, maxScore, gradeFilter, onGrade, folded, onFold, median, sd }} />;
  const gMax = Math.max(1, ...grades.map(item => item.count || 0));
  // 접힘: 표 위 한 줄 띠로 등급컷만 남겨요(누르면 그 등급만 보기)
  if (folded) { const nine = grades.length > 5; return <aside className="kgr-side is-folded" aria-label="결과 요약(접힘)">
    {has && <dl className="kgr-band-stats" aria-label="점수 요약">
      <div className="av"><dt>평균</dt><dd>{formatScore(mean, digits)}</dd></div>
      <div><dt>최고</dt><dd>{formatScore(stats.max, digits)}</dd></div>
      <div><dt>최저</dt><dd>{formatScore(stats.min, digits)}</dd></div>
      <div><dt>산출</dt><dd>{stats.count || 0}<small>/{eligible}명</small></dd></div>
    </dl>}
    {n > 0 && (() => { const bins = Array.from({ length: 10 }, () => 0); vals.forEach(v => { bins[Math.max(0, Math.min(9, Math.floor((v / maxScore) * 10)))] += 1; }); const top = Math.max(1, ...bins);
      return <figure className="kgr-band-fig is-hist"><figcaption>점수 분포</figcaption><div className="kgr-band-hist" role="img" aria-label={`점수 분포: ${bins.map((c, k) => `${k * maxScore / 10}점대 ${c}명`).join(", ")}`}>{bins.map((c, k) => <i key={k} style={{ height: `${Math.max(c ? 8 : 2, (c / top) * 100)}%` }} title={`${formatScore(k * maxScore / 10, 0)}~${formatScore((k + 1) * maxScore / 10, 0)}점 · ${c}명`} />)}</div><div className="kgr-band-axis" aria-hidden="true"><span>0</span><span>{formatScore(maxScore / 2, 0)}</span><span>{formatScore(maxScore, 0)}</span></div></figure>; })()}
    {achievements?.total > 0 && <figure className="kgr-band-fig is-ach"><figcaption>성취도</figcaption>
      <div className="kgr-band-ach" aria-label="성취도 분포">{achievements.items.map((item, index) => {
        if (!item.count) return null;
        const share = item.count / achievements.total;
        const title = `성취도 ${item.label} · ${item.count}명 · ${item.percent}`;
        return <span key={item.label} className={`a${item.label === "미도달" ? "x" : index}`} style={{ flex: item.count }} title={title} aria-label={title}>
          {share >= .08 ? <>{item.label}<small>{item.count}</small></> : share >= .03 ? item.label : null}
        </span>;
      })}</div>
    </figure>}
    {achievementWarn && <div className="tg-cut-warn kgr-band-warn" role="alert"><CircleAlert size={14} aria-hidden="true" />{achievementWarn}</div>}
    <b className="kgr-strip-h">{gradeSystem}등급제 등급컷</b>
    {total ? <ol className="kgr-strip">{grades.map(item => <li key={item.grade}><button type="button" data-kdn-bare aria-pressed={gradeFilter === String(item.grade)} onClick={() => onGrade?.(gradeFilter === String(item.grade) ? "all" : String(item.grade))} title={`${item.grade}등급 · ${item.count}명 · 누르면 표를 이 등급만`}>
      <span className="gd" style={{ background: `var(--${nine ? "n" : "q"}${item.grade})`, color: nine ? `var(--qt-${item.grade >= 2 && item.grade <= 6 ? "l" : "d"})` : `var(--qt${item.grade})` }}>{item.grade}</span>
      <b>{item.min == null ? "-" : formatScore(item.min, 2)}</b><small>{item.count}명</small></button></li>)}</ol> : <span className="kgr-empty">아직 등급을 낼 학생이 없어요</span>}
    <button type="button" className="kgr-unfold" onClick={() => onFold?.(false)} aria-expanded="false" title="등급컷·성취도·분포 요약을 오른쪽에 펼쳐요"><PanelRightOpen size={15} />요약 펼치기</button>
  </aside>; }
  return <aside className="kgr-side" aria-label="결과 요약">
    <button type="button" className="kgr-fold" onClick={() => onFold?.(true)} aria-expanded="true" title="요약을 접고 표를 넓게"><PanelRightClose size={15} />접기</button>
    <section className="kgr-box tg-cutoffs">
      <h3>{gradeSystem}등급제 등급컷<span className="kgr-fhint" title="등급을 누르면 표에 그 등급 학생만 보여요. 한 번 더 누르면 전체"><Filter size={13} aria-hidden="true" />등급별 보기</span></h3>
      {total ? <ol className={`kgr-cuts${grades.length > 5 ? " is-9" : ""}`}>
        {grades.map((item, index) => { const diff = (item.count || 0) - (item.target || 0); const pct = total ? (item.count / total) * 100 : 0; const last = index === grades.length - 1;
          return <li key={item.grade} className={`g${Math.min(index, 8)}`}><button type="button" data-kdn-bare aria-pressed={gradeFilter === String(item.grade)} onClick={() => onGrade?.(gradeFilter === String(item.grade) ? "all" : String(item.grade))}
            title={`${item.grade}등급 · ${item.count}명(${pct.toFixed(1)}%) · 기준 ${item.target}명${diff ? ` (${diff > 0 ? "+" : ""}${diff})` : ""} · ${last ? "최저점" : "등급컷"} · 누르면 표를 이 등급만`}>
            <span className="gd">{item.grade}</span>
            <b className="cut">{item.min == null ? "-" : formatScore(item.min, 2)}</b>
            <span className="bar" aria-hidden="true"><i style={{ width: `${item.count ? Math.max(3, (item.count / gMax) * 100) : 0}%` }} /></span>
            <span className="cnt">{item.count}<small>명</small>{diff ? <em className={diff > 0 ? "over" : "under"}>{diff > 0 ? "+" : "−"}{Math.abs(diff)}</em> : null}</span>
          </button></li>; })}
      </ol> : <p className="kgr-empty">아직 등급을 낼 학생이 없어요</p>}
    </section>
    {achievements && <section className="kgr-box tg-achievements">
      <h3>성취도 <small>{achievementLabel}</small>{achievements.total > 0 && <small className="tg-ach-total">전체 {achievements.total}명</small>}</h3>
      {achievementWarn && <div className="tg-cut-warn" role="alert"><CircleAlert size={14} aria-hidden="true" />{achievementWarn}</div>}
      {achievements.total ? <ol className="kgr-ach">{achievements.items.map((item, index) => <li key={item.label} className={`a${item.label === "미도달" ? "x" : index}`}>
        <b>{item.label}</b><span className="bar" aria-hidden="true"><i style={{ width: item.percent }} /></span>
        <span className="cnt">{item.count}<small>명</small></span><b className="tg-ach-share">{item.percent}</b>
      </li>)}</ol> : <p className="kgr-empty">{total ? "성취도 기준을 입력해 주세요." : "산출된 성취도가 없습니다."}</p>}
    </section>}
    <section className="kgr-box tg-score-stats">
      <h3>점수 요약 <small>{maxScore}점 만점</small>
      </h3>
      <dl className="kgr-stats">
        <div className="av"><dt>평균</dt><dd>{has ? formatScore(mean, digits) : "-"}</dd></div>
        <div><dt>중앙값</dt><dd>{n ? formatScore(median, digits) : "-"}</dd></div>
        <div><dt>표준편차</dt><dd>{n ? formatScore(sd, 1) : "-"}</dd></div>
        <div><dt>최저</dt><dd>{has ? formatScore(stats.min, digits) : "-"}</dd></div>
        <div><dt>최고</dt><dd>{has ? formatScore(stats.max, digits) : "-"}</dd></div>
        <div><dt>산출</dt><dd>{stats.count || 0}<small>/{eligible}</small></dd></div>
      </dl>
    </section>
    {n > 0 && (() => {
      const bins = Array.from({ length: 10 }, (_, k) => ({ k, n: 0, g: {} }));
      rows.forEach(row => { const v = Number(combined ? row.convertedScore : row.score); if (!Number.isFinite(v)) return; const k = Math.max(0, Math.min(9, Math.floor((v / maxScore) * 10))); bins[k].n += 1; const g = Number(row.grade); if (g) bins[k].g[g] = (bins[k].g[g] || 0) + 1; });
      const top = Math.max(1, ...bins.map(bin => bin.n));
      const gi = bin => { const e = Object.entries(bin.g).sort((x, y) => y[1] - x[1])[0]; return e ? Math.min(Number(e[0]) - 1, 8) : -1; };
      const avgAt = Math.max(0, Math.min(100, (mean / maxScore) * 100));
      return <section className="kgr-box tg-histogram">
        <h3>점수 분포</h3>
        <div className={`kgr-hist kgr-cuts-colors${grades.length > 5 ? " is-9" : ""}`} role="img" aria-label={`점수 분포: ${bins.map(bin => `${formatScore(bin.k * maxScore / 10, 0)}점대 ${bin.n}명`).join(", ")}`}>
          {bins.map(bin => <span key={bin.k} className={`b g${gi(bin)}`} title={`${formatScore(bin.k * maxScore / 10, 0)}~${formatScore((bin.k + 1) * maxScore / 10, 0)}점 · ${bin.n}명`}>
            <em>{bin.n || ""}</em>
            <i style={{ height: `${(bin.n / top) * 100}%` }} /></span>)}
          {has && <u style={{ left: `${avgAt}%` }} aria-hidden="true" />}
        </div>
        <div className="kgr-hist-ax" aria-hidden="true">{Array.from({ length: 6 }, (_, k) => <span key={k} style={{ left: `${k * 20}%` }}>{formatScore(k * maxScore / 5, 0)}</span>)}</div>
      </section>;
    })()}
  </aside>;
}
// ── 등급 사다리(새 UI): 등급 배지 · 인원 막대(세로선 = 기준 인원) · 등급컷 ──
function GradeLadder({ rows, total, gradeSystem = 5 }) {
  const max = Math.max(1, ...rows.map(item => Math.max(item.count || 0, item.target || 0))) * 1.04;
  if (!total) return <div className="kdg-empty"><BarChart3 size={20} aria-hidden="true" /><b>아직 등급을 낼 학생이 없어요</b><span>빠진 성적 파일을 올리면 등급컷이 바로 나와요.</span></div>;
  return <div className={`kdg-ladder2${rows.length > 5 ? " is-9" : ""}`} role="table" aria-label={`${gradeSystem}등급제 등급컷`}>
    <div className="hd" role="row"><span role="columnheader">등급</span><span role="columnheader">인원</span><span role="columnheader" title="수강자 × 등급 비율">기준</span><span role="columnheader">등급컷</span></div>
    {rows.map((item, index) => {
      const diff = (item.count || 0) - (item.target || 0);
      const pct = total ? (item.count / total) * 100 : 0;
      const w = ((item.count || 0) / max) * 100;
      const last = index === rows.length - 1;
      return <div key={item.grade} className={`row c${Math.min(index, 8)}`} role="row" title={`${item.grade}등급 ${item.count}명 · 기준 ${item.target}명${diff ? ` (${diff > 0 ? "+" : ""}${diff})` : ""}`}>
        <span className="gc" role="cell"><span className="gd" aria-label={`${item.grade}등급`}>{item.grade}</span></span>
        <span className="tc" role="cell"><span className="track"><i style={{ width: `${Math.max(1.5, w)}%` }} /><u style={{ left: `${((item.target || 0) / max) * 100}%` }} aria-hidden="true" />
          <b className={w > 62 ? "in" : ""} style={w > 62 ? { right: `calc(${100 - w}% + 8px)` } : { left: `calc(${w}% + 8px)` }}>{item.count}명 · {pct.toFixed(1)}%</b></span></span>
        <span className="tg" role="cell" title={`기준 인원(수강자 × 비율) ${item.target}명`}>{item.target}명{diff ? <em className={diff > 0 ? "over" : "under"}>{diff > 0 ? "+" : "−"}{Math.abs(diff)}</em> : null}</span>
        <span className="cut" role="cell" title={last ? "최저점" : `${item.grade}등급 컷`}><b>{item.min == null ? "-" : formatScore(item.min, 2)}</b></span>
      </div>;
    })}
  </div>;
}
// ── 성취도 사다리(새 UI): 등급 사다리와 같은 모양으로 A~E(+미도달) ──
function AchievementLadder({ rows, total, mode, settings }) {
  const max = Math.max(1, ...rows.map(item => item.count || 0));
  const assigned = rows.reduce((sum, item) => sum + (Number(item.count) || 0), 0);
  const cuts = mode === "fixed"
    ? (settings?.courseType === "common" ? "A 90 · B 80 · C 70 · D 60 · E 40 이상" : "A 90 · B 80 · C 70 · D 60 이상 · E 60 미만")
    : `추정분할 · A/B ${settings?.manualCuts?.ab ?? "-"} · B/C ${settings?.manualCuts?.bc ?? "-"} · C/D ${settings?.manualCuts?.cd ?? "-"} · D/E ${settings?.manualCuts?.de ?? "-"}`;
  if (!total || !assigned) return <div className="kdg-empty"><BarChart3 size={20} aria-hidden="true" /><b>{total ? "성취도 기준을 입력해 주세요" : "아직 성취도를 낼 학생이 없어요"}</b><span>{cuts}</span></div>;
  return <div className="kdg-ladder is-ach" role="table" aria-label="성취도 분포" title={cuts}>
    <div className="hd" role="row"><span role="columnheader">성취도</span><span role="columnheader">인원</span><span role="columnheader">비율</span></div>
    {rows.map((item, index) => <div key={item.label} className={`row a${item.label === "미도달" ? "x" : index}`} role="row">
      <span className="g" role="cell"><i aria-hidden="true" />{item.label}</span>
      <span className="bar" role="cell"><i style={{ width: `${Math.max(2, ((item.count || 0) / max) * 100)}%` }} /><b>{item.count}명</b></span>
      <span className="pct" role="cell">{(total ? (item.count / total) * 100 : 0).toFixed(1)}%</span>
    </div>)}
  </div>;
}
function GradeCutCards({ rows, total }) {
  // 등급 분포: 등급은 순서가 있는 값이라 한 색(주황)을 진하게→옅게(1등급이 가장 진함). 얇은 막대 + 2px 틈 + 아래 범례 표.
  const sum = rows.reduce((n, item) => n + (item.count || 0), 0) || 1;
  const [hover, setHover] = useState(-1);
  const pct = item => (total ? (item.count / total) * 100 : 0);
  return <div className={`kdn-gdist${rows.length > 5 ? " is-9" : ""}`} style={{ "--n": rows.length }}>
    <div className="bar" role="img" aria-label={rows.map(item => `${item.grade}등급 ${item.count}명`).join(", ")} onMouseLeave={() => setHover(-1)}>
      {rows.map((item, index) => <span key={item.grade} className={`c${Math.min(index, 8)}${hover === index ? " is-hover" : hover >= 0 ? " is-dim" : ""}`} style={{ flexGrow: Math.max(item.count || 0, sum * 0.004) }}
        onMouseEnter={() => setHover(index)} title={`${item.grade}등급 · ${item.count}명(${pct(item).toFixed(1)}%) · ${index === rows.length - 1 ? "최저점" : "등급컷"} ${item.min == null ? "-" : formatScore(item.min, 2)}`} />)}
    </div>
    <div className="legend" onMouseLeave={() => setHover(-1)}>{rows.map((item, index) => {
      const diff = (item.count || 0) - (item.target || 0);
      return <div key={item.grade} className={`col c${Math.min(index, 8)}${hover === index ? " is-hover" : ""}`} onMouseEnter={() => setHover(index)}>
        <span className="g"><i aria-hidden="true" />{item.grade}등급</span>
        <b className="v">{item.min == null ? "-" : formatScore(item.min, 2)}</b>
        <span className="cap">{index === rows.length - 1 ? "최저점" : "점 이상"}</span>
        <span className="n"><b>{item.count}명</b> · {pct(item).toFixed(1)}%</span>
        <span className="t">기준 {item.target}{diff ? <em className={diff > 0 ? "over" : "under"}> {diff > 0 ? "+" : ""}{diff}</em> : null}</span>
      </div>;
    })}</div>
  </div>;
}
function GradeCutoffTable({ rows, total }) {
  return <div className="grade-cutoff-table-wrap"><table className="grade-cutoff-table"><thead><tr><th>등급</th><th>기준 인원</th><th>실제 인원</th><th>비율</th><th>등급컷</th></tr></thead><tbody>{rows.map(item=><tr key={item.grade}><td><span style={{...ui.gradePill,...(item.grade===1?ui.gradePillFirst:{})}}>{item.grade}등급</span></td><td>{item.target}명</td><td><b>{item.count}명</b></td><td>{total?((item.count/total)*100).toFixed(1):"0.0"}%</td><td><strong className="grade-cutoff-text">{item.min==null?"-":formatScore(item.min,2)}</strong></td></tr>)}</tbody></table></div>;
}
function AchievementDonut({ rows, total, mode, settings }) {
  // 성취도는 순서가 있는 값이라 한 색(파랑)의 진하기로: A 가장 진하게 → E 가장 옅게, 미도달은 경고 빨강
  const colors=["#1f4e8c","#3a6fb0","#6b93c8","#97b4dc","#c3d4ec","#b42318"];
  let cursor=0;
  const stops=rows.map((item,index)=>{const start=cursor;const size=total?item.count/total*100:0;cursor+=size;return `${colors[index%colors.length]} ${start}% ${cursor}%`});
  // 성취도가 정해진 학생이 없으면(추정분할 컷 미입력 등) 회색 원 + 안내. 일부만 정해졌으면 나머지는 회색으로 남깁니다.
  const assigned=rows.reduce((sum,item)=>sum+(Number(item.count)||0),0);
  const background=total&&assigned?`conic-gradient(${[...stops,`#edf1f5 ${cursor}% 100%`].join(",")})`:"#edf1f5";
  const cuts=mode==="fixed"
    ? (settings?.courseType==="common" ? [["A","90 이상"],["B","80 이상"],["C","70 이상"],["D","60 이상"],["E","40 이상"],["미도달","40 미만"]] : [["A","90 이상"],["B","80 이상"],["C","70 이상"],["D","60 이상"],["E","60 미만"]])
    : [["A/B",settings?.manualCuts?.ab],["B/C",settings?.manualCuts?.bc],["C/D",settings?.manualCuts?.cd],["D/E",settings?.manualCuts?.de],...(settings?.courseType==="common"?[["E/미도달",settings?.manualCuts?.ei]]:[])].map(([label,value])=>[label,value!==""&&value!=null?`${value}점`:"미입력"]);
  return <div className="achievement-donut-shell">
    <div className="achievement-donut-layout"><div className="achievement-donut" style={{background}}><div><b>{total}명</b><span>{mode==="fixed"?"고정분할":"추정분할"}</span>{total>0&&!assigned&&<small style={{display:"block",marginTop:3,fontSize:11,fontWeight:800,color:"#b45309"}}>성취도 기준 입력 필요</small>}</div></div><div className="achievement-donut-legend">{rows.map((item,index)=>{const percent=total?item.count/total*100:0;return <div key={item.label}><i style={{background:colors[index%colors.length]}}/><span className="achievement-legend-label">{item.label}</span><b>{item.count}명</b><small>{percent.toFixed(1)}%</small></div>})}</div></div>
    <div className="achievement-cut-guide"><strong>성취도 기준</strong><div>{cuts.map(([label,value])=><span key={label}><b>{label}</b><small>{value}</small></span>)}</div></div>
  </div>;
}

// 지필 한 시험의 객관식/논술형 파일·배점 편집(2단계). 기존 UI에서도 보이도록 인라인 스타일만 씁니다.
const wp = {
  box: { display: "grid", gap: 6, margin: "-2px 0 4px", padding: "8px 10px", borderRadius: 12, border: "1px dashed var(--kdn-control-line, #cfd5df)", background: "var(--kdn-surface, #fff)" },
  row: { display: "grid", gridTemplateColumns: "56px auto minmax(0,1fr) auto auto", alignItems: "center", gap: 8, fontSize: 14 },
  label: { fontWeight: 800, color: "var(--kdn-ink, #1f2430)" },
  max: { display: "inline-flex", alignItems: "center", gap: 3, color: "var(--kdn-muted, #5d6574)", fontWeight: 700 },
  maxInput: { width: 56, height: 30, padding: "0 6px", border: "1px solid var(--kdn-control-line, #cfd5df)", borderRadius: 7, background: "var(--kdn-surface, #fff)", color: "var(--kdn-ink, #1f2430)", font: "inherit", fontSize: 14, textAlign: "center", fontVariantNumeric: "tabular-nums" },
  file: { minWidth: 0, overflow: "hidden", whiteSpace: "nowrap", textOverflow: "ellipsis", color: "var(--kdn-ink-soft, #3a4150)" },
  empty: { minWidth: 0, overflow: "hidden", whiteSpace: "nowrap", textOverflow: "ellipsis", color: "#b45309", fontWeight: 700 },
  btn: { height: 32, padding: "0 12px", borderRadius: 8, border: "1px solid var(--kdn-control-line, #cfd5df)", background: "var(--kdn-surface-2, #f4f6f9)", color: "var(--kdn-ink, #1f2430)", font: "inherit", fontSize: 13, fontWeight: 700, cursor: "pointer", whiteSpace: "nowrap" },
  primary: { height: 32, padding: "0 12px", borderRadius: 8, border: 0, background: "var(--kdn-accent, #2563eb)", color: "var(--kdn-accent-ink, #fff)", font: "inherit", fontSize: 13, fontWeight: 700, cursor: "pointer", whiteSpace: "nowrap" },
  links: { display: "flex", flexWrap: "wrap", gap: 6, margin: "6px 0 10px" },
  link: { height: 32, padding: "0 12px", borderRadius: 8, border: "1px solid var(--kdn-line, #dfe3ea)", background: "var(--kdn-surface-2, #f4f6f9)", color: "var(--kdn-ink-soft, #3a4150)", font: "inherit", fontSize: 13, fontWeight: 700, cursor: "pointer" },
  foot: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8, fontSize: 13, color: "var(--kdn-muted, #5d6574)" },
};
function SplitMaxInput({ value, onCommit, disabled, label }) {
  return <input key={value} type="number" min="1" step="1" defaultValue={value} disabled={disabled} aria-label={label} style={wp.maxInput}
    onBlur={event => { if (Number(event.target.value) !== Number(value)) onCommit(event.target.value); }}
    onKeyDown={event => { if (event.key === "Enter") event.currentTarget.blur(); }} />;
}
function WrittenPartsEditor({ inline, item, readOnly, onToggle, onSplit, onPick, onClear }) {
  if (!isSplitWritten(item)) return <div className="tg-wp-links" style={wp.links}>
    <button type="button" style={wp.link} disabled={readOnly} onClick={onToggle} title="객관식 파일을 먼저 반영하고 논술형(서술형) 파일은 나중에 올립니다">{inline ? "배점 나누기" : "＋ 객관식·논술형 나누기"}</button>
    <button type="button" style={wp.link} disabled={readOnly} onClick={() => onPick("")}>{inline ? "파일 교체" : "파일 바꾸기"}</button>
  </div>;
  return <div style={wp.box}>
    {["mc", "essay"].map(part => {
      const file = item.parts?.[part];
      const key = part === "mc" ? "mcMax" : "essayMax";
      return <div key={part} className="tg-written-part" style={wp.row}>
        <span style={wp.label}>{partLabel(part)}</span>
        <label style={wp.max}><SplitMaxInput value={item.split[key]} disabled={readOnly} label={`${partLabel(part)} 배점`} onCommit={value => onSplit({ [key]: value })} />점</label>
        {file ? <span style={wp.file} title={file.fileName}>{file.fileName}</span> : <span className="tg-empty-part" style={wp.empty}>{part === "essay" ? "아직 없음 · 객관식만으로 임시 계산" : "아직 없음"}</span>}
        <button type="button" style={file ? wp.btn : wp.primary} disabled={readOnly} onClick={() => onPick(part)}>{file ? "바꾸기" : "파일 올리기"}</button>
        {file && part === "essay" ? <button type="button" style={wp.btn} disabled={readOnly} onClick={() => onClear(part)} title="논술형 점수를 빼고 객관식만으로 계산">빼기</button> : <span />}
      </div>;
    })}
    <div style={wp.foot}><span>만점 {item.maxScore}점 = 객관식 {item.split.mcMax} + 논술형 {item.split.essayMax}</span><span style={{ flex: 1 }} /><button type="button" style={wp.link} disabled={readOnly} onClick={() => onPick("whole")} title="NEIS 교과목별 일람표처럼 객관식+논술형이 합쳐진 점수 파일로 바꿉니다">합산 파일로 바꾸기</button><button type="button" style={wp.link} disabled={readOnly} onClick={() => { if (!item.parts?.essay || window.confirm("논술형 점수를 빼고 객관식 파일 점수만 시험 점수로 쓸까요?")) onToggle(); }}>나누기 해제</button></div>
  </div>;
}
function PlannedSplitEditor({ inline, item, readOnly, onToggle, onSplit }) {
  if (!item.split) return <div className="tg-wp-links" style={wp.links}><button type="button" style={wp.link} disabled={readOnly} onClick={onToggle} title="객관식·논술형 배점 나누기">{inline ? "배점 나누기" : "＋ 객관식·논술형 배점 나누기"}</button></div>;
  return <div className="tg-split-plan" style={wp.box}><div style={wp.foot}>
    <label style={wp.max}>객관식 <SplitMaxInput value={item.split.mcMax} disabled={readOnly} label="객관식 배점" onCommit={value => onSplit({ mcMax: value })} />점</label>
    <label style={wp.max}>+ 논술형 <SplitMaxInput value={item.split.essayMax} disabled={readOnly} label="논술형 배점" onCommit={value => onSplit({ essayMax: value })} />점</label>
    <span>· 파일을 올리면 배점에 맞춰 나눠 담고, 논술형은 나중에 올려도 돼요.</span><span style={{ flex: 1 }} />
    <button type="button" style={wp.link} disabled={readOnly} onClick={onToggle}>나누기 해제</button>
  </div></div>;
}
// 나이스에서 지필·수행 일람표 엑셀 받는 길(실제 나이스 화면 캡처 중 이름이 없는 부분만 잘라 씀)
const NEIS_GUIDES = {
  written: { title: "정기시험(지필) 엑셀 받기", menu: ["정기시험조회/통계", "정기시험조회"], pick: <>학년도·학기·<mark>고사</mark>·과목을 골라 조회</>, img: "exam", note: "1차·2차를 각각 받아 한 번에 올려도 돼요. 논술형을 따로 넣을 때는 2단계 ‘객관식·논술형 나누기’를 써요." },
  performance: { title: "수행평가 엑셀 받기", menu: ["수행평가조회/통계", "수행평가조회"], pick: <>학년도·학기·과목·<mark>영역</mark>을 골라 조회</>, img: "perf", note: "영역마다 한 파일씩 받아 여러 개를 한 번에 올려요. 같은 영역을 다시 올리면 그 영역만 바꿔 넣고, 영역 순서(동점자 처리 ⑤)는 2단계에서 ↑로 맞춰요." },
};
function NeisFileGuide({ kind, onClose }) {
  const g = NEIS_GUIDES[kind];
  return <section className="tg-guide" aria-label={`나이스 ${g.title}`}>
    <header><b>나이스에서 {g.title}</b><button type="button" data-kdn-bare className="tg-guide-link" onClick={onClose}>닫기</button></header>
    <p className="tg-guide-path"><span>나이스</span><ChevronRight size={15} aria-hidden="true" /><span>성적</span>{g.menu.map(m => <React.Fragment key={m}><ChevronRight size={15} aria-hidden="true" /><span>{m}</span></React.Fragment>)}</p>
    <ol className="tg-guide-steps">
      <li><div className="hd"><span className="num">1</span><b>목록에서 <mark>교과목별일람표조회-전체학급</mark>을 고르고, {g.pick}</b></div><img src={`/guide/neis-${g.img}-1.png`} alt="나이스 조회 화면의 교과목별일람표조회-전체학급 탭" /></li>
      <li><div className="hd"><span className="num">2</span><b>미리보기 위 저장 단추 › <mark>XLS data</mark></b></div><img src={`/guide/neis-${g.img}-2.png`} alt="미리보기 저장 메뉴의 XLS data" /></li>
    </ol>
    <p className="tg-guide-note">{g.note}</p>
  </section>;
}
// 파일을 올린 결과: 확인할 것은 한 줄씩(하나씩 닫기), 잘 된 것은 한 줄에 모아서.
function UploadLog({ messages, onClear }) {
  const issues = messages.filter(m => m.type !== "ok"), done = messages.filter(m => m.type === "ok");
  return <div className="tg-log" role="status">
    {issues.map((m, i) => <p key={m.text + i} data-tone={m.type}><AlertTriangle size={16} aria-hidden="true" /><span>{m.text}</span>
      <button type="button" data-kdn-bare aria-label="안내 닫기" onClick={() => onClear(list => list.filter(x => x !== m))}><X size={16} /></button></p>)}
    {done.length > 0 && <p data-tone="ok"><Check size={16} aria-hidden="true" /><b>불러온 자료 {done.length}건</b>
      <span className="chips">{done.map((m, i) => <em key={m.text + i} data-kind={/수행/.test(m.text) ? "p" : "w"} title={m.text}>{m.text.replace(/( 점수)?를 불러왔습니다\.$|을 불러왔습니다\.$/, "")}</em>)}</span>
      <button type="button" data-kdn-bare aria-label="안내 닫기" onClick={() => onClear(list => list.filter(x => x.type !== "ok"))}><X size={16} /></button></p>}
  </div>;
}
function UploadCard({ title, description, count, detail, inputRef, onFiles, busy, readOnly, compact, unit, pending }) {
  // 파일을 카드 위로 끌어다 놓아도 올라가요(누르는 버튼은 그대로).
  const [drag, setDrag] = useState(false);
  const canDrop = !busy && !readOnly;
  const dropProps = canDrop ? {
    onDragOver: event => { event.preventDefault(); if (!drag) setDrag(true); },
    onDragLeave: event => { if (!event.currentTarget.contains(event.relatedTarget)) setDrag(false); },
    onDrop: event => { event.preventDefault(); setDrag(false); if (event.dataTransfer?.files?.length) onFiles(event.dataTransfer.files); },
  } : {};
  const action = <><input ref={inputRef} type="file" accept=".xlsx,.xls" multiple style={{ display: "none" }} onChange={event => onFiles(event.target.files)} /><button type="button" title={description} aria-label={`${title} 파일 선택`} disabled={busy || readOnly} style={ui.primaryButton} onClick={() => inputRef.current?.click()}><Upload size={14} /> 파일 선택</button></>;
  if (compact) return <div className={`tg-register-row${drag ? " is-drag" : ""}`} role="group" aria-label={`${title} 등록 자료`} {...dropProps}>
    <b>{title}</b>
    <span>{detail}</span>
    <span>{count}{unit}</span>
    <span><strong className={pending ? "wait" : count ? "ok" : ""}>{pending ? "일부 등록" : count ? "등록" : "미등록"}</strong></span>
    <div>{action}</div>
  </div>;
  return <div className={`teacher-grade-analyzer-upload${drag ? " is-drag" : ""}`} data-drop-hint={canDrop ? "여기에 놓으면 올라가요" : undefined} style={ui.uploadCard} {...dropProps}><div style={ui.uploadIcon}><Upload size={19} /></div><div style={{ minWidth: 0, flex: 1 }}><div style={ui.uploadTitle}>{title}<span>{count}개</span></div><p className="tg-path">{String(description || "").split(/\s*→\s*/).map((part, i, arr) => <React.Fragment key={i}><span>{part}</span>{i < arr.length - 1 && <ChevronRight size={13} aria-hidden="true" />}</React.Fragment>)}</p><small title={detail}>{detail}</small></div>{action}</div>;
}
function Toggle({ label, value, options, onChange, disabled = false }) {
  return <div className="tg-choice" role="group" aria-label={label} style={ui.toggle}>{options.map(option => <button aria-pressed={value === option.value} key={option.value} type="button" disabled={disabled} onClick={() => onChange(option.value)} style={{ ...ui.toggleButton, ...(value === option.value ? ui.toggleButtonActive : {}) }}>{option.label}</button>)}</div>;
}
// 추정분할 컷 점검: 중간 칸이 비었거나 순서가 뒤바뀌면 그 성취도가 0명이 돼요(예: D/E가 비면 D 없이 모두 E).
function manualCutIssue(settings) {
  if (settings.achievementMode !== "manual") return "";
  const keys = [["ab", "A/B"], ["bc", "B/C"], ["cd", "C/D"], ["de", "D/E"], ...(settings.courseType === "common" ? [["ei", "E/미도달"]] : [])];
  const vals = keys.map(([key, label]) => ({ label, v: asNumber(settings.manualCuts?.[key]) }));
  if (vals.every(item => item.v == null)) return "";
  const blank = vals.filter(item => item.v == null).map(item => item.label);
  if (blank.length) return `${blank.join(" · ")} 컷이 비어 있어 그 성취도가 0명으로 나와요.`;
  const bad = vals.findIndex((item, i) => i > 0 && item.v >= vals[i - 1].v);
  if (bad > 0) return `${vals[bad].label} 컷(${vals[bad].v})이 ${vals[bad - 1].label} 컷(${vals[bad - 1].v})보다 낮아야 해요.`;
  return "";
}
function ManualCutInputs({ settings, setSettings, disabled = false }) {
  const issue = manualCutIssue(settings);
  const fields = [
    ["ab", "A/B"], ["bc", "B/C"], ["cd", "C/D"], ["de", "D/E"], ...(settings.courseType === "common" ? [["ei", "E/미도달"]] : []),
  ];
  return <div className="tg-cut"><div className="tg-cut-note" style={ui.manualCutNote}>NEIS 추정분할점수를 입력하세요. 아직 없으면 비워 두고 결과를 먼저 볼 수 있어요(성취도는 '-').</div><div className="tg-cut-grid" style={ui.cutGrid}>{fields.map(([key, label]) => <label key={key}><span>{label}</span><input type="number" step="0.01" value={settings.manualCuts?.[key] ?? ""} disabled={disabled} onChange={event => setSettings(current => ({ ...current, manualCuts: { ...current.manualCuts, [key]: event.target.value }, manualCutsAt: new Date().toISOString() }))} /></label>)}</div>{issue && <div className="tg-cut-warn" role="alert"><CircleAlert size={14} aria-hidden="true" />{issue}</div>}</div>;
}
function EmptyLine({ children }) { return <div style={ui.emptyLine}>{children}</div>; }
function MetricCard({ label, value, caption, danger }) { return <div className="teacher-grade-metric-card" style={{ ...ui.metricCard, ...(danger ? ui.metricDanger : {}) }}><span>{label}</span><strong>{value}</strong><small>{caption}</small></div>; }
// 반 칸: 반마다 다른 색 꼬리표(색상각을 반 번호로 정해 늘 같은 색)
function ClassCell({ row }) {
  const c = Number(row.classNumber);
  return <td className="class-cell">{Number.isFinite(c) && c > 0 ? <span className="kgr-cls" style={{ "--ch": (c * 47 + 20) % 360 }}>{c}반</span> : "-"}</td>;
}
function StudentIdentityCells({ row, onDetail, onName }) {
  // 사이트 공통 표 규칙: 학생은 학번 | 이름 (반·번호는 학번에 들어 있어 따로 두지 않습니다)
  const name = row.name || "이름 미연결";
  const label = row.nameFrom ? `${name} · ${row.nameFrom}에서 입력한 이름` : name;
  return <><td className="student-id-cell"><b>{row.sid}</b></td><td className="student-name-cell">
    <span className="tg-sticky-id">{row.sid}</span>
    {!row.name && onName?.ids.has(row.sid) ? <NameEntryButton row={row} open={onName.open}/> :
      onDetail ? <button type="button" data-kdn-bare className="tg-student-link" data-sid={row.sid}
      aria-label={`${row.sid} ${name} 학생 상세`} title={`${label} · 학생 상세 보기`} onClick={() => onDetail(row.sid)}>{name}</button> : <b title={label}>{name}</b>}
  </td></>;
}
function MissingState({ missing = [], complete = false }) {
  if (complete) return <span style={ui.okText} title="입력 완료"><Check size={13} /><span className="kdn-hide-new"> 입력 완료</span></span>;
  const labels = compactMissingLabels(missing);
  // 새 화면: 칸이 좁아 여러 줄로 꺾이지 않게 'N개 빠짐' 한 칩으로, 무엇이 빠졌는지는 마우스를 올리면
  if (isNewUi()) return <span className="tg-miss" title={labels.length ? labels.join(" · ") : "확인 필요"}><CircleAlert size={12} aria-hidden="true" />{labels.length ? `${labels.length}개 빠짐` : "확인 필요"}</span>;
  return <span style={ui.missingStack}>{labels.length ? labels.map(label => <small key={label}><CircleAlert size={11}/>{label}</small>) : <small><CircleAlert size={11}/>확인 필요</small>}</span>;
}
function GradeBadge({ grade }) {
  if (!grade) return "-";
  if (isNewUi()) return <span className={`kdn-gbadge g${Math.min(5, grade)}`} style={{ "--tg-grade-color": `var(--n${grade})` }}><i aria-hidden="true" />{grade}등급</span>;
  return <span style={grade === 1 ? ui.firstGradeMark : ui.tableGrade}>{grade}등급</span>;
}
// 빈 점수를 Number(null)로 변환하면 실제 0점과 구분할 수 없다.
function tableScore(value, digits) {
  return value == null || value === "" ? "–" : formatScore(value, digits);
}

// 만점 100점 중 각각의 반영 점수. 숫자는 이미 산출된 값을 그대로 사용한다.
function ConvertedScore({ row }) {
  if (!Number.isFinite(row.convertedScore)) return "–";
  const parts = `지필 ${row.weightedWritten}점 · 수행 ${row.weightedPerformance}점`;
  return <span className="tg-score-mix" title={parts}>
    <span role="img" aria-label={parts}>
      <i style={{width: `${row.weightedWritten}%`}}/>
      <i style={{width: `${row.weightedPerformance}%`}}/>
    </span>
    <b>{formatScore(row.convertedScore, 2)}</b>
  </span>;
}
// 동석 인원은 동점자가 있는 줄에만 석차 옆에 붙인다. 따로 칸을 두면 대부분 빈칸으로 남는다.
function RankCell({ row, split }) {
  const tied = !!row.rank && row.tieCount > 1;
  const detail = `동석차 ${row.tieCount}명 · 중간석차 ${row.midRank}`;
  if (split) return <>
    <td className="rank-cell"><span className="tg-rank"><b className="tg-rank-value">{row.rank || "–"}</b></span></td>
    <td className="tg-tie-cell">{tied ? <small className="kgr-tie" title={detail} aria-label={detail}>{row.tieCount}명</small> : "–"}</td>
  </>;
  return <td className={tied ? "rank-cell is-tied" : "rank-cell"}>
    <span className="tg-rank"><b className="tg-rank-value">{row.rank || "-"}</b>
      {tied && <small className="kgr-tie" title={detail} aria-label={detail}>동{row.tieCount}</small>}</span>
  </td>;
}

// 검색 입력·자동 저장 등에서 같은 학생 목록을 다시 그리지 않는다. 필터 변경은 deferredSearch가 반영된 뒤 그린다.
const CombinedTable = React.memo(function CombinedTable({ workspaceLayout, rangeWarnings, onName, rows, written, areas, onEdit, onDetail, compact = false }) {
  // compact(요약을 펼친 요약 보기): 표가 좁아 '입력·학적'·'수정' 칸을 빼요. 미입력·제외는 이름 옆 표시로, 수정은 이름을 눌러요.
  const splitRank = isNewUi();
  if (compact) return <table className="teacher-grade-result-table is-compact" style={ui.table}><thead><tr><th className="class-head">반</th><th className="student-id-head">학번</th><th className="student-name-head">이름</th>{written.map(item => <th className="score-head is-w" key={item.id}>{item.title}</th>)}<th className="performance-score-head">수행</th><th className="score-head is-final">환산점수</th><th className="score-head is-raw">원점수</th><th scope="col" className="rank-head">석차</th>{splitRank && <th scope="col" className="tg-tie-head">동석차</th>}<th className="grade-head">등급</th><th className="achievement-head">성취도</th></tr></thead><tbody>{rows.map(row => { const flag = row.excluded ? `${row.enrollmentStatus === "withdrawn" ? "자퇴" : "전출"} · 산출 제외` : rangeWarnings.get(row.sid) || (!row.complete ? `미입력: ${(row.missing || []).join(", ") || "확인 필요"}` : ""); return <tr key={row.sid} tabIndex={-1} data-sid={row.sid} className={row.excluded?"is-excluded-student":""} style={!row.complete&&!row.excluded ? ui.incompleteRow : undefined}><ClassCell row={row}/><td className="student-id-cell"><b>{row.sid}</b></td><td className="student-name-cell"><span className="tg-sticky-id">{row.sid}</span>{!row.name && onName?.ids.has(row.sid) ? <NameEntryButton row={row} open={onName.open}/> : onEdit ? <button type="button" className="kgr-namebtn" onClick={()=>onEdit(row)} title={`${row.name || row.sid} 성적 수정${flag ? ` · ${flag}` : ""}`}><b>{row.name || "이름 미연결"}</b></button> : <b title={flag || undefined}>{row.name || "이름 미연결"}</b>}{flag && <em className="kgr-flag" title={flag}>{row.excluded ? (row.enrollmentStatus === "withdrawn" ? "자퇴" : "전출") : rangeWarnings.has(row.sid) ? "점수 확인" : "미입력"}</em>}</td>{written.map(item => <td className="score-cell is-w" key={item.id}>{tableScore(row.writtenScores[item.id], 1)}{row.recognizedTitles?.includes(item.title) && <em className="kdn-recog">인정점</em>}</td>)}<td className="performance-score-cell" title={areas.length ? [`반영 점수 ${tableScore(row.weightedPerformance, 2)} (영역 점수 ÷ 만점 × 반영비율)`, ...areas.map(area => `${area.name}: ${tableScore(row.areaScores[area.id], 1)} / ${area.maxScore || 100}점 · 반영 ${asNumber(area.weight) ?? 0}%`)].join("\n") : "수행평가 없음"}>{areas.length ? <b>{tableScore(row.weightedPerformance, 2)}</b> : <span className="none">-</span>}</td><td className="score-cell is-final"><b>{tableScore(row.convertedScore, 2)}</b></td><td className="score-cell is-raw">{row.officialScore ?? "-"}</td><RankCell row={row} split={splitRank}/><td><GradeBadge grade={row.grade}/></td><td><span style={{ ...ui.achievementBadge, ...(row.achievement === "미도달" ? ui.achievementFail : {}) }}>{row.achievement || "-"}</span></td></tr>; })}</tbody></table>;
  const lightNew = workspaceLayout;
  return <table className="teacher-grade-result-table" style={{...ui.table, "--tg-written-count": written.length}}>
    <thead><tr>
      <th className="class-head">반</th><th className="student-id-head">학번</th><th className="student-name-head">이름</th>
      {written.map(item => <th className="score-head is-w" key={item.id}>{item.title}</th>)}
      <th className="performance-score-head">수행</th>
      <th className="score-head is-final">
        환산점수
        {lightNew && <span className="tg-score-key"><span>지필</span><span>수행</span></span>}
      </th>
      <th className="score-head is-raw">원점수</th><th scope="col" className="rank-head">석차</th>{splitRank && <th scope="col" className="tg-tie-head">동석차</th>}
      <th className="grade-head">등급</th><th className="achievement-head">성취도</th>
      <th className="status-head">입력·학적</th>{onEdit && <th className="edit-head">수정</th>}
    </tr></thead>
    <tbody>{rows.map(row => {
      const missingArea = lightNew && areas.some(area => row.areaScores[area.id] == null);
      const performanceNote = areas.length ? [
        missingArea ? "수행평가 미입력 항목 있음" : `반영 점수 ${formatScore(row.weightedPerformance, 2)} (영역 점수 ÷ 만점 × 반영비율)`,
        ...areas.map(area => `${area.name}: ${tableScore(row.areaScores[area.id], 1)} / ${area.maxScore || 100}점 · 반영 ${asNumber(area.weight) ?? 0}%`),
      ].join("\n") : "수행평가 없음";
      return <tr key={row.sid} tabIndex={-1} data-sid={row.sid} className={row.excluded ? "is-excluded-student" : ""} style={!row.complete && !row.excluded ? ui.incompleteRow : undefined}>
        <ClassCell row={row}/><StudentIdentityCells onName={onName} row={row} onDetail={onDetail}/>
        {written.map(item => <td className="score-cell is-w" key={item.id}>
          {tableScore(row.writtenScores[item.id], 1)}{row.recognizedTitles?.includes(item.title) && <em className="kdn-recog">인정점</em>}
        </td>)}
        <td className="performance-score-cell" title={performanceNote}>
          {areas.length && !missingArea ? <b>{formatScore(row.weightedPerformance, 2)}</b> : <span className="none">–</span>}
        </td>
        <td className="score-cell is-final">
          {lightNew ? <ConvertedScore row={row}/> : <b>{tableScore(row.convertedScore, 2)}</b>}
        </td>
        <td className="score-cell is-raw">{row.officialScore ?? "-"}</td>
        <RankCell row={row} split={splitRank}/>
        <td><GradeBadge grade={row.grade}/></td>
        <td><span className="tg-achievement" data-fail={row.achievement === "미도달" || undefined}
          style={{ ...ui.achievementBadge, ...(row.achievement === "미도달" ? ui.achievementFail : {}) }}>{row.achievement || "-"}</span></td>
        <td>{row.excluded ? <span className="enrollment-status-badge">{row.enrollmentStatus === "withdrawn" ? "자퇴" : "전출"} · 산출 제외</span> : rangeWarnings.has(row.sid) ? <span style={ui.warnText} title={rangeWarnings.get(row.sid)}>점수 확인</span> : <MissingState missing={row.missing} complete={row.complete}/>}</td>
        {onEdit && <td><EditBtn onClick={()=>onEdit(row)} /></td>}
      </tr>;
    })}</tbody>
  </table>;
});
// 수정 단추: 새 UI는 연필 아이콘만(줄마다 '수정' 글자가 반복돼 표가 답답해 보이던 것을 덜어요)
function EditBtn({ onClick }) {
  return isNewUi() ? <button type="button" className="student-row-edit kgr-edit" onClick={onClick} aria-label="이 학생 성적 수정" title="수정"><Pencil size={14} aria-hidden="true" /></button> : <button type="button" className="student-row-edit" onClick={onClick}>수정</button>;
}

const MinimumTable = React.memo(function MinimumTable({ onName, rows, settings, minimumSettings, onEdit }) {
  return <><table className="teacher-grade-result-table teacher-grade-minimum-table" style={{...ui.table,minWidth:930}}><thead><tr><th className="class-head">반</th><th className="student-id-head">학번</th><th className="student-name-head">이름</th><th className="kdn-hide-new">과목 유형</th><th className="score-head is-r">현재 환산</th><th className="is-m">입력 진행</th><th className="is-m">다음 시험 필요점수</th><th className="is-m">과목 출결</th><th className="is-m">최성보 판정</th><th>빠진 것</th>{onEdit&&<th className="edit-head">수정</th>}</tr></thead><tbody>{rows.map(row => <tr key={row.sid} style={row.minimumStatus === "fail" ? ui.minimumFailRow : row.minimumStatus === "risk" ? ui.minimumRiskRow : undefined}><ClassCell row={row}/><StudentIdentityCells onName={onName} row={row}/><td className="kdn-hide-new"><span style={ui.courseTypeBadge}>{settings.courseType === "common" ? "공통과목" : "선택과목"}</span></td><td className="score-cell"><b>{formatScore(Number(row.weightedWritten || 0)+Number(row.weightedPerformance || 0),2)}</b><small className="kdn-hide-new">{row.completedWeight}% 입력</small></td><td>{row.complete ? <span style={ui.okText}><Check size={12}/>완료</span> : <span className="kdn-prog"><i aria-hidden="true"><b style={{ width: `${Math.max(0, Math.min(100, row.completedWeight))}%` }} /></i>{row.completedWeight}%</span>}</td><td>{settings.courseType === "elective" ? <span style={ui.notApplicable}>적용 안 함</span> : row.needed == null ? "-" : row.needed <= 0 ? <span style={ui.okText}><Check size={12}/>현재 도달</span> : row.needed > Number(minimumSettings.nextExamMax) ? <span style={ui.failText}>미도달 확정</span> : <><b>{row.needed}점 이상</b><small>{minimumSettings.nextExamLabel}</small></>}</td><td><span style={row.attendanceStatus === "미도달" ? ui.failPill : row.attendanceStatus === "도달" ? ui.attendanceOk : ui.checkPill}>{row.attendanceStatus === "확인필요" ? "확인 필요" : row.attendanceStatus}</span></td><td><span style={{...ui.minimumStatusBadge,...(row.minimumStatus === "fail" ? ui.minimumStatusFail : row.minimumStatus === "risk" ? ui.minimumStatusRisk : row.minimumStatus === "reached" ? ui.minimumStatusReached : ui.minimumStatusCheck)}}>{row.minimumLabel}</span>{!(isNewUi() && settings.courseType === "elective") && <small>{row.academicLabel}</small>}</td><td><MissingState missing={row.missing} complete={!row.missing.length}/></td>{onEdit&&<td><button type="button" className="student-row-edit" onClick={()=>onEdit(row)}>수정</button></td>}</tr>)}</tbody></table></>;
});
// 필터를 바꿔도 동일 시험 전체 응시자의 평균과 비교합니다.
function ScoreDifference({ row, stats }) {
  if (row.excluded || !Number.isFinite(row.score) || !Number.isFinite(stats.average)) return <td>—</td>;
  const gap = roundTo(row.score - stats.average, 1);
  return <td className="tg-difference" data-sign={Math.sign(gap)}>
    {gap > 0 ? "+" : ""}{gap.toFixed(1)}
  </td>;
}

const WrittenTable = React.memo(function WrittenTable({ rangeWarnings, onName, rows, assessment, comparison, onEdit, onDetail }) {
  const average = Number.isFinite(comparison?.average) ? formatScore(comparison.average, 1) : null;
  return <table className="teacher-grade-result-table is-written" style={ui.table}>
    {comparison && <colgroup>
      <col className="tg-class-col" /><col className="tg-id-col" /><col className="tg-name-col" />
      <col className="tg-score-col" /><col className="tg-rank-col" /><col className="tg-tie-col" /><col className="tg-grade-col" />
      <col className="tg-difference-col" /><col className="tg-status-col" />{onEdit && <col className="tg-edit-col" />}
    </colgroup>}
    <thead><tr>
      <th scope="col" className="class-head">반</th>
      <th scope="col" className="student-id-head">학번</th>
      <th scope="col" className="student-name-head">이름</th>
      <th scope="col" className="score-head">{assessment?.title || "지필"}<span className="tg-score-unit"> 점수</span></th>
      <th scope="col" className="rank-head">석차</th>{comparison && <th scope="col" className="tg-tie-head">동석차</th>}
      <th scope="col" className="grade-head">등급</th>
      {comparison && <th scope="col" className="tg-difference-head" title={average ? `전체 평균 ${average}점과의 차이` : undefined}>
        평균 대비{average && <small>(전체 {average}점)</small>}
      </th>}
      <th scope="col" className="status-head">상태</th>
      {onEdit && <th scope="col" className="edit-head">수정</th>}
    </tr></thead>
    <tbody>{rows.map(row => <tr key={row.sid} tabIndex={-1} data-sid={row.sid} className={row.excluded ? "is-excluded-student" : ""}>
      <ClassCell row={row} />
      <StudentIdentityCells onName={onName} row={row} onDetail={onDetail} />
      <td className="score-cell">
        {comparison && onEdit && !row.excluded ? <button type="button" data-kdn-bare className="tg-edit-score" aria-label={row.sid+" "+(assessment?.title || "지필")+" 점수 수정"} onClick={()=>onEdit(row)}><b>{tableScore(row.score,1)}</b></button>
          : <b>{tableScore(row.score, 1)}</b>}
        {comparison && !row.excluded && Number.isFinite(row.score) && <span className="tg-score-meter" aria-hidden="true"><i style={{width:Math.min(100,Math.max(0,row.score/(Number(assessment?.maxScore)||100)*100))+"%"}} /></span>}
        {row.recognized && <em className="kdn-recog">인정점</em>}</td>
      <RankCell row={row} split={comparison}/>
      <td><GradeBadge grade={row.grade} /></td>
      {comparison && <ScoreDifference row={row} stats={comparison} />}
      <td className="tg-written-status">
        {row.excluded
          ? <span className="enrollment-status-badge">{row.enrollmentStatus === "withdrawn" ? "자퇴" : "전출"} · 산출 제외</span>
          : row.score == null
          ? <span style={ui.warnText}>{row.status || "미입력"}{onEdit && <button type="button" className="kdn-recog-btn" onClick={()=>onEdit(row)}>인정점 입력</button>}</span>
          : rangeWarnings.has(row.sid)
          ? <span style={ui.warnText} title={rangeWarnings.get(row.sid)}>점수 확인</span>
          : row.recognized
          ? <span className="kdn-recog">결시 · 인정점</span>
          : <span className="kgr-ok" style={isNewUi() ? undefined : ui.okText} title="정상"><Check size={isNewUi() ? 15 : 12} aria-label="정상" />{isNewUi() ? null : " 정상"}</span>}
      </td>
      {onEdit && <td><EditBtn onClick={()=>onEdit(row)} /></td>}
    </tr>)}</tbody>
  </table>;
});

const gradeAnalyzerCss = `
/* PC 다크 모드의 결과 요약은 성적표와 별도의 목록·정의 목록으로 구성된다. */
@media screen and (min-width:1001px) {
  html:root[data-kd-ui="dark"] body .kdn-app .teacher-grade-analyzer .kgr-side {
    & :is(.kgr-box h3 small,.kgr-fhint,.kgr-stats dt,.kgr-stats dd small,.gd,.cnt small,.cnt em,
        .kgr-hist em,.kgr-hist-ax,.kgr-band-stats dt,.kgr-band-stats small,.kgr-band-fig figcaption,
        .kgr-band-axis,.kgr-band-ach span,.kgr-band-ach small,.kgr-strip-h,.kgr-strip small,.kgr-fold,.kgr-unfold) {font-size:14px!important}
    & .kgr-box h3 {font-size:16px!important;flex-wrap:wrap}
    & .kgr-cuts button {grid-template-columns:26px 64px minmax(0,1fr) max-content!important}
    & .kgr-cuts .cnt {min-width:72px}
  }
  /* 요약을 접어도 소수 인원인 '미도달'의 글자가 잘리지 않도록 한다. */
  html:root[data-kd-ui="dark"] body .kdn-app .teacher-grade-analyzer .kgr.is-folded {
    container:grade-band / inline-size;
    & .kgr-band-ach span:not(:empty) {min-width:max-content;white-space:nowrap}
    @container grade-band (max-width:1200px) {
      & >.kgr-side {grid-template-columns:auto minmax(0,1fr) minmax(150px,1fr) auto;grid-template-areas:"st st hi un" "ac ac ac ac" "sh sc sc sc"}
      & .kgr-band-fig.is-ach {display:flex;align-items:center;padding-left:0;border:none;gap:14px}
      & .kgr-band-fig.is-ach .kgr-band-ach {flex:1;margin:0}
    }
  }
  html:root:is([data-kd-theme="light-new"],[data-kd-ui="dark"]) body .kdn-app .teacher-grade-analyzer .tg-detail-summary dd small {font-size:14px}
}
.tg-guide-row{display:flex;justify-content:flex-end;align-items:center;gap:14px;margin:12px 0 10px;font-size:14px;font-weight:700;color:var(--kdn-ink-soft,#4e5968)}.tg-guide-link[aria-expanded="true"]{text-decoration-thickness:2px}
.tg-guide-link{padding:0;border:0;background:transparent;color:#c2410c;font:inherit;font-size:14px;font-weight:800;text-decoration:underline;text-underline-offset:3px;cursor:pointer}
.tg-guide{display:grid;gap:14px;margin:0 0 14px;padding:16px 18px;border:1px solid var(--kdn-line,#e7e5e0);border-radius:14px;background:var(--kdn-surface,#fff)}
.tg-guide header{display:flex;justify-content:space-between;align-items:center}.tg-guide header b{font-size:16px;font-weight:800}
.tg-guide-path{display:flex;flex-wrap:wrap;align-items:center;gap:4px 6px;margin:0;font-size:15px;font-weight:700;color:var(--kdn-ink)}.tg-guide-path svg{color:var(--kdn-muted)}
.tg-guide-steps{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.3fr);gap:14px;margin:0;padding:0;list-style:none;align-items:start}
@media (max-width:980px){.tg-guide-steps{grid-template-columns:1fr}}
.tg-guide-steps>li{display:grid;gap:8px;align-content:start}
.tg-guide-steps .hd{display:flex;align-items:flex-start;gap:8px;min-height:44px}
.tg-guide-steps .num{flex:none;display:grid;place-items:center;width:26px;height:26px;border-radius:99px;background:#d9561a;color:#fff;font-size:13px;font-weight:800}
.tg-guide-steps .hd b{font-size:14.5px;font-weight:700;line-height:1.5;padding-top:2px;text-wrap:pretty}
.tg-guide-steps mark{background:none;color:#c2410c;font-weight:800}
.tg-guide-steps img{display:block;max-width:100%;max-height:230px;width:auto;height:auto;object-fit:contain;border:1px solid var(--kdn-line,#e5e8eb);border-radius:8px;background:#fff}
.tg-guide-note{margin:0;font-size:14px;line-height:1.6;color:var(--kdn-ink-soft,#4e5968)}
.kdn-cc-ord{display:inline-flex;align-items:center;justify-content:flex-end;gap:2px}
.kdn-cc-up{width:28px;height:28px;border:0;border-radius:7px;background:transparent;color:var(--kdn-muted,#6b7684);font-size:15px;font-weight:800;cursor:pointer}.kdn-cc-up:hover{background:var(--kdn-surface-2,#f2f4f6);color:var(--kdn-ink,#191f28)}
.teacher-grade-analyzer *{box-sizing:border-box}
.teacher-grade-analyzer{color:#27364a;letter-spacing:-.025em;width:100%;max-width:100%;min-width:0}.teacher-grade-analyzer h2,.teacher-grade-analyzer p,.teacher-grade-analyzer b,.teacher-grade-analyzer span{word-break:keep-all}
.teacher-grade-analyzer button,.teacher-grade-analyzer input,.teacher-grade-analyzer select,.teacher-grade-analyzer textarea{font-family:${FONT_STACK};letter-spacing:-.025em}
.teacher-grade-analyzer button:disabled{opacity:.48;cursor:not-allowed}
.teacher-grade-analyzer section{min-width:0;max-width:100%}
.teacher-grade-analyzer input[type="number"]{width:70px;border:1px solid #cfd9e7;border-radius:9px;padding:7px 8px;text-align:right;color:#263a53;background:#fff;font-weight:850;font-variant-numeric:tabular-nums}
.teacher-grade-analyzer input[type="text"]{outline:none}.teacher-grade-analyzer .planned-performance-textarea{width:100%;min-height:48px;resize:vertical;border:1px solid #cfd9e7;border-radius:9px;padding:7px 8px;color:#263a53;background:#fff;font-size:11px;font-weight:850;line-height:1.35;word-break:keep-all;overflow-wrap:anywhere;outline:none}
.teacher-grade-analyzer label small,.teacher-grade-analyzer td small,.teacher-grade-analyzer .metric-card small{display:block;margin-top:4px;color:#8290a3;font-size:10px;font-weight:650;line-height:1.42}
.teacher-grade-analyzer .teacher-grade-analyzer-upload p{margin:4px 0;font-size:11.5px;font-weight:750;color:#607087}
.teacher-grade-analyzer .teacher-grade-analyzer-upload small{display:block;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.teacher-grade-analyzer .teacher-grade-weight-row>span:first-child{min-width:0;flex:1;overflow:hidden}
.teacher-grade-analyzer .teacher-grade-weight-row>span:first-child>b{display:block;color:#263a53;font-weight:900;line-height:1.42}
.teacher-grade-analyzer .teacher-grade-weight-row small{font-size:9.8px!important}
.teacher-grade-analyzer .teacher-grade-subtotal>b{font-size:17px;color:#234567;font-weight:950;font-variant-numeric:tabular-nums}.teacher-grade-analyzer .teacher-grade-subtotal>span{font-weight:900;color:#41566f}.teacher-grade-analyzer .teacher-grade-subtotal>small{grid-column:1/-1;margin-top:1px!important}

.teacher-grade-analyzer .teacher-grade-metric-card>span{font-size:11px;font-weight:850;color:#6c7b8f}
.teacher-grade-analyzer .teacher-grade-metric-card>strong{font-size:19px;line-height:1.12;color:#203b5c;font-weight:950;font-variant-numeric:tabular-nums}
.teacher-grade-analyzer .teacher-grade-metric-card>small{font-size:9.8px!important;margin-top:0!important}
.teacher-grade-analyzer .teacher-grade-distribution-row>b{font-size:12px;color:#253d59;font-weight:950}
.teacher-grade-analyzer .teacher-grade-distribution-row>small{font-size:9.4px!important;margin-top:0!important}
.teacher-grade-analyzer .teacher-grade-result-table th{font-size:10.7px;font-weight:900;color:#344a65;background:#eef3f8;border-right:1px solid #ced9e5;border-bottom:1px solid #c6d2df;padding:9px 7px;white-space:nowrap}
.teacher-grade-analyzer .teacher-grade-result-table td{font-size:11.2px;border-right:1px solid #e0e7ef;border-bottom:1px solid #e0e7ef;padding:9px 7px;text-align:center;vertical-align:middle}
.teacher-grade-analyzer .teacher-grade-result-table th:last-child,.teacher-grade-analyzer .teacher-grade-result-table td:last-child{border-right:0}
.teacher-grade-analyzer .teacher-grade-result-table tbody tr:nth-child(even) td{background:#fbfcfe}
.teacher-grade-analyzer .teacher-grade-result-table tbody tr:hover td{background:#f3f7fc}
.teacher-grade-analyzer .student-id-head,.teacher-grade-analyzer .student-id-cell{width:76px;min-width:76px;max-width:76px}
.teacher-grade-analyzer .student-name-head,.teacher-grade-analyzer .student-name-cell{width:94px;min-width:86px;max-width:102px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.teacher-grade-analyzer .student-class-head,.teacher-grade-analyzer .student-class-cell{width:46px;min-width:46px;max-width:46px}
.teacher-grade-analyzer .student-number-head,.teacher-grade-analyzer .student-number-cell{width:48px;min-width:48px;max-width:48px}
.teacher-grade-analyzer .score-head,.teacher-grade-analyzer .score-cell{width:70px;min-width:64px;max-width:78px;font-variant-numeric:tabular-nums}
.teacher-grade-analyzer .rank-head,.teacher-grade-analyzer .rank-cell{width:70px;min-width:66px;max-width:82px}
.teacher-grade-analyzer .grade-head{width:76px}.teacher-grade-analyzer .achievement-head{width:78px}.teacher-grade-analyzer .status-head{width:108px}
.teacher-grade-analyzer .teacher-grade-weight-row{min-width:0}
.teacher-grade-analyzer .teacher-grade-weight-row .performance-area-name{min-width:0}
.teacher-grade-analyzer .teacher-grade-weight-row .performance-area-name b{display:block;max-width:100%;white-space:normal;word-break:keep-all;overflow-wrap:anywhere}

.teacher-grade-analyzer .performance-area-row{align-items:flex-start!important}
.teacher-grade-analyzer .performance-area-name{padding-right:8px;overflow:visible!important}
.teacher-grade-analyzer .performance-area-name b{max-width:100%!important;overflow:visible!important;text-overflow:clip!important;white-space:normal!important;word-break:keep-all;overflow-wrap:anywhere;line-height:1.38}
.teacher-grade-analyzer .planned-written-row,.teacher-grade-analyzer .planned-performance-row{display:grid!important;grid-template-columns:minmax(0,1fr)!important;gap:8px!important;border:1px dashed #bcd0e5!important;border-radius:11px;padding:10px!important;margin-top:7px;background:#f4f9fe}
.teacher-grade-analyzer .planned-written-name,.teacher-grade-analyzer .planned-performance-name{display:grid;gap:2px;min-width:0!important;overflow:visible!important}
.teacher-grade-analyzer .planned-written-name input,.teacher-grade-analyzer .planned-performance-name input{width:100%;min-width:0;border:1px solid #c5d5e7;border-radius:8px;background:#fff;padding:7px 9px;color:#315d90;font-size:12px;font-weight:900}
.teacher-grade-analyzer .planned-written-row>span:last-child,.teacher-grade-analyzer .planned-performance-row>span:last-child{width:100%;justify-content:flex-end;flex-wrap:wrap}
.teacher-grade-analyzer .planned-written-row input[type="number"],.teacher-grade-analyzer .planned-performance-row input[type="number"]{width:72px}
.teacher-grade-analyzer .teacher-grade-workspace-browser>div:first-child{display:grid;gap:3px;min-width:210px;flex:1 1 230px}
.teacher-grade-analyzer .tg-ws-tabs{flex:1 1 100%;display:flex;flex-wrap:wrap;align-items:center;gap:7px;padding-top:9px;border-top:1px dashed var(--kdn-line,#d6e0ec)}
.teacher-grade-analyzer .tg-ws-tabs-label{min-width:56px;font-size:11px;font-weight:850;color:var(--kdn-muted,#738196);margin-right:2px}
.teacher-grade-analyzer .tg-ws-tab{display:inline-flex;align-items:center;gap:6px;min-height:42px;padding:4px 7px 4px 4px;border:1px solid var(--kdn-control-line,#d3deeb);border-radius:12px;background:var(--kdn-surface,#fff)}
.teacher-grade-analyzer .tg-ws-tab.is-on{border-color:var(--kdn-accent,#d4541a);box-shadow:0 0 0 2px color-mix(in srgb,var(--kdn-accent,#d4541a) 18%,transparent);background:var(--kdn-accent-soft,#fff7f2)}
.teacher-grade-analyzer .tg-ws-tabs.is-view .tg-ws-tab{background:var(--kdn-surface-2,#f6f8fb);border-style:dashed}
.teacher-grade-analyzer .tg-ws-tabs.is-view .tg-ws-tab.is-on{border-style:solid;background:var(--kdn-accent-soft,#fff7f2)}
.teacher-grade-analyzer .tg-ws-open{display:grid;gap:1px;padding:3px 8px;border:0;background:transparent;text-align:left;cursor:pointer;font:inherit}
.teacher-grade-analyzer .tg-ws-open b{font-size:13px;font-weight:900;color:var(--kdn-ink,#24364f);white-space:nowrap}
.teacher-grade-analyzer .tg-ws-open small{font-size:10.5px;font-weight:700;color:var(--kdn-muted,#7a8698);white-space:nowrap}
.teacher-grade-analyzer .tg-ws-badges{display:inline-flex;gap:4px}
.teacher-grade-analyzer .tg-ws-badge{display:inline-flex;align-items:center;gap:2px;height:22px;padding:0 4px 0 7px;border-radius:99px;font-size:10.5px;font-weight:850}
.teacher-grade-analyzer .tg-ws-badge.is-local{background:color-mix(in srgb,#e08a3c 16%,transparent);color:#b0601f}
.teacher-grade-analyzer .tg-ws-badge.is-shared{background:color-mix(in srgb,#3b78c0 16%,transparent);color:#3a6ea8}
.teacher-grade-analyzer .tg-ws-badge button{width:16px;height:16px;display:grid;place-items:center;border:0;border-radius:99px;background:transparent;color:inherit;font-size:13px;line-height:1;cursor:pointer;opacity:.6}
.teacher-grade-analyzer .tg-ws-badge button:hover{opacity:1;background:rgba(0,0,0,.08)}
.teacher-grade-analyzer .teacher-grade-workspace-browser>div:first-child b{font-size:13px;color:#2e435e}
.teacher-grade-analyzer .teacher-grade-workspace-browser>div:first-child span{font-size:10.5px;color:#738196;font-weight:700;line-height:1.4}.teacher-grade-analyzer .minimum-course-rule{white-space:normal}.teacher-grade-analyzer .minimum-course-rule>span:last-child{min-width:0;line-height:1.35}
.teacher-grade-analyzer table{border-collapse:separate!important;border-spacing:0;width:100%;font-family:${FONT_STACK};font-size:11.7px;line-height:1.42}
.teacher-grade-analyzer table th{position:sticky;top:0;z-index:1;padding:11px 9px;border-right:1px solid #d7e0eb;border-bottom:1px solid #cbd6e4;color:#344b67;background:#edf3f9;text-align:center;white-space:nowrap;font-size:11px;font-weight:950}
.teacher-grade-analyzer table th:last-child{border-right:0}
.teacher-grade-analyzer table td{padding:10px 9px;border-right:1px solid #e4eaf1;border-bottom:1px solid #e1e7ef;color:#314157;text-align:center;vertical-align:middle;white-space:nowrap;background:#fff}
.teacher-grade-analyzer table td:last-child{border-right:0}
.teacher-grade-analyzer table tbody tr:nth-child(even) td{background:#fbfcfe}
.teacher-grade-analyzer table tbody tr:hover td{background:#f2f7fd}
.teacher-grade-analyzer .student-id-cell,.teacher-grade-analyzer .student-name-cell,.teacher-grade-analyzer .student-class-cell,.teacher-grade-analyzer .student-number-cell{text-align:center!important}
.teacher-grade-analyzer .student-id-cell b{font-variant-numeric:tabular-nums;color:#315d90}
.teacher-grade-analyzer .student-name-cell b{font-size:12px;color:#24384f}
.teacher-grade-analyzer .teacher-grade-analyzer-search-input{width:100%;min-width:0;border:0;outline:0;color:#27394f;background:transparent;font-size:12.5px;font-weight:750;padding:0}
.teacher-grade-analyzer .teacher-grade-analyzer-search-input::placeholder{color:#9aa6b5;font-weight:650}
.teacher-grade-analyzer .teacher-grade-tie-student>div>div{display:flex;gap:4px}
.teacher-grade-analyzer .teacher-grade-tie-student>div label{display:inline-flex;align-items:center;gap:2px}
.teacher-grade-analyzer .teacher-grade-tie-student>div input[type="number"]{width:47px;padding:5px}
.teacher-grade-analyzer details summary::-webkit-details-marker{display:none}

.teacher-grade-analyzer .grade-cutoff-table-wrap{width:100%;overflow-x:auto;border:1px solid #d9e3ee;border-radius:12px}
.teacher-grade-analyzer .grade-cutoff-table{width:100%;border-collapse:collapse;min-width:430px}
.teacher-grade-analyzer .grade-cutoff-table th{padding:8px 7px;background:#f1f5f9;color:#52657c;font-size:10px;font-weight:900;border-bottom:1px solid #d8e1eb}
.teacher-grade-analyzer .grade-cutoff-table td{padding:8px 7px;text-align:center;font-size:11px;border-bottom:1px solid #e7edf3}
.teacher-grade-analyzer .grade-cutoff-table tr:last-child td{border-bottom:0}
.teacher-grade-analyzer .grade-cutoff-table .grade-cutoff-text{font-size:13px;color:#183f6a;font-weight:950;font-variant-numeric:tabular-nums}
.teacher-grade-analyzer .achievement-donut-layout{display:grid;grid-template-columns:150px minmax(0,1fr);gap:16px;align-items:center}
.teacher-grade-analyzer .achievement-donut{width:138px;height:138px;border-radius:50%;display:grid;place-items:center;box-shadow:inset 0 0 0 1px rgba(44,63,89,.08)}
.teacher-grade-analyzer .achievement-donut>div{width:83px;height:83px;border-radius:50%;display:grid;place-content:center;text-align:center;background:#fff;box-shadow:0 4px 14px rgba(47,70,103,.12)}
.teacher-grade-analyzer .achievement-donut b{font-size:18px;color:#263f5e;font-weight:950}.teacher-grade-analyzer .achievement-donut span{font-size:9px;color:#8090a3;font-weight:800}
.teacher-grade-analyzer .achievement-donut-legend{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:7px}
.teacher-grade-analyzer .achievement-donut-legend>div{display:grid;grid-template-columns:10px 32px 1fr;gap:6px;align-items:center;padding:7px 8px;border:1px solid #e1e7ee;border-radius:9px;background:#fafbfd;font-size:10.5px}
.teacher-grade-analyzer .achievement-donut-legend i{width:9px;height:9px;border-radius:50%}.teacher-grade-analyzer .achievement-donut-legend b{text-align:right;font-size:10px;color:#344b67}
.teacher-grade-analyzer .teacher-grade-data-management label{display:grid;gap:5px;color:#65758a;font-size:10px;font-weight:900}.teacher-grade-analyzer .teacher-grade-data-management select{min-height:38px;border:1px solid #d1dce8;border-radius:9px;padding:7px 9px;background:#fff;color:#344a63;font-weight:850}
.teacher-grade-analyzer .teacher-grade-data-management article small{color:#7d8998;font-size:9.8px;line-height:1.45}.teacher-grade-analyzer .teacher-grade-data-management article>div:nth-child(2)>span{padding:4px 7px;border-radius:999px;background:#f1f4f8;color:#5e6f82;font-size:9.5px;font-weight:850}
@media(max-width:760px){.teacher-grade-analyzer .achievement-donut-layout{grid-template-columns:1fr;justify-items:center}.teacher-grade-analyzer .achievement-donut-legend{width:100%}}
@media(max-width:1180px){.teacher-grade-analyzer .teacher-grade-tie-student{grid-template-columns:minmax(150px,1fr) minmax(180px,1fr)!important}.teacher-grade-analyzer .teacher-grade-tie-student>label:last-child{grid-column:1/-1!important}}
@media(max-width:980px){.teacher-grade-analyzer .teacher-grade-hero{grid-template-columns:1fr!important}.teacher-grade-analyzer .teacher-grade-hero-actions{justify-content:flex-start!important;max-width:none!important}.teacher-grade-analyzer .teacher-grade-workspace-browser{align-items:stretch!important}.teacher-grade-analyzer .teacher-grade-workspace-browser>select{flex:1 1 260px!important}}
@media(max-width:720px){.teacher-grade-analyzer .teacher-grade-tie-student{grid-template-columns:1fr 1fr}.teacher-grade-analyzer .teacher-grade-workspace-browser{grid-template-columns:1fr!important}.teacher-grade-analyzer .teacher-grade-weight-row{grid-template-columns:1fr!important;align-items:flex-start!important;gap:8px!important}.teacher-grade-analyzer .teacher-grade-weight-row>span:last-child{width:100%;justify-content:flex-end}}

.teacher-grade-analyzer .teacher-grade-setting-caption{display:block!important;max-width:230px;margin-top:6px!important;color:#6f7f93!important;font-size:10.5px!important;font-weight:700!important;line-height:1.62!important;white-space:normal!important;word-break:keep-all!important}
.teacher-grade-analyzer .teacher-grade-setting-card{overflow:hidden}.teacher-grade-analyzer .teacher-grade-setting-card .teacher-grade-weight-row:last-of-type{border-bottom-color:#dce6f0}.teacher-grade-analyzer .teacher-grade-weight-row>span:first-child>b{font-size:12.2px;line-height:1.5!important}.teacher-grade-analyzer .teacher-grade-weight-row>span:first-child>small{margin-top:5px!important;line-height:1.5!important}.teacher-grade-analyzer .performance-area-row .performance-area-name{padding-right:4px}.teacher-grade-analyzer .performance-area-row .performance-area-name b{letter-spacing:-.035em}.teacher-grade-analyzer .planned-performance-textarea{line-height:1.5!important}.teacher-grade-analyzer .teacher-grade-subtotal>small{line-height:1.45!important;color:#7a8899!important}.teacher-grade-analyzer .criteria-setting-card .teacher-grade-setting-caption{max-width:none}
.teacher-grade-analyzer .grade-target-count{display:block;color:#7a8797;font-size:9.2px;font-weight:750}
.teacher-grade-analyzer .grade-cutoff-text{display:block;margin-top:2px;color:#173f70;font-size:11.2px;font-weight:950;letter-spacing:-.03em}
.teacher-grade-analyzer .teacher-grade-distribution-row{border-top:3px solid #91a9c3!important}
.teacher-grade-analyzer .teacher-grade-distribution-row:first-child{border-top-color:#292621!important}
.teacher-grade-analyzer .performance-area-name b{font-size:clamp(10px,1.05vw,12px)!important;line-height:1.42!important}
@media(max-width:760px){.teacher-grade-analyzer .setting-caption-break{display:none}}

.teacher-grade-analyzer .student-score-edit-launch{display:inline-flex;align-items:center;justify-content:center;gap:5px;min-height:38px;border:1px solid #b8cbe0;border-radius:10px;padding:7px 11px;background:#eef5fc;color:#315f92;font-size:11px;font-weight:900;white-space:nowrap;cursor:pointer}
.teacher-grade-analyzer .student-row-edit{border:1px solid #cbd8e7;border-radius:8px;padding:5px 8px;background:#fff;color:#315f92;font-size:10px;font-weight:900;cursor:pointer}
.teacher-grade-analyzer .edit-head{width:58px;min-width:58px}.teacher-grade-analyzer .performance-score-head,.teacher-grade-analyzer .performance-score-cell{width:108px;min-width:100px;max-width:118px}
.teacher-grade-analyzer .performance-score-cell b{display:block}.teacher-grade-analyzer .performance-score-cell small{display:block;max-width:100%;white-space:normal!important;overflow-wrap:anywhere;word-break:break-word;line-height:1.28!important;font-size:9px!important}
.teacher-grade-analyzer .is-excluded-student td{background:#f6f4f1!important;color:#8a8175!important}.teacher-grade-analyzer .enrollment-status-badge{display:inline-flex;align-items:center;justify-content:center;border-radius:999px;padding:5px 8px;background:#eee8df;color:#7a5b42;font-size:9.5px;font-weight:900;white-space:nowrap}
.student-score-editor-overlay{position:fixed;inset:0;z-index:9999;display:grid;place-items:center;padding:18px;background:rgba(25,35,48,.42);backdrop-filter:blur(3px)}
.student-score-editor{width:min(760px,96vw);max-height:90vh;overflow:auto;border-radius:18px;background:#fff;box-shadow:0 24px 70px rgba(28,42,62,.28);padding:18px;font-family:${FONT_STACK};color:#27384d}
.student-score-editor-head{display:flex;justify-content:space-between;align-items:flex-start;gap:12px;padding-bottom:12px;border-bottom:1px solid #e1e7ee}.student-score-editor-head>div{display:grid;gap:3px}.student-score-editor-head b{font-size:18px}.student-score-editor-head span{font-size:11px;color:#728196;font-weight:700}.student-score-editor-head>button{width:34px;height:34px;border:1px solid #d7e0ea;border-radius:10px;background:#fff;color:#6f7d8f;font-size:22px;cursor:pointer}
.student-score-editor-grid{display:grid;gap:10px}.student-score-editor-grid.identity{grid-template-columns:1.2fr 1.4fr .7fr .7fr 1fr;margin-top:14px}.student-score-editor-grid.scores{grid-template-columns:repeat(3,minmax(0,1fr));margin-top:9px}.student-score-editor label{display:grid;gap:5px;min-width:0}.student-score-editor label>span{font-size:10.5px;font-weight:900;color:#586b82}.student-score-editor label small{display:block;margin-top:2px;font-size:8.8px;color:#8b97a7}.student-score-editor input,.student-score-editor select{width:100%;min-width:0;min-height:38px;border:1px solid #ced8e5;border-radius:9px;padding:7px 9px;background:#fff;color:#27384d;font-size:11.5px;font-weight:800;outline:none}.student-score-editor-section{margin-top:14px;padding:12px;border:1px solid #e0e7ef;border-radius:12px;background:#f9fbfd}.student-score-editor-section>b{font-size:13px}.student-score-editor-actions{display:flex;align-items:center;gap:8px;margin-top:14px}.student-score-editor-actions>span{flex:1}.student-score-editor-actions button{min-height:38px;border:1px solid #ced9e6;border-radius:10px;padding:8px 13px;background:#fff;color:#536579;font-weight:900;cursor:pointer}.student-score-editor-actions .save{background:#315f92;border-color:#315f92;color:#fff}.student-score-editor-actions .reset{color:#a24a3f;border-color:#efc8c1;background:#fff6f4}.student-score-editor-note{margin:10px 0 0;color:#7a8796;font-size:10px;font-weight:700;line-height:1.45}
.student-score-recog-wrap{display:grid;gap:6px;align-content:start;min-width:0}.student-score-recog-wrap.is-on{padding:8px;border-radius:11px;background:#f5f3ff;border:1px solid #ddd6fe}
.student-score-editor label.student-score-recog{display:flex;align-items:center;gap:6px;font-size:12px;font-weight:800;color:#5b21b6;cursor:pointer}
.student-score-editor label.student-score-recog input{width:16px;height:16px;min-height:0;padding:0;margin:0;accent-color:#7c3aed}
.student-score-recog-helper{display:flex;flex-wrap:wrap;align-items:center;gap:5px;font-size:11.5px;font-weight:700;color:#4c4a63}
.student-score-editor .student-score-recog-helper input{width:58px;min-height:30px;padding:4px 6px;text-align:center}
.student-score-recog-helper button{min-height:30px;padding:0 10px;border-radius:8px;border:1px solid #c4b5fd;background:#fff;color:#5b21b6;font-weight:800;font-size:11.5px;cursor:pointer}
.student-score-recog-helper button:disabled{opacity:.5;cursor:not-allowed}.student-score-recog-helper small{flex-basis:100%;font-size:10.5px;color:#7a7894}
.kdn-recog{display:inline-block;margin-left:6px;padding:1px 7px;border-radius:6px;background:#ede9fe;color:#5b21b6;font-style:normal;font-size:11px;font-weight:800;white-space:nowrap;vertical-align:middle}
.kdn-recog-btn{margin-left:6px;padding:2px 8px;border-radius:7px;border:1px solid #c4b5fd;background:#fff;color:#5b21b6;font-size:11px;font-weight:800;cursor:pointer}
.teacher-grade-analyzer .achievement-donut-layout{grid-template-columns:126px minmax(0,1fr)!important;gap:14px!important}.teacher-grade-analyzer .achievement-donut{width:120px!important;height:120px!important}.teacher-grade-analyzer .achievement-donut>div{width:72px!important;height:72px!important}.teacher-grade-analyzer .achievement-donut b{font-size:17px!important}.teacher-grade-analyzer .achievement-donut-legend{display:grid!important;grid-template-columns:repeat(2,minmax(0,1fr))!important;gap:7px!important;align-content:center}.teacher-grade-analyzer .achievement-donut-legend>div{grid-template-columns:10px 22px 1fr auto!important;gap:6px!important;padding:8px 9px!important;min-width:0}.teacher-grade-analyzer .achievement-donut-legend>div b{text-align:right!important;font-size:11px!important}.teacher-grade-analyzer .achievement-donut-legend>div small{margin:0!important;font-size:9px!important;color:#7c8a9d!important}.teacher-grade-analyzer .achievement-legend-label{font-weight:950;color:#334a65}
@media(max-width:760px){.student-score-editor-grid.identity{grid-template-columns:1fr 1fr}.student-score-editor-grid.scores{grid-template-columns:1fr 1fr}.teacher-grade-analyzer .achievement-donut-legend{grid-template-columns:1fr!important}}

/* Ver16: 결과 요약 및 성취도 시각화 정돈 */
.teacher-grade-analyzer .teacher-grade-metric-card{justify-items:center;text-align:center;padding:13px 12px!important;min-height:88px!important}
.teacher-grade-analyzer .teacher-grade-metric-card>span{font-size:11.3px!important;line-height:1.25;font-weight:900!important}
.teacher-grade-analyzer .teacher-grade-metric-card>strong{font-size:20px!important;line-height:1.05!important}
.teacher-grade-analyzer .teacher-grade-metric-card>small{font-size:10px!important;line-height:1.35!important;text-align:center}
.teacher-grade-analyzer .achievement-donut-shell{display:grid;grid-template-rows:minmax(132px,1fr) auto;gap:12px;min-height:0;height:calc(100% - 28px)}
.teacher-grade-analyzer .achievement-donut-layout{align-items:center!important;min-height:132px}
.teacher-grade-analyzer .achievement-cut-guide{display:grid;grid-template-columns:auto minmax(0,1fr);gap:10px;align-items:center;padding:10px 11px;border-radius:11px;background:#f6f8fb;border:1px solid #e0e6ee}
.teacher-grade-analyzer .achievement-cut-guide>strong{font-size:10.5px;color:#51657e;white-space:nowrap}
.teacher-grade-analyzer .achievement-cut-guide>div{display:flex;gap:6px;flex-wrap:wrap;min-width:0}
.teacher-grade-analyzer .achievement-cut-guide span{display:inline-flex;align-items:center;gap:4px;padding:5px 7px;border-radius:8px;background:#fff;border:1px solid #dde4ec;white-space:nowrap}
.teacher-grade-analyzer .achievement-cut-guide b{font-size:10px;color:#294a70}.teacher-grade-analyzer .achievement-cut-guide small{margin:0!important;font-size:9px!important;color:#748398!important}
.teacher-grade-analyzer .teacher-grade-result-table .student-id-cell,.teacher-grade-analyzer .teacher-grade-result-table .student-name-cell,.teacher-grade-analyzer .teacher-grade-result-table .student-class-cell,.teacher-grade-analyzer .teacher-grade-result-table .student-number-cell{text-align:center!important}
@media(max-width:760px){.teacher-grade-analyzer .achievement-cut-guide{grid-template-columns:1fr}.teacher-grade-analyzer .achievement-cut-guide>div{display:grid;grid-template-columns:repeat(2,minmax(0,1fr))}.teacher-grade-analyzer .achievement-cut-guide span{justify-content:space-between}}

.neis-download-guide{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;margin:12px 0 14px}.neis-download-guide article{display:grid;grid-template-columns:72px minmax(0,1fr);align-items:center;gap:11px;min-width:0;padding:11px 13px;border:1px solid #d8e2ee;border-radius:12px;background:#f8fbff}.neis-download-guide article>span{display:inline-flex;align-items:center;justify-content:center;min-height:34px;border-radius:9px;background:#e8f1fb;color:#2f5f93;font-size:11px;font-weight:950;white-space:nowrap}.neis-download-guide article>div{display:grid;gap:3px;min-width:0}.neis-download-guide b{font-size:11.5px;line-height:1.35;color:#283d56}.neis-download-guide p{margin:0;font-size:10px;line-height:1.45;color:#6d7d90;font-weight:750;word-break:keep-all;overflow-wrap:anywhere}
@media(max-width:760px){.neis-download-guide{grid-template-columns:1fr}.neis-download-guide article{grid-template-columns:66px minmax(0,1fr);padding:10px}.neis-download-guide b{font-size:10.8px}.neis-download-guide p{font-size:9.5px}}

`;


const ui = {
  root: { fontFamily: FONT_STACK, display: "grid", gap: 16 },
  hero: { display: "grid", gridTemplateColumns: "minmax(0,1fr) auto", gap: 18, alignItems: "center", padding: "18px 22px", borderRadius: 20, color: "#fff", background: "linear-gradient(135deg,#6f493f 0%,#8a5b4c 52%,#9d7059 100%)", boxShadow: "0 14px 32px rgba(112,70,57,.20)" },
  eyebrow: { fontSize: 12, fontWeight: 900, letterSpacing: ".04em", opacity: .78 },
  heroTitle: { margin: "4px 0 4px", fontSize: 21, lineHeight: 1.2, letterSpacing: "-.04em", wordBreak: "keep-all" },
  heroDescription: { margin: 0, fontSize: 12.2, lineHeight: 1.45, opacity: .9, wordBreak: "keep-all" },
  heroActions: { display: "flex", gap: 7, flexWrap: "wrap", justifyContent: "flex-end", maxWidth: 390 },
  moduleTabs:{display:"flex",gap:7,padding:5,border:"1px solid #ded5cf",borderRadius:13,background:"#fffaf7",width:"fit-content",maxWidth:"100%"},
  moduleTab:{display:"inline-flex",alignItems:"center",gap:6,border:"1px solid transparent",borderRadius:9,padding:"8px 12px",color:"#78675d",background:"transparent",fontFamily:FONT_STACK,fontSize:11.5,fontWeight:900,cursor:"pointer"},
  moduleTabActive:{color:"#fff",background:"#8a5c4b",borderColor:"#8a5c4b",boxShadow:"0 5px 13px rgba(138,92,75,.2)"},
  lightButton: { display: "inline-flex", alignItems: "center", gap: 6, border: "1px solid rgba(255,255,255,.35)", borderRadius: 10, padding: "9px 12px", color: "#fff", background: "rgba(255,255,255,.13)", fontFamily: FONT_STACK, fontWeight: 850, cursor: "pointer" },
  publishButton: { display: "inline-flex", alignItems: "center", gap: 6, border: "1px solid #fff", borderRadius: 10, padding: "9px 12px", color: "#315d90", background: "#fff", fontFamily: FONT_STACK, fontWeight: 900, cursor: "pointer" },
  workspaceBrowser: { display:"flex", flexWrap:"wrap", gap:9, alignItems:"center", padding:"11px 13px", border:"1px solid #dbe4f0", borderRadius:14, background:"#f8fbff", boxShadow:"0 6px 18px rgba(55,72,110,.05)" },
  saveTypeLegend:{display:"flex",gap:8,alignItems:"center",fontSize:9.8,color:"#718096",fontWeight:850},
  localDot:{display:"inline-block",width:8,height:8,borderRadius:"50%",background:"#d58f54",marginRight:4},sharedDot:{display:"inline-block",width:8,height:8,borderRadius:"50%",background:"#4f7fae",marginRight:4},
  workspaceIntro: { display:"grid", gap:3, minWidth:210, flex:"1 1 230px" },
  workspaceSelect: { minWidth:260, flex:"2 1 340px", border:"1px solid #cfdbe9", borderRadius:10, padding:"9px 11px", background:"#fff", color:"#34465d", fontFamily:FONT_STACK, fontWeight:800 },
  subjectSelect: { minWidth:150, flex:"0 1 190px", border:"1px solid #cfdbe9", borderRadius:10, padding:"9px 11px", background:"#fff", color:"#315d90", fontFamily:FONT_STACK, fontWeight:900 },
  subjectInput: { minWidth:170, flex:"0 1 210px", border:"1px solid #cfdbe9", borderRadius:10, padding:"9px 11px", background:"#fff", color:"#315d90", fontFamily:FONT_STACK, fontWeight:900, outline:"none" },
  adminEditBadge: { display:"inline-flex", alignItems:"center", minHeight:38, borderRadius:999, padding:"7px 10px", color:"#315d90", background:"#eaf3fc", border:"1px solid #c4d7eb", fontSize:10.5, fontWeight:950, whiteSpace:"nowrap" },
  secondaryButton: { border:"1px solid #cfdbe9", borderRadius:10, padding:"9px 11px", color:"#42617f", background:"#fff", fontFamily:FONT_STACK, fontWeight:850, cursor:"pointer", whiteSpace:"nowrap" },
  deleteWorkspaceButton: { border:"1px solid #e6c9c5", borderRadius:10, padding:"9px 11px", color:"#9b493f", background:"#fff7f5", fontFamily:FONT_STACK, fontWeight:850, cursor:"pointer", whiteSpace:"nowrap" },
  readOnlyBadge: { borderRadius:999, padding:"6px 9px", color:"#79591e", background:"#fff6df", border:"1px solid #ead2a2", fontSize:10.5, fontWeight:900 },
  collaborationBadge: { borderRadius:999, padding:"6px 9px", color:"#276044", background:"#eaf7ef", border:"1px solid #bfdfcb", fontSize:10.5, fontWeight:900, maxWidth:260, overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap" },
  section: { border: "1px solid #dde4ef", borderRadius: 18, background: "#fff", padding: 18, boxShadow: "0 8px 24px rgba(55,72,110,.06)" },
  sectionHeader: { display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12, marginBottom: 14, flexWrap: "wrap" },
  stepBadge: { width: 26, height: 26, borderRadius: 9, display: "inline-flex", justifyContent: "center", alignItems: "center", marginRight: 9, color: "#fff", background: "#3568a3", fontSize: 12, fontWeight: 900 },
  sectionTitle: { fontSize: 16.5, letterSpacing: "-.025em" },
  sectionHint: { margin: "5px 0 0 35px", color: "#7c8798", fontSize: 11.5 },
  contextBadge: { border: "1px solid #cbd9ec", borderRadius: 999, padding: "7px 11px", color: "#315d90", background: "#f3f7fc", fontSize: 11.5, fontWeight: 850 },
  uploadGrid: { display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(300px,1fr))", gap: 12 },
  uploadCard: { display: "flex", alignItems: "center", gap: 12, border: "1px dashed #bfcde0", borderRadius: 14, padding: 14, background: "#f8fbff" },
  uploadIcon: { width: 40, height: 40, borderRadius: 12, display: "flex", alignItems: "center", justifyContent: "center", color: "#3568a3", background: "#e8f1fb" },
  uploadTitle: { display: "flex", alignItems: "center", gap: 7, fontWeight: 900, fontSize: 14 },
  primaryButton: { display: "inline-flex", alignItems: "center", gap: 5, flex: "0 0 auto", border: 0, borderRadius: 10, padding: "9px 11px", color: "#fff", background: "#3568a3", fontFamily: FONT_STACK, fontWeight: 850, cursor: "pointer" },
  messageList: { display: "grid", gap: 5, marginTop: 12 },
  message: { display: "flex", gap: 7, alignItems: "center", borderRadius: 9, padding: "7px 9px", fontSize: 11.5 },
  messageOk: { color: "#28633f", background: "#eff9f2", border: "1px solid #c8e7d1" },
  messageWarn: { color: "#8a5f14", background: "#fff8e8", border: "1px solid #efd99e" },
  messageError: { color: "#a23a32", background: "#fff1ef", border: "1px solid #efc4c0" },
  settingsGrid: { display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(292px,1fr))", gap: 16, alignItems: "stretch" },
  settingCard: { minWidth: 0, border: "1px solid #d7e2ee", borderRadius: 17, padding: "18px 17px", background: "linear-gradient(180deg,#ffffff 0%,#f8fbfe 100%)", boxShadow: "0 4px 14px rgba(48,72,105,.035)" },
  settingTitleRow: { display:"flex", justifyContent:"space-between", alignItems:"flex-start", gap:14, marginBottom:14 },
  settingTitle: { marginBottom: 6, fontSize: 14.5, lineHeight: 1.3, fontWeight: 950, color: "#263b55", letterSpacing:"-.035em" },
  addAssessmentButton:{display:"inline-flex",alignItems:"center",gap:5,flex:"0 0 auto",border:"1px solid #b9cee4",borderRadius:10,padding:"8px 10px",color:"#315d90",background:"#eef6fd",fontWeight:900,fontSize:10.8,cursor:"pointer",whiteSpace:"nowrap"},
  weightRow: { display: "grid", gridTemplateColumns: "minmax(0,1fr) auto", gap: 16, alignItems: "center", minHeight: 60, padding: "13px 0", borderBottom: "1px solid #e3eaf2" },
  plannedWeightRow:{},
  compactScoreInput:{display:"inline-grid",gap:2,color:"#768396",fontSize:9.5,textAlign:"center"},
  percentInput: { display: "inline-flex", alignItems: "center", gap: 4, color: "#586779", fontWeight: 800 },
  weightActions: { display: "inline-flex", alignItems: "center", justifyContent: "flex-end", gap: 8, flexWrap: "wrap" },
  removeFileButton: { width: 25, height: 25, display: "inline-flex", alignItems: "center", justifyContent: "center", border: "1px solid #e4c9c5", borderRadius: 7, color: "#a74a40", background: "#fff7f5", fontSize: 16, lineHeight: 1, cursor: "pointer" },
  fileChipRow: { display: "flex", gap: 5, flexWrap: "wrap", marginBottom: 7 },
  fileChip: { border: "1px solid #cbd9e8", borderRadius: 999, padding: "4px 8px", color: "#46637f", background: "#f3f7fb", fontSize: 10.5, fontWeight: 850, cursor: "pointer" },
  subtotal: { display: "grid", gridTemplateColumns:"1fr auto", gap:"4px 12px", alignItems:"center", marginTop: 15, padding:"13px 2px 0", color: "#526174", fontSize: 12.3, borderTop:"1px solid #d9e3ed" },
  settingsHeaderActions:{display:"flex",alignItems:"center",justifyContent:"flex-end",gap:8,flexWrap:"wrap"},
  criteriaSaveButton:{display:"inline-flex",alignItems:"center",gap:6,border:"1px solid #b8cde0",borderRadius:10,padding:"8px 11px",color:"#315d6b",background:"#f3faf7",fontFamily:FONT_STACK,fontSize:11.5,fontWeight:950,cursor:"pointer"},
  totalBadge: { borderRadius: 999, padding: "7px 12px", fontWeight: 900, fontSize: 12 },
  totalBadgeOk: { color: "#28633f", background: "#eaf7ee", border: "1px solid #bddfc8" },
  totalBadgeWarn: { color: "#9a5a1e", background: "#fff5e8", border: "1px solid #efd1a2" },
  choiceGroup: { display: "grid", gap: 6, marginBottom: 10, color: "#59687a", fontSize: 11.5, fontWeight: 800 },
  toggle: { display: "flex", gap: 5, flexWrap: "wrap" },
  toggleButton: { border: "1px solid #d4deeb", borderRadius: 9, padding: "7px 10px", color: "#56677b", background: "#fff", fontFamily: FONT_STACK, fontSize: 11.5, fontWeight: 850, cursor: "pointer" },
  toggleButtonActive: { color: "#fff", background: "#3568a3", borderColor: "#3568a3", boxShadow: "0 5px 13px rgba(53,104,163,.2)" },
  manualCutNote: { marginTop: 5, borderRadius: 8, padding: "7px 8px", color: "#765b24", background: "#fff8e7", fontSize: 10.5, lineHeight: 1.45 },
  cutGrid: { display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(82px,1fr))", gap: 7, marginTop: 8 },
  ruleNote: { borderRadius: 9, padding: "9px 10px", color: "#6c5a2a", background: "#fff8e8", fontSize: 11.3, lineHeight: 1.5 },
  minimumCourseRule:{display:"grid",gridTemplateColumns:"28px minmax(0,1fr)",gap:8,alignItems:"center",marginTop:9,padding:"10px 11px",border:"1px solid #c8ddec",borderRadius:10,color:"#315d78",background:"#f0f7fc",fontSize:11.2},
  minimumCourseIcon:{width:28,height:28,display:"inline-flex",alignItems:"center",justifyContent:"center",borderRadius:8,color:"#315d90",background:"#dfeefa",flex:"0 0 auto"},
  minimumCourseCopy:{display:"grid",gap:2,minWidth:0,lineHeight:1.35},
  tieRuleBox: { display: "grid", gap: 4, marginTop: 12, border: "1px solid #d9e2ef", borderRadius: 12, padding: "11px 13px", color: "#526174", background: "#f7f9fc", fontSize: 11.5, lineHeight: 1.55 },
  roundingRuleBox: { display: "grid", gap: 4, marginTop: 8, border: "1px solid #d5e4dd", borderRadius: 12, padding: "10px 13px", color: "#456354", background: "#f3faf6", fontSize: 11.3, lineHeight: 1.5 },
  resultTabs: { display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 15, padding:"5px", border:"1px solid #e0e7f0", borderRadius:14, background:"#f7f9fc" },
  resultTab: { border: "1px solid transparent", borderRadius: 10, padding: "9px 14px", color: "#54667a", background: "transparent", fontFamily: FONT_STACK, fontSize:12, fontWeight: 900, cursor: "pointer" },
  resultTabActive: { color: "#fff", background: "#3568a3", borderColor: "#3568a3", boxShadow:"0 5px 14px rgba(53,104,163,.22)" },
  minimumResultTab:{display:"inline-flex",alignItems:"center",gap:5},
  minimumControlPanel:{display:"flex",justifyContent:"space-between",alignItems:"center",gap:14,flexWrap:"wrap",marginBottom:12,padding:"12px 14px",border:"1px solid #cdddeb",borderRadius:13,background:"linear-gradient(135deg,#f4f9fd,#f8f7fd)"},
  minimumInputRow:{display:"flex",gap:8,alignItems:"end",flexWrap:"wrap"},
  courseTypeBadge:{display:"inline-flex",width:"fit-content",borderRadius:999,padding:"4px 8px",color:"#315d90",background:"#e9f2fc",fontSize:10.5,fontWeight:950,whiteSpace:"nowrap"},
  emptyState: { minHeight: 190, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 8, color: "#7a8798", background: "#fafbfd", border: "1px dashed #d4deea", borderRadius: 14 },
  warningBanner: { display: "flex", gap: 8, alignItems: "center", marginBottom: 12, padding: "9px 11px", color: "#8a5d18", background: "#fff7e7", border: "1px solid #ead194", borderRadius: 10, fontSize: 11.8, fontWeight: 750 },
  metricGrid: { display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(135px,1fr))", gap: 10, marginBottom: 12 },
  metricCard: { display: "grid", gap: 4, alignContent:"center", minHeight:92, border: "1px solid #dbe4ee", borderRadius: 14, padding: "12px 13px", background: "linear-gradient(180deg,#fff,#f8fafc)" },
  metricDanger: { borderColor: "#edc4bd", background: "#fff6f4" },
  summaryGrid: { display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(310px,1fr))", gap: 12, marginBottom: 12 },
  summaryPanel: { border: "1px solid #d9e3ee", borderRadius: 15, padding: 14, background: "#fff", boxShadow:"0 4px 14px rgba(47,70,103,.04)" },
  summaryTitle: { display: "flex", gap: 7, alignItems: "center", marginBottom: 10, fontSize: 13.5, fontWeight: 900 },
  distributionList: { display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(118px,1fr))", gap: 7 },
  distributionRow: { display: "grid", gap: 4, alignContent:"center", minHeight:76, border:"1px solid #e6ebf1", borderRadius: 11, padding: "9px 10px", background: "#f8fafc", fontSize: 11.5 },
  gradePill: { width: "fit-content", borderRadius: 999, padding: "4px 8px", color: "#315d90", background: "#e9f2fc", fontSize: 10.5, fontWeight: 950 },
  gradePillFirst:{color:"#ffd85a",background:"#26231f",border:"1px solid #26231f"},
  quotaNote:{margin:"10px 0 0",color:"var(--kdn-muted,#5d6574)",fontSize:13,lineHeight:1.5},
  failPill: { color: "#a33b35", background: "#fdeceb" },
  riskPanel: { marginBottom:12, border:"1px solid #efc8c3", borderRadius:14, padding:12, background:"linear-gradient(135deg,#fff8f6,#fffdf9)" },
  riskPanelHead: { display:"flex", justifyContent:"space-between", gap:12, alignItems:"center", color:"#8f453a" },
  riskChips: { display:"flex", flexWrap:"wrap", gap:6, marginTop:9 },
  tieDetails: { marginBottom: 12, border: "1px solid #ead49f", borderRadius: 13, background: "#fffbf2", overflow: "hidden" },
  tieSummary: { display: "flex", justifyContent: "space-between", alignItems: "center", padding: "10px 12px", cursor: "pointer", color: "#73511c", fontSize: 12.5, fontWeight: 900 },
  tieBody: { padding: "0 12px 12px", color: "#725f3c", fontSize: 11.5 },
  tieGroup: { marginTop: 9, border: "1px solid #eadcbc", borderRadius: 10, padding: 9, background: "#fff" },
  tieGroupTitle: { marginBottom: 7, fontWeight: 900 },
  tieStudent: { display: "grid", gridTemplateColumns: "minmax(145px,.85fr) minmax(185px,1fr) minmax(185px,1fr) minmax(150px,.72fr)", gap: 8, alignItems: "center", padding: "8px 0", borderTop: "1px solid #f0e9dc" },
  tiePriority:{display:"grid",gap:4,color:"#735f3e",fontSize:10.5},
  writtenTieStudent:{display:"grid",gridTemplateColumns:"minmax(180px,1fr) minmax(150px,220px)",gap:10,alignItems:"center",padding:"8px 0",borderTop:"1px solid #f0e9dc"},
  tieItemSet: { display: "grid", gap: 4, color: "#735f3e", fontSize: 10.5 },
  tableToolbar: { display: "flex", gap: 9, alignItems: "stretch", marginBottom: 11, flexWrap: "wrap" },
  searchBox: { flex: "1 1 300px", minHeight:46, display: "flex", gap: 10, alignItems: "center", border: "1.5px solid #c8d7e8", borderRadius: 14, padding: "7px 13px", background: "linear-gradient(180deg,#fff,#f8fbff)", boxShadow:"0 3px 10px rgba(47,75,113,.05)" },
  searchIcon:{width:30,height:30,display:"inline-flex",alignItems:"center",justifyContent:"center",borderRadius:9,color:"#3568a3",background:"#e9f2fc",flex:"0 0 auto"},
  searchField:{display:"grid",gap:1,flex:1,minWidth:0},
  searchLabel:{fontSize:9.5,color:"#7e8b9c",fontWeight:850},
  select: { minHeight:46, border: "1.5px solid #cfd9e6", borderRadius: 13, padding: "8px 12px", color:"#34485f", fontFamily: FONT_STACK, fontWeight:850, background: "#fff" },
  resultCount: { marginLeft: "auto", color: "#748195", fontSize: 11.5, fontWeight: 800 },
  tableScroll: { overflowX: "auto", border: "1px solid #cfd9e5", borderRadius: 14, background:"#fff", boxShadow:"0 5px 16px rgba(47,70,103,.04)" },
  table: { width: "100%", minWidth: 860, borderCollapse: "separate", borderSpacing:0, fontSize: 11.5, fontFamily: FONT_STACK, tableLayout:"auto" },
  incompleteRow: { background: "#fff8f6" },
  tableGrade: { display: "inline-flex", minWidth: 46, justifyContent: "center", borderRadius: 999, padding: "5px 8px", color: "#315d90", background: "#e8f1fb", border:"1px solid #cbdced", fontWeight: 950, whiteSpace:"nowrap" },
  firstGradeMark: { display:"inline-flex", minWidth:46, alignItems:"center", justifyContent:"center", borderRadius:999, padding:"5px 8px", color:"#ffd85a", background:"#26231f", border:"1px solid #26231f", fontWeight:950, whiteSpace:"nowrap", boxShadow:"0 3px 8px rgba(38,35,31,.14)" },
  achievementBadge: { display: "inline-flex", borderRadius: 999, padding: "4px 7px", color: "#28633f", background: "#eaf7ee", fontWeight: 900 },
  achievementFail: { color: "#a23b34", background: "#fdeceb" },
  okText: { display: "inline-flex", gap: 4, alignItems: "center", color: "#327046", fontWeight: 800 },
  warnText: { color: "#a14935", fontSize: 10.5, fontWeight: 750 },
  failText:{color:"#a33b35",fontWeight:900},
  notApplicable:{color:"#68778a",background:"#eef1f5",borderRadius:999,padding:"4px 7px",fontSize:10.5,fontWeight:850},
  attendanceOk:{color:"#28633f",background:"#eaf7ee",borderRadius:999,padding:"4px 7px",fontSize:10.5,fontWeight:900},
  checkPill:{color:"#5f6875",background:"#eef1f5",borderRadius:999,padding:"4px 7px",fontSize:10.5,fontWeight:900},
  missingStack:{display:"grid",gap:3,whiteSpace:"normal"},
  minimumStatusBadge:{display:"inline-flex",borderRadius:999,padding:"5px 8px",fontSize:10.5,fontWeight:950,whiteSpace:"nowrap"},
  minimumStatusFail:{color:"#a23b34",background:"#fdeceb"},minimumStatusRisk:{color:"#8a5d18",background:"#fff4dc"},minimumStatusReached:{color:"#28633f",background:"#eaf7ee"},minimumStatusCheck:{color:"#5f6875",background:"#eef1f5"},
  minimumFailRow:{background:"#fff5f3"},minimumRiskRow:{background:"#fffbf1"},
  printButton:{display:"inline-flex",alignItems:"center",gap:5,border:"1px solid #bfd0e3",borderRadius:10,padding:"8px 11px",color:"#315d90",background:"#f3f8fd",fontWeight:900,cursor:"pointer"},
  dataFilterCount:{display:"inline-flex",alignItems:"center",minHeight:38,fontSize:14,fontWeight:650},
  dataFilterBar:{display:"flex",alignItems:"end",gap:9,flexWrap:"wrap",marginBottom:12,padding:"10px 11px",border:"1px solid #e0e6ed",borderRadius:12,background:"#fafbfd"},
  dataManagementGrid:{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(250px,1fr))",gap:10},
  dataWorkspaceCard:{display:"grid",gap:9,padding:"13px",border:"1px solid #dbe3ec",borderRadius:13,background:"linear-gradient(180deg,#fff,#fafbfd)"},
  dataWorkspaceHead:{display:"flex",justifyContent:"space-between",alignItems:"flex-start",gap:8},
  dataWorkspaceMeta:{display:"flex",gap:5,flexWrap:"wrap"},
  localSourceBadge:{display:"inline-flex",marginRight:6,padding:"3px 6px",borderRadius:999,color:"#8a5a31",background:"#fff1e5",fontSize:9,fontWeight:950},
  sharedSourceBadge:{display:"inline-flex",marginRight:6,padding:"3px 6px",borderRadius:999,color:"#315d90",background:"#e8f1fb",fontSize:9,fontWeight:950},
  iconDangerButton:{display:"inline-flex",alignItems:"center",justifyContent:"center",width:31,height:31,border:"1px solid #e5c7c0",borderRadius:9,color:"#a34b3f",background:"#fff7f5",cursor:"pointer"},
  dangerOutlineButton:{display:"inline-flex",alignItems:"center",gap:6,border:"1px solid #dfb9b1",borderRadius:10,padding:"8px 10px",color:"#9d463b",background:"#fff8f6",fontFamily:FONT_STACK,fontSize:10.5,fontWeight:900,cursor:"pointer"},
  emptyLine: { color: "#8b98a8", fontSize: 11.5, padding: "16px 2px", lineHeight:1.5 },
};
