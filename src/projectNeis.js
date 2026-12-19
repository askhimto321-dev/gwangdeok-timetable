import { buildLedger, compareWithNeis, ISSUE_LABEL, parseNeisVolunteerRows, planNeisUpload } from "./volunteerOcr.js";
import { slotMinutes } from "./projectRules.js";

export const neisLabels = {...ISSUE_LABEL, missing:"나이스 누락", extra:"프봉 명단에 없음", id:"학번 확인",
  overlap:"참여시간 중복", duplicate:"나이스 중복 의심", projectDuplicate:"승인 내역 중복 의심", unchecked:"반 자료 미등록", other:"그 밖의 나이스 활동", ok:"일치"};
export const neisSid = row => String(row.grade)+String(row.cls).padStart(2,"0")+String(row.no).padStart(2,"0");
const norm = s => String(s||"").normalize("NFC").replace(/[\s·.,()\-]/g,"").toLowerCase();
const stamp = (sid,entry)=>JSON.stringify([sid,entry.start,entry.end||"",norm(entry.content)]);
const sameDay = row=>({...row,name:String(row.name||"").normalize("NFC").trim(),end:row.end===row.start ? "" : row.end||"",area:row.area==="해당없음" || row.area==="해당 없음" ? "" : row.area||""});

// 스캔을 거치지 않고 승인한 결과의 실제 참여 기간을 학생별로 만든다.
// 제목과 기간이 같은 서로 다른 승인 건도 합산하거나 생략하지 않고 중복 여부를 알린다.
export function projectLedger(projects,year) {
  const bySid=new Map(), periods=new Map();
  for (const p of projects) {
    if (p.year!==year || p.type!=="service" || p.status!=="approved") continue;
    for (const member of p.members) {
      const sid=String(member.sid),name=String(member.name||"").normalize("NFC").trim();
      const attended=p.actual.filter(s=>!s.absent?.includes(sid)).sort((a,b)=>a.date.localeCompare(b.date));
      if (!attended.length) continue;
      const minutes=attended.reduce((sum,s)=>sum+slotMinutes(s),0);
      const grade=+sid[0],cls=+sid.slice(1,3),no=+sid.slice(3);
      if (!/^[123]\d{4}$/.test(sid) || !cls || !no || !minutes || !name || attended.some(s=>!slotMinutes(s))) throw new Error("승인한 명단과 활동시간을 확인하세요.");
      // OCR의 여백 제거 규칙은 학적 명단에 적용하지 않는다.
      const form={id:p.id,content:p.title,place:attended[0].place,areaMode:"none",
        start:attended[0].date,end:attended.length>1?attended.at(-1).date:"",
        rows:[{grade,cls,no,name:"참여자",hours:minutes/60}]};
      const [parsed]=buildLedger([form]);
      if (!bySid.has(sid)) bySid.set(sid,{key:parsed.key,grade,cls,no,name,items:[],total:0});
      const student=bySid.get(sid);
      if(student.name!==name) throw new Error("같은 학번에 이름이 서로 다릅니다.");
      const item={...parsed.items[0],name,minutes};
      student.items.push(item);
      if (!periods.has(sid)) periods.set(sid,[]);
      for (const slot of attended) {
        const start=Date.parse(slot.date+"T"+slot.start+":00Z")/60000;
        periods.get(sid).push({start,end:start+slotMinutes(slot),item});
      }
    }
  }
  // 겹친 시간은 누계에서 한 번만 세고, 대조할 두 원본의 승인 시간은 각각 유지한다.
  for (const [sid,ranges] of periods) {
    let latest=null,minutes=0;
    for (const range of ranges.sort((a,b)=>a.start-b.start)) {
      if (latest && range.start<latest.end) range.item.overlap=latest.item.overlap=true;
      minutes+=Math.max(0,range.end-Math.max(range.start,latest?.end??range.start));
      if (!latest || range.end>latest.end) latest=range;
    }
    bySid.get(sid).total=minutes/60;
  }
  return [...bySid.values()];
}

export function compareProjects(ledger,neisRows) {
  const rows=neisRows.map(sameDay);
  const titles=new Set(), repeated=new Set(), seen=new Set();
  for (const row of rows) {
    const key=stamp(neisSid(row),row);
    if (seen.has(key)) repeated.add(key);
    seen.add(key);
  }
  const approved=new Set(), collisions=new Set();
  for (const s of ledger) for (const item of s.items) {
    titles.add(norm(item.content));
    const key=stamp(neisSid(s),item);
    if (approved.has(key)) collisions.add(key);
    approved.add(key);
  }
  const output=[];
  for (const student of compareWithNeis(ledger,rows)) {
    const sid=neisSid(student);
    for (const {form,neis,issues} of student.lines) {
      const flags=new Set(issues);
      if (student.noNeis) flags.add("unchecked");
      if (student.notInNeis) flags.add("id");
      if (form && neis && form.name!==neis.name) flags.add("name");
      if (form?.overlap) flags.add("overlap");
      if (form && collisions.has(stamp(sid,form))) flags.add("projectDuplicate");
      if (!form && !titles.has(norm(neis.content))) {
        flags.delete("extra");
        flags.add("other");
      }
      if (neis && !flags.has("other") && repeated.has(stamp(sid,neis))) flags.add("duplicate");
      output.push({sid,name:form?.name||neis?.name,form,neis,flags});
    }
  }
  // 학번이 다를 때는 같은 이름·활동·날짜의 다른 행을 후보로만 제시하고 원자료는 옮기지 않는다.
  const candidates=output.filter(o=>!o.form && o.flags.has("extra"));
  for (const row of output) {
    if (!row.form || row.neis) continue;
    const match=candidates.filter(o=>o.sid!==row.sid && o.name && o.name===row.name &&
      stamp("",row.form)===stamp("",o.neis));
    if (match.length===1 && ledger.filter(s=>s.name===row.name).length===1) {
      row.flags.add("id");
      row.candidate=match[0].sid;
      match[0].flags.add("id");
    }
  }
  return output.map(({flags,...row})=>{
    const issues=[...flags];
    const group=!issues.length ? "ok" : flags.has("unchecked") ? "unchecked" : flags.has("other") ? "other" : "check";
    return {...row,issues,group};
  });
}

class ProjectSheetError extends Error { name="ProjectSheetError"; }

function hourValue(raw) {
  const value=String(raw??"").replace(/\s/g,"");
  if (!value) return "";
  if (/^\d+(?:\.\d+)?(?:시간)?$/.test(value)) return parseFloat(value);
  const m=value.match(/^(?:(\d+)시간)?(\d{1,2})분$/) || value.match(/^(\d+):([0-5]\d)$/);
  if (m && +m[2]<60) return ((+m[1]||0)*60+ +m[2])/60;
  throw new ProjectSheetError("인정시간을 숫자 또는 시간·분으로 확인하세요.");
}

export function readProjectSheets(sheets,year,fallback={}) {
  const parsed=[];
  for (const {cells,file} of sheets) {
    const flat=row=>row.map(c=>String(c??"").replace(/\s/g,""));
    const head=cells.findIndex(row=>flat(row).includes("성명") && flat(row).some(v=>/활동내용/.test(v)));
    if (head<0) continue;
    const years=cells.flatMap(row=>row.map(cell=>/^\s*(20\d\d)\s*학년도/.exec(String(cell))?.[1])).filter(Boolean);
    if (years.some(y=>Number(y)!==year)) throw new ProjectSheetError("다른 학년도의 엑셀이 포함되어 있습니다.");
    const header=flat(cells[head]);
    const duration=header.findIndex(v=>/^시간$|인정시간/.test(v));
    const activity=header.findIndex(v=>/활동내용/.test(v));
    if (duration<0 || !header.includes("번호") || !header.some(h=>/^시작일/.test(h)))
      throw new ProjectSheetError("번호·시작일·활동 내용·시간 열을 확인하세요.");
    let expected=0;
    const values=cells.map((row,i)=>{
      if (i<=head || !row[activity] || flat(row).includes("성명")) return row;
      if (String(row[activity]).trim()) expected++;
      const copy=[...row];
      copy[duration]=hourValue(row[duration]);
      return copy;
    });
    const rows=parseNeisVolunteerRows(values,fallback);
    if (!rows.length) throw new ProjectSheetError("학년·반과 나이스 누가기록 양식을 확인하세요.");
    if (rows.length!==expected || rows.some(r=>![1,2,3].includes(+r.grade) || r.cls<1 || r.cls>30 || r.no<1 || r.no>99))
      throw new ProjectSheetError("번호나 학급을 읽지 못한 활동이 있습니다. 원본의 학번과 병합된 셀을 확인하세요.");
    parsed.push({file,rows});
  }
  const result=planNeisUpload(parsed);
  if (result.conflicts.length) throw new ProjectSheetError(result.conflicts.join(", ")+" 자료가 일부 겹칩니다. 반별 최신 파일 하나씩 선택하세요.");
  if (!result.rows.length) throw new ProjectSheetError("나이스 봉사활동 누가기록을 찾지 못했습니다.");
  return result;
}
