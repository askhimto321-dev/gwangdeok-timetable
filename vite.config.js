import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { fileURLToPath } from 'node:url'
import { execSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { compileSharedTheme } from './src/uiMode.js'
import { PATCH_NOTES, SHOW_DAYS } from './src/patchNotes.js'

// 큰 문자열을 모든 모듈에 주입하지 않고 필요한 파일 두 개만 빌드할 때 준비한다.
const staticUi = {
  name: 'kd-static-ui',
  apply: 'build',
  enforce: 'pre',
  transform(source, id) {
    if (id.endsWith('/src/uiMode.js')) {
      return { code: `const __KD_STATIC_THEME__ = ${JSON.stringify(compileSharedTheme())};\n${source}`, map: null }
    }
    if (id.endsWith('/src/patchNotes.js')) {
      // 자정의 시간대 차이를 넉넉히 포함한다. 실제 노출은 브라우저가 기존 기준으로 판단한다.
      const cutoff = Date.now() - (SHOW_DAYS + 1) * 86400000
      const notes = PATCH_NOTES.filter(note => !(Date.parse(note.date) < cutoff))
      const declaration = /^export const PATCH_NOTES = \[[\s\S]*?^\];/m
      if (!declaration.test(source)) return null
      return { code: source.replace(declaration, () => `export const PATCH_NOTES = ${JSON.stringify(notes)};`), map: null }
    }
  },
}

// 봉사활동 확인서 글자 읽기(OCR) 파일: 외부 CDN 없이 사이트에서 바로 받게 /ocr/ 아래로 내보냅니다.
const OCR_FILES = {
  'worker.min.js': 'node_modules/tesseract.js/dist/worker.min.js',
  'tesseract-core-simd-lstm.wasm.js': 'node_modules/tesseract.js-core/tesseract-core-simd-lstm.wasm.js',
  'kor.traineddata.gz': 'node_modules/@tesseract.js-data/kor/4.0.0_best_int/kor.traineddata.gz',
}
const ocrAssets = {
  name: 'kd-ocr-assets',
  configureServer(server) {
    server.middlewares.use((req, res, next) => {
      const name = (req.url || '').split('?')[0].replace(/^\/ocr\//, '')
      if (!req.url?.startsWith('/ocr/') || !OCR_FILES[name]) return next()
      res.setHeader('Content-Type', name.endsWith('.js') ? 'text/javascript' : 'application/octet-stream')
      res.end(readFileSync(fileURLToPath(new URL(`./${OCR_FILES[name]}`, import.meta.url))))
    })
  },
  generateBundle() {
    for (const [name, src] of Object.entries(OCR_FILES)) this.emitFile({ type: 'asset', fileName: `ocr/${name}`, source: readFileSync(fileURLToPath(new URL(`./${src}`, import.meta.url))) })
  },
}

// 배포 확인용 빌드 표시: Netlify가 주는 커밋(COMMIT_REF) 또는 로컬 git 커밋 + 빌드 시각.
// 사이트 <html data-build="…">와 index.html의 <meta name="kd-build">로 어느 버전이 올라갔는지 확인합니다.
const commit = (process.env.COMMIT_REF || (() => { try { return execSync('git rev-parse HEAD').toString().trim() } catch { return 'local' } })()).slice(0, 7)
const BUILD_ID = `${commit}-${new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '')}`

export default defineConfig({
  // JSX를 src/kdjsx의 런타임으로 컴파일해 화면 모드(기존/다크/라이트)별 색 변환을 한 곳에서 처리합니다.
  plugins: [
    react({ jsxImportSource: '@kdjsx' }),
    ocrAssets,
    staticUi,
    { name: 'kd-build-meta', transformIndexHtml: html => html.replace('</head>', `  <meta name="kd-build" content="${BUILD_ID}">\n</head>`) },
  ],
  define: { __KD_BUILD__: JSON.stringify(BUILD_ID) },
  resolve: {
    alias: {
      '@kdjsx/jsx-runtime': fileURLToPath(new URL('./src/kdjsx/jsx-runtime.js', import.meta.url)),
      '@kdjsx/jsx-dev-runtime': fileURLToPath(new URL('./src/kdjsx/jsx-dev-runtime.js', import.meta.url)),
    },
  },
})
