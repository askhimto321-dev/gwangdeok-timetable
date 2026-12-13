// 관리자 › 백업·복원: 자료를 덮어쓸 때 자동으로 남는 이전 버전(최근 20개 + 30일간 하루 1개)을 보고,
// 내려받거나 그 시점으로 되돌립니다. '전체 내려받기'로 지금 자료를 한 파일로 따로 보관할 수 있습니다.
import React, { useEffect, useState } from "react";
import { Archive, Download, RotateCcw, Loader2, History, Camera } from "lucide-react";
import { listBackupKeys, listBackups, readBackup, restoreBackup, readStorage, updateStorage, listSnapshots, restoreSnapshotKey } from "./storage.js";
import { getAuthSession } from "./authClient.js";
import { mergeSessions, sessionCount } from "./preventAttendance.js";
import { mergeRecordBlanks, isRecordKey, recordLabel } from "./recordRestore.js";

// 자료 이름(저장 키) → 화면 이름
const KEY_LABELS = {
  kd_accounts: "계정(선생님·학생 로그인)",
  kd_roster: "학생 명단",
  kd_enroll: "이동수업 출석부(수강 명단)",
  kd_tt: "시간표",
  kd_meta: "시간표 설정",
  kd_teacher_grade_workspaces: "성적 산출 학교 공동본",
  kd_grades_semesters: "학기 성적",
  kd_grades_mocks: "모의고사 성적",
  kd_grades_admission_counseling: "상담 기록",
  kd_grades_counsel_surveys: "진학상담 사전 설문",
  kd_grades_admission_favorites: "관심 대학",
  kd_minimum_achievement_settings: "최성보 설정",
  kd_minimum_achievement_attendance: "최성보 출결",
  kd_notices: "공지",
  kd_materials: "수업 자료",
  kd_staff_notices: "교직원 공지",
  kd_academic_calendar: "학사일정",
  kd_grade_department_data: "학년부 자료",
};
// 전체 내려받기에 늘 넣는 주요 자료
const CORE_KEYS = Object.keys(KEY_LABELS);
const preventLabel = key => { const m = key.match(/^kd_min_prevent_v1:(\d{4}):(\d)(?::g(\d))?$/); return m ? `최성보 출결·예방지도 · ${m[1]}학년도 ${m[2]}학기 ${m[3] || 2}학년` : ""; };
const isPreventKey = key => /^kd_min_prevent_v1:/.test(String(key || ""));
const labelOf = key => KEY_LABELS[key] || preventLabel(key) || recordLabel(key) || (key.startsWith("kd_stamps__") ? `수업 포트폴리오 · ${key.slice(11).replace(/^(\d)-sem(\d)-/, "$1학년 $2학기 ")}` : key.replace(/^kd_/, ""));
const when = iso => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? "-" : d.toLocaleString("ko-KR", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" }); };
const sizeOf = bytes => (bytes > 1048576 ? `${(bytes / 1048576).toFixed(1)}MB` : `${Math.max(1, Math.round(bytes / 1024))}KB`);
const download = (name, value) => {
  const blob = new Blob([JSON.stringify(value, null, 1)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = name; a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 2000);
};

// 스냅샷 이름(YYYYMMDD-HHmm, 한국 시각) → '12월 13일 18:00'
const snapLabel = id => { const m = String(id).match(/^(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})$/); return m ? `${Number(m[2])}월 ${Number(m[3])}일 ${m[4]}:${m[5]}` : id; };
// 시각 기준 되돌리기: 서버가 매일 12:00 · 18:00(그리고 '지금 찍기' 때) 찍은 전체 스냅샷에서 자료를 골라 되살려요.
function SnapshotRestore({ showToast }) {
  const [list, setList] = useState(null);
  const [sel, setSel] = useState("");
  const [pick, setPick] = useState({});
  const [busy, setBusy] = useState("");
  const load = () => listSnapshots().then(l => { setList(l); if (l[0] && !sel) setSel(l[0].id); }).catch(() => setList([]));
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // 서버만 쓰는 자료(공개용 계정 목록)는 화면에서 되돌릴 수 없어 목록에서 빼요
  const rawSnap = (list || []).find(s => s.id === sel);
  const snap = rawSnap ? { ...rawSnap, keys: (rawSnap.keys || []).filter(k => !/^kd_accounts/.test(k.key)) } : null;
  useEffect(() => { if (snap) setPick(Object.fromEntries(snap.keys.map(k => [k.key, true]))); }, [sel, list]); // eslint-disable-line react-hooks/exhaustive-deps
  const chosen = snap ? snap.keys.filter(k => pick[k.key]) : [];
  const takeNow = async () => {
    setBusy("now");
    try {
      const res = await fetch("/api/backup/now", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ session: getAuthSession() }), credentials: "same-origin" });
      const out = await res.json().catch(() => ({}));
      if (!res.ok || out.ok === false) throw new Error(out.error || `서버 응답 ${res.status}`);
      showToast?.(`지금 스냅샷을 찍었어요(자료 ${out.keys}개).`, "success"); await load(); setSel(out.snapId);
    } catch (error) { showToast?.(`스냅샷을 찍지 못했어요. (${error?.message || "오류"})`, "error"); } finally { setBusy(""); }
  };
  const restore = async () => {
    if (!snap || !chosen.length) return;
    if (!window.confirm(`${snapLabel(snap.id)} 기준으로 자료 ${chosen.length}개를 되돌릴까요?\n되돌리기 전에 지금 자료를 파일로 먼저 내려받아 둬요.`)) return;
    if (!window.confirm("정말 되돌릴까요? 그 시각 뒤에 선생님들이 저장한 내용도 그 시각으로 돌아가요.")) return;
    setBusy("restore");
    try {
      // 안전장치: 지금 자료를 먼저 파일로
      const now = { exportedAt: new Date().toISOString(), site: "kdtime", before: snap.id, data: {} };
      for (const k of chosen) { const v = await readStorage(k.key, undefined); if (v !== undefined) now.data[k.key] = v; }
      download(`kdtime-before-restore-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, "")}.json`, now);
      let ok = 0; const failed = [];
      for (const k of chosen) { try { const r = await restoreSnapshotKey(snap.id, k); if (r?.ok === false) throw new Error(r.error); ok += 1; } catch (e) { failed.push(`${labelOf(k.key)}: ${e?.message || "오류"}`); } }
      showToast?.(failed.length ? `${ok}개 되돌림, ${failed.length}개 실패 — ${failed.slice(0, 2).join(" / ")}` : `${ok}개 자료를 ${snapLabel(snap.id)} 기준으로 되돌렸어요. 새로고침하면 반영돼요.`, failed.length ? "error" : "success");
    } finally { setBusy(""); }
  };
  return <div className="kd-snap">
    <div className="kd-snap-head"><div><b><History size={16} aria-hidden="true" /> 시각 기준 되돌리기</b><span>매일 12:00 · 18:00에 서버가 전체 자료를 찍어 14일치 보관해요. 시각을 고르고, 되돌릴 자료를 골라요.</span></div>
      <button type="button" data-kdn-bare onClick={takeNow} disabled={!!busy}>{busy === "now" ? <Loader2 size={14} className="spin" /> : <Camera size={14} />}지금 스냅샷 찍기</button></div>
    {list == null ? <p className="kd-bk-note"><Loader2 size={14} className="spin" /> 스냅샷 목록을 읽는 중…</p>
      : !list.length ? <p className="kd-bk-note">아직 스냅샷이 없어요. 배포 뒤 첫 12:00 · 18:00에 자동으로 찍히고, 위 단추로 지금 찍을 수도 있어요.</p>
      : <div className="kd-snap-body">
        <div className="kd-snap-times" role="listbox" aria-label="스냅샷 시각">{list.map(s => <button key={s.id} type="button" data-kdn-bare role="option" aria-selected={s.id === sel} className={s.id === sel ? "is-on" : ""} onClick={() => setSel(s.id)}><b>{snapLabel(s.id)}</b><small>자료 {s.keys.length}개</small></button>)}</div>
        {snap && <div className="kd-snap-keys">
          <div className="bar"><label><input type="checkbox" checked={chosen.length === snap.keys.length} onChange={e => setPick(Object.fromEntries(snap.keys.map(k => [k.key, e.target.checked])))} /> 모두</label><span>{chosen.length}개 고름</span>
            <button type="button" data-kdn-bare className="pri" disabled={!chosen.length || !!busy} onClick={restore}>{busy === "restore" ? <Loader2 size={13} className="spin" /> : <RotateCcw size={13} />}{snapLabel(snap.id)} 기준으로 되돌리기</button></div>
          <table><thead><tr><th /><th>자료</th><th>그때 저장된 시각</th><th>크기</th></tr></thead>
            <tbody>{snap.keys.slice().sort((a, b) => labelOf(a.key).localeCompare(labelOf(b.key), "ko")).map(k => <tr key={k.key}><td><input type="checkbox" checked={!!pick[k.key]} onChange={e => setPick(p => ({ ...p, [k.key]: e.target.checked }))} aria-label={`${labelOf(k.key)} 고르기`} /></td><td className="l"><b>{labelOf(k.key)}</b><small>{k.key}</small></td><td>{k.updatedAt ? when(k.updatedAt) : "-"}</td><td>{sizeOf(k.bytes || 0)}</td></tr>)}</tbody></table>
        </div>}
      </div>}
  </div>;
}

export default function AdminBackup({ showToast }) {
  const [keys, setKeys] = useState(null);
  const [picked, setPicked] = useState("");
  const [items, setItems] = useState(null);
  const [busy, setBusy] = useState("");
  useEffect(() => {
    let alive = true;
    listBackupKeys().then(list => { if (alive) setKeys(Array.from(new Set([...list])).sort((a, b) => labelOf(a).localeCompare(labelOf(b), "ko"))); }).catch(() => alive && setKeys([]));
    return () => { alive = false; };
  }, []);
  useEffect(() => {
    if (!picked) { setItems(null); return undefined; }
    let alive = true;
    setItems(null);
    listBackups(picked).then(list => { if (alive) setItems(list); }).catch(() => alive && setItems([]));
    return () => { alive = false; };
  }, [picked]);

  const downloadAll = async () => {
    if (!window.confirm("지금 저장된 주요 자료를 한 파일(JSON)로 내려받을까요?\n학생 이름·성적·상담 기록·계정 정보가 들어 있으니 학교 컴퓨터의 안전한 곳에만 보관하세요.")) return;
    setBusy("all");
    try {
      const all = Array.from(new Set([...CORE_KEYS, ...(keys || [])]));
      const out = { exportedAt: new Date().toISOString(), site: "kdtime", data: {} };
      for (const key of all) { const value = await readStorage(key, undefined); if (value !== undefined) out.data[key] = value; }
      download(`kdtime-backup-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, "")}.json`, out);
      showToast?.(`${Object.keys(out.data).length}개 자료를 내려받았어요.`, "success");
    } catch (error) { showToast?.(`내려받지 못했어요. (${error?.message || "오류"})`, "error"); } finally { setBusy(""); }
  };
  const downloadOne = async entry => {
    setBusy(entry.id);
    try { download(`${picked}-${entry.at.slice(0, 16).replace(/[:T]/g, "")}.json`, await readBackup(picked, entry)); }
    catch (error) { showToast?.(`백업을 읽지 못했어요. (${error?.message || "오류"})`, "error"); } finally { setBusy(""); }
  };
  const restore = async entry => {
    if (!window.confirm(`'${labelOf(picked)}'을(를) ${when(entry.at)} 백업으로 되돌릴까요?\n지금 내용은 되돌리기 직전에 다시 백업됩니다.`)) return;
    if (!window.confirm("정말 되돌릴까요? 그 뒤에 다른 선생님이 저장한 내용도 이 시점으로 돌아갑니다.")) return;
    setBusy(entry.id);
    try {
      const result = await restoreBackup(picked, entry);
      if (result?.ok === false) throw new Error(result.error);
      showToast?.("되돌렸어요. 화면을 새로고침하면 반영돼요.", "success");
      setItems(await listBackups(picked));
    } catch (error) { showToast?.(`되돌리지 못했어요. (${error?.message || "오류"})`, "error"); } finally { setBusy(""); }
  };

  // 최성보: 예방지도 출석부(차시)만 백업에서 되살려 지금 자료와 합쳐요. 출결 · 학생 · 프로그램 등 다른 자료는 지금 그대로.
  const restoreSessions = async entry => {
    setBusy(`s-${entry.id}`);
    try {
      const bak = await readBackup(picked, entry);
      const now = await readStorage(picked, {});
      const merged = mergeSessions(now?.sessions || {}, bak?.sessions || {});
      const before = sessionCount(now?.sessions), fromBak = sessionCount(bak?.sessions), after = sessionCount(merged);
      if (after === before) { showToast?.(`이 백업에는 지금 없는 예방지도 차시가 없어요. (백업 ${fromBak}차시 · 지금 ${before}차시)`, "info"); return; }
      if (!window.confirm(`예방지도 출석부만 ${when(entry.at)} 백업에서 되살릴까요?\n백업 ${fromBak}차시 · 지금 ${before}차시 → 합친 뒤 ${after}차시\n출결 · 학생 · 프로그램 자료는 지금 그대로 두고, 지금 있는 차시도 지우지 않아요.`)) return;
      const result = await updateStorage(picked, {}, cur => ({ ...(cur || {}), sessions: mergeSessions(cur?.sessions || {}, bak?.sessions || {}) }));
      if (result?.ok === false) throw new Error(result.error);
      showToast?.(`예방지도 출석부를 되살렸어요(${after - before}차시 추가). 화면을 새로고침하면 보여요.`, "success");
      setItems(await listBackups(picked));
    } catch (error) { showToast?.(`되살리지 못했어요. (${error?.message || "오류"})`, "error"); } finally { setBusy(""); }
  };

  // 생기부(반·분반): 지금 비어 있는 칸만 이 백업의 글로 채워요. 지금 적힌 글은 그대로.
  const restoreBlanks = async entry => {
    setBusy(`r-${entry.id}`);
    try {
      const bak = await readBackup(picked, entry);
      const now = await readStorage(picked, {});
      const { restored, cleared } = mergeRecordBlanks(now, bak);
      if (!restored.length) { showToast?.("이 백업에는 지금 빈 칸을 채울 글이 없어요. 더 이른 백업을 골라 보세요.", "info"); return; }
      const who = cleared.length ? `\n지운 기록: ${cleared.map(c => `${c.by} ${when(c.at)} ${c.n}칸`).join(", ")}` : "";
      if (!window.confirm(`${when(entry.at)} 백업에서 지금 비어 있는 ${restored.length}칸을 되살릴까요?\n지금 글이 있는 칸은 그대로 둬요.${who}`)) return;
      const result = await updateStorage(picked, {}, cur => mergeRecordBlanks(cur || {}, bak).merged);
      if (result?.ok === false) throw new Error(result.error);
      showToast?.(`빈 칸 ${restored.length}개를 되살렸어요. 생기부 화면을 새로고침하면 보여요.`, "success");
      setItems(await listBackups(picked));
    } catch (error) { showToast?.(`되살리지 못했어요. (${error?.message || "오류"})`, "error"); } finally { setBusy(""); }
  };

  return <div className="kd-bk">
    <style>{BK_CSS}</style>
    <SnapshotRestore showToast={showToast} />
    <div className="kd-bk-head">
      <div><b><Archive size={16} aria-hidden="true" /> 백업·복원</b><span>자료를 바꿔 저장할 때마다 바로 전 내용이 자동으로 남아요(같은 자료는 30분에 한 번 · 최근 20개 + 30일간 하루 1개).</span></div>
      <button type="button" data-kdn-bare onClick={downloadAll} disabled={busy === "all"}>{busy === "all" ? <Loader2 size={14} className="spin" /> : <Download size={14} />}지금 전체 내려받기</button>
    </div>
    {keys == null ? <p className="kd-bk-note"><Loader2 size={14} className="spin" /> 백업 목록을 읽는 중…</p>
      : !keys.length ? <p className="kd-bk-note">아직 자동 백업이 없어요. 이 기능을 배포한 뒤 자료가 처음 바뀔 때부터 쌓입니다.</p>
      : <div className="kd-bk-body">
        <ul className="kd-bk-keys">{keys.map(key => <li key={key}><button type="button" data-kdn-bare className={picked === key ? "is-on" : ""} onClick={() => setPicked(key)}><b>{labelOf(key)}</b><small>{key}</small></button></li>)}</ul>
        <div className="kd-bk-list">
          {!picked ? <p className="kd-bk-note">왼쪽에서 자료를 고르세요.</p>
            : items == null ? <p className="kd-bk-note"><Loader2 size={14} className="spin" /> 읽는 중…</p>
            : !items.length ? <p className="kd-bk-note">백업이 없어요.</p>
            : <table><thead><tr><th>백업 시각</th><th>그때 자료가 저장된 시각</th><th>크기</th><th /></tr></thead>
              <tbody>{items.map(entry => <tr key={entry.id}><td><b>{when(entry.at)}</b></td><td>{entry.sourceAt ? when(entry.sourceAt) : "-"}</td><td>{sizeOf(entry.bytes || 0)}</td>
                <td className="act"><button type="button" data-kdn-bare onClick={() => downloadOne(entry)} disabled={!!busy}><Download size={13} />내려받기</button>{isPreventKey(picked) && <button type="button" data-kdn-bare className="pri" onClick={() => restoreSessions(entry)} disabled={!!busy} title="출결 등 다른 자료는 그대로 두고 예방지도 출석부(차시)만 이 백업에서 합쳐 되살려요">{busy === `s-${entry.id}` ? <Loader2 size={13} className="spin" /> : <RotateCcw size={13} />}출석부만 되살리기</button>}{isRecordKey(picked) && <button type="button" data-kdn-bare className="pri" onClick={() => restoreBlanks(entry)} disabled={!!busy} title="지금 비어 있는 칸만 이 백업의 글로 채워요(지금 적힌 글은 그대로)">{busy === `r-${entry.id}` ? <Loader2 size={13} className="spin" /> : <RotateCcw size={13} />}빈 칸만 되살리기</button>}<button type="button" data-kdn-bare className="danger" onClick={() => restore(entry)} disabled={!!busy}>{busy === entry.id ? <Loader2 size={13} className="spin" /> : <RotateCcw size={13} />}이 시점으로 되돌리기</button></td></tr>)}</tbody></table>}
        </div>
      </div>}
  </div>;
}

const BK_CSS = `
.kd-snap{display:grid;gap:12px;padding:16px 18px;border:1px solid var(--kdn-line,#e5e8eb);border-radius:14px;background:var(--kdn-surface,#fff)}
.kd-snap-head{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap}.kd-snap-head>div{display:grid;gap:4px}.kd-snap-head b{display:flex;align-items:center;gap:6px;font-size:16px}.kd-snap-head span{font-size:13.5px;color:var(--kdn-muted,#6b7684)}
.kd-snap-head button,.kd-snap-keys .bar button{display:inline-flex;align-items:center;gap:6px;height:36px;padding:0 14px;border-radius:10px;border:1px solid var(--kdn-line,#e5e8eb);background:var(--kdn-surface,#fff);font:inherit;font-size:14px;font-weight:700;cursor:pointer}
.kd-snap-keys .bar button.pri{background:#d9561a;border-color:#d9561a;color:#fff}.kd-snap-keys .bar button:disabled,.kd-snap-head button:disabled{opacity:.5;cursor:default}
.kd-snap-body{display:grid;grid-template-columns:220px minmax(0,1fr);gap:14px}@media (max-width:820px){.kd-snap-body{grid-template-columns:1fr}}
.kd-snap-times{display:grid;gap:4px;align-content:start;max-height:420px;overflow:auto}.kd-snap-times button{display:flex;justify-content:space-between;align-items:center;padding:9px 12px;border:1px solid transparent;border-radius:10px;background:transparent;font:inherit;font-size:14px;cursor:pointer;text-align:left}.kd-snap-times button.is-on{border-color:#d9561a;background:color-mix(in srgb,#d9561a 8%,transparent)}.kd-snap-times small{font-size:12.5px;color:var(--kdn-muted,#6b7684)}
.kd-snap-keys{display:grid;gap:10px;min-width:0}.kd-snap-keys .bar{display:flex;align-items:center;gap:12px;flex-wrap:wrap}.kd-snap-keys .bar span{font-size:13.5px;color:var(--kdn-muted,#6b7684);margin-right:auto}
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
.kd-bk-body{display:grid;grid-template-columns:260px 1fr;gap:14px;align-items:start}
.kd-bk-keys{list-style:none;margin:0;padding:6px;display:grid;gap:2px;border:1px solid var(--kdn-line,#dfe2e8);border-radius:14px;background:var(--kdn-surface,#fff)}
.kd-bk-keys button{width:100%;display:grid;gap:1px;padding:8px 10px;border:0;border-radius:9px;background:transparent;text-align:left;font:inherit;cursor:pointer;color:var(--kdn-ink,#1f2430)}
.kd-bk-keys button.is-on{background:var(--kdn-accent-soft,#fff1e8)}
.kd-bk-keys b{font-size:13.5px;font-weight:850}.kd-bk-keys small{font-size:11px;color:var(--kdn-muted,#5d6574)}
.kd-bk-list{border:1px solid var(--kdn-line,#dfe2e8);border-radius:14px;background:var(--kdn-surface,#fff);overflow:auto}
.kd-bk-list table{width:100%;border-collapse:collapse;font-size:13.5px}
.kd-bk-list th,.kd-bk-list td{padding:10px 12px;border-bottom:1px solid var(--kdn-line,#dfe2e8);text-align:center;white-space:nowrap}
.kd-bk-list th{font-size:12.5px;color:var(--kdn-muted,#5d6574);background:var(--kdn-surface-2,#f6f8fb)}
.kd-bk-list td.act{display:flex;gap:6px;justify-content:flex-end}
.kd-bk-note{display:flex;align-items:center;gap:6px;margin:0;padding:14px;font-size:13px;color:var(--kdn-muted,#5d6574)}
@media (max-width:760px){.kd-bk-body{grid-template-columns:1fr}}
`;
