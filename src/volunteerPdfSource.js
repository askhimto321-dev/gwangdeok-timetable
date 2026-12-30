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
  const failed=[];
  for (const pdf of pdfs || []) {
    if ((pdf.name !== file.name && pdf.sourceName !== file.name) || (pdf.size != null && pdf.size !== file.size)) continue;
    try {
      if (!pdf.key) throw new Error("PDF 원본 키가 없습니다.");
      const stored = await readPdf(pdf.key);
      if (!stored || !Number.isSafeInteger(stored.size) || (pdf.size != null && pdf.size !== stored.size)) {
        throw new Error("저장된 PDF 원본 크기를 확인할 수 없습니다.");
      }
      if (await sameBytes(file, stored)) return pdf;
    } catch { failed.push(pdf); }
  }
  if (failed.length) {
    const error=new Error("같은 이름의 PDF 원본을 비교하지 못했습니다.");
    error.sources=failed;
    throw error;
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

// 원본 키가 있는 경우 동명 파일을 대신 열지 않는다. 키 없는 예전 자료만 유일한 파일명을 사용한다.
export function pdfSource(form, pdfs=[], rowIndex=null) {
  const matches=form.file ? pdfs.filter(p=>p.name===form.file) : [];
  const pdfKey=form.pdfKey || (matches.length===1 ? matches[0].key : "") || "";
  const offset=rowIndex==null ? 0 : Number(form.rows?.[rowIndex]?.pageOffset || 0);
  const page=Number(form.page);
  const valid=Number.isSafeInteger(page) && page>0 && Number.isSafeInteger(offset) && offset>=0 && offset<Number(form.pages||1);
  return {pdfKey,page:valid ? page+offset : 0,file:form.file};
}

// 현재 화면에서만 원본 한 파일과 최근 여섯 쪽을 재사용한다. 실패·빈 결과는 캐시하지 않는다.
export function pdfViewer(read,render) {
  let last=null;
  const pages=new Map();
  function remember(key,blob) {
    if (!key || !blob?.size) return;
    last={key,promise:Promise.resolve(blob)};
    pages.clear();
  }
  function source(key) {
    if (last?.key===key) return last.promise;
    const promise=Promise.resolve().then(()=>read(key)).then(blob=>{
      if (!blob?.size) throw new Error("empty");
      return blob;
    }).catch(()=>{
      if (last?.promise===promise) last=null;
      throw new Error("read");
    });
    last={key,promise};
    return promise;
  }
  function page(key,n) {
    const num=Number(n);
    if (!key || !Number.isSafeInteger(num) || num<1) return Promise.reject(new Error("page"));
    const id=JSON.stringify([key,num]);
    if (pages.has(id)) return pages.get(id);
    const file=source(key);
    const job=file.then(async blob=>{
      let data;
      try { data=await render(blob,[num],1300); }
      catch { throw new Error("render"); }
      if (!data?.[num] || data[num]==="data:,") throw new Error("page");
      return data[num];
    }).catch(error=>{
      if (pages.get(id)===job) pages.delete(id);
      if (last?.promise===file) last=null;
      throw error;
    });
    pages.set(id,job);
    if (pages.size>6) pages.delete(pages.keys().next().value);
    return job;
  }
  return {page,remember,source};
}

// 복구 파일의 본문을 검증한 다음에만 호출한다. 원본 목록을 읽은 뒤 다른 사람이 교체했으면 중단한다.
export function relinkVerifiedCopy(doc, old, copy) {
  const pdfs=doc.pdfs || [];
  const current=pdfs.filter(p=>p.key===old.key);
  if (!old.key || !copy.key || current.length!==1 || current[0].name!==old.name ||
      current[0].size!==old.size || pdfs.some(p=>p.key===copy.key)) {
    throw new Error("원본 목록이 바뀌었습니다. 파일을 다시 확인하세요.");
  }
  return {...doc,
    pdfs:pdfs.map(p=>p.key===old.key ? {...p,...copy} : p),
    forms:doc.forms.map(f=>f.pdfKey===old.key ? {...f,pdfKey:copy.key} : f),
  };
}
