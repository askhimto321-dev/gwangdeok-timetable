import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import test from "node:test";
import {unzip} from "../src/addPlanHwpx.js";
import {projectOutputDocument} from "../src/projectDocuments.js";
import {buildProjectHwpx} from "../src/projectHwpx.js";
import {certificateDefaults} from "../src/serviceForms.js";
import {photo} from "./projectPhotoFixture.mjs";

const template=await readFile(new URL("../public/forms/addplan-template.hwpx",import.meta.url));
const sample={
  type:"service",year:2027,title:"가상 <길잡이> & 기록",status:"approved",teacherName:"가상교사",
  members:Array.from({length:32},(_,i)=>({sid:String(10101+i),name:"예시"+(i+1)})),
  actual:[{date:"2027-05-20",start:"13:30",end:"16:30",place:"도서관",content:"책 소개\n자료 조사"}],
  result:"자료 배부",reflection:"모두의 소감",observations:{"10101":"교사용 관찰 기록"},
};
const rows=table=>table.match(/<hp:tr>.*?<\/hp:tr>/gs);
const cells=row=>row.match(/<hp:tc\b.*?<\/hp:tc>/gs);
const texts=row=>cells(row).map(c=>[...c.matchAll(/<hp:t>(.*?)<\/hp:t>/gs)].map(m=>m[1]).join(""));
async function documentOf(p,kind,options) {
  const doc=projectOutputDocument(p,kind,options);
  const files=await unzip(await buildProjectHwpx(template,doc));
  const read=name=>new TextDecoder().decode(files.find(f=>f.name==="Contents/"+name).bytes);
  const body=read("section0.xml"), header=read("header.xml");
  assert.doesNotMatch(body,/교사용 관찰 기록|홍길동|2025년|undefined|NaN/);
  assert.ok(read("content.hpf").includes(doc.serviceForm.title));
  const borders=header.match(/<hh:borderFill /g).length;
  assert.equal(borders,+header.match(/<hh:borderFills itemCnt="(\d+)"/)[1]);
  for(const [,ref] of body.matchAll(/borderFillIDRef="(\d+)"/g)) assert.ok(+ref>0 && +ref<=borders);
  const tables=body.match(/<hp:tbl\b.*?<\/hp:tbl>/gs);
  for(const table of tables) {
    const [,n,m]=table.match(/rowCnt="(\d+)" colCnt="(\d+)"/);
    const grid=Array.from({length:+n},()=>Array(+m).fill(0));
    const [,w,h]=table.match(/<hp:sz width="(\d+)".*?height="(\d+)"/);
    const widths=Array(+n).fill(0),heights=Array(+m).fill(0);
    assert.equal(rows(table).length,+n);
    for(const c of cells(table)){
      const [,x,y,a,b,cw,ch]=c.match(/colAddr="(\d+)" rowAddr="(\d+)"\/><hp:cellSpan colSpan="(\d+)" rowSpan="(\d+)"\/><hp:cellSz width="(\d+)" height="(\d+)"/).map(Number);
      for(let r=y;r<y+b;r++) {
        widths[r]+=cw;
        for(let k=x;k<x+a;k++) grid[r][k]++;
      }
      for(let k=x;k<x+a;k++) heights[k]+=ch;
    }
    assert.ok(grid.flat().every(value=>value===1));
    assert.ok(widths.every(value=>value===+w));
    assert.ok(heights.every(value=>value===+h));
  }
  return {body,tables};
}

test("프봉 서식3-2의 병합 셀과 사진 3열 및 설명을 유지하고 4번째부터 사진 행을 늘린다",async()=>{
  const photos=[photo(8,6,"장소 & 안내"),photo(3,8,"게시"),photo(8,5,"정리"),photo(8,3,"<마지막>")];
  const {body,tables}=await documentOf({...sample,photos,preview:true},"report");
  assert.equal(tables.length,1);
  assert.match(body,/\(서식3-2\).*연습용.*가상 &lt;길잡이&gt; &amp; 기록.*10132 예시32.*도서관.*책 소개.*자료 조사/s);
  const tr=rows(tables[0]);
  assert.equal(tr.length,10);
  assert.match(tr[2],/인적사항/);
  assert.doesNotMatch(tr[2],/\d{5} *<\/hp:t>/);
  assert.match(tr[3],/rowSpan="6"/);
  assert.equal(tr[5].match(/<hp:pic /g).length,3);
  assert.deepEqual(texts(tr[6]),["장소 &amp; 안내","게시","정리"]);
  assert.match(tr[7],/binaryItemIDRef="image4"/);
  assert.match(tr[8],/&lt;마지막&gt;/);
  assert.match(tr[9],/실천 결과.*자료 배부.*실천 후 느낀점.*모두의 소감/s);
  for(const [,w,h] of body.matchAll(/<hp:pic .*?<hp:sz width="(\d+)".*?height="(\d+)"/gs)) {
    assert.ok(+w<13866 && +h<10313);
  }
});

test("프봉 한글 확인서 두 단의 명단과 인정시간, 확인일 및 날인 칸을 30명 단위로 출력한다",async()=>{
  const opts=certificateDefaults(sample).options;
  for(const sid of Object.keys(opts.minutes)) opts.minutes[sid]=90;
  opts.minutes["10116"]=180;
  opts.minutes["10132"]=0;
  const {tables,body}=await documentOf(sample,"certificate",{...opts,area:"이웃돕기활동",date:"2027-06-03"});
  assert.equal(tables.length,2);
  assert.equal((body.match(/pageBreak="1"/g)||[]).length,1);
  assert.doesNotMatch(body,/예시32|모두의 소감/);
  for(const table of tables) {
    const tr=rows(table);
    assert.equal(tr.length,26);
    assert.match(table,/treatAsChar="1"/);
    assert.match(table,/이웃돕기활동.*○.*봉사활동 참여자 명단/s);
    const headers=["순서","학년","반","번호","성명","인정시간"];
    assert.deepEqual(texts(tr[9]),[...headers,...headers]);
    assert.equal(tr[9].match(/<hp:t>인정시간<\/hp:t>/g).length,2);
    const widths=cells(tr[9]).map(c=>+c.match(/<hp:cellSz width="(\d+)"/)[1]);
    assert.ok(widths.slice(0,6).every((w,i)=>Math.abs(w-widths[i+6])<=2));
    assert.ok(widths[5]>=6000 && widths[4]>=6000);
    assert.match(tr[25],/2027년 6월 3일.*가상교사.*\(인\).*\(직인\)/s);
  }
  const first=texts(rows(tables[0])[10]),last=texts(rows(tables[1])[10]);
  assert.deepEqual(first,["1","1","1","1","예시1","1시간 30분","16","1","1","16","예시16","3시간"]);
  assert.equal(last[4],"예시31");
  assert.equal(last[10],"");
  assert.deepEqual(texts(rows(tables[1])[11]).slice(0,6),["32","이","하","여","백",""]);
  assert.equal(tables.flatMap(rows).filter(row=>texts(row).slice(1,5).join("")==="이하여백").length,1);
});

test("기입 전 서식은 예시 데이터를 포함하지 않고 긴 활동 기록은 셀 안에서 이어진다",async()=>{
  for (const kind of ["report","certificate"]){
    const {body,tables}=await documentOf({...sample,blank:true},kind);
    assert.doesNotMatch(body,/예시1|가상교사|자료 배부|모두의 소감|>여<|○ \)/);
    assert.equal(rows(tables[0]).length,kind==="report"?8:26);
    assert.match(tables[0],/treatAsChar="1"/);
    assert.match(body,/2027년/);
  }
  const regular=await documentOf({...sample,members:sample.members.slice(0,4),
    actual:Array(8).fill({...sample.actual[0],content:"자료 조사"})},"report");
  assert.match(regular.body,/treatAsChar="1"/);
  assert.equal(regular.body.match(/자료 조사/g).length,8);
  assert.equal(rows(regular.tables[0]).filter(row=>row.includes("자료 조사")).length,1);
  const {body}=await documentOf({...sample,reflection:"공동 활동 ".repeat(420)+"마지막 소감"},"report");
  assert.match(body,/pageBreak="TABLE".*treatAsChar="0".*마지막 소감/s);
});

test("8회 활동을 가져온 확인서는 줄바꿈을 유지하고 날짜와 날인까지 한 표에 둔다",async()=>{
  const opts=certificateDefaults(sample).options;
  const content=Array.from({length:8},(_,i)=>`${i+1}회 교내 자료 정리 및 분류`).join("\n");
  const {tables}=await documentOf({...sample,members:sample.members.slice(0,3)},"certificate",
    {...opts,area:"환경보호활동",content});
  const tr=rows(tables[0]);
  assert.match(tables[0],/treatAsChar="1"/);
  assert.equal(cells(tr[7])[1].match(/<hp:p /g).length,8);
  assert.match(tr[7],/1회 교내.*8회 교내/s);
  assert.match(tr[25],/확  인  자.*\(직인\)/s);
});
