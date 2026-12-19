import { assertGradeYear } from "./gradeYear.js";

// 이동수업 명단과 시간표의 미리보기 및 저장 직전 검증. 실제 학기 데이터는 변경하지 않는다.
const days = [..."월화수목금"];
const text = value => String(value ?? "").trim();
const lesson = value => text(value) === "-" ? "" : text(value);
const rowsOf = (XLSX, wb, title) => XLSX.utils.sheet_to_json(wb.Sheets[title], { header: 1, defval: null });
export const validRoom = room => /^\d{1,2}$/.test(text(room)) && Number(room) >= 1 && Number(room) <= 30;
const hasLesson = grid => days.some(day => grid?.[day]?.some(lesson));

// 학년도를 덧붙인 시트도 대상에 포함한다. 표지·안내 시트에 적힌 다른 연도는 검사하지 않는다.
const sheetLabel = (title, workYear) => workYear == null ? title :
  title.replace(/^\s*\(?20\d{2}\s*학\s*년\s*도\)?[\s_-]*/, "").replace(/[\s_-]*\(?20\d{2}\s*학\s*년\s*도\)?\s*$/, "");

export function parseTimetableWorkbook(XLSX, wb, workYear) {
  const grids = {}, skipped = [], seen = new Set();
  for (const title of wb.SheetNames) {
    const match = sheetLabel(title,workYear).match(/^\s*(\d+)\s*(?:반)?\s*$/);
    if (!match) continue;
    if (workYear != null) assertGradeYear(title,workYear);
    const room = String(Number(match[1]));
    if (!validRoom(match[1]) || seen.has(room)) throw new Error(`${title} 시트의 반 번호가 잘못되었거나 중복됩니다. 1~30반을 확인하세요.`);
    seen.add(room);
    const rows = rowsOf(XLSX, wb, title);
    if (!rows.some(row => row.some(text))) { skipped.push(room); continue; }
    const header = rows.findIndex(row => days.every((day, i) => text(row[i+1]).replace(/요일$/, "") === day) && /^교시(?:\s*[/·]\s*요일)?$/.test(text(row[0])));
    if (header < 0) throw new Error(`${room}반 머리글을 확인하세요. 교시, 월, 화, 수, 목, 금 순서입니다.`);
    if (workYear != null) assertGradeYear(rows.slice(0, header + 1).flat().join(" "),workYear);
    if (!rows.slice(header + 1).some(row => row.slice(1, 6).some(lesson))) {
      skipped.push(room);
      continue;
    }
    const grid = Object.fromEntries(days.map(day => [day, Array(7).fill(null)]));
    for (let i = 0; i < 7; i++) {
      const row = rows[header + i + 1];
      if (text(row?.[0]).replace(/\s*교시$/, "") !== String(i + 1)) throw new Error(`${room}반 ${i + 1}교시 행을 확인하세요. 1~7교시가 순서대로 필요합니다.`);
      days.forEach((day, j) => { grid[day][i] = lesson(row[j+1]) || null; });
    }
    if (hasLesson(grid)) grids[room] = grid;
    else skipped.push(room);
  }
  if (!Object.keys(grids).length) throw new Error(skipped.length ? "빈 시간표는 반영할 수 없습니다." : "시트 이름에 반 번호를 입력하세요.");
  return { grids, skipped };
}

export function timetableChanges(current, incoming) {
  const changes = [], grids = {};
  for (const [room, grid] of Object.entries(incoming || {})) {
    if (!validRoom(room) || String(Number(room)) !== room) return { error: "1~30 사이의 반 번호를 확인하세요." };
    if (!days.every(day => Array.isArray(grid?.[day]) && grid[day].length === 7) || !hasLesson(grid)) {
      return { error: `${room}반 시간표가 비어 있거나 형식이 잘못되었습니다. 월~금 1~7교시를 확인하세요.` };
    }
    grids[room] = Object.fromEntries(days.map(day => [day, grid[day].map(value => lesson(value) || null)]));
    let added = 0, removed = 0, changed = 0;
    days.forEach(day => grid[day].forEach((value, i) => {
      const before = lesson(current?.[room]?.[day]?.[i]), after = lesson(value);
      if (before === after) return;
      if (!before) added++;
      else if (!after) removed++;
      else changed++;
    }));
    changes.push(`${room}반  추가 ${added} · 변경 ${changed} · 삭제 ${removed}칸`);
  }
  return changes.length ? { grids, summary: changes.join("\n") } : { error: "반영할 시간표가 없습니다." };
}

// 공식 양식은 한 시트에 수강 건별로, 기존 출석부는 과목명_N반_그룹 시트별로 들어온다.
export function parseMoveRoster(XLSX, wb, grade, workYear) {
  const groups = new Map(), people = new Map(), assigned = new Set();
  for (const title of wb.SheetNames) {
    const label = sheetLabel(title,workYear);
    const legacy = label.match(/^(.+)_(\d+)반_(.+)$/);
    if (!legacy && label.trim() !== "학생 명단") continue;
    if (workYear != null) assertGradeYear(title,workYear);
    const rows = rowsOf(XLSX, wb, title);
    const hi = rows.findIndex(row => row.some(cell => text(cell).replace(/\s/g, "") === "학번"));
    if (workYear != null) assertGradeYear(rows.slice(0, hi + 1).flat().join(" "),workYear);
    const headers = (rows[hi] || []).map(cell => text(cell).replace(/\s/g, ""));
    const column = (...names) => headers.findIndex(h => names.includes(h));
    const sidCol = column("학번"), nameCol = column("이름", "성명"), classCol = column("원소속반", "반"), numCol = column("번호");
    const subjectCol = column("과목"), groupCol = column("분반"), hostCol = column("개설반");
    const official = !legacy || [subjectCol, groupCol, hostCol].every(i => i >= 0);
    if ([sidCol, nameCol, classCol, numCol, ...(official ? [subjectCol, groupCol, hostCol] : [])].some(i => i < 0)) {
      throw new Error(`${title} 시트의 머리글을 확인하세요. 학번·이름(성명)·원소속반(반)·번호${official ? "·과목·분반·개설반" : ""}가 필요합니다.`);
    }
    let count = 0;
    for (let i = hi + 1; i < rows.length; i++) {
      const row = rows[i];
      if (!row.some(text)) continue;
      const line = `${title} ${i + 1}행`;
      const sid = text(row[sidCol]), name = text(row[nameCol]).normalize("NFC"), cls = text(row[classCol]), number = text(row[numCol]);
      const subject = text(official ? row[subjectCol] : legacy[1]);
      const group = text(official ? row[groupCol] : legacy[3]).toUpperCase();
      const host = text(official ? row[hostCol] : legacy[2]);
      if (!/^\d{5}$/.test(sid) || sid[0] !== String(grade) || !validRoom(cls) || !/^\d{1,2}$/.test(number) || !+number ||
          Number(sid.slice(1,3)) !== +cls || Number(sid.slice(3)) !== +number || !name) {
        throw new Error(`${line}의 ${grade}학년 학번(5자리)·이름·반·번호를 확인하세요.`);
      }
      if (!subject || !group || !validRoom(host)) throw new Error(`${line}의 과목·분반·개설반을 확인하세요.`);
      if (legacy && official && (subject !== text(legacy[1]) || +host !== +legacy[2] || group !== text(legacy[3]).toUpperCase())) {
        throw new Error(`${line}의 과목·분반·개설반이 시트 이름과 다릅니다.`);
      }
      const assignment = JSON.stringify([sid, group]);
      if ((people.has(sid) && people.get(sid) !== name) || assigned.has(assignment)) throw new Error(`${line}의 학번·이름 또는 분반이 중복됩니다.`);
      assigned.add(assignment);
      people.set(sid, name);
      const key = JSON.stringify([subject, +host, group]);
      if (!groups.has(key)) groups.set(key, { subject, host: +host, group, letter: group[0], students: [] });
      const student = { sid, name, class: +cls, number: +number };
      const gender = text(row[column("성별")]);
      if (gender) student.gender = gender;
      groups.get(key).students.push(student);
      count++;
    }
    if (!count) throw new Error(`${title} 시트에 학생이 없습니다. 빈 명단은 반영할 수 없습니다.`);
  }
  if (!groups.size) throw new Error("‘학생 명단’ 또는 ‘과목명_N반_그룹’ 시트를 확인하세요.");
  return Array.from(groups.values());
}

const sameCourse = (a, b) => a.subject === b.subject && a.group === b.group && Number(a.hostClass) === Number(b.hostClass);
const courseCount = data => Object.values(data).reduce((n, courses) => n + courses.length, 0);
export function rosterPreview(sheets, selected, roster, enrollments, replace) {
  const nr = replace ? {} : { ...roster }, ne = replace ? {} : { ...enrollments };
  const incoming = new Set(), changed = new Set();
  let sheetCount = 0, error = "";
  for (const { letter, students, subject, group, host } of sheets) {
    if (!selected.has(letter)) continue;
    sheetCount++;
    for (const { sid, ...student } of students) {
      const prev = roster[sid];
      if (prev && text(prev.name).normalize("NFC") !== student.name) {
        error = "같은 학번의 기존 이름과 새 이름이 다릅니다. 두 명단의 학년도와 학생 정보를 확인하세요.";
        continue;
      }
      const course = { subject, group, hostClass: host };
      const existing = ne[sid] || [];
      if (prev && (+prev.class !== student.class || +prev.number !== student.number ||
        (student.gender && prev.gender && student.gender !== prev.gender))) changed.add(sid);
      if (!replace && !error && (changed.has(sid) || existing.some(c => c.group === group && !sameCourse(c, course)))) {
        error = `${sid}번의 기존 학생 정보 또는 ${group}그룹 수강 정보가 다릅니다. 파일과 기존 명단을 확인하세요.`;
      }
      incoming.add(sid);
      nr[sid] = !replace && prev ? prev : { ...(nr[sid] || prev), ...student };
      if (!existing.some(c => sameCourse(c, course))) ne[sid] = [...existing, course];
    }
  }
  if (!incoming.size && !error) error = "반영할 학생이 있는 그룹을 선택하세요.";
  const removed = Object.keys(roster).filter(sid => !nr[sid]).length;
  const added = [...incoming].filter(sid => !roster[sid]).length;
  const dropped = replace ? Object.entries(enrollments).reduce((n,[sid, courses]) => n + courses.filter(c => !ne[sid]?.some(next => sameCourse(c, next))).length, 0) : 0;
  const summary = `학생 ${Object.keys(roster).length}명 → ${Object.keys(nr).length}명 (신규 ${added}명 · 변경 ${changed.size}명 · 제외 ${removed}명)\n수강 ${courseCount(enrollments)}건 → ${courseCount(ne)}건 (제외 ${dropped}건)`;
  return { nr, ne, sheetCount, incoming: incoming.size, summary, error };
}
