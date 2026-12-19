import { driveRows, prepareDriveRestore } from "../../src/driveRestore.js";
import { restoreKeys } from "../../src/rolloverSafety.js";
import { schoolStorageKey, schoolYearAt } from "../../src/schoolYear.js";

const check = ok => { if (!ok) throw new Error(); };

// 실제 복원에서 허용하는 학기 이름 통일과 학년별 정렬·표기만 별도로 센다.
// 나머지 필드는 배열 순서와 중첩 값까지 모두 같아야 한다.
function normalized(key, source, saved, year) {
  if (key === schoolStorageKey("kd_roster",year)) {
    const terms = Object.create(null);
    for (const [term,rows] of Object.entries(source)) {
      const name = term.replace(/^([123])-([12])$/,"$1-sem$2");
      if (Object.hasOwn(terms,name) && JSON.stringify(terms[name]) !== JSON.stringify(rows)) return false;
      terms[name] = rows;
    }
    return JSON.stringify(terms) === saved;
  }
  const group = /^kd_grades_admission(?:_docs)?(?:_grade_([123]))?$/.exec(key);
  if (!group || !Array.isArray(source)) return false;
  const grades = [[],[],[]];
  for (const row of source) {
    const grade = Number(row.targetGrade ?? group[1] ?? 2);
    if (![1,2,3].includes(grade)) return false;
    grades[grade-1].push({...row,targetGrade:grade});
  }
  return JSON.stringify(grades.flat()) === saved;
}

// 실제 복원 계획에 빈 메모리 저장소만 연결한다. 요청마다 분리하며 사본 역시 전송하지 않는다.
async function inspect(bundle) {
  const result = {passed:false,total:0,restored:0,identical:0,normalized:0,different:0,missing:0,
    empty:0,linked:0,repeated:0,safety:0,issue:""};
  const memory = new Map();
  try {
    const year = schoolYearAt();
    const rows = driveRows(bundle,year);
    const chosen = rows.filter(row => !row.empty);
    const keys = chosen.map(row => row.key);
    const affected = new Set(restoreKeys(chosen));
    result.total = rows.length;
    result.empty = rows.length - keys.length;
    if (!keys.length) return {...result,issue:"복원할 자료가 모두 비어 있습니다."};

    const read = key => memory.has(key) ? JSON.parse(memory.get(key)) : undefined;
    async function apply() {
      const plan = await prepareDriveRestore({
        bundle, keys, year, read,
        inventory:() => ({current:true,keys:[...memory.keys()]}),
      });
      check(!plan.missing.length && plan.comparison.length === affected.size);
      let copied = false, committed = false;
      const count = await plan.restore({
        confirm:() => true,
        download:copy => {
          check(!copied && copy.year === year && copy.before === bundle.snapId &&
            Object.keys(copy.data).length === memory.size);
          for (const [key,value] of memory) check(JSON.stringify(copy.data[key]) === value);
          if (memory.size) result.safety = keys.length;
          copied = true;
        },
        updateGroup:(changes,options) => {
          check(copied && !committed && options.requireLoaded && options.backupBeforeRestore);
          const staged = new Map();
          const values = changes.map(({key,updater}) => {
            check(affected.has(key) && !staged.has(key));
            const value = updater(read(key));
            check(value !== undefined);
            staged.set(key,JSON.stringify(value));
            return value;
          });
          check(staged.size === affected.size);
          for (const [key,value] of staged) memory.set(key,value);
          committed = true;
          return {ok:true,values};
        },
      });
      check(committed && count === keys.length);
      return count;
    }

    result.restored = await apply();
    result.linked = memory.size - keys.length;
    for (const key of keys) {
      const saved = memory.get(key);
      const source = bundle.data[key];
      if (saved === undefined) result.missing++;
      else if (JSON.stringify(source) === saved) result.identical++;
      else if (normalized(key,source,saved,year)) result.normalized++;
      else result.different++;
    }
    if (result.different || result.missing)
      return {...result,issue:"임시 복원 결과에 누락되거나 달라진 자료가 있습니다."};

    const first = new Map(memory);
    await apply();
    result.repeated = keys.filter(key => first.get(key) === memory.get(key)).length;
    for (const [key,value] of first) check(memory.get(key) === value);
    check(result.repeated === keys.length && result.safety === keys.length);
    if (result.empty) result.issue = "값이 비어 있는 자료는 복원 대상에서 제외했습니다.";
    else result.passed = true;
  } catch (error) {
    // 예외에는 백업 본문이 포함될 수 있으므로 고정 문구만 돌려준다.
    if (result.restored) result.issue = "반복 복원 또는 복원 직전 사본 대조를 마치지 못했습니다.";
    else if (/대입 자료/.test(error?.message)) result.issue = "대입 자료 전체본과 학년별 사본을 대조할 수 없습니다.";
    else if (/학생 명단|학번/.test(error?.message)) result.issue = "학생 명단의 학기 또는 학번 정보가 복원 기준과 맞지 않습니다.";
    else result.issue = "백업 형식과 복원 조건을 확인하지 못했습니다.";
  } finally {
    memory.clear();
  }
  return result;
}

export async function verifyRestore(bundle) {
  const report = await inspect(bundle);
  // 전체 복원이 중단된 경우만 관련 자료끼리 따로 재검사한다. 전체 통과 판정은 바꾸지 않는다.
  if (report.restored || !report.total || report.total === report.empty) return report;
  const groups = new Map();
  for (const [key,value] of Object.entries(bundle.data)) {
    if (value == null) continue;
    const group = key === schoolStorageKey("kd_roster",bundle.year) ? "학생 명단" :
      /^kd_grades_admission_docs(?:_grade_[123])?$/.test(key) ? "대입 자료 목록" :
      /^kd_grades_admission(?:_grade_[123])?$/.test(key) ? "대입 전형표" : "그 밖의 자료";
    if (!groups.has(group)) groups.set(group,[]);
    groups.get(group).push([key,value]);
  }
  if (groups.size < 2) return report;
  let verified = 0;
  const failed = [];
  for (const [name,entries] of groups) {
    const retry = await inspect({...bundle,data:Object.fromEntries(entries),count:entries.length});
    if (retry.passed) verified += retry.restored;
    else failed.push(name);
  }
  if (failed.length) report.issue += ` 별도 검사에서 ${verified}개가 통과했습니다. 확인할 범위는 ${failed.join(", ")}입니다.`;
  return report;
}
