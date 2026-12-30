import test from "node:test";
import assert from "node:assert/strict";
import { matchStoredPdf, unusedPdfName } from "../src/volunteerPdfSource.js";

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
