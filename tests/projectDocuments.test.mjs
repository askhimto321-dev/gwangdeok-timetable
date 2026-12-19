import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { projectDocument, projectPrintHtml } from "../src/projectDocuments.js";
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
  assert.match(doc.banner,/연습용/);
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
