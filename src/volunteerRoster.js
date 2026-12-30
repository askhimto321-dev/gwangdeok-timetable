import { isFillerName, nameDiff, studentKey } from "./volunteerOcr.js";

const compact = name => String(name || "").replace(/\s/g, "").toUpperCase();
const seat = r => studentKey(+r.grade, +r.cls, +r.no);
const sameClass = (a, b) => +a.grade === +b.grade && +a.cls === +b.cls;
const partialName = (part,full) => part.length>=2 && full.length===part.length+1 &&
  (full.endsWith(part) || full.startsWith(part));
const identity = ["grade", "cls", "no", "name"];

// 학교 명렬을 우선하고 나이스에서만 확인되는 자리를 보충한다. 활동 건수가 많은 학생에게 가중치를 주지 않는다.
export function rosterIndex(people) {
  const seats = new Map();
  for (const p of people) {
    if (!p.grade || !p.cls || !p.no || !compact(p.name) || seats.has(seat(p))) continue;
    seats.set(seat(p), { grade:+p.grade, cls:+p.cls, no:+p.no, name:p.name });
  }
  const grades = new Map();
  for (const p of seats.values()) {
    if (!grades.has(p.grade)) grades.set(p.grade, []);
    grades.get(p.grade).push(p);
  }
  return { seats, grades };
}

// 확인서는 좌우에 별도 명단이 있다. 같은 쪽 같은 단에서, 이름·번호가 모두 맞는 두 줄 사이만 순서 참고.
function neighbours(rows, index, anchors) {
  const row = rows[index];
  function nearest(step) {
    for (let i=index+step; rows[i]; i+=step) {
      const other=rows[i];
      if (other.box && row.box && Math.abs(other.box.x0-row.box.x0)>20) continue;
      if (other.box && row.box && (other.box.y0-row.box.y0)*step<=0) break;
      if (!sameClass(row, other)) break;
      if (anchors[i]) return +other.no;
    }
    return null;
  }
  const lo=nearest(-1), hi=nearest(1);
  return n => lo && hi && lo<n && n<hi;
}

function candidate(row, p, between) {
  const name=compact(p.name);
  const names=[row.name,...(row.nameAlts || [])].map(compact).filter(Boolean);
  const full=names.includes(name);
  const part=names.some(s=>partialName(s,name));
  const near=names.some(s=>s.length>=3 && nameDiff(name,s)===1);
  const at=+row.no===p.no;
  const alt=(row.noAlts || []).some(n=>+n===p.no);
  const last=row.no>0 && row.no<10 && p.no>9 && p.no%10===+row.no;
  const order=!!between(p.no);
  if (!(full || part || near || at || alt || (order && (last || !row.no)))) return null;
  const reason=[full?"이름 일치":part?"이름 일부 일치":near?"이름 한 글자 차이":"",
    at?"번호 일치":alt?"다른 판독 번호":last?"번호 끝자리 일치":"",order?"앞뒤 번호 사이":""].filter(Boolean).join(" · ");
  return { person:{...p,reason}, full, part, near, at, alt, last, order,
    score:(full?10:part?7:near?4:0)+(at?4:alt?3:last?1:0)+(order?2:0) };
}

function suggest(row, at, options) {
  const suggestions=options.slice(0,3).map(item=>item.person);
  const warn=[...new Set([...(row.warn||[]), "name", ...(!at || options.some(o=>!o.at) ? ["no"] : [])])];
  return {...row, warn, rosterName:at?.name || "", ...(suggestions.length ? {suggestions} : {})};
}

// 고유한 학생을 찾은 경우에도 사진과 대조할 때까지 확인 상태로 만들지 않는다.
export function checkWithRoster(rows, index) {
  const { seats, grades }=index;
  const anchors=rows.map(r=>{
    const name=compact(r.name);
    if (r.struck || !name || name!==compact(seats.get(seat(r))?.name)) return false;
    if (r.checked || r.edited) return true;
    // 두 글자 이름이 다른 학생의 성이 빠진 이름과 같거나, 동명이인의 번호가 흐릴 수 있다.
    const weakNumber=r.warn?.includes("no");
    return !grades.get(+r.grade).some(p=>sameClass(r,p) && p.no!==+r.no &&
      ((weakNumber && (name===compact(p.name) || partialName(name,compact(p.name)))) ||
        r.nameAlts?.some(n=>compact(n)===compact(p.name))));
  });
  const occupied=new Set(rows.filter((_,i)=>anchors[i]).map(seat));
  const proposals=rows.map((row,i)=>{
    const grade=grades.get(+row.grade);
    if (!grade || row.struck || row.checked || row.edited || row.inferred || isFillerName(row.name)) return row;
    const at=seats.get(seat(row));
    const warn=row.warn || [];
    if (anchors[i]) return {...row, name:at.name, rosterName:at.name, warn:warn.filter(k=>!identity.includes(k))};
    const between=neighbours(rows,i,anchors);
    const group=grade.filter(p=>sameClass(row,p));
    const choices=group.map(p=>candidate(row,p,between)).filter(Boolean).sort((a,b)=>b.score-a.score);
    // 다른 반 이름만 보고 반을 바꾸지 않는다. 학년·반 근거가 약하면 직접 선택한다.
    const fullName=compact(row.name);
    const outside=grade.filter(p=>!sameClass(row,p) && fullName && (compact(p.name)===fullName ||
      ((!group.length || warn.includes("cls")) && partialName(fullName,compact(p.name)) && p.no===+row.no)));
    if ((!group.length || warn.includes("cls") || !choices.some(c=>c.full)) && outside.length) {
      for (const p of outside) choices.push({person:{...p,reason:compact(p.name)===fullName ?
        "다른 반 · 이름 일치" : "다른 반 · 이름 일부와 번호 일치"}});
    }
    const first=choices[0];
    const uncertain=suggest(row,at,choices);
    if (!first || !group.length || !sameClass(row,first.person) || warn.includes("grade") ||
        occupied.has(seat(first.person)) || (outside.length && (!first.full || warn.includes("cls"))) ||
        (first.at && first.full) ||
        choices.some(c=>c!==first && (c.full || (first.part && c.part) || c.score>=first.score))) return uncertain;
    const weakNo=warn.includes("no") || !row.no;
    const backed=first.at || first.alt || first.last || first.order;
    const reliable=first.full && (backed || weakNo) ||
      first.part && (backed || weakNo) ||
      first.near && first.at && choices.filter(c=>c.near).length===1;
    const uniqueInGrade=(first.full || first.part) && fullName && !grade.some(p=>seat(p)!==seat(first.person) &&
      (compact(p.name)===fullName || partialName(fullName,compact(p.name))));
    if (!reliable || (warn.includes("cls") && !first.at && !first.order && !first.alt && !uniqueInGrade)) return uncertain;
    const p=first.person;
    return { ...row, cls:p.cls, no:p.no, name:p.name, rosterName:p.name,
      movedFrom:first.at?"":`${row.cls || "?"}반 ${row.no || "?"}번`, readName:row.name || "",
      fixed:true, inferred:p.reason, warn };
  });
  // 한 확인서에서 같은 자리를 두 번 추정한 경우 두 줄 모두 직접 대조한다.
  const proposed=new Map();
  for (const r of proposals) if (r.inferred) proposed.set(seat(r), (proposed.get(seat(r)) || 0)+1);
  return proposals.map((r,i)=>r.inferred && !rows[i].inferred && proposed.get(seat(r))>1
    ? suggest(rows[i],seats.get(seat(rows[i])),[{ person:{...seats.get(seat(r)), reason:"다른 줄과 같은 후보"} }]) : r);
}

// 이전 버전에서 읽은 미확인 행도 지금 명렬을 기준으로 후보를 보여 준다. 저장된 값은 바꾸지 않는다.
export function reviewCandidates(forms,index) {
  const result=new Map();
  for (const form of forms) {
    const eligible=r=>!r.checked && (!r.edited || r.recheck) && !r.struck && !r.inferred &&
      (r.warn?.length || r.fixed || r.recheck || r.movedFrom || r.readName || r.rosterPending || r.suggestions);
    if (!form.rows.some(eligible)) continue;
    const proposed=checkWithRoster(form.rows.map(r=>{
      if (!eligible(r) || (!r.suggestions && !r.edited)) return r;
      const {suggestions,edited,...raw}=r;
      return raw;
    }),index);
    form.rows.forEach((r,i)=>{
      if (!eligible(r)) return;
      const p=proposed[i];
      if (p.inferred) result.set(r,[{grade:p.grade,cls:p.cls,no:p.no,name:p.name,reason:p.inferred}]);
      else if (p.suggestions || r.suggestions) result.set(r,p.suggestions || []);
    });
  }
  return result;
}
