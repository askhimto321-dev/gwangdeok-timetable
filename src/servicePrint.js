import { escXml as esc } from "./addPlanHwpx.js";
import { fontStack, measure, pageSize, para, spare } from "./formSheet.js";
import { formSheets } from "./projectSheets.js";

// 한글 파일과 같은 표를 그대로 HTML로 그린다. 인쇄와 화면의 양식 미리보기가 함께 쓴다.
// 행 높이는 최솟값이라 입력이 길면 행과 쪽이 늘어나고 사진과 설명은 함께 넘어간다.
const pt=n=>Number((n/100).toFixed(2))+"pt";
const weights=[.15,.2,.2,.22,.26,.3,.4,.5];
const lineCss=([type,width,color])=>type===0 ? "none" : type===8 ? ".8mm double #"+color :
  weights[width]+"mm "+(type===3?"dotted":"solid")+" #"+color;
const base=`
  .sheet{color:#000;background:#fff;margin:0 auto;font-variant-numeric:tabular-nums;overflow-wrap:anywhere}
  .sheet *{box-sizing:border-box}
  .sheet table{width:100%;border-collapse:collapse;table-layout:fixed;color:#000;background:#fff}
  .sheet :is(th,td){vertical-align:middle;font-weight:400;height:auto}
  .sheet p{margin:0;white-space:pre-wrap;color:inherit;min-height:1em}
  .sheet .mark{margin:0 0 1mm}
  .sheet thead{display:table-header-group}
  .sheet .keep{break-after:avoid}
  .sheet .whole,.sheet .block{break-inside:avoid}
  .sheet img{display:block;margin:auto;max-width:100%}
`;
export function sheetMarkup(doc) {
  const rules=new Map();
  const cls=(prefix,css)=>{
    const key=prefix+css;
    if(!rules.has(key))rules.set(key,{name:prefix+rules.size,css});
    return rules.get(key).name;
  };
  // font 줄임 속성은 줄 간격까지 1로 되돌리므로 하나씩 적는다.
  const font=f=>cls("f",`font-family:${fontStack(f.face)};font-size:${pt(f.size)};font-weight:${f.bold?700:400};${f.italic?"font-style:italic;":""}letter-spacing:${f.gap/100}em`);
  const paragraph=(p,first=false,last=false)=>{
    const main=p.runs.at(-1).font;
    const style=cls("p",`text-align:${p.align};line-height:${p.line/100};margin:${pt(first?-spare(p)/2:0)} ${pt(p.right/2)} ${pt(last?-spare(p)/2:0)} ${pt(p.left/2)};text-indent:${pt(p.indent/2)}`);
    return `<p class="${font(main)} ${style}">`+p.runs.map(r=>r.font===main ? esc(r.text) :
      `<span class="${font(r.font)}">${esc(r.text)}</span>`).join("")+"</p>";
  };
  const body=formSheets(doc).map(sheet=>{
    const {grid,width}=measure(sheet), {room}=pageSize(sheet);
    const headers=sheet.rows.findIndex(row=>!row.repeat);
    const rows=grid.map(({cells,height},r)=>{
      const group=sheet.rows[r].group, keep=group && group===sheet.rows[r+1]?.group;
      const items=cells.map(c=>{
        const style=cls("c",["left","right","top","bottom"].map(side=>`border-${side}:${lineCss(c.edges[side])}`).join(";")+
          `;padding:${pt(c.pad[2])} ${pt(c.pad[1])} ${pt(c.pad[3])} ${pt(c.pad[0])};background:${c.fill?"#"+c.fill:"#fff"}`+
          (c.rowSpan>1?"":`;height:${pt(height)}`));
        const blocks=[], write=p=>paragraph(p,p===c.content[0],p===c.content.at(-1));
        for(const p of c.content) {
          if(p.block && blocks.at(-1)?.block===p.block)blocks.at(-1).items.push(p);
          else blocks.push({block:p.block,items:[p]});
        }
        const value=c.image ? `<img alt="활동 사진 ${c.index}" style="max-height:${pt(height-600)}" src="${esc(c.image.dataUrl)}">` :
          blocks.map(({block,items})=>block ? `<div class="block">${items.map(write).join("")}</div>` : items.map(write).join("")).join("");
        const tag=c.fill?"th":"td";
        return `<${tag} class="${style}"${c.span>1?` colspan="${c.span}"`:""}${c.rowSpan>1?` rowspan="${c.rowSpan}"`:""}>${value}</${tag}>`;
      });
      const name=[keep && "keep",height<room/3 && "whole"].filter(Boolean).join(" ");
      return `<tr${name?` class="${name}"`:""}>${items.join("")}</tr>`;
    });
    return `<section class="sheet" style="max-width:${pt(width)}">`+
      (sheet.mark?`<div class="mark">${paragraph(para(sheet.mark,sheet.markFont,{align:"left",line:130}))}</div>`:"")+
      `<table aria-label="${esc(sheet.title)}"><colgroup>${sheet.columns.map(n=>`<col style="width:${(n/width*100).toFixed(3)}%">`).join("")}</colgroup>`+
      (headers>0?`<thead>${rows.slice(0,headers).join("")}</thead>`:"")+`<tbody>${rows.slice(Math.max(0,headers)).join("")}</tbody></table></section>`;
  }).join("");
  return {body,css:base+[...rules.values()].map(({name,css})=>`.sheet .${name}{${css}}`).join("\n")};
}

export function servicePrintHtml(doc) {
  const {body,css}=sheetMarkup(doc);
  const [sheet]=formSheets(doc), {left,right,top,bottom,w}=pageSize(sheet);
  const page=`
  @page{size:A4 ${sheet.landscape?"landscape":"portrait"};margin:${pt(top)} ${pt(right)} ${pt(bottom)} ${pt(left)}}
  body{margin:0}
  .sheet+.sheet{break-before:page}
  @media screen{html{background:#eaeaea}body{width:${pt(w)};padding:${pt(top)} ${pt(right)} ${pt(bottom)} ${pt(left)};box-sizing:border-box;background:#fff;margin:6mm auto}.sheet+.sheet{margin-top:12mm}}
  @media print{*{-webkit-print-color-adjust:exact;print-color-adjust:exact}}`;
  return `<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>${esc(doc.filename)}</title><style>${css}${page}</style></head><body>${body}</body></html>`;
}
