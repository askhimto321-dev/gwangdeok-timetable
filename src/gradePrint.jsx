// 성적 산출 결과 인쇄: 인쇄할 항목을 골라 A4 세로 한 장(넘치면 여러 장)으로 깔끔하게 뽑습니다.
// 화면 스타일(다크 모드 포함)을 가져가지 않고, 인쇄 전용 밝은 스타일만 써서 어느 화면에서 눌러도 같은 모양이 나옵니다.
import { scoreBins } from "./scoreBins.js";
import { forecastBins } from "./forecastBins.js";
import React from "react";
import { Printer, X } from "lucide-react";
import { sortPrintRows } from "./gradePrintOrder.js";

const esc = value => String(value ?? "").replace(/[&<>"]/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[ch]));
const fmt = (value, digits = 1) => (value == null || !Number.isFinite(Number(value)) ? "-" : Number(value).toFixed(digits));

export const PRINT_ITEMS = [
  ["summary", "요약 지표"],
  ["cutoffs", "등급컷 표"],
  ["histogram", "점수 분포 그래프"],
  ["classes", "반별 비교(평균 등)"],
  ["achievement", "성취도 분포"],
  ["students", "학생 표"],
];

function statsOf(values) {
  const list = values.filter(Number.isFinite).sort((a, b) => a - b);
  if (!list.length) return { count: 0 };
  const mean = list.reduce((t, v) => t + v, 0) / list.length;
  const median = list.length % 2 ? list[(list.length - 1) / 2] : (list[list.length / 2 - 1] + list[list.length / 2]) / 2;
  const sd = Math.sqrt(list.reduce((t, v) => t + (v - mean) ** 2, 0) / list.length);
  return { count: list.length, mean, median, sd, max: list[list.length - 1], min: list[0] };
}

// 화면과 인쇄물의 구간은 같은 함수에서 가져온다. 인원은 막대와 같은 열의 별도 행에 두어
// 평균선이나 인접한 막대, 등급컷이 숫자를 가리지 않도록 한다.
function distribution(title, bins, average, digits) {
  const peak = Math.max(0, ...bins.map(b => b.count));
  if (!peak) return `<section><h2>${title}</h2><p>산출 점수가 없습니다.</p></section>`;
  const end = bins[bins.length - 1].hi;
  const left = 44, right = 660, baseline = 106, plotH = 94;
  const width = (right - left) / bins.length;
  const x = score => left + Math.max(0, Math.min(1, score / end)) * (right - left);
  const tick = [1, 2, 3, 4, 5, 10, 15, 20, 25, 50, 75, 100, 150].find(t => t >= peak / 4) || Math.ceil(peak / 4);
  const top = Math.ceil(peak / tick) * tick;
  const y = count => baseline - count / top * plotH;
  const guide = [];
  for (let n = tick; n <= top; n += tick) {
    guide.push(`<path d="M${left} ${y(n)} H${right}" stroke="#cbd6db"/>
      <text x="${left - 7}" y="${y(n) + 4}" text-anchor="end">${n}</text>`);
  }
  const skips = Math.ceil(bins.length / 10);
  const labels = [...bins.map(b => b.lo), end].map((value, i) => {
    if (i !== bins.length && (i % skips || bins.length - i < skips)) return `<path d="M${x(value)} ${baseline} v3" stroke="#a5b5bb"/>`;
    return `<path d="M${x(value)} ${baseline} v4" stroke="#81929b"/>
      <text x="${x(value)}" y="122" text-anchor="middle">${value}</text>`;
  });
  const mid = x(average);
  const gap = width * .1;
  const singlePeak = bins.filter(b => b.count === peak).length === 1;
  const bars = bins.map(({lo, count}) => count ? `<rect x="${x(lo) + gap}" width="${width - gap * 2}"
      y="${y(count)}" height="${baseline - y(count)}" fill="${singlePeak && count === peak ? "#16364c" : "#44807f"}"/>` : "");
  // 합계 100% 초과인 가정을 시험할 때도 세 자리 인원이 옆 칸과 붙지 않게 한다.
  const stagger = width < 8 * String(peak).length + 2;
  const extra = stagger ? 14 : 0;
  const counts = bins.map(({count}, i) => {
    const cx = left + i * width;
    return `<path d="M${cx} 131 v${20 + extra}" stroke="#cbd6db"/>
      <text x="${cx + width / 2}" y="${146 + (i % 2) * extra}" text-anchor="middle" font-weight="${count ? 750 : 400}"
        font-size="${width < 27 ? 12 : 14}" paint-order="stroke" stroke="#eff4f5" stroke-width="2"
        fill="${count ? "#102d40" : "#657582"}">${count}</text>`;
  });
  const description = bins.map(({lo, hi, count}, i) => `${lo}점 이상 ${hi}점 ${i === bins.length - 1 ? "이하" : "미만"} ${count}명`).join(", ");
  return `<section><h2>${title}<small>${bins[0].hi}점 간격 · 시작점 포함, 끝점 제외 (마지막은 ${end}점 포함)</small>
      <span class="avgkey"><i></i>평균 <b>${fmt(average, digits)}점</b></span></h2>
    <svg viewBox="0 0 690 ${155 + extra}" width="100%" role="img" aria-label="점수 구간별 학생 수" font-size="12" fill="#354f62">
      <desc>${description}</desc>
      ${guide.join("")}${bars.join("")}
      <path d="M${left},${baseline} H${right}" stroke="#738895"/>
      <path d="M${mid},6 V${baseline}" stroke="#fff" stroke-width="4"/>
      <path d="M${mid},6 V${baseline}" stroke="#a2530a" stroke-dasharray="4 3" stroke-width="2"/>
      <path d="M${mid - 4},1 h8 l-4,6Z" fill="#a2530a"/>
      ${labels.join("")}<text x="30" y="122" text-anchor="end">점수</text>
      <text x="37" y="146" text-anchor="end" font-weight="700">인원</text>
      <rect x="${left}" y="130" width="${right - left}" height="${22 + extra}" fill="#eff4f5"/>
      ${counts.join("")}<text x="687" y="146" text-anchor="end">(명)</text>
    </svg></section>`;
}

// 모든 반에 같은 눈금을 사용한다. 전체 평균과 같으면 영점만 남기고 ±0.0 표기를 피한다.
function classComparison(list, cutoffs, mean, digits) {
  if (!list.length) return '<section><h2>반별 비교</h2><p>산출 점수가 없습니다.</p></section>';
  const limit = Math.max(1, ...list.map(({s}) => Math.ceil(Math.abs(s.mean - mean))));
  const rows = list.map(({cls, s, by}) => {
    const diff = Number(fmt(s.mean - mean, digits));
    const size = 50 * Math.abs(diff) / limit;
    const sign = diff > 0 ? "+" : diff < 0 ? "−" : "";
    return `<tr><th scope="row">${cls ? `${cls}반` : "-"}</th><td>${s.count}</td><td><b>${fmt(s.mean, digits)}</b></td>
      <td><div class="delta"><i aria-hidden="true"><b style="left:${diff < 0 ? 50 - size : 50}%;width:${size}%"></b></i>
        <span>${sign}${fmt(Math.abs(diff), digits)}</span></div></td>
      <td>${fmt(s.median, digits)}</td><td>${fmt(s.max, digits)}</td><td>${fmt(s.min, digits)}</td>
      ${cutoffs.map(c => `<td>${by[c.grade] || 0}</td>`).join("")}</tr>`;
  });
  return `<section><h2>반별 비교<small>전체 평균 ${fmt(mean, digits)}점 기준 · 왼쪽 −${limit}점 / 오른쪽 +${limit}점</small>
    <small class="right">등급별 인원(명)</small></h2>
    <table class="class-grid"><thead><tr><th>반</th><th>인원</th><th>평균</th><th style="width:22%">전체 평균과 차이</th>
    <th>중앙값</th><th>최고</th><th>최저</th>${cutoffs.map(c => `<th>${c.grade}등급</th>`).join("")}</tr></thead>
    <tbody>${rows.join("")}</tbody></table></section>`;
}

// 쪽 번호만 용지 여백에 두고, 여백 '없음'에서도 본문이 잘리지 않도록 표 안쪽 여백을 유지한다.
const CSS = `@page{size:A4 portrait;margin:0 0 9mm;
  @bottom-center{content:counter(page) " / " counter(pages);font:9pt sans-serif;color:#455e68;vertical-align:top}
}
*{box-sizing:border-box}
html,body{margin:0;background:#fff;color:#142e40;-webkit-print-color-adjust:exact;print-color-adjust:exact}
body{font-family:"Pretendard","Apple SD Gothic Neo","Malgun Gothic",sans-serif;font-size:11pt;line-height:1.45}
header{display:flex;justify-content:space-between;align-items:flex-end;gap:12px;padding-bottom:6px;margin-bottom:9px;border-bottom:2px solid #142e40}
header h1{margin:0;font-size:16pt;font-weight:800;letter-spacing:-.01em}
header p{margin:2px 0 0;font-size:10pt;color:#4e5968}
header time{font-size:9.5pt;color:#516674;font-variant-numeric:tabular-nums;white-space:nowrap}
section{margin:0 0 7px;break-inside:avoid}
section.long{break-inside:auto}section+section.long{break-before:page}
section.long.continue{break-before:auto}
header,h2,thead,caption{break-after:avoid}
td,th{overflow-wrap:anywhere}svg{display:block;break-inside:avoid}
table.students tr,table.students td,table.students th{break-inside:avoid;page-break-inside:avoid}
table.minimum{table-layout:fixed}table.minimum td,table.minimum th{padding:2.5px 3px;font-size:9pt;line-height:1.3;word-break:keep-all}
.class-grid td,.class-grid th{padding:2px 3px;white-space:nowrap;font-size:9pt}
.class-grid :is(td,th):nth-child(8){border-left:1.5px solid #88a1a8}
.class-grid td:nth-child(3),.cut-table td:nth-child(2){background:#edf6f3;color:#084d43}
h2 small{font-size:9pt;color:#455e68;font-weight:500}.right{margin-left:auto}
.tone tbody th,.class-grid tbody th{background:#f4f7f8}
.tone,.kpi{table-layout:fixed}
.tone .fraction{display:block;margin:3px 0 2px;background:#e4ecee;height:4px}
.fraction i{display:block;height:100%;background:#16746c}
.assumptions{table-layout:fixed}
.assumptions :is(td,th){padding:5px 6px;word-break:keep-all}
.assumptions th:first-child{width:41%}.assumptions th:last-child{width:34%}
.assumptions td:first-child{text-align:left}
.assumptions tbody tr:nth-child(even){background:#f5f8f9}
.kpi th,.kpi td,.tone :is(td,th),.cut-table :is(td,th),.class-grid :is(td,th){line-height:1.4}
.delta,.share{display:flex;align-items:center;gap:6px}
.delta i,.share i{position:relative;flex:1;background:#e4ecee;height:8px}
.delta i:after{content:"";position:absolute;left:50%;inset-block:-2px;border-left:1px solid #213b4a}
.delta b,.share b{position:absolute;inset:0 auto 0 0;background:#16746c}
.delta span,.share span{min-width:48px;text-align:right;font-weight:650}
.cut-table td:first-child{font-weight:700}
.cut-table :is(th,td):last-child{width:28%;padding-inline:11px}

.minimum .risk{background:#fff6dd}.minimum .fail{background:#fff0ec}
.minimum small{display:block;color:#526979;font-size:8.5pt}
.minimum th:nth-child(1){width:5%}.minimum th:nth-child(2){width:9%}.minimum th:nth-child(3){width:14%}
.minimum th:nth-child(4),.minimum th:nth-child(5){width:9%}.minimum th:nth-child(6){width:13%}
.minimum th:nth-child(7){width:10%}.minimum th:nth-child(8){width:21%}
h2{display:flex;align-items:center;gap:6px;margin:0 0 4px;font-size:11.5pt;font-weight:800}
.avgkey{display:inline-flex;align-items:center;gap:5px;margin-left:auto;font-size:9.5pt;font-weight:600;color:#4e5968}.avgkey i{width:18px;border-top:2px dashed #a2530a}.avgkey b{color:#914601;font-weight:800}
h2::before{content:"";width:4px;height:13px;border-radius:2px;background:var(--c,#12655c)}
table{width:100%;border-collapse:collapse;font-variant-numeric:tabular-nums}
th,td{border:1px solid #b4c5cb;padding:2px 6px;text-align:center;vertical-align:middle}
th{font-weight:700;font-size:9.5pt;background:var(--h,#eaf0f3)}
td{font-size:9.5pt}
thead{display:table-header-group}tr{break-inside:avoid}
.sheet>thead>tr>td,.sheet>tbody>tr>td,.sheet>tfoot>tr>td{border:0;padding:0 11mm;text-align:left;vertical-align:top;font-size:inherit}
.sheet>thead>tr>td{padding-top:9mm}.sheet>tfoot>tr>td{height:5mm}.sheet>tfoot{display:table-footer-group}.sheet>tbody>tr{break-inside:auto}
.kpi th{width:16.6%}.kpi td:nth-child(2){background:#eaf5f1;color:#0b514a}.kpi td{font-size:12pt;font-weight:800}
.students td,.students th{padding:2.5px 5px;font-size:9.5pt}
.students:not(.minimum){table-layout:fixed}
.students:not(.minimum) th.name{width:20%}
.students:not(.minimum) th.rank{width:13%}
.students:not(.minimum) th.score{width:14%}
.students tbody tr:nth-child(even) td{background:#f3f7f8}
.students:not(.minimum) td.score{color:#084d43;background:#edf6f3;font-weight:700}
.students:not(.minimum) td,.students:not(.minimum) th{border-inline-color:#d5e0e3}
.note{margin:4px 0 0;font-size:9pt;color:#6b7684}`;

export function buildGradePrintHtml({ items, subject, viewTitle, rows, allRows, scoreOf, cutoffs, maxScore, combined, achievement, studentScope, studentOrder = "sid" }) {
  const scored = allRows.map(row => ({ row, score: scoreOf(row), grade: row.grade })).filter(p => Number.isFinite(p.score));
  const st = statsOf(scored.map(p => p.score));
  const digits = combined ? 2 : 1;
  const parts = [];
  if (items.summary) parts.push(`<section style="--c:#006451"><h2>요약 지표</h2><table class="kpi"><thead><tr><th>산출 인원</th><th>평균</th><th>중앙값</th><th>표준편차</th><th>최고</th><th>최저</th></tr></thead><tbody><tr><td>${st.count}명</td><td>${fmt(st.mean, digits)}</td><td>${fmt(st.median, digits)}</td><td>${fmt(st.sd, 1)}</td><td>${fmt(st.max, digits)}</td><td>${fmt(st.min, digits)}</td></tr></tbody></table></section>`);
  if (items.cutoffs) {
    const total = cutoffs.reduce((t, c) => t + c.count, 0);
    parts.push(`<section><h2>등급컷<small>${cutoffs.length}등급제 · 기준 인원과 실제 배정 인원</small></h2>
      <table class="cut-table"><thead><tr><th>등급</th><th>최저점(컷)</th><th>최고점</th><th>기준 인원</th><th>실제 인원</th><th>전체 중 비율</th></tr></thead>
      <tbody>${cutoffs.map(c => {
        const share = total ? (c.count / total) * 100 : 0;
        return `<tr><td>${c.grade}등급</td><td><b>${fmt(c.min, 2)}</b></td><td>${fmt(c.max, 2)}</td>
          <td>${c.target}명</td><td><b>${c.count}명</b></td>
          <td><div class="share"><i aria-hidden="true"><b style="width:${share}%"></b></i><span>${fmt(share)}%</span></div></td></tr>`;
      }).join("")}</tbody></table></section>`);
  }
  if (items.histogram) parts.push(distribution("점수 분포", scoreBins(scored, maxScore), st.mean, digits));
  if (items.classes) {
    const groups = new Map();
    scored.forEach(p => { const k = Number(p.row.classNumber) || 0; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(p); });
    const list = [...groups.entries()].sort((a, b) => a[0] - b[0]).map(([cls, ps]) => ({ cls, s: statsOf(ps.map(p => p.score)), by: ps.reduce((acc, p) => { acc[p.grade] = (acc[p.grade] || 0) + 1; return acc; }, {}) }));
    parts.push(classComparison(list, cutoffs, st.mean, digits));
  }
  if (items.achievement && combined && achievement?.length) {
    const total = achievement.reduce((t, a) => t + a.count, 0);
    parts.push(`<section><h2>성취도 분포</h2>
      <table class="tone"><thead><tr><th>성취도</th>${achievement.map(a => `<th>${esc(a.label)}</th>`).join("")}<th>합계</th></tr></thead>
      <tbody><tr><th>인원</th>${achievement.map(a => `<td><b>${a.count}</b></td>`).join("")}<td>${total}</td></tr>
      <tr><th>비율</th>${achievement.map(a => `<td>${total ? fmt(a.count / total * 100) : "0.0"}%</td>`).join("")}<td>${total ? 100 : 0}%</td></tr></tbody></table></section>`);
  }
  // 대화상자를 거치지 않거나 이전 선택이 남아 있어도 조회 0명은 전체 명단으로 확대하지 않는다.
  if (items.students && rows.some(row => !row.excluded)) {
    const list = (studentScope === "all" ? allRows : rows).filter(row => !row.excluded);
    const sorted = sortPrintRows(list, studentOrder);
    parts.push(`<section class="long" style="--c:#191f28"><h2>학생 표 · ${sorted.length}명 · ${studentOrder === "rank" ? "석차순" : "학번순"}</h2><table class="students"><thead><tr><th>반</th><th>번호</th><th>학번</th><th class="name">이름</th><th class="score">${combined ? "환산점수" : "점수"}</th>${combined ? "<th>원점수</th>" : ""}<th class="rank">석차</th><th>등급</th>${combined ? "<th>성취도</th>" : ""}</tr></thead><tbody>${sorted.map(row => `<tr><td>${esc(row.classNumber || "-")}</td><td>${esc(row.number || "-")}</td><td>${esc(row.sid)}</td><td>${esc(row.name || "")}</td><td class="score"><b>${fmt(scoreOf(row), digits)}</b></td>${combined ? `<td>${esc(row.officialScore ?? "-")}</td>` : ""}<td>${esc(row.rank || "-")}${row.tieCount > 1 ? ` (${esc(row.tieCount)})` : ""}</td><td>${row.grade ? `<b>${esc(row.grade)}</b>` : "-"}</td>${combined ? `<td>${esc(row.achievement || "-")}</td>` : ""}</tr>`).join("")}</tbody></table>${studentScope === "filtered" ? `<p class="note">화면에서 걸러 본 학생만 인쇄했습니다.</p>` : ""}</section>`);
  }
  return printSheet(subject, viewTitle, `전체 산출 ${st.count}명 · ${Number(maxScore) || 100}점 만점`, parts);
}

export function buildWorkspacePrintHtml(items, grade) {
  const heading = ["구분", "과목", "학년도·학기", "학급", "학생", "지필", "수행", "마지막 저장"];
  const rows = items.map(item => [
    item.sourceLabel, item.subject || "과목 미상", `${item.year || "-"} · ${item.semester || "-"}학기`,
    item.classNumbers?.length ? `${item.classNumbers.join(", ")}반` : "미확인",
    `${item.studentCount || 0}명`, `${item.written?.length || 0}개`, `${item.performance?.length || 0}개`,
    item.updatedAt ? new Date(item.updatedAt).toLocaleString("ko-KR") : "—",
  ]);
  return printSheet(`${grade}학년`, "성적 데이터 관리", `조회한 저장 자료 ${items.length}건`, [
    `<section class="long"><table style="overflow-wrap:anywhere"><thead><tr>${heading.map(h => `<th>${h}</th>`).join("")}</tr></thead>
      <tbody>${rows.map(cells => `<tr>${cells.map(cell => `<td>${esc(cell)}</td>`).join("")}</tr>`).join("")}</tbody></table></section>`,
  ]);
}


export function buildCriteriaPrintHtml({ subject, grade, semester, step, written, plannedWritten, areas, classes, settings, cuts, weightTotal, warning }) {
  const rows = [
    ...written.map(w => ["지필", w.title, w.maxScore, w.weight, `${Object.keys(w.students || {}).length}명 등록`]),
    ...plannedWritten.map(w => ["지필", w.title, w.maxScore, w.weight, "예정"]),
    ...areas.map(a => ["수행", a.name, a.maxScore, a.weight, classes ? `${classes}개 반 등록` : "예정"]),
  ];
  const parts = [`<section class="long" style="--c:#00715e"><h2>평가별 등록 현황과 반영비율</h2>
    <table><thead><tr><th>구분</th><th style="width:46%">평가명</th><th>만점</th><th>반영비율</th><th>상태</th></tr></thead><tbody>
    ${rows.map(([kind, name, max, weight, state]) => `<tr><td>${kind}</td><td style="text-align:left;overflow-wrap:anywhere">${esc(name)}</td><td>${esc(max ?? "—")}</td><td>${esc(weight || 0)}%</td><td>${state}</td></tr>`).join("") || '<tr><td colspan="5">등록한 평가가 없습니다.</td></tr>'}
    </tbody></table>
    <p>지필 ${esc(weightTotal.written)}% · 수행 ${esc(weightTotal.performance)}% · 합계 ${esc(weightTotal.total)}%${weightTotal.total === 100 ? "" : " (반영비율 확인 필요)"}</p></section>`];
  if (step === 2) {
    const common = settings.courseType === "common";
    const keys = common ? ["ab","bc","cd","de","ei"] : ["ab","bc","cd","de"];
    parts.push(`<section style="--c:#00715e"><h2>성취도 분할점수 · ${settings.achievementMode === "manual" ? "추정분할" : "고정분할"}</h2>
      <table><thead><tr>${keys.map(k => `<th>${k[0].toUpperCase()} 하한</th>`).join("")}</tr></thead>
      <tbody><tr>${keys.map(k => `<td>${esc(cuts?.[k] === "" ? "—" : cuts?.[k] ?? "—")}</td>`).join("")}</tr></tbody></table>
      ${warning ? `<p>${esc(warning)}</p>` : ""}</section>`);
  }
  const detail = [grade && `${grade}학년`, `${semester}학기`, settings.courseType === "common" ? "공통과목" : "선택과목", `${settings.gradeSystem}등급제`].filter(Boolean).join(" · ");
  return printSheet(subject, step === 1 ? "자료 등록 현황" : "성적 산출 기준", detail, parts);
}


function printSheet(subject, viewTitle, detail, parts) {
  const now = new Date();
  const stamp = `${now.getFullYear()}.${String(now.getMonth() + 1).padStart(2, "0")}.${String(now.getDate()).padStart(2, "0")} ${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
  const title = `${subject || "과목"} · ${viewTitle}`;
  const head = `<header><div><h1>${esc(title)}</h1><p>${esc(detail)}</p></div><time>${stamp} 출력</time></header>`;
  return `<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>${esc(title)}</title><style>${CSS}</style></head>
    <body><table class="sheet"><thead><tr><td>${head}</td></tr></thead><tfoot><tr><td></td></tr></tfoot>
    <tbody><tr><td>${parts.join("") || "<p>인쇄할 항목을 골라 주세요.</p>"}</td></tr></tbody></table></body></html>`;
}

// 현재 조회한 행을 그대로 전달받아 화면의 스크롤 높이나 접힌 칸과 무관하게 출력합니다.
export function buildMinimumPrintHtml({ subject, rows, total, summary, courseType, next }) {
  const common = courseType === "common";
  const rule = common ? `공통과목 · 출석률 2/3 · 학업성취율 40% · ${next.nextExamLabel} ${next.nextExamWeight}% · 만점 ${next.nextExamMax}점` : "선택과목 · 출석률 2/3";
  const need = row => !common ? "적용 안 함" : row.needed == null ? "-" : row.needed <= 0 ? "현재 도달" :
    row.needed > Number(next.nextExamMax) ? "미도달 확정" : `${row.needed}점 이상`;
  const list = rows.map(row => `<tr class="${row.minimumStatus === "fail" ? "fail" : row.minimumStatus === "risk" ? "risk" : ""}">
    <td>${esc(row.classNumber)}</td><td>${esc(row.sid)}</td><td>${esc(row.name || "-")}</td>
    <td>${fmt(Number(row.weightedWritten || 0) + Number(row.weightedPerformance || 0), 2)}</td>
    <td>${row.complete ? "완료" : esc(row.completedWeight) + "%"}</td><td>${esc(need(row))}</td>
    <td>${esc(row.attendanceStatus === "확인필요" ? "확인 필요" : row.attendanceStatus)}</td>
    <td><b>${esc(row.minimumLabel)}</b>${common ? `<small>${esc(row.academicLabel)}</small>` : ""}</td>
    <td>${esc(row.missingLabels.join(" · ") || "-")}</td></tr>`).join("");
  const parts = [
    `<section><h2>전체 판정 요약</h2><table><thead><tr><th>주의</th><th>미도달</th><th>확인 필요</th><th>도달</th></tr></thead>
      <tbody><tr><td>${summary.risk}명</td><td>${summary.fail}명</td><td>${summary.check}명</td><td>${summary.reached}명</td></tr></tbody></table>
      <p class="note">${esc(rule)}</p></section>`,
    `<section class="long continue"><h2>학생별 판정 · ${rows.length}명</h2><table class="students minimum"><thead>
      <tr><th>반</th><th>학번</th><th>이름</th><th>현재 환산</th><th>입력 진행</th><th>필요 점수</th><th>과목 출결</th><th>최성보 판정</th><th>빠진 것</th></tr>
      </thead><tbody>${list}</tbody></table></section>`,
  ];
  return printSheet(subject, "최소성취수준", `전체 ${total}명 중 조회 ${rows.length}명`, parts);
}

// 화면에서 계산한 동일한 예상값을 사용하고 학생별 표는 펼친 경우에만 인쇄합니다.
export function buildForecastPrintHtml({ subject, rows, assumptions, weight, fake, filled, cutoffs, achievement, showStudents }) {
  const avg = statsOf(rows.map(row => row.fTotal)).mean;
  const ratioCell = ({ count }) => {
    const percent = rows.length ? 100 * count / rows.length : 0;
    return `<td>${fmt(percent)}%<span class="fraction" aria-hidden="true"><i style="width:${percent}%"></i></span></td>`;
  };
  const detail = `${fake ? "가상 학생 " : "학생 "}${rows.length}명 · 예상 평균 ${fmt(avg)}점 · 가상 점수 ${filled}칸 · 반영비율 ${weight}%`;
  const parts = [
    distribution("예상 학기말 점수 분포", forecastBins(rows).bins.map(b => ({ lo:b.lo, hi:b.hi, count:b.students.length })), avg, 1),
    `<section><h2>예상 등급컷<small>${cutoffs.length}등급제</small></h2><table class="tone"><thead><tr><th>등급</th>${cutoffs.map(c => `<th>${c.grade}등급</th>`).join("")}</tr></thead>
      <tbody><tr><th>최저점</th>${cutoffs.map(c => `<td><b>${fmt(c.min, 2)}</b></td>`).join("")}</tr>
      <tr><th>인원</th>${cutoffs.map(c => `<td>${c.count}명</td>`).join("")}</tr>
      <tr><th>비율</th>${cutoffs.map(ratioCell).join("")}</tr></tbody></table></section>`,
    `<section><h2>예상 성취도</h2><table class="tone"><thead><tr><th>성취도</th>${achievement.map(a => `<th>${esc(a.label)}</th>`).join("")}</tr></thead>
      <tbody><tr><th>기준</th>${achievement.map(a => `<td>${esc(a.range || "-")}</td>`).join("")}</tr>
      <tr><th>인원</th>${achievement.map(a => `<td>${a.count}명</td>`).join("")}</tr>
      <tr><th>비율</th>${achievement.map(ratioCell).join("")}</tr></tbody></table></section>`,
    `<section><h2>평가별 점수 가정</h2><table class="assumptions"><thead><tr><th>평가</th><th>반영비율</th><th>만점</th><th>점수 적용 방식</th></tr></thead>
      <tbody>${assumptions.map(a => `<tr><td>${esc(a.title)}</td><td>${esc(a.weight)}%</td><td>${esc(a.max)}</td><td>${esc(a.note)}</td></tr>`).join("")}</tbody></table></section>`,
  ];
  if (showStudents) parts.push(`<section class="long"><h2>학생별 예상 · ${rows.length}명</h2><table class="students">
    <thead><tr><th>반-번호</th><th>학번</th><th class="name">이름</th><th style="width:16%">지금까지 비율</th><th class="score">예상 총점</th><th>예상 등급</th><th>예상 성취도</th></tr></thead>
    <tbody>${[...rows].sort((a,b) => (a.rank || 0) - (b.rank || 0)).map(row => `<tr><td>${esc(row.classNumber)}-${esc(row.number)}</td>
      <td>${esc(row.sid)}</td><td>${esc(row.name || "-")}</td><td>${row.progressRate == null ? "-" : fmt(row.progressRate) + "%"}</td>
      <td class="score">${fmt(row.fTotal, 2)}</td><td>${esc(row.grade)}등급</td><td>${esc(row.fAch)}</td></tr>`).join("")}</tbody></table></section>`);
  return printSheet(subject, "예상 결과", detail, parts);
}

export function printHtml(html, title = "성적 인쇄") {
  if (typeof document === "undefined") return;
  const frame = document.createElement("iframe");
  frame.title = title;
  frame.tabIndex = -1;
  frame.style.cssText = "position:fixed;left:-10000px;top:0;width:900px;height:1200px;border:0";
  // 출력이 끝난 학생 명단을 문서에 남기지 않는다. afterprint가 없는 환경에서만 만료 시간을 쓴다.
  const expire = window.setTimeout(() => frame.remove(), 300000);
  const dispose = () => { window.clearTimeout(expire); frame.remove(); };
  frame.onload = () => {
    window.setTimeout(() => {
      if (!frame.contentWindow) return dispose();
      try {
        frame.contentWindow.addEventListener("afterprint", dispose, { once: true });
        frame.contentWindow.focus();
        frame.contentWindow.print();
      } catch { dispose(); }
    }, 300);
  };
  frame.srcdoc = html;
  document.body.appendChild(frame);
}

const PREF_KEY = "kd_grade_print_items_v1";
const readPrefs = () => { try { return JSON.parse(localStorage.getItem(PREF_KEY) || "null") || null; } catch { return null; } };

export function GradePrintDialog({ open, onClose, onPrint, combined, filtered, total }) {
  const [items, setItems] = React.useState(() => readPrefs()?.items || { summary: true, cutoffs: true, histogram: true, classes: true, achievement: true, students: false });
  // 새로 연 인쇄창은 항상 현재 조회 범위에서 시작한다.
  const [scope, setScope] = React.useState("filtered");
  const [order, setOrder] = React.useState(() => (readPrefs()?.order === "rank" ? "rank" : "sid"));
  const firstRef = React.useRef(null);
  const dialogRef = React.useRef(null);
  const closeRef = React.useRef(onClose);
  React.useEffect(() => { closeRef.current = onClose; }, [onClose]);
  React.useEffect(() => {
    if (!open) return undefined;
    const trigger = document.activeElement;
    firstRef.current?.focus();
    const onKey = event => {
      if (event.key === "Escape") closeRef.current?.();
      if (event.target?.getAttribute?.("role") === "radio" && dialogRef.current?.contains(event.target) &&
        ["ArrowLeft", "ArrowRight", "ArrowDown", "ArrowUp"].includes(event.key)) {
        const options = [...event.target.parentElement.querySelectorAll('[role="radio"]')];
        const offset = ["ArrowRight", "ArrowDown"].includes(event.key) ? 1 : -1;
        const next = options[(options.indexOf(event.target) + offset + options.length) % options.length];
        event.preventDefault();
        next.focus();
        next.click();
      }
      if (event.key !== "Tab") return;
      const controls = [...(dialogRef.current?.querySelectorAll("button:enabled,input:enabled") || [])];
      const first = controls[0], last = controls[controls.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
    };
    window.addEventListener("keydown", onKey);
    return () => { window.removeEventListener("keydown", onKey); trigger?.focus({ preventScroll: true }); };
  }, [open]);
  if (!open) return null;
  const list = PRINT_ITEMS.filter(([key]) => key !== "achievement" || combined);
  const hasStudents = filtered > 0 && total > 0;
  const narrowed = hasStudents && filtered < total;
  const selected = { ...items, students: hasStudents && !!items.students };
  const any = list.some(([key]) => selected[key]);
  const go = () => {
    if (!any) return;
    try { localStorage.setItem(PREF_KEY, JSON.stringify({ items, order })); } catch { /* 기억 못 해도 인쇄는 그대로 */ }
    onPrint(selected, narrowed ? scope : hasStudents ? "all" : "filtered", order);
    onClose();
  };
  return <div className="kpd-back" onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}>
    <div className="kpd" ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby="kpd-title">
      <div className="kpd-head"><b id="kpd-title"><Printer size={17} aria-hidden="true" /> 인쇄할 항목</b><button type="button" data-kdn-bare className="kpd-x" onClick={onClose} aria-label="닫기"><X size={18} /></button></div>
      <div className="kpd-body">
        <div className="kpd-list">
          {list.map(([key, label], index) => <label key={key} className={selected[key] ? "is-on" : ""}>
            <input ref={index === 0 ? firstRef : undefined} type="checkbox" checked={!!selected[key]}
              disabled={key === "students" && !hasStudents}
              onChange={event => setItems(current => ({ ...current, [key]: event.target.checked }))} />
            <span>{label}{key === "students" && (hasStudents ? " · 이름 포함" : " · 조회 0명")}</span>
          </label>)}
        </div>
        {!hasStudents && <p role="status" style={{ margin: "0 16px 8px", fontSize: 13 }}>조회 조건에 맞는 학생이 없어 학생 표를 제외합니다. 통계는 전체 기준입니다.</p>}
        {selected.students && narrowed && <div className="kpd-scope" role="radiogroup" aria-label="학생 표 범위">
          <span>학생 표</span>
          <button type="button" data-kdn-bare role="radio" aria-checked={scope === "all"} className={scope === "all" ? "is-on" : ""} onClick={() => setScope("all")}>전체 {total}명</button>
          <button type="button" data-kdn-bare role="radio" aria-checked={scope === "filtered"} className={scope === "filtered" ? "is-on" : ""} onClick={() => setScope("filtered")}>걸러 본 {filtered}명</button>
        </div>}
        {selected.students && <div className="kpd-scope" role="radiogroup" aria-label="학생 표 순서">
          <span>학생 순서</span>
          {[["sid", "학번순"], ["rank", "석차순"]].map(([key, label]) => <button key={key} type="button" data-kdn-bare role="radio" aria-checked={order === key} className={order === key ? "is-on" : ""} onClick={() => setOrder(key)}>{label}</button>)}
        </div>}
        {selected.students && narrowed && <p style={{ margin: "0 16px 8px", fontSize: 13 }}>학생 표에만 선택 범위가 적용됩니다. 요약과 분포는 전체 기준입니다.</p>}
        <p className="kpd-hint">인쇄 창에서 ‘PDF로 저장’을 선택할 수 있습니다.</p>
      </div>
      <div className="kpd-foot"><button type="button" className="kpd-cancel" onClick={onClose}>취소</button><button type="button" className="kpd-go" disabled={!any} onClick={go}><Printer size={15} aria-hidden="true" /> 인쇄 / PDF 저장</button></div>
    </div>
  </div>;
}
