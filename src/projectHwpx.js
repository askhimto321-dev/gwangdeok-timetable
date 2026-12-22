import { escXml, unzip, zipStored } from "./addPlanHwpx.js";
import { photoPages } from "./projectPhotoPages.js";
import { serviceSection, serviceStyles } from "./serviceHwpx.js";

// 기존 한글 문서에서 판형, 글꼴 및 표 서식만 사용한다. 본문과 파일 속성, 미리보기는 새로 만든다.
const required = value => {
  if (!value) throw new Error("프로젝트 한글 서식을 읽을 수 없습니다.");
  return value;
};
const bodyWidth = 50400; // A4, 좌우 여백 16 mm
const bodyHeight = 84186-2*4252; // 위아래 여백 15 mm
const cellFont = 950, horizontalPad = 240, verticalPad = 280, bottomGap = 260;
const cellMargin = `left="${horizontalPad}" right="${horizontalPad}" top="${verticalPad}" bottom="${verticalPad}"`;
const ink = "#153832";

// 표를 처음 열었을 때도 날짜·시간 두 줄과 긴 활동 기록이 들어가도록 최소 높이를 잡는다.
// 원문에는 줄바꿈을 끼워 넣지 않고, 실제 글꼴에 따른 추가 줄바꿈은 한글이 계산한다.
function cellHeight(value,width) {
  const inner = width-2*horizontalPad;
  let lines = 1, used = 0;
  for (const ch of value) {
    if (ch==="\n") { lines++; used=0; continue; }
    const size = /[ ,.:-]/.test(ch) ? 320 : /[0-9]/.test(ch) ? 570 : /[a-zA-Z]/.test(ch) ? 700 : cellFont;
    if (used+size>inner) { lines++; used=0; }
    used += size;
  }
  // 130% 줄간격에 테두리와 반올림 오차를 위한 1pt를 더한다.
  return Math.max(2050, 2*verticalPad+lines*cellFont*130/100+100);
}

function styles(xml) {
  // 학교 공통 양식에서 문서 본문에 사용할 서식만 조정한다.
  const fonts = {1:[1000,"#182F34"],2:[cellFont,"#182F34"],12:[1100,ink],19:[1850,ink],26:[cellFont,ink]};
  return xml.replace(/<hh:charPr id="(1|2|12|19|26)"[\s\S]*?<\/hh:charPr>/g,(match,id)=>{
    const [height,color] = fonts[id];
    return match.replace(/height="\d+"/,'height="'+height+'"').replace(/textColor="[^"]+"/,'textColor="'+color+'"')
      .replace(/<hh:fontRef [^>]+>/,tag=>tag.replace(/"\d+"/g,'"0"'));
  }).replace(/<hh:borderFill id="(4|12)"[\s\S]*?<\/hh:borderFill>/g,m=>
    m.replaceAll('color="#000000"','color="#88A49F"').replace(/faceColor="[^"]+"/,'faceColor="#E4F2ED"'))
    // 긴 소감은 쪽 경계에서 이어 쓰되 문단의 첫 줄·마지막 줄만 홀로 남기지 않는다.
    .replace(/<hh:paraPr id="0"[\s\S]*?<\/hh:paraPr>/,m=>
      m.replace('widowOrphan="0"','widowOrphan="1"').replaceAll('"KEEP_WORD"','"BREAK_WORD"'))
    .replace(/<hh:paraPr id="(20|25|28)"[\s\S]*?<\/hh:paraPr>/g,(m,id)=>{
      // 원본의 내어쓰기와 글머리표는 쓰지 않는다. 서명일과 서명란은 함께 넘긴다.
      m = m.replace('keepWithNext="0"','keepWithNext="1"')
        .replace('type="BULLET"', 'type="NONE"');
      if (id==="20") return m.replace(/<hc:intent value="-?\d+"/g,'<hc:intent value="0"');
      // 학교 양식은 호환용 기본값에 2016 문단 여백의 두 배를 기록한다.
      return m.replace(/<hp:(case|default)\b[\s\S]*?<\/hp:\1>/g,(part,tag)=>{
        const scale = tag==="default" ? 2 : 1;
        return part.replace(/<hc:prev value="\d+"/,'<hc:prev value="'+scale*(id==="28"?900:0)+'"')
          .replace(/<hc:next value="\d+"/,'<hc:next value="'+scale*(id==="28"?400:850)+'"');
      });
    });
}

// 사진과 설명은 한 쌍으로 넘긴다. 마지막 서명은 다음 쪽의 사진 제목에 딸려가지 않게 한다.
function photoStyles(xml) {
  const first = Number(required(xml.match(/<hh:paraProperties itemCnt="(\d+)"/)?.[1]));
  const centered = required(xml.match(/<hh:paraPr id="21"[\s\S]*?<\/hh:paraPr>/)?.[0]);
  const right = required(xml.match(/<hh:paraPr id="20"[\s\S]*?<\/hh:paraPr>/)?.[0]);
  const image = centered.replace('id="21"',`id="${first}"`).replace('keepWithNext="0"','keepWithNext="1"')
    .replaceAll('type="PERCENT" value="150"','type="PERCENT" value="100"');
  const caption = centered.replace('id="21"',`id="${first+1}"`).replace('keepLines="0"','keepLines="1"')
    .replaceAll('"KEEP_WORD"','"BREAK_WORD"')
    .replace(/<hp:(case|default)\b[\s\S]*?<\/hp:\1>/g,(part,tag)=>{
      const scale = tag==="default" ? 2 : 1;
      return part.replace('<hc:prev value="0"',`<hc:prev value="${scale*500}"`)
        .replace('<hc:next value="0"',`<hc:next value="${scale*1200}"`);
    });
  const signature = right.replace('id="20"',`id="${first+2}"`).replace('keepWithNext="1"','keepWithNext="0"');
  return {image:first,caption:first+1,signature:first+2,
    xml:xml.replace(/<hh:paraProperties itemCnt="\d+"/,`<hh:paraProperties itemCnt="${first+3}"`)
      .replace("</hh:paraProperties>",()=>image+caption+signature+"</hh:paraProperties>")};
}

function photoBytes(photo) {
  const prefix = "data:image/jpeg;base64,";
  const valid = Number.isSafeInteger(photo.width) && photo.width>0 && Number.isSafeInteger(photo.height) && photo.height>0;
  if (valid && photo.dataUrl?.startsWith(prefix)) {
    const bytes = Uint8Array.from(atob(photo.dataUrl.slice(prefix.length)),ch=>ch.charCodeAt(0));
    if (bytes[0]===255 && bytes[1]===216 && bytes[2]===255 && bytes.at(-2)===255 && bytes.at(-1)===217) return bytes;
  }
  throw new Error("활동 사진을 불러오지 못했습니다. 보고서의 사진을 확인하세요.");
}

function picture(photo,index,id,maxWidth,maxHeight) {
  // A4 본문에서 제목, 설명(80자), 위아래 간격을 뺀 영역에 원본 비율로 맞춘다.
  const scale = Math.min(maxWidth/photo.width, maxHeight/photo.height);
  const w = Math.max(1,Math.round(photo.width*scale)), h = Math.max(1,Math.round(photo.height*scale));
  // 자르기 좌표는 표시 크기가 아닌 원본 96 dpi 기준 한글 단위이다.
  const sourceW = photo.width*75, sourceH = photo.height*75;
  const identity = 'e1="1" e2="0" e3="0" e4="0" e5="1" e6="0"';
  const margin = 'left="0" right="0" top="0" bottom="0"';
  return `<hp:pic id="${id}" zOrder="${id}" numberingType="PICTURE" textWrap="TOP_AND_BOTTOM" textFlow="BOTH_SIDES" lock="0" dropcapstyle="None" href="" groupLevel="0" instid="${id}" reverse="0">`+
    `<hp:offset x="0" y="0"/><hp:orgSz width="${w}" height="${h}"/><hp:curSz width="${w}" height="${h}"/>`+
    `<hp:flip horizontal="0" vertical="0"/><hp:rotationInfo angle="0" centerX="${Math.floor(w/2)}" centerY="${Math.floor(h/2)}" rotateimage="0"/>`+
    `<hp:renderingInfo><hc:transMatrix ${identity}/><hc:scaMatrix ${identity}/><hc:rotMatrix ${identity}/></hp:renderingInfo>`+
    `<hc:img binaryItemIDRef="image${index}" bright="0" contrast="0" effect="REAL_PIC" alpha="0"/>`+
    `<hp:imgRect><hc:pt0 x="0" y="0"/><hc:pt1 x="${w}" y="0"/><hc:pt2 x="${w}" y="${h}"/><hc:pt3 x="0" y="${h}"/></hp:imgRect>`+
    `<hp:imgClip left="0" right="${sourceW}" top="0" bottom="${sourceH}"/><hp:inMargin ${margin}/>`+
    `<hp:imgDim dimwidth="${sourceW}" dimheight="${sourceH}"/><hp:effects/>`+
    `<hp:sz width="${w}" widthRelTo="ABSOLUTE" height="${h}" heightRelTo="ABSOLUTE" protect="0"/>`+
    '<hp:pos treatAsChar="1" affectLSpacing="0" flowWithText="1" allowOverlap="0" holdAnchorAndSO="0" vertRelTo="PARA" horzRelTo="COLUMN" vertAlign="TOP" horzAlign="CENTER" vertOffset="0" horzOffset="0"/>'+
    `<hp:outMargin ${margin}/></hp:pic><hp:t/>`;
}

function section(xml,doc,format) {
  const prefix = required(xml.match(/^[\s\S]*?<hs:sec\b[^>]*>/)?.[0]);
  const layout = required(xml.match(/<hp:secPr\b[\s\S]*?<\/hp:secPr><hp:ctrl><hp:colPr\b[^>]*\/><\/hp:ctrl>/)?.[0])
    .replace(/<hp:margin [^>]+\/>/,'<hp:margin header="0" footer="0" gutter="0" left="4535" right="4535" top="4252" bottom="4252"/>');
  let nextId = 1;
  const paragraph = (content,para,pageBreak=0) => `<hp:p id="${nextId++}" paraPrIDRef="${para}" styleIDRef="0" pageBreak="${pageBreak}" columnBreak="0" merged="0">${content}</hp:p>`;
  const run = (content,font) => `<hp:run charPrIDRef="${font}">${content}</hp:run>`;
  const text = (value,font=1,para=0) => value.split("\n").map(line=>
    paragraph(run("<hp:t>"+escXml(line)+"</hp:t>",font),para)).join("");
  if (doc.serviceForm) {
    return prefix+serviceSection(doc,format,{layout,paragraph,run,text,picture,id:()=>nextId++})+"</hs:sec>";
  }
  // 행을 정해진 개수로 자르지 않고 한글에서 쪽마다 제목 줄을 반복하도록 한다.
  function table({headers,rows,widths}) {
    const id = nextId++;
    const columns = widths.map(percent=>bodyWidth*percent/100);
    const values = [headers,...rows];
    const heights = values.map(row=>Math.max(...row.map((value,c)=>cellHeight(value,columns[c]))));
    const height = heights.reduce((sum,h)=>sum+h,0);
    // 한 쪽보다 긴 표는 글자처럼 묶지 않는다. 한 셀도 한 쪽을 넘으면 셀 안에서 이어 쓴다.
    const splitCell = heights.slice(1).some(h=>h+heights[0]+bottomGap>bodyHeight);
    const lines = values.map((row,r)=>{
      const cells = row.map((value,c)=>{
        return `<hp:tc name="" header="${r===0?1:0}" hasMargin="1" protect="0" editable="0" dirty="0" borderFillIDRef="${r===0?12:4}">`+
          '<hp:subList id="" textDirection="HORIZONTAL" lineWrap="BREAK" vertAlign="CENTER" linkListIDRef="0" linkListNextIDRef="0" textWidth="0" textHeight="0" hasTextRef="0" hasNumRef="0">'+
          text(value,r===0?26:2,27)+'</hp:subList>'+
          `<hp:cellAddr colAddr="${c}" rowAddr="${r}"/><hp:cellSpan colSpan="1" rowSpan="1"/><hp:cellSz width="${columns[c]}" height="${heights[r]}"/>`+
          `<hp:cellMargin ${cellMargin}/></hp:tc>`;
      });
      return "<hp:tr>"+cells.join("")+"</hp:tr>";
    });
    const tbl = `<hp:tbl id="${id}" zOrder="${id}" numberingType="TABLE" textWrap="TOP_AND_BOTTOM" textFlow="BOTH_SIDES" lock="0" dropcapstyle="None" pageBreak="${splitCell?"TABLE":"CELL"}" repeatHeader="1" rowCnt="${lines.length}" colCnt="${headers.length}" cellSpacing="0" borderFillIDRef="4" noAdjust="0">`+
      `<hp:sz width="${bodyWidth}" widthRelTo="ABSOLUTE" height="${height}" heightRelTo="ABSOLUTE" protect="0"/>`+
      `<hp:pos treatAsChar="${height+bottomGap>bodyHeight?0:1}" affectLSpacing="0" flowWithText="1" allowOverlap="0" holdAnchorAndSO="0" vertRelTo="PARA" horzRelTo="PARA" vertAlign="TOP" horzAlign="LEFT" vertOffset="0" horzOffset="0"/>`+
      `<hp:outMargin left="0" right="0" top="0" bottom="${bottomGap}"/><hp:inMargin ${cellMargin}/>`+
      lines.join("")+"</hp:tbl>";
    return paragraph(run(tbl+"<hp:t/>",1),11);
  }
  const body = [paragraph(run(layout,1)+run("<hp:t>"+escXml(doc.banner)+"</hp:t>",26),21),text(doc.title,19,25)];
  for (const block of doc.blocks) {
    if (block.label) body.push(text(block.label,12,28));
    body.push(block.headers ? table(block) : text(block.text));
  }
  body.push(text("",2,11));
  if (doc.notice) body.push(text(doc.notice,1,20));
  body.push(text(doc.signDate||"20       년      월      일",1,20),text(doc.sign,1,format.signature??20));
  let index = 0;
  for (const page of photoPages(doc.photos||[])) {
    body.push(paragraph(run("<hp:t>활동 사진</hp:t>",19),25,1));
    for (const photo of page) {
      const label = "사진 "+(++index)+(photo.caption ? "    "+photo.caption : "");
      body.push(paragraph(run(picture(photo,index,nextId++,bodyWidth-500,page.length>1?28000:59500),1),format.image),
        text(label,26,format.caption));
    }
  }
  return prefix+body.join("")+"</hs:sec>";
}

export async function buildProjectHwpx(template,doc) {
  const files = new Map((await unzip(template)).map(f=>[f.name,f.bytes]));
  const decode = name => new TextDecoder().decode(required(files.get(name)));
  const encode = text => new TextEncoder().encode(text);
  let manifest = decode("Contents/content.hpf");
  required(manifest.includes("<opf:metadata>") && manifest.includes("</opf:metadata>"));
  const images = (doc.photos||[]).map((photo,i)=>({name:`BinData/image${i+1}.jpg`,bytes:photoBytes(photo)}));
  const header = styles(decode("Contents/header.xml"));
  const format = doc.serviceForm ? serviceStyles(header,doc.serviceForm.kind) : images.length ? photoStyles(header) : {xml:header};
  if (images.length) {
    required(manifest.includes("</opf:manifest>"));
    const items = images.map(({name},i)=>`<opf:item id="image${i+1}" href="${name}" media-type="image/jpeg" isEmbeded="1"/>`);
    manifest = manifest.replace("</opf:manifest>",items.join("")+"</opf:manifest>");
  }
  const keep = ["mimetype","version.xml","settings.xml","META-INF/container.rdf","META-INF/container.xml","META-INF/manifest.xml"];
  return zipStored([
    ...keep.map(name=>({name,bytes:required(files.get(name))})),
    {name:"Contents/content.hpf",bytes:encode(manifest.replace(/<opf:metadata>[\s\S]*?<\/opf:metadata>/,
      ()=>"<opf:metadata><opf:title>"+escXml(doc.title)+"</opf:title><opf:language>ko</opf:language></opf:metadata>"))},
    {name:"Contents/header.xml",bytes:encode(format.xml)},
    {name:"Contents/section0.xml",bytes:encode(section(decode("Contents/section0.xml"),doc,format))},
    ...images,
    {name:"Preview/PrvText.txt",bytes:encode(doc.banner+"\n"+doc.title)},
  ]);
}
