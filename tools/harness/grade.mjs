// 성적 산출 화면 찍기(가짜 자료만, 바깥 주소는 막아요). 먼저: bash tools/harness/setup.sh && npx vite --config harness.config.js (포트 5174)
// 쓰는 법: ZONE="성적 산출" node tools/harness/grade.mjs <저장폴더> light-new|dark
//   LOOK=dashboard|list|lookup|classes  결과 보기 방식      CLICKS="3결과|…"  차례로 누를 버튼·탭 이름(앞부분)
//   SORT=class  정렬 고르기,  PICK=<선택자> 누르기,  SEL=<선택자> 그 위치로 스크롤,  COLS=1 표 칸 너비 출력
//   W=1366 H=900 화면 크기,  NAME=파일이름,  CSS=덧입힐 css 파일(시안 비교),  FULL=1 전체 페이지
// 가짜 자료: 교사 [교사A](관리자) · 2학년 6반×24명 · 지필 2회 + 수행 3영역(만점 10/20/20).
// 3단계(결과)는 확인 게이트가 있어서, 찍을 때만 TeacherGradeAnalyzer.jsx의 gatePassed를 잠깐 true로 바꾸고 커밋 전에 되돌려요.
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
await p.evaluate((LOOK) => {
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
  { let seed=7; const r=()=>(seed=(seed*16807)%2147483647)/2147483647;
    const mk=(t,o)=>{const st={}; for(let c=1;c<=6;c++)for(let n=1;n<=24;n++){const sid=`2${String(c).padStart(2,"0")}${String(n).padStart(2,"0")}`; st[sid]={sid,classNumber:c,number:n,score:Math.round((30+r()*68)*10)/10,status:""};} return {id:`written:2026:2:2:과목:${t}`,kind:"written",fileName:"x.xlsx",title:t,subject:"수학Ⅱ",year:2026,semester:2,grade:2,maxScore:100,weight:25,students:st,uploadedAt:"2026-12-01T00:00:00Z",order:o};};
    const MX=[10,20,20]; const areas=[0,1,2].map(i=>({id:`area-${i}`,name:[`수학적 개념을 유기적으로 연결하는 탐구과정 기록하기`,`진로와 관련된 복합적 현상을 미적분으로 탐구하기`,`수학적 추론을 바탕으로 논리적 근거를 통한 실생활 문제 분석하기`][i],maxScore:MX[i],weight:MX[i],order:i}));
    const ps={}; for(let c=1;c<=6;c++)for(let n=1;n<=24;n++){const sid=`2${String(c).padStart(2,"0")}${String(n).padStart(2,"0")}`; const sc={}; areas.forEach(a=>sc[a.id]=Math.round(a.maxScore*(0.4+r()*0.6))); ps[sid]={sid,classNumber:c,number:n,neisId:"",name:`[학생${c}-${n}]`,scores:sc,total:Object.values(sc).reduce((a,b)=>a+b,0),note:""};}
    const perf={id:"performance:2026:2:2:과목:1-6",kind:"performance",fileName:"p.xlsx",subject:"수학Ⅱ",year:2026,semester:2,grade:2,classes:[1,2,3,4,5,6],areas,students:ps,uploadedAt:"2026-12-01T00:00:00Z"};
    const ws={written:[mk("1차 정기시험",1),mk("2차 정기시험",2)],performance:[perf],settings:{gradeSystem:5,courseType:"common",achievementMode:"fixed",tieItemCount:3,plannedWritten:[],plannedPerformance:[],workspaceMeta:{year:2026,semester:2,grade:2,subject:"수학Ⅱ"}},tieScores:{},studentOverrides:{}};
    localStorage.setItem("kd_teacher_grade_workspace_v2_tadmin_2",JSON.stringify({activeId:"w1",workspaces:{w1:ws}}));
    
    localStorage.setItem("kd_grade_result_look",LOOK);
  }
}, process.env.LOOK||"dashboard");
await p.reload(); await p.waitForTimeout(3500);
const inputs = p.locator("input:not([type=checkbox])");
if (await inputs.count() >= 2) { await inputs.nth(0).fill("tadmin"); await inputs.nth(1).fill("pw1234"); await p.getByRole("button", { name: "로그인", exact: true }).click().catch(() => {}); await p.waitForTimeout(3500); }
const dismiss = async () => { for (let i = 0; i < 4; i++) { const d = p.locator("[role=dialog][aria-modal=true]"); if (!(await d.count())) return; const btn = d.first().getByRole("button", { name: /확인했어요|닫기|나중에|확인|취소/ }).first(); if (await btn.count()) await btn.click().catch(() => {}); else await p.keyboard.press("Escape"); await p.waitForTimeout(400); } };
await dismiss();
const tab = process.env.TAB || (process.env.ZONE ? "선생님 ZONE" : "");
if (tab) { await p.getByRole("button", { name: tab, exact: true }).first().click().catch(e => errs.push("TAB " + e.message.split("\n")[0])); await p.waitForTimeout(1500); await dismiss(); }
if (process.env.ZONE) { await p.evaluate(l => { const b = [...document.querySelectorAll("button")].filter(x => x.textContent.trim().startsWith(l) && x.offsetParent); b[0]?.click(); }, process.env.ZONE); await p.waitForTimeout(2500); await dismiss(); }
for (const c of (process.env.CLICKS||"").split("|").filter(Boolean)) { await p.evaluate(l => { const b = [...document.querySelectorAll("button,[role=tab]")].filter(x => x.textContent.trim().startsWith(l) && x.offsetParent); if (b[0]) return b[0].click(); const o = [...document.querySelectorAll("select option")].find(x => x.textContent.trim().startsWith(l) && x.parentElement.offsetParent); if (o) { o.parentElement.value = o.value; o.parentElement.dispatchEvent(new Event("change", { bubbles: true })); } }, c); await p.waitForTimeout(1500); await dismiss(); }
console.log("overflow", JSON.stringify(await p.evaluate(() => [...document.querySelectorAll(".tg-table-scroll,.kgr-main,main,.teacher-grade-analyzer")].map(e => [e.className.slice(0,40), e.scrollWidth, e.clientWidth, e.scrollHeight, e.clientHeight]))));
if (process.env.COLS) console.log("cols", JSON.stringify(await p.evaluate(() => [...document.querySelectorAll(".teacher-grade-result-table thead th")].map(th => [th.textContent.trim(), Math.round(th.getBoundingClientRect().width), getComputedStyle(th).minWidth]))));
if (process.env.CSS) await p.addStyleTag({ content: fs.readFileSync(process.env.CSS, "utf8") });
await p.waitForTimeout(600);
const name = `${OUT}${process.env.NAME || (process.env.ZONE || tab || "home").replace(/[^가-힣A-Za-z0-9]+/g, "_")}-${MODE}.png`;
if (process.env.SORT) { await p.locator("select[aria-label=정렬]").first().selectOption(process.env.SORT).catch(e=>console.log("sorterr",e.message)); await p.waitForTimeout(600); }
if (process.env.PICK) { await p.locator(process.env.PICK).first().click().catch(()=>{}); await p.waitForTimeout(600); }
if (process.env.SEL) { await p.evaluate(s => { const e=document.querySelector(s); if(e){ e.scrollIntoView({block:"start"}); window.scrollBy(0,-90); document.querySelectorAll("main,.kd-main,[class*=scroll]").forEach(x=>{}); } }, process.env.SEL); await p.waitForTimeout(400); }
await p.screenshot({ path: name, fullPage: !!process.env.FULL });
console.log("saved", name);
if (errs.length) console.log("errors", errs.join("\n").slice(0, 800));
await b.close();
