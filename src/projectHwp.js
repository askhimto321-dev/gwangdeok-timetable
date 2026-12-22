// 본 제품은 한글과컴퓨터의 한글 문서 파일(.hwp) 공개 문서를 참고하여 개발하였습니다.
// 한글 5.x 이진 문서. HWPX와 같은 출력 전용 값과 표 구조를 사용한다.
import { bytes, zeros, u8, u16, u32, utf16, record, fontIds, hwpContainer } from "./hwpBinary.js";
import { hwpPicture } from "./hwpPicture.js";
import { formFontSizes, planFills, serviceTables } from "./serviceHwpx.js";

const sum=values=>values.reduce((n,v)=>n+v,0);
const width=50400, limit=72900;
const controls={section:0x73656364,column:0x636f6c64,table:0x74626c20,picture:0x67736f20};
const extended=(code,id)=>bytes(u16(code),u32(id,0,0),u16(code));
const fontIndex=font=>fontIds.indexOf(font);

function section(){
  const footnote=length=>record(74,2,u32(0),u16(0,0,41,1),u32(length),u16(850,567,283),u8(1,1),u32(0));
  const pageEdge=()=>record(75,2,u32(1),u16(1417,1417,1417,1417,1));
  return [
    record(71,1,u32(controls.section,0),u16(1134,0,0),u32(8000),u16(1),zeros(27)),
    record(73,2,u32(59528,84186,4251,4251,4600,4252,0,0,0,0)),
    footnote(-1),footnote(1503224),pageEdge(),pageEdge(),pageEdge(),
    record(71,1,u32(controls.column),u16(0x1004),zeros(10)),
  ];
}

// 줄 위치는 UTF-16 기준이다. 줄이 바뀌어도 원문 공백이나 문자를 삭제하지 않는다.
function breaks(value,room,size){
  const starts=[0];
  let used=0,offset=0;
  for(const ch of value){
    const w=size*(/[ ,.:~\-]/.test(ch)?.35:/[0-9]/.test(ch)?.59:/[A-Za-z]/.test(ch)?.7:1);
    if(used && used+w>room){starts.push(offset);used=0;}
    used+=w;
    offset+=ch.length;
  }
  return starts;
}
function cellData(cell,available,kind){
  const report=kind==="report", sizes=formFontSizes(kind);
  const pad=cell.left || report?510:141;
  const inner=available-pad*2;
  const lines=cell.lines || cell.value.split("\n").map(value=>["",value]);
  const paragraphs=lines.map(([heading,body="",strong=26,left=cell.left])=>{
    const value=heading+body;
    const font=heading ? strong : cell.font;
    const size=sizes[font];
    const starts=breaks(value,inner,size);
    return {value,font,size,starts,shape:left?0:1,room:inner,
      next:heading && body ? heading.length : 0, height:Math.ceil(size*1.3)*starts.length};
  });
  return {...cell,pad,inner,available,paragraphs,needed:sum(paragraphs.map(p=>p.height))+380};
}

function measure({rows,columns},kind){
  const grid=rows.map(({min,start=0,cells})=>{
    let col=start;
    const contents=cells.map(c=>{
      const pos=col;
      col+=c.span;
      return {...cellData(c,sum(columns.slice(pos,col)),kind),pos};
    });
    const height=Math.max(min,...contents.map(c=>c.image || c.rowSpan?0:c.needed));
    return {contents,height};
  });
  const signature=grid.at(-1).contents[0];
  if(signature.style==="sign"){
    const available=limit-sum(grid.slice(0,-1).map(r=>r.height));
    const last=grid.at(-1);
    if(available<signature.needed){
      const value=signature.value.replaceAll("\n\n","\n");
      last.contents[0]=cellData({...signature,value},signature.available,kind);
    }
    last.height=Math.max(last.contents[0].needed,Math.min(last.height,available));
  }
  return {grid,w:sum(columns),h:sum(grid.map(r=>r.height)),cols:columns.length};
}

function generalDocument(doc){
  // 계획서와 학주프 보고서도 제목과 내용이 한글에서 수정 가능한 표로 남는다.
  const blocks=[];
  const cell=(value,style="cell",font=2,left=false)=>({value,style,font,left,span:1});
  const push=(columns,rows)=>blocks.push({columns,rows});
  const line=(v,font,min=1900,style="cell",left=false)=>push([width],[{min,cells:[cell(v,style,font,left)]}]);
  line(doc.title,19,2900,"title");
  for(const block of doc.blocks){
    if(!block.headers){
      push([8700,width-8700],[{min:2600,cells:[cell(block.label,"label",26),cell(block.text.trim()||"","value",2,true)]}]);
      continue;
    }
    if(block.label)line(block.label,26,1950,"band");
    const rows=[{min:1900,cells:block.headers.map(h=>cell(h,"label",26))}];
    for(const row of block.rows) rows.push({min:2080,cells:row.map(v=>cell(v))});
    push(block.widths.map(n=>n*504),rows);
  }
  if(doc.notice)line(doc.notice,1);
  // HWPX·PDF·인쇄와 같이 서명일 줄을 서명란 위에 둔다.
  line((doc.signDate ? doc.signDate+"\n" : "")+doc.sign,2,3000);
  for(let i=0;i<doc.photos?.length;i+=2){
    const rows=[];
    for(let j=i;j<Math.min(i+2,doc.photos.length);j++){
      const image=doc.photos[j];
      rows.push({min:31400,cells:[{...cell(""),index:j+1,image}]},
        {min:2450,cells:[cell(image.caption||"활동 사진 "+(j+1))]});
    }
    blocks.push({columns:[width],rows,page:true});
  }
  return blocks;
}

const planStyles=Object.keys(planFills);
const borderOf=(style,kind)=>kind==="plan" ? 5+planStyles.indexOf(style) : ["title","band"].includes(style)?3:["phone","label"].includes(style)?4:2;

export function buildProjectHwp(doc){
  const kind=doc.serviceForm?.kind, sizes=formFontSizes(kind);
  const tables=doc.serviceForm?serviceTables(doc):generalDocument(doc);
  let serial=1;
  const source=[],preview=[];
  function paragraph({value="",font=2,size=sizes[font],shape=0,starts=[0],room=width,
    next=0,level=0,y=0,last=true,first=false,object,page=false}){
    const ctrl=first ? bytes(extended(2,controls.section),extended(2,controls.column)) : zeros(0);
    const inline=object ? extended(11,object.code) : zeros(0);
    const text=bytes(ctrl,inline,utf16(value),u16(13));
    const runs=next ? u32(0,fontIndex(font),next,fontIndex(2)) : u32(0,fontIndex(font));
    const spacing=shape===2?0:Math.ceil(size*.3);
    source.push(record(66,level,u32(text.length/2 | (last?0x80000000:0),(first?4:0)|(object?2048:0)),
      u16(shape),u8(0,first?3:page?4:0),u16(runs.length/8,0,starts.length),u32(0x80000000),u16(0)));
    if(text.length>2)source.push(record(67,level+1,text));
    source.push(record(68,level+1,runs),record(69,level+1,...starts.map((pos,i)=>
      u32(pos,y+i*(size+spacing),size,size,Math.round(.85*size),spacing,0,room,i?0x40000:0x60000))));
    if(first)source.push(...section());
    if(object)source.push(...object.records);
    if(value)preview.push(value);
  }
  function photo(c,h){
    const {image,index}=c;
    const scale=Math.min((c.inner-120)/image.width,(h-1000)/image.height);
    const w=Math.max(1,Math.floor(image.width*scale)),size=Math.max(1,Math.floor(image.height*scale));
    const picture=hwpPicture({id:serial++,index,width:w,height:size,caption:image.caption});
    paragraph({size,shape:2,room:c.inner,level:2,object:{code:controls.picture,
      records:picture.map(({tag,level,data})=>record(tag,level+3,data))}});
  }
  let top=0;
  tables.forEach((table,i)=>{
    const {grid,w,h,cols}=measure(table,kind);
    const mark=doc.serviceForm?doc.serviceForm.mark:i===0?doc.banner:"";
    const page=i>0 && (!!doc.serviceForm || table.page || top+h>limit);
    if(page)top=0;
    if(mark){
      paragraph({value:mark,font:12,page,first:!i,last:false});
      top+=1430;
    }
    const split=h>limit;
    const records=[
      record(71,1,u32(controls.table,split?0x082a2310:0x082a2311,0,0,w,h,i),zeros(8),u32(serial++),zeros(8)),
      record(77,2,u32(split?0x04000005:0x04000006),u16(grid.length,cols,0,141,141,141,141,
        ...grid.map(r=>r.contents.length),2,0)),
    ];
    paragraph({first:!mark&&!i,last:i===tables.length-1,page:!mark&&page,shape:2,y:top,
      size:split?950:h,object:{code:controls.table,records}});
    top+=h;
    grid.forEach(({contents},r)=>{
      for(const c of contents){
        const span=c.rowSpan||1;
        const height=sum(grid.slice(r,r+span).map(row=>row.height));
        const count=c.image?1:c.paragraphs.length;
        const flags=0x01000020 | (r===0 && kind!=="plan" && ["title","label"].includes(c.style)?0x02000000:0);
        source.push(record(72,2,u32(count,flags),u16(c.pos,r,c.span,span),u32(c.available,height),
          u16(c.pad,c.pad,141,141,borderOf(c.style,kind)),u32(c.available),zeros(9)));
        if(c.image){photo(c,height);continue;}
        let y=0;
        c.paragraphs.forEach((p,index)=>{
          paragraph({...p,level:2,y,last:index===count-1});
          y+=p.height;
        });
      }
    });
  });
  return hwpContainer(doc,bytes(...source),preview.join("\r\n"));
}
