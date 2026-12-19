import test from "node:test";
import assert from "node:assert/strict";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { projectDocument } from "../src/projectDocuments.js";
import { buildProjectPdf } from "../src/projectPdf.js";

async function pages(doc) {
  const data=new Uint8ClampedArray(144*120*4);
  const canvas={getContext:()=>({
    measureText:c=>({width:/[가-힣]/.test(c)?96:48}),
    fillText(){},clearRect(){},getImageData:()=>({data}),
  })};
  const pdf=await getDocument({data:buildProjectPdf(doc,canvas),isEvalSupported:false}).promise;
  try {
    const out=[];
    for(let n=1;n<=pdf.numPages;n++) {
      const page=await pdf.getPage(n);
      out.push((await page.getTextContent()).items.map(v=>v.str).join("").replace(/\s/g,""));
    }
    return out;
  } finally { await pdf.destroy(); }
}

test("프봉·학주프 초안에서 명단과 회차가 비어도 해당 표가 남는다",async()=>{
  for(const type of ["service","research"]) {
    const doc=projectDocument({type,year:2027,status:"draft",title:"학교 숲 탐구",members:[],plan:[]},"plan");
    const [text]=await pages(doc);
    assert.match(text,/활동계획·미정·0회일시장소활동내용시간/);
    assert.match(text,/참여학생인적사항역할학번학년·반·번호성명/);
  }
});

test("서명만 다음 쪽으로 넘어가는 분량에서 마지막 문단 또는 표와 서명을 함께 인쇄한다",async()=>{
  const doc={title:"운영 보고서",banner:"연습용",notice:"확인",sign:"담당교사 (서명)"};
  const blocks=[
    {label:"느낀점",text:"활동을 정리했다.\n".repeat(38)+"기록끝"},
    {label:"학생별 관찰 기록",widths:[20,80],headers:["학번","관찰 내용"],
      rows:Array.from({length:26},(_,i)=>[String(10101+i),i===25?"기록끝":"역할 분담"])},
  ];
  for(const block of blocks) {
    const result=await pages({...doc,blocks:[block]});
    assert.match(result.at(-1),/기록끝.*담당교사\(서명\)/);
  }
});

test("여러 쪽에 걸친 관찰 내용은 각 쪽에 학번과 이어지는 표 제목을 표시한다",async()=>{
  const doc=projectDocument({
    year:2027,type:"research",title:"학교 숲 조사",status:"approved",
    members:[{sid:"20101",name:"학생 가"}],observations:{"20101":"관찰 일지\n".repeat(115)+"기록끝"},
  },"report");
  const result=await pages(doc);
  assert.ok(result.length>2);
  for(const text of result.slice(1)) assert.match(text,/학생별관찰기록\(계속\).*20101\(계속\)/);
  assert.equal(result.join("").match(/관찰일지/g).length,115);
  assert.match(result.at(-1),/기록끝.*담당교사/);
});
