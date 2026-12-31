import { useWorkSummary } from "./workSummary.js";
import ToolMark from "./ToolMark.jsx";
import { createTaskEditor, taskFields } from "./handoverEdit.js";
import LoadState from "./LoadState.jsx";
// 선생님 ZONE '업무 인수인계': 부서별 업무분장(담당 → 세부 업무)에서 업무를 골라
// 한눈 요약 · 타임라인(3월→2월) · 자료 · 코멘트를 남겨 다음 해 담당에게 넘깁니다.
// - 처음에는 읽기 화면, '편집'을 눌러야 입력 칸이 나와요(한 화면에 글이 너무 많지 않게).
// - 보기·코멘트: 교직원 모두 / 고치기: 담당 선생님 · 함께 고칠 선생님 · 관리자 · 부서 계정 · 학년부장
// - 업무분장(부서·담당·세부 업무) 추가·삭제: 교직원 모두('업무 추가·삭제')
// - 나눠 맡는 업무(따라체험 1·2): 서로의 역할을 보여 주고, '타임라인 함께 쓰기'로 한 타임라인을 같이 써요.
// - 공유: 링크 복사(로그인하면 이 업무가 바로 열림), 글로 복사(메신저용)
import { filterRoles, stepsForPerson, stepTiming } from "./handoverBoard.js";
import MonthBoard, { MyMonth } from "./HandoverBoard.jsx";
import "./handoverWorkspace.css";
import HandoverViews, { loadMode, ViewSwitch } from "./HandoverViews.jsx";
import HandoverStepForm from "./HandoverStepForm.jsx";
import HandoverDocument from "./HandoverDocument.jsx";
import StartPanel from "./StartPanel.jsx";
import { isNewUi } from "./uiMode.js";
import React from "react";
import { createPortal } from "react-dom";
import { AlertTriangle, ArrowDown, ArrowUp, ChevronDown, UserCog, UserPlus, CalendarPlus, Check, CopyPlus, Printer, Lightbulb, AlignLeft, Info, FilePenLine, PanelLeftClose, PanelLeftOpen, ChevronRight, ClipboardList, ClipboardPaste, Copy, ExternalLink, FileSpreadsheet, FileText, Film, FolderOpen, Globe, Link2, Loader2, MessageSquare, Palette, Paperclip, Pencil, Plus, Presentation, Search, Share2, Trash2, Users, Wand2, X } from "lucide-react";
import { readStorage, updateStorage, uploadClassroomAttachment } from "./storage.js";
import { doneNow, doneBefore, toggleDonePatch, stepDate, matchWho } from "./handover.js";
import { HANDOVER_KEY, normalizeHandover, normalizeTask, newStep, newLink, newComment, groupSteps, linkKind, safeUrl, stepTemplate, taskProgress, SCHOOL_MONTHS, parseSheetRows, siblingDuties, dutyPartNo, taskStoreKey, mergeTasks, taskAsText, stepPeople, formatDetail, memoGroups, splitDrafts, detachDrafts, officialSpacing, deptMembers } from "./handover.js";

const KIND_ICON = { sheet: FileSpreadsheet, doc: FileText, slide: Presentation, form: ClipboardList, drive: FolderOpen, design: Palette, video: Film, web: Globe };
const fmtAt = iso => { if (!iso) return ""; const d = new Date(iso); if (Number.isNaN(d.getTime())) return ""; return `${d.getMonth() + 1}월 ${d.getDate()}일`; };
const fmtAtFull = iso => { if (!iso) return ""; const d = new Date(iso); if (Number.isNaN(d.getTime())) return ""; return `${d.getFullYear()}.${d.getMonth() + 1}.${d.getDate()} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; };
const LINK_PARAM = "handover";
const roleNo = (data, role) => role.title || `담당 ${data.roles.filter(r => r.deptId === role.deptId).findIndex(r => r.id === role.id) + 1}`;

// 파일 보이는 이름: 선생님이 정한 이름(label) → 원래 파일 이름. 내려받을 때는 정한 이름 + 원래 확장자.
const fileExt = name => { const m = String(name || "").match(/(\.[A-Za-z0-9]{1,6})$/); return m ? m[1] : ""; };
const fileTitle = f => String(f?.label || f?.fileName || "첨부파일");
const fileDownloadName = (f, fallback = "") => { const orig = f?.fileName || fallback || "첨부파일"; if (!f?.label) return orig; const ext = fileExt(orig); return f.label.endsWith(ext) ? f.label : `${f.label}${ext}`; };
const stripExt = name => String(name || "").replace(/\.[A-Za-z0-9]{1,6}$/, "");
async function openFile(file) {
  if (file.dataKey) {
    const stored = await readStorage(file.dataKey, null);
    if (!stored?.dataUrl) throw new Error("파일을 찾지 못했어요.");
    const a = document.createElement("a"); a.href = stored.dataUrl; a.download = fileDownloadName(file, stored.fileName);
    document.body.appendChild(a); a.click(); a.remove(); return;
  }
  if (file.url) window.open(file.url, "_blank", "noopener,noreferrer");
}
// 한글 입력 중(조합 중) Enter는 글자 확정용이라 무시해요(마지막 글자가 빠진 채 저장·업로드되던 문제)
const onEnter = fn => e => { if (e.key !== "Enter" || e.shiftKey || e.nativeEvent?.isComposing || e.keyCode === 229) return; e.preventDefault(); fn(); };
async function copyText(text) { try { await navigator.clipboard.writeText(text); return true; } catch { return false; } }

export default function Handover({ actor = null, accounts = null, canManage = false, canEditStructure = canManage, isTeacher = false, showToast = () => {}, onAddToPlanner = null }) {
  const [data, setData] = React.useState(null);
  const [readFailed,setReadFailed]=React.useState(false);
  const [attempt,retry]=React.useReducer(n=>n+1,0);
  const detail = React.useRef(null);
  const listId = React.useId();
  const listToggle = React.useRef(null);
  const [focusTarget, setFocusTarget] = React.useState(null);
  // 업무를 열면 목록을 접어 본문만 보여 준다. 위의 '업무 목록'을 누르면 나란히 본다.
  const [listFolded, setListFolded] = React.useState(true);
  const [selection, reselect] = React.useReducer(n => n + 1, 0);
  const [deptId, setDeptId] = React.useState("");
  const [dutyId, setDutyId] = React.useState("");
  const [layout, setLayout] = React.useState("month");
  const [allDepts, setAllDepts] = React.useState(false);
  const [query, setQuery] = React.useState("");
  const [manage, setManage] = React.useState(false);
  const [openMonth, setOpenMonth] = React.useState(-1);
  const [assignOpen, setAssignOpen] = React.useState(false);
  const [deptDraft, setDeptDraft] = React.useState(null);
  React.useLayoutEffect(() => { detail.current?.scrollTo(0, 0); }, [dutyId, openMonth, deptId, manage, assignOpen, layout, selection]);
  // 담당 접기·펴기: 정해 둔 것은 이 기기에 기억(기본: 내 담당 · 지금 연 업무의 담당만 펼침)
  const [fold, setFold] = React.useState(() => { try { return JSON.parse(localStorage.getItem("kd_handover_fold") || "{}") || {}; } catch { return {}; } });
  const setFoldSave = next => { setFold(next); try { localStorage.setItem("kd_handover_fold", JSON.stringify(next)); } catch { /* 기억은 편의 기능 */ } };
  const myId = String(actor?.id || "");
  // 이 계정의 인수인계 화면 안에서만, 처리 중인 초안을 업무별로 보관합니다.
  const pendingEditors = React.useMemo(() => new Map(), [myId]);

  React.useEffect(() => {
    let on = true;
    setReadFailed(false);
    readStorage(HANDOVER_KEY, null, {throwOnError:true}).then(raw => {
      if (!on) return;
      const v = normalizeHandover(raw); setData(v);
      // 공유 링크(?handover=업무)로 들어오면 그 업무를 열어요
      let linked = "";
      try { linked = new URLSearchParams(window.location.search).get(LINK_PARAM) || ""; } catch { /* 주소 읽기 실패는 무시 */ }
      const hit = linked && v.roles.find(r => r.duties.some(d => d.id === linked));
      if (hit) { setDeptId(hit.deptId); setDutyId(linked); try { const u = new URL(window.location.href); u.searchParams.delete(LINK_PARAM); window.history.replaceState(window.history.state, "", u.toString()); } catch { /* 주소 정리는 편의 기능 */ } }
      else setDeptId(id => id || v.depts[0]?.id || "");
    }).catch(() => on && setReadFailed(true));
    return () => { on = false; };
  }, [attempt]);
  const saveStructure = React.useCallback(async change => {
    const result = await updateStorage(HANDOVER_KEY, null, current => ({ ...change(normalizeHandover(current)), updatedAt: new Date().toISOString() }));
    if (result?.ok === false) { showToast("저장하지 못했어요. 잠시 뒤 다시 해 주세요.", "error"); return false; }
    setData(normalizeHandover(result?.value)); return true;
  }, [showToast]);
  const editDuty = React.useCallback((id, patch) => saveStructure(v => ({ ...v, roles: v.roles.map(r => ({ ...r, duties: r.duties.map(d => d.id === id ? { ...d, ...(typeof patch === "function" ? patch(d) : patch) } : d) })) })), [saveStructure]);
  const onMeta = React.useCallback((ids, meta) => saveStructure(v => ({ ...v, meta: { ...(v.meta || {}), ...Object.fromEntries(ids.map(id => [id, meta])) } })), [saveStructure]);

  if (!data) return <div className="kho"><style>{CSS}</style><LoadState title="업무 인수인계" error={readFailed && "연결을 확인하고 다시 불러오세요."} onRetry={retry}/></div>;
  const dept = data.depts.find(d => d.id === deptId) || data.depts[0];
  const roles = data.roles.filter(r => r.deptId === dept?.id);
  const q = query.trim();
  const mineOnly = layout === "mine" && isTeacher && !manage && !assignOpen;
  const visibleRoles = filterRoles(mineOnly && allDepts ? data.roles : roles, myId, mineOnly, q);
  const monthly = layout === "month" && !manage && !assignOpen;
  const found = data.roles.flatMap(r => r.duties.map(d => ({ duty: d, role: r }))).find(x => x.duty.id === dutyId);
  const canEditDuty = (role, duty) => !!role && (canManage || (isTeacher && myId && (role.ownerId === myId || (duty?.editors || []).some(e => e.id === myId))));
  const teachers = (accounts?.teacher || []).filter(t => t?.id && t?.name);
  const open = (id, month = -1) => { reselect(); setOpenMonth(month); setDutyId(id);
    // 누른 목록이 접히면 초점이 사라지므로 연 업무의 본문으로 옮긴다.
    if (id) requestAnimationFrame(() => { if (!document.activeElement?.offsetParent) detail.current?.focus({ preventScroll: true }); });
    if (id && window.matchMedia?.("(max-width: 960px)").matches) window.scrollTo({ top: 0 }); };

  const claim = (role, on) => saveStructure(v => ({ ...v, roles: v.roles.map(r => r.id === role.id ? { ...r, ownerId: on ? myId : "", ownerName: on ? String(actor?.name || "") : "" } : r) }))
    .then(ok => ok && showToast(on ? "내 담당으로 정했어요." : "담당을 풀었어요.", "success"));
  const editRole = (roleId, patch) => saveStructure(v => ({ ...v, roles: v.roles.map(r => r.id === roleId ? { ...r, ...patch } : r) }));
  const editDuties = (roleId, fn) => saveStructure(v => ({ ...v, roles: v.roles.map(r => r.id === roleId ? { ...r, duties: fn(r.duties) } : r) }));
  // 세부 업무 옮기기: 다른 담당(다른 부서 포함)으로. 업무 id가 그대로라 적은 내용·자료·코멘트도 함께 가요.
  const moveDuty = (duty, fromRole, toRoleId) => {
    const to = data.roles.find(r => r.id === toRoleId); if (!to || to.id === fromRole.id) return;
    const toDept = data.depts.find(d => d.id === to.deptId);
    if (!window.confirm(`'${duty.text}'을(를) ${toDept?.name || ""} ${roleNo(data, to)}${to.ownerName ? `(${to.ownerName})` : ""}(으)로 옮길까요? 적어 둔 내용도 함께 옮겨져요.`)) return;
    saveStructure(v => ({ ...v, roles: v.roles.map(r => r.id === fromRole.id ? { ...r, duties: r.duties.filter(d => d.id !== duty.id) } : r.id === to.id ? { ...r, duties: [...r.duties, duty] } : r) }))
      .then(ok => ok && showToast(`${roleNo(data, to)}(으)로 옮겼어요.`, "success"));
  };
  const addRole = () => saveStructure(v => ({ ...v, roles: [...v.roles, { id: `role_${Date.now().toString(36)}`, deptId: dept.id, title: "", ownerId: "", ownerName: "", order: v.roles.length, duties: [{ id: `duty_${Date.now().toString(36)}`, text: "새 업무", part: "", group: "", editors: [] }] }] }));
  const removeRole = role => { if (window.confirm("이 담당을 지울까요? 적어 둔 업무 내용은 남지만 목록에서 사라져요.")) saveStructure(v => ({ ...v, roles: v.roles.filter(r => r.id !== role.id) })); };
  const addDept = name => { if (!name?.trim()) return; const id = `dept_${Date.now().toString(36)}`; saveStructure(v => ({ ...v, depts: [...v.depts, { id, name: name.trim(), order: v.depts.length, common: "" }] })).then(ok => { if (ok) { setDeptId(id); resetView(); } }); };
  const renameDept = name => { if (!name?.trim() || name.trim() === dept.name) return; saveStructure(v => ({ ...v, depts: v.depts.map(d => d.id === dept.id ? { ...d, name: name.trim() } : d) })); };
  const isOpenRole = role => manage || !!q || (fold[role.id] ?? (mineOnly || (myId && role.ownerId === myId) || role.duties.some(d => d.id === dutyId || d.editors.some(e => myId && e.id === myId))));
  const toggleRole = role => setFoldSave({ ...fold, [role.id]: !isOpenRole(role) });
  const allOpen = visibleRoles.every(isOpenRole);
  const setAll = on => setFoldSave({ ...fold, ...Object.fromEntries(visibleRoles.map(r => [r.id, on])) });
  const removeDept = () => { if (roles.length) { showToast("담당이 남아 있는 부서는 지울 수 없어요.", "error"); return; } if (window.confirm(`'${dept.name}' 부서를 지울까요?`)) saveStructure(v => ({ ...v, depts: v.depts.filter(d => d.id !== dept.id) })).then(() => setDeptId("")); };

  const resetView = () => { setListFolded(true); setQuery(""); setDutyId(""); setOpenMonth(-1); setDeptDraft(null); };
  const changeView = key => {
    resetView();
    setManage(key === "manage");
    setAssignOpen(key === "assign");
    if (key !== "manage" && key !== "assign") {
      setLayout(key);
      setAllDepts(key === "mine");
    }
  };
  const showDuty = (id, month = -1) => {
    const target = data.roles.find(r => r.duties.some(d => d.id === id));
    if (target && (!mineOnly || !allDepts)) setDeptId(target.deptId);
    if (assignOpen || (mineOnly && !visibleRoles.some(r => r.duties.some(d => d.id === id)))) {
      changeView("role"); setDeptId(target?.deptId || "");
    }
    open(id, month);
  };

  // 목록을 숨길 때 컴포넌트를 유지해 검색어·선택한 달·스크롤 위치가 바뀌지 않게 한다.
  const canFold = !!found && !manage;
  const folded = canFold && listFolded;
  const toggleLabel = folded ? "업무 목록 함께 보기" : "업무 목록 접기";
  const listButton = <button type="button" className="ho-pane-toggle" data-kdn-bare ref={listToggle}
    aria-label={toggleLabel} title={toggleLabel} aria-expanded={!folded} aria-controls={listId} disabled={!canFold}
    onClick={() => {
      setListFolded(v => !v);
      // 버튼이 접힌 목록 바깥으로 옮겨져도 같은 키로 바로 다시 열 수 있게 한다.
      requestAnimationFrame(() => listToggle.current?.focus({ preventScroll: true }));
    }}>
    {folded ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={16} />}
    <span>{folded ? <>업무 목록<small>{visibleRoles.reduce((n, r) => n + r.duties.length, 0)}</small></> : "접기"}</span>
  </button>;
  const closeDetail = () => {
    setDutyId("");
    if (folded) requestAnimationFrame(() => {
      const list = document.getElementById(listId);
      const target = list?.querySelector("[aria-current=true]") || list?.querySelector('input[type="search"]');
      target?.focus({ preventScroll: true });
    });
  };
  return <div className="kho ho-work"><style>{CSS}</style>
    <header className="kho-top">
      <h1><ToolMark tool="handover"/>업무 인수인계</h1>
      <select aria-label="부서 선택" className="ho-dept" disabled={!dept} value={mineOnly && allDepts ? "" : dept?.id || ""}
        onChange={e => { resetView(); setAllDepts(!e.target.value); if (e.target.value) setDeptId(e.target.value); }}>
        {mineOnly && <option value="">전체 부서</option>}
        {!dept && <option value="">등록된 부서 없음</option>}
        {data.depts.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
      </select>
      {!folded && <label className="ho-list-group" data-has-detail={canFold || undefined}>
        업무 목록
        <select aria-label="업무 목록 분류" aria-controls={listId} value={manage || assignOpen ? "" : layout}
          onChange={e => {
            changeView(e.target.value);
            // 월별 목록이 첫 업무를 자동으로 열어도 방금 고른 목록을 유지한다.
            setListFolded(false);
          }}>
          {(manage || assignOpen) && <option value="" disabled>목록 선택</option>}
          <option value="month">월별 일정</option>
          <option value="role">담당자별</option>
          {isTeacher && <option value="mine">내 업무</option>}
        </select>
      </label>}
      {folded && listButton}
      <div className="ho-actions">
        {canManage && <button type="button" data-kdn-bare className="kho-ghost" disabled={!dept} aria-pressed={assignOpen} onClick={() => changeView(assignOpen ? layout : "assign")}><UserCog size={15} /> 담당자 배정</button>}
        {canEditStructure && <button type="button" data-kdn-bare className="kho-ghost" aria-pressed={manage} onClick={() => changeView(manage ? layout : "manage")}><Pencil size={15} /> 업무 관리</button>}
      </div>
    </header>
    <div data-wide={folded || undefined} className={`kho-body${found ? " has-sel" : ""}${manage ? " ho-manage" : ""}`}>
      {monthly ? <MonthBoard myId={isTeacher ? myId : ""} setFocusTarget={setFocusTarget} listId={listId} listButton={!folded && listButton} key={dept?.id} roles={roles} active={dutyId} meta={data.meta} onOpen={open} /> :
      <aside id={listId} aria-label="담당자별 업무 목록" className={`kho-list${q ? " ho-searching" : ""}`}>
        <div className="tools">
          <label className="srch"><Search size={15} /><input type="search" value={query} onChange={e => { setQuery(e.target.value); setDutyId(""); }} placeholder="업무·담당자 검색" aria-label="업무·담당자 검색" /></label>
        {manage && (deptDraft === null ? <button type="button" data-kdn-bare className="add" onClick={() => setDeptDraft("")}><Plus size={13} /> 부서</button>
          : <span className="dept-new"><input aria-label="새 부서 이름" autoFocus value={deptDraft} placeholder="부서 이름(예: 교무부)" onChange={e => setDeptDraft(e.target.value)} onKeyDown={onEnter(() => addDept(deptDraft))} /><button type="button" data-kdn-bare className="kho-pri" disabled={!deptDraft.trim()} onClick={() => addDept(deptDraft)}>추가</button><button type="button" data-kdn-bare className="kho-ghost" onClick={() => setDeptDraft(null)}>취소</button></span>)}
          {!folded && listButton}
        </div>
        {manage && <p className="mng-hint">이름 변경과 업무 이동은 자동 저장됩니다.</p>}
        {manage && dept && <div className="mng-dept"><span>부서 이름</span><input aria-label="부서 이름" key={dept.id} defaultValue={dept.name} onBlur={e => renameDept(e.target.value)} onKeyDown={onEnter(() => document.activeElement?.blur())} /><button type="button" data-kdn-bare onClick={removeDept}>부서 지우기</button></div>}
        {!manage && !q && visibleRoles.length > 0 && <div className="foldbar"><small>담당 {visibleRoles.length}개</small><button type="button" data-kdn-bare onClick={() => setAll(!allOpen)}>{allOpen ? "모두 접기" : "모두 펼치기"}</button></div>}
        {visibleRoles.length === 0 && <p className="none">{q ? "검색 결과가 없습니다." : mineOnly ? "맡은 업무가 없습니다." : "등록된 담당이 없습니다."}</p>}
        {visibleRoles.map(role => { const mine = role.ownerId && role.ownerId === myId; const opened = isOpenRole(role); return <section key={role.id} className={`kho-role${mine ? " mine" : ""}${opened ? "" : " folded"}`} title={opened ? undefined : role.duties.map(d => `· ${d.text}`).join("\n")}>
          <header onClick={manage || q ? undefined : e => { if (!e.target.closest("button,select,input,a")) toggleRole(role); }}>
            {!manage && <button type="button" data-kdn-bare className="fold" disabled={!!q} aria-label={roleNo(data, role)} aria-expanded={opened} title={opened ? "접기" : "펼치기"} onClick={() => toggleRole(role)}><ChevronDown size={15} /></button>}
            <b className="rn">{mineOnly && allDepts && <small>{data.depts.find(d => d.id === role.deptId)?.name}</small>}{roleNo(data, role)}</b>
            {manage && canManage ? <select aria-label={`${roleNo(data,role)} 담당 교사`} value={role.ownerId} onChange={e => { const t = teachers.find(x => String(x.id) === e.target.value); editRole(role.id, { ownerId: t ? String(t.id) : "", ownerName: t ? String(t.name) : "" }); }}><option value="">담당 미정</option>{deptMembers(dept, teachers, data.roles).sort((a, b) => String(a.name).localeCompare(String(b.name), "ko")).map(t => <option key={t.id} value={t.id}>{t.name}</option>)}</select>
              : <span className={role.ownerName ? "who" : "who nil"}>{role.ownerName || "미정"}</span>}
            {!manage && <span className="cnt">{role.duties.length}건</span>}
            {!manage && mine && <button type="button" data-kdn-bare className="me" title="내 담당 해제" onClick={() => window.confirm("내 담당을 풀까요?") && claim(role, false)}>담당 해제</button>}
            {!manage && opened && isTeacher && !role.ownerId && <button type="button" data-kdn-bare className="claim" onClick={() => claim(role, true)}>내 담당으로</button>}
            {manage && <span className="mng"><input aria-label="담당 이름" defaultValue={role.title} placeholder="담당 이름" onBlur={e => e.target.value !== role.title && editRole(role.id, { title: e.target.value.trim() })} /><button type="button" data-kdn-bare title="담당 지우기" onClick={() => removeRole(role)}><Trash2 size={13} /></button></span>}
          </header>
          {opened && <ul>{role.duties.map(duty => { const m = data.meta?.[duty.id]; const filled = !!(m && (m.steps || m.files || m.filled)); return <li key={duty.id}>
            {manage ? <span className="mng-duty"><textarea aria-label="업무 이름" defaultValue={duty.text} rows={1}
              onKeyDown={onEnter(() => document.activeElement?.blur())}
              onInput={e => { e.currentTarget.value = e.currentTarget.value.replace(/[\r\n]+/g, " "); }} onBlur={e => e.target.value.trim() && e.target.value !== duty.text && editDuties(role.id, list => list.map(d => d.id === duty.id ? { ...d, text: e.target.value.trim() } : d))} /><select className="mv" value="" title="다른 담당으로 옮기기" aria-label="다른 담당으로 옮기기" onChange={e => moveDuty(duty, role, e.target.value)}><option value="">옮기기</option>{data.depts.map(d => <optgroup key={d.id} label={d.name}>{data.roles.filter(r => r.deptId === d.id && r.id !== role.id).map(r => <option key={r.id} value={r.id}>{roleNo(data, r)}{r.ownerName ? ` · ${r.ownerName}` : ""}</option>)}</optgroup>)}</select><button type="button" data-kdn-bare title="지우기" onClick={() => window.confirm("이 세부 업무를 목록에서 지울까요?") && editDuties(role.id, list => list.filter(d => d.id !== duty.id))}><X size={13} /></button></span>
              : <button type="button" data-kdn-bare aria-current={duty.id === dutyId || undefined} className={duty.id === dutyId ? "on" : ""} onClick={() => showDuty(duty.id)} title={filled ? "정리된 업무" : "아직 비어 있는 업무"}>
                {filled ? <FileText size={15} className="st on" /> : <i className="st" />}<span className="tx">{duty.text}</span>{m?.steps ? <small>{m.steps}단계</small> : null}<ChevronRight size={14} className="go" /></button>}
          </li>; })}</ul>}
          {manage && <button type="button" data-kdn-bare className="add-duty" onClick={() => editDuties(role.id, list => [...list, { id: `duty_${Date.now().toString(36)}`, text: "새 세부 업무", part: "", group: "", editors: [] }])}><Plus size={13} /> 세부 업무</button>}
        </section>; })}
        {manage && dept && <button type="button" data-kdn-bare className="add-role" onClick={addRole}><Plus size={14} /> 담당 추가</button>}
        {dept?.common && !manage && !mineOnly && <p className="common"><b>공동</b> {dept.common}</p>}
      </aside>}
      <main className="kho-main" ref={detail} tabIndex={-1}>
        {assignOpen && canManage ? <AssignPanel data={data} dept={dept} teachers={teachers} onMembers={(addIds, removeIds) => saveStructure(v => ({ ...v, depts: v.depts.map(d => d.id === dept.id ? { ...d, memberAdd: addIds, memberRemove: removeIds } : d) }))} onAssign={(roleId, t) => editRole(roleId, { ownerId: t ? String(t.id) : "", ownerName: t ? String(t.name) : "" })} onClose={() => { setListFolded(false); setAssignOpen(false); }} onOpen={showDuty} />
        : found ? <TaskPanel widen={() => setListFolded(true)} focusTarget={monthly && !folded ? focusTarget : null} pendingEditors={pendingEditors} key={`${myId}-${found.duty.id}-${found.duty.group}`} onAddToPlanner={onAddToPlanner} data={data} duty={found.duty} role={found.role} dept={data.depts.find(d => d.id === found.role.deptId)}
          canEdit={canEditDuty(found.role, found.duty) || siblingDuties(data, found.duty.id).some(x => found.duty.group && x.duty.group === found.duty.group && canEditDuty(x.role, x.duty))}
          canEditOf={canEditDuty} teachers={teachers} actor={actor} showToast={showToast} onMeta={onMeta} editDuty={editDuty} onOpen={showDuty} onClose={closeDetail} initialMonth={openMonth} selection={selection}
          onFindRole={monthly && isTeacher && !found.role.ownerId ? () => {
            changeView("role");
            setListFolded(false);
            setFoldSave({ ...fold, [found.role.id]: true });
            if (!window.matchMedia("(max-width:960px)").matches) open(found.duty.id);
            requestAnimationFrame(() => document.querySelector(".ho-work .kho-role:has([aria-current=true]) .claim")?.focus());
          } : null} />
          : monthly ? <div className="ho-placeholder"><ClipboardList size={24}/>목록에서 업무를 선택하세요.</div>
          : mineOnly && visibleRoles.length ? <MyMonth roles={visibleRoles} meta={data.meta} onOpen={showDuty} />
          : <section className="ho-overview">
            <h2>{mineOnly ? "내 업무" : dept?.name || "부서 관리"}<small>{visibleRoles.reduce((n,r) => n + r.duties.length,0)}개 업무</small></h2>
            {!visibleRoles.length && <p>{q ? "검색 결과가 없습니다." : mineOnly ? "담당자별 보기에서 맡은 업무를 확인하세요." : manage ? "왼쪽에서 부서와 담당을 추가하세요." : "등록된 담당이 없습니다."}</p>}
            {visibleRoles.map(r => <section key={r.id}>
              <h3>{roleNo(data, r)}<small>{r.ownerName || "담당 미정"}</small></h3>
              <div>{r.duties.map(d => <button key={d.id} type="button" data-kdn-bare onClick={() => showDuty(d.id)}>{d.text}<ChevronRight size={14}/></button>)}</div>
            </section>)}
          </section>}
      </main>
    </div>
  </div>;
}

// 담당자 배정(관리자·부서 계정·학년부장): 부서의 담당마다 선생님을 정하고, 아직 담당이 없는 선생님을 보여 줘요.
function AssignPanel({ data, dept, teachers, onAssign, onMembers, onClose, onOpen }) {
  const [find, setFind] = React.useState("");
  const [allTeachers, setAllTeachers] = React.useState(false);
  const [adding, setAdding] = React.useState(false);
  const roles = data.roles.filter(r => r.deptId === dept?.id);
  const members = deptMembers(dept, teachers, data.roles);
  const memberIds = new Set(members.map(t => String(t.id)));
  const byName = (a, b) => String(a.name).localeCompare(String(b.name), "ko");
  const pool = (allTeachers ? teachers : members).filter(t => !find.trim() || String(t.name).includes(find.trim())).sort(byName);
  const assigned = new Set(data.roles.map(r => r.ownerId).filter(Boolean));
  const deptOwners = new Set(roles.map(r => r.ownerId).filter(Boolean));
  const free = members.filter(t => !deptOwners.has(String(t.id))).sort(byName);
  const done = roles.filter(r => r.ownerId).length;
  const addMember = id => { if (!id) return; const add = new Set(dept.memberAdd || []); const rm = new Set(dept.memberRemove || []); add.add(id); rm.delete(id); onMembers([...add], [...rm]); setAdding(false); };
  const removeMember = t => { const id = String(t.id); if (deptOwners.has(id)) return; const add = new Set(dept.memberAdd || []); const rm = new Set(dept.memberRemove || []); add.delete(id); rm.add(id); onMembers([...add], [...rm]); };
  return <div className="kho-assign">
    <header><div><b><UserCog size={17} /> 담당자 배정 · {dept?.name}</b><small>담당마다 선생님을 고르면 바로 저장돼요 · {done}/{roles.length} 배정</small></div>
      <button type="button" data-kdn-bare className="x" onClick={onClose} aria-label="닫기"><X size={16} /></button></header>
    <section className="mem">
      <div className="hd"><b>부서 선생님 {members.length}명</b><small>{/학년/.test(dept?.name || "") ? "학년이 지정된 선생님은 자동으로 들어와요." : "이 부서 선생님을 더해 주세요."} 담당 선생님은 뺄 수 없어요.</small></div>
      <div className="chips">{members.sort(byName).map(t => <span key={t.id} className={deptOwners.has(String(t.id)) ? "own" : ""}>{t.name}{!deptOwners.has(String(t.id)) && <button type="button" data-kdn-bare title="부서에서 빼기" onClick={() => removeMember(t)}><X size={11} /></button>}</span>)}
        {adding ? <select autoFocus value="" onChange={e => addMember(e.target.value)} onBlur={() => setAdding(false)}><option value="">선생님 고르기</option>{teachers.filter(t => !memberIds.has(String(t.id))).sort(byName).map(t => <option key={t.id} value={t.id}>{t.name}</option>)}</select>
          : <button type="button" data-kdn-bare className="add" onClick={() => setAdding(true)}><UserPlus size={12} /> 선생님 더하기</button>}</div>
    </section>
    <div className="tools"><label className="srch"><Search size={14} /><input value={find} onChange={e => setFind(e.target.value)} placeholder="이름으로 좁히기" /></label><label className="chk"><input type="checkbox" checked={allTeachers} onChange={e => setAllTeachers(e.target.checked)} /> 다른 부서 선생님도 보기</label></div>
    <ul className="rows">{roles.map(r => <li key={r.id} className={r.ownerId ? "on" : ""}>
      <b className="rn">{roleNo(data, r)}</b>
      <div className="duties">{r.duties.map(d => <button key={d.id} type="button" data-kdn-bare onClick={() => onOpen(d.id)} title="이 업무 열기">{d.text}</button>)}</div>
      <div className="pick">
        <select value={r.ownerId} onChange={e => onAssign(r.id, teachers.find(t => String(t.id) === e.target.value) || null)} aria-label={`${roleNo(data, r)} 담당 선생님`}>
          <option value="">담당 미정</option>
          {r.ownerId && !pool.some(t => String(t.id) === r.ownerId) && <option value={r.ownerId}>{r.ownerName}</option>}
          {pool.map(t => <option key={t.id} value={t.id}>{t.name}{assigned.has(String(t.id)) && String(t.id) !== r.ownerId ? " (다른 담당 있음)" : ""}{allTeachers && !memberIds.has(String(t.id)) ? " · 다른 부서" : ""}</option>)}
        </select>
        {r.ownerId && <button type="button" data-kdn-bare className="clr" title="배정 풀기" onClick={() => onAssign(r.id, null)}><X size={13} /></button>}
      </div>
    </li>)}</ul>
    {free.length > 0 && <p className="free"><UserPlus size={14} /> 아직 이 부서 담당이 없는 선생님 {free.length}명: {free.map(t => t.name).join(", ")}</p>}
  </div>;
}

// 인수인계서 인쇄(PDF로 저장 가능): 한눈에 보기 · 타임라인(달별) · 자료 목록
function printHandover({ duty, dept, roleLabel, owner, task, whoLabel, siblings = [] }) {
  const win = window.open("", "_blank"); if (!win) return;
  const esc = v => String(v ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const detail = text => { const out = []; let ul = []; const flush = () => { if (ul.length) { out.push(`<ul>${ul.join("")}</ul>`); ul = []; } }; const { body, drafts } = splitDrafts(text); formatDetail(body).forEach(b => { if (b.type === "li") ul.push(`<li>${esc(b.text)}</li>`); else { flush(); out.push(b.type === "note" ? `<p class="note">※ ${esc(b.text)}</p>` : `<p>${esc(b.text)}</p>`); } }); flush(); drafts.forEach(d => out.push(`<div class="draft"><b>기안 예시${d.title ? ` · ${esc(d.title)}` : ""}</b>${esc(d.text)}</div>`)); return out.join(""); };
  const brief = [["업무 요약", task.summary], ["꼭 알아둘 것", task.must], ["달라진 점 · 내년 제안", task.changes]].filter(([, v]) => String(v || "").trim());
  const groups = groupSteps(task.steps);
  const links = [...task.links.map(l => `<li><b>${esc(l.label || linkKind(l.url).label)}</b> <span>${esc(l.url)}</span></li>`), ...task.files.map(f => `<li><b>${esc(fileTitle(f))}</b> <span>(사이트 첨부파일)</span></li>`)];
  win.document.write(`<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>${esc(duty.text)} 인수인계</title><style>
  @page{size:A4;margin:14mm}*{box-sizing:border-box}body{margin:0;font-family:"Pretendard","Noto Sans KR","Malgun Gothic",sans-serif;color:#17181d;font-size:10.5pt;line-height:1.6}
  header{border-bottom:2px solid #17181d;padding-bottom:8px;margin-bottom:12px}h1{margin:0 0 4px;font-size:17pt}header p{margin:0;color:#5b606b;font-size:9.5pt}
  h2{margin:16px 0 6px;font-size:12pt;padding-left:8px;border-left:4px solid #ea580c}
  .brief{display:grid;gap:6px}.brief div{padding:8px 10px;border:1px solid #e2dfd8;border-radius:6px}.brief b{display:block;font-size:9pt;color:#5b606b}
  .parts{display:flex;gap:8px}.parts div{flex:1;padding:6px 10px;border:1px solid #c7d7fe;border-radius:6px;background:#f5f8ff;font-size:9.5pt}
  table{width:100%;border-collapse:collapse}td{vertical-align:top;padding:7px 8px;border-bottom:1px solid #e7e5e0}td.m{width:58px;font-weight:800;white-space:nowrap}td.c{width:22px;text-align:center}
  .tt{font-weight:800}.tt em{font-style:normal;font-weight:600;color:#5b606b;font-size:9pt;margin-left:6px}.who{display:inline-block;margin-right:6px;padding:0 6px;border-radius:4px;background:#eef2ff;color:#1d4ed8;font-size:8.5pt;font-weight:800}
  ul{margin:3px 0 0;padding-left:18px}li{margin:1px 0}p{margin:3px 0 0}.note{color:#854d0e;font-size:9.5pt}.draft{margin:5px 0 0;padding:7px 9px;border:1px solid #d8d4cb;border-radius:6px;font-size:9pt;white-space:pre-wrap}.draft b{display:block}.lk{font-size:9pt;color:#5b606b;word-break:break-all}
  .links li span{color:#5b606b;font-size:9pt;word-break:break-all}footer{margin-top:16px;font-size:8.5pt;color:#8a8f99}
  </style></head><body>
  <header><h1>${esc(duty.text)}</h1><p>${esc(dept?.name || "")} · ${esc(roleLabel)} · ${esc(owner ? `${owner} 선생님` : "담당 미정")}${task.updatedAt ? ` · 마지막 수정 ${esc(new Date(task.updatedAt).toLocaleDateString("ko-KR"))}` : ""}</p></header>
  ${siblings.length ? `<h2>나눠 맡는 업무</h2><div class="parts">${siblings.map(x => `<div><b>${esc(x.no)}번 · ${esc(x.who)}</b><br>${esc(x.part || "-")}</div>`).join("")}</div>` : ""}
  ${brief.length ? `<h2>한눈에 보기</h2><div class="brief">${brief.map(([k, v]) => `<div><b>${esc(k)}</b>${esc(v).replace(/\n/g, "<br>")}</div>`).join("")}</div>` : ""}
  ${task.steps.length ? `<h2>타임라인</h2><table>${groups.map(g => g.steps.map((st, i) => `<tr><td class="m">${i === 0 ? esc(g.label) : ""}</td><td class="c">${doneNow(st) ? "✓" : "☐"}</td><td><div class="tt">${whoLabel(st.who) ? `<span class="who">${esc(whoLabel(st.who))}</span>` : ""}${esc(st.title || "(제목 없음)")}${st.when ? `<em>${esc(st.when)}</em>` : ""}</div>${detail(st.detail)}${st.caution ? `<p class="note"><b>유의사항</b> ${esc(st.caution)}</p>` : ""}${st.result ? `<p><b>완료 기준</b> ${esc(st.result)}</p>` : ""}${st.files.map(f => `<div class="lk">첨부 · ${esc(fileTitle(f))}</div>`).join("")}${st.links.length ? `<div class="lk">${st.links.map(l => `${esc(l.label || linkKind(l.url).label)}: ${esc(l.url)}`).join("<br>")}</div>` : ""}</td></tr>`).join("")).join("")}</table>` : ""}
  ${links.length ? `<h2>자료</h2><ul class="links">${links.join("")}</ul>` : ""}
  <footer>광덕고 업무 인수인계 · 출력 ${esc(new Date().toLocaleString("ko-KR"))}</footer>
  <script>window.onload=()=>setTimeout(()=>window.print(),300)<\/script></body></html>`);
  win.document.close();
}

function TaskPanel({ widen, focusTarget, pendingEditors, data, duty, role, dept, canEdit, canEditOf, teachers, actor, showToast, onMeta, editDuty, onOpen, onClose, onFindRole, selection, initialMonth = -1, onAddToPlanner = null }) {
  const key = taskStoreKey(duty);
  const siblings = siblingDuties(data, duty.id);
  const groupIds = duty.group ? siblings.filter(x => x.duty.group === duty.group).map(x => x.duty.id) : [duty.id];
  const [task, setTask] = React.useState(null);
  const [readFailed,setReadFailed]=React.useState(false);
  const [attempt,retry]=React.useReducer(n=>n+1,0);
  const [state, setState] = React.useState("idle");
  const [editing, setEditing] = React.useState(false);
  const [tab, setTab] = React.useState("timeline");
  const [desktop, setDesktop] = React.useState(() => isNewUi() && window.matchMedia("(min-width:961px)").matches);
  React.useEffect(() => {
    if (!isNewUi()) return;
    const media = window.matchMedia("(min-width:961px)");
    const resize = () => setDesktop(media.matches);
    media.addEventListener("change", resize);
    return () => media.removeEventListener("change", resize);
  }, []);
  const [compactNotes, setCompactNotes] = React.useState(desktop);
  const [mode, setMode] = React.useState(loadMode); // A 월별, B 담당자별, C 실행표, D 한 장 인계서
  const [current, select] = React.useState("");
  const [editId, setEditId] = React.useState("");
  const [documentEdit, setDocumentEdit] = React.useState(false);
  const [filters, setFilters] = React.useState({ query: "", pending: false });
  const enhanced = isNewUi();
  const documentView = enhanced && tab === "timeline" && mode === "D" && !editing;
  const chooseMode = nextMode => {
    if (nextMode === mode && tab === "timeline") return;
    setTab("timeline"); setMode(nextMode); setEditId(""); setDocumentEdit(false);
    panelHeader.current?.closest(".kho-main")?.scrollTo(0, 0);
  };
  const startDocumentEdit = () => {
    const pane = panelHeader.current?.closest(".kho-main");
    if (desktop && pane && pane.clientWidth < 920) widen();
    pane?.scrollTo(0, 0);
    setDocumentEdit(true);
  };
  const [shareOpen, setShareOpen] = React.useState(false);
  const [pasteOpen, setPasteOpen] = React.useState(false);
  const [whoFilter, setWhoFilter] = React.useState("");
  const monthSelect = React.useRef(null);
  const [monthFilter, setMonthFilter] = React.useState(initialMonth);
  React.useEffect(() => { setMonthFilter(initialMonth); setWhoFilter(""); setTab("timeline"); setEditId(""); select(""); setFilters({ query: "", pending: false }); }, [initialMonth, selection]); // -1 전체, 0 시기 미정, 1-12 달
  const ref = React.useRef(null);
  const timer = React.useRef(0);
  const editor = React.useRef(null);
  const [conflicts, setConflicts] = React.useState(null);
  const pushMeta = saved => onMeta(groupIds, { ...taskProgress(saved), updatedAt: saved.updatedAt, updatedBy: saved.updatedBy });
  React.useEffect(() => {
    let on = true, unsubscribe;
    setReadFailed(false);
    const attach = session => {
      if (!on) return;
      editor.current = session;
      unsubscribe = session.subscribe(view => {
        ref.current = view.task;
        setTask(view.task);
        setState(view.state);
        setConflicts(view.conflicts);
        if (session.dirty()) pendingEditors.set(key, session);
        else pendingEditors.delete(key);
      });
    };
    if (canEdit && pendingEditors.has(key)) attach(pendingEditors.get(key));
    else readStorage(key, null, {throwOnError:true}).then(raw => {
      const session = createTaskEditor({
        initial: normalizeTask(raw),
        write: async change => {
          const stamp = { updatedAt: new Date().toISOString(), updatedBy: String(actor?.name || "") };
          const result = await updateStorage(key, null, current => ({ ...change(current), ...stamp }), {requireLoaded:true});
          if (!result?.ok) throw new Error(result?.error || "인수인계를 저장하지 못했습니다.");
          return result.value;
        },
        onSaved: saved => {
          if (!session.dirty() && pendingEditors.get(key) === session) pendingEditors.delete(key);
          pushMeta(saved);
        },
        onError: error => showToast(error.message || "저장 실패 · 초안을 확인해 주세요.", "error"),
      });
      attach(session);
    }).catch(() => on && setReadFailed(true));
    const warn = e => { if (editor.current?.dirty()) { e.preventDefault(); e.returnValue = ""; } };
    window.addEventListener("beforeunload", warn);
    return () => {
      on = false;
      window.removeEventListener("beforeunload", warn);
      clearTimeout(timer.current);
      unsubscribe?.();
      if (canEdit && editor.current?.dirty()) editor.current.save();
    };
  }, [key, attempt, pendingEditors, canEdit]);
  const save = () => { clearTimeout(timer.current); return canEdit && editor.current?.save(); };
  const edit = fn => {
    if (!canEdit) return;
    editor.current.edit(fn);
    clearTimeout(timer.current);
    timer.current = setTimeout(save, 1000);
  };
  const finish = async () => { if (await save()) setEditing(false); };
  const leave = async fn => { if (!editor.current?.dirty() || await save()) fn(); };
  const resolve = (field, mine) => {
    if (!canEdit) return;
    if (!mine && field === "steps") setEditId("");
    editor.current.resolve(field, mine);
    save();
  };
  const editStep = (id, patch) => edit(t => ({ ...t, steps: t.steps.map(s => s.id === id ? { ...s, ...patch } : s) }));
  const dupStep = id => edit(t => { const i = t.steps.findIndex(s => s.id === id); if (i < 0) return t; const copy = { ...newStep(), ...t.steps[i], id: newStep().id, done: false, title: `${t.steps[i].title}` }; const list = [...t.steps]; list.splice(i + 1, 0, copy); return { ...t, steps: list }; });
  const moveStep = (id, dir) => edit(t => { const list = [...t.steps]; const i = list.findIndex(s => s.id === id); const j = i + dir; if (i < 0 || j < 0 || j >= list.length) return t; [list[i], list[j]] = [list[j], list[i]]; return { ...t, steps: list }; });
  const addComment = async text => {
    const c = newComment(text, actor); if (!c.text) return false;
    const result = await updateStorage(key, null, current => { const cur = normalizeTask(current); return { ...cur, comments: [...cur.comments, c] }; });
    if (result?.ok === false) { showToast("코멘트를 남기지 못했어요.", "error"); return false; }
    const saved = normalizeTask(result?.value); editor.current.comments(saved.comments); pushMeta(saved); return true;
  };
  const removeComment = async id => {
    if (!window.confirm("이 코멘트를 지울까요?")) return;
    const result = await updateStorage(key, null, current => { const cur = normalizeTask(current); return { ...cur, comments: cur.comments.filter(c => c.id !== id) }; });
    if (result?.ok !== false) { const saved = normalizeTask(result?.value); editor.current.comments(saved.comments); }
  };
  const upload = async (list, stepId, labels = []) => {
    const files = Array.from(list || []).slice(0, 5); if (!files.length) return;
    showToast("파일을 올리는 중이에요.", "info");
    const done = [];
    for (const [n, file] of files.entries()) { try { done.push({ label: String(labels[n] || "").trim() && String(labels[n]).trim() !== stripExt(file.name) ? String(labels[n]).trim() : "", ...(await uploadClassroomAttachment(file, { scopeKey: "handover", subject: dept?.name || "업무", target: duty.text.slice(0, 30), teacherName: actor?.name || "선생님" })), fileName: file.name, size: file.size, id: `f${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}` }); } catch (error) { showToast(error?.message || "파일을 올리지 못했어요.", "error"); } }
    if (!done.length) return;
    if (stepId) editStep(stepId, { files: [...(ref.current.steps.find(s => s.id === stepId)?.files || []), ...done] });
    else edit(t => ({ ...t, files: [...t.files, ...done] }));
    showToast(`파일 ${done.length}개를 붙였어요.`, "success");
  };
  // 나눠 맡는 업무: 타임라인 함께 쓰기 켜기/끄기
  const toggleShared = async on => {
    if (on) {
      if (!window.confirm("나눠 맡은 업무들이 타임라인·자료·코멘트를 함께 쓰게 할까요? 지금까지 적은 내용은 하나로 합쳐져요.")) return;
      const group = `g${Date.now().toString(36)}`;
      const parts = await Promise.all(siblings.map(x => readStorage(taskStoreKey(x.duty), null).catch(() => null)));
      const merged = { ...mergeTasks(parts), updatedAt: new Date().toISOString(), updatedBy: String(actor?.name || "") };
      const result = await updateStorage(taskStoreKey({ group }), null, () => merged);
      if (result?.ok === false) { showToast("합치지 못했어요.", "error"); return; }
      for (const x of siblings) await editDuty(x.duty.id, { group });
      onMeta(siblings.map(x => x.duty.id), { ...taskProgress(merged), updatedAt: merged.updatedAt, updatedBy: merged.updatedBy });
      showToast("타임라인을 함께 쓰게 했어요.", "success");
    } else {
      if (!window.confirm("함께 쓰기를 끌까요? 업무마다 지금의 함께 쓴 내용을 따로 복사해 가져가요.")) return;
      const shared = await readStorage(key, null).catch(() => null);
      for (const x of siblings.filter(y => y.duty.group === duty.group)) { await updateStorage(taskStoreKey({ id: x.duty.id }), null, () => normalizeTask(shared)); await editDuty(x.duty.id, { group: "" }); }
      showToast("업무마다 따로 쓰게 했어요.", "success");
    }
  };

  const people = stepPeople({ duty, role, siblings, roleLabel: r => roleNo(data, r) });
  const personOf = id => people.find(p => p.id === id);
  const whoLabel = id => (id === "all" ? "함께" : personOf(id)?.label || "");
  const describeChange = value => {
    if (!Array.isArray(value)) return value || "비어 있음";
    return value.map((entry, index) => {
      const details = [
        entry.month && entry.month + "월", entry.when, entry.who && whoLabel(entry.who),
        entry.title, entry.detail, entry.caution, entry.result, entry.done && (entry.doneYear || "") + " 끝냄",
        entry.label, entry.fileName || entry.url,
        ...(entry.links || []).map(link => [link.label, link.url].filter(Boolean).join(" ")),
        ...(entry.files || []).map(file => file.label || file.fileName),
      ].filter(Boolean);
      return `${index + 1}. ${details.join(" · ") || "내용 없음"}`;
    }).join("\n") || "비어 있음";
  };
  const sheet = enhanced && !editing && !!task;
  // 긴 업무명이나 확대 글꼴로 제목 높이가 달라져도 표 머리와 겹치지 않게 한다.
  const panelHeader = React.useRef(null);
  React.useLayoutEffect(() => {
    const header = panelHeader.current;
    if (!sheet || !header || typeof ResizeObserver === "undefined") return;
    const pane = header.closest(".kho-main");
    if (!pane) return;
    const tools = pane.querySelector(".ho-tools");
    const observer = new ResizeObserver(() => {
      pane.style.setProperty("--ho-head-height", header.offsetHeight + "px");
      pane.style.setProperty("--kh-bar-height", (tools?.offsetHeight || 0) + "px");
    });
    observer.observe(header);
    if (tools) observer.observe(tools);
    return () => {
      observer.disconnect();
      pane.style.removeProperty("--ho-head-height");
      pane.style.removeProperty("--kh-bar-height");
    };
  }, [sheet, tab]);
  useWorkSummary("z-handover", task ? `최근 업무 · ${task.steps.filter(s=>doneNow(s)).length}/${task.steps.length}단계 완료` : "");
  if (!task) return <div className="kho-task"><LoadState title="업무 내용" error={readFailed && "연결을 확인하고 다시 불러오세요."} onRetry={retry} compact/></div>;
  const brief = [["summary", "업무 요약", "무엇을, 누구와, 언제 하는 업무인지", Info], ["must", "주의 사항", "놓치면 안 되는 점, 연락처", AlertTriangle], ["changes", "변경·제안", "예: 평가회 영상 대신 팜플렛 제작", FilePenLine]];
  const openBrief = brief.filter(([k]) => k !== "must" && task[k].trim()); // 주의 사항은 따로 접고 펴는 칸으로 늘 보여요
  const fileCount = task.links.length + task.files.length;
  const materials = task.steps.filter(s => s.files.length || s.links.length);
  const allFiles = fileCount + materials.reduce((n,s) => n + s.files.length + s.links.length, 0);
  const finished = task.steps.filter(s => doneNow(s)).length;
  const assignedSteps = stepsForPerson(task.steps, whoFilter);
  const periodSteps = task.steps.filter(s => monthFilter < 0 || (s.month || 0) === monthFilter);
  const visibleSteps = stepsForPerson(periodSteps, whoFilter);
  const byOwner = [{ id: "", label: "전체 담당" }, ...people];
  if (whoFilter === "all" || task.steps.some(s => s.who === "all")) byOwner.push({ id: "all", label: "함께" });
  if (whoFilter === "none" || (byOwner.length > 1 && task.steps.some(s => !s.who))) byOwner.push({ id: "none", label: "담당 미정" });
  const filterLabel = [
    whoFilter && byOwner.find(p => p.id === whoFilter)?.label,
    monthFilter >= 0 && (monthFilter === 0 ? "시기 미정" : monthFilter + "월"),
  ].filter(Boolean).join(" · ");
  const filterFromList = (person, month) => {
    setWhoFilter(person); setMonthFilter(month); setTab("timeline"); setEditId(""); select("");
    if (mode === "D") chooseMode(loadMode());
    panelHeader.current?.closest(".kho-main")?.scrollTo(0, 0);
  };
  const byMonth = groupSteps(visibleSteps);
  const next = byMonth.flatMap(g => g.steps).find(step => !doneNow(step));
  const related = enhanced || monthFilter < 0 || editing || whoFilter || focusTarget ? [] :
    groupSteps(task.steps.filter(s => (s.month || 0) !== monthFilter));
  const clearFilters = () => { setMonthFilter(-1); setWhoFilter(""); };
  const viewPeriod = month => {
    setMonthFilter(month);
    monthSelect.current?.focus({ preventScroll: true });
    monthSelect.current?.closest(".ho-tools")?.scrollIntoView({ block: "nearest" });
  };
  const addSingle = () => {
    const step = newStep({month: monthFilter >= 0 ? monthFilter : task.steps.at(-1)?.month || 0,
      who: whoFilter === "none" ? "" : whoFilter});
    setFilters({query:"",pending:false});
    edit(t => ({ ...t, steps: [...t.steps, step] }));
    select(step.id); setEditId(step.id);
  };
  const renderForm = step => <HandoverStepForm key={step.id} {...{mode,step,people,showToast,DetailEditor,Chips,AddMaterial}}
    onChange={patch=>editStep(step.id, patch)} onMove={dir=>moveStep(step.id,dir)}
    onDup={()=>dupStep(step.id)} onRemove={()=>{
      if (!window.confirm("이 단계를 지울까요?")) return;
      setEditId(""); select(""); edit(t=>({...t,steps:t.steps.filter(s=>s.id!==step.id)}));
    }} onUpload={(list, labels)=>upload(list,step.id,labels)}
    onFinish={async()=>{
      if (await save()) {
        setEditId(id=>id===step.id?"":id);
        if (monthFilter>=0 && step.month!==monthFilter) setMonthFilter(step.month);
        if (whoFilter && !stepsForPerson([step],whoFilter).length) setWhoFilter("");
      }
    }}/>;
  const split = siblings.length > 1;
  const toggleBrief = split && desktop ? `업무 분담 ${siblings.length}건${openBrief.length ? " · 인계 메모" : ""}` : "인계 메모";
  const briefAction = compactNotes ? "펼치기" : "접기";
  const sharedNotes = !documentView && !editing && ((desktop && split) || (tab === "timeline" && openBrief.length > 0));
  const shareLink = () => { const u = new URL(window.location.origin + window.location.pathname); u.searchParams.set(LINK_PARAM, duty.id); return u.toString(); };
  const tabs = [["timeline", "진행 단계", visibleSteps.length, ClipboardList], ["files", "자료", allFiles, Paperclip], ["comments", "코멘트", task.comments.length, MessageSquare]];

  return <div className="kho-task" data-editing={editing || undefined}>
    {focusTarget && createPortal(
      <TaskIndex title={duty.text} steps={task.steps} owners={byOwner} who={whoFilter}
        month={monthFilter} onFilter={filterFromList}/>, focusTarget)}
    <section className="kho-head" ref={panelHeader}>
      <button type="button" data-kdn-bare className="back" onClick={() => leave(onClose)}>← 목록</button>
      <div className="row">
        <div className="ho-title">
          <h2>{duty.text}</h2>
          <span>{dept?.name} · {roleNo(data, role)} · {role.ownerName || "담당 미정"}</span>
          {duty.editors.length > 0 && <span>공동 편집 · {duty.editors.map(e => e.name).join(", ")}</span>}
        </div>
        <div className="acts">
          <span className="share-wrap"><button type="button" data-kdn-bare className="kho-ghost" aria-expanded={shareOpen} onClick={() => setShareOpen(v => !v)}><Share2 size={14} /> 공유</button>
            {shareOpen && <SharePop duty={duty} canEdit={canEdit} teachers={teachers} onClose={() => setShareOpen(false)} showToast={showToast}
              onCopyLink={async () => showToast(await copyText(shareLink()) ? "링크를 복사했어요. 로그인한 선생님은 이 업무가 바로 열려요." : "복사하지 못했어요.", "success")}
              onCopyText={async () => showToast(await copyText(`${taskAsText(task, duty.text, whoLabel)}\n\n${shareLink()}`) ? "글로 복사했어요. 메신저에 붙여 넣으세요." : "복사하지 못했어요.", "success")}
              onEditors={editors => editDuty(duty.id, { editors })} />}</span>
          <PrintMenu onFull={() => printHandover({ duty, dept, roleLabel: roleNo(data, role), owner: role.ownerName, task, whoLabel, siblings: siblings.length > 1 ? siblings.map(x => ({ no: dutyPartNo(x.duty.text), who: x.role.ownerName || roleNo(data, x.role), part: x.duty.part })) : [] })} onSheet={sheet ? () => chooseMode("D") : null}/>
          {canEdit && (documentView ?
            <button type="button" data-kdn-bare className="kho-pri" onClick={() => documentEdit ? leave(()=>setDocumentEdit(false)) : startDocumentEdit()}>
              {documentEdit ? <><Check size={14}/> 편집 완료</> : <><Pencil size={14}/> 인계서 편집</>}
            </button> : editing ? <button type="button" data-kdn-bare className="kho-pri" onClick={finish}><Check size={14} /> 편집 완료</button> :
            <button type="button" data-kdn-bare className="kho-ghost ho-line" onClick={() => {setEditId("");setEditing(true);}}><Pencil size={14} /> 편집</button>)}
          <button type="button" data-kdn-bare className="x" onClick={() => leave(onClose)} aria-label="닫기"><X size={16} /></button>
        </div>
      </div>
      <div className="ho-progress">
        {task.steps.length > 0 && <><progress aria-label="올해 완료한 단계" value={finished} max={task.steps.length}/><b>연간 {finished}/{task.steps.length} 완료</b></>}
        {!canEdit && <span>읽기 전용</span>}
        {!canEdit && onFindRole && <button type="button" className="ho-find-role" data-kdn-bare onClick={onFindRole}>담당 지정 화면으로 <ChevronRight size={14}/></button>}
        {sharedNotes &&
          <button type="button" data-kdn-bare className="ho-notes-toggle" aria-label={`${toggleBrief} ${briefAction}`} aria-expanded={!compactNotes} onClick={() => setCompactNotes(v => !v)}>
            {toggleBrief}{!desktop && ` ${briefAction}`}<ChevronDown size={14} aria-hidden="true"/>
          </button>}
        <div className="meta" role="status">{state === "conflict" ? "저장 보류 · 같은 항목 변경" : state === "failed" ? "저장 실패 · 초안 유지" : (editing || documentEdit || editId || state === "dirty" || state === "saving") ? (state === "saving" ? "저장 중…" : state === "dirty" ? "고치는 중 · 자동 저장" : state === "saved" ? "저장됨" : "자동 저장") : task.updatedAt ? `${fmtAt(task.updatedAt)} ${task.updatedBy || ""} 수정` : "미작성"}</div>
      </div>
    </section>

    {canEdit && state === "failed" && <section className="kho-parts"><button type="button" className="kho-pri" onClick={save}>초안 다시 저장</button></section>}
    {canEdit && conflicts && <section className="kho-parts" aria-label="인수인계 변경 내용 비교">
      <strong>같은 항목이 수정됐습니다. 남길 내용을 선택하세요.</strong>
      {Object.entries(conflicts).map(([field, remote]) => <div key={field}>
        <h4>{taskFields[field]}</h4>
        <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:16}}>
          {[[task[field], true], [remote, false]].map(([value, mine]) => <div key={String(mine)} style={{minWidth:0}}>
            <b>{mine ? "내 초안" : "최근 저장된 내용"}</b>
            <div style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere",maxHeight:240,overflow:"auto",padding:"8px 0"}}>
              {describeChange(value)}
            </div>
            <button type="button" className="kho-ghost" onClick={() => resolve(field, mine)}>{mine ? "내 초안 선택" : "최근 내용 선택"}</button>
          </div>)}
        </div>
      </div>)}
    </section>}
    {!documentView && split && (!sheet || !compactNotes || !desktop) && <section className="kho-parts">
      <div className="hd"><b>나눠 맡는 업무</b>{duty.group ? <span className="tag">타임라인 함께 쓰는 중</span> : null}
        {canEdit && <button type="button" data-kdn-bare className="lnk" onClick={() => leave(() => toggleShared(!duty.group))}>{duty.group ? "따로 쓰기" : "타임라인 함께 쓰기"}</button>}</div>
      <div className="cards">{siblings.map(x => { const me = x.duty.id === duty.id; const r = x.role; return <div key={x.duty.id} className={`part${me ? " me" : ""}`} role={me ? undefined : "button"} tabIndex={me ? -1 : 0} onClick={() => !me && leave(() => onOpen(x.duty.id))} onKeyDown={e => !me && e.key === "Enter" && !e.nativeEvent?.isComposing && onOpen(x.duty.id)}>
        <span className="no">{dutyPartNo(x.duty.text)}</span>
        <span className="who">{roleNo(data, r)} · {r.ownerName || "미정"}</span>
        {me && editing && canEditOf(r, x.duty) ? <input defaultValue={x.duty.part} placeholder="이 담당이 맡는 일(예: 체험처 섭외, 당일 운영)" onBlur={e => e.target.value !== x.duty.part && editDuty(x.duty.id, { part: e.target.value.trim() })} />
          : (() => { const n = task.steps.filter(st => st.who === x.duty.id).length; return <span className={x.duty.part || n ? "pt" : "pt nil"}>{x.duty.part || (n ? `타임라인 단계 ${n}개 맡음` : "맡는 일을 아직 적지 않았어요")}</span>; })()}
      </div>; })}</div>
    </section>}

    {!documentView && !editing && task.must.trim() && (tab === "timeline" || (desktop && split)) && <MustNote text={task.must}/>}
    {!documentView && (editing || (openBrief.length > 0 && !compactNotes && (tab === "timeline" || (desktop && split)))) && <section className="ho-notes" aria-label="인계 메모">
      {(editing ? brief : openBrief).map(([k, label, ph, Icon]) => <div key={k} className={`k-${k}`}><b><Icon size={14} /> {label}</b>
        {editing ? <AutoText label={label} value={task[k]} placeholder={ph} onChange={v => edit(t => ({ ...t, [k]: v }))} /> : <Memo text={task[k]}/>}</div>)}
    </section>}

    <section className="kho-card">
      <div className="ho-tools" data-views={sheet || undefined}>
        {sheet && <ViewSwitch mode={tab === "timeline" ? mode : ""} onChoose={chooseMode}/>}
        <div className="ho-sections" role="group" aria-label="업무 상세">
          {(sheet ? tabs.slice(1) : tabs).map(([k, label, n, Icon]) => <button key={k} type="button" data-kdn-bare aria-pressed={tab === k}
            onClick={() => {setEditId("");setDocumentEdit(false);setTab(k);}}><Icon size={16}/>{label}<small>{n}</small></button>)}
        </div>
        {!sheet && tab === "timeline" && task.steps.length > 0 && <div className="ho-limits">
          {focusTarget ? (filterLabel && <button type="button" data-kdn-bare className="ho-clear-view" onClick={clearFilters}
            aria-label={filterLabel + " 필터 해제"}>{filterLabel}<X size={15}/></button>) : <>
            <select ref={monthSelect} value={monthFilter} aria-label="단계 시기" onChange={e => setMonthFilter(Number(e.target.value))}>
              <option value={-1}>전체 기간</option>
              {[...SCHOOL_MONTHS, 0].map(m => {
                const n = assignedSteps.filter(s => (s.month || 0) === m).length;
                return n || m === monthFilter ? <option key={m} value={m}>{m ? m+"월" : "시기 미정"} · {n}</option> : null;
              })}
            </select>
            {(people.length > 0 || whoFilter) && <select aria-label="단계 담당자" value={whoFilter} onChange={e => setWhoFilter(e.target.value)}>
              {byOwner.map(p => <option key={p.id} value={p.id}>
                {p.label} · {stepsForPerson(periodSteps, p.id).length}
              </option>)}
            </select>}
          </>}
        </div>}
      </div>
      {documentView && <HandoverDocument {...{task,duty,dept,role,people,whoLabel,siblings,canEdit,canEditOf,editDuty,edit,showToast}}
        editing={documentEdit} roleLabel={roleNo(data,role)} year={data.year}
        onMonth={m=>{setFilters({query:"",pending:false});filterFromList("",m);}}
        onFiles={()=>{setDocumentEdit(false);setTab("files");}}/>}
      {tab === "timeline" && !documentView && <>
        {task.steps.length === 0 && <div className="kho-empty">
          <StartPanel icon={ClipboardList} tone="amber" headline="아직 적은 단계가 없어요" steps={canEdit ? stepTemplate(duty.text).map(s => s.title).slice(0, 6) : []}>
          {canEdit && <>
            <button type="button" data-kdn-bare className="kho-pri" onClick={sheet ? addSingle : () => { clearFilters(); setEditing(true); edit(t => ({ ...t, steps: [newStep()] })); }}><Plus size={14} /> 첫 단계 추가</button>
            <button type="button" data-kdn-bare className="kho-ghost" onClick={() => setPasteOpen(true)}><ClipboardPaste size={14} /> 시트 붙여넣기</button>
            <button type="button" data-kdn-bare className="kho-ghost" onClick={() => { clearFilters(); setEditing(true); edit(t => ({ ...t, steps: stepTemplate(duty.text) })); }}><Wand2 size={14} /> 예시로 채우기</button>
          </>}
          </StartPanel>
        </div>}
        {sheet ? (task.steps.length > 0 && <HandoverViews
          {...{task,visibleSteps,mode,filters,setFilters,people,duty,canEdit,editStep,onAddToPlanner,whoLabel,
            showToast,Detail,Chips,renderForm,current,select,editId,setEditId}}
          who={whoFilter} month={monthFilter} onFilter={filterFromList} owners={byOwner}
          solo={!people.length ? role.ownerName : ""} onAdd={addSingle} status={state}/>)
          : <ol className={`kho-tl${editing ? " is-edit" : ""}`}>{byMonth.map(g => <li key={g.month} className={g.month ? (g.month >= 3 && g.month <= 8 ? "s1" : "s2") : "nil"}>
          <span className={`mo${g.month ? (g.month >= 3 && g.month <= 8 ? " s1" : " s2") : " nil"}`}>{g.label}</span>
          <div className="steps">{g.steps.map(step => editing
            ? <StepEdit key={step.id} step={step} people={people} onChange={patch => editStep(step.id, patch)} onMove={dir => moveStep(step.id, dir)} onDup={() => dupStep(step.id)} onRemove={() => window.confirm("이 단계를 지울까요?") && edit(t => ({ ...t, steps: t.steps.filter(s => s.id !== step.id) }))} onUpload={(list, labels) => upload(list, step.id, labels)} showToast={showToast} />
            : <article key={step.id} data-next={step === next || undefined} className={`kho-step${doneNow(step) ? " done" : ""}`}>
              <button type="button" data-kdn-bare className="ck" disabled={!canEdit} aria-label={`${step.title || "단계"} 올해 완료`} aria-pressed={doneNow(step)} title={canEdit ? (doneNow(step) ? "올해 끝냄 취소" : "올해 끝냄") : ""} onClick={() => editStep(step.id, toggleDonePatch(step))}>{doneNow(step) && <Check size={12} />}</button>
              <div className="bd"><div className="hl"><b className="tt">{step === next && <span className="ho-next">다음 할 일</span>}{step.title || "(제목 없음)"}</b><span className="mt">{doneNow(step) && <span className="ho-done">완료</span>}{step.who && whoLabel(step.who) ? <span className={`kho-who t${step.who === "all" ? "a" : personOf(step.who)?.tone ?? 0}`}>{whoLabel(step.who)}</span> : null}{step.when && <StepWhen step={step}/>}{doneBefore(step) && <em className="kho-last" title={`${step.doneYear}학년도에 끝냈어요(올해 진행에는 넣지 않아요)`}>{step.doneYear} 끝냄</em>}{onAddToPlanner && step.month > 0 && <button type="button" data-kdn-bare className="kho-cal" title={`내 일정에 넣기 (${stepDate(step)})`} onClick={() => onAddToPlanner({ date: stepDate(step), title: `${duty.text} · ${step.title || "할 일"}`, memo: splitDrafts(step.detail).body })}><CalendarPlus size={13} /> 내 일정</button>}</span></div>{step.detail ? <Detail text={step.detail} /> : null}
                {step.caution && <p><b>유의사항</b> {step.caution}</p>}{step.result && <p><b>완료 기준</b> {step.result}</p>}
                {(step.links.length > 0 || step.files.length > 0) && <Chips links={step.links} files={step.files} showToast={showToast} />}</div>
            </article>)}</div>
        </li>)}</ol>}
        {related.length > 0 && visibleSteps.length > 0 && <section className="ho-adjacent">
          <header><h3>다른 달의 업무 단계</h3>
            <button type="button" data-kdn-bare onClick={() => viewPeriod(-1)}>전체 단계 보기<ChevronRight size={14}/></button>
          </header>
          {related.map(group => {
            const pending = group.steps.filter(step => !doneNow(step));
            const step = pending[0] || group.steps[0];
            return <button type="button" data-kdn-bare key={group.month || 0} onClick={() => viewPeriod(group.month || 0)}>
              <time>{group.label} {step.when}</time>
              <span>{step.title || "(제목 없음)"}{group.steps.length > 1 && ` 외 ${group.steps.length - 1}단계`}</span>
              <small>{pending.length ? `남은 단계 ${pending.length}` : "완료"}</small>
              <ChevronRight size={15}/>
            </button>;
          })}
        </section>}
        {!sheet && !!task.steps.length && !visibleSteps.length && <p className="kho-nil">조건에 맞는 단계가 없습니다. <button type="button" data-kdn-bare className="kho-ghost" onClick={clearFilters}>전체 단계 보기</button></p>}
        {editing && task.steps.length > 0 && <div className="kho-addrow"><button type="button" data-kdn-bare className="kho-ghost" onClick={() => edit(t => ({ ...t, steps: [...t.steps, newStep({ month: monthFilter >= 0 ? monthFilter : t.steps.at(-1)?.month || 0, who: whoFilter === "none" ? "" : whoFilter })] }))}><Plus size={14} /> 단계 추가</button><button type="button" data-kdn-bare className="kho-ghost" onClick={() => setPasteOpen(true)}><ClipboardPaste size={14} /> 시트에서 붙여넣기</button></div>}
      </>}

      {tab === "files" && <div className="kho-files">
        {fileCount ? <Chips links={task.links} files={task.files} showToast={showToast} large onRemoveLink={canEdit ? id => edit(t => ({ ...t, links: t.links.filter(l => l.id !== id) })) : null} onRemoveFile={canEdit ? i => edit(t => ({ ...t, files: t.files.filter((_, k) => k !== i) })) : null}
          onRenameLink={canEdit ? (id, label) => edit(t => ({ ...t, links: t.links.map(l => (l.id === id ? { ...l, label } : l)) })) : null} onRenameFile={canEdit ? (i, label) => edit(t => ({ ...t, files: t.files.map((f, k) => (k === i ? { ...f, label } : f)) })) : null} />
          : !allFiles && <p className="kho-nil">{canEdit ? "업무 전체에 쓰는 시트·문서·폴더 링크나 파일을 모아 두세요." : "붙인 자료가 없어요."}</p>}
        {materials.map(s => <div className="ho-material" key={s.id}>
          <strong>{s.month ? s.month + "월 · " : ""}{s.title || "단계 자료"}</strong>
          <Chips links={s.links} files={s.files} showToast={showToast} large />
        </div>)}
        {canEdit && <AddMaterial onLink={l => edit(t => ({ ...t, links: [...t.links, l] }))} onUpload={(list, labels) => upload(list, "", labels)} showToast={showToast} />}
      </div>}

      {tab === "comments" && <Comments list={task.comments} actor={actor} canModerate={canEdit} onAdd={addComment} onRemove={removeComment} />}
    </section>

    {pasteOpen && <PasteModal onClose={() => setPasteOpen(false)} onApply={raw => { const steps = raw.map(({ whoText, ...st }) => ({ ...st, who: st.who || matchWho(whoText, people) })); setEditing(true); edit(t => ({ ...t, steps: [...t.steps, ...steps] })); setPasteOpen(false); clearFilters(); setTab("timeline"); showToast(`${steps.length}단계를 넣었어요. 확인하고 고쳐 주세요.`, "success"); }} />}
  </div>;
}

// 오른쪽 문서와 같은 단계를 사용해 저장 전에도 목록과 본문의 진행 수가 일치한다.
function TaskIndex({ title, steps, owners, who, month, onFilter }) {
  const assigned = stepsForPerson(steps, who);
  const months = groupSteps(assigned);
  const joint = steps.some(s => s.who === "all");
  return <nav className="ho-task-nav" aria-label="선택 업무 탐색">
    <h3>{title}</h3>
    {!steps.length ? <p>등록된 단계가 없습니다.</p> : <>
      {owners.length > 1 && <section aria-label="담당별 단계">
        <h4>담당별 단계<small>{joint ? "함께 하는 단계 포함" : "연간"}</small></h4>
        {owners.map(p => <button type="button" data-kdn-bare key={p.id} aria-pressed={who === p.id}
          onClick={() => onFilter(p.id, -1)}>
          <span data-tone={p.tone ?? p.id}>{p.label}</span>
          <b>{stepsForPerson(steps, p.id).length}건</b>
        </button>)}
      </section>}
      {assigned.length > 0 && <section aria-label="담당자 월별 진행">
        <h4>월별 진행<small>완료 / 전체</small></h4>
        {[{ month: -1, label: "전체 기간", steps: assigned }, ...months].map(g => {
          const count = g.steps.filter(s => doneNow(s)).length;
          return <button type="button" key={g.month} data-kdn-bare aria-pressed={g.month === month}
            aria-label={g.label + " " + g.steps.length + "단계 중 " + count + "단계 완료"}
            onClick={() => onFilter(who, g.month)}>
            <span>{g.label}</span>
            <i aria-hidden="true"><i style={{width: (100 * count / g.steps.length) + "%"}}/></i>
            <b>{count} / {g.steps.length}</b>
          </button>;
        })}
      </section>}
    </>}
  </nav>;
}

// 세부 내용 입력: 한 줄 = 한 항목. Enter로 다음 항목, 빈 줄에서 Backspace로 지우기, 앞 표시를 눌러 항목·문장·메모 바꾸기.
// 저장은 글 그대로('- 항목', '* 메모', 문장) 해서 예전 글·보기·글로 복사와 같이 써요.
const ROW_KINDS = { li: { label: "항목", next: "p" }, p: { label: "문장", next: "note" }, note: { label: "메모", next: "li" } };
// 항목 앞 표시(ⓐⓑⓒ · ①② · 1))는 그대로 지켜요. 없으면 '- '.
const ENUM_SEQS = ["ⓐⓑⓒⓓⓔⓕⓖⓗⓘⓙⓚⓛⓜⓝⓞⓟⓠⓡⓢⓣⓤⓥⓦⓧⓨⓩ", "①②③④⑤⑥⑦⑧⑨⑩⑪⑫⑬⑭⑮⑯⑰⑱⑲⑳", "㉠㉡㉢㉣㉤㉥㉦㉧㉨㉩㉪㉫㉬㉭", "㉮㉯㉰㉱㉲㉳㉴㉵㉶㉷㉸㉹㉺㉻"];
const nextMarker = mk => { if (!mk || mk === "•") return mk || ""; for (const seq of ENUM_SEQS) { const i = seq.indexOf(mk); if (i >= 0) return seq[i + 1] || ""; } const m = String(mk).match(/^(\d{1,2})([).])$/); return m ? `${Number(m[1]) + 1}${m[2]}` : ""; };
const serializeRows = rows => rows.filter(r => r.text.trim()).map(r => (r.type === "li" ? `${r.marker && r.marker !== "•" ? r.marker : "-"} ${r.text.trim()}` : r.type === "note" ? `* ${r.text.trim()}` : r.text.trim())).join("\n");
function DetailEditor({ value, onChange }) {
  const [drafts, setDrafts] = React.useState(() => detachDrafts(value).drafts);
  const [rows, setRows] = React.useState(() => { const b = formatDetail(detachDrafts(value).body).map((x, i) => ({ id: `r${i}`, type: x.type, text: x.text, marker: x.marker || "" })); return b.length ? b : [{ id: "r0", type: "li", text: "" }]; });
  const refs = React.useRef({});
  const focusId = React.useRef("");
  React.useLayoutEffect(() => { if (focusId.current && refs.current[focusId.current]) { const el = refs.current[focusId.current]; el.focus(); const n = el.value.length; el.setSelectionRange(n, n); focusId.current = ""; } });
  const send = (list, tail) => onChange([serializeRows(list), tail.trim() && tail].filter(Boolean).join("\n"));
  const commit = next => { setRows(next); send(next, drafts); };
  const nid = () => `r${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
  // 이미 다음 번호가 있는 사이에 끼워 넣을 때는 새 줄만 일반 항목으로 두고 기존 번호를 보존한다.
  const markerAfter = i => {
    if (rows[i]?.type !== "li") return "";
    const marker = nextMarker(rows[i].marker);
    const following = rows.slice(i + 1).find(r => r.type === "li" && r.marker && r.marker !== "•");
    return marker === following?.marker ? "" : marker;
  };
  const insertAfter = (i, type, text = "") => { const row = { id: nid(), type, text, marker: type === "li" ? markerAfter(i) : "" }; const next = [...rows]; next.splice(i + 1, 0, row); focusId.current = row.id; commit(next); };
  const onKey = (e, i) => {
    const r = rows[i];
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); const at = e.target.selectionStart ?? r.text.length; const head = r.text.slice(0, at), tail = r.text.slice(at); const next = [...rows]; next[i] = { ...r, text: head }; const row = { id: nid(), type: r.type === "p" ? "li" : r.type, text: tail, marker: markerAfter(i) }; next.splice(i + 1, 0, row); focusId.current = row.id; commit(next); }
    else if (e.key === "Backspace" && !r.text && rows.length > 1) { e.preventDefault(); const next = rows.filter((_, k) => k !== i); focusId.current = next[Math.max(0, i - 1)].id; commit(next); }
    else if (e.key === "ArrowUp" && i > 0 && e.target.selectionStart === 0) { focusId.current = rows[i - 1].id; setRows([...rows]); }
    else if (e.key === "ArrowDown" && i < rows.length - 1 && e.target.selectionStart === r.text.length) { focusId.current = rows[i + 1].id; setRows([...rows]); }
  };
  const onPaste = (e, i) => {
    const text = e.clipboardData?.getData("text") || "";
    if (!text.includes("\n") && !/[ⓐ-ⓩ①-⑳]/.test(text)) return;
    e.preventDefault();
    const add = formatDetail(text).map(b => ({ id: nid(), type: b.type, text: b.text, marker: b.marker || "" }));
    if (!add.length) return;
    const next = [...rows]; const keep = rows[i].text.trim() ? [rows[i]] : [];
    next.splice(i, 1, ...keep, ...add); focusId.current = add[add.length - 1].id; commit(next);
  };
  return <div className="kho-de">
    {rows.map((r, i) => <div key={r.id} className={`row k-${r.type}`}>
      <button type="button" data-kdn-bare className="kind" title={`${ROW_KINDS[r.type].label} · 눌러서 바꾸기`} onClick={() => commit(rows.map((x, k) => (k === i ? { ...x, type: ROW_KINDS[x.type].next } : x)))}>{r.type === "li" ? <span className="mk">{rows.slice(0, i + 1).filter(x => x.type === "li").length}</span> : r.type === "note" ? <Lightbulb size={13} /> : <AlignLeft size={13} />}</button>
      <AutoText inputRef={el => { refs.current[r.id] = el; }} value={r.text} placeholder={r.type === "note" ? "참고 메모(주의할 점, 팁)" : r.type === "p" ? "문장" : i === 0 ? "세부 항목을 적고 Enter" : "세부 항목"} onChange={v => { const next = rows.map((x, k) => (k === i ? { ...x, text: v.replace(/\n/g, " ") } : x)); commit(next); }} onKeyDown={e => onKey(e, i)} onPaste={e => onPaste(e, i)} />
      {rows.length > 1 && <button type="button" data-kdn-bare className="rm" title="이 줄 지우기" onClick={() => commit(rows.filter((_, k) => k !== i))}><X size={12} /></button>}
    </div>)}
    <div className="adds"><button type="button" data-kdn-bare onClick={() => insertAfter(rows.length - 1, "li")}><Plus size={12} /> 항목</button><button type="button" data-kdn-bare onClick={() => insertAfter(rows.length - 1, "note")}><Lightbulb size={12} /> 메모</button><small>Enter로 다음 줄</small></div>
    {drafts && <label className="kho-de-draft"><span>기안 예시</span><AutoText label="기안 예시" value={drafts} onChange={v => { setDrafts(v); send(rows, v); }}/></label>}
  </div>;
}

// 단계 내용: 항목(ⓐⓑ, ①②, -, 1)) 은 목록, '*' 줄은 참고 메모, 나머지는 문단
// 원문의 괄호·강조어가 있는 짧은 보충 설명만 표시한다. 저장·복사·인쇄 원문은 바꾸지 않는다.
function DetailText({ text }) {
  return text.split(/(\([^()\n]{1,80}\)|반드시|꼭 |주의사항|(?:중요|필수|금지)(?=[\s!.,:·]|$))/gu).map((part, i) =>
    i % 2 === 0 ? part : part.startsWith("(") && !/중요|필수|금지|불가|(?:\s|[(])[X×✕]\s*\)/iu.test(part)
      ? <span className="ho-context" key={i}>{part}</span>
      : <mark key={i}>{part}</mark>);
}

// 인계 메모 글: 묶음 제목, 이름·설명, 딸린 항목으로 나눠 보여 줘요.
function MemoRows({ items }) {
  return <div role="list" className="mm-rows">{items.map((x, i) => <div role="listitem" key={i} className={x.term ? "mm-row" : "mm-row whole"} data-dot={x.mark === "dot" && !x.term ? "" : undefined}>
    {x.term && <b>{x.term}</b>}<span>{x.text}</span>{x.sub?.length > 0 && <MemoRows items={x.sub}/>}</div>)}</div>;
}
function Memo({ text }) {
  return <div className="kho-memo">{memoGroups(text).map((g, i) => <section key={i}>{g.title && <h4>{g.title}</h4>}<MemoRows items={g.items}/></section>)}</div>;
}
// 주의 사항: 한 줄이면 그대로, 길면 한 줄로 접어 두고 눌러서 펴요. 편 채로 두면 이 기기에서 기억합니다.
const MUST_OPEN_KEY = "kd_handover_must_open";
function MustNote({ text }) {
  const [open, setOpen] = React.useState(() => { try { return localStorage.getItem(MUST_OPEN_KEY) === "1"; } catch { return false; } });
  const label = <><AlertTriangle size={16} aria-hidden="true"/><b>주의 사항</b></>;
  if (!text.trim().includes("\n")) return <div className="kho-must one">{label}<p>{text.trim()}</p></div>;
  const groups = memoGroups(text);
  const titles = groups.map(g => g.title).filter(Boolean);
  const hint = titles.length ? titles.join(", ") : groups[0]?.items[0]?.text || "";
  const toggle = () => setOpen(v => { try { localStorage.setItem(MUST_OPEN_KEY, v ? "0" : "1"); } catch { /* 저장소를 못 쓰면 이번 화면에서만 */ } return !v; });
  return <section className="kho-must" aria-label="주의 사항">
    <button type="button" data-kdn-bare aria-expanded={open} onClick={toggle}>{label}<span className="hint">{open ? "" : hint}</span><em>{open ? "접기" : "펼치기"}<ChevronDown size={16} aria-hidden="true"/></em></button>
    {open && <Memo text={text}/>}
  </section>;
}

// 기안 예시: 필요한 때만 펴서 읽고 그대로 복사한다.
function Draft({ title, text }) {
  const [copied, setCopied] = React.useState(null); // { what, ok }
  const body = officialSpacing(text);
  const copy = async (what, value) => setCopied({ what, ok: await copyText(value) });
  React.useEffect(() => { if (!copied) return; const t = setTimeout(() => setCopied(null), 2000); return () => clearTimeout(t); }, [copied]);
  const button = (what, value) => { const now = copied?.what === what ? copied : null;
    return <button type="button" data-kdn-bare className="kho-ghost" onClick={() => copy(what, value)}>{now?.ok ? <Check size={14}/> : <Copy size={14}/>}<span role="status">{!now ? `${what} 복사` : now.ok ? "복사했어요" : "복사하지 못했어요"}</span></button>; };
  return <details className="kho-draft">
    <summary><span>기안 예시</span><b>{title}</b><em><i className="when-shut">펼치기</i><i className="when-open">접기</i><ChevronDown size={16} aria-hidden="true"/></em></summary>
    <div><p>{body}</p><div className="kho-draft-copy">{title && button("제목", title)}{button("본문", body)}</div></div>
  </details>;
}

function Detail({ text }) {
  const { body, drafts } = splitDrafts(text);
  const blocks = formatDetail(body);
  const out = []; let list = null, no = 0; // 적은 표시(ⓐ·①·-)가 섞여 있어도 1, 2, 3으로 이어서 보여 줘요
  blocks.forEach((b, i) => {
    if (b.type === "li") { if (!list) { list = []; out.push(<ul key={`u${i}`} className="dl">{list}</ul>); } list.push(<li key={i}><span className="mk">{++no}</span><span><DetailText text={b.text}/></span></li>); return; }
    list = null;
    out.push(b.type === "note" ? <p key={i} className="dn"><Info size={15} aria-hidden="true"/><span><strong>참고</strong><span><DetailText text={b.text}/></span></span></p> : <p key={i} className="dp"><DetailText text={b.text}/></p>);
  });
  return <div className="kho-detail">{out}{drafts.map((d, i) => <Draft key={`d${i}`} {...d}/>)}</div>;
}

function StepWhen({ step }) {
  const timing = stepTiming(step);
  return <em className="wh" data-timing={timing || undefined}>
    {step.when}{timing && <span>{timing === "지남" ? "예정일 지남" : timing}</span>}
  </em>;
}

function StepEdit({ step, people = [], onChange, onMove, onDup, onRemove, onUpload, showToast }) {
  const [more, setMore] = React.useState(false);
  return <article className={`kho-step edit${doneNow(step) ? " done" : ""}`}>
    <div className="er">
      <button type="button" data-kdn-bare className="ck" aria-label={`${step.title || "단계"} 올해 완료`} aria-pressed={doneNow(step)} title={doneNow(step) ? "올해 끝냄 취소" : "올해 끝냄"} onClick={() => onChange(toggleDonePatch(step))}>{doneNow(step) && <Check size={12} />}</button>
      <select value={step.month || 0} onChange={e => onChange({ month: Number(e.target.value) })} aria-label="달"><option value={0}>미정</option>{SCHOOL_MONTHS.map(m => <option key={m} value={m}>{m}월</option>)}</select>
      <input aria-label="할 일" className="tt" value={step.title} placeholder="할 일" onChange={e => onChange({ title: e.target.value })} />
      <input className="wh" value={step.when} placeholder="2주" onChange={e => onChange({ when: e.target.value })} aria-label="때" />
      {people.length > 0 && <select className="who" value={step.who || ""} onChange={e => onChange({ who: e.target.value })} aria-label="이 단계 담당"><option value="">담당 미정</option>{people.map(p => <option key={p.id} value={p.id}>{p.label}</option>)}<option value="all">함께</option></select>}
      <span className="ops"><button type="button" data-kdn-bare title="이 단계 복제" onClick={onDup}><CopyPlus size={13} /></button><button type="button" data-kdn-bare title="위로" onClick={() => onMove(-1)}><ArrowUp size={13} /></button><button type="button" data-kdn-bare title="아래로" onClick={() => onMove(1)}><ArrowDown size={13} /></button><button type="button" data-kdn-bare title="지우기" onClick={onRemove}><Trash2 size={13} /></button></span>
    </div>
    <DetailEditor value={step.detail} onChange={v => onChange({ detail: v })} />
    <AutoText label="유의사항" value={step.caution || ""} onChange={caution=>onChange({caution})} placeholder="유의사항"/>
    <AutoText label="완료 기준" value={step.result || ""} onChange={result=>onChange({result})} placeholder="완료 기준"/>
    {(step.links.length > 0 || step.files.length > 0) && <Chips links={step.links} files={step.files} showToast={showToast} onRemoveLink={id => onChange({ links: step.links.filter(l => l.id !== id) })} onRemoveFile={i => onChange({ files: step.files.filter((_, k) => k !== i) })}
      onRenameLink={(id, label) => onChange({ links: step.links.map(l => (l.id === id ? { ...l, label } : l)) })} onRenameFile={(i, label) => onChange({ files: step.files.map((f, k) => (k === i ? { ...f, label } : f)) })} />}
    {more ? <AddMaterial onLink={l => { onChange({ links: [...step.links, l] }); setMore(false); }} onUpload={(list, labels) => { onUpload(list, labels); setMore(false); }} showToast={showToast} /> : <button type="button" data-kdn-bare className="kho-more" onClick={() => setMore(true)}><Plus size={12} /> 자료</button>}
  </article>;
}

function Chips({ links = [], files = [], showToast, large = false, onRemoveLink = null, onRemoveFile = null, onRenameLink = null, onRenameFile = null }) {
  // 이름 바꾸기는 화면 안 입력칸으로(앱·일부 브라우저에서 prompt 창이 안 떠서)
  const [ren, setRen] = React.useState(null); // { key, value, apply }
  const startRen = (key, value, apply) => setRen({ key, value, apply });
  const doneRen = () => { if (!ren) return; const v = ren.value.trim(); if (!v) { showToast("이름을 비울 수는 없어요.", "error"); return; } ren.apply(v); setRen(null); };
  const editor = key => ren?.key === key ? <span className="ren"><input autoFocus value={ren.value} onChange={e => setRen({ ...ren, value: e.target.value })} onKeyDown={e => { if (e.key === "Escape") setRen(null); else onEnter(doneRen)(e); }} /><button type="button" data-kdn-bare className="ok" onClick={doneRen} title="이름 저장"><Check size={12} /></button><button type="button" data-kdn-bare onClick={() => setRen(null)} title="취소"><X size={12} /></button></span> : null;
  return <ul className={`kho-chips${large ? " lg" : ""}`}>
    {links.map(l => { const k = linkKind(l.url); const Icon = KIND_ICON[k.kind] || Globe; const name = l.label || k.label; const key = `l:${l.id}`; return <li key={l.id} className={`k-${k.kind}`}>{editor(key) || <><a href={l.url} target="_blank" rel="noopener noreferrer" title={l.url}><Icon size={14} /><span>{name}</span>{large && <small>{k.label}</small>}<ExternalLink size={11} className="ext" /></a>
      {onRenameLink && <button type="button" data-kdn-bare title="이름 바꾸기" onClick={() => startRen(key, name, v => onRenameLink(l.id, v))}><Pencil size={11} /></button>}
      {onRemoveLink && <button type="button" data-kdn-bare className="del" title="빼기" onClick={() => window.confirm(`'${name}' 링크를 뺄까요?`) && onRemoveLink(l.id)}><X size={12} /></button>}</>}</li>; })}
    {files.map((f, i) => { const name = fileTitle(f); const key = `f:${f.id || i}`; const ext = fileExt(f.fileName); return <li key={f.id || i} className="k-file">{editor(key) || <><button type="button" data-kdn-bare className="open" title={f.label ? `원래 파일: ${f.fileName}` : "내려받기"} onClick={() => openFile(f).catch(e => showToast(e.message, "error"))}><Paperclip size={14} /><span>{name}</span>{large && <small>{ext.replace(".", "").toUpperCase() || "파일"}{f.size ? ` · ${Math.max(1, Math.round(f.size / 1024))}KB` : ""}</small>}</button>
      {onRenameFile && <button type="button" data-kdn-bare title="이름 바꾸기" onClick={() => startRen(key, ext && name.endsWith(ext) ? name.slice(0, -ext.length) : name, v => onRenameFile(i, v))}><Pencil size={11} /></button>}
      {onRemoveFile && <button type="button" data-kdn-bare className="del" title="지우기" onClick={() => window.confirm(`'${name}' 파일을 지울까요?\n지우면 이 업무에서 다시 열 수 없어요.`) && onRemoveFile(i)}><X size={12} /></button>}</>}</li>; })}
  </ul>;
}

function AddMaterial({ onLink, onUpload, showToast }) {
  const [url, setUrl] = React.useState("");
  const [label, setLabel] = React.useState("");
  const [pending, setPending] = React.useState([]); // 고른 파일: 올리기 전에 이름 정하기
  const input = React.useRef(null);
  const add = () => { const u = safeUrl(url); if (!u) { showToast("https://로 시작하는 주소를 붙여 넣어 주세요.", "error"); return; } onLink(newLink(label.trim() || linkKind(u).label, u)); setUrl(""); setLabel(""); };
  const send = () => { onUpload(pending.map(p => p.file), pending.map(p => p.name)); setPending([]); };
  return <div className="kho-addmat-wrap">
    <div className="kho-addmat">
      <input value={url} onChange={e => setUrl(e.target.value)} placeholder="시트·문서·폴더 주소 붙여 넣기" onKeyDown={onEnter(add)} />
      <input value={label} onChange={e => setLabel(e.target.value)} placeholder="링크 이름(선택)" onKeyDown={onEnter(add)} className="lb" />
      <button type="button" data-kdn-bare className="kho-ghost" disabled={!url.trim()} onClick={add}><Link2 size={13} /> 붙이기</button>
      <button type="button" data-kdn-bare className="kho-ghost" onClick={() => input.current?.click()}><Paperclip size={13} /> 파일</button>
      <input ref={input} type="file" multiple hidden onChange={e => { const list = Array.from(e.target.files || []).slice(0, 5); if (!list.length) return; e.target.value = ""; setPending(list.map(file => ({ file, name: stripExt(file.name) }))); }} />
    </div>
    {pending.length > 0 && <div className="kho-pending">
      <b>파일 이름 정하기</b>
      {pending.map((p, k) => <label key={k}><Paperclip size={13} /><input value={p.name} autoFocus={k === 0} onChange={e => setPending(list => list.map((x, n) => (n === k ? { ...x, name: e.target.value } : x)))} onKeyDown={onEnter(send)} /><small>{fileExt(p.file.name)}</small></label>)}
      <div className="ft"><button type="button" data-kdn-bare className="kho-ghost" onClick={() => setPending([])}>취소</button><button type="button" data-kdn-bare className="kho-pri" disabled={pending.some(p => !p.name.trim())} onClick={send}>{pending.length}개 올리기</button></div>
    </div>}
  </div>;
}

// 인쇄할 문서를 고른다. 한 장 인계서는 화면에서 내용을 확인하고 고친 뒤 인쇄한다.
function PrintMenu({ onFull, onSheet }) {
  const [open, setOpen] = React.useState(false);
  const wrap = React.useRef(null);
  React.useEffect(() => {
    if (!open) return;
    const off = e => { if (!wrap.current?.contains(e.target)) setOpen(false); };
    const esc = e => { if (e.key === "Escape") { setOpen(false); wrap.current?.querySelector("button")?.focus(); } };
    document.addEventListener("pointerdown", off);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("pointerdown", off); document.removeEventListener("keydown", esc); };
  }, [open]);
  if (!onSheet) return <button type="button" data-kdn-bare className="kho-ghost ho-line" onClick={onFull}><Printer size={15} /> 인쇄·PDF</button>;
  const run = action => () => { setOpen(false); action(); };
  return <span className="share-wrap" ref={wrap}>
    <button type="button" data-kdn-bare className="kho-ghost ho-line" aria-expanded={open} onClick={() => setOpen(v => !v)}><Printer size={15} /> 인쇄·PDF<ChevronDown size={14} aria-hidden="true"/></button>
    {open && <div className="kho-pop ho-print-menu">
      <button type="button" data-kdn-bare title="모든 단계의 내용과 자료 목록" onClick={run(onFull)}><FileText size={17} aria-hidden="true"/><b>전체 인계서</b></button>
      <button type="button" data-kdn-bare title="업무 개요와 연간 순서를 한 장으로" onClick={run(onSheet)}><AlignLeft size={17} aria-hidden="true"/><b>한 장 인계서</b></button>
    </div>}
  </span>;
}

function SharePop({ duty, canEdit, teachers, onClose, onCopyLink, onCopyText, onEditors }) {
  const ref = React.useRef(null);
  React.useEffect(() => {
    const off = e => { if (!ref.current?.parentElement?.contains(e.target)) onClose(); };
    const esc = e => { if (e.key === "Escape") { ref.current?.parentElement?.querySelector("button")?.focus(); onClose(); } };
    document.addEventListener("pointerdown", off);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("pointerdown", off); document.removeEventListener("keydown", esc); };
  }, [onClose]);
  const add = id => { const t = teachers.find(x => String(x.id) === id); if (t && !duty.editors.some(e => e.id === String(t.id))) onEditors([...duty.editors, { id: String(t.id), name: String(t.name) }]); };
  return <div className="kho-pop" ref={ref}>
    <button type="button" data-kdn-bare onClick={() => { onCopyLink(); onClose(); }}><Link2 size={14} /><span><b>링크 복사</b><small>로그인하면 이 업무가 바로 열려요</small></span></button>
    <button type="button" data-kdn-bare onClick={() => { onCopyText(); onClose(); }}><Copy size={14} /><span><b>글로 복사</b><small>요약과 타임라인을 메신저에 붙여 넣기</small></span></button>
    {canEdit && <div className="eds"><b><Users size={13} /> 함께 고칠 선생님</b>
      {duty.editors.length ? <ul>{duty.editors.map(e => <li key={e.id}>{e.name}<button type="button" data-kdn-bare onClick={() => onEditors(duty.editors.filter(x => x.id !== e.id))} aria-label="빼기"><X size={11} /></button></li>)}</ul> : <small>담당이 아니어도 이 업무를 같이 고칠 수 있게 해요</small>}
      <select value="" onChange={e => add(e.target.value)}><option value="">선생님 추가</option>{teachers.filter(t => !duty.editors.some(e => e.id === String(t.id))).map(t => <option key={t.id} value={t.id}>{t.name}</option>)}</select></div>}
  </div>;
}

function PasteModal({ onClose, onApply }) {
  const [text, setText] = React.useState("");
  const steps = React.useMemo(() => parseSheetRows(text), [text]);
  return createPortal(<div className="kho-modal" role="dialog" aria-modal="true" onClick={e => e.target === e.currentTarget && onClose()}><style>{CSS}</style>
    <div className="box">
      <header><b>시트에서 붙여넣기</b><button type="button" data-kdn-bare className="x" onClick={onClose} aria-label="닫기"><X size={16} /></button></header>
      <p>구글 시트·엑셀에서 <em>시기 · 할 일 · 내용</em> 칸을 머리글째 골라 복사(Ctrl+C)한 뒤 아래에 붙여 넣으세요. 링크가 있으면 자료로 붙어요.</p>
      <textarea autoFocus value={text} onChange={e => setText(e.target.value)} placeholder={"시기\t할 일\t내용\n3월\t계획 수립\t계획서 작성, 예산 협의\n5월 2주\t체험처 섭외\t협조 공문 발송"} />
      {steps.length > 0 && <div className="pv"><small>{steps.length}단계로 읽었어요</small><ol>{steps.slice(0, 6).map(s => <li key={s.id}><em>{s.month ? `${s.month}월` : "미정"}</em><b>{s.title}</b><span>{s.detail}</span></li>)}{steps.length > 6 && <li className="more">외 {steps.length - 6}단계</li>}</ol></div>}
      <footer><button type="button" data-kdn-bare className="kho-ghost" onClick={onClose}>닫기</button><button type="button" data-kdn-bare className="kho-pri" disabled={!steps.length} onClick={() => onApply(steps)}>{steps.length ? `${steps.length}단계 넣기` : "붙여 넣어 주세요"}</button></footer>
    </div>
  </div>, document.body);
}

function AutoText({ label, value, onChange, placeholder, inputRef = null, onKeyDown, onPaste }) {
  const el = React.useRef(null);
  React.useLayoutEffect(() => { const t = el.current; if (t) { t.style.height = "auto"; t.style.height = `${Math.max(onKeyDown ? 32 : 38, t.scrollHeight)}px`; } }, [value]);
  return <textarea ref={node => { el.current = node; if (inputRef) inputRef(node); }} rows={1} aria-label={label || placeholder} value={value} placeholder={placeholder} onChange={e => onChange(e.target.value)} onKeyDown={onKeyDown} onPaste={onPaste} />;
}

function Comments({ list, actor, canModerate, onAdd, onRemove }) {
  const [text, setText] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const myId = String(actor?.id || "");
  const send = async () => { if (!text.trim() || busy) return; setBusy(true); const ok = await onAdd(text); setBusy(false); if (ok) setText(""); };
  return <div className="kho-cm">
    {list.length ? <ul>{list.map(c => <li key={c.id} className={c.byId && c.byId === myId ? "me" : ""}><header><b>{c.by}</b><small>{fmtAtFull(c.at)}</small>{(canModerate || (c.byId && c.byId === myId)) && <button type="button" data-kdn-bare title="지우기" onClick={() => onRemove(c.id)}><Trash2 size={12} /></button>}</header><p>{c.text}</p></li>)}</ul> : <p className="kho-nil">궁금한 점을 남기면 담당 선생님이 답해요.</p>}
    <div className="new"><AutoText value={text} onChange={setText} placeholder="코멘트 남기기" /><button type="button" data-kdn-bare className="kho-pri" disabled={!text.trim() || busy} onClick={send}>{busy ? <Loader2 size={14} className="spin" /> : <MessageSquare size={14} />} 남기기</button></div>
  </div>;
}

const CSS = `
.kho{display:grid;gap:12px;color:var(--kdn-ink,#17181d);--kho-acc:#ff7a3d;--kho-acc-ink:#c2410c;--kho-soft:var(--kdn-surface-2,color-mix(in srgb,currentColor 7%,transparent))}
.kho .spin{animation:kho-spin 1s linear infinite}@keyframes kho-spin{to{transform:rotate(360deg)}}
.kho-loading{display:flex;align-items:center;gap:8px;color:var(--kdn-muted,#8a8f99);font-size:14px}
.kho-pri,.kho-ghost{display:inline-flex;align-items:center;justify-content:center;gap:6px;height:36px;padding:0 14px;border-radius:10px;font:inherit;font-size:13.5px;font-weight:700;cursor:pointer;white-space:nowrap}
.kho-pri{border:1px solid var(--kdn-ink,#17181d);background:var(--kdn-ink,#17181d);color:var(--kdn-surface,#fff)}
.kho-ghost{border:1px solid var(--kdn-line,#e2dfd8);background:var(--kdn-surface,#fff);color:var(--kdn-ink-soft,#3d4048)}
.kho-ghost.on{border-color:var(--kho-acc);color:var(--kho-acc-ink);background:color-mix(in srgb,var(--kho-acc) 9%,var(--kdn-surface,#fff))}
.kho-pri:disabled,.kho-ghost:disabled{opacity:.45;cursor:default}
.kho-top{display:flex;flex-wrap:wrap;align-items:center;gap:10px 14px}
.kho-top .ttl{font-size:20px;font-weight:800;letter-spacing:-.02em}
.kho-body{display:grid;grid-template-columns:minmax(280px,340px) minmax(0,1fr);gap:16px;align-items:start}
@media (max-width:960px){.kho-body{grid-template-columns:1fr}.kho-body.has-sel .kho-list{display:none}}
.kho-list{display:grid;gap:8px;position:sticky;top:72px;max-height:calc(100vh - 92px);overflow:auto;padding:2px;scrollbar-width:none}
.kho-list::-webkit-scrollbar{display:none}
@media (max-width:960px){.kho-list{position:static;max-height:none;overflow:visible}}
.kho-list .tools{display:flex;gap:6px}
.kho-list .srch{flex:1;display:flex;align-items:center;gap:6px;height:36px;padding:0 10px;border-radius:10px;border:1px solid var(--kdn-line,#e2dfd8);background:var(--kdn-surface,#fff);color:var(--kdn-muted,#8a8f99)}
.kho-list .srch input{flex:1;min-width:0;border:0;outline:0;background:transparent;font:inherit;font-size:13.5px;color:var(--kdn-ink,#17181d)}
.kho-list .none,.kho-nil{margin:0;font-size:13px;color:var(--kdn-muted,#8a8f99)}
.kho-list .mng-dept{display:flex;gap:10px;align-items:center;font-size:13px;font-weight:700}.kho-list .mng-dept button{font:inherit;font-size:12.5px;color:var(--kho-acc-ink);background:none;border:0;cursor:pointer;padding:0}
.kho-role{border-radius:14px;background:var(--kdn-surface,#fff);border:1px solid var(--kdn-line,#ebe9e4)}
.kho-role.mine{border-color:color-mix(in srgb,var(--kho-acc) 50%,transparent)}
.kho-role>header{display:flex;align-items:center;gap:8px;min-height:40px;padding:6px 8px 2px 12px}
.kho-role>header b{font-size:12.5px;font-weight:800;color:var(--kdn-ink,#17181d)}
.kho-role .who{font-size:12.5px;color:var(--kdn-ink-soft,#5b606b)}.kho-role .who.nil{color:var(--kdn-muted,#a4a8b1)}
.kho-role .me{font-size:11px;font-weight:800;color:var(--kho-acc-ink);padding:2px 7px;border-radius:99px;background:color-mix(in srgb,var(--kho-acc) 12%,transparent)}
.kho-role .claim{margin-left:auto;height:26px;padding:0 9px;border-radius:8px;border:0;background:transparent;color:var(--kho-acc-ink);font:inherit;font-size:12px;font-weight:800;cursor:pointer}
.kho-role .claim:hover{background:color-mix(in srgb,var(--kho-acc) 10%,transparent)}
.kho-role select,.kho-role .mng input,.kho-role .mng-duty input{height:28px;padding:0 8px;border-radius:8px;border:1px solid var(--kdn-line,#e2dfd8);background:var(--kdn-surface,#fff);color:var(--kdn-ink,#17181d);font:inherit;font-size:12.5px}
.kho-role .mng{display:flex;gap:4px;margin-left:auto}.kho-role .mng input{width:90px}
.kho-role .mng button,.kho-role .mng-duty button{display:grid;place-items:center;width:28px;height:28px;border-radius:8px;border:1px solid var(--kdn-line,#e2dfd8);background:var(--kdn-surface,#fff);color:#b42318;cursor:pointer}
.kho-role ul{list-style:none;margin:0;padding:2px 4px 6px}
.kho-role li>button{display:flex;align-items:center;gap:8px;width:100%;min-height:36px;padding:6px 8px;border-radius:9px;border:0;background:transparent;text-align:left;color:inherit;font:inherit;cursor:pointer}
.kho-role li>button:hover{background:var(--kho-soft)}
.kho-role li>button.on{background:color-mix(in srgb,var(--kho-acc) 11%,var(--kdn-surface,#fff))}
.kho .dot{flex:none;display:inline-block;width:7px;height:7px;border-radius:50%;background:var(--kdn-line,#d9d6cf)}.kho .dot.on{background:#22a06b}
.kho-role li .tx{flex:1;min-width:0;font-size:13.5px;line-height:1.4;overflow:hidden;text-overflow:ellipsis;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;word-break:keep-all}
.kho-role li small{flex:none;font-size:11.5px;color:var(--kdn-muted,#8a8f99)}
.kho-role li .go{flex:none;color:var(--kdn-muted,#c3c6cc);opacity:0}.kho-role li>button:hover .go,.kho-role li>button.on .go{opacity:1}
.kho-role .mng-duty{display:flex;gap:4px;padding:3px 4px}.kho-role .mng-duty input{flex:1;min-width:0}
.kho-role .add-duty{margin:0 8px 8px;height:28px;padding:0 10px;border-radius:8px;border:1px dashed var(--kdn-line,#d9d6cf);background:transparent;color:var(--kdn-ink-soft,#5b606b);font:inherit;font-size:12.5px;cursor:pointer}
.kho-list .add-role{display:flex;align-items:center;justify-content:center;gap:6px;height:40px;border-radius:12px;border:1px dashed var(--kdn-line,#d9d6cf);background:transparent;color:var(--kdn-ink-soft,#3d4048);font:inherit;font-weight:700;cursor:pointer}
.kho-list .common{margin:2px 4px 0;font-size:12.5px;line-height:1.5;color:var(--kdn-muted,#8a8f99)}.kho-list .common b{color:var(--kdn-ink-soft,#5b606b)}
.kho-main{min-width:0}
.kho-guide{display:grid;gap:6px;padding:28px;border-radius:16px;border:1px dashed var(--kdn-line,#d9d6cf);color:var(--kdn-ink-soft,#5b606b)}
.kho-guide b{font-size:16px;color:var(--kdn-ink,#17181d)}.kho-guide p{margin:0;font-size:14px;line-height:1.6}.kho-guide em{font-style:normal;font-weight:800;color:var(--kdn-ink,#17181d)}.kho-guide .dot{margin:0 2px 1px 4px;vertical-align:middle}
.kho-task{display:grid;gap:12px}
.kho-head{display:grid;gap:4px;padding:16px 18px;border-radius:16px;background:var(--kdn-surface,#fff);border:1px solid var(--kdn-line,#ebe9e4)}
.kho-head .back{display:none;justify-self:start;margin-bottom:4px;height:28px;padding:0 10px;border-radius:8px;border:1px solid var(--kdn-line,#e2dfd8);background:var(--kdn-surface,#fff);color:var(--kdn-ink-soft,#3d4048);font:inherit;font-size:12.5px;font-weight:700;cursor:pointer}
.kho-head .crumb{font-size:12.5px;font-weight:700;color:var(--kdn-muted,#8a8f99)}
.kho-head .row{display:flex;align-items:flex-start;gap:10px}
.kho-head .kho-crumb{flex:1;min-width:0;align-self:center;font-size:14px;font-weight:700;color:var(--kdn-ink-soft,#3d4048)}
.kho-main>.kdhx{margin:0}
.kho-head h2{flex:1;min-width:0;margin:0;font-size:21px;font-weight:800;line-height:1.35;letter-spacing:-.02em;word-break:keep-all}
.kho-head .acts{display:flex;align-items:center;gap:6px;flex:none}
.kho-head .x{display:grid;place-items:center;width:36px;height:36px;border-radius:10px;border:0;background:transparent;color:var(--kdn-muted,#8a8f99);cursor:pointer}.kho-head .x:hover{background:var(--kho-soft)}
.kho-head .meta{font-size:12.5px;color:var(--kdn-muted,#8a8f99)}
@media (max-width:960px){.kho-head .back{display:inline-flex;align-items:center}.kho-head .x{display:none}}
@media (max-width:560px){.kho-head .row{flex-direction:column}.kho-head .acts{align-self:stretch}.kho-head .acts>*{flex:1}.kho-head .acts .share-wrap .kho-ghost{width:100%}}
.share-wrap{position:relative;display:inline-flex}
.kho-pop{position:absolute;right:0;top:calc(100% + 6px);z-index:30;width:280px;display:grid;gap:2px;padding:6px;border-radius:14px;background:var(--kdn-surface,#fff);border:1px solid var(--kdn-line,#e2dfd8);box-shadow:0 16px 40px rgba(20,24,33,.16)}
.kho-pop>button{display:flex;gap:10px;align-items:flex-start;padding:9px 10px;border-radius:10px;border:0;background:transparent;text-align:left;color:inherit;font:inherit;cursor:pointer}.kho-pop>button:hover{background:var(--kho-soft)}
.kho-pop>button svg{margin-top:2px;color:var(--kdn-ink-soft,#5b606b)}.kho-pop span{display:grid;gap:1px}.kho-pop b{font-size:13.5px}.kho-pop small{font-size:12px;color:var(--kdn-muted,#8a8f99)}
.kho-pop .eds{display:grid;gap:6px;margin-top:4px;padding:10px;border-top:1px solid var(--kdn-line,#eceae5)}.kho-pop .eds>b{display:flex;align-items:center;gap:5px}
.kho-pop .eds ul{list-style:none;margin:0;padding:0;display:flex;flex-wrap:wrap;gap:4px}.kho-pop .eds li{display:inline-flex;align-items:center;gap:4px;height:26px;padding:0 4px 0 9px;border-radius:99px;background:var(--kho-soft);font-size:12.5px;font-weight:700}
.kho-pop .eds li button{display:grid;place-items:center;width:18px;height:18px;border:0;border-radius:50%;background:transparent;color:var(--kdn-muted,#8a8f99);cursor:pointer}
.kho-pop select{height:32px;padding:0 8px;border-radius:8px;border:1px solid var(--kdn-line,#e2dfd8);background:var(--kdn-surface,#fff);color:var(--kdn-ink,#17181d);font:inherit;font-size:13px}
.kho-parts{display:grid;gap:8px;padding:14px 16px;border-radius:16px;background:color-mix(in srgb,#2563eb 5%,var(--kdn-surface,#fff));border:1px solid color-mix(in srgb,#2563eb 18%,var(--kdn-line,#ebe9e4))}
.kho-parts .hd{display:flex;align-items:center;gap:8px}.kho-parts .hd b{font-size:13.5px}
.kho-parts .tag{font-size:11.5px;font-weight:800;color:#1d4ed8;padding:2px 8px;border-radius:99px;background:color-mix(in srgb,#2563eb 12%,transparent)}
.kho-parts .lnk{margin-left:auto;border:0;background:none;color:#1d4ed8;font:inherit;font-size:12.5px;font-weight:700;cursor:pointer;padding:0}
.kho-parts .cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:8px}
.kho-parts .part{display:grid;grid-template-columns:auto minmax(0,1fr);column-gap:10px;row-gap:2px;padding:10px 12px;border-radius:12px;background:var(--kdn-surface,#fff);border:1px solid var(--kdn-line,#e7e5e0);cursor:pointer;text-align:left}
.kho-parts .part.me{border-color:#2563eb;cursor:default;box-shadow:0 0 0 1px #2563eb}
.kho-parts .part .no{grid-row:1/3;display:grid;place-items:center;width:26px;height:26px;border-radius:8px;background:#1d4ed8;color:#fff;font-size:13px;font-weight:800}
.kho-parts .part:not(.me) .no{background:var(--kho-soft);color:var(--kdn-ink-soft,#5b606b)}
.kho-parts .who{font-size:12px;font-weight:700;color:var(--kdn-muted,#8a8f99)}
.kho-parts .pt{font-size:13.5px;font-weight:700;line-height:1.45}.kho-parts .pt.nil{font-weight:500;color:var(--kdn-muted,#a4a8b1)}
.kho-parts input{height:32px;padding:0 10px;border-radius:8px;border:1px solid var(--kdn-line,#e2dfd8);background:var(--kdn-surface,#fff);color:var(--kdn-ink,#17181d);font:inherit;font-size:13px}
.kho textarea{width:100%;box-sizing:border-box;resize:none;padding:8px 10px;border-radius:10px;border:1px solid var(--kdn-line,#e2dfd8);background:var(--kdn-surface,#fff);color:var(--kdn-ink,#17181d);font:inherit;font-size:13.5px;line-height:1.6;overflow:hidden}
.kho textarea:focus,.kho input:focus,.kho select:focus{outline:0;border-color:var(--kho-acc);box-shadow:0 0 0 3px color-mix(in srgb,var(--kho-acc) 16%,transparent)}
.kho-card{display:grid;gap:12px;padding:6px 18px 18px;border-radius:16px;background:var(--kdn-surface,#fff);border:1px solid var(--kdn-line,#ebe9e4)}
.kho-empty{display:grid;gap:12px;justify-items:start;padding:18px 0 6px}.kho-empty p{margin:0;font-size:14px;color:var(--kdn-ink-soft,#5b606b)}.kho-empty .row{display:flex;flex-wrap:wrap;gap:6px}
.kho-tl{list-style:none;margin:4px 0 0;padding:0;display:grid}
.kho-tl>li{display:grid;grid-template-columns:52px minmax(0,1fr);gap:12px;position:relative}
.kho-tl>li::before{content:"";position:absolute;left:25px;top:30px;bottom:0;width:2px;background:var(--kdn-line,#eceae5)}
.kho-tl>li:last-child::before{display:none}
.kho-tl .mo{position:relative;z-index:1;align-self:start;display:grid;place-items:center;height:26px;margin-top:6px;border-radius:99px;background:var(--kdn-ink,#17181d);color:var(--kdn-surface,#fff);font-size:12px;font-weight:800}
.kho-tl .mo.nil{background:var(--kho-soft);color:var(--kdn-ink-soft,#5b606b)}
.kho-tl .steps{display:grid;gap:2px;padding-bottom:14px}
.kho-step{display:flex;gap:10px;padding:8px 6px;border-radius:10px}
.kho-step .ck{flex:none;display:grid;place-items:center;width:20px;height:20px;margin-top:2px;border-radius:50%;border:1.5px solid var(--kdn-line,#c9c5bd);background:var(--kdn-surface,#fff);color:#fff;cursor:pointer;padding:0}
.kho-step .ck[aria-pressed=true]{background:#22a06b;border-color:#22a06b}.kho-step .ck:disabled{cursor:default}
.kho-step .bd{display:grid;gap:4px;min-width:0}
.kho-step .bd b{font-size:14.5px;font-weight:800;line-height:1.45}.kho-step .bd b em{margin-left:8px;font-style:normal;font-size:12px;font-weight:700;color:var(--kdn-muted,#8a8f99)}
.kho-step .bd p{margin:0;font-size:13.5px;line-height:1.6;color:var(--kdn-ink-soft,#5b606b);white-space:pre-wrap;word-break:keep-all}
.kho-cal{display:inline-flex;align-items:center;gap:3px;height:24px;padding:0 8px;margin-left:6px;border:1px solid var(--kdn-line,#e2e8f0);border-radius:99px;background:transparent;color:var(--kdn-muted,#64748b);font:inherit;font-size:12.5px;font-weight:700;cursor:pointer}.kho-cal:hover{color:var(--kdn-accent,#ea580c);border-color:currentColor}.kho-cal:active{transform:scale(.97)}
.kho-last{font-style:normal;margin-left:6px;padding:1px 7px;border-radius:99px;font-size:12px;font-weight:700;color:#64748b;background:color-mix(in srgb,#64748b 12%,transparent)}
.kho-de .kind .mk{font-size:14px;font-weight:700;line-height:1}
.kho-step.done .bd b{color:var(--kdn-muted,#8a8f99)}
.kho-step.edit{display:grid;gap:6px;padding:10px;border:1px solid var(--kdn-line,#e7e5e0);margin-bottom:6px}
.kho-step.edit .er{display:flex;align-items:center;gap:6px}
.kho-step.edit select,.kho-step.edit input{height:34px;padding:0 8px;border-radius:8px;border:1px solid var(--kdn-line,#e2dfd8);background:var(--kdn-surface,#fff);color:var(--kdn-ink,#17181d);font:inherit;font-size:13px}
.kho-step.edit select{width:68px}.kho-step.edit .tt{flex:1;min-width:0;font-weight:700;font-size:14px}.kho-step.edit .wh{width:64px}
.kho-step.edit .ops{display:inline-flex}.kho-step.edit .ops button{display:grid;place-items:center;width:28px;height:28px;border:0;border-radius:8px;background:transparent;color:var(--kdn-muted,#a4a8b1);cursor:pointer}.kho-step.edit .ops button:hover{background:var(--kho-soft);color:var(--kdn-ink,#17181d)}
@media (max-width:560px){.kho-step.edit .er{flex-wrap:wrap}.kho-step.edit .tt{flex-basis:100%;order:5}}
.kho-more{justify-self:start;display:inline-flex;align-items:center;gap:4px;height:26px;padding:0 8px;border-radius:8px;border:0;background:transparent;color:var(--kdn-muted,#8a8f99);font:inherit;font-size:12.5px;font-weight:700;cursor:pointer}.kho-more:hover{background:var(--kho-soft);color:var(--kdn-ink,#17181d)}
.kho-addrow{display:flex;flex-wrap:wrap;gap:6px;padding-left:64px}
@media (max-width:560px){.kho-addrow{padding-left:0}.kho-tl>li{grid-template-columns:44px minmax(0,1fr);gap:8px}.kho-tl>li::before{left:21px}}
.kho-chips{list-style:none;margin:2px 0 0;padding:0;display:flex;flex-wrap:wrap;gap:6px}
.kho-chips li{display:inline-flex;align-items:center;max-width:100%;border-radius:8px;background:var(--kho-soft);overflow:hidden}
.kho-chips li a,.kho-chips li .open{display:inline-flex;align-items:center;gap:6px;min-width:0;height:28px;padding:0 9px;color:var(--kdn-ink,#17181d);text-decoration:none;font:inherit;font-size:12.5px;font-weight:700;background:none;border:0;cursor:pointer}
.kho-chips li span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:240px}.kho-chips li small{font-size:11px;font-weight:600;color:var(--kdn-muted,#8a8f99)}
.kho-chips li .ext{color:var(--kdn-muted,#a4a8b1)}
.kho-chips li>button:not(.open){display:grid;place-items:center;width:24px;height:28px;border:0;background:transparent;color:var(--kdn-muted,#8a8f99);cursor:pointer}
.kho-chips.lg li{border-radius:10px;border:1px solid var(--kdn-line,#e7e5e0);background:var(--kdn-surface,#fff)}.kho-chips.lg li a,.kho-chips.lg li .open{height:40px;padding:0 12px;font-size:13.5px}
.kho-chips .k-sheet svg:first-child{color:#16a34a}.kho-chips .k-doc svg:first-child{color:#2563eb}.kho-chips .k-slide svg:first-child{color:#d97706}.kho-chips .k-form svg:first-child{color:#7c3aed}.kho-chips .k-drive svg:first-child{color:#0e7490}.kho-chips .k-file svg:first-child{color:var(--kho-acc-ink)}
.kho-files{display:grid;gap:12px;padding-top:6px}
.kho-addmat{display:flex;flex-wrap:wrap;gap:6px}.kho-addmat input{flex:2 1 220px;height:36px;padding:0 10px;border-radius:10px;border:1px solid var(--kdn-line,#e2dfd8);background:var(--kdn-surface,#fff);color:var(--kdn-ink,#17181d);font:inherit;font-size:13px}.kho-addmat input.lb{flex:1 1 120px}
.kho-cm{display:grid;gap:10px;padding-top:6px}.kho-cm ul{list-style:none;margin:0;padding:0;display:grid;gap:8px}
.kho-cm li{padding:10px 12px;border-radius:12px;background:var(--kho-soft)}.kho-cm li.me{background:color-mix(in srgb,var(--kho-acc) 7%,var(--kdn-surface,#fff))}
.kho-cm li header{display:flex;align-items:center;gap:8px}.kho-cm li header b{font-size:13px}.kho-cm li header small{font-size:11.5px;color:var(--kdn-muted,#8a8f99)}
.kho-cm li header button{margin-left:auto;display:grid;place-items:center;width:24px;height:24px;border:0;border-radius:6px;background:transparent;color:var(--kdn-muted,#8a8f99);cursor:pointer}
.kho-cm li p{margin:4px 0 0;font-size:13.5px;line-height:1.6;white-space:pre-wrap}
.kho-cm .new{display:flex;gap:8px;align-items:flex-end}.kho-cm .new textarea{flex:1}.kho-cm .new .kho-pri{flex:none}
.kho-modal{position:fixed;inset:0;z-index:1000;display:grid;place-items:center;padding:16px;background:rgba(15,18,25,.45)}
.kho-modal .box{width:min(640px,100%);max-height:calc(100vh - 32px);overflow:auto;display:grid;gap:10px;padding:18px;border-radius:18px;background:var(--kdn-surface,#fff);color:var(--kdn-ink,#17181d);box-shadow:0 24px 60px rgba(15,18,25,.3)}
.kho-modal header{display:flex;align-items:center}.kho-modal header b{flex:1;font-size:17px}.kho-modal .x{display:grid;place-items:center;width:32px;height:32px;border:0;border-radius:8px;background:transparent;color:var(--kdn-muted,#8a8f99);cursor:pointer}
.kho-modal p{margin:0;font-size:13.5px;line-height:1.6;color:var(--kdn-ink-soft,#5b606b)}.kho-modal p em{font-style:normal;font-weight:800;color:var(--kdn-ink,#17181d)}
.kho-modal textarea{width:100%;box-sizing:border-box;min-height:150px;padding:10px;border-radius:12px;border:1px solid var(--kdn-line,#e2dfd8);background:var(--kho-soft);color:var(--kdn-ink,#17181d);font:13px/1.6 ui-monospace,monospace;resize:vertical}
.kho-modal .pv{display:grid;gap:6px}.kho-modal .pv small{font-size:12.5px;font-weight:800;color:#15803d}
.kho-modal .pv ol{list-style:none;margin:0;padding:0;display:grid;gap:4px}.kho-modal .pv li{display:grid;grid-template-columns:44px minmax(0,auto) minmax(0,1fr);gap:8px;align-items:baseline;font-size:13px}
.kho-modal .pv li em{font-style:normal;font-weight:800;color:var(--kdn-muted,#8a8f99)}.kho-modal .pv li span{color:var(--kdn-muted,#8a8f99);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.kho-modal .pv li.more{display:block;color:var(--kdn-muted,#8a8f99)}
.kho-modal footer{display:flex;justify-content:flex-end;gap:6px}

/* ── 구분감: 면 색·띠·배지 ── */
.kho{--kho-s1:#ea580c;--kho-s1-soft:color-mix(in srgb,#ff7a3d 9%,var(--kdn-surface,#fff));--kho-s2:#2563eb;--kho-s2-soft:color-mix(in srgb,#2563eb 8%,var(--kdn-surface,#fff))}
.kho-top{padding:12px 14px;border-radius:16px;background:var(--kdn-surface,#fff);border:1px solid var(--kdn-line,#ebe9e4)}
.kho-role{overflow:hidden;box-shadow:0 1px 2px rgba(20,24,33,.04)}
.kho-role>header{min-height:42px;padding:6px 8px 6px 10px;background:var(--kho-soft);border-bottom:1px solid var(--kdn-line,#ebe9e4)}
.kho-role .rn{display:inline-flex;align-items:center;height:22px;padding:0 9px;border-radius:99px;background:var(--kdn-ink,#17181d);color:var(--kdn-surface,#fff)!important;font-size:12px!important}
.kho-role.mine>header{background:color-mix(in srgb,var(--kho-acc) 14%,var(--kdn-surface,#fff));border-bottom-color:color-mix(in srgb,var(--kho-acc) 30%,transparent)}
.kho-role.mine .rn{background:var(--kho-acc)}
.kho-role .who{font-weight:700}
.kho-role .claim{border:1px solid color-mix(in srgb,var(--kho-acc) 45%,transparent);background:var(--kdn-surface,#fff)}
.kho-role ul{padding:4px}
.kho-role li+li{border-top:1px dashed var(--kdn-line,#eceae5)}
.kho-role li>button{min-height:40px}
.kho-role li .st{flex:none;display:inline-block;width:15px;height:15px;border-radius:50%;border:1.5px solid var(--kdn-line,#d4d1ca);box-sizing:border-box}
.kho-role li svg.st{border:0;color:#16a34a}
.kho-role li small{padding:1px 7px;border-radius:99px;background:color-mix(in srgb,#16a34a 12%,transparent);color:#15803d;font-weight:800}
.kho-role li>button.on{background:color-mix(in srgb,var(--kho-acc) 13%,var(--kdn-surface,#fff));box-shadow:inset 3px 0 0 var(--kho-acc)}
.kho-guide{background:var(--kdn-surface,#fff)}.kho-guide .gk{color:#16a34a;vertical-align:-2px}
.kho-head{border-left:5px solid var(--kho-acc);background:linear-gradient(90deg,color-mix(in srgb,var(--kho-acc) 7%,var(--kdn-surface,#fff)),var(--kdn-surface,#fff) 60%)}
.kho-head .crumb{display:inline-flex;align-self:start;width:max-content;max-width:100%;padding:2px 10px;border-radius:99px;background:color-mix(in srgb,var(--kho-acc) 12%,transparent);color:var(--kho-acc-ink)}
.kho-tl .mo.s1{background:var(--kho-s1)}.kho-tl .mo.s2{background:var(--kho-s2)}
.kho-tl>li.s1::before{background:color-mix(in srgb,var(--kho-s1) 30%,transparent)}.kho-tl>li.s2::before{background:color-mix(in srgb,var(--kho-s2) 30%,transparent)}
.kho-tl .steps{gap:8px}
.kho-step:not(.edit){padding:10px 12px;border-radius:12px;background:var(--kho-soft);border:1px solid var(--kdn-line,#e7e5e0)}
.kho-tl>li.s1 .kho-step:not(.edit){background:var(--kho-s1-soft);border-left-color:color-mix(in srgb,var(--kho-s1) 55%,transparent)}
.kho-tl>li.s2 .kho-step:not(.edit){background:var(--kho-s2-soft);border-left-color:color-mix(in srgb,var(--kho-s2) 55%,transparent)}
.kho-step.done:not(.edit){background:color-mix(in srgb,#16a34a 8%,var(--kdn-surface,#fff))!important;border-left-color:#16a34a!important}
.kho-step.edit{background:var(--kdn-surface,#fff);box-shadow:0 1px 3px rgba(20,24,33,.06)}
.kho-tl>li.s1 .kho-step.edit{border-left:3px solid var(--kho-s1)}.kho-tl>li.s2 .kho-step.edit{border-left:3px solid var(--kho-s2)}
.kho-chips li{background:var(--kdn-surface,#fff);border:1px solid var(--kdn-line,#e2dfd8)}
.kho-chips .k-sheet{background:color-mix(in srgb,#16a34a 8%,var(--kdn-surface,#fff));border-color:color-mix(in srgb,#16a34a 30%,transparent)}
.kho-chips .k-doc{background:color-mix(in srgb,#2563eb 8%,var(--kdn-surface,#fff));border-color:color-mix(in srgb,#2563eb 30%,transparent)}
.kho-chips .k-drive{background:color-mix(in srgb,#0e7490 8%,var(--kdn-surface,#fff));border-color:color-mix(in srgb,#0e7490 30%,transparent)}
.kho-chips .k-file{background:color-mix(in srgb,var(--kho-acc) 8%,var(--kdn-surface,#fff));border-color:color-mix(in srgb,var(--kho-acc) 30%,transparent)}
.kho-cm li{border-left:3px solid var(--kdn-line,#d9d6cf)}.kho-cm li.me{border-left-color:var(--kho-acc)}

/* ── 정렬·가독성(반편성 분리 화면 기준: 본문 14.5px, 줄 간격 1.55~1.65, 칸 폭 같은 탭) ── */
.kho{line-height:1.55;font-size:14.5px}
.kho p,.kho .tx,.kho .pt,.kho .bd b{word-break:keep-all;overflow-wrap:anywhere}
.kho-top{padding:14px 18px}.kho-top .ttl{font-size:19px}
.kho-role>header{display:grid;grid-template-columns:auto minmax(0,1fr) auto;gap:8px}
.kho-role>header .who{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.kho-role>header .me,.kho-role>header .claim{margin-left:0;justify-self:end}
.kho-role li>button{display:grid;grid-template-columns:18px minmax(0,1fr) auto;align-items:start;gap:8px;padding:9px 10px}
.kho-role li>button .st{margin-top:3px}
.kho-role li .tx{display:block;-webkit-line-clamp:unset;overflow:visible;font-size:14px;line-height:1.5}
.kho-role li small{margin-top:1px;align-self:start}
.kho-role li .go{display:none}
.kho-head{gap:8px;padding:20px 22px}
.kho-head .row{align-items:center}
.kho-head h2{font-size:22px;line-height:1.3}
.kho-head .chips{display:flex;flex-wrap:wrap;gap:6px}
.kho-head .chips em{font-style:normal;padding:3px 10px;border-radius:999px;background:var(--kho-soft);font-size:13px;font-weight:700;color:var(--kdn-ink-soft,#3d4048)}
.kho-head .chips em.d{background:color-mix(in srgb,var(--kho-acc) 13%,transparent);color:var(--kho-acc-ink)}
.kho-head .chips em.o.nil{color:var(--kdn-muted,#8a8f99)}
.kho-head .meta{font-size:12.5px}
.kho-parts{padding:16px 18px}
.kho-parts .part{align-items:center;padding:12px 14px}
.kho-parts .pt{font-size:14.5px;line-height:1.5}
.kho-card{padding:0 22px 20px}
.kho-tl{margin-top:8px}
.kho-tl>li{grid-template-columns:56px minmax(0,1fr);gap:14px}
.kho-tl>li::before{left:27px}
.kho-tl .mo{height:28px;margin-top:10px;font-size:13px}
.kho-step:not(.edit){padding:12px 14px;gap:12px}
.kho-step .bd{gap:5px}
.kho-step .bd b{display:flex;flex-wrap:wrap;align-items:baseline;gap:4px 8px;font-size:15px;line-height:1.45}
.kho-step .bd b em{margin-left:0;padding:1px 8px;border-radius:99px;background:var(--kdn-surface,#fff);font-size:12px}
.kho-step .bd p{font-size:14px;line-height:1.65}
.kho-step .ck{margin-top:1px}
.kho-cm li p{font-size:14px;line-height:1.65}
.kho-empty p{font-size:14.5px;line-height:1.6}
@media (max-width:560px){.kho-head{padding:16px}.kho-head h2{font-size:19px}.kho-card{padding:0 14px 16px}.kho-tl>li{grid-template-columns:46px minmax(0,1fr);gap:10px}.kho-tl>li::before{left:22px}}

.kho-modal{--kho-soft:var(--kdn-surface-2,color-mix(in srgb,currentColor 7%,transparent))}
@media (max-width:560px){.kho-head .row{flex-direction:column;align-items:stretch}.kho-head h2{text-align:left}}

.kho-list .mng-hint{margin:0;padding:10px 12px;border-radius:12px;background:color-mix(in srgb,var(--kho-acc) 9%,var(--kdn-surface,#fff));border:1px solid color-mix(in srgb,var(--kho-acc) 30%,transparent);font-size:13px;line-height:1.55;color:var(--kho-acc-ink)}

.kho-who{display:inline-flex;align-items:center;height:22px;padding:0 9px;border-radius:99px;font-size:12px;font-weight:800;white-space:nowrap}
.kho-who.t0{background:color-mix(in srgb,#2563eb 14%,transparent);color:#1d4ed8}
.kho-who.t1{background:color-mix(in srgb,#7c3aed 14%,transparent);color:#6d28d9}
.kho-who.t2{background:color-mix(in srgb,#0d9488 14%,transparent);color:#0f766e}
.kho-who.t3{background:color-mix(in srgb,#db2777 14%,transparent);color:#be185d}
.kho-who.ta{background:color-mix(in srgb,#16a34a 14%,transparent);color:#15803d}
.kho-step.edit select.who{width:auto;max-width:130px}
@media (max-width:560px){.kho-step.edit select.who{order:6;flex:1 1 100%;max-width:none}}

/* ── 단계 카드 가독성: 흰 카드 + 달 색 테두리, 제목 줄 오른쪽에 담당·때, 내용은 목록·메모로 ── */
.kho-step:not(.edit){background:var(--kdn-surface,#fff)!important;border:1px solid var(--kdn-line,#e7e5e0);border-left:4px solid var(--kdn-line,#d9d6cf);padding:14px 16px;gap:12px;box-shadow:0 1px 2px rgba(20,24,33,.04)}
.kho-tl>li.s1 .kho-step:not(.edit){border-left-color:var(--kho-s1)}
.kho-tl>li.s2 .kho-step:not(.edit){border-left-color:var(--kho-s2)}
.kho-step.done:not(.edit){background:color-mix(in srgb,#16a34a 5%,var(--kdn-surface,#fff))!important;border-left-color:#16a34a!important}
.kho-step .bd{flex:1;gap:8px}
.kho-step .hl{display:flex;flex-wrap:wrap;align-items:flex-start;gap:6px 12px}
.kho-step .hl .tt{flex:1 1 260px;min-width:0;font-size:15.5px;font-weight:800;line-height:1.45;word-break:keep-all}
.kho-step .hl .mt{display:inline-flex;flex-wrap:wrap;align-items:center;gap:6px;margin-left:auto}
.kho-step .hl .wh{font-style:normal;height:22px;display:inline-flex;align-items:center;padding:0 9px;border-radius:99px;background:var(--kho-soft);font-size:12px;font-weight:700;color:var(--kdn-ink-soft,#5b606b)}
.kho-step.done .hl .tt{color:var(--kdn-muted,#8a8f99);text-decoration:line-through;text-decoration-color:color-mix(in srgb,#16a34a 55%,transparent)}
.kho-detail{display:grid;gap:6px;max-width:78ch;font-size:14px;line-height:1.65;color:var(--kdn-ink-soft,#3d4048)}
.kho-detail .dp{margin:0;word-break:keep-all;overflow-wrap:anywhere}
.kho-detail .dl{list-style:none;margin:0;padding:0;display:grid;gap:4px}
.kho-detail .dl li{display:grid;grid-template-columns:22px minmax(0,1fr);align-items:baseline;word-break:keep-all;overflow-wrap:anywhere}
.kho-detail .dl .mk{font-weight:800;color:var(--kdn-muted,#8a8f99);font-size:13px}
.kho-detail .dn{margin:0;display:flex;gap:6px;align-items:flex-start;padding:7px 10px;border-radius:8px;background:color-mix(in srgb,#ca8a04 12%,var(--kdn-surface,#fff));border:1px solid color-mix(in srgb,#ca8a04 32%,transparent);color:#854d0e;font-size:13px;font-weight:600;line-height:1.55}
.kho-detail .dn svg{flex:none;margin-top:3px}
.kho-must{margin:10px 0 2px;border:1px solid color-mix(in srgb,var(--attention,#934900) 26%,var(--paper,#fff));border-radius:10px;background:var(--paper,var(--kdn-surface,#fff));color:var(--ink,var(--kdn-ink,#17181d))}
.kho-must>button{display:flex;align-items:center;gap:8px;width:100%;min-height:44px;padding:0 14px;border:0;border-radius:9px;background:none;color:inherit;font:inherit;font-size:15px;text-align:left;cursor:pointer}
.kho-must>button:hover{background:color-mix(in srgb,var(--attention,#934900) 6%,transparent)}
.kho-must>button:focus-visible{outline:3px solid var(--blue,#205892);outline-offset:2px}
.kho-must>button>svg,.kho-must.one>svg{flex:none;color:var(--attention,#934900)}
.kho-must>button>b,.kho-must.one>b{flex:none;font-weight:700;color:var(--attention,#934900)}
.kho-must .hint{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--quiet,var(--kdn-muted,#5b606b))}
.kho-must em{flex:none;display:inline-flex;align-items:center;gap:4px;font-style:normal;font-size:14px;font-weight:600;color:var(--quiet,var(--kdn-muted,#5b606b))}
.kho-must em svg{transition:transform .15s ease-out}.kho-must [aria-expanded=true] em svg{transform:rotate(180deg)}
.kho-must.one{display:flex;align-items:baseline;gap:8px;padding:10px 14px;font-size:15px;line-height:1.55}.kho-must.one>svg{align-self:center}.kho-must.one p{margin:0;min-width:0;overflow-wrap:anywhere;word-break:keep-all}
.kho-must>.kho-memo{padding:14px 16px 18px;border-top:1px solid var(--line,var(--kdn-line,#e2dfd8))}
.kho-memo{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,400px),1fr));gap:20px 40px;font-size:15px;line-height:1.6;word-break:keep-all;overflow-wrap:anywhere}
.kho-memo section{min-width:0}
.kho-memo h4{margin:0 0 8px;font-size:15px;font-weight:720;line-height:1.4}
.kho-memo .mm-rows{display:grid;grid-template-columns:fit-content(42%) minmax(0,1fr);gap:7px 14px;align-content:start}
.kho-memo .mm-row{display:contents}
.kho-memo .mm-row>b{font-weight:650}
.kho-memo .mm-row>span{font-weight:450;max-width:68ch}
.kho-memo .whole>span,.kho-memo .mm-row>.mm-rows{grid-column:1/-1}
.kho-memo .whole[data-dot]>span{position:relative;padding-left:14px}
.kho-memo .whole[data-dot]>span::before{content:"";position:absolute;left:2px;top:.68em;width:5px;height:5px;border-radius:50%;background:var(--quiet,#5b606b)}
.kho-memo .mm-row>.mm-rows{margin:-1px 0 3px;padding:9px 12px;margin-left:14px;border-radius:8px;background:var(--soft,var(--kho-soft));gap:5px 12px}
.kho-draft{border:1px solid var(--line,var(--kdn-line,#e2dfd8));border-radius:10px;background:var(--paper,var(--kdn-surface,#fff));color:var(--ink,var(--kdn-ink,#17181d))}
.kho-draft summary{display:grid;grid-template-columns:84px minmax(0,1fr) auto;align-items:baseline;gap:4px 14px;padding:14px 16px;cursor:pointer;list-style:none;font-size:16px;line-height:1.58;border-radius:10px}
.kho-draft summary::-webkit-details-marker{display:none}
.kho-draft summary:hover{background:var(--soft,var(--kho-soft))}
.kho-draft summary:focus-visible{outline:3px solid var(--blue,#205892);outline-offset:2px}
.kho-draft summary span{font-size:14px;font-weight:740;color:var(--accent,var(--kho-acc-ink))}.kho-draft summary b{min-width:0;font-weight:600;overflow-wrap:anywhere;word-break:keep-all;text-wrap:pretty}
.kho-draft summary em{display:inline-flex;align-items:center;gap:4px;font-style:normal;font-size:14px;font-weight:600;color:var(--quiet,var(--kdn-muted,#5b606b));white-space:nowrap}.kho-draft summary i{font-style:normal}
.kho-draft summary svg{flex:none;transition:transform .15s ease-out}.kho-draft[open] summary svg{transform:rotate(180deg)}.kho-draft[open] .when-shut,.kho-draft:not([open]) .when-open{display:none}
.kho-draft>div{display:grid;gap:12px;justify-items:start;padding:14px 16px 16px;border-top:1px solid var(--line,var(--kdn-line,#e2dfd8))}
.kho-de-draft{display:grid;gap:6px;margin-top:8px}.kho-de-draft>span{font-size:14px;font-weight:650}.kho-de-draft textarea{width:100%;box-sizing:border-box;line-height:1.65!important;resize:vertical}
.kho-draft-copy{display:flex;flex-wrap:wrap;gap:8px}
.kho-draft p{margin:0;max-width:var(--kh-measure,78ch);white-space:pre-wrap;font-size:16px;line-height:1.75;word-break:keep-all;overflow-wrap:anywhere}
@media (max-width:600px){.kho-draft summary{grid-template-columns:minmax(0,1fr) auto}.kho-draft summary b{grid-row:2;grid-column:1/-1}.kho-memo{gap:18px}.kho-memo .mm-rows{grid-template-columns:minmax(0,1fr);gap:10px}.kho-memo .mm-row{display:block}.kho-memo .mm-row>b,.kho-memo .mm-row>span{display:block}.kho-memo .mm-row>.mm-rows{margin-top:8px}}
@media (prefers-reduced-motion:reduce){.kho-draft summary svg,.kho-must em svg{transition:none}}
.kho-tl .steps{gap:10px}


.kho-role .mng-duty select.mv{flex:none;width:72px;padding:0 4px;font-weight:700;color:var(--kho-acc-ink);border-color:color-mix(in srgb,var(--kho-acc) 40%,var(--kdn-line,#e2dfd8));cursor:pointer}

/* 세부 내용 항목 입력 */
.kho-de{display:grid;gap:2px;padding:6px 8px;border-radius:10px;background:var(--kho-soft)}
.kho-de .row{display:grid;grid-template-columns:26px minmax(0,1fr) 22px;align-items:start;gap:2px}
.kho-de .kind{display:grid;place-items:center;width:26px;height:32px;border:0;border-radius:7px;background:transparent;color:var(--kdn-muted,#8a8f99);cursor:pointer}
.kho-de .kind:hover{background:var(--kdn-surface,#fff);color:var(--kdn-ink,#17181d)}
.kho-de .k-note .kind{color:#a16207}.kho-de .k-note textarea{background:color-mix(in srgb,#ca8a04 9%,var(--kdn-surface,#fff));color:#854d0e}
.kho-de textarea{min-height:32px;padding:5px 8px;border-color:transparent;background:transparent;font-size:14px;line-height:1.55}
.kho-de textarea:hover{border-color:var(--kdn-line,#e2dfd8);background:var(--kdn-surface,#fff)}.kho-de textarea:focus{background:var(--kdn-surface,#fff)}
.kho-de .rm{display:grid;place-items:center;width:22px;height:32px;border:0;background:transparent;color:var(--kdn-muted,#b5b9c1);cursor:pointer;opacity:0}
.kho-de .row:hover .rm,.kho-de .row:focus-within .rm{opacity:1}
.kho-de .adds{display:flex;flex-wrap:wrap;align-items:center;gap:4px;padding:2px 0 0 26px}
.kho-de .adds button{display:inline-flex;align-items:center;gap:4px;height:26px;padding:0 8px;border:0;border-radius:7px;background:transparent;color:var(--kdn-ink-soft,#5b606b);font:inherit;font-size:12.5px;font-weight:700;cursor:pointer}
.kho-de .adds button:hover{background:var(--kdn-surface,#fff)}
.kho-de .adds small{margin-left:auto;font-size:11.5px;color:var(--kdn-muted,#a4a8b1)}
@media (max-width:560px){.kho-de .adds small{display:none}}
/* 진행 막대 */
.kho-prog{display:flex;align-items:center;gap:8px}
.kho-prog>span{flex:1;max-width:280px;height:8px;border-radius:99px;background:var(--kho-soft);overflow:hidden}.kho-prog>span i{display:block;height:100%;border-radius:99px;background:#16a34a}
.kho-prog b{font-size:13px}.kho-prog small{font-size:12px;color:var(--kdn-muted,#8a8f99)}
.kho-ghost.icon{width:36px;padding:0}
/* 남은 단계 */
.kho-mymonth{display:grid;gap:12px;margin-bottom:12px;padding:16px 18px;border-radius:16px;background:var(--kdn-surface,#fff);border:1px solid var(--kdn-line,#ebe9e4)}
.kho-mymonth>header{display:flex;flex-wrap:wrap;align-items:center;gap:6px 8px}.kho-mymonth>header svg{color:var(--kho-acc)}.kho-mymonth>header b{font-size:16px}.kho-mymonth>header small{font-size:12.5px;color:var(--kdn-muted,#8a8f99)}
.kho-mymonth .cols{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:10px}
.kho-mymonth .col{display:grid;align-content:start;gap:8px;padding:12px 14px;border-radius:12px;border:1px solid var(--kdn-line,#e7e5e0)}
.kho-mymonth h4{display:flex;align-items:center;gap:8px;margin:0;font-size:14px}
.kho-mymonth h4 span{padding:1px 9px;border-radius:99px;background:var(--kho-s1);color:#fff;font-size:12px}.kho-mymonth .col.s2 h4 span{background:var(--kho-s2)}
.kho-mymonth h4 small{margin-left:auto;font-size:12px;color:var(--kdn-muted,#8a8f99)}
.kho-mymonth ul{list-style:none;margin:0;padding:0;display:grid;gap:4px}
.kho-mymonth li button{display:grid;gap:1px;width:100%;padding:7px 9px;border-radius:9px;border:0;background:var(--kho-soft);text-align:left;color:inherit;font:inherit;cursor:pointer}
.kho-mymonth li button:hover{background:color-mix(in srgb,var(--kho-acc) 10%,var(--kdn-surface,#fff))}
.kho-mymonth li b{font-size:13.5px;line-height:1.4;word-break:keep-all}.kho-mymonth li small{font-size:12px;color:var(--kdn-muted,#8a8f99);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.kho-mymonth li.more{font-size:12px;color:var(--kdn-muted,#8a8f99);padding-left:4px}
.kho-mymonth .mine{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:6px}
.kho-mymonth .mine button{display:grid;grid-template-columns:minmax(0,1fr) 70px auto;align-items:center;gap:8px;padding:8px 10px;border-radius:10px;border:1px solid var(--kdn-line,#e7e5e0);background:var(--kdn-surface,#fff);text-align:left;color:inherit;font:inherit;cursor:pointer}
.kho-mymonth .mine .tx{font-size:13px;font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.kho-mymonth .mine .pg{height:6px;border-radius:99px;background:var(--kho-soft);overflow:hidden}.kho-mymonth .mine .pg i{display:block;height:100%;background:#16a34a}
.kho-mymonth .mine small{font-size:11.5px;color:var(--kdn-muted,#8a8f99);white-space:nowrap}

.kho-chips li>button:not(.open){width:26px}
.kho-chips li>button.del:hover{color:#b42318;background:color-mix(in srgb,#dc2626 10%,transparent)}
.kho-addmat-wrap{display:grid;gap:8px}
.kho-pending{display:grid;gap:6px;padding:10px 12px;border-radius:12px;border:1px solid color-mix(in srgb,var(--kho-acc) 35%,var(--kdn-line,#e2dfd8));background:color-mix(in srgb,var(--kho-acc) 6%,var(--kdn-surface,#fff))}
.kho-pending b{font-size:13px}
.kho-pending label{display:flex;align-items:center;gap:6px;color:var(--kho-acc-ink)}
.kho-pending input{flex:1;min-width:0;height:34px;padding:0 10px;border-radius:8px;border:1px solid var(--kdn-line,#e2dfd8);background:var(--kdn-surface,#fff);color:var(--kdn-ink,#17181d);font:inherit;font-size:13.5px}
.kho-pending small{font-size:12px;color:var(--kdn-muted,#8a8f99)}
.kho-pending .ft{display:flex;justify-content:flex-end;gap:6px}

/* 담당 접기 */
.kho-list .foldbar{display:flex;align-items:center;justify-content:space-between;padding:0 4px}.kho-list .foldbar small{font-size:12.5px;font-weight:700;color:var(--kdn-muted,#8a8f99)}
.kho-list .foldbar button{border:0;background:none;padding:0;color:var(--kho-acc-ink);font:inherit;font-size:12.5px;font-weight:800;cursor:pointer}
.kho-role .fold{display:grid;place-items:center;width:24px;height:24px;margin-left:-4px;border:0;border-radius:6px;background:transparent;color:var(--kdn-muted,#8a8f99);cursor:pointer;transition:transform .15s}
.kho-role .fold[aria-expanded=false]{transform:rotate(-90deg)}
.kho-role>header{grid-template-columns:auto auto minmax(0,1fr) auto auto!important}
.kho-role .cnt{font-size:11.5px;font-weight:800;color:var(--kdn-muted,#8a8f99);padding:1px 7px;border-radius:99px;background:var(--kdn-surface,#fff);cursor:pointer}
.kho-role .me{border:0;cursor:pointer;font:inherit;font-size:11px;font-weight:800}
.kho-role.folded>header{border-bottom:0}
.kho-role .peek{display:block;width:100%;padding:6px 12px 9px 40px;border:0;background:transparent;text-align:left;font:inherit;font-size:12.5px;color:var(--kdn-muted,#8a8f99);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;cursor:pointer}
.kho-role .peek em{font-style:normal;font-weight:700}
.kho-list .mng-dept input{flex:1;min-width:0;height:30px;padding:0 8px;border-radius:8px;border:1px solid var(--kdn-line,#e2dfd8);background:var(--kdn-surface,#fff);color:var(--kdn-ink,#17181d);font:inherit;font-size:13px}
.kho-top .dept-new{display:inline-flex;gap:4px;align-items:center}.kho-top .dept-new input{height:34px;padding:0 10px;border-radius:10px;border:1px solid var(--kdn-line,#e2dfd8);background:var(--kdn-surface,#fff);color:var(--kdn-ink,#17181d);font:inherit;font-size:13.5px;width:160px}
.kho-top .dept-new .kho-pri,.kho-top .dept-new .kho-ghost{height:34px;padding:0 10px}
/* 이름 바꾸기 입력칸 */
.kho-chips .ren{display:inline-flex;align-items:center;gap:2px;padding:2px}
.kho-chips .ren input{width:200px;max-width:52vw;height:28px;padding:0 8px;border-radius:7px;border:1px solid var(--kho-acc);background:var(--kdn-surface,#fff);color:var(--kdn-ink,#17181d);font:inherit;font-size:13px}
.kho-chips .ren button{display:grid;place-items:center;width:26px;height:28px;border:0;border-radius:7px;background:transparent;color:var(--kdn-muted,#8a8f99);cursor:pointer}.kho-chips .ren button.ok{color:#15803d}
/* 담당자 배정 */
.kho-assign{display:grid;gap:12px;padding:18px 20px;border-radius:16px;background:var(--kdn-surface,#fff);border:1px solid #bfd0f5;box-shadow:inset 0 3px 0 #2563eb}
.kho-assign>header{display:flex;flex-wrap:wrap;align-items:center;gap:10px}
.kho-assign>header>div{flex:1 1 260px;display:grid;gap:2px}.kho-assign>header b{display:inline-flex;align-items:center;gap:6px;font-size:18px}.kho-assign>header small{font-size:12.5px;color:var(--kdn-muted,#8a8f99)}
.kho-assign .srch{display:flex;align-items:center;gap:6px;height:36px;padding:0 10px;border-radius:10px;border:1px solid var(--kdn-line,#e2dfd8);color:var(--kdn-muted,#8a8f99)}.kho-assign .srch input{border:0;outline:0;background:transparent;font:inherit;font-size:13.5px;color:var(--kdn-ink,#17181d);width:170px}
.kho-assign .x{display:grid;place-items:center;width:36px;height:36px;border:0;border-radius:10px;background:transparent;color:var(--kdn-muted,#8a8f99);cursor:pointer}
.kho-assign .rows{list-style:none;margin:0;padding:0;display:grid;gap:6px}
.kho-assign .rows li{display:grid;grid-template-columns:72px minmax(0,1fr) minmax(180px,240px);align-items:center;gap:12px;padding:10px 12px;border-radius:12px;background:var(--kho-soft)}
.kho-assign .rows li.on{background:color-mix(in srgb,#2563eb 6%,var(--kdn-surface,#fff))}
.kho-assign .rn{justify-self:start;padding:2px 10px;border-radius:99px;background:var(--kdn-ink,#17181d);color:var(--kdn-surface,#fff);font-size:12px}
.kho-assign .duties{display:flex;flex-wrap:wrap;gap:4px}
.kho-assign .duties button{max-width:100%;padding:3px 9px;border-radius:8px;border:1px solid var(--kdn-line,#e2dfd8);background:var(--kdn-surface,#fff);color:var(--kdn-ink-soft,#3d4048);font:inherit;font-size:12.5px;text-align:left;cursor:pointer;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.kho-assign .pick{display:flex;gap:4px}.kho-assign .pick select{flex:1;min-width:0;height:36px;padding:0 8px;border-radius:9px;border:1px solid var(--kdn-line,#e2dfd8);background:var(--kdn-surface,#fff);color:var(--kdn-ink,#17181d);font:inherit;font-size:13.5px;font-weight:700}
.kho-assign .pick .clr{display:grid;place-items:center;width:36px;height:36px;border:1px solid var(--kdn-line,#e2dfd8);border-radius:9px;background:var(--kdn-surface,#fff);color:var(--kdn-muted,#8a8f99);cursor:pointer}
.kho-assign .free summary{cursor:pointer;display:inline-flex;align-items:center;gap:6px;font-size:13px;font-weight:800;color:var(--kdn-ink-soft,#3d4048)}
.kho-assign .free div{display:flex;flex-wrap:wrap;gap:4px;margin-top:8px}.kho-assign .free span{padding:3px 10px;border-radius:99px;background:var(--kho-soft);font-size:12.5px;font-weight:700}
@media (max-width:760px){.kho-assign .rows li{grid-template-columns:1fr}}

.kho-role.folded>header{min-height:36px;padding-top:3px;padding-bottom:0}
.kho-role.folded .peek{padding:0 12px 7px 40px;font-size:12px}
.kho-list{gap:6px}

/* 접힌 담당: 한 줄, 여백 넉넉히 */
.kho-list{gap:8px!important}
.kho-role.folded>header{min-height:48px!important;padding:8px 12px 8px 10px!important;background:var(--kdn-surface,#fff)!important}
.kho-role.mine.folded>header{background:color-mix(in srgb,var(--kho-acc) 9%,var(--kdn-surface,#fff))!important}
.kho-role>header{cursor:pointer}
.kho-role>header{gap:10px!important}
.kho-role>header .who{font-size:13.5px}
/* 배정: 부서 선생님 */
.kho-assign .mem{display:grid;gap:8px;padding:12px 14px;border-radius:12px;border:1px dashed var(--kdn-line,#d9d6cf)}
.kho-assign .mem .hd{display:flex;flex-wrap:wrap;align-items:baseline;gap:4px 10px}.kho-assign .mem .hd b{font-size:14px}.kho-assign .mem .hd small{font-size:12px;color:var(--kdn-muted,#8a8f99)}
.kho-assign .mem .chips{display:flex;flex-wrap:wrap;gap:6px;align-items:center}
.kho-assign .mem .chips>span{display:inline-flex;align-items:center;gap:2px;height:30px;padding:0 6px 0 12px;border-radius:99px;background:var(--kho-soft);font-size:13px;font-weight:700}
.kho-assign .mem .chips>span.own{padding-right:12px;background:color-mix(in srgb,#2563eb 12%,var(--kdn-surface,#fff));color:#1d4ed8}
.kho-assign .mem .chips>span button{display:grid;place-items:center;width:20px;height:20px;border:0;border-radius:50%;background:transparent;color:var(--kdn-muted,#8a8f99);cursor:pointer}
.kho-assign .mem .chips .add{display:inline-flex;align-items:center;gap:4px;height:30px;padding:0 12px;border-radius:99px;border:1px dashed var(--kdn-line,#c9c5bd);background:transparent;color:var(--kdn-ink-soft,#3d4048);font:inherit;font-size:12.5px;font-weight:700;cursor:pointer}
.kho-assign .mem .chips select{height:30px;border-radius:99px;padding:0 10px;border:1px solid var(--kho-acc);font:inherit;font-size:13px;background:var(--kdn-surface,#fff);color:var(--kdn-ink,#17181d)}
.kho-assign .tools{display:flex;flex-wrap:wrap;gap:8px 14px;align-items:center}
.kho-assign .chk{display:inline-flex;align-items:center;gap:6px;font-size:13px;font-weight:700;color:var(--kdn-ink-soft,#3d4048);cursor:pointer}
.kho-assign p.free{margin:0;display:flex;gap:6px;align-items:flex-start;font-size:12.5px;line-height:1.6;color:var(--kdn-muted,#8a8f99)}.kho-assign p.free svg{flex:none;margin-top:3px}

/* 목록 ↔ 인수인계서, 위 머리 줄 ↔ 내용 간격 넓히기 */
.kho{gap:20px!important}
.kho-body{gap:28px!important;grid-template-columns:minmax(270px,320px) minmax(0,1fr)!important}
.kho-main{padding-left:28px;border-left:1px solid var(--kdn-line,#e7e5e0)}
.kho-task{gap:16px!important}
.kho-list{top:84px!important}
/* 목록 칸보다 넓은 줄이 있어도 옆으로 밀리거나 잘리지 않게(칸 안에서 줄바꿈) */
.kho-list{grid-template-columns:minmax(0,1fr);overflow-x:hidden!important}.kho-list>*{min-width:0}.kho-list .tools .srch{min-width:0}.kho-list .tools>button{flex:none;white-space:nowrap}
@media (max-width:960px){.kho-body{grid-template-columns:1fr!important;gap:16px!important}.kho-main{padding-left:0;border-left:0}}

@media screen and (max-width:640px) {
  .kho .kho-top {gap:7px; padding:0}
  .kho .kho-top .dept-new {flex-wrap:wrap;max-width:100%}
  .kho .kho-top .dept-new input {min-width:0;flex:1}
  .kho .kho-top>.kho-ghost {min-height:38px;padding-inline:7px}
  .kho .kho-empty .row {display:grid;grid-template-columns:1fr;gap:6px}
  .kho .kho-empty .row button {min-height:42px;justify-content:center}
}
`;
