import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { unzip } from "../src/addPlanHwpx.js";
import { projectDocument } from "../src/projectDocuments.js";
import { buildProjectHwpx } from "../src/projectHwpx.js";
import { photo } from "./projectPhotoFixture.mjs";

const template=await readFile(new URL("../public/forms/addplan-template.hwpx",import.meta.url));
const photos=[
  photo(8,5,"지도 제작 & 도서관 <안내>"),photo(7,7,"가".repeat(80)),photo(4,8,"안내문 부착"),
  photo(8,4,"이용자 의견 조사"),photo(6,5,"수정 작업"),photo(3,7),
];
const sample={
  year:2027,title:"도서관 길잡이",teacherName:"가상 교사",status:"approved",type:"service",
  members:[{sid:"10101",name:"예시 학생"}],actual:[{date:"2027-05-20",start:"16:30",end:"17:30"}],
  reflection:"교내도서관활동".repeat(425)+"\n\n소감의 마지막 줄",photos,photoCount:photos.length,
};
async function open(record,kind="report") {
  const files=await unzip(await buildProjectHwpx(template,projectDocument(record,kind)));
  const read=name=>new TextDecoder().decode(files.find(f=>f.name==="Contents/"+name).bytes);
  return {files,header:read("header.xml"),body:read("section0.xml"),manifest:read("content.hpf")};
}

test("프봉·학주프 한글 보고서는 사진을 순서대로 내장하고 원본 비율과 설명을 유지한다",async()=>{
  for(const type of ["service","research"]) {
    const {files,body,manifest}=await open({...sample,type});
    const pictures=body.match(/<hp:pic\b.*?<\/hp:pic><hp:t\/>/gs);
    assert.equal(pictures.length,photos.length);
    assert.equal(files.filter(f=>f.name.startsWith("BinData/")).length,photos.length);
    assert.doesNotMatch(body+manifest,/base64,|data:image/);
    assert.match(body,/사진 1    지도 제작 &amp; 도서관 &lt;안내&gt;/);
    assert.ok(body.includes("사진 2    "+"가".repeat(80)));
    const ids=new Set();
    for(const [i,pic] of pictures.entries()){
      const ref="image"+(i+1),path="BinData/"+ref+".jpg";
      assert.ok(manifest.includes(`id="${ref}" href="${path}" media-type="image/jpeg" isEmbeded="1"`));
      assert.ok(pic.includes(`binaryItemIDRef="${ref}"`));
      ids.add(pic.match(/instid="(\d+)"/)[1]);
      const {width,height,dataUrl}=photos[i];
      const image=files.find(f=>f.name===path);
      assert.equal("data:image/jpeg;base64,"+Buffer.from(image.bytes).toString("base64"),dataUrl);
      assert.ok(pic.includes(`<hp:imgDim dimwidth="${width*75}" dimheight="${height*75}"/>`));
      const [,w,h]=pic.match(/<hp:sz width="(\d+)".*?height="(\d+)"/);
      assert.ok(+w<=50400 && +h<60000 && Math.abs(w/h-width/height)<0.001);
    }
    assert.equal(ids.size,photos.length);
  }
});

test("긴 소감과 서명 뒤 별지마다 제목을 넣고 사진과 설명을 함께 넘긴다",async()=>{
  const {header,body}=await open(sample);
  const [main,...pages]=body.split(/<hp:p [^>]*pageBreak="1"[^>]*>/);
  assert.ok(main.includes(sample.reflection.split("\n")[0]));
  assert.match(main,/소감의 마지막 줄.*담당교사.*서명/s);
  assert.match(header,/<hh:paraPr id="0".*?widowOrphan="1" keepWithNext="0" keepLines="0"/);
  assert.doesNotMatch(main,/<hp:pic/);
  assert.deepEqual(pages.map(p=>p.match(/<hp:pic\b/g).length),[2,1,2,1]);
  const pars=header.match(/<hh:paraPr .*?<\/hh:paraPr>/gs);
  assert.equal(pars.length,Number(header.match(/<hh:paraProperties itemCnt="(\d+)"/)[1]));
  const para=ref=>pars.find(s=>s.startsWith(`<hh:paraPr id="${ref}"`));
  assert.match(para([...main.matchAll(/<hp:p [^>]*paraPrIDRef="(\d+)"/g)].at(-1)[1]),/keepWithNext="0"/);
  for(const page of pages){
    assert.match(page,/활동 사진.*<hp:pic/s);
    let height=0;
    for(const [,ref] of page.matchAll(/<hp:p [^>]*paraPrIDRef="(\d+)"[^>]*><hp:run [^>]*><hp:pic\b/g))
      assert.match(para(ref),/keepWithNext="1"/);
    for(const [,ref] of page.matchAll(/<hp:p [^>]*paraPrIDRef="(\d+)"[^>]*><hp:run [^>]*><hp:t>사진 \d/g))
      assert.match(para(ref),/keepLines="1"/);
    for(const [,h] of page.matchAll(/<hp:sz [^>]*height="(\d+)"/g)) height+=Number(h);
    assert.ok(height<=60000); // 제목·설명과 여백을 위한 156pt 이상 확보
  }
});

test("계획서, 확인서, 빈 서식과 사진 없는 보고서에는 그림과 추가 쪽이 없다",async()=>{
  for(const [record,kind] of [[sample,"plan"],[sample,"certificate"],[{...sample,blank:true},"report"],
    [{...sample,photos:[],photoCount:0},"report"]]) {
    const {body,manifest,files}=await open(record,kind);
    assert.doesNotMatch(body+manifest,/활동 사진|<hp:pic|pageBreak="1"|BinData|안내문 부착/);
    assert.equal(files.some(f=>f.name.startsWith("BinData/")),false);
  }
});
