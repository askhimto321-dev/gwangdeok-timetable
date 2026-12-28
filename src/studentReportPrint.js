import { subjectArea, officialSubjectName } from "./curriculum.js";
import { computeAllGroupAverages } from "./gradeEngine.js";
import { MOCK_SUBJECTS } from "./mockImport.js";
import { defaultReportSections } from "./studentReportRoster.js";
import { conversionDetails } from "./susiNaviData.js";

export const PRINT_CATEGORIES = ["국어", "영어", "수학", "사회", "과학"];
export const DEFAULT_REPORT_METHOD = "statistical";

export function initialReportOptions(betaGroup = "전교과") {
  return { ...defaultReportSections, grade9Method:DEFAULT_REPORT_METHOD, betaGroup, paper:"A4", excludeArts:true, minimumMode:"auto" };
}

// 상담용 비교선이다. 전형별 수능최저 판정에는 사용하지 않는다.
const minimumRules = {
  advanced: [[4,5,6], [6,7,8], [8,9,10]],
  standard: [[6,7,8,9,10], [9,10,11], [11,12]],
};

export function resolveMinimumMode(mode, average9) {
  if (mode === "advanced" || mode === "standard") return mode;
  return Number.isFinite(average9) && average9 >= 1 && average9 < 3 ? "advanced" : "standard";
}

export function reportMinimumRules(mode) {
  return minimumRules[mode].map((limits, index) => ({
    key: `sum${index + 2}`, label: `${index + 2}합`, limits,
  }));
}

// 빈 회차의 학생 항목이나 원점수만 있는 회차는 인쇄용 등급 요약을 덮지 않는다.
export function hasReportMockGrades(result) {
  return MOCK_SUBJECTS.some(subject => {
    const value = result?.[subject];
    const grade = Number(value);
    return typeof value !== "boolean" && Number.isInteger(grade) && grade >= 1 && grade <= 9;
  });
}

// 예체능이 원본에서 기타로 정규화되거나 '스포츠 과학'이 과학으로 분류된 경우도 있다.
export function isReportArtPE(subject, termKey, entryYear) {
  const category = String(subject?.category || "").replace(/\s+/g, "");
  if (/^(예체능|체육|예술|미술|음악|무용|연극)/.test(category)) return true;
  const name = String(subject?.subject || "").replace(/\s+/g, "");
  if (subjectArea(name) === "artpe" || /^(운동과건강생활|건강과운동|예술감상|예술사|예술과생활)$/.test(name)) return true;
  if (!/^[가-힣]{2,3}\d*$/.test(name)) return false;
  const [grade, semester] = termKey.split("-").map(Number);
  return subjectArea(officialSubjectName(name, grade, semester, Number(entryYear)+grade-1)) === "artpe";
}

// 인쇄 사본의 과목, 평균, 학기와 대상자 판정이 같은 자료를 사용한다. 학기 순서는 고정한다.
export function filterReportSubjects(profile, keys) {
  let removed = 0;
  const semesterRecords = profile.semesterRecords.map((record, index) => {
    if (!record?.subjects?.length) return record;
    const subjects = record.subjects.filter(row => !isReportArtPE(row, keys[index], profile.entryYear));
    removed += record.subjects.length - subjects.length;
    return { ...record, subjects };
  });
  if (!removed) return profile;
  const subjectLists = semesterRecords.map(record => record?.subjects || null);
  const availableSemesters = profile.availableSemesters.filter(key => subjectLists[keys.indexOf(key)]?.length);
  return {
    ...profile, semesterRecords, subjectLists, availableSemesters, removed,
    hasAnyGrades: availableSemesters.length > 0,
    groups: computeAllGroupAverages(subjectLists, profile.gradeSystem),
  };
}

// 환산 기준은 통계표의 열이다. 누적 5등급 평균은 학기별 환산값과 별도로 한 번만 환산한다.
export function statisticalReportGroups(groups, betaData, group) {
  const convert = value => value == null ? null : conversionDetails(betaData, "statistical", group, value)?.value ?? null;
  return Object.fromEntries(Object.entries(groups).map(([name, values]) => [name, {
    ...values,
    perSemester9: values.perSemester5.map(convert),
    avg9: convert(values.avg5),
  }]));
}

export function hasReportTable(data) {
  const rows = data?.conversions;
  return Array.isArray(rows) && rows.length > 0 && rows.every((row, i) =>
    Array.isArray(row) && ["number", "string"].includes(typeof row[0]) && Number(row[0]) >= 1 && Number(row[0]) <= 5 && (!i || Number(row[0]) >= Number(rows[i-1][0])));
}

export function reportBetaMissing(groups, keys = Object.keys(groups)) {
  return keys.some(key => {
    const g = groups[key];
    if (!g) return false;
    return (g.avg5 != null && g.avg9 == null)
      || g.perSemester5.some((value,i) => value != null && g.perSemester9[i] == null);
  });
}
