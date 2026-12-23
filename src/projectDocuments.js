// 한글과 PDF가 같은 회차·출결·합계를 사용하도록 먼저 출력용 표를 만든다.
import { slotMinutes } from "./projectRules.js";
import { projectMembers, memberRole } from "./projectMembers.js";
import { escXml } from "./addPlanHwpx.js";
import { buildProjectHwpx } from "./projectHwpx.js";
import { normalizeProjectPhotos } from "./projectPhotos.js";
import { serviceForm } from "./serviceForms.js";
import { researchForm, researchKinds } from "./researchForms.js";
import { servicePrintHtml } from "./servicePrint.js";
import { photoPages } from "./projectPhotoPages.js";

const clean = value => String(value ?? "").replace(/\r\n?/g,"\n").replace(/\t/g,"    ")
  .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff\ud800-\udfff]/gu,"");
const showDate = date => date ? date.replaceAll("-",".") : "미정";
const duration = n => [n >= 60 && Math.floor(n/60)+"시간", n%60 && n%60+"분"].filter(Boolean).join(" ") || "0시간";
const summary = slots => duration(slots.reduce((n,slot)=>n+slotMinutes(slot),0));
const classText = sid => /^[123]\d{4}$/.test(sid) ?
  sid[0]+"학년 "+Number(sid.slice(1,3))+"반 "+Number(sid.slice(3))+"번" : "학번 확인";

// 빈 양식은 저장된 프로젝트와 분리한다. 실수로 입력된 이름이나 시수도 양식에 섞이지 않는다.
// 서명일은 손으로 적는 칸이라 HWP·HWPX·PDF·인쇄 모두 같은 빈 날짜를 쓴다.
export const SIGN_DATE = "20       년      월      일";

export function blankProjectDocument(type, year=2027) {
  return {blank:true,type,year};
}

export function projectDocument(record,kind) {
  const blank = record.blank===true;
  const p = blank ? blankProjectDocument(record.type,record.year) : record;
  const plan = kind==="plan", certificate = kind==="certificate", service = p.type==="service";
  if (!["plan","report","certificate"].includes(kind) || !["service","research"].includes(p.type))
    throw new Error("출력할 프로젝트와 서식을 확인하세요.");
  if (certificate && (!service || (!blank && p.status!=="approved")))
    throw new Error("심의가 끝난 프로젝트 봉사활동만 확인서를 발급할 수 있습니다.");

  // 구학번은 준비용 계획서에서만 표시하고 결과나 확인서에는 사용하지 않는다.
  const members = plan ? projectMembers(p) : p.members || [];
  const previous = !p.members?.length && members.length>0;
  const slots = [...(plan ? p.plan : p.actual) || []].sort((a,b)=>
    String(a.date).localeCompare(String(b.date)) || String(a.start).localeCompare(String(b.start)));
  if (certificate && !blank && (!members.length || !slots.length || slots.some(s=>!slotMinutes(s))))
    throw new Error("확인서에 필요한 참여 명단과 활동 시간을 확인하세요.");
  const title = certificate ? "프로젝트 봉사활동 실시 확인서" :
    (service ? "학생주도 프로젝트 봉사활동" : "학생주도성프로젝트") + (plan ? " 운영 계획서" : " 운영 보고서");
  const status = p.status==="draft" ? (previous ? "초안 · 2026학년도 명단" : "초안 · 명단 등록 전") : p.status==="approved" ? (service ? "심의 완료" : "실적 확정") :
    plan ? (["planned","reportSubmitted","reviewed","reportReturned"].includes(p.status) ? "계획 승인" :
      p.status==="planSubmitted" ? "계획 제출" : "계획안") : service ? "심의 전" : "확정 전";
  const banner = blank ? p.year+"학년도   ·   광덕고등학교   ·   양식" : [p.preview && "연습용", p.year+"학년도", "광덕고등학교", p.status==="withdrawn" ? "신청 철회" : status].filter(Boolean).join("   ·   ");
  const period = slots.length ? [...new Set([showDate(slots[0].date),showDate(slots.at(-1).date)])].join(" ~ ") : "미정";
  const blocks = [];
  function table(label,widths,headers,rows,blankRows=1) {
    const cells = blank ? Array.from({length:blankRows},()=>headers.map(()=>"")) :
      rows.map(row=>row.map(v=>clean(v)||"—"));
    blocks.push({label,widths,headers,rows:cells});
  }
  function paragraph(label,text) {
    blocks.push({label,text:blank ? "\n" : clean(text) || "—"});
  }
  const withArea=plan && service && (blank || !!p.planArea);
  table("",withArea?[34,18,15,17,16]:[52,18,15,15],
    ["프로젝트명","담당교사","참여 인원",...(withArea?["봉사 영역"]:[]),"총 활동 시간"],
    [[p.title,p.teacherName,members.length+"명",...(withArea?[p.planArea]:[]),summary(slots)]]);
  if (plan) {
    paragraph("활동 목적",p.purpose);
    paragraph("운영 방법",p.method);
  }
  const activity = s => [showDate(s.date)+"\n"+(s.start||"—")+" ~ "+(s.end||"—"),s.place,s.content,duration(slotMinutes(s))];
  const attendance = !plan && (blank || slots.some(s=>s.absent?.length));
  const scheduleTitle = (plan ? "활동 계획" : "활동 내용")+(blank ? "" : "   ·   "+period+"   ·   "+slots.length+"회");
  table(scheduleTitle,attendance?[22,15,36,12,15]:[23,18,45,14],
    ["일시","장소","활동 내용","시간",...(attendance?["불참 학번"]:[])],
    slots.map(s=>[...activity(s),...(attendance?[(s.absent||[]).join(", ")]:[])]),service && plan ? 8 : 4);
  table("참여 학생 인적사항",plan?[15,20,40,25]:[13,15,27,17,12,16],
    ["역할",previous?"2026학년도 학번":"학번",previous?"2026학년도 학년 · 반 · 번호":"학년 · 반 · 번호","성명",
      ...(plan?[]:["참여 횟수",service && (p.status==="approved" || certificate) ? "봉사 인정" : "참여 시간"])],
    members.map(member=>{
      const {sid,name}=member;
      const joined = slots.filter(s=>!s.absent?.includes(sid));
      return [memberRole(p,member),sid,classText(String(sid)),name,...(plan ? [] : [joined.length+"회",summary(joined)])];
    }),4);
  if (plan) paragraph("기대 효과",p.expected);
  else if (!certificate) {
    paragraph("활동 결과",p.result);
    paragraph("느낀 점",p.reflection);
    const notes = members.filter(m=>p.observations?.[m.sid]?.trim());
    if (blank || notes.length) table("학생별 관찰 기록",[16,17,67],["학번","성명","관찰 내용"],
      notes.map(m=>[m.sid,m.name,p.observations[m.sid]]),2);
  }
  const notice = certificate ? "위 학생의 봉사활동 참여 내역을 확인합니다." :
    !service ? "학생주도성프로젝트의 활동 시간은 봉사시간에 포함되지 않습니다." :
    p.status!=="approved" ? "학생별 봉사 인정 시간은 심의 후 확정됩니다." : "";
  const sign = "담당교사   "+(blank ? "                    " : clean(p.teacherName))+"   (서명)       확인자                     (서명)";
  // 긴 프로젝트명은 파일명에서만 줄인다. 확장자와 서식 종류, 본문 원문은 유지한다.
  const shortTitle = blank ? "빈 양식" : Array.from(clean(p.title||"프로젝트")).slice(0,38).join("");
  const filename = ((p.preview?"연습용_":p.status==="draft"?"초안_":"")+p.year+"_"+shortTitle+"_"+title)
    .replace(/[\\/:*?"<>|\n]/g,"_").replace(/\s+/g," ");
  const doc={banner,title,filename,blocks,notice,signDate:SIGN_DATE,sign};
  if(kind==="report" && !blank) {
    if(p.photoCount>0 && p.photos?.length!==p.photoCount)
      throw new Error("활동 사진을 모두 불러오지 못했습니다. 다시 조회한 뒤 출력하세요.");
    if(p.photos?.length) doc.photos=normalizeProjectPhotos(p.photos);
  }
  return doc;
}

function outputName(project,title,review=false) {
  const p=project.blank===true ? {year:project.year,title:"빈 양식"} : {...project,title:project.title||"프로젝트"};
  return [review?"검토용":"",p.preview?"연습용":p.status==="draft"?"초안":"",p.year,Array.from(clean(p.title)).slice(0,38).join(""),title]
    .filter(Boolean).join("_").replace(/[\\/:*?"<>|\n]/g,"_").replace(/\s+/g," ");
}
// 학교가 정한 양식(프봉 계획서·보고서·확인서, 학주프 출석부·최종 보고서)으로 출력한다.
// 교사용 관찰 메모, 생기부 문구와 결석자 학번은 제출용 파일에 넣지 않는다.
export function projectOutputDocument(project,kind,options) {
  if(project.type==="research") {
    if(!Object.hasOwn(researchKinds,kind))return projectDocument(project,kind);
    const form=researchForm(project,kind);
    return {title:form.title,banner:form.mark,filename:outputName(project,form.title),serviceForm:form,
      photos:kind==="report" ? projectDocument(project,kind).photos : undefined};
  }
  const form=serviceForm(project,kind,options);
  const doc=form.review ? {} : projectDocument(project,kind);
  return {title:form.title,banner:form.review ? form.mark : doc.banner,
    filename:outputName(project,form.title,form.review),serviceForm:form,photos:doc.photos};
}

function downloadFile(content,type,filename) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([content],{type}));
  link.download = filename;
  document.body.append(link);
  try { link.click(); }
  finally { link.remove(); setTimeout(()=>URL.revokeObjectURL(link.href),30000); }
}

export async function downloadProjectPdf(project,kind,options) {
  const doc = projectOutputDocument(project,kind,options);
  const {buildProjectPdf} = await import("./projectPdf.js");
  downloadFile(buildProjectPdf(doc),"application/pdf",doc.filename+".pdf");
}

export async function downloadProjectHwp(project,kind,options) {
  const doc=projectOutputDocument(project,kind,options);
  const {buildProjectHwp}=await import("./projectHwp.js");
  downloadFile(buildProjectHwp(doc),"application/x-hwp",doc.filename+".hwp");
}

export async function downloadProjectHwpx(project,kind,options) {
  const doc = projectOutputDocument(project,kind,options);
  const res = await fetch("/forms/addplan-template.hwpx",{credentials:"same-origin",redirect:"error"});
  if (!res.ok) throw new Error("한글 문서 서식을 불러오지 못했습니다.");
  const bytes = await buildProjectHwpx(await res.arrayBuffer(),doc);
  downloadFile(bytes,"application/hwp+zip",doc.filename+".hwpx");
}

const printCss = `
  @page{size:A4 portrait;margin:15mm 16mm}
  *{box-sizing:border-box}
  body{margin:0;color:#152c33;font:10pt/1.52 "Malgun Gothic","Noto Sans CJK KR",sans-serif;font-variant-numeric:tabular-nums;overflow-wrap:anywhere}
  main{max-width:178mm;margin:auto}
  header{text-align:center;border-top:3px solid #164f48;padding:4mm 0 5mm;break-after:avoid}
  b{color:#155b51;font-size:9.5pt}
  h1{font-size:19pt;line-height:1.4;letter-spacing:-.035em;margin:1.8mm 0 0}
  h2{font-size:11pt;color:#154e46;margin:5mm 0 1.8mm;break-after:avoid}
  p{margin:0;white-space:pre-wrap;orphans:2;widows:2}
  p:empty{height:2.4em} td:empty{height:8mm}
  table{border-collapse:collapse;width:100%;table-layout:fixed;font-size:9.5pt}
  th,td{border:.2mm solid #97adaa;text-align:center;white-space:pre-wrap;vertical-align:middle;padding:1.6mm 1mm}
  th{background:#e4f2ed;color:#123e39;font-weight:700}
  thead{display:table-header-group;break-after:avoid}
  tr{break-inside:avoid}
  /* 마지막 문단 두 줄 또는 표의 마지막 행을 날짜·서명과 한 쪽에 남긴다. */
  .ending{white-space:pre-wrap;orphans:2;widows:3}
  main>table:has(+footer) tbody tr:last-child{break-after:avoid}
  footer{display:inline-block;width:100%;vertical-align:top;border-top:1px solid #9db1ae;margin-top:5mm;padding-top:3mm;break-inside:avoid;text-align:right}
  footer p{margin-bottom:3mm}
  footer p:first-child{display:flex;justify-content:flex-end;align-items:baseline}
  footer span{margin-right:auto;font-size:9pt;color:#38564f}
  footer p:last-child{font-weight:bold;margin:0}
  .photos{break-before:page;break-inside:avoid;border-top:2px solid #164f48}
  .photos h2{margin:3mm 0 4mm}
  figure{margin:0;break-inside:avoid;text-align:center}
  figure+figure{margin-top:6mm}
  figure img{display:block;width:100%;height:auto;max-height:224mm;object-fit:contain}
  .pair img{max-height:103mm}
  figcaption{line-height:1.4;margin-top:2mm;word-break:break-all}
  figcaption b{margin-right:3mm}
  /* 8회 일정도 빈 양식의 필기 공간과 글자 크기를 유지한 채 A4 한 쪽에 맞춘다. */
  main:has(table:nth-of-type(2) tbody tr:nth-child(8)) header{padding:3mm 0}
  main:has(table:nth-of-type(2) tbody tr:nth-child(8)) h2{margin:3mm 0 1mm}
  main:has(table:nth-of-type(2) tbody tr:nth-child(8)) table{line-height:1.28}
  main:has(table:nth-of-type(2) tbody tr:nth-child(8)) :is(th,td){padding:1mm}
  @media screen{html{background:#e6eceb}body{max-width:210mm;margin:8mm auto;padding:15mm 16mm;background:white}}
  @media print{*{-webkit-print-color-adjust:exact;print-color-adjust:exact}}
`;

export function projectPrintHtml(doc) {
  if(doc.serviceForm)return servicePrintHtml(doc);
  const footer="<footer><p>"+(doc.notice ? "<span>"+escXml(doc.notice)+"</span>" : "")+
    escXml(doc.signDate||SIGN_DATE)+"</p><p>"+escXml(doc.sign)+"</p></footer>";
  const contents = doc.blocks.map((b,i)=>{
    const label = b.label ? "<h2>"+escXml(b.label)+"</h2>" : "";
    if (!b.headers) {
      const text=escXml(b.text.trim() ? b.text : "");
      return label+(i===doc.blocks.length-1 ? '<div class="ending">'+(text || '<p></p>')+footer+'</div>' : "<p>"+text+"</p>");
    }
    return label+"<table><colgroup>"+b.widths.map(width=>'<col style="width:'+width+'%">').join("")+
      "</colgroup><thead><tr>"+b.headers.map(t=>'<th scope="col">'+escXml(t)+"</th>").join("")+
      "</tr></thead><tbody>"+b.rows.map(row=>"<tr>"+row.map(cell=>"<td>"+escXml(cell)+"</td>").join("")+"</tr>").join("")+
      "</tbody></table>";
  }).join("");
  let index=0;
  const attachments=photoPages(doc.photos).map(sheet=>
    '<section class="photos'+(sheet.length===2?' pair':'')+'"><h2>활동 사진</h2>'+
      sheet.map(photo=>{
        const label="사진 "+(++index);
        return '<figure><img alt="'+label+'" src="'+escXml(photo.dataUrl)+'"><figcaption><b>'+label+
          '</b>'+escXml(photo.caption)+'</figcaption></figure>';
      }).join("")+"</section>"
  ).join("");
  return '<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>'+escXml(doc.filename)+
    "</title><style>"+printCss+"</style></head><body><main><header><b>"+escXml(doc.banner)+
    "</b><h1>"+escXml(doc.title)+"</h1></header>"+contents+
    (doc.blocks.at(-1).headers?footer:"")+attachments+"</main></body></html>";
}

export async function printProject(project,kind,opened,options) {
  if(opened?.closed) return;
  let html;
  try { html=projectPrintHtml(projectOutputDocument(project,kind,options)); }
  catch(e) { opened?.close(); throw e; }
  const popup = opened || window.open("","_blank");
  if (!popup) throw new Error("팝업을 허용한 뒤 다시 인쇄하세요.");
  if (popup.closed) return;
  popup.opener = null;
  popup.document.open();
  popup.document.write(html);
  popup.document.close();
  // 인쇄 미리보기가 사진보다 먼저 열려 빈 칸으로 출력되지 않도록 한다.
  try {
    await Promise.all(Array.from(popup.document.images,image=>image.decode()));
    await popup.document.fonts.ready;
  } catch {
    if(popup.closed) return;
    popup.close();
    throw new Error("인쇄할 사진이나 글꼴을 준비하지 못했습니다. 다시 시도하세요.");
  }
  if(popup.closed) return;
  popup.focus();
  popup.print();
}
