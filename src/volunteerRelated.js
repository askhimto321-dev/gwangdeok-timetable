import { CLASS_WIDE_RE, isFillerName, similar } from "./volunteerOcr.js";

const clean = value => String(value ?? "").normalize("NFC").replace(/\s+/g, "");
const positive = n => Number.isInteger(+n) && +n > 0;

// 취소선에 번호가 가려진 경우, 연속 번호 사이에 빠진 수만큼 제외 행이 있을 때만
// 원본을 열 위치를 제안한다. 반 전체 명단이 아닌 활동에는 순번을 적용하지 않는다.
function excludedPosition(rows, neis) {
  if (!positive(neis.no) || rows.length < 15 ||
      !rows.every(r => +r.grade === +neis.grade && +r.cls === +neis.cls)) return null;
  const positions = [];
  for (let i = 1; i < rows.length - 1; i++) {
    if (!rows[i].struck || rows[i-1].struck) continue;
    let j = i + 1;
    while (rows[j]?.struck) j++;
    const before = +rows[i-1].no, after = +rows[j]?.no;
    if (!positive(before) || after - before !== j - i + 1 ||
        +neis.no <= before || +neis.no >= after) continue;
    positions.push(i + +neis.no - before - 1);
  }
  return positions.length === 1 ? positions[0] : null;
}

// 나이스에서 짝을 못 찾은 활동의 확인용 후보. 명단이나 인정 시간은 바꾸지 않는다.
export function relatedForms(forms, neis, matchedIds = new Set()) {
  if (!neis || !positive(neis.grade) || !positive(neis.cls)) return [];
  const name = clean(neis.name);
  const results = [];
  for (const form of forms || []) {
    if (matchedIds.has(form.id)) continue;
    const date = !!neis.start && neis.start === form.start;
    const similarity = similar(neis.content, form.content);
    const activity = similarity >= 0.75;
    const clue = date && activity ? "같은 시작일·유사 활동" : date ? "같은 시작일" : "유사 활동";
    const score = (date ? 4 : 0) + (activity ? 4 : 0) + similarity;
    let best = null, inClass = false, otherExcluded = false;
    for (const [rowIndex, row] of (form.rows || []).entries()) {
      if (+row.grade !== +neis.grade || +row.cls !== +neis.cls || isFillerName(row.name)) continue;
      inClass = true;
      const number = positive(neis.no) && +row.no === +neis.no;
      const sameName = !!name && clean(row.name) === name;
      if (row.struck && number && name && !sameName) {
        otherExcluded = true;
        continue;
      }
      const unknownDate=!form.start && number && sameName;
      if (!(number || sameName) || !(date || activity || unknownDate)) continue;
      const reason = number ? (sameName ? "학번·이름 일치" : "학번 일치 · 이름 확인 필요")
        : positive(row.no) ? "이름 일치 · 번호 다름" : "이름 일치 · 번호 누락";
      const rank = score + (date || activity ? (number && sameName ? 30 : sameName ? 20 : 10) : 0) + (row.struck ? 0 : 0.5);
      if (!best || rank > best.rank) {
        best = {form, rowIndex, rank, reason: [reason, row.struck && "제외된 줄", (date || activity) ? clue : "활동·날짜 확인 필요"].filter(Boolean).join(" · ")};
      }
    }
    if (best) results.push(best);
    else if (inClass && date && activity) {
      const rowIndex = !otherExcluded && CLASS_WIDE_RE.test(form.content) && !(form.pages > 1) ? excludedPosition(form.rows, neis) : null;
      results.push({form, rowIndex, rank:score, reason:otherExcluded
        ? "번호만 같은 제외 행이 있어 이름과 원본을 다시 확인해야 합니다."
        : rowIndex == null
        ? "같은 반 · 같은 시작일·유사 활동 · 해당 학생 줄 미확인"
        : "앞뒤 번호로 추정한 제외된 줄 · 원본에서 번호 확인 필요"});
    }
  }
  return results.sort((a,b)=>b.rank-a.rank).map(({form,rowIndex,reason})=>({form,rowIndex,reason}));
}
