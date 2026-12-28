import { readStorage } from "./storage.js";
import { validGrade } from "./admissionMetrics.js";

const STORAGE_KEY = "kd_susi_navi_beta_v1";
const SCHEMA_VERSION = 1;

let betaCache = null;
let betaCachePromise = null;

function nearestConversion(conversions, target) {
  if (!Array.isArray(conversions) || !conversions.length) return null;
  let low = 0;
  let high = conversions.length - 1;
  while (low <= high) {
    const mid = Math.floor((low + high) / 2);
    const value = validGrade(conversions[mid]?.[0]);
    if (value == null || value > 5) return null;
    if (value === target) return conversions[mid];
    if (value < target) low = mid + 1;
    else high = mid - 1;
  }
  const left = conversions[Math.max(0, high)];
  const right = conversions[Math.min(conversions.length - 1, low)];
  return Math.abs((left?.[0] ?? 99) - target) <= Math.abs((right?.[0] ?? 99) - target) ? left : right;
}

export function conversionDetails(data, method, group, grade5) {
  // 미등록·입력 중인 값으로 지원 가능 구간을 산출하지 않는다.
  const grade = validGrade(grade5);
  if (grade == null || grade > 5) return null;
  const input = Math.round(grade * 100) / 100;
  if (method === "legacy") return { input, value: Math.round((2 * input - 1) * 100) / 100, range: "", cumulative: "", sourceGrade: input };
  const row = nearestConversion(data?.conversions, input);
  if (!row) return null;
  const groupIndex = { 전교과: 2, 국수영사과: 4, 국수영과: 6, 국수영사: 8 }[group] ?? 2;
  const value = validGrade(row[groupIndex + 1]);
  return value == null ? null : { input, value, range: row[groupIndex], cumulative: row[1], sourceGrade: row[0] };
}

export async function loadSusiNaviBetaData(force = false) {
  if (!force && betaCache) return betaCache;
  if (!force && betaCachePromise) return betaCachePromise;
  betaCachePromise = readStorage(STORAGE_KEY, null, { throwOnError: true }).then(value => {
    betaCache = value?.schemaVersion === SCHEMA_VERSION ? value : null;
    betaCachePromise = null;
    return betaCache;
  }).catch(error => {
    betaCachePromise = null;
    throw error;
  });
  return betaCachePromise;
}

export async function loadSusiNaviBetaDataReliable(force = false, attempts = 2) {
  let lastError = null;
  for (let attempt = 0; attempt < Math.max(1, attempts); attempt += 1) {
    try {
      return await loadSusiNaviBetaData(force || attempt > 0);
    } catch (error) {
      lastError = error;
      if (attempt + 1 < attempts) await new Promise(resolve => setTimeout(resolve, 450 * (attempt + 1)));
    }
  }
  throw lastError || new Error("수시 NAVI 자료를 불러오지 못했습니다.");
}

export function updateSusiNaviBetaCache(value) {
  betaCache = value;
  betaCachePromise = null;
}
