// 학생주도성프로젝트 출석부와 최종 보고서. 학교 양식의 칸 순서와 글꼴을 따르고 저장 자료에는 손대지 않는다.
import { slotMinutes } from "./projectRules.js";
import { COMPLETE_MINUTES, formatMinutes, reportMembers, studentStats } from "./projectFlow.js";
import { memberRole } from "./projectMembers.js";
import { box, buildSheet, line, para, paras, type } from "./formSheet.js";

export const researchKinds={attendance:"학생 주도성 프로젝트 활동 출석부",report:"학생 주도성 프로젝트 활동 최종 보고서"};
const clean=value=>String(value ?? "").replace(/\r\n?/g,"\n").replace(/\t/g,"    ")
  .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff\ud800-\udfff]/gu,"").trim();
const total=slots=>slots.reduce((n,s)=>n+slotMinutes(s),0);
const ordered=slots=>[...slots || []].sort((a,b)=>
  String(a.date).localeCompare(String(b.date)) || String(a.start).localeCompare(String(b.start)));
const validDay=d=>/^\d{4}-\d\d-\d\d$/.test(d || "");
const monthDay=d=>validDay(d) ? Number(d.slice(5,7))+"월 "+Number(d.slice(8))+"일" : "";
const fullDay=d=>d.slice(0,4)+"년 "+monthDay(d);

export const attendanceRows=p=>[...p.members || []].sort((a,b)=>a.sid.localeCompare(b.sid)).map(m=>{
  const {minutes}=studentStats({...p,actual:p.actual || []},m.sid);
  return {...m,role:memberRole(p,m),minutes,complete:minutes>=COMPLETE_MINUTES};
});

export function researchForm(project,kind) {
  if(!Object.hasOwn(researchKinds,kind))throw new Error("학주프 서식을 확인하세요.");
  const blank=project.blank===true;
  const p=blank ? {year:project.year,type:"research",members:[],plan:[],actual:[]} : project;
  const base={kind:"research-"+kind,blank,title:researchKinds[kind],mark:p.preview?"연습용":"",
    projectName:clean(p.title),teacher:clean(p.teacherName),content:clean(p.purpose)};
  if(kind==="attendance") {
    // 활동 전에는 계획한 날짜로 출석부를 뽑아 자필 서명을 받고, 활동 뒤에는 실제 날짜와 시간계를 채운다.
    const recorded=!!p.actual?.length;
    const closed=["reportSubmitted","reviewed","approved"].includes(p.status);
    const sessions=ordered(recorded ? p.actual : p.plan).map(s=>({date:validDay(s.date) ? Number(s.date.slice(5,7))+"/"+Number(s.date.slice(8)) : "",
      time:s.start && s.end ? s.start+"\n~"+s.end : "",absent:s.absent || []}));
    return {...base,sessions,people:attendanceRows(p).map(m=>({sid:clean(m.sid),name:clean(m.name),
      hours:recorded && closed ? formatMinutes(m.minutes) : "",complete:recorded && closed ? (m.complete?"O":"X") : ""}))};
  }
  const slots=ordered(p.actual), dates=[...new Set(slots.map(s=>s.date).filter(validDay))];
  const emptyDay=p.year+"년    월    일";
  const period=dates.length ? fullDay(dates[0])+"부터 "+fullDay(dates.at(-1))+"까지 ( "+dates.length+" )일간, 총 ( "+
    (total(slots)%60 ? formatMinutes(total(slots))+" )" : total(slots)/60+" )시간") :
    emptyDay+"부터 "+emptyDay+"까지 (    )일간, 총 (    )시간";
  const people=reportMembers({...p,actual:p.actual || []}).map(m=>({...m,role:memberRole(p,m)}));
  return {...base,period,people:people.map(m=>({sid:clean(m.sid),name:clean(m.name),
    note:{대표:"회장",부대표:"부회장"}[m.role] || ""})),
  sessions:slots.map(s=>({head:monthDay(s.date)+" "+s.start+"~"+s.end+"(총 "+formatMinutes(slotMinutes(s))+")",
    place:clean(s.place),content:clean(s.content)})),
  result:clean(p.result),
  thoughts:people.map(m=>({name:clean(m.sid)+" "+clean(m.name),text:clean(p.reflections?.[m.sid])})),
  shared:clean(p.reflection)};
}

const ink="000000", gray="F2F2F2";
const lines={thin:[1,1,ink],wide:[1,6,ink],double:[8,6,ink],none:[0,1,ink],dot:[3,1,ink]};
const wide={left:"wide",right:"wide",top:"wide",bottom:"wide"};
const batang=(size,opts)=>type("batang",size,opts);
const b12=batang(1200,{bold:true}), b14=batang(1400,{bold:true}), t12=batang(1200), t10=batang(1000);
const headline=type("headline",2000);
const band=[510,510,283,283];
const chunks=(items,size)=>Array.from({length:Math.max(1,Math.ceil(items.length/size))},(_,i)=>items.slice(i*size,(i+1)*size));

export function attendanceSheets(form) {
  const label=(width,text,opts)=>box(width,paras(text,b12,{line:115}),{fill:gray,...opts});
  const sheets=[];
  // 한 장에 10회차, 15명까지 둔다. 넘치면 같은 머리줄로 다음 장을 만든다.
  const dates=chunks(form.sessions,10), pages=chunks(form.people,15);
  dates.forEach((sessions,d)=>pages.forEach((people,n)=>{
    const slots=Array.from({length:10},(_,i)=>sessions[i] || {date:"",time:"",absent:[]});
    const list=[...people];
    while(list.length<(form.blank || form.people.length<10 ? 10 : 0))list.push({sid:"",name:"",hours:"",complete:""});
    const times=(height,name,make,font,opts)=>line(height,[label(4423,name),...slots.map((s,i)=>
      box(4423,paras(make(s,i),font,{line:115}),{fill:gray,...opts}))],{x:15150,group:"head",repeat:true});
    const head=[
      line(2850,[box(72772,para(form.title,headline),{fill:gray})],{group:"head",repeat:true}),
      line(3466,[label(7398,"프로젝트명"),box(43136,para(form.projectName,t12,{align:"left",line:130})),
        label(8846,"지도교사"),box(13392,para(form.teacher,batang(1100,{gap:-4})))],{group:"head",repeat:true}),
      line(2050,[label(7398,"활동내용"),box(65374,paras(form.content,t10,{align:"left"}))],{group:"head",repeat:true}),
      line(2050,[box(72772,para("출석 및 확인",b14),{fill:gray,pad:band})],{group:"head",repeat:true}),
    ];
    const first=times(1766,"순서",(s,i)=>String(d*10+i+1),b12);
    first.x=0;
    first.boxes=[label(3416,"순서",{rowSpan:4}),label(5584,"학번",{rowSpan:4}),label(6150,"이름",{rowSpan:4}),
      ...first.boxes,label(4509,"시간계",{rowSpan:4}),label(4460,"이수\n여부",{rowSpan:4})];
    head.push(first,times(2049,"날짜",s=>s.date,batang(1100,{bold:true})),
      times(3496,"시간",s=>s.time,batang(1100,{bold:true}),{pad:[60,60,141,141]}),
      times(3712,"교사\n확인",()=>"",b12,{fill:null}));
    const rows=list.map((m,i)=>line(1766,[box(3416,para(String(n*15+i+1),b12)),box(5584,para(m.sid,t12)),
      box(6150,para(m.name,m.name.length>4?batang(1000):t12)),box(4423,para("",t12)),
      ...slots.map(s=>box(4423,para(m.sid && s.absent.includes(m.sid)?"불참":"",t10))),
      box(4509,para(m.hours,m.hours.length>4?batang(900,{gap:-5}):t12)),box(4460,para(m.complete,b12))]));
    sheets.push(buildSheet({title:form.title,mark:form.mark,markFont:batang(1000,{bold:true}),landscape:true,
      margins:[5669,5669,2834,2834,2835,2835],lines,outer:wide,rows:[...head,...rows]}));
  }));
  return sheets;
}

export function finalReportSheet(form,photos=[]) {
  const pad=[510,510,283,283], tight=[141,141,283,283], leftText={align:"left"};
  const label=(width,text,opts)=>box(width,paras(text,b12,{line:130}),{fill:gray,...opts});
  const head=(text,group)=>line(2050,[box(47712,para(text,b14),{fill:gray})],{group});
  const rows=[
    line(2850,[box(47712,para(form.title,headline),{fill:gray})],{group:"title",repeat:true}),
    line(2050,[label(6832,"프로젝트\n활동명"),box(20440,paras(form.projectName,t12)),
      label(9048,"지도교사"),box(11392,para(form.teacher,t12))]),
    line(2050,[label(6832,"활동내용"),box(40880,paras(form.content,t10,leftText))]),
  ];
  // 왼쪽 칸부터 차례로 채우고 마지막 학생 다음 칸에 이하여백을 적는다.
  const people=form.people.map((m,i)=>[String(i+1),m.sid,m.name,m.note]);
  const size=Math.max(form.blank?6:2,people.length+people.length%2);
  if(!form.blank && people.length<size)people.push(["","","이하여백",""]);
  while(people.length<size)people.push([form.blank?String(people.length+1):"","","",""]);
  const half=size/2, widths=[3412,5676,5676,5676,3352,5696,5696,5696];
  const pair=(values,make)=>values.map((v,i)=>make(widths[i],v,{edges:i===3?{right:"double"}:i===4?{left:"double"}:{}}));
  const names=["순서","학번","이름","비고"];
  rows.push(line(2332,[label(6832,"활동\n학생",{rowSpan:half+1}),...pair([...names,...names],(w,v,opts)=>label(w,v,{pad:tight,...opts}))]));
  for(let i=0;i<half;i++)rows.push(line(2332,pair([...people[i],...people[i+half]],
    (w,v,opts)=>box(w,para(v,v.length>4 && !/^\d+$/.test(v)?batang(1000):t12),opts)),{x:6832}));
  rows.push(line(2332,[box(6832,paras("활동 기간\n및 시간",type("malgun",1000,{bold:true}),{line:130}),{fill:gray}),
    box(40880,para(form.period,type("malgun",1000),{align:"left",left:800,right:800}))]));
  rows.push(head("세부 활동 내용 및 결과","detail"));
  const marks="①②③④⑤⑥⑦⑧⑨⑩⑪⑫⑬⑭⑮⑯⑰⑱⑲⑳";
  const sessions=form.blank ? Array.from({length:3},()=>({head:"  월   일   :   ~   :   (총   시간)",place:"",content:""})) : form.sessions;
  const details=sessions.flatMap(({head:when,place,content},i)=>[
    para((marks[i] || (i+1)+".")+" "+when,b12,leftText),para("· 장소: "+place,t12,leftText),para("· 내용",t12,leftText),
    ...paras(content,t12,leftText).map(p=>para("  - "+p.runs[0].text,t12,leftText)),para("",t12,leftText),
  ].map(p=>({...p,block:"session-"+i})));
  if(form.result)details.push(...[para("· 활동 결과",b12,leftText),...form.result.split("\n").map(v=>para("  - "+v,t12,leftText))]
    .map(p=>({...p,block:"result"})));
  else details.pop();
  rows.push(line(10012,[box(47712,details.length?details:para("",t12))],{group:"detail"}));
  const groups=Math.max(form.blank?1:0,Math.ceil(photos.length/2));
  for(let i=0;i<groups;i++) {
    const slots=[[23905,2*i],[23807,2*i+1]].map(([width,at])=>({width,image:photos[at],index:at+1}));
    const group="photo-"+i;
    rows.push(line(22005,slots.map(({width,image,index})=>box(width,para(photos.length?"":"활동 사진",t10),{image,index})),{group}),
      line(2332,slots.map(({width,image})=>box(width,para(image?.caption || (photos.length?"":"사진 내용 설명"),t10))),{group}));
  }
  rows.push(head("소감 및 느낀점","thought-0"));
  const thoughts=form.blank ? Array.from({length:3},()=>({name:"",text:"\n\n\n"})) : form.thoughts.filter(t=>t.text);
  if(!form.blank && form.shared)thoughts.push({name:"",text:form.shared});
  if(!thoughts.length)thoughts.push({name:"",text:""});
  thoughts.forEach(({name,text},i)=>{
    const group="thought-"+i;
    if(name || form.blank)rows.push(line(2332,[box(47712,para("○ "+name,b12,leftText),{edges:{bottom:"none",...(i && {top:"dot"})}})],{group}));
    rows.push(line(form.blank?7000:2332,[box(47712,paras(text,batang(1100),leftText),
      {edges:{...((name || form.blank) && {top:"none"}),...(i<thoughts.length-1 && {bottom:"dot"})}})],{group}));
  });
  return buildSheet({title:form.title,mark:form.mark,markFont:batang(1000,{bold:true}),
    margins:[5669,5669,4252,4252,2835,2835],lines,outer:wide,rows,pad});
}

export function researchSheets(form,photos) {
  return form.kind==="research-attendance" ? attendanceSheets(form) : [finalReportSheet(form,photos)];
}
