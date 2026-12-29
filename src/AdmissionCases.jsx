import ToolMark from "./ToolMark.jsx";
import React, { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { MOCK_MONTH_KEYS } from "./mockImport.js";
import { Upload, FileSpreadsheet, Loader2, Save, Trash2, Search, GraduationCap, Database, AlertTriangle, CheckCircle2, Filter, RotateCcw, ChevronUp, ChevronDown, ArrowLeft, ChevronRight, Star, ExternalLink, Printer, X } from "lucide-react";
import { computeAllGroupAverages, computeMockExamSums, grade5to9, parseAdmissionCaseRows, summarizeAdmissionCases } from "./gradeEngine.js";
import { CONVERSION_GROUPS as CASE_CONVERSION_GROUPS, DEFAULT_CONVERSION_METHOD, selectConversion, useConversionPreference } from "./counselConversion.js";
import { hasReportMockGrades } from "./studentReportPrint.js";
import { conversionDetails, loadSusiNaviBetaData } from "./susiNaviData.js";

import { median, percentile, supportBandValue } from "./admissionMetrics.js";
import SupportPlanButton from "./SupportPlanButton.jsx";
import { isNewUi } from "./uiMode.js";
import StartPanel from "./StartPanel.jsx";
import { useLightCollege } from "./LnCollege.jsx";
import "./supportDecision.css";
import "./admissionDesk.css";
import "./admissionCaseLayout.css";

const SEMESTERS=["1-1","1-2","2-1","2-2","3-1","3-2"];
const MOCKS=MOCK_MONTH_KEYS;
const PAGE_SIZE=50;
const COLORS={blue:"#315a9b",green:"#39724c",purple:"#6b4f91",red:"#9a3f3f",gold:"#8a641d",line:"#e2ded3",muted:"#777167"};
const CASE_GROUP_KEYS={전교과:"전과목",국수영사과:"국영수사과",국수영과:"국영수과",국수영사:"국영수사"};
function printAdmissionCaseSearch(printMode,onDone){
  if(typeof window==="undefined"||typeof document==="undefined")return;
  const className="print-admission-case-search";
  const normalized=String(printMode||"a4-portrait").toLowerCase();
  const paper=normalized.startsWith("b4")?"B4":"A4";
  const orientation=normalized.includes("landscape")?"landscape":"portrait";
  const orientationClass=orientation==="landscape"?"print-admission-landscape":"print-admission-portrait";
  let pageStyle=document.getElementById("admission-case-dynamic-page");
  if(!pageStyle){pageStyle=document.createElement("style");pageStyle.id="admission-case-dynamic-page";document.body.appendChild(pageStyle)}
  pageStyle.textContent=`@page{size:${paper} ${orientation};margin:${paper==="B4"?(orientation==="landscape"?"8mm":"11mm 12mm"):(orientation==="landscape"?"7mm":"10mm 11mm")}}`;
  let timer;
  const cleanup=()=>{
    window.clearTimeout(timer);
    window.removeEventListener("afterprint",cleanup);
    document.body.classList.remove(className,"print-admission-landscape","print-admission-portrait","print-admission-b4");
    pageStyle.remove();
    onDone();
  };
  document.body.classList.add(className,orientationClass);
  document.body.classList.toggle("print-admission-b4",paper==="B4");
  window.addEventListener("afterprint",cleanup,{once:true});
  timer=window.setTimeout(cleanup,60000);
  try{window.print()}catch(error){cleanup();throw error}
}
const CSS=`
.admission-case-ui{
  font-family:KDRound,Pretendard,"Noto Sans KR","Apple SD Gothic Neo","Malgun Gothic",sans-serif;
  color:#202832;
  letter-spacing:-.015em;
  line-height:1.45;
  font-size:14px;
}
.admission-case-ui *{box-sizing:border-box}
.admission-case-ui h2,.admission-case-ui h3,.admission-case-ui h4,.admission-case-ui p{margin:0}
.admission-case-ui h2{font-size:24px;line-height:1.25;font-weight:800}
.admission-case-ui h3{font-size:18px;line-height:1.35;font-weight:800}
.admission-case-ui table{width:100%;border-collapse:collapse;text-align:center;font-size:13px;line-height:1.4}
.admission-case-ui th,.admission-case-ui td{border-right:1px solid #e5e0d6;border-bottom:1px solid #e5e0d6;padding:10px 9px;vertical-align:middle;word-break:keep-all}
.admission-case-ui th{background:#f4f2ed;font-weight:800;white-space:nowrap;color:#303741}
.admission-case-ui td{color:#313842}
.admission-case-ui th:last-child,.admission-case-ui td:last-child{border-right:0}
.admission-case-ui input,.admission-case-ui select,.admission-case-ui button{font:inherit}
.admission-case-ui button:disabled{opacity:.45;cursor:not-allowed}
.admission-case-ui [style*="studentMetrics"]{}
.admission-case-ui small{line-height:1.35}
.admission-student-profile-badges span{display:inline-flex;align-items:center;border-radius:999px;padding:4px 8px;background:#fff;border:1px solid #dbe3ef;color:#5b6879;font-size:10.5px;font-weight:800;white-space:nowrap}
.admission-student-score-groups{display:grid;grid-template-columns:minmax(210px,.9fr) minmax(245px,1.1fr);gap:9px;min-width:0;width:100%;max-width:100%;align-items:stretch}
.admission-student-score-group{display:grid;grid-template-rows:auto minmax(0,1fr);gap:8px;padding:10px;border-radius:13px;border:1px solid #d7e1ee;background:linear-gradient(145deg,#ffffff,#f7faff);min-width:0;max-width:100%;overflow:hidden}
.admission-student-score-group.is-school-group{border:2px solid #8da9cc;background:linear-gradient(145deg,#f7fbff,#edf4ff);box-shadow:0 7px 18px rgba(49,95,149,.10)}
.admission-student-score-group.is-mock-group{background:linear-gradient(145deg,#ffffff,#f9f7ff);border-color:#ddd9ee}
.admission-score-group-head{display:flex;align-items:center;justify-content:space-between;gap:8px;min-width:0}
.admission-score-group-head strong{font-size:12px;color:#33465f;white-space:nowrap}
.admission-score-group-head span{font-size:9.5px;color:#7a8798;font-weight:800;white-space:nowrap}
.admission-student-metrics{display:grid;gap:7px;min-width:0}
.admission-student-metrics.is-school{grid-template-columns:repeat(2,minmax(0,1fr))}
.admission-student-metrics.is-mock{grid-template-columns:repeat(3,minmax(56px,1fr));gap:5px}
.admission-student-metrics>div{display:grid;gap:4px;align-content:center;min-height:54px;padding:7px 6px;border-radius:10px;background:#fff;border:1px solid #e0e6ef;text-align:center;min-width:0;overflow:hidden}
.admission-student-metrics.is-school>div{min-height:68px;border-color:#ccd9ea}
.admission-student-metrics.is-school>div.is-current-grade{background:#fff}
.admission-student-metrics.is-school>div.is-converted-grade{background:#315f95;border-color:#315f95}
.admission-student-metrics small{font-size:9.5px;color:#6f7d90;font-weight:850;white-space:normal;word-break:keep-all;line-height:1.28}
.admission-student-metrics b{font-size:15.5px;color:#263345;white-space:nowrap;line-height:1.12}
.admission-student-metrics.is-school b{font-size:17px;font-weight:950;letter-spacing:-.025em}
.admission-student-metrics.is-mock b{font-size:18.5px;font-weight:950;letter-spacing:-.03em}
.admission-student-metrics.is-mock small{font-size:9.5px;color:#738094;font-weight:850;white-space:nowrap}.admission-student-metrics.is-mock .is-four-sum{padding-left:4px;padding-right:4px}.admission-student-metrics.is-mock .is-four-sum b{font-size:18px}
.admission-student-metrics.is-school>div.is-converted-grade small,.admission-student-metrics.is-school>div.is-converted-grade b{color:#fff!important}
.admission-case-search button{display:grid;width:100%;grid-template-columns:auto minmax(0,1fr) auto;align-items:center;gap:9px;padding:9px 10px;border:0;background:#fff;text-align:left;cursor:pointer;font-size:13px;color:#27364a}
.admission-case-search button:hover{background:#f1f6fc}
.admission-case-search-id{display:inline-flex;align-items:center;justify-content:center;min-width:58px;height:27px;padding:0 8px;border-radius:8px;background:#edf3fa;color:#365b86;font-size:11.5px;font-weight:950;letter-spacing:.01em}
.admission-case-search-name{min-width:0;font-size:13.5px;font-weight:900;color:#1f2e42;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.admission-case-search-action{font-size:10px;font-weight:900;color:#8b97a7;white-space:nowrap}
.admission-favorite-button{display:inline-flex;align-items:center;justify-content:center;width:30px;height:30px;border-radius:9px;border:1px solid #dce2eb;background:#fff;color:#8993a0;cursor:pointer;flex:0 0 auto}
.admission-favorite-button:hover{border-color:#f0c94d;background:#fffaf0;color:#c69600}
.admission-favorite-button.is-active{background:#0f1a2e;border-color:#0f1a2e;color:#ffd84d}
.admission-favorite-button svg{fill:currentColor}
.admission-link-button{display:inline-flex;align-items:center;gap:4px;border:1px solid #d5deea;background:#fff;color:#315a86;border-radius:8px;padding:5px 8px;font-size:10.5px;font-weight:850;cursor:pointer}
.admission-link-button:hover{background:#edf3fb}
.admission-clear-button{display:inline-flex!important;align-items:center!important;justify-content:center!important;gap:5px!important;min-height:32px!important;padding:6px 10px!important;border:1px solid #e39a9a!important;border-radius:8px!important;background:#fff0f0!important;color:#c83232!important;font-size:12px!important;font-weight:950!important;cursor:pointer!important;box-shadow:0 3px 8px rgba(190,48,48,.07)!important}
.admission-clear-button:hover{background:#ffe5e5!important;border-color:#d97878!important;color:#b82222!important}
.admission-filter-chip{
  display:inline-flex;align-items:center;justify-content:center;gap:5px;
  min-height:34px;padding:7px 12px;border:1px solid #d7dfe9;border-radius:999px;
  background:#fff;color:#465466;font-size:12.5px;font-weight:700;cursor:pointer;
  transition:transform .15s,background .15s,border-color .15s,color .15s,box-shadow .15s;
  white-space:nowrap;
}
.admission-filter-chip:hover{transform:translateY(-1px);border-color:#8ca6c4;background:#f6f9fc}
.admission-filter-chip.is-active{background:#315f95;border-color:#315f95;color:#fff;box-shadow:0 4px 10px rgba(49,95,149,.18)}
.admission-filter-group{display:grid;gap:10px;padding:13px;border:1px solid #e1e6ec;border-radius:14px;background:#fafcfe}
.admission-filter-group-title{font-size:14px!important;font-weight:950!important;color:#26384f!important;letter-spacing:-.02em}
.admission-filter-group-count{font-size:10.8px!important;color:#708095!important;font-weight:850!important}
.admission-filter-options{display:flex;gap:8px;flex-wrap:wrap;align-items:center}
.admission-filter-group.is-region .admission-filter-options{display:grid;grid-template-columns:repeat(9,minmax(0,1fr));gap:8px}
.admission-filter-group.is-region .admission-filter-chip{width:100%;padding-left:6px;padding-right:6px}
.admission-filter-group.is-field{background:linear-gradient(135deg,#f8fbff,#fbf9ff);border-color:#dce4ef}
.admission-filter-group.is-field .admission-filter-options{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:8px}
.admission-filter-group.is-field .admission-filter-chip{width:100%;min-height:38px}
.admission-filter-group.is-field .admission-filter-chip.is-active{background:linear-gradient(135deg,#315f95,#5d69a4);border-color:transparent}
.admission-filter-group.is-admission-type{background:linear-gradient(135deg,#f8fbff,#fcfbff);border-color:#dce4ef}
.admission-filter-priority{display:grid!important;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}
.admission-filter-secondary-options{display:grid!important;grid-template-columns:repeat(5,minmax(0,1fr));gap:8px}
.admission-filter-priority .admission-filter-chip,.admission-filter-secondary-options .admission-filter-chip{width:100%;min-height:38px}
.admission-filter-priority .admission-filter-chip{background:#f5f8fd;border-color:#cdd9ea;color:#294c76}
.admission-filter-priority .admission-filter-chip.is-active{background:linear-gradient(135deg,#294f7f,#536e9a);border-color:transparent;color:#fff}
.admission-filter-secondary-options .admission-filter-chip.is-active{background:#5b6374;border-color:#5b6374;color:#fff}
.admission-cut-arrow{display:inline-flex;align-items:center;justify-content:center;gap:4px;white-space:nowrap;font-weight:900}
.admission-holistic-notice{display:flex;align-items:flex-start;gap:8px;padding:10px 12px;border-radius:10px;background:#fff8e8;border:1px solid #ecd69e;color:#755b20;font-size:11.5px;line-height:1.45}
.admission-university-picker{display:grid;grid-template-columns:minmax(300px,1fr) minmax(340px,1.05fr);gap:14px;align-items:end;width:min(100%,820px)}
.admission-university-control{display:grid;gap:7px;min-width:0}
.admission-university-control-label{display:flex;align-items:center;justify-content:space-between;gap:10px;color:#415067;font-size:12.5px;font-weight:900;line-height:1.35}
.admission-university-control-label small{color:#7a8798;font-size:11px;font-weight:750}
.admission-university-searchbox{display:flex;align-items:center;gap:10px;min-height:48px;border:1px solid #c8d5e5;border-radius:13px;background:#fff;padding:0 13px;box-shadow:0 3px 10px rgba(40,61,88,.06);transition:border-color .15s,box-shadow .15s}
.admission-university-searchbox:focus-within{border-color:#5578a8;box-shadow:0 0 0 4px rgba(64,101,151,.12)}
.admission-university-searchbox input{flex:1;min-width:0;border:0;outline:0;background:transparent;color:#1f2f45;font-size:15px;font-weight:800;line-height:1.4;letter-spacing:-.02em}
.admission-university-searchbox input::placeholder{color:#9aa5b3;font-weight:700}
.admission-university-search-clear{display:inline-flex;align-items:center;justify-content:center;width:28px;height:28px;border:0;border-radius:8px;background:#eef2f7;color:#58677a;font-size:17px;font-weight:900;cursor:pointer}
.admission-university-search-clear:hover{background:#e2e8f0;color:#26384f}
.admission-university-result-count{display:inline-flex;align-items:center;justify-content:center;min-width:48px;height:28px;padding:0 9px;border-radius:999px;background:#edf3fb;color:#365f91;font-size:11.5px;font-weight:900;white-space:nowrap}
.admission-university-picker select{width:100%;height:48px;border:1px solid #c8d5e5;border-radius:13px;background:#fff;padding:0 38px 0 13px;font-size:14px;font-weight:850;color:#24364d;outline:none;box-shadow:0 3px 10px rgba(40,61,88,.05);cursor:pointer}
.admission-university-picker select:focus{border-color:#5578a8;box-shadow:0 0 0 4px rgba(64,101,151,.12)}
.admission-range-button{
  min-width:66px;padding:8px 13px;border:1px solid #d5deea;border-radius:10px;
  background:#fff;color:#465466;font-size:13px;font-weight:700;cursor:pointer;
}
.admission-range-button.is-active{background:#334f78;border-color:#334f78;color:#fff;box-shadow:0 3px 8px rgba(51,79,120,.18)}
.admission-filter-primary,.admission-filter-secondary{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
.admission-case-count-pill{display:inline-flex;align-items:center;gap:5px;border-radius:999px;padding:5px 9px;font-size:11.5px;font-weight:800;white-space:nowrap}
.admission-case-count-pill.support{background:#edf3ff;color:#315a9b;border:1px solid #cfdbef}
.admission-case-count-pill.accept{background:#edf8f0;color:#2f7347;border:1px solid #c7e4cf}
.admission-case-count-pill.reject{background:#fff0f0;color:#9a3f3f;border:1px solid #efcaca}
.admission-case-count-pill.first{background:#eef4ff;color:#315a9b;border:1px solid #cedbef}
.admission-case-count-pill.wait{background:#f4effb;color:#6b4f91;border:1px solid #d9cdeb}
.admission-case-comparison{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}
.admission-case-comparison>div{display:grid;gap:2px;padding:9px 10px;border-radius:10px;background:#f7f9fc;border:1px solid #e0e6ef}
.admission-case-comparison small{color:#6e7785;font-size:10.5px;font-weight:700}
.admission-case-comparison b{font-size:14px}
.admission-comparison-summary>div,.admission-detail-compare>div,.admission-detail-metrics>div{display:grid;gap:5px;align-content:center;min-width:0}
.admission-comparison-summary small,.admission-detail-compare small,.admission-detail-metrics small{display:block;color:#6f7b8b;font-size:10px;font-weight:850;line-height:1.35}
.admission-comparison-summary b,.admission-detail-compare b,.admission-detail-metrics b{display:block;font-size:15px;line-height:1.2;white-space:nowrap}
.admission-comparison-summary>div{padding:10px 11px;border-radius:10px;background:#fff;border:1px solid #dfe5ee}
.admission-detail-compare>div{padding:10px 11px;border-radius:10px;background:#f7f9fc;border:1px solid #e0e6ef;text-align:center}
.admission-detail-metrics>div{padding:10px 11px;border-radius:10px;background:#fbfcfe;border:1px solid #e3e7ed;text-align:center}
.admission-case-ui .metric-card{}
.admission-search-shell{display:flex;align-items:center;gap:10px;border:1px solid #cfd9e7;border-radius:13px;background:#fff;padding:10px 12px;box-shadow:0 4px 14px rgba(48,65,88,.06)}
.admission-search-shell input{flex:1;min-width:0;border:0;outline:0;background:transparent;font-size:13.5px;font-weight:650;color:#273344}
.admission-search-count{display:inline-flex;align-items:center;justify-content:center;border-radius:999px;background:#eef3fa;color:#315a86;padding:4px 9px;font-size:11px;font-weight:900;white-space:nowrap}
.admission-university-card{transition:transform .15s,box-shadow .15s,border-color .15s;background:#fff;text-align:left;width:100%;font:inherit;color:inherit;cursor:pointer}
.admission-university-card:focus-visible{outline:3px solid rgba(49,95,149,.22);outline-offset:2px}
.admission-sample-badge{display:inline-flex;align-items:center;justify-content:center;border-radius:999px;padding:5px 9px;background:#20242a;color:#ffd45d;border:1px solid #20242a;font-size:10px;font-weight:900;line-height:1;white-space:nowrap;box-shadow:0 3px 8px rgba(20,24,29,.13)}
.admission-band-badge{display:inline-flex;align-items:center;justify-content:center;border-radius:8px;padding:5px 9px;font-size:11px;font-weight:900;line-height:1;white-space:nowrap;border:1px solid}
.admission-detail-table{table-layout:fixed}
.admission-detail-table td,.admission-detail-table th{overflow-wrap:anywhere}
.admission-grade-row-1 td{background:#f0f7ff}
.admission-grade-row-1 td:first-child{background:#315f95;color:#fff}
.admission-grade-row-2 td{background:#f5f8ff}
.admission-grade-row-2 td:first-child{background:#dbe8fb;color:#274d7a}
.admission-grade-row-1 td:first-child,.admission-grade-row-2 td:first-child{font-weight:900}
.admission-university-choice-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;max-height:210px;overflow-y:auto;padding:2px 3px 4px 0}
.admission-university-choice-grid button{min-width:0}
.admission-rate-meter{height:5px;border-radius:99px;background:#ebe8e1;overflow:hidden;margin-top:4px}
.admission-rate-meter>span{display:block;height:100%;border-radius:99px}
.admission-case-ui [style*="bandLegend"]{}
.admission-case-ui .admission-band-legend-item{}
.admission-university-card:hover{transform:translateY(-2px);box-shadow:0 7px 18px rgba(44,59,81,.09);border-color:#c4cfdd}
.admission-mode-button{min-width:92px}

.admission-detail-filter{display:grid;gap:10px;padding:13px;border:1px solid #dfe5ed;border-radius:14px;background:linear-gradient(135deg,#fbfcff,#f8faff)}
.admission-detail-filter-head{display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap}
.admission-detail-filter-search{display:flex;align-items:center;gap:7px;min-width:min(100%,260px);padding:7px 9px;border:1px solid #d5deea;border-radius:9px;background:#fff}
.admission-detail-filter-search input{min-width:0;flex:1;border:0;outline:0;background:transparent;font-size:11.5px}
.admission-detail-selected{display:flex;gap:6px;flex-wrap:wrap}
.admission-detail-selected button{border:1px solid #bfcde0;background:#edf3fb;color:#315a86;border-radius:999px;padding:5px 8px;font-size:10px;font-weight:850;cursor:pointer}
.admission-detail-options{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:7px;max-height:176px;overflow-y:auto;padding-right:3px}
.admission-detail-options button{display:flex;align-items:center;justify-content:flex-start;min-width:0;text-align:left;padding:7px 8px;border:1px solid #dbe2ec;border-radius:9px;background:#fff;color:#48576a;font-size:10.5px;font-weight:750;line-height:1.3;cursor:pointer;word-break:keep-all;overflow-wrap:anywhere}
.admission-detail-options button.is-active{background:#2f557f;border-color:#2f557f;color:#fff}
.admission-detail-options.is-grouped{grid-template-columns:repeat(4,minmax(0,1fr));max-height:none}
.admission-detail-options.is-grouped button{justify-content:space-between;gap:8px;text-align:left;padding:9px 10px}
.admission-detail-options.is-grouped button small{flex:0 0 auto;padding:2px 6px;border-radius:999px;background:#eef3f8;color:#596b80;font-size:9.5px;font-weight:900}
.admission-detail-options.is-grouped button.is-active small{background:rgba(255,255,255,.2);color:#fff}
.admission-range-panel{display:flex;align-items:center;justify-content:space-between;gap:14px;flex-wrap:wrap;padding:13px 15px;background:#fff;border:1px solid #e2ded3;border-radius:13px}
.admission-range-panel>div:first-child{display:grid;gap:3px}.admission-range-panel b{font-size:13px}.admission-range-panel span{font-size:10.5px;color:#747e8c}
.admission-section-aside{margin-left:auto;display:flex;align-items:center;justify-content:flex-end;min-width:0}
.admission-current-university{display:grid;gap:2px;justify-items:end;max-width:260px;padding:7px 10px;border-radius:10px;background:#f1f5fb;border:1px solid #d7e1ee;color:#2d4f79;text-align:right}
.admission-current-university small{font-size:9.5px;color:#74839a;font-weight:850}
.admission-current-university b{font-size:12.5px;line-height:1.3;word-break:keep-all;overflow-wrap:anywhere}
.admission-internal-nav{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:9px 11px;border:1px solid #d7e1ee;border-radius:11px;background:linear-gradient(135deg,#f7faff,#fbf9ff);color:#526177;font-size:11.5px}
.admission-internal-nav button{display:inline-flex;align-items:center;gap:5px;border:1px solid #cbd7e6;background:#fff;color:#2f537f;border-radius:8px;padding:7px 10px;font-weight:900;cursor:pointer}
@media(max-width:900px){
  .admission-case-ui .kdn-case-a-nav{width:100%!important;grid-auto-flow:row!important;grid-template-columns:repeat(3,minmax(0,1fr))}
  .admission-case-ui .kdn-case-a-nav button{justify-content:center;padding:4px;white-space:normal;text-align:center;word-break:keep-all}
}
.admission-case-search-root .admission-search-shell:focus-within{outline:2px solid var(--kdn-accent,#216b68);outline-offset:2px}
.admission-case-search-root .admission-search-count{font-size:13px;font-weight:750;line-height:1.5;white-space:nowrap;font-variant-numeric:tabular-nums;color:var(--kdn-accent,#185c62);background:transparent;padding:0}
.admission-case-search-root .case-query-clear{display:inline-flex;align-items:center;justify-content:center;color:var(--kdn-muted,#586780);background:transparent;border:0;min-height:30px;min-width:30px;cursor:pointer;padding:0}
.admission-case-search-root .case-query-clear:hover{color:var(--kdn-ink,#142e40);background:var(--kdn-soft,#edf1f5);border-radius:6px}
.admission-case-search-root .kdn-cs-print button:disabled,.admission-case-search-root .admission-case-print-button:disabled{opacity:.5!important;cursor:not-allowed!important}
.case-search-empty{display:grid;justify-items:center;gap:7px;text-align:center;font-size:14px;line-height:1.55;padding:30px 16px;color:var(--kdn-muted,#586780);word-break:keep-all}
.case-search-empty strong{color:var(--kdn-ink,#142e40);font-size:16px}
.case-search-empty button{font:inherit;font-weight:700;color:var(--kdn-accent,#185c62);background:none;border:0;cursor:pointer;text-decoration:underline;text-underline-offset:4px;min-height:34px}
.admission-case-search-root{display:grid;grid-template-columns:minmax(0,1fr);gap:12px;width:100%;max-width:100%;margin:0;justify-self:stretch;min-width:0}
.admission-case-search-controls{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:10px;align-items:center;width:100%;min-width:0}
.admission-case-search-controls>*{min-width:0}
.admission-case-search-actions{display:flex;align-items:center;justify-content:flex-end;gap:8px;min-width:0;flex-wrap:wrap}
.admission-case-student-benchmark{display:grid;grid-template-columns:auto auto;align-items:center;gap:4px 10px;min-width:218px;padding:9px 11px;border:2px solid #7e9fc6;border-radius:12px;background:linear-gradient(135deg,#edf5ff,#f8fbff);box-shadow:0 4px 12px rgba(49,95,149,.10)}
.admission-case-benchmark-head{grid-column:1/-1;display:flex;align-items:center;justify-content:space-between;gap:8px;min-width:0}
.admission-case-benchmark-head>span{font-size:10.5px;font-weight:950;color:#4d617d;letter-spacing:.01em;white-space:nowrap}
.admission-case-student-benchmark strong{font-size:21px;line-height:1;color:#203f66;font-weight:950;letter-spacing:-.035em}
.admission-case-student-benchmark small{font-size:10px;color:#5d6f86;font-weight:900;white-space:nowrap}
.admission-case-student-benchmark em{grid-column:1/-1;font-style:normal;font-size:9.8px;color:#315f95;font-weight:900;line-height:1.35}
.admission-grade-system-toggle{display:inline-flex;gap:2px;padding:2px;border:1px solid #c9d6e6;border-radius:8px;background:#fff;flex:0 0 auto}
.admission-grade-system-toggle button{border:0;border-radius:6px;padding:3px 6px;background:transparent;color:#66778d;font-size:9px;font-weight:900;line-height:1.2;cursor:pointer;white-space:nowrap}
.admission-grade-system-toggle button.is-active{background:#315f95;color:#fff}
.admission-case-range-filter{display:flex;align-items:center;gap:6px;flex-wrap:wrap;padding:8px 10px;border:1px solid #dce3ed;border-radius:12px;background:#f8faff}
.admission-case-range-filter>span{font-size:11px;font-weight:900;color:#5f7087;white-space:nowrap}
.admission-case-print-button{display:inline-flex;align-items:center;justify-content:center;gap:5px;min-height:38px;padding:8px 11px;border:1px solid #cbd7e6;border-radius:10px;background:#fff;color:#2f537f;font-size:11.5px;font-weight:900;white-space:nowrap;cursor:pointer}
.admission-case-print-button:hover{background:#edf3fb;border-color:#9eb3ce}
.admission-case-sort-select{min-height:38px;padding:7px 28px 7px 10px;border:1px solid #cbd7e6;border-radius:10px;background:#fff;color:#33465e;font-size:11.5px;font-weight:900;outline:none;cursor:pointer}
.admission-case-sort-select:focus{border-color:#7f9fc3;box-shadow:0 0 0 3px rgba(49,95,149,.10)}
.admission-case-compact-control{display:grid;gap:3px;min-width:0;padding:5px 7px;border:1px solid #d5dfeb;border-radius:11px;background:#fff}
.admission-case-compact-control>span,.admission-case-compact-control label>span{font-size:9px;color:#7a8798;font-weight:900;line-height:1}
.admission-case-sort-control .admission-case-sort-select{width:100%;min-height:27px;padding:3px 22px 3px 2px;border:0;border-radius:6px;background:transparent;font-size:11.5px!important;box-shadow:none!important}
.admission-case-print-control{grid-template-columns:minmax(96px,1fr) max-content;align-items:end;gap:8px}
.admission-case-print-control label{display:grid;gap:3px;min-width:0}
.admission-case-print-control select{width:100%;min-height:27px;padding:3px 20px 3px 3px;border:0;background:transparent;color:#33465e;font-size:10.8px;font-weight:850;outline:none}
.admission-case-print-control .admission-case-print-button{min-height:32px;padding:6px 9px;font-size:10.8px!important}
.admission-case-search-context{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;padding:8px 10px;border-radius:10px;background:#f3f7fc;border:1px solid #dbe4f0;color:#425675;font-size:11.5px}
.admission-case-filter-status{display:inline-flex;align-items:center;gap:6px;flex-wrap:wrap;font-weight:850}
.admission-case-filter-status b{padding:3px 7px;border-radius:999px;background:#fff;border:1px solid #cad8e9;color:#315a86}
.admission-case-search-table{font-size:10.5px!important}
.admission-case-search-table th,.admission-case-search-table td{padding:7px 4px!important;line-height:1.3}
.admission-case-grade-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:4px}
.admission-case-grade-grid span{display:grid;gap:3px;padding:5px 3px;border-radius:7px;background:#f7f9fc;border:1px solid #e1e6ed;text-align:center;min-width:0}
.admission-case-grade-grid small{font-size:8.7px;color:#6f7b8b;font-weight:850;white-space:nowrap}
.admission-case-grade-grid b{font-size:11.5px;color:#26364c;white-space:nowrap}


/* V27.15 filter and case-search refinements */
.admission-filter-group,.admission-filter-group *,.admission-method-filter,.admission-method-filter *,.admission-quick-filter,.admission-quick-filter *{font-family:inherit!important;letter-spacing:-.015em}
.admission-filter-group>b,.admission-filter-group>div>b{font-size:12.5px!important;font-weight:850!important}
.admission-filter-chip{font-size:12.4px;font-weight:850;line-height:1.2}
.admission-filter-group.is-field .admission-filter-chip{font-size:12.2px}
.admission-method-filter{display:grid;gap:12px;padding:14px;border:1px solid #dfe5ed;border-radius:15px;background:linear-gradient(135deg,#fbfdff,#f7f9fd)}
.admission-method-filter-head{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}
.admission-method-filter-head>div:first-child{display:grid;gap:3px}
.admission-method-filter-head b{font-size:14.5px;color:#26384f;font-weight:950}
.admission-method-filter-head span{font-size:11px;color:#748095;font-weight:700}
.admission-method-search{display:flex;align-items:center;gap:7px;min-width:min(100%,275px);padding:8px 10px;border:1px solid #d4deeb;border-radius:10px;background:#fff}
.admission-method-search input{flex:1;min-width:0;border:0;outline:0;background:transparent;font:inherit;font-size:11.5px;color:#334155}
.admission-method-category-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;align-items:start}
.admission-method-card{display:grid;gap:8px;min-width:0;padding:10px;border:1px solid #dce4ef;border-radius:12px;background:#fff}
.admission-method-card.is-active{border-color:#7f9bc0;box-shadow:0 4px 12px rgba(49,95,149,.08)}
.admission-method-card.is-empty{opacity:.55}
.admission-method-head{display:flex;align-items:center;justify-content:space-between;gap:6px;width:100%;padding:9px 10px;border:0;border-radius:9px;background:#eef3f9;color:#294e79;cursor:pointer;font:inherit;font-size:13.2px;font-weight:950;text-align:left}
.admission-method-head.is-active{background:linear-gradient(135deg,#315f95,#5d6ea1);color:#fff}
.admission-method-head small{font-size:9.5px;font-weight:900;white-space:nowrap}
.admission-method-details{display:grid;gap:6px}
.admission-method-detail{display:flex;align-items:center;justify-content:space-between;gap:7px;min-width:0;padding:7px 8px;border:1px solid #e0e6ee;border-radius:8px;background:#fbfcfe;color:#46576c;cursor:pointer;font:inherit;font-size:10.5px;font-weight:800;text-align:left;line-height:1.25}
.admission-method-detail span{min-width:0;overflow-wrap:anywhere;word-break:keep-all}
.admission-method-detail small{flex:0 0 auto;padding:2px 5px;border-radius:999px;background:#edf2f7;color:#66778b;font-size:9px;font-weight:900}
.admission-method-detail.is-active{background:#e8f0fb;border-color:#89a4c8;color:#274f7d}
.admission-method-detail.is-active small{background:#315f95;color:#fff}
.admission-quick-filter{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;padding:12px;border:1px solid #dfe5ed;border-radius:13px;background:#fff}
.admission-quick-filter-group{display:grid;grid-template-columns:auto minmax(0,1fr);gap:10px;align-items:center;min-width:0}
.admission-quick-filter-label{display:grid;gap:2px;min-width:105px}
.admission-quick-filter-label b{font-size:15px;color:#22364f;font-weight:950;letter-spacing:-.025em}
.admission-quick-filter-label span{font-size:11px;color:#68788e;font-weight:800;line-height:1.35}
.admission-quick-filter-options{display:flex;gap:7px;flex-wrap:wrap;align-items:center}
.admission-quick-filter .admission-filter-chip{min-height:38px;padding:8px 14px;font-size:13px;font-weight:900}
.admission-case-search-table .grade-overall{background:#f2f6fd;color:#2d5482}
.admission-case-search-table .grade-university{background:#f1f8f2;color:#2f7048}
.admission-case-search-table .grade-csat{background:#f7f3fb;color:#654d87}
.admission-grade-cell{display:grid;gap:2px;justify-items:center;min-width:0}
.admission-grade-cell small{font-size:8.8px;color:inherit;opacity:.76;font-weight:850;white-space:nowrap}
.admission-grade-cell b{font-size:11.8px;color:inherit;white-space:nowrap}
.admission-row-band{display:inline-flex;align-items:center;justify-content:center;min-width:34px;padding:2px 5px;border:1px solid;border-radius:999px;font-size:8.7px;font-weight:950;line-height:1.15;white-space:nowrap}
.admission-favorite-scope{display:grid;gap:3px;justify-items:center}
.admission-favorite-mini{display:inline-flex;align-items:center;justify-content:center;gap:2px;min-width:30px;padding:3px 4px;border:1px solid #dce2eb;border-radius:6px;background:#fff;color:#8993a0;cursor:pointer;font:inherit;font-size:8.5px;font-weight:900}
.admission-favorite-mini.is-active{background:#0f1a2e;border-color:#0f1a2e;color:#ffd84d}
.admission-favorite-guide{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;padding:10px 12px;border:1px solid #dce4ef;border-radius:11px;background:#f7f9fd;font-size:11px;color:#566171}
.admission-favorite-guide strong{color:#263448}
.admission-favorite-mode{display:inline-flex;gap:5px;padding:3px;border:1px solid #d7dfeb;border-radius:9px;background:#fff}
.admission-favorite-mode button{border:0;border-radius:7px;padding:6px 10px;background:transparent;color:#687386;font:inherit;font-size:10.5px;font-weight:900;cursor:pointer}
.admission-favorite-mode button.is-active{background:#0f1a2e;color:#ffd84d}
.admission-department-link{border:0;background:transparent;color:#244f7d;font:inherit;font-weight:900;cursor:pointer;text-decoration:underline;text-decoration-color:#b9c9dc;text-underline-offset:3px;text-align:center;white-space:normal;word-break:keep-all}
.admission-department-link:hover{color:#163d69;text-decoration-color:#315f95}
.admission-summary-card::after{content:"";position:absolute;right:-18px;bottom:-24px;width:62px;height:62px;border-radius:50%;background:color-mix(in srgb,var(--summary-accent) 9%,transparent);pointer-events:none}
.admission-summary-card:hover{transform:translateY(-1px);box-shadow:0 7px 17px rgba(45,57,76,.07)!important}
.admission-summary-card b,.admission-summary-card span,.admission-summary-card small{font-family:KDRound,Pretendard,"Noto Sans KR",system-ui,sans-serif}
@media(max-width:1000px){.admission-method-category-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.admission-quick-filter{grid-template-columns:1fr}.admission-case-student-benchmark{min-width:150px}}
@media(max-width:640px){.admission-method-category-grid{grid-template-columns:1fr}.admission-quick-filter-group{grid-template-columns:1fr}.admission-quick-filter-label{min-width:0}}

@media(max-width:1000px){
  .admission-filter-group.is-region .admission-filter-options{grid-template-columns:repeat(6,minmax(0,1fr))}
  .admission-filter-group.is-field .admission-filter-options{grid-template-columns:repeat(4,minmax(0,1fr))}
}

.admission-stat-strip{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px}
.admission-stat-strip>div{display:grid;gap:4px;padding:10px 11px;border-radius:10px;background:#fbfcfe;border:1px solid #e2e7ef;min-width:0}
.admission-stat-strip small{display:block;font-size:10px;font-weight:850;color:#6f7c8d;line-height:1.25}
.admission-stat-strip b{display:block;font-size:15px;line-height:1.2;color:#26364c;white-space:normal}
.admission-case-search-table{table-layout:fixed;min-width:0!important;font-size:11px!important}
.admission-case-search-table th,.admission-case-search-table td{padding:7px 5px!important;overflow-wrap:anywhere;word-break:keep-all;vertical-align:middle}
.admission-case-print-header{display:none}
.admission-linked-focus{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:9px 11px;border:1px solid #d6e0ed;border-radius:10px;background:#f4f8fd;color:#315a86;font-size:11.5px}
@media(max-width:760px){.admission-stat-strip{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media(max-width:1080px){.admission-student-profile{grid-template-columns:minmax(125px,.42fr) minmax(0,1.58fr)!important}.admission-student-score-groups{grid-template-columns:minmax(200px,.9fr) minmax(230px,1.1fr)}}
@media(max-width:900px){
  .admission-student-score-groups{grid-template-columns:1fr}
  .admission-detail-options{grid-template-columns:repeat(2,minmax(0,1fr))}
  .admission-detail-options.is-grouped{grid-template-columns:repeat(2,minmax(0,1fr))}
  .admission-case-search-controls{grid-template-columns:1fr}
  .admission-case-summary{grid-template-columns:repeat(3,minmax(0,1fr))!important}
  .admission-case-two{grid-template-columns:1fr!important}
  .admission-case-student{grid-template-columns:1fr!important}
  .admission-student-profile{grid-template-columns:1fr!important}
  .admission-case-university{grid-template-columns:1fr!important}
  .admission-filter-primary,.admission-filter-secondary{grid-template-columns:1fr}
  .admission-case-comparison{grid-template-columns:1fr}
  .admission-university-choice-grid{grid-template-columns:repeat(2,minmax(0,1fr))}
  .admission-university-picker{grid-template-columns:1fr;width:100%}
  .admission-university-control-label{align-items:flex-start;flex-direction:column;gap:2px}
  .admission-university-searchbox input{font-size:14px}
}
/* Ver5: 홈페이지 글꼴에 맞춘 전형 선택과 의미가 보이는 빠른 필터 */
.admission-method-filter,
.admission-method-filter button,
.admission-method-filter input{
  font-family:KDRound,Pretendard,"Apple SD Gothic Neo","Malgun Gothic","Noto Sans KR",sans-serif!important;
  letter-spacing:-.025em!important;
  font-synthesis:none;
}
.admission-method-filter-head b{font-size:15px!important;font-weight:900!important;letter-spacing:-.035em!important}
.admission-method-filter-head span{font-weight:650!important;letter-spacing:-.018em!important}
.admission-method-head{font-size:13.5px!important;font-weight:850!important;letter-spacing:-.035em!important;border-radius:11px!important}
.admission-method-detail{font-size:10.8px!important;font-weight:750!important;letter-spacing:-.025em!important;border-radius:10px!important;line-height:1.35!important}
.admission-method-detail small,.admission-method-head small{letter-spacing:-.01em!important}

.admission-quick-filter{
  display:grid!important;
  grid-template-columns:minmax(285px,.72fr) minmax(600px,1.28fr);
  align-items:stretch;
  gap:12px;
  padding:13px;
  overflow:visible;
  border-color:#d9e1ec;
  background:linear-gradient(135deg,#fbfdff,#f7f9fd);
}
.admission-quick-filter-group{
  display:grid!important;
  grid-template-columns:auto minmax(0,1fr)!important;
  align-items:center;
  gap:12px;
  min-width:0;
  padding:9px 10px;
  border:1px solid #e0e6ef;
  border-radius:12px;
  background:#fff;
}
.admission-quick-filter-label{
  display:grid;
  gap:2px;
  min-width:94px;
}
.admission-quick-filter-label b{font-size:14px;line-height:1.2;font-weight:950;color:#23374f;letter-spacing:-.03em}
.admission-quick-filter-label span{font-size:10.2px;line-height:1.3;font-weight:750;color:#6b7a8f}
.admission-quick-filter-options{display:flex;align-items:center;justify-content:flex-end;gap:6px;flex-wrap:nowrap;min-width:0}
.admission-quick-filter .admission-filter-chip{min-height:36px;padding:7px 11px;font-size:12px;font-weight:900}
.admission-support-filter{
  display:grid;
  gap:1px;
  align-content:center;
  justify-items:center;
  min-width:78px;
  min-height:42px;
  padding:5px 8px;
  border:1px solid;
  border-radius:11px;
  cursor:pointer;
  font:inherit;
  line-height:1.15;
  transition:transform .15s,box-shadow .15s,filter .15s;
  white-space:nowrap;
}
.admission-support-filter:hover:not(:disabled){transform:translateY(-1px);box-shadow:0 4px 10px rgba(42,59,82,.10);filter:saturate(1.04)}
.admission-support-filter:disabled{opacity:.45;cursor:not-allowed}
.admission-support-filter b{font-size:11.5px;font-weight:950;letter-spacing:-.025em;line-height:1.2}
.admission-support-filter small{font-size:9px;font-weight:850;opacity:.9;letter-spacing:-.02em;line-height:1.2}
.admission-quick-filter-note{grid-column:1/-1;font-size:10.2px;color:#6f7c8d;font-weight:750;line-height:1.4;padding:0 2px}
@media(max-width:980px){
  .admission-quick-filter{grid-template-columns:1fr!important}
  .admission-quick-filter-group{grid-template-columns:130px minmax(0,1fr)!important}
}
@media(max-width:760px){
  .admission-quick-filter-group{grid-template-columns:1fr!important}
  .admission-quick-filter-options{justify-content:flex-start;overflow-x:auto;padding-bottom:2px}
}

.admission-case-search-controls{
  display:flex;
  align-items:stretch;
  gap:10px;
  flex-wrap:wrap;
  width:100%;
  min-width:0;
}
.admission-case-search-controls>.admission-search-shell{
  flex:1 1 240px;
  width:auto;
  min-width:240px;
  overflow:hidden;
}
.admission-case-search-actions{
  flex:1 1 790px;
  display:grid;
  grid-template-columns:minmax(250px,285px) minmax(310px,1fr) minmax(128px,142px) minmax(168px,184px);
  align-items:stretch;
  justify-content:end;
  gap:8px;
  min-width:0;
}
.admission-case-student-benchmark{
  min-width:0;
  width:100%;
  padding:8px 10px;
}
.admission-case-range-filter{
  flex-wrap:nowrap;
  min-width:0;
  padding:7px 8px;
  gap:5px;
}
.admission-case-range-filter>span{font-size:10.5px}
.admission-case-range-filter .admission-filter-chip{min-height:34px;padding:6px 10px;font-size:11.5px}
.admission-case-sort-select,.admission-case-print-button{width:100%;font-weight:850!important;letter-spacing:-.025em!important}
@media(max-width:1220px){
  .admission-case-search-controls>.admission-search-shell{flex-basis:100%}
  .admission-case-search-actions{flex-basis:100%;grid-template-columns:minmax(250px,1fr) minmax(300px,1.25fr) minmax(128px,142px) minmax(168px,184px)}
}
@media(max-width:760px){
  .admission-case-search-actions{grid-template-columns:1fr 1fr}
  .admission-case-range-filter{overflow-x:auto}
  .admission-case-print-button,.admission-case-sort-select{min-width:0}
  .admission-case-print-control{grid-template-columns:1fr}
}

.admission-case-benchmark-body{display:grid;grid-template-columns:minmax(76px,.78fr) minmax(94px,1.22fr);gap:8px;align-items:end;margin-top:3px}
.admission-case-benchmark-primary{display:grid;gap:1px;min-width:0}
.admission-case-benchmark-primary strong{font-size:21px!important;line-height:1!important;color:#173f70}
.admission-case-benchmark-primary small{font-size:9.5px!important;font-weight:850!important;color:#66788e!important}
.admission-case-benchmark-companion{display:grid;gap:2px;align-content:center;min-height:42px;padding:6px 8px;border-radius:9px;background:#f3f7fc;border:1px solid #dce6f1;min-width:0}
.admission-case-benchmark-companion span{font-size:9px;font-weight:850;color:#718196;white-space:nowrap}
.admission-case-benchmark-companion b{font-size:12px;color:#365878;white-space:nowrap}
.admission-case-student-benchmark em{display:block;margin-top:5px;font-size:9px!important;line-height:1.3!important;white-space:normal!important}
.admission-case-range-filter>span{font-weight:900!important;color:#3d5068!important;letter-spacing:-.025em}

/* Ver13: compact 9-grade-only student benchmark */
.admission-case-search-actions{
  grid-template-columns:minmax(150px,180px) minmax(300px,1fr) minmax(118px,132px) minmax(164px,178px)!important;
}
.admission-case-student-benchmark{
  display:grid!important;
  grid-template-columns:1fr!important;
  align-content:center;
  min-width:0!important;
  padding:8px 11px!important;
  gap:5px!important;
}
.admission-case-benchmark-head{grid-column:auto!important}
.admission-case-benchmark-head>small{font-size:9.2px;color:#6c7f96;font-weight:900;white-space:nowrap}
.admission-case-benchmark-primary{display:flex!important;align-items:end;justify-content:space-between;gap:8px}
.admission-case-benchmark-primary strong{font-size:22px!important}
.admission-case-benchmark-primary small{padding-bottom:2px}
.admission-case-benchmark-companion,.admission-grade-system-toggle,.admission-case-student-benchmark em{display:none!important}
@media(max-width:1220px){
  .admission-case-search-actions{grid-template-columns:minmax(150px,180px) minmax(290px,1fr) minmax(118px,132px) minmax(164px,178px)!important}
}
@media(max-width:760px){
  .admission-case-search-actions{grid-template-columns:1fr 1fr!important}
  .admission-case-student-benchmark,.admission-case-range-filter{grid-column:1/-1}
}
/* Ver15: 빠른 필터 겹침 방지와 전형명 중앙 정렬 */
.admission-method-head,.admission-method-detail{display:flex!important;align-items:center!important;justify-content:center!important;text-align:center!important}
.admission-method-head>span,.admission-method-detail>span{width:100%;text-align:center}
.admission-quick-filter{grid-template-columns:minmax(330px,.8fr) minmax(500px,1.2fr)!important;gap:10px!important}
.admission-quick-filter-group{grid-template-columns:minmax(88px,105px) minmax(0,1fr)!important;gap:9px!important;padding:9px!important}
.admission-quick-filter-options{justify-content:flex-start!important;flex-wrap:wrap!important;overflow:visible!important}
.admission-quick-filter .admission-filter-chip{flex:0 0 auto;min-width:58px;padding:7px 10px!important}
.admission-support-filter{min-width:68px!important;flex:1 1 68px;max-width:92px}
.admission-quick-filter-label span{white-space:normal!important;word-break:keep-all}
.admission-vertical-chart{display:grid;grid-template-columns:repeat(auto-fit,minmax(74px,1fr));gap:10px;align-items:end;min-height:300px;padding:18px 8px 6px;border-radius:14px;background:linear-gradient(180deg,#fbfdff,#f7f9fc);border:1px solid #e1e7ef}
.admission-vertical-column{display:grid;grid-template-rows:210px auto auto;gap:7px;min-width:0;text-align:center}
.admission-vertical-bars{height:210px;display:flex;align-items:flex-end;justify-content:center;gap:7px;padding:0 5px;border-bottom:1px solid #dbe3ec;background:repeating-linear-gradient(to top,transparent 0,transparent 41px,#e8edf3 42px)}
.admission-vertical-bar{position:relative;width:min(24px,38%);min-height:2px;border-radius:7px 7px 2px 2px;box-shadow:0 2px 7px rgba(45,68,96,.10)}
.admission-vertical-bar.support{background:linear-gradient(180deg,#6f94c8,#3f70ad)}
.admission-vertical-bar.accept{background:linear-gradient(180deg,#72aa84,#43805a)}
.admission-vertical-bar b{position:absolute;left:50%;top:-19px;transform:translateX(-50%);font-size:9.5px;color:#344a64;white-space:nowrap}
.admission-vertical-label{min-height:36px;display:flex;align-items:flex-start;justify-content:center;font-size:10.5px;font-weight:900;line-height:1.25;word-break:keep-all}
.admission-vertical-rate{font-size:9px;color:#718095;font-weight:800}
@media(max-width:1180px){.admission-quick-filter{grid-template-columns:1fr!important}.admission-quick-filter-group{grid-template-columns:120px minmax(0,1fr)!important}}
@media(max-width:680px){.admission-quick-filter-group{grid-template-columns:1fr!important}.admission-vertical-chart{grid-template-columns:repeat(3,minmax(76px,1fr));overflow-x:auto}.admission-vertical-column{min-width:76px}}

/* Ver16: 대입 비교·필터·전형 통계 정돈 */
.admission-comparison-summary{align-items:stretch!important}
.admission-comparison-summary>div{display:grid!important;align-content:center!important;gap:5px!important;min-height:74px!important;padding:11px 13px!important}
.admission-comparison-summary small{font-size:10.5px!important;font-weight:850!important;color:#6d7b8d!important;line-height:1.25!important}
.admission-comparison-summary b{font-size:19px!important;line-height:1.05!important;font-weight:950!important;font-variant-numeric:tabular-nums}
.admission-quick-filter{align-items:stretch!important}
.admission-quick-filter-group{align-items:center!important;min-height:70px}
.admission-quick-filter-label{align-content:center!important;gap:4px!important}
.admission-quick-filter-label b{font-size:14.5px!important}.admission-quick-filter-label span{font-size:10.5px!important;line-height:1.35!important;color:#63758d!important}
.admission-quick-filter-group:nth-child(2) .admission-quick-filter-label span{color:#9a5f22!important;font-weight:900!important}
.admission-quick-filter-group:first-child .admission-quick-filter-options{display:grid!important;grid-template-columns:repeat(4,minmax(62px,1fr))!important;width:100%}
.admission-quick-filter-group:nth-child(2) .admission-quick-filter-options{display:grid!important;grid-template-columns:repeat(6,minmax(62px,1fr))!important;width:100%}
.admission-quick-filter-options>button{width:100%;min-width:0!important}
@media(max-width:980px){.admission-quick-filter-group:first-child .admission-quick-filter-options{grid-template-columns:repeat(4,minmax(58px,1fr))!important}.admission-quick-filter-group:nth-child(2) .admission-quick-filter-options{grid-template-columns:repeat(3,minmax(72px,1fr))!important}}
@media(max-width:560px){.admission-quick-filter-group:first-child .admission-quick-filter-options{grid-template-columns:repeat(2,minmax(72px,1fr))!important}.admission-quick-filter-group:nth-child(2) .admission-quick-filter-options{grid-template-columns:repeat(2,minmax(72px,1fr))!important}}
.admission-support-filter{min-height:44px!important;padding:6px 10px!important}.admission-support-filter b{font-size:11.5px!important}.admission-support-filter small{font-size:9px!important;line-height:1.2!important}
.admission-case-student-benchmark{min-width:205px!important;gap:7px!important;padding:10px 12px!important}
.admission-case-benchmark-head{display:flex!important;align-items:center!important;justify-content:space-between!important;gap:9px!important}
.admission-grade-system-toggle{display:inline-flex!important;gap:3px!important;padding:3px!important;border-radius:999px;background:#edf2f8;border:1px solid #d7e1ec}
.admission-grade-system-toggle button{border:0;background:transparent;color:#65758a;border-radius:999px;padding:4px 7px;font-size:9px;font-weight:950;cursor:pointer;white-space:nowrap}
.admission-grade-system-toggle button.is-active{background:#315f95;color:#fff;box-shadow:0 2px 6px rgba(49,95,149,.22)}.admission-grade-system-toggle button:disabled{opacity:.35}
.admission-case-student-benchmark em{display:block!important;font-style:normal;font-size:8.8px;color:#7a899b;font-weight:750}
.admission-vertical-shell{display:grid;gap:12px;height:100%}
.admission-vertical-rate{display:grid!important;gap:1px!important}.admission-vertical-rate b{font-size:11px;color:#315f95}.admission-vertical-rate span{font-size:8.7px;color:#7c899a}
.admission-vertical-summary{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;padding:10px;border-radius:12px;background:#f5f8fc;border:1px solid #dfe6ef}
.admission-vertical-summary>div{display:grid;gap:2px;padding:8px 9px;border-radius:9px;background:#fff;border:1px solid #e4e9ef;min-width:0}
.admission-vertical-summary small{font-size:9.5px;color:#718197;font-weight:850}.admission-vertical-summary b{font-size:13px;color:#294969;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
@media(max-width:680px){.admission-vertical-summary{grid-template-columns:1fr}.admission-case-student-benchmark{min-width:0!important;width:100%}}

.admission-link-button.is-navi{background:#edf4fb!important;border-color:#bfd0e3!important;color:#315f91!important}
.admission-link-button.is-plan{background:#315f91!important;border-color:#315f91!important;color:#fff!important}
.admission-row-actions{display:flex;align-items:center;justify-content:center;gap:4px;flex-wrap:wrap}
.admission-row-actions button,.admission-mini-link{border:1px solid #cfd9e5;border-radius:7px;background:#fff;color:#315f91;padding:4px 6px;font-size:9px;font-weight:900;cursor:pointer;white-space:nowrap}
.admission-row-actions button.is-plan,.admission-mini-link.is-plan{background:#eef3fb;border-color:#bdcfe3;color:#264f7a}
.admission-case-row-tools{display:flex!important;align-items:center;justify-content:center;gap:3px;flex-wrap:wrap}
@media print{
  body.print-admission-case-search{margin:0!important;background:#fff!important;-webkit-print-color-adjust:exact!important;print-color-adjust:exact!important}
  body.print-admission-case-search *{visibility:hidden!important}
  body.print-admission-case-search .admission-case-print-root,
  body.print-admission-case-search .admission-case-print-root *{visibility:visible!important}
  body.print-admission-case-search .admission-case-print-root{position:absolute!important;left:0!important;top:0!important;width:100%!important;max-width:100%!important;margin:0!important;padding:0!important;overflow:visible!important;box-sizing:border-box!important}
  body.print-admission-case-search .admission-case-print-root .no-print,
  body.print-admission-case-search .admission-case-print-root .screen-only{display:none!important}
  body.print-admission-case-search .admission-case-print-root .print-only{display:block!important;width:100%!important;max-width:100%!important;overflow:visible!important}
  body.print-admission-case-search .print-portrait-only,
  body.print-admission-case-search .print-landscape-only{display:none!important}
  body.print-admission-portrait .print-portrait-only{display:block!important}
  body.print-admission-landscape .print-landscape-only{display:block!important}
  body.print-admission-case-search .admission-case-print-header{display:flex!important;align-items:flex-end;justify-content:space-between;gap:12px;margin-bottom:8px;padding-bottom:7px;border-bottom:2px solid #334f78;break-after:avoid-page}
  body.print-admission-case-search .admission-case-print-header>div{display:grid;gap:2px;min-width:0}
  body.print-admission-case-search .admission-case-print-header h2{font-size:15pt!important;line-height:1.2!important;color:#1f2c3c!important}
  body.print-admission-case-search .admission-case-print-header strong{font-size:8.6pt!important;color:#2e527f!important;line-height:1.3!important}
  body.print-admission-case-search .admission-case-print-header span{font-size:7.5pt!important;line-height:1.35!important;color:#5f6874!important}
  body.print-admission-case-search .admission-case-print-header>span{text-align:right}
  body.print-admission-case-search .admission-case-print-root [style*="overflow"]{overflow:visible!important}
  body.print-admission-case-search .admission-case-search-table{font-size:6.7pt!important;width:100%!important;max-width:100%!important;min-width:0!important;table-layout:fixed!important;border-collapse:collapse!important}
  body.print-admission-case-search .admission-case-search-table thead{display:table-header-group!important}
  body.print-admission-case-search .admission-case-search-table tr{break-inside:avoid-page;page-break-inside:avoid}
  body.print-admission-case-search .admission-case-search-table th,
  body.print-admission-case-search .admission-case-search-table td{padding:3.5px 2px!important;line-height:1.22!important;white-space:normal!important;word-break:keep-all!important;overflow-wrap:anywhere!important;vertical-align:middle!important}
  body.print-admission-case-search .admission-case-search-table th{font-size:6.5pt!important}
  body.print-admission-case-search .admission-case-search-table td b{font-size:inherit!important}
  body.print-admission-case-search .admission-case-search-table small{font-size:5.6pt!important;line-height:1.2!important}
  body.print-admission-case-search .admission-case-search-table a{color:inherit!important;text-decoration:none!important}
  body.print-admission-b4 .admission-case-print-root{max-width:none!important;width:100%!important}body.print-admission-b4 .admission-case-search-table{font-size:7.4pt!important}body.print-admission-b4 .admission-case-print-header h2{font-size:17pt!important}body.print-admission-b4 .admission-case-search-table th{font-size:7.1pt!important}
  body.print-admission-portrait .admission-case-print-root{width:calc(100% - 2mm)!important;margin:0 auto!important}body.print-admission-portrait .admission-case-search-table{font-size:7pt!important}
  body.print-admission-portrait .admission-case-search-table th{font-size:6.8pt!important}
  body.print-admission-portrait .admission-case-search-table th,
  body.print-admission-portrait .admission-case-search-table td{padding:3.6px 2.5px!important}
  body.print-admission-portrait .admission-case-portrait-table td>small{display:block;margin-top:2px}
  body.print-admission-portrait .admission-case-row-band{font-size:5.8pt!important;padding:1px 3px!important}
}
@media(max-width:640px){
  .admission-case-summary{grid-template-columns:repeat(2,minmax(0,1fr))!important}
  .admission-filter-group.is-region .admission-filter-options{grid-template-columns:repeat(3,minmax(0,1fr))}
  .admission-filter-group.is-field .admission-filter-options{grid-template-columns:repeat(2,minmax(0,1fr))}
  .admission-university-choice-grid{grid-template-columns:1fr}
  .admission-filter-priority{grid-template-columns:1fr}
  .admission-filter-secondary-options{grid-template-columns:repeat(2,minmax(0,1fr))}
  .admission-detail-options{grid-template-columns:1fr}
  .admission-detail-options.is-grouped{grid-template-columns:1fr}
  .admission-student-metrics small{white-space:normal}
}

/* Ver17: browser-verified responsive layout */
.admission-quick-filter{
  grid-template-columns:minmax(0,.78fr) minmax(0,1.22fr)!important;
  gap:10px!important;
  padding:11px!important;
  overflow:hidden!important;
}
.admission-quick-filter-group{
  display:grid!important;
  grid-template-columns:1fr!important;
  grid-template-rows:auto auto!important;
  align-content:start!important;
  gap:8px!important;
  min-width:0!important;
  min-height:0!important;
  padding:10px 11px!important;
}
.admission-quick-filter-label{
  display:flex!important;
  align-items:baseline!important;
  gap:8px!important;
  min-width:0!important;
}
.admission-quick-filter-label b{flex:0 0 auto;font-size:14px!important}
.admission-quick-filter-label span{min-width:0;font-size:10.3px!important;line-height:1.3!important;white-space:normal!important;color:#6a7b90!important}
.admission-quick-filter-group:nth-child(2) .admission-quick-filter-label span{color:#955c20!important;font-weight:900!important}
.admission-quick-filter-options{display:grid!important;align-items:stretch!important;gap:6px!important;width:100%!important;min-width:0!important;overflow:visible!important}
.admission-quick-filter-group:first-child .admission-quick-filter-options{grid-template-columns:repeat(4,minmax(0,1fr))!important}
.admission-quick-filter-group:nth-child(2) .admission-quick-filter-options{grid-template-columns:repeat(6,minmax(0,1fr))!important}
.admission-quick-filter-options>button{width:100%!important;min-width:0!important;max-width:none!important}
.admission-quick-filter .admission-filter-chip{min-height:36px!important;padding:7px 6px!important;font-size:11.6px!important;white-space:nowrap!important}
.admission-support-filter{min-width:0!important;max-width:none!important;min-height:42px!important;padding:5px 4px!important}
.admission-support-filter b{font-size:11px!important}.admission-support-filter small{font-size:8.6px!important}
.admission-quick-filter-note{font-size:10px!important;line-height:1.45!important;padding:0 3px!important}
@media(max-width:1120px){
  .admission-quick-filter{grid-template-columns:1fr!important}
}
@media(max-width:720px){
  .admission-quick-filter-group:first-child .admission-quick-filter-options{grid-template-columns:repeat(2,minmax(0,1fr))!important}
  .admission-quick-filter-group:nth-child(2) .admission-quick-filter-options{grid-template-columns:repeat(3,minmax(0,1fr))!important}
  .admission-quick-filter-label{align-items:flex-start;flex-direction:column;gap:2px!important}
}

.admission-case-search-controls{display:grid!important;grid-template-columns:1fr!important;gap:9px!important}
.admission-case-search-controls>.admission-search-shell{width:100%!important;min-width:0!important}
.admission-case-search-actions{
  width:100%!important;
  display:grid!important;
  grid-template-columns:minmax(200px,230px) minmax(300px,1fr) minmax(112px,126px) minmax(165px,180px)!important;
  gap:8px!important;
  align-items:stretch!important;
  min-width:0!important;
}
.admission-case-search-actions>*{min-width:0!important;max-width:100%!important}
.admission-case-student-benchmark{
  width:100%!important;
  min-width:0!important;
  padding:9px 10px!important;
  overflow:hidden!important;
  border-width:1px!important;
}
.admission-case-benchmark-head{min-width:0!important;gap:6px!important}
.admission-case-benchmark-head>span{font-size:10px!important;overflow:hidden;text-overflow:ellipsis;white-space:nowrap!important}
.admission-grade-system-toggle{flex:0 0 auto!important}
.admission-case-benchmark-primary{min-width:0!important}
.admission-case-benchmark-primary strong{font-size:20px!important;white-space:nowrap}
.admission-case-benchmark-primary small{font-size:9px!important;white-space:nowrap!important}
.admission-case-student-benchmark em{display:none!important}
.admission-case-range-filter{min-width:0!important;overflow:hidden!important;display:grid!important;grid-template-columns:auto repeat(4,minmax(48px,1fr))!important;align-items:center!important}
.admission-case-range-filter>span{font-size:10.4px!important;white-space:nowrap!important}
.admission-case-range-filter .admission-filter-chip{width:100%!important;min-width:0!important;padding:6px 5px!important}
.admission-case-compact-control{height:100%!important;align-content:center!important}
@media(max-width:980px){
  .admission-case-search-actions{grid-template-columns:minmax(190px,.8fr) minmax(300px,1.2fr)!important}
  .admission-case-sort-control,.admission-case-print-control{min-height:48px}
}
@media(max-width:680px){
  .admission-case-search-actions{grid-template-columns:1fr!important}
  .admission-case-range-filter{grid-template-columns:auto repeat(4,minmax(44px,1fr))!important}
}

.admission-type-performance-shell{display:grid;grid-template-columns:minmax(0,1fr) 178px;gap:12px;align-items:stretch;min-height:0}
.admission-type-performance-list{display:grid;gap:7px;align-content:start;padding:11px;border:1px solid #dce5ef;border-radius:13px;background:linear-gradient(180deg,#fbfdff,#f7f9fc)}
.admission-type-performance-row{display:grid;grid-template-columns:minmax(88px,116px) minmax(90px,1fr) 92px 58px;gap:8px;align-items:center;min-width:0;padding:5px 0;border-bottom:1px solid #edf1f5}
.admission-type-performance-row:last-child{border-bottom:0}
.admission-type-performance-label{font-size:11.4px;font-weight:950;color:#263a51;line-height:1.28;word-break:keep-all;overflow-wrap:anywhere}
.admission-type-performance-bars{display:grid;gap:5px;min-width:0}
.admission-type-performance-track{height:8px;border-radius:999px;background:#e9e6df;overflow:hidden}
.admission-type-performance-track span{display:block;height:100%;border-radius:inherit}
.admission-type-performance-track.support span{background:linear-gradient(90deg,#7198cc,#4b78b3)}
.admission-type-performance-track.accept span{background:linear-gradient(90deg,#7db28f,#4c8761)}
.admission-type-performance-counts{display:grid;grid-template-columns:1fr;gap:2px;white-space:nowrap}
.admission-type-performance-counts span{font-size:9.5px;color:#718096;font-weight:850}.admission-type-performance-counts b{font-size:11px;color:#294f7f;font-weight:950}
.admission-type-performance-rate{display:grid;justify-items:end;gap:0;min-width:55px;color:#2f6d4b}.admission-type-performance-rate b{font-size:12.5px;line-height:1.1;font-weight:950}.admission-type-performance-rate small{font-size:8.7px;font-weight:850;color:#718096}
.admission-type-summary{display:grid;grid-template-columns:1fr;gap:7px;align-content:start;padding:10px;border:1px solid #dce4ee;border-radius:13px;background:#f4f7fb}
.admission-type-summary>div{display:grid;gap:3px;padding:10px 11px;border-radius:10px;background:#fff;border:1px solid #e0e7ef;min-width:0}
.admission-type-summary small{font-size:9.7px;color:#718197;font-weight:850}.admission-type-summary b{font-size:14px;color:#294969;line-height:1.2;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.admission-type-summary em{font-size:11px;color:#2f6d4b;font-style:normal;font-weight:950}
.admission-overview-pair{grid-template-columns:minmax(590px,1.25fr) minmax(370px,.75fr)!important}
.admission-current-support .admission-section-heading{margin-bottom:17px!important}.admission-current-support .admission-section-heading h3{font-size:18px;line-height:1.25}.admission-current-support .admission-section-heading p{margin-top:7px!important;font-size:12px!important;line-height:1.65!important;color:#67768a!important}.admission-current-support .admission-section-heading p strong{color:#315a9b;font-weight:950}
@media(max-width:1120px){.admission-overview-pair{grid-template-columns:1fr!important}}
@media(max-width:760px){.admission-type-performance-shell{grid-template-columns:1fr}.admission-type-summary{grid-template-columns:repeat(2,minmax(0,1fr))}.admission-type-performance-row{grid-template-columns:minmax(80px,105px) minmax(80px,1fr) 70px 50px}}
.admission-case-conversion{display:grid;gap:10px;padding:14px 15px;border:1px solid #d8e1ee;border-radius:15px;background:linear-gradient(135deg,#f8fbff,#fcf9ff);box-shadow:0 4px 14px rgba(45,61,84,.04)}
.admission-case-conversion.is-empty,.admission-case-conversion.is-original{padding:14px 16px;background:#f7f8fa;color:#657184}
.admission-case-conversion.is-empty>div,.admission-case-conversion.is-original>div{display:grid;gap:5px;min-width:0}.admission-case-conversion.is-empty small,.admission-case-conversion.is-original small{display:block;font-size:10px;font-weight:900;color:#6e7d91}.admission-case-conversion.is-empty b,.admission-case-conversion.is-original b{display:block;font-size:13px;line-height:1.55;color:#3f5067;word-break:keep-all}
.admission-case-conversion-head{display:flex;align-items:center;justify-content:space-between;gap:14px;min-width:0}
.admission-case-conversion-head>div{display:grid;gap:2px;min-width:0}.admission-case-conversion-head small{font-size:10px;font-weight:900;color:#65768d}.admission-case-conversion-head b{font-size:13px;color:#29394f;line-height:1.4}.admission-case-conversion-head>span{flex:0 0 auto;padding:7px 10px;border-radius:10px;background:#ede8f7;color:#5d4a86;font-size:11px;font-weight:850}.admission-case-conversion-head>span strong{font-size:16px;margin-left:4px}
.admission-case-conversion-body{display:grid;grid-template-columns:120px minmax(260px,1fr) 150px 180px;gap:9px;align-items:stretch}
.admission-case-conversion-source,.admission-case-conversion-result{display:grid;align-content:center;gap:1px;padding:9px 11px;border:1px solid #dce4ef;border-radius:11px;background:#fff;min-width:0}.admission-case-conversion-source small,.admission-case-conversion-result small{font-size:9.5px;color:#738197;font-weight:850}.admission-case-conversion-source b,.admission-case-conversion-result b{font-size:17px;color:#29496c;line-height:1.15}.admission-case-conversion-source span,.admission-case-conversion-result span{font-size:9px;color:#798699;line-height:1.35;overflow-wrap:anywhere}
.admission-case-conversion-method{display:grid;grid-template-columns:1fr 1fr;gap:6px;padding:4px;border-radius:11px;background:#e9edf3}.admission-case-conversion-method button{display:grid;gap:2px;align-content:center;min-height:58px;padding:7px 9px;border:1px solid transparent;border-radius:9px;background:transparent;color:#667286;cursor:pointer}.admission-case-conversion-method button[aria-pressed="true"]{background:#fff;border-color:#c9d4e3;color:#2c4e76;box-shadow:0 3px 9px rgba(46,65,91,.12)}.admission-case-conversion-method b{font-size:11.5px}.admission-case-conversion-method small{font-size:9px}.admission-case-conversion-method em{font-style:normal;color:#6b4f91;font-size:9px}
.admission-case-conversion-group{display:grid;gap:4px;padding:8px 10px;border:1px solid #dce4ef;border-radius:11px;background:#fff}.admission-case-conversion-group span{font-size:9.5px;font-weight:850;color:#738197}.admission-case-conversion-group select{width:100%;min-width:0;height:32px;border:1px solid #cfd9e7;border-radius:8px;background:#fff;padding:0 7px;color:#33465e;font-size:11px;font-weight:850}
.admission-case-conversion-note{margin:0!important;padding:8px 10px;border-radius:9px;background:#eef7f3;color:#37654e;font-size:10px;line-height:1.45}.admission-case-conversion-note.is-warning{background:#fff5e9;color:#875922}
@media(max-width:1050px){.admission-case-conversion-body{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media(max-width:650px){.admission-case-conversion-head{align-items:flex-start;flex-direction:column}.admission-case-conversion-head>span{width:100%;text-align:center}.admission-case-conversion-body{grid-template-columns:1fr}.admission-case-conversion-method{grid-template-columns:1fr 1fr}}
/* Patch 42: 환산 선택 가독성 및 연결 범위 자동 보정 안내 */
.admission-case-conversion,.admission-case-conversion *{font-family:KDRound,Pretendard,"Noto Sans KR","Apple SD Gothic Neo","Malgun Gothic",sans-serif}
.admission-case-conversion-head small{font-size:11px!important;letter-spacing:-.01em}.admission-case-conversion-head b{font-size:14px!important;font-weight:900!important;letter-spacing:-.015em}
.admission-case-conversion-method button{min-height:64px!important;border-radius:11px!important}.admission-case-conversion-method b{font-size:13.5px!important;font-weight:950!important;letter-spacing:-.02em}.admission-case-conversion-method small{font-size:10.5px!important;font-weight:750!important}.admission-case-conversion-method em{font-size:10px!important;font-weight:950!important}
.admission-case-conversion-source small,.admission-case-conversion-result small,.admission-case-conversion-group span{font-size:10.5px!important}.admission-case-conversion-source b,.admission-case-conversion-result b{font-size:18px!important;font-weight:950!important}
.admission-case-conversion-group select{font-size:12.5px!important;font-weight:900!important}.admission-case-conversion-note{font-size:10.8px!important}
.admission-case-link-fallback{display:flex;align-items:flex-start;gap:8px;margin-top:8px;padding:10px 12px;border:1px solid #ecd2a9;border-radius:10px;background:#fff8ea;color:#77551d;font-size:11px;line-height:1.5}.admission-case-link-fallback svg{flex:0 0 auto;margin-top:1px}.admission-case-link-fallback span{display:grid;gap:2px}.admission-case-link-fallback b{font-size:11.5px;font-weight:950}

/* Patch 43: 지역 통계 균형 및 표본 규모 단계별 강조 */
.admission-overview-pair{grid-template-columns:repeat(2,minmax(0,1fr))!important;align-items:start!important}
.admission-region-bars{grid-template-columns:repeat(2,minmax(0,1fr))!important;column-gap:14px!important;row-gap:8px!important;align-content:start}
.admission-region-bar-row{grid-template-columns:58px minmax(74px,1fr) auto!important;gap:7px!important;padding:3px 0;min-width:0}
.admission-region-bar-row>b{font-size:11.5px!important;white-space:nowrap}
.admission-region-bar-row .admission-case-count-pill{padding:4px 7px!important;font-size:9.8px!important}
.admission-region-bar-row>div:last-child{display:grid!important;grid-template-columns:1fr!important;justify-items:end!important;gap:2px!important}
.admission-sample-badge{font-family:KDRound,Pretendard,"Noto Sans KR","Apple SD Gothic Neo","Malgun Gothic",sans-serif!important;letter-spacing:-.02em;box-shadow:0 4px 10px rgba(20,27,36,.14)!important;text-shadow:0 1px 0 rgba(0,0,0,.18)}
.admission-sample-badge.is-many{padding:6px 11px!important;background:#203b55!important;border-color:#5892b8!important;color:#e8f7ff!important;font-size:11.5px!important;font-weight:950!important}
.admission-sample-badge.is-adequate{padding:6px 10px!important;background:#403752!important;border-color:#8d79b5!important;color:#f5edff!important;font-size:11px!important;font-weight:925!important}
.admission-sample-badge.is-low{padding:5px 9px!important;background:#4a3524!important;border-color:#bd8849!important;color:#fff1ca!important;font-size:10.5px!important;font-weight:900!important}
@media(max-width:1120px){
  .admission-overview-pair{grid-template-columns:repeat(2,minmax(0,1fr))!important}
  .admission-region-bars{grid-template-columns:repeat(2,minmax(0,1fr))!important}
}
@media(max-width:860px){.admission-overview-pair,.admission-region-bars{grid-template-columns:1fr!important}}

`

function num(v){
  if(v==null||v===""||(typeof v==="string"&&v.trim()===""))return null;
  const x=Number(v);
  return Number.isFinite(x)?x:null;
}
function fmt(v,d=2){const x=num(v);return x==null?"-":Number(x.toFixed(d)).toString()}
function unique(values){return Array.from(new Set(values.filter(v=>v!=null&&String(v).trim()!=="")))}
function record(data,entryYear,key){return data?.[`${entryYear}:${key}`]||data?.[key]||null}
function entryYearForGrade(settings,grade){const year=Number(settings?.academicYear)||new Date().getFullYear();const hit=(settings?.cohorts||[]).find(x=>Number(x.currentGrade)===Number(grade)&&x.status!=="졸업");return Number(hit?.entryYear)||year-Number(grade)+1}
function studentProfile(sid,roster,gdb,currentGrade,conversionMethod=DEFAULT_CONVERSION_METHOD,conversionGroup="전교과",betaData=null){
  if(!sid)return null;
  const info=roster?.[sid]||{};
  const grade=Number(info.grade)||Number(String(sid).charAt(0))||Number(currentGrade)||1;
  const entryYear=Number(info.entryYear)||entryYearForGrade(gdb.cohortSettings,grade);
  const gradeSystem=entryYear>=2025?5:9;
  const subjectLists=SEMESTERS.map(k=>record(gdb.semesterData,entryYear,k)?.students?.[sid]?.subjects||null);
  const groups=computeAllGroupAverages(subjectLists,gradeSystem);
  const groupKey=gradeSystem===9?"전과목":CASE_GROUP_KEYS[conversionGroup]||"전과목";
  const selectedGroup=groups?.[groupKey]||groups?.전과목;
  const average=gradeSystem===5?selectedGroup?.avg5:selectedGroup?.avg9;
  const legacyConverted=average==null?null:(gradeSystem===5?grade5to9(average):average);
  const statistical=gradeSystem===5&&conversionMethod==="statistical"&&average!=null?conversionDetails(betaData,"statistical",conversionGroup,average):null;
  const conversionApplied=gradeSystem===9?"original":conversionMethod;
  const converted=conversionApplied==="statistical" ? statistical?.value ?? null : legacyConverted;
  const conversionLabel=conversionApplied==="statistical"?`통계 Beta · ${conversionGroup}`:conversionApplied==="legacy"?`기존 환산 · ${conversionGroup}`:"9등급 원등급";
  const latestMock=MOCKS.slice().reverse().find(k=>hasReportMockGrades(record(gdb.mockData,entryYear,k)?.students?.[sid]));
  const mock=latestMock?record(gdb.mockData,entryYear,latestMock)?.students?.[sid]||{}:{};
  let name=info.name||"";
  if(!name){for(const k of SEMESTERS.slice().reverse()){name=record(gdb.semesterData,entryYear,k)?.students?.[sid]?.name||"";if(name)break}}
  return{sid:String(sid),name,grade,entryYear,gradeSystem,average,converted,legacyConverted,conversionMethod,conversionApplied,conversionGroup,conversionLabel,conversionRange:statistical?.range||"",conversionCumulative:statistical?.cumulative||"",sums:computeMockExamSums(mock)};
}
function groupStats(rows,getter){const map=new Map();rows.forEach(row=>{const key=getter(row)||"미지정";if(!map.has(key))map.set(key,[]);map.get(key).push(row)});return Array.from(map,([label,items])=>{const accepted=items.filter(x=>x.finalResult==="합격");return{label,total:items.length,accepted:accepted.length,first:items.filter(x=>x.finalResultDetail==="최초합격").length,waitlist:items.filter(x=>x.finalResultDetail==="충원합격").length,rejected:items.filter(x=>x.finalResult==="불합격").length,rate:items.length?accepted.length/items.length*100:null,median:median(accepted.map(x=>x.overallGrade)),sample:items[0]||null}}).sort((a,b)=>b.total-a.total||a.label.localeCompare(b.label,"ko"))}
function resultStyle(value){if(value==="최초합격")return{color:COLORS.blue,background:"#edf3ff",borderColor:"#cbd9ef"};if(value==="충원합격")return{color:COLORS.purple,background:"#f3effa",borderColor:"#d8cdea"};if(value==="불합격")return{color:COLORS.red,background:"#fff0f0",borderColor:"#efcaca"};return{color:COLORS.muted,background:"#f4f2ed",borderColor:"#ddd8cd"}}
function caseSufficiency(total){
  if(total>=20)return{label:"표본 많음",detail:"20건 이상",level:"many"};
  if(total>=10)return{label:"표본 적당",detail:"10~19건",level:"adequate"};
  return{label:"표본 적음",detail:total>=5?"5~9건":"4건 이하 · 해석 주의",level:"low"};
}
function signedGradeGap(studentGrade,cutGrade){
  const student=num(studentGrade),cut=num(cutGrade);
  if(student==null||cut==null)return null;
  return Math.round((student-cut)*100)/100;
}
function gradeDifference(studentGrade,cutGrade){
  const diff=signedGradeGap(studentGrade,cutGrade);
  if(diff==null)return{label:"-",detail:"비교 불가",color:"#777167",background:"#f3f1ed"};
  if(Math.abs(diff)<0.05)return{label:"±0.0",detail:"합격자 전교과 50%컷과 유사",color:"#315a9b",background:"#edf3ff"};
  const label=`${diff>0?"+":""}${fmt(diff)}`;
  return diff<0
    ?{label,detail:`50%컷보다 ${fmt(Math.abs(diff))}등급 앞`,color:"#2f7347",background:"#edf8f0"}
    :{label,detail:`50%컷보다 ${fmt(diff)}등급 뒤`,color:"#9a3f3f",background:"#fff0f0"};
}
const CASE_CAMPUS_ALIASES=["서울","세종","글로컬","글로벌","메디컬","ERICA","WISE","와이즈","국제","죽전","천안","안성","수원","송도","미래","다빈치","용인","경주"];
const CASE_MULTI_CAMPUS_BY_REGION={
  건국대:{서울:"서울",충북:"글로컬"},고려대:{서울:"서울",세종:"세종"},가천대:{경기:"글로벌",인천:"메디컬"},
  경희대:{서울:"서울",경기:"국제"},단국대:{경기:"죽전",충남:"천안"},한양대:{서울:"서울",경기:"ERICA"},
  홍익대:{서울:"서울",세종:"세종"},중앙대:{서울:"서울",경기:"다빈치"},한국외국어대:{서울:"서울",경기:"글로벌"},
  연세대:{서울:"서울",강원:"미래"},성균관대:{서울:"서울",경기:"수원"},명지대:{서울:"서울",경기:"용인"},경기대:{서울:"서울",경기:"수원"},
  동국대:{서울:"서울",경북:"WISE",경주:"WISE"}
};
const CASE_CAMPUS_LOCATION_ALIASES={
  가천대:{성남:"글로벌",인천:"메디컬",글로벌:"글로벌",메디컬:"메디컬"},
  한양대:{서울:"서울",안산:"ERICA",ERICA:"ERICA"},
  경희대:{서울:"서울",용인:"국제",수원:"국제",국제:"국제"},
  단국대:{용인:"죽전",죽전:"죽전",천안:"천안"},
  경기대:{서울:"서울",수원:"수원"},
  명지대:{서울:"서울",용인:"용인"},
  동국대:{서울:"서울",경북:"WISE",경주:"WISE",WISE:"WISE",와이즈:"WISE"},
};
function canonicalCaseCampus(universityName,campus=""){const raw=String(campus||"").trim();if(!raw)return"";if(/^(?:WISE|와이즈|경주)$/i.test(raw))return"WISE";const aliases=CASE_CAMPUS_LOCATION_ALIASES[caseUniversityBase(universityName)]||{};return aliases[raw]||aliases[raw.toUpperCase()]||(raw.toUpperCase()==="ERICA"?"ERICA":raw)}

function caseUniversityBase(value){return String(value||"").normalize("NFKC").replace(/\([^)]*\)|\[[^\]]*\]|\{[^}]*\}/g,"").replace(/여자대학교/g,"여대").replace(/여자대학/g,"여대").replace(/대학교/g,"대").replace(/\s+(?:서울|세종|죽전|천안|글로컬|글로벌|메디컬|ERICA|WISE|와이즈|국제|미래|다빈치|용인|수원|경주)(?:캠퍼스|캠)?\s*$/gi,"").replace(/(?:서울|세종|죽전|천안|글로컬|글로벌|메디컬|ERICA|WISE|와이즈|국제|미래|다빈치|용인|수원|경주)캠퍼스/gi,"").replace(/캠퍼스/g,"").replace(/\s+/g,"").replace(/[()\[\]{}·ㆍ.\-,_]/g,"").toLowerCase()}
function caseRegion(value){const text=String(value||"").normalize("NFKC").replace(/특별시|광역시|특별자치시|특별자치도|도$/g,"").trim();if(!text||text==="미지정"||text==="공통")return"";const aliases={경기도:"경기",충청남도:"충남",충청북도:"충북",전라남도:"전남",전라북도:"전북",경상남도:"경남",경상북도:"경북",제주도:"제주"};return aliases[text]||text}
function explicitCaseCampus(value){const source=String(value||"").normalize("NFKC");if(/\bWISE\b|와이즈/i.test(source))return"WISE";const bracket=source.match(/[（(\[]\s*([^）)\]]+)\s*[）)\]]/);const bracketValue=String(bracket?.[1]||"").replace(/캠퍼스|캠$/gi,"").trim();const mapped=canonicalCaseCampus(source,bracketValue);if(bracketValue&&(mapped!==bracketValue||CASE_CAMPUS_ALIASES.some(name=>bracketValue.toUpperCase()===name.toUpperCase())||/캠퍼스/i.test(String(bracket?.[1]||""))))return mapped;const suffix=CASE_CAMPUS_ALIASES.find(name=>new RegExp(`${name}\\s*(?:캠퍼스|캠)`,"i").test(source));return suffix?canonicalCaseCampus(source,suffix):""}
function caseCampusLabel(value,region=""){const explicit=explicitCaseCampus(value);if(explicit)return explicit;const base=caseUniversityBase(value);const regionCampus=CASE_MULTI_CAMPUS_BY_REGION[base]?.[caseRegion(region)]||"";return canonicalCaseCampus(value,regionCampus)}
function caseCampusForRow(row){
  const raw=String(row?.university||"").trim();
  const normalized=String(row?.universityNormalized||"").trim();
  const rawExplicit=explicitCaseCampus(raw);
  if(rawExplicit)return rawExplicit;
  const base=caseUniversityBase(raw||normalized);
  const regionCampus=CASE_MULTI_CAMPUS_BY_REGION[base]?.[caseRegion(row?.region)]||"";
  if(regionCampus)return regionCampus;
  const normalizedExplicit=explicitCaseCampus(normalized);
  if(normalizedExplicit)return normalizedExplicit;
  return caseCampusLabel(normalized||raw,row?.region);
}
function normalizeUniversityLink(value,region=""){return `${caseUniversityBase(value)}|${caseCampusLabel(value,region)}`}
function caseUniversityMatches(row,target,targetRegion=""){
  const targetBase=caseUniversityBase(target);
  if(!targetBase)return true;
  const rowBase=caseUniversityBase(row?.universityNormalized||row?.university);
  if(rowBase!==targetBase)return false;
  const targetCampus=caseCampusLabel(target,targetRegion);
  if(!targetCampus)return true;
  return caseCampusForRow(row)===targetCampus;
}
function normalizeCaseDepartmentLink(value){return String(value||"").normalize("NFKC").toLowerCase().replace(/\([^)]*\)|\[[^\]]*\]/g,"").replace(/(?:학과|학부|전공|계열|과정|트랙|6년제)/g,"").replace(/[\s·ㆍ_\-–—/]+/g,"").trim()}
function caseDepartmentMatches(value,target){const left=normalizeCaseDepartmentLink(value),right=normalizeCaseDepartmentLink(target);if(!right)return true;if(!left)return false;return left===right||left.includes(right)||right.includes(left)}
function cleanLinkedAdmissionType(value){const text=String(value||"").trim();return /수시\s*NAVI|수시나비|Beta/i.test(text)?"":text}
function prepareAdmissionCaseRows(rows=[]){
  const locations=new Map();
  rows.forEach(row=>{const source=row?.university||row?.universityNormalized;const base=caseUniversityBase(source);const campus=caseCampusForRow(row);if(!base)return;if(!locations.has(base))locations.set(base,new Set());if(campus)locations.get(base).add(campus)});
  return rows.map(row=>{
    const raw=String(row?.university||"").trim();
    const normalized=String(row?.universityNormalized||"").trim();
    const source=raw||normalized;
    const base=caseUniversityBase(source);
    const campus=caseCampusForRow(row);
    const baseDisplay=source.replace(/\([^)]*\)|\[[^\]]*\]|\{[^}]*\}/g,"").trim();
    const display=campus?`${baseDisplay}(${campus})`:source;
    return{...row,_sourceUniversity:raw,_sourceUniversityNormalized:normalized,_universityBase:base,_universityCampus:campus,university:display,universityNormalized:display};
  })
}
function favoriteId(item){
  const caseScope=item?.favoriteKind==="개별사례"||item?.caseId?`case:${String(item?.caseId||"")}`:"group";
  return [item?.source||"case",normalizeUniversityLink(item?.university,item?.region),String(item?.department||"전체"),String(item?.admissionType||""),caseScope].join("|")
}
function isFavorite(items,item){const id=favoriteId(item);return (items||[]).some(value=>favoriteId(value)===id)}
function applicationBand(studentGrade,cutGrade){
  const result = supportBandValue(studentGrade, cutGrade);
  if (!result) return {label:"판단 보류",detail:"50%컷 자료 부족",color:"#656b75",background:"#f1f3f5",border:"#d9dde2"};
  const meta = {
    상향: {detail:"50%컷보다 0.5등급 초과 뒤",color:"#9c3f45",background:"#fff0f1",border:"#efc8cb"},
    소신: {detail:"50%컷보다 0.2등급 초과~0.5등급 뒤",color:"#9a5f22",background:"#fff4e7",border:"#edcfaa"},
    적정: {detail:"50%컷 ±0.2등급",color:"#6f5a17",background:"#fff8d9",border:"#eadb91"},
    안정: {detail:"50%컷보다 0.2등급 초과~0.5등급 앞",color:"#2f6d4b",background:"#edf8f1",border:"#c7e3d1"},
    하향: {detail:"50%컷보다 0.5등급 초과 앞",color:"#365a8a",background:"#edf3ff",border:"#cad8ef"},
  };
  return {...result, ...meta[result.label]};
}
function acceptanceRateMeta(rate){
  const value=Number(rate)||0;
  if(value>=50)return{color:"#2f7347",background:"#edf8f0",border:"#c7e4cf"};
  if(value>=30)return{color:"#8a641d",background:"#fff7e5",border:"#ecd7a6"};
  return{color:"#9a3f3f",background:"#fff0f0",border:"#efcaca"};
}
function registrationDisplay(row){if(row?.finalResult==="불합격")return{label:"-",color:"#8a857a",background:"transparent"};if(row?.registered==="등록")return{label:"등록",color:"#2f7347",background:"#edf8f0"};if(row?.registered==="미등록")return{label:"미등록",color:"#8a641d",background:"#fff6df"};return{label:"미입력",color:"#777167",background:"#f3f1ed"}}
function buildUniversityDetails(rows){const map=new Map();for(const row of rows){const department=row.department||"모집단위 미입력";const type=row.detailType&&row.detailType!=="미지정"?row.detailType:(row.admissionType||"전형 미입력");const key=`${department}|||${type}`;if(!map.has(key))map.set(key,{department,type,items:[]});map.get(key).items.push(row)}return Array.from(map.values()).map(group=>{const accepted=group.items.filter(x=>x.finalResult==="합격");return{department:group.department,type:group.type,total:group.items.length,accepted:accepted.length,first:group.items.filter(x=>x.finalResultDetail==="최초합격").length,waitlist:group.items.filter(x=>x.finalResultDetail==="충원합격").length,rejected:group.items.filter(x=>x.finalResult==="불합격").length,rate:group.items.length?accepted.length/group.items.length*100:null,median:median(accepted.map(x=>x.overallGrade)),sample:group.items[0]||null}}).sort((a,b)=>b.total-a.total||a.department.localeCompare(b.department,"ko"))}
function normalizeSearchText(value){return String(value||"").normalize("NFKC").toLowerCase().replace(/대학교/g,"대").replace(/[()\[\]{}·ㆍ.,_\-\/]/g," ").replace(/\s+/g,"").trim()}
function textMatch(row,query){
  const tokens=String(query||"").normalize("NFKC").trim().split(/\s+/).map(normalizeSearchText).filter(Boolean);
  if(!tokens.length)return true;
  const haystack=normalizeSearchText([row.university,row.universityNormalized,row.department,row.detailType,row.admissionType,row.region,row.field].filter(Boolean).join(" "));
  return tokens.every(token=>haystack.includes(token));
}
function detailTypeGroup(row){
  const type=String(row?.admissionType||"").normalize("NFKC").replace(/\s+/g,"");
  const raw=String(row?.detailType||"").normalize("NFKC").replace(/[\[\](){}]/g," ").replace(/\s+/g," ").trim();
  const text=`${type} ${raw}`;
  const opportunity=/기회|고른|사회|농어촌|저소득|보훈|특별|배려|기초생활|차상위/.test(text);
  const recommendation=/지역|균형|학교장|교장|고교추천|학교추천|추천전형|추천자/.test(text);
  if(/학생부종합|학종|서류위주/.test(text)){
    if(opportunity)return"종합·기회균형";
    if(/면접|단계|1단계|2단계/.test(text))return"종합·면접형";
    if(/서류/.test(text))return"종합·서류형";
    return"종합·일반";
  }
  if(/학생부교과|교과위주|학생부위주|교과100|교과전형/.test(text)){
    if(opportunity)return"교과·기회균형";
    if(recommendation)return"교과·지역균형/추천";
    if(/우수|성적|교과100/.test(text))return"교과·성적우수";
    return"교과·일반";
  }
  if(/논술/.test(text))return /교과/.test(text)?"논술·교과반영":"논술·일반";
  if(/실기|실적/.test(text))return /특기/.test(text)?"실기·특기자":"실기·실적";
  if(/면접/.test(text))return"면접 중심";
  if(/서류/.test(text))return"서류 중심";
  return type||raw||"기타";
}
function broadAdmissionGroup(row){
  const detail=detailTypeGroup(row);
  const raw=`${row?.admissionType||""} ${row?.detailType||""}`;
  if(detail.startsWith("교과·")||/학생부교과|교과위주|교과100/.test(raw))return"교과";
  if(detail.startsWith("종합·")||detail==="면접 중심"||detail==="서류 중심"||/학생부종합|학종|서류위주|면접/.test(raw))return"종합";
  if(detail.startsWith("논술·")||/논술/.test(raw))return"논술";
  if(detail.startsWith("실기·")||/실기|실적|특기/.test(raw))return"실기";
  return"기타";
}
function supportPlanFromCase(row={}, universityOverride=""){
  const rawType=String(row?.detailType||row?.type||row?.admissionType||"").trim();
  const broad=broadAdmissionGroup({...row,detailType:rawType});
  return{university:universityOverride||row?.universityNormalized||row?.university||"",region:row?.region||"",department:row?.department||"",field:row?.field||"",admissionType:broad,track:rawType||broad,detailType:rawType,source:"광덕고 별도 사례",sourceCaseId:row?.caseId||""};
}
function detailGroupCategory(label){
  const value=String(label||"");
  if(value.startsWith("교과·"))return"교과";
  if(value.startsWith("종합·")||value==="면접 중심"||value==="서류 중심")return"종합";
  if(value.startsWith("논술·"))return"논술";
  if(value.startsWith("실기·"))return"실기";
  return"기타";
}

function universityCutMap(rows){
  const groups=new Map();
  (rows||[]).forEach(row=>{if(row.finalResult!=="합격")return;const grade=row.overallGrade;if(grade==null)return;const key=row.universityNormalized||row.university;if(!groups.has(key))groups.set(key,[]);groups.get(key).push(Number(grade))});
  return new Map(Array.from(groups.entries()).map(([key,grades])=>[key,median(grades)]));
}
function applyFilters(rows,filters,profile=null){
  const source=Array.isArray(rows)?rows:[];
  const min=num(filters?.minGrade);
  const max=num(filters?.maxGrade);
  const passesCore=row=>{
    if(!textMatch(row,filters?.query))return false;
    if(filters?.regions?.length&&!filters.regions.includes(row.region))return false;
    if(filters?.fields?.length&&!filters.fields.includes(row.field))return false;
    if(filters?.schoolTypes?.length&&!filters.schoolTypes.includes(row.schoolType))return false;
    const group=broadAdmissionGroup(row);
    if(filters?.admissionGroups?.length&&!filters.admissionGroups.includes(group))return false;
    const selectedForGroup=(filters?.detailTypes||[]).filter(label=>detailGroupCategory(label)===group);
    if(selectedForGroup.length&&!selectedForGroup.includes(detailTypeGroup(row)))return false;
    if(min!=null&&(row.overallGrade==null||Number(row.overallGrade)<min))return false;
    if(max!=null&&(row.overallGrade==null||Number(row.overallGrade)>max))return false;
    return true;
  };
  const cutSource=source.filter(passesCore);
  const basic=cutSource.filter(row=>!filters?.results?.length||filters.results.includes(row.finalResultDetail));
  if(!filters?.bands?.length||profile?.converted==null)return basic;
  return basic.filter(row=>row.overallGrade!=null&&filters.bands.includes(applicationBand(profile.converted,row.overallGrade).label));
}

function emptyCaseFilters(){return{query:"",regions:[],fields:[],schoolTypes:[],admissionGroups:[],detailTypes:[],results:[],bands:[],minGrade:"",maxGrade:""}}

function SummaryCards({rows}){
  const summary=useMemo(()=>summarizeAdmissionCases(rows),[rows]);
  const cards=[
    {label:"지원 사례",value:summary.total,color:COLORS.blue,number:"01",detail:"전체 지원 기록"},
    {label:"합격 사례",value:summary.accepted,color:COLORS.green,number:"02",detail:"최종 합격 결과"},
    {label:"최초합격",value:summary.firstAccepted,color:"#3e6ea8",number:"03",detail:"최초 발표 합격"},
    {label:"충원합격",value:summary.waitlistAccepted,color:COLORS.purple,number:"04",detail:"추가·충원 합격"},
    {label:"불합격",value:summary.rejected,color:COLORS.red,number:"05",detail:"최종 불합격"},
    {label:"등록 확인",value:summary.registered,color:COLORS.gold,number:"06",detail:"등록 대학 확인"},
  ];
  return <div className="admission-case-summary" style={styles.summary}>{cards.map(card=><article className="admission-summary-card" key={card.label} style={{...styles.summaryCard,"--summary-accent":card.color}}><div style={styles.summaryCardTop}><span style={{...styles.summaryNumber,color:card.color}}>{card.number}</span><small style={styles.summaryDetail}>{card.detail}</small></div><div style={styles.summaryMain}><b style={{...styles.summaryValue,color:card.color}}>{card.value.toLocaleString()}</b><span style={styles.summaryLabel}>{card.label}</span></div></article>)}</div>;
}
function Section({title,description,aside=null,children,className=""}){return <section className={className} style={styles.section}><div className="admission-section-heading" style={styles.sectionTitle}><div><h3>{title}</h3>{description&&<p>{description}</p>}</div>{aside&&<div className="admission-section-aside">{aside}</div>}</div>{children}</section>}
function Table({children,minWidth=0,style=null,className="",wrapStyle=null,wrapClassName=""}){return <div className={wrapClassName} style={{...styles.tableWrap,...(wrapStyle||{})}}><table className={className} style={{minWidth,...(style||{})}}>{children}</table></div>}
function Empty({title,text,icon=<Database size={28}/>}){return <div style={styles.empty}>{icon}<b>{title}</b>{text&&<span>{text}</span>}</div>}
function SearchBox({value,onChange,placeholder,count}){return <div className="admission-search-shell"><Search size={17} color="#607087"/><input value={value} onChange={e=>onChange(e.target.value)} placeholder={placeholder}/>{count&&<span className="admission-search-count">{count}</span>}</div>}
function RateBand({rate,total,compact=false}){
  const meta=acceptanceRateMeta(rate);
  return <div style={{display:"grid",gap:compact?2:4,justifyItems:"center"}} title={`지원 ${total||0}건 중 합격 사례 비율`}>
    <span className="admission-rate-label" style={{display:"inline-flex",alignItems:"center",justifyContent:"center",padding:compact?"4px 7px":"5px 9px",borderRadius:999,border:`1px solid ${meta.border}`,background:meta.background,color:meta.color,fontWeight:900,fontSize:compact?10:12,whiteSpace:"nowrap"}}>{!compact&&"합격 "}{fmt(rate,1)}%</span>
    {!compact&&<div className="admission-rate-meter" style={{width:92}}><span style={{width:`${Math.max(0,Math.min(100,Number(rate)||0))}%`,background:meta.color}}/></div>}
  </div>;
}

// 학번·이름 검색 입력과 자동 선택(학번 5자리 입력 시)을 예전 연동 상자와 새 UI 학생 카드가 함께 씁니다.
function useStudentSearch({profile,query,onQuery,onSelect,roster}){
  const[draft,setDraft]=useState(()=>String(query||""));
  useEffect(()=>{const external=String(query||"");if(profile?.sid||!draft||external==="")setDraft(external)},[query,profile?.sid]); // eslint-disable-line react-hooks/exhaustive-deps
  const hits=useMemo(()=>{const q=String(draft||"").trim().toLowerCase();return q?Object.entries(roster||{}).filter(([sid,info])=>`${sid} ${info?.name||""}`.toLowerCase().includes(q)).slice(0,8):[]},[draft,roster]);
  useEffect(()=>{const sid=String(draft||"").trim();if(!/^\d{5}$/.test(sid)||profile?.sid===sid||!roster?.[sid])return undefined;const timer=window.setTimeout(()=>{onSelect(sid);onQuery(sid)},90);return()=>window.clearTimeout(timer)},[draft,profile?.sid,roster,onSelect,onQuery]);
  const change=next=>{setDraft(next);if(!next.trim()){onSelect("");onQuery("")}};
  const pick=sid=>{setDraft(sid);onSelect(sid);onQuery(sid)};
  return {draft,setDraft,hits,change,pick};
}

// 새 UI: 학생 연동과 환산 기준을 한 장으로 합쳤습니다. 예전에는 두 상자를 반씩 나눠 놓아
// 좁은 칸에서 환산 상자(최소 700px 넘는 4칸 그리드)가 카드 밖으로 밀려 나갔습니다.
function caseConversionHint(profile, loading) {
  if (loading) return "불러오는 중";
  if (profile.average == null) return "성적 없음";
  if (profile.conversionApplied !== "statistical") return "기존 환산값";
  if (profile.converted == null) return "환산표 미연결";
  return profile.conversionRange ? `예상 범위 ${profile.conversionRange}` : "통계 추정값";
}

function CaseStudentBar({profile,query,onQuery,onSelect,roster,method,onMethodChange,group,onGroupChange,status}){
  const{draft,hits,change,pick}=useStudentSearch({profile,query,onQuery,onSelect,roster});
  const loading=method==="statistical"&&(status==="idle"||status==="loading");
  const unavailable=method==="statistical"&&(status==="missing"||(status==="ready"&&profile?.average!=null&&profile?.converted==null));
  const failed=method==="statistical"&&status==="error";
  const search=<div className="kdn-csb-search"><Search size={16}/><input value={draft} onChange={e=>change(e.target.value)} placeholder="학번 또는 이름 검색" aria-label="학생 검색"/>{hits.length>0&&String(draft).trim()!==String(profile?.sid||"")&&<div className="kdn-csb-hits">{hits.map(([sid,info])=><button key={sid} type="button" data-kdn-bare onClick={()=>pick(sid)}><span>{sid}</span><b>{info?.name||"이름 미등록"}</b><small>선택 ›</small></button>)}</div>}</div>;
  if(!profile)return <section className="kdn-csb is-empty"><div className="kdn-csb-top">{search}<p>학생을 고르면 현재 성적과 과거 사례를 연결하고, 5등급제 학생은 비교 기준(환산 방식·교과 조합)을 여기서 정합니다.</p></div></section>;
  const five=profile.gradeSystem===5;
  return <section className="kdn-csb">
    <div className="kdn-csb-top">
      {search}
      <div className="kdn-csb-who"><span className="av">{String(profile.name||"?").slice(0,1)}</span><div><div><span className="sid">{profile.sid}</span><b>{profile.name}</b></div><div className="tags"><span>{profile.grade}학년</span><span>{profile.entryYear}학년도 입학</span><span>{profile.gradeSystem}등급제</span></div></div></div>
      <div className="kdn-csb-mock"><span className="lbl"><small>모의 최저</small><small>최신 회차</small></span>{[["2합",profile.sums?.sum2],["3합",profile.sums?.sum3],["4합",profile.sums?.sum4]].map(([label,value])=><span key={label}><small>{label}</small><b>{value??"-"}</b></span>)}</div>
      {!five&&<div className="kdn-csb-res is-dark"><small>사례 비교값 · 전교과</small><b>{fmt(profile.converted)}</b></div>}
    </div>
    {five&&<div className="kdn-csb-flow">
      <div className="kdn-csb-cell"><small>5등급 원내신</small><b>{fmt(profile.average)}</b><em>{group}</em></div>
      <span className="arr" aria-hidden="true">→</span>
      <div className="kdn-csb-pick">
        <div className="kdn-csb-seg" role="group" aria-label="대입 사례 환산 방식"><button type="button" data-kdn-bare aria-pressed={method==="legacy"} onClick={()=>onMethodChange("legacy")}>기존 환산<small>2×내신−1</small></button><button type="button" data-kdn-bare aria-pressed={method==="statistical"} onClick={()=>onMethodChange("statistical")}><span>통계 Beta</span><small>일반고 통계 추정</small></button></div>
        <label className="kdn-csb-sel"><small>교과 조합</small><select value={group} onChange={event=>onGroupChange(event.target.value)}>{CASE_CONVERSION_GROUPS.map(value=><option key={value}>{value}</option>)}</select></label>
      </div>
      <span className="arr" aria-hidden="true">→</span>
      <div className="kdn-csb-res"><small>사례 비교 9등급값</small><b>{loading?"…":fmt(profile.converted)}</b><em>{caseConversionHint(profile,loading)}</em></div>
    </div>}
    {five&&<p className={`kdn-csb-note${unavailable||failed?" is-warning":""}`}>{loading?"수시NAVI Beta 통계 변환표를 불러오는 중입니다.":unavailable?"이 조합의 통계 환산값이 없습니다. 다른 교과 조합이나 기존 환산을 선택하세요.":failed?"통계표를 불러오지 못했습니다. 기존 환산을 선택하거나 다시 시도하세요.":method==="statistical"?"통계 Beta는 대학별 공식 환산등급이 아닌 일반고 표본 기반 추정값입니다. 예상 범위와 함께 참고하세요.":"과거 사례는 9등급제 자료라, 5등급 내신은 위 값으로 바꿔 비교합니다. 대학별 공식 환산등급이 아닙니다."}</p>}
  </section>;
}

function StudentConnector({profile,query,onQuery,onSelect,roster}){
  const{draft,hits,change,pick}=useStudentSearch({profile,query,onQuery,onSelect,roster});
  return <div className="admission-case-student" style={styles.studentConnector}>
    <div style={styles.studentSearchPanel}><label style={styles.label}>학생 성적 연동</label><div style={{position:"relative"}}><Search size={16} style={{position:"absolute",left:12,top:12,color:"#748094"}}/><input style={{...styles.input,paddingLeft:36,height:42,fontWeight:800,color:"#24344a"}} value={draft} onChange={e=>change(e.target.value)} placeholder="학번 또는 이름 검색"/>{hits.length>0&&<div className="admission-case-search" style={styles.searchResults}>{hits.map(([sid,info])=><button key={sid} onClick={()=>pick(sid)}><span className="admission-case-search-id">{sid}</span><b className="admission-case-search-name">{info?.name||"이름 미등록"}</b><small className="admission-case-search-action">선택 ›</small></button>)}</div>}</div></div>
    {profile?<div className="admission-student-profile" style={styles.studentProfile}>
      <div style={styles.studentProfileIdentity}><span style={styles.studentProfileEyebrow}>선택 학생</span><div style={styles.studentProfileTitle}><b>{profile.sid}</b><strong>{profile.name}</strong></div><div className="admission-student-profile-badges" style={styles.studentProfileBadges}><span>{profile.entryYear}학년도 입학생</span><span>{profile.grade}학년</span><span>{profile.gradeSystem}등급제</span></div></div>
      <div className="admission-student-score-groups">
        <div className="admission-student-score-group is-school-group"><div className="admission-score-group-head"><strong>학생 비교 기준 내신</strong><span>학기 누적 기준</span></div><div className="admission-student-metrics is-school"><div className="is-current-grade"><small>{profile.gradeSystem}등급제 · {profile.gradeSystem===5?profile.conversionGroup:"전교과"}</small><b>{fmt(profile.average)}</b></div><div className="is-converted-grade"><small>{profile.conversionLabel}</small><b>{fmt(profile.converted)}</b></div></div></div>
        <div className="admission-student-score-group is-mock-group"><div className="admission-score-group-head"><strong>모의고사 최저</strong><span>최신 회차 기준</span></div><div className="admission-student-metrics is-mock"><div><small>2합</small><b>{profile.sums?.sum2??"-"}</b></div><div><small>3합</small><b>{profile.sums?.sum3??"-"}</b></div><div className="is-four-sum"><small>4합</small><b>{profile.sums?.sum4??"-"}</b></div></div></div>
      </div>
    </div>:<div style={styles.studentPlaceholder}>학생을 선택하면 현재 성적과 과거 사례를 연결합니다.</div>}
  </div>;
}

function CaseConversionPanel({profile,method,onMethodChange,group,onGroupChange,status}){
  if(!profile)return <div className="admission-case-conversion is-empty"><div><small>대입 사례 비교 환산 기준</small><b>학생을 선택하면 환산 방식과 교과 조합을 설정할 수 있습니다.</b></div></div>;
  if(profile.gradeSystem!==5)return <div className="admission-case-conversion is-original">
    <div className="admission-case-conversion-head"><div><small>대입 사례 비교 환산 기준</small><b>9등급제 원등급을 그대로 사용합니다.</b></div><span>현재 {fmt(profile.converted)}</span></div>
  </div>;
  const loading=method==="statistical"&&(status==="idle"||status==="loading");
  const unavailable=method==="statistical"&&(status==="missing"||(status==="ready"&&profile?.average!=null&&profile?.converted==null));
  const failed=method==="statistical"&&status==="error";
  return <section className="admission-case-conversion">
    <div className="admission-case-conversion-head"><div><small>2024–2026 광덕고 지원현황 비교 기준</small><b>5등급 내신을 어떤 9등급 값으로 비교할지 선택합니다.</b></div><span>현재 비교값 <strong>{fmt(profile.converted)}</strong></span></div>
    <div className="admission-case-conversion-body">
      <div className="admission-case-conversion-source"><small>5등급 원내신</small><b>{fmt(profile.average)}</b><span>{group}</span></div>
      <div className="admission-case-conversion-method" role="group" aria-label="대입 사례 환산 방식">
        <button type="button" aria-pressed={method==="legacy"} onClick={()=>onMethodChange("legacy")}><b>기존 환산</b><small>2×내신−1</small></button>
        <button type="button" aria-pressed={method==="statistical"} onClick={()=>onMethodChange("statistical")}><b>통계 Beta</b><small>일반고 통계 추정</small></button>
      </div>
      <label className="admission-case-conversion-group"><span>교과 조합</span><select value={group} onChange={event=>onGroupChange(event.target.value)}>{CASE_CONVERSION_GROUPS.map(value=><option key={value}>{value}</option>)}</select></label>
      <div className="admission-case-conversion-result"><small>{profile.conversionLabel}</small><b>{loading?"불러오는 중":fmt(profile.converted)}</b><span>{caseConversionHint(profile,loading)}</span></div>
    </div>
    {method==="statistical"&&<p className={`admission-case-conversion-note ${unavailable||failed?"is-warning":""}`}>{loading?"수시NAVI Beta 통계 변환표를 불러오는 중입니다.":unavailable?"이 조합의 통계 환산값이 없습니다. 다른 교과 조합이나 기존 환산을 선택하세요.":failed?"통계표를 불러오지 못했습니다. 기존 환산을 선택하거나 다시 시도하세요.":"통계 Beta는 대학별 공식 환산등급이 아닌 일반고 표본 기반 추정값입니다. 예상 범위와 함께 참고하세요."}</p>}
  </section>;
}

function toggleSelection(values,option){
  return values.includes(option)?values.filter(item=>item!==option):[...values,option];
}

function FilterChipGroup({label,options,value,onChange,compact=false,kind="default",priorityOptions=[]}){
  const className=`admission-filter-group ${kind==="region"?"is-region":""} ${kind==="field"?"is-field":""} ${kind==="admissionType"?"is-admission-type":""}`.trim();
  const priority=priorityOptions.filter(option=>options.includes(option));
  const secondary=options.filter(option=>!priority.includes(option));
  const optionButton=option=><button type="button" key={option} className={`admission-filter-chip ${value.includes(option)?"is-active":""}`} aria-pressed={value.includes(option)} onClick={()=>onChange(toggleSelection(value,option))}>{option}</button>;
  return <div className={className} style={compact?{padding:11}:{}}>
    <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:8}}>
      <b className="admission-filter-group-title">{label}</b>
      <span className="admission-filter-group-count">{value.length?`${value.length}개 선택`:"전체"}</span>
    </div>
    {kind==="admissionType"?<>
      <div className="admission-filter-options admission-filter-priority">{priority.map(optionButton)}</div>
      <div className="admission-filter-options admission-filter-secondary-options"><button type="button" className={`admission-filter-chip ${value.length===0?"is-active":""}`} aria-pressed={value.length===0} onClick={()=>onChange([])}>전체</button>{secondary.map(optionButton)}</div>
    </>:<div className="admission-filter-options"><button type="button" className={`admission-filter-chip ${value.length===0?"is-active":""}`} aria-pressed={value.length===0} onClick={()=>onChange([])}>전체</button>{options.map(optionButton)}</div>}
  </div>;
}

function AdmissionMethodFilter({cases,groups=[],detailTypes=[],onGroupsChange,onDetailsChange}){
  const[query,setQuery]=useState("");
  const categories=["교과","종합","논술","실기"];
  const data=useMemo(()=>{
    const map=new Map(categories.map(category=>[category,{category,total:0,details:new Map()}]));
    (cases||[]).forEach(row=>{
      const category=broadAdmissionGroup(row);if(!map.has(category))return;
      const detail=detailTypeGroup(row);const item=map.get(category);item.total+=1;
      if(!item.details.has(detail))item.details.set(detail,{label:detail,count:0,examples:new Set()});
      const detailItem=item.details.get(detail);detailItem.count+=1;if(row.detailType&&detailItem.examples.size<3)detailItem.examples.add(row.detailType);
    });
    return categories.map(category=>{const item=map.get(category);return{...item,details:Array.from(item.details.values()).map(detail=>({...detail,examples:Array.from(detail.examples)})).sort((a,b)=>b.count-a.count||a.label.localeCompare(b.label,"ko"))}});
  },[cases]);
  const q=normalizeSearchText(query);
  const toggleGroup=category=>{
    const active=groups.includes(category);
    onGroupsChange(active?groups.filter(item=>item!==category):[...groups,category]);
    if(active)onDetailsChange(detailTypes.filter(item=>detailGroupCategory(item)!==category));
  };
  const toggleDetail=(category,label)=>{
    if(!groups.includes(category))onGroupsChange([...groups,category]);
    onDetailsChange(toggleSelection(detailTypes,label));
  };
  return <div className="admission-method-filter">
    <div className="admission-method-filter-head"><div><b>전형 선택</b><span>교과·종합·논술·실기 중 큰 유형을 고르고, 필요한 경우 안쪽 세부전형을 추가로 선택합니다. 면접·서류형은 종합에 포함됩니다.</span></div><div className="admission-method-search"><Search size={13} color="#728095"/><input value={query} onChange={event=>setQuery(event.target.value)} placeholder="세부전형 검색"/>{query&&<button type="button" onClick={()=>setQuery("")} style={{border:0,background:"transparent",cursor:"pointer",color:"#718096"}}>×</button>}</div></div>
    <div className="admission-method-category-grid">{data.map(item=>{
      const visible=item.details.filter(detail=>!q||normalizeSearchText(`${detail.label} ${detail.examples.join(" ")}`).includes(q));
      const active=groups.includes(item.category);
      return <div key={item.category} className={`admission-method-card ${active?"is-active":""} ${item.total?"":"is-empty"}`}>
        <button type="button" className={`admission-method-head ${active?"is-active":""}`} aria-pressed={active} disabled={!item.total} onClick={()=>toggleGroup(item.category)}><span>{item.category}</span><small>{item.total.toLocaleString()}건</small></button>
        <div className="admission-method-details">{visible.slice(0,8).map(detail=><button type="button" key={detail.label} title={detail.examples.join(" · ")} className={`admission-method-detail ${detailTypes.includes(detail.label)?"is-active":""}`} aria-pressed={detailTypes.includes(detail.label)} onClick={()=>toggleDetail(item.category,detail.label)}><span>{detail.label.replace(`${item.category}·`,"")}</span><small>{detail.count.toLocaleString()}</small></button>)}{!visible.length&&<span style={{padding:"8px 4px",fontSize:10,color:"#8a94a2",textAlign:"center"}}>검색 결과 없음</span>}</div>
      </div>})}</div>
    {(groups.length||detailTypes.length)?<div className="admission-detail-selected">{groups.map(item=><button type="button" key={`group-${item}`} onClick={()=>toggleGroup(item)}>{item} ×</button>)}{detailTypes.map(item=><button type="button" key={item} onClick={()=>onDetailsChange(detailTypes.filter(value=>value!==item))}>{item} ×</button>)}<button type="button" className="admission-clear-button" onClick={()=>{onGroupsChange([]);onDetailsChange([])}}>전형 필터 전체 해제</button></div>:null}
  </div>;
}

// 새 UI 머리: 핵심 숫자(지원·합격·합격률·등록·대학 수)와 결과 구성 막대(최초·충원·불합격)를 한눈에.
function CaseHero({cases,filtered}){
  const all=useMemo(()=>summarizeAdmissionCases(cases),[cases]);
  const now=useMemo(()=>summarizeAdmissionCases(filtered),[filtered]);
  const pct=value=>now.total?Math.round(value/now.total*1000)/10:0;
  const other=Math.max(0,now.total-now.firstAccepted-now.waitlistAccepted-now.rejected);
  const segments=[["최초합격",now.firstAccepted,"#16a34a"],["충원합격",now.waitlistAccepted,"#60a5fa"],["불합격",now.rejected,"#94a3b8"],["결과 미입력",other,"#475569"]].filter(([, value])=>value>0);
  const filteredNote=now.total!==all.total;
  return <section className="kdn-case-hero">
    <div className="kdn-case-hero-copy"><span>광덕고 상담 지원 자료 · 2024–2026</span><h2>광덕고 대입 결과</h2><p>졸업생의 실제 지원 사례를 등급·지역·전형별로 분석합니다. 숫자는 학생 수가 아니라 <b>지원 사례 수</b>입니다.</p></div>
    <div className="kdn-case-kpis">
      <div><span>지원 사례{filteredNote?" (조건)":""}</span><b>{now.total.toLocaleString()}</b>{filteredNote&&<small>전체 {all.total.toLocaleString()}</small>}</div>
      <div><span>합격</span><b>{now.accepted.toLocaleString()}</b><small>최초 {now.firstAccepted.toLocaleString()} · 충원 {now.waitlistAccepted.toLocaleString()}</small></div>
      <div className="is-accent"><span>합격률</span><b>{pct(now.accepted)}<em>%</em></b></div>
      <div><span>등록 확인</span><b>{now.registered.toLocaleString()}</b></div>
      <div><span>대학 수</span><b>{now.universities.toLocaleString()}</b><small>{now.regions}개 지역</small></div>
    </div>
    <div className="kdn-case-stack" aria-label="결과 구성">
      <div className="bar">{segments.map(([label,value,color])=><i key={label} style={{flex:value,background:color}} title={`${label} ${value.toLocaleString()}건`}/>)}</div>
      <div className="legend">{segments.map(([label,value,color])=><span key={label}><i style={{background:color}}/>{label} <b>{value.toLocaleString()}</b> <small>{pct(value)}%</small></span>)}</div>
    </div>
  </section>;
}

function FilterPanel({cases,filters,setFilters,filteredCount,profile=null}){
  const[advanced,setAdvanced]=useState(false);
  const regions=useMemo(()=>unique(cases.map(x=>x.region)).sort((a,b)=>a.localeCompare(b,"ko")),[cases]);
  const fields=useMemo(()=>unique(cases.map(x=>x.field)).sort((a,b)=>a.localeCompare(b,"ko")),[cases]);
  const schoolTypes=useMemo(()=>unique(cases.map(x=>x.schoolType)).sort((a,b)=>a.localeCompare(b,"ko")),[cases]);
  const reset=()=>setFilters(emptyCaseFilters());
  const selectedCount=(filters.regions?.length||0)+(filters.fields?.length||0)+(filters.schoolTypes?.length||0)+(filters.admissionGroups?.length||0)+(filters.detailTypes?.length||0)+(filters.results?.length||0)+(filters.bands?.length||0)+(filters.minGrade!==""?1:0)+(filters.maxGrade!==""?1:0);
  const[open,setOpen]=useState(()=>!isNewUi());
  // 펼치면 버튼 위치가 바뀐다. 키보드로 조작한 경우 새 버튼에서 탐색을 이어 간다.
  const toggleRef=useRef(null);
  const keepFocus=useRef(false);
  const toggleFilter=event=>{
    keepFocus.current=event.detail===0;
    setOpen(value=>!value);
  };
  useEffect(()=>{
    if(keepFocus.current) toggleRef.current?.focus();
    keepFocus.current=false;
  },[open]);
  const activeChips=[...(filters.fields||[]),...(filters.admissionGroups||[]),...(filters.detailTypes||[]),...(filters.regions||[]),...(filters.schoolTypes||[]),...(filters.results||[]),...(filters.bands||[]),...(filters.minGrade!==""||filters.maxGrade!==""?[`등급 ${filters.minGrade||"1"}~${filters.maxGrade||"9"}`]:[])];
  // 새 UI: 분석 조건 · 최종 결과 · 지원 구간을 한 장의 조건 바로 모읍니다(예전에는 상자 세 개가 탭마다 반복됐습니다).
  if(isNewUi()&&!open)return <div className="kdn-cbar">
    <div className="kdn-cbar-top">
      <div className="kdn-cbar-title"><Filter size={16}/><b>공통 필터</b><span>{filteredCount.toLocaleString()}건</span></div>
      <div className="kdn-cbar-chips">{activeChips.length?activeChips.slice(0,8).map(label=><em key={label}>{label}</em>):<small>전체 사례</small>}{activeChips.length>8&&<small>외 {activeChips.length-8}개</small>}</div>
      {activeChips.length>0&&<button type="button" data-kdn-bare className="kdn-cbar-reset" onClick={reset}><RotateCcw size={13}/>초기화</button>}
      <button type="button" data-kdn-bare className="kdn-cbar-open" ref={toggleRef} aria-expanded={open} onClick={toggleFilter}><ChevronDown size={15}/>계열·전형·지역</button>
    </div>
    <QuickFilterRow filters={filters} setFilters={setFilters} profile={profile}/>
  </div>;
  return <div style={{...styles.filters,padding:16}}>
    {isNewUi()&&<button type="button" data-kdn-bare className="kdn-case-close" ref={toggleRef} aria-expanded={open} onClick={toggleFilter}><ChevronUp size={15}/>조건 접기</button>}
    {isNewUi()&&<div style={{marginBottom:14}}><QuickFilterRow filters={filters} setFilters={setFilters} profile={profile}/></div>}
    <div style={{...styles.filterHeader,marginBottom:14}}><div style={{display:"grid",gap:4}}><div style={{display:"flex",alignItems:"center",gap:8,flexWrap:"wrap"}}><b style={{fontSize:18,fontWeight:950,color:"#24364d",letterSpacing:"-.025em"}}>공통 필터</b><span style={{padding:"4px 9px",borderRadius:999,background:"#e7f0fb",color:"#274f7d",fontSize:11,fontWeight:900}}>{filteredCount.toLocaleString()}건 조회</span></div><span style={{fontSize:12,color:"#677386",fontWeight:650}}>같은 항목 안에서는 OR, 서로 다른 항목끼리는 AND로 적용됩니다.</span></div><button type="button" onClick={reset} style={styles.smallButton}><RotateCcw size={14}/>전체 초기화</button></div>
    <FilterChipGroup label="계열" kind="field" options={fields} value={filters.fields} onChange={value=>setFilters(current=>({...current,fields:value}))}/>
    <div style={{marginTop:12}}><AdmissionMethodFilter cases={cases} groups={filters.admissionGroups||[]} detailTypes={filters.detailTypes||[]} onGroupsChange={value=>setFilters(current=>({...current,admissionGroups:value}))} onDetailsChange={value=>setFilters(current=>({...current,detailTypes:value}))}/></div>
    <button type="button" aria-expanded={advanced} style={{...styles.advancedButton,width:"100%",marginTop:12,background:advanced?"#eef3f9":"#fff"}} onClick={()=>setAdvanced(value=>!value)}>{advanced?<ChevronUp size={15}/>:<ChevronDown size={15}/>} 지역·학교유형·등급 범위 {advanced?"접기":"펼치기"}{selectedCount>0&&<span style={{marginLeft:4,padding:"2px 7px",borderRadius:999,background:"#315a86",color:"#fff",fontSize:10.5}}>{selectedCount}</span>}</button>
    {advanced&&<div style={{display:"grid",gap:12,marginTop:12,paddingTop:12,borderTop:"1px solid #e7e9ed"}}><FilterChipGroup label="지역" kind="region" options={regions} value={filters.regions} onChange={value=>setFilters(current=>({...current,regions:value}))} compact/><FilterChipGroup label="학교유형" options={schoolTypes} value={filters.schoolTypes} onChange={value=>setFilters(current=>({...current,schoolTypes:value}))} compact/><div style={{display:"grid",gap:9,padding:13,border:"1px solid #e1e6ec",borderRadius:13,background:"#fafcfe"}}><b style={{fontSize:12.5,color:"#354052"}}>전교과 등급 범위</b><div style={{display:"grid",gridTemplateColumns:"minmax(0,1fr) auto minmax(0,1fr)",gap:9,alignItems:"center"}}><input style={styles.input} type="number" min="1" max="9" step="0.1" value={filters.minGrade} onChange={event=>setFilters(current=>({...current,minGrade:event.target.value}))} placeholder="최소 등급"/><span style={{color:"#8a929d",fontWeight:800}}>~</span><input style={styles.input} type="number" min="1" max="9" step="0.1" value={filters.maxGrade} onChange={event=>setFilters(current=>({...current,maxGrade:event.target.value}))} placeholder="최대 등급"/></div></div></div>}
  </div>;
}

const QUICK_BAND_OPTIONS=[{label:"상향",range:"+0.5 초과",sample:3},{label:"소신",range:"+0.2~+0.5",sample:2.4},{label:"적정",range:"-0.2~+0.2",sample:2},{label:"안정",range:"-0.5~-0.2",sample:1.7},{label:"하향",range:"-0.5 미만",sample:1.3}];
function QuickFilterRow({filters,setFilters,profile}){
  const noStudent=profile?.converted==null;
  return <div className="kdn-cbar-quick">
    <div className="grp"><small>최종 결과</small><div className="seg">{[["","전체"],["최초합격","최초"],["충원합격","충원"],["불합격","불합격"]].map(([value,label])=>{const active=value?(filters.results||[]).includes(value):!(filters.results||[]).length;return <button key={label} type="button" data-kdn-bare aria-pressed={active} onClick={()=>setFilters(current=>({...current,results:value?toggleSelection(current.results||[],value):[]}))}>{label}</button>})}</div></div>
    <div className="grp"><small title="학생 9등급 환산 − 사례 전교과 내신">지원 구간{noStudent?" · 학생 선택 후":""}</small><div className="bands">{QUICK_BAND_OPTIONS.map(option=>{const meta=applicationBand(option.sample,2),active=(filters.bands||[]).includes(option.label);return <button key={option.label} type="button" data-kdn-bare disabled={noStudent} aria-pressed={active} title={`${option.range} · ${meta.detail}`} className="band" style={{"--bc":meta.color,"--bb":meta.background}} onClick={()=>setFilters(current=>({...current,bands:toggleSelection(current.bands||[],option.label)}))}>{option.label}</button>})}{(filters.bands||[]).length>0&&<button type="button" data-kdn-bare className="clear" onClick={()=>setFilters(current=>({...current,bands:[]}))}>✕</button>}</div></div>
  </div>;
}
function ResultQuickFilters({filters,setFilters,profile}){
  const bandOptions=[
    {label:"상향",range:"+0.5 초과",sample:3},
    {label:"소신",range:"+0.2~+0.5",sample:2.4},
    {label:"적정",range:"-0.2~+0.2",sample:2},
    {label:"안정",range:"-0.5~-0.2",sample:1.7},
    {label:"하향",range:"-0.5 미만",sample:1.3},
  ];
  return <div className="admission-quick-filter">
    <div className="admission-quick-filter-group"><div className="admission-quick-filter-label"><b>최종 결과</b><span>합격 형태를 선택하세요</span></div><div className="admission-quick-filter-options"><button type="button" className={`admission-filter-chip ${!(filters.results||[]).length?"is-active":""}`} aria-pressed={!(filters.results||[]).length} onClick={()=>setFilters(current=>({...current,results:[]}))}>전체</button>{["최초합격","충원합격","불합격"].map(value=><button type="button" key={value} className={`admission-filter-chip ${(filters.results||[]).includes(value)?"is-active":""}`} aria-pressed={(filters.results||[]).includes(value)} onClick={()=>setFilters(current=>({...current,results:toggleSelection(current.results||[],value)}))}>{value}</button>)}</div></div>
    <div className="admission-quick-filter-group"><div className="admission-quick-filter-label"><b>지원 구간</b><span>{profile?.converted!=null?"학생 9등급 환산 − 사례 내신의 차이":"학생 선택 후 사용"}</span></div><div className="admission-quick-filter-options"><button type="button" className={`admission-filter-chip ${!(filters.bands||[]).length?"is-active":""}`} aria-pressed={!(filters.bands||[]).length} onClick={()=>setFilters(current=>({...current,bands:[]}))}>전체</button>{bandOptions.map(option=>{const meta=applicationBand(option.sample,2),active=(filters.bands||[]).includes(option.label);return <button type="button" key={option.label} disabled={profile?.converted==null} className="admission-support-filter" aria-pressed={active} title={meta.detail} style={active?{background:meta.color,color:"#fff",borderColor:meta.color,boxShadow:`0 4px 10px ${meta.color}2b`}:{background:meta.background,color:meta.color,borderColor:meta.border}} onClick={()=>setFilters(current=>({...current,bands:toggleSelection(current.bands||[],option.label)}))}><b>{option.label}</b><small>{option.range}</small></button>})}</div></div>
    <div className="admission-quick-filter-note">사례검색의 지원 구간은 학생의 9등급 환산값과 각 사례의 전교과 내신 차이로 계산합니다. 대학별 분석 카드에서는 합격자 전교과 50%컷을 별도로 사용합니다.</div>
  </div>;
}

// 8번 요청: 대학 상세의 "학생 유사 사례"는 사용자가 고른 범위(0.3/0.5/1.0)를 그대로 좁게 먼저
// 적용하고, 그 범위 안에 사례가 너무 적을 때만(minSample 미만) 다음으로 넓은 범위로 자동
// 확대합니다. widened가 true면 화면에서 "범위를 넓혔습니다"라고 표시해 사용자가 알 수 있게 합니다.
const CASE_RANGE_PRESETS=[0.3,0.5,1.0];
function narrowSimilarCases(rows,convertedGrade,baseRange,minSample=3){
  if(convertedGrade==null)return{rows:[],rangeUsed:baseRange,widened:false,total:0};
  const candidates=CASE_RANGE_PRESETS.filter(value=>value>=baseRange);
  const orderedRanges=candidates.length?candidates:[baseRange];
  for(let index=0;index<orderedRanges.length;index+=1){
    const currentRange=orderedRanges[index];
    const matched=rows.filter(row=>row.overallGrade!=null&&Math.abs(row.overallGrade-convertedGrade)<=currentRange);
    if(matched.length>=minSample||index===orderedRanges.length-1){
      return{rows:matched,rangeUsed:currentRange,widened:currentRange>baseRange,total:matched.length};
    }
  }
  return{rows:[],rangeUsed:baseRange,widened:false,total:0};
}
function caseYearLabel(row){
  if(row?.dataFlags?.yearMissing||row?.admissionYear==null)return row?.periodLabel||"연도 미제공";
  return`${row.admissionYear}`;
}
function StudentMatch({rows,profile,favorites=[],onToggleFavorite,onOpenAdmission,onOpenSusiNavi,onAddSupportPlan,onOpenSupportPlan,admissionRows=[],selectedUniversity="",onSelectUniversity,onBackUniversity,onOpenDepartmentCases,quickFilters=null,supportBands=[]}){
  const[range,setRange]=useState(0.5);
  // 새 UI: 한 화면에 모든 정보를 늘어놓지 않도록 페이지(비교 기준·요약 / 대학별 지원 사례)로 나누고,
  // 대학별 지원 사례는 표를 기본으로, 카드 보기를 선택할 수 있게 합니다.
  const[matchPage,setMatchPage]=useState("list");
  const[caseView,setCaseViewState]=useState(()=>{try{return localStorage.getItem("kd_case_university_view")==="card"?"card":"table"}catch{return"table"}});
  const setCaseView=value=>{setCaseViewState(value);try{localStorage.setItem("kd_case_university_view",value)}catch{/* ignore */}};
  const[detailPage,setDetailPage]=useState("units");
  const similar=useMemo(()=>{
    if(profile?.converted==null)return[];
    return rows.filter(row=>{
      const grade=row.overallGrade;
      return grade!=null&&Math.abs(grade-profile.converted)<=range;
    });
  },[rows,profile?.converted,range]);
  const visibleSimilar=useMemo(()=>{
    if(!(supportBands||[]).length||profile?.converted==null)return similar;
    return similar.filter(row=>{
      const caseGrade=row.overallGrade;
      return caseGrade!=null&&supportBands.includes(applicationBand(profile.converted,caseGrade).label);
    });
  },[similar,supportBands,profile?.converted]);
  const stats=useMemo(()=>{
    const labels=unique(similar.map(row=>row.universityNormalized||row.university));
    return labels.map(label=>{
      const similarRows=similar.filter(row=>(row.universityNormalized||row.university)===label);
      const allRows=rows.filter(row=>(row.universityNormalized||row.university)===label);
      const acceptedAll=allRows.filter(row=>row.finalResult==="합격");
      const cut50=median(acceptedAll.map(row=>row.overallGrade));
      const fit=applicationBand(profile?.converted,cut50);
      return{label,total:similarRows.length,accepted:similarRows.filter(row=>row.finalResult==="합격").length,rejected:similarRows.filter(row=>row.finalResult==="불합격").length,median:cut50,allTotal:allRows.length,allAccepted:acceptedAll.length,fitLabel:fit.label};
    }).filter(stat=>!(supportBands||[]).length||supportBands.includes(stat.fitLabel))
      .sort((a,b)=>b.total-a.total||a.label.localeCompare(b.label,"ko")).slice(0,30);
  },[similar,rows,supportBands,profile?.converted]);
  const hasHolistic=useMemo(()=>visibleSimilar.some(row=>String(row.admissionType||row.detailType||"").includes("종합")),[visibleSimilar]);
  useEffect(()=>{if(selectedUniversity)onSelectUniversity?.("")},[range,profile?.sid,(supportBands||[]).join("|")]); // eslint-disable-line react-hooks/exhaustive-deps
  if(!profile)return <Empty title="학생을 먼저 선택하세요." text="학번을 연동하면 현재 성적과 가까운 과거 지원 사례를 보여줍니다." icon={<GraduationCap size={28}/>}/>;
  if(profile.converted==null)return <Empty title="비교할 등급이 없습니다." text={profile.average==null?"선택한 교과 조합의 내신을 확인하세요.":"통계 환산값을 확인하거나 기존 환산을 선택하세요."} icon={<AlertTriangle size={28}/>}/>;

  const accepted=visibleSimilar.filter(x=>x.finalResult==="합격").length;
  if(selectedUniversity){
    const selectedAll=rows.filter(row=>(row.universityNormalized||row.university)===selectedUniversity);
    // 8번 요청: 사용자가 고른 범위를 먼저 적용하고, 표본이 너무 적을 때만 자동으로 넓힙니다.
    const autoSimilar=narrowSimilarCases(selectedAll,profile.converted,range);
    const selectedSimilar=autoSimilar.rows;
    const acceptedAll=selectedAll.filter(row=>row.finalResult==="합격");
    const detailRows=buildUniversityDetails(selectedAll);
    const cut50=median(acceptedAll.map(row=>row.overallGrade));
    const rate=selectedAll.length?acceptedAll.length/selectedAll.length*100:0;
    const sample=caseSufficiency(selectedAll.length);
    const difference=gradeDifference(profile.converted,cut50);
    const fit=applicationBand(profile.converted,cut50);
    const holistic=selectedAll.some(row=>String(row.admissionType||row.detailType||"").includes("종합"));
    return <div style={{display:"grid",gap:16}}>
      <button type="button" onClick={()=>onBackUniversity?.()} style={styles.backButton}><ArrowLeft size={15}/>대학 목록으로</button>
      <section className="ac-student-detail" style={styles.universityDetailPage}>
        <div style={styles.detailHero}>
          <div style={{display:"grid",gap:6}}>
            <span style={styles.detailEyebrow}>학생 맞춤 대학 상세</span>
            <div style={{display:"flex",alignItems:"center",gap:8,flexWrap:"wrap"}}><h3 style={{fontSize:22}}>{selectedUniversity}</h3>{onToggleFavorite&&<button type="button" className={`admission-favorite-button ${isFavorite(favorites,{source:"case",university:selectedUniversity})?"is-active":""}`} onClick={()=>onToggleFavorite({source:"case",favoriteKind:"대학",university:selectedUniversity,label:`${selectedUniversity} 광덕고 사례`})} title="관심 대학에 저장"><Star size={15} fill="currentColor"/></button>}{onOpenAdmission&&admissionRows.some(row=>normalizeUniversityLink(row.university,row.region)===normalizeUniversityLink(selectedUniversity))&&<button type="button" className="admission-link-button" onClick={()=>onOpenAdmission(selectedUniversity)}>대학 지원 진단 <ExternalLink size={12}/></button>}{onOpenSusiNavi&&<button type="button" className="admission-link-button is-navi" onClick={()=>onOpenSusiNavi(selectedUniversity,"")}>NAVI 분석 <ExternalLink size={12}/></button>}{onOpenSupportPlan&&<SupportPlanButton onClick={onOpenSupportPlan}/>}</div>
            <div style={{display:"flex",gap:7,flexWrap:"wrap"}}><span className={`admission-sample-badge is-${sample.level}`} title={sample.detail}>{sample.label}</span><span className="admission-band-badge" title={fit.detail} style={{color:fit.color,background:fit.background,borderColor:fit.border}}>{fit.label}</span><RateBand rate={rate} total={selectedAll.length}/></div>
          </div>
          <div className="admission-detail-compare" style={styles.detailStudentCompare}>
            <div><small>학생 환산 등급</small><b>{fmt(profile.converted)}</b></div>
            <div><small>합격자 전교과 50%컷</small><b>{fmt(cut50)}</b></div>
            <div><small>50%컷 대비</small><b className="admission-cut-arrow" title={difference.detail} style={{color:difference.color}}>{difference.label}</b></div>
          </div>
        </div>
        <div className="admission-detail-metrics" style={styles.detailMetricGrid}>
          <div><small>전체 지원</small><b style={{color:COLORS.blue}}>{selectedAll.length}</b></div>
          <div><small>학생 유사 지원</small><b style={{color:COLORS.blue}}>{selectedSimilar.length}</b></div>
          <div><small>최초합격</small><b style={{color:COLORS.blue}}>{selectedAll.filter(x=>x.finalResultDetail==="최초합격").length}</b></div>
          <div><small>충원합격</small><b style={{color:COLORS.purple}}>{selectedAll.filter(x=>x.finalResultDetail==="충원합격").length}</b></div>
          <div><small>불합격</small><b style={{color:COLORS.red}}>{selectedAll.filter(x=>x.finalResult==="불합격").length}</b></div>
        </div>
        {holistic&&<div className="admission-holistic-notice"><AlertTriangle size={15}/><span><b>학생부종합 참고</b> · 서류·활동·과목 선택 등이 함께 평가되므로 50%컷은 성적 위치를 확인하는 참고값으로만 활용하세요.</span></div>}
      </section>
      {isNewUi()&&<StepTabs value={detailPage} onChange={setDetailPage} items={[["units","모집단위·전형별 결과",`${detailRows.length}개 모집단위·전형`],["similar","학생 유사 사례",`${selectedSimilar.length}건`]]}/>}
      {(!isNewUi()||detailPage==="units")&&<Section title="모집단위·전형별 결과" description="해당 대학의 모집단위와 전형을 지원 사례 수와 합격자 전교과 50%컷으로 비교합니다.">
        <Table style={{tableLayout:"fixed"}} wrapClassName="ac-detail-wrap" className="admission-detail-table ac-units"><colgroup><col style={{width:"20%"}}/><col style={{width:"21%"}}/><col style={{width:"7%"}}/><col style={{width:"7%"}}/><col style={{width:"7%"}}/><col style={{width:"7%"}}/><col style={{width:"10%"}}/><col style={{width:"7%"}}/><col style={{width:"14%"}}/></colgroup><thead><tr><th>모집단위</th><th>전형</th><th>지원</th><th>최초합</th><th>충원합</th><th>불합격</th><th>합격률</th><th>전교과<br/>50%컷</th><th>상담 연계</th></tr></thead><tbody>{detailRows.map(row=><tr key={`${row.department}|${row.type}`}><td><button type="button" className="admission-department-link" onClick={()=>onOpenDepartmentCases?.(selectedUniversity,row.department,"")} title="이 모집단위의 전체 사례 조회">{row.department}</button></td><td style={{textAlign:"left",color:"#566171"}}>{row.type}</td><td data-label="지원"><b style={{color:COLORS.blue}}>{row.total}</b></td><td data-label="최초합" style={{color:COLORS.blue,fontWeight:800}}>{row.first}</td><td data-label="충원합" style={{color:COLORS.purple,fontWeight:800}}>{row.waitlist}</td><td data-label="불합격" style={{color:COLORS.red,fontWeight:800}}>{row.rejected}</td><td data-label="합격률"><RateBand rate={row.rate} total={row.total} compact/></td><td data-label="전교과 50%컷">{fmt(row.median)}</td><td><div className="admission-row-actions">{onOpenSusiNavi&&<button type="button" onClick={()=>onOpenSusiNavi(selectedUniversity,row.department)}>NAVI</button>}{onAddSupportPlan&&<SupportPlanButton compact onClick={()=>onAddSupportPlan(supportPlanFromCase(row.sample||{department:row.department,detailType:row.type},selectedUniversity))}>수시지원 추가</SupportPlanButton>}</div></td></tr>)}</tbody></Table>
      </Section>}
      {(!isNewUi()||detailPage==="similar")&&<Section title={`학생 유사 사례 ${selectedSimilar.length}건`} description={`현재 9등급 환산 ${fmt(profile.converted)}에서 ±${autoSimilar.rangeUsed.toFixed(1)} 범위의 사례입니다.`} aside={<div className="admission-current-university"><small>현재 조회 대학</small><b>{selectedUniversity}</b></div>}>
        {/* 8번 요청: 선택한 범위(±{range})에 사례가 부족해 자동으로 넓혔다면 그 사실을 분명히 표시합니다. */}
        {autoSimilar.widened&&<div className="admission-holistic-notice" style={{marginBottom:10}}><AlertTriangle size={15}/><span>선택한 ±{range.toFixed(1)} 범위에는 사례가 너무 적어 <b>±{autoSimilar.rangeUsed.toFixed(1)}까지 자동으로 넓혔습니다.</b> 범위를 넓혀 나온 결과이니 그 점을 감안해서 참고하세요.</span></div>}
        {selectedSimilar.length?<Table style={{tableLayout:"fixed"}} wrapClassName="ac-detail-wrap" className="admission-detail-table ac-similar"><colgroup><col style={{width:"6%"}}/><col style={{width:"12%"}}/><col style={{width:"17%"}}/><col style={{width:"20%"}}/><col style={{width:"9%"}}/><col style={{width:"9%"}}/><col style={{width:"14%"}}/><col style={{width:"13%"}}/></colgroup><thead><tr><th>관심</th><th>연도</th><th>모집단위</th><th>전형</th><th>전교과</th><th>대학 환산</th><th>최종 결과</th><th>등록 여부</th></tr></thead><tbody>{selectedSimilar.slice(0,40).map(row=>{const registration=registrationDisplay(row);const favoriteItem={source:"case",favoriteKind:"학과",university:selectedUniversity,department:row.department,admissionType:row.detailType||row.admissionType,label:`${selectedUniversity} ${row.department}`};return <tr key={row.caseId}><td>{onToggleFavorite&&<button type="button" className={`admission-favorite-button ${isFavorite(favorites,favoriteItem)?"is-active":""}`} onClick={()=>onToggleFavorite(favoriteItem)} title="이 유사 사례를 상담·관심 대학에 저장" aria-label="유사 사례 즐겨찾기"><Star size={13} fill="currentColor"/></button>}</td><td style={{color:"#7b8491",whiteSpace:"nowrap",wordBreak:"keep-all"}}>{caseYearLabel(row)}</td><td style={{textAlign:"left",fontWeight:800}}>{row.department}</td><td style={{textAlign:"left"}}>{row.detailType||row.admissionType}</td><td data-label="전교과">{fmt(row.overallGrade)}</td><td data-label="대학 환산">{fmt(row.universityGrade)}</td><td data-label="최종 결과"><span style={{...styles.badge,...resultStyle(row.finalResultDetail)}}>{row.finalResultDetail}</span></td><td data-label="등록 여부"><span style={{...styles.registrationBadge,color:registration.color,background:registration.background}}>{registration.label}</span></td></tr>})}</tbody></Table>:<Empty title="현재 범위의 유사 사례가 없습니다." text="대학 전체 지원 결과는 위 표에서 확인할 수 있습니다."/>}
      </Section>}
    </div>;
  }

  const showSummary=!isNewUi()||matchPage==="summary";
  const showList=!isNewUi()||matchPage==="list";
  return <div style={{display:"grid",gap:16}}>
    {isNewUi()&&<StepTabs value={matchPage} onChange={setMatchPage} items={[["summary","비교 기준 · 요약",`환산 ${fmt(profile.converted)} · ±${range.toFixed(1)}`],["list","대학별 지원 사례",`${stats.length}개 대학 · 유사 ${visibleSimilar.length}건`]]}/>}
    {isNewUi()&&showList&&<div className="kdn-case-strip"><span>학생 환산 <b>{fmt(profile.converted)}</b></span><span>비교 범위 <b>±{range.toFixed(1)}</b>{[0.3,0.5,1].map(value=><button type="button" key={value} className={range===value?"is-on":""} aria-pressed={range===value} onClick={()=>setRange(value)}>±{value.toFixed(1)}</button>)}</span><span>유사 지원 <b>{visibleSimilar.length}</b> · 합격 <b>{accepted}</b></span></div>}
    {showSummary&&<>
    <div style={styles.notice}><AlertTriangle size={16}/><span>과거 사례는 9등급제 자료입니다. 5등급제 학생은 9등급 환산값으로 비교하며, 상향·소신·적정·안정·하향은 <b>합격자 전교과 50%컷과의 차이</b>를 기준으로 표시합니다.</span></div>
    <div className="admission-range-panel">
      <div><b>성적 비교 범위</b><span>계열·전형 조건은 위의 분석 조건을 그대로 사용합니다.</span></div>
      <div style={{display:"flex",gap:8,flexWrap:"wrap"}}>{[0.3,0.5,1].map(value=><button type="button" key={value} className={`admission-range-button ${range===value?"is-active":""}`} aria-pressed={range===value} onClick={()=>setRange(value)}>±{value.toFixed(1)}</button>)}</div>
    </div>
    <div className="admission-comparison-summary" style={styles.studentComparisonHeader}>
      <div><small>내신 평균 · {profile.gradeSystem}등급제</small><b>{fmt(profile.average)}</b></div>
      <div><small>환산 등급</small><b style={{color:COLORS.blue}}>{fmt(profile.converted)}</b></div>
      <div><small>비교 범위</small><b>±{range.toFixed(1)}등급</b></div>
      <div><small>유사 지원 · 합격</small><b><span style={{color:COLORS.blue}}>{visibleSimilar.length}</span><span style={{color:"#98a1ad",padding:"0 5px"}}>/</span><span style={{color:COLORS.green}}>{accepted}</span></b></div>
    </div>
    <SummaryCards rows={visibleSimilar}/>
    {isNewUi()&&<div className="kdn-step-next"><span style={{flex:1}}/><button type="button" onClick={()=>setMatchPage("list")}>다음: 대학별 지원 사례 ›</button></div>}
    </>}
    {showList&&quickFilters}
    {showList&&<Section className="admission-current-support" aside={isNewUi()?<div className="kdn-view-switch" role="group" aria-label="대학별 지원 사례 보기"><span>보기</span>{[["table","표"],["card","카드"]].map(([key,label])=><button key={key} type="button" data-kdn-bare className={caseView===key?"is-on":""} aria-pressed={caseView===key} onClick={()=>setCaseView(key)}>{label}</button>)}</div>:null} title="현재 성적 기준 대학별 지원 사례" description={<>지원 구간은 합격 사례 비율이 아닙니다.<br/><strong>학생의 9등급 환산 내신과 합격자 전교과 50%컷의 차이</strong>로 산출합니다.</>}>
      {hasHolistic&&<div className="admission-holistic-notice" style={{marginBottom:12}}><AlertTriangle size={15}/><span><b>학생부종합 전형</b>은 서류·활동·과목 선택 등을 종합 평가하므로 50%컷과 지원 구간을 참고용으로만 활용하세요.</span></div>}
      {stats.length&&isNewUi()&&caseView==="table"?<CaseUniversityTable stats={stats} profile={profile} favorites={favorites} onToggleFavorite={onToggleFavorite} onSelect={label=>onSelectUniversity?.(label)}/>:stats.length?<div className="ac-match-cards" style={styles.caseCards}>{stats.map(stat=>{
        const sample=caseSufficiency(stat.total),difference=gradeDifference(profile.converted,stat.median),rate=stat.total?stat.accepted/stat.total*100:0,fit=applicationBand(profile.converted,stat.median);
        return <button type="button" className="admission-university-card" key={stat.label} style={styles.caseCard} onClick={()=>onSelectUniversity?.(stat.label)}>
          <div style={styles.caseCardHead}><div style={{display:"grid",gap:4}}><b style={{fontSize:15.5,color:"#222b36"}}>{stat.label}</b><span style={{fontSize:10.5,color:"#7b8491"}}>클릭하여 상세 보기</span></div><div style={{display:"flex",gap:6,alignItems:"center"}}>{onToggleFavorite&&<span role="button" tabIndex={0} className={`admission-favorite-button ${isFavorite(favorites,{source:"case",university:stat.label})?"is-active":""}`} onClick={event=>{event.stopPropagation();onToggleFavorite({source:"case",favoriteKind:"대학",university:stat.label,label:`${stat.label} 광덕고 사례`})}} onKeyDown={event=>{if(event.key==="Enter"){event.stopPropagation();onToggleFavorite({source:"case",favoriteKind:"대학",university:stat.label,label:`${stat.label} 광덕고 사례`})}}} title="관심 대학에 저장"><Star size={14} fill="currentColor"/></span>}<span className={`admission-sample-badge is-${sample.level}`} title={sample.detail}>{sample.label}</span></div></div>
          <div className="admission-case-comparison"><div><small>학생 환산 등급</small><b style={{color:COLORS.blue}}>{fmt(profile.converted)}</b></div><div><small>합격자 전교과 50%컷</small><b style={{color:COLORS.green}}>{fmt(stat.median)}</b></div><div><small>50%컷 대비</small><b className="admission-cut-arrow" title={difference.detail} style={{fontSize:12.5,color:difference.color}}>{difference.label}</b></div></div>
          <div style={styles.caseCountRow}><span className="admission-case-count-pill support">지원 <b>{stat.total}</b></span><span className="admission-case-count-pill accept">합격 <b>{stat.accepted}</b></span><span className="admission-case-count-pill reject">불합격 <b>{stat.rejected}</b></span></div>
          <div style={styles.caseFooter}><div style={{display:"grid",gap:3}}><span style={{fontSize:10.5,color:"#777f8b"}}>합격 사례 비율 {fmt(rate,1)}%</span><div style={{display:"flex",alignItems:"center",gap:6}}><span style={{fontWeight:800}}>50%컷 기준</span><span className="admission-band-badge" title={fit.detail} style={{color:fit.color,background:fit.background,borderColor:fit.border}}>{fit.label}</span></div></div><ChevronRight size={17} color="#7a8799"/></div>
        </button>;
      })}</div>:<Empty title="선택한 범위의 유사 사례가 없습니다." text="성적 범위를 넓히거나 위의 분석 조건을 완화해보세요."/>}
    </Section>}
  </div>;
}

// 페이지 단계 탭(새 UI 공용 스타일 kdn-substeps)
function StepTabs({value,onChange,items,blocked=[]}){
  return <div className="kdn-search-steps kdn-substeps ac-steps" role="tablist">{items.map(([key,label,note],index)=><button key={key} type="button" role="tab" disabled={blocked.includes(key)} title={note} aria-selected={value===key} className={value===key?"is-active":""} onClick={()=>onChange(key)}><span>{index+1}</span><b>{label}</b><small>{note}</small></button>)}</div>;
}

// 대학별 지원 사례 표(새 UI 기본 보기): 한 줄에 판정·50%컷 차이·사례 수·합격률을 모아 비교하고, 줄을 누르면 대학 상세로.
function CaseUniversityTable({stats=[],profile,favorites=[],onToggleFavorite,onSelect}){
  return <div className="kdn-case-table-wrap"><table className="kdn-case-table ac-match">
    <thead><tr><th>대학</th><th>지원 구간</th><th className="n">합격자 50%컷</th><th>내 성적 대비</th><th className="n">유사 지원</th><th className="n">합격</th><th className="n">불합격</th><th>합격 비율</th><th>표본</th><th/></tr></thead>
    <tbody>{stats.map(stat=>{
      const sample=caseSufficiency(stat.total),difference=gradeDifference(profile.converted,stat.median),rate=stat.total?stat.accepted/stat.total*100:0,fit=applicationBand(profile.converted,stat.median);
      const fav=isFavorite(favorites,{source:"case",university:stat.label});
      return <tr key={stat.label} onClick={()=>onSelect(stat.label)}>
        <td><span className="uni">{onToggleFavorite&&<button type="button" data-kdn-bare className={fav?"fav is-on":"fav"} aria-label={fav?`${stat.label} 관심 해제`:`${stat.label} 관심 저장`} onClick={event=>{event.stopPropagation();onToggleFavorite({source:"case",favoriteKind:"대학",university:stat.label,label:`${stat.label} 광덕고 사례`})}}><Star size={15} fill={fav?"currentColor":"none"}/></button>}<b>{stat.label}</b></span></td>
        <td data-label="지원 구간"><span className="admission-band-badge" title={fit.detail} style={{color:fit.color,background:fit.background,borderColor:fit.border}}>{fit.label}</span></td>
        <td data-label="합격자 50%컷" className="n"><b>{fmt(stat.median)}</b></td>
        <td data-label="내 성적 대비"><b style={{color:difference.color}} title={difference.detail}>{difference.label}</b></td>
        <td data-label="유사 지원" className="n">{stat.total}</td>
        <td data-label="합격" className="n ok">{stat.accepted}</td>
        <td data-label="불합격" className="n no">{stat.rejected}</td>
        <td data-label="합격 비율"><span className="rate"><i><em style={{width:`${Math.min(100,rate)}%`}}/></i><small>{fmt(rate,1)}%</small></span></td>
        <td><span className={`admission-sample-badge is-${sample.level}`} title={sample.detail}>{sample.label}</span></td>
        <td className="go"><ChevronRight size={17}/></td>
      </tr>;
    })}</tbody>
  </table></div>;
}
function Bars({rows}){
  const max=Math.max(1,...rows.map(x=>x.total));
  return <div className="admission-region-bars" style={{display:"grid",gap:12}}>{rows.map(row=><div className="admission-region-bar-row" key={row.label} style={styles.barRowNew}>
    <b style={{fontSize:13}}>{row.label}</b>
    <div style={styles.dualBarWrap}>
      <div style={styles.dualBarTrack}><div style={{...styles.supportBar,width:`${Math.max(2,row.total/max*100)}%`}}/></div>
      <div style={styles.dualBarTrack}><div style={{...styles.acceptBar,width:`${Math.max(row.accepted?2:0,row.accepted/max*100)}%`}}/></div>
    </div>
    <div style={styles.barCounts}>
      <span className="admission-case-count-pill support">지원 <b>{row.total}</b></span>
      <span className="admission-case-count-pill accept">합격 <b>{row.accepted}</b></span>
    </div>
  </div>)}</div>;
}
function VerticalBars({rows}){
  const max=Math.max(1,...rows.map(row=>row.total));
  const supportTotal=rows.reduce((sum,row)=>sum+Number(row.total||0),0);
  const acceptedTotal=rows.reduce((sum,row)=>sum+Number(row.accepted||0),0);
  const overallRate=supportTotal?acceptedTotal/supportTotal*100:0;
  const best=[...rows].filter(row=>row.total>0).sort((a,b)=>(b.accepted/b.total)-(a.accepted/a.total))[0];
  return <div className="admission-type-performance-shell">
    <div className="admission-type-performance-list">{rows.map(row=>{const rate=row.total?row.accepted/row.total*100:0;return <div className="admission-type-performance-row" key={row.label}>
      <div className="admission-type-performance-label">{row.label}</div>
      <div className="admission-type-performance-bars">
        <div className="admission-type-performance-track support" title={`지원 ${row.total}건`}><span style={{width:`${Math.max(row.total?2:0,row.total/max*100)}%`}}/></div>
        <div className="admission-type-performance-track accept" title={`합격 ${row.accepted}건`}><span style={{width:`${Math.max(row.accepted?2:0,row.accepted/max*100)}%`}}/></div>
      </div>
      <div className="admission-type-performance-counts"><span>지원 <b>{row.total}</b></span><span>합격 <b>{row.accepted}</b></span></div>
      <div className="admission-type-performance-rate"><b>{fmt(rate,1)}%</b><small>합격률</small></div>
    </div>})}</div>
    <aside className="admission-type-summary">
      <div><small>전체 지원</small><b>{supportTotal.toLocaleString()}건</b></div>
      <div><small>전체 합격</small><b>{acceptedTotal.toLocaleString()}건</b></div>
      <div><small>전체 합격률</small><b>{fmt(overallRate,1)}%</b></div>
      <div><small>최고 합격률</small><b>{best?best.label:"-"}</b><em>{best?`${fmt(best.accepted/best.total*100,1)}%`:""}</em></div>
    </aside>
  </div>;
}

// 등급대별 결과 차트(새 UI): 등급대마다 지원 사례를 최초·충원·불합격으로 나눈 막대 + 합격률 + 합격자 50%컷.
function GradeBandChart({grades=[]}){
  const max=Math.max(1,...grades.map(row=>row.total||0));
  // 등급대로 묶은 행의 '합격자 50%컷'은 그 등급대 안의 중간값일 뿐이라 의미가 없어 표시하지 않습니다(전형·지역별에서만 표시).
  const showCut=!grades.every(row=>/등급대$/.test(row.label));
  return <div className="kdn-gband">
    <div className="kdn-gband-legend"><span><i style={{background:"#16a34a"}}/>최초합격</span><span><i style={{background:"#60a5fa"}}/>충원합격</span><span><i style={{background:"#cbd5e1"}}/>불합격·기타</span><small>막대 길이 = 지원 사례 수</small></div>
    {grades.map(row=>{const other=Math.max(0,row.total-row.first-row.waitlist);return <div key={row.label} className={`kdn-gband-row${showCut?"":" no-cut"}`}>
      <b className="lb">{row.label}</b>
      <div className="tr"><div className="fill" style={{width:`${row.total/max*100}%`}}><i style={{flex:row.first,background:"#16a34a"}}/><i style={{flex:row.waitlist,background:"#60a5fa"}}/><i style={{flex:other,background:"#cbd5e1"}}/></div><span>{row.total.toLocaleString()}건</span></div>
      <span className="rt"><b>{row.rate==null?"-":`${Math.round(row.rate*10)/10}%`}</b><small>합격률</small></span>
      {showCut&&<span className="ct"><b>{fmt(row.median)}</b><small>합격자 50%컷</small></span>}
    </div>})}
  </div>;
}
function GroupStatTable({rows=[],label="구분"}){
  const showCut=label!=="등급대";
  return <div className="kdn-case-table-wrap"><table className="kdn-case-table kdn-gst ac-stats"><thead><tr><th>{label}</th><th className="n">지원</th><th className="n">최초합</th><th className="n">충원합</th><th className="n">합격</th><th className="n">불합격</th><th className="n">합격률</th>{showCut&&<th className="n">합격자 50%컷</th>}</tr></thead>
    <tbody>{rows.map(row=><tr key={row.label}><td><b>{row.label}</b></td><td data-label="지원" className="n">{row.total.toLocaleString()}</td><td data-label="최초합" className="n ok">{row.first}</td><td data-label="충원합" className="n wl">{row.waitlist}</td><td data-label="합격" className="n"><b>{row.accepted}</b></td><td data-label="불합격" className="n ng">{row.rejected}</td><td data-label="합격률" className="n"><span className={`kdn-rate ${row.rate>=50?"hi":row.rate>=30?"mid":"lo"}`}>{row.rate==null?"-":`${fmt(row.rate,1)}%`}</span></td>{showCut&&<td data-label="합격자 50%컷" className="n">{fmt(row.median)}</td>}</tr>)}</tbody></table></div>;
}
function Overview({rows}){
  const types=useMemo(()=>groupStats(rows,x=>x.admissionType).slice(0,10),[rows]);
  const regions=useMemo(()=>groupStats(rows,x=>x.region).slice(0,12),[rows]);
  const grades=useMemo(()=>groupStats(rows.filter(x=>x.gradeBand),x=>`${x.gradeBand}등급대`).sort((a,b)=>parseFloat(a.label)-parseFloat(b.label)),[rows]);
  const[dim,setDim]=useState("grade");
  if(isNewUi()){
    const data=dim==="type"?types:dim==="region"?regions:grades;
    return <Section className="kdn-ov" title="지원·합격 한눈에 보기" description={dim==="grade"?"막대 = 지원 사례 수(최초·충원·불합격) · 오른쪽 = 합격률":"막대 = 지원 사례 수(최초·충원·불합격) · 오른쪽 = 합격률과 합격자 전교과 50%컷"} aside={<div className="kdn-seg" role="group" aria-label="보기 기준">{[["grade","등급대별"],["type","전형별"],["region","지역별"]].map(([key,label])=><button key={key} type="button" data-kdn-bare aria-pressed={dim===key} onClick={()=>setDim(key)}>{label}</button>)}</div>}>
      <GradeBandChart grades={data}/>
      <details className="kdn-case-table-toggle"><summary>표로 보기</summary><GroupStatTable rows={data} label={dim==="type"?"전형":dim==="region"?"지역":"등급대"}/></details>
    </Section>;
  }
  return <div style={{display:"grid",gap:18}}>
    {!isNewUi()&&<SummaryCards rows={rows}/>}
    <div className="admission-case-two admission-overview-pair" style={styles.twoColumns}><Section title="전형별 지원·합격 사례" description="지원·합격 건수와 합격률을 한 줄에서 비교합니다."><VerticalBars rows={types}/></Section><Section title="지역별 지원·합격 사례" description="사례 수와 합격 사례 수를 함께 비교합니다."><Bars rows={regions}/></Section></div>
    <Section title="등급대별 결과" description="1·2등급대는 별도 색으로 강조하고, 각 등급대의 합격 사례 비율과 합격자 전교과 50%컷을 표시합니다.">
      {isNewUi()&&<GradeBandChart grades={grades}/>}
      {isNewUi()?<details className="kdn-case-table-toggle"><summary>표로 보기 (최초·충원·불합격 건수)</summary><Table style={{tableLayout:"fixed"}} className="admission-detail-table"><colgroup><col style={{width:"15%"}}/><col style={{width:"11%"}}/><col style={{width:"11%"}}/><col style={{width:"11%"}}/><col style={{width:"12%"}}/><col style={{width:"11%"}}/><col style={{width:"16%"}}/><col style={{width:"13%"}}/></colgroup><thead><tr><th>등급대</th><th>지원</th><th>최초합</th><th>충원합</th><th>합격 합계</th><th>불합격</th><th>합격률</th><th>합격자 전교과 50%컷</th></tr></thead><tbody>{grades.map(row=>{const level=parseInt(row.label,10);return <tr key={row.label} className={level===1?"admission-grade-row-1":level===2?"admission-grade-row-2":""}><td><b>{row.label}</b></td><td><b style={{color:COLORS.blue}}>{row.total}</b></td><td style={{color:COLORS.blue,fontWeight:800}}>{row.first}</td><td style={{color:COLORS.purple,fontWeight:800}}>{row.waitlist}</td><td><b style={{color:COLORS.green}}>{row.accepted}</b></td><td style={{color:COLORS.red,fontWeight:800}}>{row.rejected}</td><td><RateBand rate={row.rate} total={row.total} compact/></td><td><b>{fmt(row.median)}</b></td></tr>})}</tbody></Table></details>:<Table style={{tableLayout:"fixed"}} className="admission-detail-table"><colgroup><col style={{width:"15%"}}/><col style={{width:"11%"}}/><col style={{width:"11%"}}/><col style={{width:"11%"}}/><col style={{width:"12%"}}/><col style={{width:"11%"}}/><col style={{width:"16%"}}/><col style={{width:"13%"}}/></colgroup><thead><tr><th>등급대</th><th>지원</th><th>최초합</th><th>충원합</th><th>합격 합계</th><th>불합격</th><th>합격률</th><th>합격자 전교과 50%컷</th></tr></thead><tbody>{grades.map(row=>{const level=parseInt(row.label,10);return <tr key={row.label} className={level===1?"admission-grade-row-1":level===2?"admission-grade-row-2":""}><td><b>{row.label}</b></td><td><b style={{color:COLORS.blue}}>{row.total}</b></td><td style={{color:COLORS.blue,fontWeight:800}}>{row.first}</td><td style={{color:COLORS.purple,fontWeight:800}}>{row.waitlist}</td><td><b style={{color:COLORS.green}}>{row.accepted}</b></td><td style={{color:COLORS.red,fontWeight:800}}>{row.rejected}</td><td><RateBand rate={row.rate} total={row.total} compact/></td><td><b>{fmt(row.median)}</b></td></tr>})}</tbody></Table>}
    </Section>
  </div>;
}
// 대학·전형별 탭: ① 대학 찾기(표) → ② 대학 요약 → ③ 모집단위·전형 사례 순서로 나눠 보여 줍니다.
// 처음에는 아무 대학도 고르지 않은 상태로 시작하며(자동 선택 없음), 언제든 ①로 돌아가 선택을 해제할 수 있습니다.
const UNIVERSITY_PAGE_SIZE=15,UNIT_PAGE_SIZE=20;
function MiniPager({page,max,onChange}){
  if(max<=1)return null;
  return <div className="kdn-uni-pager"><button type="button" disabled={page<=1} onClick={()=>onChange(page-1)}>이전</button><span><b>{page}</b> / {max}</span><button type="button" disabled={page>=max} onClick={()=>onChange(page+1)}>다음</button></div>;
}
function UniversityAnalysis({rows,focusUniversity="",selectedUniversity="",onSelectedUniversityChange,onOpenDepartmentCases,onOpenSusiNavi,onAddSupportPlan,onOpenSupportPlan}){
  const newUi=isNewUi();
  const[query,setQuery]=useState("");
  const[sortKey,setSortKey]=useState("total");
  const[listPage,setListPage]=useState(1);
  const[step,setStep]=useState(selectedUniversity?"summary":"find");
  const[unitQuery,setUnitQuery]=useState("");
  const[unitPage,setUnitPage]=useState(1);
  const allUniversities=useMemo(()=>groupStats(rows,x=>x.universityNormalized||x.university),[rows]);
  const universities=useMemo(()=>{
    const q=normalizeSearchText(query.trim());
    const list=allUniversities.filter(x=>!q||normalizeSearchText(x.label).includes(q));
    if(sortKey==="rate")return[...list].sort((a,b)=>(b.rate??-1)-(a.rate??-1)||b.total-a.total);
    if(sortKey==="cut")return[...list].sort((a,b)=>(a.median??99)-(b.median??99)||b.total-a.total);
    if(sortKey==="name")return[...list].sort((a,b)=>a.label.localeCompare(b.label,"ko"));
    return list;
  },[allUniversities,query,sortKey]);
  const selected=selectedUniversity&&allUniversities.some(item=>item.label===selectedUniversity)?selectedUniversity:"";
  const setSelected=value=>{onSelectedUniversityChange?.(value);setStep(value?"summary":"find");setUnitQuery("");setUnitPage(1)};
  useEffect(()=>{if(!focusUniversity)return;const base=String(focusUniversity).trim();const match=allUniversities.find(item=>caseUniversityBase(item.label)===caseUniversityBase(focusUniversity)&&(!caseCampusLabel(focusUniversity)||caseCampusLabel(item.label)===caseCampusLabel(focusUniversity)))||allUniversities.find(item=>normalizeSearchText(item.label).includes(normalizeSearchText(base)));if(match)setSelected(match.label);else setQuery(base)},[focusUniversity,allUniversities]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(()=>{if(!selected&&step!=="find")setStep("find");else if(selected&&step==="find")setStep("summary")},[selected]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(()=>setListPage(1),[query,sortKey,rows.length]);
  const selectedRows=useMemo(()=>selected?rows.filter(x=>(x.universityNormalized||x.university)===selected):[],[rows,selected]);
  const details=useMemo(()=>buildUniversityDetails(selectedRows),[selectedRows]);
  const typeStats=useMemo(()=>groupStats(selectedRows,x=>x.admissionType),[selectedRows]);
  const gradeStats=useMemo(()=>groupStats(selectedRows.filter(x=>x.gradeBand),x=>`${x.gradeBand}등급대`).sort((a,b)=>parseFloat(a.label)-parseFloat(b.label)),[selectedRows]);
  const acceptedGrades=selectedRows.filter(x=>x.finalResult==="합격").map(x=>x.overallGrade);
  const selectedAccepted=selectedRows.filter(x=>x.finalResult==="합격").length;
  const selectedRate=selectedRows.length?selectedAccepted/selectedRows.length*100:0;
  const holistic=selectedRows.some(row=>String(row.admissionType||row.detailType||"").includes("종합"));
  const unitFiltered=useMemo(()=>{const q=normalizeSearchText(unitQuery.trim());return q?details.filter(row=>normalizeSearchText(`${row.department} ${row.type}`).includes(q)):details},[details,unitQuery]);
  useEffect(()=>setUnitPage(1),[unitQuery,selected]);
  const listMax=Math.max(1,Math.ceil(universities.length/UNIVERSITY_PAGE_SIZE));
  const listVisible=universities.slice((listPage-1)*UNIVERSITY_PAGE_SIZE,listPage*UNIVERSITY_PAGE_SIZE);
  const unitMax=newUi?Math.max(1,Math.ceil(unitFiltered.length/UNIT_PAGE_SIZE)):1;
  const unitRows=newUi?unitFiltered.slice((unitPage-1)*UNIT_PAGE_SIZE,unitPage*UNIT_PAGE_SIZE):unitFiltered;
  const universityHead=<div style={styles.universityHead}>{null}</div>;
  const header=<div className="ac-uni-heading" style={styles.universityHead}><div style={{display:"grid",gap:4}}><b style={{fontSize:20,color:"#202a35"}}>{selected}</b><span style={{fontSize:12,color:"#737b87"}}>광덕고 2024~2026 통합 지원 사례</span></div><div style={{display:"flex",alignItems:"center",gap:8,flexWrap:"wrap"}}><span className={`admission-sample-badge is-${caseSufficiency(selectedRows.length).level}`} title={caseSufficiency(selectedRows.length).detail}>{caseSufficiency(selectedRows.length).label}</span><RateBand rate={selectedRate} total={selectedRows.length}/>{onOpenSusiNavi&&<button type="button" className="admission-link-button is-navi" onClick={()=>onOpenSusiNavi(selected,"")}>NAVI 분석 <ExternalLink size={11}/></button>}{onOpenSupportPlan&&<SupportPlanButton onClick={onOpenSupportPlan}/>}</div></div>;
  const statStrip=<div className="admission-stat-strip"><div><small>지원 사례</small><b style={{color:COLORS.blue}}>{selectedRows.length}건</b></div><div><small>합격 사례</small><b style={{color:COLORS.green}}>{selectedAccepted}건</b></div><div><small>합격자 전교과 50%컷</small><b>{fmt(median(acceptedGrades))}</b></div><div><small>합격자 전교과 25~75%</small><b>{fmt(percentile(acceptedGrades,.25))} ~ {fmt(percentile(acceptedGrades,.75))}</b></div></div>;
  const holisticNotice=holistic&&<div className="admission-holistic-notice" style={{marginTop:12}}><AlertTriangle size={15}/><span><b>학생부종합 참고</b> · 학생부종합은 서류·활동·과목 선택 등을 종합 평가하므로 커트라인은 참고용으로만 활용하세요.</span></div>;
  const unitTable=<>{newUi&&<div className="kdn-uni-toolbar"><span className="kdn-uni-search"><Search size={16}/><input value={unitQuery} onChange={e=>setUnitQuery(e.target.value)} placeholder="모집단위·전형 이름으로 좁히기"/></span><small>{unitFiltered.length}개 모집단위·전형</small><MiniPager page={unitPage} max={unitMax} onChange={setUnitPage}/></div>}<div style={{marginTop:12}}><Table style={{tableLayout:"fixed"}} wrapClassName="ac-detail-wrap" className="admission-detail-table ac-units"><colgroup><col style={{width:"20%"}}/><col style={{width:"21%"}}/><col style={{width:"7%"}}/><col style={{width:"7%"}}/><col style={{width:"7%"}}/><col style={{width:"7%"}}/><col style={{width:"10%"}}/><col style={{width:"7%"}}/><col style={{width:"14%"}}/></colgroup><thead><tr><th>모집단위</th><th>전형</th><th>지원</th><th>최초합</th><th>충원합</th><th>불합격</th><th>합격률</th><th>전교과<br/>50%컷</th><th>상담 연계</th></tr></thead><tbody>{unitRows.map(row=><tr key={`${row.department}|${row.type}`}><td><button type="button" className="admission-department-link" onClick={()=>onOpenDepartmentCases?.(selected,row.department,"")} title="이 모집단위의 전체 사례 조회">{row.department}</button></td><td style={{textAlign:"left",color:"#566171"}}>{row.type}</td><td data-label="지원"><b style={{color:COLORS.blue}}>{row.total}</b></td><td data-label="최초합" style={{color:COLORS.blue,fontWeight:800}}>{row.first}</td><td data-label="충원합" style={{color:COLORS.purple,fontWeight:800}}>{row.waitlist}</td><td data-label="불합격" style={{color:COLORS.red,fontWeight:800}}>{row.rejected}</td><td data-label="합격률"><RateBand rate={row.rate} total={row.total} compact/></td><td data-label="전교과 50%컷">{fmt(row.median)}</td><td><div className="admission-row-actions">{onOpenSusiNavi&&<button type="button" onClick={()=>onOpenSusiNavi(selected,row.department)}>NAVI</button>}{onAddSupportPlan&&<SupportPlanButton compact onClick={()=>onAddSupportPlan(supportPlanFromCase(row.sample||{department:row.department,detailType:row.type},selected))}>수시지원 추가</SupportPlanButton>}</div></td></tr>)}</tbody></Table></div>{newUi&&<MiniPager page={unitPage} max={unitMax} onChange={setUnitPage}/>}</>;
  if(!newUi){
    return <div style={{display:"grid",gap:12}}>
      <div style={styles.universitySearchPanel}>
        <div style={{display:"grid",gap:5,minWidth:220}}>
          <div style={{display:"flex",alignItems:"center",gap:8,flexWrap:"wrap"}}><span style={styles.searchStepBadge}>대학 상세</span><b style={{fontSize:18,color:"#22334a",letterSpacing:"-.025em"}}>대학별 지원·합격 현황 조회</b></div>
          <span style={{fontSize:12.5,lineHeight:1.55,color:"#66758a"}}>대학명을 검색한 뒤 오른쪽 목록에서 학교를 선택하면 모집단위·전형별 사례가 아래에 표시됩니다.</span>
        </div>
        <div className="admission-university-picker">
          <label className="admission-university-control">
            <span className="admission-university-control-label"><span>① 대학명 검색</span><small>일부 이름만 입력해도 됩니다.</small></span>
            <span className="admission-university-searchbox"><Search size={19} color="#536984"/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="예: 중앙대, 동국대, 가톨릭대"/>{query&&<button type="button" className="admission-university-search-clear" onClick={()=>setQuery("")} aria-label="검색어 지우기">×</button>}<span className="admission-university-result-count">{universities.length}개</span></span>
          </label>
          <label className="admission-university-control">
            <span className="admission-university-control-label"><span>② 조회할 대학 선택</span><small>지원·합격 사례 수를 함께 표시합니다.</small></span>
            <select value={selected} onChange={e=>setSelected(e.target.value)}><option value="">대학을 선택하세요 (선택 안 함)</option>{selected&&!universities.some(row=>row.label===selected)&&<option value={selected}>{selected}</option>}{universities.slice(0,200).map(row=><option key={row.label} value={row.label}>{row.label} · 지원 {row.total}건 · 합격 {row.accepted}건</option>)}</select>
          </label>
        </div>
      </div>
      <div style={styles.universityDetail}>{!selected?<Empty title="조회할 대학을 선택하세요." text="대학명을 검색한 뒤 목록에서 학교를 고르면 모집단위·전형별 사례가 표시됩니다."/>:<>{header}{statStrip}{holisticNotice}{unitTable}</>}</div>
    </div>;
  }
  const steps=[["find","대학 찾기",selected?`선택: ${selected}`:`${allUniversities.length}개 대학`],["summary","대학 요약",selected?`지원 ${selectedRows.length} · 합격 ${selectedAccepted}`:"대학을 먼저 고르세요"],["units","모집단위·전형",selected?`${details.length}개 묶음`:"대학을 먼저 고르세요"]];
  return <div className="kdn-uni" style={{display:"grid",gap:14}}>
    <StepTabs value={step} onChange={setStep} items={steps} blocked={selected ? [] : ["summary","units"]}/>
    {step==="find"&&<section className="kdn-uni-panel">
      <div className="kdn-uni-toolbar">
        <span className="kdn-uni-search"><Search size={16}/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="대학명 검색 (예: 중앙대, 한양대 ERICA)"/>{query&&<button type="button" data-kdn-bare onClick={()=>setQuery("")} aria-label="검색어 지우기">×</button>}</span>
        <span className="kdn-uni-sort">{[["total","지원 많은 순"],["rate","합격률 순"],["cut","50%컷 높은 순"],["name","가나다"]].map(([key,label])=><button key={key} type="button" className={sortKey===key?"is-on":""} aria-pressed={sortKey===key} onClick={()=>setSortKey(key)}>{label}</button>)}</span>
        <small>{universities.length}개 대학</small>
        {selected&&<button type="button" className="kdn-uni-clear" onClick={()=>setSelected("")}>선택 해제 ({selected})</button>}
      </div>
      {universities.length?<div className="kdn-case-table-wrap"><table className="kdn-case-table kdn-uni-table">
        <thead><tr><th>대학</th><th className="n">지원</th><th className="n">최초합</th><th className="n">충원합</th><th className="n">불합격</th><th>합격 비율</th><th className="n">합격자 50%컷</th><th/></tr></thead>
        <tbody>{listVisible.map(stat=><tr key={stat.label} className={stat.label===selected?"is-selected":""} onClick={()=>setSelected(stat.label)}>
          <td><span className="uni"><b>{stat.label}</b>{stat.label===selected&&<small className="kdn-uni-chip">선택됨</small>}</span></td>
          <td data-label="지원" className="n"><b>{stat.total}</b></td><td data-label="최초합" className="n ok">{stat.first}</td><td data-label="충원합" className="n">{stat.waitlist}</td><td data-label="불합격" className="n no">{stat.rejected}</td>
          <td data-label="합격 비율"><span className="rate"><i><em style={{width:`${Math.min(100,stat.rate||0)}%`}}/></i><small>{fmt(stat.rate,1)}%</small></span></td>
          <td data-label="합격자 50%컷" className="n"><b>{fmt(stat.median)}</b></td>
          <td className="go"><ChevronRight size={17}/></td>
        </tr>)}</tbody>
      </table></div>:<Empty title="검색 결과가 없습니다." text="대학명을 다시 입력하거나 검색어를 지워보세요."/>}
      <MiniPager page={listPage} max={listMax} onChange={setListPage}/>
    </section>}
    {step!=="find"&&selected&&<section className="kdn-uni-panel">
      {header}
      {step==="summary"&&<>
        {statStrip}{holisticNotice}
        <div className="kdn-uni-two">
          <div className="kdn-uni-card"><b className="kdn-uni-card-title">전형별 지원·합격</b><VerticalBars rows={typeStats}/></div>
          <div className="kdn-uni-card"><b className="kdn-uni-card-title">등급대별 결과</b>{gradeStats.length?<GradeBandChart grades={gradeStats}/>:<span className="kdn-uni-empty">등급이 입력된 사례가 없습니다.</span>}</div>
        </div>
        <div className="kdn-uni-next"><button type="button" onClick={()=>setStep("units")}>모집단위·전형별 사례 {details.length}개 보기 <ChevronRight size={15}/></button></div>
      </>}
      {step==="units"&&<>{holisticNotice}{unitTable}</>}
    </section>}
  </div>;
}

function DimensionAnalysis({rows}){
  const[mode,setMode]=useState("등급별");
  const getter=mode==="지역별"?x=>x.region:mode==="계열별"?x=>x.field:mode==="전형별"?x=>x.admissionType:x=>x.gradeBand?`${x.gradeBand}등급대`:"등급 미입력";
  let stats=useMemo(()=>groupStats(rows,getter),[rows,mode]);
  if(mode==="등급별")stats=[...stats].sort((a,b)=>(parseFloat(a.label)||99)-(parseFloat(b.label)||99));
  if(isNewUi())return <Section className="kdn-ov" title={`${mode.replace("별","")}별 지원·합격 결과`} description={mode==="등급별"?"막대 = 지원 사례 수(최초·충원·불합격) · 오른쪽 = 합격률":"막대 = 지원 사례 수(최초·충원·불합격) · 오른쪽 = 합격률과 합격자 전교과 50%컷"} aside={<div className="kdn-seg" role="group" aria-label="분석 기준">{["등급별","지역별","계열별","전형별"].map(value=><button key={value} type="button" data-kdn-bare aria-pressed={mode===value} onClick={()=>setMode(value)}>{value}</button>)}</div>}>
    <GradeBandChart grades={stats}/>
    <GroupStatTable rows={stats} label={mode==="등급별"?"등급대":mode.replace("별","")}/>
  </Section>;
  return <div style={{display:"grid",gap:15}}>
    <div style={styles.modePanel}><div style={{display:"grid",gap:3}}><b style={{fontSize:15}}>분석 기준</b><span style={{fontSize:11.5,color:"#737b87"}}>원하는 기준으로 지원·합격 결과를 비교하세요.</span></div><div style={styles.modeTabs}>{["등급별","지역별","계열별","전형별"].map(value=><button className="admission-mode-button" key={value} onClick={()=>setMode(value)} style={{...styles.modeButton,...(mode===value?styles.modeButtonActive:{})}}>{value}</button>)}</div></div>
    <Table style={{tableLayout:"fixed"}} className="admission-detail-table"><colgroup><col style={{width:"16%"}}/><col style={{width:"11%"}}/><col style={{width:"11%"}}/><col style={{width:"11%"}}/><col style={{width:"12%"}}/><col style={{width:"11%"}}/><col style={{width:"20%"}}/><col style={{width:"8%"}}/></colgroup><thead><tr><th>{mode.replace("별","")}</th><th>지원 사례</th><th>최초합</th><th>충원합</th><th>합격 합계</th><th>불합격</th><th>합격률</th><th>전교과<br/>50%컷</th></tr></thead><tbody>{stats.map(row=>{const level=mode==="등급별"?parseInt(row.label,10):null;return <tr key={row.label} className={level===1?"admission-grade-row-1":level===2?"admission-grade-row-2":""}><td><b>{row.label}</b></td><td><b style={{color:COLORS.blue}}>{row.total}</b></td><td style={{color:COLORS.blue,fontWeight:800}}>{row.first}</td><td style={{color:COLORS.purple,fontWeight:800}}>{row.waitlist}</td><td><b style={{color:COLORS.green}}>{row.accepted}</b></td><td style={{color:COLORS.red,fontWeight:800}}>{row.rejected}</td><td><RateBand rate={row.rate} total={row.total} compact/></td><td>{fmt(row.median)}</td></tr>})}</tbody></Table>
  </div>;
}
function caseBandKey(row){
  return [
    normalizeUniversityLink(row?.universityNormalized||row?.university,row?.region),
    normalizeSearchText(row?.department||""),
    normalizeSearchText(row?.detailType||row?.admissionType||""),
  ].join("|");
}
function buildCaseBandCutMaps(rows=[]){
  const groupGrades=new Map();
  const universityGrades=new Map();
  (rows||[]).forEach(row=>{
    if(row?.finalResult!=="합격")return;
    const grade=row.overallGrade;
    if(grade==null)return;
    const groupKey=caseBandKey(row);
    const universityKeyValue=normalizeUniversityLink(row?.universityNormalized||row?.university,row?.region);
    if(!groupGrades.has(groupKey))groupGrades.set(groupKey,[]);
    if(!universityGrades.has(universityKeyValue))universityGrades.set(universityKeyValue,[]);
    groupGrades.get(groupKey).push(Number(grade));
    universityGrades.get(universityKeyValue).push(Number(grade));
  });
  return{
    group:new Map(Array.from(groupGrades,([key,values])=>[key,median(values)])),
    university:new Map(Array.from(universityGrades,([key,values])=>[key,median(values)])),
  };
}
function gradeScopeLabel(minGrade,maxGrade){
  const min=num(minGrade),max=num(maxGrade);
  if(min!=null&&max!=null)return`전교과 ${fmt(min)}~${fmt(max)}`;
  if(min!=null)return`전교과 ${fmt(min)} 이상`;
  if(max!=null)return`전교과 ${fmt(max)} 이하`;
  return"";
}
function CaseSearch({rows,comparisonRows=[],desk=false,profile,favorites=[],onToggleFavorite,onOpenSusiNavi,onAddSupportPlan,onOpenSupportPlan,focusUniversity="",focusDepartment="",focusAdmissionType="",onClearLinkedFocus,commonFilters,onResetFilters}){
  const[query,setQuery]=useState("");
  const deferredQuery=useDeferredValue(query);
  const[range,setRange]=useState(null);
  const[sortOrder,setSortOrder]=useState("default");
  const[toolsOpen,setToolsOpen]=useState(false);
  const[printOrientation,setPrintOrientation]=useState("a4-portrait");
  const[printing,setPrinting]=useState(false);
  const[benchmarkScale,setBenchmarkScale]=useState("9");
  const[favoriteMode,setFavoriteMode]=useState("group");
  const[page,setPage]=useState(1);
  const effectiveFocusAdmissionType=cleanLinkedAdmissionType(focusAdmissionType);
  const focusResolution=useMemo(()=>{
    if(!focusUniversity)return{rows,scope:"none",message:""};
    const source=(comparisonRows?.length?comparisonRows:rows)||[];
    const universityRows=source.filter(row=>caseUniversityMatches(row,focusUniversity));
    if(!universityRows.length)return{rows:[],scope:"none",message:`${focusUniversity}와 연결되는 광덕고 사례를 찾지 못했습니다.`};
    const departmentRows=focusDepartment?universityRows.filter(row=>caseDepartmentMatches(row.department,focusDepartment)):universityRows;
    const typeRows=effectiveFocusAdmissionType?departmentRows.filter(row=>normalizeSearchText(`${row.admissionType} ${row.detailType}`).includes(normalizeSearchText(effectiveFocusAdmissionType))):departmentRows;
    if(typeRows.length)return{rows:typeRows,scope:"exact",message:""};
    if(departmentRows.length)return{rows:departmentRows,scope:"department",message:`연결한 전형명이 광덕고 자료와 달라 ${focusDepartment||"선택 모집단위"}의 모든 전형에서 검색합니다.`};
    return{rows:universityRows,scope:"university",message:`연결한 모집단위명이 광덕고 자료와 달라 ${focusUniversity} 전체에서 검색합니다.`};
  },[rows,comparisonRows,focusUniversity,focusDepartment,effectiveFocusAdmissionType]);
  // 연결 범위는 전체 자료로 해석합니다. 공통 필터로 0건이 되어도 다른 학과로 넓히지 않습니다.
  const allowed=useMemo(()=>focusUniversity?new Set(rows):null,[focusUniversity,rows]);
  const filtered=useMemo(()=>focusResolution.rows.filter(row=>{
    if(allowed&&!allowed.has(row))return false;
    if(!textMatch(row,deferredQuery))return false;
    if(range!=null){if(profile?.converted==null)return false;const grade=row.overallGrade;if(grade==null||Math.abs(grade-profile.converted)>range)return false}
    return true;
  }),[focusResolution,deferredQuery,range,profile?.converted,allowed]);
  const sorted=useMemo(()=>{
    if(sortOrder==="default")return filtered;
    const direction=sortOrder==="overallAsc"?1:-1;
    return [...filtered].sort((a,b)=>{
      const av=num(a.overallGrade),bv=num(b.overallGrade);
      if(av==null&&bv==null)return 0;
      if(av==null)return 1;
      if(bv==null)return-1;
      return(av-bv)*direction||String(a.university||"").localeCompare(String(b.university||""),"ko");
    });
  },[filtered,sortOrder]);
  useEffect(()=>setPage(1),[query,range,sortOrder,rows,focusUniversity,focusDepartment,effectiveFocusAdmissionType]);
  const max=Math.max(1,Math.ceil(sorted.length/PAGE_SIZE));
  const visible=sorted.slice((page-1)*PAGE_SIZE,page*PAGE_SIZE);
  const renderRows=(items,printMode=false)=>items.map(row=>{
    const registration=registrationDisplay(row);
    const groupFavorite={source:"case",favoriteKind:"학과",university:row.university,region:row.region,department:row.department,admissionType:row.detailType||row.admissionType,label:`${row.university} ${row.department}`};
    const individualFavorite={...groupFavorite,favoriteKind:"개별사례",caseId:row.caseId,label:`${row.university} ${row.department} 개별 사례`};
    const selectedFavorite=favoriteMode==="individual"?individualFavorite:groupFavorite;
    const caseGrade=num(row.overallGrade);
    const fit=applicationBand(profile?.converted,caseGrade);
    const showBand=profile?.converted!=null&&caseGrade!=null;
    return <tr key={`${printMode?"print":"screen"}-${row.caseId}`}>{!printMode&&<td><div className="admission-favorite-scope admission-case-row-tools">{onToggleFavorite&&<button type="button" className={`admission-favorite-button ${isFavorite(favorites,selectedFavorite)?"is-active":""}`} onClick={()=>onToggleFavorite(selectedFavorite)} title={favoriteMode==="individual"?"이 지원 사례 한 건만 저장":"같은 대학·학과·전형 묶음 저장"} aria-label="사례 즐겨찾기"><Star size={13} fill="currentColor"/></button>}{onOpenSusiNavi&&<button type="button" className="admission-mini-link" onClick={()=>onOpenSusiNavi(row.university,row.department)} title="이 모집단위를 NAVI에서 분석">NAVI</button>}{onAddSupportPlan&&<SupportPlanButton compact onClick={()=>onAddSupportPlan(supportPlanFromCase(row))} title="수시지원 추가">수시지원 추가</SupportPlanButton>}</div></td>}<td><b style={{fontSize:11.2}}>{row.university}</b></td><td style={{textAlign:"center",fontWeight:780,whiteSpace:"normal",wordBreak:"keep-all"}}>{row.department}</td><td>{row.region}<br/><small style={{color:"#727b86"}}>{row.field}</small></td><td style={{textAlign:"left"}}><b style={{fontSize:11.2}}>{row.admissionType}</b><br/><small style={{color:"#727b86"}}>{row.detailType}</small></td><td className="grade-overall"><div className="admission-grade-cell"><small>내신</small><b>{fmt(row.overallGrade)}</b>{showBand&&<span className="admission-row-band" title={`${fit.detail} · 이 사례 전교과 내신 ${fmt(caseGrade)}`} style={{color:fit.color,background:fit.background,borderColor:fit.border}}>{fit.label}</span>}</div></td><td className="grade-university"><div className="admission-grade-cell"><small>환산</small><b>{fmt(row.universityGrade)}</b></div></td><td className="grade-csat"><div className="admission-grade-cell"><small>수능</small><b>{fmt(row.csatAverage)}</b></div></td><td><span style={{...styles.badge,...resultStyle(row.finalResultDetail)}}>{row.finalResultDetail}</span></td><td><span style={{...styles.registrationBadge,color:registration.color,background:registration.background}}>{registration.label}</span></td></tr>;
  });
  // 새 UI 화면용 표: 대학·모집단위를 한 칸에, 내신·지원구간을 크게, 환산·수능은 작게, 결과와 등록은 한 칸에 모읍니다.
  const renderModernRows=items=>items.map(row=>{
    const registration=registrationDisplay(row);
    const groupFavorite={source:"case",favoriteKind:"학과",university:row.university,region:row.region,department:row.department,admissionType:row.detailType||row.admissionType,label:`${row.university} ${row.department}`};
    const individualFavorite={...groupFavorite,favoriteKind:"개별사례",caseId:row.caseId,label:`${row.university} ${row.department} 개별 사례`};
    const selectedFavorite=favoriteMode==="individual"?individualFavorite:groupFavorite;
    const caseGrade=num(row.overallGrade);
    const fit=applicationBand(profile?.converted,caseGrade);
    const showBand=profile?.converted!=null&&caseGrade!=null;
    const fav=isFavorite(favorites,selectedFavorite);
    return <tr key={`modern-${row.caseId}`}>
      <td className="fv">{onToggleFavorite&&<button type="button" data-kdn-bare className={fav?"fav is-on":"fav"} onClick={()=>onToggleFavorite(selectedFavorite)} title={favoriteMode==="individual"?"이 지원 사례 한 건만 저장":"같은 대학·학과·전형 묶음 저장"} aria-label="사례 즐겨찾기"><Star size={15} fill={fav?"currentColor":"none"}/></button>}</td>
      {desk ? <>
        <td className="ud"><b className="u">{row.university}</b><small className="m">{[row.region,row.field].filter(Boolean).join(" · ")}</small></td>
        <td className="ac-major">{row.department}</td>
      </> : <td className="ud" title={`${row.university} ${row.department} · ${[row.region,row.field].filter(Boolean).join(" · ")}`}><b className="u">{row.university}</b><span className="d">{row.department}</span><small className="m">{[row.region,row.field].filter(Boolean).join("·")}</small></td>}
      <td className="tp" title={`${row.admissionType} · ${row.detailType||""}`}><span className="t">{row.admissionType}</span><small className="m">{row.detailType}</small></td>
      <td className="n gr"><b className="g">{fmt(row.overallGrade)}</b>{showBand&&<span className="admission-band-badge kdn-cs-band" data-band={fit.label} title={`${fit.detail} · 이 사례 전교과 내신 ${fmt(caseGrade)}`} style={{color:fit.color,background:fit.background,borderColor:fit.border}}>{fit.label}</span>}</td>
      <td className="n sub2">{fmt(row.universityGrade)}<span className="sl">/</span>{fmt(row.csatAverage)}</td>
      <td className="rs"><span className="kdn-cs-result" data-result={row.finalResultDetail} style={resultStyle(row.finalResultDetail)}>{row.finalResultDetail}</span>{registration.label&&registration.label!=="-"&&<small className="reg" data-registration={registration.label} style={{color:registration.color}}>{registration.label}</small>}</td>
      <td className="act">{onOpenSusiNavi&&<button type="button" data-kdn-bare className="kdn-cs-btn" onClick={()=>onOpenSusiNavi(row.university,row.department)} title="이 모집단위를 NAVI에서 분석">NAVI</button>}{onAddSupportPlan&&<button type="button" data-kdn-bare className="kdn-cs-btn is-accent" onClick={()=>onAddSupportPlan(supportPlanFromCase(row))} title="수시 지원 구성에 추가">+ 지원</button>}</td>
    </tr>;
  });
  const renderPortraitRows=items=>items.map(row=>{
    const registration=registrationDisplay(row);
    const caseGrade=num(row.overallGrade);
    const fit=applicationBand(profile?.converted,caseGrade);
    const showBand=profile?.converted!=null&&caseGrade!=null;
    return <tr key={`portrait-${row.caseId}`}>
      <td><b>{row.university}</b><small>{row.department}</small></td>
      <td>{row.region}<small>{row.field}</small></td>
      <td style={{textAlign:"left"}}><b>{row.admissionType}</b><small>{row.detailType}</small></td>
      <td><div className="admission-grade-cell"><small>내신</small><b>{fmt(row.overallGrade)}</b>{showBand&&<span className="admission-row-band" style={{color:fit.color,background:fit.background,borderColor:fit.border}}>{fit.label}</span>}</div></td>
      <td><small>대학 환산</small><b>{fmt(row.universityGrade)}</b><small>수능 {fmt(row.csatAverage)}</small></td>
      <td><span style={{...styles.badge,...resultStyle(row.finalResultDetail)}}>{row.finalResultDetail}</span><small style={{color:registration.color}}>{registration.label}</small></td>
    </tr>;
  });
  const linkedScope=[focusUniversity,focusResolution.scope!=="university"&&focusDepartment,focusResolution.scope==="exact"&&effectiveFocusAdmissionType].filter(Boolean).join(" › ");
  const commonLabels=caseFilterLabels(commonFilters);
  const printContext=[linkedScope,...commonLabels,query.trim()&&`“${query.trim()}”`].filter(Boolean).join(" · ")||"전체 대학·학과·전형";
  const globalScope=gradeScopeLabel(commonFilters.minGrade,commonFilters.maxGrade);
  const localScope=range!=null&&profile?.converted!=null?`${profile.conversionLabel} ${fmt(profile.converted)} ±${range.toFixed(1)}`:"";
  const scopeLabels=[globalScope,localScope].filter(Boolean);
  const sortLabel=sortOrder==="overallAsc"?"내신 오름차순":sortOrder==="overallDesc"?"내신 내림차순":"기본 정렬";
  const studentPrintLabel=profile?`${profile.sid} ${profile.name||"학생"} · ${profile.conversionLabel} ${fmt(profile.converted)}`:"학생 미선택";
  const printFilterLabel=[printContext,localScope,sortLabel].filter(Boolean).join(" · ");
  const pending=query!==deferredQuery;
  const printable=!pending&&sorted.length>0&&!printing;
  const printTitle=pending?"검색 중입니다.":!sorted.length?"인쇄할 사례가 없습니다.":`검색 결과 ${sorted.length.toLocaleString()}건 전체 인쇄·PDF 저장`;
  const printCases=()=>{
    if(!printable)return;
    // 인쇄 시 선택한 방향의 전체 표만 한 번 만들고, 인쇄 창을 닫으면 해제합니다.
    flushSync(()=>setPrinting(true));
    printAdmissionCaseSearch(printOrientation,()=>setPrinting(false));
  };
  const inputRef=useRef(null);
  const clearQuery=()=>{setQuery("");inputRef.current?.focus()};
  const searchCount=<span className="admission-search-count" role="status">{pending?"검색 중…":`검색 결과 ${sorted.length.toLocaleString()}건`}</span>;
  const searchInput=<div className="admission-search-shell">
    <Search size={17} aria-hidden="true"/>
    <input ref={inputRef} aria-label="대입 사례 검색" value={query} onChange={event=>setQuery(event.target.value)} placeholder={focusUniversity?"연결된 사례에서 추가 검색":"대학·학과·전형 검색"}/>
    {query&&<button type="button" data-kdn-bare className="case-query-clear" aria-label="검색어 지우기" onClick={clearQuery}><X size={16}/></button>}
    {!desk&&searchCount}
  </div>;
  return <div className="admission-case-search-root admission-case-print-root">
    {desk && <div className="ac-tools no-print">
      {searchInput}{searchCount}
      <button type="button" data-kdn-bare className="ac-options" aria-expanded={toolsOpen} onClick={()=>setToolsOpen(!toolsOpen)}>
        설정·인쇄 <ChevronDown size={14}/>
      </button>
      {profile&&<select aria-label="학생 내신 표시" value={benchmarkScale} onChange={event=>setBenchmarkScale(event.target.value)} title="비교·구간 계산에는 9등급 환산값을 씁니다.">
        <option value="9">9등급 {fmt(profile.converted)}</option><option value="5" disabled={Number(profile.gradeSystem)!==5}>5등급 {fmt(profile.average)}</option>
      </select>}
      <select aria-label="비교 범위" value={range??""} onChange={event=>setRange(event.target.value ? Number(event.target.value) : null)}>
        <option value="">비교 전체</option>{[0.3,0.5,1].map(value=><option key={value} value={value} disabled={profile?.converted==null}>내신 ±{value.toFixed(1)}</option>)}
      </select>
      <select aria-label="사례 정렬" value={sortOrder} onChange={event=>setSortOrder(event.target.value)}>
        <option value="default">기본 정렬</option><option value="overallAsc">내신 낮은 순</option><option value="overallDesc">내신 높은 순</option>
      </select>
      <select aria-label="관심 저장 방식" title="묶음은 같은 대학·학과·전형을 함께, 개별은 한 사례만 저장합니다." value={favoriteMode} onChange={event=>setFavoriteMode(event.target.value)}>
        <option value="group">관심 묶음</option><option value="individual">관심 개별</option>
      </select>
      <div className="ac-paper"><select value={printOrientation} onChange={event=>setPrintOrientation(event.target.value)} aria-label="인쇄 용지와 방향"><option value="a4-portrait">A4 세로</option><option value="a4-landscape">A4 가로</option><option value="b4-portrait">B4 세로</option><option value="b4-landscape">B4 가로</option></select>
        <button type="button" data-kdn-bare onClick={printCases} disabled={!printable} title={printTitle}><Printer size={15}/>인쇄·PDF</button>
      </div>
    </div>}
    {isNewUi()&&!desk&&<div className="kdn-cs-controls no-print">
      <div className="kdn-cs-top">{searchInput}
        <div className="kdn-cs-print"><select value={printOrientation} onChange={event=>setPrintOrientation(event.target.value)} aria-label="인쇄 용지와 방향"><option value="a4-portrait">A4 세로</option><option value="a4-landscape">A4 가로</option><option value="b4-portrait">B4 세로</option><option value="b4-landscape">B4 가로</option></select><button type="button" data-kdn-bare onClick={printCases} disabled={!printable} title={printTitle}><Printer size={14}/>인쇄·PDF</button></div>
      </div>
      <div className="kdn-cs-strip">
        {profile&&<div className="it bench" title="사례 비교와 지원 구간 계산은 항상 9등급 환산값을 사용합니다."><small>학생 내신</small><b>{fmt(benchmarkScale==="5"?profile.average:profile.converted)}</b><div className="kdn-seg sm"><button type="button" data-kdn-bare aria-pressed={benchmarkScale==="9"} onClick={()=>setBenchmarkScale("9")}>9등급</button><button type="button" data-kdn-bare aria-pressed={benchmarkScale==="5"} disabled={Number(profile.gradeSystem)!==5} onClick={()=>setBenchmarkScale("5")}>5등급</button></div></div>}
        <div className="it"><small>비교 범위</small><div className="kdn-seg sm"><button type="button" data-kdn-bare aria-pressed={range==null} onClick={()=>setRange(null)}>전체</button>{[0.3,0.5,1].map(value=><button type="button" data-kdn-bare key={value} aria-pressed={range===value} disabled={profile?.converted==null} onClick={()=>setRange(value)}>±{value.toFixed(1)}</button>)}</div></div>
        <label className="it"><small>정렬</small><select value={sortOrder} onChange={event=>setSortOrder(event.target.value)} aria-label="사례 정렬"><option value="default">기본</option><option value="overallAsc">내신 낮은 순</option><option value="overallDesc">내신 높은 순</option></select></label>
        <div className="it" title="묶음 = 같은 대학·학과·전형을 하나로 저장 · 개별 = 사례 한 건씩 저장"><small>관심 저장</small><div className="kdn-seg sm"><button type="button" data-kdn-bare aria-pressed={favoriteMode==="group"} onClick={()=>setFavoriteMode("group")}>묶음</button><button type="button" data-kdn-bare aria-pressed={favoriteMode==="individual"} onClick={()=>setFavoriteMode("individual")}>개별</button></div></div>
      </div>
    </div>}
    {!isNewUi()&&<div className="admission-case-search-controls no-print">
      {searchInput}
      <div className="admission-case-search-actions">
        {profile&&<div className="admission-case-student-benchmark" title="사례 비교와 지원 구간 계산은 항상 9등급 환산값을 사용합니다.">
          <div className="admission-case-benchmark-head"><span>현재 학생 내신</span><div className="admission-grade-system-toggle" role="group" aria-label="내신 등급제 표시"><button type="button" aria-pressed={benchmarkScale==="9"} className={benchmarkScale==="9"?"is-active":""} onClick={()=>setBenchmarkScale("9")}>9등급</button><button type="button" aria-pressed={benchmarkScale==="5"} className={benchmarkScale==="5"?"is-active":""} disabled={Number(profile.gradeSystem)!==5} onClick={()=>setBenchmarkScale("5")}>5등급</button></div></div>
          <div className="admission-case-benchmark-primary"><strong>{fmt(benchmarkScale==="5"?profile.average:profile.converted)}</strong><small>{benchmarkScale==="5"?`5등급제 · ${profile.conversionGroup}`:profile.conversionLabel}</small></div>
          <em>비교 계산은 9등급 기준</em>
        </div>}
        <div className="admission-case-range-filter"><span>내신 비교 범위</span><button type="button" className={`admission-filter-chip ${range==null?"is-active":""}`} aria-pressed={range==null} onClick={()=>setRange(null)}>전체</button>{[0.3,0.5,1].map(value=><button type="button" key={value} className={`admission-filter-chip ${range===value?"is-active":""}`} aria-pressed={range===value} disabled={profile?.converted==null} onClick={()=>setRange(value)}>±{value.toFixed(1)}</button>)}</div>
        <label className="admission-case-compact-control admission-case-sort-control"><span>정렬</span><select className="admission-case-sort-select" value={sortOrder} onChange={event=>setSortOrder(event.target.value)} aria-label="사례 정렬"><option value="default">기본 정렬</option><option value="overallAsc">내신 오름차순</option><option value="overallDesc">내신 내림차순</option></select></label>
        <div className="admission-case-compact-control admission-case-print-control"><label><span>용지</span><select value={printOrientation} onChange={event=>setPrintOrientation(event.target.value)} aria-label="인쇄 용지와 방향"><option value="a4-portrait">A4 세로</option><option value="a4-landscape">A4 가로</option><option value="b4-portrait">B4 세로</option><option value="b4-landscape">B4 가로</option></select></label><button type="button" className="admission-case-print-button" onClick={printCases} disabled={!printable} title={printTitle}><Printer size={13}/>인쇄·PDF</button></div>
      </div>
    </div>}
    {(focusUniversity||scopeLabels.length>0||sortOrder!=="default")&&<div className="admission-case-search-context no-print">
      {focusUniversity&&<span><b>연결 범위</b> · {linkedScope}</span>}
      <span className="admission-case-filter-status">
        {scopeLabels.map(label=><b key={label}>{label}</b>)}
        {sortOrder!=="default"&&<b>{sortLabel}</b>}
        {focusUniversity&&<button type="button" className="admission-clear-button" onClick={onClearLinkedFocus}>연결 필터 해제</button>}
      </span>
    </div>}
    {focusResolution.message&&<div className="admission-case-link-fallback no-print"><AlertTriangle size={15}/><span>{focusResolution.message}</span></div>}
    {!isNewUi()&&<div className="admission-favorite-guide no-print"><span><strong>지원 구간 뱃지</strong> · 전교과 칸의 상향·소신·적정·안정·하향은 현재 학생의 9등급 환산과 화면에 표시된 해당 사례의 전교과 내신을 직접 비교한 값입니다. 대학별 자체 환산점수는 사용하지 않습니다.</span><div className="admission-favorite-mode" role="group" aria-label="관심 사례 저장 방식"><button type="button" aria-pressed={favoriteMode==="group"} className={favoriteMode==="group"?"is-active":""} onClick={()=>setFavoriteMode("group")}>묶음 저장</button><button type="button" aria-pressed={favoriteMode==="individual"} className={favoriteMode==="individual"?"is-active":""} onClick={()=>setFavoriteMode("individual")}>개별 저장</button></div></div>}
    {pending?<div className="case-search-empty no-print">검색 결과를 불러오고 있습니다.</div>:!sorted.length?<div className="case-search-empty no-print">
      <strong>조건에 맞는 사례가 없습니다.</strong>
      <span>검색 결과가 있어야 인쇄하거나 PDF로 저장할 수 있습니다.</span>
      {query.trim()?<button type="button" onClick={clearQuery}>검색어 지우고 다시 보기</button>
        :range!=null?<button type="button" onClick={()=>setRange(null)}>내신 비교 범위 해제</button>
        :commonLabels.length>0?<button type="button" onClick={onResetFilters}>공통 필터 초기화</button>
        :null}
    </div>:<>
      {printing&&<div className="admission-case-print-header print-only"><div><h2>대입 사례 세부 검색 결과</h2><strong>{studentPrintLabel}</strong><span>{printFilterLabel}</span></div><span>{sorted.length.toLocaleString()}건<br/>{new Date().toLocaleDateString("ko-KR")}</span></div>}
      {isNewUi()&&<div className="screen-only kdn-case-table-wrap"><table className={`kdn-case-table kdn-cs-table is-compact${desk?" ac-results":""}`}>
      {desk ? <colgroup><col style={{width:48}}/><col style={{width:"14%"}}/><col/><col style={{width:"13%"}}/><col style={{width:121}}/><col style={{width:108}}/><col style={{width:135}}/><col style={{width:134}}/></colgroup> :
      <colgroup><col style={{width:44}}/><col/><col style={{width:"22%"}}/><col style={{width:118}}/><col style={{width:104}}/><col style={{width:132}}/><col style={{width:128}}/></colgroup>}
      <thead><tr>{desk ? <><th>관심</th><th>대학</th><th>모집단위</th></> : <><th/><th>대학 · 모집단위</th></>}<th>전형</th><th className="n" title="상향·소신·적정·안정·하향 = 학생 9등급 환산과 이 사례 전교과 내신의 차이(대학 자체 환산점수 아님)">전교과 · 구간 ⓘ</th><th className="n">환산 / 수능</th><th>결과 · 등록</th><th>상담 연계</th></tr></thead><tbody>{renderModernRows(visible)}</tbody></table></div>}
      {!isNewUi()&&<div className="screen-only"><Table className="admission-case-search-table" wrapStyle={{overflowX:"auto",width:"100%",margin:0}}><colgroup><col style={{width:"10%"}}/><col style={{width:"13%"}}/><col style={{width:"12%"}}/><col style={{width:"9%"}}/><col style={{width:"17%"}}/><col style={{width:"8%"}}/><col style={{width:"8%"}}/><col style={{width:"8%"}}/><col style={{width:"9%"}}/><col style={{width:"6%"}}/></colgroup><thead><tr><th>상담 연계</th><th>대학</th><th>모집단위</th><th>지역·계열</th><th>전형</th><th className="grade-overall">전교과·구간</th><th className="grade-university">대학 환산</th><th className="grade-csat">수능 평균</th><th>최종 결과</th><th>등록</th></tr></thead><tbody>{renderRows(visible)}</tbody></Table></div>}
      {printing&&printOrientation.includes("landscape")&&<div className="print-only print-landscape-only"><Table className="admission-case-search-table" wrapStyle={{overflow:"visible",width:"100%",margin:0,borderRadius:0}}><colgroup><col style={{width:"15%"}}/><col style={{width:"14%"}}/><col style={{width:"10%"}}/><col style={{width:"20%"}}/><col style={{width:"8%"}}/><col style={{width:"8%"}}/><col style={{width:"8%"}}/><col style={{width:"10%"}}/><col style={{width:"7%"}}/></colgroup><thead><tr><th>대학</th><th>모집단위</th><th>지역·계열</th><th>전형</th><th className="grade-overall">전교과·구간</th><th className="grade-university">대학 환산</th><th className="grade-csat">수능 평균</th><th>최종 결과</th><th>등록</th></tr></thead><tbody>{renderRows(sorted,true)}</tbody></Table></div>}
      {printing&&!printOrientation.includes("landscape")&&<div className="print-only print-portrait-only"><Table className="admission-case-search-table admission-case-portrait-table" wrapStyle={{overflow:"visible",width:"100%",margin:0,borderRadius:0}}><colgroup><col style={{width:"24%"}}/><col style={{width:"11%"}}/><col style={{width:"25%"}}/><col style={{width:"13%"}}/><col style={{width:"13%"}}/><col style={{width:"14%"}}/></colgroup><thead><tr><th>대학·모집단위</th><th>지역·계열</th><th>전형</th><th>내신·구간</th><th>환산·수능</th><th>결과·등록</th></tr></thead><tbody>{renderPortraitRows(sorted)}</tbody></Table></div>}
      {max>1&&<div className="ac-pages no-print" style={styles.pagination}><button style={styles.pageButton} disabled={page<=1} onClick={()=>setPage(value=>value-1)}><ArrowLeft size={14}/>이전</button><span style={styles.pageStatus}><b>{page}</b><em>/</em>{max}</span><button style={styles.pageButton} disabled={page>=max} onClick={()=>setPage(value=>value+1)}>다음<ChevronRight size={14}/></button></div>}
    </>}
  </div>;
}

// 새 UI 화면 구성 선택: A 대시보드(왼쪽 메뉴) · B 단계 마법사 · C 검색 우선. 브라우저마다 기억합니다.
const CASE_LAYOUT_KEY="kd_case_layout";
const CASE_LAYOUTS=[["dashboard","대시보드"],["wizard","단계 마법사"],["search","검색 우선"]];
function readCaseLayout(){try{const value=localStorage.getItem(CASE_LAYOUT_KEY);return CASE_LAYOUTS.some(([key])=>key===value)?value:"dashboard"}catch{return"dashboard"}}
function CaseLayoutSwitch({value,onChange}){
  return <div className="kdn-case-layout-switch no-print" role="group" aria-label="화면 구성"><span>화면 구성</span><div>{CASE_LAYOUTS.map(([key,label])=><button key={key} type="button" className={value===key?"is-on":""} aria-pressed={value===key} onClick={()=>onChange(key)}>{label}</button>)}</div></div>;
}
function caseFilterLabels(filters){
  const chips=[...(filters.fields||[]),...(filters.admissionGroups||[]),...(filters.detailTypes||[]),...(filters.regions||[]),...(filters.schoolTypes||[]),...(filters.results||[]),...(filters.bands||[])];
  const grade=gradeScopeLabel(filters.minGrade,filters.maxGrade);
  if(grade)chips.push(grade);
  if(filters.query)chips.push(`“${filters.query}”`);
  return chips;
}
function CaseConditionSummary({filters,filteredCount,total,profile,onReset}){
  const chips=caseFilterLabels(filters);
  return <div className="kdn-case-a-cond">
    <b>공통 필터 적용 범위</b>
    <div className="cnt"><b>{filteredCount.toLocaleString()}</b><span>/ {total.toLocaleString()}건</span></div>
    {chips.length?<div className="chips">{chips.slice(0,10).map((chip,index)=><span key={`${chip}-${index}`}>{chip}</span>)}{chips.length>10&&<span>+{chips.length-10}</span>}</div>:<small>공통 필터 없음</small>}
    {chips.length>0&&<button type="button" onClick={onReset}>공통 필터 초기화</button>}
    <div className="stu"><small>연결 학생</small><b>{profile?.name?`${profile.name}`:"선택 안 함"}</b>{profile?.converted!=null&&<span>9등급 환산 {fmt(profile.converted)}</span>}</div>
  </div>;
}
// 시안 A 대시보드 홈: 요약 4칸 · 등급대별 합격률 · 전형별 결과 · 학생과 비슷한 성적의 합격 사례 많은 대학.
const caseOutcomeColors={"최초합격":"#00806a","충원합격":"#366cb7","합격":"#087588","불합격":"#687d96","미입력":"#796c62"};
function caseOutcome(row){
  const detail=row.finalResultDetail;
  if (["최초합격","충원합격","불합격"].includes(detail)) return detail;
  return ["합격","불합격"].includes(row.finalResult) ? row.finalResult : "미입력";
}
function CaseDistribution({rows, profile, onUniversity}){
  const {points, near}=useMemo(()=>{
    const valid=rows.filter(row=>Number(row.overallGrade)>=1 && Number(row.overallGrade)<=9);
    const target=profile?.converted;
    const near=target==null ? [] : valid.filter(row=>row.university && Math.abs(row.overallGrade-target)<=0.5)
      .sort((a,b)=>Math.abs(a.overallGrade-target)-Math.abs(b.overallGrade-target)).slice(0,5);
    // The combined workbook identifies its period, not individual application years.
    const bins=new Map();
    for (const row of valid) {
      const grade=Math.round(row.overallGrade*10)/10;
      const period=caseYearLabel(row);
      const outcome=caseOutcome(row);
      const key=[period,grade,outcome].join("|");
      if(!bins.has(key)) bins.set(key,{key,grade,period,outcome,count:0});
      bins.get(key).count++;
    }
    return {near,points:Array.from(bins.values())};
  },[rows,profile?.converted]);
  const periods=Array.from(new Set(points.map(p=>p.period))).sort();
  const totals=new Map();
  points.forEach(p=>totals.set(p.outcome,(totals.get(p.outcome)||0)+p.count));
  const outcomes=Object.keys(caseOutcomeColors).filter(label=>totals.has(label));
  // 고정 viewBox를 휴대폰 폭에 맞춰 축소하면 축 글자까지 작아져, 실제 그릴 수 있는 폭으로 좌표를 정한다.
  const plot=useRef(null);
  const [width,setWidth]=useState(580);
  useEffect(()=>{
    if(!plot.current || typeof ResizeObserver==="undefined")return;
    const observer=new ResizeObserver(([entry])=>{
      if(entry.contentRect.width>0)setWidth(Math.max(220,Math.min(580,Math.floor(entry.contentRect.width))));
    });
    observer.observe(plot.current);
    return()=>observer.disconnect();
  },[]);
  const left=periods.some(label=>label.length>4)?Math.min(118,width*0.32):48;
  const right=width-16;
  const y=period=>40+(periods.indexOf(period)+0.5)*158/periods.length;
  const x=value=>left+(value-1)*(right-left)/8;
  const spacing=Math.min(22,158/(periods.length*Math.max(1,outcomes.length)));
  return <section className="ln-case-distribution no-print">
    <div ref={plot}><header><b>지원자 분포</b>
      {outcomes.map(label=><span key={label} style={{color:caseOutcomeColors[label]}}>● {label} {totals.get(label)}건</span>)}
      {!!points.length && <small>점 크기 · 사례 수</small>}
    </header>
      {!points.length ? <p>전교과 내신 등급이 있는 사례가 없습니다.</p> :
      <svg viewBox={`0 0 ${width} 252`} role="img" aria-label="자료 기간별 전교과 내신과 합격 결과 분포">
        {Array.from({length:9},(_,i)=><g key={i}><path d={`M${x(i+1)} 38v163`} stroke="#d8e4ed"/><text x={x(i+1)} y="223" textAnchor="middle">{i+1}</text></g>)}
        {periods.map(period=><g key={period}><path d={`M${left-4} ${y(period)}H${right+5}`} stroke="#d8e4ed"/>
          <text x="4" y={y(period)+5} fontSize="13" textLength={period.length*10>left-10 ? left-10 : undefined} lengthAdjust="spacingAndGlyphs">{period}</text></g>)}
        {points.map(p=><circle key={p.key} cx={x(p.grade)} cy={y(p.period)+(outcomes.indexOf(p.outcome)-(outcomes.length-1)/2)*spacing} r={Math.min(8,spacing/2,2+Math.sqrt(p.count))} fill={caseOutcomeColors[p.outcome]} fillOpacity=".85">
          <title>{p.period} · {p.grade}등급 · {p.outcome} {p.count}건</title></circle>)}
        {profile?.converted!=null && <g><line x1={x(profile.converted)} x2={x(profile.converted)} y1="30" y2="202" stroke="#d17a17" strokeWidth="2" strokeDasharray="4 4"/>
          <text x={Math.min(width-52,Math.max(52,x(profile.converted)))} y="19" textAnchor="middle" fill="#965107">내 환산 {fmt(profile.converted)}</text></g>}
        <text x={x(5)} y="246" textAnchor="middle">전교과 내신 등급</text>
      </svg>}
    </div>
    <aside><header><b>가까운 지원 사례</b><small>±0.5등급</small></header>
      {near.length ? near.map((row,i)=><button type="button" key={i} onClick={()=>onUniversity(row.universityNormalized || row.university)}>
        <span><b>{row.university}</b><small>{row.department || row.admissionType} · {fmt(row.overallGrade)}</small></span><em style={{color:caseOutcomeColors[caseOutcome(row)]}}>{caseOutcome(row)}</em>
      </button>) : <p>{profile?.converted==null?"학생을 연결해 비교하세요.":"현재 조건에 맞는 사례가 없습니다."}</p>}
    </aside>
  </section>;
}

function CaseHomeDashboard({rows=[],profile,onUniversity,onStudentTab}){
  const light=useLightCollege();
  const accepted=rows.filter(row=>row.finalResult==="합격").length;
  const rate=rows.length?accepted/rows.length*100:null;
  const grades=useMemo(()=>groupStats(rows.filter(x=>x.gradeBand&&x.gradeBand<=6),x=>`${x.gradeBand}등급대`).sort((a,b)=>parseFloat(a.label)-parseFloat(b.label)),[rows]);
  const types=useMemo(()=>groupStats(rows,x=>x.admissionType).slice(0,4),[rows]);
  const studentBand=profile?.converted!=null?`${Math.max(1,Math.floor(profile.converted))}등급대`:"";
  const top=useMemo(()=>{
    const byUni=new Map();
    rows.forEach(row=>{const key=row.universityNormalized||row.university;if(!key)return;if(!byUni.has(key))byUni.set(key,[]);byUni.get(key).push(row)});
    const list=Array.from(byUni,([label,items])=>{
      const near=profile?.converted!=null?items.filter(row=>row.overallGrade!=null&&Math.abs(row.overallGrade-profile.converted)<=0.5):items;
      const acceptedNear=near.filter(row=>row.finalResult==="합격");
      const cut=median(items.filter(row=>row.finalResult==="합격"&&row.overallGrade!=null).map(row=>row.overallGrade));
      return{label,near:near.length,accepted:acceptedNear.length,rate:near.length?acceptedNear.length/near.length*100:0,cut};
    }).filter(item=>item.near>0);
    return list.sort((a,b)=>b.accepted-a.accepted||b.near-a.near).slice(0,6);
  },[rows,profile?.converted]);
  return <div className="kdn-ch">
    <div className="kdn-ch-kpis">
      <div><small>지원 사례</small><b>{rows.length.toLocaleString()}</b></div>
      <div><small>합격 (최초+충원)</small><b className="ok">{accepted.toLocaleString()}</b></div>
      <div><small>합격률</small><b>{rate==null?"-":fmt(rate,1)}<em>%</em></b></div>
      <div className="me"><small>선택 학생 9등급 환산</small><b>{profile?.converted!=null?fmt(profile.converted):"학생 미선택"}</b></div>
    </div>
    {light && <CaseDistribution rows={rows} profile={profile} onUniversity={onUniversity}/>}
    <div className="kdn-ch-two">
      <section className="kdn-ch-card"><h4>등급대별 합격률</h4>{grades.map(row=><div key={row.label} className={`kdn-ch-bar${row.label===studentBand?" is-me":""}`}><b>{row.label}{row.label===studentBand&&<i>◀ 학생</i>}</b><span className="tr"><i style={{width:`${Math.max(2,row.rate||0)}%`}}/></span><em>{row.rate==null?"-":`${Math.round(row.rate)}%`}</em></div>)}</section>
      <section className="kdn-ch-card"><h4>전형별 결과</h4><div className="kdn-ch-tiles">{types.map(row=><div key={row.label}><small>{row.label}</small><b>{row.rate==null?"-":`${fmt(row.rate,1)}%`}</b><span>{row.total.toLocaleString()}건 · 합격 {row.accepted}</span></div>)}</div></section>
    </div>
    <section className="kdn-ch-card">
      <div className="kdn-ch-head"><h4>{profile?.name?`${profile.name} 학생과 비슷한 성적(±0.5)의 합격 사례 많은 대학`:"합격 사례 많은 대학"}</h4>{profile&&onStudentTab&&<button type="button" data-kdn-bare onClick={onStudentTab}>전체 보기 →</button>}</div>
      <div className="kdn-case-table-wrap"><table className="kdn-case-table kdn-gst"><thead><tr><th>대학</th>{profile&&<th>판정</th>}<th className="n">합격자 50%컷</th><th className="n">{profile?"유사 지원":"지원"}</th><th>합격 비율</th></tr></thead>
        <tbody>{top.map(item=>{const band=profile?applicationBand(profile.converted,item.cut):null;return <tr key={item.label} onClick={()=>onUniversity?.(item.label)} style={{cursor:"pointer"}}><td><b>{item.label}</b></td>{profile&&<td><span className="kdn-ch-band" style={{color:band.color,background:band.background,borderColor:band.border}}>{band.label}</span></td>}<td className="n">{fmt(item.cut)}</td><td className="n">{item.near}</td><td><span className="kdn-ch-rate"><i style={{width:`${Math.max(2,item.rate)}%`}}/></span> {Math.round(item.rate)}%</td></tr>})}</tbody></table></div>
    </section>
  </div>;
}

// 시안 C 오른쪽 상세: 고른 대학(또는 대학·모집단위)의 사례 · 요약 · 같은 대학 다른 학과.
function CaseQuickPanel({rows=[],selection,profile,onPick,onOpenFull}){
  const[view,setView]=useState("cases");
  const[page,setPage]=useState(1);
  useEffect(()=>{setPage(1);setView("cases")},[selection?.university,selection?.department]);
  const uniRows=useMemo(()=>rows.filter(row=>(row.universityNormalized||row.university)===selection?.university),[rows,selection?.university]);
  const scoped=selection?.department?uniRows.filter(row=>row.department===selection.department):uniRows;
  const accepted=scoped.filter(row=>row.finalResult==="합격");
  const cut=median(accepted.map(row=>row.overallGrade).filter(value=>value!=null));
  const sorted=[...scoped].sort((a,b)=>(Number(b.admissionYear)||0)-(Number(a.admissionYear)||0)||(a.overallGrade??9)-(b.overallGrade??9));
  const max=Math.max(1,Math.ceil(sorted.length/10));
  const verdicts=profile?.converted!=null?groupStats(scoped,row=>row.admissionType).filter(item=>item.median!=null).map(item=>({label:item.label,cut:item.median,band:applicationBand(profile.converted,item.median)})):[];
  return <section className="kdn-cq">
    <div className="kdn-cq-head"><div><h3>{selection.university}{selection.department?` · ${selection.department}`:""}</h3><small>지원 {scoped.length} · 합격 {accepted.length} · 합격자 50%컷 {fmt(cut)}</small></div>
      <div className="kdn-seg" role="group" aria-label="보기">{[["cases","사례"],["summary","요약"],["others",selection.department?"같은 대학 다른 학과":"모집단위"]].map(([key,label])=><button key={key} type="button" data-kdn-bare aria-pressed={view===key} onClick={()=>setView(key)}>{label}</button>)}</div></div>
    {view==="cases"&&<><div className="kdn-case-table-wrap"><table className="kdn-case-table kdn-gst ac-quick"><thead><tr><th>연도</th>{!selection.department&&<th>모집단위</th>}<th>전형</th><th className="n">전교과</th><th className="n">대학 환산</th><th>결과</th><th>등록</th></tr></thead>
      <tbody>{sorted.slice((page-1)*10,page*10).map(row=><tr key={row.caseId}><td>{caseYearLabel(row)}</td>{!selection.department&&<td><b>{row.department}</b></td>}<td>{row.detailType||row.admissionType}</td><td data-label="전교과" className="n"><b>{fmt(row.overallGrade)}</b></td><td data-label="대학 환산" className="n">{fmt(row.universityGrade)}</td><td data-label="결과"><span style={{...styles.badge,...resultStyle(row.finalResultDetail)}}>{row.finalResultDetail}</span></td><td data-label="등록">{registrationDisplay(row).label}</td></tr>)}</tbody></table></div>
      {max>1&&<div className="kdn-cq-pager"><button type="button" data-kdn-bare disabled={page<=1} onClick={()=>setPage(page-1)}>‹</button><span>{page} / {max}</span><button type="button" data-kdn-bare disabled={page>=max} onClick={()=>setPage(page+1)}>›</button></div>}</>}
    {view==="summary"&&<GroupStatTable rows={groupStats(scoped,row=>row.detailType||row.admissionType)} label="전형"/>}
    {view==="others"&&<div className="kdn-cq-others">{groupStats(uniRows,row=>row.department).map(item=><button key={item.label} type="button" data-kdn-bare className={item.label===selection.department?"is-on":""} onClick={()=>onPick(selection.university,item.label)}><b>{item.label}</b><span>지원 {item.total} · 합격 {item.accepted} · 50%컷 {fmt(item.median)}</span></button>)}</div>}
    {verdicts.length>0&&<p className="kdn-cq-verdict"><b>{profile.name}({fmt(profile.converted)})</b> 기준: {verdicts.map((item,index)=><span key={item.label}>{index?", ":""}{item.label} 합격자 {fmt(item.cut)} → <strong style={{color:item.band.color}}>{item.band.label}</strong></span>)}</p>}
    <div className="kdn-cq-foot"><button type="button" data-kdn-bare onClick={onOpenFull}>대학·전형별 전체 분석 열기 ›</button></div>
  </section>;
}

function CaseSpotlight({cases,filtered,onUniversity,onDepartment,onTab,tab,tabItems,profile,selection,onSelect}){
  const[text,setText]=useState("");
  const deferred=useDeferredValue(text);
  const index=useMemo(()=>{
    const unis=new Map(),deps=new Map();
    cases.forEach(row=>{
      const uni=row.universityNormalized||row.university;if(!uni)return;
      const u=unis.get(uni)||{label:uni,total:0,accepted:0};u.total+=1;if(row.finalResult==="합격")u.accepted+=1;unis.set(uni,u);
      if(row.department){const key=`${uni}|${row.department}`;const d=deps.get(key)||{university:uni,department:row.department,total:0,accepted:0};d.total+=1;if(row.finalResult==="합격")d.accepted+=1;deps.set(key,d)}
    });
    return{unis:[...unis.values()].map(item=>({...item,key:normalizeSearchText(item.label)})),deps:[...deps.values()].map(item=>({...item,key:normalizeSearchText(`${item.university} ${item.department}`)}))};
  },[cases]);
  const needle=normalizeSearchText(deferred.trim());
  const terms=deferred.trim().split(/\s+/).map(normalizeSearchText).filter(Boolean);
  const hit=key=>terms.every(term=>key.includes(term));
  const anyHit=key=>terms.some(term=>key.includes(term));
  const strictUnis=needle?index.unis.filter(item=>hit(item.key)):[];
  // "한양 간호"처럼 대학+학과를 함께 쓰면 대학 목록은 단어 하나만 맞아도 보여 줍니다.
  const unis=(strictUnis.length?strictUnis:needle?index.unis.filter(item=>anyHit(item.key)):[]).sort((a,b)=>b.total-a.total).slice(0,6);
  const deps=needle?index.deps.filter(item=>hit(item.key)).sort((a,b)=>b.total-a.total).slice(0,8):[];
  const top=useMemo(()=>[...index.unis].sort((a,b)=>b.total-a.total).slice(0,8),[index]);
  const pick=()=>{if(unis[0])onSelect({university:unis[0].label,department:""});else if(deps[0])onSelect({university:deps[0].university,department:deps[0].department})};
  const accepted=filtered.filter(row=>row.finalResult==="합격").length;
  return <section className="kdn-case-c-hero">
    <div className="kdn-case-c-copy"><span>광덕고 대입 결과 · 2024–2026</span><h2>대학·학과 이름으로 바로 찾기</h2><small>{filtered.length.toLocaleString()}건 · 합격 {accepted.toLocaleString()} · {index.unis.length.toLocaleString()}개 대학</small></div>
    <label className="kdn-case-c-search"><Search size={20}/><input aria-label="대입 결과 대학·학과 검색" value={text} onChange={event=>setText(event.target.value)} onKeyDown={event=>{if(event.key==="Enter"){event.preventDefault();pick()}}} placeholder="예: 한양대 간호, 인천대, 경영학과"/>{text&&<button type="button" data-kdn-bare onClick={()=>setText("")} aria-label="검색어 지우기">×</button>}</label>
    {needle?<div className="kdn-case-c-results">
      <div><small>대학 {unis.length}</small>{unis.length?unis.map(item=><button key={item.label} type="button" data-kdn-bare className={selection?.university===item.label&&!selection?.department?"is-on":""} onClick={()=>onSelect({university:item.label,department:""})}><b>{item.label}</b><span>지원 {item.total} · 합격 {item.accepted}</span></button>):<em>일치하는 대학 없음</em>}</div>
      <div><small>모집단위 {deps.length}</small>{deps.length?deps.map(item=><button key={`${item.university}|${item.department}`} type="button" data-kdn-bare className={selection?.university===item.university&&selection?.department===item.department?"is-on":""} onClick={()=>onSelect({university:item.university,department:item.department})}><b>{item.department}</b><span>{item.university} · 지원 {item.total} · 합격 {item.accepted}</span></button>):<em>일치하는 모집단위 없음</em>}</div>
    </div>:<div className="kdn-case-c-chips"><small>지원 많은 대학</small>{top.map(item=><button key={item.label} type="button" data-kdn-bare onClick={()=>onSelect({university:item.label,department:""})}>{item.label}</button>)}</div>}
    <div className="kdn-case-c-tabs">{tabItems.map(([key,label])=><button key={key} type="button" data-kdn-bare className={tab===key?"is-on":""} aria-pressed={tab===key} onClick={()=>onTab(key)}>{label}</button>)}</div>
  </section>;
}
export function AdmissionCaseAnalytics({onOpenData,gdb,roster={},currentGrade="2",selectedStudentSid,onSelectedStudentSidChange,selectedStudentQuery,onSelectedStudentQueryChange,favorites=[],onToggleFavorite,onOpenAdmission,onOpenSusiNavi,onAddSupportPlan,onOpenSupportPlan,focusUniversity="",focusDepartment="",focusAdmissionType="",onBackToConsultation,onClearFocus}){
  const compactCollege=useLightCollege();
  const cases=useMemo(()=>prepareAdmissionCaseRows(gdb?.admissionCases||[]),[gdb?.admissionCases]);
  const[tab,setTab]=useState(()=>isNewUi()&&readCaseLayout()==="dashboard"?"home":"student");
  const[quickSel,setQuickSel]=useState(null);
  const caseRootRef=useRef(null);
  const[caseLayout,setCaseLayoutState]=useState(readCaseLayout);
  const[wizardStep,setWizardStep]=useState("student");
  const setCaseLayout=value=>{
    if(value===caseLayout)return;
    setCaseLayoutState(value);
    if(value==="wizard")setWizardStep("student");
    if(value==="dashboard"&&tab==="student")setTab("home");
    if(value!=="dashboard"&&tab==="home")setTab("student");
    try{localStorage.setItem(CASE_LAYOUT_KEY,value)}catch{/* 현재 화면만 전환 */}
  };
  const[studentUniversity,setStudentUniversity]=useState("");
  const[universitySelection,setUniversitySelection]=useState("");
  const[searchFocus,setSearchFocus]=useState({university:"",department:"",admissionType:""});
  const[navDepth,setNavDepth]=useState(0);
  const[localSid,setLocalSid]=useState("");
  const[localQuery,setLocalQuery]=useState("");
  const sid=selectedStudentSid!==undefined?selectedStudentSid:localSid;
  const query=selectedStudentQuery!==undefined?selectedStudentQuery:localQuery;
  const setSid=value=>selectedStudentSid!==undefined?onSelectedStudentSidChange?.(value):setLocalSid(value);
  const setQuery=value=>selectedStudentQuery!==undefined?onSelectedStudentQueryChange?.(value):setLocalQuery(value);
  const {method:caseConversionMethod,group:statisticalGroup}=useConversionPreference();
  // 사례 화면에서는 기존 계산식으로도 특정 교과 조합만 비교할 수 있다.
  const [legacyGroup,setLegacyGroup]=useState("전교과");
  const caseConversionGroup=caseConversionMethod==="statistical"?statisticalGroup:legacyGroup;
  const setCaseConversionMethod=method=>selectConversion(method);
  const setCaseConversionGroup=group=>caseConversionMethod==="statistical"?selectConversion("statistical",group):setLegacyGroup(group);
  const[caseBetaData,setCaseBetaData]=useState(null);
  const[caseBetaStatus,setCaseBetaStatus]=useState("idle");
  const needsCaseBeta=!!sid&&caseConversionMethod==="statistical";
  useEffect(()=>{
    if(!needsCaseBeta)return;
    let alive=true;
    setCaseBetaStatus("loading");
    loadSusiNaviBetaData().then(data=>{if(!alive)return;setCaseBetaData(data||null);setCaseBetaStatus(data?.conversions?.length?"ready":"missing")}).catch(()=>{if(alive){setCaseBetaData(null);setCaseBetaStatus("error")}});
    return()=>{alive=false};
  },[needsCaseBeta]);
  const profile=useMemo(()=>studentProfile(sid,roster,gdb,currentGrade,caseConversionMethod,caseConversionGroup,caseBetaData),[sid,roster,gdb,currentGrade,caseConversionMethod,caseConversionGroup,caseBetaData]);
  const[filters,setFilters]=useState(emptyCaseFilters);
  const deferredFilters=useDeferredValue(filters);
  const activeFilters=tab==="search"?filters:deferredFilters;
  const filtered=useMemo(()=>applyFilters(cases,activeFilters,profile),[cases,activeFilters,profile?.converted]);
  // 학생 성적 기준 대학 카드는 각 사례 행이 아니라 화면에 표시되는 대학 합격자 전교과 50%컷으로 지원구간을 판정합니다.
  // 학생 탭에서는 지원구간만 제외한 원자료로 대학별 컷을 만든 뒤 카드 단위로 다시 필터링합니다.
  const studentFiltered=useMemo(()=>applyFilters(cases,{...deferredFilters,bands:[]},profile),[cases,deferredFilters,profile?.converted]);
  const caseHistorySessionRef=useRef(`kd-admission-cases-${Date.now()}-${Math.random().toString(36).slice(2,8)}`);
  const currentView=useRef({tab:"student",studentUniversity:"",universitySelection:"",searchFocus:{university:"",department:"",admissionType:""},filters:emptyCaseFilters()});
  const viewSnapshot=()=>({tab,studentUniversity,universitySelection,searchFocus,filters});
  const applyView=view=>{setTab(view?.tab||"student");setStudentUniversity(view?.studentUniversity||"");setUniversitySelection(view?.universitySelection||"");setSearchFocus(view?.searchFocus||{university:"",department:"",admissionType:""});setFilters(view?.filters||emptyCaseFilters())};
  useEffect(()=>{currentView.current=viewSnapshot()},[tab,studentUniversity,universitySelection,searchFocus,filters]);
  useEffect(()=>{
    if(typeof window==="undefined")return undefined;
    const session=caseHistorySessionRef.current;
    const initial=viewSnapshot();
    window.history.replaceState({...window.history.state,kdAdmissionCaseSession:session,kdAdmissionCaseDepth:0,kdAdmissionCaseView:initial},"");
    setNavDepth(0);
    const handler=event=>{const state=event.state||{};if(state.kdAdmissionCaseSession!==session||!state.kdAdmissionCaseView)return;setNavDepth(Math.max(0,Number(state.kdAdmissionCaseDepth||0)));applyView(state.kdAdmissionCaseView)};
    window.addEventListener("popstate",handler);
    return()=>window.removeEventListener("popstate",handler);
  },[]);
  useEffect(()=>{setStudentUniversity("");setFilters(emptyCaseFilters())},[sid]);
  const navigate=view=>{
    const next={...currentView.current,...view};
    if(JSON.stringify(next)===JSON.stringify(currentView.current))return;
    const nextDepth=navDepth+1;
    if(typeof window!=="undefined")window.history.pushState({...window.history.state,kdAdmissionCaseSession:caseHistorySessionRef.current,kdAdmissionCaseDepth:nextDepth,kdAdmissionCaseView:next},"");
    setNavDepth(nextDepth);applyView(next);
  };
  const goBack=()=>{if(typeof window!=="undefined"&&navDepth>0)window.history.back();else applyView({...currentView.current,tab:"student",studentUniversity:"",universitySelection:"",searchFocus:{university:"",department:"",admissionType:""},filters:emptyCaseFilters()})};
  useEffect(()=>{
    if(!focusUniversity)return;
    const base=String(focusUniversity).trim();
    const next=focusDepartment||focusAdmissionType
      ?{tab:"search",studentUniversity:"",universitySelection:"",searchFocus:{university:base,department:focusDepartment||"",admissionType:focusAdmissionType||""},filters:emptyCaseFilters()}
      :{tab:"university",studentUniversity:"",universitySelection:base.replace(/\([^)]*\)|\[[^\]]*\]/g,"").trim(),searchFocus:{university:"",department:"",admissionType:""},filters:emptyCaseFilters()};
    applyView(next);
    setWizardStep("result");
    currentView.current=next;
    if(typeof window!=="undefined")window.history.replaceState({...window.history.state,kdAdmissionCaseSession:caseHistorySessionRef.current,kdAdmissionCaseDepth:0,kdAdmissionCaseView:next},"");
    setNavDepth(0);
    // 다른 화면의 '광덕고 사례'로 들어오면 조건 패널이 아니라 연결된 결과부터 보이게 합니다.
    if(typeof window!=="undefined")window.setTimeout(()=>{const el=caseRootRef.current?.querySelector(".admission-internal-nav");if(el)el.scrollIntoView({behavior:"smooth",block:"start"})},350);
  },[focusUniversity,focusDepartment,focusAdmissionType]);
  if(!cases.length&&isNewUi())return <StartPanel tool="admissionCases" title="광덕고 대입 결과" icon={GraduationCap} tone="violet" headline="대입 사례 자료가 아직 없어요" text={onOpenData?"":"관리자가 성적 데이터에 대입 사례 엑셀을 올리면 열려요."} steps={["대입 사례 엑셀 올리기","대학·전형별 합격 사례 보기","학생 내신과 비교하기"]}>
    {onOpenData&&<button type="button" className="go" onClick={()=>onOpenData("grades")}><Upload size={16}/> 대입 사례 올리기</button>}
  </StartPanel>;
  if(!cases.length)return <Empty title="아직 저장된 대입 사례 데이터가 없습니다." text="관리자 → 성적 데이터 → 2024–2026 대입 사례 데이터에서 엑셀을 업로드하세요."/>;
  const tabLabel={home:"대시보드",student:"학생 맞춤 분석",overview:"전체 현황",university:"대학·전형별",dimension:"등급·지역별",search:"사례 검색"}[tab]||"대입 결과";
  const breadcrumb=["광덕고 대입 결과",tabLabel,studentUniversity||universitySelection||searchFocus.university,searchFocus.department].filter(Boolean).join("  ›  ");
  const selectTab=key=>navigate({tab:key,studentUniversity:"",universitySelection:key==="university"?universitySelection:"",searchFocus:key==="search"?searchFocus:{university:"",department:"",admissionType:""}});
  const navBlock=(navDepth>0||onBackToConsultation||focusUniversity)&&<div className="admission-internal-nav"><div style={{display:"flex",gap:7,alignItems:"center",flexWrap:"wrap"}}>{navDepth>0&&<button type="button" onClick={goBack}><ArrowLeft size={14}/>이전 화면</button>}{onBackToConsultation&&<button type="button" onClick={onBackToConsultation}><ArrowLeft size={14}/>상담·관심 대학으로</button>}<span>{breadcrumb}</span></div>{focusUniversity&&tab!=="search"&&<span>연결 대학 <b>{focusUniversity}</b> <button type="button" className="admission-clear-button" style={{marginLeft:6}} onClick={()=>{setUniversitySelection("");onClearFocus?.()}}>연결 필터 해제</button></span>}</div>;
  const studentBlock=isNewUi()?<CaseStudentBar profile={profile} query={query} onQuery={setQuery} onSelect={setSid} roster={roster} method={caseConversionMethod} onMethodChange={setCaseConversionMethod} group={caseConversionGroup} onGroupChange={setCaseConversionGroup} status={caseBetaStatus}/>:<>
    <StudentConnector profile={profile} query={query} onQuery={setQuery} onSelect={setSid} roster={roster}/>
    <CaseConversionPanel profile={profile} method={caseConversionMethod} onMethodChange={setCaseConversionMethod} group={caseConversionGroup} onGroupChange={setCaseConversionGroup} status={caseBetaStatus}/>
    </>;
  const tabItems=[["student","학생 맞춤 분석"],["overview","전체 현황"],["university","대학·전형별"],["dimension","등급·지역별"],["search","사례 검색"]];
  const tabsBlock=<div className="kdn-case-tabs" style={styles.tabs}>{[["student","학생 맞춤 분석"],["overview","전체 현황"],["university","대학·전형별"],["dimension","등급·지역별"],["search","사례 검색"]].map(([key,label])=><button key={key} onClick={()=>selectTab(key)} aria-pressed={tab===key} style={{...styles.tab,...(tab===key?styles.tabActive:{})}}>{label}</button>)}</div>;
  const filterBlock=<><FilterPanel cases={cases} filters={filters} setFilters={setFilters} filteredCount={filtered.length} profile={profile}/><div className={isNewUi()?"kdn-hide-new":undefined} style={styles.filteredCount}><Filter size={13}/>전체 {cases.length.toLocaleString()}건 중 현재 조건에 해당하는 사례 <b>{filtered.length.toLocaleString()}건</b></div>{tab!=="search"&&filtered.length===0&&<div style={{display:"flex",alignItems:"center",gap:9,padding:"12px 14px",borderRadius:11,background:"#fff4ed",border:"1px solid #f1cfb7",color:"#8a4f25",fontSize:12}}><AlertTriangle size={16}/><span>조건에 해당하는 사례가 없습니다. 상단의 <b>전체 초기화</b>를 누르거나 선택 범위를 넓혀보세요.</span></div>}</>;
  const contentBlock=<>{tab==="home"&&<CaseHomeDashboard rows={filtered} profile={profile} onUniversity={label=>navigate({tab:"university",studentUniversity:"",universitySelection:label,searchFocus:{university:"",department:"",admissionType:""}})} onStudentTab={()=>selectTab("student")}/>}{tab!=="student"&&tab!=="home"&&!isNewUi()&&<ResultQuickFilters filters={filters} setFilters={setFilters} profile={profile}/>}{tab==="student"&&<StudentMatch rows={studentFiltered} profile={profile} favorites={favorites} onToggleFavorite={onToggleFavorite} onOpenAdmission={onOpenAdmission} onOpenSusiNavi={onOpenSusiNavi} onAddSupportPlan={onAddSupportPlan} onOpenSupportPlan={onOpenSupportPlan} admissionRows={gdb?.admissionRows||[]} selectedUniversity={studentUniversity} onSelectUniversity={value=>value?navigate({tab:"student",studentUniversity:value}):setStudentUniversity("")} onBackUniversity={goBack} onOpenDepartmentCases={(university,department,admissionType)=>navigate({tab:"search",studentUniversity:"",universitySelection:"",searchFocus:{university,department,admissionType},filters:emptyCaseFilters()})} quickFilters={isNewUi()?null:<ResultQuickFilters filters={filters} setFilters={setFilters} profile={profile}/>} supportBands={filters.bands||[]}/>} {tab==="overview"&&<Overview rows={filtered}/>} {tab==="university"&&<UniversityAnalysis rows={filtered} focusUniversity={focusUniversity} selectedUniversity={universitySelection} onSelectedUniversityChange={setUniversitySelection} onOpenSusiNavi={onOpenSusiNavi} onAddSupportPlan={onAddSupportPlan} onOpenSupportPlan={onOpenSupportPlan} onOpenDepartmentCases={(university,department,admissionType)=>navigate({tab:"search",studentUniversity:"",universitySelection:"",searchFocus:{university,department,admissionType},filters:emptyCaseFilters()})}/>} {tab==="dimension"&&<DimensionAnalysis rows={filtered}/>} {tab==="search"&&<CaseSearch rows={filtered} comparisonRows={cases} desk={compactCollege} profile={profile} favorites={favorites} onToggleFavorite={onToggleFavorite} onOpenSusiNavi={onOpenSusiNavi} onAddSupportPlan={onAddSupportPlan} onOpenSupportPlan={onOpenSupportPlan} focusUniversity={searchFocus.university||focusUniversity} focusDepartment={searchFocus.department||focusDepartment} focusAdmissionType={searchFocus.admissionType||focusAdmissionType} commonFilters={filters} onResetFilters={()=>setFilters(emptyCaseFilters())} onClearLinkedFocus={()=>{setSearchFocus({university:"",department:"",admissionType:""});onClearFocus?.()}}/>}</>;
  const newUi=isNewUi();
  const layout=newUi?caseLayout:"classic";
  const hero=<>{newUi&&<CaseHero cases={cases} filtered={filtered}/>}
    <div className={isNewUi()?"kdn-hide-new":undefined} style={styles.hero}><div><small>광덕고 상담 지원 자료</small><h2>2024–2026 광덕고 대입 결과</h2><p>과거 졸업생의 통합 지원 사례를 등급·지역·전형별로 분석합니다. 학생 수가 아니라 지원 사례 수입니다.</p></div><div style={styles.heroMeta}><b>{cases.length.toLocaleString()}</b><span>통합 지원 사례</span></div></div></>;
  const linkedSearch=newUi&&tab==="search"&&Boolean(searchFocus.university||focusUniversity);
  const switcher=newUi&&<CaseLayoutSwitch value={caseLayout} onChange={setCaseLayout}/>;
  if(layout==="dashboard" && compactCollege){
    const active=caseFilterLabels(filters);
    return <div ref={caseRootRef} className="admission-case-ui kdn-case-layout-a ac-cases" style={styles.page}>
      <style>{CSS}</style>
      <div className="ac-heading no-print">
        <h2><ToolMark tool="admissionCases"/>광덕고 대입 결과</h2><small>2024–2026</small>
        {navBlock}
        {switcher}
      </div>
      <div className="ac-navigation no-print">
        <select className="ac-route" aria-label="대입 결과 메뉴" value={tab} onChange={event=>selectTab(event.target.value)}>
          {[["home","대시보드"],...tabItems].map(([key,label])=><option key={key} value={key}>{label}</option>)}
        </select>
        <nav aria-label="광덕고 대입 결과">
          {[["home","대시보드"],...tabItems].map(([key,label])=><button key={key} type="button" data-kdn-bare aria-pressed={tab===key} onClick={()=>selectTab(key)}>{label}</button>)}
        </nav>
        <details className="ac-filter">
          <summary><Filter size={15}/>{profile?.name?"학생·환산":"학생 연결"} · 공통 필터{active.length>0 && <b>{active.length}</b>}<ChevronDown size={14}/></summary>
          <div>{studentBlock}{filterBlock}</div>
        </details>
      </div>
      {active.length>0 && <div className="ac-active no-print"><b>필터 적용 {filtered.length.toLocaleString()} / 전체 {cases.length.toLocaleString()}건</b>
        {active.map((item,i)=><span key={i}>{item}</span>)}<button type="button" onClick={()=>setFilters(emptyCaseFilters())}>필터 초기화</button></div>}
      <div className="kdn-case-a-main">{contentBlock}</div>
    </div>;
  }
  if(layout==="dashboard")return <div ref={caseRootRef} className="admission-case-ui kdn-case-layout-a" style={styles.page}><style>{CSS}</style>
    {switcher}
    <div className="kdn-case-a-grid">
      <aside className="kdn-case-a-side">
        <div className="kdn-case-a-brand"><small>2024–2026 지원 사례</small><b>광덕고 대입 결과</b><span>{cases.length.toLocaleString()}건 · {new Set(cases.map(row=>row.universityNormalized||row.university)).size.toLocaleString()}개 대학</span></div>
        <nav className="kdn-case-a-nav">{[["home","대시보드"],...tabItems].map(([key,label])=><button key={key} type="button" data-kdn-bare className={tab===key?"is-on":""} aria-pressed={tab===key} onClick={()=>selectTab(key)}><span>{label}</span><ChevronRight size={15}/></button>)}</nav>
        <CaseConditionSummary filters={filters} filteredCount={filtered.length} total={cases.length} profile={profile} onReset={()=>setFilters(emptyCaseFilters())}/>
      </aside>
      <main className="kdn-case-a-main">{navBlock}{(linkedSearch || compactCollege)?<details className="kdn-case-c-more kdn-case-linked-more"><summary>학생 연결 · 공통 필터 <span>{profile?.name?`${profile.name} 연결됨`:"학생 미선택"} · 공통 {filtered.length.toLocaleString()}건</span></summary><div className="kdn-case-c-more-body">{studentBlock}{filterBlock}</div></details>:<>{studentBlock}{filterBlock}</>}{contentBlock}</main>
    </div>
  </div>;
  if(layout==="wizard"){
    // 시안 B: 학생 → 조건 → 대학 고르기 → 대학 상세. 3·4단계는 학생이 있으면 학생 맞춤 분석(판정 표), 없으면 대학·전형별 표를 씁니다.
    const pickTab=profile?.name?"student":"university";
    const detailOpen=Boolean(studentUniversity||universitySelection);
    const current=wizardStep==="result"?(detailOpen?"detail":"pick"):wizardStep;
    const conditionText=[...(filters.fields||[]),...(filters.admissionGroups||[]),...(filters.regions||[])].join(" · ")||"전체 사례";
    const steps=[["student","학생",profile?.name?`${profile.sid} ${profile.name} · 9환산 ${fmt(profile.converted)}`:"선택 안 함 (건너뛰기 가능)"],["filter","조건",`${conditionText} · ${filtered.length.toLocaleString()}건`],["pick","대학 고르기",profile?.name?"판정·50%컷으로 비교":"지원 많은 순으로 비교"],["detail","대학 상세",detailOpen?(studentUniversity||universitySelection):"대학을 먼저 고르세요"]];
    const goStep=key=>{if(key==="student"||key==="filter"){setWizardStep(key);return}if(key==="pick"){setWizardStep("result");navigate({tab:pickTab,studentUniversity:"",universitySelection:"",searchFocus:{university:"",department:"",admissionType:""}});return}if(detailOpen)setWizardStep("result")};
    const guide={student:"상담할 학생을 고르면 성적과 비슷한 사례·지원 구간 판정이 함께 표시됩니다. 학생 없이 전체 사례를 볼 수도 있습니다.",filter:"필요한 조건만 고르세요. 아무것도 고르지 않으면 전체 사례로 분석합니다.",pick:"표에서 대학 한 곳을 고르면 4단계에서 모집단위·전형별 사례를 봅니다.",detail:"모집단위·전형별 사례와 합격자 내신을 확인하고, 관심 대학·수시 지원 구성에 담을 수 있습니다."}[current];
    return <div ref={caseRootRef} className="admission-case-ui kdn-case-layout-b" style={styles.page}><style>{CSS}</style>
      <div className="kdn-case-b-top"><div><small>2024–2026 지원 사례 {cases.length.toLocaleString()}건</small><h2>광덕고 대입 결과</h2></div>{switcher}</div>
      <StepTabs value={current} onChange={goStep} items={steps} blocked={detailOpen ? [] : ["detail"]}/>
      <div className={`kdn-case-b-body${current==="pick"||current==="detail"?" is-wide":""}`}>
        <div className="kdn-case-b-main">
          {current==="student"&&<section className="kdn-case-b-step">{studentBlock}<div className="kdn-case-b-next"><button type="button" className="ghost" onClick={()=>setWizardStep("filter")}>학생 없이 건너뛰기</button><button type="button" onClick={()=>setWizardStep("filter")}>다음: 조건 정하기 ›</button></div></section>}
          {current==="filter"&&<section className="kdn-case-b-step">{filterBlock}<div className="kdn-case-b-next"><button type="button" className="ghost" onClick={()=>setWizardStep("student")}>‹ 이전: 학생</button><button type="button" onClick={()=>goStep("pick")}>다음: 대학 고르기 ({filtered.length.toLocaleString()}건) ›</button></div></section>}
          {(current==="pick"||current==="detail")&&<section className="kdn-case-b-step is-result">{navBlock}{contentBlock}<div className="kdn-case-b-next"><button type="button" className="ghost" onClick={()=>current==="detail"?goStep("pick"):setWizardStep("filter")}>{current==="detail"?"‹ 이전: 대학 고르기":"‹ 이전: 조건"}</button></div></section>}
        </div>
        <aside className="kdn-case-b-side">
          <div className="kdn-case-b-tip"><small>이 단계에서 하는 일</small><b>{guide}</b></div>
          <div className="kdn-case-b-sel"><b>선택한 조건</b><p><span>학생</span>{profile?.name?`${profile.name} (${fmt(profile.converted)})`:"없음"}</p><p><span>계열</span>{(filters.fields||[]).join("·")||"전체"}</p><p><span>전형</span>{(filters.admissionGroups||[]).join("·")||"전체"}</p><p><span>지역</span>{(filters.regions||[]).join("·")||"전체"}</p><p><span>사례</span>{filtered.length.toLocaleString()}건</p>{current!=="filter"&&<button type="button" data-kdn-bare onClick={()=>setWizardStep("filter")}>2단계로 돌아가 바꾸기</button>}</div>
        </aside>
      </div>
    </div>;
  }
  if(layout==="search")return <div ref={caseRootRef} className="admission-case-ui kdn-case-layout-c" style={styles.page}><style>{CSS}</style>
    {switcher}
    <CaseSpotlight cases={cases} filtered={filtered} profile={profile} selection={quickSel} onSelect={sel=>setQuickSel(sel)} onUniversity={label=>navigate({tab:"university",studentUniversity:"",universitySelection:label,searchFocus:{university:"",department:"",admissionType:""}})} onDepartment={(university,department)=>navigate({tab:"search",studentUniversity:"",universitySelection:"",searchFocus:{university,department,admissionType:""}})} onTab={key=>{setQuickSel(null);selectTab(key)}} tab={quickSel?"":tab} tabItems={tabItems}/>
    <details className="kdn-case-c-more"><summary>학생 연결 · 환산 기준 · 계열·전형·지역 조건 <span>{profile?.name?`${profile.name} 연결됨`:"학생 미선택"} · 공통 {filtered.length.toLocaleString()}건</span></summary><div className="kdn-case-c-more-body">{studentBlock}{filterBlock}</div></details>
    {quickSel?<CaseQuickPanel rows={filtered} selection={quickSel} profile={profile} onPick={(university,department)=>setQuickSel({university,department})} onOpenFull={()=>{const sel=quickSel;setQuickSel(null);if(sel.department)navigate({tab:"search",studentUniversity:"",universitySelection:"",searchFocus:{university:sel.university,department:sel.department,admissionType:""}});else navigate({tab:"university",studentUniversity:"",universitySelection:sel.university,searchFocus:{university:"",department:"",admissionType:""}})}}/>:<>{navBlock}{contentBlock}</>}
  </div>;
  return <div ref={caseRootRef} className="admission-case-ui" style={styles.page}><style>{CSS}</style>
    {hero}
    {navBlock}
    {studentBlock}
    {tabsBlock}
    {filterBlock}
    {contentBlock}
  </div>;
}

function QualityCards({cases}){const summary=summarizeAdmissionCases(cases);const rows=[["연도 미입력",cases.filter(x=>x.admissionYear==null).length],["등록 여부 미입력",summary.registrationUnknown],["대학 환산등급 미입력",summary.universityGradeMissing],["수능 평균 미입력",summary.csatMissing],["전교과 미입력",cases.filter(x=>x.overallGrade==null).length]];return <div style={styles.qualityGrid}>{rows.map(([label,value])=><div key={label}><b>{value.toLocaleString()}</b><span>{label}</span></div>)}</div>}
export function AdmissionCaseAdmin({gdb,persistGrades,showToast,roster={},currentGrade="2"}){const[subtab,setSubtab]=useState("upload");const[preview,setPreview]=useState(null);const[source,setSource]=useState(null);const[loading,setLoading]=useState(false);const[saving,setSaving]=useState(false);const readFile=async file=>{setLoading(true);try{const XLSX=await import("xlsx");const workbook=XLSX.read(await file.arrayBuffer(),{type:"array",cellDates:true});const sheetName=workbook.SheetNames.find(name=>String(name).trim()==="작업용")||workbook.SheetNames.find(name=>/작업|원본|data/i.test(name));if(!sheetName)throw new Error("'작업용' 원본 시트를 찾지 못했습니다.");const rows=XLSX.utils.sheet_to_json(workbook.Sheets[sheetName],{header:1,defval:null,raw:true});const meta={sourceId:`admission_${Date.now().toString(36)}`,label:"2024~2026 통합",periodLabel:"2024~2026 통합",fileName:file.name,importedAt:new Date().toISOString(),sheetName,hasYearColumn:false};const cases=parseAdmissionCaseRows(rows,meta);if(!cases.length)throw new Error("지원 사례를 인식하지 못했습니다.");setPreview(cases);setSource({...meta,rowCount:cases.length})}catch(error){showToast?.(`대입 사례 파일을 읽지 못했습니다. (${error?.message||error})`,"error")}finally{setLoading(false)}};const save=async()=>{if(!preview||!source)return;setSaving(true);const ok=await persistGrades({admissionCaseSources:[{...source,updatedAt:new Date().toISOString()}],admissionCases:preview});setSaving(false);if(ok){showToast?.(`${preview.length.toLocaleString()}건의 대입 지원 사례를 저장했습니다.`,"success");setPreview(null);setSource(null);setSubtab("analytics")}};const clear=async()=>{if(!window.confirm("저장된 대입 사례 데이터를 모두 삭제할까요?"))return;const ok=await persistGrades({admissionCaseSources:[],admissionCases:[]});if(ok)showToast?.("대입 사례 데이터를 삭제했습니다.","success")};const stored=gdb.admissionCases||[];const sources=gdb.admissionCaseSources||[];return <div className="admission-case-ui" style={{display:"grid",gap:14}}><style>{CSS}</style><div style={styles.adminTabs}>{[["upload","파일 업로드·반영"],["analytics","데이터 현황·사례 탐색"],["history","업로드 이력"]].map(([key,label])=><button key={key} onClick={()=>setSubtab(key)} style={{...styles.adminTab,...(subtab===key?styles.adminTabActive:{})}}>{label}</button>)}</div>{subtab==="upload"&&<div style={{display:"grid",gap:14}}><div style={styles.uploadBox}><FileSpreadsheet size={30}/><div><b>2024–2026 대입 통계 엑셀 업로드</b><span>XLSX·XLSM 파일의 숨김 ‘작업용’ 시트를 자동 인식합니다.</span></div><label style={styles.fileButton}>{loading?<Loader2 size={15} className="spin"/>:<Upload size={15}/>} {loading?"파일 분석 중":"엑셀 파일 선택"}<input hidden type="file" accept=".xlsx,.xlsm,.xls" disabled={loading} onChange={e=>e.target.files?.[0]&&readFile(e.target.files[0])}/></label></div>{preview&&<><div style={styles.previewHeader}><div><b>{source.fileName}</b><span>{source.sheetName} 시트 · {preview.length.toLocaleString()}건 인식</span></div><em>연도 열 없음 · 2024~2026 통합 저장</em></div><SummaryCards rows={preview}/><Section title="데이터 품질 검사" description="빈값을 임의로 합격·미등록으로 변환하지 않습니다."><QualityCards cases={preview}/></Section><div style={styles.actions}><button style={styles.primaryButton} disabled={saving} onClick={save}>{saving?<Loader2 size={15} className="spin"/>:<Save size={15}/>}최종 반영</button><button style={styles.secondaryButton} onClick={()=>{setPreview(null);setSource(null)}}>취소</button></div></>}{!preview&&stored.length>0&&<div style={styles.savedNotice}><CheckCircle2 size={18}/><div><b>현재 {stored.length.toLocaleString()}건이 저장되어 있습니다.</b><span>새 파일을 반영하면 기존 통합 자료를 교체합니다.</span></div><button style={styles.dangerButton} onClick={clear}><Trash2 size={13}/>전체 삭제</button></div>}</div>}{subtab==="analytics"&&<AdmissionCaseAnalytics gdb={gdb} roster={roster} currentGrade={currentGrade}/>} {subtab==="history"&&<Section title="업로드 이력">{sources.length?<Table><thead><tr><th>자료명</th><th>원본 파일</th><th>원본 시트</th><th>사례 수</th><th>업로드 시각</th></tr></thead><tbody>{sources.map(item=><tr key={item.sourceId}><td>{item.label}</td><td>{item.fileName}</td><td>{item.sheetName}</td><td>{Number(item.rowCount||0).toLocaleString()}</td><td>{item.importedAt?new Date(item.importedAt).toLocaleString("ko-KR"):"-"}</td></tr>)}</tbody></Table>:<Empty title="업로드 이력이 없습니다."/>}</Section>}</div>}

const styles={
page:{display:"grid",gap:18},
hero:{display:"flex",justifyContent:"space-between",alignItems:"center",gap:18,padding:"22px 24px",borderRadius:18,color:"#fff",background:"linear-gradient(135deg,#405e87,#6079a5 48%,#796d9c)",boxShadow:"0 12px 28px rgba(53,72,103,.18)"},
heroMeta:{minWidth:126,padding:"14px 16px",borderRadius:14,background:"rgba(255,255,255,.14)",border:"1px solid rgba(255,255,255,.25)",textAlign:"center",display:"grid",gap:3},
studentConnector:{display:"grid",gridTemplateColumns:"minmax(220px,.55fr) minmax(0,1.45fr)",gap:14,padding:15,background:"#fff",border:`1px solid ${COLORS.line}`,borderRadius:15,alignItems:"stretch",minWidth:0,maxWidth:"100%",overflow:"hidden"},
studentSearchPanel:{position:"relative",display:"grid",gap:7,alignContent:"center",padding:"4px 2px"},
label:{fontSize:12,fontWeight:800,color:"#5f6874"},
input:{width:"100%",boxSizing:"border-box",border:"1px solid #d8dde5",borderRadius:10,padding:"10px 12px",fontSize:13,outline:"none",background:"#fff"},
searchResults:{position:"absolute",zIndex:20,top:43,left:0,right:0,background:"#fff",border:"1px solid #d9dfe7",borderRadius:10,boxShadow:"0 12px 28px rgba(45,55,72,.14)",overflow:"hidden"},
studentProfile:{display:"grid",gridTemplateColumns:"minmax(145px,.52fr) minmax(0,1.48fr)",alignItems:"center",gap:11,padding:"12px 13px",borderRadius:12,background:"linear-gradient(135deg,#f3f7fc,#faf8ff)",border:"1px solid #d9e2ef",minWidth:0,width:"100%",maxWidth:"100%",overflow:"hidden"},
studentProfileIdentity:{display:"grid",gap:6,minWidth:0},
studentProfileEyebrow:{fontSize:10.5,fontWeight:900,color:"#66758a",letterSpacing:".04em"},
studentProfileTitle:{display:"flex",alignItems:"baseline",gap:8,flexWrap:"wrap",fontSize:18,color:"#202a35"},
studentProfileBadges:{display:"flex",gap:6,flexWrap:"wrap"},
studentMetrics:{display:"grid",gap:7,minWidth:0},
studentPlaceholder:{display:"grid",placeItems:"center",border:"1px dashed #d8d1c3",borderRadius:11,color:COLORS.muted,fontSize:12.5},
tabs:{display:"flex",gap:7,flexWrap:"wrap",padding:7,background:"#f2f0eb",borderRadius:13},
tab:{border:0,background:"transparent",borderRadius:9,padding:"10px 14px",fontWeight:800,color:"#655f55",cursor:"pointer",fontSize:13},
tabActive:{background:"#fff",color:COLORS.blue,boxShadow:"0 2px 7px rgba(41,50,67,.12)"},
filters:{background:"#fff",border:`1px solid ${COLORS.line}`,borderRadius:15,padding:15},
filterHeader:{display:"flex",justifyContent:"space-between",alignItems:"center",gap:12,marginBottom:12},
filterGrid:{display:"grid",gridTemplateColumns:"repeat(3,minmax(0,1fr))",gap:10,alignItems:"end"},
filterSelect:{display:"grid",gridTemplateColumns:"70px minmax(0,1fr) 55px",gap:7,alignItems:"center",fontSize:11,fontWeight:800},
advancedButton:{display:"inline-flex",alignItems:"center",justifyContent:"center",gap:6,border:"1px solid #cfd7e2",borderRadius:10,background:"#fff",padding:"10px",fontWeight:800,cursor:"pointer",color:"#354052"},
gradeRange:{display:"flex",alignItems:"center",gap:7},
smallButton:{display:"inline-flex",alignItems:"center",gap:6,border:"1px solid #e39a9a",borderRadius:9,background:"#fff0f0",padding:"9px 12px",fontSize:12.5,fontWeight:950,cursor:"pointer",color:"#c83232",boxShadow:"0 3px 8px rgba(190,48,48,.07)"},
filteredCount:{display:"flex",alignItems:"center",gap:6,fontSize:12,color:"#656e79"},
summary:{display:"grid",gridTemplateColumns:"repeat(6,minmax(0,1fr))",gap:10},
summaryCard:{position:"relative",display:"grid",alignContent:"space-between",gap:10,minHeight:96,padding:"12px 13px",border:`1px solid ${COLORS.line}`,borderLeft:"4px solid var(--summary-accent)",borderRadius:13,background:"linear-gradient(145deg,#fff,#fafbfc)",fontSize:13,overflow:"hidden",boxShadow:"0 3px 10px rgba(45,57,76,.035)"},
summaryCardTop:{display:"flex",alignItems:"center",justifyContent:"space-between",gap:6,minWidth:0},
summaryNumber:{fontSize:9.5,fontWeight:950,letterSpacing:".08em"},
summaryDetail:{minWidth:0,fontSize:8.8,fontWeight:750,color:"#8a93a0",lineHeight:1.25,textAlign:"right",wordBreak:"keep-all"},
summaryMain:{display:"grid",gap:2},
summaryValue:{fontSize:23,lineHeight:1,fontWeight:950,letterSpacing:"-.035em"},
summaryLabel:{fontSize:11.5,lineHeight:1.25,fontWeight:900,color:"#344055"},
section:{background:"#fff",border:`1px solid ${COLORS.line}`,borderRadius:15,padding:17},
sectionTitle:{display:"flex",justifyContent:"space-between",marginBottom:15},
tableWrap:{width:"100%",overflowX:"auto",border:`1px solid ${COLORS.line}`,borderRadius:11},
empty:{minHeight:210,display:"grid",placeItems:"center",alignContent:"center",gap:8,padding:25,border:"1px dashed #d8d1c3",borderRadius:14,background:"#fbfaf7",color:COLORS.muted,textAlign:"center"},
notice:{display:"flex",gap:8,alignItems:"flex-start",padding:"12px 14px",borderRadius:10,background:"#fff8e8",border:"1px solid #efd89c",color:"#755b20",fontSize:12},
matchControls:{display:"flex",gap:14,flexWrap:"wrap",padding:"13px 15px",background:"#fff",border:`1px solid ${COLORS.line}`,borderRadius:12},
matchPanel:{display:"grid",gridTemplateColumns:"minmax(230px,.65fr) minmax(0,1.35fr)",gap:14,padding:15,background:"#fff",border:`1px solid ${COLORS.line}`,borderRadius:13},
studentComparisonHeader:{display:"grid",gridTemplateColumns:"repeat(4,minmax(0,1fr))",gap:9,padding:12,borderRadius:13,background:"linear-gradient(135deg,#f4f7fb,#fbf9ff)",border:"1px solid #dce4ef",minWidth:0},
context:{padding:"12px 14px",borderRadius:11,background:"#f4f7fb",border:"1px solid #dce4ef",color:"#49566a",fontSize:12.5},
caseCards:{display:"grid",gridTemplateColumns:"repeat(3,minmax(0,1fr))",gap:11},
caseCard:{border:`1px solid ${COLORS.line}`,borderRadius:12,padding:13,display:"grid",gap:11,background:"#fff",textAlign:"left"},
caseCardHead:{display:"flex",justifyContent:"space-between",gap:8,alignItems:"flex-start"},
caseCounts:{display:"flex",gap:8,flexWrap:"wrap",fontSize:11},
caseCountRow:{display:"flex",gap:7,flexWrap:"wrap"},
caseFooter:{display:"flex",justifyContent:"space-between",alignItems:"center",paddingTop:9,borderTop:"1px solid #ece8df",fontSize:12},
bandLegend:{display:"flex",gap:6,flexWrap:"wrap",marginBottom:12,padding:"9px 10px",borderRadius:10,background:"#fafbfc",border:"1px solid #e3e7ed"},
softBadge:{display:"inline-flex",alignItems:"center",justifyContent:"center",borderRadius:999,padding:"4px 8px",fontSize:10.5,fontWeight:800,whiteSpace:"nowrap"},
backButton:{justifySelf:"start",display:"inline-flex",alignItems:"center",gap:6,border:"1px solid #d5dce6",borderRadius:9,background:"#fff",color:"#34445b",padding:"8px 11px",fontWeight:900,cursor:"pointer"},
universityDetailPage:{display:"grid",gap:14,padding:18,borderRadius:16,border:`1px solid ${COLORS.line}`,background:"#fff"},
detailHero:{display:"flex",justifyContent:"space-between",alignItems:"flex-start",gap:16,flexWrap:"wrap",paddingBottom:14,borderBottom:"1px solid #e8e4dc"},
detailEyebrow:{fontSize:10.5,fontWeight:900,color:"#65758a",letterSpacing:".05em"},
detailStudentCompare:{display:"grid",gridTemplateColumns:"repeat(3,minmax(0,1fr))",gap:8,minWidth:0,width:"min(100%,430px)",maxWidth:"100%"},
detailMetricGrid:{display:"grid",gridTemplateColumns:"repeat(5,minmax(0,1fr))",gap:8},
twoColumns:{display:"grid",gridTemplateColumns:"repeat(2,minmax(0,1fr))",gap:16},
barRow:{display:"grid",gridTemplateColumns:"100px minmax(100px,1fr) 40px 55px",alignItems:"center",gap:8},
barRowNew:{display:"grid",gridTemplateColumns:"95px minmax(120px,1fr) auto",alignItems:"center",gap:10},
dualBarWrap:{display:"grid",gap:5},
dualBarTrack:{height:8,borderRadius:999,background:"#ece9e2",overflow:"hidden"},
supportBar:{height:"100%",borderRadius:999,background:"linear-gradient(90deg,#4f79b2,#7897c2)"},
acceptBar:{height:"100%",borderRadius:999,background:"linear-gradient(90deg,#3d8656,#72a680)"},
barCounts:{display:"flex",gap:5,justifyContent:"flex-end",flexWrap:"wrap"},
barTrack:{height:9,borderRadius:999,background:"#ece9e2",overflow:"hidden"},
barFill:{height:"100%",borderRadius:999,background:"linear-gradient(90deg,#4e73a6,#8b79ad)"},
searchBox:{display:"flex",alignItems:"center",gap:10,border:"1px solid #cfd9e7",borderRadius:13,background:"#fff",padding:"10px 12px",boxShadow:"0 4px 14px rgba(48,65,88,.06)"},
universityGrid:{display:"grid",gridTemplateColumns:"1fr",gap:14},
universitySearchPanel:{display:"flex",justifyContent:"space-between",alignItems:"center",gap:20,flexWrap:"wrap",padding:"18px 20px",border:"1px solid #d7e1ee",borderRadius:16,background:"linear-gradient(135deg,#f5f9ff,#fbf9ff)",boxShadow:"0 5px 16px rgba(48,65,88,.05)"},
searchStepBadge:{display:"inline-flex",alignItems:"center",justifyContent:"center",height:26,padding:"0 9px",borderRadius:999,background:"#e9f1fb",color:"#315f95",fontSize:11.5,fontWeight:950},
universityList:{maxHeight:210,overflowY:"auto",display:"grid",gridTemplateColumns:"repeat(4,minmax(0,1fr))",gap:8,alignContent:"start",paddingRight:3},
universityButton:{display:"grid",gap:7,textAlign:"left",padding:"10px 11px",border:`1px solid ${COLORS.line}`,background:"#fff",borderRadius:10,cursor:"pointer",minWidth:0},
universityButtonActive:{borderColor:COLORS.blue,background:"#edf3ff",boxShadow:"0 4px 12px rgba(49,90,155,.12)"},
universityDetail:{minWidth:0,background:"#fff",border:`1px solid ${COLORS.line}`,borderRadius:13,padding:16},
universityHead:{display:"flex",justifyContent:"space-between",alignItems:"flex-start",gap:14,marginBottom:15,paddingBottom:14,borderBottom:"1px solid #ebe7de"},
universityMetrics:{display:"grid",gridTemplateColumns:"repeat(4,minmax(95px,1fr))",gap:8},
modePanel:{display:"flex",justifyContent:"space-between",alignItems:"center",gap:16,padding:"14px 15px",border:"1px solid #dbe2ec",borderRadius:14,background:"linear-gradient(135deg,#f7f9fc,#ffffff)"},
modeTabs:{display:"flex",gap:8,flexWrap:"wrap"},
modeButton:{border:"1px solid #cfd7e2",background:"#fff",borderRadius:10,padding:"10px 17px",fontWeight:900,fontSize:13.5,cursor:"pointer",color:"#354052",letterSpacing:"-.01em"},
modeButtonActive:{background:"#233f68",borderColor:"#233f68",color:"#ffe06a",boxShadow:"0 4px 10px rgba(35,63,104,.20)"},
badge:{display:"inline-flex",alignItems:"center",justifyContent:"center",border:"1px solid",borderRadius:999,padding:"5px 9px",fontSize:11,fontWeight:800,whiteSpace:"nowrap"},
registrationBadge:{display:"inline-flex",alignItems:"center",justifyContent:"center",minWidth:45,borderRadius:999,padding:"5px 8px",fontSize:11,fontWeight:800},
rateBadge:{display:"inline-flex",alignItems:"center",justifyContent:"center",minWidth:52,padding:"4px 7px",borderRadius:999,background:"#f6f4ef",fontWeight:800},
pagination:{display:"flex",justifyContent:"center",alignItems:"center",gap:10,paddingTop:4},
pageButton:{display:"inline-flex",alignItems:"center",justifyContent:"center",gap:5,minWidth:84,padding:"9px 13px",border:"1px solid #ccd5e1",borderRadius:10,background:"#fff",color:"#33445b",fontWeight:900,cursor:"pointer",boxShadow:"0 2px 6px rgba(44,58,78,.06)"},
pageStatus:{display:"inline-flex",alignItems:"center",gap:7,minWidth:76,justifyContent:"center",padding:"8px 12px",borderRadius:10,background:"#eef3f9",color:"#5e6b7b",fontSize:12},
adminTabs:{display:"flex",gap:6,flexWrap:"wrap",padding:6,background:"#f2f0eb",borderRadius:12},
adminTab:{border:0,background:"transparent",padding:"9px 13px",borderRadius:8,fontWeight:800,cursor:"pointer"},
adminTabActive:{background:"#2f4630",color:"#fff"},
uploadBox:{minHeight:150,display:"flex",alignItems:"center",justifyContent:"center",gap:16,padding:20,border:"1px dashed #cfc7b8",borderRadius:14,background:"#fff"},
fileButton:{display:"inline-flex",alignItems:"center",gap:6,background:COLORS.blue,color:"#fff",borderRadius:9,padding:"10px 13px",fontWeight:800,cursor:"pointer"},
previewHeader:{display:"flex",justifyContent:"space-between",alignItems:"center",gap:12,padding:"12px 14px",border:`1px solid ${COLORS.line}`,borderRadius:11,background:"#fff"},
qualityGrid:{display:"grid",gridTemplateColumns:"repeat(5,minmax(0,1fr))",gap:8},
actions:{display:"flex",gap:8,justifyContent:"flex-end"},
primaryButton:{display:"inline-flex",alignItems:"center",gap:6,border:0,borderRadius:9,background:"#2f5b3a",color:"#fff",padding:"10px 14px",fontWeight:800,cursor:"pointer"},
secondaryButton:{border:"1px solid #d9d2c5",borderRadius:9,background:"#fff",padding:"10px 14px",fontWeight:800,cursor:"pointer"},
dangerButton:{display:"inline-flex",alignItems:"center",gap:5,border:"1px solid #ebc5c0",background:"#fff4f2",color:COLORS.red,borderRadius:8,padding:"7px 9px",fontWeight:800,cursor:"pointer"},
savedNotice:{display:"flex",alignItems:"center",gap:10,padding:14,border:"1px solid #cce1d1",borderRadius:11,background:"#f1f8f2"}
};
