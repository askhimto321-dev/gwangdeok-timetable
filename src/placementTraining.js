// 위탁 예정은 배정 참고용 검토 표시다. 재적, 배정, 수강 조건과 출력 자료는 그대로 둔다.
export const TRAINING = { key: "training", label: "위탁 예정", hint: "위탁 예정 학생도 반 인원에 포함됩니다.", tone: "info" };

export function markedTraining(students, review) {
  return new Set(Object.keys(students).filter(id => review.students?.[id]?.marks?.training?.length));
}

export function trainingCounts(students, marked) {
  const counts = {};
  for (const id of marked) {
    const cls = students[id]?.cls;
    if (cls) counts[cls] = (counts[cls] || 0) + 1;
  }
  return counts;
}

const clean = text => String(text ?? "").normalize("NFKC").replace(/\s/g, "");

// 한 줄에 구학번 하나 또는 학교 배부표의 [연번] 구학번 [이름] [성별].
// 연번, 새 학번, 이름만으로 추정하지 않는다. 입력 원문은 저장하지 않는다.
export function previewTraining(text, { grade, students, roster, marked, gone }) {
  const rows = [];
  const seen = new Set();
  const add = [];
  for (const line of text.normalize("NFKC").split(/\r\n?|\n/)) {
    const parts = line.trim().split(/[\s,;]+/).filter(Boolean);
    if (!parts.length || (!/\d/.test(line) && /학번/.test(line))) continue;
    if (parts.length > 1 && /^\d{1,3}[.)]?$/.test(parts[0])) parts.shift();
    const ids = parts.every(v => /^\d{5}$/.test(v)) ? parts : [parts[0]];
    let expected = "";
    if (ids !== parts) {
      const fields = parts.slice(1);
      if (/^[남여](자)?$/.test(fields.at(-1))) fields.pop();
      expected = clean(fields.join(""));
    }
    for (const value of ids) {
      const id = /^\d{5}$/.test(value) ? value : "";
      const student = students[id];
      const name = student?.name || roster?.[id]?.name || "";
      let status = "";
      if (!id) status = "구학번 확인";
      else if (id[0] !== String(grade)) status = "다른 학년";
      else if (gone.has(id)) status = "학적 제외";
      else if (!student?.cls) status = "명단에 없음";
      else if (expected && expected !== clean(name)) status = "이름 불일치";
      else if (seen.has(id)) status = "중복";
      else if (marked.has(id)) status = "이미 표시";
      if (!status) add.push(id);
      if (!status || status === "이미 표시") seen.add(id);
      rows.push({ id, name: student ? name : "", cls: student?.cls, status });
    }
  }
  return { rows, add };
}

// 다른 교사가 먼저 표시한 경우 중복 등록하지 않는다. 해제는 본인의 표시만 가능하다.
export function setTraining(review, ids, enabled, actor, at) {
  const students = { ...review.students };
  for (const id of ids) {
    const entry = students[id] || {};
    const marks = { ...entry.marks };
    const prev = marks.training || [];
    if (enabled) {
      if (prev.length) continue;
      marks.training = [{ byId: actor.id, by: actor.name, at }];
    } else {
      if (!prev.some(m => m.byId === actor.id)) continue;
      marks.training = prev.filter(m => m.byId !== actor.id);
      if (!marks.training.length) delete marks.training;
    }
    students[id] = { ...entry, marks };
  }
  return { ...review, students };
}

export function trainingChange(counts, marked, from, to, moving, swap = "") {
  const delta = moving.filter(id => marked.has(id)).length - Number(marked.has(swap));
  return [from, to].map((cls, i) => {
    const n = counts[cls] || 0;
    return { cls, before: n, after: n + (i ? delta : -delta) };
  });
}
