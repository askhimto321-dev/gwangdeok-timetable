import test from "node:test";
import assert from "node:assert/strict";
import { projectOutputDocument, projectPrintHtml } from "../src/projectDocuments.js";
import { formSheets } from "../src/projectSheets.js";
import { paraText } from "../src/formSheet.js";

const members=n=>Array.from({length:n},(_,i)=>({sid:String(30101+i),name:"예시"+(i+1)}));
const slot=(date,extra)=>({date,start:"16:30",end:"20:00",place:"과학실",content:"자료 측정",absent:[],...extra});
const p={type:"research",year:2027,title:"교실 공기",teacherName:"예시교사",status:"approved",members:members(3),
  purpose:"농도 변화를 확인한다.",method:"",expected:"",result:"변화율을 비교함",reflection:"",
  plan:[slot("2027-04-07"),slot("2027-04-14")],actual:[slot("2027-04-14",{absent:["30103"]}),slot("2027-04-07")],
  reflections:{30101:"첫 소감",30102:"둘째 소감",30103:"미이수 소감"},observations:{30101:"관찰 메모"},records:{30101:"생기부 문구"}};
const words=(project,kind)=>formSheets(projectOutputDocument(project,kind)).map(sheet=>
  sheet.rows.map(row=>row.cells.map(c=>c.content.map(paraText).join("\n"))));

test("출석부는 날짜순 회차와 불참, 시간계와 이수 여부를 학교 양식 칸에 적는다",()=>{
  const [rows]=words(p,"attendance");
  assert.deepEqual(rows.find(r=>r[0]==="날짜").slice(1,4),["4/7","4/14",""]);
  assert.equal(rows.find(r=>r[0]==="시간")[1],"16:30\n~20:00");
  const row=sid=>rows.find(r=>r[1]===sid);
  assert.deepEqual(row("30101").slice(4,7).concat(row("30101").slice(-2)),["","","","7시간","O"]);
  assert.deepEqual(row("30103").slice(4,6).concat(row("30103").slice(-2)),["","불참","3시간 30분","X"]);
  assert.doesNotMatch(JSON.stringify(rows),/관찰 메모|생기부 문구/);
});

test("활동 전 출석부는 계획한 날짜로 뽑고 시간계와 이수 여부는 비워 둔다",()=>{
  const [rows]=words({...p,status:"planned",actual:[]},"attendance");
  assert.deepEqual(rows.find(r=>r[0]==="날짜").slice(1,3),["4/7","4/14"]);
  assert.deepEqual(rows.find(r=>r[1]==="30101").slice(-2),["",""]);
});

test("출석부는 10회차 또는 15명을 넘으면 같은 머리줄로 다음 장을 만든다",()=>{
  const actual=Array.from({length:12},(_,i)=>slot("2027-04-"+String(i+1).padStart(2,"0")));
  const sheets=words({...p,members:members(17),actual},"attendance");
  assert.equal(sheets.length,4);
  assert.ok(sheets.every(rows=>rows.some(r=>r.includes("학생 주도성 프로젝트 활동 출석부"))));
  assert.deepEqual(sheets.at(-1).find(r=>r[0]==="날짜").slice(1,4),["4/11","4/12",""]);
  for(const m of members(17))assert.equal(sheets.filter(rows=>rows.some(r=>r[1]===m.sid)).length,2);
});

test("최종 보고서에는 이수한 학생과 소감만 싣고 교사용 기록과 생기부 문구는 싣지 않는다",()=>{
  const [rows]=words(p,"report"), text=JSON.stringify(rows);
  assert.match(text,/4월 7일 16:30~20:00\(총 3시간 30분\).*4월 14일/);
  assert.match(text,/30101 예시1.*첫 소감.*30102 예시2.*둘째 소감/);
  assert.doesNotMatch(text,/30103|미이수 소감|관찰 메모|생기부 문구|봉사/);
  const three=words({...p,members:members(4)},"report")[0];
  assert.ok(three.some(r=>r.includes("30104")) && three.some(r=>r.includes("이하여백")));
  assert.match(projectPrintHtml(projectOutputDocument(p,"report")),/함초롬바탕/);
});

test("빈 출석부와 최종 보고서에는 현재 프로젝트의 내용이 남지 않는다",()=>{
  for(const kind of ["attendance","report"])
    assert.doesNotMatch(JSON.stringify(words({...p,blank:true},kind)),/교실 공기|예시|과학실|소감"|4\/7|4월/);
});
