import React, { useEffect, useState } from "react";
import { createPortal, flushSync } from "react-dom";

// 출력할 때만 본문을 따로 그린다. 화면의 스크롤 위치, 닫힌 설정, 입력칸 폭에 영향을 받지 않는다.
export default function MinimumPrint({ children }) {
  const [printing, setPrinting] = useState(false);
  useEffect(() => {
    const start = () => flushSync(() => setPrinting(true));
    const end = () => setPrinting(false);
    window.addEventListener("beforeprint", start);
    window.addEventListener("afterprint", end);
    return () => {
      window.removeEventListener("beforeprint", start);
      window.removeEventListener("afterprint", end);
    };
  }, []);
  return printing ? createPortal(<main className="ln-min-report"><style>{PRINT_CSS}</style>{children()}</main>, document.body) : null;
}

// 공통 테마 스타일은 화면에만 적용되므로 출력 규칙은 보고서에 직접 둔다.
const PRINT_CSS = `
@media print {
  @page kdMinimum {size:A4 portrait;margin:13mm 11mm}
  html:has(body > .ln-min-report),body:has(> .ln-min-report) {display:block!important;width:auto!important;overflow:visible!important;height:auto!important;min-height:0!important;margin:0!important;padding:0!important;background:white!important;zoom:1!important}
  body:has(> .ln-min-report)>:not(.ln-min-report) {display:none!important}
  body>.ln-min-report,body>.ln-min-report * {visibility:visible!important;box-sizing:border-box;print-color-adjust:exact;-webkit-print-color-adjust:exact}
  body>.ln-min-report {page:kdMinimum;display:block!important;position:static!important;overflow:visible!important;font:10pt/1.48 "Pretendard","Malgun Gothic",sans-serif;color:#122d43;background:white}
  body>.ln-min-report :is(h1,h2) {break-after:avoid;font-weight:700;line-height:1.4}
  body>.ln-min-report h1 {font-size:16pt;padding-bottom:3mm;border-bottom:1.5pt solid #0a6157;margin:0 0 4mm}
  body>.ln-min-report h2 {font-size:12pt;margin:6mm 0 2mm}
  body>.ln-min-report p {margin:2mm 0}
  body>.ln-min-report .ln-min-summary {padding:3mm 4mm;background:#edf5f5;border-radius:2mm;margin:4mm 0;break-inside:avoid}
  body>.ln-min-report table {border-collapse:collapse;width:100%;table-layout:auto;min-width:0;font:inherit;font-size:9pt;margin:2mm 0}
  body>.ln-min-report table.ln-room-grid {table-layout:fixed;font-variant-numeric:tabular-nums}
  body>.ln-min-report .ln-room-grid thead th:first-child {width:26%}
  body>.ln-min-report .ln-room-grid thead th:last-child {width:9%}
  body>.ln-min-report .ln-room-grid :is(th,td) {padding-inline:.7mm}
  body>.ln-min-report .ln-room-grid tbody th:first-child {word-break:keep-all}
  body>.ln-min-report thead {display:table-header-group}
  body>.ln-min-report tr,body>.ln-min-report .ln-students tbody {break-inside:avoid}
  body>.ln-min-report .ln-students tbody+tbody tr:first-child > * {border-top:1.2pt solid #6c8798}
  body>.ln-min-report :is(th,td) {padding:1.6mm 1.3mm;white-space:normal;overflow-wrap:anywhere;border:.55pt solid #9eb1c1;text-align:center;vertical-align:middle}
  body>.ln-min-report th {background:#e6eff4}
  body>.ln-min-report :is(button,em) {display:inline;border:none;padding:0;font:inherit;color:inherit;box-shadow:none;background:none}
  body>.ln-min-report small {display:block}
  body>.ln-min-report .kap-pv-pages {display:block;width:auto;overflow:visible;margin:0;padding:0}
  body>.ln-min-report .kap-pv-pages .pg {position:static;display:block;width:auto;min-height:0;padding:0;box-shadow:none;font:inherit}
  body>.ln-min-report .kap-pv-pages .pg+.pg {break-before:page}
  body>.ln-min-report .kap-pv-pages h1 {border-top:0;color:#123345;text-align:center}
  body>.ln-min-report .kap-pv-pages .who {text-align:right}
  body>.ln-min-report .kap-pv-pages .pn {display:none}
  body>.ln-min-report .kap-pv-pages .nt {font-size:9pt;padding-left:4mm;color:#40566a}
  body>.ln-min-report .kap-pv-pages .ln {font-weight:650}
  body>.ln-min-report .kap-pv-pages .rows .l {text-align:left;overflow-wrap:anywhere;word-break:break-word;max-width:86mm}
  body>.ln-min-report .kap-pv-pages .rows .lk {font-size:8pt;word-break:break-all}
  body>.ln-min-report .kap-pv-pages .rows th {white-space:nowrap}
}
`;
