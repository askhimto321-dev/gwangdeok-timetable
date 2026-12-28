#!/usr/bin/env bash
# 화면 확인용 테스트 앱(저장소 대신 브라우저 sessionStorage를 쓰는 가짜 저장소). 저장소 루트에서: bash tools/harness/setup.sh && npx vite --config harness.config.js
# 끝나면 지우기: pkill -f "vite --config harness"; rm -rf hz harness.config.js
set -e
mkdir -p hz && cat > hz/storageMock.js <<'EOF'
export function watchStorage() { return () => {}; }
const K = k => "mock:" + k;
export async function readStorage(key, fallback) { try { const v = sessionStorage.getItem(K(key)); return v == null ? fallback : JSON.parse(v); } catch { return fallback; } }
export async function writeStorage(key, value) { sessionStorage.setItem(K(key), JSON.stringify(value)); return { ok: true }; }
export async function updateStorage(key, fallback, updater) { const cur = await readStorage(key, fallback); const next = updater(cur); await writeStorage(key, next); return { ok: true, value: next }; }
export async function updateStorageGroup(changes) {
  const group = new Map(await Promise.all(changes.map(async c=>[c.key, await readStorage(c.key, c.fallback)])));
  const values = changes.map(c=>c.withGroup ? c.updater(group.get(c.key),group) : c.updater(group.get(c.key)));
  await Promise.all(changes.map((c,i)=>writeStorage(c.key,values[i])));
  return {ok:true,values};
}
export async function listSnapshots(){return [];}
export async function readSnapshotValue(){throw new Error("테스트 스냅샷이 없습니다.");}
export async function readPriorSnapshotIndex(){return null;}
export async function readPriorCalendar(){return null;}
export async function uploadClassroomAttachment(file) { return { fileName: file.name, size: file.size, dataKey: "" }; }
export async function deleteClassroomAttachment() { return { ok: true }; }
EOF
cat > harness.config.js <<'EOF'
import base from "./vite.config.js";
import { fileURLToPath } from "node:url";
const mock = fileURLToPath(new URL("./hz/storageMock.js", import.meta.url));
// 색 변환 런타임(@kdjsx)은 미리 묶지 않는다: 묶으면 예전 uiMode.js가 캐시에 남아 화면 색이 실제와 달라진다.
export default { ...base, root: "hz", cacheDir: "hz/.vite", optimizeDeps: { exclude: ["@kdjsx/jsx-runtime", "@kdjsx/jsx-dev-runtime"] }, server: { port: 5174, strictPort: true, fs: { allow: [".."] } }, plugins: [...base.plugins, { name: "mock-storage", enforce: "pre", resolveId(src, importer) { if (src === "./storage.js" && importer && importer.includes("/src/")) return mock; } }] };
EOF
cat > hz/h.html <<'EOF'
<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:0;background:#f4f3f0"><div id="root" style="padding:16px 20px"></div><script type="module" src="./h.jsx"></script></body></html>
EOF
cat > hz/h.jsx <<'EOF'
import React from "react";
import { createRoot } from "react-dom/client";
import Handover from "../src/Handover.jsx";
const actor = { id: "t1", name: "[교사1]", roleGrade: "2" };
createRoot(document.getElementById("root")).render(<Handover actor={actor} isTeacher canManage canEditStructure accounts={{ teacher: [actor] }} showToast={() => {}} />);
EOF

for f in readBackup restoreBackup diagnoseStorageConnection readAdmissionDocument diagnoseAdmissionFileBackends uploadAdmissionDocument uploadAdmissionPdf deleteAdmissionPdf resetAnonymousAuth resetReadFailures; do echo "export async function $f() { return null; }" >> hz/storageMock.js; done
echo 'export async function listBackupKeys(){return [];} export async function listBackups(){return [];}' >> hz/storageMock.js
echo 'export function getFirebaseAuth() { return { currentUser: null }; }' >> hz/storageMock.js
echo 'const PDFS = new Map(); export async function saveVolunteerPdf(file) { const k = "pdf_" + PDFS.size; PDFS.set(k, file); return k; } export async function deleteVolunteerPdf(k) { PDFS.delete(k); return { ok: true }; } export async function readVolunteerPdf(k) { return PDFS.get(k); }' >> hz/storageMock.js
echo 'export function readStorageInBackground(k, f) { return readStorage(k, f); }' >> hz/storageMock.js
cat > hz/app.html <<H
<!doctype html><html><head><meta charset="utf-8"></head><body><div id="root"></div><script type="module" src="/@fs$PWD/src/main.jsx"></script></body></html>
H
ln -sfn ../public hz/public
