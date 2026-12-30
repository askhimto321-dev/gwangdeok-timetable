import { isFillerName, similar, storedScanRow, studentKey, validDay } from "./volunteerOcr.js";
import { sameVolunteerData, VolunteerConflict } from "./volunteerEdits.js";

const address = r => r.grade && r.cls && r.no ? studentKey(+r.grade,+r.cls,+r.no) : "";
const sameStudent = (a,b) => !!address(a) && address(a)===address(b) && !!a.name && a.name===b.name;
const sameValues = (a,b) => ["grade","cls","no","hours"].every(k => String(a[k]??"")===String(b[k]??"")) &&
  a.name===b.name && !!a.struck===!!b.struck && (a.autoStruck||"")===(b.autoStruck||"");
const samePage = (a,b) => Number(a.page)>0 && Number(a.page)===Number(b.page) && (a.pdfKey && b.pdfKey ? a.pdfKey===b.pdfKey : a.file && a.file===b.file);

// 원본 키·쪽을 먼저 대조한다. 비슷한 활동이 여러 개라면 임의로 첫 번째 장을 고르지 않는다.
export function findSavedForm(forms, rec, stored=false, sourceName="") {
  const exact=forms.filter(f=>samePage(f,rec));
  if (exact.length>1) throw new VolunteerConflict("같은 원본과 쪽이 여러 장입니다. 확인서 파일을 확인하세요.");
  if (exact.length || stored) return exact[0] || null;
  const mine=new Set(rec.rows.filter(r=>!r.struck).map(address).filter(Boolean));
  const related=forms.filter(f=>{
    if (f.pdfKey && f.pdfKey===rec.pdfKey) return false;
    if (!mine.size || (f.start||"")!==(rec.start||"") || similar(f.content,rec.content)<0.8) return false;
    // 같은 이름으로 다시 스캔한 PDF도 날짜·활동과 같은 위치의 학생 이름이 맞아야 비교를 제안한다.
    if (sourceName && f.file===sourceName && Number(f.page)===Number(rec.page) && rec.start && rec.content &&
        f.rows.length===rec.rows.length && rec.rows.every((r,i)=>{
          const old=f.rows[i];
          if (sameStudent(old,r)) return true;
          const a=String(old.name || "").trim(), b=String(r.name || "").trim();
          return +old.grade===+r.grade && +old.cls===+r.cls && Math.min(a.length,b.length)>=2 &&
            (a.endsWith(b) || b.endsWith(a));
        })) return true;
    const ids=new Set(f.rows.filter(r=>!r.struck).map(address).filter(Boolean));
    return [...ids].filter(k=>mine.has(k)).length / Math.max(ids.size,mine.size)>=0.7;
  });
  if (related.length>1) throw new VolunteerConflict("비슷한 확인서가 여러 장입니다. 확인서 파일에서 원본을 지정해 다시 읽어 주세요.");
  return related[0] || null;
}

export const protectedRow = row => !!(row.edited || row.checked || row.struck || row.memoed || row.acceptedSpelling || row.recheck);
export const protectedForm = form => form.reviewed || form.edited || form.issue || form.rows.some(protectedRow);

// 학생 행의 선택과 기간 보완은 독립적이다. 필터 바깥에서 고른 값도 유지한다.
export function setRereadChoice(selected, scope, useNext) {
  const result=new Set(selected);
  for (const {id} of scope) {
    if (!Number.isInteger(id)) continue;
    if (useNext) result.add(id);
    else result.delete(id);
  }
  return result;
}

const samePdfPage = (saved,rec) => !!saved.pdfKey && !!rec.pdfKey && samePage(saved,rec);
// 새 판독에서 여백·취소선이 발견된 경우를 포함해 학생 값이 달라지면 비교 후 저장한다.
export function needsRereadReview(plan) {
  return !!(plan.blocked.length || plan.endDates.length || plan.entries.some(e=>e.changed) ||
    plan.forms.some(({saved,rec})=>protectedForm(saved) || !samePdfPage(saved,rec)));
}

function canAddEnd(saved,rec) {
  if (String(saved.end??"").trim() || !validDay(rec.start) || !validDay(rec.end) || rec.end<=rec.start) return false;
  // 이전 판독이 종료일만 시작일에 넣은 경우에는 원본 PDF 키와 쪽까지 일치해야 한다.
  return saved.start===rec.start || (saved.start===rec.end && samePdfPage(saved,rec));
}

// 학번과 이름이 동시에 바뀌어도 같은 원본의 같은 줄은 한 번만 사용한다.
// 한 줄이 사라진 경우 그 아래 명단 전체가 한 칸씩 밀릴 수 있으므로 덧붙이거나 잘라 내지 않는다.
export function planReread(matches) {
  const entries=[], blocked=[], forms=[], endDates=[];
  const ids=new Set();
  for (const {saved, rec} of matches) {
    if (ids.has(saved.id)) throw new VolunteerConflict("한 확인서에 새 원본이 두 장 이상 연결됐습니다. 파일을 한 개씩 읽어 주세요.");
    ids.add(saved.id);
    const label=`${rec.file} · ${rec.page || 1}쪽`;
    const sameSource=samePdfPage(saved,rec);
    if (!rec.rows.length || rec.rows.length!==saved.rows.length || (rec.pages||1)!==(saved.pages||1)) {
      blocked.push(`${label} · 기존 ${saved.rows.length}줄, 새 인식 ${rec.rows.length}줄. 쪽수와 명단을 확인하세요.`);
      continue;
    }
    // 학생 재정렬은 완전히 일치하는 인적사항으로만 판별한다.
    const moved=rec.rows.some((r,i)=>!sameStudent(r,saved.rows[i]) && saved.rows.some(o=>sameStudent(o,r)));
    if (moved || rec.rows.some(r=>isFillerName(r.name))) {
      blocked.push(`${label} · 학생 순서나 빈 줄이 달라졌습니다. 원본을 확인하세요.`);
      continue;
    }
    const items=rec.rows.map((next,i)=>{
      const old=saved.rows[i], changed=!sameValues(old,next);
      const manual=!!(old.edited || old.struck || old.acceptedSpelling || next.struck || next.edited);
      const canSelect=changed || !sameSource || protectedRow(old) || !!saved.reviewed || !!old.warn?.length || !!next.warn?.length || !!next.fixed;
      return { id:entries.length+i, label, i, old, next, changed, manual, canSelect,
        initial:changed && !manual && sameSource && !!address(next) && !!next.name && next.hours>0 && !next.suggestions?.length };
    });
    entries.push(...items);
    const refreshable=!!rec.pdfKey && (sameSource ||
      (saved.start && saved.start===rec.start && similar(saved.content,rec.content)>=0.8 &&
       items.every(({old,next})=>sameStudent(old,next))));
    // 종료일은 한 확인서에 한 번만 제안한다. 숫자 행 ID와 분리해 줄 일괄 선택에서 제외한다.
    const endDate=canAddEnd(saved,rec) ? {
      id:"end:"+saved.id, label, content:saved.content, oldStart:saved.start, start:rec.start, end:rec.end, preview:rec.preview,
    } : null;
    if (endDate) endDates.push(endDate);
    forms.push({saved,rec,items,refreshable,endDate});
  }
  // 날짜만 선택할 때 달라진 학생 값이 함께 반영되지 않도록 모든 줄을 해제해 둔다.
  if (endDates.length) for (const entry of entries) entry.initial=false;
  return { forms, blocked, entries:entries.filter(e=>e.canSelect), endDates };
}

function reopen(next, old) {
  const { checkedAt, checkedBy, memoed, checked, ...values }=storedScanRow(next);
  // 오류 메모 본문은 확인서에 남긴다. 이전 확인 시각과 처리 결과는 새 인식값을 확인한 근거가 아니다.
  return { ...values, ...(old.edited && sameValues(old,next) ? {edited:true} : {}),
    ...(old.acceptedSpelling && sameStudent(old,next) ? {acceptedSpelling:old.acceptedSpelling} : {}),
    recheck:true, checked:false };
}

export function applyRereadPlan(current, plan, selected, now, sourceOnly=false) {
  if (sourceOnly && (selected.size || !plan.forms.length || plan.forms.some(f=>!f.refreshable))) {
    throw new VolunteerConflict("원본과 명단을 확인한 후 다시 연결하세요.");
  }
  const byId=new Map(current.forms.map(f=>[f.id,f]));
  const changes=new Map(), images=[];
  let reopened=0, addedEnds=0;
  for (const {saved,rec,items,endDate} of plan.forms) {
    const old=byId.get(saved.id);
    if (!sameVolunteerData(saved,old)) throw new VolunteerConflict("재인식 중 확인서가 수정 또는 삭제됐습니다. 최신 원본으로 다시 읽어 주세요.");
    if (rec.pdfKey && !(current.pdfs||[]).some(p=>p.key===rec.pdfKey)) throw new VolunteerConflict("원본 PDF가 변경됐습니다. 파일 목록을 확인하세요.");
    const chosen=items.filter(item=>item.canSelect && selected.has(item.id));
    let period;
    if (!sourceOnly && endDate && selected.has(endDate.id)) {
      if (!canAddEnd(old,rec) || endDate.end!==rec.end || endDate.start!==rec.start || endDate.oldStart!==old.start) {
        throw new VolunteerConflict("활동 기간이 바뀌었습니다. 시작일과 종료일을 다시 확인하세요.");
      }
      period={start:endDate.start,end:endDate.end,edited:true};
      addedEnds++;
    }
    if (!sourceOnly && !chosen.length && (plan.entries.length || plan.endDates.length || !samePage(saved,rec))) {
      // 날짜만 반영하면 줄 사진, 쪽 번호, 확인 상태, 수기 입력까지 모두 기존대로 둔다.
      if (period) changes.set(old.id,{...old,...period});
      continue;
    }
    // 행을 다시 확인하지 않더라도 원본 쪽 위치는 새로 생성하는 행 사진과 항상 일치해야 한다.
    const rows=old.rows.map((row,i)=>{
      const offset=rec.rows[i].pageOffset || 0;
      if ((row.pageOffset || 0)===offset) return row;
      const {pageOffset,...rest}=row;
      return offset ? {...rest,pageOffset:offset} : rest;
    });
    for (const item of chosen) {
      rows[item.i]=reopen(item.next,item.old);
      reopened++;
    }
    if (chosen.some(({i})=>!rows[i].struck && address(rows[i]) && address(rows[i])!==address(old.rows[i]) &&
      rows.some((r,j)=>j!==i && !r.struck && address(rows[i])===address(r)))) {
      throw new VolunteerConflict("선택한 줄의 학번이 같은 확인서에서 중복됩니다. 원본과 번호를 다시 확인하세요.");
    }
    const crops=Object.fromEntries(rec.rows.flatMap((r,i)=>r.crop ? [[i,r.crop]] : []));
    const hasImg=!!rec.preview || !!Object.keys(crops).length;
    if (hasImg) images.push([old.id,{preview:rec.preview||"",rows:crops}]);
    const next={...old,...period,rows,hasImg:hasImg||!!old.hasImg,rereadAt:now};
    if (rec.pdfKey || !old.pdfKey) Object.assign(next,{file:rec.file || old.file, page:Number(rec.page || old.page || 1), pdfKey:rec.pdfKey || ""});
    if (chosen.length) delete next.reviewed;
    changes.set(old.id,next);
  }
  return { doc:{...current,forms:current.forms.map(f=>changes.get(f.id) || f)}, images, reopened, addedEnds };
}

// 수정본은 이름도 동일한 경우에만 이전 확인 정보를 이어받는다.
export function carryChecks(saved, rows) {
  return rows.map((r,i)=>{
    const old=saved.rows[i];
    if (old?.acceptedSpelling && sameStudent(old,r)) r={...r,acceptedSpelling:old.acceptedSpelling};
    if (r.checked) return r;
    const matches=saved.rows.filter(o=>o.checked && sameStudent(o,r) && sameValues(o,r));
    if (matches.length===1 && rows.filter(o=>sameStudent(o,r)).length===1) {
      const o=matches[0];
      return {...r,checked:true,...(o.checkedAt ? {checkedAt:o.checkedAt} : {}),...(o.checkedBy ? {checkedBy:o.checkedBy} : {})};
    }
    return saved.rows[i]?.checked || saved.reviewed ? {...r,recheck:true} : r;
  });
}
