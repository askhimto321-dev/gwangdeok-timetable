// 브라우저에서 확인서 PDF·사진을 읽어요(파일은 서버로 보내지 않고 이 컴퓨터 안에서만 처리).
import { toGray, findSkew, rotate, locateForm, readForm, formRecord } from "./volunteerOcr.js";

const OCR_BASE = "/ocr";
const TARGET_W = 1654; // A4 200dpi 너비

let workersPromise = null;
async function getWorkers() {
  if (!workersPromise) workersPromise = (async () => {
    const { createWorker } = await import("tesseract.js");
    const opts = { workerPath: `${OCR_BASE}/worker.min.js`, corePath: `${OCR_BASE}/tesseract-core-simd-lstm.wasm.js`, langPath: OCR_BASE, gzip: true, workerBlobURL: false };
    // 글자(이름·활동 내용)는 한국어, 숫자는 영어 모델이 더 정확해요. 숫자는 한국어 모델로 한 번 더 읽어 엇갈리면 확인 표시
    const [text, digit, digit2] = await Promise.all([createWorker("kor", 1, opts), createWorker("eng", 1, opts), createWorker("kor", 1, opts)]);
    await text.setParameters({ tessedit_pageseg_mode: "7" });
    await digit.setParameters({ tessedit_char_whitelist: "0123456789", tessedit_pageseg_mode: "7" });
    await digit2.setParameters({ tessedit_char_whitelist: "0123456789", tessedit_pageseg_mode: "7" });
    return { text, digit, digit2 };
  })().catch(error => { workersPromise = null; throw error; });
  return workersPromise;
}

export async function closeScanner() {
  if (!workersPromise) return;
  try { const w = await workersPromise; await Promise.all([w.text.terminate(), w.digit.terminate(), w.digit2.terminate()]); } catch { /* 이미 닫힘 */ }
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

function makeOcr(workers) {
  return async (cell, mode) => {
    const canvas = cropCanvas(cell);
    if (mode === "text") { const r = await workers.text.recognize(canvas); return { text: r.data.text, conf: r.data.confidence }; }
    const first = (text => (text.match(/\d+/) || [""])[0]);
    const [a, b] = await Promise.all([workers.digit.recognize(canvas), workers.digit2.recognize(canvas)]);
    const x = first(a.data.text), y = first(b.data.text);
    return { text: x || y, conf: x && x === y ? 95 : 40 };
  };
}

// 회색 배열 일부를 작은 그림(검토용)으로
function previewUrl(g, w, box, scale = 0.6) {
  const cw = box.x1 - box.x0, ch = box.y1 - box.y0;
  const src = cropCanvas({ g, w, ...box }, 0);
  const canvas = document.createElement("canvas"); canvas.width = Math.round(cw * scale); canvas.height = Math.round(ch * scale);
  canvas.getContext("2d").drawImage(src, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", 0.72);
}

async function pagesOf(file) {
  const name = file.name || "";
  if (/\.pdf$/i.test(name) || file.type === "application/pdf") {
    const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
    const workerUrl = (await import("pdfjs-dist/legacy/build/pdf.worker.min.mjs?url")).default;
    pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
    const doc = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise;
    return { count: doc.numPages, render: async i => {
      const page = await doc.getPage(i + 1); const base = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: TARGET_W / base.width });
      const canvas = document.createElement("canvas"); canvas.width = Math.round(viewport.width); canvas.height = Math.round(viewport.height);
      const ctx = canvas.getContext("2d"); ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvasContext: ctx, viewport }).promise; page.cleanup();
      return canvas;
    }, close: () => doc.destroy() };
  }
  const bitmap = await createImageBitmap(file);
  return { count: 1, render: async () => {
    const scale = TARGET_W / bitmap.width; const canvas = document.createElement("canvas");
    canvas.width = TARGET_W; canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height); return canvas;
  }, close: () => bitmap.close?.() };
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
  for (const { file, doc } of opened) {
    for (let i = 0; i < doc.count; i++) {
      if (signal?.aborted) { doc.close?.(); return { failed, stopped: true }; }
      onProgress?.({ file: file.name, page: i + 1, pages: doc.count, done, total });
      try {
        const canvas = await doc.render(i);
        const w = canvas.width, h = canvas.height;
        let g = toGray(canvas.getContext("2d").getImageData(0, 0, w, h));
        g = rotate(g, w, h, findSkew(g, w, h));
        const layout = locateForm(g, w, h);
        if (!layout) { failed.push({ file: file.name, page: i + 1 }); }
        else {
          const read = await readForm(g, w, h, layout, ocr);
          const rec = formRecord(read, { file: file.name, page: i + 1 });
          // 검토용: 줄마다 원본 조각(이 화면에서만 쓰고 저장하지 않아요)
          rec.preview = previewUrl(g, w, { x0: layout.V[0], x1: layout.V[12], y0: layout.fields[0][0], y1: layout.fields[6][1] });
          rec.rows = rec.rows.map(row => ({ ...row, crop: row.box ? previewUrl(g, w, { x0: row.box.x0, x1: row.box.x1, y0: row.box.y0, y1: row.box.y1 }, 0.5) : "" }));
          onForm?.(rec);
        }
      } catch (error) { failed.push({ file: file.name, page: i + 1, error: String(error?.message || error) }); }
      done++;
    }
    doc.close?.();
  }
  onProgress?.({ done, total, finished: true });
  return { failed };
}
