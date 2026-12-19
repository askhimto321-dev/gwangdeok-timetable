import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { blankProjectDocument, projectDocument, projectPrintHtml } from "../src/projectDocuments.js";
import { buildProjectPdf } from "../src/projectPdf.js";
import { buildProjectHwpx } from "../src/projectHwpx.js";
import { unzip } from "../src/addPlanHwpx.js";

const template = await readFile(new URL("../public/forms/addplan-template.hwpx",import.meta.url));
const lesson = {date:"2027-04-08",start:"16:30",end:"17:30",place:"도서관",content:"설문 분석"};
const sample = {
  year:2027,type:"service",title:"학교 주변 <관찰> & 기록",teacherName:"담당자",status:"approved",
  members:[{sid:"10101",name:"대표 학생"},{sid:"20907",name:"참여 학생"}],
  purpose:"활동 목적 작성",method:"진행 방법",expected:"기대하는 변화",plan:[lesson],
  result:"자료 배포",reflection:"느낀 점 작성",observations:{"10101":"관찰한 내용","30201":"다른 학생"},
  actual:[{...lesson,date:"2027-04-09",end:"18:30",absent:["20907"]},lesson],
};
const decode = bytes=>new TextDecoder().decode(bytes);

test("프봉·학주프의 계획서와 보고서, 프봉 확인서는 지정한 대표와 부대표를 구분한다",async()=>{
  const members=[...sample.members,{sid:"20105",name:"가상 부대표"}];
  for(const type of ["service","research"]) {
    const p={...sample,type,members,deputySid:"20105"};
    for(const kind of type==="service"?["plan","report","certificate"]:["plan","report"]) {
      const doc=projectDocument(p,kind);
      const list=doc.blocks.find(b=>b.label.includes("인적사항"));
      assert.deepEqual(list.rows.map(r=>r.slice(0,2)),[["대표","10101"],["참여","20907"],["부대표","20105"]]);
      const xml=await unzip(await buildProjectHwpx(template,doc));
      assert.match(decode(xml.find(e=>e.name==="Contents/section0.xml").bytes),/>부대표<.*>20105</s);
      assert.match(projectPrintHtml(doc),/<td>부대표<\/td><td>20105<\/td>/);
    }
  }
  assert.doesNotMatch(projectPrintHtml(projectDocument(sample,"plan")),/부대표/);
});

test("2026학년도 참여 명단은 준비용 계획서에만 구학번과 역할을 표시한다",()=>{
  const p={...sample,status:"draft",members:[],previousMembers:sample.members,deputySid:"20907"};
  const doc=projectDocument(p,"plan");
  assert.match(doc.banner,/초안 · 2026학년도 명단/);
  assert.equal(doc.blocks[0].rows[0][2],"2명");
  const list=doc.blocks.find(b=>b.label.includes("인적사항"));
  assert.equal(list.headers[1],"2026학년도 학번");
  assert.deepEqual(list.rows[1],["부대표","20907","2학년 9반 7번","참여 학생"]);
  for(const current of [{...p,status:"approved",members:[{sid:"20304",name:"새 학생"}]},{...p,year:2028},{...p,blank:true}]) {
    assert.doesNotMatch(projectPrintHtml(projectDocument(current,"plan")),/2026학년도|20907|대표 학생|부대표/);
  }
  assert.doesNotMatch(projectPrintHtml(projectDocument({...p,actual:[]},"report")),/2026학년도|20907|대표 학생|부대표/);
  assert.throws(()=>projectDocument(p,"certificate"),/심의/);
});

test("프봉 빈 계획서에만 활동 8행을 제공하고 작성본에는 입력한 회차만 표시한다",async()=>{
  const schedule=doc=>doc.blocks.find(b=>b.label.startsWith("활동 계획") || b.label.startsWith("활동 내용"));
  const doc=projectDocument(blankProjectDocument("service"),"plan");
  assert.equal(schedule(doc).rows.length,8);
  assert.equal(schedule(projectDocument(blankProjectDocument("research"),"plan")).rows.length,4);
  assert.equal(schedule(projectDocument(blankProjectDocument("service"),"report")).rows.length,4);
  assert.equal(schedule(projectDocument(sample,"plan")).rows.length,1);
  const xml=await unzip(await buildProjectHwpx(template,doc));
  assert.match(decode(xml.find(e=>e.name==="Contents/section0.xml").bytes),/rowCnt="9"/);
});

test("계획·보고·확인서가 회차와 불참 내역에 맞춰 개인별 시수를 표시한다",()=>{
  const before = structuredClone(sample);
  const plan = projectDocument(sample,"plan");
  assert.equal(plan.blocks[0].rows[0].at(-1),"1시간");
  assert.doesNotMatch(projectPrintHtml(plan),/자료 배포|느낀 점 작성|관찰한 내용/);
  const report = projectDocument(sample,"report");
  const schedule = report.blocks.find(b=>b.label.startsWith("활동 내용"));
  assert.match(schedule.label,/2027.04.08 ~ 2027.04.09/);
  assert.equal(schedule.rows[1].at(-1),"20907");
  assert.equal(report.blocks[0].rows[0].at(-1),"3시간");
  const members = report.blocks.find(b=>b.label.includes("인적사항"));
  assert.deepEqual(members.rows.map(row=>row.slice(-2)),[["2회","3시간"],["1회","1시간"]]);
  assert.equal(members.rows[1][2],"2학년 9반 7번");
  assert.match(projectPrintHtml(report),/느낀 점 작성.*관찰한 내용/);
  assert.doesNotMatch(projectPrintHtml(report),/다른 학생/);
  const cert = projectPrintHtml(projectDocument(sample,"certificate"));
  assert.match(cert,/봉사 인정/);
  assert.doesNotMatch(cert,/자료 배포|느낀 점 작성|관찰한 내용/);
  assert.deepEqual(sample,before);
});

test("승인된 프봉에만 확인서를 허용하고 학주프 문서는 참여 시간으로 표시한다",()=>{
  for (const override of [{status:"reviewed"},{type:"research"},{actual:[]},{members:[]}])
    assert.throws(()=>projectDocument({...sample,...override},"certificate"),/확인서/);
  const doc = projectDocument({...sample,type:"research",preview:true},"report");
  assert.match(doc.banner,/연습용.*실적 확정/);
  assert.doesNotMatch(doc.banner,/심의/);
  assert.match(projectDocument({...sample,type:"research",status:"reviewed"},"report").banner,/확정 전/);
  assert.match(projectDocument(sample,"report").banner,/심의 완료/);
  assert.match(projectPrintHtml(doc),/참여 시간/);
  assert.doesNotMatch(projectPrintHtml(doc),/봉사 인정/);
  assert.match(doc.notice,/봉사시간에 포함되지 않습니다/);
});

test("긴 회차와 여러 줄을 빠짐없이 출력하고 서식 원문의 미리보기·메모·작성자를 제외한다",async()=>{
  const end = "마지막 회차";
  const text = '</td><script>alert("시험")</script>\r\n두 번째 줄\u0000';
  const doc = projectDocument({...sample,teacherName:text,
    actual:[...Array(55).fill(lesson),{...lesson,content:end}],reflection:"관찰".repeat(2000)+"\n끝"},"report");
  const html = projectPrintHtml(doc);
  assert.doesNotMatch(html,/<script|\u0000/);
  assert.ok(html.includes("관찰".repeat(2000)+"\n끝"));
  const bytes = await buildProjectHwpx(template,doc);
  const entries = await unzip(bytes);
  assert.equal(entries[0].name,"mimetype");
  assert.equal(decode(entries[0].bytes),"application/hwp+zip");
  assert.ok(!entries.some(e=>e.name.endsWith(".png")));
  const get = name=>decode(entries.find(e=>e.name===name).bytes);
  assert.doesNotMatch(get("Contents/content.hpf"),/creator|lastsaveby/);
  const body = get("Contents/section0.xml");
  assert.doesNotMatch(body,/<script|\u0000|fieldBegin|추가학습/);
  assert.match(body,/rowCnt="57"/);
  assert.match(body,/&lt;관찰&gt; &amp; 기록/);
  assert.ok([html,body].every(s=>s.includes(end) && s.includes("두 번째 줄")));
  assert.ok(body.includes("관찰".repeat(2000)) && body.includes("끝"));
  for (const block of doc.blocks.filter(b=>b.headers)) {
    assert.equal(block.widths.reduce((n,x)=>n+x,0),100);
    assert.ok(block.rows.every(row=>row.length===block.headers.length));
  }
});

test("다섯 빈 양식의 인쇄·한글 파일은 선택 프로젝트와 연습 자료를 가져오지 않는다",async()=>{
  for(const type of ["service","research"]) for(const kind of ["plan","report","certificate"]) {
    const input={...sample,preview:true,...blankProjectDocument(type)};
    if(type==="research" && kind==="certificate") {
      assert.throws(()=>projectDocument(input,kind),/확인서/);
      continue;
    }
    const doc=projectDocument(input,kind);
    assert.match(doc.filename,/2027_빈 양식/);
    assert.ok(doc.blocks.filter(b=>b.headers).every(b=>b.rows.every(r=>r.every(c=>c===""))));
    const files=await unzip(await buildProjectHwpx(template,doc));
    const body=decode(files.find(e=>e.name==="Contents/section0.xml").bytes);
    for(const content of [body,projectPrintHtml(doc)]) {
      assert.doesNotMatch(content,/심의 완료|연습용|신청 철회|대표 학생|참여 학생<|10101|학교 주변|0시간|미정|0명|담당자|자료 배포/);
      assert.ok(content.includes(doc.title) && content.includes("참여 학생 인적사항"));
      if(kind==="report") assert.match(content,/학생별 관찰 기록/);
    }
  }
});

test("직접 생성한 PDF에서 한글·불참 시간·연습용 표기와 여러 쪽에 걸친 긴 셀을 읽을 수 있다",async()=>{
  const {getDocument}=await import("pdfjs-dist/legacy/build/pdf.mjs");
  const data=new Uint8ClampedArray(144*120*4);
  const canvas={getContext:()=>({measureText:()=>({width:96}),fillText(){},clearRect(){},getImageData:()=>({data})})};
  const letters=Array.from({length:270},(_,i)=>String.fromCharCode(44032+i)).join("");
  const doc=projectDocument({...sample,preview:true,deputySid:"20907",result:letters,
    actual:[sample.actual[0],{...lesson,content:"교내 활동 조사 ".repeat(170)+"최종 정리"}]},"report");
  const pdf=await getDocument({data:buildProjectPdf(doc,canvas),isEvalSupported:false}).promise;
  try {
    assert.ok(pdf.numPages>1);
    let all="";
    for(let n=1;n<=pdf.numPages;n++) {
      const page=await pdf.getPage(n);
      assert.deepEqual(page.view,[0,0,595.28,841.89]);
      const text=(await page.getTextContent()).items.map(v=>v.str).join("").replace(/\s/g,"");
      assert.match(text,/연습용/);
      all+=text;
    }
    assert.match(all,/최종정리/);
    assert.match(all,/부대표209072학년9반7번참여학생1회1시간/);
    for(const char of letters) assert.ok(all.includes(char));
  } finally { await pdf.destroy(); }
});

test("명단 등록 전 저장한 계획서에는 초안 표시를 남기고 확인서를 발행할 수 없다",()=>{
  const p={year:2027,type:"service",title:"숲 기록",status:"draft",members:[],plan:[],purpose:"학교 숲을 기록한다."};
  const result=projectDocument(p,"plan");
  assert.match(result.banner,/초안 · 명단 등록 전/);
  assert.match(result.filename,/^초안_/);
  assert.ok(result.blocks.some(b=>b.text===p.purpose));
  assert.throws(()=>projectDocument(p,"certificate"),/심의/);
});
