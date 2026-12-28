import { useSyncExternalStore } from "react";
import { conversionDetails } from "./susiNaviData.js";
import { validGrade } from "./admissionMetrics.js";

export const CONVERSION_GROUPS = ["전교과", "국수영사과", "국수영과", "국수영사"];
const KEY = "kd_susi_navi_conversion_pref_v2";
const OLD_KEY = "kd_susi_navi_conversion_pref_v1";
export const DEFAULT_CONVERSION_METHOD = "statistical";

function normalize(value) {
  return {
    method: value?.method === "legacy" ? "legacy" : DEFAULT_CONVERSION_METHOD,
    group: CONVERSION_GROUPS.includes(value?.group) ? value.group : "전교과",
  };
}

// v1에는 사용자가 고르지 않은 기존 환산도 자동 저장됐다. v2는 직접 선택할 때만 쓴다.
export function readPreference() {
  try {
    const saved = window.localStorage.getItem(KEY);
    if (saved != null) return normalize(JSON.parse(saved));
    const previous = JSON.parse(window.localStorage.getItem(OLD_KEY));
    return normalize(previous?.method === "statistical" ? previous : null);
  } catch {
    return normalize(null);
  }
}

// 성적 비교, 상담, NAVI와 대입 결과에서 환산 설정만 공유한다. 개별 학생의 모의 입력은 제외한다.
let current = readPreference();
const listeners = new Set();
function notify(next) {
  current = next;
  listeners.forEach(fn => fn());
}
function onStorage(event) {
  if (event.key === KEY || event.key === null) notify(readPreference());
}
function subscribe(fn) {
  if (!listeners.size) window.addEventListener("storage", onStorage);
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
    if (!listeners.size) window.removeEventListener("storage", onStorage);
  };
}
const snapshot = () => current;

export function useConversionPreference() {
  return useSyncExternalStore(subscribe, snapshot, snapshot);
}

export function selectConversion(method, group = current.group) {
  const next = normalize({ method, group });
  try {
    window.localStorage.setItem(KEY, JSON.stringify(next));
  } catch { /* 저장소가 차단되어도 열린 화면에는 같은 기준을 적용한다. */ }
  notify(next);
}

export function counselRawGrade(student, { method, group }) {
  if (student?.gradeSystem === 9) return null;
  const value = method === "statistical" && group !== "전교과"
    ? student?.grade5ByGroup?.[group]
    : student?.grade5ByGroup?.전교과 ?? student?.grade5;
  const grade = validGrade(value);
  return grade != null && grade <= 5 ? grade : null;
}

export function counselGrade(data, student, preference) {
  if (student?.gradeSystem === 9) {
    const raw = validGrade(student.grade9);
    return { method:"native", group:"전교과", value:raw, raw, range:"" };
  }
  const { method, group } = preference;
  const raw = counselRawGrade(student, preference);
  const result = conversionDetails(data, method, group, raw);
  return { method, group, raw, value:result?.value ?? null, range:result?.range || "" };
}

// 비교용 9등급만 바꾼다. 원등급, 순위와 학기별 추이는 원자료를 유지한다.
export function statisticalComparisonRow(row, data, metrics) {
  if (row.gradeSystem !== 5) return row;
  const convert = (group, raw) => conversionDetails(data, "statistical", group, raw)?.value ?? null;
  const result = { ...row, latestConverted:convert("전교과", row.latestPrimary) };
  for (const [key, group] of metrics) {
    const item = row[key];
    result[key] = { ...item, converted:convert(group, item.primary), statistical:true };
  }
  return result;
}
