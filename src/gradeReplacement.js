import { sameValue } from "./sharedSave.js";
import { legacyFor } from "./gradeCohorts.js";
import { FIRST_YEAR, WORK_YEAR } from "./yearScope.js";

const changed = () => new Error("미리보기 후 해당 성적이 바뀌었습니다. 새로고침한 뒤 파일을 다시 선택해 주세요.");

// 인원 차이만 보면 전출·전입이 같은 수인 경우를 놓친다. 해당 학기·회차에서 빠지는 학번을 직접 센다.
export function gradeImpact(before = {}, incoming = {}) {
  const old = Object.keys(before ?? {}), added = Object.keys(incoming);
  const missing = old.filter(sid => !Object.hasOwn(incoming, sid)).length;
  return { before:old.length, after:added.length, missing, added:added.length-old.length+missing };
}

const hasValue = value => value != null && !["","-"].includes(String(value).trim());
const record = value => value && typeof value === "object" && !Array.isArray(value);
const normalizedName = text => String(text ?? "").normalize("NFC").trim();
const subjectKey = row => normalizedName(row?.subject).replace(/\s+/g,"");
const lostFields = (a,b) => Object.keys(a || {}).filter(k=>hasValue(a[k]) && !hasValue(b?.[k])).length;
function results(row) {
  const {credit,raw,score,achievement,grade,grade5,rank,classSize,subjectAverage} = row;
  return {credit,raw,score,achievement,grade:grade ?? grade5,rank,classSize,subjectAverage};
}

// 한 번에 올린 두 양식이 겹칠 때는 더 자세한 일람표만 우선한다. 충돌을 파일 순서로 결정하지 않는다.
export function assertReportOverlap(sheet, reports) {
  if (!sheet) return;
  for (const [sid,report] of Object.entries(reports)) {
    const row=sheet[sid];
    if (!row) continue;
    const subjects=new Map(report.subjects.map(item=>[subjectKey(item),item]));
    const differs=row.subjects.some(item=>{
      const match=subjects.get(subjectKey(item));
      if (!match) return true;
      const current=results(match);
      return Object.entries(results(item)).some(([key,value])=>hasValue(value) && String(value)!==String(current[key]));
    });
    if (normalizedName(row.name)!==normalizedName(report.name) || differs) {
      throw new Error("같은 학번의 이름 또는 성적이 학기 성적 시트와 반별 일람표에서 다릅니다. 두 자료를 확인해 주세요.");
    }
  }
}

// 같은 학번이 남아 있어도 과목이나 일부 열만 빠질 수 있다. 0점도 입력된 값이다.
function checkReplacement(before,next,semester) {
  let subjects=0, fields=0;
  for (const [sid,student] of Object.entries(next.students)) {
    const old=before?.students[sid];
    if (!record(student) || (Object.hasOwn(before?.students || {},sid) && !record(old))) {
      throw new Error("학생별 성적 형식을 확인해 주세요.");
    }
    if (student===old) continue;
    if (semester) {
      if ((hasValue(student.class) && +student.class!==+sid.slice(1,3)) ||
          (hasValue(student.number) && +student.number!==+sid.slice(3))) {
        throw new Error("성적 파일의 학번과 반·번호가 일치하지 않습니다.");
      }
      if (hasValue(old?.name) && normalizedName(old.name)!==normalizedName(student.name)) {
        throw new Error("같은 학번의 기존 이름과 새 이름이 다릅니다. 원본 명단과 학년도를 확인해 주세요.");
      }
      const current = new Map();
      for (const row of student.subjects || []) {
        const key = subjectKey(row);
        if (!key || current.has(key)) throw new Error("같은 학생의 과목명이 비었거나 중복되었습니다.");
        current.set(key,row);
      }
      for (const row of old?.subjects || []) {
        const incoming = current.get(subjectKey(row));
        if (incoming) fields += lostFields(results(row),results(incoming));
        else subjects++;
      }
    } else if (old) {
      // 등급·총점·석차 및 과목별 원점수·표준점수·백분위
      for (const [key,value] of Object.entries(old)) {
        fields += record(value) ? lostFields(value,student[key]) : Number(hasValue(value) && !hasValue(student[key]));
      }
    }
  }
  const losses = [];
  if (subjects) losses.push(`과목 ${subjects}건 제외`);
  if (fields) losses.push(`성적 항목 ${fields}개 삭제`);
  if (!semester && lostFields(before?.cuts,next.cuts)) losses.push("기존 등급컷 누락");
  if (!semester && before?.absent?.some(id=>!next.absent?.includes(id) && !next.students[id])) losses.push("기존 미응시 기록 누락");
  return losses;
}

// 미리보기와 저장이 같은 자료를 대상으로 하도록 교체할 학기·회차만 고정한다.
// 같은 학기의 변경은 거절하고, 다른 회차와 다른 입학생에 대한 동시 수정은 남긴다.
export function gradeUploadPlan(base, changes, workYear = WORK_YEAR) {
  const warnings = [];
  let destructive = false;
  const targets = [];
  const patch = {};
  for (const field of ["semesterData","mockData"]) {
    const source = base[field] || {};
    const entries = Object.entries(changes[field] || {}).map(([key,next]) => {
      const [year,term] = key.split(":");
      const visible = data => Object.hasOwn(data, key) ? data[key] : (workYear === FIRST_YEAR ? legacyFor(data, Number(year), term) : null);
      const before = visible(source);
      if (Object.hasOwn(source,key) || before != null) {
        if (!before?.students || typeof before.students !== "object" || Array.isArray(before.students) ||
            (before.entryYear != null && Number(before.entryYear) !== Number(year))) {
          throw new Error("기존 성적의 입학연도와 학생 목록을 확인할 수 없어 교체를 중단했습니다.");
        }
      }
      if (!record(next?.students) || !Object.keys(next.students).length ||
          (next.entryYear != null && Number(next.entryYear)!==Number(year))) {
        throw new Error("새로 등록할 성적의 입학연도와 학생 목록을 확인해 주세요.");
      }
      const [g,t] = term.split("-");
      const semester = field === "semesterData";
      const label = semester ? g+"학년 "+t+"학기" : g+"학년 "+t+"월 모의고사";
      const impact = gradeImpact(before?.students, next.students);
      const details = checkReplacement(before,next,semester);
      if (impact.missing) details.unshift(`기존 ${impact.before}명 → 반영 후 ${impact.after}명 · 기존 학생 ${impact.missing}명 제외`);
      if (details.length) destructive = true;
      if (changes.unmarked?.has(key)) details.push("학년도 미표기");
      if (details.length) warnings.push(year+"년 입학생 · "+label+" · "+details.join(" · "));
      return { key, before, visible, next };
    });
    if (!entries.length) continue;
    const update = (latest = {}) => {
      const result = { ...latest };
      for (const {key, before, visible, next} of entries) {
        if (sameValue(latest[key], next)) continue;
        if (!sameValue(source[key], latest[key]) || !sameValue(before, visible(latest))) throw changed();
        result[key] = next;
      }
      return result;
    };
    patch[field] = update;
    targets.push(current => update(current[field] || {}));
  }
  if (changes.unmarked?.size) warnings.unshift(`학년도 표시가 없는 자료가 있습니다. ${workYear}학년도 학번인지 확인하세요.`);
  if (changes.admissionRows && !sameValue(changes.admissionRows,base.admissionRows)) {
    patch.admissionRows = changes.admissionRows;
    targets.push(current => {
      if (!sameValue(base.admissionRows,current.admissionRows) && !sameValue(changes.admissionRows,current.admissionRows)) {
        throw new Error("미리보기 후 대입 전형표가 바뀌었습니다. 파일을 다시 선택해 주세요.");
      }
    });
  }
  return {
    warnings, destructive,
    approvedPatch(current, approve, summary) {
      for (const check of targets) check(current);
      const messages = [summary,...warnings].filter(Boolean);
      const question = destructive ? "위 자료가 빠집니다. 해당 학기·회차를 전체 교체할까요?" : "확인한 내용을 반영할까요?";
      if (messages.length && !approve(messages.join("\n")+"\n\n"+question)) return null;
      return patch;
    },
  };
}
