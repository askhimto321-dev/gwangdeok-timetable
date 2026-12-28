// 추가학습 운영 계획·출석부·총괄표 인쇄(PDF 저장). 한글 파일과 같은 시수와 명단을 쓴다.
import { defaultSplit, planHoursError } from "./addPlanHwpx.js";
import { attendancePages, sessionMethods, summaryHours, summaryPages } from "./addAttendHwpx.js";
import { hoursIn, printDates } from "./addDates.js";
import { BOOK_CSS, printFrame } from "./bookPrint.js";

const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const cells = (n, html = "<td></td>") => html.repeat(n);
const heading = (p, title) => `${esc(p.year)}학년도 ${esc(p.sem)}학기 ( ${esc(p.subject)} ) ${title}`;

function bookPage(plan, { teacher, from, students }) {
  const split = plan.split || defaultSplit(plan.credit), methods = sessionMethods(plan), n = methods.length;
  return `<section class="pg"><h1>${heading(plan, "추가학습 출석부")}</h1><p class="t">담당교사 : ${esc(teacher) || cells(7, "&nbsp;")} (인)</p>
  <table class="info"><colgroup><col class="i-cr"><col class="i-kd"><col><col><col></colgroup>
  <tr><th>학점</th><th>구분</th><th>정서적 지원 프로그램<br>(학년 공통)</th><th>보충과제 부여</th><th>온라인 콘텐츠 수강</th></tr>
  <tr><td>${esc(plan.credit)}</td><td>시수</td>${["emo", "task", "online"].map(k => `<td>${Number(split[k]) || 0}</td>`).join("")}</tr></table>
  <table class="bk add"><colgroup><col class="c-no"><col class="c-sid"><col class="c-nm"><col class="c-lb">${cells(n, "<col>")}<col class="c-tot"></colgroup>
  <thead><tr><th rowspan="4">순<br>번</th><th rowspan="4">학번</th><th rowspan="4">이름<br>(서명)</th><th class="lb">차시</th>${methods.map((_, i) => `<th>${i + 1}</th>`).join("")}<th rowspan="4">총계</th></tr>
  <tr><th class="lb">운영방법</th>${methods.map(m => `<td class="mt">${esc(m)}</td>`).join("")}</tr>
  <tr><th class="lb">날짜</th>${printDates(plan, teacher).map(d => `<td class="dt">${d}</td>`).join("")}</tr>
  <tr><th class="lb dg"><span>운영시수</span><span>참여시간</span></th>${cells(n, "<td>1</td>")}</tr></thead>
  <tbody>${students.map((s, k) => `<tr class="hi"><td rowspan="2">${from + k + 1}</td><td rowspan="2">${esc(s.sid)}</td><td class="nm">${esc(s.name)}</td><td rowspan="2" class="lb"></td>${methods.map((_, i) => `<td rowspan="2"${s.hours?.[i] === 0 ? ' class="no"' : ""}>${s.hours?.[i] ?? ""}</td>`).join("")}<td rowspan="2"><b>${hoursIn(s.hours) ?? ""}</b></td></tr><tr class="lo"><td class="sg"></td></tr>`).join("")}</tbody></table></section>`;
}
// 날짜를 다 정한 운영방법의 참여시수만 적고 나머지는 비운다.
const sumCells = (plan, s) => { const { hours, sum } = summaryHours(plan, s); return [...hours, sum].map(h => `<td>${h ?? ""}</td>`).join(""); };
const sumPage = (plan, { students, from }) => `<section class="pg sumpg${students.length > 30 ? " dense" : ""}"><h1 class="sum">${heading(plan, "추가학습 참여시수 총괄표")}</h1>
  <table class="add"><colgroup><col style="width:7%"><col style="width:11%"><col style="width:15%"><col style="width:22%"><col style="width:16%"><col style="width:19%"><col></colgroup>
  <thead><tr><th>순번</th><th>학번</th><th>이름</th><th>정서적 지원 프로그램<br>(학년 공통)</th><th>보충과제 부여</th><th>온라인 콘텐츠 수강</th><th>총계</th></tr></thead>
  <tbody>${students.map((s, k) => `<tr><td>${from + k + 1}</td><td>${esc(s.sid)}</td><td>${esc(s.name)}</td>${sumCells(plan, s)}</tr>`).join("")}</tbody></table></section>`;

// plans: buildAddAttendHwpx와 같다. 확정한 학생이 있는 과목만, 학생 수만큼 줄을 그린다.
export function attendHtml(plans, part = "book") {
  plans.forEach(plan => { const issue = planHoursError(plan); if (issue) throw new Error(`${plan.subject || "계획서"} · ${issue}`); });
  return plans.filter(p => p.targets?.length)
    .flatMap(p => part === "sum" ? summaryPages(p.targets).map(page => sumPage(p, page)) : attendancePages(p.targets).map(page => bookPage(p, page))).join("");
}

const ADD_CSS = `
  body{margin:0}table.add th,table.add td{box-sizing:border-box}table.add{margin-bottom:0}table.bk.add{border:1.6px solid #111}table.bk.add col.c-no{width:32px}table.bk.add col.c-sid{width:60px}table.bk.add col.c-nm{width:92px}table.bk.add col.c-lb{width:84px}table.bk.add col.c-tot{width:46px}
  table.bk.add thead th{font-size:12px}table.bk.add thead th.lb{font-size:11px}table.bk.add thead td{height:20px}table.bk.add thead td.mt{padding:4px 1px;font-size:9.5px;font-weight:700;letter-spacing:-.05em;white-space:nowrap}
  table.bk.add tr.hi td,table.bk.add tr.lo td,table.bk.add tr.hi td.nm,table.bk.add tr.lo td.sg{height:26px;padding:2px 4px}table.bk.add tbody tr{break-inside:avoid}table.bk.add tr.hi{break-after:avoid}
  table.bk.add thead td.dt{padding:2px 0;font-size:11px;font-weight:700;white-space:nowrap}
  .dg{height:42px;padding:3px 4px!important;background:linear-gradient(to top right,transparent calc(50% - .5px),#333 calc(50% - .5px),#333 calc(50% + .5px),transparent calc(50% + .5px)) padding-box,#dcefe8!important}
  .dg span{display:block;font-size:10px;line-height:1.2;text-align:right}.dg span+span{margin-top:9px;text-align:left}
  .sumpg table.add{table-layout:fixed}.sumpg table.add th,.sumpg table.add td{height:28px;font-size:12px;word-break:keep-all}.sumpg table.add tbody td{background:none!important;padding:2px}.sumpg.dense table.add tbody td{height:22px;padding:1px 2px;line-height:1.25}`;
const PLAN_CSS = `
  @page{size:A4 portrait;margin:14mm 13mm}*{box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact}
  body{margin:0;font:12.5px/1.55 "Malgun Gothic","Apple SD Gothic Neo",sans-serif;color:#111;word-break:keep-all}
  .kap-pv-pages+.kap-pv-pages,.pg+.pg{break-before:page}
  h1{margin:0 0 18px;padding:11px 0;border-top:3px solid #2f4f8f;border-bottom:3px solid #c0504d;text-align:center;font-size:20px}h2{margin:16px 0 7px;font-size:15px;break-after:avoid}
  .who{margin:0 0 12px;text-align:right;font-weight:700}.ln{margin:5px 0 5px 10px;font-weight:700;break-after:avoid}
  table{width:100%;margin:6px 0;border-collapse:collapse;font-size:12px}th,td{padding:5px;border:1px solid #333;text-align:center;vertical-align:middle}thead{display:table-header-group}tr{break-inside:avoid}thead th{background:#e2f0d9}
  .rows th{white-space:nowrap}.rows td.l{text-align:left;overflow-wrap:anywhere}.rows .lk{font-size:10.5px;word-break:break-all}.rows .empty{visibility:hidden}
  .nt{margin:4px 0 0;padding:0;list-style:none;font-size:11.5px}.pn{display:none}`;

function print(title, css, body) {
  const w = printFrame();
  w.document.write(`<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>${esc(title)}</title><style>${css}</style></head><body>${body}<script>window.onload=()=>window.print()</script></body></html>`);
  w.document.close();
}
export function printAttend(plans, part, title) {
  const body = attendHtml(plans, part);
  if (!body) throw new Error("확정한 학생이 없습니다. '미도달 확정'에서 먼저 확정하세요.");
  print(title, `${BOOK_CSS}${part === "sum" ? "@page{size:A4 portrait;margin:14mm 13mm}" : ""}${ADD_CSS}`, body);
}
export const printPlans = (html, title) => print(title, PLAN_CSS, html);
