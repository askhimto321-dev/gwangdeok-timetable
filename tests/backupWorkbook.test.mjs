import test from "node:test";
import assert from "node:assert/strict";
import XLSX from "xlsx-js-style";
import * as Reader from "xlsx";
import { buildBackupWorkbook } from "../src/backupWorkbook.js";

const bundle = (data, year = 2026) => ({
  site: "kdtime", year, exportedAt: year + "-03-01T16:30:00.000Z", snapId: "mock-snapshot-01", data,
  count: Object.keys(data).length,
});
const read = (book, name) => Reader.utils.sheet_to_json(book.Sheets[name], { defval: null });
const open = data => {
  const book = buildBackupWorkbook(XLSX, data);
  const bytes = XLSX.write(book, { type: "buffer", bookType: "xlsx", compression: true, cellStyles: true });
  return Reader.read(bytes, { type: "buffer", cellFormula: true });
};

test("학년도별 실제 키와 공통 자료만 허용하고, 개수나 허용 목록이 맞지 않으면 중단한다", () => {
  const input = bundle({
    kd_y2027__kd_roster: { "1-sem1": { "10101": { name: "가상학생", class: 1, number: 1 } } },
    "kd_rec_hr_v1:2027:1-1": {},
    kd_staff_notices: [],
  }, 2027);
  const book = open(input);
  const index = read(book, "자료 색인");
  assert.equal(index.length, 3);
  assert.equal(index.find(x => x.범위 === "공통")["원본 문서 키"], "kd_staff_notices");
  assert.equal(index.find(x => x.업무 === "학생 명단").범위, "2027학년도");
  assert.equal(read(book, "백업 안내")[1]["KDTIME 관리자용 자료 열람"], "2027-03-02 01:30:00");
  for (const key of ["kd_roster", "kd_y2028__kd_enroll", "kd_rec_hr_v1:2026:1-1", "kd_accounts",
    "kd_auth_session", "kd_unknown", "kd_roster__chunk__abc", "kd_y2027__kd_staff_notices"]) {
    const other = bundle({ ...input.data, [key]: { name: "노출 금지" } }, 2027);
    assert.throws(() => buildBackupWorkbook(XLSX, other), /허용되지/);
  }
  for (const bad of [{ site: "타사이트" }, { year: 2025 }, { year: "2027" }, { data: [] }, { count: 1 }, { data: {}, count: 0 }])
    assert.throws(() => buildBackupWorkbook(XLSX, { ...input, ...bad }), /백업/);
  assert.throws(() => buildBackupWorkbook(null, input), /엑셀/);
});

test("저장한 xlsx를 다시 열어 학기와 입학연도, 학번 앞자리, 0점·빈칸 및 결시를 구분한다", () => {
  const input = bundle({
    kd_roster: { "1-sem1": { "00101": { name: "학생가", class: 1, number: 1, gender: "여" } } },
    kd_enroll: { "1-1": { "00101": [{ subject: "기하", group: "A", hostClass: 3 }, "체육"] } },
    kd_tt: { "1-sem1": { 1: { 월: ["사회", null, "과학"], 화: [null, "국어"] } } },
    kd_grades_semesters: {
      "2026:1-1": { students: { "00101": { name: "학생가", subjects: [
        { subject: "국어", score: 0, grade5: 5, category: "국어", credit: 3, raw: 0, achievement: "E", rank: "5(2)", classSize: 7 },
        { subject: "기하", score: null, grade: 2 },
      ] } } },
      "1-2": { students: { "00101": { name: "학생나", subjects: [{ subject: "영어", score: 90 }] } } },
    },
    kd_grades_mocks: { "2026:1-3": { students: {
      "00101": { 국어: 9, _scores: { 국어: 0, 생명과학: 17 }, _percentiles: { 국어: 0 }, _standardScores: { 국어: 42 }, _total: 17, _rank: 2 },
    }, absent: ["00102"] } },
  });
  const before = structuredClone(input);
  const book = open(input);
  assert.deepEqual(input, before);
  assert.equal(book.Sheets["학생 명단"].C2.t, "s");
  assert.equal(book.Sheets["학생 명단"].C2.v, "00101");
  assert.equal(book.Sheets["학생 명단"]["!autofilter"].ref, "A1:G2");
  assert.deepEqual(read(book, "수강 명단").map(r => [r.학기, r.학번, r.과목, r.분반]), [[1, "00101", "기하", "A"], [1, "00101", "체육", null]]);
  assert.equal(read(book, "시간표")[1].화, "국어");
  const grades = read(book, "학기 성적");
  assert.deepEqual(grades.map(r => [r.입학연도, r.학기, r.이름, r.원점수, r.석차등급, r["원본 구분"]]), [
    [2026, 1, "학생가", 0, 5, "입학연도별"], [2026, 1, "학생가", null, 2, "입학연도별"], [null, 2, "학생나", 90, null, "구형"],
  ]);
  assert.equal(grades[0].석차, "5(2)");
  const [korean, science, absent] = read(book, "모의고사");
  assert.deepEqual([korean.월, korean.원점수, korean.등급, korean.백분위, korean.표준점수], [3, 0, 9, 0, 42]);
  assert.deepEqual([science.과목, science.원점수, science.등급], ["생명과학", 17, null]);
  assert.deepEqual([absent.학번, absent["응시 상태"], absent.원점수], ["00102", "결시", null]);
});

test("담임·교과 생기부와 소감문, 상담 및 설문은 학생별 업무명과 실제 저장 내용을 분리한다", () => {
  const book = open(bundle({
    "kd_rec_hr_v1:2026:2-1": { students: { "20101": { autonomy: { t: "탐구 활동", by: "교사" }, memo_behavior: { t: "공동 활동" }, ok: { t: "비표시" } } } },
    "kd_rec_sj_v1:2026:2-sem1-과학-A": {
      activities: [{ id: "a1", name: "관찰" }],
      students: { "20101": { a1: { t: "관찰 기록" }, refl: { t: JSON.stringify([{ activity: "실험", response: "실험 소감" }]) } } },
    },
    kd_rec_events_v1_2026_2: { items: [{ sid: "20101", text: "행사 기록", area: "career" }] },
    "kd_rec_refl_v1:2026:2-1": { items: [{ sid: "20101", activity: "박람회", response: "활동 성찰" }] },
    kd_grades_admission_counseling: { "20101": [{ date: "2026-03-12", author: "교사", kind: "학생 상담", text: "진로 계획", attachments: [{}] }] },
    kd_grades_counsel_surveys: { "20101": { answers: { readiness: "고민 중", interests: "환경" } } },
  }));
  const rows = read(book, "생기부");
  assert.equal(rows.length, 3);
  assert.equal(rows.find(x => x["영역·활동"] === "관찰").내용, "관찰 기록");
  assert.equal(rows.find(x => x.구분 === "누가기록")["영역·활동"], "행동특성 및 종합의견");
  assert.deepEqual(read(book, "생기부 행사·소감문").map(x => x.내용).sort(), ["실험 소감", "활동 성찰", "행사 기록"].sort());
  const note = read(book, "상담 기록")[0];
  assert.deepEqual([note.학번, note["상담 내용"], note["첨부 수"]], ["20101", "진로 계획", 1]);
  assert.deepEqual(read(book, "상담 설문").map(r => r.답변), ["고민 중", "환경"]);
});

test("임의 필드·접근 링크·비밀값은 제외하고 제어문자 및 수식처럼 보이는 입력을 문자열로 저장한다", () => {
  const secret = "HIDDEN-SECRET";
  const link = "https://example.invalid/" + secret;
  const hostile = { t: "s", v: secret, f: "CMD()", l: { Target: link } };
  const input = bundle({
    kd_grades_admission_docs: [{ university: "모의대", label: "교과", storagePath: secret, url: link, dataKey: secret, fileName: secret }],
    kd_grades_admission_counseling: { "20101": [
      ...["=1+1", " \t+123", "-3*3", "\n@SUM(1,1)"].map(text => ({ text, attachments: [{ url: link }] })),
      { text: "상담 후 " + link, author: "\0가상\ud800\b교사", secret }, { text: "password=" + secret }, { text: hostile }, { text: "b0".repeat(32) },
    ] },
    kd_grades_mocks: { "2-3": { students: { "20101": { 국어: 3, password: secret, _scores: { apiKey: secret } } } } },
    kd_quick_links_default: [{ label: secret, href: link }],
    kd_meta: { token: secret, nested: { url: link, secret } },
  });
  const book = open(input);
  const raw = JSON.stringify(book.Sheets);
  for (const text of [secret, "https://", "example.invalid", "CMD()", "password=", "b0".repeat(32)]) assert.ok(!raw.includes(text));
  for (const sheet of Object.values(book.Sheets)) for (const [id, cell] of Object.entries(sheet)) {
    if (id.startsWith("!")) continue;
    assert.equal(cell.f, undefined);
    assert.equal(cell.l, undefined);
  }
  const rows = read(book, "상담 기록");
  assert.ok(rows.slice(0,4).every(x => x["상담 내용"].startsWith("'")));
  assert.equal(rows[4].작성자, "가상교사");
  assert.equal(read(book, "기타 요약").length, 2);
});

test("긴 셀, 형식 오류 및 빈 문서는 색인에 표시하고 나머지 업무는 그대로 열 수 있다", () => {
  const book = open(bundle({
    kd_grades_admission_counseling: { "10101": [{ text: "가".repeat(40000) }, { text: "줄\n".repeat(300) }] },
    kd_roster: { "1-sem1": { "10101": null, "10102": { name: "가상" } } },
    kd_grades_semesters: { "2026:1-1": { students: { "10101": { subjects: null } } } },
    kd_staff_notices: [],
    kd_academic_calendar: { events: [{ date: "2026-03-03", label: "개학" }] },
  }));
  const byKey = Object.fromEntries(read(book, "자료 색인").map(row => [row["원본 문서 키"], row["표시 범위와 주의사항"]]));
  assert.match(byKey.kd_grades_admission_counseling, /생략/);
  assert.match(byKey.kd_roster, /형식/);
  assert.match(byKey.kd_grades_semesters, /형식/);
  assert.match(byKey.kd_staff_notices, /빈 자료/);
  assert.ok(read(book, "상담 기록").every(x => x["상담 내용"].length <= 30000 && x["상담 내용"].endsWith("(이하 생략)")));
  assert.equal(read(book, "학생 명단")[0].이름, "가상");
  assert.equal(read(book, "학사일정")[0].일정, "개학");
});

test("시트 행 제한에 도달해도 생략 기록과 다음 문서의 색인이 남는다", () => {
  const items = Array(50001).fill({ label: "시험" });
  const book = buildBackupWorkbook(XLSX, bundle({ kd_academic_calendar: { events: items }, kd_staff_notices: [{ title: "정상" }] }));
  assert.equal(book.Sheets["학사일정"]["!ref"], "A1:D50001");
  const index = read(book, "자료 색인");
  assert.equal(index.length, 2);
  assert.match(index.find(x => x.업무 === "학사일정")["표시 범위와 주의사항"], /행 한도/);
  assert.equal(read(book, "공지·수업 자료")[0].제목, "정상");
});

test("성적 공동본·추가학습·출결·동아리·봉사·대입 자료의 업무별 열과 사본 구분을 검증한다", () => {
  const secret = "출력금지";
  const book = open(bundle({
    kd_teacher_grade_workspaces: {
      a: { written: [{ grade: 1, semester: "sem2", year: 2026, subject: "국어", data: secret }], performance: [] },
      b: { grade: 2, semester: 1, year: 2025, subject: secret },
    },
    "kd_addplan_v1:2026:1:g2": { 국어: { credit: 3, rows: [{ method: "online", topic: "읽기", link: secret }] } },
    "kd_min_prevent_v1:2026:1": {
      students: { "20101": { name: "모의", subjects: [{ subject: "국어", cur: 7, att: 7, res: 0 }] } },
      sessions: { 국어: [{ date: "2026-03-04", hours: 2, attend: { "20101": true, "20102": 1 } }] },
    },
    "kd_club_v1:2026": { students: [{ grade: 2, cls: 1, no: 1, name: "모의", club: "문학" }] },
    "kd_volunteer_v1:2026": { forms: [{ file: secret }], neis: { rows: [{ grade: 2, content: "도서 정리", hours: 3 }] } },
    kd_grades_admission_favorites: { "20101": [{ university: "가상대", department: "국문학", admissionType: "학교추천" }] },
    kd_grades_admission: [{ university: "가상대", targetGrade: 2, requiredSum: 5 }],
    kd_grades_admission_grade_2: [{ university: "가상대", targetGrade: 2, requiredSum: 5 }],
    kd_grades_admission_cases: [{ university: "가상대", admissionYear: 2025, finalResult: "합격" }],
    kd_notices: { "1-sem1": { homeroom: [{ title: "준비물", text: "도서", links: [secret] }] } },
  }));
  assert.ok(!JSON.stringify(book.Sheets).includes(secret));
  assert.equal(read(book, "성적 산출 공동본")[0]["지필 자료 수"], 1);
  assert.equal(read(book, "추가학습 계획")[0]["지도 방법"], "온라인 콘텐츠 수강");
  assert.equal(read(book, "최성보 이수 현황")[0]["결과 시수"], 0);
  assert.deepEqual(read(book, "예방지도 출석").map(x => x["인정 시수"]), [2, 1]);
  assert.equal(read(book, "동아리")[0].동아리, "문학");
  assert.equal(read(book, "봉사활동")[0].시간, 3);
  assert.equal(read(book, "관심 대학")[0].전형, "학교추천");
  assert.deepEqual(read(book, "대입 전형표").map(x => x["원본 구분"]), ["전체본", "2학년 사본"]);
  assert.equal(read(book, "대입 사례")[0]["최종 결과"], "합격");
  assert.equal(read(book, "공지·수업 자료")[0].내용, "도서");
});
