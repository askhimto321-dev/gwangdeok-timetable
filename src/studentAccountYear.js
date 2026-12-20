import { FIRST_YEAR, WORK_YEAR } from "./yearScope.js";

// 학생·교과부장 계정은 해마다 학번을 재사용할 수 있다. 교직원 계정에는 이 검사를 적용하지 않는다.
export function currentStudentAccount(entry, year = WORK_YEAR) {
  const id = String(entry?.id ?? "");
  if (!Number.isInteger(year) || year < FIRST_YEAR || !/^[123]\d{4}$/.test(id)) return false;
  const grade = Number(id[0]);
  if (entry.grade != null && entry.grade !== "" && Number(entry.grade) !== grade) return false;
  if (entry.entryYear == null || entry.entryYear === "") return year === FIRST_YEAR;
  return Number(entry.entryYear) === year - grade + 1;
}

// 비밀번호와 간편 로그인 연결은 역할과 학번으로 찾는다. 두 계정의 학번이 겹치면 둘 다 보류한다.
export function currentStudentAccounts(entries, year = WORK_YEAR) {
  if (!Array.isArray(entries)) return [];
  const seen = new Set(), duplicates = new Set();
  for (const entry of entries) {
    const id = String(entry?.id);
    if (seen.has(id)) duplicates.add(id);
    seen.add(id);
  }
  return entries.filter(e => currentStudentAccount(e, year) && !duplicates.has(String(e.id)));
}

export function visibleAccounts(accounts, year = WORK_YEAR) {
  return { ...accounts, students:currentStudentAccounts(accounts?.students, year),
    monitors:currentStudentAccounts(accounts?.monitors, year) };
}

// 반·번호로 봉사활동 등을 대조하므로 저장 직전의 해당 학년·학기 명단에서 확인한다.
export function assertVacantPosition(roster, sid, room, number) {
  const occupied = Object.entries(roster || {}).some(([id, row]) =>
    id !== String(sid) && Number(row?.class) === Number(room) && Number(row?.number) === Number(number));
  if (occupied) throw new Error(`${Number(room)}반 ${Number(number)}번에는 이미 다른 학생이 있습니다. 반과 번호를 확인하세요.`);
}

// 계정 화면이 열려 있는 사이 다른 교사가 수정한 명단을 옛 값으로 덮어쓰지 않는다.
export function placeStudent(all, scope, student, expected, room, number, year = WORK_YEAR) {
  const id = String(student?.id ?? "");
  if (!currentStudentAccount(student, year) || !/^[123]-sem[12]$/.test(scope) || id[0] !== scope[0])
    throw new Error("현재 학년도와 학년에 맞는 학생 계정을 선택하세요.");
  const latest = all?.[scope]?.[id];
  if (!!latest !== !!expected || latest?.name !== expected?.name ||
      latest?.class !== expected?.class || latest?.number !== expected?.number)
    throw new Error("이 학생의 명단이 변경되었습니다. 새로고침 후 다시 확인하세요.");
  const name = value => String(value || "").normalize("NFC").trim();
  if (!name(student.name) || (latest?.name && name(latest.name) !== name(student.name)))
    throw new Error("학생 이름이 계정과 명단에서 다릅니다. 학번과 이름을 확인하세요.");
  assertVacantPosition(all?.[scope], id, room, number);
  return { ...all, [scope]: { ...all?.[scope],
    [id]: { ...latest, name: latest?.name || student.name, class:room, number } } };
}
