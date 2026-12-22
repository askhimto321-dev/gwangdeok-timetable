// 운영일은 추가학습 차시 번호에 맞춘다. 예방지도 출석부나 나이스 원본에는 쓰지 않는다.
const isDate = value => typeof value === "string" && /^\d{4}-\d\d-\d\d$/.test(value)
  && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
export const planDates = shared => Array.isArray(shared?.sessionDates)
  ? shared.sessionDates.map(value => isDate(value) ? value : "") : [];

export function weekdayDates(start, perDay, count, off = new Set()) {
  if (!isDate(start) || !Number.isInteger(perDay) || perDay < 1 || perDay > 12) return [];
  const day = new Date(start), dates = [];
  // 연도 경계에서 학사일정에 빠지기 쉬운 휴일은 공통으로 제외한다.
  for (let i = 0; i < 366 && dates.length < count; i++, day.setUTCDate(day.getUTCDate() + 1)) {
    const iso = day.toISOString().slice(0, 10);
    if ([0, 6].includes(day.getUTCDay()) || off.has(iso) || /-(?:12-25|01-01)$/.test(iso)) continue;
    for (let j = 0; j < perDay && dates.length < count; j++) dates.push(iso);
  }
  return dates.length === count && dates.every(isDate) ? dates : [];
}

export const fillPlanDates = (rows, dates) => rows.map((row, i) =>
  !String(row.date ?? "").trim() && isDate(dates[i]) ? { ...row, date: dates[i] } : row);

const schedule = plan => JSON.stringify(plan ? [plan.credit, plan.rows?.map(r => [r.method, r.date || ""])] : null);

// 공통 날짜와 대상 차시를 저장 직전에 대조한다. 다른 창에서 고친 학습 내용·교사는 최신 값으로 유지한다.
export function dateChange({ all, plans, dates, forAll, by }) {
  const template = dates.slice();
  while (template.length && !template.at(-1)) template.pop();
  if (template.some(d => d && !isDate(d))) return { error: "운영일을 확인하세요." };
  const prev = planDates(all.__shared);
  const defaultsChanged = forAll && JSON.stringify(prev) !== JSON.stringify(template);
  let count = 0, kept = 0, affected = 0;
  const targets = [];
  for (const [name, plan] of Object.entries(plans)) {
    // 새 계획의 공통 날짜는 기본값이다. 변경 시 별도 과목 문서를 만들지 않는다.
    const stored = all[name];
    const virtual = forAll && !stored;
    let filled = 0;
    (stored?.rows || plan.rows).forEach((row, i) => {
      if (!template[i]) return;
      if (virtual) {
        if (prev[i] !== template[i]) filled++;
      } else if (String(row.date ?? "").trim()) kept++;
      else filled++;
    });
    if (filled) {
      count += filled;
      affected++;
      targets.push([name, plan]);
    }
  }
  const apply = current => {
    const latest = planDates(current.__shared);
    if (JSON.stringify(latest) !== JSON.stringify(prev)) throw new Error("다른 창에서 공통 날짜를 수정했습니다. 최신 일정으로 다시 확인하세요.");
    const next = { ...current };
    if (defaultsChanged) next.__shared = { ...current.__shared, sessionDates: template };
    const stamp = { updatedAt: new Date().toISOString(), updatedBy: by };
    for (const [name, plan] of targets) {
      const saved = current[name];
      if (schedule(saved) !== schedule(all[name])) throw new Error(`${name} 계획서의 일정이 바뀌었습니다. 최신 일정으로 다시 확인하세요.`);
      if (forAll && !saved) continue;
      const source = saved || plan;
      next[name] = { ...source, rows: fillPlanDates(source.rows || plan.rows, template), ...stamp };
    }
    return next;
  };
  return { count, kept, affected, defaultsChanged, enabled: count > 0 || defaultsChanged, apply };
}
