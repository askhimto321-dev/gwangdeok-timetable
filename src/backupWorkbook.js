import { backupLabel } from "./backupPolicy.js";
import { activeBackupKey, FIRST_YEAR } from "./schoolYear.js";
import { storageScope } from "./yearScope.js";
import { SURVEY_FIELDS } from "./counselSurvey.js";
import { MOCK_SUBJECTS } from "./mockImport.js";
import { attendHours } from "./preventAttendance.js";
import { methodLabel } from "./addPlanHwpx.js";
import { workspaceScope } from "./gradeWorkspaceSelection.js";

// 열람용 문서. 원본 객체나 그 속성 이름을 재귀적으로 출력하지 않는다.
// 실제로 표시하는 필드만 고른다. 링크·인증값·첨부 본문은 다른 열에 섞여도 제외한다.
const HEADERS = {
  "백업 안내": ["구분", "KDTIME 관리자용 자료 열람"],
  "자료 색인": ["번호", "범위", "업무", "열람 시트", "표시 행", "표시 범위와 주의사항", "원본 문서 키"],
  "학생 명단": ["학년", "학기", "학번", "이름", "반", "번호", "성별"],
  "수강 명단": ["학년", "학기", "학번", "과목", "분반", "개설반"],
  "시간표": ["학년", "학기", "반", "교시", "월", "화", "수", "목", "금"],
  "학기 성적": ["입학연도", "학년", "학기", "학번", "이름", "교과", "과목", "학점", "합계", "원점수", "과목 평균", "성취도", "석차등급", "석차", "수강자 수", "원본 구분"],
  "성적 산출 공동본": ["학년도", "학년", "학기", "과목", "지필 자료 수", "수행 자료 수", "수정 시각"],
  "모의고사": ["입학연도", "학년", "월", "학번", "응시 상태", "과목", "원점수", "등급", "백분위", "표준점수", "총점", "석차", "원본 구분"],
  "상담 기록": ["학번", "상담일", "유형", "주제", "상담 내용", "작성자", "다음 상담일", "첨부 수", "작성 시각"],
  "상담 설문": ["학번", "이름", "제출 시각", "영역", "질문", "답변"],
  "관심 대학": ["학번", "대학", "학과", "전형", "지역", "추가 시각"],
  "생기부": ["업무", "학번", "구분", "영역·활동", "내용", "작성자", "수정 시각"],
  "생기부 행사·소감문": ["업무", "학번", "날짜", "영역·활동", "내용"],
  "학사일정": ["시작일", "종료일", "구분", "일정"],
  "공지·수업 자료": ["업무", "학년", "학기", "대상", "분류", "제목", "내용", "작성자", "마감일", "첨부 수", "수정 시각"],
  "최성보 이수 현황": ["학년", "학기", "학번", "이름", "과목", "담당", "학점", "총 수업 시수", "현재 수업 시수", "출석 시수", "결과 시수"],
  "예방지도 출석": ["학년", "학기", "과목", "학번", "시작일", "종료일", "지도 방법", "인정 시수"],
  "추가학습 계획": ["학년", "학기", "과목", "학점", "차시", "운영일", "지도 방법", "내용", "담당"],
  "동아리": ["학년", "반", "번호", "이름", "동아리", "장소"],
  "봉사활동": ["학년", "반", "번호", "이름", "시작일", "종료일", "영역", "장소", "내용", "시간"],
  "대입 자료 목록": ["원본 구분", "대상 학년", "대입 연도", "대학", "캠퍼스", "지역", "제목", "수정 시각"],
  "대입 전형표": ["원본 구분", "대상 학년", "대입 연도", "대학", "학과", "전형", "최저 과목", "과목 수", "등급 합", "반영 방법"],
  "대입 사례": ["대입 연도", "대학", "학과", "전형", "전체 내신", "대학별 내신", "최종 결과", "등록"],
  "기타 요약": ["번호", "업무", "형식", "최상위 항목 수", "주요 항목별 건수", "수정 시각"],
};
const WIDTHS = {
  "구분": 18, "KDTIME 관리자용 자료 열람": 95, "범위": 15, "업무": 46, "열람 시트": 28,
  "표시 범위와 주의사항": 57, "원본 문서 키": 50, "이름": 15, "과목": 25, "교과": 18,
  "원본 구분": 19, "상담 내용": 75, "작성자": 16, "주제": 26, "질문": 30, "답변": 62,
  "영역·활동": 30, "내용": 75, "일정": 35, "대상": 26, "제목": 42, "동아리": 28, "장소": 30,
  "대학": 26, "캠퍼스": 20, "학과": 33, "전형": 30, "최저 과목": 33, "반영 방법": 44, "주요 항목별 건수": 56, "지도 방법": 35,
};
// .xlsx의 1,048,576행·32,767자 한도 전에 브라우저의 시트 객체 및 압축 작업 공간도 제한한다.
// 안내와 색인에는 별도 공간을 남겨, 용량 때문에 빠진 문서도 반드시 표시한다.
const LIMIT = { docs: 10000, rows: 50000, cells: 750000, chars: 12000000, text: 30000, lines: 240 };
const headerStyle = {
  font: { name: "맑은 고딕", sz: 11, bold: true, color: { rgb: "FFFFFF" } },
  fill: { patternType: "solid", fgColor: { rgb: "194864" } },
  alignment: { vertical: "center", horizontal: "center", wrapText: true },
};
const bodyStyle = { alignment: { vertical: "center", wrapText: true } };
const alternate = { ...bodyStyle, fill: { patternType: "solid", fgColor: { rgb: "EFF6FA" } } };
const object = v => v != null && typeof v === "object" && !Array.isArray(v);
const size = v => Array.isArray(v) ? v.length : object(v) ? Object.keys(v).length : Number(v != null);
const sidOf = v => (typeof v === "string" || typeof v === "number") && /^\d{4,6}$/.test(v) ? String(v) : "";
const areas = { autonomy: "자율·자치활동", career: "진로활동", behavior: "행동특성 및 종합의견", subject: "교과 세특", hope: "진로 희망", att: "수업 태도", memo: "공통" };
const secret = /(?:password|passwd|passcode|pwd|token|api[_ -]?key|secret|private[_ -]?key|authorization|session(?:id)?|signature|access[_ -]?key|비밀번호|인증키|인증번호|비밀키|복구\s*키)["'\s]*[=:：]|\bbearer\s+|-----BEGIN [\w ]*PRIVATE KEY|\beyJ[\w-]+\.eyJ[\w-]+\.|\bAIza[\w-]{30,}|\b(?:sk-|ya29\.)[\w.-]{16,}|\b[a-f\d]{64}\b/i;
const link = /(?:[a-z][a-z\d+.-]{1,15}:\/{2}|\/{2}|\b(?:mailto|javascript|blob|data):|\bwww\.|\/(?:api|\.netlify|download)\/|\b[\w-]{1,80}\.(?:com|kr|org|net|app|io)\/)[^\s]*/gi;
function cell(value, issues) {
  if (value == null || value === "") return null;
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "boolean") return value ? "예" : "아니요";
  if (typeof value !== "string") { issues.add("지원하지 않는 값 제외"); return null; }
  let text = value.slice(0, LIMIT.text + 1).replace(/\r\n?/g, "\n")
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ud800-\udfff\ufffe\uffff]/gu, "");
  text = text.replace(link, () => { issues.add("링크 제외"); return "[링크 제외]"; });
  if (secret.test(text)) { issues.add("민감한 문구 제외"); return "[보호된 내용]"; }
  if (value.length > LIMIT.text || text.length > LIMIT.text || (text.includes("\n") && text.split("\n", LIMIT.lines + 1).length > LIMIT.lines)) {
    issues.add("긴 셀 일부 생략");
    text = text.split("\n", LIMIT.lines).join("\n").slice(0, LIMIT.text - 12).replace(/[\ud800-\udbff]$/, "") + " …(이하 생략)";
  }
  // 유형은 아래에서 반드시 문자열로 지정하고 CSV로 다시 저장해도 수식으로 시작하지 않게 한다.
  return /^[\s\u200b-\u200f]*[=+@-]/.test(text) ? "'" + text : text;
}
function kst(iso) {
  if (!iso || (typeof iso !== "string" && typeof iso !== "number")) return null;
  const date = new Date(+new Date(iso) + 9 * 3600000);
  return Number.isFinite(+date) ? date.toISOString().slice(0, 19).replace("T", " ") : null;
}

// 한 번에 한 행씩 작성한다. 큰 성적 자료를 배열과 셀 양쪽에 중복 보관하지 않는다.
function createSheet(XLSX, name) {
  const labels = HEADERS[name];
  const widths = labels.map(h => WIDTHS[h] || (/시각$/.test(h) ? 23 : /일$/.test(h) ? 17 : Math.max(12, h.length * 2 + 5)));
  const columns = labels.map((_, i) => XLSX.utils.encode_col(i));
  const sheet = { "!cols": widths.map(wch => ({ wch })), "!rows": [{ hpt: 28 }] };
  labels.forEach((v, i) => { sheet[columns[i]+"1"] = { t: "s", v, s: headerStyle }; });
  let count = 0;
  return {
    get count() { return count; },
    append(values) {
      const r = ++count + 1;
      let lines = 1;
      values.forEach((v, i) => {
        if (v == null) return;
        const number = typeof v === "number";
        sheet[columns[i]+r] = { t: number ? "n" : "s", v, s: r % 2 ? alternate : bodyStyle };
        if (!number && (v.length * 2 > widths[i] || v.includes("\n"))) {
          const n = v.split("\n").reduce((sum, s) => sum + Math.max(1, Math.ceil(s.replace(/[^\x00-\x7f]/g, "xx").length / widths[i])), 0);
          lines = Math.max(lines, n);
        }
      });
      if (lines > 1 || name === "백업 안내") sheet["!rows"][r-1] = { hpt: Math.min(300, lines * 17 + 9) };
    },
    finish(book) {
      sheet["!ref"] = "A1:" + columns.at(-1) + (count + 1);
      if (name !== "백업 안내") sheet["!autofilter"] = { ref: sheet["!ref"] };
      XLSX.utils.book_append_sheet(book, sheet, name);
    },
  };
}

function termInfo(key, record, mock = false) {
  const match = /^(?:(\d{4}):)?([123])-(?:sem)?(\d{1,2})$/.exec(key);
  if (!match || +match[3] < 1 || +match[3] > (mock ? 12 : 2)) return null;
  return [match[1] ? +match[1] : record?.entryYear, +match[2], +match[3], match[1] ? "입학연도별" : "구형"];
}

function academicRows({ key, value, write, invalid }) {
  const mock = key === "kd_grades_mocks";
  const scores = mock || key === "kd_grades_semesters";
  for (const [term, group] of Object.entries(value)) {
    const parts = termInfo(term, group, mock);
    if (!parts || !object(group)) { invalid(); continue; }
    const [year, grade, period, source] = parts;
    if (key === "kd_tt") {
      for (const [room, grid] of Object.entries(group)) {
        if (!/^\d{1,2}$/.test(room) || !object(grid)) { invalid(); continue; }
        for (let i = 0; i < 7; i++) {
          const days = [..."월화수목금"].map(day => Array.isArray(grid[day]) ? grid[day][i] : null);
          if (days.some(Boolean)) write("시간표", grade, period, room, i + 1, ...days);
        }
      }
      continue;
    }
    const students = scores ? group.students : group;
    if (!object(students)) { invalid(); continue; }
    if (scores && group.entryYear != null && Number(group.entryYear) !== Number(year)) invalid();
    const absent = new Set(mock && Array.isArray(group.absent) ? group.absent.map(sidOf) : []);
    for (const [sid, student] of Object.entries(students)) {
      if (!sidOf(sid)) { invalid(); continue; }
      if (key === "kd_enroll" && Array.isArray(student)) {
        for (const course of student) {
          const subject = typeof course === "string" ? course : course?.subject ?? course?.subjectName ?? course?.name;
          if (subject) write("수강 명단", grade, period, sid, subject, course.group, course.hostClass);
          else invalid();
        }
      } else if (!object(student)) invalid();
      else if (key === "kd_roster") write("학생 명단", grade, period, sid, student.name, student.class, student.number, student.gender);
      else if (mock) {
        const subjects = new Set(MOCK_SUBJECTS.filter(s => student[s] != null));
        for (const data of [student._scores, student._percentiles, student._standardScores]) {
          for (const s of Object.keys(object(data) ? data : {})) {
            if (/^[가-힣a-zA-Z0-9 ·ⅠⅡⅢ()]{1,40}$/.test(s) && /[가-힣]/.test(s) && !/암호|비밀번호|인증|세션|토큰/.test(s)) subjects.add(s);
            else invalid();
          }
        }
        if (!subjects.size) invalid();
        for (const s of subjects) write("모의고사", year, grade, period, sid, absent.has(sid) ? "결시 표시·성적 있음" : "응시",
          s, student._scores?.[s], student[s], student._percentiles?.[s], student._standardScores?.[s], student._total, student._rank, source);
        if (subjects.size) absent.delete(sid);
      } else if (Array.isArray(student.subjects)) {
        for (const row of student.subjects) {
          if (!row?.subject) { invalid(); continue; }
          write("학기 성적", year, grade, period, sid, student.name, row.category, row.subject, row.credit,
            row.raw, row.score, row.subjectAverage, row.achievement, row.grade ?? row.grade5, row.rank, row.classSize, source);
        }
      } else invalid();
    }
    for (const sid of absent) {
      if (sid) write("모의고사", year, grade, period, sid, "결시", null, null, null, null, null, null, null, source);
      else invalid();
    }
  }
}

function recordRows({ label, value, write, invalid }) {
  if (!object(value.students)) return invalid();
  const activities = new Map();
  for (const act of Array.isArray(value.activities) ? value.activities : []) {
    if (act?.id && act.name) activities.set(act.id, act);
  }
  for (const [sid, fields] of Object.entries(value.students)) {
    if (sid === "__cfg") continue;
    if (!sidOf(sid) || !object(fields)) { invalid(); continue; }
    for (const [key, field] of Object.entries(fields)) {
      if (!field?.t) continue;
      if (key === "refl") {
        let reflections;
        try { reflections = JSON.parse(field.t); } catch { invalid(); continue; }
        if (!Array.isArray(reflections)) { invalid(); continue; }
        for (const row of reflections) if (row?.response) write("생기부 행사·소감문", label, sid, row.date, row.activity, row.response);
        continue;
      }
      const memo = key === "memo" || key.startsWith("memo_");
      const part = key.replace(/^memo_/, "");
      const activity = activities.get(part);
      const name = activity?.name ?? (Object.hasOwn(areas, part) ? areas[part] : "");
      if (!name) continue; // 확인 표시·작성 설정·연결 정보 등은 제외한다.
      const kind = memo ? "누가기록" : activity?.removed ? "숨긴 활동" : activity ? "교과 세특" : "학급담임";
      write("생기부", label, sid, kind, name, field.t, field.by, kst(field.at));
    }
  }
}

function summary({ value, label, index, write }) {
  const fields = { students:"학생", subjects:"과목", sessions:"차시", events:"일정", lessons:"수업", items:"항목",
    plans:"계획", groups:"모둠", classes:"학급", records:"기록", rows:"자료", workspaces:"공동본", cohorts:"기수", tasks:"업무" };
  const counts = Object.entries(fields).filter(([k]) => object(value?.[k]) || Array.isArray(value?.[k]))
    .map(([k, name]) => name + " " + size(value[k]) + "건").join(" · ");
  const type = Array.isArray(value) ? "목록" : object(value) ? "묶음" : value == null ? "빈 값" : "단일 설정";
  write("기타 요약", index, label, type, size(value), counts || "상세 내용 제외", kst(value?.updatedAt));
}

const academicKeys = ["kd_roster", "kd_enroll", "kd_tt", "kd_grades_semesters", "kd_grades_mocks"];
const countFiles = row => Array.isArray(row.attachments) ? row.attachments.length : 0;
function exportRows(doc) {
  const { key, value, write, invalid, label, issues } = doc;
  function* objects(list) {
    if (!Array.isArray(list)) { invalid(); return; }
    for (const row of list) {
      if (object(row)) yield row;
      else invalid();
    }
  }
  if (!object(value) && (academicKeys.includes(key) || ["kd_grades_admission_counseling", "kd_grades_counsel_surveys",
    "kd_grades_admission_favorites", "kd_teacher_grade_workspaces"].includes(key) || key.startsWith("kd_addplan_v1:"))) return invalid();
  if (academicKeys.includes(key)) return academicRows(doc);
  if (/^kd_rec_(?:hr|sj)_/.test(key)) return recordRows(doc);
  if (/^kd_rec_(?:refl|events)_/.test(key)) {
    for (const item of objects(value.items)) {
      if (!sidOf(item.sid)) { invalid(); continue; }
      const area = Object.hasOwn(areas, item.area) ? areas[item.area] : item.area;
      write("생기부 행사·소감문", label, sidOf(item.sid), item.date, item.activity ?? area, item.response ?? item.text);
    }
  } else if (key === "kd_grades_admission_counseling") {
    for (const [sid, notes] of Object.entries(value)) {
      if (!sidOf(sid)) { invalid(); continue; }
      for (const note of objects(notes)) write("상담 기록", sid, note.date, note.kind, note.topic, note.text, note.author, note.nextDate, countFiles(note), kst(note.createdAt));
    }
  } else if (key === "kd_grades_counsel_surveys") {
    for (const [sid, entry] of Object.entries(value)) {
      if (!sidOf(sid) || !object(entry?.answers)) { invalid(); continue; }
      for (const [field, title, , group] of SURVEY_FIELDS) {
        const answer = entry.answers[field];
        if (field !== "sid" && field !== "name" && answer != null && answer !== "") write("상담 설문", sid, entry.name, entry.submittedAt, group, title, answer);
      }
    }
  } else if (key === "kd_grades_admission_favorites") {
    for (const [sid, choices] of Object.entries(value)) {
      if (!sidOf(sid)) { invalid(); continue; }
      for (const item of objects(choices)) write("관심 대학", sid, item.university, item.department, item.admissionType ?? item.track, item.region, kst(item.addedAt));
    }
  } else if (key === "kd_teacher_grade_workspaces") {
    for (const item of objects(Object.values(value))) {
      const { year, grade, semester, subject } = workspaceScope(item);
      if (year !== doc.year || !grade || !semester || !subject) { invalid(); continue; }
      write("성적 산출 공동본", year, grade, semester, subject, size(item.written), size(item.performance), kst(item.updatedAt));
    }
    issues.add("과목별 지필·수행 자료 수만 표시");
  } else if (key === "kd_academic_calendar") {
    for (const e of objects(value.events)) write("학사일정", e.date, e.endDate, e.kind, e.label);
  } else if (["kd_notices", "kd_materials", "kd_staff_notices", "kd_site_announcements"].includes(key)) {
    const post = (row, grade, semester) => write("공지·수업 자료", label, grade, semester, row.targetLabel, row.category,
      row.title, row.text ?? row.content, row.teacherName ?? row.author, row.dueDate, countFiles(row), kst(row.updatedAt));
    if (Array.isArray(value)) {
      for (const row of objects(value)) post(row);
    } else if (object(value)) {
      for (const [key, targets] of Object.entries(value)) {
        const term = termInfo(key);
        if (!term || !object(targets)) { invalid(); continue; }
        for (const list of Object.values(targets)) {
          for (const row of objects(list?.text ? [list] : list)) post(row, term[1], term[2]);
        }
      }
    } else invalid();
  } else if (key.startsWith("kd_min_prevent_v1:")) {
    const [, , semester, grade = "g2"] = key.split(":");
    if (!object(value.students) && !object(value.sessions)) return invalid();
    for (const [sid, person] of Object.entries(object(value.students) ? value.students : {})) {
      if (!sidOf(sid)) { invalid(); continue; }
      for (const s of objects(person?.subjects)) write("최성보 이수 현황", +grade[1], +semester, sid, person.name,
        s.subject, s.teacher, s.credit, s.total, s.cur, s.att, s.res);
    }
    for (const [subject, sessions] of Object.entries(object(value.sessions) ? value.sessions : {})) {
      for (const s of objects(sessions)) {
        for (const sid of Object.keys(object(s.attend) ? s.attend : {})) {
          if (!sidOf(sid)) { invalid(); continue; }
          write("예방지도 출석", +grade[1], +semester, subject, sid, s.date, s.to, s.method, attendHours(s, sid));
        }
      }
    }
    issues.add("이수 현황과 입력한 차시별 출석만 표시");
  } else if (key.startsWith("kd_addplan_v1:")) {
    const [, , semester, grade] = key.split(":");
    for (const [subject, plan] of Object.entries(value)) {
      if (subject === "__shared") continue;
      let n = 0;
      for (const row of objects(plan?.rows)) write("추가학습 계획", +grade[1], +semester, subject, plan.credit, ++n,
        row.date, methodLabel(row.method), row.topic, row.teacher);
    }
  } else if (key.startsWith("kd_club_v1:")) {
    for (const s of objects(value.students)) write("동아리", s.grade, s.cls, s.no, s.name, s.club, s.place);
    issues.add("신청 명단만 표시");
  } else if (key.startsWith("kd_volunteer_v1:")) {
    for (const s of objects(value.neis?.rows ?? [])) write("봉사활동", s.grade, s.cls, s.no, s.name, s.start, s.end, s.area, s.place, s.content, s.hours);
    issues.add("나이스 명단만 표시");
  } else if (/^kd_grades_admission(?:_docs)?(?:_grade_\d)?$/.test(key)) {
    const grade = key.match(/_grade_(\d)$/)?.[1];
    const type = grade ? grade + "학년 사본" : "전체본";
    for (const row of objects(value)) {
      if (key.includes("_docs")) write("대입 자료 목록", type, row.targetGrade ?? grade, row.year, row.university, row.campus, row.region,
        row.label, kst(row.updatedAt));
      else write("대입 전형표", type, row.targetGrade ?? grade, row.admissionYear, row.university, row.department, row.track,
        row.requiredSubjects, row.requiredSubjectCount, row.requiredSum, row.reflection);
    }
  } else if (key === "kd_grades_admission_cases") {
    for (const row of objects(value)) write("대입 사례", row.admissionYear, row.university, row.department, row.admissionType,
      row.overallGrade, row.universityGrade, row.finalResult, row.registered);
  } else {
    issues.add("건수 요약만 제공");
    summary(doc);
  }
}

const STOP = Symbol("용량 제한");
const priority = key => {
  if (academicKeys.includes(key) || /^kd_grades_(admission_counseling|counsel_surveys)$|^kd_rec_/.test(key)) return 0;
  if (/^kd_grades_admission/.test(key)) return 2;
  return 1;
};

export function buildBackupWorkbook(XLSX, bundle) {
  if (!XLSX?.utils?.book_new || !XLSX.utils.book_append_sheet || !XLSX.utils.encode_col) throw new Error("엑셀 저장 도구를 불러오지 못했습니다.");
  if (bundle?.site !== "kdtime" || !object(bundle.data) || !Number.isInteger(bundle.year) ||
      bundle.year < FIRST_YEAR || bundle.year > 9999) throw new Error("KDTIME 백업 파일과 학년도를 확인해 주세요.");
  const { year, data } = bundle;
  const keys = Object.keys(data);
  if (!keys.length || (bundle.count != null && keys.length !== bundle.count)) throw new Error("백업 문서 수를 확인해 주세요.");
  if (keys.length > LIMIT.docs) throw new Error("문서가 1만 개를 초과해 엑셀 열람 파일을 만들 수 없습니다.");
  if (keys.some(k => !activeBackupKey(k, year) || data[k] === undefined)) {
    throw new Error("다른 학년도이거나 허용되지 않은 백업 자료가 포함되어 있습니다.");
  }
  const book = XLSX.utils.book_new();
  const sheets = new Map();
  function getSheet(name) {
    if (!sheets.has(name)) sheets.set(name, createSheet(XLSX, name));
    return sheets.get(name);
  }
  const guide = getSheet("백업 안내"), contents = getSheet("자료 색인");
  let cells = 0, chars = 0, limited = 0, summaries = 0, malformed = 0;
  const docs = keys.map(physical => ({ physical, ...storageScope(physical) }))
    .sort((a, b) => priority(a.key) - priority(b.key) || a.key.localeCompare(b.key, "ko"));
  for (const [i, { physical, key, year: scope }] of docs.entries()) {
    const issues = new Set();
    const label = backupLabel(key);
    const value = data[physical];
    const names = new Set();
    let count = 0;
    const invalid = () => issues.add("일부 항목의 형식 확인 필요");
    function write(name, ...row) {
      const table = getSheet(name);
      const values = row.map(v => cell(v, issues));
      const addCells = values.reduce((n, v) => n + (v != null), 0);
      const addChars = values.reduce((n, v) => n + (typeof v === "string" ? v.length : 0), 0);
      if (table.count >= LIMIT.rows || cells + addCells > LIMIT.cells || chars + addChars > LIMIT.chars) {
        issues.add(table.count >= LIMIT.rows ? "시트 행 한도로 생략" : "파일 용량 한도로 생략");
        throw STOP;
      }
      if (!addCells) return invalid();
      table.append(values);
      names.add(name);
      cells += addCells;
      chars += addChars;
      count++;
    }
    try {
      if (value == null || !size(value)) issues.add("빈 자료");
      else exportRows({ key, value, year, index: i + 1, label, write, invalid, issues });
    } catch (error) {
      if (error !== STOP) throw new Error("엑셀 열람 자료를 구성하지 못했습니다. 자료 색인 " + (i+1) + "번의 형식을 확인해 주세요.");
    }
    if (!count && !issues.size) issues.add("표시할 주요 항목 없음");
    const title = cell(label, issues);
    const original = cell(physical, issues);
    if ([...issues].some(x => x.includes("생략"))) limited++;
    if (issues.has("건수 요약만 제공")) summaries++;
    if (issues.has("일부 항목의 형식 확인 필요") || issues.has("지원하지 않는 값 제외")) malformed++;
    contents.append([i+1, scope === null ? "공통" : year + "학년도", title, [...names].join(", ") || "—", count,
      [...issues].join(" · ") || "주요 항목", original]);
  }
  const snap = cell(bundle.snapId, new Set());
  for (const row of [
    ["백업 범위", year + "학년도와 공통 자료  ·  " + keys.length + "개 문서"],
    ["백업 시각 (한국)", kst(bundle.exportedAt) || "시각 정보 없음"],
    ["백업 회차", snap || "회차 정보 없음"],
    ["확인할 사항", "건수 요약 " + summaries + "개  ·  용량 또는 길이 제한 " + limited + "개  ·  형식 확인 " + malformed + "개"],
    ["자료 찾기", "자료 색인에서 시트와 표시 행 수를 확인하세요. 각 시트의 열 제목에서 학번·과목 등을 필터링할 수 있습니다."],
    ["자료 보호", "학생 성적과 상담 내용 등 개인정보가 포함됩니다. 권한이 있는 담당자만 열람하고 안전하게 보관하세요."],
    ["사용 범위", "열람용으로 주요 항목만 담았습니다. 계정·인증 정보, 첨부 원본과 접근 링크는 제외됩니다. 복원에는 원본 백업이 필요합니다."],
    ["성적 읽기", "입학연도가 없는 구형 성적은 추정하지 않습니다. 빈칸과 0점은 구분합니다. 모의고사 총점·석차는 과목별로 반복됩니다."],
    ["사본 구분", "대입 전형표와 자료 목록의 전체본과 학년별 사본은 중복될 수 있습니다. 원본 구분을 선택한 뒤 집계하세요."],
    ["열람 한도", "시트별 5만 행, 전체 본문 75만 셀·1,200만 자, 셀별 3만 자·240줄까지 표시합니다. 생략된 자료는 자료 색인에서 확인하세요."],
    ["긴 문장", "셀을 선택하면 수식 입력줄에서 내용 전체를 볼 수 있습니다. 길이 한도를 넘긴 문장은 끝에 생략 표시가 있습니다."],
  ]) guide.append(row);
  for (const name of Object.keys(HEADERS)) if (sheets.get(name)?.count) sheets.get(name).finish(book);
  return book;
}
