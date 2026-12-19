import { restoreSelection, restoreKeys, restoreNotice } from "./rolloverSafety.js";
import DriveBackup from "./DriveBackup.jsx";
import YearArchive from "./YearArchive.jsx";
import { activeBackupKey, WORK_YEAR } from "./schoolYear.js";
import { snapshotStatus, SNAP_RUN_KEY, MANUAL_RUN_KEY, jobActive, stageLabel } from "./snapshotSchedule.js";
// 관리자 › 백업·복원: 자료를 덮어쓸 때 자동으로 남는 이전 버전(최근 20개 + 30일간 하루 1개)을 보고,
// 내려받거나 그 시점으로 되돌립니다. '전체 내려받기'로 지금 자료를 한 파일로 따로 보관할 수 있습니다.
import React, { useEffect, useRef, useState } from "react";
import { Archive, Download, RotateCcw, Loader2, History, Camera } from "lucide-react";
import { listBackupKeys, listBackups, readBackup, readStorage, updateStorage, listSnapshots, readSnapshotValue, updateStorageGroup } from "./storage.js";
import { BACKUP_LABELS, backupLabel as labelOf, isBackupKey, backupFileStamp, backupExportKeys, collectBackupData } from "./backupPolicy.js";
import { schoolYearOf } from "./curriculum.js";
import { getAuthSession } from "./authClient.js";
import { mergeSessions, sessionCount } from "./preventAttendance.js";
import { mergeRecordBlanks, isRecordKey } from "./recordRestore.js";

const isPreventKey = key => /^kd_min_prevent_v1:/.test(String(key || ""));

// 최초 저장 직후(덮어쓰기·스냅샷 이전) 문서까지 포함한다. 권한 거부 시 대체 경로를 쓰지 않는다.
async function currentInventory(strict = false) {
  const response = await fetch("/api/backup/keys", {
    method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" },
    body: JSON.stringify({ session: getAuthSession() }),
  });
  if (response.status === 401 || response.status === 403) throw new Error("관리자 계정으로 다시 로그인해 주세요.");
  if (response.ok) {
    const inventory = await response.json();
    if (!inventory?.ok || !Array.isArray(inventory.keys) || !inventory.keys.every(isBackupKey)
      || !Number.isSafeInteger(inventory.excluded) || inventory.excluded < 0) throw new Error("현재 자료 목록을 확인할 수 없습니다.");
    const keys = [...new Set(inventory.keys)].filter(key=>activeBackupKey(key));
    return { keys, excluded: inventory.excluded + inventory.keys.length - keys.length, current: true };
  }
  if (strict || (response.status !== 404 && response.status < 500)) throw new Error("현재 자료 목록을 확인할 수 없습니다.");
  if (!window.confirm("현재 자료 목록을 조회할 수 없습니다. 기존 색인과 스냅샷에 없는 새 자료는 누락될 수 있습니다. 확인 가능한 항목만 부분 백업할까요?")) return null;
  const [indexed, snapshots] = await Promise.all([listBackupKeys(), listSnapshots()]);
  return { keys: backupExportKeys(Object.keys(BACKUP_LABELS), indexed, snapshots, schoolYearOf()).filter(key=>activeBackupKey(key)), excluded: null, current: false };
}
const kst = new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", year: "numeric", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const when = iso => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? "-" : kst.format(d); };
const sizeOf = bytes => (bytes > 1048576 ? `${(bytes / 1048576).toFixed(1)}MB` : `${Math.max(1, Math.round(bytes / 1024))}KB`);
const download = (name, value) => {
  const blob = new Blob([JSON.stringify(value, null, 1)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = name; a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 2000);
};

// 같은 분에 수동·예약 저장이 겹칠 수 있어 복원할 때에도 구분을 표시합니다.
const snapType = item => item.scheduled === true ? "예약" : item.scheduled === false ? "수동" : "미분류";
const snapLabel = item => `${snapType(item)} ${when(item.at)}`;
const restorableKeys = item => item.keys.filter(k => activeBackupKey(k.key));

// 예약 시각 이후 수동으로 저장했어도 자동 실행으로 표시하지 않습니다.
function SnapshotStatus({ list, run, checkedAt, onRefresh, busy }) {
  const { auto, next, warn, label, note } = snapshotStatus(list, run, checkedAt);
  const latest = list[0];
  return <div className="kd-snap-status" role="status">
    <div><strong>{latest ? "최근 "+snapLabel(latest)+" · 복원 대상 "+restorableKeys(latest).length+"개" : "목록에 등록된 스냅샷이 없습니다."}</strong>
      <b className={warn ? "warn" : ""}>{label}</b>
      <button type="button" data-kdn-bare onClick={onRefresh} disabled={busy}>다시 조회</button>
    </div>
    <span>마지막 자동 백업 {auto ? when(auto.at) : "기록 없음"} · 다음 예약 {when(next)} · 조회 {when(checkedAt)}</span>
    {latest && <span>보관 {list.length}회 · 가장 오래된 기록 {when(list.at(-1).at)}</span>}
    {note && <span className="kd-snap-note">{note}</span>}
  </div>;
}
// 시각 기준 되돌리기: 서버가 매일 12:00 · 18:00(그리고 '지금 찍기' 때) 찍은 전체 스냅샷에서 자료를 골라 되살려요.
function SnapshotRestore({ showToast, busy, setBusy, onRestored }) {
  const [list, setList] = useState(null);
  const [sel, setSel] = useState("");
  const [pick, setPick] = useState({});
  const [listError, setListError] = useState(false);
  const [run, setRun] = useState(null);
  const [checkedAt, setCheckedAt] = useState(0);
  const [manual, setManual] = useState(null);
  const requested = useRef(null);
  const generation = useRef(0);
  const active = jobActive(manual, checkedAt);
  const statusOf = id => readStorage(id, null, { throwOnError:true }).catch(() => ({ unavailable:true }));
  const load = async () => {
    const id = ++generation.current;
    setListError(false);
    setCheckedAt(0);
    try {
      // 상태 변경이 먼저 보이고 목록만 이전 시점인 경우를 피합니다.
      const [status, last] = await Promise.all([statusOf(SNAP_RUN_KEY), statusOf(MANUAL_RUN_KEY)]);
      const next = await listSnapshots();
      if (generation.current !== id) return;
      setRun(status);
      setManual(last);
      setList(next);
      setCheckedAt(Date.now());
      const own = requested.current && requested.current === last?.token;
      const saved = own && last.state === "complete" && next.find(s => s.id === last.snapId && s.scheduled === false);
      if (saved) {
        requested.current = null;
        showToast?.("수동 스냅샷을 보관했습니다. 복원 대상 "+restorableKeys(saved).length+"개", "success");
      }
      setPick({});
      setSel(old => saved ? saved.id : next.some(s => s.id === old) ? old : next[0]?.id || "");
      return next;
    } catch { if (generation.current === id) setListError(true); }
  };
  useEffect(() => { load(); return () => { generation.current++; }; }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (busy || !checkedAt || (!active && !jobActive(run,checkedAt))) return;
    let ended = false;
    const timer = window.setTimeout(async () => {
      const [scheduled, last] = await Promise.all([statusOf(SNAP_RUN_KEY), statusOf(MANUAL_RUN_KEY)]);
      if (ended) return;
      const time = Date.now();
      if ((active && !jobActive(last,time)) || (jobActive(run,checkedAt) && !jobActive(scheduled,time))) {
        await load();
      } else {
        setRun(scheduled);
        setManual(last);
        setCheckedAt(time);
      }
    }, 8000);
    return () => { ended = true; window.clearTimeout(timer); };
  }, [active, busy, checkedAt, run]); // eslint-disable-line react-hooks/exhaustive-deps
  // 복원 전 안전 사본으로 내려받을 수 있는 업무만 선택한다.
  const rawSnap = (list || []).find(s => s.id === sel);
  const snap = rawSnap ? { ...rawSnap, keys: restorableKeys(rawSnap) } : null;
  const chosen = snap ? snap.keys.filter(k => pick[k.key]) : [];
  const takeNow = async () => {
    setBusy("now");
    try {
      const res = await fetch("/api/backup/now", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ session: getAuthSession() }), credentials: "same-origin" });
      const out = await res.json().catch(() => ({}));
      if (res.status === 202 && out.ok && out.queued && out.token) {
        requested.current = out.token;
        setManual({state:"queued", started:new Date().toISOString(), token:out.token});
        setCheckedAt(Date.now());
        setListError(false);
        showToast?.("수동 스냅샷을 접수했습니다. 이 화면을 닫아도 계속됩니다.", "info");
        return;
      }
      if (!res.ok || out.ok !== true || !out.snapId || !Number.isInteger(out.keys)) throw new Error(out.error || `서버 응답 ${res.status}`);
      const next = await load();
      const saved = next?.find(s => s.id === out.snapId);
      if (!saved) { showToast?.("서버가 응답했지만 새 스냅샷을 목록에서 확인하지 못했습니다.", "error"); return; }
      setSel(saved.id);
      showToast?.(`스냅샷 목록에 기록되었습니다. 복원 대상 ${restorableKeys(saved).length}개 ${out.cleanupWarning || ""}`, "info");
    } catch (error) { showToast?.(`스냅샷을 찍지 못했어요. (${error?.message || "오류"})`, "error"); } finally { setBusy(""); }
  };
  const restore = async () => {
    if (!snap || !chosen.length) return;
    if (!window.confirm(`${snapLabel(snap)} 기준으로 자료 ${chosen.length}개를 되돌릴까요?\n되돌리기 전에 지금 자료를 파일로 먼저 내려받아 둬요.`)) return;
    const names = chosen.map(k => labelOf(k.key));
    const scope = names.length <= 12 ? names.join("\n") : [...new Set(names.map(name => name.split(" · ")[0]))].join(", ");
    if (!window.confirm(`${snapLabel(snap)} 기준으로 다음 ${chosen.length}개 자료를 되돌립니다. 이후에 저장한 내용은 덮어씁니다.\n\n${scope}\n\n${restoreNotice(chosen)}정말 되돌릴까요?`)) return;
    setBusy("restore");
    try {
      // 안전장치: 지금 자료를 먼저 파일로
      const { data } = await collectBackupData(restoreKeys(chosen), readStorage);
      const now = { exportedAt: new Date().toISOString(), site: "kdtime", year:WORK_YEAR, before: snap.id, data };
      download(`kdtime-before-restore-${backupFileStamp(now.exportedAt)}.json`, now);
      const count = await restoreSelection({id:snap.id,chosen,before:data,read:readSnapshotValue,updateGroup:updateStorageGroup,
        confirmRosterLoss:message=>window.confirm(message)});
      if (!count) return;
      onRestored();
      showToast?.(`${count}개 자료를 ${snapLabel(snap)} 기준으로 함께 되돌렸습니다. 새로고침하면 반영됩니다.`,"success");
    } catch (error) {
      showToast?.(`복원 완료를 확인할 수 없습니다. ${error?.message || ""} 재시도 전에 최신 상태를 확인하세요.`,"error");
    } finally { setBusy(""); }
  };
  return <div className="kd-snap">
    <div className="kd-snap-head"><div><b><History size={16} aria-hidden="true" /> 스냅샷 · 시각 기준 되돌리기</b><span>{WORK_YEAR}학년도와 공통 자료만 복원할 수 있습니다.</span>
      <span>매일 한국 시각 12:00·18:00에 서버가 자동 저장합니다. 5분마다 확인하고 중단된 작업은 최대 2회 다시 시도합니다.</span>
      <span>수동 저장을 포함해 최근 28회와 각 학년도 마지막 스냅샷 1회씩을 보관합니다. 학교 업무 자료만 복원할 수 있습니다. 계정·개인 자료·첨부 원본은 제외됩니다.</span></div>
      <button type="button" data-kdn-bare onClick={takeNow} disabled={!!busy || active || !checkedAt}>{busy === "now" || active ? <Loader2 size={14} className="spin" /> : <Camera size={14} />}지금 스냅샷 찍기</button></div>
    {listError ? <p className="kd-bk-note" role="alert">스냅샷 목록을 읽지 못했습니다. 저장 여부를 확인할 수 없습니다. <button type="button" disabled={!!busy} onClick={load}>다시 시도</button></p>
      : !checkedAt || list == null ? <p className="kd-bk-note"><Loader2 size={14} className="spin" /> 스냅샷 목록을 읽는 중…</p>
      : <><SnapshotStatus list={list} run={run} checkedAt={checkedAt} onRefresh={load} busy={!!busy} />
      {manual && <p className="kd-bk-note" role="status">{manual.unavailable ? "수동 스냅샷 상태를 읽지 못했습니다. 다시 조회해 주세요."
        : active ? "수동 백업 중 · "+stageLabel(manual)+" · 화면을 닫아도 계속됩니다."
        : manual.state === "complete" ? (list.some(s => s.id === manual.snapId && s.scheduled === false)
          ? "수동 백업 완료 · "+when(manual.started)+(manual.cleanupWarning ? " · 이전 사본 정리 필요" : "")
          : "마지막 수동 스냅샷이 현재 보관 목록에 없습니다.")
        : "수동 백업 중단 · "+stageLabel(manual)+" · 다시 시도해 주세요."}</p>}
      {list.length > 0 &&
      <div className="kd-snap-body">
        <div className="kd-snap-times" role="listbox" aria-label="스냅샷 시각">{list.map(s => <button key={s.id} type="button" data-kdn-bare role="option" disabled={!!busy} aria-selected={s.id === sel} className={s.id === sel ? "is-on" : ""} onClick={() => { setPick({}); setSel(s.id); }}><b>{snapLabel(s)}</b><small>{restorableKeys(s).length}개</small></button>)}</div>
        {snap && <div className="kd-snap-keys">
          <div className="bar"><label><input type="checkbox" disabled={!!busy || !snap.keys.length} checked={!!chosen.length && chosen.length === snap.keys.length} onChange={e => setPick(Object.fromEntries(snap.keys.map(k => [k.key, e.target.checked])))} /> 전체 선택</label><span>{chosen.length} / {snap.keys.length}개 선택</span>
            <button type="button" data-kdn-bare className="pri" disabled={!chosen.length || !!busy} onClick={restore}>{busy === "restore" ? <Loader2 size={13} className="spin" /> : <RotateCcw size={13} />}{snapLabel(snap)} 기준으로 되돌리기</button></div>
          <table><thead><tr><th /><th>자료</th><th>그때 저장된 시각</th><th>크기</th></tr></thead>
            <tbody>{snap.keys.slice().sort((a, b) => labelOf(a.key).localeCompare(labelOf(b.key), "ko")).map(k => <tr key={k.key}><td><input type="checkbox" disabled={!!busy} checked={!!pick[k.key]} onChange={e => setPick(p => ({ ...p, [k.key]: e.target.checked }))} aria-label={`${labelOf(k.key)} 고르기`} /></td><td className="l"><b>{labelOf(k.key)}</b><details><summary>식별자</summary><small>{k.key}</small></details></td><td>{k.updatedAt ? when(k.updatedAt) : "-"}</td><td>{sizeOf(k.bytes || 0)}</td></tr>)}</tbody></table>
        </div>}
      </div>}</>}
  </div>;
}

export default function AdminBackup({ showToast }) {
  const [keys, setKeys] = useState(null);
  const [picked, setPicked] = useState("");
  const [items, setItems] = useState(null);
  const [busy, setBusy] = useState("");
  const [report, setReport] = useState("");
  const [keyError, setKeyError] = useState(false);
  const [itemError, setItemError] = useState(false);
  const [revision, setRevision] = useState(0);
  const refresh = () => setRevision(n => n + 1);
  useEffect(() => {
    let alive = true;
    setKeyError(false);
    listBackupKeys().then(list => { if (alive) setKeys(Array.from(new Set(list.filter(key=>activeBackupKey(key)))).sort((a, b) => labelOf(a).localeCompare(labelOf(b), "ko"))); }).catch(() => alive && setKeyError(true));
    return () => { alive = false; };
  }, [revision]);
  useEffect(() => {
    setItemError(false);
    if (!picked) { setItems(null); return undefined; }
    let alive = true;
    setItems(null);
    listBackups(picked).then(list => { if (alive) setItems(list); }).catch(() => alive && setItemError(true));
    return () => { alive = false; };
  }, [picked, revision]);

  const downloadAll = async () => {
    if (!window.confirm("학교 업무 자료를 한 파일(JSON)로 내려받을까요?\n학생 이름·성적·상담 기록은 학교 컴퓨터의 안전한 곳에만 보관하세요. 계정·개인 일정·개인 임시본·첨부 원본 등은 제외됩니다.")) return;
    setBusy("all");
    setReport("");
    try {
      const inventory = await currentInventory();
      if (!inventory) return;
      const { data, failed } = await collectBackupData(inventory.keys, readStorage, { allowPartial: true, requirePresent: inventory.current });
      const count = Object.keys(data).length;
      const partial = !inventory.current || failed.length > 0;
      const summary = `${partial ? "부분 백업" : "학교 업무 백업"} · 포함 ${count}개 · 제외 ${inventory.current ? inventory.excluded + "개" : "확인 불가"} · 실패 ${failed.length}개`;
      if (!count) throw new Error(`${summary} · 내려받을 자료가 없습니다.`);
      if (failed.length && !window.confirm(`${summary}\n읽기 실패 · ${failed.slice(0, 10).map(labelOf).join(", ")}${failed.length > 10 ? " 외" : ""}\n정상적으로 읽은 자료만 부분 백업으로 내려받을까요?`)) return;
      const out = {
        exportedAt: new Date().toISOString(), site: "kdtime", year:WORK_YEAR, data, partial,
        scope: { currentInventory: inventory.current, included: count, excluded: inventory.excluded, failed: failed.length },
        ...(failed.length ? { failedKeys: failed } : {}),
      };
      download(`kdtime-${partial ? "partial-" : ""}backup-${WORK_YEAR}학년도-${backupFileStamp(out.exportedAt)}.json`, out);
      setReport(`${summary}${inventory.current ? "" : " · 현재 목록 미확인으로 첫 저장 자료가 누락될 수 있습니다."}`);
      showToast?.(summary, partial ? "error" : "success");
    } catch (error) { showToast?.(`내려받지 못했어요. (${error?.message || "오류"})`, "error"); } finally { setBusy(""); }
  };
  const downloadOne = async entry => {
    setBusy(entry.id);
    try { download(`${picked}-${backupFileStamp(entry.at)}.json`, await readBackup(picked, entry)); }
    catch (error) { showToast?.(`백업을 읽지 못했어요. (${error?.message || "오류"})`, "error"); } finally { setBusy(""); }
  };
  const restore = async entry => {
    if (!window.confirm(`'${labelOf(picked)}'을(를) ${when(entry.at)} 백업으로 되돌릴까요?\n지금 내용은 되돌리기 직전에 다시 백업됩니다.`)) return;
    const chosen=[{key:picked}];
    if (!window.confirm(restoreNotice(chosen)+"정말 되돌릴까요? 그 뒤에 다른 선생님이 저장한 내용도 이 시점으로 돌아갑니다.")) return;
    setBusy(entry.id);
    try {
      const {data}=await collectBackupData(restoreKeys(chosen),readStorage);
      const count = await restoreSelection({chosen,before:data,read:()=>readBackup(picked,entry),updateGroup:updateStorageGroup,
        confirmRosterLoss:message=>window.confirm(message)});
      if (!count) return;
      showToast?.("되돌렸어요. 화면을 새로고침하면 반영돼요.", "success");
      refresh();
    } catch (error) { showToast?.(`되돌리지 못했어요. (${error?.message || "오류"})`, "error"); } finally { setBusy(""); }
  };

  // 최성보: 예방지도 출석부(차시)만 백업에서 되살려 지금 자료와 합쳐요. 출결 · 학생 · 프로그램 등 다른 자료는 지금 그대로.
  const restoreSessions = async entry => {
    setBusy(`s-${entry.id}`);
    try {
      const bak = await readBackup(picked, entry);
      const now = await readStorage(picked, {}, { throwOnError: true });
      const merged = mergeSessions(now?.sessions || {}, bak?.sessions || {});
      const before = sessionCount(now?.sessions), fromBak = sessionCount(bak?.sessions), after = sessionCount(merged);
      if (after === before) { showToast?.(`이 백업에는 지금 없는 예방지도 차시가 없어요. (백업 ${fromBak}차시 · 지금 ${before}차시)`, "info"); return; }
      if (!window.confirm(`예방지도 출석부만 ${when(entry.at)} 백업에서 되살릴까요?\n백업 ${fromBak}차시 · 지금 ${before}차시 → 합친 뒤 ${after}차시\n출결 · 학생 · 프로그램 자료는 지금 그대로 두고, 지금 있는 차시도 지우지 않아요.`)) return;
      const result = await updateStorage(picked, {}, cur => ({ ...(cur || {}), sessions: mergeSessions(cur?.sessions || {}, bak?.sessions || {}) }), { backupBeforeRestore: true });
      if (result?.ok === false) throw new Error(result.error);
      showToast?.(`예방지도 출석부를 되살렸어요(${after - before}차시 추가). 화면을 새로고침하면 보여요.`, "success");
      refresh();
    } catch (error) { showToast?.(`되살리지 못했어요. (${error?.message || "오류"})`, "error"); } finally { setBusy(""); }
  };

  // 생기부(반·분반): 지금 비어 있는 칸만 이 백업의 글로 채워요. 지금 적힌 글은 그대로.
  const restoreBlanks = async entry => {
    setBusy(`r-${entry.id}`);
    try {
      const bak = await readBackup(picked, entry);
      const now = await readStorage(picked, {}, { throwOnError: true });
      const { restored, cleared } = mergeRecordBlanks(now, bak);
      if (!restored.length) { showToast?.("이 백업에는 지금 빈 칸을 채울 글이 없어요. 더 이른 백업을 골라 보세요.", "info"); return; }
      const who = cleared.length ? `\n지운 기록: ${cleared.map(c => `${c.by} ${when(c.at)} ${c.n}칸`).join(", ")}` : "";
      if (!window.confirm(`${when(entry.at)} 백업에서 지금 비어 있는 ${restored.length}칸을 되살릴까요?\n지금 글이 있는 칸은 그대로 둬요.${who}`)) return;
      const result = await updateStorage(picked, {}, cur => mergeRecordBlanks(cur || {}, bak).merged, { backupBeforeRestore: true });
      if (result?.ok === false) throw new Error(result.error);
      showToast?.(`빈 칸 ${restored.length}개를 되살렸어요. 생기부 화면을 새로고침하면 보여요.`, "success");
      refresh();
    } catch (error) { showToast?.(`되살리지 못했어요. (${error?.message || "오류"})`, "error"); } finally { setBusy(""); }
  };

  return <div className="kd-bk">
    <style>{BK_CSS}</style>
    <YearArchive inventory={() => currentInventory(true)} />
    <DriveBackup inventory={() => currentInventory(true)} showToast={showToast} busy={busy} setBusy={setBusy} onRestored={refresh} />
    <SnapshotRestore showToast={showToast} busy={busy} setBusy={setBusy} onRestored={refresh} />
    <div className="kd-bk-head">
      <div><b><Archive size={16} aria-hidden="true" /> 자료별 자동 백업{!keyError && keys?.length > 0 ? ` · 자료 ${keys.length}종` : ""}</b>
        <span>기존 자료를 덮어쓸 때 직전본을 보관합니다. 일반 저장은 자료별 30분에 한 번, 복원은 매번 백업합니다.</span>
        <span>최근 20개와 지난 30일간 하루 마지막 백업 1개씩을 보관합니다.</span>
        <span>전체 내려받기는 {WORK_YEAR}학년도와 공통 업무 자료가 대상입니다. 계정·개인 일정·개인 임시본·첨부 원본 등은 제외됩니다.</span>
        {report && <strong role="status">{report}</strong>}</div>
      <button type="button" data-kdn-bare onClick={downloadAll} disabled={!!busy}>{busy === "all" ? <Loader2 size={14} className="spin" /> : <Download size={14} />}지금 전체 내려받기</button>
    </div>
    {keyError ? <p className="kd-bk-note" role="alert">자료별 백업 목록을 읽지 못했습니다. 보관 여부를 확인할 수 없습니다. <button type="button" onClick={refresh}>다시 시도</button></p>
      : keys == null ? <p className="kd-bk-note"><Loader2 size={14} className="spin" /> 백업 목록을 읽는 중…</p>
      : !keys.length ? <p className="kd-bk-note" role="status">자동 백업 목록에 등록된 자료가 없습니다. 등록 이전에 만든 사본이 있는지는 확인할 수 없습니다.</p>
      : <div className="kd-bk-body">
        <ul className="kd-bk-keys">{keys.map(key => <li key={key}><button type="button" data-kdn-bare className={picked === key ? "is-on" : ""} disabled={!!busy} title={key} onClick={() => { if (key !== picked) { setItems(null); setPicked(key); } }}><b>{labelOf(key)}</b></button></li>)}</ul>
        <div className="kd-bk-list">
          {!picked ? <p className="kd-bk-note">왼쪽에서 자료를 고르세요.</p>
            : itemError ? <p className="kd-bk-note" role="alert">선택한 백업 목록을 읽지 못했습니다. <button type="button" onClick={refresh}>다시 시도</button></p>
            : items == null ? <p className="kd-bk-note"><Loader2 size={14} className="spin" /> 읽는 중…</p>
            : !items.length ? <p className="kd-bk-note" role="status">이 자료의 백업 목록에 등록된 사본이 없습니다. 등록 이전 사본의 유무는 확인할 수 없습니다.</p>
            : <table><thead><tr><th>백업 시각</th><th>원본 저장 시각</th><th>크기</th><th>작업</th></tr></thead>
              <tbody>{items.map(entry => <tr key={entry.id}><td><b>{when(entry.at)}</b></td><td>{entry.sourceAt ? when(entry.sourceAt) : "-"}</td><td>{sizeOf(entry.bytes || 0)}</td>
                <td className="act"><button type="button" data-kdn-bare onClick={() => downloadOne(entry)} disabled={!!busy}><Download size={13} />내려받기</button>{isPreventKey(picked) && <button type="button" data-kdn-bare className="pri" onClick={() => restoreSessions(entry)} disabled={!!busy} title="출결 등 다른 자료는 그대로 두고 예방지도 출석부(차시)만 이 백업에서 합쳐 되살려요">{busy === `s-${entry.id}` ? <Loader2 size={13} className="spin" /> : <RotateCcw size={13} />}출석부만 되살리기</button>}{isRecordKey(picked) && <button type="button" data-kdn-bare className="pri" onClick={() => restoreBlanks(entry)} disabled={!!busy} title="지금 비어 있는 칸만 이 백업의 글로 채워요(지금 적힌 글은 그대로)">{busy === `r-${entry.id}` ? <Loader2 size={13} className="spin" /> : <RotateCcw size={13} />}빈 칸만 되살리기</button>}<button type="button" data-kdn-bare className="danger" onClick={() => restore(entry)} disabled={!!busy}>{busy === entry.id ? <Loader2 size={13} className="spin" /> : <RotateCcw size={13} />}이 시점으로 되돌리기</button></td></tr>)}</tbody></table>}
        </div>
      </div>}
  </div>;
}

const BK_CSS = `
.kd-snap-keys summary{font-size:12px;cursor:pointer;color:var(--kdn-muted,#5d6574)}
.kd-snap{display:grid;gap:12px;padding:16px 18px;border:1px solid var(--kdn-line,#e5e8eb);border-radius:14px;background:var(--kdn-surface,#fff)}
.kd-snap-head{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap}.kd-snap-head>div{display:grid;gap:4px}.kd-snap-head b{display:flex;align-items:center;gap:6px;font-size:16px}.kd-snap-head span{font-size:13.5px;color:var(--kdn-muted,#6b7684)}
.kd-snap-head button,.kd-snap-keys .bar button{display:inline-flex;align-items:center;gap:6px;height:36px;padding:0 14px;border-radius:10px;border:1px solid var(--kdn-line,#e5e8eb);background:var(--kdn-surface,#fff);font:inherit;font-size:14px;font-weight:700;cursor:pointer}
.kd-snap-keys .bar button.pri{background:#d9561a;border-color:#d9561a;color:#fff}.kd-snap-keys .bar button:disabled,.kd-snap-head button:disabled{opacity:.5;cursor:default}
.kd-snap-body{display:grid;grid-template-columns:220px minmax(0,1fr);gap:14px}@media (max-width:820px){.kd-snap-body{grid-template-columns:1fr}}
.kd-snap-times{display:grid;gap:4px;align-content:start;max-height:420px;overflow:auto}.kd-snap-times button{display:flex;justify-content:space-between;align-items:center;padding:9px 12px;border:1px solid transparent;border-radius:10px;background:transparent;font:inherit;font-size:14px;cursor:pointer;text-align:left}.kd-snap-times button.is-on{border-color:#d9561a;background:color-mix(in srgb,#d9561a 8%,transparent)}.kd-snap-times small{font-size:12.5px;color:var(--kdn-muted,#6b7684)}
.kd-snap-keys{display:grid;gap:10px;min-width:0;overflow:auto}.kd-snap-keys td.l{overflow-wrap:anywhere}.kd-snap-keys :is(th,td):last-child{white-space:nowrap}.kd-snap-keys :is(th,td):nth-child(3){word-break:keep-all}.kd-snap-keys .bar{display:flex;align-items:center;gap:12px;flex-wrap:wrap}.kd-snap-keys .bar span{font-size:13.5px;color:var(--kdn-muted,#6b7684);margin-right:auto}
.kd-snap-keys table{width:100%;border-collapse:collapse;font-size:14px}.kd-snap-keys th,.kd-snap-keys td{border:1px solid var(--kdn-line,#e5e8eb);padding:7px 10px;text-align:center;font-variant-numeric:tabular-nums}.kd-snap-keys th{background:var(--kdn-surface-2,#f4f5f7);font-size:13px}.kd-snap-keys td.l{text-align:left}.kd-snap-keys td.l small{display:block;font-size:12px;color:var(--kdn-muted,#6b7684)}
.kd-bk{display:grid;gap:14px}
.kd-bk-head{display:flex;align-items:center;gap:12px;flex-wrap:wrap;padding:14px 16px;border:1px solid var(--kdn-line,#dfe2e8);border-radius:16px;background:var(--kdn-surface,#fff)}
.kd-bk-head>div{display:grid;gap:4px;flex:1 1 320px}
.kd-bk-head b{display:inline-flex;align-items:center;gap:6px;font-size:16px;font-weight:900;color:var(--kdn-ink,#1f2430)}
.kd-bk-head span{font-size:13px;color:var(--kdn-muted,#5d6574)}
.kd-bk-head button,.kd-bk-list td.act button{display:inline-flex;align-items:center;gap:5px;height:34px;padding:0 13px;border:1px solid var(--kdn-control-line,#cfd5df);border-radius:10px;background:var(--kdn-surface-2,#f6f8fb);color:var(--kdn-ink,#1f2430);font:inherit;font-size:13px;font-weight:800;cursor:pointer}
.kd-bk-list td.act button.danger{border-color:#f3b8a0;color:#b4410f}
.kd-bk-list td.act button.pri{border-color:#9fb6e8;color:#1e40af}
.kd-bk-list td.act{white-space:nowrap}
.kd-bk-list td.act button+button{margin-left:6px}
.kd-bk-body{display:grid;grid-template-columns:260px minmax(0,1fr);gap:14px;align-items:start}
.kd-bk-keys{list-style:none;margin:0;padding:6px;display:grid;gap:2px;border:1px solid var(--kdn-line,#dfe2e8);border-radius:14px;background:var(--kdn-surface,#fff)}
.kd-bk-keys button{width:100%;display:grid;gap:1px;padding:8px 10px;border:0;border-radius:9px;background:transparent;text-align:left;font:inherit;cursor:pointer;color:var(--kdn-ink,#1f2430)}
.kd-bk-keys button.is-on{background:var(--kdn-accent-soft,#fff1e8)}
.kd-bk-keys button{overflow-wrap:anywhere}.kd-bk-keys b{font-size:13.5px;font-weight:850}.kd-bk-keys small{font-size:11px;color:var(--kdn-muted,#5d6574)}
.kd-bk-list{container:kd-history / inline-size;min-width:0;border:1px solid var(--kdn-line,#dfe2e8);border-radius:14px;background:var(--kdn-surface,#fff);overflow:auto}
.kd-bk-list table{width:100%;border-collapse:collapse;font-size:13.5px}
.kd-bk-list th,.kd-bk-list td{padding:10px 12px;border-bottom:1px solid var(--kdn-line,#dfe2e8);text-align:center;white-space:nowrap}
.kd-bk-list th{font-size:12.5px;color:var(--kdn-muted,#5d6574);background:var(--kdn-surface-2,#f6f8fb)}
.kd-bk-list td.act{display:flex;gap:6px;justify-content:flex-end}
@container kd-history (max-width:750px){
  .kd-bk-list :is(table,thead,tbody){display:block}
  .kd-bk-list tr{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr) minmax(62px,.62fr)}
  .kd-bk-list th:last-child{display:none}
  .kd-bk-list :is(th,td){padding:8px 4px;white-space:normal;word-break:keep-all}
  .kd-bk-list td.act{display:flex!important;grid-column:1/-1;flex-wrap:wrap;justify-content:center;white-space:normal}
  .kd-bk-list td.act button{margin:0!important;padding-inline:9px}
}
.kd-bk-note{display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin:0;padding:14px;font-size:13px;color:var(--kdn-muted,#5d6574)}
.kd-snap-status{display:grid;gap:4px;padding:11px 14px;border:1px solid var(--kdn-line,#bccfcb);border-radius:9px;background:var(--kdn-surface,#fff);font-variant-numeric:tabular-nums;word-break:keep-all}
.kd-snap-status>div{display:flex;align-items:center;flex-wrap:wrap;gap:6px 12px;font-size:15px}
.kd-snap-status b{padding:3px 8px;border-radius:5px;background:#e5eff9;color:#234f7c;font-size:13px}
.kd-snap-status b.warn{background:#ffebd6;color:#863709}
.kd-snap-status span{font-size:13px;line-height:1.5;color:var(--kdn-muted,#52656c)}
.kd-snap-status button,.kd-bk-note button{margin-left:auto;padding:5px 10px;border:1px solid var(--kdn-control-line,#b5c9c8);border-radius:6px;color:inherit;background:var(--kdn-surface,#fff);font:inherit;font-size:13px;font-weight:700;cursor:pointer;white-space:nowrap}
@media (max-width:760px){.kd-bk-body{grid-template-columns:minmax(0,1fr)}}
@media (max-width:540px){.kd-snap{padding:12px}.kd-snap-keys th,.kd-snap-keys td{padding:7px 4px}.kd-snap-keys :is(th,td):nth-child(3){width:76px}}
`;
