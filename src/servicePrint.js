import { escXml as esc } from "./addPlanHwpx.js";

// 학교 서식의 행 높이는 최솟값이다. 입력이 길면 행과 쪽을 늘리고 사진과 설명은 함께 넘긴다.
const css = `
  @page{size:A4 portrait;margin:16mm}
  *{box-sizing:border-box}
  body{margin:0;color:#111;font:10pt/1.45 "Malgun Gothic","Noto Sans CJK KR",sans-serif;
    font-variant-numeric:tabular-nums;word-break:keep-all;overflow-wrap:anywhere}
  section+section{break-before:page}
  p,h1{margin:0}
  .mark{margin-bottom:2mm;break-after:avoid}
  h1{font:700 15pt/1.3 "Batang","Noto Serif CJK KR",serif;letter-spacing:.04em}
  table{width:100%;border-collapse:collapse;table-layout:fixed}
  th,td{vertical-align:middle}
  .text,.sign p{white-space:pre-wrap}
  tr:has(h1),.period{break-after:avoid}
  .report{--line:.22mm solid #5cb7cc}
  .report th,.report td{border:var(--line);padding:1.5mm 2mm;height:9.5mm}
  .report th{background:#e8f6f7}
  .report th:first-child{border-left:none}
  .report tr>:last-child{border-right:none}
  .report .mark{border:none;text-align:left;background:white;padding:0 0 2mm}
  .report .title{background:#e7e7e7;border-top:none;border-bottom:none}
  .report .period>:not(:first-child){height:8mm;font-size:9.5pt;background:white}
  .report .blank .session{height:31mm;vertical-align:top;line-height:1.85}
  .report .member{display:inline-block;max-width:100%}
  .report strong{white-space:pre-wrap}
  .report .session{padding:2mm}
  .report .session p{padding-left:11mm}
  .report .session b{display:inline-block;width:11mm;margin-left:-11mm}
  .report .writing p{padding-left:2mm;orphans:2;widows:2}
  .report .many .session{padding-block:.8mm;line-height:1.32}
  .report .many .writing{height:17mm}
  .report .session-row{break-inside:avoid}
  .report .photos{padding:0}
  .report .photos td{width:33.33%;padding:1mm;text-align:center;border:none}
  .report .photos td+td{border-left:.2mm dotted #5cb7cc}
  .report .photos tr:first-child td{height:36mm}
  .report .photos tr+tr td{border-top:var(--line);font-size:9pt}
  .photos img{display:block;width:100%;height:34mm;object-fit:contain}
  .photo-row,.photos table{break-inside:avoid}
  .report .writing{height:22mm;vertical-align:top}
  .report .writing strong,.session strong{display:block;break-after:avoid}
  .report .result{border-bottom:none}
  .report .reflection{border-top:none}
  .certificate{--line:.22mm solid #6b6b6b}
  .certificate>table{border:.45mm solid #6b6b6b}
  .certificate>table:first-of-type{break-after:avoid;border-bottom:none}
  .certificate>table+table{border-top:none}
  thead{display:table-header-group;break-inside:avoid}
  .certificate th,.certificate td{border:var(--line);height:8.25mm;padding:1mm 2mm}
  .certificate th{background:#e7e7e7}
  .certificate h1{padding:1mm 0;font-size:14pt}
  .certificate .compact{font-size:9.5pt;line-height:1.38}
  .certificate .people,.certificate .roster-head{break-after:avoid}
  .certificate .roster-head th,.certificate .person td{background:white;text-align:center;
    padding:.55mm .45mm;line-height:1.25;font-size:9.5pt}
  .certificate .roster-head th{height:8mm;white-space:nowrap}
  .certificate .person td{height:6.25mm}
  .certificate .person td:nth-child(7),.certificate .roster-head th:nth-child(7){border-left:.7mm double #777}
  .certificate .person{break-inside:avoid}
  .certificate .person td.small{font-size:8.5pt;letter-spacing:-.02em;line-height:1.12;padding-block:.2mm}
  .certificate .person td.remainder{font-weight:bold;color:#414141}
  .certificate tr:has(+.signature){break-after:avoid}
  .certificate .signature{break-inside:avoid}
  .certificate .sign{height:44mm;text-align:center;padding:4mm 2mm;font-weight:bold}
  .sign p+p{margin-top:4mm}
  .sign p:first-child{font-size:9.7pt;margin-bottom:6mm;text-wrap:balance}
  @media screen{html{background:#eaeaea}body{width:210mm;padding:16mm;min-height:297mm;background:white;margin:6mm auto}section+section{margin-top:12mm}}
  @media print{*{-webkit-print-color-adjust:exact;print-color-adjust:exact}}
`;

function photoRows(photos) {
  const rows=[];
  for(let i=0;i<Math.max(1,photos.length);i+=3) {
    const cells=[photos[i],photos[i+1],photos[i+2]];
    rows.push(`<tr class="photo-row"><td colspan="2" class="photos"><table aria-label="활동 사진">
      <tr>${cells.map((p,j)=>`<td>${p ? `<img alt="활동 사진 ${i+j+1}" src="${esc(p.dataUrl)}">` : "활동 사진"}</td>`).join("")}</tr>
      <tr>${cells.map(p=>`<td class="text">${esc(p?.caption ?? (photos.length ? "" : "사진 내용 설명"))}</td>`).join("")}</tr>
    </table></td></tr>`);
  }
  return rows;
}

function report(f,photos) {
  const pictures=photoRows(f.blank ? [] : photos);
  const members=f.people.split(/, (?=\d{5} )/).map((pair,i,list)=>
    `<span class="member">${esc(pair)}${i<list.length-1?",":""}</span>`).join(" ");
  const sessions=f.activities.map(s=>`<tr class="session-row"><td colspan="2" class="session">
    <strong>○ ${esc(s.date)}</strong>
    <p class="text"><b>장소</b>${esc(s.place)}</p>
    <p class="text"><b>내용</b>${esc(s.content)}</p>
  </td></tr>`);
  return `<section class="report">
    <table class="${f.blank?"blank":sessions.length>6?"many":"filled"}"><colgroup><col style="width:16%"><col style="width:14%"><col></colgroup>
    <thead><tr><th class="mark" colspan="3">${esc(f.mark)}</th></tr>
    <tr><th class="title" colspan="3"><h1>${esc(f.title)}</h1></th></tr></thead>
    <tr><th scope="row">프로젝트명</th><td class="text" colspan="2">${esc(f.projectName)}</td></tr>
    <tr><th scope="row">인적 사항</th><td class="text" colspan="2">${members}</td></tr>
    <tr class="period"><th rowspan="${1+sessions.length+pictures.length}">활동 내용</th><th scope="row">활동 기간</th><td class="text">${esc(f.period)}</td></tr>
    ${sessions.join("")}${pictures.join("")}
    <tr><th rowspan="2">실천 결과<br>및<br>느낀 점</th><td class="writing result" colspan="2">
      <strong>○ 실천 결과</strong><p class="text">${esc(f.result)}</p></td></tr>
    <tr><td class="writing reflection" colspan="2">
      <strong>○ 실천 후 느낀 점</strong><p class="text">${esc(f.reflection)}</p></td></tr>
    </table></section>`;
}

// 원본과 같은 두 단 세로 순서. 한 쪽마다 확인 문구와 날인 칸까지 다시 인쇄한다.
function certificate(f) {
  const pages=[];
  const columns=[5.15,5.15,4.55,5.15,16.9,13.1].map(n=>`<col style="width:${n}%">`).join("").repeat(2);
  const header=["순서","학년","반","번호","성명","인정 시간"].map(s=>`<th scope="col">${s}</th>`).join("").repeat(2);
  const line=(name,value)=>`<tr><th scope="row" colspan="4">${name}</th><td colspan="8" class="text compact">${esc(value)}</td></tr>`;
  const person=row=>row.map(v=>{
    const style=v==="이하 여백" ? "remainder" : v.length>8 ? "small" : "";
    return `<td${style?' class="'+style+'"':''}>${esc(v)}</td>`;
  }).join("");
  for(let i=0;i<f.rows.length;i+=30) {
    const rows=f.rows.slice(i,i+15).map((row,j)=>
      `<tr class="person">${person(row)}${person(f.rows[i+j+15])}</tr>`).join("");
    pages.push(`<section class="certificate">
      ${f.mark ? `<p class="mark"><b>${esc(f.mark)}</b></p>` : ""}
      <table><colgroup>${columns}</colgroup>
      <tr><th colspan="12"><h1>${esc(f.title)}</h1></th></tr>
      ${line("단체봉사 구분",f.category)}${line("인적 사항",f.people)}${line("봉사활동 기간",f.period)}
      <tr><th colspan="4">봉사활동 기관</th><td colspan="3" class="text">${esc(f.institution)}</td>
      <th colspan="3">기관 연락처</th><td colspan="2" class="text compact">${esc(f.phone)}</td></tr>
      ${line("봉사 영역",f.area)}${line("활동 장소",f.place)}${line("활동 내용",f.content)}
      </table><table><colgroup>${columns}</colgroup>
      <thead><tr class="people"><th colspan="12">봉사활동 참여자 명단${f.mark?" · "+esc(f.mark):""}</th></tr>
      <tr class="roster-head">${header}</tr></thead><tbody>${rows}
      <tr class="signature"><td colspan="12" class="sign">
      ${[f.statement,f.date,f.teacher,f.authority].map(value=>`<p>${esc(value)}</p>`).join("")}
      </td></tr></tbody></table></section>`);
  }
  return pages.join("");
}

export function servicePrintHtml(doc) {
  const f=doc.serviceForm;
  const content=f.kind==="certificate" ? certificate(f) : report(f,doc.photos||[]);
  return `<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>${esc(doc.filename)}</title><style>${css}</style></head><body>${content}</body></html>`;
}
