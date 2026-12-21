import { matchesWorkspace, workspaceScope } from "./gradeWorkspaceSelection.js";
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

// 화면에 쓸 이름만 대조한다. 원본 파일과 수기 보정값에는 이름을 채워 넣지 않는다.
export function gradeStudentIndex({ grade, semester, year = WORK_YEAR, roster, rosters, semesterData,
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
    const lookup = list => {
      const row = list?.[sid];
      if (!row || (row.sid && String(row.sid) !== sid) || (row.entryYear && +row.entryYear !== entry)) return "";
      if ((row.grade && +row.grade !== +grade) || (row.class && +row.class !== +sid.slice(1,3)) ||
          (row.classNumber && +row.classNumber !== +sid.slice(1,3)) || (row.number && +row.number !== +sid.slice(3))) return "";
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
  }
  const missing = [...ids].filter(sid => !index[sid]?.name).length;
  return { index, missing, total: ids.size };
}

// 관리자에게는 공동본별 건수만 제공한다. 편집기나 교사 접속 기록은 열지 않는다.
export function gradeNameSummary(workspaces, grade, semester, rosters, semesterData) {
  return Object.values(workspaces || {}).filter(item => matchesWorkspace(item, { year: WORK_YEAR, grade, semester }))
    .map(item => {
      const { written, performance, studentOverrides } = item;
      const { total, missing } = gradeStudentIndex({ grade, semester, rosters, semesterData,
        written: written || [], performance: performance || [], studentOverrides, includeRoster: false });
      return { subject: workspaceScope(item).subject, total, missing };
    }).filter(row => row.total)
    .sort((a,b) => b.missing - a.missing || a.subject.localeCompare(b.subject, "ko"));
}
