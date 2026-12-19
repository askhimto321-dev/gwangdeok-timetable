import test from "node:test";
import assert from "node:assert/strict";
import { projectDocument, projectPrintHtml, printProject } from "../src/projectDocuments.js";
import { buildProjectPdf } from "../src/projectPdf.js";
import { photoPages } from "../src/projectPhotoPages.js";
import { photo } from "./projectPhotoFixture.mjs";

const photos=[photo(8,5,"정리 <실습>"),photo(7,5,"자료와 설명"),photo(5,8,"활동 장소"),photo(8,8),photo(8,4,"가".repeat(80)),photo(8,5,"마무리")];
const record={
  year:2027,type:"service",title:"도서관 길잡이",status:"approved",teacherName:"가상교사",
  actual:[{date:"2027-04-01",start:"16:30",end:"17:30",place:"도서관",content:"활동"}],
  members:[{name:"예시학생",sid:"10101"}],
  result:"안내서 제작",reflection:"안내서를 함께 만들었다.",photos,photoCount:photos.length,
};

test("보고서에만 사진을 넣고 사진이 덜 내려온 경우 누락된 채로 출력하지 않는다",()=>{
  for(const type of ["research","service"]) {
    for(const kind of ["plan","report","certificate"]) {
      if(type==="research" && kind==="certificate") continue;
      for(const blank of [false,true]) {
        const include=!blank && kind==="report";
        const doc=projectDocument({...record,type,blank},kind);
        assert.deepEqual(doc.photos,include ? photos : undefined);
        const html=projectPrintHtml(doc);
        assert.equal((html.match(/<img /g)||[]).length,include?6:0);
        if(include) assert.match(html,/정리 &lt;실습&gt;/);
        else assert.doesNotMatch(html,/활동 사진|data:image/);
      }
    }
  }
  assert.throws(()=>projectDocument({...record,photos:photos.slice(1)},"report"),/활동 사진/);
  assert.throws(()=>projectDocument({...record,photos:undefined},"report"),/활동 사진/);
});

test("가로 사진은 순서대로 두 장씩, 세로 사진은 단독으로 별지에 놓는다",()=>{
  const sheets=photoPages(photos);
  assert.deepEqual(sheets.map(sheet=>sheet.length),[2,1,2,1]);
  assert.deepEqual(sheets.flat(),photos);
  assert.deepEqual(photoPages(),[]);
  const html=projectPrintHtml(projectDocument(record,"report"));
  assert.ok(html.indexOf("</footer>")<html.indexOf("<figure>"));
  assert.deepEqual(html.split("<h2>활동 사진</h2>").slice(1).map(s=>s.match(/<figure>/g).length),[2,1,2,1]);
});

test("긴 소감과 서명 뒤에 PDF 사진 원본·번호·설명이 같은 쪽에 남는다",async()=>{
  const {getDocument,OPS}=await import("pdfjs-dist/legacy/build/pdf.mjs");
  const data=new Uint8ClampedArray(144*120*4);
  const canvas={getContext:()=>({measureText:()=>({width:96}),fillText(){},clearRect(){},getImageData:()=>({data})})};
  const reflection="활동을 마쳤다.\n".repeat(265)+"소감 마지막";
  const doc=projectDocument({...record,reflection},"report");
  const pdf=await getDocument({data:buildProjectPdf(doc,canvas),isEvalSupported:false}).promise;
  try {
    const sheets=photoPages(photos);
    const signed=pdf.numPages-sheets.length;
    assert.ok(signed>1);
    let count=0,body="";
    for(let n=1;n<=pdf.numPages;n++) {
      const page=await pdf.getPage(n);
      const text=(await page.getTextContent()).items.map(v=>v.str).join("").replace(/\s/g,"");
      const {fnArray,argsArray}=await page.getOperatorList();
      const images=argsArray.filter((_,i)=>fnArray[i]===OPS.paintImageXObject);
      if(n<=signed) {
        body+=text;
        assert.equal(images.length,0);
        if(n===signed) assert.match(text,/소감마지막.*서명/);
      } else {
        const sheet=sheets[n-signed-1];
        assert.match(text,/활동사진/);
        assert.deepEqual(images.map(args=>args.slice(1)),sheet.map(p=>[p.width,p.height]));
        for(const p of sheet)assert.ok(text.includes("사진"+(++count)+p.caption.replace(/\s/g,"")));
      }
    }
    assert.equal((body.match(/활동을마쳤다/g)||[]).length,265);
    assert.equal(count,photos.length);
  } finally { await pdf.destroy(); }
});

test("사진 해독이 끝난 후에만 인쇄하며 해독 실패 시 빈 사진으로 인쇄하지 않는다",async()=>{
  const delayed=Promise.withResolvers();
  let closed=false,printed=0;
  const popup={
    document:{open(){},write(){},close(){},fonts:{ready:Promise.resolve()},images:[{decode:()=>delayed.promise}]},
    focus(){},close(){closed=true;},print(){printed++;},
  };
  const task=printProject(record,"report",popup);
  assert.equal(printed,0);
  delayed.resolve();
  await task;
  assert.equal(printed,1);
  popup.document.images[0].decode=()=>Promise.reject(new Error());
  await assert.rejects(printProject(record,"report",popup),/인쇄할 사진/);
  assert.ok(closed);
  assert.equal(printed,1);
});
