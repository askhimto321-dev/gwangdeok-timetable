import { rankAndGrade } from "./gradeQuota.js";
import { writtenResult } from "./teacherScoreEntry.js";

function classMean(rows, room) {
  const scores = rows.filter(row => !row.excluded && Number(row.classNumber) === Number(room) && Number.isFinite(row.score));
  return scores.length ? scores.reduce((sum,row) => sum + row.score, 0) / scores.length : null;
}

// 필터된 화면 행이 아니라 같은 시험 수강생 전원으로 미리 계산한다.
// rankAndGrade가 행을 변경하므로 표시 중인 행을 그대로 넘기지 않는다.
export function writtenPreview(items, rowsByExam, sid, override, system) {
  return items.flatMap(item => {
    const rows = rowsByExam[item.id] || [];
    const before = rows.find(row => row.sid === sid);
    if (!before) return [];
    const {score, excluded} = writtenResult(item, sid, override);
    const room = Number(override.classNumber) || before.classNumber;
    if (before.score === score && !!before.excluded === excluded && Number(before.classNumber) === Number(room)) return [];
    const copies = rows.map(row => row.sid === sid
      ? {...row, score, excluded, classNumber:room, rank:null, tieCount:null,
          vector:[score, row.manualPriority == null ? null : 1000-row.manualPriority]}
      : {...row});
    rankAndGrade(copies, {
      vectorOf: row => row.vector, isEligible: row => Number.isFinite(row.score) && !row.excluded, system
    });
    const after = copies.find(row => row.sid === sid);
    return [{id:item.id, title:item.title, before, after, room, oldMean:classMean(rows,room), newMean:classMean(copies,room)}];
  });
}
