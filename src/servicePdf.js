// 두 학교 서식 모두 PDF의 실제 글자 폭으로 줄을 나눈다. 모든 치수는 A4의 pt 단위다.
export function drawServicePdf(form,photos=[],pdf) {
  const {margin,width,bottom}=pdf;
  const report=form.kind==="report";
  const tableTop=form.mark?62:49, titleH=32, capacity=bottom-tableTop-titleH;
  const border=report?".28 .64 .71":".39 .4 .42";
  const gray=".9 .9 .9", tint=report?".9 .96 .97":gray;
  let y,images;
  function cell(value,w,{size=10,bold=false,center=false,fill,pad=8,leading=size*1.45,color=".04 .06 .08"}={}) {
    const lines=Array.isArray(value)?value:pdf.wrap(value,size,w-2*pad,bold);
    return {w,size,center,fill,pad,leading,lines,color};
  }
  const header=(value,w,opts)=>cell(value,w,{bold:true,center:true,fill:tint,...opts});
  const height=(cells,pad=8)=>Math.max(...cells.map(c=>c.lines.length*c.leading))+pad;
  function paint(c,x,top,h) {
    pdf.rect(x,top,c.w,h,border,c.fill);
    const baseline=top+(h-(c.lines.length-1)*c.leading)/2+c.size*.34;
    c.lines.forEach((line,i)=>{
      const at=baseline+i*c.leading;
      if(line.date) pdf.text(line.date,x+c.pad,at,c.size,0,c.color);
      if(line.label) pdf.text(line.label,x+c.pad+line.labelX,at,c.size,0,c.color);
      pdf.text(line.glyphs ?? line,c.center?x+c.w/2:x+c.pad+(line.indent || 0),
        at,c.size,c.center ? .5 : 0,c.color);
    });
  }
  function row(cells,h,x=margin) {
    for(const c of cells) {
      paint(c,x,y,h);
      x+=c.w;
    }
    y+=h;
  }
  function start(continued=false) {
    images=[];
    pdf.start(images);
    if(form.mark) pdf.text(pdf.shape(form.mark,true),margin,52,10);
    y=tableTop;
    row([header(form.title+(continued?"   (계속)":""),width,{size:14,fill:gray})],titleH);
  }

  // 프로젝트명, 참여 명단, 활동 기간과 긴 서술 칸은 글자 크기를 줄이지 않고 이어 쓴다.
  function field(label,value,w,minHeight,options={}) {
    const left=header(label,w), right=cell(value,width-w,options);
    const n=right.lines.length;
    const fullHeight=height([left,right],10);
    if(y+fullHeight>bottom && fullHeight<=capacity) start(true);
    for(let i=0;i<n;) {
      if(bottom-y<Math.max(minHeight,Math.min(n-i,2)*right.leading+10)) start(true);
      let take=Math.min(n-i,Math.floor((bottom-y-10)/right.leading));
      if(n-i-take===1 && take>2) take--;
      if(Array.isArray(value) && i+take<n && right.lines[i+take-1][0]?.char==="○") take--;
      const cells=[left,{...right,lines:right.lines.slice(i,i+take)}];
      row(cells,Math.max(minHeight,height(cells,10)));
      i+=take;
    }
  }

  function drawReport() {
    start();
    const side=80, body=width-side, x=margin+side;
    // 학번과 이름을 한 덩어리로 배치한다. 한 칸보다 긴 이름만 글자 단위로 나눈다.
    const people=[];
    let names="";
    for(const person of form.people.split(/(?<=,) +(?=\d{5} )/)) {
      const next=names?names+" "+person:person;
      if(names && pdf.wrap(next,10,body-16).length>1) {
        people.push(...pdf.wrap(names,10,body-16));
        names=person;
      } else names=next;
    }
    people.push(...pdf.wrap(names,10,body-16));
    field("프로젝트명",form.projectName,side,27);
    field("인적 사항",people,side,27);
    const period=[header("활동 기간",70,{fill:null}),cell(form.period,body-70)];
    const periodH=Math.max(25,height(period));
    if(y+periodH+60>bottom) start(true);
    // 하나의 '활동 내용' 셀이 해당 쪽의 기간, 일지, 사진과 설명을 모두 묶는다.
    let activityTop=y;
    const finishActivity=()=>paint(header("활동 내용",side),margin,activityTop,y-activityTop);
    function nextActivityPage() {
      finishActivity();
      start(true);
      activityTop=y;
    }
    row(period,periodH,x);
    // 띄어쓰기로 칸을 맞추지 않고, 다음 줄도 같은 본문 시작점에 둔다.
    function detail(value,label,date) {
      const labelX=date?178:0, indent=label?labelX+28:12;
      const lines=pdf.wrap(value,10,body-16-indent).map(glyphs=>({glyphs,indent}));
      if(label) Object.assign(lines[0],{label:pdf.shape(label,true),labelX,date});
      return lines;
    }
    const compact=!form.blank && form.activities.length>=6;
    const entryPad=compact?9:12;
    for(const a of form.activities) {
      const date="○ "+a.date;
      const sameLine=compact && pdf.wrap(date,10,168,true).length===1;
      const entry=cell([
        ...(sameLine?[]:pdf.wrap(date,10,body-16,true)),
        ...detail(a.place,"장소",sameLine && pdf.shape(date,true)),
        ...detail(form.blank?"\n\n":a.content,"내용"),
      ],body,{leading:15});
      // 회차별 날짜·장소·내용은 함께 이동한다. 한 쪽을 넘는 회차만 줄 단위로 분할한다.
      const n=entry.lines.length;
      if(y+height([entry],entryPad)>bottom && (height([entry],entryPad)<=capacity || bottom-y<87))
        nextActivityPage();
      for(let i=0;i<n;) {
        if(bottom-y<42) nextActivityPage();
        let take=Math.min(n-i,Math.floor((bottom-y-entryPad)/entry.leading));
        if(n-i-take===1 && take>=3) take--;
        const part={...entry,lines:entry.lines.slice(i,i+take)};
        row([part],height([part],entryPad),x);
        i+=take;
      }
    }

    // 한 줄의 사진 세 장과 설명은 한 쪽에 두고, 세로 사진도 자르지 않는다.
    const photoWidth=body/3, imageH=110;
    for(let i=0;i<Math.max(photos.length,1);i+=3) {
      const group=[photos[i],photos[i+1],photos[i+2]];
      const captions=group.map(p=>cell(p?.caption||(form.blank?"사진 내용 설명":""),photoWidth,
        {center:true,size:9,pad:4}));
      const captionH=Math.max(25,height(captions));
      if(y+imageH+captionH>bottom) nextActivityPage();
      group.forEach((p,j)=>{
        const px=x+j*photoWidth;
        paint(cell(p?"":"활동 사진",photoWidth,{center:true}),px,y,imageH);
        if(!p) return;
        const scale=Math.min((photoWidth-6)/p.width,(imageH-6)/p.height);
        const w=p.width*scale, h=p.height*scale;
        pdf.photo(images.length,px+(photoWidth-w)/2,y+(imageH-h)/2,w,h);
        images.push(p);
      });
      y+=imageH;
      row(captions,captionH,x);
    }
    finishActivity();
    const section=(title,value)=>[
      pdf.shape("○ "+title,true),
      ...detail(form.blank?"\n\n":value),
    ];
    const summary=[...section("실천 결과",form.result),[],...section("실천 후 느낀 점",form.reflection)];
    field("실천 결과\n및\n느낀 점",summary,side,120,{leading:16});
  }

  function drawCertificate() {
    const label=104;
    const rosterWidth=width/2;
    const widths=[26,26,23,26,rosterWidth-167,66];
    const headings=["순서","학년","반","번호","성명","인정 시간"];
    const headerRow=[...headings,...headings].map((v,i)=>header(v,widths[i%6],{fill:null,pad:2,size:9.5}));
    const headerH=height(headerRow,8);
    let centerTop;
    function listHeader() {
      row([header("봉사활동 참여자 명단",width)],24);
      centerTop=y;
      row(headerRow,headerH);
    }
    function finishList() {
      pdf.rect(margin+rosterWidth-.75,centerTop,1.5,y-centerTop,border,"1 1 1");
    }
    const footer=[form.statement,form.date,form.teacher,form.authority].map(value=>
      cell(value,width,{center:true,bold:true,size:10}));
    const signHeight=footer.reduce((sum,c)=>sum+c.lines.length*c.leading,0)+55;
    for(let startIndex=0;startIndex<form.rows.length;startIndex+=30) {
      start();
      field("단체봉사 구분",form.category,label,24,{size:9.5});
      field("인적 사항",form.people,label,24);
      field("봉사활동 기간",form.period,label,24);
      const agency=[header("봉사활동 기관",label),cell(form.institution,width-label-188),
        header("기관 연락처",75),cell(form.phone,113)];
      if(y+height(agency,10)>bottom) start(true);
      row(agency,height(agency,10));
      field("봉사 영역",form.area,label,24);
      field("활동 장소",form.place,label,24);
      field("활동 내용",form.content,label,24);
      // 원본 순서대로 1~15번을 왼쪽에, 16~30번을 오른쪽에 놓는다.
      const roster=Array.from({length:15},(_,i)=>{
        const at=startIndex+i;
        return [form.rows[at],form.rows[at+15]].flatMap(values=>values.map((v,j)=>{
          const empty=j===4 && !values[1] && v==="이하 여백";
          return cell(v,widths[j],{size:9.5,center:true,leading:12,pad:2,
            ...(empty && {fill:".95 .96 .97",color:".25 .29 .32",bold:true})});
        }));
      });
      const listH=24+headerH;
      const minH=roster.reduce((s,r)=>s+height(r,4),0);
      // 긴 활동 내용 뒤에 명단이 잘릴 경우 명단과 서명을 통째로 다음 쪽에 배치한다.
      const keep=listH+minH+signHeight;
      if(y+(keep<=capacity?keep:listH+height(roster[0],4))>bottom) start(true);
      listHeader();
      const gap=Math.min(4,Math.max(0,(bottom-y-minH-signHeight)/15));
      roster.forEach((r,i)=>{
        const h=height(r,4)+gap;
        const tail=i===12 ? roster.slice(i).reduce((s,row)=>s+height(row,4)+gap,signHeight) :
          h+(i===14?signHeight:0);
        if(y+tail>bottom+.01) { finishList(); start(true); listHeader(); }
        row(r,h);
      });
      finishList();
      // 날짜와 날인란은 마지막 명단 행과 함께 인쇄한다.
      const h=Math.min(bottom-y,signHeight+48);
      pdf.rect(margin,y,width,h,border);
      pdf.rect(margin,tableTop,width,y+h-tableTop,border,null,1.1);
      const spacing=(h-signHeight+55)/5;
      for(const c of footer) {
        y+=spacing;
        for(const line of c.lines) {
          pdf.text(line,margin+width/2,y+11,c.size,.5);
          y+=c.leading;
        }
      }
    }
  }
  if(report) drawReport();
  else drawCertificate();
}
