import ToolMark from "./ToolMark.jsx";
import { reportTrendPoints } from "./studentReportTrend.js";
import ReportClassNav from "./ReportClassNav.jsx";
import { reportRooms, reportStartRoom, defaultReportSections, reportPrintTargets, minimumMark } from "./studentReportRoster.js";
import { newConsultationId, addConsultation, removeConsultation, changeFavorite } from "./admissionEdits.js";
import LoadState from "./LoadState.jsx";
import { currentStudentAccount, currentStudentAccounts, placeStudent } from "./studentAccountYear.js";
import SchoolGradeTrend from "./SchoolGradeTrend.jsx";
import StudentAccountDesk from "./StudentAccountDesk.jsx";
import "./semesterUpload.css";
import "./mockGradeDesk.css";
import GradeLinkPanel from "./GradeLinkPanel.jsx";
import { WORK_YEAR, FIRST_YEAR, localYearKey } from "./schoolYear.js";
import { assertGradeYear, assertGradeTarget, cohortSettingsIssue } from "./gradeYear.js";
import { DEFAULT_COHORT_SETTINGS, normalizeCohortSettings, cohortDataKey, legacyFor, cohortRecord as legacyCohortRecord, entryYearForGrade } from "./gradeCohorts.js";
import { CounselDesk, CounselCards, NoteBody } from "./LnCounsel.jsx";
import { useLayoutEffect } from "react";
import { GradeTrendLine, TrendLegend, countTrendDirections } from "./GradeTrendLine.jsx";
import React, { useState, useMemo, useRef, useEffect, useCallback } from "react";
import { randomInitialPassword } from "./accountSecret.js";
import { parseCombinedMinimum } from "./gradeTemplate.js";
import { MOCK_MONTH_KEYS, MOCK_MONTH_LABELS, MOCK_SUBJECTS as MOCK_SUBJECT_LIST, detectMockFormat, parseGradedMock, mockMetricReader, parseRawMock, defaultCuts, applyCuts, gradeCounts, estimateCuts, ABSOLUTE_CUTS } from "./mockImport.js";
import { ArrowRight, Search, Upload, FileSpreadsheet, Loader2, Save, FileText, ExternalLink, Trash2, BookOpen, Archive, MapPin, Printer, BarChart3, UsersRound, TrendingUp, GraduationCap, CircleAlert, CheckCircle2, Star, MessageSquare, Paperclip, Download, X, ArrowLeft, ArrowDown, ArrowUp, ChevronLeft, ChevronRight, ClipboardCheck, Grid3x3, Lightbulb, LineChart, Minus, SlidersHorizontal } from "lucide-react";
import { readStorage, updateStorage, uploadAdmissionDocument, readAdmissionDocument, deleteAdmissionPdf, diagnoseStorageConnection, diagnoseAdmissionFileBackends, uploadClassroomAttachment, deleteClassroomAttachment } from "./storage.js";
import SupportPlanButton, { useSupportPlanCount } from "./SupportPlanButton.jsx";
import DetailHero from "./DetailHero.jsx";
import "./collegeWorkspace.css";
import "./classGradeDesk.css";
import { matrixSubjectWindow } from "./classMatrixSubjects.js";
import "./admissionDesk.css";
import { CollegeTable, CollegeFold, CollegeMajor, filterCollegeRows } from "./LnCollege.jsx";
import { extractPdfFilesFromZip } from "./zipReader.js";
import { PRINT_CATEGORIES, resolveMinimumMode, reportMinimumRules, DEFAULT_REPORT_METHOD, hasReportMockGrades, initialReportOptions, filterReportSubjects, hasReportTable,
  reportBetaMissing, statisticalReportGroups } from "./studentReportPrint.js";
import { selectConversion, useConversionPreference, statisticalComparisonRow } from "./counselConversion.js";
import { loadSusiNaviBetaData } from "./susiNaviData.js";
import MinimumCatalogAdmin from './MinimumCatalogAdmin.jsx';
import minimumCatalogSeed from './minimumCatalogSeed.json';
import { normalizeMinimumCatalog } from './minimumCatalog.js';
import {favoriteAdmissionSelection,favoriteTrackKey,consultationPool,cutsForFavorite} from './favoriteAdmission.js';
import FavoritePlanPicker from "./FavoritePlanPicker.jsx";
import counselingCss from './counseling.css?raw';
import supportDecisionCss from './supportDecision.css?raw';
import themeCss from './theme.css?raw';
import CounselingAdmissionFacts from './CounselingAdmissionFacts.jsx';
import {buildCounselingFactIndex,buildSupportRouteResolver,counselingFactsForFavorite,loadRecommendedSubjectData,useStudentNaviGrade,recommendationForUnit,recommendationProgress,buildRecommendationEstimateIndexes,estimateRecommendationForUnit} from './SusiNaviBeta.jsx';
import { CutStrip, supportBandFor } from './naviVisuals.jsx';
import { GradeInsights, GradeHeatmap, ReportTrend, heatLevel } from './gradeInsights.jsx';
import GradeSimulator, { GradeSimPresetChips } from './GradeSimulator.jsx';
import { buildTermRanks } from "./classTermRanks.js";
import { classSearchScope, matchTermRows, selectedTermRows } from "./classTermChart.js";
import { ClassTermTable, makeClassRanking, classRankingSheet } from "./ClassTermTable.jsx";
import { CompareOverview, SemesterChips, printGradeComparison, COMPARE_COLORS } from './gradeCompareVisuals.jsx';
import { collectVisibleTables, columnGroups, pickColumns, writeWorkbook, printElement, tableToAoa } from './tableExport.js';
import { CounselStudentSummary, SupportPlanSlots, useSupportPlanItems, toneTileStyle } from './counselVisuals.jsx';
import { PlanSummaryPage, PLAN_SUMMARY_CSS } from './planSummaryPrint.jsx';
import { SURVEY_FORM_KEY, formCopyUrl, surveyFormScript } from './counselSurveyForm.js';
import { isNewUi, getUiMode, rawColors } from './uiMode.js';
import {recommendedCourseDisplayName} from './recommendationPresentation.js';
import {resolveAdmissionMinimum} from './admissionMinimumLink.js';
import { LayoutGrid } from 'lucide-react';
import StartPanel, { ClassStudentPicker } from './StartPanel.jsx';
import { useIsMobile } from './useMobile.js';
import { loadSupportPlan, subscribeSupportPlanChanges } from './supportPlanStore.js';
import { evaluateStoredMinimum, minimumImprovementAdvice, minimumHistorySummary, improvementAdviceText } from "./naviMinimum.js";
import MinimumCalcStrip from "./MinimumCalcStrip.jsx";
import { buildClassExamCompare, examSubjectScores, examGrades } from "./classExamCompare.js";
import TourGuide, { TourButton } from "./TourGuide.jsx";
import { SURVEY_FIELDS, SURVEY_GROUPS, parseCounselSurvey, previewCounselSurvey, applySurveyPreview, splitChoice } from "./counselSurvey.js";
import { mergeDuplicateTracks } from "./trackDedupe.js";
import { pickUnitRecords, collapseCutRows } from "./naviCutAudit.js";
import { featureAllowed, gradeHeadGrade, staffRoleOf } from "./staffPermissions.js";
import { neisCourseLoads, parseNeisClassReport } from "./neisClassReport.js";
import { admissionEligibilityInfo, SUPPORT_BAND_META } from "./admissionMetrics.js";
import {
  parseSemesterSheet,
  computeAllGroupAverages,
  computeMockExamSums,
  gradeAnalysisComment,
  inferCategory,
  inferSubjectType,
  normalizeCategory,
  getSubjectGrade,
  grade5to9,
  parseAdmissionSubjectGroups,
  subjectRawScore,
  formatRawScore,
} from "./gradeEngine.js";

let admissionCasesModulePromise = null;
function loadAdmissionCasesModule() {
  if (!admissionCasesModulePromise) {
    admissionCasesModulePromise = import("./AdmissionCases.jsx").catch(error => {
      admissionCasesModulePromise = null;
      throw error;
    });
  }
  return admissionCasesModulePromise;
}
const AdmissionCaseAnalytics = React.lazy(() => loadAdmissionCasesModule().then(module => ({ default: module.AdmissionCaseAnalytics })));
const AdmissionCaseAdmin = React.lazy(() => loadAdmissionCasesModule().then(module => ({ default: module.AdmissionCaseAdmin })));
function AdmissionCasesLoading() {
  return <LoadState title="대입 결과"/>;
}

const SEMESTER_KEYS = ["1-1", "1-2", "2-1", "2-2", "3-1", "3-2"];
const SEMESTER_LABELS = {
  "1-1": "1학년 1학기", "1-2": "1학년 2학기",
  "2-1": "2학년 1학기", "2-2": "2학년 2학기",
  "3-1": "3학년 1학기", "3-2": "3학년 2학기",
};
// 모의고사 회차·과목·원점수 파일 읽기·등급컷은 mockImport.js
const MOCK_SUBJECTS = MOCK_SUBJECT_LIST;
const CORE_MOCK_SUBJECTS = ["국어", "수학", "영어", "통합사회", "통합과학"];
const CATEGORY_GROUP_NAMES = ["국어", "영어", "수학", "사회", "과학", "기술가정/정보", "제2외국어/한문"];
const COMBINATION_GROUP_NAMES = ["전과목", "국영수사과", "국영수사", "국영수과", "국영수", "국영사", "국영과", "영수사", "영수과"];
const COMBINATION_META = {
  전과목: { color: "#2f4630", background: "#eaf2e8" },
  국영수사과: { color: "#315a9b", background: "#edf3ff" },
  국영수사: { color: "#76551b", background: "#fff4dc" },
  국영수과: { color: "#356b49", background: "#eaf7ef" },
  국영수: { color: "#5d4898", background: "#f1edff" },
  국영사: { color: "#9a4254", background: "#fff0f3" },
  국영과: { color: "#2f7770", background: "#e8f7f5" },
  영수사: { color: "#8a641d", background: "#fff5df" },
  영수과: { color: "#416a7d", background: "#edf6fa" },
};

const REPORT_BETA_GROUPS = ["전교과", "국수영사과", "국수영과", "국수영사"];
const EMPTY_FAVORITES = Object.freeze([]);
// 시간표에서 읽은 학생별 수강 과목(App.jsx collectEnrolledSubjectsByStudent). 성적 시뮬레이터가 남은 학기 과목을 자동으로 채웁니다.
const EnrolledSubjectsContext = React.createContext({});
let susiNaviViewPromise;
const loadSusiNaviView = () => susiNaviViewPromise || (susiNaviViewPromise = import("./SusiNaviBeta.jsx").catch(error => { susiNaviViewPromise = null; throw error; }));
const preloadSusiNaviView = () => { loadSusiNaviView().catch(() => {}); };
const SusiNaviBetaView = React.lazy(() => loadSusiNaviView());

const CATEGORY_META = {
  국어: { short: "국어", label: "국어", color: "#315a9b", background: "#eef3ff", row: "#f8faff" },
  영어: { short: "영어", label: "영어", color: "#9a4254", background: "#fff0f3", row: "#fff9fa" },
  수학: { short: "수학", label: "수학", color: "#5d4898", background: "#f1edff", row: "#faf8ff" },
  사회: { short: "사회", label: "사회", color: "#8a641d", background: "#fff5df", row: "#fffbf2" },
  // 1등급·성취도 A의 초록색과 겹치지 않도록 과학은 청록-파랑 계열로 구분합니다.
  과학: { short: "과학", label: "과학", color: "#176b87", background: "#e6f5fa", row: "#f3fbfd" },
  "기술가정/정보": { short: "기가/정보", label: "기가/정보", color: "#2f7770", background: "#e8f7f5", row: "#f5fbfa" },
  "제2외국어/한문": { short: "제2외국어/한문", label: "제2외국어/한문", color: "#a35f26", background: "#fff1e4", row: "#fff9f3" },
  기타: { short: "기타", label: "기타", color: "#716b5f", background: "#f1f0ec", row: "#fbfaf7" },
};

const SUBJECT_TYPE_META = {
  // 교과계열 색과 경쟁하지 않도록 채도를 낮춘 회색·청록·자주·갈색 계열을 사용합니다.
  "공통과목": { short: "공통", color: "#48545f", background: "#eef1f3", border: "#c9d0d5" },
  "일반선택": { short: "일반", color: "#3f6862", background: "#eaf2f0", border: "#bfd2ce" },
  "진로선택": { short: "진로", color: "#6d5a70", background: "#f1edf2", border: "#d4c8d5" },
  "융합선택": { short: "융합", color: "#7b604e", background: "#f4eee9", border: "#dccdc2" },
  "전문교과": { short: "전문", color: "#5a5f7b", background: "#eeeff5", border: "#cfd1df" },
  "기타": { short: "기타", color: "#66645f", background: "#f3f2ef", border: "#d8d5cf" },
};

function subjectTypeMeta(subject) {
  const type = inferSubjectType(subject?.subject, subject?.subjectType);
  return { type, ...(SUBJECT_TYPE_META[type] || SUBJECT_TYPE_META.기타) };
}

const CATEGORY_TREND_OPTIONS = ["전과목", ...CATEGORY_GROUP_NAMES];
const MOCK_TREND_OPTIONS = [...MOCK_SUBJECTS, "전과목 평균"];
const ADMISSION_REGIONS = ["미지정", "서울", "경기", "인천", "강원", "대전·세종", "충북", "충남", "광주", "전북", "전남", "대구", "경북", "부산", "울산", "경남", "제주", "기타"];
const ADMISSION_FIELD_FILTERS = ["공통", "인문", "자연", "간호"];
const ADMISSION_FIELD_META = {
  인문: { color: "#76551b", background: "#fff4dc", border: "#ead39d" },
  자연: { color: "#176b87", background: "#e6f5fa", border: "#bcdde8" },
  간호: { color: "#8a3d64", background: "#fff0f6", border: "#edc9dc" },
  공통: { color: "#5f594d", background: "#f4f2ed", border: "#ded9cd" },
};

function admissionFieldTags(row) {
  const explicit = String(row?.admissionField || row?.field || row?.series || "").trim();
  const collectTags = source => {
    const text = String(source || "")
      .replace(/간호(?:학과|학부|대학|계열)?(?:를|을|는|은)?\s*제외(?:한|하고|함)?/g, " ")
      .replace(/제외(?:한|하고|함)?[^,.;\n]{0,18}간호(?:학과|학부|대학|계열)?/g, " ")
      .replace(/\s+/g, "");
    const tags = [];
    if (/간호/.test(text)) tags.push("간호");
    if (/(인문|사회계열|상경|경영|경제|어문|문과|법학|행정|교육계열)/.test(text)) tags.push("인문");
    if (/(자연|이공|공학|과학계열|수학계열|자연과학|의약|의학|약학|수의|보건계열)/.test(text)) tags.push("자연");
    if (/(공통계열|전계열|계열공통)/.test(text)) tags.push("공통");
    return Array.from(new Set(tags));
  };

  // 계열구분 열이 있으면 학과명·비고보다 우선합니다. 예를 들어
  // "인문·자연(간호학과 제외)"를 간호 계열로 잘못 분류하지 않습니다.
  const explicitTags = collectTags(explicit);
  if (explicitTags.length) return explicitTags;

  const rawText = [row?.department, row?.track, row?.note].filter(Boolean).join(" ");
  const text = rawText
    .replace(/간호(?:학과|학부|대학|계열)?(?:를|을|는|은)?\s*제외(?:한|하고|함)?/g, " ")
    .replace(/제외(?:한|하고|함)?[^,.;\n]{0,18}간호(?:학과|학부|대학|계열)?/g, " ")
    .replace(/\s+/g, "");
  const tags = [];
  if (/간호/.test(text)) tags.push("간호");
  if (/(인문|사회계열|상경|경영|경제|어문|문과|법학|행정|교육계열)/.test(text)) tags.push("인문");
  if (/(자연|이공|공학|과학계열|수학계열|자연과학|의약|의학|약학|수의|보건계열)/.test(text)) tags.push("자연");
  if (/(공통계열|전계열|계열공통)/.test(text)) tags.push("공통");
  const unique = Array.from(new Set(tags));
  if (unique.length) return unique;

  // Ver3 이전에 "계열(학과)" 헤더를 읽지 못한 채 저장된 행도 화면에서 복구합니다.
  // 가톨릭대 지역균형은 제공 원본 기준으로 2개 영역 최저가 인문·자연,
  // 3개 영역 최저가 간호학과이므로 기존 저장 데이터도 다시 구분합니다.
  const legacyUniversity = universityKey(row?.university);
  const legacyCount = Number(row?.requiredSubjectCount);
  if (legacyUniversity === "가톨릭대" && /지역균형/.test(String(row?.track || ""))) {
    if (legacyCount >= 3) return ["간호"];
    if (legacyCount === 2) return ["인문", "자연"];
  }
  return ["공통"];
}

function AdmissionFieldBadges({ tags }) {
  const values = tags?.length ? tags : ["공통"];
  return (
    <div style={admissionFieldBadge.wrap}>
      {values.map(value => {
        const meta = ADMISSION_FIELD_META[value] || ADMISSION_FIELD_META.공통;
        return <span key={value} style={{ ...admissionFieldBadge.base, color: meta.color, background: meta.background, borderColor: meta.border }}>{value}</span>;
      })}
    </div>
  );
}

function AdmissionRegionField({ row }) {
  const region = row?.region || "미지정";
  return (
    <div style={admissionTable.regionFieldStack}>
      <span style={{ ...regionBadge, ...admissionTable.regionCompact }}>
        {region !== "미지정" && <MapPin size={8} />}{region}
      </span>
      <AdmissionFieldBadges tags={row?._fieldTags} />
    </div>
  );
}
const REGION_KEYWORDS = [
  ["서울", "서울"], ["경기", "경기"], ["인천", "인천"], ["강원", "강원"],
  ["대전", "대전·세종"], ["세종", "대전·세종"], ["충북", "충북"], ["충남", "충남"],
  ["광주", "광주"], ["전북", "전북"], ["전남", "전남"], ["대구", "대구"],
  ["경북", "경북"], ["부산", "부산"], ["울산", "울산"], ["경남", "경남"], ["제주", "제주"],
];

// 2026년까지 저장한 구형 자료에만 학번 기반 호환 조회를 허용한다.
function cohortRecord(data, entryYear, key) {
  if (WORK_YEAR === FIRST_YEAR) return legacyCohortRecord(data, entryYear, key);
  return data?.[cohortDataKey(entryYear, key)] || null;
}
function semesterCohortRecord(data, entryYear, key) {
  const scopedKey = cohortDataKey(entryYear, key);
  const scopedContainer = data?.[scopedKey];
  if (scopedContainer) return scopedContainer;
  if (WORK_YEAR > FIRST_YEAR) return null;

  const scopedKeys = Object.keys(data || {})
    .filter(value => value.startsWith(`${Number(entryYear)}:`))
    .map(value => value.split(":").slice(1).join(":"));
  if (!scopedKeys.length) return legacyFor(data, entryYear, key);

  // 입학연도별 저장이 시작된 뒤에는 아직 업로드하지 않은 '미래 학기'에
  // 예전 비분리(legacy) 데이터가 섞여 들어가면 안 됩니다.
  // 다만 최신 업로드 학기 이전의 legacy 데이터는 과거 성적 호환을 위해 유지합니다.
  const requestedIndex = SEMESTER_KEYS.indexOf(key);
  const latestScopedIndex = scopedKeys
    .map(value => SEMESTER_KEYS.indexOf(value))
    .filter(index => index >= 0)
    .reduce((max, index) => Math.max(max, index), -1);
  if (requestedIndex > latestScopedIndex) return null;
  return legacyFor(data, entryYear, key);
}
function semesterStudentRecord(data, entryYear, key, sid) {
  return semesterCohortRecord(data, entryYear, key)?.students?.[sid] || null;
}
function inferEntryYear({ studentInfo, metaRecord, sid, latestSemesterRecord, cohortSettings }) {
  // 새 학년도의 재사용 학번에 이전 학생의 메타데이터를 이어 붙이지 않는다.
  if (WORK_YEAR > FIRST_YEAR && /^[123]\d{4}$/.test(String(sid))) return WORK_YEAR - Number(String(sid)[0]) + 1;
  const direct = asNumber(studentInfo?.entryYear ?? metaRecord?.entryYear ?? latestSemesterRecord?.entryYear);
  if (direct) return direct;
  const grade = asNumber(studentInfo?.grade) ?? asNumber(String(sid || "").charAt(0)) ?? asNumber(latestSemesterRecord?.grade ?? metaRecord?.grade) ?? 1;
  const settings = normalizeCohortSettings(cohortSettings);
  const mapped = settings.cohorts.find(item => Number(item.currentGrade) === Number(grade) && item.status !== "졸업");
  return mapped?.entryYear || settings.academicYear - grade + 1;
}
function gradeForEntryYear(cohortSettings, entryYear, fallback = 2) {
  const settings = normalizeCohortSettings(cohortSettings);
  return Number(settings.cohorts.find(item => Number(item.entryYear) === Number(entryYear) && item.status !== "졸업")?.currentGrade) || Number(fallback) || 2;
}
function normalizeAdmissionTargetGrade(value, fallback = 2) {
  const grade = Number(value);
  return [1, 2, 3].includes(grade) ? grade : Number(fallback) || 2;
}
function admissionItemsForGrade(items = [], grade = 2) {
  const target = normalizeAdmissionTargetGrade(grade);
  return (items || []).filter(item => normalizeAdmissionTargetGrade(item?.targetGrade, 2) === target);
}
function mergeScopedAdmissionStorage(legacyItems = [], scopedItems = []) {
  const scoped = (scopedItems || []).flatMap((items, index) => (items || []).map(item => ({ ...item, targetGrade: index + 1 })));
  if (scoped.length) return scoped;
  return (legacyItems || []).map(item => ({ ...item, targetGrade: normalizeAdmissionTargetGrade(item?.targetGrade, 2) }));
}
function admissionYearForGrade(grade) {
  return WORK_YEAR + (4 - normalizeAdmissionTargetGrade(grade));
}


function asNumber(value) {
  if (value === null || value === undefined || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function resolveCategoryKey(category, subject) {
  const normalized = normalizeCategory(category, subject);
  return normalized === "한국사" ? "사회" : (CATEGORY_META[normalized] ? normalized : "기타");
}

function shortCategory(category, subject) {
  const key = resolveCategoryKey(category, subject);
  return CATEGORY_META[key]?.short || CATEGORY_META.기타.short;
}

function categoryMeta(category, subject) {
  const key = resolveCategoryKey(category, subject);
  return { key, ...(CATEGORY_META[key] || CATEGORY_META.기타) };
}

function semesterCalendarLabel(key, entryYear, compact = false) {
  const [grade, semester] = key.split("-").map(Number);
  const year = entryYear + grade - 1;
  return compact ? `${year} · ${grade}-${semester}` : `${year}년 ${grade}학년 ${semester}학기`;
}

function mockCalendarLabel(key, entryYear, compact = false) {
  const [grade, month] = key.split("-").map(Number);
  const year = entryYear + grade - 1;
  return compact ? `${year} · ${grade}학년 ${month}월` : `${year}년 ${grade}학년 ${month}월`;
}

let _xlsxModule = null;
async function loadXLSX() {
  if (!_xlsxModule) _xlsxModule = await import("xlsx");
  return _xlsxModule;
}

function yieldForUploadPaint() {
  return new Promise(resolve => {
    if (typeof requestAnimationFrame === "function") {
      requestAnimationFrame(() => setTimeout(resolve, 0));
    } else {
      setTimeout(resolve, 0);
    }
  });
}

function workbookReadOptions() {
  return {
    type: "array",
    cellDates: false,
    cellFormula: false,
    cellHTML: false,
    cellStyles: false,
    bookVBA: false,
    bookFiles: false,
  };
}

function cleanGuideBaseName(fileName) {
  return String(fileName || "")
    .replace(/^.*[\/]/, "")
    .replace(/\.pdf$/i, "")
    .replace(/[（(]?\s*20\d{2}\s*학년도?\s*[)）]?/g, " ")
    .replace(/수시|정시|모집요강|입학전형|전형계획|시행계획|입시요강|대학입학|최종본?|배포용|확정본?/g, " ")
    .replace(/[_\-–—]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function inferUniversityFromFileName(fileName, knownUniversities = []) {
  const normalizedFile = universityKey(fileName);
  const entries = (knownUniversities || []).filter(Boolean).map(item => (
    typeof item === "string" ? { name: item, region: "미지정" } : { name: item.name || item.university || "", region: item.region || "미지정" }
  )).filter(item => item.name).sort((a, b) => String(b.name).length - String(a.name).length);
  const fileCampus = explicitAdmissionCampusLabel(fileName) || inferCampusAliasFromText(fileName);
  const fileRegion = inferRegionFromFileName(fileName, "");
  const base = cleanGuideBaseName(fileName);
  const formalMatch = base.match(/([가-힣A-Za-z0-9·]+?(?:과학기술원|교육대학교|여자대학교|대학교|대학))/);
  const formalUniversity = formalMatch ? formalMatch[1].trim() : "";
  const candidates = entries.filter(item => normalizedFile.includes(universityKey(item.name)));
  const campusMatched = fileCampus && candidates.find(item => admissionCampusLabel(item.name, item.region) === fileCampus);
  if (campusMatched) return resolveKnownUniversityBaseName(formalUniversity && universityKey(formalUniversity) === universityKey(campusMatched.name) ? formalUniversity : campusMatched.name, entries);
  const regionCampus = fileRegion ? candidates.find(item => {
    const candidateCampus = admissionCampusLabel(item.name, item.region);
    return candidateCampus && candidateCampus === campusFromRegionForUniversity(item.name, fileRegion);
  }) : null;
  if (regionCampus) return resolveKnownUniversityBaseName(formalUniversity && universityKey(formalUniversity) === universityKey(regionCampus.name) ? formalUniversity : regionCampus.name, entries);
  if (candidates.length === 1) return resolveKnownUniversityBaseName(formalUniversity && universityKey(formalUniversity) === universityKey(candidates[0].name) ? formalUniversity : candidates[0].name, entries);
  if (candidates.length > 1) {
    const exactText = candidates.find(item => normalizeUniversitySearchText(fileName).includes(normalizeUniversitySearchText(item.name)));
    if (exactText) return resolveKnownUniversityBaseName(formalUniversity && universityKey(formalUniversity) === universityKey(exactText.name) ? formalUniversity : exactText.name, entries);
  }

  const inferredBase = formalMatch ? formalMatch[1].trim() : (base.split(/[\s()[\]{}]+/).find(part => part && part.length >= 2) || "대학명 확인 필요");
  return fileCampus ? universityNameWithCampus(resolveKnownUniversityBaseName(inferredBase, entries), fileCampus) : resolveKnownUniversityBaseName(inferredBase, entries);
}

function inferAdmissionYearFromFileName(fileName, fallbackYear = "") {
  const text = String(fileName || "").normalize("NFKC");
  const explicit = text.match(/(20\d{2})\s*학년도/);
  if (explicit) return explicit[1];
  const anyYear = text.match(/(?:^|[^0-9])(20(?:2[4-9]|3[0-5]))(?:[^0-9]|$)/);
  return anyYear?.[1] || String(fallbackYear || "").trim();
}

function formalizeUniversityBaseName(value) {
  const base = universityNameWithoutCampus(String(value || "").normalize("NFKC").trim()).replace(/\s+/g, "");
  if (!base) return "";
  if (/(?:대학교|교육대학교|여자대학교|과학기술원|대학)$/.test(base)) return base;
  if (/여자대$/.test(base)) return `${base.slice(0, -3)}여자대학교`;
  if (/교육대$/.test(base)) return `${base.slice(0, -3)}교육대학교`;
  if (/여대$/.test(base)) return `${base.slice(0, -2)}여자대학교`;
  if (/교대$/.test(base)) return `${base.slice(0, -2)}교육대학교`;
  return base;
}

function universityDisplayNamePriority(value) {
  const name = String(value || "");
  if (/여자대학교$/.test(name)) return 500 + name.length;
  if (/교육대학교$/.test(name)) return 480 + name.length;
  if (/대학교$/.test(name)) return 450 + name.length;
  if (/과학기술원$/.test(name)) return 440 + name.length;
  if (/대학$/.test(name)) return 350 + name.length;
  if (/여대$/.test(name)) return 200 + name.length;
  if (/교대$/.test(name)) return 190 + name.length;
  if (/대$/.test(name)) return 180 + name.length;
  return name.length;
}

function canonicalAdmissionUniversityBase(value) {
  return formalizeUniversityBaseName(value);
}

function resolveKnownUniversityBaseName(value, knownEntries = []) {
  const fallback = canonicalAdmissionUniversityBase(value);
  const targetKey = universityKey(fallback || value);
  if (!targetKey) return fallback;
  const candidates = Array.from(new Set((knownEntries || []).map(item => {
    const raw = typeof item === "string" ? item : item?.name || item?.university || "";
    return canonicalAdmissionUniversityBase(raw);
  }).filter(Boolean))).sort((a, b) => universityDisplayNamePriority(b) - universityDisplayNamePriority(a) || a.localeCompare(b, "ko"));
  const exact = candidates.find(name => universityKey(name) === targetKey);
  if (exact) return exact;
  const normalizedTarget = normalizeUniversitySearchText(fallback || value);
  const similar = candidates.filter(name => {
    const normalizedName = normalizeUniversitySearchText(name);
    return normalizedName && normalizedTarget && (normalizedName.includes(normalizedTarget) || normalizedTarget.includes(normalizedName));
  }).sort((a, b) => universityDisplayNamePriority(b) - universityDisplayNamePriority(a) || String(b).length - String(a).length);
  return similar[0] || fallback;
}

function admissionUniversityDisplayName(value) {
  const source = String(value || "대학").trim();
  const campus = explicitAdmissionCampusLabel(source);
  const formal = canonicalAdmissionUniversityBase(source) || "대학";
  return campus ? `${formal}(${campus})` : formal;
}

function normalizeAdmissionDocumentLabel(label, universityName, type, year) {
  const university = admissionUniversityDisplayName(universityName || "대학명 확인 필요");
  const formalBase = canonicalAdmissionUniversityBase(university);
  const raw = String(label || "").normalize("NFKC").trim();
  if (!raw) return admissionDocumentDisplayLabel(type, year, university);
  const normalized = raw.replace(/([가-힣A-Za-z0-9·]+?(?:여자대학교|교육대학교|대학교|과학기술원|여대|교대|대학|대))/g, token => (
    universityKey(token) === universityKey(formalBase) ? formalBase : token
  ));
  return normalized.replace(/\s+/g, " ").trim();
}

function normalizeAdmissionDocumentRecord(item) {
  if (!item || typeof item !== "object") return item;
  const university = admissionUniversityDisplayName(item.university || "대학명 확인 필요");
  const year = String(item.year || inferAdmissionYearFromFileName(`${item.fileName || ""} ${item.label || ""}`, "")).trim();
  const type = admissionDocumentType(item);
  return {
    ...item,
    university,
    year,
    campus: item.campus || admissionCampusLabel(university, item.region) || "",
    label: normalizeAdmissionDocumentLabel(item.label, university, type, year),
  };
}

function admissionDocumentSemanticKey(item, fallbackTargetGrade = 2) {
  const normalized = normalizeAdmissionDocumentRecord(item) || {};
  const year = String(normalized.year || "").trim() || "연도미지정";
  const campus = normalized.campus || admissionCampusLabel(normalized.university, normalized.region) || "";
  return [
    universityDocumentKey(normalized.university, normalized.region, campus),
    admissionDocumentType(normalized),
    year,
  ].join("|");
}

function deduplicateAdmissionDocuments(items = []) {
  const map = new Map();
  (items || []).map(normalizeAdmissionDocumentRecord).filter(Boolean).forEach(item => {
    const key = admissionDocumentSemanticKey(item, item?.targetGrade || 2);
    const current = map.get(key);
    if (!current || String(item.updatedAt || "").localeCompare(String(current.updatedAt || "")) >= 0) map.set(key, item);
  });
  return Array.from(map.values());
}

function admissionDocumentDisplayLabel(type, valueYear, universityName) {
  const typeName = type === "reflection" ? "교과 반영표" : "모집요강";
  const yearPart = String(valueYear || "").trim() ? `${String(valueYear).trim()}학년도 ` : "";
  return `${yearPart}${admissionUniversityDisplayName(universityName)} ${typeName}`.replace(/\s+/g, " ").trim();
}

function inferRegionFromFileName(fileName, knownRegion = "") {
  if (knownRegion && knownRegion !== "미지정") return knownRegion;
  const text = String(fileName || "").normalize("NFKC");
  const tokens = text.replace(/[()（）[\]{}]/g, " ").split(/[\s_\-–—]+/).filter(Boolean);
  const found = REGION_KEYWORDS.find(([keyword]) => (
    tokens.includes(keyword) || text.includes(`${keyword}캠퍼스`) || text.includes(`${keyword}캠`)
  ));
  return found ? found[1] : "미지정";
}

export async function loadGradesDB() {
  const [
    semesterData, mockData,
    legacyAdmissionRows, admissionRows1, admissionRows2, admissionRows3,
    legacyAdmissionDocs, admissionDocs1, admissionDocs2, admissionDocs3,
    studentAccounts, cohortSettings, admissionCaseSources, admissionCases, admissionFavorites, admissionCounseling, counselSurveys, minimumCatalog,
  ] = await Promise.all([
    readStorage("kd_grades_semesters", {}), readStorage("kd_grades_mocks", {}),
    readStorage("kd_grades_admission", []),
    readStorage("kd_grades_admission_grade_1", []), readStorage("kd_grades_admission_grade_2", []), readStorage("kd_grades_admission_grade_3", []),
    readStorage("kd_grades_admission_docs", []),
    readStorage("kd_grades_admission_docs_grade_1", []), readStorage("kd_grades_admission_docs_grade_2", []), readStorage("kd_grades_admission_docs_grade_3", []),
    readStorage("kd_grades_students_meta", {}), readStorage("kd_grades_cohorts", DEFAULT_COHORT_SETTINGS),
    readStorage("kd_grades_admission_case_sources", []), readStorage("kd_grades_admission_cases", []), readStorage("kd_grades_admission_favorites", {}), readStorage("kd_grades_admission_counseling", {}), readStorage("kd_grades_counsel_surveys", {}),
    readStorage("kd_grades_minimum_catalog_v1", null),
  ]);
  const admissionRows = mergeScopedAdmissionStorage(legacyAdmissionRows, [admissionRows1, admissionRows2, admissionRows3]);
  const admissionDocs = deduplicateAdmissionDocuments(mergeScopedAdmissionStorage(legacyAdmissionDocs, [admissionDocs1, admissionDocs2, admissionDocs3]));
  return { semesterData, mockData, admissionRows, admissionDocs, studentAccounts, cohortSettings: normalizeCohortSettings(cohortSettings), admissionCaseSources, admissionCases, admissionFavorites: admissionFavorites || {}, admissionCounseling: admissionCounseling || {}, counselSurveys: counselSurveys || {}, minimumCatalog };
}

export default function GradesSection({
  loggedInAdmin,
  loggedInTeacher,
  loggedInStudent,
  roster,
  accounts,
  showToast,
  onLogout,
  gdb,
  examWorkspaces = null,
  examContext, onOpenRecord, canOpenRecord,
  currentGrade = "2",
  teacherGradeAccess = [],
  onGradeChange,
  selectedStudentSid,
  onSelectedStudentSidChange,
  selectedStudentQuery,
  onSelectedStudentQueryChange,
  requestedStudentView,
  requestedStudentViewNonce = 0,
  renderGradeStart, reportScope,
  requestedGradeTab = "",
  requestedGradeTabNonce = 0,
  requestedGradePreset = "",
  classQuery, clearClassQuery,
  viewMemory,
  onWorkspaceViewChange,
  onStudentTabChange,
  enrolledSubjectsByStudent = {},
  persistGrades,
  onOpenAdminData,
}) {
  const [tab, setTab] = useState(loggedInStudent ? "grades" : "lookup");
  useLayoutEffect(() => { onStudentTabChange?.(tab); }, [tab, onStudentTabChange]);
  const [visitedTabs, setVisitedTabs] = useState(() => [loggedInStudent ? "grades" : "lookup"]);
  const [localLookupSid, setLocalLookupSid] = useState(null);
  const [localLookupQuery, setLocalLookupQuery] = useState("");
  const controlledLookup = selectedStudentSid !== undefined;
  const isGradeHead = !loggedInAdmin && staffRoleOf(loggedInTeacher) === "gradeHead";
  const headGrade = isGradeHead ? gradeHeadGrade(loggedInTeacher) : "";
  const staffHomeClass = isGradeHead ? "" : loggedInTeacher?.homeroomClass;
  const chosenSid = controlledLookup ? selectedStudentSid : localLookupSid;
  const teacherHasGradeAccess = !!loggedInAdmin || !loggedInTeacher || (isGradeHead
    ? !!headGrade && headGrade === String(currentGrade)
    : (teacherGradeAccess || []).map(String).includes(String(currentGrade)));
  // 복원된 선택이나 다른 화면에서 넘어온 학번도 현재 조회 가능한 학년에서만 표시한다.
  const lookupSid = teacherHasGradeAccess && String(chosenSid || "")[0] === String(currentGrade) ? chosenSid : null;
  // 학생을 바꾸면 상담 화면이 다시 생성됩니다. 초안은 계정별로 이 화면의 메모리에만 둡니다.
  const staffKey = loggedInAdmin ? "admin" : String(loggedInTeacher?.id || loggedInTeacher?.name || "");
  const consultationDrafts = useMemo(() => new Map(), [staffKey]);
  const classViews = useMemo(() => viewMemory ?? new Map(), [viewMemory, staffKey]);
  const [classReportSid, setClassReportSid] = useState(null);
  const [classMetric, setClassMetric] = useState("overall");
  const restoringClass = useRef(false);
  useEffect(() => {
    if (classReportSid && lookupSid !== classReportSid) setClassReportSid(null);
  }, [classReportSid, lookupSid]);
  const [consultRequest,setConsultRequest] = useState(null);
  useEffect(()=>{
    // 바로가기는 한 번만 적용하고 이후 학생 전환 시 직접 고른 탭을 유지합니다.
    if (consultRequest && tab==="consultation") setConsultRequest(null);
  },[consultRequest,tab]);
  const lookupQuery = selectedStudentQuery !== undefined ? selectedStudentQuery : localLookupQuery;
  const setLookupSid = value => controlledLookup ? onSelectedStudentSidChange?.(value) : setLocalLookupSid(value);
  const setLookupQuery = value => selectedStudentQuery !== undefined ? onSelectedStudentQueryChange?.(value) : setLocalLookupQuery(value);
  useEffect(() => {
    setVisitedTabs(previous => previous.includes(tab) ? previous : [...previous, tab]);
  }, [tab]);
  // NAVI·대입결과·학년비교는 숨겨진 상태에서도 학생 변경 때 대량 계산을 반복하므로
  // 다른 탭으로 이동하면 해제합니다. NAVI 검색 상태는 sessionStorage에서 복원됩니다.
  const keepTabMounted = key => tab === key || (!['susiNaviBeta', 'admissionCases', 'gradeCompare'].includes(key) && visitedTabs.includes(key));
  // 기능 권한(staffPermissions): 관리자는 전부, 교직원은 역할 기본값 + 관리자가 계정별로 켜고 끈 값
  const staffFeature = key => featureAllowed(loggedInTeacher, key, { admin: !!loggedInAdmin });
  const canClassGrades = !!loggedInAdmin || (!!loggedInTeacher && staffFeature("classGrades") && (teacherHasGradeAccess || !!staffHomeClass));
  const showLinkedGrades = isNewUi() && !loggedInStudent && (loggedInAdmin || (loggedInTeacher && teacherHasGradeAccess))
    && !!lookupSid && !!roster?.[lookupSid] && (tab === "lookup" || tab === "consultation");
  const [linkedMetric, linkedLabel] = CLASS_METRICS.find(([key]) => classReportSid === lookupSid && key === classMetric) || CLASS_METRICS[0];
  const rankAccess = !!showLinkedGrades && canClassGrades;
  const canBrowseReports = !loggedInStudent && canClassGrades && teacherHasGradeAccess;
  const rooms = useMemo(() => canBrowseReports ? reportRooms(roster, currentGrade) : [], [canBrowseReports, roster, currentGrade]);
  const [printRoom, setPrintRoom] = useState(null);
  // 다른 계정이나 학기에는 선택한 반을 이어 쓰지 않는다.
  const homeGrade = loggedInTeacher?.roleGrade || loggedInTeacher?.homeroomGrade;
  const reportHome = !homeGrade || String(homeGrade) === String(currentGrade) ? staffHomeClass : "";
  const [roomChoice, setRoomChoice] = useState(null);
  const scope = reportScope || currentGrade;
  const selectedRoom = roomChoice?.scope === scope && roomChoice?.owner === classViews ? roomChoice.room : "";
  const rememberRoom = useCallback(room => setRoomChoice({scope, owner:classViews, room}), [scope, classViews]);
  useEffect(() => {
    if (tab !== "lookup" || !lookupSid || !canBrowseReports) return;
    const viewed = rooms.find(group => group.students.some(row => row.sid === lookupSid));
    if (viewed && viewed.room !== selectedRoom) rememberRoom(viewed.room);
  }, [tab, lookupSid, rooms, canBrowseReports, selectedRoom, rememberRoom]);
  const changeReportStudent = id => {
    if (!canBrowseReports || !rooms.some(group=>group.students.some(row=>row.sid === id))) return;
    if (classReportSid && classReportSid === lookupSid) setClassReportSid(id);
    if (!controlledLookup) setLookupQuery(id);
    setLookupSid(id);
  };
  useEffect(() => {setPrintRoom(null);}, [tab,currentGrade,staffKey,canBrowseReports]);
  const linkedRows = useMemo(() => rankAccess ? Object.entries(roster).map(([sid, info]) =>
    buildStudentComparisonRow(String(sid), info, gdb)).filter(Boolean) : [], [rankAccess, roster, gdb]);
  const openedExam = useRef(null);
  useEffect(() => {
    if (showLinkedGrades && tab === "consultation" && examContext?.target === "consultation"
        && examContext.sid === String(lookupSid) && openedExam.current !== examContext) {
      openedExam.current = examContext;
      setConsultRequest({sid:String(lookupSid)});
    }
  },[showLinkedGrades,tab,examContext,lookupSid]);
  const [linkedUniversity, setLinkedUniversity] = useState("");
  const [linkedDepartment, setLinkedDepartment] = useState("");
  const [linkedAdmissionType, setLinkedAdmissionType] = useState("");
  const [returnToConsultation, setReturnToConsultation] = useState(false);
  const favoriteItemsFor = useCallback(targetSid => (gdb?.admissionFavorites?.[String(targetSid)] || EMPTY_FAVORITES), [gdb]);
  const activeStudentSid = String(loggedInStudent?.id || lookupSid || "").trim();
  const activeSupportPlanCount = useSupportPlanCount(activeStudentSid);
  const [workspaceRequest, setWorkspaceRequest] = useState(null);
  const susiNaviStudent = useMemo(() => {
    const sid = activeStudentSid;
    if (!sid || !gdb) return null;
    const studentInfo = roster?.[sid] || null;
    const metaRecord = Array.isArray(gdb.studentAccounts)
      ? gdb.studentAccounts.find(student => String(student.id) === sid)
      : gdb.studentAccounts?.[sid];
    const legacyRecords = WORK_YEAR > FIRST_YEAR ? [] : SEMESTER_KEYS.map(key => gdb.semesterData?.[key]?.students?.[sid] || null);
    const legacyLatest = legacyRecords.slice().reverse().find(Boolean) || null;
    const entryYear = inferEntryYear({ studentInfo, metaRecord, sid, latestSemesterRecord: legacyLatest, cohortSettings: gdb.cohortSettings });
    const semesterRecords = SEMESTER_KEYS.map(key => semesterStudentRecord(gdb.semesterData, entryYear, key, sid));
    const latest = semesterRecords.slice().reverse().find(Boolean) || legacyLatest;
    const subjectLists = semesterRecords.map(record => record?.subjects || null);
    const gradeSystem = Number(entryYear) >= 2025 ? 5 : 9;
    const groups = computeAllGroupAverages(subjectLists, gradeSystem);
    const latestMockKey = MOCK_MONTH_KEYS.slice().reverse().find(key => hasReportMockGrades(cohortRecord(gdb.mockData, entryYear, key)?.students?.[sid])) || null;
    const latestMockGrades = latestMockKey ? cohortRecord(gdb.mockData, entryYear, latestMockKey)?.students?.[sid] || null : null;
    const latestMockSums = latestMockGrades ? computeMockExamSums(latestMockGrades) : null;
    // 3순위(모평 선택·시뮬레이션): 최신 모평뿐 아니라 학생이 응시한 모든 회차를 시간순으로 넘겨,
    // 화면에서 어느 회차를 기준으로 최저를 판정할지 고를 수 있게 합니다. 회차마다 그 회차 성적만
    // 통째로 사용하고(=한 회차 내 값만 사용), 서로 다른 회차의 과목별 최고 등급을 섞어 쓰지 않습니다.
    const availableMockExams = MOCK_MONTH_KEYS.map(key => {
      const grades = cohortRecord(gdb.mockData, entryYear, key)?.students?.[sid] || null;
      if (!hasReportMockGrades(grades)) return null;
      return { key, label: mockCalendarLabel(key, entryYear), grades, sums: computeMockExamSums(grades) };
    }).filter(Boolean);
    const gradedSubjects = subjectLists.flatMap((list, semesterIndex) => (list || []).map(subject => ({
      subject: subject?.subject || "",
      category: categoryMeta(subject?.category, subject?.subject).key,
      subjectType: inferSubjectType(subject?.subject, subject?.subjectType),
      semesterKey: SEMESTER_KEYS[semesterIndex] || subject?.semesterKey || "",
      source: "grades",
      enrollmentStatus: "completed",
    }))).filter(item => item.subject);
    const timetableSubjects = (enrolledSubjectsByStudent?.[sid] || []).map(subject => ({
      ...subject,
      subject: subject?.subject || "",
      category: categoryMeta(subject?.category, subject?.subject).key,
      subjectType: inferSubjectType(subject?.subject, subject?.subjectType),
      source: "timetable",
      enrollmentStatus: "enrolled",
    })).filter(item => item.subject);
    return {
      sid,
      name: studentInfo?.name || latest?.name || metaRecord?.name || "",
      gradeSystem,
      grade5: gradeSystem === 5 ? groups?.전과목?.avg5 : null,
      grade9: gradeSystem === 9 ? groups?.전과목?.avg9 ?? null : null,
      grade5ByGroup: gradeSystem === 5 ? {
        전교과: groups?.전과목?.avg5 ?? null,
        국수영사과: groups?.국영수사과?.avg5 ?? null,
        국수영과: groups?.국영수과?.avg5 ?? null,
        국수영사: groups?.국영수사?.avg5 ?? null,
      } : {},
      entryYear,
      admissionYear: Number(entryYear) + 3,
      minimumRows: admissionItemsForGrade(gdb.admissionRows || [], gradeForEntryYear(gdb.cohortSettings, entryYear)),
      minimumCatalogRows: normalizeMinimumCatalog(gdb.minimumCatalog?.rows || minimumCatalogSeed),
      subjects: [...gradedSubjects, ...timetableSubjects],
      latestMockKey,
      latestMockGrades,
      latestMockSums,
      latestMockLabel: latestMockKey ? mockCalendarLabel(latestMockKey, entryYear) : "",
      availableMockExams,
    };
  }, [activeStudentSid, gdb, roster, enrolledSubjectsByStudent]);
  const toggleFavorite = useCallback(async (targetSid, item) => {
    if (!targetSid || !persistGrades || !item?.university) return false;
    const source = item.source || "admission";
    const normalizedItem = { ...item, source };
    const key = favoriteSemanticKey(normalizedItem);
    const current = favoriteItemsFor(targetSid);
    const before = current.filter(value => favoriteSemanticKey(value) === key);
    const entry = { ...normalizedItem, id: key, addedAt: new Date().toISOString() };
    return persistGrades({ admissionFavorites: all => changeFavorite(all, String(targetSid), entry, before, favoriteSemanticKey) });
  }, [persistGrades, favoriteItemsFor]);
  const gradesHistorySessionRef = useRef(`kd-grades-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);
  const gradesHistoryDepthRef = useRef(0);
  const currentGradesViewRef = useRef({ tab, linkedUniversity: "", linkedDepartment: "", linkedAdmissionType: "", returnToConsultation: false });
  const applyGradesView = useCallback(view => {
    if (view?.tab === "lookup" && !view.fromClass) setClassReportSid(null);
    setTab(view?.tab || (loggedInStudent ? "grades" : "lookup"));
    setLinkedUniversity(view?.linkedUniversity || "");
    setLinkedDepartment(view?.linkedDepartment || "");
    setLinkedAdmissionType(view?.linkedAdmissionType || "");
    setReturnToConsultation(Boolean(view?.returnToConsultation));
  }, [loggedInStudent]);
  useLayoutEffect(() => {
    // 반별 성적에서 걸어 둔 검색은 리포트 안의 학생 이동과 독립적으로 복원한다.
    if (tab === "classGrades" && currentGradesViewRef.current.tab !== tab
        && classReportSid && classReportSid === lookupSid && classQuery && lookupQuery !== classQuery) {
      if (roster?.[classQuery]) setLookupSid(classQuery);
      if (!controlledLookup || !roster?.[classQuery]) setLookupQuery(classQuery);
    }
    currentGradesViewRef.current = { tab, linkedUniversity, linkedDepartment, linkedAdmissionType, returnToConsultation };
  }, [tab, linkedUniversity, linkedDepartment, linkedAdmissionType, returnToConsultation,
      classReportSid, lookupSid, classQuery, lookupQuery, roster, controlledLookup]);
  // 바로가기 요청보다 먼저 이력의 시작점을 만든다. 첫 진입 시 반별 성적이 조회 탭으로 덮이지 않도록 한다.
  useLayoutEffect(() => {
    if (typeof window === "undefined") return undefined;
    const session = gradesHistorySessionRef.current;
    const initial = currentGradesViewRef.current;
    window.history.replaceState({ ...(window.history.state || {}), kdGradesSession: session, kdGradesDepth: 0, kdGradesView: initial }, "");
    gradesHistoryDepthRef.current = 0;
    const handlePopState = event => {
      const state = event.state || {};
      if (state.kdGradesSession !== session || !state.kdGradesView) return;
      gradesHistoryDepthRef.current = Math.max(0, Number(state.kdGradesDepth || 0));
      restoringClass.current = state.kdGradesView.tab === "classGrades";
      applyGradesView(state.kdGradesView);
    };
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, [applyGradesView]);
  const navigateGradeTab = (nextTab, options = {}) => {
    const keepLinked = Boolean(options.keepLinked);
    const next = {
      tab: nextTab,
      linkedUniversity: options.linkedUniversity ?? (keepLinked ? linkedUniversity : ""),
      linkedDepartment: options.linkedDepartment ?? (keepLinked ? linkedDepartment : ""),
      linkedAdmissionType: options.linkedAdmissionType ?? (keepLinked ? linkedAdmissionType : ""),
      returnToConsultation: Boolean(options.returnToConsultation),
      ...(options.fromClass ? { fromClass: true } : {}),
    };
    if (JSON.stringify(next) === JSON.stringify(currentGradesViewRef.current)) return;
    const currentDepth = gradesHistoryDepthRef.current;
    const nextDepth = options.replace ? currentDepth : currentDepth + 1;
    if (typeof window !== "undefined") {
      const state = { ...(window.history.state || {}), kdGradesSession: gradesHistorySessionRef.current, kdGradesDepth: nextDepth, kdGradesView: next };
      if (options.replace) window.history.replaceState(state, ""); else window.history.pushState(state, "");
    }
    gradesHistoryDepthRef.current = nextDepth;
    currentGradesViewRef.current = next;
    applyGradesView(next);
    const workspaceView = nextTab === "lookup" || nextTab === "grades"
      ? "grades"
      : nextTab === "lookupAdmission" || nextTab === "admission"
        ? "admission"
        : nextTab === "consultation"
          ? "consultation"
          : nextTab === "susiNaviBeta"
            ? "susiNaviBeta"
            : nextTab === "admissionCases"
              ? "admissionCases"
              : nextTab === "mockAnalysis"
                ? "mockAnalysis"
                : "";
    if (workspaceView) onWorkspaceViewChange?.(workspaceView);
  };
  const openCaseUniversity = (name, fromConsultation = false, department = "", admissionType = "") => navigateGradeTab("admissionCases", { linkedUniversity: name || "", linkedDepartment: department || "", linkedAdmissionType: admissionType || "", returnToConsultation: fromConsultation });
  const openAdmissionUniversity = (name, fromConsultation = false) => navigateGradeTab(loggedInStudent ? "admission" : "lookupAdmission", { linkedUniversity: name || "", returnToConsultation: fromConsultation });
  const openSusiNaviUniversity = (name, fromConsultation = false, department = "") => navigateGradeTab("susiNaviBeta", { linkedUniversity: name || "", linkedDepartment: department || "", returnToConsultation: fromConsultation });
  const openSusiNaviWorkspace = (fromConsultation = false) => {
    navigateGradeTab("susiNaviBeta", { linkedUniversity: "", linkedDepartment: "", linkedAdmissionType: "", returnToConsultation: fromConsultation });
    setWorkspaceRequest({ sid: activeStudentSid, id: `${Date.now()}-${Math.random()}` });
  };
  const addCaseToSupportPlan = async item => {
    const sid = String(activeStudentSid || "").trim();
    if (!sid) { showToast?.("수시 지원 구성에 담을 학생을 먼저 선택해주세요.", "error"); return false; }
    const { addSusiSupportPlanExternal } = await import("./SusiNaviBeta.jsx");
    const result = await addSusiSupportPlanExternal(sid, { ...item, source: item?.source || "광덕고 별도 사례" });
    if (!result?.ok) { showToast?.(result?.error || "수시 지원 구성 저장에 실패했습니다.", "error"); return false; }
    showToast?.(result?.duplicate ? "이미 수시 지원 구성에 들어 있는 전형입니다." : "수시 지원 구성에 추가했습니다.", result?.duplicate ? "info" : "success");
    return true;
  };
  const returnToConsultationView = () => {
    if (typeof window !== "undefined" && gradesHistoryDepthRef.current > 0) window.history.back();
    else navigateGradeTab("consultation", { replace: true });
  };
  const clearLinkedUniversity = () => {
    const next = { ...currentGradesViewRef.current, linkedUniversity: "", linkedDepartment: "", linkedAdmissionType: "", returnToConsultation: false };
    currentGradesViewRef.current = next;
    applyGradesView(next);
    if (typeof window !== "undefined" && window.history.state?.kdGradesSession === gradesHistorySessionRef.current) window.history.replaceState({ ...window.history.state, kdGradesView: next }, "");
  };

  useEffect(() => {
    if (loggedInTeacher && !teacherHasGradeAccess && tab !== "class" && tab !== "classGrades") navigateGradeTab("lookup", { replace: true });
  }, [loggedInTeacher, teacherHasGradeAccess, tab]);

  const lastWorkspaceRequestNonce = useRef(requestedStudentViewNonce);
  useLayoutEffect(() => {
    const isNewRequest = lastWorkspaceRequestNonce.current !== requestedStudentViewNonce;
    lastWorkspaceRequestNonce.current = requestedStudentViewNonce;
    if (restoringClass.current && !isNewRequest) return;
    if (!requestedStudentView || loggedInStudent) return;
    // 내부 링크로 이동하면 상위 메뉴가 같은 탭을 다시 알려 준다. 이때 연결한 학과와 복귀 위치를 유지한다.
    const targetTab = requestedStudentView === "admission" ? "lookupAdmission" : requestedStudentView === "grades" ? "lookup" : requestedStudentView;
    if (!isNewRequest && targetTab === currentGradesViewRef.current.tab) return;
    if (requestedStudentView === "grades") navigateGradeTab("lookup", { replace: true });
    if (requestedStudentView === "admission") navigateGradeTab("lookupAdmission", { replace: true });
    if (requestedStudentView === "consultation") navigateGradeTab("consultation", { replace: true });
    if (requestedStudentView === "susiNaviBeta") navigateGradeTab("susiNaviBeta", { replace: true });
    if (requestedStudentView === "admissionCases") navigateGradeTab("admissionCases", { replace: true });
    if (requestedStudentView === "mockAnalysis") navigateGradeTab("mockAnalysis", { replace: true });
  }, [requestedStudentView, requestedStudentViewNonce, loggedInStudent]);
  useLayoutEffect(() => { restoringClass.current = false; }, [tab]);
  // 대시보드 '반별 성적 확인' 바로가기: 위의 작업 탭 이동보다 뒤에 두어야 처음 열릴 때 덮어쓰이지 않습니다.
  useLayoutEffect(() => {
    // 상단 '교사용 분석' 묶음(학생 성적 비교·모의고사 분석·반별 성적·담임반 계정)도 같은 요청으로 엽니다.
    const staffOk = loggedInAdmin || (loggedInTeacher && teacherHasGradeAccess);
    if (requestedGradeTab === "classGrades" && canClassGrades) navigateGradeTab("classGrades", { replace: true });
    else if (["gradeCompare", "mockAnalysis"].includes(requestedGradeTab) && staffOk && staffFeature(requestedGradeTab)) navigateGradeTab(requestedGradeTab, { replace: true });
    else if (requestedGradeTab === "class" && staffHomeClass) navigateGradeTab("class", { replace: true });
    // 모바일 학생 아래 탭과 더보기에서 학생 본인용 화면만 연다.
    else if (loggedInStudent && ["grades", "admission", "consultation", "susiNaviBeta"].includes(requestedGradeTab)) navigateGradeTab(requestedGradeTab, { replace: true });
  }, [requestedGradeTab, requestedGradeTabNonce]); // eslint-disable-line react-hooks/exhaustive-deps

  const counselingFlowItems = loggedInStudent
    ? [
        { key: "grades", label: "성적 확인", sub: "내신·모의고사" },
        { key: "admission", label: "대학 탐색", sub: "지원 진단" },
        { key: "consultation", label: "관심대학·상담", sub: "저장·상담 기록" },
        { key: "susiNaviBeta", label: "NAVI 분석", sub: "컷·최저·지원 전략" },
      ]
    : [
        { key: "lookup", label: "성적 확인", sub: "내신·모의고사" },
        { key: "lookupAdmission", label: "대학 탐색", sub: "지원 진단" },
        { key: "consultation", label: "관심대학·상담", sub: "저장·상담 기록" },
        { key: "susiNaviBeta", label: "NAVI 분석", sub: "컷·최저·지원 전략" },
      ];
  const activeFlowStudentName = loggedInStudent?.name || roster?.[activeStudentSid]?.name || "";
  const activeFlowFavoriteCount = activeStudentSid ? favoriteItemsFor(activeStudentSid).length : 0;

  if (!gdb) return <LoadState title="성적 자료"/>;

  return (
    <EnrolledSubjectsContext.Provider value={enrolledSubjectsByStudent}><div>
      <style>{GRADES_UI_CSS}</style>
      {!lookupSid && renderGradeStart?.(tab === "lookup" && canBrowseReports ? {
        rooms, grade:currentGrade, ...reportStartRoom(rooms, reportHome, selectedRoom),
        onRoom:rememberRoom, onPrint:setPrintRoom,
      } : null)}
      <div className="kd-legacy-section-header" style={{ padding: "16px 20px", borderBottom: "1px solid #e6e1d3", display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
        <div>
          <div style={{ fontWeight: 700, fontSize: 16 }}>성적</div>
          <div style={{ fontSize: 11.5, color: "#8a8578" }}>
            {loggedInStudent && `${loggedInStudent.name} 학생`}
            {loggedInTeacher && (loggedInTeacher.accountType === "department"
              ? `${loggedInTeacher.name || loggedInTeacher.id} 부서 계정`
              : `${loggedInTeacher.name} 선생님`)}
            {loggedInAdmin && "관리자"}
          </div>
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <button style={btn.secondary} onClick={onLogout}>로그아웃</button>
        </div>
      </div>

      <div className="ln-grades-content" style={{ padding: 20, maxWidth: 1040, margin: "0 auto" }}>
        {(tab === "lookup" || tab === "consultation") && canClassGrades && classReportSid && classReportSid === lookupSid &&
          <button type="button" className="cg-report-return no-print" onClick={() => {
            if (gradesHistoryDepthRef.current > 0 && window.history.state?.kdGradesView?.fromClass) window.history.back();
            else navigateGradeTab("classGrades", { replace: true });
          }}><ChevronLeft size={16} aria-hidden="true" />반별 성적으로 돌아가기</button>}
        {tab === "lookup" && canBrowseReports && (lookupSid || !isNewUi()) && <ReportClassNav
          rooms={rooms} grade={currentGrade} homeClass={reportHome} sid={String(lookupSid)}
          onRoster={renderGradeStart ? () => { setLookupQuery(""); setLookupSid(null); } : undefined}
          onPick={changeReportStudent} onPrint={setPrintRoom} />}
        {canBrowseReports && printRoom !== null && rooms.length > 0 && (tab === "lookup" || tab === "classGrades") &&
          <div className="ln-report"><GradeReportPrintDialog gdb={gdb} rooms={rooms} grade={currentGrade}
            roster={roster} initialRoom={printRoom} onClose={()=>setPrintRoom(null)} /></div>}
        {isNewUi() && activeStudentSid && !["gradeCompare", "mockAnalysis", "classGrades"].includes(tab) && <NewCounselHeader canSwitchStudent={tab==="consultation" && !loggedInStudent} collegeView={["consultation","lookupAdmission","admission","susiNaviBeta","admissionCases"].includes(tab)} sid={activeStudentSid} gdb={gdb} student={susiNaviStudent} studentInfo={loggedInStudent || roster?.[activeStudentSid]} favoriteCount={activeFlowFavoriteCount} showPlan={tab === "consultation"} onOpenPlan={() => tab === "consultation" ? setConsultRequest({sid:String(activeStudentSid),target:"board"}) : openSusiNaviWorkspace(false)} />}
        {showLinkedGrades && <GradeLinkPanel key={lookupSid} sid={lookupSid} rows={linkedRows} metric={linkedMetric}
          label={linkedLabel} exam={examContext}
          onConsult={tab === "lookup" ? () => {
            setConsultRequest({sid:String(lookupSid)});
            navigateGradeTab("consultation");
          } : undefined}
          onReport={tab === "consultation" ? () => navigateGradeTab("lookup") : undefined}
          onRecord={onOpenRecord && canOpenRecord?.(lookupSid) ? () => onOpenRecord(lookupSid) : undefined} />}
        {activeStudentSid && <div className="kd-counsel-flow no-print" style={counselFlow.wrap}>
          {!isNewUi() && <div style={counselFlow.head}><div><b>학생 상담 흐름</b><span>{activeFlowStudentName ? `${activeFlowStudentName} 학생 · ` : ""}성적 확인부터 관심대학·NAVI 분석·상담 기록까지 같은 흐름에서 이어집니다.</span></div><div className="kd-support-plan-entry-actions"><span style={counselFlow.favoriteCount}><Star size={12} fill="currentColor"/> 관심 {activeFlowFavoriteCount}</span><SupportPlanButton onClick={() => openSusiNaviWorkspace(tab === "consultation")} count={activeSupportPlanCount}/></div></div>}
          <div style={counselFlow.steps}>{counselingFlowItems.map((item,index)=><button key={item.key} type="button" onClick={()=>navigateGradeTab(item.key)} style={{...counselFlow.step,...(tab===item.key?counselFlow.stepActive:{})}}><span style={{...counselFlow.stepNumber,...(tab===item.key?counselFlow.stepNumberActive:{})}}>{index+1}</span><span style={counselFlow.stepText}><b>{item.label}</b><small>{item.sub}</small></span>{index<counselingFlowItems.length-1&&<em style={counselFlow.arrow}>›</em>}</button>)}</div>
        </div>}
        {/* 새 UI는 상단 탭 바의 '교사용 분석' 묶음으로 옮겨서 여기서는 그리지 않습니다. */}
        {!isNewUi() && (loggedInAdmin || (loggedInTeacher && teacherHasGradeAccess)) && (
          <div className="kdn-staff-tools" style={staffToolNav.wrap}>
            <div className="kdn-staff-tools-head" style={staffToolNav.heading}><BarChart3 size={17} /><div style={staffToolNav.headingText}><b>교사용 분석·관리</b><span style={{ fontSize: 10.5, fontWeight: 650, color: "#7a8495" }}>학생 조회와 별도로 분석 도구를 사용할 수 있습니다.</span></div></div>
            <div style={staffToolNav.buttons}>
              {staffFeature("gradeCompare") && <button type="button" onClick={() => navigateGradeTab("gradeCompare")} style={{ ...staffToolNav.button, ...(tab === "gradeCompare" ? staffToolNav.active : {}) }}><UsersRound size={13} /> 학생 성적 비교</button>}
              {staffFeature("mockAnalysis") && <button type="button" onClick={() => navigateGradeTab("mockAnalysis")} style={{ ...staffToolNav.button, ...(tab === "mockAnalysis" ? staffToolNav.active : {}) }}><BarChart3 size={13} /> 모의고사 성적 분석</button>}
              <button type="button" className="kdn-dup-nav" onClick={() => navigateGradeTab("admissionCases")} style={{ ...staffToolNav.button, ...(tab === "admissionCases" ? staffToolNav.active : {}) }}><GraduationCap size={13} /> 2024–2026 광덕고 대입 결과</button>
              <button type="button" className="kdn-dup-nav" onMouseEnter={preloadSusiNaviView} onFocus={preloadSusiNaviView} onClick={() => navigateGradeTab("susiNaviBeta")} style={{ ...staffToolNav.button, ...(tab === "susiNaviBeta" ? staffToolNav.active : {}) }}><BookOpen size={13} /> 2027 수시NAVI <span style={{ fontSize: 9, opacity: .78 }}>Beta</span></button>
              {canClassGrades && <button type="button" onClick={() => navigateGradeTab("classGrades")} style={{ ...staffToolNav.button, ...(tab === "classGrades" ? staffToolNav.active : {}) }}><BarChart3 size={13} /> {staffHomeClass ? `우리 반(${staffHomeClass}반) 성적` : "반별 성적"}</button>}
              {staffHomeClass && <button type="button" onClick={() => navigateGradeTab("class")} style={{ ...staffToolNav.button, ...(tab === "class" ? staffToolNav.active : {}) }}><UsersRound size={13} /> 담임반 학생 계정</button>}
            </div>
          </div>
        )}

        {loggedInStudent && keepTabMounted("grades") && <div style={{ display: tab === "grades" ? "block" : "none" }}><StudentGradeReport key={loggedInStudent.id} sid={loggedInStudent.id} gdb={gdb} mode="grades" studentInfo={loggedInStudent} /></div>}
        {loggedInStudent && keepTabMounted("admission") && <div style={{ display: tab === "admission" ? "block" : "none" }}><StudentAdmissionView key={loggedInStudent.id} sid={loggedInStudent.id} gdb={gdb} studentInfo={loggedInStudent} favorites={favoriteItemsFor(loggedInStudent.id)} onToggleFavorite={item => toggleFavorite(loggedInStudent.id,item)} focusUniversity={linkedUniversity} onBackToConsultation={returnToConsultation ? returnToConsultationView : undefined} onClearFocus={clearLinkedUniversity} /></div>}
        {loggedInStudent && keepTabMounted("consultation") && <div style={{ display: tab === "consultation" ? "block" : "none" }}><MemoStudentConsultationView consultRequest={consultRequest} sid={loggedInStudent.id} gdb={gdb} selectedStudent={susiNaviStudent} studentInfo={loggedInStudent} favorites={favoriteItemsFor(loggedInStudent.id)} onToggleFavorite={item => toggleFavorite(loggedInStudent.id,item)} onOpenAdmission={name => openAdmissionUniversity(name, true)} onOpenSusiNavi={(name,department) => openSusiNaviUniversity(name, true, department)} onOpenSupportPlan={() => openSusiNaviWorkspace(true)} persistGrades={persistGrades} canEdit={false} authorName={loggedInStudent.name || "학생"} /></div>}

        {loggedInTeacher && !teacherHasGradeAccess && (
          <EmptyBox text={`${currentGrade}학년 학생 성적 조회 권한이 없습니다. 관리자에게 역할 또는 성적 조회 권한을 요청해주세요.`} />
        )}

        {(loggedInAdmin || (loggedInTeacher && teacherHasGradeAccess)) && keepTabMounted("lookup") && <div style={{ display: tab === "lookup" ? "block" : "none" }}>
          <MemoStudentLookup
            roster={roster}
            gdb={gdb}
            isAdmin
            initialView="grades"
            selectedSid={lookupSid}
            onSelectedSidChange={setLookupSid}
            sharedQuery={lookupQuery}
            onSharedQueryChange={setLookupQuery}
            showViewTabs={false}
            hideSearch={true}
            favorites={favoriteItemsFor(lookupSid)}
            onToggleFavorite={item => toggleFavorite(lookupSid,item)}
            focusUniversity={linkedUniversity}
            onOpenCases={(name,department,admissionType)=>openCaseUniversity(name,false,department,admissionType)}
            onBackToConsultation={returnToConsultation ? returnToConsultationView : undefined}
            onClearFocus={clearLinkedUniversity}
          />
        </div>}
        {(loggedInAdmin || (loggedInTeacher && teacherHasGradeAccess)) && keepTabMounted("lookupAdmission") && <div style={{ display: tab === "lookupAdmission" ? "block" : "none" }}>
          <MemoStudentLookup
            roster={roster}
            gdb={gdb}
            isAdmin
            initialView="admission"
            selectedSid={lookupSid}
            onSelectedSidChange={setLookupSid}
            sharedQuery={lookupQuery}
            onSharedQueryChange={setLookupQuery}
            showViewTabs={false}
            hideSearch={true}
            favorites={favoriteItemsFor(lookupSid)}
            onToggleFavorite={item => toggleFavorite(lookupSid,item)}
            focusUniversity={linkedUniversity}
            onOpenCases={(name,department,admissionType)=>openCaseUniversity(name,false,department,admissionType)}
            onBackToConsultation={returnToConsultation ? returnToConsultationView : undefined}
            onClearFocus={clearLinkedUniversity}
          />
        </div>}
        {(loggedInAdmin || (loggedInTeacher && teacherHasGradeAccess)) && keepTabMounted("consultation") && <div style={{ display: tab === "consultation" ? "block" : "none" }}>
          {lookupSid ? <MemoStudentConsultationView
            key={`${staffKey}:${lookupSid}`}
            drafts={consultationDrafts}
            consultRequest={consultRequest}
            sid={lookupSid}
            roster={roster}
            onSelectStudent={id=>{if (roster?.[id]) {setLookupQuery(id); setLookupSid(id);}}}
            gdb={gdb}
            selectedStudent={susiNaviStudent}
            studentInfo={roster?.[lookupSid]}
            favorites={favoriteItemsFor(lookupSid)}
            onToggleFavorite={item => toggleFavorite(lookupSid,item)}
            onOpenAdmission={name => openAdmissionUniversity(name, true)}
            onOpenCases={(name,department,admissionType) => openCaseUniversity(name, true, department, admissionType)}
            onOpenSusiNavi={(name,department) => openSusiNaviUniversity(name, true, department)}
            onOpenSupportPlan={() => openSusiNaviWorkspace(true)}
            persistGrades={persistGrades}
            canEdit
            authorName={loggedInAdmin ? "관리자" : (loggedInTeacher?.name || loggedInTeacher?.id || "선생님")}
          /> : <div className="kd-start"><h2 className="kd-start-title"><ToolMark tool="consultation"/>관심대학·상담</h2><ClassStudentPicker label="상담할 학생" roster={roster} homeClass={staffHomeClass || ""} onPick={id => { setLookupQuery(id); setLookupSid(id); }} /></div>}
        </div>}
        {keepTabMounted("gradeCompare") && (loggedInAdmin || (loggedInTeacher && teacherHasGradeAccess && staffFeature("gradeCompare"))) && <div style={{display:tab === "gradeCompare" ? "block" : "none"}}>
          <StudentGradeComparison gdb={gdb} roster={roster} currentGrade={currentGrade} homeClass={staffHomeClass || ""} />
        </div>}
        {tab === "mockAnalysis" && (loggedInAdmin || (loggedInTeacher && teacherHasGradeAccess && staffFeature("mockAnalysis"))) && (
          <MockAnalysisDashboard gdb={gdb} roster={roster} currentGrade={currentGrade} onGradeChange={onGradeChange} gradeOptions={loggedInAdmin ? ["1", "2", "3"] : isGradeHead ? [headGrade] : (teacherGradeAccess || []).map(String).sort()} onOpenData={onOpenAdminData} />
        )}
        {keepTabMounted("admissionCases") && (loggedInAdmin || (loggedInTeacher && teacherHasGradeAccess)) && <div style={{ display: tab === "admissionCases" ? "block" : "none" }}>
          <React.Suspense fallback={<AdmissionCasesLoading />}><MemoAdmissionCaseAnalytics onOpenData={onOpenAdminData} gdb={gdb} roster={roster} currentGrade={currentGrade} selectedStudentSid={lookupSid} onSelectedStudentSidChange={setLookupSid} selectedStudentQuery={lookupQuery} onSelectedStudentQueryChange={setLookupQuery} favorites={favoriteItemsFor(lookupSid)} onToggleFavorite={lookupSid ? item => toggleFavorite(lookupSid,item) : undefined} onOpenAdmission={openAdmissionUniversity} onOpenSusiNavi={(name,department)=>openSusiNaviUniversity(name,false,department)} onAddSupportPlan={addCaseToSupportPlan} onOpenSupportPlan={()=>openSusiNaviWorkspace(false)} focusUniversity={tab === "admissionCases" ? linkedUniversity : ""} focusDepartment={tab === "admissionCases" ? linkedDepartment : ""} focusAdmissionType={tab === "admissionCases" ? linkedAdmissionType : ""} onBackToConsultation={returnToConsultation ? returnToConsultationView : undefined} onClearFocus={clearLinkedUniversity} /></React.Suspense>
        </div>}
        {(loggedInStudent || loggedInAdmin || (loggedInTeacher && teacherHasGradeAccess)) && keepTabMounted("susiNaviBeta") && <div style={{ display: tab === "susiNaviBeta" ? "block" : "none" }}>
          <React.Suspense fallback={<LoadState title="수시 NAVI"/>}><MemoSusiNaviBetaView
            key={activeStudentSid || "staff"}
            isAdmin={!!loggedInAdmin} onOpenData={onOpenAdminData}
            selectedStudent={susiNaviStudent}
            workspaceRequest={workspaceRequest}
            favorites={favoriteItemsFor(activeStudentSid)}
            onToggleFavorite={activeStudentSid ? item => toggleFavorite(activeStudentSid, item) : undefined}
            onOpenCases={!loggedInStudent ? (name, department, admissionType) => openCaseUniversity(name, false, department, admissionType) : undefined}
            onOpenConsultation={activeStudentSid ? target => {
              if (target==="notes" && !loggedInStudent) setConsultRequest({sid:activeStudentSid});
              navigateGradeTab("consultation");
            } : undefined}
            focusUniversity={tab === "susiNaviBeta" ? linkedUniversity : ""}
            focusDepartment={tab === "susiNaviBeta" ? linkedDepartment : ""}
            caseRows={gdb?.admissionCases || []}
          /></React.Suspense>
        </div>}
        {tab === "classGrades" && canClassGrades && (
          <ClassGradeOverview onPrintRoom={rooms.length ? setPrintRoom : null} classQuery={classQuery} clearClassQuery={clearClassQuery} startAll={isGradeHead} viewMemory={classViews} preset={requestedGradePreset} presetNonce={requestedGradeTabNonce} examWorkspaces={examWorkspaces} gdb={gdb} roster={roster} currentGrade={currentGrade} homeroomClass={staffHomeClass || ""} isAdmin /* 학급담임도 관리자처럼 학년 전체 반을 고를 수 있음(처음엔 자기 반) */ onOpenStudent={(sid,metric) => {
            setClassReportSid(sid);
            setClassMetric(metric || "overall");
            setLookupSid(sid);
            navigateGradeTab("lookup", { fromClass: true });
          }} onCounsel={teacherHasGradeAccess ? (sid,metric) => {
            setClassReportSid(sid);
            setClassMetric(metric);
            setLookupSid(sid);
            setConsultRequest({ sid });
            navigateGradeTab("consultation", { fromClass:true });
          } : null} />
        )}
        {tab === "class" && staffHomeClass && teacherHasGradeAccess && (
          <ClassStudentAccounts onGrades={canClassGrades ? () => navigateGradeTab("classGrades") : undefined} homeroomClass={staffHomeClass} accounts={accounts} roster={roster} />
        )}
      </div>
    </div></EnrolledSubjectsContext.Provider>
  );
}

function TabBtn({ active, onClick, label }) {
  return <button onClick={onClick} style={{ ...btn.tab, ...(active ? btn.tabActive : {}) }}>{label}</button>;
}

/* ============================================================
   학생: 내 성적 상담 화면 (구글시트 "성적(상담용, 등급변환)" 재현)
   ============================================================ */

function mockStudentName(sid, roster, gdb, entryYear) {
  const rosterInfo = roster?.[sid];
  if (rosterInfo?.name) return rosterInfo.name;
  for (const key of SEMESTER_KEYS.slice().reverse()) {
    const record = semesterStudentRecord(gdb.semesterData, entryYear, key, sid);
    if (record?.name) return record.name;
  }
  return "";
}
function buildStudentComparisonRow(sid, studentInfo, gdb) {
  if (!sid || !gdb) return null;
  const legacySemesterRecords = WORK_YEAR > FIRST_YEAR ? [] : SEMESTER_KEYS.map(key => gdb.semesterData?.[key]?.students?.[sid] || null);
  const legacyLatest = legacySemesterRecords.slice().reverse().find(Boolean) || null;
  const metaRecord = Array.isArray(gdb.studentAccounts)
    ? gdb.studentAccounts.find(student => String(student.id) === String(sid))
    : gdb.studentAccounts?.[sid];
  const entryYear = inferEntryYear({ studentInfo, metaRecord, sid, latestSemesterRecord: legacyLatest, cohortSettings: gdb.cohortSettings });
  const semesterRecords = SEMESTER_KEYS.map(key => semesterStudentRecord(gdb.semesterData, entryYear, key, sid));
  const latestRecord = semesterRecords.slice().reverse().find(Boolean) || legacyLatest;
  const gradeSystem = Number(entryYear) >= 2025 ? 5 : 9;
  const subjectLists = semesterRecords.map(record => record?.subjects || null);
  const groups = computeAllGroupAverages(subjectLists, gradeSystem);
  const lastIndex = subjectLists.reduce((found, subjects, index) => subjects?.length ? index : found, -1);
  const valueFor = group => ({
    primary: gradeSystem === 5 ? groups?.[group]?.avg5 ?? null : groups?.[group]?.avg9 ?? null,
    converted: gradeSystem === 5 ? groups?.[group]?.avg9 ?? null : null,
  });
  return {
    sid: String(sid),
    name: studentInfo?.name || latestRecord?.name || metaRecord?.name || "이름 미등록",
    classNumber: studentInfo?.class ?? latestRecord?.class ?? metaRecord?.class ?? "-",
    number: studentInfo?.number ?? latestRecord?.number ?? metaRecord?.number ?? "-",
    entryYear,
    gradeSystem,
    overall: valueFor("전과목"),
    coreAll: valueFor("국영수사과"),
    coreScience: valueFor("국영수과"),
    coreSocial: valueFor("국영수사"),
    semesterSubjects: subjectLists,
    latestKey: lastIndex >= 0 ? SEMESTER_KEYS[lastIndex] : "",
    latestPrimary: lastIndex >= 0 ? (gradeSystem === 5 ? groups?.전과목?.perSemester5?.[lastIndex] : groups?.전과목?.perSemester9?.[lastIndex]) ?? null : null,
    latestConverted: lastIndex >= 0 && gradeSystem === 5 ? groups?.전과목?.perSemester9?.[lastIndex] ?? null : null,
    trend: SEMESTER_KEYS.map((key, index) => ({ key, value: gradeSystem === 5 ? groups?.전과목?.perSemester5?.[index] ?? null : groups?.전과목?.perSemester9?.[index] ?? null })).filter(item => item.value != null),
    // 반별 성적의 교과 조합 필터용: 조합마다 학기별 평균.
    trendsBy: Object.fromEntries([["overall", "전과목"], ["coreAll", "국영수사과"], ["coreSocial", "국영수사"], ["coreScience", "국영수과"]].map(([field, group]) => [field, SEMESTER_KEYS.map((key, index) => ({ key, value: gradeSystem === 5 ? groups?.[group]?.perSemester5?.[index] ?? null : groups?.[group]?.perSemester9?.[index] ?? null })).filter(item => item.value != null)])),
  };
}

// 담임·관리자용 학급 성적. 교과 성적표를 먼저 보여 주고, 분포와 평균은 요약에서 펼칩니다.
const CLASS_GRADE_CSS = `
.cg{display:grid;grid-template-columns:minmax(0,1fr);gap:16px;font-variant-numeric:tabular-nums}
.cg-card{background:var(--kdn-surface,#fff);border:1px solid var(--kdn-line,#e3e6ec);border-radius:20px;overflow:hidden}
.cg-board{display:grid;grid-template-columns:minmax(300px,1.05fr) minmax(300px,1.2fr) minmax(280px,1fr);border-top:1px solid var(--kdn-line,#e3e6ec)}
.cg-pn{display:flex;flex-direction:column;gap:14px;min-width:0;padding:18px 22px 20px}
.cg-pn+.cg-pn{border-left:1px solid var(--kdn-line,#e3e6ec)}
.cg-pn h4{display:flex;align-items:baseline;justify-content:space-between;gap:8px;margin:0;font-size:15px;font-weight:800;color:var(--kdn-ink,#1f2430)}
.cg-pn h4 span{font-size:13px;font-weight:600;color:var(--kdn-muted,#6b7280)}
.cg-sum{width:100%;border-collapse:separate;border-spacing:0;table-layout:fixed;border:1px solid var(--kdn-line,#e3e6ec);border-radius:12px;overflow:hidden;font-variant-numeric:tabular-nums}
.cg-sum th,.cg-sum td{text-align:center;border-left:1px solid var(--kdn-line,#e3e6ec)}
.cg-sum tr>*:first-child{border-left:0}
.cg-sum th{height:32px;padding:0 6px;font-size:13px;font-weight:700;color:var(--kdn-ink-soft,#4b5263);background:var(--kdn-surface-2,#f4f5f7)}
.cg-sum th.av{background:#fdeee5;color:#8f3a0c}
.cg-sum td{height:44px;font-size:18px;font-weight:800;color:var(--kdn-ink,#1f2430)}
.cg-sum td small{margin-left:2px;font-size:13px;font-weight:600;color:var(--kdn-muted,#6b7280)}
.cg-sum td.av{font-size:22px;color:#c2410c;background:#fff8f3}
.cg-sum td.up{color:#13804f}.cg-sum td.dn{color:#c0262d}
.cg-sum tbody+thead th{border-top:1px solid var(--kdn-line,#e3e6ec)}
.cg-sum thead+tbody td{border-top:1px solid var(--kdn-line,#e3e6ec)}
.cg-scale{position:relative;margin:26px 6px 0;padding-bottom:44px}
.cg-scale .bar{height:10px;border-radius:999px}
.cg-scale .pin{position:absolute;top:5px;transform:translateX(-50%);width:0}
.cg-scale .pin::before{content:"";position:absolute;left:-1px;top:-11px;width:2px;height:22px;z-index:1;border-radius:2px;background:var(--kdn-ink,#1f2430)}
.cg-scale .pin b{position:absolute;bottom:13px;left:0;transform:translateX(-50%);padding:2px 8px;border-radius:999px;font-size:13px;font-weight:800;white-space:nowrap;font-variant-numeric:tabular-nums}
.cg-scale .pin.cls b{background:#c2410c;color:#fff}
.cg-scale .pin.cls::before{background:#c2410c}
.cg-scale .pin.all::before{height:40px}
.cg-scale .pin.all b{bottom:auto;top:30px;background:var(--kdn-surface,#fff);color:var(--kdn-ink-soft,#4b5263);box-shadow:inset 0 0 0 1px var(--kdn-line,#d6d9df)}
.cg-scale .ticks{position:absolute;left:0;right:0;top:16px}
.cg-scale .ticks span{position:absolute;transform:translateX(-50%);font-size:12.5px;color:var(--kdn-muted,#6b7280);font-variant-numeric:tabular-nums}
.cg-dist{position:relative;display:grid;grid-template-columns:repeat(var(--n),minmax(0,1fr));gap:6px;align-items:end;flex:1;min-height:150px;padding-top:22px;border-bottom:1px solid var(--kdn-line,#d6d9df);background:linear-gradient(var(--kdn-line,#eef0f4) 1px,transparent 1px) 0 22px/100% 25%}
.cg-dist .b{display:flex;flex-direction:column;justify-content:flex-end;align-items:center;height:100%;min-width:0}
.cg-dist .b i{display:block;width:100%;max-width:40px;min-height:2px;border-radius:5px 5px 0 0;transform-origin:bottom;animation:cgBarIn .5s cubic-bezier(.23,1,.32,1) both}
.cg-dist .c{font-size:13px;font-weight:800;color:var(--kdn-ink,#1f2430);font-variant-numeric:tabular-nums;line-height:1.5}
.cg-dist .b{position:relative;z-index:1}
.cg-dist .c{padding:0 4px;border-radius:4px;background:var(--kdn-surface,#fff)}
.cg-dist-x{position:relative;display:grid;grid-template-columns:repeat(var(--n),minmax(0,1fr));gap:6px;margin-top:-6px;padding-bottom:26px}
.cg-dist-x .avp{position:absolute;bottom:0;transform:translateX(-50%);padding:1px 8px;border-radius:999px;background:#c2410c;color:#fff;font-size:12.5px;font-weight:800;white-space:nowrap;font-variant-numeric:tabular-nums}
.cg-dist-x .avp::before{content:"";position:absolute;left:50%;top:-5px;margin-left:-4px;border:4px solid transparent;border-top:0;border-bottom:5px solid #c2410c}
.cg-dist-x span{text-align:center;font-size:13px;color:var(--kdn-muted,#6b7280);font-variant-numeric:tabular-nums}
@keyframes cgBarIn{from{transform:scaleY(0)}to{transform:scaleY(1)}}
.cg-pn h4 .lg{display:inline-flex;align-items:center;gap:6px}
.cg-pn{--cg-series-class:#ae430f;--cg-series-year:var(--kdn-muted,#536879)}
html[data-kd-ui="dark"] .cg-pn{--cg-series-class:#ffbb88;--cg-series-year:#bdd1e2}
.cg-pn h4 .lg i{box-sizing:border-box;display:inline-block;width:10px;height:10px;border:2px solid var(--cg-series-class);border-radius:50%;margin-left:6px}
.cg-pn h4 .lg i.all{border:0;background:var(--cg-series-year)}
.cg-trend{width:100%;max-width:360px;height:auto;align-self:center;overflow:visible}
.cg-trend .gl{stroke:var(--kdn-line,#eef0f4);stroke-width:1}
.cg-trend .gy{font-size:10px;fill:var(--kdn-muted,#8a92a0)}
.cg-trend .gx{font-size:11px;fill:var(--kdn-muted,#6b7280);text-anchor:middle}
.cg-trend polyline{fill:none;stroke-linejoin:round;stroke-linecap:round}
.cg-trend polyline.cls{stroke:var(--cg-series-class);stroke-width:3}
.cg-trend polyline.all{stroke:var(--cg-series-year);stroke-width:2}
.cg-trend circle.cls{fill:var(--kdn-surface,#fff);stroke:var(--cg-series-class);stroke-width:2.5}
.cg-trend circle.all{fill:var(--cg-series-year)}
.cg-trend .v{font-size:11px;font-weight:800;fill:var(--cg-series-class);text-anchor:middle;font-variant-numeric:tabular-nums}
.cg-trend-empty{display:grid;place-items:center;flex:1;min-height:120px;font-size:14px;color:var(--kdn-muted,#6b7280)}
.cg-move{display:grid;gap:8px;container-type:inline-size}
.cg-move small{font-size:13px;color:var(--kdn-muted,#55677b);text-align:center;word-break:keep-all}
.cg-move .st{display:flex;height:10px;overflow:hidden;border-radius:999px;background:var(--kdn-surface-2,#eef0f4);gap:2px}
.cg-move .st .up{background:#13804f}.cg-move .st .eq{background:#c8ccd4}.cg-move .st .dn{background:#c0262d}
.cg-move dl{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));margin:0;border:1px solid var(--kdn-line,#e3e6ec);border-radius:10px;overflow:hidden}
.cg-move dl div{display:flex;align-items:center;justify-content:center;gap:6px;height:36px;font-variant-numeric:tabular-nums}
.cg-move dl div+div{border-left:1px solid var(--kdn-line,#e3e6ec)}
@container (max-width:280px){.cg-move dl div{height:auto;padding-block:5px;flex-direction:column;gap:1px}}
.cg-move dt{font-size:13px;font-weight:700;color:var(--kdn-ink-soft,#4b5263)}
.cg-move dd{margin:0;font-size:15px;font-weight:800;color:var(--kdn-ink,#1f2430)}
.cg-move .up dt,.cg-move .up dd{color:#13804f}.cg-move .dn dt,.cg-move .dn dd{color:#c0262d}
.cg-hist-split.is-one{display:block;border-top:1px solid var(--kdn-line,#e3e6ec)}
.cg-tone{display:inline-flex!important;align-items:center;gap:7px}
.cg-tone i{width:10px;height:10px;border-radius:3px;box-shadow:inset 0 0 0 1px rgba(0,0,0,.1)}
.cg-trow{display:flex;align-items:center;justify-content:center;gap:10px}
.cg-spark{flex:none;overflow:visible}
.cg-spark polyline{fill:none;stroke-width:2;stroke-linejoin:round;stroke-linecap:round;stroke:var(--kdn-muted,#8a92a0)}
.cg-spark circle{fill:var(--kdn-muted,#8a92a0)}
@media (max-width:1100px){.cg-board{grid-template-columns:repeat(2,minmax(0,1fr))}.cg-pn:nth-child(3){grid-column:1/-1;border-left:0;border-top:1px solid var(--kdn-line,#e3e6ec)}}
@media (max-width:700px){.cg-board{grid-template-columns:1fr}.cg-pn+.cg-pn{border-left:0;border-top:1px solid var(--kdn-line,#e3e6ec)}}
@media (prefers-reduced-motion:reduce){.cg-dist .b i{animation:none}}
.cg-hero{display:flex;align-items:center;justify-content:space-between;gap:14px;flex-wrap:wrap;padding:20px 24px;background:radial-gradient(420px 160px at 100% 0%,rgba(226,83,26,.32),transparent),linear-gradient(160deg,#17181d,#2a221c);color:#f4f1ea}
.cg-hero h3{display:flex;align-items:center;gap:9px;margin:0;font-size:21px;font-weight:800;color:#fff;letter-spacing:-.01em}
.cg-hero p{margin:5px 0 0;font-size:13.5px;color:#cfccc5}
.cg-hero-tools{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.cg-seg{display:inline-flex;gap:2px;padding:3px;border-radius:12px;background:rgba(255,255,255,.1)}
.cg-seg button{min-height:34px;padding:0 14px;border:0;border-radius:9px;background:transparent;color:#e5e1d8;font:inherit;font-size:13.5px;font-weight:700;cursor:pointer}
.cg-seg button.is-on{background:#fff;color:#1f2430}
.cg-hero select{min-height:40px;padding:0 12px;border-radius:10px;border:1px solid rgba(255,255,255,.25);background:rgba(255,255,255,.08);color:#fff;font:inherit;font-size:14px;font-weight:700}
.cg-hero select option{color:#1f2430}
.cg-ghost{display:inline-flex;align-items:center;gap:6px;min-height:40px;padding:0 14px;border-radius:10px;border:1px solid rgba(255,255,255,.3);background:transparent;color:#fff;font:inherit;font-size:13.5px;font-weight:700;cursor:pointer}
.cg-kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:0;padding:0;border-top:1px solid var(--kdn-line,#e3e6ec);border-bottom:1px solid var(--kdn-line,#e3e6ec)}
.cg-kpi{display:grid;gap:8px;align-content:start;padding:18px 22px;background:var(--kdn-surface,#fff)}
.cg-kpi+.cg-kpi{border-left:1px solid var(--kdn-line,#e3e6ec)}
.cg-kpi-l{display:flex;align-items:center;gap:8px;font-size:13px;font-weight:700;color:var(--kdn-muted,#5d6574)}
.cg-kpi-l i{display:grid;place-items:center;width:28px;height:28px;border-radius:9px;font-style:normal}
.cg-kpi-v{display:flex;align-items:baseline;gap:4px;font-size:30px;font-weight:800;line-height:1.05;color:var(--kdn-ink,#1f2430);letter-spacing:-.02em}
.cg-kpi-v small{font-size:14px;font-weight:700;color:var(--kdn-muted,#5d6574)}
.cg-kpi-n{display:flex;align-items:center;gap:6px;flex-wrap:wrap;font-size:12.5px;color:var(--kdn-muted,#5d6574)}
.cg-pill{display:inline-flex;align-items:center;gap:3px;padding:2px 8px;border-radius:999px;font-size:12px;font-weight:700;white-space:nowrap}
.cg-up{background:#e7f6ec;color:#15803d}.cg-down{background:#fdecec;color:#c0262d}.cg-flat{background:var(--kdn-surface-2,#f1f3f6);color:var(--kdn-muted,#5d6574)}
.cg-split{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.cg-split span{display:grid;gap:2px;padding:6px 10px;border-radius:10px}
.cg-split b{font-size:24px;font-weight:800;line-height:1.1}.cg-split small{font-size:12px;font-weight:600}
.cg-hist{padding:14px 20px 20px}
.cg-hist-split{display:grid;grid-template-columns:repeat(2,minmax(0,1fr))}
.cg-hist-split>.cg-hist+.cg-hist{border-left:1px solid var(--kdn-line,#e3e6ec)}
@media (max-width:900px){.cg-hist-split{grid-template-columns:1fr}.cg-hist-split>.cg-hist+.cg-hist{border-left:0;border-top:1px solid var(--kdn-line,#e3e6ec)}}
.cg-sec-h{display:flex;align-items:baseline;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-bottom:12px}
.cg-sec-h b{font-size:16px;font-weight:800;color:var(--kdn-ink,#1f2430)}
.cg-sec-h span{font-size:12.5px;color:var(--kdn-muted,#5d6574)}
.cg-bars{display:grid;grid-template-columns:repeat(var(--n),minmax(0,1fr));gap:12px;align-items:end;height:150px;padding:0 4px;border-bottom:1px solid var(--kdn-line,#e3e6ec);background:linear-gradient(var(--kdn-line,#eef0f4) 1px,transparent 1px) 0 0/100% 37.5px}
.cg-bar{display:flex;flex-direction:column;align-items:center;justify-content:flex-end;gap:5px;height:100%}
.cg-bar b{font-size:15px;font-weight:800;color:var(--kdn-ink,#1f2430)}.cg-bar b small{margin-left:3px;font-size:11.5px;font-weight:600;color:var(--kdn-muted,#5d6574)}
.cg-bar i{display:block;width:62%;max-width:72px;border-radius:8px 8px 3px 3px}
.cg-axis{display:grid;grid-template-columns:repeat(var(--n),minmax(0,1fr));gap:12px;padding:8px 4px 0}
.cg-axis span{text-align:center;font-size:12.5px;font-weight:600;color:var(--kdn-muted,#5d6574);white-space:nowrap}
.cg-axis span.is-avg{color:#c2410c;font-weight:800}
.cg-table-wrap{overflow-x:auto}
.cg-table{width:100%;min-width:900px;border-collapse:separate;border-spacing:0}
.cg-table th{position:sticky;top:0;padding:11px 14px;text-align:left;font-size:12.5px;font-weight:700;color:var(--kdn-muted,#5d6574);background:var(--kdn-surface-2,#f6f7fa);border-bottom:1px solid var(--kdn-line,#e3e6ec);white-space:nowrap}
.cg-table td{padding:12px 14px;border-bottom:1px solid var(--kdn-line,#eef0f4);font-size:14px;color:var(--kdn-ink-soft,#3a4150);vertical-align:middle}
.cg-table tbody tr:last-child td{border-bottom:0}
.cg-table tbody tr:hover td{background:var(--kdn-surface-2,#fafbfc)}
.cg-table .r{text-align:right}.cg-table .c{text-align:center}
.cg-rank{display:inline-grid;place-items:center;width:30px;height:30px;border-radius:999px;font-size:13.5px;font-weight:800;background:var(--kdn-surface-2,#f1f3f6);color:var(--kdn-ink-soft,#3a4150)}
.cg-rank.top{background:#fff0e6;color:#c2410c;box-shadow:inset 0 0 0 1.5px #f6b48f}
.cg-name{display:grid;gap:2px;border:0;background:transparent;padding:0;text-align:left;font:inherit;cursor:pointer}
.cg-name b{font-size:14.5px;font-weight:700;color:var(--kdn-ink,#1f2430)}.cg-name:hover b{color:#c2410c}
.cg-name small{font-size:12px;color:var(--kdn-muted,#5d6574)}
.cg-big{display:block;font-size:17px;font-weight:800;color:var(--kdn-ink,#1f2430)}
.cg-sub{display:block;font-size:12px;color:var(--kdn-muted,#5d6574)}
.cg-tone{display:inline-block;min-width:54px;padding:4px 9px;border-radius:8px;text-align:center;font-size:13.5px;font-weight:700}
.cg-t1{background:#fde4d6;color:#b23e0c}.cg-t2{background:#fff0e6;color:#c2410c}.cg-t3{background:#fef6ee;color:#9a5b2b}.cg-t4{background:var(--kdn-surface-2,#f1f3f6);color:var(--kdn-ink-soft,#3a4150)}
.cg-chg{display:flex;align-items:center;justify-content:flex-end;gap:8px;white-space:nowrap}
.cg-chg span{font-size:13px;color:var(--kdn-muted,#5d6574)}.cg-chg b{font-size:15px;font-weight:800;color:var(--kdn-ink,#1f2430)}
.cg-steps{display:flex;align-items:flex-end;gap:0}
.cg-step{display:grid;justify-items:center;gap:1px;min-width:62px;padding:0 8px;border-left:1px solid var(--kdn-line,#e3e6ec)}
.cg-step:first-child{border-left:0;padding-left:0}
.cg-step small{font-size:11px;color:var(--kdn-muted,#8a92a0)}
.cg-step b{font-size:14.5px;font-weight:700;color:var(--kdn-ink-soft,#3a4150)}
.cg-step.last b{font-size:15.5px;font-weight:800;color:var(--kdn-ink,#1f2430)}
.cg-step em{font-style:normal;font-size:11.5px;font-weight:700}
.cg-takers{display:inline-flex;align-items:center;gap:5px;height:32px;padding:0 12px;border-radius:99px;border:1px solid var(--kdn-control-line,#d6dbe3);background:var(--kdn-surface,#fff);color:var(--kdn-ink-soft,#3a4150);font:inherit;font-size:13px;font-weight:800;cursor:pointer}.cg-takers small{font-weight:600;color:var(--kdn-muted,#6b7280)}
.cg-takers.is-on{background:var(--kdn-ink,#1f2430);border-color:var(--kdn-ink,#1f2430);color:var(--kdn-bg,#fff)}.cg-takers.is-on small{color:inherit;opacity:.75}
.cg-name b{overflow-wrap:anywhere;word-break:keep-all}.cg-ids{flex-wrap:nowrap}.cg-ids em{white-space:nowrap}
.cg-mx-legend{display:flex;flex-wrap:wrap;align-items:center;gap:8px 18px;padding:12px 16px;border-bottom:1px solid var(--kdn-line,#eef0f4);font-size:13px;color:var(--kdn-ink-soft,#3a4150)}
.cg-mx-legend span{display:inline-flex;align-items:center;gap:7px}.cg-mx-legend em{margin-left:auto;font-style:normal;color:var(--kdn-muted,#6b7280)}
.cg-mx-legend b,.cg-subj td.cg-mx b{display:inline-block;min-width:46px;padding:3px 8px;border-radius:8px;font-size:15px;font-weight:800;color:var(--kdn-ink,#1f2430);font-variant-numeric:tabular-nums}
.cg-mx-legend b.is-best,.cg-subj td.cg-mx b.is-best{background:#dcfce7;color:#15803d;box-shadow:inset 0 0 0 1.5px #86efac}
.cg-mx-legend b.is-worst,.cg-subj td.cg-mx b.is-worst{background:#fee2e2;color:#b91c1c;box-shadow:inset 0 0 0 1.5px #fca5a5}
[data-kd-ui="dark"] .cg-mx-legend b.is-best,[data-kd-ui="dark"] .cg-subj td.cg-mx b.is-best{background:rgba(34,197,94,.16);color:#86efac;box-shadow:inset 0 0 0 1.5px rgba(34,197,94,.45)}
[data-kd-ui="dark"] .cg-mx-legend b.is-worst,[data-kd-ui="dark"] .cg-subj td.cg-mx b.is-worst{background:rgba(239,68,68,.16);color:#fca5a5;box-shadow:inset 0 0 0 1.5px rgba(239,68,68,.45)}
.cg-mx-legend i,.cg-subj td.cg-mx small{font-style:normal;font-size:12px;font-weight:800}
.cg-subj td.cg-mx small{display:block;margin-top:3px}
.cg-mx-legend .up,.cg-subj td.cg-mx small.up{color:#15803d}.cg-mx-legend .down,.cg-subj td.cg-mx small.down{color:#c0262d}.cg-subj td.cg-mx small.eq{color:var(--kdn-muted,#8a92a0)}
[data-kd-ui="dark"] .cg-mx-legend .up,[data-kd-ui="dark"] .cg-subj td.cg-mx small.up{color:#86efac}[data-kd-ui="dark"] .cg-mx-legend .down,[data-kd-ui="dark"] .cg-subj td.cg-mx small.down{color:#fca5a5}
.cg-subj td.cg-mx{background:var(--kdn-surface,#fff)!important}
.cg-table .cg-rank{background:var(--kdn-surface-2,#f1f3f6)!important;color:var(--kdn-ink,#1f2430)!important;font-size:15px!important;box-shadow:none!important}
.cg-table .cg-rank.top{background:#fff0e6!important;color:#c2410c!important;box-shadow:inset 0 0 0 1.5px #f6b48f!important}
[data-kd-ui="dark"] .cg-table .cg-rank.top{background:rgba(249,115,22,.16)!important;color:#fdba8c!important}
.cg-sj-rank{min-width:34px!important;height:28px!important;background:var(--kdn-surface-2,#f1f3f6);color:var(--kdn-ink,#1f2430)!important;font-size:15px!important}
.cg-table td.cg-conv{font-size:15px;font-weight:700;color:var(--kdn-ink-soft,#4b5263);font-variant-numeric:tabular-nums}
.cg-sjt{border-collapse:separate;border-spacing:0}
.cg-sjt th,.cg-sjt td{border-right:0!important;text-align:center!important}
.cg-sjt thead th{padding:9px 8px!important;font-size:12.5px!important;font-weight:700;color:var(--kdn-muted,#6b7280)!important;background:var(--kdn-surface-2,#f6f7fa)!important;border-bottom:1px solid var(--kdn-line,#e3e6ec)}
.cg-sjt thead th.sem{padding:10px 8px 6px!important}.cg-sjt thead th.sem span{display:block;font-size:12px;font-weight:600}.cg-sjt thead th.sem b{display:block;margin-top:1px;font-size:14px;font-weight:800;color:var(--kdn-ink,#1f2430)}
.cg-sjt .gstart{border-left:1px solid var(--kdn-line,#e3e6ec)!important}
.cg-sjt tbody td{padding:10px 8px!important;background:var(--kdn-surface,#fff)!important;border-bottom:1px solid var(--kdn-line,#eef0f4);font-size:14.5px;color:var(--kdn-ink,#1f2430)}
.cg-sjt tbody tr:hover td{background:color-mix(in srgb,var(--kdn-accent,#ea580c) 5%,var(--kdn-surface,#fff))!important}
.cg-sj-rank{display:inline-grid;place-items:center;min-width:28px;height:26px;padding:0 6px;border-radius:8px;font-size:14px;font-weight:800;color:var(--kdn-ink-soft,#3a4150)}
.cg-sj-rank.top{background:color-mix(in srgb,var(--kdn-accent,#ea580c) 13%,var(--kdn-surface,#fff));color:var(--kdn-accent-text,#c2410c)}
.cg-table td.cg-sj-dim{font-size:14px;color:var(--kdn-ink-soft,#5d6574);font-variant-numeric:tabular-nums}
.cg-table td.cg-sj-name{font-size:15px;color:var(--kdn-ink,#1f2430);font-weight:700;line-height:1.35;overflow-wrap:anywhere;word-break:keep-all}
.cg-sj-name button{all:unset;cursor:pointer;overflow-wrap:anywhere}.cg-sj-name button:hover{color:var(--kdn-accent-text,#c2410c);text-decoration:underline}
.cg-sjt td.cg-sj-num{font-size:15.5px;font-weight:800;font-variant-numeric:tabular-nums}
.cg-sjt td.cg-sj-rk b{font-size:15px;font-weight:700;font-variant-numeric:tabular-nums}.cg-sjt td.cg-sj-rk small{font-size:12px;color:var(--kdn-muted,#8a92a0)}
.cg-sjt td.cg-sj-gr{font-size:16px;font-weight:800;font-variant-numeric:tabular-nums}
.cg-sjt td.cg-sj-miss{color:var(--kdn-muted,#8a92a0);font-size:13px}
.cg-ach{display:inline-grid;place-items:center;min-width:28px;height:24px;padding:0 6px;border-radius:7px;font-size:13px;font-weight:800;background:var(--kdn-surface-2,#eef0f4);color:var(--kdn-ink,#1f2430)}
.cg-ach.a-A{background:#dcfce7;color:#15803d}.cg-ach.a-B{background:#e0ecff;color:#1d4ed8}.cg-ach.a-C{background:#fef3c7;color:#92400e}.cg-ach.a-D{background:#ffedd5;color:#c2410c}.cg-ach.a-E{background:#fee2e2;color:#b91c1c}
.cg-foot{padding:11px 16px;font-size:12.5px;color:var(--kdn-muted,#5d6574);border-top:1px solid var(--kdn-line,#eef0f4);background:var(--kdn-surface-2,#fafbfc)}
.cg-cmp{display:grid;gap:4px;padding:18px 20px}
.cg-legend{display:flex;align-items:center;gap:12px;flex-wrap:wrap;font-size:12.5px;color:var(--kdn-muted,#5d6574)}
.cg-legend span{display:inline-flex;align-items:center;gap:6px}.cg-legend i{width:10px;height:10px;border-radius:3px}
.cg-row{display:grid;grid-template-columns:76px minmax(0,1fr) 150px;gap:16px;align-items:center;padding:10px 12px;border-radius:12px}
.cg-row:hover{background:var(--kdn-surface-2,#f6f7fa)}
.cg-row.mine{background:#fff7f1;box-shadow:inset 3px 0 0 #e2531a}
.cg-row-n{border:0;background:transparent;padding:0;text-align:left;font:inherit}
.cg-row-n b{display:block;font-size:15px;font-weight:800;color:var(--kdn-ink,#1f2430)}.cg-row-n small{font-size:12px;color:var(--kdn-muted,#5d6574)}
.cg-stack{display:flex;gap:2px;height:22px}
.cg-stack span{display:flex;align-items:center;justify-content:center;min-width:6px;border-radius:6px;font-size:12px;font-weight:700}
.cg-row-s{display:grid;justify-items:end;gap:3px}.cg-row-s b{font-size:16px;font-weight:800;color:var(--kdn-ink,#1f2430)}
.cg-cnt{display:grid;justify-items:center;gap:1px;line-height:1.1}
.cg-cnt b{font-size:16px;font-weight:800;color:var(--kdn-ink,#1f2430)}.cg-cnt b em{font-style:normal;margin-left:1px;font-size:11.5px;font-weight:600;color:var(--kdn-muted,#5d6574)}
.cg-cnt small{font-size:11.5px;font-weight:600;color:var(--kdn-muted,#8a92a0)}
.cg-table{table-layout:fixed}
.cg-table td.grp,.cg-table th.grp{border-left:1px solid var(--kdn-line,#e3e6ec)}
.cg-table tbody tr:nth-child(even) td{background:var(--kdn-surface-2,#fafbfc)}
.cg-table{border:0}
.cg-table th,.cg-table td{border-right:1px solid var(--kdn-line,#e3e6ec)}
.cg-table th:last-child,.cg-table td:last-child{border-right:0}
.cg-table th{padding:12px 14px;font-size:13px;color:var(--kdn-ink-soft,#3a4150)}
.cg-table td{padding:14px 16px;border-bottom:1px solid var(--kdn-line,#e3e6ec)}
.cg-table td.c .cg-big{font-size:18px;letter-spacing:.01em;font-variant-numeric:tabular-nums}
.cg-table td.c .cg-sub{margin-top:3px;font-size:12px}
.cg-table .cg-name{gap:4px}.cg-table .cg-name b{font-size:15px}
.cg-table .cg-tone{min-width:62px;padding:6px 10px;font-size:14.5px;font-variant-numeric:tabular-nums}
.cg-table .cg-chg{justify-content:center;gap:10px}.cg-table .cg-chg b{font-size:16px;font-variant-numeric:tabular-nums}
.cg-table .cg-steps{justify-content:stretch;width:100%}
.cg-table .cg-step{flex:1 1 0;gap:3px;min-width:70px;padding:0 10px}
.cg-table .cg-step:first-child{padding-left:10px}
.cg-table .cg-step small{font-size:11.5px}
.cg-table .cg-step b{font-size:15.5px;font-variant-numeric:tabular-nums;letter-spacing:.01em}
.cg-table .cg-step.last b{font-size:16.5px}
.cg-table .cg-step em{font-size:12px;font-variant-numeric:tabular-nums}
.cg-sortbar{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin:2px 0 8px}
.cg-sortbar>span{font-size:13px;font-weight:700;color:var(--kdn-muted,#5d6574)}
.cg-sortbar button{min-height:32px;padding:0 12px;border-radius:999px;border:1px solid var(--kdn-line,#e3e6ec);background:var(--kdn-surface,#fff);font:inherit;font-size:13px;font-weight:700;color:var(--kdn-ink-soft,#3a4150);cursor:pointer}
.cg-sortbar button.is-on{background:var(--kdn-ink,#1f2430);border-color:var(--kdn-ink,#1f2430);color:var(--kdn-surface,#fff)}
.cg-row{grid-template-columns:40px 104px minmax(0,1fr) 110px}
.cg-row-n small{white-space:nowrap}
.cg-tablebar{display:flex;flex-wrap:wrap;align-items:center;gap:10px;padding:12px 16px;border-bottom:1px solid var(--kdn-line,#e3e6ec)}
.cg-tablebar .cg-seg{background:var(--kdn-surface-2,#f1f3f6);border:1px solid var(--kdn-line,#e3e6ec)}
.cg-tablebar .cg-seg button{color:var(--kdn-ink-soft,#3a4150)}
.cg-tablebar .cg-seg button.is-on{background:var(--kdn-ink,#1f2430);color:var(--kdn-surface,#fff)}
[data-kd-ui="dark"] .cg-tablebar .cg-seg button.is-on{background:var(--kdn-accent,#f97316);color:#fff}
.cg-table .cg-rank{display:inline-flex;align-items:center;justify-content:center;width:auto;min-width:40px;height:28px;padding:0 8px;border-radius:8px;gap:1px;line-height:1}
.cg-table .cg-rank small{font-size:10.5px;font-weight:700;opacity:.75}
.cg-ids{display:inline-flex;gap:5px;align-items:center;margin-top:2px}
.cg-ids em{font-style:normal;font-size:12px;font-weight:700;line-height:1;padding:3px 6px;border-radius:6px}
.cg-ids .cg-no{background:var(--kdn-surface-2,#f1f3f6);color:var(--kdn-ink-soft,#3a4150)}
.cg-ids .cg-sid{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;letter-spacing:.02em;background:transparent;color:var(--kdn-muted,#5d6574);border:1px solid var(--kdn-line,#e3e6ec)}
.cg-table .cg-step small{display:inline-flex;align-items:center;gap:5px;padding:2px 9px 2px 7px;border-radius:7px;background:var(--sem-bg);color:var(--sem-c)!important;font-size:11.5px!important;font-weight:800;letter-spacing:.01em}
.cg-table .cg-step small::before{content:"";width:3px;height:11px;border-radius:2px;background:var(--sem-c)}
.cg-table .cg-step b{margin-top:2px}
.cg-table .cg-step.t1:not(.y1){border-left:2px solid var(--kdn-line-strong,#cfd4dc)}
.cg-step.y1{--sem-c:#1d4ed8;--sem-bg:#e8efff}.cg-step.y2{--sem-c:#047857;--sem-bg:#e3f6ee}.cg-step.y3{--sem-c:#6d28d9;--sem-bg:#efeafd}
[data-kd-ui="dark"] .cg-step.y1{--sem-c:#93c5fd;--sem-bg:rgba(59,130,246,.16)}[data-kd-ui="dark"] .cg-step.y2{--sem-c:#6ee7b7;--sem-bg:rgba(16,185,129,.16)}[data-kd-ui="dark"] .cg-step.y3{--sem-c:#c4b5fd;--sem-bg:rgba(139,92,246,.18)}
.cg-semtable .cg-semhead span{display:inline-flex;align-items:center;gap:6px;padding:3px 10px;border-radius:8px;background:var(--sem-bg);color:var(--sem-c);font-size:12.5px;font-weight:800}
.cg-semtable .cg-semhead span::before{content:"";width:8px;height:8px;border-radius:99px;background:var(--sem-c)}
.cg-semhead.y1,.cg-semcell.y1{--sem-c:#1d4ed8;--sem-bg:#e8efff;--sem-tint:rgba(37,99,235,.035)}.cg-semhead.y2,.cg-semcell.y2{--sem-c:#047857;--sem-bg:#e3f6ee;--sem-tint:rgba(5,150,105,.04)}.cg-semhead.y3,.cg-semcell.y3{--sem-c:#6d28d9;--sem-bg:#efeafd;--sem-tint:rgba(124,58,237,.04)}
[data-kd-ui="dark"] .cg-semhead.y1,[data-kd-ui="dark"] .cg-semcell.y1{--sem-c:#93c5fd;--sem-bg:rgba(59,130,246,.18);--sem-tint:rgba(59,130,246,.06)}[data-kd-ui="dark"] .cg-semhead.y2,[data-kd-ui="dark"] .cg-semcell.y2{--sem-c:#6ee7b7;--sem-bg:rgba(16,185,129,.18);--sem-tint:rgba(16,185,129,.06)}[data-kd-ui="dark"] .cg-semhead.y3,[data-kd-ui="dark"] .cg-semcell.y3{--sem-c:#c4b5fd;--sem-bg:rgba(139,92,246,.2);--sem-tint:rgba(139,92,246,.07)}
.cg-semtable td.cg-semcell{background-image:none}
.cg-semtable td.cg-semcell b{display:block;font-size:15.5px;font-weight:700;color:var(--kdn-ink-soft,#3a4150);font-variant-numeric:tabular-nums}
.cg-semtable td.cg-semcell.last b{font-size:16.5px;font-weight:800;color:var(--kdn-ink,#1f2430)}
.cg-semtable td.cg-semcell em{display:block;margin-top:2px;font-style:normal;font-size:12px;font-weight:700;font-variant-numeric:tabular-nums}
.cg-semtable th.ybreak,.cg-semtable td.ybreak{border-left:2px solid var(--kdn-line-strong,#cfd4dc)!important}
.cg-semtable thead tr.h1 th{height:42px;box-sizing:border-box}
.cg-semtable thead tr.h2 th{padding:7px 10px!important}
.cg-semtable thead th{z-index:3}
@media (min-width:1000px){
  .cg-card{overflow:clip}
  .cg-table-wrap.is-sticky{overflow:visible}
  .cg-semtable thead tr.h1 th{position:sticky;top:var(--cg-sticky-top,70px)}
  .cg-semtable thead tr.h2 th{position:sticky;top:calc(var(--cg-sticky-top,70px) + 42px)}
  .cg-sjt thead th{z-index:3}
  .cg-sjt thead tr.h1 th{position:sticky;top:var(--cg-sticky-top,70px);height:54px;box-sizing:border-box}
  .cg-sjt thead tr.h2 th{position:sticky;top:calc(var(--cg-sticky-top,70px) + 54px)}
}
.cg-exam-mode{display:flex;align-items:center;gap:8px;padding:10px 16px 0;font-size:12.5px;font-weight:800;color:var(--kdn-muted,#5d6574)}
.cg-exam-mode .cg-seg{display:inline-flex;gap:2px;padding:3px;border-radius:10px;background:var(--kdn-surface-2,#f1f3f6);border:1px solid var(--kdn-line,#dfe2e8)}
.cg-exam-mode .cg-seg button{height:30px;padding:0 12px;border:0;border-radius:8px;background:transparent;color:var(--kdn-ink-soft,#3a4150);font:inherit;font-size:13px;font-weight:800;cursor:pointer;opacity:1}
.cg-exam-mode .cg-seg button.is-on{background:var(--kdn-ink,#1f2430);color:var(--kdn-surface,#fff)}
.cg-exam-grade{display:inline-block;min-width:54px;padding:3px 9px;border-radius:99px;font-size:13px;font-weight:850;background:var(--kdn-surface-2,#f1f3f6);color:var(--kdn-ink,#1f2430)}
.cg-exam-grade.g1{background:color-mix(in srgb,var(--n1) 18%,transparent);color:var(--n1)}.cg-exam-grade.g2{background:color-mix(in srgb,var(--n2) 16%,transparent);color:var(--n2)}
.cg-subject-pick{min-height:38px;max-width:210px;padding:0 10px;border-radius:11px;border:1px solid rgba(255,255,255,.22);background:rgba(255,255,255,.1);color:#f5f1ea;font:inherit;font-size:13.5px;font-weight:700}
.cg-subject-pick option,.cg-subject-pick optgroup{color:#1f2430;background:#fff}
.cg-subject-pick.is-on{background:#fff;color:#1f2430;border-color:#fff}
.cg-none{display:inline-block;padding:3px 10px;border-radius:7px;background:var(--kdn-surface-2,#f1f3f6);border:1px dashed var(--kdn-line,#d6dbe3);font-size:12.5px;font-weight:700;color:var(--kdn-muted,#5d6574)}
.cg-none.sm{padding:1px 7px;font-size:12px!important}
.cg-miss{display:block;margin-top:2px;font-size:11.5px;color:var(--kdn-muted,#8a92a0)}
.cg-subhint{margin-left:8px;font-size:12.5px;font-weight:600;color:var(--kdn-muted,#5d6574)}
.cg-subj td,.cg-subj th{padding:10px 10px!important}
.cg-subj .sticky{position:sticky;left:0;z-index:1;background:var(--kdn-surface,#fff);min-width:150px;text-align:left}
.cg-subj thead .sticky{z-index:2;background:var(--kdn-surface-2,#f6f7fa)}
.cg-subj td.sticky b{display:block;font-size:14.5px;color:var(--kdn-ink,#1f2430)}.cg-subj td.sticky small{font-size:12px;color:var(--kdn-muted,#5d6574)}
.cg-subj .cg-mean{font-size:15px;color:var(--kdn-ink,#1f2430);font-variant-numeric:tabular-nums}
.cg-subj td.cg-heat{background:var(--heat)!important}
.cg-subj td.cg-heat b{display:block;font-size:15.5px;font-weight:800;color:var(--kdn-ink,#1f2430);font-variant-numeric:tabular-nums}
.cg-subj td.cg-heat b.is-best{text-decoration:underline;text-decoration-thickness:2px;text-underline-offset:3px}
.cg-subj td.cg-heat small{font-size:11.5px;font-weight:700;color:var(--kdn-ink-soft,#3a4150);opacity:.8}
.cg-subj th.is-mine{color:#c2410c!important}.cg-subj td.is-mine{box-shadow:inset 2px 0 0 #f97316,inset -2px 0 0 #f97316}
.cg-tablebar>b{font-size:14.5px;color:var(--kdn-ink,#1f2430);margin-right:auto}.cg-tablebar>span{font-size:13px;font-weight:700;color:var(--kdn-muted,#5d6574)}
.cg-metric button{white-space:nowrap}
.cg-rk{display:inline-grid;place-items:center;width:28px;height:28px;border-radius:999px;font-size:13px;font-weight:800;background:var(--kdn-surface-2,#f1f3f6);color:var(--kdn-ink-soft,#3a4150)}
.cg-rk.top{background:#fff0e6;color:#c2410c;box-shadow:inset 0 0 0 1.5px #f6b48f}
.cg-row-s small{font-size:12px;color:var(--kdn-muted,#5d6574)}
@media (max-width:900px){.cg-row{grid-template-columns:34px 60px minmax(0,1fr)}.cg-row-s{grid-column:3}}
@media (max-width:900px){.cg-row{grid-template-columns:34px 92px minmax(0,1fr)}.cg-row-s{grid-column:2 / -1;justify-items:start;grid-auto-flow:column;gap:8px}}
@media print{.cg-hero-tools{display:none}}
@media (max-width:640px){
.cg-seg{max-width:100%;flex-wrap:wrap}.cg-seg button{padding:0 11px;font-size:13px}
.cg-kpis{gap:0;padding:0}.cg-kpi{padding:12px 13px}.cg-kpi:last-child{grid-column:1 / -1}.cg-kpi-v{font-size:24px}
.cg-hist{padding:12px}.cg-bars,.cg-axis{gap:4px;padding-left:0;padding-right:0}
.cg-bar b{font-size:13px;text-align:center;line-height:1.15}.cg-bar b small{display:block;margin:0;font-size:10.5px}
.cg-axis span{font-size:10.5px;white-space:normal;line-height:1.15;word-break:keep-all}
}
/* 표 통일(사용자 규칙): 칸마다 1px 선 · 가운데 정렬 · 몸통 글자 15px 한 크기 · 강조는 굵기·색으로 */
.cg-table th,.cg-table td,.cg-sjt th,.cg-sjt td{border-right:1px solid var(--kdn-line,#e3e6ec)!important;border-bottom:1px solid var(--kdn-line,#e3e6ec)!important;text-align:center!important;vertical-align:middle}
.cg-table tr>*:last-child,.cg-sjt tr>*:last-child{border-right:0!important}
.cg-table tbody tr:last-child td{border-bottom:0!important}
.cg-table thead th{height:auto;padding:10px 10px!important;font-size:13.5px!important;font-weight:700!important;color:var(--kdn-ink-soft,#3a4150)!important;background:var(--kdn-surface-2,#f4f5f7)!important}
.cg-table thead th.res,.cg-sjt thead th.sem{background:#fdeee5!important;color:#8f3a0c!important}
.cg-sjt thead th.sem span{color:#8f3a0c!important}.cg-sjt thead th.sem b{color:#7a2a08!important}
.cg-table tbody td{height:50px;padding:8px 10px!important;font-size:15px!important;font-weight:600;color:var(--kdn-ink,#1f2430)}
.cg-table td.cg-sj-dim{font-size:15px!important;font-weight:500!important;color:var(--kdn-ink-soft,#4b5263)!important}
.cg-table td.cg-sj-name{font-size:15px!important;font-weight:700!important}
.cg-table .cg-big,.cg-table td.c .cg-big{display:inline-flex;font-size:16px!important;font-weight:800}
.cg-table td.cg-conv{font-size:15px!important;font-weight:600!important}
.cg-semtable td.cg-semcell b,.cg-semtable td.cg-semcell.last b{display:inline;font-size:15px!important}
.cg-semtable td.cg-semcell.last b{font-weight:800}
.cg-semtable td.cg-semcell em{display:inline;margin:0 0 0 6px!important;font-size:12.5px!important}
.cg-sjt td.cg-sj-num,.cg-sjt td.cg-sj-rk b,.cg-sjt td.cg-sj-gr{font-size:15px!important}
.cg-sjt td.cg-sj-rk{white-space:nowrap}.cg-sjt td.cg-sj-rk small{font-size:12.5px!important}
.cg-table .cg-rank,.cg-table .cg-sj-rank{font-size:14px!important;height:28px!important}
.cg-table .cg-rank small{font-size:11px}
.cg-gchip{display:inline-grid;place-items:center;min-width:28px;height:26px;padding:0 6px;border-radius:7px;font-size:14px;font-weight:800}
.cg-table tbody tr:hover td{background:color-mix(in srgb,#f08c2e 6%,var(--kdn-surface,#fff))!important}
`;
// 교과 조합 4개. 개별 과목(공통국어1·문학 등)은 'subj:과목명' 지표로 따로 고릅니다.
const CLASS_METRICS = [["overall", "전교과"], ["coreAll", "국수영사과"], ["coreSocial", "국수영사"], ["coreScience", "국수영과"]];

function useComparisonRows(source) {
  const { method } = useConversionPreference();
  const enabled = source.some(row => row.gradeSystem === 5 && row.overall.primary != null);
  const statistical = method === "statistical";
  const {data, status} = useReportBetaData(enabled && statistical);
  const rows = useMemo(() => enabled && statistical
    ? source.map(row => statisticalComparisonRow(row, data, CLASS_METRICS)) : source, [source, enabled, statistical, data]);
  const picker = enabled && <select className="cg-conversion-picker no-print" aria-label="비교표 9등급 환산" title="통계 Beta는 교과 조합별 평균과 해당 조합의 통계표로 환산합니다."
    value={method} onChange={event => selectConversion(event.target.value)}>
    <option value="statistical">{!statistical || data ? "통계 Beta" : status === "empty" || status === "error" ? "통계 Beta · 미연결" : "통계 Beta · 로딩 중"}</option>
    <option value="legacy">기존 환산</option>
  </select>;
  return { rows, picker, statistical };
}

const SUBJECT_METRIC = "subj:";
const EXAM_METRIC = "exam:";
const subjectGradesOf = (row, name) => SEMESTER_KEYS.map((key, index) => {
  const list = (row?.semesterSubjects?.[index] || []).filter(subject => String(subject?.subject || "").trim() === name).map(getSubjectGrade).filter(value => value != null);
  return { key, value: list.length ? list.reduce((sum, v) => sum + v, 0) / list.length : null };
});
// 과목 보기에서 한 학기의 그 과목 기록(원점수·석차·등급·성취도). 같은 이름이 둘이면 첫 번째.
const subjectRecordOf = (row, name, key) => (row?.semesterSubjects?.[SEMESTER_KEYS.indexOf(key)] || []).find(subject => String(subject?.subject || "").trim() === name && getSubjectGrade(subject) != null) || null;
const CG_BAND_COLORS = ["#c2410c", "#ea7a1a", "#f5a623", "#f7cf5a", "#c9d3df", "#9aa9bc", "#6b7c93"];
const classToneClass = (value, scale) => {
  if (value == null) return "cg-t4";
  const t = Math.min(1, Math.max(0, (value - 1) / (scale - 1)));
  return t < 0.15 ? "cg-t1" : t < 0.3 ? "cg-t2" : t < 0.45 ? "cg-t3" : "cg-t4";
};
const fmt2 = value => (value == null || !Number.isFinite(Number(value)) ? "-" : Number(value).toFixed(2));
const changeTone = d => (d == null ? "cg-flat" : d > 0.004 ? "cg-up" : d < -0.004 ? "cg-down" : "cg-flat");
const changeMark = d => (d > 0.004 ? "▲" : d < -0.004 ? "▼" : "＝");
// 반 비교 순위 기준(낮을수록 좋은 값은 오름차순, 비율·상승폭은 내림차순).
const CLASS_SORTS = [
  { key: "mean", label: "평균", value: stat => stat.mean, fmt: stat => fmt2(stat.mean) },
  { key: "median", label: "중앙값", value: stat => stat.median, fmt: stat => fmt2(stat.median) },
  { key: "best", label: "최고 성적", value: stat => stat.best, fmt: stat => fmt2(stat.best) },
  { key: "top", label: "1등급대 비율", value: stat => (stat.n ? stat.top / stat.n : null), desc: true, fmt: stat => (stat.n ? `${Math.round(stat.top / stat.n * 100)}%` : "-") },
  { key: "change", label: "직전 학기 상승", value: stat => stat.change, desc: true, fmt: stat => (stat.change == null ? "-" : `${changeMark(stat.change)}${Math.abs(stat.change).toFixed(2)}`) },
];
// 반 성적 요약 칸: 흰 카드 4개(학생 수 · 반 평균 · 1등급대 · 직전 학기 변화)
// 등급 색(성적 산출과 같은 주황→노랑 계단). 낮은(좋은) 등급일수록 진합니다.
const CG_RAMP5 = ["#c2410c", "#f08c2e", "#f7cf5a", "#b9c4d2", "#6b7c93"];
const CG_RAMP7 = ["#c2410c", "#ea7a1a", "#f5a623", "#f7cf5a", "#c9d3df", "#9aa9bc", "#6b7c93"];
const cgTone = (value, scale) => {
  if (value == null) return null;
  const t = Math.min(1, Math.max(0, (value - 1) / Math.max(1, scale - 1)));
  return CG_RAMP5[Math.min(4, Math.floor(t * 5))];
};
// 과목별 자료에서 중간 학기 자체가 빠진 경우에도 해당 구간을 연결하지 않는다.
function trendDomain(rows, available) {
  const byKey = new Map(rows.filter(available).map(row => [row.key,row]));
  const keys = SEMESTER_KEYS.filter(key => byKey.has(key));
  if (!keys.length) return [];
  return SEMESTER_KEYS.slice(SEMESTER_KEYS.indexOf(keys[0]), SEMESTER_KEYS.indexOf(keys.at(-1)) + 1)
    .map(key => byKey.get(key) || { key });
}

// 반 성적 요약판: 반 평균 표 + 평균 위치 막대 | 누적 분포 | 학기별 추이(반 · 학년) + 직전 학기 대비 인원
function ClassGradeBoard({ metricLabel = "전교과", rows, graded, val, avg, gradeMean, scale, stepsOf, bins, counts, labels = null, trend = [] }) {
  const values = graded.map(val).sort((a, b) => a - b);
  const median = values.length ? (values.length % 2 ? values[(values.length - 1) / 2] : (values[values.length / 2 - 1] + values[values.length / 2]) / 2) : null;
  const topCount = values.filter(v => v < 2).length;
  const gap = avg != null && gradeMean != null ? gradeMean - avg : null;
  const maxCount = Math.max(1, ...counts);
  const ramp = bins.length === 5 ? CG_RAMP5 : CG_RAMP7;
  const lo = 1, hi = labels ? bins.length + 0.5 : scale;
  const pos = v => `${Math.min(100, Math.max(0, ((v - lo) / (hi - lo)) * 100))}%`;
  // 분포 막대 위 평균선 위치(구간 안에서 비례)
  const avgX = avg == null ? null : (() => { const i = bins.findIndex(([a, b]) => avg >= a && avg < b); if (i < 0) return null; const [a, b] = bins[i]; return ((i + (avg - a) / (b - a)) / bins.length) * 100; })();
  // 학기별 추이 선 그래프(낮을수록 위)
  const W = 300, H = 150, PX = 54, PY = 24;
  const pts = trendDomain(trend, item => item.cls != null || item.all != null);
  const fromKey = pts.at(-2)?.key, toKey = pts.at(-1)?.key;
  const { up, down, flat:same, missing } = countTrendDirections(rows, stepsOf, fromKey, toKey);
  const ys = pts.flatMap(item => [item.cls, item.all]).filter(v => v != null);
  const yMin = ys.length ? Math.floor((Math.min(...ys) - 0.1) * 4) / 4 : 1, yMax = ys.length ? Math.ceil((Math.max(...ys) + 0.1) * 4) / 4 : scale;
  const x = i => pts.length < 2 ? W / 2 : PX + (i * (W - PX * 2)) / (pts.length - 1);
  const y = v => PY + ((v - yMin) / Math.max(0.01, yMax - yMin)) * (H - PY * 2);
  const line = key => pts.map((item, i) => item[key] == null ? null : {x:x(i), y:y(item[key]), value:item[key]});
  return <div className="cg-board">
    <section className="cg-pn is-avg">
      <h4>반 평균 <span>{scale}등급제 · {metricLabel}</span></h4>
      <table className="cg-sum">
        <thead><tr><th className="av">반 평균</th><th>학년 평균</th><th>차이</th></tr></thead>
        <tbody><tr><td className="av">{fmt2(avg)}</td><td>{fmt2(gradeMean)}</td><td className={gap == null ? "" : gap > 0.004 ? "up" : gap < -0.004 ? "dn" : ""}>{gap == null ? "-" : `${gap > 0.004 ? "▲" : gap < -0.004 ? "▼" : ""}${Math.abs(gap).toFixed(2)}`}</td></tr></tbody>
        <thead><tr><th>학생</th><th>{scale === 5 ? "1등급대" : "1등급대"}</th><th>중앙값</th></tr></thead>
        <tbody><tr><td>{rows.length}<small>명</small></td><td>{topCount}<small>명</small></td><td>{fmt2(median)}</td></tr></tbody>
      </table>
      <div className="cg-scale" title="왼쪽일수록 좋은 등급">
        {rawColors(() => <div className="bar" style={{ background: `linear-gradient(90deg,${CG_RAMP5.join(",")})` }} />)}
        {gradeMean != null && <span className="pin all" style={{ left: pos(gradeMean) }}><b>학년 {fmt2(gradeMean)}</b></span>}
        {avg != null && <span className="pin cls" style={{ left: pos(avg) }}><b>반 {fmt2(avg)}</b></span>}
        <div className="ticks">{Array.from({ length: Math.floor(hi - lo) + 1 }, (_, i) => <span key={i} style={{ left: pos(lo + i) }}>{lo + i}</span>)}</div>
      </div>
    </section>
    <section className="cg-pn">
      <h4>{labels ? "등급 분포" : "누적 분포"} <span>{graded.length}명</span></h4>
      <div className="cg-dist" style={{ "--n": bins.length }}>
        {bins.map(([a], i) => <div key={a} className="b" title={`${labels ? labels[i] : `${a.toFixed(1)}~`} ${counts[i]}명`}>
          <span className="c">{counts[i] || ""}</span>
          {rawColors(() => <i style={{ height: `${(counts[i] / maxCount) * 100}%`, background: ramp[i] || "#d6d9df" }} />)}
        </div>)}
              </div>
      <div className="cg-dist-x" style={{ "--n": bins.length }}>{bins.map(([a, b], i) => <span key={a}>{labels ? labels[i] : i === bins.length - 1 ? `${a}~` : a.toFixed(1)}</span>)}{avgX != null && <b className="avp" style={{ left: `${avgX}%` }}>반 평균 {fmt2(avg)}</b>}</div>
    </section>
    <section className="cg-pn">
      <h4>학기별 추이 <span className="lg"><i className="cls" />반<i className="all" />학년</span></h4>
      {pts.length > 1 && <TrendLegend/>}
      {pts.length ? <svg className="cg-trend" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`학기별 ${metricLabel} 평균 추이`}>
        {(() => { const step = (yMax - yMin) / 0.25 <= 4 ? 0.25 : 0.5; const out = []; for (let v = yMin; v <= yMax + 1e-9; v += step) out.push(Math.round(v * 100) / 100); return out; })().map(v => <g key={v}><line className="gl" x1={32} x2={W} y1={y(v)} y2={y(v)} /><text className="gy" x={0} y={y(v) + 4}>{v.toFixed(2)}</text></g>)}
        <GradeTrendLine className="all" points={line("all")}/>
        <GradeTrendLine className="cls" points={line("cls")}/>
        {pts.map((item, i) => <g key={item.key}>
          {item.all != null && <circle className="all" cx={x(i)} cy={y(item.all)} r={3} />}
          {item.cls != null && <><circle className="cls" cx={x(i)} cy={y(item.cls)} r={4.5} /><text className="v" x={x(i)} y={item.all != null && item.all < item.cls ? y(item.cls) + 17 : y(item.cls) - 9}>{item.cls.toFixed(2)}</text></>}
          <text className="gx" x={x(i)} y={H - 2}>{item.key.replace("-", "-")}</text>
        </g>)}
      </svg> : <div className="cg-trend-empty">학기 성적이 아직 없어요</div>}
      {pts.length > 0 && <div className="cg-move" title="직전 학기 대비">
        <small>{fromKey ? <>{fromKey} → {toKey} · 비교 {rows.length-missing}명{missing > 0 && ` · 비교 불가 ${missing}명`}</> : "직전 학기 기록 없음"}</small>
        {missing < rows.length && <>
          <div className="st">{up > 0 && <span className="up" style={{ flex: up }} />}{same > 0 && <span className="eq" style={{ flex: same }} />}{down > 0 && <span className="dn" style={{ flex: down }} />}</div>
          <dl aria-label="직전 학기 대비 인원"><div className="up"><dt>▲ 상승</dt><dd>{up}</dd></div><div className="eq"><dt>유지</dt><dd>{same}</dd></div><div className="dn"><dt>▼ 하락</dt><dd>{down}</dd></div></dl>
        </>}
      </div>}
    </section>
  </div>;
}
// 학생 한 명의 학기별 값 작은 선(낮을수록 위)
function CgSpark({ steps = [] }) {
  const list = trendDomain(steps, item => Number.isFinite(item.value));
  if (list.length < 2) return null;
  const W = 64, H = 22, vals = list.map(item => item.value).filter(Number.isFinite);
  const mn = Math.min(...vals), mx = Math.max(...vals), span = Math.max(0.3, mx - mn);
  const points = list.map(({value},i) => value == null ? null :
    { value, x:2 + i * (W - 4) / (list.length - 1), y:3 + (value - mn) / span * (H - 6) });
  return <svg className="cg-spark" viewBox={`0 0 ${W} ${H}`} width={W} height={H} aria-hidden="true">
    <GradeTrendLine points={points} miniature/>
    {points.map((point,i) => point && <circle key={i} cx={point.x} cy={point.y} r={i===points.length-1 ? 2.6 : 1.7}/>)}
  </svg>;
}
// 반 성적 › 정기시험 '전 과목 보기': 한 정기시험에서 공동 저장된 과목을 학생별로 나란히(원점수·참고 등급) 보여 주고,
// 과목 등급의 단순 평균으로 반 안 순위를 매깁니다(정기시험 파일에는 학점이 없어 가중하지 않음).
function ClassExamAll({ exam, rosterRows = [], query = "", allClasses = false, classNo = "", tableSort = "rank", onSort, onOpenStudent, part = "head" }) {
  const subjects = exam.subjects || [];
  const mean = list => (list.length ? list.reduce((sum, v) => sum + v, 0) / list.length : null);
  const rows = useMemo(() => rosterRows.map(row => {
    const cells = subjects.map(item => ({ score: item.scores[row.sid] ?? null, grade: item.grades[row.sid] ?? null }));
    const grades = cells.map(cell => cell.grade).filter(g => g != null);
    return { ...row, cells, avg: mean(grades), taken: grades.length };
  }).filter(row => row.taken > 0), [rosterRows, exam]); // eslint-disable-line react-hooks/exhaustive-deps
  const gradeAvgAll = useMemo(() => {
    const sids = new Set(subjects.flatMap(item => Object.keys(item.grades)));
    return mean([...sids].map(sid => mean(subjects.map(item => item.grades[sid]).filter(g => g != null))).filter(v => v != null));
  }, [exam]); // eslint-disable-line react-hooks/exhaustive-deps
  const rankOf = row => 1 + rows.filter(other => other.avg < row.avg - 1e-9).length;
  const where = allClasses ? "전체 반" : `${classNo}반`;
  if (part === "head") {
    const classAvg = mean(rows.map(row => row.avg));
    const gap = classAvg != null && gradeAvgAll != null ? gradeAvgAll - classAvg : null;
    const label = (icon, bg, fg, text) => <span className="cg-kpi-l"><i style={{ background: bg, color: fg }}>{icon}</i>{text}</span>;
    return <>
      <div className="cg-kpis">
        <div className="cg-kpi">{label(<UsersRound size={15} />, "#e0ecff", "#1d4ed8", "응시 학생")}<span className="cg-kpi-v">{rows.length}<small>명</small></span><span className="cg-kpi-n">{where} · {subjects.length}과목</span></div>
        <div className="cg-kpi">{label(<BarChart3 size={15} />, "#fff0e6", "#c2410c", "반 평균 등급 · 전 과목")}<span className="cg-kpi-v">{fmt2(classAvg)}</span><span className="cg-kpi-n">{gap == null ? "과목 등급 단순 평균" : <>학년 평균 {fmt2(gradeAvgAll)}<span className={`cg-pill ${changeTone(gap)}`}>{changeMark(gap)} {Math.abs(gap).toFixed(2)}</span></>}</span></div>
        <div className="cg-kpi">{label(<TrendingUp size={15} />, "#e7f6ec", "#15803d", "1등급 받은 과목 수")}<span className="cg-kpi-v">{rows.reduce((sum, row) => sum + row.cells.filter(cell => cell.grade === 1).length, 0)}<small>개</small></span><span className="cg-kpi-n">{where} 학생 전체 합</span></div>
      </div>
      <div className="cg-table-wrap"><table className="cg-table cg-subj" style={{ minWidth: 640 }}>
        <thead><tr><th className="sticky">과목</th><th className="c">응시</th><th className="c">반 평균 원점수</th><th className="c">학년 평균 원점수</th><th className="c">반 평균 등급</th><th className="c">학년 대비</th></tr></thead>
        <tbody>{subjects.map((item, index) => {
          const mine = rows.map(row => row.cells[index]).filter(cell => cell.score != null);
          const all = Object.values(item.scores);
          const myGrade = mean(mine.map(cell => cell.grade).filter(g => g != null));
          const allGrade = mean(Object.values(item.grades));
          const d = myGrade != null && allGrade != null ? allGrade - myGrade : null;
          return <tr key={item.subject}><td className="sticky"><b>{item.subject}</b><small>{item.maxScore}점 만점{item.pending ? " · 논술형 전" : ""}</small></td><td className="c">{mine.length}명</td><td className="c"><b>{mine.length ? mean(mine.map(cell => cell.score)).toFixed(1) : "-"}</b></td><td className="c">{all.length ? mean(all).toFixed(1) : "-"}</td><td className="c"><b>{fmt2(myGrade)}</b></td><td className="c">{d == null ? "-" : <span className={`cg-pill ${changeTone(d)}`}>{changeMark(d)} {Math.abs(d).toFixed(2)}</span>}</td></tr>;
        })}</tbody>
      </table></div>
    </>;
  }
  if (!rows.length) return <EmptyBox text={`${where}에 ${exam.label} 점수가 없습니다.`} />;
  const ordered = matchTermRows(rows,query).slice().sort((a, b) => tableSort === "sid" ? String(a.sid).localeCompare(String(b.sid)) : a.avg - b.avg || String(a.sid).localeCompare(String(b.sid)));
  if (!ordered.length) return <div className="cg-foot cg-no-match" role="status">검색한 학생의 시험 성적이 없습니다.</div>;
  return <section className="cg-card">
    <div className="cg-tablebar"><b>{exam.label} · 전 과목 <small className="cg-subhint">원점수 · 참고 등급(과목별 학년 석차 5등급)</small></b><span>정렬</span><div className="cg-seg" role="group" aria-label="전 과목 성적 정렬">{[["rank", "평균 등급순"], ["sid", "학번순"]].map(([key, text]) => <button key={key} type="button" aria-pressed={tableSort === key} className={tableSort === key ? "is-on" : ""} onClick={() => onSort(key)}>{text}</button>)}</div></div>
    <div className="cg-table-wrap is-sticky"><table className="cg-table cg-sjt"><colgroup><col style={{ width: 64 }} /><col style={{ width: 84 }} /><col style={{ width: 120 }} /><col style={{ width: 96 }} />{subjects.map(item => <React.Fragment key={item.subject}><col /><col /></React.Fragment>)}</colgroup>
      <thead><tr className="h1"><th rowSpan={2}>순위</th><th rowSpan={2}>학번</th><th rowSpan={2}>이름</th><th rowSpan={2}>평균 등급</th>{subjects.map(item => <th key={item.subject} colSpan={2} className="sem"><b>{item.subject}</b></th>)}</tr>
      <tr className="h2">{subjects.map(item => ["원점수", "등급"].map((text, col) => <th key={`${item.subject}-${text}`} className={col ? "" : "gstart"}>{text}</th>))}</tr></thead>
      <tbody>{ordered.map(row => { const rank = rankOf(row); return <tr key={row.sid}>
        <td><span className={`cg-sj-rank${rank <= 3 ? " top" : ""}`}>{rank}</span></td>
        <td className="cg-sj-dim">{row.sid}</td>
        <td className="cg-sj-name">{onOpenStudent ? <button type="button" data-kdn-bare onClick={() => onOpenStudent(row.sid)}>{row.name}</button> : <span>{row.name}</span>}</td>
        <td><b>{fmt2(row.avg)}</b>{row.taken < subjects.length && <small className="cg-sub"> ({row.taken}과목)</small>}</td>
        {row.cells.map((cell, index) => cell.score == null ? <td key={index} colSpan={2} className="gstart cg-sj-miss">미응시</td> : <React.Fragment key={index}>
          <td className="gstart cg-sj-num">{Number(cell.score).toFixed(1).replace(/\.0$/, "")}</td>
          <td>{cell.grade ? <span className={`cg-exam-grade g${cell.grade}`}>{cell.grade}</span> : "-"}</td>
        </React.Fragment>)}
      </tr>; })}</tbody></table></div>
    <div className="cg-foot">등급 = 과목마다 이 시험 하나만으로 본 참고 등급(학년 전체 석차, 누적 10·34·66·90%) · 평균 등급 = 응시 과목 등급의 단순 평균(학점 미반영) · 학기말 성적(NEIS)이 올라오면 이 시험은 목록에서 빠져요</div>
  </section>;
}
// 반 성적 › 정기시험 과목 보기: 원점수(높을수록 좋음) KPI·분포와 순위 | 학번 | 이름 | 원점수 | 반 석차 | 학년 석차 표.
function ClassExamStudents({ exam, rosterRows = [], query = "", allClasses = false, classNo = "", tableSort = "rank", onSort, onOpenStudent, part = "head" }) {
  const gradeScores = Object.values(exam.scores);
  const gradeRank = score => 1 + gradeScores.filter(other => other > score + 1e-9).length;
  // 학년 전체 원점수로 석차 → 5등급(누적 10·34·66·90%, 동점은 같은 등급). 성적 산출 화면과 같은 계산입니다.
  const gradeBySid = useMemo(() => new Map(Object.entries(examGrades(exam.scores))), [exam]);
  const gradeMean = gradeScores.length ? gradeScores.reduce((sum, v) => sum + v, 0) / gradeScores.length : null;
  const rows = rosterRows.map(row => ({ ...row, score: exam.scores[row.sid] ?? null })).filter(row => row.score != null);
  const classRank = row => 1 + rows.filter(other => other.score > row.score + 1e-9).length;
  const mean = rows.length ? rows.reduce((sum, row) => sum + row.score, 0) / rows.length : null;
  const where = allClasses ? "전체 반" : `${classNo}반`;
  const fmt1 = value => (value == null ? "-" : Number(value).toFixed(1).replace(/\.0$/, ""));
  if (part === "head") {
    const max = exam.maxScore || 100;
    // 만점의 90% 이상, 80~90%, … 50% 미만 (왼쪽이 높은 점수)
    const cuts = [0.9, 0.8, 0.7, 0.6, 0.5, 0];
    const counts = cuts.map((lo, i) => rows.filter(row => row.score / max >= lo && (i === 0 || row.score / max < cuts[i - 1])).length);
    const labels = cuts.map((lo, i) => i === cuts.length - 1 ? `${fmt1(cuts[i - 1] * max)}점 미만` : `${fmt1(lo * max)}점~`);
    const gap = mean != null && gradeMean != null ? mean - gradeMean : null;
    const top = rows.length ? Math.max(...rows.map(row => row.score)) : null;
    const low = rows.length ? Math.min(...rows.map(row => row.score)) : null;
    const label = (icon, bg, fg, text) => <span className="cg-kpi-l"><i style={{ background: bg, color: fg }}>{icon}</i>{text}</span>;
    return <>
      <div className="cg-kpis">
        <div className="cg-kpi">{label(<UsersRound size={15} />, "#e0ecff", "#1d4ed8", "응시 학생")}<span className="cg-kpi-v">{rows.length}<small>명</small></span><span className="cg-kpi-n">{where} · 학년 {gradeScores.length}명</span></div>
        <div className="cg-kpi">{label(<BarChart3 size={15} />, "#fff0e6", "#c2410c", `반 평균 · ${exam.subject}`)}<span className="cg-kpi-v">{fmt1(mean)}<small>점</small></span><span className="cg-kpi-n">{gap == null ? `${max}점 만점` : <>학년 평균 {fmt1(gradeMean)}<span className={`cg-pill ${changeTone(gap)}`}>{changeMark(gap)} {Math.abs(gap).toFixed(1)}</span></>}</span></div>
        <div className="cg-kpi">{label(<TrendingUp size={15} />, "#e7f6ec", "#15803d", "최고 · 최저")}<span className="cg-kpi-v">{fmt1(top)}<small> / {fmt1(low)}</small></span><span className="cg-kpi-n">{max}점 만점{exam.pending ? " · 논술형 전(객관식만)" : ""}</span></div>
      </div>
      {rows.length > 0 && <div className="cg-hist-split">
        <ClassGradeHistogram metricLabel={exam.subject} bins={cuts.map((_, i) => [i, i + 1])} counts={counts} total={rows.length} scale={cuts.length} avg={null} labels={labels} title={`${exam.subject} ${exam.label} 점수 분포`} note="막대 = 점수대별 학생 수" />
        <ClassGradeHistogram metricLabel={exam.subject} bins={[1, 2, 3, 4, 5].map(g => [g - 0.5, g + 0.5])} counts={[1, 2, 3, 4, 5].map(g => rows.filter(row => gradeBySid.get(row.sid) === g).length)} total={rows.length} scale={5} avg={null} labels={[1, 2, 3, 4, 5].map(g => `${g}등급`)} title="이 시험 기준 등급 분포" note="학년 전체 석차 · 5등급(누적 10·34·66·90%)" />
      </div>}
    </>;
  }
  if (!rows.length) return <EmptyBox text={`${where}에 ${exam.subject} ${exam.title} 점수가 없습니다.`} />;
  const ordered = matchTermRows(rows,query).slice().sort((a, b) => tableSort === "sid" ? String(a.sid).localeCompare(String(b.sid)) : b.score - a.score || String(a.sid).localeCompare(String(b.sid)));
  if (!ordered.length) return <div className="cg-foot cg-no-match" role="status">검색한 학생의 시험 성적이 없습니다.</div>;
  return <section className="cg-card">
    <div className="cg-tablebar"><b>{exam.subject} {exam.label} 기준</b><span>정렬</span><div className="cg-seg" role="group" aria-label="과목별 성적 정렬">{[["rank", "순위순"], ["sid", "학번순"]].map(([key, text]) => <button key={key} type="button" aria-pressed={tableSort === key} className={tableSort === key ? "is-on" : ""} onClick={() => onSort(key)}>{text}</button>)}</div></div>
    <div className="cg-table-wrap is-sticky"><table className="cg-table cg-semtable"><colgroup><col style={{ width: 70 }} /><col style={{ width: 84 }} /><col style={{ width: 130 }} /><col /><col /><col /><col /></colgroup>
      <thead><tr><th className="c">{allClasses ? "학년 순위" : "반 순위"}</th><th className="c">학번</th><th className="c">이름</th><th className="c">원점수</th><th className="c">학년 석차</th><th className="c">등급</th><th className="c">학년 평균 대비</th></tr></thead>
      <tbody>{ordered.map(row => { const rank = classRank(row); const gap = gradeMean == null ? null : row.score - gradeMean; return <tr key={row.sid}>
        <td className="c"><span className={`cg-rank${rank <= 3 ? " top" : ""}`}>{rank}<small>위</small></span></td>
        <td className="c cg-sj-dim">{row.sid}</td>
        <td className="c cg-sj-name">{onOpenStudent ? <button type="button" data-kdn-bare onClick={() => onOpenStudent(row.sid)}>{row.name}</button> : <span>{row.name}</span>}</td>
        <td className="c"><span className="cg-big">{fmt1(row.score)}</span></td>
        <td className="c" style={{ whiteSpace: "nowrap" }}><b>{gradeRank(row.score)}</b><span style={{ color: "var(--kdn-muted,#8a92a0)", fontSize: 12 }}> / {gradeScores.length}</span></td>
        <td className="c">{gradeBySid.get(row.sid) ? <span className={`cg-exam-grade g${gradeBySid.get(row.sid)}`}>{gradeBySid.get(row.sid)}등급</span> : "-"}</td>
        <td className="c">{gap == null ? "-" : <span className={`cg-pill ${changeTone(gap)}`}>{changeMark(gap)} {Math.abs(gap).toFixed(1)}</span>}</td>
      </tr>; })}</tbody></table></div>
    <div className="cg-foot">원점수 = 선생님 ZONE 성적 산출에 공동 저장한 지필 점수 · 등급 = 이 시험 하나만으로 본 참고 등급(학기말 등급과 다를 수 있음) · 순위·석차는 같은 점수면 같은 등수 · 학기 성적(NEIS)이 올라오면 학기 과목으로도 볼 수 있어요</div>
  </section>;
}
// 전교과 분포 막대: 구간 색을 단계로 바꾸고, 반 평균이 있는 구간 이름을 강조합니다.
// labels가 있으면 구간 이름 대신 그 글자를 씁니다(단일 과목 정수 등급·성취도 A~E).
function ClassGradeHistogram({ metricLabel = "전교과",  bins, counts, total, scale, avg, labels = null, title = "", note = "" }) {
  const maxCount = Math.max(1, ...counts);
  const avgBin = avg == null ? -1 : bins.findIndex(([lo, hi]) => avg >= lo && avg < hi);
  return <div className="cg-hist">
    <div className="cg-sec-h"><b>{title || `${metricLabel} 누적 분포`}</b><span>{note || "막대 = 구간별 학생 수 · 주황 글자 = 반 평균이 있는 구간"}</span></div>
    <div className="cg-bars" style={{ "--n": bins.length }}>{bins.map(([lo], index) => <div key={lo} className="cg-bar">
      <span className="cg-cnt"><b>{counts[index]}<em>명</em></b><small>{total ? `${Math.round(counts[index] / total * 100)}%` : ""}</small></span>
      {rawColors(() => <i style={{ height: `${(counts[index] / maxCount) * 74}%`, minHeight: counts[index] ? 6 : 2, background: CG_BAND_COLORS[index] || "#c0c8d3", outline: index === avgBin ? "2px solid var(--kdn-ink,#1f2430)" : "none", outlineOffset: 2 }} />)}
    </div>)}</div>
    <div className="cg-axis" style={{ "--n": bins.length }}>{bins.map(([lo, hi], index) => <span key={lo} className={index === avgBin ? "is-avg" : ""}>{index === avgBin ? "● " : ""}{labels ? labels[index] : `${lo.toFixed(1)}–${(hi > scale ? scale : hi).toFixed(1)}`}</span>)}</div>
  </div>;
}
// 직전 학기 → 최근 학기 값과 변화량(낮을수록 좋은 성적).
// 엑셀 받기: 누르면 '받을 항목' 고르는 창(상담 인쇄 항목 고르기처럼). 고른 항목은 기억해요.
const XLSX_OFF_KEY = localYearKey("kd_xlsx_off_cols");
const XLSX_DIALOG_CSS = `.kd-xlsx-overlay{position:fixed;inset:0;z-index:1500;display:grid;place-items:center;padding:20px;background:rgba(24,34,49,.42)}
.kd-xlsx-modal{width:min(620px,100%);max-height:calc(100vh - 40px);display:flex;flex-direction:column;overflow:hidden;border:1px solid #d6e0ec;border-radius:16px;background:#fff;color:#1f2430;box-shadow:0 22px 60px rgba(29,43,61,.22)}
.kd-xlsx-head{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;padding:16px 17px 12px;border-bottom:1px solid #e6ebf1}.kd-xlsx-head b{display:block;font-size:16px;color:#263b56}.kd-xlsx-head span{display:block;margin-top:4px;font-size:12.5px;color:#7b8796}
.kd-xlsx-head button{border:0;background:transparent;font-size:22px;line-height:1;color:#7b8796;cursor:pointer}
.kd-xlsx-actions{display:flex;align-items:center;gap:7px;padding:12px 17px 16px;border-top:1px solid #edf1f5}.kd-xlsx-actions button{border:1px solid #cfdae6;border-radius:10px;padding:9px 13px;background:#fff;color:#546a82;font-size:13px;font-weight:850;cursor:pointer}
.kd-xlsx-actions button.primary{background:#ea580c;border-color:#ea580c;color:#fff}.kd-xlsx-actions button:disabled{opacity:.45;cursor:not-allowed}
.kd-xlsx-body{display:grid;gap:10px;padding:13px 17px;overflow:auto}
.kd-xlsx-table h5{margin:4px 0;font-size:13px;color:#263b56}
.kd-xlsx-group{border:1px solid #dce4ed;border-radius:12px;padding:10px 12px;background:#fafbfd}
.kd-xlsx-group header{display:flex;align-items:center;gap:8px;margin-bottom:8px}.kd-xlsx-group header b{font-size:13.5px;color:#263b56}.kd-xlsx-group header small{font-size:12px;color:#7b8796}
.kd-xlsx-group header button{margin-left:auto;border:1px solid #cfdae6;border-radius:8px;padding:5px 10px;background:#fff;color:#546a82;font-size:12px;font-weight:800;cursor:pointer}
.kd-xlsx-group>div{display:flex;flex-wrap:wrap;gap:6px}
.kd-xlsx-group label{display:inline-flex;align-items:center;gap:6px;min-height:34px;padding:0 11px;border:1px solid #dce4ed;border-radius:999px;background:#fff;color:#7b8796;font-size:13px;font-weight:700;cursor:pointer;text-decoration:line-through}
.kd-xlsx-group label.is-on{border-color:#ea580c;background:#fff4ec;color:#9a3412;text-decoration:none}
.kd-xlsx-group label input{width:15px;height:15px;accent-color:#ea580c}`;
const readOff = () => { try { return new Set(JSON.parse(localStorage.getItem(XLSX_OFF_KEY) || "null") || ["__delta__"]); } catch { return new Set(["__delta__"]); } };
function XlsxButton({ className = "", getRoot, fileName = "성적", label = "엑셀", summaries = [] }) {
  const [tables, setTables] = useState(null);
  const open = () => {
    const found = [...summaries, ...collectVisibleTables(getRoot?.())];
    if (!found.length) { window.alert("내보낼 표가 없어요."); return; }
    setTables(found);
  };
  return <>
    <button type="button" className={className} data-kdn-bare onClick={open} title="지금 화면의 표를 엑셀 파일로 저장"><FileSpreadsheet size={15} />{label}</button>
    {tables && <XlsxDialog tables={tables} fileName={typeof fileName === "function" ? fileName() : fileName} onClose={() => setTables(null)} />}
  </>;
}
function XlsxDialog({ tables, fileName, onClose }) {
  const [off, setOff] = useState(() => {
    const saved = readOff();
    // 처음엔 변화량 열을 빼 둡니다(__delta__ 표시), 그 밖엔 지난번에 뺀 열을 그대로
    const set = new Set([...saved].filter(x => x !== "__delta__"));
    if (saved.has("__delta__")) tables.forEach(t => (t.aoa[0] || []).forEach(h => { if (String(h).includes("변화량")) set.add(String(h)); }));
    return set;
  });
  const [busy, setBusy] = useState(false);
  useEffect(() => { const onKey = e => { if (e.key === "Escape") onClose(); }; window.addEventListener("keydown", onKey); return () => window.removeEventListener("keydown", onKey); }, [onClose]);
  const toggle = h => setOff(cur => { const next = new Set(cur); if (next.has(h)) next.delete(h); else next.add(h); return next; });
  const setMany = (hs, on) => setOff(cur => { const next = new Set(cur); hs.forEach(h => (on ? next.delete(h) : next.add(h))); return next; });
  const allHeaders = tables.flatMap(t => (t.aoa[0] || []).map(String)).filter(Boolean);
  const count = allHeaders.filter(h => !off.has(h)).length;
  const run = async () => {
    setBusy(true);
    const deltaHeaders = allHeaders.filter(h => h.includes("변화량"));
    const remember = [...off].filter(h => !h.includes("변화량"));
    if (deltaHeaders.length && deltaHeaders.every(h => off.has(h))) remember.push("__delta__");
    try { localStorage.setItem(XLSX_OFF_KEY, JSON.stringify(remember)); } catch { /* 무시 */ }
    const picked = tables.map(t => ({ ...t, aoa: pickColumns(t.aoa, (t.aoa[0] || []).filter(h => !off.has(String(h)))) })).filter(t => t.aoa[0]?.length);
    try {
      const ok = await writeWorkbook(picked, fileName, { loadXLSX });
      if (!ok) window.alert("고른 항목이 없어요."); else onClose();
    } catch {
      window.alert("엑셀 파일을 만들지 못했습니다. 선택한 항목을 확인하고 다시 시도해 주세요.");
    } finally {
      setBusy(false);
    }
  };
  return <div className="kd-xlsx-overlay no-print" role="dialog" aria-modal="true" aria-label="엑셀로 받을 항목" onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
    <div className="kd-xlsx-modal"><style dangerouslySetInnerHTML={{ __html: XLSX_DIALOG_CSS }} />
      <div className="kd-xlsx-head"><div><b>엑셀로 받을 항목</b><span>체크한 항목만 칸을 나눠 숫자로 저장해요. 고른 항목은 다음에도 기억해요.</span></div><button type="button" onClick={onClose} aria-label="닫기">×</button></div>
      <div className="kd-xlsx-body">
        {tables.map((t, ti) => <div key={ti} className="kd-xlsx-table">
          {tables.length > 1 && <h5>{t.title}</h5>}
          {columnGroups(t.aoa[0] || []).map(g => { const hs = g.items.map(i => i.header); const onCount = hs.filter(h => !off.has(h)).length; return <section key={g.name} className="kd-xlsx-group">
            <header><b>{g.name}</b><small>{onCount}/{hs.length}</small><button type="button" data-kdn-bare onClick={() => setMany(hs, onCount < hs.length)}>{onCount < hs.length ? "모두 선택" : "모두 빼기"}</button></header>
            <div>{g.items.map(item => <label key={item.header} className={off.has(item.header) ? "" : "is-on"}><input type="checkbox" checked={!off.has(item.header)} onChange={() => toggle(item.header)} /><span>{item.label}</span></label>)}</div>
          </section>; })}
        </div>)}
      </div>
      <div className="kd-xlsx-actions"><button type="button" onClick={() => setMany(allHeaders, true)}>전체 선택</button><span style={{ flex: 1 }} /><button type="button" onClick={onClose}>취소</button><button type="button" className="primary" disabled={!count || busy} onClick={run}>{busy ? "만드는 중…" : `엑셀 받기 (${count}개 항목)`}</button></div>
    </div>
  </div>;
}
// 엑셀용: [직전, 최근, 변화량(+ 상승)]
function changeParts(trend = []) {
  if (!trend.length) return ["", "", ""];
  if (trend.length < 2) return ["", fmt2(trend[0].value), ""];
  const prev = trend[trend.length - 2], last = trend[trend.length - 1];
  return [fmt2(prev.value), fmt2(last.value), Number((prev.value - last.value).toFixed(2))];
}
// 휴대폰 세로 반별 성적: 순위 · 학생 · 누적 · 직전 대비 변화만 한 줄로. 학기별 표는 가로 화면에서.
function ClassRankList({ rows, ranked, val, delta, isSubject, allClasses, lastSid, onOpenStudent, convertedMetric }) {
  return <div className="kdm-rank">
    <div className="kdm-rank-hd"><span>순위</span><span>학생</span><span>누적</span><span>변화</span></div>
    {rows.map(row => { const v = val(row); const rank = ranked.get(row.sid); const d = delta(row);
      const body = <><span className={`r${rank && rank <= 3 ? " top" : ""}`}>{rank || "-"}</span><span className="nm"><b>{row.name}</b><small>{!allClasses && row.number ? `${row.number}번` : row.sid}</small></span><b className="v">{v == null ? (isSubject ? "미수강" : "-") : v.toFixed(2)}
        {convertedMetric && row.gradeSystem === 5 && <small className="cg-mobile-converted">환산 {row[convertedMetric].converted?.toFixed(2) ?? "–"}</small>}
      </b><em className={d == null ? "" : d > 0.004 ? "up" : d < -0.004 ? "down" : ""}>{d == null ? "–" : Math.abs(d) <= 0.004 ? "–" : `${d > 0 ? "▲" : "▼"}${Math.abs(d).toFixed(2)}`}</em></>;
      return onOpenStudent ? <button key={row.sid} type="button" data-kdn-bare data-selected={lastSid === row.sid || undefined} onClick={() => onOpenStudent(row.sid)}>{body}</button> : <div key={row.sid}>{body}</div>; })}
    <p className="kdm-hint">줄을 누르면 그 학생 성적으로 · 학기별 표는 휴대폰을 가로로 돌려서 봐요</p>
  </div>;
}

function SemesterChange({ trend = [], compact = false }) {
  if (compact && trend.length >= 2) { const d = trend[trend.length - 2].value - trend[trend.length - 1].value; return <span className={`cg-pill ${changeTone(d)}`}>{changeMark(d)} {Math.abs(d).toFixed(2)}</span>; }
  if (trend.length < 2) return trend.length ? <span className="cg-sub">최근 {fmt2(trend[0].value)} · 비교 없음</span> : <span className="cg-sub">-</span>;
  const prev = trend[trend.length - 2], last = trend[trend.length - 1];
  const d = prev.value - last.value;
  return <div className="cg-chg"><span>{fmt2(prev.value)} →</span><b>{fmt2(last.value)}</b><span className={`cg-pill ${changeTone(d)}`}>{changeMark(d)} {Math.abs(d).toFixed(2)}</span></div>;
}
// 학기별 전교과 평균: 칸 테두리 대신 얇은 구분선으로 나열하고, 앞 학기 대비 변화를 작게 적습니다.
// 반 비교: 반마다 등급 구간별 학생 수를 가는 막대로 쌓아 비교합니다(왼쪽일수록 상위 구간).
function ClassBandCompare({ metricLabel = "전교과",  classStats = [], scale, gradeMean, highlight = "", onPick, sortKey = "mean" }) {
  const crit = CLASS_SORTS.find(item => item.key === sortKey) || CLASS_SORTS[0];
  const bands = scale === 5
    // 색은 성적 산출 등급 색(--q1~5)과 같게: 1=빨강 … 5=파랑
    ? [[1, 2, "1등급대", "var(--q1)", "var(--qt1)", "1.00~1.99"], [2, 3, "2등급대", "var(--q2)", "var(--qt2)", "2.00~2.99"], [3, 4, "3등급대", "var(--q3)", "var(--qt3)", "3.00~3.99"], [4, 5, "4등급대", "var(--q4)", "var(--qt4)", "4.00~4.99"], [5, 5.01, "5등급", "var(--q5)", "var(--qt5)", "5.00"]]
    : [[1, 3, "1~2등급", "var(--q1)", "var(--qt1)", ""], [3, 5, "3~4등급", "var(--q2)", "var(--qt2)", ""], [5, 7, "5~6등급", "var(--q3)", "var(--qt3)", ""], [7, 9, "7~8등급", "var(--q4)", "var(--qt4)", ""], [9, 9.01, "9등급", "var(--q5)", "var(--qt5)", ""]];
  return <div className="cg-cmp">
    <div className="cg-sec-h"><b>반별 {metricLabel} 구간 비율</b><span className="cg-legend">{bands.map(([, , label, color, , range]) => <span key={label}>{rawColors(() => <i style={{ background: color }} />)}{label}{range ? ` (${range})` : ""}</span>)}{gradeMean != null && <span>학년 평균 <b style={{ fontSize: 13, color: "var(--kdn-ink,#1f2430)" }}>{gradeMean.toFixed(2)}</b></span>}</span></div>
    {classStats.map(stat => {
      const mine = stat.no === highlight;
      const counts = bands.map(([lo, hi]) => stat.list.filter(v => v >= lo && v < hi).length);
      return <div key={stat.no} className={`cg-row${mine ? " mine" : ""}`}>
        <span className={`cg-rk${stat.rank <= 3 ? " top" : ""}`}>{stat.rank}</span>
        <button type="button" className="cg-row-n" onClick={() => onPick?.(stat.no)} style={{ cursor: onPick ? "pointer" : "default" }}><b>{stat.no}반</b><small>{stat.n}명{mine ? " · 우리 반" : ""}</small></button>
        <div className="cg-stack">{rawColors(() => counts.map((count, index) => count ? <span key={index} title={`${bands[index][2]} ${count}명`} style={{ flex: count, background: bands[index][3], color: bands[index][4] }}>{count >= 2 || stat.n < 12 ? count : ""}</span> : null))}</div>
        <div className="cg-row-s"><small>{crit.label}</small><b>{crit.fmt(stat)}</b></div>
      </div>;
    })}
  </div>;
}

const CLASS_GRADES_TOUR = [
  { target: "cg-view", title: "추이·순위와 반 성적", body: "기본 화면은 학기별 순위와 평균등급을 보여 줍니다. 반 성적에서 과목별 등급·원점수·성취도를, 반 비교에서 학급별 차이를 확인하세요." },
  { target: "cg-rank-mode", title: "학기별 순위와 그래프", body: "A 성적표와 B 학생 분석에서 추이 비교를 열면 최대 4명의 순위와 평균등급을 비교할 수 있어요. 반 비교에서는 최대 4개 반을 고를 수 있어요." },
  { target: "cg-metric", title: "교과 조합", body: "전교과, 국수영사과 같은 교과 조합을 바꾸면 순위·분포·표가 그 기준으로 바뀝니다." },
  { target: "cg-pick", title: "과목별 · 정기시험 보기", body: "과목 하나만 골라 보거나, 학기말 성적 전이라면 ‘1차 정기시험 › 전 과목 보기’로 선생님들이 저장한 시험 점수와 참고 등급을 한 표로 볼 수 있어요." },
  { target: "cg-class", title: "반 고르기", body: "전체 반을 고르면 학년 순위, 한 반을 고르면 반 순위와 학년 순위를 비교할 수 있어요. 학생을 보고 돌아와도 선택한 반과 학기가 유지됩니다." },
  { target: "cg-kpis", title: "요약 보기", body: "누적 평균과 분포, 학기별 추이 그래프를 펼치거나 접을 수 있습니다." },
];
// 화면에서 이탈하면 큰 표는 해제하고 보기 설정만 계정·학년도·학년별 메모리에 둔다.
function useClassTableScroll(ref, memory, key, slot = "scroll") {
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !key) return;
    if (memory[slot]?.key === key) {
      el.scrollLeft = memory[slot].left;
      el.scrollTop = memory[slot].top;
    } else {
      el.scrollLeft = el.scrollTop = 0;
    }
    // 그래프를 열면 React가 표를 먼저 떼어 내므로 정리 시점의 좌표는 0일 수 있다.
    const remember = () => {
      if (el.isConnected) memory[slot] = { key, left: el.scrollLeft, top: el.scrollTop };
    };
    el.addEventListener("scroll", remember, { passive: true });
    return () => {
      el.removeEventListener("scroll", remember);
      remember();
    };
  }, [ref, memory, key, slot]);
}

function useClassChoice(memory, key, fallback) {
  const [value, setValue] = useState(() => memory[key] ?? fallback);
  useLayoutEffect(() => { memory[key] = value; }, [memory, key, value]);
  return [value, setValue];
}

export function ClassGradeOverview({ viewMemory, ...props }) {
  const scope = [WORK_YEAR, props.currentGrade, props.isAdmin ? "all" : "own", props.homeroomClass || ""].join("/");
  const memory = useMemo(() => viewMemory?.get(scope) ?? {}, [viewMemory, scope]);
  useLayoutEffect(() => { viewMemory?.set(scope, memory); }, [viewMemory, scope, memory]);
  return <ClassGradeView key={scope} memory={memory} {...props} />;
}

function ClassGradeView({ memory, gdb, roster, currentGrade, onPrintRoom, classQuery = "", clearClassQuery, startAll = false, homeroomClass = "", isAdmin = false, onOpenStudent: openStudent, onCounsel, examWorkspaces = null, preset = "", presetNonce = 0 }) {
  const [tourToken, setTourToken] = useState(0);
  const mobileList = useIsMobile() && isNewUi();
  const [semesterBreakdown, setSemesterBreakdown] = useClassChoice(memory, "semesterBreakdown", true);
  const [showSummary, setShowSummary] = useClassChoice(memory, "showSummary", false);
  const classes = useMemo(() => Array.from(new Set(Object.values(roster || {}).map(info => String(info?.class || "")).filter(Boolean))).sort((a, b) => Number(a) - Number(b)), [roster]);
  const [pickedClass, setPickedClass] = useClassChoice(memory, "pickedClass", startAll ? "all" : String(homeroomClass || ""));
  const [view, setView] = useClassChoice(memory, "view", "class");
  // 교과 조합 필터(기본 전교과)와 표 정렬(순위순·학번순·번호순).
  const [metric, setMetric] = useClassChoice(memory, "metric", "overall");
  const [tableSort, setTableSort] = useClassChoice(memory, "tableSort", "rank");
  // 수강자만: 고른 과목(또는 교과 조합) 성적이 있는 학생만 표에 남깁니다. 과목 보기에서는 기본으로 켭니다.
  const [takersOnly, setTakersOnly] = useClassChoice(memory, "takersOnly", true);
  const isSubject = metric.startsWith(SUBJECT_METRIC);
  // 학년 전체 학생 행을 한 번 만들어 '우리 반'과 '반 비교'가 같이 씁니다.
  const originalRows = useMemo(() => Object.entries(roster || {})
    .map(([sid, info]) => { const row = buildStudentComparisonRow(String(sid), info, gdb); return row ? { ...row, classNumber: String(info?.class || row.classNumber || ""), number: info?.number ?? row.number } : null; })
    .filter(Boolean), [roster, gdb]);
  const { rows:allRows, picker:comparisonPicker, statistical:statisticalComparison } = useComparisonRows(originalRows);
  // 학기말 성적(NEIS)이 이미 올라온 학년-학기는 그 학기 정기시험(선생님 ZONE)을 따로 보여 주지 않습니다.
  const loadedSemesters = useMemo(() => new Set(SEMESTER_KEYS.filter((key, index) => allRows.some(row => row.semesterSubjects?.[index]?.length))), [allRows]);
  // 정기시험 과목 보기: 선생님 ZONE 학교 공동본의 지필 원점수(학기 성적이 오기 전 2-2 중간고사 등)
  const isExam = metric.startsWith(EXAM_METRIC);
  const examSubjects = useMemo(() => { return examSubjectScores(examWorkspaces || {}, currentGrade, WORK_YEAR).filter(item => !loadedSemesters.has(`${currentGrade}-${item.semester}`)); }, [examWorkspaces, currentGrade, loadedSemesters]);
  const examPick = isExam ? examSubjects.find(item => `${EXAM_METRIC}${item.id}` === metric) || null : null;
  // '전 과목 보기': 한 정기시험에서 저장된 과목을 모두 학생별로 나란히
  const EXAM_ALL = `${EXAM_METRIC}ALL|`;
  const examAll = useMemo(() => {
    if (!metric.startsWith(EXAM_ALL)) return null;
    const key = metric.slice(EXAM_ALL.length);
    const list = examSubjects.filter(item => item.key === key);
    return list.length ? { key, title: list[0].title, label: list[0].label, semester: list[0].semester, subjects: list.map(item => ({ ...item, grades: examGrades(item.scores) })) } : null;
  }, [metric, examSubjects]); // eslint-disable-line react-hooks/exhaustive-deps
  // 반 비교 정기시험 표의 '평균 등급': 시험·과목마다 반 평균 등급
  const examClassGrades = useMemo(() => {
    const out = {};
    examSubjects.forEach(item => {
      const grades = examGrades(item.scores);
      const byClass = {};
      Object.entries(grades).forEach(([sid, g]) => { const no = String(roster?.[sid]?.class || Number(String(sid).slice(1, 3)) || ""); if (!no) return; (byClass[no] ||= []).push(g); });
      const mean = list => list.reduce((sum, v) => sum + v, 0) / list.length;
      const all = Object.values(grades);
      (out[item.key] ||= {})[item.subject] = { mean: all.length ? mean(all) : null, classes: Object.fromEntries(Object.entries(byClass).map(([no, list]) => [no, mean(list)])) };
    });
    return out;
  }, [examSubjects, roster]);
  // 바깥(성적 확인 기간 팝업)에서 '정기시험 전 과목'으로 열어 달라고 하면 가장 최근 시험을 엽니다.
  useEffect(() => {
    if (preset !== "examAll" || !examSubjects.length || memory.examNonce === presetNonce) return;
    memory.examNonce = presetNonce;
    const latest = examSubjects.slice().sort((a, b) => String(b.semester).localeCompare(String(a.semester)) || b.title.localeCompare(a.title, "ko"))[0];
    const sameExam = examSubjects.filter(item => item.key === latest.key);
    setView("class");
    setMetric(sameExam.length > 1 ? `${EXAM_ALL}${latest.key}` : `${EXAM_METRIC}${latest.id}`);
  }, [preset, presetNonce, examSubjects.length]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (view === "compare" && isExam) setMetric("overall"); }, [view, isExam]);
  const subjectName = isSubject ? metric.slice(SUBJECT_METRIC.length) : "";
  const metricLabel = isSubject ? subjectName : isExam ? (examPick ? `${examPick.subject} ${examPick.title}` : examAll ? `${examAll.label} 전 과목` : "정기시험") : CLASS_METRICS.find(([key]) => key === metric)?.[1] || "전교과";
  // 개별 과목: 그 과목 등급(여러 학기에 같은 이름이면 평균). 듣지 않은 학생은 값 없음 → '미수강'.
  const val = row => {
    if (!isSubject) return row?.[metric]?.primary ?? null;
    const list = subjectGradesOf(row, subjectName).filter(item => item.value != null);
    return list.length ? list.reduce((sum, item) => sum + item.value, 0) / list.length : null;
  };
  const trendOf = row => isSubject ? subjectGradesOf(row, subjectName).filter(item => item.value != null) : (row?.trendsBy?.[metric] || row?.trend || []);
  const baseClass = isAdmin
    ? (pickedClass === "all" || classes.includes(pickedClass) ? pickedClass : classes[0] || "")
    : String(homeroomClass || "");
  const studentQuery = view === "class" ? classQuery : "";
  const classNo = isAdmin ? classSearchScope(allRows, baseClass, studentQuery) : baseClass;
  const allClasses = isAdmin && classNo === "all";
  // 개별 과목 목록: 학년 학생들의 학기별 과목을 모아 학기 순서로 묶습니다(수강자 3명 이상).
  const subjectOptions = useMemo(() => {
    const map = new Map();
    for (const row of allRows) SEMESTER_KEYS.forEach((key, index) => {
      for (const subject of row.semesterSubjects?.[index] || []) {
        const name = String(subject?.subject || "").trim();
        if (!name || getSubjectGrade(subject) == null) continue;
        if (!map.has(name)) map.set(name, { name, keys: new Set(), n: 0, first: index });
        const item = map.get(name); item.keys.add(key); item.n += 1; item.first = Math.min(item.first, index);
      }
    });
    return [...map.values()].filter(item => item.n >= 3).sort((a, b) => a.first - b.first || a.name.localeCompare(b.name, "ko"));
  }, [allRows]);
  useEffect(() => {
    if (!allRows.length) return;
    if ((isExam && !examPick && !examAll) || (isSubject && !subjectOptions.some(item => item.name === subjectName))) setMetric("overall");
  }, [allRows, isExam, examPick, examAll, isSubject, subjectOptions, subjectName]);
  // 개별 과목은 그 과목이 열린 학기만 칸으로 보여주고, 듣지 않았으면 '미수강'.
  const stepsOf = row => {
    if (!isSubject) return trendOf(row);
    const keys = subjectOptions.find(item => item.name === subjectName)?.keys || new Set();
    const byKey = new Map(subjectGradesOf(row, subjectName).map(item => [item.key, item.value]));
    return SEMESTER_KEYS.filter(key => keys.has(key)).map(key => ({ key, value: byKey.get(key) ?? null }));
  };
  const rosterRows = useMemo(() => allRows.filter(row => allClasses || String(row.classNumber) === classNo).sort((a, b) => (Number(a.classNumber) || 0) - (Number(b.classNumber) || 0) || Number(a.number || 0) - Number(b.number || 0)), [allRows, classNo, allClasses]);
  const rows = useMemo(() => (isSubject && takersOnly ? rosterRows.filter(row => val(row) != null) : rosterRows), [rosterRows, isSubject, takersOnly, metric]); // eslint-disable-line react-hooks/exhaustive-deps
  // 같은 값은 같은 순위(동석차)로 둡니다. 개별 과목은 등급이 정수라 동점이 많습니다.
  // 과목 보기는 같은 등급이면 원점수 높은 학생을 앞에 둡니다.
  const scoreOf = row => { if (!isSubject) return null; const list = SEMESTER_KEYS.map(key => subjectRawScore(subjectRecordOf(row, subjectName, key))).filter(Number.isFinite); return list.length ? list.reduce((sum, v) => sum + v, 0) / list.length : null; };
  const ranked = useMemo(() => {
    const items = rows.filter(row => val(row) != null).map(row => ({ sid: row.sid, v: val(row), s: scoreOf(row) ?? -1 }));
    return new Map(items.map(me => [me.sid, 1 + items.filter(other => other.v < me.v - 1e-9 || (Math.abs(other.v - me.v) <= 1e-9 && other.s > me.s + 1e-9)).length]));
  }, [rows, metric]); // eslint-disable-line react-hooks/exhaustive-deps
  const graded = rows.filter(row => val(row) != null);
  const avg = graded.length ? graded.reduce((sum, row) => sum + val(row), 0) / graded.length : null;
  const delta = row => { const t = trendOf(row); return t.length >= 2 ? t[t.length - 2].value - t[t.length - 1].value : null; };
  const scale = allRows.some(row => row.gradeSystem === 9) ? 9 : 5;
  // 단일 과목을 한 학기만 볼 때는 등급이 정수라 1·2·…등급 막대로, 여러 학기 평균이면 소수 구간으로 나눕니다.
  const integerGrades = isSubject && graded.length > 0 && graded.every(row => Math.abs(val(row) - Math.round(val(row))) < 1e-9);
  const bins = integerGrades
    ? Array.from({ length: scale }, (_, i) => [i + 0.5, i + 1.5])
    : scale === 5 ? [[1, 1.5], [1.5, 2], [2, 2.5], [2.5, 3], [3, 3.5], [3.5, 4], [4, 5.01]] : [[1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [6, 7], [7, 9.01]];
  const counts = bins.map(([lo, hi]) => graded.filter(row => val(row) >= lo && val(row) < hi).length);
  // 단일 과목: 가장 최근 학기 성취도(A~E) 분포를 함께 보여 줍니다.
  const achievementInfo = useMemo(() => {
    if (!isSubject) return null;
    const keys = SEMESTER_KEYS.filter(key => rows.some(row => subjectRecordOf(row, subjectName, key)));
    const lastKey = keys[keys.length - 1];
    if (!lastKey) return null;
    const letters = ["A", "B", "C", "D", "E"];
    const tally = Object.fromEntries(letters.map(letter => [letter, 0]));
    let other = 0;
    rows.forEach(row => {
      const ach = String(subjectRecordOf(row, subjectName, lastKey)?.achievement || "").trim().charAt(0).toUpperCase();
      if (!ach) return;
      if (tally[ach] != null) tally[ach] += 1; else other += 1;
    });
    const total = letters.reduce((sum, letter) => sum + tally[letter], 0) + other;
    return total ? { lastKey, letters, counts: letters.map(letter => tally[letter]), total, other } : null;
  }, [isSubject, rows, subjectName]); // eslint-disable-line react-hooks/exhaustive-deps
  const ordered = matchTermRows(rows,studentQuery).slice().sort((a, b) => tableSort === "sid" ? String(a.sid).localeCompare(String(b.sid)) : tableSort === "number" ? ((Number(a.classNumber) || 0) - (Number(b.classNumber) || 0)) * (allClasses ? 1 : 0) || (Number(a.number) || 99) - (Number(b.number) || 99) : (ranked.get(a.sid) || 999) - (ranked.get(b.sid) || 999));
  // 학기 열: 이 반 학생들에게 실제로 값이 있는(또는 과목 보기에서 열린) 학기만 머리글로 한 번 보여줍니다.
  // 5등급 학생의 9등급 환산값은 별도 칸으로(머리글에만 '9등급 환산'). 과목 보기 표에는 없습니다.
  const showConverted = !isSubject && rows.some(row => row.gradeSystem === 5 && row?.[metric]?.primary != null);
  const semCols = SEMESTER_KEYS.filter(key => rows.some(row => stepsOf(row).some(item => item.key === key)));
  const semCells = row => {
    const steps = new Map(stepsOf(row).map(item => [item.key, item]));
    const lastKey = [...semCols].reverse().find(key => steps.get(key)?.value != null);
    let prev = null;
    return semCols.map((key, index) => {
      const [y, t] = key.split("-");
      const step = steps.get(key);
      const value = step?.value ?? null;
      const d = value != null && prev != null ? prev - value : null;
      if (value != null) prev = value;
      return { key, y, t, ybreak: index > 0 && t === "1", value, d, none: Boolean(step) && value == null && isSubject, last: key === lastKey };
    });
  };
  // 학기별 반 평균 · 학년 평균(요약판 선 그래프)
  const semTrend = semCols.map(key => {
    const at = list => { const vs = list.map(row => stepsOf(row).find(item => item.key === key)?.value).filter(v => v != null); return vs.length ? vs.reduce((sum, v) => sum + v, 0) / vs.length : null; };
    return { key, cls: at(rows), all: at(allRows) };
  });
  // 반 비교 통계
  const classStats = useMemo(() => classes.map(no => {
    const list = allRows.filter(row => String(row.classNumber) === no && val(row) != null).map(val).sort((a, b) => a - b);
    const missing = allRows.filter(row => String(row.classNumber) === no && val(row) == null).length;
    const mean = list.length ? list.reduce((sum, v) => sum + v, 0) / list.length : null;
    const median = list.length ? (list.length % 2 ? list[(list.length - 1) / 2] : (list[list.length / 2 - 1] + list[list.length / 2]) / 2) : null;
    const lastDeltas = allRows.filter(row => String(row.classNumber) === no).map(delta).filter(v => v != null);
    return { no, list, n: list.length, missing, mean, median, best: list[0] ?? null, top: list.filter(v => v < 2).length, change: lastDeltas.length ? lastDeltas.reduce((s, v) => s + v, 0) / lastDeltas.length : null };
  }), [classes, allRows, metric]); // eslint-disable-line react-hooks/exhaustive-deps
  const gradeMean = (() => { const all = classStats.flatMap(stat => stat.list); return all.length ? all.reduce((s, v) => s + v, 0) / all.length : null; })();
  const [cmpSort, setCmpSort] = useClassChoice(memory, "cmpSort", "mean");
  const sortedStats = useMemo(() => {
    const crit = CLASS_SORTS.find(item => item.key === cmpSort) || CLASS_SORTS[0];
    const list = classStats.slice().sort((a, b) => { const va = crit.value(a), vb = crit.value(b); if (va == null) return 1; if (vb == null) return -1; return crit.desc ? vb - va : va - vb; });
    return list.map((stat, index) => ({ ...stat, rank: index + 1 }));
  }, [classStats, cmpSort]);
  // 과목별 반 비교: 고른 학기의 과목마다 반 평균 등급을 나란히 놓고 학년 평균과의 차이로 색을 칠합니다.
  const subjectSemesters = useMemo(() => SEMESTER_KEYS.filter((key, index) => allRows.some(row => row.semesterSubjects?.[index]?.length)), [allRows]);
  const [subjectSem, setSubjectSem] = useClassChoice(memory, "subjectSem", "");
  // 선생님 ZONE에 저장한 정기시험(학교 공동본)도 같은 칩에 '2-2 1차'처럼 붙입니다. 학기 성적보다 최근 시험이면 그 시험을 먼저 보여 줍니다.
  const classExams = useMemo(() => buildClassExamCompare(examWorkspaces || {}, currentGrade, roster || {})
    // 지금 이 학년 학생들 시험만(작년 같은 학년 시험은 다른 학생들이라 뺌)
    .filter(exam => Number(exam.year) === WORK_YEAR || (!exam.year && WORK_YEAR === FIRST_YEAR))
    .map(exam => ({ ...exam, chip: `exam:${exam.key}`, gradeSem: `${currentGrade}-${exam.semester}` }))
    .filter(exam => !loadedSemesters.has(exam.gradeSem)), [examWorkspaces, currentGrade, roster, loadedSemesters]);
  const latestSem = subjectSemesters[subjectSemesters.length - 1] || "";
  const newerExam = classExams.find(exam => SEMESTER_KEYS.indexOf(exam.gradeSem) > SEMESTER_KEYS.indexOf(latestSem));
  const activeSubjectSem = subjectSemesters.includes(subjectSem) || classExams.some(exam => exam.chip === subjectSem) ? subjectSem : (newerExam?.chip || latestSem || classExams[0]?.chip || "");
  const subjectMatrix = useMemo(() => {
    const index = SEMESTER_KEYS.indexOf(activeSubjectSem);
    if (index < 0) return [];
    const map = new Map();
    for (const row of allRows) {
      for (const subject of row.semesterSubjects?.[index] || []) {
        const grade = getSubjectGrade(subject);
        if (grade == null || !subject?.subject) continue;
        const name = String(subject.subject).trim();
        if (!map.has(name)) map.set(name, { name, category: normalizeCategory(subject.category, subject.subject), all: [], byClass: {} });
        const item = map.get(name);
        item.all.push(grade);
        (item.byClass[row.classNumber] ||= []).push(grade);
      }
    }
    const mean = list => list.length ? list.reduce((sum, v) => sum + v, 0) / list.length : null;
    const order = ["국어", "수학", "영어", "사회", "과학", "한국사"];
    const rank = category => { const i = order.findIndex(key => String(category || "").includes(key)); return i < 0 ? order.length : i; };
    return [...map.values()].filter(item => item.all.length >= 3)
      .map(item => ({ ...item, mean: mean(item.all), classes: Object.fromEntries(Object.entries(item.byClass).map(([no, list]) => [no, { n: list.length, mean: mean(list) }])) }))
      .sort((a, b) => rank(a.category) - rank(b.category) || b.all.length - a.all.length || a.name.localeCompare(b.name, "ko"));
  }, [allRows, activeSubjectSem]);
  // 표 머리글 고정 위치: 상단 메뉴·작업 바(둘 다 sticky)가 실제로 붙어 있는 높이 바로 아래로 맞춥니다.
  const cgRootRef = useRef(null);
  const onOpenStudent = openStudent && (sid => {
    memory.returnY = window.scrollY || 0;
    memory.lastSid = sid;
    openStudent(sid, isExam || isSubject ? "overall" : metric);
  });
  useLayoutEffect(() => {
    if (memory.returnY == null || !allRows.length) return;
    const frame = window.requestAnimationFrame(() => {
      // 리포트에서 돌아왔을 때 위쪽 메뉴가 반 선택을 가리지 않도록 한다.
      const desk = cgRootRef.current;
      const top = desk?.querySelector(".cg-period .cg-focus-body") && window.innerWidth > 760 && !showSummary
        ? Math.max(0, Math.min(memory.returnY, window.scrollY + desk.getBoundingClientRect().top - (parseFloat(desk.style.getPropertyValue("--cg-sticky-top")) || 0) - 6))
        : memory.returnY;
      window.scrollTo?.({ top, behavior: "auto" });
      delete memory.returnY;
    });
    return () => window.cancelAnimationFrame(frame);
  }, [memory, allRows.length, showSummary]);
  useLayoutEffect(() => {
    if (typeof window === "undefined") return undefined;
    const update = () => {
      let bottom = 0;
      document.querySelectorAll(".kdn-top-nav, .kdn-work-bar").forEach(el => {
        const cs = getComputedStyle(el);
        if (cs.position !== "sticky" && cs.position !== "fixed") return;
        const rect = el.getBoundingClientRect();
        if (rect.height > 0 && rect.top <= (parseFloat(cs.top) || 0) * (el.currentCSSZoom || 1) + 1) bottom = Math.max(bottom, rect.bottom);
      });
      cgRootRef.current?.style.setProperty("--cg-sticky-top", `${Math.max(0, Math.round(bottom))}px`);
    };
    let frame = 0;
    const schedule = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(update); };
    update();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    return () => { cancelAnimationFrame(frame); window.removeEventListener("scroll", schedule); window.removeEventListener("resize", schedule); };
  }, []);
  const hasSemesterStats = sortedStats.some(stat => stat.n > 0);
  // 학기 자료가 있으면 테마에 관계없이 같은 보기로 시작합니다. 등급이 없는 과목도 원점수·성취도를 표시합니다.
  const canMatrix = isNewUi() && rosterRows.some(r => r.semesterSubjects?.some(items => items?.length));
  const matrix = canMatrix && view === "class" && metric === "overall" && (!semesterBreakdown || !hasSemesterStats);
  const activeTab = view === "class" && canMatrix && !matrix && !isExam && !isSubject ? "trend" : view;
  const selectView = tab => {
    setView(tab === "compare" ? "compare" : "class");
    setSemesterBreakdown(tab === "trend");
    if ((tab === "class" && canMatrix) || (tab === "trend" && (isSubject || isExam))) setMetric("overall");
    setShowSummary(false);
  };
  const [trendRanks, setTrendRanks] = useClassChoice(memory, "trendRanks", "table");
  const [compareRanks, setCompareRanks] = useClassChoice(memory, "compareRanks", "table");
  const [schoolRanks, setSchoolRanks] = useClassChoice(memory, "schoolRanks", true);
  const [studentSort, setStudentSort] = useClassChoice(memory, "studentSort", "rank");
  const [roomSort, setRoomSort] = useClassChoice(memory, "roomSort", "rank");
  const byRoom = view === "compare";
  const rankOption = !isSubject && !isExam && hasSemesterStats && (byRoom || !matrix);
  const rankView = byRoom ? compareRanks : trendRanks;
  const showRanks = rankOption && rankView !== "summary";
  const graph = showRanks && rankView === "graph";
  const setRankView = byRoom ? setCompareRanks : setTrendRanks;
  const yearWide = allClasses || (isAdmin && schoolRanks);
  const rankSort = byRoom ? roomSort : studentSort;
  const [studentView, setStudentView] = useClassChoice(memory, "studentView", "table");
  const [rankPage, setRankPage] = useClassChoice(memory, "rankPage", {});
  const [focusIds, setFocusIds] = useClassChoice(memory, "focusIds", {});
  const [detailGrades, setDetailGrades] = useClassChoice(memory, "detailGrades", false);
  const [mobileTerm, setMobileTerm] = useClassChoice(memory, "mobileTerm", "");
  const [chartGrades, setChartGrades] = useClassChoice(memory, "chartGrades", false);
  const [charts, setCharts] = useClassChoice(memory, "charts", {});
  const [searches, setSearches] = useClassChoice(memory, "termSearches", {});
  const context = byRoom ? "rooms" : "class/" + classNo;
  const query = studentQuery || searches[context] || "";
  const setSearch = q => {
    if (studentQuery) clearClassQuery?.();
    setSearches(prev => ({ ...prev, [studentQuery ? "class/" + baseClass : context]:q }));
  };
  const pick = ids => setCharts(prev => ({ ...prev, [context]:ids }));
  const ranking = useMemo(() => rankOption ? makeClassRanking({rows, allRows, metric, byRoom, yearWide, sort:rankSort}) : null,
    [rankOption, rows, allRows, metric, byRoom, yearWide, rankSort]);
  // 검색은 표에 보이는 행만 좁힌다. 학년·학급 순위와 학기별 분모는 다시 계산하지 않는다.
  const visibleRanking = ranking && !graph && query ? {...ranking, ordered:matchTermRows(ranking.ordered,query)} : ranking;
  const detail = showRanks && !byRoom && rankView === "student";
  const focused = !byRoom && !graph && visibleRanking
    ? visibleRanking.ordered.find(row => row.sid === focusIds[context]) ?? visibleRanking.ordered[0]
    : null;
  const choose = id => setFocusIds(prev => ({ ...prev, [context]:id }));
  useLayoutEffect(() => {
    if (detail && focused && !query && focusIds[context] !== focused.sid) choose(focused.sid);
  }, [detail, focused?.sid, context, query, focusIds]);
  const changeMode = mode => {
    if (!byRoom && (mode === "student" || mode === "table")) setStudentView(mode);
    setRankView(mode);
  };
  // 직접 고른 비교 대상은 유지하고, 상단 검색은 목록과 그래프에만 잠시 반영한다.
  const graphMatches = graph && studentQuery ? matchTermRows(ranking.ordered,studentQuery) : null;
  const graphIds = !graphMatches ? charts[context] : graphMatches.length
    ? [graphMatches[0].sid, ...(charts[context] || [])] : [];
  const selected = graph ? selectedTermRows(ranking,graphIds) : [];
  const pickComparison = ids => {
    if (graphMatches?.length && !ids.includes(graphMatches[0].sid)) clearClassQuery?.();
    pick(ids);
  };
  const openGraph = id => {
    if (id) { pick([id]); setChartGrades(false); }
    else {
      const previous = charts[context]?.length ? charts[context] : selectedTermRows(visibleRanking).map(row => row.sid);
      const include = focused && ranking.columns.some(col => col.term !== "rank" && col.ranks.has(focused.sid));
      pick(include && !previous.includes(focused.sid) ? [focused.sid, ...previous].slice(0,4) : previous);
    }
    setShowSummary(false);
    setRankView("graph");
  };
  const rankScroll = useRef(null);
  useClassTableScroll(rankScroll, memory, detail ? [view,classNo,metric,yearWide,rankSort,query].join("/") : "",
    "studentListScroll");
  const track = id => {
    if (id !== focusIds[context]) delete memory.studentListScroll;
    choose(id);
    changeMode("student");
  };
  const setOrdering = sort => {
    (byRoom ? setRoomSort : setStudentSort)(sort);
    const term = sort.replace(/:desc$/, "");
    if (term.includes("-")) setMobileTerm(term);
  };
  if (!classNo && !isAdmin) return <EmptyBox text="담당 학급이 지정되어 있지 않습니다. 관리자에게 담임 학급 등록을 요청해주세요." />;
  const filters = <div className="cg-criteria">
    <div className="cg-seg cg-metric" role="group" aria-label="교과 조합" data-tour="cg-metric">{CLASS_METRICS.map(([key, label]) => <button key={key} type="button" aria-pressed={metric === key} className={metric === key ? "is-on" : ""} onClick={() => setMetric(key)}>{label}</button>)}</div>
    {(subjectOptions.length > 0 || (view === "class" && examSubjects.length > 0)) && <select data-tour="cg-pick" className={`cg-subject-pick${isSubject || isExam ? " is-on" : ""}`} value={isSubject || isExam ? metric : ""} onChange={event => setMetric(event.target.value || "overall")} aria-label="개별 과목"><option value="">과목별 보기…</option>{SEMESTER_KEYS.map(key => { const list = subjectOptions.filter(item => [...item.keys][0] === key); if (!list.length) return null; const [y, t] = key.split("-"); return <optgroup key={key} label={`${y}학년 ${t}학기`}>{list.map(item => <option key={item.name} value={`${SUBJECT_METRIC}${item.name}`}>{item.name}</option>)}</optgroup>; })}{view === "class" && Array.from(new Set(examSubjects.map(item => item.key))).map(key => { const list = examSubjects.filter(item => item.key === key); return <optgroup key={key} label={`${currentGrade}학년 ${list[0].semester}학기 · ${list[0].title} 정기시험`}>{list.length > 1 && <option value={`${EXAM_METRIC}ALL|${key}`}>전 과목 보기 ({list.length}과목)</option>}{list.map(item => <option key={item.id} value={`${EXAM_METRIC}${item.id}`}>{item.subject} · {item.title}</option>)}</optgroup>; })}</select>}
  </div>;
  return <div className="cg cg-desk" ref={cgRootRef} data-term-view={showRanks ? graph ? "graph" : "table" : undefined}>
    <style>{CLASS_GRADE_CSS}</style>
    <TourGuide id="classGrades" startToken={tourToken} steps={CLASS_GRADES_TOUR} />
    <section className="cg-card">
      <div className="cg-hero">
        <div><h3 title="숫자가 낮을수록 상위"><ToolMark tool="classGrades"/><UsersRound size={21} />{currentGrade}학년 {view === "compare" ? "반별 비교" : `${allClasses ? "전체 반" : `${classNo}반`} 성적`}</h3></div>
        <div className="cg-hero-tools">
          <div className="cg-seg" role="tablist" aria-label="학급 성적 보기" data-tour="cg-view">
            {[...(canMatrix ? [["trend", "추이·순위"]] : []), ["class", isAdmin ? "반 성적" : "우리 반"], ["compare", "반 비교"]].map(([key, label]) =>
              <button key={key} type="button" role="tab" aria-selected={activeTab === key} className={activeTab === key ? "is-on" : ""} onClick={() => selectView(key)}>{label}</button>)}
          </div>
          {isAdmin && view === "class" && <select data-tour="cg-class" value={classNo} onChange={event => { if (studentQuery) clearClassQuery?.(); setPickedClass(event.target.value); }} aria-label="반 선택"><option value="all">전체 반</option>{classes.map(value => <option key={value} value={value}>{value}반</option>)}</select>}
          {!isExam && (view === "class" ? rows.length > 0 : hasSemesterStats) &&
            <button type="button" className="cg-ghost cg-summary-toggle no-print" data-kdn-bare data-tour="cg-kpis" aria-expanded={showSummary}
              onClick={() => setShowSummary(v => !v)}><BarChart3 size={16} />{showSummary ? "요약 접기" : "요약 보기"}</button>}
          <TourButton onClick={() => setTourToken(Date.now())} />
          {onPrintRoom && <button type="button" className="cg-ghost no-print" data-kdn-bare
            title="선택한 반의 학생별 성적 상담표를 번호순으로 인쇄합니다."
            onClick={()=>onPrintRoom(view === "class" && !allClasses ? String(classNo) : "")}>
            <Printer size={15} aria-hidden="true"/>반 인쇄</button>}
          <XlsxButton className="cg-ghost no-print" getRoot={() => cgRootRef.current}
            summaries={detail && visibleRanking.ordered.length ? [{
              title:metricLabel+" · "+ranking.group,
              aoa:[["학번","이름",...ranking.columns.flatMap(col => [col.label+" · 평균등급",col.label+" · "+ranking.group])],
                ...visibleRanking.ordered.map(row => [row.sid, row.name, ...ranking.columns.flatMap(col => [col.value(row) ?? "", col.ranks.get(row.sid) ?? ""])])]
            }] : []} fileName={() => `${currentGrade}학년_${view === "compare" ? "반비교" : allClasses ? "전체반" : `${classNo}반`}_${metricLabel}_${new Date().toISOString().slice(0, 10)}`} />
          {(view === "class" || showRanks) && <button type="button" className="cg-ghost no-print" data-kdn-bare title={matrix ? (studentQuery ? "검색 결과 인쇄" : "선택 학기와 성적 항목으로 전체 학생 인쇄") : undefined} onClick={() => {
            const title = `${currentGrade}학년 ${allClasses ? "전체 반" : `${classNo}반`} 성적`;
            if (showRanks) printClassDetail(classRankingSheet(graph ? {...ranking, ordered:selected} : visibleRanking), `${byRoom ? currentGrade+"학년 반 비교" : title} · ${metricLabel} · ${ranking.group}`);
            else if (matrix) printTermMatrix(cgRootRef.current?.querySelector(".v7-matrix table"), title);
            else if (isSubject || isExam) {
              const source = cgRootRef.current?.querySelector(".cg-table-wrap.is-sticky table");
              const detail = isSubject ? classSubjectSheet(ordered, ranked, subjectName, semCols) : classExamSheet(source);
              printClassDetail(detail, `${title} · ${metricLabel}${isExam ? " · 참고 등급" : ""}`);
            } else printGradeComparison(ordered, ranked, currentGrade, title+" ·", { metric, group: metricLabel, keepOrder: true });
          }} disabled={graph ? !selected.length : showRanks ? !visibleRanking.ordered.length : !ordered.length}><Printer size={15} />{graph ? "선택 비교표 인쇄" : "인쇄·PDF"}</button>}
        </div>
      </div>
      {!matrix && <div className="cg-tools-row">
        {rankOption && <div className="cg-rank-mode" role="group" aria-label="내신 비교 방식" data-tour="cg-rank-mode">
          <button type="button" data-kdn-bare aria-pressed={showRanks && !graph && !detail} onClick={() => changeMode("table")}>
            {byRoom ? <><Grid3x3 size={16}/>학기별 순위</> : <><b>A</b> 성적표</>}
          </button>
          {!byRoom && <button type="button" data-kdn-bare aria-pressed={detail} onClick={() => changeMode("student")}><b>B</b> 학생 분석</button>}
          <button type="button" data-kdn-bare aria-pressed={graph} onClick={() => graph ? changeMode(byRoom ? "table" : studentView) : openGraph()}>
            {graph ? <><ChevronLeft size={17}/>돌아가기</> : <><LineChart size={17}/>추이 비교</>}
          </button>
          <button type="button" data-kdn-bare aria-pressed={!showRanks} onClick={() => setRankView("summary")}>{byRoom ? "반별 통계" : "등급 변화"}</button>
        </div>}
        {filters}
        {view === "compare" && hasSemesterStats && !showRanks && <div className="cg-sortbar">
          <span>순위 기준</span>
          {CLASS_SORTS.map(item => <button key={item.key} type="button" data-kdn-bare className={cmpSort === item.key ? "is-on" : ""} aria-pressed={cmpSort === item.key} onClick={() => setCmpSort(item.key)}>{item.label}</button>)}
        </div>}
      </div>}
      {view === "class" && isExam && examAll && <ClassExamAll exam={examAll} rosterRows={rosterRows} allClasses={allClasses} classNo={classNo} tableSort={tableSort} onSort={setTableSort} onOpenStudent={onOpenStudent} part="head" />}
      {view === "class" && isExam && examPick && <ClassExamStudents exam={examPick} rosterRows={rosterRows} allClasses={allClasses} classNo={classNo} tableSort={tableSort} onSort={setTableSort} onOpenStudent={onOpenStudent} part="head" />}
      {view === "class" && !isExam && showSummary && rows.length > 0 && <>
        <ClassGradeBoard metricLabel={metricLabel} rows={rows} graded={graded} val={val} avg={avg} gradeMean={gradeMean} scale={scale} stepsOf={stepsOf} bins={bins} counts={counts} labels={integerGrades ? bins.map((_, i) => `${i + 1}등급`) : null} trend={semTrend} />
        {achievementInfo && <div className="cg-hist-split is-one"><ClassGradeHistogram metricLabel={metricLabel} bins={achievementInfo.letters.map((_, i) => [i, i + 1])} counts={achievementInfo.counts} total={achievementInfo.total} scale={5} avg={null}
          labels={achievementInfo.letters} title={`${metricLabel} 성취도 분포`} note={`${SEMESTER_LABELS[achievementInfo.lastKey] || achievementInfo.lastKey} 기준${achievementInfo.other ? ` · 그 외(P 등) ${achievementInfo.other}명` : ""}`} /></div>}
      </>}
      {matrix && <ClassTermMatrix query={studentQuery} memory={memory} key={currentGrade+"-"+classNo} rows={rosterRows} allClasses={allClasses} scale={scale} onOpenStudent={onOpenStudent} filters={filters}/>}
      {view === "compare" && !hasSemesterStats && <div className="cg-foot">아직 올라온 학기 성적이 없어요. 아래 과목별 반 비교에서 선생님 ZONE에 저장한 정기시험을 볼 수 있어요.</div>}
      {view === "compare" && hasSemesterStats && showSummary && <ClassBandCompare metricLabel={metricLabel} classStats={sortedStats} sortKey={cmpSort} scale={scale} gradeMean={gradeMean} highlight={String(homeroomClass || (isAdmin ? "" : classNo))} onPick={isAdmin ? no => { setPickedClass(no); selectView("class"); } : null} />}
    </section>
    {view === "class" && isExam && examAll && <ClassExamAll exam={examAll} rosterRows={rosterRows} allClasses={allClasses} classNo={classNo} tableSort={tableSort} onSort={setTableSort} onOpenStudent={onOpenStudent} query={studentQuery} part="table" />}
    {view === "class" && isExam && examPick && <ClassExamStudents exam={examPick} rosterRows={rosterRows} allClasses={allClasses} classNo={classNo} tableSort={tableSort} onSort={setTableSort} onOpenStudent={onOpenStudent} query={studentQuery} part="table" />}
    {showRanks && <ClassTermTable ranking={visibleRanking} metricLabel={metricLabel} scrollRef={rankScroll}
      chart={graph ? {context, selected, onPick:pickComparison, grades:chartGrades, onGrades:setChartGrades, scale} : null}
      onChart={openGraph} expanded={showSummary} search={query} setSearch={setSearch}
      pageState={rankPage} onPage={setRankPage} pageKey={JSON.stringify([context,metric,yearWide,rankSort,query])}
      setSort={setOrdering} lastSid={byRoom ? classNo : focused?.sid}
      onAnalyze={byRoom ? null : track} mobileTerm={mobileTerm} onMobileTerm={setMobileTerm}
      student={detail ? { focused, choose, scale, grades:detailGrades, onGrades:setDetailGrades,
        onCounsel:onCounsel && (sid => { memory.returnY = window.scrollY; onCounsel(sid,metric); }) } : null}
      chartLayout={byRoom ? "table" : studentView}
      onScope={!byRoom && isAdmin && !allClasses ? setSchoolRanks : null}
      onOpen={byRoom ? (isAdmin ? no => {setPickedClass(no); setTrendRanks(studentView); selectView("trend");} : null)
        : onOpenStudent && (sid => {
          if (!graph && !detail) memory.focusIds = { ...focusIds, [context]:sid };
          onOpenStudent(sid);
        })} />}
    {view === "class" && !isExam && !matrix && !showRanks && !ordered.length && !!studentQuery &&
      <div role="status" className="cg-foot cg-no-match">조건에 맞는 학생이 없습니다.</div>}
    {view === "class" && !isExam && !matrix && !showRanks && (!rows.length ? <EmptyBox text={isSubject && takersOnly && rosterRows.length ? `${allClasses ? "전체 반" : `${classNo}반`}에 ${subjectName} 수강자가 없습니다.` : `${classNo}반 학생 명단이 없습니다.`} /> : <section className="cg-card">
      <div className="cg-tablebar"><b>{metricLabel} 기준</b>{showConverted && comparisonPicker}{isSubject && <button type="button" data-kdn-bare className={`cg-takers${takersOnly ? " is-on" : ""}`} aria-pressed={takersOnly} onClick={() => setTakersOnly(value => !value)}>{takersOnly ? "✓ " : ""}수강자만 <small>{rosterRows.filter(row => val(row) != null).length}/{rosterRows.length}명</small></button>}<span>정렬</span><div className="cg-seg" role="group" aria-label="학급 성적 정렬">{[["rank", "순위순"], ["sid", "학번순"]].map(([key, label]) => <button key={key} type="button" aria-pressed={tableSort === key} className={tableSort === key ? "is-on" : ""} onClick={() => setTableSort(key)}>{label}</button>)}</div></div>
      {mobileList ? <ClassRankList convertedMetric={showConverted ? metric : null} allClasses={allClasses} rows={ordered} ranked={ranked} val={val} delta={delta} isSubject={isSubject} lastSid={memory.lastSid} onOpenStudent={onOpenStudent} /> : isSubject ? <div className="cg-table-wrap is-sticky"><table className="cg-table cg-sjt"><colgroup><col style={{ width: 64 }} /><col style={{ width: 84 }} /><col style={{ width: 170 }} />{semCols.map(key => <React.Fragment key={key}><col /><col /><col /><col /></React.Fragment>)}</colgroup>
      <thead><tr className="h1"><th rowSpan={2}>순위</th><th rowSpan={2}>학번</th><th rowSpan={2}>이름</th>{semCols.map(key => { const [y, t] = key.split("-"); return <th key={key} colSpan={4} className="sem"><span>{y}학년 {t}학기</span><b>{subjectName}</b></th>; })}</tr>
      <tr className="h2">{semCols.map(key => ["원점수", "석차", "등급", "성취도"].map((label, col) => <th key={`${key}-${label}`} className={col ? "" : "gstart"}>{label}</th>))}</tr></thead>
      <tbody>{ordered.map(row => { const rank = ranked.get(row.sid); return <tr key={row.sid} data-selected={memory.lastSid === row.sid || undefined}>
        <td><span className={`cg-sj-rank${rank && rank <= 3 ? " top" : ""}`}>{rank || "-"}</span></td>
        <td className="cg-sj-dim">{row.sid}</td>
        <td className="cg-sj-name">{onOpenStudent ? <button type="button" data-kdn-bare onClick={() => onOpenStudent(row.sid)} >{row.name}</button> : <span>{row.name}</span>}</td>
        {semCols.map(key => { const rec = subjectRecordOf(row, subjectName, key); if (!rec) return <td key={key} colSpan={4} className="gstart cg-sj-miss">미수강</td>; const ach = String(rec.achievement || "").trim(); return <React.Fragment key={key}>
          <td className="gstart cg-sj-num">{formatRawScore(rec)}</td>
          <td className="cg-sj-rk"><b>{String(rec.rank ?? "").trim() || "-"}</b>{rec.classSize ? <small> / {rec.classSize}</small> : null}</td>
          <td className="cg-sj-gr">{getSubjectGrade(rec) != null ? rawColors(() => <span className="cg-gchip" style={{ background: cgTone(getSubjectGrade(rec), 5), color: [3, 4].includes(getSubjectGrade(rec)) ? "#2b2f36" : "#fff" }}>{getSubjectGrade(rec)}</span>) : "-"}</td>
          <td>{ach ? <span className={`cg-ach a-${ach.charAt(0)}`}>{ach}</span> : "-"}</td>
        </React.Fragment>; })}
      </tr>; })}</tbody></table></div> : <div className="cg-table-wrap is-sticky"><table className="cg-table cg-semtable"><colgroup><col style={{ width: 70 }} /><col style={{ width: 84 }} /><col style={{ width: 130 }} /><col style={{ width: 110 }} />{showConverted && <col style={{ width: 92 }} />}<col style={{ width: 190 }} />{semCols.map(key => <col key={key} />)}</colgroup>
      <thead><tr className="h1"><th className="c" rowSpan={2}>순위</th><th className="c" rowSpan={2}>학번</th><th className="c" rowSpan={2}>이름</th><th className="c res" rowSpan={2}>{metricLabel} 누적</th>{showConverted && <th className="c res" rowSpan={2}>9등급 환산<br/><small>{statisticalComparison ? "통계 Beta" : "기존 환산"}</small></th>}<th className="c" rowSpan={2} data-x-heads='["직전 학기","최근 학기","직전 대비 변화량(+ 상승)"]'>추이 · 직전 대비</th><th className="c grp" colSpan={Math.max(1, semCols.length)} data-x-span={Math.max(1, semCols.length) * 2}>학기별 {metricLabel} {isSubject ? "등급" : "평균"}</th></tr>
      <tr className="h2">{semCols.length ? semCols.map((key, index) => { const [y, t] = key.split("-"); return <th key={key} data-x-heads={JSON.stringify([`${y}학년 ${t}학기`, `${y}학년 ${t}학기 변화량(+ 상승)`])} className={`c cg-semhead y${y} t${t}${index && t === "1" ? " ybreak" : ""}`}><span>{y}학년 {t}학기</span></th>; }) : <th className="c" data-x-span={2}>-</th>}</tr></thead>
      <tbody>{ordered.map(row => { const v = val(row); const rank = ranked.get(row.sid); return <tr key={row.sid} data-selected={memory.lastSid === row.sid || undefined}>
        <td className="c" data-x={rank || ""}>{rank ? <span className={`cg-rank${rank <= 3 ? " top" : ""}`}>{rank}<small>위</small></span> : "-"}</td>
        <td className="c cg-sj-dim">{row.sid}</td>
        <td className="c cg-sj-name">{onOpenStudent ? <button type="button" data-kdn-bare onClick={() => onOpenStudent(row.sid)}>{row.name}</button> : <span>{row.name}</span>}</td>
        <td className="c">{v == null ? (isSubject ? <span className="cg-none">미수강</span> : <span className="cg-sub">-</span>) : <span className="cg-big cg-tone">{rawColors(() => <i style={{ background: cgTone(v, scale) }} />)}{v.toFixed(2)}</span>}</td>
        {showConverted && <td className="c cg-conv">{row[metric]?.converted != null ? Number(row[metric].converted).toFixed(2) : "-"}</td>}
        <td className="c" data-x-parts={JSON.stringify(changeParts(trendOf(row)))}><div className="cg-trow"><CgSpark steps={trendOf(row)} /><SemesterChange trend={trendOf(row)} compact /></div></td>
        {semCols.length ? semCells(row).map(cell => <td key={cell.key} data-x-parts={JSON.stringify(cell.none ? ["미수강", ""] : cell.value == null ? ["", ""] : [fmt2(cell.value), cell.d == null ? "" : Number(cell.d.toFixed(2))])} className={`c cg-semcell y${cell.y} t${cell.t}${cell.ybreak ? " ybreak" : ""}${cell.last ? " last" : ""}`}>{cell.none ? <span className="cg-none sm">미수강</span> : cell.value == null ? <span className="cg-sub">-</span> : <><b>{fmt2(cell.value)}</b><em style={{ color: cell.d == null ? "#8a92a0" : cell.d > 0.004 ? "#15803d" : cell.d < -0.004 ? "#c0262d" : "#8a92a0" }}>{cell.d == null ? "" : `${changeMark(cell.d)}${Math.abs(cell.d).toFixed(2)}`}</em></>}</td>) : <td className="c"><span className="cg-sub">-</span></td>}
      </tr>; })}</tbody></table></div>}
      <div className="cg-foot">{isSubject ? "순위 = 이 표 안에서 등급 순(같은 등급은 원점수 높은 순) · 석차 = NEIS 석차(동석차수)/수강자수" : "숫자가 낮을수록 좋은 성적 · ▲ 초록 = 앞 학기보다 좋아짐, ▼ 빨강 = 낮아짐 · 진한 숫자 = 가장 최근 학기"}</div>
    </section>)}
    {view === "compare" && hasSemesterStats && !showRanks && <section className="cg-card">
      <div className="cg-table-wrap"><table className="cg-table" style={{ minWidth: 700 }}><thead><tr><th className="c" style={{ width: 64 }}>순위</th><th>반</th><th className="c">학생</th><th className="c">평균</th><th className="c">학년 평균 대비</th><th className="c">중앙값</th><th className="c">최고</th><th className="c">{scale === 5 ? "1등급대" : "1~2등급"}</th><th className="c">직전 학기 평균 변화</th></tr></thead>
        <tbody>{sortedStats.map(stat => { const gap = stat.mean != null && gradeMean != null ? gradeMean - stat.mean : null; return <tr key={stat.no}>
          <td className="c"><span className={`cg-rk${stat.rank <= 3 ? " top" : ""}`}>{stat.rank}</span></td>
          <td><b style={{ color: "var(--kdn-ink,#1f2430)" }}>{stat.no}반</b></td><td className="c">{stat.n}명{isSubject && stat.missing > 0 && <small className="cg-miss">미수강 {stat.missing}</small>}</td>
          <td className="c"><span className="cg-big" style={{ fontSize: 15.5 }}>{fmt2(stat.mean)}</span></td>
          <td className="c">{gap == null ? "-" : <span className={`cg-pill ${changeTone(gap)}`}>{changeMark(gap)} {Math.abs(gap).toFixed(2)}</span>}</td>
          <td className="c">{fmt2(stat.median)}</td><td className="c">{fmt2(stat.best)}</td><td className="c">{stat.top}명</td>
          <td className="c">{stat.change == null ? "-" : <span className={`cg-pill ${changeTone(stat.change)}`}>{changeMark(stat.change)} {Math.abs(stat.change).toFixed(2)}</span>}</td>
        </tr>; })}</tbody></table></div>
    </section>}
    {view === "compare" && <ClassSubjectCompare matrix={subjectMatrix} classes={classes} semesters={subjectSemesters} semester={activeSubjectSem} onSemester={setSubjectSem} exams={classExams} examGradeStats={examClassGrades} highlight={String(homeroomClass || (isAdmin ? "" : classNo))} />}
  </div>;
}

// 정기시험 반 비교 표: 선생님 ZONE에 저장된 지필 점수(학교 공동본)로 과목 × 반 평균 원점수를 봅니다.
// 학기 성적 파일이 올라오기 전, 1차 정기시험만 저장해도 바로 보입니다.
function ClassExamTable({ exam, classes = [], highlight = "", gradeStats = {} }) {
  const cols = classes.length ? classes : Array.from(new Set(exam.subjects.flatMap(item => Object.keys(item.classes)))).sort((a, b) => Number(a) - Number(b));
  const fmt1 = value => (value == null ? "-" : Number(value).toFixed(1));
  // 보기: 반 평균 원점수(높을수록 좋음) ↔ 반 평균 등급(학년 석차 5등급, 낮을수록 좋음)
  const [mode, setMode] = useState("score");
  if (mode === "grade") return <>
    <div className="cg-exam-mode"><span>보기</span><div className="cg-seg" role="group" aria-label="반별 비교 기준">{[["score", "평균 원점수"], ["grade", "평균 등급"]].map(([key, text]) => <button key={key} type="button" aria-pressed={mode === key} className={mode === key ? "is-on" : ""} onClick={() => setMode(key)}>{text}</button>)}</div></div>
    <div className="cg-table-wrap"><table className="cg-table cg-subj" style={{ minWidth: 200 + cols.length * 82 }}>
      <thead><tr><th className="sticky">과목</th><th className="c">학년 평균</th>{cols.map(no => <th key={no} className={`c${no === highlight ? " is-mine" : ""}`}>{no}반</th>)}</tr></thead>
      <tbody>{exam.subjects.map(item => {
        const stat = gradeStats[item.subject] || { mean: null, classes: {} };
        const values = cols.map(no => stat.classes[no]).filter(v => v != null);
        const best = values.length ? Math.min(...values) : null;
        const worst = values.length ? Math.max(...values) : null;
        const spread = values.length > 1 && worst - best > 1e-9;
        return <tr key={item.subject}>
          <td className="sticky"><b>{item.subject}</b><small>{item.n}명 · 5등급(학년 석차)</small></td>
          <td className="c"><b className="cg-mean">{fmt2(stat.mean)}</b></td>
          {cols.map(no => { const value = stat.classes[no]; if (value == null) return <td key={no} className="c"><span className="cg-sub">-</span></td>;
            const gap = stat.mean - value;
            return <td key={no} className={`c cg-mx${no === highlight ? " is-mine" : ""}`} title={`${no}반 ${item.subject} 평균 ${fmt2(value)}등급 · 학년 평균 ${fmt2(stat.mean)}등급`}>
              <b className={spread && value === best ? "is-best" : spread && value === worst ? "is-worst" : ""}>{fmt2(value)}</b>
              <small className={Math.abs(gap) < 0.005 ? "eq" : gap > 0 ? "up" : "down"}>{Math.abs(gap) < 0.005 ? "평균" : `${gap > 0 ? "▲" : "▼"} ${Math.abs(gap).toFixed(2)}`}</small>
            </td>; })}
        </tr>; })}</tbody>
    </table></div>
    <div className="cg-foot">반 평균 등급 · 낮을수록 좋음 · 이 시험 하나만으로 본 참고 등급(학년 전체 석차, 누적 10·34·66·90%) · ▲/▼ = 학년 평균 등급과의 차이</div>
  </>;
  return <>
    <div className="cg-exam-mode"><span>보기</span><div className="cg-seg" role="group" aria-label="반별 비교 기준">{[["score", "평균 원점수"], ["grade", "평균 등급"]].map(([key, text]) => <button key={key} type="button" aria-pressed={mode === key} className={mode === key ? "is-on" : ""} onClick={() => setMode(key)}>{text}</button>)}</div></div>
    <div className="cg-table-wrap"><table className="cg-table cg-subj" style={{ minWidth: 200 + cols.length * 82 }}>
      <thead><tr><th className="sticky">과목</th><th className="c">학년 평균</th>{cols.map(no => <th key={no} className={`c${no === highlight ? " is-mine" : ""}`}>{no}반</th>)}</tr></thead>
      <tbody>{exam.subjects.map(item => {
        const values = cols.map(no => item.classes[no]?.mean).filter(v => v != null);
        const best = values.length ? Math.max(...values) : null;
        const worst = values.length ? Math.min(...values) : null;
        const spread = values.length > 1 && best - worst > 1e-9;
        return <tr key={item.subject}>
          <td className="sticky"><b>{item.subject}</b><small>{item.n}명 · {item.maxScore}점 만점{item.pending ? " · 논술형 전" : ""}</small></td>
          <td className="c"><b className="cg-mean">{fmt1(item.mean)}</b></td>
          {cols.map(no => { const cell = item.classes[no]; if (!cell) return <td key={no} className="c"><span className="cg-sub">-</span></td>;
            const gap = cell.mean - item.mean;
            return <td key={no} className={`c cg-mx${no === highlight ? " is-mine" : ""}`} title={`${no}반 ${item.subject} · ${cell.n}명 · 학년 평균 대비 ${gap >= 0 ? "+" : ""}${gap.toFixed(1)}점`}>
              <b className={spread && cell.mean === best ? "is-best" : spread && cell.mean === worst ? "is-worst" : ""}>{fmt1(cell.mean)}</b>
              <small className={Math.abs(gap) < 0.05 ? "eq" : gap > 0 ? "up" : "down"}>{Math.abs(gap) < 0.05 ? "평균" : `${gap > 0 ? "▲" : "▼"} ${Math.abs(gap).toFixed(1)}`}</small>
            </td>; })}
        </tr>; })}</tbody>
    </table></div>
    <div className="cg-foot">반 평균 원점수 · 높을수록 좋음 · ▲/▼ = 학년 평균 점수와의 차이 · 선생님 ZONE 성적 산출에 공동 저장한 시험만 보여요</div>
  </>;
}

function ClassSubjectCompare({ matrix = [], classes = [], semesters = [], semester = "", onSemester, exams = [], examGradeStats = {}, highlight = "" }) {
  const exam = exams.find(item => item.chip === semester) || null;
  const [year, term] = String(exam ? exam.gradeSem : semester).split("-");
  // 칩: 학기 성적(2-1) 사이에 저장된 정기시험(2-2 1차)을 학년-학기 순서로 끼웁니다.
  const chips = [...semesters.map(key => ({ id: key, order: SEMESTER_KEYS.indexOf(key) * 10 + 9, label: key })),
    ...exams.map(item => ({ id: item.chip, order: SEMESTER_KEYS.indexOf(item.gradeSem) * 10 + (/^[1-9]차$/.test(item.title) ? Number(item.title[0]) : 5), label: `${item.gradeSem} ${item.title}`, title: `${item.year ? `${item.year} · ` : ""}${item.label} (선생님 ZONE 저장)` }))]
    .sort((a, b) => a.order - b.order);
  if (!chips.length) return null;
  return <section className="cg-card">
    <div className="cg-tablebar"><b>과목별 반 비교 <small className="cg-subhint">{exam ? `${year}학년 ${term}학기 ${exam.title} 정기시험 · 반 평균` : semester ? `${year}학년 ${term}학기 · 반 평균 등급` : ""}</small></b>
      <span>학기</span><div className="cg-seg" role="group" aria-label="비교 학기와 시험">{chips.map(chip => <button key={chip.id} type="button" title={chip.title} aria-pressed={semester === chip.id} className={semester === chip.id ? "is-on" : ""} onClick={() => onSemester(chip.id)}>{chip.label}</button>)}</div>
    </div>
    {exam ? <ClassExamTable exam={exam} classes={classes} highlight={highlight} gradeStats={examGradeStats[exam.key] || {}} /> : !matrix.length ? <div className="cg-foot">비교할 과목 성적이 없습니다.</div> : <>
      <div className="cg-mx-legend"><span><b className="is-best">2.30</b>그 과목 1등 반</span><span><b className="is-worst">3.75</b>그 과목 꼴찌 반</span><span><i className="up">▲ 0.30</i>학년 평균보다 좋음</span><span><i className="down">▼ 0.30</i>학년 평균보다 낮음</span><em>반 평균 등급 · 숫자가 낮을수록 좋아요</em></div>
      <div className="cg-table-wrap"><table className="cg-table cg-subj" style={{ minWidth: 200 + classes.length * 82 }}>
        <thead><tr><th className="sticky">과목</th><th className="c">학년 평균</th>{classes.map(no => <th key={no} className={`c${no === highlight ? " is-mine" : ""}`}>{no}반</th>)}</tr></thead>
        <tbody>{matrix.map(item => {
          const values = classes.map(no => item.classes[no]?.mean).filter(v => v != null);
          const best = values.length ? Math.min(...values) : null;
          const worst = values.length ? Math.max(...values) : null;
          return <tr key={item.name}>
            <td className="sticky"><b>{item.name}</b><small>{item.category} · {item.all.length}명</small></td>
            <td className="c"><b className="cg-mean">{fmt2(item.mean)}</b></td>
            {classes.map(no => { const cell = item.classes[no]; if (!cell) return <td key={no} className="c"><span className="cg-sub">-</span></td>;
              const gap = item.mean - cell.mean; const spread = values.length > 1 && worst - best > 1e-9; const isBest = spread && cell.mean === best; const isWorst = spread && cell.mean === worst;
              return <td key={no} className={`c cg-mx${no === highlight ? " is-mine" : ""}`} title={`${no}반 ${item.name} · ${cell.n}명 · 학년 평균 ${fmt2(item.mean)} 대비 ${gap >= 0 ? "좋음" : "낮음"} ${Math.abs(gap).toFixed(2)}`}>
                <b className={isBest ? "is-best" : isWorst ? "is-worst" : ""}>{fmt2(cell.mean)}</b>
                <small className={Math.abs(gap) < 0.005 ? "eq" : gap > 0 ? "up" : "down"}>{Math.abs(gap) < 0.005 ? "평균" : `${gap > 0 ? "▲" : "▼"} ${Math.abs(gap).toFixed(2)}`}</small>
              </td>; })}
          </tr>; })}</tbody>
      </table></div>
      <div className="cg-foot">▲/▼ 숫자 = 그 반 평균 등급이 학년 평균과 얼마나 차이 나는지 · 내 반은 주황 테두리</div>
    </>}
  </section>;
}

const REPORT_TONES = ["#00816b","#3970c6","#9251b8","#a94b10","#04778c","#a07200","#bc286f","#455b74"];
function StudentGradeComparison({ gdb, roster, currentGrade, homeClass = "" }) {
  const storageKey = localYearKey(`kd_grade_compare_${currentGrade}`);
  const [selectedSids, setSelectedSids] = useState(() => {
    try { const saved = JSON.parse(localStorage.getItem(storageKey) || "[]"); return Array.isArray(saved) ? saved.map(String).slice(0, 8) : []; } catch { return []; }
  });
  const [query, setQuery] = useState("");
  const [picking, setPicking] = useState(() => !selectedSids.length);
  const rosterEntries = useMemo(() => Object.entries(roster || {}).map(([sid, info]) => ({ sid: String(sid), ...info })).sort((a,b) => (Number(a.class)-Number(b.class)) || (Number(a.number)-Number(b.number)) || a.sid.localeCompare(b.sid)), [roster]);
  const rosterBySid = useMemo(() => new Map(rosterEntries.map(item => [item.sid, item])), [rosterEntries]);
  useEffect(() => {
    setSelectedSids(prev => {
      const next = prev.filter(sid => rosterBySid.has(String(sid))).slice(0, 8);
      return next.length === prev.length && next.every((sid,index)=>sid===prev[index]) ? prev : next;
    });
  }, [rosterBySid]);
  useEffect(() => { try { localStorage.setItem(storageKey, JSON.stringify(selectedSids)); } catch { /* ignore */ } }, [storageKey, selectedSids]);
  const suggestions = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    const compact = q.replace(/\s/g, "");
    return rosterEntries.filter(item => !selectedSids.includes(item.sid) && (
      item.sid.includes(q) || String(item.name || "").toLowerCase().includes(q) || `${item.class}반${item.number}번`.includes(compact)
    )).slice(0, 8);
  }, [query, rosterEntries, selectedSids]);
  const originalRows = useMemo(() => selectedSids.map(sid => buildStudentComparisonRow(sid, rosterBySid.get(sid), gdb)).filter(Boolean), [selectedSids, rosterBySid, gdb]);
  const { rows, picker:comparisonPicker, statistical } = useComparisonRows(originalRows);
  const ranked = useMemo(() => buildTermRanks(rows).cumulative, [rows]);
  const addStudent = sid => {
    const value = String(sid || "").trim();
    if (!rosterBySid.has(value) || selectedSids.includes(value)) return;
    setSelectedSids(prev => [...prev, value].slice(0, 8));
    setQuery("");
  };
  const gradeBox = value => {
    if (!value) return <span style={{color:"#a0a9b6"}}>-</span>;
    return <div style={{display:"grid",gap:2,justifyItems:"center"}}><b style={{fontSize:13,color:"#284f7d"}}>{value.primary ?? "-"}</b>{value.converted != null && <small style={{fontSize:13,color:"#7a6a91",fontWeight:850}}>{statistical ? "통계" : "기존"} {value.converted}</small>}</div>;
  };
  const [scope,setScope] = useState("overall");
  const [tableView,setTableView] = useState(false);
  const modern = getUiMode() === "light-new";
  const plotted = scope==="overall" ? rows : rows.map(r=>({...r,overall:r.coreAll,trend:r.trendsBy.coreAll}));
  const chartRanks = scope === "overall" ? ranked : buildTermRanks(rows, scope).cumulative;
  return <div className="ln-compare" data-empty={modern && !rows.length || undefined} data-panel={modern ? (tableView?"table":"chart") : undefined} style={{display:"grid",gap:14}}>
    <section style={{...card,padding:0,overflow:"visible",border:"1px solid #d7e2ee"}}>
      <div style={{padding:"18px 20px",borderRadius:"12px 12px 0 0",background:"linear-gradient(135deg,#315f95,#667bb0)",color:"#fff",display:"flex",justifyContent:"space-between",gap:14,alignItems:"center",flexWrap:"wrap"}}>
        <div><div className="kd-page-title" style={{display:"flex",alignItems:"center",gap:8,fontWeight:950,fontSize:19}}><ToolMark tool="gradeCompare"/><UsersRound size={20}/>학생 성적 비교</div><div style={{marginTop:4,fontSize:13,color:"#e9f0f8"}}>최대 8명의 누적 내신과 교과 조합, 학기별 추이를 한 화면에서 비교합니다.</div></div>
        <span style={{padding:"7px 10px",borderRadius:999,background:"rgba(255,255,255,.16)",fontSize:13,fontWeight:900}}>선택 {rows.length}명 / 8명</span>
      </div>
      <div style={{padding:16,display:"grid",gap:10}}>
        <div style={{position:"relative",maxWidth:520}}>
          <div style={{display:"flex",alignItems:"center",gap:8,border:"1px solid #cad8e8",borderRadius:11,padding:"0 11px",height:42,background:"#fff",boxShadow:"0 2px 8px rgba(43,70,104,.05)"}}><Search size={15} color="#71849a"/><input value={query} onChange={event=>setQuery(event.target.value)} onKeyDown={event=>{if(event.key==="Enter"&&/^\d{5}$/.test(query.trim()))addStudent(query.trim())}} placeholder="학번 또는 이름으로 비교 학생 추가" style={{border:0,outline:0,width:"100%",fontSize:13,fontWeight:750,color:"#243c59",background:"transparent"}}/>{query&&<button type="button" onClick={()=>setQuery("")} style={{border:0,background:"transparent",cursor:"pointer",color:"#8a98a8",padding:3}}><X size={14}/></button>}</div>
          {suggestions.length>0&&<div style={{position:"absolute",zIndex:20,top:46,left:0,right:0,border:"1px solid #d3deea",borderRadius:11,background:"#fff",boxShadow:"0 12px 28px rgba(42,61,83,.16)",overflow:"hidden"}}>{suggestions.map(item=><button key={item.sid} type="button" onClick={()=>addStudent(item.sid)} style={{width:"100%",display:"flex",alignItems:"center",justifyContent:"space-between",gap:10,padding:"9px 11px",border:0,borderBottom:"1px solid #eef2f6",background:"#fff",cursor:"pointer",textAlign:"left"}}><span><b style={{fontSize:13,color:"#213b59"}}>{item.name}</b><small style={{marginLeft:7,color:"#8793a1"}}>{item.sid}</small></span><span style={{fontSize:13,color:"#66798e",fontWeight:800}}>{item.class}반 {item.number}번</span></button>)}</div>}
        </div>
        {modern && rows.length===0 && <span className="ac-compare-tip">1명 미리보기 · 2~8명 비교</span>}
        {modern && rows.length>0 && <button type="button" className="kd-pick-toggle" aria-expanded={picking} onClick={()=>setPicking(v=>!v)}>{picking?"학생 고르기 닫기":"반에서 더 고르기"}</button>}
        {selectedSids.length>0&&<div style={{display:"flex",gap:6,flexWrap:"wrap"}}>{selectedSids.map((sid,i)=>{const info=rosterBySid.get(sid);return <span key={sid} style={{"--student-color":modern?REPORT_TONES[i]:undefined,display:"inline-flex",alignItems:"center",gap:6,padding:"6px 8px",border:"1px solid #cedbea",borderRadius:999,background:"#f6f9fd",color:"#385977",fontSize:13,fontWeight:850}}>{modern && <i aria-hidden="true">{info?.name?.[0] || "학"}</i>}<b>{info?.name||sid}</b><small>{sid}</small><button type="button" aria-label={modern ? (info?.name||sid)+" 비교 해제" : undefined} onClick={()=>setSelectedSids(prev=>prev.filter(value=>value!==sid))} style={{display:"grid",placeItems:"center",width:17,height:17,padding:0,border:0,borderRadius:99,background:"#e4ebf3",color:"#6d7f91",cursor:"pointer"}}><X size={10}/></button></span>})}<button type="button" onClick={()=>setSelectedSids([])} style={{border:"1px solid #e5c9c6",borderRadius:999,padding:"6px 9px",background:"#fff7f6",color:"#a14f47",fontSize:13,fontWeight:900,cursor:"pointer"}}>전체 해제</button></div>}
      </div>
    </section>
    {modern && (picking || rows.length===0) && <ClassStudentPicker label="비교할 학생" roster={roster} homeClass={homeClass} picked={selectedSids}
      onPick={sid=>selectedSids.includes(sid)?setSelectedSids(prev=>prev.filter(id=>id!==sid)):addStudent(sid)}/>}
    {!modern && rows.length>0 && comparisonPicker && <div>{comparisonPicker}</div>}
    {modern && rows.length>0 && <div className="v7-compare-options v7-between">
      {comparisonPicker}
      {!tableView && <div className="v7-seg">
        <button type="button" aria-pressed={scope==="overall"} onClick={()=>setScope("overall")}>전 과목</button>
        <button type="button" title="국어·영어·수학·사회·과학" aria-pressed={scope==="coreAll"} onClick={()=>setScope("coreAll")}>주요 교과</button>
      </div>}
      {!tableView && scope==="coreAll" && <span>국어·영어·수학·사회·과학</span>}
      <div className="v7-seg"><button type="button" aria-pressed={!tableView} onClick={()=>setTableView(false)}>추이</button>
        <button type="button" aria-pressed={tableView} onClick={()=>setTableView(true)}>표</button></div>
      {!tableView && <button type="button" onClick={()=>printGradeComparison(rows,chartRanks,currentGrade,"",{metric:scope, group:scope==="overall"?"전과목":"주요 교과", colors:REPORT_TONES})}><Printer size={15}/> 인쇄·PDF</button>}
    </div>}
    {rows.length>0 && isNewUi() && (!modern || !tableView) && <CompareOverview rows={plotted} ranked={chartRanks}
      colors={modern ? REPORT_TONES : COMPARE_COLORS} compact={modern}
      group={scope==="overall" ? "전과목" : "주요 교과"}/>}
    {rows.length===0 ? !modern && <EmptyBox text="1명 미리보기 · 2~8명 비교"/> : (!modern || tableView) && <section style={{...card,padding:0,overflow:"hidden",borderTop:"4px solid #315f95"}}>
      <div style={{padding:"13px 15px",display:"flex",justifyContent:"space-between",gap:10,alignItems:"center",borderBottom:"1px solid #e3e8ee",background:"#f8fafc"}}><div><b style={{fontSize:13.5,color:"#263f5d"}}>선택 학생 누적 내신 비교</b><div style={{fontSize:13,color:"#7b8796",marginTop:3}}>5등급제 학생은 원등급과 {statistical ? "통계 Beta" : "기존 방식"} 9등급 환산값을 함께 표시합니다. 순위는 원등급 기준입니다.</div></div><div style={{display:"flex",alignItems:"center",gap:8}}><span style={{fontSize:13,fontWeight:900,color:"#526a83"}}>{currentGrade}학년 · {rows.length}명</span><button type="button" className="no-print" onClick={()=>printGradeComparison(rows,ranked,currentGrade)} style={{display:"inline-flex",alignItems:"center",gap:5,minHeight:34,padding:"0 12px",borderRadius:9,border:"1px solid #cbd5e1",background:"#fff",color:"#253b55",fontSize:13,fontWeight:850,cursor:"pointer"}}><Printer size={14}/>인쇄·PDF</button></div></div>
      <div style={{overflowX:"auto"}}><table className="kd-work-table" style={{...table.base,minWidth:930,tableLayout:"fixed"}}><colgroup><col style={{width:150}}/><col style={{width:108}}/><col style={{width:118}}/><col style={{width:118}}/><col style={{width:118}}/><col style={{width:126}}/><col/></colgroup><thead><tr><th style={table.th}>학생</th><th style={table.th}>전과목 누적</th><th style={table.th}>국·영·수·사·과</th><th style={table.th}>국·영·수·과</th><th style={table.th}>국·영·수·사</th><th style={table.th}>최근 학기</th><th style={table.th}>학기별 전과목 평균</th></tr></thead><tbody>{rows.map(row=>{const rank=ranked.get(row.sid);return <tr key={row.sid}><td style={{...table.td,textAlign:"left"}}><div style={{display:"flex",alignItems:"center",gap:7}}>{rank&&<span style={{display:"grid",placeItems:"center",width:25,height:25,borderRadius:8,background:rank===1?"#315f95":"#eef3f9",color:rank===1?"#fff":"#4f6780",fontSize:13,fontWeight:950}}>{rank}</span>}<div><b style={{display:"flex",alignItems:"center",gap:5,fontSize:13,color:"#253b55"}}><i aria-hidden="true" style={{width:8,height:8,borderRadius:99,background:(modern?REPORT_TONES:COMPARE_COLORS)[rows.indexOf(row)%COMPARE_COLORS.length]}}/>{row.name}</b><small style={{display:"block",marginTop:2,fontSize:13,color:"#7d8996"}}>{row.sid} · {row.classNumber}반 {row.number}번</small></div></div></td><td style={table.td}>{gradeBox(row.overall)}</td><td style={table.td}>{gradeBox(row.coreAll)}</td><td style={table.td}>{gradeBox(row.coreScience)}</td><td style={table.td}>{gradeBox(row.coreSocial)}</td><td style={table.td}><div style={{display:"grid",gap:2,justifyItems:"center"}}><small style={{fontSize:9,color:"#7b8997",fontWeight:850}}>{row.latestKey?SEMESTER_LABELS[row.latestKey]:"자료 없음"}</small><b style={{fontSize:13,color:"#354f6e"}}>{row.latestPrimary??"-"}</b>{row.latestConverted!=null&&<small style={{fontSize:9,color:"#7a6a91"}}>{statistical ? "통계" : "기존"} {row.latestConverted}</small>}</div></td><td style={{...table.td,textAlign:"left"}}><SemesterChips trend={row.trend}/></td></tr>})}</tbody></table></div>
    </section>}
  </div>;
}

// 모의고사 요약판: 응시(표 + 응시·미응시 막대) | 총점(평균·중앙값·최고·최저 표) | 총점 분포 막대. 반 성적 요약판과 같은 모양.
function mockSummary(present, absent) {
  const all = present.length + absent.length;
  const rate = all ? Math.round((present.length / all) * 100) : 0;
  const totals = present.map(row => row.total).filter(Number.isFinite).sort((a, b) => a - b);
  const mean = totals.length ? totals.reduce((sum, v) => sum + v, 0) / totals.length : null;
  const median = totals.length ? (totals.length % 2 ? totals[(totals.length - 1) / 2] : (totals[totals.length / 2 - 1] + totals[totals.length / 2]) / 2) : null;
  return { all, rate, totals, mean, median };
}

// 요약판이 접혀 있어도 현재 화면의 통계를 상세 표와 함께 저장한다.
function mockSummarySheets({ all, rate, totals, mean, median }, presentCount) {
  const rounded = v => v == null ? "" : Number(v.toFixed(1));
  return [
    { title: "응시 현황", aoa: [["응시", "미응시", "응시율"], [presentCount, all - presentCount, rate + "%"]] },
    { title: "총점", aoa: [["평균", "중앙값", "최고", "최저"], [rounded(mean), rounded(median), rounded(totals.at(-1)), rounded(totals[0])]] },
  ];
}

function MockBoard({ present = [], absent = [], title = "", round = "", summary }) {
  const { all, rate, totals, mean, median } = summary;
  const f1 = v => (v == null ? "-" : Number(v).toFixed(1).replace(/\.0$/, ""));
  // 총점 분포: 최저~최고를 8칸으로(칸 너비는 10점 단위로 맞춤)
  const lo = totals.length ? Math.floor(totals[0] / 10) * 10 : 0, hi = totals.length ? Math.ceil((totals[totals.length - 1] + 0.001) / 10) * 10 : 0;
  const step = Math.max(10, Math.ceil((hi - lo) / 8 / 10) * 10);
  const bins = []; for (let x = lo; x < hi; x += step) bins.push([x, x + step]);
  const counts = bins.map(([a, b], i) => totals.filter(v => v >= a && (v < b || (i === bins.length - 1 && v <= b))).length);
  const maxCount = Math.max(1, ...counts);
  const meanX = mean == null || !bins.length ? null : ((mean - lo) / (bins.length * step)) * 100;
  return <div className="mk-board no-export">
    <section className="mk-bp">
      <h4>{title} <span>{round}</span></h4>
      <table className="mk-bt">
        <thead><tr><th className="hl">응시</th><th>미응시</th><th>응시율</th></tr></thead>
        <tbody><tr><td className="hl">{present.length}<small>명</small></td><td className={absent.length ? "warn" : ""}>{absent.length}<small>명</small></td><td>{rate}<small>%</small></td></tr></tbody>
      </table>
      <div className="mk-rate" title={`${all}명 중 ${present.length}명 응시`}><i style={{ width: `${rate}%` }} />{absent.length > 0 && <b style={{ width: `${100 - rate}%` }} />}</div>
    </section>
    <section className="mk-bp">
      <h4>총점</h4>
      <table className="mk-bt">
        <thead><tr><th className="hl">평균</th><th>중앙값</th><th>최고</th><th>최저</th></tr></thead>
        <tbody><tr><td className="hl">{f1(mean)}</td><td>{f1(median)}</td><td>{f1(totals[totals.length - 1])}</td><td>{f1(totals[0])}</td></tr></tbody>
      </table>
    </section>
    <section className="mk-bp is-dist">
      <h4>총점 분포 <span>{totals.length}명</span></h4>
      {bins.length ? <><div className="mk-dist" style={{ "--n": bins.length }}>{bins.map(([a], i) => <div key={a} className="b" title={`${a}~${a + step}점 ${counts[i]}명`}><span className="c">{counts[i] || ""}</span><i className={mean != null && mean >= a && mean < a + step ? "is-avg" : ""} style={{ height: `${(counts[i] / maxCount) * 100}%` }} /></div>)}</div>
        <div className="mk-dist-x" style={{ "--n": bins.length }}>{bins.map(([a]) => <span key={a}>{a}~</span>)}{meanX != null && <b className="avp" style={{ left: `${meanX}%` }}>평균 {f1(mean)}</b>}</div></> : <p className="mk-empty">점수가 없어요</p>}
    </section>
  </div>;
}
const MOCK_BOARD_CSS = `
.mk-board{display:grid;grid-template-columns:minmax(260px,1fr) minmax(220px,.8fr) minmax(320px,1.4fr);margin:0 0 16px;border:1px solid var(--kdn-line,#e3e6ec);border-radius:18px;background:var(--kdn-surface,#fff);overflow:hidden;font-variant-numeric:tabular-nums}
.mk-bp{display:flex;flex-direction:column;gap:12px;min-width:0;padding:18px 22px 20px}
.mk-bp+.mk-bp{border-left:1px solid var(--kdn-line,#e3e6ec)}
.mk-bp h4{display:flex;align-items:baseline;justify-content:space-between;gap:8px;margin:0;font-size:15px;font-weight:800;color:var(--kdn-ink,#1f2430)}
.mk-bp h4 span{font-size:13px;font-weight:600;color:var(--kdn-muted,#6b7280)}
.mk-bt{width:100%;border-collapse:separate;border-spacing:0;table-layout:fixed;border:1px solid var(--kdn-line,#e3e6ec);border-radius:12px;overflow:hidden}
.mk-bt th,.mk-bt td{text-align:center;border-left:1px solid var(--kdn-line,#e3e6ec)}
.mk-bt tr>*:first-child{border-left:0}
.mk-bt th{height:32px;font-size:13px;font-weight:700;color:var(--kdn-ink-soft,#4b5263);background:var(--kdn-surface-2,#f4f5f7)}
.mk-bt th.hl{background:#efe9ff;color:#5b21b6}
.mk-bt td{height:46px;font-size:18px;font-weight:800;color:var(--kdn-ink,#1f2430)}
.mk-bt td.hl{font-size:22px;color:#6d28d9;background:#faf8ff}
.mk-bt td.warn{color:#c0262d}
.mk-bt td small{margin-left:2px;font-size:13px;font-weight:600;color:var(--kdn-muted,#6b7280)}
.mk-bt tbody+thead th,.mk-bt thead+tbody td{border-top:1px solid var(--kdn-line,#e3e6ec)}
.mk-rate{display:flex;margin-top:auto;height:10px;gap:2px;border-radius:999px;overflow:hidden;background:var(--kdn-surface-2,#eef0f4)}
.mk-rate i{background:#6d28d9}.mk-rate b{background:#c0262d}
.mk-dist{display:grid;grid-template-columns:repeat(var(--n),minmax(0,1fr));gap:6px;align-items:end;flex:1;min-height:130px;padding-top:18px;border-bottom:1px solid var(--kdn-line,#d6d9df);background:linear-gradient(var(--kdn-line,#eef0f4) 1px,transparent 1px) 0 18px/100% 33.3%}
.mk-dist .b{display:flex;flex-direction:column;justify-content:flex-end;align-items:center;height:100%;min-width:0}
.mk-dist .b i{display:block;width:100%;max-width:38px;min-height:2px;border-radius:5px 5px 0 0;background:#c4b5fd}
.mk-dist .b i.is-avg{background:#6d28d9}
.mk-dist .c{font-size:13px;font-weight:800;color:var(--kdn-ink,#1f2430);line-height:1.5}
.mk-dist-x{position:relative;display:grid;grid-template-columns:repeat(var(--n),minmax(0,1fr));gap:6px;margin-top:-6px;padding-bottom:26px}
.mk-dist-x span{font-size:13px;color:var(--kdn-ink-soft,#4b5263);text-align:center;font-variant-numeric:tabular-nums}
.mk-dist-x .avp{position:absolute;bottom:0;transform:translateX(-50%);padding:1px 8px;border-radius:999px;background:#6d28d9;color:#fff;font-size:12.5px;font-weight:800;white-space:nowrap}
.mk-dist-x .avp::before{content:"";position:absolute;left:50%;top:-5px;margin-left:-4px;border:4px solid transparent;border-top:0;border-bottom:5px solid #6d28d9}
.mk-empty{margin:auto;font-size:14px;color:var(--kdn-muted,#6b7280)}
.mk-classes{border:1px solid var(--kdn-line);border-radius:12px;overflow:hidden}
.mk-classes th,.mk-classes td{border-right:1px solid var(--kdn-line);font-size:14px}
.mk-classes tr>*:last-child{border-right:0}
.mk-classes thead th{font-size:13px;color:var(--kdn-ink-soft)}
.mk-classes th.bar{background:#efe9ff;color:#5b21b6}
.mk-classes td{height:42px}
.mk-classes th.bar,.mk-classes td.bar{min-width:240px;width:30%}
.mk-dv{display:grid;grid-template-columns:52px minmax(0,1fr) 48px;align-items:center;gap:10px}
.mk-dv>b{text-align:right;font-size:14.5px;font-weight:850;color:var(--kdn-ink)}
.mk-dv .trk{position:relative;height:16px;border-radius:4px;background:var(--kdn-surface-2)}
.mk-dv .trk::before{content:"";position:absolute;left:50%;top:-4px;bottom:-4px;width:0;border-left:2px solid var(--kdn-ink-soft,#4b5263)}
.mk-dv .trk i{position:absolute;top:2px;bottom:2px;border-radius:3px}
.mk-dv .trk i.up{background:#2f9e68}.mk-dv .trk i.dn{background:#d9485a}
.mk-dv .trk.is-avg{background:transparent}
.mk-dv>em{font-style:normal;text-align:left;font-size:13px;font-weight:800;color:var(--kdn-muted)}
.mk-dv>em.up{color:#13804f}.mk-dv>em.dn{color:#c0262d}
.mk-classes tfoot .mk-dv>em{font-weight:600;font-size:12.5px;white-space:nowrap}
[data-kd-ui="dark"] .mk-dv>em.up{color:#86efac}[data-kd-ui="dark"] .mk-dv>em.dn{color:#fca5a5}
.mk-classes .mk-inbar{grid-template-columns:minmax(0,1fr) 56px}
.mk-classes .mk-inbar>span{position:relative;height:14px;border-radius:999px;overflow:visible}
.mk-classes .mk-inbar>span>i{border-radius:999px;background:#8b5cf6}
.mk-classes .mk-inbar>span>em{position:absolute;top:-4px;bottom:-4px;width:0;border-left:2px solid var(--kdn-ink,#1f2430)}
.mk-classes .mk-inbar>span.avg-only{background:transparent}
.mk-classes .mk-inbar b{font-size:14.5px}
.mk-classes td.mk-hc.up{background:rgba(19,128,79,calc(.06 + var(--a,0) * .22))}
.mk-classes td.mk-hc.dn{background:rgba(192,38,45,calc(.05 + var(--a,0) * .18))}
.mk-classes td.mk-hc.is-max{color:#0f6b41;font-weight:850}.mk-classes td.mk-hc.is-min{color:#a51d25;font-weight:850}
.mk-classes tfoot td{border-top:2px solid var(--kdn-line-strong,#cfd4dc);border-bottom:0;background:var(--kdn-surface-2);font-weight:800}
[data-kd-ui="dark"] .mk-classes th.bar{background:#2a2140;color:#d9ccff}[data-kd-ui="dark"] .mk-classes .mk-inbar>span>i{background:#9b7bff}
[data-kd-ui="dark"] .mk-classes td.mk-hc.is-max{color:#86efac}[data-kd-ui="dark"] .mk-classes td.mk-hc.is-min{color:#fca5a5}
:root[data-kd-ui="dark"] .mk-bt th.hl{background:#2a2140;color:#d9ccff}:root[data-kd-ui="dark"] .mk-bt td.hl{background:#1d1729;color:#c4a8ff}
:root[data-kd-ui="dark"] .mk-dist .b i{background:#4c3b80}:root[data-kd-ui="dark"] .mk-dist .b i.is-avg,:root[data-kd-ui="dark"] .mk-rate i{background:#9b7bff}:root[data-kd-ui="dark"] .mk-dist-x .avp{background:#7c5cf0}:root[data-kd-ui="dark"] .mk-dist-x .avp::before{border-bottom-color:#7c5cf0}
@media (max-width:1000px){.mk-board{grid-template-columns:1fr 1fr}.mk-bp.is-dist{grid-column:1/-1;border-left:0;border-top:1px solid var(--kdn-line,#e3e6ec)}}
@media (max-width:640px){.mk-board{grid-template-columns:1fr}.mk-bp+.mk-bp{border-left:0;border-top:1px solid var(--kdn-line,#e3e6ec)}}
`;
export function MockAnalysisDashboard({ gdb, roster, currentGrade, onGradeChange, gradeOptions = [], onOpenData }) {
  const entryYear = entryYearForGrade(gdb.cohortSettings, currentGrade);
  // 현재 학년까지의 누적 회차를 모두 보여줍니다. 예: 2학년은 1학년 3·6·9·10월도 함께 조회.
  const available = MOCK_MONTH_KEYS.filter(key => (
    Number(key.split("-")[0]) <= Number(currentGrade)
    && Object.keys(cohortRecord(gdb.mockData, entryYear, key)?.students || {}).length > 0
  ));
  const [mockKey, setMockKey] = useState(available[available.length - 1] || "");
  const [analysisView, setAnalysisView] = useState("summary");
  const mkRootRef = useRef(null);
  const [classFilter, setClassFilter] = useState("all");
  const [subjectFilter, setSubjectFilter] = useState("전체");
  const [subjectView, setSubjectView] = useState(MOCK_SUBJECTS[0]);
  const [gradeFilter, setGradeFilter] = useState("all");
  const [query, setQuery] = useState("");
  const [detailSid, setDetailSid] = useState("");
  const [summaryMode, setSummaryMode] = useState("count");
  const [studentMode, setStudentMode] = useState("grade");
  const [classMetric, setClassMetric] = useState("총점");

  useEffect(() => {
    if (available.length && !available.includes(mockKey)) setMockKey(available[available.length - 1]);
  }, [available.join("|"), mockKey]); // eslint-disable-line

  // 파일에 있었지만 점수가 없는 학생(미응시)도 미응시로 함께 보여 줍니다.
  const studentsMap = useMemo(() => {
    const rec = mockKey ? cohortRecord(gdb.mockData, entryYear, mockKey) : null;
    const out = { ...(rec?.students || {}) };
    (rec?.absent || []).forEach(sid => { if (!out[sid]) out[sid] = { _absent: true }; });
    // 파일에 아예 없는 학생도 지금 명단(같은 학년)에 있으면 미응시로 셉니다. 지난 학년 회차는 학번이 달라 명단으로 맞추지 않아요.
    const keyGrade = String(mockKey).split("-")[0];
    if (rec && keyGrade === String(currentGrade)) {
      Object.keys(roster || {}).forEach(sid => { if (/^\d{5}$/.test(sid) && sid[0] === keyGrade && !out[sid]) out[sid] = { _absent: true }; });
    }
    return out;
  }, [gdb.mockData, entryYear, mockKey, roster, currentGrade]);
  const rows = useMemo(() => Object.entries(studentsMap).map(([sid, result]) => {
    const scores = result?._scores || {};
    const gradeValues = MOCK_SUBJECTS.map(subject => Number(result?.[subject])).filter(Number.isFinite);
    const scoreValues = MOCK_SUBJECTS.map(subject => {
      const raw = scores?.[subject];
      return raw === "" || raw == null ? null : Number(raw);
    });
    // 원점수가 모두 0 또는 비어 있고, 입력된 등급이 모두 9등급이면 결시자로 분리합니다.
    // 결시자는 평균·등수·등급별 인원 계산에서 제외하되 반별 결시 인원에는 포함합니다.
    const allScoresMissingOrZero = scoreValues.every(value => value == null || value === 0);
    const allGradesNine = gradeValues.length > 0 && gradeValues.every(value => value === 9);
    const isAbsent = !!result?._absent || (allScoresMissingOrZero && allGradesNine);
    const computedTotal = Number.isFinite(Number(result?._total))
      ? Number(result._total)
      : (Object.keys(scores).length
        ? Object.values(scores).reduce((sum, value) => sum + Number(value || 0), 0)
        : null);
    const info = roster?.[sid] || {};
    return {
      sid,
      name: mockStudentName(sid, roster, gdb, entryYear),
      classNumber: info.class || Number(String(sid).slice(1, 3)) || "",
      number: info.number || Number(String(sid).slice(3, 5)) || "",
      grades: result || {},
      scores,
      isAbsent,
      total: isAbsent ? null : computedTotal,
    };
  }).sort((a, b) => (b.total ?? -1) - (a.total ?? -1) || a.sid.localeCompare(b.sid)), [studentsMap, roster, gdb.semesterData, entryYear]);

  let previousTotal = null;
  let previousRank = 0;
  rows.forEach((row, index) => {
    if (row.total == null) { row.rank = null; return; }
    if (previousTotal == null || row.total !== previousTotal) previousRank = index + 1;
    row.rank = previousRank;
    previousTotal = row.total;
  });

  const classes = Array.from(new Set(rows.map(row => String(row.classNumber)).filter(Boolean))).sort((a, b) => Number(a) - Number(b));
  const queryText = query.trim();
  const classScopedRows = rows.filter(row => (classFilter === "all" || String(row.classNumber) === classFilter) &&
    (!queryText || String(row.name || "").includes(queryText) || String(row.sid).includes(queryText)));
  const classScopedPresentRows = classScopedRows.filter(row => !row.isAbsent);
  const filtered = classScopedRows.filter(row => {
    if (gradeFilter === "all") return true;
    const targetGrade = Number(gradeFilter);
    if (subjectFilter === "전체") {
      return MOCK_SUBJECTS.some(subject => Number(row.grades?.[subject]) === targetGrade);
    }
    return Number(row.grades?.[subjectFilter]) === targetGrade;
  });

  const gradeCounts = Object.fromEntries(MOCK_SUBJECTS.map(subject => [
    subject,
    Array.from({ length: 9 }, (_, index) => classScopedPresentRows.filter(row => Number(row.grades?.[subject]) === index + 1).length),
  ]));
  const cutRows = MOCK_SUBJECTS.map(subject => ({
    subject,
    cuts: Array.from({ length: 9 }, (_, index) => {
      const scores = classScopedPresentRows
        .filter(row => Number(row.grades?.[subject]) === index + 1)
        .map(row => Number(row.scores?.[subject]))
        .filter(Number.isFinite);
      return scores.length ? Math.min(...scores) : null;
    }),
  }));
  const avgFor = (sourceRows, subject) => {
    const values = sourceRows.map(row => Number(row.scores?.[subject])).filter(Number.isFinite);
    return values.length ? Math.round(values.reduce((a, b) => a + b, 0) / values.length * 10) / 10 : null;
  };
  const totalAverage = sourceRows => {
    const values = sourceRows.map(row => row.total).filter(value => value != null);
    return values.length ? Math.round(values.reduce((sum, value) => sum + value, 0) / values.length * 10) / 10 : null;
  };

  const classSummaries = classes.map(classNumber => {
    const classRows = (analysisView === "summary" ? classScopedRows : rows).filter(row => String(row.classNumber) === String(classNumber));
    const presentRows = classRows.filter(row => !row.isAbsent);
    const absentRows = classRows.filter(row => row.isAbsent);
    return {
      classNumber,
      count: classRows.length,
      presentCount: presentRows.length,
      absentCount: absentRows.length,
      total: totalAverage(presentRows),
      subjects: Object.fromEntries(MOCK_SUBJECTS.map(subject => [subject, avgFor(presentRows, subject)])),
    };
  });
  const classMetricValue = summary => classMetric === "총점" ? summary.total : summary.subjects[classMetric];
  const classMetricMax = Math.max(1, ...classSummaries.map(summary => Number(classMetricValue(summary) || 0)));
  // 막대: 학년 평균을 가운데 두고 위(오른쪽 초록)·아래(왼쪽 빨강)로. 가장 멀리 떨어진 반이 끝까지.
  const classMetricSpread = (() => { const key = classMetric === "총점" ? "total" : classMetric; const avg = key === "total" ? totalAverage(rows.filter(row => !row.isAbsent)) : avgFor(rows.filter(row => !row.isAbsent), key); return Math.max(0.1, ...classSummaries.map(summary => classMetricValue(summary) == null || avg == null ? 0 : Math.abs(Number(classMetricValue(summary)) - Number(avg)))); })();

  if (!available.length) return <StartPanel tool="mock" title="모의고사 분석" icon={BarChart3} tone="blue" headline={`${currentGrade}학년 모의고사 자료가 아직 없어요`}
    text={onOpenData ? "" : "관리자가 성적 데이터에 모의고사 파일을 올리면 열려요."} steps={["모의고사 성적 엑셀 올리기", "반 평균과 등급별 인원 보기", "학생별 등급 변화 확인"]}>
    {onOpenData && <button type="button" className="go" onClick={() => onOpenData("grades")}><Upload size={16} /> 모의고사 자료 올리기</button>}
  </StartPanel>;

  const presentRows = rows.filter(row => !row.isAbsent);
  const absentRows = rows.filter(row => row.isAbsent);
  const boardRows = analysisView === "classes" ? rows : analysisView === "students" ? filtered : classScopedRows;
  const boardPresent = boardRows.filter(row => !row.isAbsent);
  const boardAbsent = boardRows.filter(row => row.isAbsent);
  const summary = mockSummary(boardPresent, boardAbsent);
  const selectedSubjectRows = classScopedRows
    .filter(row => gradeFilter === "all" || Number(row.grades?.[subjectView]) === Number(gradeFilter))
    .map(row => ({ ...row, subjectScore: row.isAbsent ? null : Number(row.scores?.[subjectView]) }))
    .sort((a, b) => {
      const aScore = Number.isFinite(a.subjectScore) ? a.subjectScore : -Infinity;
      const bScore = Number.isFinite(b.subjectScore) ? b.subjectScore : -Infinity;
      return bScore - aScore || (b.total ?? -1) - (a.total ?? -1) || a.sid.localeCompare(b.sid);
    });
  let previousSubjectScore = null;
  let previousSubjectRank = 0;
  selectedSubjectRows.forEach((row, index) => {
    if (!Number.isFinite(row.subjectScore)) { row.subjectRank = null; return; }
    if (previousSubjectScore == null || row.subjectScore !== previousSubjectScore) previousSubjectRank = index + 1;
    row.subjectRank = previousSubjectRank;
    previousSubjectScore = row.subjectScore;
  });
  const selectedSubjectPresentRows = classScopedPresentRows.filter(row => Number.isFinite(Number(row.scores?.[subjectView])));
  const selectedSubjectAverage = avgFor(selectedSubjectPresentRows, subjectView);
  const selectedSubjectGradeCounts = gradeCounts[subjectView] || Array(9).fill(0);
  // 저장된 등급컷이 있으면 그것을 씁니다(그 등급 학생이 없어도 컷이 보이도록). 없으면 그 등급 학생 중 최저 점수.
  const savedCuts = cohortRecord(gdb.mockData, entryYear, mockKey)?.cuts?.[subjectView];
  const selectedSubjectCutoffs = Array.isArray(savedCuts)
    ? Array.from({ length: 9 }, (_, i) => (i < 8 && Number.isFinite(Number(savedCuts[i])) ? Number(savedCuts[i]) : null))
    : (cutRows.find(row => row.subject === subjectView)?.cuts || Array(9).fill(null)).map((value, i) => (i === 8 ? null : value));
  const selectedSubjectBest = selectedSubjectRows.find(row => Number.isFinite(row.subjectScore));

  // 반별 표 강조: 열마다 최고(초록 굵게)·최저(빨강) 반을 표시하고, 값 크기에 따라 옅은 초록 바탕을 깝니다.
  const mockColRange = key => { const values = classSummaries.map(summary => Number(key === "total" ? summary.total : summary.subjects[key])).filter(Number.isFinite); return values.length ? { max: Math.max(...values), min: Math.min(...values) } : null; };
  // 학년 평균(미응시 뺀 전체 학생)과 비교해 위는 초록, 아래는 빨강으로 옅게 칠합니다(멀수록 진하게).
  const gradeAvgOf = key => { const v = key === "total" ? totalAverage(presentRows) : avgFor(presentRows, key); return v == null ? null : Number(v); };
  const mockCell = (key, value) => {
    const range = mockColRange(key), v = Number(value), avg = gradeAvgOf(key);
    if (!range || !Number.isFinite(v) || avg == null || range.max === range.min) return { className: "mk-hc" };
    const span = Math.max(range.max - avg, avg - range.min, 0.01);
    const d = (v - avg) / span;
    return { className: `mk-hc ${d > 0.02 ? "up" : d < -0.02 ? "dn" : ""}${v === range.max ? " is-max" : v === range.min ? " is-min" : ""}`, style: { "--a": Math.min(1, Math.abs(d)).toFixed(3) } };
  };
  const viewTabs = [
    { key: "summary", label: "한눈에 보기" },
    { key: "students", label: "학생별", count: presentRows.length },
    { key: "subjects", label: "과목별" },
    { key: "classes", label: "반별 비교", count: classSummaries.length },
  ];
  const gradeBadge = grade => grade ? <span className={`mk-g mk-gc g${grade}`}>{grade}</span> : null;
  const pick = (label, value, onChange, options) => <label className="mk-pick"><span>{label}</span><select value={value} onChange={event => onChange(event.target.value)}>{options.map(([v, text]) => <option key={v} value={v}>{text}</option>)}</select></label>;
  const classOptions = [["all", "전체"], ...classes.map(value => [value, `${value}반`])];
  const gradeOptions9 = [["all", "전체"], ...Array.from({ length: 9 }, (_, index) => [String(index + 1), `${index + 1}등급`])];
  const filtersOn = classFilter !== "all" || !!queryText || (analysisView !== "summary" && gradeFilter !== "all") || (analysisView === "students" && subjectFilter !== "전체");
  const resetFilters = () => { setClassFilter("all"); setGradeFilter("all"); setSubjectFilter("전체"); setQuery(""); };
  const findStudent = <label className="mk-search"><Search size={14} /><input value={query} onChange={event => setQuery(event.target.value)} placeholder="이름·학번 찾기" aria-label="학생 찾기" />{query && <button type="button" data-kdn-bare onClick={() => setQuery("")} aria-label="지우기">×</button>}</label>;
  const openSubject = subject => { setSubjectView(subject); setAnalysisView("subjects"); };
  const metricOptions = ["총점", ...MOCK_SUBJECTS];

  return (
    <div className="kdn-mock mk" ref={mkRootRef}>
      <style dangerouslySetInnerHTML={{ __html: MOCK_CHART_CSS + MOCK_BOARD_CSS }} />
      <section className="mk-top">
        <div className="mk-top-row">
          <div className="mk-title"><b><ToolMark tool="mock"/>모의고사 분석</b><span>{entryYear}년 입학생 · {MOCK_MONTH_LABELS[mockKey] || ""}</span></div>
          <XlsxButton className="mk-xlsx" getRoot={() => mkRootRef.current} summaries={mockSummarySheets(summary, boardPresent.length)} fileName={() => `모의고사_${MOCK_MONTH_LABELS[mockKey] || mockKey}_${{ summary: "한눈에", students: "학생별", subjects: `과목별_${subjectView}`, classes: "반별" }[analysisView] || ""}`} />
          <button type="button" data-kdn-bare className="mk-xlsx mk-print" onClick={() => printElement(mkRootRef.current, { title: `모의고사 ${MOCK_MONTH_LABELS[mockKey] || ""}` })} title="지금 보는 화면 그대로 인쇄하거나 PDF로 저장"><Printer size={15} />인쇄·PDF</button>
          {onGradeChange && gradeOptions.length > 1 && <div className="mk-seg" role="group" aria-label="학년 선택">
            {gradeOptions.map(g => <button key={g} type="button" data-kdn-bare aria-pressed={String(g) === String(currentGrade)} onClick={() => onGradeChange(String(g))}>{g}학년</button>)}
          </div>}
        </div>
        <div className="mk-rounds" role="group" aria-label="회차 선택">
          {available.map(key => <button key={key} type="button" data-kdn-bare aria-pressed={mockKey === key} onClick={() => setMockKey(key)}>{MOCK_MONTH_LABELS[key]}</button>)}
        </div>
        <div className="mk-tabbar">
          <nav className="mk-tabs" role="tablist">
            {viewTabs.map(item => <button key={item.key} type="button" data-kdn-bare role="tab" aria-selected={analysisView === item.key} onClick={() => setAnalysisView(item.key)}>{item.label}</button>)}
          </nav>
        </div>
      </section>
      {analysisView === "summary" && <div className="mk-picks mk-summary-search">
        {findStudent}{pick("반", classFilter, setClassFilter, classOptions)}
        <span>검색 결과 <b>{boardRows.length}명</b> · 과목별 응시 인원 기준</span>
        {filtersOn && <button type="button" data-kdn-bare className="mk-reset" onClick={resetFilters}>초기화</button>}
      </div>}
      <MockBoard summary={summary} present={boardPresent} absent={boardAbsent} title={`${MOCK_MONTH_LABELS[mockKey] || ""} 모의고사`} round={`${available.indexOf(mockKey) + 1} / ${available.length}회차`} />

      {analysisView === "summary" && <div className="mk-sum">
        <MockGradeTable rows={classScopedRows} cuts={cohortRecord(gdb.mockData, entryYear, mockKey)?.cuts || {}} mode={summaryMode} onMode={setSummaryMode} onPick={openSubject} />
        <section className="mk-card">
          <header className="mk-card-head"><div><b>반별 평균 총점</b><span>미응시는 평균에서 빼요</span></div><button type="button" data-kdn-bare className="mk-link" onClick={() => setAnalysisView("classes")}>반별 비교 <ArrowRight size={13} /></button></header>
          <div className="mk-minibars">
            {classSummaries.filter(s=>classFilter==="all" || String(s.classNumber)===classFilter).map(summary => {
              const max = Math.max(1, ...classSummaries.map(item => Number(item.total || 0)));
              return <div key={summary.classNumber} className="mk-minibar">
                <strong>{summary.classNumber}반</strong>
                <span className="track"><i style={{ width: `${summary.total == null ? 0 : Math.max(3, summary.total / max * 100)}%` }} /></span>
                <b>{summary.total ?? "-"}</b>
                <small className={summary.absentCount ? "warn" : undefined}>{summary.absentCount ? `미응시 ${summary.absentCount}` : ""}</small>
              </div>;
            })}
          </div>
        </section>
      </div>}

      {analysisView === "students" && <section className="mk-card">
        <header className="mk-card-head">
          <div><b>학생별 총점 순위</b><span>{filtered.length}명{subjectFilter === "전체" && gradeFilter !== "all" ? ` · 한 과목이라도 ${gradeFilter}등급` : ""}</span></div>
          <div className="mk-seg mk-view-scores" role="group" aria-label="학생별 점수 표시">
            {[["grade", "등급"], ["score", "원점수"], ["both", "함께 보기"]].map(([key, label]) => <button key={key} type="button" data-kdn-bare aria-pressed={studentMode === key} onClick={() => setStudentMode(key)}>{label}</button>)}
          </div>
          <div className="mk-picks">
            {findStudent}
            {pick("반", classFilter, setClassFilter, classOptions)}
            {pick("과목", subjectFilter, setSubjectFilter, [["전체", "전체"], ...MOCK_SUBJECTS.map(s => [s, s])])}
            {pick("등급", gradeFilter, setGradeFilter, gradeOptions9)}
            {filtersOn && <button type="button" data-kdn-bare className="mk-reset" onClick={resetFilters}>초기화</button>}
          </div>
        </header>
        <MockGradeLegend />
        <div className="mk-scroll"><table className="mk-table mk-students" data-student-mode={studentMode}>
          <thead><tr><th>등수</th><th>학번</th><th className="l">이름</th><th>총점</th>{MOCK_SUBJECTS.map(subject => <th key={subject} data-x-sub="등급,원점수">{subject}</th>)}</tr></thead>
          <tbody>{filtered.map(row => <tr key={row.sid} className={`is-click${row.isAbsent ? " is-absent" : row.rank != null && row.rank <= 3 ? " is-top" : ""}`} onClick={() => setDetailSid(row.sid)} title="눌러서 회차별 성적 보기">
            <td><span className="mk-rank">{row.rank ?? "-"}</span></td>
            <td className="muted">{row.sid}</td>
            <td className="l name" title={row.name}>{row.name}</td>
            <td className="total">{row.isAbsent ? <span className="mk-absent">미응시</span> : (row.total ?? "-")}</td>
            {MOCK_SUBJECTS.map(subject => { const g = Number(row.grades?.[subject]); return row.isAbsent ? <td key={subject} data-x-parts='["",""]' /> : <td key={subject} data-x-parts={JSON.stringify([g || "", row.scores?.[subject] ?? ""])} className={g ? `mk-gc g${g}` : undefined}><b>{g || "-"}</b><small>{row.scores?.[subject] ?? ""}</small></td>; })}
          </tr>)}{!filtered.length && <tr><td colSpan={4 + MOCK_SUBJECTS.length} className="muted">조건에 맞는 학생이 없어요.</td></tr>}</tbody>
        </table></div>
        {detailSid && <MockStudentDetail sid={detailSid} name={rows.find(row => row.sid === detailSid)?.name || ""} gdb={gdb} entryYear={entryYear} rounds={available} onClose={() => setDetailSid("")} />}
      </section>}

      {analysisView === "subjects" && <>
        <div className="mk-subjectbar">
          <div className="mk-seg is-wide" role="group" aria-label="과목 선택">{MOCK_SUBJECTS.map(subject => <button key={subject} type="button" data-kdn-bare aria-pressed={subjectView === subject} onClick={() => setSubjectView(subject)}>{subject}</button>)}</div>
          <div className="mk-picks">{findStudent}{pick("반", classFilter, setClassFilter, classOptions)}{pick("등급", gradeFilter, setGradeFilter, gradeOptions9)}{filtersOn && <button type="button" data-kdn-bare className="mk-reset" onClick={resetFilters}>초기화</button>}</div>
        </div>
        <div className="mk-split">
          <section className="mk-card">
            <header className="mk-card-head"><div><b>{subjectView} 등급 분포</b><span>{classFilter === "all" ? "전체 반" : `${classFilter}반`} </span></div></header>
            <div className="mk-kv">
              <span>평균<b>{selectedSubjectAverage ?? "-"}</b></span>
              <span>최고<b>{Number.isFinite(selectedSubjectBest?.subjectScore) ? selectedSubjectBest.subjectScore : "-"}</b></span>
              <span>1·2등급<b>{(selectedSubjectGradeCounts[0] || 0) + (selectedSubjectGradeCounts[1] || 0)}명</b></span>
            </div>
            <MockGradeBarsWrap counts={selectedSubjectGradeCounts} cuts={selectedSubjectCutoffs} />
          </section>
          <section className="mk-card">
            <header className="mk-card-head"><div><b>{subjectView} 학생별</b><span>{selectedSubjectRows.length}명 · 원점수 순</span></div></header>
            <div className="mk-scroll is-short"><table className="mk-table">
              <thead><tr><th>순위</th><th>학번</th><th className="l">이름</th><th>원점수</th><th>등급</th><th>총점 순위</th></tr></thead>
              <tbody>{selectedSubjectRows.map(row => { const grade = Number(row.grades?.[subjectView]); return <tr key={row.sid} className={row.isAbsent ? "is-absent" : row.subjectRank != null && row.subjectRank <= 3 ? "is-top" : undefined}>
                <td><span className="mk-rank">{row.subjectRank ?? "-"}</span></td>
                <td className="muted">{row.sid}</td>
                <td className="l name">{row.name}</td>
                <td className="total">{row.isAbsent ? <span className="mk-absent">미응시</span> : Number.isFinite(row.subjectScore) ? row.subjectScore : "-"}</td>
                <td>{row.isAbsent ? "" : gradeBadge(grade) || "-"}</td>
                <td className="muted">{row.rank ?? "-"}</td>
              </tr>; })}</tbody>
            </table></div>
          </section>
        </div>
      </>}

      {analysisView === "classes" && <section className="mk-card">
        <header className="mk-card-head">
          <div><b>반별 평균 비교</b><span title="미응시 학생은 평균에서 빼요 · 학년 평균보다 높으면 초록, 낮으면 빨강(멀수록 진하게) · 막대 위 세로선 = 학년 평균">학년 평균보다 높음 초록 · 낮음 빨강</span></div>
          <div className="mk-picks">{pick("막대 기준", classMetric, setClassMetric, metricOptions.map(m => [m, m]))}</div>
        </header>
        <div className="mk-scroll"><table className="mk-table mk-classes">
          <thead><tr><th>반</th><th>응시</th><th>미응시</th><th className="bar">{classMetric} · 학년 평균 대비</th>{metricOptions.filter(m => m !== classMetric).map(m => <th key={m}>{m}</th>)}</tr></thead>
          <tbody>{classSummaries.map(summary => {
            const value = classMetricValue(summary);
            return <tr key={summary.classNumber}>
              <td className="strong">{summary.classNumber}반</td>
              <td>{summary.presentCount}</td>
              <td className={summary.absentCount ? "warn" : "muted"}>{summary.absentCount}</td>
              <td className="bar">{(() => { const avg = gradeAvgOf(classMetric === "총점" ? "total" : classMetric); const d = value == null || avg == null ? null : Number(value) - avg; const w = d == null ? 0 : (Math.abs(d) / classMetricSpread) * 50;
                return <span className="mk-dv"><b>{value ?? "-"}</b><span className="trk"><i className={d == null ? "" : d >= 0 ? "up" : "dn"} style={{ left: `${d != null && d < 0 ? 50 - w : 50}%`, width: `${w}%` }} /></span><em className={d == null ? "" : d > 0.05 ? "up" : d < -0.05 ? "dn" : ""}>{d == null ? "" : `${d > 0 ? "+" : d < 0 ? "−" : "±"}${Math.abs(d).toFixed(1)}`}</em></span>; })()}</td>
              {metricOptions.filter(m => m !== classMetric).map(m => { const key = m === "총점" ? "total" : m; const v = m === "총점" ? summary.total : summary.subjects[m]; const cell = mockCell(key, v); return <td key={m} className={cell.className} style={cell.style}>{v ?? "-"}</td>; })}
            </tr>;
          })}</tbody>
          <tfoot><tr><td className="strong">학년</td><td>{presentRows.length}</td><td className={absentRows.length ? "warn" : "muted"}>{absentRows.length}</td>
            <td className="bar"><span className="mk-dv"><b>{gradeAvgOf(classMetric === "총점" ? "total" : classMetric) ?? "-"}</b><span className="trk is-avg" /><em>학년 평균</em></span></td>
            {metricOptions.filter(m => m !== classMetric).map(m => <td key={m}>{gradeAvgOf(m === "총점" ? "total" : m) ?? "-"}</td>)}</tr></tfoot>
        </table></div>
      </section>}
    </div>
  );
}

// 모의고사: 과목 × 1~9등급 표(인원 / 비율 / 등급컷). 과목 줄을 누르면 과목별로 이동합니다.
function MockGradeTable({ rows, cuts = {}, mode = "count", onMode, onPick }) {
  const present = rows.filter(row => !row.isAbsent);
  const mobile = useIsMobile() && isNewUi();
  const [mobileSubject, setMobileSubject] = useState("");
  const subjects = MOCK_SUBJECTS.filter(subject => present.some(row => Number(row.grades?.[subject])));
  const data = subjects.map(subject => {
    const counts = Array(9).fill(0), mins = Array(9).fill(null);
    present.forEach(row => {
      const g = Number(row.grades?.[subject]); if (!(g >= 1 && g <= 9)) return;
      counts[g - 1] += 1;
      const score = Number(row.scores?.[subject]);
      if (Number.isFinite(score) && (mins[g - 1] == null || score < mins[g - 1])) mins[g - 1] = score;
    });
    const official = Array.isArray(cuts?.[subject]) ? cuts[subject] : null;
    return { subject, counts, mins, official, peak: Math.max(...counts), total: counts.reduce((a, b) => a + b, 0) };
  });
  const modes = [["count", "인원"], ["rate", "비율"], ["cut", "등급컷"]];
  const anyObserved = mode === "cut" && data.some(item => !item.official);
  return <section className="mk-card">
    <header className="mk-card-head"><div><b>과목별 등급 분포</b>{!mobile && mode !== "cut" && data.length > 0 && <span className="mk-peak-key">과목별 최다 인원</span>}</div>
      <div className="mk-seg" role="group" aria-label="보기 선택">{modes.map(([key, label]) => <button key={key} type="button" data-kdn-bare aria-pressed={mode === key} onClick={() => onMode(key)}>{label}</button>)}</div></header>
    {data.length > 0 && mobile && mode !== "cut" ? (() => {
      const item = data.find(entry => entry.subject === mobileSubject) || data[0];
      const scale = mode === "rate" ? item.total : item.peak;
      const avg = item.total ? item.counts.reduce((sum, n, i) => sum + n * (i + 1), 0) / item.total : null;
      return <div className="kdm-mkdist">
        <div className="kdm-mkdist-subj" role="group" aria-label="과목">{data.map(entry => <button key={entry.subject} type="button" data-kdn-bare aria-pressed={entry.subject === item.subject} onClick={() => setMobileSubject(entry.subject)}>{entry.subject}</button>)}</div>
        <div className="kdm-mkdist-hd"><b>{item.subject} 등급 분포</b><span>{avg != null ? `평균 ${avg.toFixed(1)} · ` : ""}{item.total}명</span></div>
        <div className="mk-mobile-grade-rows">
          <div className="axis"><span>등급</span><span>{mode === "rate" ? "0 ~ 100%" : `0 ~ ${scale}명`}</span><span>{mode === "rate" ? "비율" : "인원"}</span></div>
          {item.counts.map((n, i) => <div key={i} className={`g${i + 1}`}>
            <span>{i + 1}</span>
            <span className="track"><i style={{ width: `${n / (scale || 1) * 100}%` }} /></span>
            <b>{mode === "rate" ? `${(n / (item.total || 1) * 100).toFixed(1)}%` : `${n}명`}</b>
          </div>)}
        </div>
        <button type="button" data-kdn-bare className="kdm-mkdist-go" onClick={() => onPick(item.subject)}>{item.subject} 자세히 보기 →</button>
      </div>;
    })() : !data.length ? <p className="mk-empty">등급 자료가 없어요.</p> : <div className="mk-scroll is-auto"><table className="mk-table mk-gradetable">
      <thead><tr><th className="l">과목</th>{Array.from({ length: 9 }, (_, i) => <th key={i} style={{ "--mk-hue": `var(--n${i + 1})` }}>{i + 1}등급</th>)}<th>{mode === "cut" ? "기준" : "응시"}</th></tr></thead>
      <tbody>{data.map(item => <tr key={item.subject} className="is-click" onClick={() => onPick(item.subject)}>
        <td className="l strong"><button type="button" data-kdn-bare className="mk-open-subject" aria-label={`${item.subject} 자세히 보기`}>{item.subject}</button></td>
        {item.counts.map((n, i) => {
          if (mode === "cut") {
            const value = i === 8 ? null : item.official ? item.official[i] : item.mins[i];
            return <td key={i} className={`mk-gc g${i + 1}`}><b>{value ?? "-"}</b></td>;
          }
          const isPeak = n > 0 && n === item.peak;
          const value = mode === "rate" ? `${(n / (item.total || 1) * 100).toFixed(1)}%` : n;
          return <td key={i} className={n ? `mk-gc g${i + 1}${isPeak ? " mk-peak" : ""}` : "muted"} title={`${n}명 · ${(n / (item.total || 1) * 100).toFixed(1)}%${isPeak ? " · 과목별 최다 인원" : ""}`}>{value}</td>;
        })}
        <td className="muted">{mode === "cut" ? (item.official ? "등급컷" : "최저점*") : `${item.total}명`}</td>
      </tr>)}</tbody>
    </table></div>}
    {mode === "cut" && <p className="mk-note">등급컷은 그 등급이 되는 최저 원점수예요.{anyObserved ? " *표시는 등급컷이 저장되지 않아 그 등급 학생 중 가장 낮은 점수를 보여 줘요." : ""}</p>}
  </section>;
}
function MockGradeLegend() {
  return <div className="mk-legend9" aria-hidden="true"><span>등급</span>{Array.from({ length: 9 }, (_, i) => <i key={i} className={`mk-gc g${i + 1}`}>{i + 1}</i>)}<small>칸의 큰 숫자 = 등급, 작은 숫자 = 원점수 · 줄을 누르면 회차별 성적</small></div>;
}
// 학생 한 명의 회차별 모의고사 성적(같은 학년 회차). 지난 학년 회차는 학번이 달라 학생 성적 화면에서 봐요.
function MockStudentDetail({ sid, name, gdb, entryYear, rounds = [], onClose }) {
  useEffect(() => { const onKey = event => { if (event.key === "Escape") onClose(); }; window.addEventListener("keydown", onKey); return () => window.removeEventListener("keydown", onKey); }, [onClose]);
  const totalOf = st => { if (!st) return null; if (Number.isFinite(Number(st._total))) return Number(st._total); const v = Object.values(st._scores || {}).map(Number).filter(Number.isFinite); return v.length ? v.reduce((a, b) => a + b, 0) : null; };
  const list = rounds.filter(key => key.split("-")[0] === String(sid).charAt(0)).map(key => {
    const rec = cohortRecord(gdb.mockData, entryYear, key);
    const st = rec?.students?.[sid];
    const total = totalOf(st);
    const totals = Object.values(rec?.students || {}).map(totalOf).filter(value => value != null && value > 0);
    return { key, st, total: total && total > 0 ? total : null, rank: total && total > 0 ? 1 + totals.filter(value => value > total).length : null, n: totals.length };
  });
  return <div className="mk-modal-back" role="dialog" aria-modal="true" aria-label={`${name} 모의고사 성적`} onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
    <div className="mk-modal">
      <header className="mk-card-head"><div><b>{name || sid}</b><span>{sid} · 회차별 모의고사</span></div><button type="button" data-kdn-bare className="mk-reset" onClick={onClose}>닫기</button></header>
      {!list.length ? <p className="mk-empty">이 학년 회차 자료가 없어요.</p> : <div className="mk-scroll is-auto"><table className="mk-table mk-students">
        <thead><tr><th className="l">회차</th><th>총점</th><th>순위</th>{MOCK_SUBJECTS.map(subject => <th key={subject} data-x-sub="등급,원점수">{subject}</th>)}</tr></thead>
        <tbody>{list.map(item => <tr key={item.key} className={item.total == null ? "is-absent" : undefined}>
          <td className="l strong">{MOCK_MONTH_LABELS[item.key]}</td>
          <td className="total">{item.total == null ? <span className="mk-absent">미응시</span> : item.total}</td>
          <td className="muted">{item.rank ? `${item.rank} / ${item.n}` : "-"}</td>
          {MOCK_SUBJECTS.map(subject => { const g = Number(item.st?.[subject]); return item.total == null ? <td key={subject} data-x-parts='["",""]' /> : <td key={subject} data-x-parts={JSON.stringify([g || "", item.st?._scores?.[subject] ?? ""])} className={g ? `mk-gc g${g}` : undefined}><b>{g || "-"}</b><small>{item.st?._scores?.[subject] ?? ""}</small></td>; })}
        </tr>)}</tbody>
      </table></div>}
      <p className="mk-note">지난 학년 회차는 학번이 달라 여기 나오지 않아요. 학생 성적 화면에서 볼 수 있어요.</p>
    </div>
  </div>;
}
// 모의고사: 한 과목 등급별 인원 막대그래프(아래에 그 등급 최저 점수)
function MockGradeBars({ counts = [], cuts = [] }) {
  const max = Math.max(1, ...counts);
  return <div className="mk-bars">
    {counts.map((n, i) => <div key={i} className={`col c${i + 1}`}>
      <span className="val">{n}</span>
      <span className="bar"><i style={{ height: `${Math.max(n ? 4 : 0, n / max * 100)}%` }} /></span>
      <span className="lab">{i + 1}<small className="u">등급</small></span>
      <span className={`cut${cuts[i] == null ? " none" : ""}`} title={cuts[i] == null ? "" : `${i + 1}등급 컷 ${cuts[i]}점`}>{cuts[i] ?? "-"}</span>
    </div>)}
  </div>;
}
function MockGradeBarsWrap(props) {
  return <><MockGradeBars {...props} /><div className="mk-bars-legend"><span>막대 위 숫자 = 인원</span><span><b>주황 상자</b> = 등급컷(그 등급이 되는 최저 점수)</span></div></>;
}
const MOCK_CHART_CSS = `
.mk{display:grid;gap:12px;--mk-b1:var(--kdn-accent,#cf4a12);--mk-b2:color-mix(in srgb,var(--kdn-accent,#cf4a12) 55%,var(--kdn-surface,#fff));--mk-b3:color-mix(in srgb,var(--kdn-ink-soft,#5b6170) 30%,var(--kdn-surface,#fff));--mk-b4:color-mix(in srgb,var(--kdn-ink-soft,#5b6170) 14%,var(--kdn-surface,#fff))}
.mk>*{margin:0!important}
.mk button{font:inherit}
.mk-top{display:grid;gap:10px;padding:14px 16px 0;border:1px solid var(--kdn-line);border-radius:16px;background:var(--kdn-surface)}
.mk-top-row{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}
.mk-print{margin-left:6px!important}
.mk-xlsx{margin-left:auto;display:inline-flex;align-items:center;gap:5px;min-height:34px;padding:0 12px;border:1px solid var(--kdn-line);border-radius:10px;background:var(--kdn-surface);color:var(--kdn-ink);font-size:13px;font-weight:800;cursor:pointer}
.mk-title{display:flex;align-items:baseline;gap:10px;flex-wrap:wrap}.mk-title b{font-size:18px;font-weight:850;color:var(--kdn-ink)}.mk-title span{font-size:13px;color:var(--kdn-muted)}
.mk-seg{display:inline-flex;gap:2px;padding:3px;border-radius:11px;background:var(--kdn-surface-2);border:1px solid var(--kdn-line);max-width:100%;overflow-x:auto;scrollbar-width:none}
.mk-seg button{flex:none;min-height:32px;padding:0 12px;border:0;border-radius:8px;background:transparent;color:var(--kdn-ink-soft);font-size:13.5px;font-weight:700;cursor:pointer}
.mk-seg button[aria-pressed="true"]{background:var(--kdn-surface);color:var(--kdn-ink);font-weight:850;box-shadow:0 1px 3px rgba(15,23,42,.12)}
.mk-rounds{display:flex;gap:6px;overflow-x:auto;scrollbar-width:thin;padding-bottom:2px}
.mk-rounds button{flex:none;min-height:32px;padding:0 12px;border-radius:999px;border:1px solid var(--kdn-line);background:var(--kdn-surface);color:var(--kdn-ink-soft);font-size:13px;font-weight:700;cursor:pointer}
.mk-rounds button[aria-pressed="true"]{background:var(--kdn-accent);border-color:var(--kdn-accent);color:var(--kdn-accent-ink,#fff)}
.mk-tabbar{display:flex;align-items:flex-end;justify-content:space-between;gap:10px;flex-wrap:wrap;border-top:1px solid var(--kdn-line);margin:0 -16px;padding:0 16px}
.mk-tabs{display:flex;gap:4px;overflow-x:auto;scrollbar-width:none}
.mk-tabs button{flex:none;position:relative;min-height:44px;padding:0 14px;border:0;background:transparent;color:var(--kdn-muted);font-size:14.5px;font-weight:750;cursor:pointer}
.mk-tabs button[aria-selected="true"]{color:var(--kdn-accent-text,var(--kdn-accent));font-weight:850}
.mk-tabs button[aria-selected="true"]::after{content:"";position:absolute;left:10px;right:10px;bottom:0;height:3px;border-radius:3px 3px 0 0;background:var(--kdn-accent)}
.mk-stats{display:flex;gap:14px;align-items:center;min-height:44px;font-size:12.5px;color:var(--kdn-muted);flex-wrap:wrap}
.mk-stats b{margin-left:3px;font-size:14px;font-weight:850;color:var(--kdn-ink);font-variant-numeric:tabular-nums}.mk-stats .warn b{color:#c2410c}
.mk-card{min-width:0;padding:14px 16px;border:1px solid var(--kdn-line);border-radius:16px;background:var(--kdn-surface)}
.mk-card-head{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-bottom:10px}
.mk-card-head>div:first-child{display:flex;align-items:baseline;gap:8px;flex-wrap:wrap}.mk-card-head b{font-size:15px;font-weight:850;color:var(--kdn-ink)}.mk-card-head span{font-size:12px;color:var(--kdn-muted)}
.mk-picks{display:flex;gap:6px;align-items:center;flex-wrap:wrap}
.mk-pick{display:inline-flex;align-items:center;gap:0;height:34px;border:1px solid var(--kdn-line);border-radius:10px;background:var(--kdn-surface);overflow:hidden}
.mk-pick span{padding:0 4px 0 10px;font-size:12px;font-weight:700;color:var(--kdn-muted);white-space:nowrap}
.mk-pick select{height:100%;border:0!important;background:transparent!important;box-shadow:none!important;padding:0 26px 0 2px;font-size:13.5px;font-weight:750;color:var(--kdn-ink);min-height:0!important;cursor:pointer}
.mk-reset{height:34px;padding:0 10px;border:0;border-radius:10px;background:transparent;color:var(--kdn-accent-text,var(--kdn-accent));font-size:12.5px;font-weight:800;cursor:pointer}
.mk-link{display:inline-flex;align-items:center;gap:3px;border:0;background:transparent;color:var(--kdn-accent-text,var(--kdn-accent));font-size:12.5px;font-weight:800;cursor:pointer}
.mk-sum{display:grid;grid-template-columns:minmax(0,1.5fr) minmax(0,1fr);gap:12px;align-items:start}
.mk-legend{display:flex;gap:10px;font-size:12px;color:var(--kdn-muted);flex-wrap:wrap}.mk-legend span{display:inline-flex;align-items:center;gap:4px}.mk-legend i{width:10px;height:10px;border-radius:3px}
.mk i.b1,.mk-bars .b1 .bar i{background:var(--mk-b1)}.mk i.b2,.mk-bars .b2 .bar i{background:var(--mk-b2)}.mk i.b3,.mk-bars .b3 .bar i{background:var(--mk-b3)}.mk i.b4,.mk-bars .b4 .bar i{background:var(--mk-b4)}
.mk-ov{display:grid;gap:4px}
.mk-ov-row{display:grid;grid-template-columns:72px minmax(0,1fr) 54px;align-items:center;gap:10px;width:100%;padding:5px 6px;border:0;border-radius:9px;background:transparent;color:inherit;cursor:pointer;text-align:left}
.mk-ov-row:hover{background:var(--kdn-surface-2)}
.mk-ov-row .name{font-size:14px;font-weight:800;color:var(--kdn-ink)}
.mk-ov-row .bar{display:flex;height:24px;border-radius:7px;overflow:hidden;background:var(--kdn-surface-2)}
.mk-ov-row .bar i{display:grid;place-items:center;font-style:normal;font-size:11.5px;font-weight:800;color:var(--kdn-ink);min-width:0;overflow:hidden;border-right:2px solid var(--kdn-surface)}
.mk-ov-row .bar i.b1{color:var(--kdn-accent-ink,#fff)}
.mk-ov-row .top{font-size:12px;color:var(--kdn-muted);text-align:right}.mk-ov-row .top b{font-size:14px;color:var(--kdn-accent-text,var(--kdn-accent))}
.mk-minibars{display:grid;gap:6px}
.mk-minibar{display:grid;grid-template-columns:38px minmax(0,1fr) 50px 64px;align-items:center;gap:8px;font-size:13px}
.mk-minibar strong{font-weight:800;color:var(--kdn-ink)}.mk-minibar b{text-align:right;font-weight:850;font-variant-numeric:tabular-nums;color:var(--kdn-ink)}
.mk-minibar .track{height:14px;border-radius:7px;background:var(--kdn-surface-2);overflow:hidden}.mk-minibar .track i{display:block;height:100%;border-radius:7px;background:var(--mk-b1)}
.mk-minibar small{font-size:11.5px;color:var(--kdn-muted)}.mk .warn{color:#c2410c!important;font-weight:800}
.mk-scroll{max-height:max(380px,calc(100vh - 330px));overflow:auto;border:1px solid var(--kdn-line);border-radius:12px}
.mk-scroll.is-short{max-height:max(340px,calc(100vh - 390px))}
.mk-table{width:100%;border-collapse:separate;border-spacing:0;font-size:13px}
.mk-table th{position:sticky;top:0;z-index:1;padding:9px 8px;background:var(--kdn-surface-2);color:var(--kdn-muted);font-size:12px;font-weight:800;white-space:nowrap;text-align:center;border-bottom:1px solid var(--kdn-line)}
.mk-table td{padding:7px 8px;text-align:center;border-bottom:1px solid var(--kdn-line);white-space:nowrap;font-variant-numeric:tabular-nums;color:var(--kdn-ink)}
.mk-table .l{text-align:left}.mk-table .name{font-weight:750;max-width:110px;overflow:hidden;text-overflow:ellipsis}.mk-table .muted{color:var(--kdn-muted)}.mk-table .total{font-weight:850}.mk-table .strong{font-weight:850}
.mk-table tr.is-absent td{color:var(--kdn-muted)}
.mk-table tr.is-top .mk-rank{background:var(--kdn-accent);color:var(--kdn-accent-ink,#fff)}
.mk-rank{display:inline-grid;place-items:center;min-width:28px;height:22px;padding:0 4px;border-radius:6px;font-weight:850}
.mk-absent{display:inline-block;padding:2px 8px;border-radius:999px;background:color-mix(in srgb,#c2410c 12%,transparent);color:#c2410c;font-size:11.5px;font-weight:800}
.mk-cell{display:inline-flex;align-items:center;gap:5px}
.mk-subjectbar{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;min-width:0}.mk-subjectbar .mk-seg{min-width:0}
.mk-split{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.25fr);gap:12px;align-items:start}
.mk-kv{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-bottom:12px}
.mk-kv span{display:grid;gap:2px;padding:9px 11px;border-radius:11px;background:var(--kdn-surface-2);font-size:12px;color:var(--kdn-muted)}.mk-kv b{font-size:17px;font-weight:850;color:var(--kdn-ink)}
.mk-bars{display:grid;grid-template-columns:repeat(9,minmax(26px,1fr));gap:6px;align-items:end}
.mk-bars .col{display:grid;justify-items:center;gap:3px}
.mk-bars .val{font-size:13.5px;font-weight:850;color:var(--kdn-ink)}
.mk-bars .bar{display:flex;align-items:flex-end;width:100%;max-width:40px;height:120px;border-radius:8px;background:var(--kdn-surface-2);overflow:hidden}
.mk-bars .bar i{display:block;width:100%;border-radius:8px 8px 0 0}
.mk-bars .lab{font-size:12.5px;font-weight:800;color:var(--kdn-ink-soft)}.mk-bars .cut{display:inline-grid;place-items:center;min-width:34px;padding:3px 6px;border-radius:7px;background:color-mix(in srgb,var(--kdn-accent,#ea580c) 13%,transparent);border:1px solid color-mix(in srgb,var(--kdn-accent,#ea580c) 35%,transparent);color:var(--kdn-accent-text,#c2410c);font-size:13px;font-weight:850;font-variant-numeric:tabular-nums}.mk-bars .cut.none{background:transparent;border-color:transparent;color:var(--kdn-muted)}
.mk-bars-legend{display:flex;gap:12px;flex-wrap:wrap;margin:8px 2px 0;font-size:12px;color:var(--kdn-muted)}.mk-bars-legend b{color:var(--kdn-accent-text,#c2410c)}
.mk-classes th.bar,.mk-classes td.bar{min-width:200px;width:30%}
.mk-inbar{display:grid;grid-template-columns:minmax(0,1fr) 52px;align-items:center;gap:8px}
.mk-inbar>span{display:block;height:20px;border-radius:6px;background:var(--kdn-surface-2);overflow:hidden}
.mk-inbar>span>i{display:block;height:100%;border-radius:6px;background:color-mix(in srgb,var(--kdn-accent,#cf4a12) 70%,var(--kdn-surface,#fff))}
.mk-inbar b{text-align:right;font-size:13px;font-weight:850;color:var(--kdn-ink)}
.mk-table tbody tr:hover td{background:var(--kdn-accent-soft)}
.mk-table{min-width:640px}.mk-classes{min-width:860px}
.mk-table td.kdn-mock-heat{background-image:linear-gradient(rgba(34,197,94,calc(var(--t,0) * .2)),rgba(34,197,94,calc(var(--t,0) * .2)))}
.mk-table td.kdn-mock-heat.is-max{color:#15803d;font-weight:850}.mk-table td.kdn-mock-heat.is-min{color:#b91c1c;font-weight:850}
[data-kd-ui="dark"] .mk-table td.kdn-mock-heat.is-max{color:#86efac}[data-kd-ui="dark"] .mk-table td.kdn-mock-heat.is-min{color:#fca5a5}
/* 모의고사 등급 칸도 성적 산출 9등급 색(1=빨강 … 9=파랑)을 옅게 */
.mk-gc.g1{background:color-mix(in srgb,var(--n1) 22%,transparent)}.mk-gc.g2{background:color-mix(in srgb,var(--n2) 16%,transparent)}.mk-gc.g3{background:color-mix(in srgb,var(--n3) 16%,transparent)}.mk-gc.g4{background:color-mix(in srgb,var(--n4) 16%,transparent)}.mk-gc.g5{background:color-mix(in srgb,var(--n5) 16%,transparent)}.mk-gc.g6{background:color-mix(in srgb,var(--n6) 16%,transparent)}.mk-gc.g7{background:color-mix(in srgb,var(--n7) 16%,transparent)}.mk-gc.g8{background:color-mix(in srgb,var(--n8) 16%,transparent)}.mk-gc.g9{background:color-mix(in srgb,var(--n9) 22%,transparent)}
.mk-table td.mk-gc b{font-size:14px;font-weight:850;color:var(--kdn-ink)}
.mk-students td.mk-gc,.mk-students td:empty{min-width:58px}
.mk-students td.mk-gc b{display:inline-grid;place-items:center;min-width:20px;height:20px;border-radius:5px;background:color-mix(in srgb,var(--kdn-surface) 70%,transparent);font-size:12.5px}.mk-students td.mk-gc small{margin-left:7px;font-size:14px;color:var(--kdn-ink);font-weight:700;font-variant-numeric:tabular-nums}
.mk-table tr.is-click{cursor:pointer}
.mk-legend9{display:flex;align-items:center;gap:4px;flex-wrap:wrap;margin:-2px 0 10px;font-size:12px;color:var(--kdn-muted)}
.mk-legend9 i{display:inline-grid;place-items:center;width:24px;height:20px;border-radius:5px;font-style:normal;font-size:11.5px;font-weight:850;color:var(--kdn-ink);border:1px solid var(--kdn-line)}
.mk-legend9 span{margin-right:2px;font-weight:700}.mk-legend9 small{margin-left:8px;font-size:12px}
.mk-search{display:inline-flex;align-items:center;gap:6px;height:34px;padding:0 8px 0 10px;border:1px solid var(--kdn-line);border-radius:10px;background:var(--kdn-surface);color:var(--kdn-muted)}
.mk-search input{width:130px;border:0!important;outline:0;background:transparent!important;box-shadow:none!important;padding:0!important;min-height:0!important;font-size:13.5px;color:var(--kdn-ink)}
.mk-search button{border:0;background:transparent;color:var(--kdn-muted);font-size:16px;line-height:1;cursor:pointer}
.mk-gradetable td,.mk-gradetable th{min-width:52px}
.mk-scroll.is-auto{max-height:none}
.mk-note{margin:8px 2px 0;font-size:12px;color:var(--kdn-muted)}
.mk-bars .c1 .bar i{background:#16a34a}.mk-bars .c2 .bar i{background:#4ade80}.mk-bars .c3 .bar i{background:#0ea5e9}.mk-bars .c4 .bar i{background:#7dd3fc}
.mk-bars .c5 .bar i{background:#cbd5e1}.mk-bars .c6 .bar i{background:#fcd34d}.mk-bars .c7 .bar i{background:#f59e0b}.mk-bars .c8 .bar i{background:#f87171}.mk-bars .c9 .bar i{background:#dc2626}
.mk-g{display:inline-grid;place-items:center;min-width:24px;height:22px;border-radius:6px;font-size:12px;font-weight:850;color:var(--kdn-ink)}
.mk-modal-back{position:fixed;inset:0;z-index:95;display:grid;place-items:center;padding:16px;background:rgba(15,20,30,.45)}
.mk-modal{width:min(980px,100%);max-height:calc(100vh - 32px);overflow:auto;padding:18px;border-radius:18px;background:var(--kdn-surface);color:var(--kdn-ink);box-shadow:0 20px 50px rgba(0,0,0,.25)}
.mk-empty{margin:0;font-size:13px;color:var(--kdn-muted)}
@media (max-width:900px){.mk-sum,.mk-split{grid-template-columns:minmax(0,1fr)}}
@media (max-width:640px){.mk-bars{gap:3px}.mk-bars .lab small.u{display:none}.mk-bars .val{font-size:12.5px}.mk-bars .cut{min-width:0;width:100%;padding:3px 0;font-size:11.5px}.mk-tabs button{padding:0 9px;font-size:14px}.mk-tabs button[aria-selected="true"]::after{left:6px;right:6px}}
@media (max-width:640px){.mk-top{padding:12px 12px 0}.mk-tabbar{margin:0 -12px;padding:0 12px}.mk-stats{min-height:0;padding-bottom:8px;gap:10px}.mk-card{padding:12px}.mk-ov-row{grid-template-columns:58px minmax(0,1fr) 40px;gap:8px}.mk-bars .bar{height:90px}.mk-minibar{grid-template-columns:34px minmax(0,1fr) 46px}.mk-minibar small{display:none}.mk-picks{width:100%}.mk-pick{flex:1 1 30%;min-width:0}.mk-pick select{flex:1;min-width:0;padding-right:18px}}
`;

const analysisCard = { background: "#fff", border: "1px solid #e2ded3", borderRadius: 12, padding: 14, display: "flex", alignItems: "center", gap: 10, color: "#3d5c3a" };


function prepareStudentSheet(source, options, paper) {
  const clone = source.cloneNode(true);
  clone.classList.add("student-grade-print-sheet-clone");
  clone.removeAttribute("aria-hidden");
  const normalized = {
    category: options.category !== false,
    trend: options.trend !== false,
    mockChart: options.mockChart !== false,
    mock: options.mock !== false,
  };
  if (!clone.querySelector(".semester-card")) {
    normalized.category = normalized.trend = false;
    clone.querySelectorAll(".report-summary>div:not([data-mock-summary]),.report-lower-title span").forEach(item=>item.remove());
    clone.querySelector(".report-summary").style.gridTemplateColumns = "repeat(3,minmax(0,1fr))";
    clone.querySelector(".report-title").textContent = "모의고사 성적";
    clone.querySelector(".report-section-title")?.remove();
    clone.querySelector(".report-meta .rp-grade-info")?.remove();
  }
  clone.dataset.printCategory = String(normalized.category);
  clone.dataset.printTrend = String(normalized.trend);
  clone.dataset.printMockChart = String(normalized.mockChart);
  clone.dataset.printMock = String(normalized.mock);
  const includeMock = normalized.mock || normalized.mockChart;
  if (!normalized.mock) clone.querySelector(".mock-table")?.remove();
  if (!normalized.mockChart) clone.querySelector(".mock-trend-card")?.remove();
  if (!includeMock) {
    clone.querySelectorAll("[data-mock-summary]").forEach(item => item.remove());
    clone.querySelector(".report-summary").style.gridTemplateColumns = "repeat(2,minmax(0,1fr))";
    clone.querySelector(".report-title").textContent = "학기별 내신 성적";
  }
  const sections = [normalized.category && "교과별 평균", normalized.trend && "성적 추이", includeMock && "모의고사"].filter(Boolean);
  clone.querySelector(".report-lower-title").firstChild.textContent = sections.join(" · ") + " ";
  clone.dataset.paper = paper;
  clone.dataset.lowerCount = String([normalized.category, normalized.trend, normalized.mockChart, normalized.mock].filter(Boolean).length);
  const mockRows = clone.querySelectorAll(".mock-table tbody tr").length || 1;
  clone.style.setProperty("--mock-row-count", String(mockRows));
  return clone;
}

function printStudentGradeReport(container, options) {
  const sources = container?.querySelectorAll(".student-grade-print-sheet");
  if (!sources?.length || document.body.classList.contains("print-student-grade-report")) return;
  const paper = options.paper === "B4" ? "B4" : "A4";
  const sheets = Array.from(sources, source => prepareStudentSheet(source, options, paper));
  const pageStyle = document.createElement("style");
  pageStyle.id = "student-grade-dynamic-page";
  pageStyle.textContent = STUDENT_GRADE_PRINT_PAPER_CSS + `
    @page {size:${paper} landscape;margin:${paper === "B4" ? "5mm" : "3.5mm"}}
    @media screen {body>.student-grade-print-sheet-clone{display:none!important}}
    @media print {
      body.print-student-grade-report>.student-grade-print-sheet-clone + .student-grade-print-sheet-clone {
        page-break-before:always;break-before:page;
      }
    }`;
  document.body.classList.add("print-student-grade-report");
  document.body.classList.toggle("print-grade-paper-b4", paper === "B4");
  document.body.append(pageStyle, ...sheets);
  let timer;
  const cleanup = () => {
    window.clearTimeout(timer);
    window.removeEventListener("afterprint",cleanup);
    window.removeEventListener("pagehide",cleanup);
    document.body.classList.remove("print-student-grade-report", "print-grade-paper-b4");
    pageStyle.remove();
    sheets.forEach(sheet => sheet.remove());
  };
  window.addEventListener("afterprint",cleanup,{once:true});
  window.addEventListener("pagehide",cleanup,{once:true});
  timer = window.setTimeout(cleanup, 60000);
  window.requestAnimationFrame(async () => {
    try {
      await document.fonts?.ready;
      if (pageStyle.isConnected) window.print();
    } catch {
      cleanup();
      window.alert("인쇄 창을 열 수 없습니다. 다시 시도해 주세요.");
    }
  });
}

const STUDENT_GRADE_PRINT_CSS = `
.student-grade-print-sheet,.student-grade-print-sheet-clone{display:none}
.grade-print-option-overlay{position:fixed;inset:0;z-index:1400;display:grid;place-items:center;padding:20px;background:rgba(25,35,48,.42);backdrop-filter:blur(3px)}
.grade-print-option-modal{width:min(520px,100%);border:1px solid #d5dfea;border-radius:17px;background:#fff;box-shadow:0 22px 60px rgba(25,39,58,.22);overflow:hidden;font-family:"KDRound","Pretendard","Noto Sans KR","Malgun Gothic",sans-serif}
.grade-print-option-head{display:flex;align-items:flex-start;justify-content:space-between;gap:14px;padding:17px 18px 13px;border-bottom:1px solid #e2e8ef}.grade-print-option-head b{display:block;font-size:15px;color:#263d59}.grade-print-option-head span{display:block;margin-top:4px;color:#748398;font-size:10.5px;line-height:1.45}.grade-print-option-head button{display:grid;place-items:center;width:31px;height:31px;border:1px solid #d6e0ea;border-radius:9px;background:#fff;color:#61748a;cursor:pointer}
.grade-print-option-body{display:grid;gap:9px;padding:14px 18px;max-height:min(68vh,610px);overflow:auto}.grade-print-option-body label{display:grid;grid-template-columns:auto minmax(0,1fr);gap:9px;align-items:start;padding:10px 11px;border:1px solid #dce4ec;border-radius:11px;background:#fafbfd;cursor:pointer}.grade-print-option-body label input{margin-top:2px}.grade-print-option-body label b{display:block;font-size:11.5px;color:#344d69}.grade-print-option-body label span{display:block;margin-top:3px;font-size:9.8px;line-height:1.45;color:#7b8999}.grade-print-conversion-box{display:grid;gap:10px;padding:12px;border:1px solid #d5dfec;border-radius:12px;background:linear-gradient(135deg,#f6f9fd,#fbf8ff)}
.grade-print-conversion-box>div:first-child>b{display:block;font-size:12px;color:#294462}.grade-print-conversion-box>div:first-child>span{display:block;margin-top:4px;font-size:9.8px;line-height:1.45;color:#748397}
.grade-print-conversion-options{display:grid;grid-template-columns:1fr 1fr;gap:8px}.grade-print-conversion-options button{display:grid;gap:3px;text-align:left;padding:10px 11px;border:1px solid #d5dfeb;border-radius:10px;background:#fff;color:#52657d;cursor:pointer}.grade-print-conversion-options button b{font-size:11px}.grade-print-conversion-options button small{font-size:9px;color:#7d8999}.grade-print-conversion-options button.is-active{border-color:#3568a3;background:#edf4fc;color:#28588e;box-shadow:0 0 0 2px rgba(53,104,163,.10)}.grade-print-conversion-options button.is-active.beta{border-color:#735b9b;background:#f4effb;color:#604588;box-shadow:0 0 0 2px rgba(115,91,155,.10)}
.grade-print-beta-row{display:grid;grid-template-columns:minmax(145px,.55fr) minmax(0,1fr);gap:9px;align-items:end}.grade-print-beta-row label{display:grid!important;grid-template-columns:1fr!important;gap:5px!important;padding:0!important;border:0!important;background:transparent!important}.grade-print-beta-row label>span{font-size:9.5px!important;font-weight:900;color:#61738a}.grade-print-beta-row select{width:100%;height:36px;border:1px solid #cbd7e5;border-radius:9px;background:#fff;padding:0 9px;font:inherit;font-size:10.5px;font-weight:850;color:#344a64}.grade-print-beta-row>small{display:block;padding:8px 9px;border-radius:9px;background:#fff;color:#6d7b8e;font-size:9.3px;line-height:1.4}.grade-print-beta-row>small.warning{background:#fff7e8;color:#806020}
.grade-print-paper-row{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:12px;align-items:center;padding:10px 11px;border:1px solid #dce4ec;border-radius:11px;background:#fafbfd}.grade-print-paper-row>span>b{display:block;font-size:11.5px;color:#344d69}.grade-print-paper-row>span>small{display:block;margin-top:3px;font-size:9.5px;line-height:1.4;color:#7b8999}.grade-print-paper-row>div{display:flex;gap:5px}.grade-print-paper-row button{min-width:48px;border:1px solid #d1dce8;border-radius:8px;padding:7px 9px;background:#fff;color:#64758a;font-size:10.5px;font-weight:900;cursor:pointer}.grade-print-paper-row button.is-active{background:#315f95;border-color:#315f95;color:#fff}
.grade-print-option-actions{display:flex;justify-content:space-between;gap:9px;padding:13px 18px 17px;border-top:1px solid #edf1f5}.grade-print-option-actions>div{display:flex;gap:7px}.grade-print-option-actions button{display:inline-flex;align-items:center;justify-content:center;gap:6px;border:1px solid #cdd9e6;border-radius:9px;padding:8px 11px;background:#fff;color:#526980;font-size:11px;font-weight:900;cursor:pointer}.grade-print-option-actions button.primary{background:#3568a3;color:#fff;border-color:#3568a3}
@media(max-width:640px){.grade-print-conversion-options,.grade-print-beta-row{grid-template-columns:1fr}.grade-print-option-actions{align-items:stretch;flex-direction:column}.grade-print-option-actions>div{display:grid;grid-template-columns:1fr 1fr}}
`;
// 인쇄 양식 자체의 색: 다크 모드에서도 흰 종이에 맞는 원래 색으로 인쇄되도록 변환하지 않고 그립니다(rawColors).
const STUDENT_GRADE_PRINT_PAPER_CSS = `
@media print {
  @page {size:A4 landscape;margin:3.5mm}
  html,body {width:100%!important;height:auto!important;margin:0!important;padding:0!important;background:#fff!important}
  body.print-student-grade-report #root {display:none!important}
  html:root body.print-student-grade-report>.student-grade-print-sheet-clone {
    --ink:#233746;--muted:#4d6573;--line:#bdcdd2;--rule:#879fa8;--frame:#758e98;--head:#eef5f6;
    --accent:#09685f;--text:7.4pt;--term:var(--text);--mock:var(--text);--sub:6.9pt;
    --head-size:8.3pt;--pad:.54mm;--gap:3mm;--radius:1.3mm;--edge:.75pt;--inner:calc(var(--radius) - var(--edge));
    display:flex!important;flex-direction:column;position:relative!important;width:100%!important;
    min-height:199mm;margin:0!important;padding:2mm 3.5mm 0!important;box-sizing:border-box;
    color-scheme:light;background:#fff;color:var(--ink);
    font:450 var(--text)/1.24 "Pretendard","Malgun Gothic","Apple SD Gothic Neo",sans-serif!important;
    font-variant-numeric:tabular-nums!important;letter-spacing:0;
    -webkit-print-color-adjust:exact!important;print-color-adjust:exact!important;
    &, & * {visibility:visible!important;box-sizing:border-box}
    & * {font-family:inherit!important}
    &>* {flex:none}
    &[data-paper="B4"] {min-height:236mm;padding:2.5mm 4mm 0!important;--text:8.6pt;--sub:8pt;--head-size:9.5pt;--pad:.69mm}
    & .report-header {
      display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:end;gap:3mm;line-height:1.24;
      padding:0 0 1.5mm;border-bottom:.75pt solid #2c5261;
    }
    & .report-kicker {font-size:var(--sub);font-weight:650;letter-spacing:.025em;color:var(--accent)}
    & .report-title {margin:.6mm 0 .75mm;font-size:1.88em;font-weight:740;letter-spacing:-.025em}
    & .report-student {font-size:1.12em;font-weight:550}
    & .rp-excluded {margin-left:2mm;border-left:1px solid var(--rule);padding-left:2mm;font-weight:650;color:var(--accent)}
    &[data-semester-count="6"] .semester-head {flex-direction:column;align-items:flex-start;gap:.35mm}
    & .report-meta {text-align:right;font-size:var(--sub);line-height:1.48;color:var(--muted)}
    & .report-summary {
      display:grid;grid-template-columns:.85fr 1.05fr repeat(3,1.15fr);
      margin-top:1.65mm;gap:1.7mm;
    }
    & .report-summary>div {
      display:flex;align-items:center;justify-content:space-between;gap:2mm;
      padding:1.2mm 2.8mm;background:#f0f8f6;border-radius:var(--radius);
      border:var(--edge) solid #88afa8;
    }
    & .report-summary>div:not([data-mock-summary]) {display:block}
    & .report-summary>div[data-mock-summary] {background:#f5f8fb;border-color:#99afbf}
    & .report-summary small {display:block;color:#3d5664;font-size:var(--sub);font-weight:560}
    & .report-summary b {display:block;font-size:1.62em;font-weight:710;line-height:1.08;color:var(--accent);margin-top:.65mm}
    & [data-mock-summary] b {color:#235073}
    & [data-mock-summary]>span {display:grid;grid-template-columns:auto 1fr;column-gap:1.4mm;align-items:baseline}
    & [data-mock-summary] small:first-child {grid-column:1/-1}
    & [data-mock-summary] small:last-child {font-size:.88em;white-space:nowrap}
    & .report-section-title {display:flex;align-items:center;justify-content:space-between;gap:3mm;margin:2.9mm 0 1.45mm;font-size:1.24em;font-weight:710;break-after:avoid}
    & .report-section-title span {font-size:var(--sub);font-weight:450;color:var(--muted)}
    & .semester-grid {display:grid;grid-auto-flow:column;grid-auto-columns:minmax(0,1fr);align-items:stretch;gap:var(--gap)}
    /* 셀 배경이나 병합된 테두리가 외곽선을 부분적으로 가리지 않게 한 겹으로 그린다. */
    & :is(.semester-card,.report-lower-grid>*) {
      position:relative;min-width:0;break-inside:avoid;padding:var(--edge);border-radius:var(--radius);
    }
    & :is(.semester-card,.report-lower-grid>*)::after {
      content:"";position:absolute;inset:0;z-index:1;pointer-events:none;
      border:var(--edge) solid var(--frame);border-radius:inherit;
    }
    & :is(.semester-head,.report-category-head,.report-trend-head) {
      display:flex;justify-content:space-between;align-items:center;gap:.7mm;padding:1.35mm 2mm;background:var(--head);
      border-radius:var(--inner) var(--inner) 0 0;border-bottom:var(--edge) solid #a1b6be;
      font-size:var(--head-size);font-weight:675;color:var(--ink);
    }
    & :is(.semester-head,.report-trend-head) b {font-weight:680;white-space:nowrap}
    & :is(.semester-head,.report-trend-head) span {text-align:right;font-size:var(--sub);font-weight:470;color:var(--muted)}
    & table {width:100%;border-collapse:collapse;table-layout:fixed;font-size:inherit;background:transparent}
    & table :is(th,td) {
      text-align:center;vertical-align:middle;white-space:nowrap;line-height:1.23;letter-spacing:-.01em;
      border:0!important;border-bottom:.5pt solid var(--line)!important;
      padding:var(--pad) .2mm;font-size:inherit!important;font-weight:440;
      color:var(--ink)!important;background:transparent!important;
    }
    & table thead th {font-weight:610!important;color:var(--muted)!important;border-bottom-color:var(--rule)!important}
    & table tbody tr:nth-child(even) td {background:#fafcfd!important}
    & table tbody tr:last-child td {border-bottom:0!important}
    & table tbody tr:last-child td:first-child {border-bottom-left-radius:var(--inner)}
    & table tbody tr:last-child td:last-child {border-bottom-right-radius:var(--inner)}
    /* 얇은 칸 구분과 주요 열 경계를 구별해 흑백 인쇄에서도 값을 짚어 읽을 수 있게 한다. */
    & table tr>*+* {border-left:.5pt solid var(--line)!important}
    & .semester-card tr>:is(:nth-child(2),:nth-child(5),:last-child),
    & .report-category-card .category-average,
    & .mock-table :is(tbody tr,thead tr:first-child)>:nth-child(2) {border-left-color:var(--rule)!important}
    /* 회차는 두 줄 병합이므로 두 번째 머리행의 첫 과목에도 왼쪽 선이 필요하다. */
    & .mock-table thead tr:nth-child(2)>th:first-child {border-left:var(--edge) solid var(--rule)!important}
    & .report-category-card .category-average+* {border-left:1.5pt solid #5c7480!important}
    & .report-category-card [data-new-year] {border-left-color:#839ca5!important}
    & tr[data-new-year]>* {border-top:var(--edge) solid #8198a2!important}
    & .semester-card {font-size:var(--term);display:grid;grid-template-rows:auto minmax(min-content,1fr)}
    & .semester-head {font-size:1.1em}
    & .semester-head span {font-size:.94em}
    & .semester-card td.subject {text-align:left;font-weight:510;white-space:normal;word-break:keep-all;overflow-wrap:anywhere;text-wrap:balance;padding-inline:1.5mm .4mm}
    & .semester-card td:last-child {white-space:normal;overflow-wrap:anywhere;font-size:.97em!important;color:var(--muted)!important}
    & .semester-card th {font-size:.94em!important}
    & .semester-card td:nth-child(5) b {font-weight:700;color:#15455e}
    & .semester-card col:nth-child(1) {width:31%!important}
    & .semester-card col:nth-child(6) {width:25%!important}
    &[data-semester-count="4"] {--term:calc(var(--text)*.96)}
    &[data-semester-count="5"] {--term:calc(var(--text)*.89);--gap:2mm}
    &[data-semester-count="6"] {--term:calc(var(--text)*.84);--gap:1.5mm}

    &:is([data-semester-count="5"],[data-semester-count="6"]) .semester-head {padding:1mm;flex-wrap:wrap}
    &:is([data-semester-count="5"],[data-semester-count="6"]) .semester-card th {font-size:.91em!important}
    &:is([data-semester-count="5"],[data-semester-count="6"]) .semester-card {
      & td:last-child {letter-spacing:-.025em;word-spacing:-.15em;padding-inline:.09mm}
      & td.subject {padding-inline:.32mm;word-break:normal}
    }
    &[data-semester-count="5"] .semester-card {
      & col:nth-child(1) {width:30%!important}
      & col:nth-child(6) {width:26%!important}
    }
    &[data-semester-count="6"] .semester-card {
      & col:nth-child(1) {width:27%!important}
      & col:nth-child(3) {width:14%!important}
      & col:nth-child(5) {width:9%!important}
      & col:nth-child(6) {width:29%!important}
      & td, & th {padding-inline:.09mm}
    }
    /* 한 학기에 과목이 많아도 표를 자르지 않고 행 여백부터 줄인다. */
    &:has(.semester-card tr:nth-child(12)) {--pad:.31mm}
    &:has(.semester-card tr:nth-child(15)) {
      --pad:.12mm;
      & .semester-card :is(th,td) {line-height:1.09}
    }
    & .report-lower-grid {
      flex:1 0 auto;display:grid;gap:2.45mm var(--gap);grid-template-columns:repeat(2,minmax(0,1fr));
      align-items:stretch;align-content:stretch;
    }
    & .report-lower-grid>* {display:grid;grid-template-rows:auto minmax(min-content,1fr);min-width:0}
    &[data-lower-count="0"] :is(.report-lower-grid,.report-lower-title),
    &[data-print-category="false"] .report-category-card, &[data-print-trend="false"] .report-trend-card,
    &[data-print-mock-chart="false"] .mock-trend-card, &[data-print-mock="false"] .mock-table {display:none!important}
    /* 표를 빼면 남은 항목과 과목 행에 여백을 나눠 준다. */
    &:not([data-lower-count="4"]) .semester-grid {
      flex:1 0 auto;align-items:stretch;
    }
    &[data-lower-count="1"] .report-lower-grid {grid-template-columns:minmax(0,1fr)}
    &[data-lower-count="3"] .report-lower-grid {grid-template-columns:repeat(3,minmax(0,1fr))}
    &[data-lower-count="3"][data-print-mock="true"] .report-lower-grid {
      grid-template-columns:minmax(0,1fr) minmax(0,1fr) minmax(0,1.24fr);
    }
    &[data-lower-count="3"][data-print-mock="true"][data-print-mock-chart="true"] .report-lower-grid {
      grid-template-columns:minmax(0,1fr) minmax(0,1.24fr) minmax(0,1fr);
    }
    &[data-lower-count="3"] .report-trend-head {flex-wrap:wrap}
    &[data-lower-count="3"] .report-trend-head span {text-align:left}
    &[data-lower-count="3"] .report-category-card table {font-size:calc(var(--text)*.94)}
    &[data-lower-count="3"] .report-category-card th {white-space:normal;word-break:keep-all}
    & .report-category-card .category-average {width:15%;font-weight:675;color:var(--accent)!important;background:#eef7f4!important}
    & .report-category-card td:first-child b {font-weight:580}
    & .report-trend-card .report-trend-head {background:#edf6f3}
    & .report-trend-card .report-trend-head {flex-wrap:wrap}
    & .rp-legend {display:flex;gap:2.2mm;align-items:center}
    & .rp-legend i {display:inline-flex;gap:.9mm;align-items:center;font-style:normal}
    & .rp-legend i::before {content:"";width:4.5mm;border-top:1.5pt solid var(--accent)}
    & .rp-legend .down::before {border-top:1.5pt dashed #ad4a30}
    & .rp-legend .flat::before {border-top:1.5pt dotted #647987}
    & .rp-chart {display:flex;flex-direction:column;min-height:21mm;padding:5.4mm 1.8mm 1.6mm}
    & .rp-line, & .rp-spark {position:relative}
    & .rp-line {flex:auto;margin:0 1mm}
    & .rp-spark {height:5.6mm;min-width:0;flex:1;max-width:49%}
    &[data-print-mock-chart="false"] .rp-spark {display:none}
    & :is(.rp-line,.rp-spark) svg {position:absolute;inset:0;display:block;overflow:visible!important}
    & .rp-gridline {stroke:#dae5e7;stroke-width:.55pt;stroke-dasharray:2 3}
    & .rp-segment {stroke:var(--accent);stroke-width:1.55pt;stroke-linecap:round}
    & .rp-segment.down {stroke:#ad4a30;stroke-dasharray:5 4}
    & .rp-segment.flat {stroke:#738792;stroke-dasharray:1 3}
    & .rp-node {fill:var(--accent);stroke:#fff;stroke-width:.95pt}
    & .rp-node.down {fill:#ad4a30}
    & .rp-node:not(.up):not(.down) {fill:#466176}
    & .rp-spark .rp-segment {stroke-width:1pt}
    & .rp-spark .rp-segment.down {stroke-dasharray:3 2}
    & .rp-spark .rp-node {stroke-width:.48pt}
    & .rp-label {
      position:absolute;transform:translate(-50%,calc(-100% - 1mm));
      line-height:1.12;color:var(--ink);font-size:1.06em;font-weight:680;
      background:#fff;padding:0 .5mm;
    }
    & .rp-terms {display:grid;grid-auto-flow:column;grid-auto-columns:1fr;margin:2.1mm 1mm 0}
    & .rp-terms>div {display:flex;align-items:center;justify-content:center;gap:1.25mm;white-space:nowrap;color:var(--muted)}
    & .rp-terms b {font-size:var(--sub);font-weight:580}
    & .rp-terms .up {color:var(--accent)}
    & .rp-terms .down {color:#a84329}
    &[data-lower-count="3"] .rp-terms>div {flex-direction:column;gap:0}
    & .pt-empty,& .empty-semester {display:grid;place-items:center;padding:2.5mm;color:var(--muted)}

    /* 화면 공통 .pm-table의 글씨·테두리 규칙을 인쇄 범위에서만 대체한다. */
    & :is(.mock-table table,.pm-table) {font-size:var(--mock)!important}
    & :is(.mock-table table,.pm-table) :is(th,td) {padding:.31mm .16mm;line-height:1.12}
    & .pm-table thead tr:first-child th:first-child {width:17%}
    & .pm-table :is(.grp,.grp-start),& .mock-table .sum-start,& .mock-table td:not(.sum-cell)+.sum-cell {
      border-left:1.5pt solid #5c7480!important;
    }
    & .pm-table th.grp,& .mock-table thead :is(.sum-start,.sum-next),& .mock-table td.sum-cell {
      background:#eef4f9!important;font-weight:675!important;color:#214865!important;
    }
    & .pm-table td.ok {font-size:.86em!important;color:var(--accent)!important;background:#edf7f3!important}
    & .mock-table :is(.sum-next,.sum-cell+.sum-cell) {border-left-color:var(--rule)!important}
    & :is(.pm-table,.mock-table) tr[data-latest]>td:first-child {font-weight:720;color:#174964!important}
    & :is(.pm-table,.mock-table) thead tr:first-child th[colspan] {border-bottom-color:var(--line)!important}
    & .mock-table td:is([data-grade="1"],[data-grade="2"]) {color:var(--accent)!important;font-weight:675}
    & .pm-table td.no {color:#546b78!important}
    &:has(.pm-table tbody tr:nth-child(11),.mock-table tbody tr:nth-child(11)) {--mock:calc(var(--text)*.94)}
    &:has(.pm-table tbody tr:nth-child(11),.mock-table tbody tr:nth-child(11)) :is(.mock-table table,.pm-table) :is(th,td) {padding-block:.14mm}
    &:has(.pm-table tbody tr:nth-child(13),.mock-table tbody tr:nth-child(13)) {
      --mock:calc(var(--text)*.92);
      & :is(.pm-table,.mock-table table) :is(th,td) {padding-block:.04mm;line-height:1.06}
      & .report-category-card :is(th,td) {padding-block:.15mm;line-height:1.1}
      & .rp-chart {min-height:17mm;padding-bottom:1mm}
      & .report-summary>div {padding-block:1mm}
      & .report-section-title {margin:1.8mm 0 .9mm}
    }
    &[data-lower-count="4"]:has(.semester-card tr:nth-child(11)):has(.pm-table tr:nth-child(8)) {
      --pad:.17mm;
      & .report-summary>div {padding-block:.4mm}
      & .report-summary b {font-size:1.26em;margin-top:.1mm}
      & .report-summary small {font-size:.91em}
      & .report-header {padding-bottom:1mm}
      & .report-title {margin-top:.22mm}
      & .report-section-title {margin:1.3mm 0 .65mm}
      & .report-summary {margin-top:1mm}
      & .semester-card :is(th,td) {line-height:1.12}
      & :is(.report-category-head,.report-trend-head) {padding-block:.75mm}
    }
    &[data-lower-count="4"]:has(.semester-card tr:nth-child(15)) {
      --pad:.08mm;--mock:calc(var(--text)*.88);
      & .semester-card :is(th,td) {line-height:1.06}
      & .report-lower-grid {row-gap:1mm}
      & .rp-chart {min-height:15mm}
    }
    &[data-lower-count="4"]:has(.semester-card tr:nth-child(17)) {
      & .report-kicker,& .report-title {display:inline-block;margin:0 1em .4mm 0;font-size:1.15em}
      & .report-meta {line-height:1.12}
      & .report-header {padding-bottom:.8mm}
      & .report-footer {padding-block:.35mm}
      & .report-section-title {margin-block:.75mm}
      & .semester-card :is(th,td) {padding-block:0;line-height:1.02}
    }
    & .report-footer {display:flex;justify-content:space-between;gap:5mm;margin-top:auto;padding-top:1.4mm;font-size:var(--sub);color:var(--muted)}
  }
}

`


// SVG 선과 점은 고정된 굵기로 인쇄한다. 수치와 학기명은 표와 같은 활자를 사용한다.
function ReportTrendLine({ points, label, compact = false }) {
  if (!points.length) return null;
  return rawColors(() => <div className={compact ? "rp-spark" : "rp-line"} role="img" aria-label={label}>
    <svg width="100%" height="100%" aria-hidden="true">
      {!compact && [0, 50, 100].map(y => <line key={y} className="rp-gridline" x1="0" x2="100%" y1={y+"%"} y2={y+"%"} />)}
      {points.map(({ x, y, direction }, i) => direction && <line key={i} className={"rp-segment "+direction}
        x1={points[i-1].x+"%"} y1={points[i-1].y+"%"} x2={x+"%"} y2={y+"%"} />)}
      {points.map(({ x, y, direction }, i) => y != null && <circle key={i} className={"rp-node "+direction}
        cx={x+"%"} cy={y+"%"} r={compact ? 1.9 : 3.8} />)}
    </svg>
    {!compact && points.map(({ x, y, value }, i) => value != null && <b key={i} className="rp-label"
      style={{left:x+"%",top:y+"%"}}>{value.toFixed(2)}</b>)}
  </div>);
}

function StudentGradePrintTrend({ semesterKeys, groups, gradeSystem }) {
  // 중간 미등록 학기를 건너뛰어 전후 성적을 직접 잇지 않는다.
  const start = SEMESTER_KEYS.indexOf(semesterKeys[0]);
  const end = SEMESTER_KEYS.indexOf(semesterKeys[semesterKeys.length - 1]);
  const keys = start < 0 ? [] : SEMESTER_KEYS.slice(start, end + 1);
  const overall = groups?.["전과목"];
  const points = reportTrendPoints(keys.map((key, i) => {
    if (!semesterKeys.includes(key)) return null;
    return overall?.perSemester9?.[start+i] ?? (gradeSystem === 9 ? overall?.perSemester5?.[start+i] : null);
  }));
  return rawColors(() => <article className="report-trend-card">
    <div className="report-trend-head">
      <b>학기별 내신 평균 · {gradeSystem === 5 ? "9등급 환산" : "9등급제"}</b>
      <span className="rp-legend"><i>상승</i><i className="down">하락</i><i className="flat">유지</i></span>
    </div>
    {points.length ? <div className="rp-chart">
      <ReportTrendLine points={points} label={points.map((p,i) => keys[i]+" "+(p.value ?? "미산출")).join(", ")} />
      <div className="rp-terms">{points.map(({ value, change, direction }, i) =>
        <div key={keys[i]}>
          <span>{keys[i]}</span>
          {value == null ? " –" : change != null && <b className={direction}>
            {change === 0 ? "유지" : (change > 0 ? "▲" : "▼")+Math.abs(change).toFixed(2)}
          </b>}
        </div>)}
      </div>
    </div> : <div className="pt-empty">등록된 등급 평균 없음</div>}
  </article>);
}

// 최근 응시 회차의 합계와 이전 회차의 흐름을 함께 표시한다.
function MockSumSummary({ rows, rule, latest }) {
  const points = reportTrendPoints(rows.map(row=>row.absent ? null : row.sums?.[rule.key]), 3);
  return <div data-mock-summary="">
    <span><small>모의고사 · {rule.label}</small><b>{latest?.sums[rule.key] ?? "–"}</b>
      {latest && <small>{MOCK_MONTH_LABELS[latest.key]}</small>}</span>
    {points.length > 1 && <ReportTrendLine compact points={points} label={rule.label+" 변화 " + points.map(p=>p.value ?? "미산출").join(", ")} />}
  </div>;
}

function StudentGradePrintMockTrend({ mockRows = [], latest, rules, mode }) {
  return rawColors(() => <article className="mock-trend-card">
    <div className="report-trend-head"><b>수능최저 충족표 · 기준 {mode === "advanced" ? "A" : "B"}</b><span>● 충족　· 미충족　– 산출 불가</span></div>
    {mockRows.length ? <table className="pm-table"><thead>
      <tr><th rowSpan={2}>회차</th>{rules.map(rule => <th key={rule.key} colSpan={rule.limits.length} className="grp">{rule.label} 이내</th>)}</tr>
      <tr>{rules.flatMap(rule => rule.limits.map(limit => <th key={`${rule.key}${limit}`} className={limit === rule.limits[0] ? "grp-start" : ""}>{limit}</th>))}</tr>
    </thead><tbody>{mockRows.map(row => {
      const [g, m] = row.key.split("-");
      if (row.absent) return <tr key={row.key} data-new-year={row.newYear || undefined} data-latest={row === latest || undefined}><td className="pm-round">{`${g}학년 ${m}월`}</td><td colSpan={rules.reduce((n, rule) => n + rule.limits.length, 0)} style={{ color: "#9a493c", fontWeight: 700 }}>미응시</td></tr>;
      return <tr key={row.key} data-new-year={row.newYear || undefined} data-latest={row === latest || undefined}><td className="pm-round">{`${g}학년 ${m}월`}</td>{rules.flatMap(rule => {
        const value = row.sums?.[rule.key];
        return rule.limits.map(limit => {
          const mark = minimumMark(value, limit);
          return <td key={`${rule.key}${limit}`} className={`${mark === "●" ? "ok" : "no"}${limit === rule.limits[0] ? " grp-start" : ""}`}>{mark}</td>;
        });
      })}</tr>;
    })}</tbody></table> : <div className="pt-empty">등록된 모의고사 성적 없음</div>}
  </article>);
}

function formatReportAverage(value) {
  return value == null || value === "" || !Number.isFinite(Number(value)) ? "–" : Number(value).toFixed(2);
}

function startsReportYear(keys, index) {
  return index > 0 && keys[index].split("-")[0] !== keys[index-1].split("-")[0];
}

function StudentGradePrintCategoryTable({ semesterKeys, groups, gradeSystem, entryYear }) {
  const categories = PRINT_CATEGORIES;
  const field = "perSemester9";
  return rawColors(() => <article className="report-category-card">
    <div className="report-category-head">교과별 평균 등급{gradeSystem === 5 ? " · 9등급 환산" : ""}</div>
    <table><thead><tr><th scope="col">교과</th><th scope="col" className="category-average">평균등급</th>{semesterKeys.map((key,i)=><th scope="col" key={key} data-new-year={startsReportYear(semesterKeys,i) || undefined}>{semesterCalendarLabel(key, entryYear).replace(/^\d{4}년\s*/, "")}</th>)}</tr></thead><tbody>{categories.map(category=>{
      const values = semesterKeys.map(key=>groups?.[category]?.[field]?.[SEMESTER_KEYS.indexOf(key)] ?? null);
      // 전체 평균은 리포트의 동일한 환산 기준을 쓴다. 특히 통계 환산은 학기 평균들의 평균과 다를 수 있다.
      const average = groups?.[category]?.avg9 ?? null;
      return <tr key={category}><td><b>{category}</b></td><td className="category-average">{formatReportAverage(average)}</td>{values.map((value,index)=><td key={semesterKeys[index]} data-new-year={startsReportYear(semesterKeys,index) || undefined}>{formatReportAverage(value)}</td>)}</tr>;
    })}</tbody></table>
  </article>);
}

function StudentGradePrintSheet({
  sid, studentName, grade, classNumber, number, entryYear, gradeSystem,
  semesterRecords, displaySemesterKeys, mockData, availableMockKeys, groups,
  grade9Method = DEFAULT_REPORT_METHOD, betaGroup = "전교과", excludeArts = true, minimumMode = "auto",
}) {
  const overall5 = groups?.["전과목"]?.avg5 ?? null;
  const overall9 = groups?.["전과목"]?.avg9 ?? (gradeSystem === 9 ? groups?.["전과목"]?.avg5 : null);
  const mode = resolveMinimumMode(minimumMode, overall9);
  const rules = reportMinimumRules(mode);
  const latestSemesterIndex = (displaySemesterKeys || []).map(key => SEMESTER_KEYS.indexOf(key)).filter(index => (semesterRecords?.[index]?.subjects || []).length).pop();
  const latestSemesterAverage9 = latestSemesterIndex == null ? null : (groups?.["전과목"]?.perSemester9?.[latestSemesterIndex] ?? groups?.["전과목"]?.perSemester5?.[latestSemesterIndex] ?? null);
  const mockRows = (availableMockKeys || []).map((key, i, keys) => {
    const taken = cohortRecord(mockData, entryYear, key)?.students?.[sid];
    const result = taken || {};
    return { key, result, sums:computeMockExamSums(result), absent:!taken, newYear:startsReportYear(keys, i) };
  });
  const latestMock = mockRows.slice().reverse().find(row => hasReportMockGrades(row.result));
  const compactTerms = displaySemesterKeys.length >= 5;
  const printedAt = new Date().toLocaleDateString("ko-KR");
  const location = [grade ? `${grade}학년` : null, classNumber ? `${Number(classNumber)}반` : null, number ? `${Number(number)}번` : null].filter(Boolean).join(" ");
  const grade9Label = gradeSystem === 5
    ? (grade9Method === "statistical" ? `통계 Beta 9등급 · ${betaGroup}` : "기존 환산 9등급")
    : "9등급제";
  const grade9Note = gradeSystem === 5 && grade9Method === "statistical"
    ? "통계 Beta는 5등급 평균을 기준으로 한 9등급 추정값입니다."
    : gradeSystem === 5 ? "9등급 환산은 2×원등급−1을 적용했습니다." : "9등급제 원등급을 적용했습니다.";
  // 과목별로는 9등급 환산 대신 석차(동석차 포함)와 수강자수를 보여 줍니다.
  const rankText = subject => {
    const rank = subject?.rank == null || subject.rank === "" ? null : String(subject.rank).trim();
    const size = subject?.classSize == null || subject.classSize === "" ? null : String(subject.classSize).trim();
    if (!rank) return "-";
    return size ? `${rank} / ${size}` : rank;
  };
  return rawColors(() => <section className="student-grade-print-sheet" data-semester-count={Math.max(1, (displaySemesterKeys || []).length)}
    data-max-subjects={Math.max(0,...(semesterRecords || []).map(row=>row?.subjects?.length || 0))} data-mock-count={mockRows.length} aria-hidden="true">
    <header className="report-header">
      <div>
        <div className="report-kicker">광덕고등학교 학생 성적 상담표</div>
        <div className="report-title">학기별 내신 및 모의고사 성적</div>
        <div className="report-student">{sid} {studentName} · {location || "학급 정보 미등록"} · {entryYear}학년도 입학생 · {gradeSystem}등급제{excludeArts && <b className="rp-excluded">예체능 제외</b>}</div>
      </div>
      <div className="report-meta">출력일 {printedAt}<span className="rp-grade-info"><br/>평균 기준　<b>{grade9Label}</b><br/>과목별 등급은 원등급 · 석차(동석차) / 수강자 수</span></div>
    </header>
    <div className="report-summary">
      <div><small>내신 평균 · {gradeSystem}등급</small><b>{formatReportAverage(gradeSystem === 5 ? overall5 : overall9)}</b></div>
      <div><small>{gradeSystem === 5 ? `내신 평균 · ${grade9Method === "statistical" ? "통계 Beta 9등급" : "기존 9등급 환산"}` : "최근 학기 평균 · 9등급"}</small><b>{formatReportAverage(gradeSystem === 5 ? overall9 : latestSemesterAverage9)}</b></div>
      {rules.map(rule => <MockSumSummary key={rule.key} rows={mockRows} rule={rule} latest={latestMock} />)}
    </div>
    <div className="report-section-title">학기별 내신 성적 <span>과목 · 학점 · 원점수 · 성취도 · 석차등급 · 석차</span></div>
    {displaySemesterKeys?.length ? <div className="semester-grid">
      {displaySemesterKeys.map(key => {
        const index = SEMESTER_KEYS.indexOf(key);
        const subjects = semesterRecords?.[index]?.subjects || [];
        const avg5 = groups?.["전과목"]?.perSemester5?.[index] ?? null;
        const avg9 = groups?.["전과목"]?.perSemester9?.[index] ?? null;
        return <article className="semester-card" key={key}>
          <div className="semester-head"><b>{semesterCalendarLabel(key, entryYear)}</b><span>{gradeSystem === 5 ? `평균 ${formatReportAverage(avg5)} / 환산 ${formatReportAverage(avg9)}` : `평균 ${formatReportAverage(avg9 ?? avg5)}`}</span></div>
          {subjects.length ? <table><colgroup><col style={{width:"34%"}}/><col style={{width:"9%"}}/><col style={{width:"13%"}}/><col style={{width:"12%"}}/><col style={{width:"10%"}}/><col style={{width:"22%"}}/></colgroup><thead><tr><th>과목</th><th>학점</th><th>{compactTerms ? "점수" : "원점수"}</th><th>{compactTerms ? "성취" : "성취도"}</th><th>등급</th><th>석차/수강자</th></tr></thead><tbody>{subjects.map((subject, subjectIndex) => <tr key={`${key}-${subject.subject}-${subjectIndex}`}><td className="subject">{subject.subject}</td><td>{subject.credit ?? "-"}</td><td>{formatRawScore(subject)}</td><td>{subject.achievement ?? "-"}</td><td><b>{getSubjectGrade(subject) ?? "-"}</b></td><td>{rankText(subject)}</td></tr>)}</tbody></table> : <div className="empty-semester">등록된 성적 없음</div>}
        </article>;
      })}
    </div> : <div className="pt-empty">{excludeArts ? "선택한 교과에 등록된 내신 성적이 없습니다." : "등록된 내신 성적이 없습니다."}</div>}
    <div className="report-section-title report-lower-title">교과별 평균·성적 추이·모의고사 <span>{grade9Note}</span></div>
    <div className="report-lower-grid">
      <StudentGradePrintCategoryTable semesterKeys={displaySemesterKeys || []} groups={groups} gradeSystem={gradeSystem} entryYear={entryYear} />
      <StudentGradePrintTrend semesterKeys={displaySemesterKeys || []} groups={groups} gradeSystem={gradeSystem} />
      <div className="mock-table">
        <div className="report-trend-head"><b>모의고사 등급</b><span>2·3합은 한국사 제외 상위 영역 · 4합은 국수영 + 탐구 상위 1개</span></div>
        {mockRows.length ? <table>
          <colgroup>
            <col style={{width:"17%"}}/>
            {MOCK_SUBJECTS.map(subject => <col key={subject} style={{width:subject.startsWith("통합") ? "11.25%" : subject === "한국사" ? "9%" : "8%"}}/>)}
            {rules.map(rule => <col key={rule.key}/>)}
          </colgroup>
          <thead>
            <tr>
              <th rowSpan={2} scope="col">회차</th>
              <th colSpan={MOCK_SUBJECTS.length} scope="colgroup">과목별 등급</th>
              <th colSpan={rules.length} scope="colgroup" className="sum-start">영역 등급 합</th>
            </tr>
            <tr>
              {MOCK_SUBJECTS.map(subject => <th key={subject} scope="col">{subject}</th>)}
              {rules.map((rule,i) => <th key={rule.key} scope="col" className={i === 0 ? "sum-start" : "sum-next"}>{rule.label}</th>)}
            </tr>
          </thead>
          <tbody>{mockRows.map(({key,result,sums,absent,newYear}) =>
            <tr key={key} data-new-year={newYear || undefined} data-latest={key === latestMock?.key || undefined}>
              <td className="mock-round" title={mockCalendarLabel(key,entryYear)}>{MOCK_MONTH_LABELS[key]}</td>
              {absent ? <td colSpan={MOCK_SUBJECTS.length} style={{color:"#9a493c",fontWeight:700}}>미응시</td>
                : MOCK_SUBJECTS.map(subject => <td key={subject} data-grade={result?.[subject]}>{result?.[subject] ?? "-"}</td>)}
              {rules.map(rule => <td key={rule.key} className="sum-cell">{sums[rule.key] ?? "-"}</td>)}
            </tr>
          )}</tbody>
        </table> : <div className="pt-empty">등록된 모의고사 성적 없음</div>}
      </div>
      <StudentGradePrintMockTrend mockRows={mockRows} latest={latestMock} rules={rules} mode={mode} />
    </div>
    <footer className="report-footer"><span>상담용 참고 자료입니다. 대학별 수능최저는 해당 전형의 모집요강에서 확인하세요.</span><span>{sid} {studentName} · 광덕고등학교 성적·시간표 시스템</span></footer>
  </section>);
}

// 새 UI 성적 리포트 머리: 제목 + 핵심 값 두 개 + 인쇄 버튼을 밝은 한 줄로(위 학생 요약 카드와 겹치지 않게)
const REPORT_HEAD_CSS = `
.kd-rhead{display:flex;align-items:center;gap:10px 16px;flex-wrap:wrap;margin:4px 0 -6px;padding:4px 2px}
.kd-rhead>h3{margin:0;font-size:18px;font-weight:800;color:var(--kdn-ink,#141821);letter-spacing:-.01em}
.kd-rhead-facts{display:flex;gap:8px;flex-wrap:wrap}
.kd-rhead-facts>span{display:inline-flex;align-items:baseline;gap:6px;min-height:32px;padding:0 12px;border-radius:999px;border:1px solid var(--kdn-line,#e3e6ec);background:var(--kdn-surface,#fff);font-size:13px;font-weight:600;color:var(--kdn-muted,#6b7280);line-height:30px}
.kd-rhead-facts b{font-size:15px;font-weight:800;color:var(--kdn-ink,#141821);font-variant-numeric:tabular-nums}
.kd-rhead-facts small{font-size:12px;color:var(--kdn-muted,#6b7280)}
.kd-rhead>button{margin-left:auto;display:inline-flex;align-items:center;gap:6px;min-height:36px;padding:0 14px;border-radius:10px;border:1px solid var(--kdn-control-line,#cfd5df);background:var(--kdn-surface,#fff);color:var(--kdn-ink,#141821);font:inherit;font-size:13px;font-weight:700;cursor:pointer;white-space:nowrap}
.kd-rhead>button:hover{background:var(--kdn-surface-2,#f4f5f8)}
`;
export function ReportHeadBar({ facts = [], onPrint }) {
  return <div className="kd-rhead no-print">
    <style dangerouslySetInnerHTML={{ __html: REPORT_HEAD_CSS }} />
    <h3>성적 리포트</h3>
    <div className="kd-rhead-facts">{facts.map(fact => {
      const ok = fact.value != null && Number.isFinite(Number(fact.value));
      return <span key={fact.label} title={fact.title}>{fact.label}<b>{ok ? Number(fact.value).toFixed(fact.digits ?? 2) : "-"}</b>{ok && fact.unit && <small>{fact.unit}</small>}</span>;
    })}</div>
    {onPrint && <button type="button" onClick={onPrint} title="학기별 내신과 모의고사 성적을 한 장으로 인쇄하거나 PDF로 저장합니다."><Printer size={15} aria-hidden="true" />성적표 인쇄·PDF</button>}
  </div>;
}

// 휴대폰 세로 화면용 내신 과목 카드: 과목·계열 색·유형, 오른쪽에 등급(없으면 성취도), 아래 한 줄에 원점수·석차.
function MobileSubjectCards({ subjects = [], gradeSystem = 5 }) {
  if (!subjects.length) return <p className="kdm-empty">이 학기 과목이 없어요.</p>;
  return <div className="kdm-subjects">
    {subjects.map((subject, index) => {
      const meta = categoryMeta(subject.category, subject.subject);
      const typeMeta = subjectTypeMeta(subject);
      const grade = getSubjectGrade(subject);
      const converted = grade == null || gradeSystem !== 5 ? null : Math.round(grade5to9(grade) * 100) / 100;
      const rank = asNumber(subject.rank);
      const displayRank = rank ?? (/^\d+\s*\(\s*\d+\s*\)$/.test(String(subject.rank).trim()) ? subject.rank : null);
      const size = asNumber(subject.classSize);
      const top = rank != null && size ? Math.round((rank / size) * 1000) / 10 : null;
      return <div key={`${subject.subject}-${index}`} className="kdm-subj" style={{ "--cat": meta.color }}>
        <div className="nm"><b>{subject.subject}</b><span>{meta.label || meta.key}{typeMeta?.short ? ` · ${typeMeta.short}` : ""}{subject.credit ? ` · ${subject.credit}학점` : ""}</span></div>
        <div className="gr">{grade != null ? <><GradeMark value={grade} scale={gradeSystem} />{converted != null && <small>9등급 {converted}</small>}</> : <><b className="ach">{subject.achievement ?? "-"}</b><small>성취도</small></>}</div>
        <div className="ft"><span>원점수 <em>{formatRawScore(subject)}</em></span>{grade != null && <span>성취도 <em>{subject.achievement ?? "-"}</em></span>}{displayRank != null && <span>석차 <em>{displayRank}{size ? `/${size}` : ""}</em>{top != null && top <= 10 ? <i>상위 {top}%</i> : null}</span>}</div>
      </div>;
    })}
    <p className="kdm-hint">휴대폰을 가로로 돌리면 전체 표로 볼 수 있어요</p>
  </div>;
}

function showGradesForPaging(mode) { return mode === "grades" || mode === "both"; }


// 라이트(NEW) 성적 요약은 기존 엔진의 전과목·학기별 값을 그대로 사용한다.
const gradeFixed = value => value == null ? "–" : Number(value).toFixed(2);

function ReportSnapshot({ name, sid, grade, classNumber, scale, overall, terms, selected, subjects, onSelect, onDetail, onExam, entryYear }) {
  // 과목 평균은 일람표에 적힌 값이 있을 때만 보여 준다.
  const hasAverage = subjects.some(s=>Number.isFinite(s.subjectAverage));
  const heads = ["과목","학점","원점수",...(hasAverage?["과목 평균"]:[]),"성취도","석차","수강자수","석차등급"];
  const current = terms.find(t => t.key === selected)?.value;
  return <div className="v7-school no-print" data-scale={scale}>
    <div className="v7-person">
      <div className="v7-person-name"><span>{name?.[0] || "학"}</span>
        <div><b>{name || "학생"}</b><small>{sid}　·　{grade}학년 {classNumber}반</small></div></div>
      <div className="v7-facts">{[["누적 내신",overall],["선택 학기",current]].map(([label,v]) =>
        <div key={label}><span>{label}</span><b>{gradeFixed(v)}</b> 등급</div>)}</div>
    </div>
    <SchoolGradeTrend terms={terms} keys={SEMESTER_KEYS} labels={SEMESTER_LABELS} scale={scale} selected={selected} onSelect={onSelect} />
    <section className="v7-panel v7-course">
      <div className="v7-between"><h4>교과 성적</h4><div className="v7-seg">{terms.map(t =>
        <button type="button" key={t.key} aria-label={semesterCalendarLabel(t.key,entryYear)} aria-pressed={selected===t.key} onClick={()=>onSelect(t.key)}>{SEMESTER_LABELS[t.key]}</button>)}</div></div>
      <div className="v7-between"><span>{semesterCalendarLabel(selected,entryYear)}</span><b>{subjects.length}과목 · {subjects.reduce((sum,s)=>sum+(asNumber(s.credit)||0),0)}학점</b></div>
      <div className="v7-scroll"><table className="v7-grid"><thead><tr>{heads.map(h=><th key={h} data-result={h==="석차등급"||undefined}>{h}</th>)}</tr></thead>
        <tbody>{subjects.map((s,i)=><tr key={i}><td><b>{s.subject}</b></td><td>{s.credit ?? "–"}</td><td>{formatRawScore(s)}</td>{hasAverage && <td>{Number.isFinite(s.subjectAverage)?s.subjectAverage.toFixed(1):"–"}</td>}<td>{s.achievement ?? "–"}</td><td>{s.rank || "–"}</td><td>{s.classSize || "–"}</td><td><GradeScale value={getSubjectGrade(s)} scale={scale}/></td></tr>)}</tbody></table></div>
      <div className="v7-between"><span><GraduationCap size={16}/> {Number(entryYear)+3}학년도 대입</span><div className="v7-actions">
        <button type="button" onClick={onExam}><BarChart3 size={15}/> 모의고사 분석</button>
        <button type="button" onClick={onDetail}>상세 성적</button>
      </div></div>
    </section>
  </div>;
}

// 등급 값 표시. 색은 다섯 단계(1 = 가장 우수)이고 9등급제도 같은 다섯 단계로 줄여 칠한다.
function GradeMark({ value, scale }) {
  const grade = asNumber(value);
  return <b className="rp-grade" data-level={heatLevel(grade, Number(scale))}>{grade ?? "–"}</b>;
}

// 교과 성적 표의 석차등급 눈금. 칸 너비는 모두 같고, 받은 등급 칸만 그 등급 색으로 채운다.
function GradeScale({ value, scale }) {
  const grade = asNumber(value), last = Number(scale) === 9 ? 9 : 5;
  if (grade == null) return <span className="rp-scale-none">–</span>;
  return <span className="rp-scale" role="img" aria-label={`${grade}등급`} data-level={heatLevel(grade, last)}>
    {Array.from({ length: last }, (_, i) => <i key={i} data-on={i + 1 === Math.round(grade) || undefined}>{i + 1 === Math.round(grade) ? grade : null}</i>)}</span>;
}

function GradeChange({ from, to }) {
  const before = asNumber(from), now = asNumber(to);
  if (before == null || now == null) return <span className="rp-delta">–</span>;
  const gain = before - now;
  if (!gain) return <span className="rp-delta"><Minus size={15} aria-hidden="true"/>유지</span>;
  return <span className="rp-delta" data-dir={gain > 0 ? "up" : "down"}>
    {gain > 0 ? <ArrowUp size={15} aria-hidden="true"/> : <ArrowDown size={15} aria-hidden="true"/>}{Math.abs(gain)} {gain > 0 ? "상승" : "하락"}</span>;
}

function ExamSnapshot({ rounds, selected, onSelect, record, entryYear, sums }) {
  const prev = rounds.slice(0,rounds.indexOf(selected)).reverse().find(key=>record(key));
  const active = record(selected);
  const relative=["국어","수학","통합사회","통합과학"];
  const percentile=relative.some(s=>Number.isFinite(active?._percentiles?.[s]));
  const hasMetrics=percentile || relative.some(s=>Number.isFinite(active?._standardScores?.[s]));
  const metrics=relative.map(s=>active?._percentiles?.[s]);
  const average=metrics.every(Number.isFinite) ? (metrics.reduce((sum,v)=>sum+v,0)/metrics.length).toFixed(2) : null;
  const subjectList=percentile ? relative : MOCK_SUBJECTS.filter(s=>active?.[s] || (prev && record(prev)?.[s]));
  return <section className="v7-exam no-print" data-scale={9}>
    <div className="v7-panel v7-exam-main">
      <div className="v7-between"><h4>모의고사 분석</h4><select aria-label="모의고사 회차" value={selected} onChange={e=>onSelect(e.target.value)}>
        {rounds.map(key=><option key={key} value={key}>{mockCalendarLabel(key,entryYear)}{record(key)?"":" · 미응시"}</option>)}
      </select></div>
      {percentile && <div className="v7-between"><span>국어·수학·통합사회·통합과학 평균 백분위</span><strong style={{fontSize:21,color:"#006d59"}}>{average??"–"}</strong></div>}
      {!active ? <p>미응시한 회차입니다.</p> : <div className="v7-scroll"><table className="v7-grid">
        <thead><tr><th>영역</th><th>원점수</th>{hasMetrics?<><th>표준점수</th><th>백분위</th></>:<th>직전 등급</th>}<th data-result>등급</th>{prev && <th>변화</th>}</tr></thead>
        <tbody>{MOCK_SUBJECTS.map(s=><tr key={s}><td><b>{s}</b></td><td>{active._scores?.[s] ?? "–"}</td>{hasMetrics?<><td>{active._standardScores?.[s]??"–"}</td><td>{active._percentiles?.[s]??"–"}</td></>:<td>{(prev && record(prev)?.[s]) ?? "–"}</td>}<td><GradeMark value={active[s]} scale={9}/></td>{prev && <td><GradeChange from={record(prev)?.[s]} to={active[s]}/></td>}</tr>)}</tbody>
      </table></div>}
    </div>
    <div className="v7-panel v7-exam-chart">
      <div className="v7-between"><h4 title={percentile?"미등록 값은 – 표시":"높은 막대가 상위 등급"}>영역별 {percentile?"백분위":"등급"}</h4>
        <div className="v7-key">{[prev,selected].filter(Boolean).map(k=><span key={k} data-now={k===selected||undefined}>{mockCalendarLabel(k,entryYear)}</span>)}</div></div>
      {active && subjectList.length>0 ? <div className="v7-columns">{subjectList.map(s=><div key={s}>
        {[prev,selected].filter(Boolean).map(k=>{const v=percentile?record(k)?._percentiles?.[s]:record(k)?.[s]; const height=percentile?(v??0):v>0 && v<=9?(10-v)*10:0;return <div key={k} data-now={k===selected||undefined} style={{height:height+"%"}}><b>{v ?? "–"}</b></div>})}
        <small>{s}</small></div>)}</div> : <p>표시할 등급이 없습니다.</p>}
    </div>
    <div className="v7-exam-sum"><h4>수능 최저 · 최적 등급 합</h4><div>{[2,3,4].map(n=><span key={n}>{n}개 영역 <b>{sums["sum"+n] ?? "–"}</b></span>)}</div></div>
  </section>;
}


function classSubjectSheet(ordered, ranked, subject, semesters) {
  return {
    fixed: ["순위", "학번", "이름"],
    groups: semesters.map(key => SEMESTER_LABELS[key]),
    fields: ["원점수", "석차", "등급", "성취도"],
    rows: ordered.map(row => [ranked.get(row.sid) || "-", row.sid, row.name, ...semesters.flatMap(key => {
      const rec = subjectRecordOf(row, subject, key);
      if (!rec) return ["미수강", "", "", ""];
      const rank = String(rec.rank ?? "").trim() || "-";
      return [formatRawScore(rec), rec.classSize ? `${rank} / ${rec.classSize}` : rank, getSubjectGrade(rec) ?? "-", String(rec.achievement ?? "").trim() || "-"];
    })]),
  };
}

function classExamSheet(source) {
  if (!source) return null;
  const [headers, ...rows] = tableToAoa(source, { split: false });
  const columns = Array.from(source.tHead.rows[0].cells);
  const groups = columns.filter(cell => cell.colSpan > 1).map(cell => cell.textContent);
  const fixed = headers.slice(0, columns.length - groups.length);
  return { fixed, groups, fields: ["원점수", "등급"], rows };
}

// 학기나 과목 단위로 쪽을 나눠 점수와 석차가 서로 다른 쪽에 걸리지 않게 한다.
function printClassDetail(detail, title) {
  if (!detail?.rows.length) return window.alert("인쇄할 성적이 없습니다.");
  const { fixed, groups, fields, rows } = detail;
  const paper = classGradePaper();
  const perPage = Math.max(1, Math.floor((16 - fixed.length) / fields.length));
  const blocks = Math.max(1, Math.ceil(groups.length / perPage));
  const label = `${title} · ${rows.length}${detail.unit || "명"}`;
  for (let block = 0; block < blocks; block++) {
    const start = block * perPage;
    const shown = groups.slice(start, start + perPage);
    const table = document.createElement("table");
    const head = table.createTHead();
    const body = table.createTBody();
    const heading = head.insertRow().insertCell();
    heading.colSpan = fixed.length + shown.length * fields.length;
    heading.textContent = label + (blocks > 1 ? `  (${block + 1}/${blocks})` : "");
    const first = head.insertRow();
    const second = shown.length ? head.insertRow() : null;
    const addHeader = (row, name) => {
      const cell = document.createElement("th");
      cell.textContent = name;
      row.append(cell);
      return cell;
    };
    fixed.forEach(name => { addHeader(first, name).rowSpan = second ? 2 : 1; });
    shown.forEach(group => {
      addHeader(first, group).colSpan = fields.length;
      fields.forEach(name => addHeader(second, name));
    });
    for (const row of rows) {
      const line = body.insertRow();
      row.slice(0, fixed.length).forEach(value => { line.insertCell().textContent = value; });
      shown.forEach((_, i) => {
        const offset = fixed.length + (start + i) * fields.length;
        const values = row.slice(offset, offset + fields.length);
        if (["미수강", "미응시"].includes(values[0])) {
          const cell = line.insertCell();
          cell.colSpan = fields.length;
          cell.textContent = values[0];
        } else values.forEach(value => { line.insertCell().textContent = value; });
      });
    }
    paper.append(table);
  }
  printElement(paper, { title: label, landscape: true });
}

function classGradePaper() {
  const paper = document.createElement("div");
  paper.className = "v7-term-paper";
  // lnReports.css는 화면 전용이다. 인쇄 프레임에도 표 구분선과 제목을 적용한다.
  const style = document.createElement("style");
  style.textContent = `
    .v7-term-paper table {width:100%;table-layout:fixed;border-collapse:collapse;color:#142d40;font:9pt/1.25 Pretendard,"Malgun Gothic",sans-serif;font-variant-numeric:tabular-nums}
    .v7-term-paper table+table {break-before:page}
    .v7-term-paper :is(th,td) {padding:1mm;border:1px solid #aabcca;text-align:center;white-space:normal;word-break:keep-all;overflow-wrap:anywhere}
    .v7-term-paper th {background:#eaf0f5}
    .v7-term-paper thead td {padding:0 0 2mm;border:0;font-size:13pt;font-weight:700;text-align:left}
    .v7-term-paper tbody tr:nth-child(even) td {background:#f3f7f9}
    .v7-term-paper.is-matrix tbody td:nth-last-child(-n+2) {font-weight:700}
  `;
  paper.append(style);
  return paper;
}

// 출력은 화면의 학기·항목과 동일하게 유지하고, 과목이 많으면 식별 열과 내신 열을 반복한다.
function printTermMatrix(source, title) {
  if (!source) return;
  const paper = classGradePaper();
  paper.classList.add("is-matrix");
  const label = title + " · " + source.getAttribute("aria-label");
  const subjectCount = source.tHead.rows[0].cells.length - 4;
  const perPage = 10;
  const blocks = Math.max(1, Math.ceil(subjectCount / perPage));
  for (let block = 0; block < blocks; block++) {
    const table = document.createElement("table");
    const head = table.createTHead();
    const body = table.createTBody();
    const first = 2 + block * perPage;
    const last = Math.min(first + perPage, 2 + subjectCount);
    const columns = [0, 1, ...Array.from({length:last-first}, (_,i)=>first+i), 2+subjectCount, 3+subjectCount];
    const heading = head.insertRow().insertCell();
    heading.colSpan = columns.length;
    heading.textContent = label + (blocks > 1 ? `  (${block+1}/${blocks})` : "");
    for (const row of source.rows) {
      const line = (row.parentElement === source.tHead ? head : body).insertRow();
      for (const col of columns) {
        const cell = row.cells[col];
        const copy = cell.cloneNode(false);
        copy.textContent = cell.textContent;
        line.append(copy);
      }
    }
    paper.append(table);
  }
  printElement(paper, {title:label, landscape:true});
}

// 한 반은 연속 목록으로 보고 전체 반만 나눈다. 인쇄·엑셀용으로 모든 행을 유지한다.
function ClassTermMatrix({ memory, rows:classRows, query, allClasses, onOpenStudent, scale, filters }) {
  const rows = matchTermRows(classRows,query);
  const terms = SEMESTER_KEYS.filter((_,i)=>classRows.some(r=>r.semesterSubjects?.[i]?.length));
  const [term,setTerm] = useClassChoice(memory, "matrixTerm", "");
  const [mode,setMode] = useClassChoice(memory, "matrixMode", "석차등급");
  const [page,setPage] = useClassChoice(memory, "matrixPage", 0);
  const [colored,setColored] = useClassChoice(memory, "matrixColored", false);
  const [selected,setSelected] = useState(memory.lastSid ?? null);
  const active = terms.includes(term) ? term : terms[terms.length-1];
  const index = SEMESTER_KEYS.indexOf(active);
  const list = rows.map(r=>({r,items:new Map((r.semesterSubjects?.[index]||[]).map(s=>[s.subject,s]))}));
  const subjects = Array.from(new Set(list.flatMap(o=>[...o.items.keys()])));
  const pageSize = allClasses ? 10 : Math.max(1, rows.length);
  const pages = Math.max(1, Math.ceil(rows.length/pageSize));
  const [searchPage,setSearchPage] = useState({query:"",page:0});
  const shown = Math.min(query ? (searchPage.query === query ? searchPage.page : 0) : page,pages-1);
  const showPage = next => query ? setSearchPage({query,page:next}) : setPage(next);
  const scroll = useRef(null);
  const [width,setWidth] = useState(0);
  const [anchor,setAnchor] = useClassChoice(memory,"matrixSubject",null);
  useLayoutEffect(()=>{
    const el=scroll.current;
    const measure=()=>setWidth(el.clientWidth);
    measure();
    if (typeof ResizeObserver==="undefined") {
      window.addEventListener("resize",measure);
      return ()=>window.removeEventListener("resize",measure);
    }
    const observer=new ResizeObserver(measure);
    observer.observe(el);
    return ()=>observer.disconnect();
  },[shown]);
  const position = anchor?.term===active ? subjects.indexOf(anchor.name) : 0;
  const group = matrixSubjectWindow(width,subjects.length,position);
  const moveGroup = n => setAnchor({term:active,name:subjects[n*group.size]});
  // 인쇄와 엑셀은 셀 전체를 읽는다. 비활성 묶음은 화면에서만 제외한다.
  const offPage = col => (col<group.start || col>=group.end) || undefined;
  return <div className="v7-matrix" data-scale={scale} data-colored={colored}>
    <div className="v7-between">
      {filters}
      <select aria-label="성적 학기" value={active} onChange={e=>{setTerm(e.target.value);showPage(0)}}>
        {terms.map(t=><option key={t} value={t}>{SEMESTER_LABELS[t]}</option>)}
      </select>
      <div className="v7-seg" role="group" aria-label="표시 성적">{["석차등급","원점수","성취도"].map(m=><button key={m} type="button" aria-pressed={m===mode} onClick={()=>setMode(m)}>{m}</button>)}</div>
    </div>
    {group.pages>1 && <div className="cg-subject-pages no-print" role="group" aria-label="과목 묶음 이동">
      <button type="button" data-kdn-bare disabled={group.page===0} onClick={()=>moveGroup(group.page-1)} aria-label="이전 과목">
        <ChevronLeft size={16} aria-hidden="true"/><span>이전 과목</span>
      </button>
      <select aria-label="표시할 과목 묶음" value={group.page} onChange={e=>moveGroup(Number(e.target.value))}>
        {Array.from({length:group.pages},(_,n)=>{
          const first=n*group.size, end=Math.min(subjects.length,first+group.size);
          if (group.compact && end===first+1) return <option key={n} value={n}>{end}/{subjects.length} · {subjects[first]}</option>;
          return <option key={n} value={n}>{end===first+1 ? end : `${first+1}–${end}`} / {subjects.length}과목 · {subjects[first]}{end>first+1 && ` ~ ${subjects[end-1]}`}</option>;
        })}
      </select>
      <button type="button" data-kdn-bare disabled={group.page===group.pages-1} onClick={()=>moveGroup(group.page+1)} aria-label="다음 과목">
        <span>다음 과목</span><ChevronRight size={16} aria-hidden="true"/>
      </button>
    </div>}
    <div className="v7-scroll" ref={scroll} key={shown}><table className="v7-grid" data-compact={group.compact} style={{"--subject-count":Math.max(1,group.end-group.start)}} aria-label={SEMESTER_LABELS[active]+" "+mode}>
      <thead><tr>{["학번","이름",...subjects,"학기 내신","누적 내신"].map((n,i)=><th key={i} scope="col" data-offpage={i>=2 && i<subjects.length+2 ? offPage(i-2) : undefined} title={n}>{n}</th>)}</tr></thead>
      <tbody>{list.map(({r,items},i)=><tr key={r.sid} hidden={Math.floor(i/pageSize)!==shown}
        data-selected={selected===r.sid} onClick={()=>setSelected(selected===r.sid?null:r.sid)}>
        <td>{r.sid}</td><td><div className="cg-student">
          <button type="button" aria-pressed={selected===r.sid} title="이 학생의 행 강조" aria-label={r.sid+" "+(r.name || "이름 없음")+" 행 강조"}>{r.name}</button>
          {onOpenStudent && <button type="button" className="cg-report-link" aria-label={r.sid+" "+(r.name || "이름 없음")+" 성적 리포트 열기"} title="성적 리포트 열기"
            onClick={e=>{e.stopPropagation();onOpenStudent(r.sid)}}><ExternalLink size={15} aria-hidden="true" /></button>}
        </div></td>
        {subjects.map((name,col)=>{
          const s=items.get(name);
          const v=!s?null:mode==="석차등급"?getSubjectGrade(s):mode==="원점수"?formatRawScore(s):s.achievement;
          return <td key={name} data-offpage={offPage(col)}><span data-score={mode==="석차등급"?v:undefined}>{v ?? "–"}</span></td>;
        })}
        <td>{gradeFixed(r.trend.find(t=>t.key===active)?.value)}</td><td>{gradeFixed(r.overall.primary)}</td>
      </tr>)}</tbody>
    </table></div>
    {!rows.length && query && <div role="status" className="cg-foot cg-no-match">조건에 맞는 학생이 없습니다.</div>}
    <div className="v7-between"><span>{pages>1 && `${shown*pageSize+1} – ${Math.min((shown+1)*pageSize,rows.length)} / `}{rows.length}명 · 전체 {subjects.length}과목</span>
      {pages>1 && <div className="v7-pages"><button type="button" aria-label="이전 페이지" disabled={shown===0} onClick={()=>showPage(shown-1)}>‹</button>
        {Array.from({length:pages},(_,n)=>Math.abs(n-shown)<=2 && <button type="button" key={n} aria-current={shown===n?"page":undefined} onClick={()=>showPage(n)}>{n+1}</button>)}
        <button type="button" aria-label="다음 페이지" disabled={shown===pages-1} onClick={()=>showPage(shown+1)}>›</button></div>}
      {mode==="석차등급" && <label className="cg-color-toggle no-print"><input type="checkbox" checked={colored} onChange={e=>setColored(e.target.checked)} />모든 등급에 색 표시</label>}
    </div>
  </div>;
}

function HomeroomAccounts({ students, homeroomClass, onGrades }) {
  const [query,setQuery] = useState("");
  const q = query.trim().toLowerCase();
  const matching = students.filter(s=>String(s.name||"").toLowerCase().includes(q)||String(s.id).includes(q)).sort((a,b)=>a.number-b.number);
  const mobile = useIsMobile();
  const size = mobile ? matching.length : Math.ceil(matching.length/4);
  return <div className="v7-homeroom">
    <div className="v7-between"><h3><ToolMark tool="homeroom"/>담임반 계정 <small>{homeroomClass}반</small></h3>
      {onGrades && <button type="button" onClick={onGrades}>반별 성적</button>}</div>
    <section className="v7-panel">
      <div className="v7-between"><h4><UsersRound size={20}/> 학생 계정 {matching.length}명</h4>
        <input type="search" aria-label="담임반 학번 또는 이름 검색" placeholder="학번 또는 이름 검색" value={query} onChange={e=>setQuery(e.target.value)}/></div>
      <div className="v7-accounts">{size>0 ? Array.from({length:Math.ceil(matching.length/size)},(_,i)=>
        <table key={i} className="v7-grid"><thead><tr><th>번호</th><th>학번</th><th>이름</th></tr></thead>
          <tbody>{matching.slice(i*size,(i+1)*size).map(s=><tr key={s.id}><td>{s.number}</td><td>{s.id}</td><td><b>{s.name}</b></td></tr>)}</tbody>
        </table>) : <p>{q?"검색 결과가 없습니다.":"등록된 계정이 없습니다."}</p>}</div>
      <div className="v7-between"><span>계정 정보 변경은 관리자에게 문의하세요.</span><b>번호순</b></div>
    </section>
  </div>;
}


function studentReportProfile(sid, studentInfo, gdb) {
  const { semesterData = {}, mockData, studentAccounts, cohortSettings } = gdb;

  const legacySemesterRecords = WORK_YEAR > FIRST_YEAR ? [] : SEMESTER_KEYS.map(key => semesterData[key]?.students?.[sid] || null);
  const legacyLatestSemesterRecord = legacySemesterRecords.slice().reverse().find(Boolean) || null;
  const metaRecord = Array.isArray(studentAccounts)
    ? studentAccounts.find(student => String(student.id) === String(sid))
    : studentAccounts?.[sid];
  const initialEntryYear = inferEntryYear({ studentInfo, metaRecord, sid, latestSemesterRecord: legacyLatestSemesterRecord, cohortSettings });
  const semesterRecords = SEMESTER_KEYS.map(key => semesterStudentRecord(semesterData, initialEntryYear, key, sid));
  const latestSemesterRecord = semesterRecords.slice().reverse().find(Boolean) || legacyLatestSemesterRecord;

  const inferredGrade = asNumber(studentInfo?.grade)
    ?? asNumber(String(sid || "").charAt(0))
    ?? asNumber(latestSemesterRecord?.grade ?? metaRecord?.grade)
    ?? 1;
  const inferredClass = studentInfo?.class ?? latestSemesterRecord?.class ?? metaRecord?.class ?? asNumber(String(sid || "").slice(1, 3));
  const inferredNumber = studentInfo?.number ?? latestSemesterRecord?.number ?? metaRecord?.number ?? asNumber(String(sid || "").slice(3, 5));
  const studentName = studentInfo?.name ?? latestSemesterRecord?.name ?? metaRecord?.name ?? "";
  const entryYear = initialEntryYear;
  const gradeSystem = entryYear >= 2025 ? 5 : 9;

  const subjectLists = SEMESTER_KEYS.map((key, index) => semesterRecords[index]?.subjects || null);
  const hasAnyGrades = subjectLists.some(subjects => subjects?.length);
  const displaySemesterKeys = SEMESTER_KEYS.filter(key => Number(key.split("-")[0]) <= inferredGrade);
  const availableSemesters = displaySemesterKeys.filter(key => {
    const index = SEMESTER_KEYS.indexOf(key);
    return subjectLists[index] && subjectLists[index].length;
  });
  const availableMockKeys = MOCK_MONTH_KEYS.filter(key => Object.keys(cohortRecord(mockData, entryYear, key)?.students || {}).length > 0);
  const hasMock = availableMockKeys.some(key => {
    const values = cohortRecord(mockData,entryYear,key)?.students?.[sid];
    return hasReportMockGrades(values);
  });
  return { sid, studentName, grade:inferredGrade, classNumber:inferredClass, number:inferredNumber,
    entryYear, gradeSystem, semesterRecords, subjectLists, hasAnyGrades, displaySemesterKeys,
    availableSemesters, availableMockKeys, hasMock, groups:computeAllGroupAverages(subjectLists, gradeSystem) };
}

function useReportBetaData(enabled, initialData) {
  const [state, setState] = useState(() => hasReportTable(initialData)
    ? { status:"ready", data:initialData } : { status:"idle" });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!enabled || state.data) return;
    let active = true;
    setState({status:"loading"});
    loadSusiNaviBetaData(attempt > 0).then(data => {
      if (active) setState(hasReportTable(data) ? {status:"ready", data} : {status:"empty"});
    }).catch(() => { if (active) setState({status:"error"}); });
    return () => { active = false; };
  }, [enabled, state.data, attempt]);
  return { ...state, retry:() => { setState({status:"loading"}); setAttempt(value=>value+1); } };
}

function ReportMinimumPicker({ pages, mode, onChange, single }) {
  const count = pages.filter(p => resolveMinimumMode(mode, p.groups.전과목.avg9) === "advanced").length;
  const missing = pages.filter(p => p.groups.전과목.avg9 == null).length;
  return <div className="rp-minimum">
    <div className="grade-print-settings">
      <div role="group" aria-label="수능최저 충족표 기준">
        <b>수능최저 충족표</b>
        <div>{[["auto","학생별 자동"],["advanced","기준 A"],["standard","기준 B"]].map(([key, label]) =>
          <button key={key} type="button" aria-pressed={mode === key} onClick={() => onChange(key)}>{label}</button>)}</div>
      </div>
    </div>
    <div role="status">
      {mode === "auto" ? <>
        인쇄할 전교과 9등급 평균이 3.00 미만이면 A, 3.00 이상이면 B를 적용합니다.
        {missing > 0 && " 내신이 없으면 B를 적용합니다."}
        {single && pages[0] && <b> {formatReportAverage(pages[0].groups.전과목.avg9)} → 기준 {count ? "A" : "B"}</b>}
      </> : `선택한 기준 ${mode === "advanced" ? "A" : "B"}를 인쇄 대상 전체에 적용합니다.`}
    </div>
    {["advanced","standard"].map((key,i) => {
      const n = i ? pages.length - count : count;
      return <div className="rp-limits" data-active={n > 0} key={key}>
        <b>기준 {i ? "B" : "A"}</b>
        {reportMinimumRules(key).map(rule => <span key={rule.key}>{rule.label} <b>{rule.limits.join("·")}</b></span>)}
        {!single && <b>{n}명</b>}
      </div>;
    })}
    <small>각 숫자는 해당 등급 합의 상한입니다. 대학별 전형 판정은 별도로 확인하세요.</small>
  </div>;
}

function GradeReportPrintDialog({ gdb, single, rooms = [], grade, roster, initialRoom,
  initialGroup = "전교과", betaData, onClose }) {
  const [room, setRoom] = useState(initialRoom || "");
  const [gradePrintOptions, setGradePrintOptions] = useState(() => initialReportOptions(initialGroup));
  const { excludeArts, grade9Method, betaGroup, paper, category, minimumMode } = gradePrintOptions;
  const update = changes => setGradePrintOptions(prev => ({...prev, ...changes}));
  const sheets = useRef(null);
  const modal = useRef(null);
  const group = rooms.find(item => item.room === room);
  const rosterProfiles = useMemo(() => single ? [single] : (group?.students || []).map(({sid}) =>
    studentReportProfile(sid,roster[sid],gdb)), [single,group,roster,gdb]);
  const profiles = useMemo(() => excludeArts
    ? rosterProfiles.map(profile => filterReportSubjects(profile, SEMESTER_KEYS))
    : rosterProfiles, [rosterProfiles,excludeArts]);
  const supportsConversion = profiles.some(p => p.gradeSystem === 5 && p.availableSemesters.length);
  const statistical = supportsConversion && grade9Method === "statistical";
  const needsTable = statistical && profiles.some(p => p.gradeSystem===5 && p.groups["전과목"].avg5 != null);
  const beta = useReportBetaData(needsTable, betaData);
  const pages = useMemo(() => profiles.map(profile => {
    if (!statistical || profile.gradeSystem !== 5 || !beta.data) return profile;
    return {...profile, groups: statisticalReportGroups(profile.groups, beta.data, betaGroup)};
  }), [profiles,statistical,beta.data,betaGroup]);
  const {included,excluded} = reportPrintTargets(pages, gradePrintOptions);
  const printedGroups = category ? ["전과목", ...PRINT_CATEGORIES] : ["전과목"];
  const partial = needsTable && beta.data && included.some(p => p.gradeSystem === 5 && reportBetaMissing(p.groups, printedGroups));
  const pending = needsTable && !beta.data && ["idle","loading"].includes(beta.status);
  const unavailable = needsTable && (!beta.data || partial);
  const blocked = !included.length || unavailable;
  const betaMessage = pending ? "통계 변환표를 불러오는 중입니다."
    : partial ? "이 기준에서 일부 평균을 환산할 수 없습니다. 다른 기준이나 기존 환산을 선택하세요."
    : beta.status === "error" ? "통계 변환표를 불러오지 못했습니다. 다시 시도하거나 기존 환산을 선택하세요."
    : "사용 가능한 통계 변환표가 없습니다. 다시 불러오거나 기존 환산을 선택하세요.";

  useLayoutEffect(()=>{
    const previous=document.activeElement;
    const el=modal.current;
    el.showModal();
    return ()=>{
      el.close();
      previous?.focus?.({preventScroll:true});
    };
  },[]);
  const print = () => {
    if (blocked) return;
    printStudentGradeReport(sheets.current,gradePrintOptions);
    onClose();
  };
  return <>
    <style>{STUDENT_GRADE_PRINT_CSS}</style>
    <dialog ref={modal} className="grade-print-option-overlay no-print" aria-label={single ? "성적표 인쇄 설정" : "반 인쇄 설정"}
      onCancel={onClose} onMouseDown={event=>{if(event.target===event.currentTarget)onClose()}}>
      <section className="grade-print-option-modal">
        <div className="grade-print-option-head">
          <div><b>{single ? "성적표 인쇄 설정" : "반 인쇄 · 학생별 성적 상담표"}</b>
            <span>{single ? "인쇄할 항목과 용지를 선택하세요." : "선택한 반을 번호순으로 인쇄하며 학생마다 새 쪽에서 시작합니다."}</span>
          </div>
          <button type="button" aria-label="인쇄 설정 닫기" onClick={onClose}><X size={16}/></button>
        </div>
        <div className="grade-print-option-body">
          {!single && <div className="grade-print-room">
            <select aria-label="인쇄할 학급" value={group?.room || ""} onChange={e=>setRoom(e.target.value)}>
              <option value="" disabled>인쇄할 반 선택</option>
              {rooms.map(r=><option value={r.room} key={r.room}>{grade}학년 {r.room}반</option>)}
            </select>
            <strong role="status">{group ? `${profiles.length}명 중 ${included.length}명 인쇄` : "한 반을 선택하세요"}</strong>
            {group && <small>학생 검색과 현재 페이지에 관계없이 반 전체가 대상입니다.
              {!!excluded.length && " 선택한 항목에 성적이 없어 제외된 학생은 "+excluded.map(p=>p.number+"번").join(", ")+"입니다."}</small>}
          </div>}
          {single && !included.length && <p role="status">선택한 항목에 등록된 성적이 없습니다.</p>}
          <div className="grade-print-settings">
            <div className="grade-print-scope" role="group" aria-label="내신 교과 범위">
              <b>내신 교과</b>
              <div>
                <button type="button" aria-pressed={!excludeArts} onClick={()=>update({excludeArts:false})}>전체 교과</button>
                <button type="button" aria-pressed={excludeArts} onClick={()=>update({excludeArts:true})}>예체능 제외</button>
              </div>
            </div>
            <div className="grade-print-paper-row" role="group" aria-label="인쇄 용지">
              <b>용지</b>
              <div>{["A4","B4"].map(size => <button key={size} type="button" className={paper===size ? "is-active" : ""}
                aria-pressed={paper===size} onClick={()=>update({paper:size})}>{size}</button>)}</div>
            </div>
          </div>
          {excludeArts && <div className="grade-print-scope-note" role="status">
            내신 표·평균·추이에서 체육·예술을 제외합니다.{single && ` 제외 과목 ${profiles[0].removed || 0}건`}
          </div>}
          {supportsConversion && <div className="grade-print-conversion-box">
            <div><b>9등급 환산 기준</b><span>평균·추이와 충족표 자동 선택에 적용합니다. 과목별 등급과 석차는 그대로입니다.</span></div>
            <div className="grade-print-conversion-options" role="group" aria-label="9등급 환산 기준">
              <button type="button" aria-pressed={!statistical} className={!statistical ? "is-active" : ""}
                onClick={()=>update({grade9Method:"legacy"})}><b>기존 9등급 환산</b><small>5등급 평균 × 2 − 1</small></button>
              <button type="button" aria-pressed={statistical} className={statistical ? "is-active beta" : ""}
                onClick={()=>update({grade9Method:"statistical"})}><b>통계 Beta 9등급</b><small>일반고 통계 기반 추정</small></button>
            </div>
            {statistical && <div className="grade-print-beta-row">
              <label><span>통계표 기준 교과</span>
                <select value={betaGroup} onChange={e=>update({betaGroup:e.target.value})}>
                  {REPORT_BETA_GROUPS.map(key=><option key={key}>{key}</option>)}
                </select>
              </label>
              <small role="status" className={unavailable && !pending ? "warning" : ""}>
                {unavailable ? betaMessage : "환산에 사용할 통계표를 고릅니다. 인쇄할 과목은 위에서 선택하세요."}
                {unavailable && !pending && <button type="button" onClick={beta.retry}>다시 불러오기</button>}
              </small>
            </div>}
          </div>}

          {gradePrintOptions.mockChart && !unavailable && <ReportMinimumPicker pages={included}
            single={single} mode={minimumMode} onChange={value => update({minimumMode:value})} />}
            <label><input type="checkbox" checked disabled/><span><b>학기별 내신 성적</b><span>등록된 학기만 표시하며 빈 학기는 제외합니다.</span></span></label>
            <label><input type="checkbox" checked={gradePrintOptions.category} onChange={event=>update({category:event.target.checked})}/><span><b>교과별 평균 등급</b><span>국어·영어·수학·사회·과학의 학기별 평균을 표로 표시합니다.</span></span></label>
            <label><input type="checkbox" checked={gradePrintOptions.trend} onChange={event=>update({trend:event.target.checked})}/><span><b>내신 평균 등급 추이</b><span>학기별 평균을 꺾은선으로 비교합니다. 상승은 실선, 하락은 파선으로 표시합니다.</span></span></label>
            <label><input type="checkbox" checked={gradePrintOptions.mockChart} onChange={event=>update({mockChart:event.target.checked})}/><span><b>수능최저 충족표와 추이</b><span>모의고사 2합·3합·4합의 변화와 회차별 기준 충족 여부를 표시합니다.</span></span></label>
            <label><input type="checkbox" checked={gradePrintOptions.mock} onChange={event=>update({mock:event.target.checked})}/><span><b>모의고사 성적표</b><span>과목별 등급과 2합·3합·4합을 함께 표시합니다.</span></span></label>
        </div>
        <div className="grade-print-option-actions">
          <button type="button" onClick={()=>update(defaultReportSections)}>항목 전체 선택</button>
          <div>
            <button type="button" onClick={onClose}>취소</button>
            <button type="button" className="primary" disabled={blocked} onClick={print}>
              <Printer size={14}/>{!single && group ? included.length+"명 인쇄·PDF" : "인쇄·PDF"}
            </button>
          </div>
        </div>
      </section>
      <div ref={sheets} hidden>
        {!blocked && included.map(profile=><StudentGradePrintSheet key={profile.sid} {...profile}
          displaySemesterKeys={profile.availableSemesters} mockData={gdb.mockData}
          grade9Method={grade9Method} betaGroup={betaGroup} excludeArts={excludeArts} minimumMode={minimumMode} />)}
      </div>
    </dialog>
  </>;
}

function StudentGradeReport({ sid, gdb, mode = "both", studentInfo = null, reportLocation }) {
  const { mockData, admissionRows } = gdb;
  const profile = useMemo(() => studentReportProfile(sid, studentInfo, gdb), [sid, studentInfo, gdb]);
  const { grade:inferredGrade, classNumber:inferredClass, number:inferredNumber, studentName, entryYear,
    gradeSystem, subjectLists, hasAnyGrades, groups, displaySemesterKeys, availableSemesters, availableMockKeys } = profile;
  const enrolledBySid = React.useContext(EnrolledSubjectsContext);
  // 시간표 수강 과목을 학기별로 묶어 성적 시뮬레이터에 넘깁니다(성적이 아직 없는 학기만 자동 채움).
  const plannedBySemester = useMemo(() => {
    const out = {};
    (enrolledBySid?.[String(sid)] || []).forEach(item => {
      const key = String(item?.semesterKey || "");
      if (!SEMESTER_KEYS.includes(key) || !item?.subject) return;
      (out[key] = out[key] || []).push({ subject: item.subject, category: item.category || "", weeklyHours: item.weeklyHours || null });
    });
    return out;
  }, [enrolledBySid, sid]);
  const scopedAdmissionRows = useMemo(() => admissionItemsForGrade(admissionRows || [], inferredGrade), [admissionRows, inferredGrade]);
  const [requestedGradeScale, setRequestedGradeScale] = useState(null);
  const [grade9Method, setGrade9Method] = useState(DEFAULT_REPORT_METHOD);
  const [reportBetaGroup, setReportBetaGroup] = useState("전교과");
  const [reportPage, setReportPage] = useState(() => reportLocation?.current || "school");
  const paged = isNewUi() && showGradesForPaging(mode);
  const pageOn = key => !paged || reportPage === key;
  const wantsBeta = gradeSystem === 5 && grade9Method === "statistical" && requestedGradeScale !== 5;
  const { data:reportBetaData, status:reportBetaStatus, retry:retryReportBeta } = useReportBetaData(
    wantsBeta && hasAnyGrades && (pageOn("average") || pageOn("report"))
  );
  // 통계표를 불러올 때까지 실제로 표시하는 원등급과 선택 표시를 일치시킨다.
  const statisticalReportMode = wantsBeta && !!reportBetaData;
  const displayGradeScale = gradeSystem === 9 || statisticalReportMode || (!wantsBeta && requestedGradeScale === 9) ? 9 : 5;
  const displayGroups = useMemo(() => (
    statisticalReportMode
      ? statisticalReportGroups(groups, reportBetaData, reportBetaGroup)
      : groups
  ), [groups, statisticalReportMode, reportBetaData, reportBetaGroup]);
  const gradeDisplayLabel = displayGradeScale === 5
    ? "5등급제 원등급"
    : statisticalReportMode
      ? `통계 Beta 9등급 · ${reportBetaGroup}`
      : gradeSystem === 9 ? "9등급제 원등급" : "기존 환산 9등급";

  const [showGradePrintOptions, setShowGradePrintOptions] = useState(false);
  const [selSemKey, setSelSemKey] = useState(null);
  // 휴대폰 세로 화면: 내신은 과목 카드, 모의고사는 과목 칸으로(가로로 돌리면 PC 표)
  const isMobile = useIsMobile() && isNewUi();
  const [schoolCards, setSchoolCards] = useState(true);
  const [detail, setDetail] = useState(false);
  const trendTerms = availableSemesters.map(key=>({key,value:groups["전과목"]?.[gradeSystem===5?"perSemester5":"perSemester9"]?.[SEMESTER_KEYS.indexOf(key)]}));
  const v7Report = getUiMode() === "light-new" && !isMobile;
  const activeSemKey = selSemKey && availableSemesters.includes(selSemKey)
    ? selSemKey
    : availableSemesters[availableSemesters.length - 1];
  const activeSemSubjects = activeSemKey ? subjectLists[SEMESTER_KEYS.indexOf(activeSemKey)] : null;

  // 이 학년(입학연도)에 올라온 회차는 모두 보여 주고, 점수가 없는 회차는 '미응시'로 표시합니다.
  const mockTaken = key => !!cohortRecord(mockData, entryYear, key)?.students?.[sid];
  const [selMockKey, setSelMockKey] = useState(null);
  const activeMockKey = selMockKey && availableMockKeys.includes(selMockKey)
    ? selMockKey
    : availableMockKeys[availableMockKeys.length - 1];
  const mockGrades = activeMockKey ? cohortRecord(mockData, entryYear, activeMockKey)?.students?.[sid] || {} : {};
  const sums = useMemo(() => computeMockExamSums(mockGrades || {}), [mockGrades]);

  const overallAverage = gradeSystem === 5
    ? groups["전과목"]?.avg5 ?? null
    : groups["전과목"]?.avg9 ?? null;
  // 3순위(모평 선택·시뮬레이션): "수능 최저 도달 대학"도 위 모의고사 성적 카드에서 고른 회차
  // (activeMockKey/mockGrades)를 그대로 따라가도록 통일합니다. 예전에는 이 목록만 항상
  // "최신 회차"로 별도 계산해서, 위에서 다른 회차를 선택해도 최저 판정에는 반영되지 않았습니다.
  // 판정 자체도 evaluateStoredMinimum을 거쳐 1순위에서 통일한 안전장치(지원연도 일치·비고 확인 등)를 그대로 적용합니다.
  const reportMinimumStudent = useMemo(
    () => ({ admissionYear: admissionYearForGrade(inferredGrade), latestMockGrades: mockGrades }),
    [inferredGrade, mockGrades],
  );
  const matchedUniversities = useMemo(() => {
    const set = new Set();
    (scopedAdmissionRows || []).forEach(row => {
      if (!row.university) return;
      if (evaluateStoredMinimum(row, reportMinimumStudent).status === "satisfied") set.add(row.university);
    });
    return Array.from(set);
  }, [scopedAdmissionRows, reportMinimumStudent]);
  const comment = gradeAnalysisComment(overallAverage, sums.sum2, sums.sum3, sums.sum4, gradeSystem);

  // 교과별 그래프와 모의고사에서 각각 선택한 과목을 유지한다.
  const [trendTab, setTrendTab] = useState(() => (isNewUi() ? "insight" : "category"));
  // 새 UI: 성적 리포트를 한 화면에 길게 늘어놓지 않고 페이지(내신 → 평균 → 모의고사 → 리포트)로 나눠 봅니다.
  const REPORT_PAGES = [["school", "내신 성적", "학기별 과목 성적", BookOpen], ["average", "교과·계열 평균", "교과·조합 평균", BarChart3], ["mock", "모의고사", "회차별 등급·최저합", ClipboardCheck], ["report", "성적 리포트", "인사이트·시뮬레이터", TrendingUp]];
  const reportPageIndex = REPORT_PAGES.findIndex(([key]) => key === reportPage);
  const reportPagerRef = useRef(null);
  const goReportPage = key => {
    if (reportLocation) reportLocation.current = key;
    setReportPage(key);
    if (v7Report) setDetail(false);
    if (typeof window === "undefined") return;
    // 고정된 학년·학생 선택 줄의 실제 높이만큼 비워 두어 탭이 가려지지 않게 한다.
    const bar = document.querySelector(".kdn-app .kdn-work-bar");
    const offset = bar && getComputedStyle(bar).position === "sticky" ? bar.getBoundingClientRect().bottom + 12 : 80;
    const pagerTop = (reportPagerRef.current?.getBoundingClientRect().top || 0) + window.scrollY;
    window.scrollTo({ top: v7Report ? 0 : Math.max(0, pagerTop - offset), behavior: "auto" });
  };
  const [selectedCategoryTrend, setSelectedCategoryTrend] = useState("전과목");
  const [selectedMockSubject, setSelectedMockSubject] = useState("전과목 평균");

  // 중간에 빠진 학기는 선으로 잇지 않고, 아직 등록되지 않은 양 끝 학기는 제외한다.
  const trendKeys = availableSemesters.length
    ? displaySemesterKeys.slice(displaySemesterKeys.indexOf(availableSemesters[0]), displaySemesterKeys.indexOf(availableSemesters.at(-1)) + 1)
    : [];
  const semesterField = displayGradeScale === 9 ? "perSemester9" : "perSemester5";
  const categoryTrendValues = trendKeys.map(key => displayGroups[selectedCategoryTrend]?.[semesterField]?.[SEMESTER_KEYS.indexOf(key)] ?? null);
  const mockTrendValues = useMemo(() => {
    const isAverage = selectedMockSubject === "전과목 평균";
    const values = availableMockKeys.map(key => {
      const result = cohortRecord(mockData, entryYear, key)?.students?.[sid] || {};
      if (!isAverage) return asNumber(result[selectedMockSubject]);
      const valid = CORE_MOCK_SUBJECTS.map(subject => asNumber(result[subject])).filter(value => value != null);
      return valid.length ? Math.round((valid.reduce((sum, value) => sum + value, 0) / valid.length) * 100) / 100 : null;
    });
    return values;
  }, [availableMockKeys, mockData, sid, selectedMockSubject]);

  const showGrades = mode === "grades" || mode === "both";
  const showAdmission = mode === "admission" || mode === "both";
  const hasAnyData = hasAnyGrades || availableMockKeys.length > 0;

  const scaleSelector = gradeSystem === 5 && (
    <GradeScaleSelector value={displayGradeScale} onChange={setRequestedGradeScale}
      method={grade9Method} onMethodChange={setGrade9Method} betaGroup={reportBetaGroup}
      onBetaGroupChange={setReportBetaGroup} betaStatus={reportBetaStatus} defaultPending={wantsBeta && !reportBetaData}
      partial={statisticalReportMode && reportBetaMissing(displayGroups)} onRetry={retryReportBeta} />
  );
  const visibleTrend = !hasAnyGrades && trendTab !== "sim" ? "mock" : trendTab;
  const reportViews = [
    ["insight", "인사이트", Lightbulb], ["heatmap", "과목 × 학기", Grid3x3], ["sim", "성적 시뮬레이터", SlidersHorizontal],
    ["category", "교과별 그래프", LineChart], ["mock", "모의고사 추이", TrendingUp],
  ];
  const onReportKey = event => {
    const last = REPORT_PAGES.length - 1;
    const index = { ArrowRight: reportPageIndex === last ? 0 : reportPageIndex + 1, ArrowLeft: reportPageIndex ? reportPageIndex - 1 : last, Home: 0, End: last }[event.key];
    if (!Number.isInteger(index)) return;
    event.preventDefault();
    reportPagerRef.current.children[index].focus({ preventScroll: true });
    goReportPage(REPORT_PAGES[index][0]);
  };

  return (
    <div className="ln-report">
      {!isNewUi() && <StudentIdentityBanner
        sid={sid}
        name={studentName}
        grade={inferredGrade}
        classNumber={inferredClass}
        number={inferredNumber}
        entryYear={entryYear}
        gradeSystem={gradeSystem}
        actions={showGrades ? <button type="button" className="no-print" onClick={()=>setShowGradePrintOptions(true)} style={{display:"inline-flex",alignItems:"center",gap:6,border:"1px solid rgba(255,255,255,.5)",borderRadius:9,padding:"8px 11px",background:"rgba(255,255,255,.13)",color:"#fff",fontSize:11.5,fontWeight:900,cursor:"pointer",whiteSpace:"nowrap"}} title="학기별 내신과 모의고사 성적을 한 장으로 인쇄하거나 PDF로 저장합니다."><Printer size={14}/>성적표 인쇄·PDF</button> : null}
      />}
      {/* 새 UI: 위 학생 요약 카드에 전교과·모의 3합이 이미 있으므로, 여기서는 요약 카드에 없는 두 값만 한 줄로 */}
      {isNewUi() && showGrades && <ReportHeadBar
        facts={[
          { label: "국영수과 평균", value: gradeSystem === 5 ? groups["국영수과"]?.avg5 : groups["국영수과"]?.avg9, unit: "등급", title: "국어·영어·수학·과학 교과 평균" },
          { label: "수능최저 충족", value: matchedUniversities.length, unit: "곳", digits: 0, title: activeMockKey ? `${mockCalendarLabel(activeMockKey, entryYear)} 모의고사로 충족하는 대학` : "모의고사 성적 없음" },
        ]}
        onPrint={() => setShowGradePrintOptions(true)}
      />}
      {paged && hasAnyData && <div ref={reportPagerRef} className="rp-pages no-print" role="tablist" aria-label="성적 리포트 페이지" onKeyDown={onReportKey}>
        {REPORT_PAGES.map(([key, label, note, Icon]) => <button key={key} type="button" data-kdn-bare role="tab" title={note} tabIndex={reportPage === key ? 0 : -1} aria-selected={reportPage === key} onClick={() => goReportPage(key)}><Icon size={18} aria-hidden="true" /><b>{label}</b></button>)}
      </div>}
      {showGradePrintOptions && <GradeReportPrintDialog gdb={gdb} single={profile}
        initialGroup={reportBetaGroup}
        betaData={reportBetaData} onClose={()=>setShowGradePrintOptions(false)} />}

      {!hasAnyData && (
        <EmptyBox text="아직 등록된 성적 데이터가 없습니다. 관리자가 원본 데이터를 업로드하면 여기에 표시됩니다." />
      )}

      {pageOn("school") && showGrades && v7Report && activeSemSubjects && !detail && (
        <ReportSnapshot name={studentName} sid={sid} grade={inferredGrade} classNumber={inferredClass}
          scale={gradeSystem} overall={overallAverage} selected={activeSemKey} subjects={activeSemSubjects}
          terms={trendTerms}
          entryYear={entryYear} onSelect={setSelSemKey} onDetail={()=>setDetail(true)} onExam={()=>goReportPage("mock")} />
      )}
      {pageOn("school") && showGrades && isMobile && getUiMode()==="light-new" && activeSemSubjects && (
        <div className="no-print" style={{minWidth:0,marginBottom:12}}>
          <SchoolGradeTrend terms={trendTerms} keys={SEMESTER_KEYS} labels={SEMESTER_LABELS} scale={gradeSystem} selected={activeSemKey} onSelect={setSelSemKey} />
        </div>
      )}
      {pageOn("school") && showGrades && (!v7Report || !activeSemSubjects || detail) && (
        <div style={card}>
          {v7Report && detail && <button type="button" className="v7-return" onClick={()=>setDetail(false)}><ChevronLeft size={16} aria-hidden="true"/>요약 보기</button>}
          <SectionHeading
            title="내신 성적"
          />
          {!availableSemesters.length ? (
            <div style={{ fontSize: 12.5, color: "#a39d8c" }}>등록된 내신 성적이 없습니다.</div>
          ) : (
            <>
              <div className="v7-seg rp-seg" role="group" aria-label="학기">
                {availableSemesters.map(key => (
                  <button key={key} type="button" data-kdn-bare aria-pressed={activeSemKey === key} onClick={() => setSelSemKey(key)}>
                    {semesterCalendarLabel(key, entryYear)}
                  </button>
                ))}
              </div>
              {isMobile && <div className="kdm-viewtoggle" role="group" aria-label="내신 보기">
                <button type="button" data-kdn-bare aria-pressed={schoolCards} onClick={() => setSchoolCards(true)}>카드</button>
                <button type="button" data-kdn-bare aria-pressed={!schoolCards} onClick={() => setSchoolCards(false)}>표</button>
              </div>}
              {isMobile && schoolCards ? <MobileSubjectCards subjects={activeSemSubjects || []} gradeSystem={gradeSystem} /> : <>
              <div style={table.scroll}>
                <table className="kd-work-table rp-detail" style={{ ...table.base, ...gradeTable.base, minWidth: gradeSystem === 5 ? 785 : 690, tableLayout: "fixed" }}>
                  <colgroup>
                    <col style={{ width: 170 }} />
                    <col style={{ width: 82 }} />
                    <col style={{ width: 42 }} />
                    <col style={{ width: 54 }} />
                    <col style={{ width: 56 }} />
                    <col style={{ width: 78 }} />
                    {gradeSystem === 5 && <col style={{ width: 82 }} />}
                    <col style={{ width: 76 }} />
                    <col style={{ width: 62 }} />
                  </colgroup>
                  <thead>
                    <tr>
                      <th style={{ ...table.th, ...gradeTable.th }}>과목</th>
                      <th style={{ ...table.th, ...gradeTable.th }}>과목계열</th>
                      <th style={{ ...table.th, ...gradeTable.th }}>학점</th>
                      <th style={{ ...table.th, ...gradeTable.th }}>원점수</th>
                      <th style={{ ...table.th, ...gradeTable.th }}>성취도</th>
                      {gradeSystem === 5 ? (
                        <>
                          <th data-result style={{ ...table.th, ...gradeTable.th }}><span>석차등급</span><br /><span style={gradeTable.thSub}>(5등급제)</span></th>
                          <th data-result style={{ ...table.th, ...gradeTable.th }}><span>석차등급</span><br /><span style={gradeTable.thSub}>(9등급 환산)</span></th>
                        </>
                      ) : (
                        <th data-result style={{ ...table.th, ...gradeTable.th }}><span>석차등급</span><br /><span style={gradeTable.thSub}>(9등급제)</span></th>
                      )}
                      <th style={{ ...table.th, ...gradeTable.th }}>석차</th>
                      <th style={{ ...table.th, ...gradeTable.th }}>수강자수</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(activeSemSubjects || []).map((subject, index) => {
                      const meta = categoryMeta(subject.category, subject.subject);
                      const typeMeta = subjectTypeMeta(subject);
                      const sourceGrade = getSubjectGrade(subject);
                      const convertedGrade = sourceGrade == null ? null : Math.round(grade5to9(sourceGrade) * 100) / 100;
                      const score = subjectRawScore(subject);
                      const achievement = String(subject.achievement ?? "");
                      const rank = asNumber(subject.rank);
                      const classSize = asNumber(subject.classSize);
                      const topRate = rank != null && classSize ? Math.round((rank / classSize) * 1000) / 10 : null;
                      return (
                        <tr key={`${subject.subject}-${index}`} style={{ background: "#fff" }}>
                          <td style={{ ...table.tdLabel, ...gradeTable.subjectCell, background: "#fff", color: "#2b2620" }}>
                            <div style={gradeTable.subjectWrap}>
                              <span style={gradeTable.subjectName}>{subject.subject}</span>
                              <CourseTypeBadge meta={typeMeta} />
                            </div>
                          </td>
                          <td style={{ ...table.td, ...gradeTable.td }}><CategoryBadge category={meta.key} /></td>
                          <td style={{ ...table.td, ...gradeTable.td }}>{subject.credit}</td>
                          <td style={{ ...table.td, ...gradeTable.td }}>
                            <span style={{ fontWeight: score != null && score >= 90 ? 900 : 600, color: score != null && score >= 90 ? "#24613a" : "inherit" }}>
                              {formatRawScore(subject)}
                            </span>
                          </td>
                          <td style={{ ...table.td, ...gradeTable.td }}>
                            <span style={{ ...achievementPill.base, ...(achievement === "A" ? achievementPill.a : achievement === "B" ? achievementPill.b : achievementPill.default) }}>
                              {subject.achievement ?? "-"}
                            </span>
                          </td>
                          {sourceGrade == null ? (
                            <td style={{ ...table.td, ...gradeTable.td }} colSpan={gradeSystem === 5 ? 2 : 1}>
                              <span style={absoluteGradePill}>절대평가 과목</span>
                            </td>
                          ) : (
                            <>
                              <td style={{ ...table.td, ...gradeTable.td }}>
                                <GradeMark value={sourceGrade} scale={gradeSystem} />
                              </td>
                              {gradeSystem === 5 && (
                                <td style={{ ...table.td, ...gradeTable.td }}>
                                  <GradeMark value={convertedGrade} scale={9} />
                                </td>
                              )}
                            </>
                          )}
                          <td style={{ ...table.td, ...gradeTable.td }}>
                            <span style={{ fontWeight: topRate != null && topRate <= 10 ? 900 : 600, color: topRate != null && topRate <= 10 ? "#24613a" : "inherit" }}>
                              {subject.rank ?? "-"}
                            </span>
                            {topRate != null && topRate <= 10 && <div style={topBadge}>상위 {topRate}%</div>}
                          </td>
                          <td style={{ ...table.td, ...gradeTable.td }}>{subject.classSize ?? "-"}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              </>}
            </>
          )}
        </div>
      )}

      {paged && pageOn("average") && hasAnyData && !hasAnyGrades && <EmptyBox text="등록된 내신 성적이 없습니다." />}
      {pageOn("average") && showGrades && hasAnyGrades && (
        <section className="kdrp" aria-label="교과·계열 평균">
          {scaleSelector}
          <AverageComparison groups={displayGroups} displaySemesterKeys={displaySemesterKeys} latest={availableSemesters.at(-1)}
            gradeScale={displayGradeScale} entryYear={entryYear} />
        </section>
      )}

      {pageOn("mock") && showGrades && v7Report && activeMockKey && (
        <ExamSnapshot rounds={availableMockKeys} selected={activeMockKey} entryYear={entryYear}
          onSelect={setSelMockKey} sums={sums} record={key=>cohortRecord(mockData,entryYear,key)?.students?.[sid]} />
      )}
      {pageOn("mock") && showGrades && (!v7Report || !activeMockKey) && (
        <div style={card}>
          <SectionHeading
            title="모의고사 성적"
          />
          {!availableMockKeys.length ? (
            <div style={{ fontSize: 12.5, color: "#a39d8c" }}>등록된 모의고사 성적이 없습니다.</div>
          ) : (
            <>
              <div className="v7-seg rp-seg" role="group" aria-label="모의고사 회차">
                {availableMockKeys.map(key => (
                  <button key={key} type="button" data-kdn-bare aria-pressed={activeMockKey === key} onClick={() => setSelMockKey(key)}>
                    {mockCalendarLabel(key, entryYear)}{mockTaken(key) ? "" : " · 미응시"}
                  </button>
                ))}
              </div>
              {isMobile ? <div className="kdm-mock-tiles">{mockTaken(activeMockKey) ? MOCK_SUBJECTS.map(subject => <div key={subject} className={mockGrades[subject] === 1 ? "is-top" : ""}><small>{subject}</small><b>{mockGrades[subject] ?? "-"}</b></div>) : <p>미응시 — 이 회차 점수가 없어요</p>}</div> : <>
              <div style={table.scroll}>
                <table className="kd-work-table rp-detail" style={table.base}>
                  <thead><tr>{MOCK_SUBJECTS.map(subject => <th key={subject} style={table.th}>{subject}</th>)}</tr></thead>
                  <tbody>
                    {mockTaken(activeMockKey) ? <tr>
                      {MOCK_SUBJECTS.map(subject => (
                        <td key={subject} style={table.td}>
                          <GradeMark value={mockGrades[subject]} scale={9} />
                        </td>
                      ))}
                    </tr> : <tr><td colSpan={MOCK_SUBJECTS.length} style={{ ...table.td, padding: "14px 8px", color: "#9a493c", fontWeight: 800 }}>미응시 — 이 회차 점수가 없어요</td></tr>}
                  </tbody>
                </table>
              </div>
              </>}
              <MockSumCards sums={sums} />
            </>
          )}
        </div>
      )}


      {pageOn("report") && showGrades && hasAnyData && (
        <section className="kdrp" aria-label="성적 리포트 분석">
          <div className="rp-views" role="group" aria-label="성적 리포트 보기">
            {reportViews.map(([key, label, Icon]) => (
              <button key={key} type="button" data-kdn-bare aria-pressed={visibleTrend === key}
                disabled={key !== "mock" && !hasAnyGrades && key !== "sim"}
                onClick={() => setTrendTab(key)}><Icon size={17} aria-hidden="true" />{label}</button>
            ))}
          </div>
          {["insight", "category"].includes(visibleTrend) && scaleSelector}
          {visibleTrend === "insight" && <GradeInsights groups={displayGroups} groupField={semesterField} semesterKeys={trendKeys} allKeys={SEMESTER_KEYS}
            labels={trendKeys.map(key => semesterCalendarLabel(key, entryYear, true))} scale={displayGradeScale} gradeLabel={gradeDisplayLabel}
            overallAverage={displayGradeScale === 9 ? displayGroups["전과목"]?.avg9 : displayGroups["전과목"]?.avg5} />}
          {visibleTrend === "sim" && <GradeSimulator plannedBySemester={plannedBySemester} sid={sid} studentName={studentName} gradeSystem={gradeSystem} subjectLists={subjectLists} semesterKeys={SEMESTER_KEYS} labelOf={key => semesterCalendarLabel(key, entryYear)} />}
          {visibleTrend === "heatmap" && <GradeHeatmap subjectLists={subjectLists} semesterKeys={availableSemesters} allKeys={SEMESTER_KEYS}
            labels={availableSemesters.map(key => semesterCalendarLabel(key, entryYear, true))} gradeSystem={gradeSystem} groups={groups} groupField={gradeSystem === 9 ? "perSemester9" : "perSemester5"} />}

          {visibleTrend === "category" && (
            <ReportTrend title={`${selectedCategoryTrend} 평균 등급`} values={categoryTrendValues}
              labels={trendKeys.map(key => semesterCalendarLabel(key, entryYear, true))} scale={displayGradeScale}
              gradeLabel={gradeDisplayLabel} emptyText="선택한 교과의 내신 성적이 없습니다."
              choices={CATEGORY_TREND_OPTIONS} selected={selectedCategoryTrend} onSelect={setSelectedCategoryTrend} />
          )}
          {visibleTrend === "mock" && (
            <ReportTrend title={`${selectedMockSubject} 등급`} values={mockTrendValues}
              labels={availableMockKeys.map(key => mockCalendarLabel(key, entryYear, true))} scale={9}
              gradeLabel="모의고사 9등급제" emptyText="선택한 모의고사 성적이 없습니다."
              choices={MOCK_TREND_OPTIONS} selected={selectedMockSubject} onSelect={setSelectedMockSubject} />
          )}
        </section>
      )}

      {paged && hasAnyData && <div className="kdn-step-next no-print" style={{ marginBottom: 16 }}>
        {reportPageIndex > 0 ? <button type="button" className="kdn-step-prev" onClick={() => goReportPage(REPORT_PAGES[reportPageIndex - 1][0])}><ChevronLeft size={17} aria-hidden="true" />{REPORT_PAGES[reportPageIndex - 1][1]}</button> : <span />}
        <span style={{ flex: 1 }} />
        {reportPageIndex < REPORT_PAGES.length - 1 && <button type="button" onClick={() => goReportPage(REPORT_PAGES[reportPageIndex + 1][0])}>다음: {REPORT_PAGES[reportPageIndex + 1][1]}<ChevronRight size={17} aria-hidden="true" /></button>}
      </div>}
      {showAdmission && (
        <div style={card}>
          <SectionHeading
            title="수능 최저 도달 대학 (교과전형 기준)"
            description={activeMockKey ? `위에서 선택한 ${mockCalendarLabel(activeMockKey, entryYear)} 모의고사를 기준으로 판정했습니다. 다른 회차를 보려면 위 '모의고사 성적' 칩을 눌러 바꾸세요.` : "등록된 모의고사 성적이 없어 판정할 수 없습니다."}
          />
          <div style={{ fontSize: 13, color: matchedUniversities.length ? "#3d5c3a" : "#8a8578", lineHeight: 1.7 }}>
            {matchedUniversities.length ? matchedUniversities.join(", ") : "도달 대학 없음"}
          </div>
        </div>
      )}

      {showAdmission && (
        <div style={{ ...card, background: "#fff8e6", border: "1px solid #f0dca0" }}>
          <div style={{ fontWeight: 700, marginBottom: 6, color: "#8a6d1f" }}>성적 분석</div>
          <div style={{ fontSize: 13, color: "#5c4a12", lineHeight: 1.6 }}>{comment}</div>
        </div>
      )}
    </div>
  );
}


function universityKey(value) {
  return String(value || "")
    .normalize("NFKC")
    // 대학 지원 진단은 캠퍼스를 괄호로 표기하고, 과거 사례는 지역 열로 분리되는 경우가 많습니다.
    // 연결용 키에서는 괄호 속 캠퍼스·지역 표기를 제거하여 같은 학교로 묶습니다.
    .replace(/\([^)]*\)|\[[^\]]*\]|\{[^}]*\}/g, "")
    .replace(/여자대학교/g, "여대")
    .replace(/여자대학/g, "여대")
    .replace(/대학교/g, "대")
    .replace(/\s+(?:서울|세종|죽전|천안|글로컬|글로벌|메디컬|ERICA|WISE|와이즈|국제|경주)(?:캠퍼스|캠)?\s*$/gi, "")
    .replace(/(?:서울|세종|죽전|천안|글로컬|글로벌|메디컬|ERICA|국제|WISE|와이즈)캠퍼스/gi, "")
    .replace(/캠퍼스/g, "")
    .replace(/\s+/g, "")
    .replace(/[()\[\]{}·ㆍ.,_-]/g, "")
    .toLowerCase();
}


const ADMISSION_CAMPUS_ALIASES = ["서울","세종","글로컬","글로벌","메디컬","ERICA","WISE","와이즈","국제","죽전","천안","안성","수원","송도","미래","다빈치","용인","경주"];
const ADMISSION_MULTI_CAMPUS_BY_REGION = {
  건국대: { 서울:"서울", 충북:"글로컬" },
  고려대: { 서울:"서울", 세종:"세종" },
  가천대: { 경기:"글로벌", 인천:"메디컬" },
  경희대: { 서울:"서울", 경기:"국제" },
  단국대: { 경기:"죽전", 충남:"천안" },
  한양대: { 서울:"서울", 경기:"ERICA" },
  홍익대: { 서울:"서울", 세종:"세종" },
  중앙대: { 서울:"서울", 경기:"다빈치" },
  한국외국어대: { 서울:"서울", 경기:"글로벌" },
  연세대: { 서울:"서울", 강원:"미래" },
  성균관대: { 서울:"서울", 경기:"수원" },
  명지대: { 서울:"서울", 경기:"용인" },
  경기대: { 서울:"서울", 경기:"수원" },
  동국대: { 서울:"서울", 경북:"WISE", 경주:"WISE" },
};

const ADMISSION_CAMPUS_LOCATION_ALIASES = {
  가천대: { 성남:"글로벌", 인천:"메디컬", 글로벌:"글로벌", 메디컬:"메디컬" },
  한양대: { 서울:"서울", 안산:"ERICA", ERICA:"ERICA" },
  경희대: { 서울:"서울", 용인:"국제", 수원:"국제", 국제:"국제" },
  단국대: { 용인:"죽전", 죽전:"죽전", 천안:"천안" },
  경기대: { 서울:"서울", 수원:"수원" },
  명지대: { 서울:"서울", 용인:"용인" },
  동국대: { 서울:"서울", 경북:"WISE", 경주:"WISE", WISE:"WISE", 와이즈:"WISE" },
};
function canonicalAdmissionCampus(universityName, campus = "") {
  const raw = String(campus || "").trim();
  if (!raw) return "";
  const aliases = ADMISSION_CAMPUS_LOCATION_ALIASES[universityKey(universityName)] || {};
  if (/^(?:WISE|와이즈|경주)$/i.test(raw)) return "WISE";
  return aliases[raw] || aliases[raw.toUpperCase()] || (raw.toUpperCase() === "ERICA" ? "ERICA" : raw);
}
function normalizeAdmissionRegion(value) {
  const text = String(value || "").normalize("NFKC").replace(/특별시|광역시|특별자치시|특별자치도|도$/g, "").trim();
  if (!text || text === "미지정" || text === "공통") return "";
  const aliases = { 경기도:"경기", 충청남도:"충남", 충청북도:"충북", 전라남도:"전남", 전라북도:"전북", 경상남도:"경남", 경상북도:"경북", 제주도:"제주" };
  return aliases[text] || text;
}
function explicitAdmissionCampusLabel(value) {
  const source = String(value || "").normalize("NFKC");
  const bracket = source.match(/[（(\[]\s*([^）)\]]+)\s*[）)\]]/);
  const bracketValue = String(bracket?.[1] || "").replace(/캠퍼스|캠$/gi, "").trim();
  const mappedBracket = canonicalAdmissionCampus(source, bracketValue);
  if (bracketValue && (mappedBracket !== bracketValue || ADMISSION_CAMPUS_ALIASES.some(name => bracketValue.toUpperCase() === name.toUpperCase()) || /캠퍼스/i.test(String(bracket?.[1] || "")))) {
    return mappedBracket;
  }
  if (/\bWISE\b|와이즈/i.test(source)) return "WISE";
  const suffix = ADMISSION_CAMPUS_ALIASES.find(name => new RegExp(`${name}\\s*(?:캠퍼스|캠)`, "i").test(source));
  return suffix ? canonicalAdmissionCampus(source, suffix) : "";
}
function admissionCampusLabel(value, region = "") {
  const explicit = explicitAdmissionCampusLabel(value);
  if (explicit) return explicit;
  const base = universityKey(value);
  const regionKey = normalizeAdmissionRegion(region);
  const regionMap = ADMISSION_MULTI_CAMPUS_BY_REGION[base] || {};
  if (regionMap[regionKey]) return regionMap[regionKey];
  if (regionKey.includes("세종") && regionMap.세종) return regionMap.세종;
  if (regionKey.includes("대전") && regionMap.대전) return regionMap.대전;
  return "";
}
function normalizeUniversitySearchText(value) {
  return String(value || "").normalize("NFKC").replace(/대학교/g, "대").replace(/\s+/g, "").replace(/[·ㆍ.,_\-–—]/g, "").toLowerCase();
}
function admissionCaseCampusForItem(item) {
  const rawUniversity = String(item?.university || "").trim();
  const normalizedUniversity = String(item?.universityNormalized || "").trim();
  const rawExplicit = explicitAdmissionCampusLabel(rawUniversity);
  if (rawExplicit) return rawExplicit;

  // 원본 대학명에 캠퍼스가 없을 때는 지역 열을 우선합니다.
  // 과거 사례의 보조 대학명(대학2)이 잘못 ERICA로 정규화된 경우에도
  // 서울 지역 사례가 ERICA로 연결되지 않도록 합니다.
  const baseUniversity = universityNameWithoutCampus(rawUniversity || normalizedUniversity);
  const campusFromRegion = admissionCampusLabel(baseUniversity, item?.region);
  if (campusFromRegion) return campusFromRegion;

  const normalizedExplicit = explicitAdmissionCampusLabel(normalizedUniversity);
  if (normalizedExplicit) return normalizedExplicit;
  return admissionCampusLabel(normalizedUniversity || rawUniversity, item?.region);
}

function inferCampusAliasFromText(value) {
  const source = String(value || "").normalize("NFKC");
  const explicit = explicitAdmissionCampusLabel(source);
  if (explicit) return explicit;
  const found = ADMISSION_CAMPUS_ALIASES.find(name => new RegExp(`(?:^|[^가-힣A-Za-z])${name}(?:\\s*(?:캠퍼스|캠))?(?=$|[^가-힣A-Za-z])`, "i").test(source));
  return found ? (found.toUpperCase() === "ERICA" ? "ERICA" : found) : "";
}
function campusFromRegionForUniversity(universityName, region = "") {
  return admissionCampusLabel(universityName, region);
}
function regionForAdmissionCampus(universityName, campus = "", fallback = "미지정") {
  const base = universityKey(universityName);
  const map = ADMISSION_MULTI_CAMPUS_BY_REGION[base] || {};
  const match = Object.entries(map).find(([, value]) => String(value).toUpperCase() === String(campus).toUpperCase());
  if (!match) return fallback || "미지정";
  const region = match[0];
  if (["대전", "세종"].includes(region)) return "대전·세종";
  return region;
}
function singleCampusRegionForUniversity(entries = [], universityName = "") {
  const baseKey = universityKey(universityName);
  if (!baseKey || ADMISSION_MULTI_CAMPUS_BY_REGION[baseKey]) return "";
  const regions = Array.from(new Set((entries || [])
    .filter(item => universityKey(typeof item === "string" ? item : item?.name || item?.university) === baseKey)
    .map(item => normalizeAdmissionRegion(typeof item === "string" ? "" : item?.region))
    .filter(Boolean)));
  if (regions.length !== 1) return "";
  return regions[0];
}
function universityNameWithoutCampus(universityName) {
  return String(universityName || "").replace(/\([^)]*\)|\[[^\]]*\]|\{[^}]*\}/g, "").replace(/\s*(?:서울|세종|글로컬|글로벌|메디컬|ERICA|WISE|와이즈|국제|죽전|천안|안성|수원|송도|미래|다빈치|용인|경주)\s*(?:캠퍼스|캠)$/i, "").trim();
}
function universityNameWithCampus(universityName, campus = "") {
  const name = canonicalAdmissionUniversityBase(universityName);
  if (!name || !campus) return name;
  return `${name}(${campus})`;
}
function resolveAdmissionDocumentIdentity(fileName, knownEntries = [], manualUniversity = "", manualRegion = "미지정") {
  const fileCampus = inferCampusAliasFromText(fileName);
  const inferredUniversity = inferUniversityFromFileName(fileName, knownEntries);
  const inferredEntry = (knownEntries || []).map(item => (
    typeof item === "string" ? { name: item, region: "미지정" } : { name: item?.name || item?.university || "", region: item?.region || "미지정" }
  )).find(item => item.name && universityDocumentKey(item.name,item.region) === universityDocumentKey(inferredUniversity,item.region))
    || (knownEntries || []).map(item => (typeof item === "string" ? { name:item,region:"미지정" } : {name:item?.name||item?.university||"",region:item?.region||"미지정"})).find(item => item.name && universityKey(item.name) === universityKey(inferredUniversity));
  const inferredKnown = Boolean(inferredEntry);
  const baseUniversity = resolveKnownUniversityBaseName((inferredKnown ? inferredUniversity : manualUniversity) || inferredUniversity || "대학명 확인 필요", knownEntries);
  const baseCampus = fileCampus || admissionCampusLabel(inferredUniversity, inferRegionFromFileName(fileName, inferredEntry?.region || "")) || admissionCampusLabel(baseUniversity, manualRegion);
  const university = universityNameWithCampus(baseUniversity, baseCampus);
  const singleCampusRegion = singleCampusRegionForUniversity(knownEntries, baseUniversity);
  const regionFromFile = inferRegionFromFileName(fileName, "");
  const fileHasLocation = Boolean(fileCampus || (regionFromFile && regionFromFile !== "미지정"));
  const region = fileHasLocation
    ? regionForAdmissionCampus(university, baseCampus, regionFromFile || inferredEntry?.region || "미지정")
    : (manualRegion && manualRegion !== "미지정"
      ? manualRegion
      : regionForAdmissionCampus(university, baseCampus, singleCampusRegion || inferredEntry?.region || "미지정"));
  return { university, campus: baseCampus, region: region || "미지정" };
}
function universityDocumentKey(value, region = "", campus = "") {
  return `${universityKey(value)}|${campus || admissionCampusLabel(value, region)}`;
}
function admissionItemCampus(item) {
  const university = item?.university || item?.name || "";
  const campus = item?.campus || admissionCampusLabel(university, item?.region) || "";
  return canonicalAdmissionCampus(university, campus);
}
function buildAdmissionDocumentIndex(documents = []) {
  const base = new Map();
  documents.forEach(item => {
    const baseKey = universityKey(item?.university);
    if (!baseKey) return;
    if (!base.has(baseKey)) base.set(baseKey, []);
    base.get(baseKey).push(item);
  });
  base.forEach(items => items.sort((a,b)=>String(b.updatedAt||"").localeCompare(String(a.updatedAt||""))));
  return { base };
}
function admissionDocumentsForRow(index, row) {
  const baseItems = index?.base?.get(universityKey(row?.university || row?.name)) || [];
  if (!baseItems.length) return [];
  const rowUniversity = row?.university || row?.name;
  const rowCampus = admissionCampusLabel(rowUniversity, row?.region);
  if (rowCampus) return baseItems.filter(item => admissionItemCampus(item) === rowCampus);
  const noCampus = baseItems.filter(item => !admissionItemCampus(item));
  if (noCampus.length) return noCampus;
  // 전형표가 대학 단위로 통합되어 있고 자료만 캠퍼스별인 경우(예: 명지대),
  // 캠퍼스 자료를 모두 해당 대학 행에 연결해 추가 대학 자료로 중복 노출하지 않습니다.
  return baseItems;
}
function admissionDocumentMatchesRow(docItem, row) {
  if (universityKey(docItem?.university) !== universityKey(row?.university || row?.name)) return false;
  const docCampus = admissionItemCampus(docItem);
  const rowCampus = admissionCampusLabel(row?.university || row?.name, row?.region);
  if (docCampus && rowCampus) return docCampus === rowCampus;
  return !docCampus || !rowCampus;
}
function admissionCaseItemsForRow(caseIndex, row) {
  const baseItems = caseIndex?.get(universityKey(row?.university)) || [];
  if (!baseItems.length) return [];
  const rowCampus = admissionCampusLabel(row?.university, row?.region);
  if (rowCampus) return baseItems.filter(item => admissionCaseCampusForItem(item) === rowCampus);
  const noCampus = baseItems.filter(item => !admissionCaseCampusForItem(item));
  if (noCampus.length) return noCampus;
  const groups = new Set(baseItems.map(item => admissionCaseCampusForItem(item)).filter(Boolean));
  return groups.size <= 1 ? baseItems : [];
}
function admissionCaseFocusUniversity(row) {
  const campus = admissionCampusLabel(row?.university, row?.region);
  if (!campus || explicitAdmissionCampusLabel(row?.university)) return row?.university || "";
  return `${row?.university || ""}(${campus})`;
}
function normalizeAdmissionCaseDepartment(value) {
  return String(value || "").normalize("NFKC").toLowerCase()
    .replace(/\([^)]*\)|\[[^\]]*\]/g, "")
    .replace(/(?:학과|학부|전공|계열|과정|트랙|6년제)/g, "")
    .replace(/[\s·ㆍ_\-–—/]+/g, "").trim();
}
function admissionCaseDepartmentMatches(value, target) {
  const left = normalizeAdmissionCaseDepartment(value);
  const right = normalizeAdmissionCaseDepartment(target);
  if (!right) return true;
  return Boolean(left) && (left === right || left.includes(right) || right.includes(left));
}
function normalizeAdmissionCaseType(value) {
  return String(value || "").normalize("NFKC").toLowerCase()
    .replace(/학생부|전형|일반|학교장|추천자|추천/g, "")
    .replace(/[\s·ㆍ_\-–—/()[\]{}]+/g, "").trim();
}
function admissionCaseTypeMatches(item, target) {
  const right = normalizeAdmissionCaseType(target);
  if (!right) return true;
  const left = normalizeAdmissionCaseType(`${item?.admissionType || ""} ${item?.detailType || ""}`);
  return Boolean(left) && (left.includes(right) || right.includes(left));
}
function admissionCaseLinkForRow(caseIndex, row) {
  const universityItems = admissionCaseItemsForRow(caseIndex, row);
  if (!universityItems.length) return { count: 0, scope: "none", label: "광덕고 사례", university: admissionCaseFocusUniversity(row), department: "", admissionType: "" };
  const departmentItems = row?.department ? universityItems.filter(item => admissionCaseDepartmentMatches(item?.department, row.department)) : universityItems;
  const exactItems = row?.track ? departmentItems.filter(item => admissionCaseTypeMatches(item, row.track)) : departmentItems;
  if (exactItems.length) return { count: exactItems.length, scope: "exact", label: "광덕고 전형", university: admissionCaseFocusUniversity(row), department: row?.department || "", admissionType: row?.track || "" };
  if (departmentItems.length) return { count: departmentItems.length, scope: "department", label: "광덕고 학과", university: admissionCaseFocusUniversity(row), department: row?.department || "", admissionType: "" };
  return { count: universityItems.length, scope: "university", label: "광덕고 대학", university: admissionCaseFocusUniversity(row), department: "", admissionType: "" };
}
function favoriteCampusForItem(item) {
  const university = String(item?.university || "").trim();
  // 과거 즐겨찾기에 `단일`/`공통`으로 저장된 값은 실제 캠퍼스 정보가 아니므로
  // 대학명 또는 지역에서 다시 판별합니다. (예: 동국대(WISE), 동국대 + 경북)
  const explicit = explicitAdmissionCampusLabel(university);
  if (explicit) return explicit;
  const stored = String(item?.campus || "").trim();
  if (stored && !["단일", "공통", "미지정"].includes(stored)) return canonicalAdmissionCampus(university, stored);
  return admissionCampusLabel(university, item?.region) || "";
}
function favoriteSemanticKey(item) {
  const scope = item?.favoriteKind === "개별사례" || item?.caseId ? `case:${String(item?.caseId || "")}` : "group";
  // 출처가 달라도 같은 대학·캠퍼스·학과는 하나의 관심 대학 묶음으로 관리합니다.
  const admissionType = String(item?.admissionType || "").replace(/수시NAVI\s*Beta/gi, "").trim();
  return [universityDocumentKey(item?.university, item?.region, favoriteCampusForItem(item)), String(item?.department || "전체").trim(), admissionType, scope].join("|");
}


function normalizeReflectionText(value) {
  const text = String(value ?? "").trim();
  if (!text || text === "-") return "";
  return text
    .replace(/[\r\n]+/g, " + ")
    .replace(/[·,;/]+/g, " + ")
    .replace(/\s*\+\s*/g, " + ")
    .replace(/(\d)\s*%/g, "$1%")
    .replace(/\s+/g, " ")
    .replace(/(?:\s*\+\s*){2,}/g, " + ")
    .replace(/^\s*\+|\+\s*$/g, "")
    .trim();
}

function extractReflectionFromNote(note) {
  const text = String(note ?? "");
  if (!text) return "";
  const match = text.match(/(?:학생부\s*)?교과\s*\d+(?:\.\d+)?\s*%(?:\s*(?:\+|,|·|\/|및)\s*(?:출결|면접|서류|학생부|비교과|추천|봉사)\s*\d+(?:\.\d+)?\s*%)*/i);
  return normalizeReflectionText(match?.[0] || "");
}

function admissionReflectionText(row) {
  const explicit = row?.reflection || row?.courseReflection || row?.reflectionRatio || row?.subjectReflection || row?.studentRecordRatio || row?.evaluationRatio || "";
  return normalizeReflectionText(explicit) || extractReflectionFromNote(row?.note);
}


function AdmissionReflectionBadge({ value }) {
  const parts = normalizeReflectionText(value)
    .split(/\s*\+\s*/)
    .map(part => part.trim())
    .filter(Boolean);
  if (!parts.length) return null;
  return (
    <span className="reflection-badge" style={reflectionBadge} title={normalizeReflectionText(value)}>
      {parts.map((part, index) => (
        <span key={`${part}-${index}`} style={reflectionBadgeLine}>
          {index > 0 && <span style={reflectionBadgePlus}>＋</span>}
          <span>{part}</span>
        </span>
      ))}
    </span>
  );
}

function admissionSpecialNote(row, reflection) {
  const note = String(row?.note ?? "").trim();
  if (!note || !reflection || row?.reflection || row?.courseReflection || row?.reflectionRatio || row?.subjectReflection) return note;
  const extracted = extractReflectionFromNote(note);
  if (!extracted) return note;
  return note
    .replace(/(?:학생부\s*)?교과\s*\d+(?:\.\d+)?\s*%(?:\s*(?:\+|,|·|\/|및)\s*(?:출결|면접|서류|학생부|비교과|추천|봉사)\s*\d+(?:\.\d+)?\s*%)*/i, "")
    .replace(/^[\s:·,;+-]+|[\s:·,;+-]+$/g, "")
    .trim();
}

function percentPart(label, value) {
  if (value === null || value === undefined || value === "") return "";
  const raw = String(value).trim();
  if (!raw || raw === "-") return "";
  const numeric = Number(raw.replace(/%/g, ""));
  if (Number.isFinite(numeric)) {
    const percent = numeric > 0 && numeric <= 1 ? numeric * 100 : numeric;
    return `${label} ${Number.isInteger(percent) ? percent : Number(percent.toFixed(1))}%`;
  }
  return `${label} ${raw.includes("%") ? raw : `${raw}%`}`;
}


const ADMISSION_SUBJECT_LABELS = {
  국어: "국",
  수학: "수",
  영어: "영",
  통합사회: "사",
  통합과학: "과",
  한국사: "한",
};

function admissionSubjectGroupLabel(group) {
  const labels = (group?.subjects || []).map(subject => ADMISSION_SUBJECT_LABELS[subject] || subject);
  if (!labels.length) return "";
  if (group.type === "choice") return `${labels.join("/")} 택1`;
  return labels[0];
}

function admissionSubjectRuleText(value) {
  return parseAdmissionSubjectGroups(String(value||'').replace(/\|/g,',').replace(/사\s*\/\s*과/g,'(사,과)'))
    .map(admissionSubjectGroupLabel)
    .filter(Boolean)
    .join(" · ");
}

function AdmissionSubjectRule({ value }) {
  const text = admissionSubjectRuleText(value);
  if (!text) return null;
  return (
    <span style={subjectRule.text} title={String(value || "")}>
      {text}
    </span>
  );
}

function splitAdmissionSpecialNote(value) {
  const text = String(value || "").replace(/\r/g, "").trim();
  if (!text) return [];
  return text
    .replace(/\s*(<[^>]+>\s*:)/g, "\n$1")
    .replace(/\s+(?=(?:수능\s*최저|지역균형전형|학교장추천|추천인재|교과우수|진로\/?융합\s*선택|성취도|석차등급)\s*:)/g, "\n")
    .replace(/[;；]\s*/g, "\n")
    .split(/\n+/)
    .map(part => part.trim())
    .filter(Boolean);
}

function AdmissionSpecialNote({ value }) {
  const parts = splitAdmissionSpecialNote(value);
  if (!parts.length) return null;
  return (
    <div style={specialNoteStyle.box} title={String(value || "")}>
      {parts.map((part, index) => {
        const match = part.match(/^([^:：]{1,24})[:：]\s*(.+)$/);
        return (
          <div key={`${part}-${index}`} style={specialNoteStyle.row}>
            <span style={specialNoteStyle.bullet}>•</span>
            <span>
              {match ? <><b style={specialNoteStyle.label}>{match[1].trim()}</b><span>{match[2].trim()}</span></> : part}
            </span>
          </div>
        );
      })}
    </div>
  );
}

function splitAdmissionDetailLabel(value) {
  const text = String(value || "").trim();
  if (!text) return [];

  const manualBreaks = [
    [/학생부교과\s*우수자/g, "학생부교과\n우수자"],
    [/학생부교과\s*전형/g, "학생부교과\n전형"],
    [/학교장추천\s*(전형|자)/g, "학교장추천\n$1"],
    [/지역균형\s*(전형|선발)/g, "지역균형\n$1"],
    [/교과우수\s*(전형|자)/g, "교과우수\n$1"],
  ];

  let formatted = text;
  manualBreaks.forEach(([pattern, replacement]) => {
    formatted = formatted.replace(pattern, replacement);
  });

  if (!formatted.includes("\n") && formatted.length >= 8) {
    const suffixMatch = formatted.match(/^(.{4,}?)(우수자|추천자|전형|선발)$/);
    if (suffixMatch) formatted = `${suffixMatch[1]}\n${suffixMatch[2]}`;
  }

  return formatted.split(/\n+/).map(part => part.trim()).filter(Boolean);
}

function AdmissionDetailText({ department, track }) {
  const departmentText = String(department || "").trim();
  const trackText = String(track || "").trim();
  const primary = departmentText || trackText || "전체 모집단위";
  const secondary = departmentText && trackText && trackText !== departmentText ? trackText : "";
  return (
    <div style={admissionTable.detailStack}>
      <span style={admissionTable.detailLine}>{primary}</span>
      {secondary && <span style={admissionTable.trackLine}>{secondary}</span>}
    </div>
  );
}

const CURRICULUM_METHOD_FIELDS = [
  ["commonSubjectMethod", "공통과목"],
  ["generalElectiveMethod", "일반선택"],
  ["careerElectiveMethod", "진로선택"],
  ["convergenceElectiveMethod", "융합선택"],
];

function normalizeCurriculumMethod(value) {
  const original = String(value ?? "").trim();
  const raw = original.replace(/\s+/g, "").replace(/[·ㆍ]/g, "+");
  if (!raw || raw === "-" || /^(해당없음|없음|미입력)$/.test(raw)) return "미입력";
  if (/미반영|반영안함|반영하지않/.test(raw)) return "미반영";
  if (/정성/.test(raw)) return "정성평가";
  const hasRank = /석차|등급/.test(raw);
  const hasAchievement = /성취/.test(raw);
  if (hasRank && hasAchievement) return "석차등급+성취도";
  if (hasRank) return "석차등급";
  if (hasAchievement) return "성취도";
  return original;
}

function curriculumMethodMeta(value) {
  const normalized = normalizeCurriculumMethod(value);
  if (normalized === "석차등급") return { key: "rank", label: "석차등급", style: curriculumMethodBadge.rank };
  if (normalized === "성취도") return { key: "achievement", label: "성취도", style: curriculumMethodBadge.achievement };
  if (normalized === "석차등급+성취도") return { key: "mixed", label: "석차등급+성취도", style: curriculumMethodBadge.mixed };
  if (normalized === "정성평가") return { key: "qualitative", label: "정성평가", style: curriculumMethodBadge.qualitative };
  if (normalized === "미반영") return { key: "excluded", label: "미반영", style: curriculumMethodBadge.excluded };
  if (normalized === "미입력") return { key: "empty", label: "-", style: curriculumMethodBadge.empty };
  return { key: "other", label: normalized, style: curriculumMethodBadge.other };
}

function CurriculumMethodBadge({ value }) {
  const meta = curriculumMethodMeta(value);
  const lines = meta.key === "mixed" ? ["석차등급", "＋ 성취도"] : [meta.label];
  return (
    <span style={{ ...curriculumMethodBadge.base, ...meta.style }} title={String(value || meta.label)}>
      {lines.map((line, index) => <span key={`${line}-${index}`} style={curriculumMethodBadge.line}>{line}</span>)}
    </span>
  );
}

function admissionMinimumText(result) {
  if (result?.ruleType === "each") return `${result.count}개 각 ${result.threshold}등급`;
  return `${result?.count}합 ${result?.threshold}`;
}

function admissionStudentResultText(result) {
  if (result?.ruleType === "each") {
    const grades = Array.isArray(result.studentGrades) ? result.studentGrades : (result.selectedSubjects||[]).map(item=>`${item.name} ${item.grade}`);
    return grades.length ? grades.join(" · ") : "";
  }
  return result?.studentSum == null ? "" : `${result.count}합 ${result.studentSum}`;
}

const ACHIEVEMENT_LEVEL = { A: 1, B: 2, C: 3, D: 4, E: 5 };

function achievementLabel(value) {
  const label = String(value || "").trim().toUpperCase();
  return ACHIEVEMENT_LEVEL[label] ? label : null;
}

function buildStudentAchievementAnalysis(semesterRecords, gradeSystem) {
  const entries = (semesterRecords || []).flatMap((record, semesterIndex) => (record?.subjects || []).map(subject => {
    const achievement = achievementLabel(subject.achievement);
    const rankGrade = getSubjectGrade(subject);
    const subjectType = inferSubjectType(subject.subject, subject.subjectType);
    return {
      ...subject,
      semesterKey: SEMESTER_KEYS[semesterIndex],
      achievement,
      achievementLevel: achievement ? ACHIEVEMENT_LEVEL[achievement] : null,
      rankGrade: asNumber(rankGrade),
      subjectType,
    };
  })).filter(item => item.achievement);

  const comparable = Number(gradeSystem) === 5
    ? entries.filter(item => item.rankGrade != null && item.rankGrade >= 1 && item.rankGrade <= 5)
    : [];
  const lowerThanRank = comparable.filter(item => item.achievementLevel > item.rankGrade);
  const higherThanRank = comparable.filter(item => item.achievementLevel < item.rankGrade);
  const aligned = comparable.filter(item => item.achievementLevel === item.rankGrade);
  const absolute = entries.filter(item => item.rankGrade == null);

  const byType = {};
  ["공통과목", "일반선택", "진로선택", "융합선택", "기타"].forEach(type => {
    const items = entries.filter(item => item.subjectType === type);
    byType[type] = {
      items,
      total: items.length,
      a: items.filter(item => item.achievement === "A").length,
      belowB: items.filter(item => ["C", "D", "E"].includes(item.achievement)).length,
    };
  });

  return { entries, comparable, lowerThanRank, higherThanRank, aligned, absolute, byType };
}

function compactSubjectExamples(items, limit = 3) {
  return (items || []).slice(0, limit).map(item => `${item.subject}(${item.rankGrade ?? "-"}등급·${item.achievement})`).join(", ");
}

function AchievementGuidancePanel({ analysis, universityCounts, gradeSystem }) {
  const lower = analysis?.lowerThanRank || [];
  const higher = analysis?.higherThanRank || [];
  const career = analysis?.byType?.["진로선택"] || { total: 0, a: 0, belowB: 0 };
  const convergence = analysis?.byType?.["융합선택"] || { total: 0, a: 0, belowB: 0 };
  const hasAchievement = (analysis?.entries || []).length > 0;

  let headline = "성취도 자료가 입력되면 석차등급과의 균형을 분석합니다.";
  let tone = achievementAdvice.neutral;
  if (hasAchievement && Number(gradeSystem) !== 5) {
    headline = "성취도와 선택과목 유형을 중심으로 관리 상태를 확인하세요.";
  } else if (lower.length) {
    headline = `석차등급보다 성취도가 낮은 과목이 ${lower.length}개 있어 성취도 관리가 필요합니다.`;
    tone = achievementAdvice.warning;
  } else if (higher.length) {
    headline = `석차등급보다 성취도가 높은 과목이 ${higher.length}개 있어 일부 대학 반영 방식에서 유리할 수 있습니다.`;
    tone = achievementAdvice.positive;
  } else if (hasAchievement) {
    headline = "석차등급과 성취도가 전반적으로 균형을 이루고 있습니다.";
    tone = achievementAdvice.positive;
  }

  return (
    <div style={{ ...achievementAdvice.box, ...tone }}>
      <div style={achievementAdvice.header}>
        <div>
          <div style={achievementAdvice.eyebrow}>학생 성취도 분석</div>
          <div style={achievementAdvice.title}>{headline}</div>
        </div>
        <div style={achievementAdvice.countBadge}>성취도 반영 대학 {universityCounts?.achievementUniversities || 0}개</div>
      </div>
      <div style={achievementAdvice.metrics}>
        <span style={achievementAdvice.metric}>등급보다 낮음 <b>{lower.length}</b></span>
        <span style={achievementAdvice.metric}>등급보다 높음 <b>{higher.length}</b></span>
        <span style={achievementAdvice.metric}>진로선택 A <b>{career.a}/{career.total}</b></span>
        <span style={achievementAdvice.metric}>융합선택 A <b>{convergence.a}/{convergence.total}</b></span>
      </div>
      <div style={achievementAdvice.comments}>
        {lower.length > 0 && (
          <div><b>관리 필요:</b> {compactSubjectExamples(lower)}{lower.length > 3 ? ` 외 ${lower.length - 3}개` : ""}. 석차등급과 성취도를 함께 반영하는 대학에서 불리할 수 있으므로 성취도 보완이 필요합니다.</div>
        )}
        {higher.length > 0 && (
          <div><b>강점 활용:</b> {compactSubjectExamples(higher)}{higher.length > 3 ? ` 외 ${higher.length - 3}개` : ""}. 석차등급과 성취도 중 우수한 결과를 활용하는 대학에서 유리할 수 있으나, 선택의 폭을 넓히려면 석차등급 관리도 함께 필요합니다.</div>
        )}
        {career.total > 0 && <div><b>진로선택:</b> A 비율 {Math.round((career.a / career.total) * 100)}%{career.belowB ? ` · C 이하 ${career.belowB}개 과목은 우선 관리하세요.` : " · 현재 성취도 흐름이 양호합니다."}</div>}
        {convergence.total > 0 && <div><b>융합선택:</b> A 비율 {Math.round((convergence.a / convergence.total) * 100)}%{convergence.belowB ? ` · C 이하 ${convergence.belowB}개 과목은 정성평가 대학 지원 시 점검이 필요합니다.` : " · 정성평가 자료로 활용하기 좋습니다."}</div>}
        {!hasAchievement && <div>내신 성적표의 성취도(A~E)를 등록하면 과목 유형별 관리 코멘트가 자동으로 생성됩니다.</div>}
      </div>
    </div>
  );
}

function admissionDocumentType(docItem) {
  return docItem?.documentType === "reflection" ? "reflection" : "guide";
}

export function StudentAdmissionView({ sid, gdb, studentInfo = null, favorites = [], onToggleFavorite, onOpenCases, focusUniversity = "", onBackToConsultation, onClearFocus }) {
  const { semesterData, mockData, admissionRows = [], admissionDocs = [], studentAccounts, cohortSettings } = gdb;
  const legacySemesterRecords = WORK_YEAR > FIRST_YEAR ? [] : SEMESTER_KEYS.map(key => semesterData[key]?.students?.[sid] || null);
  const legacyLatestSemesterRecord = legacySemesterRecords.slice().reverse().find(Boolean) || null;
  const metaRecord = Array.isArray(studentAccounts)
    ? studentAccounts.find(student => String(student.id) === String(sid))
    : studentAccounts?.[sid];
  const initialEntryYear = inferEntryYear({ studentInfo, metaRecord, sid, latestSemesterRecord: legacyLatestSemesterRecord, cohortSettings });
  const semesterRecords = SEMESTER_KEYS.map(key => semesterStudentRecord(semesterData, initialEntryYear, key, sid));
  const latestSemesterRecord = semesterRecords.slice().reverse().find(Boolean) || legacyLatestSemesterRecord;
  const inferredGrade = asNumber(studentInfo?.grade)
    ?? asNumber(String(sid || "").charAt(0))
    ?? asNumber(latestSemesterRecord?.grade ?? metaRecord?.grade)
    ?? 1;
  const inferredClass = studentInfo?.class ?? latestSemesterRecord?.class ?? metaRecord?.class ?? asNumber(String(sid || "").slice(1, 3));
  const inferredNumber = studentInfo?.number ?? latestSemesterRecord?.number ?? metaRecord?.number ?? asNumber(String(sid || "").slice(3, 5));
  const studentName = studentInfo?.name ?? latestSemesterRecord?.name ?? metaRecord?.name ?? "";
  const scopedAdmissionRows = useMemo(() => admissionItemsForGrade(admissionRows || [], inferredGrade), [admissionRows, inferredGrade]);
  const scopedAdmissionDocs = useMemo(() => admissionItemsForGrade(admissionDocs || [], inferredGrade), [admissionDocs, inferredGrade]);
  const entryYear = initialEntryYear;
  const gradeSystem = entryYear >= 2025 ? 5 : 9;
  const achievementAnalysis = useMemo(
    () => buildStudentAchievementAnalysis(semesterRecords, gradeSystem),
    [semesterData, sid, gradeSystem], // eslint-disable-line react-hooks/exhaustive-deps
  );

  // 3순위(모평 선택·시뮬레이션): 최신 회차뿐 아니라 학생이 응시한 모든 회차를 나열해 사용자가
  // 판정 기준 회차를 직접 고를 수 있게 합니다. 기본값은 그대로 최신 회차입니다.
  const availableMockExams = useMemo(() => MOCK_MONTH_KEYS.map(key => {
    const grades = cohortRecord(mockData, entryYear, key)?.students?.[sid] || null;
    if (!grades) return null;
    return { key, label: mockCalendarLabel(key, entryYear), grades };
  }).filter(Boolean), [mockData, entryYear, sid]);
  const [selectedMockKey, setSelectedMockKey] = useState(null);
  const activeMockExam = (selectedMockKey && availableMockExams.find(exam => exam.key === selectedMockKey))
    || availableMockExams[availableMockExams.length - 1]
    || null;
  const latestMockKey = activeMockExam?.key || null;
  const latestMockGrades = activeMockExam?.grades || {};
  const latestSums = useMemo(() => computeMockExamSums(latestMockGrades || {}), [latestMockGrades]);
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [regionFilter, setRegionFilter] = useState("all");
  const [fieldFilters, setFieldFilters] = useState([]);
  const [requirementFilter, setRequirementFilter] = useState("all");
  const [admissionViewMode, setAdmissionViewMode] = useState("mock");
  const [admissionTableView, setAdmissionTableView] = useState("focus");
  useEffect(() => {
    if (focusUniversity) setQuery(String(focusUniversity).replace(/\([^)]*\)|\[[^\]]*\]/g, "").trim());
  }, [focusUniversity]);

  const admissionDocumentIndex = useMemo(() => buildAdmissionDocumentIndex(scopedAdmissionDocs), [scopedAdmissionDocs]);

  // 1순위: 이 화면의 최저 판정도 SusiNaviBeta·대학비교표와 동일한 evaluateStoredMinimum을 거칩니다.
  // (기존에는 evaluateAdmissionRequirement를 직접 호출해 지원연도 확인·비고 확인 등
  //  evaluateStoredMinimum의 안전장치 없이 판정될 수 있었습니다.)
  const minimumStudent = useMemo(
    () => ({ admissionYear: admissionYearForGrade(inferredGrade), latestMockGrades, minimumCatalogRows:normalizeMinimumCatalog(gdb.minimumCatalog?.rows||minimumCatalogSeed) }),
    [inferredGrade, latestMockGrades, gdb.minimumCatalog],
  );
  const evaluatedRows = useMemo(() => scopedAdmissionRows.map((row, index) => {
    const fields=admissionFieldTags(row).filter(x=>['인문','자연','예체능'].includes(x));
    const linked=resolveAdmissionMinimum({...row,field:fields.length===1?fields[0]:row.field},minimumStudent);
    const evaluation = linked.evaluation;
    const minimumSource=linked.minimum||row;
    // 4번 요청: 미충족 전형에 한해 "어느 과목을 몇 등급 올리면 충족되는지" 미리 계산합니다.
    const improvementAdvice = evaluation.status === "unsatisfied" ? minimumImprovementAdvice(minimumSource, minimumStudent) : null;
    // 3번 요청: 여러 회차를 응시한 경우 "최근 N회 중 M회 충족"을 함께 보여줍니다.
    const historySummary = availableMockExams.length > 1 ? minimumHistorySummary(minimumSource, minimumStudent, availableMockExams) : null;
    // 7번 요청: 내신컷 위치는 이 화면에 없지만(사례 탭에서 다룸), 최저충족과는 별도로
    // "지원자격"(비고의 제한 표현 유무)을 세 번째 판정으로 분리해서 보여줍니다.
    const eligibility = admissionEligibilityInfo(row.note);
    const rowDocs = admissionDocumentsForRow(admissionDocumentIndex, row);
    return {
      ...row,
      _index: index,
      evaluation,
      improvementAdvice,
      historySummary,
      eligibility,
      docs: rowDocs,
      guideDocs: rowDocs.filter(item => admissionDocumentType(item) === "guide"),
      reflectionDocs: rowDocs.filter(item => admissionDocumentType(item) === "reflection"),
      region: String(row.region || rowDocs[0]?.region || "미지정"),
      _fieldTags: admissionFieldTags(row),
    };
  }), [scopedAdmissionRows, minimumStudent, admissionDocumentIndex, availableMockExams]);

  const caseIndexByUniversity = useMemo(() => {
    const map = new Map();
    (gdb.admissionCases || []).forEach(item => {
      const key = universityKey(item.universityNormalized || item.university);
      if (!key) return;
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(item);
    });
    return map;
  }, [gdb.admissionCases]);
  const caseLinkForRow = row => admissionCaseLinkForRow(caseIndexByUniversity, row);
  const favoriteActive = item => (favorites || []).some(value => favoriteSemanticKey(value) === favoriteSemanticKey(item));
  // 판정 탭의 건수는 검색·지역·계열·최저 유형으로 거른 뒤, 탭을 선택하기 전 기준으로 계산합니다.
  const candidates = useMemo(() => {
    const q = query.trim().toLowerCase();
    return evaluatedRows.filter(row => {
      const haystack = [
        row.university,
        row.admissionField,
        row.department,
        row.track,
        row.reflection,
        row.note,
        row.requiredSubjects,
        row.commonSubjectMethod,
        row.generalElectiveMethod,
        row.careerElectiveMethod,
        row.convergenceElectiveMethod,
      ].join(" ").toLowerCase();
      if (q && !haystack.includes(q)) return false;
      if (regionFilter !== "all" && String(row.region || "미지정") !== regionFilter) return false;
      if (fieldFilters.length && !fieldFilters.some(field => (row._fieldTags || []).includes(field))) return false;
      if (admissionViewMode === "mock") {
        if (requirementFilter === "none" && row.evaluation.status !== "no-minimum") return false;
        if (!["all", "none"].includes(requirementFilter) && Number(row.evaluation.count) !== Number(requirementFilter)) return false;
      }
      return true;
    });
  }, [evaluatedRows, query, regionFilter, fieldFilters, requirementFilter, admissionViewMode]);

  const displayRows = useMemo(() => {
    const rows = admissionViewMode === "mock" && statusFilter !== "all"
      ? candidates.filter(row => mockResultGroup(row) === statusFilter) : candidates.slice();
    rows.sort((a, b) => (
      String(a.university || "").localeCompare(String(b.university || ""), "ko")
      || String(a.department || a.track || "").localeCompare(String(b.department || b.track || ""), "ko")
      || Number(a._index) - Number(b._index)
    ));
    return rows;
  }, [candidates, admissionViewMode, statusFilter]);

  const regionOptions = useMemo(() => Array.from(new Set([
    ...evaluatedRows.map(row => row.region || "미지정"),
    ...scopedAdmissionDocs.map(docItem => docItem.region || "미지정"),
  ])).filter(Boolean).sort((a, b) => a.localeCompare(b, "ko")), [evaluatedRows, scopedAdmissionDocs]);

  const statusCounts = useMemo(() => mockResultCounts(evaluatedRows), [evaluatedRows]);
  const candidateCounts = useMemo(() => mockResultCounts(candidates), [candidates]);
  const activeConditions = [query.trim(), regionFilter !== "all", fieldFilters.length, requirementFilter !== "all"].filter(Boolean).length;
  const resetConditions = () => {
    setQuery(""); setRegionFilter("all"); setFieldFilters([]); setRequirementFilter("all"); setStatusFilter("all");
    if (focusUniversity) onClearFocus?.();
  };

  const requirementCounts = useMemo(() => ({
    all: evaluatedRows.length,
    1: evaluatedRows.filter(row => Number(row.evaluation.count) === 1).length,
    2: evaluatedRows.filter(row => Number(row.evaluation.count) === 2).length,
    3: evaluatedRows.filter(row => Number(row.evaluation.count) === 3).length,
    4: evaluatedRows.filter(row => Number(row.evaluation.count) === 4).length,
    none: evaluatedRows.filter(row => row.evaluation.status === "no-minimum").length,
  }), [evaluatedRows]);

  const fieldCounts = useMemo(() => Object.fromEntries([
    ["all", evaluatedRows.length],
    ...ADMISSION_FIELD_FILTERS.map(field => [field, evaluatedRows.filter(row => (row._fieldTags || []).includes(field)).length]),
  ]), [evaluatedRows]);

  const curriculumMethodCounts = useMemo(() => {
    const uniqueUniversities = predicate => new Set(
      evaluatedRows.filter(predicate).map(row => universityKey(row.university)).filter(Boolean),
    ).size;
    const reflectsAchievement = value => ["achievement", "mixed"].includes(curriculumMethodMeta(value).key);
    const bySubjectType = Object.fromEntries(CURRICULUM_METHOD_FIELDS.map(([field, label]) => {
      const countByMethod = key => uniqueUniversities(row => curriculumMethodMeta(row[field]).key === key);
      return [field, {
        label,
        total: uniqueUniversities(row => normalizeCurriculumMethod(row[field]) !== "미입력"),
        rank: countByMethod("rank"),
        achievement: countByMethod("achievement"),
        mixed: countByMethod("mixed"),
        qualitative: countByMethod("qualitative"),
        excluded: countByMethod("excluded"),
      }];
    }));
    return {
      rank: uniqueUniversities(row => CURRICULUM_METHOD_FIELDS.some(([field]) => curriculumMethodMeta(row[field]).key === "rank")),
      achievementUniversities: uniqueUniversities(row => CURRICULUM_METHOD_FIELDS.some(([field]) => reflectsAchievement(row[field]))),
      careerAchievementUniversities: uniqueUniversities(row => reflectsAchievement(row.careerElectiveMethod)),
      convergenceAchievementUniversities: uniqueUniversities(row => reflectsAchievement(row.convergenceElectiveMethod)),
      mixed: uniqueUniversities(row => CURRICULUM_METHOD_FIELDS.some(([field]) => curriculumMethodMeta(row[field]).key === "mixed")),
      qualitative: uniqueUniversities(row => CURRICULUM_METHOD_FIELDS.some(([field]) => curriculumMethodMeta(row[field]).key === "qualitative")),
      excluded: uniqueUniversities(row => CURRICULUM_METHOD_FIELDS.some(([field]) => curriculumMethodMeta(row[field]).key === "excluded")),
      total: evaluatedRows.filter(row => (
        CURRICULUM_METHOD_FIELDS.some(([field]) => normalizeCurriculumMethod(row[field]) !== "미입력")
      )).length,
      bySubjectType,
    };
  }, [evaluatedRows]);

  const docsWithoutRows = useMemo(() => scopedAdmissionDocs.filter(docItem => {
    if (admissionDocumentType(docItem) === "reflection") return false;
    const key = docItem.id || docItem.url || docItem.dataKey || docItem.storagePath;
    return !evaluatedRows.some(row => (row.docs || []).some(item => (item.id || item.url || item.dataKey || item.storagePath) === key));
  }), [scopedAdmissionDocs, evaluatedRows]);
  const extraDocumentGroups = useMemo(() => {
    const groups = new Map();
    docsWithoutRows.forEach(docItem => {
      const key = universityDocumentKey(docItem?.university, docItem?.region);
      if (!groups.has(key)) groups.set(key, { university: docItem?.university || "", region: docItem?.region || "미지정", docs: [] });
      groups.get(key).docs.push(docItem);
    });
    return Array.from(groups.values()).map(group => ({
      ...group,
      cases: admissionCaseItemsForRow(caseIndexByUniversity, { university: group.university, region: group.region }),
    })).sort((a,b)=>String(a.university).localeCompare(String(b.university),"ko")||String(a.region).localeCompare(String(b.region),"ko"));
  }, [docsWithoutRows, caseIndexByUniversity]);

  return (
    <div className="admission-print-root">
      {(onBackToConsultation || focusUniversity) && <div className="no-print" style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:10,marginBottom:10,padding:"8px 10px",border:"1px solid #d9e1ed",borderRadius:10,background:"#f7f9fd"}}>
        {onBackToConsultation ? <button type="button" onClick={onBackToConsultation} style={{...btn.secondary,display:"inline-flex",alignItems:"center",gap:6}}><ArrowLeft size={14}/>상담·관심 대학으로</button> : <span/>}
        {focusUniversity && <button type="button" onClick={()=>{setQuery("");onClearFocus?.();}} style={{...btn.secondary,fontSize:10.5}}>연결 필터 해제 · {focusUniversity}</button>}
      </div>}
      <StudentIdentityBanner
        sid={sid}
        name={studentName}
        grade={inferredGrade}
        classNumber={inferredClass}
        number={inferredNumber}
        entryYear={entryYear}
        gradeSystem={gradeSystem}
        viewType="admission"
        actions={(
          <div className="no-print kd-mode-seg" style={admissionModeSwitch.darkBox} aria-label="입시전형 보기 방식">
            <button
              aria-pressed={admissionViewMode === "mock"}
              onClick={() => setAdmissionViewMode("mock")}
              style={{ ...admissionModeSwitch.darkButton, ...(admissionViewMode === "mock" ? admissionModeSwitch.darkActive : {}) }}
            >수능 최저 기준</button>
            <button
              aria-pressed={admissionViewMode === "school"}
              onClick={() => setAdmissionViewMode("school")}
              style={{ ...admissionModeSwitch.darkButton, ...(admissionViewMode === "school" ? admissionModeSwitch.darkActive : {}) }}
            >내신 반영 방식</button>
            <button type="button" onClick={() => window.print()} style={admissionModeSwitch.printButton} title="브라우저 인쇄 창에서 PDF로 저장할 수 있습니다."><Printer size={12} /> 인쇄·PDF</button>
          </div>
        )}
      />

      <CollegeFold graphite={isNewUi()} className="cw-round" label={admissionViewMode==="mock" ? `판정 회차 · ${latestMockKey ? mockCalendarLabel(latestMockKey, entryYear) : "성적 미등록"} · 등급 합 보기` : "과목 유형별 반영 현황 · 성취도 해석"}>
      <div style={{ ...card, ...admissionHero.card }}>
        <div style={admissionHero.headerRow}>
          <div style={admissionHero.heading}>
            <SectionHeading
              title={admissionViewMode === "mock" ? "대학별 수능 최저 확인" : "대학별 내신 반영 방식"}
              description={admissionViewMode === "mock"
                ? (latestMockKey
                  ? `${mockCalendarLabel(latestMockKey, entryYear)} 모의고사의 1합·2합·3합·4합으로 대학별 수능 최저 충족 여부를 판정합니다.`
                  : "모의고사 성적이 등록되면 대학별 수능 최저 충족 여부를 자동으로 판정합니다.")
                : "공통과목·일반선택·진로선택·융합선택을 대학이 석차등급, 성취도, 정성평가 중 어떤 방식으로 반영하는지 비교합니다."}
            />
          </div>
        </div>
        <div style={admissionHero.content}>
          {admissionViewMode === "mock" ? (
            <>
              {availableMockExams.length > 1 && (
                <div className="no-print" style={{ display: "flex", gap: 6, marginBottom: 10, flexWrap: "wrap", alignItems: "center" }}>
                  <span style={{ fontSize: 11.5, color: "#6b7688", fontWeight: 700 }}>판정 기준 회차</span>
                  {availableMockExams.map(exam => (
                    <button
                      key={exam.key}
                      type="button"
                      onClick={() => setSelectedMockKey(exam.key)}
                      style={{ ...btn.chip, ...((activeMockExam?.key === exam.key) ? btn.chipActive : {}) }}
                    >{exam.label}</button>
                  ))}
                </div>
              )}
              <MockSumCards sums={latestSums} />
              <div style={admissionSummary.grid}>
                <div style={{ ...admissionSummary.card, ...admissionSummary.success }}><b>{statusCounts.satisfied}</b><span>충족·최저 없음</span></div>
                <div style={{ ...admissionSummary.card, ...admissionSummary.danger }}><b>{statusCounts.unsatisfied}</b><span>미충족</span></div>
                <div style={{ ...admissionSummary.card, ...admissionSummary.neutral }}><b>{statusCounts.review}</b><span>별도 확인</span></div>
              </div>
            </>
          ) : (
            <>
              <div style={curriculumTypeSummary.wrap}>
                <div style={curriculumTypeSummary.headingRow}>
                  <strong style={curriculumTypeSummary.heading}>과목 유형별 반영 대학 수</strong>
                  <span style={curriculumTypeSummary.caption}>같은 대학도 과목 유형에 따라 반영 방식이 다를 수 있습니다.</span>
                </div>
                <div style={curriculumTypeSummary.grid}>
                  {CURRICULUM_METHOD_FIELDS.map(([field, label]) => {
                    const counts = curriculumMethodCounts.bySubjectType?.[field] || {};
                    const meta = CURRICULUM_TYPE_SUMMARY_META[field] || CURRICULUM_TYPE_SUMMARY_META.commonSubjectMethod;
                    return (
                      <div key={field} style={{ ...curriculumTypeSummary.card, borderTopColor: meta.accent, background: meta.background }}>
                        <div style={curriculumTypeSummary.cardHeader}>
                          <span style={{ ...curriculumTypeSummary.typeBadge, color: meta.color, background: meta.badge, borderColor: meta.border }}>{label}</span>
                          <span style={curriculumTypeSummary.total}>반영 {counts.total || 0}개 대학</span>
                        </div>
                        <div style={curriculumTypeSummary.methodRows}>
                          {[
                            [["rank", "석차등급"], ["achievement", "성취도"], ["mixed", "석차＋성취"]],
                            [["qualitative", "정성평가"], ["excluded", "미반영"]],
                          ].map((group, groupIndex) => (
                            <div key={groupIndex} style={{ ...curriculumTypeSummary.methodRow, gridTemplateColumns: `repeat(${group.length}, minmax(0, 1fr))` }}>
                              {group.map(([key, methodLabel]) => (
                                <span key={key} style={curriculumTypeSummary.method}>
                                  <b style={curriculumTypeSummary.methodValue}>{counts[key] || 0}</b>
                                  <span style={curriculumTypeSummary.methodLabel}>{methodLabel}</span>
                                </span>
                              ))}
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
              <AchievementGuidancePanel analysis={achievementAnalysis} universityCounts={curriculumMethodCounts} gradeSystem={gradeSystem} />
            </>
          )}
        </div>
      </div>

      </CollegeFold>
      <div className="ln-admission-main" style={card}>
        <SectionHeading
          title={admissionViewMode === "mock" ? "대학별 지원 가능성 진단" : "대학별 내신 반영 방식"}
          description={admissionViewMode === "mock"
            ? "최저 유형별로 대학을 나누어 볼 수 있습니다. (사·과)처럼 괄호로 묶인 과목은 두 과목 중 더 높은 등급(숫자가 작은 등급) 1개만 반영합니다."
            : "대학명순으로 정렬되며, 핵심 열 보기와 전체 열 보기를 전환해 비교할 수 있습니다."}
        />
        {isNewUi() && admissionViewMode === "mock" && <CollegeFold graphite className="ln-mobile-fold cw-filter-fold"
          label={activeConditions ? `대학·학과 검색 및 조건 · ${activeConditions}개 적용` : "대학·학과 검색 및 조건"}>
          <div className="no-print cw-filters" role="group" aria-label="대학 탐색 조건">
            <div className="cw-search">
              <label><Search size={17} aria-hidden="true" /><input type="search" value={query} onChange={event => setQuery(event.target.value)}
                placeholder="대학·학과 검색" aria-label="대학·학과 검색" /></label>
              <div>
                <select value={regionFilter} onChange={event => setRegionFilter(event.target.value)} aria-label="지역 선택">
                  <option value="all">전체 지역</option>
                  {regionOptions.map(regionName => <option key={regionName} value={regionName}>{regionName}</option>)}
                </select>
                <button type="button" data-kdn-bare onClick={resetConditions} disabled={!activeConditions && statusFilter==="all"}>조건 초기화</button>
              </div>
            </div>
            <div className="cw-options">
              <CollegeOptions label="계열" options={[["all","전체"], ...ADMISSION_FIELD_FILTERS.map(field => [field,field])]}
                counts={fieldCounts} selected={key => key === "all" ? !fieldFilters.length : fieldFilters.includes(key)}
                onSelect={key => setFieldFilters(current => key === "all" ? [] : current.includes(key) ? current.filter(value => value !== key) : [...current, key])} />
              <CollegeOptions label="최저 유형" options={[["all","전체"],["1","1합"],["2","2합"],["3","3합"],["4","4합"],["none","최저 없음"]]}
                counts={requirementCounts} selected={key => requirementFilter === key} onSelect={setRequirementFilter} />
            </div>
          </div>
        </CollegeFold>}
        <div className={isNewUi() && admissionViewMode === "mock" ? "no-print kdn-hide-new" : "no-print"} style={admissionToolbar.box}>
          <div style={admissionToolbar.primaryRow}>
            <div style={{ ...searchBox.box, width: 215, minWidth: 185 }}>
              <Search size={15} color="#a39d8c" />
              <input value={query} onChange={event => setQuery(event.target.value)} placeholder="대학·학과 검색" style={searchBox.input} />
            </div>
            <div style={{ ...admissionToolbar.filterCluster, flex: "1 1 auto" }} aria-label="계열 선택">
              <span style={admissionToolbar.filterLabel}>계열</span>
              <div className="kd-chip-row" style={admissionToolbar.filterGroup}>
                {[["all", "전체"], ...ADMISSION_FIELD_FILTERS.map(field => [field, field])].map(([key, label]) => (
                  <button key={key} type="button" aria-pressed={key === "all" ? fieldFilters.length === 0 : fieldFilters.includes(key)} onClick={() => setFieldFilters(current => {
                    if (key === "all") return [];
                    return current.includes(key) ? current.filter(value => value !== key) : [...current, key];
                  })} style={{ ...fieldFilterButton.base, ...((key === "all" ? fieldFilters.length === 0 : fieldFilters.includes(key)) ? fieldFilterButton.active : {}) }}>
                    {label}<span style={fieldFilterButton.count}>{fieldCounts[key] || 0}</span>
                  </button>
                ))}
              </div>
            </div>
            <div style={admissionToolbar.filterCluster}>
              <span style={admissionToolbar.filterLabel}>지역</span>
              <select value={regionFilter} onChange={event => setRegionFilter(event.target.value)} style={{ ...selectStyle, minWidth: 92, paddingTop: 5, paddingBottom: 5 }} aria-label="지역 선택">
                <option value="all">전체 지역</option>
                {regionOptions.map(regionName => <option key={regionName} value={regionName}>{regionName}</option>)}
              </select>
            </div>
            <div className={isNewUi() && admissionViewMode === "mock" ? "kdn-hide-new" : undefined} style={admissionToolbar.filterCluster}>
              <span style={admissionToolbar.filterLabel}>표시</span>
              <div className="kd-chip-row" style={admissionToolbar.filterGroup}>
                <button type="button" aria-pressed={admissionTableView === "focus"} onClick={() => setAdmissionTableView("focus")} style={{ ...btn.chip, ...(admissionTableView === "focus" ? btn.chipActive : {}) }}>핵심 열</button>
                <button type="button" aria-pressed={admissionTableView === "full"} onClick={() => setAdmissionTableView("full")} style={{ ...btn.chip, ...(admissionTableView === "full" ? btn.chipActive : {}) }}>전체 열</button>
              </div>
            </div>
          </div>
          {admissionViewMode === "mock" && (
            <div style={admissionToolbar.secondaryRow}>
              <div className={isNewUi() ? "kdn-hide-new" : undefined} style={admissionToolbar.filterCluster}>
                <span style={admissionToolbar.filterLabel}>진단 결과</span>
                <div className="kd-chip-row" style={admissionToolbar.filterGroup}>
                  {[
                    ["all", "전체"],
                    ["satisfied", "충족"],
                    ["unsatisfied", "미충족"],
                    ["review", "별도 확인"],
                  ].map(([key, label]) => (
                    <button key={key} type="button" aria-pressed={statusFilter === key} onClick={() => setStatusFilter(key)} style={{ ...btn.chip, ...(statusFilter === key ? btn.chipActive : {}) }}>{label}</button>
                  ))}
                </div>
              </div>
              <div style={{ ...admissionToolbar.filterCluster, flex: "1 1 auto" }}>
                <span style={admissionToolbar.filterLabel}>최저 유형</span>
                <div style={admissionToolbar.filterGroup}>
                  {[
                    ["all", "전체"],
                    ["1", "1합"],
                    ["2", "2합"],
                    ["3", "3합"],
                    ["4", "4합"],
                    ["none", "최저 없음"],
                  ].map(([key, label]) => (
                    <button
                      key={key}
                      onClick={() => setRequirementFilter(key)}
                      style={{ ...requirementFilterButton.base, ...(requirementFilter === key ? requirementFilterButton.active : {}) }}
                    >
                      {label}<span style={requirementFilterButton.count}>{requirementCounts[key] || 0}</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>

        {admissionViewMode === "school" && scopedAdmissionRows.length > 0 && curriculumMethodCounts.total === 0 && (
          <div style={curriculumDataWarning}>
            현재 저장된 전형 데이터에는 공통과목·선택과목 반영 방식이 없습니다. 관리자 화면에서 대입 전형표 엑셀을 다시 업로드하면 이 표에 자동 반영됩니다.
          </div>
        )}

        {!scopedAdmissionRows.length ? (
          <EmptyBox text="관리자가 대학별 입시전형표를 아직 등록하지 않았습니다." />
        ) : admissionViewMode === "mock" && isNewUi() ? (
          <AdmissionMinimumBoard key={sid+"-"+latestMockKey} mockGrades={latestMockGrades}
            round={activeMockExam?.label} subjects={semesterRecords.flatMap(record=>record?.subjects||[])} rows={displayRows} statusCounts={candidateCounts} statusFilter={statusFilter} onStatusFilter={setStatusFilter} onToggleFavorite={onToggleFavorite} favoriteActive={favoriteActive} caseLinkForRow={caseLinkForRow} onOpenCases={onOpenCases} />
        ) : !displayRows.length ? (
          <div style={chartEmpty}>검색 조건에 맞는 전형이 없습니다.</div>
        ) : admissionViewMode === "mock" ? (
          <div className="admission-rule-scroll" style={{ ...table.scroll, overflowX: "visible" }}>
            <table data-view={admissionTableView} style={{ ...admissionTable.base, width:"100%", tableLayout:"fixed", fontSize: admissionTableView === "full" ? 8.9 : 9.8, minWidth:0 }}>
              <colgroup>
                {admissionTableView === "focus" ? <>
                  <col style={{ width: "4%" }} /><col style={{ width: "12%" }} /><col style={{ width: "6%" }} /><col style={{ width: "6%" }} /><col style={{ width: "20%" }} /><col style={{ width: "12%" }} /><col style={{ width: "10%" }} /><col style={{ width: "10%" }} /><col style={{ width: "12%" }} /><col style={{ width: "8%" }} />
                </> : <>
                  <col style={{ width: "4%" }} /><col style={{ width: "9%" }} /><col style={{ width: "4.5%" }} /><col style={{ width: "4.5%" }} /><col style={{ width: "11%" }} /><col style={{ width: "9%" }} /><col style={{ width: "20%" }} /><col style={{ width: "9%" }} /><col style={{ width: "8%" }} /><col style={{ width: "7%" }} /><col style={{ width: "8%" }} /><col style={{ width: "6%" }} />
                </>}
              </colgroup>
              <thead>
                <tr>
                  <th style={{ ...admissionTable.th, ...admissionTable.favoriteHead }}>★</th>
                  <th style={{ ...admissionTable.th, ...admissionTable.stickyHead }}>대학교</th>
                  {admissionTableView === "focus" && <th style={admissionTable.th}>지역</th>}
                  {admissionTableView === "focus" && <th style={admissionTable.th}>계열</th>}
                  {admissionTableView === "full" && <th style={admissionTable.th}>지역</th>}
                  {admissionTableView === "full" && <th style={admissionTable.th}>계열</th>}
                  <th style={admissionTable.th}>모집단위 · 전형</th>
                  {admissionTableView === "full" && <th style={admissionTable.th}>교과 반영비율<br />반영방법</th>}
                  {admissionTableView === "full" && <th style={admissionTable.th}>전형 특이사항</th>}
                  <th style={admissionTable.th}>반영과목</th>
                  <th style={admissionTable.th}>대학 기준</th>
                  <th style={admissionTable.th}>현재 내 최저</th>
                  <th style={admissionTable.th}>진단 결과</th>
                  <th style={admissionTable.th}>모집요강</th>
                </tr>
              </thead>
              <tbody>
                {displayRows.map(row => {
                  const result = row.evaluation;
                  const statusMeta = admissionStatusMeta(result.status);
                  const reflection = admissionReflectionText(row);
                  const specialNote = admissionSpecialNote(row, reflection);
                  const subjectRuleText = admissionSubjectRuleText(result.subjectsText || row.requiredSubjects);
                  const hasMinimum = result.status !== "no-minimum" && result.count && result.threshold != null;
                  const caseLink = caseLinkForRow(row);
                  return (
                    <tr key={`${row.university}-${row._index}`}>
                      <td style={{ ...admissionTable.td, ...admissionTable.favoriteCell }}>{onToggleFavorite&&<button type="button" style={{...admissionTable.starButton,...(favoriteActive({source:"admission",university:row.university,region:row.region,department:row.department,admissionType:row.track})?admissionTable.starButtonActive:{})}} onClick={()=>onToggleFavorite({source:"admission",favoriteKind:"전형",university:row.university,department:row.department,admissionType:row.track,region:row.region,field:(row._fieldTags||[]).join(", "),label:`${row.university} ${row.department||row.track||""}`})} title="상담·관심 대학에 저장"><Star size={13} fill="currentColor"/></button>}</td>
                      <td style={{ ...admissionTable.td, ...admissionTable.university }}><div style={admissionTable.universityWrap}><span>{row.university}</span>{result.status === "unsatisfied" && <span style={admissionStatusInlineDanger}>최저 미도달</span>}{caseLink.count>0&&(onOpenCases?<button type="button" style={admissionTable.caseLink} title={`${caseLink.label} 사례 ${caseLink.count}건을 엽니다.`} onClick={()=>onOpenCases(caseLink.university,caseLink.department,caseLink.admissionType)}>{caseLink.label} {caseLink.count}건</button>:<span style={admissionTable.caseBadge} title={`${caseLink.label} 사례 ${caseLink.count}건`}>{caseLink.label} {caseLink.count}건</span>)}</div></td>
                      {admissionTableView === "focus" && <td style={{ ...admissionTable.td, ...admissionTable.regionCell }}><span style={regionBadge}>{(row.region || "미지정") !== "미지정" && <MapPin size={9} />}{row.region || "미지정"}</span></td>}
                      {admissionTableView === "focus" && <td style={{ ...admissionTable.td, ...admissionTable.fieldCell }}><AdmissionFieldBadges tags={row._fieldTags} /></td>}
                      {admissionTableView === "full" && <td style={{ ...admissionTable.td, ...admissionTable.regionCell }}><span style={regionBadge}>{(row.region || "미지정") !== "미지정" && <MapPin size={9} />}{row.region || "미지정"}</span></td>}
                      {admissionTableView === "full" && <td style={{ ...admissionTable.td, ...admissionTable.fieldCell }}><AdmissionFieldBadges tags={row._fieldTags} /></td>}
                      <td style={{ ...admissionTable.td, ...admissionTable.department }}><AdmissionDetailText department={row.department} track={row.track} /></td>
                      {admissionTableView === "full" && <td style={{ ...admissionTable.td, ...admissionTable.reflectionCell }}>{reflection ? <AdmissionReflectionBadge value={reflection} /> : <span style={admissionTable.empty}>-</span>}</td>}
                      {admissionTableView === "full" && <td style={{ ...admissionTable.td, ...admissionTable.text, ...admissionTable.noteCell }}>{specialNote ? <AdmissionSpecialNote value={specialNote} /> : <span style={admissionTable.empty}>-</span>}</td>}
                      <td style={{ ...admissionTable.td, ...admissionTable.subjectCell }}>
                        {result.status === "no-minimum" || !subjectRuleText
                          ? <span style={admissionTable.empty}>-</span>
                          : <AdmissionSubjectRule value={result.subjectsText || row.requiredSubjects} />}
                      </td>
                      <td style={admissionTable.td}>
                        {result.status === "no-minimum" ? (
                          <span style={noMinimumBadge}>최저 없음</span>
                        ) : hasMinimum ? (
                          <span style={{ ...minimumBadge, ...(result.ruleType === "each" ? eachMinimumBadge : {}) }}>{admissionMinimumText(result)}</span>
                        ) : (
                          <span style={admissionTable.empty}>요강 확인</span>
                        )}
                      </td>
                      <td style={admissionTable.td}>
                        {!admissionStudentResultText(result)
                          ? <span style={admissionTable.empty}>-</span>
                          : <span style={{ ...studentSumBadge, ...(result.ruleType === "each" ? eachStudentBadge : {}) }}>{admissionStudentResultText(result)}</span>}
                      </td>
                      <td style={{ ...admissionTable.td, ...admissionTable.statusCell }}>
                        <span style={{ ...admissionStatus.base, ...statusMeta.style }}>{statusMeta.label}</span>
                        {result.year && <small style={{display:'block',fontWeight:800,color:'#315f91',marginTop:4}}>{result.year}학년도{result.yearMismatch?' 참고 기준':' 기준'}</small>}
                        {result.ruleText && <details style={{marginTop:4,textAlign:'left',fontSize:10}}><summary>판정 기준·근거</summary><div style={{overflowWrap:'anywhere',lineHeight:1.6}}>{result.ruleText}<br/>{result.reason}{result.source&&<><br/>{result.source}</>}</div></details>}
                        {['manual','unlinked'].includes(result.status) && <small style={{display:'block',marginTop:4,color:'#8c581f'}}>{result.reason}</small>}
                        {row.historySummary && row.historySummary.decidedCount > 0 && (
                          <small style={{ display: "block", marginTop: 3, color: "#6b7688", fontSize: 9.6 }}>최근 {row.historySummary.decidedCount}회 중 {row.historySummary.satisfiedCount}회 충족</small>
                        )}
                        {result.status === "unsatisfied" && row.improvementAdvice && (
                          <small style={{ display: "block", marginTop: 3, color: "#8a6d1f", fontSize: 9.6 }}>{improvementAdviceText(row.improvementAdvice)}</small>
                        )}
                        {row.eligibility && row.eligibility.status !== "none" && (
                          <small style={{ display: "block", marginTop: 3, color: row.eligibility.status === "restricted" ? "#9c5a1d" : "#6b7688", fontSize: 9.6 }}>지원자격 · {row.eligibility.label}</small>
                        )}
                      </td>
                      <td style={admissionTable.td}>
                        {row.guideDocs.length ? (
                          <div style={{ display: "flex", justifyContent: "center", gap: 4, flexWrap: "wrap" }}>
                            {row.guideDocs.map(docItem => <PdfLink key={docItem.id || docItem.url} docItem={docItem} compact />)}
                          </div>
                        ) : <span style={admissionTable.empty}>미등록</span>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="admission-rule-scroll" style={{ ...table.scroll, overflowX: "visible" }}>
            <table data-view={admissionTableView} style={{ ...admissionTable.base, width:"100%", tableLayout:"fixed", fontSize: admissionTableView === "full" ? 8.9 : 9.7, minWidth:0 }}>
              <colgroup>
                {admissionTableView === "focus" ? <>
                  <col style={{ width: "4%" }} /><col style={{ width: "12%" }} /><col style={{ width: "5%" }} /><col style={{ width: "5%" }} /><col style={{ width: "16%" }} /><col style={{ width: "9%" }} /><col style={{ width: "9%" }} /><col style={{ width: "9%" }} /><col style={{ width: "9%" }} /><col style={{ width: "16%" }} /><col style={{ width: "6%" }} />
                </> : <>
                  <col style={{ width: "4%" }} /><col style={{ width: "9%" }} /><col style={{ width: "4.5%" }} /><col style={{ width: "4.5%" }} /><col style={{ width: "11%" }} /><col style={{ width: "7%" }} /><col style={{ width: "7%" }} /><col style={{ width: "7%" }} /><col style={{ width: "7%" }} /><col style={{ width: "11%" }} /><col style={{ width: "22%" }} /><col style={{ width: "6%" }} />
                </>}
              </colgroup>
              <thead>
                <tr>
                  <th style={{ ...admissionTable.th, ...admissionTable.favoriteHead }}>★</th>
                  <th style={{ ...admissionTable.th, ...admissionTable.stickyHead }}>대학교</th>
                  {admissionTableView === "focus" && <th style={admissionTable.th}>지역</th>}
                  {admissionTableView === "focus" && <th style={admissionTable.th}>계열</th>}
                  {admissionTableView === "full" && <th style={admissionTable.th}>지역</th>}
                  {admissionTableView === "full" && <th style={admissionTable.th}>계열</th>}
                  <th style={admissionTable.th}>모집단위 · 전형</th>
                  <th style={admissionTable.th}>공통과목</th>
                  <th style={admissionTable.th}>일반선택</th>
                  <th style={admissionTable.th}>진로선택</th>
                  <th style={admissionTable.th}>융합선택</th>
                  <th style={admissionTable.th}>교과 반영비율</th>
                  {admissionTableView === "full" && <th style={admissionTable.th}>전형 특이사항</th>}
                  <th style={admissionTable.th}>반영표 확인</th>
                </tr>
              </thead>
              <tbody>
                {displayRows.map(row => {
                  const reflection = admissionReflectionText(row);
                  const specialNote = admissionSpecialNote(row, reflection);
                  const caseLink = caseLinkForRow(row);
                  return (
                    <tr key={`school-${row.university}-${row._index}`}>
                      <td style={{ ...admissionTable.td, ...admissionTable.favoriteCell }}>{onToggleFavorite&&<button type="button" style={{...admissionTable.starButton,...(favoriteActive({source:"admission",university:row.university,region:row.region,department:row.department,admissionType:row.track})?admissionTable.starButtonActive:{})}} onClick={()=>onToggleFavorite({source:"admission",favoriteKind:"전형",university:row.university,department:row.department,admissionType:row.track,region:row.region,field:(row._fieldTags||[]).join(", "),label:`${row.university} ${row.department||row.track||""}`})} title="상담·관심 대학에 저장"><Star size={13} fill="currentColor"/></button>}</td>
                      <td style={{ ...admissionTable.td, ...admissionTable.university }}><div style={admissionTable.universityWrap}><span>{row.university}</span>{caseLink.count>0&&(onOpenCases?<button type="button" style={admissionTable.caseLink} title={`${caseLink.label} 사례 ${caseLink.count}건을 엽니다.`} onClick={()=>onOpenCases(caseLink.university,caseLink.department,caseLink.admissionType)}>{caseLink.label} {caseLink.count}건</button>:<span style={admissionTable.caseBadge} title={`${caseLink.label} 사례 ${caseLink.count}건`}>{caseLink.label} {caseLink.count}건</span>)}</div></td>
                      {admissionTableView === "focus" && <td style={{ ...admissionTable.td, ...admissionTable.regionCell }}><span style={regionBadge}>{(row.region || "미지정") !== "미지정" && <MapPin size={9} />}{row.region || "미지정"}</span></td>}
                      {admissionTableView === "focus" && <td style={{ ...admissionTable.td, ...admissionTable.fieldCell }}><AdmissionFieldBadges tags={row._fieldTags} /></td>}
                      {admissionTableView === "full" && <td style={{ ...admissionTable.td, ...admissionTable.regionCell }}><span style={regionBadge}>{(row.region || "미지정") !== "미지정" && <MapPin size={9} />}{row.region || "미지정"}</span></td>}
                      {admissionTableView === "full" && <td style={{ ...admissionTable.td, ...admissionTable.fieldCell }}><AdmissionFieldBadges tags={row._fieldTags} /></td>}
                      <td style={{ ...admissionTable.td, ...admissionTable.department }}><AdmissionDetailText department={row.department} track={row.track} /></td>
                      <td style={admissionTable.curriculumCell}><CurriculumMethodBadge value={row.commonSubjectMethod} /></td>
                      <td style={admissionTable.curriculumCell}><CurriculumMethodBadge value={row.generalElectiveMethod} /></td>
                      <td style={admissionTable.curriculumCell}><CurriculumMethodBadge value={row.careerElectiveMethod} /></td>
                      <td style={admissionTable.curriculumCell}><CurriculumMethodBadge value={row.convergenceElectiveMethod} /></td>
                      <td style={{ ...admissionTable.td, ...admissionTable.reflectionCell }}>
                        {reflection ? <AdmissionReflectionBadge value={reflection} /> : <span style={admissionTable.empty}>-</span>}
                      </td>
                      {admissionTableView === "full" && <td style={{ ...admissionTable.td, ...admissionTable.text, ...admissionTable.noteCell }}>{specialNote ? <AdmissionSpecialNote value={specialNote} /> : <span style={admissionTable.empty}>-</span>}</td>}
                      <td style={admissionTable.td}>
                        {row.reflectionDocs.length ? (
                          <div style={{ display: "flex", justifyContent: "center", gap: 4, flexWrap: "wrap" }}>
                            {row.reflectionDocs.map(docItem => <PdfLink key={docItem.id || docItem.url} docItem={docItem} compact />)}
                          </div>
                        ) : <span style={admissionTable.empty}>미등록</span>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {extraDocumentGroups.length > 0 && (
        <div className={isNewUi() ? "cw-documents" : undefined} style={card}>
          <SectionHeading title={`추가 대학 자료 · ${inferredGrade}학년`} description={onOpenCases ? "현재 학년 전형표에는 없지만 관리자가 별도로 등록한 자료입니다. 광덕고 과거 사례가 있으면 같은 캠퍼스 기준으로 연결합니다." : "현재 학년 전형표에는 없지만 관리자가 별도로 등록한 자료입니다."} />
          {isNewUi() ? <div className="kdn-xdocs">{extraDocumentGroups.map(group => { const campus = admissionCampusLabel(group.university, group.region); const openCases = () => onOpenCases?.(admissionCaseFocusUniversity({ university: group.university, region: group.region }), "", ""); return <article key={universityDocumentKey(group.university, group.region)} className="kdn-xdoc">
            <header><b>{group.university}</b><span className="rg">{group.region || "미지정"}{campus ? ` · ${campus}캠퍼스` : ""}</span></header>
            <div className="docs"><small>등록 자료</small><div>{group.docs.map(docItem => <PdfLink key={docItem.id || docItem.url || docItem.dataKey} docItem={docItem} compact />)}</div></div>
            <footer>{group.cases.length && onOpenCases ? <button type="button" data-kdn-bare onClick={openCases}>광덕고 사례 <b>{group.cases.length}건</b> ›</button> : <span>{group.cases.length ? `광덕고 사례 ${group.cases.length}건` : "광덕고 사례 없음 · 자료만 등록"}</span>}</footer>
          </article>; })}</div> : <div style={admissionDocs.tableWrap}>
            <table className="admission-extra-docs-table" style={{...admissionDocs.table,minWidth:0}}>
              <colgroup><col style={{width:"22%"}}/><col style={{width:"12%"}}/><col style={{width:"28%"}}/><col style={{width:"18%"}}/><col style={{width:"20%"}}/></colgroup>
              <thead><tr>{["대학교","지역·캠퍼스","등록 자료","광덕고 사례","바로가기"].map(label=><th key={label} style={admissionTable.th}>{label}</th>)}</tr></thead>
              <tbody>{extraDocumentGroups.map(group => <tr key={universityDocumentKey(group.university,group.region)}>
                <td style={admissionTable.td}><b style={admissionDocs.university}>{group.university}</b><div style={{fontSize:9.5,color:"#7b8390",marginTop:3}}>{inferredGrade}학년 자료</div></td>
                <td style={admissionTable.td}><span style={regionBadge}>{group.region || "미지정"}</span>{admissionCampusLabel(group.university,group.region) && <div style={{fontSize:9.5,color:"#516b8f",fontWeight:850,marginTop:4}}>{admissionCampusLabel(group.university,group.region)}캠퍼스</div>}</td>
                <td style={admissionTable.td}><div style={{display:"flex",justifyContent:"center",gap:5,flexWrap:"wrap"}}>{group.docs.map(docItem => <PdfLink key={docItem.id || docItem.url || docItem.dataKey} docItem={docItem} compact />)}</div></td>
                <td style={admissionTable.td}>{group.cases.length && onOpenCases ? <button type="button" onClick={()=>onOpenCases?.(admissionCaseFocusUniversity({university:group.university,region:group.region}),"","")} style={{...btn.secondary,padding:"6px 9px",fontSize:10.5,color:"#2f5d91",borderColor:"#c8d8ec"}}>사례 {group.cases.length}건</button> : <span style={admissionTable.empty}>{group.cases.length ? `사례 ${group.cases.length}건` : "사례 없음"}</span>}</td>
                <td style={admissionTable.td}>{group.cases.length && onOpenCases ? <button type="button" onClick={()=>onOpenCases?.(admissionCaseFocusUniversity({university:group.university,region:group.region}),"","")} style={{...btn.link,fontSize:10.5}}>광덕고 사례 연결</button> : <span style={admissionTable.empty}>{onOpenCases ? "자료만 등록" : "—"}</span>}</td>
              </tr>)}</tbody>
            </table>
          </div>}
        </div>
      )}
    </div>
  );
}

// 새 UI 지원 가능성 진단: 대학별로 묶고, 전형마다 "대학 기준 ↔ 내 최저"를 한 줄로 비교합니다.
// 판정 근거·최근 충족 이력·지원자격은 줄을 펼쳐서 봅니다.
function minimumMargin(result) {
  if (result?.ruleType === "each" || result?.studentSum == null || result?.threshold == null) return null;
  return Number(result.threshold) - Number(result.studentSum);
}
// 판정 문장(reason) 중 계산식 뒤에 붙은 추가 조건만 짧은 태그로 바꿉니다.
function minimumExtraTags(reason) {
  return String(reason || "").split(" · ").slice(1).map(text => text.trim()).filter(Boolean).map(text => {
    if (/통합사회·통합과학/.test(text)) return "탐구 → 통합사회·과학으로 환산";
    if (/영어 2등급까지 1등급/.test(text)) return "영어 2등급 → 1등급 환산";
    if (/학생 지원연도/.test(text)) return null;
    const cap = text.match(/^(영어|한국사)\s*\S+\s*\/\s*(\d+)\s*이내/);
    if (cap) return `${cap[1]} ${cap[2]}등급 이내`;
    return text.length > 30 ? `${text.slice(0, 28)}…` : text;
  }).filter(Boolean);
}

function AdmissionMajor({row,cuts,subjects,grades,round,selected,onFavorite,...navigation}) {
  const [data,setData]=useState(undefined);
  useEffect(()=>{
    let active=true;
    loadRecommendedSubjectData().then(value=>{ if(active)setData(value||null); }).catch(()=>{ if(active)setData(null); });
    return ()=>{active=false};
  },[]);
  const progress=useMemo(()=>{
    if(!data || !row.department) return null;
    const indexes=buildRecommendationEstimateIndexes(data);
    const field=row.admissionField || row.field || row._fieldTags?.[0] || "";
    const recommendation=recommendationForUnit(data,row.university,row.region,row.department,indexes,field)
      || estimateRecommendationForUnit(indexes,row.university,row.region,row.department,field);
    return recommendationProgress(recommendation,subjects);
  },[data,row,subjects]);
  return <CollegeMajor {...navigation} university={row.university} department={row.department} region={row.region}
    tracks={[{track:row.track||row.admissionType,evaluation:row.evaluation}]} grades={grades} round={round}
    progress={progress} loading={data===undefined} fields={[
      ["계열",row.admissionField || row.field || row._fieldTags?.join(" · ")],
      ["반영 교과",row.reflection],["최저 반영 과목",row.evaluation?.subjectsText || row.requiredSubjects],
      ...["50% 컷","70% 컷"].map(label=>[label,cuts?.[label]==="–" ? "" : cuts?.[label]])
    ]}>
    {onFavorite && <button type="button" aria-pressed={selected} onClick={onFavorite}><Star size={15} fill={selected?"currentColor":"none"}/>{selected?"관심 해제":"관심 대학"}</button>}
  </CollegeMajor>;
}

function CollegeOptions({ label, options, selected, counts, onSelect }) {
  return <div role="group" aria-label={label}>
    <b>{label}</b>
    <div className="kd-chip-row">{options.map(([key, name]) =>
      <button key={key} type="button" data-kdn-bare aria-pressed={selected(key)} onClick={() => onSelect(key)}>
        {name}<span>{(counts[key] || 0).toLocaleString("ko-KR")}</span>
      </button>)}</div>
  </div>;
}

function mockResultGroup(row) {
  const status = row.evaluation.status;
  if (status === "no-minimum") return "satisfied";
  if (["manual","unavailable","unlinked"].includes(status)) return "review";
  return status;
}
function mockResultCounts(rows) {
  const counts = { all:rows.length, satisfied:0, unsatisfied:0, review:0 };
  for (const row of rows) {
    const group = mockResultGroup(row);
    if (group !== "all" && Object.hasOwn(counts,group)) counts[group]++;
  }
  return counts;
}

function AdmissionMinimumBoard({ round, subjects, mockGrades = null, rows = [], statusCounts, statusFilter, onStatusFilter, onToggleFavorite, favoriteActive, caseLinkForRow, onOpenCases }) {
  // 상담 D안처럼: 왼쪽 대학 목록에서 고르면 오른쪽에 그 대학의 전형 행만 크게 보여 줍니다(페이지 나눔 없음).
  const [picked, setPicked] = useState("");
  const [open, setOpen] = useState(() => new Set());
  const cutsOf = useAdmissionCuts();
  const groups = useMemo(() => {
    const map = new Map();
    // 같은 대학의 같은 전형·모집단위·판정·조건이 여러 자료에서 겹쳐 들어오면 한 줄만 보여 줍니다.
    const seen = new Set();
    rows.forEach(row => {
      const dup = [row.university, row.track, row.department, row.evaluation?.status, row.evaluation?.ruleText, row.evaluation?.studentSum ?? "", row.evaluation?.year ?? ""].join("|");
      if (seen.has(dup)) return;
      seen.add(dup);
      const key = row.university || "대학 미지정"; if (!map.has(key)) map.set(key, []); map.get(key).push(row);
    });
    // 이름만 다른 같은 전형(같은 모집단위 · 같은 판정·조건)도 하나로 합칩니다.
    return Array.from(map, ([university, items]) => ({ university, items: mergeDuplicateTracks(items.map(row => ({ ...row, admissionType: `${row.university}|${row.department || ""}` }))).map(({ __index, aliases, ...row }) => ({ ...row, mergedAliases: aliases })) }));
  }, [rows]);
  const active = groups.find(group => group.university === picked) || groups[0] || null;
  const okCount = group => group.items.filter(row => ["satisfied", "no-minimum"].includes(row.evaluation.status)).length;
  const badCount = group => group.items.filter(row => row.evaluation.status === "unsatisfied").length;
  // 전형이 3개 이하인 대학은 고르자마자 근거를 펼쳐 오른쪽 상세를 채웁니다.
  useEffect(() => { if (active && active.items.length <= 3) setOpen(new Set(active.items.map(row => `${row.university}-${row._index}`))); }, [active?.university]); // eslint-disable-line react-hooks/exhaustive-deps
  const toggle = key => setOpen(current => { const next = new Set(current); next.has(key) ? next.delete(key) : next.add(key); return next; });
  const statusTabs = <div className="co-filters cw-judgment no-print" role="group" aria-label="모의 판정 필터">
    <b>모의 판정</b>
    {[["all","전체"],["satisfied","충족"],["unsatisfied","미충족"],["review","별도 확인"]].map(([key,label]) =>
      <button key={key} type="button" data-kdn-bare data-judgment={key} aria-pressed={statusFilter === key} onClick={() => onStatusFilter(key)}>
        {label} <span>{statusCounts[key].toLocaleString("ko-KR")}</span>
      </button>)}
    <small>충족에 최저 없음 포함</small>
  </div>;
  return <div className="kdn-minb">
    <CollegeTable caption="대학 탐색" rows={rows} admission statusTabs={statusTabs}
      renderMajor={(row,navigation)=><AdmissionMajor {...navigation} row={row} cuts={collegeRecord(row,row.evaluation,cutsOf(row)).fields} subjects={subjects} grades={mockGrades} round={round}
        selected={favoriteActive(collegeFavorite(row))} onFavorite={onToggleFavorite ? ()=>onToggleFavorite(collegeFavorite(row)) : null}/>}
      details={row=>collegeRecord(row,row.evaluation,cutsOf(row),true)}
      onSelect={row=>setPicked(row.university || "대학 미지정")}
      isFavorite={row=>favoriteActive(collegeFavorite(row))}
      onFavorite={onToggleFavorite ? (row=>onToggleFavorite(collegeFavorite(row))) : null} />
    {groups.length > 0 && <div className="kdn-minb-ex">
    <aside className="kdn-minb-list" aria-label="대학 목록">
      <div className="hd"><b>대학 {groups.length}곳</b><small>전형 {rows.length}개</small></div>
      {groups.map(group => { const ok = okCount(group), bad = badCount(group), n = group.items.length, region = group.items[0]?.region; return <button key={group.university} type="button" data-kdn-bare className={`it${group === active ? " is-on" : ""}`} onClick={() => setPicked(group.university)}>
        <b>{group.university}</b>
        <small>{region && region !== "미지정" ? `${region} · ` : ""}전형 {n}개</small>
        <span className="st">{bad > 0 && <em className="bad">미충족 {bad}</em>}<em className={ok === n ? "ok all" : "ok"}>{ok}/{n}</em></span>
        <i className="mt"><i style={{ width: `${(ok / Math.max(1, n)) * 100}%` }} /></i>
      </button>; })}
    </aside>
    <div className="kdn-minb-detail">
    {[active].filter(Boolean).map(group => {
      const first = group.items[0];
      const caseLink = caseLinkForRow({ ...first, department: "", track: "" });
      const ok = group.items.filter(row => ["satisfied", "no-minimum"].includes(row.evaluation.status)).length;
      return <section key={group.university} className="kdn-minb-uni">
        <header>
          <b>{group.university}</b>
          {first.region && first.region !== "미지정" && <span className="rg">{first.region}</span>}
          <span className="ct">충족 {ok}/{group.items.length}<i className="mt"><em style={{ width: `${(ok / Math.max(1, group.items.length)) * 100}%` }} /></i></span>
          {caseLink.count > 0 && onOpenCases && <button type="button" data-kdn-bare className="cs" onClick={() => onOpenCases(caseLink.university, "", "")}>광덕고 사례 {caseLink.count}건 ›</button>}
        </header>
        <div className="kdn-minb-dsum">{[["전형", group.items.length, ""], ["충족·최저 없음", ok, "ok"], ["미충족", badCount(group), "no"], ["별도 확인", group.items.length - ok - badCount(group), "rv"]].map(([label, value, tone]) => <span key={label} className={tone}><small>{label}</small><b>{value}</b></span>)}{caseLink.count > 0 && <span className="cs"><small>광덕고 사례</small><b>{caseLink.count}건</b></span>}</div>
        {group.items.map(row => {
          const result = row.evaluation;
          const meta = admissionStatusMeta(result.status);
          const key = `${row.university}-${row._index}`;
          const isOpen = open.has(key);
          const hasMinimum = result.status !== "no-minimum" && result.count && result.threshold != null;
          const margin = minimumMargin(result);
          const showCalc = hasMinimum && ["satisfied", "unsatisfied"].includes(result.status) && (result.selectedSubjects || []).length > 0;
          // 계산 줄이 있거나 '최저 없음'이면 근거를 펼치지 않고 한 줄(학년도·요강 쪽·조건)로만 보여 줍니다.
          const metaLine = showCalc || result.status === "no-minimum";
          const studentText = admissionStudentResultText(result);
          const fav = favoriteActive({ source: "admission", university: row.university, region: row.region, department: row.department, admissionType: row.track });
          const detail = result.ruleText || row.historySummary?.decidedCount > 0 || (row.eligibility && row.eligibility.status !== "none") || ["manual", "unlinked"].includes(result.status);
          return <div key={key} className={`kdn-minb-row s-${result.status}${isOpen ? " is-open" : ""}`}>
            <div className="line">
              {onToggleFavorite ? <button type="button" data-kdn-bare className={fav ? "fav is-on" : "fav"} title="상담·관심 대학에 저장" onClick={() => onToggleFavorite({ source: "admission", favoriteKind: "전형", university: row.university, department: row.department, admissionType: row.track, region: row.region, field: (row._fieldTags || []).join(", "), label: `${row.university} ${row.department || row.track || ""}` })}><Star size={14} fill={fav ? "currentColor" : "none"} /></button> : <span />}
              <div className="dep"><b>{row.track || "전형"}</b><span>{row.department || "전 모집단위"}{(row._fieldTags || []).length ? ` · ${row._fieldTags.join("·")}` : ""}</span></div>
              <div className="rule">{result.status === "no-minimum" ? <b className="none">최저 없음</b> : hasMinimum ? <><b>{admissionMinimumText(result)}</b>{(result.subjectsText || row.requiredSubjects) && <AdmissionSubjectRule value={result.subjectsText || row.requiredSubjects} />}</> : <><b className="none">요강 확인</b><small>원문 조건</small></>}</div>
              <div className="mine">{metaLine ? null : hasMinimum && studentText ? <><small>내 {result.ruleType === "each" ? "등급" : `${result.count}합`}</small>{result.ruleType === "each" ? <b className="each" title={studentText}>{(result.selectedSubjects || []).length ? result.selectedSubjects.map(x => x.grade).join("·") : studentText}</b> : <b>{studentText.replace(/^\d합\s*/, "")}</b>}</> : <b className="dash">–</b>}</div>
              <div className="st"><span style={meta.style}>{meta.label}</span>{margin != null && <em className={margin >= 0 ? "up" : "down"}>{margin >= 0 ? (margin === 0 ? "딱 맞음" : `${margin} 여유`) : `${-margin} 부족`}</em>}
                <span className="act">{detail && !metaLine && <button type="button" data-kdn-bare className="more" onClick={() => toggle(key)} aria-expanded={isOpen}>{isOpen ? "접기" : "근거"}</button>}{row.guideDocs.length ? row.guideDocs.slice(0, 1).map(docItem => <PdfLink key={docItem.id || docItem.url} docItem={docItem} compact />) : null}</span></div>
            </div>
            {showCalc && <MinimumCalcStrip className="in-row" result={result} grades={mockGrades} advice={result.status === "unsatisfied" ? row.improvementAdvice : null} />}
            {metaLine && <div className="kdn-minb-meta">
              <span className="m">{[result.year ? `${result.year}학년도 ${result.yearMismatch ? "참고" : "기준"}` : "", result.source ? (String(result.source).match(/\d+쪽/)?.[0] ? `요강 ${String(result.source).match(/\d+쪽/)[0]}` : "요강") : "", row.historySummary?.decidedCount > 0 ? `최근 ${row.historySummary.decidedCount}회 중 ${row.historySummary.satisfiedCount}회 충족` : ""].filter(Boolean).join(" · ")}</span>
              {showCalc && minimumExtraTags(result.reason).map(text => <span key={text} className="c">{text}</span>)}
              {row.eligibility && row.eligibility.status !== "none" && <span className="c warn">지원자격 · {row.eligibility.label}</span>}
              {showCalc && result.ruleText && <span className="o" title={result.ruleText}>원문 {result.ruleText}</span>}
            </div>}
            {!metaLine && isOpen && <div className="detail">
              {result.year && <span><b>{result.year}학년도</b> {result.yearMismatch ? "참고 기준" : "기준"}</span>}
              {result.ruleText && <span>{result.ruleText}</span>}
              {result.reason && <span>{result.reason}</span>}
              {result.source && <span className="src">{result.source}</span>}
              {row.historySummary?.decidedCount > 0 && <span>최근 {row.historySummary.decidedCount}회 중 <b>{row.historySummary.satisfiedCount}회</b> 충족</span>}
              {row.eligibility && row.eligibility.status !== "none" && <span className="elg">지원자격 · {row.eligibility.label}</span>}
            </div>}
          </div>;
        })}
      </section>;
    })}
    </div>
    </div>}
  </div>;
}

function collegeFavorite(row) {
  return {source:"admission", favoriteKind:"전형", university:row.university, department:row.department, admissionType:row.track, region:row.region, field:(row._fieldTags || []).join(", "), label:`${row.university} ${row.department || row.track || ""}`};
}
function collegeRecord(row, evaluation, cuts, withReflection=!cuts) {
  const result=evaluation || {};
  const status=result.status;
  const bounds=key=>{
    const values=(cuts || []).map(cut=>cut[key]).filter(value=>value!=null);
    return values.length ? [Math.min(...values),Math.max(...values)] : null;
  };
  const range=key=>{
    const found=bounds(key);
    if (!found) return "–";
    const [a,b]=found;
    return a===b ? fmt2(a) : fmt2(a)+"–"+fmt2(b);
  };
  const fields={"모집단위":row.department||"전체","전형":row.track||row.admissionType||"–","지역":row.region||"–",
    ...(cuts && {"50% 컷":range("cut50"),"70% 컷":range("cut70")}),
    ...(withReflection && {"반영 과목":row.reflection||row.requiredSubjects||"–"}),
    "수능 최저":status==="no-minimum" ? "없음" : (result.count && result.threshold!=null ? admissionMinimumText(result) : result.ruleText||"확인 필요"),
    "모의 판정":status ? admissionStatusMeta(status).label : "확인 필요"};
  return {key:[row.university,row.region,row.department,row.track,row.id,row._index].join("|"),university:row.university,department:row.department||"",status,fields,
    cuts:cuts && {"50% 컷":bounds("cut50"),"70% 컷":bounds("cut70")}};
}

// 대학 탐색 목록의 등급컷. 관심 대학과 같은 연결 규칙(대학·캠퍼스·모집단위·전형)을 쓰고,
// 대학별로 묶어 기억해 두어 목록 전체를 정렬해도 느려지지 않는다. 자료는 읽기만 한다.
function useAdmissionCuts() {
  const [data,setData]=useState(null);
  useEffect(()=>{
    let active=true;
    loadSusiNaviBetaData().then(value=>{if(active)setData(value||null);}).catch(()=>{});
    return ()=>{active=false;};
  },[]);
  return useMemo(()=>{
    const groups=new Map(), found=new Map();
    (data?.records || []).forEach(record=>{
      const key=universityKey(record?.[3]);
      if (!groups.has(key)) groups.set(key,[]);
      groups.get(key).push(record);
    });
    return row=>{
      const key=[row.university,row.region,row.department,row.track].join("|");
      if (found.has(key)) return found.get(key);
      const records=groups.get(universityKey(row.university)) || [];
      const unit=normalizeAdmissionLookupKey(row.department).match(/^(전체|전체모집단위|전모집단위|전계열|공통|인문|자연|예체능)?(?:계열)?$/);
      // 모집단위를 나누지 않은 전형은 그 대학(또는 계열) 모집단위 전체의 범위를 보여 준다.
      const matched=unit
        ? records.filter(record=>!/인문|자연|예체능/.test(unit[1]||"") || record?.[6]===unit[1])
          .flatMap(record=>favoriteNaviCutRows({records:[record]},row.university,row.region,record?.[5] || record?.[4] || ""))
        : favoriteNaviCutRows({records},row.university,row.region,row.department);
      const cuts=cutsForFavorite(collegeFavorite(row),matched);
      found.set(key,cuts);
      return cuts;
    };
  },[data]);
}

function admissionStatusMeta(status) {
  const map = {
    satisfied: { label: "충족", style: admissionStatus.success },
    unsatisfied: { label: "미충족", style: admissionStatus.danger },
    "no-minimum": { label: "최저 없음", style: admissionStatus.noMinimum },
    manual: { label: "조건 확인", style: admissionStatus.warning },
    unlinked: { label: "최저 자료 미연결", style: admissionStatus.warning },
    unavailable: { label: "성적 미입력", style: admissionStatus.neutral },
  };
  return map[status] || { label: "판정 불가", style: admissionStatus.neutral };
}

function PdfLink({ docItem, compact = false }) {
  const [opening, setOpening] = useState(false);
  const reflection = admissionDocumentType(docItem) === "reflection";
  const fallback = reflection ? "교과 반영표" : "모집요강";
  const label = compact ? (reflection ? "반영표" : "요강") : (docItem.label || docItem.year || `${fallback} 보기`);
  const style = { ...pdfLinkStyle, ...(compact ? pdfLinkCompactStyle : {}), border: 0, cursor: "pointer" };
  const openDocument = async event => {
    event?.preventDefault?.();
    if (opening) return;
    if (docItem.dataKey) {
      setOpening(true);
      try {
        const blob = await readAdmissionDocument(docItem.dataKey);
        const objectUrl = URL.createObjectURL(blob);
        window.open(objectUrl, "_blank", "noopener,noreferrer");
        setTimeout(() => URL.revokeObjectURL(objectUrl), 120000);
      } catch (error) {
        window.alert(`모집요강 파일을 열지 못했습니다. (${error?.message || error})`);
      } finally { setOpening(false); }
      return;
    }
    if (docItem.url) window.open(docItem.url, "_blank", "noopener,noreferrer");
  };
  return (
    <button type="button" onClick={openDocument} style={style} title={docItem.fileName || docItem.label || fallback}>
      {opening ? <Loader2 size={compact ? 11 : 13} className="spin" /> : <FileText size={compact ? 11 : 13} />} {label} <ExternalLink size={compact ? 9 : 11} />
    </button>
  );
}

function StudentIdentityBanner({ sid, name, grade, classNumber, number, entryYear, gradeSystem, viewType = "grades", actions = null }) {
  const location = [
    grade != null ? `${grade}학년` : null,
    classNumber != null ? `${Number(classNumber)}반` : null,
    number != null ? `${Number(number)}번` : null,
  ].filter(Boolean).join(" ");
  const admissionView = viewType === "admission";
  const favoritesView = viewType === "favorites";

  return (
    <div className="student-identity-banner" style={{ ...studentBanner.box, ...(admissionView || favoritesView ? studentBanner.admissionBox : {}) }}>
      <div className="student-identity-top" style={studentBanner.topRow}>
        <div className="student-identity-main" style={studentBanner.main}>
          <div className="student-identity-eyebrow" style={{ ...studentBanner.eyebrow, ...(admissionView ? studentBanner.admissionEyebrow : {}) }}>{favoritesView ? "학생 관심대학·상담" : admissionView ? "학생 대학 탐색" : "학생 성적 리포트"}</div>
          <div className="student-identity-title-row" style={studentBanner.titleRow}>
            <span className="student-identity-name" style={studentBanner.identity}>{sid}{name ? ` ${name}` : ""}</span>
            <span className="student-identity-tag" style={{ ...studentBanner.titleTag, ...(admissionView ? studentBanner.admissionTitleTag : favoritesView ? studentBanner.favoritesTitleTag : studentBanner.gradeTitleTag) }}>{favoritesView ? "관심대학·상담" : admissionView ? "대학 탐색" : "성적 분석"}</span>
          </div>
          <div className="student-identity-subtitle" style={studentBanner.subtitle}>{favoritesView ? "상담 기록과 저장한 대학·학과의 지원 기준·광덕고 사례를 함께 확인합니다." : admissionView ? "현재 성적과 대학별 지원 기준을 비교하고 관심 대학으로 이어지는 탐색 화면입니다." : "학기별 내신 성적과 성취도 흐름을 확인합니다."}</div>
          <div className="student-identity-badges" style={studentBanner.badges}>
            {location && <span style={studentBanner.badge}>{location}</span>}
            <span style={studentBanner.badge}>{entryYear}학년도 입학생</span>
            <span style={{ ...studentBanner.badge, ...studentBanner.gradeBadge, ...(admissionView ? studentBanner.admissionGradeBadge : {}) }}>{gradeSystem}등급제</span>
          </div>
        </div>
        {actions && <div style={studentBanner.actions}>{actions}</div>}
      </div>
    </div>
  );
}
function SectionHeading({ title, description }) {
  return (
    <div className="section-heading" style={{ marginBottom: 12 }}>
      <div className="section-heading-title" style={{ fontWeight: 800, fontSize: 15, color: "#2b2620" }}>{title}</div>
      {description && <div className="section-heading-description" style={{ fontSize: 11.8, color: "#8a8578", marginTop: 4, lineHeight: 1.5 }}>{description}</div>}
    </div>
  );
}

function AverageComparison({ groups, displaySemesterKeys, latest, entryYear, gradeScale }) {
  const [pickedYear, pickYear] = useState("");
  const years = [...new Set(displaySemesterKeys.map(key => key[0]))];
  const currentYear = years.includes(pickedYear) ? pickedYear : latest?.[0] || years.at(-1);
  const averageField = gradeScale === 9 ? "avg9" : "avg5";
  const semesterField = gradeScale === 9 ? "perSemester9" : "perSemester5";
  const number = value => asNumber(value) == null ? <span className="kdrp-missing">–</span> : Number(value).toFixed(2);
  const tone = value => { const level = heatLevel(asNumber(value), gradeScale); return level === 0 ? undefined : level < 3 ? "good" : level > 3 ? "low" : undefined; };
  return <>
    {years.length > 1 && <div className="kdrp-key">
      <select aria-label="표에 표시할 학년" value={currentYear} onChange={e => pickYear(e.target.value)}>
        {years.map(year => <option key={year} value={year}>{year}학년</option>)}
      </select>
    </div>}
    <div className="kdrp-comparison">
      {[["교과", CATEGORY_GROUP_NAMES], ["계열", COMBINATION_GROUP_NAMES]].map(([label, names]) => {
        const best = Math.min(...names.map(name => asNumber(groups[name]?.[averageField])).filter(n => n != null));
        return <section key={label}>
          <h4 title={`${gradeScale}등급 기준 · 학점 가중평균`}>{label}별 평균</h4>
          <table aria-label={`${label}별 평균`} className="kdrp-table">
            <thead>
              <tr>
                <th scope="col" rowSpan={2}>{label === "계열" ? "교과 조합" : "교과"}</th>
                {years.map(year => <th key={year} scope="colgroup" colSpan={2} data-year-hidden={year !== currentYear}>
                  {Number(entryYear) + Number(year) - 1}년
                </th>)}
                <th scope="col" rowSpan={2}>전체 평균</th>
              </tr>
              <tr>{displaySemesterKeys.map(key => <th key={key} scope="col" data-year-hidden={key[0] !== currentYear}
                title={semesterCalendarLabel(key, entryYear)} aria-label={semesterCalendarLabel(key, entryYear)}>{key}</th>)}</tr>
            </thead>
            <tbody>{names.map(name => {
              const group = groups[name];
              const avg = asNumber(group?.[averageField]);
              return <tr key={name}>
                <th scope="row" title={name}>{CATEGORY_META[name]?.label || name}</th>
                {displaySemesterKeys.map(key => <td key={key} data-year-hidden={key[0] !== currentYear} data-tone={tone(group?.[semesterField]?.[SEMESTER_KEYS.indexOf(key)])}>
                  {number(group?.[semesterField]?.[SEMESTER_KEYS.indexOf(key)])}
                </td>)}
                <td data-best={avg != null && avg === best || undefined} title={avg != null && avg === best ? "최우수" : undefined}>{avg != null && avg === best ? <b><Star size={13} aria-label="최우수" />{number(avg)}</b> : number(avg)}</td>
              </tr>;
            })}</tbody>
          </table>
        </section>;
      })}
    </div>
  </>;
}

function GradeScaleSelector({ value, onChange, method = DEFAULT_REPORT_METHOD, onMethodChange, betaGroup = "전교과", onBetaGroupChange, betaStatus = "idle", defaultPending = false, partial, onRetry }) {
  const betaActive = value === 9 && method === "statistical";
  const failed = ["empty","error"].includes(betaStatus);
  const betaMessage = partial
    ? "통계표에 환산값이 없는 평균은 –로 표시합니다. 다른 기준 교과를 선택해 보세요."
    : "일반고 통계 기반 추정값이며 대학별 공식 환산등급은 아닙니다.";
  return (
    <div className="kdrp-scale">
      <div className="kdrp-scale-line">
        <strong>내신 등급 기준</strong>
        <div className="kdrp-switch" role="group" aria-label="내신 등급 기준">
          <button type="button" data-kdn-bare aria-pressed={value === 5} onClick={() => onChange(5)}>5등급제 원등급</button>
          <button type="button" data-kdn-bare aria-pressed={value === 9 && method === "legacy"} title="원등급 × 2 − 1"
            onClick={() => { onChange(9); onMethodChange?.("legacy"); }}>기존 9등급 환산</button>
          <button type="button" data-kdn-bare aria-pressed={betaActive}
            onClick={() => { onChange(9); onMethodChange?.("statistical"); if (failed) onRetry?.(); }}>통계 Beta 9등급</button>
        </div>
        {value === 9 && <span>과목별 성적표는 기존 환산 유지 (원등급 × 2 − 1)</span>}
      </div>
      {defaultPending && <span role="status">{failed
        ? "통계표를 불러올 수 없어 5등급 원등급을 표시합니다. 통계 Beta를 누르면 다시 시도합니다." : "통계 변환표를 불러오는 중입니다."}</span>}
      {betaActive && <div className="kdrp-beta">
        <label>통계표 기준 교과
          <select value={betaGroup} onChange={event => onBetaGroupChange?.(event.target.value)}>
            {REPORT_BETA_GROUPS.map(group => <option key={group}>{group}</option>)}
          </select>
        </label>
        <span role="status">{betaMessage}</span>
      </div>}
    </div>
  );
}

function CategoryBadge({ category, showLabel = false }) {
  const key = CATEGORY_META[category] ? category : resolveCategoryKey(category, category);
  const meta = CATEGORY_META[key] || CATEGORY_META.기타;
  const label = showLabel ? meta.label : meta.short;
  const parts = String(label).split("/");
  return (
    <span style={{ ...categoryBadgeBase, background: meta.background, color: meta.color, border: `1px solid ${meta.color}33` }}>
      {parts.length > 1 ? <>{parts[0]}/<wbr />{parts.slice(1).join("/")}</> : label}
    </span>
  );
}

function CourseTypeBadge({ meta }) {
  const resolved = meta || SUBJECT_TYPE_META.기타;
  return (
    <span
      style={{
        ...courseTypeBadge.base,
        color: resolved.color,
        background: resolved.background,
        borderColor: resolved.border,
      }}
      title={resolved.type || "과목유형 미분류"}
    >
      {resolved.short || "기타"}
    </span>
  );
}

function MockSumCards({ sums }) {
  return (
    <div className="ln-mock-sum" style={mockSum.grid}>
      {[
        ["2합", sums.sum2],
        ["3합", sums.sum3],
        ["4합", sums.sum4],
      ].map(([label, value]) => (
        <div key={label} style={mockSum.card}>
          <div style={mockSum.label}>{label}</div>
          <div style={mockSum.value}>{value ?? "-"}</div>
          <div style={mockSum.caption}>최적 등급 합</div>
        </div>
      ))}
    </div>
  );
}

/* ============================================================
   관리자/선생님: 학생 학번으로 성적 조회
   ============================================================ */
function StudentLookup({
  roster,
  gdb,
  homeroomClass,
  isAdmin,
  initialView = "grades",
  selectedSid,
  onSelectedSidChange,
  sharedQuery,
  onSharedQueryChange,
  showViewTabs = true,
  hideSearch = false,
  favorites = [],
  onToggleFavorite,
  focusUniversity = "",
  onOpenCases,
  onBackToConsultation,
  onClearFocus,
}) {
  const [localQuery, setLocalQuery] = useState("");
  const [localSid, setLocalSid] = useState(null);
  const [view, setView] = useState(initialView);
  // 학생별 분석·시뮬레이션은 새로 열고 교사가 보고 있던 페이지 위치만 이어 간다.
  const reportLocation = useRef("school");

  const controlledSid = selectedSid !== undefined;
  const controlledQuery = sharedQuery !== undefined;
  const sid = controlledSid ? selectedSid : localSid;
  const query = controlledQuery ? sharedQuery : localQuery;

  const updateSid = value => {
    if (controlledSid) onSelectedSidChange?.(value);
    else setLocalSid(value);
  };
  const updateQuery = value => {
    if (controlledQuery) onSharedQueryChange?.(value);
    else setLocalQuery(value);
  };

  useEffect(() => {
    setView(initialView);
  }, [initialView]);

  useEffect(() => {
    const exactId = query.trim();
    if (!sid && exactId && roster?.[exactId]) updateSid(exactId);
  }, [query, sid, roster]); // eslint-disable-line

  const candidates = useMemo(() => {
    let entries = Object.entries(roster || {});
    if (!isAdmin && homeroomClass) entries = entries.filter(([, student]) => String(student.class) === String(homeroomClass));
    if (!query.trim()) return [];
    const q = query.trim();
    return entries.filter(([id, student]) => id.includes(q) || (student.name || "").includes(q)).slice(0, 8);
  }, [query, roster, isAdmin, homeroomClass]);

  const chooseStudent = id => {
    updateQuery(id);
    updateSid(id);
    setView(initialView);
  };

  return (
    <div>
      {!isAdmin && homeroomClass && <div style={{ fontSize: 12, color: "#8a8578", marginBottom: 10 }}>담당 반({homeroomClass}반) 학생만 조회할 수 있습니다.</div>}
      {!hideSearch && <div style={searchBox.box}>
        <Search size={16} color="#a39d8c" />
        <input
          value={query}
          onChange={event => {
            const nextValue = event.target.value;
            updateQuery(nextValue);
            const trimmed = nextValue.trim();
            if (!/^\d{5}$/.test(trimmed) && trimmed !== String(sid || "")) updateSid(null);
            setView(initialView);
          }}
          placeholder="학번 또는 이름으로 검색"
          style={searchBox.input}
        />
      </div>}
      {!hideSearch && candidates.length > 0 && !sid && (
        <div style={searchBox.list}>
          {candidates.map(([id, student]) => (
            <button key={id} style={searchBox.item} onClick={() => chooseStudent(id)}>
              <span style={{ fontWeight: 600 }}>{student.name}</span>
              <span style={{ color: "#a39d8c", fontSize: 11.5 }}>{student.class}반 {student.number}번 · {id}</span>
            </button>
          ))}
        </div>
      )}
      {sid && (
        <div style={{ marginTop: 16 }}>
          {showViewTabs && (
            <div style={lookupTabs.box}>
              <button onClick={() => setView("grades")} style={{ ...lookupTabs.button, ...(view === "grades" ? lookupTabs.active : {}) }}>성적 리포트</button>
              <button onClick={() => setView("admission")} style={{ ...lookupTabs.button, ...(view === "admission" ? lookupTabs.active : {}) }}>대학 지원 진단</button>
            </div>
          )}
          {view === "grades"
            ? <StudentGradeReport key={`${sid}-grades`} reportLocation={reportLocation} sid={sid} gdb={gdb} mode="grades" studentInfo={roster?.[sid]} />
             : <StudentAdmissionView key={`${sid}-admission`} sid={sid} gdb={gdb} studentInfo={roster?.[sid]} favorites={favorites} onToggleFavorite={onToggleFavorite} focusUniversity={focusUniversity} onOpenCases={onOpenCases} onBackToConsultation={onBackToConsultation} onClearFocus={onClearFocus} />}
        </div>
      )}
    </div>
  );
}


// 새 UI 상담 화면 맨 위: 학생 요약 카드(+ 관심대학·상담 단계에서는 수시 지원 구성 6칸을 옆에).
function NewCounselHeader({ canSwitchStudent, collegeView, sid, gdb, student, studentInfo, favoriteCount, showPlan, onOpenPlan }) {
  const planItems = useSupportPlanItems(sid);
  const identity = studentViewIdentityMeta({ sid, gdb, studentInfo });
  // 요약 카드의 '9등급 환산'은 NAVI와 같은 환산 방식(기존/통계 기반)과 자료를 씁니다.
  const {data:naviData, status} = useReportBetaData(!!student && student.gradeSystem !== 9);
  const naviGrade = useStudentNaviGrade(naviData, student);
  // 요약 카드 한 줄 + (관심대학·상담 단계에서는) 지원 구성 6칸 한 줄을 위아래로 붙여 둡니다.
  return <div className={collegeView ? "no-print cw-summary" : "no-print"} style={{ display: "grid", gap: 12, marginBottom: 16 }}>
    <CounselStudentSummary canSwitchStudent={canSwitchStudent} compact={collegeView} student={student} identity={identity} favoriteCount={favoriteCount} planCount={planItems?.length} onOpenPlan={onOpenPlan} naviGrade={naviGrade} tableStatus={status} />
    <GradeSimPresetChips sid={student?.sid} />
    {showPlan && <SupportPlanSlots items={planItems} onOpen={onOpenPlan} />}
  </div>;
}

function studentViewIdentityMeta({ sid, gdb, studentInfo }) {
  const semesterCandidates = WORK_YEAR > FIRST_YEAR ? [] : SEMESTER_KEYS.map(key => gdb.semesterData?.[key]?.students?.[sid] || null).filter(Boolean);
  const latestSemesterRecord = semesterCandidates.slice().reverse()[0] || null;
  const metaRecord = Array.isArray(gdb.studentAccounts)
    ? gdb.studentAccounts.find(student => String(student.id) === String(sid))
    : gdb.studentAccounts?.[sid];
  const entryYear = inferEntryYear({ studentInfo, metaRecord, sid, latestSemesterRecord, cohortSettings: gdb.cohortSettings });
  const grade = asNumber(studentInfo?.grade) ?? asNumber(String(sid).charAt(0)) ?? 1;
  const gradeSystem = entryYear >= 2025 ? 5 : 9;
  return {
    latestSemesterRecord,
    metaRecord,
    entryYear,
    grade,
    gradeSystem,
    name: studentInfo?.name || latestSemesterRecord?.name || metaRecord?.name || "",
    classNumber: studentInfo?.class ?? latestSemesterRecord?.class ?? metaRecord?.class,
    number: studentInfo?.number ?? latestSemesterRecord?.number ?? metaRecord?.number,
  };
}

function favoriteCategory(item) {
  const department = String(item?.department || "").trim();
  const admissionType = favoriteCaseAdmissionType(item);
  // Older saved items may carry a detailed track while their category says 학과.
  if (department && !["전체", "대학 전체"].includes(department) && favoriteAdmissionSelection(item).track) return "전형";
  if (["대학", "학과", "전형"].includes(item?.favoriteKind)) return item.favoriteKind;
  if (item?.source === "admission") return "전형";
  if (department && !["전체", "대학 전체"].includes(department)) return "학과";
  if (admissionType) return "전형";
  return "대학";
}
function favoriteCaseAdmissionType(item) {
  if(item?.track||item?.detailType)return String(item.track||item.detailType).trim();
  const value = String(item?.admissionType || "").trim();
  return /수시\s*NAVI|수시나비|Beta/i.test(value) ? "" : value;
}

export function favoriteNaviCutRows(betaData, university, region = "", department = "", admissionType = "") {
  const targetUniversity = universityKey(university);
  const targetCampus = admissionCampusLabel(university, region);
  const targetDepartment = normalizeAdmissionLookupKey(department);
  if (!targetUniversity || !targetDepartment) return [];
  const campusRecords = (betaData?.records || []).filter(row => {
    if (universityKey(row?.[3]) !== targetUniversity) return false;
    const rowCampus = admissionCampusLabel(row?.[3], row?.[1]);
    return !(targetCampus && rowCampus && targetCampus !== rowCampus);
  });
  // 학과명이 정확히 같은 모집단위가 있으면 그것만 씁니다. 예전에는 이름 일부만 겹쳐도 함께 가져와
  // 같은 전형이 다른 학과 컷으로 두 번 보이는 문제가 있었습니다.
  const records = pickUnitRecords(campusRecords, department);
  const multiUnit = new Set(records.map(row => normalizeAdmissionLookupKey(row?.[5] || row?.[4]))).size > 1;
  const rows = [];
  records.forEach(row => {
    [["교과", row?.[7] || []], ["종합", row?.[8] || []]].forEach(([kind, items]) => {
      items.forEach(item => {
        const typeName = String(item?.[0] || kind);
        const cut50 = asNumber(item?.[1]);
        const cut70 = asNumber(item?.[2]);
        if (cut50 == null && cut70 == null) return;
        rows.push({
          kind,
          name: typeName,
          normalizedType: normalizeAdmissionLookupKey(typeName),
          cut50,
          cut70,
          department: row?.[5] || department,
          unitLabel: multiUnit ? (row?.[5] || "") : "",
          source: item?.[5] || "",
        });
      });
    });
  });
  const selection=favoriteAdmissionSelection({admissionType});
  const sourceRows = rows.filter(item => (!selection.type || item.kind===selection.type)
    && (!selection.track || favoriteTrackKey(item.name)===favoriteTrackKey(selection.track)));
  // 같은 모집단위·같은 전형이 컷이 다르게 여러 번 들어온 경우(2026 모집단위 여러 곳 통합)는 한 줄로 묶고 가운데값을 씁니다.
  return collapseCutRows(sourceRows);
}
function naviCutText(item) {
  if (!item) return "";
  const c50 = item.cut50 == null ? "-" : Math.round(item.cut50 * 100) / 100;
  const c70 = item.cut70 == null ? "-" : Math.round(item.cut70 * 100) / 100;
  return `${item.kind} · 50% ${c50} · 70% ${c70}`;
}


function formatStoredFileSize(size) {
  const value = Number(size || 0);
  if (!value) return "";
  if (value < 1024) return `${value}B`;
  if (value < 1024 * 1024) return `${Math.round(value / 102.4) / 10}KB`;
  return `${Math.round(value / 1024 / 102.4) / 10}MB`;
}


// ── 상담 인쇄: 관심 대학 카드를 요약 표로 바꾸기 ─────────────────────────────
const pcText = node => String(node?.textContent || "").replace(/\s+/g, " ").trim();
// 자식 요소가 없는 글자 조각들을 순서대로 모아 구분자로 잇습니다(인쇄 복제본은 화면에 붙어 있지 않아 innerText를 못 씀).
const pcLeaves = (node, skip = null) => {
  const out = [];
  const walk = el => {
    if (!el || (skip && el.matches?.(skip))) return;
    const kids = Array.from(el.children || []);
    const ownText = Array.from(el.childNodes || []).some(node => node.nodeType === 3 && node.textContent.trim());
    // 자식 요소가 없거나, '지원 <b>4건</b>'처럼 글자와 요소가 섞여 있으면 통째로 한 조각
    if (!kids.length || ownText) { const t = pcText(el); if (t) out.push(t); return; }
    kids.forEach(walk);
  };
  walk(node);
  return out;
};
const pcEl = (tag, className, text) => { const el = document.createElement(tag); if (className) el.className = className; if (text != null) el.textContent = text; return el; };
function compactFavoritePrintCard(card) {
  const university = pcText(card.querySelector(".favorite-print-university"));
  const count = pcText(card.querySelector(".favorite-print-count"));
  const studentTag = card.querySelector(".counseling-print-card-student");
  const sources = [
    ["지원 기준", card.querySelector(".favorite-print-source-admission")],
    ["광덕고 사례", card.querySelector(".favorite-print-source-cases")],
    ["NAVI 컷", card.querySelector(".favorite-print-source-navi")],
  ].map(([label, box]) => {
    if (!box) return null;
    const pills = Array.from(box.querySelectorAll(".favorite-print-navi-cut-pill")).map(pill => pcLeaves(pill).join(" "));
    const text = pills.length ? pills.join(" / ") : pcLeaves(box, ".favorite-print-source-label").join(" · ");
    return [label, text.replace(/(\d)건/g, "$1")];
  }).filter(Boolean);
  const items = Array.from(card.querySelectorAll(".favorite-print-item")).map(item => {
    const dept = pcText(item.querySelector(".favorite-print-department-line b"));
    const kind = pcText(item.querySelector(".favorite-print-kind"));
    const track = pcText(item.querySelector(".favorite-print-track-line b"));
    const cuts = Array.from(item.querySelectorAll(".favorite-print-item-navi-cuts small")).map(node => ({ text: pcText(node), band: node.dataset?.band || "" })).filter(cut => cut.text);
    const rows = [];
    item.querySelectorAll(".kd-counsel-type").forEach(type => {
      const kindName = pcText(type.querySelector(":scope>summary>b"));
      type.querySelectorAll(".kd-counsel-minimum").forEach(minimum => {
        const pill = minimum.querySelector(".kd-status-pill");
        const raw = pcText(minimum.querySelector(".kd-counsel-print-rule"));
        const m = raw.match(/^(\d{4})학년도\s*(?:참고\s*)?기준\s*·\s*(.*)$/);
        rows.push({ kind: kindName, name: pcText(minimum.querySelector(":scope>summary>b")), year: m ? m[1] : "", rule: (m ? m[2] : raw) || "-", status: pcText(pill), tone: (pill?.className.match(/is-([a-z-]+)/) || [])[1] || "" });
      });
    });
    const course = item.querySelector(".kd-course-details");
    const courseTitle = course ? pcText(course.querySelector("summary span")) : "";
    const courseStatus = course ? pcText(course.querySelector("summary strong")) : "";
    const groups = course ? Array.from(course.querySelectorAll(".kd-course-group-title")).map(title => {
      const chips = title.nextElementSibling?.classList.contains("kd-course-chips") ? Array.from(title.nextElementSibling.querySelectorAll("span")) : [];
      const name = s => pcText(s).replace(/^[✓○]\s*/, "").replace(/^★\s*/, "★");
      return { label: pcText(title).replace(/^여러 대학 공통\s*/, ""), done: chips.filter(c => c.classList.contains("is-matched")).map(name), todo: chips.filter(c => !c.classList.contains("is-matched") && !c.classList.contains("kd-course-overflow")).map(name) };
    }) : [];
    const note = !rows.length && !course ? pcText(item.querySelector(".favorite-print-item-body")) : "";
    return { dept, kind, track, cuts, rows, courseTitle, courseStatus, groups, note };
  });
  // 새 구조로 바꿔 끼웁니다.
  card.textContent = "";
  card.classList.add("pc-card");
  if (studentTag) card.appendChild(studentTag);
  const head = pcEl("header", "pc-head");
  head.appendChild(pcEl("b", "pc-uni", university));
  if (count) head.appendChild(pcEl("span", "pc-count", count));
  card.appendChild(head);
  // 학과 줄에 NAVI 컷이 이미 보이면 위쪽 요약의 NAVI 칸은 뺍니다(같은 숫자 두 번 방지).
  const shownSources = items.some(item => item.cuts.length) ? sources.filter(([label]) => label !== "NAVI 컷") : sources;
  if (shownSources.length) {
    const grid = pcEl("div", `pc-src n${shownSources.length}`);
    shownSources.forEach(([label, text]) => { const cell = pcEl("div"); cell.appendChild(pcEl("small", null, label)); cell.appendChild(pcEl("span", null, text || "-")); grid.appendChild(cell); });
    card.appendChild(grid);
  }
  items.forEach((item, index) => {
    const sec = pcEl("section", "pc-item");
    const h = pcEl("div", "pc-item-head");
    h.appendChild(pcEl("i", null, String(index + 1)));
    h.appendChild(pcEl("b", null, item.dept || "학과 미지정"));
    const meta = [item.kind, item.track && !/기준 보기/.test(item.track) ? item.track : ""].filter(Boolean).join(" · ");
    if (meta) h.appendChild(pcEl("small", null, meta));
    sec.appendChild(h);
    // 전형별 NAVI 컷마다 상향·소신·적정·안정·하향 판정을 색 배지로 붙입니다.
    if (item.cuts.length) {
      const strip = pcEl("div", "pc-bands");
      strip.appendChild(pcEl("em", null, "NAVI 컷 판정"));
      item.cuts.forEach(cut => {
        const chip = pcEl("span", `pc-band is-${SUPPORT_BAND_META[cut.band]?.key || "none"}`);
        chip.appendChild(pcEl("b", null, cut.band || "판정 없음"));
        chip.appendChild(pcEl("span", null, cut.text));
        strip.appendChild(chip);
      });
      sec.appendChild(strip);
    }
    if (item.rows.length) {
      const table = pcEl("table", "pc-min");
      const years = Array.from(new Set(item.rows.map(row => row.year).filter(Boolean)));
      const oneYear = years.length === 1 ? years[0] : "";
      const thead = pcEl("thead"); const tr = pcEl("tr");
      ["유형", "전형", oneYear ? `수능최저 (${oneYear}학년도 기준)` : "수능최저", "판정"].forEach(label => tr.appendChild(pcEl("th", null, label)));
      thead.appendChild(tr); table.appendChild(thead);
      const tbody = pcEl("tbody");
      item.rows.forEach(row => {
        const r = pcEl("tr");
        r.appendChild(pcEl("td", "k", row.kind));
        r.appendChild(pcEl("td", "n", row.name));
        const rule = /^미적용$/.test(row.rule) ? "없음" : row.rule;
        const ruleCell = pcEl("td", "r", rule);
        if (row.year && !oneYear) ruleCell.appendChild(pcEl("small", null, ` ${row.year}`));
        r.appendChild(ruleCell);
        const st = pcEl("td", "s"); st.appendChild(pcEl("span", `pc-pill is-${row.tone}`, row.status.replace(/^모평 기준\s*/, "") || "-")); r.appendChild(st);
        tbody.appendChild(r);
      });
      table.appendChild(tbody); sec.appendChild(table);
    }
    if (item.groups.length || item.courseTitle) {
      const box = pcEl("div", "pc-course");
      const t = pcEl("div", "pc-course-head"); t.appendChild(pcEl("b", null, item.courseTitle || "권장과목")); if (item.courseStatus) t.appendChild(pcEl("em", null, item.courseStatus)); box.appendChild(t);
      item.groups.forEach(group => {
        const line = pcEl("p");
        line.appendChild(pcEl("b", null, group.label));
        if (group.done.length) line.appendChild(pcEl("span", "done", `✓ ${group.done.join(", ")}`));
        if (group.todo.length) line.appendChild(pcEl("span", "todo", `미이수 ${group.todo.join(", ")}`));
        box.appendChild(line);
      });
      sec.appendChild(box);
    }
    if (item.note) sec.appendChild(pcEl("p", "pc-note", item.note));
    card.appendChild(sec);
  });
}

export function printCounselingHistory(options = {}) {
  if (typeof window === "undefined" || typeof document === "undefined") return;
  const includeNotes = options.notes !== false;
  const includeFavorites = Boolean(options.favorites);
  const includeSurvey = Boolean(options.survey);
  const includeSummary = Boolean(options.summary);
  const paper = String(options.paper || "A4").toUpperCase() === "B4" ? "B4" : "A4";
  if (!includeNotes && !includeFavorites && !includeSurvey && !includeSummary) return;
  const source = document.querySelector(".counseling-print-root");
  if (!source) return;

  // 메인 앱 DOM을 숨긴 채 window.print()를 호출하면 브라우저/프린트 미리보기 시점에 따라
  // 복제 노드가 사라져 빈 페이지가 되는 경우가 있었습니다. 인쇄 문서를 전용 iframe에
  // 완전히 격리해 상담 화면의 현재 렌더 상태와 관계없이 안정적으로 출력합니다.
  const clone = source.cloneNode(true);
  clone.classList.add("counseling-print-root-clone");
  clone.querySelectorAll(".no-print,button").forEach(node => node.remove());
  // 다크 모드 화면의 어두운 배경·밝은 글자색(인라인)이 인쇄물에 그대로 찍히지 않도록, 인쇄 복제본에서는 색 지정을 지우고
  // 인쇄용 CSS(밝은 종이 기준)만 쓰게 합니다.
  if (getUiMode() === "dark") clone.querySelectorAll("[style]").forEach(node => ["background", "background-color", "background-image", "color", "border-color", "box-shadow"].forEach(prop => node.style.removeProperty(prop)));
  // Print compact track/status/year summaries instead of all expanded cards.
  clone.querySelectorAll('.kd-counsel-type').forEach(node => { node.open = true; });
  clone.querySelectorAll('.kd-counsel-minimum').forEach(node => { node.open = true; });
  clone.querySelectorAll('.kd-course-details').forEach(node => { node.open = true; });
  clone.querySelectorAll('.favorite-print-item-detail').forEach(node => { node.open = true; });
  clone.querySelectorAll('.counseling-print-note').forEach(node => {
    if ((node.textContent || '').length > 1800) node.classList.add('is-long-note');
  });
  if (!includeNotes) clone.querySelectorAll(".counseling-print-notes").forEach(node => node.remove());
  if (!includeFavorites) clone.querySelectorAll(".counseling-print-favorites").forEach(node => node.remove());
  if (!includeSurvey) clone.querySelectorAll(".counseling-print-survey").forEach(node => node.remove());
  if (!includeSummary) clone.querySelectorAll(".counseling-print-summary").forEach(node => node.remove());
  clone.querySelectorAll(".counseling-print-survey [hidden],.counseling-print-summary").forEach(node => node.removeAttribute("hidden"));
  // 인쇄 순서: 사전 설문 → 상담 기록 → 관심 대학 → 지원 구성 요약. 첫 묶음 다음부터는 묶음마다 새 쪽에서 시작합니다.
  const sections = [".counseling-print-survey", ".counseling-print-notes", ".counseling-print-favorites", ".counseling-print-summary"].map(selector => clone.querySelector(selector)).filter(Boolean);
  sections.forEach((node, index) => { clone.appendChild(node); node.classList.toggle("pk-new-page", index > 0); });
  clone.querySelectorAll(".kd-consult-body").forEach(node => { if (!node.textContent.trim()) node.remove(); });
  if (!includeNotes) clone.classList.add('is-favorites-only');
  // 관심 대학 카드는 화면 구조를 그대로 찍지 않고, 한눈에 보이는 인쇄 전용 요약으로 다시 짭니다.
  clone.querySelectorAll('.favorite-print-card').forEach(compactFavoritePrintCard);
  const studentLabel = clone.querySelector('.student-identity-name')?.textContent || '상담 자료';
  clone.querySelectorAll('.favorite-print-card').forEach((node,index) => {
    const label=document.createElement('div');
    label.className='counseling-print-card-student';
    label.textContent=`${studentLabel} · 관심 대학 카드 ${index+1}`;
    node.prepend(label);
  });

  const frame = document.createElement("iframe");
  frame.setAttribute("title", "상담 기록 인쇄");
  frame.setAttribute("aria-hidden", "true");
  frame.style.cssText = `position:fixed;left:-12000px;top:0;width:${paper === "B4" ? "226mm" : "192mm"};height:${paper === "B4" ? "330mm" : "278mm"};border:0;background:#fff;pointer-events:none;`;
  document.body.appendChild(frame);

  let cleaned = false;
  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    try { frame.remove(); } catch { /* already removed */ }
  };
  const printWindow = frame.contentWindow;
  const printDocument = frame.contentDocument || printWindow?.document;
  if (!printWindow || !printDocument) { cleanup(); return; }

  try {
    printDocument.open();
    const counselingPrintCss = (themeCss + supportDecisionCss + COUNSELING_PRINT_CSS + counselingCss + SURVEY_CSS + PLAN_SUMMARY_CSS + COUNSELING_PRINT_SKIN).replace("@page{size:A4 portrait;margin:9mm 9mm 10mm}", `@page{size:${paper} portrait;margin:${paper === "B4" ? "11mm 12mm 12mm" : "9mm 9mm 10mm"}}`);
    printDocument.write(`<!doctype html><html lang="ko"><head><meta charset="utf-8"><link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/static/pretendard.css"><meta name="viewport" content="width=device-width,initial-scale=1"><title>상담 기록</title><style>${counselingPrintCss}</style></head><body class="print-counseling-history ${paper === "B4" ? "counseling-paper-b4" : ""}">${clone.outerHTML}</body></html>`);
    printDocument.close();
  } catch { cleanup(); return; }

  printWindow.addEventListener("afterprint", cleanup, { once: true });
  const startPrint = () => {
    if (cleaned) return;
    try {
      printWindow.focus();
      printWindow.print();
    } catch { cleanup(); }
  };
  let printScheduled = false;
  const waitForLayout = () => {
    if (printScheduled || cleaned) return;
    printScheduled = true;
    const fontsReady = printDocument.fonts?.ready || Promise.resolve();
    Promise.resolve(fontsReady).catch(() => null).finally(() => {
      printWindow.requestAnimationFrame(() => printWindow.requestAnimationFrame(() => printWindow.setTimeout(startPrint, 80)));
    });
  };
  frame.addEventListener("load", waitForLayout, { once: true });
  // about:blank → document.write 전환에서 load 이벤트가 매우 빨리 지나가는 브라우저도 있어 타이머를 안전망으로 둡니다.
  window.setTimeout(waitForLayout, 60);

  // 미리보기에서 오래 머무르는 경우에도 문서가 중간에 삭제되지 않도록 여유 있게 정리합니다.
  window.setTimeout(cleanup, 5 * 60 * 1000);
}


// 상담 인쇄 스킨(새 UI 톤): 잉크·회색 + 주황 포인트, 본문 10pt 이상, 파란 상자·작은 글씨 정리.
// 위 인쇄 CSS들 뒤에 붙어 같은 요소를 덮어씁니다(화면에는 영향 없음).
const COUNSELING_PRINT_SKIN = `
@media print, screen {
html body.print-counseling-history{--pk-ink:#1f2430;--pk-soft:#3d4555;--pk-muted:#6b7280;--pk-line:#e3e6ec;--pk-bg:#f6f7fa;--pk-acc:#d4521b;--pk-acc-soft:#fff3ec;color:var(--pk-ink)!important;background:#fff!important}
html body.print-counseling-history .counseling-print-root-clone{font-family:Pretendard,"Noto Sans KR","Apple SD Gothic Neo","Malgun Gothic",sans-serif!important;font-size:10pt!important;line-height:1.55!important;color:var(--pk-ink)!important;letter-spacing:-.01em}
html body.print-counseling-history .counseling-print-root-clone *{border-color:var(--pk-line)!important;text-shadow:none!important}
/* 글씨체 하나로: 화면 일부 요소의 KDRound(지마켓)·숫자 전용 글꼴이 섞여 들어오지 않게 */
html body.print-counseling-history .counseling-print-root-clone,html body.print-counseling-history .counseling-print-root-clone *,html body.print-counseling-history .counseling-print-root-clone *::before,html body.print-counseling-history .counseling-print-root-clone *::after{font-family:Pretendard,"Noto Sans KR","Apple SD Gothic Neo","Malgun Gothic",sans-serif!important;font-style:normal!important;font-variant-numeric:tabular-nums;letter-spacing:-.01em!important}

/* 학생 머리글 */
html body.print-counseling-history .counseling-print-root-clone .student-identity-banner{padding:0 0 3mm!important;border:0!important;border-bottom:.6mm solid var(--pk-ink)!important;border-radius:0!important;background:none!important}
html body.print-counseling-history .counseling-print-root-clone .student-identity-eyebrow{font-size:8.5pt!important;font-weight:700!important;color:var(--pk-muted)!important;letter-spacing:0!important}
html body.print-counseling-history .counseling-print-root-clone .student-identity-name{font-size:19pt!important;font-weight:900!important;color:var(--pk-ink)!important}
html body.print-counseling-history .counseling-print-root-clone .student-identity-tag,html body.print-counseling-history .counseling-print-root-clone .student-identity-badges>span{padding:.6mm 2.4mm!important;border:.25mm solid var(--pk-line)!important;border-radius:99px!important;background:var(--pk-bg)!important;color:var(--pk-soft)!important;font-size:8.5pt!important;font-weight:700!important}

/* 구역 제목 */
html body.print-counseling-history .counseling-print-root-clone .section-heading-title{display:flex!important;align-items:center;gap:2mm;font-size:13pt!important;font-weight:900!important;color:var(--pk-ink)!important}
html body.print-counseling-history .counseling-print-root-clone .section-heading-title::before{content:"";width:1.2mm;height:4.6mm;border-radius:1mm;background:var(--pk-acc)}
html body.print-counseling-history .counseling-print-root-clone .section-heading-description{font-size:8.5pt!important;color:var(--pk-muted)!important}
html body.print-counseling-history .counseling-print-root-clone :is(.counseling-print-notes,.counseling-print-favorites){border:0!important;background:none!important;box-shadow:none!important;padding:0!important}

/* 상담 기록 */
html body.print-counseling-history .counseling-print-root-clone .counseling-print-note{padding:3.2mm 4mm!important;border:.25mm solid var(--pk-line)!important;border-left:1.2mm solid var(--pk-acc)!important;border-radius:2mm!important;background:#fff!important;break-inside:avoid}
html body.print-counseling-history .counseling-print-root-clone .counseling-print-note b,html body.print-counseling-history .counseling-print-root-clone .counseling-print-note strong{color:var(--pk-ink)!important}
html body.print-counseling-history .counseling-print-root-clone .counseling-print-note-text{font-size:10.5pt!important;line-height:1.75!important;color:var(--pk-ink)!important}

/* 관심 대학 카드 */
html body.print-counseling-history .counseling-print-root-clone .favorite-print-card{padding:3.2mm 3.6mm!important;border:.3mm solid var(--pk-line)!important;border-radius:3mm!important;background:#fff!important;box-shadow:none!important}
html body.print-counseling-history .counseling-print-root-clone .counseling-print-card-student{font-size:8pt!important;font-weight:700!important;color:var(--pk-muted)!important;border:0!important;padding:0 0 1.5mm!important;background:none!important}
html body.print-counseling-history .counseling-print-root-clone .favorite-print-header{padding:0 0 1.8mm!important;border:0!important;border-bottom:.25mm solid var(--pk-line)!important;background:none!important}
html body.print-counseling-history .counseling-print-root-clone .favorite-print-university{font-size:14.5pt!important;font-weight:900!important;color:var(--pk-ink)!important}
html body.print-counseling-history .counseling-print-root-clone .favorite-print-count{font-size:8.5pt!important;color:var(--pk-muted)!important}
html body.print-counseling-history .counseling-print-root-clone .favorite-print-source-grid{gap:2.2mm!important}
html body.print-counseling-history .counseling-print-root-clone .favorite-print-source-box{padding:2mm 2.6mm!important;border:0!important;border-radius:2mm!important;background:var(--pk-bg)!important;box-shadow:none!important}
html body.print-counseling-history .counseling-print-root-clone .favorite-print-source-label{font-size:8pt!important;font-weight:800!important;color:var(--pk-muted)!important;background:none!important;padding:0!important}
html body.print-counseling-history .counseling-print-root-clone .favorite-print-source-box b{font-size:10.5pt!important;font-weight:800!important;color:var(--pk-ink)!important}
html body.print-counseling-history .counseling-print-root-clone .favorite-print-source-box :is(span,small){color:var(--pk-soft)!important;font-size:8.8pt!important}
html body.print-counseling-history .counseling-print-root-clone .favorite-print-source-box>div>span{background:#fff!important;border:.25mm solid var(--pk-line)!important;border-radius:1.5mm!important}
html body.print-counseling-history .counseling-print-root-clone .favorite-print-navi-cut-pill{background:#fff!important;border:.25mm solid var(--pk-line)!important;border-radius:1.5mm!important}
html body.print-counseling-history .counseling-print-root-clone .favorite-print-navi-cut-pill b{font-size:9pt!important}

/* 학과 줄 */
html body.print-counseling-history .counseling-print-root-clone .favorite-print-item{border:0!important;border-left:.5mm solid #9aa3b2!important;border-radius:0!important;background:none!important;padding-left:3mm!important}
html body.print-counseling-history .counseling-print-root-clone :is(.favorite-print-grid,.favorite-print-item,.favorite-print-item-detail,.favorite-print-item-body){display:block!important}
html body.print-counseling-history .counseling-print-root-clone .favorite-print-card{display:block!important}
html body.print-counseling-history .counseling-print-root-clone .favorite-print-item-body>*+*{margin-top:1.8mm}
html body.print-counseling-history .counseling-print-root-clone :is(article.favorite-print-card,.favorite-print-items,.favorite-print-item,.favorite-print-item-detail,.favorite-print-item-body,.kd-counsel-facts){break-inside:auto!important;page-break-inside:auto!important}
html body.print-counseling-history .counseling-print-root-clone :is(.kd-counsel-type,.kd-course-details,.counseling-print-note,.favorite-print-source-grid){break-inside:avoid!important;page-break-inside:avoid!important}
html body.print-counseling-history .counseling-print-root-clone .favorite-print-item-detail>summary{background:none!important;border:0!important;padding:1.5mm 0!important}
html body.print-counseling-history .counseling-print-root-clone .favorite-print-department-number{background:var(--pk-ink)!important;color:#fff!important;border:0!important}
html body.print-counseling-history .counseling-print-root-clone .favorite-print-department-line b{font-size:12.5pt!important;font-weight:900!important;color:var(--pk-ink)!important}
html body.print-counseling-history .counseling-print-root-clone :is(.favorite-print-department-label,.favorite-print-track-label,.favorite-print-kind){background:var(--pk-bg)!important;color:var(--pk-muted)!important;border:0!important;font-size:7.8pt!important}
html body.print-counseling-history .counseling-print-root-clone .favorite-print-track-line b{font-size:9.5pt!important;color:var(--pk-soft)!important}
html body.print-counseling-history .counseling-print-root-clone .favorite-print-item-navi-cuts :is(em,small){font-size:8.5pt!important;color:var(--pk-muted)!important;font-style:normal!important}
html body.print-counseling-history .counseling-print-root-clone .favorite-print-course-preview :is(em,small){font-size:8.3pt!important;color:var(--pk-soft)!important;font-style:normal!important;background:var(--pk-bg)!important;border:0!important}

/* 수능최저 묶음 */
html body.print-counseling-history .counseling-print-root-clone .kd-counsel-facts h4{font-size:11pt!important;font-weight:900!important;color:var(--pk-ink)!important}
html body.print-counseling-history .counseling-print-root-clone .kd-counsel-facts>small{display:none!important}
html body.print-counseling-history .counseling-print-root-clone .kd-counsel-facts{display:flex!important;flex-wrap:wrap;gap:1.6mm 2mm!important;align-items:flex-start}
html body.print-counseling-history .counseling-print-root-clone .kd-counsel-facts>*{flex:1 1 100%;min-width:0}
html body.print-counseling-history .counseling-print-root-clone .kd-counsel-facts>.kd-counsel-type{flex:1 1 calc(50% - 1mm);max-width:calc(50% - 1mm)}
html body.print-counseling-history .counseling-print-root-clone .kd-counsel-facts>.kd-counsel-type:has(.kd-counsel-minimum + .kd-counsel-minimum){flex-basis:100%;max-width:100%}
html body.print-counseling-history .counseling-print-root-clone .kd-counsel-facts>h4{grid-column:1/-1;margin:0!important}
html body.print-counseling-history .counseling-print-root-clone .kd-counsel-facts>.kd-counsel-type{margin:0!important}
html body.print-counseling-history .counseling-print-root-clone .kd-counsel-facts>:not(.kd-counsel-type):not(h4){grid-column:1/-1}
html body.print-counseling-history .counseling-print-root-clone .kd-counsel-minimum>summary{display:flex!important;align-items:center;justify-content:space-between;gap:2mm;flex-wrap:wrap}
html body.print-counseling-history .counseling-print-root-clone .kd-counsel-facts>.kd-counsel-type:has(.kd-counsel-minimum + .kd-counsel-minimum){grid-column:1/-1}
html body.print-counseling-history .counseling-print-root-clone .kd-counsel-type{border:.25mm solid var(--pk-line)!important;border-radius:2mm!important;background:#fff!important;box-shadow:none!important}
html body.print-counseling-history .counseling-print-root-clone .kd-counsel-type>summary{background:var(--pk-bg)!important;border:0!important;border-bottom:.25mm solid var(--pk-line)!important;padding:1.1mm 2.6mm!important}
html body.print-counseling-history .counseling-print-root-clone .kd-counsel-type>summary b{font-size:10pt!important;font-weight:900!important;color:var(--pk-ink)!important}
html body.print-counseling-history .counseling-print-root-clone .kd-counsel-type>summary :is(span,small){font-size:8.5pt!important;color:var(--pk-muted)!important}
html body.print-counseling-history .counseling-print-root-clone .kd-counsel-minimum{border:0!important;border-bottom:.25mm dashed var(--pk-line)!important;border-radius:0!important;background:none!important;box-shadow:none!important;padding:1mm 2.6mm!important}
html body.print-counseling-history .counseling-print-root-clone .kd-counsel-minimum:last-child{border-bottom:0!important}
html body.print-counseling-history .counseling-print-root-clone .kd-counsel-minimum>summary b{font-size:10pt!important;font-weight:800!important;color:var(--pk-ink)!important}
html body.print-counseling-history .counseling-print-root-clone .kd-counsel-print-rule{font-size:8.5pt!important;line-height:1.4!important;color:var(--pk-soft)!important}
html body.print-counseling-history .counseling-print-root-clone .kd-status-pill{border-radius:99px!important;font-size:8pt!important;font-weight:800!important;padding:.4mm 2.2mm!important;border:.25mm solid #d7dce4!important;background:#f3f4f6!important;color:var(--pk-soft)!important}
html body.print-counseling-history .counseling-print-root-clone .kd-status-pill.is-satisfied{background:#e8f5ec!important;border-color:#b7e0c3!important;color:#15803d!important}
html body.print-counseling-history .counseling-print-root-clone .kd-status-pill.is-unsatisfied{background:#fdecea!important;border-color:#f5c2bd!important;color:#b91c1c!important}
html body.print-counseling-history .counseling-print-root-clone .kd-status-pill:is(.is-manual,.is-unavailable){background:#fff7e6!important;border-color:#f0d3a8!important;color:#8a5a12!important}

/* 권장과목 */
html body.print-counseling-history .counseling-print-root-clone .kd-course-details{border:.25mm solid var(--pk-line)!important;border-radius:2mm!important;background:#fff!important}
html body.print-counseling-history .counseling-print-root-clone .kd-course-details>summary{background:none!important;color:var(--pk-ink)!important;font-size:10pt!important;font-weight:900!important}
html body.print-counseling-history .counseling-print-root-clone .kd-course-details>summary strong{color:var(--pk-acc)!important}
html body.print-counseling-history .counseling-print-root-clone .kd-course-group-title b{font-size:9pt!important;color:var(--pk-ink)!important}
html body.print-counseling-history .counseling-print-root-clone .kd-course-chips span{background:#fff!important;border:.25mm solid var(--pk-line)!important;color:var(--pk-soft)!important;font-size:8pt!important;padding:.3mm 1.8mm!important}
html body.print-counseling-history .counseling-print-root-clone .kd-course-chips span.is-matched{background:#e8f5ec!important;border-color:#b7e0c3!important;color:#15803d!important}
html body.print-counseling-history .counseling-print-root-clone .kd-course-details :is(small,p){font-size:7.6pt!important;line-height:1.4!important;margin:.6mm 0!important;color:var(--pk-muted)!important}
html body.print-counseling-history .counseling-print-root-clone .kd-course-details{padding:2mm 3mm!important}
html body.print-counseling-history .counseling-print-root-clone .kd-course-chips{gap:1mm!important;margin:.8mm 0 1.2mm!important}
html body.print-counseling-history .counseling-print-root-clone .kd-course-group-title{margin:1mm 0 0!important}
html body.print-counseling-history .counseling-print-root-clone :is(.kd-counsel-type,.kd-course-details,.kd-counsel-facts){margin-top:1.6mm!important;margin-bottom:0!important}
/* 관심 대학 요약 카드(인쇄 전용 구조) */
html body.print-counseling-history .counseling-print-root-clone .favorite-print-grid{display:block!important}
html body.print-counseling-history .counseling-print-root-clone article.pc-card{display:block!important;margin:0 0 4mm!important;padding:3.2mm 3.6mm!important;border:.3mm solid var(--pk-line)!important;border-radius:2.5mm!important;break-inside:avoid!important;page-break-inside:avoid!important;break-before:auto!important;page-break-before:auto!important;break-after:auto!important;page-break-after:auto!important}
html body.print-counseling-history .counseling-print-root-clone .pc-head{display:flex;align-items:baseline;gap:2.5mm;padding-bottom:1.6mm;border-bottom:.3mm solid var(--pk-ink)}
html body.print-counseling-history .counseling-print-root-clone .pc-uni{font-size:13.5pt;font-weight:900;color:var(--pk-ink)}
html body.print-counseling-history .counseling-print-root-clone .pc-count{font-size:8.5pt;color:var(--pk-muted)}
html body.print-counseling-history .counseling-print-root-clone .pc-src{display:grid;grid-template-columns:1fr 1.2fr 1.6fr;gap:1.6mm;margin:1.8mm 0 2mm}
html body.print-counseling-history .counseling-print-root-clone .pc-src>div{display:grid;gap:.4mm;padding:1.4mm 2mm;border-radius:1.5mm;background:var(--pk-bg)}
html body.print-counseling-history .counseling-print-root-clone .pc-src small{font-size:7.6pt;font-weight:800;color:var(--pk-muted)}
html body.print-counseling-history .counseling-print-root-clone .pc-src span{font-size:9pt;font-weight:700;color:var(--pk-ink);line-height:1.4}
html body.print-counseling-history .counseling-print-root-clone .pc-item{margin-top:2mm}
html body.print-counseling-history .counseling-print-root-clone .pc-item-head{display:flex;align-items:baseline;flex-wrap:wrap;gap:1mm 2mm;margin-bottom:1.2mm}
html body.print-counseling-history .counseling-print-root-clone .pc-item-head i{display:inline-grid;place-items:center;width:4.4mm;height:4.4mm;border-radius:1mm;background:var(--pk-ink);color:#fff;font-style:normal;font-size:8pt;font-weight:900;align-self:center}
html body.print-counseling-history .counseling-print-root-clone .pc-item-head b{font-size:11.5pt;font-weight:900;color:var(--pk-ink)}
html body.print-counseling-history .counseling-print-root-clone .pc-item-head small{font-size:8.5pt;color:var(--pk-muted)}
html body.print-counseling-history .counseling-print-root-clone .pc-cut{margin-left:auto;font-size:8.5pt;font-weight:700;color:var(--pk-soft)}
html body.print-counseling-history .counseling-print-root-clone table.pc-min{width:100%;border-collapse:collapse;font-size:9pt;table-layout:fixed}
html body.print-counseling-history .counseling-print-root-clone table.pc-min th{padding:1mm 1.6mm;background:var(--pk-bg);color:var(--pk-muted);font-size:7.8pt;font-weight:800;text-align:left;border-bottom:.25mm solid var(--pk-line)}
html body.print-counseling-history .counseling-print-root-clone table.pc-min th:nth-child(1){width:11%}html body.print-counseling-history .counseling-print-root-clone table.pc-min th:nth-child(2){width:24%}html body.print-counseling-history .counseling-print-root-clone table.pc-min th:nth-child(4){width:15%;text-align:center}
html body.print-counseling-history .counseling-print-root-clone table.pc-min td{padding:1.1mm 1.6mm;border-bottom:.25mm solid var(--pk-line);vertical-align:top;color:var(--pk-ink);line-height:1.4}
html body.print-counseling-history .counseling-print-root-clone table.pc-min td.k{color:var(--pk-muted);font-weight:700}
html body.print-counseling-history .counseling-print-root-clone table.pc-min td.n{font-weight:800}
html body.print-counseling-history .counseling-print-root-clone table.pc-min td.r{color:var(--pk-soft)}
html body.print-counseling-history .counseling-print-root-clone table.pc-min td.r small{font-size:7.4pt;color:var(--pk-muted)}
html body.print-counseling-history .counseling-print-root-clone table.pc-min td.s{text-align:center}
html body.print-counseling-history .counseling-print-root-clone .pc-pill{display:inline-block;padding:.2mm 1.8mm;border-radius:99px;border:.25mm solid #d7dce4;background:#f3f4f6;color:var(--pk-soft);font-size:7.8pt;font-weight:800;white-space:nowrap}
html body.print-counseling-history .counseling-print-root-clone .pc-pill.is-satisfied{background:#e8f5ec;border-color:#b7e0c3;color:#15803d}
html body.print-counseling-history .counseling-print-root-clone .pc-pill.is-unsatisfied{background:#fdecea;border-color:#f5c2bd;color:#b91c1c}
html body.print-counseling-history .counseling-print-root-clone .pc-pill:is(.is-manual,.is-unavailable,.is-unlinked){background:#fff7e6;border-color:#f0d3a8;color:#8a5a12}
html body.print-counseling-history .counseling-print-root-clone .pc-course{margin-top:1.6mm;padding:1.4mm 2mm;border-radius:1.5mm;background:var(--pk-bg)}
html body.print-counseling-history .counseling-print-root-clone .pc-course-head{display:flex;justify-content:space-between;gap:2mm;font-size:8.8pt}
html body.print-counseling-history .counseling-print-root-clone .pc-course-head b{font-weight:900;color:var(--pk-ink)}html body.print-counseling-history .counseling-print-root-clone .pc-course-head em{font-style:normal;font-weight:800;color:var(--pk-acc)}
html body.print-counseling-history .counseling-print-root-clone .pc-course p{margin:.6mm 0 0;font-size:8.4pt;line-height:1.45;color:var(--pk-soft)}
html body.print-counseling-history .counseling-print-root-clone .pc-course p b{margin-right:1.6mm;color:var(--pk-ink)}
html body.print-counseling-history .counseling-print-root-clone .pc-course p .done{color:#15803d;margin-right:2mm}
html body.print-counseling-history .counseling-print-root-clone .pc-course p .todo{color:var(--pk-muted)}
html body.print-counseling-history .counseling-print-root-clone .pc-note{margin:1mm 0 0;font-size:8.8pt;color:var(--pk-soft)}
html body.print-counseling-history .counseling-print-root-clone .pc-src.n2{grid-template-columns:1fr 1.4fr}
html body.print-counseling-history .counseling-print-root-clone .pc-src.n1{grid-template-columns:1fr}
html body.print-counseling-history .counseling-print-root-clone article.pc-card .counseling-print-card-student{margin:0 0 1mm!important;padding:0!important;font-size:7.6pt!important}
html body.print-counseling-history .counseling-print-root-clone .pc-head{margin-top:0!important}
/* 묶음(사전 설문·상담 기록·관심 대학·요약)마다 새 쪽에서 시작 */
html body.print-counseling-history .counseling-print-root-clone {display:block!important}
html body.print-counseling-history .counseling-print-root-clone >.pk-new-page{break-before:page!important;page-break-before:always!important;margin-top:0!important}
html body.print-counseling-history .counseling-print-root-clone >:is(.counseling-print-survey,.counseling-print-notes,.counseling-print-favorites,.counseling-print-summary){margin-top:5mm}
/* 상담 기록: 긴 기록이 잘리지 않게 블록 흐름으로, 날짜 머리는 본문과 떨어지지 않게 */
html body.print-counseling-history .counseling-print-root-clone :is(.counseling-print-notes,.kdn-note-timeline){display:block!important;overflow:visible!important;height:auto!important;max-height:none!important}
html body.print-counseling-history .counseling-print-root-clone .kdn-note-timeline{margin:3mm 0 0!important;padding:0!important;border:0!important}
html body.print-counseling-history .counseling-print-root-clone .kdn-note-timeline>.counseling-print-note::before{display:none!important}
html body.print-counseling-history .counseling-print-root-clone .counseling-print-note{display:block!important;margin:0 0 3mm!important;overflow:visible!important;height:auto!important;max-height:none!important;break-inside:auto!important;page-break-inside:auto!important}
html body.print-counseling-history .counseling-print-root-clone .counseling-print-note>div:first-child{break-after:avoid!important;page-break-after:avoid!important;margin-bottom:1.5mm!important;padding-bottom:1.5mm!important;border-bottom:.25mm dashed var(--pk-line)!important}
html body.print-counseling-history .counseling-print-root-clone .counseling-print-note>div:first-child b{font-size:11pt!important;font-weight:900!important}
html body.print-counseling-history .counseling-print-root-clone .counseling-print-note-text{white-space:pre-wrap!important;orphans:3;widows:3;overflow:visible!important}
html body.print-counseling-history .counseling-print-root-clone .counseling-print-notes .section-heading-title,html body.print-counseling-history .counseling-print-root-clone .counseling-print-notes>div:first-child{break-after:avoid!important;page-break-after:avoid!important}
/* 사전 설문: 묶음 제목 + 질문/답 표 */
html body.print-counseling-history .counseling-print-root-clone .kd-survey{display:block!important;padding:0!important;border:0!important;border-radius:0!important;background:none!important}
html body.print-counseling-history .counseling-print-root-clone .kd-survey-head{display:flex!important;align-items:baseline;gap:3mm;margin:0 0 3mm!important;padding:0 0 2mm!important;border-bottom:.5mm solid var(--pk-ink)!important}
html body.print-counseling-history .counseling-print-root-clone .kd-survey-head>b{display:flex;align-items:center;gap:2mm;font-size:13pt!important;font-weight:900!important;color:var(--pk-ink)!important}
html body.print-counseling-history .counseling-print-root-clone .kd-survey-head>b::before{content:"";width:1.2mm;height:4.6mm;border-radius:1mm;background:var(--pk-acc)}
html body.print-counseling-history .counseling-print-root-clone .kd-survey-head>span{font-size:8.5pt!important;color:var(--pk-muted)!important}
html body.print-counseling-history .counseling-print-root-clone .kd-survey-links{display:none!important}
html body.print-counseling-history .counseling-print-root-clone .kd-survey-grid{display:block!important}
html body.print-counseling-history .counseling-print-root-clone .kd-survey-group{display:block!important;margin:0 0 3.5mm!important;padding:0!important;border-radius:0!important;background:none!important;break-inside:avoid;page-break-inside:avoid}
html body.print-counseling-history .counseling-print-root-clone .kd-survey-group>small{display:block;margin:0 0 1.2mm;padding:1mm 2.5mm;border-radius:1.5mm;background:var(--pk-acc-soft)!important;color:var(--pk-acc)!important;font-size:9.5pt!important;font-weight:900!important}
html body.print-counseling-history .counseling-print-root-clone .kd-survey-group dl{display:grid!important;grid-template-columns:38mm minmax(0,1fr)!important;gap:0!important;margin:0!important;border-top:.25mm solid var(--pk-line)!important}
html body.print-counseling-history .counseling-print-root-clone .kd-survey-group :is(dt,dd){padding:1.6mm 2.4mm!important;border-bottom:.25mm solid var(--pk-line)!important;line-height:1.5!important}
html body.print-counseling-history .counseling-print-root-clone .kd-survey-group dt{background:var(--pk-bg)!important;font-size:8.8pt!important;font-weight:800!important;color:var(--pk-soft)!important}
html body.print-counseling-history .counseling-print-root-clone .kd-survey-group dd{margin:0!important;font-size:10pt!important;color:var(--pk-ink)!important;white-space:pre-wrap;word-break:keep-all;overflow-wrap:anywhere}
/* 관심 대학 전형별 판정 배지 */
html body.print-counseling-history .counseling-print-root-clone .pc-bands{display:flex;flex-wrap:wrap;align-items:center;gap:1.2mm 1.6mm;margin:0 0 1.6mm}
html body.print-counseling-history .counseling-print-root-clone .pc-bands>em{font-style:normal;font-size:7.8pt;font-weight:800;color:var(--pk-muted);margin-right:.6mm}
html body.print-counseling-history .counseling-print-root-clone .pc-band{display:inline-flex;align-items:center;gap:1.4mm;padding:.5mm 2mm .5mm .6mm;border:.3mm solid var(--bl);border-radius:99px;background:#fff;font-size:8.2pt;color:var(--pk-soft)}
html body.print-counseling-history .counseling-print-root-clone .pc-band>b{padding:.2mm 2mm;border-radius:99px;background:var(--b);color:#fff;font-size:8.4pt;font-weight:900}
html body.print-counseling-history .counseling-print-root-clone .pc-band.is-up{--b:#b3413a;--bl:#eeb9b3}html body.print-counseling-history .counseling-print-root-clone .pc-band.is-reach{--b:#c2742a;--bl:#eecb96}html body.print-counseling-history .counseling-print-root-clone .pc-band.is-fit{--b:#a88a12;--bl:#e3cd63}html body.print-counseling-history .counseling-print-root-clone .pc-band.is-safe{--b:#2f8a5a;--bl:#aedcc0}html body.print-counseling-history .counseling-print-root-clone .pc-band.is-down{--b:#2b5588;--bl:#b7cfe9}html body.print-counseling-history .counseling-print-root-clone .pc-band.is-none{--b:#8a94a2;--bl:#d7dee6}
/* 마지막 장 요약 */
html body.print-counseling-history .counseling-print-root-clone .counseling-print-summary .kd-plan-summary{break-before:auto;page-break-before:auto}
}
`;

const COUNSELING_PRINT_CSS = `
.kd-consultation-ui,.kd-consultation-ui button,.kd-consultation-ui input,.kd-consultation-ui textarea,.kd-consultation-ui select{font-family:Pretendard,"Noto Sans KR","Apple SD Gothic Neo","Malgun Gothic",sans-serif!important}
.kd-consultation-ui{font-size:13px;line-height:1.45;color:#27364a;letter-spacing:-.012em}
.kd-consultation-ui button{letter-spacing:-.012em}
.kd-consultation-ui .section-heading-title{font-size:16px!important;line-height:1.3!important;font-weight:900!important}
.kd-consultation-ui .section-heading-description{font-size:11.5px!important;line-height:1.55!important;color:#718096!important}
.kd-consultation-ui .kd-consult-linkhub>div:first-child>span{font-size:10px!important;font-weight:900!important;color:#55708d!important;letter-spacing:.02em}
.kd-consultation-ui .kd-consult-linkhub>div:first-child>b{font-size:13px!important;line-height:1.4!important;color:#273b55!important}
.kd-consultation-ui .kd-consult-linkhub>div:first-child>small{font-size:10.5px!important;line-height:1.5!important;color:#7a8798!important}
.kd-consultation-ui .kd-consult-linkhub-stats>span{display:grid!important;gap:2px!important;min-width:72px!important;padding:7px 8px!important;border:1px solid #dbe4ee!important;border-radius:9px!important;background:#fff!important;text-align:center!important}
.kd-consultation-ui .kd-consult-linkhub-stats small{font-size:9px!important;color:#7a8798!important}
.kd-consultation-ui .kd-consult-linkhub-stats b{font-size:12px!important;line-height:1.15!important;color:#294968!important;font-weight:900!important}
.kd-consultation-ui .favorite-print-university{font-size:15px!important;line-height:1.3!important;font-weight:900!important}
.kd-consultation-ui .favorite-print-source-label{font-size:10px!important}
.kd-consultation-ui .favorite-print-source-box>b{font-size:12.5px!important;line-height:1.35!important}
.kd-consultation-ui .favorite-print-source-box span{font-size:10.5px!important}
.kd-consultation-ui .favorite-print-source-box small{font-size:9.8px!important}
.kd-consultation-ui .favorite-print-navi-cut-pill>b{font-size:11.2px!important;line-height:1.3!important}
.counseling-print-root-clone{display:none}
.counseling-print-option-overlay{position:fixed;inset:0;z-index:1500;display:grid;place-items:center;padding:20px;background:rgba(24,34,49,.42);backdrop-filter:blur(3px)}
.counseling-print-option-modal{width:min(470px,100%);overflow:hidden;border:1px solid #d6e0ec;border-radius:16px;background:#fff;box-shadow:0 22px 60px rgba(29,43,61,.22);font-family:"KDRound","Pretendard","Noto Sans KR","Malgun Gothic",sans-serif}
.counseling-print-option-head{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;padding:16px 17px 12px;border-bottom:1px solid #e6ebf1}.counseling-print-option-head b{display:block;font-size:15px;color:#263b56}.counseling-print-option-head span{display:block;margin-top:4px;font-size:10.5px;line-height:1.5;color:#758397}.counseling-print-option-head button{display:grid;place-items:center;width:30px;height:30px;border:1px solid #d9e1ea;border-radius:8px;background:#fff;color:#64748a;cursor:pointer}
.counseling-print-option-body{display:grid;gap:8px;padding:13px 17px}.counseling-print-option-body label{display:grid;grid-template-columns:auto minmax(0,1fr);gap:9px;align-items:start;padding:11px 12px;border:1px solid #dce4ed;border-radius:11px;background:#fafbfd;cursor:pointer}.counseling-print-option-body label.is-disabled{opacity:.48;cursor:not-allowed}.counseling-print-option-body input{margin-top:2px}.counseling-print-option-body b{display:block;font-size:12px;color:#344c68}.counseling-print-option-body span{display:block;margin-top:3px;font-size:10px;line-height:1.45;color:#7b899a}
.counseling-print-paper-row{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:10px;align-items:center;padding:10px 11px;border:1px solid #dce4ed;border-radius:11px;background:#f7f9fc}.counseling-print-paper-row>span>b{display:block;font-size:11.5px;color:#344c68}.counseling-print-paper-row>span>small{display:block;margin-top:3px;font-size:9.5px;color:#7b899a}.counseling-print-paper-row>div{display:flex;gap:5px}.counseling-print-paper-row button{min-width:48px;border:1px solid #d1dbe7;border-radius:8px;padding:7px 9px;background:#fff;color:#62748a;font-size:10.5px;font-weight:900;cursor:pointer}.counseling-print-paper-row button.is-active{background:#315f95;border-color:#315f95;color:#fff}
.counseling-print-option-actions{display:flex;justify-content:flex-end;gap:7px;padding:12px 17px 16px;border-top:1px solid #edf1f5}.counseling-print-option-actions button{border:1px solid #cfdae6;border-radius:9px;padding:8px 11px;background:#fff;color:#546a82;font-size:11px;font-weight:900;cursor:pointer}.counseling-print-option-actions button.primary{background:#315f95;border-color:#315f95;color:#fff}.counseling-print-option-actions button:disabled{opacity:.45;cursor:not-allowed}
@media print {
  @page{size:A4 portrait;margin:9mm 9mm 10mm}
  html,body{background:#fff!important}
  body.print-counseling-history #root{display:none!important}
  body.print-counseling-history>.counseling-print-root-clone{
    display:grid!important;gap:3mm!important;width:100%!important;max-width:none!important;margin:0!important;padding:0!important;
    color:#1f2d3d!important;background:#fff!important;
    font-family:"Malgun Gothic","Apple SD Gothic Neo","Noto Sans KR",Arial,sans-serif!important;
    font-size:9pt!important;line-height:1.42!important;letter-spacing:-.01em!important;
    -webkit-print-color-adjust:exact!important;print-color-adjust:exact!important;
  }
  body.print-counseling-history.counseling-paper-b4>.counseling-print-root-clone{font-size:9.6pt!important;gap:4mm!important}
  body.print-counseling-history.counseling-paper-b4>.counseling-print-root-clone .counseling-print-note{padding:3.5mm!important}
  body.print-counseling-history.counseling-paper-b4>.counseling-print-root-clone .counseling-print-favorites{font-size:9.2pt!important}
  body.print-counseling-history>.counseling-print-root-clone *,
  body.print-counseling-history>.counseling-print-root-clone *::before,
  body.print-counseling-history>.counseling-print-root-clone *::after{box-sizing:border-box!important;font-family:inherit!important}
  body.print-counseling-history>.counseling-print-root-clone .no-print,
  body.print-counseling-history>.counseling-print-root-clone button{display:none!important}
  body.print-counseling-history>.counseling-print-root-clone [style*="box-shadow"]{box-shadow:none!important}

  /* 학생 정보: 웹 배너 대신 문서 헤더처럼 단순화 */
  .counseling-print-root-clone .counseling-print-student-banner{margin:0!important}
  .counseling-print-root-clone .student-identity-banner{padding:0 0 3mm!important;border:0!important;border-bottom:1.4pt solid #315f95!important;border-radius:0!important;background:#fff!important;box-shadow:none!important}
  .counseling-print-root-clone .student-identity-eyebrow{font-size:7.5pt!important;color:#60738b!important;letter-spacing:.03em!important}
  .counseling-print-root-clone .student-identity-title-row{margin-top:.8mm!important;gap:2mm!important}
  .counseling-print-root-clone .student-identity-name{font-size:14pt!important;line-height:1.12!important;color:#173654!important;font-weight:900!important}
  .counseling-print-root-clone .student-identity-tag{font-size:7.5pt!important;padding:1mm 2mm!important;border-radius:99px!important}
  .counseling-print-root-clone .student-identity-subtitle{display:none!important}
  .counseling-print-root-clone .student-identity-badges{margin-top:1.4mm!important;gap:1.4mm!important}
  .counseling-print-root-clone .student-identity-badges>span{font-size:7.2pt!important;padding:.8mm 1.7mm!important;line-height:1.1!important}

  /* 공통 섹션 */
  .counseling-print-root-clone .section-heading{margin:0 0 2mm!important}
  .counseling-print-root-clone .section-heading-title{font-size:10.5pt!important;line-height:1.2!important;color:#243b57!important;font-weight:900!important}
  .counseling-print-root-clone .section-heading-description{margin-top:.8mm!important;font-size:7pt!important;line-height:1.4!important;color:#6f7e90!important}
  .counseling-print-root-clone .counseling-print-notes{padding:3mm!important;border:1px solid #d7e0ea!important;border-radius:2mm!important;background:#fff!important;gap:2mm!important}
  .counseling-print-root-clone .counseling-print-note{padding:2.3mm 2.6mm!important;border:1px solid #dce3eb!important;border-radius:1.5mm!important;background:#fff!important;break-inside:avoid!important;page-break-inside:avoid!important}
  .counseling-print-root-clone .counseling-print-note p{margin:1.2mm 0 0!important}
  .counseling-print-root-clone .counseling-print-note-text{font-size:8.3pt!important;line-height:1.5!important;color:#293a4d!important;white-space:pre-wrap!important}

  /* 관심 대학: 인쇄용 밀도와 줄바꿈을 별도로 최적화 */
  .counseling-print-root-clone .counseling-print-favorites>div{gap:0!important}
  .counseling-print-root-clone .favorite-print-section{padding:3mm!important;border:1px solid #d7e0ea!important;border-radius:2mm!important;background:#fff!important;box-shadow:none!important;gap:2.2mm!important}
  .counseling-print-root-clone .favorite-print-grid{display:grid!important;grid-template-columns:1fr!important;gap:3mm!important}
  .counseling-print-root-clone .favorite-print-card{padding:3mm!important;border:1px solid #cfd9e5!important;border-radius:2mm!important;background:#fff!important;box-shadow:none!important;gap:2mm!important;break-inside:avoid!important;page-break-inside:avoid!important;overflow:visible!important}
  .counseling-print-root-clone .favorite-print-header{display:block!important;margin:0!important}
  .counseling-print-root-clone .favorite-print-university{font-size:11.2pt!important;line-height:1.25!important;color:#1d334e!important;font-weight:900!important;word-break:keep-all!important;overflow-wrap:anywhere!important}
  .counseling-print-root-clone .favorite-print-count{display:block!important;margin-top:.5mm!important;font-size:7pt!important;color:#728096!important}
  .counseling-print-root-clone .favorite-print-source-grid{display:grid!important;grid-template-columns:minmax(0,1fr) minmax(0,1fr)!important;gap:2mm!important;align-items:stretch!important}
  .counseling-print-root-clone .favorite-print-source-box{min-height:0!important;padding:2.3mm!important;border-radius:1.5mm!important;border:1px solid #d9e2ec!important;background:#f8fafc!important;gap:1mm!important;overflow:visible!important}
  .counseling-print-root-clone .favorite-print-source-navi{grid-column:1/-1!important;background:#f3f7fc!important;border-color:#cbd9e8!important}
  .counseling-print-root-clone .favorite-print-source-label{font-size:7pt!important;line-height:1.2!important;font-weight:900!important;color:#5b6d82!important}
  .counseling-print-root-clone .favorite-print-source-box>b{font-size:9pt!important;line-height:1.3!important;color:#22364e!important;word-break:keep-all!important;overflow-wrap:anywhere!important}
  .counseling-print-root-clone .favorite-print-source-box span{font-size:7.4pt!important;line-height:1.35!important}
  .counseling-print-root-clone .favorite-print-source-box small{font-size:6.7pt!important;line-height:1.3!important}
  .counseling-print-root-clone .favorite-print-source-box [style*="grid-template-columns: repeat(2"]{gap:1.2mm!important}
  .counseling-print-root-clone .favorite-print-source-box [style*="background: rgb(255, 255, 255)"],
  .counseling-print-root-clone .favorite-print-source-box [style*="background: #fff"]{padding:1.6mm!important}
  .counseling-print-root-clone .favorite-print-navi-cut-list{display:grid!important;grid-template-columns:repeat(3,minmax(0,1fr))!important;gap:1.2mm!important}
  .counseling-print-root-clone .favorite-print-navi-cut-pill{padding:1.25mm 1.45mm!important;border-radius:1.2mm!important;background:#fff!important;border:1px solid #d4dfeb!important;gap:.35mm!important;min-width:0!important}
  .counseling-print-root-clone .favorite-print-navi-cut-pill>small{font-size:6.1pt!important;line-height:1.2!important;color:#64758a!important;word-break:keep-all!important;overflow-wrap:anywhere!important}
  .counseling-print-root-clone .favorite-print-navi-cut-pill>b{font-size:6.35pt!important;line-height:1.28!important;color:#244c78!important;font-weight:850!important;word-break:keep-all!important;overflow-wrap:anywhere!important}
  .counseling-print-root-clone .favorite-print-items{display:grid!important;gap:1.2mm!important;padding-top:1.2mm!important;border-top:1px solid #e2e8ef!important}
  .counseling-print-root-clone .favorite-print-item{display:grid!important;grid-template-columns:minmax(0,1fr)!important;gap:.7mm!important;padding:1.7mm 2mm!important;border-radius:1.3mm!important;background:#fff!important;border:1px solid #e0e6ed!important;break-inside:avoid!important}
  .counseling-print-root-clone .favorite-print-item>svg{display:none!important}
  .counseling-print-root-clone .favorite-print-item-text{display:flex!important;align-items:center!important;gap:1.2mm!important;flex-wrap:wrap!important;font-size:7.7pt!important;line-height:1.35!important;min-width:0!important}
  .counseling-print-root-clone .favorite-print-kind{font-size:6.2pt!important;padding:.7mm 1.2mm!important;flex:0 0 auto!important}
  .counseling-print-root-clone .favorite-print-item-text>b{font-size:8.2pt!important;color:#253950!important;word-break:keep-all!important;overflow-wrap:anywhere!important}
  .counseling-print-root-clone .favorite-print-item-text>small{font-size:6.8pt!important;color:#758296!important}
  .counseling-print-root-clone .favorite-print-item-navi-cuts{display:flex!important;align-items:center!important;gap:1mm!important;flex-wrap:wrap!important;margin:0!important;min-width:0!important}
  .counseling-print-root-clone .favorite-print-item-navi-cuts em{font-size:6pt!important;color:#315f91!important}
  .counseling-print-root-clone .favorite-print-item-navi-cuts small{font-size:5.9pt!important;line-height:1.22!important;padding:.55mm 1mm!important;white-space:normal!important;word-break:keep-all!important}

  /* 페이지 나눔 시 카드가 찢어지지 않도록 */
  .counseling-print-root-clone article,.counseling-print-root-clone .favorite-print-source-box{break-inside:avoid!important;page-break-inside:avoid!important}
}
`;

function CounselingAttachmentList({ attachments = [] }) {
  const [opening, setOpening] = useState("");
  const openAttachment = async (file, index) => {
    const key = file.dataKey || `${file.fileName}-${index}`;
    if (file.dataKey) {
      setOpening(key);
      try {
        const stored = await readStorage(file.dataKey, null);
        if (!stored?.dataUrl) throw new Error("첨부파일을 찾지 못했습니다.");
        const anchor = document.createElement("a");
        anchor.href = stored.dataUrl;
        anchor.download = file.fileName || stored.fileName || "상담첨부";
        document.body.appendChild(anchor);
        anchor.click();
        anchor.remove();
      } finally { setOpening(""); }
      return;
    }
    if (file.url) window.open(file.url, "_blank", "noopener,noreferrer");
  };
  if (!attachments.length) return null;
  return <div style={consultationView.attachmentList}>{attachments.map((file,index)=>{const key=file.dataKey||file.path||file.url||`${file.fileName}-${index}`;return <button key={key} type="button" onClick={()=>openAttachment(file,index)} style={consultationView.attachmentLink}><span style={{display:"inline-flex",alignItems:"center",gap:5}}>{opening===key?<Loader2 size={12} className="spin"/>:<Download size={12}/>}<b>{file.fileName||"첨부파일"}</b></span><small>{formatStoredFileSize(file.size)}</small></button>})}</div>;
}

// 새 UI 관심대학 카드 상단: 학생 내신과 이 대학의 지원 기준·광덕고 사례를 큰 숫자 칸으로 보여줍니다.
function FavoriteFactTiles({ studentGrade, cutoffBasis, admissions, cases, accepted, cut50 }) {
  const tile = tone => ({ display: "grid", gap: 5, padding: "12px 14px", borderRadius: 13, minWidth: 0, ...toneTileStyle(tone).tile });
  const label = tone => ({ fontSize: 13, fontWeight: 700, ...toneTileStyle(tone).label });
  const value = { fontSize: 23, fontWeight: 800, lineHeight: 1.1, color: "#141821" };
  const unit = { fontSize: 13, fontWeight: 600, color: "#4a5262" };
  return <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(130px,1fr))", gap: 8 }}>
    <div style={tile("accent")}><span style={label("accent")}>학생 내신 (9등급 환산)</span><b style={value}>{studentGrade == null ? "-" : Number(studentGrade).toFixed(2)}</b><small style={unit}>{cutoffBasis}%컷으로 구간 판정</small></div>
    <div style={tile("blue")}><span style={label("blue")}>지원 기준</span><b style={value}>{admissions}<small style={unit}> 개 전형</small></b></div>
    <div style={tile("teal")}><span style={label("teal")}>광덕고 사례</span><b style={value}>{cases}<small style={unit}> 건 지원 · 합격 {accepted}</small></b></div>
    <div style={tile("purple")}><span style={label("purple")}>합격자 50%컷 (광덕고)</span><b style={value}>{cut50 == null ? "-" : Math.round(cut50 * 100) / 100}</b></div>
  </div>;
}

// 관심대학·상담 D안 가운데 상세: 핵심 숫자 4칸 → 탭(전형별 컷·수능최저·권장과목·광덕고 사례) → 한 줄 판단.
// 기존 카드의 정보를 같은 자료에서 다시 뽑아 한 화면에 들어가게 줄였습니다(인쇄는 기존 카드).
const EXPLORER_TABS = [["cut", "전형별 컷"], ["min", "수능최저"], ["course", "권장과목"], ["case", "광덕고 사례"]];
const explorerMinLabel = ev => {
  if (!ev) return { text: "자료 미연결", tone: "none" };
  if (ev.status === "satisfied") return { text: "충족", tone: "ok" };
  if (ev.status === "unsatisfied") return { text: "미충족", tone: "bad" };
  if (ev.status === "no-minimum") return { text: "최저 없음", tone: "none" };
  if (ev.status === "unavailable") return { text: "모평 필요", tone: "warn" };
  return { text: "원문 확인", tone: "warn" };
};
const explorerMinRule = ev => ev?.count && ev?.threshold != null ? (ev.ruleType === "each" ? `${ev.count}개 각 ${ev.threshold}` : `${ev.count}합 ${ev.threshold}`) : "";
function FavoriteExplorerDetail({ initialItem="", sid, studentName, university, region, items = [], naviData, facts, studentGrade, cutoffBasis = "70", cases = [], onOpenSusiNavi, onOpenCases, onOpenSupportPlan, onToggleFavorite }) {
  const [itemId, setItemId] = useState(initialItem);
  const [tab, setTab] = useState("cut");
  const item = items.find(entry => entry.id === itemId) || items[0];
  if (!item) return null;
  const schoolOnly = !item.department || /^(전체|대학 전체)$/.test(item.department);
  const fact = facts.get(item.id) || {};
  const cuts = favoriteNaviCutRows(naviData, university, region, item.department || "", item.admissionType || "");
  const basis = row => cutoffBasis === "50" ? row.cut50 : row.cut70;
  const hasGrade = studentGrade != null && Number.isFinite(Number(studentGrade));
  const minimums = fact.minimums || [];
  const minFor = row => minimums.find(entry => normalizeAdmissionLookupKey(entry.track) === normalizeAdmissionLookupKey(row.name)) || minimums.find(entry => entry.admissionType === row.kind && minimums.filter(other => other.admissionType === row.kind).length === 1);
  const deptKey = normalizeAdmissionLookupKey(item.department);
  const deptCases = schoolOnly ? cases : cases.filter(row => { const d = normalizeAdmissionLookupKey(row.department); return d && deptKey && (d.includes(deptKey) || deptKey.includes(d)); });
  const shownCases = (deptCases.length ? deptCases : cases).slice().sort((a, b) => (Number(b.admissionYear) || 0) - (Number(a.admissionYear) || 0)).slice(0, 8);
  const accepted = cases.filter(row => row.finalResult === "합격");
  const acceptedGrades = accepted.map(row => asNumber(row.universityGrade ?? row.overallGrade)).filter(v => v != null).sort((a, b) => a - b);
  const median = acceptedGrades.length ? (acceptedGrades.length % 2 ? acceptedGrades[(acceptedGrades.length - 1) / 2] : (acceptedGrades[acceptedGrades.length / 2 - 1] + acceptedGrades[acceptedGrades.length / 2]) / 2) : null;
  const cutValues = cuts.map(basis).filter(v => v != null);
  const cutRange = cutValues.length ? (Math.min(...cutValues) === Math.max(...cutValues) ? fmt2(cutValues[0]) : `${fmt2(Math.min(...cutValues))}–${fmt2(Math.max(...cutValues))}`) : "-";
  const all = [hasGrade ? Number(studentGrade) : null, ...cutValues].filter(v => v != null);
  const lo = all.length ? Math.max(1, Math.floor(Math.min(...all) - 0.3)) : 1, hi = all.length ? Math.ceil(Math.max(...all) + 0.3) : 5;
  const pos = v => Math.max(0, Math.min(100, ((v - lo) / Math.max(0.5, hi - lo)) * 100));
  const bands = cuts.map(row => hasGrade && basis(row) != null ? supportBandFor(studentGrade, basis(row)) : null);
  const progress = fact.progress;
  const matchedSet = new Set(progress?.matchedCourses || []);
  const courses = (progress?.courseGroups || []).filter(([label]) => /핵심|권장/.test(label)).flatMap(([label, list]) => list.map(course => ({ label, course })));
  const minOk = minimums.filter(entry => entry.evaluation?.status === "satisfied").length;
  const minCount = minimums.filter(entry => ["satisfied", "unsatisfied"].includes(entry.evaluation?.status)).length;
  const bandLabels = bands.filter(Boolean).map(band => band.label);
  const verdict = !hasGrade ? "학생 내신 환산값이 없어 구간 판정을 하지 않았습니다." : !cuts.length ? "이 모집단위와 연결된 NAVI 공개컷이 없습니다. 광덕고 사례와 대학 지원 기준을 함께 확인하세요." : `${cuts.length}개 전형 중 ${[...new Set(bandLabels)].map(label => `${label} ${bandLabels.filter(value => value === label).length}`).join(" · ")}${minCount ? ` · 수능최저 ${minOk}/${minCount} 충족` : ""}${progress?.total ? ` · 권장과목 ${progress.matched}/${progress.total} 이수` : ""}`;
  const tabCount = { cut: cuts.length, min: minimums.length, course: courses.length, case: deptCases.length || cases.length };
  return <section className="kdx no-print">
    <header className="kdx-head">
      <div className="t"><b>{university}{!schoolOnly && <> · {item.department}</>}</b><small>{schoolOnly ? "대학 관심 · 학과를 추가하면 전형별 컷과 최저를 연결합니다" : `${favoriteCategory(item)} 관심${item.admissionType ? ` · ${item.admissionType}` : ""} · 전형 ${cuts.length}개 연결`}</small></div>
      <div className="acts">
        {onOpenSusiNavi && <button type="button" data-kdn-bare onClick={() => onOpenSusiNavi(university, item.department || "")}>NAVI</button>}
        {onOpenCases && <button type="button" data-kdn-bare onClick={() => onOpenCases(university, schoolOnly ? "" : item.department, favoriteCaseAdmissionType(item))}>광덕고 사례</button>}
        <FavoritePlanPicker sid={sid} item={item} data={naviData} onOpenNavi={onOpenSusiNavi} onOpenPlan={onOpenSupportPlan} />
        {onToggleFavorite && <button type="button" data-kdn-bare className="rm" onClick={() => onToggleFavorite(item)} title="관심 목록에서 삭제">삭제</button>}
      </div>
    </header>
    {items.length > 1 && <div className="kdx-depts" role="tablist">{items.map(entry => <button key={entry.id} type="button" data-kdn-bare role="tab" aria-selected={entry === item} className={entry === item ? "is-on" : ""} onClick={() => setItemId(entry.id)}>{entry.department && !/^(전체|대학 전체)$/.test(entry.department) ? entry.department : "대학 전체"}{entry.admissionType ? <small> · {entry.admissionType}</small> : null}</button>)}</div>}
    <div className="kdx-kpi">
      <div><small>내 환산 ({cutoffBasis}%컷 판정)</small><b className="me">{hasGrade ? fmt2(studentGrade) : "-"}</b><em>9등급 환산</em></div>
      <div><small>NAVI {cutoffBasis}%컷</small><b>{cutRange}</b><em>{cuts.length ? `${cuts.length}개 전형` : "연결 없음"}</em></div>
      <div><small>광덕고 사례</small><b>{cases.length}<span>건 · 합격 {accepted.length}</span></b><em>{deptCases.length && !schoolOnly ? `같은 학과 ${deptCases.length}건` : "대학 전체"}</em></div>
      <div><small>광덕고 합격자 50%</small><b>{median == null ? "-" : fmt2(median)}</b><em>{acceptedGrades.length ? `합격 ${acceptedGrades.length}명 기준` : "합격 사례 없음"}</em></div>
    </div>
    <div className="kdx-tabs" role="tablist">{EXPLORER_TABS.map(([key, label]) => <button key={key} type="button" data-kdn-bare role="tab" aria-selected={tab === key} className={tab === key ? "is-on" : ""} onClick={() => setTab(key)}>{label}{tabCount[key] ? <em>{tabCount[key]}</em> : null}</button>)}{tab === "cut" && hasGrade && <span className="lg"><i className="me" /> 내 환산 <i className="cut" /> {cutoffBasis}%컷</span>}</div>
    <div className="kdx-body">
      {tab === "cut" && (!cuts.length ? <p className="kdx-empty">{schoolOnly ? "학과를 저장하면 전형별 NAVI 공개컷을 비교합니다." : "이 모집단위와 연결된 NAVI 공개컷이 없습니다."}</p> : <table className="kdx-table"><thead><tr><th>전형</th><th className="n">50%컷</th><th className="n">70%컷</th><th>컷 위치</th><th className="n">차이</th><th className="n">판정</th><th>수능최저</th></tr></thead><tbody>{cuts.map((row, index) => {
        const c = basis(row), band = bands[index], margin = hasGrade && c != null ? c - Number(studentGrade) : null;
        const ev = minFor(row)?.evaluation, ml = explorerMinLabel(ev);
        return <tr key={`${row.kind}-${row.name}-${index}`}>
          <td><span className={`kdx-kind ${/종합/.test(row.kind) ? "hol" : "sub"}`}>{/종합/.test(row.kind) ? "종합" : "교과"}</span><b className="nm" title={row.name}>{row.name}</b>{row.unitLabel && <small className="kdx-unit">{row.unitLabel}</small>}{row.variants?.length > 1 && <small className="kdx-var" title={row.variants.map(v => `${fmt2(v.cut50)} / ${fmt2(v.cut70)}${v.source ? ` (${v.source})` : ""}`).join("\n")}>2026 모집단위 {row.variants.length}곳 가운데값 · {row.variants.map(v => `${fmt2(v.cut50)}/${fmt2(v.cut70)}`).join(", ")}</small>}{row.inverted && <small className="kdx-warn">50%컷이 70%컷보다 낮게 공개됨 · 원자료 확인</small>}</td>
          <td className="n">{fmt2(row.cut50)}</td><td className="n"><b>{fmt2(row.cut70)}</b></td>
          <td>{c != null && <div className="kdx-scale"><i className="ln" />{hasGrade && <i className={`gap ${margin >= 0 ? "ok" : "bad"}`} style={{ left: `${Math.min(pos(c), pos(Number(studentGrade)))}%`, width: `${Math.abs(pos(c) - pos(Number(studentGrade)))}%` }} />}<i className="cut" style={{ left: `${pos(c)}%` }} />{hasGrade && <i className="me" style={{ left: `${pos(Number(studentGrade))}%` }} />}</div>}</td>
          <td className={`n df ${margin == null ? "" : margin >= 0 ? "ok" : "bad"}`}>{margin == null ? "-" : `${Math.abs(margin).toFixed(2)} ${margin >= 0 ? "여유" : "부족"}`}</td>
          <td className="n">{band ? <span className="kdx-band" style={{ color: band.color, background: band.background, borderColor: band.border }}>{band.label}</span> : "-"}</td>
          <td><span className={`kdx-min ${ml.tone}`}>{ml.text}{explorerMinRule(ev) ? ` · ${explorerMinRule(ev)}` : ""}</span></td>
        </tr>; })}</tbody></table>)}
      {tab === "min" && (!minimums.length ? <p className="kdx-empty">{schoolOnly ? "학과를 저장하면 전형별 수능최저를 판정합니다." : "연결된 수능최저 자료가 없습니다."}</p> : <ul className="kdx-list">{minimums.map((entry, index) => { const ev = entry.evaluation, ml = explorerMinLabel(ev); return <li key={`${entry.admissionType}-${entry.track}-${index}`}><span className={`kdx-kind ${entry.admissionType === "종합" ? "hol" : "sub"}`}>{entry.admissionType}</span><b className="nm">{entry.track}</b><span className="rule">{explorerMinRule(ev) || "-"}</span>{ev?.studentSum != null && <span className="mine">내 {ev.count}합 <b>{ev.studentSum}</b></span>}<span className={`kdx-min ${ml.tone}`}>{ml.text}</span>{ev?.reason && <small title={ev.reason}>{ev.reason}</small>}</li>; })}</ul>)}
      {tab === "course" && (!courses.length ? <p className="kdx-empty">연결된 핵심·권장과목 자료가 없습니다.</p> : <div className="kdx-courses"><p><b>{progress.matched}/{progress.total}</b> 이수 · 초록 = 이수, 회색 = 미이수(현재 저장 자료 기준)</p>{[...new Set(courses.map(entry => entry.label))].map(label => <div key={label} className="grp"><small>{label}</small><div>{courses.filter(entry => entry.label === label).map(entry => <span key={entry.course} className={matchedSet.has(entry.course) ? "on" : ""}>{matchedSet.has(entry.course) ? "✓ " : ""}{entry.course}</span>)}</div></div>)}</div>)}
      {tab === "case" && (!shownCases.length ? <p className="kdx-empty">광덕고 지원 사례가 없습니다.</p> : <><table className="kdx-table"><thead><tr><th className="n">연도</th><th>모집단위</th><th>전형</th><th className="n">전교과</th><th className="n">결과</th></tr></thead><tbody>{shownCases.map((row, index) => <tr key={`${row.id || index}`}><td className="n">{row.admissionYear || "-"}</td><td><b className="nm">{row.department || "-"}</b></td><td>{[row.admissionType, row.detailType].filter(Boolean).join(" · ") || "-"}</td><td className="n"><b>{fmt2(asNumber(row.overallGrade))}</b></td><td className="n"><span className={`kdx-res ${row.finalResult === "합격" ? "ok" : "bad"}`}>{row.finalResultDetail || row.finalResult || "-"}</span></td></tr>)}</tbody></table>{(deptCases.length || cases.length) > shownCases.length && <p className="kdx-more">최근 {shownCases.length}건 · 전체는 ‘광덕고 사례’에서 확인</p>}</>)}
    </div>
    <p className="kdx-verdict"><b>{studentName || "학생"}{hasGrade ? `(${fmt2(studentGrade)})` : ""} 기준</b> · {verdict}</p>
  </section>;
}

function StudentFavoritesView({ sid, gdb, studentInfo, selectedStudent, favorites = [], onToggleFavorite, onOpenAdmission, onOpenCases, onOpenSusiNavi, onOpenSupportPlan, hideBanner = false, explorer = false, onPrintCount }) {
  // D안(목록+상세): 왼쪽 목록에서 고른 대학 카드만 화면에 보이고, 인쇄에는 모든 카드가 나갑니다.
  const [pickedGroup, setPickedGroup] = useState("");
  const [pickedItem,setPickedItem] = useState("");
  const identity = studentViewIdentityMeta({ sid, gdb, studentInfo });
  const [favoriteFilter, setFavoriteFilter] = useState("전체");
  const [scope,setScope] = useState({});
  const consultTable = isNewUi();
  const [favoriteNaviData, setFavoriteNaviData] = useState(null);
  const [favoriteNaviStatus, setFavoriteNaviStatus] = useState('loading');
  const [favoriteRetry, setFavoriteRetry] = useState(0);
  const factsStatus='ready';
  const [recommendedData,setRecommendedData]=useState(null);
  const [recommendationStatus,setRecommendationStatus]=useState('loading');
  useEffect(()=>{
    const update=event=>{setRecommendedData(event.detail||null);setRecommendationStatus(event.detail?'ready':'empty');};
    window.addEventListener('kd-recommended-subjects-updated',update);
    return()=>window.removeEventListener('kd-recommended-subjects-updated',update);
  },[]);
  useEffect(()=>{
    if(!favorites.length)return;
    let active=true;
    setRecommendationStatus('loading');
    loadRecommendedSubjectData(favoriteRetry>0).then(value=>{
        if(active){setRecommendedData(value);setRecommendationStatus(value?'ready':'empty');}
      }).catch(()=>{if(active){setRecommendedData(null);setRecommendationStatus('error');}});
    return()=>{active=false;};
  },[Boolean(favorites.length),favoriteRetry]);
  const factIndexes=useMemo(()=>buildCounselingFactIndex(favoriteNaviData,recommendedData),[favoriteNaviData,recommendedData]);
  const factStudent=useMemo(()=>selectedStudent?.sid===String(sid)?selectedStudent:{sid:String(sid),admissionYear:Number(identity.entryYear)+3,subjects:[],minimumCatalogRows:normalizeMinimumCatalog(gdb.minimumCatalog?.rows||minimumCatalogSeed),minimumRows:[]},[selectedStudent,sid,identity.entryYear,gdb.minimumCatalog]);
  // 새 UI 카드의 '학생 ↔ 컷' 막대에 쓰는 학생 환산 내신(NAVI 화면과 같은 환산 방식·컷 기준).
  const naviGrade=useStudentNaviGrade(favoriteNaviData, factStudent);
  const favoriteFacts=useMemo(()=>new Map(favorites.map(item=>[item.id,counselingFactsForFavorite({favorite:item,data:favoriteNaviData||{},student:factStudent,recommendedData,indexes:factIndexes})])),[favorites,factIndexes,favoriteNaviData,factStudent,recommendedData]);
  useEffect(() => {
    if (!favorites.length) return;
    let active = true;
    setFavoriteNaviStatus('loading');
    loadSusiNaviBetaData().then(value => { if (active) { setFavoriteNaviData(value || null); setFavoriteNaviStatus(value ? 'ready' : 'error'); } }).catch(() => { if (active) { setFavoriteNaviData(null); setFavoriteNaviStatus('error'); } });
    return () => { active = false; };
  }, [Boolean(favorites.length), favoriteRetry]);
  const categoryCounts = useMemo(() => {
    const counts = {전체:(favorites||[]).length,대학:0,학과:0,전형:0};
    (favorites||[]).forEach(item => { const key=favoriteCategory(item); counts[key]=(counts[key]||0)+1; });
    return counts;
  }, [favorites]);
  const categoryFavorites = useMemo(() => favoriteFilter === "전체" ? favorites : favorites.filter(item => favoriteCategory(item) === favoriteFilter), [favorites, favoriteFilter]);
  const favoriteEvaluation = useCallback(row => {
    const mins=favoriteFacts.get(row.id)?.minimums||[];
    const {track}=favoriteAdmissionSelection(row);
    const match=track && mins.find(entry=>favoriteTrackKey(entry.track)===favoriteTrackKey(track));
    return (match || (mins.length===1 ? mins[0] : null))?.evaluation;
  },[favoriteFacts]);
  const visibleFavorites = useMemo(() => consultTable && explorer
    ? filterCollegeRows(categoryFavorites,row=>favoriteEvaluation(row)?.status,scope).filtered
    : categoryFavorites, [categoryFavorites, favoriteEvaluation, scope, consultTable, explorer]);
  useLayoutEffect(()=>{onPrintCount?.(visibleFavorites.length);},[onPrintCount,visibleFavorites.length]);
  const favoriteCaseIndex = useMemo(() => {
    const map = new Map();
    (gdb.admissionCases || []).forEach(item => {
      const key = universityKey(item.universityNormalized || item.university);
      if (!key) return;
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(item);
    });
    return map;
  }, [gdb.admissionCases]);
  const favoriteAdmissionRows = useMemo(
    () => admissionItemsForGrade(gdb.admissionRows || [], identity.grade),
    [gdb.admissionRows, identity.grade],
  );
  const groups = useMemo(() => {
    const byBase = new Map();
    visibleFavorites.forEach(item => {
      const base = universityKey(item.university);
      if (!base) return;
      if (!byBase.has(base)) byBase.set(base, []);
      byBase.get(base).push(item);
    });
    const groups = [];
    byBase.forEach(items => {
      const knownCampuses = Array.from(new Set(items.map(item => favoriteCampusForItem(item)).filter(Boolean)));
      const map = new Map();
      items.forEach(item => {
        let campus = favoriteCampusForItem(item);
        if (!campus && knownCampuses.length === 1) campus = knownCampuses[0];
        const key = `${universityKey(item.university)}|${campus || "공통"}`;
        if (!map.has(key)) map.set(key, { university: item.university, region: item.region || "미지정", campus, items: [] });
        map.get(key).items.push(item);
      });
      groups.push(...map.values());
    });
    return groups.sort((a,b)=>a.university.localeCompare(b.university,"ko"));
  }, [visibleFavorites]);

  const groupId = group => `${group.university}-${group.campus||"common"}`;
  const groupName = group => group.campus && !String(group.university).includes(group.campus)
    ? `${group.university} (${group.campus})` : group.university;
  const activeKey = groups.some(group=>groupId(group)===pickedGroup) ? pickedGroup : groups.length ? groupId(groups[0]) : "";
  const routeCuts = row => cutsForFavorite(row,favoriteNaviCutRows(
    favoriteNaviData,row.university,row.region,row.department||"",favoriteAdmissionSelection(row).type
  ));

  const favoriteContent = !(favorites || []).length
    ? <EmptyBox text="아직 저장한 관심 대학·학과가 없어요. 대학 탐색이나 NAVI에서 별 아이콘을 누르면 여기에 상담 후보로 모여요." action={onOpenAdmission ? { label: "대학 탐색 열기", onClick: () => onOpenAdmission("") } : null} />
    : <div className="favorite-print-section" style={card}>
        <div className={explorer ? "kdn-print-only" : undefined}><SectionHeading title="관심 대학·학과" description="저장한 관심 대학을 중심으로 대학 지원 기준, NAVI 컷, 광덕고 실제 사례를 한 카드에서 연결해 상담할 수 있습니다." /></div>
        {favoriteNaviStatus !== 'ready' && <div className="no-print cw-navi-feedback" role="status" style={{fontSize:12,color:'#49617b',marginBottom:10}}>{favoriteNaviStatus === 'loading' ? 'NAVI 컷 자료 연결 중…' : <>NAVI 컷 자료를 불러오지 못했습니다. <button type="button" onClick={()=>setFavoriteRetry(value=>value+1)}>다시 불러오기</button></>}</div>}
        {!explorer && <div className="no-print" style={favoriteView.filters}>{["전체","대학","학과","전형"].map(value=><button key={value} type="button" onClick={()=>setFavoriteFilter(value)} style={{...favoriteView.filterButton,...(favoriteFilter===value?favoriteView.filterActive:{})}}>{value}<span>{categoryCounts[value]||0}</span></button>)}</div>}
        {explorer && <CollegeTable key={sid} rows={categoryFavorites} scope={scope} onScopeChange={setScope} caption="관심 대학" statusFor={row=>favoriteEvaluation(row)?.status}
          renderMajor={(row,navigation)=>{
            const fact=favoriteFacts.get(row.id);
            const fields=collegeRecord(row,null,routeCuts(row)).fields;
            const tracks=fact?.minimums || [];
            return <CollegeMajor {...navigation} university={row.university} department={row.department} region={row.region}
              tracks={tracks.length?tracks:[{track:row.track || row.admissionType}]} grades={factStudent.latestMockGrades} round={factStudent.latestMockLabel}
              progress={fact?.progress} loading={recommendationStatus==="loading"}
              fields={[["전형 구분",row.admissionType],["50% 컷",fields["50% 컷"]],["70% 컷",fields["70% 컷"]]]}>
              {onOpenSusiNavi && <button type="button" onClick={()=>onOpenSusiNavi(row.university,row.department||"")}>NAVI에서 열기 <ExternalLink size={13}/></button>}
              {onOpenSupportPlan && <button type="button" onClick={onOpenSupportPlan}>지원 카드 보기 <ArrowRight size={14}/></button>}
            </CollegeMajor>;
          }}
          onSelect={row=>{
            const group=groups.find(entry=>entry.items.includes(row));
            if (group) setPickedGroup(groupId(group));
            setPickedItem(row.id);
          }}
          details={row=>collegeRecord(row,favoriteEvaluation(row),routeCuts(row))} />}
        <div className={explorer ? "kd-fav-explorer" : undefined}>
        {explorer && <aside className="kd-fav-list no-print">
          <div className="hd"><b>관심 대학·학과</b><small>{favorites.length}</small></div>
          <div className="chips">{["전체","대학","학과","전형"].map(value=><button key={value} type="button" data-kdn-bare className={favoriteFilter===value?"is-on":""} onClick={()=>{setFavoriteFilter(value);setScope({});}}>{value} {categoryCounts[value]||0}</button>)}</div>
          {consultTable && !!groups.length && <label className="ln-college-picker">관심 대학
            <select value={activeKey} onChange={event=>setPickedGroup(event.target.value)}>
              {groups.map(group=><option key={groupId(group)} value={groupId(group)}>{groupName(group)} · {group.items.length}건</option>)}
            </select>
          </label>}
          {groups.map(group=>{ const key=groupId(group); const on=activeKey===key; const depts=group.items.map(item=>item.department&&!/^(전체|대학 전체)$/.test(item.department)?item.department:"대학 저장"); return <button key={key} type="button" data-kdn-bare className={`it${on?" is-on":""}`} onClick={()=>setPickedGroup(key)}><b>{groupName(group)}</b><small>{[...new Set(depts)].join(" · ")}</small><em>{group.items.length}</em></button>; })}
          <p className="add">대학 탐색·NAVI·대입결과에서 ★로 추가합니다.</p>
        </aside>}
        {!groups.length && <div style={favoriteView.filteredEmpty} className="no-print" role="status">선택한 조건에 맞는 관심 항목이 없습니다. <button type="button" style={favoriteView.filterButton} onClick={()=>{setFavoriteFilter("전체");setScope({});}}>전체 보기</button></div>}
        <div className="favorite-print-grid" style={explorer ? { display: "grid", gap: 12, minWidth: 0 } : favoriteView.grid}>{groups.map(group=>{
          const baseKey = universityKey(group.university);
          const baseAdmissions = favoriteAdmissionRows.filter(row => universityKey(row.university) === baseKey);
          const baseCases = favoriteCaseIndex.get(baseKey) || [];
          const storedCampus = group.campus || admissionCampusLabel(group.university, group.region);
          const favoriteDepartments = group.items.map(item => normalizeAdmissionLookupKey(item.department)).filter(value => value && !["전체","대학전체"].includes(value));
          const favoriteTypes = group.items.map(item => normalizeAdmissionLookupKey(favoriteCaseAdmissionType(item))).filter(Boolean);
          const contextualCases = baseCases.filter(caseRow => {
            const department = normalizeAdmissionLookupKey(caseRow.department);
            const type = normalizeAdmissionLookupKey(`${caseRow.admissionType || ""}${caseRow.detailType || ""}`);
            const departmentMatched = !favoriteDepartments.length || favoriteDepartments.some(value => department.includes(value) || value.includes(department));
            const typeMatched = !favoriteTypes.length || favoriteTypes.some(value => type.includes(value) || value.includes(type));
            return departmentMatched && typeMatched;
          });
          const contextualCampuses = Array.from(new Set(contextualCases.map(admissionCaseCampusForItem).filter(Boolean)));
          const admissionCampuses = Array.from(new Set(baseAdmissions.map(row => admissionCampusLabel(row.university, row.region)).filter(Boolean)));
          const resolvedCampus = storedCampus
            || (contextualCampuses.length === 1 ? contextualCampuses[0] : "")
            || (admissionCampuses.includes("서울") ? "서울" : (admissionCampuses.length === 1 ? admissionCampuses[0] : ""));
          const resolvedUniversity = resolvedCampus ? universityNameWithCampus(group.university, resolvedCampus) : group.university;
          const resolvedRegion = resolvedCampus ? regionForAdmissionCampus(resolvedUniversity, resolvedCampus, group.region || "미지정") : group.region;
          const admissions=favoriteAdmissionRows.filter(row=>universityDocumentKey(row.university,row.region)===universityDocumentKey(resolvedUniversity,resolvedRegion));
          const cases=admissionCaseItemsForRow(favoriteCaseIndex,{university:resolvedUniversity,region:resolvedRegion});
          const accepted=cases.filter(row=>row.finalResult==="합격");
          const cutValues=accepted.map(row=>asNumber(row.universityGrade??row.overallGrade)).filter(value=>value!=null).sort((a,b)=>a-b);
          const cut50=cutValues.length?(cutValues.length%2?cutValues[(cutValues.length-1)/2]:(cutValues[cutValues.length/2-1]+cutValues[cutValues.length/2])/2):null;
          const groupNaviCuts = group.items.flatMap(item => favoriteNaviCutRows(
            favoriteNaviData,
            resolvedUniversity,
            resolvedRegion,
            item.department || "",
            item.admissionType || "",
          ).map(cut => ({ ...cut, favoriteDepartment: item.department || "" })));
          const uniqueGroupNaviCuts = Array.from(new Map(groupNaviCuts.map(item => [`${item.favoriteDepartment}|${item.kind}|${item.name}|${item.cut50}|${item.cut70}`, item])).values());
          const groupKey = groupId(group);
          return <React.Fragment key={`${group.university}-${resolvedCampus || "common"}`}>
          {explorer && groupKey === activeKey && <FavoriteExplorerDetail key={groupKey+"-"+pickedItem} initialItem={pickedItem} sid={sid} studentName={identity.name} university={resolvedUniversity} region={resolvedRegion} items={group.items} naviData={favoriteNaviData} facts={favoriteFacts} studentGrade={naviGrade.value} cutoffBasis={naviGrade.cutoffBasis} cases={cases} onOpenSusiNavi={onOpenSusiNavi} onOpenCases={onOpenCases} onOpenSupportPlan={onOpenSupportPlan} onToggleFavorite={onToggleFavorite} />}
          <article className={`favorite-print-card${explorer ? " kdn-print-only" : ""}`} style={favoriteView.card}>
            <div className="favorite-print-header" style={favoriteView.header}><div style={{display:"grid",gap:3,minWidth:0}}><b className="favorite-print-university" style={favoriteView.universityTitle}>{resolvedUniversity}</b><span className="favorite-print-count" style={favoriteView.universityCount}>{group.items.length}개 관심 항목</span></div><div className="no-print" style={favoriteView.linkCluster}><span style={favoriteView.linkClusterLabel}>상담 연결</span>{onOpenAdmission&&<button type="button" style={favoriteView.link} onClick={()=>onOpenAdmission(resolvedUniversity)}>지원 기준 <ExternalLink size={12}/></button>}{onOpenSusiNavi&&<button type="button" style={favoriteView.link} onClick={()=>{const target=group.items.length===1?group.items[0]:null;onOpenSusiNavi(resolvedUniversity,target?.department||"")}}>NAVI 분석 <ExternalLink size={12}/></button>}{onOpenSupportPlan&&<SupportPlanButton compact onClick={onOpenSupportPlan}/>}{onOpenCases&&<button type="button" style={favoriteView.link} onClick={()=>{const target=group.items.length===1?group.items[0]:null;onOpenCases(resolvedUniversity,target?.department||"",favoriteCaseAdmissionType(target))}}>{group.items.length===1&&group.items[0]?.department?"저장 학과 사례":"광덕고 사례"} <ExternalLink size={12}/></button>}</div></div>
            {isNewUi() && <div className="no-print"><FavoriteFactTiles studentGrade={naviGrade.value} cutoffBasis={naviGrade.cutoffBasis} admissions={admissions.length} cases={cases.length} accepted={accepted.length} cut50={cut50} /></div>}
            {/* 새 UI 화면에서는 위 칸이 대신 보이고, 인쇄물은 기존 구성 그대로 나갑니다. */}
            <div className={isNewUi() ? "kdn-print-only" : undefined}>
            <div className="favorite-print-source-grid" style={favoriteView.sourceGrid}>
              <div className="favorite-print-source-box favorite-print-source-admission" style={favoriteView.sourceBox}><small className="favorite-print-source-label" style={favoriteView.sourceLabel}>지원 기준</small><b style={favoriteView.sourceValue}>{admissions.length}개 전형</b><span style={favoriteView.sourceDetail}>{admissions.slice(0,3).map(row=>row.department||row.track).filter(Boolean).join(" · ")||"연결 자료 없음"}</span></div>
              <div className="favorite-print-source-box favorite-print-source-cases" style={favoriteView.sourceBox}><small className="favorite-print-source-label" style={favoriteView.sourceLabel}>광덕고 대입 사례</small><div style={favoriteView.sourceHeadline}><span>지원 <b>{cases.length}건</b></span><span>합격 <b>{accepted.length}건</b></span></div>{cases.length?<div style={favoriteView.sourceMetrics}><span style={favoriteView.sourceMetric}><small>합격자 50%컷</small><b>{cut50==null?"-":Math.round(cut50*100)/100}</b></span><span style={favoriteView.sourceMetric}><small>합격 사례 비율</small><b>{Math.round(accepted.length/cases.length*1000)/10}%</b></span></div>:<span style={favoriteView.sourceDetail}>연결 사례 없음</span>}</div>
              <div className="favorite-print-source-box favorite-print-source-navi" style={{...favoriteView.sourceBox,background:"#f4f8fd",borderColor:"#cfdceb"}}><small className="favorite-print-source-label" style={{...favoriteView.sourceLabel,color:"#315f91"}}>NAVI 통합 기준</small>{uniqueGroupNaviCuts.length?<><b style={favoriteView.sourceValue}>저장 학과 NAVI 컷 연결</b><div className="favorite-print-navi-cut-list" style={favoriteView.naviCutList}>{uniqueGroupNaviCuts.slice(0,3).map((cut,index)=><span className="favorite-print-navi-cut-pill" key={`${cut.favoriteDepartment}-${cut.kind}-${cut.name}-${index}`} style={favoriteView.naviCutPill}><small>{cut.favoriteDepartment||cut.department}</small><b>{naviCutText(cut)}</b></span>)}</div>{uniqueGroupNaviCuts.length>3&&<span style={favoriteView.sourceDetail}>외 {uniqueGroupNaviCuts.length-3}개 전형 컷은 NAVI에서 확인합니다.</span>}</>:<><b style={favoriteView.sourceValue}>교육청 모집단위 검색</b><span style={favoriteView.sourceDetail}>{favoriteNaviStatus === "loading" ? "NAVI 컷 자료 연결 중…" : favoriteNaviStatus === "error" ? "NAVI 자료 연결 실패 · 다시 불러오기를 눌러주세요." : group.items.some(item=>item.department)?"저장 학과와 일치하는 2026 공개 50·70%컷을 찾지 못했습니다.":"학과를 즐겨찾기하면 NAVI 50·70%컷을 함께 표시합니다."}</span></>}{onOpenSusiNavi&&<button type="button" className="no-print" style={{...favoriteView.itemLink,justifySelf:"start"}} onClick={()=>{const target=group.items.length===1?group.items[0]:null;onOpenSusiNavi(resolvedUniversity,target?.department||"")}}>NAVI에서 열기 <ExternalLink size={10}/></button>}</div>
            </div>
            </div>
            <div className="favorite-print-items" style={favoriteView.items}>{group.items.map((item,itemIndex)=>{
              const itemNaviCuts = favoriteNaviCutRows(favoriteNaviData,resolvedUniversity,resolvedRegion,item.department||"",item.admissionType||"").slice(0,3);
              const facts=favoriteFacts.get(item.id);
              const types=[...new Set((facts?.minimums||[]).map(value=>value.admissionType).filter(value=>["교과","종합","논술","실기"].includes(value)))];
              const kind=item.favoriteKind==="개별사례"?"개별":favoriteCategory(item);
              const schoolOnly=!item.department || /^(전체|대학 전체)$/.test(item.department);
              const coursePreview=(facts?.progress?.courseGroups||[]).filter(([label])=>/핵심|권장/.test(label)).flatMap(([label,courses])=>courses.map(course=>({label,course}))).slice(0,6);
              return <div className="favorite-print-item" key={item.id} style={favoriteView.item}><details className="favorite-print-item-detail" open={itemIndex===0 || undefined}><summary><span className="favorite-print-department-number">{itemIndex+1}</span><span className="favorite-print-item-text" style={favoriteView.itemText}><span className="favorite-print-department-line"><span className="favorite-print-department-label">{schoolOnly?'대학':'학과'}</span><b>{item.department||"대학 전체"}</b><span className="favorite-print-kind" style={favoriteView.kindBadge}>{kind}</span></span><span className="favorite-print-track-line"><span className="favorite-print-track-label">전형</span><b>{item.admissionType|| (types.length===1?types[0]:'전형별 기준 보기')}</b></span>{item.department&&isNewUi()&&<span className="no-print" style={{display:"block",marginTop:6}}>{itemNaviCuts.length?<CutStrip compact limit={3} items={itemNaviCuts} studentGrade={naviGrade.value} cutoffBasis={naviGrade.cutoffBasis}/>:<small style={{color:"#5d6574",fontWeight:700}}>{favoriteNaviStatus === "loading" ? "NAVI 컷 자료 연결 중…" : favoriteNaviStatus === "error" ? "NAVI 자료 연결 실패" : "해당 전형 공개컷 연결 없음"}</small>}</span>}{item.department&&<span className={`favorite-print-item-navi-cuts${isNewUi()?" kdn-print-only":""}`} style={favoriteView.itemNaviCuts}>{itemNaviCuts.length?<><em style={{fontStyle:"normal",fontWeight:950,color:"#315f91"}}>NAVI 컷</em>{itemNaviCuts.map((cut,index)=><small key={`${cut.kind}-${cut.name}-${index}`} data-band={supportBandFor(naviGrade.value,naviGrade.cutoffBasis==="50"?cut.cut50:cut.cut70)?.label||""} style={{padding:"2px 6px",borderRadius:999,background:"#edf4fc",color:"#315f91",fontWeight:850}}>{naviCutText(cut)}</small>)}</>:<small style={{color:"#8a94a2"}}>{favoriteNaviStatus === "loading" ? "NAVI 컷 자료 연결 중…" : favoriteNaviStatus === "error" ? "NAVI 자료 연결 실패" : "해당 전형 공개컷 연결 없음"}</small>}</span>}</span>{coursePreview.length>0&&<span className="favorite-print-course-preview"><em>핵심·권장과목</em>{coursePreview.map(({label,course})=><small title={label} key={`${label}-${course}`}>{recommendedCourseDisplayName(course)}</small>)}</span>}</summary><div className="favorite-print-item-body"><span className="no-print" style={{display:"flex",gap:5,flexWrap:"wrap",justifyContent:"flex-end"}}><FavoritePlanPicker sid={sid} item={item} data={favoriteNaviData} onOpenNavi={onOpenSusiNavi} onOpenPlan={onOpenSupportPlan}/>{onOpenCases&&<button type="button" style={favoriteView.itemLink} onClick={()=>onOpenCases(resolvedUniversity,item.department||"",favoriteCaseAdmissionType(item))}>광덕고 사례 <ExternalLink size={10}/></button>}{onOpenSusiNavi&&<button type="button" style={favoriteView.itemLink} onClick={()=>onOpenSusiNavi(resolvedUniversity,item.department||"")}>NAVI <ExternalLink size={10}/></button>}<button type="button" style={favoriteView.remove} onClick={()=>onToggleFavorite?.(item)}>삭제</button></span>{schoolOnly?<p className="favorite-school-hint">학과를 추가하면 해당 모집단위의 전형별 수능최저와 권장과목을 연결합니다. 위 대학 공통 자료와 사례는 지금 확인할 수 있습니다.</p>:<CounselingAdmissionFacts facts={facts} student={factStudent} status={factsStatus} minimumStatus={favoriteNaviStatus} recommendationStatus={recommendationStatus} onRetry={()=>setFavoriteRetry(value=>value+1)}/>}</div></details></div>;
            })}</div>
          </article>
          </React.Fragment>
        })}</div></div>
      </div>;

  return <div style={{display:"grid",gap:14}}>
    {!hideBanner && <StudentIdentityBanner sid={sid} name={identity.name} grade={identity.grade} classNumber={identity.classNumber} number={identity.number} entryYear={identity.entryYear} gradeSystem={identity.gradeSystem} viewType="favorites" />}
    {favoriteContent}
  </div>;
}

// 새 UI 관심대학·상담 화면 구성: D 목록+상세(기본) · A 2단 작업대 · B 상담 타임라인 · C 수시 6장 보드. 브라우저마다 기억합니다.
const CONSULT_LAYOUT_KEY = localYearKey("kd_consult_layout");
// 상담 화면 구성은 하는 일 기준 세 가지: 대학을 고르며 보기 · 상담 기록 중심 · 수시 6장 채우기.
// 세 구성 모두 관심 대학은 '목록 + 상세'로 보여 주고(긴 카드 나열 없음), 바뀌는 건 함께 놓는 칸뿐입니다.
const CONSULT_LAYOUTS = [["explorer", "관심 대학", "대학을 고르며 상담"], ["workbench", "상담 기록", "기록·확인할 일을 크게"], ["board", "수시지원 카드", "지원 구성 채우기"]];
function readConsultLayout() {
  try {
    const value = localStorage.getItem(CONSULT_LAYOUT_KEY);
    if (value === "timeline") return "workbench"; // 예전 '상담 타임라인'은 '상담 기록 중심'으로 합쳤습니다.
    return CONSULT_LAYOUTS.some(([key]) => key === value) ? value : "explorer";
  } catch { return "explorer"; }
}
function useConsultPlanState(sid) {
  const [state, setState] = useState({ items: [], status: "loading" });
  useEffect(() => {
    let active = true;
    let latest = 0;
    const refresh = async () => {
      const request = ++latest;
      try {
        const items = await loadSupportPlan(sid);
        if (active && request===latest) setState({ items, status:"ready" });
      } catch {
        if (active && request===latest) setState(current => ({ ...current, status:"error" }));
      }
    };
    setState({ items: [], status: "loading" });
    refresh();
    const unsubscribe = subscribeSupportPlanChanges(sid, refresh);
    return () => { active = false; unsubscribe(); };
  }, [sid]);
  return state;
}
// 상담 '확인할 일' 체크리스트: 학생별로 저장하고(kd_counsel_todos_v1:학번), 체크·삭제도 바로 저장합니다.
const counselTodoKey = sid => `kd_counsel_todos_v1:${String(sid || "")}`;
function ConsultTodoList({ sid, canEdit = false }) {
  const [items, setItems] = useState([]);
  const [status, setStatus] = useState("loading");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let active = true;
    setStatus("loading");
    readStorage(counselTodoKey(sid), {items:[]}, {throwOnError:true}).then(value => {
      if (!Array.isArray(value?.items)) throw new Error("목록 형식 오류");
      if (active) { setItems(value.items); setStatus("ready"); }
    }).catch(() => { if (active) setStatus("read-error"); });
    return () => { active = false; };
  }, [sid, retry]);
  const canWrite = canEdit && !busy && (status==="ready" || status==="error");
  const mutate = async change => {
    if (!canWrite) return false;
    setBusy(true);
    try {
      const result = await updateStorage(counselTodoKey(sid), { items: [] }, stored => {
        if (!Array.isArray(stored?.items)) throw new Error("목록 형식 오류");
        return { ...stored, items: change(stored.items), updatedAt: new Date().toISOString() };
      });
      if (!result?.ok) throw new Error("저장 실패");
      setItems(result.value.items);
      setStatus("ready");
      return true;
    } catch {
      setStatus("error");
      return false;
    } finally {
      setBusy(false);
    }
  };
  const add = async () => {
    const value = text.trim().slice(0,80);
    if (!value || !canWrite) return;
    const item = { id: `todo_${Date.now().toString(36)}`, text:value, done:false, createdAt:new Date().toISOString() };
    if (await mutate(list=>[...list,item])) setText(current=>current===text?"":current);
  };
  const open = items.filter(item => !item.done).length;
  return <section className="kd-consult-todo">
    <b>확인할 일 <small>{status==="read-error" || status==="loading" ? "":open+"개 남음"}</small></b>
    {status==="read-error" && <span role="alert">목록을 불러오지 못했습니다. <button type="button" onClick={()=>setRetry(n=>n+1)}>다시 시도</button></span>}
    {status === "error" && <small role="alert" className="err">저장하지 못했습니다. 잠시 뒤 다시 시도해 주세요.</small>}
    {items.length ? <ul>{items.map(item => <li key={item.id} className={item.done ? "is-done" : ""}>
      <label><input type="checkbox" checked={!!item.done} disabled={!canWrite} onChange={() => mutate(list => list.map(value => value.id === item.id ? { ...value, done: !item.done, doneAt: item.done ? null : new Date().toISOString() } : value))} /><span>{item.text}</span></label>
      {canEdit && <button type="button" data-kdn-bare disabled={!canWrite} onClick={() => mutate(list => list.filter(value => value.id !== item.id))} aria-label="삭제">✕</button>}
    </li>)}</ul> : status !== "loading" && status!=="read-error" && <small>다음 상담 전에 확인할 일을 적어 두세요.</small>}
    {canEdit && <div className="add"><input value={text} onChange={event => setText(event.target.value)} onKeyDown={event => { if (event.key === "Enter" && !event.nativeEvent.isComposing && canWrite) { event.preventDefault(); add(); } }} placeholder="예: 11월 모의 수학 등급 확인" maxLength={80} /><button type="button" disabled={!canWrite || !text.trim()} onClick={add}>추가</button></div>}
  </section>;
}
function ConsultSideSummary({ sid, canEdit = false, favorites = [], planItems = [], notes = [], onOpenAdmission, onOpenSusiNavi, onOpenSupportPlan }) {
  const latest = notes[0];
  const types = planItems.reduce((acc, item) => { const key = /종합/.test(item.admissionType || item.track || "") ? "종합" : /교과/.test(item.admissionType || item.track || "") ? "교과" : "기타"; acc[key] = (acc[key] || 0) + 1; return acc; }, {});
  return <aside className="kd-consult-side no-print">
    <section><b>지금 지원 구성 {planItems.length}/6</b><div className="slots">{Array.from({ length: 6 }, (_, index) => <i key={index} className={planItems[index] ? (/종합/.test(planItems[index].admissionType || "") ? "is-h" : "is-on") : ""} title={planItems[index] ? `${planItems[index].university} ${planItems[index].department}` : "빈 칸"} />)}</div><small>{Object.entries(types).map(([key, value]) => `${key} ${value}`).join(" · ") || "아직 담은 전형이 없습니다."}</small>{onOpenSupportPlan && <button type="button" onClick={onOpenSupportPlan}>지원 구성 열기 ›</button>}</section>
    <ConsultTodoList sid={sid} canEdit={canEdit} />
    <section><b>최근 상담</b>{latest ? <><small className="dt">{latest.date || "날짜 미입력"} · {latest.author || "작성자"}</small><p>{String(latest.text || "").slice(0, 120)}{String(latest.text || "").length > 120 ? "…" : ""}</p></> : <small>아직 상담 기록이 없습니다.</small>}<small>총 {notes.length}회</small></section>
    {/* 관심 대학은 아래 목록+상세에 있으므로 여기서는 빼고, 이동은 위쪽 상담 연결 줄을 씁니다. */}
  </aside>;
}
function ConsultPlanBoard({ sid, planItems = [], status, favorites = [], onOpenSupportPlan, cards }) {
  const [navi, setNavi] = useState({data:null,status:"loading"});
  useEffect(() => {
    let active=true;
    loadSusiNaviBetaData().then(data=>{ if (active) setNavi({data,status:"ready"}); })
      .catch(()=>{ if (active) setNavi({data:null,status:"error"}); });
    return ()=>{active=false};
  },[]);
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState("");
  const resolveRoute = useMemo(() => buildSupportRouteResolver(navi.data), [navi.data]);
  const pool = useMemo(() => consultationPool(favorites.map(resolveRoute),planItems.map(resolveRoute)), [favorites,planItems,resolveRoute]);
  const run = async (key, action, item) => {
    if (busy || status!=="ready") return;
    setBusy(key); setMessage("");
    try {
      const mod = await import("./SusiNaviBeta.jsx");
      const result = action === "add" ? await mod.addSusiSupportPlanExternal(sid, { ...item, source: item.source || "관심대학·상담" }, resolveRoute) : await mod.removeSusiSupportPlanExternal(sid, item);
      if (!result?.ok) setMessage(result?.error || "저장하지 못했습니다.");
    } catch (error) { setMessage(error?.message || "저장하지 못했습니다."); }
    finally { setBusy(""); }
  };
  return <CounselCards {...cards} sid={sid} items={planItems} data={navi.data}
    state={status==="ready"?navi.status:status} cutRows={favoriteNaviCutRows}
    busy={busy} error={message} pool={pool} onAdd={onOpenSupportPlan}
    onPick={(i,item)=>run("add-"+i,"add",item)} onRemove={(i,item)=>run("rm-"+i,"remove",item)}/>;
}

const CONSULT_TOUR = [
  { target: "cs-toolbar", title: "상담 준비 도구", body: "상담 인쇄와 설문 관리를 할 수 있습니다. 사전 설문은 학번별로 연결됩니다.", staff: true },
  { target: "cs-layout", title: "화면 구성 고르기", body: "관심 대학, 상담 기록, 수시지원 카드 중 마지막에 선택한 화면이 다시 열립니다." },
  { target: "cs-links", title: "다른 화면으로 바로", body: "대학 탐색·NAVI 분석·수시 지원 구성·광덕고 사례로 이 학생을 그대로 데리고 이동합니다." },
  { target: "cs-notes", title: "상담 기록", body: "상담일과 내용을 적고 파일을 붙여 저장하세요. 담임·진학 선생님이 함께 볼 수 있어요.", staff: true },
];
// 상담 인쇄 마지막 장: 수시 지원 구성(저장된 6장)을 구간 분포 + 컷 위치 그래프로 요약합니다. 화면에는 안 보이고 인쇄 복제본에서만 펼칩니다.
function CounselPlanPrintSummary({ sid, student, studentLabel, onCount }) {
  const planItems = useSupportPlanItems(sid);
  const [naviData, setNaviData] = useState(null);
  useEffect(() => { let active = true; loadSusiNaviBetaData().then(value => { if (active) setNaviData(value || null); }).catch(() => {}); return () => { active = false; }; }, []);
  const grade = useStudentNaviGrade(naviData, student);
  const rows = useMemo(() => (planItems || []).map((item, index) => {
    const cuts = naviData ? cutsForFavorite(item,favoriteNaviCutRows(
      naviData, item.university, item.region, item.department, favoriteAdmissionSelection(item).type
    )) : [];
    const match = cuts.length===1 ? cuts[0] : null;
    return { no: index + 1, university: item.university || "", department: item.department || "", kind: item.admissionType || "", track: item.track || "", cut: match ? (grade.cutoffBasis === "50" ? match.cut50 : match.cut70) : null };
  }), [planItems, naviData, grade.cutoffBasis]);
  useEffect(() => { onCount?.(rows.length); }, [rows.length, onCount]);
  if (!rows.length) return null;
  return <div className="counseling-print-summary" hidden><PlanSummaryPage rows={rows} studentGrade={grade.value} cutoffBasis={grade.cutoffBasis} studentLabel={studentLabel} /></div>;
}
// 사전 설문 구글폼 만들기: 원본 폼 사본 열기 / 원본 없이 Apps Script로 새로 만들기.
function SurveyFormDialog({ onClose }) {
  const [saved, setSaved] = useState("");
  const [draft, setDraft] = useState("");
  const [msg, setMsg] = useState("");
  useEffect(() => { let on = true; readStorage(SURVEY_FORM_KEY, null).then(value => { if (!on) return; const url = value?.editUrl || ""; setSaved(url); setDraft(url); }).catch(() => {}); return () => { on = false; }; }, []);
  const savedCopy = formCopyUrl(saved);
  const draftCheck = formCopyUrl(draft);
  const saveUrl = async () => {
    if (!draftCheck.ok) return;
    const result = await updateStorage(SURVEY_FORM_KEY, {}, current => ({ ...(current || {}), editUrl: draft.trim(), updatedAt: new Date().toISOString() }));
    if (result?.ok === false) { setMsg("저장하지 못했어요. 다시 시도해 주세요."); return; }
    setSaved(draft.trim()); setMsg("원본 폼 주소를 저장했어요. 이제 모든 선생님이 사본을 바로 만들 수 있어요.");
  };
  const copyScript = async () => {
    try { await navigator.clipboard.writeText(surveyFormScript()); setMsg("코드를 복사했어요. script.google.com 새 프로젝트에 붙여 넣고 실행하세요."); }
    catch { setMsg("복사하지 못했어요. 브라우저의 클립보드 권한을 확인해 주세요."); }
  };
  return <div className="counseling-print-option-overlay no-print" role="dialog" aria-modal="true" aria-label="사전 설문 구글폼 만들기" onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
    <div className="counseling-print-option-modal kd-sform">
      <div className="counseling-print-option-head"><div><b>사전 설문 구글폼 만들기</b><span>우리 반용 진학상담 사전 설문 폼을 내 구글 드라이브에 만듭니다. 질문은 이 화면의 ‘사전 설문 올리기’가 그대로 읽을 수 있게 맞춰져 있어요.</span></div><button type="button" onClick={onClose} aria-label="닫기"><X size={15}/></button></div>
      <div className="counseling-print-option-body">
        <section className="kd-sform-box">
          <b>① 학교 원본 폼 사본 만들기 <small>가장 간단</small></b>
          {savedCopy.ok ? <a className="kd-sform-go" href={savedCopy.url} target="_blank" rel="noopener noreferrer"><ExternalLink size={15}/>내 드라이브에 사본 만들기</a> : <p>아직 원본 폼 주소가 없어요. 원본을 가진 선생님이 아래에 편집 주소를 한 번 넣어 주세요.</p>}
          <details><summary>{saved ? "원본 폼 주소 바꾸기" : "원본 폼 주소 넣기"}</summary>
            <div className="kd-sform-url"><input value={draft} placeholder="https://docs.google.com/forms/d/…/edit" onChange={event => setDraft(event.target.value)} aria-label="원본 구글폼 편집 주소"/><button type="button" className="primary" disabled={!draftCheck.ok || draft.trim() === saved} onClick={saveUrl}>저장</button></div>
            {draft && !draftCheck.ok && <small className="kd-sform-err">{draftCheck.error}</small>}
            <small>원본 폼의 공유를 ‘링크가 있는 모든 사용자 · 뷰어’로 해 두어야 다른 선생님이 사본을 만들 수 있어요.</small>
          </details>
        </section>
        <section className="kd-sform-box">
          <b>② 원본 없이 새로 만들기 <small>약 1분</small></b>
          <ol><li><button type="button" onClick={copyScript}>폼 만들기 코드 복사</button></li><li><a href="https://script.google.com/home/projects/create" target="_blank" rel="noopener noreferrer">script.google.com 새 프로젝트 열기 <ExternalLink size={11}/></a>에 붙여 넣고 저장</li><li>위쪽 ‘실행’ → 권한 허용 → 실행 로그에 학생용 주소·응답 시트가 나와요</li></ol>
        </section>
        <section className="kd-sform-box is-soft">
          <b>응답 받은 뒤</b>
          <p>응답 시트에서 ‘파일 → 다운로드 → Microsoft Excel(.xlsx)’로 받은 다음, 상담 화면의 ‘사전 설문 올리기’로 올리면 학번별로 붙어요.</p>
        </section>
        {msg && <div className="kd-sform-msg" role="status">{msg}</div>}
      </div>
    </div>
  </div>;
}
const SURVEY_FORM_CSS = `
.kd-sform{width:min(560px,100%)}
.kd-sform-box{display:grid;gap:8px;padding:14px 16px;border:1px solid var(--kdn-line,#dfe2e8);border-radius:14px;background:var(--kdn-surface,#fff)}
.kd-sform-box.is-soft{background:var(--kdn-surface-2,#f6f8fb)}
.kd-sform-box>b{display:flex;align-items:baseline;gap:8px;font-size:15px;font-weight:850;color:var(--kdn-ink,#1f2430)}.kd-sform-box>b small{font-size:12px;font-weight:700;color:var(--kdn-muted,#5d6574)}
.kd-sform-box p,.kd-sform-box small,.kd-sform-box li{margin:0;font-size:13px;line-height:1.55;color:var(--kdn-ink-soft,#3a4150)}
.kd-sform-box ol{margin:0;padding-left:20px;display:grid;gap:6px}
.kd-sform-box ol button,.kd-sform-url button{height:32px;padding:0 12px;border-radius:9px;border:1px solid var(--kdn-control-line,#cfd5df);background:var(--kdn-surface-2,#f6f8fb);color:var(--kdn-ink,#1f2430);font:inherit;font-size:13px;font-weight:800;cursor:pointer}
.kd-sform-box a{color:var(--kdn-accent,#c2410c);font-weight:800;text-decoration:none}
.kd-sform-go{display:inline-flex;align-items:center;justify-content:center;gap:7px;min-height:42px;padding:0 16px;border-radius:11px;background:var(--kdn-accent,#c2410c);color:#fff!important;font-size:14.5px}
.kd-sform-box details{display:grid;gap:6px}.kd-sform-box summary{cursor:pointer;font-size:13px;font-weight:800;color:var(--kdn-muted,#5d6574)}
.kd-sform-url{display:flex;gap:6px;margin:6px 0 4px}.kd-sform-url input{flex:1;min-width:0;height:34px;padding:0 10px;border-radius:9px;border:1px solid var(--kdn-control-line,#cfd5df);background:var(--kdn-surface,#fff);color:var(--kdn-ink,#1f2430);font:inherit;font-size:13px}
.kd-sform-url button.primary{background:var(--kdn-accent,#c2410c);border-color:var(--kdn-accent,#c2410c);color:#fff}.kd-sform-url button:disabled{opacity:.5;cursor:default}
.kd-sform-err{color:#b91c1c!important;font-weight:700}
.kd-sform-msg{padding:10px 12px;border-radius:10px;background:color-mix(in srgb,#16a34a 12%,transparent);font-size:13px;font-weight:700;color:var(--kdn-ink,#1f2430)}
`;
// 진학상담 사전 설문 카드: 묶음(기본·희망·지원·학습·상담)별로 학생 답을 보여 주고, 희망 대학은 NAVI·대학 탐색으로 바로 엽니다.
const SURVEY_OPEN_KEY = localYearKey("kd_counsel_survey_open");
function CounselSurveyCard({ entry, onOpenSusiNavi, onOpenAdmission }) {
  // 접기/펼치기는 이 브라우저에 기억합니다(학생을 바꿔도 같은 상태).
  const [open, setOpenState] = useState(() => { try { return localStorage.getItem(SURVEY_OPEN_KEY) !== "0"; } catch { return true; } });
  const setOpen = update => setOpenState(current => { const next = typeof update === "function" ? update(current) : update; try { localStorage.setItem(SURVEY_OPEN_KEY, next ? "1" : "0"); } catch { /* 저장 못 해도 화면은 바뀜 */ } return next; });
  const answers = entry?.answers || {};
  const choice = splitChoice(answers.topChoice);
  const when = entry?.submittedAt ? new Date(entry.submittedAt).toLocaleDateString("ko-KR", { month: "numeric", day: "numeric" }) : "";
  const groups = SURVEY_GROUPS.map(group => [group, SURVEY_FIELDS.filter(([key, , , g]) => g === group && key !== "sid" && key !== "name" && answers[key])]).filter(([, list]) => list.length);
  const GROUP_LABEL = { 기본: "진로 목표", 희망: "희망 학과·대학", 지원: "지원 범위·계획", 학습: "학습·학교생활", 상담: "이번 상담에서" };
  // 펼치면 묶음을 탭으로 하나씩(세로로 길게 쌓지 않게). 인쇄할 때는 모두 나와요(print CSS).
  const [groupTab, setGroupTab] = useState(0);
  const shownGroup = Math.min(groupTab, Math.max(0, groups.length - 1));
  return <section className="kd-survey counseling-print-survey">
    <div className="kd-survey-head">
      <b>진학상담 사전 설문</b><span>{when ? `${when} 제출` : "제출"}</span>
      {choice && <span className="kd-survey-links">{(choice.university || choice.department) && onOpenSusiNavi && <button type="button" data-kdn-bare onClick={() => onOpenSusiNavi(choice.university, choice.department)}>희망 대학 NAVI ›</button>}{choice.university && onOpenAdmission && <button type="button" data-kdn-bare onClick={() => onOpenAdmission(choice.university)}>대학 탐색 ›</button>}</span>}
      <button type="button" data-kdn-bare className="kd-survey-toggle no-print" aria-expanded={open} onClick={() => setOpen(value => !value)}>{open ? "접기" : `답 ${groups.reduce((n, [, list]) => n + list.length, 0)}개 펼치기`}</button>
    </div>
    {!open && choice && (choice.university || choice.department) && <p className="kd-survey-sum no-print"><em>1지망</em><b>{[choice.university, choice.department].filter(Boolean).join(" ")}</b></p>}
    {open && groups.length > 1 && <div className="kd-survey-tabs no-print" role="tablist" aria-label="설문 묶음">{groups.map(([group, list], index) => <button key={group} type="button" data-kdn-bare role="tab" aria-selected={index === shownGroup} onClick={() => setGroupTab(index)}>{GROUP_LABEL[group] || group}<span>{list.length}</span></button>)}</div>}
    {<div className="kd-survey-grid" hidden={!open}>{groups.map(([group, list], index) => <div key={group} className={`kd-survey-group${index === shownGroup ? " is-on" : ""}`}>
      <small>{GROUP_LABEL[group] || group}</small>
      <dl>{list.map(([key, label]) => <React.Fragment key={key}><dt>{label}</dt><dd>{answers[key]}</dd></React.Fragment>)}</dl>
    </div>)}</div>}
  </section>;
}
const SURVEY_CSS = `
.kd-survey{display:grid;gap:10px;padding:14px 16px;border:1px solid var(--kdn-line,#dfe2e8);border-radius:16px;background:var(--kdn-surface,#fff)}
.kd-survey-head{display:flex;align-items:center;flex-wrap:wrap;gap:6px 10px}
.kd-survey-head>b{font-size:15px;font-weight:900;color:var(--kdn-ink,#1f2430)}
.kd-survey-head>span{font-size:13px;color:var(--kdn-muted,#5d6574)}
.kd-survey-links{display:inline-flex;gap:6px}
.kd-survey-links button,.kd-survey-toggle{height:28px;padding:0 10px;border:1px solid var(--kdn-control-line,#cfd5df);border-radius:8px;background:var(--kdn-surface-2,#f6f8fb);color:var(--kdn-ink,#1f2430);font:inherit;font-size:13px;font-weight:700;cursor:pointer}
.kd-survey-toggle{margin-left:auto}
.kd-survey-grid{display:grid;align-items:start;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:10px}
.kd-survey-grid[hidden]{display:none}
.kd-survey-group{display:grid;align-content:start;gap:6px;padding:10px 12px;border-radius:12px;background:var(--kdn-surface-2,#f6f8fb)}
.kd-survey-group>small{font-size:13px;font-weight:800;color:var(--kdn-muted,#5d6574)}
.kd-survey-group dl{display:grid;align-content:start;grid-template-columns:110px 1fr;gap:5px 10px;margin:0}
.kd-survey-group dt{font-size:13.5px;font-weight:700;color:var(--kdn-ink-soft,#3a4150)}
.kd-survey-sum{display:flex;align-items:center;gap:8px;margin:0;font-size:15px}.kd-survey-sum em{font-style:normal;padding:2px 8px;border-radius:99px;background:var(--kdn-accent-soft,#fff0e6);color:var(--kdn-accent-text,#b23e0c);font-size:13px;font-weight:800}.kd-survey-sum b{font-weight:800;color:var(--kdn-ink,#1f2430)}
.kd-survey-tabs{display:flex;flex-wrap:wrap;gap:4px;padding:3px;border-radius:10px;background:var(--kdn-surface-2,#f6f8fb);border:1px solid var(--kdn-line,#dfe2e8);justify-self:start}
.kd-survey-tabs button{display:inline-flex;align-items:center;gap:6px;height:32px;padding:0 12px;border:0;border-radius:8px;background:transparent;font:inherit;font-size:14px;font-weight:700;color:var(--kdn-ink-soft,#3a4150);cursor:pointer}
.kd-survey-tabs button span{font-size:13px;color:var(--kdn-muted,#5d6574)}
.kd-survey-tabs button[aria-selected=true]{background:var(--kdn-surface,#fff);color:var(--kdn-ink,#1f2430);box-shadow:0 1px 2px rgba(0,0,0,.12)}
@media screen{.kd-survey-grid{grid-template-columns:minmax(0,1fr)!important}.kd-survey-group:not(.is-on){display:none}.kd-survey-group{background:transparent;padding:4px 0}.kd-survey-group>small{display:none}.kd-survey-group dl{grid-template-columns:160px minmax(0,1fr);gap:0}.kd-survey-group dt,.kd-survey-group dd{padding:8px 0;border-bottom:1px solid var(--kdn-line,#dfe2e8)}.kd-survey-group dd{font-size:15px}}
.kd-survey-group dd{margin:0;font-size:13.5px;color:var(--kdn-ink,#1f2430);white-space:pre-wrap;word-break:keep-all;overflow-wrap:anywhere}
.kd-survey-none,.kd-survey-msg{display:flex;align-items:center;gap:8px;padding:9px 14px;border:1px dashed var(--kdn-line,#dfe2e8);border-radius:12px;font-size:13px;color:var(--kdn-muted,#5d6574)}
.kd-survey-msg button{margin-left:auto;border:0;background:transparent;color:inherit;cursor:pointer}
@media (max-width:640px){.kd-survey-group dl{grid-template-columns:1fr}}
`;
export function StudentConsultationView({
  sid, roster, onSelectStudent, drafts, consultRequest,
  gdb,
  studentInfo,
  selectedStudent,
  favorites = [],
  onToggleFavorite,
  onOpenAdmission,
  onOpenCases,
  onOpenSusiNavi,
  onOpenSupportPlan,
  persistGrades,
  canEdit = false,
  authorName = "선생님",
}) {
  const identity = studentViewIdentityMeta({ sid, gdb, studentInfo });
  const initialDraft = drafts?.get(String(sid));
  const [noteText, setNoteText] = useState(initialDraft?.text || "");
  const [noteDate, setNoteDate] = useState(() => initialDraft?.date ?? new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Seoul" }).format(new Date()));
  const [saving, setSaving] = useState(false);
  const [noteFiles, setNoteFiles] = useState(() => initialDraft?.files ?? []);
  const [fileError, setFileError] = useState("");
  const [noteSaved, setNoteSaved] = useState(false);
  const [printOptionsOpen, setPrintOptionsOpen] = useState(false);
  const [printNotes, setPrintNotes] = useState(true);
  const [printFavorites, setPrintFavorites] = useState(favorites.length > 0);
  const [favoritePrintCount,setFavoritePrintCount] = useState(favorites.length);
  const includeFavorites = printFavorites && favoritePrintCount > 0;
  const [cardFocus, setCardFocus] = useState(false);
  const [printPaper, setPrintPaper] = useState("A4");
  const [printSurvey, setPrintSurvey] = useState(true);
  const [printSummary, setPrintSummary] = useState(true);
  const [planPrintCount, setPlanPrintCount] = useState(0);
  const supportPlanCount = useSupportPlanCount(sid);
  const newUi = isNewUi();
  // 진학상담 사전 설문(구글 폼 응답): 학번별로 저장된 응답과 올리기
  const survey = gdb?.counselSurveys?.[String(sid)] || null;
  const surveyTotal = Object.keys(gdb?.counselSurveys || {}).length;
  const [surveyBusy, setSurveyBusy] = useState(false);
  const [consultTour, setConsultTour] = useState(0);
  const [surveyMsg, setSurveyMsg] = useState("");
  const [surveyPreview, setSurveyPreview] = useState(null);
  const applySurvey = async () => {
    if (!canEdit || !persistGrades || surveyBusy || !surveyPreview) return;
    const { updates, baseline } = surveyPreview;
    if (surveyPreview.roster !== roster) {
      setSurveyPreview(null);
      setSurveyMsg("명단이 바뀌었습니다. 파일을 다시 선택해 주세요.");
      return;
    }
    setSurveyBusy(true);
    try {
      let result;
      const ok = await persistGrades({ counselSurveys: all => {
        result = applySurveyPreview(all || {}, baseline, updates);
        return result.next;
      } });
      if (ok === false || !result) throw new Error("저장 결과를 확인할 수 없습니다. 다시 확인해 주세요.");
      setSurveyPreview(null);
      setSurveyMsg(`사전 설문 ${result.count}명 반영${result.conflicts.length ? ` · 확인 후 수정된 ${result.conflicts.length}명 제외` : ""} · 상담 기록은 별도로 저장해 주세요.`);
    } catch (error) { setSurveyMsg(error?.message || "저장에 실패했습니다."); }
    finally { setSurveyBusy(false); }
  };
  const [surveyFormOpen, setSurveyFormOpen] = useState(false);
  const importSurvey = async file => {
    if (!file || !canEdit || !persistGrades || surveyBusy) return;
    setSurveyPreview(null);
    setSurveyBusy(true); setSurveyMsg("");
    try {
      const XLSX = await loadXLSX();
      const workbook = /\.csv$/i.test(file.name) ? XLSX.read(await file.text(), { type: "string" }) : XLSX.read(await file.arrayBuffer(), { type: "array" });
      const rows = XLSX.utils.sheet_to_json(workbook.Sheets[workbook.SheetNames[0]], { header: 1, defval: "", raw: true });
      const result = parseCounselSurvey(rows);
      if (!result.count) { setSurveyMsg(result.skipped.length ? `학번이 있는 응답을 찾지 못했어요 · ${result.skipped.slice(0, 3).join(" / ")}` : `아직 응답이 없어요${result.missing.length ? ` · 못 찾은 질문: ${result.missing.join(", ")}` : " · 질문 열은 모두 확인했어요"}`); return; }
      const baseline = gdb?.counselSurveys || {};
      const preview = previewCounselSurvey(result.responses, roster, baseline);
      setSurveyPreview({ ...preview, roster, baseline, filename: file.name, missing: result.missing, skipped: result.skipped });
    } catch (error) {
      setSurveyMsg(error?.message || "설문 파일을 읽지 못했어요.");
    } finally {
      setSurveyBusy(false);
    }
  };
  const [consultLayout, setConsultLayoutState] = useState(readConsultLayout);
  const [returnTo,setReturnTo] = useState(null);
  const modeBar=useRef(null);
  const jump=useRef(null);
  const setConsultLayout = value => {
    if (returnTo && value===returnTo.layout) jump.current=returnTo;
    if (value!=="board") setReturnTo(null);
    setConsultLayoutState(value);
    try { localStorage.setItem(CONSULT_LAYOUT_KEY, value); } catch { /* 저장 실패는 무시 */ }
  };
  // 카드만 잠시 살펴볼 때는 기존 상담 탭과 저장된 시작 화면을 유지한다.
  const openCards = event => {
    if (consultLayout!=="board") {
      setReturnTo({layout:consultLayout, button:event?.currentTarget || document.activeElement, y:window.scrollY});
      setConsultLayoutState("board");
      jump.current={layout:"board"};
    } else modeBar.current?.scrollIntoView({block:"start"});
  };
  useLayoutEffect(()=>{
    const target=jump.current;
    if (!target || target.layout!==consultLayout) return;
    jump.current=null;
    if (target.button?.isConnected && target.button.getClientRects().length) {
      target.button.focus({preventScroll:true});
      window.scrollTo({top:target.y,behavior:"instant"});
    } else {
      modeBar.current?.querySelector('[aria-pressed="true"]')?.focus({preventScroll:true});
      modeBar.current?.scrollIntoView({block:"start",behavior:"instant"});
    }
  },[consultLayout]);
  const layout = newUi ? consultLayout : "classic";
  const modern = getUiMode()==="light-new";
  const desk = newUi && canEdit && layout==="workbench";
  const [sideOpen,setSideOpen] = useState(false);
  const canPair = modern && canEdit && layout==="explorer" && favorites.length>0;
  const side = canPair && sideOpen;
  const [meta,setMeta] = useState(() => initialDraft?.meta ?? {kind:"학생 상담",topic:"수시 지원",nextDate:""});
  useLayoutEffect(()=>{
    if (!drafts || !canEdit) return;
    if (noteText || noteFiles.length || meta.nextDate) {
      drafts.set(String(sid),{text:noteText,date:noteDate,files:noteFiles,meta});
    } else drafts.delete(String(sid));
  },[drafts,canEdit,sid,noteText,noteDate,noteFiles,meta]);
  useLayoutEffect(()=>{
    if (consultRequest?.sid!==String(sid)) return;
    if (consultRequest.target==="board" && newUi) openCards();
    else if (canEdit) setConsultLayout("workbench");
  },[consultRequest,sid,canEdit]);
  const notesRef = useRef(null);
  const planState = useConsultPlanState(newUi ? sid : "");
  const notes = useMemo(
    () => [...(gdb?.admissionCounseling?.[String(sid)] || [])].sort((a,b)=>String(b.date||b.createdAt||"").localeCompare(String(a.date||a.createdAt||""))),
    [gdb?.admissionCounseling, sid],
  );

  const saveNote = async () => {
    const text = noteText.trim();
    if (saving || (!text && !noteFiles.length) || !persistGrades || !sid) return;
    const submitted = drafts?.get(String(sid));
    setSaving(true);
    setFileError("");
    setNoteSaved(false);
    const uploaded = [];
    let submittedForSave = false;
    try {
      for (const file of noteFiles) {
        uploaded.push(await uploadClassroomAttachment(file, {
          scopeKey: `counseling-${sid}`, subject: "진학상담", target: noteDate, teacherName: authorName,
        }));
      }
      const newNote = {
        id: newConsultationId(),
        ...((modern || desk) ? {...meta, format:"inline-v1"} : {}),
        date: noteDate,
        text,
        attachments: uploaded,
        author: authorName,
        createdAt: new Date().toISOString(),
      };
      submittedForSave = true;
      const ok = await persistGrades({
        admissionCounseling: all => addConsultation(all, String(sid), newNote),
      });
      if (ok === false) throw new Error("상담 기록 저장에 실패했습니다.");
      // 응답을 기다리며 입력한 다음 상담 내용은 지우지 않습니다.
      if (drafts && drafts.get(String(sid)) !== submitted) return;
      if (submitted) drafts.delete(String(sid));
      setNoteSaved(true);
      setNoteText("");
      setNoteFiles([]);
      setMeta({kind:"학생 상담",topic:"수시 지원",nextDate:""});
    } catch (error) {
      if (!submittedForSave) await Promise.allSettled(uploaded.map(async file => deleteClassroomAttachment(file.path || file.dataKey)));
      setFileError(error?.message || "상담 첨부파일 저장 중 오류가 발생했습니다.");
    } finally {
      setSaving(false);
    }
  };

  const removeNote = async target => {
    if (!persistGrades || !sid) return;
    if (!target || !canEdit || saving) return;
    const count = target.attachments?.length || 0;
    const warning = count ? `첨부파일 ${count}개도 함께 삭제됩니다. ` : "첨부파일 0개 · ";
    if (!window.confirm(`${sid} ${identity.name || ""} · ${target.date || "날짜 미입력"} 상담 기록을 삭제할까요?\n${warning}삭제한 기록은 되돌릴 수 없습니다.`)) return;
    setSaving(true);
    try {
      let unused = [];
      const ok = await persistGrades({
        admissionCounseling: all => {
          const result = removeConsultation(all, String(sid), target);
          unused = result.unused;
          return result.next;
        },
      });
      if (ok === false) return;
      await Promise.all(unused.map(key => deleteClassroomAttachment(key)));
    } finally {
      setSaving(false);
    }
  };

  const noteAttachments = <>
        <div style={consultationView.fileRow}>
          <label style={consultationView.fileButton}><Paperclip size={13}/>상담 파일 선택<input hidden multiple type="file" accept=".pdf,.hwp,.hwpx,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.zip,image/*" onChange={event=>setNoteFiles(Array.from(event.target.files||[]))}/></label>
          <span style={consultationView.fileHint}>개별 30MB 이하 · PDF/HWP/HWPX/문서/이미지</span>
        </div>
        {!!noteFiles.length && <div style={consultationView.pendingFiles}>{noteFiles.map((file,index)=><span key={`${file.name}-${index}`} style={consultationView.pendingFile}><Paperclip size={11}/><b>{file.name}</b><small>{formatStoredFileSize(file.size)}</small><button type="button" style={consultationView.pendingRemove} onClick={()=>setNoteFiles(list=>list.filter((_,i)=>i!==index))}><X size={11}/></button></span>)}</div>}
        {fileError && <div className="kd-consult-save-error" role="alert" style={consultationView.fileError}>{fileError} 입력한 내용은 그대로 남아 있습니다.</div>}
  </>;
  const surveyCard = canEdit && survey ? <CounselSurveyCard entry={survey} onOpenSusiNavi={onOpenSusiNavi} onOpenAdmission={onOpenAdmission} />
    : canEdit && surveyTotal > 0 && <div className="kd-survey-none no-print">사전 설문 미제출 · 전체 {surveyTotal}명 제출</div>;
  const surveyActions = <>
      {canEdit && persistGrades && <label className="kd-consult-action" title="구글 시트 응답을 '파일 → 다운로드 → .xlsx 또는 .csv'로 받아 올리면 명단 대조 후 반영할 수 있습니다"><Upload size={16}/>{surveyBusy ? "처리 중…" : "사전 설문 올리기"}<input hidden type="file" accept=".xlsx,.xls,.csv" disabled={surveyBusy} onChange={event=>{ importSurvey(event.target.files?.[0]); event.target.value=""; }}/></label>}
      {canEdit && <button type="button" className="kd-consult-action" onClick={()=>setSurveyFormOpen(true)} title="진학상담 사전 설문 구글폼을 내 드라이브에 만듭니다"><FileText size={16}/>설문 폼 만들기</button>}
  </>;
  const noteEditor = <CounselDesk compact={side} sid={sid} identity={identity} roster={roster} onSelect={onSelectStudent}
      records={gdb?.admissionCounseling} notes={notes} surveyCard={surveyCard} count={supportPlanCount}
      onCards={openCards}
      date={noteDate} setDate={setNoteDate} text={noteText} setText={setNoteText} onSave={saveNote} saving={saving}
      failed={!!fileError} saved={noteSaved} attachments={noteAttachments} pending={!!(noteText.trim() || noteFiles.length)} meta={meta} setMeta={setMeta}
      onHistory={id=>{const el=notesRef.current;const record=id!=null&&Array.from(el?.querySelectorAll("article")||[]).find(a=>a.dataset.note===String(id));(record||el)?.scrollIntoView({block:"center"});}} />;
  return <div data-ln-layout={newUi?layout:undefined} className={`kd-consultation-ui${cardFocus ? ' is-card-focus' : ''}`} style={{display:"grid",gap:14}}>
    <style>{COUNSELING_PRINT_CSS}</style>
    <style>{counselingCss}</style>
    <style>{SURVEY_CSS + SURVEY_FORM_CSS}</style>
    {surveyFormOpen && <SurveyFormDialog onClose={()=>setSurveyFormOpen(false)} />}
    <TourGuide id="consultation" startToken={consultTour} steps={CONSULT_TOUR.filter(step => canEdit || !step.staff)} />
    <div className="ln-consult-nav cw-nav" style={{display:"contents"}}>
    {newUi && <div ref={modeBar} className="kd-consult-modes no-print" role="group" aria-label="화면 구성" data-tour="cs-layout">{CONSULT_LAYOUTS.map(([key,label,hint])=><button key={key} type="button" data-kdn-bare className={consultLayout===key?"is-on":""} aria-pressed={consultLayout===key} onClick={()=>setConsultLayout(key)}><b>{label}</b><span>{key==="explorer"?favorites.length:key==="workbench"?notes.length:(supportPlanCount??"–")+"/6"}</span><small>{hint}</small></button>)}</div>}
    {canPair && <button type="button" data-kdn-bare className="ln-notes-toggle no-print" aria-expanded={sideOpen} onClick={()=>setSideOpen(open=>!open)}>
      <MessageSquare size={15}/>{sideOpen ? "기록 접기" : "상담 함께 쓰기"}
    </button>}
    <CollegeFold graphite={newUi} className={desk ? "ac-desk-tools" : "ln-mobile-fold"} label="상담 도구 · 인쇄 · 설문"><div className="kd-consult-toolbar no-print" data-tour="cs-toolbar">
      <div><h3>관심 대학·상담</h3><p>관심 대학 카드와 상담 기록을 함께 확인합니다.</p></div>
      <TourButton onClick={() => setConsultTour(Date.now())} />
      {(!modern || layout==="explorer") && <button type="button" className="kd-consult-action ln-sources" aria-pressed={cardFocus} onClick={()=>setCardFocus(value=>!value)}><LayoutGrid size={16}/>{cardFocus ? '상세 보기' : '대학 요약 보기'}</button>}
      <button type="button" className="kd-consult-action is-print" onClick={()=>setPrintOptionsOpen(true)}><Printer size={16}/>{modern?"상담 인쇄·PDF":"상담 인쇄·PDF 저장"}</button>
      {desk ? <details className="ac-survey-actions"><summary>사전 설문</summary><div>{surveyActions}</div></details> : surveyActions}
    </div></CollegeFold>
    </div>
    {canEdit && surveyPreview && <section className="kd-survey-preview no-print" aria-label="사전 설문 반영 전 확인">
      <strong>사전 설문 반영 전 확인 · {surveyPreview.filename}</strong>
      <div role="status">신규 {surveyPreview.fresh.length}명 · 변경 {surveyPreview.changed.length}명 · 동일 {surveyPreview.same.length}명 · 미연결 {surveyPreview.unlinked.length}명 · 이전 응답 {surveyPreview.older.length}명 · 시각 미상 {surveyPreview.undated.length}명 · 빈 응답 {surveyPreview.blank.length}명</div>
      <details><summary>대상 학번과 제외 사유</summary>
        {Object.entries({fresh:"신규", changed:"변경", unlinked:"명단에 없거나 이름 불일치", same:"동일 응답", older:"이전 응답", undated:"기존 제출일과 비교 불가", blank:"빈 응답"}).map(([key,label]) =>
          surveyPreview[key].length > 0 && <div key={key}>{label}　{surveyPreview[key].join(", ")}</div>)}
        {surveyPreview.skipped.map((msg,i) => <div key={i}>{msg}</div>)}
        {!!surveyPreview.missing.length && <div>파일에 없는 문항　{surveyPreview.missing.join(", ")}</div>}
      </details>
      <div>신규·변경 응답만 반영합니다. 빈 답변은 이전 내용을 유지합니다. 상담 기록은 별도로 저장해 주세요.</div>
      <div><button type="button" disabled={surveyBusy} onClick={()=>setSurveyPreview(null)}>취소</button>
        <button type="button" disabled={surveyBusy || !Object.keys(surveyPreview.updates).length} onClick={applySurvey}>{Object.keys(surveyPreview.updates).length}명 반영</button></div>
    </section>}
    {surveyMsg && <div className="kd-survey-msg no-print" role="status">{surveyMsg}<button type="button" data-kdn-bare onClick={()=>setSurveyMsg("")} aria-label="닫기">✕</button></div>}
    <div className="counseling-print-root" style={{display:"grid",gap:14}}>
    <div className="counseling-print-student-banner"><StudentIdentityBanner sid={sid} name={identity.name} grade={identity.grade} classNumber={identity.classNumber} number={identity.number} entryYear={identity.entryYear} gradeSystem={identity.gradeSystem} viewType="favorites" /></div>
    {newUi && !modern && !desk && layout==="workbench" && (() => { const plans = Number(supportPlanCount) || 0; const last = notes.map(n => String(n?.date || n?.createdAt || "").slice(0, 10)).filter(Boolean).sort().pop() || "";
      return <div className="no-print"><DetailHero compact className="is-row" tone="w" chip="관심대학 · 상담" chipIcon={<MessageSquare aria-hidden="true" />} title={`${identity.name || "학생"} 상담`} sub={last ? `마지막 상담 ${last.slice(5).replace("-", ".")}` : "아직 상담 기록이 없어요"}
        ring={{ value: Math.round((plans / 6) * 100), label: supportPlanCount == null ? "-" : `${plans}/6`, small: "지원", aria: `수시 지원 구성 ${plans}/6` }}
        stats={[["관심 항목", `${favorites.length}개`], ["지원 구성", supportPlanCount == null ? "확인 필요" : `${plans}/6`], ["상담 기록", `${notes.length}건`]]} /></div>; })()}
    {/* 목록+상세 보기에서도 상담 연결(대학 탐색·NAVI·지원 구성·광덕고 사례)은 보이게 하고 설명 글만 줄입니다. */}
    <div className={`kd-consult-linkhub no-print${layout!=="classic"?" is-compact":""}`} style={consultationView.linkHub} data-tour="cs-links">
      <div style={consultationView.linkHubCopy} className={layout!=="classic"?"kdn-hide-new":undefined}><span>상담 연결</span><b>{onOpenCases ? "관심 대학과 NAVI·광덕고 사례를 함께 확인하세요." : "관심 대학과 NAVI를 함께 확인하세요."}</b><small>대학 탐색에서 저장한 관심 항목은 아래 카드에 모이고, 같은 대학을 {onOpenCases ? "NAVI와 광덕고 실제 사례" : "NAVI"}로 바로 이어서 볼 수 있습니다.</small></div>
      <div className={`kd-consult-linkhub-stats${newUi ? " kdn-hide-new" : ""}`} style={consultationView.linkHubStats}><span><small>관심 항목</small><b>{favorites.length}개</b></span><span><small>지원 구성</small><b>{supportPlanCount == null ? "확인 필요" : `${supportPlanCount}/6`}</b></span><span><small>상담 기록</small><b>{notes.length}건</b></span></div>
      <div style={consultationView.linkHubActions}>{onOpenAdmission&&<button type="button" onClick={()=>onOpenAdmission("")} style={consultationView.linkHubButton}><GraduationCap size={13}/>대학 탐색</button>}{onOpenSusiNavi&&<button type="button" onClick={()=>onOpenSusiNavi("","")} style={consultationView.linkHubButton}><BookOpen size={13}/>NAVI 분석</button>}{onOpenSupportPlan&&<SupportPlanButton onClick={newUi ? openCards : onOpenSupportPlan} count={supportPlanCount}/>}{onOpenCases&&<button type="button" onClick={()=>onOpenCases("","","")} style={consultationView.linkHubButton}><BarChart3 size={13}/>광덕고 사례</button>}</div>
    </div>
    {!desk && surveyCard}
    {desk && noteEditor}
    {layout==="board" && returnTo && <div className="cs-return no-print">
      <button type="button" onClick={()=>setConsultLayout(returnTo.layout)}><ArrowLeft size={16}/>
        {returnTo.layout==="explorer"?"관심 대학":"상담 기록"}으로 돌아가기</button>
      <span>{identity.name} · 수시지원 카드</span>
    </div>}
    {layout==="board" && <ConsultPlanBoard sid={sid} planItems={planState.items} status={planState.status} favorites={favorites} onOpenSupportPlan={onOpenSupportPlan}
      cards={{identity,student:selectedStudent,onNotes:()=>setConsultLayout("workbench"),onOpen:onOpenSusiNavi}}/>}
    {(layout==="explorer" || layout==="board") && <div className="kd-consult-todo-row no-print"><ConsultTodoList sid={sid} canEdit={canEdit} /></div>}
    <div className={`kd-consult-body is-${layout}${layout==="board"?" is-explorer":""}`}>
    {desk && <div className="kd-consult-todo-row no-print"><ConsultTodoList sid={sid} canEdit={canEdit} /></div>}
    {layout==="workbench" && !desk && <ConsultSideSummary sid={sid} canEdit={canEdit} favorites={favorites} planItems={planState.items} notes={notes} onOpenAdmission={onOpenAdmission} onOpenSusiNavi={onOpenSusiNavi} onOpenSupportPlan={openCards}/>}
    <div className="counseling-print-favorites"><StudentFavoritesView explorer={layout!=="classic"} sid={sid} gdb={gdb} selectedStudent={selectedStudent} studentInfo={studentInfo} favorites={favorites} onToggleFavorite={onToggleFavorite} onOpenAdmission={onOpenAdmission} onOpenCases={onOpenCases} onOpenSusiNavi={onOpenSusiNavi} onOpenSupportPlan={newUi ? openCards : onOpenSupportPlan} onPrintCount={setFavoritePrintCount} hideBanner /></div>
    {side && noteEditor}
    <div ref={notesRef} className="counseling-print-notes" style={consultationView.card}>
      <div style={{display:"flex",alignItems:"flex-start",justifyContent:"space-between",gap:12}}><SectionHeading title="상담 기록" description="담임·관리자가 작성한 진학 상담 내용을 날짜별로 저장합니다. 관심 대학 정보와 함께 유지됩니다." /><button type="button" className="no-print" onClick={()=>setPrintOptionsOpen(true)} style={{...btn.secondary,display:"inline-flex",alignItems:"center",gap:5,flex:"0 0 auto"}} title="상담 기록과 관심 대학·학과의 포함 여부를 선택해 인쇄합니다."><Printer size={13}/>인쇄·PDF</button></div>
      {canEdit && !modern && !desk && <div className="no-print" style={consultationView.editor} data-tour="cs-notes">
        <div style={consultationView.editorTop}>
          <label style={consultationView.dateLabel}>상담일<input type="date" value={noteDate} onChange={event=>setNoteDate(event.target.value)} style={consultationView.dateInput}/></label>
          <span style={consultationView.authorBadge}><MessageSquare size={12}/>{authorName}</span>
        </div>
        <textarea value={noteText} onChange={event=>setNoteText(event.target.value)} placeholder="상담한 대학·전형, 학생의 희망, 다음 상담 전 확인할 내용 등을 기록하세요." style={consultationView.textarea}/>
        {noteAttachments}
        <button type="button" onClick={saveNote} disabled={saving || (!noteText.trim() && !noteFiles.length)} style={consultationView.saveButton}>{saving?<Loader2 size={14} className="spin"/>:<Save size={14}/>}상담 기록 저장</button>
      </div>}
      {!canEdit && <div className="no-print" style={consultationView.readOnlyNotice}>상담 기록은 담임 선생님 또는 관리자가 작성합니다.</div>}
      <div className="kdn-note-timeline" style={consultationView.notes}>
        {notes.length ? notes.map((note,index)=><article className="counseling-print-note" data-note={index} key={note.id+":"+index} style={consultationView.note}>
          <div style={consultationView.noteHeader}><div style={consultationView.noteMeta}><b>{note.date || "날짜 미입력"}</b><span>{note.author || "작성자 미입력"}</span></div>{canEdit&&<button type="button" className="no-print" disabled={saving} onClick={()=>removeNote(note)} style={consultationView.deleteButton}>삭제</button>}</div>
          {note.kind && <div className="v7-note-meta">{note.kind} · {note.topic}{note.nextDate && <b>　다음 상담 {note.nextDate}</b>}</div>}
          {note.text && <p className="counseling-print-note-text" style={consultationView.noteText}><NoteBody note={note}/></p>}
          <CounselingAttachmentList attachments={note.attachments || []} />
          {!!note.attachments?.length && <div className="counseling-print-attachment-label">첨부 목록: {note.attachments.map(file=>file.fileName || '첨부파일').join(' · ')} (파일 본문은 별도 확인)</div>}
        </article>) : <div style={consultationView.empty}>저장된 상담 기록이 없습니다.</div>}
      </div>
    </div>
    </div>
    <CounselPlanPrintSummary sid={sid} student={selectedStudent?.sid===String(sid)?selectedStudent:null} studentLabel={`${identity.name || ""} · ${new Date().toLocaleDateString("ko-KR")}`} onCount={setPlanPrintCount} />
    </div>
    {printOptionsOpen&&<div className="counseling-print-option-overlay no-print" role="dialog" aria-modal="true" aria-label="상담 인쇄 항목 선택">
      <div className="counseling-print-option-modal">
        <div className="counseling-print-option-head"><div><b>상담 인쇄 항목 선택</b><span>PDF에 넣을 항목을 고르세요. 항목마다 새 쪽에서 시작합니다.</span></div><button type="button" onClick={()=>setPrintOptionsOpen(false)} aria-label="닫기"><X size={15}/></button></div>
        <div className="counseling-print-option-body">
          <div className="counseling-print-paper-row"><span><b>인쇄 용지</b><small>관심 대학은 카드별 페이지, 상담 기록은 내용 길이에 맞춰 출력합니다.</small></span><div><button type="button" className={printPaper==="A4"?"is-active":""} onClick={()=>setPrintPaper("A4")}>A4</button><button type="button" className={printPaper==="B4"?"is-active":""} onClick={()=>setPrintPaper("B4")}>B4</button></div></div>
          {survey && canEdit && <label><input type="checkbox" checked={printSurvey} onChange={event=>setPrintSurvey(event.target.checked)}/><span><b>사전 설문</b><span>학생이 낸 진학상담 사전 설문을 묶음별 표로 인쇄합니다.</span></span></label>}
          <label><input type="checkbox" checked={printNotes} onChange={event=>setPrintNotes(event.target.checked)}/><span><b>상담 기록</b><span>상담일·작성자·상담 내용을 인쇄합니다.</span></span></label>
          <label className={!favoritePrintCount?"is-disabled":""}><input type="checkbox" checked={includeFavorites} disabled={!favoritePrintCount} onChange={event=>setPrintFavorites(event.target.checked)}/><span><b>관심 대학·학과 {favoritePrintCount}건</b><span>{favoritePrintCount?`현재 조건에 맞는 전체 ${favoritePrintCount}건을 대학별로 묶어 인쇄합니다.`:"현재 조건에 맞는 관심 대학·학과가 없습니다."}</span></span></label>
          <label className={!planPrintCount?"is-disabled":""}><input type="checkbox" checked={printSummary&&planPrintCount>0} disabled={!planPrintCount} onChange={event=>setPrintSummary(event.target.checked)}/><span><b>지원 구성 요약 그래프</b><span>{planPrintCount?`마지막 장에 수시 지원 구성 ${planPrintCount}개의 상향·소신·적정·안정 분포와 컷 위치를 그래프로 넣습니다.`:"저장된 수시 지원 구성이 없습니다."}</span></span></label>
        </div>
        <div className="counseling-print-option-actions"><button type="button" onClick={()=>setPrintOptionsOpen(false)}>취소</button><button type="button" className="primary" disabled={!printNotes&&!includeFavorites&&!(printSurvey&&survey&&canEdit)&&!(printSummary&&planPrintCount)} onClick={()=>{setPrintOptionsOpen(false);printCounselingHistory({notes:printNotes,favorites:includeFavorites,survey:printSurvey&&Boolean(survey&&canEdit),summary:printSummary&&planPrintCount>0,paper:printPaper})}}><Printer size={12}/>선택 항목 인쇄·PDF</button></div>
      </div>
    </div>}
  </div>;
}

/* ============================================================
   학급담임: 우리 반 학생 계정 정보
   ============================================================ */
function ClassStudentAccounts({ homeroomClass, accounts, roster, onGrades }) {
  if (!homeroomClass) return <EmptyBox text="담당 학급이 지정되어 있지 않습니다." />;
  const students = currentStudentAccounts(accounts.students).filter(s => String(s.class) === String(homeroomClass));
  if (getUiMode() === "light-new") return <HomeroomAccounts students={students} homeroomClass={homeroomClass} onGrades={onGrades}/>;
  return (
    <div style={card}>
      <div style={{ fontWeight: 700, marginBottom: 10 }}>{homeroomClass}반 학생 계정 ({students.length}명)</div>
      {!students.length ? <div style={{ fontSize: 12.5, color: "#a39d8c" }}>아직 등록된 학생 계정이 없습니다. 관리자에게 문의해주세요.</div> : (
        <table className="kd-work-table" style={table.base}>
          <thead><tr><th style={table.th}>학번</th><th style={table.th}>이름</th><th style={table.th}>번호</th></tr></thead>
          <tbody>
            {students.sort((a, b) => a.number - b.number).map(s => (
              <tr key={s.id}><td style={table.td}>{s.id}</td><td style={table.td}>{s.name}</td><td style={table.td}>{s.number}</td></tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

/* ============================================================
   관리자: 학생 계정 관리 (엑셀 일괄 발급)
   ============================================================ */
export function AdminStudentAccounts({ accounts, persistAccounts, showToast, roster, db, persist, scopeKey, staffGuard }) {
  const active = useMemo(() => currentStudentAccounts(accounts.students), [accounts.students]);
  const fileRef = useRef(null);
  const [busy, setBusy] = useState(false);

  const positiveInt = value => {
    const number = Number(value);
    return Number.isInteger(number) && number > 0 ? number : null;
  };
  const inferredPlacement = sid => ({
    class: positiveInt(String(sid || "").slice(1, 3)),
    number: positiveInt(String(sid || "").slice(3, 5)),
  });

  const downloadStudentAccountTemplate = async () => {
    try {
      const XLSX = await loadXLSX();
      const workbook = XLSX.utils.book_new();
      const sheet = XLSX.utils.aoa_to_sheet([
        ["학번", "이름", "초기비밀번호", "학년", "반", "번호", "입학연도"],
      ]);
      sheet["!cols"] = [12, 14, 16, 9, 9, 9, 12].map(width => ({ wch: width }));
      XLSX.utils.book_append_sheet(workbook, sheet, "학생 계정");
      const guide = XLSX.utils.aoa_to_sheet([
        ["입력 방법", "열 제목을 유지하고 두 번째 줄부터 한 학생씩 작성합니다."],
        ["필수 열", "학번, 이름, 초기비밀번호"],
        ["선택 열", "학년, 반, 번호, 입학연도"],
        ["초기 비밀번호", "비워 두면 학생마다 다른 8자리 코드가 자동으로 만들어지고, 등록 뒤 '초기 비밀번호 목록' 파일이 내려받아져요. 이미 있는 학생은 비워 두면 비밀번호가 그대로예요."],
        ["기존 학번", "같은 학년도 계정만 갱신합니다. 이전 학년도에 사용하던 학번은 기존 계정과 연결하지 않습니다."],
      ]);
      guide["!cols"] = [{ wch: 18 }, { wch: 62 }];
      XLSX.utils.book_append_sheet(workbook, guide, "작성 안내");
      XLSX.writeFile(workbook, `${WORK_YEAR}학년도_학생_계정_업로드양식.xlsx`);
      showToast("학생 계정 업로드 양식 다운로드를 시작했습니다.", "success");
    } catch (error) {
      showToast(`양식 생성 실패: ${error?.message || error}`, "error");
    }
  };

  const handleExcel = async (file, review) => {
    setBusy(true);
    try {
      const XLSX = await loadXLSX();
      const wb = XLSX.read(await file.arrayBuffer(), { type: "array" });
      const rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: null });
      assertGradeYear(file.name, WORK_YEAR);
      const hi = rows.findIndex(r => r && r.some(c => ["학번", "이름", "초기비밀번호", "비밀번호"].includes(String(c || "").trim())));
      if (hi === -1) { showToast('첫 행에 "학번","이름","초기비밀번호" 열이 있어야 합니다.', "error"); setBusy(false); return; }
      assertGradeYear(rows.slice(0, hi).flat().join(" "), WORK_YEAR);
      const idx = {}; rows[hi].forEach((h, i) => { if (h) idx[String(h).trim()] = i; });
      const pwCol = idx["초기비밀번호"] != null ? idx["초기비밀번호"] : idx["비밀번호"];
      if (idx["학번"] == null || idx["이름"] == null || pwCol == null) { showToast("학번/이름/초기비밀번호 열을 찾지 못했습니다.", "error"); setBusy(false); return; }
      const existing = new Map((accounts.students || []).map(student => [String(student.id), student]));
      if (existing.size !== (accounts.students || []).length) throw new Error("기존 계정 목록에 중복 학번이 있어 변경하지 않았습니다.");
      const seen = new Set();
      let added = 0, updated = 0, resets = 0, skipped = 0;
      const issued = []; // 이번에 자동으로 만든 초기 비밀번호(관리자에게 파일로 전달)
      for (let i = hi + 1; i < rows.length; i++) {
        const row = rows[i]; if (!row) continue;
        const sid = String(row[idx["학번"]] ?? "").trim();
        const name = String(row[idx["이름"]] ?? "").trim();
        if (!sid || !name) {
          if (row.some(cell => String(cell ?? "").trim())) skipped++;
          continue;
        }
        if (seen.has(sid)) throw new Error(`${i + 1}행의 학번이 앞 행과 중복됩니다. 한 줄로 합쳐 주세요.`);
        seen.add(sid);
        const previous = existing.get(sid) || {};
        const studentGrade = Number(sid[0]);
        const entry = WORK_YEAR - studentGrade + 1;
        if (!/^[123]\d{4}$/.test(sid) || (row[idx["학년"]] && Number(row[idx["학년"]]) !== studentGrade)
          || (row[idx["입학연도"]] && Number(row[idx["입학연도"]]) !== entry)
          || (existing.has(sid) && !currentStudentAccount(previous))) {
          throw new Error(`${i + 1}행의 학번·학년·입학연도가 ${WORK_YEAR}학년도와 맞지 않습니다. 학생 정보를 확인해 주세요.`);
        }
        let pw = String(row[pwCol] ?? "").trim();
        if (pw && existing.has(sid)) resets++;
        if (!pw && previous.pw) pw = previous.pw;
        if (!pw) { pw = randomInitialPassword(); issued.push([sid, String(name).trim(), pw]); }
        const rosterInfo = roster?.[sid] || {};
        const inferred = inferredPlacement(sid);
        const rec = {
          ...previous,
          id: sid,
          pw,
          name: String(name).trim(),
          grade: studentGrade,
          entryYear: entry,
          class: positiveInt(row[idx["반"]]) ?? positiveInt(rosterInfo.class) ?? positiveInt(previous.class) ?? inferred.class,
          number: positiveInt(row[idx["번호"]]) ?? positiveInt(rosterInfo.number) ?? positiveInt(previous.number) ?? inferred.number,
        };
        if (existing.has(sid)) updated++; else added++;
        existing.set(sid, rec);
      }
      if (review) {
        if (!added && !updated) throw new Error("학번과 이름이 있는 학생이 없습니다.");
        if (!await review({ fileName: file.name, added, updated, resets, skipped, issued: issued.length })) return;
      }
      const ok = await persistAccounts({ ...accounts, students: Array.from(existing.values()) }, { base: accounts });
      if (ok) showToast(`학생 계정 ${added}명 추가, ${updated}명 갱신했습니다.${issued.length ? ` 초기 비밀번호 ${issued.length}명 목록을 내려받아요.` : ""}`, "success");
      if (ok && issued.length) {
        const XLSX = await loadXLSX();
        const book = XLSX.utils.book_new();
        const sheet = XLSX.utils.aoa_to_sheet([["학번", "이름", "초기 비밀번호"], ...issued]);
        sheet["!cols"] = [{ wch: 10 }, { wch: 12 }, { wch: 14 }];
        XLSX.utils.book_append_sheet(book, sheet, "초기 비밀번호");
        XLSX.writeFile(book, `${WORK_YEAR}학년도_학생_초기비밀번호_${new Date().toISOString().slice(0, 10)}.xlsx`);
      }
    } catch (e) {
      showToast(`파일 오류: ${e.message}`, "error");
    } finally {
      setBusy(false);
    }
  };

  const resetPw = async (sid) => {
    const matched = active.find(student => String(student.id) === String(sid));
    if (!matched) { showToast("현재 학년도 학생 계정을 확인하세요.", "error"); return; }
    const code = randomInitialPassword();
    const updated = accounts.students.map(student => student === matched ? { ...student, pw: code } : student);
    const ok = await persistAccounts({ ...accounts, students: updated }, { base: accounts });
    if (ok) showToast(`새 비밀번호: ${code} — 학생에게 직접 전달해 주세요.`, "success", { label: "복사", onClick: () => navigator.clipboard?.writeText(code) });
  };

  const savePlacement = async (student, classValue, numberValue) => {
    const classNumber = positiveInt(classValue);
    const studentNumber = positiveInt(numberValue);
    if (!classNumber || !studentNumber) {
      showToast("반과 번호를 1 이상의 숫자로 입력해주세요.", "error");
      return false;
    }
    if (!db || !persist || !scopeKey) {
      showToast("현재 학기 명단 저장 기능을 불러오지 못했습니다.", "error");
      return false;
    }
    if (!active.includes(student)) {
      showToast("현재 학년도 학생 계정을 확인하세요.", "error");
      return false;
    }
    const previous = db.roster?.[scopeKey]?.[student.id];
    const rosterOk = await persist({ roster: all =>
      placeStudent(all, scopeKey, student, previous, classNumber, studentNumber) });
    if (!rosterOk) return false;

    const nextStudents = accounts.students.map(item => item === student
      ? { ...item, class: classNumber, number: studentNumber }
      : item);
    const accountOk = await persistAccounts({ ...accounts, students: nextStudents }, { base: accounts });
    if (!accountOk) {
      showToast("명단은 저장됐지만 학생 계정 정보 저장에 실패했습니다. 다시 저장해주세요.", "error");
      return false;
    }
    showToast(`${student.id} ${student.name} 학생을 ${classNumber}반 ${studentNumber}번으로 저장했습니다.`, "success");
    return true;
  };

  if (isNewUi()) return <StudentAccountDesk
    key={scopeKey} scopeKey={scopeKey} students={active} guard={staffGuard} roster={roster} busy={busy}
    onSave={savePlacement} onReset={resetPw} onTemplate={downloadStudentAccountTemplate}
    onUpload={handleExcel} showToast={showToast}
  />;

  const students = active.slice().sort((a, b) => {
    const aClass = positiveInt(roster?.[a.id]?.class) ?? positiveInt(a.class) ?? 999;
    const bClass = positiveInt(roster?.[b.id]?.class) ?? positiveInt(b.class) ?? 999;
    const aNumber = positiveInt(roster?.[a.id]?.number) ?? positiveInt(a.number) ?? 999;
    const bNumber = positiveInt(roster?.[b.id]?.number) ?? positiveInt(b.number) ?? 999;
    return (aClass - bClass) || (aNumber - bNumber) || String(a.id).localeCompare(String(b.id));
  });

  return (
    <div>
      <div style={{ ...card, display: "flex", flexDirection: "column", alignItems: "center", border: `1.5px dashed #e6e1d3` }}>
        <FileSpreadsheet size={22} color="#8a8578" />
        <div style={{ fontWeight: 700, marginTop: 8 }}>학생 계정 엑셀 일괄 발급</div>
        <div style={{ fontSize: 12, color: "#8a8578", margin: "6px 0 12px", textAlign: "center" }}>필수 열은 학번·이름·초기비밀번호이며, 학년·반·번호·입학연도도 함께 입력할 수 있습니다.</div>
        <input ref={fileRef} type="file" accept=".xlsx,.xls" style={{ display: "none" }} onChange={e => e.target.files[0] && handleExcel(e.target.files[0])} />
        <div style={{display:"flex",gap:8,flexWrap:"wrap",justifyContent:"center"}}><button type="button" style={btn.secondary} onClick={downloadStudentAccountTemplate} disabled={busy}><Download size={14}/>양식 다운로드</button><button style={btn.primary} onClick={() => fileRef.current.click()} disabled={busy}>{busy ? <Loader2 size={14} className="spin" /> : <Upload size={14} />} 엑셀 업로드</button></div>
      </div>
      <div style={card}>
        <div style={{ fontWeight: 700, marginBottom: 5 }}>등록된 학생 계정 ({students.length}명)</div>
        <div style={{ fontSize: 11.5, color: "#8a8578", marginBottom: 10 }}>
          반·번호가 비어 있거나 잘못 들어온 학생은 아래에서 직접 수정할 수 있습니다. 현재 선택한 학년·학기의 명단과 학생 계정에 함께 반영됩니다.
        </div>
        {!students.length ? <div style={{ fontSize: 12.5, color: "#a39d8c" }}>등록된 계정이 없습니다.</div> : (
          <div style={{ maxHeight: 520, overflowY: "auto" }}>
            <table className="kd-work-table" style={table.base}>
              <thead><tr><th style={table.th}>학번</th><th style={table.th}>이름</th><th style={{ ...table.th, width: 82 }}>반</th><th style={{ ...table.th, width: 82 }}>번호</th><th style={{ ...table.th, width: 190 }}>관리</th></tr></thead>
              <tbody>
                {students.map(student => (
                  <StudentPlacementRow
                    key={student.id}
                    student={student}
                    rosterInfo={roster?.[student.id]}
                    onSave={savePlacement}
                    onResetPw={resetPw}
                  />
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

function StudentPlacementRow({ student, rosterInfo, onSave, onResetPw }) {
  const cleanPlacementValue = value => {
    const number = Number(value);
    return Number.isInteger(number) && number > 0 ? String(number) : "";
  };
  const sourceClass = cleanPlacementValue(rosterInfo?.class ?? student.class) || cleanPlacementValue(String(student.id || "").slice(1, 3));
  const sourceNumber = cleanPlacementValue(rosterInfo?.number ?? student.number) || cleanPlacementValue(String(student.id || "").slice(3, 5));
  const [classValue, setClassValue] = useState(sourceClass);
  const [numberValue, setNumberValue] = useState(sourceNumber);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setClassValue(cleanPlacementValue(rosterInfo?.class ?? student.class) || cleanPlacementValue(String(student.id || "").slice(1, 3)));
    setNumberValue(cleanPlacementValue(rosterInfo?.number ?? student.number) || cleanPlacementValue(String(student.id || "").slice(3, 5)));
  }, [student.class, student.number, rosterInfo?.class, rosterInfo?.number]);

  const save = async () => {
    setSaving(true);
    await onSave(student, classValue, numberValue);
    setSaving(false);
  };

  const invalid = !Number.isInteger(Number(classValue)) || Number(classValue) <= 0 || !Number.isInteger(Number(numberValue)) || Number(numberValue) <= 0;

  return (
    <tr style={invalid ? { background: "#fff8ec" } : undefined}>
      <td style={table.td}>{student.id}</td>
      <td style={table.td}>{student.name}</td>
      <td style={table.td}>
        <input value={classValue} onChange={event => setClassValue(event.target.value.replace(/[^\d]/g, ""))} inputMode="numeric" aria-label={`${student.name} 반`} style={{ ...pdfAdmin.input, width: 56, textAlign: "center", padding: "6px 5px" }} placeholder="반" />
      </td>
      <td style={table.td}>
        <input value={numberValue} onChange={event => setNumberValue(event.target.value.replace(/[^\d]/g, ""))} inputMode="numeric" aria-label={`${student.name} 번호`} style={{ ...pdfAdmin.input, width: 56, textAlign: "center", padding: "6px 5px" }} placeholder="번호" />
      </td>
      <td style={table.td}>
        <div style={{ display: "flex", justifyContent: "center", gap: 5, flexWrap: "wrap" }}>
          <button style={btn.smallPrimary} onClick={save} disabled={saving}>{saving ? <Loader2 size={12} className="spin" /> : <Save size={12} />} 반·번호 저장</button>
          <button style={btn.link} onClick={() => onResetPw(student.id)}>비밀번호 초기화</button>
        </div>
      </td>
    </tr>
  );
}

/* ============================================================
   관리자: 원본 성적 데이터 업로드 (학기별 성적표 / 모의고사 / 대입전형표)
   ============================================================ */
export function AdminGradesUpload({ gdb, persistGrades, showToast, roster = {}, currentGrade = "2", currentSemester, initialTab = "bulk" }) {
  const scope = `${currentGrade}-${currentSemester === "sem1" ? 1 : 2}`;
  const [subtab, setSubtab] = useState(initialTab);
  const admissionTabs = [["admission","전형표"],["minimumCatalog","수능최저 자료 연결"],["admissionPdf","모집요강·반영표"],["admissionCases","대입 사례"]];
  const inAdmissions = admissionTabs.some(([key]) => key === subtab);
  const tab = ([key,label]) => <button data-kdn-bare key={key} type="button" aria-pressed={subtab === key || (key === "admission" && label === "대입 자료" && inAdmissions)} onClick={() => setSubtab(key)}>{label}</button>;
  return (
    <div className="kd-upload-work">
      <nav aria-label="성적 자료 종류">
        {[["bulk","일괄 업로드"],["semester","학기별 성적표"],["mock","모의고사"],["admission","대입 자료"],["cohorts","학년·입학연도"]].map(tab)}
      </nav>
      {inAdmissions && <nav aria-label="대입 자료 구분">{admissionTabs.map(tab)}</nav>}
      {subtab === "bulk" && <BulkUpload gdb={gdb} persistGrades={persistGrades} showToast={showToast} currentGrade={currentGrade}
        links={admissionTabs.map(tab)} />}
      {subtab === "semester" && <SemesterUpload key={scope} scope={scope} gdb={gdb} persistGrades={persistGrades} showToast={showToast} />}
      {subtab === "mock" && <MockUpload gdb={gdb} persistGrades={persistGrades} showToast={showToast} />}
      {subtab === "admission" && <AdmissionUpload gdb={gdb} persistGrades={persistGrades} showToast={showToast} currentGrade={currentGrade} />}
      {subtab === "minimumCatalog" && <MinimumCatalogAdmin gdb={gdb} persistGrades={persistGrades} showToast={showToast} />}
      {subtab === "admissionPdf" && <AdmissionPdfManager gdb={gdb} persistGrades={persistGrades} showToast={showToast} currentGrade={currentGrade} />}
      {subtab === "admissionCases" && <React.Suspense fallback={<AdmissionCasesLoading />}><AdmissionCaseAdmin gdb={gdb} persistGrades={persistGrades} showToast={showToast} roster={roster} currentGrade={currentGrade} /></React.Suspense>}
      {subtab === "cohorts" && <CohortManager gdb={gdb} persistGrades={persistGrades} showToast={showToast} />}
    </div>
  );
}


function CohortManager({ gdb, persistGrades, showToast }) {
  const initial = normalizeCohortSettings(gdb.cohortSettings);
  const [rows, setRows] = useState(initial.cohorts);
  const update = (index, field, value) => setRows(current => current.map((row, i) => i === index ? { ...row, [field]: value } : row));
  const add = () => setRows(current => [...current, { entryYear: Math.min(WORK_YEAR - 2, ...current.map(row => row.entryYear || WORK_YEAR)) - 1, currentGrade: null, status: "졸업" }]);
  const save = async () => {
    const issue = cohortSettingsIssue(rows, WORK_YEAR);
    if (issue) { showToast(issue, "error"); return; }
    const value = normalizeCohortSettings({ academicYear: WORK_YEAR, cohorts: rows });
    const ok = await persistGrades({ cohortSettings: value });
    if (ok) showToast("입학연도별 학년 설정을 저장했습니다.", "success");
  };
  return (
    <div style={card}>
      <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 20, paddingBottom: 16, borderBottom: "1px solid #e6e1d3" }}>
        <span style={{ width: 38, height: 38, borderRadius: 12, display: "grid", placeItems: "center", background: "#eaf2e8" }}><GraduationCap size={20} color="#3d5c3a" /></span><div><div style={{ fontWeight: 950, fontSize: 16 }}>입학연도별 학생 데이터 관리</div><div style={{ fontSize: 11.5, color: "#8a8578", marginTop: 5 }}>성적과 모의고사는 입학연도별로 분리 저장되어 신입생·진급·졸업 후에도 이전 자료가 유지됩니다.</div></div>
      </div>
      <p style={{ fontSize: 14, marginBottom: 16 }}><strong>{WORK_YEAR}학년도</strong> · 새 학년도는 3월 1일부터 별도로 열립니다. 이 화면에서 다음 학년도로 변경할 수 없습니다.</p>
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        {rows.map((row, index) => (
          <div key={index} style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr 44px", gap: 12, padding: 14, border: "1px solid #e6e1d3", borderRadius: 11, background: "#fbfaf6", alignItems: "end" }}>
            <label style={{ display: "grid", gap: 7, fontSize: 10.5, fontWeight: 850, color: "#746d61" }}>입학연도<input type="number" value={row.entryYear || ""} onChange={e => update(index, "entryYear", Number(e.target.value))} style={btn.input} /></label>
            <label style={{ display: "grid", gap: 7, fontSize: 10.5, fontWeight: 850, color: "#746d61" }}>현재 학년<select value={row.currentGrade || ""} onChange={e => update(index, "currentGrade", e.target.value ? Number(e.target.value) : null)} style={btn.input}><option value="">졸업/기타</option><option value="1">1학년</option><option value="2">2학년</option><option value="3">3학년</option></select></label>
            <label style={{ display: "grid", gap: 7, fontSize: 10.5, fontWeight: 850, color: "#746d61" }}>상태<select value={row.status || "재학"} onChange={e => update(index, "status", e.target.value)} style={btn.input}><option>재학</option><option>졸업</option><option>휴학/기타</option></select></label>
            <button type="button" style={btn.link} onClick={() => setRows(current => current.filter((_, i) => i !== index))}>삭제</button>
          </div>
        ))}
      </div>
      <div style={{ display: "flex", gap: 8, marginTop: 12, flexWrap: "wrap" }}><button style={btn.secondary} onClick={add}>+ 입학연도 추가</button><button style={btn.primary} onClick={save}><Save size={14} /> 저장</button></div>
    </div>
  );
}

// 시트 이름을 보고 자동으로 종류를 판별해서 워크북 하나로 성적/모의고사/대입전형을 한번에 반영.
function classifySheetName(name) {
  const trimmed = name.trim();
  let m = trimmed.match(/^([123])\s*-\s*([12])\s*성적$/);
  if (m) return { type: "semester", key: `${m[1]}-${m[2]}` };
  m = trimmed.match(/^([123])\s*학년\s*(\d{1,2})\s*월\s*(모의고사|학력평가|모평)?$/);
  if (m) return { type: "mock", key: `${m[1]}-${m[2]}` };
  // "3월 모의고사"처럼 학년이 없는 이름: 학년은 시트 안의 학번·학년 열로 정합니다.
  m = trimmed.match(/^(\d{1,2})\s*월\s*(모의고사|학력평가|모평)$/);
  if (m) return { type: "mock", month: m[1], key: null };
  if (trimmed.includes("대입") && trimmed.includes("전형")) return { type: "admission" };
  return null;
}

// 개별 업로드도 통합 파일에서 해당 종류의 시트만 찾는다. 여러 학기/회차를 임의로 합치지 않는다.
function selectGradeSheet(wb, type, selected) {
  const matches = wb.SheetNames.filter(name => classifySheetName(name)?.type === type);
  if (matches.length <= 1) return matches[0] || wb.SheetNames[0];
  const match = matches.find(name => classifySheetName(name).key === selected);
  if (!match) throw new Error("파일에 여러 학기 또는 회차가 있습니다. 대상 기간을 먼저 고르거나 전체 업로드를 사용해 주세요.");
  return match;
}

function semesterSummary(students) {
  let rows = 0;
  const subjects = new Set();
  for (const student of Object.values(students)) {
    rows += student.subjects.length;
    student.subjects.forEach(item => subjects.add(item.subject));
  }
  return `${subjects.size}과목 · 성적 ${rows}건`;
}

function mockImportSummary(students) {
  const entries = Object.values(students);
  const grades = MOCK_SUBJECTS.filter(subject => entries.some(row => row[subject] != null));
  const scores = MOCK_SUBJECTS.filter(subject => entries.some(row => row._scores?.[subject] != null));
  const missing = scores.filter(subject => entries.some(row => row._scores?.[subject] != null && row[subject] == null));
  return [
    grades.length ? `입력 등급 유지 · ${grades.join(", ")}` : "입력 등급 없음",
    scores.length && `원점수 ${scores.length}과목`,
    missing.length && `일부 등급 미입력 · ${missing.join(", ")} (추정하지 않음)`,
  ].filter(Boolean).join(" / ");
}

function normalizeHeader(v) {
  return String(v ?? "")
    .normalize("NFKC")
    .replace(/[\s()[\]{}·ㆍ/_\-–—]+/g, "")
    .trim();
}
function normalizeAdmissionLookupKey(value) {
  return String(value ?? "")
    .toLowerCase()
    .replace(/20\d{2}학년도?/g, "")
    .replace(/학생부교과/g, "교과")
    .replace(/전형$/g, "")
    .replace(/[\s·ㆍ_\-–—()[\]{}]/g, "")
    .trim();
}

function parseReflectionLookup(rows) {
  if (!Array.isArray(rows)) return new Map();
  const ratioHeaders = [
    "반영비율", "교과반영비율", "학생부교과반영비율", "교과반영방법",
    "교과성적반영방법", "전형요소반영비율", "학생부반영비율", "학생부반영방법",
  ];
  const trackHeaders = ["전형", "전형명", "전형유형", "전형구분"];
  const headerRowIdx = rows.findIndex(row => {
    const headers = (row || []).map(normalizeHeader);
    return headers.some(header => trackHeaders.includes(header))
      && headers.some(header => ratioHeaders.includes(header) || (header.includes("반영비율") && !header.includes("수능")));
  });
  if (headerRowIdx < 0) return new Map();

  const header = rows[headerRowIdx] || [];
  const trackIndex = header.findIndex(value => trackHeaders.includes(normalizeHeader(value)));
  let ratioIndex = header.findIndex(value => ratioHeaders.includes(normalizeHeader(value)));
  if (ratioIndex < 0) {
    ratioIndex = header.findIndex(value => {
      const key = normalizeHeader(value);
      return key.includes("반영비율") && !key.includes("수능") && !key.includes("최저");
    });
  }
  if (trackIndex < 0 || ratioIndex < 0) return new Map();

  const map = new Map();
  const ordered = [];
  for (let i = headerRowIdx + 1; i < rows.length; i++) {
    const row = rows[i] || [];
    const track = String(row[trackIndex] ?? "").trim();
    const ratio = normalizeReflectionText(row[ratioIndex]);
    const key = normalizeAdmissionLookupKey(track);
    if (!key || !ratio) continue;
    map.set(key, ratio);
    ordered.push({ key, track, ratio });
  }
  map.ordered = ordered;
  return map;
}

function findReflectionInLookup(row, lookup) {
  if (!(lookup instanceof Map) || lookup.size === 0) return "";
  const candidates = [row?.track, row?.department, row?.note]
    .map(value => normalizeAdmissionLookupKey(value))
    .filter(Boolean);

  for (const candidate of candidates) {
    if (lookup.has(candidate)) return lookup.get(candidate);
  }

  // 예전에는 행 하나를 찾을 때마다 전체 lookup을 다시 배열화·정렬했습니다.
  // 대입 전형 행이 많을수록 같은 정렬을 반복하게 되어 업로드 분석이 크게 느려졌습니다.
  const entries = Array.isArray(lookup.sortedEntries)
    ? lookup.sortedEntries
    : Array.from(lookup.entries()).sort((a, b) => b[0].length - a[0].length);
  for (const candidate of candidates) {
    for (const [key, ratio] of entries) {
      if (key.length >= 3 && (candidate.includes(key) || key.includes(candidate))) return ratio;
    }
  }
  return "";
}


const CURRICULUM_METHOD_HEADER_ALIASES = {
  commonSubjectMethod: ["공통과목반영여부", "공통과목반영방법", "공통과목평가방법", "공통과목반영기준", "공통과목"],
  generalElectiveMethod: ["일반선택반영여부", "일반선택반영방법", "일반선택평가방법", "일반선택반영기준", "일반선택"],
  careerElectiveMethod: ["진로선택반영여부", "진로선택반영방법", "진로선택평가방법", "진로선택반영기준", "진로선택"],
  convergenceElectiveMethod: ["융합선택반영여부", "융합선택반영방법", "융합선택평가방법", "융합선택반영기준", "융합선택"],
};

function curriculumLookupKey(university, track = "", department = "", admissionField = "") {
  return [
    universityKey(university),
    normalizeAdmissionLookupKey(track),
    normalizeAdmissionLookupKey(department),
    normalizeAdmissionLookupKey(admissionField),
  ].join("|");
}

function parseCurriculumMethodLookup(rows) {
  if (!Array.isArray(rows)) return { map: new Map(), ordered: [] };
  const headerRowIdx = rows.findIndex(row => {
    const headers = (row || []).map(normalizeHeader);
    return Object.values(CURRICULUM_METHOD_HEADER_ALIASES)
      .some(aliases => aliases.some(alias => headers.includes(alias)));
  });
  if (headerRowIdx < 0) return { map: new Map(), ordered: [] };

  const header = rows[headerRowIdx] || [];
  const findIndex = aliases => header.findIndex(value => aliases.includes(normalizeHeader(value)));
  const indexes = Object.fromEntries(
    Object.entries(CURRICULUM_METHOD_HEADER_ALIASES)
      .map(([field, aliases]) => [field, findIndex(aliases)])
  );
  if (!Object.values(indexes).some(index => index >= 0)) return { map: new Map(), ordered: [] };

  const universityIndex = findIndex(["대학교", "대학명", "대학"]);
  const trackIndex = findIndex(["전형명", "전형", "전형유형", "전형구분"]);
  const combinedFieldDepartmentIndex = findIndex(["계열학과", "지원계열학과", "모집계열학과"]);
  const explicitDepartmentIndex = combinedFieldDepartmentIndex >= 0 ? combinedFieldDepartmentIndex : findIndex(["모집단위", "학과", "학부"]);
  const genericSeriesIndex = findIndex(["계열"]);
  const namedAdmissionFieldIndex = findIndex(["계열구분", "지원계열", "모집계열", "대학계열", "계열유형", "인문자연구분", "인문자연간호구분"]);
  const admissionFieldIndex = namedAdmissionFieldIndex >= 0
    ? namedAdmissionFieldIndex
    : (combinedFieldDepartmentIndex >= 0 ? combinedFieldDepartmentIndex : (explicitDepartmentIndex >= 0 ? genericSeriesIndex : -1));
  const departmentIndex = explicitDepartmentIndex >= 0 ? explicitDepartmentIndex : genericSeriesIndex;
  const map = new Map();
  const ordered = [];
  let carriedUniversity = "";
  let carriedTrack = "";
  let carriedDepartment = "";
  let carriedAdmissionField = "";

  for (let rowIndex = headerRowIdx + 1; rowIndex < rows.length; rowIndex++) {
    const row = rows[rowIndex] || [];
    if (universityIndex >= 0 && String(row[universityIndex] ?? "").trim()) carriedUniversity = String(row[universityIndex]).trim();
    if (trackIndex >= 0 && String(row[trackIndex] ?? "").trim()) carriedTrack = String(row[trackIndex]).trim();
    if (departmentIndex >= 0 && String(row[departmentIndex] ?? "").trim()) carriedDepartment = String(row[departmentIndex]).trim();
    if (admissionFieldIndex >= 0 && String(row[admissionFieldIndex] ?? "").trim()) carriedAdmissionField = String(row[admissionFieldIndex]).trim();

    const methods = Object.fromEntries(
      Object.entries(indexes).map(([field, index]) => [
        field,
        index >= 0 ? String(row[index] ?? "").trim() : "",
      ])
    );
    if (!Object.values(methods).some(value => normalizeCurriculumMethod(value) !== "미입력")) continue;

    const entry = {
      university: carriedUniversity,
      track: carriedTrack,
      department: carriedDepartment,
      admissionField: carriedAdmissionField,
      methods,
    };
    ordered.push(entry);

    const keys = [
      curriculumLookupKey(entry.university, entry.track, entry.department, entry.admissionField),
      curriculumLookupKey(entry.university, entry.track, entry.department, ""),
      curriculumLookupKey(entry.university, entry.track, "", entry.admissionField),
      curriculumLookupKey(entry.university, entry.track, "", ""),
      curriculumLookupKey(entry.university, "", entry.department, entry.admissionField),
      curriculumLookupKey(entry.university, "", entry.department, ""),
      curriculumLookupKey(entry.university, "", "", entry.admissionField),
      curriculumLookupKey(entry.university, "", "", ""),
    ];
    keys.filter(key => key.replace(/\|/g, "")).forEach(key => {
      if (!map.has(key)) map.set(key, methods);
    });
  }

  return { map, ordered };
}

function findCurriculumMethodsInLookup(row, lookup) {
  if (!lookup?.map || !(lookup.map instanceof Map)) return null;
  const exactKeys = [
    curriculumLookupKey(row?.university, row?.track, row?.department, row?.admissionField),
    curriculumLookupKey(row?.university, row?.track, row?.department, ""),
    curriculumLookupKey(row?.university, row?.track, "", row?.admissionField),
    curriculumLookupKey(row?.university, row?.track, "", ""),
    curriculumLookupKey(row?.university, "", row?.department, row?.admissionField),
    curriculumLookupKey(row?.university, "", row?.department, ""),
    curriculumLookupKey(row?.university, "", "", row?.admissionField),
    curriculumLookupKey(row?.university, "", "", ""),
  ];
  for (const key of exactKeys) {
    if (lookup.map.has(key)) return lookup.map.get(key);
  }

  const university = universityKey(row?.university);
  const track = normalizeAdmissionLookupKey(row?.track);
  const department = normalizeAdmissionLookupKey(row?.department);
  const admissionField = normalizeAdmissionLookupKey(row?.admissionField);

  // 전체 전형 lookup을 매 행마다 전부 순회하지 않고 같은 대학 후보만 확인합니다.
  let candidateEntries = [];
  if (lookup.byUniversity instanceof Map) {
    candidateEntries = lookup.byUniversity.get(university) || [];
    if (!candidateEntries.length && university) {
      for (const [candidateUniversity, entries] of lookup.byUniversity.entries()) {
        if (candidateUniversity
          && (university.includes(candidateUniversity) || candidateUniversity.includes(university))) {
          candidateEntries.push(...entries);
        }
      }
    }
  } else {
    candidateEntries = Array.from(lookup.map.entries());
  }

  for (const [key, methods] of candidateEntries) {
    const [candidateUniversity, candidateTrack, candidateDepartment, candidateAdmissionField] = key.split("|");
    const universityMatches = university && candidateUniversity
      && (university.includes(candidateUniversity) || candidateUniversity.includes(university));
    if (!universityMatches) continue;
    const trackMatches = !track || !candidateTrack || track.includes(candidateTrack) || candidateTrack.includes(track);
    const departmentMatches = !department || !candidateDepartment || department.includes(candidateDepartment) || candidateDepartment.includes(department);
    const fieldMatches = !admissionField || !candidateAdmissionField || admissionField.includes(candidateAdmissionField) || candidateAdmissionField.includes(admissionField);
    if (trackMatches && departmentMatches && fieldMatches) return methods;
  }
  return null;
}

function mergeCurriculumMethods(row, methods) {
  if (!methods) return row;
  const patch = {};
  Object.keys(CURRICULUM_METHOD_HEADER_ALIASES).forEach(field => {
    if (normalizeCurriculumMethod(row?.[field]) === "미입력"
      && normalizeCurriculumMethod(methods?.[field]) !== "미입력") {
      patch[field] = methods[field];
    }
  });
  return Object.keys(patch).length ? { ...row, ...patch } : row;
}

function admissionSheetNamePriority(name) {
  const text = String(name || "").replace(/\s+/g, "");
  let score = 0;
  if (/대입|입시/.test(text)) score += 8;
  if (/전형/.test(text)) score += 6;
  if (/반영비율|반영방법|교과/.test(text)) score += 4;
  if (/선택|성취도|계획|요강/.test(text)) score += 2;
  return score;
}

function sheetPreviewRows(sheet, XLSX, maxRows = 36) {
  if (!sheet || !sheet["!ref"]) return [];
  try {
    const range = XLSX.utils.decode_range(sheet["!ref"]);
    range.e.r = Math.min(range.e.r, Math.max(0, maxRows - 1));
    range.e.c = Math.min(range.e.c, 120);
    return XLSX.utils.sheet_to_json(sheet, {
      header: 1,
      defval: null,
      raw: true,
      blankrows: false,
      range,
    });
  } catch {
    return [];
  }
}

function inspectAdmissionSheet(name, sheet, XLSX) {
  const previewRows = sheetPreviewRows(sheet, XLSX);
  const basePreview = parseAdmissionRows(previewRows);
  const reflectionPreview = parseReflectionLookup(previewRows);
  const curriculumPreview = parseCurriculumMethodLookup(previewRows);
  return {
    name,
    namePriority: admissionSheetNamePriority(name),
    hasBase: Boolean(basePreview?.length),
    basePreviewCount: basePreview?.length || 0,
    hasReflection: reflectionPreview.size > 0,
    hasCurriculum: curriculumPreview.map.size > 0 || curriculumPreview.ordered.length > 0,
  };
}

function parseAdmissionWorkbook(workbook, XLSX) {
  const names = workbook?.SheetNames || [];
  if (!names.length) return null;

  // 과거 코드는 모든 시트를 처음부터 끝까지 배열로 변환하고,
  // 각 시트에 대해 대입표·반영비율·선택과목 파서를 모두 실행했습니다.
  // 성적 원본처럼 시트가 많은 파일에서는 실제 대입 시트 1개를 찾기 위해
  // 수십만 셀을 불필요하게 읽는 것이 가장 큰 병목이었습니다.
  const likelyNames = names.filter(name => admissionSheetNamePriority(name) > 0);
  const firstPassNames = likelyNames.length ? likelyNames : names;
  const inspected = new Map();

  firstPassNames.forEach(name => {
    inspected.set(name, inspectAdmissionSheet(name, workbook.Sheets[name], XLSX));
  });

  let baseCandidates = Array.from(inspected.values()).filter(item => item.hasBase);

  // 이름만으로 후보를 찾지 못한 경우에만 나머지 시트의 앞부분을 확인합니다.
  if (!baseCandidates.length && firstPassNames.length < names.length) {
    names.filter(name => !inspected.has(name)).forEach(name => {
      inspected.set(name, inspectAdmissionSheet(name, workbook.Sheets[name], XLSX));
    });
    baseCandidates = Array.from(inspected.values()).filter(item => item.hasBase);
  }
  if (!baseCandidates.length) return null;

  const fullRowsCache = new Map();
  const fullRows = name => {
    if (!fullRowsCache.has(name)) {
      fullRowsCache.set(name, XLSX.utils.sheet_to_json(workbook.Sheets[name], {
        header: 1,
        defval: null,
        raw: true,
        blankrows: false,
      }));
    }
    return fullRowsCache.get(name);
  };

  const parsedCandidates = baseCandidates
    .map(item => ({ ...item, parsed: parseAdmissionRows(fullRows(item.name)) }))
    .filter(item => item.parsed?.length)
    .sort((a, b) => (
      b.parsed.length - a.parsed.length
      || b.namePriority - a.namePriority
      || b.basePreviewCount - a.basePreviewCount
    ));
  if (!parsedCandidates.length) return null;

  const baseItem = parsedCandidates[0];
  const base = baseItem.parsed;
  const reflectionLookup = new Map();
  let orderedReflectionLookup = [];
  const curriculumLookup = { map: new Map(), ordered: [], byUniversity: new Map() };

  // 실제 lookup 후보와 본문 시트만 전체 변환합니다.
  const lookupNames = Array.from(new Set([
    baseItem.name,
    ...Array.from(inspected.values())
      .filter(item => item.hasReflection || item.hasCurriculum || /반영|교과|선택|전형/.test(String(item.name || "")))
      .map(item => item.name),
  ]));

  lookupNames.forEach(name => {
    const rows = fullRows(name);
    const sheetReflectionLookup = parseReflectionLookup(rows);
    sheetReflectionLookup.forEach((ratio, key) => reflectionLookup.set(key, ratio));
    if ((sheetReflectionLookup.ordered || []).length > orderedReflectionLookup.length) {
      orderedReflectionLookup = sheetReflectionLookup.ordered || [];
    }

    const sheetCurriculumLookup = parseCurriculumMethodLookup(rows);
    sheetCurriculumLookup.map.forEach((methods, key) => {
      if (!curriculumLookup.map.has(key)) curriculumLookup.map.set(key, methods);
    });
    if (sheetCurriculumLookup.ordered.length > curriculumLookup.ordered.length) {
      curriculumLookup.ordered = sheetCurriculumLookup.ordered;
    }
  });

  reflectionLookup.sortedEntries = Array.from(reflectionLookup.entries())
    .sort((a, b) => b[0].length - a[0].length);

  curriculumLookup.map.forEach((methods, key) => {
    const university = key.split("|")[0];
    if (!curriculumLookup.byUniversity.has(university)) curriculumLookup.byUniversity.set(university, []);
    curriculumLookup.byUniversity.get(university).push([key, methods]);
  });

  const merged = base.map((baseRow, index) => {
    let row = baseRow;

    if (!admissionReflectionText(row)) {
      const mapped = findReflectionInLookup(row, reflectionLookup);
      if (mapped) row = { ...row, reflection: mapped };
      else if (orderedReflectionLookup.length === base.length && orderedReflectionLookup[index]?.ratio) {
        row = { ...row, reflection: orderedReflectionLookup[index].ratio };
      }
    }

    let methods = findCurriculumMethodsInLookup(row, curriculumLookup);
    if (!methods && curriculumLookup.ordered.length === base.length) {
      methods = curriculumLookup.ordered[index]?.methods || null;
    }
    row = mergeCurriculumMethods(row, methods);
    return row;
  });

  // 진단 UI에서 어떤 시트만 실제로 읽었는지 확인할 수 있도록 비열거 메타데이터를 붙입니다.
  Object.defineProperty(merged, "_parseMeta", {
    value: {
      totalSheets: names.length,
      inspectedSheets: inspected.size,
      fullyReadSheets: fullRowsCache.size,
      baseSheet: baseItem.name,
      lookupSheets: lookupNames,
    },
    enumerable: false,
  });
  return merged;
}

function parseAdmissionRows(rows) {
  const headerRowIdx = rows.findIndex(row => row && row.some(cell => ["대학교", "대학명"].includes(normalizeHeader(cell))));
  if (headerRowIdx === -1) return null;
  const header = rows[headerRowIdx];
  const idx = {};
  header.forEach((value, index) => { if (value != null && value !== "") idx[normalizeHeader(value)] = index; });
  const firstIndex = names => {
    for (const name of names) if (idx[name] != null) return idx[name];
    return null;
  };

  const universityIndex = firstIndex(["대학교", "대학명"]);
  const countIndex = firstIndex(["수능최저반영과목수", "반영교과수", "반영과목수", "수능최저반영교과수"]);
  const sumIndex = firstIndex(["수능최저합", "최저합기준", "최저합", "수능최저등급합"]);
  const combinedIndex = firstIndex(["수능최저"]);
  const combined = countIndex == null && sumIndex == null && combinedIndex != null
    && firstIndex(["반영과목", "수능최저반영과목"]) != null;
  if (universityIndex == null || (!combined && (countIndex == null || sumIndex == null))) return null;

  const combinedFieldDepartmentIndex = firstIndex(["계열학과", "지원계열학과", "모집계열학과"]);
  const explicitDepartmentIndex = combinedFieldDepartmentIndex ?? firstIndex(["모집단위", "학과", "학부"]);
  const genericSeriesIndex = idx["계열"] != null ? idx["계열"] : null;
  const admissionFieldIndex = firstIndex(["계열구분", "지원계열", "모집계열", "대학계열", "계열유형", "인문자연구분", "인문자연간호구분"])
    ?? combinedFieldDepartmentIndex
    ?? (explicitDepartmentIndex != null ? genericSeriesIndex : null);
  const departmentIndex = explicitDepartmentIndex ?? genericSeriesIndex;
  const trackIndex = firstIndex(["전형명", "전형", "전형유형"]);
  const requiredSubjectsIndex = firstIndex(["수능최저반영교과", "수능최저반영과목", "반영영역", "최저반영영역", "반영교과", "반영과목"]);
  let reflectionIndex = firstIndex([
    "교과반영비율", "학생부교과반영비율", "교과반영방법", "교과성적반영방법",
    "교과반영", "반영비율", "반영방법", "반영교과및비율", "교과반영과목",
    "교과비율", "학생부반영비율", "학생부교과비율", "교과출결반영비율",
    "교과출결비율", "전형요소반영비율", "학생부반영방법",
  ]);
  if (reflectionIndex == null) {
    reflectionIndex = header.findIndex(value => {
      const key = normalizeHeader(value);
      return (key.includes("반영비율") || key.includes("반영방법"))
        && !key.includes("수능") && !key.includes("최저") && !key.includes("교과목");
    });
    if (reflectionIndex < 0) reflectionIndex = null;
  }
  const reflectionComponentIndexes = [
    ["교과", firstIndex(["교과비율", "교과반영률", "교과점수비율"])],
    ["출결", firstIndex(["출결비율", "출결반영률"])],
    ["면접", firstIndex(["면접비율", "면접반영률"])],
    ["서류", firstIndex(["서류비율", "서류반영률"])],
    ["추천", firstIndex(["추천비율", "추천반영률"])],
    ["학생부", firstIndex(["학생부비율", "학생부반영률"])],
  ].filter(([, index]) => index != null);
  const commonSubjectMethodIndex = firstIndex([
    "공통과목반영여부", "공통과목반영방법", "공통과목평가방법", "공통과목반영기준",
  ]);
  const generalElectiveMethodIndex = firstIndex([
    "일반선택반영여부", "일반선택반영방법", "일반선택평가방법", "일반선택반영기준",
  ]);
  const careerElectiveMethodIndex = firstIndex([
    "진로선택반영여부", "진로선택반영방법", "진로선택평가방법", "진로선택반영기준",
  ]);
  const convergenceElectiveMethodIndex = firstIndex([
    "융합선택반영여부", "융합선택반영방법", "융합선택평가방법", "융합선택반영기준",
  ]);
  const noteIndex = firstIndex(["전형특이사항", "특이사항", "전형비고", "비고"]);
  const regionIndex = firstIndex(["지역", "지역구분", "소재지", "대학소재지"]);

  const admissionRows = [];
  for (let rowIndex = headerRowIdx + 1; rowIndex < rows.length; rowIndex++) {
    const row = rows[rowIndex];
    if (!row) continue;
    const university = row[universityIndex];
    if (!university) continue;
    admissionRows.push({
      university: String(university).trim(),
      admissionField: admissionFieldIndex == null ? "" : String(row[admissionFieldIndex] ?? "").trim(),
      department: departmentIndex == null ? "" : String(row[departmentIndex] ?? "").trim(),
      track: trackIndex == null ? "" : String(row[trackIndex] ?? "").trim(),
      requiredSubjects: requiredSubjectsIndex == null ? "" : String(row[requiredSubjectsIndex] ?? "").trim(),
      ...(combined ? parseCombinedMinimum(row[combinedIndex], rowIndex + 1)
        : { requiredSubjectCount: row[countIndex] ?? null, requiredSum: row[sumIndex] ?? null }),
      reflection: (() => {
        const direct = reflectionIndex == null ? "" : normalizeReflectionText(row[reflectionIndex]);
        if (direct) return direct;
        return reflectionComponentIndexes
          .map(([label, index]) => percentPart(label, row[index]))
          .filter(Boolean)
          .join(" + ");
      })(),
      commonSubjectMethod: commonSubjectMethodIndex == null ? "" : String(row[commonSubjectMethodIndex] ?? "").trim(),
      generalElectiveMethod: generalElectiveMethodIndex == null ? "" : String(row[generalElectiveMethodIndex] ?? "").trim(),
      careerElectiveMethod: careerElectiveMethodIndex == null ? "" : String(row[careerElectiveMethodIndex] ?? "").trim(),
      convergenceElectiveMethod: convergenceElectiveMethodIndex == null ? "" : String(row[convergenceElectiveMethodIndex] ?? "").trim(),
      note: noteIndex == null ? "" : String(row[noteIndex] ?? "").trim(),
      region: regionIndex == null ? "" : String(row[regionIndex] ?? "").trim(),
    });
  }
  return admissionRows;
}


import { assertReportOverlap, gradeImpact, gradeUploadPlan, studentFileError } from "./gradeReplacement.js";

function GradeFileWarning({error}) {
  return error && <div role="alert" className="no-print" style={{ marginBlock:10, fontSize:14, lineHeight:1.6 }}>
    <strong>학번 {error.studentId}</strong> · {error.message}
  </div>;
}

function GradeLossList({group}) {
  const [open,setOpen] = useState(false);
  return <details className="no-print" style={{marginTop:6}} onToggle={e=>setOpen(e.currentTarget.open)}>
    <summary style={{cursor:"pointer",fontWeight:600}}>{group.label} · 영향을 받는 학생 {group.rows.length}명</summary>
    {open && <div style={{maxHeight:240,overflow:"auto",marginTop:6}}>
      <table className="grade-change-detail" aria-label={group.label+" 교체 상세"} style={{width:"100%",textAlign:"center",borderSpacing:"8px 4px"}}>
        <thead><tr><th scope="col">학번</th><th scope="col">이름</th><th scope="col">교체 시 빠지는 자료</th></tr></thead>
        <tbody>{group.rows.map(({sid,name,reasons})=><tr key={sid}>
          <td style={{whiteSpace:"nowrap",fontVariantNumeric:"tabular-nums"}}>{sid}</td>
          <td>{name || "—"}</td><td>{reasons.join(" · ")}</td>
        </tr>)}</tbody>
      </table>
    </div>}
  </details>;
}

function GradeReplacementNotice({plan}) {
  if (!plan.warnings.length) return null;
  return <div style={{ borderLeft:"4px solid #d97706", padding:"8px 12px", marginBottom:12, lineHeight:1.6, fontSize:14 }}>
    <div role="alert">
      <strong>{plan.destructive ? "전체 교체 시 빠지는 성적을 확인하세요." : "파일의 학년도를 확인하세요."}</strong>
      {plan.warnings.map(text => <div key={text}>{text}</div>)}
    </div>
    {plan.previewLosses().map(group=><GradeLossList key={group.label} group={group} />)}
  </div>;
}

async function applyGradeUpload(plan, gdb, persistGrades, showToast, summary) {
  try {
    const patch = plan.approvedPatch(gdb, message => window.confirm(message), summary);
    return patch ? await persistGrades(patch) : false;
  } catch (error) {
    showToast(error.message, "error");
    return false;
  }
}

function checkGradeFile(file, rows, students, entryYear, key, unmarked) {
  const named = assertGradeYear(file.name, WORK_YEAR);
  const marked = assertGradeYear(rows.slice(0, 9).flat().join(" "), WORK_YEAR);
  assertGradeTarget({ students, entryYear, key, workYear: WORK_YEAR });
  if (!named && !marked) unmarked.add(cohortDataKey(entryYear,key));
}

function CohortSelector({ value, onChange, cohortSettings, disabled, label = `${WORK_YEAR}학년도 · 대상 입학연도` }) {
  const settings = normalizeCohortSettings(cohortSettings);
  const options = settings.cohorts.slice().sort((a, b) => b.entryYear - a.entryYear);
  return <label style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", alignItems: "center", gap: 8, fontSize: 13, fontWeight: 700, marginBlock: 8 }}>{label}<select disabled={disabled} value={value} onChange={e => onChange(Number(e.target.value))} style={{ ...btn.input, width: 170 }}>{options.map(row => <option key={row.entryYear} value={row.entryYear}>{row.entryYear}년 입학생 · {row.currentGrade ? `${row.currentGrade}학년` : row.status}</option>)}</select></label>;
}
function BulkUpload({ gdb, persistGrades, showToast, currentGrade = "2", links }) {
  const [entryYear, setEntryYear] = useState(entryYearForGrade(gdb.cohortSettings, Number(currentGrade) || 2));
  const fileRef = useRef(null);
  const [busy, setBusy] = useState(false);
  const [fileWarning, setFileWarning] = useState(null);
  const [preview, setPreview] = useState(null); // { plan, found, skipped }
  const [applying, setApplying] = useState(false);

  // 여러 파일을 한 번에(예: NEIS 반별 일람표 101·102·…) 받아 같은 미리보기에 모읍니다.
  const handleFile = async (fileOrList) => {
    const files = Array.from(fileOrList?.length != null ? fileOrList : [fileOrList]).filter(Boolean);
    if (!files.length) return;
    setBusy(true);
    setFileWarning(null);
    setPreview(null);
    try {
      const XLSX = await loadXLSX();
      const unmarked = new Set();
      const newSemesterData = {};
      const newMockData = {};
      let newAdmissionRows;
      const found = [];
      const skipped = [];
      // 학번 앞자리(현재 학년)로 입학연도를 정합니다. 선택한 입학연도와 다르면 자동으로 바꾸고 알려 줍니다.
      const cohortOf = (students, fallbackGrade = null) => {
        const counts = {};
        Object.keys(students || {}).forEach(sid => { const g = String(sid).charAt(0); if (/[1-3]/.test(g)) counts[g] = (counts[g] || 0) + 1; });
        const top = Object.entries(counts).sort((a, b) => b[1] - a[1])[0]?.[0] || (fallbackGrade ? String(fallbackGrade) : null);
        if (!top) return { year: entryYear, note: "" };
        const year = entryYearForGrade(gdb.cohortSettings, Number(top));
        return year && year !== entryYear ? { year, note: ` (학번이 ${top}학년이라 ${year}년 입학생으로 저장)` } : { year: entryYear, note: "" };
      };
      // 같은 학기를 'N-N 성적' 시트와 반별 일람표로 함께 올리면, 처리 순서와 상관없이 과목이 더 많은 일람표 값을 남깁니다.
      const reportStudentsByKey = {};
      // 여러 파일에서 같은 학기·회차가 나오면 앞 파일 학생을 유실하지 않도록 모은다.
      const uploads = new Map();
      const collect = (key, students) => {
        const previous = uploads.get(key) || {};
        const duplicate = Object.keys(students).find(sid => previous[sid]);
        if (duplicate != null) throw studentFileError(duplicate, "같은 학기 또는 회차에 학번이 중복되었습니다. 한 학생의 자료를 한 시트에 모아 주세요.");
        Object.assign(previous, students);
        uploads.set(key, previous);
        return previous;
      };
      for (const file of files) {
      const fileBuffer = await file.arrayBuffer();
      await yieldForUploadPaint();
      const wb = XLSX.read(fileBuffer, workbookReadOptions());
      const prefix = files.length > 1 ? `${file.name} · ` : "";

      wb.SheetNames.forEach(name => {
        const cls = classifySheetName(name);
        if (cls?.type === "admission" || name.trim() === "업로드 안내") return; // 전형표는 아래에서 별도 선별
        const rows = XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, defval: null });
        if (!cls) {
          // NEIS '전과목 성적 일람표' 반별 파일: 같은 학기 다른 반과 합쳐 저장
          const report = parseNeisClassReport(rows);
          if (report && Object.keys(report.students).length) {
            if (!report.semester) throw new Error("일람표의 학기를 확인할 수 없습니다. 학기별 성적표 업로드에서 학기를 선택해 주세요.");
            const semKey = `${report.grade}-${report.semester}`;
            const { year, note } = cohortOf(report.students, report.grade);
            checkGradeFile(file, rows, report.students, year, semKey, unmarked);
            const key = cohortDataKey(year, semKey);
            reportStudentsByKey[key] = collect("report:" + key,report.students);
            const existing = newSemesterData[key] || cohortRecord(gdb.semesterData, year, semKey);
            newSemesterData[key] = { students: { ...(existing?.students || {}), ...report.students }, entryYear: year, updatedAt: new Date().toISOString() };
            const loads = neisCourseLoads(report.students).map(g => `${g.students}명 · 1인당 ${g.count}과목 ${g.credits}학점`);
            found.push(`${prefix}${year}년 입학생 · ${SEMESTER_LABELS[semKey] || semKey} 성적 · ${report.grade}학년 ${report.classNo}반 일람표 — ${loads.join(" / ")}${note}`);
          } else skipped.push(`${prefix}${name}`);
          return;
        }
        if (cls.type === "semester") {
          const students = parseSemesterSheet(rows);
          const count = Object.keys(students).length;
          if (count) {
            const { year, note } = cohortOf(students, cls.key.charAt(0));
            checkGradeFile(file, rows, students, year, cls.key, unmarked);
            const sheetKey = cohortDataKey(year, cls.key);
            newSemesterData[sheetKey] = { students: { ...collect("semester:" + sheetKey, students), ...(reportStudentsByKey[sheetKey] || {}) }, entryYear: year, updatedAt: new Date().toISOString() };
            found.push(`${prefix}${year}년 입학생 · ${SEMESTER_LABELS[cls.key] || cls.key} 성적 — ${count}명 · ${semesterSummary(students)}${note}`);
          } else skipped.push(`${prefix}${name} (학생 데이터 인식 실패)`);
        } else if (cls.type === "mock") {
          const students = parseMockSheet(rows);
          const count = Object.keys(students).length;
          const { year, note } = cohortOf(students, cls.key ? cls.key.charAt(0) : null);
          const sheetGrade = cls.key ? cls.key.split("-")[0] : (Object.keys(students)[0] || "").charAt(0);
          const key = cls.key || `${sheetGrade}-${cls.month}`;
          if (count && MOCK_MONTH_KEYS.includes(key)) {
            checkGradeFile(file, rows, students, year, key, unmarked);
            const sheetKey = cohortDataKey(year, key);
            newMockData[sheetKey] = { students: collect("mock:" + sheetKey, students), entryYear: year, updatedAt: new Date().toISOString() };
            found.push(`${prefix}${year}년 입학생 · ${MOCK_MONTH_LABELS[key] || key} 모의고사 — ${count}명${detectMockFormat(rows).format === "graded" ? " · " + mockImportSummary(students) : ""}${note}`);
          } else skipped.push(`${prefix}${name} (${count ? `${key} 모의고사는 지원하지 않는 회차` : "학생 데이터 인식 실패"})`);
        }
      });

      const workbookAdmissionRows = parseAdmissionWorkbook(wb, XLSX);
      if (workbookAdmissionRows && workbookAdmissionRows.length) {
        if (newAdmissionRows) throw new Error("여러 파일에서 대입 전형표를 찾았습니다. 전형표를 한 파일로 합쳐 주세요.");
        const targetGrade = gradeForEntryYear(gdb.cohortSettings, entryYear, currentGrade);
        const scopedRows = workbookAdmissionRows.map(row => ({ ...row, targetGrade, admissionYear: admissionYearForGrade(targetGrade) }));
        newAdmissionRows = [
          ...(gdb.admissionRows || []).filter(item => normalizeAdmissionTargetGrade(item?.targetGrade, 2) !== targetGrade),
          ...scopedRows,
        ];
        const curriculumCount = scopedRows.filter(row => (
          CURRICULUM_METHOD_FIELDS.some(([field]) => normalizeCurriculumMethod(row[field]) !== "미입력")
        )).length;
        found.push(`${targetGrade}학년 대입 전형표 — ${scopedRows.length}건 (반영비율 ${scopedRows.filter(row => admissionReflectionText(row)).length}건 · 내신반영 ${curriculumCount}건)`);
      }

      }
      if (!found.length) {
        showToast("이 파일에서 인식 가능한 시트를 찾지 못했습니다. 시트 이름이 원본과 같은지 확인해주세요.", "error");
        setBusy(false);
        return;
      }
      for (const [key,reports] of Object.entries(reportStudentsByKey)) {
        assertReportOverlap(uploads.get("semester:"+key),reports);
      }
      const plan = gradeUploadPlan(gdb,{unmarked, semesterData:newSemesterData, mockData:newMockData, admissionRows:newAdmissionRows});
      setPreview({ plan, found, skipped, fileCount: files.length });
      showToast(`${found.length}개 시트를 인식했습니다. 아래에서 확인 후 "반영하기"를 눌러주세요.`, "success");
    } catch (e) {
      if (e.studentId) setFileWarning(e);
      showToast(`파일 오류: ${e.message}`, "error");
    }
    setBusy(false);
  };

  const apply = async () => {
    setApplying(true);
    const ok = await applyGradeUpload(preview.plan, gdb, persistGrades, showToast);
    if (ok) { showToast(`저장했습니다. (${preview.found.length}개 시트 반영됨)`, "success"); setPreview(null); }
    setApplying(false);
  };

  return (
    <div>
      <div className="kd-import-layout">
        <section>
          <h3>성적 엑셀 일괄 업로드</h3>
          <CohortSelector disabled={busy || applying} value={entryYear} onChange={year => { setFileWarning(null); setPreview(null); setEntryYear(year); }} cohortSettings={gdb.cohortSettings} />
          <div className="kd-import-files">
            <FileSpreadsheet size={34} aria-hidden="true" />
            <b>원본 성적 엑셀 또는 나이스 반별 일람표</b>
            <small>XLSX · XLS　여러 파일 선택 가능</small>
            <input ref={fileRef} type="file" accept=".xlsx,.xls" multiple hidden onChange={e => { if (e.target.files?.length) handleFile(e.target.files); e.target.value = ""; }} />
            <button type="button" style={btn.primary} onClick={() => fileRef.current.click()} disabled={busy || applying}>{busy ? <Loader2 size={16} className="spin" /> : <Upload size={16} />} {busy ? "분석 중" : "엑셀 파일 선택"}</button>
          </div>
          <div className="kd-import-scope"><CircleAlert size={17} aria-hidden="true" />
            <span>인식된 <b>학기 성적·모의고사·대입 전형표</b>가 함께 반영됩니다. 미리보기에서 입학연도와 교체 범위를 확인하세요.</span>
          </div>
        </section>
        <aside>
          <section>
            <h3>파일 확인</h3>
            <p>학번으로 학년이 확인되면 입학연도가 자동으로 조정됩니다.</p>
            <details><summary>지원하는 시트명</summary>
              <p>학기 성적　1-1 성적 ~ 3-2 성적</p><p>모의고사　N학년 N월 · N월 모의고사</p><p>전형표　{admissionYearForGrade(gradeForEntryYear(gdb.cohortSettings, entryYear, currentGrade))} 대입 전형</p>
            </details>
            <details><summary>반별 파일 합치기 기준</summary>
              <p>나이스 전과목 성적 일람표(101, 102 등)를 함께 선택하면 같은 학기 자료를 합칩니다. 중복 학번은 미리 확인하세요.</p>
            </details>
          </section>
          <section><h3>대입 자료</h3>{links}</section>
        </aside>
      </div>
      <GradeFileWarning error={fileWarning}/>
      {preview && (
        <div style={card}>
          <div style={{ fontWeight: 700, marginBottom: 8, color: "#3d5c3a" }}>{preview.fileCount > 1 ? `파일 ${preview.fileCount}개 · ` : ""}인식된 시트 ({preview.found.length}개) — 아직 저장되지 않았습니다</div>
          <ul style={{ margin: "0 0 12px", paddingLeft: 18, fontSize: 12.5 }}>{preview.found.map((f, i) => <li key={i}>{f}</li>)}</ul>
          {preview.skipped.length > 0 && (
            <>
              <div style={{ fontWeight: 700, marginBottom: 8, color: "#a39d8c" }}>인식하지 못해 건너뜀 ({preview.skipped.length}개)</div>
              <ul style={{ margin: "0 0 14px", paddingLeft: 18, fontSize: 12.5, color: "#a39d8c" }}>{preview.skipped.map((f, i) => <li key={i}>{f}</li>)}</ul>
            </>
          )}
          <GradeReplacementNotice plan={preview.plan} />
          <div style={{ display: "flex", gap: 8 }}>
            <button style={btn.primary} onClick={apply} disabled={applying}>{applying ? <Loader2 size={14} className="spin" /> : <Save size={14} />} 반영하기</button>
            <button style={btn.secondary} onClick={() => setPreview(null)} disabled={applying}>취소</button>
          </div>
        </div>
      )}
    </div>
  );
}

function SemesterUpload({ scope, gdb, persistGrades, showToast }) {
  // 상단 학년·학기가 바뀌면 key도 바뀐다. 이전 범위의 파일 미리보기를 새 학기에 적용하지 않는다.
  const scopeYear = entryYearForGrade(gdb.cohortSettings, scope[0]);
  const [semKey, setSemKey] = useState(scope);
  const [entryYear, setEntryYear] = useState(scopeYear);
  const fileRef = useRef(null);
  const [busy, setBusy] = useState(false);
  const [fileWarning, setFileWarning] = useState(null);
  const [preview, setPreview] = useState(null); // { students, count, merge, classes, note }
  const [applying, setApplying] = useState(false);
  const target = `${entryYear}년 입학생 · ${SEMESTER_LABELS[semKey]}`;
  const differentScope = scope !== semKey || scopeYear !== entryYear;
  const adjusted = preview && preview.selected !== target;
  const warning = differentScope || adjusted ? [
    differentScope && `관리자 화면은 ${scopeYear}년 입학생 · ${SEMESTER_LABELS[scope]}입니다.`,
    adjusted && `파일 선택 당시 대상은 ${preview.selected}입니다.`,
    `반영 대상은 ${target}입니다.`,
  ].filter(Boolean).join(" ") : "";

  // 'N-N 성적' 시트 1개, 또는 NEIS 반별 일람표(101·102 …) 여러 개
  const handleFile = async (fileList) => {
    const files = Array.from(fileList || []);
    if (!files.length) return;
    setBusy(true);
    setFileWarning(null);
    setPreview(null);
    try {
      const XLSX = await loadXLSX();
      const unmarked = new Set();
      const reportStudents = {};
      const reportClasses = new Set();
      let reportKey = null, reportGrade = null;
      let sheetStudents = null;
      let sheetKey = null;
      const failed = [];
      for (const file of files) {
        const wb = XLSX.read(await file.arrayBuffer(), { type: "array" });
        const name = selectGradeSheet(wb, "semester", semKey);
        const rows = XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, defval: null });
        const report = parseNeisClassReport(rows);
        if (report && Object.keys(report.students).length) {
          const nextKey = `${report.grade}-${report.semester || semKey.split("-")[1]}`;
          checkGradeFile(file, rows, report.students, entryYearForGrade(gdb.cohortSettings, report.grade), nextKey, unmarked);
          const duplicate = Object.keys(report.students).find(sid => reportStudents[sid]);
          if (duplicate != null) throw studentFileError(duplicate, "일람표에 같은 학번이 중복되었습니다. 같은 반의 파일을 다시 확인해 주세요.");
          Object.assign(reportStudents, report.students);
          reportClasses.add(report.classNo);
          if ((sheetKey || reportKey) && (sheetKey || reportKey) !== nextKey) throw new Error("서로 다른 학기는 전체 업로드에서 반영해 주세요.");
          reportKey = nextKey;
          reportGrade = report.grade;
          continue;
        }
        const students = parseSemesterSheet(rows);
        if (Object.keys(students).length) {
          const cls = classifySheetName(name);
          const nextKey = cls?.type === "semester" ? cls.key : semKey;
          if ((sheetKey || reportKey) && (sheetKey || reportKey) !== nextKey) throw new Error("서로 다른 학기는 전체 업로드에서 반영해 주세요.");
          checkGradeFile(file, rows, students, entryYear, nextKey, unmarked);
          sheetKey = nextKey;
          if (Object.keys(students).some(id => sheetStudents?.[id])) throw new Error("여러 파일에 같은 학번이 있습니다. 학번별 과목을 한 시트에 모아 주세요.");
          sheetStudents = { ...(sheetStudents || {}), ...students };
        } else failed.push(file.name);
      }
      if (!Object.keys(reportStudents).length && !sheetStudents) { showToast("학생 데이터를 인식하지 못했습니다. 'N-N 성적' 시트나 NEIS 전과목 성적 일람표인지 확인해주세요.", "error"); return; }
      assertReportOverlap(sheetStudents,reportStudents);
      const merge = Object.keys(reportStudents).length > 0;
      const students = merge ? { ...(sheetStudents || {}), ...reportStudents } : sheetStudents;
      let note = "";
      if (sheetKey && !merge && sheetKey !== semKey) {
        setSemKey(sheetKey);
        note += `시트 이름에 따라 ${SEMESTER_LABELS[sheetKey]}로 맞춤. `;
      }
      if (merge && reportKey) {
        // 일람표에 적힌 학년·학기와 학번 앞자리로 학기·입학연도를 맞춥니다.
        if (reportKey !== semKey) { setSemKey(reportKey); note += `학기를 일람표에 적힌 ${SEMESTER_LABELS[reportKey] || reportKey}로 맞춤. `; }
        const year = entryYearForGrade(gdb.cohortSettings, reportGrade);
        if (year && year !== entryYear) { setEntryYear(year); note += `입학연도를 ${year}년 입학생으로 맞춤. `; }
      }
      if (failed.length) note += `인식 못 함: ${failed.join(", ")}`;
      const count = Object.keys(students).length;
      const targetYear = merge ? entryYearForGrade(gdb.cohortSettings, reportGrade) : entryYear;
      const targetKey = reportKey || sheetKey || semKey;
      assertGradeTarget({ students, entryYear:targetYear, key:targetKey, workYear:WORK_YEAR });
      const before = cohortRecord(gdb.semesterData, targetYear, targetKey);
      const finalStudents = merge ? { ...(before?.students || {}), ...students } : students;
      const plan = gradeUploadPlan(gdb,{unmarked, semesterData:{
        [cohortDataKey(targetYear,targetKey)]:{students:finalStudents,entryYear:targetYear,updatedAt:new Date().toISOString()},
      }});
      setPreview({ plan, selected:target, students, count, merge, savedCount:Object.keys(finalStudents).length,
        classes: Array.from(reportClasses).sort((a, b) => a - b), courseLoads: neisCourseLoads(reportStudents), note: note.trim() });
      showToast(`${count}명분을 인식했습니다. 아래에서 반영 대상을 확인해 주세요.`, "success");
    } catch (e) {
      if (e.studentId) setFileWarning(e);
      showToast(`파일 오류: ${e.message}`, "error");
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const apply = async () => {
    setApplying(true);
    try { assertGradeTarget({ students: preview.students, entryYear, key: semKey, workYear: WORK_YEAR }); }
    catch (error) { setApplying(false); showToast(error.message, "error"); return; }
    const ok = await applyGradeUpload(preview.plan, gdb, persistGrades, showToast, warning);
    if (ok) { showToast(`저장했습니다. (${entryYear}년 입학생 · ${SEMESTER_LABELS[semKey]} ${preview.savedCount}명)`, "success"); setPreview(null); }
    setApplying(false);
  };

  const removeSemester = async (year, k) => {
    if (!window.confirm(`${year}년 입학생 · ${SEMESTER_LABELS[k]} 성적을 삭제할까요?`)) return;
    const updated = { ...gdb.semesterData };
    delete updated[cohortDataKey(year, k)];
    const ok = await persistGrades({ semesterData: updated });
    if (ok) showToast(`${year}년 입학생 · ${SEMESTER_LABELS[k]} 데이터를 삭제했습니다.`, "success");
  };
  const cohorts = normalizeCohortSettings(gdb.cohortSettings).cohorts.filter(item => item.status !== "졸업").sort((a, b) => b.entryYear - a.entryYear);
  const statusCell = (year, k) => {
    const scoped = gdb.semesterData?.[cohortDataKey(year, k)];
    const legacy = !scoped && WORK_YEAR === FIRST_YEAR ? legacyFor(gdb.semesterData, year, k) : null;
    const record = scoped || legacy;
    if (!record) return <span aria-label="미등록">—</span>;
    const n = Object.keys(record.students || {}).length;
    const classes = new Set(Object.values(record.students || {}).map(st => st?.class).filter(value => value != null && value !== "")).size;
    return <span title={`${record.updatedAt ? new Date(record.updatedAt).toLocaleDateString("ko-KR") : ""}${legacy ? " · 입학연도 구분 전 방식으로 저장된 자료" : ""}`} style={{ color: "#3d5c3a", fontWeight: 700 }}>
      {n}명{classes > 1 ? <small style={{ color: "#8a8578", fontWeight: 600 }}> · {classes}개 반</small> : null}{legacy ? <small style={{ color: "#a16207" }}> (이전)</small> : null}
      {scoped && <button style={{ ...btn.link, marginLeft: 6 }} onClick={() => removeSemester(year, k)}>삭제</button>}
    </span>;
  };

  return (
    <div className="semester-import">
      <section className="semester-target" aria-label="학기별 성적표 업로드">
        <header><h3><FileSpreadsheet size={19} />학기별 성적표</h3>
          <CohortSelector disabled={busy || applying} value={entryYear} onChange={year => { setFileWarning(null); setPreview(null); setEntryYear(year); }} cohortSettings={gdb.cohortSettings} />
        </header>
        <div className="semester-actions">
          <div role="group" aria-label="성적 반영 학기">
            {SEMESTER_KEYS.map(k => <button key={k} type="button" data-kdn-bare disabled={busy || applying} aria-pressed={semKey === k}
              onClick={() => { if (k !== semKey) { setFileWarning(null); setPreview(null); setSemKey(k); } }}>{SEMESTER_LABELS[k]}</button>)}
          </div>
          <input ref={fileRef} type="file" accept=".xlsx,.xls" multiple hidden onChange={e => e.target.files?.length && handleFile(e.target.files)} />
          <button type="button" data-kdn-bare className="semester-pick" onClick={() => fileRef.current.click()} disabled={busy || applying}>
            {busy ? <Loader2 size={16} className="spin" /> : <Upload size={16} />} {SEMESTER_LABELS[semKey]} 파일 선택
          </button>
        </div>
        {warning && <p role="alert"><CircleAlert size={16}/>{warning}</p>}
        <details><summary>엑셀 양식과 여러 반 업로드 방법</summary>
          성적 통합 양식(한 행에 한 과목), 기존 ‘N-N 성적’ 시트(A~E열 학번·학년·학급·번호·이름, F열부터 과목당 6칸), 나이스 전과목 성적 일람표를 받습니다.<br/>
          여러 반을 함께 선택할 때는 반마다 파일 하나씩 선택하세요. 한 시트에 여러 쪽으로 나뉜 표는 자동으로 합칩니다. 나눠 올려도 다른 반의 기존 성적은 유지됩니다.
        </details>
      </section>
      <GradeFileWarning error={fileWarning}/>
      {preview && (
        <div style={card}>
          <div style={{ fontWeight: 700, marginBottom: 6, color: "#3d5c3a" }}>{entryYear}년 입학생 · {SEMESTER_LABELS[semKey]} — {preview.count}명 · {semesterSummary(preview.students)} 인식됨{preview.classes?.length ? ` · ${preview.classes.join(", ")}반 일람표` : ""} (아직 저장되지 않았습니다)</div>
          {preview.merge && <div style={{ fontSize: 13, lineHeight: 1.65, marginBottom: 8 }}>
            {preview.courseLoads.map(g => <div key={`${g.count}:${g.credits}`}>
              <strong>{g.classes.join("·")}반</strong> {g.students}명 · 1인당 <b>{g.count}과목 {g.credits}학점</b>
            </div>)}
            <div>이미 저장된 다른 반 성적은 그대로 두고 이 반들만 바꿉니다.</div>
          </div>}
          {preview.note && <div style={{ fontSize: 12, color: "#a16207", marginBottom: 6 }}>{preview.note}</div>}
          <GradeReplacementNotice plan={preview.plan} />
          <div style={{ display: "flex", gap: 8 }}>
            <button style={btn.primary} onClick={apply} disabled={applying}>{applying ? <Loader2 size={14} className="spin" /> : <Save size={14} />} {SEMESTER_LABELS[semKey]} 반영하기</button>
            <button style={btn.secondary} onClick={() => setPreview(null)} disabled={applying}>취소</button>
          </div>
        </div>
      )}
      <section className="semester-status" aria-label="현재 업로드 현황">
        <h3>현재 업로드 현황 <small>‘이전’은 입학연도 구분 전에 올린 자료입니다.</small></h3>
        <table className="kd-work-table" aria-label="입학연도별 학기 성적 등록 현황">
          <thead><tr><th scope="col">입학생</th>{SEMESTER_KEYS.map(k => <th key={k} scope="col" data-active={k === semKey}>{SEMESTER_LABELS[k]}</th>)}</tr></thead>
          <tbody>{cohorts.map(item => <tr key={item.entryYear}>
            <th scope="row" data-active={item.entryYear === entryYear}>{item.entryYear}년 입학 <small>· 현재 {item.currentGrade}학년</small></th>
            {SEMESTER_KEYS.map(k => <td key={k} aria-current={item.entryYear === entryYear && k === semKey}>{statusCell(item.entryYear, k)}</td>)}
          </tr>)}</tbody>
        </table>
      </section>
    </div>
  );
}

// 모의고사 월별 시트 파싱: id열은 "학번" 또는 "신학번".
// 헤더에 "국어"가 원점수 구간과 등급 구간에 각각 한 번씩(총 2번) 나오는데,
// "등급" 문구 자체는 시트마다 위치가 달라 신뢰할 수 없어서(예: 오래된 시트는
// 한참 오른쪽의 "등급컷" 안내문에도 "등급"이 들어있어 오탐 발생) 대신
// "국어"가 두 번째로 나오는 위치를 등급 구간의 시작으로 사용합니다.
function parseMockSheet(rows) {
  const { format, headerRow } = detectMockFormat(rows);
  if (format === "graded") return parseGradedMock(rows, headerRow);
  const header = rows[headerRow] || [];
  const readMetrics = mockMetricReader(header);
  let sidCol = header.findIndex(h => h != null && /^(신)?학번$/.test(String(h).trim()));
  if (sidCol === -1) sidCol = 0;
  const koreanOccurrences = [];
  header.forEach((h, i) => { if (h != null && String(h).trim() === "국어") koreanOccurrences.push(i); });
  const scoreStartCol = koreanOccurrences.length >= 2 ? koreanOccurrences[0] : null;
  // 과목명이 한 번만 나오면 기존 양식의 등급 구간으로 간주하고 원점수로 중복 해석하지 않습니다.
  const gradeStartCol = koreanOccurrences.length >= 2 ? koreanOccurrences[1] : (koreanOccurrences[0] ?? null);
  const totalCol = header.findIndex(h => h != null && /^(총점|합계|총점수)$/.test(String(h).replace(/\s/g, "")));
  const students = {};
  if (gradeStartCol == null && scoreStartCol == null) return students;
  for (let r = headerRow + 1; r < rows.length; r++) {
    const row = rows[r]; if (!row) continue;
    const sid = row[sidCol]; if (!sid || isNaN(Number(sid))) continue;
    const result = {};
    const scores = {};
    MOCK_SUBJECTS.forEach((subj, i) => {
      const gradeValue = gradeStartCol == null ? null : row[gradeStartCol + i];
      const scoreValue = scoreStartCol == null ? null : row[scoreStartCol + i];
      if (gradeValue !== null && gradeValue !== undefined && gradeValue !== "" && !isNaN(Number(gradeValue))) result[subj] = Number(gradeValue);
      if (scoreValue !== null && scoreValue !== undefined && scoreValue !== "" && !isNaN(Number(scoreValue))) scores[subj] = Number(scoreValue);
    });
    if (Object.keys(scores).length) result._scores = scores;
    const explicitTotal = totalCol >= 0 && Number.isFinite(Number(row[totalCol])) ? Number(row[totalCol]) : null;
    const computedTotal = Object.values(scores).reduce((sum, value) => sum + Number(value || 0), 0);
    if (explicitTotal != null || Object.keys(scores).length) result._total = explicitTotal ?? computedTotal;
    if (Object.keys(result).length) {
      const id = String(sid).trim().replace(/\.0+$/, "");
      if (Object.hasOwn(students,id)) throw new Error(`${r+1}행의 모의고사 학번이 중복되었습니다.`);
      students[id] = {...result,...readMetrics(row)};
    }
  }
  return students;
}

// 모의고사 등급컷 표: 과목마다 1~8등급 최저 점수(이 점수 이상이면 그 등급). 아래 줄은 등급별 인원.
const CUT_KIND_LABEL = { official: "공식", estimated: "학교 추정", absolute: "절대평가" };
function MockCutEditor({ students, subjects, cuts, kinds, onChange }) {
  const setCut = (subject, index, value) => {
    const next = { ...cuts, [subject]: (cuts[subject] || Array(8).fill("")).slice() };
    next[subject][index] = value === "" ? "" : Number(value);
    onChange(next, { ...kinds, [subject]: kinds[subject] === "absolute" && ABSOLUTE_CUTS[subject] ? "absolute" : "official" });
  };
  const reset = subject => {
    if (ABSOLUTE_CUTS[subject]) onChange({ ...cuts, [subject]: ABSOLUTE_CUTS[subject].slice() }, { ...kinds, [subject]: "absolute" });
    else { const est = estimateCuts(students, subject); if (est) onChange({ ...cuts, [subject]: est }, { ...kinds, [subject]: "estimated" }); }
  };
  const list = subjects.filter(subject => MOCK_SUBJECTS.includes(subject));
  return (
    <div className="mock-cut-editor" style={{ overflowX: "auto" }}>
      <table className="grade-cutoff-table" style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
        <thead><tr>
          <th style={{ textAlign: "left", padding: "8px 10px" }}>과목</th><th style={{ padding: "8px 6px" }}>구분</th>
          {Array.from({ length: 8 }, (_, i) => <th key={i} style={{ padding: "8px 4px", whiteSpace: "nowrap" }}>{i + 1}등급</th>)}<th />
        </tr></thead>
        <tbody>{list.map(subject => { const counts = gradeCounts(students, cuts, subject); const kind = kinds[subject] || "estimated"; return <React.Fragment key={subject}>
          <tr>
            <td style={{ padding: "8px 10px", fontWeight: 800, whiteSpace: "nowrap" }}>{subject}</td>
            <td style={{ padding: "4px 6px", textAlign: "center" }}><span style={{ display: "inline-block", padding: "2px 8px", borderRadius: 99, fontSize: 11.5, fontWeight: 800, background: kind === "official" ? "#e7f6ec" : kind === "absolute" ? "#eef2ff" : "#fff4e5", color: kind === "official" ? "#15803d" : kind === "absolute" ? "#4338ca" : "#b45309" }}>{CUT_KIND_LABEL[kind]}</span></td>
            {Array.from({ length: 8 }, (_, i) => <td key={i} style={{ padding: "4px 3px", textAlign: "center" }}>
              <input key={`${subject}-${i}-${cuts[subject]?.[i] ?? ""}`} type="text" inputMode="decimal" defaultValue={cuts[subject]?.[i] ?? ""} aria-label={`${subject} ${i + 1}등급 컷`}
                onBlur={e => { const v = e.target.value.trim(); if (v === String(cuts[subject]?.[i] ?? "")) return; if (v !== "" && !Number.isFinite(Number(v))) { e.target.value = cuts[subject]?.[i] ?? ""; return; } setCut(subject, i, v); }}
                onKeyDown={e => { if (e.key === "Enter") e.currentTarget.blur(); }}
                style={{ width: 52, height: 32, padding: "0 6px", border: "1px solid #d5dbe3", borderRadius: 7, textAlign: "right", font: "inherit", fontSize: 13.5 }} />
            </td>)}
            <td style={{ padding: "4px 6px", whiteSpace: "nowrap" }}><button type="button" style={btn.link} onClick={() => reset(subject)}>{ABSOLUTE_CUTS[subject] ? "절대평가 기본값" : "학교 분포로 추정"}</button></td>
          </tr>
          <tr><td /><td style={{ padding: "0 6px 8px", fontSize: 11.5, color: "#8a8578", textAlign: "center" }}>인원</td>
            {counts.slice(0, 8).map((n, i) => <td key={i} style={{ padding: "0 3px 8px", fontSize: 11.5, color: "#8a8578", textAlign: "center" }}>{n}</td>)}
            <td style={{ padding: "0 6px 8px", fontSize: 11.5, color: "#8a8578" }}>9등급 {counts[8]}</td></tr>
        </React.Fragment>; })}</tbody>
      </table>
      <div style={{ fontSize: 12, color: "#8a8578", marginTop: 6, lineHeight: 1.5 }}>각 칸은 그 등급의 최저 점수예요(이 점수 이상이면 그 등급). 공식 등급컷이 나오면 고쳐 넣으세요 — 고친 과목은 ‘공식’으로 표시돼요. ‘학교 추정’은 우리 학교 응시자 분포(4·11·23·40·60·77·89·96%)로 계산한 값이에요.</div>
    </div>
  );
}

function MockUpload({ gdb, persistGrades, showToast }) {
  const [monthKey, setMonthKey] = useState("2-10");
  const [entryYear, setEntryYear] = useState(entryYearForGrade(gdb.cohortSettings, 2));
  const fileRef = useRef(null);
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState(null);
  const [applying, setApplying] = useState(false);
  const [editing, setEditing] = useState(null); // 저장된 회차 등급컷 고치기: { key, students, subjects, cuts, kinds }
  const record = key => cohortRecord(gdb.mockData, entryYear, key);

  const handleFile = async (file) => {
    setBusy(true);
    setPreview(null);
    setEditing(null);
    try {
      const XLSX = await loadXLSX();
      const wb = XLSX.read(await file.arrayBuffer(), { type: "array" });
      const unmarked = new Set();
      const name = selectGradeSheet(wb, "mock", monthKey);
      const rows = XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, defval: null });
      const { format } = detectMockFormat(rows);
      if (format === "raw") {
        const parsed = parseRawMock(rows, { grade: monthKey.split("-")[0] });
        if (!parsed.count) { showToast("학생 점수를 찾지 못했어요. 학년·반·번호와 국어점수 등의 열이 있는지 확인해주세요.", "error"); setBusy(false); return; }
        checkGradeFile(file, rows, parsed.students, entryYear, monthKey, unmarked);
        const fileGrade = Object.keys(parsed.students)[0]?.charAt(0);
        const { cuts, kinds } = defaultCuts(parsed.students, parsed.subjects);
        setPreview({ unmarked, format, fileName: file.name, ...parsed, base:gdb.mockData, cuts, kinds, gradeMismatch: fileGrade && fileGrade !== monthKey.split("-")[0] ? fileGrade : "" });
        showToast(`원점수 ${parsed.count}명을 읽었어요. 등급컷을 확인하고 '반영하기'를 눌러주세요.`, "success");
      } else {
        const students = parseMockSheet(rows);
        const count = Object.keys(students).length;
        if (!count) { showToast('학생 데이터를 인식하지 못했습니다. "학번"(또는 신학번) 열이나 학년·반·번호 열이 있는지 확인해주세요.', "error"); setBusy(false); return; }
        if (format === "graded") {
          const cls = classifySheetName(name);
          const key = cls?.type === "mock" ? cls.key || `${Object.keys(students)[0][0]}-${cls.month}` : monthKey;
          if (!MOCK_MONTH_KEYS.includes(key)) throw new Error("시트 이름의 학년과 지원하는 모의고사 월을 확인해 주세요.");
          checkGradeFile(file, rows, students, entryYear, key, unmarked);
          setMonthKey(key);
        } else checkGradeFile(file, rows, students, entryYear, monthKey, unmarked);
        setPreview({ unmarked, format: format || "legacy", fileName: file.name, students, count, base:gdb.mockData });
        showToast(`${count}명분을 인식했습니다. 아래에서 확인 후 "반영하기"를 눌러주세요.`, "success");
      }
    } catch (e) {
      showToast(`파일 오류: ${e.message}`, "error");
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const saveRecord = async (base, key, payload, message, unmarked, summary) => {
    let plan;
    try {
      assertGradeTarget({ students: payload.students, entryYear, key, workYear: WORK_YEAR });
      plan = gradeUploadPlan({mockData:base}, {unmarked, mockData:{
        [cohortDataKey(entryYear, key)]: { ...payload, entryYear, updatedAt: new Date().toISOString() },
      }});
    } catch (error) { showToast(error.message, "error"); return false; }
    const ok = await applyGradeUpload(plan, gdb, persistGrades, showToast, summary);
    if (ok) showToast(message, "success");
    return ok;
  };
  const original = preview && cohortRecord(preview.base, entryYear, monthKey);
  const impact = original && gradeImpact(original.students,preview.students);
  const mergeNote = impact && `기존 ${impact.before}명 중 ${impact.before-impact.missing}명 갱신 · 파일에 없는 ${impact.missing}명 유지 · 신규 ${impact.added}명 추가`;
  const apply = async () => {
    const summary = mergeNote && `${entryYear}년 입학생 · ${MOCK_MONTH_LABELS[monthKey]} 모의고사\n${mergeNote}`;
    setApplying(true);
    const payload = preview.format === "raw"
      ? { students: applyCuts(preview.students, preview.cuts), absent: preview.absent || [], source: "raw", cuts: preview.cuts, cutKinds: preview.kinds, fileName: preview.fileName }
      : { students: preview.students, source: "graded", fileName: preview.fileName };
    // 다시 올려도 지우지 않아요: 이 회차에 이미 있던 학생은 새 파일에 없으면 그대로 두고(반별로 나눠 올려도 합쳐짐), 새 파일에 있는 학생만 바꿔요
    const old = original || {};
    const present = new Set(Object.keys(payload.students || {}));
    const merged = { ...old, ...payload, students: { ...(old.students || {}), ...(payload.students || {}) }, absent: Array.from(new Set([...(old.absent || []), ...(payload.absent || [])])).filter(sid => !present.has(sid) || (payload.absent || []).includes(sid)), ...(old.cuts && payload.cuts ? { cuts: { ...old.cuts, ...payload.cuts }, cutKinds: { ...(old.cutKinds || {}), ...(payload.cutKinds || {}) } } : {}) };
    if (await saveRecord(preview.base, monthKey, merged, `저장했습니다. (${MOCK_MONTH_LABELS[monthKey]} 총 ${Object.keys(merged.students).length}명)`, preview.unmarked, summary)) setPreview(null);
    setApplying(false);
  };
  const openCutEditor = key => {
    const rec = record(key);
    if (!rec) return;
    const students = rec.students || {};
    const subjects = MOCK_SUBJECTS.filter(subject => Object.values(students).some(st => Number.isFinite(st?._scores?.[subject])));
    if (!subjects.length) { showToast("이 회차는 원점수 없이 등급만 올라와 있어 등급컷으로 다시 계산할 수 없어요. 원점수 파일을 다시 올려주세요.", "info"); return; }
    const base = defaultCuts(students, subjects);
    setPreview(null);
    setEditing({ base:gdb.mockData, key, students, subjects, cuts: { ...base.cuts, ...(rec.cuts || {}) }, kinds: { ...base.kinds, ...(rec.cutKinds || {}) } });
  };
  const saveCuts = async () => {
    setApplying(true);
    const rec = cohortRecord(editing.base, entryYear, editing.key);
    const ok = await saveRecord(editing.base, editing.key, { ...rec, students: applyCuts(editing.students, editing.cuts), cuts: editing.cuts, cutKinds: editing.kinds, source: rec?.source || "raw" }, `${MOCK_MONTH_LABELS[editing.key]} 등급컷을 바꾸고 등급을 다시 계산했어요.`);
    if (ok) setEditing(null);
    setApplying(false);
  };
  const removeMock = async (k) => {
    if (!window.confirm(`${MOCK_MONTH_LABELS[k]} 모의고사 자료를 지울까요? (지우기 전 내용은 자동 백업돼요)`)) return;
    const updated = { ...gdb.mockData };
    delete updated[cohortDataKey(entryYear, k)];
    const ok = await persistGrades({ mockData: updated });
    if (ok) showToast(`${MOCK_MONTH_LABELS[k]} 모의고사 데이터를 삭제했습니다.`, "success");
  };
  const grades = ["1", "2", "3"];

  return (
    <div>
      <div style={{ ...card, display: "grid", gap: 12, border: `1.5px dashed #e6e1d3` }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <FileSpreadsheet size={20} color="#8a8578" />
          <div style={{ fontWeight: 800, fontSize: 15 }}>모의고사 성적 올리기</div>
          <CohortSelector disabled={busy || applying} value={entryYear} onChange={year => { setPreview(null); setEditing(null); setEntryYear(year); }} cohortSettings={gdb.cohortSettings} />
        </div>
        <div style={{ display: "grid", gap: 6 }}>
          {grades.map(g => <div key={g} style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
            <b style={{ width: 44, fontSize: 12.5, color: "#5d6574" }}>{g}학년</b>
            {MOCK_MONTH_KEYS.filter(k => k.startsWith(`${g}-`)).map(k => <button key={k} disabled={busy || applying} onClick={() => { setMonthKey(k); setPreview(null); }} style={{ ...btn.chip, ...(monthKey === k ? btn.chipActive : {}) }}>{k.split("-")[1]}월{record(k) ? " ✓" : ""}</button>)}
          </div>)}
        </div>
        <div style={{ fontSize: 12, color: "#8a8578", lineHeight: 1.5 }}>회차를 고르고 파일을 올리세요. <b>원점수 원본 파일</b>(학년·반·번호·이름·국어점수…·탐구 선택과목·총점)은 그대로 올리면 되고, 등급은 아래 등급컷으로 계산해요. 예전 양식(학번 + 과목별 원점수·등급)도 그대로 됩니다. 국어·수학·통합사회·통합과학의 표준점수와 백분위가 있으면 맨 뒤에 ‘국어 표준점수’, ‘국어 백분위’처럼 과목별 열을 추가하세요.</div>
        <input ref={fileRef} type="file" accept=".xlsx,.xls,.csv" style={{ display: "none" }} onChange={e => e.target.files[0] && handleFile(e.target.files[0])} />
        <div><button style={btn.primary} onClick={() => fileRef.current.click()} disabled={busy || applying}>{busy ? <Loader2 size={14} className="spin" /> : <Upload size={14} />} {MOCK_MONTH_LABELS[monthKey]} 파일 선택</button></div>
      </div>
      {preview && (
        <div style={{ ...card, display: "grid", gap: 10 }}>
          <div style={{ fontWeight: 800, color: "#3d5c3a" }}>{MOCK_MONTH_LABELS[monthKey]} — {preview.count}명 {preview.format === "raw" ? "원점수" : ""} 인식됨{preview.absent?.length ? ` · 미응시 ${preview.absent.length}명` : ""} <span style={{ fontWeight: 600, color: "#8a8578" }}>(아직 저장 전 · {preview.fileName})</span></div>
          {preview.format === "graded" && <div>{mockImportSummary(preview.students)}</div>}
          {mergeNote && <div role="status" style={{ fontSize:14, lineHeight:1.6 }}>{mergeNote}</div>}
          {preview.gradeMismatch && <div style={{ fontSize: 12.5, color: "#b45309" }}>파일은 {preview.gradeMismatch}학년 자료인데 {monthKey.split("-")[0]}학년 회차를 골랐어요. 회차를 확인해주세요.</div>}
          {preview.format === "raw" && <MockCutEditor students={preview.students} subjects={preview.subjects} cuts={preview.cuts} kinds={preview.kinds} onChange={(cuts, kinds) => setPreview(p => ({ ...p, cuts, kinds }))} />}
          <div style={{ display: "flex", gap: 8 }}>
            <button style={btn.primary} onClick={apply} disabled={applying}>{applying ? <Loader2 size={14} className="spin" /> : <Save size={14} />} 반영하기</button>
            <button style={btn.secondary} onClick={() => setPreview(null)} disabled={applying}>취소</button>
          </div>
        </div>
      )}
      {editing && (
        <div style={{ ...card, display: "grid", gap: 10 }}>
          <div style={{ fontWeight: 800 }}>{MOCK_MONTH_LABELS[editing.key]} 등급컷 고치기 <span style={{ fontWeight: 600, color: "#8a8578" }}>· 저장하면 학생 등급을 다시 계산해요</span></div>
          <MockCutEditor students={editing.students} subjects={editing.subjects} cuts={editing.cuts} kinds={editing.kinds} onChange={(cuts, kinds) => setEditing(p => ({ ...p, cuts, kinds }))} />
          <div style={{ display: "flex", gap: 8 }}>
            <button style={btn.primary} onClick={saveCuts} disabled={applying}>{applying ? <Loader2 size={14} className="spin" /> : <Save size={14} />} 등급컷 저장</button>
            <button style={btn.secondary} onClick={() => setEditing(null)}>취소</button>
          </div>
        </div>
      )}
      <div style={card}>
        <div style={{ fontWeight: 800, marginBottom: 8 }}>{entryYear}년 입학생 회차별 현황</div>
        {MOCK_MONTH_KEYS.filter(k => record(k) || k === monthKey).map(k => { const rec = record(k); const hasRaw = rec && Object.values(rec.students || {}).some(st => st?._scores); return (
          <div key={k} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, fontSize: 13, padding: "8px 0", borderBottom: "1px solid #f0eee6", flexWrap: "wrap" }}>
            <span style={{ fontWeight: 700 }}>{MOCK_MONTH_LABELS[k]}</span>
            <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
              <span style={{ color: rec ? "#3d5c3a" : "#a39d8c" }}>{rec ? `${Object.keys(rec.students || {}).length}명${rec.cuts ? ` · 등급컷 ${Object.values(rec.cutKinds || {}).some(v => v === "estimated") ? "일부 추정" : "입력됨"}` : ""}` : "미등록"}</span>
              {hasRaw && <button style={btn.secondary} onClick={() => openCutEditor(k)}>등급컷 고치기</button>}
              {rec && <button style={btn.link} onClick={() => removeMock(k)}>삭제</button>}
            </div>
          </div>
        ); })}
      </div>
    </div>
  );
}

function AdmissionUpload({ gdb, persistGrades, showToast, currentGrade = "2" }) {
  const fileRef = useRef(null);
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState(null);
  const [applying, setApplying] = useState(false);
  const [progress, setProgress] = useState(null);
  const [diagnosis, setDiagnosis] = useState(null);
  const [targetGrade, setTargetGrade] = useState(normalizeAdmissionTargetGrade(currentGrade, 2));
  const currentGradeRows = useMemo(() => admissionItemsForGrade(gdb.admissionRows || [], targetGrade), [gdb.admissionRows, targetGrade]);

  useEffect(() => {
    // 파일을 고른 뒤 SheetJS 모듈을 처음 내려받느라 기다리는 시간을 줄입니다.
    loadXLSX().catch(() => null);
  }, []);

  const handleFile = async (file) => {
    const startedAt = typeof performance !== "undefined" ? performance.now() : Date.now();
    setBusy(true);
    setPreview(null);
    setDiagnosis(null);
    setProgress({ step: "파일 준비", detail: `${file.name} · ${(file.size / 1024).toFixed(0)}KB`, percent: 10 });
    try {
      await yieldForUploadPaint();
      const XLSX = await loadXLSX();

      setProgress({ step: "파일 읽기", detail: "브라우저에서 엑셀 파일을 읽고 있습니다.", percent: 28 });
      await yieldForUploadPaint();
      const fileBuffer = await file.arrayBuffer();

      setProgress({ step: "워크북 해석", detail: "시트 구조와 셀 데이터를 확인하고 있습니다.", percent: 48 });
      await yieldForUploadPaint();
      const wb = XLSX.read(fileBuffer, workbookReadOptions());

      setProgress({ step: "관련 시트 선별", detail: `${wb.SheetNames.length}개 시트 중 대입 전형·반영비율 시트만 찾고 있습니다.`, percent: 68 });
      await yieldForUploadPaint();
      const parsedAdmissionRows = parseAdmissionWorkbook(wb, XLSX);
      if (!parsedAdmissionRows?.length) {
        throw new Error("대학교·수능최저 반영 과목수·수능최저 합 열과 입력 행을 확인해 주세요. 이전 양식은 수능최저·반영과목 열이 필요합니다.");
      }

      setProgress({ step: "데이터 결합", detail: "대입 전형과 교과 반영 방식을 연결하고 있습니다.", percent: 88 });
      await yieldForUploadPaint();

      const admissionRows = parsedAdmissionRows.map(row => ({ ...row, targetGrade, admissionYear: admissionYearForGrade(targetGrade) }));
      const reflectionCount = admissionRows.filter(row => admissionReflectionText(row)).length;
      const curriculumCount = admissionRows.filter(row => (
        CURRICULUM_METHOD_FIELDS.some(([field]) => normalizeCurriculumMethod(row[field]) !== "미입력")
      )).length;
      const elapsedMs = (typeof performance !== "undefined" ? performance.now() : Date.now()) - startedAt;
      const parseMeta = parsedAdmissionRows._parseMeta || {};
      const serializedBytes = new TextEncoder().encode(JSON.stringify(admissionRows)).length;

      setPreview(admissionRows);
      setDiagnosis({
        fileName: file.name,
        fileSize: file.size,
        elapsedMs,
        totalSheets: parseMeta.totalSheets || wb.SheetNames.length,
        inspectedSheets: parseMeta.inspectedSheets ?? wb.SheetNames.length,
        fullyReadSheets: parseMeta.fullyReadSheets ?? wb.SheetNames.length,
        baseSheet: parseMeta.baseSheet || "-",
        lookupSheets: parseMeta.lookupSheets || [],
        rowCount: admissionRows.length,
        reflectionCount,
        curriculumCount,
        serializedBytes,
      });
      setProgress({ step: "분석 완료", detail: `${admissionRows.length}건을 인식했습니다.`, percent: 100 });
      showToast(`${admissionRows.length}건을 인식했습니다. (반영비율 ${reflectionCount}건 · 내신반영 ${curriculumCount}건 · ${(elapsedMs / 1000).toFixed(1)}초)`, (reflectionCount || curriculumCount) ? "success" : "info");
    } catch (e) {
      showToast(`파일 오류: ${e.message}`, "error");
      setProgress({ step: "분석 실패", detail: e?.message || String(e), percent: 0, error: true });
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const apply = async () => {
    setApplying(true);
    const startedAt = typeof performance !== "undefined" ? performance.now() : Date.now();
    const nextRows = [
      ...(gdb.admissionRows || []).filter(item => normalizeAdmissionTargetGrade(item?.targetGrade, 2) !== targetGrade),
      ...(preview || []).map(item => ({ ...item, targetGrade })),
    ];
    const ok = await persistGrades({ admissionRows: nextRows });
    const elapsedMs = (typeof performance !== "undefined" ? performance.now() : Date.now()) - startedAt;
    if (ok) {
      showToast(`${targetGrade}학년 대입 전형표를 저장했습니다. (${preview.length}건 · ${(elapsedMs / 1000).toFixed(1)}초)`, "success");
      setPreview(null);
      setProgress(null);
      setDiagnosis(value => value ? { ...value, saveElapsedMs: elapsedMs } : value);
    }
    setApplying(false);
  };

  const removeAll = async () => {
    const nextRows = (gdb.admissionRows || []).filter(item => normalizeAdmissionTargetGrade(item?.targetGrade, 2) !== targetGrade);
    const ok = await persistGrades({ admissionRows: nextRows });
    if (ok) showToast(`${targetGrade}학년 대입 전형표를 삭제했습니다.`, "success");
  };

  return (
    <div>
      <div style={{ ...card, display: "flex", flexDirection: "column", alignItems: "center", border: `1.5px dashed #d7dfec`, background: "linear-gradient(135deg,#fbfdff,#faf9ff)" }}>
        <FileSpreadsheet size={22} color="#58739a" />
        <div style={{ fontWeight: 800, marginTop: 8 }}>대입 전형표 업로드</div>
        <div style={{ display: "flex", gap: 6, marginTop: 10, marginBottom: 6 }}>
          {[1,2,3].map(gradeValue => <button key={gradeValue} type="button" onClick={() => { setTargetGrade(gradeValue); setPreview(null); setProgress(null); setDiagnosis(null); }} style={{ ...btn.chip, ...(targetGrade === gradeValue ? btn.chipActive : {}) }}>{gradeValue}학년</button>)}
        </div>
        <div style={{ fontSize: 11, fontWeight: 800, color: "#536987", marginBottom: 4 }}>{targetGrade}학년 학생용 · {admissionYearForGrade(targetGrade)}학년도 대입 자료</div>
        <div style={{ fontSize: 12, color: "#758095", margin: "6px 0 12px", textAlign: "center", maxWidth: 620, lineHeight: 1.55 }}>
          원본 엑셀 파일에서 대입 전형표와 전형·반영비율 시트만 선별하여 읽습니다. 성적·모의고사 시트는 전형표 분석에서 제외합니다.
        </div>
        <input ref={fileRef} type="file" accept=".xlsx,.xls" style={{ display: "none" }} onChange={e => e.target.files[0] && handleFile(e.target.files[0])} />
        <button style={btn.primary} onClick={() => fileRef.current.click()} disabled={busy}>{busy ? <Loader2 size={14} className="spin" /> : <Upload size={14} />} {busy ? "분석 중" : "파일 선택"}</button>
        {progress && (
          <div style={{ width: "min(620px,100%)", marginTop: 13, padding: "10px 12px", border: `1px solid ${progress.error ? "#efc5c2" : "#dbe4f1"}`, borderRadius: 10, background: progress.error ? "#fff6f5" : "#fff" }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, fontSize: 11.5 }}>
              <b style={{ color: progress.error ? "#a4433d" : "#3f587d" }}>{progress.step}</b>
              <span style={{ color: "#7a8495", fontWeight: 800 }}>{progress.percent}%</span>
            </div>
            <div style={{ height: 6, marginTop: 7, borderRadius: 999, background: "#edf1f6", overflow: "hidden" }}><div style={{ width: `${Math.max(0, Math.min(100, progress.percent))}%`, height: "100%", background: progress.error ? "#c9625a" : "linear-gradient(90deg,#5578a7,#7465a7)", transition: "width .2s ease" }} /></div>
            <div style={{ marginTop: 6, color: "#758095", fontSize: 10.5, lineHeight: 1.4 }}>{progress.detail}</div>
          </div>
        )}
      </div>

      {preview && (
        <div style={{ ...card, borderTop: "4px solid #58739a" }}>
          <div style={{ fontWeight: 800, marginBottom: 6, color: "#304c75" }}>{preview.length}건 인식됨 · 아직 저장되지 않았습니다</div>
          <div style={{ fontSize: 12, color: diagnosis?.reflectionCount ? "#2f7149" : "#a3402b", marginBottom: 5 }}>
            교과 반영비율 인식: {diagnosis?.reflectionCount ?? preview.filter(row => admissionReflectionText(row)).length}건
          </div>
          <div style={{ fontSize: 12, color: diagnosis?.curriculumCount ? "#2f7149" : "#a3402b", marginBottom: 10 }}>
            공통·일반·진로·융합선택 반영 방식 인식: {diagnosis?.curriculumCount ?? preview.filter(row => CURRICULUM_METHOD_FIELDS.some(([field]) => normalizeCurriculumMethod(row[field]) !== "미입력")).length}건
          </div>
          {diagnosis && (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(4,minmax(0,1fr))", gap: 7, margin: "10px 0 12px" }}>
              {[
                ["분석 시간", `${(diagnosis.elapsedMs / 1000).toFixed(1)}초`],
                ["전체 시트", `${diagnosis.totalSheets}개`],
                ["전체 읽은 시트", `${diagnosis.fullyReadSheets}개`],
                ["저장 예상량", `${(diagnosis.serializedBytes / 1024).toFixed(0)}KB`],
              ].map(([label, value]) => <div key={label} style={{ minWidth: 0, padding: "9px 10px", borderRadius: 9, background: "#f6f8fc", border: "1px solid #e0e6f0" }}><small style={{ display: "block", color: "#7a8495", fontSize: 9.5, fontWeight: 800 }}>{label}</small><b style={{ display: "block", marginTop: 3, color: "#304c75", fontSize: 13 }}>{value}</b></div>)}
              <div style={{ gridColumn: "1 / -1", padding: "8px 10px", borderRadius: 9, background: "#fbfaf7", border: "1px solid #ebe5d8", fontSize: 10.5, color: "#716b5f" }}>
                기준 시트 <b>{diagnosis.baseSheet}</b>
                {diagnosis.lookupSheets?.length ? ` · 결합 시트 ${diagnosis.lookupSheets.join(", ")}` : ""}
              </div>
            </div>
          )}
          <div style={{ display: "flex", gap: 8 }}>
            <button style={btn.primary} onClick={apply} disabled={applying}>{applying ? <Loader2 size={14} className="spin" /> : <Save size={14} />} {applying ? "Firestore 저장 중" : "반영하기"}</button>
            <button style={btn.secondary} onClick={() => { setPreview(null); setProgress(null); setDiagnosis(null); }}>취소</button>
          </div>
        </div>
      )}

      <div style={card}>
        <div style={{ fontWeight: 700, marginBottom: 8, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <span>{targetGrade}학년 현재 등록: {currentGradeRows.length}건</span>
          {currentGradeRows.length > 0 && <button style={btn.link} onClick={removeAll}>{targetGrade}학년 삭제</button>}
        </div>
        <div style={{ fontSize: 10.5, color: "#8a8578", lineHeight: 1.5 }}>
          파일 선택 후 오래 걸리면 <b>분석 시간·전체 읽은 시트</b>를 확인하세요. 반영하기 후 오래 걸리면 저장 예상량과 학교 네트워크의 Firestore 연결 상태를 확인할 수 있습니다.
        </div>
      </div>
    </div>
  );
}

const admissionDocId = item => item?.id || item?.url || item?.dataKey;
// 화면에서 정규화한 대학명·학년도 표기를 맞춘 뒤, 삭제를 확인한 자료와 최신 자료를 비교한다.
function admissionDocVersion(item) {
  const row=normalizeAdmissionDocumentRecord(item);
  return JSON.stringify(row, Object.keys(row).sort());
}

function sameAdmissionFile(a,b) {
  return (a.dataKey && a.dataKey===b.dataKey) || (a.storagePath && a.storagePath===b.storagePath)
    || (a.url && b.url && a.url.split("?")[0]===b.url.split("?")[0]);
}

// 파일 저장 후 응답만 유실될 수 있다. 이미 목록이 가리키는 파일을 실패 처리 중 삭제하지 않는다.
async function registerAdmissionFile(doc, persistGrades) {
  const key=admissionDocumentSemanticKey(doc);
  let conflict=false;
  const ok=await persistGrades({admissionDocs:list=>{
    conflict=list.some(item=>admissionDocId(item)===doc.id || admissionDocumentSemanticKey(item)===key);
    if (conflict) throw new Error("같은 대학 자료가 이미 등록돼 있습니다.");
    return [...list,doc];
  }}).catch(()=>false);
  if (ok!==true) {
    const reason=conflict ? "같은 자료가 먼저 등록됐습니다." : "대학 자료 목록에 반영됐는지 확인할 수 없습니다.";
    throw new Error(reason+" 원본 파일은 남겨 두었습니다. 새로고침 후 목록을 확인하세요.");
  }
}

function AdmissionPdfManager({ gdb, persistGrades, showToast, currentGrade = "2" }) {
  const fileRef = useRef(null);
  const zipRef = useRef(null);
  const [documentType, setDocumentType] = useState("guide");
  const [listFilter, setListFilter] = useState("all");
  const [targetGrade, setTargetGrade] = useState(normalizeAdmissionTargetGrade(currentGrade, 2));
  const [university, setUniversity] = useState("");
  const [campus, setCampus] = useState("");
  const [region, setRegion] = useState("미지정");
  const [label, setLabel] = useState("");
  const [year, setYear] = useState(String(admissionYearForGrade(normalizeAdmissionTargetGrade(currentGrade, 2))));
  const [busy, setBusy] = useState(false);
  const [batchPreview, setBatchPreview] = useState(null);
  const [batchProgress, setBatchProgress] = useState("");
  const [batchStats, setBatchStats] = useState(null);
  const [editingId, setEditingId] = useState(null);
  const [editUniversity, setEditUniversity] = useState("");
  const [editRegion, setEditRegion] = useState("미지정");
  const [editType, setEditType] = useState("guide");
  const [editLabel, setEditLabel] = useState("");
  const [editTargetGrade, setEditTargetGrade] = useState(normalizeAdmissionTargetGrade(currentGrade, 2));
  const [diagnosis, setDiagnosis] = useState(null);
  const [batchStorageMode, setBatchStorageMode] = useState("");
  const [batchErrors, setBatchErrors] = useState([]);
  const [missingQuery, setMissingQuery] = useState("");
  const [pendingFiles, setPendingFiles] = useState([]);
  const uploadTimerRef = useRef(null);
  const uploadStartedAtRef = useRef(0);

  const stopUploadTimer = useCallback(() => {
    if (uploadTimerRef.current) clearInterval(uploadTimerRef.current);
    uploadTimerRef.current = null;
  }, []);
  const startUploadTimer = useCallback(() => {
    stopUploadTimer();
    uploadStartedAtRef.current = performance.now();
    uploadTimerRef.current = setInterval(() => {
      const elapsed = Math.round(performance.now() - uploadStartedAtRef.current);
      setBatchStats(current => current ? { ...current, elapsed } : current);
    }, 250);
  }, [stopUploadTimer]);
  useEffect(() => () => stopUploadTimer(), [stopUploadTimer]);
  useEffect(() => {
    setYear(String(admissionYearForGrade(targetGrade)));
    setUniversity("");
    setCampus("");
    setRegion("미지정");
    setLabel("");
    setPendingFiles([]);
    setBatchPreview(null);
    setMissingQuery("");
  }, [targetGrade]);

  const selectedAdmissionRows = admissionItemsForGrade(gdb.admissionRows || [], targetGrade);
  const allDocs = admissionItemsForGrade(gdb.admissionDocs || [], targetGrade)
    .map(item => normalizeAdmissionDocumentRecord({
      ...item,
      university: admissionUniversityDisplayName(resolveKnownUniversityBaseName(item?.university || "", selectedAdmissionRows)),
    }))
    .slice().sort((a, b) => (
      String(a.region || "미지정").localeCompare(String(b.region || "미지정"), "ko")
      || String(a.university || "").localeCompare(String(b.university || ""), "ko")
      || String(b.updatedAt || "").localeCompare(String(a.updatedAt || ""))
    ));
  const docs = listFilter === "all" ? allDocs : allDocs.filter(item => admissionDocumentType(item) === listFilter);
  const universityEntryOptions = [...selectedAdmissionRows, ...allDocs]
    .map(item => ({ name: String(item?.university || "").trim(), region: String(item?.region || "미지정") }))
    .filter(item => item.name);
  const universityOptions = Array.from(new Set(universityEntryOptions.map(item => admissionUniversityDisplayName(item.name)))).sort((a, b) => a.localeCompare(b, "ko"));
  const regionByUniversity = new Map();
  [...selectedAdmissionRows, ...allDocs].forEach(item => {
    if (!item?.university || !item?.region) return;
    regionByUniversity.set(universityDocumentKey(item.university, item.region), item.region);
    if (!regionByUniversity.has(universityKey(item.university))) regionByUniversity.set(universityKey(item.university), item.region);
  });
  const admissionUniversityEntries = Array.from(new Map(
    selectedAdmissionRows
      .map(row => ({ name:String(row.university || "").trim(), region:String(row.region || "미지정") }))
      .filter(item => item.name)
      .map(item => [universityDocumentKey(item.name,item.region), item])
  ).values()).sort((a,b)=>a.name.localeCompare(b.name,"ko")||a.region.localeCompare(b.region,"ko"));
  const requiredDocumentType = documentType === "reflection" ? "reflection" : "guide";
  const requiredDocumentIndex = buildAdmissionDocumentIndex(
    allDocs.filter(item => admissionDocumentType(item) === requiredDocumentType),
  );
  const missingDocumentUniversities = admissionUniversityEntries.filter(item => (
    admissionDocumentsForRow(requiredDocumentIndex, { university:item.name, region:item.region }).length === 0
  ));
  const visibleMissingDocumentUniversities = missingDocumentUniversities.filter(item => {
    const query = String(missingQuery || "").trim().toLowerCase();
    return !query || `${item.name} ${item.region}`.toLowerCase().includes(query);
  });

  const openFilePicker = useCallback((inputRef, pickerLabel) => {
    if (busy) return;
    const input = inputRef?.current;
    if (!input) {
      showToast(`${pickerLabel} 입력창을 찾지 못했습니다. 페이지를 새로고침한 뒤 다시 시도해주세요.`, "error");
      return;
    }
    try {
      input.value = "";
      if (typeof input.showPicker === "function") input.showPicker();
      else input.click();
    } catch (error) {
      try { input.click(); }
      catch (fallbackError) {
        showToast(`${pickerLabel} 창을 열지 못했습니다. (${fallbackError?.message || error?.message || "브라우저 권한 오류"})`, "error");
      }
    }
  }, [busy, showToast]);

  const typeLabel = type => type === "reflection" ? "교과 반영표" : "모집요강";
  const defaultLabel = (type, valueYear, universityName = university) => admissionDocumentDisplayLabel(type, valueYear, universityName);
  const makeDocumentItem = (uploaded, values) => {
    const normalizedUniversity = admissionUniversityDisplayName(resolveKnownUniversityBaseName(values.university, universityEntryOptions));
    const normalizedRegion = values.region || "미지정";
    const normalizedType = values.documentType || uploaded.documentType || "guide";
    return normalizeAdmissionDocumentRecord({
      id: `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      university: normalizedUniversity,
      region: normalizedRegion,
      campus: values.campus || admissionCampusLabel(normalizedUniversity, normalizedRegion) || "",
      targetGrade: normalizeAdmissionTargetGrade(values.targetGrade, targetGrade),
      documentType: normalizedType,
      label: normalizeAdmissionDocumentLabel(values.label, normalizedUniversity, normalizedType, String(values.year || "").trim()),
      year: String(values.year || "").trim(),
      fileName: uploaded.fileName,
      size: uploaded.size,
      contentType: uploaded.contentType,
      url: uploaded.url,
      storagePath: uploaded.path,
      dataKey: uploaded.dataKey || "",
      storageMode: uploaded.storageMode || "firebase-storage",
      storageBucket: uploaded.storageBucket || "",
      updatedAt: new Date().toISOString(),
    });
  };

  const handleUpload = async (files, options = {}) => {
    const selectedFiles = Array.from(files || []);
    if (!selectedFiles.length) return { saved: 0, failed: 0, skipped: 0 };

    const existingKeys = new Set((gdb.admissionDocs || []).map(item => admissionDocumentSemanticKey(item, targetGrade)));
    const seenKeys = new Set(existingKeys);
    const skippedItems = [];
    const queue = [];

    selectedFiles.forEach(file => {
      const identity = resolveAdmissionDocumentIdentity(file.name, universityEntryOptions, universityNameWithCampus(university.trim(), campus), region);
      const resolvedUniversity = admissionUniversityDisplayName(identity.university);
      const resolvedYear = inferAdmissionYearFromFileName(file.name, year);
      const resolvedRegion = identity.region || "미지정";
      const candidate = {
        file,
        identity: { ...identity, university: resolvedUniversity, region: resolvedRegion },
        resolvedUniversity,
        resolvedYear,
        resolvedRegion,
        semanticKey: admissionDocumentSemanticKey({
          university: resolvedUniversity,
          region: resolvedRegion,
          campus: identity.campus,
          targetGrade,
          documentType,
          year: resolvedYear,
        }, targetGrade),
      };
      if (seenKeys.has(candidate.semanticKey)) {
        skippedItems.push(candidate);
      } else {
        seenKeys.add(candidate.semanticKey);
        queue.push(candidate);
      }
    });

    if (!queue.length) {
      setBatchStats({ total: selectedFiles.length, queued: 0, saved: 0, failed: 0, skipped: skippedItems.length, elapsed: 0, mode: "중복 검사 완료" });
      setPendingFiles([]);
      if (fileRef.current) fileRef.current.value = "";
      showToast(`${skippedItems.length}건 모두 이미 등록된 같은 대학·캠퍼스·학년도·자료 유형이어서 중복 제외했습니다. 기존 자료를 교체하려면 목록에서 먼저 삭제해주세요.`, "success");
      return { saved: 0, failed: 0, skipped: skippedItems.length };
    }

    setBusy(true);
    setBatchErrors([]);
    setBatchProgress("중복 검사를 마치고 파일 저장 경로를 확인하고 있습니다.");
    setBatchStats({ total: selectedFiles.length, queued: queue.length, saved: 0, failed: 0, skipped: skippedItems.length, elapsed: 0, mode: "저장소 확인 중" });
    startUploadTimer();
    const uploadedItems = [];
    const errors = [];
    try {
      const backend = await diagnoseAdmissionFileBackends({ storageTimeoutMs: 6000, firestoreTimeoutMs: 12000 });
      setDiagnosis({
        ok: backend.ok,
        bucket: backend.selectedBucket || backend.storage?.bucket || "",
        configuredBucket: backend.storage?.configuredBucket || "",
        authenticated: backend.storage?.authenticated,
        storage: backend.storage,
        firestore: backend.firestore,
        code: backend.storage?.code || backend.firestore?.code || "",
        error: backend.ok ? "" : `Storage: ${backend.storage?.error || "실패"} / Firestore: ${backend.firestore?.error || "실패"}`,
      });
      if (!backend.ok) throw new Error(`파일 저장소를 사용할 수 없습니다. Storage: ${backend.storage?.error || "실패"} / Firestore: ${backend.firestore?.error || "실패"}`);
      const useFirestoreFallback = backend.recommendedMode === "firestore-binary";
      const modeName = useFirestoreFallback ? "Firestore 대체 저장" : `Firebase Storage${backend.selectedBucket ? ` · ${backend.selectedBucket}` : ""}`;
      setBatchStorageMode(modeName);
      setBatchStats(current => ({ ...current, mode: modeName }));

      for (let index = 0; index < queue.length; index += 1) {
        const item = queue[index];
        const { file, identity, resolvedUniversity, resolvedYear, resolvedRegion } = item;
        setBatchProgress(`${file.name} 저장 중 (${index + 1}/${queue.length})`);
        try {
          const uploaded = await uploadAdmissionDocument(file, resolvedUniversity, documentType, {
            targetGrade,
            admissionYear: resolvedYear,
            campus: identity.campus,
            region: resolvedRegion,
            forceFirestoreFallback: useFirestoreFallback,
            allowFirestoreFallback: true,
            storageBucket: backend.selectedBucket,
            storageTimeoutMs: 20000,
            storageWarning: backend.storage?.error || "Storage 진단 실패",
            firestoreConcurrency: 1,
            onProgress: progress => {
              const percent = Number(progress?.percent || 0);
              const detail = progress?.phase === "firestore-binary"
                ? `분할 저장 ${progress.completedChunks || 0}/${progress.totalChunks || 0}`
                : `전송 ${percent}%`;
              setBatchProgress(`${file.name} · ${detail} (${index + 1}/${queue.length})`);
            },
          });
          const doc = makeDocumentItem(uploaded, {
            university: resolvedUniversity,
            region: resolvedRegion,
            campus: identity.campus,
            targetGrade,
            label: selectedFiles.length === 1 ? label : "",
            year: resolvedYear,
            documentType,
          });
          setBatchProgress(`${file.name} 파일 저장 완료 · 목록 저장 중`);
          await registerAdmissionFile(doc, persistGrades);
          uploadedItems.push({ uploaded, doc });
          setBatchStats(current => ({ ...current, saved: uploadedItems.length, failed: errors.length }));
        } catch (error) {
          const detail = error?.code || error?.message || String(error);
          errors.push({ fileName: file.name, university: resolvedUniversity, error: detail });
          setBatchErrors([...errors]);
          setBatchStats(current => ({ ...current, saved: uploadedItems.length, failed: errors.length }));
        }
      }
      if (errors.length) {
        showToast(`${uploadedItems.length}건 저장 · ${errors.length}건 실패${skippedItems.length ? ` · ${skippedItems.length}건 중복 제외` : ""}. 아래 오류 내용을 확인해주세요.`, "error");
      } else {
        showToast(`${uploadedItems.length}건을 등록했습니다.${skippedItems.length ? ` ${skippedItems.length}건은 같은 대학·학년도·자료 유형으로 이미 등록되어 제외했습니다.` : ""}`, "success");
        setLabel("");
        if (options.resetForm || selectedFiles.length === 1) {
          setUniversity("");
          setCampus("");
          setRegion("미지정");
          setLabel("");
          setYear(String(admissionYearForGrade(targetGrade)));
          setPendingFiles([]);
        }
      }
    } catch (error) {
      const detail = error?.code || error?.message || String(error);
      errors.push({ fileName: "저장소 진단", university: "", error: detail });
      setBatchErrors(current => [...current, { fileName: "저장소 진단", university: "", error: detail }]);
      showToast(`자료 업로드 실패: ${detail}`, "error");
    } finally {
      stopUploadTimer();
      setBatchStats(current => current ? { ...current, elapsed: Math.round(performance.now() - uploadStartedAtRef.current) } : current);
      setBusy(false);
      setBatchProgress("");
      if (fileRef.current) fileRef.current.value = "";
    }
    return { saved: uploadedItems.length, failed: errors.length, skipped: skippedItems.length };
  };

  const handleZip = async zipFile => {
    setBusy(true);
    setBatchPreview(null);
    setBatchStats(null);
    setBatchProgress("압축파일을 분석하고 있습니다.");
    try {
      if (!/\.zip$/i.test(zipFile.name || "")) throw new Error("ZIP 압축파일만 선택할 수 있습니다.");
      if (zipFile.size > 500 * 1024 * 1024) throw new Error("ZIP 파일은 500MB 이하만 처리할 수 있습니다.");
      const extracted = await extractPdfFilesFromZip(zipFile, {
        maxFiles: 100,
        maxTotalBytes: 500 * 1024 * 1024,
        onProgress: (current, total) => setBatchProgress(`PDF를 읽는 중입니다. (${current}/${total})`),
      });
      const items = extracted.map((entry, index) => {
        const fileName = entry.name;
        const file = new File([entry.blob], fileName, { type: "application/pdf", lastModified: zipFile.lastModified || Date.now() });
        const identity = resolveAdmissionDocumentIdentity(fileName, universityEntryOptions, "", "미지정");
        const inferredYear = inferAdmissionYearFromFileName(fileName, year);
        return {
          id: `${Date.now()}_${index}_${Math.random().toString(36).slice(2, 7)}`,
          file,
          fileName,
          university: admissionUniversityDisplayName(identity.university),
          region: identity.region,
          campus: identity.campus,
          targetGrade,
          label: defaultLabel("guide", inferredYear, identity.university),
          year: inferredYear,
          documentType: "guide",
        };
      });
      setBatchPreview(items);
      setBatchProgress("");
      showToast(`${items.length}개의 모집요강 PDF를 인식했습니다. 대학명과 지역을 확인해주세요.`, "success");
    } catch (error) {
      showToast(`ZIP 분석 실패: ${error?.message || error}`, "error");
      setBatchProgress("");
    } finally {
      setBusy(false);
      if (zipRef.current) zipRef.current.value = "";
    }
  };

  const updateBatchItem = (id, patch) => setBatchPreview(items => (items || []).map(item => item.id === id ? { ...item, ...patch } : item));
  const removeBatchItem = id => setBatchPreview(items => (items || []).filter(item => item.id !== id));

  const uploadBatch = async () => {
    const items = batchPreview || [];
    if (!items.length) return;
    if (items.some(item => !String(item.university || "").trim())) {
      showToast("대학명이 비어 있는 파일이 있습니다.", "error");
      return;
    }
    setBusy(true);
    setBatchErrors([]);
    startUploadTimer();
    const existingDocs = deduplicateAdmissionDocuments(gdb.admissionDocs || []);
    const seenKeys = new Set(existingDocs.map(item => admissionDocumentSemanticKey(item, targetGrade)));
    const skipped = [];
    const queue = [];
    items.forEach(item => {
      const normalizedItem = {
        ...item,
        university: admissionUniversityDisplayName(resolveKnownUniversityBaseName(item.university, universityEntryOptions)),
        region: item.region || "미지정",
        documentType: item.documentType || "guide",
      };
      const key = admissionDocumentSemanticKey(normalizedItem, targetGrade);
      if (seenKeys.has(key)) skipped.push(normalizedItem);
      else {
        seenKeys.add(key);
        queue.push(normalizedItem);
      }
    });
    const failures = [];
    const completedIds = new Set(skipped.map(item => item.id));
    let savedCount = 0;
    setBatchStats({ total: items.length, queued: queue.length, saved: 0, failed: 0, skipped: skipped.length, elapsed: 0, mode: "저장소 확인 중" });
    setBatchProgress("Firebase Storage와 Firestore 파일 저장 경로를 동시에 진단하고 있습니다.");
    try {
      const backend = await diagnoseAdmissionFileBackends({ storageTimeoutMs: 6000, firestoreTimeoutMs: 12000 });
      setDiagnosis({
        ok: backend.ok,
        bucket: backend.selectedBucket || backend.storage?.bucket || "",
        configuredBucket: backend.storage?.configuredBucket || "",
        authenticated: backend.storage?.authenticated,
        storage: backend.storage,
        firestore: backend.firestore,
        code: backend.storage?.code || backend.firestore?.code || "",
        error: backend.ok ? "" : `Storage: ${backend.storage?.error || "실패"} / Firestore: ${backend.firestore?.error || "실패"}`,
      });
      if (!backend.ok) throw new Error(`두 저장 경로가 모두 실패했습니다. Storage: ${backend.storage?.error || "실패"} / Firestore: ${backend.firestore?.error || "실패"}`);
      const useFirestoreFallback = backend.recommendedMode === "firestore-binary";
      const modeName = useFirestoreFallback ? "Firestore 대체 저장" : `Firebase Storage · ${backend.selectedBucket}`;
      setBatchStorageMode(modeName);
      setBatchStats(current => ({ ...current, mode: modeName }));

      // 부분 저장의 신뢰성을 우선해 파일을 한 개씩 완료하고 즉시 목록에 반영합니다.
      for (let index = 0; index < queue.length; index += 1) {
        const item = queue[index];
        setBatchProgress(`${item.fileName} 저장 준비 (${index + 1}/${queue.length}) · 완료 ${savedCount}건`);
        try {
          const uploaded = await uploadAdmissionDocument(item.file, item.university.trim(), "guide", {
            targetGrade: normalizeAdmissionTargetGrade(item?.targetGrade, targetGrade),
            admissionYear: item.year,
            campus: item.campus || admissionCampusLabel(item.university,item.region),
            region: item.region,
            forceFirestoreFallback: useFirestoreFallback,
            allowFirestoreFallback: true,
            storageBucket: backend.selectedBucket,
            storageTimeoutMs: 20000,
            storageWarning: backend.storage?.error || "Storage 사전 진단 실패",
            firestoreConcurrency: 1,
            onProgress: progress => {
              const percent = Number(progress?.percent || 0);
              const detail = progress?.phase === "firestore-binary"
                ? `분할 저장 ${progress.completedChunks || 0}/${progress.totalChunks || 0}`
                : `전송 ${percent}%`;
              setBatchProgress(`${item.fileName} · ${detail} (${index + 1}/${queue.length}) · 완료 ${savedCount}건`);
            },
          });
          const docItem = makeDocumentItem(uploaded, item);
          setBatchProgress(`${item.fileName} 파일 완료 · 대학 자료 목록 저장 중`);
          await registerAdmissionFile(docItem, persistGrades);
          completedIds.add(item.id);
          savedCount += 1;
          setBatchPreview(current => (current || []).filter(currentItem => currentItem.id !== item.id));
        } catch (error) {
          const detail = error?.code || error?.message || String(error);
          failures.push({ ...item, error: detail });
          setBatchErrors([...failures.map(failure => ({ fileName: failure.fileName, university: failure.university, error: failure.error }))]);
        }
        setBatchStats(current => ({ ...current, saved: savedCount, failed: failures.length }));
      }
      if (failures.length) {
        setBatchPreview(failures);
        showToast(`${savedCount}건 저장 완료 · ${failures.length}건 실패 · ${skipped.length}건 중복 제외`, "error");
      } else {
        setBatchPreview(null);
        showToast(`${savedCount}건 저장 완료${skipped.length ? ` · ${skipped.length}건 중복 제외` : ""}`, "success");
      }
    } catch (error) {
      const detail = error?.code || error?.message || String(error);
      const remaining = items.filter(item => !completedIds.has(item.id));
      setBatchPreview(remaining);
      setBatchErrors(current => [...current, { fileName: "저장소 진단", university: "", error: detail }]);
      showToast(`일괄 업로드 중단: ${detail}`, "error");
    } finally {
      stopUploadTimer();
      setBatchStats(current => current ? { ...current, saved: savedCount, failed: failures.length, elapsed: Math.round(performance.now() - uploadStartedAtRef.current) } : current);
      setBusy(false);
      setBatchProgress("");
    }
  };

  const runDiagnosis = async () => {
    setBusy(true);
    setDiagnosis(null);
    setBatchProgress("Firebase Storage와 Firestore 파일 경로를 진단하고 있습니다.");
    const result = await diagnoseAdmissionFileBackends({ storageTimeoutMs: 6000, firestoreTimeoutMs: 12000 });
    const normalized = {
      ok: result.ok,
      bucket: result.selectedBucket || result.storage?.bucket || "",
      configuredBucket: result.storage?.configuredBucket || "",
      authenticated: result.storage?.authenticated,
      storage: result.storage,
      firestore: result.firestore,
      code: result.storage?.code || result.firestore?.code || "",
      error: result.ok ? "" : `Storage: ${result.storage?.error || "실패"} / Firestore: ${result.firestore?.error || "실패"}`,
      recommendedMode: result.recommendedMode,
    };
    setDiagnosis(normalized);
    showToast(result.ok ? `파일 저장 진단 완료 · ${result.recommendedMode === "firebase-storage" ? `Storage ${result.selectedBucket}` : "Firestore 대체 저장"}` : `파일 저장 진단 실패: ${normalized.error}`, result.ok ? "success" : "error");
    setBatchProgress("");
    setBusy(false);
  };

  const startEdit = docItem => {
    setEditingId(docItem.id || docItem.url || docItem.dataKey);
    const normalizedUniversity = admissionUniversityDisplayName(resolveKnownUniversityBaseName(docItem.university || "", universityEntryOptions));
    const normalizedType = admissionDocumentType(docItem);
    setEditUniversity(normalizedUniversity);
    setEditRegion(docItem.region || "미지정");
    setEditType(normalizedType);
    setEditLabel(normalizeAdmissionDocumentLabel(docItem.label, normalizedUniversity, normalizedType, docItem.year));
    setEditTargetGrade(normalizeAdmissionTargetGrade(docItem?.targetGrade, targetGrade));
  };

  const saveEdit = async docItem => {
    if (!editUniversity.trim()) { showToast("대학교명을 입력해주세요.", "error"); return; }
    const key = docItem.id || docItem.url || docItem.dataKey;
    const normalizedUniversity = admissionUniversityDisplayName(resolveKnownUniversityBaseName(editUniversity.trim(), universityEntryOptions));
    const candidate = normalizeAdmissionDocumentRecord({
      ...docItem,
      university: normalizedUniversity,
      region: editRegion || "미지정",
      campus: admissionCampusLabel(normalizedUniversity,editRegion),
      targetGrade: editTargetGrade,
      documentType: editType,
      label: normalizeAdmissionDocumentLabel(editLabel, normalizedUniversity, editType, docItem.year),
      updatedAt: new Date().toISOString(),
    });
    const candidateKey = admissionDocumentSemanticKey(candidate, editTargetGrade);
    const duplicate = (gdb.admissionDocs || []).find(item => (item.id || item.url || item.dataKey) !== key && admissionDocumentSemanticKey(item, targetGrade) === candidateKey);
    if (duplicate) {
      showToast("같은 대학·캠퍼스·학년도·자료 유형의 자료가 이미 등록되어 있어 수정할 수 없습니다.", "error");
      return;
    }
    setBusy(true);
    try {
      const updated = deduplicateAdmissionDocuments((gdb.admissionDocs || []).map(item => (item.id || item.url || item.dataKey) === key ? candidate : item));
      const ok = await persistGrades({ admissionDocs: updated });
      if (!ok) throw new Error("자료 정보 저장에 실패했습니다.");
      setEditingId(null);
      showToast("대학 자료 정보를 수정했습니다.", "success");
    } catch (error) {
      showToast(`수정 실패: ${error?.message || error}`, "error");
    } finally { setBusy(false); }
  };

  const removeDoc = async docItem => {
    if (!window.confirm(`${docItem.university}의 “${docItem.label || docItem.fileName}” 자료를 삭제할까요?`)) return;
    setBusy(true);
    try {
      const id=admissionDocId(docItem);
      const matches=item=>admissionDocId(item)===id;
      const expected=(gdb.admissionDocs || []).filter(matches);
      if (!id || expected.length!==1) throw new Error("삭제할 자료를 특정할 수 없습니다. 새로고침 후 목록을 확인하세요.");
      const target=expected[0];
      let shared;
      const ok=await persistGrades({admissionDocs:list=>{
        const rows=list.filter(matches);
        if (rows.length!==1 || admissionDocVersion(rows[0])!==admissionDocVersion(target)) {
          throw new Error("삭제할 자료가 다른 화면에서 변경되었습니다.");
        }
        const rest=list.filter(item=>!matches(item));
        shared=rest.some(item=>sameAdmissionFile(target,item));
        return rest;
      }}).catch(()=>false);
      if (ok!==true || shared===undefined) throw new Error("목록 반영을 확인할 수 없어 원본 파일을 남겨 두었습니다. 새로고침 후 목록을 확인하세요.");

      const identifier=target.storagePath || target.dataKey;
      if (identifier && !shared) {
        // 목록 저장 후 다른 화면에서 복원했거나 다른 학년에서 참조하는 경우 원본을 지우지 않는다.
        const base="kd_grades_admission_docs";
        const lists=await Promise.all([base,...[1,2,3].map(g=>base+"_grade_"+g)]
          .map(key=>readStorage(key,undefined,{throwOnError:true}))).catch(()=>null);
        if (!lists?.every(list=>Array.isArray(list) && list.every(item=>item && typeof item==="object"))) {
          showToast("목록에서 제거했으나 다른 참조를 확인하지 못해 원본 파일은 남겨 두었습니다. 새로고침 후 확인하세요.", "error");
          return;
        }
        if (lists.some(list=>list.some(matches))) {
          showToast("목록이 다시 바뀌어 원본 파일을 남겨 두었습니다. 새로고침 후 확인하세요.", "error");
          return;
        }
        shared=lists.some(list=>list.some(item=>sameAdmissionFile(target,item)));
        if (!shared) {
          const removed=await deleteAdmissionPdf(identifier,target.storageBucket || "").catch(()=>null);
          if (removed?.ok!==true) {
            showToast("목록에서 제거했으나 원본 파일 삭제 여부를 확인하지 못했습니다. 저장소를 확인하세요.", "error");
            return;
          }
        }
      }
      showToast(shared ? "목록에서 제거했습니다. 다른 항목이 참조하는 원본 파일은 유지했습니다." : "대학 자료를 삭제했습니다.", "success");
    } catch (error) {
      showToast(`삭제 실패: ${error?.message || error}`, "error");
    } finally { setBusy(false); }
  };

  const accept = documentType === "reflection" ? "application/pdf,.pdf,image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp" : "application/pdf,.pdf";
  return (
    <div>
      <style>{`.admission-docs-table th,.admission-extra-docs-table th{padding:8px 6px;background:#f4f7fb;border-bottom:1px solid #dce3ec;color:#455369;font-size:10.5px;font-weight:900;text-align:center}.admission-docs-table td,.admission-extra-docs-table td{padding:8px 6px;border-top:1px solid #e7eaf0;border-right:1px solid #eef0f4;text-align:center;vertical-align:middle}.admission-docs-table td:last-child,.admission-docs-table th:last-child,.admission-extra-docs-table td:last-child,.admission-extra-docs-table th:last-child{border-right:0}.admission-docs-table tbody tr:hover,.admission-extra-docs-table tbody tr:hover{background:#f8fbff}`}</style>
      <div style={{ ...card, border: "1.5px dashed #d7dfd3", background: "#fbfdfb" }}>
        <SectionHeading title="대학별 모집요강·교과 반영표 관리" description="학년별 대입 전형을 분리해 저장합니다. 같은 대학·캠퍼스·학년도·자료 유형은 중복 등록되지 않고 기존 1건만 유지됩니다." />
        <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:10,flexWrap:"wrap",padding:"9px 11px",marginBottom:12,border:"1px solid #dbe4ef",borderRadius:10,background:"#f6f9fd"}}>
          <div style={{display:"flex",alignItems:"center",gap:7,flexWrap:"wrap"}}><b style={{fontSize:11.5,color:"#455b7b"}}>대상 학년</b>{[1,2,3].map(gradeValue=><button key={gradeValue} type="button" onClick={()=>setTargetGrade(gradeValue)} style={{...btn.chip,...(targetGrade===gradeValue?btn.chipActive:{})}}>{gradeValue}학년</button>)}</div>
          <span style={{fontSize:10.5,fontWeight:850,color:"#64748b"}}>{targetGrade}학년 학생용 · 기본 {admissionYearForGrade(targetGrade)}학년도</span>
        </div>
        <div style={{ display: "flex", gap: 7, flexWrap: "wrap", marginBottom: 14 }}>
          <button style={{ ...btn.tab, ...(documentType === "guide" ? btn.tabActive : {}) }} onClick={() => { setDocumentType("guide"); setLabel(""); setPendingFiles([]); }}>모집요강 PDF</button>
          <button style={{ ...btn.tab, ...(documentType === "reflection" ? btn.tabActive : {}) }} onClick={() => { setDocumentType("reflection"); setLabel(""); setPendingFiles([]); }}>교과 반영표 PDF·이미지</button>
          <button style={btn.secondary} onClick={runDiagnosis} disabled={busy}>{busy ? <Loader2 size={14} className="spin" /> : <Upload size={14} />} 저장소 연결 진단</button>
        </div>
        <div style={{display:"flex",alignItems:"center",gap:7,margin:"-5px 0 13px",padding:"8px 10px",border:"1px solid #d8e4d8",borderRadius:9,background:"#f4faf4",color:"#3f6546",fontSize:10.5,fontWeight:800}}><CheckCircle2 size={14}/>중복 방지: 대학·캠퍼스·학년도·자료 유형이 모두 같으면 새 파일은 저장하지 않습니다.</div>
        {diagnosis && (
          <div style={{ ...pdfAdmin.notice, borderColor: diagnosis.ok ? "#bdd8bf" : "#ebc2b8", background: diagnosis.ok ? "#f1f8f0" : "#fff5f2", color: diagnosis.ok ? "#315a35" : "#9a3f2c", display: "grid", gap: 5 }}>
            <strong>{diagnosis.ok ? "파일 저장 경로 사용 가능" : "파일 저장 경로 오류"}</strong>
            <span>설정 버킷: {diagnosis.configuredBucket || "미설정"}</span>
            <span>Firebase Storage: {diagnosis.storage?.ok ? `정상 · ${diagnosis.storage.bucket}` : `실패 · ${diagnosis.storage?.code || diagnosis.storage?.error || "응답 없음"}`}</span>
            <span>Firestore 파일 저장: {diagnosis.firestore?.ok ? "정상" : `실패 · ${diagnosis.firestore?.code || diagnosis.firestore?.error || "응답 없음"}`}</span>
            <span>파일 경로: 모집요강 <code>admission-guides/대학명/파일명</code> · 반영표 <code>reflection-tables/대학명/파일명</code></span>
            {diagnosis.ok && <span>권장 저장 방식: {diagnosis.recommendedMode === "firebase-storage" || diagnosis.storage?.ok ? "Firebase Storage" : "Firestore 대체 저장"}</span>}
          </div>
        )}
        <div style={{...pdfAdmin.formGrid,gridTemplateColumns:"repeat(3,minmax(0,1fr))"}}>
          <label style={pdfAdmin.label}><span>대학교</span><input list="admission-university-options" value={university} onChange={event => {
            const nextUniversity = resolveKnownUniversityBaseName(event.target.value, universityEntryOptions);
            const nextCampus = explicitAdmissionCampusLabel(event.target.value);
            setUniversity(nextUniversity);
            if (nextCampus) {
              setCampus(nextCampus);
              setRegion(regionForAdmissionCampus(nextUniversity, nextCampus, region));
            } else {
              setCampus("");
              const automaticRegion = singleCampusRegionForUniversity(universityEntryOptions, nextUniversity);
              setRegion(automaticRegion || "미지정");
            }
          }} placeholder="예: 건국대학교" style={pdfAdmin.input} /><datalist id="admission-university-options">{universityOptions.map(name => <option key={name} value={name} />)}</datalist></label>
          <label style={pdfAdmin.label}><span>캠퍼스</span><select value={campus} onChange={event => { const next=event.target.value; setCampus(next); if(next && region==="미지정") setRegion(regionForAdmissionCampus(university,next,"미지정")); }} style={pdfAdmin.input}><option value="">단일 캠퍼스/미지정</option>{ADMISSION_CAMPUS_ALIASES.map(name=><option key={name} value={name}>{name}</option>)}</select></label>
          <label style={pdfAdmin.label}><span>지역</span><select value={region} onChange={event => { const next=event.target.value; setRegion(next); const mapped=admissionCampusLabel(university,next); if(mapped)setCampus(mapped); }} style={pdfAdmin.input}>{ADMISSION_REGIONS.map(name => <option key={name} value={name}>{name}</option>)}</select></label>
          <label style={pdfAdmin.label}><span>학년도</span><input value={year} onChange={event => setYear(event.target.value.replace(/[^0-9]/g, "").slice(0, 4))} placeholder={String(admissionYearForGrade(targetGrade))} style={pdfAdmin.input} /></label>
          <label style={{...pdfAdmin.label,gridColumn:"span 2"}}><span>표시 이름</span><input value={label} onChange={event => setLabel(event.target.value)} placeholder={`비워두면 ‘${defaultLabel(documentType, year, universityNameWithCampus(university || "OO대",campus))}’`} style={pdfAdmin.input} /></label>
        </div>
        <div style={{margin:"-3px 0 10px",padding:"8px 10px",borderRadius:9,background:"#f7f9fc",border:"1px solid #e1e6ee",fontSize:10.5,color:"#637083"}}>저장 대상: <b>{targetGrade}학년</b> · 대학 표기: <b>{universityNameWithCampus(university || "대학명 미입력",campus)}</b> · 지역: <b>{region}</b></div>
        <input ref={fileRef} tabIndex={-1} aria-hidden="true" type="file" multiple accept={accept} style={pdfAdmin.hiddenFileInput} disabled={busy} onChange={event => {
          const selected = Array.from(event.target.files || []); event.target.value = ""; if (!selected.length) return;
          if (documentType === "reflection") {
            setPendingFiles(selected);
            const first = selected[0];
            const identity = resolveAdmissionDocumentIdentity(first.name, universityEntryOptions, universityNameWithCampus(university,campus), region);
            const inferredYear = inferAdmissionYearFromFileName(first.name, year);
            if (identity.university) setUniversity(resolveKnownUniversityBaseName(identity.university, universityEntryOptions));
            setCampus(identity.campus || "");
            setRegion(identity.region || "미지정");
            if (inferredYear) setYear(inferredYear);
          } else handleUpload(selected);
        }} />
        <button type="button" onClick={() => openFilePicker(fileRef, `${typeLabel(documentType)} 파일 선택`)} disabled={busy} style={{ ...btn.primary, display: "inline-flex", width: "fit-content", cursor: busy ? "not-allowed" : "pointer", opacity: busy ? 0.6 : 1 }}>
          {busy ? <Loader2 size={14} className="spin" /> : <Upload size={14} />} {typeLabel(documentType)} 파일 선택
        </button>
        {documentType === "reflection" && pendingFiles.length > 0 && <div style={pdfAdmin.pendingUploadBox}><div style={{display:"grid",gap:3,minWidth:0}}><b>{pendingFiles.length}개 파일 선택됨</b><span>{pendingFiles.map(file=>file.name).join(" · ")}</span></div><div style={{display:"flex",gap:7,flexWrap:"wrap"}}><button type="button" style={btn.primary} disabled={busy} onClick={()=>handleUpload(pendingFiles,{resetForm:true})}><Save size={14}/>교과 반영표 저장</button><button type="button" style={btn.secondary} disabled={busy} onClick={()=>setPendingFiles([])}>선택 취소</button></div></div>}
        {!university.trim() && <div style={{ marginTop: 7, fontSize: 11, color: "#716b5f" }}>대학교명을 입력하지 않아도 파일명에서 대학명과 학년도를 자동으로 추정합니다.</div>}
        {batchProgress && <div style={pdfAdmin.progress}><Loader2 size={13} className="spin" />{batchProgress}</div>}
        {batchStats && <div style={pdfAdmin.batchStatus}><span>저장 방식 <b style={{ color: batchStats.mode?.includes("대체") ? "#855c16" : "#315d8c" }}>{batchStats.mode || batchStorageMode || "확인 중"}</b></span><span>전체 <b>{batchStats.total}</b></span><span>저장 <b style={{ color: "#2f7347" }}>{batchStats.saved}</b></span><span>실패 <b style={{ color: "#a44444" }}>{batchStats.failed}</b></span><span>중복 제외 <b>{batchStats.skipped}</b></span><span>경과 <b>{(Number(batchStats.elapsed || 0) / 1000).toFixed(1)}초</b></span></div>}
        {!!batchErrors.length && <div style={{ ...pdfAdmin.notice, marginTop: 8, borderColor: "#efc7c2", background: "#fff6f5", color: "#8f3838" }}>
          <strong style={{ display: "block", marginBottom: 5 }}>업로드 오류 상세</strong>
          {batchErrors.slice(0, 8).map((item, index) => <div key={`${item.fileName}-${index}`} style={{ marginTop: 3, overflowWrap: "anywhere" }}>{item.fileName}{item.university ? ` · ${item.university}` : ""}: {item.error}</div>)}
          {batchErrors.length > 8 && <div style={{ marginTop: 4 }}>외 {batchErrors.length - 8}건</div>}
        </div>}
        {documentType === "guide" && (
          <>
            <div style={pdfAdmin.divider} />
            <div style={pdfAdmin.sectionTitle}>모집요강 ZIP 일괄 업로드</div>
            <div style={{ fontSize: 11.5, color: "#716b5f", lineHeight: 1.6, marginBottom: 10 }}>ZIP 안의 PDF 파일명에서 대학명을 추정한 뒤 저장 전 확인할 수 있습니다.</div>
            <input ref={zipRef} tabIndex={-1} aria-hidden="true" type="file" accept="application/zip,.zip" style={pdfAdmin.hiddenFileInput} disabled={busy} onChange={event => { const selected = event.target.files?.[0]; event.target.value = ""; if (selected) handleZip(selected); }} />
            <button type="button" onClick={() => openFilePicker(zipRef, "ZIP 파일 선택")} disabled={busy} style={{ ...btn.secondary, display: "inline-flex", alignItems: "center", gap: 6, width: "fit-content", cursor: busy ? "not-allowed" : "pointer", opacity: busy ? 0.6 : 1 }}><Archive size={14} /> ZIP 파일 선택</button>
          </>
        )}
      </div>

      {batchPreview && (
        <div style={card}>
          <SectionHeading title={`ZIP 업로드 확인 (${batchPreview.length}건)`} description="Storage를 10초 안에 확인한 뒤, 연결되지 않으면 파일별 Firestore 분할 저장으로 자동 전환합니다. 완료된 묶음은 즉시 저장됩니다." />
          <div style={table.scroll}><table className="admission-file-preview" style={{ ...table.base, minWidth: 920 }}><thead><tr><th style={table.th}>파일명</th><th style={table.th}>대학명</th><th style={table.th}>캠퍼스</th><th style={table.th}>지역</th><th style={table.th}>표시 이름</th><th style={table.th}></th></tr></thead><tbody>
            {batchPreview.map(item => <tr key={item.id}><td style={{ ...table.tdLabel, maxWidth: 210, whiteSpace: "normal", wordBreak: "break-all" }}>{item.fileName}{item.error && <div style={{ color: "#9a4242", fontSize: 10.5, marginTop: 4 }}>{item.error}</div>}</td><td style={table.td}><input value={resolveKnownUniversityBaseName(item.university, universityEntryOptions)} onChange={event => { const base=resolveKnownUniversityBaseName(event.target.value, universityEntryOptions); const nextUniversity=universityNameWithCampus(base,item.campus); updateBatchItem(item.id, { university: nextUniversity, label: admissionDocumentDisplayLabel("guide", item.year, nextUniversity) }); }} style={{ ...pdfAdmin.input, minWidth: 145 }} /></td><td style={table.td}><select value={item.campus || ""} onChange={event => { const nextCampus=event.target.value; const nextUniversity=universityNameWithCampus(item.university,nextCampus); const nextRegion=nextCampus?regionForAdmissionCampus(nextUniversity,nextCampus,item.region||"미지정"):(item.region||"미지정"); updateBatchItem(item.id,{campus:nextCampus,university:nextUniversity,region:nextRegion,label:admissionDocumentDisplayLabel("guide",item.year,nextUniversity)}); }} style={{ ...pdfAdmin.input, minWidth: 92 }}><option value="">미지정</option>{ADMISSION_CAMPUS_ALIASES.map(name=><option key={name} value={name}>{name}</option>)}</select></td><td style={table.td}><select value={item.region || "미지정"} onChange={event => { const nextRegion=event.target.value; const mapped=admissionCampusLabel(item.university,nextRegion); const nextUniversity=mapped?universityNameWithCampus(item.university,mapped):item.university; updateBatchItem(item.id, { region: nextRegion, campus:mapped||item.campus||"", university:nextUniversity, label:admissionDocumentDisplayLabel("guide",item.year,nextUniversity) }); }} style={{ ...pdfAdmin.input, minWidth: 100 }}>{ADMISSION_REGIONS.map(name => <option key={name} value={name}>{name}</option>)}</select></td><td style={table.td}><input value={item.label || ""} onChange={event => updateBatchItem(item.id, { label: event.target.value })} style={{ ...pdfAdmin.input, minWidth: 165 }} /></td><td style={table.td}><button style={pdfAdmin.deleteButton} onClick={() => removeBatchItem(item.id)} disabled={busy}><Trash2 size={12} /> 제외</button></td></tr>)}
          </tbody></table></div>
          <div style={{ display: "flex", gap: 8, marginTop: 12 }}><button style={btn.primary} onClick={uploadBatch} disabled={busy || !batchPreview.length}><Upload size={14} /> 확인한 PDF 일괄 업로드</button><button style={btn.secondary} onClick={() => setBatchPreview(null)} disabled={busy}>취소</button></div>
        </div>
      )}

      <div style={{ ...card, borderColor: missingDocumentUniversities.length ? "#e9d49b" : "#d7e5da", background: missingDocumentUniversities.length ? "#fffdf7" : "#f8fcf8" }}>
        <div style={pdfAdmin.missingHeader}>
          <SectionHeading
            title={`${typeLabel(requiredDocumentType)} 미업로드 대학 ${missingDocumentUniversities.length}개`}
            description={`대입 전형표에 등록된 ${admissionUniversityEntries.length}개 대학과 현재 ${typeLabel(requiredDocumentType)} 파일을 캠퍼스까지 비교한 결과입니다.`}
          />
          <div style={pdfAdmin.missingSummary}>
            <span>등록 완료 <b>{Math.max(0, admissionUniversityEntries.length - missingDocumentUniversities.length)}</b></span>
            <span>미업로드 <b style={{ color: missingDocumentUniversities.length ? "#a16a13" : "#2f7347" }}>{missingDocumentUniversities.length}</b></span>
          </div>
        </div>
        {missingDocumentUniversities.length ? <>
          <div style={pdfAdmin.missingSearch}><Search size={14} /><input value={missingQuery} onChange={event => setMissingQuery(event.target.value)} placeholder={`${typeLabel(requiredDocumentType)} 미업로드 대학 검색`} style={{ border: 0, outline: 0, flex: 1, minWidth: 0, fontSize: 11.5 }} /></div>
          <div style={pdfAdmin.missingGrid}>
            {visibleMissingDocumentUniversities.map(item => <button type="button" key={universityDocumentKey(item.name,item.region)} style={pdfAdmin.missingUniversityButton} onClick={() => {
              setDocumentType(requiredDocumentType);
              setUniversity(resolveKnownUniversityBaseName(item.name, universityEntryOptions));
              setCampus(admissionCampusLabel(item.name,item.region));
              setRegion(item.region || "미지정");
              setLabel("");
              setPendingFiles([]);
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}><span style={{display:"grid",gap:2,minWidth:0}}><b>{admissionUniversityDisplayName(item.name)}</b><small style={{color:"#7c7568"}}>{item.region}</small></span><small style={{ color: "#9a6d16", whiteSpace: "nowrap" }}>{typeLabel(requiredDocumentType)} 등록</small></button>)}
          </div>
          {!visibleMissingDocumentUniversities.length && <div style={chartEmpty}>검색 조건에 해당하는 미업로드 대학이 없습니다.</div>}
        </> : <div style={pdfAdmin.completeNotice}><CheckCircle2 size={16} />대입 전형표에 있는 모든 대학의 {typeLabel(requiredDocumentType)}가 등록되어 있습니다.</div>}
      </div>

      <div style={card}>
        <div style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap", alignItems: "center", marginBottom: 12 }}>
          <SectionHeading title={`등록된 ${targetGrade}학년 대학 자료 (${docs.length}/${allDocs.length}건)`} description="한 자료를 한 행으로 표시합니다. 표시 이름과 원본 파일명을 분리해 확인할 수 있습니다." />
          <div style={{ display: "flex", gap: 5 }}>{[["all","전체"],["guide","모집요강"],["reflection","반영표"]].map(([key,name]) => <button key={key} style={{ ...btn.chip, ...(listFilter === key ? btn.chipActive : {}) }} onClick={() => setListFilter(key)}>{name}</button>)}</div>
        </div>
        {!docs.length ? <div style={chartEmpty}>해당 유형의 자료가 없습니다.</div> : <div style={admissionDocs.tableWrap}>
          <table className="admission-docs-table" style={admissionDocs.table}>
            <colgroup><col style={{ width: "17%" }} /><col style={{ width: "8%" }} /><col style={{ width: "11%" }} /><col style={{ width: "25%" }} /><col style={{ width: "21%" }} /><col style={{ width: "18%" }} /></colgroup>
            <thead><tr><th>대학교·캠퍼스</th><th>지역</th><th>대상·자료 유형</th><th>표시 이름</th><th>원본 파일·저장 방식</th><th>관리</th></tr></thead>
            <tbody>{docs.map(docItem => {
              const key = docItem.id || docItem.url || docItem.dataKey;
              const editing = editingId === key;
              return <tr key={key}>
                <td>{editing ? <input value={editUniversity} onChange={event => setEditUniversity(event.target.value)} style={pdfAdmin.input} /> : <><b style={admissionDocs.university}>{admissionUniversityDisplayName(docItem.university)}</b>{admissionCampusLabel(docItem.university,docItem.region)&&<div style={{fontSize:9.5,color:"#55739a",fontWeight:850,marginTop:3}}>{admissionCampusLabel(docItem.university,docItem.region)}캠퍼스</div>}</>}</td>
                <td>{editing ? <select value={editRegion} onChange={event => setEditRegion(event.target.value)} style={pdfAdmin.input}>{ADMISSION_REGIONS.map(name => <option key={name} value={name}>{name}</option>)}</select> : <span style={regionBadge}>{(docItem.region || "미지정") !== "미지정" && <MapPin size={10} />}{docItem.region || "미지정"}</span>}</td>
                <td>{editing ? <div style={{display:"grid",gap:5}}><select value={editTargetGrade} onChange={event => setEditTargetGrade(Number(event.target.value))} style={pdfAdmin.input}>{[1,2,3].map(value=><option key={value} value={value}>{value}학년</option>)}</select><select value={editType} onChange={event => setEditType(event.target.value)} style={pdfAdmin.input}><option value="guide">모집요강</option><option value="reflection">교과 반영표</option></select></div> : <div style={{display:"grid",gap:4,justifyItems:"center"}}><span style={{fontSize:9.5,fontWeight:900,color:"#526681"}}>{normalizeAdmissionTargetGrade(docItem?.targetGrade,2)}학년</span><span style={admissionDocs.typeBadge}>{typeLabel(admissionDocumentType(docItem))}</span></div>}</td>
                <td>{editing ? <input value={editLabel} onChange={event=>setEditLabel(event.target.value)} style={pdfAdmin.input}/> : <div style={admissionDocs.primaryText}>{normalizeAdmissionDocumentLabel(docItem.label, docItem.university, admissionDocumentType(docItem), docItem.year)}</div>}</td>
                <td><div title={docItem.fileName} style={admissionDocs.fileName}>{docItem.fileName || "-"}</div><div style={admissionDocs.fileMeta}>{docItem.size ? `${(docItem.size / 1024 / 1024).toFixed(1)}MB` : "용량 미확인"} · {docItem.storageMode === "firestore-binary" ? "Firestore 대체 저장" : "Firebase Storage"}</div></td>
                <td><div style={admissionDocs.actions}>{editing ? <><button style={btn.primary} onClick={() => saveEdit(docItem)} disabled={busy}>저장</button><button style={btn.secondary} onClick={() => setEditingId(null)} disabled={busy}>취소</button></> : <><PdfLink docItem={docItem} compact /><button style={btn.secondary} onClick={() => startEdit(docItem)} disabled={busy}>수정</button><button style={pdfAdmin.deleteButton} onClick={() => removeDoc(docItem)} disabled={busy}><Trash2 size={12} />삭제</button></>}</div></td>
              </tr>;
            })}</tbody>
          </table>
        </div>}
      </div>
    </div>
  );
}

// 빈 화면 안내(시안 3): "없습니다"만 두지 않고, 첫 문장은 제목처럼 · 나머지는 할 일 설명 · 필요하면 버튼 하나.
function EmptyBox({ text, action = null }) {
  const parts = String(text || "").match(/^(.+?[.!?。])\s+(.+)$/);
  const title = parts ? parts[1] : text;
  const hint = parts ? parts[2] : "";
  if (!isNewUi()) return <div style={{ ...card, textAlign: "center", color: "#a39d8c", fontSize: 13 }}>{text}</div>;
  return <div className="kdn-empty-box" role="status">
    <span className="ic" aria-hidden="true"><Search size={22} /></span>
    <b>{title}</b>
    {hint && <p>{hint}</p>}
    {action && <button type="button" onClick={action.onClick}>{action.label}</button>}
  </div>;
}

/* ---------- 스타일 (기존 시간표 앱의 차분한 톤 유지) ---------- */
const card = {
  background: "#fff",
  border: "1px solid #e6e1d3",
  borderRadius: 14,
  padding: 18,
  marginBottom: 14,
  boxShadow: "0 1px 0 rgba(43,38,32,0.02)",
};

// Patch 55: keep inactive workspace panels mounted without re-rendering them on every tab switch.
// Heavy NAVI/admission calculations now update only when their actual data/filter inputs change.
const MemoStudentLookup = React.memo(StudentLookup, (prev, next) => (
  prev.roster === next.roster
  && prev.gdb === next.gdb
  && prev.homeroomClass === next.homeroomClass
  && prev.isAdmin === next.isAdmin
  && prev.initialView === next.initialView
  && prev.selectedSid === next.selectedSid
  && prev.sharedQuery === next.sharedQuery
  && prev.showViewTabs === next.showViewTabs
  && prev.hideSearch === next.hideSearch
  && prev.favorites === next.favorites
  && prev.focusUniversity === next.focusUniversity
  && Boolean(prev.onBackToConsultation) === Boolean(next.onBackToConsultation)
));
const MemoStudentConsultationView = React.memo(StudentConsultationView, (prev, next) => (
  prev.sid === next.sid && prev.roster === next.roster
  && prev.consultRequest === next.consultRequest && prev.drafts === next.drafts
  && prev.gdb === next.gdb
  && prev.studentInfo === next.studentInfo
  && prev.favorites === next.favorites
  && prev.selectedStudent === next.selectedStudent
  && prev.persistGrades === next.persistGrades
  && prev.canEdit === next.canEdit
  && prev.authorName === next.authorName
));
const MemoAdmissionCaseAnalytics = React.memo(AdmissionCaseAnalytics, (prev, next) => (
  prev.gdb === next.gdb
  && prev.roster === next.roster
  && prev.currentGrade === next.currentGrade
  && prev.selectedStudentSid === next.selectedStudentSid
  && prev.selectedStudentQuery === next.selectedStudentQuery
  && prev.favorites === next.favorites
  && prev.focusUniversity === next.focusUniversity
  && prev.focusDepartment === next.focusDepartment
  && prev.focusAdmissionType === next.focusAdmissionType
  && Boolean(prev.onBackToConsultation) === Boolean(next.onBackToConsultation)
));
const MemoSusiNaviBetaView = React.memo(SusiNaviBetaView, (prev, next) => (
  prev.isAdmin === next.isAdmin
  && prev.selectedStudent === next.selectedStudent
  && prev.workspaceRequest === next.workspaceRequest
  && prev.favorites === next.favorites
  && prev.focusUniversity === next.focusUniversity
  && prev.focusDepartment === next.focusDepartment
  && prev.caseRows === next.caseRows
  && Boolean(prev.onToggleFavorite) === Boolean(next.onToggleFavorite)
  && Boolean(prev.onOpenCases) === Boolean(next.onOpenCases)
));

const btn = {
  input: { boxSizing: "border-box", border: "1px solid #ddd7c9", borderRadius: 8, background: "#fff", padding: "7px 10px", fontSize: 12, color: "#2b2620", outline: "none" },
  primary: { display: "flex", alignItems: "center", gap: 6, border: "none", background: "#3d5c3a", color: "#fff", padding: "8px 16px", borderRadius: 8, fontSize: 12.5, cursor: "pointer", fontWeight: 700 },
  secondary: { border: "1px solid #e6e1d3", background: "#fff", padding: "7px 13px", borderRadius: 8, fontSize: 12.5, cursor: "pointer", fontWeight: 700 },
  link: { border: "none", background: "transparent", color: "#3d5c3a", fontSize: 11.5, cursor: "pointer", textDecoration: "underline" },
  smallPrimary: { display: "inline-flex", alignItems: "center", gap: 4, border: "1px solid #bfd2bc", background: "#edf5eb", color: "#315a35", padding: "5px 8px", borderRadius: 7, fontSize: 10.8, cursor: "pointer", fontWeight: 800 },
  tab: { border: "1px solid #e6e1d3", background: "#fff", padding: "7px 14px", borderRadius: 8, fontSize: 12.5, cursor: "pointer", fontWeight: 700, color: "#8a8578" },
  tabActive: { background: "#2b2620", color: "#fff", borderColor: "#2b2620" },
  chip: { border: "1px solid #e6e1d3", background: "#fff", padding: "6px 12px", borderRadius: 16, fontSize: 11.5, cursor: "pointer", fontWeight: 700, color: "#8a8578" },
  chipActive: { background: "#3d5c3a", color: "#fff", borderColor: "#3d5c3a" },
};
const lookupTabs = {
  box: { display: "flex", gap: 7, marginBottom: 12, padding: 5, width: "fit-content", borderRadius: 10, background: "#f1eee7", border: "1px solid #e2dccf" },
  button: { border: "none", background: "transparent", color: "#716b5f", borderRadius: 7, padding: "8px 13px", fontSize: 12, fontWeight: 800, cursor: "pointer" },
  active: { background: "#3d5c3a", color: "#fff", boxShadow: "0 1px 3px rgba(43,38,32,0.12)" },
};
const gradeTable = {
  base: { fontSize: 11.2 },
  th: { whiteSpace: "normal", lineHeight: 1.15, padding: "6px 3px", fontSize: 10.2 },
  thSub: { fontSize: 8.9, color: "#716b5f", fontWeight: 700 },
  td: { padding: "6px 3px", fontSize: 10.9 },
  subjectCell: { padding: "6px 7px", whiteSpace: "normal", wordBreak: "keep-all", lineHeight: 1.3, fontSize: 11 },
  subjectWrap: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6, minWidth: 0 },
  subjectName: { fontWeight: 850, minWidth: 0, overflowWrap: "anywhere" },
};
const table = {
  scroll: { width: "100%", overflowX: "auto", borderRadius: 8 },
  base: { width: "100%", minWidth: 700, borderCollapse: "collapse", fontSize: 12.5 },
  th: { border: "1px solid #e6e1d3", padding: "8px 8px", background: "#f6f4ee", fontWeight: 800, fontSize: 11.5, whiteSpace: "nowrap" },
  td: { border: "1px solid #e6e1d3", padding: "8px 8px", textAlign: "center", whiteSpace: "nowrap" },
  tdLabel: { border: "1px solid #e6e1d3", padding: "8px 9px", fontWeight: 700, background: "#fbfaf6", whiteSpace: "nowrap" },
  sectionRow: { border: "1px solid #ded8c9", padding: "7px 9px", background: "#eeeae0", color: "#5f594d", fontSize: 11.5, fontWeight: 800, textAlign: "left" },
  averageTh: { background: "#e9f2e7", color: "#315132", borderColor: "#cbdcc8" },
  averageTd: { background: "#f4f9f3", borderColor: "#d7e4d4", fontWeight: 900 },
  bestAverageTd: { background: "#f1eff8", boxShadow: "inset 0 0 0 1px #c9c1df" },
};
const searchBox = {
  box: { display: "flex", alignItems: "center", gap: 8, background: "#fff", border: "1px solid #e6e1d3", borderRadius: 10, padding: "9px 13px", maxWidth: 420 },
  input: { border: "none", outline: "none", flex: 1, fontSize: 13.5, background: "transparent" },
  list: { marginTop: 8, maxWidth: 420, background: "#fff", border: "1px solid #e6e1d3", borderRadius: 10, overflow: "hidden" },
  item: { display: "flex", flexDirection: "column", alignItems: "flex-start", width: "100%", textAlign: "left", padding: "9px 13px", border: "none", background: "transparent", cursor: "pointer", borderBottom: "1px solid #e6e1d3", fontSize: 13, gap: 2 },
};
const studentBanner = {
  box: {
    background: "linear-gradient(135deg, #2f77b7 0%, #4e88c4 48%, #716ab7 100%)",
    color: "#fff",
    borderRadius: 16,
    padding: "20px 22px",
    marginBottom: 14,
    boxShadow: "0 10px 26px rgba(48,79,135,0.20)",
  },
  topRow: { display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 16, flexWrap: "wrap" },
  main: { flex: "1 1 520px", minWidth: 0 },
  actions: { flex: "0 0 auto", alignSelf: "flex-start" },
  eyebrow: { fontSize: 11.5, opacity: 0.78, fontWeight: 700, letterSpacing: "0.04em", marginBottom: 5 },
  title: { fontSize: 21, fontWeight: 500, lineHeight: 1.35 },
  titleRow: { display: "flex", alignItems: "center", gap: 9, flexWrap: "wrap", fontSize: 22, lineHeight: 1.25 },
  identity: { fontWeight: 950, letterSpacing: "-0.03em" },
  titleTag: { display: "inline-flex", alignItems: "center", justifyContent: "center", borderRadius: 999, padding: "5px 11px", background: "#fff", border: "1px solid rgba(255,255,255,.92)", color: "#315f95", fontSize: 11.5, lineHeight: 1.15, fontWeight: 950, letterSpacing: "-0.02em", boxShadow: "0 4px 12px rgba(28,55,93,.18)" },
  gradeTitleTag: { background: "#fff", borderColor: "#fff", color: "#2d6497" },
  favoritesTitleTag: { background: "#ffe480", borderColor: "#ffe480", color: "#2b3853", boxShadow: "0 4px 12px rgba(51,45,91,.20)" },
  subtitle: { marginTop: 8, fontSize: 12, lineHeight: 1.5, color: "rgba(255,255,255,.86)", fontWeight: 700 },
  admissionBox: { background: "linear-gradient(135deg,#315f9c 0%,#5e78b7 50%,#7e68ad 100%)", boxShadow: "0 10px 27px rgba(54,70,126,.22)" },
  admissionEyebrow: { color: "#dbe7ff", opacity: 1 },
  admissionTitleTag: { background: "#ffe071", borderColor: "#ffe071", color: "#28354f", boxShadow: "0 4px 12px rgba(51,45,91,.20)" },
  admissionGradeBadge: { background: "#fff", color: "#394c78", borderColor: "#fff" },
  badges: { display: "flex", flexWrap: "wrap", gap: 7, marginTop: 13 },
  badge: { display: "inline-flex", alignItems: "center", background: "rgba(255,255,255,0.13)", border: "1px solid rgba(255,255,255,0.18)", borderRadius: 999, padding: "5px 10px", fontSize: 11.5, fontWeight: 700 },
  gradeBadge: { background: "#fff", color: "#315b84", borderColor: "#fff" },
};
const categoryBadgeBase = {
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  maxWidth: "100%",
  minWidth: 42,
  minHeight: 24,
  padding: "4px 7px",
  borderRadius: 999,
  fontSize: 9.7,
  fontWeight: 900,
  lineHeight: 1.15,
  whiteSpace: "normal",
  wordBreak: "keep-all",
  overflowWrap: "anywhere",
  textAlign: "center",
  boxSizing: "border-box",
};
const courseTypeBadge = {
  base: { display: "inline-flex", flex: "0 0 auto", alignItems: "center", justifyContent: "center", minWidth: 34, padding: "3px 6px", borderRadius: 999, border: "1px solid", fontSize: 8.8, fontWeight: 900, lineHeight: 1.05, whiteSpace: "nowrap" },
};
const achievementPill = {
  base: { display: "inline-flex", alignItems: "center", justifyContent: "center", minWidth: 28, minHeight: 24, borderRadius: 999, padding: "2px 7px", fontWeight: 900 },
  a: { background: "#e7f5ea", color: "#24613a", border: "1px solid #bfe2c8" },
  b: { background: "#edf3ff", color: "#315a9b", border: "1px solid #cad8f3" },
  default: { background: "#f4f2ed", color: "#716b5f", border: "1px solid #ded9cd" },
};
const topBadge = { marginTop: 3, fontSize: 9.5, fontWeight: 900, color: "#24613a", background: "#e7f5ea", borderRadius: 999, padding: "2px 5px", display: "inline-block" };

const mockSum = {
  grid: { display: "grid", gridTemplateColumns: "repeat(3, minmax(96px, 1fr))", gap: 8, marginTop: 14, minWidth: 0 },
  card: { border: "1px solid #d6e1ee", background: "#f4f8fc", borderRadius: 12, padding: "11px 8px", textAlign: "center", minWidth: 0, overflow: "hidden" },
  label: { fontSize: 12.2, fontWeight: 900, color: "#3d6288", whiteSpace: "nowrap" },
  value: { fontSize: 27, fontWeight: 900, lineHeight: 1.12, color: "#253d59", margin: "4px 0 2px", whiteSpace: "nowrap" },
  caption: { fontSize: 10.5, color: "#788697" },
};
const absoluteGradePill = {
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  minHeight: 26,
  padding: "4px 10px",
  borderRadius: 999,
  background: "#f3f1eb",
  color: "#716b5f",
  border: "1px dashed #cfc8b9",
  fontSize: 11,
  fontWeight: 800,
};
const admissionHero = {
  card: {
    background: "linear-gradient(135deg, #f3f8f1 0%, #ffffff 72%)",
    borderColor: "#cfdfca",
  },
  headerRow: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: 18,
    flexWrap: "wrap",
  },
  heading: { flex: "1 1 430px", minWidth: 0 },
  content: {
    minHeight: 164,
    display: "flex",
    flexDirection: "column",
    justifyContent: "flex-start",
  },
};

const admissionModeSwitch = {
  box: { display: "inline-flex", gap: 3, padding: 3, borderRadius: 10, background: "#efede7", border: "1px solid #ded9cd" },
  button: { border: "none", background: "transparent", color: "#716b5f", borderRadius: 7, padding: "7px 10px", fontSize: 10.8, fontWeight: 850, cursor: "pointer", whiteSpace: "nowrap" },
  active: { background: "#2f4b32", color: "#fff", boxShadow: "0 1px 3px rgba(43,38,32,0.14)" },
  darkBox: { display: "inline-flex", gap: 3, padding: 3, borderRadius: 11, background: "rgba(255,255,255,0.11)", border: "1px solid rgba(255,255,255,0.18)", backdropFilter: "blur(3px)" },
  darkButton: { border: "none", background: "transparent", color: "rgba(255,255,255,0.78)", borderRadius: 8, padding: "8px 11px", fontSize: 10.8, fontWeight: 900, cursor: "pointer", whiteSpace: "nowrap" },
  darkActive: { background: "#fff", color: "#315132", boxShadow: "0 1px 4px rgba(0,0,0,0.16)" },
  printButton: { display: "inline-flex", alignItems: "center", gap: 4, border: "1px solid rgba(255,255,255,0.38)", borderRadius: 8, background: "transparent", color: "#fff", padding: "8px 9px", fontSize: 9.6, fontWeight: 900, cursor: "pointer", whiteSpace: "nowrap" },
};
const CURRICULUM_TYPE_SUMMARY_META = {
  commonSubjectMethod: { accent: "#66737d", color: "#48545f", badge: "#eef1f3", border: "#c9d0d5", background: "#f8f9fa" },
  generalElectiveMethod: { accent: "#5f8a84", color: "#3f6862", badge: "#eaf2f0", border: "#bfd2ce", background: "#f7fbfa" },
  careerElectiveMethod: { accent: "#8b758d", color: "#6d5a70", badge: "#f1edf2", border: "#d4c8d5", background: "#faf8fa" },
  convergenceElectiveMethod: { accent: "#9a7963", color: "#7b604e", badge: "#f4eee9", border: "#dccdc2", background: "#fbf9f7" },
};
const curriculumTypeSummary = {
  wrap: { marginTop: 12 },
  headingRow: { display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 8, flexWrap: "wrap", marginBottom: 8 },
  heading: { fontSize: 11.8, color: "#332e27" },
  caption: { fontSize: 9.5, color: "#857d70" },
  grid: { display: "grid", gridTemplateColumns: "repeat(4, minmax(0, 1fr))", gap: 8 },
  card: { minWidth: 0, border: "1px solid #e3e0d9", borderTop: "3px solid", borderRadius: 10, padding: "9px 9px 8px", boxShadow: "0 1px 0 rgba(60,55,45,0.03)" },
  cardHeader: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 5, marginBottom: 7 },
  typeBadge: { display: "inline-flex", alignItems: "center", justifyContent: "center", border: "1px solid", borderRadius: 7, padding: "3px 7px", fontSize: 9.2, fontWeight: 900, whiteSpace: "nowrap" },
  total: { fontSize: 8.8, color: "#766f63", fontWeight: 800, whiteSpace: "nowrap" },
  methodRows: { display: "grid", gap: 4 },
  methodRow: { display: "grid", gap: 4 },
  method: { display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", minWidth: 0, minHeight: 31, borderRadius: 7, padding: "3px 2px", background: "rgba(255,255,255,0.72)", border: "1px solid rgba(80,75,65,0.10)", color: "#625c52" },
  methodValue: { fontSize: 10.5, lineHeight: 1.05, color: "#3d3933" },
  methodLabel: { marginTop: 2, fontSize: 7.8, fontWeight: 800, whiteSpace: "normal",
    lineHeight: 1.18,
    overflowWrap: "anywhere", letterSpacing: "-0.15px" },
};

const curriculumSummary = {
  grid: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(125px, 1fr))", gap: 8, marginTop: 12 },
  card: { display: "flex", alignItems: "baseline", justifyContent: "center", gap: 7, borderRadius: 11, padding: "10px 10px", fontSize: 10.8, fontWeight: 800 },
  rank: { background: "#edf7e6", color: "#3e6b2f", border: "1px solid #cfe3c1" },
  achievement: { background: "#fff4d5", color: "#7a5b19", border: "1px solid #ecd89f" },
  mixed: { background: "#e7f3fb", color: "#2d617c", border: "1px solid #c1ddea" },
  career: { background: "#f1ebfa", color: "#624a8a", border: "1px solid #d8caec" },
  convergence: { background: "#fff0e2", color: "#8e5522", border: "1px solid #efd0b2" },
  qualitative: { background: "#f0ebfb", color: "#5e4c88", border: "1px solid #d7ccef" },
  excluded: { background: "#fdebea", color: "#944845", border: "1px solid #efc9c6" },
};
const achievementAdvice = {
  box: { marginTop: 12, borderRadius: 12, padding: "12px 13px", border: "1px solid #ded9cd", background: "#faf9f5", color: "#514b42" },
  neutral: { background: "#faf9f5", borderColor: "#ded9cd" },
  warning: { background: "#fff7e8", borderColor: "#ead29f" },
  positive: { background: "#eef8f0", borderColor: "#c9e1ce" },
  header: { display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 10, flexWrap: "wrap" },
  eyebrow: { fontSize: 9.8, fontWeight: 900, color: "#786f62", letterSpacing: "0.03em" },
  title: { marginTop: 3, fontSize: 12.2, fontWeight: 900, lineHeight: 1.45 },
  countBadge: { display: "inline-flex", alignItems: "center", borderRadius: 999, padding: "5px 9px", background: "#fff", border: "1px solid rgba(80,75,65,0.18)", fontSize: 9.8, fontWeight: 900, whiteSpace: "nowrap" },
  metrics: { display: "flex", gap: 6, flexWrap: "wrap", marginTop: 10 },
  metric: { display: "inline-flex", gap: 4, alignItems: "center", background: "rgba(255,255,255,0.72)", border: "1px solid rgba(80,75,65,0.12)", borderRadius: 999, padding: "4px 8px", fontSize: 9.6, fontWeight: 750 },
  comments: { display: "grid", gap: 5, marginTop: 10, fontSize: 10.3, lineHeight: 1.55, color: "#5f594d" },
};
const curriculumDataWarning = {
  margin: "0 0 12px",
  padding: "9px 11px",
  borderRadius: 10,
  background: "#fff7df",
  border: "1px solid #ead9a2",
  color: "#72591c",
  fontSize: 10.8,
  fontWeight: 750,
  lineHeight: 1.5,
};
const curriculumMethodBadge = {
  base: { display: "inline-flex", flexDirection: "column", alignItems: "center", justifyContent: "center", width: "auto", minWidth: 48, maxWidth: "96%",
    boxSizing: "border-box", minHeight: 20, padding: "3px 7px", borderRadius: 7, fontSize: 8.3, fontWeight: 900, lineHeight: 1.12, whiteSpace: "normal", wordBreak: "keep-all", letterSpacing: "-0.15px" },
  line: { display: "block", whiteSpace: "nowrap" },
  rank: { background: "#eaf2ee", color: "#416356", border: "1px solid #c8d9d2" },
  achievement: { background: "#f5f0e7", color: "#745f3f", border: "1px solid #dfd2bd" },
  mixed: { background: "#edf1f6", color: "#4d6278", border: "1px solid #cdd7e1" },
  qualitative: { background: "#f1edf3", color: "#695772", border: "1px solid #d6cad8" },
  excluded: { background: "#f5eded", color: "#865453", border: "1px solid #e1cccc" },
  empty: { background: "#f5f4f1", color: "#a09a8f", border: "1px solid #e0ddd6" },
  other: { background: "#eff1f2", color: "#515a61", border: "1px solid #d8dcde" },
};
const admissionSummary = {
  grid: { display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 8, marginTop: 12 },
  card: { display: "flex", alignItems: "baseline", justifyContent: "center", gap: 7, borderRadius: 11, padding: "10px 12px", fontSize: 11.5, fontWeight: 800 },
  success: { background: "#eaf6ec", color: "#2d6238", border: "1px solid #c8e2cd" },
  danger: { background: "#fff0f0", color: "#963f3f", border: "1px solid #edcccc" },
  neutral: { background: "#f4f2ed", color: "#716b5f", border: "1px solid #ded9cd" },
};
const admissionToolbar = {
  box: { display: "flex", flexDirection: "column", gap: 8, marginBottom: 13 },
  primaryRow: { display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" },
  secondaryRow: { display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" },
  filterCluster: { display: "inline-flex", alignItems: "center", gap: 7, flexWrap: "nowrap", minHeight: 38, padding: "4px 7px", background: "#faf9f6", border: "1px solid #e6e2da", borderRadius: 9 },
  filterLabel: { fontSize: 9.1, fontWeight: 900, color: "#766f63", whiteSpace: "nowrap", paddingRight: 2 },
  filterGroup: { display: "flex", alignItems: "center", gap: 4, flexWrap: "nowrap" },
};
const GRADES_UI_CSS = `
.kd-counsel-flow button:focus-visible,.kd-consult-linkhub button:focus-visible{outline:2px solid #5f86ae;outline-offset:2px}
.kd-counsel-flow>div:first-child>div>b{display:block;font-size:12.5px;color:#304a68}.kd-counsel-flow>div:first-child>div>span{display:block;margin-top:2px;font-size:10px;line-height:1.45;color:#758296;word-break:keep-all}
.kd-counsel-flow>div:last-child button b{font-size:11px;line-height:1.25}.kd-counsel-flow>div:last-child button small{font-size:8.8px;line-height:1.3;color:#8490a0}.kd-counsel-flow button[style*="background: rgb(238, 245, 252)"] small{color:#5d7895}
.kd-consult-linkhub>div:first-child>span{width:fit-content;display:inline-flex;padding:3px 7px;border-radius:999px;background:#e8f2fb;color:#315f91;font-size:9px;font-weight:950}.kd-consult-linkhub>div:first-child>b{font-size:12.5px;color:#304a68;line-height:1.35}.kd-consult-linkhub>div:first-child>small{font-size:9.8px;line-height:1.5;color:#778598;word-break:keep-all}
.kd-consult-linkhub>div:nth-child(2)>span{display:grid;justify-items:center;gap:2px;padding:7px 8px;border:1px solid #dde5ed;border-radius:9px;background:#fff}.kd-consult-linkhub>div:nth-child(2) small{font-size:8.5px;color:#8792a1}.kd-consult-linkhub>div:nth-child(2) b{font-size:11px;color:#31516f}
@media(max-width:900px){.kd-counsel-flow>div:last-child{grid-template-columns:repeat(2,minmax(0,1fr))!important}.kd-consult-linkhub{grid-template-columns:1fr auto!important}.kd-consult-linkhub>div:last-child{grid-column:1/-1;justify-content:flex-start!important}}
@media(max-width:620px){.kd-counsel-flow>div:last-child{grid-template-columns:1fr!important}.kd-counsel-flow button em{display:none}.kd-consult-linkhub{grid-template-columns:1fr!important}.kd-consult-linkhub>div:nth-child(2){grid-template-columns:1fr 1fr!important}.kd-consult-linkhub>div:last-child{grid-column:auto!important}.kd-consult-linkhub>div:last-child button{flex:1 1 auto}}
`;
const staffToolNav = {
  wrap: { marginBottom: 18, padding: "11px 13px", borderRadius: 13, border: "1px solid #dce2ec", background: "linear-gradient(135deg,#f7f9fc,#ffffff)", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap", boxShadow: "0 4px 14px rgba(58,72,96,.05)" },
  heading: { display: "flex", alignItems: "center", gap: 9, color: "#405575" },
  headingText: { display: "grid", gap: 2, fontSize: 12.5, lineHeight: 1.25 },
  buttons: { display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" },
  button: { display: "inline-flex", alignItems: "center", gap: 6, borderWidth: 1, borderStyle: "solid", borderColor: "#d6dce7", borderRadius: 9, background: "#fff", color: "#687386", padding: "7px 10px", fontSize: 11.5, fontWeight: 850, cursor: "pointer" },
  active: { background: "#405b86", color: "#fff", borderColor: "#405b86", boxShadow: "0 4px 10px rgba(64,91,134,.18)" },
};
const counselFlow = {
  wrap: { marginBottom: 18, padding: 12, border: "1px solid #d7e1eb", borderRadius: 14, background: "linear-gradient(135deg,#f8fbff,#fbfcfd)", display: "grid", gap: 9, boxShadow: "0 4px 14px rgba(48,72,102,.04)" },
  head: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap", color: "#5d6d82" },
  favoriteCount: { display: "inline-flex", alignItems: "center", gap: 5, minHeight: 28, padding: "0 9px", borderRadius: 999, background: "#fff7d9", border: "1px solid #ead9a1", color: "#7d651e", fontSize: 10, fontWeight: 950 },
  steps: { display: "grid", gridTemplateColumns: "repeat(4,minmax(0,1fr))", gap: 6 },
  step: { position: "relative", minWidth: 0, minHeight: 54, display: "grid", gridTemplateColumns: "28px minmax(0,1fr) auto", alignItems: "center", gap: 7, padding: "7px 9px", borderWidth: 1, borderStyle: "solid", borderColor: "#dde5ee", borderRadius: 10, background: "#fff", color: "#5e6b7e", cursor: "pointer", textAlign: "left" },
  stepActive: { borderColor: "#7397bc", background: "#eef5fc", color: "#294d74", boxShadow: "0 3px 10px rgba(49,95,145,.10)" },
  stepNumber: { width: 25, height: 25, display: "inline-flex", alignItems: "center", justifyContent: "center", borderRadius: 999, background: "#eef2f6", color: "#708096", fontSize: 9.5, fontWeight: 950 },
  stepNumberActive: { background: "#315f91", color: "#fff" },
  stepText: { minWidth: 0, display: "grid", gap: 2 },
  arrow: { fontStyle: "normal", color: "#a2acb9", fontSize: 17, fontWeight: 500 },
};
const admissionFieldBadge = {
  wrap: { display: "flex", alignItems: "center", justifyContent: "center", gap: 3, flexWrap: "wrap" },
  base: { display: "inline-flex", alignItems: "center", justifyContent: "center", border: "1px solid", borderRadius: 999, padding: "3px 6px", fontSize: 8.7, fontWeight: 900, lineHeight: 1, whiteSpace: "nowrap" },
};
const fieldFilterButton = {
  base: { display: "inline-flex", alignItems: "center", gap: 4, border: "1px solid #ded9cd", borderRadius: 999, background: "#fff", color: "#5f594d", padding: "6px 8px", fontSize: 10, fontWeight: 850, cursor: "pointer", whiteSpace: "nowrap" },
  active: { background: "#2f4b32", color: "#fff", borderColor: "#2f4b32" },
  count: { display: "inline-flex", alignItems: "center", justifyContent: "center", minWidth: 16, height: 16, borderRadius: 99, background: "rgba(255,255,255,0.25)", fontSize: 8.5, fontWeight: 900 },
};
const requirementFilterButton = {
  base: { display: "inline-flex", alignItems: "center", gap: 5, border: "1px solid #d9d4c8", background: "#fff", color: "#514b42", borderRadius: 999, padding: "4px 8px", fontSize: 10, fontWeight: 850, cursor: "pointer" },
  active: { background: "#2f4b32", color: "#fff", borderColor: "#2f4b32" },
  count: { display: "inline-flex", minWidth: 17, height: 17, alignItems: "center", justifyContent: "center", borderRadius: 999, background: "rgba(128,128,128,0.14)", fontSize: 8.8, fontWeight: 900 },
};
const admissionStatus = {
  base: { display: "inline-flex", alignItems: "center", justifyContent: "center", minWidth: 64, padding: "6px 10px", borderRadius: 999, fontSize: 11, fontWeight: 900, margin: "1px 0" },
  success: { background: "#e7f5ea", color: "#24613a", border: "1px solid #bfe2c8" },
  danger: { background: "#fff0f0", color: "#9a4242", border: "1px solid #efcaca" },
  warning: { background: "#fff6df", color: "#805f1d", border: "1px solid #efddae" },
  noMinimum: { background: "#eef1ff", color: "#4f4a91", border: "1px solid #d3d1f2" },
  neutral: { background: "#f4f2ed", color: "#716b5f", border: "1px solid #ded9cd" },
};
const consultationView = {
  linkHub:{display:"grid",gridTemplateColumns:"minmax(0,1fr) auto auto",gap:12,alignItems:"center",padding:"13px 14px",border:"1px solid #d5e1ec",borderRadius:14,background:"linear-gradient(135deg,#f7fbff,#f9fbf8)"},
  linkHubCopy:{minWidth:0,display:"grid",gap:4,color:"#6b798b",fontSize:11.5,lineHeight:1.5},
  linkHubStats:{display:"grid",gridTemplateColumns:"repeat(3,minmax(72px,1fr))",gap:6},
  linkHubActions:{display:"flex",alignItems:"center",justifyContent:"flex-end",gap:6,flexWrap:"wrap"},
  linkHubButton:{minHeight:36,display:"inline-flex",alignItems:"center",justifyContent:"center",gap:5,border:"1px solid #ccd9e6",borderRadius:9,padding:"0 11px",background:"#fff",color:"#43617f",fontSize:11,fontWeight:900,cursor:"pointer",whiteSpace:"nowrap"},
  linkHubPrimary:{background:"#315f91",borderColor:"#315f91",color:"#fff"},
  card:{border:"1px solid #dce3ee",borderRadius:15,padding:16,background:"linear-gradient(135deg,#ffffff,#f7f9fd)",display:"grid",gap:13},
  editor:{display:"grid",gap:9,padding:12,borderRadius:12,background:"#f5f8fc",border:"1px solid #dce4ef"},
  editorTop:{display:"flex",alignItems:"center",justifyContent:"space-between",gap:10,flexWrap:"wrap"},
  dateLabel:{display:"inline-flex",alignItems:"center",gap:7,fontSize:11,fontWeight:900,color:"#5f6c7e"},
  dateInput:{border:"1px solid #d4dce8",borderRadius:8,padding:"7px 9px",background:"#fff",fontSize:11.5},
  authorBadge:{display:"inline-flex",alignItems:"center",gap:5,borderRadius:999,padding:"5px 9px",background:"#eaf0fa",color:"#345b8b",border:"1px solid #cfdaea",fontSize:10.5,fontWeight:900},
  textarea:{width:"100%",minHeight:96,resize:"vertical",border:"1px solid #d4dce8",borderRadius:10,padding:"10px 11px",fontSize:12.5,lineHeight:1.55,outline:"none",boxSizing:"border-box",background:"#fff"},
  fileRow:{display:"flex",alignItems:"center",justifyContent:"space-between",gap:8,flexWrap:"wrap"},
  fileButton:{display:"inline-flex",alignItems:"center",gap:6,border:"1px solid #cfd9e7",borderRadius:9,padding:"7px 10px",background:"#fff",color:"#315a86",fontSize:11,fontWeight:900,cursor:"pointer"},
  fileHint:{fontSize:10.3,color:"#7b8491"},
  pendingFiles:{display:"flex",gap:6,flexWrap:"wrap"},
  pendingFile:{display:"inline-flex",alignItems:"center",gap:5,maxWidth:"100%",border:"1px solid #d8e1ed",borderRadius:8,padding:"5px 7px",background:"#fff",fontSize:10.3,color:"#42536a"},
  pendingRemove:{display:"inline-flex",alignItems:"center",justifyContent:"center",width:19,height:19,border:0,borderRadius:6,background:"#eef1f5",color:"#7b8491",cursor:"pointer"},
  fileError:{padding:"8px 10px",borderRadius:8,background:"#fff0f0",color:"#9a4242",border:"1px solid #efcaca",fontSize:10.8},
  attachmentList:{display:"flex",gap:6,flexWrap:"wrap",marginTop:8},
  attachmentLink:{display:"inline-flex",alignItems:"center",justifyContent:"space-between",gap:9,maxWidth:"100%",border:"1px solid #d8e1ed",borderRadius:8,padding:"6px 8px",background:"#f7faff",color:"#315a86",fontSize:10.5,cursor:"pointer"},
  saveButton:{justifySelf:"end",display:"inline-flex",alignItems:"center",gap:6,border:0,borderRadius:9,padding:"8px 12px",background:"#315f95",color:"#fff",fontSize:11.5,fontWeight:900,cursor:"pointer"},
  readOnlyNotice:{padding:"9px 11px",borderRadius:9,background:"#f4f6f9",color:"#707a88",fontSize:11.5,border:"1px solid #e0e5ec"},
  notes:{display:"grid",gap:8},
  note:{border:"1px solid #e2e6ed",borderRadius:11,padding:"11px 12px",background:"#fff"},
  noteHeader:{display:"flex",alignItems:"center",justifyContent:"space-between",gap:10,marginBottom:7},
  noteMeta:{display:"flex",alignItems:"center",gap:8,flexWrap:"wrap",fontSize:11,color:"#7b8491"},
  noteText:{margin:0,whiteSpace:"pre-wrap",fontSize:12.2,lineHeight:1.6,color:"#354052"},
  deleteButton:{border:0,borderRadius:7,padding:"5px 7px",background:"#f5eeee",color:"#985050",fontSize:10.5,fontWeight:850,cursor:"pointer"},
  empty:{padding:"18px",borderRadius:10,background:"#fafafa",color:"#8a9099",textAlign:"center",fontSize:11.5,border:"1px dashed #dfe3e8"},
};
const favoriteView = {
  grid:{display:"grid",gridTemplateColumns:"1fr",gap:14},
  card:{border:"1px solid #d8e1ed",borderRadius:15,padding:15,background:"linear-gradient(135deg,#fff,#f7f9fd)",display:"grid",gap:13,boxShadow:"0 5px 16px rgba(46,58,78,.045)",minWidth:0},
  header:{display:"flex",justifyContent:"space-between",alignItems:"flex-start",gap:12,flexWrap:"wrap",minWidth:0},
  linkCluster:{display:"flex",alignItems:"center",justifyContent:"flex-end",gap:6,flexWrap:"wrap",padding:"5px 6px",borderRadius:10,background:"#f4f7fb",border:"1px solid #e0e6ef"},
  linkClusterLabel:{fontSize:9.5,fontWeight:950,color:"#78869a",padding:"0 3px",whiteSpace:"nowrap"},
  link:{display:"inline-flex",alignItems:"center",justifyContent:"center",gap:5,minHeight:34,border:"1px solid #c9d5e4",background:"#fff",color:"#2e5784",borderRadius:9,padding:"0 10px",fontSize:10.5,fontWeight:900,cursor:"pointer",whiteSpace:"nowrap"},
  linkPrimary:{background:"#315f91",borderColor:"#315f91",color:"#fff"},
  sourceGrid:{display:"grid",gridTemplateColumns:"repeat(3,minmax(0,1fr))",gap:9,minWidth:0},
  sourceBox:{display:"grid",alignContent:"start",gap:7,minHeight:112,padding:"12px",borderRadius:11,background:"#f7f9fc",border:"1px solid #dce4ee",minWidth:0,overflow:"hidden"},
  sourceLabel:{fontSize:10.5,fontWeight:950,color:"#5f6e83",lineHeight:1.3},
  sourceValue:{fontSize:12.8,fontWeight:850,color:"#243852",lineHeight:1.4,wordBreak:"keep-all",overflowWrap:"anywhere"},
  sourceHeadline:{display:"flex",alignItems:"center",gap:10,flexWrap:"wrap",fontSize:11,color:"#5e6d82"},
  sourceMetrics:{display:"grid",gridTemplateColumns:"repeat(2,minmax(0,1fr))",gap:7,minWidth:0},
  sourceMetric:{minWidth:0,display:"grid",gap:3,padding:"8px",borderRadius:8,background:"#fff",border:"1px solid #e0e6ef",fontSize:11,color:"#2f425d",overflowWrap:"anywhere"},
  sourceDetail:{fontSize:10.5,color:"#748093",lineHeight:1.5,wordBreak:"keep-all",overflowWrap:"anywhere"},
  naviCutList:{display:"grid",gap:5,minWidth:0},
  naviCutPill:{display:"grid",gap:2,padding:"6px 7px",border:"1px solid #d7e2ef",borderRadius:8,background:"#fff",minWidth:0},
  itemNaviCuts:{display:"flex",alignItems:"center",gap:5,flexWrap:"wrap",marginTop:2},
  items:{display:"grid",gap:6},
  item:{display:"flex",alignItems:"center",gap:8,padding:"9px 10px",borderRadius:10,background:"#fff",border:"1px solid #e4e8ef",minWidth:0,flexWrap:"wrap"},
  filters:{display:"flex",alignItems:"center",gap:6,flexWrap:"wrap",padding:"7px",borderRadius:11,background:"#f4f7fb",border:"1px solid #e0e6ef"},
  filterButton:{display:"inline-flex",alignItems:"center",gap:5,border:"1px solid #d6deea",borderRadius:999,padding:"6px 9px",background:"#fff",color:"#586679",fontSize:10.8,fontWeight:900,cursor:"pointer"},
  filterActive:{background:"#315f95",borderColor:"#315f95",color:"#fff"},
  filteredEmpty:{padding:"16px",borderRadius:10,background:"#fafbfc",border:"1px dashed #dce2eb",color:"#7d8692",textAlign:"center",fontSize:11.5},
  universityTitle:{fontSize:15,color:"#202e43",lineHeight:1.35,fontWeight:900,wordBreak:"keep-all",overflowWrap:"anywhere"},
  universityCount:{fontSize:10.5,color:"#738095"},
  kindBadge:{display:"inline-flex",justifySelf:"start",borderRadius:999,padding:"2px 6px",background:"#eef3fa",color:"#315a86",fontSize:8.8,fontWeight:900},
  itemText:{display:"grid",gap:3,flex:"1 1 220px",minWidth:0,fontSize:11.5,wordBreak:"keep-all",overflowWrap:"anywhere"},
  itemLink:{display:"inline-flex",alignItems:"center",gap:3,border:"1px solid #d5deea",background:"#fff",color:"#315a86",borderRadius:7,padding:"5px 7px",fontSize:9.8,fontWeight:850,cursor:"pointer",whiteSpace:"nowrap"},
  remove:{border:0,background:"#f2f3f5",color:"#777f8a",borderRadius:7,padding:"5px 7px",fontSize:10.5,fontWeight:800,cursor:"pointer"},
};
const admissionTable = {
  favoriteHead:{width:34,padding:"6px 2px",color:"#b58a00",fontSize:12},
  favoriteCell:{padding:"5px 2px",textAlign:"center",background:"#fbfcfe"},
  universityWrap:{display:"grid",justifyItems:"center",gap:4,minWidth:0},
  starButton:{display:"inline-flex",alignItems:"center",justifyContent:"center",width:22,height:22,borderRadius:7,border:"1px solid #dedfe4",background:"#fff",color:"#a0a5ad",cursor:"pointer"},
  starButtonActive:{background:"#0f1a2e",borderColor:"#0f1a2e",color:"#ffd84d"},
  caseLink:{border:0,background:"#eef3fa",color:"#315a86",borderRadius:999,padding:"3px 6px",fontSize:8.1,fontWeight:850,cursor:"pointer",whiteSpace:"nowrap"},
  caseBadge:{display:"inline-flex",alignItems:"center",justifyContent:"center",background:"#eef3fa",color:"#315a86",borderRadius:999,padding:"3px 6px",fontSize:8.1,fontWeight:850,whiteSpace:"nowrap"},
  base: {
    width: "100%",
    borderCollapse: "collapse",
    tableLayout: "fixed",
    fontSize: 10.6,
  },
  th: {
    border: "1px solid #e6e1d3",
    padding: "8px 5px",
    background: "#f6f4ee",
    color: "#332e27",
    fontWeight: 900,
    fontSize: 9.0,
    lineHeight: 1.18,
    textAlign: "center",
    whiteSpace: "normal",
    wordBreak: "keep-all",
  },
  td: {
    border: "1px solid #e6e1d3",
    padding: "7px 4px",
    textAlign: "center",
    verticalAlign: "middle",
    whiteSpace: "normal",
    wordBreak: "keep-all",
    overflowWrap: "break-word",
    lineHeight: 1.38,
    fontSize: 9.1,
    overflow: "hidden",
  },
  stickyHead: { position: "sticky", left: 0, zIndex: 4, boxShadow: "3px 0 7px rgba(43,38,32,.06)" },
  university: {
    position: "sticky",
    left: 0,
    zIndex: 2,
    fontWeight: 900,
    textAlign: "center",
    background: "#fbfaf6",
    color: "#2b2620",
    lineHeight: 1.35,
    fontSize: 9.5,
    overflowWrap: "anywhere",
    boxShadow: "3px 0 7px rgba(43,38,32,.045)",
  },
  text: { textAlign: "left", verticalAlign: "top" },
  regionCell: { padding: "7px 3px", overflow: "visible" },
  fieldCell: { padding: "5px 2px" },
  regionFieldCell: { padding: "5px 3px" },
  regionFieldStack: { display: "grid", justifyItems: "center", gap: 5, minWidth: 0 },
  regionCompact: { padding: "3px 5px", fontSize: 8.8 },
  department: { textAlign: "center", verticalAlign: "middle", paddingLeft: 7, paddingRight: 7 },
  reflectionCell: { textAlign: "center", verticalAlign: "middle", padding: "6px 3px" },
  curriculumCell: { border: "1px solid #e6e1d3", padding: "6px 2px", textAlign: "center", verticalAlign: "middle", whiteSpace: "normal", wordBreak: "keep-all" },
  noteCell: { padding: "6px 5px", background: "#fffefa" },
  subjectCell: { padding: "6px 3px", verticalAlign: "middle" },
  statusCell: { padding: "8px 8px" },
  primaryText: { fontWeight: 900, color: "#2b2620", lineHeight: 1.3, textAlign: "center" },
  detailStack: { display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 4, width: "100%" },
  detailGroup: { display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 0, maxWidth: "100%" },
  detailLine: { display: "block", maxWidth: "100%", color: "#25211c", fontSize: 11, fontWeight: 900, lineHeight: 1.35, whiteSpace: "normal", wordBreak: "keep-all", overflowWrap: "break-word", letterSpacing: "-0.1px" },
  trackLine: { display: "inline-flex", maxWidth: "100%", padding: "3px 7px", borderRadius: 7, color: "#4f5870", background: "#eef1f7", border: "1px solid #dce1eb", fontSize: 9.7, fontWeight: 800, lineHeight: 1.25, whiteSpace: "normal", wordBreak: "keep-all" },
  secondaryText: { color: "#716b5f", fontSize: 9.7, lineHeight: 1.45 },
  minimumDetail: { color: "#8a8578", fontSize: 9.2, marginTop: 4, lineHeight: 1.3 },
  empty: { color: "#aaa393", fontSize: 9.7, fontWeight: 700 },
};
const reflectionBadge = {
  display: "inline-flex",
  flexDirection: "column",
  alignItems: "center",
  justifyContent: "center",
  width: "auto",
  maxWidth: "98%",
  padding: "5px 7px",
  borderRadius: 4,
  background: "#f7f8f8",
  border: "1px solid #e2e5e6",
  borderLeft: "1.5px solid #8d989f",
  color: "#4d565c",
  fontSize: 10.15,
  fontWeight: 880,
  lineHeight: 1.22,
  whiteSpace: "normal",
  wordBreak: "keep-all",
};
const reflectionBadgeLine = {
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  minHeight: 11,
  whiteSpace: "normal",
};
const reflectionBadgePlus = {
  marginRight: 2,
  color: "#7d7467",
  fontSize: 9.3,
  fontWeight: 900,
};
const specialNoteStyle = {
  box: {
    display: "flex",
    flexDirection: "column",
    gap: 4,
    padding: "5px 6px",
    borderRadius: 7,
    background: "#faf8f2",
    color: "#514b42",
    fontSize: 9.5,
    lineHeight: 1.5,
    wordBreak: "keep-all",
    overflowWrap: "anywhere",
  },
  row: { display: "grid", gridTemplateColumns: "7px minmax(0, 1fr)", gap: 2, alignItems: "start" },
  bullet: { color: "#9a7b44", fontWeight: 900, lineHeight: 1.45 },
  label: { color: "#332e27", marginRight: 4, fontWeight: 900 },
};
const subjectRule = {
  text: {
    display: "inline-block",
    maxWidth: "94%",
    boxSizing: "border-box",
    padding: "3px 5px",
    borderRadius: 6,
    background: "#f2f6f7",
    border: "1px solid #d6e1e3",
    color: "#36575b",
    fontSize: 9.3,
    fontWeight: 900,
    lineHeight: 1.18,
    whiteSpace: "normal",
    wordBreak: "keep-all",
    overflowWrap: "anywhere",
    letterSpacing: "-0.2px",
  },
};

const admissionStatusInlineDanger = {
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  width: "fit-content",
  marginTop: 3,
  padding: "3px 6px",
  borderRadius: 999,
  border: "1px solid #efb6b6",
  background: "#fff0f0",
  color: "#b22f2f",
  fontSize: 8.8,
  fontWeight: 950,
  lineHeight: 1,
  whiteSpace: "nowrap",
};

const minimumBadge = {
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  minWidth: 48,
  padding: "5px 7px",
  borderRadius: 8,
  background: "#fff5df",
  border: "1px solid #ead39f",
  color: "#76551b",
  fontSize: 10.7,
  fontWeight: 900,
  whiteSpace: "nowrap",
};
const eachMinimumBadge = {
  background: "#eef3ff",
  border: "1px solid #cbd8ef",
  color: "#3f5680",
  whiteSpace: "normal",
  lineHeight: 1.2,
  textAlign: "center",
};

const noMinimumBadge = {
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  padding: "5px 7px",
  borderRadius: 8,
  background: "#eef1ff",
  border: "1px solid #d3d1f2",
  color: "#4f4a91",
  fontSize: 9.8,
  fontWeight: 900,
  whiteSpace: "nowrap",
};
const studentSumBadge = {
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  padding: "5px 6px",
  borderRadius: 8,
  background: "#eef3ff",
  border: "1px solid #c8d5ef",
  color: "#355b8d",
  fontSize: 10.6,
  fontWeight: 900,
  whiteSpace: "nowrap",
};

const eachStudentBadge = {
  background: "#f3efff",
  border: "1px solid #d9cff1",
  color: "#604f8a",
  letterSpacing: "0.2px",
};

const regionBadge = {
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  gap: 2,
  maxWidth: "100%",
  boxSizing: "border-box",
  borderRadius: 999,
  padding: "3px 5px",
  background: "#f0f5ee",
  border: "1px solid #d1dfcd",
  color: "#3d5c3a",
  fontSize: 9,
  fontWeight: 850,
  lineHeight: 1.15,
  whiteSpace: "nowrap",
};
const pdfLinkStyle = {
  display: "inline-flex",
  alignItems: "center",
  gap: 4,
  borderRadius: 7,
  padding: "6px 8px",
  background: "#eef3ff",
  border: "1px solid #cad8f3",
  color: "#315a9b",
  fontSize: 10.8,
  fontWeight: 800,
  textDecoration: "none",
  whiteSpace: "nowrap",
};
const pdfLinkCompactStyle = {
  gap: 2,
  padding: "4px 5px",
  borderRadius: 6,
  fontSize: 9.2,
};
const admissionDocs = {
  tableWrap: { width: "100%", overflowX: "auto", border: "1px solid #e2e5eb", borderRadius: 11, background: "#fff" },
  table: { width: "100%", minWidth: 880, borderCollapse: "collapse", tableLayout: "fixed", fontSize: 11.2, color: "#344154" },
  university: { display: "block", fontSize: 12, lineHeight: 1.35, color: "#24354b", wordBreak: "keep-all", overflowWrap: "anywhere" },
  typeBadge: { display: "inline-flex", alignItems: "center", justifyContent: "center", borderRadius: 999, padding: "4px 7px", background: "#eef3fa", border: "1px solid #d4dfed", color: "#315a86", fontSize: 9.8, fontWeight: 900, whiteSpace: "nowrap" },
  primaryText: { fontSize: 11.5, fontWeight: 850, lineHeight: 1.4, color: "#38495f", wordBreak: "keep-all", overflowWrap: "anywhere" },
  fileName: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontSize: 10.8, color: "#5f6876" },
  fileMeta: { marginTop: 3, fontSize: 9.7, color: "#9098a4" },
  actions: { display: "flex", alignItems: "center", justifyContent: "center", gap: 5, flexWrap: "wrap" },
};
const pdfAdmin = {
  formGrid: { display: "grid", gridTemplateColumns: "repeat(2, minmax(150px, 1fr))", gap: 10, marginBottom: 12 },
  label: { display: "flex", flexDirection: "column", gap: 5, fontSize: 11.5, fontWeight: 800, color: "#5f594d" },
  input: { width: "100%", boxSizing: "border-box", border: "1px solid #ddd7c9", borderRadius: 8, background: "#fff", padding: "8px 10px", fontSize: 12.5, color: "#2b2620", outline: "none" },
  notice: { display: "flex", alignItems: "flex-start", gap: 7, marginTop: 12, borderRadius: 9, padding: "9px 10px", background: "#fff8e6", border: "1px solid #f0dca0", color: "#765e1a", fontSize: 10.8, lineHeight: 1.55 },
  deleteButton: { display: "inline-flex", alignItems: "center", gap: 4, border: "1px solid #efcaca", background: "#fff5f5", color: "#9a4242", borderRadius: 7, padding: "6px 8px", fontSize: 10.8, fontWeight: 800, cursor: "pointer" },
  sectionTitle: { fontSize: 12.5, fontWeight: 900, color: "#3d5c3a", marginBottom: 9 },
  divider: { height: 1, background: "#e7e2d6", margin: "18px 0" },
  progress: { display: "flex", alignItems: "center", gap: 7, marginTop: 10, color: "#3d5c3a", fontSize: 11.5, fontWeight: 800 },
  batchStatus: { display: "flex", gap: 8, flexWrap: "wrap", marginTop: 9, padding: "8px 10px", borderRadius: 9, background: "#f4f8fc", border: "1px solid #dce5ef", fontSize: 10.5, color: "#5f6d7d" },
  hiddenFileInput: { position: "fixed", left: "-10000px", top: 0, width: 1, height: 1, opacity: 0.01, overflow: "hidden" },
  pendingUploadBox: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap", marginTop: 10, padding: "10px 12px", borderRadius: 10, background: "#f4f8fc", border: "1px solid #d7e2ef", color: "#40546e", fontSize: 11.2, overflowWrap: "anywhere" },
  missingHeader: { display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 12, flexWrap: "wrap" },
  missingSummary: { display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", fontSize: 10.8, color: "#6c6a63" },
  missingSearch: { display: "flex", alignItems: "center", gap: 7, maxWidth: 340, padding: "7px 9px", marginBottom: 10, borderRadius: 9, background: "#fff", border: "1px solid #e3dccb", color: "#7a7468" },
  missingGrid: { display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(170px,1fr))", gap: 7 },
  missingUniversityButton: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, minWidth: 0, padding: "8px 10px", border: "1px solid #ead9a9", borderRadius: 9, background: "#fff", color: "#4c463c", cursor: "pointer", textAlign: "left", fontSize: 11.2, fontWeight: 850 },
  completeNotice: { display: "flex", alignItems: "center", gap: 7, padding: "10px 12px", borderRadius: 9, background: "#edf7ef", border: "1px solid #c8e2ce", color: "#2e6840", fontSize: 11.5, fontWeight: 850 },
};
const selectStyle = { minWidth: 170, border: "1px solid #ddd7c9", borderRadius: 8, background: "#fff", padding: "7px 10px", fontSize: 12.5, color: "#2b2620", outline: "none" };
const chartEmpty = { border: "1px dashed #ddd7c9", borderRadius: 12, padding: "34px 16px", textAlign: "center", color: "#a39d8c", fontSize: 12.5, background: "#fbfaf6" };
