// 내신 성적 화면의 이름과 순위 계산. 화면 없이 확인할 수 있도록 값만 다룬다.
import { getSubjectGrade, normalizeCategory, subjectRawScore } from "./gradeEngine.js";

// key는 메뉴와 바로가기, screen은 화면 안에서 쓴다. 권한은 모두 '반별 성적' 하나를 따른다.
export const CLASS_SCREENS = [
  { key: "classTotal", screen: "total", label: "내신 총합 순위" },
  { key: "classSubject", screen: "subject", label: "과목별 순위" },
  { key: "classRooms", screen: "rooms", label: "반별 비교" },
  { key: "classGrades", screen: "sheet", label: "반 성적표" },
];
export const classScreenOf = key => CLASS_SCREENS.find(item => item.key === key) || null;
export const classScreenKey = screen => (CLASS_SCREENS.find(item => item.screen === screen) || CLASS_SCREENS[0]).key;

// 왼쪽 메뉴, 휴대폰 탭, 첫 화면이 같은 묶음을 쓴다.
export function groupTeacherTools(tools = []) {
  const rank = tools.filter(tool => tool.key === "gradeCompare" || classScreenOf(tool.key));
  const rest = tools.filter(tool => !rank.includes(tool));
  return [
    { key: "rank", label: "내신 성적", tools: rank },
    { key: "rest", label: rest.some(tool => tool.key === "class") ? (rest.length > 1 ? "모의고사·계정" : "담임반") : "모의고사", tools: rest },
  ].filter(group => group.tools.length);
}

// 화면에 적히는 소수 둘째 자리까지 같으면 같은 순위. 다음 순위는 동점자 수만큼 건너뛴다(1, 1, 3).
const shown = value => Math.round(Number(value) * 100 + 1e-6);
export function sharedRanks(items, valueOf, { desc = false, keyOf = item => item.sid } = {}) {
  const list = items.map(item => ({ key: keyOf(item), value: valueOf(item) }))
    .filter(item => item.value != null && Number.isFinite(Number(item.value)))
    .map(item => ({ ...item, value: desc ? -shown(item.value) : shown(item.value) }))
    .sort((a, b) => a.value - b.value);
  const ranks = new Map();
  let rank = 0;
  list.forEach((item, index) => {
    if (!index || item.value !== list[index - 1].value) rank = index + 1;
    ranks.set(item.key, rank);
  });
  return ranks;
}

export const meanOf = list => list.length ? list.reduce((sum, value) => sum + value, 0) / list.length : null;
const twoDigits = value => value == null ? null : shown(value) / 100;

const nameOf = subject => String(subject?.subject || "").trim();
const SUBJECT_ORDER = ["국어", "수학", "영어", "사회", "과학", "한국사"];
const orderOf = category => {
  const index = SUBJECT_ORDER.findIndex(name => String(category || "").includes(name));
  return index < 0 ? SUBJECT_ORDER.length : index;
};
const bySubject = (a, b) => orderOf(a.category) - orderOf(b.category) || b.n - a.n || a.name.localeCompare(b.name, "ko");

// 한 학기에 석차등급이 나온 과목(3명 이상). 국어, 수학, 영어 순으로 놓는다.
export function termSubjects(rows, termIndex) {
  const found = new Map();
  for (const row of rows) for (const subject of row.semesterSubjects?.[termIndex] || []) {
    const name = nameOf(subject);
    if (!name || getSubjectGrade(subject) == null) continue;
    if (!found.has(name)) found.set(name, { name, category: normalizeCategory(subject.category, subject.subject), n: 0 });
    found.get(name).n += 1;
  }
  return [...found.values()].filter(item => item.n >= 3).sort(bySubject);
}

const neisRank = record => {
  const rank = parseInt(String(record?.rank ?? "").trim(), 10);
  return Number.isFinite(rank) && rank > 0 ? rank : null;
};

// 과목 하나의 학생별 성적과 순위. 석차가 모두 있으면 그대로 쓰고, 없으면 등급과 원점수로 정한다.
export function subjectRanking(allRows, termIndex, name) {
  const items = [];
  for (const row of allRows) {
    const record = (row.semesterSubjects?.[termIndex] || []).find(subject => nameOf(subject) === name && getSubjectGrade(subject) != null);
    if (record) items.push({ sid: row.sid, classNumber: String(row.classNumber), record, grade: getSubjectGrade(record), score: subjectRawScore(record), order: neisRank(record) });
  }
  const official = items.length > 0 && items.every(item => item.order != null);
  const compare = (a, b) => official ? a.order - b.order : a.grade - b.grade || (Number.isFinite(b.score) ? b.score : -1) - (Number.isFinite(a.score) ? a.score : -1);
  const rankIn = list => {
    const sorted = list.slice().sort(compare);
    const ranks = new Map();
    let rank = 0;
    sorted.forEach((item, index) => {
      if (!index || compare(sorted[index - 1], item) !== 0) rank = index + 1;
      ranks.set(item.sid, rank);
    });
    return ranks;
  };
  const year = official ? new Map(items.map(item => [item.sid, item.order])) : rankIn(items);
  const room = new Map();
  const rooms = new Map();
  for (const item of items) rooms.set(item.classNumber, [...(rooms.get(item.classNumber) || []), item]);
  for (const list of rooms.values()) for (const [sid, rank] of rankIn(list)) room.set(sid, rank);
  return { bySid: new Map(items.map(item => [item.sid, item])), year, room };
}

const extremes = (values, highIsGood) => {
  const list = values.filter(value => value != null);
  if (list.length < 2) return {};
  const low = Math.min(...list), high = Math.max(...list);
  return low === high ? {} : highIsGood ? { best: high, worst: low } : { best: low, worst: high };
};

// 반을 줄로, 과목을 칸으로. 화면에 적히는 값으로 가장 좋은 반과 낮은 반을 고르므로 같은 숫자는 함께 표시된다.
function roomTable(classes, columns, highIsGood) {
  const done = columns.map(column => {
    const cells = Object.fromEntries(classes.map(no => [no, twoDigits(column.cells[no])]));
    return { ...column, all: twoDigits(column.all), cells, ...extremes(Object.values(cells), column.highIsGood ?? highIsGood) };
  });
  return { classes, columns: done };
}

export function roomSubjectTable({ rows, classes, termIndex, termKey, metric = "overall", within = null }) {
  const subjects = termSubjects(rows, termIndex).filter(item => !within || within.test(item.category));
  const inRoom = no => rows.filter(row => String(row.classNumber) === no);
  const termValue = row => (row.trendsBy?.[metric] || (metric === "overall" ? row.trend : null) || []).find(item => item.key === termKey)?.value ?? null;
  const known = list => list.filter(value => value != null);
  const gradeIn = (row, name) => getSubjectGrade((row.semesterSubjects?.[termIndex] || []).find(subject => nameOf(subject) === name && getSubjectGrade(subject) != null) || {});
  const column = (id, label, valueOf) => ({
    id, label, all: meanOf(known(rows.map(valueOf))),
    cells: Object.fromEntries(classes.map(no => [no, meanOf(known(inRoom(no).map(valueOf)))])),
    counts: Object.fromEntries(classes.map(no => [no, known(inRoom(no).map(valueOf)).length])),
  });
  return roomTable(classes, [column("mean", "학기 내신", termValue), ...subjects.map(item => column(item.name, item.name, row => gradeIn(row, item.name)))], false);
}

// 정기시험. 첫 칸은 응시한 과목 등급의 평균이고, 나머지는 원점수나 등급이다.
export function roomExamTable({ rows, classes, exam, useScore = false }) {
  const roomOf = new Map(rows.map(row => [String(row.sid), String(row.classNumber)]));
  const column = (id, label, values, highIsGood) => {
    const list = Object.entries(values).filter(([sid, value]) => roomOf.has(sid) && value != null);
    const pick = no => list.filter(([sid]) => roomOf.get(sid) === no).map(([, value]) => Number(value));
    return {
      id, label, highIsGood, all: meanOf(list.map(([, value]) => Number(value))),
      cells: Object.fromEntries(classes.map(no => [no, meanOf(pick(no))])),
      counts: Object.fromEntries(classes.map(no => [no, pick(no).length])),
    };
  };
  const averages = {};
  for (const row of rows) {
    const grades = exam.subjects.map(item => item.grades[row.sid]).filter(grade => grade != null);
    if (grades.length) averages[row.sid] = meanOf(grades);
  }
  return roomTable(classes, [column("mean", "평균 등급", averages, false),
    ...exam.subjects.map(item => column(item.subject, item.subject, useScore ? item.scores : item.grades, useScore))], false);
}

// 고른 칸을 기준으로 반을 세운다. 값이 없는 반은 맨 뒤에 둔다.
export function orderRooms(table, columnId) {
  const column = table.columns.find(item => item.id === columnId) || table.columns[0];
  if (!column) return { column: null, ranks: new Map(), order: table.classes };
  const ranks = sharedRanks(table.classes.map(no => ({ sid: no })), item => column.cells[item.sid], { desc: !!column.highIsGood });
  const order = table.classes.slice().sort((a, b) => (ranks.get(a) ?? Infinity) - (ranks.get(b) ?? Infinity) || Number(a) - Number(b));
  return { column, ranks, order };
}
