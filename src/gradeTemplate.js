// 홈페이지에서 내려받는 행 단위 양식. 열 순서가 바뀌어도 열 이름으로 읽고,
// 모호한 값은 원본 행 번호를 알려 준 뒤 반영 전에 중단한다.
export const headerKey = value => String(value ?? "").normalize("NFKC").replace(/\s+/g, "");
export const hasCell = value => value != null && String(value).trim() !== "";
export function templateColumns(header, required) {
  const columns = new Map();
  header.forEach((cell, index) => {
    const key = headerKey(cell);
    if (!key) return;
    if (columns.has(key)) throw new Error(`중복된 열이 있습니다. ${key}`);
    columns.set(key, index);
  });
  for (const key of required) {
    if (!columns.has(key)) throw new Error(`양식의 '${key}' 열을 확인해 주세요.`);
  }
  return columns;
}

export function templateStudent(read, line) {
  const sid = String(read("학번") ?? read("신학번") ?? "").trim().replace(/\.0+$/, "");
  if (!/^[123]\d{4}$/.test(sid)) throw new Error(`${line}행의 학번을 다섯 자리로 입력해 주세요.`);
  const grade = Number(sid[0]), group = Number(sid.slice(1,3)), number = Number(sid.slice(3));
  if (!group || !number || (hasCell(read("반")) && Number(read("반")) !== group)
    || (hasCell(read("번호")) && Number(read("번호")) !== number)) {
    throw new Error(`${line}행의 학번과 반·번호가 일치하지 않습니다.`);
  }
  return { sid, grade, group, number };
}

export function templateNumber(value, line, column, min, max, integer = false) {
  if (!hasCell(value) || String(value).trim() === "-") return null;
  const n = Number(value);
  if (!/^\d+(?:\.\d+)?$/.test(String(value).trim()) || n < min || n > max || (integer && !Number.isInteger(n))) {
    throw new Error(`${line}행의 '${column}' 값을 확인해 주세요. (${min}~${max})`);
  }
  return n;
}

// 예전 양식에서 사용한 단일 '수능최저' 열. 복합 조건을 일부만 해석하지 않는다.
export function parseCombinedMinimum(value, line) {
  const text = headerKey(value);
  if (!text || /^(?:수능최저|최저)?(?:없음|미적용|해당없음|-)$/.test(text)) {
    return { requiredSubjectCount: null, requiredSum: text ? "없음" : null };
  }
  const match = /^([1-6])(?:개)?(?:영역|과목)?(?:등급)?합(?:계)?(\d{1,2})(?:이내)?$/.exec(text);
  if (!match || +match[2] < +match[1] || +match[2] > 9 * +match[1]) {
    throw new Error(`${line}행의 수능최저를 '2합 6' 또는 '없음'으로 입력하거나 과목 수와 합을 별도 열로 입력해 주세요.`);
  }
  return { requiredSubjectCount: Number(match[1]), requiredSum: Number(match[2]) };
}
