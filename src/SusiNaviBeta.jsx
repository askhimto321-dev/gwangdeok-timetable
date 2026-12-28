import { CONVERSION_GROUPS, useConversionPreference, selectConversion, counselRawGrade, counselGrade } from "./counselConversion.js";
import ToolMark from "./ToolMark.jsx";
import LoadState from "./LoadState.jsx";
import StartPanel from "./StartPanel.jsx";
import { localYearKey } from "./schoolYear.js";
import React, { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState, useTransition } from "react";
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  ChevronDown,
  ChevronUp,
  Database,
  FileSpreadsheet,
  LayoutGrid,
  BarChart3, FolderOpen, PanelsTopLeft, PanelLeft, Plus, Table2,
  Loader2,
  RefreshCw,
  Search,
  Sparkles,
  Star,
  Network,
  Printer,
  Upload,
  X,
} from "lucide-react";
import { readStorage, writeStorage } from "./storage.js";
import { evaluateAdmissionRequirement } from "./gradeEngine.js";
import { gradeGapLabel, validGrade, supportBandValue, cutoffRange, SUPPORT_BAND_META, trackAccentKey, median } from "./admissionMetrics.js";
import { CutStrip, SupportBandTiles, groupCutItems, MarginBar, supportBandFor } from "./naviVisuals.jsx";
import { GradeSimPresetChips } from "./GradeSimulator.jsx";
import { isNewUi } from "./uiMode.js";
import "./naviResults.css";
import { NaviBandBadge, NaviTypeBadge } from "./NaviBadges.jsx";
import "./naviConnection.css";
import { CollegeFold, CollegeMajor, CutSortHead, useCollegeCompare, useLightCollege } from "./LnCollege.jsx";
import MinimumCalcStrip from "./MinimumCalcStrip.jsx";
import { mergeDuplicateTracks } from "./trackDedupe.js";
import { loadSupportPlan, loadCompareTray, mutateWorkspaceList, subscribeSupportPlanChanges } from "./supportPlanStore.js";
import SupportPlanPresets from "./SupportPlanPresets.jsx";
import SupportPlanButton from "./SupportPlanButton.jsx";
import AdmissionComparison from "./AdmissionComparison.jsx";
import { buildComparisonRows, minimumScopeRank, comparisonType, resolveMinimumLink, hannamMinimumSupplement } from "./admissionComparison.js";
import {catalogRowsForTarget,resolveCatalogMinimum,minimumTrackKey} from './minimumCatalog.js';
import {favoriteAdmissionSelection,favoriteTrackKey} from './favoriteAdmission.js';
import SupportDecisionCard from "./SupportDecisionCard.jsx";
import SupportPlanViews, { PLAN_VIEWS } from "./SupportPlanViews.jsx";
import SupportPlanPrint from "./SupportPlanPrint.jsx";
import { evaluateNaviMinimumSafe, minimumDisplay, minimumYearLabel, minimumHistorySummary, minimumImprovementAdvice, improvementAdviceText } from "./naviMinimum.js";
import { UNIVERSITY_CAMPUS_ALIASES, canonicalCampus, universityBaseKey, universityCampus, universityIdentityKey } from './universityIdentity.js';
import { conversionDetails, loadSusiNaviBetaData, loadSusiNaviBetaDataReliable, updateSusiNaviBetaCache } from "./susiNaviData.js";
import { recommendedCourseDisplayName } from "./recommendationPresentation.js";
import { naviNameKey, cutsInverted, unitParts, auditNaviRecords } from "./naviCutAudit.js";

export { conversionDetails, loadSusiNaviBetaData } from "./susiNaviData.js";

const STORAGE_KEY = "kd_susi_navi_beta_v1";
const SCHEMA_VERSION = 1;
const PAGE_SIZE = 12;

// 대학 상세와 지원 구성 중 선택한 인쇄 양식 하나만 별도 프레임에서 인쇄합니다.
function triggerSectionPrint(targetClass) {
  if (typeof document === "undefined") return;
  const selector=targetClass==='kd-print-target-plan'?'.susi-beta-plan-print-sheet':'.susi-beta-print-sheet';
  const sheet=document.querySelector(selector);
  if(!sheet || (targetClass==="kd-print-target-result"&&!sheet.querySelector("tbody tr")))return;
  const frame=document.createElement('iframe');
  frame.title='수시NAVI 인쇄 문서';
  frame.style.cssText='position:fixed;left:-10000px;top:0;width:1100px;height:760px;border:0';
  const css=`@page{size:A4 landscape;margin:8mm}*{box-sizing:border-box}html,body{margin:0;padding:0;background:#fff;color:#23374b;font:9pt/1.35 Pretendard,"Malgun Gothic",sans-serif;-webkit-print-color-adjust:exact;print-color-adjust:exact}
    section{display:block;width:100%}header{display:flex;align-items:flex-end;justify-content:space-between;gap:12px;padding:0 0 8px;border-bottom:2px solid #315f86}header h1{margin:0;font-size:16pt}header p{margin:3px 0 0;color:#64748b;font-size:8pt}header>div:last-child{display:grid;text-align:right;gap:2px}
    .print-criteria{display:flex;gap:5px;flex-wrap:wrap;padding:9px 0}.print-criteria span{border:1px solid #cfdce9;background:#f5f9fd;border-radius:6px;padding:4px 6px;font-size:7.5pt}
    table{width:100%;border-collapse:collapse;table-layout:fixed;font-size:7.3pt}thead{display:table-header-group}tr{break-inside:avoid;page-break-inside:avoid}th,td{border:1px solid #c9d5e2;padding:5px;vertical-align:top;overflow-wrap:anywhere;word-break:keep-all}th{background:#eaf2fa;color:#234b70;text-align:left}
    .susi-beta-print-sheet table{font-size:8.5pt;font-variant-numeric:tabular-nums}
    .susi-beta-print-sheet td{vertical-align:middle}.susi-beta-print-sheet tr:nth-child(even) td{background:#f7f9fb}
    .susi-beta-print-sheet th:nth-child(1){width:12%}.susi-beta-print-sheet th:nth-child(2){width:16%}.susi-beta-print-sheet th:nth-child(3){width:10%}.susi-beta-print-sheet th:nth-child(4),.susi-beta-print-sheet th:nth-child(5){width:16%}.susi-beta-print-sheet th:nth-child(6){width:10%}.susi-beta-print-sheet th:nth-child(7){width:20%}
    .susi-beta-plan-print-sheet table{margin-top:3mm;font-size:9pt;line-height:1.45;font-variant-numeric:tabular-nums}
    .susi-beta-plan-print-sheet :is(th,td){padding:2mm;vertical-align:middle}
    .susi-beta-plan-print-sheet th:nth-child(1){width:4%}.susi-beta-plan-print-sheet th:nth-child(2){width:22%}
    .susi-beta-plan-print-sheet th:nth-child(3){width:17%}.susi-beta-plan-print-sheet th:nth-child(4){width:12%}
    .susi-beta-plan-print-sheet th:nth-child(5){width:10%}.susi-beta-plan-print-sheet th:nth-child(6){width:35%}
    .susi-beta-plan-print-sheet :is(th,td):is(:first-child,:nth-child(4),:nth-child(5)){text-align:center}
    .susi-beta-plan-print-sheet tr:nth-child(even) td{background:#f7f9fb}
    .susi-beta-plan-print-sheet td:is(:nth-child(5),:nth-child(6)){color:#234b70;font-weight:700}
    .susi-beta-plan-print-sheet td>span{display:block;margin-top:.8mm;color:#425467;font-size:8.5pt;font-weight:400}
    .susi-beta-plan-print-sheet footer{margin-top:3mm;color:#425467;font-size:8pt}
    footer{margin-top:8px;color:#64748b;font-size:7pt}button{display:none!important}`;
  frame.onload=async()=>{
    try{
      await frame.contentDocument?.fonts?.ready;
      frame.contentWindow?.focus();
      frame.contentWindow?.print();
    }catch{frame.remove();}
  };
  frame.srcdoc=`<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>수시NAVI 인쇄</title><style>${css}</style></head><body>${sheet.outerHTML}</body></html>`;
  document.body.appendChild(frame);
  frame.contentWindow?.addEventListener('afterprint',()=>frame.remove(),{once:true});
  window.setTimeout(()=>frame.remove(),300000);
}
const textCache = new Map(), compactCache = new Map();
const CUTOFF_PREF_KEY = "kd_susi_navi_cutoff_pref_v1";
const CONNECTION_PAGE_SIZE = 12;
const RECOMMENDED_SUBJECT_STORAGE_KEY = "kd_2028_recommended_subjects_v1";
const OFFICIAL_RECOMMENDED_SOURCE_URL = "https://www.adiga.kr/uct/ces/archiveView.do?menuId=PCUCTCES1000&prtlBbsId=26634";
const NAVI_VIEW_STATE_PREFIX = "kd_susi_navi_view_state_patch64";

function naviViewStateKey(studentSid = "") {
  return localYearKey(`${NAVI_VIEW_STATE_PREFIX}:${String(studentSid || "staff")}`);
}
function readNaviViewState(studentSid = "") {
  if (typeof window === "undefined") return null;
  try {
    const parsed = JSON.parse(window.sessionStorage.getItem(naviViewStateKey(studentSid)) || "null");
    if (!parsed || typeof parsed !== "object") return null;
    return parsed;
  } catch {
    return null;
  }
}
function writeNaviViewState(studentSid = "", value = {}) {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(naviViewStateKey(studentSid), JSON.stringify(value));
  } catch {
    // sessionStorage가 차단된 환경에서는 화면 상태만 유지합니다.
  }
}

// records compact schema
// [권역, 지역, 세부지역, 대학, 2026모집단위, 2027모집단위, 계열, 교과전형[], 종합전형[], 정시정보]
// 전형: [전형명, 50%, 70%, 50%(5등급), 70%(5등급)]
// 정시정보: [전형명, 모집단위, 70%백분위, 영어/한국사, 반영영역]
// minimums compact schema
// [지역, 대학, 전형유형, 전형명, 계열, 모집단위, 반영영역, 반영영역수, 등급기준, 평균등급, 비고, 변경]
// conversions compact schema
// [5등급, 누적비, 전교과범위, 전교과값, 국수영사과범위, 값, 국수영과범위, 값, 국수영사범위, 값]

let recommendedSubjectCache = null;
let recommendedSubjectCachePromise = null;

export async function loadSusiSupportPlanExternal(studentSid = "") {
  return loadSupportPlan(studentSid);
}

export async function addSusiSupportPlanExternal(studentSid = "", item = {}, resolveRoute = value => value) {
  const sid = String(studentSid || "").trim();
  if (!sid) return { ok: false, error: "학생을 먼저 선택해주세요." };
  const university = normalizeText(item?.university);
  const department = normalizeText(item?.department);
  const admissionTypeRaw = normalizeText(item?.admissionType);
  const admissionType = /종합/.test(admissionTypeRaw) ? "종합" : /교과/.test(admissionTypeRaw) ? "교과" : admissionTypeRaw;
  const track = normalizeText(item?.track || item?.detailType || item?.admissionType);
  if (!university || !department) return { ok: false, error: "대학과 모집단위 정보가 필요합니다." };
  const normalizedItem = {
    university,
    region: normalizeText(item?.region),
    department,
    field: normalizeText(item?.field),
    admissionType,
    track: track || admissionType || "전형 미지정",
    trackYear: Number(item?.trackYear) || (/NAVI/.test(String(item?.source || '')) ? 2026 : null),
    source: normalizeText(item?.source) || "외부 상담 화면",
    sourceCaseId: normalizeText(item?.sourceCaseId),
  };
  return mutateWorkspaceList(sid, "plan", "add", resolveRoute(normalizedItem), value => supportPlanItemKey(resolveRoute(value)));
}

// 상담 화면의 지원 구성 보드에서 한 장을 뺄 때 씁니다(NAVI와 같은 항목 키).
export async function removeSusiSupportPlanExternal(studentSid = "", item = {}) {
  const sid = String(studentSid || "").trim();
  if (!sid) return { ok: false, error: "학생을 먼저 선택해주세요." };
  return mutateWorkspaceList(sid, "plan", "remove", item, supportPlanItemKey);
}

function normalizeCourseNumerals(value) {
  return normalizeText(value)
    // NFKC 정규화 뒤에는 Ⅰ·Ⅱ·Ⅲ도 I·II·III가 됩니다. 과목명 끝의 로마 숫자만
    // 아라비아 숫자로 통일해 미적분II·미적분Ⅱ·미적분 2를 같은 과목으로 봅니다.
    .replace(/([가-힣])\s*(III|II|I)(?=$|[^A-Za-z])/gi, (_, prefix, numeral) => `${prefix}${({ I: "1", II: "2", III: "3" })[numeral.toUpperCase()]}`)
    .replace(/([가-힣])\s*([123])(?=$|[^0-9])/g, "$1$2");
}
export function courseMatchKey(value) {
  const compact = normalizeCourseNumerals(value)
    .replace(/[()（）\[\]{}·ㆍ,./\\\-_:：]/g, "")
    .replace(/\s+/g, "")
    .toLowerCase();
  // 이동수업 엑셀 시트명에는 '미적분Ⅱ(진로선택)', '기하 A반'처럼 과목 성격이나
  // 그룹 문자가 붙기도 합니다. 핵심 과목명이 확실한 경우에만 장식 꼬리를 제거합니다.
  const decoratedCore = compact.match(/^(미적분[12]|기하)(?:(?:일반|진로|융합)?선택|공통과목|선택과목|과목|수강|이수|[123]학년|[12]학기|[a-z](?:반|그룹)?)*$/i);
  return decoratedCore?.[1] || compact;
}
export function splitCourseNames(value) {
  const raw = normalizeText(value);
  if (!raw) return [];
  const expanded = raw
    .replace(/기술\s*[·.]\s*가정/g, "기술가정")
    .replace(/한국사\s*[（(]\s*[IVXⅠⅡⅢ,\s]+\s*[）)]/gi, "한국사")
    .replace(/(국어|수학|영어|사회|과학|정보|제2외국어|한문)\s*[（(]\s*([^()（）]+?)\s*[）)]/gi, (_, subject, inner) => {
      // 과학(3과목), 지구과학(행성우주과학 불요), 과학(진로·융합)은
      // 괄호 안을 과목으로 바꾸지 않고 바깥 교과명을 유지합니다.
      if (/불요|제외|^\s*\d+\s*과목|^(?:진로|융합|일반|공통|선택)(?:\s*[,/·]\s*(?:진로|융합|일반|공통|선택))*$/i.test(inner)) return subject;
      return inner.replace(/^\s*특히\s*/, "");
    })
    .replace(/화학\s*미적분\s*(II|Ⅱ|2)/gi, "화학, 미적분$1")
    .replace(/그\s*외는\s*희망\s*진로에\s*(?:따라|따른)\s*(?:상이\s*)?(?:과목\s*이수\s*)?[（(]?/g, "")
    // 영남대 자료처럼 한 셀 안에 '일반선택'과 '진로선택' 목록이 연달아 있으면
    // 두 번째 머리말 앞에도 구분자를 넣어 개별 과목으로 분리합니다.
    .replace(/\s+-\s*(?:일반|진로|융합|공통)\s*선택\s*[:：]\s*/g, ", ")
    .replace(/(?:제2외국어\s*)?관련\s*과목\s*[:：]\s*/g, ", ");
  return Array.from(new Set(expanded
    .replace(/[\[\]{}]/g, "")
    .replace(/[•●○]/g, "·")
    .split(/[\n,;；|]+|\s*[·ㆍ]\s*|\s*\/\s*|\s+(?:또는|혹은|및)\s+/)
    .map(item => item
      .replace(/^\s*[-–—]\s*/, "")
      .replace(/^(?:일반|진로|융합|공통)\s*선택\s*[:：]\s*/i, "")
      .replace(/^(?:권장|반영|핵심|필수|선택|교과군|교과)\s*(?:과목)?\s*[:：]?\s*/i, "")
      .replace(/^(?:국어|수학|영어|사회|과학|정보|제2외국어|한문)\s*[:：]\s*/i, "")
      .replace(/^특히\s+/, "")
      .replace(/^제2외국어(?:\s*관련)?\s*과목$/i, "제2외국어")
      .replace(/\s*교과\s*[（(]\s*군\s*[）)]\s*$/i, "")
      .replace(/^(.+?)\s+전\s*과목$/i, "$1")
      .replace(/\s*(?:교과(?:\s*영역)?\s*(?:적극\s*)?이수\s*권장|교과\s*적극\s*이수|포함\s*교과\s*적극\s*이수|진로선택\s*과목\s*\d+\s*과목\s*이상)\s*$/i, "")
      .replace(/\s*(?:중\s*)?(?:택\s*\d+|\d+\s*(?:개|과목)(?:\s*(?:선택|이상|이수))?|선택)\s*$/i, "")
      .replace(/\s+(?:포함|등)\s*[）)]?\s*$/i, "")
      .replace(/[（(]\s*$/, "")
      .trim())
    .filter(item => item && item !== "-" && !/^(?:없음|미지정|해당없음|자율선택)$/i.test(item))));
}
function uniqueCourseNames(values = []) {
  const map = new Map();
  values.flat(Infinity).filter(Boolean).forEach(value => {
    const key = courseMatchKey(value);
    if (key && !map.has(key)) map.set(key, normalizeText(value));
  });
  return Array.from(map.values());
}
const GENERIC_GUIDANCE_COURSES = new Set(["국어", "수학", "영어", "사회", "과학", "정보", "제2외국어", "한문"].map(courseMatchKey));
function specificRecommendationCourses(values = []) {
  // 개별 과목 목록에서는 '정보'도 컴퓨터계열의 유효한 권장과목입니다.
  // 국·수·영·사·과 같은 포괄 안내인지 여부는 아래 record 단위 판정에서만 처리합니다.
  return uniqueCourseNames(values);
}
export function isRecommendationGuidanceText(value = "") {
  const text = normalizeText(value);
  if (!text) return false;
  // 일부 대학은 핵심/권장과목 칸에 과목 목록이 아니라 선택 원칙을 문장으로 적습니다.
  // 이 문장을 하나의 과목으로 저장하면 대학 공통과목 집계까지 오염되므로 별도 안내문으로
  // 옮깁니다. 문장 안에 실제 과목명이 명시된 경우는 비고란 파서가 다시 추출합니다.
  return /(?:진로.{0,12}적성|적성.{0,12}진로|교과목\s*선택\s*이수|과목\s*선택(?:하여)?\s*이수|자율적으로\s*선택|학과별\s*특성에\s*맞는|집단지성\s*기반\s*학습|지식활용)/.test(text);
}
export function isGenericRecommendationRecord(item = {}) {
  const all = uniqueCourseNames([
    item.reflected || [], item.core || item.required || [], item.recommended || [], item.noteRecommended || [],
  ]);
  if (!all.length) return true;
  const onlyBroadAreas = all.every(course => GENERIC_GUIDANCE_COURSES.has(courseMatchKey(course)));
  const genericNote = (item.notes || []).some(note => isRecommendationGuidanceText(note)
    || /일반선택\s*과목\s*이수\s*후|자유롭게\s*이수|교과를\s*제시하지\s*않은/.test(normalizeText(note)));
  return onlyBroadAreas && (all.length >= 3 || genericNote);
}
export function uniqueStudentSubjects(values = []) {
  const map = new Map();
  (values || []).flat(Infinity).filter(Boolean).forEach(value => {
    const subjectName = typeof value === "string" ? value : value?.subject;
    const key = courseMatchKey(subjectName);
    if (!key || map.has(key)) return;
    map.set(key, typeof value === "string" ? { subject: normalizeText(value), category: "", subjectType: "", semesterKey: "" } : {
      subject: normalizeText(value?.subject),
      category: normalizeText(value?.category),
      subjectType: normalizeText(value?.subjectType),
      semesterKey: normalizeText(value?.semesterKey),
      source: normalizeText(value?.source),
      enrollmentStatus: normalizeText(value?.enrollmentStatus),
    });
  });
  return Array.from(map.values());
}
function broadCourseGroup(value) {
  const key = courseMatchKey(value);
  const direct = {
    국어: "국어", 수학: "수학", 영어: "영어", 사회: "사회", 과학: "과학",
    정보: "기술가정/정보", 기술가정: "기술가정/정보", 제2외국어: "제2외국어/한문", 한문: "제2외국어/한문",
  };
  return direct[key] || "";
}
export function matchedStudentCourse(studentCourses = [], course = "") {
  const target = courseMatchKey(course);
  if (!target) return null;
  const targetGroup = broadCourseGroup(course);
  return (studentCourses || []).find(subject => {
    const subjectName = typeof subject === "string" ? subject : subject?.subject;
    const key = courseMatchKey(subjectName);
    if (!key) return false;
    if (key === target) return true;
    if (targetGroup && normalizeText(subject?.category) === targetGroup) return true;
    // Similar course names (e.g. 미적분 I / II) are not interchangeable.
    return false;
  }) || null;
}
function studentCourseMatch(studentCourses = [], course = "") {
  return Boolean(matchedStudentCourse(studentCourses, course));
}
function recommendationIdentityKey(item = {}) {
  return `${universityIdentityKey(item.university, item.region || "")}|${compactText(item.department || "전체")}|${compactText(item.field || "")}`;
}

// 렌더마다 같은 문자열을 수만 번 정규화하므로 결과를 캐시합니다(입력 문자열에만 의존). 캐시는 파일 맨 위에 선언.
function normalizeText(value) {
  const raw = String(value ?? "");
  let hit = textCache.get(raw);
  if (hit === undefined) { hit = raw.normalize("NFKC").replace(/\s+/g, " ").trim(); if (textCache.size > 40000) textCache.clear(); textCache.set(raw, hit); }
  return hit;
}
function compactText(value) {
  const raw = String(value ?? "");
  let hit = compactCache.get(raw);
  if (hit === undefined) { hit = normalizeText(raw).replace(/\s+/g, "").toLowerCase(); if (compactCache.size > 40000) compactCache.clear(); compactCache.set(raw, hit); }
  return hit;
}
function normalizeUniversityAliasText(value) {
  return normalizeText(value)
    .replace(/[（]/g, "(").replace(/[）]/g, ")")
    .replace(/에리카/gi, "ERICA")
    .replace(/국립/g, "")
    .replace(/여자대학교/g, "여대")
    .replace(/여자대/g, "여대")
    .replace(/대학교/g, "대")
    .replace(/교육대/g, "교대")
    .replace(/\s*캠퍼스/gi, "")
    .replace(/[()\[\]{}\/|·,]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}
function explicitCampusToken(value) {
  const text = normalizeText(value);
  if (/ERICA|에리카/i.test(text)) return "ERICA";
  return ["메디컬", "글로벌", "글로컬", "국제", "서울", "세종", "수원", "죽전", "천안", "안양", "성남", "안성", "미래", "다빈치", "송도", "용인", "안산", "인천"]
    .find(campus => new RegExp(`(?:\\(|\\s|\\/|^)${campus}(?:캠퍼스)?(?:\\)|\\s|\\/|$)`, "i").test(text)) || "";
}
function cleanCell(value) {
  const text = normalizeText(value);
  return text === "-" || text === "*" || /^#(?:N\/A|REF!|VALUE!|DIV\/0!|NUM!)$/.test(text) ? "" : text;
}
function numberOrNull(value) {
  if (value === null || value === undefined || value === "" || value === "-") return null;
  const num = Number(value);
  return Number.isFinite(num) ? Math.round(num * 100) / 100 : null;
}
function sourceDateFromName(name) {
  const match = String(name || "").match(/(?:^|\D)(\d{2})(\d{2})(\d{2})(?:\D|$)/);
  if (!match) return "";
  return `20${match[1]}-${match[2]}-${match[3]}`;
}
function formatDate(value) {
  if (!value) return "-";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleString("ko-KR", { year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" });
}
function humanBytes(bytes) {
  const num = Number(bytes || 0);
  if (num < 1024) return `${num} B`;
  if (num < 1024 ** 2) return `${(num / 1024).toFixed(1)} KB`;
  return `${(num / 1024 ** 2).toFixed(1)} MB`;
}
function admissionEntry(row, start) {
  const track = cleanCell(row[start]);
  if (!track) return null;
  return [track, numberOrNull(row[start + 1]), numberOrNull(row[start + 2]), numberOrNull(row[start + 3]), numberOrNull(row[start + 4])];
}
function hasRegular(info) {
  return Array.isArray(info) && info.some(item => cleanCell(item));
}
function unique(values) {
  return Array.from(new Set(values.filter(Boolean))).sort((a, b) => a.localeCompare(b, "ko"));
}
function conversionMethodLabel(method, group, short = false) {
  if (method === "statistical") return short ? "통계 Beta" : `통계 기반 Beta · ${group}`;
  if (method === "native") return "9등급제 원등급";
  if (method === "manual") return "직접 입력";
  return "기존 환산";
}

function readCutoffPreference() {
  if (typeof window === "undefined") return "70";
  try {
    return window.localStorage.getItem(CUTOFF_PREF_KEY) === "50" ? "50" : "70";
  } catch {
    return "70";
  }
}

// NAVI 화면에서 마지막으로 고른 환산 방식·컷 기준을 그대로 써서, 다른 화면(상담 관심대학 카드)도
// NAVI와 같은 학생 환산 내신·지원 구간으로 보이게 합니다.
// 새 UI 기준 설정 ① (시안 A · 계산기형): 왼쪽 입력, 오른쪽 진한 결과판(큰 숫자 + 범위 막대 + 두 방식 비교).
// 기준 설정(시안 B 단계 마법사): 왼쪽 단계 목록 → 가운데 질문 하나씩 → 오른쪽 계산 결과 패널(입력할 때마다 바로 바뀜).
// 4단계 "검색 조건"은 기존 대학·모집단위 검색 화면(searchStep 2)으로 넘어갑니다.
function NaviCalculator({ data, selectedStudent, effectiveStudent, onPickMock, grade5, setGrade5, method, setMethod, group, setGroup, conversion, manualGrade9, setManualGrade9, onNext }) {
  const [step, setStep] = useState(1);
  // 선택하지 않은 방식의 비교값도 전환 직후와 동일한 교과 평균을 사용한다.
  const inputFor = target => !selectedStudent?.sid || method === target
    ? grade5 : counselRawGrade(selectedStudent, { method:target, group });
  const legacy = conversionDetails(data, "legacy", group, inputFor("legacy"))?.value ?? null;
  const stat = conversionDetails(data, "statistical", group, inputFor("statistical"));
  const fmt2 = value => (value == null || value === "" || !Number.isFinite(Number(value)) ? "-" : Number(value).toFixed(2));
  const range = (() => { const m = String(conversion?.range || "").match(/(\d+(?:\.\d+)?)\s*[-~–]\s*(\d+(?:\.\d+)?)/); return m ? [Number(m[1]), Number(m[2])] : null; })();
  const pos = v => `${Math.min(100, Math.max(0, ((Number(v) - 1) / 8) * 100))}%`;
  const diff = stat?.value != null && legacy != null ? Number(stat.value) - Number(legacy) : null;
  const exams = selectedStudent?.availableMockExams || [];
  const groups = selectedStudent?.grade5ByGroup || {};
  const native = selectedStudent?.gradeSystem === 9;
  const steps = [
    [1, "학생 · 회차", selectedStudent?.sid ? `${selectedStudent.sid} ${selectedStudent.name || ""} · ${effectiveStudent?.latestMockLabel || "모의고사 없음"}` : "학생 미선택 · 직접 입력"],
    [2, native ? "내신 확인" : "내신 입력", native ? `9등급제 ${fmt2(selectedStudent.grade9)}` : grade5 ? `5등급제 ${method === "statistical" ? group : "전교과"} ${fmt2(grade5)}` : "입력 전"],
    [3, "환산 방식", `${conversionMethodLabel(method, group)} · ${fmt2(conversion?.value)}`],
    [4, "검색 조건", "지역 · 계열 · 전형"],
  ];
  const go = next => (next === 4 ? onNext() : setStep(next));
  const choice = (key, title, note, value) => <button type="button" aria-pressed={method === key} onClick={() => setMethod(key)} className={method === key ? "kdn-calc-choice is-on" : "kdn-calc-choice"}>
    <span className="kdn-wiz-radio" aria-hidden="true" />
    <b>{title}{key === "statistical" && <em>Beta</em>}</b><span>{note}</span>{value !== undefined && <strong>{value}</strong>}
  </button>;
  const question = {
    1: ["누구의 성적으로 판정할까요?", "학생을 고르면 내신과 모의고사가 자동으로 들어옵니다. 수능최저는 고른 회차 성적만으로 판정합니다."],
    2: native ? ["9등급제 내신을 확인하세요.", "등록된 전교과 원등급 평균입니다."] : ["5등급제 내신을 확인하세요.", "성적표에서 불러온 값입니다. 직접 고치거나, 성적 시뮬레이터에서 저장한 프리셋을 눌러 예상 내신으로 바꿔 볼 수 있습니다."],
    3: native ? ["어떤 값으로 비교할까요?", "원등급을 사용하거나 비교할 값을 직접 입력하세요."] : ["어떤 방식으로 9등급을 환산할까요?", `내신 ${fmt2(grade5)}(5등급제)을 대학 컷과 비교할 9등급 값으로 바꿉니다.`],
  }[step];
  return <div className="kdn-wiz">
    <nav className="kdn-wiz-steps" aria-label="기준 설정 단계">
      <span className="kdn-wiz-eyebrow">2027 수시 NAVI · 기준 설정</span>
      {steps.map(([n, label, note]) => <button key={n} type="button" data-kdn-bare onClick={() => go(n)} aria-current={step === n ? "step" : undefined} className={step === n ? "is-on" : n < step ? "is-done" : ""}>
        <span className="kdn-wiz-dot">{n < step ? "✓" : n}</span><span className="kdn-wiz-label"><b>{label}</b><small>{note}</small></span>
      </button>)}
      <p>한 단계씩 정하면 마지막에 그 기준으로 대학 목록이 열립니다. 오른쪽 결과는 입력할 때마다 바로 바뀝니다.</p>
    </nav>
    <section className="kdn-wiz-main">
      <div className="kdn-wiz-body">
        <div className="kdn-wiz-q"><span>STEP {step} / 4</span><b>{question[0]}</b><small>{question[1]}</small></div>
        {step === 1 && <>
          <div className={selectedStudent?.sid ? "kdn-wiz-student" : "kdn-wiz-student is-empty"}>
            {selectedStudent?.sid ? <><span className="kdn-wiz-avatar">{String(selectedStudent.name || "?").charAt(0)}</span><div><b>{selectedStudent.name || "학생"}</b><small>{selectedStudent.sid} · 성적표 자동 반영</small></div></>
              : <div><b>선택한 학생이 없습니다</b><small>위쪽 학생 조회에서 학생을 고르거나, 다음 단계에서 내신을 직접 입력하세요.</small></div>}
          </div>
          {exams.length > 0 && <div className="kdn-calc-field"><span>수능최저 판정 회차</span>
            <div className="kdn-wiz-rounds">{exams.map((exam, index) => <button key={exam.key} type="button" data-kdn-bare aria-pressed={effectiveStudent?.latestMockKey === exam.key} className={effectiveStudent?.latestMockKey === exam.key ? "is-on" : ""} onClick={() => onPickMock(exam.key)}><b>{exam.label}</b>{index === exams.length - 1 && <small>최근</small>}</button>)}</div>
          </div>}
        </>}
        {step === 2 && native && <div className="kdn-calc-field">9등급제 전교과 평균 {fmt2(selectedStudent.grade9)} · 환산 없이 원등급을 사용합니다.</div>}
        {step === 2 && !native && <>
          <label className="kdn-calc-field is-grade"><span>5등급제 {method === "statistical" ? group : "전교과"} 내신</span><input type="number" min="1" max="5" step="0.01" value={grade5} onChange={event => setGrade5(event.target.value)} placeholder="예: 1.40" /></label>
          <GradeSimPresetChips sid={selectedStudent?.sid} group={method === "statistical" ? group : "전교과"} activeValue={grade5} onPick={(preset, value) => { if (value != null) setGrade5(Number(value).toFixed(2)); }} />
          {Object.keys(groups).length > 0 && <div className="kdn-calc-field"><span>교과 조합별 내신 (누르면 그 조합으로 통계 환산)</span>
            <div className="kdn-wiz-rounds">{CONVERSION_GROUPS.filter(key => groups[key] != null).map(key => <button key={key} type="button" data-kdn-bare aria-pressed={method === "statistical" && group === key} className={method === "statistical" && group === key ? "is-on" : ""} onClick={() => setGroup(key)}><b>{key}</b><small>{fmt2(groups[key])}</small></button>)}</div>
          </div>}
        </>}
        {step === 3 && <>
          <div className={native ? "kdn-calc-choices" : "kdn-calc-choices is-three"}>
            {native && choice("native", "9등급제 원등급", "전교과 평균", fmt2(selectedStudent.grade9))}
            {!native && choice("legacy", "기존 환산", "2 × 내신 − 1 · 모든 대학 공통 참고값", fmt2(legacy))}
            {!native && choice("statistical", "통계 기반", `일반고 53,149명 자료로 추정${stat?.range ? ` · ${stat.range}` : ""}`, fmt2(stat?.value))}
            <div className={method === "manual" ? "kdn-calc-choice is-on" : "kdn-calc-choice"} onClick={() => setMethod("manual")} role="button" tabIndex={0} aria-pressed={method === "manual"} onKeyDown={event => { if (event.key === "Enter" || event.key === " ") setMethod("manual"); }}>
              <span className="kdn-wiz-radio" aria-hidden="true" />
              <b>직접 입력</b><span>대학별 환산 결과를 알고 있을 때</span>
              <input type="number" min="1" max="9" step="0.01" value={manualGrade9} placeholder="9등급 값" aria-label="9등급 값 직접 입력" onFocus={() => setMethod("manual")} onChange={event => { setMethod("manual"); setManualGrade9(event.target.value); }} />
            </div>
          </div>
          {method === "statistical" && <label className="kdn-calc-inline"><span>교과 조합</span><select value={group} onChange={event => setGroup(event.target.value)}>{CONVERSION_GROUPS.map(value => <option key={value}>{value}</option>)}</select><small>통계 기반 환산에 쓰는 교과 묶음</small></label>}
        </>}
      </div>
      <footer className="kdn-wiz-foot">
        <span className="kdn-wiz-now">현재 기준 <b>{conversionMethodLabel(method, group)} · {fmt2(conversion?.value)}</b></span>
        {step > 1 && <button type="button" className="kdn-wiz-prev" onClick={() => setStep(step - 1)}>‹ 이전</button>}
        <button type="button" className="kdn-wiz-next" onClick={() => go(step + 1)}>다음: {steps[step][1]} ›</button>
      </footer>
    </section>
    <section className="kdn-calc-result" aria-live="polite">
      <span className="kdn-calc-eyebrow">{native ? "9등급 비교 기준" : "9등급 환산 결과"}</span>
      <div className="kdn-calc-big"><b>{fmt2(conversion?.value)}</b><span>등급</span></div>
      <span className="kdn-calc-sub">{method === "statistical" ? <>통계 기반 Beta · {group}{range && <> · <b>예상 범위 {range[0].toFixed(2)} – {range[1].toFixed(2)}</b></>}</> : method === "manual" ? "직접 입력한 9등급 값" : native ? "전교과 원등급 평균" : "기존 환산 · 계산식 2 × 내신 − 1"}</span>
      <div className="kdn-calc-scale" aria-hidden="true">
        <span className="track" />
        {range && <span className="band" style={{ left: pos(range[0]), width: `calc(${pos(range[1])} - ${pos(range[0])})` }} />}
        {method !== "legacy" && conversion?.value != null && legacy != null && <span className="ghost" style={{ left: pos(legacy) }} />}
        {conversion?.value != null && <span className="mark" style={{ left: pos(conversion.value) }} />}
      </div>
      <div className="kdn-calc-axis"><span>1등급</span><span>2</span><span>3</span><span>4</span><span>5</span><span>6</span><span>7</span><span>8</span><span>9등급</span></div>
      {!native && <div className="kdn-calc-compare">
        <div><span>기존 환산 · 전교과{method !== "legacy" && conversion?.value != null && legacy != null ? " (회색 선)" : ""}</span><b>{fmt2(legacy)}</b></div>
        <div className="is-accent"><span>통계 기반 · {group}</span><b>{fmt2(stat?.value)}{diff != null && <small> {diff >= 0 ? "+" : ""}{diff.toFixed(2)}</small>}</b></div>
      </div>}
      <p>대학별 공식 환산등급이 아닌 참고값입니다. 지원 전 대학별 모집요강을 확인하세요.</p>
      <button type="button" className="kdn-calc-next" onClick={onNext}>이 기준으로 대학 검색 →</button>
    </section>
  </div>;
}

export function useStudentNaviGrade(data, student) {
  const preference = useConversionPreference();
  const cutoffBasis = readCutoffPreference();
  return useMemo(() => ({ ...counselGrade(data, student, preference), cutoffBasis }), [data, student, preference, cutoffBasis]);
}

function sameUniversityCampus(left, leftRegion = "", right, rightRegion = "") {
  const leftBase = universityBaseKey(left);
  const rightBase = universityBaseKey(right);
  if (!leftBase || leftBase !== rightBase) return false;
  const leftCampus = universityCampus(left, leftRegion);
  const rightCampus = universityCampus(right, rightRegion);
  if (leftCampus === rightCampus) return true;
  // 캠퍼스가 여러 개인 대학은 캠퍼스 정보가 다르면 같은 대학으로 느슨하게 합치지 않습니다.
  // 동국대 서울/WISE처럼 본교·분교가 섞이는 문제를 막기 위한 핵심 규칙입니다.
  if (UNIVERSITY_CAMPUS_ALIASES[leftBase]) return false;
  return leftCampus === "단일" || rightCampus === "단일";
}
function universitySearchText(value, region = "") {
  const campus = universityCampus(value, region);
  const aliases = [
    value,
    normalizeUniversityAliasText(value),
    universityBaseKey(value),
    campus,
    `${normalizeUniversityAliasText(value)} ${campus}`,
    `${universityBaseKey(value)} ${campus}`,
    region,
  ];
  return compactText(aliases.join(" "));
}
function queryMatchesRow(row, query) {
  const normalized = normalizeUniversityAliasText(query);
  if (!normalized) return true;
  const tokens = normalized.split(/\s+/).map(compactText).filter(Boolean);
  const haystack = compactText([
    universitySearchText(row?.[3], row?.[1]),
    row?.[0], row?.[1], row?.[2], row?.[4], row?.[5], row?.[6],
    ...(row?.[7] || []).flat(), ...(row?.[8] || []).flat(), ...(row?.[9] || []),
  ].join(" "));
  return tokens.every(token => haystack.includes(token));
}
function addIndexed(map, key, item) {
  if (!key) return;
  if (!map.has(key)) map.set(key, []);
  map.get(key).push(item);
}
function buildUniversityIndex(rows = [], universityIndex = 1, regionIndex = 0) {
  const exact = new Map();
  const base = new Map();
  rows.forEach(item => {
    const university = item?.[universityIndex];
    if (!university) return;
    addIndexed(exact, universityIdentityKey(university, item?.[regionIndex]), item);
    addIndexed(base, universityBaseKey(university), item);
  });
  return { exact, base };
}
function indexedUniversityRows(index, university, region = "") {
  const exactRows = index?.exact?.get(universityIdentityKey(university, region));
  if (exactRows?.length) return exactRows;
  return index?.base?.get(universityBaseKey(university)) || [];
}
function cutoffValue(item, cutoffBasis = "50") {
  return item?.[cutoffBasis === "70" ? 2 : 1] ?? null;
}
// 공개 컷이 없는 전형은 0등급으로 정렬하지 않는다.
function cutForRow({ row }, basis) {
  const values = [...(row?.[7] || []), ...(row?.[8] || [])]
    .map(item => validGrade(cutoffValue(item, basis)))
    .filter(value => value != null);
  return values.length ? Math.min(...values) : Number.POSITIVE_INFINITY;
}
function rowSupportLabels(row, convertedGrade, cutoffBasis = "50") {
  return unique([...(row?.[7] || []), ...(row?.[8] || [])]
    .map(item => supportBand(convertedGrade, cutoffValue(item, cutoffBasis))?.label)
    .filter(Boolean));
}
const compactUnitCache = new Map(), unitTokenCache = new Map();
function compactUnit(value) {
  const key = String(value ?? "");
  if (compactUnitCache.has(key)) return compactUnitCache.get(key);
  const result = compactUnitRaw(key);
  if (compactUnitCache.size > 20000) compactUnitCache.clear();
  compactUnitCache.set(key, result);
  return result;
}
function compactUnitRaw(value) {
  return compactText(normalizeText(value)
    .replace(/[（]/g, "(").replace(/[）]/g, ")")
    .replace(/\([^)]*\)/g, " ")
    // 학과/학부의 '학'까지 지우면 화학과→화, 컴퓨터공학과→컴퓨터공이 되어
    // 화학전공·컴퓨터공학전공과 서로 다른 키가 됩니다. 끝 접미사만 정규화합니다.
    .replace(/학(?:과|부)$/g, "학")
    .replace(/전공$/g, "")
    .replace(/계열|모집단위|전공자율선택제|자율전공/g, " "));
}
// 모집단위 이름 토큰도 같은 이름이 반복되므로 캐시합니다(배열은 읽기 전용으로만 사용).
function unitTokens(value) {
  const key = String(value ?? "");
  if (unitTokenCache.has(key)) return unitTokenCache.get(key);
  const result = unitTokensRaw(key);
  if (unitTokenCache.size > 20000) unitTokenCache.clear();
  unitTokenCache.set(key, result);
  return result;
}
function unitTokensRaw(value) {
  return unique(normalizeText(value)
    .replace(/[（]/g, "(").replace(/[）]/g, ")")
    .replace(/학부|학과|전공|계열|모집단위|전공자율선택제/g, " ")
    .split(/[\s·,/()\[\]\-]+/)
    .map(compactText)
    .filter(token => token.length >= 2));
}
function unitSimilar(a, b) {
  const left = compactUnit(a);
  const right = compactUnit(b);
  if (!left || !right) return false;
  if (left === right || left.includes(right) || right.includes(left)) return true;
  const leftTokens = unitTokens(a);
  const rightTokens = unitTokens(b);
  return leftTokens.some(token => rightTokens.some(other => token === other || (Math.min(token.length, other.length) >= 3 && (token.includes(other) || other.includes(token)))));
}
function unitIdentityKey(value) {
  return compactText(normalizeText(value)
    .replace(/[（]/g, "(").replace(/[）]/g, ")")
    .replace(/[()\[\]{}·,/|\-]+/g, " "));
}
function admissionIdentityKey(item = []) {
  return [compactText(item?.[0]), ...[1, 2, 3, 4].map(index => Number.isFinite(Number(item?.[index])) ? Number(item[index]).toFixed(4) : "")].join("|");
}
function mergeAdmissionEntries(...groups) {
  const merged = new Map();
  groups.flat().filter(Boolean).forEach(item => {
    const key = admissionIdentityKey(item);
    if (!merged.has(key)) merged.set(key, item);
  });
  return Array.from(merged.values());
}
function regularInfoScore(info) {
  if (!Array.isArray(info)) return 0;
  return info.reduce((score, value) => score + ((value !== null && value !== undefined && value !== "" && value !== "-") ? 1 : 0), 0);
}
function merge2026Units(a, b) {
  const values = [...String(a || "").split(/\s+\/\s+/), ...String(b || "").split(/\s+\/\s+/)]
    .map(normalizeText).filter(Boolean);
  return Array.from(new Set(values)).join(" / ");
}
function fieldValuesOf(row) {
  const stored = Array.isArray(row?.[10]) ? row[10].filter(Boolean) : [];
  if (stored.length) return unique(stored);
  return unique([normalizeText(row?.[6])].filter(Boolean));
}
function mergeFieldLabels(base, next) {
  return unique([...fieldValuesOf(base), ...fieldValuesOf(next)]);
}
function displayMergedFields(values) {
  const list = unique(values || []);
  return list.length ? list.join(" · ") : "공통";
}
function mergeNaviRecord(base, next) {
  const merged = [...base];
  const fields = mergeFieldLabels(base, next);
  merged[4] = merge2026Units(base?.[4], next?.[4]);
  merged[6] = displayMergedFields(fields);
  merged[7] = mergeAdmissionEntries(base?.[7] || [], next?.[7] || []);
  merged[8] = mergeAdmissionEntries(base?.[8] || [], next?.[8] || []);
  if (regularInfoScore(next?.[9]) > regularInfoScore(base?.[9])) merged[9] = next?.[9] ? [...next[9]] : null;
  merged[10] = fields;
  const baseName = normalizeText(base?.[3]);
  const nextName = normalizeText(next?.[3]);
  if (!explicitCampusToken(baseName) && explicitCampusToken(nextName)) merged[3] = next?.[3];
  return merged;
}
function coalesceNaviRecords(records = []) {
  const map = new Map();
  records.forEach(row => {
    if (!Array.isArray(row)) return;
    const universityKey = universityIdentityKey(row?.[3], row?.[1]);
    const unitKey = unitIdentityKey(row?.[5]);
    // 대학·캠퍼스·2027 모집단위가 같으면 계열 표기가 달라도 한 카드로 통합합니다.
    // 원래 계열 값은 row[10]에 보존해 지역/계열 다중필터가 정확히 작동하도록 합니다.
    const key = `${universityKey}|${unitKey}`;
    if (!map.has(key)) {
      const fields = unique([normalizeText(row?.[6])].filter(Boolean));
      map.set(key, [
        row?.[0], row?.[1], row?.[2], row?.[3], row?.[4], row?.[5], displayMergedFields(fields),
        [...(row?.[7] || [])], [...(row?.[8] || [])], row?.[9] ? [...row[9]] : null, fields,
      ]);
      return;
    }
    map.set(key, mergeNaviRecord(map.get(key), row));
  });
  return Array.from(map.values());
}

function parseDataRows(rows) {
  const result = [];
  for (let index = 1; index < rows.length; index += 1) {
    const row = rows[index] || [];
    const university = cleanCell(row[3]);
    const targetUnit = cleanCell(row[7]);
    if (!university || !targetUnit) continue;
    // 6번째 칸에 원래 2026 모집단위를 남겨 두면, 모집단위가 합쳐진 뒤에도 어느 학과 컷인지 보여 줄 수 있습니다.
    const sourceUnit = cleanCell(row[4]);
    const tag = entry => entry && sourceUnit ? [...entry, sourceUnit] : entry;
    const teaching = [admissionEntry(row, 11), admissionEntry(row, 17), admissionEntry(row, 23)].filter(Boolean).map(tag);
    const holistic = [admissionEntry(row, 29), admissionEntry(row, 35)].filter(Boolean).map(tag);
    const regular = [cleanCell(row[5]), cleanCell(row[6]), numberOrNull(row[42]), cleanCell(row[43]), cleanCell(row[45])];
    result.push([
      cleanCell(row[0]), cleanCell(row[1]), cleanCell(row[2]), university,
      cleanCell(row[4]), targetUnit, cleanCell(row[8]) || "공통",
      teaching, holistic, hasRegular(regular) ? regular : null,
    ]);
  }
  return coalesceNaviRecords(result);
}

function parseConversionRows(rows) {
  const result = [];
  for (let index = 3; index < rows.length; index += 1) {
    const row = rows[index] || [];
    const grade5 = numberOrNull(row[6]);
    if (grade5 == null || grade5 < 1 || grade5 > 5) continue;
    result.push([
      grade5,
      cleanCell(row[7]),
      cleanCell(row[8]), numberOrNull(row[9]),
      cleanCell(row[10]), numberOrNull(row[11]),
      cleanCell(row[12]), numberOrNull(row[13]),
      cleanCell(row[14]), numberOrNull(row[15]),
    ]);
  }
  return result.sort((a, b) => a[0] - b[0]);
}

function parseMinimumRows(rows, year = 2027) {
  const result = [];
  for (let index = 15; index < rows.length; index += 1) {
    const row = rows[index] || [];
    if (Number(row[1]) !== year) continue;
    const university = cleanCell(row[3]);
    if (!university) continue;
    result.push([
      cleanCell(row[2]), university, cleanCell(row[5]), cleanCell(row[6]),
      cleanCell(row[9]), cleanCell(row[10]), cleanCell(row[13]), numberOrNull(row[16]),
      cleanCell(row[17]), numberOrNull(row[19]), cleanCell(row[20]), cleanCell(row[23]), year,
    ]);
  }
  return result;
}

function cutSet(row, start) {
  return [numberOrNull(row[start]), numberOrNull(row[start + 1]), numberOrNull(row[start + 2]), numberOrNull(row[start + 3])];
}
function parseCaseStatRows(rows) {
  const result = [];
  for (let index = 1; index < rows.length; index += 1) {
    const row = rows[index] || [];
    const university = cleanCell(row[20]) || cleanCell(row[24]) || cleanCell(row[0]);
    const displayUniversity = cleanCell(row[24]) || university;
    const track = cleanCell(row[25]) || cleanCell(row[3]);
    if (!university || !track) continue;
    const groups = [cutSet(row, 27), cutSet(row, 31), cutSet(row, 35), cutSet(row, 39), cutSet(row, 43)];
    if (!groups.some(group => group.some(value => value != null))) continue;
    result.push([
      cleanCell(row[19]), university, cleanCell(row[21]), cleanCell(row[22]) || track, cleanCell(row[23]),
      displayUniversity, track, ...groups,
    ]);
  }
  return result;
}
function parseChanges2028Rows(rows) {
  const result = [];
  for (let index = 8; index < rows.length; index += 1) {
    const row = rows[index] || [];
    const university = cleanCell(row[2]);
    if (!university) continue;
    result.push([cleanCell(row[1]), university, cleanCell(row[3]), cleanCell(row[4]), cleanCell(row[5]), cleanCell(row[6]), cleanCell(row[7]), cleanCell(row[8]), cleanCell(row[9])]);
  }
  return result;
}
function parseCourseRuleRows(rows) {
  const result = [];
  for (let index = 7; index < rows.length; index += 1) {
    const row = rows[index] || [];
    if (Number(row[1]) !== 2027) continue;
    const university = cleanCell(row[3]);
    if (!university) continue;
    result.push([cleanCell(row[2]), university, cleanCell(row[4]), cleanCell(row[5]), cleanCell(row[6]), cleanCell(row[7]), cleanCell(row[8]), cleanCell(row[9]), cleanCell(row[10]), cleanCell(row[11]), cleanCell(row[12]), cleanCell(row[14]), cleanCell(row[15]), cleanCell(row[16]), cleanCell(row[17]), cleanCell(row[18]), cleanCell(row[19]), cleanCell(row[20]), cleanCell(row[21])]);
  }
  return result;
}
function parseScheduleRows(rows) {
  const result = [];
  for (let index = 6; index < rows.length; index += 1) {
    const row = rows[index] || [];
    const university = cleanCell(row[2]);
    if (!university) continue;
    result.push([cleanCell(row[1]), university, cleanCell(row[3]), cleanCell(row[4]), cleanCell(row[5]), cleanCell(row[6]), cleanCell(row[7])]);
  }
  return result;
}


export function recommendationHeaderSpec(rows = []) {
  const maxRows = Math.min(30, rows.length);
  let best = null;
  const scoreHeaders = headers => {
    const joined = headers.join(" ");
    let score = 0;
    if (/대학명|대학교|(^|\s)대학($|\s)/.test(joined)) score += 5;
    // 공식 파일은 1행 병합 제목(반영과목) 아래에 핵심과목·권장과목이 나뉩니다.
    // 1행만 읽은 후보보다 두 하위 열까지 읽은 2단 헤더를 확실히 우선합니다.
    if (/반영/.test(joined)) score += 2;
    if (/핵심/.test(joined)) score += 3;
    if (/권장|추천/.test(joined)) score += 3;
    if (/과목/.test(joined)) score += 2;
    if (/모집단위|학과|전공|계열/.test(joined)) score += 2;
    if (/권역|지역/.test(joined)) score += 1;
    // 설명문·문서 제목을 헤더에 섞은 후보는 제외에 가깝게 감점합니다.
    // 공식 파일의 실제 열 이름은 모두 짧고, 설명문은 한 셀이 수십 자입니다.
    score -= headers.filter(value => value.length > 45).length * 8;
    return score;
  };
  for (let start = 0; start < maxRows; start += 1) {
    for (let depth = 1; depth <= 3 && start + depth <= maxRows; depth += 1) {
      const width = Math.max(0, ...rows.slice(start, start + depth).map(row => row?.length || 0));
      const headers = Array.from({ length: width }, (_, column) => {
        const parts = [];
        for (let offset = 0; offset < depth; offset += 1) {
          const value = normalizeText(rows[start + offset]?.[column]);
          if (value && !parts.includes(value)) parts.push(value);
        }
        return parts.join(" ");
      });
      const score = scoreHeaders(headers);
      if (!best || score > best.score || (score === best.score && depth < best.depth)) {
        best = { start, end: start + depth - 1, depth, headers, score };
      }
    }
  }
  return best && best.score >= 7 ? best : null;
}
export function recommendationRowsWithMergedHeaders(rows = [], merges = []) {
  const result = rows.map((row, index) => index < 30 ? [...(row || [])] : row);
  (merges || []).forEach(range => {
    if (!range?.s || !range?.e || range.s.r >= 30) return;
    const source = result[range.s.r]?.[range.s.c];
    const sourceText = normalizeText(source);
    // 제목과 설명문도 A:H로 병합돼 있지만 헤더는 아닙니다. 제목의
    // '권장과목(반영과목)'을 전 열에 복사하면 모든 열을 과목 열로 오인하므로,
    // 셀 전체가 실제 열 이름인 병합 셀만 전파합니다.
    if (!/^(?:권역|지역|소재지|대학명|대학교|대학|모집단위(?:\s*\([^)]*\))?|모집학과|학과|전공|계열|분야|단과대|반영과목|반영교과|핵심과목|권장과목|추천과목|비고|참고|안내|유의사항|특이사항)$/i.test(sourceText)) return;
    for (let row = range.s.r; row <= Math.min(range.e.r, 29); row += 1) {
      if (!result[row]) result[row] = [];
      for (let column = range.s.c; column <= range.e.c; column += 1) {
        if (!normalizeText(result[row][column])) result[row][column] = source;
      }
    }
  });
  return result;
}
export function recommendationColumnIndices(headers = []) {
  const normalized = headers.map(value => normalizeText(value));
  const first = regex => normalized.findIndex(value => regex.test(value));
  const all = regex => normalized.map((value, index) => regex.test(value) ? index : -1).filter(index => index >= 0);
  const last = regex => all(regex).at(-1) ?? -1;
  const university = first(/대학명|대학교|^대학$/);
  // '권역/지역'이 함께 있으면 캠퍼스 판정에 필요한 실제 지역 열을 우선합니다.
  const specificRegion = first(/(^|\s)지역($|\s)|소재지/);
  const region = specificRegion >= 0 ? specificRegion : first(/권역/);
  // 공식 파일은 '모집단위'가 계열(왼쪽)·실제 학과(오른쪽) 두 열에 병합돼 있습니다.
  // 가장 오른쪽 열을 학과로, 가장 왼쪽 계열/단과대 열을 학과군 정보로 사용합니다.
  const departmentColumns = all(/모집단위|모집학과|학과|전공/);
  const department = departmentColumns.at(-1) ?? -1;
  const explicitField = first(/계열|분야|단과대/);
  // 병합된 '모집단위'가 두 열(D:E)에 걸친 공식 파일에서는 왼쪽이 계열·단과대,
  // 오른쪽이 실제 학과입니다. 왼쪽 열을 학과군 정보로 보존합니다.
  const field = explicitField >= 0 ? explicitField : departmentColumns.length > 1 ? departmentColumns[0] : -1;
  const core = all(/핵심.*과목|핵심권장|필수.*과목|필수이수/);
  const recommended = all(/권장.*과목|권장교과|추천.*과목/).filter(index => !core.includes(index));
  // '반영과목 핵심과목'처럼 상·하위 헤더가 합쳐진 열은 핵심과목 한 종류로만
  // 분류합니다. 그렇지 않으면 같은 과목이 반영과목에도 중복 저장됩니다.
  const reflected = all(/반영.*과목|반영교과|반영.*교과/)
    .filter(index => !core.includes(index) && !recommended.includes(index));
  const notes = all(/비고|참고|안내|유의|특이사항/);
  const occupied = new Set([...reflected, ...core, ...recommended, ...notes, university, region, department, field].filter(index => index >= 0));
  const genericCourse = all(/과목/).filter(index => !occupied.has(index));
  return {
    university,
    region,
    department,
    field,
    reflected,
    core,
    recommended: recommended.length ? recommended : genericCourse,
    notes,
  };
}
function cellCourseNames(row = [], indices = []) {
  return uniqueCourseNames(indices.flatMap(index => isRecommendationGuidanceText(row[index]) ? [] : splitCourseNames(row[index])));
}
function recommendationCourseVocabulary(rows = [], indices = []) {
  // 비고란 문장 탐색용 어휘에는 국어·수학·과학 같은 넓은 교과명은 넣지 않습니다.
  return specificRecommendationCourses(rows.flatMap(row => indices.flatMap(index => isRecommendationGuidanceText(row?.[index]) ? [] : splitCourseNames(row?.[index]))))
    .filter(course => !GENERIC_GUIDANCE_COURSES.has(courseMatchKey(course)))
    // 일부 대학은 핵심/권장 셀 자체에 '진로와 적성에 맞게 선택' 같은 안내문을
    // 적습니다. 안내문 조각을 과목명 어휘로 수집하면 비고란에서 '진로', '융합',
    // '과학 교과'가 가짜 과목으로 잡히므로 문장성 표현은 어휘에서 제외합니다.
    .filter(course => !/(?:권장|이수|선택|고려|적성|교과|영역|계열|구분|과목|포함|자신|필요|진로선택|융합선택)/.test(normalizeText(course)))
    .filter(course => !/^(?:진로|융합|일반|공통)$/.test(normalizeText(course)))
    .sort((left, right) => courseMatchKey(right).length - courseMatchKey(left).length);
}
function noteContextMatches(label = "", field = "", department = "") {
  const context = compactText(`${field} ${department}`);
  const key = compactText(label);
  if (/공과대학|공학계열|공학/.test(key)) return /공과대학|공학|공대/.test(context);
  if (/자연계열|자연과학/.test(key)) return /자연|과학|공학|의학|약학|간호|보건/.test(context);
  if (/인문계열|인문사회/.test(key)) return /인문|사회|경영|경제|법|교육/.test(context);
  return context.includes(key);
}
function applicableRecommendationNote(note = "", field = "", department = "") {
  let text = normalizeText(note);
  const conditional = /(공과대학|공학계열|자연계열|자연과학계열|인문계열|인문사회계열)(?:의)?\s*경우\s*([^.!?]+[.!?]?)/g;
  text = text.replace(conditional, (_, label, body) => noteContextMatches(label, field, department) ? body : " ");
  return text;
}
export function recommendedCoursesFromNotes(notes = [], vocabulary = [], { field = "", department = "" } = {}) {
  const text = (notes || [])
    // '전 모집단위'에 예시로 든 국어교육과 과목을 모든 학과의 권장과목으로
    // 오해하지 않습니다. 특정 과목을 직접 '포함'·'이수 권장'한 문장은 유지합니다.
    .filter(note => !(/학과별\s*특성/.test(normalizeText(note)) && /예\s*[-:：]/.test(normalizeText(note))))
    .map(note => applicableRecommendationNote(note, field, department))
    .filter(note => /권장|이수|필수|핵심/.test(note))
    .join(" ");
  if (!text) return [];
  // 과목 목록과 비고 문장 양쪽 모두 Ⅰ/Ⅱ/I/II를 1/2로 통일해야
  // 비고의 '미적분Ⅰ'이 어휘 목록의 '미적분I'과 정확히 연결됩니다.
  const compact = compactText(normalizeCourseNumerals(text));
  const occupied = [];
  const result = [];
  (vocabulary || []).forEach(course => {
    const key = courseMatchKey(course);
    if (!key || GENERIC_GUIDANCE_COURSES.has(key)) return;
    let position = compact.indexOf(key);
    let found = false;
    while (position >= 0) {
      const end = position + key.length;
      if (!occupied.some(([left, right]) => position >= left && end <= right)) {
        occupied.push([position, end]);
        found = true;
      }
      position = compact.indexOf(key, position + 1);
    }
    if (found) result.push(course);
  });
  return uniqueCourseNames(result);
}
function coalesceRecommendationRecords(records = []) {
  const map = new Map();
  records.forEach(record => {
    const key = recommendationIdentityKey(record);
    if (!key) return;
    if (!map.has(key)) {
      map.set(key, {
        ...record,
        reflected: [...(record.reflected || [])],
        core: [...(record.core || [])],
        recommended: [...(record.recommended || [])],
        noteRecommended: [...(record.noteRecommended || [])],
        notes: [...(record.notes || [])],
        sheets: [...(record.sheets || [])],
      });
      return;
    }
    const current = map.get(key);
    current.reflected = uniqueCourseNames([current.reflected, record.reflected]);
    current.core = uniqueCourseNames([current.core, record.core]);
    current.recommended = uniqueCourseNames([current.recommended, record.recommended]);
    current.noteRecommended = uniqueCourseNames([current.noteRecommended, record.noteRecommended]);
    current.notes = Array.from(new Set([...(current.notes || []), ...(record.notes || [])].filter(Boolean)));
    current.sheets = Array.from(new Set([...(current.sheets || []), ...(record.sheets || [])].filter(Boolean)));
    if (!current.region) current.region = record.region || "";
    if (!current.field) current.field = record.field || "";
  });
  return Array.from(map.values());
}
export async function parseRecommendedSubjectsWorkbook(file, onProgress = () => {}) {
  onProgress("대교협·어디가 권장과목 자료를 읽는 중입니다.");
  const XLSX = await import("xlsx");
  const workbook = XLSX.read(await file.arrayBuffer(), { type: "array", cellDates: false, dense: true });
  const records = [];
  const skippedSheets = [];
  workbook.SheetNames.forEach(sheetName => {
    const sheet = workbook.Sheets[sheetName];
    if (!sheet) return;
    // 병합 범위의 행 좌표와 배열 인덱스를 일치시키기 위해 빈 행도 유지합니다.
    const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: "", raw: true, blankrows: true });
    const headerRows = recommendationRowsWithMergedHeaders(rows, sheet["!merges"] || []);
    const header = recommendationHeaderSpec(headerRows);
    if (!header) {
      skippedSheets.push(sheetName);
      return;
    }
    const columns = recommendationColumnIndices(header.headers);
    const courseColumns = [...columns.reflected, ...columns.core, ...columns.recommended];
    if (columns.university < 0 || !courseColumns.length) {
      skippedSheets.push(sheetName);
      return;
    }
    const courseVocabulary = recommendationCourseVocabulary(rows.slice(header.end + 1), courseColumns);
    let lastUniversity = "";
    let lastRegion = "";
    let lastField = "";
    for (let index = header.end + 1; index < rows.length; index += 1) {
      const row = rows[index] || [];
      const explicitUniversity = cleanCell(row[columns.university]);
      if (explicitUniversity) lastUniversity = explicitUniversity;
      if (columns.region >= 0 && cleanCell(row[columns.region])) lastRegion = cleanCell(row[columns.region]);
      if (columns.field >= 0 && cleanCell(row[columns.field])) lastField = cleanCell(row[columns.field]);
      const university = explicitUniversity || lastUniversity;
      if (!university || /대학명|합계|총계|^계$/.test(university)) continue;
      // 데이터 행 자체가 D:E로 병합된 경우 오른쪽 학과 열은 비어 있습니다.
      // 이때는 왼쪽 모집단위 값을 학과명으로 사용하고, D/E가 분리된 행은 E를 우선합니다.
      const department = columns.department >= 0
        ? (cleanCell(row[columns.department]) || (columns.field >= 0 ? cleanCell(row[columns.field]) : ""))
        : "";
      const field = columns.field >= 0 ? (cleanCell(row[columns.field]) || lastField) : lastField;
      const reflected = cellCourseNames(row, columns.reflected);
      const core = cellCourseNames(row, columns.core);
      const recommended = cellCourseNames(row, columns.recommended);
      const courseGuidanceNotes = courseColumns.map(column => cleanCell(row[column])).filter(isRecommendationGuidanceText);
      const notes = Array.from(new Set([
        ...columns.notes.map(column => cleanCell(row[column])).filter(Boolean),
        ...courseGuidanceNotes,
      ]));
      const noteRecommended = recommendedCoursesFromNotes(notes, courseVocabulary, { field, department });
      if (!reflected.length && !core.length && !recommended.length && !noteRecommended.length && !notes.length) continue;
      records.push({
        region: columns.region >= 0 ? (cleanCell(row[columns.region]) || lastRegion) : lastRegion,
        university,
        department,
        field,
        reflected,
        core,
        recommended,
        noteRecommended,
        notes,
        sheets: [sheetName],
      });
    }
  });
  const merged = coalesceRecommendationRecords(records);
  if (!merged.length) throw new Error("권장과목 자료를 읽지 못했습니다. 어디가의 ‘2028학년도 권역별 대학별 권장과목(반영과목)’ XLSX 파일인지 확인해주세요.");
  onProgress(`권장과목 ${merged.length.toLocaleString()}개 대학·모집단위 연결 정보를 정리했습니다.`);
  return {
    schemaVersion: 4,
    source: {
      fileName: file.name,
      fileSize: file.size,
      parsedAt: new Date().toISOString(),
      reference: "대입정보포털 어디가 · 2028학년도 권역별 대학별 권장과목(반영과목)",
      referenceDate: "2025-09-30 대학 발표자료 탑재 기준",
      publishedDate: "2026-02-20",
      url: OFFICIAL_RECOMMENDED_SOURCE_URL,
    },
    stats: {
      records: merged.length,
      universities: unique(merged.map(item => universityIdentityKey(item.university, item.region || ""))).length,
      sheets: workbook.SheetNames.length,
      skippedSheets,
    },
    records: merged,
  };
}
export async function loadRecommendedSubjectData(force = false) {
  if (!force && recommendedSubjectCache) return recommendedSubjectCache;
  if (!force && recommendedSubjectCachePromise) return recommendedSubjectCachePromise;
  recommendedSubjectCachePromise = readStorage(RECOMMENDED_SUBJECT_STORAGE_KEY, null, { throwOnError: true }).then(value => {
    // v1·v2는 병합 헤더의 실제 학과/지역과 비고란 과목을 잃었고, v3는 선택 안내문을
    // 과목명으로 저장했습니다. 잘못 연결된 캐시 대신 수정 파서로 원본을 다시 반영합니다.
    recommendedSubjectCache = value && Number(value.schemaVersion) === 4 ? value : null;
    recommendedSubjectCachePromise = null;
    return recommendedSubjectCache;
  }).catch(error => {
    recommendedSubjectCachePromise = null;
    throw error;
  });
  return recommendedSubjectCachePromise;
}
function updateRecommendedSubjectCache(value) {
  recommendedSubjectCache = value;
  recommendedSubjectCachePromise = null;
  if (typeof window !== "undefined") {
    try {
      window.dispatchEvent(new CustomEvent("kd-recommended-subjects-updated", { detail: value || null }));
    } catch {
      // CustomEvent를 사용할 수 없는 오래된 환경에서는 다음 화면 진입 시 다시 읽습니다.
    }
  }
}
export function recommendationForUnit(recommendationData, university, region = "", department = "", indexes = null, targetField = "") {
  const records = recommendationData?.records || [];
  const universityKey = universityIdentityKey(university, region);
  const sameUniversity = indexes?.byUniversity?.get(universityKey)
    || records.filter(item => universityIdentityKey(item.university, item.region || "") === universityKey);
  const officialCandidates = sourceRows => {
    const targetFamily = recommendationDepartmentFamily(department);
    const exactDepartment = department
      ? sourceRows.filter(item => item.department && sameRecommendationDepartment(item.department, department))
      : [];
    const exactKeys = new Set(exactDepartment.map(item => recommendationIdentityKey(item)));
    const similarDepartment = department
      ? sourceRows.filter(item => {
        if (!item.department || exactKeys.has(recommendationIdentityKey(item)) || !unitSimilar(item.department, department)) return false;
        // '화학과'와 '화학공학과'처럼 글자는 겹치지만 학과군이 다른 모집단위를
        // 같은 대학 공식자료로 오연결하지 않습니다.
        const itemFamily = recommendationDepartmentFamily(item.department, item.field);
        // 목표 학과 자체의 학과군을 확정하지 못했을 때는 단어 일부가 겹친다는 이유만으로
        // 임의의 공식 학과 한 곳을 직접 연결하지 않습니다. 아래의 동일 대학·공식 계열
        // 과반 규칙으로 넘기는 편이 근거와 표시 모두 더 정확합니다.
        return !!targetFamily.key && itemFamily.key === targetFamily.key;
      })
      : [];
    const commonDepartment = sourceRows.filter(item => !item.department || ["전체","전모집단위","공통","대학전체","전학과"].includes(compactText(item.department)));
    const sameFamily = targetFamily.key
      ? sourceRows.filter(item => item.department && recommendationDepartmentFamily(item.department, item.field).key === targetFamily.key)
      : [];
    const familyDepartmentCount = new Set(sameFamily.map(item => recommendationDepartmentKey(item.department))).size;
    const unambiguousFamily = familyDepartmentCount === 1 ? sameFamily : [];
    return [
      ["모집단위 기준", exactDepartment],
      ["대학 발표 유사 모집단위 기준", similarDepartment],
      ["대학 공통 기준", commonDepartment],
      ["대학 발표 동일 학과군 기준", unambiguousFamily],
    ].map(([scope, rows]) => [scope, rows.filter(item => !isGenericRecommendationRecord(item))]);
  };
  let selected = officialCandidates(sameUniversity).find(([, rows]) => rows.length);
  // 대학명은 같지만 NAVI와 권장과목 파일의 지역·캠퍼스 문자열이 다를 수 있습니다.
  // 같은 대학 전체에서 '동일 학과' 공식 행이 한 캠퍼스로 유일하게 확정되는 경우에만
  // 지역을 넘어 복구합니다. 유사학과나 학과군으로는 캠퍼스를 넘지 않습니다.
  if (!selected && department) {
    const universityBase = universityBaseKey(university);
    const sameBaseUniversity = indexes?.byUniversityBase?.get(universityBase)
      || records.filter(item => universityBaseKey(item.university) === universityBase);
    const baseExact = sameBaseUniversity.filter(item => item.department
      && sameRecommendationDepartment(item.department, department)
      && !isGenericRecommendationRecord(item));
    const campuses = new Set(baseExact.map(item => universityIdentityKey(item.university, item.region || "")));
    if (baseExact.length && campuses.size === 1) selected = ["대학 동일 모집단위 공식자료 기준", baseExact];
  }
  // 주거환경학과처럼 XLSX에 학과 행은 없지만, 해당 대학이 공식 분류한 계열 행들이
  // 충분히 있는 경우가 있습니다. 이때 다른 대학 자료로 바로 넘어가지 않고 같은 대학의
  // 공식 계열에서 '과반 반복'된 과목만 보완 정보로 연결합니다. 한 행의 특이 과목이나
  // 서로 다른 공학/자연 계열을 단순 합집합으로 섞지는 않습니다.
  if (!selected) {
    const fieldHint = recommendationOfficialFieldHint(department, targetField);
    const fieldRows = fieldHint
      ? sameUniversity.filter(item => compactText(item.field).includes(compactText(fieldHint.token)) && !isGenericRecommendationRecord(item))
      : [];
    const consensus = recommendationDepartmentConsensus(fieldRows, { ratio: .5, minDepartments: 3, minMentions: 2 });
    if (consensus) {
      return {
        university,
        department,
        matchedDepartment: "",
        scope: `해당 대학 ${fieldHint.label} 계열 공식자료 공통 기준`,
        reflected: [],
        core: consensus.coreCourses,
        recommended: consensus.recommendedCourses,
        noteRecommended: [],
        commonCourses: consensus.commonCourses,
        referenceCount: consensus.departmentCount,
        consensusThreshold: consensus.threshold,
        strongConsensusThreshold: consensus.strongThreshold,
        consensusRatio: consensus.ratio,
        mentionCounts: consensus.mentionCounts,
        coreMentionCounts: consensus.coreMentionCounts,
        recommendedMentionCounts: consensus.recommendedMentionCounts,
        notes: [],
        source: recommendationData?.source || null,
        estimated: true,
        estimateKind: "university-field",
        officialFieldLabel: fieldHint.label,
        estimatedFrom: consensus.departments.slice(0, 4),
      };
    }
  }
  const connectedSource = selected?.[1] || [];
  // 특정 모집단위 연결에 실패했다고 다른 학과 권장과목을 합쳐 보여주지 않습니다.
  if (!connectedSource.length) return null;
  const reflected = uniqueCourseNames(connectedSource.flatMap(item => item.reflected || []));
  const core = uniqueCourseNames(connectedSource.flatMap(item => item.core || item.required || []));
  const recommended = uniqueCourseNames(connectedSource.flatMap(item => item.recommended || []));
  const noteRecommended = uniqueCourseNames(connectedSource.flatMap(item => item.noteRecommended || []));
  if (!reflected.length && !core.length && !recommended.length && !noteRecommended.length) return null;
  return {
    university,
    department,
    matchedDepartment: connectedSource[0]?.department || "",
    scope: selected[0],
    reflected,
    core,
    recommended,
    noteRecommended,
    notes: Array.from(new Set(connectedSource.flatMap(item => item.notes || []).filter(Boolean))).slice(0, 4),
    source: recommendationData?.source || null,
  };
}
const RECOMMENDATION_DEPARTMENT_FAMILIES = [
  ["computing", "컴퓨터·소프트웨어·AI", /컴퓨터|컴퓨팅|소프트웨어|전산|인공지능|데이터사이언|데이터과학|빅데이터|정보보호|정보보안|산업보안|사이버보안|스마트보안|클라우드|게임공|가상현실|디지털융합정보|정보융합|ict|it융합|ai학|ai소프트웨어|ai컴퓨터|ai데이터|ai융합|ai공|첨단컴퓨팅|지능형소프트웨어/],
  ["electrical", "전기·전자·반도체·통신", /전기|전자|반도체|디스플레이|정보통신|통신공|차세대통신|네트워크융합|제어계측|제어공|로봇|임베디드|iot/],
  ["mechanical", "기계·모빌리티·항공", /기계|자동차|미래차|모빌리티|항공우주|항공공|항공기계|항공운항|조선|해양공학|메카트로닉스|철도.*공|냉동공조/],
  ["chemical", "화학·신소재·에너지", /화공|화학.*공|신소재|재료|첨단소재|소재부품|에너지.*공|미래에너지|에너지융합|에너지시스템|에너지소재|에너지자원|고분자|나노.*공|나노소재|나노재료|배터리|이차전지|자원공|원자력|세라믹|금속.*재료|섬유.*공/],
  ["industrial", "산업·시스템공학", /산업.*공|시스템경영|경영공학|기술경영|품질경영|스마트팩토리/],
  ["architecture", "건축·도시", /건축|도시|스마트시티|조경/],
  ["civil_environment", "토목·환경·안전공학", /토목|환경공|사회기반|건설|교통공|안전공|소방안전|소방방재|재난관리|방재공/],
  ["agriculture", "농생명·식품·산림", /농업|농학|농생명|원예|산림|식품|축산|동물자원|동물산업|동물응용|반려동물|식물자원|식물생산|응용식물|생물자원|생명자원|스마트그린자원|스마트팜|수산|해양생명/],
  ["bio", "생명·바이오·의공학", /생명|바이오|의생명|생물|유전|미생물|생화학|분자의약|약과학|의공|의료공|바이오메디컬|제약.*공/],
  ["medical", "의·치·한·약·수의학", /의예|의학|치의|한의|약학|수의/],
  ["nursing", "간호", /간호/],
  ["health", "보건·재활", /물리치료|작업치료|방사선|임상병리|보건|응급구조|치위생|안경광학|재활|언어치료|의료경영|운동처방|운동건강|건강관리/],
  ["math", "수학·통계", /수학|통계|금융수학|경제수학|응용수리|수리과학/],
  ["physics", "물리·천문", /물리학|응용물리|전자물리|나노물리|물리교육|물리과학|^물리$|천문|우주과학/],
  // 화학공학·화학생명공학은 위 chemical에서 먼저 분류됩니다. 여기서는 화학과,
  // 응용·나노·의약·환경화학처럼 학교마다 이름이 다른 순수/응용화학 계열을 함께 묶습니다.
  ["chemistry", "화학", /화학/],
  ["earth", "지구·환경과학", /지구|지질|대기|해양학|환경과학|지구환경|기상/],
  ["engineering", "공학 일반", /공학|공과대|융합공|스마트.*공/],
  ["economics", "경제·금융·통상", /경제|금융|국제통상|글로벌통상|무역경제/],
  ["business", "경영·회계·물류", /경영|비즈니스|비지니스|회계|세무|무역|유통|물류|보험|부동산/],
  ["law_public", "법·행정·정치", /법학|법무|행정|정치외교|국제관계|경찰|소방행정|국가안보|밀리터리|군사|국방/],
  ["social", "사회·복지·심리", /사회복지|생활복지|사회학|심리|상담|아동|청소년|가족|노인|문화인류|인류학|국제개발|고용서비스|휴먼서비스/],
  ["media", "미디어·언론·콘텐츠", /미디어|언론|신문방송|광고홍보|콘텐츠|커뮤니케이션|영상제작/],
  ["humanities", "언어·문학·역사·철학", /국어국문|한국어문|영어영문|영어산업|영미학|영어과|중어중문|중국학|중국어|일어일문|일본학|일본어|독어독문|독일|불어불문|프랑스|노어노문|러시아|유라시아|서어서문|스페인|통번역|외국어|문예창작|국어교육|영어교육|사학|역사|철학|종교|신학|불교|문헌정보|고고|언어학|문화유산/],
  ["tourism", "관광·호텔·항공서비스", /관광|호텔|외식|항공서비스/],
  ["education", "교육·교직", /교육|교직|초등|유아교육|특수교육/],
  ["design", "디자인·미술·패션", /디자인|미술|조형|패션/],
  ["sports", "체육·스포츠", /체육|스포츠|레저|태권도|경기지도|골프/],
  ["arts", "음악·공연·예술", /음악|무용|연극|영화|공연|예술/],
];

export function recommendationDepartmentKey(department = "") {
  return compactUnit(department);
}

export function recommendationDepartmentKeys(department = "") {
  const text = normalizeText(department)
    .replace(/[（]/g, "(").replace(/[）]/g, ")")
    .replace(/\([^)]*\)/g, " ")
    .replace(/계열|모집단위|전공자율선택제|자율전공/g, " ");
  // '화학과→화학', '영어산업학과→영어산업', '컴퓨터공학과→컴퓨터공학'처럼
  // 어근에 포함된 '학' 때문에 한 가지 접미사 규칙만으로는 학과/학부/전공 변형을
  // 모두 맞출 수 없습니다. 보수적인 후보키들의 교집합으로 동일 학과를 판정합니다.
  return unique([
    recommendationDepartmentKey(department),
    compactText(text.replace(/(?:학과|학부|전공)$/g, "")),
    compactText(text.replace(/(?:과|부|전공)$/g, "")),
  ].filter(Boolean));
}

function sameRecommendationDepartment(left = "", right = "") {
  const rightKeys = new Set(recommendationDepartmentKeys(right));
  return recommendationDepartmentKeys(left).some(key => rightKeys.has(key));
}

export function recommendationDepartmentFamily(department = "", field = "") {
  const key = compactText(department);
  const matched = RECOMMENDATION_DEPARTMENT_FAMILIES.find(([, , pattern]) => pattern.test(key));
  if (matched) return { key: matched[0], label: matched[1] };
  const normalizedField = compactText(field);
  return { key: "", label: normalizedField || "동일 계열" };
}

export function recommendationOfficialFieldHint(department = "", field = "") {
  const text = compactText(`${department} ${field}`);
  // 현재는 공식 XLSX의 대분류가 명확하고 학과 의미가 안정적인 생활과학 계열만
  // 보수적으로 보완합니다. '인문/자연' 같은 NAVI 대계열만으로는 연결하지 않습니다.
  if (/주거환경|주거학|생활과학|의류|의상|소비자|아동가족/.test(text)) {
    return { token: "생활과학", label: "생활과학" };
  }
  return null;
}

function recommendationCoursePriority(courseKey = "") {
  if (/^미적분/.test(courseKey)) return 0;
  if (courseKey === "기하") return 1;
  if (/확률.*통계/.test(courseKey)) return 2;
  if (/물리/.test(courseKey)) return 3;
  if (/화학/.test(courseKey)) return 4;
  if (/생명|생물/.test(courseKey)) return 5;
  if (/지구/.test(courseKey)) return 6;
  if (/정보|인공지능|데이터/.test(courseKey)) return 7;
  return 20;
}

export function recommendationConsensus(pool = [], targetUniversityKey = "", { ratio = .25, minUniversities = 4, minMentions = 2, maxCourses = Infinity } = {}) {
  const universityCourses = new Map();
  const universityCourseRoles = new Map();
  const courseNames = new Map();
  const universityNames = new Map();
  const broadExcluded = new Set(["국어", "수학", "영어", "사회", "과학", "제2외국어", "한문"].map(courseMatchKey));
  pool.forEach(item => {
    const universityKey = universityIdentityKey(item.university, item.region || "");
    if (!universityKey || universityKey === targetUniversityKey) return;
    if (isGenericRecommendationRecord(item)) return;
    const coreCourses = specificRecommendationCourses(item.core || item.required || [])
      .filter(course => !broadExcluded.has(courseMatchKey(course)));
    const recommendedCourses = specificRecommendationCourses([item.reflected || [], item.recommended || [], item.noteRecommended || []])
      .filter(course => !broadExcluded.has(courseMatchKey(course)));
    const courses = uniqueCourseNames([coreCourses, recommendedCourses]);
    // 과목을 발표하지 않은 빈 행은 '권장하지 않은 대학'이 아닙니다. 실제로 과목을
    // 제시한 대학들만 분모에 넣어야 '자료 제시 대학 중 과반'이 정확히 계산됩니다.
    if (!courses.length) return;
    if (!universityCourses.has(universityKey)) universityCourses.set(universityKey, new Set());
    if (!universityCourseRoles.has(universityKey)) universityCourseRoles.set(universityKey, new Map());
    universityNames.set(universityKey, item.university);
    const roles = universityCourseRoles.get(universityKey);
    coreCourses.forEach(course => roles.set(courseMatchKey(course), "core"));
    recommendedCourses.forEach(course => {
      const key = courseMatchKey(course);
      if (!roles.has(key)) roles.set(key, "recommended");
    });
    courses.forEach(course => {
      const courseKey = courseMatchKey(course);
      if (!courseKey) return;
      universityCourses.get(universityKey).add(courseKey);
      if (!courseNames.has(courseKey)) courseNames.set(courseKey, course);
    });
  });
  const universityCount = universityCourses.size;
  if (universityCount < minUniversities) return null;
  const counts = new Map();
  universityCourses.forEach(courses => courses.forEach(courseKey => counts.set(courseKey, (counts.get(courseKey) || 0) + 1)));
  const coreCounts = new Map();
  const recommendedCounts = new Map();
  universityCourseRoles.forEach(roles => roles.forEach((role, courseKey) => {
    const map = role === "core" ? coreCounts : recommendedCounts;
    map.set(courseKey, (map.get(courseKey) || 0) + 1);
  }));
  // 과반만 남기던 기존 기준은 학과별 과목 수 차이가 지나치게 컸습니다.
  // 4개 이상 대학을 표본으로 하고, 최소 2개 대학이면서 표본의 25% 이상이 반복
  // 제시한 과목을 보완 자료로 채택합니다. 단 1개 대학만의 특이 과목은 제외합니다.
  const threshold = Math.max(minMentions, Math.ceil(universityCount * ratio));
  const strongThreshold = Math.max(3, Math.ceil(universityCount * .5));
  const courses = Array.from(counts.entries())
    .filter(([, count]) => count >= threshold)
    .sort((a, b) => b[1] - a[1] || recommendationCoursePriority(a[0]) - recommendationCoursePriority(b[0]) || String(courseNames.get(a[0])).localeCompare(String(courseNames.get(b[0])), "ko"))
    .slice(0, Number.isFinite(maxCourses) ? maxCourses : undefined)
    .map(([courseKey]) => courseNames.get(courseKey));
  if (!courses.length) return null;
  return {
    courses,
    universityCount,
    threshold,
    strongThreshold,
    ratio,
    coreCourses: courses.filter(course => (coreCounts.get(courseMatchKey(course)) || 0) > (recommendedCounts.get(courseMatchKey(course)) || 0)),
    recommendedCourses: courses.filter(course => (coreCounts.get(courseMatchKey(course)) || 0) <= (recommendedCounts.get(courseMatchKey(course)) || 0)),
    commonCourses: courses.filter(course => (counts.get(courseMatchKey(course)) || 0) >= strongThreshold),
    mentionCounts: Object.fromEntries(Array.from(counts.entries()).map(([courseKey, count]) => [courseNames.get(courseKey), count])),
    coreMentionCounts: Object.fromEntries(Array.from(coreCounts.entries()).map(([courseKey, count]) => [courseNames.get(courseKey), count])),
    recommendedMentionCounts: Object.fromEntries(Array.from(recommendedCounts.entries()).map(([courseKey, count]) => [courseNames.get(courseKey), count])),
    universities: Array.from(universityNames.values()),
  };
}

export function recommendationDepartmentConsensus(pool = [], { ratio = .5, minDepartments = 3, minMentions = 2, maxCourses = Infinity } = {}) {
  const departmentCourses = new Map();
  const departmentCourseRoles = new Map();
  const courseNames = new Map();
  const departmentNames = new Map();
  const broadExcluded = new Set(["국어", "수학", "영어", "사회", "과학", "제2외국어", "한문"].map(courseMatchKey));
  pool.forEach(item => {
    const departmentKey = recommendationIdentityKey(item);
    if (!departmentKey || isGenericRecommendationRecord(item)) return;
    const coreCourses = specificRecommendationCourses(item.core || item.required || [])
      .filter(course => !broadExcluded.has(courseMatchKey(course)));
    const recommendedCourses = specificRecommendationCourses([item.reflected || [], item.recommended || [], item.noteRecommended || []])
      .filter(course => !broadExcluded.has(courseMatchKey(course)));
    const courses = uniqueCourseNames([coreCourses, recommendedCourses]);
    if (!courses.length) return;
    if (!departmentCourses.has(departmentKey)) departmentCourses.set(departmentKey, new Set());
    if (!departmentCourseRoles.has(departmentKey)) departmentCourseRoles.set(departmentKey, new Map());
    departmentNames.set(departmentKey, item.department || item.field || "모집단위");
    const roles = departmentCourseRoles.get(departmentKey);
    coreCourses.forEach(course => roles.set(courseMatchKey(course), "core"));
    recommendedCourses.forEach(course => {
      const key = courseMatchKey(course);
      if (!roles.has(key)) roles.set(key, "recommended");
    });
    courses.forEach(course => {
      const key = courseMatchKey(course);
      if (!key) return;
      departmentCourses.get(departmentKey).add(key);
      if (!courseNames.has(key)) courseNames.set(key, course);
    });
  });
  const departmentCount = departmentCourses.size;
  if (departmentCount < minDepartments) return null;
  const counts = new Map();
  departmentCourses.forEach(courses => courses.forEach(key => counts.set(key, (counts.get(key) || 0) + 1)));
  const coreCounts = new Map();
  const recommendedCounts = new Map();
  departmentCourseRoles.forEach(roles => roles.forEach((role, key) => {
    const target = role === "core" ? coreCounts : recommendedCounts;
    target.set(key, (target.get(key) || 0) + 1);
  }));
  const threshold = Math.max(minMentions, Math.ceil(departmentCount * ratio));
  const strongThreshold = threshold;
  const courses = Array.from(counts.entries())
    .filter(([, count]) => count >= threshold)
    .sort((a, b) => b[1] - a[1] || recommendationCoursePriority(a[0]) - recommendationCoursePriority(b[0]) || String(courseNames.get(a[0])).localeCompare(String(courseNames.get(b[0])), "ko"))
    .slice(0, Number.isFinite(maxCourses) ? maxCourses : undefined)
    .map(([key]) => courseNames.get(key));
  if (!courses.length) return null;
  return {
    courses,
    departmentCount,
    threshold,
    strongThreshold,
    ratio,
    coreCourses: courses.filter(course => (coreCounts.get(courseMatchKey(course)) || 0) >= (recommendedCounts.get(courseMatchKey(course)) || 0)),
    recommendedCourses: courses.filter(course => (coreCounts.get(courseMatchKey(course)) || 0) < (recommendedCounts.get(courseMatchKey(course)) || 0)),
    commonCourses: [...courses],
    mentionCounts: Object.fromEntries(courses.map(course => [course, counts.get(courseMatchKey(course)) || 0])),
    coreMentionCounts: Object.fromEntries(courses.map(course => [course, coreCounts.get(courseMatchKey(course)) || 0])),
    recommendedMentionCounts: Object.fromEntries(courses.map(course => [course, recommendedCounts.get(courseMatchKey(course)) || 0])),
    departments: Array.from(departmentNames.values()),
  };
}

// 성능 개선(전반적인 렉): 위 estimateRecommendationForUnit()을 처음 추가했을 때는 호출될 때마다
// recommendationData.records 전체(수천 건 가능)를 여러 번 filter()해서 훑었습니다. 이 함수는
// enriched useMemo 안에서 전체 모집단위(6,373건)마다 호출되므로, "6,373 × 자료 전체 스캔"이
// 되어 버벅임의 새로운 원인이 됐습니다. 학과명·계열 자료를 한 번만 Map으로 미리 묶어두고
// (recommendedData가 바뀔 때만 다시 계산), 각 모집단위에서는 그 Map에서 바로 꺼내 쓰게 바꿨습니다.
export function buildRecommendationEstimateIndexes(recommendationData) {
  const records = recommendationData?.records || [];
  const byUniversity = new Map();
  const byUniversityBase = new Map();
  const byDepartment = new Map();
  const byFamily = new Map();
  const byField = new Map();
  records.forEach(item => {
    const universityKey = universityIdentityKey(item.university, item.region || "");
    if (universityKey) {
      if (!byUniversity.has(universityKey)) byUniversity.set(universityKey, []);
      byUniversity.get(universityKey).push(item);
    }
    const universityBase = universityBaseKey(item.university);
    if (universityBase) {
      if (!byUniversityBase.has(universityBase)) byUniversityBase.set(universityBase, []);
      byUniversityBase.get(universityBase).push(item);
    }
    recommendationDepartmentKeys(item.department).forEach(deptKey => {
      if (!byDepartment.has(deptKey)) byDepartment.set(deptKey, []);
      byDepartment.get(deptKey).push(item);
    });
    const family = recommendationDepartmentFamily(item.department, item.field);
    if (family.key) {
      if (!byFamily.has(family.key)) byFamily.set(family.key, []);
      byFamily.get(family.key).push(item);
    }
    const fieldKey = compactText(item.field);
    if (fieldKey) {
      if (!byField.has(fieldKey)) byField.set(fieldKey, []);
      byField.get(fieldKey).push(item);
    }
  });
  return { byUniversity, byUniversityBase, byDepartment, byFamily, byField, source: recommendationData?.source || null };
}
export function estimateRecommendationForUnit(indexes, university, region = "", department = "", field = "") {
  if (!indexes || (!indexes.byDepartment.size && !indexes.byFamily.size && !indexes.byField.size)) return null;
  const targetKey = universityIdentityKey(university, region);
  const deptKeys = recommendationDepartmentKeys(department);
  const fieldKey = compactText(field);
  const family = recommendationDepartmentFamily(department, field);
  const candidates = [
    { pool: Array.from(new Set(deptKeys.flatMap(deptKey => indexes.byDepartment.get(deptKey) || []))), matchedBy: "department", ratio: family.key === "architecture" ? .5 : .25, minUniversities: 4, minMentions: 2, maxCourses: Infinity },
    { pool: family.key ? (indexes.byFamily.get(family.key) || []) : [], matchedBy: "family", ratio: family.key === "architecture" ? .5 : .25, minUniversities: 4, minMentions: 2, maxCourses: Infinity },
    { pool: fieldKey ? (indexes.byField.get(fieldKey) || []) : [], matchedBy: "field", ratio: .35, minUniversities: 12, minMentions: 5, maxCourses: Infinity },
  ];
  let selected = null;
  for (const candidate of candidates) {
    const consensus = recommendationConsensus(candidate.pool, targetKey, candidate);
    if (consensus) { selected = { ...candidate, consensus }; break; }
  }
  if (!selected) return null;
  const { consensus, matchedBy } = selected;
  const scope = matchedBy === "department"
    ? "동일 학과 여러 대학 공통 권장과목"
    : matchedBy === "family"
      ? `${family.label} 학과군 여러 대학 공통 권장과목`
      : "동일 계열 여러 대학 공통 권장과목";
  return {
    university,
    department,
    matchedDepartment: matchedBy === "department" ? department : "",
    scope,
    reflected: [],
    core: consensus.coreCourses,
    recommended: consensus.recommendedCourses,
    noteRecommended: [],
    commonCourses: consensus.commonCourses,
    referenceCount: consensus.universityCount,
    consensusThreshold: consensus.threshold,
    strongConsensusThreshold: consensus.strongThreshold,
    consensusRatio: consensus.ratio,
    mentionCounts: consensus.mentionCounts,
    coreMentionCounts: consensus.coreMentionCounts,
    recommendedMentionCounts: consensus.recommendedMentionCounts,
    notes: [],
    source: indexes.source,
    estimated: true,
    estimatedFrom: consensus.universities.slice(0, 3),
  };
}
export function recommendationProgress(recommendation, studentSubjects = []) {
  if (!recommendation) return null;
  const normalizedStudentSubjects = uniqueStudentSubjects(studentSubjects);
  const core = uniqueCourseNames(recommendation.core?.length ? recommendation.core : recommendation.required || []);
  const coreKeys = new Set(core.map(courseMatchKey));
  const recommended = uniqueCourseNames(recommendation.recommended || []).filter(course => !coreKeys.has(courseMatchKey(course)));
  const recommendedKeys = new Set([...coreKeys, ...recommended.map(courseMatchKey)]);
  const noteRecommended = uniqueCourseNames(recommendation.noteRecommended || []).filter(course => !recommendedKeys.has(courseMatchKey(course)));
  const occupied = new Set([...recommendedKeys, ...noteRecommended.map(courseMatchKey)]);
  const reflected = uniqueCourseNames(recommendation.reflected || []).filter(course => !occupied.has(courseMatchKey(course)));
  const universityFieldEstimate = recommendation.estimateKind === "university-field";
  const courseGroups = universityFieldEstimate
    ? [["동일 대학·계열 공통 핵심과목", core], ["동일 대학·계열 공통 권장과목", recommended]]
    : recommendation.estimated
    ? [["여러 대학 공통 핵심과목", core], ["여러 대학 공통 권장과목", recommended]]
    : [["핵심과목", core], ["권장과목", recommended], ["비고란 이수 권장", noteRecommended], ["반영과목", reflected]];
  const targets = uniqueCourseNames(courseGroups.flatMap(([, courses]) => courses));
  const matched = targets.filter(course => studentCourseMatch(normalizedStudentSubjects, course));
  return {
    total: targets.length,
    matched: matched.length,
    studentCourseCount: normalizedStudentSubjects.length,
    matchedCourses: matched,
    missingCourses: targets.filter(course => !matched.includes(course)),
    courseGroups: courseGroups.filter(([, courses]) => courses.length),
    ratio: targets.length ? matched.length / targets.length : null,
    estimated: !!recommendation.estimated,
    estimateKind: recommendation.estimateKind || "",
    officialFieldLabel: recommendation.officialFieldLabel || "",
    estimatedFrom: recommendation.estimatedFrom || [],
    commonCourses: recommendation.commonCourses || [],
    referenceCount: recommendation.referenceCount || 0,
    consensusThreshold: recommendation.consensusThreshold || 0,
    strongConsensusThreshold: recommendation.strongConsensusThreshold || 0,
    mentionCounts: recommendation.mentionCounts || {},
  };
}
function findEnrichedWorkspaceEntry(enriched = [], item = {}) {
  const identity = universityIdentityKey(item.university, item.region || "");
  const department = compactText(item.department);
  if (!department) return null;
  const matches = enriched.filter(({ row }) => universityIdentityKey(row?.[3], row?.[1]) === identity
    && [row?.[4], row?.[5]].some(value => compactText(value) === department));
  return matches.length === 1 ? matches[0] : null;
}
export function buildEnrichedWorkspaceIndex(enriched = []) {
  const index = new Map();
  (enriched || []).forEach(entry => {
    const row = entry?.row;
    const identity = universityIdentityKey(row?.[3], row?.[1]);
    unique([row?.[4], row?.[5]].map(compactText).filter(Boolean)).forEach(department => {
      const key = `${identity}|${department}`;
      if (!index.has(key)) index.set(key, entry);
      else index.set(key, null); // 중복이면 잘못된 항목을 임의 선택하지 않습니다.
    });
  });
  return index;
}
function indexedEnrichedWorkspaceEntry(index, item = {}) {
  const identity = universityIdentityKey(item.university, item.region || "");
  const department = compactText(item.department);
  return department ? (index?.get(`${identity}|${department}`) || null) : null;
}
function trackIdentity(value) {
  return compactText(normalizeText(value).replace(/^(?:학생부)?(?:교과|종합)\s*[·:：]\s*/, ""));
}
// 예전 관심 항목은 전형 유형 자리에 전형명을 저장했다. 같은 캠퍼스·모집단위에서
// 전형 하나가 확정될 때만 유형과 이름을 보완하고 이름이 겹치면 판정을 보류한다.
function resolveSupportRoute(item, entry) {
  const { type, track } = favoriteAdmissionSelection(item);
  if (!entry || !track || track === type || track === "전형 미지정") return item;
  const matches = [["교과", 7], ["종합", 8]].flatMap(([kind, column]) =>
    type && type !== kind ? [] : (entry.row[column] || [])
      .filter(value => value?.[0] && favoriteTrackKey(value[0]) === favoriteTrackKey(track))
      .map(value => ({ admissionType: kind, track: value[0] })));
  return matches.length === 1 ? { ...item, ...matches[0] } : item;
}
export function buildSupportRouteResolver(data) {
  const index = buildEnrichedWorkspaceIndex(coalesceNaviRecords(data?.records || []).map(row => ({ row })));
  return item => resolveSupportRoute(item, indexedEnrichedWorkspaceEntry(index, item));
}
export function supportOptionsForFavorite(data, favorite = {}) {
  const entry = findEnrichedWorkspaceEntry(coalesceNaviRecords(data?.records || []).map(row=>({row})), favorite);
  if (!entry) return [];
  const row=entry.row;
  return [["교과",7],["종합",8]].flatMap(([admissionType,index])=>(row[index]||[]).filter(value=>value?.[0]).map(value=>({university:row[3],region:row[1],department:row[5],field:row[6],admissionType,track:value[0],source:"즐겨찾기 전형 선택"})));
}

// Shared counseling lookup: index once for all favorites, reuse NAVI's exact rules.
export function buildCounselingFactIndex(data, recommendedData) {
  return { workspace:buildEnrichedWorkspaceIndex(coalesceNaviRecords(data?.records || []).map(row=>({row}))), recommendations:buildRecommendationEstimateIndexes(recommendedData) };
}
export function counselingFactsForFavorite({favorite,data={},student={},recommendedData,indexes}) {
  if(!favorite.department || /^(전체|대학 전체)$/.test(favorite.department))return {needsDepartment:true,minimums:[],progress:null};
  const entry=indexedEnrichedWorkspaceEntry(indexes.workspace,favorite);
  const target={...favorite,field:favorite.field || entry?.row?.[6] || ''};
  const recommendation=recommendationForUnit(recommendedData,target.university,target.region,target.department,indexes.recommendations,target.field)
    || estimateRecommendationForUnit(indexes.recommendations,target.university,target.region,target.department,target.field);
  const {type,track:specificTrack}=favoriteAdmissionSelection(favorite);
  let candidates=catalogRowsForTarget(student.minimumCatalogRows||[],target,student.admissionYear,universityIdentityKey).map(row=>({admissionType:row.admissionType,track:row.track,trackAliases:row.trackAliases}));
  if(entry)candidates.push(...[['교과',7],['종합',8]].flatMap(([admissionType,i])=>(entry.row[i]||[]).map(item=>({admissionType,track:item[0]}))));
  candidates.push(...(student.minimumRows||[]).filter(row=>universityIdentityKey(row.university,row.region)===universityIdentityKey(target.university,target.region)&&minimumScopeRank(row.department,target.department,target.field)>=0).map(row=>({admissionType:comparisonType(row.admissionType||row.track),track:row.track})));
  candidates.push(...(data.minimums||[]).filter(row=>universityIdentityKey(row[1],row[0])===universityIdentityKey(target.university,target.region)&&minimumScopeRank(row[5],target.department,target.field)>=0).map(row=>({admissionType:comparisonType(row[2]),track:row[3]})));
  if(specificTrack){
    const matches=candidates.filter(row=>(!type||comparisonType(row.admissionType)===type)&&[row.track,...String(row.trackAliases||'').split('|')].some(name=>favoriteTrackKey(name)===favoriteTrackKey(specificTrack)));
    const renamed=matches.filter(row=>favoriteTrackKey(row.track)!==favoriteTrackKey(specificTrack));
    candidates=renamed.length?renamed:matches.length?matches:[{admissionType:type,track:specificTrack}];
  }
  // Old stored minimum rows can put a track name in the admission-type column.
  // The catalog/NAVI candidate already carries its actual type.
  const knownTypes=new Set(['교과','종합','논술','실기']);
  const seen=new Set();
  const minimums=candidates.filter(row=>{
    const admissionType=comparisonType(row.admissionType);
    const key=`${admissionType}|${favoriteTrackKey(row.track)}`;
    if(!row.track || !knownTypes.has(admissionType) || (type&&admissionType!==type) || seen.has(key))return false;
    seen.add(key);return true;
  }).map(row=>({...row,admissionType:comparisonType(row.admissionType),evaluation:resolveMinimumLink({target:{...target,...row},data,student,identity:universityIdentityKey,evaluateMinimum:r=>evaluateNaviMinimumSafe(r,student),ambiguousType:true}).evaluation}));
  // 이름만 다른 같은 전형(NAVI·최저 자료집·학교 자료) 하나로
  return {minimums:mergeDuplicateTracks(minimums),progress:recommendationProgress(recommendation,student.subjects||[])};
}

function supportPlanItemKey(item = {}) {
  return `${universityIdentityKey(item.university, item.region || "")}|${compactText(item.department)}|${compactText(item.admissionType)}|${compactText(item.track)}`;
}
function compareItemKey(item = {}) {
  return `${universityIdentityKey(item.university, item.region || "")}|${compactText(item.department)}`;
}
function matchingMinimumStatus(minimums = [], evaluations = [], admissionType = "", track = "") {
  const key = trackIdentity(track);
  if (!key) return "unlinked";
  const matches = minimums.map((row, index) => ({ row, evaluation: evaluations[index] }))
    .filter(({ row }) => minimumAppliesToAdmission(row, admissionType) && (trackIdentity(row?.[3]) === key || (row.catalogRule?.trackAliases || '').split('|').some(name=>trackIdentity(name)===key)));
  if (!matches.length) return "unlinked";
  const statuses = matches.map(({ evaluation }) => evaluation?.status || "manual");
  if (statuses.includes("unsatisfied")) return "unsatisfied";
  if (statuses.some(status => !["satisfied", "no-minimum", "unavailable"].includes(status))) return "manual";
  if (statuses.includes("unavailable")) return "unavailable";
  return statuses.every(status => status === "no-minimum") ? "no-minimum" : "satisfied";
}

export async function parseSusiNaviWorkbook(file, onProgress = () => {}) {
  onProgress("엑셀 파일을 읽는 중입니다.");
  const XLSX = await import("xlsx");
  const workbook = XLSX.read(await file.arrayBuffer(), { type: "array", cellDates: false, dense: true });
  const dataSheet = workbook.Sheets.data;
  const conversionSheet = workbook.Sheets["기타"];
  const minimumSheet = workbook.Sheets["수능최저"];
  const caseSheet = workbook.Sheets["지원데이터"];
  const changeSheet = workbook.Sheets["2028대입"];
  const courseRuleSheet = workbook.Sheets["교과반영"];
  const scheduleSheet = workbook.Sheets["전형일정"];
  if (!dataSheet) throw new Error("필수 시트 'data'를 찾지 못했습니다.");
  if (!conversionSheet) throw new Error("필수 시트 '기타'를 찾지 못했습니다.");

  onProgress("2027 대학·모집단위 자료를 정리하는 중입니다.");
  const dataRows = XLSX.utils.sheet_to_json(dataSheet, { header: 1, defval: "", raw: true, blankrows: false });
  const records = parseDataRows(dataRows);

  onProgress("5·9등급 통계 변환표를 정리하는 중입니다.");
  const conversionRows = XLSX.utils.sheet_to_json(conversionSheet, { header: 1, defval: "", raw: true, blankrows: false });
  const conversions = parseConversionRows(conversionRows);

  onProgress("2027 수능최저 자료를 정리하는 중입니다.");
  const minimumRows = minimumSheet
    ? XLSX.utils.sheet_to_json(minimumSheet, { header: 1, defval: "", raw: true, blankrows: false })
    : [];
  const minimums = parseMinimumRows(minimumRows, 2027);
  const historicalMinimums2026 = parseMinimumRows(minimumRows, 2026);

  onProgress("합격사례 분포와 추가 전형자료를 정리하는 중입니다.");
  const sheetRows = sheet => sheet ? XLSX.utils.sheet_to_json(sheet, { header: 1, defval: "", raw: true, blankrows: false }) : [];
  const caseStats = parseCaseStatRows(sheetRows(caseSheet));
  const changes2028 = parseChanges2028Rows(sheetRows(changeSheet));
  const courseRules = parseCourseRuleRows(sheetRows(courseRuleSheet));
  const schedules = parseScheduleRows(sheetRows(scheduleSheet));

  if (!records.length) throw new Error("대학·모집단위 자료를 읽지 못했습니다. 파일 버전을 확인해주세요.");
  if (!conversions.length) throw new Error("통계 변환표를 읽지 못했습니다. 파일 버전을 확인해주세요.");

  const payload = {
    schemaVersion: SCHEMA_VERSION,
    source: {
      fileName: file.name,
      fileSize: file.size,
      sourceDate: sourceDateFromName(file.name),
      parsedAt: new Date().toISOString(),
    },
    stats: {
      records: records.length,
      universities: unique(records.map(row => row[3])).length,
      regions: unique(records.map(row => row[1])).length,
      conversions: conversions.length,
      minimums: minimums.length,
      historicalMinimums2026: historicalMinimums2026.length,
      caseStats: caseStats.length,
      changes2028: changes2028.length,
      courseRules: courseRules.length,
      schedules: schedules.length,
    },
    records,
    conversions,
    minimums,
    historicalMinimums2026,
    caseStats,
    changes2028,
    courseRules,
    schedules,
  };
  onProgress("자료 정리가 완료되었습니다.");
  return payload;
}

const loadBetaData = loadSusiNaviBetaData;
const updateBetaCache = updateSusiNaviBetaCache;
function differenceLabel(student, cutoff) {
  const band = supportBandValue(student, cutoff);
  if (!band) return null;
  const diff = band.diff;
  return { value: diff, text: gradeGapLabel(diff), favorable: diff <= 0 };
}

// Colors now come from admissionMetrics.js (SUPPORT_BAND_META) so this list, the 전형 비교표,
// and the 지원 구성 카드 all show the exact same 상향/소신/적정/안정/하향 palette.
const SUPPORT_META = SUPPORT_BAND_META;
// 1번 요청: 전형 구성 요약 배지 색상. trackAccentKey()가 반환하는 academic/general/essay/talent/other
// 각각에 색을 지정해, 표(AdmissionComparison)·카드(SupportDecisionCard)와 톤을 맞춥니다.
const ADMISSION_TYPE_CHIP_META = {
  academic: { color: "#1f5f9e", background: "#eaf3fc", borderColor: "#b9d7f0" },
  general: { color: "#6a3fa0", background: "#f3edfb", borderColor: "#d7c3ee" },
  essay: { color: "#a3631b", background: "#fdf1e2", borderColor: "#eecfa0" },
  talent: { color: "#1c7a63", background: "#e8f7f1", borderColor: "#b7e2d1" },
  other: { color: "#5c6577", background: "#f0f2f6", borderColor: "#d4d9e2" },
};
// 표에서는 화면에 보이는 대표 전형의 컷으로, 다른 보기에서는 기존처럼 가장 낮은 컷으로 견준다.
const CUT_SORT_PATTERN = /^cut(50|70)(Down)?$/;
function sortNaviByCut(rows, id, shownCut) {
  const match = id.match(CUT_SORT_PATTERN);
  if (!match) return rows;
  const [, basis, down] = match;
  const at = new Map(rows.map(entry => [entry, shownCut ? shownCut(entry, basis) : cutForRow(entry, basis)]));
  const missing = value => value == null || !Number.isFinite(value);
  return rows.sort((a, b) => {
    const x = at.get(a), y = at.get(b);
    return missing(x) - missing(y) || (missing(x) ? 0 : down ? y - x : x - y) || a.row[3].localeCompare(b.row[3], "ko");
  });
}
const RESULT_SORT_LABELS = {
  default: "기본 정렬",
  cut50: "50%컷 낮은순",
  cut50Down: "50%컷 높은순",
  cut70: "70%컷 낮은순",
  cut70Down: "70%컷 높은순",
  supportUp: "상향 → 하향",
  supportDown: "하향 → 상향",
};

function supportBand(student, cutoff) {
  const result = supportBandValue(student, cutoff);
  return result ? { ...result, ...SUPPORT_META[result.label] } : null;
}

function favoriteMatches(item, row) {
  if (!item || !row) return false;
  const itemRegion = item.region || (item.campus && item.campus !== "단일" ? item.campus : "");
  const sameUniversity = sameUniversityCampus(item.university, itemRegion, row[3], row[1]);
  const department = normalizeText(item.department);
  return sameUniversity && (!department || unitSimilar(department, row[5]));
}
function matchesUnit(minimumUnit, recordUnit) {
  const a = compactText(minimumUnit);
  const b = compactText(recordUnit);
  if (!a || !b) return false;
  if (/전체|전모집|전계열/.test(a)) return true;
  return a === b || a.includes(b) || b.includes(a);
}
function naviMinimumAdmissionRow(row) {
  if (!row) return null;
  return {
    university: row[1] || "",
    track: row[3] || row[2] || "",
    department: row[5] || "",
    requiredSubjects: row[6] || "",
    requiredSubjectCount: row[7] ?? null,
    requiredSum: row[8] || "",
    note: [row[10], row[11], row[9] != null ? `평균등급 ${row[9]}` : ""].filter(Boolean).join(" · "),
  };
}
// 1순위(최저 자료 통합): 검색 결과 카드가 NAVI 최저 자료만 보고, 학교 자체 "대입 전형" 진단
// 자료(학생별 minimumRows)는 전형별 비교표(admissionComparison.js)에서만 반영되던 문제를
// 고칩니다. 같은 minimumScopeRank 기준(학생 지원연도 → 대학·캠퍼스 → 전형 → 모집단위)으로
// 학교 자료를 먼저 찾고, 있으면 그걸로 판정합니다(학교 자료가 NAVI보다 우선). evaluateNaviMinimumSafe는
// 이미 배열(NAVI 행)과 객체(학교 자료 행)를 모두 처리하므로 판정 함수 자체는 바꾸지 않습니다.
function findStoredMinimumForUnit(student, { university, region, department, field, admissionType, track }) {
  const rows = student?.minimumRows;
  if (!rows?.length) return null;
  const trackKey = trackIdentity(track);
  const candidates = rows.filter(value => {
    if (!sameUniversityCampus(value.university, value.region, university, region)) return false;
    const type = comparisonType(value.admissionType || value.track);
    if (["교과", "종합"].includes(type) && admissionType && type !== comparisonType(admissionType)) return false;
    if (trackKey && value.track && trackIdentity(value.track) !== trackKey) return false;
    return minimumScopeRank(value.department, department, field) >= 0;
  });
  if (!candidates.length) return null;
  const rank = value => minimumScopeRank(value.department, department, field);
  const bestRank = Math.max(...candidates.map(rank));
  const best = candidates.filter(value => rank(value) === bestRank);
  return best.length === 1 ? best[0] : null;
}
function evaluateNaviMinimum(row, selectedStudent, unit) {
  if(unit)return resolveMinimumLink({target:unit,student:selectedStudent,data:{minimums:row&&!row.catalogRule?[row]:[]},identity:universityIdentityKey,evaluateMinimum:value=>evaluateNaviMinimumSafe(value,selectedStudent)}).evaluation;
  return evaluateNaviMinimumSafe(row, selectedStudent);
}
function minimumAppliesToAdmission(row, admissionType = "") {
  if(row?.catalogRule)return !admissionType || row.catalogRule.admissionType===admissionType;
  const type = compactText(admissionType);
  if (!type || !row) return true;
  const rowType = compactText(`${row[2] || ""} ${row[3] || ""}`);
  if (!rowType) return true;
  if (type.includes("교과")) return /교과|지역균형|추천|학교장/.test(rowType);
  if (type.includes("종합")) return /종합|학종|서류/.test(rowType);
  return true;
}

function minimumEvaluationSummary(evaluations = []) {
  const valid = evaluations.filter(Boolean);
  return {
    total: valid.length,
    unsatisfied: valid.filter(item => item.status === "unsatisfied").length,
    satisfied: valid.filter(item => item.status === "satisfied").length,
    unavailable: valid.filter(item => item.status === "unavailable").length,
    manual: valid.filter(item => item.status === "manual").length,
    noMinimum: valid.filter(item => item.status === "no-minimum").length,
  };
}
// 자료가 연결되지 않은 경우와 요강에 미적용이 명시된 경우를 구분한다.
function minimumSummaryLabel(summary) {
  if (!summary.total) return "최저 자료 미연결";
  if (summary.noMinimum === summary.total) return "최저 없음";
  return "";
}
function naviMinimumStatusMeta(status) {
  if (status === "unsatisfied") return { label: "최저 미충족", style: ui.minimumStatusDanger };
  if (status === "satisfied") return { label: "최저 충족", style: ui.minimumStatusSuccess };
  if (status === "unavailable") return { label: "성적 미입력", style: ui.minimumStatusNeutral };
  if (status === "manual") return { label: "조건 확인", style: ui.minimumStatusWarning };
  if (status === "no-minimum") return { label: "최저 없음", style: ui.minimumStatusNeutral };
  if (status === "unlinked") return { label: "최저 자료 미연결", style: ui.minimumStatusWarning };
  return null;
}

function caseCutForGroup(stat, group) {
  const index = { 전교과: 8, 국수영사과: 9, 국수영사: 10, 국수영과: 11 }[group] ?? 8;
  return stat?.[index] || null;
}
function bestCaseStat(stats, university, region, track, admissionType, group) {
  const identity = universityIdentityKey(university, region);
  const candidates = (stats || []).filter(stat => {
    const sameUniversity = universityIdentityKey(stat[5] || stat[1], stat[0]) === identity
      || universityBaseKey(stat[5] || stat[1]) === universityBaseKey(university);
    const sameType = !admissionType || compactText(stat[2]).includes(compactText(admissionType));
    return sameUniversity && sameType && unitSimilar(stat[6] || stat[3], track);
  });
  return candidates.sort((a, b) => Number(caseCutForGroup(b, group)?.[0] || 0) - Number(caseCutForGroup(a, group)?.[0] || 0))[0] || null;
}
function relatedUniversityRows(rows, university, region, universityIndex = 1, regionIndex = 0) {
  const identity = universityIdentityKey(university, region);
  const base = universityBaseKey(university);
  return (rows || []).filter(item => universityIdentityKey(item[universityIndex], item[regionIndex]) === identity || universityBaseKey(item[universityIndex]) === base);
}

function schoolCaseAccepted(row) {
  const text = normalizeText([row?.finalResult, row?.finalResultDetail].filter(Boolean).join(" "));
  return /합격/.test(text) && !/불합격|탈락/.test(text);
}
function schoolCaseAdmissionLabel(row) {
  return normalizeText(row?.detailType || row?.admissionType || "세부전형 미입력");
}
// 수시 지원 구성 '출처·사례 근거'용: 광덕고 대입결과를 NAVI 전형과 단계적으로 맞춥니다.
// 예전에는 모집단위명·세부전형명이 글자 그대로 같을 때만 연결돼 대부분 '연결 없음'이었습니다.
// A 같은 모집단위·같은 전형 → B 같은 모집단위·같은 유형 → C 같은 대학·같은 전형 → D 같은 대학·같은 유형 순으로
// 가장 가까운 단계 하나만 쓰고, 어느 단계로 맞췄는지 화면에 그대로 보여줍니다.
function caseTypeKey(value) {
  const typeText = compactText(value);
  if (/교과/.test(typeText)) return "교과";
  if (/종합|학종|서류/.test(typeText)) return "종합";
  if (/논술/.test(typeText)) return "논술";
  if (/실기|특기/.test(typeText)) return "실기";
  return typeText;
}
export function schoolCaseMatch(caseRows, item = {}, previousDepartment = "") {
  const identity = universityIdentityKey(item.university, item.region || "");
  const universityRows = (caseRows || []).filter(row => { const name = row?.university || row?.universityNormalized; return name && universityIdentityKey(name, row?.region) === identity; });
  if (!universityRows.length) return { tier: null, label: "광덕고 지원 사례 없음", total: 0, accepted: 0 };
  const units = [item.department, previousDepartment].filter(Boolean);
  const sameUnit = row => units.some(unit => compactText(row?.department) === compactText(unit) || unitSimilar(row?.department, unit));
  const wantTrack = trackIdentity(item.track || "");
  const wantType = caseTypeKey(item.admissionType || item.track || "");
  const sameTrack = row => Boolean(wantTrack) && trackIdentity(row?.detailType || row?.admissionType) === wantTrack;
  const sameType = row => Boolean(wantType) && caseTypeKey(`${row?.admissionType || ""} ${row?.detailType || ""}`) === wantType;
  const tiers = [
    ["A", "같은 모집단위 · 같은 전형", row => sameUnit(row) && sameTrack(row)],
    ["B", "같은 모집단위 · 같은 유형(세부전형 다름)", row => sameUnit(row) && sameType(row)],
    ["C", "같은 대학 · 같은 전형(다른 모집단위)", sameTrack],
    ["D", "같은 대학 · 같은 유형", sameType],
  ];
  for (const [tier, label, test] of tiers) {
    const rows = universityRows.filter(test);
    if (!rows.length) continue;
    const accepted = rows.filter(schoolCaseAccepted);
    const grades = accepted.map(row => Number(row?.overallGrade)).filter(value => Number.isFinite(value) && value > 0);
    const years = [...new Set(rows.map(row => String(row?.admissionYear || "")).filter(year => /^20\d{2}$/.test(year)))].sort();
    return {
      tier, label, total: rows.length, accepted: accepted.length, years: years.join("·"),
      acceptedGrade: grades.length ? { n: grades.length, avg: grades.reduce((sum, value) => sum + value, 0) / grades.length, min: Math.min(...grades), max: Math.max(...grades) } : null,
      units: [...new Set(rows.map(row => row?.department).filter(Boolean))].slice(0, 3),
    };
  }
  return { tier: null, label: "같은 대학 지원은 있으나 같은 유형 사례 없음", total: 0, accepted: 0, universityTotal: universityRows.length };
}

function schoolCaseTrend(caseRows, university, region = "", department = "", admissionType = "", strict = false) {
  const identity = universityIdentityKey(university, region);
  const base = universityBaseKey(university);
  const universityRows = (caseRows || []).filter(row => {
    const rowUniversity = row?.university || row?.universityNormalized;
    if (!rowUniversity) return false;
    return universityIdentityKey(rowUniversity, row?.region) === identity;
  });
  const departmentRows = department
    ? universityRows.filter(row => strict ? compactText(row?.department) === compactText(department) : unitSimilar(row?.department, department))
    : [];
  let scopedRows = strict && department ? departmentRows : departmentRows.length ? departmentRows : universityRows;
  if (admissionType) {
    const typeKey = compactText(admissionType);
    const typeRows = scopedRows.filter(row => {
      if (strict) return trackIdentity(row?.detailType || row?.admissionType) === trackIdentity(admissionType);
      const rowType = compactText(`${row?.admissionType || ""} ${row?.detailType || ""}`);
      if (/교과/.test(typeKey)) return /교과/.test(rowType);
      if (/종합/.test(typeKey)) return /종합|학종|서류/.test(rowType);
      return rowType.includes(typeKey) || typeKey.includes(rowType);
    });
    if (strict || typeRows.length) scopedRows = typeRows;
  }
  const total = scopedRows.length;
  const accepted = scopedRows.filter(schoolCaseAccepted).length;
  const typeMap = new Map();
  scopedRows.forEach(row => {
    const label = schoolCaseAdmissionLabel(row);
    if (!typeMap.has(label)) typeMap.set(label, { label, total: 0, accepted: 0 });
    const stat = typeMap.get(label);
    stat.total += 1;
    if (schoolCaseAccepted(row)) stat.accepted += 1;
  });
  const detailTypes = Array.from(typeMap.values())
    .map(item => ({ ...item, rate: item.total ? Math.round(item.accepted / item.total * 1000) / 10 : null }))
    .sort((a, b) => b.total - a.total || b.accepted - a.accepted || a.label.localeCompare(b.label, "ko"));
  return {
    total,
    accepted,
    rejected: scopedRows.filter(row => /불합격|탈락/.test(normalizeText(row?.finalResult))).length,
    rate: total ? Math.round(accepted / total * 1000) / 10 : null,
    detailTypes,
    scope: departmentRows.length ? "모집단위 기준" : (universityRows.length ? "대학 전체 기준" : "연결 자료 없음"),
    departmentMatched: departmentRows.length > 0,
  };
}

function supportConnectionEntries(enrichedRows, cutoffBasis, conversionGroup) {
  const entries = [];
  (enrichedRows || []).forEach(({ row, caseStats = [], minimums = [], minimumEvaluations = [] }) => {
    const [regionGroup, region, detailRegion, university, , department, field, teaching = [], holistic = []] = row || [];
    const append = (items, admissionType) => items.forEach(item => {
      const stat = bestCaseStat(caseStats, university, region, item?.[0], admissionType, conversionGroup);
      const cuts = caseCutForGroup(stat, conversionGroup);
      const officialCut = validGrade(cutoffValue(item, cutoffBasis));
      const linkedCut = validGrade(cuts?.[cutoffBasis === "70" ? 3 : 2]);
      const referenceCut = officialCut ?? linkedCut;
      if (referenceCut == null) return;
      const official = officialCut != null;
      const displayDepartment = official ? department : `${field || "공통"} 계열 통합`;
      const scopeKey = official ? compactText(department) : `integrated-${compactText(field)}`;
      entries.push({
        key: `${universityIdentityKey(university, region)}|${scopeKey}|${compactText(admissionType)}|${compactText(item?.[0])}`,
        university,
        region,
        location: [regionGroup, region, detailRegion].filter(Boolean).join(" · "),
        department: displayDepartment,
        originalDepartment: department,
        field: field || "공통",
        admissionType,
        track: item?.[0] || admissionType,
        referenceCut,
        officialCut,
        linkedCut,
        referenceSource: official ? "대학 공개 모집단위 컷" : "NAVI 통합 사례 · 대학·전형·계열 통합컷",
        integratedScope: !official,
        caseCount: Number(cuts?.[0] || 0),
        minimumSummary: minimumEvaluationSummary(minimumEvaluations.filter((_, evaluationIndex) => minimumAppliesToAdmission(minimums[evaluationIndex], admissionType))),
      });
    });
    append(teaching, "교과");
    append(holistic, "종합");
  });
  return Array.from(new Map(entries.map(entry => [entry.key, entry])).values());
}

function connectionSupportBand(item) {
  const diff = Number(item?.difference);
  if (!Number.isFinite(diff)) return "유사";
  if (diff > .5) return "상향";
  if (diff > .2) return "소신";
  if (diff < -.5) return "하향";
  if (diff < -.2) return "안정";
  return "적정";
}

function representativeConnectionResults(sorted, limit = 12, mode = "grade") {
  if (!sorted.length) return [];
  const source = [...sorted];
  const selected = [];
  const selectedKeys = new Set();
  const universityCounts = new Map();
  const fieldCounts = new Map();
  const typeCounts = new Map();
  const universityKeyOf = item => universityIdentityKey(item.university, item.region);
  const similarityScore = item => {
    const base = mode === "university"
      ? Number(item.linkScore ?? item.linkDifference ?? 99)
      : Math.abs(Number(item.difference ?? 99));
    const officialPenalty = item.officialCut == null ? .035 : 0;
    const evidenceBonus = Math.min(Math.log10(Number(item.caseCount || 0) + 1) * .014, .045);
    const fieldPenalty = (fieldCounts.get(item.field || "공통") || 0) * .035;
    const typePenalty = (typeCounts.get(item.admissionType || "기타") || 0) * .025;
    return base + officialPenalty + fieldPenalty + typePenalty - evidenceBonus;
  };
  const chooseBest = (pool, maxPerUniversity) => {
    const candidates = pool.filter(item => !selectedKeys.has(item.key) && (universityCounts.get(universityKeyOf(item)) || 0) < maxPerUniversity);
    return candidates.sort((a, b) => similarityScore(a) - similarityScore(b)
      || Number(b.caseCount || 0) - Number(a.caseCount || 0)
      || a.university.localeCompare(b.university, "ko"))[0] || null;
  };
  const add = item => {
    if (!item || selectedKeys.has(item.key) || selected.length >= limit) return false;
    const universityKey = universityKeyOf(item);
    selected.push(item);
    selectedKeys.add(item.key);
    universityCounts.set(universityKey, (universityCounts.get(universityKey) || 0) + 1);
    fieldCounts.set(item.field || "공통", (fieldCounts.get(item.field || "공통") || 0) + 1);
    typeCounts.set(item.admissionType || "기타", (typeCounts.get(item.admissionType || "기타") || 0) + 1);
    return true;
  };

  if (mode === "grade") {
    const bandOrder = ["적정", "소신", "안정", "상향", "하향"];
    const buckets = new Map(bandOrder.map(label => [label, source.filter(item => connectionSupportBand(item) === label)]));
    for (const maxPerUniversity of [1, 2, Number.POSITIVE_INFINITY]) {
      let progressed = true;
      while (selected.length < limit && progressed) {
        progressed = false;
        for (const label of bandOrder) {
          const candidate = chooseBest(buckets.get(label) || [], maxPerUniversity);
          if (add(candidate)) progressed = true;
          if (selected.length >= limit) break;
        }
      }
      if (selected.length >= limit) break;
    }
  } else {
    for (const maxPerUniversity of [1, 2, Number.POSITIVE_INFINITY]) {
      while (selected.length < limit) {
        const candidate = chooseBest(source, maxPerUniversity);
        if (!add(candidate)) break;
      }
      if (selected.length >= limit) break;
    }
  }

  if (selected.length < limit) source.forEach(item => add(item));
  return selected.slice(0, limit);
}

function connectionResultSet(matches, range, mode = "grade") {
  const sorted = [...matches].sort((a, b) => {
    const aDiff = mode === "university" ? Number(a.linkScore ?? a.linkDifference ?? 99) : Math.abs(Number(a.difference ?? 99));
    const bDiff = mode === "university" ? Number(b.linkScore ?? b.linkDifference ?? 99) : Math.abs(Number(b.difference ?? 99));
    return aDiff - bDiff || Number(b.officialCut != null) - Number(a.officialCut != null) || b.caseCount - a.caseCount || a.university.localeCompare(b.university, "ko");
  });
  const exact = sorted.filter(item => Math.abs(Number(item.difference ?? item.linkDifference ?? 99)) < .005).length;
  const distinctCuts = new Set(sorted.map(item => Number(item.referenceCut).toFixed(2))).size;
  const distinctDifferences = new Set(sorted.map(item => Math.abs(Number(item.difference ?? item.linkDifference ?? 99)).toFixed(2))).size;
  const official = sorted.filter(item => item.officialCut != null).length;
  return {
    items: representativeConnectionResults(sorted, CONNECTION_PAGE_SIZE, mode),
    allItems: sorted,
    total: sorted.length,
    exact,
    distinctCuts,
    distinctDifferences,
    official,
    integrated: sorted.length - official,
    range: Number(range) || 0,
    mode,
  };
}

function linkedSupportResults(entries, convertedGrade, range) {
  const grade = validGrade(convertedGrade);
  const width = Number(range);
  if (!Number.isFinite(grade) || !Number.isFinite(width)) return connectionResultSet([], width, "grade");
  const matches = entries
    .map(entry => ({ ...entry, difference: Math.round((grade - entry.referenceCut) * 100) / 100 }))
    .filter(entry => Math.abs(entry.difference) <= width + .0001);
  return connectionResultSet(matches, width, "grade");
}

function linkedUniversityResults(entries, selectedUniversity, range) {
  const width = Number(range);
  if (!selectedUniversity || !Number.isFinite(width)) return connectionResultSet([], width, "university");
  const targets = entries.filter(entry => universityBaseKey(entry.university) === universityBaseKey(selectedUniversity));
  if (!targets.length) return connectionResultSet([], width, "university");
  const matches = entries
    .filter(entry => universityBaseKey(entry.university) !== universityBaseKey(selectedUniversity))
    .map(entry => {
      const best = targets
        .map(target => ({
          target,
          difference: Math.abs(entry.referenceCut - target.referenceCut),
          fieldPenalty: entry.field === target.field ? 0 : .18,
          typePenalty: entry.admissionType === target.admissionType ? 0 : .12,
        }))
        .sort((a, b) => (a.difference + a.fieldPenalty + a.typePenalty) - (b.difference + b.fieldPenalty + b.typePenalty))[0];
      return {
        ...entry,
        linkedTarget: best?.target,
        linkDifference: Math.round((best?.difference ?? 99) * 100) / 100,
        linkScore: (best?.difference ?? 99) + (best?.fieldPenalty ?? 0) + (best?.typePenalty ?? 0),
      };
    })
    .filter(entry => entry.linkDifference <= width + .0001);
  return connectionResultSet(matches, width, "university");
}

function connectionFavoriteItem(item) {
  return {
    source: "susiNaviBeta",
    university: item.university,
    universityKey: universityIdentityKey(item.university, item.region),
    campus: universityCampus(item.university, item.region),
    department: item.integratedScope ? "" : (item.originalDepartment || item.department),
    admissionType: item.track || item.admissionType || "",
    sourceLabel: "수시NAVI Beta",
    region: item.region,
    field: item.field,
    note: item.integratedScope ? "지원 연결 탐색 통합 기준" : "지원 연결 탐색 모집단위",
  };
}

function naviFavoriteMatches(favorite, target) {
  if (!favorite || !target || favorite.caseId || favorite.favoriteKind === "개별사례") return false;
  const favoriteRegion = favorite.region || (favorite.campus && favorite.campus !== "단일" ? favorite.campus : "");
  if (!sameUniversityCampus(favorite.university, favoriteRegion, target.university, target.region)
      || compactText(favorite.department) !== compactText(target.department)) return false;
  if (!target.admissionType) return true;
  const { type, track } = favoriteAdmissionSelection(favorite);
  return favoriteTrackKey(track || type) === favoriteTrackKey(target.admissionType);
}
function favoriteMatchesConnection(favorite, entry) {
  return naviFavoriteMatches(favorite, connectionFavoriteItem(entry));
}
function naviFavoriteTarget(favorites, target) {
  const matches = favorites.filter(item => naviFavoriteMatches(item, target));
  if (!matches.length) return target;
  if (matches.length === 1) return matches[0];
  // 학과 자체의 별을 우선 해제하되 여러 전형 중 하나를 임의로 지우지 않는다.
  return matches.find(item => !item.admissionType && !item.track && !item.detailType) || null;
}

function EmptyData({ isAdmin, onOpenData, onPlan, planCount }) {
  if (isNewUi()) return <StartPanel icon={Database} tone="violet" headline="수시NAVI 자료가 아직 없어요" text={onOpenData ? "" : "관리자가 교사용 파일을 반영하면 열려요."}
    steps={["경기도교육청 교사용 파일 올리기", "대학·모집단위 검색", "수시 지원 구성에 6장까지 담기"]}>
    {onOpenData && <button type="button" className="go" onClick={() => onOpenData("susiNaviBeta")}><Upload size={16} /> 자료 올리기</button>}
    <button type="button" onClick={onPlan}>수시 지원 구성 {planCount}/6</button>
  </StartPanel>;
  return (
    <div style={ui.empty}>
      <Database size={34} color="#8a91a2" />
      <strong>아직 반영된 수시NAVI 자료가 없습니다.</strong>
      <span>{isAdmin ? "아래 관리자 자료 관리에서 경기도교육청 수시NAVI 교사용 파일을 업로드해주세요." : "관리자가 수시NAVI 교사용 파일을 반영한 뒤 이용할 수 있습니다."}</span>
    </div>
  );
}

// null은 조회에 성공한 빈 반영본이다. 조회 전이나 실패한 경우만 공용 자료 교체를 막는다.
function schoolLoadIssue(data, failed) {
  if (failed) return "학교 반영본을 다시 조회한 뒤 반영하세요.";
  return data === undefined ? "학교 반영본을 조회하고 있습니다." : "";
}

export function SusiNaviBetaAdmin({ showToast }) {
  const [schoolData, setSchoolData] = useState(undefined);
  const [schoolLoadError, setSchoolLoadError] = useState(false);
  const [schoolAttempt, setSchoolAttempt] = useState(0);
  const applyBlock = schoolLoadIssue(schoolData, schoolLoadError);
  const [draft, setDraft] = useState(null);
  const [file, setFile] = useState(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const inputRef = useRef(null);
  const [recommendedData, setRecommendedData] = useState(null);
  const [recommendedDraft, setRecommendedDraft] = useState(null);
  const [recommendedFile, setRecommendedFile] = useState(null);
  const recommendedInputRef = useRef(null);

  useEffect(() => {
    let active = true;
    loadBetaData(schoolAttempt > 0)
      .then(value => { if (active) setSchoolData(value ?? null); })
      .catch(() => { if (active) setSchoolLoadError(true); });
    return () => { active = false; };
  }, [schoolAttempt]);
  const retrySchool = () => {
    setSchoolData(undefined);
    setSchoolLoadError(false);
    setSchoolAttempt(attempt => attempt + 1);
  };
  useEffect(() => {
    loadRecommendedSubjectData().then(setRecommendedData).catch(() => setRecommendedData(null));
  }, []);

  const parseFile = async () => {
    if (!file) return showToast?.("수시NAVI 엑셀 파일을 선택해주세요.", "warning");
    setBusy(true);
    try {
      const parsed = await parseSusiNaviWorkbook(file, setStatus);
      setDraft(parsed);
      showToast?.(`${parsed.stats.records.toLocaleString()}개 모집단위를 확인했습니다.`, "success");
    } catch (error) {
      console.error(error);
      showToast?.(error?.message || "파일을 분석하지 못했습니다.", "error");
    } finally {
      setBusy(false);
    }
  };
  const saveSchool = async () => {
    if (applyBlock) return showToast?.(applyBlock, "warning");
    if (!draft) return showToast?.("먼저 파일을 분석해주세요.", "warning");
    setBusy(true);
    setStatus("학교 공용 자료에 저장하는 중입니다.");
    try {
      const result = await writeStorage(STORAGE_KEY, { ...draft, source: { ...draft.source, savedAt: new Date().toISOString() } });
      if (!result?.ok) throw new Error(result?.error || "저장 실패");
      const saved = { ...draft, source: { ...draft.source, savedAt: new Date().toISOString() } };
      updateBetaCache(saved);
      setSchoolLoadError(false);
      setSchoolData(saved);
      showToast?.("수시NAVI Beta 자료를 학교 공용 자료에 반영했습니다.", "success");
    } catch (error) {
      showToast?.(`저장하지 못했습니다: ${error?.message || error}`, "error");
    } finally {
      setBusy(false);
    }
  };
  const clearSchool = async () => {
    if (!window.confirm("수시NAVI Beta 학교 공용 자료를 초기화할까요? 기존 광덕고 대입 결과에는 영향을 주지 않습니다.")) return;
    setBusy(true);
    try {
      const result = await writeStorage(STORAGE_KEY, null);
      if (!result?.ok) throw new Error(result?.error || "초기화 실패");
      updateBetaCache(null);
      setSchoolLoadError(false);
      setSchoolData(null);
      setDraft(null);
      showToast?.("수시NAVI Beta 자료를 초기화했습니다.", "success");
    } catch (error) {
      showToast?.(`초기화하지 못했습니다: ${error?.message || error}`, "error");
    } finally {
      setBusy(false);
    }
  };
  const parseRecommendedFile = async () => {
    if (!recommendedFile) return showToast?.("어디가 권장과목 XLSX 파일을 선택해주세요.", "warning");
    setBusy(true);
    try {
      const parsed = await parseRecommendedSubjectsWorkbook(recommendedFile, setStatus);
      setRecommendedDraft(parsed);
      showToast?.(`${parsed.stats.records.toLocaleString()}개 권장과목 연결 정보를 확인했습니다.`, "success");
    } catch (error) {
      console.error(error);
      showToast?.(error?.message || "권장과목 파일을 분석하지 못했습니다.", "error");
    } finally {
      setBusy(false);
    }
  };
  const saveRecommended = async () => {
    if (!recommendedDraft) return showToast?.("먼저 권장과목 파일을 분석해주세요.", "warning");
    setBusy(true);
    setStatus("대학별 권장과목 자료를 학교 공용 데이터에 저장하는 중입니다.");
    try {
      const saved = { ...recommendedDraft, source: { ...recommendedDraft.source, savedAt: new Date().toISOString() } };
      const result = await writeStorage(RECOMMENDED_SUBJECT_STORAGE_KEY, saved);
      if (!result?.ok) throw new Error(result?.error || "저장 실패");
      updateRecommendedSubjectCache(saved);
      setRecommendedData(saved);
      showToast?.("2028 대학별 권장과목 자료를 반영했습니다.", "success");
    } catch (error) {
      showToast?.(`권장과목 자료를 저장하지 못했습니다: ${error?.message || error}`, "error");
    } finally {
      setBusy(false);
    }
  };
  const clearRecommended = async () => {
    if (!window.confirm("2028 대학별 권장과목 학교 공용 자료를 초기화할까요?")) return;
    setBusy(true);
    try {
      const result = await writeStorage(RECOMMENDED_SUBJECT_STORAGE_KEY, null);
      if (!result?.ok) throw new Error(result?.error || "초기화 실패");
      updateRecommendedSubjectCache(null);
      setRecommendedData(null);
      setRecommendedDraft(null);
      showToast?.("권장과목 자료를 초기화했습니다.", "success");
    } catch (error) {
      showToast?.(`권장과목 자료를 초기화하지 못했습니다: ${error?.message || error}`, "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section style={ui.adminWrap}>
      <style>{betaCss}</style>
      <div style={ui.adminHead}>
        <div style={ui.adminHeadingText}><div><span style={ui.betaBadge}>Beta</span><h2 style={ui.adminTitle}>수시NAVI 자료 관리</h2></div><p style={ui.muted}>교육청 원본에서 Beta 검색에 필요한 항목만 추출하여, 기존 광덕고 대입 결과와 분리해 관리합니다.</p></div>
        {schoolData && <button type="button" style={ui.dangerGhost} onClick={clearSchool} disabled={busy}><X size={14} /> 공용 자료 초기화</button>}
      </div>
      <div className="susi-beta-compare-grid" style={ui.compareGrid}>
        <DataSummary title="학교 반영본" tone="school" data={schoolData} failed={schoolLoadError} onRetry={retrySchool} />
        <DataSummary title="새 파일" tone="draft" data={draft} file={file} />
      </div>
      <div className="susi-beta-upload-panel" style={ui.uploadPanel}>
        <input ref={inputRef} type="file" accept=".xlsx,.xlsm" style={{ display: "none" }} onChange={event => { setFile(event.target.files?.[0] || null); setDraft(null); }} />
        <button type="button" style={ui.secondaryBtn} onClick={() => inputRef.current?.click()} disabled={busy}><FileSpreadsheet size={15} /> 파일 선택</button>
        <div style={ui.fileName}>{file ? <><b>{file.name}</b><span>{humanBytes(file.size)}</span></> : <span>경기도교육청 수시NAVI 교사용 XLSX 파일을 선택하세요.</span>}</div>
        <button type="button" style={ui.secondaryBtn} onClick={parseFile} disabled={!file || busy}>{busy ? <Loader2 size={15} className="spin" /> : <RefreshCw size={15} />} 파일 분석</button>
        <button type="button" style={ui.primaryBtn} onClick={saveSchool} disabled={!draft || busy || !!applyBlock} title={applyBlock || undefined}><Upload size={15} /> 학교 자료에 반영</button>
      </div>
      {status && <div style={ui.statusLine}>{busy && <Loader2 size={13} className="spin" />}{status}</div>}
      <div style={ui.notice}><AlertTriangle size={15} /><span>원본 엑셀 전체를 저장하지 않고, Beta 검색에 필요한 대학·모집단위·입시결과·수능최저·통계 변환·합격사례 분포·2028 변화·교과반영·일정 자료만 추출해 저장합니다.</span></div>

      <NaviCutAuditPanel data={draft || schoolData} label={draft ? "업로드 미리보기" : "학교 반영본"} />

      <div style={ui.recommendAdminPanel}>
        <div style={ui.recommendAdminHead}>
          <div><span style={ui.recommendSourceBadge}>공식 자료</span><b>2028 대학별 권장과목 · 반영과목</b><p>대입정보포털 어디가의 「2028학년도 권역별 대학별 권장과목(반영과목)」 XLSX를 업로드합니다. 학생에게는 ‘필수 요건’이 아니라 대학 발표 기반 참고자료로 표시합니다.</p><a href={OFFICIAL_RECOMMENDED_SOURCE_URL} target="_blank" rel="noreferrer" style={ui.recommendOfficialLink}>어디가 공식 게시물 열기 ↗</a></div>
          {recommendedData && <button type="button" style={ui.dangerGhost} onClick={clearRecommended} disabled={busy}><X size={14}/>권장과목 자료 초기화</button>}
        </div>
        <div style={ui.recommendDataGrid}>
          <article style={ui.recommendDataCard}><small>현재 학교 반영본</small><b>{recommendedData ? `${Number(recommendedData.stats?.universities || 0).toLocaleString()}개 대학` : "자료 없음"}</b><span>{recommendedData ? `${Number(recommendedData.stats?.records || 0).toLocaleString()}개 대학·모집단위 연결 · ${recommendedData.source?.referenceDate || ""}` : "어디가 공식 XLSX를 반영해주세요."}</span></article>
          <article style={ui.recommendDataCard}><small>업로드 미리보기</small><b>{recommendedDraft ? `${Number(recommendedDraft.stats?.universities || 0).toLocaleString()}개 대학` : "미분석"}</b><span>{recommendedDraft ? `${Number(recommendedDraft.stats?.records || 0).toLocaleString()}개 연결 정보${recommendedDraft.stats?.skippedSheets?.length ? ` · 미인식 시트 ${recommendedDraft.stats.skippedSheets.length}개` : ""}` : "파일 선택 후 분석합니다."}</span></article>
        </div>
        <div style={ui.recommendUploadRow}>
          <input ref={recommendedInputRef} type="file" accept=".xlsx,.xlsm,.xls" style={{display:"none"}} onChange={event => { setRecommendedFile(event.target.files?.[0] || null); setRecommendedDraft(null); }} />
          <button type="button" style={ui.secondaryBtn} onClick={() => recommendedInputRef.current?.click()} disabled={busy}><FileSpreadsheet size={15}/>권장과목 XLSX 선택</button>
          <div style={ui.fileName}>{recommendedFile ? <><b>{recommendedFile.name}</b><span>{humanBytes(recommendedFile.size)}</span></> : <span>어디가 ‘2028학년도 권역별 대학별 권장과목(반영과목).xlsx’</span>}</div>
          <button type="button" style={ui.secondaryBtn} onClick={parseRecommendedFile} disabled={!recommendedFile || busy}>{busy ? <Loader2 size={15} className="spin"/> : <RefreshCw size={15}/>}분석</button>
          <button type="button" style={ui.primaryBtn} onClick={saveRecommended} disabled={!recommendedDraft || busy}><Upload size={15}/>학교 자료에 반영</button>
        </div>
        <div style={ui.recommendOfficialNote}><Database size={14}/><span><b>자료 기준:</b> 한국대학교육협의회 대입정보포털 어디가의 공식 XLSX입니다. 해당 파일은 2025.9.30 어디가에 탑재된 각 대학의 2028학년도 모집단위별 반영·권장과목 발표를 요약한 자료이며, 대학 발표가 바뀔 수 있으므로 실제 지원 전에는 대학 입학처 공지를 최종 확인합니다.</span></div>
      </div>
    </section>
  );
}

const CUT_AUDIT_CSS = `
.kdn-audit{display:grid;gap:10px;margin-top:14px;padding:16px;border-radius:16px;border:1px solid var(--kdn-line,#e2e8f0);background:var(--kdn-surface,#fff)}
.kdn-audit-hd{display:flex;flex-wrap:wrap;align-items:center;gap:8px 14px}.kdn-audit-hd b{font-size:16px;font-weight:800;color:var(--kdn-ink,#111827)}.kdn-audit-hd small{font-size:13px;color:var(--kdn-muted,#64748b)}
.kdn-audit-tabs{display:flex;flex-wrap:wrap;gap:6px}.kdn-audit-tabs button{min-height:34px;padding:0 12px;border-radius:999px;border:1px solid var(--kdn-line,#e2e8f0);background:var(--kdn-surface-2,#f8fafc);font:inherit;font-size:13px;font-weight:700;color:var(--kdn-ink-soft,#334155);cursor:pointer}
.kdn-audit-tabs button.is-on{border-color:var(--kdn-accent,#2563eb);background:var(--kdn-accent-soft,#eff6ff);color:var(--kdn-accent,#1d4ed8)}
.kdn-audit-tabs input{min-height:34px;padding:0 10px;border-radius:10px;border:1px solid var(--kdn-line,#e2e8f0);background:var(--kdn-surface,#fff);color:var(--kdn-ink,#111827);font:inherit;font-size:13px;min-width:180px;flex:1 1 180px;max-width:280px}
.kdn-audit-wrap{max-height:420px;overflow:auto;border-radius:12px;border:1px solid var(--kdn-line,#e2e8f0)}
.kdn-audit table{width:100%;border-collapse:collapse;font-size:13px}.kdn-audit th{position:sticky;top:0;background:var(--kdn-surface-2,#f1f5f9);text-align:center;padding:8px;font-weight:800;color:var(--kdn-muted,#475569);white-space:nowrap}
.kdn-audit td{padding:7px 8px;border-top:1px solid var(--kdn-line,#e2e8f0);color:var(--kdn-ink,#111827);vertical-align:top}.kdn-audit td.n{text-align:center;font-variant-numeric:tabular-nums;white-space:nowrap}
.kdn-audit td small{display:block;color:var(--kdn-muted,#64748b);font-size:12px}.kdn-audit .ok{font-size:13.5px;font-weight:700;color:#15803d}.kdn-audit .tag{display:inline-block;padding:1px 7px;border-radius:7px;font-size:11.5px;font-weight:800;background:var(--kdn-surface-2,#f1f5f9);color:var(--kdn-ink-soft,#334155)}
`;
// 관리자용 컷 점검: 같은 모집단위·같은 전형인데 컷이 다르게 들어온 곳, 50%컷이 70%컷보다 나쁜 곳을 모두 나열합니다.
function NaviCutAuditPanel({ data, label }) {
  const [tab, setTab] = useState("conflicts");
  const [q, setQ] = useState("");
  const audit = useMemo(() => auditNaviRecords(data?.records || []), [data]);
  if (!data?.records?.length) return null;
  const f2 = value => value == null ? "-" : Number(value).toFixed(2);
  const term = compactText(q);
  const match = item => !term || compactText(`${item.university}${item.unit2027}${item.unit2026}${item.track}`).includes(term);
  const list = (tab === "conflicts" ? audit.conflicts : audit.inverted).filter(match);
  return <div className="kdn-audit">
    <style dangerouslySetInnerHTML={{ __html: CUT_AUDIT_CSS }} />
    <div className="kdn-audit-hd"><b>전형 컷 점검</b><small>{label} · 모집단위 {audit.records.toLocaleString()}곳 · 전형 {audit.tracks.toLocaleString()}개 전수 확인</small></div>
    <div className="kdn-audit-tabs">
      <button type="button" data-kdn-bare className={tab === "conflicts" ? "is-on" : ""} onClick={() => setTab("conflicts")}>같은 전형 · 컷 다름 {audit.conflicts.length}</button>
      <button type="button" data-kdn-bare className={tab === "inverted" ? "is-on" : ""} onClick={() => setTab("inverted")}>50%컷 &gt; 70%컷 {audit.inverted.length}</button>
      <input type="search" value={q} onChange={event => setQ(event.target.value)} placeholder="대학·학과·전형 검색" aria-label="점검 결과 검색" />
    </div>
    <small style={{ fontSize: 12.5, color: "var(--kdn-muted)" }}>{tab === "conflicts" ? `2026 모집단위 여러 곳이 2027 모집단위 하나로 합쳐져 생긴 경우가 ${audit.mergedConflicts}건입니다. 화면에서는 가운데값 한 줄로 묶고, 펼치면 원래 컷을 보여 줍니다.` : "대학 공개 자료에서 50%컷이 70%컷보다 숫자가 큰 경우입니다. 화면에 '원자료 확인'으로 표시됩니다."}</small>
    {!list.length ? <p className="ok">{term ? "검색 결과가 없습니다." : "해당하는 자료가 없습니다."}</p> : <div className="kdn-audit-wrap"><table>
      <thead><tr><th>대학</th><th>2027 모집단위</th><th>전형</th><th>{tab === "conflicts" ? "공개된 컷 (50% / 70%)" : "50% / 70%"}</th></tr></thead>
      <tbody>{list.slice(0, 300).map((item, index) => <tr key={index}>
        <td>{item.university}<small>{item.region}</small></td>
        <td>{item.unit2027}{item.unit2026 && item.unit2026 !== item.unit2027 && <small>2026 {item.unit2026}</small>}</td>
        <td><span className="tag">{item.kind}</span> {item.track}</td>
        <td className="n">{tab === "conflicts" ? item.variants.map((v, i) => <div key={i}>{f2(v.cut50)} / {f2(v.cut70)}{v.source ? <small>{v.source}</small> : null}</div>) : `${f2(item.cut50)} / ${f2(item.cut70)}`}</td>
      </tr>)}</tbody>
    </table></div>}
    {list.length > 300 && <small style={{ fontSize: 12.5, color: "var(--kdn-muted)" }}>앞 300건만 보여 줍니다. 검색으로 좁혀 보세요.</small>}
  </div>;
}

function DataSummary({ title, tone, data, file, failed, onRetry }) {
  const school = tone === "school";
  const state = school
    ? data ? "반영 완료" : failed ? "조회 실패" : data === undefined ? "조회 중" : "없음"
    : data ? "분석 완료" : file ? "미분석" : "미선택";
  return (
    <article style={{ ...ui.summaryCard, ...(school ? ui.summarySchool : ui.summaryDraft) }}>
      <div style={ui.summaryTop}>
        <b style={ui.summaryTitle}>{title}</b>
        <span role="status" style={{ ...ui.statePill, ...(school ? ui.stateSchool : ui.stateDraft) }}>{state}</span>
      </div>
      {school && failed && <button type="button" style={{...ui.secondaryBtn, justifySelf:"start"}} onClick={onRetry}>
        <RefreshCw size={15} /> 학교 반영본 다시 조회
      </button>}
      {data && <>
        <div style={ui.statGrid}>
          <MiniStat label="대학" value={data.stats?.universities} />
          <MiniStat label="모집단위" value={data.stats?.records} />
          <MiniStat label="수능최저" value={data.stats?.minimums} />
          <MiniStat label="변환표" value={data.stats?.conversions} />
          <MiniStat label="합격사례 분포" value={data.stats?.caseStats} />
          <MiniStat label="2028 변화" value={data.stats?.changes2028} />
          <MiniStat label="교과반영" value={data.stats?.courseRules} />
          <MiniStat label="전형일정" value={data.stats?.schedules} />
        </div>
        <div style={ui.sourceMeta}><b>{data.source?.fileName}</b><span>자료 기준 {data.source?.sourceDate || "확인 필요"} · {school ? `반영 ${formatDate(data.source?.savedAt || data.source?.parsedAt)}` : `분석 ${formatDate(data.source?.parsedAt)}`}</span></div>
      </>}
    </article>
  );
}
function MiniStat({ label, value }) {
  return <div style={ui.miniStat}><span style={ui.miniStatLabel}>{label}</span><b style={ui.miniStatValue}>{Number(value || 0).toLocaleString()}</b></div>;
}

const EMPTY_NAVI_ROWS = [];

// 학생별 판정은 공유하지 않는다. 긴 최저 판정 중에도 다음 학번을 받을 수 있게
// 작업을 나누고, 현재 자료와 모의고사에 해당하는 완성본만 노출한다.
function useNaviRows(records, enrichRow) {
  const [completed, setCompleted] = useState(null);
  const immediate = useMemo(() => records.length <= 120 ? records.map(enrichRow) : null, [records, enrichRow]);
  useEffect(() => {
    if (immediate) return;
    const result = [];
    let timer;
    function next() {
      try {
        const until = performance.now() + 8;
        do {
          result.push(enrichRow(records[result.length]));
        } while (result.length < records.length && performance.now() < until);
        if (result.length < records.length) timer = setTimeout(next, 0);
        else setCompleted({ records, enrichRow, result });
      } catch (error) {
        setCompleted({ records, enrichRow, error });
      }
    }
    timer = setTimeout(next, 0);
    return () => clearTimeout(timer);
  }, [records, enrichRow, immediate]);
  if (immediate) return immediate;
  if (completed?.records !== records || completed.enrichRow !== enrichRow) return null;
  if (completed.error) throw completed.error;
  return completed.result;
}

export default function SusiNaviBetaView({
  isAdmin = false,
  onOpenData,
  selectedStudent = null,
  favorites = [],
  onToggleFavorite: toggleFavorite,
  onOpenCases,
  onOpenConsultation,
  caseRows = [],
  focusUniversity = "",
  focusDepartment = "",
  workspaceRequest = null,
}) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [dataLoadError, setDataLoadError] = useState("");
  const [dataReload, setDataReload] = useState(0);
  const [recommendedData, setRecommendedData] = useState(null);
  const [recommendedStatus, setRecommendedStatus] = useState("idle");
  const [recommendedReload, setRecommendedReload] = useState(0);
  const [savedSupportPlan, setSupportPlan] = useState([]);
  const [compareTray, setCompareTray] = useState([]);
  const [workspaceBusy, setWorkspaceBusy] = useState(false);
  const [workspaceLoading, setWorkspaceLoading] = useState(false);
  const [workspaceLoadError, setWorkspaceLoadError] = useState("");
  const [workspaceReload, setWorkspaceReload] = useState(0);
  const activeSidRef = useRef(selectedStudent?.sid);
  activeSidRef.current = selectedStudent?.sid;
  const mutationBusyRef = useRef(false);
  const [workspaceMessage, setWorkspaceMessage] = useState("");
  const onToggleFavorite = toggleFavorite && (async item => {
    const target = naviFavoriteTarget(favorites, item);
    if (!target) return setWorkspaceMessage("이 학과에 여러 전형을 저장했습니다. 관심 대학에서 해제할 전형을 선택해 주세요.");
    const sid = activeSidRef.current;
    setWorkspaceMessage("");
    const saved = await Promise.resolve().then(() => toggleFavorite(target)).catch(() => false);
    if (saved === false && sid === activeSidRef.current) {
      setWorkspaceMessage(`${[target.university, target.department].filter(Boolean).join(" ")} 관심 대학 변경을 저장하지 못했습니다. 같은 별표를 다시 눌러 주세요.`);
    }
    return saved;
  });
  const isRowFavorite = row => {
    const target = rowFavoriteItem(row);
    return favorites.some(item => naviFavoriteMatches(item, target));
  };
  const conversionPreference = useConversionPreference();
  const restoredViewState = useMemo(() => readNaviViewState(selectedStudent?.sid), []);
  const restoredSupportFilters = Array.isArray(restoredViewState?.supportFilters)
    ? restoredViewState.supportFilters.filter(label => SUPPORT_META[label])
    : (restoredViewState?.supportFilter && restoredViewState.supportFilter !== "전체" && SUPPORT_META[restoredViewState.supportFilter] ? [restoredViewState.supportFilter] : []);
  const [grade5, setGrade5] = useState("");
  const deferredGrade5 = useDeferredValue(grade5);
  const [manualFor, setManualFor] = useState(null);
  const nativeStudent = selectedStudent?.gradeSystem === 9;
  const conversionMethod = manualFor === conversionPreference ? "manual" : nativeStudent ? "native" : conversionPreference.method;
  const conversionGroup = nativeStudent ? "전교과" : conversionPreference.group;
  const setConversionMethod = next => {
    setManualFor(next === "manual" ? conversionPreference : null);
    if (!nativeStudent && next !== "manual") selectConversion(next);
  };
  const setConversionGroup = group => selectConversion("statistical", group);
  const [query, setQuery] = useState(restoredViewState?.query || "");
  const deferredQuery = useDeferredValue(query);
  const [regionFilters, setRegionFilters] = useState(() => Array.isArray(restoredViewState?.regionFilters)
    ? restoredViewState.regionFilters.filter(Boolean)
    : (restoredViewState?.region && restoredViewState.region !== "전체" ? [restoredViewState.region] : []));
  const [fieldFilters, setFieldFilters] = useState(() => Array.isArray(restoredViewState?.fieldFilters)
    ? restoredViewState.fieldFilters.filter(Boolean)
    : (restoredViewState?.field && restoredViewState.field !== "전체" ? [restoredViewState.field] : []));
  const [admissionFilters, setAdmissionFilters] = useState(() => Array.isArray(restoredViewState?.admissionFilters)
    ? restoredViewState.admissionFilters.filter(Boolean)
    : (restoredViewState?.admissionType && restoredViewState.admissionType !== "전체" ? [restoredViewState.admissionType] : []));
  const [minimumFilters, setMinimumFilters] = useState(() => Array.isArray(restoredViewState?.minimumFilters)
    ? restoredViewState.minimumFilters.filter(Boolean)
    : (restoredViewState?.minimumFilter && restoredViewState.minimumFilter !== "전체" ? [restoredViewState.minimumFilter] : []));
  const [supportFilters, setSupportFilters] = useState(restoredSupportFilters);
  const [resultSort, setResultSort] = useState(restoredViewState?.resultSort || "default");
  // 새 UI: 결과를 카드(자세히)·목록(한눈에 비교) 중 골라 봅니다. 고른 방식은 이 브라우저에 기억합니다.
  // 기본은 표(시안 A), 카드 격자(B)·분포 지도(C)·상세 카드를 골라 볼 수 있습니다.
  const [resultLayout, setResultLayoutState] = useState(() => { try { const saved = localStorage.getItem("kd_navi_result_layout_v2"); return ["list", "grid", "map", "card"].includes(saved) ? saved : "list"; } catch { return "list"; } });
  const setResultLayout = value => { setResultLayoutState(value); try { localStorage.setItem("kd_navi_result_layout_v2", value); } catch { /* ignore */ } };
  // 표·카드 보기에서 '상세 카드로 보기'를 누르면 상세 카드 보기로 바꾸고 그 모집단위 카드를 펼쳐 보여 줍니다.
  const [focusCardKey, setFocusCardKey] = useState("");
  // 상세 카드로 넘어가기 전 보기(표·카드)와 스크롤 위치를 기억해 '돌아가기'로 그대로 되돌립니다.
  const [cardReturn, setCardReturn] = useState(null);
  const cardReturnRef = useRef(null);
  cardReturnRef.current = cardReturn;
  const returnFromCardRef = useRef(null);
  const returnedKeyRef = useRef("");
  const openCardFor = row => {
    const key = `${universityIdentityKey(row[3], row[1])}-${unitIdentityKey(row[5])}-${compactText(row[6] || "공통")}`;
    if (resultLayout !== "card") {
      setCardReturn({ layout: resultLayout, key, scrollY: typeof window === "undefined" ? 0 : window.scrollY, label: `${row[3]} ${row[5]}` });
      // 브라우저·휴대폰 '뒤로'로도 보던 표로 돌아가도록 기록을 하나 남깁니다.
      if (typeof window !== "undefined") {
        const state = window.history.state || {};
        window.history.pushState({ ...state, kdNaviCard: true, kdSusiNaviDepth: Number(state.kdSusiNaviDepth || 0) + 1 }, "");
        naviHistoryDepthRef.current = Number(state.kdSusiNaviDepth || 0) + 1;
      }
    }
    setFocusCardKey(key);
    // 상세 조회는 임시 이동입니다. 사용자가 직접 고른 표·카드 기본 보기만 기억합니다.
    setResultLayoutState("card");
  };
  const returnFromCard = ({ fromHistory = false } = {}) => {
    const back = cardReturnRef.current;
    if (!back) return;
    if (!fromHistory && typeof window !== "undefined" && window.history.state?.kdNaviCard) { window.history.back(); return; }
    setCardReturn(null);
    setFocusCardKey("");
    returnedKeyRef.current = back.key;
    setResultLayout(back.layout);
    if (typeof window !== "undefined") {
      const restore = () => {
        const target = document.querySelector(`[data-navi-row-key="${CSS?.escape ? CSS.escape(back.key) : back.key}"]`);
        if (target) target.scrollIntoView({ block: "center" });
        else window.scrollTo(0, back.scrollY || 0);
      };
      requestAnimationFrame(() => requestAnimationFrame(restore));
    }
  };
  returnFromCardRef.current = returnFromCard;
  const chooseLayout = value => {
    if (value !== "card") {
      setCardReturn(null);
      setFocusCardKey("");
      returnedKeyRef.current = "";
    }
    setResultLayout(value);
  };
  const [cutoffBasis, setCutoffBasis] = useState(restoredViewState?.cutoffBasis === "50" ? "50" : (restoredViewState?.cutoffBasis === "70" ? "70" : readCutoffPreference()));
  const [connectionMode, setConnectionMode] = useState(restoredViewState?.connectionMode === "university" ? "university" : "grade");
  const [connectionRange, setConnectionRange] = useState(restoredViewState?.connectionRange || "0.30");
  const [connectionUniversity, setConnectionUniversity] = useState(restoredViewState?.connectionUniversity || "");
  const [favoriteOnly, setFavoriteOnly] = useState(Boolean(restoredViewState?.favoriteOnly));
  const [searchStep, setSearchStep] = useState(1);
  const [manualGrade9, setManualGrade9] = useState("");
  useEffect(() => { setManualGrade9(""); setManualFor(null); }, [selectedStudent?.sid]);
  const [viewTab, setViewTab] = useState(["search", "results", "connection", "workspace"].includes(restoredViewState?.viewTab) ? restoredViewState.viewTab : isNewUi() ? "results" : "search");
  const [connectionFocus, setConnectionFocus] = useState(restoredViewState?.connectionFocus || null);
  const [page, setPage] = useState(Math.max(1, Number(restoredViewState?.page || 1)));
  // 3순위(모평 선택·시뮬레이션): 최저 판정에 사용할 모의고사 회차를 학생이 직접 고를 수 있게 합니다.
  // null이면 최신 회차를 그대로 씁니다.
  const [selectedMockKey, setSelectedMockKey] = useState(null);
  const [viewPending, startViewTransition] = useTransition();
  const naviHistorySessionRef = useRef(`kd-susi-navi-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);
  const naviHistoryDepthRef = useRef(0);

  const navigateViewTab = (nextTab, { replace = false } = {}) => {
    if (!["search", "results", "connection", "workspace"].includes(nextTab)) return;
    if (nextTab === "workspace" && viewTab !== "workspace" && String(selectedStudent?.sid || "").trim()) setWorkspaceLoading(true);
    startViewTransition(() => setViewTab(nextTab));
    if (typeof window === "undefined") return;
    const session = naviHistorySessionRef.current;
    const currentDepth = window.history.state?.kdSusiNaviSession === session
      ? Number(window.history.state?.kdSusiNaviDepth || 0)
      : naviHistoryDepthRef.current;
    const sameEntry = window.history.state?.kdSusiNaviSession === session
      && window.history.state?.kdSusiNaviTab === nextTab;
    const nextDepth = replace || sameEntry ? currentDepth : currentDepth + 1;
    const nextState = {
      ...(window.history.state || {}),
      kdSusiNaviSession: session,
      kdSusiNaviTab: nextTab,
      kdSusiNaviDepth: nextDepth,
    };
    if (replace || sameEntry) {
      window.history.replaceState(nextState, "");
      naviHistoryDepthRef.current = nextDepth;
      return;
    }
    window.history.pushState(nextState, "");
    naviHistoryDepthRef.current = nextDepth;
  };

  const goBackWithinNavi = fallbackTab => {
    if (typeof window !== "undefined" && naviHistoryDepthRef.current > 0) {
      window.history.back();
      return;
    }
    navigateViewTab(fallbackTab, { replace: true });
  };

  useEffect(() => {
    if (typeof window === "undefined") return undefined;
    const session = naviHistorySessionRef.current;
    window.history.replaceState({
      ...(window.history.state || {}),
      kdSusiNaviSession: session,
      kdSusiNaviTab: viewTab,
      kdSusiNaviDepth: 0,
      kdNaviCard: false,
    }, "");
    const handlePopState = event => {
      const state = event.state || {};
      if (cardReturnRef.current && !state.kdNaviCard) returnFromCardRef.current?.({ fromHistory: true });
      if (state.kdSusiNaviSession !== session) return;
      if (!["search", "results", "connection", "workspace"].includes(state.kdSusiNaviTab)) return;
      naviHistoryDepthRef.current = Math.max(0, Number(state.kdSusiNaviDepth || 0));
      setViewTab(state.kdSusiNaviTab);
    };
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setDataLoadError("");
    loadSusiNaviBetaDataReliable(dataReload > 0, 2).then(value => {
      if (!active) return;
      setData(value);
      setLoading(false);
    }).catch(error => {
      if (!active) return;
      setDataLoadError(error?.message || "수시 NAVI 기본 자료를 불러오지 못했습니다.");
      setLoading(false);
    });
    const handleRecommendedUpdate = event => {
      const value = event?.detail || null;
      setRecommendedData(value);
      setRecommendedStatus(value ? "ready" : "empty");
    };
    if (typeof window !== "undefined") window.addEventListener("kd-recommended-subjects-updated", handleRecommendedUpdate);
    return () => {
      active = false;
      if (typeof window !== "undefined") window.removeEventListener("kd-recommended-subjects-updated", handleRecommendedUpdate);
    };
  }, [dataReload]);

  // 대학·전형 기본 자료를 먼저 표시하고, 큰 권장과목 자료는 브라우저가 한가할 때 별도로 읽습니다.
  // 두 분할 문서를 동시에 요청해 학교 네트워크에서 시간 초과가 나던 경로를 차단합니다.
  const recommendationViewActive = viewTab === "results" || viewTab === "workspace";
  const recommendationLoadReady = viewTab === "results" || (viewTab === "workspace" && !workspaceLoading);
  const recommendationDisplayStatus = recommendationViewActive && recommendedStatus === "idle" ? "loading" : recommendedStatus;
  useEffect(() => {
    // 검색 조건을 정하는 첫 화면에서는 큰 권장과목 문서를 읽지 않습니다. 실제 카드나
    // 지원 구성을 열 때만 지연 로드하여 NAVI 첫 진입의 네트워크·파싱 부하를 줄입니다.
    if (!recommendationLoadReady || loading || dataLoadError || recommendedData) return undefined;
    let active = true;
    let timer = null;
    let idleId = null;
    const load = () => {
      if (!active) return;
      setRecommendedStatus("loading");
      loadRecommendedSubjectData(recommendedReload > 0).then(value => {
        if (!active) return;
        startViewTransition(() => setRecommendedData(value));
        setRecommendedStatus(value ? "ready" : "empty");
      }).catch(() => {
        if (active) setRecommendedStatus("error");
      });
    };
    if (typeof window !== "undefined" && "requestIdleCallback" in window) idleId = window.requestIdleCallback(load, { timeout: 1200 });
    else timer = setTimeout(load, 250);
    return () => {
      active = false;
      if (idleId != null && typeof window !== "undefined" && "cancelIdleCallback" in window) window.cancelIdleCallback(idleId);
      if (timer != null) clearTimeout(timer);
    };
  }, [recommendationLoadReady, loading, dataLoadError, recommendedData, recommendedReload]);

  useEffect(() => {
    setSupportPlan([]); setCompareTray([]); setWorkspaceLoading(false);
  }, [selectedStudent?.sid]);

  useEffect(() => {
    let active = true, request = 0;
    const sid = String(selectedStudent?.sid || "").trim();
    // 지원 구성/비교 저장소 구독은 실제 탭을 열 때만 시작합니다. NAVI 진입 때마다
    // 원격 목록 두 개를 자동 요청하던 동작이 초기 렉과 간헐적 로드 오류의 원인이었습니다.
    if (loading || viewTab !== "workspace") {
      setWorkspaceLoading(false);
      return () => { active = false; };
    }
    setWorkspaceMessage(""); setWorkspaceLoadError("");
    const reload = async () => {
      const token = ++request;
      setWorkspaceLoading(true);
      try {
        const [plan, compare] = await Promise.all([loadSupportPlan(sid), loadCompareTray(sid)]);
        if (!active || token !== request) return;
        setSupportPlan(plan); setCompareTray(compare); setWorkspaceLoadError("");
      } catch {
        if (active && token === request) setWorkspaceLoadError("지원 목록을 불러오지 못했습니다. 기존 저장 자료를 확인한 뒤 다시 시도해주세요.");
      } finally {
        if (active && token === request) setWorkspaceLoading(false);
      }
    };
    if (sid) reload(); else { setSupportPlan([]); setCompareTray([]); setWorkspaceLoading(false); }
    const unsubscribe = sid ? subscribeSupportPlanChanges(sid, reload) : () => {};
    return () => { active = false; unsubscribe(); };
  }, [selectedStudent?.sid, workspaceReload, loading, viewTab]);

  useEffect(() => {
    if (workspaceRequest?.id && String(workspaceRequest.sid) === String(selectedStudent?.sid)) navigateViewTab("workspace", { replace: true });
  }, [workspaceRequest?.id, selectedStudent?.sid]);

  const handledExternalFocusRef = useRef("");
  useEffect(() => {
    if (!focusUniversity) {
      handledExternalFocusRef.current = "";
      return;
    }
    const focusKey = `${universityBaseKey(focusUniversity)}|${compactText(focusDepartment)}`;
    if (handledExternalFocusRef.current === focusKey) return;
    handledExternalFocusRef.current = focusKey;
    setConnectionUniversity(focusUniversity);
    setConnectionFocus({
      university: focusUniversity,
      department: focusDepartment || "",
      admissionType: "",
      source: "즐겨찾기 연결",
    });
    setQuery("");
    setRegionFilters([]);
    setFieldFilters([]);
    setAdmissionFilters([]);
    setMinimumFilters([]);
    setSupportFilters([]);
    setFavoriteOnly(false);
    setCutoffBasis("70");
    navigateViewTab("results", { replace: true });
    setPage(1);
  }, [focusUniversity, focusDepartment]);

  useEffect(() => {
    const value = counselRawGrade(selectedStudent, { method:conversionMethod, group:conversionGroup });
    if (Number.isFinite(value) && value >= 1 && value <= 5) {
      setGrade5(value.toFixed(2));
    } else if (selectedStudent?.sid) {
      setGrade5("");
    }
    if (!selectedStudent?.sid) setFavoriteOnly(false);
  }, [selectedStudent?.sid, selectedStudent?.grade5, selectedStudent?.grade5ByGroup, conversionMethod, conversionGroup]);

  // 학생이 바뀌면 이전 학생의 회차 선택이 남아있지 않도록 초기화합니다(다시 "최신 회차"로).
  useEffect(() => { setSelectedMockKey(null); }, [selectedStudent?.sid]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      window.localStorage.setItem(CUTOFF_PREF_KEY, cutoffBasis);
    } catch { /* 저장소가 차단된 환경에서도 대학 검색을 계속할 수 있습니다. */ }
  }, [cutoffBasis]);

  // 검색 직후 다른 학생으로 이동하거나 페이지를 닫아도 마지막 입력을 잃지 않습니다.
  const pendingViewSave = useRef(null);
  useEffect(() => {
    const flush = () => pendingViewSave.current?.();
    window.addEventListener("pagehide", flush);
    return () => {
      window.removeEventListener("pagehide", flush);
      flush();
    };
  }, []);
  useEffect(() => {
    const state = {
      version: 64,
      viewTab,
      query,
      regionFilters,
      fieldFilters,
      admissionFilters,
      minimumFilters,
      supportFilters,
      resultSort,
      cutoffBasis,
      connectionMode,
      connectionRange,
      connectionUniversity,
      favoriteOnly,
      connectionFocus,
      externalFocusKey: focusUniversity ? `${universityBaseKey(focusUniversity)}|${compactText(focusDepartment)}` : "",
      page,
      savedAt: Date.now(),
    };
    // 검색 입력마다 sessionStorage 직렬화를 같은 프레임에서 실행하지 않습니다.
    const save = () => {
      if (pendingViewSave.current !== save) return;
      pendingViewSave.current = null;
      writeNaviViewState(selectedStudent?.sid, state);
    };
    pendingViewSave.current = save;
    const timer = window.setTimeout(save, 240);
    return () => window.clearTimeout(timer);
  }, [
    selectedStudent?.sid, viewTab, query, regionFilters, fieldFilters, admissionFilters, minimumFilters,
    supportFilters, resultSort, cutoffBasis, connectionMode,
    connectionRange, connectionUniversity, favoriteOnly, connectionFocus, focusUniversity, focusDepartment, page,
  ]);

  // 직접 입력: 대학별 환산 결과를 이미 알고 있을 때 9등급 값을 그대로 판정에 씁니다.
  const conversion = useMemo(() => {
    if (conversionMethod === "native") {
      const value = validGrade(selectedStudent?.grade9);
      return value == null ? null : { input:value, value, range:"", cumulative:"", sourceGrade:value };
    }
    if (conversionMethod !== "manual") return conversionDetails(data, conversionMethod, conversionGroup, deferredGrade5);
    const value = Number(manualGrade9);
    if (manualGrade9 === "" || !Number.isFinite(value) || value < 1 || value > 9) return null;
    return { input: Number(deferredGrade5) || null, value: Math.round(value * 100) / 100, range: "", cumulative: "", sourceGrade: null, manual: true };
  }, [data, conversionMethod, conversionGroup, deferredGrade5, manualGrade9, selectedStudent?.grade9]);
  const studentSubjects = useMemo(() => uniqueStudentSubjects(selectedStudent?.subjects || []), [selectedStudent?.subjects]);
  // 3순위(모평 선택·시뮬레이션): 선택한 회차가 있으면 그 회차 성적으로, 없으면 기존처럼 최신 회차로
  // 최저를 판정합니다. sid·내신·minimumRows 등 다른 필드는 그대로 두고 모의고사 관련 필드만 바꿔치기하므로,
  // 아래에서 selectedStudent 대신 effectiveStudent를 쓰는 곳은 모두 100% 호환됩니다.
  const effectiveStudent = useMemo(() => {
    if (!selectedStudent) return selectedStudent;
    const exam = selectedMockKey ? (selectedStudent.availableMockExams || []).find(item => item.key === selectedMockKey) : null;
    if (!exam) return selectedStudent;
    return { ...selectedStudent, latestMockKey: exam.key, latestMockGrades: exam.grades, latestMockSums: exam.sums, latestMockLabel: exam.label };
  }, [selectedStudent, selectedMockKey]);

  const mutateWorkspace = async (kind, action, item) => {
    const sid = String(selectedStudent?.sid || "").trim();
    if (!sid) return setWorkspaceMessage("학생을 먼저 선택해주세요.");
    if (workspaceLoading || workspaceLoadError) return setWorkspaceMessage("목록을 정상적으로 불러온 뒤 다시 시도해주세요.");
    if (mutationBusyRef.current) return;
    mutationBusyRef.current = true;
    setWorkspaceBusy(true); setWorkspaceMessage("");
    try {
      const planKey = action === "add" ? value => supportPlanItemKey(resolveSupportRoute(value, indexedEnrichedWorkspaceEntry(enrichedWorkspaceIndex, value))) : supportPlanItemKey;
      const result = await mutateWorkspaceList(sid, kind, action, item, kind === "plan" ? planKey : compareItemKey);
      if (String(activeSidRef.current) !== sid) return;
      if (!result.ok) { setWorkspaceMessage(result.error || "저장에 실패했습니다."); return; }
      if (kind === "plan") setSupportPlan(result.items); else setCompareTray(result.items);
      setWorkspaceMessage(result.duplicate ? "이미 저장된 항목입니다." : `${kind === "plan" ? "수시 지원 구성" : "대학 비교"}을 저장했습니다. (${result.items.length}/${kind === "plan" ? 6 : 5})`);
    } finally {
      mutationBusyRef.current = false; setWorkspaceBusy(false);
    }
  };
  const addSupportPlanItem = item => mutateWorkspace("plan", "add", item);
  const addCompareItem = item => mutateWorkspace("compare", "add", item);
  const removeCompareItem = item => mutateWorkspace("compare", "remove", item);

  const canonicalRecords = useMemo(() => coalesceNaviRecords(data?.records || []), [data?.records]);
  const regions = useMemo(() => unique(canonicalRecords.map(row => row[1])), [canonicalRecords]);
  const fields = useMemo(() => unique(canonicalRecords.flatMap(row => fieldValuesOf(row))), [canonicalRecords]);
  const minimumIndex = useMemo(() => buildUniversityIndex(data?.minimums || [], 1, 0), [data]);
  const courseRuleIndex = useMemo(() => buildUniversityIndex(data?.courseRules || [], 1, 0), [data]);
  const changeIndex = useMemo(() => buildUniversityIndex(data?.changes2028 || [], 1, 0), [data]);
  const scheduleIndex = useMemo(() => buildUniversityIndex(data?.schedules || [], 1, 0), [data]);
  const caseStatIndex = useMemo(() => buildUniversityIndex(data?.caseStats || [], 5, 0), [data]);
  // 성능 개선(렉): recommendedData가 바뀔 때만 한 번 학과명·계열별 Map을 만들어 두고,
  // 아래 enriched에서는 모집단위마다 이 Map에서 바로 찾아 씁니다(전체 자료를 매번 훑지 않음).
  const recommendationEstimateIndexes = useMemo(() => buildRecommendationEstimateIndexes(recommendedData), [recommendedData]);
  // 같은 모집단위(row 객체)는 자료가 바뀌기 전까지 결과가 같으므로 탭·보기 전환마다 다시 찾지 않도록 캐시합니다.
  const recommendationCache = useMemo(() => new WeakMap(), [recommendedData, recommendationEstimateIndexes]);
  const recommendationForRow = useCallback(row => {
    if (row && typeof row === "object" && recommendationCache.has(row)) return recommendationCache.get(row);
    const value = recommendationForUnit(recommendedData, row?.[3], row?.[1], row?.[5], recommendationEstimateIndexes, row?.[6])
      || estimateRecommendationForUnit(recommendationEstimateIndexes, row?.[3], row?.[1], row?.[5], row?.[6]);
    if (row && typeof row === "object") recommendationCache.set(row, value);
    return value;
  }, [recommendedData, recommendationEstimateIndexes, recommendationCache]);

  const enrichRow = useCallback(row => {
    const target={university:row[3],region:row[1],department:row[5],field:row[6]};
    const catalogRows=catalogRowsForTarget(effectiveStudent?.minimumCatalogRows||[],target,effectiveStudent?.admissionYear,universityIdentityKey);
    const minimums = indexedUniversityRows(minimumIndex, row[3], row[1]).filter(item => matchesUnit(item[5], row[5])).map(item=>{
      const linked=resolveMinimumLink({target:{...target,admissionType:item[2],track:item[3]},student:effectiveStudent,data:{minimums:[item]},identity:universityIdentityKey,evaluateMinimum:r=>evaluateNaviMinimumSafe(r,effectiveStudent)});
      if(!linked.minimum?.schema)return item;
      const value=linked.minimum;
      const updated=[...item];
      updated[6]=value.subjects;updated[7]=value.count;updated[8]=value.ruleText;updated[9]=null;updated[10]=value.note;
      updated.catalogRule=value;
      updated.catalogTarget={...target,admissionType:item[2],track:item[3]};
      return updated;
    });
    // Supply rows even when NAVI has no minimum entry. Keep original NAVI data intact.
    for(const value of catalogRows){
      if(minimums.some(item=>(item.catalogRule?.admissionYear||2027)===value.admissionYear&&item[2]===value.admissionType&&minimumTrackKey(item[3])===minimumTrackKey(value.track)))continue;
      const synthetic=['',value.campus?`${value.university}(${value.campus})`:value.university,value.admissionType,value.track,'',row[5],value.subjects,value.count,value.ruleText,null,value.note,`${value.source} ${value.page}쪽`];
      synthetic.catalogRule=value;synthetic.catalogTarget={...target,admissionType:value.admissionType,track:value.track};minimums.push(synthetic);
    }
    // 공개 시행계획의 보완 안내는 원자료에 등록된 모집단위·전형에만 연결한다.
    // 다른 전형이나 다른 학년도에 공통 최저 조건으로 전파하지 않는다.
    if (!minimums.length && Number(effectiveStudent?.admissionYear) === 2028 && /^한남대(?:학교)?$/.test(compactText(target.university))) {
      for (const [admissionType, items] of [["교과",row[7]],["종합",row[8]]]) {
        for (const [track] of items || []) {
          const info = hannamMinimumSupplement({target:{...target,admissionType,track},student:effectiveStudent,data});
          if (!info) continue;
          const display = [row[1],row[3],admissionType,track,row[6],row[5],"",null,info.minimum.ruleText,null,info.evaluation.reason,info.evaluation.source,2028];
          display.catalogRule = info.minimum;
          display.planNote = info.evaluation;
          minimums.push(display);
        }
      }
    }
    const courseRules = indexedUniversityRows(courseRuleIndex, row[3], row[1]).filter(item => matchesUnit(item[5], row[5]) || unitSimilar(item[5], row[5])).slice(0, 4);
    const changes2028 = indexedUniversityRows(changeIndex, row[3], row[1]).filter(item => !item[6] || /O|변경|신설/.test(item[6])).slice(0, 5);
    const schedules = indexedUniversityRows(scheduleIndex, row[3], row[1]).filter(item => !item[5] || matchesUnit(item[5], row[5]) || unitSimilar(item[5], row[5])).slice(0, 5);
    const caseStats = indexedUniversityRows(caseStatIndex, row[3], row[1]);
    const unit = { university: row[3], region: row[1], department: row[5], field: row[6] };
    // 같은 전형의 같은 최저가 NAVI 원본·카탈로그·다른 2026 모집단위에서 여러 번 들어오는 경우가 있어
    // (전형유형 · 전형명 · 학년도 · 조건 · 판정)이 같으면 한 줄만 남깁니다.
    const minimumEvaluationsRaw = minimums.map(item => item.planNote || evaluateNaviMinimumSafe(item, effectiveStudent));
    // 같은 전형이 NAVI·최저 자료집·여러 2026 모집단위에서 다른 이름으로 겹쳐 들어오면 하나로 합칩니다
    // (같은 유형 · 같은 판정·조건 · 이름이 이어질 때만). 대표 이름은 더 자세한 쪽.
    const mergedMinimums = mergeDuplicateTracks(minimums.map((item, index) => ({ admissionType: comparisonType(item?.[2]), track: item?.[3] || item?.[2] || "", evaluation: minimumEvaluationsRaw[index], source: item })));
    const minimumEvaluations = mergedMinimums.map(entry => entry.evaluation);
    minimums.splice(0, minimums.length, ...mergedMinimums.map(entry => { if (entry.track === entry.source?.[3]) return entry.source; const renamed = [...entry.source]; Object.assign(renamed, entry.source); renamed[3] = entry.track; return renamed; }));
    // 성능 개선: 회차별 이력(minimumHistories)·등급개선 시뮬레이션(minimumImprovements)은 계산 비용이
    // 커서(회차 수·과목 수만큼 반복 재판정), 전체 모집단위(수천 건)가 아니라 실제로 화면에 보이는
    // 12건(visible)에 대해서만 아래에서 따로 계산합니다. 예전에는 여기서 전체에 대해 계산해
    // 검색/필터를 바꿀 때마다 불필요하게 느려졌습니다.
    return {
      row,
      minimums,
      minimumEvaluations,
      courseRules,
      changes2028,
      schedules,
      caseStats,
    };
  }, [data, minimumIndex, courseRuleIndex, changeIndex, scheduleIndex, caseStatIndex, effectiveStudent?.sid, effectiveStudent?.latestMockKey, effectiveStudent?.latestMockGrades, effectiveStudent?.latestMockSums, effectiveStudent?.minimumRows, effectiveStudent?.minimumCatalogRows, effectiveStudent?.admissionYear]);

  const prepared = useNaviRows(canonicalRecords, enrichRow);
  const preparing = prepared == null;
  const enriched = prepared ?? EMPTY_NAVI_ROWS;

  const connectionFocusDepartmentMatched = useMemo(() => {
    if (!connectionFocus?.university || !connectionFocus?.department) return false;
    return enriched.some(({ row }) => {
      const sameUniversity = universityIdentityKey(row[3], row[1]) === universityIdentityKey(connectionFocus.university, connectionFocus.region || "")
        || universityBaseKey(row[3]) === universityBaseKey(connectionFocus.university);
      return sameUniversity && unitSimilar(row[5], connectionFocus.department);
    });
  }, [enriched, connectionFocus]);

  const filtered = useMemo(() => {
    const countBands = isNewUi() && conversion?.value != null;
    const bandCounts = {};
    const matches = enriched.flatMap(entry => {
      const { row, minimums } = entry;
      if (connectionFocus?.university) {
        const sameUniversity = universityIdentityKey(row[3], row[1]) === universityIdentityKey(connectionFocus.university, connectionFocus.region || "")
          || universityBaseKey(row[3]) === universityBaseKey(connectionFocus.university);
        if (!sameUniversity) return [];
        if (connectionFocus.department && connectionFocusDepartmentMatched && !unitSimilar(row[5], connectionFocus.department)) return [];
      }
      if (regionFilters.length && !regionFilters.includes(row[1])) return [];
      if (fieldFilters.length && !fieldFilters.some(field => fieldValuesOf(row).includes(field))) return [];
      if (minimumFilters.length) {
        const states=(entry.minimumEvaluations||[]).filter((_,i)=>!admissionFilters.length||admissionFilters.some(type=>minimumAppliesToAdmission(minimums[i],type))).map(x=>x?.status);
        const matches=minimumFilters.some(value=>value==='있음'?states.some(s=>['satisfied','unsatisfied','unavailable'].includes(s))
          :value==='없음'?states.includes('no-minimum')
          :value==='충족'?states.includes('satisfied')
          :value==='미충족'?states.includes('unsatisfied'):false);
        if(!matches)return [];
      }
      if (favoriteOnly && !favorites.some(item => favoriteMatches(item, row))) return [];

      const useTeaching = !admissionFilters.length || admissionFilters.includes("교과");
      const useHolistic = !admissionFilters.length || admissionFilters.includes("종합");
      const useRegular = !admissionFilters.length || admissionFilters.includes("정시");
      const matchSupport = item => !supportFilters.length || conversion?.value == null
        || supportFilters.includes(supportBand(conversion.value, cutoffValue(item, cutoffBasis))?.label);
      const teaching = useTeaching ? (row[7] || []).filter(matchSupport) : [];
      const holistic = useHolistic ? (row[8] || []).filter(matchSupport) : [];
      const regular = useRegular ? row[9] : null;
      if (countBands) {
        // 지원 구간 분포 타일용: 구간 필터와 무관하게, 나머지 조건을 통과한 전형을 구간별로 셉니다.
        const allTracks = [...(useTeaching ? row[7] || [] : []), ...(useHolistic ? row[8] || [] : [])];
        const fullRow = [...row];
        fullRow[7] = useTeaching ? row[7] : [];
        fullRow[8] = useHolistic ? row[8] : [];
        if (allTracks.length && queryMatchesRow(fullRow, deferredQuery)) {
          allTracks.forEach(item => {
            const label = supportBand(conversion.value, cutoffValue(item, cutoffBasis))?.label;
            if (label) bandCounts[label] = (bandCounts[label] || 0) + 1;
          });
        }
      }

      // 지원구간 필터가 활성화되면 카드 내부의 전형도 선택한 구간만 남깁니다.
      // 이전에는 '한 전형만 조건에 맞아도' 카드의 다른 상향/하향 전형까지 같이 보여 필터가 안 먹는 것처럼 보였습니다.
      if (supportFilters.length && conversion?.value != null && !teaching.length && !holistic.length) return [];
      if (admissionFilters.length && !teaching.length && !holistic.length && !regular) return [];

      const visibleRow = [...row];
      visibleRow[7] = teaching;
      visibleRow[8] = holistic;
      visibleRow[9] = regular;
      if (!queryMatchesRow(visibleRow, deferredQuery)) return [];
      return [{ ...entry, row: visibleRow }];
    });
    const supportOrder = { 상향: 0, 소신: 1, 적정: 2, 안정: 3, 하향: 4 };
    const supportRank = entry => {
      const labels = rowSupportLabels(entry.row, conversion?.value, cutoffBasis);
      if (!labels.length) return resultSort === "supportDown" ? -1 : 9;
      return Math.min(...labels.map(label => supportOrder[label] ?? 9));
    };
    const sorted = [...matches];
    sortNaviByCut(sorted, resultSort, isNewUi() && resultLayout === "list" && ((entry, basis) => {
      const track = rowPrimaryTrack(entry.row, conversion?.value, cutoffBasis) || rowPrimaryTrack(entry.row, conversion?.value, cutoffBasis === "70" ? "50" : "70");
      return basis === "50" ? track?.cut50 : track?.cut70;
    }));
    if (resultSort === "supportUp") sorted.sort((a, b) => supportRank(a) - supportRank(b) || cutForRow(a, cutoffBasis) - cutForRow(b, cutoffBasis));
    if (resultSort === "supportDown") sorted.sort((a, b) => supportRank(b) - supportRank(a) || cutForRow(a, cutoffBasis) - cutForRow(b, cutoffBasis));
    sorted.bandCounts = bandCounts;
    return sorted;
  }, [enriched, connectionFocus, connectionFocusDepartmentMatched, deferredQuery, regionFilters, fieldFilters, admissionFilters, minimumFilters, supportFilters, cutoffBasis, favoriteOnly, favorites, conversion?.value, resultSort, resultLayout]);

  const connectionEntryCacheRef = useRef({ source: null, cutoffBasis: "", conversionGroup: "", entries: [] });
  const connectionEntries = useMemo(() => {
    const cached = connectionEntryCacheRef.current;
    if (cached.source === enriched && cached.cutoffBasis === cutoffBasis && cached.conversionGroup === conversionGroup) return cached.entries;
    // 지원 연결용 후보 전개는 대학 상세·검색 화면에서는 쓰이지 않습니다. 해당 탭을 처음
    // 열 때만 계산하고 이후에는 입력 자료가 바뀔 때까지 재사용합니다.
    if (viewTab !== "connection") return [];
    const entries = supportConnectionEntries(enriched, cutoffBasis, conversionGroup);
    connectionEntryCacheRef.current = { source: enriched, cutoffBasis, conversionGroup, entries };
    return entries;
  }, [viewTab, enriched, cutoffBasis, conversionGroup]);
  const connectionUniversities = useMemo(
    () => unique(connectionEntries.map(entry => entry.university)).sort((a, b) => a.localeCompare(b, "ko")),
    [connectionEntries],
  );
  const detailUniversities = useMemo(
    () => unique(enriched.map(({ row }) => row[3])).sort((a, b) => a.localeCompare(b, "ko")),
    [enriched],
  );
  const detailSelectedUniversity = useMemo(() => {
    if (!connectionFocus?.university) return "";
    return detailUniversities.find(name => universityIdentityKey(name) === universityIdentityKey(connectionFocus.university)
      || universityBaseKey(name) === universityBaseKey(connectionFocus.university)) || "";
  }, [detailUniversities, connectionFocus?.university]);
  useEffect(() => {
    if (viewTab !== "connection" || !data || loading || preparing || !connectionUniversity) return;
    const matched = connectionUniversities.find(name => universityIdentityKey(name) === universityIdentityKey(connectionUniversity)
      || universityBaseKey(name) === universityBaseKey(connectionUniversity));
    if (!matched) setConnectionUniversity("");
    else if (matched !== connectionUniversity) setConnectionUniversity(matched);
  }, [viewTab, data, loading, preparing, connectionUniversities, connectionUniversity]);
  const connectionResults = useMemo(() => (
    connectionMode === "university"
      ? linkedUniversityResults(connectionEntries, connectionUniversity, connectionRange)
      : linkedSupportResults(connectionEntries, conversion?.value, connectionRange)
  ), [connectionMode, connectionEntries, connectionUniversity, connectionRange, conversion?.value]);

  const enrichedWorkspaceIndex = useMemo(() => buildEnrichedWorkspaceIndex(enriched), [enriched]);
  // 화면과 인쇄에는 보정한 유형을 쓰고, 삭제는 대응되는 원래 저장 키로 처리한다.
  const supportPlan = useMemo(() => savedSupportPlan.map(item =>
    resolveSupportRoute(item, indexedEnrichedWorkspaceEntry(enrichedWorkspaceIndex, item))
  ), [savedSupportPlan, enrichedWorkspaceIndex]);
  const removeSupportPlanItem = item => mutateWorkspace("plan", "remove", savedSupportPlan[supportPlan.indexOf(item)] || item);
  const resolvedSupportPlan = useMemo(() => {
    if (viewTab !== "workspace") return [];
    const sourceEntries = supportPlan.map(item => ({ stored: item, entry: indexedEnrichedWorkspaceEntry(enrichedWorkspaceIndex, item) }));
    // 전형 비교 근거를 항목마다 다시 계산하지 않고, 현재 지원 구성 전체를 한 번에 계산합니다.
    const evidenceRows = buildComparisonRows({ compareItems: sourceEntries, data: data || {}, caseRows, convertedGrade: conversion?.value, cutoffBasis, conversionGroup, identity: universityIdentityKey, minimumContext: effectiveStudent, evaluateMinimum: row => evaluateNaviMinimum(row, effectiveStudent) });
    return sourceEntries.map(({ stored: item, entry }) => {
    const sourceItems = item.admissionType === "종합" ? (entry?.row[8] || []) : item.admissionType === "교과" ? (entry?.row[7] || []) : [];
    const matchingItems = sourceItems.filter(value => trackIdentity(value?.[0]) === trackIdentity(item.track));
    const admissionItem = matchingItems.length === 1 ? matchingItems[0] : null;
    const cut = admissionItem ? cutoffValue(admissionItem, cutoffBasis) : null;
    const evidence = admissionItem ? evidenceRows.find(value => universityIdentityKey(value.university, value.region || "") === universityIdentityKey(item.university, item.region || "") && compactText(value.department) === compactText(item.department) && value.admissionType === item.admissionType && trackIdentity(value.track) === trackIdentity(item.track)) : null;
    const historicalTrack = Number(item.trackYear) === 2026 || /NAVI (?:통합 기준|전형 비교)/.test(String(item.source || ''));
    const minimumTarget = historicalTrack ? {...item,trackYear:2026,historicalDepartment:entry?.row?.[4] || item.department} : item;
    const minimumEvaluation = evidence?.minimumEvaluation || resolveMinimumLink({target:minimumTarget,data:data || {},student:effectiveStudent,identity:universityIdentityKey,evaluateMinimum:row=>evaluateNaviMinimum(row,effectiveStudent),ambiguousType:true}).evaluation;
    const recommendation = entry?.row ? recommendationForRow(entry.row) : null;
    return {
      stored: item, entry, admissionItem,
      missing: !entry, trackMissing: !admissionItem,
      support: supportBand(conversion?.value, cut),
      minimumEvaluation,
      minimumStatus: minimumEvaluation.status,
      recommendation,
      recommendationProgress: recommendationProgress(recommendation, studentSubjects),
      recommendationStatus: recommendationDisplayStatus,
      naviCaseCount: evidence?.naviCount ?? null,
      comparisonEvidence: evidence,
      schoolTrend: evidence?.school || schoolCaseTrend(caseRows, item.university, item.region, item.department, item.track || item.admissionType, true),
      schoolMatch: schoolCaseMatch(caseRows, item, entry?.row?.[4] || ""),
    };
  });
  }, [viewTab, supportPlan, enrichedWorkspaceIndex, cutoffBasis, conversion?.value, conversionGroup, caseRows, data, effectiveStudent, studentSubjects, recommendationDisplayStatus, recommendationForRow]);
  const resolvedCompareTray = useMemo(() => viewTab === "workspace" ? compareTray.map(item => {
    const entry = indexedEnrichedWorkspaceEntry(enrichedWorkspaceIndex, item);
    return { stored: item, entry: entry || null };
  }) : [], [viewTab, compareTray, enrichedWorkspaceIndex]);

  // 세션에서 복귀한 페이지 번호는 실제 검색 조건이 바뀔 때만 초기화합니다.
  const resultCriteria = useMemo(() => ({ connectionFocus, deferredQuery, regionFilters, fieldFilters, admissionFilters,
    minimumFilters, supportFilters, cutoffBasis, favoriteOnly, resultSort }),
    [connectionFocus, deferredQuery, regionFilters, fieldFilters, admissionFilters, minimumFilters, supportFilters, cutoffBasis, favoriteOnly, resultSort]);
  const previousCriteria = useRef(resultCriteria);
  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  useEffect(() => {
    if (previousCriteria.current !== resultCriteria) setPage(1);
    else if (data && !loading && !preparing) setPage(current => Math.min(current, pageCount));
    previousCriteria.current = resultCriteria;
  }, [resultCriteria, data, loading, preparing, pageCount]);
  const visible = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const resultUpdating = query !== deferredQuery || grade5 !== deferredGrade5;
  const canPrintResult = !!data && !loading && !viewPending && !resultUpdating && visible.length > 0;
  const resultPrintTitle = resultUpdating || viewPending ? "검색 결과를 확인하고 있습니다." : !visible.length ? "인쇄할 모집단위가 없습니다." : `현재 페이지 ${visible.length}건 인쇄·PDF 저장 (최대 ${PAGE_SIZE}개 모집단위)`;
  const resultInput = useRef(null);
  const clearResultQuery = () => {
    setQuery("");
    setPage(1);
    resultInput.current?.focus();
  };
  const clearResultFilters = () => {
    setConnectionFocus(null);
    setQuery("");
    setRegionFilters([]);
    setFieldFilters([]);
    setAdmissionFilters([]);
    setMinimumFilters([]);
    setSupportFilters([]);
    setFavoriteOnly(false);
    setPage(1);
  };
  const changePage = nextPage => setPage(Math.min(pageCount, Math.max(1, Number(nextPage) || 1)));
  // 성능 개선: 회차 이력·등급개선 시뮬레이션은 화면에 실제로 보이는 이 페이지의 12건에 대해서만
  // 계산합니다(전체 결과에 대해 계산하면 검색·필터를 바꿀 때마다 수천 건을 다시 계산해 느려집니다).
  const visibleWithSimulation = useMemo(() => visible.map(entry => {
    const { row, minimums, minimumEvaluations } = entry;
    const recommendation = recommendationForRow(row);
    const minimumHistories = minimums.map(item => {
      if (!(selectedStudent?.availableMockExams?.length > 1)) return null;
      return minimumHistorySummary(item, effectiveStudent, selectedStudent.availableMockExams);
    });
    const minimumImprovements = minimums.map((item, idx) => {
      if (minimumEvaluations[idx]?.status !== "unsatisfied") return null;
      return minimumImprovementAdvice(item, effectiveStudent);
    });
    return { ...entry, recommendation, minimumHistories, minimumImprovements, recommendationProgress: recommendationProgress(recommendation, studentSubjects) };
  }), [visible, effectiveStudent, selectedStudent?.availableMockExams, studentSubjects, recommendationForRow]);
  const visibleResultRows = useMemo(() => visibleWithSimulation.map(entry => ({
    ...entry,
    schoolTrend: schoolCaseTrend(caseRows, entry.row[3], entry.row[1], entry.row[5]),
  })), [visibleWithSimulation, caseRows]);
  const activeFilterLabels = [
    connectionFocus?.university ? `${connectionFocus.source || "연결"}: ${connectionFocus.university}${connectionFocus.department ? ` · ${connectionFocus.department}${connectionFocusDepartmentMatched ? "" : " (학과명 불일치 → 대학 전체)"}` : ""}` : "",
    deferredQuery ? `검색: ${deferredQuery}` : "",
    regionFilters.length ? `지역: ${regionFilters.join(" · ")}` : "",
    fieldFilters.length ? `계열: ${fieldFilters.join(" · ")}` : "",
    admissionFilters.length ? `전형: ${admissionFilters.join(" · ")}` : "",
    minimumFilters.length ? `수능최저: ${minimumFilters.join(" · ")}` : "",
    favoriteOnly ? "즐겨찾기만" : "",
  ].filter(Boolean);
  const appliedConditions = [...activeFilterLabels, ...supportFilters].join(" · ");
  const supportFilterDisabled = (admissionFilters.length === 1 && admissionFilters[0] === "정시") || conversion?.value == null;

  useEffect(() => {
    if (data && !loading && supportFilterDisabled && supportFilters.length) setSupportFilters([]);
  }, [data, loading, supportFilterDisabled, supportFilters.length]);

  // 모집단위 상세로 잠시 이동할 때 체크한 대학을 유지하고, 판정 조건이 바뀌면 다시 선택합니다.
  const listingCompare = useCollegeCompare(`${selectedStudent?.sid}:${cutoffBasis}:${conversion?.value}:${JSON.stringify(effectiveStudent?.latestMockGrades || null)}`);


  if (loading || dataLoadError || preparing) return <LoadState title="수시 NAVI" error={!loading && dataLoadError} onRetry={()=>setDataReload(value=>value+1)}/>;

  return (
    <section className="nv-main" style={ui.root} aria-busy={viewPending}>
      <style>{betaCss}</style>
      {/* 2번 요청: 왼쪽 소개 글이 자기 내용만큼만 폭을 차지하고 늘어나지 않아서, space-between이
          가운데에 큰 빈 공간을 만들고 있었습니다. 왼쪽 블록에 flex:1을 줘서 남는 폭을 항상 채우게
          하고, 오른쪽 버튼·통계 묶음은 줄바꿈 없이 한 덩어리로 붙어 다니게 고정합니다. */}
      <div className="susi-beta-hero" style={ui.hero}>
        <div style={ui.heroIntro}><div style={ui.heroEyebrow}><Sparkles size={14} /> 경기도교육청 교사용 자료 기반 · 독립 시험 운영</div><h2 style={ui.heroTitle}>{isNewUi() ? <><ToolMark tool="susiNaviBeta"/>NAVI 분석 <span>2027 Beta</span></> : <>2027 수시NAVI <span>Beta</span></>}</h2><p style={ui.heroText}>경기도교육청 통합 자료를 기반으로 대학·모집단위, 전년도 입시결과와 NAVI 통합 사례를 조회합니다.</p></div>
        <div className="kd-support-plan-entry-actions" style={ui.heroActions}><SupportPlanButton onClick={() => navigateViewTab("workspace")} count={workspaceLoadError ? null : supportPlan.length}/>{data && <div style={ui.heroStats}><b>{(data.stats?.universities ?? detailUniversities.length).toLocaleString()}개 대학</b><span>{(data.stats?.records ?? enriched.length).toLocaleString()}개 모집단위</span><small>자료 기준 {data.source?.sourceDate || "확인 필요"}</small></div>}</div>
      </div>
      <CollegeFold graphite={isNewUi()} short="시험 운영 안내" label="시험 운영 · 2027 모집단위와 2026 입시결과를 연결한 참고자료입니다.">
      <div className="susi-beta-beta-notice" style={ui.betaNotice}><AlertTriangle size={15} /><div><b>시험 운영 기능입니다.</b><span>2027 모집단위와 2026 입시결과를 연결한 참고자료입니다.<br/>2024–2026 광덕고 대입 결과 탭과는 별도의 데이터베이스이며, 광덕고 사례에는 영향을 주지 않습니다.</span>{data && !data.caseStats?.length && <strong>NAVI 통합 사례 분포·2028 변화 자료를 사용하려면 관리자에서 최신 원본 파일을 다시 분석·반영해주세요.</strong>}</div></div>
      </CollegeFold>
      {recommendationDisplayStatus === "loading" && <div style={ui.optionalLoadNotice}><Loader2 className="spin" size={13}/>대학별 권장과목은 백그라운드에서 추가 연결 중입니다. 대학 검색과 최저 판정은 바로 사용할 수 있습니다.</div>}
      {recommendationDisplayStatus === "error" && <div style={{...ui.optionalLoadNotice,...ui.optionalLoadError}}><AlertTriangle size={13}/>권장과목 추가자료만 불러오지 못했습니다. 다른 NAVI 기능은 정상적으로 사용할 수 있습니다.<button type="button" onClick={()=>setRecommendedReload(value=>value+1)}>권장과목 다시 연결</button></div>}

      {!data && viewTab !== "workspace" ? <>{!isNewUi() && <SupportPlanButton onClick={() => navigateViewTab("workspace")} count={supportPlan.length}/>}<EmptyData isAdmin={isAdmin} onOpenData={onOpenData} onPlan={() => navigateViewTab("workspace")} planCount={supportPlan.length}/></> : <>
        <div className="susi-beta-view-toolbar" style={ui.viewToolbar}>
          <div className="susi-beta-view-tabs ac-steps" style={ui.viewTabs} role="tablist" aria-label="수시NAVI 화면 구분">
            <button type="button" role="tab" aria-selected={viewTab === "search"} onClick={() => navigateViewTab("search")} style={{ ...ui.viewTab, ...(viewTab === "search" ? ui.viewTabActive : {}) }}><span>1</span><b>기준 설정</b><small>환산·검색 조건</small></button>
            <button type="button" role="tab" aria-selected={viewTab === "results"} onClick={() => navigateViewTab("results")} style={{ ...ui.viewTab, ...(viewTab === "results" ? ui.viewTabActive : {}) }}><span>2</span><b>대학 상세</b><small>{resultUpdating ? "검색 중…" : `${filtered.length.toLocaleString()}개 모집단위`}</small></button>
            <button type="button" role="tab" aria-selected={viewTab === "connection"} onClick={() => navigateViewTab("connection")} style={{ ...ui.viewTab, ...(viewTab === "connection" ? ui.viewTabActive : {}) }}><span>3</span><b>지원 연결</b><small>유사 대학 탐색</small></button>
            <button type="button" className="kd-support-plan-tab" role="tab" aria-selected={viewTab === "workspace"} onClick={() => navigateViewTab("workspace")} style={isNewUi() ? { ...ui.viewTab, ...(viewTab === "workspace" ? ui.viewTabActive : {}) } : { ...ui.viewTab, background: viewTab === "workspace" ? "#9a3412" : "#fff4e9", color: viewTab === "workspace" ? "#fff" : "#8a2e0e", borderColor: "#c36e3e" }}><span>4</span><b>수시 지원 구성</b><small>지원 {supportPlan.length}/6 · 비교 {compareTray.length}/5</small></button>
          </div>
          <div className="susi-beta-view-actions" style={ui.viewToolbarActions}>
            <span className="kdn-hide-new" style={ui.cutoffStatusChip}><small>현재 지원 판정 기준</small><b>{cutoffBasis}%컷</b></span>
            <button type="button" className={viewTab === "results" ? "" : "kdn-hide-new"}
              style={canPrintResult ? ui.printButton : { ...ui.printButton, opacity: 0.5, cursor: "not-allowed" }}
              title={resultPrintTitle} aria-label="현재 페이지 인쇄·PDF" disabled={!canPrintResult}
              onClick={() => {
                if (!canPrintResult) return;
                triggerSectionPrint("kd-print-target-result");
                if (viewTab !== "results") navigateViewTab("results", { replace: true });
              }}><Printer size={16}/>인쇄·PDF <small>최대 {PAGE_SIZE}개</small></button>
          </div>
        </div>

        {workspaceLoadError && <div className="kd-plan-error" role="alert">{workspaceLoadError}<button type="button" onClick={() => setWorkspaceReload(value => value + 1)}>다시 불러오기</button></div>}
        {workspaceMessage && viewTab !== "workspace" && <div role="status" style={ui.workspaceMessage}>{workspaceMessage}</div>}
        <div className="susi-beta-consult-linkbar kdn-hide-new" style={ui.consultLinkBar}>
          <div style={ui.consultLinkCopy}><span style={ui.consultLinkEyebrow}>상담 연계</span><b>관심 대학 → NAVI 분석 → 지원 구성 → 상담 기록</b><small>저장한 관심 대학과 NAVI 분석 결과를 같은 학생 상담 흐름에서 이어서 확인합니다.</small></div>
          <div style={ui.consultLinkStats}><span><small>관심 대학</small><b>{favorites.length}</b></span><span><small>지원 구성</small><b>{supportPlan.length}/6</b></span><span><small>대학 비교</small><b>{compareTray.length}/5</b></span></div>
          <div style={ui.consultLinkActions}>{onOpenConsultation && <button type="button" style={ui.consultReturnButton} onClick={onOpenConsultation}>관심대학·상담으로</button>}</div>
        </div>

        {viewTab === "search" && <div className="susi-beta-tab-panel" style={ui.tabPanel}>
          <div className="susi-beta-criteria-guide kdn-hide-new" style={ui.tabGuide}><b>1단계 · 기준 설정</b><span><strong>학생의 5등급 내신을 9등급 기준으로 환산</strong>하고, 대학·지역·계열·전형 조건을 설정합니다.<br/><em>다음 단계에서 대학 상세 결과를 먼저 확인한 뒤 지원 연결 탐색으로 이어집니다.</em></span></div>
          {isNewUi() && searchStep === 2 && <div className="kdn-search-steps kdn-substeps ac-steps" role="tablist" aria-label="기준 설정 단계">
            {[[1, "환산 기준", `${conversion?.value != null ? Number(conversion.value).toFixed(2) : "-"} · ${conversionMethodLabel(conversionMethod, conversionGroup, true)}`], [2, "대학·모집단위 검색", `${filtered.length.toLocaleString()}건`]].map(([step, label, note]) => (
              <button key={step} type="button" role="tab" aria-selected={searchStep === step} onClick={() => setSearchStep(step)} className={searchStep === step ? "is-active" : ""}>
                <span>{step}</span><b>{label}</b><small>{note}</small>
              </button>
            ))}
          </div>}
          {isNewUi() && searchStep === 1 && <NaviCalculator data={data} selectedStudent={selectedStudent} effectiveStudent={effectiveStudent} onPickMock={setSelectedMockKey}
            grade5={grade5} setGrade5={setGrade5} method={conversionMethod} setMethod={setConversionMethod} group={conversionGroup} setGroup={setConversionGroup}
            conversion={conversion} manualGrade9={manualGrade9} setManualGrade9={setManualGrade9} onNext={() => setSearchStep(2)} />}
          {!isNewUi() && <div className="kdn-accent-panel" style={ui.converterPanel}>
            <div style={ui.sectionHeading}><div className="kdn-step-badge" style={ui.step}>1</div><div><b style={ui.sectionTitle}>5·9등급 환산 기준</b><span style={ui.sectionSub}>현재 방식과 통계 기반 방식을 비교해서 사용할 수 있습니다.</span></div></div>
            {selectedStudent?.sid && <div className="susi-beta-student-auto" style={ui.studentAutoBar}>
              <div style={ui.studentAutoIdentity}><span>선택 학생 자동 반영</span><b>{selectedStudent.sid} {selectedStudent.name || "학생"}</b></div>
              {nativeStudent ? <div style={ui.studentAutoGrade}><small>9등급제 전교과 평균</small><b>{selectedStudent.grade9?.toFixed(2) ?? "자료 없음"}</b></div> : <>
              <div style={ui.studentAutoGrade}><small>5등급제 {conversionMethod === "statistical" ? conversionGroup : "전교과"} 내신</small><b>{grade5 ? Number(grade5).toFixed(2) : "자료 없음"}</b></div>
              <p>{grade5 ? `학생 성적표의 등록 학기 ${conversionMethod === "statistical" ? conversionGroup : "전교과"} 평균을 불러왔습니다. 아래 입력값은 필요할 때 직접 수정할 수 있습니다.` : "선택 학생에게 해당 5등급제 내신 자료가 없어 수동 입력을 사용합니다."}</p>
              </>}
            </div>}
            {/* 3순위(모평 선택·시뮬레이션): 수능최저 판정에 쓸 모의고사 회차를 직접 고를 수 있습니다.
                회차마다 그 회차 성적만 통째로 사용하고, 서로 다른 회차의 과목별 최고 등급을 섞어 쓰지 않습니다. */}
            {selectedStudent?.sid && (selectedStudent.availableMockExams?.length > 1) && (
              <div className="kdn-mock-rounds" style={{ marginBottom: 12, padding: "11px 13px", border: "1px solid #d4deed", borderRadius: 12, background: "linear-gradient(135deg,#f7faff,#fbfcff)" }}>
                <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", marginBottom: 8 }}>
                  <span style={{ fontSize: 9.5, color: "#728097", fontWeight: 800 }}>수능최저 판정 기준 회차</span>
                  <b style={{ fontSize: 13, color: "#2b3f60" }}>{effectiveStudent?.latestMockLabel || "회차 선택"}</b>
                </div>
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 6 }}>
                  {selectedStudent.availableMockExams.map(exam => (
                    <button
                      key={exam.key}
                      type="button"
                      onClick={() => setSelectedMockKey(exam.key)}
                      style={{ ...ui.segmentBtn, ...(effectiveStudent?.latestMockKey === exam.key ? ui.segmentActive : {}) }}
                    >{exam.label}</button>
                  ))}
                </div>
                <p style={{ margin: 0, fontSize: 10.5, lineHeight: 1.5, color: "#6d7889" }}>여러 회차 중 하나를 고르면 아래 대학 상세 결과의 수능최저 판정이 그 회차 성적만으로 다시 계산됩니다.</p>
              </div>
            )}
            {!nativeStudent && <div className="susi-beta-converter-grid" style={ui.converterGrid}>
              <label style={ui.fieldLabel}><span>5등급제 내신</span><input type="number" min="1" max="5" step="0.01" value={grade5} onChange={event => setGrade5(event.target.value)} style={ui.input} /></label>
              <div style={ui.methodBox}><span style={ui.labelText}>환산 방식</span><div style={ui.segmented}>
                <button type="button" onClick={() => setConversionMethod("legacy")} style={{ ...ui.segmentBtn, ...(conversionMethod === "legacy" ? ui.segmentActive : {}) }}>기존 환산</button>
                <button type="button" onClick={() => setConversionMethod("statistical")} style={{ ...ui.segmentBtn, ...(conversionMethod === "statistical" ? ui.segmentActive : {}) }}>통계 기반 <small>Beta</small></button>
              </div></div>
              <label style={{ ...ui.fieldLabel, opacity: conversionMethod === "statistical" ? 1 : .5 }}><span>교과 조합</span><select value={conversionGroup} onChange={event => setConversionGroup(event.target.value)} disabled={conversionMethod !== "statistical"} style={ui.select}>{CONVERSION_GROUPS.map(value => <option key={value}>{value}</option>)}</select></label>
              <div style={ui.conversionResult}>
                <span style={ui.conversionLabel}>{conversionMethod === "legacy" ? "기존 9등급 환산" : "통계 환산 추정값"}</span>
                <b style={ui.conversionValue}>{conversion?.value != null ? Number(conversion.value).toFixed(2) : "-"}</b>
                <small style={ui.conversionHelp}>{conversionMethod === "statistical" ? `예상 범위 ${conversion?.range || "-"}` : "계산식 2×내신−1"}</small>
              </div>
            </div>}
            {conversionMethod === "statistical" && <div style={ui.statDisclaimer}>53,149명 일반고 학생 자료를 활용한 통계적 추정값입니다. 대학별 공식 환산등급이 아니며, 예상 범위와 함께 참고해야 합니다.</div>}
            {/* 2순위 핵심 발견: 대학별 실제 반영교과·학년별 비율·진로선택 처리 방식을 계산하는 엔진은
                아직 없습니다. "기존 환산"도 모든 대학에 똑같이 적용하는 공통 참고값이라는 점을
                통계 기반 방식과 똑같이 분명히 밝혀, 대학별 공식 값으로 오인하지 않게 합니다. */}
            {conversionMethod === "legacy" && <div style={ui.statDisclaimer}>모든 대학에 동일하게 적용하는 공통 참고 환산값입니다. 대학마다 실제 반영교과·학년별 비율·진로선택 처리 방식이 달라 이 값과 다를 수 있으니, 최종 지원 전 대학별 모집요강을 확인하세요.</div>}
            {isNewUi() && <div className="kdn-step-next"><span>환산값을 확인했다면 대학·모집단위 검색 조건을 설정하세요.</span><button type="button" onClick={() => setSearchStep(2)}>다음: 대학·모집단위 검색 ›</button></div>}
          </div>}

          {(!isNewUi() || searchStep === 2) && <div className="kdn-accent-panel" style={ui.searchPanel}>
            {isNewUi() && <button type="button" className="kdn-step-back" onClick={() => setSearchStep(1)}>‹ 이전: 환산 기준 ({conversion?.value != null ? Number(conversion.value).toFixed(2) : "-"})</button>}
            <div style={ui.sectionHeading}><div className="kdn-step-badge" style={ui.step}>2</div><div><b style={ui.sectionTitle}>대학·모집단위 검색</b><span style={ui.sectionSub}>검색 결과는 2027 모집단위와 2026 입시결과를 명확히 구분해 표시합니다.</span></div></div>
            <div className="susi-beta-filter-grid" style={ui.filterGrid}>
              <label className="susi-beta-query" style={ui.searchBox}><Search size={16} /><input value={query} onChange={event => setQuery(event.target.value)} placeholder="대학명·모집단위·전형명 검색" /></label>
              <MultiFilterSelect label="지역" values={regionFilters} onChange={setRegionFilters} options={regions} />
              <MultiFilterSelect label="계열" values={fieldFilters} onChange={setFieldFilters} options={fields} />
              <MultiFilterSelect label="전형" values={admissionFilters} onChange={setAdmissionFilters} options={["교과", "종합", "정시"]} />
              <MultiFilterSelect label="수능최저" values={minimumFilters} onChange={setMinimumFilters} options={["있음", "없음", "충족", "미충족"]} />
            </div>
            <div style={ui.searchSummaryRow}>
              <div style={ui.resultCount}><b>{filtered.length.toLocaleString()}건</b><span>현재 조건에 해당하는 모집단위</span></div>
              <div style={ui.searchSummaryTools}>
                <div style={ui.favoriteFilterWrap}>
                  <span style={ui.favoriteFilterLabel}>관심 모집단위</span>
                  <button type="button" disabled={!selectedStudent?.sid} onClick={() => setFavoriteOnly(value => !value)} style={{ ...ui.favoriteFilterBtn, ...(favoriteOnly ? ui.favoriteFilterActive : {}), ...(!selectedStudent?.sid ? ui.favoriteBtnDisabled : {}) }}><Star size={14} fill={favoriteOnly ? "currentColor" : "none"}/>{favoriteOnly ? "즐겨찾기만 보는 중" : "즐겨찾기만"}</button>
                </div>
                <button type="button" style={ui.goResultButton} onClick={() => { setConnectionFocus(null); setPage(1); navigateViewTab("results"); }}>다음: 대학 상세 {filtered.length.toLocaleString()}건 보기 ›</button>
                <button type="button" style={ui.directResultButton} onClick={() => { setConnectionMode("grade"); navigateViewTab("connection"); }}>지원 연결 바로가기</button>
              </div>
            </div>
            <div className="susi-beta-support-filter" style={ui.supportFilterRow}>
              <div style={ui.supportFilterTop}>
                <div style={ui.supportFilterHeading}>
                  <span style={ui.supportFilterEyebrow}>지원 구간 다중 필터</span>
                  <b style={ui.supportFilterOneLine}>
                    <span>비교 기준: <em>{conversionMethodLabel(conversionMethod, conversionGroup)}</em> {conversion?.value != null ? Number(conversion.value).toFixed(2) : "-"}</span>
                    <span>{admissionFilters.length === 1 && admissionFilters[0] === "정시" ? <em>정시만 선택 중 · 지원구간 필터는 수시 교과·종합 전형에만 적용됩니다.</em> : conversion?.value == null ? <em>학생 환산등급을 입력하면 지원구간 필터를 사용할 수 있습니다.</em> : <><em>합격자 {cutoffBasis}%컷</em> 기준 · 여러 구간을 동시에 선택하면 합집합으로 조회합니다.</>}</span>
                  </b>
                </div>
                {!nativeStudent && <div style={ui.globalConversionControls} aria-label="검색 전체 환산 방식">
                  <button type="button" onClick={() => setConversionMethod("legacy")} style={{ ...ui.globalConversionBtn, ...(conversionMethod === "legacy" ? ui.globalConversionActive : {}) }}>기존 환산</button>
                  <button type="button" onClick={() => setConversionMethod("statistical")} style={{ ...ui.globalConversionBtn, ...(conversionMethod === "statistical" ? ui.globalConversionActive : {}) }}>통계 기반 Beta</button>
                  {conversionMethod === "statistical" && <select value={conversionGroup} onChange={event => setConversionGroup(event.target.value)} style={ui.globalConversionSelect}>{CONVERSION_GROUPS.map(value => <option key={value}>{value}</option>)}</select>}
                </div>}
              </div>
              <div style={ui.supportFilterControls}>
                <div style={ui.cutoffBasisToggle} aria-label="지원 구간 비교 기준">
                  <button type="button" aria-pressed={cutoffBasis === "50"} onClick={() => setCutoffBasis("50")} style={{ ...ui.cutoffBasisBtn, ...(cutoffBasis === "50" ? ui.cutoffBasisActive : {}) }}><b>50%컷</b><small>{cutoffBasis === "50" ? "✓ 현재 판정 기준" : "판정 기준으로 선택"}</small></button>
                  <button type="button" aria-pressed={cutoffBasis === "70"} onClick={() => setCutoffBasis("70")} style={{ ...ui.cutoffBasisBtn, ...(cutoffBasis === "70" ? ui.cutoffBasisActive : {}) }}><b>70%컷</b><small>{cutoffBasis === "70" ? "✓ 현재 판정 기준" : "판정 기준으로 선택"}</small></button>
                </div>
                <div style={ui.supportLegend}>
                  <button type="button" aria-pressed={!supportFilters.length} onClick={() => setSupportFilters([])} style={{ ...ui.supportFilterBtn, ...(!supportFilters.length ? ui.supportFilterBtnActive : {}) }}>전체</button>
                  {Object.entries(SUPPORT_META).map(([label, meta]) => {
                    const active = supportFilters.includes(label);
                    return <button
                      type="button"
                      key={label}
                      aria-pressed={active}
                      disabled={supportFilterDisabled}
                      onClick={() => setSupportFilters(current => current.includes(label) ? current.filter(value => value !== label) : [...current, label])}
                      style={{
                        ...ui.supportLegendItem,
                        ...(active ? ui.supportSelected : {}),
                        ...(supportFilterDisabled ? { opacity: .42, cursor: "not-allowed" } : {}),
                        color: active ? "#fff" : meta.color,
                        background: active ? meta.color : meta.background,
                        borderColor: active ? meta.color : meta.border,
                        boxShadow: active ? `0 4px 11px ${meta.color}33` : "none",
                      }}
                    ><b>{label}</b><small>{meta.detail}</small></button>;
                  })}
                </div>
              </div>
            </div>
            <div className="kdn-hide-new" style={ui.searchWorkflowFooter}>
              <span style={ui.workflowCopy}><b>다음 단계</b><em>먼저 대학별 모집단위와 전형 정보를 확인한 뒤, 필요한 대학을 기준으로 유사 지원군을 탐색할 수 있습니다.</em></span>
              <button type="button" style={ui.workflowNextButton} onClick={() => { setConnectionFocus(null); setPage(1); navigateViewTab("results"); }}>대학 상세 결과 보기 ›</button>
            </div>
          </div>}
        </div>}

        {viewTab === "connection" && <div className="susi-beta-tab-panel" style={ui.tabPanel}>
          <div className="kdn-hide-new" style={ui.tabGuide}><b>대학 상세 다음 단계</b><span>대학 상세에서 확인한 모집단위를 바탕으로 <strong>내 성적대 전체 후보</strong> 또는 <strong>선택 대학과 비슷한 대학</strong>을 찾습니다. 실제 동일 학생의 복수지원 기록이 아니라 대학 공개 컷과 NAVI 통합 사례 통계를 연결한 탐색 결과입니다.</span></div>
          {data?.caseStats?.length > 0 && <div style={ui.caseStatsGuide}><AlertTriangle size={14}/><span>
            <b>NAVI 사례는 대학·전형·계열별 지원 건수입니다.</b> 광덕고 지원·합격 건수와 별도로 집계합니다.
          </span></div>}
          <SupportConnectionExplorer
            mode={connectionMode}
            onModeChange={setConnectionMode}
            range={connectionRange}
            onRangeChange={setConnectionRange}
            university={connectionUniversity}
            onUniversityChange={setConnectionUniversity}
            universities={connectionUniversities}
            resultSet={connectionResults}
            convertedGrade={conversion?.value}
            cutoffBasis={cutoffBasis}
            conversionGroup={conversionGroup}
            conversionMethod={conversionMethod}
            favorites={favorites}
            caseRows={caseRows}
            favoriteEnabled={Boolean(selectedStudent?.sid && onToggleFavorite)}
            onToggleFavorite={onToggleFavorite}
            onOpenCases={onOpenCases}
            onAddSupportPlan={addSupportPlanItem}
            supportPlan={supportPlan}
            onOpenWorkspace={() => navigateViewTab("workspace")}
            onBack={() => goBackWithinNavi("results")}
            onOpenUniversity={item => {
              setConnectionFocus({
                university: item.university,
                region: item.region || "",
                department: item.integratedScope ? "" : (item.originalDepartment || item.department),
                admissionType: item.admissionType || "",
                source: "지원 연결 탐색",
              });
              setQuery("");
              setRegionFilters([]);
              setFieldFilters([]);
              setAdmissionFilters([]);
              setMinimumFilters([]);
              setSupportFilters([]);
              setFavoriteOnly(false);
              setPage(1);
              navigateViewTab("results");
            }}
          />
        </div>}

        {viewTab === "results" && <div className="susi-beta-tab-panel ln-navi-results" style={ui.tabPanel}>
          <CollegeFold graphite={isNewUi()} short={`기준 · 환산 ${conversion?.value == null ? "미설정" : Number(conversion.value).toFixed(2)}`} label={`기준·출처 · 환산 ${conversion?.value == null ? "미설정" : Number(conversion.value).toFixed(2)}`}>
          <div className="susi-beta-result-context" style={ui.resultContextGuide}>
            <div style={ui.resultContextMain}>
              <div className="susi-beta-result-headline" style={ui.resultHeadlineRow}>
                <div style={ui.resultCountHero}>
                  <span style={ui.resultMetricLabel}>대학 상세 결과</span>
                  <b style={ui.resultMetricValue}>{resultUpdating ? "…" : filtered.length.toLocaleString()}<em style={ui.resultCountUnit}>건</em></b>
                </div>
                <div className="susi-beta-current-grade" style={ui.currentGradeHero}>
                  <span style={ui.currentGradeLabel}>현재 학생 내신</span>
                  <b style={ui.currentGradeValue}>{conversion?.value != null ? Number(conversion.value).toFixed(2) : "-"}</b>
                  <small style={ui.currentGradeHelp}>{!nativeStudent && <>9등급 환산 · 원등급 {grade5 || "-"} · </>}{conversionMethodLabel(conversionMethod, conversionGroup)} · {cutoffBasis}%컷 판정</small>
                </div>
              </div>
              <div className="susi-beta-result-description" style={ui.resultContextOneLine}>현재 검색·필터 조건에 맞는 2027 모집단위입니다. 자료 출처는 아래 <strong>‘자료 기준 안내’</strong>에서 확인할 수 있습니다.</div>
            </div>
            <div style={ui.resultContextActions}>
              <button type="button" style={ui.backToSearchButton} onClick={() => goBackWithinNavi("search")}>‹ 기준 설정 수정</button>
              {onOpenCases && <button type="button" style={ui.backToSearchButton} onClick={() => onOpenCases("", "", "")}>광덕고 대입결과 ›</button>}
              <button type="button" style={ui.resultConnectPrimary} onClick={() => { setConnectionMode("grade"); setConnectionUniversity(""); navigateViewTab("connection"); }}>현재 성적으로 지원 연결 찾기 ›</button>
            </div>
          </div>
          <details className="susi-beta-source-guide" style={ui.sourceGuideDetails}>
            <summary style={ui.sourceGuideSummary}><span><Database size={15}/><b>자료 기준 안내</b><small>NAVI 통합 데이터와 광덕고 별도 사례의 차이</small></span><ChevronDown size={16}/></summary>
            <div className="susi-beta-source-legend" style={ui.dataSourceLegend}>
              <div style={ui.naviSourceCard}><div style={ui.sourceCardCopy}><small>NAVI 통합 데이터</small><b>경기도교육청 제공 통합 자료</b><span>2027 모집단위, 2026 입시결과, NAVI 통합 지원사례 분포와 통합컷을 표시합니다.</span></div></div>
              <div style={ui.schoolSourceCard}><div style={ui.sourceCardCopy}><small>광덕고 별도 사례</small><b>2024–2026 우리 학교 실제 지원 결과</b><span>지원·합격·합격률과 세부전형별 현황을 별도로 표시합니다.</span></div>{onOpenCases && <button type="button" style={ui.sourceLegendLink} onClick={() => onOpenCases("", "", "")}>광덕고 대입 결과 탭 열기 ›</button>}</div>
            </div>
          </details>
          </CollegeFold>
          <div className="kdn-navi-toolbar" style={isNewUi() ? undefined : { display: "contents" }}>
          <CollegeFold graphite={isNewUi()} short={`필터·정렬 ${activeFilterLabels.length+supportFilters.length} · ${cutoffBasis}%`} label={`필터·정렬 · ${activeFilterLabels.length+supportFilters.length}개 조건`}>
          <div className="susi-beta-result-controls" style={ui.resultControlPanel}>
            <div style={ui.resultControlHeading}><b>결과 필터·정렬</b><span>이 화면에서도 조건을 바로 조정할 수 있습니다. 복수 선택 필터는 같은 항목 안에서 OR로 적용됩니다.</span></div>
            <div style={ui.resultControlGrid}>
              <MultiFilterSelect compact label="지역" values={regionFilters} onChange={setRegionFilters} options={regions}/>
              <MultiFilterSelect compact label="계열" values={fieldFilters} onChange={setFieldFilters} options={fields}/>
              <MultiFilterSelect compact label="전형" values={admissionFilters} onChange={setAdmissionFilters} options={["교과", "종합", "정시"]}/>
              <MultiFilterSelect compact label="수능최저" values={minimumFilters} onChange={setMinimumFilters} options={["있음", "없음"]}/>
              <label className="susi-beta-sort-control" style={ui.resultSortControl}><span>정렬</span><b>{RESULT_SORT_LABELS[resultSort] || "기본 정렬"}</b><ChevronDown size={14}/><select aria-label="대학 상세 결과 정렬" value={resultSort} onChange={event => setResultSort(event.target.value)} style={ui.resultSortNative}><option value="default">기본 정렬</option><option value="cut50">50%컷 낮은순</option><option value="cut50Down">50%컷 높은순</option><option value="cut70">70%컷 낮은순</option><option value="cut70Down">70%컷 높은순</option><option value="supportUp">상향 → 하향</option><option value="supportDown">하향 → 상향</option></select></label>
            </div>
            {isNewUi() ? <SupportBandTiles counts={filtered.bandCounts} active={supportFilters} disabled={supportFilterDisabled} onToggle={label => setSupportFilters(current => current.includes(label) ? current.filter(value => value !== label) : [...current, label])} onReset={() => setSupportFilters([])} /> : <div style={ui.resultSupportQuick}><span>지원 구간</span>{Object.entries(SUPPORT_META).map(([label, meta]) => {
              const active = supportFilters.includes(label);
              return <button type="button" key={label} disabled={supportFilterDisabled} onClick={() => setSupportFilters(current => current.includes(label) ? current.filter(value => value !== label) : [...current, label])} style={{ ...ui.resultSupportQuickBtn, color: active ? "#fff" : meta.color, background: active ? meta.color : meta.background, borderColor: active ? meta.color : meta.border, opacity: supportFilterDisabled ? .42 : 1 }}>{label}</button>;
            })}<button type="button" onClick={() => setSupportFilters([])} style={ui.resultSupportReset}>전체</button></div>}
          </div>
          <div style={ui.resultFilterBar}>
            <div style={ui.activeFilterWrap}>
              <span style={ui.activeFilterLabel}>현재 적용 조건</span>
              {activeFilterLabels.map(label => <b key={label} style={ui.activeFilterChip}>{label}</b>)}
              {supportFilters.map(label => {
                const meta = SUPPORT_META[label];
                return <b key={`support-${label}`} style={{ ...ui.activeFilterChip, color: meta.color, background: meta.background, borderColor: meta.border }}>지원구간: {label}</b>;
              })}
              {!activeFilterLabels.length && !supportFilters.length && <b style={ui.activeFilterEmpty}>추가 필터 없음</b>}
              {(activeFilterLabels.length > 0 || supportFilters.length > 0) && <button type="button" style={ui.clearFilterButton} onClick={clearResultFilters}>필터 전체 해제</button>}
            </div>
            <div className="nv-fold-cut" style={ui.resultCutoffControl}>
              <span>판정 컷</span>
              <button type="button" aria-pressed={cutoffBasis === "50"} onClick={() => setCutoffBasis("50")} style={{ ...ui.resultCutoffButton, ...(cutoffBasis === "50" ? ui.resultCutoffActive : {}) }}>50%컷</button>
              <button type="button" aria-pressed={cutoffBasis === "70"} onClick={() => setCutoffBasis("70")} style={{ ...ui.resultCutoffButton, ...(cutoffBasis === "70" ? ui.resultCutoffActive : {}) }}>70%컷</button>
            </div>
          </div>
          </CollegeFold>
          <div className="susi-beta-detail-search" style={ui.detailSearchPanel}>
            <div style={ui.detailSearchHeading}><b>대학별 상세 조회</b><span>대학명·모집단위·전형명을 검색하거나 대학을 직접 선택하세요. 결과 수와 페이지가 즉시 갱신됩니다.</span></div>
            <label style={ui.detailSearchBox}><Search size={18}/><input ref={resultInput} aria-label="대학명·모집단위·전형 검색" value={query} onChange={event => { setQuery(event.target.value); setPage(1); }} placeholder="대학·학과·전형 검색" />{query && <button type="button" onClick={clearResultQuery} aria-label="검색어 지우기"><X size={15}/></button>}<strong role="status">{resultUpdating ? "검색 중…" : `${filtered.length.toLocaleString()}건`}</strong></label>
            <label style={ui.detailUniversitySelect}><span>대학 선택</span><select aria-label="대학 직접 선택" value={detailSelectedUniversity} onChange={event => {
              const name = event.target.value;
              setConnectionFocus(name ? { university: name, department: "", admissionType: "", source: "대학 직접 선택" } : null);
              setQuery("");
              setPage(1);
            }}><option value="">전체 대학</option>{detailUniversities.map(name => <option key={name} value={name}>{name}</option>)}</select></label>
          </div>
          </div>
          {isNewUi() && appliedConditions && <div className="nv-active-conditions no-print">
            <b>적용 조건</b><span title={appliedConditions}>{appliedConditions}</span>
            <button type="button" data-kdn-bare onClick={clearResultFilters}>필터 전체 해제</button>
          </div>}
          {connectionFocus?.department && !connectionFocusDepartmentMatched && <div style={ui.focusFallbackNotice}><AlertTriangle size={14}/><span>연결된 학과명 <b>{connectionFocus.department}</b>과 2027 모집단위명이 정확히 일치하지 않아, <strong>{connectionFocus.university} 대학 전체 모집단위</strong>를 표시합니다. 아래 목록에서 해당 학과를 다시 선택할 수 있습니다.</span></div>}
          <div style={ui.resultList}>
            {isNewUi() && <div className="kdn-view-switch" role="group" aria-label="결과 보기 방식">
              <span>보기</span>
              {[["list", "표"], ["grid", "카드"], ["card", "상세 카드"], ["map", "분포 지도"]].map(([value, label]) => <button key={value} type="button" data-kdn-bare aria-pressed={resultLayout === value} className={resultLayout === value ? "is-on" : ""} onClick={() => chooseLayout(value)}>{label}</button>)}
              <div className="nv-cut-choice" role="group" aria-label="지원 판정 기준">
                <span>판정 기준</span>
                {["50", "70"].map(key => <button key={key} type="button" data-kdn-bare aria-pressed={cutoffBasis === key} onClick={() => setCutoffBasis(key)}>{key}% 컷</button>)}
              </div>
            </div>}
            {isNewUi() && resultLayout === "card" && cardReturn && <div className="kdn-card-return" role="navigation" aria-label="이전 보기로 돌아가기">
              <button type="button" data-kdn-bare onClick={() => returnFromCard()}>‹ {cardReturn.layout === "grid" ? "카드" : cardReturn.layout === "map" ? "분포 지도" : "표"}로 돌아가기</button>
              <span>{cardReturn.label} 상세를 보는 중 · 돌아가면 보던 자리로 이동합니다</span>
            </div>}
            {resultUpdating ? <div className="nv-results-empty">검색 결과를 불러오고 있습니다.</div> : isNewUi() && resultLayout === "map" && filtered.length ? <NaviResultMap rows={filtered} convertedGrade={conversion?.value} cutoffBasis={cutoffBasis}
              isFavorite={isRowFavorite} favoriteEnabled={Boolean(selectedStudent?.sid && onToggleFavorite)} onToggleFavorite={onToggleFavorite} />
              : isNewUi() && resultLayout === "grid" && visibleResultRows.length ? <NaviResultGrid rows={visibleResultRows} convertedGrade={conversion?.value} cutoffBasis={cutoffBasis} onOpenCases={onOpenCases} onOpenCard={openCardFor} mockGrades={effectiveStudent?.latestMockGrades || null}
              isFavorite={isRowFavorite} favoriteEnabled={Boolean(selectedStudent?.sid && onToggleFavorite)} onToggleFavorite={onToggleFavorite} />
              : isNewUi() && resultLayout === "list" && visibleResultRows.length ? <NaviListing compare={listingCompare} resultSort={resultSort} onSort={setResultSort} round={effectiveStudent?.latestMockLabel} initialOpenKey={returnedKeyRef.current} rows={visibleResultRows} convertedGrade={conversion?.value} cutoffBasis={cutoffBasis} onOpenCases={onOpenCases} onOpenCard={openCardFor} mockGrades={effectiveStudent?.latestMockGrades || null}
              isFavorite={isRowFavorite} favoriteEnabled={Boolean(selectedStudent?.sid && onToggleFavorite)} onToggleFavorite={onToggleFavorite} />
              : (visibleResultRows.length ? visibleResultRows.map(({ row, minimums, minimumEvaluations, minimumHistories, minimumImprovements, courseRules, changes2028, schedules, caseStats, recommendation, recommendationProgress, schoolTrend }, index) => <ResultCard
              key={`${universityIdentityKey(row[3], row[1])}-${unitIdentityKey(row[5])}-${compactText(row[6] || "공통")}`}
              focused={focusCardKey === `${universityIdentityKey(row[3], row[1])}-${unitIdentityKey(row[5])}-${compactText(row[6] || "공통")}`}
              row={row}
              minimums={minimums}
              minimumEvaluations={minimumEvaluations}
              minimumHistories={minimumHistories}
              minimumImprovements={minimumImprovements}
              latestMockLabel={effectiveStudent?.latestMockLabel || ""}
              mockGrades={effectiveStudent?.latestMockGrades || null}
              courseRules={courseRules}
              changes2028={changes2028}
              schedules={schedules}
              caseStats={caseStats}
              recommendation={recommendation}
              recommendationStatus={recommendationDisplayStatus}
              recommendationProgress={recommendationProgress}
              studentSubjects={studentSubjects}
              schoolTrend={schoolTrend}
              conversionGroup={conversionGroup}
              convertedGrade={conversion?.value}
              cutoffBasis={cutoffBasis}
              favorite={isRowFavorite(row)}
              favoriteEnabled={Boolean(selectedStudent?.sid && onToggleFavorite)}
              onToggleFavorite={onToggleFavorite}
              onOpenCases={onOpenCases}
              onConnectUniversity={() => {
                setConnectionMode("university");
                setConnectionUniversity(row[3]);
                navigateViewTab("connection");
              }}
              onAddSupportPlan={addSupportPlanItem}
              supportPlan={supportPlan}
              onAddCompare={addCompareItem}
              compareTray={compareTray}
              onOpenWorkspace={() => navigateViewTab("workspace")}
            />) : <div className="nv-results-empty">
              <strong>조건에 맞는 모집단위가 없습니다.</strong>
              <span>검색 결과가 있을 때 인쇄하거나 PDF로 저장할 수 있습니다.</span>
              {query.trim() ? <button type="button" onClick={clearResultQuery}>검색어 지우고 다시 보기</button> :
                (activeFilterLabels.length > 0 || supportFilters.length > 0) && <button type="button" onClick={clearResultFilters}>필터 전체 해제</button>}
            </div>)}
          </div>
          {!resultUpdating && pageCount > 1 && !(isNewUi() && resultLayout === "map") && <Pagination page={page} pageCount={pageCount} onChange={changePage} />}
          <div className="nv-results-next" style={ui.resultWorkflowFooter}>
            <div style={ui.guideCopy}><b>대학 정보를 확인했나요?</b><span>현재 성적 전체 후보를 조회하거나, 각 대학 카드의 버튼으로 특정 대학과 비슷한 대학을 찾을 수 있습니다.</span></div>
            <button type="button" style={ui.resultConnectPrimary} onClick={() => { setConnectionMode("grade"); setConnectionUniversity(""); navigateViewTab("connection"); }}>다음: 지원 연결 탐색 ›</button>
          </div>
        </div>}

        {viewTab === "workspace" && <SupportDecisionWorkspace
          selectedStudent={effectiveStudent}
          convertedGrade={conversion?.value}
          conversionMethod={conversionMethod}
          conversionGroup={conversionGroup}
          cutoffBasis={cutoffBasis}
          planItems={resolvedSupportPlan}
          compareItems={resolvedCompareTray}
          favoriteCount={favorites.length}
          onOpenCases={onOpenCases}
          onRemovePlan={removeSupportPlanItem}
          onRemoveCompare={removeCompareItem}
          onAddPlan={addSupportPlanItem}
          onGoResults={() => navigateViewTab("results")}
          onGoConnection={() => navigateViewTab("connection")}
          onOpenConsultation={onOpenConsultation}
          workspaceBusy={workspaceBusy || workspaceLoading || Boolean(workspaceLoadError)}
          workspaceLoading={workspaceLoading}
          workspaceLoadError={workspaceLoadError}
          data={data}
          workspaceMessage={workspaceMessage}
          recommendedData={recommendedData}
          caseRows={caseRows}
        />}

        <PrintResultSheet
          rows={resultUpdating ? [] : visible}
          page={page}
          total={filtered.length}
          conversionMethod={conversionMethod}
          conversionGroup={conversionGroup}
          convertedGrade={conversion?.value}
          cutoffBasis={cutoffBasis}
          criteria={[...activeFilterLabels, ...supportFilters.map(label => `지원구간: ${label}`), RESULT_SORT_LABELS[resultSort]].filter(Boolean)}
        />
      </>}
    </section>
  );
}

function Pagination({ page, pageCount, onChange }) {
  const start = Math.max(1, Math.min(page - 2, pageCount - 4));
  const pages = Array.from({ length: Math.min(5, pageCount) }, (_, index) => start + index);
  return <nav style={ui.pagination} aria-label="검색 결과 페이지 이동">
    <button type="button" style={ui.pageIconBtn} disabled={page <= 1} onClick={() => onChange(1)} title="첫 페이지"><ChevronsLeft size={15}/></button>
    <button type="button" style={ui.pageNavBtn} disabled={page <= 1} onClick={() => onChange(page - 1)}><ChevronLeft size={15}/>이전</button>
    <div style={ui.pageNumbers}>
      {pages.map(value => <button type="button" key={value} aria-current={value === page ? "page" : undefined} onClick={() => onChange(value)} style={{ ...ui.pageNumberBtn, ...(value === page ? ui.pageNumberActive : {}) }}>{value}</button>)}
    </div>
    <span style={ui.pageStatus}><b>{page}</b><i>/</i>{pageCount}</span>
    <button type="button" style={ui.pageNavBtn} disabled={page >= pageCount} onClick={() => onChange(page + 1)}>다음<ChevronRight size={15}/></button>
    <button type="button" style={ui.pageIconBtn} disabled={page >= pageCount} onClick={() => onChange(pageCount)} title="마지막 페이지"><ChevronsRight size={15}/></button>
  </nav>;
}

function FilterSelect({ label, value, onChange, options }) {
  return <label style={ui.filterLabel}><span>{label}</span><select value={value} onChange={event => onChange(event.target.value)}>{options.map(option => <option key={option}>{option}</option>)}</select></label>;
}

function MultiFilterSelect({ label, values = [], onChange, options = [], compact = false }) {
  const selected = Array.isArray(values) ? values : [];
  const toggle = option => onChange(selected.includes(option) ? selected.filter(value => value !== option) : [...selected, option]);
  const summary = selected.length ? (selected.length <= 2 ? selected.join(" · ") : `${selected.slice(0, 2).join(" · ")} 외 ${selected.length - 2}`) : "전체";
  return <details className="susi-beta-multi-filter" style={{ ...ui.multiFilter, ...(compact ? ui.multiFilterCompact : {}) }}>
    <summary style={ui.multiFilterSummary}><span>{label}</span><b title={selected.join(", ")}>{summary}</b><ChevronDown size={14}/></summary>
    <div style={ui.multiFilterMenu}>
      <button type="button" data-kdn-bare onClick={() => onChange([])} style={{ ...ui.multiFilterOption, ...(!selected.length ? ui.multiFilterOptionActive : {}) }}><span>전체</span>{!selected.length && <b>✓</b>}</button>
      {options.map(option => {
        const active = selected.includes(option);
        return <button type="button" data-kdn-bare key={option} onClick={() => toggle(option)} style={{ ...ui.multiFilterOption, ...(active ? ui.multiFilterOptionActive : {}) }}><span>{option}</span>{active && <b>✓</b>}</button>;
      })}
      {!!selected.length && <button type="button" onClick={() => onChange([])} style={ui.multiFilterClear}>선택 초기화</button>}
    </div>
  </details>;
}

function SupportConnectionExplorer({
  mode,
  onModeChange,
  range,
  onRangeChange,
  university,
  onUniversityChange,
  universities,
  resultSet,
  convertedGrade,
  cutoffBasis,
  conversionGroup,
  conversionMethod,
  favorites = [],
  caseRows = [],
  favoriteEnabled,
  onToggleFavorite,
  onOpenCases,
  onOpenUniversity,
  onAddSupportPlan,
  supportPlan = [],
  onOpenWorkspace,
  onBack,
}) {
  const gradeReady = validGrade(convertedGrade) != null;
  // 2차 기준: 성적대로 찾은 후보를 계열(학과)이나 지역으로 묶어 보고, 칩으로 골라 좁힙니다.
  const [secondary, setSecondaryState] = useState(() => { try { const saved = localStorage.getItem("kd_navi_conn_secondary"); return ["field", "region"].includes(saved) ? saved : "none"; } catch { return "none"; } });
  const [secondaryPicks, setSecondaryPicks] = useState([]);
  const setSecondary = next => { setSecondaryState(next); setSecondaryPicks([]); try { localStorage.setItem("kd_navi_conn_secondary", next); } catch { /* 저장 실패는 무시 */ } };
  const secondaryOf = item => secondary === "field" ? (String(item.field || "").trim() || "공통") : secondary === "region" ? (String(item.region || "").trim() || "미지정") : "";
  const planItemOf = item => ({ university: item.university, region: item.region || "", department: item.originalDepartment || item.department, field: item.field, admissionType: item.admissionType, track: item.track || item.admissionType, trackYear: 2026, source: "NAVI 통합 기준" });
  const inPlan = item => supportPlan.some(value => supportPlanItemKey(value) === supportPlanItemKey(planItemOf(item)));
  const rawResults = resultSet?.allItems || resultSet?.items || [];
  const [displayMode, setDisplayMode] = useState("all");
  const [resultPage, setResultPage] = useState(1);
  const [selectedKey, setSelectedKey] = useState("");
  const [candidateQuery, setCandidateQuery] = useState("");
  const deferredCandidateQuery = useDeferredValue(candidateQuery);
  const [connectionBandFilters, setConnectionBandFilters] = useState([]);
  // 새 UI는 표가 기본(한 페이지 25줄), 카드 보기를 고를 수 있습니다.
  const [connectionView, setConnectionViewState] = useState(() => { try { return localStorage.getItem("kd_navi_conn_view") === "card" ? "card" : "table"; } catch { return "table"; } });
  const setConnectionView = next => { setConnectionViewState(next); setResultPage(1); try { localStorage.setItem("kd_navi_conn_view", next); } catch { /* 저장 실패는 무시 */ } };
  const tableView = isNewUi() && connectionView === "table";
  const pageSize = tableView ? 25 : CONNECTION_PAGE_SIZE;

  const rawBandCounts = useMemo(() => rawResults.reduce((acc, item) => {
    const label = gradeReady ? supportBand(convertedGrade, item.referenceCut)?.label : null;
    if (label) acc[label] = (acc[label] || 0) + 1;
    return acc;
  }, {}), [rawResults, gradeReady, convertedGrade]);
  const allResults = useMemo(() => {
    if (!connectionBandFilters.length || !gradeReady) return rawResults;
    return rawResults.filter(item => connectionBandFilters.includes(supportBand(convertedGrade, item.referenceCut)?.label));
  }, [rawResults, connectionBandFilters, gradeReady, convertedGrade]);
  const total = allResults.length;
  const connectionStats = useMemo(() => {
    let exact = 0, filteredOfficial = 0;
    const cuts = new Set();
    allResults.forEach(item => {
      if (Math.abs(Number(item.difference ?? item.linkDifference ?? 99)) < .005) exact += 1;
      if (item.officialCut != null) filteredOfficial += 1;
      cuts.add(Number(item.referenceCut).toFixed(2));
    });
    return { exact, distinctCuts: cuts.size, filteredOfficial, filteredIntegrated: allResults.length - filteredOfficial };
  }, [allResults]);
  const { exact, distinctCuts, filteredOfficial, filteredIntegrated } = connectionStats;

  useEffect(() => {
    setResultPage(1);
    setSelectedKey("");
    setCandidateQuery("");
  }, [mode, range, university, cutoffBasis, conversionMethod, conversionGroup]);
  useEffect(() => { setResultPage(1); setSelectedKey(""); }, [connectionBandFilters]);
  useEffect(() => { if (!gradeReady && connectionBandFilters.length) setConnectionBandFilters([]); }, [gradeReady, connectionBandFilters.length]);

  const queriedResults = useMemo(() => {
    const needle = compactText(deferredCandidateQuery);
    if (!needle) return allResults;
    return allResults.filter(item => compactText(`${item.university} ${item.department} ${item.originalDepartment || ""} ${item.field} ${item.track} ${item.admissionType}`).includes(needle));
  }, [allResults, deferredCandidateQuery]);
  const secondaryCounts = useMemo(() => {
    if (secondary === "none") return [];
    const counts = new Map();
    queriedResults.forEach(item => { const value = secondaryOf(item); counts.set(value, (counts.get(value) || 0) + 1); });
    return Array.from(counts, ([value, count]) => ({ value, count })).sort((a, b) => b.count - a.count || a.value.localeCompare(b.value, "ko"));
  }, [queriedResults, secondary]); // eslint-disable-line react-hooks/exhaustive-deps
  const searchedResults = useMemo(() => {
    if (secondary === "none") return queriedResults;
    const picked = secondaryPicks.length ? queriedResults.filter(item => secondaryPicks.includes(secondaryOf(item))) : queriedResults;
    // 고른 게 없으면 묶음(많은 순)대로, 묶음 안에서는 원래 순서(성적 차이 순)를 지킵니다.
    const rank = new Map(secondaryCounts.map((entry, index) => [entry.value, index]));
    return picked.map((item, index) => ({ item, index })).sort((a, b) => (rank.get(secondaryOf(a.item)) ?? 999) - (rank.get(secondaryOf(b.item)) ?? 999) || a.index - b.index).map(entry => entry.item);
  }, [queriedResults, secondary, secondaryPicks, secondaryCounts]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setResultPage(1); }, [secondary, secondaryPicks]);
  const resultPageCount = Math.max(1, Math.ceil(searchedResults.length / pageSize));
  const compactResults = useMemo(() => representativeConnectionResults(searchedResults, CONNECTION_PAGE_SIZE, mode), [searchedResults, mode]);
  const summaryBandCounts = useMemo(() => compactResults.reduce((acc, item) => { const label = connectionSupportBand(item); acc[label] = (acc[label] || 0) + 1; return acc; }, {}), [compactResults]);
  const results = useMemo(() => displayMode === "all"
    ? searchedResults.slice((resultPage - 1) * pageSize, resultPage * pageSize)
    : compactResults, [displayMode, searchedResults, resultPage, compactResults, pageSize]);
  const renderedResults = useMemo(() => results.map(item => ({
    item,
    trend: schoolCaseTrend(caseRows, item.university, item.region, item.integratedScope ? "" : (item.originalDepartment || item.department), item.admissionType),
  })), [results, caseRows]);
  const selectedItem = useMemo(() => searchedResults.find(item => item.key === selectedKey) || allResults.find(item => item.key === selectedKey) || null, [searchedResults, allResults, selectedKey]);
  const setMode = next => {
    setDisplayMode(next);
    setResultPage(1);
  };

  if (isNewUi()) {
    const methodLabel = conversionMethod === "statistical" ? `통계 Beta · ${conversionGroup}` : conversionMethod === "manual" ? "직접 입력" : conversionMethod === "native" ? "9등급제 원등급" : "기존 2×내신−1 · 전교과";
    const emptyText = mode === "grade" && !gradeReady ? "5등급 내신을 입력하거나 학생을 선택하면 성적대 연결 결과가 표시됩니다." : mode === "university" && !university ? "기준 대학을 고르면 비슷한 대학이 표시됩니다." : connectionBandFilters.length ? "선택한 지원구간에 맞는 후보가 없습니다. 지원구간 선택을 줄여 보세요." : "조건에 맞는 후보가 없습니다. 허용할 컷 차이를 넓혀 보세요.";
    const openCases = item => onOpenCases?.(item.university, item.integratedScope ? "" : (item.originalDepartment || item.department), item.admissionType || "");
    return <section className="kdn-conn">
      <header className="kdn-conn-head">
        <b>지원 연결 탐색</b>
        <button type="button" className="kdn-conn-ghost" onClick={onBack}>‹ 대학 상세로</button>
      </header>
      <div className="kdn-conn-bar">
        <div className="kdn-conn-seg" role="tablist" aria-label="지원 연결 탐색 방식">
          <button type="button" role="tab" aria-selected={mode === "grade"} className={mode === "grade" ? "is-on" : ""} onClick={() => onModeChange("grade")}>내 성적으로 찾기</button>
          <button type="button" role="tab" aria-selected={mode === "university"} className={mode === "university" ? "is-on" : ""} onClick={() => onModeChange("university")}>비슷한 대학 찾기</button>
        </div>
        {mode === "grade"
          ? <div className="kdn-conn-crit"><span><small>학생 9등급</small><b>{gradeReady ? Number(convertedGrade).toFixed(2) : "입력 필요"}</b></span><span><small>비교 컷</small><b>{cutoffBasis}%컷</b></span><span><small>환산</small><b className="sm">{methodLabel}</b></span></div>
          : <label className="kdn-conn-field"><small>기준 대학</small><select value={university} onChange={event => onUniversityChange(event.target.value)}><option value="">대학 선택</option>{universities.map(name => <option key={name} value={name}>{name}</option>)}</select></label>}
        <label className="kdn-conn-field"><small>허용 컷 차이</small><select value={range} onChange={event => onRangeChange(event.target.value)}><option value="0.20">±0.20</option><option value="0.30">±0.30</option><option value="0.50">±0.50</option><option value="0.80">±0.80</option></select></label>
        <div className="kdn-conn-total"><small>후보</small><b>{total.toLocaleString()}</b><span>건</span></div>
      </div>
      {mode === "grade" && <div className="kdn-conn-bands" aria-label="지원 구간 필터">
        <span className="lb">지원 구간</span>
        <div className="nv-band-options" role="group" aria-label="지원 구간 다중 선택">
          {Object.entries(SUPPORT_META).map(([label, meta]) => {
            const active = connectionBandFilters.includes(label);
            return <button type="button" data-kdn-bare key={label} data-nv-band={meta.key} disabled={!gradeReady}
              aria-pressed={active} onClick={() => setConnectionBandFilters(current => current.includes(label) ? current.filter(value => value !== label) : [...current, label])}>
              <span>{label}</span><b>{Number(rawBandCounts[label] || 0).toLocaleString()}</b>
            </button>;
          })}
        </div>
        {!!connectionBandFilters.length && <button type="button" className="kdn-conn-ghost" onClick={() => setConnectionBandFilters([])}>전체 보기</button>}
        <span className="kdn-conn-src">컷 출처 · 학과 공개 <b>{filteredOfficial.toLocaleString()}</b> · 계열 통합 <b>{filteredIntegrated.toLocaleString()}</b></span>
      </div>}
      {!!total && <div className="nv-candidate-tools">
      <div className="kdn-conn-second">
        <span className="lb">2차 기준</span>
        <div className="kdn-conn-seg sm" role="group" aria-label="지원 연결 2차 기준">{[["none", "성적만"], ["field", "계열별"], ["region", "지역별"]].map(([value, label]) => <button key={value} type="button" aria-pressed={secondary === value} className={secondary === value ? "is-on" : ""} onClick={() => setSecondary(value)}>{label}</button>)}</div>
        {secondary !== "none" && <div className="chips">{secondaryCounts.slice(0, 14).map(({ value, count }) => { const on = secondaryPicks.includes(value); return <button key={value} type="button" data-kdn-bare className={on ? "is-on" : ""} aria-pressed={on} onClick={() => setSecondaryPicks(current => current.includes(value) ? current.filter(entry => entry !== value) : [...current, value])}>{value}<small>{count}</small></button>; })}{secondaryPicks.length > 0 && <button type="button" data-kdn-bare className="clear" onClick={() => setSecondaryPicks([])}>선택 해제</button>}</div>}
      </div>
      <div className="kdn-conn-tools">
        <label className="kdn-conn-search"><Search size={16}/><input value={candidateQuery} onChange={event => { setCandidateQuery(event.target.value); setResultPage(1); }} placeholder="후보 안에서 대학·학과·전형 검색" />{candidateQuery && <button type="button" data-kdn-bare onClick={() => { setCandidateQuery(""); setResultPage(1); }} aria-label="검색어 지우기"><X size={14}/></button>}</label>
        <div className="kdn-conn-seg sm" role="group" aria-label="후보 표시 범위">
          <button type="button" aria-pressed={displayMode === "all"} className={displayMode === "all" ? "is-on" : ""} onClick={() => setMode("all")}>전체 {searchedResults.length.toLocaleString()}건</button>
          <button type="button" aria-pressed={displayMode === "representative"} className={displayMode === "representative" ? "is-on" : ""} onClick={() => setMode("representative")} title="대학이 겹치지 않게, 컷 차이·공개컷·지원 구간을 고르게 뽑은 12건">균형 요약 12건</button>
        </div>
        <div className="kdn-conn-seg sm" role="group" aria-label="후보 보기 방식">
          <button type="button" aria-pressed={connectionView === "table"} className={connectionView === "table" ? "is-on" : ""} onClick={() => setConnectionView("table")}>표</button>
          <button type="button" aria-pressed={connectionView === "card"} className={connectionView === "card" ? "is-on" : ""} onClick={() => setConnectionView("card")}>카드</button>
        </div>
      </div>
      </div>}
      {!results.length ? <div className="kdn-conn-empty">{emptyText}</div> : tableView ? <div className="kdn-case-table-wrap"><table className="kdn-case-table kdn-conn-table nv-connection-list" aria-label="지원 연결 후보">
        <thead><tr><th aria-label="관심"/><th>대학 · 모집단위</th><th>전형</th><th className="n">기준 컷</th><th className="n">{mode === "grade" ? "학생과 차이" : "기준대와 차이"}</th><th className="c">{mode === "grade" ? "지원 구간" : "비교 기준"}</th><th className="n">NAVI 사례</th><th>광덕고 지원 → 합격</th><th className="c">지원 구성</th><th aria-label="상세"/></tr></thead>
        <tbody>{renderedResults.map(({ item, trend }, rowIndex) => {
          const group = secondary !== "none" && displayMode === "all" ? secondaryOf(item) : "";
          const groupStart = group && (rowIndex === 0 || secondaryOf(renderedResults[rowIndex - 1].item) !== group);
          const groupCount = groupStart ? secondaryCounts.find(entry => entry.value === group)?.count : null;
          const diff = Number(mode === "grade" ? item.difference : item.linkDifference);
          const support = mode === "grade" ? supportBand(convertedGrade, item.referenceCut) : null;
          const favorite = favorites.some(value => favoriteMatchesConnection(value, item));
          const margin = mode === "grade" && gradeReady ? Number(item.referenceCut) - Number(convertedGrade) : null;
          const saved = inPlan(item);
          return <React.Fragment key={`${mode}-${item.key}`}>{groupStart && <tr className="kdn-conn-grouprow"><td colSpan={10}><b>{group}</b><small>{groupCount}건</small></td></tr>}<tr className={selectedKey === item.key ? "is-selected" : ""} onClick={() => { setSelectedKey(item.key); onOpenUniversity?.(item); }}>
            <td className="fv"><button type="button" data-kdn-bare className={favorite ? "fav is-on" : "fav"} disabled={!favoriteEnabled} aria-label={favorite ? "즐겨찾기 해제" : "즐겨찾기 추가"} onClick={event => { event.stopPropagation(); onToggleFavorite?.(connectionFavoriteItem(item)); }}><Star size={15} fill={favorite ? "currentColor" : "none"}/></button></td>
            <td className="nv-unit">
              <div><b className="u">{item.university}</b>{item.field && <small>{item.field}</small>}</div>
              <span className="d">{item.department}</span>
            </td>
            <td className="nv-track">
              <div><NaviTypeBadge kind={item.admissionType}/>{item.track && item.track !== item.admissionType && <b>{item.track}</b>}</div>
            </td>
            <td className="n nv-cut">
              <b>{Number(item.referenceCut).toFixed(2)}</b>
              <small>{item.integratedScope ? "계열 통합컷" : "학과 공개컷"}</small>
            </td>
            <td className="n nv-difference" data-caption={mode === "grade" ? "학생과 차이" : "기준대와 차이"}>
              {margin != null ? <b data-gap={Math.sign(Math.round(-margin * 100))}>{gradeGapLabel(-margin)}</b> : <b>{Number.isFinite(diff) ? Math.abs(diff).toFixed(2) : "-"}</b>}
            </td>
            <td className="c nv-decision">
              {support ? <NaviBandBadge label={support.label}/> : <small>{item.linkedTarget ? `${item.linkedTarget.university} 기준` : "유사"}</small>}
              {item.minimumSummary?.unsatisfied > 0 && <strong className="nv-warning">최저 미충족</strong>}
            </td>
            <td className="n nv-navi-samples" data-caption="NAVI 사례">{item.caseCount ? `${item.caseCount.toLocaleString()}건` : "-"}</td>
            <td className="nv-school-samples" data-caption="광덕고 지원 → 합격">{trend.total ? <button type="button" data-kdn-bare className="kdn-conn-school" onClick={event => { event.stopPropagation(); openCases(item); }} title="광덕고 대입 결과에서 사례 보기"><b>{trend.total}</b>→<b className="ok">{trend.accepted}</b><span className="rate"><i><em style={{ width: `${Math.min(100, Number(trend.rate || 0))}%` }}/></i></span><small>{trend.rate == null ? "-" : `${trend.rate}%`}</small></button> : <small className="m">사례 없음</small>}</td>
            <td className="c">{onAddSupportPlan && <button type="button" data-kdn-bare className={`kdn-conn-plan${saved ? " is-on" : ""}`} onClick={event => { event.stopPropagation(); saved ? onOpenWorkspace?.() : onAddSupportPlan(planItemOf(item)); }} title={saved ? "지원 구성 보기" : "수시 지원 구성에 담기"}>{saved ? "✓ 담김" : "+ 담기"}</button>}</td>
            <td className="go"><button type="button" data-kdn-bare aria-label={`${item.university} ${item.department} 상세`}><ChevronRight size={17}/></button></td>
          </tr></React.Fragment>;
        })}</tbody>
      </table></div> : null}
      {!!results.length && !tableView && <div className="nv-connection-grid" style={ui.connectionGrid}>{renderedResults.map(({ item, trend }) => {
        const support = mode === "grade" ? supportBand(convertedGrade, item.referenceCut) : null;
        const favorite = favorites.some(value => favoriteMatchesConnection(value, item));
        const diff = Math.abs(Number(mode === "grade" ? item.difference : item.linkDifference));
        return <article key={`${mode}-${item.key}`} className="kdn-conn-card" onClick={() => onOpenUniversity?.(item)}>
          <div className="top"><div><b>{item.university}</b><span>{item.department}</span><div className="nv-card-track"><NaviTypeBadge kind={item.admissionType}/>{item.track !== item.admissionType && item.track}</div></div><button type="button" data-kdn-bare className={favorite ? "fav is-on" : "fav"} disabled={!favoriteEnabled} onClick={event => { event.stopPropagation(); onToggleFavorite?.(connectionFavoriteItem(item)); }} aria-label="즐겨찾기"><Star size={15} fill={favorite ? "currentColor" : "none"}/></button></div>
          {item.minimumSummary?.unsatisfied > 0 && <strong className="nv-warning">최저 미충족</strong>}
          <div className="nums"><span><small>{item.integratedScope ? "계열 통합컷" : "학과 공개컷"}</small><b>{Number(item.referenceCut).toFixed(2)}</b></span><span><small>{support ? "학생과 차이" : "기준대와 차이"}</small><b>{support ? gradeGapLabel(support.diff) : Number.isFinite(diff) ? diff.toFixed(2) : "-"}</b></span><span><small>광덕고 지원 → 합격</small><b>{trend.total ? `${trend.total} → ${trend.accepted}` : "-"}</b></span></div>
          <div className="foot">{onAddSupportPlan && <button type="button" data-kdn-bare className={`kdn-conn-plan${inPlan(item) ? " is-on" : ""}`} onClick={event => { event.stopPropagation(); inPlan(item) ? onOpenWorkspace?.() : onAddSupportPlan(planItemOf(item)); }}>{inPlan(item) ? "✓ 담김" : "+ 지원 구성"}</button>}{support ? <NaviBandBadge label={support.label}/> : <span/>}{trend.total > 0 && <button type="button" data-kdn-bare className="kdn-conn-link" onClick={event => { event.stopPropagation(); openCases(item); }}>광덕고 사례 ›</button>}</div>
        </article>;
      })}</div>}
      {displayMode === "all" && resultPageCount > 1 && <Pagination page={resultPage} pageCount={resultPageCount} onChange={setResultPage}/>}
      <p className="kdn-conn-note">기준 컷은 대학 공개 모집단위 컷이 있으면 그 값을, 없으면 NAVI 대학·전형·계열 통합컷을 씁니다. 광덕고 사례는 2024–2026 실제 지원 결과로 NAVI 사례와 따로 집계합니다. 줄을 누르면 대학 상세로 이동합니다.</p>
    </section>;
  }
  return <section className="susi-beta-connection-panel" style={ui.connectionPanel}>
    <div style={ui.connectionHead}>
      <div style={ui.connectionTitleWrap}>
        <span style={ui.connectionIcon}><Network size={20}/></span>
        <div><b style={ui.connectionTitle}>지원 연결 탐색</b><span style={ui.connectionSub}>대학 상세를 확인한 뒤 사용하는 비교 화면입니다. 기본값은 <strong>전체 후보</strong>이며, 균형 요약은 대학 중복·입결 차이·데이터 유사도를 함께 반영합니다.</span></div>
      </div>
      <div style={ui.connectionHeadActions}>
        <div style={ui.connectionBandFilterTop} aria-label="지원 구간 필터">
          <span style={ui.connectionBandLabel}>지원구간</span>
          {Object.entries(SUPPORT_META).map(([label, meta]) => {
            const active = connectionBandFilters.includes(label);
            return <button type="button" key={label} disabled={!gradeReady} aria-pressed={active} onClick={() => setConnectionBandFilters(current => current.includes(label) ? current.filter(value => value !== label) : [...current, label])} style={{ ...ui.connectionBandBtn, color: active ? "#fff" : meta.color, background: active ? meta.color : meta.background, borderColor: active ? meta.color : meta.border, opacity: gradeReady ? 1 : .42 }}>{label}<small style={{ marginLeft: 4 }}>{Number(rawBandCounts[label] || 0)}</small></button>;
          })}
          {!!connectionBandFilters.length && <button type="button" onClick={() => setConnectionBandFilters([])} style={{ ...ui.connectionBandBtn, color: "#667085", background: "#fff", borderColor: "#d6dee8" }}>전체</button>}
        </div>
        <button type="button" style={ui.connectionBackButton} onClick={onBack}>‹ 대학 상세로</button>
      </div>
    </div>

    <div style={ui.connectionModeChooser} role="tablist" aria-label="지원 연결 탐색 방식">
      <button type="button" role="tab" aria-selected={mode === "grade"} onClick={() => onModeChange("grade")} style={{ ...ui.connectionModeCard, ...(mode === "grade" ? ui.connectionModeCardActive : {}) }}>
        <span>방법 1</span><b>내 성적대로 전체 후보 찾기</b><small>학생 환산등급과 선택한 50·70%컷의 차이가 범위 안인 모든 모집단위를 찾습니다.</small>
      </button>
      <button type="button" role="tab" aria-selected={mode === "university"} onClick={() => onModeChange("university")} style={{ ...ui.connectionModeCard, ...(mode === "university" ? ui.connectionModeCardActive : {}) }}>
        <span>방법 2</span><b>특정 대학과 비슷한 대학 찾기</b><small>기준 대학을 고르면 계열·전형·컷이 가까운 다른 대학과 모집단위를 연결합니다.</small>
      </button>
    </div>

    <div style={ui.connectionControls}>
      {mode === "grade" ? <div className="susi-beta-connection-criteria" style={ui.connectionCriterion}>
        <div style={ui.connectionCriteriaHeading}><b>현재 적용 중인 비교 기준</b><span>환산 방식과 교과 조합을 확인한 뒤, 학생 등급과 선택 컷을 기준으로 후보를 계산합니다.</span></div>
        <div style={{ ...ui.criterionItem, ...ui.criterionMethod }}><small style={ui.criterionLabel}>환산 방식</small><b style={ui.criterionValue}>{conversionMethod === "statistical" ? "통계 기반 Beta" : conversionMethod === "manual" ? "직접 입력" : conversionMethod === "native" ? "9등급제 원등급" : "기존 2×내신−1"}</b></div>
        <div style={{ ...ui.criterionItem, ...ui.criterionGroup }}><small style={ui.criterionLabel}>교과 조합</small><b style={ui.criterionValue}>{conversionMethod === "statistical" ? conversionGroup : conversionMethod === "manual" ? "-" : "전교과"}</b></div>
        <div style={{ ...ui.criterionItem, ...ui.criterionGrade }}><small style={ui.criterionLabel}>학생 9등급 환산</small><b style={ui.criterionValueStrong}>{gradeReady ? Number(convertedGrade).toFixed(2) : "입력 필요"}</b></div>
        <div style={{ ...ui.criterionItem, ...ui.criterionCut }}><small style={ui.criterionLabel}>지원 컷 기준</small><b style={ui.criterionValueStrong}>{cutoffBasis}%컷</b></div>
      </div> : <label style={{ ...ui.connectionSelectLabel, ...ui.connectionUniversitySelector }}><span>① 기준 대학을 선택하세요</span><select value={university} onChange={event => onUniversityChange(event.target.value)} style={ui.connectionSelect}><option value="">대학을 선택하면 결과가 표시됩니다</option>{universities.map(name => <option key={name} value={name}>{name}</option>)}</select>{university && <small><b>{university}</b>의 공개 컷과 계열·전형이 가까운 다른 대학을 찾는 중입니다.</small>}</label>}
      <label style={{ ...ui.connectionSelectLabel, ...ui.connectionRangeCard }}><span>{mode === "university" ? "② " : ""}허용할 컷 차이</span><select value={range} onChange={event => onRangeChange(event.target.value)} style={ui.connectionSelect}><option value="0.20">±0.20 이내</option><option value="0.30">±0.30 이내</option><option value="0.50">±0.50 이내</option><option value="0.80">±0.80 이내</option></select><small>범위를 넓히면 더 많은 대학·모집단위가 포함됩니다.</small></label>
      <div style={ui.connectionResultCount}><small style={ui.resultCountLabel}>검색된 전체 후보</small><b style={ui.resultCountValue}>{total.toLocaleString()}건</b><span style={ui.resultCountMeta}>{displayMode === "all" ? `전체 보기 · ${resultPage}/${resultPageCount}페이지` : `균형 요약 ${compactResults.length}건`}</span></div>
    </div>

    <div style={ui.connectionStats}>
      <span style={{ ...ui.connectionStatCard, ...ui.connectionStatExact }}><small style={ui.connectionStatLabel}>컷 차이 0.00</small><b style={ui.connectionStatValue}>{exact.toLocaleString()}건</b></span>
      <span style={{ ...ui.connectionStatCard, ...ui.connectionStatDistinct }}><small style={ui.connectionStatLabel}>서로 다른 기준컷</small><b style={ui.connectionStatValue}>{distinctCuts.toLocaleString()}개</b></span>
      <span style={{ ...ui.connectionStatCard, ...ui.connectionStatOfficial }}><small style={ui.connectionStatLabel}>대학 공개 모집단위 컷</small><b style={ui.connectionStatValue}>{filteredOfficial.toLocaleString()}건</b></span>
      <span style={{ ...ui.connectionStatCard, ...ui.connectionStatIntegrated }}><small style={ui.connectionStatLabel}>NAVI 계열 통합 컷</small><b style={ui.connectionStatValue}>{filteredIntegrated.toLocaleString()}건</b></span>
    </div>

    <div className="susi-beta-connection-notice" style={ui.connectionNotice}><AlertTriangle size={16}/><span><b>차이 0.00</b>은 동일 학생이 아니라 비교 컷이 같다는 뜻이며, 대학 공개컷이 없으면 NAVI 대학·전형·계열 통합컷을 사용합니다.</span>{total > 0 && distinctCuts === 1 ? <em style={ui.sameCutNotice}>현재 기준컷 {Number(allResults[0]?.referenceCut || 0).toFixed(2)}</em> : null}</div>

    {!!total && <>
      <div style={ui.connectionDisplayBar}>
        <div><b>{displayMode === "all" ? "전체 후보를 조회하고 있습니다." : "대학과 지원 구간을 고르게 뽑은 균형 요약입니다."}</b><span>{displayMode === "all" ? "모든 결과를 12개씩 페이지로 확인하고 대학·학과 검색으로 빠르게 좁힐 수 있습니다." : mode === "grade" ? "대학별 1건을 우선하고, 입결 차이·공개컷 여부·NAVI 사례 수를 반영한 뒤 상향부터 하향까지 가능한 범위에서 고르게 구성합니다." : "대학별 1건을 우선하고, 기준 대학과의 컷 차이·계열·전형 유사도와 NAVI 사례 수를 함께 반영합니다."}</span></div>
        <div style={ui.connectionDisplayToggle}>
          <button type="button" aria-pressed={displayMode === "all"} onClick={() => setMode("all")} style={{ ...ui.connectionDisplayButton, ...(displayMode === "all" ? ui.connectionDisplayActive : {}) }}>전체 후보 {total.toLocaleString()}건</button>
          <button type="button" aria-pressed={displayMode === "representative"} onClick={() => setMode("representative")} style={{ ...ui.connectionDisplayButton, ...(displayMode === "representative" ? ui.connectionDisplayActive : {}) }}>균형 요약 12건</button>
        </div>
      </div>
      {displayMode === "representative" && <div style={ui.connectionSummaryGuide}>
        <div style={ui.connectionSummaryCopy}><b>균형 요약 산출 기준</b><span>{mode === "grade" ? "대학 중복 최소화 → 입결 차이 → 대학 공개컷 우선 → NAVI 사례 수 → 지원 구간 분산 순으로 12건을 선정합니다." : "대학 중복 최소화 → 컷 차이 → 계열·전형 유사도 → 대학 공개컷과 NAVI 사례 수 순으로 12건을 선정합니다."}</span></div>
        <div style={ui.connectionSummaryChips}>{mode === "grade" ? ["상향", "소신", "적정", "안정", "하향"].map(label => <span key={label} style={{ ...ui.connectionSummaryChip, color: SUPPORT_META[label].color, borderColor: SUPPORT_META[label].border, background: SUPPORT_META[label].background }}><b>{label}</b><small>{Number(summaryBandCounts[label] || 0)}건</small></span>) : <><span style={ui.connectionSummaryChip}><b>대학별</b><small>1건 우선</small></span><span style={ui.connectionSummaryChip}><b>입결</b><small>차이 최소</small></span><span style={ui.connectionSummaryChip}><b>계열·전형</b><small>유사도 반영</small></span></>}</div>
      </div>}
      <label style={ui.connectionCandidateSearch}><Search size={17}/><input value={candidateQuery} onChange={event => { setCandidateQuery(event.target.value); setResultPage(1); }} placeholder="전체 후보 안에서 대학명·학과·전형 검색" />{candidateQuery && <button type="button" onClick={() => { setCandidateQuery(""); setResultPage(1); }} aria-label="후보 검색어 지우기"><X size={14}/></button>}<strong>{searchedResults.length.toLocaleString()}건</strong></label>
    </>}

    {!results.length ? <div style={ui.connectionEmpty}>{mode === "grade" && !gradeReady ? "5등급 내신을 입력하거나 학생을 선택하면 성적대 연결 결과가 표시됩니다." : mode === "university" && !university ? "위의 ‘특정 대학과 비슷한 대학 찾기’를 선택한 뒤 기준 대학을 골라주세요." : connectionBandFilters.length ? "선택한 지원구간에 해당하는 후보가 없습니다. 우측 상단 지원구간 필터를 조정해보세요." : candidateQuery ? "검색어에 맞는 후보가 없습니다. 대학명이나 학과명을 줄여서 검색해보세요." : "선택한 범위에 연결되는 후보가 없습니다. 범위를 넓히거나 비교 기준을 바꿔주세요."}</div> : <div style={ui.connectionGrid}>{renderedResults.map(({ item, trend }) => {
      const difference = Math.abs(Number(mode === "grade" ? item.difference : item.linkDifference));
      const support = mode === "grade" ? supportBand(convertedGrade, item.referenceCut) : null;
      const favoriteItem = connectionFavoriteItem(item);
      const favorite = favorites.some(value => favoriteMatchesConnection(value, item));
      const selected = selectedKey === item.key;
      return <article key={`${mode}-${item.key}`} onClick={() => setSelectedKey(item.key)} style={{ ...ui.connectionCard, ...(selected ? ui.connectionCardSelected : {}) }}>
        <div style={ui.connectionCardHead}>
          <div style={ui.connectionUniversityWrap}><small style={ui.connectionEntityLabel}>대학</small><b style={ui.connectionUniversityName}>{item.university}</b><span>{item.admissionType}</span>{item.minimumSummary?.unsatisfied > 0 && <em style={ui.connectionMinimumDanger}>최저 미충족</em>}</div>
          <button type="button" aria-label={favorite ? "즐겨찾기 해제" : "즐겨찾기 추가"} disabled={!favoriteEnabled} onClick={event => { event.stopPropagation(); onToggleFavorite?.(favoriteItem); }} style={{ ...ui.connectionFavoriteBtn, ...(favorite ? ui.favoriteBtnActive : {}), ...(!favoriteEnabled ? ui.favoriteBtnDisabled : {}) }}><Star size={16} fill={favorite ? "currentColor" : "none"}/></button>
        </div>
        <div style={ui.connectionDepartmentWrap}><small style={ui.connectionEntityLabel}>모집단위</small><strong style={ui.connectionDepartment}>{item.department}</strong></div>
        <div style={ui.connectionMeta}><span>{item.field}</span><span>{item.track}</span><span style={item.integratedScope ? ui.integratedBadge : ui.officialBadge}>{item.integratedScope ? "계열 통합" : "학과 공개컷"}</span></div>
        <div className="susi-beta-connection-compare" style={ui.connectionDataCompare}>
          <section style={ui.connectionNaviBlock}>
            <div style={ui.connectionDataHeading}>
              <span style={ui.connectionNaviBadge}>NAVI 통합 기준</span>
              <b>{item.integratedScope ? "대학·전형·계열 통합컷" : "대학 공개 모집단위 컷"}</b>
            </div>
            <div className="susi-beta-connection-navi-metrics" style={ui.connectionNaviMetrics}>
              <span style={ui.connectionCutBasisMetric}><small>현재 판정 기준</small><b>{cutoffBasis}%컷</b></span>
              <span><small>기준 컷</small><b>{Number(item.referenceCut).toFixed(2)}</b></span>
              <span><small>{mode === "grade" ? "학생과 차이" : "기준대학과 차이"}</small><b>{difference.toFixed(2)}</b></span>
              <span><small>NAVI 통합 지원사례</small><b>{item.caseCount ? `${item.caseCount.toLocaleString()}건` : "자료 없음"}</b></span>
            </div>
            <small style={ui.connectionSource}><b>기준 출처</b><span>{item.referenceSource}</span>{item.caseCount ? <em>지원사례 수는 학과 개인별 기록이 아니라 대학·전형·계열 단위 통합 건수입니다.</em> : null}</small>
          </section>
          <section style={ui.connectionSchoolBlock}>
            <div style={ui.connectionDataHeading}>
              <span style={ui.connectionSchoolBadge}>광덕고 별도 사례</span>
              <b>2024–2026 실제 지원 결과</b>
            </div>
            <div className="susi-beta-connection-school-metrics" style={ui.connectionSchoolMetrics}>
              <span><small>지원 사례</small><b>{trend.total ? `${trend.total.toLocaleString()}건` : "0건"}</b></span>
              <span><small>합격 사례</small><b>{trend.accepted ? `${trend.accepted.toLocaleString()}건` : "0건"}</b></span>
              <span><small>합격률</small><b>{trend.rate == null ? "-" : `${trend.rate}%`}</b></span>
            </div>
            <div style={ui.connectionSchoolBlockFoot}>
              <small>NAVI 통합 사례와 별도로 집계합니다.</small>
              {onOpenCases && <button type="button" style={ui.connectionSchoolLink} onClick={event => { event.stopPropagation(); onOpenCases(item.university, item.integratedScope ? "" : (item.originalDepartment || item.department), item.admissionType || ""); }}>광덕고 사례 보기 ›</button>}
            </div>
          </section>
        </div>
        <div style={ui.connectionCardFoot}>{support ? <span style={{ color: support.color, background: support.background, borderColor: support.border }}>{support.label}</span> : <span>{item.linkedTarget ? `${item.linkedTarget.university} · ${item.linkedTarget.department} 기준` : "유사 지원군"}</span>}<button type="button" onClick={event => { event.stopPropagation(); onOpenUniversity?.(item); }}>대학 상세 보기 ›</button></div>
      </article>;
    })}</div>}

    {displayMode === "all" && resultPageCount > 1 && <Pagination page={resultPage} pageCount={resultPageCount} onChange={setResultPage}/>} 
    <div style={ui.connectionFooterNav}>
      <button type="button" style={ui.connectionBackButton} onClick={onBack}>‹ 대학 상세로</button>
      <div style={ui.connectionSelectionStatus}>{selectedItem ? <><small>선택한 결과</small><b>{selectedItem.university} · {selectedItem.department}</b></> : <span>카드를 선택하면 해당 대학의 상세 화면으로 돌아갈 수 있습니다.</span>}</div>
      <button type="button" disabled={!selectedItem} style={{ ...ui.connectionNextButton, ...(!selectedItem ? ui.favoriteBtnDisabled : {}) }} onClick={() => selectedItem && onOpenUniversity?.(selectedItem)}>선택 대학 상세 보기 ›</button>
    </div>
  </section>;
}

function SupportTrendPanel({ trend, light = false, compact = false, university = "", department = "", onOpenCases }) {
  const value = trend || { total: 0, accepted: 0, rate: null, detailTypes: [], scope: "연결 자료 없음" };
  if (isNewUi() && !Number(value.total || 0) && compact) return null;
  if (isNewUi() && !Number(value.total || 0)) {
    return <div className="susi-beta-school-trend kdn-trend-empty" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap", padding: "10px 18px", borderTop: "1px solid var(--kdn-line)", fontSize: 14, color: "var(--kdn-muted)" }}>
      <span><b style={{ color: "var(--kdn-ink-soft)", fontWeight: 800 }}>광덕고 별도 사례</b> · 2024–2026 연결 사례 없음</span>
    </div>;
  }
  if (compact && light) return <div className="nv-case-summary">
    <span><b>광덕고 별도 사례</b> · 2024–2026 · {value.scope}</span>
    <span>지원 <b>{Number(value.total).toLocaleString()}건</b> → 합격 <b>{Number(value.accepted || 0).toLocaleString()}건</b> ({value.rate == null ? "–" : `${value.rate}%`})</span>
    {onOpenCases && <button type="button" data-kdn-bare onClick={() => onOpenCases(university, "", "")}>광덕고 대입 결과 <ChevronRight size={14}/></button>}
  </div>;
  const visibleTypes = value.detailTypes?.slice(0, compact ? 4 : 8) || [];
  const hiddenCount = Math.max(0, Number(value.detailTypes?.length || 0) - visibleTypes.length);
  return <div className={`susi-beta-school-trend ${compact ? "is-compact" : "is-expanded"}`} style={{ ...ui.schoolTrendPanel, ...(compact ? ui.schoolTrendCompact : ui.schoolTrendExpanded) }}>
    <div className="susi-beta-school-trend-heading" style={ui.schoolTrendHeading}>
      <div><small style={ui.schoolSourceBadge}>광덕고 별도 사례</small><b>{value.scope}</b></div>
      <span style={ui.schoolTrendSeparation}>
        <strong>{value.total ? "2024–2026 광덕고 별도 사례" : "2024–2026 광덕고 연결 사례 없음"}</strong>
        <em>NAVI 통합 사례와 별개</em>
      </span>
    </div>
    <div className="susi-beta-school-trend-metrics" style={ui.schoolTrendMetrics}>
      <span><small>지원 사례</small><b>{Number(value.total || 0).toLocaleString()}건</b></span>
      <span><small>합격 사례</small><b>{Number(value.accepted || 0).toLocaleString()}건</b></span>
      <span><small>합격률</small><b>{value.rate == null ? "-" : `${value.rate}%`}</b></span>
    </div>
    <div className="susi-beta-school-trend-types" style={ui.schoolTrendTypes}>
      {visibleTypes.length ? visibleTypes.map(item => <span key={item.label}>
        <b>{item.label}</b>
        <span style={ui.schoolTrendTypeMetrics}>
          <small><em>지원</em><strong>{item.total}건</strong></small>
          <small><em>합격</em><strong>{item.accepted}건</strong></small>
          <small><em>합격률</em><strong>{item.rate == null ? "-" : `${item.rate}%`}</strong></small>
        </span>
      </span>) : <em>광덕고 세부전형별 연결 자료가 없습니다.</em>}
      {hiddenCount > 0 && <em style={ui.schoolTrendMore}>외 {hiddenCount}개 세부전형은 광덕고 대입 결과 탭에서 확인할 수 있습니다.</em>}
    </div>
    <div style={ui.schoolTrendAction}>
      {onOpenCases ? <button type="button" style={ui.schoolTrendOpenButton} onClick={() => onOpenCases(university, "", "")}>광덕고 대입 결과에서 전체 보기 ›</button> : <span>교사용 ‘2024–2026 광덕고 대입 결과’ 탭에서 전체 사례를 확인합니다.</span>}
    </div>
  </div>;
}

// 새 UI 목록 보기: 모집단위 한 줄씩 핵심만(전형 수 · 지원 구간 분포 · 수능최저) 보여주고,
// 줄을 누르면 그 자리에서 전형별 '학생 ↔ 컷' 막대가 펼쳐집니다.
// 목록·카드 보기에서 모집단위를 펼쳤을 때: 전형마다 한 줄(컷 판정 + 그 전형의 수능최저)로 보여 주고,
// 줄을 누르면 그 전형의 최저 계산 줄만 펼칩니다. 같은 전형(2026 모집단위 여러 곳)은 한 줄로 묶습니다.
const trackMatchKey = value => minimumTrackKey(String(value || "")).replace(/전형$/, "");
function NaviRowDetail({ row, minimums = [], minimumEvaluations = [], minimumImprovements = [], convertedGrade, cutoffBasis = "70", mockGrades = null, schoolTrend = null, onOpenCases, onOpenCard }) {
  const [showAll, setShowAll] = useState(false);
  const [openTrack, setOpenTrack] = useState("");
  const [, , , university, , unit2027, , teaching = [], holistic = []] = row;
  const items = [...teaching.map(item => ({ kind: "교과", name: item[0], cut50: item[1], cut70: item[2] })), ...holistic.map(item => ({ kind: "종합", name: item[0], cut50: item[1], cut70: item[2] }))];
  const withCut = items.filter(item => validGrade(item.cut50) != null || validGrade(item.cut70) != null);
  const grouped = groupCutItems(items, cutoffBasis);
  const list = showAll ? withCut : grouped;
  const minimumFor = name => {
    const key = trackMatchKey(name);
    const index = minimums.findIndex(item => { const other = trackMatchKey(item?.[3] || item?.[2]); return other && key && (other === key || other.includes(key) || key.includes(other)); });
    return index >= 0 ? { evaluation: minimumEvaluations[index], improvement: minimumImprovements[index] } : null;
  };
  const used = new Set();
  const rows = list.map((item, index) => { const minimum = minimumFor(item.name); if (minimum) used.add(minimum.evaluation); return { item, index, minimum }; });
  const extra = minimums.map((item, index) => ({ item, evaluation: minimumEvaluations[index], improvement: minimumImprovements[index] })).filter(entry => entry.evaluation && !used.has(entry.evaluation));
  const hasStudent = validGrade(convertedGrade) != null;
  const school = Number(schoolTrend?.total || 0) > 0 ? schoolTrend : null;
  const minBadge = evaluation => {
    if (!evaluation) return <span className="mb none">자료 없음</span>;
    const map = { satisfied: ["ok", "최저 충족"], unsatisfied: ["no", "최저 미충족"], "no-minimum": ["none", "최저 없음"], manual: ["rv", "원문 확인"], unavailable: ["rv", "성적 필요"] };
    const [tone, label] = map[evaluation.status] || ["rv", "확인 필요"];
    return <span className={`mb ${tone}`}>{label}</span>;
  };
  const calcOf = (evaluation, improvement) => ["satisfied", "unsatisfied"].includes(evaluation?.status) && (evaluation.selectedSubjects || []).length > 0 && evaluation.threshold != null
    ? <MinimumCalcStrip className="is-compact" grades={mockGrades} result={evaluation} advice={evaluation.status === "unsatisfied" ? improvement : null} />
    : <small className="why">{evaluation?.status === "manual" ? (evaluation.ruleText || "요강 원문 확인 필요") : evaluation?.status === "no-minimum" ? "이 전형은 수능최저가 없습니다." : (evaluation?.reason || "판정 자료가 없습니다.")}</small>;
  return <div className="kdn-nrd">
    <div className="kdn-nrd-tracks">
      <div className="hd"><b>{showAll ? "모집단위별 컷 전체" : "전형별 판정"}</b><small>{hasStudent ? `내 환산 ${Number(convertedGrade).toFixed(2)} · ${cutoffBasis}%컷 기준` : `${cutoffBasis}%컷 기준`} · 줄을 누르면 그 전형의 수능최저</small></div>
      <div className="th"><span>전형</span><span>50%컷</span><span>70%컷</span><span>내 성적과 차이</span><span>판정</span><span>수능최저</span></div>
      {rows.map(({ item, index, minimum }) => {
        const basisCut = cutoffBasis === "50" ? item.cut50 : item.cut70;
        const band = hasStudent ? supportBandFor(convertedGrade, basisCut) : null;
        const margin = band ? -band.diff : null;
        const key = `${item.kind}-${item.name}-${index}`;
        const open = openTrack === key;
        return <React.Fragment key={key}>
          <button type="button" data-kdn-bare className={`tr${open ? " is-open" : ""}`} aria-expanded={open} onClick={() => setOpenTrack(open ? "" : key)}>
            <span className="nm"><NaviTypeBadge kind={item.kind}/><span><b>{item.name || item.kind}</b>{item.count > 1 && <small>모집단위 {item.count}곳{item.range ? ` · ${item.range[0].toFixed(2)}~${item.range[1].toFixed(2)}` : ""} · 가운데값</small>}{item.inverted && <small className="warn">50%컷이 70%컷보다 낮게 공개됨 · 원자료 확인</small>}</span></span>
            <span className={`num${cutoffBasis === "50" ? " on" : ""}`}>{validGrade(item.cut50) == null ? "-" : Number(item.cut50).toFixed(2)}</span>
            <span className={`num${cutoffBasis !== "50" ? " on" : ""}`}>{validGrade(item.cut70) == null ? "-" : Number(item.cut70).toFixed(2)}</span>
            <span className="gap">{margin == null ? <em>-</em> : <><em className={margin >= 0 ? "up" : "down"}>{Math.abs(margin).toFixed(2)} {margin >= 0 ? "여유" : "부족"}</em><MarginBar margin={margin} /></>}</span>
            <span className="band">{band ? <NaviBandBadge label={band.label}/> : "–"}</span>
            <span className="mn">{minBadge(minimum?.evaluation)}<i className="chev" aria-hidden="true">{open ? "▴" : "▾"}</i></span>
          </button>
          {open && <div className="tr-open">{minimum ? calcOf(minimum.evaluation, minimum.improvement) : <small className="why">이 전형에 연결된 수능최저 자료가 없습니다.</small>}</div>}
        </React.Fragment>;
      })}
      {grouped.length < withCut.length && <button type="button" className="kdn-nrd-more" onClick={() => { setShowAll(value => !value); setOpenTrack(""); }}>{showAll ? "‹ 전형별로 묶어 보기" : `모집단위별 컷 전체 보기 (${withCut.length}개) ›`}</button>}
    </div>
    {extra.length > 0 && <section className="kdn-nrd-min">
      <b className="hd">컷 자료 없는 전형의 수능최저</b>
      <div className="list">{extra.slice(0, 4).map(({ item, evaluation, improvement }, index) => <div key={index} className="it">
        <div className="top"><b>{item?.[3] || item?.[2] || "전형"}</b>{minBadge(evaluation)}</div>
        {calcOf(evaluation, improvement)}
      </div>)}</div>
    </section>}
    <div className="kdn-nrd-foot">
      <span className="school">{school ? <>광덕고 지원 <b>{school.total}</b> → 합격 <b className="ok">{school.accepted}</b>{school.rate != null && <small>{school.rate}%</small>}</> : <small>광덕고 지원 사례 없음</small>}</span>
      {onOpenCard && <button type="button" className="ghost" onClick={onOpenCard}>상세 카드로 보기 ›</button>}
      {/* 2027 모집단위명은 광덕고 자료(과거 학과명)와 달라 검색이 비기 쉬워, 그 대학의 광덕고 결과 화면으로 엽니다. */}
      {onOpenCases && school && <button type="button" onClick={() => onOpenCases(university, "", "")}>광덕고 대입결과 ›</button>}
    </div>
  </div>;
}

// 광덕고 지원→합격 칸: "6 → 1"(합격 초록), 사례가 없으면 "–".
function SchoolTrendCell({ trend }) {
  if (!Number(trend?.total || 0)) return <span style={{ color: "var(--kdn-muted)" }}>–</span>;
  return <span style={{ display: "inline-flex", alignItems: "baseline", gap: 5, whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" }}><b style={{ fontSize: 15, color: "var(--kdn-ink)" }}>{trend.total}</b><span style={{ color: "var(--kdn-muted)" }}>→</span><b data-trend="accepted" style={{ fontSize: 15, color: "#15803d" }}>{trend.accepted}</b></span>;
}

function naviListingKey(row) {
  return `${universityIdentityKey(row[3],row[1])}-${unitIdentityKey(row[5])}-${compactText(row[6]||"공통")}`;
}
export function NaviResultTable(props) {
  const compare = useCollegeCompare(`${props.cutoffBasis}:${props.convertedGrade}:${JSON.stringify(props.mockGrades || null)}`);
  return <NaviListing {...props} compare={compare}/>;
}

// 현재 페이지에서 모든 모집단위에 공통된 빈 항목만 한 번 안내한다.
// 수능 최저 미적용·미충족·판정 보류는 연결된 자료이므로 해당 행에 그대로 둔다.
function naviListContext(rows, convertedGrade) {
  return {
    hasGrade:validGrade(convertedGrade) != null,
    hasMinimum:rows.some(item => item.minimumEvaluations?.some(Boolean)),
  };
}

function NaviListing({ compare, resultSort = "default", onSort, round, initialOpenKey = "", rows = [], convertedGrade, cutoffBasis = "70", isFavorite, favoriteEnabled, onToggleFavorite, onOpenCases, onOpenCard, mockGrades = null }) {
  const [openKey, setOpenKey] = useState(initialOpenKey || "");
  const order = ["상향", "소신", "적정", "안정", "하향"];
  const modern = isNewUi();
  const [majorKey,setMajorKey]=useState("");
  const sortMatch=resultSort.match(CUT_SORT_PATTERN);
  const sortState=sortMatch && {key:sortMatch[1],down:!!sortMatch[2]};
  const entry=modern && majorKey && rows.find(item=>naviListingKey(item.row)===majorKey);
  const { hasGrade, hasMinimum } = naviListContext(rows, convertedGrade);
  const returnRow = useRef(null);
  const openMajor = (key, event) => {
    const row = event.currentTarget.closest("tr");
    returnRow.current = { key, top:row.getBoundingClientRect().top, button:event.currentTarget.classList.contains("ln-unit-link") ? ".ln-unit-link" : ".nv-show-detail" };
    setMajorKey(key);
  };
  const closeMajor = more => {
    setOpenKey(more ? majorKey : "");
    setMajorKey("");
    const anchor = returnRow.current;
    if (!anchor) return;
    requestAnimationFrame(() => {
      const row = document.querySelector(`[data-navi-row-key="${CSS.escape(anchor.key)}"]`);
      if (!row) return;
      row.querySelector(anchor.button)?.focus({ preventScroll:true });
      const offset = more ? Math.min(anchor.top, window.innerHeight * .35) : anchor.top;
      window.scrollBy({ top:row.getBoundingClientRect().top - offset, behavior:"instant" });
    });
  };
  if (entry) {
    const {row,minimums=[],minimumEvaluations=[],recommendationProgress}=entry;
    const primary=rowPrimaryTrack(row,convertedGrade,cutoffBasis)
      || rowPrimaryTrack(row,convertedGrade,cutoffBasis==="70" ? "50" : "70");
    const tracks=minimums.map((item,i)=>({track:item?.[3] || item?.[2],evaluation:minimumEvaluations[i]}));
    const activeTrack=tracks.find(item=>primary?.name && trackMatchKey(item.track)===trackMatchKey(primary.name));
    if(activeTrack) tracks.unshift(...tracks.splice(tracks.indexOf(activeTrack),1));
    return <CollegeMajor university={row[3]} region={row[1]} department={row[5]} caption="NAVI" cutoffBasis={cutoffBasis} representativeKind={primary?.kind}
      tracks={tracks.length ? tracks : [{track:primary?.name, evaluation:{ status:"unlinked", reason:"모집요강에서 수능 최저 적용 여부를 확인하세요." }}]} grades={mockGrades} round={round} progress={recommendationProgress}
      fields={[["계열",row[6]],["대표 전형",primary?.name],["대표 50% 컷",primary?.cut50?.toFixed(2)],["대표 70% 컷",primary?.cut70?.toFixed(2)]]}
      onBack={()=>closeMajor(false)}
      onMore={()=>closeMajor(true)}>
      {onOpenCard && <button type="button" onClick={()=>onOpenCard(row)}>상세 카드</button>}
      {onOpenCases && <button type="button" onClick={()=>onOpenCases(row[3],row[5],"")}>광덕고 사례</button>}
    </CollegeMajor>;
  }
  return <>{modern && compare.actions}
    {modern && compare.grid || <div className={modern ? "nv-list-shell" : undefined}
      data-no-grade={!hasGrade || undefined} data-no-minimum={!hasMinimum || undefined}
      style={{ overflowX: "auto", borderRadius: 18, border: "1px solid var(--kdn-line)", background: "var(--kdn-surface)" }}>
    {modern && !hasGrade && <div className="nv-list-context no-print">
      {!hasGrade && <span><b>지원 구간·컷 차이</b> 내신 설정 후 표시</span>}
      {!hasMinimum && <span><b>수능 최저</b> 현재 페이지 자료 미연결</span>}
    </div>}
    <table className={modern ? "ln-navi-list" : "dn-navi-list"} style={{ width: "100%", minWidth: 980, borderCollapse: "collapse", fontSize: 14.5 }}>
      <thead><tr style={{ textAlign: "left", color: "var(--kdn-muted)", fontSize: 13 }}>
        {modern && <th className="no-print" scope="col">비교</th>}
        <th style={{ padding: "12px 8px 12px 16px", width: 44 }}>관심</th>
        <th style={{ padding: "12px 10px", fontWeight: 700 }}>{modern ? <span className="nv-unit-head"><span>대학</span><i> · </i><span>2027 모집단위</span></span> : "대학 · 2027 모집단위"}</th>
        <th style={{ padding: "12px 10px", fontWeight: 700 }}>지역 · 계열</th>
        <th style={{ padding: "12px 10px", fontWeight: 700, textAlign: "center" }}>{modern ? <span className="nv-counts"><span>교과</span><span>종합</span></span> : "교과 · 종합"}</th>
        {modern && <>
          <th className="no-print ln-track" scope="col">대표 전형</th>
          {["50","70"].map(basis=>onSort
            ? <CutSortHead key={basis} label={basis+"% 컷"} name={basis} className="no-print ln-cut" data-basis={basis===cutoffBasis || undefined}
              sort={sortState} onSort={next=>onSort(next ? "cut"+next.key+(next.down?"Down":"") : "default")}/>
            : <th key={basis} className="no-print ln-cut" scope="col" data-basis={basis===cutoffBasis || undefined}>{basis}% 컷</th>)}
        </>}
        <th className={modern ? "ln-cut-original" : undefined} style={{ padding: "12px 10px", fontWeight: 700 }}>{modern && <span className="no-print nv-gap">내신 차이</span>}<span className={modern ? "nv-paper" : undefined}>가장 가까운 전형 컷 ({cutoffBasis}%)</span></th>
        <th style={{ padding: "12px 10px", fontWeight: 700 }} className="nv-band-col">지원 구간</th>
        <th style={{ padding: "12px 10px", fontWeight: 700 }} className="nv-min-col">수능 최저</th>
        <th style={{ padding: "12px 10px", fontWeight: 700, whiteSpace: "nowrap" }}><span className="nv-local-label">광덕고</span> 지원→합격</th>
        <th style={{ padding: "12px 16px 12px 10px", width: 104 }}>{modern && "상세"}</th>
      </tr></thead>
      <tbody>{rows.map(({ row, minimums, minimumEvaluations, minimumImprovements, schoolTrend }, rowIndex) => {
        const [, region, , university, , unit2027, field, teaching = [], holistic = []] = row;
        // 페이지 중간에서도 대학을 알 수 있도록 대학명은 유지하고 경계선으로 묶음을 구분합니다.
        const prevUniversity = rowIndex > 0 ? rows[rowIndex - 1]?.row?.[3] : null;
        const newGroup = !sortState && prevUniversity !== university;
        const primary = rowPrimaryTrack(row, convertedGrade, cutoffBasis);
        // Only display the other published cut when the chosen basis is missing.
        // The fallback never changes sorting, the support band or the grade difference.
        const shown = primary || (modern && rowPrimaryTrack(row, convertedGrade, cutoffBasis==="70" ? "50" : "70"));
        const key = `${universityIdentityKey(university, region)}-${unitIdentityKey(unit2027)}-${compactText(field || "공통")}`;
        const open = openKey === key;
        const counts = {};
        [...teaching, ...holistic].forEach(item => { const label = supportBand(convertedGrade, cutoffValue(item, cutoffBasis))?.label; if (label) counts[label] = (counts[label] || 0) + 1; });
        const minimum = minimumEvaluationSummary(minimumEvaluations || []);
        const minimumLabel = minimumSummaryLabel(minimum);
        const needsReview = minimum.total - minimum.satisfied - minimum.unsatisfied - minimum.noMinimum;
        const favorite = isFavorite?.(row);
        const favoriteItem = { source: "susiNaviBeta", university, universityKey: universityIdentityKey(university, region), campus: universityCampus(university, region), department: unit2027, admissionType: "", sourceLabel: "수시NAVI Beta", region, field, note: "2027 수시NAVI Beta 모집단위" };
        return <React.Fragment key={key}>
          <tr className="kdn-nrt-row" data-start={newGroup || undefined} data-open={open || undefined} data-navi-row-key={key} style={{ borderTop: newGroup ? "2px solid var(--kdn-control-line)" : "1px dashed var(--kdn-line)", background: open ? "var(--kdn-accent-soft)" : "transparent" }}>
            {modern && <td className="no-print" data-cell-label="비교">{compare.check({key,university,department:unit2027,fields:{
              "모집단위":unit2027,"지역":region,"계열":field,"대표 전형":shown?.name,
              "50% 컷":shown?.cut50?.toFixed(2),"70% 컷":shown?.cut70?.toFixed(2),
              "지원 구간":primary?.band?.label,"수능 최저":minimumLabel || `충족 ${minimum.satisfied} / ${minimum.total - minimum.noMinimum}개`
            }})}</td>}
            <td style={{ padding: "10px 8px 10px 16px" }}><button type="button" aria-label={favorite ? `${university} 관심 해제` : `${university} 관심 저장`} aria-pressed={!!favorite} disabled={!favoriteEnabled} onClick={() => onToggleFavorite?.(favoriteItem)} style={{ width: 36, height: 36, border: 0, borderRadius: 10, background: "transparent", color: favorite ? "#e0a000" : "var(--kdn-muted)", cursor: favoriteEnabled ? "pointer" : "default", opacity: favoriteEnabled ? 1 : .45 }}><Star size={17} fill={favorite ? "currentColor" : "none"} /></button></td>
            <td style={{ padding: "10px" }}>{modern ?
              <button type="button" className="ln-unit-link" aria-label={`${university} ${unit2027} 모집단위 상세`} onClick={event=>openMajor(key,event)}>
                <b>{university}</b><span>{unit2027}</span>
                {shown && <span className="nv-compact-type" aria-hidden="true"><NaviTypeBadge kind={shown.kind}/></span>}
              </button> :
              <span style={{ display: "grid", gap: 2 }}><b style={{ fontSize: 15.5, fontWeight: 800, color: "var(--kdn-ink)" }}>{university}</b><span style={{ color: "var(--kdn-ink)", fontWeight: 700, fontSize: 15 }}>{unit2027}</span></span>}</td>
            <td style={{ padding: "10px", color: "var(--kdn-ink-soft)" }}>{[region, field].filter(Boolean).join(" · ")}</td>
            <td style={{ padding: "10px", textAlign: "center", whiteSpace: "nowrap", fontSize: 13.5, color: "var(--kdn-ink-soft)" }}>
              {modern ? <span className="nv-counts">
                {[["교과",teaching],["종합",holistic]].map(([type,items]) => {
                  const count = trackCount(items);
                  return <span key={type} data-zero={!count || undefined}><span className="nv-count-type">{type} </span>{count}</span>;
                })}
              </span> : <>교과 {trackCount(teaching)} · 종합 {trackCount(holistic)}</>}
            </td>
            {modern && <>
              <td className="no-print ln-track" aria-label={shown ? [shown.kind,shown.name,!primary ? cutoffBasis+"% 컷 없음" : gradeGapLabel(primary.gap == null ? null : -primary.gap)].filter(Boolean).join(" ") : undefined} data-side={primary?.gap == null ? undefined : Math.sign(Math.round(-primary.gap * 100))}>
                {shown ? <div className="nv-track-line has-title">
                  <NaviTypeBadge kind={shown.kind}/>
                  <div><b>{shown.name}</b>
                    {!primary ? <small>{cutoffBasis}% 컷 없음</small> : primary.gap != null && <em>{gradeGapLabel(-primary.gap)}</em>}
                  </div>
                </div> : <div className="nv-track-line">
                  {!!teaching.length !== !!holistic.length && <NaviTypeBadge kind={teaching.length ? "교과" : "종합"}/>}
                  컷 없음
                </div>}
              </td>
              {["50","70"].map(basis=>{
                const cut=basis==="50" ? shown?.cut50 : shown?.cut70;
                return <td key={basis} className="no-print ln-cut" data-cell-label={basis+"% 컷"} data-basis={basis===cutoffBasis || undefined}>
                  {cut==null ? <span aria-label="컷 자료 없음">–</span> : cut.toFixed(2)}
                </td>;
              })}
            </>}
            <td className={modern ? "ln-cut-original" : undefined} style={{ padding: "10px" }}>{modern && <span className="no-print nv-gap" data-side={primary?.gap == null ? undefined : Math.sign(Math.round(-primary.gap * 100))}>{primary?.gap == null ? "–" : gradeGapLabel(-primary.gap)}</span>}{primary ? <span className={modern ? "nv-paper" : undefined} style={{ display: "grid", gap: 1, justifyItems: "center", textAlign: "center" }}><span style={{ fontSize: 12.5, color: "var(--kdn-muted)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", maxWidth: 170 }}>{primary.kind} {primary.name}</span><span style={{ display: "inline-grid", gridTemplateColumns: "auto auto", alignItems: "baseline", gap: 8 }}><b style={{ fontSize: 16, fontWeight: 800, color: "var(--kdn-ink)", fontVariantNumeric: "tabular-nums" }}>{primary.cut.toFixed(2)}</b>{primary.gap != null && <span style={{ fontSize: 13.5, fontWeight: 800, color: primary.gap >= 0 ? "#15803d" : "#b91c1c", whiteSpace: "nowrap" }}>{Math.abs(primary.gap).toFixed(2)} {primary.gap >= 0 ? "여유" : "부족"}</span>}</span></span> : <span style={{ color: "var(--kdn-muted)" }}>컷 없음</span>}</td>
            <td className="nv-band-col" data-cell-label="지원 구간" style={{ padding: "10px" }}><span className={modern ? "nv-band-stack" : undefined} style={{ display: "flex", flexWrap: "wrap", gap: 5, justifyContent: "center" }}>{order.filter(label => counts[label]).map(label => { if (modern) return <NaviBandBadge key={label} label={label} count={counts[label]}/>; const meta = SUPPORT_META[label]; return <span key={label} data-band={label} style={{ display: "inline-flex", alignItems: "center", gap: 4, padding: "3px 9px", borderRadius: 999, border: `1px solid ${meta.border}`, background: meta.background, color: meta.color, fontSize: 12.5, fontWeight: 800 }}>{label} {counts[label]}</span>; })}{!Object.keys(counts).length && <span style={{ color: "var(--kdn-muted)" }}>{convertedGrade == null ? "학생 내신 없음" : "-"}</span>}</span></td>
            <td className="nv-min-col" data-cell-label="수능최저" style={{ padding: "10px", color: "var(--kdn-ink-soft)", fontWeight: 600 }}>{modern && !minimum.total ? <span className="nv-unlinked" title={minimumLabel}>미연결</span> : minimumLabel || <span style={{ display: "flex", gap: 6, flexWrap: "wrap", justifyContent: "center" }}>{minimum.satisfied > 0 && <span data-trend="satisfied" style={{ color: "#287348", fontWeight: 800 }}>충족 {minimum.satisfied}</span>}{minimum.unsatisfied > 0 && <span data-trend="unsatisfied" style={{ color: "#b05244", fontWeight: 800 }}>미충족 {minimum.unsatisfied}</span>}{minimum.noMinimum > 0 && <span>최저 없음 {minimum.noMinimum}</span>}{needsReview > 0 && <span>확인 {needsReview}</span>}</span>}</td>
            <td data-cell-label="광덕고 지원→합격" style={{ padding: "10px", textAlign: "center" }}><SchoolTrendCell trend={schoolTrend} /></td>
            <td style={{ padding: "10px 16px 10px 10px", textAlign: "right" }}><button type="button" className="nv-show-detail" aria-expanded={open} onClick={event => modern && !open ? openMajor(key,event) : setOpenKey(open ? "" : key)} style={{ display: "inline-flex", alignItems: "center", gap: 4, minHeight: 36, padding: "0 10px", whiteSpace: "nowrap", borderRadius: 10, border: "1px solid var(--kdn-line)", background: "transparent", color: "var(--kdn-ink)", fontSize: 13.5, fontWeight: 800, cursor: "pointer" }}>{open ? "접기" : "상세"}{open ? <ChevronUp size={14} /> : modern ? <ChevronRight size={14} /> : <ChevronDown size={14} />}</button></td>
          </tr>
          {open && <tr style={{ background: "var(--kdn-accent-soft)" }}><td colSpan={modern ? 10 + 2 * Number(hasGrade) + Number(hasMinimum) : 9} style={{ padding: "0 16px 16px" }}><NaviRowDetail row={row} minimums={minimums} minimumEvaluations={minimumEvaluations} minimumImprovements={minimumImprovements} convertedGrade={convertedGrade} cutoffBasis={cutoffBasis} mockGrades={mockGrades} schoolTrend={schoolTrend} onOpenCases={onOpenCases} onOpenCard={onOpenCard ? () => onOpenCard(row) : null} /></td></tr>}
        </React.Fragment>;
      })}</tbody>
    </table>
    {/* 이 쪽에 최저 자료가 없다는 안내는 표를 밀어내지 않게 표 아래에 둔다. */}
    {modern && hasGrade && !hasMinimum && <div className="nv-list-context is-foot no-print"><span><b>수능 최저</b> 현재 페이지 자료 미연결</span></div>}
  </div>}</>;
}

// 같은 이름 전형(합쳐진 2026 모집단위)은 하나로 셉니다.
const trackCount = (list = []) => new Set(list.map(item => naviNameKey(item?.[0]) || item?.[0])).size;
// 모집단위 한 곳의 대표 전형: 학생 9등급과 컷이 가장 가까운 전형(학생 성적이 없으면 첫 전형).
function rowPrimaryTrack(row, convertedGrade, cutoffBasis = "70") {
  const tracks = [...(row?.[7] || []).map(item => ({ kind: "교과", item })), ...(row?.[8] || []).map(item => ({ kind: "종합", item }))]
    .filter(({ item }) => validGrade(cutoffValue(item, cutoffBasis)) != null);
  if (!tracks.length) return null;
  const grade = validGrade(convertedGrade);
  const pick = grade == null ? tracks[0] : tracks.reduce((best, entry) => Math.abs(cutoffValue(entry.item, cutoffBasis) - grade) < Math.abs(cutoffValue(best.item, cutoffBasis) - grade) ? entry : best);
  const cut = Number(cutoffValue(pick.item, cutoffBasis));
  return { ...pick, name: pick.item[0], cut50: validGrade(pick.item[1]), cut70: validGrade(pick.item[2]), cut, gap: grade == null ? null : cut - grade, band: supportBand(grade, cut), count: tracks.length };
}
// 환산 내신과 공개 컷은 모두 9등급 기준입니다. 5등급을 넘는 위치도 서로 구별합니다.
const RESULT_SCALE = [1, 9];
const RESULT_TICKS = [1, 3, 5, 7, 9];
const scalePos = value => `${Math.min(100, Math.max(0, ((Number(value) - RESULT_SCALE[0]) / (RESULT_SCALE[1] - RESULT_SCALE[0])) * 100))}%`;
function rowFavoriteItem(row) {
  const [, region, , university, , unit2027, field] = row;
  return { source: "susiNaviBeta", university, universityKey: universityIdentityKey(university, region), campus: universityCampus(university, region), department: unit2027, admissionType: "", sourceLabel: "수시NAVI Beta", region, field, note: "2027 수시NAVI Beta 모집단위" };
}

// 결과 시안 B: 모집단위 카드 격자. 대표 전형의 컷 차이를 크게, 50~70% 컷 구간과 학생 위치를 눈금으로.
export function NaviResultGrid({ rows = [], convertedGrade, cutoffBasis = "70", isFavorite, favoriteEnabled, onToggleFavorite, onOpenCases, onOpenCard, mockGrades = null }) {
  const grade = validGrade(convertedGrade);
  const [openKey, setOpenKey] = useState("");
  return <div className="kdn-rgrid">{rows.map(({ row, minimums, minimumEvaluations, minimumImprovements, schoolTrend }, index) => {
    const [, region, , university, , unit2027, field] = row;
    const key = `${universityIdentityKey(university, region)}-${unitIdentityKey(unit2027)}-${compactText(field || "공통")}-${index}`;
    const track = rowPrimaryTrack(row, grade, cutoffBasis);
    const band = track?.band;
    const minimum = minimumEvaluationSummary(minimumEvaluations || []);
    const favorite = isFavorite?.(row);
    const zone = track && track.cut50 != null && track.cut70 != null ? [Math.min(track.cut50, track.cut70), Math.max(track.cut50, track.cut70)] : null;
    return <React.Fragment key={key}><article data-navi-row-key={key.replace(/-\d+$/, "")} className={`kdn-rcard${openKey === key ? " is-open" : ""}`} style={{ "--band": band?.color || "#8a93a3", "--band-bg": band?.background || "var(--kdn-surface-2)" }}>
      <div className="kdn-rcard-head">
        <div><small>{university}{track && <> · <NaviTypeBadge kind={track.kind}/> {track.name}</>}</small><b>{unit2027}</b></div>
        {band ? <NaviBandBadge label={band.label}/> : <span className="kdn-rcard-tag is-none">판정 전</span>}
      </div>
      <div className="kdn-rcard-gap">{track?.gap != null ? Math.round(-track.gap * 100) === 0 ? <><b>컷과 동일</b><span>{cutoffBasis}% 컷 {track.cut.toFixed(2)}</span></> : <><b>{track.gap >= 0 ? "+" : "−"}{Math.abs(track.gap).toFixed(2)}</b><span>{cutoffBasis}% 컷 {track.cut.toFixed(2)}{track.gap >= 0 ? "보다 여유" : "보다 부족"}</span></> : <span>{track ? `${cutoffBasis}% 컷 ${track.cut.toFixed(2)}` : "입시결과 없음"}</span>}</div>
      <div className="kdn-rcard-scale" aria-hidden="true"><i className="t" />{zone && <i className="z" style={{ left: scalePos(zone[0]), width: `calc(${scalePos(zone[1])} - ${scalePos(zone[0])})` }} />}{grade != null && <i className="me" style={{ left: scalePos(grade) }} />}</div>
      <div className="kdn-rcard-axis" aria-hidden="true">{RESULT_TICKS.map(value => <span key={value}>{value}</span>)}</div>
      <div className="kdn-rcard-foot">
        <span className={minimum.unsatisfied > 0 ? "is-bad" : minimum.satisfied > 0 ? "is-ok" : ""}>{minimumSummaryLabel(minimum) || (minimum.unsatisfied > 0 ? `최저 미충족 ${minimum.unsatisfied}` : minimum.satisfied > 0 ? `최저 충족 ${minimum.satisfied}` : "최저 확인 필요")}</span>
        <small>{[region, field].filter(Boolean).join(" · ")}{track?.count > 1 ? ` · 전형 ${track.count}개` : ""}</small>
        <button type="button" aria-pressed={!!favorite} disabled={!favoriteEnabled} onClick={() => onToggleFavorite?.(rowFavoriteItem(row))}><Star size={15} fill={favorite ? "currentColor" : "none"} />{favorite ? "저장됨" : "관심"}</button>
        <button type="button" className="kdn-rcard-more" aria-expanded={openKey === key} onClick={() => setOpenKey(openKey === key ? "" : key)}>{openKey === key ? "접기" : "상세"}</button>
      </div>
    </article>
    {openKey === key && <div className="kdn-rgrid-detail"><div className="kdn-rgrid-detail-head"><b>{university} · {unit2027}</b><button type="button" onClick={() => setOpenKey("")}>닫기 ✕</button></div><NaviRowDetail row={row} minimums={minimums} minimumEvaluations={minimumEvaluations} minimumImprovements={minimumImprovements} convertedGrade={convertedGrade} cutoffBasis={cutoffBasis} mockGrades={mockGrades} schoolTrend={schoolTrend} onOpenCases={onOpenCases} onOpenCard={onOpenCard ? () => onOpenCard(row) : null} /></div>}
    </React.Fragment>;
  })}</div>;
}

// 결과 시안 C: 컷 분포 지도. 점 하나 = 모집단위(대표 전형 컷), 가로 = 컷, 줄 = 계열, 주황 선 = 학생.
export function NaviResultMap({ rows = [], convertedGrade, cutoffBasis = "70", isFavorite, favoriteEnabled, onToggleFavorite }) {
  const grade = validGrade(convertedGrade);
  const [selectedKey, setSelectedKey] = useState("");
  const points = useMemo(() => rows.slice(0, 600).map((entry, index) => {
    const { row } = entry;
    const track = rowPrimaryTrack(row, grade, cutoffBasis);
    if (!track) return null;
    return { entry, track, key: `${universityIdentityKey(row[3], row[1])}-${unitIdentityKey(row[5])}-${compactText(row[6] || "공통")}-${index}`, field: String(row[6] || "기타").trim() || "기타" };
  }).filter(Boolean), [rows, grade, cutoffBasis]);
  const lanes = useMemo(() => {
    const counts = {};
    points.forEach(point => { counts[point.field] = (counts[point.field] || 0) + 1; });
    const top = Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([name]) => name);
    return Object.keys(counts).length > top.length ? [...top, "그 외"] : top;
  }, [points]);
  const laneOf = point => (lanes.includes(point.field) ? point.field : "그 외");
  const selected = points.find(point => point.key === selectedKey) || points[0] || null;
  const bands = ["상향", "소신", "적정", "안정", "하향"];
  const bandCounts = {};
  points.forEach(point => { if (point.track.band) bandCounts[point.track.band.label] = (bandCounts[point.track.band.label] || 0) + 1; });
  if (!points.length) return <div className="kdn-rmap-empty">컷 자료가 있는 모집단위가 없습니다.</div>;
  const favorite = selected ? isFavorite?.(selected.entry.row) : false;
  return <div className="kdn-rmap">
    <section className="kdn-rmap-chart">
      <div className="kdn-rmap-head"><div><b>컷 분포 지도</b><span>점 하나 = 모집단위 · 가로 = {cutoffBasis}% 컷(왼쪽일수록 높은 성적) · 주황 선 = 학생{grade != null ? ` ${grade.toFixed(2)}` : ""}</span></div>
        <div className="kdn-rmap-legend">{bands.filter(label => bandCounts[label]).map(label => <span key={label} style={{ color: SUPPORT_META[label].color }}><i style={{ background: SUPPORT_META[label].color }} />{label} {bandCounts[label]}</span>)}</div></div>
      <div className="kdn-rmap-plot" style={{ "--lanes": lanes.length }}>
        {lanes.map((lane, index) => <div key={lane} className="kdn-rmap-lane" style={{ gridRow: index + 1 }}><span>{lane}</span><div /></div>)}
        <div className="kdn-rmap-dots">
          {points.map((point, index) => {
            const lane = lanes.indexOf(laneOf(point));
            const jitter = ((index * 37) % 60) / 100 - 0.3;
            const color = point.track.band?.color || "#8a93a3";
            const on = selected?.key === point.key;
            return <button key={point.key} type="button" data-kdn-bare className={on ? "is-on" : ""} title={`${point.entry.row[3]} ${point.entry.row[5]} · ${point.track.cut.toFixed(2)}`} aria-label={`${point.entry.row[3]} ${point.entry.row[5]} 컷 ${point.track.cut.toFixed(2)}`}
              onClick={() => setSelectedKey(point.key)} style={{ left: scalePos(point.track.cut), top: `calc(${((lane + 0.5 + jitter * 0.6) / lanes.length) * 100}%)`, background: color }} />;
          })}
          {grade != null && <><i className="kdn-rmap-me" style={{ left: scalePos(grade) }} /><b className="kdn-rmap-me-tip" style={{ left: scalePos(grade) }}>{grade.toFixed(2)}</b></>}
        </div>
        <div className="kdn-rmap-axis">{RESULT_TICKS.map(value => <span key={value}>{value.toFixed(1)}</span>)}</div>
      </div>
      {rows.length > 600 && <small className="kdn-rmap-note">앞쪽 600곳만 표시합니다. 필터로 범위를 좁혀 보세요.</small>}
    </section>
    {selected && <aside className="kdn-rmap-detail">
      <span className="kdn-rmap-eyebrow">선택한 모집단위</span>
      <div><small>{selected.entry.row[3]} · {selected.track.kind} {selected.track.name}</small><b>{selected.entry.row[5]}</b></div>
      {selected.track.band && <div className="kdn-rmap-verdict"><span style={{ background: selected.track.band.color }}>{selected.track.band.label}</span>{selected.track.gap != null && <em>컷보다 <b>{Math.abs(selected.track.gap).toFixed(2)}</b> {selected.track.gap >= 0 ? "여유" : "부족"}</em>}</div>}
      <dl>
        <div><dt>50% 컷</dt><dd>{selected.track.cut50 != null ? selected.track.cut50.toFixed(2) : "-"}</dd></div>
        <div><dt>70% 컷</dt><dd>{selected.track.cut70 != null ? selected.track.cut70.toFixed(2) : "-"}</dd></div>
        <div><dt>지역 · 계열</dt><dd>{[selected.entry.row[1], selected.entry.row[6]].filter(Boolean).join(" · ") || "-"}</dd></div>
        <div><dt>전형 수</dt><dd>교과 {(selected.entry.row[7] || []).length} · 종합 {(selected.entry.row[8] || []).length}</dd></div>
      </dl>
      <button type="button" className="kdn-rmap-fav" aria-pressed={!!favorite} disabled={!favoriteEnabled} onClick={() => onToggleFavorite?.(rowFavoriteItem(selected.entry.row))}><Star size={16} fill={favorite ? "currentColor" : "none"} />{favorite ? "관심 대학에 저장됨" : "관심 대학에 저장"}</button>
    </aside>}
  </div>;
}

// 새 UI 결과 카드 오른쪽 핵심 숫자(참고 사이트의 '12위 / 186명' 방식): 적정 이상(적정·안정·하향) 전형 수 / 전체 전형 수.
function ResultKeyFigure({ tracks = [], convertedGrade, cutoffBasis = "70" }) {
  const labels = tracks.map(item => supportBand(convertedGrade, cutoffValue(item, cutoffBasis))?.label).filter(Boolean);
  if (!tracks.length) return null;
  const good = labels.filter(label => ["적정", "안정", "하향"].includes(label)).length;
  return <div style={{ display: "grid", gap: 2, padding: "8px 16px", borderLeft: "1px solid var(--kdn-line)", minWidth: 128 }}>
    <span style={{ fontSize: 13, fontWeight: 700, color: "var(--kdn-muted)" }}>적정 이상 전형</span>
    <b style={{ fontSize: 30, fontWeight: 800, lineHeight: 1.05, color: "var(--kdn-ink)" }}>{labels.length ? good : "-"}<small style={{ fontSize: 16, fontWeight: 700, color: "var(--kdn-muted)" }}> / {tracks.length}</small></b>
    <span style={{ fontSize: 12.5, fontWeight: 600, color: "var(--kdn-muted)" }}>{labels.length ? `${cutoffBasis}%컷 기준` : validGrade(convertedGrade) == null ? "학생 내신 입력 필요" : `${cutoffBasis}% 컷 없음`}</span>
  </div>;
}

// 새 UI 상세 카드(펼침): 상담 D안처럼 왼쪽에 전형 목록(판정·최저 배지), 오른쪽에 고른 전형 하나의
// 컷·차이·수능최저·NAVI 사례·수시지원 추가. 세로로 길게 늘어놓지 않고 한 화면 안에서 고릅니다.
function NaviCardDetail({ row, minimums = [], minimumEvaluations = [], minimumImprovements = [], convertedGrade, cutoffBasis = "70", caseStats = [], conversionGroup, mockGrades = null, supportPlan = [], onAddSupportPlan, onOpenWorkspace, recommendation, recommendationStatus, recommendationProgress, studentSubjects = [], courseRules = [], changes2028 = [], schedules = [] }) {
  const [, region, , university, unit2026, unit2027, field, teaching = [], holistic = [], regular] = row;
  const minimumFor = name => {
    const key = trackMatchKey(name);
    const index = minimums.findIndex(item => { const other = trackMatchKey(item?.[3] || item?.[2]); return other && key && (other === key || other.includes(key) || key.includes(other)); });
    return index >= 0 ? { index, evaluation: minimumEvaluations[index], improvement: minimumImprovements[index] } : null;
  };
  const entries = [];
  const usedMinimum = new Set();
  // 같은 이름의 전형(2026 모집단위 여러 곳이 합쳐진 경우)은 한 줄로 묶고 컷은 가운데값을 씁니다.
  [["교과", teaching], ["종합", holistic]].forEach(([kind, list]) => {
    const groups = new Map();
    (list || []).forEach(item => { const name = item[0] || kind; const key = naviNameKey(name) || name; if (!groups.has(key)) groups.set(key, { name, items: [] }); groups.get(key).items.push(item); });
    Array.from(groups.values()).forEach(({ name, items }, index) => {
      const minimum = minimumFor(name);
      if (minimum) usedMinimum.add(minimum.index);
      const item = items.length > 1 ? [name, median(items.map(value => value[1])), median(items.map(value => value[2]))] : items[0];
      const cut = cutoffValue(item, cutoffBasis);
      const variants = items.length > 1 ? items.map(value => ({ cut50: value[1], cut70: value[2], source: value[5] || "" })) : [];
      entries.push({ key: `${kind}-${index}`, kind, name, item, count: items.length, variants, inverted: items.some(value => cutsInverted(value[1], value[2])), minimum, band: supportBandFor(convertedGrade, cut), cut });
    });
  });
  const ruleShort = ev => ev?.threshold != null && ev?.count ? (ev.ruleType === "each" ? `${ev.count}개 각 ${ev.threshold}` : `${ev.count}합 ${ev.threshold}`) : (ev?.year ? `${ev.year}` : "");
  const minimumOnly = minimums.map((item, index) => ({ item, index })).filter(({ index }) => !usedMinimum.has(index) && minimumEvaluations[index]);
  const nameCount = {};
  minimumOnly.forEach(({ item }) => { const name = item?.[3] || item?.[2] || "전형"; nameCount[name] = (nameCount[name] || 0) + 1; });
  minimumOnly.forEach(({ item, index }) => { const name = item?.[3] || item?.[2] || "전형"; const ev = minimumEvaluations[index]; entries.push({ key: `min-${index}`, kind: item?.[2] || "최저", name: nameCount[name] > 1 && ruleShort(ev) ? `${name} · ${ruleShort(ev)}` : name, minimumOnly: true, minimum: { evaluation: ev, improvement: minimumImprovements[index] } }); });
  if (regular) entries.push({ key: "regular", kind: "정시", name: regular[0] || "일반전형", regular });
  const defaultKey = (() => { const graded = entries.filter(entry => entry.band); if (!graded.length) return entries[0]?.key || ""; return graded.sort((a, b) => Math.abs(a.band.diff) - Math.abs(b.band.diff))[0].key; })();
  const [pickedKey, setPickedKey] = useState("");
  const active = entries.find(entry => entry.key === pickedKey) || entries.find(entry => entry.key === defaultKey) || null;
  const minBadge = evaluation => {
    if (!evaluation) return null;
    const map = { satisfied: ["ok", "최저 충족"], unsatisfied: ["no", "최저 미충족"], "no-minimum": ["none", "최저 없음"], manual: ["rv", "원문 확인"], unavailable: ["rv", "성적 필요"] };
    const [tone, label] = map[evaluation.status] || ["rv", "확인 필요"];
    return <span className={`mb ${tone}`}>{label}</span>;
  };
  const planItem = active && !active.minimumOnly && !active.regular ? { university, region, department: unit2027, field, admissionType: active.kind, track: active.name, trackYear: 2026, source: "NAVI 통합 기준" } : null;
  const inPlan = planItem && supportPlan.some(value => supportPlanItemKey(value) === supportPlanItemKey(planItem));
  const stat = active?.item ? bestCaseStat(caseStats, university, region, active.item[0], active.kind, conversionGroup) : null;
  const cuts = stat ? caseCutForGroup(stat, conversionGroup) : null;
  const hasGrade = validGrade(convertedGrade) != null;
  const margin = active?.band ? -active.band.diff : null;
  const evaluation = active?.minimum?.evaluation;
  const calc = evaluation && ["satisfied", "unsatisfied"].includes(evaluation.status) && (evaluation.selectedSubjects || []).length > 0 && evaluation.threshold != null;
  return <div className="kdn-ncd">
    <div className="kdn-ncd-meta">
      <span>{unit2026 && unit2026 !== unit2027 ? <>2026 <b>{unit2026}</b> → 2027 <b>{unit2027}</b></> : <>2026·2027 모집단위 같음</>}</span>
      <span>전형을 고르면 오른쪽에 컷·수능최저·사례가 보여요</span>
    </div>
    {!entries.length ? <div className="kdn-ncd-empty">이 모집단위에 연결된 전형 자료가 없습니다.</div> : <div className="kdn-ncd-split">
      <ul className="kdn-ncd-list" aria-label="전형 목록">{entries.map(entry => <li key={entry.key}>
        <button type="button" data-kdn-bare className={entry.key === active?.key ? "is-on" : ""} onClick={() => setPickedKey(entry.key)}>
          <span className="top"><NaviTypeBadge kind={entry.kind}/><b>{entry.name}</b></span>
          <span className="bot">{entry.regular ? <small>70% 백분위 {entry.regular[2] ?? "-"}</small> : entry.minimumOnly ? <small>컷 자료 없음</small> : <small>{cutoffBasis}%컷 {validGrade(entry.cut) == null ? "-" : Number(entry.cut).toFixed(2)}{entry.count > 1 ? ` · ${entry.count}곳 가운데값` : ""}</small>}{entry.band && <NaviBandBadge label={entry.band.label}/>}{minBadge(entry.minimum?.evaluation)}</span>
        </button>
      </li>)}</ul>
      {active && <div className="kdn-ncd-pane">
        <header><NaviTypeBadge kind={active.kind}/><b>{active.name}</b>{active.band && <NaviBandBadge label={active.band.label}/>}</header>
        {active.regular ? <div className="kdn-ncd-grid">
          <span className="box"><small>70% 백분위</small><b>{active.regular[2] ?? "-"}</b></span>
          <span className="box wide"><small>영어·한국사</small><b className="sm">{active.regular[3] || "확인 필요"}</b></span>
          <p className="note">{active.regular[4] || active.regular[1] || "대학별 반영영역 확인 필요"} · 2026 참고</p>
        </div> : !active.minimumOnly && <>
          <div className="kdn-ncd-grid">
            <span className={`box${hasGrade ? " me" : ""}`}><small>내 환산</small><b>{hasGrade ? Number(convertedGrade).toFixed(2) : "-"}</b></span>
            <span className={`box${cutoffBasis === "50" ? " on" : ""}`}><small>50%컷</small><b>{validGrade(active.item[1]) == null ? "-" : Number(active.item[1]).toFixed(2)}</b></span>
            <span className={`box${cutoffBasis !== "50" ? " on" : ""}`}><small>70%컷</small><b>{validGrade(active.item[2]) == null ? "-" : Number(active.item[2]).toFixed(2)}</b></span>
            <span className={`box gap${margin == null ? "" : margin >= 0 ? " up" : " down"}`}><small>{cutoffBasis}%컷과 차이</small><b>{margin == null ? "-" : `${Math.abs(margin).toFixed(2)} ${margin >= 0 ? "여유" : "부족"}`}</b></span>
          </div>
          {active.variants?.length > 1 && <div className="kdn-ncd-var"><b>같은 전형 컷이 {active.variants.length}개 공개됨 · 위 값은 가운데값</b>{unitParts(unit2026).length > 1 && <small>2026 {unitParts(unit2026).join(" · ")} → 2027 {unit2027} 통합</small>}
            <ul>{active.variants.map((value, index) => <li key={index}><span>{value.source || `자료 ${index + 1}`}</span><span>50% <b>{validGrade(value.cut50) == null ? "-" : Number(value.cut50).toFixed(2)}</b></span><span>70% <b>{validGrade(value.cut70) == null ? "-" : Number(value.cut70).toFixed(2)}</b></span></li>)}</ul>
          </div>}
          {active.inverted && <p className="kdn-ncd-warn">50%컷이 70%컷보다 낮게(숫자가 크게) 공개된 자료가 있습니다. 대학 원자료를 확인하세요.</p>}
          <small className="src">대학 공개 2026 입시결과 · {cutoffBasis}%컷 기준 판정</small>
        </>}
        {!active.regular && <section className="sub"><h6>수능최저 {evaluation?.year ? <small>{evaluation.year}학년도</small> : null}{minBadge(evaluation)}</h6>
          {calc ? <MinimumCalcStrip className="is-compact" grades={mockGrades} result={evaluation} advice={evaluation.status === "unsatisfied" ? active.minimum.improvement : null} />
            : <p className="why">{!evaluation ? "연결된 수능최저 자료가 없습니다." : evaluation.status === "no-minimum" ? "이 전형은 수능최저가 없습니다." : evaluation.status === "manual" ? (evaluation.ruleText || "요강 원문 확인 필요") : (evaluation.reason || "판정할 수 없습니다.")}</p>}
        </section>}
        {cuts?.[0] ? <CaseDistribution cuts={cuts} cutoffBasis={cutoffBasis} /> : null}
        {planItem && onAddSupportPlan && <div className="act"><SupportPlanButton compact active={inPlan} onClick={() => inPlan ? onOpenWorkspace?.() : onAddSupportPlan(planItem)}>{inPlan ? "저장됨 · 지원 구성 보기" : "수시지원 추가"}</SupportPlanButton></div>}
      </div>}
    </div>}
    <details className="kdn-ncd-more"><summary>권장과목 · 전형 상세자료</summary>
      <div className="body"><RecommendedSubjectPanel recommendation={recommendation} status={recommendationStatus} progress={recommendationProgress} studentSubjects={studentSubjects} /><RelatedInfo courseRules={courseRules} changes2028={changes2028} schedules={schedules} /></div>
    </details>
  </div>;
}

// 카드마다 같은 전형·컷·차이·판정 열을 유지합니다. 50/70 중 한쪽만 있는 자료도 다른 컷으로 판정하지 않습니다.
function NaviCutTable({ tracks, student, basis, onMore }) {
  if (!tracks.length) return <p className="ln-navi-no-cut">공개된 교과·종합 컷이 없습니다. 상세에서 정시와 수능최저를 확인하세요.</p>;
  const grade = validGrade(student);
  const fmt = value => validGrade(value)?.toFixed(2) ?? "–";
  const shown = tracks.slice(0, 4);
  return <>
    <table className="ln-cuts-table" aria-label={`전형별 컷과 지원 구간 · ${basis}% 컷 기준`}>
      <thead><tr>
        <th scope="col">전형</th>
        {["50", "70"].map(key => <th key={key} scope="col" data-basis={basis === key || undefined}>{key}%<span> 컷</span></th>)}
        <th scope="col">성적 차이{grade != null && <span className="ln-cut-student"> · 9등급 환산 {fmt(student)}</span>}</th><th scope="col">판정</th>
      </tr></thead>
      <tbody>{shown.map((item, i) => {
        const band = grade == null ? null : supportBandFor(grade, basis === "50" ? item.cut50 : item.cut70);
        const gap = band ? -band.diff : null;
        return <tr key={i}>
          <th scope="row">
            <span className="ln-track-name"><NaviTypeBadge kind={item.kind}/>{item.name || item.kind}</span>
            {item.count > 1 && <small>모집단위 {item.count}곳 · 가운데값{item.range && ` (${basis}% 컷 ${fmt(item.range[0])}~${fmt(item.range[1])})`}</small>}
            {item.inverted && <small className="ln-inverted">50%·70% 컷 역전 · 원자료 확인</small>}
          </th>
          <td data-basis={basis === "50" || undefined}>{fmt(item.cut50)}</td>
          <td data-basis={basis === "70" || undefined}>{fmt(item.cut70)}</td>
          <td>{gap == null ? "–" : <span className="ln-track-gap" data-side={gap < 0 ? "short" : "clear"}>
            <MarginBar margin={gap}/><b>{Math.abs(gap).toFixed(2)} {gap === 0 ? "동일" : gap < 0 ? "부족" : "여유"}</b>
          </span>}</td>
          <td>{band ? <NaviBandBadge label={band.label}/> : <span className="ln-no-band">{grade == null ? "내신 없음" : "컷 없음"}</span>}</td>
        </tr>;
      })}</tbody>
    </table>
    {tracks.length > shown.length && <button type="button" className="ln-show-tracks" onClick={onMore}>외 {tracks.length - shown.length}개 전형 더 보기</button>}
  </>;
}

function ResultCard({ focused = false, mockGrades = null, row, minimums, minimumEvaluations = [], minimumHistories = [], minimumImprovements = [], latestMockLabel = "", courseRules = [], changes2028 = [], schedules = [], caseStats = [], recommendation = null, recommendationStatus = "ready", recommendationProgress: recommendationProgressData = null, studentSubjects = [], schoolTrend = null, conversionGroup, convertedGrade, cutoffBasis = "70", favorite, favoriteEnabled, onToggleFavorite, onOpenCases, onConnectUniversity, onAddSupportPlan, supportPlan = [], onAddCompare, compareTray = [], onOpenWorkspace }) {
  const light = useLightCollege();
  const [open, setOpen] = useState(focused);
  const [detailTab, setDetailTab] = useState("all");
  const cardRef = useRef(null);
  useEffect(() => { if (!focused) return; setOpen(true); const timer = setTimeout(() => cardRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 60); return () => clearTimeout(timer); }, [focused]);
  const [regionGroup, region, detailRegion, university, unit2026, unit2027, field, teaching, holistic, regular] = row;
  const minimumSummary = minimumEvaluationSummary(minimumEvaluations);
  const favoriteItem = {
    source: "susiNaviBeta",
    university,
    universityKey: universityIdentityKey(university, region),
    campus: universityCampus(university, region),
    department: unit2027,
    admissionType: "",
    sourceLabel: "수시NAVI Beta",
    region,
    field,
    note: "2027 수시NAVI Beta 모집단위",
  };
  const compareItem = { university, region, department: unit2027, field };
  const compareActive = compareTray.some(item => compareItemKey(item) === compareItemKey(compareItem));
  const tabs = [
    ["all", "전체"],
    ["teaching", `교과 ${teaching?.length || 0}`],
    ["holistic", `종합 ${holistic?.length || 0}`],
    ["regularMinimum", `정시·최저 ${(regular ? 1 : 0) + (minimums?.length || 0)}`],
  ];
  const tracks = isNewUi() ? groupCutItems([
    ...(teaching || []).map(item => ({ kind: "교과", name: item[0], cut50: item[1], cut70: item[2] })),
    ...(holistic || []).map(item => ({ kind: "종합", name: item[0], cut50: item[1], cut70: item[2] }))
  ], cutoffBasis) : [];
  return (
    <article ref={cardRef} className={isNewUi() && !open ? "susi-beta-result-card kdn-rc-compact" : "susi-beta-result-card"} style={{ ...ui.resultCard, scrollMarginTop: 150 }}>
      <div className={isNewUi() && !open ? "kdn-rc-top" : undefined} style={isNewUi() && !open ? undefined : { display: "contents" }}>
      <div className="kdn-rc-summary" style={ui.resultSummary}>
        <div style={ui.resultSummaryIdentity} className="ln-navi-identity">
          {isNewUi() ? <>
            <div className="nv-unit"><h3>{university}</h3><b>{unit2027}</b></div>
            <span>{[regionGroup,region,detailRegion,field].filter(Boolean).join(" · ")}</span>
            <span>교과 {trackCount(teaching || [])} · 종합 {trackCount(holistic || [])} · 수능최저 {minimums?.length || 0}건</span>
          </> : <>
            <div style={ui.universityLine}><span style={ui.resultEntityLabel}>대학</span><h3 style={ui.universityName}>{university}</h3><span style={ui.fieldBadge}>{field}</span><span style={ui.naviInlineBadge}>NAVI 통합 데이터</span></div>
          <div style={ui.resultDepartmentLine}><span style={ui.resultEntityLabel}>2027 모집단위</span><b style={ui.unitTitle}>{unit2027}</b></div>
          <span style={ui.location}>{[regionGroup, region, detailRegion].filter(Boolean).join(" · ")}</span>
          {isNewUi() && <span style={{ fontSize: 15, fontWeight: 700, color: "var(--kdn-ink-soft)", marginTop: 2 }}>교과 {trackCount(teaching || [])} · 종합 {trackCount(holistic || [])} · 수능최저 {minimums?.length || 0}건</span>}
          </>}
          {minimumSummary.unsatisfied > 0 && <span style={ui.minimumAlertBadge}><AlertTriangle size={12}/>{minimumSummary.unsatisfied === minimumSummary.total ? "수능최저 미충족" : `수능최저 일부 미충족 ${minimumSummary.unsatisfied}건`}</span>}
        </div>
        {isNewUi() && <ResultKeyFigure tracks={tracks.map(item => [item.name, item.cut50, item.cut70])} convertedGrade={convertedGrade} cutoffBasis={cutoffBasis} />}
        <div className="kdn-hide-new" style={ui.resultQuickStats}>
          <span><small>교과전형</small><b>{teaching?.length || 0}개</b></span>
          <span><small>종합전형</small><b>{holistic?.length || 0}개</b></span>
          <span><small>수능최저</small><b>{minimums?.length || 0}건</b></span>
        </div>
        <div className="ln-navi-actions" style={ui.resultActions}>
          <button type="button" aria-label={`${university} ${unit2027} 즐겨찾기`} aria-pressed={!!favorite} title={favoriteEnabled ? (favorite ? "즐겨찾기 해제" : "즐겨찾기 추가") : "학생을 먼저 선택하세요"} disabled={!favoriteEnabled} onClick={() => onToggleFavorite?.(favoriteItem)} style={{ ...ui.favoriteBtn, ...(favorite ? ui.favoriteBtnActive : {}), ...(!favoriteEnabled ? ui.favoriteBtnDisabled : {}) }}><Star size={16} fill={favorite ? "currentColor" : "none"}/></button>
          <button type="button" onClick={() => compareActive ? onOpenWorkspace?.() : onAddCompare?.(compareItem)} style={{ ...ui.compareAddButton, ...(compareActive ? ui.compareAddButtonActive : {}) }}>{compareActive ? "대학 비교 보기" : "대학 비교에 담기"}</button>
          <button type="button" onClick={onConnectUniversity} style={ui.resultConnectButton}><Network size={15}/>{isNewUi() ? "비슷한 대학 찾기" : "이 대학과 비슷한 대학 찾기"}</button>
          <button type="button" aria-expanded={open} onClick={() => setOpen(value => !value)} style={ui.resultToggle}>{open ? <ChevronUp size={16}/> : <ChevronDown size={16}/>} {open ? "상세 접기" : "상세 펼치기"}</button>
        </div>
      </div>
      {isNewUi() && !open && <div className="kdn-rc-cuts">
        {light
          ? <NaviCutTable tracks={tracks} student={convertedGrade} basis={cutoffBasis} onMore={() => setOpen(true)}/>
          : tracks.length ? <CutStrip compact title="전형별 컷 요약" items={tracks} studentGrade={convertedGrade} cutoffBasis={cutoffBasis} onMore={() => setOpen(true)} />
          : <div className="kdn-rc-nocut">이 모집단위는 공개된 교과·종합 컷이 없습니다. 상세를 펼쳐 정시·수능최저를 확인하세요.</div>}
      </div>}
      </div>
      {open && isNewUi() && <NaviCardDetail row={row} minimums={minimums} minimumEvaluations={minimumEvaluations} minimumImprovements={minimumImprovements} convertedGrade={convertedGrade} cutoffBasis={cutoffBasis} caseStats={caseStats} conversionGroup={conversionGroup} mockGrades={mockGrades} supportPlan={supportPlan} onAddSupportPlan={onAddSupportPlan} onOpenWorkspace={onOpenWorkspace} recommendation={recommendation} recommendationStatus={recommendationStatus} recommendationProgress={recommendationProgressData} studentSubjects={studentSubjects} courseRules={courseRules} changes2028={changes2028} schedules={schedules} />}
      {open && !isNewUi() && <div className="kdn-result-body" style={ui.resultCardBody}>
        <div className="susi-beta-result-identity" style={ui.resultIdentity}>
          <b style={ui.identityLabel}>NAVI 모집단위 연결 정보</b>
          <span style={ui.identitySourceNote}>경기도교육청 제공 2027 모집단위와<br/>대학 공개 2026 입시결과를 연결한 정보입니다.</span>
          {unit2026 && unit2026 !== unit2027 ? <div style={ui.previousUnit}><span>2026 모집단위</span><b>{unit2026}</b><span>2027 모집단위 <strong>{unit2027}</strong>(으)로 연결됩니다.</span></div> : <div style={ui.sameUnitNote}>2026·2027 모집단위명이 동일합니다.</div>}
          <div style={ui.detailTabGuide}><b>정보 항목</b><span>교과·종합·정시·수능최저 중 필요한 항목만 선택해 넓게 볼 수 있습니다.</span></div>
          <RecommendedSubjectPanel recommendation={recommendation} status={recommendationStatus} progress={recommendationProgressData} studentSubjects={studentSubjects} />
          <RelatedInfo courseRules={courseRules} changes2028={changes2028} schedules={schedules} />
        </div>
        <div style={ui.resultDetailArea}>
          <div className="susi-beta-detail-tabs" style={ui.detailTabs} role="tablist" aria-label={`${university} ${unit2027} 상세 정보`}>
            {tabs.map(([key, label]) => <button type="button" key={key} role="tab" aria-selected={detailTab === key} onClick={() => setDetailTab(key)} style={{ ...ui.detailTabButton, ...(detailTab === key ? ui.detailTabActive : {}) }}>{label}</button>)}
          </div>
          <div className="susi-beta-admission-columns" style={{ ...ui.admissionColumns, ...(detailTab !== "all" ? ui.admissionColumnsSingle : {}) }}>
            {(detailTab === "all" || detailTab === "teaching") && <AdmissionGroup title="교과전형" year="2026 입시결과" admissionType="교과" items={teaching} convertedGrade={convertedGrade} cutoffBasis={cutoffBasis} tone="teaching" university={university} region={region} department={unit2027} field={field} caseStats={caseStats} conversionGroup={conversionGroup} minimums={minimums} minimumEvaluations={minimumEvaluations} onAddSupportPlan={onAddSupportPlan} supportPlan={supportPlan} onOpenWorkspace={onOpenWorkspace} />}
            {(detailTab === "all" || detailTab === "holistic") && <AdmissionGroup title="종합전형" year="2026 입시결과" admissionType="종합" items={holistic} convertedGrade={convertedGrade} cutoffBasis={cutoffBasis} tone="holistic" university={university} region={region} department={unit2027} field={field} caseStats={caseStats} conversionGroup={conversionGroup} minimums={minimums} minimumEvaluations={minimumEvaluations} onAddSupportPlan={onAddSupportPlan} supportPlan={supportPlan} onOpenWorkspace={onOpenWorkspace} />}
            {(detailTab === "all" || detailTab === "regularMinimum") && <RegularGroup info={regular} />}
            {(detailTab === "all" || detailTab === "regularMinimum") && <MinimumGroup mockGrades={mockGrades} rows={minimums} evaluations={minimumEvaluations} histories={minimumHistories} improvements={minimumImprovements} latestMockLabel={latestMockLabel} />}
          </div>
        </div>
      </div>}
      <SupportTrendPanel trend={schoolTrend} light={light} compact={!open} university={university} department={unit2027} onOpenCases={onOpenCases}/>
    </article>
  );
}

function printAdmissionSummary(items = [], cutoffBasis = "50") {
  if (!items.length) return "-";
  const summary = items.slice(0, 2).map(item => {
    const grade = validGrade(cutoffValue(item, cutoffBasis));
    return `${item[0] || "전형"} ${cutoffBasis}% ${grade?.toFixed(2) ?? "–"}`;
  }).join(" / ");
  return items.length > 2 ? `${summary} 외 ${items.length - 2}개` : summary;
}
function PrintResultSheet({ rows = [], page, total, conversionMethod, conversionGroup, convertedGrade, cutoffBasis, criteria }) {
  return <section className="susi-beta-print-sheet">
    <header><div><h1>2027 수시NAVI Beta 검색 결과</h1><p>2027 모집단위 · 2026 입시결과 연결 자료</p></div><div><b>현재 페이지 {page}</b><span>전체 검색 결과 {Number(total || 0).toLocaleString()}건</span></div></header>
    <div className="print-criteria"><span>학생 9등급 환산 <b>{validGrade(convertedGrade) != null ? Number(convertedGrade).toFixed(2) : "-"}</b></span><span>환산 <b>{conversionMethodLabel(conversionMethod, conversionGroup)}</b></span><span>판정 <b>{cutoffBasis}%컷</b></span>{criteria.map(label => <span key={label}>{label}</span>)}</div>
    <table><thead><tr><th>대학</th><th>2027 모집단위</th><th>지역·계열</th><th>교과전형</th><th>종합전형</th><th>정시 참고</th><th>수능최저 · 자료연도 확인</th></tr></thead><tbody>{rows.map(({ row, minimums, minimumEvaluations = [] }, index) => <tr key={`${row[3]}-${row[5]}-${index}`}><td><b>{row[3]}</b></td><td>{row[5]}</td><td>{[row[1], row[6]].filter(Boolean).join(" · ")}</td><td>{printAdmissionSummary(row[7], cutoffBasis)}</td><td>{printAdmissionSummary(row[8], cutoffBasis)}</td><td>{row[9] ? `${row[9][0] || "일반"} · 70% ${row[9][2] ?? "-"}` : "-"}</td><td>{minimums?.slice(0, 2).map((item, i) => `${minimumEvaluations[i]?.year || "연도 확인"} ${item[3] || item[2] || "전형"}: ${minimumEvaluations[i]?.ruleText || item[8] || "확인"}`).join(" / ") || "-"}</td></tr>)}</tbody></table>
    <footer>※ 대학 공식 모집요강을 반드시 최종 확인하세요. 현재 페이지에서 최대 12개 모집단위를 인쇄합니다.</footer>
  </section>;
}

// '수시카드' 인쇄·PDF 버튼: 기존에 이 화면(지원 구성 워크스페이스)에는 인쇄 기능이 아예 없어서
// 눌러도 아무 반응이 없었습니다. PrintResultSheet와 같은 방식으로, 화면에는 보이지 않다가
// window.print() 시에만 나타나는 전용 인쇄용 표를 추가했습니다.
function PrintPlanSheet({ items = [], convertedGrade, cutoffBasis, student }) {
  const rows = items.filter(Boolean);
  const studentText = validGrade(convertedGrade) != null ? Number(convertedGrade).toFixed(2) : "-";
  return <section className="susi-beta-plan-print-sheet">
    <header><div><h1>수시 지원 구성</h1><p>2026 공개 컷 · 수능최저 연도는 전형별 표시</p></div><div><b>{student?.name ? `${student.sid || ''} ${student.name} 학생` : "학생 미선택"}</b><span>내신 9등급 환산 {studentText} · {cutoffBasis}%컷 판정</span></div></header>
    {rows.length ? <table><thead><tr><th>#</th><th>대학·학과</th><th>전형</th><th>학생 ↔ 컷</th><th>지원 구간</th><th>수능최저</th></tr></thead><tbody>{rows.map((item, index) => {
      const cut = item.admissionItem?.[cutoffBasis === "50" ? 1 : 2];
      const cutText = validGrade(cut) != null ? Number(cut).toFixed(2) : "-";
      const minimum = minimumDisplay(item.comparisonEvidence?.minimumEvaluation || item.minimumEvaluation, item.minimumStatus);
      return <tr key={supportPlanItemKey(item.stored)}>
        <td>{index + 1}</td>
        <td><b>{item.stored.university}</b><span>{item.stored.department}</span></td>
        <td>{item.stored.admissionType || "-"} · {item.stored.track || "-"}</td>
        <td>{studentText} ↔ {cutText}</td>
        <td>{item.support?.label || "판정 자료 없음"}</td>
        <td>{minimum.label}<span>{(item.comparisonEvidence?.minimumEvaluation || item.minimumEvaluation)?.year || '연도 확인'} · {item.comparisonEvidence?.minimumText || item.minimumEvaluation?.ruleText || minimum.reason}</span></td>
      </tr>;
    })}</tbody></table> : <p>담긴 지원 구성이 없습니다.</p>}
    <footer>※ 지원 구간·수능최저 판정은 참고용입니다. 대학 공식 모집요강을 반드시 최종 확인하세요.</footer>
  </section>;
}

function SectionTitle({ tone, title, year }) {
  const toneStyle = tone === "teaching" ? ui.sectionTeaching
    : tone === "holistic" ? ui.sectionHolistic
      : tone === "regular" ? ui.sectionRegular
        : ui.sectionMinimum;
  return <div style={ui.resultSectionTitle}><span style={{ ...ui.sectionTypeBadge, ...toneStyle }}>{title}</span><b>{year}</b></div>;
}
function AdmissionGroup({ title, year, admissionType, items = [], convertedGrade, cutoffBasis, tone, university, region, department = "", field = "", caseStats, conversionGroup, minimums = [], minimumEvaluations = [], onAddSupportPlan, supportPlan = [], onOpenWorkspace }) {
  return <div style={ui.resultSection}><SectionTitle tone={tone} title={title} year={year}/>{items.length ? <div style={{ ...ui.admissionItems, ...(items.length >= 4 ? ui.admissionItemsDense : {}) }}>{items.map((item, index) => {
    const selectedCutoff = cutoffValue(item, cutoffBasis);
    const diff = differenceLabel(convertedGrade, selectedCutoff);
    const support = supportBand(convertedGrade, selectedCutoff);
    const stat = bestCaseStat(caseStats, university, region, item[0], admissionType, conversionGroup);
    const cuts = caseCutForGroup(stat, conversionGroup);
    const planItem = { university, region, department, field, admissionType, track: item[0] || admissionType, trackYear:2026, source: "NAVI 통합 기준" };
    const inPlan = supportPlan.some(value => supportPlanItemKey(value) === supportPlanItemKey(planItem));
    // A 2026 cutoff track must not carry a 2027/2028 minimum badge.
    const minimumMeta = null;
    return <div key={`${item[0]}-${index}`} style={{ ...ui.admissionItem, ...(tone === "teaching" ? ui.teachingItem : ui.holisticItem) }}>
      <div style={ui.admissionItemHead}><b style={ui.admissionName}>{item[0]}</b><span style={ui.admissionHeadBadges}>{support && <span style={{ ...ui.supportBadge, color: support.color, background: support.background, borderColor: support.border }}>{support.label}</span>}{minimumMeta && <span style={{ ...ui.minimumStatusBadge, ...minimumMeta.style }}>{minimumMeta.label}</span>}</span></div>
      <small style={ui.officialCutLabel}><span>대학 공개 2026 입시결과</span><b style={ui.officialCutBasisTag}>{cutoffBasis}%컷 기준 판정</b></small>
      <div style={ui.cutoffGrid}>
        <div style={{ ...ui.cutoffBox, ...(cutoffBasis === "50" ? ui.cutoffBoxActive : {}) }}><span style={ui.cutoffBoxLabel}>50%컷</span><b style={ui.cutoffBoxValue}>{item[1] ?? "-"}</b></div>
        <div style={{ ...ui.cutoffBox, ...(cutoffBasis === "70" ? ui.cutoffBoxActive : {}) }}><span style={ui.cutoffBoxLabel}>70%컷</span><b style={ui.cutoffBoxValue}>{item[2] ?? "-"}</b></div>
      </div>
      {diff && <small style={{ ...ui.studentDifference, color: diff.favorable ? "#287348" : "#b05244" }}>{cutoffBasis}%컷 대비 내신 <b>{diff.text}</b></small>}
      <SupportPlanButton compact active={inPlan} onClick={() => inPlan ? onOpenWorkspace?.() : onAddSupportPlan?.(planItem)}>{inPlan ? "저장됨 · 지원 구성 보기" : "수시지원 추가"}</SupportPlanButton>
      {cuts?.[0] ? <CaseDistribution cuts={cuts} cutoffBasis={cutoffBasis} /> : <small style={ui.caseNone}>NAVI 통합 사례 분포 없음</small>}
    </div>;
  })}</div> : <span style={ui.none}>자료 없음</span>}</div>;
}
function CaseDistribution({ cuts, cutoffBasis = "70" }) {
  const [open, setOpen] = useState(false);
  const [count, p30, p50, p70] = cuts || [];
  if (![p30, p50, p70].some(value => validGrade(value) != null)) return null;
  return <div style={ui.caseDisclosure}>
    <button type="button" onClick={() => setOpen(value => !value)} style={ui.caseToggleBtn}>
      <span style={ui.caseToggleIdentity}><small>NAVI 통합 사례</small><b>대학 · 전형 · 계열 통합</b></span>
      <span style={ui.caseToggleCount}><strong>{Number(count || 0).toLocaleString()}</strong><small>지원사례</small></span>
      <span style={ui.caseToggleAction}>{open ? "컷 닫기" : "30·50·70%컷 보기"}</span>
    </button>
    {open && <><div style={ui.caseCutGrid}>
      {[["30%", p30, ui.case30], ["50%", p50, ui.case50], ["70%", p70, ui.case70]].map(([label, value, toneStyle]) => {
        const selected = label.replace("%", "") === cutoffBasis;
        return <div key={label} style={{ ...ui.caseCutCard, ...toneStyle, ...(selected ? ui.caseCutSelected : {}) }}><span style={ui.caseCutLabel}>{label} 컷{selected ? " · 현재 기준" : ""}</span><b style={ui.caseCutValue}>{validGrade(value) != null ? Number(value).toFixed(2) : "-"}</b></div>;
      })}
    </div><small style={ui.caseScopeNote}><b>선택한 교과 조합 기준</b><span>경기도교육청 NAVI 사례를 학과 구분 없이 대학·전형·계열 단위로 통합한 통계입니다.</span></small></>}
  </div>;
}


export function RecommendedSubjectPanel({ recommendation, status = "ready", progress, studentSubjects = [] }) {
  if (!recommendation && ["idle", "loading"].includes(status)) return <div role="status" aria-live="polite" style={ui.recommendEmpty}><span>2028 권장과목</span><b><Loader2 className="spin" size={14}/> 권장과목 자료 연결 중</b><small>대학별 공식 자료와 여러 대학 공통 권장과목을 확인하고 있습니다.</small></div>;
  if (!recommendation && status === "error") return <div role="status" style={ui.recommendEmpty}><span>2028 권장과목</span><b>권장과목 자료 연결 실패</b><small>화면 위의 ‘권장과목 다시 연결’을 눌러주세요. 연결 전에는 자료 없음으로 판정하지 않습니다.</small></div>;
  if (!recommendation && status === "empty") return <div style={ui.recommendEmpty}><span>2028 권장과목</span><b>학교 공용 권장과목 자료 미등록</b><small>관리자가 어디가 공식 XLSX를 반영하면 대학 발표 자료와 여러 대학 공통 과목을 연결합니다.</small></div>;
  if (!recommendation) return <div style={ui.recommendEmpty}><span>2028 권장과목</span><b>공식·유사학과 반복 자료 없음</b><small>해당 대학 공식 자료가 없고, 4개 이상 대학의 동일·유사학과에서도 2개 대학·25% 이상 반복된 과목이 확인되지 않았습니다.</small></div>;
  const core = uniqueCourseNames(recommendation.core?.length ? recommendation.core : recommendation.required || []);
  const coreKeys = new Set(core.map(courseMatchKey));
  const recommended = uniqueCourseNames(recommendation.recommended || []).filter(course => !coreKeys.has(courseMatchKey(course)));
  const recommendedKeys = new Set([...coreKeys, ...recommended.map(courseMatchKey)]);
  const noteRecommended = uniqueCourseNames(recommendation.noteRecommended || []).filter(course => !recommendedKeys.has(courseMatchKey(course)));
  const occupied = new Set([...recommendedKeys, ...noteRecommended.map(courseMatchKey)]);
  const reflected = uniqueCourseNames(recommendation.reflected || []).filter(course => !occupied.has(courseMatchKey(course)));
  const universityFieldEstimate = recommendation.estimateKind === 'university-field';
  const groups = (universityFieldEstimate
    ? [['동일 대학·계열 공통 핵심과목', core], ['동일 대학·계열 공통 권장과목', recommended]]
    : recommendation.estimated
    ? [['여러 대학 공통 핵심과목', core], ['여러 대학 공통 권장과목', recommended]]
    : [['핵심과목', core], ['권장과목', recommended], ['비고란 이수 권장', noteRecommended], ['반영과목', reflected]])
    .filter(([, courses]) => courses.length);
  const allCourses = uniqueCourseNames(groups.flatMap(([, courses]) => courses));
  const confirmed = allCourses.filter(course => studentCourseMatch(studentSubjects, course)).length;
  const enrolledOnly = allCourses.filter(course => matchedStudentCourse(studentSubjects, course)?.source === 'timetable').length;
  // 3번 요청: 추정치일 때 참고한 여러 대학 중 2곳 이상에서 겹치는 과목은 ★로 표시해,
  // 한 대학만의 특이한 과목과 구분되게 합니다.
  const isCommon = course => recommendation.estimated && recommendation.commonCourses?.includes(course);
  const renderCourse = (course, tone) => {
    const evidence = matchedStudentCourse(studentSubjects, course);
    const matched = Boolean(evidence);
    const timetableOnly = evidence?.source === 'timetable';
    const evidenceSubject = normalizeText(evidence?.subject);
    const common = isCommon(course);
    const evidenceLabel = timetableOnly
      ? `${evidence?.semesterKey || '현재'} 시간표·선택과목 명단에서 ${evidenceSubject || course} 수강 중으로 확인`
      : matched
        ? `저장된 학생 성적 과목 ${evidenceSubject || course}에서 확인`
        : "성적·시간표·선택과목 명단에서 확인되지 않음";
    const evidenceCount = recommendation.mentionCounts?.[course] || 0;
    const evidenceScope = universityFieldEstimate ? '모집단위' : '대학';
    return <span key={`${tone}-${course}`} title={`${evidenceLabel}${recommendation.estimated ? ` · 표본 ${recommendation.referenceCount || 0}개 ${evidenceScope} 중 ${evidenceCount}개 ${evidenceScope} 제시` : ""}`} style={{ ...ui.recommendCourseChip, ...(timetableOnly ? ui.recommendCourseEnrolled : matched ? ui.recommendCourseMatched : ui.recommendCourseMissing) }}><b>{timetableOnly ? "◇" : matched ? "✓" : "○"}</b>{common ? "★ " : ""}{recommendedCourseDisplayName(course)}{recommendation.estimated && evidenceCount ? <small>{evidenceCount}/{recommendation.referenceCount}</small> : null}</span>;
  };
  return <div className="susi-beta-recommend-panel" style={ui.recommendPanel}>
    <div className="kd-recommend-heading">
      <strong>{universityFieldEstimate ? '해당 대학 동일 계열 공통과목' : recommendation.estimated ? '여러 대학 반복 이수과목' : '핵심·권장과목'}</strong>
      {allCourses.length > 0 && <span className="kd-recommend-count">이수·수강 확인 <b>{confirmed}/{allCourses.length}</b>{enrolledOnly > 0 && <em> · 수강 중 {enrolledOnly}</em>}</span>}
    </div>
    <small className={`kd-recommend-source${recommendation.estimated ? ' is-estimated' : ''}`}>{universityFieldEstimate ? `해당 학과 직접 자료 없음 · ${recommendation.officialFieldLabel || '동일 계열'} ${recommendation.referenceCount || 0}개 모집단위 중 ${recommendation.consensusThreshold || 0}개 이상 반복` : recommendation.estimated ? `해당 대학 공식 과목자료 없음 · ${recommendation.referenceCount || 0}개 대학 중 ${recommendation.consensusThreshold || 0}개 이상 반복` : '2028 해당 대학 발표 자료'}</small>
    {groups.map(([label, courses]) => <div key={label} style={ui.recommendCourseGroup}>
      <strong>{label} <small>{courses.length}개</small></strong>
      <div className="kd-recommend-courses">{courses.map(course => renderCourse(course, label))}</div>
    </div>)}
    <small className="kd-recommend-legend">✓ 이수 완료 · ◇ 시간표상 수강 중 · ○ 미이수</small>
    <details className="kd-recommend-more"><summary>판정 기준·출처</summary>
      <p>{recommendation.scope}{recommendation.matchedDepartment ? ` · ${recommendation.matchedDepartment}` : ''}</p>
      {universityFieldEstimate ? <p>{recommendation.estimatedFrom?.join(', ') || '같은 대학의 동일 계열 모집단위'} 등 이 대학이 발표한 {recommendation.referenceCount || 0}개 ‘{recommendation.officialFieldLabel || '동일 계열'}’ 모집단위를 비교했습니다. 그중 과반인 {recommendation.consensusThreshold || 0}개 이상에서 반복된 과목만 표시합니다. 같은 대학의 공식 계열 자료를 활용한 참고값이지만, 해당 학과가 직접 발표한 필수 기준은 아닙니다.</p>
        : recommendation.estimated && <p>{recommendation.estimatedFrom?.join(', ') || '동일 학과군의 다른 대학'} 등을 포함한 {recommendation.referenceCount || 0}개 대학을 비교했습니다. 최소 {recommendation.consensusThreshold || 0}개 대학(표본의 25% 이상)이 반복 제시한 과목을 표시하고, {recommendation.strongConsensusThreshold || 0}개 대학(50% 이상)이 제시한 강한 공통과목은 ★로 표시합니다. 한 대학만 제시한 특이 과목은 제외하며 해당 대학의 공식 기준은 아닙니다.</p>}
      {!!recommendation.notes?.length && <div style={ui.recommendNotes}><strong>대학 안내</strong>{recommendation.notes.map((note, index) => <span key={`${note}-${index}`}>{note}</span>)}</div>}
      <p>시간표상 수강 중은 성적이 아직 없는 과목을 포함합니다. 미이수는 현재 저장된 성적·시간표 기준이며, 자료 누락 가능성이 있으면 학교생활기록부와 함께 확인하세요. 권장과목은 필수 지원자격과 다릅니다.</p>
      {(!recommendation.estimated || universityFieldEstimate) && <a href={recommendation.source?.url || OFFICIAL_RECOMMENDED_SOURCE_URL} target="_blank" rel="noreferrer">어디가 공식 자료 ↗</a>}
    </details>
  </div>;
}

function compactCutSummary(items = []) {
  return { cut50: cutoffRange(items, 1), cut70: cutoffRange(items, 2) };
}
function minimumWorkspaceMeta(status) {
  if (status === "unsatisfied") return { label: "최저 미충족", style: ui.workspaceMinimumDanger };
  if (status === "satisfied") return { label: "최저 충족", style: ui.workspaceMinimumSuccess };
  if (status === "manual") return { label: "최저 조건 확인", style: ui.workspaceMinimumWarning };
  if (status === "unavailable") return { label: "모평 미입력", style: ui.workspaceMinimumNeutral };
  if (status === "no-minimum") return { label: "최저 없음", style: ui.workspaceMinimumNeutral };
  if (status === "not-listed") return { label: "2026 원본 미기재", style: ui.workspaceMinimumNeutral };
  if (status === "source-pending") return { label: "2026 자료 재분석 필요", style: ui.workspaceMinimumNeutral };
  // "자료가 아직 연결되지 않음"은 경고가 아니라 중립 상태이므로, 진짜 확인이 필요한
  // manual과는 다른 회색 배지로 표시합니다(주의색 남용 방지).
  return { label: "최저 자료 미연결", style: ui.workspaceMinimumNeutral };
}
// 새 UI 수시 지원 구성 머리: 6칸 리본(지원 구간 색) + 지원 균형 막대 + 전형·최저·대학 분산 + 구성 조언.
// 색은 인라인 대신 클래스(is-up 등)로 줘서 다크 모드에서도 진한 색이 그대로 유지됩니다.
const PLAN_BAND_ORDER = ["상향", "소신", "적정", "안정", "하향"];
function planAdvice({ planItems, supportCounts, minimumCounts }) {
  const tips = [];
  const safe = (supportCounts["안정"] || 0) + (supportCounts["하향"] || 0);
  const high = (supportCounts["상향"] || 0) + (supportCounts["소신"] || 0);
  if (planItems.length >= 3 && !safe) tips.push(planItems.length < 6 ? `안정·하향 카드가 없어요. 남은 ${6 - planItems.length}칸 중 하나는 안정 이하 전형으로 채우는 것을 권장합니다.` : "안정·하향 카드가 없어요. 한 장은 안정 이하 전형으로 바꾸는 것을 검토하세요.");
  else if (high >= 4) tips.push(`상향·소신이 ${high}장이에요. 적정·안정 쪽과 균형을 맞춰 보세요.`);
  if (minimumCounts.unsatisfied) tips.push(`수능최저 미충족 ${minimumCounts.unsatisfied}장 — 최근 모평 기준이니 다음 모평 결과로 다시 확인하세요.`);
  return tips;
}
const PLAN_CONTROLS = { compact: [LayoutGrid, "요약"], table: [Table2, "표"], split: [PanelLeft, "목록 + 상세"], card: [PanelsTopLeft, "큰 카드"] };

function PlanOverview({ presets, student, convertedGrade, cutoffBasis, planItems, slots, supportCounts, admissionCounts, minimumCounts, uniqueUniversityCount, tools }) {
  const judged = PLAN_BAND_ORDER.reduce((sum, label) => sum + (supportCounts[label] || 0), 0);
  const tips = planAdvice({ planItems, supportCounts, minimumCounts });
  const grade = validGrade(convertedGrade) != null ? Number(convertedGrade).toFixed(2) : "-";
  const manual = (minimumCounts.manual || 0) + (minimumCounts.unlinked || 0);
  return <section className="kdn-spw">
    <div className="kdn-spw-head">
      <div><small>수시 지원 구성{student?.sid ? ` · ${student.sid} ${student.name || ""}` : ""}</small><b>{planItems.length} / 6장 <span>환산 {grade} · {cutoffBasis}%컷 판정{student?.latestMockLabel ? ` · ${student.latestMockLabel}` : ""}</span></b></div>
      <div className="kdn-spw-tools">{tools}</div>
    </div>
    <div className="pc-fold-row">
    <CollegeFold graphite className="nv-plan-overview" label={<><BarChart3 size={16} aria-hidden="true"/>지원 균형 <small>{uniqueUniversityCount}개 대학 · 최저 충족 {minimumCounts.satisfied || 0}건</small></>}>
    <div className="kdn-spw-slots">{slots.map((item, index) => {
      if (!item) return <div key={`empty-${index}`} className="kdn-spw-slot is-empty"><b>＋ {index + 1}번 비어 있음</b><small>대학 상세·광덕고 대입결과에서 담기</small></div>;
      const band = item.support?.label;
      return <div key={supportPlanItemKey(item.stored)} className={`kdn-spw-slot is-${SUPPORT_META[band]?.key || "none"}`} title={`${item.stored.university} ${item.stored.department} · ${item.stored.admissionType || ""} ${item.stored.track || ""}`}><span className="no">{index + 1}</span><b>{item.stored.university}</b><small>{item.stored.department}</small>
        <div className="nv-slot-status">
          {item.stored.admissionType && <NaviTypeBadge kind={item.stored.admissionType}/>}
          <NaviBandBadge label={band}/>
        </div>
      </div>;
    })}</div>
    <div className="kdn-spw-stats">
      <div className="kdn-spw-stat is-balance"><small>지원 균형 (상향 → 하향)</small><div className="kdn-spw-meter">{judged ? PLAN_BAND_ORDER.filter(label => supportCounts[label]).map(label => <i key={label} className={`is-${SUPPORT_META[label].key}`} style={{ width: `${(supportCounts[label] / judged) * 100}%` }} />) : null}</div><div className="kdn-spw-legend">{PLAN_BAND_ORDER.map(label => <span key={label} className={`is-${SUPPORT_META[label].key}${supportCounts[label] ? "" : " is-zero"}`}>{label} {supportCounts[label] || 0}</span>)}</div></div>
      <div className="kdn-spw-stat"><small>전형 구성</small><div className="kdn-spw-chips">{Object.entries(admissionCounts).map(([label, count]) => <span key={label} className={`is-${trackAccentKey(label)}`}>{label} {count}</span>)}{!planItems.length && <em>-</em>}</div></div>
      <div className="kdn-spw-stat"><small>수능최저</small><b><span className="ok">충족 {minimumCounts.satisfied || 0}</span>{minimumCounts.unsatisfied ? <span className="ng"> · 미충족 {minimumCounts.unsatisfied}</span> : null}</b><em>{[minimumCounts["no-minimum"] ? `최저 없음 ${minimumCounts["no-minimum"]}` : "", manual ? `확인 필요 ${manual}` : "", minimumCounts.unavailable ? `성적 없음 ${minimumCounts.unavailable}` : ""].filter(Boolean).join(" · ") || "\u00a0"}</em></div>
      <div className="kdn-spw-stat"><small>대학 분산</small><b>{planItems.length ? `${uniqueUniversityCount}개 대학 · ${planItems.length}전형` : "지원 후보 없음"}</b></div>
    </div>
    </CollegeFold>
    {presets}
    </div>
    {!!tips.length && <div className="pc-tips"><AlertTriangle size={16} aria-hidden="true"/><div>{tips.map(tip => <p key={tip}>{tip}</p>)}</div></div>}
  </section>;
}

function SupportDecisionWorkspace({
  selectedStudent,
  convertedGrade,
  conversionMethod,
  conversionGroup,
  cutoffBasis,
  planItems = [],
  compareItems = [],
  favoriteCount = 0,
  onRemovePlan,
  onRemoveCompare,
  onAddPlan,
  onGoResults,
  onGoConnection,
  onOpenConsultation,
  onOpenCases,
  workspaceBusy,
  workspaceLoading,
  workspaceLoadError,
  data,
  workspaceMessage,
  recommendedData,
  caseRows = [],
}) {
  const supportCounts = planItems.reduce((acc, item) => {
    const label = item.support?.label || "판정없음";
    acc[label] = (acc[label] || 0) + 1;
    return acc;
  }, {});
  const admissionCounts = planItems.reduce((acc, item) => {
    const label = item.stored?.admissionType || "미정";
    acc[label] = (acc[label] || 0) + 1;
    return acc;
  }, {});
  const minimumCounts = planItems.reduce((acc, item) => {
    const key = item.minimumStatus || "none";
    acc[key] = (acc[key] || 0) + 1;
    return acc;
  }, {});
  const uniqueUniversityCount = new Set(planItems.map(item => universityIdentityKey(item?.stored?.university, item?.stored?.region || "")).filter(Boolean)).size;
  const slots = Array.from({ length: 6 }, (_, index) => planItems[index] || null);
  const comparisonRows = useMemo(() => buildComparisonRows({ compareItems, data: data || {}, caseRows, convertedGrade, cutoffBasis, conversionGroup, identity: universityIdentityKey, minimumContext:selectedStudent, evaluateMinimum: row => evaluateNaviMinimum(row, selectedStudent) }), [compareItems, data, caseRows, convertedGrade, cutoffBasis, conversionGroup, selectedStudent]);
  const planSectionRef = useRef(null);
  const comparisonSectionRef = useRef(null);
  const [planFocused, setPlanFocused] = useState(false);
  const goToSection = ref => { ref.current?.scrollIntoView({ behavior: "auto", block: "start" }); ref.current?.focus({ preventScroll: true }); };
  // 15번 요청: 전체 카드를 인쇄할지, 상담 중인 일부 전형만 인쇄할지 고를 수 있게 합니다.
  // 기본값은 "전체"이며, 지원 구성이 바뀌면(학생 전환 등) 선택 상태를 안전하게 초기화합니다.
  const [printAll, setPrintAll] = useState(true);
  const [printSelection, setPrintSelection] = useState(() => new Set());
  useEffect(() => { setPrintAll(true); setPrintSelection(new Set()); }, [selectedStudent?.sid]);
  // 카드 번호(1~6)가 실제 지원 구성 순서와 어긋나지 않도록, 선택 인쇄에서도 배열 안 위치는
  // 그대로 두고 선택되지 않은 자리만 비웁니다(예: 3번·5번만 골라도 인쇄물에 3번·5번으로 나옵니다).
  const printItems = printAll ? planItems : planItems.map(item => printSelection.has(supportPlanItemKey(item.stored)) ? item : null);
  const togglePrintSelection = itemKey => setPrintSelection(current => {
    const next = new Set(current);
    if (next.has(itemKey)) next.delete(itemKey); else next.add(itemKey);
    return next;
  });

  const newUi = isNewUi();
  // 판정 카드 보기(컴팩트·한 줄 표·목록+상세·큰 카드)는 선생님마다 이 브라우저에 기억합니다.
  const [planView, setPlanViewState] = useState(() => { try { const saved = localStorage.getItem("kd_plan_view"); return PLAN_VIEWS.some(([key]) => key === saved) ? saved : "compact"; } catch { return "compact"; } });
  const setPlanView = value => { setPlanViewState(value); try { localStorage.setItem("kd_plan_view", value); } catch { /* localStorage unavailable */ } };
  const presets = selectedStudent?.sid && <CollegeFold graphite={newUi} key={selectedStudent.sid} className="nv-plan-presets no-print" label={<><FolderOpen size={16} aria-hidden="true"/>지원안 저장·불러오기</>}>
        <SupportPlanPresets sid={selectedStudent.sid} items={planItems.map(item => item.stored)} />
      </CollegeFold>;
  const focusButton = <button type="button" className="kd-plan-action is-focus" aria-pressed={planFocused} onClick={()=>{setPlanFocused(value=>!value);requestAnimationFrame(()=>goToSection(planSectionRef));}}><LayoutGrid size={15}/>{planFocused ? '전체 화면 복귀' : '모아보기'}</button>;
  const printButton = <SupportPlanPrint items={printItems} student={selectedStudent} studentGrade={convertedGrade} cutoffBasis={cutoffBasis} disabled={!printItems.some(Boolean)}/>;
  const summaryPrintButton = <button type="button" className="kd-plan-action is-summary-print" title="전체 지원 구성 요약표 인쇄" disabled={!planItems.length} onClick={()=>triggerSectionPrint('kd-print-target-plan')}><Printer size={14}/>요약표 인쇄·PDF</button>;
  return <div className={`susi-beta-tab-panel susi-beta-workspace${planFocused ? ' is-plan-focused' : ''}`} style={ui.tabPanel}>
    <div className="susi-beta-workspace-hero kdn-hide-new" style={ui.workspaceHero}>
      <div><span style={ui.workspaceEyebrow}>상담 전략 · Patch95</span><h3>전형 비교와 수시 지원 구성</h3><p>관심 대학의 전형별 근거를 비교하고, 상담할 지원 후보를 최대 6개로 정리하세요.</p></div>
      <div style={ui.workspaceStudent}><small>현재 학생</small><b>{selectedStudent?.sid ? `${selectedStudent.sid} ${selectedStudent.name || ""}` : "학생 미선택"}</b><span>내신 9등급 환산 {validGrade(convertedGrade) != null ? Number(convertedGrade).toFixed(2) : "-"} · {conversionMethodLabel(conversionMethod, conversionGroup)} · {cutoffBasis}%컷 판정</span></div>
    </div>

    <div className="susi-beta-counsel-flow kdn-hide-new" style={ui.workspaceFlow}>
      <div style={ui.workspaceFlowCopy}><b>상담 흐름</b><span>관심 대학 저장 → NAVI 기준 확인 → 지원 구성/비교 → 상담 기록으로 이어집니다.</span></div>
      <div style={ui.workspaceFlowStats}><span><small>관심 대학</small><b>{favoriteCount}개</b></span><span><small>지원 구성</small><b>{planItems.length}/6</b></span><span><small>대학 비교</small><b>{compareItems.length}/5</b></span></div>
      {onOpenConsultation && <button type="button" style={ui.workspaceConsultButton} onClick={onOpenConsultation}><Star size={14}/>관심대학·상담으로</button>}
    </div>

    <nav className="kd-workspace-jumps" aria-label="상담 작업 바로가기"><button type="button" onClick={onGoResults}>1. 대학 상세에서 담기</button><button type="button" onClick={() => goToSection(comparisonSectionRef)}>2. 전형 비교 {compareItems.length}/5</button><button type="button" onClick={() => goToSection(planSectionRef)}>3. 지원 구성 {planItems.length}/6</button>{onOpenConsultation && <button type="button" onClick={()=>onOpenConsultation("notes")}>4. 상담 기록</button>}</nav>
    <p className="kd-comparison-note">성적 기준: 5등급 내신을 9등급으로 환산한 참고값입니다. 9등급제 학생의 원내신 자동 적용은 아직 지원하지 않습니다. 대학별 실제 환산점수와 구분해 확인하세요.</p>
    {workspaceLoading && <p role="status">지원 구성·비교 목록을 불러오는 중입니다.</p>}
    {workspaceMessage && <div role="status" style={ui.workspaceMessage}>{workspaceBusy && <Loader2 size={13} className="spin"/>}{workspaceMessage}</div>}

    <section className="kd-plan-section" ref={planSectionRef} tabIndex={-1} aria-label="수시 지원 구성" style={{...ui.workspaceSection,scrollMarginTop:12}}>
      {newUi && <PlanOverview presets={presets} student={selectedStudent} convertedGrade={convertedGrade} cutoffBasis={cutoffBasis} planItems={planItems} slots={slots} supportCounts={supportCounts} admissionCounts={admissionCounts} minimumCounts={minimumCounts} uniqueUniversityCount={uniqueUniversityCount} tools={<>{focusButton}{printButton}{summaryPrintButton}</>}/>}
      <div className={newUi ? "kdn-hide-new" : undefined} style={ui.workspaceSectionHead}><div><b>수시 지원 구성</b><span>교과·종합·논술·실기 등 상담에서 검토할 전형을 최대 6개까지 정리합니다.</span></div><span style={ui.workspaceCount}>{planItems.length}/6</span></div>
      {!newUi && <div className="kd-plan-tools is-primary">{focusButton}{printButton}<small className="kd-plan-student-context">{selectedStudent?.sid} {selectedStudent?.name} · {selectedStudent?.latestMockLabel || '모평 미선택'}</small></div>}
      {!newUi && presets}
      <div className="kdn-pv-bar pc-viewbar no-print">
        {newUi && <div className="kdn-view-switch" role="group" aria-label="판정 카드 보기">
          {PLAN_VIEWS.map(([key, label]) => {
            const [Icon, name] = PLAN_CONTROLS[key];
            return <button key={key} type="button" data-kdn-bare className={planView === key ? "is-on" : ""} aria-pressed={planView === key} title={label} onClick={() => setPlanView(key)}><Icon size={15} aria-hidden="true"/>{name}</button>;
          })}
        </div>}
        {planItems.length > 0 && <div className="pc-print-target" role="radiogroup" aria-label="카드 인쇄 대상">
          <b>카드 인쇄</b>
          <label><input name="kd-plan-print-scope" type="radio" checked={printAll} onChange={() => setPrintAll(true)} />전체 {planItems.length}장</label>
          <label><input name="kd-plan-print-scope" type="radio" checked={!printAll} onChange={() => setPrintAll(false)} />선택 {planItems.filter(item => printSelection.has(supportPlanItemKey(item.stored))).length}장</label>
        </div>}
        {!printAll && planItems.length > 0 && <div className="pc-print-picks" role="group" aria-label="인쇄할 전형 선택">
          {planItems.map((item, index) => {
            const itemKey = supportPlanItemKey(item.stored);
            return <label key={itemKey}>
              <input type="checkbox" checked={printSelection.has(itemKey)} onChange={() => togglePrintSelection(itemKey)} />
              <span>{index + 1}. {item.stored.university} {item.stored.department}{item.stored.track ? " · " + item.stored.track : ""}</span>
            </label>;
          })}
        </div>}
      </div>
      {!newUi && <div className="kd-plan-tools is-summary">{summaryPrintButton}</div>}
      <PrintPlanSheet items={slots} convertedGrade={convertedGrade} cutoffBasis={cutoffBasis} student={selectedStudent}/>
      {/* 1번 요청: 긴 문장 하나를 그대로 넣으면 좁은 칸에서 단어 중간이 아니라 " · " 뒤에서
          꺾여 마지막 항목만 혼자 남는 문제가 있었습니다. 항목마다 색이 있는 배지로 나누면
          몇 개가 남든 배지 단위로만 줄바꿈되어 항상 자연스럽습니다. */}
      <div className={newUi ? "susi-beta-workspace-summary kdn-hide-new" : "susi-beta-workspace-summary"} style={ui.workspaceSummaryGrid}>
        <div><small>지원 구간</small><div style={ui.summaryChipRow}>
          {["상향","소신","적정","안정","하향"].filter(label => supportCounts[label]).map(label => {
            const meta = SUPPORT_META[label];
            return <span key={label} style={{ ...ui.summaryChip, color: meta.color, background: meta.background, borderColor: meta.border }}>{label} {supportCounts[label]}</span>;
          })}
          {!Object.keys(supportCounts).length && <span style={ui.summaryChipEmpty}>판정 자료 없음</span>}
        </div></div>
        <div><small>전형 구성</small><div style={ui.summaryChipRow}>
          {Object.entries(admissionCounts).map(([label,count]) => {
            const accent = ADMISSION_TYPE_CHIP_META[trackAccentKey(label)] || ADMISSION_TYPE_CHIP_META.other;
            return <span key={label} style={{ ...ui.summaryChip, ...accent }}>{label} {count}</span>;
          })}
          {!Object.keys(admissionCounts).length && <span style={ui.summaryChipEmpty}>-</span>}
        </div></div>
        <div><small>수능최저</small><div style={ui.summaryChipRow}>
          {[["satisfied","충족"],["unsatisfied","미충족"],["no-minimum","최저 없음"],["manual","확인 필요"],["unavailable","성적 없음"]].map(([key,label]) => {
            const count = key === "manual" ? (minimumCounts.manual || 0) + (minimumCounts.unlinked || 0) : (minimumCounts[key] || 0);
            if (!count) return null;
            const meta = naviMinimumStatusMeta(key === "manual" ? "manual" : key)?.style || ui.minimumStatusNeutral;
            return <span key={key} style={{ ...ui.summaryChip, color: meta.color, background: meta.background, borderColor: (meta.border||"").replace("1px solid ","") }}>{label} {count}</span>;
          })}
          {!planItems.length && <span style={ui.summaryChipEmpty}>판정 자료 없음</span>}
        </div></div>
        <div><small>대학 분산</small><b>{planItems.length ? `${uniqueUniversityCount}개 대학 · ${planItems.length}개 전형` : "지원 후보 없음"}</b></div>
      </div>
      {newUi && planView !== "card" ? <SupportPlanViews view={planView} planItems={slots} studentGrade={convertedGrade} cutoffBasis={cutoffBasis} student={selectedStudent} busy={workspaceBusy} onRemove={onRemovePlan} onOpenCases={onOpenCases}/> :
      <div className="susi-beta-plan-grid" style={ui.planGrid}>{slots.map((item, index) => {
        if (!item) return <article className={newUi ? "susi-beta-plan-empty kdn-hide-new" : "susi-beta-plan-empty"} key={`empty-${index}`} style={ui.planEmpty}><span>{index + 1}</span><b>비어 있음</b><small>아래 전형 비교, NAVI 대학 상세 또는 광덕고 대입결과에서 ‘수시지원 추가’를 눌러 담으세요.</small></article>;
        return <SupportDecisionCard key={supportPlanItemKey(item.stored)} item={item} index={index} studentGrade={convertedGrade} cutoffBasis={cutoffBasis} student={selectedStudent} busy={workspaceBusy} onRemove={onRemovePlan} onOpenCases={onOpenCases}/>;
      })}</div>}
      <div className="kd-plan-footer" style={ui.workspaceFooter}><span>지원 구간은 현재 학생 환산등급과 선택한 {cutoffBasis}%컷을 기준으로 다시 계산됩니다.</span><button type="button" style={ui.workspaceSecondary} onClick={onGoResults}><Plus size={15} aria-hidden="true"/>대학 상세에서 추가</button></div>
    </section>

    <div ref={comparisonSectionRef} tabIndex={-1} aria-label="전형별 비교 영역" style={{minWidth:0,scrollMarginTop:100}}>
      <AdmissionComparison rows={comparisonRows} compareItems={compareItems} planItems={planItems} source={data?.source} cutoffBasis={cutoffBasis} convertedGrade={convertedGrade} student={selectedStudent} busy={workspaceBusy} loading={workspaceLoading} error={workspaceLoadError} studentSid={selectedStudent?.sid} onAddPlan={onAddPlan} onRemoveCompare={onRemoveCompare} onGoResults={onGoResults} planKey={supportPlanItemKey}/>
    </div>
  </div>;
}

function RelatedInfo({ courseRules = [], changes2028 = [], schedules = [] }) {
  const total = courseRules.length + changes2028.length + schedules.length;
  if (!total) return null;
  return <details style={ui.relatedDetails}>
    <summary style={ui.relatedSummary}>전형 상세자료 <span>{total}건</span></summary>
    <div style={ui.relatedBody}>
      {!!courseRules.length && <section><b>2027 교과 반영</b>{courseRules.slice(0, 2).map((item, index) => <p key={index}><strong>{item[3] || "교과전형"}</strong><span>{[item[6], item[7], item[8], item[17]].filter(Boolean).join(" · ")}</span></p>)}</section>}
      {!!changes2028.length && <section><b>2028 변경사항</b>{changes2028.slice(0, 2).map((item, index) => <p key={index}><strong>{item[3] || item[2] || "변경"}</strong><span>{item[8] || item[5] || "세부 내용 확인"}</span></p>)}</section>}
      {!!schedules.length && <section><b>전형 일정</b>{schedules.slice(0, 3).map((item, index) => <p key={index}><strong>{item[0] || "일정"}</strong><span>{[item[3], item[4], item[5]].filter(Boolean).join(" · ")}</span></p>)}</section>}
    </div>
  </details>;
}
function RegularGroup({ info }) {
  return <div style={ui.resultSection}><SectionTitle tone="regular" title="정시" year="2026 참고"/>{info ? <div style={{ ...ui.admissionItem, ...ui.regularItem }}>
    <div style={ui.regularHead}><b style={ui.admissionName}>{info[0] || "일반전형"}</b><span style={ui.regularPercentile}>70% 백분위 <strong>{info[2] ?? "-"}</strong></span></div>
    <div style={ui.regularMeta}><span>영어·한국사</span><b>{info[3] || "확인 필요"}</b></div>
    <p style={ui.regularSubjects}>{info[4] || info[1] || "대학별 반영영역 확인 필요"}</p>
  </div> : <span style={ui.none}>정시 참고 자료 없음</span>}</div>;
}
function MinimumGroup({ mockGrades = null, rows = [], evaluations = [], histories = [], improvements = [], latestMockLabel = "" }) {
  const [expanded,setExpanded]=useState(false);
  return <div style={ui.resultSection}><SectionTitle tone="minimum" title="수능최저" year="자료 학년도 표시"/>{rows.length>2&&<button type="button" style={ui.caseToggleBtn} onClick={()=>setExpanded(v=>!v)}>{expanded?'접기':`전형 ${rows.length}개 전체 보기`}</button>}{rows.length ? <div style={ui.minimumList}>{(expanded?rows:rows.slice(0, 2)).map((row, index) => {
    const evaluation = evaluations[index];
    const meta = naviMinimumStatusMeta(evaluation?.status);
    const history = histories[index];
    const improvement = improvements[index];
    // 4번 요청: "조건 확인 필요" 상태에서 원문 조각(예: 그냥 숫자 "5")만 뚝 떨어져 나오면
    // 무슨 뜻인지 알기 어렵습니다. 자동 판정이 안 되는 상태(manual)에서는 원문 대신 왜
    // 확인이 필요한지 이유를 보여줍니다.
    const isManual = evaluation?.status === "manual";
    // 새 UI: 판정된 전형은 반영 과목·합·기준선 막대로 보여 주고, 같은 내용의 계산식 문장은 짧은 조건으로 줄입니다.
    const showCalc = isNewUi() && ["satisfied", "unsatisfied"].includes(evaluation?.status) && (evaluation?.selectedSubjects || []).length > 0 && evaluation?.threshold != null;
    const shortRule = showCalc ? (evaluation.ruleType === "each" ? `${evaluation.count}개 영역 각 ${evaluation.threshold}등급 이내` : `${evaluation.count}개 영역 합 ${evaluation.threshold} 이내`) : "";
    return <div key={`${row[3]}-${index}`} style={{ ...ui.minimumItem, ...(evaluation?.status === "unsatisfied" ? ui.minimumItemDanger : {}) }}>
      <div style={ui.minimumHead}><b>{row[3] || row[2] || "전형"}</b><span style={{...ui.minimumYearBadge,...(evaluation?.yearMismatch?ui.minimumYearBadgeReference:{})}}>{minimumYearLabel(evaluation)} · {row[2] || "수시"}</span></div>
      <div style={ui.minimumCriteriaRow}>{isManual ? <small style={ui.minimumNote}>{evaluation.reason}</small> : <strong style={ui.minimumCriteria}>{shortRule || evaluation?.ruleText || row[8] || "기준 원문 확인"}</strong>}{meta && <span style={{ ...ui.minimumStatusBadge, ...meta.style }}>{meta.label}</span>}</div>
      {showCalc && <MinimumCalcStrip className="is-compact" grades={mockGrades} result={evaluation} advice={evaluation.status === "unsatisfied" ? improvement : null} />}
      {evaluation?.source&&<small style={ui.minimumEvaluationNote}>{evaluation.source}</small>}
      {!isManual && <small style={ui.minimumNote}>{[(evaluation?.subjectsText || row[6]) && `반영영역 ${evaluation?.subjectsText || row[6]}`, (evaluation?.note ?? row[10]) || ''].filter(Boolean).join(" · ")}</small>}
      {meta && latestMockLabel && <small style={ui.minimumEvaluationNote}>{latestMockLabel} 기준 판정</small>}
      {/* 3번 요청: 여러 회차를 응시했다면 "최근 N회 중 M회 충족"을 함께 보여줍니다. */}
      {history && history.decidedCount > 0 && <small style={ui.minimumEvaluationNote}>최근 {history.decidedCount}회 중 {history.satisfiedCount}회 충족</small>}
      {/* 4번 요청: 미충족일 때 어느 과목을 몇 등급 올리면 충족되는지 미리 계산해 보여줍니다. */}
      {!showCalc && evaluation?.status === "unsatisfied" && improvement && <small style={{ ...ui.minimumEvaluationNote, color: "#8a6d1f" }}>{improvementAdviceText(improvement)}</small>}
    </div>;
  })}</div> : <span style={ui.none}>해당 모집단위 수능최저 자료 없음</span>}</div>;
}

const ui = {
  root: { display: "grid", gap: 15, fontFamily: "KDRound,Pretendard, 'Noto Sans KR', system-ui, sans-serif", color: "#222a3a", fontSize: 14, lineHeight: 1.55 },
  loading: { minHeight: 320, display: "flex", alignItems: "center", justifyContent: "center", gap: 10, color: "#647086", fontWeight: 750 },
  retryButton: { minHeight: 36, padding: "0 14px", border: "1px solid #c7d3e3", borderRadius: 9, background: "#fff", color: "#35557f", fontWeight: 850, cursor: "pointer" },
  optionalLoadNotice: { display: "flex", alignItems: "center", gap: 7, padding: "8px 11px", border: "1px solid #d7e2ef", borderRadius: 10, background: "#f5f9fd", color: "#58708f", fontSize: 11.5, fontWeight: 750 },
  optionalLoadError: { borderColor: "#ebcfbf", background: "#fff8f2", color: "#8a5134" },
  // 배너·인쇄 버튼처럼 클릭을 유도하거나 브랜드를 나타내는 요소는 "수시 지원 구성" 탭의
  // 강조색(#9a3412, --kd-brand)과 같은 계열로 통일했습니다(예전엔 배너는 보라, 인쇄 버튼은
  // 남색으로 서로 달랐습니다). NAVI 대학찾기 화면의 보라/파랑 배지·활성탭 색은 그 화면 안에서
  // 이미 서로 다른 의미(활성 탭, NAVI 자료, 광덕고 자료 등)를 구분하고 있어 그대로 두었습니다.
  hero: { padding: "23px 25px", borderRadius: 18, display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: 18, color: "#fff", background: "linear-gradient(135deg,var(--kd-brand),#c2622f)", boxShadow: "0 14px 34px rgba(154,52,18,.22)" },
  heroIntro: { flex: "1 1 320px", minWidth: 0 },
  heroActions: { flex: "0 0 auto", flexWrap: "nowrap" },
  heroEyebrow: { display: "flex", alignItems: "center", gap: 6, fontSize: 12, fontWeight: 850, opacity: .86, wordBreak: "keep-all" },
  heroTitle: { margin: "6px 0 4px", fontSize: 25, lineHeight: 1.15, letterSpacing: "-.03em", wordBreak: "keep-all" },
  // 2번 요청: "조회합니다"처럼 한 단어 중간이 다음 줄로 잘려 나가는 문제 — 폭을 좁게 제한(maxWidth)해둔
  // 상태에서 word-break 지정이 없어 한글이 어절 단위가 아니라 글자 단위로 끊기고 있었습니다.
  // 폭 제한을 없애 한 줄에 다 들어가게 하고, 혹시 더 좁은 화면에서 줄바꿈이 필요해지더라도
  // keep-all로 어절 단위로만 꺾이게 합니다.
  heroText: { margin: 0, fontSize: 13.5, lineHeight: 1.6, opacity: .9, wordBreak: "keep-all" },
  heroStats: { minWidth: 170, display: "grid", gap: 4, textAlign: "right", whiteSpace: "nowrap" },
  betaBadge: { display: "inline-flex", padding: "3px 7px", borderRadius: 999, background: "#eee8ff", color: "#6b55a0", fontSize: 11, fontWeight: 900, verticalAlign: "middle" },
  betaNotice: { display: "flex", gap: 9, alignItems: "flex-start", padding: "11px 14px", border: "1px solid #e5d9b7", borderRadius: 12, background: "#fff9e9", color: "#6e5923", fontSize: 13.5, lineHeight: 1.6 },
  viewToolbar: { position: "sticky", top: 6, zIndex: 12, display: "grid", gridTemplateColumns: "minmax(680px,860px) auto", justifyContent: "center", alignItems: "stretch", gap: 12, padding: 8, border: "1px solid #d8deea", borderRadius: 16, background: "rgba(255,255,255,.97)", boxShadow: "0 8px 22px rgba(44,53,69,.09)", backdropFilter: "blur(8px)" },
  viewTabs: { minWidth: 0, display: "grid", gridTemplateColumns: "repeat(4,minmax(0,1fr))", gap: 6 },
  viewTab: { minWidth: 0, minHeight: 56, display: "grid", gridTemplateColumns: "28px minmax(0,1fr)", gridTemplateRows: "auto auto", columnGap: 9, alignContent: "center", textAlign: "left", padding: "8px 12px", borderWidth: 1, borderStyle: "solid", borderColor: "transparent", borderRadius: 12, background: "transparent", color: "#5e6a7d", cursor: "pointer" },
  viewTabActive: { borderColor: "#d6cbea", background: "linear-gradient(135deg,#f4f0fb,#fff)", color: "#594681", boxShadow: "0 3px 10px rgba(86,69,126,.12)" },
  viewToolbarActions: { display: "grid", gridTemplateColumns: "auto auto", alignItems: "stretch", gap: 7 },
  cutoffStatusChip: { minWidth: 132, display: "grid", placeItems: "center", alignContent: "center", gap: 1, padding: "6px 11px", border: "1px solid #d7cbea", borderRadius: 12, background: "linear-gradient(135deg,#f4effb,#fff)", color: "#5a4584", textAlign: "center", boxShadow: "0 4px 10px rgba(86,69,126,.08)" },
  printButton: { minWidth: 176, display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 7, border: "1px solid var(--kd-brand)", borderRadius: 12, background: "var(--kd-brand)", color: "#fff", fontSize: 13, fontWeight: 900, cursor: "pointer", boxShadow: "0 5px 12px rgba(154,52,18,.22)" },
  tabPanel: { display: "grid", gap: 13 },
  tabGuide: { display: "grid", gridTemplateColumns: "180px minmax(0,1fr)", gap: 14, alignItems: "center", padding: "14px 16px", border: "1px solid #dce3ed", borderRadius: 14, background: "linear-gradient(135deg,#f7f9fd,#fff)", color: "#536176", fontSize: 13.5, lineHeight: 1.6 },
  goResultButton: { minHeight: 43, padding: "0 16px", border: "1px solid #5f4e87", borderRadius: 11, background: "#66558e", color: "#fff", fontSize: 13, fontWeight: 900, cursor: "pointer", boxShadow: "0 6px 14px rgba(86,69,126,.20)" },
  directResultButton: { minHeight: 43, padding: "0 14px", border: "1px solid #ccd7e5", borderRadius: 11, background: "#fff", color: "#52627a", fontSize: 12.5, fontWeight: 850, cursor: "pointer" },
  searchWorkflowFooter: { marginTop: 13, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 14, padding: "13px 15px", border: "1px solid #d8d0e8", borderRadius: 12, background: "linear-gradient(135deg,#f8f5fd,#fff)", color: "#606b7d", fontSize: 12.5, lineHeight: 1.55 },
  workflowCopy: { minWidth: 0, display: "grid", gap: 4 },
  workflowNextButton: { minHeight: 40, flex: "0 0 auto", padding: "0 15px", border: 0, borderRadius: 10, background: "#5f4d88", color: "#fff", fontSize: 12.5, fontWeight: 900, cursor: "pointer" },
  resultContextGuide: { display: "grid", gridTemplateColumns: "minmax(0,1fr) auto", alignItems: "center", gap: 18, padding: "16px 18px", border: "1px solid #d9e2ef", borderRadius: 14, background: "linear-gradient(135deg,#f5f8fd,#fff)", color: "#526075" },
  resultContextMain: { minWidth: 0, display: "grid", gap: 9 },
  resultHeadlineRow: { minWidth: 0, display: "flex", alignItems: "stretch", gap: 10, flexWrap: "wrap" },
  resultCountHero: { minWidth: 150, display: "grid", alignContent: "center", gap: 2, padding: "10px 13px", border: "1px solid #cfdae9", borderRadius: 11, background: "#fff", color: "#52627a" },
  resultMetricLabel: { fontSize: 11.5, fontWeight: 900, color: "#6d798b" },
  resultMetricValue: { fontSize: 25, lineHeight: 1.05, fontWeight: 950, letterSpacing: "-.03em", color: "#263c62" },
  resultCountUnit: { marginLeft: 3, fontStyle: "normal", fontSize: 12, fontWeight: 900, color: "#6d7b8d" },
  currentGradeHero: { minWidth: 310, display: "grid", gridTemplateColumns: "auto auto minmax(0,1fr)", alignItems: "center", gap: 9, padding: "10px 13px", border: "1px solid #c9d8ee", borderRadius: 11, background: "linear-gradient(135deg,#eaf3ff,#f8fbff)", color: "#315a91" },
  currentGradeLabel: { fontSize: 11.5, fontWeight: 950, color: "#58708f", whiteSpace: "nowrap" },
  currentGradeValue: { fontSize: 24, lineHeight: 1, fontWeight: 950, letterSpacing: "-.03em", color: "#244f86" },
  currentGradeHelp: { minWidth: 0, fontSize: 11.5, lineHeight: 1.35, fontWeight: 800, color: "#60799a", whiteSpace: "nowrap" },
  resultContextOneLine: { minWidth: 0, color: "#617087", fontSize: 12.2, lineHeight: 1.45, whiteSpace: "nowrap" },
  guideCopy: { minWidth: 0, display: "grid", gap: 6 },
  resultContextActions: { display: "flex", alignItems: "center", justifyContent: "flex-end", gap: 8, flexWrap: "wrap" },
  sourceGuideDetails: { border: "1px solid #dce3ec", borderRadius: 13, background: "#fbfcfe", overflow: "hidden" },
  sourceGuideSummary: { minHeight: 45, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, padding: "0 14px", cursor: "pointer", color: "#536176", listStyle: "none" },
  resultControlPanel: { display: "grid", gap: 10, padding: "14px", border: "1px solid #c9d8e8", borderRadius: 14, background: "linear-gradient(145deg,#f5f9fe,#ffffff)", boxShadow: "0 4px 14px rgba(48,73,104,.05)" },
  resultControlHeading: { display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 12, flexWrap: "wrap", paddingBottom: 9, borderBottom: "1px solid #e5ebf2", color: "#354c68" },
  resultControlGrid: { display: "grid", gridTemplateColumns: "repeat(5,minmax(0,1fr))", gap: 8, alignItems: "stretch" },
  resultSortControl: { position: "relative", minWidth: 0, minHeight: 42, display: "grid", gridTemplateColumns: "auto minmax(0,1fr) auto", alignItems: "center", gap: 7, padding: "0 10px", border: "1px solid #ced8e5", borderRadius: 10, background: "#fff", color: "#59687c", boxSizing: "border-box", cursor: "pointer", overflow: "hidden" },
  resultSortNative: { position: "absolute", inset: 0, width: "100%", height: "100%", opacity: 0, cursor: "pointer" },
  resultSupportQuick: { display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", padding: "8px 9px", border: "1px solid #e1e7ef", borderRadius: 10, background: "rgba(255,255,255,.82)", color: "#5c6d82", fontSize: 11.5, fontWeight: 900 },
  resultSupportQuickBtn: { minHeight: 30, padding: "0 10px", border: "1px solid", borderRadius: 999, fontSize: 11.5, fontWeight: 950, cursor: "pointer" },
  resultSupportReset: { minHeight: 28, padding: "0 10px", border: "1px solid #d7dfe9", borderRadius: 999, background: "#fff", color: "#69768a", fontSize: 11.5, fontWeight: 900, cursor: "pointer" },
  dataSourceLegend: { display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 },
  naviSourceCard: { minWidth: 0, display: "grid", gap: 4, padding: "12px 14px", border: "1px solid #d8d1e8", borderRadius: 12, background: "linear-gradient(135deg,#f6f2fb,#fff)", color: "#5f5277", fontSize: 11.5, lineHeight: 1.5 },
  schoolSourceCard: { minWidth: 0, display: "grid", gridTemplateColumns: "minmax(0,1fr) auto", columnGap: 10, rowGap: 4, alignItems: "center", padding: "12px 14px", border: "1px solid #e4c3ca", borderRadius: 12, background: "linear-gradient(135deg,#fff3f5,#fffafb)", color: "#724650", fontSize: 11.5, lineHeight: 1.5 },
  sourceCardCopy: { minWidth: 0, display: "grid", gap: 3 },
  sourceLegendLink: { minHeight: 36, padding: "0 11px", border: "1px solid #ddb5bd", borderRadius: 9, background: "#fff", color: "#8a4050", fontSize: 12, fontWeight: 900, cursor: "pointer", whiteSpace: "nowrap" },
  resultConnectPrimary: { minHeight: 40, display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 6, padding: "0 14px", border: "1px solid #58447f", borderRadius: 10, background: "#604c89", color: "#fff", fontSize: 12.5, fontWeight: 950, cursor: "pointer", boxShadow: "0 5px 12px rgba(86,69,126,.18)" },
  resultWorkflowFooter: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 16, padding: "16px 17px", border: "1px solid #d8d0e8", borderRadius: 13, background: "linear-gradient(135deg,#f7f3fc,#fff)", color: "#566276", fontSize: 12.5, lineHeight: 1.55 },
  detailSearchPanel: { display: "grid", gridTemplateColumns: "minmax(230px,.75fr) minmax(310px,1.15fr) minmax(260px,.9fr)", gap: 13, alignItems: "end", padding: "17px 18px", border: "1px solid #d9e2ef", borderRadius: 14, background: "linear-gradient(135deg,#f7faff,#fbf9ff)" },
  detailSearchHeading: { display: "grid", gap: 4, color: "#26384f" },
  detailSearchBox: { minWidth: 0, minHeight: 48, display: "flex", alignItems: "center", gap: 9, padding: "0 12px", border: "1px solid #c8d5e5", borderRadius: 11, background: "#fff", color: "#52657f", boxShadow: "0 3px 10px rgba(48,65,88,.05)" },
  detailUniversitySelect: { display: "grid", gap: 6, color: "#59687c", fontSize: 12, fontWeight: 900 },
  backToSearchButton: { flex: "0 0 auto", minHeight: 39, padding: "0 13px", border: "1px solid #cfd8e5", borderRadius: 10, background: "#fff", color: "#40516a", fontSize: 12.2, fontWeight: 850, cursor: "pointer" },
  resultFilterBar: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, padding: "10px 12px", border: "1px solid #e0e5ed", borderRadius: 12, background: "#fbfcfe", flexWrap: "wrap" },
  activeFilterWrap: { minWidth: 0, display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" },
  activeFilterLabel: { color: "#7b8797", fontSize: 10.5, fontWeight: 900 },
  activeFilterChip: { display: "inline-flex", alignItems: "center", minHeight: 26, padding: "0 8px", borderRadius: 999, background: "#edf2f8", color: "#445875", border: "1px solid #d6e0ec", fontSize: 12, fontWeight: 850 },
  activeFilterEmpty: { color: "#9aa2ae", fontSize: 10.5 },
  clearFilterButton: { minHeight: 34, padding: "0 12px", border: "1px solid #e59a9a", borderRadius: 9, background: "#fff0f0", color: "#c83232", fontSize: 13, fontWeight: 950, cursor: "pointer", boxShadow: "0 3px 8px rgba(190,48,48,.08)" },
  resultCutoffControl: { display: "inline-flex", alignItems: "center", gap: 5, padding: 5, border: "1px solid #ddd5ea", borderRadius: 11, background: "#f2eef8", color: "#706480", fontSize: 11.5, fontWeight: 900 },
  resultCutoffButton: { minWidth: 63, height: 33, border: "1px solid transparent", borderRadius: 8, background: "transparent", color: "#786f85", fontSize: 11.5, fontWeight: 950, cursor: "pointer" },
  resultCutoffActive: { background: "#65518d", color: "#fff", borderColor: "#5a477e", boxShadow: "0 3px 8px rgba(86,69,126,.18)" },
  empty: { minHeight: 280, padding: 32, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 8, border: "1px dashed #cfd5df", borderRadius: 16, background: "#fafbfc", color: "#667085", textAlign: "center" },
  converterPanel: { padding: 18, border: "1px solid #dce2ec", borderRadius: 16, background: "#fff" },
  searchPanel: { padding: 18, border: "1px solid #dce2ec", borderRadius: 16, background: "#fff" },
  sectionHeading: { display: "flex", gap: 10, alignItems: "center", marginBottom: 14 },
  sectionTitle: { display: "block", fontSize: 14, lineHeight: 1.25, color: "#2b3445" },
  sectionSub: { display: "block", marginTop: 3, fontSize: 12.5, lineHeight: 1.55, color: "#707c8f" },
  step: { width: 26, height: 26, borderRadius: 9, background: "#665690", color: "#fff", display: "inline-flex", alignItems: "center", justifyContent: "center", fontWeight: 900, fontSize: 12 },
  converterGrid: { display: "grid", gridTemplateColumns: "150px minmax(270px,1.4fr) minmax(160px,.8fr) minmax(190px,.9fr)", gap: 10, alignItems: "stretch" },
  fieldLabel: { display: "grid", gap: 6, minWidth: 0, fontSize: 12, fontWeight: 800, color: "#5d6678" },
  labelText: { fontSize: 12, fontWeight: 800, color: "#5d6678" },
  input: { width: "100%", boxSizing: "border-box", height: 42, border: "1px solid #ced7e5", borderRadius: 10, padding: "0 12px", fontSize: 16, fontWeight: 900, color: "#263c62", outline: "none" },
  select: { width: "100%", height: 42, border: "1px solid #ced7e5", borderRadius: 10, padding: "0 10px", background: "#fff", fontWeight: 750, color: "#344054" },
  methodBox: { display: "grid", gap: 6 },
  segmented: { display: "grid", gridTemplateColumns: "1fr 1fr", padding: 4, borderRadius: 11, background: "#eef1f6" },
  segmentBtn: { minHeight: 34, border: 0, borderRadius: 8, background: "transparent", color: "#657085", fontWeight: 800, cursor: "pointer" },
  segmentActive: { background: "#fff", color: "#5c4a89", boxShadow: "0 3px 8px rgba(57,65,83,.12)" },
  conversionResult: { display: "grid", alignContent: "center", gap: 2, padding: "9px 13px", borderRadius: 12, background: "linear-gradient(135deg,#f5f1ff,#faf8ff)", border: "1px solid #dcd2f0" },
  conversionLabel: { fontSize: 11, fontWeight: 850, color: "#73658d" },
  conversionValue: { fontSize: 21, lineHeight: 1.1, color: "#543f82" },
  conversionHelp: { fontSize: 10.5, color: "#817795" },
  statDisclaimer: { marginTop: 10, padding: "9px 11px", borderRadius: 10, background: "#f7f5fb", color: "#6d6381", fontSize: 11.5, lineHeight: 1.5 },
  studentAutoBar: { marginBottom: 12, display: "grid", gridTemplateColumns: "minmax(180px,.8fr) minmax(130px,.45fr) minmax(260px,1.4fr)", alignItems: "center", gap: 12, padding: "11px 13px", border: "1px solid #d4deed", borderRadius: 12, background: "linear-gradient(135deg,#f7faff,#fbfcff)" },
  studentAutoIdentity: { display: "grid", gap: 3, minWidth: 0 },
  studentAutoGrade: { display: "grid", gap: 2, padding: "7px 10px", borderRadius: 9, background: "#edf4ff", color: "#315a91" },
  filterGrid: { display: "grid", gridTemplateColumns: "minmax(260px,2fr) repeat(4,minmax(120px,.65fr))", gap: 11, alignItems: "end" },
  searchBox: { minHeight: 46, display: "flex", alignItems: "center", gap: 9, padding: "0 13px", border: "1px solid #cdd7e6", borderRadius: 12, background: "#fff", boxShadow: "0 2px 7px rgba(50,65,90,.025)" },
  filterLabel: { display: "grid", gridTemplateRows: "auto 1fr", gap: 5, fontSize: 11, fontWeight: 850, color: "#68758a" },
  multiFilter: { position: "relative", minWidth: 0, alignSelf: "stretch" },
  multiFilterCompact: { minHeight: 42 },
  multiFilterSummary: { minHeight: 42, display: "grid", gridTemplateColumns: "auto minmax(0,1fr) auto", alignItems: "center", gap: 7, padding: "0 10px", border: "1px solid #ced8e5", borderRadius: 10, background: "#fff", color: "#59687c", cursor: "pointer", listStyle: "none", boxSizing: "border-box" },
  multiFilterMenu: { position: "absolute", top: "calc(100% + 5px)", left: 0, zIndex: 40, minWidth: "100%", width: "max-content", maxWidth: 280, maxHeight: 300, overflowY: "auto", display: "grid", gap: 3, padding: 6, border: "1px solid #d6dee9", borderRadius: 11, background: "#fff", boxShadow: "0 14px 32px rgba(40,54,75,.16)" },
  multiFilterOption: { minWidth: 145, minHeight: 31, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, padding: "0 9px", border: 0, borderRadius: 7, background: "transparent", color: "#526177", fontSize: 11.5, fontWeight: 850, textAlign: "left", cursor: "pointer" },
  multiFilterOptionActive: { background: "#eaf2fb", color: "#285b8d" },
  multiFilterClear: { minHeight: 30, marginTop: 3, border: "1px solid #efc2c2", borderRadius: 7, background: "#fff5f5", color: "#bd3e3e", fontSize: 12, fontWeight: 900, cursor: "pointer" },
  resultCount: { display: "flex", alignItems: "baseline", gap: 7, color: "#687386", fontSize: 11.5 },
  searchSummaryRow: { marginTop: 16, paddingTop: 14, borderTop: "1px solid #edf0f5", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 14, flexWrap: "wrap" },
  searchSummaryTools: { display: "flex", alignItems: "center", justifyContent: "flex-end", gap: 8, flexWrap: "wrap" },
  favoriteFilterWrap: { display: "flex", alignItems: "center", gap: 9, padding: "5px 6px 5px 10px", border: "1px solid #e3e7ee", borderRadius: 11, background: "#fafbfc" },
  favoriteFilterLabel: { fontSize: 10.5, fontWeight: 850, color: "#8490a2" },
  favoriteFilterBtn: { minHeight: 32, display: "inline-flex", alignItems: "center", gap: 6, padding: "0 11px", border: "1px solid #d5ddea", borderRadius: 9, background: "#fff", color: "#667085", fontSize: 11.5, fontWeight: 850, cursor: "pointer" },
  favoriteFilterActive: { borderColor: "#e1c36d", background: "#fff7d9", color: "#9a660d", boxShadow: "0 3px 9px rgba(181,126,18,.11)" },
  supportFilterRow: { marginTop: 15, padding: "14px 15px", border: "1px solid #e0e5ef", borderRadius: 13, background: "linear-gradient(135deg,#fafbff,#f8f7fc)", display: "grid", gap: 12 },
  supportFilterTop: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 14, flexWrap: "wrap" },
  supportFilterHeading: { minWidth: 0, display: "flex", alignItems: "center", gap: 8, fontSize: 11.5, lineHeight: 1.4, color: "#344055", flexWrap: "wrap" },
  supportFilterEyebrow: { fontSize: 10.5, fontWeight: 900, color: "#735e9a", letterSpacing: ".02em", whiteSpace: "nowrap" },
  supportFilterOneLine: { minWidth: 0, display: "grid", gap: 2, fontSize: 11.4, color: "#4e596d", fontWeight: 780, lineHeight: 1.4 },
  globalConversionControls: { display: "flex", alignItems: "center", gap: 5, flexWrap: "wrap" },
  globalConversionBtn: { minHeight: 29, padding: "0 9px", border: "1px solid #d9dfea", borderRadius: 8, background: "#fff", color: "#6b7587", fontSize: 10.5, fontWeight: 850, cursor: "pointer" },
  globalConversionActive: { color: "#fff", background: "#66558e", borderColor: "#66558e", boxShadow: "0 3px 8px rgba(86,69,126,.16)" },
  globalConversionSelect: { height: 29, border: "1px solid #d4dce8", borderRadius: 8, background: "#fff", padding: "0 7px", color: "#4f5b70", fontSize: 10.5, fontWeight: 800 },
  supportFilterControls: { minWidth: 0, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap" },
  cutoffBasisToggle: { display: "inline-grid", gridTemplateColumns: "1fr 1fr", gap: 6, padding: 5, borderRadius: 13, background: "#e8ecf3", border: "1px solid #d9dfeb" },
  cutoffBasisBtn: { minWidth: 122, minHeight: 48, display: "grid", placeItems: "center", gap: 2, padding: "7px 12px", border: "1px solid transparent", borderRadius: 10, background: "transparent", color: "#727d8e", cursor: "pointer" },
  cutoffBasisActive: { background: "linear-gradient(135deg,#66558e,#7d6195)", color: "#fff", borderColor: "#5f4e87", boxShadow: "0 7px 16px rgba(86,69,126,.24)", transform: "translateY(-1px)" },
  supportLegend: { display: "flex", alignItems: "center", justifyContent: "flex-end", gap: 7, flexWrap: "wrap" },
  supportFilterBtn: { minHeight: 30, padding: "0 11px", border: "1px solid #d7deea", borderRadius: 999, background: "#fff", color: "#657085", fontSize: 11, fontWeight: 850, cursor: "pointer" },
  supportFilterBtnActive: { background: "#5e5188", borderColor: "#5e5188", color: "#fff", boxShadow: "0 4px 10px rgba(94,81,136,.18)" },
  supportLegendItem: { minHeight: 30, display: "inline-flex", alignItems: "center", gap: 5, padding: "0 10px", border: "1px solid", borderRadius: 999, fontSize: 10.5, fontWeight: 800, cursor: "pointer" },
  supportSelected: { boxShadow: "0 0 0 2px rgba(74,85,115,.17)", transform: "translateY(-1px)" },
  caseStatsGuide: { display: "flex", alignItems: "flex-start", gap: 8, padding: "10px 12px", border: "1px solid #d9e1ee", borderRadius: 11, background: "#f7f9fd", color: "#5c687c", fontSize: 11.5, lineHeight: 1.5 },
  connectionPanel: { display: "grid", gap: 18, padding: 21, border: "1px solid #cbd8e7", borderRadius: 18, background: "linear-gradient(145deg,#ffffff,#f5f8fb)", boxShadow: "0 10px 26px rgba(44,62,86,.07)" },
  connectionHead: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" },
  connectionHeadActions: { marginLeft: "auto", display: "flex", alignItems: "center", justifyContent: "flex-end", gap: 8, flexWrap: "wrap" },
  connectionBandFilterTop: { display: "flex", alignItems: "center", justifyContent: "flex-end", gap: 5, flexWrap: "wrap", padding: "5px 7px", border: "1px solid #d8e0e9", borderRadius: 11, background: "#f7f9fc" },
  connectionBandLabel: { fontSize: 11.5, fontWeight: 950, color: "#66758a", marginRight: 2, whiteSpace: "nowrap" },
  connectionBandBtn: { minHeight: 28, padding: "0 8px", border: "1px solid", borderRadius: 999, fontSize: 11.2, fontWeight: 950, cursor: "pointer", whiteSpace: "nowrap" },
  connectionTitleWrap: { display: "flex", alignItems: "center", gap: 11, minWidth: 0 },
  connectionIcon: { width: 40, height: 40, flex: "0 0 auto", display: "inline-flex", alignItems: "center", justifyContent: "center", borderRadius: 12, color: "#285d87", background: "#e8f1f8" },
  connectionTitle: { display: "block", fontSize: 20, lineHeight: 1.25, color: "#21324a" },
  connectionSub: { display: "block", maxWidth: 720, marginTop: 5, fontSize: 13, lineHeight: 1.6, color: "#69768a", wordBreak: "break-word", overflowWrap: "anywhere" },
  connectionModeToggle: { display: "inline-grid", gridTemplateColumns: "1fr 1fr", gap: 4, padding: 4, borderRadius: 11, background: "#e9edf4" },
  connectionModeBtn: { minHeight: 34, padding: "0 13px", border: 0, borderRadius: 8, background: "transparent", color: "#687488", fontSize: 11.5, fontWeight: 900, cursor: "pointer" },
  connectionModeActive: { color: "#fff", background: "#5f4f88", boxShadow: "0 3px 9px rgba(86,69,126,.2)" },
  connectionModeChooser: { display: "grid", gridTemplateColumns: "repeat(2,minmax(0,1fr))", gap: 10 },
  connectionModeCard: { minWidth: 0, display: "grid", gridTemplateColumns: "auto minmax(0,1fr)", gridTemplateRows: "auto auto", columnGap: 12, rowGap: 5, alignItems: "center", padding: "15px 16px", border: "1px solid #d4deea", borderRadius: 14, background: "#fff", color: "#526075", textAlign: "left", cursor: "pointer" },
  connectionModeCardActive: { borderColor: "#315f88", background: "linear-gradient(135deg,#edf5fb,#fff)", color: "#234d73", boxShadow: "0 0 0 2px rgba(49,95,136,.11),0 7px 16px rgba(43,79,112,.10)" },
  connectionUniversitySelector: { minHeight: 78, padding: "9px 10px", border: "1px solid #d9e1ec", borderRadius: 12, background: "#f8fafd" },
  connectionControls: { display: "grid", gridTemplateColumns: "minmax(0,1.65fr) minmax(185px,.55fr) minmax(155px,.42fr)", gap: 12, alignItems: "stretch" },
  connectionCriterion: { minHeight: 112, minWidth: 0, display: "grid", gridTemplateColumns: "repeat(4,minmax(0,1fr))", gap: 8, padding: 9, border: "1px solid #cfdae7", borderRadius: 15, background: "#eef3f7", overflow: "hidden" },
  connectionCriteriaHeading: { gridColumn: "1/-1", display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 12, padding: "4px 5px 2px", color: "#566579", fontSize: 11.5, lineHeight: 1.4, flexWrap: "wrap" },
  criterionItem: { minWidth: 0, display: "grid", alignContent: "center", justifyItems: "center", gap: 6, padding: "12px 10px", borderRadius: 11, background: "#fff", color: "#405069", border: "1px solid #dbe3ec", textAlign: "center", boxShadow: "0 2px 7px rgba(51,70,94,.035)" },
  criterionLabel: { display: "block", fontSize: 11.5, lineHeight: 1.3, fontWeight: 850, color: "#758196" },
  criterionValue: { display: "block", maxWidth: "100%", fontSize: 14, lineHeight: 1.3, fontWeight: 900, color: "#35475f", wordBreak: "break-word", overflowWrap: "anywhere" },
  criterionValueStrong: { display: "block", fontSize: 18, lineHeight: 1.15, fontWeight: 950, color: "inherit" },
  criterionMethod: { background: "#f9fbfd", color: "#344b64", border: "1px solid #d7e1eb" },
  criterionGroup: { background: "#eef8f4", color: "#2f6654", border: "1px solid #c8e0d7" },
  criterionGrade: { background: "#eaf3ff", color: "#224f88", border: "1px solid #bfd4ef" },
  criterionCut: { background: "#fff4df", color: "#7b551d", border: "1px solid #e8cc98" },
  connectionSelectLabel: { display: "grid", alignContent: "center", gap: 7, fontSize: 12.5, fontWeight: 900, color: "#526177" },
  connectionRangeCard: { padding: "12px 13px", border: "1px solid #d6e0ea", borderRadius: 14, background: "#fbfcfe" },
  connectionSelect: { width: "100%", height: 48, border: "1px solid #b9c8dc", borderRadius: 11, background: "#fff", padding: "0 12px", color: "#25354c", fontSize: 13.5, fontWeight: 800, outline: "none" },
  connectionResultCount: { minHeight: 112, display: "grid", alignContent: "center", justifyItems: "center", gap: 6, padding: "12px 9px", border: "1px solid #bfd1e2", borderRadius: 14, background: "linear-gradient(135deg,#eaf3fa,#f8fbfd)", color: "#244f75", textAlign: "center" },
  resultCountLabel: { display: "block", fontSize: 11.8, lineHeight: 1.3, fontWeight: 900, color: "#58728b" },
  resultCountValue: { display: "block", fontSize: 22, lineHeight: 1.05, fontWeight: 950, color: "#1e4f79" },
  resultCountMeta: { display: "block", fontSize: 11.8, lineHeight: 1.4, color: "#60788e" },
  connectionStats: { display: "grid", gridTemplateColumns: "repeat(4,minmax(0,1fr))", gap: 9 },
  connectionStatCard: { minWidth: 0, minHeight: 70, display: "grid", alignContent: "center", justifyItems: "center", gap: 5, padding: "10px 9px", border: "1px solid #dfe5ee", borderRadius: 12, background: "#f8fafc", textAlign: "center" },
  connectionStatExact: { background: "#edf5fb", borderColor: "#c8dce9" },
  connectionStatDistinct: { background: "#f3f5f8", borderColor: "#d9dfe7" },
  connectionStatOfficial: { background: "#eef8f3", borderColor: "#c9e1d5" },
  connectionStatIntegrated: { background: "#fff6e8", borderColor: "#ead2aa" },
  connectionStatLabel: { display: "block", fontSize: 11.5, lineHeight: 1.35, fontWeight: 850, color: "#748196", wordBreak: "keep-all" },
  connectionStatValue: { display: "block", fontSize: 15.5, lineHeight: 1.15, fontWeight: 950, color: "#2f435e" },
  connectionNotice: { minWidth: 0, display: "flex", alignItems: "center", gap: 9, padding: "10px 13px", border: "1px solid #ead39b", borderRadius: 11, background: "#fff8e7", color: "#66501d", fontSize: 11.8, lineHeight: 1.45, whiteSpace: "normal", overflowWrap: "anywhere" },
  sameCutNotice: { flex: "0 0 auto", marginLeft: "auto", padding: "3px 8px", borderRadius: 999, background: "#f4e4b9", color: "#73571d", fontStyle: "normal", fontSize: 11.5, fontWeight: 900 },
  connectionEmpty: { padding: 21, border: "1px dashed #cfd9e6", borderRadius: 11, background: "#fafbfc", color: "#7f8998", fontSize: 12.5, textAlign: "center" },
  connectionDisplayBar: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, padding: "10px 12px", border: "1px solid #dce3ed", borderRadius: 11, background: "#fafbfe", color: "#657186", fontSize: 11.5, lineHeight: 1.5, flexWrap: "wrap" },
  connectionSummaryGuide: { display: "grid", gridTemplateColumns: "minmax(0,1fr) auto", alignItems: "center", gap: 12, padding: "12px 14px", border: "1px solid #cdd9e7", borderRadius: 12, background: "linear-gradient(135deg,#f4f8fc,#fff)", color: "#536278" },
  connectionSummaryCopy: { minWidth: 0, display: "grid", gap: 3, fontSize: 11.5, lineHeight: 1.55 },
  connectionSummaryChips: { display: "flex", alignItems: "center", justifyContent: "flex-end", gap: 6, flexWrap: "wrap" },
  connectionSummaryChip: { display: "inline-grid", gridTemplateColumns: "auto auto", alignItems: "center", gap: 5, minHeight: 30, padding: "0 9px", border: "1px solid #d5deea", borderRadius: 999, background: "#fff", color: "#4d5f76", fontSize: 11.5, fontWeight: 900, whiteSpace: "nowrap" },
  connectionDisplayToggle: { display: "inline-grid", gridTemplateColumns: "1fr 1fr", gap: 4, padding: 4, borderRadius: 10, background: "#e9edf4" },
  connectionDisplayButton: { minHeight: 31, padding: "0 10px", border: "1px solid transparent", borderRadius: 7, background: "transparent", color: "#68758a", fontSize: 12, fontWeight: 900, cursor: "pointer" },
  connectionDisplayActive: { background: "#315f88", color: "#fff", borderColor: "#315f88", boxShadow: "0 4px 10px rgba(49,95,136,.18)" },
  connectionCandidateSearch: { minHeight: 46, display: "flex", alignItems: "center", gap: 9, padding: "0 12px", border: "1px solid #cbd7e6", borderRadius: 11, background: "#fff", color: "#52657e", boxShadow: "0 3px 10px rgba(48,65,88,.04)" },
  connectionGrid: { display: "grid", gridTemplateColumns: "repeat(3,minmax(0,1fr))", gap: 12 },
  connectionCard: { minWidth: 0, display: "grid", alignContent: "start", gap: 9, padding: 14, border: "1px solid #d5e0ed", borderRadius: 14, background: "#fff", color: "#303e54", textAlign: "left", boxShadow: "0 4px 12px rgba(48,60,80,.045)", cursor: "pointer", transition: "border-color .15s,box-shadow .15s,transform .15s" },
  connectionCardSelected: { borderColor: "#315f88", boxShadow: "0 0 0 2px rgba(49,95,136,.14),0 8px 18px rgba(43,79,112,.12)", transform: "translateY(-1px)" },
  connectionCardHead: { minWidth: 0, display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 7, fontSize: 12 },
  connectionUniversityWrap: { minWidth: 0, display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" },
  connectionEntityLabel: { display: "inline-flex", alignItems: "center", justifyContent: "center", minHeight: 20, padding: "0 6px", borderRadius: 6, background: "#e8eef7", color: "#536785", fontSize: 11.5, fontWeight: 950 },
  connectionUniversityName: { minWidth: 0, fontSize: 16, lineHeight: 1.3, color: "#173a68", fontWeight: 950, overflowWrap: "anywhere" },
  connectionMinimumDanger: { display: "inline-flex", width: "fit-content", padding: "3px 6px", borderRadius: 999, border: "1px solid #efb6b6", background: "#fff0f0", color: "#b22f2f", fontSize: 10.2, fontWeight: 950, fontStyle: "normal", lineHeight: 1 },
  connectionDepartmentWrap: { display: "grid", gap: 4, padding: "9px 10px", border: "1px solid #d7e2ed", borderRadius: 9, background: "linear-gradient(135deg,#f4f8fc,#fff)" },
  connectionFavoriteBtn: { flex: "0 0 auto", width: 29, height: 29, display: "inline-flex", alignItems: "center", justifyContent: "center", border: "1px solid #d4dce7", borderRadius: 8, background: "#fff", color: "#8b95a3", cursor: "pointer" },
  connectionDepartment: { minHeight: 0, fontSize: 16, lineHeight: 1.45, color: "#244f75", fontWeight: 900, wordBreak: "keep-all", overflowWrap: "anywhere" },
  connectionMeta: { minHeight: 21, display: "flex", alignItems: "center", gap: 5, flexWrap: "wrap", color: "#6f7c90", fontSize: 12 },
  integratedBadge: { padding: "3px 6px", borderRadius: 999, background: "#fff3d9", color: "#86601c", fontWeight: 900 },
  officialBadge: { padding: "3px 6px", borderRadius: 999, background: "#e9f5ef", color: "#2e7358", fontWeight: 900 },
  connectionDataCompare: { minWidth: 0, display: "grid", gridTemplateColumns: "minmax(0,1fr)", gap: 8 },
  connectionNaviBlock: { minWidth: 0, display: "grid", alignContent: "start", gap: 8, padding: 10, border: "1px solid #cbdbea", borderRadius: 11, background: "linear-gradient(135deg,#f2f7fb,#fff)", color: "#35536f" },
  connectionSchoolBlock: { minWidth: 0, display: "grid", alignContent: "start", gap: 8, padding: 10, border: "1px solid #e6c2c8", borderRadius: 11, background: "linear-gradient(135deg,#fff3f5,#fffafb)", color: "#713f49" },
  connectionDataHeading: { minWidth: 0, display: "grid", gap: 3 },
  connectionNaviBadge: { width: "fit-content", display: "inline-flex", alignItems: "center", minHeight: 21, padding: "0 7px", borderRadius: 7, background: "#dfeaf4", color: "#315f88", fontSize: 10.5, fontWeight: 950 },
  connectionSchoolBadge: { width: "fit-content", display: "inline-flex", alignItems: "center", minHeight: 21, padding: "0 7px", borderRadius: 7, background: "#f3dce1", color: "#8a4050", fontSize: 10.5, fontWeight: 950 },
  connectionNaviMetrics: { minWidth: 0, display: "grid", gridTemplateColumns: "repeat(2,minmax(0,1fr))", gap: 5 },
  connectionSchoolMetrics: { minWidth: 0, display: "grid", gridTemplateColumns: "repeat(3,minmax(0,1fr))", gap: 5 },
  connectionCutBasisMetric: { borderColor: "#e2bd78", background: "#fff2d8" },
  connectionSchoolBlockFoot: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 7, flexWrap: "wrap", color: "#86656c", fontSize: 10.5 },
  connectionSchoolLink: { minHeight: 35, padding: "0 9px", border: "1px solid #dfb7bf", borderRadius: 8, background: "#fff", color: "#8a4050", fontSize: 11.5, fontWeight: 900, cursor: "pointer", whiteSpace: "nowrap" },
  connectionSource: { display: "grid", gap: 2, padding: "7px 8px", borderRadius: 8, background: "rgba(255,255,255,.72)", color: "#6e6680", fontSize: 11.2, lineHeight: 1.45 },
  connectionCardFoot: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, paddingTop: 8, borderTop: "1px dashed #dce3ec", fontSize: 11.5, flexWrap: "wrap" },
  connectionFooterNav: { display: "grid", gridTemplateColumns: "auto minmax(0,1fr) auto", alignItems: "center", gap: 10, paddingTop: 11, borderTop: "1px solid #e1e6ee" },
  connectionBackButton: { minHeight: 40, padding: "0 13px", border: "1px solid #cbd6e5", borderRadius: 10, background: "#fff", color: "#465873", fontSize: 12.5, fontWeight: 900, cursor: "pointer" },
  connectionSelectionStatus: { minWidth: 0, display: "grid", justifyItems: "center", gap: 3, color: "#707c8f", fontSize: 11.5, textAlign: "center" },
  connectionNextButton: { minHeight: 42, padding: "0 15px", border: 0, borderRadius: 10, background: "#315f88", color: "#fff", fontSize: 12.5, fontWeight: 950, cursor: "pointer", boxShadow: "0 5px 12px rgba(49,95,136,.18)" },
  focusFallbackNotice: { display: "flex", alignItems: "flex-start", gap: 7, padding: "9px 11px", border: "1px solid #edd2a8", borderRadius: 10, background: "#fff8ea", color: "#7a5b25", fontSize: 10.8, lineHeight: 1.5 },
  resultList: { display: "grid", gap: 10 },
  resultCard: { display: "grid", gap: 0, border: "1px solid #d6e0ec", borderRadius: 15, background: "#fff", overflow: "hidden", boxShadow: "0 5px 15px rgba(52,62,78,.04)" },
  resultSummary: { minWidth: 0, display: "grid", gridTemplateColumns: "minmax(300px,1fr) auto auto", alignItems: "center", gap: 14, padding: "17px 18px", background: "linear-gradient(135deg,#fff,#f8fafe)" },
  resultSummaryIdentity: { minWidth: 0, display: "grid", gap: 5 },
  resultEntityLabel: { display: "inline-flex", alignItems: "center", justifyContent: "center", minHeight: 22, padding: "0 7px", borderRadius: 7, background: "#e7edf6", color: "#48617f", fontSize: 11.5, fontWeight: 950, whiteSpace: "nowrap" },
  resultDepartmentLine: { minWidth: 0, display: "flex", alignItems: "center", gap: 7, flexWrap: "wrap" },
  resultQuickStats: { display: "grid", gridTemplateColumns: "repeat(3,74px)", gap: 5 },
  resultActions: { display: "flex", alignItems: "center", justifyContent: "flex-end", gap: 7, flexWrap: "wrap" },
  resultToggle: { minHeight: 38, display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 5, padding: "0 12px", border: "1px solid #cbd6e4", borderRadius: 10, background: "#fff", color: "#354b68", fontSize: 12.5, fontWeight: 900, cursor: "pointer", whiteSpace: "nowrap" },
  resultConnectButton: { minHeight: 38, display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 5, padding: "0 11px", border: "1px solid #d7cbea", borderRadius: 10, background: "#f7f2fc", color: "#5b4385", fontSize: 12, fontWeight: 900, cursor: "pointer", whiteSpace: "nowrap" },
  schoolTrendPanel: { display: "grid", gridTemplateColumns: "minmax(180px,.72fr) minmax(245px,.92fr) minmax(300px,1.55fr) auto", alignItems: "center", gap: 12, padding: "13px 15px", borderTop: "1px solid #e5c4ca", borderBottom: "1px solid #e5c4ca", background: "linear-gradient(135deg,#fff3f5,#fffafb)", color: "#6e4650" },
  schoolTrendCompact: { paddingTop: 11, paddingBottom: 11 },
  schoolTrendExpanded: { marginTop: 14, borderTop: "1px solid #dfb6be", boxShadow: "inset 0 5px 0 rgba(181,86,105,.08)" },
  schoolTrendHeading: { minWidth: 0, display: "grid", gap: 5 },
  schoolTrendSeparation: { display: "grid", gap: 1, fontSize: 11, lineHeight: 1.4, color: "#87676e" },
  schoolSourceBadge: { width: "fit-content", display: "inline-flex", alignItems: "center", minHeight: 21, padding: "0 7px", borderRadius: 7, background: "#f3dce1", color: "#8a4050", fontSize: 10.5, fontWeight: 950 },
  schoolTrendMetrics: { display: "grid", gridTemplateColumns: "repeat(3,minmax(0,1fr))", gap: 5 },
  schoolTrendTypes: { minWidth: 0, display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(155px,1fr))", alignItems: "stretch", gap: 7 },
  schoolTrendTypeMetrics: { display: "grid", gridTemplateColumns: "repeat(3,minmax(0,1fr))", gap: 4 },
  schoolTrendMore: { gridColumn: "1/-1", padding: "4px 2px", fontSize: 10.5, color: "#8b6f75" },
  schoolTrendAction: { minWidth: 150, display: "grid", justifyItems: "end", gap: 5, color: "#86656c", fontSize: 11, lineHeight: 1.45 },
  schoolTrendOpenButton: { minHeight: 38, padding: "0 11px", border: "1px solid #dfb7bf", borderRadius: 9, background: "#fff", color: "#8a4050", fontSize: 11.5, fontWeight: 900, cursor: "pointer", whiteSpace: "nowrap" },
  resultCardBody: { minWidth: 0, display: "grid", gridTemplateColumns: "minmax(245px,285px) minmax(0,1fr)", gap: 16, padding: "18px", borderTop: "1px solid #e1e7ef", background: "#fff" },
  resultIdentity: { minWidth: 0, display: "grid", alignContent: "start", gap: 10, padding: 14, borderRadius: 12, background: "linear-gradient(180deg,#f5f8fc,#fafbfd)", border: "1px solid #e3e8f0", overflow: "visible", wordBreak: "keep-all", overflowWrap: "anywhere" },
  identityLabel: { fontSize: 11.5, color: "#5c6d84", fontWeight: 950 },
  identitySourceNote: { display: "block", minWidth: 0, fontSize: 11.5, lineHeight: 1.55, color: "#768398", wordBreak: "keep-all", overflowWrap: "anywhere" },
  detailTabGuide: { display: "grid", gap: 3, padding: "9px", borderRadius: 8, border: "1px solid #e0e5ed", background: "#fff", color: "#6c788a", fontSize: 10.3, lineHeight: 1.4 },
  sameUnitNote: { minWidth: 0, padding: "9px", borderRadius: 8, background: "#eef3f8", color: "#667488", fontSize: 12.5, lineHeight: 1.55, wordBreak: "keep-all", overflowWrap: "anywhere" },
  universityLine: { minWidth: 0, display: "flex", alignItems: "center", gap: 7, flexWrap: "wrap" },
  universityName: { margin: 0, fontFamily: "KDRound,Pretendard, 'Noto Sans KR', system-ui, sans-serif", fontSize: 17.5, lineHeight: 1.3, fontWeight: 850, letterSpacing: "-.015em", color: "#18304f" },
  fieldBadge: { display: "inline-flex", padding: "3px 7px", borderRadius: 999, background: "#e8edf5", color: "#506078", fontSize: 10.3, fontWeight: 900 },
  naviInlineBadge: { display: "inline-flex", alignItems: "center", minHeight: 21, padding: "0 7px", borderRadius: 7, background: "#eee9f8", color: "#66518e", fontSize: 10.2, fontWeight: 950 },
  favoriteBtn: { flex: "0 0 auto", width: 34, height: 34, borderRadius: 9, border: "1px solid #d2dbe8", display: "inline-flex", alignItems: "center", justifyContent: "center", color: "#7b8799", background: "#fff", cursor: "pointer" },
  favoriteBtnActive: { color: "#a96f08", background: "#fff7d8", borderColor: "#dec06a" },
  favoriteBtnDisabled: { opacity: .42, cursor: "not-allowed" },
  unitTitle: { minWidth: 0, fontFamily: "KDRound,Pretendard, 'Noto Sans KR', system-ui, sans-serif", fontSize: 14.5, lineHeight: 1.5, fontWeight: 850, color: "#2b3d55", wordBreak: "keep-all", overflowWrap: "anywhere" },
  location: { fontSize: 12.3, color: "#6f7d91" },
  previousUnit: { minWidth: 0, display: "grid", gap: 7, padding: "12px", border: "1px solid #dce4ef", borderRadius: 10, background: "#fff", fontSize: 11.5, lineHeight: 1.55, color: "#657286", wordBreak: "keep-all", overflowWrap: "anywhere" },
  resultDetailArea: { minWidth: 0, display: "grid", alignContent: "start", gap: 10 },
  detailTabs: { display: "grid", gridTemplateColumns: "repeat(4,minmax(0,1fr))", gap: 5, padding: 5, border: "1px solid #dce3ed", borderRadius: 11, background: "#edf1f6" },
  detailTabButton: { minHeight: 38, border: "1px solid transparent", borderRadius: 9, background: "transparent", color: "#5f6d82", fontSize: 12, fontWeight: 900, cursor: "pointer" },
  detailTabActive: { background: "#fff", borderColor: "#d4dce8", color: "#56417f", boxShadow: "0 3px 8px rgba(70,55,105,.12)" },
  admissionColumns: { minWidth: 0, display: "grid", gridTemplateColumns: "repeat(2,minmax(0,1fr))", gap: 10 },
  admissionColumnsSingle: { gridTemplateColumns: "minmax(0,1fr)" },
  resultSection: { minWidth: 0, display: "grid", alignContent: "start", gap: 7 },
  resultSectionTitle: { minHeight: 26, display: "flex", alignItems: "center", gap: 6, fontSize: 11, fontWeight: 850, color: "#697487" },
  sectionTypeBadge: { display: "inline-flex", alignItems: "center", padding: "4px 7px", borderRadius: 7, fontSize: 11.5, fontWeight: 900 },
  sectionTeaching: { color: "#315f9a", background: "#eaf2ff" },
  sectionHolistic: { color: "#76518f", background: "#f3eafb" },
  sectionRegular: { color: "#27715b", background: "#e9f7f1" },
  sectionMinimum: { color: "#9a6419", background: "#fff3d8" },
  admissionItems: { display: "grid", gap: 9 },
  admissionItemsDense: { gridTemplateColumns: "repeat(auto-fit,minmax(215px,1fr))", alignItems: "stretch" },
  admissionItem: { minWidth: 0, display: "grid", alignContent: "start", gap: 8, padding: "12px", borderRadius: 11, border: "1px solid #dce3ed", background: "#fbfcfd", fontSize: 12.5, lineHeight: 1.5 },
  admissionItemHead: { minWidth: 0, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6 },
  admissionName: { minWidth: 0, color: "#26384f", fontSize: 13.5, fontWeight: 900, lineHeight: 1.45, wordBreak: "keep-all", overflowWrap: "anywhere" },
  officialCutLabel: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 7, paddingTop: 2, color: "#728096", fontSize: 10.5, fontWeight: 900 },
  officialCutBasisTag: { flex: "0 0 auto", display: "inline-flex", alignItems: "center", minHeight: 20, padding: "0 6px", borderRadius: 999, background: "#ebe5f6", color: "#5b4387", fontSize: 10, fontWeight: 950 },
  supportBadge: { flex: "0 0 auto", display: "inline-flex", alignItems: "center", justifyContent: "center", minWidth: 38, padding: "3px 7px", border: "1px solid", borderRadius: 999, fontSize: 10.5, fontWeight: 900 },
  cutoffGrid: { display: "grid", gridTemplateColumns: "1fr 1fr", gap: 5 },
  cutoffBox: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 7, minHeight: 39, padding: "7px 9px", border: "1px solid #e0e5ed", borderRadius: 9, background: "rgba(255,255,255,.78)", color: "#677387", fontFamily: "KDRound,Pretendard, 'Noto Sans KR', 'Apple SD Gothic Neo', system-ui, sans-serif" },
  cutoffBoxActive: { borderColor: "#66558e", background: "linear-gradient(135deg,#f3effb,#fff)", color: "#5b4787", boxShadow: "0 0 0 2px rgba(102,85,142,.12),0 4px 10px rgba(86,69,126,.10)" },
  cutoffBoxLabel: { fontSize: 11.5, lineHeight: 1.2, fontWeight: 900, letterSpacing: "-.01em" },
  cutoffBoxValue: { fontSize: 15, lineHeight: 1.1, fontWeight: 950, letterSpacing: "-.02em" },
  studentDifference: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6, fontSize: 10.5, fontWeight: 750 },
  caseNone: { color: "#9aa2af", fontSize: 10 },
  caseDisclosure: { marginTop: 2, padding: "8px", border: "1px solid #ded5ec", borderRadius: 10, background: "#faf7fe", display: "grid", gap: 7 },
  caseToggleBtn: { minHeight: 54, display: "grid", gridTemplateColumns: "minmax(0,1fr) auto auto", alignItems: "center", gap: 9, padding: "7px 9px", border: "1px solid #d6deea", borderRadius: 10, background: "linear-gradient(135deg,#fff,#f8f9fc)", color: "#526078", cursor: "pointer", textAlign: "left" },
  caseToggleIdentity: { minWidth: 0, display: "grid", gap: 2 },
  caseToggleCount: { minWidth: 56, display: "grid", justifyItems: "center", gap: 0, padding: "4px 7px", borderRadius: 8, background: "#eee9f8", color: "#614d88" },
  caseToggleAction: { whiteSpace: "nowrap", fontSize: 9.8, fontWeight: 850, color: "#697589" },
  caseCutGrid: { display: "grid", gridTemplateColumns: "repeat(3,minmax(0,1fr))", gap: 5 },
  caseScopeNote: { display: "grid", gap: 2, color: "#7d8797", fontSize: 9.7, lineHeight: 1.4, textAlign: "center" },
  caseCutCard: { display: "grid", gap: 2, padding: "7px 5px", borderRadius: 8, border: "1px solid", textAlign: "center" },
  caseCutSelected: { boxShadow: "0 0 0 2px rgba(91,67,136,.17),0 4px 10px rgba(91,67,136,.10)", transform: "translateY(-1px)" },
  caseCutLabel: { fontFamily: "KDRound,Pretendard, 'Noto Sans KR', 'Apple SD Gothic Neo', system-ui, sans-serif", fontSize: 11.5, fontWeight: 900, letterSpacing: "-.01em" },
  caseCutValue: { fontFamily: "KDRound,Pretendard, 'Noto Sans KR', 'Apple SD Gothic Neo', system-ui, sans-serif", fontSize: 14, lineHeight: 1.1, fontWeight: 950, letterSpacing: "-.02em" },
  case30: { color: "#39638d", background: "#eef5fd", borderColor: "#cbdced" },
  case50: { color: "#64518e", background: "#f4effb", borderColor: "#d9cdea" },
  case70: { color: "#8b5f22", background: "#fff6e6", borderColor: "#ead3aa" },
  relatedDetails: { marginTop: 8, borderTop: "1px solid #e0e5ed", paddingTop: 8 },
  relatedSummary: { cursor: "pointer", listStyle: "none", display: "flex", alignItems: "center", justifyContent: "space-between", fontSize: 11, fontWeight: 850, color: "#526078" },
  relatedBody: { marginTop: 7, display: "grid", gap: 8, fontSize: 10.5 },
  teachingItem: { borderColor: "#d3dff0", background: "#f5f8ff" },
  holisticItem: { borderColor: "#e1d8ea", background: "#fbf7fe" },
  regularItem: { borderColor: "#cee2da", background: "#f3faf7" },
  regularHead: { display: "flex", justifyContent: "space-between", alignItems: "center", gap: 7 },
  regularPercentile: { flex: "0 0 auto", padding: "4px 7px", borderRadius: 8, background: "#dff1e9", color: "#276e57", fontSize: 10.5, fontWeight: 800 },
  regularMeta: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, color: "#647386" },
  regularSubjects: { margin: 0, paddingTop: 5, borderTop: "1px dashed #d7e4df", color: "#4f625c", fontSize: 10.5, lineHeight: 1.45, wordBreak: "keep-all" },
  none: { padding: "11px 8px", borderRadius: 9, background: "#f5f6f8", color: "#9aa1ad", fontSize: 11.5, lineHeight: 1.4, textAlign: "center" },
  minimumAlertBadge: { display: "inline-flex", alignItems: "center", gap: 4, width: "fit-content", marginTop: 6, padding: "5px 8px", borderRadius: 999, border: "1px solid #efb6b6", background: "#fff0f0", color: "#b12f2f", fontSize: 11.5, fontWeight: 950, lineHeight: 1 },
  minimumList: { display: "grid", gap: 7 },
  minimumItem: { display: "grid", gap: 5, padding: "10px", borderRadius: 10, border: "1px solid #ead6a5", background: "#fffaf0", fontSize: 11.5 },
  minimumItemDanger: { border: "1.5px solid #e7a5a5", background: "#fff7f7" },
  minimumHead: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 7 },
  minimumYearBadge: { flex: "0 0 auto", display: "inline-flex", alignItems: "center", padding: "3px 6px", border: "1px solid #b8d1ea", borderRadius: 999, background: "#eaf3fc", color: "#245985", fontSize: 10.2, fontWeight: 900, lineHeight: 1.2 },
  minimumYearBadgeReference: { borderColor: "#e3c88d", background: "#fff4d9", color: "#805b14" },
  minimumCriteriaRow: { display: "flex", alignItems: "center", gap: 7, minWidth: 0 },
  minimumCriteria: { flex: 1, minWidth: 0, padding: "6px 7px", borderRadius: 7, background: "#fff2cc", color: "#7a5718", lineHeight: 1.48, wordBreak: "keep-all", overflowWrap: "anywhere" },
  minimumStatusBadge: { flex: "0 0 auto", display: "inline-flex", alignItems: "center", justifyContent: "center", padding: "5px 7px", borderRadius: 999, fontSize: 10.5, fontWeight: 950, lineHeight: 1, whiteSpace: "nowrap" },
  minimumStatusDanger: { border: "1px solid #efb2b2", background: "#ffeded", color: "#b32424" },
  minimumStatusSuccess: { border: "1px solid #b9ddc4", background: "#edf8f1", color: "#276443" },
  minimumStatusWarning: { border: "1px solid #e6cf9a", background: "#fff8e6", color: "#89631b" },
  minimumStatusNeutral: { border: "1px solid #d8dce4", background: "#f4f6f8", color: "#687384" },
  minimumNote: { color: "#786e5e", lineHeight: 1.5, wordBreak: "keep-all", overflowWrap: "anywhere" },
  minimumEvaluationNote: { color: "#8a7d6a", fontSize: 10.2, fontWeight: 800 },

  pagination: { display: "flex", justifyContent: "center", alignItems: "center", gap: 7, padding: "14px 8px 5px", flexWrap: "wrap" },
  pageNavBtn: { minHeight: 34, display: "inline-flex", alignItems: "center", gap: 3, padding: "0 11px", border: "1px solid #d4dce8", borderRadius: 9, background: "#fff", color: "#536075", fontSize: 11.5, fontWeight: 850, cursor: "pointer" },
  pageIconBtn: { width: 34, height: 34, display: "inline-flex", alignItems: "center", justifyContent: "center", border: "1px solid #d4dce8", borderRadius: 9, background: "#fff", color: "#697588", cursor: "pointer" },
  pageNumbers: { display: "flex", gap: 4 },
  pageNumberBtn: { width: 32, height: 32, border: "1px solid #d9e0ea", borderRadius: 8, background: "#fff", color: "#637084", fontSize: 11.5, fontWeight: 800, cursor: "pointer" },
  pageNumberActive: { color: "#fff", background: "#65548f", borderColor: "#65548f", boxShadow: "0 4px 10px rgba(77,62,116,.18)" },
  pageStatus: { minWidth: 60, display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 5, padding: "0 8px", height: 32, borderRadius: 8, background: "#f1f3f7", color: "#707b8d", fontSize: 11.5 },
  adminWrap: { display: "grid", gap: 16, padding: 18, border: "1px solid #d9dfeb", borderRadius: 18, background: "linear-gradient(180deg,#fff,#fcfcfe)", boxShadow: "0 8px 24px rgba(52,62,78,.05)" },
  adminHead: { display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12 },
  adminHeadingText: { display: "grid", gap: 1, minWidth: 0 },
  adminTitle: { display: "inline", margin: "0 0 0 8px", fontSize: 20, lineHeight: 1.2, letterSpacing: "-.025em", color: "#283247" },
  muted: { margin: "7px 0 0", fontSize: 13.5, lineHeight: 1.6, color: "#737d8e", fontWeight: 650 },
  compareGrid: { display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 },
  summaryCard: { padding: 16, borderRadius: 15, border: "1px solid", display: "grid", gap: 12, minWidth: 0 },
  summarySchool: { background: "#f3faf6", borderColor: "#c9dfd1" },
  summaryDraft: { background: "#f5f8ff", borderColor: "#ccd8ec" },
  summaryTop: { display: "flex", justifyContent: "space-between", gap: 10, alignItems: "flex-start" },
  summaryTitle: { fontSize: 15.5, lineHeight: 1.25, color: "#29374c", letterSpacing: "-.015em" },
  summaryDescription: { fontSize: 12, lineHeight: 1.5, color: "#738094" },
  statePill: { padding: "4px 8px", borderRadius: 999, fontSize: 10.5, fontWeight: 900 },
  stateSchool: { color: "#287348", background: "#e1f3e8" },
  stateDraft: { color: "#315a9b", background: "#e7efff" },
  statGrid: { display: "grid", gridTemplateColumns: "repeat(4,minmax(0,1fr))", gap: 7 },
  miniStat: { display: "grid", gap: 3, padding: "10px 8px", borderRadius: 10, background: "rgba(255,255,255,.82)", textAlign: "center", border: "1px solid rgba(210,219,233,.62)" },
  miniStatLabel: { fontSize: 10.5, color: "#718095", fontWeight: 800 },
  miniStatValue: { fontSize: 19, lineHeight: 1.1, color: "#243d64", fontWeight: 900 },
  sourceMeta: { display: "grid", gap: 4, paddingTop: 2, fontSize: 12, lineHeight: 1.5, color: "#6f7888", minWidth: 0 },
  uploadPanel: { display: "grid", gridTemplateColumns: "auto 1fr auto auto", gap: 9, alignItems: "center", padding: 12, borderRadius: 13, border: "1px solid #e2e6ee", background: "#f7f8fb" },
  fileName: { minWidth: 0, display: "grid", gap: 2, fontSize: 12, color: "#737c8c", overflow: "hidden" },
  statusLine: { display: "flex", alignItems: "center", gap: 7, padding: "8px 10px", borderRadius: 9, background: "#f1f3f7", color: "#667085", fontSize: 11.5 },
  notice: { display: "flex", gap: 7, padding: 10, borderRadius: 10, background: "#fff8e7", color: "#725d26", fontSize: 11.5, lineHeight: 1.5 },
  primaryBtn: { minHeight: 38, display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 6, padding: "0 13px", border: 0, borderRadius: 10, color: "#fff", background: "#66558e", fontWeight: 850, cursor: "pointer" },
  secondaryBtn: { minHeight: 38, display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 6, padding: "0 12px", border: "1px solid #cbd5e3", borderRadius: 10, color: "#455166", background: "#fff", fontWeight: 800, cursor: "pointer" },
  dangerGhost: { minHeight: 34, display: "inline-flex", alignItems: "center", gap: 5, padding: "0 10px", border: "1px solid #ebc7c2", borderRadius: 9, color: "#ae4c42", background: "#fff8f7", fontWeight: 800, cursor: "pointer" },
  recommendAdminPanel: { display: "grid", gap: 12, padding: 15, border: "1px solid #cfe0d8", borderRadius: 15, background: "linear-gradient(135deg,#f5fbf8,#fff)" },
  recommendAdminHead: { display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 12 },
  recommendDataGrid: { display: "grid", gridTemplateColumns: "1fr 1fr", gap: 9 },
  recommendDataCard: { minWidth: 0, display: "grid", gap: 4, padding: 11, border: "1px solid #d7e5de", borderRadius: 10, background: "#fff", color: "#596b63" },
  recommendUploadRow: { display: "grid", gridTemplateColumns: "auto minmax(0,1fr) auto auto", gap: 8, alignItems: "center" },
  recommendOfficialNote: { display: "flex", alignItems: "flex-start", gap: 7, padding: "9px 10px", borderRadius: 9, background: "#eef7f2", color: "#4d665a", fontSize: 11.5, lineHeight: 1.5 },
  recommendOfficialLink: { width: "fit-content", display: "inline-flex", marginTop: 5, color: "#315f88", fontSize: 11.5, fontWeight: 900, textDecoration: "none" },
  recommendSourceBadge: { width: "fit-content", display: "inline-flex", alignItems: "center", minHeight: 21, padding: "0 7px", borderRadius: 7, background: "#e2f2e8", color: "#2e6a49", fontSize: 10.3, fontWeight: 950 },
  // 5번 요청: "공식 자료"(초록)와 "다른 대학 기반 추정"(주황)이 색으로도 바로 구분되게 합니다.
  recommendSourceBadgeEstimate: { width: "fit-content", display: "inline-flex", alignItems: "center", minHeight: 21, padding: "0 7px", borderRadius: 7, background: "#fff3d9", color: "#8a5a12", fontSize: 10.3, fontWeight: 950 },
  recommendEstimateNotice: { margin: "0 0 8px", padding: "7px 9px", borderRadius: 8, border: "1px solid #eecd8a", background: "#fff8e6", color: "#7a5718", fontSize: 11, lineHeight: 1.5, wordBreak: "keep-all", overflowWrap: "anywhere" },
  compareAddButton: { minHeight: 38, padding: "0 10px", border: "1px solid #c9d9d1", borderRadius: 10, background: "#f5faf7", color: "#3f6c57", fontSize: 12, fontWeight: 900, cursor: "pointer", whiteSpace: "nowrap" },
  compareAddButtonActive: { borderColor: "#6d927f", background: "#e7f3ec", color: "#285c43" },
  admissionHeadBadges: { display: "flex", alignItems: "center", justifyContent: "flex-end", gap: 5, flexWrap: "wrap" },
  planAddButton: { minHeight: 32, border: "1px solid #cbd8e8", borderRadius: 8, background: "#fff", color: "#3d5879", fontSize: 11.3, fontWeight: 900, cursor: "pointer" },
  planAddButtonActive: { borderColor: "#7d6aa5", background: "#f1edf8", color: "#5a4783" },
  recommendEmpty: { display: "grid", gap: 3, padding: 10, border: "1px dashed #d5dfda", borderRadius: 9, background: "#fbfdfc", color: "#75837c", fontSize: 10.5, lineHeight: 1.45 },
  recommendPanel: { display: "grid", gap: 9, padding: 11, border: "1px solid #cfe0d8", borderRadius: 10, background: "linear-gradient(135deg,#f4fbf7,#fff)" },
  recommendPanelHead: { display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 8 },
  recommendProgress: { flex: "0 0 auto", minWidth: 70, display: "grid", justifyItems: "center", gap: 2, padding: "7px 8px", borderRadius: 9, background: "#e5f4eb", color: "#2f694b" },
  recommendCourseGroup: { display: "grid", gap: 5, fontSize: 10.5, color: "#51665b" },
  recommendCourseChip: { display: "inline-flex", alignItems: "center", gap: 4, margin: "2px 4px 2px 0", padding: "4px 6px", border: "1px solid", borderRadius: 999, fontSize: 10.2, fontWeight: 850 },
  recommendCourseMatched: { color: "#2d6b49", background: "#eaf7ef", borderColor: "#bddfc9" },
  recommendCourseEnrolled: { color: "#315f9a", background: "#eaf2ff", borderColor: "#bfd2ec" },
  recommendCourseMissing: { color: "#7a6650", background: "#fff8ed", borderColor: "#e8d6b9" },
  recommendNotes: { display: "grid", gap: 3, padding: "7px 8px", borderRadius: 8, background: "#f7faf8", color: "#617268", fontSize: 10.2, lineHeight: 1.45 },
  recommendDisclaimer: { margin: 0, paddingTop: 6, borderTop: "1px dashed #d9e5de", color: "#718078", fontSize: 9.9, lineHeight: 1.45 },
  recommendSourceLink: { color: "#315f88", fontSize: 10.2, fontWeight: 900, textDecoration: "none" },
  consultLinkBar: { display: "grid", gridTemplateColumns: "minmax(0,1.45fr) minmax(270px,.8fr) auto", gap: 12, alignItems: "center", padding: "13px 15px", border: "1px solid #d4dfeb", borderRadius: 14, background: "linear-gradient(135deg,#f8fbff,#f7faf8)", boxShadow: "0 4px 14px rgba(42,63,88,.035)" },
  consultLinkCopy: { minWidth: 0, display: "grid", gap: 3 },
  consultLinkEyebrow: { width: "fit-content", display: "inline-flex", padding: "3px 7px", borderRadius: 999, background: "#e7f1fb", color: "#315f91", fontSize: 10.5, fontWeight: 950 },
  consultLinkStats: { display: "grid", gridTemplateColumns: "repeat(3,minmax(0,1fr))", gap: 6 },
  consultLinkActions: { display: "flex", alignItems: "center", justifyContent: "flex-end", gap: 7, flexWrap: "wrap" },
  consultStrategyButton: { minHeight: 36, padding: "0 11px", border: "1px solid #315f91", borderRadius: 9, background: "#315f91", color: "#fff", fontSize: 11.8, fontWeight: 950, cursor: "pointer", whiteSpace: "nowrap" },
  consultReturnButton: { minHeight: 36, padding: "0 11px", border: "1px solid #c7d5e3", borderRadius: 9, background: "#fff", color: "#435e79", fontSize: 11.8, fontWeight: 950, cursor: "pointer", whiteSpace: "nowrap" },
  workspaceHero: { display: "grid", gridTemplateColumns: "minmax(0,1fr) auto", gap: 16, alignItems: "center", padding: "18px 19px", border: "1px solid #d3ddea", borderRadius: 16, background: "linear-gradient(135deg,#f8fafc,#f4f8fb)" },
  workspaceEyebrow: { fontSize: 11, fontWeight: 950, color: "#315f91" },
  workspaceFlow: { display: "grid", gridTemplateColumns: "minmax(0,1fr) auto auto", gap: 12, alignItems: "center", padding: "11px 13px", border: "1px solid #dce5ed", borderRadius: 12, background: "#fbfcfd" },
  workspaceFlowCopy: { minWidth: 0, display: "grid", gap: 2, color: "#647287" },
  workspaceFlowStats: { display: "grid", gridTemplateColumns: "repeat(3,minmax(72px,1fr))", gap: 5 },
  workspaceConsultButton: { minHeight: 34, display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 5, padding: "0 10px", border: "1px solid var(--kd-brand-border)", borderRadius: 9, background: "#fff", color: "var(--kd-brand)", fontSize: 11.3, fontWeight: 950, cursor: "pointer", whiteSpace: "nowrap" },
  workspaceStudent: { minWidth: 250, display: "grid", gap: 3, padding: "11px 13px", border: "1px solid #d6deea", borderRadius: 12, background: "#fff", color: "#617086" },
  workspaceMessage: { display: "flex", alignItems: "center", gap: 7, padding: "9px 11px", border: "1px solid #d8dfeb", borderRadius: 10, background: "#f7f9fc", color: "#53627a", fontSize: 11.5, fontWeight: 800 },
  workspaceSection: { display: "grid", gap: 12, padding: 16, border: "1px solid #d8e0ea", borderRadius: 15, background: "#fff" },
  workspaceSectionHead: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 },
  workspaceCount: { minWidth: 48, minHeight: 32, display: "inline-flex", alignItems: "center", justifyContent: "center", borderRadius: 999, background: "#edf1f7", color: "#50617a", fontSize: 12, fontWeight: 950 },
  planPrintButton: { display: "inline-flex", alignItems: "center", gap: 6, border: "1px solid var(--kd-brand-border)", borderRadius: 10, padding: "8px 12px", background: "#fff", color: "var(--kd-brand)", fontSize: 12, fontWeight: 850, cursor: "pointer", whiteSpace: "nowrap" },
  workspaceSummaryGrid: { display: "grid", gridTemplateColumns: "repeat(4,minmax(0,1fr))", gap: 8 },
  summaryChipRow: { display: "flex", flexWrap: "wrap", gap: 4, marginTop: 3 },
  summaryChip: { display: "inline-flex", alignItems: "center", padding: "3px 7px", borderRadius: 999, border: "1px solid", fontSize: 11.8, fontWeight: 850, whiteSpace: "nowrap" },
  summaryChipEmpty: { fontSize: 11.5, color: "#9aa3b1", fontWeight: 700 },
  planGrid: { display: "grid", gridTemplateColumns: "repeat(3,minmax(0,1fr))", gap: 9 },
  planEmpty: { minHeight: 150, display: "grid", placeItems: "center", alignContent: "center", gap: 5, padding: 12, border: "1px dashed #d6dde8", borderRadius: 12, background: "#fafbfc", color: "#9aa3b1", textAlign: "center" },
  planCard: { position: "relative", minWidth: 0, minHeight: 150, display: "grid", alignContent: "start", gap: 9, padding: "13px", border: "1px solid #d6dfeb", borderRadius: 12, background: "#fbfcfe" },
  planNumber: { position: "absolute", top: 9, right: 9, width: 25, height: 25, display: "inline-flex", alignItems: "center", justifyContent: "center", borderRadius: 999, background: "#5e5188", color: "#fff", fontSize: 11, fontWeight: 950 },
  planIdentity: { minWidth: 0, display: "grid", gap: 3, paddingRight: 32 },
  planBadges: { display: "flex", alignItems: "center", gap: 5, flexWrap: "wrap" },
  planSupportBadge: { display: "inline-flex", alignItems: "center", padding: "4px 7px", borderRadius: 999, border: "1px solid", fontSize: 10.5, fontWeight: 950 },
  planMinimumBadge: { display: "inline-flex", alignItems: "center", padding: "4px 7px", borderRadius: 999, border: "1px solid", fontSize: 10.2, fontWeight: 900 },
  workspaceMinimumDanger: { color: "#a92d2d", background: "#fff0f0", borderColor: "#efbcbc" },
  workspaceMinimumSuccess: { color: "#2c7048", background: "#edf8f1", borderColor: "#bedfc9" },
  workspaceMinimumWarning: { color: "#8a641e", background: "#fff8e7", borderColor: "#e6cf9a" },
  workspaceMinimumNeutral: { color: "#667385", background: "#f2f4f7", borderColor: "#d8dde5" },
  planMetrics: { display: "grid", gridTemplateColumns: "repeat(3,minmax(0,1fr))", gap: 5 },
  planEvidence: { display: "grid", gridTemplateColumns: "1fr 1fr", gap: 5 },
  planMissing: { color: "#a45b4b", fontSize: 11, fontWeight: 850 },
  workspaceRemove: { minHeight: 27, padding: "0 8px", border: "1px solid #e2c1bd", borderRadius: 7, background: "#fff8f7", color: "#a74b40", fontSize: 10.5, fontWeight: 900, cursor: "pointer" },
  workspaceFooter: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, paddingTop: 3, color: "#728095", fontSize: 11.5, flexWrap: "wrap" },
  workspaceSecondary: { minHeight: 34, padding: "0 11px", border: "1px solid #ccd7e5", borderRadius: 9, background: "#fff", color: "#50617a", fontSize: 11.5, fontWeight: 900, cursor: "pointer" },
  workspacePrimary: { minHeight: 34, padding: "0 11px", border: "1px solid #5f4f88", borderRadius: 9, background: "#66558e", color: "#fff", fontSize: 11.5, fontWeight: 900, cursor: "pointer" },
  workspaceEmpty: { display: "grid", gap: 4, padding: 24, border: "1px dashed #d5dce6", borderRadius: 11, background: "#fafbfc", color: "#7e8898", textAlign: "center" },
  compareCardGrid: { display: "grid", gridTemplateColumns: "repeat(2,minmax(0,1fr))", gap: 9 },
  compareCard: { minWidth: 0, display: "grid", gap: 9, padding: 12, border: "1px solid #d8e1eb", borderRadius: 12, background: "linear-gradient(135deg,#fff,#f9fbfd)" },
  compareCardHead: { minWidth: 0, display: "grid", gridTemplateColumns: "auto minmax(0,1fr) auto", gap: 8, alignItems: "start" },
  compareIndex: { display: "inline-flex", alignItems: "center", justifyContent: "center", minHeight: 24, padding: "0 7px", borderRadius: 999, background: "#e7eef7", color: "#3d5b7c", fontSize: 10, fontWeight: 950, whiteSpace: "nowrap" },
  compareStatusRow: { display: "flex", alignItems: "center", gap: 5, flexWrap: "wrap" },
  compareSupportChip: { display: "inline-flex", alignItems: "center", minHeight: 23, padding: "0 7px", borderRadius: 999, border: "1px solid", fontSize: 10.2, fontWeight: 950 },
  compareNeutralChip: { display: "inline-flex", alignItems: "center", minHeight: 23, padding: "0 7px", borderRadius: 999, border: "1px solid #d9dfe7", background: "#f4f6f8", color: "#6c7786", fontSize: 10.2, fontWeight: 900 },
  compareMinimumDanger: { display: "inline-flex", alignItems: "center", minHeight: 23, padding: "0 7px", borderRadius: 999, border: "1px solid #efc3c3", background: "#fff1f1", color: "#b84444", fontSize: 10.2, fontWeight: 950 },
  compareMinimumSuccess: { display: "inline-flex", alignItems: "center", minHeight: 23, padding: "0 7px", borderRadius: 999, border: "1px solid #c3dfcd", background: "#eef8f1", color: "#2c7048", fontSize: 10.2, fontWeight: 950 },
  compareMetricGrid: { display: "grid", gridTemplateColumns: "repeat(2,minmax(0,1fr))", gap: 6 },
  compareMissing: { padding: 12, borderRadius: 9, background: "#faf6f5", color: "#9b5d54", fontSize: 11.5, fontWeight: 850, textAlign: "center" },
};

/* 새 UI(다크·라이트): 눌러지는 요소는 항상 테두리가 보이게 하고, 선택된 상태는 강조색 테두리 + 옅은 강조 채움으로
   통일합니다. 상단 배너는 주황 그라데이션 대신 차분한 카드로 바꿔, 화면 안의 강조색이 실제 버튼에만 쓰이게 합니다. */
const CONTROL = { border: "1px solid #c3c9d3", background: "#ffffff", color: "#2a3140" };
const CONTROL_ON = { border: "1px solid var(--kdn-accent)", background: "var(--kdn-accent-soft)", color: "var(--kdn-accent-text)", boxShadow: "inset 0 0 0 1px var(--kdn-accent)", transform: "none" };
if (isNewUi()) Object.assign(ui, {
  hero: { padding: "6px 2px 2px", display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "flex-end", gap: 18, color: "#1f2430", background: "transparent", border: 0 },
  heroEyebrow: { display: "flex", alignItems: "center", gap: 6, fontSize: 13, fontWeight: 800, color: "#5d6574" },
  heroTitle: { margin: "4px 0 4px", fontSize: 26, lineHeight: 1.2, letterSpacing: "-.03em", wordBreak: "keep-all", color: "#141821" },
  heroText: { margin: 0, fontSize: 14.5, lineHeight: 1.55, color: "#3a4150", wordBreak: "keep-all" },
  heroStats: { minWidth: 150, display: "grid", gap: 3, textAlign: "right", whiteSpace: "nowrap", color: "#2a3140", fontSize: 14 },
  betaNotice: { display: "flex", gap: 9, alignItems: "flex-start", padding: "9px 14px", border: "1px solid #ecd9a6", borderRadius: 12, background: "#fff8e6", color: "#6e5320", fontSize: 13.5, lineHeight: 1.5 },
  viewToolbar: { ...ui.viewToolbar, gridTemplateColumns: "minmax(0,1fr) auto", border: "1px solid #dfe2e8", boxShadow: "0 6px 18px rgba(31,36,48,.06)" },
  viewTab: { ...ui.viewTab, minHeight: 58, borderColor: "#c3c9d3", background: "#ffffff", color: "#2a3140" },
  viewTabActive: { borderColor: "var(--kdn-accent)", background: "var(--kdn-accent-soft)", color: "var(--kdn-accent-text)", boxShadow: "inset 0 0 0 1px var(--kdn-accent)" },
  cutoffStatusChip: { minWidth: 120, display: "grid", placeItems: "center", alignContent: "center", gap: 1, padding: "6px 12px", border: "1px solid #dfe2e8", borderRadius: 12, background: "#f4f5f8", color: "#1f2430", textAlign: "center" },
  printButton: { minWidth: 160, display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 7, padding: "0 14px", ...CONTROL, borderRadius: 12, fontSize: 14, fontWeight: 800, cursor: "pointer" },
  segmented: { display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 },
  segmentBtn: { minHeight: 42, padding: "0 14px", ...CONTROL, borderRadius: 10, fontSize: 14, fontWeight: 800, cursor: "pointer" },
  segmentActive: CONTROL_ON,
  cutoffBasisToggle: { display: "inline-grid", gridTemplateColumns: "1fr 1fr", gap: 6 },
  cutoffBasisBtn: { minWidth: 120, minHeight: 50, display: "grid", placeItems: "center", gap: 2, padding: "6px 12px", ...CONTROL, borderRadius: 11, cursor: "pointer" },
  cutoffBasisActive: CONTROL_ON,
  resultCutoffControl: { display: "inline-flex", alignItems: "center", gap: 6, color: "#3a4150", fontSize: 13.5, fontWeight: 800 },
  resultCutoffButton: { minWidth: 66, height: 38, ...CONTROL, borderRadius: 10, fontSize: 13.5, fontWeight: 850, cursor: "pointer" },
  resultCutoffActive: CONTROL_ON,
  globalConversionControls: { display: "none" },
  supportLegendItem: { ...ui.supportLegendItem, minHeight: 36, padding: "0 12px", fontSize: 13 },
  supportFilterBtn: { minHeight: 36, padding: "0 14px", ...CONTROL, borderRadius: 999, fontSize: 13, fontWeight: 850, cursor: "pointer" },
  supportFilterBtnActive: CONTROL_ON,
  favoriteFilterWrap: { display: "flex", alignItems: "center", gap: 9 },
  favoriteFilterBtn: { minHeight: 42, display: "inline-flex", alignItems: "center", gap: 6, padding: "0 14px", ...CONTROL, borderRadius: 11, fontSize: 13.5, fontWeight: 800, cursor: "pointer" },
  directResultButton: { minHeight: 43, padding: "0 16px", ...CONTROL, borderRadius: 11, fontSize: 14, fontWeight: 800, cursor: "pointer" },
  backToSearchButton: { flex: "0 0 auto", minHeight: 42, padding: "0 14px", ...CONTROL, borderRadius: 11, fontSize: 14, fontWeight: 800, cursor: "pointer" },
  studentAutoBar: { marginBottom: 12, display: "flex", flexWrap: "wrap", alignItems: "center", gap: "8px 24px", padding: "12px 16px", border: "1px solid #dfe2e8", borderRadius: 12, background: "#f4f5f8" },
  studentAutoGrade: { display: "flex", alignItems: "baseline", gap: 8, color: "#1f2430" },
  resultContextGuide: { ...ui.resultContextGuide, background: "#ffffff", border: "1px solid #dfe2e8", padding: "14px 18px" },
  resultContextOneLine: { display: "none" },
  resultControlHeading: { display: "none" },
  detailSearchHeading: { display: "none" },
  detailSearchPanel: { display: "grid", gridTemplateColumns: "minmax(0,1.6fr) minmax(220px,.7fr)", gap: 12, alignItems: "end" },
  activeFilterLabel: { color: "#3a4150", fontSize: 13, fontWeight: 850 },
  activeFilterEmpty: { color: "#5d6574", fontSize: 13, fontWeight: 700 },
  resultCount: { display: "flex", alignItems: "baseline", gap: 8, color: "#3a4150", fontSize: 14 },
  favoriteFilterLabel: { fontSize: 13, fontWeight: 800, color: "#3a4150" },
  supportFilterEyebrow: { fontSize: 13, fontWeight: 900, color: "var(--kdn-accent-text)", whiteSpace: "nowrap" },
});

const betaCss = `
@media(max-width:520px){
  .kdn-navi-toolbar .susi-beta-detail-search>label{grid-column:1/-1}
  .nv-results-next{flex-direction:column;align-items:stretch!important;word-break:keep-all}
}
.nv-results-empty{display:grid;justify-items:center;gap:7px;text-align:center;padding:30px 16px;font-size:14px;line-height:1.55;color:var(--kdn-muted,#586780);word-break:keep-all}
.nv-results-empty strong{color:var(--kdn-ink,#142e40);font-size:16px}
.nv-results-empty button{font:inherit;font-weight:700;color:var(--kdn-accent,#185c62);background:transparent;border:0;cursor:pointer;text-decoration:underline;text-underline-offset:4px;min-height:34px}
.susi-beta-tab-panel{font-size:13px}
.susi-beta-filter-grid input{min-width:0;flex:1;border:0;outline:0;background:transparent;font:inherit;font-size:13px;font-weight:650;color:#263244}
.susi-beta-filter-grid select{width:100%;height:42px;border:1px solid #cdd7e6;border-radius:10px;background:#fff;padding:0 10px;font:inherit;font-size:12px;font-weight:800;color:#2f3e53;outline:0}
.susi-beta-filter-grid label>span{padding-left:2px;font-size:11px!important}
.susi-beta-detail-search input,.susi-beta-connection-panel input{min-width:0;flex:1;border:0;outline:0;background:transparent;font:inherit;font-size:13px;font-weight:700;color:#26364d}
.susi-beta-detail-search input::placeholder,.susi-beta-connection-panel input::placeholder{color:#929cab;font-weight:600}
.susi-beta-detail-search label>button,.susi-beta-connection-panel label>button{display:inline-flex;align-items:center;justify-content:center;width:28px;height:28px;border:0;border-radius:8px;background:#eef2f7;color:#65738a;cursor:pointer}
.susi-beta-detail-search label>strong,.susi-beta-connection-panel label>strong{flex:0 0 auto;padding:4px 8px;border-radius:999px;background:#edf2f8;color:#3e5676;font-size:10.5px;font-weight:950;white-space:nowrap}
.susi-beta-detail-search select{width:100%;height:48px;border:1px solid #c8d5e5;border-radius:11px;background:#fff;padding:0 12px;font:inherit;font-size:12.5px;font-weight:800;color:#26364d;outline:none}
.susi-beta-detail-search select:focus,.susi-beta-connection-panel select:focus{border-color:#735f9b;box-shadow:0 0 0 3px rgba(102,81,143,.12)}
.susi-beta-detail-search>div>b{font-size:16px;line-height:1.25}.susi-beta-detail-search>div>span{font-size:11.5px;line-height:1.5;color:#6d798b;word-break:keep-all}
.susi-beta-connection-panel [role="tab"]>span{grid-row:1/3;align-self:start;display:inline-flex;align-items:center;justify-content:center;min-width:48px;min-height:26px;padding:0 8px;border-radius:999px;background:#edf1f6;color:#637086;font-size:10px;font-weight:950}
.susi-beta-connection-panel [role="tab"]>b{font-size:13.5px;line-height:1.3;color:inherit}.susi-beta-connection-panel [role="tab"]>small{font-size:10.5px!important;line-height:1.45;color:#748095}
.susi-beta-connection-panel [role="tab"][aria-selected="true"]>span{background:#315f88;color:#fff}.susi-beta-connection-panel [role="tab"][aria-selected="true"]>small{color:#48657e}
.susi-beta-result-card b,.susi-beta-result-card strong{letter-spacing:-.015em}
.susi-beta-result-card em{font-style:normal;color:#7a8495}
.susi-beta-result-card details summary::-webkit-details-marker{display:none}
.susi-beta-result-card details section{display:grid;gap:4px;padding:7px;border-radius:8px;background:#fff}
.susi-beta-result-card details section>b{font-size:9.5px;color:#55647a}
.susi-beta-result-card details p{margin:0;display:grid;gap:1px;line-height:1.35;color:#6b7688}
.susi-beta-result-card details p strong{font-size:9px;color:#3f4d62}
.susi-beta-result-card details p span{word-break:keep-all}
.susi-beta-converter-grid button small{font-size:9px}
.susi-beta-student-auto span{font-size:9.5px;color:#728097;font-weight:800}
.susi-beta-student-auto b{font-size:13px;line-height:1.25;color:#2b3f60}
.susi-beta-student-auto small{font-size:9px;color:#6a7c96;font-weight:800}
.susi-beta-student-auto p{margin:0;font-size:10.5px;line-height:1.5;color:#6d7889}
.susi-beta-compare-grid article header>div{display:grid;gap:3px;min-width:0}
.susi-beta-compare-grid article header>div>b{font-size:15px;line-height:1.25;color:#28354a}
.susi-beta-compare-grid article header>div>span{font-size:10.5px;line-height:1.45;color:#738094}
.susi-beta-compare-grid article dl span,.susi-beta-compare-grid article dl dt{font-size:10px;color:#718095;font-weight:750}
.susi-beta-compare-grid article dl b,.susi-beta-compare-grid article dl dd{margin:0;font-size:19px;line-height:1.1;color:#243d64;font-weight:900}
.susi-beta-compare-grid article footer b{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:#455166}
.susi-beta-compare-grid article footer span{line-height:1.45}
.susi-beta-upload-panel button:disabled{opacity:.48;cursor:not-allowed}
.susi-beta-support-filter em{font-style:normal;color:#6a4d99;font-weight:950}
.susi-beta-support-filter small{font-size:9.5px;line-height:1.45;color:#7b8595}
.susi-beta-support-filter button[aria-pressed="true"] small{color:rgba(255,255,255,.84)}
.susi-beta-support-filter button[aria-pressed="false"] small{color:#8b94a3}
.susi-beta-support-filter button b{font-size:11px;line-height:1.1}
.susi-beta-connection-panel button{font:inherit}
.susi-beta-connection-panel button:hover{border-color:#b9c5d7;box-shadow:0 5px 13px rgba(52,62,78,.08)}
.susi-beta-connection-panel button[aria-pressed="true"]{box-shadow:0 3px 9px rgba(86,69,126,.18)}
.susi-beta-connection-panel button small,.susi-beta-connection-panel label span{font-size:9px}
.susi-beta-connection-panel button>div:first-child>span{padding:2px 6px;border-radius:999px;background:#edf1f6;color:#627084;font-size:8.5px;font-weight:850}
.susi-beta-connection-panel button>div:nth-child(3)>span{padding:2px 6px;border-radius:999px;background:#f1f3f7}
.susi-beta-connection-panel button>div:nth-child(4)>span{display:grid;gap:1px;padding:5px 4px;border-radius:7px;background:#f7f8fa;text-align:center}
.susi-beta-connection-panel button>div:nth-child(4) small{font-size:7.8px;color:#8791a0}
.susi-beta-connection-panel button>div:nth-child(4) b{font-size:10px;color:#39495f}
.susi-beta-connection-panel button>div:last-child span{display:inline-flex;padding:3px 6px;border:1px solid #d9e0e9;border-radius:999px;font-weight:850}
.susi-beta-connection-panel button>div:last-child em{font-style:normal;color:#6b5a92;font-weight:850;white-space:nowrap}
.susi-beta-result-card button span small{font-size:8px}
.susi-beta-result-card button span strong{font-size:15px;line-height:1}
.susi-beta-result-card button small{font-size:8.5px;color:inherit}
nav[aria-label="검색 결과 페이지 이동"] button:disabled{opacity:.38;cursor:not-allowed;box-shadow:none}
.susi-beta-view-toolbar [role="tab"]>span{grid-row:1/3;width:27px;height:27px;display:inline-flex;align-items:center;justify-content:center;border-radius:9px;background:#e9edf4;color:#657286;font-size:11px;font-weight:950}
.susi-beta-view-toolbar [role="tab"]>b{min-width:0;font-size:12.5px;line-height:1.25;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.susi-beta-view-toolbar [role="tab"]>small{min-width:0;font-size:10px;line-height:1.25;color:#7e899a;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.susi-beta-view-toolbar [role="tab"][aria-selected="true"]>span{background:#66558e;color:#fff}
.susi-beta-tab-panel strong{letter-spacing:-.01em}
.susi-beta-connection-panel button{font:inherit}
.susi-beta-connection-panel button:hover:not(:disabled){border-color:#aebcd0;box-shadow:0 4px 11px rgba(52,62,78,.08)}
.susi-beta-connection-panel button[aria-pressed="true"]{box-shadow:0 3px 9px rgba(86,69,126,.18)}
.susi-beta-connection-panel small{font-size:10.2px;line-height:1.4}
.susi-beta-connection-panel label>span{font-size:11px}
.susi-beta-connection-panel article>div:first-child>div{min-width:0;display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.susi-beta-connection-panel article>div:first-child>div>b{font-size:14px;color:#1f3b63;overflow-wrap:anywhere}
.susi-beta-connection-panel article>div:first-child>div>span{padding:3px 7px;border-radius:999px;background:#edf1f6;color:#5b6c83;font-size:9.6px;font-weight:900}
.susi-beta-connection-panel article>div:nth-child(3)>span:not([style]){padding:3px 6px;border-radius:999px;background:#f1f3f7}
.susi-beta-connection-panel article>div:nth-child(4)>span,.susi-beta-connection-panel>div:nth-child(3)>span{min-width:0;display:grid;gap:2px;padding:6px;border:1px solid #e5e9ef;border-radius:8px;background:#f8f9fb;text-align:center}
.susi-beta-connection-panel article>div:nth-child(4) small,.susi-beta-connection-panel>div:nth-child(3) small{font-size:9.5px;color:#748195}
.susi-beta-connection-panel article>div:nth-child(4) b,.susi-beta-connection-panel>div:nth-child(3) b{font-size:12px;color:#2b405d;overflow-wrap:anywhere}
.susi-beta-connection-panel article>div:last-child>span{display:inline-flex;padding:3px 7px;border:1px solid #d9e0e9;border-radius:999px;font-weight:900;white-space:nowrap}
.susi-beta-connection-panel article>div:last-child>button{border:0;background:transparent;color:#285d87;font-size:10.5px;font-weight:950;cursor:pointer;white-space:nowrap;padding:4px}
.susi-beta-result-card [style*="repeat(3, 74px)"] span{display:grid;gap:2px;padding:6px 7px;border:1px solid #e1e6ee;border-radius:8px;background:#fff;text-align:center}
.susi-beta-result-card [style*="repeat(3, 74px)"] small{font-size:8px;color:#7c8798}
.susi-beta-result-card [style*="repeat(3, 74px)"] b{font-size:10.5px;color:#34475f}
.susi-beta-result-card button span small{font-size:8px}
.susi-beta-result-card button span strong{font-size:15px;line-height:1}
.susi-beta-result-card button small{font-size:8.5px;color:inherit}
.susi-beta-result-card p,.susi-beta-result-card span,.susi-beta-result-card b,.susi-beta-result-card strong{overflow-wrap:anywhere}
.susi-beta-school-trend>div{min-width:0}
.susi-beta-school-trend-heading>div{display:grid;gap:2px}.susi-beta-school-trend-heading>div>small{color:#62806e;font-weight:950}.susi-beta-school-trend-heading>div>b{font-size:12.5px;color:#294c3b}.susi-beta-school-trend-heading>span{font-size:10px;color:#6d8176}
.susi-beta-school-trend-metrics>span,.susi-beta-connection-trend>span,.susi-beta-connection-metrics>span{min-width:0;display:grid;gap:2px;padding:6px 7px;border:1px solid #dfe7e2;border-radius:8px;background:rgba(255,255,255,.82);text-align:center}.susi-beta-school-trend-metrics small,.susi-beta-connection-trend small,.susi-beta-connection-metrics small{font-size:9.5px;color:#718078}.susi-beta-school-trend-metrics b,.susi-beta-connection-trend b,.susi-beta-connection-metrics b{font-size:12px;color:#2b5542;overflow-wrap:anywhere}
.susi-beta-school-trend-types>span{min-width:105px;display:grid;gap:2px;padding:6px 8px;border:1px solid #dce8e0;border-radius:8px;background:#fff}.susi-beta-school-trend-types>span>b{font-size:10.5px;color:#315844}.susi-beta-school-trend-types>span>small{font-size:9.4px;color:#71857a}.susi-beta-school-trend-types>em{font-style:normal;font-size:8.8px;color:#8b9890}
.susi-beta-school-trend small{font-size:10px;line-height:1.4}
.susi-beta-school-trend b,.susi-beta-school-trend strong{overflow-wrap:anywhere}
.susi-beta-connection-panel article{transition:border-color .16s ease,box-shadow .16s ease,transform .16s ease}
.susi-beta-connection-panel article:hover{transform:translateY(-1px)}
.susi-beta-connection-panel article button{font:inherit}
/* Patch 40 source separation and spacing overrides */
.susi-beta-tab-panel [style*="display: grid"]>b+span{margin-top:0}
.susi-beta-result-card h3,.susi-beta-result-card b{font-family:KDRound,Pretendard,"Noto Sans KR","Apple SD Gothic Neo","Malgun Gothic",sans-serif}
.susi-beta-school-trend-heading>div>small{font-size:9.5px!important;line-height:1.25}
.susi-beta-school-trend-heading>div>b{font-size:12px!important;line-height:1.4}.susi-beta-school-trend-heading>span{font-size:10px!important;line-height:1.5;word-break:keep-all}
.susi-beta-school-trend-types>span{min-width:0!important;display:grid!important;gap:6px!important;padding:8px 9px!important}
.susi-beta-school-trend-types>span>b{font-size:10.5px!important;line-height:1.35;color:#315844}
.susi-beta-school-trend-types>span>span{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:4px}
.susi-beta-school-trend-types>span>span>small{min-width:0;display:grid;gap:2px;padding:4px;border-radius:6px;background:#fff5f6;text-align:center}
.susi-beta-school-trend-types>span>span>small>em{font-style:normal;font-size:8px;line-height:1.2;color:#7b8a82}
.susi-beta-school-trend-types>span>span>small>strong{font-size:9.5px;line-height:1.2;color:#315844}
.susi-beta-school-trend>div:last-child button:hover,.susi-beta-result-card button[style*="#8a4050"]:hover{border-color:#d49da8!important;background:#fff5f6!important;box-shadow:0 4px 10px rgba(138,64,80,.10)!important}
.susi-beta-connection-panel>div:nth-of-type(4)>span{display:grid!important;align-content:center!important;justify-items:center!important;gap:5px!important}
.susi-beta-connection-panel>div:nth-of-type(4)>span small,.susi-beta-connection-panel>div:nth-of-type(4)>span b{display:block!important;margin:0!important}
.susi-beta-connection-panel article small b{font-weight:950;color:#59677a}
.susi-beta-connection-panel article>div:nth-child(5) button{font-size:10.5px}
.susi-beta-detail-search input{letter-spacing:-.01em}
/* Patch 41 NAVI/광덕고 비교, 판정컷, 뒤로가기 가독성 */
.susi-beta-view-actions>span small{font-size:9.5px;line-height:1.2;font-weight:850;color:#81749a;white-space:nowrap}
.susi-beta-view-actions>span b{font-size:15px;line-height:1.15;font-weight:950;color:#5b4388;white-space:nowrap}
.susi-beta-connection-notice>svg{flex:0 0 auto}
.susi-beta-connection-notice>span{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.susi-beta-connection-compare section>div:first-child>b{font-size:11.5px;line-height:1.35;color:inherit;word-break:keep-all}
.susi-beta-connection-navi-metrics>span,.susi-beta-connection-school-metrics>span{min-width:0;display:grid;align-content:center;justify-items:center;gap:2px;padding:7px 5px;border:1px solid rgba(94,81,136,.14);border-radius:8px;background:rgba(255,255,255,.86);text-align:center}
.susi-beta-connection-school-metrics>span{border-color:rgba(138,64,80,.16)}
.susi-beta-connection-navi-metrics small,.susi-beta-connection-school-metrics small{font-size:9.5px!important;line-height:1.25;color:#7b8494}
.susi-beta-connection-navi-metrics b,.susi-beta-connection-school-metrics b{font-size:12.5px!important;line-height:1.2;font-weight:950;color:#3d4c63}
.susi-beta-connection-navi-metrics>span:first-child b{color:#8a5d17;font-size:14px!important}
.susi-beta-connection-compare section>small>b{font-size:9.5px!important;color:#49637d}.susi-beta-connection-compare section>small>span{font-size:9.8px;line-height:1.4}.susi-beta-connection-compare section>small>em{font-size:8.8px;line-height:1.4;font-style:normal;color:#847b90}
.susi-beta-school-trend-heading>span strong{font-size:10.5px;line-height:1.35;color:#456855}.susi-beta-school-trend-heading>span em{font-size:9.5px;line-height:1.35;font-style:normal;color:#788a80}
.susi-beta-result-card [style*="대학 공개 2026"]{font-family:KDRound,Pretendard,"Noto Sans KR","Apple SD Gothic Neo","Malgun Gothic",sans-serif}
.susi-beta-result-card [style*="justify-content: space-between"]>span+ b{white-space:nowrap}
@media(max-width:1050px){
  .susi-beta-view-toolbar{grid-template-columns:minmax(0,1fr) auto!important}
  .susi-beta-view-toolbar>div{grid-column:1!important}
  .susi-beta-view-toolbar>.susi-beta-view-actions{grid-column:2!important}
  .susi-beta-school-trend{grid-template-columns:1fr 1fr!important}
  .susi-beta-school-trend-types,.susi-beta-school-trend>div:last-child{grid-column:1/-1!important}
  .susi-beta-school-trend>div:last-child{justify-items:start!important}
}
/* Patch 42: 광덕고 별도 사례를 정시 영역과 명확히 구분 */
.susi-beta-school-trend.is-expanded{margin-top:14px!important;border-top:1px solid #ddb3bc!important}
.susi-beta-school-trend-heading>div>small{color:#8a4050!important}
.susi-beta-school-trend-heading>div>b{color:#713f49!important}
.susi-beta-school-trend-heading>span strong{color:#7a4853!important}.susi-beta-school-trend-heading>span em{color:#92767c!important}
.susi-beta-school-trend-metrics>span,.susi-beta-school-trend-types>span{border-color:#e6cbd0!important;background:rgba(255,255,255,.92)!important}
.susi-beta-school-trend-metrics small,.susi-beta-school-trend-types>span>span>small>em{color:#927b81!important}
.susi-beta-school-trend-metrics b,.susi-beta-school-trend-types>span>b,.susi-beta-school-trend-types>span>span>small>strong{color:#713f49!important}
.susi-beta-connection-school-metrics>span{border-color:#e6cbd0!important;background:rgba(255,255,255,.92)!important}
.susi-beta-connection-school-metrics b{color:#713f49!important}
.susi-beta-print-sheet,.susi-beta-plan-print-sheet{display:none}
/* Patch 39 readability overrides */
.susi-beta-view-toolbar [role="tab"]>b{font-size:14px}.susi-beta-view-toolbar [role="tab"]>small{font-size:11.5px}
.susi-beta-detail-search input,.susi-beta-connection-panel input{font-size:14.5px;font-weight:800}
.susi-beta-detail-search label>strong,.susi-beta-connection-panel label>strong{font-size:11.5px}
.susi-beta-detail-search select{font-size:14px}
.susi-beta-detail-search>div>b{font-size:18px}.susi-beta-detail-search>div>span{font-size:12.5px}
.susi-beta-connection-panel [role="tab"]>span{font-size:11px}.susi-beta-connection-panel [role="tab"]>b{font-size:15px}.susi-beta-connection-panel [role="tab"]>small{font-size:12px!important}
.susi-beta-connection-panel small{font-size:11.5px;line-height:1.45}.susi-beta-connection-panel label>span{font-size:12.5px}
.susi-beta-connection-panel article>div:first-child>div>b{font-size:16px}.susi-beta-connection-panel article>div:first-child>div>span{font-size:10.8px}
.susi-beta-connection-panel article>div:nth-child(4) small,.susi-beta-connection-panel>div:nth-child(3) small{font-size:10.5px}
.susi-beta-connection-panel article>div:nth-child(4) b,.susi-beta-connection-panel>div:nth-child(3) b{font-size:13.5px}
.susi-beta-connection-panel article>div:last-child>button{font-size:12px}
.susi-beta-school-trend-metrics small,.susi-beta-connection-trend small,.susi-beta-connection-metrics small{font-size:10.5px}.susi-beta-school-trend-metrics b,.susi-beta-connection-trend b,.susi-beta-connection-metrics b{font-size:13.5px}
.susi-beta-result-card button{font-size:12.5px}.susi-beta-result-card small{line-height:1.45}
@media(max-width:1100px){
  .susi-beta-detail-search{grid-template-columns:1fr 1fr!important}.susi-beta-detail-search>div:first-child{grid-column:1/-1}
  .susi-beta-connection-panel>div:nth-of-type(3){grid-template-columns:1fr 1fr!important}.susi-beta-connection-panel>div:nth-of-type(3)>div:first-child{grid-column:1/-1}
}
@media(max-width:1080px){
  .susi-beta-result-context{grid-template-columns:1fr!important}
  .susi-beta-result-context>div:last-child{justify-content:flex-start!important}
}
@media(max-width:760px){
  .susi-beta-result-headline{display:grid!important;grid-template-columns:1fr!important}
  .susi-beta-current-grade{grid-template-columns:auto auto!important;min-width:0!important}
  .susi-beta-current-grade>small{grid-column:1/-1;white-space:normal!important}
  .susi-beta-result-description{white-space:normal!important}
}
@media(max-width:900px){
  .susi-beta-view-toolbar [role="tab"]{min-width:0!important}
  .susi-beta-view-toolbar>div:first-child{grid-template-columns:repeat(2,minmax(0,1fr))!important}
  .susi-beta-connection-panel [style*="connectionSummaryGuide"]{grid-template-columns:1fr!important}
  .susi-beta-connection-criteria{grid-template-columns:repeat(2,minmax(0,1fr))!important}
  .susi-beta-connection-criteria>div:first-child{grid-column:1/-1!important}
  .susi-beta-view-toolbar{position:static!important;display:grid!important;grid-template-columns:1fr!important}
  .susi-beta-view-toolbar>div{grid-column:1!important}.susi-beta-view-toolbar>.susi-beta-view-actions{grid-template-columns:1fr 1fr!important}.susi-beta-view-toolbar>.susi-beta-view-actions button{min-height:38px}
  .susi-beta-filter-grid{grid-template-columns:repeat(2,minmax(0,1fr))!important}
  .susi-beta-detail-search{grid-template-columns:1fr!important}.susi-beta-detail-search>div:first-child{grid-column:auto}
  .susi-beta-support-filter{grid-template-columns:1fr!important}
  .susi-beta-support-filter>div:last-child{justify-items:start!important}
  .susi-beta-query{grid-column:1/-1}
  .susi-beta-result-card{grid-template-columns:1fr!important}
  .susi-beta-result-card>div:first-child{grid-template-columns:minmax(0,1fr) auto!important}
  .susi-beta-result-card>div:first-child>div:nth-child(2){display:none!important}
  .susi-beta-result-card>div:nth-child(2){grid-template-columns:1fr!important}
  .susi-beta-admission-columns{grid-template-columns:repeat(2,minmax(0,1fr))!important}
  .susi-beta-converter-grid{grid-template-columns:repeat(2,minmax(0,1fr))!important}
  .susi-beta-connection-panel>div:nth-of-type(2){grid-template-columns:repeat(2,minmax(0,1fr))!important}
  .susi-beta-connection-panel>div:last-child{grid-template-columns:repeat(2,minmax(0,1fr))!important}
  .susi-beta-connection-compare{grid-template-columns:1fr!important}
  .susi-beta-connection-notice{white-space:normal!important;align-items:flex-start!important}.susi-beta-connection-notice>span{white-space:normal!important;overflow:visible!important}.susi-beta-connection-notice>em{margin-left:0!important}
  .susi-beta-upload-panel{grid-template-columns:auto 1fr!important}
  .susi-beta-compare-grid{grid-template-columns:1fr!important}
  .susi-beta-student-auto{grid-template-columns:1fr 140px!important}
  .susi-beta-student-auto p{grid-column:1/-1}
}
@media(max-width:800px){
  .susi-beta-school-trend>div:last-child{justify-items:start!important}
}
@media(max-width:720px){
  .susi-beta-connection-criteria{grid-template-columns:1fr!important}
  .susi-beta-connection-criteria>div:first-child{grid-column:auto!important}
  .susi-beta-view-toolbar [role="tab"]{grid-template-columns:22px minmax(0,1fr)!important;padding:6px!important}
  .susi-beta-view-toolbar [role="tab"]>small{display:none}
  .susi-beta-tab-panel>div:first-child{grid-template-columns:1fr!important}
  .susi-beta-filter-grid{grid-template-columns:1fr!important}
  .susi-beta-query{grid-column:auto}
  .susi-beta-admission-columns,.susi-beta-converter-grid{grid-template-columns:1fr!important}
  .susi-beta-result-card>div:first-child{grid-template-columns:1fr!important}
  .susi-beta-result-card>div:first-child>div:last-child{justify-content:flex-end!important}
  .susi-beta-connection-panel>div:nth-of-type(2),.susi-beta-connection-panel>div:nth-of-type(3),.susi-beta-connection-panel>div:last-child{grid-template-columns:1fr!important}
  .susi-beta-upload-panel{grid-template-columns:1fr!important}
  .susi-beta-student-auto{grid-template-columns:1fr!important}
  .susi-beta-student-auto p{grid-column:auto}
  .susi-beta-school-trend{grid-template-columns:1fr!important}
  .susi-beta-school-trend>div:last-child{grid-column:auto!important}
  .susi-beta-view-toolbar>.susi-beta-view-actions{grid-template-columns:1fr!important}
  .susi-beta-connection-navi-metrics,.susi-beta-connection-school-metrics{grid-template-columns:1fr 1fr!important}
 }
@media print{
  @page{size:A4 landscape;margin:7mm}
  html,body{background:#fff!important}
  body *{visibility:hidden!important}
  /* Patch (print-overlap fix): 대학 상세 인쇄와 지원 구성 인쇄, 두 인쇄용 표가 항상 DOM에 함께 있어서
     예전에는 어느 버튼을 눌러도 둘 다 강제로 보이며 서로 겹쳐 찍혔습니다. 이제는 버튼을 누를 때
     body에 표시용 클래스를 붙이고, 그 클래스가 있을 때만 해당 표를 보이게 해서 하나만 인쇄됩니다. */
  body.kd-print-target-result .susi-beta-print-sheet,body.kd-print-target-result .susi-beta-print-sheet *,
  body.kd-print-target-plan .susi-beta-plan-print-sheet,body.kd-print-target-plan .susi-beta-plan-print-sheet *{visibility:visible!important}
  body.kd-print-target-result .susi-beta-print-sheet,body.kd-print-target-plan .susi-beta-plan-print-sheet{display:block!important;position:absolute!important;left:0!important;top:0!important;width:100%!important;color:#111!important;font-family:"Noto Sans KR",Arial,sans-serif!important}
  .susi-beta-print-sheet header,.susi-beta-plan-print-sheet header{display:flex;align-items:flex-end;justify-content:space-between;gap:10px;padding-bottom:5px;border-bottom:2px solid #27364c}
  .susi-beta-print-sheet h1,.susi-beta-plan-print-sheet h1{margin:0;font-size:15pt;line-height:1.1}
  .susi-beta-print-sheet header p,.susi-beta-plan-print-sheet header p{margin:2px 0 0;font-size:7.5pt;color:#596579}
  .susi-beta-print-sheet header>div:last-child,.susi-beta-plan-print-sheet header>div:last-child{display:grid;gap:1px;text-align:right;font-size:7.5pt}
  .susi-beta-print-sheet .print-criteria{display:flex;gap:4px;flex-wrap:wrap;padding:5px 0}
  .susi-beta-print-sheet .print-criteria span{padding:3px 5px;border:1px solid #cbd3df;border-radius:4px;font-size:6.8pt;line-height:1.2}
  .susi-beta-print-sheet table,.susi-beta-plan-print-sheet table{width:100%;border-collapse:collapse;table-layout:fixed;font-size:6.4pt;line-height:1.25}
  .susi-beta-print-sheet th,.susi-beta-print-sheet td,.susi-beta-plan-print-sheet th,.susi-beta-plan-print-sheet td{border:1px solid #aeb8c6;padding:3px 4px;vertical-align:middle;word-break:keep-all;overflow-wrap:anywhere}
  .susi-beta-print-sheet th,.susi-beta-plan-print-sheet th{background:#e9edf3;font-weight:900;text-align:center}
  .susi-beta-print-sheet th:nth-child(1){width:10%}.susi-beta-print-sheet th:nth-child(2){width:14%}.susi-beta-print-sheet th:nth-child(3){width:9%}.susi-beta-print-sheet th:nth-child(4),.susi-beta-print-sheet th:nth-child(5){width:17%}.susi-beta-print-sheet th:nth-child(6){width:13%}.susi-beta-print-sheet th:nth-child(7){width:20%}
  .susi-beta-plan-print-sheet th:nth-child(1){width:5%}.susi-beta-plan-print-sheet th:nth-child(2){width:26%}.susi-beta-plan-print-sheet th:nth-child(3){width:22%}.susi-beta-plan-print-sheet th:nth-child(4){width:17%}.susi-beta-plan-print-sheet th:nth-child(5){width:15%}.susi-beta-plan-print-sheet th:nth-child(6){width:15%}
  .susi-beta-plan-print-sheet td>span{display:block;color:#596579;font-size:6pt;margin-top:1px}
  .susi-beta-print-sheet tr,.susi-beta-plan-print-sheet tr{break-inside:avoid;height:10.5mm}
  .susi-beta-print-sheet footer,.susi-beta-plan-print-sheet footer{margin-top:4px;font-size:6.3pt;color:#555f70}
}

/* Patch 43: 상세 카드 여백·기준 설정 안내·탭 가독성 */
.susi-beta-beta-notice{align-items:flex-start!important}
.susi-beta-beta-notice>div{min-width:0;display:grid;gap:4px;line-height:1.55}
.susi-beta-beta-notice>div>b{display:block;color:#73541d;font-size:12.5px;font-weight:950}
.susi-beta-beta-notice>div>span{display:block;color:#756543;font-size:11.5px;word-break:keep-all}
.susi-beta-beta-notice>div>strong{display:block;margin-top:2px;color:#8b5b1e;font-size:11px;line-height:1.5}
.susi-beta-criteria-guide>b{color:#314f7d!important;font-size:14.5px!important;font-weight:950!important}
.susi-beta-criteria-guide>span{color:#55657b!important;font-size:13.5px!important;line-height:1.65!important;word-break:keep-all}
.susi-beta-criteria-guide>span>strong{color:#315f99;font-weight:950}
.susi-beta-criteria-guide>span>em{color:#665187;font-style:normal;font-weight:850}
.susi-beta-result-identity>span:nth-child(2){font-size:11px!important;line-height:1.6!important;word-break:keep-all}
.susi-beta-result-identity>div:nth-child(3){white-space:nowrap!important;font-size:11.5px!important;line-height:1.3!important;padding:9px 8px!important;letter-spacing:-.025em}
.susi-beta-detail-tabs [role="tab"]{font-size:13px!important;font-weight:950!important;letter-spacing:-.015em}
.susi-beta-school-trend.is-expanded{grid-template-columns:minmax(185px,.72fr) minmax(220px,.82fr) minmax(0,1.75fr)!important;gap:14px!important;padding:17px 18px!important;margin-top:18px!important;border-top:2px solid #dcaeb8!important}
.susi-beta-school-trend.is-expanded>div:last-child{grid-column:1/-1!important;display:flex!important;align-items:center!important;justify-content:flex-end!important;padding-top:2px}
.susi-beta-school-trend.is-expanded .susi-beta-school-trend-types{grid-template-columns:repeat(auto-fit,minmax(185px,1fr))!important;gap:9px!important}
.susi-beta-school-trend.is-expanded .susi-beta-school-trend-types>span{padding:10px!important}
.susi-beta-school-trend.is-expanded .susi-beta-school-trend-metrics>span{min-height:58px!important}
@media(max-width:1050px){
  .susi-beta-school-trend.is-expanded{grid-template-columns:1fr 1fr!important}
  .susi-beta-school-trend.is-expanded .susi-beta-school-trend-types,.susi-beta-school-trend.is-expanded>div:last-child{grid-column:1/-1!important}
}

/* Patch 51: 긴 모집단위/전형명 잘림 방지 + 지원구간 다중선택 */
.susi-beta-result-card,.susi-beta-result-card *{min-width:0}
.susi-beta-result-card h3,.susi-beta-result-card b,.susi-beta-result-card span,.susi-beta-result-card p,.susi-beta-result-card small{text-overflow:clip}
.susi-beta-result-card h3,.susi-beta-result-card b,.susi-beta-result-card p{overflow-wrap:anywhere;word-break:keep-all}
.susi-beta-result-identity>div,.susi-beta-result-identity>span,.susi-beta-result-identity>b{max-width:100%;white-space:normal}
.susi-beta-result-identity>div:nth-child(3){white-space:normal!important;overflow:visible!important;height:auto!important;min-height:0!important;line-height:1.55!important;overflow-wrap:anywhere!important;word-break:keep-all!important}
.susi-beta-result-card [style*="overflow: hidden"],.susi-beta-result-card [style*="overflow:hidden"]{text-overflow:clip}
.susi-beta-support-filter button[aria-pressed="true"] b{font-weight:950}
.susi-beta-support-filter button[aria-pressed="true"] small{color:rgba(255,255,255,.9)!important}
@media(max-width:1180px){
  .susi-beta-result-card>div:first-child{grid-template-columns:minmax(260px,1fr) auto!important}
  .susi-beta-result-card>div:first-child>div:nth-child(2){grid-column:2;grid-row:1}
  .susi-beta-result-card>div:first-child>div:last-child{grid-column:1/-1;justify-content:flex-end!important}
}

/* Patch 54: 다중필터·상세 정렬·지원연결 가독성 */
.susi-beta-multi-filter summary::-webkit-details-marker,.susi-beta-source-guide summary::-webkit-details-marker{display:none}
.susi-beta-multi-filter summary>b{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12px;color:#2f435d;text-align:right}
.susi-beta-multi-filter summary>span{font-size:10.5px;font-weight:900;color:#758297;white-space:nowrap}
.susi-beta-sort-control>span{font-size:10.5px;font-weight:900;color:#758297;white-space:nowrap}.susi-beta-sort-control>b{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12px;color:#2f435d;text-align:right}.susi-beta-sort-control:focus-within{border-color:#87a8ca!important;box-shadow:0 0 0 2px rgba(70,112,155,.10)}
.susi-beta-multi-filter[open] summary{border-color:#87a8ca!important;box-shadow:0 0 0 2px rgba(70,112,155,.10)}
.susi-beta-source-guide[open]>summary{border-bottom:1px solid #e1e7ef;background:#f7f9fc}
.susi-beta-source-guide>summary>span{display:flex;align-items:center;gap:7px;min-width:0}
.susi-beta-source-guide>summary b{font-size:12px;color:#3f536d}.susi-beta-source-guide>summary small{font-size:10.5px;color:#8490a0}
.susi-beta-source-guide .susi-beta-source-legend{padding:10px}
.susi-beta-result-controls select{width:100%;height:42px;box-sizing:border-box;border:1px solid #ced8e5;border-radius:10px;background:#fff;padding:0 10px;color:#33475f;font-size:12px;font-weight:850;outline:none}
.susi-beta-connection-panel,.susi-beta-connection-panel *{box-sizing:border-box;min-width:0}
.susi-beta-connection-panel b,.susi-beta-connection-panel strong,.susi-beta-connection-panel span,.susi-beta-connection-panel small{max-width:100%;overflow-wrap:anywhere}
.susi-beta-connection-panel .susi-beta-connection-notice>span{white-space:normal!important;overflow:visible!important;text-overflow:clip!important}
.susi-beta-connection-panel article{overflow:hidden}
.susi-beta-connection-panel article button{max-width:100%;white-space:normal;line-height:1.3}
@media(max-width:1100px){
  .susi-beta-result-controls>div:nth-child(2){grid-template-columns:repeat(3,minmax(0,1fr))!important}
  .susi-beta-connection-panel>div:first-child{align-items:flex-start!important}
}
@media(max-width:760px){
  .susi-beta-result-controls>div:nth-child(2){grid-template-columns:1fr 1fr!important}
  .susi-beta-source-guide .susi-beta-source-legend{grid-template-columns:1fr!important}
  .susi-beta-connection-panel>div:first-child>div:last-child{width:100%;justify-content:flex-start!important}
}

/* Patch 64: 상담 의사결정 보드 · 공식 권장과목 연결 */
@media(max-width:1180px) and (min-width:901px){
  .susi-beta-view-toolbar{grid-template-columns:minmax(0,1fr) auto!important}
  .susi-beta-view-toolbar>div:first-child{grid-template-columns:repeat(4,minmax(0,1fr))!important}
  .susi-beta-view-toolbar [role="tab"]{padding-left:8px!important;padding-right:8px!important}
}
.susi-beta-workspace{gap:14px!important}
.susi-beta-workspace h3{margin:3px 0 5px;font-size:18px;line-height:1.25;color:#26364f;letter-spacing:-.025em}
.susi-beta-workspace p{margin:0;color:#6b778a;font-size:11.5px;line-height:1.55;word-break:keep-all}
.susi-beta-workspace-summary>div{min-width:0;display:grid;gap:4px;padding:10px 11px;border:1px solid #dbe2eb;border-radius:10px;background:#f8fafc}
.susi-beta-workspace-summary small{font-size:12px;font-weight:750;color:#52667a}
.susi-beta-workspace-summary b{font-size:13px;line-height:1.55;color:#34475f;word-break:keep-all}
.susi-beta-plan-card,.susi-beta-plan-empty{box-sizing:border-box;min-width:0}
.susi-beta-plan-card b,.susi-beta-plan-card span,.susi-beta-plan-card small{min-width:0;overflow-wrap:anywhere;word-break:keep-all}
.susi-beta-plan-card>div:nth-child(2)>b{font-size:15px;color:#273b56}.susi-beta-plan-card>div:nth-child(2)>span{font-size:13px;font-weight:800;color:#3f526c}.susi-beta-plan-card>div:nth-child(2)>small{font-size:12px;color:#52667a}
.susi-beta-plan-metrics>span,.susi-beta-plan-evidence>span{display:grid;gap:2px;align-content:center;min-height:48px;padding:7px;border:1px solid #dfe5ed;border-radius:8px;background:#fff;text-align:center}
.susi-beta-plan-metrics small,.susi-beta-plan-evidence small{font-size:12px;color:#52667a;font-weight:750}
.susi-beta-plan-metrics b,.susi-beta-plan-evidence b{font-size:14px;color:#354a65;font-weight:850}
.susi-beta-plan-evidence>span:first-child{background:#f4f8fc;border-color:#d6e2ee}.susi-beta-plan-evidence>span:last-child{background:#fff6f7;border-color:#ead3d8}
.susi-beta-workspace-table th,.susi-beta-workspace-table td{padding:9px 8px;border-bottom:1px solid #e1e6ed;text-align:center;vertical-align:middle;word-break:keep-all;overflow-wrap:anywhere}
.susi-beta-workspace-table th{position:sticky;top:0;background:#f0f3f7;color:#58677b;font-size:9.5px;font-weight:950;white-space:nowrap}
.susi-beta-workspace-table td{color:#46566d;background:#fff}.susi-beta-workspace-table tbody tr:last-child td{border-bottom:0}
.susi-beta-workspace-table td:first-child{text-align:left;min-width:185px}.susi-beta-workspace-table td:first-child b,.susi-beta-workspace-table td:first-child small{display:block}.susi-beta-workspace-table td:first-child b{font-size:11.5px;color:#263c58}.susi-beta-workspace-table td:first-child small{margin-top:2px;color:#788497;font-size:9.5px}
.susi-beta-workspace-table tbody tr:hover td{background:#fbfcfe}
.susi-beta-recommend-panel a:focus-visible{outline:2px solid #5984ab;outline-offset:2px}
@media(max-width:1100px){
  .susi-beta-workspace-summary{grid-template-columns:1fr 1fr!important}
  .susi-beta-plan-grid{grid-template-columns:1fr 1fr!important}
}
@media(max-width:760px){
  .susi-beta-workspace>div:first-child{grid-template-columns:1fr!important}
  .susi-beta-workspace-summary,.susi-beta-plan-grid{grid-template-columns:1fr!important}
}

/* Patch 65: 상담 흐름·비교 UI 재구성 */
.susi-beta-consult-linkbar b{font-size:12.5px;line-height:1.35;color:#2e435d;word-break:keep-all}
.susi-beta-consult-linkbar small{font-size:9.8px;line-height:1.45;color:#7a8798;word-break:keep-all}
.susi-beta-consult-linkbar>div:nth-child(2)>span,.susi-beta-counsel-flow>div:nth-child(2)>span{display:grid;justify-items:center;gap:2px;min-width:0;padding:7px 6px;border:1px solid #dce5ed;border-radius:9px;background:#fff}
.susi-beta-consult-linkbar>div:nth-child(2) small,.susi-beta-counsel-flow>div:nth-child(2) small{font-size:8.7px;color:#8793a2;font-weight:850}
.susi-beta-consult-linkbar>div:nth-child(2) b,.susi-beta-counsel-flow>div:nth-child(2) b{font-size:11.5px;color:#31526f;font-weight:950}
.susi-beta-counsel-flow>div:first-child b{font-size:11.5px;color:#304862}.susi-beta-counsel-flow>div:first-child span{font-size:9.8px;line-height:1.45;word-break:keep-all}
.susi-beta-compare-card>div:first-child>div{min-width:0;display:grid;gap:2px}.susi-beta-compare-card>div:first-child>div>b{font-size:13px;line-height:1.3;color:#243a55;word-break:keep-all;overflow-wrap:anywhere}.susi-beta-compare-card>div:first-child>div>small{font-size:10.5px;line-height:1.4;color:#748196;word-break:keep-all;overflow-wrap:anywhere}
.susi-beta-compare-metrics>span{min-width:0;display:grid;gap:3px;padding:8px 9px;border:1px solid #dfe6ee;border-radius:9px;background:#fff}
.susi-beta-compare-metrics>span small{font-size:8.8px;color:#8792a1;font-weight:850}.susi-beta-compare-metrics>span b{font-size:11px;line-height:1.35;color:#344a65;font-weight:950;word-break:keep-all;overflow-wrap:anywhere}
.susi-beta-compare-metrics>span:nth-child(3){background:#f4f8fc;border-color:#d5e2ef}.susi-beta-compare-metrics>span:nth-child(4){background:#fff6f7;border-color:#ead3d8}.susi-beta-compare-metrics>span:nth-child(5){grid-column:1/-1;background:#f5faf7;border-color:#d4e5db}
@media(max-width:1100px){
  .susi-beta-consult-linkbar{grid-template-columns:1fr 1fr!important}.susi-beta-consult-linkbar>div:last-child{grid-column:1/-1;justify-content:flex-end!important}
  .susi-beta-counsel-flow{grid-template-columns:1fr auto!important}.susi-beta-counsel-flow>button{grid-column:1/-1;justify-self:end}
}
@media(max-width:900px){
  .susi-beta-compare-card-grid{grid-template-columns:1fr!important}
}
@media(max-width:720px){
  .susi-beta-consult-linkbar,.susi-beta-counsel-flow{grid-template-columns:1fr!important}
  .susi-beta-consult-linkbar>div:last-child,.susi-beta-counsel-flow>button{grid-column:auto!important;justify-self:stretch!important}
  .susi-beta-consult-linkbar>div:last-child button{flex:1 1 auto}
  .susi-beta-compare-metrics{grid-template-columns:1fr!important}.susi-beta-compare-metrics>span:nth-child(5){grid-column:auto!important}
}
`;
