// 브라우저에서 확인서 PDF·사진을 읽어요(파일은 서버로 보내지 않고 이 컴퓨터 안에서만 처리).
import { toGray, findSkew, rotate, locateFormRetry, locateContinuationRetry, readForm, formRecord, readDigitCell } from "./volunteerOcr.js";
import { DIGIT_PROTOS } from "./volunteerDigits.js";

const OCR_BASE = "/ocr";
const TARGET_W = 1654; // A4 200dpi 너비

let workersPromise = null;
// 글자(머리칸·이름)는 한국어 모델 일꾼 여럿이 나눠 읽어요. 숫자 칸은 글자 모양 비교로 바로 읽어서 OCR을 쓰지 않아요
const WORKERS = Math.max(2, Math.min(4, (typeof navigator !== "undefined" && navigator.hardwareConcurrency) ? navigator.hardwareConcurrency - 1 : 2));
async function getWorkers() {
  if (!workersPromise) workersPromise = (async () => {
    const { createWorker, createScheduler } = await import("tesseract.js");
    const opts = { workerPath: `${OCR_BASE}/worker.min.js`, corePath: `${OCR_BASE}/tesseract-core-simd-lstm.wasm.js`, langPath: OCR_BASE, gzip: true, workerBlobURL: false };
    const scheduler = createScheduler();
    const workers = await Promise.all(Array.from({ length: WORKERS }, () => createWorker("kor", 1, opts)));
    await Promise.all(workers.map(w => w.setParameters({ tessedit_pageseg_mode: "7" })));
    workers.forEach(w => scheduler.addWorker(w));
    return { scheduler };
  })().catch(error => { workersPromise = null; throw error; });
  return workersPromise;
}

export async function closeScanner() {
  if (!workersPromise) return;
  try { const w = await workersPromise; await w.scheduler.terminate(); } catch { /* 이미 닫힘 */ }
  workersPromise = null;
}

function cropCanvas({ g, w, x0, y0, x1, y1 }, pad = 12) {
  const cw = Math.max(1, x1 - x0), ch = Math.max(1, y1 - y0);
  const canvas = document.createElement("canvas"); canvas.width = cw + pad * 2; canvas.height = ch + pad * 2;
  const ctx = canvas.getContext("2d"); const img = ctx.createImageData(canvas.width, canvas.height); img.data.fill(255);
  for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) { const v = g[(y0 + y) * w + x0 + x]; const i = ((y + pad) * canvas.width + x + pad) * 4; img.data[i] = img.data[i + 1] = img.data[i + 2] = v; }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

// 글자 칸은 2배로 키워 읽어요. 한글 이름은 획이 촘촘해(채·재, 훈·훌) 원래 크기로는 한 글자씩 잘못 읽는 일이 잦았어요.
// (흑백으로 또렷하게 바꾸는 것은 오히려 더 틀려서 하지 않아요)
function textCanvas(cell) {
  const src = cropCanvas(cell, 8);
  const canvas = document.createElement("canvas"); canvas.width = src.width * 2; canvas.height = src.height * 2;
  const ctx = canvas.getContext("2d"); ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = "high"; ctx.drawImage(src, 0, 0, canvas.width, canvas.height);
  return canvas;
}

function makeOcr(workers) {
  return async (cell, mode) => {
    if (mode === "name" || mode === "period") {
      // 이름과 기간은 확대본에서 첫 글자나 날짜 한 자리가 사라질 수 있어 원래 크기도 같이 읽어요.
      const [big, small] = await Promise.all([workers.scheduler.addJob("recognize", textCanvas(cell)), workers.scheduler.addJob("recognize", cropCanvas(cell))]);
      return { text: big.data.text, conf: big.data.confidence, alts: [small.data.text] };
    }
    const r = await workers.scheduler.addJob("recognize", mode === "text" ? textCanvas(cell) : cropCanvas(cell));
    if (mode === "text") return { text: r.data.text, conf: r.data.confidence };
    return { text: (r.data.text.match(/\d+/) || [""])[0], conf: 40 };
  };
}
const digits = cell => readDigitCell(cell, DIGIT_PROTOS);

// 회색 배열 일부를 작은 그림(검토용)으로
function previewUrl(g, w, box, scale = 0.6, quality = 0.72) {
  const cw = box.x1 - box.x0, ch = box.y1 - box.y0;
  const src = cropCanvas({ g, w, ...box }, 0);
  const canvas = document.createElement("canvas"); canvas.width = Math.round(cw * scale); canvas.height = Math.round(ch * scale);
  canvas.getContext("2d").drawImage(src, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", quality);
}

async function pagesOf(file) {
  const name = file.name || "";
  if (/\.pdf$/i.test(name) || file.type === "application/pdf") {
    const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
    const workerUrl = (await import("pdfjs-dist/legacy/build/pdf.worker.min.mjs?url")).default;
    pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
    const task = pdfjs.getDocument({ data: await file.arrayBuffer() });
    let doc;
    try { doc = await task.promise; }
    catch (error) { await task.destroy(); throw error; }
    return { count: doc.numPages, render: async i => {
      const page = await doc.getPage(i + 1);
      const canvas = document.createElement("canvas");
      try {
        const base = page.getViewport({ scale: 1 });
        const viewport = page.getViewport({ scale: TARGET_W / base.width });
        canvas.width = Math.round(viewport.width); canvas.height = Math.round(viewport.height);
        const ctx = canvas.getContext("2d"); ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, canvas.width, canvas.height);
        await page.render({ canvasContext: ctx, viewport }).promise;
        return canvas;
      } catch (error) {
        canvas.width = canvas.height = 0;
        throw error;
      } finally { page.cleanup(); }
    }, close: () => task.destroy() };
  }
  const bitmap = await createImageBitmap(file);
  return { count: 1, render: async () => {
    const scale = TARGET_W / bitmap.width; const canvas = document.createElement("canvas");
    canvas.width = TARGET_W; canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height); return canvas;
  }, close: () => bitmap.close?.() };
}

async function processPage(file, doc, i, ocr) {
  try {
    const canvas = await doc.render(i);
    const w = canvas.width, h = canvas.height;
    let g;
    try { g = toGray(canvas.getContext("2d").getImageData(0, 0, w, h)); }
    finally { canvas.width = canvas.height = 0; }
    g = rotate(g, w, h, findSkew(g, w, h));
    const thumb = () => previewUrl(g, w, { x0: 0, x1: w, y0: 0, y1: h }, 0.42);
    const layout = locateFormRetry(g, w, h) || locateContinuationRetry(g, w, h);
    if (!layout) return { fail: { file: file.name, page: i + 1, thumb: thumb() } };
    const read = await readForm(g, w, h, layout, ocr, { digits });
    // 저장해 두고 오류 난 줄 옆에 보여 줄 원본 조각(회색, 작게)
    read.rows.forEach(row => { row.crop = row.box ? previewUrl(g, w, { x0: row.box.x0, x1: row.box.x1, y0: row.box.y0, y1: row.box.y1 }, 0.55, 0.6) : ""; });
    if (layout.continuation) return { cont: true, read, file: file.name, page: i + 1, thumb: thumb() };
    return { read, file: file.name, pdfKey: file.kdKey || "", page: i + 1, preview: previewUrl(g, w, { x0: layout.V[0], x1: layout.V[12], y0: layout.fields[0][0], y1: layout.fields[6][1] }, 0.5, 0.6) };
  } catch (error) { return { fail: { file: file.name, page: i + 1, error: String(error?.message || error) } }; }
}

function scannedRecord(result) {
  const rows = result.read.rows;
  const rec = formRecord(result.read, { file: result.file, page: result.page });
  rec.preview = result.preview;
  rec.pdfKey = result.pdfKey || "";
  rec.rows = rec.rows.map((row, k) => ({
    ...row, crop: rows[k]?.crop || "",
    ...(rows[k]?.pageOffset ? { pageOffset: rows[k].pageOffset } : {}),
  }));
  if (result.lastPage > result.page) rec.pages = result.lastPage - result.page + 1;
  return rec;
}

// 저장본 한 쪽만 대조할 때는 앞뒤 쪽을 판독하거나 자동으로 명단을 합치지 않는다.
export async function scanVolunteerPage(blob, page) {
  if (!Number.isSafeInteger(page) || page < 1) throw new RangeError("원본 쪽 번호를 확인하세요.");
  const doc = await pagesOf(blob);
  try {
    if (page > doc.count) throw new RangeError("원본 PDF에 해당 쪽이 없습니다.");
    const result = await processPage(blob, doc, page - 1, makeOcr(await getWorkers()));
    if (result.fail) throw new Error("이 쪽의 확인서 명단을 읽지 못했습니다.");
    const rec = scannedRecord(result);
    // 이어지는 명단에는 별도 활동명과 기간이 없으므로 머리칸을 사용하지 않는다.
    return result.cont ? { rows: rec.rows, page, continuation: true } : rec;
  } finally { await doc.close(); }
}

// files: File[] → 확인서 기록 목록. onProgress({ file, page, pages, done, total, phase })
export async function scanFiles(files, { onProgress, onForm, signal } = {}) {
  const workers = await getWorkers();
  const ocr = makeOcr(workers);
  const failed = [];
  const opened = [];
  for (const file of files) opened.push({ file, doc: await pagesOf(file) });
  const total = opened.reduce((sum, item) => sum + item.doc.count, 0);
  let done = 0;
  // 한 장의 글자를 일꾼들이 읽는 동안 다음 장 그림을 미리 준비해요(최대 2장 동시). 결과는 올린 순서대로 내보내요
  // 머리칸 없이 명단만 이어지는 쪽(명단이 길어 두 장이 된 확인서)은 바로 앞 쪽 확인서에 줄을 이어 붙여요
  // 앞 쪽 확인서는 다음 쪽이 이어지는 명단인지 볼 때까지 잡아 둬요
  let held = null;
  const flush = () => {
    if (!held) return;
    const rec = scannedRecord(held);
    held = null; onForm?.(rec);
  };
  const take = res => {
    if (res.fail) { flush(); failed.push(res.fail); return; }
    if (res.cont) {
      if (held && held.file === res.file && held.lastPage === res.page - 1 && res.read.rows.length) {
        // 명단이 이어진 쪽의 학생은 시작 쪽이 아닌 실제 원본 쪽을 열 수 있게 해요.
        const pageOffset = res.page - held.page;
        for (const row of res.read.rows) held.read.rows.push({ ...row, pageOffset });
        held.lastPage = res.page;
        return;
      }
      flush(); failed.push({ file: res.file, page: res.page, thumb: res.thumb, error: "앞 쪽 확인서에 이어지는 명단으로 보이지만 앞 쪽을 읽지 못했어요" }); return;
    }
    flush(); held = { ...res, lastPage: res.page };
  };
  let emit = Promise.resolve(); const inflight = [];
  for (const { file, doc } of opened) {
    for (let i = 0; i < doc.count; i++) {
      if (signal?.aborted) { await Promise.allSettled(inflight); await emit; flush(); opened.forEach(o => o.doc.close?.()); return { failed, stopped: true }; }
      onProgress?.({ file: file.name, page: i + 1, pages: doc.count, done, total });
      const job = processPage(file, doc, i, ocr);
      emit = emit.then(() => job).then(res => { done++; take(res); onProgress?.({ file: file.name, page: i + 1, pages: doc.count, done, total }); });
      const tracked = job.finally(() => { const k = inflight.indexOf(tracked); if (k >= 0) inflight.splice(k, 1); });
      inflight.push(tracked);
      if (inflight.length >= 2) await Promise.race(inflight);
    }
  }
  await Promise.allSettled(inflight); await emit; flush();
  opened.forEach(o => o.doc.close?.());
  onProgress?.({ done, total, finished: true });
  return { failed };
}

// 저장된 확인서 PDF에서 몇 쪽만 그림으로(미리보기·인쇄 공용). 반환: { 1부터 세는 쪽 번호: dataURL }
export async function renderPdfPages(blob, pages, width = 1100) {
  // 저장본의 문자열 쪽 번호도 pdf.js에는 정수로 건네고, 잘못된 번호나 중복은 건너뛰어요.
  const numbers = new Set();
  for (const value of pages ?? []) {
    const n = typeof value === "string" && /^\d+$/.test(value.trim()) ? Number(value) : value;
    if (Number.isSafeInteger(n) && n >= 1) numbers.add(n);
  }
  if (!numbers.size) return {};
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const workerUrl = (await import("pdfjs-dist/legacy/build/pdf.worker.min.mjs?url")).default;
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
  const task = pdfjs.getDocument({ data: await blob.arrayBuffer() });
  const out = {};
  try {
    const doc = await task.promise;
    for (const n of numbers) {
      if (n > doc.numPages) continue;
      const page = await doc.getPage(n);
      const canvas = document.createElement("canvas");
      try {
        const base = page.getViewport({ scale: 1 });
        const viewport = page.getViewport({ scale: width / base.width });
        canvas.width = Math.round(viewport.width);
        canvas.height = Math.round(viewport.height);
        const ctx = canvas.getContext("2d");
        ctx.fillStyle = "#fff";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        await page.render({ canvasContext: ctx, viewport }).promise;
        const url = canvas.toDataURL("image/jpeg", 0.8);
        if (url !== "data:,") out[n] = url;
      } finally {
        canvas.width = canvas.height = 0;
        page.cleanup();
      }
    }
  } finally { await task.destroy(); }
  return out;
}
