import { headerKey, hasCell, templateColumns, templateStudent, templateNumber } from "./gradeTemplate.js";

// 모의고사 원점수 파일 읽기 + 등급컷으로 등급 매기기 (순수 함수, node 테스트용)
// 지원 형식
//  A) 원점수 원본(교육청 성적 처리 파일): 학년·반·번호·이름 + 국어점수·수학점수·영어점수·한국사점수
//     + [선택과목, 탐구1점수] [선택과목, 탐구2점수] … + 총점·학급석차·석차
//  B) 예전 양식: 학번(또는 신학번) + 과목명(원점수 구간 · 등급 구간)
export const MOCK_SUBJECTS = ["국어", "수학", "영어", "한국사", "통합사회", "통합과학"];
// 회차(학년-월): 고1·2 3·6·9·10·11월, 고3 3·5·6·7·9·10월 — 순서는 시간순(최근 회차 찾기에 씀)
export const MOCK_MONTH_KEYS = ["1-3", "1-6", "1-9", "1-10", "1-11", "2-3", "2-6", "2-9", "2-10", "2-11", "3-3", "3-5", "3-6", "3-7", "3-9", "3-10"];
export const MOCK_MONTH_LABELS = Object.fromEntries(MOCK_MONTH_KEYS.map(key => { const [g, m] = key.split("-"); return [key, `${g}학년 ${m}월`]; }));

// 절대평가 과목 기본 등급컷(1~8등급 최저 점수)
export const ABSOLUTE_CUTS = { 영어: [90, 80, 70, 60, 50, 40, 30, 20], 한국사: [40, 35, 30, 25, 20, 15, 10, 5] };
// 상대평가 9등급 누적 비율(%)
const STANINE = [4, 11, 23, 40, 60, 77, 89, 96];

const clean = value => String(value ?? "").replace(/\s+/g, "").trim();
const numberOf = value => { if (value === null || value === undefined || value === "") return null; const n = Number(String(value).trim()); return Number.isFinite(n) ? n : null; };
// 탐구 선택과목 이름 → KDTIME 과목
function inquirySubject(name) {
  const n = clean(name);
  if (!n) return "";
  if (/^사회탐구$|^통합사회$|^사회$/.test(n)) return "통합사회";
  if (/^과학탐구$|^통합과학$|^과학$/.test(n)) return "통합과학";
  return n;
}

export function detectMockFormat(rows) {
  for (let r = 0; r < Math.min(rows.length, 6); r += 1) {
    const header = (rows[r] || []).map(clean);
    if (header.some(h => /^(신)?학번$/.test(h)) && MOCK_SUBJECTS.some(s => header.includes(s + "등급"))) {
      return { format: "graded", headerRow: r };
    }
    if (header.includes("반") && header.includes("번호") && header.some(h => /^국어(점수|원점수)?$/.test(h))) return { format: "raw", headerRow: r };
    if (header.some(h => /^(신)?학번$/.test(h))) return { format: "legacy", headerRow: r };
  }
  return { format: "", headerRow: 0 };
}

// '국어 등급'과 '국어 원점수'는 별개의 측정값이다. 입력한 등급에 학교 추정 컷을 적용하지 않는다.
export function parseGradedMock(rows, start = 0) {
  const header = rows[start];
  const columns = templateColumns(header, [header.map(headerKey).includes("학번") ? "학번" : "신학번"]);
  const metrics = mockMetricReader(header);
  const students = {};
  let schoolGrade;
  for (let r = start + 1; r < rows.length; r++) {
    const row = rows[r];
    if (!row?.some(hasCell)) continue;
    const read = key => row[columns.get(key)];
    const line = r + 1;
    const { sid, grade: year } = templateStudent(read, line);
    schoolGrade ??= year;
    if (year !== schoolGrade) throw new Error(`${line}행에 다른 학년의 학번이 있습니다. 입학연도별로 분리해 주세요.`);
    if (students[sid]) throw new Error(`${line}행의 모의고사 학번이 중복되었습니다.`);
    const result = {};
    const scores = {};
    for (const subject of MOCK_SUBJECTS) {
      const grade = templateNumber(read(subject+"등급"), line, subject+" 등급", 1, 9, true);
      const score = templateNumber(read(subject+"원점수") ?? read(subject+"점수"), line, subject+" 원점수", 0, 100);
      if (grade != null) result[subject] = grade;
      if (score != null) scores[subject] = score;
    }
    if (!Object.keys(result).length && !Object.keys(scores).length) throw new Error(`${line}행에 등급 또는 원점수를 입력해 주세요.`);
    if (Object.keys(scores).length) result._scores = scores;
    const total = templateNumber(read("총점") ?? read("합계"), line, "총점", 0, 600);
    if (total != null) result._total = total;
    students[sid] = { ...result, ...metrics(row) };
  }
  return students;
}

// 명시된 열만 사용한다. 학교 석차나 원점수로 전국 백분위·표준점수를 추정하지 않는다.
export function mockMetricReader(header) {
  const keys = new Map();
  header.forEach((cell,index) => {
    const match = /^(국어|수학|통합사회|통합과학)(백분위|표준점수)$/.exec(clean(cell));
    if (!match) return;
    const [key,subject,metric] = match;
    // Duplicate headers are ambiguous.
    keys.set(key,keys.has(key) ? null : {index,subject,percentile:metric==="백분위"});
  });
  return row => {
    const result = {};
    for (const col of keys.values()) {
      if (!col) continue;
      const raw = row[col.index];
      if (typeof raw !== "number" && !/^\d+(?:\.\d+)?$/.test(String(raw ?? "").trim())) continue;
      const value = Number(raw);
      if (!Number.isFinite(value) || value < 0 || value > (col.percentile ? 100 : 200)) continue;
      const field = col.percentile ? "_percentiles" : "_standardScores";
      (result[field] ||= {})[col.subject] = value;
    }
    return result;
  };
}

// A) 원점수 원본 → { students: { 학번: { _scores, _total, _rank } }, count, subjects, maxScores }
export function parseRawMock(rows, { grade = "" } = {}) {
  const { headerRow } = detectMockFormat(rows);
  const header = (rows[headerRow] || []).map(clean);
  const col = re => header.findIndex(h => re.test(h));
  const gradeCol = col(/^학년$/), classCol = col(/^반$/), numCol = col(/^번호$/);
  const totalCol = col(/^(총점|합계)$/), rankCol = col(/^석차/);
  const readMetrics = mockMetricReader(header);
  const direct = [];
  header.forEach((h, i) => {
    const m = /^(국어|수학|영어|한국사|통합사회|통합과학)(점수|원점수)?$/.exec(h);
    if (m) direct.push([m[1], i]);
  });
  // 탐구: "탐구1점수" 등 점수 칸 바로 앞의 "선택과목" 칸이 과목 이름
  const inquiry = [];
  header.forEach((h, i) => { if (/^탐구\d점수$/.test(h)) inquiry.push({ scoreCol: i, nameCol: header[i - 1] === "선택과목" ? i - 1 : -1 }); });
  const students = {};
  const absent = [];
  const seen = new Set();
  const subjects = new Set();
  const maxScores = {};
  for (let r = headerRow + 1; r < rows.length; r += 1) {
    const row = rows[r] || [];
    const ban = numberOf(row[classCol]), num = numberOf(row[numCol]);
    const g = numberOf(row[gradeCol]) ?? numberOf(grade);
    if (!ban || !num || !g) continue;
    const sid = `${g}${String(ban).padStart(2, "0")}${String(num).padStart(2, "0")}`;
    if (seen.has(sid)) throw new Error(`${r+1}행의 모의고사 학번이 중복되었습니다.`);
    seen.add(sid);
    const scores = {};
    direct.forEach(([subject, i]) => { const v = numberOf(row[i]); if (v != null) scores[subject] = v; });
    inquiry.forEach(({ scoreCol, nameCol }, k) => {
      const v = numberOf(row[scoreCol]);
      if (v == null) return;
      const subject = inquirySubject(nameCol >= 0 ? row[nameCol] : "") || (k === 0 ? "통합사회" : "통합과학");
      scores[subject] = v;
    });
    if (!Object.keys(scores).length) { absent.push(sid); continue; } // 미응시(점수 칸이 모두 비어 있음)
    Object.entries(scores).forEach(([subject, v]) => { subjects.add(subject); maxScores[subject] = Math.max(maxScores[subject] || 0, v); });
    const total = numberOf(row[totalCol]);
    const rank = numberOf(row[rankCol]);
    students[sid] = { ...readMetrics(row), _scores: scores, _total: total ?? Object.values(scores).reduce((a, b) => a + b, 0), ...(rank != null ? { _rank: rank } : {}) };
  }
  return { students, absent, count: Object.keys(students).length, subjects: MOCK_SUBJECTS.filter(s => subjects.has(s)).concat([...subjects].filter(s => !MOCK_SUBJECTS.includes(s))), maxScores };
}

// 학교 안 점수 분포로 9등급 컷 추정(동점은 위 등급으로)
export function estimateCuts(students, subject) {
  const list = Object.values(students || {}).map(st => st?._scores?.[subject]).filter(v => Number.isFinite(v)).sort((a, b) => b - a);
  if (!list.length) return null;
  return STANINE.map(p => { const idx = Math.min(list.length - 1, Math.max(0, Math.ceil(list.length * p / 100) - 1)); return list[idx]; });
}
// 기본 컷: 영어·한국사 = 절대평가, 나머지 = 학교 분포 추정
export function defaultCuts(students, subjects) {
  const cuts = {}, kinds = {};
  subjects.filter(s => MOCK_SUBJECTS.includes(s)).forEach(subject => {
    if (ABSOLUTE_CUTS[subject]) { cuts[subject] = ABSOLUTE_CUTS[subject].slice(); kinds[subject] = "absolute"; return; }
    const est = estimateCuts(students, subject);
    if (est) { cuts[subject] = est; kinds[subject] = "estimated"; }
  });
  return { cuts, kinds };
}
export function gradeFor(score, cuts) {
  if (!Number.isFinite(score) || !Array.isArray(cuts)) return null;
  for (let i = 0; i < 8; i += 1) { const c = Number(cuts[i]); if (Number.isFinite(c) && score >= c) return i + 1; }
  return 9;
}
// 원점수 + 등급컷 → 학생마다 과목 등급(기존 화면이 읽는 형식: students[학번][과목] = 등급)
export function applyCuts(students, cuts) {
  const out = {};
  Object.entries(students || {}).forEach(([sid, st]) => {
    const next = { ...st };
    // 원점수가 없는 과목은 등록된 등급을 유지한다.
    Object.entries(st?._scores || {}).forEach(([subject, score]) => {
      if (!MOCK_SUBJECTS.includes(subject) || !cuts?.[subject]) return;
      const g = gradeFor(score, cuts[subject]);
      if (g) next[subject] = g;
    });
    out[sid] = next;
  });
  return out;
}
// 과목별 등급 인원
export function gradeCounts(students, cuts, subject) {
  const counts = Array(9).fill(0);
  Object.values(students || {}).forEach(st => { const g = gradeFor(st?._scores?.[subject], cuts?.[subject]); if (g) counts[g - 1] += 1; });
  return counts;
}

// 등급 9개를 4구간으로 묶어 보여 줄 때 씁니다(1–2 / 3–4 / 5–6 / 7–9).
export const MOCK_BANDS = [
  { key: "b1", label: "1–2등급", from: 1, to: 2 },
  { key: "b2", label: "3–4등급", from: 3, to: 4 },
  { key: "b3", label: "5–6등급", from: 5, to: 6 },
  { key: "b4", label: "7–9등급", from: 7, to: 9 },
];
export function bandCounts(counts = []) {
  return MOCK_BANDS.map(band => counts.slice(band.from - 1, band.to).reduce((sum, n) => sum + (Number(n) || 0), 0));
}

// 최근(기본 7일 안) 새로 저장된 모의고사 회차 하나. 선생님 알림 팝업에 씁니다.
export function latestMockUpload(mockData, now = Date.now(), days = 7) {
  let best = null;
  Object.entries(mockData || {}).forEach(([dataKey, rec]) => {
    const at = Date.parse(rec?.updatedAt || "");
    const key = String(dataKey).split(":")[1] || "";
    if (!Number.isFinite(at) || !MOCK_MONTH_LABELS[key] || now - at > days * 86400000 || at > now + 60000) return;
    const count = Object.keys(rec?.students || {}).length;
    if (!count) return;
    if (!best || at > best.at) best = { dataKey, key, at, count, label: MOCK_MONTH_LABELS[key], entryYear: Number(rec?.entryYear) || Number(String(dataKey).split(":")[0]) || 0 };
  });
  return best;
}
