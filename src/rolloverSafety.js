import { activeBackupKey, schoolStorageKey, WORK_YEAR } from "./schoolYear.js";

// 학적 파일은 기존 명단 외의 수강·상담 자료까지 바꾸지 못한다. 명의가 바뀐
// 학번에 그 자료를 그대로 연결하지 않도록 학기별 기존 이름을 대조한다.
export function checkRosterNames(current={}, incoming={}) {
  const name=student=>String(student?.name ?? "").normalize("NFC").trim();
  for (const [sid,row] of Object.entries(incoming)) {
    if (Object.hasOwn(current,sid) && name(current[sid])!==name(row))
      throw new Error("같은 학번에 다른 이름이 등록되어 있습니다. 명단의 학년도와 학번을 확인하세요.");
  }
}

// 현재 명단이 비어 있어도 정상 백업으로 채울 수 있다. 반대로 빈 백업으로는
// 복원하지 않는다. 구버전 학기 표기는 실제 명단 화면이 읽는 이름으로 통일한다.
function inspectRoster(value, incoming) {
  const record = v => v !== null && typeof v === "object" && !Array.isArray(v);
  const numeric = (v,n) => v === n || (typeof v === "string" && /^\d+$/.test(v.trim()) && Number(v) === n);
  const invalid = () => { throw new Error("학생 명단의 학기·학번·이름과 반·번호를 확인해 주세요."); };
  if (!record(value)) invalid();
  const terms = {}, students = {};
  for (const [key,rows] of Object.entries(value)) {
    const match = /^([123])-(?:sem)?([12])$/.exec(key);
    if (!match || !record(rows)) invalid();
    const term = `${match[1]}-sem${match[2]}`;
    if (Object.hasOwn(terms,term) && JSON.stringify(terms[term]) !== JSON.stringify(rows)) invalid();
    terms[term] = rows;
    // 상담·성적에는 학기 구분 없이 학번으로만 연결되는 자료도 있다.
    checkRosterNames(students,rows);
    for (const [sid,row] of Object.entries(rows)) {
      const room=Number(sid.slice(1,3)), seat=Number(sid.slice(3));
      if (!/^[123]\d{4}$/.test(sid) || sid[0]!==match[1] || !room || room>30 || !seat ||
          !record(row) || typeof row.name!=="string" || !row.name.trim()) invalid();
      if (incoming && ((row.sid!=null && !numeric(row.sid,Number(sid))) ||
          (row.grade!=null && !numeric(row.grade,Number(sid[0]))) ||
          (row.class!=null && !numeric(row.class,room)) ||
          (row.number!=null && !numeric(row.number,seat)))) invalid();
      students[sid]=row;
    }
  }
  if (incoming && !Object.keys(students).length) throw new Error("비어 있는 학생 명단은 복원할 수 없습니다.");
  return {terms,students};
}

function rosterRestorePlan(original, incoming) {
  const current=inspectRoster(original ?? {},false), next=inspectRoster(incoming,true);
  checkRosterNames(current.students,next.students);
  const losses=[];
  for (const [term,rows] of Object.entries(current.terms)) {
    const previous=Object.keys(rows), after=next.terms[term] ?? {};
    const removed=previous.filter(sid=>!Object.hasOwn(after,sid)).length;
    if (removed) losses.push(`${term[0]}학년 ${term.at(-1)}학기 · ${previous.length}명 → ${Object.keys(after).length}명 (제외 ${removed}명)`);
  }
  return {roster:next.terms,losses};
}

// 대입 전형표와 자료 목록은 각각 전체본과 학년별 사본이 있다.
const admissionBase = key => /^(kd_grades_admission(?:_docs)?)(?:_grade_[123])?$/.exec(key)?.[1];
const splitKeys = base => [1,2,3].map(grade=>base+"_grade_"+grade);
export function restoreKeys(chosen) {
  const keys = new Set(chosen.map(row=>row.key));
  for (const key of chosen.map(row=>row.key)) {
    const base=admissionBase(key);
    if (base) [base,...splitKeys(base)].forEach(k=>keys.add(k));
  }
  return [...keys];
}
export const restoreNotice = chosen => chosen.some(row=>admissionBase(row.key))
  ? "전형표·대입 자료 목록은 선택한 범위에 맞춰 전체본과 학년별 사본을 함께 갱신합니다. 전체본을 선택하면 세 학년을 모두 되돌립니다.\n" : "";

// 한 학년만 선택한 경우 다른 학년은 현재 상태를 유지한다. 어떤 사본을 믿어야 할지
// 불명확한 경우, 일괄 복원에 함께 선택한 성적까지 쓰지 않는다.
function syncAdmissionCopies(restored,before) {
  const fail=()=>{throw new Error("대입 자료의 전체본과 학년별 사본을 대조할 수 없습니다. 원본을 확인하세요.");};
  const list = value => Array.isArray(value) ? value : fail();
  for (const base of new Set([...restored.keys()].map(admissionBase).filter(Boolean))) {
    const full=restored.has(base);
    const all=full ? list(restored.get(base)) : before[base]===undefined ? null : list(before[base]);
    const parts=splitKeys(base).map((key,i)=>{
      const grade=i+1;
      const select=item=>{
        if (!item || typeof item!=="object" || Array.isArray(item)) fail();
        const target=Number(item.targetGrade ?? 2);
        if (![1,2,3].includes(target)) fail();
        return target===grade;
      };
      const segment=all?.filter(select).map(row=>({...row,targetGrade:grade}));
      const selected=restored.has(key);
      const value=selected ? restored.get(key) : full ? undefined : before[key];
      if (value===undefined) return segment ?? [];
      const scoped=list(value).map(row=>{
        if (!row || typeof row!=="object" || Array.isArray(row) ||
            (row.targetGrade!=null && Number(row.targetGrade)!==grade)) fail();
        return {...row,targetGrade:grade};
      });
      if (segment && (full || !selected) && JSON.stringify(scoped)!==JSON.stringify(segment)) fail();
      return scoped;
    });
    restored.set(base,parts.flat());
    splitKeys(base).forEach((key,i)=>restored.set(key,parts[i]));
  }
}

// 전체 자료를 읽고 검사한 후에만 저장을 한 번 시도한다. 복원 도중 다른 교사의
// 변경까지 덮는 문제를 막기 위해 직전 사본과 트랜잭션에서 읽은 최신본도 비교한다.
export async function restoreSelection({ id, chosen, before, read, updateGroup, year = WORK_YEAR, confirmRosterLoss }) {
  if (!Array.isArray(chosen) || !chosen.length || new Set(chosen.map(r=>r.key)).size !== chosen.length
    || !chosen.every(row=>activeBackupKey(row.key,year))) throw new Error("선택한 자료의 학년도와 중복 여부를 확인하세요.");
  const values = new Map();
  const checks = new Map();
  for (const row of chosen) {
    const key = row.key;
    const restored = await read(id, row, checks);
    if (restored === undefined) throw new Error("복원할 자료를 모두 읽을 수 없습니다.");
    values.set(key,restored);
  }
  syncAdmissionCopies(values,before);
  const rosterKey=schoolStorageKey("kd_roster",year);
  if (values.has(rosterKey)) {
    const {roster,losses}=rosterRestorePlan(before[rosterKey],values.get(rosterKey));
    if (losses.length) {
      if (!confirmRosterLoss) throw new Error("복원 후 명단에서 빠지는 학생이 있습니다. 제외 인원을 확인해 주세요.");
      const prompt="복원하면 현재 명단에서 빠지는 학생이 있습니다.\n"+losses.join("\n")+"\n\n선택한 자료를 모두 복원할까요?";
      if (await confirmRosterLoss(prompt)!==true) return 0;
    }
    values.set(rosterKey,roster);
  }
  const changes=[];
  for (const [key,restored] of values) {
    const baseline = JSON.stringify(before[key]);
    changes.push({key, fallback:undefined, updater: current => {
      if (JSON.stringify(current) !== baseline)
        throw new Error("복원을 준비하는 동안 원본이 변경됐습니다. 최신 자료를 확인하고 다시 선택하세요.");
      return restored;
    }});
  }
  const result = await updateGroup(changes,{requireLoaded:true,backupBeforeRestore:true});
  if (result?.ok!==true || result.values?.length !== changes.length || changes.some((_,i)=>result.values[i]===undefined))
    throw new Error(result?.error || "복원 결과를 확인할 수 없습니다. 다시 시도하기 전에 새로고침해 주세요.");
  return chosen.length;
}

export function preventionSemester(date = new Date()) {
  const month = new Date(+date+9*3600000).getUTCMonth()+1;
  return month>=3 && month<=7 ? "1":"2";
}

const validDay = value => typeof value === "string" && /^\d{4}-\d\d-\d\d$/.test(value)
  && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0,10)===value;

// 이전 달력에서 올해와 겹치는 일정만 골라 미리보기한다. 이미 편집 중인 칸은 건드리지 않는다.
export function calendarCarry(prior, current, year = WORK_YEAR) {
  const from = `${year}-03-01`, until = `${year+1}-03-01`;
  const inYear = date => validDay(date) && date>=from && date<until;
  const events = [...current.events];
  const identity = e=>JSON.stringify([e.date,String(e.label||"").trim()]);
  const existing = new Set(events.map(identity));
  const ids = new Set(events.map(e=>e.id));
  let count = 0, skipped = 0;
  if (prior?.events!=null && !Array.isArray(prior.events)) throw new Error("전년도 학사일정 형식을 확인해 주세요.");
  for (const e of prior?.events || []) {
    if (!validDay(e?.date) || !String(e.label||"").trim() || (e.endDate && (!validDay(e.endDate)||e.endDate<e.date))) { skipped++; continue; }
    if (e.date>=until || (e.endDate || e.date)<from) continue;
    const name=identity(e);
    if (existing.has(name)) { skipped++; continue; }
    let id = e.id;
    let idx = events.length;
    while (!id || ids.has(id)) id=`carry-${year}-${idx++}`;
    events.push({...e,id}); ids.add(id); existing.add(name); count++;
  }
  const starts = {};
  for (const key of ["sem1Start","sem2Start"]) if (!current[key] && inYear(prior?.[key])) starts[key] = prior[key];
  return {events,count,skipped,starts};
}
