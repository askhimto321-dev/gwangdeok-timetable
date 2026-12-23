// 본 제품은 한글과컴퓨터의 한글 문서 파일(.hwp) 공개 문서를 참고하여 개발하였습니다.
// HWP 5.1.1.0. 원본 양식의 작성자·미리보기·메모·스크립트를 복제하지 않고
// 문서 정보와 본문을 새로 쓴다. 모든 정수와 UTF-16 코드 단위는 little endian.
import { CFB } from "xlsx/xlsx.mjs";
import { faceKeys, faces } from "./formSheet.js";

export function bytes(...parts) {
  const result=new Uint8Array(parts.reduce((n,p)=>n+p.length,0));
  let pos=0;
  for(const part of parts){ result.set(part,pos); pos+=part.length; }
  return result;
}
export const u8=(...v)=>Uint8Array.from(v);
export const zeros=n=>new Uint8Array(n);
export function u16(...values) {
  const b=zeros(2*values.length),v=new DataView(b.buffer);
  values.forEach((n,i)=>v.setUint16(2*i,n,true));
  return b;
}
export function u32(...values) {
  const b=zeros(4*values.length),v=new DataView(b.buffer);
  values.forEach((n,i)=>v.setUint32(4*i,n,true));
  return b;
}
export function utf16(str){
  const b=zeros(2*str.length),v=new DataView(b.buffer);
  for(let i=0;i<str.length;i++)v.setUint16(2*i,str.charCodeAt(i),true);
  return b;
}
const label=s=>bytes(u16(s.length),utf16(s));
export function record(tag,level,...parts){
  const data=bytes(...parts);
  const head=tag | level<<10 | Math.min(4095,data.length)<<20;
  return bytes(data.length<4095 ? u32(head) : u32(head,data.length),data);
}
const rgb=hex=>parseInt(hex.slice(4)+hex.slice(2,4)+hex.slice(0,2),16);
function charShape({face,size,bold,italic,gap}) {
  const id=faceKeys.indexOf(face), scale=zeros(7).fill(100);
  return record(21,1,u16(...Array(7).fill(id)),scale,zeros(7).fill(gap&255),scale,zeros(7),
    u32(size,(italic?1:0)|(bold?2:0)),u8(10,10),u32(0,0,0xffffffff,0xb2b2b2),u16(1),u32(0));
}
function borderFill({edges,fill}) {
  const side=([type,width,color])=>bytes(u8(type,width),u32(rgb(color)));
  return record(20,1,u16(0),side(edges.left),side(edges.right),side(edges.top),side(edges.bottom),u8(1,0),u32(0),
    fill ? bytes(u32(1,rgb(fill),0x999999,0xffffffff,0),u8(0)) : u32(0,0));
}
// 줄은 글자 단위로 나눈다(비트 7). 양식의 문단 여백과 첫 줄 들여쓰기를 그대로 적는다.
const aligns={justify:0,left:1,right:2,center:3};
function paraShape({align,line,left=0,right=0,indent=0}) {
  return record(25,1,u32(aligns[align]<<2|128,left,right,indent,0,0,line),u16(0,0,1,0,0,0,0),u32(0,0,line,0));
}
// 문서에 실제로 쓰인 글자·문단·테두리 모양만 모아 번호를 붙인다.
export function styleBook() {
  const book=seed=>{
    const ids=new Map(), list=[];
    const add=value=>{
      const key=JSON.stringify(value);
      if(!ids.has(key)){ids.set(key,list.length);list.push(value);}
      return ids.get(key);
    };
    add(seed);
    return {list,add};
  };
  const none=[0,1,"000000"];
  const chars=book({face:"malgun",size:1000,bold:false,italic:false,gap:0});
  const paras=book({align:"left",line:130,left:0,right:0,indent:0});
  const borders=book({edges:{left:none,right:none,top:none,bottom:none},fill:null});
  return {chars,paras,borders,
    char:({face,size,bold,italic,gap})=>chars.add({face,size,bold,italic,gap}),
    para:({align,line,left=0,right=0,indent=0})=>paras.add({align,line,left,right,indent}),
    border:({edges:{left,right,top,bottom},fill})=>borders.add({edges:{left,right,top,bottom},fill:fill||null})+1};
}
function docInfo(images,book){
  const fonts=faceKeys.map(key=>record(19,1,u8(0x61),label(faces[key].name),u8(...faces[key].panose),label(faces[key].alias)));
  const count=fonts.length, {chars,paras,borders}=book;
  return bytes(
    record(16,0,u16(1,1,1,1,1,1,1),u32(0,0,0)),
    record(17,0,u32(images.length,...Array(7).fill(count),borders.list.length,chars.list.length,1,0,0,paras.list.length,1,0,0,0)),
    ...images.map((_,i)=>record(18,1,u16(0x21,i+1),label("jpg"))),
    ...Array(7).fill(fonts).flat(),...borders.list.map(borderFill),...chars.list.map(charShape),
    record(22,1,u32(0,0)),...paras.list.map(paraShape),
    record(26,1,label("바탕글"),label("Normal"),u16(0,0x0412,0,0,0)),
    record(30,0,u32(0)),record(31,1,zeros(20)));
}
// 한글 문서 요약 정보에는 제목과 유니코드 코드 페이지만 넣는다.
function summary(title){
  const guid=u8(0x60,0xb6,0xa2,0x9f,0x61,0x10,0xd4,0x11,0xb4,0xc6,0,0x60,0x97,0xc0,0x9d,0x8c);
  const value=bytes(u32(31,title.length+1),utf16(title),zeros(title.length%2?2:4));
  return bytes(u32(0xfffe,13),guid,u32(1),guid,u32(48),u32(32+value.length,2,1,24,2,32),u32(2,1200),value);
}
// CFB 기본 연결 목록 대신 저장소마다 이름 길이·대문자 순으로 균형 트리를 만든다.
function directories(file){
  const all=file.FileIndex,children=new Map();
  file.FullPaths.forEach((path,i)=>{
    if(!i)return;
    const parent=path.replace(/[^/]+\/?$/,"");
    if(!children.has(parent))children.set(parent,[]);
    children.get(parent).push(i);
  });
  for(const [parent,list] of children){
    list.sort((a,b)=>{
      const x=all[a].name.toUpperCase(),y=all[b].name.toUpperCase();
      return x.length-y.length || (x<y?-1:1);
    });
    const bottom=Math.floor(Math.log2(list.length));
    function tree(from,to,depth){
      if(from>=to)return -1;
      const mid=(from+to)>>1;
      const entry=all[list[mid]];
      entry.color=depth && depth===bottom?0:1;
      entry.L=tree(from,mid,depth+1);
      entry.R=tree(mid+1,to,depth+1);
      return list[mid];
    }
    all[file.FullPaths.indexOf(parent)].C=tree(0,list.length,0);
  }
}
export function hwpContainer(doc,section,preview,book){
  const file=CFB.utils.cfb_new(),images=doc.photos||[];
  const add=(name,data)=>CFB.utils.cfb_add(file,name,data);
  const header=zeros(256);
  header.set(new TextEncoder().encode("HWP Document File"));
  header.set(u32(0x05010100,0,0,4),32);
  add("FileHeader",header);
  add("DocInfo",docInfo(images,book));
  add("BodyText/Section0",section);
  add("\x05HwpSummaryInformation",summary(doc.title));
  add("PrvText",utf16(preview.slice(0,1024).replace(/[\ud800-\udbff]$/,"")));
  images.forEach(({dataUrl},i)=>{
    const bin=atob(dataUrl.split(",")[1]);
    add("BinData/BIN"+String(i+1).padStart(4,"0")+".jpg",Uint8Array.from(bin,c=>c.charCodeAt(0)));
  });
  directories(file);
  return new Uint8Array(CFB.write(file,{type:"buffer"}));
}
