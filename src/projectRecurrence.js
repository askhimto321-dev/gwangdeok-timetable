import { isProjectDate, validateSlots } from "./projectRules.js";
import { MAX_SESSIONS } from "./projectSessionRows.js";

const integer = value => Number.isInteger(value) ? value :
  typeof value==="string" && /^\d+$/.test(value) ? Number(value) : NaN;
const invalid = error => ({rows:[],skipped:[],error});

// 시작일 당일 또는 이후 첫 선택 요일부터 센다. 쉬는 날도 주기는 유지하고 횟수에서만 뺀다.
export function suggestWeekly(project,ctx={},options={}) {
  const {startDate,start,end,place="",content=""}=options || {};
  const weekday=integer(options?.weekday), interval=integer(options?.interval), count=integer(options?.count);
  const year=ctx?.year ?? project?.year;
  if (!ctx || !Array.isArray(project?.plan) || !["service","research"].includes(project.type))
    return invalid("프로젝트 계획을 먼저 확인하세요.");
  if (project.year!==year || !isProjectDate(startDate,year))
    return invalid("시작일은 해당 학년도 3월부터 다음 해 2월까지의 날짜로 입력하세요.");
  if (weekday===0 || weekday===6) return invalid((weekday ? "토" : "일")+"요일에는 활동할 수 없습니다. 다른 요일을 선택하세요.");
  if (!(weekday>=1 && weekday<=6) || ![1,2].includes(interval))
    return invalid("요일과 반복 주기를 선택하세요.");
  const remaining=MAX_SESSIONS-project.plan.length;
  if (remaining<=0) return invalid("활동은 최대 "+MAX_SESSIONS+"회까지 등록할 수 있습니다.");
  if (!(count>=1 && count<=remaining)) return invalid("추가할 횟수는 1회부터 "+remaining+"회까지 입력하세요.");
  if (typeof place!=="string" || place.length>100 || typeof content!=="string" || content.length>1500)
    return invalid("장소는 100자, 활동 내용은 1,500자 이내로 입력하세요.");

  const cursor=new Date(startDate);
  cursor.setUTCDate(cursor.getUTCDate()+(weekday-cursor.getUTCDay()+7)%7);
  const candidates=[];
  while (cursor.getTime()<Date.UTC(year+1,2,1)) {
    candidates.push({date:cursor.toISOString().slice(0,10),start,end,place,content,absent:[]});
    cursor.setUTCDate(cursor.getUTCDate()+interval*7);
  }
  if (!candidates.length) return invalid("이 학년도에 남은 해당 요일이 없습니다. 시작일이나 요일을 바꾸세요.");

  // 같은 날짜가 중복되면 기존 행을 우선한다. 제출 검사와 동일하게 학사일정, 복무,
  // 다른 프로젝트의 학생·교사 중복을 한 번에 대조하되 기존 행 자체의 오류는 건너뛴다.
  const offset=project.plan.length;
  const plan=[...project.plan,...candidates];
  const reasons=new Map();
  for (const issue of validateSlots({...project,plan},"plan",ctx)) {
    if (issue.code==="rules") return invalid(issue.message);
    if (issue.index<offset) continue;
    if (["time","unit","year"].includes(issue.code)) return invalid(issue.message);
    const index=issue.index-offset;
    if (!reasons.has(index)) reasons.set(index,[]);
    reasons.get(index).push(issue.message);
  }
  const rows=[], skipped=[];
  for (const [index,row] of candidates.entries()) {
    if (reasons.has(index)) skipped.push({date:row.date,reason:reasons.get(index).join(" ")});
    else rows.push(row);
    if (rows.length===count) break;
  }
  const error=rows.length===count ? "" :
    "학년도 안에 "+count+"회 중 "+rows.length+"회만 가능합니다. 시작일, 요일, 시간 또는 횟수를 조정하세요.";
  return {rows,skipped,error};
}
