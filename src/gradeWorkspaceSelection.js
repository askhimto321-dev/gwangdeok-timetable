import { hasStudentRows } from "./gradeWorkspaceMerge.js";
import { subjectToken } from "./curriculum.js";

export const hasScoreFiles = item => !!(item?.written?.length || item?.performance?.length);

const semesterNumber = value => Number(String(value || "").replace(/^sem/, ""));

// 이전 임시본 중에는 학기·과목이 파일 안에만 있는 경우가 있다. 화면에 마지막으로
// 표시한 workspaceMeta는 파일이나 저장본 자체에 정보가 없을 때만 사용한다.
export function workspaceScope(item) {
  const file = item?.written?.[0] || item?.performance?.[0];
  const meta = item?.settings?.workspaceMeta;
  const field = key => file?.[key] || item?.[key] || meta?.[key];
  return {
    year: Number(field("year")), semester: semesterNumber(field("semester")),
    grade: Number(field("grade")), subject: String(field("subject") || "").trim(),
  };
}

// 구형 저장본은 파일 또는 설정에만 과목 정보가 있다. 원본의 명시적인 값은 바꾸지 않는다.
export function workspaceEntry(id, item) {
  const scope = workspaceScope(item);
  return {
    ...item, id, year: item?.year || scope.year, semester: item?.semester || scope.semester,
    grade: item?.grade || scope.grade, subject: String(item?.subject || "").trim() || scope.subject,
  };
}

const examTitle = file => String(file?.title || "").normalize("NFKC").replace(/\s/g, "");

// 미전송 임시본을 열 때는 원래 시험이 어느 쪽에서 교체됐는지 판단할 수 없다.
// 이름이 같은 두 시험을 자동으로 합치면 한 시험이 두 번 반영될 수 있다.
export function replacedWrittenExam(local, shared) {
  const mine = local?.written || [], school = shared?.written || [];
  return mine.some(old => old.id && examTitle(old) && !school.some(file => file.id === old.id)
    && school.some(file => file.id && examTitle(file) === examTitle(old) && !mine.some(item => item.id === file.id)));
}

// 공동 작업 중 시험 재등록으로 ID가 바뀌면 같은 시험명 하나만 따라간다.
// 삭제됐거나 모호할 때는 남은 시험 중 하나를 임의로 선택하지 않는다.
export function nextResultView(active, previous, next) {
  if (["combined", "forecast", "minimum"].includes(active) || next.some(file => file.id === active)) return active;
  const wanted = examTitle(previous.find(file => file.id === active));
  const matches = wanted ? next.filter(file => file.id && examTitle(file) === wanted) : [];
  return matches.length === 1 ? matches[0].id : "combined";
}

// 자동 열기·동기화에는 연도, 학기, 학년과 과목이 모두 필요하다.
// 생명과학 / 생명과학Ⅰ / 생명과학Ⅱ가 같은 저장 키를 쓰던 자료도 서로 섞지 않는다.
export function matchesWorkspace(item, target) {
  if (!item || !target || (item.written && !Array.isArray(item.written)) || (item.performance && !Array.isArray(item.performance))) return false;
  const scope = workspaceScope(item);
  const token = subjectToken(scope.subject);
  if (!scope.year || !scope.semester || !scope.grade || !token || (target.subject && token !== subjectToken(target.subject))) return false;
  if (scope.year !== Number(target.year) || scope.semester !== semesterNumber(target.semester) || scope.grade !== Number(target.grade)) return false;
  const consistent = source => (!source?.year || Number(source.year) === scope.year)
    && (!source?.semester || semesterNumber(source.semester) === scope.semester)
    && (!source?.grade || Number(source.grade) === scope.grade)
    && (!source?.subject || subjectToken(source.subject) === token);
  return consistent(item) && (item.written || []).every(consistent) && (item.performance || []).every(consistent);
}

// 편집 가능한 작업만 전달받는다. 담당 과목에 명시된 이번 학기 약칭만 허용하고,
// 같은 이름의 작업이 둘 이상이면 사용자가 직접 고르도록 둔다.
export function savedSubjectId(tabs, target, assignments = []) {
  const wanted = subjectToken(target?.subject);
  if (!wanted) return "";
  const names = new Set([wanted]);
  for (const item of assignments) {
    if (item.grade && Number(item.grade) !== Number(target.grade)) continue;
    if (item.semester && semesterNumber(item.semester) !== semesterNumber(target.semester)) continue;
    const official = subjectToken(item.subject), label = subjectToken(item.label);
    if (official && label && (official === wanted || label === wanted)) {
      names.add(official);
      names.add(label);
    }
  }
  const candidates = [];
  for (const { id, local, shared } of tabs) {
    const source = shared || local;
    if (!id || !matchesWorkspace(source, { ...target, subject: "" })) continue;
    const scope = workspaceScope(source);
    const token = subjectToken(scope.subject);
    if (!names.has(token) || (local && shared && !matchesWorkspace(local, scope))) continue;
    candidates.push({ id, exact: token === wanted, rows: hasStudentRows(local) || hasStudentRows(shared), populated: hasScoreFiles(local) || hasScoreFiles(shared) });
  }
  const withRows = candidates.filter(item => item.rows);
  const withFiles = candidates.filter(item => item.populated);
  const matches = withRows.length ? withRows : withFiles.length ? withFiles : candidates;
  const exact = matches.filter(item => item.exact);
  const best = exact.length ? exact : matches;
  return best.length === 1 ? best[0].id : "";
}
