import { dayNo, expandOccurrences, shiftKey, dateKey, schoolEventsByDate } from "./teacherPlanner.js";

export const calendarDays = "일월화수목금토";
export const atMidnight = key => new Date(key+"T00:00:00");
export const compactDate = key => {
  const date=atMidnight(key);
  return (date.getMonth()+1)+"."+date.getDate()+" ("+calendarDays[date.getDay()]+")";
};
export const startOfWeek = key => shiftKey(key,-((atMidnight(key).getDay()+6)%7));

// 목록의 기준일과 주간 표시를 분리한다. 며칠간 이어지는 행사는 목록에 한 번만 표시한다.
export function makeAgenda({today, monday, calendar, personal, work, deadlines, profile}) {
  const first=shiftKey(today,-14);
  const end=shiftKey(today,21);
  const mondayEnd=shiftKey(monday,6);
  const byDate=schoolEventsByDate(calendar);
  const rows=[];
  const push = row => rows.push({...row, diff:dayNo(row.date)-dayNo(today)});
  const checkDue = (w) => Number.isFinite(w.left) && w.left>=0;
  work.filter(checkDue).forEach(item=>push({key:"job."+item.key,kind:"work",title:item.title,item,date:shiftKey(today,item.left)}));
  if (profile) push({key:"profile",kind:"tasks",title:"담당 과목 고르기",date:today,profile});
  if (!work.some(w=>w.key==="records")) {
    for (const d of deadlines) push({key:"record."+d.key,kind:"tasks",title:d.label,record:true,date:dateKey(d.d)});
  }
  const current = monday===startOfWeek(today);
  const personalDays=expandOccurrences(personal, current ? first : monday, current ? end : mondayEnd);
  for(const event of personalDays) {
    if(event.done || (current && event.repeat!=="none" && event.date<today)) continue;
    push({key:"task."+event.occKey,kind:"tasks",title:event.title,date:event.date,time:event.time,event});
  }
  const eventsOn = date => [...new Set(byDate[date]||[])];
  const schoolRow = (date,title) => ({key:"event."+date+"."+title,kind:"events",date,title,diff:dayNo(date)-dayNo(today)});
  const starts = new Set((calendar?.events || []).map(e=>e.date+"."+(e.label || e.title)));
  for(let i=0; i<=21; i++) {
    const date=shiftKey(today,i);
    for(const title of eventsOn(date)) {
      if(i>0 && !starts.has(date+"."+title)) continue;
      rows.push(schoolRow(date,title));
    }
  }
  const week=Array.from({length:7},(_,i)=>{
    const date=shiftKey(monday,i);
    const entries=rows.filter(row=>row.kind!=="events" && row.date===date);
    return {date,entries:[...entries,...eventsOn(date).map(t=>schoolRow(date,t))]};
  });
  const all=rows.filter(row=>row.kind==="work" || (row.date>=first && row.date<=end))
    .sort((a,b)=>a.diff-b.diff || (a.time||"99").localeCompare(b.time||"99"));
  return {all,week};
}
