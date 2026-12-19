import test from "node:test";
import assert from "node:assert/strict";
import {preparePhoto} from "../src/projectPhotoInput.js";
import {photo} from "./projectPhotoFixture.mjs";

test("파일 이름 대신 내용으로 형식을 검사하고 큰 원본은 읽기 전에 거절한다",async()=>{
  await assert.rejects(preparePhoto({size:31*1024*1024}),/30MB/);
  await assert.rejects(preparePhoto(new Blob(["활동 기록"],{type:"image/jpeg"})),/JPG, PNG, WebP/);
});

test("변환한 사진은 저장 후와 같은 형식이며 성공과 실패 모두 임시 주소와 캔버스를 비운다",async t=>{
  const sample=photo(8,6);
  const jpeg=Buffer.from(sample.dataUrl.split(",")[1],"base64");
  const original=new Blob([jpeg],{type:"image/jpeg"});
  // 브라우저별로 덧붙이는 색상 프로필은 파일을 다시 선택해도 중복 판정을 바꾸지 않는다.
  const extra=Buffer.from([0xff,0xe2,0,5,1,2,3]);
  const withProfile="data:image/jpeg;base64,"+Buffer.concat([jpeg.subarray(0,2),extra,jpeg.subarray(2)]).toString("base64");
  const release=t.mock.method(URL,"revokeObjectURL");
  const canvas={
    getContext:()=>({fillRect(){},drawImage(){}}),
    toDataURL:()=>withProfile,
  };
  let bad=false;
  globalThis.Image=class {
    naturalWidth=sample.width;
    naturalHeight=sample.height;
    set src(url) {assert.match(url,/^blob:/); if(bad) this.onerror(); else this.onload();}
    removeAttribute() {}
  };
  globalThis.document={createElement:()=>canvas};
  t.after(()=>{delete globalThis.Image;delete globalThis.document;});
  assert.deepEqual(await preparePhoto(original),sample);
  assert.equal(release.mock.callCount(),1);
  assert.equal(canvas.width,0);
  assert.equal(canvas.height,0);
  bad=true;
  await assert.rejects(preparePhoto(original),/읽지 못했습니다/);
  assert.equal(release.mock.callCount(),2);
});
