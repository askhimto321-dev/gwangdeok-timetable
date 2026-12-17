import React from "react";
import { createPortal } from "react-dom";
import { rawColors } from "./uiMode.js";

// Print a document owned by the mounted workspace. Keep controls, dialogs, and
// other students' records out of the selected student's printed comparison.
export default function RecordWorkspacePrint({ title, subtitle, children }) {
  // Workspace tabs stay mounted in the background. Remove their document
  // from the body as soon as any enclosing panel becomes inactive.
  const anchor = React.useRef(null);
  const [active, setActive] = React.useState(false);
  React.useLayoutEffect(() => {
    const host = anchor.current.parentElement;
    const update = () => setActive(!host.closest('[aria-hidden="true"],[hidden]'));
    const observer = new MutationObserver(update);
    for (let el = host; el && el !== document.body; el = el.parentElement) {
      observer.observe(el, { attributes: true, attributeFilter: ["aria-hidden", "hidden"] });
    }
    update();
    return () => observer.disconnect();
  }, []);
  return <><span hidden ref={anchor} />{active && createPortal(<section className="kdrw-paper">
    {rawColors(() => <style>{PRINT_CSS}</style>)}
    <header><div><small>KDTIME</small><h1>{title}</h1></div><b>{subtitle}</b></header>
    {children}
  </section>, document.body)}</>;
}

const PRINT_CSS = `
.kdrw-paper{display:none}
@page kdRecordDocument{size:A4 landscape;margin:10mm}
@media print{
  html:has(body>.kdrw-paper),body:has(>.kdrw-paper){margin:0!important;padding:0!important;height:auto!important;overflow:visible!important;background:white!important}
  body:has(>.kdrw-paper)>:not(.kdrw-paper){display:none!important}
  body>.kdrw-paper{--kdn-ink:#132c40;display:block!important;page:kdRecordDocument;background:white;color:var(--kdn-ink);font:10pt/1.45 "Pretendard","Noto Sans CJK KR",sans-serif;font-variant-numeric:tabular-nums;print-color-adjust:exact;-webkit-print-color-adjust:exact}
  .kdrw-paper *{box-sizing:border-box}
  .kdrw-paper header{display:flex;justify-content:space-between;align-items:flex-end;padding-bottom:3mm;border-bottom:2px solid #163746;margin-bottom:4mm}
  .kdrw-paper header div{display:flex;align-items:baseline;gap:4mm}
  .kdrw-paper small{color:#07644f;font-weight:750;letter-spacing:.05em}
  .kdrw-paper h1{font-size:17pt;margin:0;line-height:1.25}
  .kdrw-paper h2{font-size:13pt;margin:0 0 3mm}
  .kdrw-paper table{width:100%;border-collapse:collapse;table-layout:fixed}
  .kdrw-paper thead{display:table-header-group}
  .kdrw-paper tr,.kdrw-paper tbody.group{break-inside:avoid}
  .kdrw-paper :is(th,td){padding:2mm;border:1px solid #96aebc;text-align:center;vertical-align:middle;overflow-wrap:anywhere;word-break:keep-all;box-shadow:none!important}
  .kdrw-paper th{font-weight:700;background:#e5eef3}
  .kdrw-paper tbody:nth-child(even) .first{background:#f2f6f8}
  .kdrw-paper th.cert{background:#dff3eb;color:#00543f}
  .kdrw-paper th.neis{background:#e4eefc;color:#194580}
  .kdrw-paper .bad{font-weight:700;background:#fff1d4;color:#743906}
  .kdrw-paper .left{text-align:left}
  .kdrw-paper td img{display:block;width:100%;height:auto}
  .kdrw-paper .next{break-before:page}
  .kdrw-paper .month td{height:25mm;vertical-align:top;padding:1.2mm;font-size:9pt}
  .kdrw-paper .month td:first-child b{color:#a72f30}
  .kdrw-paper .month td:last-child b{color:#164880}
  .kdrw-paper .month td span{display:block;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;font-size:8.5pt}
  .kdrw-paper .month .outside{background:#f2f5f8;color:#677681}
  .kdrw-paper .month .school{font-weight:700;color:#134e85}
  .kdrw-paper .month .mine{color:#005242;background:#e6f6f0}
  .kdrw-paper .month .received{color:#5c3685;background:#f3eaff}
  .kdrw-paper .month .finished{text-decoration:line-through}
  .kdrw-paper .month td span+span{margin-top:.5mm}
}
`;
