// 확인서에는 고정된 행 ID가 없다. 같은 원본의 같은 학생 줄인지 먼저 확인한 뒤
// 처음 열었을 때와 비교해 사용자가 직접 바꾼 필드만 최신본에 적용한다.
const headerKeys = ["content", "start", "end", "place", "areaMode"];
const sidKeys = ["grade", "cls", "no"];
const rowKeys = [...sidKeys, "name", "hours", "struck", "autoStruck", "checked", "readName"];
const labels = {
  content: "활동 내용", start: "시작일", end: "종료일", place: "장소", areaMode: "영역 구분",
  grade: "학년", cls: "반", no: "번호", name: "이름", hours: "시간", struck: "제외", autoStruck: "자동 제외",
  checked: "확인", readName: "인식 이름",
};
export const sameVolunteerData = (a, b) => a === b || JSON.stringify(a) === JSON.stringify(b);
const changed = (before, after, keys) => keys.some(k => before[k] !== after[k]);

export class VolunteerConflict extends Error {
  constructor(message = "확인서가 변경되어 저장하지 않았습니다. 최신 내용을 확인하세요.", field = null) {
    super(message);
    this.field = field;
  }
}

function mergeFields(base, draft, latest, keys, index = null) {
  const next = { ...latest };
  for (const key of keys) {
    if (base[key] === draft[key] || draft[key] === latest[key]) continue;
    if (base[key] !== latest[key]) {
      const label = (index == null ? "" : (index + 1) + "행 ") + labels[key];
      throw new VolunteerConflict(label + " 항목이 바뀌었습니다. 두 값을 확인하세요.",
        { index, key, label, value: latest[key] });
    }
    next[key] = draft[key];
  }
  return next;
}

export function mergeVolunteerForm(base, draft, latest) {
  if (!base || !latest || changed(base, latest, ["id", "file", "page", "pdfKey", "fixedAt", "savedAt"]) ||
      latest.rows.length < base.rows.length || draft.rows.length < base.rows.length) {
    throw new VolunteerConflict("확인서 원본이나 명단이 바뀌었습니다. 최신 확인서를 다시 열어 주세요.");
  }
  const next = mergeFields(base, draft, latest, headerKeys);
  next.rows = latest.rows.slice();
  for (const [i, before] of base.rows.entries()) {
    const local = draft.rows[i], remote = latest.rows[i];
    if (sameVolunteerData(before, local)) continue;
    if ((changed(before, remote, sidKeys) && changed(local, remote, sidKeys)) ||
        (changed(before, local, sidKeys) && changed(before, remote, rowKeys) && changed(local, remote, rowKeys))) {
      throw new VolunteerConflict((i + 1) + "행의 학번 또는 활동 정보가 달라졌습니다. 최신 명단을 확인하세요.");
    }
    // 시간이 0이 되면 자동 제외도 함께 바뀐다. 이전 제외 상태를 다른 시간에 적용하지 않는다.
    if ((before.struck !== remote.struck && before.hours !== local.hours && local.struck !== remote.struck) ||
        (before.struck !== local.struck && before.hours !== remote.hours && local.hours !== remote.hours)) {
      throw new VolunteerConflict((i + 1) + "행의 시간과 제외 여부를 함께 확인하세요.");
    }
    if (before.checked !== local.checked && local.checked &&
        changed(before, remote, [...sidKeys, "name", "hours", "struck"]) &&
        changed(local, remote, [...sidKeys, "name", "hours", "struck"])) {
      throw new VolunteerConflict((i + 1) + "행의 내용이 바뀌었습니다. 확인 후 다시 처리하세요.");
    }
    const row = mergeFields(before, local, remote, rowKeys, i);
    // 다른 교사가 해소한 경고를 되살리거나 새로 생긴 경고를 지우지 않는다.
    if (!sameVolunteerData(before.warn, local.warn)) {
      const removed = (before.warn || []).filter(key => !(local.warn || []).includes(key));
      row.warn = (remote.warn || []).filter(key => !removed.includes(key));
    }
    next.rows[i] = row;
  }
  if (draft.rows.length > base.rows.length) {
    if (latest.rows.length !== base.rows.length) throw new VolunteerConflict("다른 화면에서 학생 줄을 추가했습니다. 중복 여부를 먼저 확인하세요.");
    next.rows.push(...draft.rows.slice(base.rows.length));
  }
  return sameVolunteerData(next, latest) ? latest : next;
}

// 같은 상태로 두 번 요청해도 첫 확인 교사와 시각을 유지한다.
export function setVolunteerReviewed(base, latest, desired) {
  if (Boolean(latest.reviewed) === Boolean(desired)) return latest;
  if (!sameVolunteerData(base.reviewed, latest.reviewed) || !sameVolunteerData(base.rows, latest.rows) ||
      changed(base, latest, [...headerKeys, "file", "page", "pdfKey", "fixedAt"])) {
    throw new VolunteerConflict("확인서가 변경되었습니다. 최신 내용을 확인한 뒤 다시 처리하세요.");
  }
  if (desired) return { ...latest, reviewed: desired };
  const { reviewed, ...rest } = latest;
  return rest;
}

// 반별 교체이므로 다른 반 업로드는 허용한다. 예전 저장 형식에는 classes가 없을 수 있다.
export function checkNeisClasses(before, latest, keys) {
  const collect = source => {
    const grouped = new Map();
    for (const row of source?.rows || []) {
      const key = row.grade + "-" + row.cls;
      if (!keys.has(key)) continue;
      if (!grouped.has(key)) grouped.set(key, []);
      grouped.get(key).push(row);
    }
    return grouped;
  };
  const oldRows = collect(before), newRows = collect(latest);
  for (const key of keys) {
    if (!sameVolunteerData(before?.classes?.[key], latest?.classes?.[key]) ||
        !sameVolunteerData(oldRows.get(key), newRows.get(key))) {
      throw new VolunteerConflict(key.replace("-", "학년 ") + "반의 나이스 자료가 변경되어 반영하지 않았습니다. 최신 파일을 확인하세요.");
    }
  }
}
