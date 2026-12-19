import test from "node:test";
import assert from "node:assert/strict";
import { practice } from "../src/projectClient.js";
import { MAX_PHOTOS, MAX_PHOTO_SIDE, MAX_PHOTO_BYTES, MAX_CAPTION_LENGTH, normalizeProjectPhotos } from "../src/projectPhotos.js";
import { photo } from "./projectPhotoFixture.mjs";

const dataUrl=buf=>"data:image/jpeg;base64,"+buf.toString("base64");
const original=photo(5,7,"가상 사진");
const bytes=Buffer.from(original.dataUrl.split(",")[1],"base64");
const withMetadata=parts=>({...original,dataUrl:dataUrl(Buffer.concat([bytes.subarray(0,2),...parts,bytes.subarray(2)]))});
const marker=(id,body)=>Buffer.concat([Buffer.from([0xff,id,(body.length+2)>>8,(body.length+2)&255]),body]);

test("활동 사진은 촬영 위치·메모·파일명을 제거하고 원래 크기와 순서를 유지한다",()=>{
  const item=withMetadata([marker(0xe1,Buffer.from("Exif\0\0가상 위치")),marker(0xfe,Buffer.from("메모"))]);
  const other=photo(8,4,"두 번째 사진");
  assert.deepEqual(normalizeProjectPhotos([{...item,filename:"원본.jpg",caption:"  가상 사진  "},other]),[original,other]);
  assert.deepEqual(normalizeProjectPhotos([]),[]);
});

test("JPEG 크기, 확장 데이터, 캡션과 장수의 경계를 검사한다",()=>{
  const pad=size=>withMetadata([marker(0xfe,Buffer.alloc(50000)),marker(0xfe,Buffer.alloc(size-50008-bytes.length))]);
  const maximum={...pad(MAX_PHOTO_BYTES),caption:"가".repeat(MAX_CAPTION_LENGTH)};
  assert.equal(normalizeProjectPhotos(Array(MAX_PHOTOS).fill(maximum)).length,6);
  for(const value of [undefined,null,"",Array(MAX_PHOTOS+1).fill(original),[pad(MAX_PHOTO_BYTES+1)],
    ...[{width:0},{height:MAX_PHOTO_SIDE+1},{width:"5"},{width:6},{caption:7},{caption:"😀".repeat(MAX_CAPTION_LENGTH+1)},
      {caption:"여러\n줄"},{caption:"\u0000"},{caption:"\ud800"},{dataUrl:"https://example.invalid/a.jpg"},
      {dataUrl:"data:image/png;base64,AAAA"},{dataUrl:"data:image/jpeg;base64,??"},{dataUrl:dataUrl(bytes.subarray(0,-3))},
      {dataUrl:dataUrl(Buffer.concat([bytes,Buffer.from("끝")]))},{dataUrl:dataUrl(Buffer.from([255,216,255,217]))}]
      .map(change=>[{...original,...change}])])
    assert.throws(()=>normalizeProjectPhotos(value),e=>e.projectError===true);
});

test("사진 연습은 메모리에서만 담당 교사·검토자에게 보이고 학생 전환과 새 연습에는 남지 않는다",t=>{
  t.mock.method(globalThis,"fetch",()=>assert.fail("연습 사진은 전송하지 않습니다."));
  const demo=practice(), project=demo({op:"list"},"teacher").projects.find(p=>p.status==="planned");
  const saved=demo({op:"saveReport",project:{...project,photos:[original]}},"teacher");
  assert.deepEqual(saved.projects.find(p=>p.id===project.id).photos,[original]);
  assert.equal(demo({op:"list"},"reviewer").projects.find(p=>p.id===project.id).photoCount,1);
  assert.doesNotMatch(JSON.stringify(demo({op:"list"},"student")),/photo|data:image/);
  assert.doesNotMatch(JSON.stringify(practice()({op:"list"})),/data:image/);
  assert.equal(globalThis.fetch.mock.callCount(),0);
});
