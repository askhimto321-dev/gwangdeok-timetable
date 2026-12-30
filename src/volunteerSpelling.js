import { checkNeisClasses, sameVolunteerData, VolunteerConflict } from "./volunteerEdits.js";

// 한글 문서·나이스에서 사용하는 여러 가운데점과 공백만 비교용으로 걷어 낸다.
// 단어, 숫자나 순서가 다르면 표기 차이로 인정할 수 없다.
const words = s => String(s ?? "").normalize("NFC").replace(/[\s\u200b·ㆍᆞ∙⋅•‧・･·]/gu,"");
export function spellingOnly(a,b) {
  return a!==b && !!words(a) && words(a)===words(b);
}

function signature(form,neis) {
  return JSON.stringify([form.formId,form.rowIndex,form.name,form.content,form.start,form.end,
    +neis.grade,+neis.cls,+neis.no,neis.name,neis.content,neis.start,neis.end]);
}

export function isSpellingAccepted(form,neis) {
  return !!form.acceptedSpelling && spellingOnly(form.content,neis.content) &&
    form.acceptedSpelling.signature===signature(form,neis);
}

export function canReviewSpelling(line) {
  return !!(line.form && line.neis && (line.spellingAccepted || line.issues.includes("content")) &&
    spellingOnly(line.form.content,line.neis.content));
}

// 같은 기간의 같은 활동만 묶는다. 활동명의 유사도 점수로 묶으면 다른 활동까지 인정될 수 있다.
export function spellingGroup(compared,base) {
  if (!canReviewSpelling(base)) return [];
  const f=base.form;
  if (!f.start || f.start!==base.neis.start || (f.end||"")!==(base.neis.end||"")) return [base];
  return compared.filter(s=>+s.grade===+base.neis.grade).flatMap(s=>s.lines.filter(line=>canReviewSpelling(line) &&
    !!line.spellingAccepted===!!base.spellingAccepted && words(line.form.content)===words(f.content) &&
    line.form.start===f.start && (line.form.end||"")===(f.end||"") &&
    line.neis.start===f.start && (line.neis.end||"")===(f.end||"")));
}

export function setSpellingReview(current,before,lines,accept,by,at) {
  const edits=new Map(), classes=new Set();
  const originals=new Map(before.forms.map(f=>[f.id,f]));
  const latest=new Map(current.forms.map(f=>[f.id,f]));
  for (const line of lines) {
    if (!canReviewSpelling(line) || !!line.spellingAccepted===accept) throw new VolunteerConflict("표기 차이를 다시 확인하세요.");
    const {form,neis}=line;
    const id=form.formId, index=form.rowIndex;
    const old=originals.get(id), now=latest.get(id);
    if (!edits.has(id)) {
      if (!now || !sameVolunteerData(old,now)) throw new VolunteerConflict();
      edits.set(id,{...now,rows:now.rows.slice()});
    }
    if (!now.rows[index] || now.content!==form.content || now.rows[index].struck) throw new VolunteerConflict();
    classes.add(neis.grade+"-"+neis.cls);
    const row={...now.rows[index]};
    if (accept) row.acceptedSpelling={signature:signature(form,neis),by:by||"",at};
    else delete row.acceptedSpelling;
    edits.get(id).rows[index]=row;
  }
  checkNeisClasses(before.neis,current.neis,classes);
  return {...current,forms:current.forms.map(f=>edits.get(f.id)||f)};
}
