import { escXml, unzip, zipStored } from "./addPlanHwpx.js";

// 기존 한글 문서에서 판형, 글꼴 및 표 서식만 사용한다. 본문과 파일 속성, 미리보기는 새로 만든다.
const required = value => {
  if (!value) throw new Error("프로젝트 한글 서식을 읽을 수 없습니다.");
  return value;
};
const bodyWidth = 50400; // A4, 좌우 여백 16 mm
const ink = "#153832";
function styles(xml) {
  // 학교 공통 양식에서 문서 본문에 사용할 서식만 조정한다.
  const fonts = {1:[1000,"#182F34"],2:[950,"#182F34"],12:[1100,ink],19:[1850,ink],26:[950,ink]};
  return xml.replace(/<hh:charPr id="(1|2|12|19|26)"[\s\S]*?<\/hh:charPr>/g,(match,id)=>{
    const [height,color] = fonts[id];
    return match.replace(/height="\d+"/,'height="'+height+'"').replace(/textColor="[^"]+"/,'textColor="'+color+'"')
      .replace(/<hh:fontRef [^>]+>/,tag=>tag.replace(/"\d+"/g,'"0"'));
  }).replace(/<hh:borderFill id="(4|12)"[\s\S]*?<\/hh:borderFill>/g,m=>
    m.replaceAll('color="#000000"','color="#88A49F"').replace(/faceColor="[^"]+"/,'faceColor="#E4F2ED"'))
    .replace(/<hh:paraPr id="(25|28)"[\s\S]*?<\/hh:paraPr>/g,(m,id)=>
      m.replace('keepWithNext="0"','keepWithNext="1"')
        .replace(/<hc:prev value="\d+"/g,'<hc:prev value="'+(id==="28"?900:0)+'"')
        .replace(/<hc:next value="\d+"/g,'<hc:next value="'+(id==="28"?400:850)+'"'));
}

function section(xml,doc) {
  const prefix = required(xml.match(/^[\s\S]*?<hs:sec\b[^>]*>/)?.[0]);
  const layout = required(xml.match(/<hp:secPr\b[\s\S]*?<\/hp:secPr><hp:ctrl><hp:colPr\b[^>]*\/><\/hp:ctrl>/)?.[0])
    .replace(/<hp:margin [^>]+\/>/,'<hp:margin header="0" footer="0" gutter="0" left="4535" right="4535" top="4252" bottom="4252"/>');
  let nextId = 1;
  const paragraph = (content,para) => `<hp:p id="${nextId++}" paraPrIDRef="${para}" styleIDRef="0" pageBreak="0" columnBreak="0" merged="0">${content}</hp:p>`;
  const run = (content,font) => `<hp:run charPrIDRef="${font}">${content}</hp:run>`;
  const text = (value,font=1,para=0) => value.split("\n").map(line=>
    paragraph(run("<hp:t>"+escXml(line)+"</hp:t>",font),para)).join("");
  // 행을 정해진 개수로 자르지 않고 한글에서 쪽마다 제목 줄을 반복하도록 한다.
  function table({headers,rows,widths}) {
    const id = nextId++;
    const rowHeight = 2050;
    const lines = [headers,...rows].map((row,r)=>{
      const cells = row.map((value,c)=>{
        const width = bodyWidth*widths[c]/100;
        return `<hp:tc name="" header="${r===0?1:0}" hasMargin="1" protect="0" editable="0" dirty="0" borderFillIDRef="${r===0?12:4}">`+
          '<hp:subList id="" textDirection="HORIZONTAL" lineWrap="BREAK" vertAlign="CENTER" linkListIDRef="0" linkListNextIDRef="0" textWidth="0" textHeight="0" hasTextRef="0" hasNumRef="0">'+
          text(value,r===0?26:2,27)+'</hp:subList>'+
          `<hp:cellAddr colAddr="${c}" rowAddr="${r}"/><hp:cellSpan colSpan="1" rowSpan="1"/><hp:cellSz width="${width}" height="${rowHeight}"/>`+
          '<hp:cellMargin left="240" right="240" top="280" bottom="280"/></hp:tc>';
      });
      return "<hp:tr>"+cells.join("")+"</hp:tr>";
    });
    const tbl = `<hp:tbl id="${id}" zOrder="${id}" numberingType="TABLE" textWrap="TOP_AND_BOTTOM" textFlow="BOTH_SIDES" lock="0" dropcapstyle="None" pageBreak="CELL" repeatHeader="1" rowCnt="${lines.length}" colCnt="${headers.length}" cellSpacing="0" borderFillIDRef="4" noAdjust="0">`+
      `<hp:sz width="${bodyWidth}" widthRelTo="ABSOLUTE" height="${rowHeight*lines.length}" heightRelTo="ABSOLUTE" protect="0"/>`+
      '<hp:pos treatAsChar="1" affectLSpacing="0" flowWithText="1" allowOverlap="0" holdAnchorAndSO="0" vertRelTo="PARA" horzRelTo="PARA" vertAlign="TOP" horzAlign="LEFT" vertOffset="0" horzOffset="0"/>'+
      '<hp:outMargin left="0" right="0" top="0" bottom="260"/><hp:inMargin left="240" right="240" top="280" bottom="280"/>'+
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
  body.push(text("20       년      월      일",1,20),text(doc.sign,1,20));
  return prefix+body.join("")+"</hs:sec>";
}

export async function buildProjectHwpx(template,doc) {
  const files = new Map((await unzip(template)).map(f=>[f.name,f.bytes]));
  const decode = name => new TextDecoder().decode(required(files.get(name)));
  const encode = text => new TextEncoder().encode(text);
  const manifest = decode("Contents/content.hpf");
  required(manifest.includes("<opf:metadata>") && manifest.includes("</opf:metadata>"));
  const keep = ["mimetype","version.xml","settings.xml","META-INF/container.rdf","META-INF/container.xml","META-INF/manifest.xml"];
  return zipStored([
    ...keep.map(name=>({name,bytes:required(files.get(name))})),
    {name:"Contents/content.hpf",bytes:encode(manifest.replace(/<opf:metadata>[\s\S]*?<\/opf:metadata>/,
      ()=>"<opf:metadata><opf:title>"+escXml(doc.title)+"</opf:title><opf:language>ko</opf:language></opf:metadata>"))},
    {name:"Contents/header.xml",bytes:encode(styles(decode("Contents/header.xml")))},
    {name:"Contents/section0.xml",bytes:encode(section(decode("Contents/section0.xml"),doc))},
    {name:"Preview/PrvText.txt",bytes:encode(doc.banner+"\n"+doc.title)},
  ]);
}
