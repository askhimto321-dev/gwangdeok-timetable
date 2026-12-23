// 본 제품은 한글과컴퓨터의 한글 문서 파일(.hwp) 공개 문서를 참고하여 개발하였습니다.
// 한글 5.x 이진 문서. HWPX와 같은 출력 전용 값과 표 구조를 사용한다.
import { bytes, zeros, u8, u16, u32, utf16, record, hwpContainer, styleBook } from "./hwpBinary.js";
import { hwpPicture } from "./hwpPicture.js";
import { box, buildSheet, line, measure, pageSize, para, paraText, paras, sum, type } from "./formSheet.js";
import { formSheets } from "./projectSheets.js";

const controls={section:0x73656364,column:0x636f6c64,table:0x74626c20,picture:0x67736f20};
const extended=(code,id)=>bytes(u16(code),u32(id,0,0),u16(code));

function section({margins:[left,right,top,bottom,header,footer],landscape}){
  const footnote=length=>record(74,2,u32(0),u16(0,0,41,1),u32(length),u16(850,567,283),u8(1,1),u32(0));
  const pageEdge=()=>record(75,2,u32(1),u16(1417,1417,1417,1417,1));
  return [
    record(71,1,u32(controls.section,0),u16(1134,0,0),u32(8000),u16(1),zeros(27)),
    // 가로 용지도 너비와 높이는 A4 세로로 적고 방향만 표시한다.
    record(73,2,u32(59528,84186,left,right,top,bottom,header,footer,0,landscape?1:0)),
    footnote(-1),footnote(1503224),pageEdge(),pageEdge(),pageEdge(),
    record(71,1,u32(controls.column),u16(0x1004),zeros(10)),
  ];
}

function generalSheets(doc){
  // 학주프 계획서처럼 학교 지정 양식이 없는 문서도 제목과 내용이 한글에서 수정 가능한 표로 남는다.
  const width=50400, frame="737E88", fill="ECEFF1", gray="E5E5E5";
  const normal=type("malgun",950), bold=type("malgun",950,{bold:true});
  const at={line:130}, sheets=[];
  const common={margins:[4251,4251,4600,4252,0,0],lines:{thin:[1,5,frame]},flow:true};
  const push=(rows,opts)=>sheets.push(buildSheet({...common,rows,...opts}));
  const single=(text,font,min=1900,opts)=>push([line(min,[box(width,paras(text,font,at),opts)])]);
  single(doc.title,type("malgun",1400,{bold:true}),2900,{fill:gray});
  for(const block of doc.blocks){
    if(!block.headers){
      push([line(2600,[box(8700,paras(block.label,bold,at),{fill}),
        box(width-8700,paras(block.text.trim(),normal,{...at,align:"left"}),{pad:[510,510,141,141]})])]);
      continue;
    }
    if(block.label)single(block.label,bold,1950,{fill:gray});
    const row=(values,min,font,opts)=>line(min,values.map((v,i)=>box(block.widths[i]*504,paras(v,font,at),opts)));
    push([{...row(block.headers,1900,bold,{fill}),repeat:true},...block.rows.map(v=>row(v,2080,normal))]);
  }
  if(doc.notice)single(doc.notice,type("malgun",850));
  // HWPX·PDF·인쇄와 같이 서명일 줄을 서명란 위에 둔다.
  single((doc.signDate ? doc.signDate+"\n" : "")+doc.sign,normal,3000);
  for(let i=0;i<doc.photos?.length;i+=2){
    const rows=doc.photos.slice(i,i+2).flatMap((image,j)=>[
      line(31400,[box(width,para("",normal),{image,index:i+j+1})]),
      line(2450,[box(width,para(image.caption||"활동 사진 "+(i+j+1),normal,at))])]);
    push(rows,{flow:false});
  }
  sheets[0].mark=doc.banner;
  sheets[0].markFont=type("malgun",1100,{bold:true});
  return sheets;
}

export function buildProjectHwp(doc){
  const sheets=doc.serviceForm?formSheets(doc):generalSheets(doc);
  const book=styleBook(), {room}=pageSize(sheets[0]);
  let serial=1;
  const source=[],preview=[];
  const middle=book.para({align:"center",line:100});
  function paragraph({p,starts=[0],width=room,size,level=0,y=0,last=true,first=false,object,page=false}){
    const runs=p?.runs.filter((r,i)=>r.text || i===0) || [];
    const value=p ? paraText(p) : "";
    size??=Math.max(...runs.map(r=>r.font.size));
    const ctrl=first ? bytes(extended(2,controls.section),extended(2,controls.column)) : zeros(0);
    const inline=object ? extended(11,object.code) : zeros(0);
    const text=bytes(ctrl,inline,utf16(value),u16(13));
    const shapes=[];
    let at=0;
    for(const run of runs){
      const from=at ? at+(first?16:0) : 0;
      at+=run.text.length;
      const id=book.char(run.font);
      if(from===0 && shapes.length)shapes[0][1]=id;
      else shapes.push([from,id]);
    }
    if(!shapes.length)shapes.push([0,0]);
    const spacing=object?0:Math.ceil(size*(p.line-100)/100);
    source.push(record(66,level,u32(text.length/2 | (last?0x80000000:0),(first?4:0)|(object?2048:0)),
      u16(p?book.para(p):middle),u8(0,first?3:page?4:0),u16(shapes.length,0,starts.length),u32(0x80000000),u16(0)));
    if(text.length>2)source.push(record(67,level+1,text));
    const inset=p ? p.left/2 : 0, area=width-inset-(p ? p.right/2 : 0);
    source.push(record(68,level+1,u32(...shapes.flat())),record(69,level+1,...starts.map((pos,i)=>
      u32(pos,y+i*(size+spacing),size,size,Math.round(.85*size),spacing,inset,area,i?0x40000:0x60000))));
    if(first)source.push(...section(sheets[0]));
    if(object)source.push(...object.records);
    if(value)preview.push(value);
  }
  function photo(c,h){
    const {image,index}=c;
    const scale=Math.min((c.inner-120)/image.width,(h-1000)/image.height);
    const w=Math.max(1,Math.floor(image.width*scale)),size=Math.max(1,Math.floor(image.height*scale));
    const picture=hwpPicture({id:serial++,index,width:w,height:size,caption:image.caption});
    paragraph({size,width:c.inner,level:2,object:{code:controls.picture,
      records:picture.map(({tag,level,data})=>record(tag,level+3,data))}});
  }
  let top=0;
  sheets.forEach((sheet,i)=>{
    const {grid,width:w,height:h,split}=measure(sheet);
    const page=i>0 && (!sheet.flow || top+h>room);
    if(page)top=0;
    if(sheet.mark){
      paragraph({p:para(sheet.mark,sheet.markFont,{align:"left",line:130}),page,first:!i,last:false});
      top+=Math.ceil(sheet.markFont.size*1.3);
    }
    const none=[0,1,"000000"];
    const records=[
      record(71,1,u32(controls.table,split?0x082a2310:0x082a2311,0,0,w,h,i),zeros(8),u32(serial++),zeros(8)),
      record(77,2,u32(split?0x04000005:0x04000006),u16(grid.length,sheet.columns.length,0,141,141,141,141,
        ...grid.map(r=>r.cells.length),book.border({edges:{left:none,right:none,top:none,bottom:none}}),0)),
    ];
    paragraph({first:!sheet.mark&&!i,last:i===sheets.length-1,page:!sheet.mark&&page,y:top,
      size:split?1000:h,object:{code:controls.table,records}});
    top+=h;
    // 표가 쪽을 넘길 때 맨 위에 이어지는 제목 줄만 한글이 반복한다.
    const headers=sheet.rows.findIndex(row=>!row.repeat);
    grid.forEach(({cells},r)=>{
      for(const c of cells){
        const height=sum(grid.slice(r,r+c.rowSpan).map(row=>row.height));
        const flags=0x01000000 | (c.valign==="top"?0:0x20) | (r<headers?0x02000000:0);
        source.push(record(72,2,u32(c.image?1:c.content.length,flags),u16(c.pos,r,c.span,c.rowSpan),u32(c.width,height),
          u16(...c.pad,book.border(c)),u32(c.width),zeros(9)));
        if(c.image){photo(c,height);continue;}
        let y=0;
        c.content.forEach((p,index)=>{
          paragraph({p,starts:p.starts,width:c.inner,level:2,y,last:index===c.content.length-1});
          y+=p.height;
        });
      }
    });
  });
  return hwpContainer(doc,bytes(...source),preview.join("\r\n"),book);
}
