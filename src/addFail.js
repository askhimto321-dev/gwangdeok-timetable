// 추가학습 대상(미도달 확정) 명단. 나이스 판정이 '미도달'인 학생은 처음부터 확정으로 두고,
// 선생님이 직접 넣거나 뺀 학생만 최성보 자료의 addFail[과목][학번]에 { on, name }으로 남긴다.
// 출석부와 총괄표는 이 명단만 쓴다.
export function verdict(st) {
  if (st.status === "ok") return "충족";
  if (st.status === "fail") return "미도달";
  if (st.status !== "possible") return "확인 필요";
  return st.safe <= 2 ? "위험" : "안정";
}

const record = v => (v && typeof v === "object" && !Array.isArray(v) ? v : {});
const bySid = (a, b) => String(a.sid).localeCompare(String(b.sid), "ko", { numeric: true });

// 과목 이름의 띄어쓰기가 달라도 같은 과목이면 합친다.
export function marksOf(data, subject, same = (a, b) => a === b) {
  return Object.assign({}, ...Object.entries(record(data?.addFail)).filter(([name]) => same(name, subject)).map(([, m]) => record(m)));
}

// rows: 이 과목의 나이스 자료가 있는 학생 [{ sid, name, status, auto }] → 확정 여부(on)를 붙이고, 직접 넣은 학생을 더한다.
export function confirmList(rows = [], marks = {}) {
  const known = new Set(rows.map(r => r.sid));
  return [
    ...rows.map(r => ({ ...r, marked: marks[r.sid] != null, on: marks[r.sid] ? !!marks[r.sid].on : !!r.auto })),
    ...Object.entries(marks).filter(([sid, m]) => m?.on && !known.has(sid))
      .map(([sid, m]) => ({ sid, name: m.name || "", status: "직접 추가", auto: false, added: true, marked: true, on: true })),
  ].sort(bySid);
}

// 나이스 판정과 같아지면 표시를 지워서, 다음에 올리는 나이스 자료를 그대로 따른다.
export function markFail(data, subject, { sid, name = "", auto = false }, on, same = (a, b) => a === b) {
  const all = Object.fromEntries(Object.entries(record(data.addFail)).map(([key, m]) => {
    if (!same(key, subject)) return [key, m];
    const { [sid]: _, ...rest } = record(m);
    return [key, rest];
  }));
  if (on !== auto) all[subject] = { ...all[subject], [sid]: { on, name } };
  return { ...data, addFail: all };
}

// 확정 버튼을 누르기 전까지의 선택. { "과목|학번": { subject, sid, name, label, auto, on } }
export const draftKey = (subject, sid) => `${subject}|${sid}`;
export function setDraft(draft, entry, saved) {
  const { [draftKey(entry.subject, entry.sid)]: _, ...rest } = draft;
  return entry.on === saved ? rest : { ...rest, [draftKey(entry.subject, entry.sid)]: entry };
}

// 저장된 명단 위에 아직 확정하지 않은 선택을 얹는다. saved는 저장된 값, changed는 확정을 기다리는 선택이다.
export function withDraft(lists, draft = {}) {
  const entries = Object.values(draft);
  return new Map([...lists].map(([subject, list]) => {
    const known = new Set(list.map(s => s.sid));
    return [subject, [
      ...list.map(s => { const on = draft[draftKey(subject, s.sid)]?.on ?? s.on; return { ...s, on, saved: s.on, changed: on !== s.on }; }),
      ...entries.filter(e => e.subject === subject && e.on && !known.has(e.sid))
        .map(e => ({ ...e, status: "직접 추가", added: true, saved: false, changed: true })),
    ].sort(bySid)];
  }));
}
export const waiting = view => [...view].flatMap(([subject, list]) => list.filter(s => s.changed)
  .map(({ sid, name, label, auto, on }) => ({ subject, sid, name, label, auto: !!auto, on })));

// 과목별 명단([[과목, confirmList 결과]])을 학생마다 다시 모은다. registered: 자료 올리기에서 등록한 학생 [{ sid, label, name }].
// outside: 나이스 과목 자료가 없어 과목을 직접 골라야 하는 학생
export function failByStudent(lists = [], registered = []) {
  const students = new Map(registered.map(s => [s.sid, { ...s, items: [] }]));
  lists.forEach(([subject, list]) => list.forEach(({ sid, label, name, status, on, auto, added, saved = on, changed = false }) => {
    if (!students.has(sid)) students.set(sid, { sid, label, name, items: [] });
    students.get(sid).items.push({ subject, status, on, auto, added: !!added, saved, changed });
  }));
  return [...students.values()].map(s => ({
    ...s, count: s.items.filter(i => i.on).length, outside: s.items.every(i => i.added),
  })).sort(bySid);
}

// '20103', '20103 이름', '이름' 중 하나로 학생을 찾는다. 명단에 없는 학번은 이름을 함께 적으면 넣을 수 있다.
export function findStudent(text, roster = {}, grade = "") {
  const value = String(text || "").trim().replace(/\s+/g, " ");
  if (!value) return { error: "학번이나 이름을 적어 주세요." };
  const [, sid, typed = ""] = /^(\d{5})(?:\s+(.+))?$/.exec(value) || [];
  if (sid) {
    if (grade && sid[0] !== String(grade)) return { error: `${grade}학년 학번이 아닙니다.` };
    const name = roster[sid] || typed;
    return name ? { sid, name } : { error: `${sid} 학생이 명단에 없습니다. '${sid} 이름'으로 적어 주세요.` };
  }
  if (/^\d/.test(value)) return { error: "학번은 다섯 자리로 적어 주세요." };
  const found = Object.keys(roster).filter(key => roster[key] === value);
  if (found.length > 1) return { error: `같은 이름이 ${found.length}명입니다. 학번으로 적어 주세요.` };
  return found.length ? { sid: found[0], name: value } : { error: "명단에 없는 이름입니다. '학번 이름'으로 적어 주세요." };
}
