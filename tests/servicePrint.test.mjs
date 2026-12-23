import test from "node:test";
import assert from "node:assert/strict";
import { projectOutputDocument, projectPrintHtml } from "../src/projectDocuments.js";
import { certificateDefaults } from "../src/serviceForms.js";
import { photo } from "./projectPhotoFixture.mjs";

const p={
  type:"service",year:2027,title:"학교 <도서관> & 안내",status:"approved",teacherName:"예시교사",
  members:Array.from({length:31},(_,i)=>({sid:String(10101+i),name:"예시학생"+(i+1)})),
  actual:[{date:"2027-04-10",start:"14:00",end:"16:30",place:"교내",content:"<script>자료 정리</script>"}],
  result:"자료 배포",reflection:"느낀 점 공유",observations:{"10101":"내부 기록"},
};
const rowsOf=doc=>doc.match(/<tr[^>]*>.*?<\/tr>/gs).map(row=>row.match(/<t[hd][^>]*>.*?<\/t[hd]>/gs).map(c=>c.replace(/<\/p><p/g,"\n<p").replace(/<[^>]+>/g,"")));
const html=(record,kind,opts)=>projectPrintHtml(projectOutputDocument(record,kind,opts));

test("프봉 인쇄는 서식3-2 순서와 글꼴에 맞춰 사진과 설명을 세 칸씩 묶는다",()=>{
  const photos=[photo(8,5,"정리 <1>"),photo(5,8,"소개"),photo(8,8,"질문"),photo(8,5,"마지막")];
  const report=html({...p,photos,photoCount:photos.length},"report");
  assert.doesNotMatch(report,/<script>|내부 기록/);
  assert.match(report,/\(서식3-2\).*프로젝트명.*학교 &lt;도서관&gt; &amp; 안내.*인적사항.*10131 예시학생31.*활동 기간.*2시간 30분.*교내.*&lt;script&gt;/s);
  assert.equal(report.match(/\d{5} 예시학생\d+/g).length,31);
  assert.doesNotMatch(report.slice(report.indexOf("<body")),/14:00|16:30/);
  assert.match(report,/함초롬돋움/);
  const groups=report.match(/<tr[^>]*>.*?<\/tr>/gs);
  const first=groups.findIndex(row=>row.includes("<img "));
  assert.deepEqual([0,2].map(i=>groups[first+i].match(/<img /g).length),[3,1]);
  assert.match(groups[first+1],/정리 &lt;1&gt;.*소개.*질문/s);
  assert.match(groups.slice(first+3).join(""),/마지막.*실천 결과.*자료 배포.*실천 후 느낀점.*느낀 점 공유/s);
});

test("단체봉사 확인서 인쇄는 15명씩 두 단으로 배치하고 31번째부터 날짜와 날인란까지 반복한다",()=>{
  const opts={...certificateDefaults(p).options,area:"환경보호활동",date:"2027-04-11"};
  opts.minutes["10101"]=60;
  const doc=html(p,"certificate",opts);
  assert.doesNotMatch(doc,/내부 기록|느낀 점 공유/);
  const groups=doc.split('<section class="sheet"').slice(1);
  assert.equal(groups.length,2);
  for(const group of groups) {
    assert.equal(rowsOf(group).filter(row=>row.length===12 && /^\d+$/.test(row[0])).length,15);
    assert.equal(rowsOf(group).find(row=>row[0]==="순서").filter(v=>v==="인정시간").length,2);
    assert.match(group,/환경보호활동 \( ○ \).*봉사활동 참여자 명단.*2027년 4월 11일.*예시교사.*\(직인\)/s);
  }
  assert.deepEqual(rowsOf(groups[0]).find(row=>row[0]==="1"),
    ["1","1","1","1","예시학생1","1시간","16","1","1","16","예시학생16","2시간 30분"]);
  assert.doesNotMatch(groups[0],/예시학생31/);
  assert.equal(rowsOf(groups[1]).find(row=>row[0]==="1" || row[0]==="31")[4],"예시학생31");
  assert.deepEqual(rowsOf(doc).filter(row=>row.slice(1,5).join("")==="이하여백").map(row=>row[0]),["32"]);
});

test("빈 양식 인쇄 시 학생 자료·사진·활동 내용을 모두 비운다",()=>{
  const blank={...p,blank:true,photos:[photo(8,6,"숨김")],photoCount:1};
  for(const kind of ["certificate","report"]) {
    const doc=html(blank,kind);
    assert.doesNotMatch(doc,/예시학생|예시교사|교내|자료 배포|느낀 점 공유|숨김|data:image|>여<|○ \)/);
    if(kind==="report"){
      const words=rowsOf(doc).flat().join("\n");
      assert.equal(words.match(/활동 사진/g).length,3);
      assert.equal(words.match(/• 장소:/g).length,3);
      assert.equal(words.match(/• 내용/g).length,3);
    }
  }
});

test("장소와 활동 내용의 여러 줄을 유지하고 명단이 꽉 차면 여백 문구를 생략한다",()=>{
  const opts={...certificateDefaults(p).options,area:"캠페인활동",place:"교실, 공원",content:"자료 수집\n안내문 배포"};
  const doc=html({...p,members:p.members.slice(0,30)},"certificate",opts);
  assert.match(doc,/활동 장소.*교실, 공원.*활동 내용.*자료 수집<\/p>.*안내문 배포/s);
  assert.ok(!rowsOf(doc).some(row=>row.slice(1,5).join("")==="이하여백"));
});
