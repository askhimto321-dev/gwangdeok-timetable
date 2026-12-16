// 자동 백업 보관 규칙(순수 함수, node 테스트용): 최근 20개 + 30일 동안 날짜마다 가장 늦은 1개.
export const BACKUP_KEEP_RECENT = 20;
export const BACKUP_KEEP_DAYS = 30;
export function pruneBackups(list, now = Date.now()) {
  const sorted = list.slice().sort((a, b) => String(b.at).localeCompare(String(a.at)));
  const keep = new Set(sorted.slice(0, BACKUP_KEEP_RECENT).map(item => item.id));
  const days = new Set();
  sorted.forEach(item => {
    const age = now - Date.parse(item.at || 0);
    // 날짜는 한국 시간 기준
    const day = new Date((Date.parse(item.at || 0) || 0) + 9 * 3600000).toISOString().slice(0, 10);
    if (age <= BACKUP_KEEP_DAYS * 86400000 && !days.has(day)) { days.add(day); keep.add(item.id); }
  });
  return { kept: sorted.filter(item => keep.has(item.id)), removed: sorted.filter(item => !keep.has(item.id)) };
}

// 새 계획서는 두 번째 저장 전까지 자동 백업 색인에 없을 수 있습니다.
export function backupExportKeys(core, indexed, snapshots, year) {
  const keys = new Set([...core, ...indexed]);
  for (const sem of [1, 2]) for (const grade of [1, 2, 3]) {
    keys.add(`kd_addplan_v1:${year}:${sem}:g${grade}`);
    keys.add(`kd_min_prevent_v1:${year}:${sem}${grade === 2 ? "" : `:g${grade}`}`);
  }
  for (const snapshot of snapshots) {
    for (const { key } of snapshot.keys) {
      if (/^kd_(addplan_v1:\d{4}:[12]:g[123]|min_prevent_v1:\d{4}:[12](:g[123])?)$/.test(key)) keys.add(key);
    }
  }
  return [...keys];
}

// 자료 없음은 건너뛰고, 읽기 실패는 누락으로 명시합니다. 복원 전 사본은 한 건만 실패해도 중단합니다.
export async function collectBackupData(keys, read, { allowPartial = false } = {}) {
  const data = Object.create(null), failed = [];
  for (const key of new Set(keys)) {
    try {
      const value = await read(key, undefined, { throwOnError: true });
      if (value !== undefined) data[key] = value;
    } catch (error) {
      if (!allowPartial) throw error;
      failed.push(key);
    }
  }
  return { data, failed };
}

// 대입 첨부 원본은 JSON 자료와 별도로 복구합니다.
export const isAdmissionFile = key => /^kd_admission_document_[a-zA-Z0-9_-]+$/.test(key);
