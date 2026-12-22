import { doneNow, schoolYearOf, monthRank, SCHOOL_MONTHS, taskStoreKey } from "./handover.js";

// ‘중순’, ‘매주’, 기간 표시는 일자로 추측하지 않는다. 명시한 학년도와 월이 맞는 날짜만 강조한다.
export function stepTiming(step, now = new Date()) {
  const month = Number(step?.month);
  if (!Number.isInteger(month) || month < 1 || month > 12 || doneNow(step, schoolYearOf(now))) return "";
  const year = schoolYearOf(now) + (month < 3 ? 1 : 0);
  const value = String(step.when || "").trim();
  const simple = value.match(/^(\d{1,2})\s*일?$/);
  const date = value.match(/^(?:(\d{4})[./-])?(\d{1,2})(?:[./-]|월\s*)(\d{1,2})[.일]?$/);
  if (!simple && (!date || (date[1] && Number(date[1]) !== year) || Number(date[2]) !== month)) return "";
  const day = Number(simple ? simple[1] : date[3]);
  if (day < 1 || day > new Date(year, month, 0).getDate()) return "";
  const delta = Date.UTC(year, month - 1, day) - Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  return delta < 0 ? "지남" : delta === 0 ? "오늘" : delta === 86400000 ? "내일" : "";
}

const searchText = value => String(value || "").normalize("NFKC").toLowerCase().replace(/\s+/g, "");
const matchesRole = (role, q) => searchText(role.title).includes(q) || searchText(role.ownerName).includes(q);
const matchesDuty = (duty, q) => searchText(duty.text).includes(q) ||
  (q === "따체" && searchText(duty.text).includes("따라체험")) ||
  duty.editors?.some(e => searchText(e.name).includes(q));

export function filterRoles(roles, myId, mineOnly, query = "") {
  if (mineOnly && !myId) return [];
  const q = searchText(query);
  return roles.flatMap(role => {
    const matchAll = !q || matchesRole(role, q);
    // 공동 편집자로 지정된 업무만 가져오고, 같은 담당의 다른 업무는 제외한다.
    const duties = role.duties.filter(duty =>
      (!mineOnly || role.ownerId === myId || duty.editors?.some(e => e.id === myId)) &&
      (matchAll || matchesDuty(duty, q)));
    return duties.length || (!mineOnly && matchAll) ? [{ ...role, duties }] : [];
  });
}

export function boardUnits(roles, active) {
  const groups = new Map();
  for (const role of roles) {
    for (const duty of role.duties) {
      const key = taskStoreKey(duty);
      const member = { duty, role };
      if (!groups.has(key)) groups.set(key, { key, ...member, members: [] });
      const unit = groups.get(key);
      unit.members.push(member);
      if (duty.id === active) Object.assign(unit, member);
    }
  }
  return [...groups.values()];
}

// 공동 업무는 담당자마다 한 번씩 보이되 원래 구성원·저장 키는 그대로 둔다.
export function boardPeople(units, myId) {
  const people = new Map();
  for (const { key, members } of units) {
    const add = (id, name) => {
      const value = id ? "owner:" + id : "unassigned";
      if (!people.has(value)) people.set(value, { value, name: name || "담당 미정", mine: !!id && id === myId, keys: new Set() });
      people.get(value).keys.add(key);
    };
    for (const { role, duty } of members) {
      add(role.ownerId, role.ownerName);
      for (const editor of duty.editors || []) if (editor.id) add(editor.id, editor.name);
    }
  }
  return [...people.values()].sort((a, b) => Number(b.mine) - Number(a.mine) ||
    Number(a.value === "unassigned") - Number(b.value === "unassigned") || a.name.localeCompare(b.name, "ko"));
}

export function personUnits(units, person, active) {
  if (!person) return units;
  return units.flatMap(unit => {
    const owner = unit.members.find(({ role }) =>
      person === (role.ownerId ? "owner:" + role.ownerId : "unassigned"));
    const member = owner || unit.members.find(({ duty }) =>
      duty.editors?.some(e => "owner:" + e.id === person));
    if (!member) return [];
    // 분담 카드에서 같은 업무의 다른 담당을 열어도 해당 문서와 선택 행을 일치시킨다.
    return [unit.duty.id === active ? unit : { ...unit, ...member }];
  });
}

// 개인별 보기는 기존과 같이 ‘함께’ 단계를 포함한다. 전체 진행률에서는 한 번만 센다.
export function stepsForPerson(steps, who) {
  if (!who) return steps;
  return steps.filter(s => who === "none" ? !s.who : s.who === who || s.who === "all");
}

export function boardCounts(units, tasks) {
  const counts = Object.fromEntries([0, ...SCHOOL_MONTHS].map(m => [m, 0]));
  counts[-1] = units.length;
  for (const { key } of units) {
    const months = new Set(tasks?.get(key)?.steps.map(s => s.month || 0));
    for (const m of months) if (m === 0 || SCHOOL_MONTHS.includes(m)) counts[m]++;
  }
  return counts;
}

// 주차와 기간은 시작 주 기준으로 목록의 순서만 정한다. 예정일·기한 판정에는 쓰지 않는다.
function weekRank(text) {
  const match = text.match(/^(?:\d{1,2}\s*월\s*)?([1-5])\s*(?:(?:주차?)?\s*[~～–-]\s*[1-5]\s*)?주차?$/);
  return match ? 1 + (Number(match[1]) - 1) * 7 : 99;
}

function stepOrder(step) {
  const text = String(step.when || "").trim();
  const day = Number(text.match(/(?:^|\D)(\d{1,2})\s*일/)?.[1] ||
    text.match(/^(?:\d{4}[./-])?\d{1,2}[./-](\d{1,2})(?!\d)/)?.[1] ||
    text.match(/^\d{1,2}$/)?.[0]);
  const order = day >= 1 && day <= 31 ? day : /초|상순/.test(text) ? 1 :
    /중순|중$/.test(text) ? 15 : /말|하순/.test(text) ? 31 : weekRank(text);
  return monthRank(step.month) * 100 + order;
}

const statusOrder = { todo: 0, done: 1, written: 2, blank: 3, error: 4 };
export function boardRows(units, tasks, month, query = "", status = "") {
  const q = searchText(query);
  const rows = [];
  for (const unit of units) {
    const task = tasks?.get(unit.key);
    const steps = (task?.steps || []).filter(s => month === -1 || (s.month || 0) === month);
    if (month !== -1 && !steps.length) continue;
    if (q && !unit.members.some(({ role, duty }) => matchesRole(role, q) || matchesDuty(duty, q))
      && !steps.some(s => searchText(s.title).includes(q))) continue;
    steps.sort((a, b) => stepOrder(a) - stepOrder(b));
    const pending = steps.filter(s => !doneNow(s));
    const written = task && (task.files.length || task.links.length || task.comments?.length ||
      [task.summary, task.must, task.changes].some(text => String(text || "").trim()));
    const state = !task ? "error" : pending.length ? "todo" : steps.length ? "done" : written ? "written" : "blank";
    if (status && status !== state) continue;
    const next = pending[0] || steps.at(-1) || null;
    rows.push({ ...unit, steps, done: steps.length - pending.length, status: state, next });
  }
  return rows.sort((a, b) => statusOrder[a.status] - statusOrder[b.status] ||
    (a.next && b.next ? stepOrder(a.next) - stepOrder(b.next) : 0));
}

// 보기 전환이나 검색은 저장된 단계의 순서와 소속을 바꾸지 않는다.
export function findSteps(steps, { query = "", pending = false, whoLabel = () => "" } = {}) {
  const q = searchText(query);
  return steps.filter(s => (!pending || !doneNow(s)) && (!q ||
    [s.title, s.detail, s.caution, s.result, s.when, whoLabel(s.who),
      ...s.links.flatMap(l => [l.label, l.url]), ...s.files.flatMap(f => [f.label, f.fileName])]
      .some(value => searchText(value).includes(q))
  )).sort((a, b) => stepOrder(a) - stepOrder(b));
}

// 공동 업무를 두 번 합산하지 않도록, 담당별 보드에는 따로 한 번만 놓는다.
// 공동 작성자가 바뀌어 담당 정보가 사라져도 기존 단계를 숨기지 않는다.
export function stepLanes(steps, people, soloLabel = "", who = "") {
  const lanes = new Map(people.map(person => [person.id, { ...person, steps: [] }]));
  const solo = !people.length && soloLabel;
  for (const step of steps) {
    const id = step.who;
    if (!lanes.has(id)) {
      const label = id === "all" ? "함께" : id ? "담당 확인 필요" : solo || "담당 미정";
      lanes.set(id, { id, label, steps: [] });
    }
    lanes.get(id).steps.push(step);
  }
  return [...lanes.values()].filter(lane => !who || lane.steps.length || lane.id === who);
}

export function stepPeriods(steps) {
  const periods = new Map();
  for (const step of steps) {
    const month = step.month ? step.month + "월" : "시기 미정";
    const when = String(step.when || "").trim();
    const key = [month, when].join("/");
    if (!periods.has(key)) periods.set(key, { key, label: [month, when].filter(Boolean).join(" "), steps: [] });
    periods.get(key).steps.push(step);
  }
  return [...periods.values()];
}
