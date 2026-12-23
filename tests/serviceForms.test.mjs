import assert from "node:assert/strict";
import test from "node:test";
import { certificateAvailable, certificateDefaults, serviceForm } from "../src/serviceForms.js";
import { projectOutputDocument, projectPrintHtml } from "../src/projectDocuments.js";
import { readFile } from "node:fs/promises";
import { buildProjectHwpx } from "../src/projectHwpx.js";
import { unzip } from "../src/addPlanHwpx.js";

const row={date:"2027-04-20",start:"16:30",end:"17:30",place:"도서관",content:"도서 분류"};
const p={type:"service",status:"approved",title:"독서 봉사",year:2027,teacherName:"예시교사",
  members:[{sid:"10902",name:"가상 학생 가"},{sid:"21010",name:"가상 학생 나"}],plan:[{...row,end:"18:00"}],
  actual:[{...row,date:"2027-05-26",absent:["10902"]},row],
  result:"실천",reflection:"함께 정리함",observations:{"10902":"교사용 메모"}};
const settings=()=>({...certificateDefaults(p).options,date:"2027-05-27",area:"환경보호활동"});

test("참여 시간과 계획 상한을 대조하고 명단·출결·실적을 변경하지 않는다",()=>{
  const original=structuredClone(p);
  const opts=settings();
  assert.deepEqual(opts.minutes,{"10902":60,"21010":90});
  opts.minutes["10902"]=0;
  const doc=projectOutputDocument(p,"certificate",opts);
  const f=doc.serviceForm;
  assert.equal(f.rows.length,30);
  assert.deepEqual(f.rows[0],["1","2","10","10","가상 학생 나","1시간 30분"]);
  assert.match(f.people,/2학년 10반.*가상 학생 나.*총 1명/);
  assert.match(f.period,/4월 20일 ~ 2027년 5월 26일/);
  assert.match(f.area,/환경보호활동 \( ○ \)/);
  assert.doesNotMatch(projectPrintHtml(doc),/교사용 메모|가상 학생 가/);
  assert.deepEqual(p,original);
});

test("분 단위 초과·빈 명단·날짜 오류·미선택 영역과 구학번을 차단한다",()=>{
  for(const value of [61,60.5,-1,NaN,undefined,"30"]){
    assert.throws(()=>serviceForm(p,"certificate",{...settings(),minutes:{"10902":value,"21010":10}}),/인정 시간/);
  }
  for(const patch of [{area:""},{date:"2027-02-30"},{date:"2027-04-20"},{minutes:{"10902":0,"21010":0}}])
    assert.throws(()=>serviceForm(p,"certificate",{...settings(),...patch}));
  assert.throws(()=>serviceForm({...p,previousMembers:p.members},"certificate",settings()));
});

test("검토용 확인서는 문구·파일명으로 구분하고 날인 칸은 확정본에만 넣는다",async()=>{
  const pending={...p,status:"reportSubmitted"};
  assert.throws(()=>projectOutputDocument(pending,"certificate",settings()),/심의/);
  const opts={...settings(),review:true};
  const draft=projectOutputDocument(pending,"certificate",opts);
  assert.match(draft.filename,/^검토용_/);
  const template=await readFile(new URL("../public/forms/addplan-template.hwpx",import.meta.url));
  const xml=await unzip(await buildProjectHwpx(template,draft));
  const section=new TextDecoder().decode(xml.find(e=>e.name==="Contents/section0.xml").bytes);
  for(const s of [section,projectPrintHtml(draft)]){
    assert.match(s,/심의 전 검토용/);
    assert.doesNotMatch(s,/직인|사실과 틀림없음/);
  }
  assert.match(projectPrintHtml(projectOutputDocument(p,"certificate",settings())),/직인/);
  for(const patch of [{status:"draft"},{type:"research"},{status:"withdrawn"},{status:"planReturned"},{members:[]},{actual:[]}]){
    assert.equal(certificateAvailable({...pending,...patch}),false);
    assert.throws(()=>projectOutputDocument({...pending,...patch},"certificate",opts));
  }
});

test("프봉 보고서는 원본처럼 시각 없이 날짜와 총 시간만, 실제 기록만 날짜순으로 출력하고 교사용 메모를 제외한다",()=>{
  const f=projectOutputDocument(p,"report");
  assert.match(f.serviceForm.period,/4월 20일 ~ 2027년 5월 26일 \( 2 \)일간, +총 \( 2 \)시간/);
  assert.deepEqual(f.serviceForm.activities.map(a=>a.date),["2027년 4월 20일","2027년 5월 26일"]);
  assert.doesNotMatch(JSON.stringify(f),/교사용 메모/);
  assert.throws(()=>projectOutputDocument({...p,photoCount:1},"report"),/사진/);
  assert.equal(projectOutputDocument({...p,type:"research"},"report").serviceForm.kind,"research-report");
  assert.equal(projectOutputDocument({...p,type:"research"},"plan").serviceForm,undefined);
});

test("프봉 계획서는 학교 양식처럼 인적사항 10칸과 차시 10줄을 두고 넘치는 만큼만 늘린다",()=>{
  const f=projectOutputDocument({...p,planArea:"환경보호활동",purpose:"안내",method:"",expected:"이용 증가"},"plan").serviceForm;
  assert.equal(f.people.length,10);
  assert.equal(f.sessions.length,10);
  assert.deepEqual(f.people[0].slice(0,3),["1","10902","가상 학생 가"]);
  assert.deepEqual(f.sessions[0],["1","4/20","환경보호활동","도서 분류","광덕고","도서관"]);
  assert.deepEqual(f.sessions[9],["10","","","","",""]);
  assert.match(f.period,/2027년 4월 20일부터 2027년 4월 20일까지 \( 1 \)일간/);
  assert.deepEqual(f.goals.map(([name])=>name),["활동 목적","기대 효과"]);
  const many=projectOutputDocument({...p,members:Array.from({length:11},(_,i)=>({sid:String(10101+i),name:"참여자"+i})),
    plan:Array.from({length:12},(_,i)=>({...row,date:"2027-05-"+String(i+1).padStart(2,"0")}))},"plan").serviceForm;
  assert.equal(many.people.length,12);
  assert.equal(many.sessions.length,12);
});

test("빈 계획서와 날짜를 덜 적은 초안도 학교 양식으로 나온다",()=>{
  const blank=projectOutputDocument({...p,blank:true},"plan").serviceForm;
  assert.doesNotMatch(JSON.stringify(blank),/가상 학생|독서 봉사|예시교사|도서관/);
  assert.match(blank.period,/2027년 +월 +일부터/);
  const draft=projectOutputDocument({...p,status:"draft",plan:[{...row,date:"",start:"",end:""}]},"plan").serviceForm;
  assert.equal(draft.mark,"초안");
  assert.equal(draft.sessions[0][1],"");
});
