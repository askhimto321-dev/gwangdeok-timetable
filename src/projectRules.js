// 프로젝트 계획서·보고서와 제출 서버가 공유하는 검사 기준. 날짜는 한국 현지 달력의 날짜 문자열이다.
export const blockLabels = {
  closed:"휴교·휴업일", meeting:"전학공·교직원회의·대토론회", supplement:"교과 보충",
  joint:"온라인 공동교육과정", other:"아침맞이·위원회 등 다른 평가 활동", leave:"조퇴·연가·출장", class:"수업",
};

export function defaultRules() {
  return {
    week:Object.fromEntries([1,2,3,4,5].map(day=>[day,[["08:40","12:30"],["13:30","16:20"]]])),
    lunch:["12:30","13:30"], blocks:[],
  };
}

const text = value => typeof value === "string";
const list = value => Array.isArray(value) ? value : [];
const iso = date => text(date) && /^\d{4}-\d{2}-\d{2}$/.test(date) &&
  Number.isFinite(Date.parse(date)) && new Date(date).toISOString().slice(0,10) === date;
const belongs = (date,year) => Number.isInteger(year) && year >= 2027 && year < 9999 &&
  date >= year+"-03-01" && date < (year+1)+"-03-01";
export const isProjectDate = (date,year) => iso(date) && belongs(date,year);
const minutes = value => text(value) && /^([01]\d|2[0-3]):[0-5]\d$/.test(value) ?
  Number(value.slice(0,2))*60 + Number(value.slice(3)) : -1;
const validRange = pair => Array.isArray(pair) && pair.length===2 && minutes(pair[0])>=0 && minutes(pair[1])>minutes(pair[0]);
const overlaps = (slot,start,end) => slot.start < end && start < slot.end;
const onDate = (range,date) => range?.date <= date && date <= (range.endDate || range.date);
const nonblank = value => text(value) && value.trim().length > 0;
export function slotMinutes(slot) {
  const from = minutes(slot?.start), to = minutes(slot?.end);
  return from < 0 || to <= from ? 0 : to-from;
}

export function validateRules(rules,year) {
  const issues = [];
  const week = rules?.week;
  if (!week || typeof week !== "object" || Array.isArray(week) ||
      [1,2,3,4,5].some(day=>!Array.isArray(week[day])) ||
      Object.entries(week).some(([day,pairs])=>!/^\d$/.test(day) || +day>6 || !Array.isArray(pairs) || pairs.length>6 || !pairs.every(validRange)))
    issues.push("요일별 수업 시작·종료 시각을 확인하세요.");
  if (rules?.reviewerIds!=null && (!Array.isArray(rules.reviewerIds) || !rules.reviewerIds.every(nonblank) ||
      new Set(rules.reviewerIds).size!==rules.reviewerIds.length)) issues.push("검토 담당자 목록을 확인하세요.");
  if (!validRange(rules?.lunch)) issues.push("점심시간의 시작·종료 시각을 확인하세요.");
  if (!Array.isArray(rules?.blocks)) return [...issues,"활동 제한 일정 목록을 확인하세요."];
  const ids = new Set();
  rules.blocks.forEach((b,i)=>{
    const error = msg=>issues.push("제한 일정 "+(i+1)+"번의 "+msg);
    if (!nonblank(b?.id) || ids.has(b.id) || !text(b.kind) || !Object.hasOwn(blockLabels,b.kind)) {
      error("항목과 유형을 확인하세요.");
      return;
    }
    ids.add(b.id);
    if (b.label!=null && (!text(b.label) || b.label.length>40)) error("이름은 40자 이내로 입력하세요.");
    if (!iso(b.date) || !belongs(b.date,year) || (b.endDate!=null && b.endDate!=="" &&
        (!iso(b.endDate) || !belongs(b.endDate,year) || b.endDate < b.date))) error("날짜와 학년도를 확인하세요.");
    if (b.kind!=="closed" && !slotMinutes(b)) error("시작·종료 시각을 확인하세요.");
    if ((b.teacherId!=null && (!text(b.teacherId) || b.teacherId.trim()!==b.teacherId)) ||
        (b.sid!=null && b.sid!=="" && (!text(b.sid) || !/^[123]\d{4}$/.test(b.sid)))) error("담당교사와 학생을 확인하세요.");
  });
  return issues;
}

// 해당 학년도 공휴일. 임시공휴일·휴업일은 학사일정과 학교 지정 제한일을 추가 적용한다.
const holiday = new Map([
  ["2027-03-01","삼일절"], ["2027-05-01","노동절"], ["2027-05-03","노동절 대체공휴일"],
  ["2027-05-05","어린이날"], ["2027-05-13","부처님오신날"],
  ["2027-06-06","현충일"], ["2027-07-17","제헌절"], ["2027-07-19","제헌절 대체공휴일"],
  ["2027-08-15","광복절"], ["2027-08-16","광복절 대체공휴일"],
  ["2027-09-14","추석 연휴"], ["2027-09-15","추석"], ["2027-09-16","추석 연휴"],
  ["2027-10-03","개천절"], ["2027-10-04","개천절 대체공휴일"],
  ["2027-10-09","한글날"], ["2027-10-11","한글날 대체공휴일"],
  ["2027-12-25","성탄절"], ["2027-12-27","성탄절 대체공휴일"], ["2028-01-01","신정"],
  ["2028-01-26","설 연휴"], ["2028-01-27","설날"], ["2028-01-28","설 연휴"],
]);
const compact = value => String(value??"").replace(/\s+/g,"");
// 이전 학사일정에는 행사명이 label 대신 title로 저장된 경우가 있다.
const eventName = ev => compact(ev.label) || compact(ev.title);
const closed = ev => /^(holiday|closed|off)$/i.test(compact(ev.kind)) ||
  /휴교|휴업|휴일|휴무일|미등교|비등교|등교없음|등교하지않|재량휴일|노동절|근로자의날|개교기념일|연휴|설날|추석|성탄절|크리스마스|신정|어린이날|현충일|광복절|개천절|한글날|삼일절|제헌절|부처님오신날|석가탄신일/.test(compact(ev.kind)+" "+eventName(ev));
// 학사일정에 시각까지 표시된 전 교직원 필수 행사는 별도 등록 없이 검사한다.
const isMeeting = event => /교직원회의|전체교원회의|전학공|전문적학습공동체|대토론회/.test(eventName(event));
function timedMeeting(event) {
  const name = eventName(event);
  if (!isMeeting(event)) return null;
  const found = name.match(/(\d{1,2}:\d{2})[~∼～–-](\d{1,2}:\d{2})/);
  const pair = [event.startTime || found?.[1],event.endTime || found?.[2]].map(t=>String(t||"").padStart(5,"0"));
  return validRange(pair) ? pair : null;
}
const vacation = ev => ev.kind==="vacation" || /^(?:[가-힣0-9]*학기)?(?:여름|겨울|봄|학년말|하계|동계)?방학(?:기간|중)?$/.test(eventName(ev)) || compact(ev.kind)==="방학";
const present = (p,slot) => {
  const absent = new Set(list(slot?.absent));
  return new Set(list(p?.members).map(member=>member?.sid).filter(sid=>sid && !absent.has(sid)));
};
// 한 명만 지정하면 그 사람에게, 둘을 모두 지정하면 해당 교사·학생 조합에만 적용한다.
const applies = (b,p,attending) => (!b.teacherId || b.teacherId===p?.teacherId) && (!b.sid || attending.has(b.sid));
// 하루 종일 학생이 다른 행사에 참여하는 날. 학사일정의 행사명으로 찾는다.
const allDayEvent = ev => eventName(ev).match(/따라체험|어울림한마당|동아리발표회/)?.[0] || "";
function closure(date,day,events,blocks,p,attending) {
  const name = holiday.get(date) || {0:"일요일",6:"토요일"}[day];
  if (name) return {code:"holiday",message:name+"에는 활동할 수 없습니다."};
  const event = events.map(allDayEvent).find(Boolean);
  if (event) return {code:"event",message:event+" 날에는 활동할 수 없습니다."};
  if (events.some(closed)) return {code:"closed",message:"학사일정에 등록된 휴교·휴업일 또는 공휴일입니다."};
  if (blocks.some(b=>b.kind==="closed" && applies(b,p,attending)))
    return {code:"closed",message:"학교에서 지정한 활동 제한일입니다."};
  return null;
}
export function blockedDate(date,events=[],rules=defaultRules(),project={}) {
  if (!iso(date)) return "날짜를 확인하세요.";
  if (project?.year && !belongs(date,project.year)) return "해당 학년도 안에서 날짜를 선택하세요.";
  return closure(date,new Date(date).getUTCDay(),list(events).filter(ev=>onDate(ev,date)),
    list(rules?.blocks).filter(b=>onDate(b,date)),project,present(project))?.message || "";
}

// 신청·반려·철회 단계의 초안은 예약하지 않는다. 제출한 실적이 있으면 계획 시간을 이중으로 등록하지 않는다.
function reservations(project,others,year) {
  const byDate = new Map();
  for (const p of others) {
    if (!p || p===project || (p.id && p.id===project.id) || (p.year!=null && p.year!==year)) continue;
    const reported = ["reportSubmitted","reviewed","approved"].includes(p.status);
    if (!reported && !["planSubmitted","planned","reportReturned"].includes(p.status)) continue;
    const actual = reported && list(p.actual).length>0;
    for (const slot of list(actual ? p.actual : p.plan)) {
      if (!slot?.date || !slotMinutes(slot)) continue;
      if (!byDate.has(slot.date)) byDate.set(slot.date,[]);
      byDate.get(slot.date).push({slot,teacherId:p.teacherId,attending:present(p,actual ? slot : null)});
    }
  }
  return byDate;
}

export function validateSlots(project,field,context={}) {
  const {year=project?.year,projects=[],conflicts=[],rules=defaultRules(),events=[]}=context || {};
  const issues = [];
  if (!["plan","actual"].includes(field) || !Array.isArray(project?.[field]) || !project[field].length)
    return [{index:0,code:"empty",message:"활동 일정을 한 건 이상 등록하세요."}];
  if (!["research","service"].includes(project.type)) return [{index:0,code:"type",message:"프로젝트 유형을 확인하세요."}];
  const ruleError=validateRules(rules,year)[0];
  if (ruleError || !Array.isArray(events) || !Array.isArray(projects) || !Array.isArray(conflicts))
    return [{index:0,code:"rules",message:ruleError || "제한 일정을 읽지 못했습니다. 다시 조회하세요."}];
  const other = reservations(project,[...projects,...conflicts],year);
  const dates = new Map(), members = present(project);
  project[field].forEach((slot,index)=>{
    const seen = new Set();
    function add(code,message) {
      if (seen.has(code)) return;
      seen.add(code);
      issues.push({index,code,message});
    }
    const duration = slotMinutes(slot);
    if (!duration) add("time","시작과 종료 시각을 같은 날 안에서 순서대로 입력하세요.");
    else if (project.type==="research" && duration%60!==0)
      add("unit","학주프는 회차마다 1시간 단위로 진행해야 합니다. 다른 날의 시간을 합칠 수 없습니다.");
    const attending = field==="actual" ? present(project,slot) : members;
    if (slot?.absent!=null && (!Array.isArray(slot.absent) || new Set(slot.absent).size!==slot.absent.length ||
        slot.absent.some(sid=>field!=="actual" || !members.has(sid)) || (members.size && !attending.size)))
      add("attendance","불참 학생과 참여 명단을 확인하세요. 실제 참여 학생이 한 명 이상 필요합니다.");
    const date = slot?.date;
    if (!iso(date)) { add("date","실제 달력에 있는 날짜를 선택하세요."); return; }
    if (!belongs(date,year) || (project.year!=null && project.year!==year)) {
      add("year","해당 학년도 3월부터 다음 해 2월까지의 날짜를 선택하세요.");
      return;
    }
    if (dates.has(date)) add("duplicate",(dates.get(date)+1)+"회차와 날짜가 같습니다. 하루에 한 회차만 등록하세요.");
    else dates.set(date,index);
    const day=new Date(date).getUTCDay();
    const today=events.filter(ev=>onDate(ev,date));
    const blocks=rules.blocks.filter(b=>onDate(b,date) && applies(b,project,attending));
    const off=closure(date,day,today,blocks,project,attending);
    if (off) add(off.code,off.message);
    if (!duration) return;
    if (!off && !today.some(vacation)) {
      const classes=rules.week[day] || [];
      if (classes.some(pair=>overlaps(slot,...pair))) add("class","정규 수업시간과 겹칩니다.");
      if (project.type==="research" && classes.length && overlaps(slot,...rules.lunch))
        add("lunch","학주프는 점심시간에 진행할 수 없습니다.");
    }
    if (today.some(event=>{
      const pair=timedMeeting(event);
      return pair && overlaps(slot,...pair);
    })) add("meeting","학사일정에 등록된 교직원 필수 행사와 시간이 겹칩니다.");
    for (const block of blocks) {
      if (block.kind!=="closed" && overlaps(slot,block.start,block.end))
        add(block.kind,blockLabels[block.kind]+" 시간과 겹칩니다.");
    }
    for (const row of other.get(date) || []) {
      if (!overlaps(slot,row.slot.start,row.slot.end)) continue;
      if (project.teacherId && row.teacherId===project.teacherId)
        add("teacher","담당교사의 다른 프로젝트와 시간이 겹칩니다.");
      if ([...attending].some(sid=>row.attending.has(sid)))
        add("student","참여 학생의 다른 프로젝트와 시간이 겹칩니다.");
    }
  });
  return issues;
}

// "ㅇㅇ", "...", "가가", "저쩌고 저쩌고"처럼 칸만 채운 글. 뜻이 있는지는 판단하지 않고 분명한 경우만 고른다.
export function isFiller(value) {
  const s = compact(value);
  return !!s && (!/[가-힣a-z0-9\u4e00-\u9fff]/i.test(s) || /^(.{1,4})\1+$/u.test(s) || /^([어저이]쩌[고구])+$/.test(s));
}

const monthDay = date => Number(date.slice(5,7))+"월 "+Number(date.slice(8))+"일";
// 회차 번호는 날짜 순서와 같아야 한다. 뒤 회차가 앞 회차보다 이른 날이면 그 회차를 알려 준다.
export function orderIssues(rows) {
  const issues = [];
  let latest = -1;
  list(rows).forEach((slot,index)=>{
    if (!iso(slot?.date)) return;
    if (latest>=0 && slot.date<rows[latest].date) issues.push({index,code:"order",
      message:(latest+1)+"회차("+monthDay(rows[latest].date)+")보다 날짜가 빠릅니다. 날짜순으로 정렬하세요."});
    else latest = index;
  });
  return issues;
}

export function contentIssues(rows) {
  return list(rows).flatMap((row,index)=>{
    const issues = [], fields = [["place","장소","를"],["content","활동 내용","을"]];
    const empty = fields.filter(([key])=>!nonblank(row?.[key]));
    if (empty.length) issues.push({index,code:"blank",message:empty.map(f=>f[1]).join("와 ")+empty.at(-1)[2]+" 입력하세요."});
    for (const [key,label,josa] of fields)
      if (isFiller(row?.[key])) issues.push({index,code:"filler",message:label+josa+" 구체적으로 적으세요."});
    return issues;
  });
}

// 제출을 막지는 않지만 눈으로 확인해야 하는 회차. 시각이 없는 행사는 겹치는지 자동으로 알 수 없다.
export function slotNotices(rows,events=[]) {
  return list(rows).flatMap((slot,index)=>{
    const notices = [];
    if (slotMinutes(slot) && (slot.start<"07:00" || slot.end>"22:00"))
      notices.push({index,message:slot.start+"~"+slot.end+" · 오전과 오후를 확인하세요."});
    if (iso(slot?.date)) for (const event of list(events))
      if (onDate(event,slot.date) && isMeeting(event) && !timedMeeting(event))
        notices.push({index,message:(event.label || event.title)+" 있는 날 · 활동 시간과 겹치는지 확인하세요."});
    return notices;
  });
}
