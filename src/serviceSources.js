// 확인서에 쓰는 항목만 골라 가져온다. 학생 기록·출결이나 보고서의 소감은 포함하지 않는다.
export const serviceAreas = ["이웃돕기활동","환경보호활동","캠페인활동"];

const clean=value=>String(value??"").replace(/\r\n?/g,"\n").trim();
export function serviceSource(project,field) {
  const area=field==="plan" ? project.planArea : project.reportArea;
  const rows=[...(project[field] || [])].sort((a,b)=>clean(a.date).localeCompare(clean(b.date)) || clean(a.start).localeCompare(clean(b.start)));
  const distinct=key=>[...new Set(rows.map(row=>clean(row[key])).filter(Boolean))];
  return {area:serviceAreas.includes(area)?area:"",place:distinct("place").join(", "),content:distinct("content").join("\n")};
}

export function serviceDefaults(project) {
  const actual=serviceSource(project,"actual");
  const plan=serviceSource(project,"plan");
  return {area:actual.area || plan.area,place:actual.place || plan.place,content:actual.content || plan.content || clean(project.title)};
}

// 승인만으로 실적을 생성하지 않는다. 처음 보고서를 열 때 편집기에만 계획서를 복사한다.
// 기존 초안에서 모든 회차를 지우고 저장한 경우에도 다시 채우지 않는다.
export function initialServiceReport(p) {
  if(p.type!=="service" || p.status!=="planned" || !p.plan?.length || p.actual?.length ||
     p.result || p.reflection || p.photoCount || p.photos?.length || Object.keys(p.observations || {}).length ||
     Object.hasOwn(p,"reportArea") || p.history?.some(h=>["saveReport","submitReport"].includes(h.action)))return p;
  return {...p,actual:p.plan.map(row=>({...row,absent:[]})),reportArea:p.planArea || ""};
}
