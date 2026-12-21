import { subjectToken } from "./curriculum.js";
import { isSplitWritten, WRITTEN_PARTS } from "./writtenParts.js";

const has = (values, key) => Object.hasOwn(values || {}, key);
const validId = (sid, grade) => /^[123]\d{4}$/.test(sid) && Number(sid[0]) === Number(grade)
  && sid.slice(1, 3) !== "00" && sid.slice(3) !== "00";

function rangeIssue(score, max) {
  if (!Number.isFinite(score)) return "";
  if (score < 0) return `${score}점 · 음수`;
  return score > (Number(max) || 100) ? `${score}점 · 만점 ${Number(max) || 100}점 초과` : "";
}

function missingReason(status) {
  // 원본 칸에 점수 대신 긴 메모가 있더라도 경고 문구에 그대로 옮기지 않는다.
  const label = String(status || "").trim();
  if (/^(?:출석)?인정결(?:시|석)?$/.test(label.replace(/\s/g, ""))) return "인정결";
  if (/결시|미응시|결석/.test(label)) return "결시";
  if (/전출|자퇴/.test(label)) return "학적 확인 필요";
  if (/^(객관식|논술형) 점수 없음$/.test(label)) return label;
  return label && label !== "미입력" ? "점수 형식 확인" : "점수 미입력";
}

// 산출에 사용하는 최종 점수(인정점·수기 수정 포함)를 읽기만 한다.
// 과목 명단은 평가 자료의 학번 합집합이다. 수강 기록은 대조에만 쓰며 산출에 추가하지 않는다.
export function gradeStudentChecks({ rows, written, performance, areas, overrides, grade, semester, subject,
  enrollments = {}, names = {}, uploads = [] }) {
  const found = new Map();
  const bySid = new Map(rows.map(row => [row.sid, row]));
  const add = (sid, kind, label, reason, ambiguous = false, examId) => {
    const key = sid || "unknown";
    if (!found.has(key)) found.set(key, {
      sid, name: validId(sid, grade) ? bySid.get(sid)?.name || names[sid]?.name || "" : "",
      editable: bySid.has(sid) && validId(sid, grade), issues: [],
    });
    const entry = found.get(key);
    if (ambiguous) { entry.name = ""; entry.editable = false; }
    entry.issues.push({ kind, label, reason, examId });
  };
  const classes = new Set(performance.flatMap(file => file.classes || []).map(Number));
  const perfIds = new Set(performance.flatMap(file => Object.keys(file.students || {})));
  for (const row of rows) {
    const { sid, writtenScores, areaScores } = row;
    const override = overrides?.[sid];
    if (!validId(sid, grade)) add(sid, "identity", "학번", "학년·반·번호 확인", true);
    else if (!row.name) add(sid, "identity", "명단", "이름 미연결");
    if (row.excluded) {
      const event = row.enrollmentStatus === "withdrawn" ? "자퇴" : "전출";
      add(sid, "excluded", event, override?.excludeScope === "final" ? "학기말 제외 · 응시한 지필 유지" : "전체 산출 제외");
    }
    for (const exam of written) {
      const note = (kind, reason, label = exam.title) => add(sid, kind, label, reason, false, exam.id);
      const score = writtenScores[exam.id];
      if (row.excluded && (override?.excludeScope !== "final" || !Number.isFinite(score))) continue;
      const source = exam.students?.[sid];
      const manual = has(override?.writtenScores, exam.id);
      if (!Number.isFinite(score)) {
        if (!manual && !source) note("roster", "시험 명단에 없음");
        else if (!isSplitWritten(exam) || !exam.mcPending || manual)
          note("missing", missingReason(manual ? "" : source.status));
      }
      let partIssue = false;
      if (!manual && isSplitWritten(exam)) {
        for (const { key, label } of WRITTEN_PARTS) {
          const value = exam.parts?.[key]?.students?.[sid]?.score;
          const reason = rangeIssue(value, exam.split[key + "Max"]);
          if (reason) {
            note("range", reason, exam.title + " " + label);
            partIssue = true;
          }
        }
      }
      const reason = rangeIssue(score, exam.maxScore);
      if (reason && !partIssue) note("range", reason);
    }
    if (row.excluded || !areas.length) continue;
    const missing = areas.filter(area => !Number.isFinite(areaScores[area.id]));
    if (missing.length === areas.length && !perfIds.has(sid) && !Object.keys(override?.areaScores || {}).length) {
      if (!performance[0]?.byArea && !classes.has(Number(row.classNumber))) {
        add(sid, "waiting", "수행평가", `${row.classNumber || "해당"}반 파일 미등록`);
      } else add(sid, "roster", "수행평가", "수행 명단에 없음");
      continue;
    }
    for (const area of areas) {
      const score = areaScores[area.id];
      const reason = rangeIssue(score, area.maxScore);
      if (reason) add(sid, "range", area.name, reason);
      if (!Number.isFinite(score)) add(sid, "missing", area.name, "수행 점수 미입력");
    }
  }
  // 전체 학년이나 시간표의 고정 수업만으로 선택과목 수강 여부를 단정하지 않는다.
  const course = subjectToken(subject);
  const term = String(grade) + "-" + String(semester).replace(/^sem/, "");
  if (course && rows.length && (written.length || performance[0]?.byArea)) {
    for (const [sid, list] of Object.entries(enrollments)) {
      if (!validId(sid, grade) || bySid.has(sid) || !Array.isArray(list)) continue;
      if (list.some(item => item?.semesterKey === term && item.enrollmentStatus === "enrolled" &&
          item.timetableKind !== "fixed" && subjectToken(item.subject) === course)) {
        add(sid, "roster", "수강 명단 대조", "수강 기록은 있으나 등록된 성적에 없음");
      }
    }
  }
  for (const item of uploads) {
    add(item.sid, "upload", item.reason, [item.fileName, item.cells].filter(Boolean).join(" · "), item.ambiguous);
  }
  return [...found.values()].sort((a, b) => a.sid.localeCompare(b.sid));
}
