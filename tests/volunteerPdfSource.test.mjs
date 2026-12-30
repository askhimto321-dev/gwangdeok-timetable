import test from "node:test";
import assert from "node:assert/strict";
import { matchStoredPdf, unusedPdfName, pdfViewer, pdfSource, relinkVerifiedCopy } from "../src/volunteerPdfSource.js";

const name = "확인서.pdf";
const file = new File([new Uint8Array([37, 80, 68, 70, 0, 255])], name);
const source = { key: "one", name, size: file.size };

test("이름 또는 크기가 다르면 원본을 내려받지 않는다", async () => {
  const others = [{ ...source, name: "별도.pdf" }, { ...source, size: file.size + 1 }];
  assert.equal(await matchStoredPdf(file, others, () => assert.fail()), null);
});

test("이름·크기가 같아도 마지막 바이트가 다르면 별도 원본으로 구분한다", async () => {
  const bytes = new Uint8Array(1024 * 1024 + 1);
  const incoming = new File([bytes], name);
  bytes[bytes.length - 1] = 1;
  const saved = { ...source, size: bytes.length };
  assert.equal(await matchStoredPdf(incoming, [saved], async () => new Blob([bytes])), null);
});

test("동명 원본 여럿 중 실제 바이트가 동일한 원본 메타만 돌려준다", async () => {
  const second = { key: "two", name };
  const keys = [];
  const found = await matchStoredPdf(file, [source, second], async key => {
    keys.push(key);
    return key === source.key ? new Blob(["123456"]) : new Blob([file]);
  });
  assert.deepEqual(keys, ["one", "two"]);
  assert.equal(found, second);
});

test("저장된 원본이 누락되거나 읽기를 실패하면 새 원본으로 간주하지 않는다", async () => {
  for (const read of [async () => { throw new Error("읽기 실패"); }, async () => null, async () => new Blob(["x"])]) {
    await assert.rejects(matchStoredPdf(file, [source], read), /원본을 비교하지 못했습니다/);
  }
});

test("저장용 PDF 이름은 원래 이름·확장자를 유지하며 비어 있는 번호를 사용한다", () => {
  assert.equal(unusedPdfName(name, []), name);
  assert.equal(unusedPdfName(name, [source]), "확인서 (2).pdf");
  const used = [source, { name: "확인서 (2).pdf" }, { name: "확인서 (4).pdf" }];
  assert.equal(unusedPdfName(name, used), "확인서 (3).pdf");
  assert.equal(unusedPdfName("예시.활동.PDF", [{ name: "예시.활동.PDF" }]), "예시.활동 (2).PDF");
  assert.equal(source.name, name);
});

test("같은 이름 중 처음 원본은 읽지 못해도 다음 원본이 동일하면 그 파일을 쓴다", async()=>{
  const next={...source,key:"success"};
  const matched=await matchStoredPdf(file,[source,next],async key=>key===next.key ? file : null);
  assert.equal(matched,next);
});

test("문자형 쪽 번호와 이어지는 명단의 쪽 위치를 확인한다. 동명 파일을 임의로 열지 않는다",()=>{
  const form={file:name,page:" 02 ",pages:3,rows:[{}, {pageOffset:1},{pageOffset:2},{pageOffset:3}]};
  assert.deepEqual([0,1,2,3].map(i=>pdfSource(form,[source],i).page),[2,3,4,0]);
  assert.equal(pdfSource(form,[source]).pdfKey,source.key);
  assert.equal(pdfSource(form,[source,{...source,key:"b"}]).pdfKey,"");
  assert.equal(pdfSource({...form,pdfKey:"before"},[source]).pdfKey,"before");
  assert.equal(pdfSource({...form,page:"2.3"},[source]).page,0);
});

test("실패 또는 비어 있는 결과를 저장하지 않으며 원본이 바뀌면 같은 쪽도 다시 표시한다",async()=>{
  let reads=0, renders=0;
  const viewer=pdfViewer(async key=>{
    if (++reads===1) throw Error("offline");
    return new Blob([key]);
  },async(blob,[n])=>{
    if (++renders===1) return {};
    if (renders===2) throw Error("invalid");
    return {[n]:(await blob.text())+"-"+n};
  });
  await assert.rejects(viewer.page("a",1),/read/);
  await assert.rejects(viewer.page("a",1),/page/);
  await assert.rejects(viewer.page("a",1),/render/);
  assert.deepEqual(await Promise.all([viewer.page("a","01"),viewer.page("a",1)]),["a-1","a-1"]);
  assert.equal(renders,3);
  assert.equal(await viewer.page("a",2),"a-2");
  assert.equal(reads,4);
  assert.equal(await viewer.page("b",2),"b-2");
  viewer.remember("b",new Blob(["updated"]));
  assert.equal(await viewer.page("b",2),"updated-2");
  await assert.rejects(viewer.page("b",1.5),/page/);
});

test("검증한 파일의 연결만 갱신하며 같은 이름인 별도 자료와 수기 기록은 그대로 둔다",()=>{
  const rows=[{checked:true,edited:true,hours:4}];
  const doc={pdfs:[source],forms:[{pdfKey:"one",rows},{pdfKey:"other",file:name}]};
  const copy={key:"new",size:file.size};
  const result=relinkVerifiedCopy(doc,source,copy);
  assert.equal(result.forms[0].pdfKey,"new");
  assert.equal(result.forms[0].rows,rows);
  assert.equal(result.forms[1],doc.forms[1]);
  assert.equal(result.pdfs[0].key,"new");
  assert.equal(doc.pdfs[0].key,"one");
  assert.throws(()=>relinkVerifiedCopy(result,source,copy),/목록/);
});
