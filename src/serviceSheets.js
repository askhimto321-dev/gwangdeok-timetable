// 학교 양식 파일에서 잰 글꼴, 자간, 줄 간격, 칸 크기다. 양식에 적혀 있던 사례와 메모는 옮기지 않는다.
import { box, buildSheet, line, measure, para, paras, type } from "./formSheet.js";

const gray="E5E5E5", frame="7F7F7F";
const frameLines={thin:[1,5,frame],wide:[1,7,frame],double:[8,7,frame]};
const wide={left:"wide",right:"wide",top:"wide",bottom:"wide"};
const m10=type("malgun",1000), b10=type("malgun",1000,{bold:true});
const m11=type("malgun",1100,{gap:-9}), title=type("malgun",1400,{bold:true});
const head=(width,text,opts)=>box(width,paras(text,b10,{line:130}),{fill:gray,...opts});
// 원본보다 긴 값은 글자를 지우지 않고 한 단계만 줄여 칸 안에 둔다.
const fit=(font,text,length,size)=>text.length>length ? {...font,size} : font;

export function planSheets(form) {
  const pad=[510,510,141,141], tight=[141,141,141,141], roomy=[141,141,450,450];
  const name=()=>line(2131,[head(10941,"프로젝트명"),box(37331,paras(form.projectName,m10))]);
  const rows=[
    line(1282,[
      box(33362,[para(form.title,title,{line:170}),para(form.subtitle,type("malgun",1200,{bold:true}))],{rowSpan:2,fill:gray}),
      box(2466,paras("결\n재",b10),{rowSpan:2,fill:gray}),
      box(6208,para("담당교사",b10),{fill:gray}),box(6236,para("부장",b10),{fill:gray})]),
    line(3175,[box(6208,para("",b10),{fill:gray}),box(6236,para("",b10),{fill:gray})],{x:35828}),
    name(),
  ];
  const half=form.people.length/2;
  const left=[3146,5669,5669,4223], right=[3090,5641,5641,4252];
  const pair=(cells,make)=>cells.map((v,i)=>make([...left,...right][i],v,
    {edges:i===3?{right:"double"}:i===4?{left:"double"}:{}}));
  const labels=["순서","학번","성명","비고"];
  rows.push(line(2131,[head(10941,"인적사항",{rowSpan:half+1}),...pair([...labels,...labels],(w,v,opts)=>head(w,v,{pad:tight,...opts}))]));
  for(let i=0;i<half;i++) rows.push(line(2131,pair([...form.people[i],...form.people[i+half]],
    (w,v,opts)=>box(w,para(v,fit(m10,v,5,900)),{pad:tight,...opts})),{x:10941}));
  rows.push(line(2131,[head(10941,"활동 기간 및 시간"),box(37331,para(form.period,type("malgun",1000,{gap:4})))]));
  const goals=form.goals.flatMap(([name,value])=>value.split("\n").map((v,i)=>
    para(i ? v : [["○ "+name+" : ",b10],[v,m10]],m10,{align:"left"})));
  rows.push(line(6261,[head(10941,"활동 동기 및\n활동 목표"),box(37331,goals.length?goals:para("",m10,{align:"left"}),{pad:[510,510,400,400]})]));
  const widths=[2636,8305,8276,15704,6661,6690];
  const titles=()=>line(2970,["차시","활동일시(월/일)","봉사활동 영역","봉사활동 내용","봉사주관기관","봉사장소"].map((name,i)=>
    box(widths[i],para(name,i===4?{...b10,gap:-8}:b10),{fill:gray,pad:i?tight:[0,0,141,141]})),{group:"head",repeat:true});
  // 회차 줄은 모두 가운데로 맞춘다. 한 쪽을 조금 넘으면 줄의 위아래 여백을 고르게 줄인다.
  const session=snug=>(values,at,all)=>line(2801,values.map((v,i)=>box(widths[i],
    paras(v,[m10,type("malgun",1100),type("malgun",1100,{gap:-4})][i] || fit(m11,v,34,1000),i===1 || i===2?{line:130}:{}),
    {fill:i?null:gray,pad:roomy})),{snug,...(at===all.length-1 && {group:"sign"})});
  const sign=line(10400,[box(48272,[
    ...form.sign.map(v=>para(v,b10,{line:v.startsWith("위와")?160:180})),
    para(" "+form.principal,b10,{align:"left"})],{pad:[510,510,800,600]})],{flex:true,group:"sign"});
  const build=list=>buildSheet({title:form.title,mark:form.mark,margins:[5669,5669,4252,4252,2835,2835],
    markFont:b10,lines:frameLines,outer:wide,rows:list,pad,
    // 컴퓨터마다 글꼴 너비가 조금씩 달라 한 줄이 늘어도 쪽이 넘어가지 않게 비워 둔다.
    reserve:2400});
  const over=list=>measure(build(list)).split;
  const whole=[...rows,titles(),...form.sessions.map(session(true)),sign];
  if(!over(whole))return [build(whole)];

  // 한 쪽에 다 들어가지 않으면 회차 사이에서 나눈다. 다음 쪽에도 프로젝트명과 표 머리줄을 넣고,
  // 서명란만 혼자 넘어가지 않도록 마지막 회차를 함께 둔다.
  const pages=[], next=()=>[name(),titles()];
  let page=[...rows,titles()], count=0;
  const turn=start=>{pages.push(page);page=start;count=0;};
  for(const row of form.sessions.map(session(false))) {
    if(over([...page,row])) {
      if(count)turn(next());
      else if(!pages.length){page.pop();turn(next());}
    }
    page.push(row);
    count++;
  }
  if(over([...page,sign]) && count>1) {
    const last=page.pop();
    turn([...next(),last]);
  }
  page.push(sign);
  return [...pages,page].map(build);
}

const sky="E7F4F6", teal="74C3CC";
const tealLines={thin:[1,1,teal],none:[0,1,teal],double:[8,1,teal],dot:[3,1,teal]};
const d10=type("dotum",1000,{gap:-3}), dB=type("dotum",1000,{gap:-3,bold:true}), dL=type("dotum",1000,{gap:-5});
export function reportSheet(form,photos=[]) {
  const pad=[510,510,141,141], leftText={align:"left"};
  const label=(text,opts)=>box(7966,paras(text,dL,{line:130}),{fill:sky,...opts});
  const indented=(text,first)=>text.split("\n").map((v,i)=>para([[i?"    ":first,d10],[v,d10]],d10,leftText));
  // 활동마다 날짜, 장소, 내용을 한 묶음으로 두어 쪽이 바뀔 때도 함께 넘긴다.
  const many=!form.blank && form.activities.length>=6;
  const activities=form.activities.flatMap(({date,place,content},i)=>[
    ...(many ? [para([["○ "+date,dB],["   • 장소: "+place,d10]],d10,leftText)] :
      [para("○ "+date,dB,leftText),...indented(place," • 장소: "),para(" • 내용",d10,leftText)]),
    ...indented(content,"   - "),
    ...(many ? [] : [para("",d10,leftText)]),
  ].map(p=>({...p,block:"session-"+i})));
  if(!many && activities.length)activities.pop();
  const groups=Math.max(1,Math.ceil(photos.length/3));
  const rows=[
    line(2714,[box(50423,para(form.title,title,{line:130}),{fill:gray,edges:{bottom:"none"}})],{group:"title",repeat:true}),
    line(2714,[label("프로젝트명",{edges:{top:"none"}}),
      box(42457,paras(form.projectName,type("kopub",1100,{bold:true})),{edges:{top:"none"}})]),
    line(2714,[label("인적사항",{edges:{bottom:"double"}}),
      box(42457,para(form.people,d10,leftText),{edges:{bottom:"double"}})]),
    line(2299,[label("활동 내용",{rowSpan:2+2*groups,edges:{top:"double"}}),
      box(7006,para("활동 기간",dB),{edges:{top:"double"}}),
      box(35451,para(form.period,d10,{align:"left",left:800,right:800}),{edges:{top:"double"}})]),
    line(27546,[box(42457,activities.length?activities:para("",d10))],{x:7966,flex:true}),
  ];
  const widths=[14721,13870,13866];
  for(let i=0;i<groups;i++) {
    const slots=widths.map((width,j)=>({width,image:photos[3*i+j],index:3*i+j+1,
      edges:{...(j && {left:"dot"}),...(j<2 && {right:"dot"})}}));
    const group="photo-"+i;
    rows.push(line(10313,slots.map(({width,image,index,edges})=>
      box(width,para(photos.length?"":"활동 사진",d10),{image,index,edges})),{x:7966,group}));
    rows.push(line(2571,slots.map(({width,image,edges})=>
      box(width,para(image?.caption || (photos.length ? "" : "사진 내용 설명"),image?d10:type("dotum",1000,{gap:-3,italic:true})),{edges})),{x:7966,group}));
  }
  const notes=value=>(form.blank?"\n":value).split("\n").map(v=>para("  - "+v,d10,leftText));
  rows.push(line(13331,[label("실천 결과\n및\n느낀점"),box(42457,[para("○ 실천 결과",dB,leftText),...notes(form.result),
    para("",d10),para("○ 실천 후 느낀점",dB,leftText),...notes(form.reflection)])],{flex:true}));
  return buildSheet({title:form.title,mark:form.mark,markFont:type("headline",1200),
    margins:[4251,4251,4252,4252,2835,2835],lines:tealLines,outer:{left:"none",right:"none"},rows,pad});
}

// 분 단위 인정 시간이 없으면 양식의 열 너비를 그대로 쓰고, 있으면 시간 칸을 넓혀 한 줄에 둔다.
export function certificateSheets(form) {
  const minutes=form.rows.some(r=>r[5].includes("분"));
  const halves=minutes ? [[2700,2700,2700,2700,6572,6600],[2700,2700,2700,2700,6570,6600]] :
    [[3429,3524,3524,3524,5976,3995],[3429,3429,3429,3429,6259,3995]];
  const widths=halves.flat();
  const value={align:"left",left:1000,right:1000}, wideText=type("malgun",1000,{gap:4});
  const pages=[];
  for(let from=0;from<form.rows.length;from+=30) {
    const info=(name,text,min=2412,font=wideText)=>line(min,[head(9929,name),box(38013,paras(text,font,value))]);
    const pair=(values,make)=>values.map((v,i)=>make(widths[i],v,
      {edges:i===5?{right:"double"}:i===6?{left:"double"}:{}}));
    const labels=["순서","학년","반","번호","성명",minutes?"인정시간":"인정\n시간"];
    const rows=[
      line(3095,[box(47942,para(form.title,title),{fill:gray})],{group:"title",repeat:true}),
      info("단체봉사 구분",form.category,2412,type("malgun",1000,{gap:-13})),info("인적사항",form.people),info("봉사활동 기간",form.period),
      line(2412,[head(9929,"봉사활동 기관"),box(19777,para(form.institution,wideText,value)),
        head(7229,"기관 연락처"),box(11007,para(form.phone,wideText,value))]),
      info("봉사영역",form.area,2613),info("활동 장소",form.place),info("활동 내용",form.content),
      line(2282,[head(47942,"봉사활동 참여자 명단")],{group:"list",repeat:true}),
      line(2863,pair([...labels,...labels],(w,v,opts)=>box(w,paras(v,{...b10,gap:minutes?0:4},{line:130}),opts)),{group:"list",repeat:true}),
    ];
    for(let i=0;i<15;i++) rows.push(line(1790,pair([...form.rows[from+i],...form.rows[from+i+15]],
      (w,v,opts)=>box(w,para(v,fit(wideText,v,6,v.length>9?800:900)),opts)),
      {snug:true,group:i>12?"sign":i?undefined:"list"}));
    const seal={align:"left",indent:26102,line:250};
    rows.push(line(17405,[box(47942,[para(form.statement,b10,{line:180}),para("",b10),para(form.date,b10),
      para("",b10),para(form.teacher,b10,seal),para(form.authority,b10,seal)])],{flex:true,group:"sign"}));
    pages.push(buildSheet({title:form.title,mark:form.mark,markFont:b10,margins:[5669,5669,4252,4252,2835,2835],
      lines:frameLines,outer:wide,rows}));
  }
  return pages;
}

export function serviceSheets(form,photos) {
  if(form.kind==="plan")return planSheets(form);
  if(form.kind==="report")return [reportSheet(form,photos)];
  return certificateSheets(form);
}
