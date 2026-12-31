import RecordEventStatus from "./RecordEventStatus.jsx";
import RecordComparison from "./RecordComparison.jsx";
import { reviewFilters, reviewLabels } from "./recordReviewView.js";
import { homeroomPrintStyle, layoutHomeroomPrint } from "./homeroomPrint.js";
import { useWorkSummary } from "./workSummary.js";
import { DONE_FIELD, applyPending, loadRecordBooks, recordCompletion, recordConflicts, recordValue, remainingDrafts, studentForFilter } from "./recordEdit.js";
import LoadState from "./LoadState.jsx";
// 생기부 작성: 학급담임(자율·자치 / 진로 / 행발)과 교과담임(반·분반별 과세특, 수행평가 활동별 → 총합본).
// 저장은 학생·칸 하나씩 서버 기록에 합쳐 넣어(동시에 여러 선생님이 써도 서로 덮어쓰지 않게) 하고,
// 저장 전 글은 이 브라우저에도 바로 보관해 새로고침·끊김에도 남게 합니다. 서버는 덮어쓸 때 이전 본을 자동 백업합니다.
import { createPortal } from "react-dom";
import { getUiMode, rawColors } from "./uiMode.js";
import { activityReview, issueSig } from "./recordReview.js";
import workspaceCss from "./recordWorkspace.css?inline";
import writerDeskCss from "./writerDesk.css?inline";
import { ClipboardCheck, HeartHandshake, FolderOpen, NotebookPen, Orbit } from "lucide-react";
import recordWritingCss from "./recordWriting.css?inline";
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
// 조회 전용(부서 공용 계정): 글을 보기만 하고 저장하지 않습니다.
const ReadOnlyContext = createContext(false);
import { Maximize2, Minimize2, Compass, UserRoundCheck, ChevronDown, Upload, CalendarCheck, MessageSquareText, AlertTriangle, BookOpen, Check, ChevronLeft, ChevronRight, ClipboardPaste, CloudOff, Copy, Download, Eye, EyeOff, FileSpreadsheet, FileText, HelpCircle, LayoutGrid, ListChecks, Loader2, Pencil, Sparkles, PanelRightClose, PanelRightOpen, Paperclip, Plus, Printer, RotateCcw, Rows3, Save, Search, Table2, Trash2, Users, Wand2, X } from "lucide-react";
import { readStorage, updateStorage, watchStorage, uploadClassroomAttachment } from "./storage.js";
import { schoolYearOf } from "./curriculum.js";
import StartPanel from "./StartPanel.jsx";
import { booksForAssignment } from "./lessonStamps.js";
import { loadExamples, exampleGroupFor, examplesFor, EXAMPLE_GROUPS } from "./sehtukExamples.js";
import { loadStandards, matchStandardSubject, resolveStandardSubject, findStandards, standardLine } from "./standards2022.js";
import TourGuide from "./TourGuide.jsx";
import VolunteerHub from "./VolunteerHub.jsx";
import ClubFinder from "./ClubFinder.jsx";
import { recordWindow } from "./recordDeadlines.js";
import { neisBytes, charCount, RECORD_AREAS, HOMEROOM_AREAS, mergeActivities, checkRecordText, issueSummary, autoFixRecordText, parsePastedRows, recordCheckRows, parseCheckSheet, matchSubjectSheetRows, recordFileDate, parseEventSheets, mergeEventItems, parseNeisRecordSheets, parseReflectionSheets, reflectionResponse, lineBreakEvents, eventInField, areaLimit, RECORD_GUIDE, splitSentences, findDuplicateSentences, buildAiPrompt, AI_FILL, AI_FILL_DEFAULT, aiFillRange, subjectFillRange } from "./recordText.js";

const recordIcons = { homeroom: Users, subject: NotebookPen, check: ClipboardCheck, volunteer: HeartHandshake, club: Orbit, grade: FolderOpen };
const writingDesk = ["light-new", "dark"].includes(getUiMode());
const DRAFT_PREFIX = "kd_rec_pending_v1:";
const VIEW_KEY = "kd_rec_view_v1";
const SAVE_DELAY_MS = 1200;
const hrKey = (year, grade, cls) => `kd_rec_hr_v1:${year}:${grade}-${cls}`;
const sjKey = (year, bookId) => `kd_rec_sj_v1:${year}:${bookId}`;
const emptyDoc = () => ({ students: {}, activities: [] });
const nowIso = () => new Date().toISOString();
const uid = () => `a${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

function readDraft(key) {
  try { return JSON.parse(localStorage.getItem(DRAFT_PREFIX + key) || "{}") || {}; }
  catch { return {}; }
}
function writeDraft(key, pending) {
  try {
    if (Object.keys(pending).length) localStorage.setItem(DRAFT_PREFIX + key, JSON.stringify(pending));
    else localStorage.removeItem(DRAFT_PREFIX + key);
    return true;
  } catch { return false; }
}

// 저장된 칸 중 이번 요청의 초안만 비운다. 다른 탭의 미전송분은 유지한다.
function syncDraft(session, previous) {
  const stored = readDraft(session.draftKey);
  for (const [path, entry] of Object.entries(previous)) {
    if (JSON.stringify(stored[path]) === JSON.stringify(entry)) delete stored[path];
  }
  for (const [path, entry] of Object.entries(session.pending)) {
    if (previous[path] !== entry || !stored[path]) stored[path] = entry;
  }
  return writeDraft(session.draftKey, stored);
}

const recordWrites = new Map();
function useRecordDoc(key, by, owner) {
  const readOnly = useContext(ReadOnlyContext);
  const [doc, setDoc] = useState(null);
  const [pending, setPending] = useState({});
  const [status, setStatus] = useState("idle");
  const [error, setError] = useState("");
  const [savedAt, setSavedAt] = useState("");
  const [conflicts, setConflicts] = useState([]);
  const [attempt,retry] = React.useReducer(n=>n+1,0);
  // 반 또는 작성자를 바꿔도 이전 요청은 해당 문서와 작성자의 초안만 처리한다.
  const session = useMemo(() => ({
    active:false, pending:{}, timer:null, flight:null, latest:null, conflicts:[],
    draftKey: key + ":writer:" + encodeURIComponent(owner || by),
  }), [key, readOnly, by, owner]);
  const review = useCallback(current => {
    session.latest = current;
    session.conflicts = recordConflicts(current, session.pending);
    if (session.active) {
      setDoc(current); setConflicts(session.conflicts); setSavedAt("");
      if (session.conflicts.length) setStatus("conflict");
    }
    return session.conflicts.length > 0;
  }, [session]);
  const save = useCallback(() => {
    if (!key || readOnly || !session.latest || session.conflicts.length) return Promise.resolve(false);
    if (session.flight) return session.flight;
    if (!Object.keys(session.pending).length) return Promise.resolve(true);
    window.clearTimeout(session.timer);
    const flush = async () => {
      while (Object.keys(session.pending).length) {
        const snapshot = session.pending;
        if (session.active) setStatus("saving");
        let result, conflictDoc;
        try {
          result = await updateStorage(key, emptyDoc(), current => {
            try { return applyPending(current, snapshot, by); }
            catch (err) {
              if (err.recordConflict) conflictDoc = current;
              throw err;
            }
          }, { requireLoaded:true });
        } catch (err) { result = { ok:false, error:err?.message }; }
        if (!result?.ok) {
          window.clearTimeout(session.timer);
          if (conflictDoc) {
            // 트랜잭션이 다시 실행돼도 마지막으로 읽은 시점까지 확인한다.
            if (review(conflictDoc)) return false;
            continue;
          }
          if (session.active) {
            setStatus("error"); setError(result?.error || "저장하지 못했어요.");
            session.timer = window.setTimeout(save, 10000);
          }
          return false;
        }
        const previous = session.pending;
        session.pending = remainingDrafts(previous, snapshot);
        const stored = syncDraft(session, previous);
        session.latest = result.value;
        if (session.active) {
          setPending(session.pending); setDoc(result.value);
          setError(stored ? "" : "이 브라우저의 임시본을 정리하지 못했습니다.");
          setSavedAt(nowIso()); setStatus("saved");
        }
      }
      return true;
    };
    session.flight = flush().finally(() => {
      if (recordWrites.get(key) === session.flight) recordWrites.delete(key);
      session.flight = null;
    });
    recordWrites.set(key, session.flight);
    return session.flight;
  }, [key, by, readOnly, session, review]);

  useEffect(() => {
    let alive = true;
    session.active = true;
    setDoc(null); setPending({}); setConflicts([]); setStatus(key ? "loading" : "idle"); setError(""); setSavedAt("");
    if (!key) return () => { session.active = false; };
    async function load() {
      await recordWrites.get(key);
      if (!alive) return;
      const value = await readStorage(key, emptyDoc(), {throwOnError:true});
      if (!alive) return;
      const latest = value && typeof value === "object" ? value : emptyDoc();
      session.pending = readOnly ? {} : readDraft(session.draftKey);
      if (!readOnly && !Object.keys(session.pending).length) {
        // 이전 버전의 기준값 없는 초안은 최신본을 덮지 않고 비교 대상으로 연다.
        const legacy = readDraft(key);
        if (Object.keys(legacy).length) {
          session.pending = legacy;
          if (writeDraft(session.draftKey, legacy)) writeDraft(key, {});
        }
      }
      setPending(session.pending);
      if (review(latest)) return;
      if (Object.keys(session.pending).length) {
        setStatus("dirty"); session.timer = window.setTimeout(save, 300);
      } else setStatus("idle");
    }
    load().catch(() => { if (!alive) return; setStatus("error"); setError("기록을 확인할 수 없습니다. 연결을 확인하고 다시 불러오세요."); });
    return () => {
      alive = false; session.active = false; window.clearTimeout(session.timer);
      if (Object.keys(session.pending).length) save();
    };
  }, [key, readOnly, save, session, attempt, review]);

  // 저장 대기 중에는 화면 기준본을 교체하지 않는다. 저장이 끝나면 구독을
  // 다시 시작해 요청 중 다른 학생에게 반영된 최신 변경까지 가져온다.
  const watching = !!key && !!doc && !Object.keys(pending).length;
  useEffect(() => {
    if (!watching || !session.latest) return;
    return watchStorage(key, emptyDoc(), latest => {
      if (!session.active || session.flight || Object.keys(session.pending).length || !latest) return;
      session.latest = latest;
      setDoc(latest);
    });
  }, [key, watching, session, savedAt]);

  const queue = useCallback((path, value, base, immediate) => {
    if (readOnly || !key || !session.active || !session.latest) return;
    const previous = session.pending;
    session.pending = { ...previous, [path]: { value, at: nowIso(), base } };
    setPending(session.pending);
    setError(syncDraft(session, previous) ? "" : "브라우저에 임시 보관하지 못했습니다. 저장 완료를 확인한 뒤 이동하세요.");
    window.clearTimeout(session.timer);
    if (session.conflicts.length && review(session.latest)) return;
    setStatus("dirty");
    if (immediate) save();
    else session.timer = window.setTimeout(save, SAVE_DELAY_MS);
  }, [key, readOnly, session, save, review]);
  const edit = useCallback((path, value) => {
    const previous = session.pending[path];
    queue(path, value, previous ? previous.base : recordValue(session.latest, path), false);
  }, [session, queue]);
  const resolve = (item, value) => {
    if (session.conflicts.includes(item)) queue(item.path, value, item.base, true);
  };
  const backupDoc = useCallback(() => Object.keys(session.pending).length ? applyPending(session.latest, session.pending, by, { preview:true }) : session.latest, [session, by]);
  const textOf = useCallback((sid, field) => {
    const path = `s|${sid}|${field}`;
    if (pending[path]) return pending[path].value;
    return doc?.students?.[sid]?.[field]?.t || "";
  }, [doc, pending]);
  const metaOf = useCallback((sid, field) => doc?.students?.[sid]?.[field] || null, [doc]);
  const activities = pending.acts ? pending.acts.value : (doc?.activities || []);
  const files = pending.files ? pending.files.value : (doc?.files || []);

  useEffect(() => {
    const onLeave = event => { if (Object.keys(session.pending).length) { save(); event.preventDefault(); event.returnValue = ""; } };
    window.addEventListener("beforeunload", onLeave);
    return () => window.removeEventListener("beforeunload", onLeave);
  }, [save, session]);

  const canOutput = () => !!session.latest && !Object.keys(session.pending).length && !session.flight;
  return { doc, backupDoc, retry, loaded:doc != null && !!session.latest, pending, status, error, savedAt, conflicts, resolve, canOutput, save, edit, textOf, metaOf, activities, files };
}

function RecordCompare({ rec, students }) {
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState(null);
  const dialog = useRef(null);
  const item = rec.conflicts[0];
  useEffect(() => {
    if (!item || !open) return;
    const box = dialog.current;
    box.showModal();
    return () => box.close();
  }, [open, item]);
  if (!item) return null;
  const [, sid, field] = item.path.split("|");
  const student = students.find(s => s.sid === sid);
  const area = RECORD_AREAS[field]?.label || rec.activities.find(a => a.id === field)?.name;
  const label = item.path === "acts" ? "수행평가 활동 목록" : item.path === "files" ? "활동지 목록"
    : [sid === "__cfg" ? "반 공통" : sid, student?.name, area || ({ hope: "진로 희망", [DONE_FIELD]: "기재 완료" }[field] || field)].filter(Boolean).join(" · ");
  const isText = !!area || field === "hope" || field?.startsWith("memo_");
  const final = typed ?? item.local;
  const show = value => Array.isArray(value)
    ? value.map((v, i) => [i + 1, v.name, v.removed && "(숨김)", v.stdSub, v.std?.join(", ")].filter(Boolean).join(" ")).join("\n")
    : field === DONE_FIELD ? (value === "1" ? "기재 완료" : "완료 표시 없음") : value;
  const accept = value => {
    setTyped(null);
    // 다음 칸도 확인해야 하는 경우 같은 창에서 계속 검토한다.
    if (rec.conflicts.length === 1) setOpen(false);
    rec.resolve(item, value);
  };
  return <div className="krw-conflict">
    <div role="alert"><AlertTriangle size={17}/><b>저장 보류 {rec.conflicts.length}건</b><span>{label}</span></div>
    <button type="button" className="krw-btn sec" data-kdn-bare onClick={() => setOpen(true)}>변경 내용 비교</button>
    {open && <dialog ref={dialog} aria-label="생기부 변경 내용 비교" onCancel={() => setOpen(false)}
      onKeyDown={event => {
        if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") event.preventDefault();
        event.stopPropagation();
      }}>
      <h2>변경 내용 비교</h2>
      <p><b>{label}</b>　{item.legacy ? "이전 초안의 작성 기준을 확인할 수 없습니다." : "작성 중에 학교 기록이 변경됐습니다."}</p>
      <div className="krw-conflict-pair">
        {[[item.local, "내 초안"], [item.shared, "학교 기록"]].map(([value, title]) => <section key={title}>
          <b>{title}</b><p>{show(value) || "(빈칸)"}</p>
          <button type="button" data-kdn-bare className="krw-btn sec" onClick={() => isText ? setTyped(value) : accept(value)}>{title} 사용</button>
        </section>)}
      </div>
      {isText && <>
        <div><b>저장할 글</b><span>{neisBytes(final).toLocaleString()} byte</span>
          <button type="button" data-kdn-bare className="krw-btn sec" onClick={() => setTyped([item.local, item.shared].filter(Boolean).join("\n"))}>두 글 합치기</button></div>
        <textarea aria-label="저장할 글" rows={4} value={final} onChange={e => setTyped(e.target.value)} />
      </>}
      <footer>
        <button type="button" data-kdn-bare className="krw-btn sec" onClick={() => setOpen(false)}>나중에 확인</button>
        {isText && <button type="button" data-kdn-bare className="krw-btn pri" onClick={() => accept(final)}>{rec.conflicts.length > 1 ? "선택 후 다음" : "최종본 저장"}</button>}
      </footer>
    </dialog>}
  </div>;
}

function SaveBadge({ rec }) {
  const count = Object.keys(rec.pending).length;
  if (rec.status === "loading") return <span className="krw-save is-load"><Loader2 size={14} className="spin" /> 불러오는 중</span>;
  if (rec.status === "saving") return <span className="krw-save is-busy"><Loader2 size={14} className="spin" /> 저장 중</span>;
  if (rec.status === "conflict") return <span className="krw-save is-err"><AlertTriangle size={14}/> 저장 보류</span>;
  if (rec.status === "error") return <span className="krw-save is-err" title={rec.error}><CloudOff size={14} /> {count ? `저장 안 됨 ${count}칸` : rec.loaded ? "저장 확인 필요" : "조회 실패"}</span>;
  if (count) return <span className="krw-save is-dirty"><Save size={14} /> 곧 저장 <span className="krw-dirty-count">({count}칸)</span></span>;
  if (rec.savedAt) {
    const time = new Date(rec.savedAt).toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit", hour12:false });
    return <span className="krw-save is-ok" title={`저장됨 ${time}`}><Check size={14} /> 저장됨 <span className="krw-saved-time">{time}</span></span>;
  }
  if (writingDesk) return <span className="krw-save is-ok" title="입력한 내용은 자동 저장됩니다"><Check size={14} />자동 저장</span>;
  return <span className="krw-save is-ok" title="서버와 같음"><Check size={14} /> <span className="lb">서버와 같음</span></span>;
}

function ByteMeter({ text, limit, detail = false }) {
  const bytes = neisBytes(text);
  const over = bytes > limit;
  const pct = Math.min(100, Math.round((bytes / limit) * 100));
  if (detail) return <span className={`krw-bytes${over ? " is-over" : pct >= 90 ? " is-near" : ""}`}>
    <i style={{ "--p": `${pct}%` }} />
    <span><b>{bytes.toLocaleString()}</b> / {limit.toLocaleString()} byte</span>
    <span>{charCount(text)}자</span>
    {over && <strong>{(bytes - limit).toLocaleString()} byte 초과</strong>}
  </span>;
  return <span className={`krw-bytes${over ? " is-over" : pct >= 90 ? " is-near" : ""}`}>
    <i style={{ "--p": `${pct}%` }} />
    <b>{bytes.toLocaleString()}</b> / {limit.toLocaleString()} byte · {charCount(text)}자{over ? ` · ${(bytes - limit).toLocaleString()} 초과` : ""}
  </span>;
}

// 점검 '인정': 선생님이 맞다고 본 항목(예: 광고 용어 4P)은 학생마다 기억해 두고, 주의 표시·개수에서 빼요.
// 저장: 반 생기부 자료 's|학번|ok' = ["종류|걸린 글", ...]
const parseOk = raw => { try { const v = JSON.parse(raw || "[]"); return Array.isArray(v) ? v : []; } catch { return []; } };
const activeIssues = (text, ok = []) => checkRecordText(text).filter(item => !ok.includes(issueSig(item)));
function IssueList({ text, ok = [], onToggle = null, covered, findings = null, showPass = true }) {
  const all = useMemo(() => findings ?? checkRecordText(text), [text, findings]);
  const merged = [];
  if (covered && all.length && all.every(item => covered.has(issueSig(item)))) return null;
  all.filter(item => !covered?.has(issueSig(item))).forEach(item => { const found = merged.find(x => x.kind === item.kind && x.match === item.match); if (found) found.count += 1; else merged.push({ ...item, count: 1 }); });
  const active = merged.filter(item => !ok.includes(issueSig(item)));
  const accepted = merged.filter(item => ok.includes(issueSig(item)));
  if (!merged.length && (!text || !showPass)) return null;
  return <>
    {active.length ? <ul className="krw-issues">{active.map((item, index) => <li key={index} className={item.level === "block" ? "is-block" : "is-warn"}>
      <b>{item.level === "block" ? "기재 불가" : "고치기 권장"}</b><span className="k">{item.kind}</span><code>{item.match}</code>{item.count > 1 && <em>×{item.count}</em>}<small>{item.fix}</small>
      {onToggle && <button type="button" data-kdn-bare className="krw-okbtn" title="이 학생에게는 맞는 표현이라 점검에서 빼요(예: 전문 용어). 언제든 취소할 수 있어요." onClick={() => onToggle(issueSig(item), true)}>인정</button>}
    </li>)}</ul> : showPass && <p className="krw-ok"><Check size={13} /> 기재요령 점검 통과{accepted.length ? ` (인정 ${accepted.length}개)` : ""}</p>}
    {accepted.length > 0 && <ul className="krw-issues is-ok">{accepted.map((item, index) => <li key={index}>
      <b>인정함</b><span className="k">{item.kind}</span><code>{item.match}</code><small>선생님이 맞다고 확인한 표현이에요</small>
      {onToggle && <button type="button" data-kdn-bare className="krw-okbtn undo" onClick={() => onToggle(issueSig(item), false)}>취소</button>}
    </li>)}</ul>}
  </>;
}
// texts(영역별 글 목록)를 주면 영역마다 따로 점검해 더해요: 합쳐서 보면 영역 사이 경계(끝맺음 반복 등)에서 없는 지적이 생겨요
function IssueDot({ text = "", texts = null, ok = [], summary }) {
  const s = summary ?? issueSummary((texts || [text]).flatMap(t => activeIssues(t, ok)));
  if (!s.total) return null;
  return <span className={`krw-dot ${s.block ? "is-block" : "is-warn"}`} title={`기재 불가 ${s.block} · 권장 ${s.warn}`}>{s.total}</span>;
}

// ── 인쇄·엑셀 ──────────────────────────────────────────────────────────────
const esc = value => String(value ?? "").replace(/[&<>"]/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[ch]));
// 점검용 인쇄: 학생마다 한 줄(표), 확인 칸 · 번호·이름 · 글 · 바이트. 빈 칸은 '미작성' 한 줄, 점검 결과는 걸릴 때만.
// blocks: [{ group, no, name, sub, complete?, parts: [{ label, text, bytes, limit, issues, lines?: [{ tag, text }] }] }]
// 인쇄: 첫 장은 반 전체 요약표, 이어서 학생마다 한 장(영역별 글 · 바이트 막대 · 점검 내용 · 확인란)
function printRecords({ title, subtitle, blocks, homeroom = false }) {
  const win = window.open("", "_blank");
  if (!win) return false;
  const has = part => !!String(part.text || "").trim();
  const filled = blk => blk.parts.some(has);
  const complete = blk => blk.complete ?? blk.parts.every(has);
  const sum = {
    total: blocks.length,
    done: blocks.filter(complete).length,
    empty: blocks.filter(blk => !filled(blk)).length,
    over: blocks.filter(blk => blk.parts.some(part => part.bytes > part.limit)).length,
    issue: blocks.filter(blk => blk.parts.some(part => part.issues)).length,
  };
  const printedAt = new Date().toLocaleString("ko-KR");
  const bar = part => { const pct = Math.min(100, Math.round((part.bytes / Math.max(1, part.limit)) * 100)); const over = part.bytes > part.limit; return `<div class="meter${over ? " over" : ""}"><i style="width:${pct}%"></i></div><span class="bn${over ? " over" : ""}"><b>${part.bytes.toLocaleString()}</b> / ${part.limit.toLocaleString()} byte${over ? ` · <em>${(part.bytes - part.limit).toLocaleString()} 초과</em>` : ""}</span>`; };
  // 기재 완료로 표시한 학생의 빈 영역은 쓰지 않기로 한 칸이다.
  const blank = blk => complete(blk) ? "해당 없음" : "미작성";
  const body = (part, blk) => {
    if (!has(part)) return `<p class="empty">${blank(blk)}</p>`;
    if (part.lines?.length > 1) return part.lines.map(line => `<p><span class="tag">${esc(line.tag)}</span>${esc(line.text)}</p>`).join("");
    return String(part.text).trim().split(/\n+/).map(line => `<p>${esc(line)}</p>`).join("");
  };
  const issues = part => part.issues ? `<ul class="iss"><li class="h">기재요령 점검</li>${String(part.issues).replace(/^점검:\s*/, "").split(/,\s+(?=[가-힣 ]+ ')/).map(t => `<li>${esc(t)}</li>`).join("")}</ul>` : "";
  const statusOf = blk => !filled(blk) ? ["미작성", "s-empty"] : blk.parts.some(p => p.bytes > p.limit) ? ["한도 초과", "s-over"] : blk.parts.some(p => p.issues) ? ["점검 필요", "s-warn"] : complete(blk) ? ["기재 완료", "s-ok"] : ["작성 중", "s-part"];
  const many = blocks.length > 1;
  const labels = Array.from(new Set(blocks.flatMap(blk => blk.parts.map(p => p.label))));
  const summary = many ? `<section class="page cover">
    <header class="top"><h1>${esc(title)}</h1><span>${esc(subtitle)}<br>출력 ${esc(printedAt)}</span></header>
    <div class="sum"><span>학생 <b>${sum.total}</b>명</span><span>기재 완료 <b>${sum.done}</b></span><span>미작성 <b>${sum.empty}</b></span><span class="${sum.over ? "warn" : ""}">한도 초과 <b>${sum.over}</b></span><span class="${sum.issue ? "warn" : ""}">점검 필요 <b>${sum.issue}</b></span></div>
    <table class="ov"><thead><tr><th class="c">확인</th><th>학생</th>${labels.map(l => `<th class="c">${esc(l)}</th>`).join("")}<th class="c">상태</th><th class="c">쪽</th></tr></thead><tbody>
    ${blocks.map((blk, n) => { const [st, cls] = statusOf(blk); return `<tr><td class="c"><span class="box"></span></td><td><b>${esc(blk.no)}</b> ${esc(blk.name)}${blk.group && labels.length === 1 ? `<small> ${esc(blk.group)}</small>` : ""}</td>${labels.map(l => { const part = blk.parts.find(p => p.label === l); if (!part) return `<td class="c">-</td>`; return `<td class="c ${!has(part) ? "dim" : part.bytes > part.limit ? "bad" : part.issues ? "warn" : ""}">${has(part) ? `${part.bytes.toLocaleString()}${part.issues ? " ⚠" : ""}` : "·"}</td>`; }).join("")}<td class="c"><span class="st ${cls}">${st}</span></td><td class="c">${n + 2}</td></tr>`; }).join("")}
    </tbody></table>
    <p class="legend">기재 완료는 글이 있고 선생님이 기재 완료로 표시한 학생 수입니다. 한도 초과와 기재요령 점검 필요는 별도로 셉니다. 숫자는 나이스 바이트입니다.</p>
  </section>` : "";
  const pages = blocks.map((blk, n) => { const [st, cls] = statusOf(blk); return `<section class="page">
    <header class="top sm"><span>${esc(title)}${blk.group ? ` · ${esc(blk.group)}` : ""}</span><span>${many ? `${n + 1} / ${blocks.length}` : esc(printedAt)}</span></header>
    <div class="who"><div><strong><em>${esc(blk.no)}</em> ${esc(blk.name)}</strong><small>${esc(blk.sub || "")}</small></div><span class="st ${cls}">${st}</span><div class="sign"><span class="box"></span> 확인 <i></i></div></div>
    ${blk.parts.map(part => `<article class="area${has(part) ? "" : " is-empty"}${part.bytes > part.limit ? " is-over" : ""}">
      <div class="ah"><h3>${esc(part.label)}</h3>${has(part) ? bar(part) : ""}</div>
      <div class="tx">${body(part, blk)}</div>${issues(part)}
    </article>`).join("")}
    <div class="memo"><span>메모</span></div>
  </section>`; }).join("");
  win.document.write(`<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>${esc(title)}</title><style>
  @page{size:A4;margin:13mm 13mm 14mm}*{box-sizing:border-box}body{margin:0;font-family:"Pretendard","Noto Sans KR","Malgun Gothic",sans-serif;color:#17181d;font-size:10.5pt;line-height:1.7}
  .page{break-after:page;page-break-after:always;display:flex;flex-direction:column;gap:10px;min-height:calc(297mm - 27mm)}.page:last-child{break-after:auto;page-break-after:auto}
  .top{display:flex;justify-content:space-between;align-items:flex-end;gap:12px;padding-bottom:6px;border-bottom:2px solid #17181d}.top h1{margin:0;font-size:15pt}.top span{font-size:8.5pt;color:#5b606b;text-align:right}
  .top.sm{border-bottom:1px solid #c9c5bd;padding-bottom:4px}.top.sm span{font-size:8.5pt;text-align:left}.top.sm span:last-child{text-align:right}
  .sum{display:flex;flex-wrap:wrap;gap:6px 18px;font-size:9.5pt;color:#3d4048}.sum b{font-size:11pt;color:#17181d}.sum .warn b{color:#b42318}
  table.ov{width:100%;border-collapse:collapse;font-size:9.5pt}table.ov th{padding:5px 6px;border-top:1.5px solid #17181d;border-bottom:1px solid #17181d;font-size:8.5pt;text-align:left;color:#3d4048}table.ov td{padding:5px 6px;border-bottom:1px solid #e1ded7}table.ov tr{break-inside:avoid}
  table.ov .c{text-align:center}table.ov td.bad{color:#b42318;font-weight:800}table.ov td.warn{color:#b45309;font-weight:700}table.ov td.dim{color:#b5b9c1}table.ov small{color:#8a8f99;font-size:8pt}
  .box{display:inline-block;width:4.2mm;height:4.2mm;border:1px solid #5b606b;border-radius:1mm;vertical-align:-1mm}
  .st{display:inline-block;padding:1px 8px;border-radius:99px;font-size:8.5pt;font-weight:800;white-space:nowrap}.s-ok{background:#e7f6ec;color:#15803d}.s-part{background:#eef2f7;color:#475569}.s-empty{background:#f1f1f1;color:#6b7280}.s-over{background:#fdecea;color:#b42318}.s-warn{background:#fff4e0;color:#b45309}
  .legend{margin:0;font-size:8.5pt;color:#6b7280}
  .who{display:flex;align-items:center;gap:12px;padding:10px 14px;border-radius:10px;background:#f4f3f0}.who>div:first-child{flex:1}.who strong{display:block;font-size:15pt;line-height:1.3}.who strong em{font-style:normal;color:#c2410c;margin-right:4px}.who small{font-size:8.5pt;color:#6b7280}
  .sign{display:flex;align-items:center;gap:6px;font-size:9pt;color:#3d4048}.sign i{display:inline-block;width:26mm;border-bottom:1px solid #9a968e;height:5mm}
  .area{border:1px solid #d9d6cf;border-radius:10px;padding:10px 14px 12px;break-inside:avoid}.area.is-over{border-color:#e8a29b}
  .ah{display:flex;flex-wrap:wrap;align-items:center;gap:6px 12px;padding-bottom:6px;margin-bottom:6px;border-bottom:1px solid #ece9e3}.ah h3{margin:0;font-size:11pt;color:#c2410c}
  .meter{flex:1;min-width:30mm;height:2.2mm;border-radius:2mm;background:#ece9e3;overflow:hidden}.meter i{display:block;height:100%;background:#4f8a6b}.meter.over i{background:#b42318}
  .bn{font-size:8.5pt;color:#5b606b;font-variant-numeric:tabular-nums;white-space:nowrap}.bn b{color:#17181d;font-size:10pt}.bn.over b,.bn em{color:#b42318;font-style:normal;font-weight:800}
  .tx p{margin:0 0 4px;text-align:justify;word-break:keep-all;overflow-wrap:anywhere}.tx p:last-child{margin-bottom:0}.tx .tag{display:inline-block;margin-right:6px;padding:0 5px;border:1px solid #d9d6cf;border-radius:3px;font-size:8pt;color:#5b606b;vertical-align:1px}
  .tx .empty{color:#9aa0ab}
  ul.iss li.h{list-style:none;margin-left:-14px;font-weight:800}ul.iss{margin:8px 0 0;padding:6px 10px 6px 24px;border-radius:6px;background:#fdf3f1;border:1px solid #dfaaa4;font-size:8.5pt;color:#912018}ul.iss li{margin:1px 0}
  .memo{flex:1;min-height:22mm;border:1px dashed #c9c5bd;border-radius:10px;padding:6px 12px;font-size:8.5pt;color:#9aa0ab}
  @media screen{body{background:#e9e7e2}.page{width:210mm;min-height:297mm;margin:10mm auto;padding:13mm;background:#fff;box-shadow:0 4px 20px rgba(0,0,0,.12)}}
  ${homeroom ? homeroomPrintStyle : ""}
  </style></head><body>${summary}${pages}${homeroom ? "" : "<script>window.onload=()=>setTimeout(()=>window.print(),300)<\/script>"}</body></html>`);
  win.document.close();
  if (homeroom) {
    const doc = win.document;
    doc.fonts.ready.then(() => {
      if (win.closed) return;
      layoutHomeroomPrint(doc);
      win.print();
    });
  }
  return true;
}
async function exportXlsx(fileName, sheets) {
  const mod = await import("xlsx-js-style");
  const XLSX = mod.default?.utils ? mod.default : mod;
  const wb = XLSX.utils.book_new();
  sheets.forEach(({ name, header, rows, widths }) => {
    const ws = XLSX.utils.aoa_to_sheet([header, ...rows]);
    ws["!cols"] = widths.map(wch => ({ wch }));
    const range = XLSX.utils.decode_range(ws["!ref"] || "A1");
    for (let r = range.s.r; r <= range.e.r; r += 1) for (let c = range.s.c; c <= range.e.c; c += 1) {
      const cell = ws[XLSX.utils.encode_cell({ r, c })];
      if (!cell) continue;
      cell.s = { alignment: { vertical: "top", wrapText: true, horizontal: r === 0 ? "center" : undefined }, font: r === 0 ? { bold: true } : undefined, fill: r === 0 ? { fgColor: { rgb: "F3F2EF" } } : undefined };
    }
    XLSX.utils.book_append_sheet(wb, ws, name.slice(0, 31));
  });
  const data = XLSX.write(wb, { bookType: "xlsx", type: "array" });
  const blob = new Blob([data], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = fileName; document.body.appendChild(a); a.click(); a.remove();
  window.setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
function downloadJson(fileName, data) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = fileName; document.body.appendChild(a); a.click(); a.remove();
  window.setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
const issueLine = (text, ok = []) => { const list = activeIssues(text, ok); return list.length ? `점검: ${list.slice(0, 6).map(item => `${item.kind} '${item.match}'`).join(", ")}${list.length > 6 ? ` 외 ${list.length - 6}건` : ""}` : ""; };

// 인쇄·PDF와 엑셀을 따로: 단추 두 개, 누르면 범위(지금 학생 · 반 전체 …)를 골라요
function PrintMenu({ onPick, scopes, busy }) {
  const [open, setOpen] = useState("");
  const box = useRef(null);
  useEffect(() => { if (!open) return undefined; const out = e => { if (!box.current?.contains(e.target)) setOpen(""); }; const key = e => { if (e.key === "Escape") setOpen(""); }; document.addEventListener("mousedown", out); document.addEventListener("keydown", key); return () => { document.removeEventListener("mousedown", out); document.removeEventListener("keydown", key); }; }, [open]);
  const menu = (kind, icon, label, title) => <div className="krw-menu">
    <button type="button" data-kdn-bare onClick={() => setOpen(v => (v === kind ? "" : kind))} disabled={busy} title={title} aria-label={label} aria-haspopup="menu" aria-expanded={open === kind} className="sec">{icon}<span className="lb">{label}</span></button>
    {open === kind && <div className="krw-menu-pop" role="menu">
      {scopes.map(([key, text]) => <button key={key} type="button" data-kdn-bare role="menuitem" className="one" onClick={() => { setOpen(""); onPick(key, kind); }}>{icon}{text}</button>)}
      {kind === "print" && <small>PDF는 인쇄 창에서 '대상: PDF로 저장'을 고르면 돼요.</small>}
    </div>}
  </div>;
  return <span className="krw-menus" ref={box}>{menu("print", <Printer size={15} />, "인쇄·PDF", "인쇄하거나 PDF로 저장")}{menu("xlsx", <FileSpreadsheet size={15} />, "엑셀", "엑셀 파일로 받기")}</span>;
}

const AREA_COLOR = { autonomy: "#4a6fa5", career: "#4f8a6b", behavior: "#8a6aa8", subject: "#d0612a" };
const ACT_COLORS = ["#d0612a", "#4a6fa5", "#4f8a6b", "#8a6aa8", "#b3794b", "#4d8a94", "#a08a3c", "#6b6fa8"];
const actColor = (acts, id) => ACT_COLORS[Math.max(0, acts.findIndex(act => act.id === id)) % ACT_COLORS.length];
const todayLabel = () => { const d = new Date(); return `${d.getMonth() + 1}.${d.getDate()}`; };

// 자주 쓰는 저장·출력은 항상 보이고, 일괄 작업은 이름과 함께 펼친다.
function RecordTools({ children }) {
  const compact = writingDesk;
  const ref = useRef(null);
  useEffect(() => {
    if (!ref.current) return;
    const outside = event => {
      if (ref.current?.open && !ref.current.contains(event.target)) ref.current.open = false;
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
    };
  }, [compact]);
  if (!compact) return children;
  const close = () => { ref.current.open = false; ref.current.querySelector("summary").focus(); };
  return <details className="krw-tools" ref={ref} data-tour="rw-tools"
    onKeyDown={event => { if (event.key === "Escape" && ref.current.open) close(); }}>
    <summary>더보기 <ChevronDown size={14} /></summary>
    <div className="krw-tools-menu" onClick={event => { if (event.target.closest("button")) close(); }}>{children}</div>
  </details>;
}

// 저장 상태는 접지 않는다. 좁은 화면에서도 저장 오류와 미반영 항목을 바로 볼 수 있다.
function WriterActions({ children, status, rosterRef }) {
  const [open, setOpen] = useState(false);
  const id = React.useId();
  if (!writingDesk) return <div className="krw-operations">{status}{children}</div>;
  return <div className="krw-operations">
    <span className="krw-roster-slot" ref={rosterRef} />
    {status}
    <button type="button" data-kdn-bare className="krw-output-toggle" onKeyDown={event => { if (event.key === "Escape") setOpen(false); }} aria-expanded={open}
      aria-controls={id} onClick={() => setOpen(v => !v)}>저장·출력 <ChevronDown size={14}/></button>
    <div className="krw-output-options" id={id}>{children}</div>
  </div>;
}

function CopyBtn({ text, label = "복사" }) {
  const [done, setDone] = useState(false);
  return <button type="button" data-kdn-bare className="krw-mini" disabled={!String(text || "").trim()} title="이 칸 글 복사" onClick={async () => { try { await navigator.clipboard.writeText(String(text || "").trim()); setDone(true); window.setTimeout(() => setDone(false), 1400); } catch { /* 복사 권한이 없으면 무시 */ } }}>{done ? <Check size={12} /> : <Copy size={12} />} {done ? "복사됨" : label}</button>;
}

// 접기 상태는 편집 중인 화면 안에서만 기억한다. 기재 내용·활동 목록·출력에는 관여하지 않는다.
function useFieldFolds(scope, sid) {
  const [states, setStates] = useState(() => new Map());
  const key = JSON.stringify([scope, sid]);
  const choices = states.get(key);
  const change = entries => setStates(prev => {
    const updated = new Map(prev.get(key));
    for (const [id, open] of entries) updated.set(id, open);
    return new Map(prev).set(key, updated);
  });
  const expanded = (id, initial) => choices?.get(id) ?? initial;
  const field = (id, initial = true, defaults = []) => {
    const open = expanded(id, initial);
    return {
      open,
      toggle: () => change([...defaults, [id, !open]]),
      // 지우기·다시 쓰기 도중에는 빈칸이어도 닫지 않는다.
      pin: () => { if (!choices?.has(id)) change([...defaults, [id, true]]); },
    };
  };
  return { field, change, expanded };
}

function FoldField({ fold, label, text, tag, color, limit, check, ok, covered, onToggle, metaLine, fixButton, children }) {
  const id = React.useId();
  const bytes = neisBytes(tag ? text.trim() : text);
  const hasText = !!text.trim();
  // 제목과 상세가 같은 점검 결과를 사용한다. 총합본에 표시한 경고는 본문에 중복하지 않는다.
  const findings = useMemo(() => check && hasText ? checkRecordText(text) : [], [check, hasText, text]);
  const warn = findings.some(item => !ok.includes(issueSig(item)));
  const accepted = !warn && findings.length ? new Set(findings.map(issueSig)).size : 0;
  const moveHeader = event => {
    if (event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) return;
    const headings = [...event.currentTarget.closest(".krw-writing-fields, .krw-activity-list").querySelectorAll(".krw-fold-toggle")];
    const current = headings.indexOf(event.currentTarget);
    const next = { ArrowLeft: current - 1, ArrowUp: current - 1, ArrowRight: current + 1, ArrowDown: current + 1, Home: 0, End: headings.length - 1 }[event.key];
    if (!Number.isInteger(next)) return;
    event.preventDefault();
    headings[(next + headings.length) % headings.length]?.focus();
  };
  return <div className="krw-field krw-fold" data-open={fold.open} style={{ "--c": color }}>
    <button type="button" data-kdn-bare className="krw-fold-toggle" aria-controls={id} aria-expanded={fold.open}
      onClick={fold.toggle} onKeyDown={moveHeader}>
      <ChevronDown size={17} aria-hidden="true" />
      {tag ? <span className="krw-fold-num">{tag}</span> : <span className="krw-fold-num">{String(HOMEROOM_AREAS.findIndex(key => RECORD_AREAS[key].label === label) + 1).padStart(2, "0")}</span>}
      <strong>{label}</strong>
      <span className="krw-fold-meta" data-filled={hasText}>
        {check && hasText && (warn
          ? <span className="krw-fold-alert"><AlertTriangle size={15} aria-hidden="true" />점검 필요</span>
          : <span className="krw-fold-pass" title={accepted ? "기재요령 점검 통과 · 인정 " + accepted + "건" : "기재요령 점검 통과"}>
              <Check size={15} aria-hidden="true" />{accepted ? "인정 " + accepted + "건" : "점검 통과"}
            </span>)}
        {hasText ? <span className={bytes > limit ? "krw-fold-bytes over" : "krw-fold-bytes"}>{bytes.toLocaleString()}{!tag && " / " + limit.toLocaleString()} B</span> : "미작성"}
      </span>
    </button>
    <div className="krw-fold-body" id={id} hidden={!fold.open} onFocus={fold.pin}>
      {!!findings.length && <IssueList text={text} ok={ok} covered={covered} onToggle={onToggle} findings={findings} showPass={false} />}
      {children}
      {(hasText || fixButton) && <div className="krw-fold-foot">
        {hasText && metaLine}
        {!tag && hasText && <span className="rw-count">{charCount(text)}자{bytes > limit && ` · ${(bytes - limit).toLocaleString()} B 초과`}</span>}
        {fixButton}
        {hasText && <CopyBtn text={text} />}
      </div>}
    </div>
  </div>;
}

function Field({ fold, label, text, limit, onChange, check, rows = 6, readOnly = false, meta, hint = "", color = "#ea580c", tag = "", share = null, ok = [], onOk = null, writing = false, openEntry = null, note = null, covered, budget }) {
  const locked = useContext(ReadOnlyContext) || readOnly;
  const fixed = autoFixRecordText(text);
  const metaLine = meta?.at && <small>{meta.by ? `${meta.by} · ` : ""}{new Date(meta.at).toLocaleString("ko-KR", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" })}</small>;
  const fixButton = !locked && fixed !== text && <button type="button" data-kdn-bare className="krw-fix" title="가운데점·둥근 따옴표·물결·대괄호·겹친 띄어쓰기, 기간이 있는 줄의 학기 표기를 기재요령대로 고쳐요" onClick={() => onChange?.(fixed)}><Wand2 size={13} /> 기호 자동 고치기</button>;
  const input = <textarea aria-label={label} value={text} rows={rows} readOnly={locked} spellCheck={false} onChange={event => onChange?.(event.target.value)} placeholder={locked ? "" : writing ? `${hint || label} 입력` : `${hint || label} 내용을 적어 주세요. 자동으로 저장돼요.`} />;
  const batchEntry = !!openEntry && writingDesk;
  const findings = useMemo(() => batchEntry && check && text.trim() ? checkRecordText(text) : [], [batchEntry, check, text]);
  if (batchEntry) return <article className="krw-field rw-batch-row" aria-label={label}>
    <div className="rw-batch-label">
      <button type="button" data-kdn-bare onClick={openEntry} title={`${label} 학생별 보기`}>{label}<ChevronRight size={16} /></button>
      {check && text.trim() && !findings.some(item => !ok.includes(issueSig(item))) && <span className="rw-pass"><Check size={14} />점검 통과</span>}
    </div>
    <div className="rw-batch-editor">
      {check && <IssueList text={text} ok={ok} findings={findings} showPass={false} onToggle={locked ? null : onOk} />}
      {input}
      <div className="rw-batch-notes">
        {metaLine}
        {fixButton}
        {text.trim() && <CopyBtn text={text} />}
      </div>
    </div>
    <div className="rw-batch-bytes">
      {budget || <ByteMeter text={text} limit={limit} detail />}
      {share && <small>활동 {neisBytes(text).toLocaleString()} B{share.total ? ` · 합계의 ${Math.round(neisBytes(text) / share.total * 100)}%` : ""}</small>}
    </div>
  </article>;
  if (fold) return <FoldField {...{ fold, label, text, tag, color, limit, check, ok, covered, metaLine, fixButton }}
    onToggle={locked ? null : onOk}>
    {input}
  </FoldField>;
  return <div className="krw-field" style={{ "--c": color }}>
    <div className="krw-field-hd">{tag && <span className="krw-chip">{tag}</span>}<b>{label}</b>{!writing && metaLine}
      {text.trim() && <CopyBtn text={text} />}
      {!writing && fixButton}
      {share ? <span className="krw-part" title="이 활동 바이트 (한도는 총합본 기준)"><b>{neisBytes(text).toLocaleString()}</b> byte{share.total ? <span>{` · 합계의 ${Math.round((neisBytes(text) / share.total) * 100)}%`}</span> : null}</span> : <ByteMeter text={text} limit={limit} />}</div>
    {input}
    {writing ? <div className="krw-field-status">
      {check && <IssueList text={text} ok={ok} onToggle={locked ? null : onOk} />}
      {note}{fixButton}{metaLine}
    </div> : check && <IssueList text={text} ok={ok} onToggle={locked ? null : onOk} />}
  </div>;
}

// 과세특 합계 바이트: 활동별로 써도 한도는 총합본(줄바꿈 포함) 하나라서, 남은 바이트를 크게 보여 줍니다.
function TotalBudget({ acts, texts, limit, compact = false }) {
  const total = neisBytes(mergeActivities(acts, texts));
  const left = limit - total;
  const parts = acts.map(act => ({ id: act.id, name: act.name, bytes: neisBytes(String(texts[act.id] || "").trim()), color: actColor(acts, act.id) })).filter(part => part.bytes);
  const breaks = Math.max(0, parts.length - 1) * 2;
  const tone = left < 0 ? "is-over" : left <= limit * 0.1 ? "is-near" : "";
  return <div className={`krw-budget ${tone}${compact ? " is-compact" : ""}`}>
    <div className="nums"><span className="lab">과세특 합계</span><b>{total.toLocaleString()}</b><span className="of">/ {limit.toLocaleString()} byte</span>
      <span className="left">{left >= 0 ? <>남은 <b>{left.toLocaleString()}</b></> : <><b>{(-left).toLocaleString()}</b> 초과</>}</span></div>
    <div className="bar" role="img" aria-label={`합계 ${total}바이트, 한도 ${limit}바이트`}>
      {parts.map(part => <i key={part.id} title={`${part.name} ${part.bytes.toLocaleString()} byte`} style={{ width: `${Math.min(100, (part.bytes / limit) * 100)}%`, background: part.color }} />)}
      {breaks > 0 && <i className="br" title={`활동 사이 줄바꿈 ${breaks} byte`} style={{ width: `${(breaks / limit) * 100}%` }} />}
    </div>
    {!compact && parts.length > 0 && <div className="legend">{parts.map(part => <span key={part.id}><i style={{ background: part.color }} />{part.name} {part.bytes.toLocaleString()}</span>)}{breaks > 0 && <span className="muted">줄바꿈 {breaks}</span>}</div>}
  </div>;
}

const VIEWS = [["student", "학생별", "명단에서 학생을 골라 한 명씩", Rows3], ["table", "한눈에 표", "반 전체를 표로 보며 바로 고치기", Table2], ["area", "영역별 몰아쓰기", "한 영역을 반 전체 학생 차례로", LayoutGrid]];

// ── 사용법: 처음엔 단계별 스포트라이트 안내(모의고사 분석과 같은 방식), '?'를 누르면 가이드라인 창 ──
const TOUR_STEPS = [
  { target: "rw-tabs", title: "업무 선택", body: "학급담임에서 자율·자치, 진로활동, 행동특성을 작성합니다. 교과담임에서는 과목과 반을 골라 과세특을 작성합니다." },
  { target: "rw-views", title: "보는 형태 고르기", body: "학생별로 작성하거나 한눈에 표로 반 전체를 확인합니다. 학급담임은 영역별 모아보기에서 자율·자치, 진로활동, 행발을 선택하면 해당 영역의 글을 학생 순서대로 볼 수 있습니다." },
  { target: "rw-bar", title: "학생 필터와 출력", body: "미완료, 한도 초과, 점검 필요, 행사 미확인을 골라 학생을 찾습니다. 오른쪽에서 저장하거나 인쇄·PDF와 엑셀을 선택합니다." },
  { target: "rw-tools", title: "더보기", body: "행사, 문장 비교, 백업, 나이스 반영, 교과 엑셀과 일괄 지우기는 여기서 열어요. 사용할 수 있는 항목은 담당 업무에 따라 달라요." },
  { target: "rw-evbtn", title: "부서 행사 세특 · 반 전체 한 번에", body: "부서에서 보낸 행사 특기사항을 고르면 우리 반 학생 모두의 자율·자치 / 진로 칸에 한 번에 들어가요. 행사별로 몇 명을 확인했는지도 여기서 봐요." },
  { target: "rw-neis", title: "나이스 파일 반영", body: "나이스에서 바이트를 줄이는 등 고친 글을, 나이스에서 내려받은 엑셀(영역별)로 다시 맞춰요. 달라진 칸만 비교해 골라 바꾸고, 바꾸기 전에 백업 파일을 받아요." },
  { target: "rw-clear", title: "특기사항 일괄 지우기", body: "지금 학생 또는 반 전체의 칸을 영역(교과는 활동)별로 골라 한 번에 지워요. 지우기 전에 반 자료 백업 파일을 받아 두고, 누가기록·소감문은 지우지 않아요." },
  { target: "rw-sjx", title: "과세특 엑셀(교과)", body: "활동마다 칸이 나뉜 엑셀 양식을 받고, 이미 엑셀로 쓴 글을 올려 활동 칸에 한 번에 채워요. 엑셀 칸 이름이 활동 이름과 같으면 그 활동에, 없으면 새 활동으로 넣어요." },
  { target: "rw-acts", title: "수행평가 활동 만들기(교과)", body: "활동을 추가해 활동별로 나눠 쓰면 총합본이 줄을 바꿔 자동으로 합쳐져요. 다른 반 목록은 '가져오기'로 복사하고, 활동마다 2022 성취기준을 연결할 수 있어요." },
  { target: "rw-focus", title: "영역별 작성", body: "영역별로 사용한 바이트와 행사 수를 봅니다. 모두 보기를 누르면 세 영역을 함께 편집할 수 있습니다." },
  { target: "rw-events", title: "학생별 행사", body: "행사를 열면 영역별로 내용을 확인하고 칸에 넣거나 뺄 수 있습니다. 되돌리기를 누르면 다시 미확인이 됩니다." },
  { target: "rw-pane", title: "집중 모드와 학생 이동", body: "집중 모드로 명단과 작성 근거를 숨기고 Esc로 돌아옵니다. 영역이나 활동을 일부만 쓰고 마칠 학생은 기재 완료를 누릅니다. 다음 미완료는 현재 목록에서 완료하지 않은 다음 학생의 첫 빈칸으로 이동합니다. Alt+↑/↓로 앞뒤 학생을 봅니다." },
  { target: "rw-side", title: "작성 근거", body: "누가기록, AI 도우미, 소감문, 활동지를 엽니다. 작성 근거를 접었다가 다시 열면 선택한 학생의 자료가 보입니다." },
  { target: "rw-total", title: "총합본 · 복사", body: "활동 순서대로 합친 글을 확인하고 ‘나이스용 복사’를 누르세요." },
  { target: "rw-check", title: "기재요령 점검", body: "빨간 '기재 불가'(특수기호·대학명·상호명·대회 등)는 꼭 고치고, 주황 '고치기 권장'(과거형·학생 입장 표현·문장 끝)도 살펴요." },
  { target: "rw-help", title: "가이드라인은 언제든 '?'에서", body: "기재요령 요약, 교사 입장 맺음말 예시, 쓰기 팁, 이 안내를 다시 볼 수 있어요." },
];
function HelpDialog({ onClose, onTour }) {
  useEffect(() => { const onKey = event => { if (event.key === "Escape") onClose(); }; window.addEventListener("keydown", onKey); return () => window.removeEventListener("keydown", onKey); }, [onClose]);
  return <div className="krw-modal" role="dialog" aria-modal="true" aria-label="생기부 작성 가이드라인" onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
    <div className="krw-modal-box krw-help">
      <header><b><HelpCircle size={18} /> 생기부 작성 가이드라인</b><div className="acts"><button type="button" data-kdn-bare className="krw-btn" onClick={onTour}>단계별 안내 다시 보기</button><button type="button" data-kdn-bare className="x" onClick={onClose} aria-label="닫기"><X size={18} /></button></div></header>
      <section><h4>이렇게 쓰면 빨라요 <small>담임 기준 순서</small></h4><ol className="tips">
        <li><b>행사 세특 한 번에</b> — 위쪽 '행사' 버튼에서 부서 행사를 골라 반 전체 칸에 넣고, 학생마다 고쳐 써요. 확인하지 않은 행사는 학생 목록에 ‘남음’으로 표시돼요.</li>
        <li><b>소감문 담기</b> — 자료 칸 '소감문'에서 '반 전체 담기'로 학생 글을 영역별 누가기록에 모아 둬요.</li>
        <li><b>영역 탭으로 하나씩</b> — 자율·자치 / 진로 / 행발 탭을 골라 한 영역씩 써요. 누가기록·AI 도우미도 그 영역으로 맞춰져요.</li>
        <li><b>AI 도우미</b> — '고르기'로 누가기록·소감문·성취기준을 골라 요청문을 만들고, 받은 답은 '답 점검'에서 바이트·기재요령을 확인해요.</li>
        <li><b>나이스와 맞추기</b> — 나이스에서 고친 글은 '나이스 반영'에 나이스 엑셀을 올려 달라진 칸만 골라 다시 가져와요.</li>
        <li><b>마무리 점검</b> — '점검 필요' · '한도 초과' 거르기와 '같은 문장'으로 반 전체를 훑고, '점검' 탭에서 엑셀로 한 번 더 봐요.</li>
      </ol></section>
      <section><h4>꼭 지킬 기재요령 <small>2026.05.08 광덕고 연수 자료</small></h4><ul>{RECORD_GUIDE.rules.map(rule => <li key={rule}>{rule}</li>)}</ul></section>
      <section><h4>교사 입장 맺음말 예시 <small>눌러서 복사</small></h4><div className="ends">{RECORD_GUIDE.endings.map(item => <button key={item} type="button" data-kdn-bare onClick={() => navigator.clipboard?.writeText(item.replace(/^~/, ""))}>{item}</button>)}</div></section>
      <section><h4>교과세특 쓰는 틀 <small>교육부·시도교육청 교과세특 연수 자료(2022.12)</small></h4><ul className="tips">
        <li><b>학생의 성취수준</b> — 성취기준에 비추어 학생이 도달한 수준을 포괄적으로</li>
        <li><b>수행 과정 및 결과</b> — 평가 과제에서 관찰한 구체적인 과정과 결과(성취수준 판단의 근거)</li>
        <li><b>교과역량</b> — 수업·평가에서 드러난 역량</li>
        <li><b>교사 총평</b> — 특정 성취기준에 국한되지 않고 수업 중 꾸준히 관찰한 학생 특성</li>
        <li>과목별 예시는 AI 도우미 '④ 기재 예시'에서 볼 수 있어요(2015 개정 기준, 평가 과제 하나에 대한 기록 예시).</li>
      </ul></section>
      <section><h4>쓰기 팁</h4><ul className="tips">{RECORD_GUIDE.tips.map(tip => <li key={tip}>{tip}</li>)}</ul></section>
      <p className="keys">단축키 <kbd>Alt</kbd>+<kbd>↓</kbd>/<kbd>↑</kbd> 다음·이전 학생 · <kbd>Ctrl</kbd>+<kbd>S</kbd> 바로 저장 · <kbd>Esc</kbd> 창 닫기</p>
    </div>
  </div>;
}

// ── 자료 칸: 누가기록 · 활동지 ────────────────────────────────────────────
async function fileUrl(file) {
  if (file.url) return file.url;
  if (!file.dataKey) return "";
  const stored = await readStorage(file.dataKey, null);
  if (!stored?.dataUrl) throw new Error("파일을 찾지 못했어요.");
  const blob = await (await fetch(stored.dataUrl)).blob();
  return URL.createObjectURL(blob);
}
// 누가기록 갈래: 공통 · 수업 태도 · 활동(영역)별. 예전 '누가기록'은 공통(memo)으로 그대로 보여요.
// ── 2022 개정 교육과정 성취기준 ─────────────────────────────────────────────
function useStandards(enabled = true) {
  const [state, setState] = useState({ data: null, error: "" });
  useEffect(() => {
    if (!enabled || state.data) return undefined;
    let alive = true;
    loadStandards().then(data => { if (alive) setState({ data, error: "" }); }).catch(error => { if (alive) setState({ data: null, error: error?.message || "불러오지 못했어요." }); });
    return () => { alive = false; };
  }, [enabled]); // eslint-disable-line react-hooks/exhaustive-deps
  return state;
}

// 성취기준 찾아보기·고르기 창: picked가 있으면 체크해서 활동에 연결, 없으면 찾아보기만
function StandardsModal({ subjectName = "", grade = "", semester = "", picked = null, title = "", chosen = false, onSave, onClose }) {
  const { data, error } = useStandards(true);
  const subjects = data?.subjects || [];
  const resolved = useMemo(() => resolveStandardSubject(subjectName, grade, semester, subjects), [subjectName, grade, semester, subjects]);
  const matched = resolved.subject;
  const [subj, setSubj] = useState("");
  const [domain, setDomain] = useState("__all");
  const [q, setQ] = useState("");
  const [sel, setSel] = useState(() => new Set(picked || []));
  useEffect(() => { if (!subj && matched) setSubj(matched.n); }, [matched]); // eslint-disable-line react-hooks/exhaustive-deps
  const subject = subjects.find(item => item.n === subj);
  const query = q.trim().replace(/\s+/g, "");
  const hit = (code, text) => !query || `${code}${text}`.replace(/\s+/g, "").includes(query);
  const groups = subject ? subject.d.filter(([name]) => domain === "__all" || name === domain).map(([name, items]) => [name, items.filter(([code, text]) => hit(code, text))]).filter(([, items]) => items.length) : [];
  const toggle = code => setSel(prev => { const next = new Set(prev); if (next.has(code)) next.delete(code); else next.add(code); return next; });
  const pickMode = !!onSave;
  return <div className="krw-modal" role="dialog" aria-modal="true" aria-label="2022 개정 교육과정 성취기준" onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
    <div className="krw-modal-box krw-std">
      <header><b><ListChecks size={18} /> {pickMode ? `성취기준 고르기 · ${title}` : "2022 개정 교육과정 성취기준"}</b><button type="button" data-kdn-bare className="x" onClick={onClose} aria-label="닫기"><X size={18} /></button></header>
      <p className="krw-std-note">성취기준은 수업이 겨냥한 <b>목표</b>예요. 문장을 그대로 세특에 옮기지 말고, 이 목표와 이어지는 학생의 구체적인 행동을 써 주세요.{pickMode ? " 고른 성취기준은 이 활동의 누가기록·AI 요청문에서 바로 쓸 수 있어요." : ""}</p>
      {error ? <p className="krw-alert"><AlertTriangle size={15} /> 성취기준 자료를 불러오지 못했어요. ({error})</p>
        : !data ? <LoadState title="성취기준" compact/>
        : <>
          <div className="krw-std-bar">
            <select value={subj} onChange={event => { setSubj(event.target.value); setDomain("__all"); }} aria-label="과목">
              <option value="">과목 고르기 ({subjects.length}과목)</option>
              {subjects.map(item => <option key={item.n} value={item.n}>{item.n}{matched?.n === item.n ? " · 내 과목" : ""}</option>)}
            </select>
            <label className="krw-find is-inline"><Search size={14} /><input value={q} onChange={event => setQ(event.target.value)} placeholder="낱말·코드로 찾기" />{q && <button type="button" data-kdn-bare onClick={() => setQ("")} aria-label="지우기"><X size={13} /></button>}</label>
          </div>
          {subjectName && !matched && <p className="krw-side-note">'{subjectName}'과 맞는 과목을 편제표에서 찾지 못했어요. 위에서 과목을 골라 주세요.</p>}
          {matched && <p className="krw-std-auto">{chosen ? <>이 활동은 <b>{matched.n}</b>(으)로 정해 두었어요.</> : resolved.via ? <>담당 과목 '<b>{subjectName}</b>'을 우리 학교 편제표의 <b>{matched.n}</b>(으)로 맞췄어요.</> : <>담당 과목 <b>{matched.n}</b>(으)로 열었어요.</>} 다른 과목이면 위에서 바꿔 주세요{onSave ? "(이 활동에만 적용)" : ""}.</p>}
          {subject && subject.d.length > 1 && <div className="krw-std-doms" role="group" aria-label="영역"><button type="button" data-kdn-bare aria-pressed={domain === "__all"} onClick={() => setDomain("__all")}>전체</button>{subject.d.map(([name, items]) => <button key={name} type="button" data-kdn-bare aria-pressed={domain === name} onClick={() => setDomain(name)}>{name}<em>{items.filter(([code]) => sel.has(code)).length || ""}</em></button>)}</div>}
          <div className="krw-std-list">
            {!subject ? <p className="krw-side-empty">과목을 고르면 영역별 성취기준이 보여요.</p>
              : !groups.length ? <p className="krw-side-empty">찾는 성취기준이 없어요.</p>
              : groups.map(([name, items]) => <section key={name}><h4>{name}</h4><ul>{items.map(([code, text]) => <li key={code} className={sel.has(code) ? "is-on" : ""}>
                {pickMode ? <label><input type="checkbox" checked={sel.has(code)} onChange={() => toggle(code)} /><code>{code}</code><span>{text}</span></label> : <div className="ro"><code>{code}</code><span>{text}</span></div>}
                <CopyBtn text={`${code} ${text}`} />
              </li>)}</ul></section>)}
          </div>
          <footer className="krw-std-ft"><small>{data.source} PDF에서 옮긴 자료라 띄어쓰기가 어색한 곳이 있을 수 있어요.</small>
            {pickMode && <><span className="n">{sel.size}개 고름</span>{sel.size > 0 && <button type="button" data-kdn-bare className="krw-btn ghost" onClick={() => setSel(new Set())}>모두 풀기</button>}<button type="button" data-kdn-bare className="krw-btn pri" onClick={() => onSave(Array.from(sel), subj)}><Check size={15} /> 이 활동에 연결</button></>}
          </footer>
        </>}
    </div>
  </div>;
}

// 자료 칸 '성취기준' 탭: 이 활동에 연결한 성취기준을 누가기록에 넣거나 복사
function StandardsTab({ targets, targetKey, setTarget, standardsFor, onPick, addToMemo }) {
  const list = standardsFor(targetKey);
  return <div className="krw-stdtab">
    <label className="krw-ai-target">활동<select value={targetKey} onChange={event => setTarget(event.target.value)}>{targets.map(t => <option key={t.key} value={t.key}>{t.label} ({standardsFor(t.key).length})</option>)}</select></label>
    <p className="krw-side-note">활동에 연결한 성취기준이에요. <b>AI 요청문에는 자동으로 들어가요.</b> '누가기록에 넣기'를 누르면 이 학생의 활동 누가기록에 붙어요.</p>
    {list.length ? <ul>{list.map(item => <li key={item.code}><div><code>{item.code}</code><small>{item.domain}</small></div><p>{item.text}</p><div className="acts"><button type="button" data-kdn-bare className="krw-mini" onClick={() => addToMemo(item)}><Plus size={12} /> 누가기록에 넣기</button><CopyBtn text={standardLine(item)} /></div></li>)}</ul>
      : <p className="krw-side-empty">이 활동에 연결한 성취기준이 없어요.</p>}
    <button type="button" data-kdn-bare className="krw-btn" onClick={() => onPick(targetKey)}><ListChecks size={14} /> {list.length ? "성취기준 바꾸기" : "성취기준 고르기"}</button>
  </div>;
}

const sidKey = value => String(value ?? "").replace(/\D/g, "");
const memoCats = targets => [{ key: "memo", label: "공통" }, { key: "memo_att", label: "수업 태도" }, ...targets.map(t => ({ key: `memo_${t.key}`, label: t.label, target: t.key }))];

// 화면 폭과 교사가 직접 선택한 열림 상태만 사용한다. 기록에는 포함하지 않는다.
function useEvidencePanel() {
  const [visible, setVisible] = useState(() => {
    if (!writingDesk) return true;
    if (typeof window === "undefined" || window.innerWidth < 1200) return false;
    try { return localStorage.getItem("kd_rec_side_open") === "1"; }
    catch { return false; }
  });
  const toggle = open => {
    setVisible(open);
    if (!writingDesk || window.innerWidth < 1200) return;
    try { localStorage.setItem("kd_rec_side_open", open ? "1" : "0"); }
    catch { /* 현재 화면에서만 적용 */ }
  };
  return [visible, toggle];
}

function SidePanel({ rec, sid, studentLabel, studentName = "", scopeLabel, by, showToast, onClose, targets = [], budgetFor = () => 1500, aiContext = {}, standardsFor = null, onPickStandards = null, reflections = null, onUploadReflections = null, reflSources = [], focus = "", onBulkReflections = null, renderRefl = null }) {
  const [tab, setTab] = useState("memo");
  const [uploading, setUploading] = useState(false);
  const [preview, setPreview] = useState(null);
  const inputRef = useRef(null);
  const memoRef = useRef(null);
  const cats = memoCats(targets);
  const [catKey, setCatKey] = useState("memo");
  const showAll = catKey === "__all";
  const cat = cats.find(item => item.key === catKey) || cats[0];
  const [target, setTarget] = useState("");
  // 학급담임에서 영역 탭(자율·진로·행발)을 고르면 누가기록 갈래·AI 쓸 칸·소감문도 그 영역으로 맞춰요.
  useEffect(() => { if (focus && targets.some(t => t.key === focus)) { setCatKey(`memo_${focus}`); setTarget(focus); } }, [focus]); // eslint-disable-line react-hooks/exhaustive-deps
  const targetKey = targets.some(t => t.key === target) ? target : cat.target || targets[0]?.key || "";
  useEffect(() => { if (cat.target) setTarget(cat.target); }, [cat.key]); // eslint-disable-line react-hooks/exhaustive-deps
  const memo = rec.textOf(sid, cat.key);
  const putText = (text, mode = "append", key = targetKey) => {
    const value = String(text || "").trim();
    if (!value || !key) return false;
    const before = rec.textOf(sid, key).trim();
    rec.edit(`s|${sid}|${key}`, mode === "replace" || !before ? value : `${before} ${value}`);
    showToast?.(`'${targets.find(t => t.key === key)?.label}' 칸에 ${mode === "replace" ? "바꿔 " : ""}넣었어요.`, "success");
    return true;
  };
  const putIntoField = () => {
    const el = memoRef.current;
    const picked = el && el.selectionEnd > el.selectionStart ? el.value.slice(el.selectionStart, el.selectionEnd) : (el?.value || "");
    if (!putText(picked)) showToast?.("누가기록에 내용을 입력하세요.", "error");
  };
  const files = rec.files.filter(file => !file.removed && (!file.sid || file.sid === sid));
  const readOnlyView = useContext(ReadOnlyContext);
  const upload = async (list, forStudent) => {
    if (readOnlyView) { showToast?.("조회 전용 계정은 활동지를 올릴 수 없어요.", "error"); return; }
    setUploading(true);
    const added = [];
    for (const file of Array.from(list || [])) {
      try { const saved = await uploadClassroomAttachment(file, { scopeKey: "생기부", subject: scopeLabel, target: forStudent ? sid : "반공용", teacherName: by }); added.push({ id: uid(), name: file.name, contentType: file.type || saved.contentType || "", dataKey: saved.dataKey || "", url: saved.url || "", path: saved.path || "", sid: forStudent ? sid : "", at: nowIso(), by }); }
      catch (error) { showToast?.(`${file.name}: ${error?.message || "올리지 못했어요."}`, "error"); }
    }
    if (added.length) { rec.edit("files", [...rec.files, ...added]); showToast?.(`활동지 ${added.length}개를 올렸어요.`, "success"); }
    setUploading(false);
  };
  const open = async file => {
    try {
      const url = await fileUrl(file);
      const type = String(file.contentType || "");
      if (type.startsWith("image/") || type === "application/pdf" || /\.(pdf|png|jpe?g|gif|webp)$/i.test(file.name)) setPreview({ id: file.id, name: file.name, url, image: type.startsWith("image/") || /\.(png|jpe?g|gif|webp)$/i.test(file.name) });
      else { const a = document.createElement("a"); a.href = url; a.download = file.name; document.body.appendChild(a); a.click(); a.remove(); }
    } catch (error) { showToast?.(error?.message || "열지 못했어요.", "error"); }
  };
  return <aside className="krw-side" data-tour="rw-side" aria-label="작성 근거">
    <header className="krw-evidence"><b>작성 근거</b><span className="krw-side-who">{studentLabel}</span><button type="button" data-kdn-bare className="x" onClick={event => {
      const split = event.currentTarget.closest(".krw-split");
      onClose();
      requestAnimationFrame(() => split?.querySelector(".krw-student-actions .side")?.focus());
    }} aria-label="작성 근거 접기" aria-expanded="true" title="작성 근거 접기"><PanelRightClose size={16} /><span>접기</span></button></header>
    <div className="krw-side-tabs" role="group" aria-label="작성 근거 종류">
      <button type="button" data-kdn-bare aria-pressed={tab === "memo"} onClick={() => setTab("memo")}><FileText size={14} /> 누가기록</button>
      <button type="button" data-kdn-bare aria-pressed={tab === "ai"} onClick={() => setTab("ai")}><Sparkles size={14} /> AI 도우미</button>
      {standardsFor && <button type="button" data-kdn-bare aria-pressed={tab === "std"} onClick={() => setTab("std")}><ListChecks size={14} /> 성취기준</button>}
      {reflections && <button type="button" data-kdn-bare aria-pressed={tab === "refl"} onClick={() => setTab("refl")}><MessageSquareText size={14} /> 소감문 {reflections.length > 0 && <em>{reflections.length}</em>}</button>}
      <button type="button" data-kdn-bare aria-pressed={tab === "files"} onClick={() => setTab("files")}><Paperclip size={14} /> 활동지 {files.length > 0 && <em>{files.length}</em>}</button>
    </div>
    {tab === "memo" ? <div className="krw-memo">
      <label className="krw-memo-choice">기록 분류
        <select value={showAll ? "__all" : cat.key} onChange={e => setCatKey(e.target.value)}>
          <option value="__all">전체 보기</option>
          {cats.map(item => <option key={item.key} value={item.key}>{item.label}{rec.textOf(sid, item.key).trim() ? " · 작성" : ""}</option>)}
        </select>
      </label>
      <div className="krw-memo-cats" role="group" aria-label="누가기록 갈래"><button type="button" data-kdn-bare className="all" aria-pressed={catKey === "__all"} onClick={() => setCatKey("__all")}>전체 보기</button>{cats.map(item => <button key={item.key} type="button" data-kdn-bare aria-pressed={!showAll && item.key === cat.key} onClick={() => setCatKey(item.key)} title={item.label}>{areaLabels[item.target] || item.label}{rec.textOf(sid, item.key).trim() && <i />}</button>)}</div>
      {showAll ? <div className="krw-memo-all">{cats.filter(item => rec.textOf(sid, item.key).trim()).length ? cats.filter(item => rec.textOf(sid, item.key).trim()).map(item => <section key={item.key}>
        <header><b>{item.label}</b><button type="button" data-kdn-bare className="krw-mini" onClick={() => setCatKey(item.key)}>고치기</button><CopyBtn text={rec.textOf(sid, item.key)} />{item.target && <button type="button" data-kdn-bare className="krw-mini" onClick={() => putText(rec.textOf(sid, item.key), "append", item.target)}><ChevronLeft size={12} /> 칸에 넣기</button>}</header>
        <p>{rec.textOf(sid, item.key)}</p>
      </section>) : <p className="krw-side-empty">{studentLabel} 누가기록이 아직 없어요.</p>}</div> : <>
      <p className="krw-side-note"><span className="krw-memo-owner"><b>{studentLabel} · {cat.label}</b><br/></span>문장을 선택하지 않으면 전체를 넣습니다.</p>
      <textarea aria-label={`${cat.label} 누가기록`} ref={memoRef} value={memo} spellCheck={false} placeholder={cat.key === "memo_att" ? "예)\n9.5 발표 때 친구 의견을 메모하며 경청\n9.19 모둠 과제에서 자료 정리를 먼저 맡음\n10.2 질문을 자주 하며 개념을 확인" : cat.target ? `'${cat.label}' 활동 관찰을 날짜별로 적어요.\n예)\n9.12 주제 선정 이유를 구체적으로 설명\n10.3 자료 출처를 비교하며 근거 보완` : "예)\n9.12 모둠 토론에서 반대 측 근거를 정리해 발표\n10.3 실험 보고서 오차 원인을 스스로 분석"} onChange={event => rec.edit(`s|${sid}|${cat.key}`, event.target.value)} />
      <div className="krw-put">{targets.length > 0 && <><select value={targetKey} onChange={event => setTarget(event.target.value)} aria-label="넣을 칸">{targets.map(t => <option key={t.key} value={t.key}>{t.label}</option>)}</select><button type="button" data-kdn-bare className="krw-btn pri" onClick={putIntoField} title="드래그한 글(없으면 전체)을 고른 칸 끝에 붙여요"><ChevronLeft size={14} /> 칸에 넣기</button></>}</div>
      <button type="button" data-kdn-bare className="krw-btn ghost" onClick={() => rec.edit(`s|${sid}|${cat.key}`, `${memo}${memo && !memo.endsWith("\n") ? "\n" : ""}${todayLabel()} `)}><Plus size={14} /> 오늘 날짜로 한 줄 추가</button></>}
    </div> : tab === "std" && standardsFor ? <StandardsTab targets={targets} targetKey={targetKey} setTarget={setTarget} standardsFor={standardsFor} onPick={onPickStandards}
      addToMemo={item => { const key = `memo_${targetKey}`; const prev = rec.textOf(sid, key); rec.edit(`s|${sid}|${key}`, `${prev}${prev && !prev.endsWith("\n") ? "\n" : ""}[성취기준] ${standardLine(item)}\n`); showToast?.(`'${targets.find(t => t.key === targetKey)?.label}' 누가기록에 넣었어요.`, "success"); }} />
    : tab === "refl" && renderRefl ? renderRefl({ putText })
    : tab === "refl" ? <ReflectionPane onUpload={onUploadReflections} sources={reflSources} onBulk={onBulkReflections} focus={focus} items={reflections || []} studentLabel={studentLabel} targets={targets} rec={rec} sid={sid} putText={putText} showToast={showToast} />
    : tab === "ai" ? <AiHelper rec={rec} sid={sid} studentName={studentName} targets={targets} targetKey={targetKey} setTarget={setTarget} budgetFor={budgetFor} aiContext={aiContext} cats={cats} putText={putText} showToast={showToast} reflections={reflections} />
    : <div className="krw-files">
      <div className="up"><button type="button" data-kdn-bare className="krw-btn" disabled={uploading} onClick={() => { inputRef.current.dataset.mode = "class"; inputRef.current.click(); }}>{uploading ? <Loader2 size={14} className="spin" /> : <Paperclip size={14} />} 반 공용 활동지 올리기</button><button type="button" data-kdn-bare className="krw-btn" disabled={uploading} onClick={() => { inputRef.current.dataset.mode = "student"; inputRef.current.click(); }}><Paperclip size={14} /> 이 학생 자료</button>
        <input ref={inputRef} type="file" multiple hidden accept=".pdf,.png,.jpg,.jpeg,.gif,.webp,.hwp,.hwpx,.doc,.docx,.xlsx,.xls,.ppt,.pptx" onChange={event => { upload(event.target.files, event.target.dataset.mode === "student"); event.target.value = ""; }} /></div>
      <p className="krw-side-note">PDF·사진은 여기서 바로 보며 쓸 수 있어요(파일 하나 30MB 이하).</p>
      {files.length ? <ul>{files.map(file => <li key={file.id}><button type="button" data-kdn-bare className="nm" onClick={() => open(file)}><FileText size={14} /> {file.name}</button><small>{file.sid ? "이 학생" : "반 공용"}</small><button type="button" data-kdn-bare className="rm" title="목록에서 빼기" onClick={() => { if (window.confirm(`'${file.name}'을(를) 목록에서 뺄까요?`)) rec.edit("files", rec.files.map(item => item.id === file.id ? { ...item, removed: true } : item)); }}><Trash2 size={13} /></button></li>)}</ul> : <p className="krw-side-empty">아직 올린 활동지가 없어요.</p>}
      {preview && files.some(file => file.id === preview.id) && <div className="krw-preview"><header><b>{preview.name}</b><button type="button" data-kdn-bare aria-label="활동지 미리보기 닫기" onClick={() => setPreview(null)}><X size={14} /></button></header>{preview.image ? <img src={preview.url} alt={preview.name} /> : <iframe title={preview.name} src={preview.url} />}</div>}
    </div>}
  </aside>;
}

// AI 도우미: ① 요청문 만들기(학생 이름 빼고 복사) ② AI 답 붙여넣고 점검 → 칸에 넣기 ③ 한도 넘을 때 문장별로 덜어내기
// 교과세특 기재 예시(교육부·시도교육청 연수 자료): 같은 과목 → 같은 교과 순서로 보여 주고, 하나를 요청문에 문체 참고로 넣을 수 있어요.
function ExamplesPane({ subject, picked, onPick }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [group, setGroup] = useState(() => exampleGroupFor(subject) || "국어");
  useEffect(() => { let alive = true; loadExamples().then(value => { if (alive) setData(value); }).catch(err => { if (alive) setError(err?.message || "불러오지 못했어요."); }); return () => { alive = false; }; }, []);
  useEffect(() => { const g = exampleGroupFor(subject); if (g) setGroup(g); }, [subject]);
  if (error) return <p className="krw-alert"><AlertTriangle size={15} /> 예시를 불러오지 못했어요. ({error})</p>;
  if (!data) return <LoadState title="작성 예시" compact/>;
  const list = examplesFor(subject, data.items, group);
  return <div className="krw-ai-body krw-ex">
    <p className="krw-side-note"><b>공식 기재 예시</b>예요. {data.note} 문장을 따라 쓰지 말고 <b>구성(성취수준 → 수행 과정·결과 → 역량 → 교사 총평)</b>과 구체성을 참고해 주세요.</p>
    <label className="krw-ai-target">교과<select value={group} onChange={event => setGroup(event.target.value)}>{EXAMPLE_GROUPS.map(g => <option key={g} value={g}>{g} ({data.items.filter(item => item.g === g).length})</option>)}</select></label>
    <ul>{list.map((item, index) => <li key={index} className={picked?.t === item.t ? "is-on" : ""}>
      <header><b>{item.s}</b><small>{item.t.length}자 · {item.k}</small></header>
      <p>{item.t}</p>
      <div className="meta"><span>평가 과제</span>{item.task.map(task => <em key={task}>{task}</em>)}<span>성취기준</span><em>{item.c.join(" ")}</em></div>
      <div className="acts">{picked?.t === item.t ? <button type="button" data-kdn-bare className="krw-mini" onClick={() => onPick(null)}>요청문에서 빼기</button> : <button type="button" data-kdn-bare className="krw-mini" onClick={() => onPick(item)}><Plus size={12} /> 요청문에 문체 참고로 넣기</button>}<CopyBtn text={item.t} /></div>
    </li>)}</ul>
    <p className="krw-ex-src">출처: {data.source}</p>
  </div>;
}

// 학생 소감문(2학년부 자료에서 불러옴): 활동 이름에 '진로'가 있으면 진로활동, 아니면 자율·자치활동 칸으로 안내해요.
const reflArea = activity => (/진로|따라\s*체험|직업|학과|전공|대학\s*탐방|멘토/.test(activity || "") ? "career" : "autonomy");
// 활동 이름으로 짐작한 영역을 반에서 바꿔 둘 수 있어요(반 생기부 자료 '__cfg' 칸에 저장, 반 학생 모두에게 적용).
const reflAreaKey = activity => `ra:${String(activity || "").trim()}`;
const reflAreaOf = (rec, activity) => { const v = rec.textOf("__cfg", reflAreaKey(activity)); return v === "career" || v === "autonomy" ? v : reflArea(activity); };
const reflTag = item => `[소감문 · ${item.activity}${item.date ? ` ${item.date}` : ""}]`;
// 한 학생의 소감문을 영역별 누가기록 끝에 담기(이미 담긴 건 건너뜀). 돌려주는 값: 담은 개수
function reflectionsToMemo(rec, sid, list) {
  const byArea = {};
  list.forEach(item => { const key = reflAreaOf(rec, item.activity); if (rec.textOf(sid, `memo_${key}`).includes(reflTag(item))) return; (byArea[key] ||= []).push(`${reflTag(item)}\n${item.response.trim()}`); });
  let count = 0;
  Object.entries(byArea).forEach(([key, parts]) => { const prev = rec.textOf(sid, `memo_${key}`); rec.edit(`s|${sid}|memo_${key}`, `${prev}${prev.trim() ? "\n\n" : ""}${parts.join("\n\n")}`); count += parts.length; });
  return count;
}
function ReflectionUpload({ onUpload, sources = [] }) {
  const ref = useRef(null);
  return <div className="krw-refl-up"><button type="button" data-kdn-bare className="krw-btn" onClick={() => ref.current?.click()} title="학번 · 이름 · 소감 칸이 있는 엑셀(구글 설문 응답 등). 같은 파일 이름을 다시 올리면 바꿔요"><Upload size={14} /> 소감문 파일 올리기</button>
    <input ref={ref} type="file" hidden multiple accept=".xlsx,.xls" onChange={e => { const f = Array.from(e.target.files || []); e.target.value = ""; onUpload(f); }} />
    {sources.length > 0 && <small title={sources.map(src => `${src.name} · ${src.count}건`).join("\n")}>이 반에 올린 파일 {sources.length}개</small>}</div>;
}
function ReflectionPane({ items, studentLabel, targets, rec, sid, putText, showToast, focus = "", onBulk = null, onUpload = null, sources = [] }) {
  const readOnlyView = useContext(ReadOnlyContext);
  const counts = { autonomy: 0, career: 0 };
  items.forEach(item => { counts[reflAreaOf(rec, item.activity)] += 1; });
  const pickDefault = () => (focus === "autonomy" || focus === "career") && counts[focus] ? focus : "all";
  const [area, setArea] = useState(pickDefault);
  useEffect(() => { setArea(pickDefault()); }, [focus, sid]); // eslint-disable-line react-hooks/exhaustive-deps
  const shown = items.filter(item => area === "all" || reflAreaOf(rec, item.activity) === area);
  const inMemo = item => rec.textOf(sid, `memo_${reflAreaOf(rec, item.activity)}`).includes(reflTag(item));
  const toMemo = list => { const n = reflectionsToMemo(rec, sid, list); showToast?.(n ? `소감문 ${n}개를 누가기록에 담았어요. AI 도우미 요청문에도 넣을 수 있어요.` : "이미 누가기록에 담겨 있어요.", "success"); };
  const flip = item => { const next = reflAreaOf(rec, item.activity) === "career" ? "autonomy" : "career"; rec.edit(`s|__cfg|${reflAreaKey(item.activity)}`, next); showToast?.(`'${item.activity}'을(를) 이 반에서는 ${RECORD_AREAS[next].short}(으)로 볼게요.`, "success"); };
  if (!items.length) return <div className="krw-refl">
    <p className="krw-side-empty">{studentLabel} 소감문이 없어요. 학년부 자료에 올라오거나, 아래에서 반 소감문 파일을 올리면 여기서 불러와요.</p>
    {onUpload && <ReflectionUpload onUpload={onUpload} sources={sources} />}
    {onBulk && !readOnlyView && <button type="button" data-kdn-bare className="krw-btn" onClick={onBulk}><Users size={14} /> 반 전체 소감문 누가기록에 담기</button>}
  </div>;
  const left = items.filter(item => !inMemo(item));
  return <div className="krw-refl">
    <p className="krw-side-note">{studentLabel} <b>소감문</b>이에요(학년부 자료 · 반에 올린 파일). 학생 글이라 <b>누가기록에 담아</b> 관찰 사실과 함께 다듬어 쓰는 걸 권해요. 영역 표시는 활동 이름으로 짐작한 거라, 틀리면 눌러서 바꿔요.</p>
    <div className="krw-refl-seg" role="tablist" aria-label="영역">{[["all", "전체", items.length], ["autonomy", "자율·자치", counts.autonomy], ["career", "진로", counts.career]].map(([key, text, n]) => <button key={key} type="button" data-kdn-bare role="tab" aria-selected={area === key} onClick={() => setArea(key)}>{text}<em>{n}</em></button>)}</div>
    {!shown.length && <p className="krw-side-empty">{RECORD_AREAS[area]?.short || ""}(으)로 나뉜 소감문이 없어요. <button type="button" data-kdn-bare className="krw-linkbtn" onClick={() => setArea("all")}>전체 보기</button></p>}
    {!readOnlyView && <div className="krw-refl-bar">
      <button type="button" data-kdn-bare className="krw-btn" disabled={!left.length} onClick={() => toMemo(items)}><ClipboardPaste size={14} /> 이 학생 모두 담기{left.length ? ` (${left.length})` : ""}</button>
      {onBulk && <button type="button" data-kdn-bare className="krw-btn" onClick={onBulk} title="반 학생 모두의 소감문을 영역별 누가기록에 한 번에 담아요(이미 담긴 건 건너뜀)"><Users size={14} /> 반 전체 담기</button>}
    </div>}
    {onUpload && <ReflectionUpload onUpload={onUpload} sources={sources} />}
    {shown.map(item => { const key = reflAreaOf(rec, item.activity); const done = inMemo(item); return <article key={item.id || `${item.activity}-${item.date}`}>
      <header><b>{item.activity}</b>{item.date && <small>{item.date}</small>}<button type="button" data-kdn-bare className={`krw-refl-tag is-${key}`} disabled={readOnlyView} onClick={() => flip(item)} title="눌러서 영역 바꾸기(이 반 모든 학생에게 적용)">{RECORD_AREAS[key].short} ⇄</button></header>
      <p>{item.response}</p>
      {!readOnlyView && <div className="acts"><button type="button" data-kdn-bare className="krw-mini" disabled={done} onClick={() => toMemo([item])}>{done ? <><Check size={12} /> 누가기록에 있음</> : <><ClipboardPaste size={12} /> 누가기록에 담기</>}</button><button type="button" data-kdn-bare className="krw-mini" onClick={() => putText(item.response, "append", key)}><ChevronLeft size={12} /> {RECORD_AREAS[key].short} 칸에 넣기</button><CopyBtn text={item.response} /></div>}
    </article>; })}
  </div>;
}
const clip = (text, n) => { const t = String(text || "").replace(/\s+/g, " ").trim(); return t.length > n ? `${t.slice(0, n)}…` : t; };
function AiHelper({ rec, sid, studentName, targets, targetKey, setTarget, budgetFor, aiContext, cats, putText, showToast, reflections = [] }) {
  const [step, setStep] = useState("prompt");
  const [refine, setRefine] = useState(true);
  const [answer, setAnswer] = useState("");
  // AI 답 아래 구분선(---) 뒤의 바이트 수·확인할 점은 칸에 넣지 않아요.
  const answerParts = String(answer || "").split(/\n[ \t]*-{3,}[ \t]*(?:\n|$)/);
  const answerBody = answerParts[0].trim();
  const answerNotes = answerParts.slice(1).join("\n").trim();
  const [drop, setDrop] = useState({});
  const target = targets.find(t => t.key === targetKey);
  const budget = Math.max(0, budgetFor(targetKey));
  const current = rec.textOf(sid, targetKey);
  const filledCats = cats.filter(c => rec.textOf(sid, c.key).trim());
  const [picked, setPicked] = useState(null); // null = 기본(이 칸 활동 · 수업 태도 · 공통)
  useEffect(() => { setPicked(null); }, [targetKey, sid]);
  const isPicked = c => picked ? picked.includes(c.key) : (c.target === targetKey || c.key === "memo_att" || c.key === "memo");
  const notes = filledCats.filter(isPicked).sort((a, b) => (b.target === targetKey) - (a.target === targetKey)).map(c => [c.target ? `${c.label} 관찰` : c.label, rec.textOf(sid, c.key)]);
  const togglePick = key => setPicked(list => { const base = list || filledCats.filter(isPicked).map(c => c.key); return base.includes(key) ? base.filter(k => k !== key) : [...base, key]; });
  const [loadKey, setLoadKey] = useState("");
  const defaultLoad = filledCats.find(c => c.target === targetKey)?.key || filledCats[0]?.key || "";
  useEffect(() => { setLoadKey(""); }, [targetKey, sid]);
  const stdList = aiContext.standardsFor ? aiContext.standardsFor(targetKey) : [];
  const [useStd, setUseStd] = useState(true);
  const [exPick, setExPick] = useState(null); // 요청문에 넣을 기재 예시(문체 참고)
  const [useEx, setUseEx] = useState(true);
  const [useFrame, setUseFrame] = useState(true);
  const [pickOpen, setPickOpen] = useState(false);
  // 분량(짧게·보통·꽉 채워): 선생님 기기에 기억해요. 기본은 보통(한도의 75-90%)
  const [fill, setFillRaw] = useState(() => { try { const v = localStorage.getItem("kd_rec_ai_fill"); return AI_FILL[v] ? v : AI_FILL_DEFAULT; } catch { return AI_FILL_DEFAULT; } });
  const setFill = v => { setFillRaw(v); try { localStorage.setItem("kd_rec_ai_fill", v); } catch { /* 기억은 편의 기능 */ } };
  const readOnlyView = useContext(ReadOnlyContext);
  // 활동 이름: 소감문 파일의 시트 이름이라 생기부 이름과 다를 수 있어요. 반에서 고쳐 두면 요청문에 그 이름이 들어가요('__cfg' an:원래이름).
  const refls = (reflections || []).map((item, i) => ({ ...item, key: item.id || `${item.activity}-${i}`, name: rec.textOf("__cfg", `an:${item.activity}`).trim() || item.activity }));
  // 소감문: 기본으로 모두 넣어요(선생님 기기에 기억, 끌 수 있음). 학생을 바꾸면 고른 것·단계·붙여넣은 답을 새로 시작해요.
  const [reflAuto, setReflAutoRaw] = useState(() => { try { return localStorage.getItem("kd_rec_ai_reflauto") !== "0"; } catch { return true; } });
  const setReflAuto = v => { setReflAutoRaw(v); try { localStorage.setItem("kd_rec_ai_reflauto", v ? "1" : "0"); } catch { /* 기억은 편의 기능 */ } };
  const [reflPick, setReflPick] = useState(null);
  useEffect(() => { setReflPick(null); setStep("prompt"); setAnswer(""); }, [sid]);
  const reflOn = key => (reflPick ? !!reflPick[key] : reflAuto);
  const toggleRefl = key => setReflPick(v => { const base = v || Object.fromEntries(refls.map(r => [r.key, reflAuto])); return { ...base, [key]: !base[key] }; });
  const reflNotes = refls.filter(item => reflOn(item.key)).map(item => [`소감문: ${item.name} — 학생이 쓴 글, 활동 사실만 근거로`, item.response]);
  const hope = String(aiContext.hope || "").trim();
  const [useHope, setUseHope] = useState(true);
  // 활동마다 줄 바꾸기: 담임 자율·진로는 기본으로 켜고(여러 행사·활동), 소감문을 2개 이상 넣으면 켜요.
  const [multiPick, setMultiPick] = useState(null);
  useEffect(() => { setMultiPick(null); }, [targetKey, sid]);
  const multi = multiPick ?? ((!aiContext.subject && targetKey !== "behavior") || reflNotes.length >= 2);
  const incSummary = [
    notes.length && `누가기록 ${notes.length}`,
    reflNotes.length && `소감문 ${reflNotes.length}`,
    useStd && stdList.length && `성취기준 ${stdList.length}`,
    aiContext.subject && useFrame && "구성 틀",
    useHope && hope && "진로희망",
    multi && "활동마다 줄 바꿈",
    `분량 ${AI_FILL[fill].label}`,
    aiContext.subject && useEx && exPick && "기재 예시",
    refine && current.trim() && "지금 쓴 글",
  ].filter(Boolean);
  const prompt = buildAiPrompt({ area: aiContext.area || target?.label || "", subject: aiContext.subject || "", activity: aiContext.subject ? target?.label : "", budget, notes: [...notes, ...reflNotes], existing: refine ? current : "", studentName, standards: useStd ? stdList.map(standardLine) : [], example: useEx && exPick ? exPick.t : "", frame: useFrame, hope: useHope ? hope : "", multi, fill, activities: refls.filter(item => reflOn(item.key)).map(item => item.name) });
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(prompt);
    } catch {
      showToast?.("복사하지 못했어요. 요청문 미리 보기에서 직접 복사해 주세요.", "error");
      return;
    }
    showToast?.("요청문을 클립보드에 복사했어요.", "success");
    setStep("answer");
  };
  const sentences = splitSentences(current);
  const kept = sentences.filter((_, i) => !drop[i]).join(" ");
  useEffect(() => { setDrop({}); }, [targetKey, sid]);
  return <div className="krw-ai">
    <div className="krw-ai-head"><label className="krw-ai-target">쓸 칸<select value={targetKey} onChange={event => setTarget(event.target.value)}>{targets.map(t => <option key={t.key} value={t.key}>{t.label}</option>)}</select></label><span className="krw-ai-budget" title="이 칸에 쓸 수 있는 바이트">{budget.toLocaleString()}<small>byte</small></span></div>
    <div className="krw-ai-steps" role="tablist">{[["prompt", "1", "요청문", "요청문 만들기"], ["answer", "2", "답 점검", "AI 답 붙여넣어 점검"], ["trim", "3", "줄이기", "문장 빼서 바이트 맞추기"], ...(aiContext.subject ? [["examples", "4", "예시", "공식 기재 예시"]] : [])].map(([key, no, label, tip]) => <button key={key} type="button" data-kdn-bare role="tab" title={tip} aria-selected={step === key} onClick={() => setStep(key)}><i>{no}</i>{label}</button>)}</div>
    {step === "prompt" && <div className="krw-ai-body">
      <p className="krw-ai-lead">복사할 자료를 고르고 미리 보기에서 내용을 확인하세요. <b>이름을 빼도 학생을 알아볼 수 있어요.</b></p>
      {budget < 400 && <p className="krw-ai-warn">같은 칸의 다른 활동 글이 자리를 거의 다 써서 이 활동에 남은 자리가 <b>{budget.toLocaleString()}바이트</b>뿐이에요. 다른 활동 글을 줄이거나 '쓸 칸'을 확인해 주세요.</p>}
      <div className={`krw-ai-sum${notes.length + reflNotes.length ? "" : " is-empty"}`}>
        <div className="hd"><ListChecks size={16} /><b>① 요청문에 넣을 것</b><span>{notes.length + reflNotes.length ? "이 자료로 요청문을 만들어요" : "아직 누가기록·소감문을 고르지 않았어요"}</span></div>
        <div className="chips">{incSummary.length ? incSummary.map(text => <i key={text}>{text}</i>) : <em>기재요령과 바이트 조건만 들어가요</em>}</div>
        <button type="button" data-kdn-bare className="krw-btn pri" onClick={() => setPickOpen(true)}><ListChecks size={14} /> 넣을 자료 고르기 · 확인</button>
      </div>
      {pickOpen && createPortal(<div className="krw krw-modal" role="dialog" aria-modal="true" aria-label="요청문에 넣을 것 고르기" onClick={event => { if (event.target === event.currentTarget) setPickOpen(false); }}><div className="krw-modal-box krw-pick">
        <header><b><ListChecks size={17} /> 요청문에 넣을 것</b><button type="button" data-kdn-bare onClick={() => setPickOpen(false)} aria-label="닫기"><X size={16} /></button></header>
        <p>'{target?.label}' 칸 요청문에 넣을 자료를 골라요. 소감문과 누가기록에 개인정보가 남아 있을 수 있어요.</p>
        <div className="krw-pick-body">
          <section><h4>누가기록 <small>선생님 관찰 기록</small></h4>{filledCats.length ? filledCats.map(c => <label key={c.key} className="opt"><input type="checkbox" checked={isPicked(c)} onChange={() => togglePick(c.key)} /><span><b>{c.label}</b><em>{clip(rec.textOf(sid, c.key), 90)}</em></span></label>) : <p className="none">이 학생 누가기록이 아직 없어요.</p>}</section>
          {refls.length > 0 && <section><h4>학생 소감문 <small>학생이 쓴 글 · 사실 확인용</small><label className="auto"><input type="checkbox" checked={reflAuto} onChange={event => { setReflAuto(event.target.checked); setReflPick(null); }} /> 학생마다 소감문 모두 자동으로 넣기</label></h4>{refls.map(item => <label key={item.key} className="opt"><input type="checkbox" checked={reflOn(item.key)} onChange={() => toggleRefl(item.key)} /><span><b>{item.name}{item.date ? ` · ${item.date}` : ""}</b><em>{clip(item.response, 90)}</em>
            {reflOn(item.key) && !readOnlyView && <span className="krw-actname" onClick={event => event.preventDefault()}>생기부에 쓸 활동 이름<input value={rec.textOf("__cfg", `an:${item.activity}`) || item.activity} onChange={event => rec.edit(`s|__cfg|an:${item.activity}`, event.target.value === item.activity ? "" : event.target.value)} /><small>반 전체에 적용돼요</small></span>}</span></label>)}</section>}
          {aiContext.standardsFor && <section><h4>성취기준</h4>{stdList.length ? <label className="opt"><input type="checkbox" checked={useStd} onChange={event => setUseStd(event.target.checked)} /><span><b>이 활동 성취기준 {stdList.length}개</b><em>{stdList.map(item => item.code).join(" ")}</em></span></label> : <p className="none">연결한 성취기준이 없어요. '성취기준' 탭에서 연결해요.</p>}</section>}
          {aiContext.subject && <section><h4>쓰는 방식</h4>
            <label className="opt"><input type="checkbox" checked={useFrame} onChange={event => setUseFrame(event.target.checked)} /><span><b>교과세특 구성 틀</b><em>성취수준 → 수행 과정·결과 → 역량 → 교사 총평</em></span></label>
            {exPick ? <label className="opt"><input type="checkbox" checked={useEx} onChange={event => setUseEx(event.target.checked)} /><span><b>기재 예시: {exPick.s}</b><em>문체 참고용 · <button type="button" data-kdn-bare className="krw-linkbtn" onClick={() => { setPickOpen(false); setStep("examples"); }}>바꾸기</button></em></span></label>
              : <p className="none">기재 예시는 넣지 않아요. <button type="button" data-kdn-bare className="krw-linkbtn" onClick={() => { setPickOpen(false); setStep("examples"); }}>예시 고르기</button></p>}
          </section>}
          <section><h4>학생 진로희망</h4>{hope ? <label className="opt"><input type="checkbox" checked={useHope} onChange={event => setUseHope(event.target.checked)} /><span><b>{hope}</b><em>관찰 기록에 있는 내용만 진로와 이어 쓰도록 알려요</em></span></label> : <p className="none">{aiContext.subject ? "교과 화면에는 진로희망이 없어요." : "학생 화면 위 '진로희망' 칸에 적으면 요청문에 넣을 수 있어요."}</p>}</section>
          <section><h4>분량 <small>칸 한도 {budget.toLocaleString()}바이트 기준</small></h4><div className="krw-fill" role="radiogroup">{Object.entries(AI_FILL).map(([key, f]) => <button key={key} type="button" data-kdn-bare role="radio" aria-checked={fill === key} className={fill === key ? "on" : ""} onClick={() => setFill(key)}><b>{f.label}{key === AI_FILL_DEFAULT ? " (기본)" : ""}</b><small>{(() => { const r = aiContext.subject && useFrame ? subjectFillRange(budget, key) : aiFillRange(budget, key); return `약 ${r.loB.toLocaleString()}-${r.hiB.toLocaleString()}바이트 · ${r.lo}-${r.hi}자`; })()}</small></button>)}</div></section>
          <section><h4>여러 활동 쓰는 법</h4><label className="opt"><input type="checkbox" checked={multi} onChange={event => setMultiPick(event.target.checked)} /><span><b>활동마다 줄 바꿔 따로 쓰기</b><em>관련 없는 활동을 '~에서는', '~에서도'로 억지로 이어 한 문단으로 만들지 않게 해요</em></span></label></section>
          <section><h4>지금 칸에 쓴 글</h4><label className="opt"><input type="checkbox" checked={refine} onChange={event => setRefine(event.target.checked)} /><span><b>지금 쓴 글을 요청문에 포함하기</b><em>{current.trim() ? clip(current, 90) : "아직 비어 있어요"}</em></span></label></section>
        </div>
        <div className="ft"><span>{incSummary.length ? incSummary.join(" · ") : "기재요령과 바이트만 들어가요"}</span><button type="button" data-kdn-bare className="krw-btn pri" onClick={() => setPickOpen(false)}>다 골랐어요</button></div>
      </div></div>, document.body)}
      <details className="krw-ai-preview"><summary>요청문 미리 보기 <small>{prompt.length.toLocaleString()}자</small></summary><pre className="krw-ai-prompt">{prompt}</pre></details>
      <div className="krw-ai-go">
        <button type="button" data-kdn-bare className="krw-btn pri copy" onClick={copy}><Copy size={14} /> 요청문 복사</button>
        {aiContext.next && <button type="button" data-kdn-bare className="krw-btn next" onClick={aiContext.next} title="다음 학생으로 넘어가 요청문을 바로 만들어요(Alt+↓)">다음 학생 <ChevronRight size={14} /></button>}
      </div>
      <p className="krw-ai-tip">학생·교직원의 개인정보와 업무자료를 외부 AI에 입력하지 마세요. 작성한 글은 <button type="button" data-kdn-bare className="krw-linkbtn" onClick={() => setStep("answer")}>2 답 점검</button>에 붙여넣어 확인해요.</p>
    </div>}
    {step === "answer" && <div className="krw-ai-body">
      <p className="krw-ai-lead">AI 답을 붙여넣으면 바이트와 기재요령을 바로 점검해요. <b>관찰하지 않은 내용</b>이 없는지 꼭 읽어 보세요.{aiContext.next && <button type="button" data-kdn-bare className="krw-linkbtn nextlink" onClick={aiContext.next}>다음 학생 요청문으로 →</button>}</p>
      {filledCats.length > 0 && <div className="krw-ai-load"><select value={loadKey || defaultLoad} onChange={event => setLoadKey(event.target.value)} aria-label="가져올 누가기록">{filledCats.map(c => <option key={c.key} value={c.key}>{c.label} 누가기록</option>)}</select><button type="button" data-kdn-bare className="krw-btn" onClick={() => { const text = rec.textOf(sid, loadKey || defaultLoad); setAnswer(value => value.trim() ? `${value.trim()}\n${text}` : text); }}><ClipboardPaste size={14} /> 누가기록 가져오기</button></div>}
      <textarea value={answer} spellCheck={false} onChange={event => setAnswer(event.target.value)} placeholder="AI 답을 붙여넣거나, 위에서 누가기록(보관해 둔 AI 초안 등)을 가져와 다듬어요" />
      {answerNotes && <div className="krw-ai-notes"><b>AI가 적은 확인할 점 (칸에는 넣지 않아요)</b><p>{answerNotes}</p></div>}
      <div className="krw-ai-meter"><ByteMeter text={answerBody} limit={budget || 1} />{autoFixRecordText(answerBody) !== answerBody && <button type="button" data-kdn-bare className="krw-fix" onClick={() => setAnswer(autoFixRecordText(answerBody) + (answerNotes ? `\n---\n${answerNotes}` : ""))}><Wand2 size={13} /> 기호 자동 고치기</button>}</div>
      {answerBody && <IssueList text={answerBody} />}
      <div className="krw-ai-acts"><button type="button" data-kdn-bare className="krw-btn pri" disabled={!answerBody} onClick={() => { if (!current.trim() || window.confirm(`'${target?.label}' 칸의 지금 글을 이 글로 바꿀까요?`)) putText(answerBody, "replace"); }}>칸을 이 글로 바꾸기</button><button type="button" data-kdn-bare className="krw-btn" disabled={!answerBody} onClick={() => putText(answerBody, "append")}>칸 끝에 덧붙이기</button><button type="button" data-kdn-bare className="krw-btn ghost" disabled={!answer.trim()} onClick={() => { const key = cats.find(c => c.target === targetKey)?.key || "memo"; const prev = rec.textOf(sid, key); rec.edit(`s|${sid}|${key}`, `${prev}${prev ? "\n\n" : ""}[AI 초안 ${todayLabel()}]\n${answer.trim()}`); showToast?.("누가기록에 보관했어요.", "success"); }}>누가기록에 보관</button></div>
    </div>}
    {step === "examples" && <ExamplesPane subject={aiContext.subject || ""} picked={exPick} onPick={item => { setExPick(item); setUseEx(true); if (item) { setStep("prompt"); showToast?.(`'${item.s}' 예시를 요청문에 문체 참고로 넣었어요.`, "success"); } }} />}
    {step === "trim" && <div className="krw-ai-body">
      <p className="krw-ai-lead">'{target?.label}' 칸의 문장별 바이트예요. 뺄 문장의 체크를 풀면 남는 글이 한도 안인지 바로 보여요.</p>
      {sentences.length ? <ul className="krw-trim">{sentences.map((sentence, i) => <li key={i} className={drop[i] ? "is-off" : ""}><label><input type="checkbox" checked={!drop[i]} onChange={() => setDrop(value => ({ ...value, [i]: !value[i] }))} /><span>{sentence}</span></label><em>{neisBytes(sentence)}</em></li>)}</ul> : <p className="krw-side-empty">칸에 쓴 글이 없어요.</p>}
      {sentences.length > 0 && <><div className="krw-ai-meter"><span>남길 글</span><ByteMeter text={kept} limit={budget || 1} /></div>
        <button type="button" data-kdn-bare className="krw-btn pri" disabled={!Object.values(drop).some(Boolean)} onClick={() => { putText(kept, "replace"); setDrop({}); }}>고른 문장만 남기기</button></>}
    </div>}
  </div>;
}

// 반 전체 중복 문장 찾기(복붙 세특 점검)
// 같은 문장 경고: 반 전체(위쪽 띠)와 지금 학생(학생 칸 위)
function DupBanner({ dups, onOpen, host }) {
  if (!dups.length) return null;
  const same = dups.filter(item => !item.similar).length;
  const similar = dups.length - same;
  const people = new Set(dups.flatMap(item => item.people.map(p => p.sid))).size;
  if (writingDesk && host) {
    const detail = [same && `동일 ${same}건`, similar && `유사 ${similar}건`, `${people}명`].filter(Boolean).join(" · ");
    return createPortal(<button type="button" data-kdn-bare className="krw-compare" onClick={onOpen} title={detail} aria-label={`문장 비교 · ${detail}`}>
      <AlertTriangle size={14} /><span className="krw-full-label">문장</span> 비교 {dups.length}건
    </button>, host);
  }
  return <div className="krw-dupbar" role="alert">
    <AlertTriangle size={20} />
    <div><b>여러 학생에게 같은 문장이 들어가 있어요</b><span>{[same && `같은 문장 ${same}개`, similar && `비슷한 문장 ${similar}개`].filter(Boolean).join(" · ")} · 학생 {people}명 — 학생마다 다른 관찰 내용으로 바꿔 주세요.</span></div>
    <button type="button" data-kdn-bare onClick={onOpen}>어떤 문장인지 보기</button>
  </div>;
}
function DupStudentNote({ dups, sid, onPick }) {
  const mine = dups.filter(item => item.people.some(p => p.sid === sid));
  if (!mine.length) return null;
  const myAreas = item => Array.from(new Set(item.people.filter(p => p.sid === sid && p.areaLabel).map(p => p.areaLabel)));
  const others = item => { const seen = new Set(); return item.people.filter(p => p.sid !== sid && !seen.has(p.sid) && seen.add(p.sid)); };
  const Tag = writingDesk ? "details" : "div";
  const Caption = Tag === "details" ? "summary" : "b";
  return <Tag className="krw-dupnote" role="alert">
    <Caption><AlertTriangle size={15} /> {mine.every(item => item.similar) ? "유사 문장" : "중복·유사 문장"} {mine.length}건{Tag === "details" && <ChevronDown className="krw-dup-more" size={15} />}</Caption>
    <ul>{mine.slice(0, 3).map((item, index) => <li key={index}>{myAreas(item).map(label => <span key={label} className="krw-dup-area">{label}</span>)}<q>{item.sentence}</q><span>{others(item).map(p => <button key={p.sid} type="button" data-kdn-bare onClick={() => onPick(p.sid, p.area)}>{p.label}</button>)}</span></li>)}{mine.length > 3 && <li className="more">외 {mine.length - 3}개 · {writingDesk ? "더보기에서 문장 비교" : "위쪽 ‘어떤 문장인지 보기’"}로 모두 확인</li>}</ul>
  </Tag>;
}

function DuplicateModal({ entries, dups: given = null, title, onClose, onPick }) {
  const dups = useMemo(() => given || findDuplicateSentences(entries), [given, entries]);
  return <div className="krw-modal" role="dialog" aria-modal="true" onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
    <div className="krw-modal-box krw-dup">
      <header><b><Search size={17} /> 같은 문장 점검 · {title}</b><button type="button" data-kdn-bare onClick={onClose}><X size={16} /></button></header>
      <p>여러 학생에게 <b>똑같이</b> 들어간 문장(띄어쓰기·기호 무시, 5자 이상)과, 조사·어미만 바꾼 <b>거의 같은</b> 문장(15자 이상)을 찾아요. 학생마다 다른 관찰 내용으로 바꾸면 좋아요. 학생을 누르면 그 학생으로 가요.</p>
      {dups.length ? <ul>{dups.map((item, index) => <li key={index} className={item.similar ? "is-similar" : ""}><div className="q"><span className="tag">{item.similar ? "비슷한 문장" : "같은 문장"}</span><q>{item.sentence}</q>{item.variants?.map((v, i) => <q key={i} className="v">{v}</q>)}</div><em>{item.count ?? item.people.length}명{Object.keys(item.areas || {}).length > 0 && <span className="areas">{Object.entries(item.areas).map(([label, n]) => <i key={label}>{label} {n}</i>)}</span>}</em><div className="who">{item.people.map(p => <button key={`${p.sid}|${p.area || ""}`} type="button" data-kdn-bare className={p.similar ? "is-sim" : ""} title={p.similar ? "비슷한 문장" : "같은 문장"} onClick={() => { onPick(p.sid, p.area); onClose(); }}>{p.label}{p.areaLabel && <small>{p.areaLabel}</small>}</button>)}</div></li>)}</ul> : <p className="krw-side-empty">겹치는 문장이 없어요.</p>}
    </div>
  </div>;
}

// ── 엑셀에서 붙여넣기 ─────────────────────────────────────────────────────
function PasteModal({ students, title, onApply, onClose }) {
  const [text, setText] = useState("");
  const parsed = useMemo(() => parsePastedRows(text, students), [text, students]);
  return <div className="krw-modal" role="dialog" aria-modal="true" onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
    <div className="krw-modal-box">
      <header><b><ClipboardPaste size={17} /> 엑셀에서 한꺼번에 붙여넣기 · {title}</b><button type="button" data-kdn-bare onClick={onClose}><X size={16} /></button></header>
      <p>엑셀에서 <b>번호(또는 학번) | 내용</b> 두 칸(이름 칸이 사이에 있어도 돼요)을 골라 복사한 뒤 아래에 붙여넣어요. 이미 쓴 글은 붙여넣은 글로 바뀌어요.</p>
      <textarea autoFocus value={text} onChange={event => setText(event.target.value)} placeholder={"1\t소설의 갈등 구조를 분석한 보고서를 작성함.\n2\t..."} />
      <div className="ft"><span>맞춘 학생 <b>{parsed.matched.length}</b>명{parsed.missed.length ? ` · 못 맞춘 줄 ${parsed.missed.length}개` : ""}</span><button type="button" data-kdn-bare className="krw-btn" onClick={onClose}>취소</button><button type="button" data-kdn-bare className="krw-btn pri" disabled={!parsed.matched.length} onClick={() => { onApply(parsed.matched); onClose(); }}>{parsed.matched.length}명에게 넣기</button></div>
    </div>
  </div>;
}

// 거름: 전체 · 덜 쓴 학생 · 한도 초과 · 점검 필요 (건수가 0인 거름은 흐리게)
function CompletionGuide({ allFilled, batch, homeroom, done, total, started, rows, onClose }) {
  const dialog = useRef(null);
  const heading = React.useId();
  useEffect(() => {
    const box = dialog.current;
    box.showModal();
    return () => box.close();
  }, []);
  const dismiss = () => {
    // DOM에서 사라지기 전에 닫아 도움말 버튼으로 키보드 포커스를 돌린다.
    dialog.current.close();
    onClose();
  };
  const unit = homeroom ? "영역" : "활동";
  return <dialog ref={dialog} className="krw-completion-guide" aria-labelledby={heading} onCancel={dismiss}
    onClick={event => { if (event.target === event.currentTarget) dismiss(); }}>
    <div>
      <header>
        <h3 id={heading}>작성 완료 기준</h3>
        <button type="button" data-kdn-bare aria-label="작성 완료 기준 닫기" onClick={dismiss}><X size={18} /></button>
      </header>
      <p>글이 있고 선생님이 <b>기재 완료</b>를 누른 학생만 완료로 셉니다. 모든 {unit}을 입력하거나 저장해도 완료 표시는 따로 합니다.</p>
      <dl className="krw-completion-summary" aria-label={`반 전체 ${total}명 작성 현황`}>
        <div><dt>작성 완료</dt><dd>{done}명</dd></div>
        <div><dt>작성 중</dt><dd>{started - done}명</dd></div>
        <div><dt>미작성</dt><dd>{total - started}명</dd></div>
      </dl>
      <section>
        <h4>{unit}별 입력 인원 · 모든 {unit} 입력 {allFilled}명</h4>
        <ul aria-label={`${unit}별 입력 인원`}>{rows.map(row => <li key={row.id}>
          <span>{row.label}</span><strong>{row.count} / {total}명</strong>
          <progress aria-hidden="true" value={row.count} max={total || 1} />
        </li>)}</ul>
      </section>
      {(done < total || !homeroom) && <p>
        {done < total && "미완료 필터에는 기재 완료로 표시하지 않은 작성 학생과 미작성 학생이 함께 표시됩니다. "}
        {!homeroom && "접어 둔 활동은 집계에 포함하고 숨긴 활동은 제외합니다."}
      </p>}
      {batch && <BatchCompletion {...batch} onClose={dismiss} />}
      <p>검색·필터와 관계없이 반 전체의 저장 전 입력까지 반영합니다. 분량 한도, 기재요령 점검, 나이스 제출 여부는 별도로 확인하세요.</p>
    </div>
  </dialog>;
}

function Progress({ filterHost, allFilled, batch, done, total, filter, setFilter, counts = {}, homeroom = false, getBreakdown, getStarted }) {
  const countId = React.useId();
  const [guideOpen, setGuideOpen] = useState(false);
  const pct = total ? Math.round((done / total) * 100) : 0;
  const chips = [
    ["all", "전체", total],
    ["empty", "미완료", counts.empty],
    ["over", "한도 초과", counts.over],
    ["issue", "점검 필요", counts.issue],
    ["event", "행사 미확인", counts.event],
  ].filter(([key, , n]) => n !== undefined && (key === "all" || n > 0 || filter === key));
  const progressText = `전체 ${total}명 중 ${done}명 작성 완료`;
  const filters = <span className="krw-filter" role="group" aria-label="학생 거르기">
    {chips.map(([key, label, n]) => <button key={key} type="button" data-kdn-bare aria-pressed={filter === key}
      title={key !== "empty" ? label : "아직 기재 완료가 아닌 학생"}
      className={`${key !== "all" && !n ? "is-zero" : ""} f-${key}`} onClick={() => setFilter(filter === key ? "all" : key)}>
      {label}
      {(filterHost || (!writingDesk && homeroom) || key !== "all") && <span className="n">{n}</span>}
    </button>)}
  </span>;
  return <div className="krw-progress" data-rail={!!filterHost || undefined}>
    {writingDesk ? <span className="krw-completion">
      <button className="krw-completion-help" type="button" data-kdn-bare aria-haspopup="dialog"
        title="작성 완료 기준과 입력 인원 보기 · 일괄 작성 완료" aria-label="작성 완료 기준 보기" aria-describedby={countId} onClick={() => setGuideOpen(true)}>
        <svg className="krw-completion-ring" viewBox="0 0 32 32" fill="none" strokeWidth="3.5" aria-hidden="true">
          <circle cx="16" cy="16" r="13" />
          {done > 0 && <circle cx="16" cy="16" r="13" pathLength="100" stroke="currentColor"
            strokeDasharray={`${done / total * 100} 100`} transform="rotate(-90 16 16)" />}
          {total > 0 && done === total && <Check x="8" y="8" size={16} strokeWidth={3} />}
        </svg>
        <span className="krw-completion-label">작성 완료<HelpCircle size={14} aria-hidden="true" /></span>
        <span className="krw-completion-count" id={countId}><b>{done}</b> / {total}명</span>
      </button>
      <progress aria-label="반 전체 작성 진행률" aria-valuetext={progressText} value={done} max={total || 1} />
    </span> : <>
      <span title="교사가 기재 완료로 표시한 학생 수">작성 <b>{done}</b> / {total}명</span>
      <i><em style={{ width: `${pct}%` }} /></i>
    </>}
    {writingDesk && batch && <button type="button" data-kdn-bare className="rw-batch-open" onClick={()=>setGuideOpen(true)} aria-haspopup="dialog">일괄 작성 완료</button>}
    {guideOpen && <CompletionGuide allFilled={allFilled} batch={batch} homeroom={homeroom} total={total} done={done} started={getStarted()} rows={getBreakdown()} onClose={() => setGuideOpen(false)} />}
    {writingDesk && <select className="krw-filter-picker" aria-label="학생 필터" value={filter} onChange={e => setFilter(e.target.value)}>
      {chips.map(([key, label, n]) => <option key={key} value={key} title={label}>{label} {n}명</option>)}
    </select>}
    {filterHost ? createPortal(filters, filterHost) : filters}
  </div>;
}
const overLimit = (text, limit) => neisBytes(text) > limit;
const hasIssue = (text, ok = []) => !!String(text || "").trim() && activeIssues(text, ok).length > 0;
function FindBox({ find, setFind, host }) {
  const search = <label className="krw-find is-inline"><Search size={14} /><input value={find} onChange={event => setFind(event.target.value)} aria-label="이름·번호 찾기" placeholder="이름·번호 찾기" />{find && <button type="button" data-kdn-bare onClick={() => setFind("")} aria-label="지우기"><X size={13} /></button>}</label>;
  return host ? createPortal(search, host) : search;
}

// Alt+↓/↑ 다음·이전 학생, Ctrl+S 저장
function useWriterKeys({ onNext, onPrev, onSave }) {
  useEffect(() => {
    const onKey = event => {
      if (event.defaultPrevented || event.isComposing) return;
      if (event.altKey && event.target?.closest?.("select,[role=combobox],[role=listbox]")) return;
      if (event.altKey && event.key === "ArrowDown") { event.preventDefault(); onNext(); }
      else if (event.altKey && event.key === "ArrowUp") { event.preventDefault(); onPrev(); }
      else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") { event.preventDefault(); onSave(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onNext, onPrev, onSave]);
}

// 학생 목록(한 줄에 한 명). meter(s) → { tip, over }: 마우스를 올리면 바이트, 한도를 넘으면 빨간 이름
// 기재 완료: 일부 영역·활동만 쓰고 마칠 때 선생님이 직접 누른다. 모두 입력한 학생에게도 같은 기준을 적용한다.
const completionOf = (rec, sid, keys) => recordCompletion(rec.textOf, sid, keys);
const markDone = (rec, sid, on) => rec.edit(`s|${sid}|${DONE_FIELD}`, on ? "1" : "0");
// 집계는 반 전체 기준이지만 일괄 변경은 교사가 보고 있는 목록에서 직접 고른 학생만 대상으로 한다.
function BatchCompletion({ shown, doneState, rec, onClose }) {
  const locked = useContext(ReadOnlyContext);
  const [picked, setPicked] = useState([]);
  if (locked) return null;
  const eligible = shown.filter(s => {
    const state = doneState(s);
    return state.written > 0 && !state.done && !Object.keys(rec.pending).some(path => path.startsWith(`s|${s.sid}|`));
  });
  if (!eligible.length) return <p>현재 목록에 기재 완료로 표시할 학생이 없습니다. 미작성·저장 전·완료 학생은 제외합니다.</p>;
  const selected = eligible.filter(s => picked.includes(s.sid));
  const all = selected.length === eligible.length;
  const finish = () => {
    if (!rec.canOutput() || !selected.length || !window.confirm(`선택한 ${selected.length}명을 기재 완료로 표시할까요?\n입력한 글과 비어 있는 칸은 그대로 둡니다.`)) return;
    selected.forEach(s => markDone(rec, s.sid, true));
    onClose();
  };
  return <section className="krw-batch-complete">
    <h4>일괄 작성 완료</h4>
    {!rec.canOutput() && <p role="status">저장 상태를 확인한 뒤 다시 시도하세요.</p>}
    <p>현재 목록에서 저장된 글이 있는 미완료 학생 {eligible.length}명입니다. 선택한 학생만 변경합니다.</p>
    <label><input type="checkbox" checked={all} onChange={() => setPicked(all ? [] : eligible.map(s => s.sid))} />대상 전체 선택</label>
    <div>{eligible.map(s => <label key={s.sid}>
      <input type="checkbox" checked={picked.includes(s.sid)} onChange={() => setPicked(prev => prev.includes(s.sid) ? prev.filter(id => id !== s.sid) : [...prev,s.sid])}/>
      {s.sid} {s.name} · {doneState(s).written}/{doneState(s).total}칸
    </label>)}</div>
    <button type="button" data-kdn-bare disabled={!selected.length || !rec.canOutput()} onClick={finish}>선택 {selected.length}명 기재 완료</button>
  </section>;
}

function DoneButton({ rec, sid, state, unit, label }) {
  const locked = useContext(ReadOnlyContext);
  const title = !state.written ? `${unit}을 하나 이상 쓰면 누를 수 있습니다`
    : state.done ? "누르면 기재 완료를 취소합니다"
    : `${unit} ${state.total}개 중 ${state.written}개 입력 · 기재 완료로 표시`;
  return <button type="button" data-kdn-bare className="krw-done" aria-pressed={state.done} aria-label={label} title={title}
    disabled={locked || !state.written} data-all={state.done || undefined} onClick={() => markDone(rec, sid, !state.done)}>
    <span className="box" aria-hidden="true">{state.done && <Check size={13} strokeWidth={3} />}</span>기재 완료</button>;
}

function StudentHeading({ student, detail, showClass, index, count, onStep, showSide, focused, setFocused, done = null, children }) {
  const openEvidence = event => {
    const split = event.currentTarget.closest(".krw-split");
    setFocused(false);
    showSide();
    requestAnimationFrame(() => {
      const evidence = split?.querySelector(".krw-side");
      evidence?.querySelector(".krw-evidence button")?.focus({ preventScroll: true });
      if (evidence && evidence.getBoundingClientRect().top >= window.innerHeight * 0.8) {
        evidence.scrollIntoView({ block: "start" });
      }
    });
  };
  return <header className="krw-student-heading">
    <div className="krw-identity" aria-live="polite" aria-atomic="true">
      <button type="button" className="rw-walk" data-kdn-bare disabled={index <= 0} onClick={() => onStep(-1)} aria-label="이전 학생" title="이전 학생 (Alt+↑)"><ChevronLeft size={18} /></button>
      <div><span>{showClass && `${student.class}반 `}{student.number}번</span><strong>{student.name}</strong>{index < 0 && <small className="krw-outside" title="현재 검색 또는 필터 결과에 포함되지 않는 학생">목록 외</small>}</div>
      <small>학번 {student.sid}<span>{detail}</span></small>
      <button type="button" className="rw-walk" data-kdn-bare disabled={index >= count - 1} onClick={() => onStep(1)} aria-label="다음 학생" title="다음 학생 (Alt+↓)"><ChevronRight size={18} /></button>
    </div>
    {children}
    <div className="krw-student-actions">
      {!writingDesk && done}
      {writingDesk && <button type="button" data-kdn-bare className="krw-concentrate" aria-pressed={focused}
        title={focused ? "집중 모드 종료 (Esc)" : "학생 명단과 작성 근거를 접고 넓게 쓰기"} onClick={() => setFocused(!focused)}>
        {focused ? <Minimize2 size={15} /> : <Maximize2 size={15} />}{focused ? "집중 종료" : "집중 모드"}</button>}
      {showSide && <button type="button" data-kdn-bare className="side" data-tour="rw-side" onClick={openEvidence} aria-label="작성 근거 열기" aria-expanded="false" title="작성 근거 열기"><PanelRightOpen size={16} /> 작성 근거</button>}
    </div>
  </header>;
}

// 현재 검색·필터를 유지한다. 입력을 끝내 명단에서 사라진 학생의 위치도 원래 순서로 판단한다.
function StudentWorkflow({ students, shown, sid, index, count, onStep, unfinished, onIncomplete, done, children }) {
  const start = students.findIndex(s => s.sid === sid);
  const visible = new Set(shown.map(s => s.sid));
  const next = [...students.slice(start + 1), ...students.slice(0, start)].find(s => visible.has(s.sid) && unfinished(s));
  const move = (event, callback) => {
    const pane = event.currentTarget.closest(".krw-pane");
    callback();
    if (pane?.getBoundingClientRect().top < 0) pane.scrollIntoView({ block: "start" });
  };
  return <footer className="krw-next-student">
    {children}
    <span className="krw-sequence">
      <button type="button" data-kdn-bare disabled={index <= 0} onClick={event => move(event, () => onStep(-1))} aria-label="이전 학생" title="이전 학생 (Alt+↑)"><ChevronLeft size={16}/></button>
      <small>{index < 0 ? "목록 외" : `${index + 1} / ${count}명`}</small>
      <button type="button" data-kdn-bare disabled={index >= count - 1} onClick={event => move(event, () => onStep(1))} aria-label="다음 학생" title="다음 학생 (Alt+↓)">다음 학생<ChevronRight size={16}/></button>
    </span>
    {done}
    <button type="button" data-kdn-bare className="krw-btn pri" disabled={!next}
      title={next ? `${next.number}번 학생의 첫 빈칸으로 이동` : "현재 목록에 다른 미완료 학생이 없습니다"}
      onClick={event => move(event, () => onIncomplete(next))}>다음 미완료<ChevronRight size={16}/></button>
  </footer>;
}

const areaLabels = { autonomy: "자율·자치", career: "진로활동", behavior: "행동특성" };

const areaIcons = { autonomy: Users, career: Compass, behavior: UserRoundCheck };

function WritingAreas({ student, rec, focus, setFocus, eventsOf, limitOf, check, ok, panelId }) {
  const options = [...HOMEROOM_AREAS, "all"];
  const selectByKey = event => {
    if (event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) return;
    const index = options.indexOf(focus);
    const next = { ArrowRight: (index + 1) % options.length, ArrowLeft: (index + options.length - 1) % options.length,
      Home: 0, End: options.length - 1 }[event.key];
    if (!Number.isInteger(next)) return;
    event.preventDefault();
    setFocus(options[next]);
    event.currentTarget.querySelectorAll('[role="tab"]')[next]?.focus();
  };
  return <div className="krw-focus" role="tablist" aria-label="작성 영역" data-tour="rw-focus" onKeyDown={selectByKey}>
    {options.map(key => {
      const tab = { type: "button", role: "tab", id: `${panelId}-${key}`, "aria-controls": panelId, "aria-selected": focus === key, tabIndex: focus === key ? 0 : -1, onClick: () => setFocus(key) };
      if (key === "all") return <button key={key} data-kdn-bare {...tab} className="krw-show-all"><Rows3 size={16} /><b>모두 보기</b></button>;
      const text = rec.textOf(student.sid, key);
      const bytes = neisBytes(text);
      const limit = limitOf(key);
      const events = eventsOf(student, key);
      const left = events.filter(item => evNeeds(rec, item)).length;
      const Icon = areaIcons[key];
      const usage = <small className={bytes > limit ? "over" : text.trim() ? "on" : ""}>
        {writingDesk ? (text.trim() ? `${bytes.toLocaleString()} B` : "미작성") : <>{bytes.toLocaleString()}<span> / {limit.toLocaleString()}</span></>}{bytes > limit && " 초과"}
      </small>;
      const summary = check && issueSummary(activeIssues(text, ok));
      const issue = check && <IssueDot summary={summary} />;
      const issueTip = summary?.total ? ` · 점검 ${summary.total}건` : "";
      const eventTip = events.length ? ` · ${eventCountLabel(events.length, left)}` : "";
      return <button key={key} data-kdn-bare {...tab} data-area={key} title={`${RECORD_AREAS[key].label} · ${bytes.toLocaleString()} / ${limit.toLocaleString()} byte${issueTip}${eventTip}`}>
        {writingDesk ? <>
          <span className="krw-area-title"><Icon aria-hidden="true" size={16} /><b>{areaLabels[key]}</b>{issue}</span>
          <span className="krw-area-meta">{usage}<RosterEventCount total={events.length} remaining={left} /></span>
        </> : <>
          <b>{areaLabels[key]}</b>
          {events.length > 0 && <em>행사 {events.length}{left > 0 && ` · 남음 ${left}`}</em>}
          {issue}{usage}
        </>}
      </button>;
    })}
  </div>;
}

function eventCountLabel(total, remaining) {
  return `행사 ${total}개 · ${remaining ? `미확인 ${remaining}개` : "모두 확인"}`;
}

function RosterEventCount({ total, remaining }) {
  if (!total) return null;
  const label = eventCountLabel(total, remaining);
  return <span className="krw-event-count" title={label} role="img" aria-label={label}>
    <span><span className="krw-event-prefix">행사 </span>{total}</span>
    {remaining > 0 && <span className="krw-evdot">남음 {remaining}</span>}
  </span>;
}

function RosterIssueCell({ check, ok, texts }) {
  // 작성 여부와 기재요령 통과를 구별한다. 교과는 총합본, 학급은 영역마다 작성한 내용만 점검한다.
  const written = check ? texts.filter(text => text.trim()) : [];
  const summary = written.length ? issueSummary(written.flatMap(text => activeIssues(text, ok))) : null;
  const label = !check ? "기재요령 점검 꺼짐" : !summary ? "미작성"
    : summary.total ? `점검 ${summary.total}건 · 기재 불가 ${summary.block} · 권장 ${summary.warn}` : "작성한 내용 기재요령 점검 통과";
  return <span className="krw-issue-cell" title={label} role="img" aria-label={label}>
    {summary && (summary.total ? <IssueDot summary={summary} /> : <Check size={17} strokeWidth={2.8} aria-hidden="true" />)}
  </span>;
}

function RosterAreas({ sid, rec, check, ok, events }) {
  const texts = HOMEROOM_AREAS.map(key => rec.textOf(sid, key));
  const detail = HOMEROOM_AREAS.map((key, i) => RECORD_AREAS[key].label + (texts[i].trim() ? " 작성" : " 미작성")).join(", ");
  return <>
    <span className="rw-written" aria-label={detail} title={detail} role="img">
      {texts.filter(t => t.trim()).length} / {texts.length}
      <span aria-hidden="true">{HOMEROOM_AREAS.map((key, i) => <i key={key} data-filled={!!texts[i].trim()} />)}</span>
    </span>
    <span className="krw-roster-flags">
      <RosterIssueCell check={check} ok={ok} texts={texts} />
      <span className="krw-event-cell" title={events ? undefined : "행사 없음"}>{events}</span>
    </span>
  </>;
}

function StudentList({ filterRef, focused, collapsible = false, rosterHost = null, items, current, onPick, find, setFind, renderRight, meter, statusLabel = "상태" }) {
  const ref = useRef(null);
  const lightNew = writingDesk;
  const [expanded, setExpanded] = useState(false);
  useEffect(() => {
    const list = ref.current;
    const row = list?.querySelector("button.is-on");
    if (!row) return;
    if (!lightNew) { row.scrollIntoView({ block: "nearest" }); return; }
    // Alt+↑/↓로 학생을 바꿔도 본문의 작성 위치는 유지한다.
    const { top, bottom } = row.getBoundingClientRect();
    const start = list.querySelector(".krw-list-top").getBoundingClientRect().bottom;
    const end = list.getBoundingClientRect().bottom - list.clientTop;
    if (top < start) list.scrollTop += top - start;
    else if (bottom > end) list.scrollTop += bottom - end;
  }, [current, lightNew, expanded, focused]);
  const homeroom = lightNew && statusLabel==="상태";
  const subject = lightNew && statusLabel==="바이트";
  const search = <label className="krw-find"><Search size={14} /><input value={find} onChange={event => setFind(event.target.value)} aria-label="이름·번호 찾기" placeholder="이름·번호 찾기" />{find && lightNew && <button type="button" data-kdn-bare onClick={()=>setFind("")} aria-label="학생 검색 지우기"><X size={15}/></button>}</label>;
  const toggle = useRef(null);
  const listId = React.useId();
  const pick = id => {
    onPick(id);
    if (!toggle.current?.offsetWidth) return;
    setExpanded(false);
    toggle.current.focus({ preventScroll: true });
    requestAnimationFrame(() => {
      const pane = ref.current?.parentElement.querySelector(".krw-pane");
      if (pane && pane.getBoundingClientRect().top > window.innerHeight / 3) pane.scrollIntoView({ block: "start" });
    });
  };
  const picker = lightNew && collapsible && <button type="button" className="krw-roster-toggle" data-kdn-bare ref={toggle} aria-label={rosterHost && !find ? "학생 선택" : undefined}
    onClick={() => setExpanded(value => !value)} aria-controls={listId} aria-expanded={expanded}>
    <Users size={16}/> {rosterHost ? (find ? "검색 결과" : <>학생<span className="krw-full-label"> 선택</span></>) : `학생 선택 · ${items.length}명`}
    {find && <span>{rosterHost ? items.length : "검색 중"}</span>} <ChevronDown size={16}/>
  </button>;
  return <>
    {rosterHost ? createPortal(picker, rosterHost) : picker}
    <nav id={listId} data-folded={rosterHost && !expanded ? true : undefined} className="krw-list" data-homeroom={homeroom || undefined} data-subject={subject || undefined} ref={ref} aria-label="학생 목록">
    {lightNew ? <div className="krw-list-top">{search}{filterRef && <div className="rw-roster-filters" ref={filterRef} />}<div className="krw-columns" aria-hidden="true"><span>번호</span><span>이름</span>{homeroom || subject ? <span className="krw-status-labels">
      {homeroom ? <><b title="자율·자치활동">자율</b><b title="진로활동">진로</b><b title="행동특성">행동</b></> : <b title="과세특 합계">{statusLabel}</b>}
      <b className="krw-flag-label krw-issue-heading" title="기재요령 점검">점검</b>
      {homeroom && <b className="krw-flag-label krw-event-heading" title="전체 행사 수 · 마우스를 올려 미확인 건수 보기">행사</b>}
    </span> : <span>{statusLabel}</span>}</div></div> : search}
    {items.map(s => { const m = meter ? meter(s) : null; return <button key={s.sid} type="button" data-kdn-bare aria-current={s.sid === current || undefined} className={`${s.sid === current ? "is-on" : ""}${m?.over ? " is-over" : ""}`} title={m?.tip || ""} onClick={() => pick(s.sid)}>
      <span className="no">{s.label}</span><span className="nm" data-long={String(s.name || "").length > 9 || undefined}>{s.name}</span>
      {lightNew ? <span className="krw-status">{renderRight(s)}</span> : renderRight(s)}
    </button>; })}
    {!items.length && <p className="krw-side-empty">조건에 맞는 학생이 없어요.</p>}
  </nav></>;
}

// 편집칸에서 버튼으로 포커스가 넘어가는 순간 행이 접혀 클릭이 빗나가지 않도록 한다.
function keepGridTarget(event) {
  if (writingDesk && event.target.closest("button,summary")) event.preventDefault();
}

// 한눈에 표의 학생 칸: 번호·이름만 크게, 다 쓰면 초록 번호. '자세히'는 줄에 마우스를 올리거나 쓰는 중일 때만 보여요.
function StudentCell({ no, name, state, onOpen, children }) {
  const full = state.done;
  return <th className="nm" scope="row">
    <div className="nm-in">
      <span className="top"><span className={`no${full ? " is-full" : ""}`} title={`${state.written}/${state.total}칸 작성${full ? " · 기재 완료" : ""}`}>{full ? <Check size={12} /> : null}{no}</span>
        {onOpen && <button type="button" data-kdn-bare className="open" onClick={onOpen} aria-label={`${name} 학생별 보기로 열기`} title="학생별 보기에서 이 학생 열기(자료·AI 도우미)"><ChevronRight size={14} /></button>}</span>
      <b>{name}</b>
      {state.written > 0 && children}
    </div>
  </th>;
}

// 한눈에 표의 글 칸: 비어 있으면 입력칸만, 글이 있으면 바이트·복사, 점검에 걸리면 무엇이 걸렸는지 바로 아래에 적어요.
function GridCell({ heading, color, text, check, label, placeholder, onChange, meter, ok = [] }) {
  const preview = writingDesk;
  const locked = useContext(ReadOnlyContext);
  const issues = useMemo(() => (check && text.trim() ? activeIssues(text, ok) : []), [check, text, ok]);
  const { block, warn } = issueSummary(issues);
  const tone = block ? "has-block" : warn ? "has-warn" : "";
  return <td style={{ "--c": color }}>
    <strong className="rw-cell-title">{heading}</strong>
    <textarea rows={2} value={text} readOnly={locked} spellCheck={false} aria-label={label} placeholder={placeholder} className={tone} onBlur={preview ? event => { event.currentTarget.scrollTop = 0; } : undefined} onChange={event => onChange(event.target.value)} />
    {text.trim() && <div className="cellft">{meter}
      <CopyBtn text={text} /></div>}
    {issues.length > 0 && (preview ? <details className={`krw-grid-review ${tone}`}>
      <summary>{[block && `기재 불가 ${block}건`, warn && `권장 ${warn}건`].filter(Boolean).join(" · ")}</summary>
      <IssueMini issues={issues} />
    </details> : <IssueMini issues={issues} />)}
  </td>;
}
function IssueMini({ issues }) {
  const [expanded, setExpanded] = useState(false);
  const merged = [];
  issues.forEach(item => { const found = merged.find(x => x.kind === item.kind && x.match === item.match); if (found) found.count += 1; else merged.push({ ...item, count: 1 }); });
  merged.sort((a, b) => (a.level === "block" ? 0 : 1) - (b.level === "block" ? 0 : 1));
  const head = expanded ? merged : merged.slice(0, 3);
  const rest = merged.slice(3);
  return <ul className="krw-iss-mini">{head.map((item, index) => <li key={index} className={item.level === "block" ? "is-block" : "is-warn"} title={item.fix}>
    <b>{item.level === "block" ? "불가" : "권장"}</b><span>{item.kind}</span><code>{item.match}</code>{item.count > 1 && <em>×{item.count}</em>}
    <small>{item.fix}</small>
  </li>)}{rest.length > 0 && <li className="more"><button type="button" data-kdn-bare className="krw-linkbtn" aria-expanded={expanded} onClick={() => setExpanded(v => !v)}>{expanded ? "접기" : `외 ${rest.length}건 더 보기`}</button></li>}</ul>;
}

// ── 학급담임 ───────────────────────────────────────────────────────────────
// ── 학교 행사 특기사항(부서별 취합 파일) ───────────────────────────────────
// 학년마다 한 곳에 모아 두고(kd_rec_events_v1_연도_학년), 담임은 학생별로 자율·진로 칸 아래에서 골라 넣어요.
// 학생별 확인 상태는 반 생기부 자료에 's|학번|ev:행사키' = "in"(반영함) · "out"(뺌)으로 저장해요.
const eventDocKey = (year, grade) => `kd_rec_events_v1_${year}_${grade}`;
function useEventDoc(year, grade) {
  const key = eventDocKey(year, grade);
  const [doc, setDoc] = useState({ files: [], items: [] });
  useEffect(() => { let alive = true; readStorage(key, { files: [], items: [] }).then(value => { if (alive && value && typeof value === "object") setDoc({ files: value.files || [], items: value.items || [] }); }).catch(() => null); return () => { alive = false; }; }, [key]);
  const update = async updater => { const result = await updateStorage(key, { files: [], items: [] }, current => updater({ files: current?.files || [], items: current?.items || [] })); if (result?.ok && result.value) setDoc(result.value); return result; };
  const bySid = useMemo(() => {
    // 같은 학번·행사키는 한 건으로 세고, 원본 파일과 반영 상태는 그대로 둔다.
    const grouped = new Map();
    for (const item of doc.items || []) {
      const sid = String(item?.sid ?? "").trim();
      if (!sid || !item.eventKey) continue;
      if (!grouped.has(sid)) grouped.set(sid, new Map());
      grouped.get(sid).set(item.eventKey, item.sid === sid ? item : { ...item, sid });
    }
    return new Map(Array.from(grouped, ([sid, items]) => [sid, [...items.values()]]));
  }, [doc.items]);
  return { doc, update, bySid };
}
const evStatusKey = item => `ev:${item.eventKey}`;
// 넣을 차례인 행사: 확인 안 함, 또는 '반영함'인데 칸에서 글을 지운 경우(다시 넣기)
// '반영함'으로 넣은 행사는 글을 많이 고쳐 써도 확인한 걸로 봐요(그 칸을 통째로 비웠을 때만 다시 확인). 전에는 원문과 절반 넘게 달라지면 '!'가 다시 떴어요.
const evNeeds = (rec, item) => { const st = rec.textOf(item.sid, evStatusKey(item)); return !st || (st === "in" && !rec.textOf(item.sid, item.area).trim()); };
// 행사 세특 파일 올리기·빼기(관리자·부서 공용·학년부장)
// 한 파일에 여러 학년이 들어 있으면 학년마다 따로 저장해요(지금 학년은 화면에도 바로 반영).
function useEventUpload(ev, grade, by, showToast, canManage, year) {
  const [busy, setBusy] = useState(false);
  const upload = async list => {
    if (!canManage) { showToast?.("행사 세특 파일은 관리자·부서·학년부장 계정이 올려요.", "error"); return; }
    setBusy(true);
    try {
      const mod = await import("xlsx-js-style"); const XLSX = mod.default?.utils ? mod.default : mod;
      for (const file of Array.from(list || [])) {
        const wb = XLSX.read(await file.arrayBuffer(), { type: "array" });
        const { items, skipped } = parseEventSheets(wb.SheetNames.map(name => ({ name, rows: XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, defval: "", raw: true }) })));
        const byGrade = {};
        items.forEach(item => { const g = String(item.sid).charAt(0); if (/[1-3]/.test(g)) (byGrade[g] ||= []).push(item); });
        const grades = Object.keys(byGrade).sort();
        if (!grades.length) { showToast?.(`${file.name}: 자율·진로 특기사항을 찾지 못했어요. '학번'·'생기부 영역'·'특기사항' 칸이 있는지 확인해 주세요.`, "error"); continue; }
        const fileId = `f_${file.name}`;
        // 다시 올려도 확인 표시는 그대로: 같은 학생·같은 행사(파일 이름이 달라도)는 한 건으로 합치고,
        // 글이 같으면 그대로, 새 행사는 '새로', 글이 바뀌면 '바뀜'(이전 글 함께 보관)으로 표시해요.
        const tally = { add: 0, chg: 0, same: 0 };
        const apply = list => current => { const at = nowIso(); const r = mergeEventItems(current.items || [], list, fileId, at); Object.assign(tally, r.tally);
          return { files: [...(current.files || []).filter(f => f.id !== fileId), { id: fileId, name: file.name, at, by, count: list.length }], items: r.items }; };
        const done = []; const failed = [];
        for (const g of grades) {
          const result = String(g) === String(grade) ? await ev.update(apply(byGrade[g])) : await updateStorage(eventDocKey(year, g), { files: [], items: [] }, current => apply(byGrade[g])({ files: current?.files || [], items: current?.items || [] }));
          (result?.ok ? done : failed).push(`${g}학년 ${byGrade[g].length}건`);
        }
        const extra = [skipped.otherArea && `자율·진로가 아닌 ${skipped.otherArea}건(동아리 등)`, skipped.merged && `학생별로 합쳐 둔 시트(${skipped.merged})`].filter(Boolean).join(", ");
        if (done.length) showToast?.(`${file.name}: ${done.join(" · ")}을 불러왔어요 · 새로 ${tally.add} · 바뀜 ${tally.chg} · 그대로 ${tally.same}(확인 표시 유지)${extra ? ` · ${extra}는 뺐어요` : ""}.`, "success");
        if (failed.length) showToast?.(`${file.name}: ${failed.join(" · ")}을 저장하지 못했어요. 다시 올려 주세요.`, "error");
      }
    } catch (error) { showToast?.(`파일을 읽지 못했어요. (${error?.message || error})`, "error"); }
    setBusy(false);
  };
  const remove = async file => { if (!window.confirm(`'${file.name}'에서 불러온 특기사항을 모두 뺄까요? (담임이 이미 칸에 넣은 글은 그대로예요)`)) return; await ev.update(current => ({ files: current.files.filter(f => f.id !== file.id), items: current.items.filter(item => item.fileId !== file.id) })); };
  return { busy, upload, remove };
}
// 위쪽 '행사 세특' 탭: 학년 단위로 파일을 모아 관리하고, 반별 확인 현황을 한눈에
function eventUploadDay(at) {
  const date = at && new Date(at);
  return date && Number.isFinite(date.getTime()) ? date.toLocaleDateString("ko-KR") : "등록일 미상";
}

function EventAdmin({ year, grade, rosterFor, by, showToast, canManage, ownClass }) {
  const ev = useEventDoc(year, grade);
  const { busy, upload, remove } = useEventUpload(ev, grade, by, showToast, canManage, year);
  const inputRef = useRef(null);
  const roster = rosterFor(grade) || {};
  const classes = useMemo(() => Array.from(new Set(Object.values(roster).map(info => String(info?.class || "")).filter(Boolean))).sort((a, b) => Number(a) - Number(b)), [roster]);
  const classOf = sid => String(roster?.[sid]?.class || Number(String(sid).slice(1, 3)) || "");
  const [docs, setDocs] = useState({});
  const [loading, setLoading] = useState(true);
  const request = useRef(0);
  const loadDocs = useCallback(async () => {
    const token = ++request.current;
    setLoading(true);
    const pairs = await Promise.all(classes.map(async c => [c, await readStorage(hrKey(year, grade, c), emptyDoc(), { throwOnError:true, displayOnly:true }).catch(() => null)]));
    if (request.current !== token) return;
    setDocs(Object.fromEntries(pairs)); setLoading(false);
  }, [classes.join(","), year, grade]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { loadDocs(); }, [loadDocs]);
  const events = useMemo(() => {
    const map = new Map();
    // 담임 화면과 동일하게 같은 학생의 동일 행사 한 건만 집계한다.
    for (const items of ev.bySid.values()) for (const item of items) {
      const row = map.get(item.eventKey) || { item, total: 0, done: 0, unknown: 0, byClass: {} };
      const c = classOf(item.sid);
      const cell = row.byClass[c] ||= { total: 0, done: 0, pending: [] };
      row.total++; cell.total++;
      if (!docs[c]) { cell.unknown = true; row.unknown++; }
      else if (!evNeeds({ textOf: (sid, field) => docs[c].students?.[sid]?.[field]?.t || "" }, item)) { row.done++; cell.done++; }
      else cell.pending.push(item.sid);
      map.set(item.eventKey, row);
    }
    return Array.from(map.values()).sort((a, b) => a.item.area.localeCompare(b.item.area) || a.item.event.localeCompare(b.item.event, "ko", { numeric: true }));
  }, [ev.bySid, docs, roster]);
  return <div className="krw-body krw-evadmin">
    <div className="krw-bar"><b className="krw-scope">{grade}학년 행사 특기사항</b><span className="sp" />
      <button type="button" data-kdn-bare className="krw-btn" onClick={loadDocs} disabled={loading}>{loading ? <Loader2 size={14} className="spin" /> : <RotateCcw size={14} />} 확인 현황 새로 보기</button>
      {canManage && <><button type="button" data-kdn-bare className="krw-btn pri" disabled={busy} onClick={() => inputRef.current?.click()}>{busy ? <Loader2 size={14} className="spin" /> : <FileSpreadsheet size={14} />} 취합 파일 올리기</button><input ref={inputRef} type="file" hidden multiple accept=".xlsx,.xls" onChange={event => { const files = Array.from(event.target.files || []); event.target.value = ""; upload(files); }} /></>}
    </div>
    <RecordEventStatus events={events} classes={classes} roster={roster} ownClass={ownClass} canManage={canManage} loading={loading} />
    <details className="rw-upload-info"><summary>취합 파일 형식과 재등록 안내</summary>
    <p className="krw-evadmin-note">부서별로 모은 <b>행사 특기사항 취합 파일(xlsx)</b>을 여기서 한 번에 올려요. 한 파일에 여러 학년이 있으면 학년마다 나눠 저장해요. 시트마다 '학번 · 생기부 영역 · 행사명 · 특기사항' 칸을 읽어, 담임 화면의 학생별 <b>자율·자치 / 진로</b> 칸 위에 띄워요. 같은 이름의 파일을 다시 올리면 새 내용으로 바뀌어요.{!canManage && <> 파일은 관리자·부서·학년부장 계정이 올려요.</>}</p>
    </details>
    <section className="krw-card"><h4>올린 파일</h4>
      {(ev.doc.files || []).length ? <ul className="krw-evf-files">{ev.doc.files.map(file => <li key={file.id}><FileSpreadsheet size={14} /><span><b>{file.name}</b><small>{file.count}건 · {file.by ? `${file.by} · ` : ""}{eventUploadDay(file.at)}</small></span>{canManage && <button type="button" data-kdn-bare onClick={() => remove(file)} aria-label="빼기" title="이 파일에서 불러온 특기사항 빼기"><Trash2 size={13} /></button>}</li>)}</ul> : <p className="none">아직 올린 파일이 없어요.</p>}
    </section>
  </div>;
}
// 특기사항 일괄 지우기: 지울 칸(영역·활동)과 범위(지금 학생 / 반 전체)를 고르고, 지우기 전에 반 자료를 백업 파일로 받아 둬요.
function ClearModal({ fields, students, current, rec, title, backupName, extra = null, showToast, onClose }) {
  const [scope, setScope] = useState(current ? "student" : "class");
  const [pick, setPick] = useState(() => Object.fromEntries(fields.map(f => [f.key, false])));
  const [withExtra, setWithExtra] = useState(false);
  const [backup, setBackup] = useState(true);
  const list = scope === "student" && current ? [current] : students;
  const keys = fields.filter(f => pick[f.key]).map(f => f.key);
  const targets = []; list.forEach(st => keys.forEach(key => { if (rec.textOf(st.sid, key).trim()) targets.push([st.sid, key]); }));
  const people = new Set(targets.map(([sid]) => sid)).size;
  const run = async () => {
    if (!targets.length && !(withExtra && extra)) return;
    const who = scope === "student" ? `${current.number}번 학생` : `${title} 학생 ${people}명`;
    if (!window.confirm(`${who}의 ${fields.filter(f => pick[f.key]).map(f => f.label).join(" · ")} 칸 ${targets.length}개를 지울까요?\n지운 글은 되돌리기 어려워요.${backup ? " 지우기 전에 반 자료 백업 파일을 내려받아요." : ""}`)) return;
    if (!await rec.save()) return showToast?.("기존 글을 저장하지 못해 변경을 중단했습니다.", "error");
    if (backup) downloadJson(`${backupName}_지우기전_${recordFileDate()}.json`, rec.backupDoc());
    targets.forEach(([sid, key]) => rec.edit(`s|${sid}|${key}`, ""));
    // 글이 하나도 남지 않은 학생은 기재 완료 표시도 푼다.
    new Set(targets.map(([sid]) => sid)).forEach(sid => {
      if (rec.textOf(sid, DONE_FIELD) === "1" && fields.every(f => pick[f.key] || !rec.textOf(sid, f.key).trim())) markDone(rec, sid, false);
    });
    if (withExtra && extra) extra.run(list);
    showToast?.(`${targets.length}칸을 지웠어요.`, "success");
    onClose();
  };
  return createPortal(<div className="krw krw-modal" role="dialog" aria-modal="true" aria-label="특기사항 일괄 지우기" onClick={event => { if (event.target === event.currentTarget) onClose(); }}><div className="krw-modal-box krw-clear">
    <header><b><Trash2 size={17} /> 특기사항 일괄 지우기</b><button type="button" data-kdn-bare onClick={onClose} aria-label="닫기"><X size={16} /></button></header>
    <p>지울 칸과 범위를 골라요. 누가기록·소감문·활동 목록은 지우지 않아요.</p>
    <div className="row"><span className="k">범위</span><div className="v">{current && <label className={`chip${scope === "student" ? " on" : ""}`}><input type="radio" name="clr-scope" checked={scope === "student"} onChange={() => setScope("student")} />지금 학생({current.number}번)</label>}<label className={`chip${scope === "class" ? " on" : ""}`}><input type="radio" name="clr-scope" checked={scope === "class"} onChange={() => setScope("class")} />{title} 전체({students.length}명)</label></div></div>
    <div className="row"><span className="k">지울 칸</span><div className="v">{fields.map(f => { const n = list.filter(st => rec.textOf(st.sid, f.key).trim()).length; return <label key={f.key} className={`chip${pick[f.key] ? " on" : ""}`}><input type="checkbox" checked={!!pick[f.key]} onChange={() => setPick(v => ({ ...v, [f.key]: !v[f.key] }))} />{f.label}<em>{n}</em></label>; })}</div></div>
    {extra && <div className="row"><span className="k">함께</span><div className="v"><label className={`chip${withExtra ? " on" : ""}`}><input type="checkbox" checked={withExtra} onChange={event => setWithExtra(event.target.checked)} />{extra.label}</label></div></div>}
    <div className="row"><span className="k">안전</span><div className="v"><label className={`chip${backup ? " on" : ""}`}><input type="checkbox" checked={backup} onChange={event => setBackup(event.target.checked)} />지우기 전에 백업 파일 받기(권장)</label></div></div>
    <div className="ft"><span>{targets.length ? `${people}명 · ${targets.length}칸을 지워요` : "지울 칸을 골라 주세요"}</span><button type="button" data-kdn-bare className="krw-btn danger" disabled={!targets.length && !(withExtra && extra)} onClick={run}><Trash2 size={14} /> 지우기</button></div>
  </div></div>, document.body);
}
// 나이스 파일 반영: 나이스에서 내려받은 엑셀(영역별)을 올리면 우리 반 글과 비교해, 고른 칸만 나이스 글로 바꿔요.
// 선생님이 나이스에서 바이트를 줄이는 등 고친 글을 다시 가져올 때 써요.
const normText = text => String(text || "").replace(/\r\n?/g, "\n").replace(/[ \t]+\n/g, "\n").trim();
function NeisImportModal({ students, rec, grade, cls, backupName, limitOf, showToast, onClose }) {
  const [rows, setRows] = useState(null);
  const [pick, setPick] = useState({});
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState({});
  const [note, setNote] = useState("");
  const [hopes, setHopes] = useState({}); // 나이스 '희망분야' → 우리 쪽 진로희망이 비어 있는 학생만
  const [fillHope, setFillHope] = useState(true);
  const inputRef = useRef(null);
  const bySid = new Map(students.map(st => [st.sid, st]));
  const read = async list => {
    setBusy(true);
    try {
      const mod = await import("xlsx-js-style"); const XLSX = mod.default?.utils ? mod.default : mod;
      const found = []; let other = 0; let outside = 0; let files = 0;
      for (const file of list) {
        const wb = XLSX.read(await file.arrayBuffer(), { type: "array" });
        const parsed = parseNeisRecordSheets(wb.SheetNames.map(name => ({ name, rows: XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, defval: "", raw: true }) })));
        if (parsed.rows.length) files += 1;
        other += parsed.skipped.otherArea;
        parsed.rows.forEach(row => { if (String(row.grade) !== String(grade) || String(row.cls) !== String(Number(cls))) { outside += 1; return; } found.push(row); });
      }
      if (!found.length) { showToast?.(outside ? `${grade}학년 ${cls}반 학생이 없는 파일이에요(다른 반 ${outside}줄).` : "나이스 생기부 파일을 찾지 못했어요. '반·번호·특기사항' 칸이 있는 나이스 엑셀인지 확인해 주세요.", "error"); setBusy(false); return; }
      const merged = new Map(); found.forEach(row => merged.set(`${row.sid}|${row.area}`, row));
      const list2 = Array.from(merged.values()).map(row => {
        const cur = normText(rec.textOf(row.sid, row.area)); const neis = normText(row.text);
        const state = !bySid.has(row.sid) ? "none" : cur === neis ? "same" : !neis ? "empty" : !cur ? "new" : "diff";
        return { ...row, text: neis, cur, state };
      }).sort((a, b) => a.sid.localeCompare(b.sid) || HOMEROOM_AREAS.indexOf(a.area) - HOMEROOM_AREAS.indexOf(b.area));
      setRows(list2);
      setHopes(found.filter(row => row.hope && bySid.has(row.sid) && !rec.textOf(row.sid, "hope").trim()).reduce((m, row) => ({ ...m, [row.sid]: row.hope }), {}));
      setPick(Object.fromEntries(list2.filter(r => r.state === "diff" || r.state === "new").map(r => [`${r.sid}|${r.area}`, true])));
      setNote([files > 1 && `파일 ${files}개`, other && `다른 영역 ${other}줄`, outside && `다른 반 ${outside}줄`].filter(Boolean).join(" · "));
    } catch (error) { showToast?.(`파일을 읽지 못했어요. (${error?.message || error})`, "error"); }
    setBusy(false);
  };
  const count = state => (rows || []).filter(r => r.state === state).length;
  const picked = (rows || []).filter(r => pick[`${r.sid}|${r.area}`]);
  const hopeCount = fillHope ? Object.keys(hopes).length : 0;
  const apply = async () => {
    if (!picked.length && !hopeCount) return;
    if (!window.confirm(`${picked.length ? `고른 ${picked.length}칸을 나이스 글로 바꿀까요?` : ""}${hopeCount ? `${picked.length ? "\n" : ""}진로희망 ${hopeCount}명을 나이스 '희망분야'로 채울까요?` : ""}\n바꾸기 전에 반 자료 백업 파일을 내려받아요.`)) return;
    if (!await rec.save()) return showToast?.("기존 글을 저장하지 못해 변경을 중단했습니다.", "error");
    downloadJson(`${backupName}_나이스반영전_${recordFileDate()}.json`, rec.backupDoc());
    picked.forEach(r => rec.edit(`s|${r.sid}|${r.area}`, r.text));
    if (hopeCount) Object.entries(hopes).forEach(([sid, hope]) => rec.edit(`s|${sid}|hope`, hope));
    showToast?.(`나이스 글 ${picked.length}칸${hopeCount ? ` · 진로희망 ${hopeCount}명` : ""}을 반영했어요.`, "success");
    onClose();
  };
  const label = { same: "같음", diff: "바뀜", new: "새 글", empty: "나이스 빈칸", none: "명단에 없음" };
  return createPortal(<div className="krw krw-modal" role="dialog" aria-modal="true" aria-label="나이스 파일 반영" onClick={event => { if (event.target === event.currentTarget) onClose(); }}><div className="krw-modal-box krw-neis">
    <header><b><FileSpreadsheet size={17} /> 나이스 파일 반영 · {grade}학년 {cls}반</b><button type="button" data-kdn-bare onClick={onClose} aria-label="닫기"><X size={16} /></button></header>
    <p>나이스에서 내려받은 <b>자율·자치 / 진로 / 행발 엑셀</b>(영역별 파일 여러 개 가능)을 올리면, 우리 반 글과 비교해 <b>달라진 칸만</b> 골라 나이스 글로 바꿔요. 나이스에서 바이트를 줄이는 등 고친 글을 다시 맞출 때 써요.</p>
    <div className="up"><button type="button" data-kdn-bare className="krw-btn pri" disabled={busy} onClick={() => inputRef.current?.click()}>{busy ? <Loader2 size={14} className="spin" /> : <FileSpreadsheet size={14} />} 나이스 엑셀 고르기</button><input ref={inputRef} type="file" hidden multiple accept=".xlsx,.xls" onChange={event => { const files = Array.from(event.target.files || []); event.target.value = ""; if (files.length) read(files); }} />{note && <small>{note}</small>}</div>
    {rows && <>
      <div className="sum">{["diff", "new", "same", "empty", "none"].filter(state => count(state)).map(state => <span key={state} className={`is-${state}`}>{label[state]} <b>{count(state)}</b></span>)}</div>
      <div className="krw-table-wrap"><table className="krw-neis-tbl"><thead><tr><th className="ck" /><th>학생</th><th>영역</th><th>지금</th><th>나이스</th><th>상태</th></tr></thead>
        <tbody>{rows.filter(r => r.state !== "same").map(r => { const k = `${r.sid}|${r.area}`; const st = bySid.get(r.sid); const lim = limitOf(r.area); const nb = neisBytes(r.text); const can = r.state === "diff" || r.state === "new" || r.state === "empty"; return <React.Fragment key={k}>
          <tr className={`is-${r.state}`}><td className="ck"><input type="checkbox" disabled={!can} checked={!!pick[k]} onChange={() => setPick(v => ({ ...v, [k]: !v[k] }))} aria-label="반영할 칸 고르기" /></td>
            <td className="who"><button type="button" data-kdn-bare onClick={() => setOpen(v => ({ ...v, [k]: !v[k] }))}>{st ? `${st.number} ${st.name}` : r.sid}</button></td><td>{RECORD_AREAS[r.area].short}</td>
            <td className="b">{neisBytes(r.cur).toLocaleString()}</td><td className={`b${nb > lim ? " over" : ""}`}>{nb.toLocaleString()}</td><td><span className={`tag is-${r.state}`}>{label[r.state]}</span></td></tr>
          {open[k] && <tr className="detail"><td /><td colSpan={5}><div><small>지금</small><p>{r.cur || "(비어 있음)"}</p></div><div><small>나이스</small><p>{r.text || "(비어 있음)"}</p></div></td></tr>}
        </React.Fragment>; })}</tbody></table></div>
      {Object.keys(hopes).length > 0 && <label className="krw-ai-chk"><input type="checkbox" checked={fillHope} onChange={event => setFillHope(event.target.checked)} /> 나이스 '희망분야'로 진로희망 {Object.keys(hopes).length}명 채우기 <small>(비어 있는 학생만)</small></label>}
      {count("same") > 0 && <p className="same">같은 칸 {count("same")}개는 목록에서 뺐어요. 학생을 누르면 두 글을 비교해 볼 수 있어요.</p>}
      <div className="ft"><span>{picked.length ? `${picked.length}칸을 나이스 글로 바꿔요` : "바꿀 칸을 골라 주세요"}{count("empty") ? " · '나이스 빈칸'은 고르면 우리 쪽 글이 지워져요" : ""}</span><button type="button" data-kdn-bare className="krw-btn pri" disabled={!picked.length && !hopeCount} onClick={apply}><Check size={14} /> 고른 칸 반영</button></div>
    </>}
  </div></div>, document.body);
}
// 교과담임 엑셀 양식·올리기: 활동(수행평가 영역)마다 칸을 나눈 엑셀을 받고, 이미 쓴 엑셀을 올려 활동 칸에 채워요.
// 엑셀 머리글이 활동 이름과 같으면 그 활동에, 없는 이름은 새 활동으로 만들 수 있어요. '총합본' 칸은 읽지 않아요.
function SubjectExcelModal({ acts, students, rec, book, fileLabel, showToast, onClose }) {
  const [withText, setWithText] = useState(true);
  const [plan, setPlan] = useState(null); // { cols: [{ label, actId|null, use }], rows: [{ st, texts }], conflicts }
  const [busy, setBusy] = useState(false);
  const inputRef = useRef(null);
  const download = async () => {
    if (!acts.length) { showToast?.("먼저 수행평가 활동을 추가해 주세요. 활동 이름이 엑셀 칸 이름이 돼요.", "error"); return; }
    await exportXlsx(`과세특_양식_${fileLabel}.xlsx`, [{ name: "과세특", header: ["번호", "학번", "이름", ...acts.map(act => act.name)], widths: [6, 9, 10, ...acts.map(() => 50)],
      rows: students.map(st => [st.number, st.sid, st.name, ...acts.map(act => (withText ? rec.textOf(st.sid, act.id) : ""))]) }]);
  };
  const read = async file => {
    setPlan(null); setBusy(true);
    try {
      const mod = await import("xlsx-js-style"); const XLSX = mod.default?.utils ? mod.default : mod;
      const wb = XLSX.read(await file.arrayBuffer(), { type: "array" });
      const parsed = parseCheckSheet(XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: "", raw: false }));
      if (parsed.error) { showToast?.(parsed.error, "error"); setBusy(false); return; }
      const key = v => String(v || "").replace(/\s+/g, "");
      const cols = parsed.columns.map(col => { const total = /총합|합계/.test(col.label); const act = acts.find(a => key(a.name) === key(col.label)); return { label: col.label, actId: act?.id || null, use: !total, total }; });
      setPlan({ cols, ...matchSubjectSheetRows(parsed.rows, students) });
    } catch (error) { showToast?.(`파일을 읽지 못했어요. (${error?.message || error})`, "error"); }
    setBusy(false);
  };
  const changed = (row, col, i) => col.use && row.texts[i].trim() &&
    (!col.actId || normText(rec.textOf(row.st.sid, col.actId)) !== normText(row.texts[i]));
  const changes = plan ? plan.rows.reduce((n, row) => n + plan.cols.filter((col, i) => changed(row, col, i)).length, 0) : 0;
  const apply = async () => {
    if (busy || !changes) return;
    const newActs = []; const ids = plan.cols.map(col => { if (!col.use) return null; if (col.actId) return col.actId; const id = uid(); newActs.push({ id, name: col.label }); return id; });
    if (!window.confirm(`엑셀 글 ${changes}칸을 활동 칸에 넣을까요?${newActs.length ? `\n새 활동 ${newActs.length}개(${newActs.map(a => a.name).join(", ")})를 만들어요.` : ""}\n바꾸기 전에 반 자료 백업 파일을 내려받아요.`)) return;
    setBusy(true);
    if (!await rec.save()) { setBusy(false); return showToast?.("기존 글을 저장하지 못해 변경을 중단했습니다.", "error"); }
    downloadJson(`과세특_${fileLabel}_엑셀반영전_${recordFileDate()}.json`, rec.backupDoc());
    if (newActs.length) rec.edit("acts", [...rec.activities, ...newActs]);
    plan.rows.forEach(row => plan.cols.forEach((col, i) => { const id = ids[i]; const text = String(row.texts[i] || "").trim(); if (id && changed(row, col, i)) rec.edit(`s|${row.st.sid}|${id}`, text); }));
    showToast?.(`엑셀 글을 반영했어요(${plan.rows.length}명).`, "success");
    onClose();
  };
  return createPortal(<div className="krw krw-modal" role="dialog" aria-modal="true" aria-label="과세특 엑셀" onClick={event => { if (event.target === event.currentTarget) onClose(); }}><div className="krw-modal-box krw-sjx">
    <header><b><FileSpreadsheet size={17} /> 과세특 엑셀 · {book?.subject} {book?.label}</b><button type="button" data-kdn-bare onClick={onClose} aria-label="닫기"><X size={16} /></button></header>
    <section><h4>① 양식 받기</h4><p>수행평가 활동마다 칸이 나뉜 엑셀이에요(번호 · 학번 · 이름 · 활동…). 엑셀에서 써서 ②로 올리면 돼요.</p>
      <div className="row"><label className="krw-ai-chk"><input type="checkbox" checked={withText} onChange={event => setWithText(event.target.checked)} /> 지금 쓴 글 채워서 받기</label><button type="button" data-kdn-bare className="krw-btn" onClick={download}><Download size={14} /> 양식 받기 ({acts.length}개 활동)</button></div></section>
    <section><h4>② 이미 쓴 엑셀 올리기</h4><p>첫 줄(머리글)에 <b>학번 또는 이름</b>과 활동 칸이 있으면 돼요. 머리글이 활동 이름과 같으면 그 활동에, 없는 이름은 새 활동으로 넣어요. '총합본'·'바이트' 칸은 읽지 않아요.</p>
      <div className="row"><button type="button" data-kdn-bare className="krw-btn pri" disabled={busy} onClick={() => inputRef.current?.click()}>{busy ? <Loader2 size={14} className="spin" /> : <FileSpreadsheet size={14} />} 엑셀 고르기</button><input ref={inputRef} type="file" hidden accept=".xlsx,.xls,.csv" onChange={event => { const file = event.target.files?.[0]; event.target.value = ""; if (file) read(file); }} /></div>
      {plan && <>
        <ul className="cols">{plan.cols.map((col, i) => <li key={i} className={col.use ? "" : "off"}><label><input type="checkbox" checked={col.use} onChange={() => setPlan(v => ({ ...v, cols: v.cols.map((c, j) => j === i ? { ...c, use: !c.use } : c) }))} /><b>{col.label}</b></label><span>{col.total ? "총합본(읽지 않음)" : col.actId ? "→ 같은 이름 활동" : "→ 새 활동으로"}</span></li>)}</ul>
        <p className="sum">학생 {plan.rows.length}명 · 바뀌는 칸 {changes}개</p>
        {plan.conflicts.length > 0 && <div className="krw-alert" role="alert">
          <b>학생 정보가 맞지 않는 {plan.conflicts.length}행은 제외합니다.</b>
          <div>{plan.conflicts.slice(0, 8).map(c => `${c.sheetRow}행 ${c.reason}`).join(" · ")}{plan.conflicts.length > 8 && " 외 " + (plan.conflicts.length - 8) + "행"}</div>
        </div>}
        <div className="ft"><span>같은 글인 칸은 그대로 두고, 엑셀에 빈칸이면 지우지 않아요.</span><button type="button" data-kdn-bare className="krw-btn pri" disabled={busy || !changes} onClick={apply}><Check size={14} /> 활동 칸에 넣기</button></div>
      </>}
    </section>
  </div></div>, document.body);
}
// '학년 자료' 탭: 학년 단위로 모아 쓰는 자료(행사 세특 취합 파일 · 2학년부 활동 배정·소감문)를 한곳에서
// 숨은 단계 없이 한 줄 메뉴: 행사 세특 · 활동·누가기록 · 학생 소감문 · 활동 배정 · 파일 관리(학년부 자료가 있을 때)
const GRADE_PARTS = [["events", "행사 세특", "부서 취합 파일 · 반별 확인", CalendarCheck], ["activities", "활동·누가기록", "일자 · 이수시간 · 기록 복사", ClipboardPaste], ["reflections", "학생 소감문", "제출 현황 · 응답 보기", MessageSquareText], ["assignments", "활동 배정", "학생별 배정 확인", Users], ["files", "파일 관리", "업무 · 소감문 파일 올리기", Upload]];
function GradeDataTab({ legacy, events }) {
  const parts = legacy ? GRADE_PARTS : GRADE_PARTS.slice(0, 1);
  const [part, setPart] = useState(() => { try { const v = localStorage.getItem("kd_rec_grade_part"); return parts.some(p => p[0] === v) ? v : v === "legacy" && legacy ? "activities" : "events"; } catch { return "events"; } });
  const pick = value => { setPart(value); try { localStorage.setItem("kd_rec_grade_part", value); } catch { /* 편의 기능 */ } };
  return <div className="krw-body rw-grade" data-part={part}>
    <div className="rw-section-line"><h2 className="rw-section">학년 자료</h2>
    {parts.length > 1 && <div className="rw-grade-views" role="tablist" aria-label="학년 자료">
      {parts.map(([key, label, sub, Icon]) => <button key={key} type="button" data-kdn-bare role="tab" aria-selected={part === key} onClick={() => pick(key)}><Icon size={15} /><span><b>{label}</b><small>{sub}</small></span></button>)}
    </div>}
    </div>
    {part === "events" || !legacy ? events : (
      <React.Suspense fallback={<LoadState title={parts.find(([key]) => key === part)?.[1] || "학년 자료"} />}>
        {React.cloneElement(legacy, { section: part })}
      </React.Suspense>
    )}
  </div>;
}
// 학급담임 '행사' 창: 우리 반 행사별 확인 현황 + 고른 행사를 반 전체 학생 칸에 한 번에 넣기
function EventFilesModal({ ev, students, rec, showToast, onClose, onPick = null }) {
  const readOnlyView = useContext(ReadOnlyContext);
  const [mode, setMode] = useState("events"); // events: 행사별 일괄 · students: 학생별 현황
  const sids = new Set(students.map(s => s.sid));
  const mine = (ev.doc.items || []).filter(item => sids.has(item.sid));
  const events = new Map();
  mine.forEach(item => { const st = evNeeds(rec, item) ? "" : rec.textOf(item.sid, evStatusKey(item)); const row = events.get(item.eventKey) || { item, total: 0, done: 0, left: 0 }; row.total += 1; if (st) row.done += 1; else row.left += 1; events.set(item.eventKey, row); });
  const rows = Array.from(events.values());
  const [pick, setPick] = useState(() => Object.fromEntries(rows.filter(row => row.left).map(row => [row.item.eventKey, true])));
  const picked = rows.filter(row => pick[row.item.eventKey]);
  // 학생·영역마다 넣을 글을 모아 한 번에(같은 칸을 여러 번 고치면 앞의 글이 덮이므로)
  const applyBulk = () => {
    const keys = new Set(picked.map(row => row.item.eventKey));
    const plan = new Map(); // `${sid}|${area}` → [items]
    mine.filter(item => keys.has(item.eventKey) && evNeeds(rec, item)).forEach(item => { const k = `${item.sid}|${item.area}`; if (!plan.has(k)) plan.set(k, []); plan.get(k).push(item); });
    if (!plan.size) { showToast?.("넣을 학생이 없어요. 이미 모두 확인했어요.", "success"); return; }
    const people = new Set(Array.from(plan.keys()).map(k => k.split("|")[0])).size;
    if (!window.confirm(`고른 행사 ${picked.length}개를 우리 반 ${people}명의 칸 끝에 넣고 '반영함'으로 표시할까요?\n('빼기'·'반영함'으로 이미 확인한 학생은 건너뛰어요. 넣은 뒤에도 학생마다 고쳐 쓸 수 있어요.)`)) return;
    let added = 0;
    plan.forEach((list, k) => {
      const [sid, area] = k.split("|");
      const field = rec.textOf(sid, area);
      const add = list.map(item => item.text.trim()).filter(text => !field.includes(text)).join("\n"); // 행사마다 줄 바꿈
      if (add) { rec.edit(`s|${sid}|${area}`, field.trim() ? `${field.trim()}\n${add}` : add); added += 1; }
      list.forEach(item => rec.edit(`s|${sid}|${evStatusKey(item)}`, "in"));
    });
    showToast?.(`${people}명의 칸에 행사 특기사항을 넣었어요. 바이트 한도를 넘은 학생은 '한도 초과'으로 확인해 주세요.`, "success");
    setPick({});
  };
  // 이미 넣은 행사 글을 행사마다 한 줄로(예전에 띄어쓰기로 붙여 넣은 칸 정리)
  const fixLines = () => {
    const plan = new Map();
    mine.forEach(item => { const k = `${item.sid}|${item.area}`; if (!plan.has(k)) plan.set(k, []); plan.get(k).push(item.text); });
    let changed = 0;
    plan.forEach((texts, k) => { const [sid, area] = k.split("|"); const field = rec.textOf(sid, area); const next = lineBreakEvents(field, texts); if (next !== field) { rec.edit(`s|${sid}|${area}`, next); changed += 1; } });
    showToast?.(changed ? `${changed}칸의 행사 글을 행사마다 줄 바꿨어요.` : "줄 바꿀 칸이 없어요. 이미 행사마다 줄이 바뀌어 있어요.", "success");
  };
  return createPortal(<div className="krw krw-modal" role="dialog" aria-modal="true" aria-label="행사 특기사항" onClick={event => { if (event.target === event.currentTarget) onClose(); }}><div className="krw-modal-box krw-evf">
    <header><b><CalendarCheck size={17} /> 행사 특기사항 · 우리 반</b><button type="button" data-kdn-bare onClick={onClose} aria-label="닫기"><X size={16} /></button></header>
    <div className="krw-refl-seg" role="tablist"><button type="button" data-kdn-bare role="tab" aria-selected={mode === "events"} onClick={() => setMode("events")}>행사별 · 반 전체 넣기</button><button type="button" data-kdn-bare role="tab" aria-selected={mode === "students"} onClick={() => setMode("students")}>학생별 현황</button></div>
    {mode === "students" ? <StudentEventGrid students={students} rows={rows} mine={mine} rec={rec} onPick={onPick ? (sid, area) => { onPick(sid, area); onClose(); } : null} /> : <>
    <p>부서에서 보낸 행사 특기사항을 <b>반 전체 학생 칸에 한 번에</b> 넣을 수 있어요. 넣을 행사를 고르고 아래 버튼을 눌러요. 파일은 <b>'학년 자료 → 행사 세특'</b>에서 올려요.</p>
    {rows.length ? <table className="krw-evf-tbl"><thead><tr>{!readOnlyView && <th className="ck" />}<th>행사</th><th>영역</th><th>대상</th><th>확인</th></tr></thead><tbody>{rows.map(({ item, total, done, left }) => <tr key={item.eventKey} className={left ? "is-left" : ""}>
      {!readOnlyView && <td className="ck"><input type="checkbox" aria-label={`${item.event} 고르기`} disabled={!left} checked={!!pick[item.eventKey]} onChange={() => setPick(v => ({ ...v, [item.eventKey]: !v[item.eventKey] }))} /></td>}
      <td><b>{item.event}</b></td><td>{RECORD_AREAS[item.area].short}</td><td>{total}명</td><td>{done}/{total}</td></tr>)}</tbody></table> : <p className="none">우리 반 학생의 행사 특기사항이 아직 없어요.</p>}
    {!readOnlyView && rows.length > 0 && <div className="ft"><span>{picked.length ? `고른 행사 ${picked.length}개 · 확인 안 한 학생 ${picked.reduce((sum, row) => sum + row.left, 0)}명분` : "넣을 행사를 골라 주세요"}</span><button type="button" data-kdn-bare className="krw-btn pri" disabled={!picked.length} onClick={applyBulk}><Users size={14} /> 반 전체 칸에 넣기</button></div>}
    {!readOnlyView && rows.length > 0 && <p className="krw-evf-fix"><button type="button" data-kdn-bare className="krw-linkbtn" onClick={fixLines}>이미 넣은 행사 글 줄 바꾸기(반 전체)</button> — 예전에 띄어 쓰기로 붙여 넣은 칸을 행사마다 한 줄로 정리해요.</p>}
    </>}
  </div></div>, document.body);
}
// 학생 × 행사 표: ✓ 반영함 · 뺌 · ● 확인 안 함 · 빈칸은 대상 아님
function StudentEventGrid({ students, rows, mine, rec, onPick }) {
  if (!rows.length) return <p className="none">우리 반 학생의 행사 특기사항이 아직 없어요.</p>;
  const has = new Map(mine.map(item => [`${item.sid}|${item.eventKey}`, item]));
  return <div className="krw-table-wrap krw-evgrid"><table><thead><tr><th className="nm">학생</th>{rows.map(({ item }) => <th key={item.eventKey} title={item.event}><span className={`krw-refl-tag is-${item.area}`}>{RECORD_AREAS[item.area].short}</span><b>{item.event}</b></th>)}<th>남음</th></tr></thead>
    <tbody>{students.map(st => { let left = 0; const cells = rows.map(({ item }) => { const it = has.get(`${st.sid}|${item.eventKey}`); if (!it) return <td key={item.eventKey} className="na" />; const v = evNeeds(rec, it) ? "" : rec.textOf(st.sid, evStatusKey(it)); if (!v) left += 1; const chg = !v && it.changedAt && rec.textOf(st.sid, evStatusKey(it)) === "in"; return <td key={item.eventKey} className={chg ? "is-chg" : v ? `is-${v}` : "is-left"} title={chg ? "글이 바뀌었어요(바꿔 넣을 차례)" : v === "in" ? "반영함" : v === "out" ? "뺌" : it.newAt ? "새로 생긴 행사" : "확인 안 함"}>{chg ? "바뀜" : v === "in" ? "✓" : v === "out" ? "뺌" : it.newAt ? "새로" : "●"}</td>; });
      return <tr key={st.sid} className={left ? "has-left" : ""}><th className="nm">{onPick ? <button type="button" data-kdn-bare onClick={() => onPick(st.sid, rows.find(({ item }) => has.has(`${st.sid}|${item.eventKey}`) && !rec.textOf(st.sid, evStatusKey(item)))?.item.area)}>{st.number} {st.name}</button> : <>{st.number} {st.name}</>}</th>{cells}<td className="left">{left || ""}</td></tr>; })}</tbody></table>
    <p className="legend">✓ 반영함 · 뺌 · <b>●</b> 확인 안 함 · 빈칸은 대상 아님{onPick ? " · 학생을 누르면 그 학생으로 가요" : ""}</p></div>;
}
// 학생 화면 위: 이 학생의 행사 한 줄(영역·확인 상태). 누르면 그 영역 탭으로
function EventStrip({ items, rec, sid, onFocus }) {
  if (!items.length) return null;
  return <div className="krw-evstrip"><span className="lb"><CalendarCheck size={13} /> 행사 {items.length}</span>{items.map(item => { const v = evNeeds(rec, item) ? "" : rec.textOf(sid, evStatusKey(item)); return <button key={item.eventKey} type="button" data-kdn-bare className={`chip is-${v || "left"}`} title={`${RECORD_AREAS[item.area].label} · ${v === "in" ? "반영함" : v === "out" ? "뺌" : "확인 안 함"}`} onClick={() => onFocus?.(item.area)}><i className={`a is-${item.area}`}>{RECORD_AREAS[item.area].short}</i>{item.event}<em>{v === "in" ? "✓" : v === "out" ? "뺌" : "●"}</em></button>; })}</div>;
}
// 자율·진로 탭을 오가지 않아도 해당 학생의 모든 행사와 처리 상태를 한 번에 확인한다.
function StudentEvents({ student, eventsOf, remaining, rec }) {
  const ref = useRef(null);
  const total = eventsOf(student).length;
  useEffect(() => {
    if (!total) return;
    const outside = event => {
      if (ref.current?.open && !ref.current.contains(event.target)) ref.current.open = false;
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
    };
  }, [total]);
  if (!total) return null;
  return <details className="krw-events" ref={ref} onKeyDown={event => {
    if (event.key === "Escape" && ref.current.open) {
      event.preventDefault();
      ref.current.open = false;
      ref.current.querySelector("summary").focus();
    }
  }}>
    <summary data-tour="rw-events"><CalendarCheck size={16}/>행사 {total}건{remaining > 0 && <b>미확인 {remaining}</b>}<ChevronDown size={14}/></summary>
    <section aria-label="학생별 행사">
      <header><strong>{student.number}번 {student.name} · 행사 {total}건</strong>
        <button type="button" data-kdn-bare aria-label="행사 닫기" onClick={() => {
          ref.current.open = false;
          ref.current.querySelector("summary").focus();
        }}><X size={16}/></button>
      </header>
      {HOMEROOM_AREAS.map(area => <EventBox key={area} items={eventsOf(student, area)} rec={rec} sid={student.sid} area={area} />)}
    </section>
  </details>;
}
// 학생 한 명의 행사 특기사항: 하나씩 '칸에 넣기'(넣고 반영 표시) 또는 '빼기'(이 학생은 안 씀). 표시는 되돌릴 수 있어요.
function EventBox({ items, rec, sid, area }) {
  const readOnlyView = useContext(ReadOnlyContext);
  const [open, setOpen] = useState({});
  useEffect(() => { setOpen({}); }, [sid]);
  if (!items.length) return null;
  const status = item => rec.textOf(sid, evStatusKey(item));
  const mark = (item, value) => rec.edit(`s|${sid}|${evStatusKey(item)}`, value);
  const field = rec.textOf(sid, area);
  const insert = list => {
    const add = list.map(item => item.text.trim()).filter(text => !field.includes(text)).join("\n"); // 행사마다 줄 바꿈
    if (add) rec.edit(`s|${sid}|${area}`, field.trim() ? `${field.trim()}\n${add}` : add);
    list.forEach(item => mark(item, "in"));
  };
  const needs = item => !status(item) || (status(item) === "in" && !field.trim());
  // 바뀐 행사: 칸에 이전 글이 있으면 새 글로 바꾸고, 없으면 끝에 넣어요
  const replaceChanged = item => { const old = String(item.prevText || "").trim(); const next = old && field.includes(old) ? field.replace(old, item.text.trim()) : (field.trim() ? `${field.trim()}\n${item.text.trim()}` : item.text.trim()); rec.edit(`s|${sid}|${area}`, next); mark(item, "in"); };
  const left = items.filter(needs);
  const label = RECORD_AREAS[area]?.short || "";
  return <div className={`krw-evbox${left.length ? " has-left" : ""}`} data-tour={writingDesk ? undefined : "rw-events"}>
    <div className="hd"><CalendarCheck size={14} /><b>{writingDesk ? RECORD_AREAS[area].label : "행사 특기사항"}</b><span>{left.length ? <em>미확인 {left.length}건</em> : <i><Check size={12} /> 확인 완료</i>}</span>
      {left.length > 1 && !readOnlyView && <button type="button" data-kdn-bare className="krw-mini" onClick={() => insert(left)}>남은 {left.length}개 모두 넣기</button>}</div>
    <ul>{items.map(item => { const st = status(item); const inField = eventInField(field, item.text); const edited = inField && !field.includes(item.text.trim()); return <li key={item.eventKey} className={st ? `is-${st}` : ""}>
      <div className="body"><button type="button" data-kdn-bare className="ttl" onClick={() => setOpen(v => ({ ...v, [item.eventKey]: !v[item.eventKey] }))} title="눌러서 전체 글 보기"><b>{item.event}</b>{item.changedAt && !(st === "in" && field.includes(item.text.trim())) ? <span className="krw-evbadge is-chg" title="다시 올린 파일에서 글이 바뀌었어요">바뀜</span> : !st && item.newAt ? <span className="krw-evbadge is-new" title="다시 올린 파일에서 새로 생긴 행사예요">새로</span> : null}<small>{neisBytes(item.text).toLocaleString()} byte</small></button>
        <p className={open[item.eventKey] ? "is-open" : ""}>{item.text}</p>{item.changedAt && item.prevText && open[item.eventKey] && <p className="is-open krw-evprev"><b>이전 글</b> {item.prevText}</p>}</div>
      <div className="act">{readOnlyView ? null : !st ? <>
          <button type="button" data-kdn-bare className="go" onClick={() => insert([item])} title={`${label} 칸 끝에 이 글을 넣고 '반영함'으로 표시`}><ChevronLeft size={13} style={{ transform: "rotate(-90deg)" }} /> 칸에 넣기</button>
          <button type="button" data-kdn-bare className="skip" onClick={() => mark(item, "out")} title="이 학생은 이 행사를 쓰지 않아요">빼기</button></>
        : <><span className={`tag is-${st}`}>{st === "in" ? <><Check size={12} /> 반영함{edited ? " · 고쳐 씀" : ""}</> : "뺌"}</span>{st === "in" && !inField && (item.changedAt ? <button type="button" data-kdn-bare className="go" onClick={() => replaceChanged(item)} title="칸의 이전 글을 바뀐 글로 바꿔요(이전 글이 없으면 끝에 넣어요)">바뀐 글로 바꾸기</button> : <button type="button" data-kdn-bare className="go" onClick={() => insert([item])} title="칸에서 이 글이 지워졌어요. 다시 넣어요">다시 넣기</button>)}{false && <small className="warn" title="표시는 '반영함'인데 칸에 이 글이 없어요(고쳐 썼다면 괜찮아요)">칸에 원문 없음</small>}
          <button type="button" data-kdn-bare className="undo" onClick={() => mark(item, "")} title="확인 표시만 지워요(칸의 글은 그대로)">되돌리기</button></>}</div>
    </li>; })}</ul>
  </div>;
}

const reflKey = (year, grade, cls) => `kd_rec_refl_v1:${year}:${grade}-${cls}`;
// 소감문 목록 → 학번별(같은 활동은 긴 응답 하나만)
function groupReflections(list = []) {
    const best = new Map();
    list.forEach(item => {
      const sid = sidKey(item?.sid); const response = String(item?.response || "").trim(); const activity = String(item?.activity || item?.sourceSheet || "").replace(/\((\d{3,4})\)$/, "").replace(/[_-]+/g, " ").trim();
      if (!sid || !response || !activity) return;
      // 행사 특기사항 취합 파일이 소감문으로 잘못 올라간 경우(시트 이름에 '특기사항', 응답이 '진로' 같은 영역 이름뿐) 빼요.
      if (/특기\s*사항|학적|봉사/.test(`${item?.sourceSheet || ""} ${activity}`) || response.replace(/\s+/g, "").length < 10) return;
      const key = `${sid}::${activity}`;
      if (!best.has(key) || response.length > best.get(key).response.length) best.set(key, { id: item.id || key, activity, date: String(item?.date || "").trim(), response });
    });
    const out = new Map();
    best.forEach((value, key) => { const sid = key.split("::")[0]; if (!out.has(sid)) out.set(sid, []); out.get(sid).push(value); });
    return out;
}
// 입력·저장·개별 점검은 즉시 처리하고, 반 전체 문장 비교만 잠시 모아서 처리한다.
// 다른 반이나 이전 초안의 결과를 보여 주지 않는다. 비교창을 직접 열 때는 최신 내용을 사용한다.
function useHomeroomDuplicates(entries, ignore, open) {
  const [result, setResult] = useState(null);
  // 자동 저장이 끝나면 문서 객체는 바뀌어도 본문은 같을 수 있다.
  const current = useMemo(() => {
    if (!result || result.ignore !== ignore || result.entries.length !== entries.length) return null;
    return entries.every(({ sid, label, area, text }, i) => {
      const old = result.entries[i];
      return old.sid === sid && old.label === label && old.area === area && old.text === text;
    }) ? result.dups : null;
  }, [result, entries, ignore]);
  useEffect(() => {
    if (current || !entries.length) return;
    let worker;
    let active = true;
    const finish = dups => {
      worker?.terminate();
      if (active) setResult({ entries, ignore, dups });
    };
    const fallback = () => { if (active) finish(findDuplicateSentences(entries, { ignore })); };
    const timer = window.setTimeout(() => {
      try {
        worker = new Worker(new URL("./recordDuplicates.worker.js", import.meta.url), { type: "module" });
        worker.onmessage = event => finish(event.data);
        worker.onerror = event => { event.preventDefault(); fallback(); };
        worker.onmessageerror = fallback;
        worker.postMessage({ entries, ignore });
      } catch { fallback(); }
    }, 300);
    return () => { active = false; window.clearTimeout(timer); worker?.terminate(); };
  }, [entries, ignore, current]);
  return useMemo(() => current || (open ? findDuplicateSentences(entries, { ignore }) : []), [entries, ignore, current, open]);
}

// 한 명을 입력할 때 다른 학생의 점검 목록, 바이트, 편집기를 다시 그리지 않는다.
const HomeroomEntry = React.memo(function HomeroomEntry({ sid, number, name, area, limit, text, meta, check, accepted, edit, onOpen }) {
  const ok = parseOk(accepted);
  const toggle = (sig, on) => {
    const list = ok.filter(x => x !== sig);
    edit(`s|${sid}|ok`, JSON.stringify(on ? [...list, sig] : list));
  };
  return <Field label={`${number}번 ${name}`} hint={RECORD_AREAS[area].label} color={AREA_COLOR[area]}
    text={text} limit={limit} meta={meta} check={check} ok={ok} onOk={toggle} rows={4}
    onChange={value => edit(`s|${sid}|${area}`, value)}
    openEntry={() => onOpen(sid, area)} />;
});

function HomeroomWriter({ studentJump, owner, findHost, year, grade, classOptions, rosterFor, by, view, setView, check, showToast, onScope, gradeReflections = [] }) {
  const readOnlyView = useContext(ReadOnlyContext);
  const lim = key => areaLimit(key, grade); // 2026학년도 3학년은 예전 한도
  const [cls, setCls] = useState(() => classOptions.includes(studentJump?.cls) ? studentJump.cls : classOptions[0] || "");
  useEffect(() => { if (!classOptions.includes(cls)) setCls(classOptions[0] || ""); }, [classOptions.join(",")]); // eslint-disable-line react-hooks/exhaustive-deps
  const students = useMemo(() => Object.entries(rosterFor(grade) || {}).filter(([, info]) => String(info?.class) === String(cls)).map(([sid, info]) => ({ sid, name: info?.name || "", number: Number(info?.number) || Number(String(sid).slice(-2)) })).sort((a, b) => a.number - b.number), [rosterFor, grade, cls]);
  const compact = writingDesk;
  const storageKey = cls ? hrKey(year, grade, cls) : "";
  const rec = useRecordDoc(storageKey, by, owner);
  useEffect(() => {
    onScope(rec.loaded ? { storageKey, snapshot: rec.backupDoc } : null);
  }, [onScope, rec.loaded, storageKey, rec.backupDoc]);
  // 담임이 올린 소감문(이 반만): 2학년부 자료와 합쳐 보여요. 같은 파일 이름을 다시 올리면 그 파일 것만 바꿔요.
  const [classRefl, setClassRefl] = useState({ items: [], sources: [] });
  useEffect(() => { let alive = true; setClassRefl({ items: [], sources: [] }); if (cls) readStorage(reflKey(year, grade, cls), { items: [], sources: [] }).then(v => { if (alive) setClassRefl({ items: v?.items || [], sources: v?.sources || [] }); }).catch(() => null); return () => { alive = false; }; }, [year, grade, cls]);
  const reflectionsBySid = useMemo(() => groupReflections([...(gradeReflections || []), ...classRefl.items]), [gradeReflections, classRefl.items]);
  const uploadReflections = async files => {
    if (!files.length || !cls) return;
    try {
      const { parseReflectionWorkbook } = await import("./GradeDepartmentTools.jsx");
      const mine = new Set(students.map(st => sidKey(st.sid)));
      const parsed = await Promise.all(files.map(async f => parseReflectionWorkbook(await f.arrayBuffer(), f.name)));
      const names = new Set(parsed.map(x => x.source.name));
      const items = parsed.flatMap(x => x.reflections).filter(it => mine.has(sidKey(it.sid)));
      if (!items.length) { showToast?.(`${cls}반 학생의 소감문을 찾지 못했어요. 학번 · 이름 · 소감 칸이 있는 엑셀인지 확인해 주세요.`, "error"); return; }
      const result = await updateStorage(reflKey(year, grade, cls), { items: [], sources: [] }, cur => { const keep = (cur?.sources || []).filter(src => !names.has(src.name)); const keepIds = new Set(keep.map(src => src.id)); return { items: [...(cur?.items || []).filter(it => keepIds.has(it.sourceId)), ...items], sources: [...keep, ...parsed.map(x => ({ ...x.source, count: x.reflections.filter(it => mine.has(sidKey(it.sid))).length, by }))], updatedAt: new Date().toISOString() }; });
      if (result?.ok === false) throw new Error(result.error);
      setClassRefl({ items: result.value?.items || [], sources: result.value?.sources || [] });
      showToast?.(`${cls}반 소감문 ${items.length}건을 올렸어요.`, "success");
    } catch (error) { showToast?.(`소감문 파일을 읽지 못했어요. (${error?.message || "오류"})`, "error"); }
  };
  const [sid, setSid] = useState("");
  const [area, setArea] = useState("autonomy");
  const [find, setFind] = useState("");
  const [rosterHost, setRosterHost] = useState(null);
  const [filterHost, setFilterHost] = useState(null);
  const [filter, setFilter] = useState("all");
  const [side, setSide] = useEvidencePanel();
  const [focused, setFocused] = useState(false);
  const [paste, setPaste] = useState(false);
  const [dupOpen, setDupOpen] = useState(false);
  const [evOpen, setEvOpen] = useState(false);
  const [clearOpen, setClearOpen] = useState(false);
  const [neisOpen, setNeisOpen] = useState(false);
  // 소감문 일괄: 반 학생 모두의 소감문을 영역별 누가기록에 담기(이미 담긴 건 건너뜀)
  const bulkReflections = () => {
    const plan = students.map(s => [s, reflectionsBySid.get(sidKey(s.sid)) || []]).filter(([, list]) => list.length);
    if (!plan.length) { showToast?.("이 반 학생의 소감문이 없어요.", "error"); return; }
    if (!window.confirm(`${cls}반 학생 ${plan.length}명의 소감문을 영역별 누가기록 끝에 담을까요? (이미 담긴 건 건너뛰고, 생기부 칸에는 넣지 않아요)`)) return;
    const total = plan.reduce((sum, [s, list]) => sum + reflectionsToMemo(rec, s.sid, list), 0);
    showToast?.(total ? `소감문 ${total}개를 ${plan.length}명의 누가기록에 담았어요.` : "이미 모두 누가기록에 담겨 있어요.", "success");
  };
  // 학생별 보기에서 한 번에 한 영역만(자율·자치 / 진로 / 행발). '모두'는 예전처럼 세 칸을 한 화면에.
  const panelId = React.useId();
  const folds = useFieldFolds(storageKey, sid);
  const [focus, setFocusRaw] = useState(() => { try { const v = localStorage.getItem("kd_rec_hr_focus"); return ["autonomy", "career", "behavior", "all"].includes(v) ? v : "autonomy"; } catch { return "autonomy"; } });
  const setFocus = value => { setFocusRaw(value); try { localStorage.setItem("kd_rec_hr_focus", value); } catch { /* 편의 기능 */ } };
  const fieldsRef = useRef(null);
  useEffect(() => {
    if (fieldsRef.current) fieldsRef.current.scrollTop = 0;
  }, [sid, focus]);
  const ev = useEventDoc(year, grade);
  const eventsOf = (s, area) => {
    const items = ev.bySid.get(s.sid) || [];
    return area ? items.filter(item => item.area === area) : items;
  };
  const eventLeft = s => eventsOf(s).filter(item => evNeeds(rec, item)).length;
  const classEvents = students.reduce((sum, s) => sum + eventsOf(s).length, 0);
  useEffect(() => { if (!students.some(s => s.sid === sid)) setSid(students[0]?.sid || ""); }, [students]); // eslint-disable-line react-hooks/exhaustive-deps
  const usedStudentJump = useRef(null);
  useEffect(() => {
    if (!studentJump?.recordSid || usedStudentJump.current === studentJump.at) return;
    const target = students.find(s => s.sid === studentJump.recordSid);
    if (!target) return;
    usedStudentJump.current = studentJump.at;
    setFilter("all"); setFind(""); setSid(target.sid); setView("student");
  }, [studentJump, students, setView]);
  const filled = s => HOMEROOM_AREAS.filter(key => rec.textOf(s.sid, key).trim()).length;
  const doneState = s => completionOf(rec, s.sid, HOMEROOM_AREAS);
  const doneTotal = students.filter(s => doneState(s).done).length;
  useWorkSummary("z-records", rec.loaded && students.length
    ? `${grade}학년 ${cls}반 · 기재 완료 ${doneTotal}/${students.length}명${rec.canOutput() ? "" : " · 저장 확인 중"}` : "");
  const doneButton = (s, label) => <DoneButton rec={rec} sid={s.sid} state={doneState(s)} unit="영역" label={label} />;
  const isOver = s => HOMEROOM_AREAS.some(key => overLimit(rec.textOf(s.sid, key), lim(key)));
  const okOf = sid => parseOk(rec.textOf(sid, "ok"));
  const toggleOk = sid => (sig, on) => { const list = okOf(sid).filter(x => x !== sig); rec.edit(`s|${sid}|ok`, JSON.stringify(on ? [...list, sig] : list)); };
  // 학생 필터에서 매번 학급 전체의 같은 본문에 점검 규칙을 다시 실행하지 않는다.
  const issueCache = useMemo(() => new Map(), [storageKey]);
  const isIssue = s => {
    const accepted = rec.textOf(s.sid, "ok");
    return HOMEROOM_AREAS.some(key => {
      const id = s.sid + "|" + key;
      const text = rec.textOf(s.sid, key);
      const saved = issueCache.get(id);
      if (saved?.text === text && saved.accepted === accepted) return saved.hasIssue;
      const issue = hasIssue(text, parseOk(accepted));
      issueCache.set(id, { text, accepted, hasIssue: issue });
      return issue;
    });
  };
  const test = { all: () => true, empty: s => !doneState(s).done, over: isOver, issue: isIssue, event: s => eventLeft(s) > 0 };
  const counts = { empty: students.filter(test.empty).length, over: students.filter(isOver).length, ...(check ? { issue: students.filter(isIssue).length } : {}), ...(classEvents ? { event: students.filter(test.event).length } : {}) };
  const matches = s => !find.trim() || s.name.includes(find.trim()) || s.sid.includes(find.trim()) || String(s.number) === find.trim();
  const shown = students.filter(s => matches(s) && (test[filter] || test.all)(s));
  useEffect(() => {
    if ((!check && filter === "issue") || (!classEvents && filter === "event")) setFilter("all");
  }, [check, classEvents, filter]);
  // 거르는 순간과 학생 이동 때만 점검이 있는 영역으로 이동한다. 입력 중에는 포커스를 옮기지 않는다.
  const pickStudent = (id, checking = filter === "issue") => {
    setSid(id);
    if (!checking || focus === "all") return;
    const has = key => hasIssue(rec.textOf(id, key), okOf(id));
    const first = HOMEROOM_AREAS.find(has);
    if (first && !has(focus)) setFocusRaw(first);
  };
  const chooseFilter = next => {
    setFilter(next);
    const target = studentForFilter(students, sid, matches, test[next]);
    if (target) pickStudent(target.sid, next === "issue");
  };
  const openStudent = id => { pickStudent(id); setView?.("student"); };
  // 영역마다 따로 비교하고(어느 영역에서 겹쳤는지), 부서 행사 특기사항 원문에서 온 문장은 같은 문장으로 보지 않아요.
  // 겹친 문장에서 학생을 누르면 그 학생 · 그 영역으로
  const pickDup = (id, area) => { setSid(id); if (area && focus !== "all") setFocus(area); setView?.("student"); };
  const eventTexts = useMemo(() => Array.from(new Set((ev.doc.items || []).map(item => item.text))), [ev.doc.items]);
  const entries = useMemo(() => students.flatMap(s => HOMEROOM_AREAS.map(key => ({
    sid: s.sid, label: `${s.number}번`, area: key, areaLabel: RECORD_AREAS[key].short, text: rec.textOf(s.sid, key),
  }))), [students, rec.textOf]);
  const dups = useHomeroomDuplicates(entries, eventTexts, dupOpen);
  const areaCounts = Object.fromEntries(HOMEROOM_AREAS.map(key => [key, students.filter(s => rec.textOf(s.sid, key).trim()).length]));
  const openEntry = useCallback((id, key) => {
    setSid(id);
    setFocusRaw(key);
    setView("student");
  }, [setView]);
  const current = students.find(s => s.sid === sid);
  const allOpen = focus === "all" && HOMEROOM_AREAS.every(key => folds.expanded(key, true));
  const lastArea = useRef("autonomy");
  useEffect(() => { if (focus !== "all") lastArea.current = focus; }, [focus]);
  const switchAll = () => {
    folds.change(HOMEROOM_AREAS.map(key => [key, true]));
    setFocus(allOpen ? lastArea.current : "all");
  };
  const areaFold = key => {
    if (focus === "all") return folds.field(key);
    const toggle = () => {
      if (focus !== key) { setFocus(key); return; }
      folds.change(HOMEROOM_AREAS.map(k => [k, false]));
      setFocusRaw("all");
    };
    return { open: focus === key, toggle };
  };
  const dupNote = current && <DupStudentNote dups={dups} sid={current.sid} onPick={pickDup} />;
  const idx = shown.findIndex(s => s.sid === sid);
  const go = step => { const next = shown[idx + step]; if (next) pickStudent(next.sid); };
  const saveNow = useCallback(async () => { if (await rec.save()) showToast?.("저장했어요.", "success"); }, [rec, showToast]);
  useWriterKeys({ onNext: () => go(1), onPrev: () => go(-1), onSave: saveNow });

  const blocksFor = list => list.map(s => ({ no: `${s.number}번`, name: s.name, sub: s.sid, complete: doneState(s).done, parts: HOMEROOM_AREAS.map(key => { const text = rec.textOf(s.sid, key); return { label: RECORD_AREAS[key].label, text, bytes: neisBytes(text), limit: lim(key), issues: issueLine(text, okOf(s.sid)) }; }) }));
  const output = (scope, kind) => {
    if (!rec.canOutput()) return showToast?.("기록을 불러오고 저장을 마친 뒤 출력하세요.", "error");
    const list = scope === "student" ? (current ? [current] : []) : students;
    if (!list.length) return showToast?.("출력할 학생이 없어요.", "error");
    const title = `${grade}학년 ${cls}반 학급담임 생기부`;
    if (kind === "print") { if (!printRecords({ title, homeroom: true, subtitle: `${year}학년도 · ${scope === "student" ? `${current.number}번 ${current.name}` : `${list.length}명`}`, blocks: blocksFor(list) })) showToast?.("인쇄 창을 열지 못했어요. 팝업 차단을 확인해 주세요.", "error"); return; }
    exportXlsx(`${title}_${scope === "student" ? `${current.number}번` : "반전체"}.xlsx`, [{ name: `${cls}반`, header: ["번호", "학번", "이름", ...HOMEROOM_AREAS.flatMap(key => [RECORD_AREAS[key].label, "바이트"])], widths: [6, 9, 10, ...HOMEROOM_AREAS.flatMap(() => [60, 8])],
      rows: list.map(s => [s.number, s.sid, s.name, ...HOMEROOM_AREAS.flatMap(key => { const text = rec.textOf(s.sid, key); return [text, neisBytes(text)]; })]) }]);
  };

  const hopeField = current && <label className="krw-hope"><span>진로희망</span>
    <input value={rec.textOf(current.sid, "hope")} readOnly={readOnlyView} placeholder={compact ? "입력" : "예: 건축가, 간호 계열 (AI 요청문에 넣을 수 있어요)"} title="희망 진로를 AI 요청문에 넣을 수 있어요" onChange={event => rec.edit(`s|${current.sid}|hope`, event.target.value)} />
  </label>;
  if (!classOptions.length) return <div className="krw-empty"><Users size={20} /><b>담임 반 정보가 없어요.</b><span>내 정보에서 담임 학년·반을 확인해 주세요.</span></div>;
  return <div className="krw-body krw-writer-desk" data-view={view}>
    <div className="krw-bar" data-tour="rw-bar">
      {classOptions.length > 1 ? <select className="krw-class-picker" value={cls} onChange={event => { setCls(event.target.value); setFilter("all"); setFind(""); }} aria-label="반">{classOptions.map(c => <option key={c} value={c}>{grade}학년 {c}반</option>)}</select> : <b className="krw-scope">{grade}학년 {cls}반 담임</b>}
      {rec.loaded && students.length > 0 && <Progress homeroom filterHost={filterHost}
        batch={readOnlyView ? null : { shown, doneState, rec }}
        allFilled={students.filter(s => doneState(s).all).length}
        getStarted={() => students.filter(s => filled(s) > 0).length}
        getBreakdown={() => HOMEROOM_AREAS.map(id => ({ id, label: RECORD_AREAS[id].label, count: areaCounts[id] }))}
        done={doneTotal} total={students.length} filter={filter} setFilter={chooseFilter} counts={counts} />}
      {view !== "student" && <FindBox find={find} setFind={setFind} host={findHost} />}
      <span className="sp" />
      <WriterActions rosterRef={setRosterHost} status={<span className="krw-saved-state" role="status">{readOnlyView ? "조회 전용" : <SaveBadge rec={rec} />}</span>}>
      <button type="button" data-kdn-bare className="krw-btn pri" onClick={saveNow} disabled={!Object.keys(rec.pending).length || rec.status === "saving" || rec.status === "conflict"}><Save size={15} /> 지금 저장</button>
      <PrintMenu onPick={output} scopes={[["student", "지금 학생"], ["class", `${cls}반 전체`]]} />
      <RecordTools>
        <button type="button" data-kdn-bare className="krw-btn" data-tour="rw-evbtn" onClick={() => setEvOpen(true)} title="부서별 행사 특기사항 취합 파일 올리기 · 반 확인 현황"><CalendarCheck size={15} /><span className="lb">행사</span>{classEvents > 0 && <em className="krw-cnt">{students.filter(test.event).length || "✓"}</em>}</button>
        <button type="button" data-kdn-bare className="krw-btn sec" onClick={() => setDupOpen(true)} title="같은 문장 점검: 여러 학생에게 똑같이 들어간 문장 찾기"><Search size={15} /><span className="lb">문장 비교{dups.length ? ` ${dups.length}건` : ""}</span></button>
        <button type="button" data-kdn-bare className="krw-btn sec ico" disabled={!rec.loaded} aria-label="백업" title="백업: 이 반 자료를 파일로 내려받아 따로 보관" onClick={() => downloadJson(`생기부_${grade}-${cls}_${recordFileDate()}.json`, rec.backupDoc())}><Download size={15} /><span className="lb">백업</span></button>
        {!readOnlyView && <button type="button" data-kdn-bare className="krw-btn sec" data-tour="rw-neis" title="나이스 파일 반영: 나이스에서 내려받은 엑셀로 고친 글 다시 맞추기" onClick={() => setNeisOpen(true)}><FileSpreadsheet size={15} /><span className="lb">나이스 반영</span></button>}
        {!readOnlyView && <button type="button" data-kdn-bare className="krw-btn sec ico" aria-label="지우기" data-tour="rw-clear" title="특기사항 일괄 지우기(지금 학생 또는 반 전체)" onClick={() => setClearOpen(true)}><Trash2 size={15} /><span className="lb">지우기</span></button>}
      </RecordTools>
      </WriterActions>
    </div>
    {rec.loaded && rec.conflicts.length > 0 && <RecordCompare rec={rec} students={students}/>}
    {rec.loaded && rec.error && <p className="krw-alert"><AlertTriangle size={15} /> {rec.error}</p>}
    {rec.loaded && (!writingDesk || view !== "student") && <DupBanner host={findHost} dups={dups} onOpen={() => setDupOpen(true)} />}
    {dupOpen && <DuplicateModal title={`${cls}반`} dups={dups} onPick={pickDup} onClose={() => setDupOpen(false)} />}
    {neisOpen && <NeisImportModal students={students} rec={rec} grade={grade} cls={cls} backupName={`생기부_${grade}-${cls}`} limitOf={lim} showToast={showToast} onClose={() => setNeisOpen(false)} />}
    {clearOpen && <ClearModal fields={HOMEROOM_AREAS.map(key => ({ key, label: RECORD_AREAS[key].short }))} students={students} current={view === "student" ? current : null} rec={rec} title={`${cls}반`} backupName={`생기부_${grade}-${cls}`} showToast={showToast} onClose={() => setClearOpen(false)}
      extra={{ label: "행사 확인 표시(반영함·뺌)도 지우기", run: list => list.forEach(st => (ev.bySid.get(st.sid) || []).forEach(item => { if (rec.textOf(st.sid, evStatusKey(item))) rec.edit(`s|${st.sid}|${evStatusKey(item)}`, ""); })) }} />}
    {evOpen && <EventFilesModal ev={ev} students={students} rec={rec} showToast={showToast} onPick={pickDup} onClose={() => setEvOpen(false)} />}
    {!cls ? <div className="krw-empty">학급을 선택하세요.</div> : !rec.loaded ? <LoadState title="학급 기록" error={rec.error} onRetry={rec.retry}/>
      : !students.length ? <div className="krw-empty"><Users size={20} /><b>{cls}반 명단이 없어요.</b><span>관리자 화면에서 {grade}학년 명단을 올려 주세요.</span></div>
      : view === "table" ? <div className="krw-table-wrap"><table className="krw-table krw-grid" onMouseDown={keepGridTarget}><colgroup><col className="c-nm" />{HOMEROOM_AREAS.map(key => <col key={key} />)}</colgroup>
        <thead><tr><th className="nm">학생</th>{HOMEROOM_AREAS.map(key => <th key={key} style={{ "--c": AREA_COLOR[key] }}><span className="h"><i />{RECORD_AREAS[key].label}<small>{students.filter(s => rec.textOf(s.sid, key).trim()).length}/{students.length}명 · 한도 {lim(key).toLocaleString()}</small></span></th>)}</tr></thead>
        <tbody>{shown.map((s, i) => <tr key={s.sid} className={`${i % 2 ? "is-alt" : ""}${isOver(s) ? " is-over" : ""}`}><StudentCell no={s.number} name={s.name} state={doneState(s)} onOpen={() => openStudent(s.sid)}>{doneButton(s, `${s.number}번 기재 완료`)}</StudentCell>{HOMEROOM_AREAS.map(key => { const text = rec.textOf(s.sid, key); return <GridCell heading={RECORD_AREAS[key].label} ok={okOf(s.sid)} key={key} color={AREA_COLOR[key]} text={text} check={check} label={`${s.number}번 ${RECORD_AREAS[key].label}`} placeholder={`${RECORD_AREAS[key].short} 쓰기`} onChange={value => rec.edit(`s|${s.sid}|${key}`, value)} meter={<ByteMeter text={text} limit={lim(key)} />} />; })}</tr>)}</tbody></table>{!shown.length && <p className="krw-side-empty">조건에 맞는 학생이 없어요.</p>}</div>
      : view === "area" ? <div key={storageKey + area} className="krw-area krw-hr-area" data-area={area} aria-label={RECORD_AREAS[area].label}>
        <div className="krw-seg">{HOMEROOM_AREAS.map(key => <button key={key} data-area={key} type="button" data-kdn-bare aria-pressed={area === key} style={{ "--c": AREA_COLOR[key] }} onClick={() => setArea(key)}>{RECORD_AREAS[key].label}<em>{areaCounts[key]}/{students.length}</em></button>)}<span className="sp" />{!readOnlyView && <button type="button" data-kdn-bare className="krw-btn" onClick={() => setPaste(true)}><ClipboardPaste size={14} /> 엑셀에서 붙여넣기</button>}</div>
        {shown.map(s => <HomeroomEntry key={s.sid} sid={s.sid} number={s.number} name={s.name} area={area} limit={lim(area)}
          check={check} accepted={rec.textOf(s.sid, "ok")} text={rec.textOf(s.sid, area)} meta={rec.metaOf(s.sid, area)}
          edit={rec.edit} onOpen={openEntry} />)}
        {!shown.length && <p className="krw-side-empty">조건에 맞는 학생이 없어요.</p>}
        {paste && <PasteModal students={students} title={RECORD_AREAS[area].label} onClose={() => setPaste(false)} onApply={rows => rows.forEach(row => rec.edit(`s|${row.sid}|${area}`, row.text))} />}
      </div>
      : <div className={`krw-split${side ? " has-side" : ""}`} data-concentrate={focused || undefined}
          onKeyDown={event => { if (event.key === "Escape" && !event.defaultPrevented && !event.isComposing) setFocused(false); }}>
        <StudentList filterRef={setFilterHost} focused={focused} collapsible rosterHost={rosterHost} items={shown.map(s => ({ ...s, label: s.number }))} current={sid} onPick={pickStudent} find={find} setFind={setFind}
          meter={s => { const parts = HOMEROOM_AREAS.map(key => [{ ...RECORD_AREAS[key], limit: lim(key) }, neisBytes(rec.textOf(s.sid, key))]); const used = parts.reduce((sum, [, b]) => sum + b, 0); const cap = parts.reduce((sum, [area]) => sum + area.limit, 0); return { bar: false, p: cap ? used / cap : 0, over: parts.some(([area, b]) => b > area.limit), tip: parts.map(([area, b]) => `${area.short || area.label} ${b.toLocaleString()}/${area.limit.toLocaleString()}`).join(" · ") }; }}
          renderRight={s => {
            const total = eventsOf(s).length;
            const events = total ? <RosterEventCount total={total} remaining={eventLeft(s)} /> : null;
            if (compact) return <RosterAreas sid={s.sid} rec={rec} check={check} ok={okOf(s.sid)} events={events} />;
            return <><span className="fill" role="img" aria-label={HOMEROOM_AREAS.map(key => `${RECORD_AREAS[key].label} ${rec.textOf(s.sid, key).trim() ? "작성" : "미작성"}`).join(", ")}>{HOMEROOM_AREAS.map(key => <i key={key} style={{ "--c": AREA_COLOR[key] }} className={rec.textOf(s.sid, key).trim() ? "on" : ""} />)}</span>{check && <IssueDot ok={okOf(s.sid)} texts={HOMEROOM_AREAS.map(key => rec.textOf(s.sid, key))} />}{events}</>;
          }} />
        {current && <section className="krw-pane" data-tour="rw-pane">
          <StudentHeading student={current} detail={`${filled(current)}/${HOMEROOM_AREAS.length} 영역 작성`}
            index={idx} count={shown.length} onStep={go} focused={focused} setFocused={setFocused} done={doneButton(current)} showSide={side && !focused ? null : () => setSide(true)}>
            {compact && hopeField}
          </StudentHeading>
          {!compact && hopeField}
          {!compact &&
            <EventStrip items={eventsOf(current)} rec={rec} sid={current.sid} onFocus={area => { if (focus !== "all") setFocus(area); }} />}
          {dupNote}
          {!compact && <WritingAreas panelId={panelId} student={current} rec={rec} focus={focus} setFocus={setFocus} eventsOf={eventsOf}
            limitOf={lim} check={check} ok={okOf(current.sid)} />}
          {compact && <div className="rw-area-actions" data-tour="rw-focus">
            <StudentEvents key={sid} student={current} eventsOf={eventsOf} remaining={eventLeft(current)} rec={rec} />
            <button type="button" data-kdn-bare onClick={switchAll}><Rows3 size={15} />{allOpen ? "한 영역씩 보기" : "모두 보기"}</button>
          </div>}
          <div ref={fieldsRef} role={compact ? "group" : "tabpanel"} id={panelId} aria-label={compact ? "작성 영역" : undefined}
            aria-labelledby={compact ? undefined : `${panelId}-${focus}`} className="krw-writing-fields">
            {HOMEROOM_AREAS.filter(key => compact || focus === "all" || focus === key).map(key => <React.Fragment key={key}>
              {!compact && <EventBox items={eventsOf(current, key)} rec={rec} sid={current.sid} area={key} />}
              <Field writing={compact} fold={compact && areaFold(key)} label={RECORD_AREAS[key].label} color={AREA_COLOR[key]}
                text={rec.textOf(current.sid, key)} limit={lim(key)} check={check} ok={okOf(current.sid)} onOk={toggleOk(current.sid)}
                rows={key === "career" ? 8 : 6} meta={rec.metaOf(current.sid, key)}
                onChange={value => rec.edit(`s|${current.sid}|${key}`, value)} />
            </React.Fragment>)}
          </div>
          {compact && <StudentWorkflow students={students} shown={shown} sid={sid} index={idx} count={shown.length} onStep={go}
            unfinished={test.empty} done={doneButton(current)} onIncomplete={student => {
              setSid(student.sid);
              setFocusRaw(HOMEROOM_AREAS.find(key => !rec.textOf(student.sid, key).trim()) || lastArea.current);
              requestAnimationFrame(() => fieldsRef.current?.querySelector(".krw-fold[data-open=true] textarea")?.focus());
            }} />}
        </section>}
        {current && side && <SidePanel aiContext={{ hope: rec.textOf(current.sid, "hope"), next: idx < shown.length - 1 ? () => go(1) : null }} targets={HOMEROOM_AREAS.map(key => ({ key, label: RECORD_AREAS[key].label }))} budgetFor={key => lim(key)} focus={focus === "all" ? "" : focus} onBulkReflections={bulkReflections} studentName={current.name} reflections={reflectionsBySid.get(sidKey(current.sid)) || []} onUploadReflections={readOnlyView ? null : uploadReflections} reflSources={classRefl.sources} rec={rec} sid={current.sid} studentLabel={`${current.number}번 ${current.name}`} scopeLabel={`${grade}-${cls} 학급`} by={by} showToast={showToast} onClose={() => setSide(false)} />}
      </div>}
  </div>;
}

// ── 교과담임 ───────────────────────────────────────────────────────────────
// ── 교과 소감문: 엑셀(구글 설문 응답 등)을 올려 학생별로 보관 · 활동 누가기록에 담기 ──────────
// 학생별 's|학번|refl' 칸에 JSON으로 보관해요(이 과목·반 생기부 문서 안). 올린 파일 목록은 's|__cfg|reflsrc'.
const readJson = (text, fallback) => { try { const v = JSON.parse(text || ""); return v ?? fallback; } catch { return fallback; } };
const subjReflOf = (rec, sid) => readJson(rec.textOf(sid, "refl"), []).filter(item => item && item.response);
const subjReflKey = (acts, item) => (item.actId && acts.some(a => a.id === item.actId) ? `memo_${item.actId}` : "memo");
function subjReflToMemo(rec, acts, sid, list) {
  const byKey = {};
  list.forEach(item => { const key = subjReflKey(acts, item); if (rec.textOf(sid, key).includes(reflTag(item))) return; (byKey[key] ||= []).push(`${reflTag(item)}\n${item.response.trim()}`); });
  let count = 0;
  Object.entries(byKey).forEach(([key, parts]) => { const prev = rec.textOf(sid, key); rec.edit(`s|${sid}|${key}`, `${prev}${prev.trim() ? "\n\n" : ""}${parts.join("\n\n")}`); count += parts.length; });
  return count;
}
function SubjectReflectionPane({ items, acts, rec, sid, studentLabel, showToast, onUpload, onBulk }) {
  const readOnlyView = useContext(ReadOnlyContext);
  const inMemo = item => rec.textOf(sid, subjReflKey(acts, item)).includes(reflTag(item));
  const toMemo = list => { const n = subjReflToMemo(rec, acts, sid, list); showToast?.(n ? `소감문 ${n}개를 누가기록에 담았어요. AI 도우미 요청문에도 넣을 수 있어요.` : "이미 누가기록에 담겨 있어요.", "success"); };
  const actName = item => acts.find(a => a.id === item.actId)?.name || "공통";
  const left = items.filter(item => !inMemo(item));
  return <div className="krw-refl">
    {!readOnlyView && <div className="krw-refl-bar wrap"><button type="button" data-kdn-bare className="krw-btn" onClick={onUpload}><FileSpreadsheet size={14} /> 소감문 엑셀 올리기</button>
      {items.length > 0 && <button type="button" data-kdn-bare className="krw-btn" disabled={!left.length} onClick={() => toMemo(items)}><ClipboardPaste size={14} /> 이 학생 담기{left.length ? ` (${left.length})` : ""}</button>}
      <button type="button" data-kdn-bare className="krw-btn" onClick={onBulk} title="이 반 학생 모두의 소감문을 활동별 누가기록에 한 번에 담아요(이미 담긴 건 건너뜀)"><Users size={14} /> 반 전체 담기</button></div>}
    {!items.length ? <p className="krw-side-empty">{studentLabel} 소감문이 없어요. 구글 설문 응답처럼 <b>학번 열</b>과 글 응답 열이 있는 엑셀을 올리면 학생마다 붙어요.</p>
    : <p className="krw-side-note">{studentLabel} <b>소감문</b>이에요. 학생 글이라 <b>누가기록에 담아</b> 관찰 사실과 함께 다듬어 쓰거나, AI 도우미에서 골라 요청문에 넣어요.</p>}
    {items.map(item => { const done = inMemo(item); return <article key={item.id}>
      <header><b>{item.activity}</b>{item.date && <small>{item.date}</small>}<span className="krw-refl-tag" title="담을 누가기록 활동">{actName(item)}</span></header>
      <p>{item.response}</p>
      {!readOnlyView && <div className="acts"><button type="button" data-kdn-bare className="krw-mini" disabled={done} onClick={() => toMemo([item])}>{done ? <><Check size={12} /> 누가기록에 있음</> : <><ClipboardPaste size={12} /> 누가기록에 담기</>}</button><CopyBtn text={item.response} /></div>}
    </article>; })}
  </div>;
}
function SubjectReflectionModal({ year, book, books, acts, rec, by, showToast, onClose }) {
  const inputRef = useRef(null);
  const [busy, setBusy] = useState(false);
  const [file, setFile] = useState(null); // { name, sheets }
  const [sheetName, setSheetName] = useState("");
  const [activity, setActivity] = useState("");
  const [actId, setActId] = useState(acts[0]?.id || "");
  const [allBooks, setAllBooks] = useState(true);
  const [named, setNamed] = useState(false); // 이름을 직접 고쳤는지
  // 기본 이름: 시트 이름이 과목 이름뿐이면(예: '미적분 설문') 담을 활동 이름을 써요.
  const defaultName = (sheetTitle, id) => { const base = String(sheetTitle || "").replace(/\s*(설문|응답|소감문|결과)\s*$/, "").trim(); const act = acts.find(a => a.id === id)?.name || ""; return (!base || String(book.subject).replace(/\s|I+$/g, "").includes(base.replace(/\s/g, ""))) && act ? act : base || act || "소감문"; };
  const sources = readJson(rec.textOf("__cfg", "reflsrc"), []);
  const sheet = file?.sheets.find(x => x.name === sheetName) || file?.sheets[0] || null;
  const peers = books.filter(b => b.id !== book.id && b.subject === book.subject);
  const targetBooks = allBooks ? [book, ...peers] : [book];
  const match = (b, items) => { const map = new Map((b.students || []).map(st => [sidKey(st.sid).slice(-5), st.sid])); return items.map(it => ({ ...it, to: map.get(it.sid.slice(-5)) })).filter(it => it.to); };
  const counts = sheet ? targetBooks.map(b => ({ b, n: match(b, sheet.items).length })) : [];
  const matched = counts.reduce((t, x) => t + x.n, 0);
  const read = async picked => {
    if (!picked) return;
    setBusy(true);
    try {
      const mod = await import("xlsx-js-style"); const XLSX = mod.default?.utils ? mod.default : mod;
      const wb = XLSX.read(await picked.arrayBuffer(), { type: "array" });
      const sheets = parseReflectionSheets(wb.SheetNames.map(name => ({ name, rows: XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, defval: "", raw: false }) })));
      if (!sheets.length) showToast?.("학번 열과 글 응답 열이 있는 시트를 찾지 못했어요.", "error");
      else { setFile({ name: picked.name, sheets }); setSheetName(sheets[0].name); if (!named) setActivity(defaultName(sheets[0].name, actId)); }
    } catch (error) { showToast?.(/password|encrypt/i.test(String(error?.message)) ? "암호가 걸린 파일이에요. 엑셀에서 암호를 풀고 다시 올려 주세요." : `읽지 못했어요. (${error?.message || error})`, "error"); }
    setBusy(false);
  };
  const save = async () => {
    const name = activity.trim();
    if (!sheet || !name) return;
    const src = { id: uid(), file: file.name, sheet: sheet.name, activity: name, actId, at: nowIso(), by };
    const plan = targetBooks.map(b => ({ b, rows: match(b, sheet.items) })).filter(x => x.rows.length);
    const build = (prevText, it) => JSON.stringify([...readJson(prevText, []).filter(x => x && x.activity !== name), { id: `${src.id}:${it.sid}`, src: src.id, activity: name, actId, date: it.date, response: reflectionResponse(sheet.questions, it.answers) }]);
    const srcList = (prevText, n) => JSON.stringify([...readJson(prevText, []).filter(x => x && x.activity !== name), { ...src, count: n }]);
    setBusy(true);
    let failed = 0;
    for (const { b, rows } of plan) {
      if (b.id === book.id) { rows.forEach(it => rec.edit(`s|${it.to}|refl`, build(rec.textOf(it.to, "refl"), it))); rec.edit("s|__cfg|reflsrc", srcList(rec.textOf("__cfg", "reflsrc"), rows.length)); continue; }
      const result = await updateStorage(sjKey(year, b.id), emptyDoc(), cur => {
        const doc = cur && typeof cur === "object" ? cur : emptyDoc(); const pending = {}; const at = nowIso();
        rows.forEach(it => { pending[`s|${it.to}|refl`] = { value: build(doc.students?.[it.to]?.refl?.t, it), at }; });
        pending["s|__cfg|reflsrc"] = { value: srcList(doc.students?.__cfg?.reflsrc?.t, rows.length), at };
        for (const path of Object.keys(pending)) pending[path].base = recordValue(doc, path);
        return applyPending(doc, pending, by);
      });
      if (!result?.ok) failed += 1;
    }
    setBusy(false);
    showToast?.(failed ? `${failed}개 반은 저장하지 못했어요. 다시 해 주세요.` : `소감문 ${plan.reduce((t, x) => t + x.rows.length, 0)}명분을 ${plan.length}개 반에 담았어요.`, failed ? "error" : "success");
    if (!failed) onClose();
  };
  const removeSrc = item => {
    if (!window.confirm(`'${item.activity}' 소감문을 이 반 학생들에게서 뺄까요? (누가기록에 담은 글은 그대로 둬요)`)) return;
    (book.students || []).forEach(st => { const list = readJson(rec.textOf(st.sid, "refl"), []); if (list.some(x => x.activity === item.activity)) rec.edit(`s|${st.sid}|refl`, JSON.stringify(list.filter(x => x.activity !== item.activity))); });
    rec.edit("s|__cfg|reflsrc", JSON.stringify(sources.filter(x => x.activity !== item.activity)));
    showToast?.(`'${item.activity}' 소감문을 뺐어요.`, "success");
  };
  return createPortal(<div className="krw krw-modal" role="dialog" aria-modal="true" aria-label="소감문 엑셀 올리기" onClick={event => { if (event.target === event.currentTarget && !busy) onClose(); }}><div className="krw-modal-box krw-reflup">
    <header><b>소감문 엑셀 올리기</b><small>{book.subject} · {book.label}</small><button type="button" data-kdn-bare className="x" onClick={onClose} aria-label="닫기"><X size={16} /></button></header>
    <p className="krw-side-note">구글 설문 응답 엑셀처럼 <b>학번 열</b>과 학생이 쓴 <b>글 응답 열</b>이 있으면 돼요. 질문마다 '질문: 답'으로 묶어 학생별로 붙여요. 같은 학번이 여러 번이면 마지막 응답을 써요.</p>
    {sources.length > 0 && <div className="srcs"><small>이 반에 올린 소감문</small>{sources.map(item => <div key={item.id} className="src"><b>{item.activity}</b><span>{item.count}명 · {acts.find(a => a.id === item.actId)?.name || "공통"}</span><button type="button" data-kdn-bare className="krw-mini" onClick={() => removeSrc(item)}><Trash2 size={12} /> 빼기</button></div>)}</div>}
    <div className="row"><button type="button" data-kdn-bare className="krw-btn pri" disabled={busy} onClick={() => inputRef.current?.click()}>{busy ? <Loader2 size={14} className="spin" /> : <FileSpreadsheet size={14} />} {file ? "다른 파일 고르기" : "엑셀 파일 고르기"}</button>{file && <span className="fn">{file.name}</span>}
      <input ref={inputRef} type="file" hidden accept=".xlsx,.xls,.xlsm,.csv" onChange={event => { const picked = event.target.files?.[0]; event.target.value = ""; read(picked); }} /></div>
    {sheet && <>
      {file.sheets.length > 1 && <label className="fld"><span>시트</span><select value={sheet.name} onChange={event => { setSheetName(event.target.value); if (!named) setActivity(defaultName(event.target.value, actId)); }}>{file.sheets.map(x => <option key={x.name} value={x.name}>{x.name} ({x.items.length}명)</option>)}</select></label>}
      <label className="fld"><span>소감문 이름</span><input value={activity} onChange={event => { setActivity(event.target.value); setNamed(true); }} placeholder="예: 미적분 탐구 보고서" /></label>
      <label className="fld"><span>담을 활동</span><select value={actId} onChange={event => { setActId(event.target.value); if (!named) setActivity(defaultName(sheet.name, event.target.value)); }}>{acts.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}<option value="">공통 누가기록</option></select></label>
      <div className="qs"><small>질문 {sheet.questions.length}개</small><ol>{sheet.questions.map((q, i) => <li key={i}>{q}</li>)}</ol></div>
      {peers.length > 0 && <label className="chk"><input type="checkbox" checked={allBooks} onChange={event => setAllBooks(event.target.checked)} /> 같은 과목({book.subject}) 다른 반에도 함께 담기</label>}
      <div className="sum"><b>{matched}명</b>에게 담아요 <small>파일 {sheet.items.length}명 중 · {counts.map(x => `${x.b.label} ${x.n}명`).join(" · ")}</small></div>
      {sources.some(x => x.activity === activity.trim()) && <p className="warn">같은 이름 소감문이 이미 있어요. 새 파일 내용으로 바뀌어요.</p>}
    </>}
    <footer><button type="button" data-kdn-bare className="krw-btn" onClick={onClose}>닫기</button><button type="button" data-kdn-bare className="krw-btn pri" disabled={busy || !sheet || !matched || !activity.trim()} onClick={save}>{busy ? <Loader2 size={14} className="spin" /> : <Check size={14} />} 담기</button></footer>
  </div></div>, document.body);
}

function ActivityManager({ host, activities, onChange, sources = [], onImport, onApplyAll, onStandards = null, standardsCount = () => 0 }) {
  const [name, setName] = useState("");
  const live = activities.filter(act => !act.removed);
  const hidden = activities.filter(act => act.removed);
  const add = () => { const value = name.trim(); if (!value) return; onChange([...activities, { id: uid(), name: value }]); setName(""); };
  const [expanded, setExpanded] = useState(false);
  if (writingDesk && live.length && !expanded) {
    const toggle = <button type="button" data-kdn-bare data-tour="rw-acts" className="krw-acts-toggle" title="수행평가 활동 관리" onClick={() => setExpanded(true)}>활동 관리<span className="krw-full-label"> · {live.length}개</span></button>;
    return host ? createPortal(toggle, host) : toggle;
  }
  return <div className="krw-acts" data-tour="rw-acts">
    {writingDesk && live.length > 0 && <button type="button" data-kdn-bare className="krw-acts-toggle" onClick={() => setExpanded(false)}>활동 관리 접기</button>}
    <div className="hd"><b>수행평가 영역(활동)</b><small>활동별로 나눠 쓰면 총합본이 줄을 바꿔 합쳐져요</small><span className="sp" />
      {sources.length > 0 && <select value="" onChange={event => { if (event.target.value) onImport(event.target.value); }} aria-label="다른 반 활동 가져오기"><option value="">다른 반 활동 가져오기…</option>{sources.map(src => <option key={src.id} value={src.id}>{src.subject} · {src.label}</option>)}</select>}
      {onApplyAll && live.length > 0 && <button type="button" data-kdn-bare className="krw-btn" onClick={onApplyAll} title="같은 과목 내 다른 반에 이 활동 목록을 똑같이 넣어요(이미 있는 이름은 건너뜀)"><Copy size={13} /> 같은 과목 다른 반에도 적용</button>}
    </div>
    <div className="list">{live.map((act, index) => <span key={act.id} className="chip" style={{ "--c": ACT_COLORS[index % ACT_COLORS.length] }}>
      <i />
      <input value={act.name} aria-label="활동 이름(눌러서 바꾸기)" title="눌러서 이름 바꾸기" onBlur={event => { if (!event.target.value.trim()) onChange(activities.map(item => item.id === act.id ? { ...item, name: "이름 없는 활동" } : item)); }} onKeyDown={event => { if (event.key === "Enter") event.currentTarget.blur(); }} size={Math.max(4, Array.from(act.name).reduce((n, ch) => n + (ch.charCodeAt(0) > 0x7f ? 2 : 1), 0) + 1)} onChange={event => onChange(activities.map(item => item.id === act.id ? { ...item, name: event.target.value } : item))} />
      <button type="button" data-kdn-bare className="ren" title="이름 바꾸기" aria-label={`${act.name} 이름 바꾸기`} onClick={event => { const input = event.currentTarget.parentElement?.querySelector("input"); if (input) { input.focus(); input.select(); } }}><Pencil size={12} /></button>
      {onStandards && <button type="button" data-kdn-bare className={`std${standardsCount(act) ? " has" : ""}`} title="이 활동의 성취기준 고르기" onClick={() => onStandards(act.id)}><ListChecks size={12} />{standardsCount(act) ? standardsCount(act) : ""}</button>}
      <button type="button" data-kdn-bare title="앞으로" disabled={index === 0} onClick={() => { const order = live.map(a => a.id); [order[index - 1], order[index]] = [order[index], order[index - 1]]; onChange([...order.map(id => activities.find(a => a.id === id)), ...hidden]); }}><ChevronLeft size={13} /></button>
      <button type="button" data-kdn-bare title="숨기기(쓴 글은 지워지지 않아요)" onClick={() => onChange(activities.map(item => item.id === act.id ? { ...item, removed: true } : item))}><Trash2 size={12} /></button>
    </span>)}
      <span className="add"><input value={name} placeholder="예: 독서 탐구 보고서" onChange={event => setName(event.target.value)} onKeyDown={event => { if (event.key === "Enter") add(); }} /><button type="button" data-kdn-bare onClick={add}><Plus size={13} /> 활동 추가</button></span>
    </div>
    {hidden.length > 0 && <div className="hidden">숨긴 활동: {hidden.map(act => <button key={act.id} type="button" data-kdn-bare onClick={() => onChange(activities.map(item => item.id === act.id ? { ...item, removed: false } : item))}><RotateCcw size={11} /> {act.name}</button>)}</div>}
  </div>;
}

// textarea의 선택 범위에는 화면 좌표가 없어, 같은 줄바꿈 폭으로 해당 줄만 측정한다.
// 입력값과 실행 취소 내역은 유지하고, 이동 버튼을 눌렀을 때만 측정한다.
function revealIssue(input, offset, length, list) {
  const mirror = document.createElement("div");
  const style = getComputedStyle(input);
  mirror.style.cssText = "position:fixed;visibility:hidden;pointer-events:none;inset:0 auto auto 0;box-sizing:border-box;white-space:pre-wrap;border:0;margin:0";
  for (const key of ["font", "lineHeight", "letterSpacing", "wordSpacing", "padding", "wordBreak", "overflowWrap", "tabSize", "textIndent"]) {
    mirror.style[key] = style[key];
  }
  mirror.style.width = input.clientWidth + "px";
  mirror.textContent = input.value;
  document.body.appendChild(mirror);
  let y;
  try {
    const range = document.createRange();
    range.setStart(mirror.firstChild, Math.min(offset, input.value.length));
    range.collapse(true);
    const line = range.getBoundingClientRect();
    y = line.top - mirror.getBoundingClientRect().top + line.height / 2;
  } finally {
    mirror.remove();
  }
  input.focus({ preventScroll: true });
  input.setSelectionRange(offset, offset + length);
  input.scrollTop = y - input.clientHeight / 2;
  if (list.scrollHeight > list.clientHeight && getComputedStyle(list).overflowY === "auto") {
    const lineTop = input.getBoundingClientRect().top + y - input.scrollTop;
    list.scrollTop += lineTop - list.getBoundingClientRect().top - list.clientHeight / 2;
    list.scrollIntoView({ block: "nearest", inline: "nearest" });
  } else {
    input.scrollIntoView({ block: "center", inline: "nearest" });
  }
}

// 점검은 활동 목록의 스크롤 밖에 두고 한 번에 한 종류씩 보여 준다.
function ActivityReview({ rows, onToggle, onLocate }) {
  const [selected, setSelected] = useState(null);
  if (!rows.length) return null;
  const position = Math.max(0, rows.findIndex(row => row.key === selected));
  const row = rows[position];
  const tone = row.accepted ? "ok" : row.level;
  const step = delta => setSelected(rows[(position + delta + rows.length) % rows.length].key);
  return <section className="krw-review" data-tone={tone} aria-label="과세특 점검">
    <div className="krw-review-text" aria-live="polite" aria-atomic="true">
      <b>{row.accepted ? "인정함" : row.level === "block" ? "기재 불가" : "고치기 권장"}</b>
      {row.activity != null && <button type="button" data-kdn-bare className="krw-locate"
        aria-label={`활동 ${row.activity + 1} 점검 위치로 이동`} onClick={() => onLocate(row)}>
        활동 {row.activity + 1}<ChevronRight size={14} aria-hidden="true"/>
      </button>}
      <strong>{row.kind}</strong><code title={row.match}>{row.match}</code>{row.count > 1 && <em>×{row.count}</em>}
      <span>{row.accepted ? "이 학생의 점검에서 제외한 표현입니다." : row.fix}</span>
    </div>
    <div className="krw-review-actions">
      {rows.length > 1 && <>
        <button type="button" data-kdn-bare aria-label="이전 점검 항목" onClick={() => step(-1)}><ChevronLeft size={16}/></button>
        <span>{position + 1} / {rows.length}</span>
        <button type="button" data-kdn-bare aria-label="다음 점검 항목" onClick={() => step(1)}><ChevronRight size={16}/></button>
      </>}
      {onToggle && <button type="button" data-kdn-bare key={row.key + tone} className={`krw-okbtn${row.accepted ? " undo" : ""}`}
        title="이 학생의 같은 표현에 적용합니다" onClick={() => { setSelected(null); onToggle(row.sig, !row.accepted); }}>
        {row.accepted ? "인정 취소" : "인정"}</button>}
    </div>
  </section>;
}

// 합계·점검과 복사는 펼친 항목에 관계없이 같은 총합본을 사용한다.
function SubjectEntries({ acts, texts, folds, limit, rec, sid, check, ok, onOk, showToast, jumpTo }) {
  const locked = useContext(ReadOnlyContext);
  const [preview, setPreview] = useState(false);
  const [copied, setCopied] = useState(false);
  const timer = useRef(null);
  const previewId = React.useId();
  const total = mergeActivities(acts, texts);
  const bytes = neisBytes(total);
  const ready = acts.map(({ id }) => !!texts[id].trim());
  const diagnostics = useMemo(() => check ? checkRecordText(total) : [], [check, total]);
  const rows = activityReview(acts, texts, diagnostics, ok);
  const firstTarget = rows.find(row => !row.accepted && row.activity != null)?.activity ?? Math.max(0, ready.lastIndexOf(true));
  // 첫 동작 시 다른 칸도 현재 위치로 고정해 입력·삭제할 때 위쪽 칸이 갑자기 바뀌지 않게 한다.
  const defaults = acts.map(({ id }, i) => [id, folds.expanded(id, i === firstTarget)]);
  const fields = defaults.map(([id, open]) => folds.field(id, open, defaults));
  const list = useRef(null);
  React.useLayoutEffect(() => {
    const target = jumpTo?.current;
    if (target?.sid !== sid) return;
    jumpTo.current = null;
    const first = target.activity ? acts.findIndex(act => act.id === target.activity) : ready.indexOf(false);
    if (first < 0) return;
    if (!fields[first].open) fields[first].toggle();
    requestAnimationFrame(() => list.current?.children[first]?.querySelector("textarea")?.focus());
  }, [sid]); // eslint-disable-line react-hooks/exhaustive-deps
  const expand = fields.some(f => !f.open);
  const closeEmpty = !expand && ready.some(v => !v);
  const changeAll = () => folds.change(acts.map(({ id }, i) => [id, expand || (closeEmpty && ready[i])]));
  useEffect(() => {
    setCopied(false);
    return () => window.clearTimeout(timer.current);
  }, [total]);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(total);
      setCopied(true);
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setCopied(false), 1500);
    } catch { showToast?.("복사하지 못했어요.", "error"); }
  };
  const covered = new Set(rows.map(row => row.sig));
  const locate = row => {
    const field = fields[row.activity];
    if (!field.open) field.toggle();
    requestAnimationFrame(() => {
      const input = list.current?.children[row.activity]?.querySelector("textarea");
      if (!input) return;
      const offset = row.offset;
      const length = input.value.startsWith(row.match, offset) ? row.match.length : 0;
      revealIssue(input, offset, length, list.current);
    });
  };
  return <>
    <div className="krw-merge" data-tour="rw-total">
      <TotalBudget acts={acts} texts={texts} limit={limit} compact />
      <div className="krw-merge-tools">
        {acts.length > 1 && <button type="button" data-kdn-bare className="krw-fold-all" onClick={changeAll}>
          <Rows3 size={15} />{expand ? "모두 펼치기" : closeEmpty ? "빈 활동 접기" : "모두 접기"}
        </button>}
        <button type="button" data-kdn-bare className="krw-preview-toggle" aria-expanded={preview} aria-controls={previewId}
          onClick={() => setPreview(v => !v)}>
          총합본 {preview ? "닫기" : "보기"}<ChevronDown size={14} />
        </button>
        <button type="button" data-kdn-bare className="krw-copy" disabled={!total} onClick={copy}>
          {copied ? <Check size={15} /> : <Copy size={15} />}{copied ? "복사됨" : "나이스용 복사"}
        </button>
      </div>
      {check && <ActivityReview rows={rows} onLocate={locate} onToggle={locked ? null : onOk} />}
      <div className="krw-combined" id={previewId} hidden={!preview}>
        <div><b>과세특 총합본</b><span>{charCount(total)}자 · {bytes.toLocaleString()} B</span></div>
        {preview && rows.length > 1 && <IssueList text={total} ok={ok} onToggle={locked ? null : onOk} />}
        <div className="krw-total-tx">{total || "아직 작성한 활동이 없습니다."}</div>
      </div>
    </div>
    <div className="krw-activity-list" ref={list}>
      {acts.map((act, i) => <Field writing covered={covered} fold={fields[i]} key={act.id} tag={`활동 ${i + 1}`} label={act.name}
        color={actColor(acts, act.id)} text={texts[act.id]} limit={limit} check={check} ok={ok} onOk={onOk}
        rows={4} meta={rec.metaOf(sid, act.id)} onChange={value => rec.edit(`s|${sid}|${act.id}`, value)} />)}
    </div>
  </>;
}

function SubjectWriter({ initialJump, onEditProfile, owner, findHost, year, books, by, view, setView, check, showToast, grade = "", semester = "", onScope }) {
  const readOnlyView = useContext(ReadOnlyContext);
  const [clearOpen, setClearOpen] = useState(false);
  const [xlOpen, setXlOpen] = useState(false);
  const [bookId, setBookId] = useState(() => books.find(b => b.id === initialJump?.bookId)?.id || books[0]?.id || "");
  useEffect(() => { if (!books.some(book => book.id === bookId)) setBookId(books[0]?.id || ""); }, [books.map(b => b.id).join(",")]); // eslint-disable-line react-hooks/exhaustive-deps
  const book = books.find(item => item.id === bookId);
  const storageKey = book ? sjKey(year, book.id) : "";
  const rec = useRecordDoc(storageKey, by, owner);
  useEffect(() => {
    onScope(rec.loaded ? { storageKey, snapshot: rec.backupDoc } : null);
  }, [onScope, rec.loaded, storageKey, rec.backupDoc]);
  const acts = rec.activities.filter(act => !act.removed);
  const limit = RECORD_AREAS.subject.limit;
  const students = useMemo(() => (book?.students || []).map(s => ({ ...s, number: Number(s.number) || Number(String(s.sid).slice(-2)) })), [book]);
  const [sid, setSid] = useState(() => students.find(st => String(st.sid) === initialJump?.recordSid)?.sid || "");
  const [actId, setActId] = useState("");
  const [find, setFind] = useState("");
  const [rosterHost, setRosterHost] = useState(null);
  const [filterHost, setFilterHost] = useState(null);
  const folds = useFieldFolds(storageKey, sid);
  const [copied, setCopied] = useState(false);
  const [filter, setFilter] = useState("all");
  const [side, setSide] = useEvidencePanel();
  const [focused, setFocused] = useState(false);
  const [paste, setPaste] = useState(false);
  const [dupOpen, setDupOpen] = useState(false);
  const [stdFor, setStdFor] = useState(null); // 성취기준 고르는 활동 id
  const [reflUp, setReflUp] = useState(false);
  const std = useStandards(!!book);
  const stdSubjects = std.data?.subjects || [];
  const stdMatched = useMemo(() => resolveStandardSubject(book?.subject, grade, semester, stdSubjects).subject, [book?.subject, grade, semester, stdSubjects]);
  const standardsFor = useCallback(actKey => { const act = acts.find(a => a.id === actKey); return act?.std?.length ? findStandards(act.std, stdSubjects, act.stdSub || stdMatched?.n) : []; }, [acts, stdSubjects, stdMatched]);
  const saveStandards = (codes, subjectName) => { rec.edit("acts", rec.activities.map(a => a.id === stdFor ? { ...a, std: codes, stdSub: subjectName } : a)); showToast?.(codes.length ? `성취기준 ${codes.length}개를 연결했어요.` : "성취기준 연결을 풀었어요.", "success"); setStdFor(null); };
  useEffect(() => { if (!students.some(s => s.sid === sid)) setSid(students[0]?.sid || ""); }, [students]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!acts.some(a => a.id === actId)) setActId(acts[0]?.id || ""); }, [acts.map(a => a.id).join(",")]); // eslint-disable-line react-hooks/exhaustive-deps
  const texts = s => Object.fromEntries(acts.map(act => [act.id, rec.textOf(s.sid, act.id)]));
  const totalOf = s => mergeActivities(acts, texts(s));
  const actIds = acts.map(act => act.id);
  const doneState = s => completionOf(rec, s.sid, actIds);
  const doneOf = s => doneState(s).done;
  const doneButton = (s, label) => <DoneButton rec={rec} sid={s.sid} state={doneState(s)} unit="활동" label={label} />;
  const isOver = s => overLimit(totalOf(s), limit);
  const okOf = sid => parseOk(rec.textOf(sid, "ok"));
  const toggleOk = sid => (sig, on) => { const list = okOf(sid).filter(x => x !== sig); rec.edit(`s|${sid}|ok`, JSON.stringify(on ? [...list, sig] : list)); };
  const isIssue = s => hasIssue(totalOf(s), okOf(s.sid));
  const test = { all: () => true, empty: s => !doneOf(s), over: isOver, issue: isIssue };
  const counts = { empty: students.filter(test.empty).length, over: students.filter(isOver).length, ...(check ? { issue: students.filter(isIssue).length } : {}) };
  const matches = s => !find.trim() || s.name.includes(find.trim()) || s.sid.includes(find.trim()) || String(s.number) === find.trim();
  const shown = students.filter(s => matches(s) && (test[filter] || test.all)(s));
  useEffect(() => { if (!check && filter === "issue") setFilter("all"); }, [check, filter]);
  const chooseFilter = next => {
    setFilter(next);
    const target = studentForFilter(students, sid, matches, test[next]);
    if (target) setSid(target.sid);
  };
  const openStudent = id => { setSid(id); setView?.("student"); };
  const dups = useMemo(() => findDuplicateSentences(students.map(s => ({ sid: s.sid, label: book?.kind === "common" ? `${s.number}번` : `${s.class}-${s.number}`, text: totalOf(s) }))), [students, rec.textOf, rec.activities, book?.kind]); // eslint-disable-line react-hooks/exhaustive-deps
  const current = students.find(s => s.sid === sid);
  const idx = shown.findIndex(s => s.sid === sid);
  const jumpTo = useRef(null);
  const go = step => { const next = shown[idx + step]; if (next) setSid(next.sid); };
  const saveNow = useCallback(async () => { if (await rec.save()) showToast?.("저장했어요.", "success"); }, [rec, showToast]);
  useWriterKeys({ onNext: () => go(1), onPrev: () => go(-1), onSave: saveNow });
  const who = s => book?.kind === "common" ? `${s.number}번 ${s.name}` : `${s.class}반 ${s.number}번 ${s.name}`;
  // 소감문 일괄: 이 반 학생 모두의 소감문을 활동별 누가기록에 담기(이미 담긴 건 건너뜀)
  const bulkRefl = () => {
    const plan = students.map(st => [st, subjReflOf(rec, st.sid)]).filter(([, list]) => list.length);
    if (!plan.length) { showToast?.("이 반 학생의 소감문이 없어요. 먼저 소감문 엑셀을 올려 주세요.", "error"); return; }
    if (!window.confirm(`학생 ${plan.length}명의 소감문을 활동별 누가기록 끝에 담을까요? (이미 담긴 건 건너뛰고, 과세특 칸에는 넣지 않아요)`)) return;
    const total = plan.reduce((sum, [st, list]) => sum + subjReflToMemo(rec, acts, st.sid, list), 0);
    showToast?.(total ? `소감문 ${total}개를 ${plan.length}명의 누가기록에 담았어요.` : "이미 모두 누가기록에 담겨 있어요.", "success");
  };

  // 활동 가져오기·같은 과목 다른 반에 적용(이름이 같은 활동은 건너뜀, 글은 옮기지 않음)
  const sources = books.filter(b => b.id !== book?.id);
  const importFrom = async srcId => {
    const src = await readStorage(sjKey(year, srcId), emptyDoc()).catch(() => null);
    const names = new Set(rec.activities.filter(a => !a.removed).map(a => a.name.trim()));
    const add = (src?.activities || []).filter(a => !a.removed && a.name.trim() && !names.has(a.name.trim())).map(a => ({ id: uid(), name: a.name, ...(a.std?.length ? { std: a.std, stdSub: a.stdSub || "" } : {}) }));
    if (!add.length) return showToast?.("가져올 새 활동이 없어요(같은 이름은 건너뛰어요).", "error");
    rec.edit("acts", [...rec.activities, ...add]);
    showToast?.(`활동 ${add.length}개를 가져왔어요.`, "success");
  };
  const applyAll = async () => {
    const targets = books.filter(b => b.id !== book.id && b.subject === book.subject);
    if (!targets.length) return showToast?.("같은 과목의 다른 반이 없어요.", "error");
    if (!window.confirm(`${book.subject} 다른 ${targets.length}개 반에 지금 활동 목록(${acts.length}개)을 넣을까요? 이미 있는 이름은 건너뛰고, 쓴 글은 그대로예요.`)) return;
    let changed = 0;
    for (const target of targets) {
      const result = await updateStorage(sjKey(year, target.id), emptyDoc(), current => {
        const have = new Set((current?.activities || []).filter(a => !a.removed).map(a => a.name.trim()));
        const add = acts.filter(a => !have.has(a.name.trim())).map(a => ({ id: uid(), name: a.name, ...(a.std?.length ? { std: a.std, stdSub: a.stdSub || "" } : {}) }));
        if (!add.length) return current;
        changed += 1;
        return { ...(current || emptyDoc()), activities: [...(current?.activities || []), ...add], updatedAt: nowIso() };
      });
      if (!result?.ok) { showToast?.(`${target.label}: ${result?.error || "저장하지 못했어요."}`, "error"); return; }
    }
    showToast?.(changed ? `${changed}개 반에 활동 목록을 넣었어요.` : "다른 반에 이미 같은 활동이 있어요.", "success");
  };

  const blocksFor = (list, b, rd) => list.map(s => {
    const actList = (rd.activities || []).filter(act => !act.removed);
    const t = Object.fromEntries(actList.map(act => [act.id, rd.textOf(s.sid, act.id)]));
    const total = mergeActivities(actList, t);
    const lines = actList.filter(act => String(t[act.id] || "").trim()).map(act => ({ tag: act.name, text: String(t[act.id]).trim() }));
    // 총합본에는 빈 활동이 빠지므로 각 반의 활동 목록과 기재 완료 표시로 따진다.
    const complete = completionOf(rd, s.sid, actList.map(act => act.id)).done;
    return { group: `${b.subject} · ${b.label}`, no: b.kind === "common" ? `${s.number}번` : `${s.class}반 ${s.number}번`, name: s.name, sub: s.sid, complete, parts: [{ label: "과세특", text: total, bytes: neisBytes(total), limit, issues: issueLine(total, parseOk(rd.textOf(s.sid, "ok"))), lines }] };
  });
  const [busy, setBusy] = useState(false);
  const output = async (scope, kind) => {
    if (!book) return;
    if (!rec.canOutput()) return showToast?.("기록을 불러오고 저장을 마친 뒤 출력하세요.", "error");
    let targets = [];
    if (scope === "student") targets = current ? [{ b: book, rd: rec, list: [current] }] : [];
    else if (scope === "class") targets = [{ b: book, rd: rec, list: students }];
    else {
      setBusy(true);
      try {
        targets = await loadRecordBooks(books, async b => {
          const key = sjKey(year, b.id);
          await recordWrites.get(key);
          if (Object.keys(readDraft(key + ":writer:" + encodeURIComponent(owner || by))).length) throw new Error("저장 보류");
          return readStorage(key, emptyDoc(), { throwOnError:true });
        });
      } catch (error) {
        showToast?.(error.message, "error");
        return;
      } finally { setBusy(false); }
    }
    if (!targets.some(t => t.list.length)) return showToast?.("출력할 학생이 없어요.", "error");
    const title = `${book.subject} 과목별 세부능력 및 특기사항`;
    if (kind === "print") { if (!printRecords({ title, subtitle: `${year}학년도 · ${scope === "all" ? "담당 반 전체" : book.label}`, blocks: targets.flatMap(t => blocksFor(t.list.map(s => ({ ...s, number: Number(s.number) || Number(String(s.sid).slice(-2)) })), t.b, t.rd)) })) showToast?.("인쇄 창을 열지 못했어요. 팝업 차단을 확인해 주세요.", "error"); return; }
    const range = scope === "student" ? `${current.sid}번` : scope === "all" ? "담당반전체" : `${book.label}_반전체`;
    exportXlsx(`${title}_${range.replace(/[\\/?*\[\]:]/g, " ")}.xlsx`, targets.map(t => {
      const actList = (t.rd.activities || []).filter(act => !act.removed);
      return { name: t.b.label.replace(/[\\/?*[\]:]/g, " "), header: ["반", "번호", "학번", "이름", "과세특 총합본", "바이트", ...actList.map(act => act.name)], widths: [6, 6, 9, 10, 70, 8, ...actList.map(() => 40)],
        rows: t.list.map(s => { const tx = actList.map(act => t.rd.textOf(s.sid, act.id)); const total = mergeActivities(actList, Object.fromEntries(actList.map((act, i) => [act.id, tx[i]]))); return [s.class, Number(s.number) || Number(String(s.sid).slice(-2)), s.sid, s.name, total, neisBytes(total), ...tx]; }) };
    }));
  };

  if (!books.length) return <StartPanel icon={BookOpen} tone="blue" headline={`${grade}학년 ${semester === "sem2" ? "2" : "1"}학기 담당 과목이 없어요`}
    text={onEditProfile ? "과목과 반(이동수업은 분반)을 고르면 반별로 과세특을 써요." : "내 정보에서 담당 과목과 반을 고르면 반별로 과세특을 써요."}>
    {onEditProfile && <button type="button" data-kdn-bare className="go" onClick={onEditProfile}><Plus size={16} aria-hidden="true" />담당 과목 고르기</button>}
  </StartPanel>;
  return <div className="krw-body krw-writer-desk" data-view={view}>
    <div className="krw-bar" data-tour="rw-bar">
      <select className="krw-subject-picker" value={bookId} onChange={event => { setBookId(event.target.value); setFilter("all"); setFind(""); }} aria-label="과목·반"
        title={book ? `${book.subject} · ${book.label} (${students.length}명)` : "과목·반 선택"}>{books.map(b => <option key={b.id} value={b.id}>{b.subject} · {b.label} ({b.students.length}명)</option>)}</select>
      {book?.kind !== "common" && <small className="krw-tag" title="이동수업 학생은 출석부(수강 목록) 기준이에요">이동수업</small>}
      {rec.loaded && acts.length > 0 && <Progress filterHost={filterHost}
        batch={readOnlyView ? null : { shown, doneState, rec }}
        allFilled={students.filter(s => doneState(s).all).length}
        getStarted={() => students.filter(s => acts.some(act => rec.textOf(s.sid, act.id).trim())).length}
        getBreakdown={() => acts.map(({ id, name }, index) => ({ id, label: name || `활동 ${index + 1}`, count: students.filter(s => rec.textOf(s.sid, id).trim()).length }))}
        done={students.filter(doneOf).length} total={students.length} filter={filter} setFilter={chooseFilter} counts={counts} />}
      {view !== "student" && <FindBox find={find} setFind={setFind} host={findHost} />}
      <span className="sp" />
      <WriterActions rosterRef={setRosterHost} status={<span className="krw-saved-state" role="status">{readOnlyView ? "조회 전용" : <SaveBadge rec={rec} />}</span>}>
      <button type="button" data-kdn-bare className="krw-btn pri" onClick={saveNow} disabled={!Object.keys(rec.pending).length || rec.status === "saving" || rec.status === "conflict"}><Save size={15} /> 지금 저장</button>
      <PrintMenu busy={busy} onPick={output} scopes={[["student", "지금 학생"], ["class", `${book?.label || "이 반"} 전체`], ["all", "담당 반 전체"]]} />
      <RecordTools>
        <button type="button" data-kdn-bare className="krw-btn sec" onClick={() => setDupOpen(true)} title="같은 문장 점검: 여러 학생에게 똑같이 들어간 문장 찾기"><Search size={15} /><span className="lb">문장 비교{dups.length ? ` ${dups.length}건` : ""}</span></button>
        <button type="button" data-kdn-bare className="krw-btn sec ico" disabled={!rec.loaded} aria-label="백업" title="백업: 이 반 자료를 파일로 내려받아 따로 보관" onClick={() => downloadJson(`과세특_${book?.subject}_${book?.target}_${recordFileDate()}.json`, rec.backupDoc())}><Download size={15} /><span className="lb">백업</span></button>
        {!readOnlyView && <button type="button" data-kdn-bare className="krw-btn sec" data-tour="rw-sjx" title="엑셀: 활동별 양식 받기 · 이미 쓴 엑셀 올리기" onClick={() => setXlOpen(true)}><FileSpreadsheet size={15} /><span className="lb">엑셀</span></button>}
        {!readOnlyView && acts.length > 0 && <button type="button" data-kdn-bare className="krw-btn sec ico" aria-label="지우기" data-tour="rw-clear" title="과세특 일괄 지우기(활동별 · 지금 학생 또는 반 전체)" onClick={() => setClearOpen(true)}><Trash2 size={15} /><span className="lb">지우기</span></button>}
      </RecordTools>
      </WriterActions>
      {xlOpen && <SubjectExcelModal acts={acts} students={students} rec={rec} book={book} fileLabel={`${book?.subject}_${book?.target}`} showToast={showToast} onClose={() => setXlOpen(false)} />}
      {clearOpen && <ClearModal fields={acts.map(act => ({ key: act.id, label: act.name }))} students={students} current={view === "student" ? current : null} rec={rec} title={book?.label || "이 반"} backupName={`과세특_${book?.subject}_${book?.target}`} showToast={showToast} onClose={() => setClearOpen(false)} />}
    </div>
    {rec.loaded && rec.conflicts.length > 0 && <RecordCompare rec={rec} students={students}/>}
    {rec.loaded && rec.error && <p className="krw-alert"><AlertTriangle size={15} /> {rec.error}</p>}
    {rec.loaded && (!writingDesk || view !== "student") && <DupBanner host={findHost} dups={dups} onOpen={() => setDupOpen(true)} />}
    {dupOpen && <DuplicateModal title={`${book?.subject} ${book?.label}`} dups={dups} onPick={setSid} onClose={() => setDupOpen(false)} />}
    {rec.loaded && <ActivityManager host={findHost} activities={rec.activities} onChange={list => rec.edit("acts", list)} sources={sources} onImport={importFrom} onApplyAll={books.some(b => b.id !== book?.id && b.subject === book?.subject) ? applyAll : null} onStandards={setStdFor} standardsCount={act => act.std?.length || 0} />}
    {reflUp && book && <SubjectReflectionModal year={year} book={book} books={books} acts={acts} rec={rec} by={by} showToast={showToast} onClose={() => setReflUp(false)} />}
    {stdFor && <StandardsModal chosen={!!acts.find(a => a.id === stdFor)?.stdSub} grade={grade} semester={semester} subjectName={acts.find(a => a.id === stdFor)?.stdSub || book?.subject || ""} picked={acts.find(a => a.id === stdFor)?.std || []} title={acts.find(a => a.id === stdFor)?.name || "활동"} onSave={saveStandards} onClose={() => setStdFor(null)} />}
    {!book ? <div className="krw-empty">담당 과목을 선택하세요.</div> : !rec.loaded ? <LoadState title="교과 기록" error={rec.error} onRetry={rec.retry}/>
      : !acts.length ? <div className="krw-empty"><b>먼저 수행평가 영역(활동)을 추가해 주세요.</b><span>다른 반에서 만든 목록이 있으면 '다른 반 활동 가져오기'로 복사할 수 있어요.</span></div>
      : view === "table" ? <div className="krw-table-wrap"><table className="krw-table krw-grid" onMouseDown={keepGridTarget} style={writingDesk ? { minWidth: Math.max(960, Math.ceil((118 + acts.length * 215) / .66)) } : undefined}><colgroup><col className="c-nm" />{acts.map(act => <col key={act.id} />)}<col className="c-tot" /></colgroup>
        <thead><tr><th className="nm">학생</th>{acts.map(act => <th key={act.id} style={{ "--c": actColor(acts, act.id) }}><span className="h"><i />{act.name}<small>{students.filter(s => rec.textOf(s.sid, act.id).trim()).length}/{students.length}명 작성</small></span></th>)}<th className="tot"><span className="h">과세특 총합본<small>활동 순서대로 줄바꿈 · 한도 {limit.toLocaleString()}</small></span></th></tr></thead>
        <tbody>{shown.map((s, i) => { const total = totalOf(s); const tb = neisBytes(total); return <tr key={s.sid} className={`${i % 2 ? "is-alt" : ""}${tb > limit ? " is-over" : ""}`}><StudentCell no={book.kind === "common" ? s.number : `${s.class}-${s.number}`} name={s.name} state={doneState(s)} onOpen={() => openStudent(s.sid)}>{doneButton(s, `${who(s)} 기재 완료`)}</StudentCell>{acts.map(act => { const text = rec.textOf(s.sid, act.id); return <GridCell heading={act.name} ok={okOf(s.sid)} key={act.id} color={actColor(acts, act.id)} text={text} check={check} label={`${who(s)} ${act.name}`} placeholder={/쓰기$/.test(act.name.trim()) ? act.name : `${act.name} 쓰기`} onChange={value => rec.edit(`s|${s.sid}|${act.id}`, value)} meter={<span className="krw-bytes sm"><b>{neisBytes(text).toLocaleString()}</b> byte</span>} />; })}
          <td className="tot"><TotalBudget acts={acts} texts={texts(s)} limit={limit} compact />{total && <><div className="krw-total-sm" tabIndex={writingDesk ? 0 : undefined}>{total}</div><div className="cellft"><CopyBtn text={total} label="총합본 복사" /></div></>}</td></tr>; })}</tbody></table>{!shown.length && <p className="krw-side-empty">조건에 맞는 학생이 없어요.</p>}</div>
      : view === "area" ? <div className="krw-area">
        <div className="krw-seg">{acts.map(act => <button key={act.id} type="button" data-kdn-bare aria-pressed={actId === act.id} style={{ "--c": actColor(acts, act.id) }} onClick={() => setActId(act.id)}>{act.name}<em>{students.filter(s => rec.textOf(s.sid, act.id).trim()).length}/{students.length}</em></button>)}<span className="sp" />{!readOnlyView && <button type="button" data-kdn-bare className="krw-btn" onClick={() => setPaste(true)}><ClipboardPaste size={14} /> 엑셀에서 붙여넣기</button>}</div>
        {shown.map(s => <Field key={s.sid} label={who(s)} hint={acts.find(a => a.id === actId)?.name || "활동"}
          color={actColor(acts, actId)} text={rec.textOf(s.sid, actId)} limit={limit} share={{ total: neisBytes(totalOf(s)) }}
          check={check} ok={okOf(s.sid)} onOk={toggleOk(s.sid)} rows={3} meta={rec.metaOf(s.sid, actId)}
          budget={<TotalBudget acts={acts} texts={texts(s)} limit={limit} compact />}
          openEntry={() => { jumpTo.current = { sid: s.sid, activity: actId }; openStudent(s.sid); }}
          onChange={value => rec.edit(`s|${s.sid}|${actId}`, value)} />)}
        {!shown.length && <p className="krw-side-empty">조건에 맞는 학생이 없어요.</p>}
        {paste && <PasteModal students={students} title={acts.find(a => a.id === actId)?.name || "활동"} onClose={() => setPaste(false)} onApply={rows => rows.forEach(row => rec.edit(`s|${row.sid}|${actId}`, row.text))} />}
      </div>
      : <div className={`krw-split${side ? " has-side" : ""}`} data-concentrate={focused || undefined}
          onKeyDown={event => { if (event.key === "Escape" && !event.defaultPrevented && !event.isComposing) setFocused(false); }}>
        <StudentList filterRef={setFilterHost} focused={focused} collapsible rosterHost={rosterHost} statusLabel="바이트" items={shown.map(s => ({ ...s, label: book.kind === "common" ? s.number : `${s.class}-${s.number}` }))} current={sid} onPick={setSid} find={find} setFind={setFind}
          meter={s => { const b = neisBytes(totalOf(s)); return { p: limit ? b / limit : 0, over: b > limit, tip: `${b.toLocaleString()} / ${limit.toLocaleString()} byte · ${acts.filter(act => rec.textOf(s.sid, act.id).trim()).length}/${acts.length}개 활동 작성` }; }}
          renderRight={s => {
            const total = totalOf(s);
            const b = neisBytes(total);
            return <>
              <span className={`b${b > limit ? " over" : ""}`} title={b ? `${b.toLocaleString()} / ${limit.toLocaleString()} byte` : "미작성"}>{b ? b.toLocaleString() : ""}</span>
              {writingDesk ? <RosterIssueCell check={check} ok={okOf(s.sid)} texts={[total]} /> : check && <IssueDot ok={okOf(s.sid)} text={total} />}
            </>;
          }} />
        {current && <section className="krw-pane" data-tour="rw-pane">
          <StudentHeading student={current} detail={book.subject} showClass={book.kind !== "common"}
            index={idx} count={shown.length} onStep={go} focused={focused} setFocused={setFocused} done={doneButton(current)} showSide={side && !focused ? null : () => setSide(true)} />
          <DupStudentNote dups={dups} sid={current.sid} onPick={setSid} />
          {writingDesk ? <SubjectEntries jumpTo={jumpTo} key={JSON.stringify([storageKey, sid])} acts={acts} texts={texts(current)}
            folds={folds} limit={limit} rec={rec} sid={sid} check={check} ok={okOf(sid)} onOk={toggleOk(sid)} showToast={showToast} /> : <>
          <div className="krw-budget-sticky"><TotalBudget acts={acts} texts={texts(current)} limit={limit} /></div>
          {acts.map((act, index) => <Field writing={writingDesk} key={act.id} tag={`활동 ${index + 1}`} label={act.name} color={actColor(acts, act.id)} text={rec.textOf(current.sid, act.id)} limit={limit} share={{ total: neisBytes(totalOf(current)) }} check={check} ok={okOf(current.sid)} onOk={toggleOk(current.sid)} rows={4} meta={rec.metaOf(current.sid, act.id)} onChange={value => rec.edit(`s|${current.sid}|${act.id}`, value)} />)}
          {(() => { const total = totalOf(current); return <div className="krw-total" data-tour="rw-total">
            <div className="krw-total-hd"><div><b>과세특 총합본</b><small>활동마다 줄을 바꿔 자동으로 합쳐요</small></div><ByteMeter text={total} limit={limit} /><button type="button" data-kdn-bare className="krw-copy" disabled={!total} onClick={async () => { try { await navigator.clipboard.writeText(total); setCopied(true); window.setTimeout(() => setCopied(false), 1500); } catch { showToast?.("복사하지 못했어요.", "error"); } }}><Copy size={14} /> {copied ? "복사됨" : "나이스용 복사"}</button></div>
            <div className={`krw-total-tx${total ? "" : " is-empty"}`}>{total || "위 활동 칸에 글을 쓰면 여기에 합쳐져요."}</div>
            {check && <IssueList text={total} ok={okOf(current.sid)} onToggle={readOnlyView ? null : toggleOk(current.sid)} />}
          </div>; })()}
          </>}
          {writingDesk && <StudentWorkflow students={students} shown={shown} sid={sid} index={idx} count={shown.length} onStep={go}
            unfinished={test.empty} done={doneButton(current)} onIncomplete={student => { jumpTo.current = { sid: student.sid }; setSid(student.sid); }} />}
        </section>}
        {current && side && <SidePanel targets={acts.map(act => ({ key: act.id, label: act.name }))} budgetFor={key => { const others = acts.filter(a => a.id !== key && rec.textOf(current.sid, a.id).trim()); return limit - neisBytes(mergeActivities(others, texts(current))) - (others.length ? 2 : 0); }} aiContext={{ area: "과목별 세부능력 및 특기사항", subject: stdMatched?.n || book.subject, standardsFor, next: idx < shown.length - 1 ? () => go(1) : null }} reflections={subjReflOf(rec, current.sid)} renderRefl={() => <SubjectReflectionPane items={subjReflOf(rec, current.sid)} acts={acts} rec={rec} sid={current.sid} studentLabel={who(current)} showToast={showToast} onUpload={() => setReflUp(true)} onBulk={bulkRefl} />} standardsFor={standardsFor} onPickStandards={setStdFor} studentName={current.name} rec={rec} sid={current.sid} studentLabel={who(current)} scopeLabel={`${book.subject} ${book.label}`} by={by} showToast={showToast} onClose={() => setSide(false)} />}
      </div>}
  </div>;
}

// ── 점검(엑셀 양식 받기 · 올려서 한 번에 점검) ─────────────────────────────
// 올린 파일은 이 브라우저 안에서만 읽고 저장하지 않아요.
function CheckWriter({ year, scopes, previous, onOpen, showToast }) {
  const opened = scopes.find(sc => sc.storageKey === previous?.storageKey);
  const [key, setKey] = useState(() => opened?.key || scopes[0]?.key || "");
  const scope = scopes.find(sc => sc.key === key);
  const [withText, setWithText] = useState(false);
  const [error, setError] = useState("");
  const [source, setSource] = useState(() => opened && {
    storageKey: opened.storageKey, fileName: opened.fileLabel, label: "현재 작성본",
    ...recordCheckRows(opened, previous.snapshot(), year),
  });
  const result = source?.storageKey && source.storageKey !== scope?.storageKey ? null : source;
  const [category, setCategory] = useState("all");
  const [busy, setBusy] = useState(false);
  const [view, setView] = useState("student");
  const [fullTable, setFullTable] = useState(false);
  const [summaryOpen, setSummaryOpen] = useState(true);
  const [sourceOpen, setSourceOpen] = useState(() => typeof window === "undefined" || !window.matchMedia?.("(max-width: 760px)").matches);
  const [pickId, setPickId] = useState("");
  const [find, setFind] = useState("");
  const inputRef = useRef(null);

  const present = value => {
    setCategory("all"); setFind(""); setPickId(""); setError(""); setSource(value);
    if (value && window.matchMedia?.("(max-width: 760px)").matches) setSourceOpen(false);
  };
  const readSaved = async () => {
    if (await recordWrites.get(scope.storageKey) === false) throw new Error("저장을 마치지 못했습니다. 작성 화면에서 저장 상태를 확인하세요.");
    return recordCheckRows(scope, await readStorage(scope.storageKey, emptyDoc(), { throwOnError:true, displayOnly:true }), year);
  };
  const inspect = async () => {
    if (!scope || busy) return;
    setBusy(true); setError("");
    try {
      present({ storageKey: scope.storageKey, fileName: scope.fileLabel, label: "저장본", ...await readSaved() });
    } catch (err) { setError(err?.message || "저장한 내용을 읽지 못했습니다. 다시 시도해 주세요."); }
    finally { setBusy(false); }
  };
  const download = async () => {
    if (!scope || busy) return;
    setBusy(true); setError("");
    try {
      const rows = withText ? (await readSaved()).rows.map(s => [Number(s.no), s.sid, s.name, ...s.texts])
        : scope.students.map(s => [s.number, s.sid, s.name, ...scope.columns.map(() => "")]);
      await exportXlsx(`점검양식_${scope.fileLabel}.xlsx`, [{ name: "점검", header: ["번호", "학번", "이름", ...scope.columns.map(col => col.label)], widths: [6, 9, 10, ...scope.columns.map(() => 70)], rows }]);
    } catch (err) { setError(err?.message || "양식을 만들지 못했습니다. 다시 시도해 주세요."); }
    finally { setBusy(false); }
  };
  const upload = async file => {
    if (!file || busy) return;
    setBusy(true); setError("");
    try {
      const mod = await import("xlsx-js-style");
      const XLSX = mod.default?.read ? mod.default : mod;
      const wb = XLSX.read(await file.arrayBuffer(), { type: "array" });
      const ws = wb.Sheets[wb.SheetNames[0]];
      const parsed = parseCheckSheet(XLSX.utils.sheet_to_json(ws, { header: 1, defval: "", raw: false }), { grade: scope?.grade || "", year });
      if (parsed.error || !parsed.rows.length) { setError(parsed.error || "점검할 학생이 없습니다. 첫 시트의 학생 명단을 확인하세요."); return; }
      present({ fileName: file.name, label: file.name, ...parsed });
      showToast?.(`${parsed.rows.length}명 · ${parsed.columns.length}칸을 점검했어요.`, "success");
    } catch (error) { setError("파일을 읽지 못했습니다. 첫 시트의 양식과 파일 형식을 확인하세요."); }
    finally { setBusy(false); }
  };

  const checked = useMemo(() => {
    if (!result) return null;
    const rows = result.rows.map(row => ({ ...row, cells: row.texts.map((text, i) => { const issues = activeIssues(text, parseOk(row.accepted)); const bytes = neisBytes(text); const limit = row.limits?.[i] ?? result.columns[i].limit; return { text, bytes, limit, issues, over: bytes > limit, block: issues.some(it => it.level === "block") }; }) }));
    const short = label => { const v = String(label || "").replace(/\s+/g, ""); return /자율|자치/.test(v) ? "자율·자치" : /진로/.test(v) ? "진로" : /행동|행발|종합의견/.test(v) ? "행발" : result.columns.length > 1 ? String(label).slice(0, 8) : ""; };
    // 같은 문장은 '다른 학생'끼리만: 한 학생의 종합본 칸에 다른 칸 글이 그대로 들어가는 건 정상이에요
    const dups = findDuplicateSentences(rows.flatMap((row, i) => row.texts.map((text, c) => ({ sid: row.sid || `r${i}`, label: row.no ? `${row.no}번` : row.name || `${i + 1}행`, area: String(c), areaLabel: short(result.columns[c]?.label), text })))).filter(item => new Set(item.people.map(p => p.sid)).size > 1);
    rows.forEach((row, i) => { const id = row.sid || `r${i}`; row.personId = id; row.id = `row-${i}`; row.dups = dups.filter(item => item.people.some(p => p.sid === id)); row.problem = row.duplicateSid || row.gradeMismatch || row.cells.some(c => c.over || c.issues.length) || row.dups.length > 0; row.empty = row.cells.every(c => !c.text); row.checkLabels = reviewLabels(row); });
    return {
      rows, dups, duplicateCount: rows.filter(r => r.duplicateSid).length, mismatchCount: rows.filter(r => r.gradeMismatch).length,
      counts: Object.fromEntries(reviewFilters.map(([key, , test]) => [key, rows.filter(test).length])),
    };
  }, [result]);

  const exportResult = () => {
    if (!checked) return;
    exportXlsx(`점검결과_${result.fileName.replace(/\.xlsx?$/i, "")}.xlsx`, [{ name: "점검 결과", header: ["번호", "학번", "이름", ...result.columns.flatMap(col => [col.label, "바이트", "점검"]), "겹친 문장"], widths: [6, 9, 10, ...result.columns.flatMap(() => [60, 10, 40]), 30],
      rows: checked.rows.map(row => [row.no, row.sid, row.name, ...row.cells.flatMap(c => [c.text, `${c.bytes}/${c.limit}${c.over ? ` (${c.bytes - c.limit} 초과)` : ""}`, c.issues.map(it => `${it.level === "block" ? "[불가]" : "[권장]"} ${it.kind} '${it.match}'`).join("\n")]), row.dups.map(d => `${d.similar ? "비슷" : "같음"}: ${d.sentence}`).join("\n")]) }]);
  };

  const matches = reviewFilters.find(([key]) => key === category)[2];
  const query = find.trim();
  const shown = checked?.rows.filter(row => matches(row) && (!query || String(row.name || "").includes(query) || String(row.sid || "").includes(query) || String(row.no) === query)) || [];
  const showStudent = id => {
    if (!shown.some(item => item.id === id)) { setCategory("all"); setFind(""); }
    setPickId(id); setView("student");
  };
  const canOpen = result?.storageKey && result.storageKey === scope?.storageKey;
  return <div className="krw-body krw-chk">
    <div className="rw-section-line">
      <h2 className="rw-section">점검</h2>
      {checked && <div className="rw-review-views" role="tablist" aria-label="보는 형태">
        <button type="button" data-kdn-bare role="tab" aria-selected={view === "student"} onClick={() => setView("student")}>학생별</button>
        <button type="button" data-kdn-bare role="tab" aria-selected={view === "table"} onClick={() => setView("table")}>한눈에 표</button>
      </div>}
      {checked && <button type="button" data-kdn-bare className="krw-btn" aria-expanded={sourceOpen} onClick={() => setSourceOpen(v => !v)}>
        {sourceOpen ? "점검 자료 접기" : "반 선택 · 엑셀"} <ChevronDown size={15} />
      </button>}
    </div>
    {(!checked || sourceOpen) && <section className="rw-review-tools">
      {scopes.length ? <>
        <select value={scope?.key || ""} disabled={busy} onChange={event => { setKey(event.target.value); present(null); }} aria-label="점검할 반">
          {!scope && <option value="">반 선택</option>}
          {scopes.map(sc => <option key={sc.key} value={sc.key}>{sc.label}</option>)}
        </select>
        {checked && <button type="button" data-kdn-bare className="krw-btn pri" disabled={busy || !scope} onClick={inspect}><ListChecks size={15} /> 저장본 점검</button>}
      </> : <small>담당 반이 없어도 엑셀 파일로 점검할 수 있습니다.</small>}
      {scope && <><label className="krw-ai-chk"><input type="checkbox" checked={withText} onChange={event => setWithText(event.target.checked)} /> 저장한 글 포함</label>
        <button type="button" data-kdn-bare className="krw-btn" disabled={busy} onClick={download}><Download size={15} /> 양식 받기</button></>}
      {(scope || checked) && <button type="button" data-kdn-bare className="krw-btn" disabled={busy} onClick={() => inputRef.current?.click()}><ClipboardPaste size={15} /> 엑셀 올리기</button>}
    </section>}
    <input ref={inputRef} type="file" hidden accept=".xlsx,.xls,.csv" onChange={event => { upload(event.target.files?.[0]); event.target.value = ""; }} />
    {error && <p className="krw-alert" role="alert">{error}{checked && " 아래는 이전 점검 결과입니다."}</p>}
    {(checked || busy) && <div className="rw-review-status">
      <span role="status">{busy ? "처리 중입니다." : <><b>{result.label}</b> · {checked.counts.all}명 중 {checked.counts.problem}명 점검 필요</>}</span>
      {checked && <>
        <button type="button" data-kdn-bare className="krw-btn" aria-expanded={summaryOpen} onClick={() => setSummaryOpen(value => !value)}>{summaryOpen ? "필터 접기" : "필터 보기"}{category !== "all" && " · " + reviewFilters.find(([id]) => id === category)[1]}</button>
        <button type="button" data-kdn-bare className="krw-btn" onClick={exportResult}><FileSpreadsheet size={15} /> 결과 엑셀</button>
      </>}
    </div>}
    {!checked && !busy && (scopes.length ? <StartPanel icon={ListChecks} tone="blue" headline="아직 점검한 글이 없어요" text="저장한 글의 글자 수, 기재요령, 겹친 문장을 한 번에 살펴요.">
      <button type="button" data-kdn-bare className="go" disabled={!scope} onClick={inspect}><ListChecks size={16} aria-hidden="true" />저장본 점검</button>
    </StartPanel> : <StartPanel icon={ListChecks} tone="blue" headline="점검할 엑셀을 올려 주세요" text="첫 시트에 이름 또는 학번과 점검할 글이 있으면 돼요.">
      <button type="button" data-kdn-bare className="go" onClick={() => inputRef.current?.click()}><Upload size={16} aria-hidden="true" />엑셀 올리기</button>
    </StartPanel>)}
    {checked && <>
      {checked.mismatchCount > 0 && <p className="krw-alert" role="status">{checked.mismatchCount}행의 학년이 다릅니다. 학번의 학년을 우선하고 학번이 없으면 파일의 학년, 선택한 반 순으로 한도를 적용했습니다.</p>}
      {checked.duplicateCount > 0 && <p className="krw-alert" role="alert">학번 중복 {checked.duplicateCount}행 · 원본의 행 번호로 구분했습니다. 학번을 확인해 주세요.</p>}
      {summaryOpen && <div className="rw-filters" role="group" aria-label="점검 사유">
        {reviewFilters.map(([id,label]) => <button key={id} type="button" data-kdn-bare aria-pressed={id===category}
          title={id === "problem" ? "고칠 학생만 보기" : label} data-filter={id} onClick={() => setCategory(id)}>{label}<b>{checked.counts[id]}</b></button>)}
      </div>}
      {view === "student" ? (() => {
        const list = shown;
        const idx = Math.max(0, list.findIndex(row => row.id === pickId));
        const row = list[idx] || null;
        const go = d => { const next = list[idx + d]; if (next) setPickId(next.id); };
        return <div className="krw-split">
          <StudentList collapsible statusLabel="점검" items={list.map(r => ({ ...r, sid: r.id, label: r.no || "", name: r.duplicateSid ? `${r.name || r.sid} (${r.sheetRow}행)` : r.name || r.sid }))} current={row?.id} onPick={setPickId} find={find} setFind={setFind}
            meter={r => ({ over: r.cells.some(c => c.over), tip: r.cells.map((c, i) => `${result.columns[i].label} ${c.bytes.toLocaleString()}/${c.limit.toLocaleString()}`).join(" · ") })}
            renderRight={r => <span className="rw-review-label" data-state={r.problem ? "issue" : r.empty ? "empty" : "ok"} title={r.checkLabels.join(" · ")}>{r.checkLabels[0]}{r.checkLabels.length > 1 && "+"}</span>} />
          {row ? <section className="krw-pane krw-chk-pane">
            <header className="krw-pane-hd"><button type="button" data-kdn-bare disabled={idx <= 0} onClick={() => go(-1)} aria-label="이전 학생"><ChevronLeft size={18} /></button>
              <div><b>{row.no ? `${row.no}번 ` : ""}{row.name}</b><small>{row.sid}{row.duplicateSid && ` · 학번 중복 ${row.sheetRow}행`}{row.gradeMismatch && " · 학년 확인"} · {idx + 1}/{list.length}명 · {row.empty ? "미작성" : row.problem ? "고칠 곳 있음" : "문제 없음"}</small></div>
              <button type="button" data-kdn-bare disabled={idx >= list.length - 1} onClick={() => go(1)} aria-label="다음 학생">다음 <ChevronRight size={18} /></button>
              {canOpen && <button type="button" data-kdn-bare className="rw-to-writer" onClick={() => onOpen(scope, row.sid)}><Pencil size={14}/> 작성 화면</button>}</header>
            {row.dups.length > 0 && <RecordComparison key={row.id} rows={checked.rows} row={row} columns={result.columns} onPick={showStudent} />}
            {row.cells.map((c, i) => <article key={i} className={`krw-chk-card${c.over || c.block ? " is-bad" : c.issues.length ? " is-warn" : c.text ? " is-ok" : ""}`}>
              <header><b>{result.columns[i].label}</b>
                {c.text ? <span className={`krw-bytes${c.over ? " is-over" : ""}`}><b>{c.bytes.toLocaleString()}</b> / {c.limit.toLocaleString()}{c.over ? ` · ${(c.bytes - c.limit).toLocaleString()} 초과` : ""}</span> : <span className="empty">미작성</span>}
                {c.text && !c.issues.length && !c.over && !row.dups.some(d => d.people.some(p => p.sid === row.personId && Number(p.area) === i)) && <span className="okmark"><Check size={12} /> 통과</span>}
                {c.text && <CopyBtn text={c.text} />}</header>
              {c.text && <div className="meter" aria-hidden="true"><i style={{ width: `${Math.min(100, (c.bytes / c.limit) * 100)}%` }} /></div>}
              {c.text && <p className="txt">{c.text}</p>}
              {c.issues.length > 0 && <IssueMini issues={c.issues} />}
            </article>)}
          </section> : <div className="krw-empty"><Users size={20} /><b>조건에 맞는 학생이 없어요.</b></div>}
        </div>;
      })() : <>
      <div className="rw-review-status">
        <label className="krw-find"><Search size={15}/><input aria-label="점검 결과 검색" placeholder="이름·학번 검색" value={find} onChange={e => setFind(e.target.value)} /></label>
        <b>{shown.length}명</b>
        <button type="button" data-kdn-bare className="krw-btn" aria-pressed={fullTable} onClick={() => setFullTable(v => !v)}>{fullTable ? "요약 표" : "전체 본문 표"}</button>
      </div>
      {!fullTable ? <div className="rw-table-box"><table className="rw-summary"><thead><tr><th>학번</th><th>이름</th><th>점검 결과</th><th>확인할 내용</th><th>상세</th></tr></thead>
        <tbody>{shown.map(row => <tr key={row.id}>
          <td data-key="학번">{row.sid || row.no || "–"}</td><td data-key="이름">{row.name}{row.duplicateSid && ` (${row.sheetRow}행)`}</td>
          <td data-key="점검 결과"><span className="rw-review-label" data-state={row.problem ? "issue" : row.empty ? "empty" : "ok"}>{row.checkLabels.join(" · ")}</span></td>
          <td data-key="확인할 내용">{[row.duplicateSid && "학번 중복", row.gradeMismatch && "학년 확인", row.dups.length > 0 && `겹친 문장 ${row.dups.length}건`, ...row.cells.flatMap((cell, i) => [
            cell.over && `${result.columns[i].label} ${cell.bytes - cell.limit} B 초과`, ...cell.issues.map(it => it.kind + " " + it.match),
          ])].filter(Boolean).join(" · ") || "–"}</td>
          <td data-key="상세"><button className="krw-btn" type="button" data-kdn-bare onClick={() => showStudent(row.id)}>학생별 보기</button></td>
        </tr>)}</tbody></table>{!shown.length && <p>조건에 맞는 학생이 없어요.</p>}</div> :
      <div className="krw-table-wrap"><table className="krw-table krw-chk-table" aria-label="생기부 점검 결과" style={{ minWidth: `${100 + result.columns.length * 224}px` }}><colgroup><col className="c-nm" />{result.columns.map(col => <col key={col.label} />)}</colgroup>
        <thead><tr><th className="nm">학생</th>{result.columns.map(col => <th key={col.label}>{col.label}<small>{col.mixed ? "학년별 한도" : `한도 ${col.limit.toLocaleString()}`}</small></th>)}</tr></thead>
        <tbody>{shown.map(row => <tr key={row.id} className={row.problem ? "is-problem" : ""}>
          <th className="nm" scope="row">{row.no && <small>{row.no}번</small>}<button type="button" data-kdn-bare onClick={() => showStudent(row.id)}>{row.name || row.sid}</button><small>{row.sid}</small>{row.duplicateSid && <em className="dup">학번 중복 {row.sheetRow}행</em>}{row.gradeMismatch && <em className="dup">학년 확인</em>}{row.dups.length > 0 && <em className="dup">겹친 문장 {row.dups.length}</em>}</th>
          {row.cells.map((c, i) => <td key={i} data-key={result.columns[i].label}>{c.text ? <><p>{c.text}</p><div className="cellft"><span className={`krw-bytes sm${c.over ? " is-over" : ""}`}><b>{c.bytes.toLocaleString()}</b> / {c.limit.toLocaleString()}{c.over ? ` · ${(c.bytes - c.limit).toLocaleString()} 초과` : ""}</span>{!c.issues.length && !c.over && !row.dups.some(d => d.people.some(p => p.sid === row.personId && Number(p.area) === i)) && <span className="okmark"><Check size={12} /> 통과</span>}</div>{c.issues.length > 0 && <IssueMini issues={c.issues} />}</> : <span className="empty">미작성</span>}</td>)}
        </tr>)}</tbody></table>{!shown.length && <p className="krw-side-empty">조건에 맞는 학생이 없어요.</p>}</div>}
      {checked.dups.length > 0 && <div className="krw-chk-dups"><b><AlertTriangle size={15} /> 여러 학생에게 겹친 문장</b><ul>{checked.dups.map((d, i) => <li key={i}><span className="tag">{d.similar ? "비슷" : "같음"}</span><q>{d.sentence}</q><em>{[...new Set(d.people.map(p => p.label))].join(", ")}</em></li>)}</ul></div>}
      </>}
    </>}
  </div>;
}

// 빠른 찾기에서 정한 탭은 한 번만 열어요(화면을 나갔다 와도 다시 그 탭으로 끌려가지 않게)
let usedTabRequest = 0;

function SubmissionSchedule({ grade, semester }) {
  const [open, setOpen] = useState(false);
  const id = React.useId();
  const w = recordWindow();
  const before = w.toStart > 0, after = w.toEnd < 0;
  const days = [];
  for (let t = w.start; t <= w.end; t += 86400000) days.push(t);
  const term = `${grade}학년 · ${semester === "sem2" ? "2학기" : "1학기"}`;
  const status = before ? `제출 시작까지 ${w.toStart}일` : after ? "제출 기간 끝" : `제출 마감까지 ${w.toEnd}일`;
  const calendar = <ol className="days" aria-label={`제출 기간 ${w.from}부터 ${w.to}까지`}>{days.map(t => {
    const d = new Date(t);
    const state = t < w.today ? "done" : t === w.today ? "today" : "next";
    const off = d.getDay() === 0 || d.getDay() === 6;
    return <li key={t} className={`is-${state}${off ? " is-off" : ""}${t === w.end ? " is-end" : ""}${t === w.start ? " is-start" : ""}`}>
      <small>{"일월화수목금토"[d.getDay()]}</small><b>{d.getDate()}</b>
      {t === w.today ? <em>오늘</em> : t === w.end ? <em>마감</em> : t === w.start ? <em>시작</em> : null}
    </li>;
  })}</ol>;
  return <>
    <button className={`cd${!before && !after && w.toEnd <= 3 ? " is-hot" : ""}`}
      aria-label={`${term} 생기부 제출 일정 ${w.from}부터 ${w.to}까지 · ${status}`}
      type="button" data-kdn-bare aria-controls={id} aria-expanded={open}
      onClick={() => setOpen(v => !v)} onKeyDown={e => { if (e.key === "Escape") setOpen(false); }}>
      <CalendarCheck size={16} />
      <span>{before ? `${w.from} 시작` : `${w.to} 마감`}</span>
      <b>{before ? `D-${w.toStart}` : after ? "종료" : w.toEnd === 0 ? "D-DAY" : `D-${w.toEnd}`}</b>
      <ChevronDown size={15} />
    </button>
    <div id={id} className="krw-calendar" hidden={!open}>
      <div><strong>생기부 제출 일정</strong><span>{term} · {w.from} – {w.to}</span></div>
      {calendar}
    </div>
  </>;
}

// ── 바깥 틀 ─────────────────────────────────────────────────────────────────
export default function RecordWriter({ onEditProfile, plannerSlot, readOnly = false, teacher = null, isAdmin = false, accounts = {}, db = {}, grade = "2", semester = "sem1", actor = null, showToast, legacy = null, tabRequest = null, onTabChange }) {
  const year = schoolYearOf();
  const by = actor?.name || teacher?.name || "";
  const homeroomGrade = String(teacher?.roleGrade || teacher?.homeroomGrade || grade);
  const rosterFor = useCallback(g => [`${g}-${semester}`, `${g}-sem2`, `${g}-sem1`].map(key => db?.roster?.[key]).find(item => item && Object.keys(item).length) || {}, [db?.roster, semester]);
  const hrGrade = isAdmin ? String(grade) : homeroomGrade;
  const classOptions = useMemo(() => {
    if (isAdmin) return Array.from(new Set(Object.values(rosterFor(hrGrade)).map(info => String(info?.class || "")).filter(Boolean))).sort((a, b) => Number(a) - Number(b));
    return teacher?.homeroomClass ? [String(teacher.homeroomClass)] : [];
  }, [isAdmin, teacher, rosterFor, hrGrade]);
  const teachers = accounts?.teacher || [];
  const [pickedTeacherId, setPickedTeacherId] = useState("");
  const subjectTeacher = isAdmin && !teacher ? teachers.find(t => t.id === pickedTeacherId) || null : teacher;
  const books = useMemo(() => {
    const scope = `${grade}-${semester}`;
    const roster = db?.roster?.[scope] || rosterFor(grade);
    const enrollments = db?.enrollments?.[scope] || {};
    const list = (subjectTeacher?.assignments || []).filter(item => item?.subject && String(item.grade || grade) === String(grade) && String(item.semester || semester) === String(semester));
    const out = [];
    list.forEach(item => booksForAssignment(item, { roster, enrollments, grade, semester }).forEach(book => { if (!out.some(other => other.id === book.id)) out.push(book); }));
    return out;
  }, [subjectTeacher, db?.roster, db?.enrollments, grade, semester, rosterFor]);

  const canHomeroom = isAdmin || !!teacher?.homeroomClass;
  const tabs = [canHomeroom && ["homeroom", "학급담임", "자율·자치 · 진로 · 행발"], ["subject", "교과담임", "반·분반별 과세특"], ["check", "점검", "엑셀로 한 번에 점검"], ["volunteer", "봉사활동", "프봉·학주프 및 확인서 점검"], ["club", "동아리", "동아리 · 지도교사"], ["grade", "학년 자료", legacy ? "행사 세특 · 활동 배정 · 소감문" : "행사 세특 · 반별 확인"]].filter(Boolean);
  // 봉사·동아리가 별도 메뉴인 화면에서는 마지막 생기부 작성 탭을 따로 기억합니다.
  const separateMenu = key => onTabChange && (key === "volunteer" || key === "club");
  const [tab, setTab] = useState(() => {
    try {
      const raw = localStorage.getItem("kd_rec_tab_v1");
      const saved = raw === "events" || raw === "legacy" ? "grade" : raw;
      if (!separateMenu(saved) && tabs.some(([key]) => key === saved)) return saved;
    } catch { /* 저장소를 쓸 수 없으면 첫 탭을 엽니다. */ }
    return tabs[0][0];
  });
  const [visitedVolunteer,setVisitedVolunteer]=useState(tab==="volunteer");
  useEffect(()=>{ if (tab==="volunteer") setVisitedVolunteer(true); },[tab]);
  const lastWriterTab = useRef(tab);
  React.useLayoutEffect(() => {
    if (!tabRequest || tabRequest.at === usedTabRequest) return;
    const requested = tabRequest.recordTab || (onTabChange && tabRequest.mode === "records" && lastWriterTab.current);
    if (!requested) return;
    usedTabRequest = tabRequest.at;
    setReviewJump(null);
    setTab(tabs.some(([key]) => key === requested) ? requested : tabs[0][0]);
  }, [tabRequest?.at]); // eslint-disable-line react-hooks/exhaustive-deps
  React.useLayoutEffect(() => {
    if (!separateMenu(tab)) lastWriterTab.current = tab;
    onTabChange?.(tab);
  }, [tab, onTabChange]); // eslint-disable-line react-hooks/exhaustive-deps
  const [findHost, setFindHost] = useState(null);
  const [view, setView] = useState("student"); // 들어올 때는 늘 학생별 보기로 시작
  // 작성 화면에서 이미 읽은 반만 점검 탭에 넘긴다. 탭을 바꾸는 순간의 입력도 포함한다.
  const lastScope = useRef(null);
  const setLastScope = useCallback(value => { lastScope.current = value; }, []);
  const checkScopes = useMemo(() => [
    ...classOptions.map(c => ({ grade: hrGrade, key: `hr:${c}`, label: `${hrGrade}학년 ${c}반 담임 (자율·진로·행발)`, fileLabel: `${hrGrade}-${c}_담임`, storageKey: hrKey(year, hrGrade, c), columns: HOMEROOM_AREAS.map(k => ({ key: k, label: RECORD_AREAS[k].label })), students: Object.entries(rosterFor(hrGrade) || {}).filter(([, info]) => String(info?.class) === String(c)).map(([sid, info]) => ({ sid, name: info?.name || "", number: Number(info?.number) || Number(String(sid).slice(-2)) })).sort((a, b) => a.number - b.number) })),
    ...books.map(b => ({ grade, key: `sj:${b.id}`, label: `${b.subject} · ${b.label} (과세특)`, fileLabel: `${b.subject}_${b.target}`, storageKey: sjKey(year, b.id), columns: [{ key: "subject", label: "과목별 세부능력 및 특기사항" }], students: b.students.map(s => ({ ...s, number: Number(s.number) || Number(String(s.sid).slice(-2)) })) })),
  ], [classOptions, hrGrade, rosterFor, books, year, grade]);
  // 학생 소감문: 2학년부 자료 + 담임이 반에 올린 파일(HomeroomWriter에서 합쳐요)
  const gradeReflections = useMemo(() => { const list = db?.gradeDepartmentData?.[hrGrade]?.records?.reflections; return Array.isArray(list) ? list : []; }, [db?.gradeDepartmentData, hrGrade]);
  const [check, setCheck] = useState(true);
  const [helpOpen, setHelpOpen] = useState(false);
  const [stdOpen, setStdOpen] = useState(false);
  const [tourToken, setTourToken] = useState(0);
  const [reviewJump, setReviewJump] = useState(null);
  const openWriter = (scope, sid) => {
    if (!scope?.students.some(s => String(s.sid) === String(sid))) return;
    const isClass = scope.key.startsWith("hr:");
    setView("student");
    pickTab(isClass ? "homeroom" : "subject");
    setReviewJump({ at: Date.now(), cls: isClass ? scope.key.slice(3) : undefined, bookId: isClass ? undefined : scope.key.slice(3), recordSid: String(sid) });
  };
  const pickTab = key => {
    setReviewJump(null);
    setTab(key);
    if (separateMenu(key)) return;
    try { localStorage.setItem("kd_rec_tab_v1", key); } catch { /* 선택 기억은 편의 기능 */ }
  };

  const [compactNav, setCompactNav] = useState(() => {
    try {
      const saved = localStorage.getItem("kd_rec_compact_nav");
      return saved === "1";
    } catch { return false; }
  });
  const toggleNav = () => {
    setCompactNav(!compactNav);
    try { localStorage.setItem("kd_rec_compact_nav", compactNav ? "0" : "1"); } catch { /* 현재 화면에만 적용 */ }
  };
  const navId = React.useId();
  const volunteerMenu = tab === "volunteer" && writingDesk;
  const editing = writingDesk && (tab === "homeroom" || tab === "subject");
  return <ReadOnlyContext.Provider value={readOnly}><div data-record-tab={tab} data-compact-nav={editing && compactNav ? true : undefined} data-graphite={getUiMode() === "dark" || undefined} className={`krw rw-workspace${readOnly ? " is-readonly" : ""}${editing ? " krw-writing" : ""}`}>
    <style>{CSS}</style>
    {(editing || volunteerMenu || getUiMode() === "dark") && rawColors(() => <style>{recordWritingCss}</style>)}
    {rawColors(() => <style>{workspaceCss}{writerDeskCss}</style>)}
    {readOnly && tab !== "volunteer" && <p className="krw-alert" style={{ background: "#f2f6fc", color: "#2f4b7c", borderColor: "#c9d6ea" }}><Eye size={15} /> 부서 공용 계정은 생기부를 <b>조회만</b> 할 수 있어요. 고친 내용은 저장되지 않아요.</p>}
    <header className="rw-top">
      <div className="rw-brand"><BookOpen size={20} aria-hidden="true" />생기부</div>
      {editing && compactNav && <select className="rw-jump" aria-label="생기부 메뉴" data-tour="rw-tabs" value={tab} onChange={e => pickTab(e.target.value)}>
        {tabs.map(([key,label]) => <option key={key} value={key}>{label}</option>)}
      </select>}
      <div className="krw-tabs" id={navId} role="tablist" aria-label="생기부 메뉴" data-tour={editing && compactNav ? undefined : "rw-tabs"} hidden={editing && compactNav}>
        {tabs.map(([key, label, sub]) => {
          const Icon = recordIcons[key];
          return <button key={key} type="button" data-kdn-bare role="tab" title={sub} aria-selected={tab === key} className={`t-${key}`} onClick={() => pickTab(key)}><Icon size={16} aria-hidden="true" /><b>{label}</b></button>;
        })}
      </div>
      {editing && <button type="button" data-kdn-bare className="rw-fold" aria-expanded={!compactNav}
        aria-controls={navId} onClick={toggleNav}><ChevronDown size={15} />{compactNav ? "탭 펼치기" : "탭 접기"}</button>}
      {!editing && plannerSlot && <span ref={plannerSlot} className="krw-tasks" />}
      <SubmissionSchedule grade={grade} semester={semester} />
    </header>
    {tab !== "grade" && tab !== "volunteer" && tab !== "club" && <TourGuide id="records-v6" steps={TOUR_STEPS} startToken={tourToken} />}
    {stdOpen && <StandardsModal grade={grade} semester={semester} subjectName={tab === "subject" ? (books[0]?.subject || "") : ""} onClose={() => setStdOpen(false)} />}
    {helpOpen && <HelpDialog onClose={() => setHelpOpen(false)} onTour={() => { setHelpOpen(false); setTourToken(value => value + 1); }} />}
    {tab !== "grade" && tab !== "check" && tab !== "volunteer" && tab !== "club" && <div className="krw-opts">
      <h2 className="rw-section">{tab === "homeroom" ? "학급담임" : "교과담임"}</h2>
      <div className="rw-views" role="group" aria-label="보는 형태" data-tour="rw-views">{VIEWS.map(([key, label, sub]) => <button key={key} type="button" data-kdn-bare aria-pressed={view === key} title={sub} onClick={() => setView(key)}>{key === "area" && tab === "homeroom" ? "영역별 모아보기" : label}</button>)}</div>
      {writingDesk && <div className="krw-search-position" ref={setFindHost} />}
      {plannerSlot && <span ref={plannerSlot} className="krw-tasks" />}
      <button type="button" data-kdn-bare data-tour="rw-check" className={`krw-check${check ? " is-on" : ""}`} aria-label="기재요령 점검" aria-pressed={check} onClick={() => setCheck(value => !value)}>{check ? <Eye size={15} /> : <EyeOff size={15} />} <span>기재요령</span> 점검 {check ? "켜짐" : "꺼짐"}</button>
      <button type="button" data-kdn-bare className="krw-std-btn" aria-label="2022 성취기준" onClick={() => setStdOpen(true)} title="2022 개정 교육과정 과목별 성취기준 찾아보기"><ListChecks size={16} /><span>2022 성취기준</span></button>
      <button type="button" data-kdn-bare data-tour="rw-help" className="krw-help-btn" onClick={() => setHelpOpen(true)} title="생기부 작성 가이드라인 · 단계별 안내" aria-label="가이드라인"><HelpCircle size={18} /><span>가이드라인</span></button>
      {tab === "subject" && isAdmin && !teacher && <select className="krw-teacher" value={pickedTeacherId} onChange={event => setPickedTeacherId(event.target.value)} aria-label="선생님"><option value="">선생님 고르기</option>{teachers.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}</select>}
    </div>}
    {tab === "grade" && <GradeDataTab legacy={legacy} events={<EventAdmin key={year + ":" + hrGrade} ownClass={hrGrade === homeroomGrade ? teacher?.homeroomClass : undefined} year={year} grade={hrGrade} rosterFor={rosterFor} by={by} showToast={showToast} canManage={isAdmin || ["gradeHead", "admin"].includes(String(teacher?.teacherRole || ""))} />} />}
    {(tab === "volunteer" || visitedVolunteer) && <div hidden={tab!=="volunteer"}><VolunteerHub tabRequest={tabRequest} isAdmin={isAdmin && !readOnly} key={[actor?.id,teacher?.id,year,isAdmin,readOnly].join(":")} year={year} rosterFor={rosterFor} by={by} showToast={showToast} canEdit={!readOnly} defaultGrade={hrGrade} /></div>}
    {tab === "check" && <CheckWriter key={`${year}-${grade}-${semester}`} year={year} scopes={checkScopes} previous={lastScope.current} onOpen={openWriter} showToast={showToast} />}
    {tab === "club" && <div className="krw-body"><ClubFinder year={year} by={by} canEdit={!readOnly} defaultGrade={hrGrade} defaultCls={teacher?.homeroomClass || ""} showToast={showToast} /></div>}
    {tab === "homeroom" && <HomeroomWriter studentJump={reviewJump || (tabRequest?.recordSid ? tabRequest : null)} owner={actor?.id || teacher?.id} findHost={findHost} gradeReflections={gradeReflections} onScope={setLastScope} year={year} grade={hrGrade} classOptions={classOptions} rosterFor={rosterFor} by={by} view={view} setView={setView} check={check} showToast={showToast} />}
    {tab === "subject" && (isAdmin && !teacher && !subjectTeacher ? <StartPanel icon={Users} tone="blue" headline="세특을 볼 선생님을 골라 주세요">
        <button type="button" data-kdn-bare className="go" onClick={event => {
          const select = event.currentTarget.closest(".krw")?.querySelector(".krw-teacher");
          select?.focus();
          try { select?.showPicker?.(); } catch { /* 목록을 바로 못 펴는 브라우저에서는 고르기 칸으로만 옮긴다 */ }
        }}><UserRoundCheck size={16} aria-hidden="true" />선생님 고르기</button>
      </StartPanel>
      : <SubjectWriter initialJump={reviewJump} onEditProfile={onEditProfile} owner={actor?.id || teacher?.id} findHost={findHost} onScope={setLastScope} year={year} books={books} by={by} view={view} setView={setView} check={check} showToast={showToast} grade={grade} semester={semester} />)}

  </div></ReadOnlyContext.Provider>;
}

const CSS = `
.krw{display:grid;gap:14px;color:var(--kdn-ink,#17181d)}
.krw-head{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:12px 18px;padding:16px 18px;border-radius:16px;background:#1d1f26;color:#fff;position:relative;overflow:hidden}
.krw-head::before{content:"";position:absolute;right:-60px;top:-90px;width:260px;height:260px;border-radius:99px;background:radial-gradient(circle,rgba(255,122,61,.35),rgba(255,122,61,0) 70%);pointer-events:none}
.krw-head>*{position:relative}
.krw-head .t{display:grid;gap:2px}.krw-head .t b{font-size:21px;font-weight:800;letter-spacing:-.02em;color:#fff}.krw-head .t small{font-size:13px;color:#cfccc5}
.krw-scope-pill{display:inline-block;margin-left:8px;padding:2px 10px;border-radius:99px;background:rgba(255,255,255,.14);color:#ffd8bf;font-size:12.5px;font-weight:800;vertical-align:3px}
.krw-tabs{display:flex;gap:6px;padding:6px;border-radius:16px;background:rgba(255,255,255,.05)}
.krw-evbadge{display:inline-block;margin:0 6px;padding:0 7px;border-radius:999px;font-size:12.5px;font-weight:700;line-height:20px;vertical-align:1px}
.krw-evbadge.is-new{background:#e6f4ec;color:#13804f}.krw-evbadge.is-chg{background:#fff4dc;color:#a15c00}
.krw-evprev{margin-top:6px!important;padding:6px 8px;border-radius:8px;background:#f6f7f9;color:#5f6878!important;text-decoration:line-through;text-decoration-color:rgba(95,104,120,.45)}
.krw-evprev b{text-decoration:none;display:inline-block;margin-right:4px;color:#a15c00}
td.is-chg{background:#fff4dc!important;color:#a15c00!important;font-weight:700}
.krw-head.is-hero{padding:6px}.krw-head.is-hero::before,.krw-head.is-hero .t{display:none}.krw-head.is-hero .krw-tabs{flex:1}.krw-head.is-hero .krw-tabs button{flex:1}
.krw>.kdhx{margin:0 0 10px}
.krw-tabs button{display:grid;gap:1px;justify-items:start;padding:9px 18px;border:0;border-radius:12px;background:rgba(255,255,255,.07);box-shadow:inset 0 0 0 1px rgba(255,255,255,.12);font:inherit;color:#e6e3dc;cursor:pointer;text-align:left;transition:background-color .15s ease,box-shadow .15s ease}
.krw-tabs button b{font-size:15px;font-weight:800}.krw-tabs button small{font-size:11.5px;opacity:.85}
.krw-tabs button[aria-selected="true"]{background:#fff;color:#17181d;box-shadow:0 4px 14px rgba(0,0,0,.25)}
.krw-tabs button[aria-selected="true"] b{color:#c2410c}.krw-tabs button[aria-selected="true"] small{color:#5b606b;opacity:1}
.krw-tabs button:not([aria-selected="true"]):hover{background:rgba(255,255,255,.13);box-shadow:inset 0 0 0 1px rgba(255,255,255,.28);color:#fff}
.krw-tabs button:not([aria-selected="true"]) small{color:#b6b2aa}
@media (prefers-reduced-motion:reduce){.krw-tabs button{transition:none}}
.krw-opts{display:flex;flex-wrap:wrap;align-items:center;gap:8px}
.krw-help-btn{display:inline-flex;align-items:center;gap:6px;min-height:38px;margin-left:auto;padding:0 14px 0 10px;border-radius:99px;border:1px solid var(--kdn-line,#e2dfd8);background:var(--kdn-surface,#fff);font:inherit;font-size:13.5px;font-weight:800;color:#3d4048;cursor:pointer}
.krw-help-btn svg{color:#d0612a}.krw-help-btn:hover{border-color:#d0612a;color:#c2410c}
.krw-help{width:min(760px,100%);max-height:calc(100vh - 40px);overflow:auto;gap:14px}
.krw-help header .acts{display:flex;gap:6px;align-items:center;flex:none}.krw-help header .acts .krw-btn{white-space:nowrap}.krw-help header .x{display:grid;place-items:center;width:36px;height:36px;border:0;border-radius:10px;background:var(--kdn-surface-2,#f3f2ef);cursor:pointer;color:inherit}
.krw-help section{display:grid;gap:6px;padding:14px 16px;border-radius:16px;background:var(--kdn-surface-2,#f6f5f3)}
.krw-help h4{margin:0;font-size:14.5px;font-weight:800}.krw-help h4 small{margin-left:6px;font-size:12px;font-weight:600;color:var(--kdn-muted,#8a8f99)}
.krw-help ul,.krw-help ol{margin:0;padding-left:18px;display:grid;gap:4px;font-size:13.5px;line-height:1.6;color:#3d4048}
.krw-help .ends{display:flex;flex-wrap:wrap;gap:6px}.krw-help .ends button{padding:5px 11px;border-radius:99px;border:1px solid var(--kdn-line,#e2dfd8);background:var(--kdn-surface,#fff);font:inherit;font-size:13px;font-weight:600;color:var(--kdn-ink,#17181d);cursor:pointer}.krw-help .ends button:hover{border-color:#d0612a}
.krw-help .keys{margin:0;font-size:12.5px;color:var(--kdn-muted,#8a8f99)}.krw-help kbd{padding:1px 6px;border-radius:5px;border:1px solid var(--kdn-line,#d8d5ce);background:var(--kdn-surface,#fff);font:inherit;font-size:11.5px}
.krw-views{display:flex;gap:2px;padding:4px;border-radius:14px;background:var(--kdn-surface,#fff);border:1px solid var(--kdn-line,#e2dfd8);box-shadow:0 1px 2px rgba(20,24,33,.04)}
.krw-views button,.krw-check,.krw-btn,.krw-menu>button{display:inline-flex;align-items:center;gap:6px;min-height:36px;padding:0 13px;border:0;border-radius:10px;background:transparent;font:inherit;font-size:13.5px;font-weight:700;color:var(--kdn-ink-soft,#5b606b);cursor:pointer;white-space:nowrap}
.krw-views button{color:#3d4048}.krw-views button:hover{background:var(--kdn-surface-2,#f3f2ef)}.krw-views button[aria-pressed="true"]{background:#17181d;color:#fff;box-shadow:0 2px 8px rgba(20,24,33,.2)}
.krw-check{border:1px solid var(--kdn-line,#e7e5e0);background:var(--kdn-surface,#fff)}.krw-check.is-on{border-color:color-mix(in srgb,#16a34a 40%,transparent);color:#15803d;background:color-mix(in srgb,#16a34a 8%,var(--kdn-surface,#fff))}
.krw-teacher,.krw-bar select,.krw-acts select{min-height:38px;padding:0 12px;border-radius:10px;border:1.5px solid var(--kdn-line,#e2dfd8);background:var(--kdn-surface,#fff);color:inherit;font:inherit;font-size:14px;font-weight:700;max-width:100%}
.krw .krw-conflict{display:flex;align-items:center;justify-content:space-between;gap:12px;border-radius:9px;background:var(--rw-alert,#fff0d5);color:var(--rw-warn,#784315);padding:8px 14px;font-size:15px}
.krw .krw-conflict div,.krw .krw-conflict footer{display:flex;align-items:center;gap:10px;flex-wrap:wrap;min-width:0}
.krw .krw-conflict>div>span{overflow-wrap:anywhere}
.krw .krw-conflict button{flex:none}
.krw .krw-conflict dialog{box-sizing:border-box;width:min(870px,92vw);max-height:90vh;padding:24px;background:var(--rw-paper,#fff);color:var(--rw-ink,#142c3e);border-radius:14px;border:1px solid var(--rw-edge,#bfced5);font:inherit;text-align:left}
.krw .krw-conflict dialog::backdrop{background:#10273866}
.krw .krw-conflict dialog h2{font-size:22px;margin:0 0 8px}
.krw .krw-conflict dialog p{margin:6px 0 14px;line-height:1.65;overflow-wrap:anywhere;white-space:pre-wrap}
.krw .krw-conflict .krw-conflict-pair{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));align-items:stretch;margin-bottom:18px}
.krw .krw-conflict section{padding:15px;background:var(--rw-soft,#f4f7fa);border-radius:10px;display:flex;flex-direction:column;align-items:flex-start}
.krw .krw-conflict section+section{background:var(--rw-pale,#e0f3ec)}
.krw .krw-conflict section p{flex:1;max-height:25vh;overflow:auto;width:100%}
.krw .krw-conflict dialog textarea{box-sizing:border-box;padding:12px 14px;color:inherit;background:var(--rw-field,#fff);border:1px solid var(--rw-dim,#516877);border-radius:8px;width:100%;margin-top:8px;font:inherit;line-height:1.65}
.krw .krw-conflict footer{justify-content:flex-end;margin-top:14px}
.krw-body{display:grid;gap:12px}
.krw-operations,.krw-saved-state{display:contents}
.krw-bar{position:sticky;top:0;z-index:5;display:flex;flex-wrap:wrap;align-items:center;gap:8px;padding:10px 12px;border-radius:16px;background:color-mix(in srgb,var(--kdn-surface,#fff) 94%,transparent);backdrop-filter:blur(8px);border:1px solid var(--kdn-line,#e7e5e0);box-shadow:0 6px 18px rgba(20,24,33,.05)}
.krw-bar .sp,.krw-seg .sp,.krw-acts .sp{flex:1}.krw-scope{font-size:15px;font-weight:800}
.krw-tag{padding:3px 9px;border-radius:99px;background:color-mix(in srgb,#2563eb 10%,transparent);color:#1d4ed8;font-size:12px;font-weight:700}
.krw-progress{display:inline-flex;align-items:center;gap:8px;font-size:13px;color:var(--kdn-ink-soft,#5b606b)}.krw-progress b{color:var(--kdn-ink,#17181d)}
.krw-progress i{display:block;width:90px;height:6px;border-radius:99px;background:var(--kdn-surface-2,#ecebe7);overflow:hidden}.krw-progress em{display:block;height:100%;background:#4f8a6b}
.krw-progress button{min-height:30px;padding:0 10px;border-radius:99px;border:1px solid var(--kdn-line,#e2dfd8);background:var(--kdn-surface,#fff);font:inherit;font-size:12px;font-weight:700;color:inherit;cursor:pointer}.krw-progress button[aria-pressed="true"]{background:#17181d;border-color:#17181d;color:#fff}
.krw-btn{border:1px solid var(--kdn-line,#e2dfd8);background:var(--kdn-surface,#fff)}.krw-btn.pri{border-color:transparent;background:#17181d;color:#fff}.krw-btn:disabled{opacity:.4;cursor:default}
.krw-menu{position:relative}.krw-menu>button{border:1px solid var(--kdn-line,#e2dfd8);background:var(--kdn-surface,#fff)}
.krw-menu-pop{position:absolute;right:0;top:calc(100% + 6px);z-index:30;display:grid;gap:6px;min-width:300px;padding:12px;border-radius:16px;background:var(--kdn-surface,#fff);border:1px solid var(--kdn-line,#e7e5e0);box-shadow:0 18px 40px rgba(20,24,33,.18)}
.krw-menu-pop .row{display:flex;align-items:center;gap:6px}.krw-menu-pop .row span{flex:1;font-size:13.5px;font-weight:700}
.krw-menu-pop .row button{display:inline-flex;align-items:center;gap:4px;min-height:32px;padding:0 10px;border-radius:9px;border:1px solid var(--kdn-line,#e7e5e0);background:var(--kdn-surface-2,#f6f5f3);font:inherit;font-size:12.5px;font-weight:700;color:inherit;cursor:pointer}
.krw-menu-pop small{font-size:11.5px;color:var(--kdn-muted,#8a8f99)}
.krw-save{display:inline-flex;align-items:center;gap:5px;font-size:13px;font-weight:700;white-space:nowrap}
.krw-save.is-ok{color:#15803d}.krw-save.is-busy,.krw-save.is-load{color:var(--kdn-muted,#8a8f99)}.krw-save.is-dirty{color:#b45309}.krw-save.is-err{color:#b42318}
.krw-alert{display:flex;align-items:center;gap:8px;margin:0;padding:10px 14px;border-radius:14px;background:color-mix(in srgb,#dc2626 9%,var(--kdn-surface,#fff));color:#b42318;font-size:13.5px;font-weight:700}
.krw-empty{display:grid;justify-items:center;gap:6px;padding:40px 18px;border-radius:20px;border:1.5px dashed var(--kdn-line,#e2dfd8);color:var(--kdn-muted,#8a8f99);text-align:center}.krw-empty b{color:var(--kdn-ink,#17181d);font-size:15px}.krw-empty span{font-size:13px}
.krw-split{display:grid;grid-template-columns:minmax(220px,250px) minmax(0,1fr);gap:14px;align-items:start}
.krw-split.has-side{grid-template-columns:minmax(220px,240px) minmax(0,1fr) minmax(290px,360px)}
.krw-list>*{min-width:0}.krw-list .krw-find input{width:100%}
.krw-list{grid-template-columns:minmax(0,1fr);align-content:start;scrollbar-width:none;position:sticky;top:70px;display:grid;gap:1px;max-height:calc(100vh - 110px);overflow:auto;overscroll-behavior:contain;padding:8px;border-radius:20px;background:var(--kdn-surface,#fff);border:1px solid var(--kdn-line,#e7e5e0)}
.krw-list::-webkit-scrollbar{width:0;height:0}.krw-list:hover{scrollbar-width:thin;scrollbar-color:var(--kdn-line,#d6d3cc) transparent}.krw-list:hover::-webkit-scrollbar{width:6px}.krw-list:hover::-webkit-scrollbar-thumb{background:var(--kdn-line,#d6d3cc);border-radius:9px}
.krw-list>.krw-find,.krw-list>.krw-side-empty{grid-column:1/-1}
.krw-find{display:flex;align-items:center;gap:6px;margin-bottom:4px;padding:0 10px;border-radius:12px;background:var(--kdn-surface-2,#f3f2ef);color:var(--kdn-muted,#8a8f99)}
.krw-find input{flex:1;min-width:0;min-height:36px;border:0;outline:0;background:transparent;font:inherit;font-size:13.5px;color:var(--kdn-ink,#17181d)}
.krw-list>button{position:relative;box-sizing:border-box;width:100%;overflow:hidden;display:flex;align-items:center;gap:6px;min-width:0;min-height:30px;padding:0 6px 0 8px;border:0;border-radius:9px;background:transparent;font:inherit;color:inherit;text-align:left;cursor:pointer}
.krw-list .pg{position:absolute;left:6px;right:6px;bottom:3px;height:3px;border-radius:9px;background:var(--kdn-line,#e4e1da);overflow:hidden}.krw-list .pg em{display:block;height:100%;border-radius:9px;background:#4f8a6b}
.krw-list>button.is-over .pg em{background:#dc2626}.krw-list>button.is-over:not(.is-on) .nm{color:#dc2626}.krw-list>button.is-on .pg{background:rgba(255,255,255,.22)}.krw-list>button.is-on .pg em{background:#ffb089}.krw-list>button.is-on.is-over .pg em{background:#ff8a8a}
.krw-list>button:hover{background:var(--kdn-surface-2,#f6f5f3)}.krw-list>button.is-on{background:#17181d;color:#fff}.krw-list>button.is-on .fill i:not(.on){background:rgba(255,255,255,.25)}
.krw-list .no{flex:none;min-width:22px;font-size:12px;color:var(--kdn-muted,#8a8f99);font-variant-numeric:tabular-nums}.krw-list>button.is-on .no,.krw-list>button.is-on .b{color:#ffb089;font-weight:800}
.krw-list .nm{flex:1;min-width:0;font-size:13px;font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.krw-list .fill{flex:none;display:flex;gap:3px}.krw-list .fill i{width:7px;height:7px;border-radius:99px;background:var(--kdn-line,#dcd9d2)}.krw-list .fill i.on{background:var(--c,#ff7a3d)}
.krw-list .b{flex:0 1 auto;min-width:0;overflow:hidden;text-overflow:clip;white-space:nowrap;text-align:right;font-size:11px;font-weight:700;color:var(--kdn-muted,#8a8f99);font-variant-numeric:tabular-nums}.krw-list .b.over{color:#dc2626}
.krw-list .krw-dot{flex:none;min-width:15px;height:15px;padding:0 3px;font-size:10px}.krw-list .fill{gap:2px}.krw-list .fill i{width:6px;height:6px}
.krw-list>button:hover{background:var(--kdn-surface-3,#eeece7)}
.krw-list>button.is-on:hover{background:#17181d}[data-kd-ui="dark"] .krw-list>button.is-on:hover{background:color-mix(in srgb,#ff7a3d 24%,transparent)}
.krw-dot{display:inline-grid;place-items:center;min-width:18px;height:18px;padding:0 5px;border-radius:99px;font-size:11px;font-weight:800;font-style:normal}.krw-dot.is-block{background:#dc2626;color:#fff}.krw-dot.is-warn{background:#f59e0b;color:#1b1006}
.krw-pane{display:grid;gap:12px;min-width:0}
.krw-chk-view{display:inline-flex;justify-self:start;gap:4px;padding:4px;border-radius:12px;background:var(--kdn-surface,#fff);border:1px solid var(--kdn-line,#e7e5e0)}
.krw-chk-view button{display:inline-flex;align-items:center;gap:6px;padding:7px 14px;border:0;border-radius:9px;background:transparent;color:var(--kdn-ink-soft,#5b606b);font:inherit;font-size:14px;font-weight:700;cursor:pointer}
.krw-chk-view button[aria-selected="true"]{background:#17181d;color:#fff}.krw-chk-view button:not([aria-selected="true"]):hover{background:var(--kdn-surface-2,#f6f5f3)}
.krw-chk-card{display:grid;gap:8px;padding:14px 16px;border:1px solid var(--kdn-line,#e7e5e0);border-radius:16px;background:var(--kdn-surface,#fff)}
.krw-chk-card>header{display:flex;flex-wrap:wrap;align-items:center;gap:8px 12px}.krw-chk-card>header>b{font-size:15px;font-weight:800}.krw-chk-card>header .empty{font-size:13px;color:var(--kdn-muted,#8a8f99)}
.krw-chk-card>header .krw-bytes{margin-left:auto}
.krw-chk-card .meter{height:5px;border-radius:99px;background:var(--kdn-surface-2,#efede8);overflow:hidden}.krw-chk-card .meter i{display:block;height:100%;border-radius:99px;background:#4f8a6b}
.krw-chk-card.is-warn .meter i{background:#f59e0b}.krw-chk-card.is-bad .meter i{background:#dc2626}.krw-chk-card.is-bad{border-color:#f3b4ae}.krw-chk-card.is-warn{border-color:#f3d38a}
.krw-chk-card .txt{margin:0;font-size:16px;line-height:1.8;white-space:pre-wrap;word-break:keep-all;color:var(--kdn-ink,#17181d)}
.krw-chk-dups.is-one{margin:0}
.krw-list .okc{flex:none;color:#13804f}.krw-dot.is-dup{background:#fff1d6;color:#a15c00;min-width:auto}

.krw-pane-hd{display:flex;align-items:center;gap:10px;padding:12px 14px;border-radius:18px;background:linear-gradient(135deg,#1c1d24,#2b2621);color:#fff}
.krw-pane-hd div{flex:1;display:grid}.krw-pane-hd b{font-size:18px;font-weight:800}.krw-pane-hd small{font-size:12px;color:#cfccc5}
.krw-pane-hd button{display:inline-flex;align-items:center;justify-content:center;gap:4px;min-width:38px;height:38px;padding:0 8px;border-radius:12px;border:0;background:rgba(255,255,255,.1);color:#fff;font:inherit;font-size:13px;font-weight:700;cursor:pointer}.krw-pane-hd button:disabled{opacity:.3}
.krw-field,.krw-total{position:relative;display:grid;gap:8px;padding:14px 16px 14px 20px;border-radius:18px;background:var(--kdn-surface,#fff);border:1px solid var(--kdn-line,#e7e5e0);box-shadow:0 1px 2px rgba(20,24,33,.04),0 6px 16px rgba(20,24,33,.04)}
.krw-field::before{content:"";position:absolute;left:0;top:14px;bottom:14px;width:3px;border-radius:0 3px 3px 0;background:var(--c,#d0612a)}
.krw-field:focus-within{border-color:color-mix(in srgb,var(--c,#ff7a3d) 55%,transparent);box-shadow:0 0 0 4px color-mix(in srgb,var(--c,#ff7a3d) 14%,transparent)}
.krw-field-hd{display:flex;flex-wrap:wrap;align-items:center;gap:6px 10px}.krw-field-hd b{font-size:15.5px;font-weight:800;color:var(--kdn-ink,#17181d)}.krw-field-hd small{font-size:12px;color:var(--kdn-muted,#8a8f99)}
.krw-field-hd .krw-bytes{margin-left:auto}
.krw-chip{padding:2px 8px;border-radius:6px;background:color-mix(in srgb,var(--c,#d0612a) 12%,transparent);color:color-mix(in srgb,var(--c,#d0612a) 85%,#000);font-size:11.5px;font-weight:800}
.krw-fix{display:inline-flex;align-items:center;gap:4px;min-height:28px;padding:0 10px;border-radius:99px;border:1px solid var(--kdn-line,#e2dfd8);background:var(--kdn-surface,#fff);color:#3d4048;font:inherit;font-size:12px;font-weight:700;cursor:pointer}
.krw-field textarea,.krw-table textarea{width:100%;box-sizing:border-box;resize:vertical;padding:12px 14px;border-radius:12px;border:1.5px solid var(--kdn-line,#dcd9d2);background:var(--kdn-surface,#fff);color:var(--kdn-ink,#17181d);font:inherit;font-size:15px;line-height:1.8;word-break:keep-all}
.krw-field textarea::placeholder,.krw-table textarea::placeholder{color:#a3a7b0}
.krw-field textarea:focus,.krw-table textarea:focus{outline:0;border-color:var(--c,#ff7a3d)}
.krw-bytes{position:relative;display:inline-flex;align-items:center;gap:4px;padding:3px 10px;border-radius:99px;background:var(--kdn-surface-2,#f3f2ef);font-size:12px;color:var(--kdn-muted,#8a8f99);font-variant-numeric:tabular-nums;overflow:hidden;white-space:nowrap}
.krw-bytes i{position:absolute;left:0;bottom:0;height:3px;width:var(--p);background:#16a34a}.krw-bytes b{color:var(--kdn-ink,#17181d);font-size:12.5px}
.krw-bytes.is-near i{background:#f59e0b}.krw-bytes.is-near b{color:#b45309}.krw-bytes.is-over{background:color-mix(in srgb,#dc2626 10%,transparent);color:#b42318;font-weight:700}.krw-bytes.is-over i{background:#dc2626}.krw-bytes.is-over b{color:#b42318}
.krw-bytes.sm{padding:2px 8px}
.krw-issues{list-style:none;margin:0;padding:0;display:grid;gap:4px}
.krw-issues li{display:flex;flex-wrap:wrap;align-items:center;gap:4px 8px;padding:6px 10px;border-radius:10px;font-size:12.5px}
.krw-issues li.is-block{background:color-mix(in srgb,#dc2626 8%,transparent)}.krw-issues li.is-warn{background:color-mix(in srgb,#f59e0b 12%,transparent)}
.krw-issues b{font-size:11px;padding:1px 7px;border-radius:99px;color:#fff}.krw-issues .is-block b{background:#dc2626}.krw-issues .is-warn b{background:#a85005}
.krw-issues .k{font-weight:700}.krw-issues code{padding:0 5px;border-radius:5px;background:var(--kdn-surface,#fff);font-family:inherit;font-weight:800}.krw-issues em{font-style:normal;font-weight:700}.krw-issues small{color:var(--kdn-ink-soft,#5b606b)}
.krw-ok{display:flex;align-items:center;gap:5px;margin:0;font-size:12.5px;font-weight:700;color:#15803d}
.krw-total{border:1px solid var(--kdn-line,#e7e5e0);background:var(--kdn-surface,#fff);--c:#d0612a;padding:16px 18px}
.krw-budget-sticky{position:sticky;top:64px;z-index:4}
.krw-budget{display:grid;gap:8px;padding:12px 16px;border-radius:16px;background:var(--kdn-surface,#fff);border:1px solid var(--kdn-line,#e2dfd8);box-shadow:0 8px 22px rgba(20,24,33,.08)}
.krw-budget .nums{display:flex;flex-wrap:wrap;align-items:baseline;gap:4px 8px}
.krw-budget .lab{font-size:13px;font-weight:800;color:var(--kdn-ink-soft,#5b606b);margin-right:4px}
.krw-budget .nums>b{font-size:26px;font-weight:800;line-height:1;letter-spacing:-.02em;font-variant-numeric:tabular-nums;color:var(--kdn-ink,#17181d)}
.krw-budget .of{font-size:13px;color:var(--kdn-muted,#8a8f99)}
.krw-budget .left{margin-left:auto;padding:4px 12px;border-radius:99px;background:color-mix(in srgb,#4f8a6b 12%,transparent);color:#2f6b4c;font-size:13px;font-weight:700}
.krw-budget .left b{font-size:17px;font-variant-numeric:tabular-nums}
.krw-budget.is-near .left{background:color-mix(in srgb,#d97706 14%,transparent);color:#8f4207}
.krw-budget.is-over{border-color:color-mix(in srgb,#dc2626 45%,transparent)}.krw-budget.is-over .nums>b{color:#b42318}.krw-budget.is-over .left{background:#dc2626;color:#fff}
.krw-budget .bar{display:flex;height:10px;border-radius:99px;background:var(--kdn-surface-2,#eeece7);overflow:hidden}
.krw-budget .bar i{display:block;height:100%}.krw-budget .bar i.br{background:repeating-linear-gradient(90deg,#b8b4ab 0 2px,transparent 2px 4px)}
.krw-budget.is-over .bar{box-shadow:inset 0 0 0 2px #dc2626}
.krw-budget .legend{display:flex;flex-wrap:wrap;gap:4px 12px;font-size:12px;color:var(--kdn-ink-soft,#5b606b);font-variant-numeric:tabular-nums}
.krw-budget .legend span{display:inline-flex;align-items:center;gap:5px}.krw-budget .legend i{width:8px;height:8px;border-radius:99px}.krw-budget .legend .muted{color:var(--kdn-muted,#8a8f99)}
.krw-budget.is-compact{padding:8px 12px;box-shadow:none;gap:6px}.krw-budget.is-compact .nums>b{font-size:18px}.krw-budget.is-compact .left b{font-size:14px}.krw-budget.is-compact .left{padding:2px 10px}
.krw-table .cellhd .krw-budget{flex:1;border:0;padding:0;background:transparent}
.krw-part{margin-left:auto;padding:3px 10px;border-radius:99px;background:var(--kdn-surface-2,#f3f2ef);font-size:12px;color:var(--kdn-muted,#8a8f99);font-variant-numeric:tabular-nums;white-space:nowrap}.krw-part b{color:var(--kdn-ink,#17181d)}
.krw-total-hd{display:flex;flex-wrap:wrap;align-items:center;gap:8px 10px;padding-bottom:10px;border-bottom:1px solid var(--kdn-line,#eeece7)}.krw-total-hd>div{flex:1;min-width:160px;display:grid;gap:1px}.krw-total-hd b{font-size:16px;font-weight:800}.krw-total-hd small{font-size:12px;color:var(--kdn-muted,#8a8f99)}
.krw-total-tx{white-space:pre-wrap;min-height:5.5em;padding:4px 2px 0;font-size:15px;line-height:1.9;word-break:keep-all;color:var(--kdn-ink,#17181d)}.krw-total-tx.is-empty{color:var(--kdn-muted,#a3a7b0);font-size:14px}
.krw-copy{display:inline-flex;align-items:center;gap:5px;min-height:34px;padding:0 14px;border-radius:10px;border:0;background:#17181d;color:#fff;font:inherit;font-size:13px;font-weight:700;cursor:pointer}.krw-copy:disabled{opacity:.35;cursor:default}
.krw-acts{display:grid;gap:10px;padding:12px 14px;border-radius:18px;background:var(--kdn-surface,#fff);border:1px solid var(--kdn-line,#e7e5e0)}
.krw-acts .hd{display:flex;flex-wrap:wrap;align-items:center;gap:6px 10px}.krw-acts .hd b{font-size:14.5px;font-weight:800}.krw-acts .hd small{font-size:12px;color:var(--kdn-muted,#8a8f99)}
.krw-acts .list{display:flex;flex-wrap:wrap;gap:6px;align-items:center}
.krw-acts .chip{display:inline-flex;align-items:center;gap:2px;padding:3px 4px 3px 10px;border-radius:99px;background:var(--kdn-surface-2,#f3f2ef);border:1px solid var(--kdn-line,#e2dfd8)}
.krw-acts .chip>i{width:8px;height:8px;border-radius:99px;background:var(--c);margin-right:4px}
.krw-acts .chip input{min-width:4em;border:0;border-bottom:1px dashed transparent;border-radius:0;background:transparent;font:inherit;font-size:13.5px;font-weight:700;color:var(--kdn-ink,#17181d);outline:0;cursor:text;transition:border-color .15s}
.krw-acts .chip input:hover{border-bottom-color:var(--kdn-muted,#8a8f99)}
.krw-acts .chip input:focus{border-bottom-color:transparent;border-radius:6px;background:var(--kdn-surface,#fff);box-shadow:0 0 0 2px var(--kdn-accent,#ea580c);padding:0 4px}
.krw-acts .chip button.ren:hover{color:var(--kdn-ink,#17181d)}
.krw-acts .chip button,.krw-acts .hidden button{display:inline-grid;place-items:center;min-width:26px;height:26px;border:0;border-radius:99px;background:transparent;color:var(--kdn-muted,#8a8f99);font:inherit;cursor:pointer}
.krw-acts .add{display:inline-flex;gap:4px}.krw-acts .add input{min-height:34px;padding:0 12px;border-radius:99px;border:1.5px dashed var(--kdn-line,#d8d5ce);background:transparent;font:inherit;font-size:13px;color:inherit}
.krw-acts .add button{display:inline-flex;align-items:center;gap:3px;min-height:34px;padding:0 14px;border:0;border-radius:99px;background:#17181d;color:#fff;font:inherit;font-size:13px;font-weight:700;cursor:pointer}
.krw-acts .hidden{font-size:12px;color:var(--kdn-muted,#8a8f99)}.krw-acts .hidden button{display:inline-flex;gap:3px;width:auto;padding:0 8px;font-size:12px}
.krw-side-who,.krw-evidence .x span,.krw-memo-choice{display:none}
.krw-side{position:sticky;top:70px;display:grid;gap:10px;align-content:start;max-height:calc(100vh - 90px);overflow:auto;padding:12px;border-radius:20px;background:var(--kdn-surface,#fff);border:1px solid var(--kdn-line,#e7e5e0)}
.krw-side>header{display:flex;align-items:center;gap:6px}.krw-side .x{display:grid;place-items:center;width:32px;height:32px;margin-left:auto;border:0;border-radius:9px;background:var(--kdn-surface-2,#f3f2ef);color:var(--kdn-ink-soft,#5b606b);cursor:pointer}
.krw-side-tabs{display:flex;gap:2px;padding:3px;border-radius:11px;background:var(--kdn-surface-2,#f3f2ef)}
.krw-side-tabs button{display:inline-flex;align-items:center;gap:5px;min-height:32px;padding:0 11px;border:0;border-radius:9px;background:transparent;font:inherit;font-size:13px;font-weight:700;color:var(--kdn-ink-soft,#5b606b);cursor:pointer}
.krw-side-tabs button[aria-pressed="true"]{background:var(--kdn-surface,#fff);color:var(--kdn-ink,#17181d);box-shadow:0 1px 2px rgba(20,24,33,.12)}
.krw-side-tabs em{font-style:normal;padding:0 6px;border-radius:99px;background:#ff7a3d;color:#1b1006;font-size:11px}
.krw-side-note{margin:0;font-size:12px;line-height:1.5;color:var(--kdn-muted,#8a8f99)}.krw-side-empty{margin:6px 4px;font-size:12.5px;color:var(--kdn-muted,#8a8f99)}
.krw-memo{display:grid;gap:8px}.krw-memo textarea{width:100%;min-height:300px;box-sizing:border-box;resize:vertical;padding:12px;border-radius:12px;border:1px solid var(--kdn-line,#dcd9d2);background:#fbfaf7;color:var(--kdn-ink,#17181d);font:inherit;font-size:14px;line-height:1.75}
.krw-put{display:flex;gap:6px}.krw-put select{flex:1;min-width:0;min-height:36px;padding:0 10px;border-radius:10px;border:1px solid var(--kdn-line,#dcd9d2);background:var(--kdn-surface,#fff);font:inherit;font-size:13px;font-weight:700;color:inherit}
.krw-btn.ghost{border-style:dashed}
[data-kd-ui="dark"] .krw-memo textarea{background:var(--kdn-surface-2,#22232a)}
.krw-memo-cats{display:flex;flex-wrap:wrap;gap:4px}
.krw-memo-cats button.all{border-style:dashed}
.krw-mini{display:inline-flex;align-items:center;gap:3px;min-height:26px;padding:0 9px;border-radius:99px;border:1px solid var(--kdn-line,#e2dfd8);background:var(--kdn-surface,#fff);font:inherit;font-size:11.5px;font-weight:700;color:#3d4048;cursor:pointer;white-space:nowrap}
.krw-mini:hover{border-color:#d0612a;color:#c2410c}
.krw-memo-all{display:grid;gap:8px;max-height:560px;overflow:auto}
.krw-memo-all section{display:grid;gap:4px;padding:10px 12px;border-radius:12px;background:#fbfaf7;border:1px solid var(--kdn-line,#e7e5e0)}
[data-kd-ui="dark"] .krw-memo-all section{background:var(--kdn-surface-2,#22232a)}
.krw-memo-all header{display:flex;flex-wrap:wrap;align-items:center;gap:4px}.krw-memo-all header b{flex:1;font-size:13px;font-weight:800}
.krw-memo-all p{margin:0;white-space:pre-wrap;font-size:13px;line-height:1.65;color:var(--kdn-ink,#17181d)}
.krw-ai-notes{display:flex;flex-wrap:wrap;align-items:center;gap:4px 10px;padding:8px 10px;border-radius:10px;background:var(--kdn-surface-2,#f6f5f3);font-size:12.5px}
.krw-ai-notes span{width:100%;font-weight:800}.krw-ai-notes label{display:inline-flex;align-items:center;gap:4px;font-weight:600;cursor:pointer}.krw-ai-notes em{font-style:normal;color:var(--kdn-muted,#8a8f99)}
.krw-ai-load{display:flex;gap:6px}.krw-ai-load select{flex:1;min-width:0;min-height:36px;padding:0 10px;border-radius:10px;border:1px solid var(--kdn-line,#dcd9d2);background:var(--kdn-surface,#fff);font:inherit;font-size:13px;font-weight:700;color:inherit}
.krw-memo-cats button{position:relative;min-height:30px;padding:0 11px;border-radius:99px;border:1px solid var(--kdn-line,#e2dfd8);background:var(--kdn-surface,#fff);font:inherit;font-size:12.5px;font-weight:700;color:#3d4048;cursor:pointer}
.krw-memo-cats button[aria-pressed="true"]{background:#17181d;border-color:#17181d;color:#fff}
.krw-memo-cats button i{position:absolute;top:3px;right:4px;width:6px;height:6px;border-radius:99px;background:#d0612a}
.krw-side-tabs button{padding:0 9px}
.krw-ai{display:grid;gap:10px}
.krw-ai-head{display:flex;align-items:center;gap:8px}.krw-ai-head .krw-ai-target{flex:1;min-width:0}
.krw-ai-budget{flex:none;display:inline-flex;align-items:baseline;gap:3px;padding:5px 10px;border-radius:99px;background:color-mix(in srgb,#4f8a6b 12%,var(--kdn-surface,#fff));color:#2f6b4f;font-size:13.5px;font-weight:800;font-variant-numeric:tabular-nums}.krw-ai-budget small{font-size:10.5px;font-weight:700;opacity:.8}
.krw-ai-target{display:flex;align-items:center;gap:6px;font-size:12.5px;font-weight:700;color:var(--kdn-ink-soft,#5b606b);white-space:nowrap}
.krw-ai-target select{flex:1;min-width:0;min-height:34px;padding:0 10px;border-radius:10px;border:1px solid var(--kdn-line,#dcd9d2);background:var(--kdn-surface,#fff);font:inherit;font-size:13px;font-weight:700;color:inherit}
.krw-ai-target span{width:100%;font-weight:600}.krw-ai-target b{color:var(--kdn-ink,#17181d)}
.krw-ai-steps{display:flex;gap:2px;padding:3px;border-radius:11px;background:var(--kdn-surface-2,#f3f2ef)}
.krw-ai-steps button{flex:1;display:inline-flex;align-items:center;justify-content:center;gap:4px;min-width:0;min-height:32px;padding:0 4px;border:0;border-radius:9px;background:transparent;font:inherit;font-size:12.5px;font-weight:700;color:#3d4048;cursor:pointer;white-space:nowrap}
.krw-ai-steps button i{display:grid;place-items:center;flex:none;width:16px;height:16px;border-radius:99px;background:var(--kdn-line,#dcd9d2);font-style:normal;font-size:10px;font-weight:800;color:#3d4048}.krw-ai-steps button[aria-selected="true"] i{background:#ff7a3d;color:#fff}
.krw-ai-steps button[aria-selected="true"]{background:#17181d;color:#fff}
.krw-ai-body{display:grid;gap:8px}
.krw-ai-chk{display:flex;align-items:center;gap:6px;font-size:12.5px;font-weight:600}
.krw-ai-lead{margin:0;font-size:12.5px;line-height:1.55;color:var(--kdn-ink-soft,#5b606b)}.krw-ai-lead b{color:var(--kdn-ink,#17181d)}
.krw-ai-notes{padding:8px 10px;border-radius:10px;background:var(--kdn-surface-2,#f3f4f6);font-size:12.5px;line-height:1.55;color:var(--kdn-ink-soft,#4b5563)}.krw-ai-notes b{display:block;margin-bottom:3px;font-size:12px;color:var(--kdn-ink,#111827)}.krw-ai-notes p{margin:0;white-space:pre-wrap}
.krw-ai-warn{margin:0;padding:8px 10px;border-radius:10px;font-size:12.5px;line-height:1.55;background:color-mix(in srgb,#d97706 12%,transparent);color:#92400e}.krw-ai-warn b{color:inherit}
.krw-focus{display:grid;grid-template-columns:repeat(3,minmax(0,1fr)) auto;gap:4px;padding:4px;border-radius:14px;background:var(--kdn-surface,#fff);border:1px solid var(--kdn-line,#e7e5e0)}
.krw-focus button{position:relative;display:grid;justify-items:start;gap:1px;min-width:0;padding:8px 12px;border:0;border-radius:10px;background:transparent;font:inherit;color:var(--kdn-ink-soft,#5b606b);text-align:left;cursor:pointer}
.krw-focus button>.krw-dot{position:absolute;top:8px;right:10px}
.krw-focus button::before{content:"";position:absolute;left:0;top:10px;bottom:10px;width:3px;border-radius:9px;background:var(--c);opacity:.35}
.krw-focus button:hover{background:var(--kdn-surface-2,#f6f5f3)}.krw-focus button[aria-selected="true"]{background:color-mix(in srgb,var(--c) 11%,var(--kdn-surface,#fff));color:var(--kdn-ink,#17181d)}.krw-focus button[aria-selected="true"]::before{opacity:1}
.krw-focus b{font-size:14px;font-weight:800;white-space:nowrap}.krw-focus small{font-size:11.5px;font-weight:700;color:var(--kdn-muted,#8a8f99);font-variant-numeric:tabular-nums}.krw-focus small.on{color:#15803d}.krw-focus small.over{color:#dc2626}
.krw-focus em{position:absolute;top:6px;right:8px;padding:1px 6px;border-radius:99px;background:color-mix(in srgb,#7c3aed 14%,transparent);color:#6d28d9;font-style:normal;font-size:10.5px;font-weight:800}
.krw-focus button:last-child{justify-items:center;align-content:center}
@media (max-width:760px){.krw-focus{grid-template-columns:repeat(2,minmax(0,1fr))}}
.krw-cnt{display:inline-grid;place-items:center;min-width:18px;height:18px;padding:0 5px;border-radius:99px;background:#f59e0b;color:#fff;font-style:normal;font-size:11px;font-weight:800}
.krw-evdot{flex:none;display:inline-grid;place-items:center;min-width:16px;height:16px;padding:0 4px;border-radius:99px;background:color-mix(in srgb,#7c3aed 14%,transparent);color:#6d28d9;font-size:10.5px;font-weight:800}
.krw-evbox{display:grid;gap:6px;margin:0;padding:10px 12px;border-radius:14px;border:1px solid color-mix(in srgb,#7c3aed 22%,var(--kdn-line,#e7e5e0));background:color-mix(in srgb,#7c3aed 4%,var(--kdn-surface,#fff))}
.krw-evbox .hd{display:flex;align-items:center;gap:6px;color:#6d28d9;font-size:13px}.krw-evbox .hd b{font-weight:800}.krw-evbox .hd span{margin-left:auto;font-size:12px}.krw-evbox .hd em{font-style:normal;font-weight:800;color:#b45309}.krw-evbox .hd i{display:inline-flex;align-items:center;gap:3px;font-style:normal;font-weight:700;color:#15803d}
.krw-evbox ul{display:grid;gap:4px;margin:0;padding:0;list-style:none}
.krw-evbox li{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:start;gap:10px;padding:9px 12px;border-radius:10px;background:var(--kdn-surface,#fff);border:1px solid var(--kdn-line,#ece9e3)}
.krw-evbox li.is-in{border-color:color-mix(in srgb,#16a34a 35%,transparent);background:color-mix(in srgb,#16a34a 4%,var(--kdn-surface,#fff))}.krw-evbox li.is-out{opacity:.62}
.krw-evbox .hd .krw-mini{margin-left:6px}
.krw-evbox .body{display:grid;gap:3px;min-width:0}.krw-evbox .ttl{display:flex;flex-wrap:wrap;align-items:baseline;gap:6px;padding:0;border:0;background:transparent;font:inherit;color:inherit;text-align:left;cursor:pointer}.krw-evbox .ttl b{font-size:13.5px}.krw-evbox .ttl small{font-size:11.5px;color:var(--kdn-muted,#8a8f99)}
.krw-evbox .body p{margin:0;font-size:12.5px;line-height:1.6;color:var(--kdn-ink-soft,#5b606b);display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}.krw-evbox .body p.is-open{display:block}
.krw-evbox .act{display:flex;flex-wrap:wrap;align-items:center;justify-content:flex-end;gap:4px;max-width:200px}
.krw-evbox .act button{display:inline-flex;align-items:center;gap:3px;min-height:28px;padding:0 10px;border-radius:8px;border:1px solid var(--kdn-line,#dcd9d2);background:var(--kdn-surface,#fff);font:inherit;font-size:12px;font-weight:700;color:var(--kdn-ink-soft,#5b606b);cursor:pointer;white-space:nowrap}
.krw-evbox .act .go{border-color:transparent;background:#7c3aed;color:#fff}.krw-evbox .act .go:hover{background:#6d28d9}.krw-evbox .act .undo{border:0;background:transparent;text-decoration:underline;padding:0 4px}
.krw-evbox .act .tag{display:inline-flex;align-items:center;gap:3px;padding:3px 9px;border-radius:99px;font-size:12px;font-weight:800}.krw-evbox .act .tag.is-in{background:#dcfce7;color:#15803d}.krw-evbox .act .tag.is-out{background:#ececec;color:#6b7280}
.krw-evbox .act .warn{font-size:11px;color:#b45309}
.krw-evf{width:min(640px,100%);max-height:calc(100vh - 32px);overflow:auto}.krw-evf h4{margin:4px 0 0;font-size:14px}.krw-evf .none{margin:0;font-size:13px;color:var(--kdn-muted,#8a8f99)}
.krw-evf-files{display:grid;gap:4px;margin:0;padding:0;list-style:none}.krw-evf-files li{display:flex;align-items:center;gap:8px;padding:8px 10px;border-radius:10px;border:1px solid var(--kdn-line,#e7e5e0)}.krw-evf-files span{flex:1;display:grid;min-width:0}.krw-evf-files b{font-size:13px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.krw-evf-files small{font-size:11.5px;color:var(--kdn-muted,#8a8f99)}.krw-evf-files button{display:grid;place-items:center;width:28px;height:28px;border:0;border-radius:8px;background:var(--kdn-surface-2,#f3f2ef);color:inherit;cursor:pointer}
.krw-modal-box.krw-neis{width:min(820px,100%);max-height:calc(100vh - 32px);overflow:auto}
.krw-neis .up{display:flex;align-items:center;gap:10px}.krw-neis .up small{font-size:12px;color:var(--kdn-muted,#8a8f99)}
.krw-neis .sum{display:flex;flex-wrap:wrap;gap:6px}.krw-neis .sum span{padding:3px 10px;border-radius:99px;background:var(--kdn-surface-2,#f3f2ef);font-size:12.5px;font-weight:700}.krw-neis .sum .is-diff{background:#fef3c7;color:#92400e}.krw-neis .sum .is-new{background:#dbeafe;color:#1d4ed8}.krw-neis .sum .is-same{background:#dcfce7;color:#15803d}.krw-neis .sum .is-empty,.krw-neis .sum .is-none{background:#f3f4f6;color:#6b7280}
.krw-neis-tbl{width:100%;border-collapse:collapse;font-size:13px}.krw-neis-tbl th,.krw-neis-tbl td{padding:7px 8px;border-bottom:1px solid var(--kdn-line,#efede8);text-align:center}.krw-neis-tbl th{font-size:12px;color:var(--kdn-muted,#8a8f99)}
.krw-neis-tbl td.ck{width:30px}.krw-neis-tbl td.ck input{width:16px;height:16px;accent-color:#ea580c}.krw-neis-tbl td.who{text-align:left}.krw-neis-tbl td.who button{border:0;background:transparent;font:inherit;font-weight:700;color:inherit;cursor:pointer;text-decoration:underline;text-underline-offset:3px}
.krw-neis-tbl td.b{font-variant-numeric:tabular-nums}.krw-neis-tbl td.b.over{color:#dc2626;font-weight:800}
.krw-neis-tbl .tag{padding:2px 8px;border-radius:99px;font-size:11.5px;font-weight:800;background:#f3f4f6;color:#6b7280}.krw-neis-tbl .tag.is-diff{background:#fef3c7;color:#92400e}.krw-neis-tbl .tag.is-new{background:#dbeafe;color:#1d4ed8}
.krw-neis-tbl tr.detail td{background:var(--kdn-surface-2,#f8f7f4);text-align:left}.krw-neis-tbl tr.detail td>div{display:grid;gap:2px;margin-bottom:6px}.krw-neis-tbl tr.detail small{font-weight:800;color:var(--kdn-muted,#8a8f99)}.krw-neis-tbl tr.detail p{margin:0;white-space:pre-wrap;line-height:1.6}
.krw-reflup{max-height:calc(100vh - 40px);overflow:auto}.krw-reflup>header{display:flex;align-items:baseline;gap:8px}.krw-reflup>header b{font-size:17px}.krw-reflup>header small{font-size:12.5px;color:var(--kdn-muted,#8a8f99)}.krw-reflup>header .x{margin-left:auto;border:0;background:transparent;cursor:pointer;color:inherit}
.krw-reflup .row{display:flex;align-items:center;gap:10px;flex-wrap:wrap}.krw-reflup .fn{font-size:13px;font-weight:700}
.krw-reflup .fld{display:grid;grid-template-columns:96px 1fr;align-items:center;gap:8px;font-size:13.5px}.krw-reflup .fld span{font-weight:800;color:var(--kdn-ink-soft,#3f4652)}.krw-reflup .fld input,.krw-reflup .fld select{min-height:38px;padding:0 10px;border-radius:10px;border:1px solid var(--kdn-line,#e2e0da);background:var(--kdn-surface,#fff);color:inherit;font:inherit}
.krw-reflup .qs{padding:10px 12px;border-radius:12px;background:var(--kdn-surface-2,#f6f5f2)}.krw-reflup .qs small,.krw-reflup .srcs>small{font-size:12px;font-weight:800;color:var(--kdn-muted,#8a8f99)}.krw-reflup .qs ol{margin:4px 0 0;padding-left:20px;font-size:13.5px;line-height:1.6}
.krw-reflup .chk{display:flex;align-items:center;gap:8px;font-size:13.5px;font-weight:700}.krw-reflup .chk input{width:16px;height:16px;accent-color:#ea580c}
.krw-reflup .sum{padding:10px 12px;border-radius:12px;background:color-mix(in srgb,#ea580c 8%,var(--kdn-surface,#fff));font-size:14px}.krw-reflup .sum b{font-size:16px;color:#c2410c}.krw-reflup .sum small{display:block;margin-top:2px;font-size:12px;color:var(--kdn-muted,#8a8f99)}
.krw-reflup .warn{margin:0;font-size:12.5px;font-weight:700;color:#b45309}
.krw-reflup .srcs{display:grid;gap:6px}.krw-reflup .src{display:flex;align-items:center;gap:8px;padding:8px 10px;border-radius:10px;border:1px solid var(--kdn-line,#e7e5e0);font-size:13px}.krw-reflup .src span{color:var(--kdn-muted,#8a8f99)}.krw-reflup .src .krw-mini{margin-left:auto}
.krw-reflup footer{display:flex;justify-content:flex-end;gap:8px}
.krw-refl-bar.wrap{flex-wrap:wrap}
.krw-neis .same{margin:0;font-size:12px;color:var(--kdn-muted,#8a8f99)}
.krw-modal-box.krw-sjx{width:min(640px,100%);max-height:calc(100vh - 32px);overflow:auto}.krw-sjx section{display:grid;gap:8px;padding-top:10px;border-top:1px solid var(--kdn-line,#efede8)}.krw-sjx h4{margin:0;font-size:14.5px}
.krw-sjx .row{display:flex;flex-wrap:wrap;align-items:center;gap:10px}.krw-sjx .cols{display:grid;gap:4px;margin:0;padding:0;list-style:none}.krw-sjx .cols li{display:flex;align-items:center;gap:10px;padding:7px 10px;border-radius:10px;background:var(--kdn-surface-2,#f6f5f3);font-size:13px}.krw-sjx .cols li.off{opacity:.55}.krw-sjx .cols label{display:flex;align-items:center;gap:6px;flex:1;min-width:0}.krw-sjx .cols span{font-size:12px;color:var(--kdn-muted,#8a8f99)}
.krw-sjx .sum{font-weight:700;color:var(--kdn-ink,#17181d)!important}
.krw-hope{display:flex;align-items:center;gap:8px;padding:6px 8px 6px 12px;border-radius:14px;background:var(--kdn-surface,#fff);border:1px solid var(--kdn-line,#e7e5e0)}.krw-hope span{flex:none;font-size:12.5px;font-weight:800;color:#15803d}.krw-hope input{flex:1;min-width:0;min-height:30px;border:0;outline:0;background:transparent;font:inherit;font-size:13.5px;color:var(--kdn-ink,#17181d)}
.krw-okbtn{flex:none;margin-left:auto;padding:2px 9px;border-radius:99px;border:1px solid var(--kdn-line,#dcd9d2);background:var(--kdn-surface,#fff);font:inherit;font-size:11.5px;font-weight:800;color:#15803d;cursor:pointer;white-space:nowrap}.krw-okbtn:hover{background:#ecfdf3}.krw-okbtn.undo{color:var(--kdn-muted,#8a8f99)}
.krw-issues.is-ok li{background:color-mix(in srgb,#16a34a 7%,var(--kdn-surface,#fff));border-color:color-mix(in srgb,#16a34a 25%,transparent)}.krw-issues.is-ok li b{background:#16a34a;color:#fff}.krw-issues.is-ok li code{text-decoration:none;color:#15803d}
.krw-clear{width:min(560px,100%)}.krw-clear .row{display:grid;grid-template-columns:64px minmax(0,1fr);align-items:start;gap:10px;padding:8px 0;border-top:1px solid var(--kdn-line,#efede8)}.krw-clear .k{padding-top:5px;font-size:12.5px;font-weight:800;color:var(--kdn-muted,#8a8f99)}.krw-clear .v{display:flex;flex-wrap:wrap;gap:6px}
.krw-clear .chip{display:inline-flex;align-items:center;gap:5px;min-height:30px;padding:0 11px 0 8px;border-radius:99px;border:1px solid var(--kdn-line,#dcd9d2);font-size:13px;font-weight:700;cursor:pointer}.krw-clear .chip input{margin:0;accent-color:#dc2626}.krw-clear .chip.on{border-color:#fca5a5;background:#fef2f2;color:#b91c1c}.krw-clear .chip em{font-style:normal;font-size:11px;color:var(--kdn-muted,#8a8f99)}
.krw-btn.danger{border-color:transparent;background:#dc2626;color:#fff}.krw-btn.danger:disabled{opacity:.4}
.krw-gdseg{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px;padding:5px;border-radius:16px;background:var(--kdn-surface,#fff);border:1px solid var(--kdn-line,#e7e5e0)}
.krw-gdseg button{display:flex;align-items:center;gap:10px;min-width:0;padding:10px 14px;border:0;border-radius:12px;background:transparent;font:inherit;color:var(--kdn-ink-soft,#5b606b);text-align:left;cursor:pointer}.krw-gdseg button span{display:grid;min-width:0}.krw-gdseg b{font-size:14px;font-weight:800}.krw-gdseg small{font-size:12px;color:var(--kdn-muted,#8a8f99);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.krw-gdseg button[aria-selected="true"]{background:#17181d;color:#fff}.krw-gdseg button[aria-selected="true"] small{color:rgba(255,255,255,.7)}
@media (max-width:1560px){.krw-bar .sec .lb{display:none}.krw-bar .sec,.krw-bar .krw-menu>button.sec{padding:0 10px}.krw-progress i{width:60px}}
/* 화면 폭이 아니라 도구 줄이 놓인 칸의 폭으로 줄여요(옆 메뉴가 있으면 화면은 넓어도 칸은 좁아서 두 줄이 됐어요) */
:has(> .krw-bar){container-type:inline-size}
@container (max-width:1480px){.krw-bar .sec .lb{display:none}.krw-bar .sec,.krw-bar .krw-menu>button.sec{padding:0 10px}.krw-bar .krw-progress i{width:60px}}
@container (max-width:1180px){.krw-bar .krw-progress i{display:none}.krw-bar{gap:6px}.krw-bar .krw-save .lb,.krw-bar .krw-btn .lb{display:none}}
.krw-bar .sec{gap:6px}
.krw-gdseg.is-flat{display:grid!important;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:6px}
.krw-menus{display:inline-flex;gap:8px}.krw-menus .krw-menu-pop{min-width:200px;gap:2px;padding:8px}.krw-menu-pop .one{display:flex;align-items:center;gap:8px;width:100%;min-height:36px;padding:0 12px;border:0;border-radius:8px;background:transparent;font:inherit;font-size:14px;font-weight:600;color:inherit;text-align:left;cursor:pointer}.krw-menu-pop .one:hover{background:var(--kdn-surface-2,#f4f3ef)}
.krw-refl-up{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-top:10px}.krw-refl-up small{font-size:13px;color:var(--kdn-ink-soft,#5b606b)}
.krw-bar .krw-btn.ico{padding:0 10px}.krw-bar .krw-btn.ico .lb{display:none}
.krw-evadmin-note{margin:0;padding:10px 14px;border-radius:14px;background:color-mix(in srgb,#7c3aed 6%,var(--kdn-surface,#fff));font-size:13px;line-height:1.6;color:var(--kdn-ink-soft,#5b606b)}
.krw-evadmin .krw-card{display:grid;gap:8px;padding:14px 16px;border-radius:18px;background:var(--kdn-surface,#fff);border:1px solid var(--kdn-line,#e7e5e0)}.krw-evadmin h4{margin:0;font-size:15px}.krw-evadmin h4 small{margin-left:8px;font-size:12px;font-weight:600;color:var(--kdn-muted,#8a8f99)}.krw-evadmin .none{margin:0;font-size:13px;color:var(--kdn-muted,#8a8f99)}
.krw-evf-tbl.is-wide td.is-left{color:#b45309;font-weight:800;background:color-mix(in srgb,#f59e0b 8%,transparent)}.krw-evf-tbl.is-wide td.is-done{color:#15803d;font-weight:700}.krw-evf-tbl.is-wide td.na{color:var(--kdn-line,#d6d3cc)}.krw-evf-tbl.is-wide th{white-space:nowrap;font-size:12px}
.krw-modal-box.krw-evf{width:min(760px,100%)}
.krw-evgrid{max-height:min(60vh,520px);overflow:auto;border:1px solid var(--kdn-line,#e7e5e0);border-radius:12px}.krw-evgrid table{width:100%;border-collapse:collapse;font-size:12.5px}
.krw-evgrid th,.krw-evgrid td{padding:6px 8px;border-bottom:1px solid var(--kdn-line,#efede8);text-align:center;white-space:nowrap}.krw-evgrid thead th{position:sticky;top:0;z-index:1;background:var(--kdn-surface,#fff);vertical-align:bottom}
.krw-evgrid thead th b{display:block;max-width:96px;margin:3px auto 0;overflow:hidden;text-overflow:ellipsis;font-size:12px}.krw-evgrid th.nm{position:sticky;left:0;background:var(--kdn-surface,#fff);text-align:left;font-weight:700}.krw-evgrid th.nm button{border:0;background:transparent;font:inherit;color:inherit;cursor:pointer;text-decoration:underline;text-underline-offset:3px}
.krw-evgrid td.is-in{color:#15803d;font-weight:800}.krw-evgrid td.is-out{color:#8a8f99}.krw-evgrid td.is-left{color:#b45309;background:color-mix(in srgb,#f59e0b 9%,transparent)}.krw-evgrid td.left{font-weight:800;color:#b45309}.krw-evgrid tr.has-left th.nm{color:#b45309}
.krw-evgrid .legend{margin:0;padding:8px 10px;font-size:12px;color:var(--kdn-muted,#8a8f99)}
.krw-evstrip{display:flex;flex-wrap:wrap;align-items:center;gap:5px;padding:8px 12px;border-radius:14px;background:color-mix(in srgb,#7c3aed 5%,var(--kdn-surface,#fff));border:1px solid color-mix(in srgb,#7c3aed 18%,var(--kdn-line,#e7e5e0))}
.krw-evstrip .lb{display:inline-flex;align-items:center;gap:4px;margin-right:2px;font-size:12.5px;font-weight:800;color:#6d28d9}
.krw-evstrip .chip{display:inline-flex;align-items:center;gap:5px;min-height:26px;padding:0 9px 0 4px;border-radius:99px;border:1px solid var(--kdn-line,#e2dfd8);background:var(--kdn-surface,#fff);font:inherit;font-size:12px;font-weight:700;color:var(--kdn-ink,#17181d);cursor:pointer}
.krw-evstrip .chip .a{padding:1px 6px;border-radius:99px;font-style:normal;font-size:10.5px;background:color-mix(in srgb,#2563eb 10%,transparent);color:#1d4ed8}.krw-evstrip .chip .a.is-career{background:color-mix(in srgb,#16a34a 12%,transparent);color:#15803d}
.krw-evstrip .chip em{font-style:normal;font-size:11px}.krw-evstrip .chip.is-in em{color:#15803d}.krw-evstrip .chip.is-out{opacity:.6}.krw-evstrip .chip.is-left{border-color:color-mix(in srgb,#f59e0b 45%,transparent)}.krw-evstrip .chip.is-left em{color:#b45309}
.krw-evf-fix{margin:0;font-size:12.5px;color:var(--kdn-muted,#8a8f99)}.krw-evf-fix .krw-linkbtn{font-size:12.5px}
.krw-evf-tbl td.ck,.krw-evf-tbl th.ck{width:30px;text-align:center}.krw-evf-tbl th.ck+th,.krw-evf-tbl td.ck+td{text-align:left}.krw-evf-tbl td.ck input{width:16px;height:16px;accent-color:#7c3aed}
.krw-evf-tbl{width:100%;border-collapse:collapse;font-size:13px}.krw-evf-tbl th,.krw-evf-tbl td{padding:7px 8px;border-bottom:1px solid var(--kdn-line,#ece9e3);text-align:center}.krw-evf-tbl td:first-child,.krw-evf-tbl th:first-child{text-align:left}.krw-evf-tbl td b{display:block}.krw-evf-tbl td small{font-size:11.5px;color:var(--kdn-muted,#8a8f99)}.krw-evf-tbl tr.is-left td:last-child{color:#b45309;font-weight:800}
.krw-ai-sum{display:grid;gap:8px;padding:12px 14px;border-radius:14px;border:2px solid color-mix(in srgb,#ff7a3d 55%,transparent);background:color-mix(in srgb,#ff7a3d 6%,var(--kdn-surface,#fff));box-shadow:0 4px 14px rgba(255,122,61,.12)}
.krw-ai-sum .hd{display:flex;flex-wrap:wrap;align-items:center;gap:6px;color:#c2410c}.krw-ai-sum .hd b{font-size:14px;font-weight:800}.krw-ai-sum .hd span{font-size:12px;font-weight:600;color:var(--kdn-ink-soft,#5b606b)}
.krw-ai-sum .chips{display:flex;flex-wrap:wrap;gap:4px}.krw-ai-sum .chips i{padding:3px 9px;border-radius:99px;background:var(--kdn-surface,#fff);border:1px solid color-mix(in srgb,#ff7a3d 35%,transparent);font-style:normal;font-size:12px;font-weight:700;color:#9a3412}.krw-ai-sum .chips em{font-style:normal;font-size:12px;color:var(--kdn-muted,#8a8f99)}
.krw-ai-sum .krw-btn{justify-content:center;min-height:36px}
.krw-ai-sum.is-empty{animation:krwPulse 1.6s ease-in-out 3}.krw-ai-sum.is-empty .hd span{color:#b45309;font-weight:800}
@keyframes krwPulse{0%,100%{box-shadow:0 4px 14px rgba(255,122,61,.12)}50%{box-shadow:0 0 0 6px rgba(255,122,61,.22)}}
@media (prefers-reduced-motion:reduce){.krw-ai-sum.is-empty{animation:none}}
.krw-pick{width:min(560px,100%);max-height:calc(100vh - 32px);grid-template-rows:auto auto minmax(0,1fr) auto}
.krw-pick-body{display:grid;gap:14px;overflow:auto;padding-right:2px}
.krw-pick-body section{display:grid;gap:6px}.krw-pick-body h4{margin:0;font-size:14px;font-weight:800}.krw-pick-body h4 small{margin-left:6px;font-size:12px;font-weight:600;color:var(--kdn-muted,#8a8f99)}
.krw-pick-body .opt{display:flex;align-items:flex-start;gap:10px;padding:10px 12px;border-radius:12px;border:1px solid var(--kdn-line,#e7e5e0);cursor:pointer}.krw-pick-body .opt:has(input:checked){border-color:color-mix(in srgb,#ff7a3d 50%,transparent);background:color-mix(in srgb,#ff7a3d 6%,var(--kdn-surface,#fff))}
.krw-pick-body .opt input{flex:none;margin:2px 0 0;width:16px;height:16px;accent-color:#ff7a3d}.krw-pick-body .opt span{display:grid;gap:3px;min-width:0}.krw-pick-body .opt b{font-size:14px;font-weight:700}.krw-pick-body .opt em{font-style:normal;font-size:12.5px;line-height:1.5;color:var(--kdn-ink-soft,#5b606b);overflow-wrap:anywhere}
.krw-pick-body .opt .krw-actname{display:flex;flex-wrap:wrap;align-items:center;gap:4px 8px;margin-top:4px;font-size:12px;font-weight:700;color:var(--kdn-ink-soft,#5b606b);cursor:default}.krw-pick-body .opt .krw-actname input{flex:1 1 180px;width:auto;height:30px;margin:0;padding:0 10px;border-radius:8px;border:1px solid var(--kdn-line,#e2dfd8);background:var(--kdn-surface,#fff);color:var(--kdn-ink,#17181d);font:inherit;font-weight:600;accent-color:auto}.krw-pick-body .opt .krw-actname small{font-weight:500;color:var(--kdn-muted,#8a8f99)}
.krw-fill{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px}.krw-fill button{display:grid;gap:2px;padding:9px 10px;border-radius:12px;border:1px solid var(--kdn-line,#e7e5e0);background:var(--kdn-surface,#fff);color:var(--kdn-ink,#17181d);text-align:left;cursor:pointer;font:inherit}.krw-fill button b{font-size:14px;font-weight:800}.krw-fill button small{font-size:11.5px;color:var(--kdn-muted,#8a8f99)}.krw-fill button.on{border-color:#ff7a3d;background:color-mix(in srgb,#ff7a3d 8%,var(--kdn-surface,#fff));box-shadow:inset 0 0 0 1px #ff7a3d}
.krw-pick-body .none{margin:0;font-size:13px;color:var(--kdn-muted,#8a8f99)}
.krw-refl{display:grid;gap:10px}
.krw-pick h4 .auto{display:inline-flex;align-items:center;gap:5px;margin-left:10px;font-size:12px;font-weight:700;color:#c2410c}.krw-pick h4 .auto input{width:14px;height:14px;accent-color:#ea580c}
.krw-ai-go .krw-btn.next{border-color:#fdba74;color:#c2410c}.krw-ai-lead .nextlink{margin-left:8px;font-weight:800;color:#c2410c}
.krw-refl-seg{display:flex;gap:2px;padding:3px;border-radius:11px;background:var(--kdn-surface-2,#f3f2ef)}.krw-refl-seg button{flex:1;display:inline-flex;align-items:center;justify-content:center;gap:5px;min-height:30px;border:0;border-radius:8px;background:transparent;font:inherit;font-size:12.5px;font-weight:700;color:#3d4048;cursor:pointer}.krw-refl-seg button em{font-style:normal;font-size:11px;color:var(--kdn-muted,#8a8f99)}.krw-refl-seg button[aria-selected="true"]{background:#17181d;color:#fff}.krw-refl-seg button[aria-selected="true"] em{color:#ffb089}
button.krw-refl-tag{border:0;font-family:inherit;cursor:pointer}button.krw-refl-tag:disabled{cursor:default}.krw-refl-bar{display:flex;gap:6px}.krw-refl-bar select{min-height:34px;padding:0 8px;border-radius:10px;border:1px solid var(--kdn-line,#dcd9d2);background:var(--kdn-surface,#fff);font:inherit;font-size:12.5px;font-weight:700;color:inherit}.krw-refl-bar .krw-btn{flex:1;min-height:34px;justify-content:center;font-size:12.5px}
.krw-refl article{display:grid;gap:6px;padding:10px 12px;border-radius:12px;border:1px solid var(--kdn-line,#e7e5e0)}.krw-refl header{display:flex;align-items:center;gap:6px}.krw-refl header b{font-size:13.5px}.krw-refl header small{font-size:12px;color:var(--kdn-muted,#8a8f99)}
.krw-refl-tag{margin-left:auto;padding:2px 8px;border-radius:99px;font-size:11px;font-weight:800;background:color-mix(in srgb,#2563eb 10%,transparent);color:#1d4ed8}.krw-refl-tag.is-career{background:color-mix(in srgb,#16a34a 12%,transparent);color:#15803d}
.krw-refl article p{margin:0;font-size:13px;line-height:1.65;white-space:pre-wrap;color:var(--kdn-ink,#17181d)}.krw-refl .acts{display:flex;flex-wrap:wrap;gap:4px}
.krw-ai-inc{display:grid;border-radius:12px;border:1px solid var(--kdn-line,#e7e5e0);overflow:hidden}
.krw-ai-inc .hd{padding:7px 10px;background:var(--kdn-surface-2,#f6f5f3);font-size:12px;font-weight:800;color:var(--kdn-ink-soft,#5b606b)}
.krw-ai-inc .row{display:grid;grid-template-columns:62px minmax(0,1fr);align-items:center;gap:8px;padding:6px 10px;border-top:1px solid var(--kdn-line,#efede8)}
.krw-ai-inc .krw-linkbtn{font-size:12px}.krw-ai-inc .k{font-size:12px;font-weight:700;color:var(--kdn-muted,#8a8f99)}.krw-ai-inc .v{display:flex;flex-wrap:wrap;align-items:center;gap:4px 6px;min-width:0}.krw-ai-inc em{font-style:normal;font-size:12px;color:var(--kdn-muted,#8a8f99)}
.krw-ai-inc .chip{display:inline-flex;align-items:center;gap:4px;max-width:100%;min-height:26px;padding:0 9px 0 6px;border-radius:99px;border:1px solid var(--kdn-line,#dcd9d2);background:var(--kdn-surface,#fff);font-size:12px;font-weight:700;color:var(--kdn-ink-soft,#5b606b);cursor:pointer;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.krw-ai-inc .chip input{margin:0;width:13px;height:13px;accent-color:#ff7a3d}.krw-ai-inc .chip.on{border-color:color-mix(in srgb,#ff7a3d 45%,transparent);background:color-mix(in srgb,#ff7a3d 9%,var(--kdn-surface,#fff));color:#b4441a}
.krw-ai-preview{border-radius:12px;border:1px solid var(--kdn-line,#e7e5e0)}.krw-ai-preview summary{padding:8px 10px;font-size:12.5px;font-weight:700;cursor:pointer;color:var(--kdn-ink-soft,#5b606b)}.krw-ai-preview summary small{margin-left:4px;font-weight:600;color:var(--kdn-muted,#8a8f99)}.krw-ai-preview .krw-ai-prompt{border:0;border-top:1px solid var(--kdn-line,#e7e5e0);border-radius:0 0 12px 12px}
.krw-ai-prompt{margin:0;max-height:240px;overflow:auto;padding:10px 12px;border-radius:12px;background:var(--kdn-surface-2,#f6f5f3);border:1px solid var(--kdn-line,#e7e5e0);font:inherit;font-size:12px;line-height:1.6;white-space:pre-wrap;color:#3d4048}
.krw-ai-body textarea{min-height:180px;padding:10px 12px;border-radius:12px;border:1px solid var(--kdn-line,#dcd9d2);background:var(--kdn-surface,#fff);font:inherit;font-size:13.5px;line-height:1.7;resize:vertical;color:inherit}
.krw-ai-meter{display:flex;flex-wrap:wrap;align-items:center;gap:6px;font-size:12.5px;font-weight:700}
.krw-ai-acts{display:flex;flex-wrap:wrap;gap:6px}
.krw-ai-go{position:sticky;bottom:-12px;z-index:2;display:grid;grid-template-columns:minmax(0,1fr);gap:6px;margin:0 -12px;padding:8px 12px 12px;background:linear-gradient(to bottom,transparent,var(--kdn-surface,#fff) 30%)}.krw-ai-go .krw-btn{justify-content:center;min-width:0}
.krw-ai-tip{margin:0;font-size:11.5px;line-height:1.55;color:var(--kdn-muted,#8a8f99)}
.krw-trim{list-style:none;margin:0;padding:0;display:grid;gap:4px;max-height:320px;overflow:auto}
.krw-trim li{display:flex;align-items:flex-start;gap:6px;padding:6px 8px;border-radius:10px;background:var(--kdn-surface-2,#f6f5f3);font-size:13px;line-height:1.55}
.krw-trim li label{flex:1;display:flex;gap:6px;cursor:pointer}.krw-trim li em{font-style:normal;font-size:11.5px;color:var(--kdn-muted,#8a8f99);font-variant-numeric:tabular-nums;white-space:nowrap}
.krw-trim li.is-off{opacity:.45;text-decoration:line-through}
.krw-dup{width:min(720px,100%);max-height:calc(100vh - 40px);overflow:auto}
.krw-dup ul{list-style:none;margin:0;padding:0;display:grid;gap:8px}
.krw-dup li{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:6px 10px;padding:10px 12px;border-radius:12px;background:var(--kdn-surface-2,#f6f5f3)}
.krw-dup q{font-size:13.5px;line-height:1.6}.krw-dup li em{font-style:normal;font-size:12px;font-weight:800;color:#b45309;align-self:start}
.krw-dup li .q{display:grid;gap:4px;min-width:0}.krw-dup li .tag{justify-self:start;padding:1px 8px;border-radius:99px;background:#17181d;color:#fff;font-size:11px;font-weight:800}.krw-dup li.is-similar .tag{background:#b45309}.krw-dup q.v{color:var(--kdn-ink-soft,#5b606b);font-size:12.5px}.krw-dup q.v::before{content:"≈ "}.krw-dup li .who button.is-sim{border-style:dashed}
.krw-dup li em .areas{display:flex;flex-wrap:wrap;justify-content:flex-end;gap:3px;margin-top:4px}.krw-dup li em .areas i{padding:1px 7px;border-radius:99px;background:color-mix(in srgb,#2563eb 10%,transparent);color:#1d4ed8;font-style:normal;font-size:11px;font-weight:800}
.krw-dup li div.who button small{margin-left:4px;font-size:10.5px;font-weight:800;color:#1d4ed8}
.krw-dup-area{display:inline-block;margin-right:6px;padding:1px 7px;border-radius:99px;background:color-mix(in srgb,#2563eb 10%,transparent);color:#1d4ed8;font-size:11px;font-weight:800;vertical-align:1px}
.krw-dup li div.who{grid-column:1/-1;display:flex;flex-wrap:wrap;gap:4px}.krw-dup li div button{padding:2px 9px;border-radius:99px;border:1px solid var(--kdn-line,#e2dfd8);background:var(--kdn-surface,#fff);font:inherit;font-size:12px;font-weight:700;cursor:pointer;color:inherit}
.krw-files{display:grid;gap:8px}.krw-files .up{display:flex;flex-wrap:wrap;gap:6px}
.krw-files ul{list-style:none;margin:0;padding:0;display:grid;gap:4px}.krw-files li{display:flex;align-items:center;gap:6px;padding:6px 8px;border-radius:10px;background:var(--kdn-surface-2,#f6f5f3)}
.krw-files li .nm{flex:1;min-width:0;display:inline-flex;align-items:center;gap:5px;border:0;background:transparent;font:inherit;font-size:13px;font-weight:700;color:#1d4ed8;text-align:left;cursor:pointer;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.krw-files li small{font-size:11px;color:var(--kdn-muted,#8a8f99)}.krw-files li .rm{display:grid;place-items:center;width:26px;height:26px;border:0;border-radius:8px;background:transparent;color:var(--kdn-muted,#8a8f99);cursor:pointer}
.krw-preview{display:grid;gap:6px;border-radius:14px;border:1px solid var(--kdn-line,#e7e5e0);overflow:hidden}
.krw-preview header{display:flex;align-items:center;gap:6px;padding:6px 10px;background:var(--kdn-surface-2,#f3f2ef);font-size:12.5px}.krw-preview header b{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.krw-preview header button{display:grid;place-items:center;width:26px;height:26px;border:0;border-radius:8px;background:transparent;cursor:pointer;color:inherit}
.krw-preview iframe{width:100%;height:62vh;border:0;background:#fff}.krw-preview img{width:100%;height:auto;display:block}
.krw-table-wrap{overflow:auto;border-radius:18px;border:1px solid var(--kdn-line,#e7e5e0);background:var(--kdn-surface,#fff);max-height:calc(100vh - 220px)}
.krw-table{width:100%;min-width:900px;border-collapse:separate;border-spacing:0}
.krw-table th{position:sticky;top:0;z-index:2;padding:11px 8px;background:var(--kdn-surface,#fff);font-size:13.5px;font-weight:800;text-align:center;border-bottom:2px solid var(--c,var(--kdn-line,#e2dfd8));color:var(--kdn-ink,#17181d)}
.krw-table td{padding:8px;vertical-align:top!important;text-align:left;border-bottom:1px solid var(--kdn-line,#eeece7);min-width:240px}
.krw-table tbody tr:nth-child(even) td{background:color-mix(in srgb,var(--kdn-surface-2,#f6f5f3) 55%,var(--kdn-surface,#fff))}
.krw-table tbody tr:nth-child(even) td.nm{background:color-mix(in srgb,var(--kdn-surface-2,#f6f5f3) 55%,var(--kdn-surface,#fff))!important}
.krw-table td.n,.krw-table th.n{min-width:0;width:44px;text-align:center;font-variant-numeric:tabular-nums}
.krw-table td.nm,.krw-table th.nm{position:sticky;left:0;z-index:1;min-width:0;width:110px;background:var(--kdn-surface,#fff)!important;font-weight:800;font-size:13.5px;text-align:center;vertical-align:middle}
.krw-table th.nm{z-index:3}
.krw-table textarea{font-size:13.5px;line-height:1.65;padding:9px 10px}
.krw-table .cellft{display:flex;align-items:center;gap:6px;margin-top:4px}
.krw-table th.tot{--c:#d0612a}.krw-table td.tot{min-width:320px;background:var(--kdn-surface,#fff)!important;border-left:1px solid var(--kdn-line,#e7e5e0)}
.krw-grid{table-layout:fixed;min-width:960px}
.krw-grid col.c-nm{width:118px}.krw-grid col.c-tot{width:34%}
.krw-grid thead th{padding:10px 10px 9px;text-align:center!important;vertical-align:bottom;border-bottom:2px solid var(--kdn-line,#e2dfd8)!important}
.krw-grid thead th .h{display:block;font-size:14px;font-weight:800;line-height:1.4;color:var(--kdn-ink,#17181d)}
.krw-grid thead th .h i{display:inline-block;width:9px;height:9px;margin-right:6px;border-radius:99px;background:var(--c,#d0612a);vertical-align:middle}
.krw-grid thead th .h small{display:block;margin-top:2px;font-size:11.5px;font-weight:600;color:var(--kdn-muted,#8a8f99)}
.krw-grid thead th.nm{vertical-align:middle;text-align:center!important}
.krw-grid tbody th.nm{position:sticky;left:0;z-index:1;padding:12px 10px;vertical-align:top;text-align:left;background:var(--kdn-surface,#fff);border-bottom:1px solid var(--kdn-line,#eeece7);border-right:1px solid var(--kdn-line,#eeece7)}
.krw-grid tbody th.nm .no{display:inline-grid;place-items:center;min-width:26px;height:22px;padding:0 6px;margin-bottom:4px;border-radius:7px;background:var(--kdn-surface-2,#f1efea);font-size:12px;font-weight:800;color:#3d4048;font-variant-numeric:tabular-nums}
.krw-grid tbody th.nm b{display:block;font-size:14.5px;font-weight:800;color:var(--kdn-ink,#17181d);word-break:keep-all}
.krw-grid tbody td{padding:10px;border-bottom:1px solid var(--kdn-line,#eeece7);border-right:1px solid color-mix(in srgb,var(--kdn-line,#eeece7) 60%,transparent);background:var(--kdn-surface,#fff)!important}
.krw-grid tbody tr:nth-child(even) td,.krw-grid tbody tr:nth-child(even) th.nm{background:var(--kdn-surface,#fff)!important}
.krw-grid tbody tr:hover td,.krw-grid tbody tr:hover th.nm{background:#fcfbf9!important}
.krw-grid tbody tr:focus-within td,.krw-grid tbody tr:focus-within th.nm{background:#fff8f3!important}
.krw-grid tbody tr:focus-within th.nm{box-shadow:inset 3px 0 0 #d0612a}
.krw-grid textarea{display:block;width:100%;min-height:3.6em;max-height:22em;field-sizing:content;resize:vertical;padding:9px 11px;border-radius:10px;border:1px solid transparent;background:var(--kdn-surface-2,#f7f6f3);font-size:14px;line-height:1.7;color:var(--kdn-ink,#17181d)}
.krw-grid textarea::placeholder{color:#b3b6bd;font-size:13px}
.krw-grid textarea:hover{border-color:var(--kdn-line,#e2dfd8)}
.krw-grid textarea:focus{background:var(--kdn-surface,#fff);border-color:var(--c,#d0612a);box-shadow:0 0 0 3px color-mix(in srgb,var(--c,#d0612a) 15%,transparent)}
.krw-grid .cellft{display:flex;align-items:center;gap:6px;margin-top:6px}.krw-grid .cellft .krw-mini{margin-left:auto}
.krw-grid td.tot{background:#fffdfb!important;border-left:2px solid color-mix(in srgb,#d0612a 25%,transparent)}
.krw-grid td.tot .krw-budget{padding:0;border:0;background:transparent}
.krw-grid td.tot .krw-total-sm{margin-top:8px;padding:10px 12px;max-height:22em;border-radius:10px;background:var(--kdn-surface,#fff);border:1px dashed var(--kdn-line,#e2dfd8);font-size:13.5px;line-height:1.75}
.krw-mini:disabled{opacity:.35;cursor:default;border-color:var(--kdn-line,#e2dfd8)!important;color:#8a8f99!important}
/* 한눈에 표: 학생 구분 강화 */
.krw-grid tbody tr>*{border-bottom:2px solid var(--kdn-line,#e4e1da)!important}
.krw-grid tbody tr.is-alt td,.krw-grid tbody tr.is-alt th.nm{background:#f7f5f1!important}
.krw-grid tbody tr.is-alt textarea{background:#fff;border-color:#ebe8e2}
.krw-grid tbody tr.is-alt td.tot{background:#f9f6f1!important}
.krw-grid tbody tr:hover td,.krw-grid tbody tr:hover th.nm{background:#fdf6f0!important}
.krw-grid tbody tr:focus-within td,.krw-grid tbody tr:focus-within th.nm{background:#fff3ea!important}
.krw-grid tbody tr:focus-within th.nm{box-shadow:inset 4px 0 0 #d0612a}
.krw-grid tbody tr.is-over th.nm{box-shadow:inset 4px 0 0 #c2410c}
.krw-grid textarea:focus{min-height:6.2em}
.krw-grid tbody th.nm .nm-in{display:flex;flex-direction:column;align-items:center;gap:5px;text-align:center}
.krw-grid tbody th.nm{vertical-align:middle;text-align:center!important}
.krw-grid tbody th.nm .no{display:inline-flex;align-items:center;justify-content:center;gap:3px;margin:0;min-width:30px;height:24px;font-size:12.5px;background:#17181d;color:#fff}
.krw-grid tbody th.nm .no.is-full{background:#3d7356}
.krw-grid tbody th.nm b{font-size:15.5px;line-height:1.3}
.krw-grid tbody th.nm .top{position:relative;display:inline-flex;align-items:center}
.krw-grid tbody th.nm .open{position:absolute;left:calc(100% + 4px);top:50%;transform:translateY(-50%);display:grid;place-items:center;width:24px;height:24px;padding:0;border-radius:99px;border:1px solid var(--kdn-line,#e2dfd8);background:var(--kdn-surface,#fff);color:var(--kdn-ink-soft,#5b606b);cursor:pointer;transition:opacity .15s}
.krw-grid tbody th.nm .open:hover{border-color:#d0612a;color:#c2410c}
@media (hover:hover){.krw-grid tbody th.nm .open{opacity:0}.krw-grid tbody tr:hover th.nm .open,.krw-grid tbody tr:focus-within th.nm .open{opacity:1}}
.krw-grid textarea.has-block{border-color:#ef4444;box-shadow:none}
.krw-grid textarea.has-warn{border-color:#f59e0b;box-shadow:none}
.krw-iss-mini{list-style:none;margin:6px 0 0;padding:0;display:grid;gap:3px}
.krw-iss-mini li{display:flex;align-items:center;gap:6px;min-width:0;padding:4px 8px;border-radius:8px;font-size:12px;line-height:1.35}
.krw-iss-mini li.is-block{background:#fef2f2;color:#991b1b}.krw-iss-mini li.is-warn{background:#fffbeb;color:#92400e}
.krw-iss-mini li b{flex:none;padding:1px 6px;border-radius:5px;font-size:11px;font-weight:800;color:#fff;background:#dc2626}.krw-iss-mini li.is-warn b{background:#a85005}
.krw-iss-mini li span{flex:none;font-weight:700}
.krw-iss-mini li code{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;padding:0 5px;border-radius:4px;background:rgba(255,255,255,.75);font-family:inherit;font-weight:800;color:inherit}
.krw-iss-mini li em{flex:none;font-style:normal;font-weight:800}
.krw-iss-mini li.more{padding:2px 8px;color:var(--kdn-muted,#8a8f99);font-weight:700}
[data-kd-ui="dark"] .krw-iss-mini li.is-block{background:rgba(239,68,68,.14);color:#fca5a5}[data-kd-ui="dark"] .krw-iss-mini li.is-warn{background:rgba(245,158,11,.14);color:#fcd34d}[data-kd-ui="dark"] .krw-iss-mini li code{background:rgba(0,0,0,.25)}
.krw-filter{display:inline-flex;flex-wrap:wrap;gap:4px}
.krw-progress .krw-filter button{display:inline-flex;align-items:center;gap:5px}
.krw-filter button .n{line-height:18px;font-size:11px;font-weight:800;padding:0 6px;border-radius:99px;background:var(--kdn-surface-2,#f1efea);color:#3d4048}
.krw-filter button.f-over:not(.is-zero) .n{background:#fde4d6;color:#c2410c}.krw-filter button.f-issue:not(.is-zero) .n{background:#fdecc8;color:#92400e}
.krw-filter button[aria-pressed="true"] .n{background:rgba(255,255,255,.2);color:#fff}
.krw-filter button.is-zero{opacity:.5}
.krw-find.is-inline{margin:0;min-width:170px;max-width:220px;border:1.5px solid var(--kdn-line,#e2dfd8);background:var(--kdn-surface,#fff)}
.krw-find.is-inline button{display:grid;place-items:center;width:22px;height:22px;border:0;border-radius:99px;background:var(--kdn-surface-2,#f1efea);color:inherit;cursor:pointer}
[data-kd-ui="dark"] .krw-grid tbody tr.is-alt td,[data-kd-ui="dark"] .krw-grid tbody tr.is-alt th.nm,[data-kd-ui="dark"] .krw-grid tbody tr.is-alt td.tot{background:color-mix(in srgb,#fff 4%,var(--kdn-surface,#1b1c22))!important}
[data-kd-ui="dark"] .krw-grid tbody tr.is-alt textarea{background:var(--kdn-surface-2,#24252c);border-color:transparent}
[data-kd-ui="dark"] .krw-grid tbody th.nm .no{background:#f1efea;color:#17181d}
[data-kd-ui="dark"] .krw-grid tbody tr:hover td,[data-kd-ui="dark"] .krw-grid tbody tr:hover th.nm,[data-kd-ui="dark"] .krw-grid td.tot{background:var(--kdn-surface,#1b1c22)!important}
[data-kd-ui="dark"] .krw-grid tbody tr:focus-within td,[data-kd-ui="dark"] .krw-grid tbody tr:focus-within th.nm{background:color-mix(in srgb,#d0612a 8%,var(--kdn-surface,#1b1c22))!important}
.krw-total-sm{text-align:left!important;white-space:pre-wrap;font-size:13px;line-height:1.75;max-height:14em;overflow:auto;padding-top:6px}.krw-total-sm.is-empty{color:var(--kdn-muted,#a3a7b0);font-size:12.5px}
.krw-table .cellhd{display:flex;align-items:center;gap:6px;padding-bottom:6px;border-bottom:1px dashed var(--kdn-line,#e2dfd8)}
.krw-hr-views{display:none}
.krw-area{display:grid;gap:10px}
.krw-seg{position:sticky;top:64px;z-index:4;display:flex;flex-wrap:wrap;align-items:center;gap:6px;padding:8px;border-radius:16px;background:color-mix(in srgb,var(--kdn-surface,#fff) 94%,transparent);backdrop-filter:blur(8px);border:1px solid var(--kdn-line,#e7e5e0)}
.krw-seg>button:not(.krw-btn){display:inline-flex;align-items:center;gap:7px;min-height:38px;padding:0 14px;border-radius:99px;border:1px solid var(--kdn-line,#e2dfd8);background:var(--kdn-surface,#fff);font:inherit;font-size:13.5px;font-weight:700;color:#3d4048;cursor:pointer}.krw-seg>button:not(.krw-btn)::before{content:"";width:8px;height:8px;border-radius:99px;background:var(--c,#999)}
.krw-seg>button:not(.krw-btn) em{font-style:normal;font-size:11.5px;font-weight:700;opacity:.75}
.krw-seg>button[aria-pressed="true"]{background:#17181d;border-color:#17181d;color:#fff}.krw-seg>button[aria-pressed="true"] em{opacity:.8}
.krw-areacard{display:grid;gap:4px}.krw-total-line{display:flex;align-items:center;gap:8px;margin:0 6px;font-size:12.5px;font-weight:700;color:var(--kdn-muted,#8a8f99)}
.krw-modal{position:fixed;inset:0;z-index:120;display:grid;place-items:center;padding:16px;background:rgba(15,18,26,.45)}
.krw-modal-box{display:grid;gap:10px;width:min(640px,100%);padding:18px;border-radius:20px;background:var(--kdn-surface,#fff);box-shadow:0 24px 60px rgba(15,23,42,.3)}
/* 점검 탭 */
.krw .krw-iss-mini li{flex-wrap:wrap;row-gap:3px;text-align:left}
.krw .krw-iss-mini li small{flex-basis:100%;font-size:13px;line-height:1.45;overflow-wrap:anywhere}
.krw .krw-iss-mini li code{white-space:normal;overflow-wrap:anywhere}
.krw .krw-chk{min-width:0;grid-template-columns:minmax(0,1fr)}.krw .krw-chk>*{min-width:0}
.krw .krw-chk .krw-chk-steps{grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
.krw .krw-chk .krw-chk-steps .step{padding:9px 12px;border-radius:9px}
.krw .krw-chk .krw-chk-steps :is(.row,select){min-width:0;max-width:100%}
.krw .krw-chk .krw-chk-steps .step>div{gap:6px 9px}
.krw .krw-chk .krw-chk-steps[hidden],.krw .krw-chk .krw-chk-tools[data-empty]{display:none!important}
.krw .krw-chk .krw-chk-tools{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:6px}
.krw-chk-status{font-size:14px;color:var(--kdn-ink-soft);overflow-wrap:anywhere}
.krw .krw-chk .krw-chk-table tbody th.nm{top:auto;z-index:1;overflow-wrap:anywhere}
.krw .krw-chk .krw-chk-table col.c-nm{width:100px}

.krw .krw-chk .krw-chk-table .cellft{flex-wrap:wrap}
.krw .krw-chk .krw-chk-table td p,.krw .krw-chk-card .txt{overflow-wrap:anywhere}
.krw .krw-chk .krw-chk-view button{border:1px solid var(--kdn-line)}
.krw .krw-chk .krw-chk-sum .kpis{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));flex:1 1 630px}
.krw .krw-chk .krw-chk-sum .kpis>div{min-width:0;padding:6px 2px}
@media(max-width:1100px){.krw .krw-chk .krw-chk-steps{grid-template-columns:minmax(0,1fr)}}
.krw .krw-chk :is(.krw-summary-toggle,.krw-roster-toggle,.krw-source-toggle){display:none!important}
@media(max-width:760px){
  .krw .krw-chk{gap:8px;padding-bottom:calc(88px + env(safe-area-inset-bottom))}
  .krw .krw-chk .krw-split{grid-template-columns:minmax(0,1fr);gap:8px}
  .krw .krw-chk .krw-roster-toggle{display:flex!important;align-items:center;justify-content:center;gap:6px;min-height:38px;border-radius:8px;border:1px solid var(--kdn-control-line,#bdced4);color:inherit;background:var(--kdn-surface,#fff);font:inherit;font-weight:700}
  .krw .krw-chk :is(.krw-source-toggle,.krw-summary-toggle){display:inline-flex!important}
  .krw .krw-chk .krw-source-toggle[aria-expanded=false]+.krw-chk-steps,
  .krw .krw-chk .krw-summary-toggle[aria-expanded=false]+.kpis,
  .krw .krw-chk .krw-roster-toggle[aria-expanded=false]+.krw-list{display:none!important}
  .krw .krw-chk .krw-chk-sum .kpis{order:1;flex-basis:100%}
  .krw .krw-chk .krw-chk-sum .kpis{grid-template-columns:repeat(4,minmax(0,1fr))}
  .krw .krw-chk .krw-chk-sum{gap:6px;padding:6px}
  .krw .krw-chk .krw-chk-sum .kpis>div{padding:3px 1px}
  .krw .krw-chk .krw-chk-view button{padding:6px}
  .krw .krw-chk .krw-chk-view button svg{display:none}
  .krw .krw-chk .krw-chk-status{font-size:13px}
  .krw .krw-chk .krw-chk-steps .krw-btn{padding-inline:6px}
  .krw .krw-chk .krw-chk-steps .krw-btn svg{display:none}
  .krw .krw-chk .krw-list{max-height:210px}
  .krw .krw-chk .krw-chk-steps .step{padding:8px}
  .krw .krw-chk .krw-chk-steps select{flex-basis:150px}
}

.krw-chk-steps{display:grid;grid-template-columns:minmax(0,3fr) minmax(0,2fr);gap:12px}@media (max-width:1100px){.krw-chk-steps{grid-template-columns:minmax(0,1fr)}}
.krw-chk-steps .step{display:flex;align-items:center;gap:12px;padding:14px 16px;border-radius:16px;border:1px solid var(--kdn-line,#e7e5e0);background:var(--kdn-surface,#fff)}
.krw-chk-steps .n{flex:none;display:grid;place-items:center;width:28px;height:28px;border-radius:99px;background:#d9561a;color:#fff;font-size:14px;font-weight:800}
/* 설명 줄 맞춤: 번호·제목 한 줄, 설명은 제목 아래 같은 들여쓰기, 단추 줄은 카드 아래쪽에 나란히 */
.krw-chk-steps .step>div{flex:1;display:flex;flex-wrap:wrap;align-items:center;gap:8px 14px;min-width:0}.krw-chk-steps .step>div>b{cursor:help}.krw-chk-steps b{font-size:15px;line-height:28px}.krw-chk-steps small{font-size:14px;line-height:1.55;color:var(--kdn-ink-soft,#5b606b);text-wrap:pretty}
.krw-chk-steps .row{flex:1;display:flex;flex-wrap:wrap;align-items:center;gap:8px}
.krw-chk-steps select{flex:1 1 200px;min-height:38px;padding:0 10px;border-radius:10px;border:1.5px solid var(--kdn-line,#e2dfd8);background:var(--kdn-surface,#fff);color:inherit;font:inherit;font-size:13.5px;font-weight:700}
.krw-chk-steps .file{font-size:13px;font-weight:700;color:var(--kdn-ink-soft,#5b606b)}
.krw-chk-sum{display:flex;flex-wrap:wrap;align-items:center;gap:12px 14px;padding:12px 16px;border-radius:16px;border:1px solid var(--kdn-line,#e7e5e0);background:var(--kdn-surface,#fff);font-size:13px;color:var(--kdn-ink-soft,#5b606b)}
.krw-chk-sum .kpis{display:flex;margin:0;border:1px solid var(--kdn-line,#e7e5e0);border-radius:10px;overflow:hidden}
.krw-chk-sum .kpis>div{display:grid;justify-items:center;gap:2px;min-width:76px;padding:6px 12px;text-align:center}.krw-chk-sum .kpis>div+div{border-left:1px solid var(--kdn-line,#e7e5e0)}
.krw-chk-sum dt{font-size:13px;font-weight:700;color:var(--kdn-ink-soft,#5b606b)}.krw-chk-sum dd{margin:0;font-size:18px;font-weight:800;line-height:1.2;color:var(--kdn-ink,#17181d);font-variant-numeric:tabular-nums}
.krw-chk-sum .ok{background:color-mix(in srgb,#2f7a52 7%,transparent)}.krw-chk-sum .ok dd{color:#2f7a52}
.krw-chk-sum .bad{background:color-mix(in srgb,#c2410c 8%,transparent)}.krw-chk-sum .bad dd{color:#c2410c}
.krw-chk-sum .warn{background:color-mix(in srgb,#d97706 8%,transparent)}.krw-chk-sum .warn dd{color:#b45309}.krw-chk-sum .mu dd{color:var(--kdn-muted,#8a8f99)}.krw-chk-sum .sp{flex:1}
[data-kd-ui="dark"] .krw-chk-sum .ok dd{color:#7fd3a4!important}[data-kd-ui="dark"] .krw-chk-sum .bad dd{color:#ffab85!important}[data-kd-ui="dark"] .krw-chk-sum .warn dd{color:#fbcf7a!important}
.krw-chk-table{table-layout:fixed;min-width:760px}.krw-chk-table col.c-nm{width:130px}
.krw-chk-table th{text-align:center!important;padding:10px!important}.krw-chk-table thead th{background:color-mix(in srgb,#1f4fa3 7%,var(--kdn-surface,#fff))!important;color:#1f4fa3!important}.krw-chk-table :is(th,td)+:is(th,td){border-left:1px solid var(--kdn-line,#e7e5e0)}.krw-chk-table thead th small{display:block;font-size:11.5px;font-weight:600;color:var(--kdn-muted,#8a8f99)}
.krw-chk-table td{padding:10px!important;vertical-align:top;text-align:left!important}
.krw-chk-table td p{text-align:left!important}.krw-chk-table td{text-align:center!important}.krw-chk-table td .cellft{justify-content:flex-start}.krw-chk-table th.nm{text-align:center!important;vertical-align:middle}
.krw-chk-table td p{margin:0;white-space:pre-wrap;font-size:13.5px;line-height:1.7}
.krw-chk-table td .empty{font-size:12.5px;color:var(--kdn-muted,#a3a7b0)}
.krw-chk-table th.nm b{display:block;font-size:14px}.krw-chk-table th.nm small{display:block;font-size:11.5px;color:var(--kdn-muted,#8a8f99)}
.krw-chk-table th.nm .dup{display:inline-block;margin-top:4px;padding:1px 8px;border-radius:99px;background:#fff1df;color:#9a3412;font-style:normal;font-size:11.5px;font-weight:800}
.krw-chk-table tr.is-problem th.nm{box-shadow:inset 4px 0 0 #d97706}
.krw-chk-table .cellft{display:flex;align-items:center;gap:6px;margin-top:6px}
.krw-chk-table .okmark{display:inline-flex;align-items:center;gap:3px;font-size:12px;font-weight:800;color:#2f7a52}
.krw-chk-dups{display:grid;gap:6px;padding:12px 16px;border-radius:16px;border:1.5px solid #f2b56b;background:#fff7ed;color:#7c2d12}
.krw-chk-dups b{display:flex;align-items:center;gap:6px}.krw-chk-dups ul{list-style:none;margin:0;padding:0;display:grid;gap:4px}
.krw-chk-dups li{display:flex;flex-wrap:wrap;gap:6px;align-items:baseline;font-size:13px}.krw-chk-dups .tag{padding:0 7px;border-radius:99px;background:#c2410c;color:#fff;font-size:11px;font-weight:800}.krw-chk-dups em{font-style:normal;font-weight:700;color:#9a3412}
[data-kd-ui="dark"] .krw-chk-dups{background:rgba(217,119,6,.12);color:#fcd9a8}
/* 기재 예시 */

.krw-ex ul{list-style:none;margin:0;padding:0;display:grid;gap:8px}
.krw-ex li{display:grid;gap:6px;padding:10px 12px;border-radius:12px;border:1px solid var(--kdn-line,#eceae5);background:var(--kdn-surface,#fff)}
.krw-ex li.is-on{border-color:#4f8a6b;background:#f1f8f4}
.krw-ex li header{display:flex;flex-wrap:wrap;align-items:baseline;gap:6px}.krw-ex li header b{font-size:13.5px}.krw-ex li header small{font-size:11.5px;color:var(--kdn-muted,#8a8f99)}
.krw-ex li p{margin:0;font-size:13px;line-height:1.7;color:var(--kdn-ink,#17181d)}
.krw-ex .meta{display:flex;flex-wrap:wrap;align-items:center;gap:4px;font-size:11.5px;color:var(--kdn-ink-soft,#5b606b)}
.krw-ex .meta span{font-weight:800;color:var(--kdn-muted,#8a8f99)}.krw-ex .meta span+span,.krw-ex .meta em+span{margin-left:6px}
.krw-ex .meta em{font-style:normal;padding:1px 7px;border-radius:6px;background:var(--kdn-surface-2,#f3f2ef)}
.krw-ex .acts{display:flex;gap:6px;justify-content:flex-end}
.krw-ex-src{margin:0;font-size:11px;line-height:1.5;color:var(--kdn-muted,#8a8f99)}
.krw-ai-opts{display:grid;gap:4px;padding:8px 10px;border-radius:10px;background:var(--kdn-surface-2,#f6f5f3)}.krw-linkbtn{padding:0;border:0;background:transparent;font:inherit;font-weight:800;color:#c2410c;cursor:pointer;text-decoration:underline}
.krw-ai-expick{margin:0;padding:6px 10px;border-radius:10px;background:#f1f8f4;font-size:12.5px;color:#2f5d46}.krw-ai-expick button{margin-left:6px;border:0;background:transparent;font:inherit;font-weight:800;color:#c2410c;cursor:pointer}
[data-kd-ui="dark"] .krw-ex li.is-on,[data-kd-ui="dark"] .krw-ai-expick{background:rgba(79,138,107,.16);color:#bfe3cf}
/* 같은 문장 경고 */
.krw-dupbar{display:flex;align-items:center;gap:12px;padding:14px 16px;border-radius:16px;border:1.5px solid #f2b56b;background:linear-gradient(135deg,#fff6e8,#fff1df);color:#7c3d06;box-shadow:0 6px 18px rgba(217,119,6,.12)}
.krw-dupbar>svg{flex:none;color:#d97706}
.krw-dupbar>div{flex:1;display:grid;gap:2px;min-width:0}.krw-dupbar b{font-size:15.5px;font-weight:800;color:#7c2d12}.krw-dupbar span{font-size:13px;line-height:1.5}
.krw-dupbar button{flex:none;min-height:38px;padding:0 14px;border-radius:12px;border:0;background:#c2410c;color:#fff;font:inherit;font-size:13.5px;font-weight:800;cursor:pointer}
.krw-dupbar button:hover{background:#9a3412}
.krw-dupnote{display:grid;gap:6px;padding:10px 14px;border-radius:14px;border:1.5px solid #f2b56b;background:#fff7ed;color:#7c2d12}
.krw-dupnote b{display:flex;align-items:center;gap:6px;font-size:14px;font-weight:800}.krw-dupnote b svg{color:#d97706}
.krw-dupnote ul{list-style:none;margin:0;padding:0;display:grid;gap:4px}
.krw-dupnote li{display:flex;flex-wrap:wrap;align-items:center;gap:6px;font-size:13px;line-height:1.5}
.krw-dupnote q{flex:1 1 240px;min-width:0;color:#3d2a1a}
.krw-dupnote li span{display:flex;flex-wrap:wrap;gap:4px}
.krw-dupnote li button{padding:1px 9px;border-radius:99px;border:1px solid #f2b56b;background:#fff;font:inherit;font-size:12px;font-weight:700;color:#9a3412;cursor:pointer}
.krw-dupnote li.more{font-weight:700;color:#9a6b4a}
[data-kd-ui="dark"] .krw-dupbar,[data-kd-ui="dark"] .krw-dupnote{background:rgba(217,119,6,.12);border-color:rgba(242,181,107,.45);color:#fcd9a8;box-shadow:none}
[data-kd-ui="dark"] .krw-dupbar b,[data-kd-ui="dark"] .krw-dupnote b,[data-kd-ui="dark"] .krw-dupnote q{color:#fde7c7}
[data-kd-ui="dark"] .krw-dupnote li button{background:transparent;color:#fcd9a8}
@media (max-width:760px){.krw-dupbar{flex-wrap:wrap}.krw-dupbar button{width:100%}}
/* 2022 성취기준 */
.krw-std-btn{display:inline-flex;align-items:center;gap:6px;min-height:38px;margin-left:auto;padding:0 14px 0 11px;border-radius:99px;border:1px solid #c9d6ea;background:#f2f6fc;font:inherit;font-size:13.5px;font-weight:800;color:#2f4b7c;cursor:pointer}
.krw-std-btn:hover{border-color:#5b7fbd;background:#e7eefa}
.krw-std-btn+.krw-help-btn{margin-left:0}
.krw-std{display:flex;flex-direction:column;width:min(860px,100%);max-height:calc(100vh - 32px);overflow:hidden}.krw-std>*{flex:none}
.krw-std>header{display:flex;align-items:center;gap:8px}.krw-std>header b{display:inline-flex;align-items:center;gap:7px;font-size:16px}.krw-std>header .x{margin-left:auto;display:grid;place-items:center;width:34px;height:34px;border:0;border-radius:10px;background:var(--kdn-surface-2,#f3f2ef);color:inherit;cursor:pointer}
.krw-std-note{margin:0;padding:9px 12px;border-radius:12px;background:#f2f6fc;color:#2f4b7c;font-size:12.5px;line-height:1.6}
.krw-std-auto{margin:0;font-size:12.5px;color:var(--kdn-ink-soft,#5b606b)}.krw-std-auto b{color:#2f4b7c}
.krw-std-bar{display:flex;flex-wrap:wrap;gap:8px}.krw-std-bar select{flex:1 1 240px;min-height:40px;padding:0 12px;border-radius:12px;border:1.5px solid var(--kdn-line,#e2dfd8);background:var(--kdn-surface,#fff);color:inherit;font:inherit;font-size:14px;font-weight:700}
.krw-std-bar .krw-find.is-inline{flex:1 1 200px;max-width:none;min-height:40px}
.krw-std-doms{display:flex;flex-wrap:wrap;gap:5px}
.krw-std-doms button{display:inline-flex;align-items:center;gap:5px;min-height:30px;padding:0 11px;border-radius:99px;border:1px solid var(--kdn-line,#e2dfd8);background:var(--kdn-surface,#fff);font:inherit;font-size:12.5px;font-weight:700;color:#3d4048;cursor:pointer}
.krw-std-doms button[aria-pressed="true"]{background:#2f4b7c;border-color:#2f4b7c;color:#fff}
.krw-std-doms button em{font-style:normal;font-size:11px;font-weight:800;color:#c2410c}.krw-std-doms button[aria-pressed="true"] em{color:#ffd8bf}
.krw-std>.krw-std-list{flex:1 1 auto;min-height:120px;overflow:auto;padding-right:2px}
.krw-std-list section+section{margin-top:12px}
.krw-std-list h4{position:sticky;top:0;z-index:1;margin:0 0 6px;padding:6px 2px;background:var(--kdn-surface,#fff);font-size:13px;font-weight:800;color:#2f4b7c}
.krw-std-list ul{list-style:none;margin:0;padding:0;display:grid;gap:5px}
.krw-std-list li{display:flex;align-items:flex-start;gap:8px;padding:9px 10px;border-radius:12px;border:1px solid var(--kdn-line,#eceae5);background:var(--kdn-surface,#fff)}
.krw-std-list li.is-on{border-color:#5b7fbd;background:#f2f6fc}
.krw-std-list li label,.krw-std-list li .ro{flex:1;display:flex;align-items:flex-start;gap:8px;min-width:0;cursor:pointer;text-align:left}
.krw-std-list li .ro{cursor:default}
.krw-std-list li input{margin-top:3px;width:16px;height:16px;flex:none;accent-color:#2f4b7c}
.krw-std-list code,.krw-stdtab code{flex:none;padding:1px 7px;border-radius:6px;background:#e7eefa;color:#2f4b7c;font-family:inherit;font-size:12px;font-weight:800;white-space:nowrap}
.krw-std-list li span{font-size:13.5px;line-height:1.6;color:var(--kdn-ink,#17181d)}
.krw-std-ft{display:flex;flex-wrap:wrap;align-items:center;gap:8px;padding-top:8px;border-top:1px solid var(--kdn-line,#eceae5)}
.krw-std-ft small{flex:1 1 260px;font-size:11px;line-height:1.5;color:var(--kdn-muted,#8a8f99)}.krw-std-ft .n{font-size:13px;font-weight:800;color:#2f4b7c}
.krw-acts .chip button.std{min-width:auto;padding:0 7px;gap:3px;display:inline-flex;align-items:center;font-size:11.5px;font-weight:800}
.krw-acts .chip button.std.has{background:#e7eefa;color:#2f4b7c}
.krw-acts .chip button.std:hover{color:#2f4b7c}
.krw-side-tabs{flex:1;display:grid;grid-template-columns:repeat(auto-fit,minmax(0,1fr));gap:2px}.krw-side-tabs button{flex-direction:column;justify-content:center;gap:2px;min-height:44px;padding:4px 2px!important;font-size:12px;line-height:1.2;white-space:nowrap}.krw-side-tabs button em{position:absolute;top:3px;right:6px}.krw-side-tabs button{position:relative}
.krw-stdtab{display:grid;gap:10px}
.krw-stdtab ul{list-style:none;margin:0;padding:0;display:grid;gap:8px}
.krw-stdtab li{display:grid;gap:6px;padding:10px 12px;border-radius:12px;border:1px solid var(--kdn-line,#eceae5);background:var(--kdn-surface,#fff)}
.krw-stdtab li>div:first-child{display:flex;align-items:center;gap:6px}.krw-stdtab li small{font-size:11.5px;font-weight:700;color:var(--kdn-muted,#8a8f99)}
.krw-stdtab li p{margin:0;font-size:13px;line-height:1.6}
.krw-stdtab li .acts{display:flex;gap:6px;justify-content:flex-end}
.krw-ai-chk small{font-weight:600;color:var(--kdn-muted,#8a8f99)}
[data-kd-ui="dark"] .krw-std-btn,[data-kd-ui="dark"] .krw-std-note{background:rgba(91,127,189,.14);border-color:rgba(91,127,189,.4);color:#b9cbec}
[data-kd-ui="dark"] .krw-std-list li.is-on{background:rgba(91,127,189,.14)}
[data-kd-ui="dark"] .krw-std-list code,[data-kd-ui="dark"] .krw-stdtab code,[data-kd-ui="dark"] .krw-acts .chip button.std.has{background:rgba(91,127,189,.22);color:#c8d7f2}
[data-kd-ui="dark"] .krw-std-list h4,[data-kd-ui="dark"] .krw-std-ft .n{color:#b9cbec}
@media (max-width:760px){.krw-std-btn span{display:none}.krw-std-btn{padding:0 10px}.krw-std{padding:14px}}
.krw-modal-box header{display:flex;align-items:center;justify-content:space-between}.krw-modal-box header b{display:inline-flex;align-items:center;gap:6px;font-size:16px;font-weight:800}
.krw-modal-box header>button{display:grid;place-items:center;width:32px;height:32px;border:0;border-radius:9px;background:var(--kdn-surface-2,#f3f2ef);cursor:pointer;color:inherit}
.krw-modal-box p{margin:0;font-size:13px;line-height:1.6;color:var(--kdn-ink-soft,#5b606b)}
.krw-modal-box textarea{min-height:220px;padding:12px;border-radius:12px;border:1.5px solid var(--kdn-line,#dcd9d2);font:inherit;font-size:13.5px;line-height:1.6;resize:vertical;background:var(--kdn-surface,#fff);color:inherit}
.krw-modal-box .ft{display:flex;align-items:center;gap:8px}.krw-modal-box .ft span{flex:1;font-size:13px}
[data-kd-ui="dark"] .krw-list>button.is-on{background:color-mix(in srgb,#ff7a3d 18%,transparent)}
[data-kd-ui="dark"] .krw-copy{background:#f4f3f0;color:#17181d}
@media (max-width:1280px){.krw-split.has-side{grid-template-columns:minmax(200px,230px) minmax(0,1fr)}.krw-split.has-side .krw-side{grid-column:2;position:static;max-height:none}}
@media (max-width:860px){.krw-split,.krw-split.has-side{grid-template-columns:minmax(0,1fr)}.krw-split.has-side .krw-side{grid-column:auto}.krw-list{position:static;max-height:240px}.krw-side{position:static}.krw-head{padding:14px}.krw-tabs{width:100%}.krw-tabs button{flex:1}.krw-tabs button small{display:none}.krw-bar{position:static}.krw-seg{top:0}}
@media print{.krw{display:none}}
`;
