// 학교 서식 3-2와 단체봉사 확인서의 한글·PDF·인쇄용 값. 저장 객체에 출력 전용 값을 더하지 않는다.
import { slotMinutes } from "./projectRules.js";
import { formatMinutes } from "./projectFlow.js";
import { serviceAreas, serviceDefaults } from "./serviceSources.js";
export { serviceAreas };
const school = "광덕고등학교";
const text = value => String(value ?? "").replace(/\r\n?/g,"\n").replace(/\t/g,"    ")
  .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff\ud800-\udfff]/gu,"").trim();
const day = iso => {
  if (!/^\d{4}-\d\d-\d\d$/.test(iso) || !Number.isFinite(Date.parse(iso)) ||
      new Date(iso).toISOString().slice(0,10)!==iso) throw new Error("활동일과 확인일을 확인하세요.");
  const [y,m,d]=iso.split("-").map(Number);
  return y+"년 "+m+"월 "+d+"일";
};
const ordered = p => [...p.actual || []].sort((a,b)=>
  a.date.localeCompare(b.date) || a.start.localeCompare(b.start));
const sum = list => list.reduce((n,s)=>n+slotMinutes(s),0);

export function certificateAvailable(p) {
  return p.type==="service" && ["planned","reportReturned","reportSubmitted","reviewed","approved"].includes(p.status)
    && !!p.actual?.length && !!p.members?.length && !p.previousMembers?.length;
}

export function certificateDefaults(p) {
  const slots=ordered(p);
  const source=serviceDefaults(p);
  const today=new Date(Date.now()+9*3600000).toISOString().slice(0,10);
  const plan=sum(p.plan || []);
  const participants=p.members.map(({sid,name})=>{
    const attendance=sum(slots.filter(s=>!s.absent?.includes(sid)));
    return {sid,name,attendance,limit:plan ? Math.min(plan,attendance) : attendance};
  });
  return {participants,plan,
    options:{
      curriculum:"outside", area:source.area, date:[today,slots.at(-1)?.date || ""].sort().at(-1),
      place:source.place || school,
      content:source.content,minutes:Object.fromEntries(participants.map(m=>[m.sid,m.limit])),
    }};
}

export function serviceForm(project,kind,options) {
  const blank=project.blank===true;
  const p=blank ? {year:project.year,type:project.type,members:[],actual:[]} : project;
  if(p.type!=="service" || !["certificate","report"].includes(kind)) throw new Error("프봉 서식을 확인하세요.");
  const report=kind==="report";
  const slots=ordered(p);
  const stamp=[report?"[서식 3-2]":"",p.preview?"연습용":""].filter(Boolean);
  const dateBlank=p.year+"년        월        일";
  const period=blank ? dateBlank+" ~ "+dateBlank :
    slots.length ? [...new Set([day(slots[0].date),day(slots.at(-1).date)])].join(" ~ ") : "";
  if(report){
    const count=new Set(slots.map(s=>s.date)).size;
    return {kind,blank,title:"학생주도 프로젝트 봉사활동 운영 보고서",mark:stamp.join(" · "),
      projectName:text(p.title),people:p.members.map(m=>text(m.sid)+" "+text(m.name)).join(", "),
      period:period+(blank?"  (       )일간, 총 (       )시간":" ("+count+"일간, 총 "+formatMinutes(sum(slots))+")"),
      activities:blank ? Array.from({length:3},()=>({date:dateBlank,place:"",content:""})) :
        slots.map(s=>({date:day(s.date)+"  "+s.start+" ~ "+s.end,place:text(s.place),content:text(s.content)})),
      result:text(p.result),reflection:text(p.reflection)};
  }
  const review=!blank && p.status!=="approved" && options?.review===true && certificateAvailable(p);
  if(review)stamp.push("심의 전 검토용 · 발급 불가");
  if(!blank && !review && p.status!=="approved")throw new Error("심의가 끝난 프봉만 확인서를 발급할 수 있습니다.");
  if(!blank && (!slots.length || slots.some(s=>!slotMinutes(s)) || !p.members?.length || p.previousMembers?.length))
    throw new Error("현재 명단과 활동 시간을 확인하세요.");
  const {participants,options:defaults}=certificateDefaults(p);
  const cfg=blank ? {...defaults,place:"",content:""} : (options ?? defaults);
  const area=serviceAreas.indexOf(cfg.area);
  if(!blank && options && (area<0 || !["inside","outside"].includes(cfg.curriculum) ||
      !text(cfg.place) || !text(cfg.content)))throw new Error("봉사 구분·영역·장소·내용을 확인하세요.");
  const date=blank?dateBlank:day(cfg.date);
  if(!blank && cfg.date<slots.at(-1).date)throw new Error("확인일은 마지막 활동일 이후로 지정하세요.");
  const rows=[];
  for(const {sid,name,limit} of participants){
    if(!/^[123]\d{4}$/.test(sid) || !text(name))throw new Error("참여 학생의 학번과 이름을 확인하세요.");
    const minutes=cfg.minutes?.[sid];
    if(!Number.isInteger(minutes) || minutes<0 || minutes>limit)
      throw new Error(sid+" 학생의 인정 시간은 0분에서 "+formatMinutes(limit)+" 사이로 입력하세요.");
    if(!minutes)continue;
    rows.push([String(rows.length+1),sid[0],String(Number(sid.slice(1,3))),String(Number(sid.slice(3))),
      text(name),formatMinutes(minutes)]);
  }
  if(!blank && !rows.length)throw new Error("인정 시간이 있는 학생이 없습니다.");
  const people=blank?school+"       학년       반   성명                       외       명 (총       명)":
    school+" "+rows[0][1]+"학년 "+rows[0][2]+"반 · "+rows[0][4]+
    (rows.length>1?" 외 "+(rows.length-1)+"명":"")+" (총 "+rows.length+"명)";
  const used=rows.length;
  const size=Math.max(30,Math.ceil(rows.length/30)*30);
  while(rows.length<size)rows.push([String(rows.length+1),"","","","",""]);
  // 명단은 왼쪽 15명부터 채운다. 빈 양식과 마지막 칸까지 채운 문서에는 표시하지 않는다.
  if(!blank && used<size)rows[used][4]="이하 여백";
  const check=flag=>!blank && flag?"( ○ )":"(     )";
  return {kind,blank,review,title:"학교교육계획에 의한 단체봉사활동 실시 확인서",mark:stamp.join(" · "),
    category:"학교 교육과정(정규 교육과정) 내 봉사활동 "+check(cfg.curriculum==="inside")+"  /  학교 교육과정 외 봉사활동 "+check(cfg.curriculum==="outside"),
    area:serviceAreas.map((s,i)=>s+" "+check(i===area)).join("    "),
    institution:school,phone:"031-8040-4600",people,period,place:text(cfg.place),content:text(cfg.content),
    rows,statement:review?"심의 전 검토용 문서입니다. 봉사활동 실적 증빙으로 사용할 수 없습니다.":"위 학생들은 위와 같이 단체 봉사활동에 참여하였으며, 기재 내용은 사실과 틀림없음을 확인합니다.",
    date,teacher:review?"담당 교사  "+text(p.teacherName):"확인자   교사 "+(blank?"                 ":text(p.teacherName))+"   (인)",
    authority:review?"심의 후 정식 발급":"확인 기관   광덕고등학교장   (직인)"};
}
