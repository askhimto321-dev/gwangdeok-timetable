// 학교 서식을 한 벌의 표 모양(글꼴·크기·자간·줄 간격·선·칸 높이)으로 적어 둔다.
// 한글(HWP·HWPX)·PDF·인쇄·화면 미리보기가 모두 이 값을 읽으므로 어느 하나만 따로 달라지지 않는다.
// 길이는 한글 단위(1/100 pt), 문단 여백과 들여쓰기는 한글 파일에 적히는 값(실제의 두 배)이다.
export const faces = {
  malgun:{name:"맑은 고딕",alias:"Malgun Gothic",panose:[2,11,5,3,2,0,0,2,0,4],serif:false},
  dotum:{name:"함초롬돋움",alias:"HCR Dotum",panose:[2,11,6,4,0,1,1,1,1,1],serif:false},
  batang:{name:"함초롬바탕",alias:"HCR Batang",panose:[2,3,6,4,0,1,1,1,1,1],serif:true},
  headline:{name:"HY헤드라인M",alias:"HYHeadLine-Medium",panose:[2,3,6,0,0,1,1,1,1,1],serif:false},
  kopub:{name:"KoPub돋움체 Light",alias:"KoPubDotumLight",panose:[0,0,3,0,0,0,0,0,0,0],serif:false},
};
export const faceKeys = Object.keys(faces);
// 받는 컴퓨터에 한글 글꼴이 없을 때도 돋움과 바탕의 구분은 남긴다.
export const fontStack = key => {
  const {name,alias,serif}=faces[key];
  return ["'"+name+"'","'"+alias+"'",...(serif ? ["Batang","'Noto Serif CJK KR'","serif"] :
    ["'Malgun Gothic'","'Apple SD Gothic Neo'","'Noto Sans CJK KR'","sans-serif"])].join(",");
};

export const type = (face,size,opts) => ({face,size,bold:false,italic:false,gap:0,...opts});
export const para = (text,font,opts) => ({
  runs:(Array.isArray(text) ? text : [[text,font]]).map(([value,style])=>({text:String(value ?? ""),font:style || font})),
  align:"center",line:160,left:0,right:0,indent:0,...opts,
});
// 줄바꿈마다 문단을 나눈다. 저장한 글자는 지우지 않는다.
export const paras = (text,font,opts) => String(text ?? "").split("\n").map(line=>para(line,font,opts));
// 칸은 너비로 적는다. 열 경계와 병합 칸 수는 모든 행의 경계를 모아 자동으로 구한다.
export const box = (width,content,opts) => ({width,rowSpan:1,fill:null,edges:{},valign:"center",
  content:Array.isArray(content) ? content : [content],...opts});
export const line = (min,boxes,opts) => ({min,boxes,x:0,...opts});

// 선 종류: [한글 선 종류, 굵기 번호]. 0 없음, 1 실선, 3 점선, 8 이중선.
export function buildSheet({lines,rows,pad=[141,141,141,141],outer={},...sheet}) {
  const edges=new Set([0]);
  for(const row of rows) {
    let x=row.x;
    for(const {width} of row.boxes) edges.add(x+=width);
  }
  const at=[...edges].sort((a,b)=>a-b), total=at.at(-1);
  return {...sheet,columns:at.slice(1).map((x,i)=>x-at[i]),rows:rows.map(({boxes,x,...row},r)=>({
    ...row,start:at.indexOf(x),cells:boxes.map(({width,edges:own,...c})=>{
      const from=x;
      x+=width;
      const side=(name,touches)=>lines[own[name] || touches && outer[name] || "thin"];
      return {pad,...c,span:at.indexOf(x)-at.indexOf(from),edges:{
        left:side("left",from===0),right:side("right",x===total),
        top:side("top",r===0),bottom:side("bottom",r+c.rowSpan===rows.length)}};
    }),
  }))};
}

export const sum = values => values.reduce((n,v)=>n+v,0);
export const pageSize = sheet => {
  const [w,h]=sheet.landscape ? [84186,59528] : [59528,84186];
  const [left,right,top,bottom,header,footer]=sheet.margins;
  return {w,h,left,right,top:top+header,bottom:bottom+footer,room:h-top-bottom-header-footer};
};
export const paraText = p => p.runs.map(r=>r.text).join("");
export const lineSize = p => Math.max(...p.runs.map(r=>r.font.size));

// 한글이 설치되지 않은 곳에서도 줄 수를 가늠할 수 있게 글자 폭의 비율을 쓴다.
function advance(ch,{size,gap,face}) {
  const ratio=/[ ,.:~\-·•]/.test(ch) ? .35 : /[0-9]/.test(ch) ? .58 : /[A-Za-z]/.test(ch) ? .68 : face==="malgun" ? .94 : 1;
  return size*(ratio+gap/100);
}
// 줄이 시작하는 위치를 UTF-16 기준으로 돌려준다. 원문의 공백이나 문자는 지우지 않는다.
export function lineStarts(p,room) {
  const width=room-(p.left+p.right)/2, starts=[0];
  let used=Math.max(0,p.indent/2), offset=0;
  for(const {text,font} of p.runs) for(const ch of text) {
    const w=advance(ch,font);
    if(used && used+w>width) { starts.push(offset); used=0; }
    used+=w;
    offset+=ch.length;
  }
  return starts;
}

// 최소 높이와 실제 줄 수로 행 높이를 정한다. 서명 칸은 한 쪽에 남도록 빈 곳부터 줄인다.
// 한글은 칸 높이를 잴 때 마지막 줄 아래의 줄 간격을 넣지 않는다.
export const spare=p=>p ? Math.max(0,lineSize(p)*(p.line/100-1)) : 0;
export function measure(sheet) {
  const {columns,rows}=sheet, {room}=pageSize(sheet);
  const limit=room-(sheet.mark ? 1800 : 0)-300-(sheet.reserve || 0);
  const grid=rows.map(row=>{
    let col=row.start||0;
    const cells=row.cells.map(c=>{
      const pos=col;
      col+=c.span;
      const width=sum(columns.slice(pos,col));
      const inner=width-c.pad[0]-c.pad[1];
      const content=c.image ? [] : c.content.map(p=>{
        const starts=lineStarts(p,inner), size=lineSize(p);
        return {...p,starts,size,height:Math.ceil(size*p.line/100)*starts.length};
      });
      return {...c,pos,width,inner,content,needed:sum(content.map(p=>p.height))-spare(content.at(-1))+c.pad[2]+c.pad[3]};
    });
    return {cells,min:row.min,flex:row.flex,snug:row.snug,
      height:Math.max(row.min,...cells.map(c=>c.image || c.rowSpan>1 ? 0 : c.needed))};
  });
  const total=()=>sum(grid.map(r=>r.height));
  for(const row of grid.filter(r=>r.flex)) {
    const extra=total()-limit;
    if(extra>0) row.height=Math.max(row.height-extra,Math.min(row.height,Math.max(...row.cells.map(c=>c.needed))));
  }
  // 내용이 길어 한 쪽을 조금 넘을 때는 명단 줄의 위아래 여백까지 고르게 줄여 날인란을 같은 쪽에 둔다.
  const least=r=>Math.min(r.height,Math.max(...r.cells.map(c=>c.needed)));
  const snug=grid.filter(r=>r.snug), over=total()-limit, slack=sum(snug.map(r=>r.height-least(r)));
  if(over>0 && over<=slack)for(const row of snug)row.height-=Math.ceil((row.height-least(row))*over/slack);
  return {grid,width:sum(columns),height:total(),limit,split:total()>limit};
}
