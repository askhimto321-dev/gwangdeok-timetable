import test from "node:test";
import assert from "node:assert/strict";
import { computeAllGroupAverages } from "../src/gradeEngine.js";
import { defaultReportSections, reportPrintTargets } from "../src/studentReportRoster.js";
import { reportMinimumRules, resolveMinimumMode, DEFAULT_REPORT_METHOD, hasReportMockGrades, initialReportOptions, filterReportSubjects, hasReportTable, isReportArtPE,
  reportBetaMissing, statisticalReportGroups } from "../src/studentReportPrint.js";

const keys = ["1-1", "1-2", "2-1", "2-2", "3-1", "3-2"];
const gradeRow = (subject, category, grade, credit = 1) => ({subject, category, grade, credit});
const sports = gradeRow("스포츠 과학", "과학", 1, 4);
const math = gradeRow("대수", "수학", 2, 3);
const language = gradeRow("일본어 회화", "제2외국어/한문", 4);
function fixture(terms, gradeSystem = 5) {
  const subjectLists = keys.map((_, i) => terms[i] || null);
  return {
    gradeSystem, entryYear:2025, subjectLists, hasAnyGrades:true, hasMock:true,
    semesterRecords:subjectLists.map(subjects => subjects && {subjects}),
    availableSemesters:keys.filter((key,i) => subjectLists[i]),
    groups:computeAllGroupAverages(subjectLists, gradeSystem),
  };
}

test("예체능은 교과 분류·정식 과목명·학기별 약칭으로 구분한다", () => {
  for (const subject of ["스포츠 문화","운동과 건강","스포츠 과학","스문","미창22","음악 연주와 창작","미술 감상과 비평","체육1","연극","무용"]) {
    assert.ok(isReportArtPE({subject, category:"기타"},"2-2",2025),subject);
  }
  assert.ok(isReportArtPE({subject:"합창",category:"예술(음악/미술)"},"2-2",2025));
  for (const subject of ["일본어 회화","중국어 회화","문학 감상과 비평","진로와 직업","보건","기하","통합과학2"]) {
    assert.equal(isReportArtPE({subject},"2-2",2025),false,subject);
  }
});

test("제외 후 내신 표·가중 평균·학기 범위만 바뀌고 원본은 유지된다", () => {
  const original = fixture([[math, language, sports], [sports], null, [language]]);
  const saved = structuredClone(original);
  const filtered = filterReportSubjects(original, keys);
  assert.deepEqual(original, saved);
  assert.equal(filtered.removed,2);
  assert.deepEqual(filtered.availableSemesters,["1-1","2-2"]);
  assert.deepEqual(filtered.semesterRecords[0].subjects,[math,language]);
  assert.deepEqual(filtered.groups.전과목.perSemester5,[2.5,null,null,4,null,null]);
  assert.equal(filtered.groups.전과목.avg5,3.25);
  assert.equal(filtered.groups.과학.avg5,null);
  assert.equal(filtered.hasMock,true);
  assert.equal(filterReportSubjects(filtered, keys),filtered);
});

test("9등급제 학생은 제외한 뒤에도 원래 9등급을 사용한다", () => {
  const profile = fixture([[sports, gradeRow("영어","영어",8)]],9);
  const filtered = filterReportSubjects(profile, keys);
  assert.equal(filtered.groups.전과목.avg9,8);
  assert.equal(filtered.groups.전과목.avg5,null);
});

test("예체능만 있는 학생은 모의고사 선택과 응시 여부에 따라 반 인쇄에 포함된다", () => {
  const mock = filterReportSubjects(fixture([[sports]]),keys);
  const empty = {...mock,hasMock:false};
  assert.equal(mock.hasAnyGrades,false);
  assert.deepEqual(reportPrintTargets([mock,empty], defaultReportSections),{included:[mock], excluded:[empty]});
  assert.deepEqual(reportPrintTargets([mock],{mock:false,mockChart:false}).included,[]);
});

test("기본값은 통계 Beta이며 누적 평균을 네 통계표 기준별로 한 번만 환산한다", () => {
  assert.equal(DEFAULT_REPORT_METHOD,"statistical");
  const source = fixture([[math],[language]]).groups;
  const table = {conversions:[2,3,4].map(n => [n,0,"",n*n/2,"",n+1,"",n+2,"",n+3])};
  assert.equal(hasReportTable(table),true);
  for (const [column,expected] of Object.entries({전교과:4.5,국수영사과:4,국수영과:5,국수영사:6})) {
    const groups = statisticalReportGroups(source, table, column);
    assert.equal(groups.전과목.avg9,expected);
    assert.equal(groups.전과목.avg5,3);
    assert.equal(reportBetaMissing(groups),false);
    assert.equal(groups.전과목.perSemester9[3],null);
  }
  assert.equal(source.전과목.avg9,5);
});

test("통계표가 비었거나 잘못된 경우와 실제 인쇄하는 교과의 환산 누락을 감지한다", () => {
  for (const conversions of [undefined, [], {}, [null], [[true]], [[0]], [[6]], [[2],[1]]]) {
    assert.equal(hasReportTable({conversions}),false);
  }
  const source = fixture([[math,language]]).groups;
  const partial = statisticalReportGroups(source, {conversions:[[2,0,"",null],[2.5,0,"",4]]}, "전교과");
  assert.equal(reportBetaMissing(partial,["전과목"]),false);
  assert.equal(reportBetaMissing(partial,["전과목","수학"]),true);
  assert.equal(reportBetaMissing(partial),true);
  assert.equal(partial.수학.avg9,null);
});

test("개인·반 인쇄를 다시 열면 예체능 제외·통계 Beta와 모든 인쇄 항목이 선택된다", () => {
  const first = initialReportOptions("국수영과");
  assert.equal(first.betaGroup, "국수영과");
  first.excludeArts = false;
  first.trend = false;
  first.grade9Method = "legacy";
  const next = initialReportOptions();
  assert.deepEqual(next, {
    ...defaultReportSections, grade9Method:"statistical", betaGroup:"전교과", paper:"A4", excludeArts:true, minimumMode:"auto",
  });
  assert.equal(next.trend,true);
});

test("최근 등급 요약은 빈 회차와 원점수만 있는 회차를 건너뛰고 부분 응시는 유지한다", () => {
  for (const result of [null, {}, {국어:null}, {국어:"-"}, {_scores:{영어:88}}, {수학:0}, {수학:true}, {수학:10}]) {
    assert.equal(hasReportMockGrades(result),false);
  }
  assert.equal(hasReportMockGrades({국어:"2", 한국사:1}),true);
  assert.equal(hasReportMockGrades({통합사회:9}),true);
});

test("충족표 자동 기준은 인쇄할 전교과 9등급 평균 3.00에서 나뉜다", () => {
  for (const value of [1, 1.99, 2, 2.99]) assert.equal(resolveMinimumMode("auto",value),"advanced");
  for (const value of [3, 3.01, 9, null, undefined, NaN, 0]) assert.equal(resolveMinimumMode("auto",value),"standard");
  for (const mode of ["advanced","standard"]) {
    for (const value of [2.99, 3, null]) assert.equal(resolveMinimumMode(mode,value),mode);
  }
  assert.deepEqual(reportMinimumRules("advanced").map(x=>x.limits), [[4,5,6],[6,7,8],[8,9,10]]);
  assert.deepEqual(reportMinimumRules("standard").map(x=>x.limits), [[6,7,8,9,10],[9,10,11],[11,12]]);
});

test("5등급 평균이 같아도 선택한 환산 결과로 기준을 정한다", () => {
  const source = computeAllGroupAverages([[gradeRow("공통수학1","수학",2)]],5);
  const converted = statisticalReportGroups(source,{conversions:[[2,0,"",2.99]]},"전교과");
  assert.equal(resolveMinimumMode("auto",source.전과목.avg9),"standard");
  assert.equal(resolveMinimumMode("auto",converted.전과목.avg9),"advanced");
  assert.equal(converted.전과목.avg5, 2);
});
