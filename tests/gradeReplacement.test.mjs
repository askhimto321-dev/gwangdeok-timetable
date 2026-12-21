import test from "node:test";
import assert from "node:assert/strict";
import { gradeImpact, gradeUploadPlan } from "../src/gradeReplacement.js";
import { saveShared } from "../src/sharedSave.js";

const data = (...ids) => ({ entryYear:2026, students:Object.fromEntries(ids.map(sid => [sid,{score:0}])) });
const term = "2026:1-1", round = "2026:2-3", other = "2026:1-2";
const original = () => ({
  semesterData:{ [term]:data(20101,20102,20103), [other]:data(20101) },
  mockData:{ [round]:data(20101,20102,20103) },
  admissionRows:[{targetGrade:2,title:"가상 전형"}],
});
const onlyOne = {semesterData:{[term]:data(20101)}};
const both = {...onlyOne,mockData:{[round]:data(20102,20103)}};

test("인원이 같거나 증가해도 새 파일에서 누락된 학번 수와 새 학번 수를 센다",()=>{
  const old = data(20101,20102).students;
  assert.deepEqual(gradeImpact(old,data(20101,20103).students),{before:2,after:2,missing:1,added:1});
  assert.deepEqual(gradeImpact(old,data(20101,20103,20104).students),{before:2,after:3,missing:1,added:2});
  assert.deepEqual(gradeImpact(old,{}),{before:2,after:0,missing:2,added:0});
});

test("통합 업로드에서 학기와 회차별 제외 인원을 함께 표시하고 취소하면 원본을 그대로 둔다",()=>{
  const base=original();
  const plan=gradeUploadPlan(base,both,2027);
  assert.equal(plan.warnings.length,2);
  assert.match(plan.warnings[0],/2026년 입학생.*1학년 1학기.*기존 3명.*반영 후 1명.*2명 제외/);
  assert.match(plan.warnings[1],/2학년 3월 모의고사.*1명 제외/);
  let dialogs=0;
  assert.equal(plan.approvedPatch(base,text=>{
    dialogs++;
    assert.doesNotMatch(text,/2010[123]/);
    assert.match(text,/전체 교체/);
    return false;
  }),null);
  assert.equal(dialogs,1);
  assert.deepEqual(base,original());
  const patch=plan.approvedPatch(base,()=>true);
  assert.deepEqual(Object.keys(patch),["semesterData","mockData"]);
  const next=patch.semesterData(base.semesterData);
  assert.deepEqual(next[term],data(20101));
  assert.equal(next[other],base.semesterData[other]);
  assert.equal(patch.mockData(base.mockData)[round].students[20102].score,0);
  assert.deepEqual(patch.semesterData(next),next);
  assert.deepEqual(base,original());
});

test("미리보기 뒤 같은 학기의 수정·추가·삭제를 화면과 저장 직전에 모두 검사하고 다른 학기는 보존한다",()=>{
  const base=original();
  const plan=gradeUploadPlan(base,onlyOne,2027);
  const patch=plan.approvedPatch(base,()=>true);
  for (const mutation of [
    x=>{x[term].students[20102].score=9;},
    x=>{x[term].students[20104]={score:7};},
    x=>{delete x[term];},
  ]) {
    const current=original();
    mutation(current.semesterData);
    const saved=structuredClone(current);
    assert.throws(()=>plan.approvedPatch(current,()=>true),/미리보기/);
    assert.throws(()=>patch.semesterData(current.semesterData),/미리보기/);
    assert.deepEqual(current,saved);
  }
  const live={...base.semesterData,[other]:data(20104),"2025:1-1":data(30101)};
  assert.deepEqual(patch.semesterData(live),{...live,...onlyOne.semesterData});
});

test("반별 추가와 모의고사 합치기에는 거짓 제외 경고가 없고 원점수 편집 중 변경된 회차는 덮지 않는다",()=>{
  const base=original();
  const merged=data(20101,20102,20103,20104);
  const plan=gradeUploadPlan(base,{semesterData:{[term]:merged},mockData:{[round]:merged}},2027);
  assert.deepEqual(plan.warnings,[]);
  const patch=plan.approvedPatch(base,()=>assert.fail("제외 인원이 없습니다."));
  const live=original();
  live.mockData[round].students[20101].score=100;
  assert.throws(()=>patch.mockData(live.mockData),/미리보기/);
  assert.equal(live.mockData[round].students[20101].score,100);
});

test("입학연도 표기 전 성적이 새 자료에 가려져도 경고하고 다른 입학연도는 혼합하지 않는다",()=>{
  const base={semesterData:{"1-1":data(10101,10102)}};
  const next={semesterData:{[term]:data(10101)}};
  const plan=gradeUploadPlan(base,next,2026);
  assert.match(plan.warnings[0],/1명 제외/);
  const patch=plan.approvedPatch(base,()=>true);
  assert.deepEqual(patch.semesterData(base.semesterData)["1-1"],base.semesterData["1-1"]);
  assert.throws(()=>patch.semesterData({"1-1":data(10101,10103)}),/미리보기/);
  assert.deepEqual(gradeUploadPlan(base,next,2027).warnings,[]);
  assert.deepEqual(gradeUploadPlan(base,{semesterData:{"2025:1-1":{...data(20101),entryYear:2025}}},2026).warnings,[]);
});

test("변경 없는 대입 전형표와 업로드하지 않은 회차는 저장 요청에 포함하지 않는다",()=>{
  const base=original();
  const plan=gradeUploadPlan(base,{...onlyOne,mockData:{},admissionRows:structuredClone(base.admissionRows)},2027);
  assert.deepEqual(Object.keys(plan.approvedPatch(base,()=>true)),["semesterData"]);
  const next=gradeUploadPlan(base,{admissionRows:[{targetGrade:2,title:"다른 전형"}]},2027);
  assert.deepEqual(Object.keys(next.approvedPatch(base)),["admissionRows"]);
  assert.throws(()=>next.approvedPatch({...base,admissionRows:[]}),/전형표/);
});

test("같은 회차가 바뀌어 학기·모의고사 묶음 저장이 중단되면 부분 반영하지 않는다",async()=>{
  const base=original(), live=original();
  const patch=gradeUploadPlan(base,both,2027).approvedPatch(base,()=>true);
  live.mockData[round].students[20101].score=42;
  const snapshot=structuredClone(live);
  const specs=Object.fromEntries(["semesterData","mockData"].map(key=>[key,{key,empty:{},depth:1}]));
  const result=await saveShared({specs,patch,base,update:()=>assert.fail("개별 저장 금지"),updateGroup:async changes=>{
    const values=changes.map(c=>c.updater(live[c.key]));
    changes.forEach((c,i)=>{live[c.key]=values[i];});
    return {ok:true,values};
  }});
  assert.match(result.failed.error,/미리보기/);
  assert.deepEqual(live,snapshot);
});

test("기존 학기의 학생 목록 손상과 입학연도 충돌을 빈 자료로 보고 교체하지 않는다",()=>{
  for (const row of [null,{students:null},{students:[]},{students:""},{...data(20101),entryYear:2025}]) {
    const base={semesterData:{[term]:row}};
    assert.throws(()=>gradeUploadPlan(base,onlyOne,2027),/교체를 중단/);
    assert.equal(base.semesterData[term],row);
  }
});

const student = (...subjects) => ({name:"가상 학생",class:1,number:1,subjects});
const math = {subject:"공통수학1",score:0,grade5:4,achievement:"D",rank:"3(2)",classSize:10};
const english = {subject:"공통영어1",score:80,grade:2};
const semester = record => ({semesterData:{[term]:{entryYear:2026, students:{20101:record}}}});
const mock = record => ({mockData:{[round]:{entryYear:2026, students:{20101:record}}}});

test("같은 학번을 유지해도 과목 교체·0점 누락·석차 누락을 구분하여 확인한다",()=>{
  const base=semester(student(math,english));
  const changed=semester(student({...math,score:null,rank:"-"}, {subject:"공통국어1",score:88}));
  const plan=gradeUploadPlan(base,changed,2027);
  assert.match(plan.warnings.join(" "),/과목 1건.*성적 항목 2개/);
  assert.equal(plan.approvedPatch(base, message=>{
    assert.doesNotMatch(message,/20101|가상 학생/);
    return false;
  }),null);
  assert.deepEqual(base,semester(student(math,english)));
  const revised=semester(student(english,{...math, subject:"공통 수학 1",score:27,grade:3,grade5:null}));
  assert.deepEqual(gradeUploadPlan(base,revised,2027).warnings,[]);
});

test("모의고사 등급만 덮어쓰는 경우 원점수·백분위·기존 등급컷 등의 유실을 알린다",()=>{
  const base=mock({영어:3, 국어:1, _scores:{국어:88,영어:0},_percentiles:{국어:97}});
  base.mockData[round].cuts={국어:[88,80,75]};
  const next=mock({국어:2, _scores:{국어:90}});
  const plan=gradeUploadPlan(base,next,2027);
  assert.match(plan.warnings.join(" "),/성적 항목 3개.*등급컷/);
  assert.equal(plan.approvedPatch(base,()=>false),null);
  const full=structuredClone(base);
  full.mockData[round].students[20101]._scores.영어=25;
  assert.deepEqual(gradeUploadPlan(base,full,2027).warnings,[]);
});

test("이름이 다른 동일 학번과 반·번호 모순, 빈 교체 파일, 중복 과목을 중단한다",()=>{
  const base=semester(student(math));
  for(const [row,pattern] of [
    [{...student(math),name:"다른 학생"}, /이름/],
    [{...student(math),class:2}, /반·번호/],
    [{...student(math),number:2}, /반·번호/],
    [student(math,{...math,subject:"공통 수학1"}), /중복/],
  ]) assert.throws(()=>gradeUploadPlan(base,semester(row),2027),pattern);
  assert.throws(()=>gradeUploadPlan(base,{semesterData:{[term]:data()}},2027),/학생 목록/);
  assert.throws(()=>gradeUploadPlan(base,{semesterData:{[term]:{...data(20101),entryYear:2025}}},2027),/입학연도/);
  assert.deepEqual(gradeUploadPlan(base,semester({...student(math),name:" 가상 학생 ".normalize("NFD")}),2027).warnings,[]);
});

test("학년도 표시가 없는 여러 시트와 제외 경고는 한 번만 확인한다",()=>{
  const base=original();
  const plan=gradeUploadPlan(base,{...both,unmarked:new Set([term,round])},2027);
  let dialogs=0;
  assert.equal(plan.approvedPatch(base,text=>{
    dialogs++;
    assert.match(text,/학년도 표시가 없/);
    assert.match(text,/2027학년도/);
    assert.match(text,/2명 제외/);
    return false;
  }),null);
  assert.equal(dialogs,1);
});

test("반별 일람표·기존 학기 양식·모의고사 원점수에서 중복 학생을 뒤 행으로 대체하지 않는다",async()=>{
  const {parseSemesterSheet}=await import("../src/gradeEngine.js");
  const {parseNeisClassReport}=await import("../src/neisClassReport.js");
  const {parseRawMock}=await import("../src/mockImport.js");
  const a=[20101,2,1,1,"가상",90,90,"A",1,2,99];
  assert.throws(()=>parseSemesterSheet([
    ["학번","학년","학급","번호","이름","과목1"],[null,null,null,null,null,"수학",4],[],a,a.with(0,"20101.0")
  ]),/5행.*중복/);
  const b=[1,"가상",90,91];
  assert.throws(()=>parseNeisClassReport([
    ["전과목 성적 일람표","2학년 1반","1학기"],[null,null,"수학(4)","영어(4)"],
    ["번호","성명","원점수","원점수"],b,b.with(1,"가상2")
  ]),/5행.*중복/);
  const c=[2,1,1,0];
  for(const score of [null,46]){
    assert.throws(()=>parseRawMock([["학년","반","번호","국어점수"],c,c.with(3,score)]),/3행.*중복/);
  }
});

test("같은 학기 통합 양식과 반별 일람표는 일치하는 학번의 더 자세한 성적만 우선한다",async()=>{
  const {assertReportOverlap} = await import("../src/gradeReplacement.js");
  const sheet={20101:student(math)};
  const report={20101:student({...math,score:0,raw:0},english),20102:student(english)};
  assert.doesNotThrow(()=>assertReportOverlap(sheet,report));
  assert.doesNotThrow(()=>assertReportOverlap({},report));
  for (const alt of [student(english),student({...math,score:1}),student({...math,grade5:5}),{...student(math),name:"다른 이름"}]) {
    assert.throws(()=>assertReportOverlap(sheet,{20101:alt}),/일람표/);
  }
});

test("수능·대입 연도만 있는 자료는 현 학년도 표기로 판단하지 않는다",async()=>{
  const {assertGradeYear} = await import("../src/gradeYear.js");
  assert.equal(assertGradeYear("2028학년도 수능 모의평가",2027),false);
  assert.equal(assertGradeYear("2028학년도 대입",2027),false);
  assert.equal(assertGradeYear("2027학년도 성적",2027),true);
  assert.equal(assertGradeYear("학기별 성적",2027),false);
  assert.throws(()=>assertGradeYear("2027학년도 2026학년도",2027),/2026학년도/);
});

test("교체 미리보기에서만 학생별 제외와 항목 유실을 묶어 보여준다",()=>{
  const base=semester(student(math,english));
  base.semesterData[term].students[20102]={name:"예시 학생",class:1,number:2,subjects:[math]};
  const next=semester(student({...math,score:null,rank:"-"}));
  const plan=gradeUploadPlan(base,next,2027);
  const [group]=plan.previewLosses();
  assert.equal(group.label,"2026년 입학생 · 1학년 1학기");
  assert.deepEqual(group.rows.find(r=>r.sid==="20102"),{sid:"20102",name:"예시 학생",reasons:["기존 학생 제외"]});
  assert.deepEqual(group.rows.find(r=>r.sid==="20101"),{sid:"20101",name:"가상 학생",reasons:["공통수학1 성적 항목 2개 삭제","공통영어1 과목 제외"]});
  const privateText=/2010[12]|가상 학생|예시 학생|공통수학1|공통영어1/;
  assert.doesNotMatch(JSON.stringify(plan),privateText);
  assert.equal(plan.approvedPatch(base,text=>{assert.doesNotMatch(text,privateText);return false;}),null);
  assert.deepEqual(gradeUploadPlan(base,base,2027).previewLosses(),[]);
});

test("모의고사 이름 충돌 및 학번과 반·번호가 다른 기존 이름은 추측하지 않는다",()=>{
  const base=mock({name:"가상 학생",_scores:{영어:0}});
  base.mockData[round].students[20102]={name:"예시 학생",class:1,number:3};
  const plan=gradeUploadPlan(base,mock({name:"다른 학생"}),2027);
  const [group]=plan.previewLosses();
  assert.equal(group.rows.length,2);
  assert.ok(group.rows.every(row=>row.name===""));
  assert.deepEqual(group.rows.find(r=>r.sid==="20101").reasons,["성적 항목 1개 삭제"]);
});

test("충돌한 학번은 오류 안내에서만 쓰고 일반 메시지 및 직렬화에는 남기지 않는다",()=>{
  const base=semester(student(math));
  assert.throws(()=>gradeUploadPlan(base,semester({...student(math),class:2}),2027),error=>{
    assert.equal(error.studentId,"20101");
    assert.doesNotMatch(error.message,/20101/);
    assert.doesNotMatch(JSON.stringify(error),/20101/);
    return true;
  });
});
