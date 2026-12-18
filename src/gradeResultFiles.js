// 학년도 끝자리를 학년으로 오인하지 않도록 "학년도"를 분리해서 읽는다.
export function readGradeTerm(head, selected) {
  const year = Number(head.match(/(20\d{2})\s*학년도/)?.[1]);
  const semester = Number(head.match(/(?:^|\D)([12])\s*학기/)?.[1]);
  const grade = Number(head.match(/(?:^|\D)([123])\s*학년(?!도)/)?.[1]);
  return { year: year || selected.year, semester: semester || selected.semester, grade: grade || selected.grade };
}

export function uploadTermIssue(files, selected) {
  const item = files.find(file => ["year", "semester", "grade"].some(key => Number(file[key]) !== Number(selected[key])));
  if (!item) return "";
  const label = term => `${term.year}학년도 ${term.grade}학년 ${term.semester}학기`;
  return `${item.fileName}은(는) ${label(item)} 자료입니다. 현재 작업은 ${label(selected)}입니다. 이번에 선택한 파일은 등록하지 않았습니다. 학년도·학년·학기를 확인한 뒤 다시 올려 주세요.`;
}

// 화면에 표시하는 순서만 바꾸며, 전체 응시자 기준으로 계산한 석차·등급은 유지한다.
const token = value => String(value ?? "").toLowerCase().replace(/[^0-9a-z가-힣]+/gi, "");
export function selectResultRows(rows, { search, classFilter, gradeFilter, minimumFilter, activeView, rowSort }) {
  const query = token(search);
  const minimum = activeView === "minimum";
  const filter = minimum ? minimumFilter : gradeFilter;
  if (search.trim() && !query) return [];
  if (!query && classFilter === "all" && filter === "all" && rowSort === "rank") return rows;
  const selected = rows.filter(row => {
    if (classFilter !== "all" && String(row.classNumber) !== classFilter) return false;
    if (filter !== "all" && (minimum ? row.minimumStatus : String(row.grade || "")) !== filter) return false;
    return !query || token(row.sid).includes(query) || token(row.name).includes(query) || token(row.neisId).includes(query);
  });
  if (rowSort === "sid") selected.sort((a,b) => String(a.sid).localeCompare(String(b.sid)));
  if (rowSort === "class") selected.sort((a,b) => (Number(a.classNumber) || 99) - (Number(b.classNumber) || 99) || (Number(a.number) || 99) - (Number(b.number) || 99));
  return selected;
}

export function resultFileName({ year, semester, grade, subject, title, scope, count }) {
  const safe = text => String(text).replace(/[\\/:*?"<>|\u0000-\u001f]+/g, "-").trim().replace(/\s+/g, " ").slice(0, 30);
  return `${year}학년도_${grade}학년_${semester}학기_${safe(subject || "과목")}_${safe(title)}_${safe(scope)}_${count}명.xlsx`;
}
