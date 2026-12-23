// 프로젝트 표를 A4로 조판한다. 입력 내용이나 글꼴을 외부 서비스로 보내지 않는다.
// PDF 연산자는 ASCII만 쓰고, 문서 글자는 글꼴의 문자 코드로만 참조한다.
import { drawServicePdf } from "./servicePdf.js";
import { fontStack } from "./formSheet.js";
import { photoPages } from "./projectPhotoPages.js";
const pageWidth=595.28, pageHeight=841.89, margin=45, bottom=785;
const width=pageWidth-2*margin;
const ink=".08 .17 .2", gray=".3 .3 .3", green=".07 .31 .27", rule=".57 .68 .66";
const num=n=>Number(n.toFixed(3));
const hex=(n,length=2)=>n.toString(16).padStart(length,"0");
const ref=id=>id+" 0 R";
const stream=data=>`<< /Length ${data.length} >>\nstream\n${data}\nendstream`;

// JPEG는 재압축 없이 이진 스트림으로 넣는다. 객체의 위치는 실제 바이트 수 기준이다.
function jpegObject({dataUrl,width,height}) {
  const bytes=Uint8Array.from(atob(dataUrl.split(",")[1]),c=>c.charCodeAt(0));
  return [`<< /Type /XObject /Subtype /Image /Width ${width} /Height ${height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${bytes.length} >>\nstream\n`,
    bytes,"\nendstream"];
}
function pdfFile(objects) {
  const encoder=new TextEncoder(), parts=[];
  let length=0,index="0000000000 65535 f \n";
  function append(data) {
    const bytes=typeof data==="string" ? encoder.encode(data) : data;
    parts.push(bytes);
    length+=bytes.length;
  }
  append("%PDF-1.4\n");
  append(Uint8Array.of(37,226,227,207,211,10)); // PDF 이진 본문 표시
  objects.forEach((o,i)=>{
    index+=String(length).padStart(10,"0")+" 00000 n \n";
    append((i+1)+" 0 obj\n");
    if(Array.isArray(o)) o.forEach(append);
    else append(o);
    append("\nendobj\n");
  });
  const count=objects.length+1;
  append(`xref\n0 ${count}\n${index}trailer\n<< /Size ${count} /Root 1 0 R >>\nstartxref\n${length}\n%%EOF\n`);
  const pdf=new Uint8Array(length);
  let offset=0;
  for(const part of parts) { pdf.set(part,offset); offset+=part.length; }
  return pdf;
}

// 브라우저에서 사용한 글자만 고해상도 마스크로 그려 넣는다. 받는 기기의
// 한글 글꼴 설치 여부와 무관하며 ToUnicode를 통해 선택과 검색이 가능하다.
function fontBook(canvas) {
  canvas.width=144; canvas.height=120;
  const ctx=canvas.getContext("2d",{willReadFrequently:true});
  if(!ctx) throw new Error("PDF용 글꼴을 준비하지 못했습니다. 인쇄 버튼에서 PDF로 저장해 주세요.");
  const fonts=[], styles=new Map();
  const plain={face:"malgun",bold:false}, strong={face:"malgun",bold:true};
  let total=0;
  function glyph(char,font) {
    const {face,bold,italic}=font===true?strong:font||plain;
    const key=face+(bold?"b":"")+(italic?"i":"");
    if(!styles.has(key)) styles.set(key,new Map());
    const cache=styles.get(key);
    if(cache.has(char)) return cache.get(char);
    ctx.font=(italic?"italic ":"")+(bold?"bold ":"")+"96px "+fontStack(face);
    const w=Math.round(ctx.measureText(char).width*1000/96);
    const entry={char,w,font:Math.floor(total++/255)};
    const set=fonts[entry.font]??=[];
    entry.code=hex(set.push(entry));
    cache.set(char,entry);
    if(char===" ") entry.proc=w+" 0 d0";
    else {
      ctx.clearRect(0,0,144,120);
      ctx.fillText(char,12,96);
      const pixels=ctx.getImageData(0,0,144,120).data;
      let mask="", byte=0;
      for(let i=3;i<pixels.length;i+=4) {
        byte=(byte<<1)|(pixels[i]>=128?1:0);
        if(i%32===31) { mask+=hex(byte); byte=0; }
      }
      entry.proc=`${w} 0 -125 -250 1375 1000 d1\nq 1500 0 0 1250 -125 -250 cm\nBI /W 144 /H 120 /IM true /BPC 1 /D [1 0] /F /AHx ID\n${mask}>\nEI\nQ`;
    }
    return entry;
  }
  const shape=(line,font=false)=>Array.from(line,c=>glyph(c,font));
  function write(add) {
    return fonts.map((font,i)=>{
      const names=font.map(g=>"/g"+g.code);
      const codes=font.map((g,j)=>names[j]+" "+ref(add(stream(g.proc))));
      const cmap=["/CIDInit /ProcSet findresource begin 12 dict begin begincmap",
        "/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def",
        "/CMapName /ProjectUCS def /CMapType 2 def 1 begincodespacerange <00> <ff> endcodespacerange"];
      for(let j=0;j<font.length;j+=100) {
        const group=font.slice(j,j+100);
        cmap.push(group.length+" beginbfchar");
        for(const g of group) {
          const utf16=g.char.split("").map(c=>hex(c.charCodeAt(0),4)).join("");
          cmap.push("<"+g.code+"> <"+utf16+">");
        }
        cmap.push("endbfchar");
      }
      cmap.push("endcmap CMapName currentdict /CMap defineresource pop end end");
      const toUnicode=add(stream(cmap.join("\n")));
      const id=add(`<< /Type /Font /Subtype /Type3 /FontBBox [-125 -250 1375 1000] /FontMatrix [.001 0 0 .001 0 0]
        /Encoding << /Type /Encoding /Differences [1 ${names.join(" ")}] >> /CharProcs << ${codes.join(" ")} >>
        /FirstChar 1 /LastChar ${font.length} /Widths [${font.map(g=>g.w).join(" ")}] /Resources << >> /ToUnicode ${ref(toUnicode)} >>`);
      return "/F"+i+" "+ref(id);
    }).join(" ");
  }
  return {shape,write};
}

function wrap(text,size,max,book,bold=false) {
  return text.split("\n").flatMap(segment=>{
    let line=[], used=0;
    const out=[];
    for(const g of book.shape(segment,bold)) {
      if(used+g.w*size/1000>max && line.length) {
        const gap=line.findLastIndex(v=>v.char===" ");
        const split=gap>=line.length*.6 && g.char!==" " ? gap+1 : line.length;
        out.push(line.slice(0,split));
        line=line.slice(split);
        used=line.reduce((v,c)=>v+c.w*size/1000,0);
        if(g.char===" ") continue;
      }
      line.push(g);
      used+=g.w*size/1000;
    }
    return [...out,line];
  });
}

export function buildProjectPdf(doc,canvas=document.createElement("canvas")) {
  const book=fontBook(canvas), pages=[];
  let page,y,high=pageHeight;
  function text(line,x,baseline,size=10,align=0,color=ink) {
    if(!line.length) return;
    x-=align*line.reduce((s,g)=>s+g.w*size/1000,0);
    page.push(`${color} rg BT ${num(x)} ${num(high-baseline)} Td`);
    let font=-1, codes="";
    for(const g of line) {
      if(font!==g.font) {
        if(codes) page.push("<"+codes+"> Tj");
        font=g.font;
        page.push("/F"+font+" "+size+" Tf");
        codes="";
      }
      codes+=g.code;
    }
    page.push("<"+codes+"> Tj ET");
  }
  if(doc.serviceForm) {
    const flip=v=>num(high-v);
    drawServicePdf(doc,{
      start(photos,w,h) {
        page=[];
        high=h;
        pages.push({commands:page,photos,w,h});
      },
      shape:(value,font)=>book.shape(value,font).map(g=>({...g,size:font.size/100,gap:font.gap*font.size/10000})),
      wrapRuns(runs,max,indent=0) {
        const lines=[];
        let line=[],used=indent;
        for(const g of runs.flatMap(r=>this.shape(r.text,r.font))) {
          const w=g.w*g.size/1000+g.gap;
          if(used+w>max+.01 && line.length) {
            // 숫자나 영문 중간에서는 되도록 끊지 않는다.
            const gap=line.findLastIndex(v=>v.char===" ");
            const word=/[0-9A-Za-z:~.]/.test(g.char) && /[0-9A-Za-z:~.]/.test(line.at(-1).char);
            const split=word && gap>=line.length*.5 ? gap+1 : line.length;
            lines.push(line.slice(0,split));
            line=line.slice(split);
            used=line.reduce((v,c)=>v+c.w*c.size/1000+c.gap,0);
            if(g.char===" ") continue;
          }
          line.push(g);
          used+=w;
        }
        return [...lines,line];
      },
      line(glyphs,x,baseline,align=0) {
        if(!glyphs.length) return;
        x-=align*glyphs.reduce((v,g)=>v+g.w*g.size/1000+g.gap,0);
        const parts=[`0 0 0 rg BT ${num(x)} ${flip(baseline)} Td`];
        let state="",codes="";
        for(const g of glyphs) {
          const next=`/F${g.font} ${num(g.size)} Tf ${num(g.gap)} Tc`;
          if(next!==state) {
            if(codes) parts.push("<"+codes+"> Tj");
            parts.push(state=next);
            codes="";
          }
          codes+=g.code;
        }
        page.push(parts.join(" ")+" <"+codes+"> Tj 0 Tc ET");
      },
      fill:(x,y,w,h,color)=>page.push(`${color} rg ${num(x)} ${flip(y+h)} ${num(w)} ${num(h)} re f`),
      rule:(x1,y1,x2,y2,{color,width,dash})=>page.push(`${color} RG ${width} w ${dash?"[1 1.5]":"[]"} 0 d 2 J ${num(x1)} ${flip(y1)} m ${num(x2)} ${flip(y2)} l S`),
      photo:(i,x,y,w,h)=>page.push(`q ${num(w)} 0 0 ${num(h)} ${num(x)} ${flip(y+h)} cm /Photo${i} Do Q`),
    });
    return finish();
  }
  const bar=(top,height=0.5,color=rule)=>page.push(`${color} rg ${margin} ${num(pageHeight-top-height)} ${num(width)} ${height} re f`);
  function newPage(photos=[]) {
    page=[]; pages.push({commands:page,photos});
    bar(40,2,green);
    if(pages.length===1) {
      text(book.shape(doc.banner,true),pageWidth/2,63,9.5,.5,green);
      text(book.shape(doc.title,true),pageWidth/2,92,18,.5);
      y=109;
    } else {
      text(book.shape(doc.title,true),margin,61,10,0,green);
      text(book.shape(doc.banner),margin+width,61,8.5,1);
      y=72;
    }
  }
  // 본문의 실제 줄 수로 먼저 높이를 잰다. 한 쪽에서 조금 넘칠 때만
  // 자간이나 글자 크기는 유지하고 셀과 소제목의 여백을 줄인다.
  const signs=wrap(doc.sign,10,width,book,true), signHeight=37+16*Math.min(3,signs.length);
  const count=row=>Math.max(...row.map(cell=>cell.length));
  const blocks=doc.blocks.map(block=>{
    if(!block.headers) return {...block,lines:wrap(block.text,10,width,book)};
    const widths=block.widths.map(share=>width*share/100);
    const cells=(row,bold=false)=>row.map((value,i)=>wrap(value,9.5,widths[i]-8,book,bold));
    const rows=block.rows.length ? block.rows : [block.headers.map(()=>"—")];
    return {...block,widths,header:cells(block.headers,true),rows:rows.map(row=>cells(row))};
  });
  let padding=9, labelHeight=28;
  const height=lines=>lines*14+padding;
  const blockHeight=block=>(block.label?labelHeight:0)+(block.lines ? block.lines.length*16 :
    block.rows.reduce((sum,row)=>sum+height(count(row)),height(count(block.header))));
  newPage();
  const total=()=>blocks.reduce((sum,block)=>sum+blockHeight(block),y+signHeight);
  if(total()>bottom) {
    padding=7; labelHeight=26;
    if(total()>bottom) { padding=9; labelHeight=28; }
  }
  // 짧은 마지막 표·문단은 서명란과 함께 넘긴다. 큰 표는 끝의 한두 행,
  // 긴 문단은 마지막 몇 줄만 서명란과 묶어 빈 쪽이 생기지 않도록 한다.
  let keepFrom=blocks.length, tail=signHeight;
  while(keepFrom>0 && tail<150) {
    const h=blockHeight(blocks[keepFrom-1]);
    if(tail+h>320) break;
    tail+=h; keepFrom--;
  }
  function label(block,continued=false) {
    if(!block.label) return;
    text(book.shape(block.label+(continued?"   (계속)":""),true),margin,y+labelHeight-8,11,0,green);
    y+=labelHeight;
  }
  function table(block,last) {
    const {widths,header,rows}=block;
    const proseColumns=widths.map((w,i)=>w>=width*.35 && rows.some(row=>row[i].length>1));
    function draw(row,lines,heading=false) {
      let x=margin;
      const h=height(lines);
      row.forEach((cell,i)=>{
        const rect=`${num(x)} ${num(pageHeight-y-h)} ${num(widths[i])} ${h} re`;
        if(heading) page.push(".89 .95 .93 rg "+rect+" f");
        page.push(rule+" RG .45 w "+rect+" S");
        const top=y+(h-cell.length*14)/2+10.5;
        const prose=!heading && proseColumns[i];
        cell.forEach((line,j)=>text(line,prose?x+4:x+widths[i]/2,top+j*14,9.5,prose?0:.5,heading?green:ink));
        x+=widths[i];
      });
      y+=h;
    }
    function start(continued) {
      label(block,continued);
      draw(header,count(header),true);
    }
    const titleHeight=(block.label?labelHeight:0)+height(count(header));
    for(const [i,row] of rows.entries()) {
      const limit=last && i===rows.length-1 ? bottom-signHeight : bottom;
      const n=count(row);
      // 한 쪽에 들어가는 행은 통째로 옮긴다. 한 행만으로도 길면 줄 단위로 나눈다.
      const fitsPage=72+titleHeight+height(n)<=limit;
      if(last && i===rows.length-2) {
        const pair=height(n)+height(count(rows[i+1]))+signHeight;
        if(72+titleHeight+pair<=bottom && y+pair+(i===0?titleHeight:0)>bottom) {
          newPage();
          if(i>0) start(true);
        }
      }
      if(i===0) {
        if(y+titleHeight+height(fitsPage?n:2)>limit) newPage();
        start(false);
      } else if(y+height(n)>limit && fitsPage) {
        newPage(); start(true);
      }
      for(let offset=0;offset<n;) {
        if(y+height(Math.min(n-offset,2))>limit) { newPage(); start(true); }
        let take=Math.min(n-offset,Math.floor((limit-y-padding)/14));
        if(n-offset-take===1 && take>2) take--;
        const part=row.map(c=>c.slice(offset,offset+take));
        // 활동 내용이나 학생별 기록이 한 쪽보다 길면 이어지는 쪽에 일자·학번을 표시한다.
        if(offset && !part[0].length && take>=2 && block.label)
          part[0]=[row[0][0],book.shape("(계속)")];
        draw(part,take);
        offset+=take;
      }
    }
  }
  for(const [i,block] of blocks.entries()) {
    const last=i===blocks.length-1;
    if(i===keepFrom && y+tail>bottom) newPage();
    if(block.headers) { table(block,last); continue; }
    const limit=last ? bottom-signHeight : bottom;
    const {lines}=block;
    if(y+labelHeight+16*Math.min(2,lines.length)>limit) newPage();
    label(block);
    for(const [j,line] of lines.entries()) {
      if(y+16>limit || (j===lines.length-2 && y+32>limit)) { newPage(); label(block,true); }
      text(line,margin,y+11); y+=16;
    }
  }
  bar(y+12);
  text(book.shape(doc.notice),margin,y+30,9,0,green);
  text(book.shape(doc.signDate||"20       년      월      일"),margin+width,y+30,10,1);
  y+=37;
  for(const line of signs) {
    if(y+16>bottom) newPage();
    text(line,margin+width,y+11,10,1); y+=16;
  }
  let photoIndex=0;
  for(const sheet of photoPages(doc.photos)) {
    newPage(sheet);
    label({label:"활동 사진"});
    y+=6;
    const gap=18, available=(bottom-y-gap*(sheet.length-1))/sheet.length;
    sheet.forEach(({width:w,height:h,caption},i)=>{
      const lines=wrap("사진 "+(++photoIndex)+(caption?"    "+caption:""),10,width,book);
      const scale=Math.min(width/w,(available-lines.length*15-8)/h);
      const iw=w*scale, ih=h*scale;
      page.push(`q ${num(iw)} 0 0 ${num(ih)} ${num((pageWidth-iw)/2)} ${num(pageHeight-y-ih)} cm /Photo${i} Do Q`);
      y+=ih+8;
      for(const line of lines) { text(line,pageWidth/2,y+10,10,.5); y+=15; }
      y+=gap;
    });
  }
  return finish();

  function finish() {
    pages.forEach(({commands,w=pageWidth,h=pageHeight},i)=>{
      page=commands;
      high=h;
      if(!doc.serviceForm || pages.length>1) text(book.shape((i+1)+" / "+pages.length),w/2,h-30,8.5,.5,doc.serviceForm?gray:green);
    });
    return assemblePdf(book,pages);
  }
}

function assemblePdf(book,pages) {
  const objects=["<< /Type /Catalog /Pages 2 0 R >>",""];
  const add=object=>objects.push(object);
  const fonts=ref(add(`<< ${book.write(add)} >>`));
  const ids=pages.map(({commands,photos,w=pageWidth,h=pageHeight})=>{
    const images=photos.map((photo,i)=>"/Photo"+i+" "+ref(add(jpegObject(photo)))).join(" ");
    const contents=add(stream(commands.join("\n")));
    return ref(add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w} ${h}] /Contents ${ref(contents)} /Resources << /Font ${fonts} /XObject << ${images} >> >> >>`));
  });
  objects[1]=`<< /Type /Pages /Kids [${ids.join(" ")}] /Count ${pages.length} >>`;
  return pdfFile(objects);
}
