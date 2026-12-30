// 화면의 분류만 담당한다. 저장본, 인정한 점검 결과와 내보내기 자료는 수정하지 않는다.
import { normSentence, splitSentences } from "./recordText.js";

export const reviewFilters = [
  ["all", "전체", () => true],
  ["problem", "점검 필요", row => row.problem],
  ["dup", "겹친 문장", row => row.dups.length > 0],
  ["block", "기재 불가", row => row.cells.some(cell => cell.block)],
  ["over", "한도 초과", row => row.cells.some(cell => cell.over)],
  ["warn", "고치기 권장", row => row.cells.some(cell => cell.issues.some(issue => issue.level === "warn"))],
  ["empty", "미작성", row => row.empty],
  ["ok", "통과", row => !row.problem && !row.empty],
];

export function reviewLabels(row) {
  return [row.duplicateSid && "학번 중복", row.gradeMismatch && "학년 확인", ...reviewFilters.slice(2).map(([, label, test]) => test(row) && label)].filter(Boolean);
}

// 엑셀의 같은 학번·다른 행을 구분하고 띄어쓰기, 문장 부호, 유사 문장도 실제 입력한 표현으로 표시한다.
export function duplicateExamples(duplicate, rows) {
  const keys = new Set([duplicate.sentence, ...duplicate.variants].map(normSentence));
  const areas = new Map();
  for (const person of duplicate.people) {
    if (!areas.has(person.sid)) areas.set(person.sid, new Set());
    areas.get(person.sid).add(Number(person.area));
  }
  return rows.flatMap(row => {
    const indexes = areas.get(row.personId);
    if (!indexes) return [];
    for (const index of indexes) {
      const sentences = splitSentences(row.cells[index]?.text);
      const match = sentences.findIndex(sentence => keys.has(normSentence(sentence)));
      if (match !== -1) return [{ row, index, before:sentences[match - 1], sentence:sentences[match], after:sentences[match + 1] }];
    }
    return [];
  });
}
