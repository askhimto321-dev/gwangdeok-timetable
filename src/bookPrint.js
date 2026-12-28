// 최성보 출석부·총괄표 인쇄 공용: 예방지도와 추가학습이 같은 모양으로 나온다.
// 인쇄: 새 탭을 열지 않고 보이지 않는 틀에 그려서 인쇄 창만 띄워요(탭이 하나 더 남던 문제)
export function printFrame() {
  const old = document.getElementById("kpa-print-frame"); if (old) old.remove();
  const f = document.createElement("iframe"); f.id = "kpa-print-frame"; f.setAttribute("aria-hidden", "true"); f.title = "인쇄";
  Object.assign(f.style, { position: "fixed", right: "0", bottom: "0", width: "0", height: "0", border: "0", opacity: "0" });
  document.body.appendChild(f);
  const w = f.contentWindow; w.document.open();
  return w;
}
export const BOOK_CSS = `
  @page{size:A4 landscape;margin:12mm}*{-webkit-print-color-adjust:exact;print-color-adjust:exact}body{font-family:"Malgun Gothic","Apple SD Gothic Neo",sans-serif;color:#111;font-size:11.5px}h1{text-align:center;font-size:20px;margin:0 0 6px;letter-spacing:-.01em}.t{text-align:right;margin:0 0 10px;font-size:13.5px}
  table{border-collapse:collapse;width:100%;margin-bottom:14px}th,td{border:1px solid #333;padding:4px 3px;text-align:center}th{font-weight:700}
  .info{width:100%;table-layout:fixed}.info th{background:#dcefe8;padding:6px 8px;font-size:13px;word-break:keep-all;line-height:1.3}.info td{padding:7px 8px;font-size:14px;font-weight:700;font-variant-numeric:tabular-nums}.info col.i-cr,.info col.i-kd{width:7%}.info col.i-wide{width:15%}
  .pg{break-after:page;page-break-after:always}.pg:last-child{break-after:auto;page-break-after:auto}
  @media screen{body{background:#e5e7eb;padding:16px}.pg{background:#fff;max-width:1100px;margin:0 auto 20px;padding:22px 26px;box-shadow:0 2px 10px rgba(0,0,0,.12)}}
  table.bk{table-layout:fixed}table.bk col.c-no{width:28px}table.bk col.c-sid{width:56px}table.bk col.c-nm{width:80px}table.bk col.c-lb{width:62px}table.bk col.c-tot{width:44px}table.bk col.c-ag{width:60px}
  table.bk thead th{background:#dcefe8}table.bk thead th.lb{font-size:10.5px;font-weight:700;line-height:1.25}table.bk thead td{font-size:10px;word-break:keep-all;line-height:1.2}table.bk thead td.mt{font-size:9.5px}table.bk thead th,table.bk thead td{vertical-align:middle;text-align:center;color:#111}table.bk thead td.mt.ag{font-size:10.5px;font-weight:700;white-space:nowrap;letter-spacing:-.03em}table.bk thead td.pd{font-size:11px;font-weight:700}
  table.bk tbody td{font-size:12px}table.bk tr.hi td{height:22px}table.bk tr.lo td{height:20px;border-top:1px dotted #999}table.bk tbody td.no{color:#555;vertical-align:middle}table.bk tbody td.ag{font-weight:700;background:#f6fbf9}
  table.bk tr.hi td.nm{text-align:center;padding:3px 4px 0;vertical-align:middle;height:22px}table.bk tr.lo td.sg{height:20px;border-top:1px dotted #bbb}table.bk td.dy{font-size:10px;letter-spacing:-.02em;white-space:nowrap}table.bk td.lb{background:#fafafa}
  .sumpg thead th{background:#fbe4dc}.sumpg td.nm{text-align:center}.sumpg tbody tr:nth-child(even) td{background:#fafafa}
  .sign{display:flex;justify-content:space-between;margin:4px 2px 0;font-size:12.5px}h1.sum{margin:4px 0 22px}`;
