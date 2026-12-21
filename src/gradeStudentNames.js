import { matchesWorkspace, workspaceScope } from "./gradeWorkspaceSelection.js";
import { subjectToken } from "./curriculum.js";
import { FIRST_YEAR, WORK_YEAR } from "./yearScope.js";
import { cohortDataKey, cohortRecord } from "./gradeCohorts.js";

function cleanName(row) {
  const name = typeof row?.name === "string" ? row.name.normalize("NFC").trim() : "";
  return /^(?:-|이름 (?:미연결|미등록|없음))$/.test(name) ? "" : name;
}

export function gradeNameValue(value) {
  const name = cleanName({ name: value });
  return /\p{L}/u.test(name) && !/^[=+@-]|[\p{Cc}\p{Cs}]/u.test(name) ? name : "";
}

// 이름만 보정한 학생은 원본에 있는 시험에만 표시한다. 기존 수기 등록은 그대로 유지한다.
export function gradeOverrideIds(overrides) {
  return Object.keys(overrides || {}).filter(sid => {
    const row = overrides[sid];
    return !row?.nameOnly || row.classNumber || row.number || row.enrollmentStatus ||
      [row.writtenScores, row.areaScores, row.recognized].some(scores => Object.keys(scores || {}).length);
  });
}

export function addGradeName(overrides, sid, value, by) {
  const name = gradeNameValue(value);
  if (!name || !/^[123]\d{4}$/.test(sid) || cleanName(overrides[sid])) return overrides;
  const previous = overrides[sid] || { nameOnly: true };
  return { ...overrides, [sid]: { ...previous, name, updatedBy: by, updatedAt: new Date().toISOString() } };
}

export function hasGradeRoster(rosters, grade) {
  return ["sem1", "sem2", "1", "2"].some(suffix =>
    Object.entries(rosters?.[grade + "-" + suffix] || {}).some(([sid,row]) =>
      /^[123]\d{4}$/.test(sid) && +sid[0] === +grade && cleanName(row)));
}

const termNo = value => Number(String(value).replace(/^sem/, ""));

function matchesStudent(row, sid, grade, year) {
  return (!row?.sid || String(row.sid) === sid) && (!row?.year || +row.year === year) &&
    (!row?.entryYear || +row.entryYear === year - Number(grade) + 1) && (!row?.grade || +row.grade === +grade) &&
    (!row?.class || +row.class === +sid.slice(1,3)) && (!row?.classNumber || +row.classNumber === +sid.slice(1,3)) &&
    (!row?.number || +row.number === +sid.slice(3));
}

// 열람 가능한 공동본과 현재 계정의 편집 가능한 임시본만 받는다. 직접 입력한 이름만
// 읽고, 화면에 보완한 결과를 다음 과목의 근거나 저장 대상에 포함하지 않는다.
export function gradeNameHints({ year = WORK_YEAR, grade, shared = {}, drafts = [] }) {
  const hints = new Map();
  const local = new Map(drafts.filter(item => item?.id).map(item => [item.id, item]));
  for (const id of new Set([...Object.keys(shared || {}), ...local.keys()])) {
    const school = shared?.[id], draft = local.get(id);
    // 학교에서 이미 삭제한 항목을 동기화된 옛 임시본에서 되살리지 않는다.
    if (!school && (draft?.syncedAt || draft?.scoreBase)) continue;
    const item = school || draft;
    const scope = workspaceScope(item);
    if (![1, 2].includes(scope.semester) || !matchesWorkspace(item, { year, grade, semester: scope.semester })) continue;
    const dirty = school && draft?.dirty && matchesWorkspace(draft, scope);
    const ids = new Set(Object.keys(item.studentOverrides || {}));
    if (dirty) for (const sid of Object.keys(draft.studentOverrides || {})) ids.add(sid);
    for (const sid of ids) {
      if (!/^[123]\d{4}$/.test(sid) || +sid[0] !== +grade || !+sid.slice(1,3) || !+sid.slice(3)) continue;
      let source = item;
      if (dirty) {
        const base = cleanName(draft.scoreBase?.[sid]);
        const pending = cleanName(draft.studentOverrides?.[sid]);
        const saved = cleanName(school.studentOverrides?.[sid]);
        if (pending !== base) {
          // 두 선생님이 같은 이름 칸을 다르게 고쳤다면 병합 결정까지 기다린다.
          if (saved !== base && saved !== pending) { hints.set(sid, null); continue; }
          source = draft;
        }
      }
      const row = source.studentOverrides?.[sid];
      const name = gradeNameValue(row?.name);
      if (!name || !matchesStudent(row, sid, grade, year) || ["withdrawn","transferred"].includes(row.enrollmentStatus)) continue;
      const files = [...(source.written || []), ...(source.performance || [])];
      if (row.nameOnly && !files.some(file => file?.students?.[sid])) continue;
      if (files.some(file => !matchesStudent(file?.students?.[sid], sid, grade, year))) continue;
      if (!hints.has(sid)) hints.set(sid, { name, subject: scope.subject, year: scope.year });
      else if (hints.get(sid)?.name !== name) hints.set(sid, null);
    }
  }
  return hints;
}

// 화면에 쓸 이름만 대조한다. 원본 파일과 수기 보정값에는 이름을 채워 넣지 않는다.
export function gradeStudentIndex({ grade, semester, year = WORK_YEAR, subject, hints, roster, rosters, semesterData,
  written = [], performance = [], studentOverrides = {}, includeRoster = true }) {
  const term = termNo(semester);
  const index = {};
  const ids = new Set(gradeOverrideIds(studentOverrides));
  const files = [...written, ...performance].filter(file => file &&
    (!file.year || +file.year === year) && (!file.grade || +file.grade === +grade) &&
    (!file.semester || termNo(file.semester) === term));
  const sources = files.flatMap(file => {
    Object.keys(file.students || {}).forEach(sid => ids.add(sid));
    return [file.students, file.parts?.mc?.students, file.parts?.essay?.students].filter(Boolean);
  });

  const school = n => [rosters?.[grade + "-sem" + n], rosters?.[grade + "-" + n]].filter(Boolean);
  const current = [...school(term), roster].filter(Boolean);
  const other = school(3 - term);
  const entry = year - Number(grade) + 1;
  const reports = [term, 3 - term].map(n => {
    const key = grade + "-" + n;
    const record = year === FIRST_YEAR ? cohortRecord(semesterData, entry, key)
      : semesterData?.[cohortDataKey(entry, key)];
    return record && (!record.entryYear || +record.entryYear === entry) ? record.students : null;
  });
  // 과목 명단에 없는 학생을 성적표에 추가하거나 성적 자료로 자동완성 후보를 늘리지 않는다.
  const candidates = new Set(ids);
  if (includeRoster) for (const list of [...current, ...other]) Object.keys(list).forEach(sid => candidates.add(sid));
  for (const sid of candidates) {
    if (!/^[123]\d{4}$/.test(sid) || +sid[0] !== +grade) continue;
    let mismatch = false;
    const lookup = list => {
      const row = list?.[sid];
      if (!row) return "";
      if (!matchesStudent(row, sid, grade, year)) { mismatch = true; return ""; }
      return cleanName(row);
    };
    const info = current.find(list => lookup(list))?.[sid] || other.find(list => lookup(list))?.[sid];
    const manual = cleanName(studentOverrides?.[sid]);
    const names = new Set([...current, ...sources].map(lookup).filter(Boolean));
    // 이전 학기는 이번 학기에 근거가 없을 때만 조회한다. 자료끼리 다르면 추정하지 않는다.
    if (!names.size) {
      for (const list of [...other, ...(ids.has(sid) ? reports : [])]) {
        const name = lookup(list);
        if (name) names.add(name);
      }
    }
    index[sid] = { name: manual || (names.size === 1 ? [...names][0] : ""),
      class: info?.class, number: info?.number };
    // 실제 수강생의 빈 이름만 보완한다. 명단·성적 원본끼리 충돌하는 경우도 비워 둔다.
    const hint = hints?.get(sid);
    if (hint?.year === year && subject && !manual && !names.size && !mismatch && ids.has(sid) &&
        matchesStudent(studentOverrides?.[sid], sid, grade, year) && subjectToken(hint.subject) !== subjectToken(subject)) {
      index[sid].name = hint.name;
      index[sid].nameFrom = hint.subject;
    }
  }
  const missing = [...ids].filter(sid => !index[sid]?.name).length;
  return { index, missing, total: ids.size };
}

// 관리자에게는 공동본별 건수만 제공한다. 편집기나 교사 접속 기록은 열지 않는다.
export function gradeNameSummary(workspaces, grade, semester, rosters, semesterData) {
  const hints = gradeNameHints({ grade, shared: workspaces });
  return Object.values(workspaces || {}).filter(item => matchesWorkspace(item, { year: WORK_YEAR, grade, semester }))
    .map(item => {
      const { written, performance, studentOverrides } = item;
      const { total, missing } = gradeStudentIndex({ grade, semester, rosters, semesterData, hints, subject: workspaceScope(item).subject,
        written: written || [], performance: performance || [], studentOverrides, includeRoster: false });
      return { subject: workspaceScope(item).subject, total, missing };
    }).filter(row => row.total)
    .sort((a,b) => b.missing - a.missing || a.subject.localeCompare(b.subject, "ko"));
}
