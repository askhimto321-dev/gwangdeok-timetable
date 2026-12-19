import { workspaceScope } from "./gradeWorkspaceSelection.js";

// 전형 자료의 '입시 연도'와는 별개다. 학생·성적 파일에 명시한 학년도만 확인한다.
export function assertGradeYear(label, workYear) {
  const years = String(label || "").normalize("NFKC").matchAll(/(?:^|[^0-9])(20\d{2})\s*학\s*년\s*도(?![\s_-]*(?:대학수학능력시험|수능|대입|대학입학))/g);
  let marked = false;
  for (const [, year] of years) {
    marked = true;
    if (Number(year) !== workYear) {
      throw new Error(`${year}학년도 자료입니다. 현재 ${workYear}학년도에 반영할 수 없습니다.`);
    }
  }
  return marked;
}

// 통합 양식은 이전 학기 성적에도 현재 학번을 쓴다. 예를 들어 2026학년도에
// 2학년 학번으로 '1-1 성적'을 올리면 2025년 입학생의 과거 성적으로 저장된다.
export function assertGradeTarget({ students, entryYear, key, workYear }) {
  const currentGrade = workYear - Number(entryYear) + 1;
  const reportGrade = Number(String(key).split("-")[0]);
  if (![1, 2, 3].includes(currentGrade) || ![1, 2, 3].includes(reportGrade) || reportGrade > currentGrade) {
    throw new Error(`${workYear}학년도에 재학 중인 입학연도와 이수한 학년을 선택해 주세요.`);
  }
  if (Object.keys(students || {}).some(id => !/^[123]\d{4}$/.test(id) || Number(id[0]) !== currentGrade)) {
    throw new Error(`${entryYear}년 입학생은 ${workYear}학년도 ${currentGrade}학년입니다. 현재 학번과 입학연도를 확인해 주세요.`);
  }
}

export function cohortSettingsIssue(rows, workYear) {
  const years = new Set();
  for (const row of rows) {
    const year = Number(row.entryYear);
    if (!Number.isInteger(year) || year < 1900 || year > workYear) return `${workYear}년까지의 입학연도를 입력해 주세요.`;
    if (years.has(year)) return `${year}년 입학연도가 중복되었습니다.`;
    years.add(year);
    if (row.status === "재학") {
      const grade = Number(row.currentGrade);
      if (![1, 2, 3].includes(grade) || year + grade - 1 !== workYear) {
        return `${workYear}학년도와 맞지 않는 재학 학년이 있습니다. 입학연도와 현재 학년을 확인해 주세요.`;
      }
    } else if (row.currentGrade) return "재학 중인 입학연도에만 학년을 지정할 수 있습니다.";
  }
  if (![0, 1, 2].every(offset => rows.some(row => row.status === "재학" && Number(row.entryYear) === workYear - offset))) {
    return `${workYear}학년도 1·2·3학년의 입학연도를 모두 지정해 주세요.`;
  }
  return "";
}

// 여러 연도가 섞인 기존 저장본은 통째로 초기화하지 않는다. 파일과 최상위
// 정보가 서로 다른 작업도 자동 선택·저장·일괄 삭제에서 제외한다.
export function isGradeWorkspace(item, year, grade) {
  if (!item || (item.written && !Array.isArray(item.written)) || (item.performance && !Array.isArray(item.performance))) return false;
  const scope = workspaceScope(item);
  if (scope.year !== year || scope.grade !== Number(grade)) return false;
  const matches = source => (!source?.year || Number(source.year) === year)
    && (!source?.grade || Number(source.grade) === Number(grade));
  return matches(item) && (item.written || []).every(matches) && (item.performance || []).every(matches);
}

export function removeGradeWorkspaces(items, ids, year, grade) {
  const next = { ...items };
  for (const id of ids) if (isGradeWorkspace(next[id], year, grade)) delete next[id];
  return next;
}
