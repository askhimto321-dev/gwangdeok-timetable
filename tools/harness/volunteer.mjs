// 봉사활동 화면 찍기(가짜 자료만, 바깥 주소는 막아요). 먼저: bash tools/harness/setup.sh && npx vite --config harness.config.js (포트 5174)
// 쓰는 법: ZONE="생기부 작성" CLICKS="봉사활동|나이스" node tools/harness/volunteer.mjs <저장폴더> light|dark
//   CLICKS  차례로 누를 버튼·탭 이름(앞부분, |로 구분)   POPUP=<버튼 글자> 새 창(인쇄 화면 등)을 popup.png로
//   W·H·NAME·CSS·FULL 은 grade.mjs와 같아요.
// 가짜 자료: 교사 [교사A](관리자, 2-1 담임) · 확인서 몇 장(가짜 이미지) · 나이스 누가기록 2학년 3개 반.
import { chromium } from "/opt/node22/lib/node_modules/playwright/index.mjs";
import fs from "node:fs";

const OUT = (process.argv[2] || "./shots").replace(/\/?$/, "/");
const MODE = process.argv[3] || "dark";
fs.mkdirSync(OUT, { recursive: true });
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: +(process.env.W || 1366), height: +(process.env.H || 800) } });
p.setDefaultTimeout(6000);
const errs = [];
p.on("pageerror", e => errs.push("PAGEERR " + e.message));
await p.route("**/*", r => (r.request().url().startsWith("http://localhost:5174/") ? r.continue() : r.abort()));
await p.route(/\/api\/auth\/(login|session)/, r => r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true, kind: "admin", id: "tadmin", roles: [{ kind: "admin", id: "tadmin" }, { kind: "teacher", id: "tadmin" }], session: "fake" }) }));
await p.context().addInitScript(() => { window.print = () => {}; });
await p.addInitScript(m => { try { localStorage.setItem("kd_ui_mode", m); } catch {} }, MODE);
await p.goto("http://localhost:5174/app.html");
await p.waitForTimeout(500);
await p.evaluate(() => {
  const set = (k, v) => sessionStorage.setItem("mock:" + k, JSON.stringify(v));
  set("kd_accounts_public", { admin: [], teacher: [{ id: "tadmin", name: "[교사A]", teacherRole: "homeroom", roleGrade: "2", homeroomClass: "1", adminPermissions: ["all"] }], students: [], departments: [], monitors: [], classView: [] });
  const subs = ["경제", "독서와 작문", "미적분Ⅰ", "법과 사회", "물질과 에너지", "스포츠 문화", "영어Ⅱ"];
  const students = {}, roster = {}, rec = {};
  for (let i = 1; i <= 14; i++) {
    const sid = String(20100 + i);
    students[sid] = { name: `[학생${i}]`, subjects: subs.filter((_, k) => (i + k) % 3 === 0).map(s => ({ subject: s, credit: 48, total: 48 })) };
    roster[sid] = { name: `[학생${i}]`, class: "1", number: i };
    if (i <= 9) rec[sid] = { autonomy: { t: "학급 자치회 행사에서 역할을 나누어 맡고 진행 순서를 정리함.", at: "2026-12-10", by: "x" } };
  }
  set("kd_min_prevent_v1:2026:2", { baseDate: "2026-12-01", endDate: "2027-01-06", offDays: [], students, absences: {}, programs: {}, sessions: {}, teachers: {}, teacherOf: {}, maxHours: {}, uploads: {} });
  set("kd_roster", { "2-sem2": roster });

  const mkRows = (cls, n, h) => Array.from({ length: n }, (_, k) => ({ grade: 2, cls, no: k + 1, name: `[학생${cls * 100 + k + 1}]`, hours: h, struck: false, warn: [] }));
  const more = [];
  for (let c = 1; c <= 4; c++) more.push({ id: "pre" + c, file: "2026학년도 1학기 봉사활동 사전 교육(1~3학년).pdf", page: c, content: "봉사활동 사전교육", start: "2026-03-06", end: "", place: "광덕고등학교", areaMode: "auto", rows: mkRows(c, 6, 1) });
  more.push({ id: "cafe", file: "2026학년도 2학기 학생 주도 프로젝트 봉사 활동 실시 확인서.pdf", page: 11, content: "교내 카페 운영", start: "2026-04-06", end: "2026-11-03", place: "광덕고등학교", areaMode: "auto", issue: { tags: ["서명·도장"], text: "담당 교사 서명 빠짐", at: Date.parse("2026-12-15T11:00:00"), by: "[교사A]" }, reviewed: { at: Date.parse("2026-12-14T10:00:00"), by: "[교사A]" }, rows: mkRows(2, 4, 8) });
  more.push({ id: "safe", file: "2026-2학기 학생 봉사 활동(1~3학년)(1).pdf", page: 16, content: "교내 외 안전.질서 활동", start: "2026-03-03", end: "2027-01-06", place: "광덕고등학교", areaMode: "auto", rows: [...mkRows(1, 3, 4), { grade: 2, cls: 3, no: 2, name: "[학생302]", hours: 4, struck: false, warn: ["no"] }] });
  const neisRows = [];
  for (let c = 1; c <= 3; c++) for (let k = 1; k <= 6; k++) neisRows.push({ grade: 2, cls: c, no: k, name: `[학생${c * 100 + k}]`, start: "2026-03-06", end: "", area: "자율·자치활동", content: c === 2 && k === 1 ? "봉사 활동 사전 교육(1학기)" : "봉사활동 사전교육", place: "", hours: c === 2 && k === 3 ? 2 : 1 });
  set("kd_volunteer_v1:2026", { neis: { rows: neisRows, at: Date.parse("2026-12-10T09:00:00"), by: "[교사A]", classes: { "2-1": { file: "2학년1반 누가기록.xls", at: Date.parse("2026-12-10T09:00:00"), by: "[교사A]" }, "2-2": { file: "2학년2반 누가기록.xls", at: Date.parse("2026-12-11T09:00:00"), by: "[교사B]" }, "2-3": { file: "2학년3반 누가기록.xls", at: Date.parse("2026-12-11T09:30:00"), by: "[교사B]" } } }, pdfs: [{ key: "kd_volunteer_pdf_x", name: "2026학년도 1학기 봉사활동 사전 교육(1~3학년).pdf", size: 2400000, at: Date.parse("2026-12-09T09:00:00"), by: "[교사A]" }], forms: [...more, 
    { id: "f1", file: "확인서.pdf", page: 1, content: "칠판 정리 도우미", start: "2026-08-13", end: "2026-12-31", place: "광덕고등학교", areaMode: "auto", inCurriculum: true, issue: { tags: ["날짜", "시간"], text: "종료일이 12월 31일로 적혀 있어 담당 선생님께 다시 받기로 함\n2-1-3 [학생3]: 시간 확인서 5 / 나이스 4", at: Date.parse("2026-12-15T10:00:00"), by: "[교사A]" }, rows: [
      { grade: 2, cls: 1, no: 2, name: "[학생2]", hours: 5, struck: false, warn: [], checked: true, checkedAt: Date.parse("2026-12-15T14:20:00"), checkedBy: "[교사A]" },
      { grade: 2, cls: 1, no: 3, name: "[학생3]", hours: 5, struck: false, warn: ["cls"] },
      { grade: 2, cls: 1, no: 4, name: "[학생4]", hours: 0, struck: true, autoStruck: "0시간", warn: [], checked: true },
      { grade: 2, cls: 1, no: 5, name: "[학생5]", hours: 5, struck: false, warn: [], readName: "[학생오]", checked: true, checkedAt: Date.parse("2026-12-16T09:05:00"), checkedBy: "[교사A]" } ] } ] });

  { const c = document.createElement("canvas"); c.width = 800; c.height = 1130; const x = c.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, 800, 1130); x.strokeStyle = "#333"; x.lineWidth = 2; for (let y = 120; y < 1100; y += 40) { x.beginPath(); x.moveTo(40, y); x.lineTo(760, y); x.stroke(); } x.fillStyle = "#111"; x.font = "bold 36px sans-serif"; x.fillText("봉사활동 실시 확인서 (가짜)", 160, 80);
    const mk = (w, h, t) => { const d = document.createElement("canvas"); d.width = w; d.height = h; const y = d.getContext("2d"); y.fillStyle = "#fff"; y.fillRect(0, 0, w, h); y.strokeStyle = "#333"; y.lineWidth = 2; y.strokeRect(2, 2, w - 4, h - 4); for (let k = 1; k < 6; k++) { y.beginPath(); y.moveTo(k * w / 6, 0); y.lineTo(k * w / 6, h); y.stroke(); } y.fillStyle = "#111"; y.font = "bold 24px sans-serif"; y.fillText(t, 20, h / 2 + 8); return d.toDataURL("image/jpeg", 0.7); };
    set("kd_volunteer_img_v1:2026:f1", { preview: mk(800, 160, "기간 2026.08.13 ~ 2026.12.31  장소 (가짜)"), rows: { 1: mk(800, 48, "1   2   1   3   [학생3]   5"), 3: mk(800, 48, "3   2   1   5   [학생오]   5") } }); }
  set("kd_rec_hr_v1:2026:2-1", { students: rec, activities: [] });
});
await p.reload(); await p.waitForTimeout(3500);
const inputs = p.locator("input:not([type=checkbox])");
if (await inputs.count() >= 2) { await inputs.nth(0).fill("tadmin"); await inputs.nth(1).fill("pw1234"); await p.getByRole("button", { name: "로그인", exact: true }).click().catch(() => {}); await p.waitForTimeout(3500); }
const dismiss = async () => { for (let i = 0; i < 4; i++) { const d = p.locator("[role=dialog][aria-modal=true]"); if (!(await d.count())) return; const btn = d.first().getByRole("button", { name: /확인했어요|닫기|나중에|확인|취소/ }).first(); if (await btn.count()) await btn.click().catch(() => {}); else await p.keyboard.press("Escape"); await p.waitForTimeout(400); } };
await dismiss();
const tab = process.env.TAB || (process.env.ZONE ? "선생님 ZONE" : "");
if (tab) { await p.getByRole("button", { name: tab, exact: true }).first().click().catch(e => errs.push("TAB " + e.message.split("\n")[0])); await p.waitForTimeout(1500); await dismiss(); }
if (process.env.ZONE) { await p.evaluate(l => { const b = [...document.querySelectorAll("button")].filter(x => x.textContent.trim().startsWith(l) && x.offsetParent); b[0]?.click(); }, process.env.ZONE); await p.waitForTimeout(2500); await dismiss(); }
if (process.env.CLICKS) for (const t of process.env.CLICKS.split("|")) { await p.evaluate(l => { const b = [...document.querySelectorAll("button,[role=tab]")].filter(x => x.textContent.trim().startsWith(l) && x.offsetParent); (b.find(x => x.getAttribute("role")==="tab") || b[b.length-1])?.click(); }, t); await p.waitForTimeout(900); }
if (process.env.CSS) await p.addStyleTag({ content: fs.readFileSync(process.env.CSS, "utf8") });
await p.waitForTimeout(600);
if (process.env.POPUP) { const pp = p.context().waitForEvent("page"); await p.evaluate(l => { const b = [...document.querySelectorAll("button")].filter(x => x.textContent.includes(l) && x.offsetParent); b[0]?.click(); }, process.env.POPUP); const w = await pp; await w.setViewportSize({ width: 1200, height: 850 }); await w.waitForTimeout(2500); await w.screenshot({ path: OUT + "popup.png", fullPage: true }); console.log("popup saved"); }
const name = `${OUT}${process.env.NAME || (process.env.ZONE || tab || "home").replace(/[^가-힣A-Za-z0-9]+/g, "_")}-${MODE}.png`;
await p.screenshot({ path: name, fullPage: !!process.env.FULL });
console.log("saved", name);
if (errs.length) console.log("errors", errs.join("\n").slice(0, 800));
await b.close();
