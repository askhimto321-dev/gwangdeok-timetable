import { restoreSelection, restoreKeys, restoreNotice } from "./rolloverSafety.js";
import { storageScope } from "./yearScope.js";
import "./snapshotRestore.css";
import DriveBackup from "./DriveBackup.jsx";
import YearArchive from "./YearArchive.jsx";
import { activeBackupKey, WORK_YEAR } from "./schoolYear.js";
import { snapshotStatus, SNAP_RUN_KEY, MANUAL_RUN_KEY, jobActive, stageLabel } from "./snapshotSchedule.js";
// 관리자 › 백업·복원: 자료를 덮어쓸 때 자동으로 남는 이전 버전(최근 20개 + 30일간 하루 1개)을 보고,
// 내려받거나 그 시점으로 되돌립니다. '전체 내려받기'로 지금 자료를 한 파일로 따로 보관할 수 있습니다.
import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import { Archive, Download, RotateCcw, Loader2, History, Camera, Clock, AlertCircle, RefreshCw, ChevronLeft, ChevronRight, ArrowUp, ArrowDown, ArrowUpDown, Search } from "lucide-react";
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

// 시점과 원본의 저장 시각은 모두 한국 시간으로 표시한다.
const snapType = item => item.scheduled === true ? "예약" : item.scheduled === false ? "수동" : "미분류";
function snapTime(value, seconds = false) {
  const time = +new Date(value);
  if (value == null || !Number.isFinite(time)) return "기록 없음";
  return new Date(time + 9 * 3600000).toISOString().slice(0, seconds ? 23 : 16).replace(/-/g, ".").replace("T", " ");
}
const snapLabel = item => `${snapTime(item.at, item.sameMinute)} · ${snapType(item)}`;
const snapshotSize = bytes => !Number.isFinite(bytes) ? "—" : bytes < 1024 ? bytes+" B" : sizeOf(bytes);
const restorableKeys = item => item.keys.filter(k => activeBackupKey(k.key));

// 같은 분에 여러 회차가 생기면 초 단위까지 구분한다. 수동 저장은 예약 상태에 포함하지 않는다.
function orderSnapshots(list) {
  const counts = new Map();
  for (const item of list) {
    const at = snapTime(item.at);
    counts.set(at, (counts.get(at) || 0) + 1);
  }
  return list.map(item => ({ ...item, sameMinute: counts.get(snapTime(item.at)) > 1 }))
    .sort((a,b) => Date.parse(b.at) - Date.parse(a.at) || b.id.localeCompare(a.id));
}

function SnapshotStatus({ list, run, checkedAt, manual, active }) {
  const { auto, next, warn, label, note } = snapshotStatus(list, run, checkedAt);
  const latest = list[0];
  const manualStatus = !manual ? "" : manual.unavailable ? "수동 스냅샷 상태를 읽지 못했습니다. 다시 조회해 주세요."
    : active ? "수동 백업 중 · "+stageLabel(manual)+" · 화면을 닫아도 계속됩니다."
    : manual.state !== "complete" ? "수동 백업 중단 · "+stageLabel(manual)+" · 다시 시도해 주세요."
    : !list.some(s => s.id === manual.snapId && s.scheduled === false) ? "마지막 수동 스냅샷이 현재 보관 목록에 없습니다."
    : manual.cleanupWarning ? "수동 백업 완료 · 이전 사본 정리 필요" : "";
  return <>
    <div className="sr-summary" role="status">
      <div><span>최근 저장</span><strong>{latest ? snapLabel(latest) : "기록 없음"}</strong></div>
      <div><span>다음 예약</span><strong>{snapTime(next)}</strong></div>
      <div><span>보관 시점</span><strong>{list.length}회</strong></div>
      <span className="sr-status" data-warn={warn}>{warn ? <AlertCircle size={16}/> : <Clock size={16}/>}{label}</span>
    </div>
    {(note || manualStatus) && <div className="sr-message" role="status" data-warn={warn || !!manualStatus && !active}>
      {note && <div>{note}</div>}{manualStatus && <div>{manualStatus}</div>}
    </div>}
    <details className="sr-policy">
      <summary>보관 기준과 저장 기록</summary>
      <p>한국 시간 기준 최근 예약 저장 {auto ? snapTime(auto.at) : "기록 없음"}
        {manual?.state === "complete" && " · 수동 저장 요청 "+snapTime(manual.started)}
        {latest && " · 가장 오래된 기록 "+snapTime(list.at(-1).at)} · 조회 {snapTime(checkedAt)}</p>
      <p>매일 12시와 18시에 자동 저장합니다. 서버가 5분마다 점검하고 중단된 작업은 최대 2회 다시 시도합니다.
        수동 저장을 포함한 최근 28회와 학년도별 마지막 시점 1회씩을 보관합니다.</p>
      <p>{WORK_YEAR}학년도와 공통 학교 업무 자료만 복원할 수 있습니다. 계정·개인 자료·첨부 원본은 제외됩니다.</p>
    </details>
  </>;
}

const names = new Intl.Collator("ko", {numeric:true});
const groups = [
  ["학생·수업", /^kd_(?:roster|enroll|tt|meta|rooms|abbrev|stamps|materials|class_|club|volunteer)/],
  ["생기부", /^kd_rec_/],
  ["진학·상담", /^kd_(?:grades_(?:admission|counsel|minimum)|susi_|counsel_|2028_)/],
  ["성적", /^kd_(?:grades_|grade_sim_|teacher_grade_)/],
  ["최성보", /^kd_(?:minimum_|min_|addplan_)/],
];
const normalize = text => text.normalize("NFKC").toLowerCase().replace(/\s+/g, "");
function snapshotRows(keys) {
  return keys.map(meta => {
    const logical = storageScope(meta.key).key;
    const label = labelOf(logical);
    const group = groups.find(([,re]) => re.test(logical))?.[0] || "기타";
    return { ...meta, label, group, search: normalize(labelOf(meta.key) + " " + meta.key) };
  });
}

function filteredRows(rows, query, group, picked, sort) {
  const term = normalize(query);
  return rows.filter(row => (!term || row.search.includes(term))
    && (!group || (group === "선택한 자료" ? picked.has(row.key) : row.group === group)))
    .sort((a,b) => {
      const byName = names.compare(a.label, b.label) || names.compare(a.key, b.key);
      const direction = sort.asc ? 1 : -1;
      if (sort.field === "name") return byName * direction;
      const timeA = Date.parse(a.updatedAt), timeB = Date.parse(b.updatedAt);
      if (!Number.isFinite(timeA)) return Number.isFinite(timeB) ? 1 : byName;
      if (!Number.isFinite(timeB)) return -1;
      return (timeA - timeB) * direction || byName;
    });
}

function updatePick(picked, rows, checked) {
  const copy = new Set(picked);
  for (const {key} of rows) {
    if (checked) copy.add(key);
    else copy.delete(key);
  }
  return copy;
}

function SnapshotPicker({ list, snap, setSel, busy, restore }) {
  const [guided, setGuided] = useState(false);
  const [review, setReview] = useState(false);
  const [picked, setPicked] = useState(new Set());
  const [query, setQuery] = useState("");
  const [group, setGroup] = useState("");
  const [sort, setSort] = useState({field:"name",asc:true});
  const [keysShown, setKeysShown] = useState(false);
  const rows = useMemo(() => snapshotRows(snap.keys), [snap.keys]);
  const visible = useMemo(() => filteredRows(rows,query,group,picked,sort), [rows,query,group,picked,sort]);
  const groupsInUse = useMemo(() => [...new Set(rows.map(row => row.group))].sort(names.compare), [rows]);
  const chosen = snap.keys.filter(row => picked.has(row.key));
  const inView = visible.filter(row => picked.has(row.key)).length;
  const hidden = chosen.length - inView;
  const all = visible.length > 0 && inView === visible.length;
  const disabled = !!busy || review;
  const index = list.findIndex(item => item.id === snap.id);
  const grid = useRef(null);
  const bulk = useRef(null);
  const prefix = useId();
  useEffect(() => { if (grid.current) grid.current.scrollTop = 0; }, [query, group, sort]);
  useEffect(() => { if (bulk.current) bulk.current.indeterminate = !!inView && !all; }, [inView, all]);
  function changeTime(id) {
    if (disabled || id === snap.id || !list.some(s => s.id === id)) return;
    if (chosen.length && !window.confirm(`시점을 바꾸면 지금 선택한 자료 ${chosen.length}개가 선택 해제됩니다. 시점을 바꿀까요?`)) return;
    setSel(id);
  }
  function choose(items, checked) {
    const next = updatePick(picked,items,checked);
    setPicked(next);
    if (!next.size && group === "선택한 자료") { setGroup(""); setQuery(""); }
  }
  function viewSelected() { setQuery(""); setGroup("선택한 자료"); }
  async function restorePicked() {
    if (busy || hidden || !chosen.length) return;
    if (guided && !review) { setReview(true); return; }
    setReview(false);
    if (await restore(chosen)) choose(chosen,false);
  }
  function sortHeader(field, label) {
    const sorted = sort.field === field;
    const Icon = !sorted ? ArrowUpDown : sort.asc ? ArrowUp : ArrowDown;
    return <th scope="col" aria-sort={!sorted ? "none" : sort.asc ? "ascending" : "descending"}>
      <button type="button" data-kdn-bare disabled={disabled} aria-label={label+" 정렬"}
        onClick={() => setSort({field,asc:sorted ? !sort.asc : field === "name"})}>{label}<Icon size={14} aria-hidden="true"/></button>
    </th>;
  }
  return <div className="sr-picker">
    <div className="sr-mode" role="group" aria-label="복원 보기 방식">
      {["한 화면","단계별"].map((label,i)=><button key={label} type="button" data-kdn-bare
        disabled={!!busy} aria-pressed={guided===!!i} onClick={()=>{setGuided(!!i);setReview(false);}}>{label}</button>)}
      {guided && <strong>{review ? "2. 복원 시점과 선택 자료 확인" : "1. 복원할 자료 선택"}</strong>}
    </div>
    {review && <div className="sr-review" role="status">
      <b>{snapLabel(snap)} · {chosen.length}개 자료</b>
      <ul>{rows.filter(row=>picked.has(row.key)).map(row=><li key={row.key}>{row.label} · {snapshotSize(row.bytes)}</li>)}</ul>
      <p>현재 자료를 먼저 파일로 내려받고 선택한 자료만 이 시점으로 되돌립니다.</p>
      <button type="button" data-kdn-bare onClick={()=>setReview(false)}>선택 수정</button>
    </div>}
    <div className="sr-actions">
      <div className="sr-time">
        <label htmlFor={prefix+"time"}>복원 시점</label>
        <select id={prefix+"time"} value={snap.id} disabled={disabled} onChange={e=>changeTime(e.target.value)}>
          {list.map(item => <option key={item.id} value={item.id}>{snapLabel(item)} · {restorableKeys(item).length}개</option>)}
        </select>
        <button data-kdn-bare type="button" aria-label="이전 시점" title="이전 시점" disabled={disabled || !list[index+1]} onClick={()=>changeTime(list[index+1].id)}><ChevronLeft size={17}/></button>
        <button data-kdn-bare type="button" aria-label="다음 시점" title="다음 시점" disabled={disabled || !list[index-1]} onClick={()=>changeTime(list[index-1].id)}><ChevronRight size={17}/></button>
      </div>
      <div className="sr-chosen" data-picked={chosen.length > 0 ? "true" : undefined}>
        <span className="sr-picked-time">복원 시점　{snapLabel(snap)}</span>
        <strong role="status">선택 {chosen.length}개</strong>
        <button data-kdn-bare type="button" className="sr-clear" disabled={disabled || !chosen.length} onClick={()=>choose(chosen,false)}>선택 해제</button>
        <button data-kdn-bare type="button" className="sr-restore" disabled={!!busy || !chosen.length || !!hidden} onClick={restorePicked}>
          {busy === "restore" ? <Loader2 size={16} className="spin" /> : <RotateCcw size={16} />}{guided && !review ? "선택 자료 확인" : "선택 자료 복원"}
        </button>
      </div>
      {hidden > 0 && <div className="sr-hidden" role="status">
        <span>선택한 자료 중 {hidden}개가 숨겨져 있습니다.</span>
        <button data-kdn-bare type="button" disabled={disabled} onClick={viewSelected}>선택한 {chosen.length}개 모두 확인</button>
      </div>}
    </div>
    {rows.length ? <>
      <div className="sr-filters">
        <label className="sr-search"><Search size={17} aria-hidden="true"/>
          <input type="search" aria-label="자료명 또는 식별자 검색" placeholder="자료명 또는 식별자 검색" disabled={disabled} value={query} onChange={e=>setQuery(e.target.value)}/>
        </label>
        <select aria-label="자료 분류" disabled={disabled} value={group} onChange={e=>e.target.value === "선택한 자료" ? viewSelected() : setGroup(e.target.value)}>
          <option value="">전체 자료 ({rows.length})</option>
          <option value="선택한 자료" disabled={!chosen.length}>선택한 자료 ({chosen.length})</option>
          {groupsInUse.map(g=><option key={g} value={g}>{g}</option>)}
        </select>
        <button type="button" data-kdn-bare disabled={disabled} aria-pressed={keysShown} onClick={()=>setKeysShown(v=>!v)}>{keysShown ? "식별자 숨기기" : "식별자 보기"}</button>
      </div>
      <div className="sr-grid" ref={grid} tabIndex={0} role="region" aria-label="복원 가능 자료">
        <table aria-label="시점별 복원 자료">
          <colgroup><col className="sr-check-col"/><col/><col className="sr-time-col"/><col className="sr-size-col"/></colgroup>
          <thead><tr><th scope="col"><label className="sr-all">
            <input type="checkbox" ref={bulk} disabled={disabled || !visible.length} checked={all}
              aria-label={`표시된 자료 ${visible.length}개 전체 선택`} onChange={e => choose(visible,e.target.checked)}/>
            <span><span className="sr-wide">표시 </span>{visible.length}개</span>
          </label></th>
          {sortHeader("name","자료명")}{sortHeader("time","저장 시각")}<th scope="col">크기</th></tr></thead>
          <tbody>{visible.map((row,i) => {
            const checked = picked.has(row.key);
            const id = prefix + i;
            const time = snapTime(row.updatedAt);
            return <tr key={row.key} data-selected={checked}>
              <td><label className="sr-box"><input id={id} type="checkbox" disabled={disabled} checked={checked}
                onChange={e=>choose([row],e.target.checked)} aria-label={row.label+" 고르기"}/></label></td>
              <td><label className="sr-name" htmlFor={id} title={row.key}>{row.label}</label>{keysShown && <code>{row.key}</code>}</td>
              <td>{time === "기록 없음" ? "—" : <time dateTime={row.updatedAt}>{time.slice(0,10)} <span>{time.slice(11)}</span></time>}
                <span className="sr-compact">{snapshotSize(row.bytes)}</span></td>
              <td>{snapshotSize(row.bytes)}</td>
            </tr>;
          })}</tbody>
        </table>
        {!visible.length && <div className="sr-empty" role="status">조건에 맞는 자료가 없습니다.
          <button type="button" data-kdn-bare disabled={disabled} onClick={()=>{setGroup(""); setQuery("");}}>필터 초기화</button>
        </div>}
      </div>
    </> : <p className="sr-empty" role="status">이 시점에는 {WORK_YEAR}학년도에 복원할 수 있는 업무 자료가 없습니다.</p>}
  </div>;
}

// 시각 기준 되돌리기: 서버가 매일 12:00 · 18:00(그리고 '지금 찍기' 때) 찍은 전체 스냅샷에서 자료를 골라 되살려요.
function SnapshotRestore({ showToast, busy, setBusy, onRestored }) {
  const [list, setList] = useState(null);
  const [sel, setSel] = useState("");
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
      const next = orderSnapshots(await listSnapshots());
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
  const [unconfirmed,setUnconfirmed] = useState(null);
  const verifyLatest = async () => {
    if (!unconfirmed || busy) return;
    setBusy("checking");
    try {
      await collectBackupData(restoreKeys(unconfirmed),readStorage);
      if (!await load()) throw new Error();
      setUnconfirmed(null);
      onRestored();
      showToast?.("현재 자료와 백업 목록을 다시 읽었습니다. 복원 여부는 해당 업무에서 확인하세요.", "info");
    } catch {
      showToast?.("최신 상태를 확인할 수 없습니다. 연결 상태를 확인한 뒤 다시 조회하세요.", "error");
    } finally { setBusy(""); }
  };
  const restore = async chosen => {
    if (busy || unconfirmed || !snap || !chosen.length) return;
    if (!window.confirm(`${snapLabel(snap)} 기준으로 자료 ${chosen.length}개를 되돌릴까요?\n되돌리기 전에 지금 자료를 파일로 먼저 내려받아 둬요.`)) return;
    const names = chosen.map(k => labelOf(storageScope(k.key).key));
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
      return true;
    } catch (error) {
      setUnconfirmed(chosen);
      showToast?.(`복원 완료를 확인할 수 없습니다. ${error?.message || ""} 재시도 전에 최신 상태를 확인하세요.`,"error");
    } finally { setBusy(""); }
  };
  return <section className="snap-restore" aria-label="시점별 복원">
    <div className="sr-head">
      <h2><History size={20} aria-hidden="true" />시점별 복원</h2>
      <div>
        <button type="button" data-kdn-bare onClick={load} disabled={!!busy || (!listError && !checkedAt)}><RefreshCw size={15}/>{listError ? "다시 시도" : "다시 조회"}</button>
        <button type="button" data-kdn-bare className="sr-camera" onClick={takeNow} disabled={!!busy || active || !checkedAt}>
          {busy === "now" || active ? <Loader2 size={16} className="spin" /> : <Camera size={16} />}지금 스냅샷 찍기
        </button>
      </div>
    </div>
    {unconfirmed && <div className="sr-review" role="alert">
      <b>복원 결과 확인 필요</b><p>복원 요청을 반복하지 마세요. 최신 상태를 조회한 뒤 해당 업무의 내용을 확인하세요.</p>
      <button data-kdn-bare type="button" disabled={!!busy} onClick={verifyLatest}>최신 상태 확인</button>
    </div>}
    {listError ? <p className="sr-empty" role="alert">스냅샷 목록을 읽지 못했습니다. 저장 여부를 확인할 수 없습니다.</p>
      : !checkedAt || list == null ? <p className="sr-empty" role="status"><Loader2 size={16} className="spin" />스냅샷 목록을 읽는 중…</p>
      : <>
        <SnapshotStatus list={list} run={run} checkedAt={checkedAt} manual={manual} active={active} />
        {snap ? <SnapshotPicker key={sel} list={list} snap={snap} setSel={setSel} busy={busy || (unconfirmed && "blocked")} restore={restore}/>
          : <p className="sr-empty" role="status">목록에 등록된 스냅샷이 없습니다.</p>}
      </>}
  </section>;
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
.kd-bk-note button{margin-left:auto;padding:5px 10px;border:1px solid var(--kdn-control-line,#b5c9c8);border-radius:6px;color:inherit;background:var(--kdn-surface,#fff);font:inherit;font-size:13px;font-weight:700;cursor:pointer;white-space:nowrap}
@media (max-width:760px){.kd-bk-body{grid-template-columns:minmax(0,1fr)}}
`;
