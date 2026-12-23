// 한글 파일과 같은 표를 PDF에 그린다. 줄은 실제 글자 폭으로 나누고, 넘치는 행만 다음 쪽으로 잇는다.
import { measure, pageSize, paraText, sum } from "./formSheet.js";
import { formSheets } from "./projectSheets.js";

const rgb=hex=>[0,2,4].map(i=>Number((parseInt(hex.slice(i,i+2),16)/255).toFixed(3))).join(" ");
const weights=[.28,.34,.42,.57,.71,.85,1.13,1.42];

// 첫 줄 위와 마지막 줄 아래에 남는 줄 간격의 절반씩은 칸 높이에 넣지 않는다.
const gap=l=>l ? Math.max(0,l.height-l.size) : 0;
const stack=lines=>sum(lines.map(l=>l.height))-(gap(lines[0])+gap(lines.at(-1)))/2;

export function drawServicePdf(doc,pdf) {
  for(const sheet of formSheets(doc)) drawSheet(sheet,pdf);
}
function drawSheet(sheet,pdf) {
  const page=pageSize(sheet), {grid:guess,width}=measure(sheet);
  const pt=n=>n/100, columns=sheet.columns.map(pt);
  const left=(pt(page.w)-pt(width))/2, bottom=pt(page.h-page.bottom);
  const top=pt(page.top)+(sheet.mark ? pt(sheet.markFont.size)*1.4+2 : 0), room=bottom-top;
  const xs=[0];
  for(const w of columns)xs.push(xs.at(-1)+w);

  // 글꼴 폭으로 줄을 다시 나눈다. 묶음(회차)의 첫 줄 표시는 쪽을 나눌 자리를 고를 때 쓴다.
  const rows=guess.map(({cells},r)=>{
    const made=cells.map(c=>{
      const lines=[];
      if(!c.image) for(const p of c.content) {
        const inner=pt(c.inner)-pt(p.left+p.right)/2;
        const wrapped=pdf.wrapRuns(p.runs,inner,pt(p.indent)/2);
        const size=Math.max(...p.runs.map(run=>run.font.size))/100;
        wrapped.forEach((glyphs,i)=>lines.push({glyphs,size,height:size*p.line/100,align:p.align,block:p.block,
          x:pt(p.left)/2+(i?0:pt(p.indent)/2),right:pt(p.right)/2,empty:!paraText(p)}));
      }
      return {...c,lines,rowIndex:r,padY:pt(c.pad[2]+c.pad[3]),text:stack(lines)};
    });
    const needed=Math.max(...made.map(c=>c.image || c.rowSpan>1 ? 0 : c.text+c.padY));
    return {...sheet.rows[r],cells:made,needed,height:Math.max(pt(sheet.rows[r].min),needed)};
  });
  // 한 쪽에 조금 넘칠 때는 여백이 남는 칸부터 줄인다.
  let extra=sum(rows.map(r=>r.height))-room+.5;
  for(const row of rows) if(row.flex && extra>0) {
    const cut=Math.min(extra,row.height-row.needed);
    row.height-=cut;
    extra-=cut;
  }
  const snug=rows.filter(row=>row.snug), slack=sum(snug.map(row=>row.height-row.needed));
  if(extra>0 && extra<=slack) {
    for(const row of snug)row.height-=(row.height-row.needed)*extra/slack;
    extra=0;
  }
  const single=extra<=0;

  let y, images, segments;
  function open(first) {
    images=[];
    pdf.start(images,pt(page.w),pt(page.h));
    if(sheet.mark)pdf.line(pdf.shape(sheet.mark,sheet.markFont),left,pt(page.top)+pt(sheet.markFont.size));
    y=top;
    segments=[];
    if(first)return;
  }
  function edges(c,x,at,w,h) {
    for(const [side,x1,y1,x2,y2] of [["left",x,at,x,at+h],["right",x+w,at,x+w,at+h],["top",x,at,x+w,at],["bottom",x,at+h,x+w,at+h]]) {
      const [type,weight,color]=c.edges[side];
      if(!type)continue;
      const stroke={color:rgb(color),width:weights[weight],dash:type===3};
      if(type!==8){pdf.rule(x1,y1,x2,y2,stroke);continue;}
      const dx=side==="left"||side==="right"?.8:0, dy=dx?0:.8;
      for(const k of [-1,1])pdf.rule(x1+k*dx,y1+k*dy,x2+k*dx,y2+k*dy,{...stroke,width:.4});
    }
  }
  function content(c,x,at,w,h,lines) {
    const high=stack(lines);
    let py=c.valign==="top" ? at+pt(c.pad[2]) : at+pt(c.pad[2])+(h-c.padY-high)/2;
    if(lines.length)py-=(lines[0].height-lines[0].size)/2;
    for(const l of lines) {
      const from=x+pt(c.pad[0])+l.x, to=x+w-pt(c.pad[1])-l.right;
      const base=py+l.size*.86+(l.height-l.size)/2;
      const align={center:.5,right:1}[l.align]||0;
      if(l.glyphs.length)pdf.line(l.glyphs,align?from+(to-from)*align:from,base,align);
      py+=l.height;
    }
    if(c.image) {
      const {width:iw,height:ih}=c.image, scale=Math.min((w-6)/iw,(h-6)/ih);
      pdf.photo(images.length,x+(w-iw*scale)/2,at+(h-ih*scale)/2,iw*scale,ih*scale);
      images.push(c.image);
    }
  }
  // 병합 칸은 쪽마다 실제로 그린 높이만큼 다시 그린다.
  function flush() {
    const merged=new Map();
    for(const s of segments) {
      const same=s.c.rowSpan>1 && merged.get(s.c);
      if(same)same.h=s.at+s.h-same.at;
      else {const copy={...s};if(s.c.rowSpan>1)merged.set(s.c,copy);s.draw=copy;}
    }
    const boxes=segments.filter(s=>s.draw).map(s=>s.draw);
    for(const {c,at,h} of boxes) {
      const x=left+xs[c.pos], w=xs[c.pos+c.span]-xs[c.pos];
      if(c.fill)pdf.fill(x,at,w,h,rgb(c.fill));
    }
    for(const {c,at,h,lines} of boxes) content(c,left+xs[c.pos],at,xs[c.pos+c.span]-xs[c.pos],h,lines);
    for(const {c,at,h} of boxes) edges(c,left+xs[c.pos],at,xs[c.pos+c.span]-xs[c.pos],h);
  }
  function place(r,height,take) {
    for(const row of rows) for(const c of row.cells) {
      if(c.rowIndex>r || c.rowIndex+c.rowSpan<=r)continue;
      if(c.rowSpan===1 && c.rowIndex!==r)continue;
      segments.push({c,at:y,h:height,lines:take?take(c):c.lines});
    }
    y+=height;
  }
  // 이어지는 쪽에는 앞에서 지나온 제목 줄을 다시 넣는다.
  function next(r) {
    flush();
    open();
    const heads=rows.flatMap((row,i)=>row.repeat && i<r ? [i] : []);
    const last=heads.at(-1);
    // 명단 머리줄은 명단이 이어질 때만 필요하다.
    const usable=heads.filter(i=>rows[i].group==="title" || rows[i].group==="head" ||
      rows[i].group===rows[last].group && r<=last+15);
    if(sum(usable.map(i=>rows[i].height))<room/2)for(const i of usable)place(i,rows[i].height);
  }
  open(true);
  for(let r=0;r<rows.length;r++) {
    const row=rows[r];
    // 사진과 설명, 마지막 명단과 서명란처럼 묶인 행은 한 쪽에 둔다.
    let group=row.height;
    if(row.group && rows[r-1]?.group!==row.group)
      for(let j=r+1;rows[j]?.group===row.group;j++)group+=Math.min(rows[j].height,room);
    const splits=row.needed>Math.max(120,room/4);
    if(!single && y+group>bottom && y>top) {
      if(group<=room*.9 && (!splits || row.needed<=room*.6 && bottom-y<150 || row.group && row.needed<120))next(r);
      else if(!splits && y+row.height>bottom)next(r);
    }
    if(y+row.height<=bottom+.6) {place(r,row.height);continue;}
    if(y+row.needed<=bottom+.6) {place(r,Math.min(row.height,bottom-y));continue;}
    // 한 쪽에 안 들어가는 행은 줄 단위로 나눈다. 회차 묶음의 중간은 되도록 피한다.
    const offsets=new Map(row.cells.map(c=>[c,0]));
    const rest=c=>c.lines.length-offsets.get(c);
    while(row.cells.some(c=>c.rowSpan===1 && rest(c)>0)) {
      const takes=new Map();
      let used=0;
      for(const c of row.cells.filter(c=>c.rowSpan===1)) {
        const from=offsets.get(c), n=c.lines.length;
        let to=from, high=c.padY;
        while(to<n && y+high+c.lines[to].height<=bottom+.01)high+=c.lines[to++].height;
        const cut=to<n && c.lines[to].block;
        if(cut && c.lines[to-1]?.block===cut) {
          const start=c.lines.findIndex(l=>l.block===cut);
          const size=sum(c.lines.filter(l=>l.block===cut).map(l=>l.height));
          if(start>from && size<room*.7)to=start;
        } else if(to<n && n-to===1 && to-from>2)to--;
        takes.set(c,[from,to]);
        used=Math.max(used,stack(c.lines.slice(from,to))+c.padY);
      }
      const moved=[...takes.values()].some(([a,b])=>b>a);
      if(!moved || (used<45 && row.needed>used+20 && y>top+80)) {next(r);continue;}
      place(r,used,c=>takes.has(c)?c.lines.slice(...takes.get(c)):c.lines);
      for(const [c,[,to]] of takes)offsets.set(c,to);
      if(row.cells.some(c=>c.rowSpan===1 && rest(c)>0))next(r);
    }
  }
  flush();
}
