// 프로젝트 표를 A4로 조판한다. 입력 내용이나 글꼴을 외부 서비스로 보내지 않는다.
// PDF 연산자는 ASCII만 쓰고, 문서 글자는 글꼴의 문자 코드로만 참조한다.
const pageWidth=595.28, pageHeight=841.89, margin=45, bottom=785;
const width=pageWidth-2*margin;
const ink=".08 .17 .2", green=".07 .31 .27", rule=".57 .68 .66";
const num=n=>Number(n.toFixed(3));
const hex=(n,length=2)=>n.toString(16).padStart(length,"0");
const ref=id=>id+" 0 R";
const stream=data=>`<< /Length ${data.length} >>\nstream\n${data}\nendstream`;

function pdfFile(objects) {
  let pdf="%PDF-1.4\n", index="0000000000 65535 f \n";
  objects.forEach((o,i)=>{
    index+=String(pdf.length).padStart(10,"0")+" 00000 n \n";
    pdf+=(i+1)+" 0 obj\n"+o+"\nendobj\n";
  });
  const count=objects.length+1;
  return new TextEncoder().encode(pdf+`xref\n0 ${count}\n${index}trailer\n<< /Size ${count} /Root 1 0 R >>\nstartxref\n${pdf.length}\n%%EOF\n`);
}

// 브라우저에서 사용한 글자만 고해상도 마스크로 그려 넣는다. 받는 기기의
// 한글 글꼴 설치 여부와 무관하며 ToUnicode를 통해 선택과 검색이 가능하다.
function fontBook(canvas) {
  canvas.width=144; canvas.height=120;
  const ctx=canvas.getContext("2d",{willReadFrequently:true});
  if(!ctx) throw new Error("PDF용 글꼴을 준비하지 못했습니다. 인쇄 버튼에서 PDF로 저장해 주세요.");
  const fonts=[], styles=[new Map(),new Map()];
  function glyph(char,bold) {
    const cache=styles[bold?1:0];
    if(cache.has(char)) return cache.get(char);
    ctx.font=(bold?"bold ":"")+"96px 'Malgun Gothic','Apple SD Gothic Neo','Noto Sans CJK KR',sans-serif";
    const w=Math.round(ctx.measureText(char).width*1000/96);
    const entry={char,w,font:Math.floor((styles[0].size+styles[1].size)/255)};
    const font=fonts[entry.font]??=[];
    entry.code=hex(font.push(entry));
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
  const shape=(line,bold=false)=>Array.from(line,c=>glyph(c,bold));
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
  let page,y;
  function text(line,x,baseline,size=10,align=0,color=ink) {
    if(!line.length) return;
    x-=align*line.reduce((s,g)=>s+g.w*size/1000,0);
    page.push(`${color} rg BT ${num(x)} ${num(pageHeight-baseline)} Td`);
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
  const bar=(top,height=0.5,color=rule)=>page.push(`${color} rg ${margin} ${num(pageHeight-top-height)} ${num(width)} ${height} re f`);
  function newPage() {
    page=[]; pages.push(page);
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
  function label(block,continued=false) {
    if(!block.label) return;
    text(book.shape(block.label+(continued?"   (계속)":""),true),margin,y+20,11,0,green);
    y+=28;
  }
  function table(block) {
    const widths=block.widths.map(share=>width*share/100);
    const cells=(row,bold=false)=>row.map((value,i)=>wrap(value,9.5,widths[i]-8,book,bold));
    const height=lines=>lines*14+9;
    function draw(row,lines,header=false) {
      let x=margin;
      const h=height(lines);
      row.forEach((cell,i)=>{
        const rect=`${num(x)} ${num(pageHeight-y-h)} ${num(widths[i])} ${h} re`;
        if(header) page.push(".89 .95 .93 rg "+rect+" f");
        page.push(rule+" RG .45 w "+rect+" S");
        const top=y+(h-cell.length*14)/2+10.5;
        cell.forEach((line,j)=>text(line,x+widths[i]/2,top+j*14,9.5,.5,header?green:ink));
        x+=widths[i];
      });
      y+=h;
    }
    const header=cells(block.headers,true), count=row=>Math.max(...row.map(cell=>cell.length));
    function start(continued) {
      label(block,continued);
      draw(header,count(header),true);
    }
    const titleHeight=(block.label?28:0)+height(count(header));
    for(const [i,values] of block.rows.entries()) {
      const row=cells(values), n=count(row);
      // 한 쪽에 들어가는 행은 통째로 옮긴다. 한 행만으로도 길면 줄 단위로 나눈다.
      const fitsPage=72+titleHeight+height(n)<=bottom;
      if(i===0) {
        if(y+titleHeight+height(fitsPage?n:2)>bottom) newPage();
        start(false);
      } else if(y+height(n)>bottom && fitsPage) {
        newPage(); start(true);
      }
      for(let offset=0;offset<n;) {
        if(y+height(1)>bottom) { newPage(); start(true); }
        const take=Math.min(n-offset,Math.floor((bottom-y-9)/14));
        draw(row.map(c=>c.slice(offset,offset+take)),take);
        offset+=take;
      }
    }
  }
  newPage();
  for(const block of doc.blocks) {
    if(block.headers) { table(block); continue; }
    const lines=wrap(block.text,10,width,book);
    if(y+28+16*Math.min(2,lines.length)>bottom) newPage();
    label(block);
    for(const line of lines) {
      if(y+16>bottom) { newPage(); label(block,true); }
      text(line,margin,y+11); y+=16;
    }
  }
  const signs=wrap(doc.sign,10,width,book,true);
  if(y+42+16*signs.length>bottom) newPage();
  bar(y+12);
  text(book.shape(doc.notice),margin,y+30,9,0,green);
  text(book.shape("20       년      월      일"),margin+width,y+30,10,1);
  y+=37;
  for(const line of signs) {
    if(y+16>bottom) newPage();
    text(line,margin+width,y+11,10,1); y+=16;
  }
  pages.forEach((commands,i)=>{
    page=commands;
    text(book.shape((i+1)+" / "+pages.length),pageWidth/2,812,8.5,.5,green);
  });
  const objects=["<< /Type /Catalog /Pages 2 0 R >>",""];
  const add=object=>objects.push(object);
  const fonts=book.write(add);
  const ids=pages.map(commands=>{
    const contents=add(stream(commands.join("\n")));
    return ref(add(`<< /Type /Page /Parent 2 0 R /Contents ${ref(contents)} >>`));
  });
  objects[1]=`<< /Type /Pages /Kids [${ids.join(" ")}] /Count ${pages.length} /MediaBox [0 0 ${pageWidth} ${pageHeight}] /Resources << /Font << ${fonts} >> >> >>`;
  return pdfFile(objects);
}
