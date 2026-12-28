import { useSyncExternalStore } from "react";
import { conversionDetails } from "./susiNaviData.js";
import { validGrade } from "./admissionMetrics.js";

export const CONVERSION_GROUPS = ["전교과", "국수영사과", "국수영과", "국수영사"];
const KEY = "kd_susi_navi_conversion_pref_v1";

function normalize(value) {
  return {
    method: value?.method === "legacy" ? "legacy" : "statistical",
    group: CONVERSION_GROUPS.includes(value?.group) ? value.group : "전교과",
  };
}

function readPreference() {
  try {
    return normalize(JSON.parse(window.localStorage.getItem(KEY)));
  } catch {
    return normalize(null);
  }
}

// 요약, 관심 대학, 지원 카드와 NAVI에서 선택만 공유한다. 개별 학생의 모의 입력은 제외한다.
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
