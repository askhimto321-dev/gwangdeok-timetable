// 한글 서식의 열 너비와 병합 경계를 한글 단위(1/100 pt)로 지정한다.
// 첨부 파일에 있던 학생 예시, 메모, 작성자 정보는 배포하거나 복사하지 않는다.
import { escXml } from "./addPlanHwpx.js";

const reportColumns = [7966,7006,7715,13870,13866];
// 학년·반·번호의 여유 폭을 성명과 시간 쪽으로 옮긴다. 양쪽의 열 너비는 같다.
const half = [2600,2600,2300,2600,8500,6600];
const certificateColumns = [...half,...half];
// 학교 계획서 원본 표의 세로 경계 16칸. 인적사항, 결재란, 차시 표가 서로 다른 경계를 나눠 쓴다.
export const planColumns = [2636,8305,3146,5130,539,5669,4223,3090,624,1559,907,2551,3203,454,1984,4252];
const gray = "#E5E5E5";
export const planFills = {
  title:[gray,{left:"wide",top:"wide"}], head:[gray,{top:"wide"}], headEnd:[gray,{top:"wide",right:"wide"}],
  slot:[gray], slotEnd:[gray,{right:"wide"}],
  label:[gray,{left:"wide"}], value:[null,{right:"wide"}],
  th:[gray], thBefore:[gray,{right:"double"}], thAfter:[gray,{left:"double"}], thEnd:[gray,{right:"wide"}],
  cell:[null], before:[null,{right:"double"}], after:[null,{left:"double"}],
  sign:[null,{left:"wide",right:"wide",bottom:"wide"}],
};
const sum = items => items.reduce((a,b)=>a+b,0);
export const serviceFontSizes = {1:850,2:950,12:1100,19:1400,26:950};
const planFontSizes = {1:900,2:1000,12:1200,19:1400,26:1000};
export const formFontSizes = kind => kind==="plan" ? planFontSizes : serviceFontSizes;

// 문서 머리말에 서식별 셀 테두리와 채우기를 추가한다.
export function serviceStyles(xml,kind) {
  const report = kind==="report";
  const blue="#E7F4F6", fontSizes=formFontSizes(kind);
  const fills = kind==="plan" ? planFills : report ? {
    title:[gray,{left:"NONE",right:"NONE",bottom:"NONE"}],
    label:[blue,{left:"NONE"}], value:[null,{right:"NONE"}], cell:[],
    photoLeft:[null,{right:"DOT"}], photoMid:[null,{left:"DOT",right:"DOT"}],
    photoRight:[null,{left:"DOT",right:"NONE"}],
  } : {
    title:[gray,{left:"wide",right:"wide",top:"wide"}], label:[gray,{left:"wide"}],
    value:[null,{right:"wide"}], cell:[], phone:[gray], band:[gray,{left:"wide",right:"wide"}],
    left:[null,{left:"wide"}], before:[null,{right:"wide"}],
    sign:[null,{left:"wide",right:"wide",bottom:"wide"}],
  };
  const base = xml.match(/<hh:borderFill id="4"[\s\S]*?<\/hh:borderFill>/)?.[0];
  const count = Number(xml.match(/<hh:borderFills itemCnt="(\d+)"/)?.[1]);
  if(!base || !count) throw new Error("한글 문서의 표 서식을 읽을 수 없습니다.");
  const borders = {};
  const styles = Object.entries(fills).map(([name,[color,sides={}]],i)=>{
    borders[name]=count+i+1;
    const fill = color ? '<hc:fillBrush><hc:winBrush faceColor="'+color+'" hatchColor="#999999" alpha="0"/></hc:fillBrush>' : "";
    return base.replace('id="4"','id="'+borders[name]+'"')
      .replace(/<hh:(left|right|top|bottom)Border [^>]*\/>/g,(_,side)=>{
        const type={wide:"SOLID",double:"DOUBLE_SLIM"}[sides[side]] || sides[side] || "SOLID";
        const width=report?"0.12":["wide","double"].includes(sides[side])?"0.5":"0.3";
        return `<hh:${side}Border type="${type}" width="${width} mm" color="${report?"#74C3CC":"#7F7F7F"}"/>`;
      }).replace("</hh:borderFill>",fill+"</hh:borderFill>");
  });
  return {borders,xml:xml
    .replace(/<hh:borderFills itemCnt="\d+"/,'<hh:borderFills itemCnt="'+(count+styles.length)+'"')
    .replace("</hh:borderFills>",styles.join("")+"</hh:borderFills>")
    .replace(/<hh:charPr id="(1|2|12|19|26)"[^>]*>/g,(match,id)=>match
      .replace(/height="\d+"/,'height="'+fontSizes[id]+'"').replace(/textColor="[^"]+"/,'textColor="#000000"'))
    .replace(/<hh:paraPr id="(11|21|27)"[\s\S]*?<\/hh:paraPr>/g,(match,id)=>{
      const style=match.replaceAll('"KEEP_WORD"','"BREAK_WORD"');
      return id==="21" ? style.replaceAll('type="PERCENT" value="150"','type="PERCENT" value="100"') : style;
    })};
}

function advance(ch,font,sizes=serviceFontSizes) {
  const ratio=/[ ,.:~-]/.test(ch) ? 0.35 : /[0-9]/.test(ch) ? 0.6 : /[A-Za-z]/.test(ch) ? 0.72 : 1;
  return sizes[font]*ratio;
}
function textHeight(value,width,font,sizes) {
  let lines=1, used=0;
  for(const ch of value) {
    if(ch==="\n"){ lines++; used=0; continue; }
    const n=advance(ch,font,sizes);
    if(used+n>width){ lines++; used=0; }
    used+=n;
  }
  return Math.ceil(lines*sizes[font]*1.3)+380;
}

// 명단은 학번·성명 한 쌍을 단위로 줄을 나눠 학번만 줄 끝에 남지 않게 한다.
function memberLines(people) {
  const width=sum(reportColumns.slice(1))-2*510;
  let used=0;
  return people.split(/, (?=\d{5} )/).map((pair,i,list)=>{
    const value=pair+(i<list.length-1?",":"");
    const size=sum(Array.from(value,ch=>advance(ch,2)));
    const next=i>0 && used+advance(" ",2)+size>width;
    used=(next||!i?0:used+advance(" ",2))+size;
    return (!i?"":next?"\n":" ")+value;
  }).join("");
}
const cell=(value,span=1,style="cell",opts={})=>({value:String(value??""),span,style,font:2,...opts});
const label=(value,span=1,style="label")=>cell(value,span,style,{font:26});
const field=(value,span,style="value")=>cell(value,span,style,{left:true});

// 행 높이는 최소치로 사용한다. 병합 셀은 실제로 늘어난 행 높이를 합산해 만든다.
function formTable(rows,columns,format,writer,kind) {
  const {id,run,paragraph,text,picture}=writer;
  const report=kind==="report", sizes=formFontSizes(kind);
  const tableId=id(), width=sum(columns);
  const pad=c=>report || c.left ? 510 : 141;
  const margins=c=>`left="${pad(c)}" right="${pad(c)}" top="141" bottom="141"`;
  const heights=rows.map(({cells,min,start=0})=>{
    let col=start;
    return Math.max(min,...cells.map(c=>{
      const w=sum(columns.slice(col,col+c.span));
      col+=c.span;
      return c.image||c.rowSpan ? 0 : textHeight(c.value,w-pad(c)*2,c.font,sizes);
    }));
  });
  // 분 단위 시수나 긴 성명이 여러 행을 차지하면 날인란의 빈 공간부터 줄인다.
  // 기재할 문구는 유지하고 날짜와 서명이 따로 넘어가는 것을 최소화한다.
  const pageLimit=72900;
  if(!report && sum(heights)>pageLimit) {
    const signature=rows.at(-1).cells[0];
    const available=pageLimit-sum(heights.slice(0,-1));
    if(available<textHeight(signature.value,width-2*pad(signature),signature.font,sizes)) {
      signature.value=signature.value.replaceAll("\n\n","\n");
    }
    heights[heights.length-1]=Math.max(available,textHeight(signature.value,width-2*pad(signature),signature.font,sizes));
  }
  const height=sum(heights);
  const contents=rows.map(({cells,start=0},r)=>{
    let col=start;
    const tr=cells.map(c=>{
      const colAddr=col, rowSpan=c.rowSpan||1;
      const w=sum(columns.slice(col,col+c.span)), h=sum(heights.slice(r,r+rowSpan));
      col+=c.span;
      let value;
      if(c.image)value=paragraph(run(picture(c.image,c.index,id(),w-2*pad(c)-120,h-1000),1),21);
      else if(c.lines)value=c.lines.map(([heading,body,font=26,left=c.left])=>paragraph(
        run("<hp:t>"+escXml(heading)+"</hp:t>",font)+
        (body?run("<hp:t>"+escXml(body)+"</hp:t>",c.font):""),left?11:27)).join("");
      else value=text(c.value,c.font,c.left?11:27);
      return `<hp:tc name="" header="${r===0 && kind!=="plan"?1:0}" hasMargin="1" protect="0" editable="0" dirty="0" borderFillIDRef="${format.borders[c.style]}">`+
        '<hp:subList id="" textDirection="HORIZONTAL" lineWrap="BREAK" vertAlign="CENTER" linkListIDRef="0" linkListNextIDRef="0" textWidth="0" textHeight="0" hasTextRef="0" hasNumRef="0">'+
        value+'</hp:subList>'+
        `<hp:cellAddr colAddr="${colAddr}" rowAddr="${r}"/><hp:cellSpan colSpan="${c.span}" rowSpan="${rowSpan}"/><hp:cellSz width="${w}" height="${h}"/>`+
        `<hp:cellMargin ${margins(c)}/></hp:tc>`;
    });
    return "<hp:tr>"+tr.join("")+"</hp:tr>";
  });
  // 긴 회차·소감은 셀 안에서 다음 쪽으로 이어 쓰도록 한다.
  const split=height>pageLimit;
  return `<hp:tbl id="${tableId}" zOrder="${tableId}" numberingType="TABLE" textWrap="TOP_AND_BOTTOM" textFlow="BOTH_SIDES" lock="0" dropcapstyle="None" pageBreak="${split?"TABLE":"CELL"}" repeatHeader="1" rowCnt="${rows.length}" colCnt="${columns.length}" cellSpacing="0" borderFillIDRef="${format.borders.cell}" noAdjust="0">`+
    `<hp:sz width="${width}" widthRelTo="ABSOLUTE" height="${height}" heightRelTo="ABSOLUTE" protect="0"/>`+
    `<hp:pos treatAsChar="${split?0:1}" affectLSpacing="0" flowWithText="1" allowOverlap="0" holdAnchorAndSO="0" vertRelTo="PARA" horzRelTo="PARA" vertAlign="TOP" horzAlign="CENTER" vertOffset="0" horzOffset="0"/>`+
    `<hp:outMargin left="0" right="0" top="0" bottom="0"/><hp:inMargin ${margins({})}/>`+
    contents.join("")+"</hp:tbl>";
}

function reportRows(form,photos) {
  const groups=Math.max(1,Math.ceil(photos.length/3));
  // 회차마다 행을 구분하고, 날짜와 항목 이름만 굵게 표시한다.
  const activityCount=form.activities.length;
  const sessionHeight=form.blank ? 9182 : Math.min(5800,Math.max(4200,Math.ceil(27546/(activityCount||1))));
  const session=(heading,value)=>value.split("\n").map((line,i)=>
    [i===0 ? heading+"　" : "　　　",line]);
  const detail=lines=>({...field(lines.map(line=>line.join("")).join("\n"),4),lines});
  const rows=[
    {min:2714,cells:[cell(form.title,5,"title",{font:19})]},
    {min:2714,cells:[label("프로젝트명"),field(form.projectName,4)]},
    {min:2714,cells:[label("인적 사항"),field(memberLines(form.people),4)]},
    {min:2299,cells:[cell("활동 내용",1,"label",{font:26,rowSpan:1+activityCount+2*groups}),
      label("활동 기간",1,"cell"),field(form.period,3)]},
  ];
  for(const {date,place,content} of form.activities){
    const activity=detail([["○ "+date],...session("장소",place),...session("내용",content)]);
    rows.push({min:sessionHeight,start:1,cells:[activity]});
  }
  for(let i=0;i<groups;i++) {
    const slots=["photoLeft","photoMid","photoRight"].map((style,j)=>{
      const index=3*i+j;
      return {style,image:photos[index],index:index+1,span:j?1:2};
    });
    rows.push({min:10313,start:1,cells:slots.map(({style,span,image,index})=>
      cell("활동 사진",span,style,{image,index}))});
    rows.push({min:2571,start:1,cells:slots.map(({style,span,image})=>
      cell(image?.caption || (photos.length ? "" : "사진 내용 설명"),span,style))});
  }
  const notes=value=>(form.blank?"\n\n":value).split("\n").map(line=>["",line]);
  const result=detail([["○ 실천 결과"],...notes(form.result),[""],["○ 실천 후 느낀 점"],...notes(form.reflection)]);
  rows.push({min:13331,cells:[label("실천 결과\n및\n느낀 점"),result]});
  return rows;
}

function certificateRows(form,people) {
  const rows=[{min:3095,cells:[cell(form.title,12,"title",{font:19})]}];
  const info=(name,value,min=2412)=>rows.push({min,cells:[label(name,4),field(value,8)]});
  info("단체봉사 구분",form.category);
  info("인적 사항",form.people);
  info("봉사활동 기간",form.period);
  rows.push({min:2412,cells:[label("봉사활동 기관",4),field(form.institution,3,"cell"),
    label("기관 연락처",3,"phone"),field(form.phone,2)]});
  info("봉사 영역",form.area,2613);
  info("활동 장소",form.place);
  info("활동 내용",form.content);
  rows.push({min:2282,cells:[label("봉사활동 참여자 명단",12,"band")]});
  const headers=["순서","학년","반","번호","성명","인정 시간"];
  const edges={0:"left",5:"before",6:"left",11:"value"};
  function pair(left,right,header=false) {
    const cells=[...left,...right].map((v,i)=>{
      const compact=(i%6===5 && v.length>7) || (i%6===4 && v.length>8);
      return cell(v,1,edges[i]||"cell",{font:header || v==="이하 여백"?26:compact?1:2});
    });
    rows.push({min:header?2260:1790,cells});
  }
  pair(headers,headers,true);
  for(let i=0;i<15;i++)pair(people[i],people[i+15]);
  const sign=[form.statement,form.date,form.teacher,form.authority].join("\n\n");
  rows.push({min:17405,cells:[cell(sign,12,"sign",{font:26})]});
  return rows;
}

function planRows(form) {
  const strong=(value,span,style,opts)=>cell(value,span,style,{font:26,...opts});
  const rows=[
    {min:1276,cells:[
      cell(form.title+"\n"+form.subtitle,9,"title",{rowSpan:2,font:19,lines:[[form.title,"",19],[form.subtitle,"",12]]}),
      strong("결\n재",2,"head",{rowSpan:2}),strong("담당교사",3,"head"),strong("부장",2,"headEnd")]},
    {min:3175,start:11,cells:[cell("",3,"slot"),cell("",2,"slotEnd")]},
    {min:2126,cells:[label("프로젝트명",2),cell(form.projectName,14,"value")]},
  ];
  const half=form.people.length/2;
  rows.push({min:2126,cells:[strong("인적사항",2,"label",{rowSpan:half+1}),
    strong("순서",1,"th"),strong("학번",2,"th"),strong("성명",1,"th"),strong("비고",1,"thBefore"),
    strong("순서",1,"thAfter"),strong("학번",4,"th"),strong("성명",3,"th"),strong("비고",1,"thEnd")]});
  for(let i=0;i<half;i++) {
    const [a,b]=[form.people[i],form.people[i+half]];
    rows.push({min:2126,start:2,cells:[cell(a[0]),cell(a[1],2),cell(a[2]),cell(a[3],1,"before"),
      cell(b[0],1,"after"),cell(b[1],4),cell(b[2],3),cell(b[3],1,"value")]});
  }
  rows.push({min:2126,cells:[label("활동 기간 및 시간",2),cell(form.period,14,"value")]});
  // 항목 이름은 굵게, 이어지는 줄은 본문으로 둔다. 빈 양식은 원본의 칸 높이를 유지한다.
  const goals=form.goals.flatMap(([name,value])=>
    value.split("\n").map((line,i)=>i ? ["",line] : ["○ "+name+"　",line]));
  rows.push({min:6265,cells:[label("활동 동기 및\n활동 목표",2),
    {...field(goals.map(line=>line.join("")).join("\n"),14),...(goals.length && {lines:goals})}]});
  const spans=[1,1,2,6,3,3];
  rows.push({min:2976,cells:["차시","활동일시(월/일)","봉사활동 영역","봉사활동 내용","봉사주관기관","봉사장소"]
    .map((name,i)=>strong(name,spans[i],i===0?"label":i===5?"thEnd":"th"))});
  for(const session of form.sessions) rows.push({min:2806,
    cells:session.map((value,i)=>cell(value,spans[i],i===0?"label":i===5?"value":"cell"))});
  rows.push({min:8135,cells:[strong([...form.sign,form.principal].join("\n"),16,"sign",{
    lines:[...form.sign.map(line=>[line]),[" "+form.principal,"",26,true]]})]});
  return rows;
}

// HWP와 HWPX에서 표의 열, 순서, 사진과 병합 범위를 공유한다.
export function serviceTables(doc) {
  const form=doc.serviceForm;
  if(form.kind==="plan")return [{columns:planColumns,rows:planRows(form)}];
  if(form.kind==="report")return [{columns:reportColumns,rows:reportRows(form,doc.photos||[])}];
  const pages=[];
  for(let i=0;i<form.rows.length;i+=30)
    pages.push({columns:certificateColumns,rows:certificateRows(form,form.rows.slice(i,i+30))});
  return pages;
}

export function serviceSection(doc,format,writer) {
  const form=doc.serviceForm;
  const {layout,run,paragraph}=writer;
  const margin={report:4251,plan:5600}[form.kind] || 4535;
  const section=layout.replace(/<hp:margin [^>]+\/>/,
    `<hp:margin header="0" footer="0" gutter="0" left="${margin}" right="${margin}" top="5200" bottom="4252"/>`);
  return serviceTables(doc).map(({rows,columns},i)=>{
    const setup=i===0 ? run(section,1) : "";
    const mark=form.mark ? paragraph(setup+run("<hp:t>"+escXml(form.mark)+"</hp:t>",12),11,i?1:0) : "";
    const table=formTable(rows,columns,format,writer,form.kind);
    return mark+paragraph((mark?"":setup)+run(table+"<hp:t/>",1),21,!mark&&i?1:0);
  }).join("");
}
