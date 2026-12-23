// 학교 양식을 HWPX(OWPML) 표로 옮긴다. 글꼴·자간·여백은 formSheet의 값을 문서 머리말에 추가해 쓴다.
import { escXml } from "./addPlanHwpx.js";
import { faces, measure, para, sum } from "./formSheet.js";
import { formSheets } from "./projectSheets.js";

const languages=["HANGUL","LATIN","HANJA","JAPANESE","OTHER","SYMBOL","USER"];
const all=value=>languages.map(l=>`${l.toLowerCase()}="${value}"`).join(" ");
const widths=["0.1","0.12","0.15","0.2","0.25","0.3","0.4","0.5"];
const kinds={0:"NONE",1:"SOLID",3:"DOT",8:"DOUBLE_SLIM"};
const need=value=>{
  if(!value)throw new Error("한글 문서의 표 서식을 읽을 수 없습니다.");
  return value;
};

export function serviceStyles(xml,doc) {
  // 양식 글꼴이 언어별 글꼴 목록에 없으면 뒤에 추가한다.
  const fontIds={};
  xml=xml.replace(/<hh:fontface lang="(\w+)" fontCnt="(\d+)">([\s\S]*?)<\/hh:fontface>/g,(match,lang,count,body)=>{
    let next=Number(count), added="";
    for(const [key,{name,panose}] of Object.entries(faces)) {
      const id=body.match(new RegExp(`<hh:font id="(\\d+)" face="${name}"`))?.[1] ?? String(next++);
      (fontIds[key]??={})[lang]=id;
      if(Number(id)<Number(count))continue;
      added+=`<hh:font id="${id}" face="${name}" type="TTF" isEmbedded="0"><hh:typeInfo familyType="FCAT_GOTHIC" weight="${panose[2]}" proportion="${panose[3]}" contrast="${panose[4]}" strokeVariation="${panose[5]}" armStyle="${panose[6]}" letterform="${panose[7]}" midline="${panose[8]}" xHeight="${panose[9]}"/></hh:font>`;
    }
    return `<hh:fontface lang="${lang}" fontCnt="${next}">${body}${added}</hh:fontface>`;
  });
  need(fontIds.malgun?.HANGUL);
  const list=(name,item,make)=>{
    const first=Number(need(xml.match(new RegExp(`<hh:${name} itemCnt="(\\d+)"`))?.[1]));
    const start=name==="borderFills" ? first+1 : first;
    const ids=new Map(), made=[];
    return {id(value){
      const key=JSON.stringify(value);
      if(!ids.has(key)){ids.set(key,start+ids.size);made.push(make(value,ids.get(key)));}
      return ids.get(key);
    },write(text){
      return text.replace(`<hh:${name} itemCnt="${first}"`,`<hh:${name} itemCnt="${first+made.length}"`)
        .replace(`</hh:${name}>`,()=>made.join("")+`</hh:${name}>`);
    }};
  };
  const chars=list("charProperties","charPr",({face,size,bold,italic,gap},id)=>
    `<hh:charPr id="${id}" height="${size}" textColor="#000000" shadeColor="none" useFontSpace="0" useKerning="0" symMark="NONE" borderFillIDRef="2">`+
    `<hh:fontRef ${languages.map(l=>`${l.toLowerCase()}="${fontIds[face][l]}"`).join(" ")}/><hh:ratio ${all(100)}/><hh:spacing ${all(gap)}/>`+
    `<hh:relSz ${all(100)}/><hh:offset ${all(0)}/>${italic?"<hh:italic/>":""}${bold?"<hh:bold/>":""}`+
    '<hh:underline type="NONE" shape="SOLID" color="#000000"/><hh:strikeout shape="NONE" color="#000000"/><hh:outline type="NONE"/><hh:shadow type="NONE" color="#C0C0C0" offsetX="10" offsetY="10"/></hh:charPr>');
  const basePara=need(xml.match(/<hh:paraPr id="11"[\s\S]*?<\/hh:paraPr>/)?.[0]);
  const paragraphs=list("paraProperties","paraPr",({align,line,left=0,right=0,indent=0},id)=>
    basePara.replace('id="11"',`id="${id}"`).replaceAll('"KEEP_WORD"','"BREAK_WORD"')
      .replace('horizontal="LEFT"',`horizontal="${align.toUpperCase()}"`)
      .replace(/type="PERCENT" value="\d+"/g,`type="PERCENT" value="${line}"`)
      // HWP 5 호환값은 실제 여백의 두 배로 적는다.
      .replace(/<hp:(case|default)\b[\s\S]*?<\/hp:\1>/g,(part,tag)=>{
        const scale=tag==="default"?1:2;
        const set=(text,name,value)=>text.replace(new RegExp(`<hc:${name} value="-?\\d+"`),`<hc:${name} value="${Math.round(value/scale)}"`);
        return set(set(set(part,"intent",indent),"left",left),"right",right);
      }));
  const baseBorder=need(xml.match(/<hh:borderFill id="4"[\s\S]*?<\/hh:borderFill>/)?.[0]);
  const borders=list("borderFills","borderFill",({edges,fill},id)=>baseBorder.replace('id="4"',`id="${id}"`)
    .replace(/<hh:(left|right|top|bottom)Border [^>]*\/>/g,(_,side)=>{
      const [type,width,color]=edges[side];
      return `<hh:${side}Border type="${kinds[type]}" width="${widths[width]} mm" color="#${color}"/>`;
    }).replace(/<hc:fillBrush>[\s\S]*?<\/hc:fillBrush>/,"")
    .replace("</hh:borderFill>",(fill?`<hc:fillBrush><hc:winBrush faceColor="#${fill}" hatchColor="#999999" alpha="0"/></hc:fillBrush>`:"")+"</hh:borderFill>"));
  const none=[0,1,"000000"];
  const format={sheets:formSheets(doc),
    char:({face,size,bold,italic,gap})=>chars.id({face,size,bold,italic,gap}),
    para:({align,line,left=0,right=0,indent=0})=>paragraphs.id({align,line,left,right,indent}),
    border:({edges:{left,right,top,bottom},fill})=>borders.id({edges:{left,right,top,bottom},fill})};
  format.holder=format.para({align:"center",line:100});
  format.frame=format.border({edges:{left:none,right:none,top:none,bottom:none},fill:null});
  // 본문을 한 번 훑어 쓰이는 서식 번호를 모두 만든 뒤 머리말을 쓴다.
  for(const sheet of format.sheets) {
    if(sheet.mark){format.char(sheet.markFont);format.para({align:"left",line:130});}
    for(const {cells} of sheet.rows)for(const c of cells) {
      format.border(c);
      for(const p of c.content){format.para(p);for(const r of p.runs)format.char(r.font);}
    }
  }
  return {...format,xml:borders.write(paragraphs.write(chars.write(xml)))};
}

const margin=([left,right,top,bottom])=>`left="${left}" right="${right}" top="${top}" bottom="${bottom}"`;
function table(sheet,format,{id,run,paragraph,picture}) {
  const {grid,width,height,split}=measure(sheet), tableId=id();
  const headers=sheet.rows.findIndex(row=>!row.repeat);
  const write=p=>paragraph(p.runs.map((r,i)=>r.text || i===0 && p.runs.length===1 ?
    run("<hp:t>"+escXml(r.text)+"</hp:t>",format.char(r.font)) : "").join(""),format.para(p));
  const rows=grid.map(({cells},r)=>"<hp:tr>"+cells.map(c=>{
    const h=sum(grid.slice(r,r+c.rowSpan).map(row=>row.height));
    const value=c.image ? paragraph(run(picture(c.image,c.index,id(),c.inner-120,h-1000),1),format.holder) :
      c.content.map(write).join("");
    return `<hp:tc name="" header="${r<headers?1:0}" hasMargin="1" protect="0" editable="0" dirty="0" borderFillIDRef="${format.border(c)}">`+
      `<hp:subList id="" textDirection="HORIZONTAL" lineWrap="BREAK" vertAlign="${c.valign==="top"?"TOP":"CENTER"}" linkListIDRef="0" linkListNextIDRef="0" textWidth="0" textHeight="0" hasTextRef="0" hasNumRef="0">${value}</hp:subList>`+
      `<hp:cellAddr colAddr="${c.pos}" rowAddr="${r}"/><hp:cellSpan colSpan="${c.span}" rowSpan="${c.rowSpan}"/><hp:cellSz width="${c.width}" height="${h}"/>`+
      `<hp:cellMargin ${margin(c.pad)}/></hp:tc>`;
  }).join("")+"</hp:tr>").join("");
  // 긴 회차·소감은 셀 안에서 다음 쪽으로 이어 쓰도록 한다.
  return `<hp:tbl id="${tableId}" zOrder="${tableId}" numberingType="TABLE" textWrap="TOP_AND_BOTTOM" textFlow="BOTH_SIDES" lock="0" dropcapstyle="None" pageBreak="${split?"TABLE":"CELL"}" repeatHeader="1" rowCnt="${grid.length}" colCnt="${sheet.columns.length}" cellSpacing="0" borderFillIDRef="${format.frame}" noAdjust="0">`+
    `<hp:sz width="${width}" widthRelTo="ABSOLUTE" height="${height}" heightRelTo="ABSOLUTE" protect="0"/>`+
    `<hp:pos treatAsChar="${split?0:1}" affectLSpacing="0" flowWithText="1" allowOverlap="0" holdAnchorAndSO="0" vertRelTo="PARA" horzRelTo="PARA" vertAlign="TOP" horzAlign="CENTER" vertOffset="0" horzOffset="0"/>`+
    `<hp:outMargin left="0" right="0" top="0" bottom="0"/><hp:inMargin ${margin([141,141,141,141])}/>${rows}</hp:tbl>`;
}

export function serviceSection(format,writer) {
  const {layout,run,paragraph}=writer;
  const [{margins:[left,right,top,bottom,header,footer],landscape}]=format.sheets;
  // 가로 용지도 너비와 높이는 세로 A4 그대로 두고 방향 값만 바꾼다.
  const section=layout.replace(/<hp:margin [^>]+\/>/,
    `<hp:margin header="${header}" footer="${footer}" gutter="0" left="${left}" right="${right}" top="${top}" bottom="${bottom}"/>`)
    .replace(/landscape="\w+"/,`landscape="${landscape?"NARROWLY":"WIDELY"}"`);
  return format.sheets.map((sheet,i)=>{
    const setup=i===0 ? run(section,1) : "";
    const mark=sheet.mark ? paragraph(setup+run("<hp:t>"+escXml(sheet.mark)+"</hp:t>",format.char(sheet.markFont)),
      format.para(para("",sheet.markFont,{align:"left",line:130})),i?1:0) : "";
    return mark+paragraph((mark?"":setup)+run(table(sheet,format,writer)+"<hp:t/>",1),format.holder,!mark&&i?1:0);
  }).join("");
}
