// 같은 이름과 크기는 후보를 줄이는 데만 사용한다. 원본 두 개를 통째로 복사하지 않는다.
async function sameBytes(file, stored) {
  const block = 1024 * 1024;
  if (file.size !== stored.size) return false;
  for (let start = 0; start < file.size; start += block) {
    const end = Math.min(start + block, file.size);
    const a = new Uint8Array(await file.slice(start, end).arrayBuffer());
    const b = new Uint8Array(await stored.slice(start, end).arrayBuffer());
    if (a.length !== end - start || b.length !== end - start) throw new Error("PDF 일부를 읽지 못했습니다.");
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  }
  return true;
}

export async function matchStoredPdf(file, pdfs, readPdf) {
  for (const pdf of pdfs || []) {
    if ((pdf.name !== file.name && pdf.sourceName !== file.name) || (pdf.size != null && pdf.size !== file.size)) continue;
    try {
      if (!pdf.key) throw new Error("PDF 원본 키가 없습니다.");
      const stored = await readPdf(pdf.key);
      if (!stored || !Number.isSafeInteger(stored.size) || (pdf.size != null && pdf.size !== stored.size)) {
        throw new Error("저장된 PDF 원본 크기를 확인할 수 없습니다.");
      }
      if (await sameBytes(file, stored)) return pdf;
    } catch (cause) {
      throw new Error("같은 이름의 PDF 원본을 비교하지 못했습니다. 원본을 확인한 뒤 다시 시도하세요.", { cause });
    }
  }
  return null;
}

export function unusedPdfName(name, pdfs) {
  const used = new Set((pdfs || []).map(pdf => pdf.name));
  if (!used.has(name)) return name;
  const ext = name.match(/\.pdf$/i)?.[0] || "";
  const stem = name.slice(0, name.length - ext.length);
  let n = 2;
  while (used.has(`${stem} (${n})${ext}`)) n++;
  return `${stem} (${n})${ext}`;
}
