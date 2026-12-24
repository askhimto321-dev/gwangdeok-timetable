import { isHashedPw } from "./accountSecret.js";
import { gradeHeadGrade, staffRoleOf } from "./staffPermissions.js";

export const staffLabels = { teacher:"선생님", departments:"부서", admin:"관리자", teacherPending:"승인 대기" };
export const roleLabels = { homeroom:"학급담임", gradeHead:"학년부장", other:"교과담임" };

export function subjectNames(item) {
  return Array.from(new Set((item.assignments || []).map(a => a.subject?.trim()).filter(Boolean)));
}

export function accessGrades(item, field) {
  if (staffRoleOf(item)==="gradeHead") return [gradeHeadGrade(item)].filter(Boolean);
  if (staffRoleOf(item)==="homeroom") return [String(item.roleGrade || "2")];
  return ["1","2","3"].filter(g => (item[field] || []).map(String).includes(g));
}

// 화면용 명단. 전용 계정의 편집 인덱스는 그대로 두고 교사 겸임 행은 뒤에 붙인다.
// 같은 아이디가 양쪽에 남아 있으면 로그인 때와 같이 전용 계정의 메뉴를 우선한다.
export function adminDirectory({admin=[],teacher=[]}={}) {
  const teachers = new Map(teacher.map(t=>[String(t.id),t]));
  const rows = admin.map(a=>({
    id:a.id, name:(a.id && teachers.get(String(a.id))?.name) || a.name || "",
    permissions:a.permissions || [],
  }));
  const ids = new Set(rows.map(row=>String(row.id)));
  teacher.forEach((t,teacherIndex)=>{
    const id = String(t.id ?? "");
    if (!id.trim() || !Array.isArray(t.adminPermissions) || ids.has(id)) return;
    rows.push({id, name:t.name || "", permissions:t.adminPermissions, teacherIndex});
    ids.add(id);
  });
  return rows;
}

// 원본 위치를 보존해야 검색·정렬 중에도 선택한 계정에 입력한다.
export function staffRows(items, { query="", role="", grade="", kind="teacher" } = {}) {
  const words = query.toLowerCase().trim().split(/\s+/);
  return items.map((item,index) => ({ item,index })).filter(({item}) => {
    const key = staffRoleOf(item);
    if (kind === "teacher") {
      if (role === "admin" ? !Array.isArray(item.adminPermissions) : role && role !== key) return false;
      if (grade && !["gradeAccessGrades","timetableAccessGrades"].some(k => accessGrades(item,k).includes(grade))) return false;
    }
    const scope = key === "homeroom" ? [item.roleGrade+"학년", item.homeroomClass && item.homeroomClass+"반", item.roleGrade+"-"+item.homeroomClass] : [];
    const haystack = (kind==="admin" ? [item.name,item.id,item.teacherIndex!=null?"교사 겸임":"전용"] :
      [item.name,item.id,roleLabels[key],...scope,...subjectNames(item)]).filter(Boolean).join(" ").toLowerCase();
    return words.every(word => haystack.includes(word));
  });
}

// 비어 있는 행을 저장 과정에서 조용히 누락하거나, 같은 ID를 뒤의 행으로 덮어쓰지 않는다.
export function invalidStaffRow(drafts, originals = {}) {
  for (const kind of ["teacher","departments","admin"]) {
    const ids = new Set();
    for (const [index,item] of drafts[kind].entries()) {
      const id = String(item.id ?? "").trim();
      const original = originals[kind]?.[index];
      const needsPassword = original && original.id !== id && (original.pw === item.pw || isHashedPw(item.pw));
      const message = !id ? "아이디를 입력해 주세요." : ids.has(id) ? "같은 목록에 이미 있는 아이디입니다."
        : needsPassword ? "아이디를 바꾸려면 새 비밀번호를 입력해 주세요."
        : !item.pw ? "비밀번호를 입력해 주세요." : "";
      if (message) return {kind,index,message};
      ids.add(id);
    }
  }
  return null;
}
