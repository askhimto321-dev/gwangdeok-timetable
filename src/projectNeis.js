import { assertGradeYear } from "./gradeYear.js";
import { buildLedger, compareWithNeis, ISSUE_LABEL, parseNeisVolunteerRows, planNeisUpload } from "./volunteerOcr.js";
import { slotMinutes } from "./projectRules.js";
import { savedCredit } from "./projectFlow.js";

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
      const present=attended.reduce((sum,s)=>sum+slotMinutes(s),0);
      // 담당교사가 저장한 인정 시간이 있으면 나이스와 그 시간을 대조한다. 0시간은 실적이 없는 학생이다.
      const minutes=savedCredit(p,sid) ?? present;
      if (present && !minutes) continue;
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
      const item={...parsed.items[0],name,minutes,cut:present-minutes};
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
    // 인정 시간을 줄인 만큼 누계에서도 뺀다.
    const cut=bySid.get(sid).items.reduce((n,item)=>n+item.cut,0);
    bySid.get(sid).total=Math.max(0,minutes-cut)/60;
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

const flat=row=>row.map(c=>String(c??"").replace(/\s/g,""));
function tableColumns(cells) {
  const head=cells.findIndex(row=>flat(row).includes("성명") && flat(row).some(v=>/활동내용/.test(v)));
  if (head<0) return null;
  const header=flat(cells[head]);
  const duration=header.findIndex(v=>/^시간$|인정시간/.test(v)), activity=header.findIndex(v=>/활동내용/.test(v));
  const start=header.findIndex(v=>/^시작일/.test(v)), end=header.findIndex(v=>/^종료일/.test(v));
  if (duration<0 || !header.includes("번호") || start<0)
    throw new ProjectSheetError("번호·시작일·활동 내용·시간 열을 확인하세요.");
  return {head,header,duration,activity,start,end};
}

// 확인서 대조와 승인 프봉 대조에서 같은 파일을 같은 날짜와 시간으로 읽는다.
export async function openNeisExcel(files,year,fallback) {
  const mod=await import("xlsx"), XLSX=mod.default?.utils ? mod.default : mod;
  const sheets=[];
  for (const file of files) {
    let workbook;
    try { workbook=XLSX.read(await file.arrayBuffer(),{type:"array",cellNF:true}); }
    catch { throw new ProjectSheetError("엑셀 형식과 암호 설정을 확인하세요."); }
    for (const name of workbook.SheetNames) {
      const sheet=workbook.Sheets[name];
      const cells=XLSX.utils.sheet_to_json(sheet,{header:1,defval:""});
      const columns=tableColumns(cells);
      if (!columns) continue;
      const {head,header,activity,duration,start,end}=columns;
      const origin=XLSX.utils.decode_range(sheet["!ref"]).s;
      // XLS·XLSX의 세로 병합 범위에만 학반을 전달한다. 임의의 빈 셀에 이전 학생의 반을 복사하지 않는다.
      for (const {s,e} of sheet["!merges"] || []) {
        const c=s.c-origin.c, r=s.r-origin.r;
        if (s.c!==e.c || r<=head || !["학년","반"].includes(header[c])) continue;
        for (let i=r+1;i<=e.r-origin.r && i<cells.length;i++) {
          if (cells[i][c]==="") cells[i][c]=cells[r][c];
        }
      }
      // 표지와 출력 시각 등 관계없는 셀은 검사하지 않는다. 시간대 변환 없이 일련번호를 해석한다.
      for (let i=head+1;i<cells.length;i++) {
        if (!String(cells[i][activity]??"").trim() || flat(cells[i]).includes("성명")) continue;
        for (const c of [start,end,duration]) {
          if (c<0) continue;
          const cell=sheet[XLSX.utils.encode_cell({r:origin.r+i,c:origin.c+c})];
          if (cell?.t!=="n" || !cell.z || !XLSX.SSF.is_date(cell.z)) continue;
          const date=XLSX.SSF.parse_date_code(cell.v,workbook.Workbook?.WBProps);
          if (!date) throw new ProjectSheetError("엑셀의 날짜와 시간을 확인하세요.");
          if (c===duration) {
            const minutes=cell.v*1440;
            if (date.y>=1905 || Math.abs(minutes-Math.round(minutes))>1e-6) throw new ProjectSheetError("인정시간을 분 단위로 확인하세요.");
            cells[i][c]=Math.round(minutes)/60;
          } else cells[i][c]=[date.y,date.m,date.d].join("-");
        }
      }
      sheets.push({file:file.name,name,cells});
    }
  }
  return readProjectSheets(sheets,year,fallback);
}

function hourValue(raw) {
  const value=String(raw??"").replace(/\s/g,"");
  if (/^\d+(?:\.\d+)?(?:시간)?$/.test(value) && Number.isFinite(parseFloat(value))) return parseFloat(value);
  if (/^\d+분$/.test(value)) return parseInt(value,10)/60;
  const m=value.match(/^(\d+)시간(\d{1,2})분$/) || value.match(/^(\d+):([0-5]\d)(?::00)?$/);
  if (m && +m[2]<60) return (+m[1]*60+ +m[2])/60;
  throw new ProjectSheetError("인정시간을 숫자 또는 시간·분으로 확인하세요.");
}

function activityDate(value,year) {
  const parts=String(value??"").replace(/\s/g,"").match(/^(20\d\d)[.년/-](\d\d?)[.월/-](\d\d?)[.일]?(?:\([월화수목금토일](?:요일)?\))?$/);
  const day=parts && [parts[1],parts[2].padStart(2,"0"),parts[3].padStart(2,"0")].join("-");
  if (!day || !Number.isFinite(Date.parse(day)) || new Date(day).toISOString().slice(0,10)!==day)
    throw new ProjectSheetError("활동 시작일과 종료일을 확인하세요.");
  if (day<year+"-03-01" || day>=(year+1)+"-03-01")
    throw new ProjectSheetError(year+"학년도에 해당하지 않는 활동일이 있습니다. 엑셀의 출력 기간을 확인하세요.");
  return day;
}

export function readProjectSheets(sheets,year,fallback={}) {
  const parsed=[];
  for (const {cells,file,name} of sheets) {
    const columns=tableColumns(cells);
    if (!columns) continue;
    const {head,duration,activity,start,end}=columns;
    // 표지나 활동명에 들어 있는 연도는 자료의 학년도 표기가 아니다.
    try { assertGradeYear([file,name,...cells.slice(0,head+1).flat()].join(" "),year); }
    catch (error) { throw new ProjectSheetError(error.message); }
    let expected=0;
    const values=cells.map((row,i)=>{
      if (i<=head || flat(row).includes("성명")) return row;
      if (!String(row[activity]??"").trim()) {
        if (String(row[start]??"").trim()) throw new ProjectSheetError("활동 내용이 비어 있는 줄을 확인하세요.");
        return row;
      }
      expected++;
      const copy=[...row];
      copy[duration]=hourValue(row[duration]);
      copy[start]=activityDate(row[start],year);
      if (end>=0 && String(row[end]??"").trim()) {
        copy[end]=activityDate(row[end],year);
        if (copy[end]<copy[start]) throw new ProjectSheetError("활동 종료일이 시작일보다 앞섭니다.");
      }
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
