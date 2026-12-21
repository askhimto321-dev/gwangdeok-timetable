// 나이스 수행평가조회 › 교과목별일람표조회-전체학급(XLS data): 한 파일 = 한 영역, 가로 반(01~10) × 세로 번호.
// 여러 영역 파일을 모아 성적 산출의 수행평가 자료 하나(반 전체·영역 여러 개)로 만들어요.
const text = value => String(value ?? "").trim();
const asNumber = value => {
  if (value == null || value === "") return null;
  const n = Number(String(value).replace(/,/g, "").trim());
  return Number.isFinite(n) ? n : null;
};
const pad2 = value => String(Number(value)).padStart(2, "0");
export const areaKey = name => text(name).toLowerCase().replace(/[^0-9a-z가-힣]+/gi, "");
const squash = value => text(value).replace(/\s+/g, "");

// 이 표가 영역별 일람표인지: '반번호' 머리줄에 '성명'이 없고, 위쪽에 '영 역 :' 줄이 있어요.
export function isAreaSheet(rows) {
  const top = (rows || []).slice(0, 10);
  const header = top.find(row => row?.some(cell => squash(cell) === "반번호"));
  if (!header || header.some(cell => squash(cell) === "성명")) return false;
  return top.some(row => row?.some(cell => /^영역:/.test(squash(cell))));
}

// rows: sheet_to_json(header:1) 결과. meta: { year, semester, grade, subject } (부르는 쪽에서 읽은 값)
export function parseAreaSheet(rows, meta = {}, fileName = "", onCell) {
  const areaLine = rows.slice(0, 10).flat().map(text).find(value => /^영\s*역\s*:/.test(value)) || "";
  const maxMatch = areaLine.match(/영역\s*만점\s*:\s*([\d.]+)/);
  const name = text(areaLine.replace(/^영\s*역\s*:/, "").replace(/영역\s*만점\s*:.*$/, ""));
  if (!name) throw new Error("수행평가 영역 이름을 찾지 못했습니다.");
  const maxScore = asNumber(maxMatch?.[1]) ?? 100;
  const headerIndex = rows.findIndex(row => row?.some(cell => squash(cell) === "반번호"));
  if (headerIndex < 0) throw new Error("수행평가의 '반/번호' 표를 찾지 못했습니다.");
  const header = rows[headerIndex];
  const classColumns = [];
  header.forEach((cell, column) => {
    if (column === 0) return;
    const n = asNumber(cell);
    if (n != null && n >= 1 && n <= 30 && Number.isInteger(n)) classColumns.push({ column, classNumber: n });
  });
  if (!classColumns.length) throw new Error("수행평가 반 정보를 읽지 못했습니다.");
  const grade = meta.grade;
  const scores = {};
  const classSet = new Set();
  let skipped = 0;
  for (let rowIndex = headerIndex + 1; rowIndex < rows.length; rowIndex += 1) {
    const row = rows[rowIndex] || [];
    const number = asNumber(row[0]);
    if (number == null || number < 1 || number > 99 || !Number.isInteger(number)) continue;
    classColumns.forEach(({ column, classNumber }) => {
      const raw = row[column];
      if (raw == null || text(raw) === "") return;
      const score = asNumber(raw);
      const sid = grade ? `${grade}${pad2(classNumber)}${pad2(number)}` : `${pad2(classNumber)}${pad2(number)}`;
      onCell?.(sid, rowIndex, column, score);
      if (score == null) { skipped += 1; return; }
      scores[sid] = { classNumber, number, score };
      classSet.add(classNumber);
    });
  }
  if (!Object.keys(scores).length) throw new Error("수행평가 학생 점수를 읽지 못했습니다.");
  return { byArea: true, fileName, year: meta.year ?? null, semester: meta.semester ?? null, grade: grade ?? null, subject: meta.subject || "과목 미상", area: { name, maxScore }, classes: [...classSet].sort((a, b) => a - b), scores, skipped };
}

// areaFiles(영역마다 하나)로 화면이 쓰는 수행평가 자료(areas·students)를 다시 만들어요.
export function buildAreaItem(base, areaFiles) {
  const areas = areaFiles.map((file, order) => ({ id: `area-${order}`, name: file.name, maxScore: file.maxScore, weight: file.weight ?? 0, order, fileName: file.fileName }));
  const students = {};
  const classSet = new Set();
  areaFiles.forEach((file, order) => {
    Object.entries(file.scores || {}).forEach(([sid, cell]) => {
      const student = students[sid] || (students[sid] = { sid, classNumber: cell.classNumber, number: cell.number, neisId: "", name: "", scores: Object.fromEntries(areas.map(area => [area.id, null])), total: null, note: "" });
      student.scores[`area-${order}`] = cell.score;
      classSet.add(cell.classNumber);
    });
  });
  Object.values(students).forEach(student => {
    const values = areas.map(area => student.scores[area.id]);
    student.total = values.every(value => value != null) ? +values.reduce((sum, value) => sum + value, 0).toFixed(2) : null;
  });
  return {
    id: `performance:${base.year || "year"}:${base.semester || "sem"}:${base.grade || "grade"}:${areaKey(base.subject)}:areas`,
    kind: "performance",
    byArea: true,
    fileName: areaFiles.map(file => file.fileName).filter(Boolean).join(", "),
    subject: base.subject,
    year: base.year,
    semester: base.semester,
    grade: base.grade,
    classes: [...classSet].sort((a, b) => a - b),
    areas,
    areaFiles,
    students,
    uploadedAt: new Date().toISOString(),
  };
}

// 이미 올린 영역 파일 묶음(existing, 없으면 null)에 새 영역 파일들을 넣어요.
// 같은 이름 영역은 바꿔 넣고, 새 영역은 예정 영역(planned) 순서가 있으면 그 자리, 없으면 뒤에 붙여요.
export function mergeAreaFiles(existing, incoming, planned = []) {
  const files = existing?.areaFiles ? syncAreaFiles(existing).areaFiles.map(file => ({ ...file })) : [];
  const base = existing || incoming[0];
  const results = [];
  const plannedIndex = name => planned.findIndex(plan => areaKey(plan.name) && areaKey(plan.name) === areaKey(name));
  incoming.forEach(item => {
    const key = areaKey(item.area.name);
    const at = files.findIndex(file => areaKey(file.name) === key);
    const plan = planned[plannedIndex(item.area.name)];
    const entry = { name: item.area.name, maxScore: item.area.maxScore, fileName: item.fileName, scores: item.scores, weight: at >= 0 ? files[at].weight : (plan ? Number(plan.weight) || 0 : 0) };
    if (at >= 0) {
      files[at] = entry;
      results.push({ type: "replaced", name: item.area.name, count: Object.keys(item.scores).length });
    } else {
      files.push(entry);
      results.push({ type: "added", name: item.area.name, count: Object.keys(item.scores).length });
    }
  });
  if (planned.length) {
    const rank = file => { const i = plannedIndex(file.name); return i < 0 ? planned.length + files.indexOf(file) : i; };
    files.sort((a, b) => rank(a) - rank(b));
  }
  // 예정 영역과 이름이 안 맞으면, 아직 비율이 0인 영역에 예정 영역의 비율을 순서대로 넘겨줘요.
  if (planned.length && files.every(file => plannedIndex(file.name) < 0)) {
    // 같은 자리의 예정 영역이 만점까지 같으면 그대로, 아니면 만점이 같은 예정 영역을 먼저 찾아 비율이 엇갈리지 않게 해요.
    const used = new Set();
    const same = (k, file) => !used.has(k) && Number(planned[k].maxScore) === Number(file.maxScore);
    files.forEach((file, index) => {
      if (file.weight) return;
      let k = planned[index] && same(index, file) ? index : planned.findIndex((_, j) => same(j, file));
      if (k < 0) k = planned[index] && !used.has(index) ? index : planned.findIndex((_, j) => !used.has(j));
      if (k >= 0) { used.add(k); file.weight = Number(planned[k].weight) || 0; }
    });
  }
  return { item: buildAreaItem(base, files), results };
}

export function removeAreaFile(item, areaId) {
  const index = item.areas.findIndex(area => area.id === areaId);
  if (index < 0) return item;
  const files = syncAreaFiles(item).areaFiles.filter((_, i) => i !== index);
  return files.length ? buildAreaItem(item, files) : null;
}

// 비율·순서 바꿀 때 areaFiles 쪽도 같이 맞춰요(화면은 areas를 고치므로).
export function syncAreaFiles(item) {
  if (!item?.byArea || !Array.isArray(item.areaFiles)) return item;
  const areaFiles = item.areaFiles.map((file, index) => ({ ...file, weight: item.areas[index]?.weight ?? file.weight }));
  return { ...item, areaFiles };
}

export function moveAreaFile(item, areaId, delta) {
  const index = item.areas.findIndex(area => area.id === areaId);
  const to = index + delta;
  if (index < 0 || to < 0 || to >= item.areaFiles.length) return item;
  const files = syncAreaFiles(item).areaFiles.slice();
  [files[index], files[to]] = [files[to], files[index]];
  return buildAreaItem(item, files);
}
