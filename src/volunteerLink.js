import { buildLedger, compareWithNeis, fixByRoster, isFillerName, similar, studentKey } from "./volunteerOcr.js";
import { checkNeisClasses, sameVolunteerData, VolunteerConflict } from "./volunteerEdits.js";
import { pdfSource } from "./volunteerPdfSource.js";

const clean = s => String(s || "").normalize("NFC").replace(/\s+/g,"");
const seat = r => studentKey(r.grade,r.cls,r.no);
const sameClass = (a,b) => +a.grade===+b.grade && +a.cls===+b.cls;
const named = (r,s) => !!clean(s.name) && clean(r.name)===clean(s.name);
const sameActivity = (f,n) => !!n.start && f.start===n.start && similar(f.content,n.content)>=0.75;
const knownOther = (r,s,roster) => seat(r)!==seat(s) && named(r,roster.seats.get(seat(r)) || {});
const matchesNeis = (a,b) => a && seat(a)===seat(b) &&
  ["start","end","name","area","place","content","hours"].every(k=>String(a[k]??"")===String(b[k]??""));

// 제외됐거나 직접 확인한 다른 학생은 학번 하나만 같아도 복구 대상으로 고르지 않는다.
export function linkChoices(form, student, roster) {
  const choices=[];
  let canAdd=true;
  form.rows.forEach((r,i)=>{
    if (isFillerName(r.name) || r.autoStruck==="여백") return;
    const at=seat(r)===seat(student);
    const same=named(r,student);
    if ((at && !r.struck) || (sameClass(r,student) && same && !knownOther(r,student,roster))) canAdd=false;
    if (!sameClass(r,student) && !(same && !r.cls && +r.grade===+student.grade)) return;
    if (knownOther(r,student,roster) || (!same && (r.struck || r.edited || r.checked))) return;
    const alt=r.nameAlts?.some(n=>clean(n)===clean(student.name));
    if (same || at || alt || (!r.no && !r.checked && !r.struck) || r.warn?.some(k=>["no","name"].includes(k))) {
      choices.push({i,row:r,score:(same?4:0)+(at?2:0)+(alt?1:0)});
    }
  });
  choices.sort((a,b)=>b.score-a.score);
  const current=roster.seats.get(seat(student));
  const message=!clean(student.name) ? "학생 이름을 명렬에서 확인해 주세요."
    : current && !named(current,student) ? "명렬과 나이스 이름이 다릅니다. 학번과 이름을 먼저 확인하세요."
    : !sameActivity(form,student) ? "시작일과 활동명을 먼저 확인하세요."
    : !choices.length && !canAdd ? "이미 등록된 학번입니다. 확인서 명단에서 기존 줄을 확인하세요." : "";
  return {choices,canAdd,message};
}

// 배열 순서나 취소선 아래의 번호로 학생을 확정하지 않는다. 추출한 줄은 화면 미리보기에만 쓴다.
export function locateLink(form, student, roster, scan, offset) {
  const rows=scan.rows || [];
  const found=rows.filter(r=>seat(r)===seat(student) && named(r,student));
  if (found.length!==1) return {message:found.length ?
    "원본에서 같은 학생이 여러 번 읽혔습니다. 직접 줄을 확인하세요." :
    "학번과 이름이 모두 맞는 줄을 찾지 못했습니다. 원본을 보고 직접 선택하세요."};
  const row=found[0];
  if (row.struck || !row.hours) return {row,message:"원본에서 제외 또는 0시간으로 읽혔습니다. 취소선과 시간을 먼저 확인하세요."};
  const {choices,canAdd}=linkChoices(form,student,roster);
  const onPage=form.rows.map((r,i)=>({r,i})).filter(x=>(x.r.pageOffset||0)===offset);
  const j=rows.indexOf(row);
  // 이전 명단과 길이가 같고 다른 학생들의 위치가 맞을 때만 같은 자리를 제안한다.
  const aligned=onPage.length===rows.length && onPage.filter(({r},k)=>k!==j && !r.struck &&
    seat(r)===seat(rows[k]) && named(r,rows[k])).length>=2;
  const match=choices.filter(x=>(x.row.pageOffset||0)===offset && named(x.row,student));
  const existing=match.length===1 ? match[0] : aligned && !match.length
    ? choices.find(x=>x.i===onPage[j].i) : null;
  const missing=onPage.length<rows.length || (!choices.length && onPage.some(({r})=>
    r.struck && seat(r)===seat(student) && !named(r,student)));
  const choice=existing ? String(existing.i) : canAdd && !match.length && missing ? "add" : "";
  return {row,choice,message:choice ? "학번과 이름이 일치합니다. 원본 줄과 시간을 확인하세요."
    : "원본에서 학생을 찾았습니다. 저장된 명단에서 고칠 줄을 선택하거나 누락된 학생을 추가하세요."};
}

const stop = msg => { throw new VolunteerConflict(msg); };
function studentLines(forms, neis, student, people) {
  const ledger=buildLedger(fixByRoster(forms,people));
  return compareWithNeis(ledger,neis.rows).find(s=>s.key===seat(student))?.lines || [];
}

// 저장 직전 최신 확인서·나이스·원본 연결을 대조한다. 다른 학생의 기록을 옮기거나 이미 있는 시간을 한 번 더 더하지 않는다.
export function linkVolunteerRow(current, {before,form,neis,student,people,roster,choice,hours,offset=0,by,now}) {
  const latest=current.forms.find(f=>f.id===form.id);
  if (!latest || !sameVolunteerData(form,latest) ||
      !sameVolunteerData(pdfSource(form,before.pdfs),pdfSource(latest,current.pdfs))) stop("확인서가 변경됐습니다. 원본을 다시 확인하세요.");
  const key=pdfSource(form,before.pdfs).pdfKey;
  if (key && !sameVolunteerData(before.pdfs?.find(p=>p.key===key),current.pdfs?.find(p=>p.key===key))) stop("PDF가 변경됐습니다. 다시 확인하세요.");
  if (!sameActivity(latest,neis) || seat(student)!==seat(neis) || (neis.name && !named(neis,student)) || !Number.isInteger(offset) ||
      offset<0 || offset>=Number(form.pages||1)) stop("학생 또는 원본 쪽을 다시 확인하세요.");
  checkNeisClasses(before.neis,current.neis,new Set([neis.grade+"-"+neis.cls]));
  if (!Number.isInteger(hours) || hours<1 || hours>80) stop("원본의 인정 시간을 1~80 사이의 정수로 입력하세요.");
  const {choices,canAdd,message}=linkChoices(latest,student,roster);
  if (message) stop(message);
  const add=choice==="add";
  const selected=choices.find(x=>String(x.i)===choice);
  if (add ? !canAdd : !selected) stop("원본에 해당하는 줄을 다시 선택하세요.");
  const index=add ? latest.rows.length : selected.i;
  const source=selected?.row;
  if (source && (source.pageOffset||0)!==offset) stop("학생 줄의 원본 쪽이 다릅니다.");
  if (source && !source.struck && seat(source)!==seat(student) &&
      current.neis?.rows?.some(n=>seat(n)===seat(source) && sameActivity(form,n)))
    stop("다른 학생의 나이스 활동과 연결된 줄입니다. 원본을 확인하세요.");
  const lines=studentLines(current.forms,current.neis,student,people);
  const target=lines.filter(l=>matchesNeis(l.neis,neis));
  if (target.length!==1 || target[0].form) stop("이미 연결되었거나 같은 나이스 활동이 여러 건입니다.");
  const occupied=current.forms.some(f=>sameActivity(f,neis) && f.rows.some((r,i)=>
    !(f.id===form.id && i===index) && !r.struck && seat(r)===seat(student)));
  if (occupied || lines.some(l=>l.form && sameActivity(l.form,neis))) stop("같은 학생의 활동이 이미 있습니다. 중복 여부를 확인하세요.");
  const row={grade:+student.grade,cls:+student.cls,no:+student.no,name:student.name,hours,
    struck:false,autoStruck:"",warn:[],checked:true,checkedBy:by||"",checkedAt:now,edited:true,
    ...(offset ? {pageOffset:offset} : {}), ...(source?.memoed ? {memoed:true} : {})};
  const rows=latest.rows.slice();
  rows[index]=row;
  const forms=current.forms.map(f=>f.id===form.id ? {...latest,rows} : f);
  const after=studentLines(forms,current.neis,student,people);
  if (!after.some(l=>l.form?.formId===form.id && l.form.rowIndex===index && matchesNeis(l.neis,neis)))
    stop("이 줄로는 해당 활동이 연결되지 않습니다. 기존 명단을 확인하세요.");
  return {doc:{...current,forms},index};
}
