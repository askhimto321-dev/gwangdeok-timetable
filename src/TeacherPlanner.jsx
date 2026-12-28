import ToolMark from "./ToolMark.jsx";
import { markAssigned, saveAssignment, cancelAssignment } from "./plannerEdit.js";
import { NoticeItem, useCloseNotices } from "./NoticeCenter.jsx";
import LoadState from "./LoadState.jsx";
// 선생님 ZONE '내 일정': 학교 학사일정 위에 내 일정을 적고, 미리 알림을 받습니다.
// - 내 일정은 선생님마다 따로 저장(다른 선생님에게 안 보임). 링크·파일 첨부, 반복(매주·매월), 중요 표시, 끝냄 체크.
// - 관리자·학년부장·부서 계정은 고른 선생님들에게 일정을 '보내기'(받은 선생님 달력에 들어가고, 끝냄 여부를 보낸 사람이 확인).
// - 알림: 마감 2일 전·1일 전은 팝업, 당일은 [오늘 할 일]에서 확인합니다.
// - 구글 캘린더에 하나씩 추가하거나 .ics 파일로 휴대폰·구글·아웃룩 캘린더에 한꺼번에 가져갈 수 있습니다.
import { getUiMode } from "./uiMode.js";
import "./deskPlanner.css";
import React from "react";
import { createPortal } from "react-dom";
import { Printer, Bell, BellRing, Check, ChevronLeft, ChevronRight, Plus, Trash2, X, CalendarDays, Loader2, Link2, Paperclip, Star, Send, Download, List, Repeat, ExternalLink, ChevronDown, ChevronUp, Users } from "lucide-react";
import { readStorage, updateStorage, watchStorage, uploadClassroomAttachment, deleteClassroomAttachment } from "./storage.js";
import RecordWorkspacePrint from "./RecordWorkspacePrint.jsx";
import DetailHero from "./DetailHero.jsx";
import { RECORD_DEADLINES } from "./recordDeadlines.js";
import { examPeriodFromCalendar } from "./examPeriod.js";
import { plannerKey, normalizeItem, normalizeItems, normalizeAssign, assignedFor, ASSIGN_KEY, expandOccurrences, plannerAlerts, popupItems, todayItems, toggleDoneIn, dLabel, monthCells, schoolEventsByDate, dateKey, shiftKey, dayNo, movePlannerDate, REMIND_OPTIONS, REPEAT_OPTIONS, PLANNER_COLORS, googleCalendarUrl, plannerIcs, withPlannerLink } from "./teacherPlanner.js";

const COLOR_HEX = { orange: "#ea580c", blue: "#2563eb", green: "#16a34a", purple: "#7c3aed", red: "#dc2626" };
const WEEK = ["일", "월", "화", "수", "목", "금", "토"];
const SHARED_COLOR = "#7c3aed";

// 내 일정 + 받은 일정을 함께 불러옵니다. 다른 화면(오늘 할 일 창)에서 고치면 'kd-planner-changed'로 서로 새로 읽습니다.
export function usePlannerData(owner, live = false) {
  const [items, setItems] = React.useState(null);
  const [assigns, setAssigns] = React.useState([]);
  const [tick, setTick] = React.useState(0);
  const sharedVersion = React.useRef(0);
  React.useEffect(() => {
    if (!owner || !live) return;
    // 내 일정 화면에서만 구독합니다. 수정 중인 창과 최초 비교본은 그대로 둡니다.
    return watchStorage(ASSIGN_KEY, { items: [] }, shared => {
      sharedVersion.current++;
      setAssigns((shared?.items || []).map(normalizeAssign));
    });
  }, [owner, live]);
  React.useEffect(() => {
    const again = () => setTick(value => value + 1);
    window.addEventListener("kd-planner-changed", again);
    return () => window.removeEventListener("kd-planner-changed", again);
  }, []);
  React.useEffect(() => {
    let on = true;
    if (!owner) { setItems(null); return () => {}; }
    const version = sharedVersion.current;
    Promise.all([readStorage(plannerKey(owner), { items: [] }).catch(() => ({ items: [] })), readStorage(ASSIGN_KEY, { items: [] }).catch(() => ({ items: [] }))]).then(([mine, shared]) => {
      if (!on) return;
      setItems(normalizeItems(mine?.items));
      if (version === sharedVersion.current) setAssigns((shared?.items || []).map(normalizeAssign));
    });
    return () => { on = false; };
  }, [owner, tick]);
  const received = React.useMemo(() => assignedFor(owner, assigns), [owner, assigns]);
  const savePersonal = React.useCallback(async (change, ownerName = "") => {
    const result = await updateStorage(plannerKey(owner), { items: [] }, current => ({ ...(current || {}), owner: ownerName || current?.owner || owner, items: change(normalizeItems(current?.items)), updatedAt: new Date().toISOString() }));
    if (result?.ok === false) return false;
    setItems(normalizeItems(result?.value?.items));
    window.dispatchEvent(new CustomEvent("kd-planner-changed", { detail: { from: "save" } }));
    return true;
  }, [owner]);
  const saveShared = React.useCallback(async (change, onFailure) => {
    const version = sharedVersion.current;
    const result = await updateStorage(ASSIGN_KEY, { items: [] }, current => ({ ...(current || {}), items: change((current?.items || []).map(normalizeAssign)), updatedAt: new Date().toISOString() }));
    if (result?.ok === false) { onFailure?.(result.error); return false; }
    if (version === sharedVersion.current) setAssigns((result?.value?.items || []).map(normalizeAssign));
    window.dispatchEvent(new CustomEvent("kd-planner-changed", { detail: { from: "save" } }));
    return true;
  }, []);
  // 끝냄 체크: 내 일정은 내 저장소, 받은 일정은 공용 저장소의 내 이름 칸
  const toggleDone = React.useCallback(occ => occ.shared
    ? saveShared(list => markAssigned(list, owner, occ, new Date().toISOString()))
    : savePersonal(list => toggleDoneIn(list, occ)), [owner, savePersonal, saveShared]);
  return { items, assigns, received, all: items ? [...items, ...received] : null, savePersonal, saveShared, toggleDone };
}

async function openFile(file) {
  if (file.dataKey) {
    const stored = await readStorage(file.dataKey, null);
    if (!stored?.dataUrl) throw new Error("첨부파일을 찾지 못했습니다.");
    const anchor = document.createElement("a");
    anchor.href = stored.dataUrl; anchor.download = file.fileName || stored.fileName || "첨부파일";
    document.body.appendChild(anchor); anchor.click(); anchor.remove();
    return;
  }
  if (file.url) window.open(file.url, "_blank", "noopener,noreferrer");
}
const hostOf = url => { try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return url; } };
const colorOf = item => (item.shared ? SHARED_COLOR : COLOR_HEX[item.color] || COLOR_HEX.orange);

// 일정 한 줄(오늘 할 일 창·팝업·날짜 목록 공통)
export function ItemRow({ item, onToggle, onOpen, compact = false, showDate = false }) {
  const [busyFile, setBusyFile] = React.useState("");
  return <article className={`kdp-item${item.done ? " done" : ""}${compact ? " compact" : ""}`} style={{ "--c": colorOf(item) }}>
    <button type="button" data-kdn-bare className="chk" aria-pressed={item.done} aria-label={item.done ? "끝냄 취소" : "끝냄으로 표시"} title={item.done ? "끝냄 취소" : "끝냈어요"} onClick={() => onToggle?.(item)}>{item.done && <Check size={14} strokeWidth={3} />}</button>
    <div className="body">
      <b onClick={onOpen ? () => onOpen(item) : undefined} className={onOpen ? "click" : ""}>{item.important && <Star size={13} className="star" fill="currentColor" />}{showDate && <span className="when">{item.date.slice(5).replace("-", "/")}</span>}{item.time && <time>{item.time}</time>}{item.title}</b>
      {(item.shared || item.repeat !== "none" || item.diff != null) && <span className="tags">{item.diff != null && !compact && <em className={item.diff < 0 ? "late" : item.diff === 0 ? "today" : ""}>{dLabel(item.diff)}</em>}{item.shared && <em className="from"><Send size={11} />{item.from?.name || "보낸 일정"}</em>}{item.repeat !== "none" && <em><Repeat size={11} />{item.repeat === "weekly" ? "매주" : "매월"}</em>}</span>}
      {!compact && item.memo && <p>{item.memo}</p>}
      {(item.links?.length > 0 || item.files?.length > 0) && <span className="atts">
        {item.links.map(link => <a key={link.url} href={link.url} target="_blank" rel="noopener noreferrer"><Link2 size={12} />{link.label || hostOf(link.url)}</a>)}
        {item.files.map(file => <button key={file.dataKey || file.url || file.fileName} type="button" data-kdn-bare disabled={busyFile === file.fileName} onClick={async () => { setBusyFile(file.fileName); try { await openFile(file); } catch (error) { window.alert(error?.message || "파일을 열지 못했어요."); } finally { setBusyFile(""); } }}>{busyFile === file.fileName ? <Loader2 size={12} className="spin" /> : <Paperclip size={12} />}{file.fileName}</button>)}
      </span>}
    </div>
  </article>;
}

// 받는 사람 고르기: 묶음(전체·학년 담임·학년부) + 이름 검색 + 개별 체크
function RecipientPicker({ recipients, value, onChange }) {
  const [query, setQuery] = React.useState("");
  const set = new Set(value);
  const groups = React.useMemo(() => {
    const out = [["전체 선생님", recipients.map(r => r.owner)]];
    ["1", "2", "3"].forEach(g => {
      const homeroom = recipients.filter(r => r.grade === g && r.role === "homeroom").map(r => r.owner);
      const dept = recipients.filter(r => r.grade === g && ["homeroom", "gradeHead"].includes(r.role)).map(r => r.owner);
      if (homeroom.length) out.push([`${g}학년 담임`, homeroom]);
      if (dept.length > homeroom.length) out.push([`${g}학년부 전체`, dept]);
    });
    return out;
  }, [recipients]);
  const toggleGroup = owners => { const all = owners.every(o => set.has(o)); const next = new Set(set); owners.forEach(o => (all ? next.delete(o) : next.add(o))); onChange(Array.from(next)); };
  const q = query.trim();
  const shown = recipients.filter(r => !q || r.name.includes(q) || (r.label || "").includes(q));
  return <div className="kdp-recip">
    <div className="groups">{groups.map(([label, owners]) => <button key={label} type="button" data-kdn-bare aria-pressed={owners.length > 0 && owners.every(o => set.has(o))} onClick={() => toggleGroup(owners)}>{label} <small>{owners.length}</small></button>)}</div>
    <input value={query} placeholder="이름으로 찾기" aria-label="받는 선생님 찾기" onChange={event => setQuery(event.target.value)} />
    <div className="names">{shown.map(r => <label key={r.owner} className={set.has(r.owner) ? "is-on" : ""}><input type="checkbox" checked={set.has(r.owner)} onChange={() => { const next = new Set(set); if (next.has(r.owner)) next.delete(r.owner); else next.add(r.owner); onChange(Array.from(next)); }} />{r.name}{r.label && <small>{r.label}</small>}</label>)}{!shown.length && <small className="none">찾는 선생님이 없어요</small>}</div>
    <small className="cnt">{value.length}명 선택</small>
  </div>;
}

// 창이 떠 있는 동안 Esc로 닫기(한글 조합 중에 누른 Esc는 조합 취소라 넘겨요)
function useEscClose(active, onClose) {
  const ref = React.useRef(onClose); ref.current = onClose;
  React.useEffect(() => {
    if (!active) return undefined;
    const onKey = event => { if (event.key === "Escape" && !event.isComposing && !event.defaultPrevented) ref.current?.(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [active]);
}

function ItemForm({ form, setForm, isNew, assignMode, recipients, owner, ownerName, busy, onSave, onDelete, onClose }) {
  useEscClose(true, onClose);
  const [linkDraft, setLinkDraft] = React.useState("");
  const [uploading, setUploading] = React.useState(false);
  const [fileError, setFileError] = React.useState("");
  const [linkError, setLinkError] = React.useState("");
  const submitLinks = save => {
    const next = withPlannerLink(form, linkDraft);
    if (!next) { setLinkError("올바른 웹 주소를 600자 이내로 입력해 주세요."); return; }
    setLinkError("");
    if (save) onSave(next);
    else { setForm(next); setLinkDraft(""); }
  };
  const addLink = () => submitLinks(false);
  const addFiles = async list => {
    setFileError(""); setUploading(true);
    const uploaded = [];
    try { for (const file of Array.from(list || []).slice(0, 5 - (form.files || []).length)) uploaded.push({ ...(await uploadClassroomAttachment(file, { scopeKey: `planner-${owner}`, subject: "내 일정", target: form.date || "일정", teacherName: ownerName || "선생님" })), fileName: file.name, size: file.size }); }
    catch (error) { setFileError(error?.message || "파일을 올리지 못했어요."); }
    finally { setUploading(false); if (uploaded.length) setForm(current => ({ ...current, files: [...(current.files || []), ...uploaded] })); }
  };
  const removeFile = file => {
    setForm({ ...form, files: form.files.filter(f => f !== file) });
    if (!form.original?.files.includes(file)) deleteClassroomAttachment(file.path || file.dataKey)?.catch?.(() => {});
  };
  return <div className="kdp-modal-bg" role="dialog" aria-modal="true" aria-label={assignMode ? "일정 보내기" : "내 일정"} onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
    <div className="kdp-modal" inert={busy ? "" : undefined}>
      <div className="hd"><b>{assignMode ? (isNew ? "선생님들에게 일정 보내기" : "보낸 일정 고치기") : isNew ? "일정 추가" : "일정 고치기"}</b><button type="button" data-kdn-bare className={`star${form.important ? " on" : ""}`} aria-pressed={!!form.important} title="중요 표시" onClick={() => setForm({ ...form, important: !form.important })}><Star size={16} fill={form.important ? "currentColor" : "none"} /></button><button type="button" data-kdn-bare aria-label="닫기" onClick={onClose}><X size={16} /></button></div>
      <div className="scroll">
        <label>제목<input autoFocus value={form.title} maxLength={80} placeholder={assignMode ? "예: 2학년 협의회 자료 제출" : "예: 학년 협의회, 생기부 마감"} onChange={event => setForm({ ...form, title: event.target.value })} /></label>
        <div className="row"><label>날짜(마감일)<input type="date" value={form.date} onChange={event => setForm({ ...form, date: event.target.value })} /></label><label>시간(선택)<input type="time" value={form.time} onChange={event => setForm({ ...form, time: event.target.value })} /></label></div>
        {assignMode && <label>받는 선생님<RecipientPicker recipients={recipients} value={form.to || []} onChange={to => setForm({ ...form, to })} /></label>}
        {!assignMode && <div className="row"><label>반복<select value={form.repeat || "none"} onChange={event => setForm({ ...form, repeat: event.target.value })}>{REPEAT_OPTIONS.map(([value, text]) => <option key={value} value={value}>{text}</option>)}</select></label>{form.repeat && form.repeat !== "none" ? <label>반복 끝(선택)<input type="date" value={form.repeatUntil || ""} min={form.date} onChange={event => setForm({ ...form, repeatUntil: event.target.value })} /></label> : <span />}</div>}
        <label>미리 알림<div className="seg">{REMIND_OPTIONS.map(([value, text]) => <button key={value} type="button" data-kdn-bare aria-pressed={Number(form.remind) === value} onClick={() => setForm({ ...form, remind: value })}>{text}</button>)}</div><small className="hint">마감 2일 전·1일 전에는 팝업으로, 당일에는 [오늘 할 일] 창으로도 알려 드려요.</small></label>
        {!assignMode && <label>색<div className="colors">{PLANNER_COLORS.map(color => <button key={color} type="button" data-kdn-bare aria-label={color} aria-pressed={form.color === color} style={{ "--c": COLOR_HEX[color] }} onClick={() => setForm({ ...form, color })} />)}</div></label>}
        <label>링크<div className="links">{(form.links || []).map((link, index) => <span key={index} className="chip"><Link2 size={12} />{link.url}<button type="button" data-kdn-bare aria-label="링크 빼기" onClick={() => setForm({ ...form, links: form.links.filter((_, i) => i !== index) })}><X size={12} /></button></span>)}
          {(form.links || []).length < 8 && <span className="add"><input value={linkDraft} placeholder="https:// 구글 드라이브·공문·설문 주소" aria-invalid={!!linkError} onChange={event => { setLinkError(""); setLinkDraft(event.target.value); }} onKeyDown={event => { if (event.key === "Enter") { event.preventDefault(); addLink(); } }} /><button type="button" data-kdn-bare onClick={addLink} disabled={!linkDraft.trim()}>추가</button></span>}{linkError && <small role="alert">{linkError}</small>}</div></label>
        <label>파일 첨부<div className="files">{(form.files || []).map(file => <span key={file.dataKey || file.url || file.fileName} className="chip"><Paperclip size={12} />{file.fileName}<button type="button" data-kdn-bare aria-label="파일 빼기" onClick={() => removeFile(file)}><X size={12} /></button></span>)}
          {(form.files || []).length < 5 && <label className="pick">{uploading ? <Loader2 size={13} className="spin" /> : <Paperclip size={13} />}{uploading ? "올리는 중…" : "파일 고르기"}<input hidden type="file" multiple disabled={uploading} accept=".pdf,.hwp,.hwpx,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.zip,image/*" onChange={event => { addFiles(event.target.files); event.target.value = ""; }} /></label>}
          <small className="hint">개별 30MB 이하 · 최대 5개{fileError ? ` · ${fileError}` : ""}</small></div></label>
        <label>메모(선택)<textarea rows={3} value={form.memo} maxLength={500} onChange={event => setForm({ ...form, memo: event.target.value })} /></label>
      </div>
      <div className="ft">{!isNew && <button type="button" className="kdp-btn del" onClick={onDelete}><Trash2 size={14} />{assignMode ? "보낸 일정 취소" : "지우기"}</button>}<span className="sp" /><button type="button" className="kdp-btn" onClick={onClose}>취소</button><button type="button" className="kdp-btn pri" disabled={busy || uploading || !String(form.title).trim() || !form.date || (assignMode && !(form.to || []).length)} onClick={() => submitLinks(true)}>{busy ? <Loader2 size={14} className="spin" /> : assignMode ? <Send size={14} /> : null}{assignMode ? `${(form.to || []).length}명에게 보내기` : "저장"}</button></div>
    </div>
  </div>;
}

// 선생님 ZONE 홈 맨 위: 알릴 일정이 있을 때 띠로 보여 줍니다.
export function PlannerHomeStrip({ owner, onOpen }) {
  const { all } = usePlannerData(owner);
  const alerts = React.useMemo(() => plannerAlerts(all || []), [all]);
  if (!owner || !all) return null;
  return <section className="kdp-strip" aria-label="내 일정 알림">
    <style dangerouslySetInnerHTML={{ __html: CSS }} />
    <span className="ic" aria-hidden="true">{alerts.length ? <BellRing size={20} /> : <CalendarDays size={20} />}</span>
    <div className="tx">
      <b>{alerts.length ? `내 일정 알림 ${alerts.length}건` : "내 일정"}</b>
      {alerts.length ? <span className="list">{alerts.slice(0, 4).map(item => <em key={item.occKey} className={item.overdue ? "late" : item.diff === 0 ? "today" : ""}><i>{dLabel(item.diff)}</i>{item.time ? `${item.time} ` : ""}{item.title}</em>)}{alerts.length > 4 && <em>외 {alerts.length - 4}건</em>}</span>
        : <small>회의·제출 마감 같은 내 일정을 적어 두면, 마감 2일 전엔 팝업으로, 당일엔 [오늘 할 일] 창으로 알려 드려요.</small>}
    </div>
    <button type="button" data-kdn-bare onClick={onOpen}>{alerts.length ? "확인하기" : "일정 적기"}</button>
  </section>;
}

// 알림 버튼만 메뉴에 넣고, 목록은 사용자가 열었을 때만 표시합니다.
// 기본 대화상자가 Esc와 닫은 뒤의 키보드 초점 복귀를 처리합니다.
function TodayTasks({ slot, homeSlot, items, upcoming, pending, onToggle, onOpen }) {
  const dialog = React.useRef(null);
  const [open, setOpen] = React.useState(false);
  const [error, setError] = React.useState(false);
  const summary = pending ? `${pending}건 남음` : items.length ? "모두 끝냄" : "일정 없음";
  const show = () => { setOpen(true); dialog.current.showModal(); };
  const active = items.filter(item=>!item.done);
  const [onlyLeft, filterLeft] = React.useState(false);
  const first = onlyLeft ? active : [...active, ...items.filter(item=>item.done)];
  const close = () => dialog.current.close();
  const toggle = async item => {
    try { setError((await onToggle(item)) === false); }
    catch { setError(true); }
  };
  return <>
    {homeSlot && createPortal(<section className="ln-dock-today">
      <button type="button" data-kdn-bare className="ln-dock-heading" aria-label={`오늘 할 일 전체 보기 · ${summary} · ${items.length}건 중 ${items.length-pending}건 완료`} onClick={show} aria-haspopup="dialog" aria-expanded={open}>
        <span className="lh-today-title"><b>오늘 할 일</b><small>{summary}</small></span>
        {items.length > 0 && <span className="lh-ring" aria-hidden="true" style={{"--lh-ratio":(items.length-pending)/items.length*100+"%"}}><b>{items.length-pending} / {items.length}</b></span>}
        <ChevronRight size={16}/>
      </button>
      {!first.length && <p className="lh-clear"><Check size={19}/>{items.length ? "오늘 할 일을 모두 마쳤습니다." : "오늘 등록된 할 일이 없습니다."}</p>}
      {first.slice(0,5).map(item=><button type="button" key={item.occKey} data-kdn-bare className="ln-dock-check" onClick={()=>toggle(item)}
        aria-pressed={item.done} title={item.title+(item.done ? " · 완료 취소" : " · 완료로 표시")}>
        <i>{item.done && <Check size={14}/>}</i><span>{item.title}</span>
        {!item.done && (item.overdue ? <em>기한 지남</em> : item.time ? <time>{item.time}</time> : null)}
      </button>)}
      {first.length > 5 && <button className="lh-rest" type="button" data-kdn-bare onClick={show}>전체 할 일 보기 · {first.length-5}건 더 있음 <ChevronRight size={14}/></button>}
      {error && !open && <div role="alert">저장하지 못했습니다. 다시 시도해 주세요.</div>}
      {upcoming.length>0 && <details className="lh-upcoming"><summary>다음 7일 · {upcoming.length}건 미리보기</summary>
        {upcoming.map(item=><button type="button" key={item.occKey} data-kdn-bare onClick={()=>onOpen(item.date)}><b>{item.date.slice(5).replace("-",".")}</b><span>{item.title}</span></button>)}
      </details>}
      <div className="lh-meter">
        {items.length>0 && <button type="button" data-kdn-bare role="switch" aria-checked={onlyLeft} onClick={()=>filterLeft(x=>!x)}><i/>남은 일만</button>}
        <button type="button" data-kdn-bare className="lh-planner" onClick={onOpen}><CalendarDays size={16}/>내 일정 <ChevronRight size={14}/></button>
      </div>
    </section>,homeSlot)}
    {createPortal(<button type="button" data-kdn-bare className="kdp-today-trigger" aria-haspopup="dialog"
      aria-label={`오늘 할 일 ${summary}`} title={`오늘 할 일 · ${summary}`} aria-expanded={open}
      onClick={show}>
      <CalendarDays size={18} /><span>오늘 할 일</span>
      <b>{pending ? pending > 99 ? "99+" : pending : <Check size={12}/>}</b>
    </button>, slot)}
    <dialog ref={dialog} className="kdp-today no-print" aria-label="오늘 할 일" onClose={() => setOpen(false)}
      onClick={event => { if (event.target === event.currentTarget) close(); }}>
      <header><strong>오늘 할 일</strong><span role="status">{summary}</span>
        <button type="button" data-kdn-bare onClick={close} aria-label="닫기"><X size={18}/></button>
      </header>
      {!items.length && <p>오늘 등록된 할 일이 없습니다.</p>}
      {open && <div className="kdp-list">{items.map(item => <ItemRow key={item.occKey} item={item} compact onToggle={toggle} showDate={item.overdue} />)}</div>}
      {error && <div role="alert">저장하지 못했습니다. 다시 시도해 주세요.</div>}
      {onOpen && <footer><button type="button" data-kdn-bare className="kdp-dock-go" onClick={() => { close(); onOpen(); }}>내 일정 전체 보기 <ChevronRight size={16}/></button></footer>}
    </dialog>
  </>;
}

// 마감 2일·1일 전 팝업(하루 한 번) + 오늘 할 일
export function PlannerReminders({ owner, onOpen, headerSlot, homeSlot }) {
  // 생기부 도구줄과 라이트의 전용 위치를 우선 사용하고, 다크의 다른 화면에서는
  // 공통 주 메뉴에 같은 버튼을 렌더링한다. 별도 할 일 목록이나 저장 상태를 만들지 않는다.
  const [navActions, setNavActions] = React.useState(null);
  React.useLayoutEffect(() => {
    if (getUiMode() === "dark" && !headerSlot) {
      setNavActions(document.querySelector(".kdn-top-nav .kdn-nav-actions"));
    }
  }, [owner, headerSlot]);
  const taskSlot = headerSlot || navActions;
  const { all, toggleDone } = usePlannerData(owner);
  const today = dateKey(new Date());
  const seenKey = `kd_planner_popup_${owner}_${today}`;
  const [seen, setSeen] = React.useState(() => { try { return JSON.parse(localStorage.getItem(seenKey) || "[]"); } catch { return []; } });
  const [open, setOpen] = React.useState(() => { try { const saved = localStorage.getItem("kd_planner_dock_open"); return saved == null ? getUiMode() !== "light-new" : saved !== "0"; } catch { return getUiMode() !== "light-new"; } });
  const popups = React.useMemo(() => popupItems(all || []).filter(item => !seen.includes(item.occKey)), [all, seen]);
  const todays = React.useMemo(() => todayItems(all || []), [all,today]);
  const upcoming = React.useMemo(()=>homeSlot ? expandOccurrences(all || [],shiftKey(today,1),shiftKey(today,7)).filter(item=>!item.done).slice(0,4) : [],[all,today,homeSlot]);
  React.useEffect(() => { // 브라우저 알림(허용한 경우): 하루 한 번
    try {
      if (!all || typeof Notification === "undefined" || Notification.permission !== "granted") return;
      const key = `kd_planner_notified_${owner}`;
      const pending = todays.filter(item => !item.done);
      if (!pending.length || localStorage.getItem(key) === today) return;
      localStorage.setItem(key, today);
      new Notification("KDTIME 오늘 할 일", { body: `${pending[0].title}${pending.length > 1 ? ` 외 ${pending.length - 1}건` : ""}`, tag: "kd-planner" });
    } catch { /* 화면 창으로도 보입니다 */ }
  }, [all, owner, today, todays]);
  const closePopup = () => { const next = [...seen, ...popups.map(item => item.occKey)]; setSeen(next); try { localStorage.setItem(seenKey, JSON.stringify(next)); } catch { /* ignore */ } };
  const closeAll = useCloseNotices();
  if (!owner || !all) return null;
  const toggleDock = () => setOpen(value => { try { localStorage.setItem("kd_planner_dock_open", value ? "0" : "1"); } catch { /* ignore */ } return !value; });
  const pending = todays.filter(item => !item.done).length;
  return <>
    <style dangerouslySetInnerHTML={{ __html: CSS }} />
    {popups.length > 0 && <NoticeItem kind="planner" title="마감이 다가오는 일정" detail={`${popups.length}건`}>
      <div className="kdp-list">{popups.map(item => <ItemRow key={item.occKey} item={item} onToggle={toggleDone} />)}</div>
      <div className="ki-actions">
        <button type="button" data-kdn-bare onClick={closePopup}>일정을 확인했어요</button>
        <button type="button" data-kdn-bare className="ki-main" onClick={() => { closeAll(); onOpen?.(); }}>내 일정 열기</button>
      </div>
    </NoticeItem>}
    {taskSlot
      ? <TodayTasks slot={taskSlot} homeSlot={homeSlot} upcoming={upcoming} items={todays} pending={pending} onToggle={toggleDone} onOpen={onOpen} />
      : getUiMode() !== "light-new" && todays.length > 0 && <aside className={`kdp-dock${open ? " is-open" : ""}`} aria-label="오늘 할 일">
      <button type="button" data-kdn-bare className="kdp-dock-hd" aria-expanded={open} onClick={toggleDock}><CalendarDays size={16} /><b>오늘 할 일</b><em className={pending ? "" : "ok"}>{pending ? `${pending}건 남음` : "모두 끝냄"}</em><span className="sp" />{open ? <ChevronDown size={16} /> : <ChevronUp size={16} />}</button>
      {open && <div className="kdp-dock-body">
        <div className="kdp-list">{todays.map(item => <ItemRow key={item.occKey} item={item} compact onToggle={toggleDone} showDate={item.overdue} />)}</div>
        {onOpen && <button type="button" data-kdn-bare className="kdp-dock-go" onClick={onOpen}>내 일정 전체 보기 →</button>}
      </div>}
    </aside>}
  </>;
}

function PlannerPrint({ view, period, periodName, dates, byDate, school, cells, agenda, sent, nameOf }) {
  const send = view === "sent", list = view === "list";
  const month = !send && !list && period === "month";
  const eventsOf = key => [
    ...(school[key] || []).map(title => ({ date:key, title, school:true })),
    ...(byDate[key] || []),
  ];
  const events = send ? sent : list ? agenda : dates.flatMap(eventsOf);
  const heading = send ? "보낸 일정" : list ? "할 일 목록" : periodName;
  const fmt = e => e.school ? "학사일정" : e.shared ? "받은 일정" : "내 일정";
  return <RecordWorkspacePrint title={heading} subtitle={month && events.length ? "월간 일정 · 상세 목록은 다음 쪽" : `총 ${events.length}건`}>
    {month && <table className="month"><thead><tr>{WEEK.map(d => <th key={d}>{d}</th>)}</tr></thead>
      <tbody>{Array.from({ length:6 }, (_,i) => <tr key={i}>{cells.slice(i*7,i*7+7).map(cell => {
        const entries = cell.inMonth ? eventsOf(cell.key) : [];
        return <td key={cell.key} className={cell.inMonth ? "" : "outside"}><b>{cell.day}</b>
          {entries.slice(0,3).map((e,j) => <span key={j} className={e.done ? "finished" : e.school ? "school" : e.shared ? "received" : "mine"}>{e.time} {e.title}</span>)}
          {entries.length > 3 && <span>외 {entries.length-3}건</span>}
        </td>;
      })}</tr>)}</tbody>
    </table>}
    {(!month || events.length > 0) && <section className={month ? "next" : ""}>
      {month && <h2>{heading} 상세 일정 · {events.length}건</h2>}
      <table>
        <colgroup><col style={{width:"14%"}}/><col style={{width:"10%"}}/><col style={{width:"12%"}}/><col/><col style={{width:"25%"}}/><col style={{width:"11%"}}/></colgroup>
        <thead><tr><th>날짜</th><th>시각</th><th>구분</th><th>일정</th><th>{send ? "받는 사람" : "메모"}</th><th>{send ? "완료 인원" : "상태"}</th></tr></thead>
        <tbody>{events.map((e,i) => <tr key={i}>
          <td>{e.date}</td><td>{e.time || "–"}</td><td>{send ? "보낸 일정" : fmt(e)}</td><td className="left">{e.title}</td>
          <td className="left">{send ? e.to.map(id => nameOf[id] || id.replace(/^\w+\./,"")).join(", ") : e.memo || "–"}</td>
          <td>{send ? e.to.filter(id => e.doneBy[id]).length+"/"+e.to.length : e.school ? "–" : e.done ? "완료" : "미완료"}</td>
        </tr>)}
          {!events.length && <tr><td colSpan={6}>표시할 일정이 없습니다.</td></tr>}
        </tbody>
      </table>
    </section>}
  </RecordWorkspacePrint>;
}

const RESUME_KEY = "kd_planner_theme_resume";
// 테마 전환 시 같은 창·같은 계정에서만 한 번 복원합니다. 일정 내용은 보관하지 않습니다.
export function plannerResume(owner) {
  try {
    const saved = JSON.parse(sessionStorage.getItem(RESUME_KEY));
    if (!owner || saved?.owner !== owner || saved.target !== getUiMode()
        || !(Math.abs(Date.now() - saved.stamp) < 120000)
        || !["month", "week", "day"].includes(saved.period)
        || !["month", "list", "sent"].includes(saved.view)
        || dateKey(new Date(saved.selected + "T00:00:00")) !== saved.selected) return null;
    return saved;
  } catch { return null; }
}

export default function TeacherPlanner({ owner, ownerName = "", calendar, showToast, canAssign = false, recipients = [], initialDraft = null, initialDate = "" }) {
  const { items, assigns, received, all, savePersonal, saveShared, toggleDone } = usePlannerData(owner, true);
  const now = new Date();
  const todayKey = dateKey(now);
  const host = React.useRef(null);
  const [resume] = React.useState(() => initialDraft || initialDate ? null : plannerResume(owner));
  const [period, setPeriod] = React.useState(resume?.period || "month");
  const [selected, goDate] = React.useState(initialDraft?.date || initialDate || resume?.selected || todayKey);
  const cursor = { y: +selected.slice(0, 4), m: +selected.slice(5, 7) - 1 };
  const [view, setView] = React.useState(() => {
    if (initialDate || initialDraft) return "month";
    try {
      const saved = resume?.view || localStorage.getItem("kd_planner_view");
      return saved === "list" || (canAssign && saved === "sent") ? saved : "month";
    } catch { return "month"; }
  });
  React.useEffect(() => {
    try { sessionStorage.removeItem(RESUME_KEY); } catch { /* 세션 저장소 차단 */ }
    const remember = () => {
      if (!host.current || host.current.closest('[hidden],[aria-hidden="true"]')) return;
      try {
        const target = localStorage.getItem("kd_ui_mode");
        if (target && target !== getUiMode()) {
          sessionStorage.setItem(RESUME_KEY, JSON.stringify({ owner, selected, period, view, target, stamp: Date.now() }));
        }
      } catch { /* 세션 저장소 차단 */ }
    };
    window.addEventListener("pagehide", remember);
    return () => window.removeEventListener("pagehide", remember);
  }, [owner, selected, period, view]);
  const [form, setForm] = React.useState(null);
  const [busy, setBusy] = React.useState(false);
  const [perm, setPerm] = React.useState(() => (typeof Notification === "undefined" ? "unsupported" : Notification.permission));
  const school = React.useMemo(() => schoolEventsByDate(calendar), [calendar]);
  const cells = monthCells(cursor.y, cursor.m);
  const occ = React.useMemo(() => expandOccurrences(all || [], cells[0].key, cells[41].key), [all, cells[0].key]); // eslint-disable-line react-hooks/exhaustive-deps
  const byDate = React.useMemo(() => occ.reduce((map, item) => { (map[item.date] = map[item.date] || []).push(item); return map; }, {}), [occ]);
  const agenda = React.useMemo(() => expandOccurrences(all || [], shiftKey(todayKey, -14), shiftKey(todayKey, 60)).filter(item => item.date >= todayKey || (!item.done && item.repeat === "none")).map(item => ({ ...item, diff: dayNo(item.date) - dayNo(todayKey) })), [all, todayKey]);
  const sent = React.useMemo(() => assigns.filter(item => item.from.owner === owner).sort((a, b) => b.date.localeCompare(a.date)), [assigns, owner]);
  const nameOf = React.useMemo(() => Object.fromEntries(recipients.map(r => [r.owner, r.name])), [recipients]);
  const switchView = value => { setView(value); try { localStorage.setItem("kd_planner_view", value); } catch { /* ignore */ } };

  // Ctrl+K에서 "11/5 협의회"처럼 적어 들어오면 그 내용으로 추가 창을 바로 엽니다.
  React.useEffect(() => { if (initialDraft?.nonce) { const d = initialDraft; setForm({ date: d.date || todayKey, time: d.time || "", title: d.title || "", memo: d.memo || "", remind: 1, color: "orange", repeat: "none", links: [], files: [], important: false }); if (d.date) goDate(d.date); } }, [initialDraft?.nonce]); // eslint-disable-line react-hooks/exhaustive-deps
  const newItem = (date, assign = false) => setForm({ date: date || selected, time: "", title: "", memo: "", remind: 1, color: "orange", repeat: "none", links: [], files: [], important: false, ...(assign ? { assign: true, to: [] } : {}) });
  const openSent = item => { if (item && item.from.owner === owner) setForm({ ...item, original: item, assign: true }); };
  const editItem = item => {
    if (item.shared) { if (item.from.owner === owner) openSent(assigns.find(a => a.id === item.id)); return; }
    const base = (items || []).find(entry => entry.id === item.id);
    if (base) setForm({ ...base, original: base });
  };
  const isNew = form && !(form.assign ? assigns.some(a => a.id === form.id) : (items || []).some(entry => entry.id === form.id));
  const save = async draft => {
    setBusy(true);
    let ok, failure;
    if (draft.assign) {
      const entry = normalizeAssign({ ...draft, from: draft.from?.owner ? draft.from : { owner, name: ownerName }, toLabel: `${(draft.to || []).length}명` });
      ok = await saveShared(list => saveAssignment(list, draft.original, entry, owner), error => { failure = error; });
    } else {
      const entry = normalizeItem(draft);
      ok = await savePersonal(list => [...list.filter(e => e.id !== entry.id), entry], ownerName);
    }
    setBusy(false);
    if (!ok) { showToast?.(failure || "저장하지 못했어요. 다시 시도해 주세요.", "error"); return; }
    for (const file of draft.original?.files || []) {
      if (!draft.files.includes(file)) deleteClassroomAttachment(file.path || file.dataKey)?.catch?.(() => {});
    }
    showToast?.(draft.assign ? `${(draft.to || []).length}명에게 일정을 보냈어요.` : "내 일정을 저장했어요.", "success");
    goDate(draft.date); setForm(null);
  };
  const remove = async () => {
    // 내 일정: 바로 지우고 알림의 '되돌리기'로 살립니다. 보낸 일정은 받은 사람 달력에서도 사라지니 한 번 묻습니다.
    if (form.assign && !window.confirm("보낸 일정을 취소할까요? 받은 선생님 달력에서도 사라져요.")) return;
    setBusy(true);
    const removed = form.assign ? null : (items || []).find(e => e.id === form.id);
    const ok = form.assign ? await saveShared(list => cancelAssignment(list, form.original, owner), message => showToast?.(message, "error")) : await savePersonal(list => list.filter(e => e.id !== form.id));
    setBusy(false);
    if (!ok) return;
    if (form.assign) Array.from(new Set([...form.original.files, ...form.files])).forEach(file => deleteClassroomAttachment(file.path || file.dataKey)?.catch?.(() => {}));
    setForm(null);
    showToast?.(form.assign ? "보낸 일정을 취소했어요." : `'${form.title}' 일정을 지웠어요.`, "success", removed ? { label: "되돌리기", onClick: () => savePersonal(list => [...list.filter(e => e.id !== removed.id), removed]) } : null);
  };
  const exportIcs = () => {
    const blob = new Blob([plannerIcs([...(items || []), ...received], `KDTIME ${ownerName || "내"} 일정`)], { type: "text/calendar;charset=utf-8" });
    const anchor = document.createElement("a");
    anchor.href = URL.createObjectURL(blob); anchor.download = "KDTIME_내일정.ics";
    document.body.appendChild(anchor); anchor.click(); anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(anchor.href), 2000);
  };
  const askPermission = async () => { try { setPerm(await Notification.requestPermission()); } catch { setPerm("denied"); } };
  const dayItems = byDate[selected] || [];
  const daySchool = school[selected] || [];
  const selDate = new Date(`${selected}T00:00:00`);
  const periodDates = period === "day" ? [selected] : period === "week"
    ? Array.from({ length: 7 }, (_, i) => shiftKey(selected, i - selDate.getDay()))
    : cells.filter(c => c.inMonth).map(c => c.key);
  const periodName = period === "month" ? `${cursor.y}년 ${cursor.m + 1}월` : period === "day"
    ? `${selDate.getFullYear()}년 ${selDate.getMonth() + 1}월 ${selDate.getDate()}일`
    : periodDates[0].replaceAll("-", ".") + " – " + periodDates[6].slice(periodDates[0].slice(0, 4) === periodDates[6].slice(0, 4) ? 5 : 0).replaceAll("-", ".");
  const stepPeriod = n => goDate(movePlannerDate(selected, period, n));
  // 홈에 뜨는 학교 마감(생기부 제출 마감 · 시험 뒤 성적 확인 기간 끝)도 '7일 안 마감'에 넣어요
  const schoolDue = (() => { const out = []; const t0 = new Date(); t0.setHours(0, 0, 0, 0); const diffOf = iso => Math.round((new Date(`${iso}T00:00:00`) - t0) / 86400000);
    const rec = RECORD_DEADLINES[RECORD_DEADLINES.length - 1]; if (rec) out.push({ label: rec.label, date: rec.date, diff: diffOf(rec.date) });
    const ex = examPeriodFromCalendar(calendar); if (ex) { const iso = ex.checkEnd; out.push({ label: `${ex.label} 성적 확인 기간 끝`, date: iso, diff: diffOf(iso) }); }
    return out.filter(x => x.diff >= 0 && x.diff <= 7); })();
  const stats = { today: agenda.filter(i => i.diff === 0 && !i.done).length, week: agenda.filter(i => i.diff >= 0 && i.diff <= 7 && !i.done).length + schoolDue.length, late: agenda.filter(i => i.diff < 0 && !i.done).length, recv: received.filter(i => !i.done).length };

  if (!owner) return <div className="kdp"><style dangerouslySetInnerHTML={{ __html: CSS }} /><div className="kdp-empty">선생님 계정으로 로그인하면 내 일정을 쓸 수 있어요.</div></div>;
  // 목록 보기: 날짜별로 묶기
  const agendaGroups = agenda.reduce((list, item) => { const last = list[list.length - 1]; if (last && last[0] === item.date) last[1].push(item); else list.push([item.date, [item]]); return list; }, []);
  return <div className="kdp" ref={host}>
    <style dangerouslySetInnerHTML={{ __html: CSS }} />
    {all != null && <PlannerPrint view={view === "sent" && !canAssign ? "month" : view} period={period} periodName={periodName} dates={periodDates}
      byDate={byDate} school={school} cells={cells} agenda={agenda} sent={sent} nameOf={nameOf} />}
    <section className="kdp-head">
      <div className="t"><b><ToolMark tool="planner"/>내 일정</b><small>나만 보는 일정이에요. 링크·파일도 붙일 수 있어요(학생 개인정보는 적지 마세요).</small></div>
      <div className="acts">
        {perm === "default" && <button type="button" className="kdp-btn" onClick={askPermission}><Bell size={15} />브라우저 알림 켜기</button>}
        {perm === "granted" && <span className="kdp-perm"><BellRing size={14} />브라우저 알림 켜짐</span>}
        <button type="button" className="kdp-btn kdp-print" disabled={all == null} onClick={() => window.print()} title="보고 있는 기간의 일정 인쇄 또는 PDF 저장"><Printer size={15}/>인쇄·PDF</button>
        <button type="button" className="kdp-btn" onClick={exportIcs} title="휴대폰·구글·아웃룩 캘린더로 가져갈 수 있는 .ics 파일"><Download size={15} />캘린더 파일(.ics)</button>
        {canAssign && <button type="button" className="kdp-btn" onClick={() => newItem(selected, true)}><Send size={15} />일정 보내기</button>}
        <button type="button" className="kdp-btn pri" onClick={() => newItem()}><Plus size={15} />일정 추가</button>
      </div>
    </section>
    <section className="kdp-stats">
      <div className={stats.today ? "hot" : ""}><small>오늘 할 일</small><b>{stats.today}</b></div>
      <div title={schoolDue.length ? `학교 마감 포함: ${schoolDue.map(x => `${x.label} ${dLabel(x.diff)}`).join(", ")}` : undefined}><small>7일 안 마감</small><b>{stats.week}</b>{schoolDue.length > 0 && <em className="kdp-due">{schoolDue.map(x => `${x.label} ${dLabel(x.diff)}`).join(" · ")}</em>}</div>
      <div className={stats.late ? "late" : ""}><small>지났는데 안 끝냄</small><b>{stats.late}</b></div>
      <div className={stats.recv ? "recv" : ""}><small>받은 일정(남음)</small><b>{stats.recv}</b></div>
    </section>
    <div className="kdp-views" role="tablist" aria-label="보기"><button type="button" data-kdn-bare role="tab" aria-selected={view === "month"} onClick={() => switchView("month")}><CalendarDays size={15} />달력</button><button type="button" data-kdn-bare role="tab" aria-selected={view === "list"} onClick={() => switchView("list")}><List size={15} />할 일 목록</button>{canAssign && <button type="button" data-kdn-bare role="tab" aria-selected={view === "sent"} onClick={() => switchView("sent")}><Send size={15} />보낸 일정 {sent.length > 0 && <small>{sent.length}</small>}</button>}</div>

    {all == null ? <LoadState title="내 일정" compact/> : view === "list" ? <section className="kdp-agenda">
      {agendaGroups.length ? agendaGroups.map(([date, list]) => { const d = new Date(`${date}T00:00:00`); const diff = dayNo(date) - dayNo(todayKey); return <div key={date} className={`grp${diff < 0 ? " late" : diff === 0 ? " today" : ""}`}>
        <div className="gh"><b>{d.getMonth() + 1}월 {d.getDate()}일 ({WEEK[d.getDay()]})</b><em>{dLabel(diff)}</em>{(school[date] || []).map((label, i) => <span key={i} className="sch" title={label}>{label}</span>)}</div>
        <div className="kdp-list">{list.map(item => <ItemRow key={item.occKey} item={item} onToggle={toggleDone} onOpen={editItem} />)}</div>
      </div>; }) : <div className="kdp-empty">앞으로 60일 안에 일정이 없어요. ‘일정 추가’로 적어 보세요.</div>}
    </section> : view === "sent" && canAssign ? <section className="kdp-agenda">
      {sent.length ? sent.map(item => { const doneCount = item.to.filter(o => item.doneBy[o]).length; return <div key={item.id} className="kdp-sent">
        <div className="top"><b>{item.title}</b><em>{item.date.slice(5).replace("-", "/")}{item.time ? ` ${item.time}` : ""} · {dLabel(dayNo(item.date) - dayNo(todayKey))}</em><span className="sp" /><button type="button" className="kdp-btn sm" onClick={() => openSent(item)}>고치기</button></div>
        <div className="prog"><span><i style={{ width: `${item.to.length ? (doneCount / item.to.length) * 100 : 0}%` }} /></span><small>끝냄 {doneCount}/{item.to.length}명</small></div>
        <div className="who">{item.to.map(o => <em key={o} className={item.doneBy[o] ? "ok" : ""}>{item.doneBy[o] && <Check size={11} strokeWidth={3} />}{nameOf[o] || o.replace(/^\w+\./, "")}</em>)}</div>
      </div>; }) : <div className="kdp-empty"><Users size={16} /> 아직 보낸 일정이 없어요. ‘일정 보내기’로 협의회·제출 마감을 선생님들 달력에 넣어 보세요.</div>}
    </section> : <div className="kdp-main">
      <section className="kdp-cal">
        <div className="kdp-cal-hd">
          <button type="button" data-kdn-bare aria-label={period === "month" ? "이전 달" : period === "week" ? "이전 주" : "이전 날"} onClick={() => stepPeriod(-1)}><ChevronLeft size={18} /></button>
          <b>{periodName}</b>
          <button type="button" data-kdn-bare aria-label={period === "month" ? "다음 달" : period === "week" ? "다음 주" : "다음 날"} onClick={() => stepPeriod(1)}><ChevronRight size={18} /></button>
          <button type="button" data-kdn-bare className="today" onClick={() => goDate(todayKey)}>오늘</button>
          <div className="kdp-period" role="group" aria-label="달력 기간">
            {[["month","월"],["week","주"],["day","일"]].map(([key,label]) => <button key={key} type="button" data-kdn-bare aria-pressed={period === key} onClick={() => setPeriod(key)}>{label}</button>)}
          </div>
        </div>
        {period !== "month" ? <div className="kdp-period-list">
          {periodDates.map(key => { const d = new Date(key + "T00:00:00"); const mine = byDate[key] || []; const schoolItems = school[key] || [];
            return <article key={key} className={key === selected ? "selected" : ""}>
              <button type="button" data-kdn-bare onClick={() => goDate(key)} aria-pressed={key === selected}>
                <b>{d.getMonth()+1}월 {d.getDate()}일 ({WEEK[d.getDay()]})</b>
                <span>{[...schoolItems.map((s,i) => <em key={i}>{s}</em>),
                  ...mine.map(x => <em key={x.occKey} style={{"--tone":colorOf(x)}}>{x.done ? "✓ " : ""}{x.time} {x.title}</em>)]}
                  {!schoolItems.length && !mine.length && "일정 없음"}
                </span>
              </button>
              <button type="button" data-kdn-bare onClick={() => newItem(key)} aria-label={key+" 일정 추가"}><Plus size={17}/></button>
            </article>;
          })}
        </div> : <div className="kdp-grid" style={{ "--weeks": cells.length / 7 }}>{WEEK.map((w, i) => <span key={w} className={`wd w${i}`}>{w}</span>)}
          {cells.map(cell => { const mine = byDate[cell.key] || []; const sch = school[cell.key] || []; const left = mine.filter(i => !i.done).length; return <button key={cell.key} type="button" data-kdn-bare className={`cell w${cell.weekday}${cell.inMonth ? "" : " out"}${cell.key === todayKey ? " is-today" : ""}${cell.key === selected ? " is-sel" : ""}`} aria-pressed={cell.key === selected} onClick={() => goDate(cell.key)} onDoubleClick={() => newItem(cell.key)}>
            <span className="d">{cell.day}{mine.length > 0 && left === 0 && <Check size={12} strokeWidth={3} className="alldone" />}</span>
            {sch.slice(0, 1).map((label, i) => <span key={i} className="sch" title={label}>{label}</span>)}
            {mine.slice(0, 2).map(item => <span key={item.occKey} title={item.title} className={`me${item.done ? " done" : ""}`} style={{ "--c": colorOf(item) }}>{item.done ? "✓ " : item.important ? "★ " : ""}{item.title}</span>)}
            {(mine.length > 2 || sch.length > 1) && <span className="more">+{Math.max(0, mine.length - 2) + Math.max(0, sch.length - 1)}</span>}
          </button>; })}
        </div>}
        <p className="kdp-legend"><span className="sch">학사일정</span><span className="me" style={{ "--c": COLOR_HEX.orange }}>내 일정</span><span className="me" style={{ "--c": SHARED_COLOR }}>받은 일정</span><span className="me done" style={{ "--c": COLOR_HEX.green }}>✓ 끝냄</span>{period === "month" && <small>날짜를 두 번 누르면 바로 추가</small>}</p>
      </section>
      <section className="kdp-day">
        {(() => { const doneN = dayItems.filter(item => item.done).length; const pct = dayItems.length ? Math.round((doneN / dayItems.length) * 100) : 0; const diff = dayNo(selected) - dayNo(todayKey);
          return <DetailHero compact tone={selected === todayKey ? "r" : diff < 0 ? "k" : "w"} chip={selected === todayKey ? "오늘" : dLabel(diff)} chipIcon={<CalendarDays aria-hidden="true" />} title={`${selDate.getMonth() + 1}월 ${selDate.getDate()}일 ${WEEK[selDate.getDay()]}요일`} sub={daySchool.length ? daySchool.join(" · ") : ""}
            ring={{ value: pct, label: dayItems.length ? `${doneN}/${dayItems.length}` : "0", small: "끝냄", aria: `일정 ${dayItems.length}개 중 ${doneN}개 끝냄` }}
            stats={[["내 일정", `${dayItems.length}개`], ["끝냄", `${doneN}개`], ["남음", `${dayItems.length - doneN}개`, dayItems.length - doneN > 0 && diff <= 0]]}
            action={{ label: "이 날 일정 추가", onClick: () => newItem(selected) }} />; })()}
        {dayItems.length ? <div className="kdp-list">{dayItems.map(item => <div key={item.occKey} className="kdp-day-item"><ItemRow item={item} onToggle={toggleDone} onOpen={editItem} /><a className="gcal" href={googleCalendarUrl(item)} target="_blank" rel="noopener noreferrer" title="구글 캘린더에 추가"><ExternalLink size={12} />구글 캘린더</a></div>)}</div> : <div className="kdp-empty">이 날 일정이 없어요.</div>}
      </section>
    </div>}
    {form && <ItemForm form={form} setForm={setForm} isNew={isNew} assignMode={!!form.assign} recipients={recipients} owner={owner} ownerName={ownerName} busy={busy} onSave={save} onDelete={remove} onClose={() => setForm(null)} />}
  </div>;
}

const CSS = `
.kdp{display:grid;gap:14px;color:var(--kdn-ink,#1f2937)}
.kdp-head{display:flex;flex-wrap:wrap;align-items:center;gap:12px 16px;padding:16px 18px;border-radius:16px;border:1px solid var(--kdn-line,#e2e8f0);background:var(--kdn-surface,#fff)}
.kdp-head .t{display:grid;gap:3px;flex:1 1 280px}.kdp-head .t b{font-size:19px;font-weight:800}.kdp-head .t small{font-size:13.5px;line-height:1.5;color:var(--kdn-muted,#64748b)}
.kdp-head .acts{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
.kdp-btn{display:inline-flex;align-items:center;gap:6px;min-height:38px;padding:0 14px;border-radius:10px;border:1px solid var(--kdn-line,#d5dbe3);background:var(--kdn-surface,#fff);color:var(--kdn-ink,#1f2937);font:inherit;font-size:14px;font-weight:700;cursor:pointer;white-space:nowrap}
.kdp-btn.pri{background:var(--kdn-accent,#ea580c);border-color:var(--kdn-accent,#ea580c);color:#fff}.kdp-btn.sm{min-height:32px;padding:0 10px;font-size:13px}.kdp-btn.del{color:#b91c1c}.kdp-btn:disabled{opacity:.5;cursor:default}
.kdp-perm{display:inline-flex;align-items:center;gap:5px;padding:5px 10px;border-radius:99px;background:color-mix(in srgb,#16a34a 13%,transparent);color:#15803d;font-size:12.5px;font-weight:800}
.kdp-stats{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px}
.kdp-stats div{display:grid;gap:2px;padding:12px 16px;border-radius:14px;border:1px solid var(--kdn-line,#e2e8f0);background:var(--kdn-surface,#fff)}
.kdp-stats small{font-size:12.5px;font-weight:800;color:var(--kdn-muted,#64748b)}.kdp-stats .kdp-due{font-style:normal;font-size:13px;font-weight:700;color:#b45309;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.kdp-stats b{font-size:24px;font-weight:850;line-height:1.1}
.kdp-stats .hot{border-color:color-mix(in srgb,#ea580c 45%,var(--kdn-line,#e2e8f0))}.kdp-stats .hot b{color:#ea580c}.kdp-stats .late{border-color:color-mix(in srgb,#dc2626 45%,var(--kdn-line,#e2e8f0))}.kdp-stats .late b{color:#dc2626}.kdp-stats .recv{border-color:color-mix(in srgb,#7c3aed 45%,var(--kdn-line,#e2e8f0))}.kdp-stats .recv b{color:#7c3aed}
.kdp-views{display:inline-flex;gap:4px;padding:4px;border-radius:12px;background:var(--kdn-surface-2,#f1f5f9);border:1px solid var(--kdn-line,#e2e8f0);justify-self:start}
.kdp-views button{display:inline-flex;align-items:center;gap:6px;min-height:36px;padding:0 14px;border:0;border-radius:9px;background:transparent;font:inherit;font-size:14px;font-weight:700;color:var(--kdn-muted,#64748b);cursor:pointer}
.kdp-views button[aria-selected="true"]{background:var(--kdn-surface,#fff);color:var(--kdn-ink,#111827);box-shadow:0 1px 4px rgba(15,23,42,.14)}.kdp-views small{padding:0 7px;border-radius:99px;background:var(--kdn-surface-2,#e2e8f0);font-size:12px}
.kdp-main{display:grid;grid-template-columns:minmax(0,1.7fr) minmax(280px,1fr);gap:14px;align-items:start}
.kdp-cal,.kdp-day,.kdp-agenda{display:grid;gap:10px;padding:16px;border-radius:16px;border:1px solid var(--kdn-line,#e2e8f0);background:var(--kdn-surface,#fff);min-width:0}
.kdp-cal-hd{display:flex;align-items:center;gap:8px}.kdp-cal-hd b{font-size:17px;font-weight:850;min-width:110px;text-align:center}
.kdp-cal-hd button{display:grid;place-items:center;min-width:34px;height:34px;border-radius:9px;border:1px solid var(--kdn-line,#d5dbe3);background:transparent;color:inherit;cursor:pointer;font:inherit;font-size:13px;font-weight:800}.kdp-cal-hd .today{margin-left:auto;padding:0 12px}
.kdp-grid{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:4px}
.kdp-grid .wd{text-align:center;font-size:12.5px;font-weight:800;color:var(--kdn-muted,#64748b);padding:2px 0}.kdp-grid .w0{color:#dc2626}.kdp-grid .w6{color:#2563eb}
.kdp-grid .cell{display:flex;flex-direction:column;align-items:stretch;gap:2px;min-height:88px;padding:5px;border-radius:10px;border:1.5px solid transparent;background:var(--kdn-surface-2,#f8fafc);font:inherit;color:inherit;text-align:left;cursor:pointer;min-width:0;overflow:hidden}
.kdp-grid .cell:hover{border-color:var(--kdn-line,#cbd5e1)}.kdp-grid .cell.out{opacity:.42}
.kdp-grid .cell .d{display:flex;align-items:center;gap:3px;font-size:13px;font-weight:800}.kdp-grid .cell.w0 .d{color:#dc2626}.kdp-grid .cell.w6 .d{color:#2563eb}.kdp-grid .alldone{color:#16a34a}
.kdp-grid .cell.is-today .d::before{content:"";display:none}
.kdp-grid .cell.is-today{box-shadow:inset 0 3px 0 var(--kdn-accent,#ea580c)}.kdp-grid .cell.is-today .d{color:var(--kdn-accent,#ea580c)}
.kdp-grid .cell.is-sel{border-color:var(--kdn-accent,#ea580c);background:color-mix(in srgb,var(--kdn-accent,#ea580c) 8%,var(--kdn-surface,#fff))}
.kdp .sch,.kdp .me{display:block;padding:1px 6px;border-radius:5px;font-size:11.5px;font-weight:700;line-height:1.45;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.kdp .sch{background:color-mix(in srgb,#64748b 14%,transparent);color:var(--kdn-ink-soft,#334155)}
.kdp .me{background:color-mix(in srgb,var(--c) 16%,transparent);color:var(--c);border-left:3px solid var(--c)}.kdp .me.done{text-decoration:line-through;opacity:.6}
.kdp-grid .more{font-size:11px;font-weight:800;color:var(--kdn-muted,#64748b)}
.kdp-legend{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin:0}.kdp-legend small{font-size:12px;color:var(--kdn-muted,#64748b)}
.kdp-day-hd{display:flex;align-items:center;gap:8px}.kdp-day-hd b{font-size:16px;font-weight:850}.kdp-day-hd em{font-style:normal;padding:2px 8px;border-radius:99px;background:var(--kdn-accent,#ea580c);color:#fff;font-size:12px;font-weight:800}.kdp-day-hd .sp{flex:1}
.kdp-school{display:flex;flex-wrap:wrap;gap:6px}.kdp-school span{display:inline-flex;align-items:center;gap:5px;padding:4px 10px;border-radius:99px;background:var(--kdn-surface-2,#f1f5f9);font-size:12.5px;font-weight:700}
.kdp-list{display:grid;gap:8px}
.kdp-day-item{display:grid;gap:4px}.kdp-day-item .gcal{justify-self:end;display:inline-flex;align-items:center;gap:4px;font-size:12px;font-weight:700;color:var(--kdn-muted,#64748b);text-decoration:none}
.kdp-item{display:grid;grid-template-columns:26px minmax(0,1fr);gap:10px;align-items:start;padding:11px 13px;border-radius:12px;border:1px solid color-mix(in srgb,var(--c) 45%,var(--kdn-line,#e2e8f0));background:color-mix(in srgb,var(--c) 6%,var(--kdn-surface,#fff))}
.kdp-item.compact{padding:8px 10px;gap:8px}
.kdp-item .chk{display:grid;place-items:center;width:24px;height:24px;margin-top:1px;border-radius:7px;border:2px solid var(--c);background:transparent;color:#fff;cursor:pointer}.kdp-item .chk[aria-pressed="true"]{background:var(--c)}
.kdp-item .body{display:grid;gap:4px;min-width:0}
.kdp-item b{display:flex;flex-wrap:wrap;align-items:center;gap:5px;font-size:14.5px;font-weight:800;line-height:1.4}.kdp-item b.click{cursor:pointer}.kdp-item b.click:hover{text-decoration:underline}
.kdp-item .star{color:#f59e0b}.kdp-item time{color:var(--c)}.kdp-item .when{padding:0 6px;border-radius:5px;background:var(--kdn-surface-2,#f1f5f9);font-size:12px;color:var(--kdn-muted,#64748b)}
.kdp-item .tags{display:flex;flex-wrap:wrap;gap:5px}.kdp-item .tags em{display:inline-flex;align-items:center;gap:3px;padding:1px 8px;border-radius:99px;background:var(--kdn-surface-2,#f1f5f9);font-style:normal;font-size:11.5px;font-weight:800;color:var(--kdn-muted,#64748b)}
.kdp-item .tags em.today{background:#ea580c;color:#fff}.kdp-item .tags em.late{background:color-mix(in srgb,#dc2626 14%,transparent);color:#b91c1c}.kdp-item .tags em.from{background:color-mix(in srgb,#7c3aed 13%,transparent);color:#6d28d9}
.kdp-item p{margin:0;font-size:13px;white-space:pre-wrap;color:var(--kdn-ink-soft,#334155)}
.kdp-item .atts{display:flex;flex-wrap:wrap;gap:5px}.kdp-item .atts a,.kdp-item .atts button{display:inline-flex;align-items:center;gap:4px;max-width:100%;padding:3px 9px;border-radius:8px;border:1px solid var(--kdn-line,#d5dbe3);background:var(--kdn-surface-2,#f8fafc);color:var(--kdn-ink,#1f2937);font:inherit;font-size:12.5px;font-weight:700;text-decoration:none;cursor:pointer;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.kdp-item.done b{text-decoration:line-through;color:var(--kdn-muted,#64748b)}.kdp-item.done{opacity:.75}
.kdp-agenda .grp{display:grid;gap:8px;padding-bottom:12px;border-bottom:1px solid var(--kdn-line,#e2e8f0)}.kdp-agenda .grp:last-child{border-bottom:0;padding-bottom:0}
.kdp-agenda .gh{display:flex;flex-wrap:wrap;align-items:center;gap:8px}.kdp-agenda .gh b{font-size:15px;font-weight:850}.kdp-agenda .gh em{font-style:normal;padding:1px 9px;border-radius:99px;background:color-mix(in srgb,#2563eb 13%,transparent);color:#1d4ed8;font-size:12px;font-weight:800}
.kdp-agenda .grp.today .gh em{background:#ea580c;color:#fff}.kdp-agenda .grp.late .gh em{background:color-mix(in srgb,#dc2626 14%,transparent);color:#b91c1c}
.kdp-sent{display:grid;gap:8px;padding:14px 16px;border-radius:14px;border:1px solid color-mix(in srgb,#7c3aed 40%,var(--kdn-line,#e2e8f0));background:color-mix(in srgb,#7c3aed 5%,var(--kdn-surface,#fff))}
.kdp-sent .top{display:flex;flex-wrap:wrap;align-items:center;gap:8px}.kdp-sent .top b{font-size:15px;font-weight:850}.kdp-sent .top em{font-style:normal;font-size:12.5px;color:var(--kdn-muted,#64748b)}.kdp-sent .sp{flex:1}
.kdp-sent .prog{display:flex;align-items:center;gap:10px}.kdp-sent .prog span{flex:1;height:8px;border-radius:99px;background:var(--kdn-surface-2,#eef2f7);overflow:hidden}.kdp-sent .prog i{display:block;height:100%;background:#16a34a;border-radius:99px}.kdp-sent .prog small{font-size:12.5px;font-weight:800}
.kdp-sent .who{display:flex;flex-wrap:wrap;gap:5px}.kdp-sent .who em{display:inline-flex;align-items:center;gap:3px;padding:2px 9px;border-radius:99px;background:var(--kdn-surface-2,#f1f5f9);font-style:normal;font-size:12.5px;font-weight:700;color:var(--kdn-muted,#64748b)}.kdp-sent .who em.ok{background:color-mix(in srgb,#16a34a 14%,transparent);color:#15803d}
.kdp-empty{display:flex;align-items:center;justify-content:center;gap:6px;padding:22px;text-align:center;font-size:13.5px;color:var(--kdn-muted,#64748b)}
.kdp-modal-bg{position:fixed;inset:0;z-index:90;display:grid;place-items:center;padding:16px;background:rgba(15,23,42,.45)}
.kdp-modal{width:min(500px,100%);max-height:calc(100vh - 32px);display:grid;grid-template-rows:auto minmax(0,1fr) auto;gap:12px;padding:20px;border-radius:18px;background:var(--kdn-surface,#fff);color:var(--kdn-ink,#1f2937);box-shadow:0 24px 60px rgba(15,23,42,.3);font-family:inherit}
.kdp-modal .scroll{display:grid;gap:12px;overflow:auto;padding-right:2px}
.kdp-modal .hd{display:flex;align-items:center;gap:6px}.kdp-modal .hd b{flex:1;font-size:17px;font-weight:850}.kdp-modal .hd button{display:grid;place-items:center;width:32px;height:32px;border-radius:9px;border:1px solid var(--kdn-line,#d5dbe3);background:transparent;color:inherit;cursor:pointer}
.kdp-modal .hd .star.on{color:#f59e0b;border-color:#f59e0b}
.kdp-modal label{display:grid;gap:5px;font-size:13px;font-weight:800;color:var(--kdn-ink-soft,#334155)}
.kdp-modal input:not([type=checkbox]),.kdp-modal textarea,.kdp-modal select{min-height:38px;padding:7px 10px;border-radius:9px;border:1px solid var(--kdn-line,#d5dbe3);background:var(--kdn-surface,#fff);color:var(--kdn-ink,#1f2937);font:inherit;font-size:14px;font-weight:500;box-sizing:border-box;width:100%}
.kdp-modal .row{display:grid;grid-template-columns:1fr 1fr;gap:10px}
.kdp-modal .hint{font-size:12px;font-weight:600;color:var(--kdn-muted,#64748b)}
.kdp-modal .seg{display:flex;flex-wrap:wrap;gap:5px}.kdp-modal .seg button{min-height:32px;padding:0 11px;border-radius:99px;border:1px solid var(--kdn-line,#d5dbe3);background:transparent;color:inherit;font:inherit;font-size:13px;font-weight:700;cursor:pointer}.kdp-modal .seg button[aria-pressed="true"]{background:var(--kdn-accent,#ea580c);border-color:var(--kdn-accent,#ea580c);color:#fff}
.kdp-modal .colors{display:flex;gap:8px}.kdp-modal .colors button{width:28px;height:28px;border-radius:99px;border:3px solid transparent;background:var(--c);cursor:pointer}.kdp-modal .colors button[aria-pressed="true"]{border-color:var(--kdn-surface,#fff);box-shadow:0 0 0 2px var(--c)}
.kdp-modal .links,.kdp-modal .files{display:flex;flex-wrap:wrap;gap:6px;align-items:center;font-weight:600}
.kdp-modal .chip{display:inline-flex;align-items:center;gap:5px;max-width:100%;padding:4px 6px 4px 10px;border-radius:99px;background:var(--kdn-surface-2,#f1f5f9);font-size:12.5px;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
.kdp-modal .chip button{display:grid;place-items:center;width:20px;height:20px;border:0;border-radius:99px;background:transparent;color:inherit;cursor:pointer}
.kdp-modal .add{display:flex;gap:6px;width:100%}.kdp-modal .add button{min-height:38px;padding:0 12px;border-radius:9px;border:1px solid var(--kdn-line,#d5dbe3);background:var(--kdn-surface-2,#f8fafc);color:inherit;font:inherit;font-size:13px;font-weight:800;cursor:pointer}
.kdp-modal .pick{display:inline-flex;grid-auto-flow:column;align-items:center;gap:6px;min-height:36px;padding:0 12px;border-radius:9px;border:1px dashed var(--kdn-line,#cbd5e1);cursor:pointer;font-size:13px}
.kdp-modal .ft{display:flex;gap:8px;align-items:center}.kdp-modal .ft .sp{flex:1}
.kdp-recip{display:grid;gap:8px;padding:10px;border-radius:12px;background:var(--kdn-surface-2,#f8fafc);font-weight:600}
.kdp-recip .groups{display:flex;flex-wrap:wrap;gap:5px}.kdp-recip .groups button{min-height:30px;padding:0 10px;border-radius:99px;border:1px solid var(--kdn-line,#d5dbe3);background:var(--kdn-surface,#fff);color:inherit;font:inherit;font-size:12.5px;font-weight:800;cursor:pointer}.kdp-recip .groups button[aria-pressed="true"]{background:#7c3aed;border-color:#7c3aed;color:#fff}.kdp-recip .groups small{opacity:.7}
.kdp-recip .names{display:grid;grid-template-columns:repeat(auto-fill,minmax(120px,1fr));gap:4px;max-height:170px;overflow:auto}
.kdp-recip .names label{display:flex;align-items:center;gap:5px;padding:5px 8px;border-radius:8px;font-size:13px;font-weight:700;cursor:pointer}.kdp-recip .names label.is-on{background:color-mix(in srgb,#7c3aed 12%,transparent)}.kdp-recip .names small{font-size:11px;color:var(--kdn-muted,#64748b);font-weight:600}.kdp-recip .none,.kdp-recip .cnt{font-size:12px;color:var(--kdn-muted,#64748b)}
.kdp-pop{width:min(460px,100%)}.kdp-pop .bell{display:grid;place-items:center;width:36px;height:36px;border-radius:11px;background:color-mix(in srgb,#ea580c 14%,transparent);color:#ea580c}
.kdp-pop .sub{margin:0;font-size:13px;color:var(--kdn-muted,#64748b)}.kdp-pop .kdp-list{overflow:auto}
.kdp-dock{position:fixed;right:92px;bottom:22px;z-index:70;width:min(340px,calc(100vw - 24px));border-radius:16px;border:1px solid var(--kdn-line,#e2e8f0);background:var(--kdn-surface,#fff);color:var(--kdn-ink,#1f2937);box-shadow:0 14px 40px rgba(15,23,42,.22);overflow:hidden}
.kdp-dock-hd{display:flex;align-items:center;gap:8px;width:100%;min-height:46px;padding:0 14px;border:0;background:linear-gradient(135deg,#ea580c,#f97316);color:#fff;font:inherit;cursor:pointer;text-align:left}
.kdp-dock-hd b{font-size:14.5px;font-weight:850}.kdp-dock-hd em{font-style:normal;padding:1px 8px;border-radius:99px;background:rgba(255,255,255,.22);font-size:12px;font-weight:800}.kdp-dock-hd em.ok{background:rgba(255,255,255,.35)}.kdp-dock-hd .sp{flex:1}
.kdp-dock-body{display:grid;gap:8px;padding:10px;max-height:min(360px,50vh);overflow:auto}
.kdp-dock-go{justify-self:end;border:0;background:none;font:inherit;font-size:13px;font-weight:800;color:var(--kdn-accent,#ea580c);cursor:pointer}
.kdp-today-trigger{position:relative;display:inline-flex;align-items:center;justify-content:center;gap:6px;min-height:37px;padding:0 10px;background:#e8f4ee;border:1px solid #c5dfd2;font:inherit;font-size:14px;font-weight:700;cursor:pointer;white-space:nowrap}
.kdp-today-trigger b{display:grid;place-items:center;border-radius:9px;min-width:18px;padding:0 4px;box-sizing:border-box;height:18px;background:#006d59;color:white;font-size:12px;line-height:1}
.kdn-nav-inner:has(.kdp-today-trigger){container:plannerbar / inline-size}
@container plannerbar (max-width:1610px){
  .kdn-nav-actions .kdn-mode-long,.kdn-nav-label,.kdn-nav-find kbd{display:none!important}
  .kdn-nav-find{min-width:0!important}
}
@container plannerbar (max-width:1400px){
  .kdn-nav-find span{display:none!important}
}
@container plannerbar (max-width:1230px){
  .kdn-nav-actions button.kdp-today-trigger{padding:0!important;width:36px;flex:none}
  .kdp-today-trigger span{display:none}
  .kdp-today-trigger b{position:absolute;right:-3px;top:-6px}
}
@container plannerbar (max-width:1150px){
  .kdn-nav-actions .kd-as-btn{font-size:0!important;gap:0!important;padding-inline:9px!important}
  .kdn-nav-clock-date,.kdn-nav-clock-period{display:none}
}
@container plannerbar (max-width:970px){
  .kdn-nav-actions button[aria-haspopup=menu]{padding-inline:8px!important}
  .kdn-nav-actions button[aria-haspopup=menu] .lucide-chevron-down{display:none}
}
@media(max-width:760px){
  .kdn-nav-actions button.kdp-today-trigger{width:32px;min-height:34px}
  .kdn-nav-actions:has(.kdp-today-trigger):has(.kdn-savestate){position:relative;padding-bottom:19px}
  .kdn-nav-actions:has(.kdp-today-trigger) .kdn-savestate{position:absolute;bottom:0;right:0;min-height:18px}
}
@container plannerbar (min-width:761px) and (max-width:970px){
  .kdn-brand-home .ln-mark{display:none!important}
}
@container plannerbar (max-width:353px){
  .kdn-brand-home .ln-mark{display:none!important}
  .kdn-nav-actions:has(.kdp-today-trigger) :is(.kd-as-btn,button[aria-haspopup=menu],.kdn-nav-find){padding-inline:6px!important}
}
@container plannerbar (max-width:293px){
  .kdn-top-nav .kdn-brand-home .ln-mark{display:block!important}
  .kdn-brand-home>span{display:none!important}
}
html:has(.kdp-today[open]){overflow:hidden;scrollbar-gutter:stable}
.kdp-today{box-sizing:border-box;width:min(450px,calc(100vw - 24px));margin:auto;border:0;border-radius:14px;padding:0;box-shadow:0 18px 72px #06252e45;color:var(--kdn-ink);background:white;font:inherit;overscroll-behavior:contain}
.kdp-today::backdrop{background:#061c2b8a}
.kdp-today[open]{display:flex;flex-direction:column;max-height:calc(100dvh - 32px)}
.kdp-today header,.kdp-today footer{display:flex;gap:12px;align-items:center;padding:12px 18px;flex:none}
.kdp-today header{border-bottom:1px solid var(--kdn-line);font-size:18px}
.kdp-today header span{color:#006d59;font-size:14px;font-weight:700}
.kdp-today header button,.kdp-today footer button{display:flex;gap:5px;align-items:center;justify-content:center;min-height:34px;margin-left:auto;border:none;border-radius:7px;cursor:pointer}
.kdp-today header button{width:34px;color:inherit;background:var(--kdn-surface-2)}
.kdp-today footer{border-top:1px solid var(--kdn-line);padding-block:8px}
.kdp-today footer button{color:#006d59;font-size:14px}
.kdp-today .kdp-list{overflow:auto;overscroll-behavior:contain;padding:0 16px;gap:0}
.kdp-today .kdp-item{align-items:center;padding:13px 2px;border:0;border-radius:0;background:none;overflow-wrap:anywhere}
.kdp-today .kdp-item+.kdp-item{border-top:1px solid #dce6e9}
.kdp-today .kdp-item b{font-weight:650}
.kdp-today .kdp-item time{font-variant-numeric:tabular-nums;color:#3b5e65}
.kdp-today .kdp-item .when{color:#97441f;background:#fff0de}
.kdp-today [role=alert]{padding:10px 18px;color:#a4311b;background:#fff5ec}
.kdp-strip{display:flex;flex-wrap:wrap;align-items:center;gap:12px 16px;padding:14px 18px;border-radius:16px;border:1px solid var(--kdn-line,#e2e8f0);background:var(--kdn-surface,#fff)}
.kdp-strip .ic{display:grid;place-items:center;width:42px;height:42px;border-radius:12px;background:color-mix(in srgb,#2563eb 12%,transparent);color:#1d4ed8}
.kdp-strip .tx{display:grid;gap:5px;flex:1 1 260px;min-width:0}.kdp-strip .tx b{font-size:15.5px;font-weight:850}.kdp-strip .tx small{font-size:13px;color:var(--kdn-muted,#64748b)}
.kdp-strip .list{display:flex;flex-wrap:wrap;gap:6px}.kdp-strip .list em{display:inline-flex;align-items:center;gap:6px;padding:4px 10px 4px 4px;border-radius:99px;background:var(--kdn-surface-2,#f1f5f9);font-style:normal;font-size:13px;font-weight:700}
.kdp-strip .list em i{font-style:normal;padding:2px 8px;border-radius:99px;background:color-mix(in srgb,#2563eb 14%,transparent);color:#1d4ed8;font-size:12px;font-weight:900}
.kdp-strip .list em.today i{background:#ea580c;color:#fff}.kdp-strip .list em.late i{background:color-mix(in srgb,#dc2626 15%,transparent);color:#b91c1c}
.kdp-strip>button{min-height:40px;padding:0 16px;border-radius:11px;border:1px solid var(--kdn-line,#d5dbe3);background:var(--kdn-surface,#fff);color:var(--kdn-ink,#1f2937);font:inherit;font-size:14px;font-weight:800;cursor:pointer}
[data-kd-ui="dark"] .kdp-strip .list em i,[data-kd-ui="dark"] .kdp-strip .ic,[data-kd-ui="dark"] .kdp-agenda .gh em{color:#93c5fd}[data-kd-ui="dark"] .kdp-item .tags em.from{color:#c4b5fd}
@media print{.kdp-dock{display:none!important}}
@media (max-width:900px){.kdp-main{grid-template-columns:minmax(0,1fr)}.kdp-stats{grid-template-columns:repeat(2,minmax(0,1fr))}.kdp-grid .cell{min-height:58px}.kdp-grid .cell .sch,.kdp-grid .cell .me{font-size:10px;padding:0 3px}}
@media (max-width:760px){
.kdp-head{padding:4px 2px 0;border:0;background:transparent}.kdp-head .t small{display:none}.kdp-head .t b{font-size:24px}
.kdp-head .acts{flex-wrap:nowrap;overflow-x:auto;width:100%;scrollbar-width:none}.kdp-head .acts::-webkit-scrollbar{display:none}.kdp-head .acts>*{flex:none}
.kdp-head .acts .kdp-btn.pri{position:fixed;right:18px;bottom:calc(100px + env(safe-area-inset-bottom));z-index:40;height:52px;padding:0 20px 0 16px;border:0;border-radius:99px;background:#ff7a3d;color:#1b1006;font-size:15px;font-weight:800;box-shadow:0 10px 24px rgba(255,122,61,.38)}
.kdp-stats{grid-template-columns:repeat(4,minmax(0,1fr));gap:6px}.kdp-stats div{padding:10px 6px;border:0;border-radius:16px;text-align:center;box-shadow:0 1px 2px rgba(20,24,33,.04),0 6px 16px rgba(20,24,33,.05)}.kdp-stats small{font-size:11px;line-height:1.3}.kdp-stats b{font-size:20px}
.kdp-cal,.kdp-day,.kdp-agenda{padding:14px;border-radius:22px}
.kdp-grid{gap:2px}.kdp-grid .cell{min-height:46px;padding:4px 2px;align-items:center;flex-direction:row;flex-wrap:wrap;justify-content:center;align-content:flex-start;gap:2px 3px;border-radius:12px;background:transparent}
.kdp-grid .cell .d{width:100%;justify-content:center;font-size:14px}
.kdp-grid .cell .sch,.kdp-grid .cell .me{width:6px;height:6px;min-height:0;padding:0!important;border-radius:99px;font-size:0!important;overflow:hidden;background:var(--c,#94a3b8)!important;border:0!important}
.kdp-grid .cell .sch{background:#94a3b8!important}.kdp-grid .more{display:none}
.kdp-grid .cell.is-sel{background:#17181d;border-color:#17181d}.kdp-grid .cell.is-sel .d{color:#fff!important}
[data-kd-ui="dark"] .kdp-grid .cell.is-sel{background:#f4f3f0;border-color:#f4f3f0}[data-kd-ui="dark"] .kdp-grid .cell.is-sel .d{color:#17181d!important}
.kdp-legend small{display:none}
.kdp-modal-bg{align-items:flex-end!important;padding:0!important}
.kdp-modal{width:100%;max-height:88vh;border-radius:26px 26px 0 0;padding:18px 18px calc(18px + env(safe-area-inset-bottom))}
.kdp-modal .row{grid-template-columns:minmax(0,1fr)}
}
`;
