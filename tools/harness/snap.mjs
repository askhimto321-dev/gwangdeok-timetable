// 테스트 앱 화면 찍기(실제 사이트·자료 없이). 먼저 tools/harness/setup.sh로 테스트 앱을 켜요.
// 쓰는 법: node tools/harness/snap.mjs <저장폴더> [dark|light-new]
//   ZONE="생기부 작성"   선생님 ZONE 왼쪽 메뉴 이름(없으면 TAB만)
//   TAB="최소성취수준"   상단 탭 이름
//   W=1366 H=800        화면 크기,  NAME=파일이름,  CSS=추가할 css 파일(시안 비교용)
// 가짜 자료: 교사(담임 2-1) · 학생 14명 · 최성보 · 생기부 반 글 몇 칸. 학생·교사 이름은 [학생1]처럼 예시예요.
// 바깥 주소(localhost 밖)는 모두 막아요.
import { chromium } from "/opt/node22/lib/node_modules/playwright/index.mjs";
import fs from "node:fs";

const OUT = (process.argv[2] || "./shots").replace(/\/?$/, "/");
const MODE = process.argv[3] === "light" ? "light-new" : process.argv[3] || "dark";
fs.mkdirSync(OUT, { recursive: true });
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: +(process.env.W || 1366), height: +(process.env.H || 800) } });
p.setDefaultTimeout(6000);
const errs = [];
p.on("pageerror", e => errs.push("PAGEERR " + e.message));
await p.route("**/*", r => (r.request().url().startsWith("http://localhost:5174/") ? r.continue() : r.abort()));
await p.route(/\/api\/auth\/(login|session)/, r => r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true, kind: "admin", id: "tadmin", roles: [{ kind: "admin", id: "tadmin" }, { kind: "teacher", id: "tadmin" }], session: "fake" }) }));
await p.addInitScript(m => { try { localStorage.setItem("kd_ui_mode", m); localStorage.setItem("kd_ui_mode_default_v2", "light-new"); } catch {} }, MODE);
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
if (process.env.CSS) await p.addStyleTag({ content: fs.readFileSync(process.env.CSS, "utf8") });
await p.waitForTimeout(600);
const name = `${OUT}${process.env.NAME || (process.env.ZONE || tab || "home").replace(/[^가-힣A-Za-z0-9]+/g, "_")}-${MODE}.png`;
await p.screenshot({ path: name, fullPage: !!process.env.FULL });
console.log("saved", name);
if (errs.length) console.log("errors", errs.join("\n").slice(0, 800));
await b.close();
