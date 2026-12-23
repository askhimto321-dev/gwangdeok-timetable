import test from "node:test";
import assert from "node:assert/strict";
import { getDocument, OPS } from "pdfjs-dist/legacy/build/pdf.mjs";
import { blankProjectDocument, projectOutputDocument } from "../src/projectDocuments.js";
import { certificateDefaults } from "../src/serviceForms.js";
import { buildProjectPdf } from "../src/projectPdf.js";
import { photo } from "./projectPhotoFixture.mjs";

const sample={
  year:2027,type:"service",status:"approved",title:"도서관 길잡이",teacherName:"예시교사",
  members:[{sid:"20101",name:"학생가"},{sid:"21011",name:"학생나"}],
  actual:[{date:"2027-04-02",start:"17:00",end:"18:30",place:"학교 도서관",content:"이용 안내문 배포"},
    {date:"2027-04-01",start:"17:00",end:"18:00",place:"학교 본관",content:"지도 작성",absent:["21011"]}],
  result:"길 찾는 시간을 줄임",reflection:"다른 사람의 입장을 생각함",observations:{"20101":"출력제외기록"},
};

async function pages(record,kind,options) {
  const data=new Uint8ClampedArray(144*120*4);
  const canvas={getContext:()=>({
    measureText:c=>({width:/[가-힣]/.test(c)?96:50}),fillText(){},clearRect(){},getImageData:()=>({data}),
  })};
  const document=projectOutputDocument(record,kind,options);
  const pdf=await getDocument({data:buildProjectPdf(document,canvas),isEvalSupported:false}).promise;
  const result=[];
  try {
    for(let i=1;i<=pdf.numPages;i++) {
      const page=await pdf.getPage(i);
      const {items}=await page.getTextContent();
      const lines=new Map();
      for(const {transform:t,width,str} of items) {
        if(!str.trim()) continue;
        assert.ok(t[4]>=44 && t[4]+width<=552 && t[5]>24 && t[5]<810,"A4 인쇄 범위를 넘은 글자 "+str);
        lines.set(t[5],(lines.get(t[5])||"")+str.replace(/\s/g,""));
      }
      const {fnArray,argsArray}=await page.getOperatorList();
      const images=argsArray.filter((_,j)=>fnArray[j]===OPS.paintImageXObject).map(a=>a.slice(1));
      result.push({images,lines:[...lines.values()],text:items.map(i=>i.str).join("").replace(/\s/g,"")});
    }
  } finally { await pdf.destroy(); }
  return result;
}

test("프봉 운영 보고서 PDF에 학생, 실적 순서, 사진 세 칸과 설명 및 소감을 한 쪽에 표시한다",async()=>{
  const photos=[photo(8,6,"조사"),photo(6,8,"지도 완성"),photo(8,4,"전시")];
  const result=await pages({...sample,photos,photoCount:3},"report");
  assert.equal(result.length,1);
  const {text,images}=result[0];
  assert.match(text,/서식3-2.*학생주도프로젝트봉사활동운영보고서.*도서관길잡이.*20101학생가.*21011학생나/);
  assert.match(text,/총\(2시간30분\).*학교본관.*지도작성.*학교도서관.*이용안내문배포.*조사.*지도완성.*전시/);
  assert.match(text,/실천결과.*길찾는시간을줄임.*실천후느낀점.*다른사람의입장을생각함/);
  assert.doesNotMatch(text,/출력제외기록|불참학번/);
  assert.deepEqual(images,[[8,6],[6,8],[8,4]]);
});

test("긴 프봉 보고서의 사진 여섯 장과 설명이 본문 및 여러 쪽의 소감 사이에 남는다",async()=>{
  const photos=Array.from({length:6},(_,i)=>photo(8,5,"설명"+(i+1)+"가".repeat(76)));
  const actual=[{...sample.actual[0],content:"첫활동\n".repeat(150)+"활동끝"}];
  const result=await pages({...sample,preview:true,photos,photoCount:6,actual,reflection:"소감\n".repeat(130)+"소감끝"},"report");
  assert.ok(result.length>4);
  let n=0;
  for(const {text,images} of result) {
    assert.match(text,/연습용/);
    assert.ok(images.length%3===0);
    for(const _ of images) assert.ok(text.includes("설명"+(++n)));
  }
  const all=result.map(p=>p.text).join("");
  assert.equal(n,6);
  assert.equal(all.match(/첫활동/g)?.length,150);
  assert.equal(all.match(/소감/g)?.length,131);
  assert.match(all,/활동끝.*설명1.*설명6.*소감끝/);
});

test("단체봉사 확인서 PDF는 입력한 개인별 시간과 15명씩 두 단의 명단, 쪽별 날인란을 제공한다",async()=>{
  const members=Array.from({length:31},(_,i)=>({sid:String(20101+i),name:"모의"+(i+1)+"번"}));
  const p={...sample,members,actual:[{...sample.actual[0],end:"19:00"}]};
  const {options}=certificateDefaults(p);
  options.area="환경보호활동";
  options.minutes["20101"]=90;
  options.minutes["20116"]=60;
  const result=await pages(p,"certificate",options);
  assert.equal(result.length,2);
  for(const {text} of result) {
    assert.match(text,/학교교육계획에의한단체봉사활동실시확인서.*환경보호활동\(○\).*봉사활동참여자명단/);
    assert.match(text,/인정시간.*예시교사\(인\).*광덕고등학교장\(직인\)/);
    assert.doesNotMatch(text,/출력제외기록|느낀점|관찰/);
  }
  assert.match(result[0].text,/모의1번1시간30분162116모의16번1시간2212모의2번/);
  assert.match(result[0].text,/모의15번.*모의30번/);
  assert.doesNotMatch(result[0].text,/모의31번|이하여백/);
  assert.match(result[1].text,/모의31번.*이하여백/);
});

test("여덟 줄의 활동 내용을 입력해도 두 단의 인정 시간과 분 단위 값은 한 줄에 놓인다",async()=>{
  const {options}=certificateDefaults(sample);
  options.area="캠페인활동";
  options.content=Array.from({length:8},(_,i)=>"활동 "+(i+1)+"회 도서관 안내문 배포").join("\n");
  const result=await pages({...sample,preview:true},"certificate",options);
  assert.equal(result.length,1);
  const {text,lines}=result[0];
  assert.equal(lines.filter(line=>line.includes("도서관안내문배포")).length,8);
  assert.ok(lines.includes("순서학년반번호성명인정시간".repeat(2)));
  assert.ok(lines.some(line=>line.includes("2시간30분")));
  assert.match(text,/학생가2시간30분/);
  assert.equal(text.match(/이하여백/g)?.length,1);
  assert.match(text,/학생나1시간30분.*이하여백.*직인/);
});

test("보고서 8회차 일지와 사진, 소감은 한 장에 배치하고 참여자 학번과 성명을 붙여서 넘긴다",async()=>{
  const actual=Array.from({length:8},(_,i)=>({...sample.actual[0],date:"2027-04-0"+(i+1)}));
  const members=Array.from({length:9},(_,i)=>({sid:String(20101+i),name:"학생예시"+(i+1)}));
  const photos=[photo(4,6,"시작"),photo(6,4,"진행"),photo(8,4,"완료")];
  const result=await pages({...sample,actual,members,photos,photoCount:3},"report");
  assert.equal(result.length,1);
  const {text,lines,images}=result[0];
  for(const m of members) assert.ok(lines.some(line=>line.includes(m.sid+m.name)));
  assert.equal(text.match(/장소:학교도서관-이용안내문배포/g)?.length,8);
  assert.equal(images.length,3);
  assert.match(text,/완료.*실천후느낀점/);
});

test("두 학교 서식의 빈 PDF는 각각 한 장이며 원본 사례와 선택한 프로젝트를 넣지 않는다",async()=>{
  for(const kind of ["report","certificate"]) {
    const result=await pages({...sample,...blankProjectDocument("service",2027)},kind);
    assert.equal(result.length,1);
    const {text}=result[0];
    assert.doesNotMatch(text,/2025년|도서관길잡이|학생가|학생나|예시교사|출력제외기록|이하여백/);
    if(kind==="report")assert.equal(text.match(/활동사진/g)?.length,3);
    else assert.match(text,/봉사활동참여자명단.*직인/);
  }
});

test("긴 이름과 여러 줄의 활동 내용이 있는 확인서에서도 0분은 제외하고 각 학생을 한 번만 표에 넣는다",async()=>{
  const members=Array.from({length:30},(_,i)=>({sid:String(20101+i),
    name:(i===0?"제외대상":"긴이름"+String(i).padStart(2,"0"))+"가".repeat(30)}));
  const record={...sample,members,preview:true};
  const {options}=certificateDefaults(record);
  options.area="이웃돕기활동";
  options.minutes["20101"]=0;
  options.content="도서관 이용 안내문을 제작하고 안내판을 설치함. ".repeat(30)+"완료";
  const result=await pages(record,"certificate",options);
  assert.ok(result.length>=2);
  assert.ok(result.every(page=>page.text.includes("연습용")));
  const all=result.map(r=>r.text).join("");
  assert.doesNotMatch(all,/제외대상/);
  assert.match(all,/총29명.*완료.*광덕고등학교장\(직인\)/);
  for(let n=1;n<30;n++) assert.equal(all.split("긴이름"+String(n).padStart(2,"0")).length-1,n===1?2:1);
});

test("프봉 계획서 PDF는 10차시까지 학교 양식처럼 한 장에 담고, 넘치면 빠짐없이 다음 장에 잇는다",async()=>{
  const plan=n=>Array.from({length:n},(_,i)=>({date:"2027-04-"+String(i+1).padStart(2,"0"),
    start:"16:30",end:"17:30",place:"학교 도서관",content:"차시내용"+String(i+1).padStart(2,"0")}));
  const record={...sample,status:"planned",planArea:"캠페인활동",purpose:"처음 책을 빌리는 어려움을 줄이고자 한다.",
    method:"자주 받는 질문을 모아 그림 안내서를 만든다.",expected:"스스로 책을 빌리고 반납할 수 있다."};
  const one=await pages({...record,plan:plan(10)},"plan");
  assert.equal(one.length,1);
  assert.match(one[0].text,/활동목적.*운영방법.*기대효과.*차시내용10.*광덕고등학교장귀하/);
  const many=await pages({...record,plan:plan(24)},"plan");
  assert.ok(many.length>1);
  const all=many.map(page=>page.text).join("");
  for(const {content} of plan(24)) assert.equal(all.split(content).length-1,1);
});
