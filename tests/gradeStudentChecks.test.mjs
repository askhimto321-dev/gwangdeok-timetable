import test from "node:test";
import assert from "node:assert/strict";
import { gradeStudentChecks } from "../src/gradeStudentChecks.js";

const student = (sid, values = {}) => ({ sid, name: "가상 학생", classNumber: 4, areaScores: {},
  writtenScores: { a: 0, b: 100 }, ...values });
const first = { id: "a", title: "1차", maxScore: 100, students: { 20401: {}, 20402: {} } };
const second = { id: "b", title: "2차", maxScore: 100, students: { 20401: {}, 20402: {} } };
const defaults = { grade: 2, semester: "sem2", subject: "기하", written: [first, second], performance: [], areas: [],
  rows: [student("20401"), student("20402")] };
const check = (extra = {}) => gradeStudentChecks({ ...defaults, ...extra });

test("서로 다른 학번이 빠져 인원은 같아도 평가별 원인을 알려주고 한 명은 한 줄로 모은다", () => {
  const rows = [student("20401", { writtenScores: { a: null, b: 105 } }), student("20402", { name: "", writtenScores: { a: 0 } })];
  const input = { rows, written: [{ ...first, students: { 20401: {status:"인정결시"}, 20402: {} } }, { ...second, students: { 20401: {} } }] };
  const before = structuredClone(input);
  const list = check(input);
  assert.deepEqual(list.map(r => r.sid), ["20401", "20402"]);
  assert.deepEqual(list[0].issues.map(i => i.kind), ["missing", "range"]);
  assert.equal(list[0].issues[0].reason, "인정결");
  assert.deepEqual(list[1].issues.map(i => i.kind), ["identity", "roster"]);
  assert.equal(list[1].issues[1].label, "2차");
  assert.deepEqual(input, before);
});

test("유효한 0점과 인정점, 반영비율 설정 중이거나 예정 평가만 남은 경우는 학생 오류가 아니다", () => {
  assert.deepEqual(check(), []);
  assert.deepEqual(check({ rows:[student("20401", {complete:false, pendingAssessments:["3차 미등록"]})],
    written:[{...first,students:{}},second], overrides:{20401:{writtenScores:{a:0},recognized:{a:true}}} }), []);
});

test("전출 후 학기말만 제외하면 이미 응시한 지필 배점은 계속 점검한다", () => {
  const rows = ["20401","20402"].map(sid => student(sid, {excluded:true,enrollmentStatus:"transferred",writtenScores:{a:-1}}));
  const list = check({rows,overrides:{20401:{excludeScope:"final"},20402:{excludeScope:"all"}}});
  assert.deepEqual(list[0].issues.map(i=>i.kind),["excluded","range"]);
  assert.deepEqual(list[1].issues.map(i=>i.kind),["excluded"]);
});

test("누락된 수행 영역과 미등록 반을 구분하고 0점은 제외한다", () => {
  const rows = [student("20401",{areaScores:{x:0,y:21,z:null}}),student("20501",{classNumber:5})];
  const list = check({rows,areas:["x","y","z"].map(id=>({id,name:id,maxScore:20})),
    performance:[{classes:[4],students:{20401:{}}}]});
  assert.deepEqual(list[0].issues.map(i=>i.kind),["range","missing"]);
  assert.deepEqual(list[1].issues.map(i=>i.kind),["waiting"]);
});

test("분할 시험에서 논술형 전체가 아직 없어도 개인 결시로 처리하지 않고 객관식 초과만 알린다",()=>{
  const split = {...first,split:{mcMax:80,essayMax:20},essayPending:true,
    parts:{mc:{students:{20401:{score:83},20402:{score:70}}}}};
  const rows = ["20401","20402"].map(sid=>student(sid,{writtenScores:{a:split.parts.mc.students[sid].score}}));
  const list=check({rows,written:[split]});
  assert.equal(list.length,1);
  assert.match(list[0].issues[0].label,/객관식/);
  assert.deepEqual(check({rows, written:[split],overrides:{20401:{writtenScores:{a:83}}}}),[]);
});

test("수강 대조는 같은 과목·학기·학년의 명시된 수강 기록만 사용한다",()=>{
  const course={subject:"기하",semesterKey:"2-2",enrollmentStatus:"enrolled"};
  const list=check({enrollments:{20403:[course,course],20404:[{...course,subject:"기하Ⅱ"}],
    20405:[{...course,semesterKey:"2-1"}], 20406:[{...course,timetableKind:"fixed"}], 10407:[course],20408:[]}});
  assert.deepEqual(list.map(row=>row.sid),["20403"]);
  assert.equal(list[0].editable,false);
  assert.deepEqual(check({rows:[],enrollments:{20403:[course]}}),[]);
});

test("중복 학번과 식별 불가한 원본 칸에는 추정 이름과 수정 버튼을 연결하지 않는다",()=>{
  const list=check({uploads:[{sid:"20401",ambiguous:true,reason:"중복",cells:"C1, C2"},{sid:"",reason:"번호 오류",cells:"A1",ambiguous:true}]});
  assert.ok(list.every(row=>!row.name && !row.editable));
  assert.equal(list.length,2);
  assert.equal(list[1].issues[0].reason,"C1, C2");
});

test("인정결과 일반 결시, 오기입을 구별하고 인정점을 반영하면 경고를 지운다", () => {
  for (const [status, expected] of [["인정결", "인정결"],["출석 인정 결석","인정결"],["미인정결시","결시"],["결시","결시"],["85점","점수 형식 확인"]]) {
    const written = [{ ...first, students: { 20401: { status } } }];
    const rows = [student("20401", { writtenScores:{ a:null } })];
    assert.equal(check({rows, written})[0].issues[0].reason, expected);
    assert.deepEqual(check({rows:[student("20401")], written, overrides:{20401:{writtenScores:{a:0},recognized:{a:true}}}}),[]);
  }
});
