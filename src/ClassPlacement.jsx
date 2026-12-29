import ToolMark from "./ToolMark.jsx";
import LoadState from "./LoadState.jsx";
import "./placementTabs.css";
// 선생님 ZONE '반편성': 반편성 프로그램 결과(엑셀)를 올려 새 반 명단을 보고,
// ① 배정가능학급(원반 과목 기준) 안에서 학생을 옮기거나 맞바꾸고 ② 분리희망이 반영됐는지 확인하고
// ③ 선생님들이 학생·반에 검토 표시를 남기고 ④ 이동 결과를 한눈에 보고 엑셀로 받아요.
// 보기·검토 표시·이동: 반편성 탭을 볼 수 있는 교직원(이동은 기록되고 되돌릴 수 있음) / 파일 올리기·지우기: 관리자·부서·학년부장
import React from "react";
import { getUiMode } from "./uiMode.js";
import { PanelLeftClose, PanelLeftOpen, ChevronDown, ChevronUp, UserX, AlertTriangle, GitCompare, BarChart3, BookOpen, CalendarCheck, ClipboardList, ShieldCheck, Check, Printer, Tag, ArrowLeftRight, Users, Plus, ArrowRight, CheckCircle2, CircleHelp, Download, FileSpreadsheet, Loader2, MessageSquare, RotateCcw, Search, Trash2, Upload, X } from "lucide-react";
import { readStorage, updateStorage, writeStorage } from "./storage.js";
import { schoolYearOf } from "./curriculum.js";
import { localYearKey } from "./schoolYear.js";
import { LEVEL_INFO, SEPARATION_LEVELS, separationKey, separationPairs, togetherPairs } from "./classSeparation.js";
import { printPlacement } from "./placementPrint.js";
import PlacementSubjects from "./PlacementSubjects.jsx";
import { subjectDiff } from "./classPlacement.js";
import { courseCheck, courseIssueText, sectionMembers, mergePlacementFile, studentCourseCheck, placementVersionDiff, sameSubjects } from "./classPlacement.js";
import { enrollmentKey, ENROLL_KINDS, withdrawnSet, hideWithdrawn, omitSids } from "./classPlacement.js";
import { placementKey, placementReviewKey, parsePlacementFile, normalizePlacement, bySidOf, movableClasses, swapCandidates, reviewClassMove, applyMove, undoMove, classSummary, checkPairs, studentResults, STUDENT_FLAGS, CLASS_CHECKS } from "./classPlacement.js";

import PlacementTraining, { TrainingPreview } from "./PlacementTraining.jsx";
import { TRAINING, markedTraining, trainingCounts, trainingChange, setTraining } from "./placementTraining.js";

// 위탁 예정은 반편성 화면에만 노출한다. 결과 엑셀과 인쇄는 기존 검토 항목만 쓴다.
const SCREEN_FLAGS = [TRAINING, ...STUDENT_FLAGS];

// 3학년 공통 과목(교육과정 편성표 기준). 음악·미술 감상과 비평은 앞 절반 반이 1학기 음악·2학기 미술, 뒤 절반 반은 반대로 엇갈려요.
const COMMON_SUBJECTS = { 1: ["화법과 언어", "확률과 통계", "영어 독해와 작문", "스포츠 생활1"], 2: ["주제 탐구 독서", "수학과제 탐구", "실생활 영어 회화", "스포츠 생활2"] };
const CROSS_SUBJECTS = ["음악 감상과 비평", "미술 감상과 비평"];
const commonFor = (cls, sem, classes) => { const first = classes.indexOf(Number(cls)) < Math.ceil(classes.length / 2); const cross = (String(sem) === "1") === first ? CROSS_SUBJECTS[0] : CROSS_SUBJECTS[1]; return [...(COMMON_SUBJECTS[sem] || []), cross]; };

// 받음·보냄 글: 0인 쪽은 빼요(예: '보냄 1')
const inOutText = (inn, out) => [inn ? `받음 ${inn}` : "", out ? `보냄 ${out}` : ""].filter(Boolean).join(" · ");

const STATUS = { same: { label: "같은 반", tone: "bad", Icon: AlertTriangle }, ok: { label: "다른 반", tone: "good", Icon: CheckCircle2 }, unknown: { label: "확인 필요", tone: "mute", Icon: CircleHelp } };
const fmt = iso => { const d = new Date(iso || ""); return Number.isNaN(d.getTime()) ? "" : `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; };
const oldLabel = sid => `${Number(String(sid).slice(1, 3))}-${Number(String(sid).slice(3, 5))}`;
const ORDER = ["same", "unknown", "ok"];

// 두 단계의 탭에서 현재 항목만 Tab으로 진입하고 방향키로 이웃 항목을 연다.
function movePlacementTab(event) {
  if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
  const tabs = Array.from(event.currentTarget.querySelectorAll('[role="tab"]'));
  const i = tabs.indexOf(event.target);
  if (i < 0) return;
  const index = { Home: 0, End: tabs.length - 1, ArrowLeft: (i + tabs.length - 1) % tabs.length, ArrowRight: (i + 1) % tabs.length }[event.key];
  if (index == null) return;
  event.preventDefault();
  tabs[index].focus();
  tabs[index].click();
}

function PlacementWorkTabs({ current, onSelect, pairs, enrolled, placement, changed, timetable, same, unknown }) {
  const latest = placement?.versions?.[0];
  const missed = latest && [...(latest.moveReq || []), ...(latest.subjReq || [])].filter(x => !x.ok).length;
  const edited = placement && Object.values(placement.students).filter(x => x.sj0 && subjectDiff(x).length).length;
  // 분리희망 → 새 반 → 점검 → 학적 순으로 묶는다. lead는 묶음의 첫 탭이고, 볼 숫자가 있을 때만 옆에 적는다.
  const items = [
    ["sep", ClipboardList, "분리희망 입력", pairs ? `${pairs}쌍` : ""],
    ["check", ShieldCheck, "분리희망 확인", placement && (same ? `미반영 ${same}쌍` : unknown ? `확인 필요 ${unknown}쌍` : pairs ? "모두 반영" : ""), (same || unknown) ? "warn" : pairs && "ok"],
    ["roster", Users, "반별 명단", "", "", true],
    placement && ["stats", BarChart3, "반별 현황"],
    ["moves", ArrowLeftRight, "이동 결과", placement && changed ? `${changed}명` : "", changed && "change"],
    placement && ["sj", BookOpen, "선택과목", edited ? `변경 ${edited}명` : "", edited && "change", true],
    placement?.rooms && ["tt", CalendarCheck, "시간표 검증", timetable ? `${timetable}개 반 점검` : "모두 가능", timetable ? "warn" : "ok"],
    latest && ["ver", GitCompare, "파일 비교", missed ? `미반영 ${missed}건` : "모두 반영", missed ? "warn" : "ok"],
    ["enroll", UserX, "학적 변동", enrolled ? `제외 ${enrolled}명` : "", enrolled && "change", true],
  ].filter(Boolean);
  const entry = items.some(([key]) => key === current) ? current : items[0][0];
  return <div className={`kpl-nav${placement ? "" : " kpl-before-import"}`}>
    <div className="kpl-work-tabs" data-dense={items.filter(item => item[3]).length > 3 || undefined} role="tablist" aria-label="반편성 업무" onKeyDown={movePlacementTab}>
      {items.map(([key, Icon, label, detail, state, lead]) => <button key={key} type="button" role="tab" data-kdn-bare
        data-lead={lead || undefined} data-wait={(!placement && ["check", "roster", "moves"].includes(key)) || undefined}
        aria-selected={current === key} tabIndex={entry === key ? 0 : -1} onClick={() => onSelect(key)}>
        <b><Icon aria-hidden="true" size={16} />{label}</b>
        {detail && <span data-tone={state || undefined}>
          {state === "warn" ? <AlertTriangle aria-hidden="true" size={14} /> : state === "ok" ? <Check aria-hidden="true" size={14} /> : null}
          {detail}
        </span>}
      </button>)}
    </div>
  </div>;
}

function PlacementClassTabs({ rows, selected, onSelect, changed, find, onFind }) {
  const [expanded, setExpanded] = React.useState(false);
  const tabsId = React.useId();
  const labelFor = ({ cls, n, m, f, inn, out, miss, blocked, planned }) => [
    cls === "all" ? "전체" : `${cls}반`, planned != null && `위탁 예정 ${planned}명`, `${n}명`, m || f ? `남 ${m} 여 ${f}` : "성별 미등록",
    cls === "all" ? `이동 ${changed}명` : inOutText(inn, out),
    miss && `분리 미반영 ${miss}명`, blocked && `수강 불가 ${blocked}명`,
  ].filter(Boolean).join(" · ");
  return <div className="kpl-nav kpl-roster-bar" data-expanded={expanded || undefined}>
    <label className="kpl-class-picker" data-training={rows[0]?.planned != null || undefined}>새 반
      <select aria-label="새 반 선택" value={selected ?? ""} onChange={event => onSelect(event.target.value)}>
        {selected == null && <option value="" disabled>검색·구반 결과</option>}
        {rows.map(row => <option key={row.cls} value={row.cls} title={labelFor(row)}>
          {row.planned == null ? labelFor(row) : (row.cls === "all" ? "전체" : row.cls + "반") + " · 위탁 " + row.planned + "명"}
        </option>)}
      </select>
    </label>
    <div id={tabsId} className="kpl-class-tabs" role="tablist" aria-label="새 반" onKeyDown={movePlacementTab}>
      {rows.map(row => {
        const { cls, n, m, f, inn, out, miss, blocked } = row;
        const all = cls === "all";
        const label = all ? "전체" : `${cls}반`;
        const gender = m || f ? <><span>남 {m}</span> <span>여 {f}</span></> : "성별 미등록";
        const info = labelFor(row);
        return <button key={cls} type="button" data-kdn-bare role="tab" aria-label={info} title={info}
          aria-selected={selected === cls} tabIndex={selected === cls || (!selected && all) ? 0 : -1} onClick={() => onSelect(cls)}>
          <b>{label}<span>{n}명</span></b>
          {row.planned != null && <span className="kpl-training-n">위탁 {row.planned}</span>}
          {expanded && <small>{gender}</small>}
          {expanded && !!changed && <span className="kpl-class-moves">
            {all ? <span data-tone="change">이동 {changed}명</span> : <>
              {!!inn && <span data-tone="change">+{inn}</span>}
              {!!out && <span data-tone="out">−{out}</span>}
            </>}
          </span>}
          {expanded && (!!miss || !!blocked) && <span className="kpl-class-issues">
            {!!miss && <span data-tone="warn">미분리 {miss}</span>}
            {!!blocked && <span data-tone="out">수강 불가 {blocked}</span>}
          </span>}
          {!expanded && (!!miss || !!blocked) && <span className="kpl-class-alert" aria-hidden="true">!</span>}
        </button>;
      })}
    </div>
    <button type="button" data-kdn-bare className="kpl-class-more" aria-controls={tabsId}
      aria-expanded={expanded} onClick={() => setExpanded(v => !v)}>
      <b>이동 {changed}명</b><span>반별 상세 {expanded ? "▴" : "▾"}</span>
    </button>
    <label className="kpl-find"><Search size={15} />
      <input type="search" value={find} onChange={e => onFind(e.target.value)}
        placeholder="이름·구학번·구반-번호" aria-label="전체 반에서 이름·구학번·구반-번호 검색" />
    </label>
  </div>;
}

function PlacementGradeTabs({ grade, options, onChange, focusTarget }) {
  // 학년별 작업 영역은 새로 열리므로 키보드로 고른 탭에 초점을 돌려준다.
  const active = React.useRef(null);
  React.useLayoutEffect(() => {
    if (focusTarget?.current === grade && active.current) {
      focusTarget.current = null;
      active.current.focus({ preventScroll: true });
    }
  }, [grade, focusTarget]);
  if (options.length < 2) return null;
  return <div className="kpl-grade-tabs" role="tablist" aria-label="반편성 학년" onKeyDown={movePlacementTab}>
    {options.map(g => <button key={g} type="button" data-kdn-bare role="tab"
      ref={grade === g ? active : null} aria-selected={grade === g} tabIndex={grade === g ? 0 : -1}
      aria-label={`지금 ${g}학년 → 내년 ${Number(g) + 1}학년`} onClick={event => {
        if (grade === g) return;
        if (focusTarget) focusTarget.current = event.detail === 0 ? g : null;
        onChange(g);
      }}>
      {g}학년 <ArrowRight size={14} aria-hidden="true"/> {Number(g) + 1}학년
    </button>)}
  </div>;
}

function ClassMetric({ label, n, unit = "명", tone = "", hint = "", dot = "", filterKey, filters, onFilter }) {
  const active = filterKey && filters.includes(filterKey);
  const metric = <><small>{dot && <i className={`dot ${dot}`} />}{label}</small><b>{n}<em>{unit}</em></b></>;
  const style = `tile ${n ? tone : ""}`;
  if (!filterKey || (!n && !active)) return <div className={style} title={hint}>{metric}</div>;
  return <button type="button" data-kdn-bare className={style} aria-pressed={active}
    onClick={() => onFilter(filterKey)} title={`${hint || label} · ${active ? "필터 해제" : "명단 필터"}`}>{metric}</button>;
}

const LOAD_FAILED = Symbol("load-failed");
export default function ClassPlacement({ grade = "2", gradeOptions = [], gradeFocus, onGradeChange, roster = {}, actor = null, homeroomClass = "", canManage = false, canMove = true, showToast = () => {}, separation = null, initialView = "", viewRequest = 0 }) {
  const year = schoolYearOf();
  const nextGrade = Number(grade) + 1;
  const [placementRaw, setPlacement] = React.useState(undefined);
  // 학적 변동 학생은 화면에서만 빼요(저장된 반편성 자료는 그대로, 되돌리면 다시 보여요)
  const [enroll, setEnroll] = React.useState({ entries: {} });
  const gone = React.useMemo(() => withdrawnSet(enroll), [enroll]);
  const placement = React.useMemo(() => hideWithdrawn(placementRaw, gone), [placementRaw, gone]);
  const [review, setReview] = React.useState({ students: {}, classes: {}, groups: [] });
  const listTop = React.useRef(null);
  const revealRoster = () => {
    requestAnimationFrame(() => {
      const list = listTop.current;
      if (!list) return;
      const scroller = list.querySelector(".scroll");
      scroller?.scrollTo(0, 0);
      if (window.matchMedia("(max-width: 1000px)").matches) {
        list.scrollIntoView({ block: "start", behavior: "instant" });
      }
    });
  };
  const [trainingOpen, setTrainingOpen] = React.useState(false);
  const [trainingSaving, setTrainingSaving] = React.useState(false);
  const [groupEdit, setGroupEdit] = React.useState(null); // { id?, name, memo, members: [] }
  const [groupAlert, setGroupAlert] = React.useState(null); // { cls, groups }
  const [alertSeen, setAlertSeen] = React.useState({});
  const [sepData, setSepData] = React.useState({});
  const [view, setView] = React.useState(initialView || "");
  React.useEffect(() => { if (initialView) setView(initialView); }, [viewRequest]); // eslint-disable-line react-hooks/exhaustive-deps
  const [tab, setTab] = React.useState(0);
  const [showFile, setShowFile] = React.useState(false);
  const compactRoster = React.useMemo(() => typeof window !== "undefined"
    ? window.matchMedia?.("(min-width:1001px) and (max-width:1240px)") : null, []);
  const [summaryHidden, setSummaryHidden] = React.useState(!!compactRoster?.matches);
  React.useEffect(() => {
    const resize = event => setSummaryHidden(event.matches);
    compactRoster?.addEventListener?.("change", resize);
    return () => compactRoster?.removeEventListener?.("change", resize);
  }, [compactRoster]);
  const summaryId = React.useId();
  const fileId = React.useId();
  const [filter, setFilter] = React.useState("");
  const [by, setBy] = React.useState("student");
  const [busy, setBusy] = React.useState(false);
  const [preview, setPreview] = React.useState(null);
  const [openSid, setOpenSid] = React.useState("");
  const [openKind, setOpenKind] = React.useState("memo"); // memo: 메모만 · combo: 조합 상대 고르기
  const openPanel = (sid, kind, toggle = true) => { setOpenSid(v => (toggle && v === sid && openKind === kind ? "" : sid)); setOpenKind(kind); };
  const [moveSid, setMoveSid] = React.useState("");
  const [moveTo, setMoveTo] = React.useState(0);
  const [find, setFind] = React.useState("");
  // 필터 여러 개: 같은 줄(묶음) 안에서는 '하나라도', 다른 줄끼리는 '모두' 맞는 학생. 이 브라우저에 기억해요.
  const filterKey = localYearKey("kd_kpl_filter_v1");
  const [rowFilter, setRowFilterRaw] = React.useState(() => { try { const v = JSON.parse(localStorage.getItem(filterKey) || "[]"); return Array.isArray(v) ? v : []; } catch { return []; } });
  const setRowFilter = next => setRowFilterRaw(prev => { const v = typeof next === "function" ? next(prev) : next; try { localStorage.setItem(filterKey, JSON.stringify(v)); } catch { /* 저장 못 해도 화면은 그대로 */ } return v; });
  const toggleFilter = key => setRowFilter(v => (v.includes(key) ? v.filter(k => k !== key) : [...v, key]));
  const [toFilter, setToFilter] = React.useState(0);
  const [printOpen, setPrintOpen] = React.useState(false);
  const [ttSel, setTtSel] = React.useState(0);
  const [fOpen, setFOpenRaw] = React.useState(() => { try { return localStorage.getItem("kd_kpl_fopen_v1") === "1"; } catch { return false; } });
  const setFOpen = f => setFOpenRaw(v => { const n = typeof f === "function" ? f(v) : f; try { localStorage.setItem("kd_kpl_fopen_v1", n ? "1" : "0"); } catch { /* 저장 못 해도 그대로 */ } return n; });
  const [printOpt, setPrintOpt] = React.useState({ scope: "all", overview: true, roster: true, memos: true }); // 이 반으로 옮길 수 있는 학생만
  const input = React.useRef(null);
  const me = { id: String(actor?.id || actor?.name || "me"), name: String(actor?.name || "선생님") };
  const [loadFailed, setLoadFailed] = React.useState(false);
  const [reload, setReload] = React.useState(0);
  const oldClasses = React.useMemo(() => Array.from(new Set(Object.values(roster || {}).map(s => Number(s?.class)).filter(Boolean))).sort((a, b) => a - b), [roster]);

  React.useEffect(() => {
    let on = true;
    const must = { throwOnError: true };
    Promise.all([
      readStorage(placementKey(year, grade), null, must),
      readStorage(placementReviewKey(year, grade), null, must),
      Promise.all(oldClasses.map(async c => [c, await readStorage(separationKey(year, String(grade), c), { entries: {} }, must)])),
      readStorage(enrollmentKey(year, grade), { entries: {} }, must),
    ]).catch(() => LOAD_FAILED).then(result => {
      if (!on) return;
      // 하나라도 못 읽었으면(네트워크 등) '결과 없음'으로 보이지 않게 안내만 띄우고, 저장도 하지 않아요
      setLoadFailed(result === LOAD_FAILED);
      if (result === LOAD_FAILED) { setPlacement(null); return; }
      const [p, r, seps, en] = result;
      setEnroll({ entries: en?.entries || {} });
      setPlacement(normalizePlacement(p, roster));
      setReview({ students: r?.students || {}, classes: r?.classes || {}, groups: r?.groups || [] });
      setSepData(Object.fromEntries(seps));
    });
    return () => { on = false; };
  }, [year, oldClasses.join(","), reload]); // eslint-disable-line react-hooks/exhaustive-deps
  // 분리희망 입력에서 고친 내용이 확인 화면에 바로 반영되게 다시 읽어요
  React.useEffect(() => {
    if (view === "sep" || !oldClasses.length) return;
    let on = true;
    Promise.all(oldClasses.map(async c => [c, await readStorage(separationKey(year, String(grade), c), { entries: {} }, { throwOnError: true })])).then(seps => on && setSepData(Object.fromEntries(seps))).catch(() => on && showToast("분리희망을 새로 불러오지 못해 전에 읽은 내용으로 보여 드려요.", "error"));
    return () => { on = false; };
  }, [view]); // eslint-disable-line react-hooks/exhaustive-deps

  const readFile = async file => {
    if (!file) return;
    setBusy(true);
    try {
      const mod = await import("xlsx"); const XLSX = mod.default?.utils ? mod.default : mod;
      let wb;
      try { wb = XLSX.read(await file.arrayBuffer(), { type: "array" }); }
      catch (error) { if (/password/i.test(String(error?.message))) throw new Error("암호가 걸린 파일이에요. 엑셀에서 암호를 지우고(파일 › 정보 › 통합 문서 보호 › 암호) 다시 올려 주세요."); throw error; }
      const sheets = wb.SheetNames.map(name => ({ name, aoa: XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, defval: "", raw: false }) }));
      const result = parsePlacementFile(sheets, roster, { grade: String(grade) });
      if (!result.stats.students) throw new Error("학생과 새 반을 찾지 못했어요. '학생배정현황' 시트(구반·구번호·반·이름) 또는 이름·반·이전 학번 열이 있는지 확인해 주세요.");
      setPreview({ ...result, fileName: file.name });
    } catch (error) { showToast(error?.message || "파일을 읽지 못했어요.", "error"); }
    finally { setBusy(false); }
  };
  const save = async () => {
    if (!preview) return;
    if (loadFailed) { showToast("저장된 반편성 결과를 읽지 못해 저장을 막았어요. 새로고침한 뒤 다시 올려 주세요.", "error"); return; }
    // 이전 버전과 비교 기록(최근 5개): 홈페이지에서 고친 반·과목이 새 파일에 반영됐는지
    const diff = placement?.students ? placementVersionDiff(placement, preview, { by: me.name, fileName: preview.fileName }) : null;
    const versions = diff ? [diff, ...(placement.versions || [])].slice(0, 5) : placement?.versions || [];
    const diffMsg = diff ? ` · 홈페이지 요청 반영: 반 ${diff.moveReq.filter(x => x.ok).length}/${diff.moveReq.length} · 과목 ${diff.subjReq.filter(x => x.ok).length}/${diff.subjReq.length} ('파일 비교' 탭)` : "";
    // 같은 학생들의 반편성 파일(고쳐서 다시 올림)이면: 새 파일 반·과목을 기준으로 바꾸고, 옮긴 반·바꾼 과목은 살릴 수 있어요
    if (placement?.students && preview.kind === "program") {
      const ids = Object.keys(preview.students); const both = ids.filter(id => placement.students[id]).length;
      if (ids.length && both / ids.length >= 0.9) {
        const extra = { fileName: preview.fileName, kind: preview.kind, at: new Date().toISOString(), by: me.name, infoAt: new Date().toISOString(), infoBy: me.name, stats: { students: preview.stats.students, hasCan: !!preview.stats.hasCan, unmatched: (preview.stats.unmatched || []).slice(0, 60) } };
        const st = mergePlacementFile(placement, preview, extra).stats;
        const keepMoves = st.keptMoves ? window.confirm(`엑셀과 다른 반으로 옮긴 학생이 ${st.keptMoves}명 있어요.\n옮긴 반을 그대로 둘까요?\n(취소: 엑셀 반대로)`) : true;
        const keepSubj = st.keptSubj ? window.confirm(`선생님이 과목·그룹을 바꿔 엑셀과 다른 학생이 ${st.keptSubj}명 있어요.\n바꾼 과목·그룹을 그대로 둘까요?\n(취소: 엑셀 과목·그룹대로)`) : true;
        // 저장소의 최신본에 합쳐요(이 화면을 연 뒤 다른 선생님이 옮긴 반 · 바꾼 과목도 살려요)
        let merged = null;
        const result = await updateStorage(placementKey(year, grade), null, cur => { const base = normalizePlacement(cur, roster) || placement; merged = { ...mergePlacementFile(base, preview, extra, { keepMoves, keepSubj }).value, versions: diff ? [diff, ...(base.versions || [])].slice(0, 5) : base.versions || [] }; return merged; });
        if (result?.ok === false || !merged) { showToast("저장하지 못했어요.", "error"); return; }
        setPlacement(merged); setPreview(null); if (diff) setView("ver");
        showToast(`새 파일을 반영했어요. 엑셀에서 반 바뀜 ${st.cls}명 · 과목 바뀜 ${st.subj}명${diffMsg}${st.keptMoves ? (keepMoves ? ` · 옮긴 반 ${st.keptMoves}명 유지` : " · 옮긴 반은 엑셀대로") : ""}${st.keptSubj ? (keepSubj ? ` · 바꾼 과목 ${st.keptSubj}명 유지` : " · 과목·그룹은 엑셀대로") : ""}`, "success");
        return;
      }
    }
    if ((placement?.moves?.length || placement?.subjChanges?.length) && !window.confirm(`옮긴 기록 ${placement.moves?.length || 0}건 · 과목 바꾼 기록 ${placement.subjChanges?.length || 0}건이 있어요. 새 파일 그대로 바꾸면 기록이 지워져요. 바꿀까요?`)) return;
    const value = { versions, students: preview.students, classOb: preview.classOb || {}, rooms: preview.rooms || null, moves: [], fileName: preview.fileName, kind: preview.kind, at: new Date().toISOString(), by: me.name, stats: { students: preview.stats.students, hasCan: !!preview.stats.hasCan, unmatched: (preview.stats.unmatched || []).slice(0, 60) } };
    // 비교 기록(versions)은 저장소 최신본 것을 이어 받아요
    const result = await updateStorage(placementKey(year, grade), null, cur => ({ ...value, versions: diff ? [diff, ...((cur && cur.versions) || [])].slice(0, 5) : (cur && cur.versions) || versions }));
    if (result?.ok === false) { showToast("저장하지 못했어요.", "error"); return; }
    setPlacement(result?.value || value); setPreview(null); setTab(0); if (diff) setView("ver");
    showToast(`반편성 결과를 반영했어요. 학생 ${preview.stats.students}명${diffMsg}`, "success");
  };
  const clear = async () => { if (!window.confirm("올린 반편성 결과와 이동 기록을 지울까요? 선생님들이 남긴 검토 표시는 남아요.")) return; await writeStorage(placementKey(year, grade), null); setPlacement(null); };
  // 이동: 저장된 최신 자료 위에 적용(다른 선생님이 동시에 옮겨도 덮어쓰지 않게)
  const commit = async (fn, okMsg) => {
    const result = await updateStorage(placementKey(year, grade), null, cur => { const base = normalizePlacement(cur, roster); if (!base) throw new Error("반편성 자료가 변경되었습니다."); return fn(base); });
    if (result?.ok === false) { showToast("저장하지 못했어요.", "error"); return false; }
    setPlacement(normalizePlacement(result?.value, roster)); if (okMsg) showToast(okMsg, "success"); return true;
  };
  // 조합 그룹: 함께 고른 학생들(서로 모두 조합 우려). 한 반에 2명 이상이면 경고
  const groupsIn = cls => (review.groups || []).map(g => ({ ...g, here: g.members.filter(m => Number(placement?.students?.[m]?.cls) === Number(cls)) })).filter(g => g.here.length >= 2);
  const openClassAlert = cls => { const gs = groupsIn(cls); const sig = `${cls}:${gs.map(g => `${g.id}${g.here.join("")}`).join("|")}`; if (gs.length && !alertSeen[sig]) setGroupAlert({ cls, groups: gs, sig }); };
  const saveGroup = async g => {
    const members = Array.from(new Set(g.members)); if (members.length < 2) { showToast("학생을 2명 이상 골라 주세요.", "error"); return; }
    const id = g.id || `grp${Date.now().toString(36)}`;
    const ok = await saveReview(v => { const list = v.groups.filter(x => x.id !== id); list.push({ id, name: (g.name || "").trim() || `조합 그룹 ${list.length + 1}`, memo: (g.memo || "").trim(), members, by: me.name, byId: me.id, at: new Date().toISOString() }); v.groups = list; return v; });
    if (ok) { setGroupEdit(null); showToast("조합 그룹을 저장했어요.", "success"); }
  };
  const removeGroup = async id => { if (!window.confirm("이 조합 그룹을 지울까요?")) return; const ok = await saveReview(v => { v.groups = v.groups.filter(x => x.id !== id); return v; }); if (ok) setGroupEdit(null); };
  const doMove = async (sid, to, swap = "", mates = []) => {
    const request = { sid, to, swap, mates };
    const conditions = { pairs, together, combos: comboPairs };
    const nm = id => placement.students[id]?.name || roster[id]?.name || id;
    const summaryOf = p => {
      const review = reviewClassMove(p, request, conditions);
      if (!review) return "";
      const lines = review.moves.map(m => `${nm(m.id)} (${m.id}) · ${m.from}반 → ${m.to}반`);
      if (marked.size && review.moves.some(m => marked.has(m.id))) {
        const { from, to } = review.moves[0];
        const changes = trainingChange(trainingCounts(p.students, marked), marked, from, to, [sid, ...mates], swap);
        lines.push("위탁 예정 · " + changes.map(c => c.cls + "반 " + c.before + " → " + c.after + "명").join(" / "));
      }
      if (p.rooms) for (const move of review.moves) {
        const k = courseCheck(p, move.id, move.to);
        if (k && !k.ok && move.to !== Number(p.students[move.id].orig)) {
          lines.push(`수강 불가 · ${nm(move.id)} · ${k.issues.map(courseIssueText).join(", ")}`);
        }
      }
      for (const [title, list] of [["분리 희망", review.togetherAgainstWish], ["같은 반 희망", review.separated], ["조합 우려", review.combinations]]) {
        for (const pair of list) lines.push(`${title} · ${nm(pair.a)} · ${nm(pair.b)} ${(pair.groups || []).join(", ")}`.trim());
      }
      return lines.join("\n");
    };
    const summary = summaryOf(placement);
    if (!summary) return showToast("배정이 달라졌습니다. 이동 대상을 다시 확인해 주세요.", "error");
    if (!window.confirm(`${summary}\n\n위 배정대로 ${swap ? "맞바꿀까요?" : "옮길까요?"}`)) return;
    const ok = await commit(p => {
      if (summaryOf(p) !== summary) throw new Error("배정 조건이 달라졌습니다. 다시 확인해 주세요.");
      const first = applyMove(p, { sid, to, swap, by: me.name });
      return mates.reduce((acc, m) => applyMove(acc, { sid: m, to, by: me.name }), first);
    }, swap ? `${nm(sid)} ↔ ${nm(swap)} 맞바꿨어요.` : mates.length ? `${nm(sid)} 학생과 세트 ${mates.length}명을 ${to}반으로 함께 옮겼어요.` : `${nm(sid)} 학생을 ${to}반으로 옮겼어요.`);
    if (ok) { setMoveSid(""); setMoveTo(0); }
  };
  // 이동 기록 되돌리기는 그 학생(맞바꿈이면 두 학생)의 마지막 이동일 때만: 중간 기록을 되돌리면 반이 꼬여요
  const lastMoveOf = id => [...(placement?.moves || [])].reverse().find(m => m.sid === id || m.swap === id);
  const undoOk = m => lastMoveOf(m.sid)?.id === m.id && (!m.swap || lastMoveOf(m.swap)?.id === m.id)
    && Number(placement.students[m.sid]?.cls) === Number(m.to) && (!m.swap || Number(placement.students[m.swap]?.cls) === Number(m.from));
  // 초기 엑셀 반부터 지금까지 거쳐 간 반(예: 3 → 2 → 3)
  const pathOf = id => { const st = placement?.students?.[id]; const list = [Number(st?.orig)]; (placement?.moves || []).forEach(m => { if (m.sid === id) list.push(Number(m.to)); else if (m.swap === id) list.push(Number(m.from)); }); return list; };
  const changedIds = Object.entries(placement?.students || {}).filter(([, x]) => Number(x.cls) !== Number(x.orig)).map(([id]) => id);
  const resetAll = async () => {
    if (!window.confirm(`모든 학생을 처음 올린 엑셀의 반으로 되돌릴까요?\n초기 엑셀과 달라진 학생 ${changedIds.length}명이 원래 반으로 돌아가고, 이동 기록 ${placement.moves.length}건은 지워져요.`)) return;
    await commit(p => ({ ...p, students: Object.fromEntries(Object.entries(p.students).map(([id, x]) => [id, { ...x, cls: Number(x.orig) }])), moves: [] }), "모든 학생을 초기 엑셀 반으로 되돌렸어요.");
  };
  const doUndo = id => commit(p => undoMove(p, id), "되돌렸어요.");
  // 원래 반으로 되돌리기: 마지막 이동을 그대로 되돌리면 원래 반이 되는 경우 그 이동을 취소(맞바꾼 학생도 함께), 아니면 원래 반으로 새로 옮겨요.
  const restoreOrig = async sid => {
    const s0 = placement.students[sid]; if (!s0 || Number(s0.cls) === Number(s0.orig)) return;
    const nm = id => placement.students[id]?.name || roster[id]?.name || id;
    const mv = [...(placement.moves || [])].reverse().find(m => m.sid === sid || m.swap === sid);
    const mine = mv && mv.sid === sid;
    const partner = mv?.swap ? (mine ? mv.swap : mv.sid) : "";
    const undoable = mv && Number(mine ? mv.from : mv.to) === Number(s0.orig) && Number(s0.cls) === Number(mine ? mv.to : mv.from)
      && (!partner || Number(placement.students[partner]?.cls) === Number(mine ? mv.from : mv.to)) && (canManage || mv.by === me.name);
    if (undoable) {
      if (!window.confirm(`${nm(sid)} 학생을 원래 반(${s0.orig}반)으로 되돌릴까요?${partner ? `\n맞바꾼 ${nm(partner)} 학생도 원래 반(${s0.cls}반)으로 돌아가요.` : ""}`)) return;
      const ok = await commit(p => undoMove(p, mv.id), partner ? `${nm(sid)} · ${nm(partner)} 학생을 원래 반으로 되돌렸어요.` : `${nm(sid)} 학생을 원래 반(${s0.orig}반)으로 되돌렸어요.`);
      if (ok) { setOpenSid(""); setMoveSid(""); }
      return;
    }
    if (!window.confirm(`${nm(sid)} 학생을 원래 반(${s0.orig}반)으로 옮길까요?${partner ? `\n(맞바꾼 ${nm(partner)} 학생은 그대로 있어요. 같이 되돌리려면 그 학생도 '원래 반'을 눌러 주세요.)` : ""}\n새 이동으로 기록돼요.`)) return;
    const ok = await commit(p => applyMove(p, { sid, to: Number(s0.orig), by: me.name }), `${nm(sid)} 학생을 원래 반(${s0.orig}반)으로 옮겼어요.`);
    if (ok) { setOpenSid(""); setMoveSid(""); }
  };

  const saveReview = async change => {
    const result = await updateStorage(placementReviewKey(year, grade), { students: {}, classes: {}, groups: [] },
      cur => change({ ...cur, students: { ...(cur?.students || {}) }, classes: { ...(cur?.classes || {}) }, groups: [...(cur?.groups || [])] }),
      { requireLoaded: true });
    if (result?.ok === false) { showToast("저장하지 못했어요.", "error"); return false; }
    setReview({ students: result?.value?.students || {}, classes: result?.value?.classes || {}, groups: result?.value?.groups || [] }); return true;
  };
  const saveTraining = async (ids, enabled) => {
    if (trainingSaving || !ids.length || ids.some(id => !placement?.students[id])) return false;
    setTrainingSaving(true);
    try {
      const at = new Date().toISOString();
      return await saveReview(v => setTraining(v, ids, enabled, me, at));
    } finally {
      setTrainingSaving(false);
    }
  };
  const toggleMark = (bucket, id, key) => saveReview(v => {
    const item = { ...(v[bucket][id] || {}) }; const marks = { ...(item.marks || {}) }; const list = marks[key] || [];
    const turningOff = list.some(m => m.byId === me.id);
    marks[key] = turningOff ? list.filter(m => m.byId !== me.id) : [...list, { byId: me.id, by: me.name, at: new Date().toISOString() }];
    if (!marks[key].length) delete marks[key];
    v[bucket][id] = { ...item, marks };
    // 조합 우려를 풀면 내가 지정한 상대(양쪽 기록)도 함께 지워요
    if (bucket === "students" && key === "combo" && turningOff) {
      const partners = new Set((item.combos || []).filter(c => c.byId === me.id).map(c => c.with));
      Object.entries(v.students).forEach(([other, it]) => { if ((it.combos || []).some(c => c.with === id && c.byId === me.id)) partners.add(other); });
      v.students[id] = { ...v.students[id], combos: (v.students[id].combos || []).filter(c => c.byId !== me.id) };
      partners.forEach(o => { if (v.students[o]) v.students[o] = { ...v.students[o], combos: (v.students[o].combos || []).filter(c => !(c.with === id && c.byId === me.id)) }; });
    }
    return v;
  });
  const addMemo = (bucket, id, text) => saveReview(v => { const item = { ...(v[bucket][id] || {}) }; item.memos = [...(item.memos || []), { byId: me.id, by: me.name, at: new Date().toISOString(), text: text.trim() }]; v[bucket][id] = item; return v; });
  const removeMemo = (bucket, id, at) => saveReview(v => { const item = { ...(v[bucket][id] || {}) }; item.memos = (item.memos || []).filter(m => !(m.at === at && m.byId === me.id)); v[bucket][id] = item; return v; });

  const downloadXlsx = async () => {
    const mod = await import("xlsx"); const XLSX = mod.default?.utils ? mod.default : mod;
    const list = Object.entries(placement.students).sort((a, b) => a[1].cls - b[1].cls || (a[1].no || 99) - (b[1].no || 99) || a[0].localeCompare(b[0]));
    const rows = [["새 반", "원래 배정 반", "이동", "구반", "구번호", "이름", "성별", "원반 과목", "검토 표시", "조합 상대", "메모"]];
    const rv = { students: review?.students || {} };
    const nm = id => placement.students[id]?.name || roster[id]?.name || id;
    list.forEach(([sid, s]) => { const it = rv.students[sid] || {}; const flags = STUDENT_FLAGS.filter(f => (it.marks?.[f.key] || []).length).map(f => f.label).join(", "); const partners = Array.from(new Set((it.combos || []).map(c => c.with))).map(o => `${nm(o)}(${placement.students[o]?.cls || "?"}반)`).join(", "); const memos = (it.memos || []).map(m => `${m.by}: ${m.text}`).join(" / ");
      rows.push([s.cls, s.orig, s.cls !== s.orig ? `${s.orig}반 → ${s.cls}반` : "", Number(sid.slice(1, 3)), Number(sid.slice(3, 5)), s.name || roster[sid]?.name || "", s.gender || roster[sid]?.gender || "", (placement.classOb?.[s.cls] || []).join(", "), flags, partners, memos]); });
    const moves = [["시각", "학생", "구반-번호", "옮긴 반", "맞바꾼 학생", "옮긴 사람"], ...placement.moves.map(m => [new Date(m.at).toLocaleString("ko-KR"), placement.students[m.sid]?.name || m.sid, oldLabel(m.sid), `${m.from}반 → ${m.to}반`, m.swap ? `${placement.students[m.swap]?.name || m.swap} (${m.to}반 → ${m.from}반)` : "", m.by])];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), "반편성 결과");
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(moves), "이동 내역");
    if ((placement.subjChanges || []).length) XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([["시각", "학생", "구반-번호", "새 반", "학기", "처음 과목(그룹)", "바꾼 과목(그룹)", "바꾼 사람"], ...placement.subjChanges.map(c => [new Date(c.at).toLocaleString("ko-KR"), placement.students[c.sid]?.name || c.sid, oldLabel(c.sid), placement.students[c.sid]?.cls || "", `${c.sem}학기`, `${c.from.n}(${c.from.g})`, `${c.to.n}(${c.to.g})`, c.by])]), "선택과목 변경");
    const blob = new Blob([XLSX.write(wb, { bookType: "xlsx", type: "array" })], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
    const url = URL.createObjectURL(blob); const a = document.createElement("a");
    a.href = url; a.download = `${year + 1}학년도 ${nextGrade}학년 반편성(이동 반영).xlsx`; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  };

  const heading = <div className="t"><b><ToolMark tool="placement"/>반편성·분리희망</b><small>{year + 1}학년도 {nextGrade}학년</small>
    <PlacementGradeTabs grade={grade} options={gradeOptions} onChange={onGradeChange} focusTarget={gradeFocus} />
  </div>;
  if (placement === undefined) return <div className="kpl"><style>{CSS}</style><section className="kpl-head">{heading}</section><LoadState title="반편성 자료"/></div>;

  if (loadFailed) return <div className="kpl"><style>{CSS}</style><section className="kpl-head">{heading}</section><div className="kpl-empty kpl-failed" role="alert"><AlertTriangle size={20} /><b>반편성 자료를 불러오지 못했어요.</b><span>저장된 자료는 그대로예요. 인터넷 연결을 확인하고 다시 불러와 주세요.</span><button type="button" className="kpl-btn pri" onClick={() => { setPlacement(undefined); setLoadFailed(false); setReload(n => n + 1); }}><RotateCcw size={15} /> 다시 불러오기</button></div></div>;

  const head = <section className="kpl-head">
    {heading}
    <div className="acts">
      {placement && <button type="button" className="kpl-btn kpl-file-toggle" aria-controls={fileId}
        aria-expanded={showFile} onClick={() => setShowFile(v => !v)}>
        자료 정보 {showFile ? <ChevronUp size={15}/> : <ChevronDown size={15}/>}
      </button>}
      {placement && <button type="button" className="kpl-btn" onClick={() => setPrintOpen(true)}><Printer size={15} /> 인쇄·PDF</button>}
      {placement && <button type="button" className="kpl-btn" onClick={downloadXlsx}><Download size={15} /> 결과 엑셀</button>}
      {canManage && <button type="button" className="kpl-btn pri" disabled={busy} onClick={() => input.current?.click()}>{busy ? <Loader2 size={15} className="spin" /> : <Upload size={15} />} {placement ? "다시 올리기" : "반편성 결과 올리기"}</button>}
      {canManage && placement && <button type="button" className="kpl-btn" onClick={clear} title="결과 지우기"><Trash2 size={14} /></button>}
      <input ref={input} type="file" accept=".xlsx,.xls,.xlsm,.csv" hidden onChange={e => { const f = e.target.files?.[0]; if (!f) return; e.target.value = ""; readFile(f); }} />
    </div>
    <small id={fileId} className="kpl-file" hidden={!!placement && !showFile}>{placement ? `${placement.fileName || "반편성 결과"} · ${fmt(placement.at)} ${placement.by} 반영 · 학생 ${Object.keys(placement.students).length}명${placement.moves?.length ? ` · 이동 ${placement.moves.length}건` : ""}` : canManage ? "반편성 결과 엑셀 · 학생배정현황 시트" : "반편성 결과 등록 대기"}</small>
  </section>;
  const previewBox = preview && <section className="kpl-preview">
    <b><FileSpreadsheet size={16} /> {preview.fileName} 읽기 결과</b>
    <ul>
      <li>{preview.kind === "program" ? `'${preview.sheet}' 시트` : "명단"}에서 학생 <em>{preview.stats.students}</em>명, 새 반 <em>{(preview.stats.classes || []).length}</em>개</li>
      <li>{preview.stats.hasCan ? "배정가능학급(원반 과목 기준)이 있어 학생마다 갈 수 있는 반으로만 옮길 수 있어요." : "배정가능학급 정보가 없어 어느 반으로든 옮길 수 있어요."}</li>
      {preview.rooms && <li>'강의실배정' 시트로 시간표 규칙을 확인해, 옮기면 <em>수강 불가 과목</em>이 생기는 반은 이동 불가로 막아요.</li>}
      {placement?.students && (() => { const st = mergePlacementFile(placement, preview).stats; return <li>지금 반편성과 비교: 반이 바뀐 학생 <em>{st.cls}</em>명 · 과목이 바뀐 학생 <em>{st.subj}</em>명{st.added ? <> · 새 학생 <em>{st.added}</em>명</> : null}{st.removed ? <> · 빠진 학생 <em>{st.removed}</em>명</> : null}{st.keptMoves || st.keptSubj ? <> · 선생님이 바꿔 엑셀과 다른 학생: 반 <em>{st.keptMoves}</em>명 · 과목 <em>{st.keptSubj}</em>명(반영할 때 엑셀대로 할지 물어요)</> : null}</li>; })()}
      {(preview.stats.unmatched || []).length > 0 && <li className="warn">지금 {grade}학년 명단에 없는 학번 {preview.stats.unmatched.length}개(전입·전출 등): {preview.stats.unmatched.slice(0, 10).map(x => (typeof x === "string" ? oldLabel(x) : x.name)).join(", ")}</li>}
    </ul>
    <div className="ft"><button type="button" className="kpl-btn" onClick={() => setPreview(null)}>취소</button><button type="button" className="kpl-btn pri" onClick={save}>이대로 반영</button></div>
  </section>;
  const pairOk = p => !gone.has(p.a) && !gone.has(p.b);
  const sepPairsN = separationPairs(sepData).filter(pairOk).length;
  const enrollN = Object.keys(enroll.entries || {}).length;
  const changeEnroll = async (fn, okMsg) => {
    const result = await updateStorage(enrollmentKey(year, grade), { entries: {} }, cur => ({ entries: fn({ ...(cur?.entries || {}) }) }));
    if (result?.ok === false) { showToast("저장하지 못했어요.", "error"); return false; }
    setEnroll({ entries: result?.value?.entries || fn({ ...(enroll.entries || {}) }) });
    showToast(okMsg, "success"); return true;
  };
  const enrollPanel = <EnrollPanel roster={roster} placement={placementRaw} entries={enroll.entries || {}} canManage={canManage}
    onAdd={(sid, kind, note) => changeEnroll(m => ({ ...m, [sid]: { kind, note, name: roster?.[sid]?.name || placementRaw?.students?.[sid]?.name || "", at: new Date().toISOString(), by: me.name } }), "반편성 명단·분리희망에서 뺐어요. 되돌릴 수 있어요.")}
    onRestore={sid => changeEnroll(m => { delete m[sid]; return m; }, "다시 명단에 넣었어요.")} />;
  const curView = view || (placement ? "roster" : "sep");
  if (!placement) return <div className="kpl"><style>{CSS}</style>{head}{previewBox}
    <PlacementWorkTabs current={curView} onSelect={setView} pairs={sepPairsN} enrolled={enrollN} />
    {curView === "sep" ? separation : curView === "enroll" ? enrollPanel : <p className="kpl-empty">{canManage ? "반편성 결과 파일을 올리면 새 반 명단 · 이동 · 분리희망 확인을 할 수 있어요." : "관리자·학년부장이 반편성 결과를 올리면 볼 수 있어요. 그 전까지는 분리희망 입력을 해 주세요."}</p>}
  </div>;

  const bySid = bySidOf(placement);
  const pairs = separationPairs(sepData).filter(pairOk);
  // 같은 반 희망(분리와 반대): 두 학생이 다른 반이면 '떨어짐'
  const together = togetherPairs(sepData).filter(pairOk).map(p => { const ca = Number(placement?.students?.[p.a]?.cls) || 0, cb = Number(placement?.students?.[p.b]?.cls) || 0; return { ...p, ca, cb, apart: !!(ca && cb && ca !== cb) }; });
  const apartSet = new Set(together.filter(p => p.apart).flatMap(p => [p.a, p.b]));
  const togetherOf = sid => together.filter(p => p.a === sid || p.b === sid).map(p => ({ other: p.a === sid ? p.b : p.a, reasons: p.reasons }));
  // 세트 번호: 같은 반 희망으로 이어진 학생들을 한 세트로 묶어 같은 번호·같은 색 배지를 달아요
  const setNo = (() => { const parent = {}; const find = x => (parent[x] === x ? x : (parent[x] = find(parent[x]))); together.forEach(p => { parent[p.a] ??= p.a; parent[p.b] ??= p.b; parent[find(p.a)] = find(p.b); });
    const roots = Array.from(new Set(Object.keys(parent).map(find))).sort(); const out = {}; Object.keys(parent).forEach(x => { out[x] = roots.indexOf(find(x)) + 1; }); return out; })();
  const checked = checkPairs(pairs, bySid);
  const results = studentResults(checked);
  const missSet = new Set(results.filter(s => s.status === "same").map(s => s.sid));
  // 조합 우려 상대: 내가 적은 상대 + 상대가 나를 적은 것(서로 보이게). 같은 새 반이면 경고
  const comboPairs = (() => { const m = new Map(); const put = (x, y, by, group = "") => { const [a, b] = [x, y].sort(); const k = `${a}|${b}`; if (!m.has(k)) m.set(k, { a, b, by: [], groups: [] }); m.get(k).by.push(by); if (group) m.get(k).groups.push(group); };
    Object.entries(review.students || {}).forEach(([sid, it]) => (it.combos || []).forEach(c => put(sid, c.with, c.by)));
    (review.groups || []).forEach(g => g.members.forEach((x, i) => g.members.slice(i + 1).forEach(y => put(x, y, `그룹 ${g.name}`, g.name))));
    return Array.from(m.values()); })();
  const groupsOf = sid => (review.groups || []).filter(g => g.members.includes(sid));
  // 지목(학생마다 고른 상대)만: 조합 그룹으로만 묶인 쌍은 '그룹'으로 따로 보여요
  const pickedPairs = comboPairs.filter(p => p.by.some(b => !String(b).startsWith("그룹 ")));
  const combosOf = sid => pickedPairs.filter(p => p.a === sid || p.b === sid).map(p => ({ other: p.a === sid ? p.b : p.a, by: p.by.filter(b => !String(b).startsWith("그룹 ")) }));
  // 같은 반 조합 우려 묶음: 그 반 안에서 지목 쌍·조합 그룹으로 이어진 학생들을 한 묶음(1건)으로 세요
  const comboClusters = c => {
    const inC = id => Number(placement?.students?.[id]?.cls) === Number(c);
    const parent = {}; const find = x => (parent[x] === x ? x : (parent[x] = find(parent[x]))); const join = (a, b) => { parent[a] ??= a; parent[b] ??= b; parent[find(a)] = find(b); };
    pickedPairs.forEach(p => { if (inC(p.a) && inC(p.b)) join(p.a, p.b); });
    (review.groups || []).forEach(g => { const here = g.members.filter(inC); for (let i = 1; i < here.length; i += 1) join(here[0], here[i]); });
    const out = {}; Object.keys(parent).forEach(x => { (out[find(x)] ||= []).push(x); });
    return Object.values(out).filter(m => m.length >= 2);
  };
  const comboSame = sid => combosOf(sid).filter(c => Number(placement.students[c.other]?.cls) === Number(placement.students[sid]?.cls));
  const groupSame = sid => (review.groups || []).some(g => g.members.includes(sid) && g.members.some(m => m !== sid && Number(placement.students[m]?.cls) === Number(placement.students[sid]?.cls)));
  const addCombo = (sid, other) => saveReview(v => { const item = { ...(v.students[sid] || {}) }; const list = item.combos || []; if (list.some(c => c.with === other && c.byId === me.id)) return v; item.combos = [...list, { with: other, byId: me.id, by: me.name, at: new Date().toISOString() }]; const marks = { ...(item.marks || {}) }; if (!(marks.combo || []).some(m => m.byId === me.id)) marks.combo = [...(marks.combo || []), { byId: me.id, by: me.name, at: new Date().toISOString() }]; item.marks = marks; v.students[sid] = item; return v; });
  const removeCombo = (sid, other) => saveReview(v => { [sid, other].forEach(a => { const b = a === sid ? other : sid; const item = { ...(v.students[a] || {}) }; item.combos = (item.combos || []).filter(c => !(c.with === b && c.byId === me.id)); v.students[a] = item; }); return v; });
  const resultOf = sid => results.find(x => x.sid === sid);
  // 이동 기록으로 학생마다 마지막 이동(어디서 왔는지 · 누구와 맞바꿨는지)
  const moveInfo = (() => { const m = new Map(); (placement?.moves || []).forEach(mv => {
    m.set(mv.sid, { from: mv.from, to: mv.to, partner: mv.swap || "", by: mv.by, at: mv.at });
    if (mv.swap) m.set(mv.swap, { from: mv.to, to: mv.from, partner: mv.sid, by: mv.by, at: mv.at }); }); return m; })();
  const count = s => checked.filter(p => p.status === s).length;
  const mustMiss = checked.filter(p => p.status === "same" && p.level === SEPARATION_LEVELS[0]).length;
  const nameOf = sid => placement.students[sid]?.name || roster?.[sid]?.name || sid;
  const genderOf = sid => placement.students[sid]?.gender || roster?.[sid]?.gender || "";
  const marked = markedTraining(placement.students, review);
  const training = { marked, counts: trainingCounts(placement.students, marked) };
  const summary = classSummary(placement);
  const classes = summary.map(s => s.cls);
  // 수강 확인(강의실배정 시트가 있을 때): 지금 반에서 들을 수 없는 과목이 있는 학생
  const secMem = placement?.rooms ? sectionMembers(placement) : null;
  const cc = (id, c) => courseCheck(placement, id, c, secMem);
  // 옮길 수 있는 반 = 배정가능학급(원반 과목) 안에서, 시간표 규칙상 수강 불가 과목이 생기지 않는 반(원래 반은 늘 가능)
  const movableOk = id => { const x = placement?.students?.[id]; return movableClasses(placement, id).filter(c => !placement?.rooms || Number(c) === Number(x?.orig) || cc(id, c)?.ok !== false); };
  const courseBad = new Map(); if (placement?.rooms) Object.entries(placement.students).forEach(([id, x]) => { const moved = Number(x.cls) !== Number(x.orig); if (!moved && !x.sj0) return; const k = moved ? cc(id, x.cls) : studentCourseCheck(placement, id); if (k && !k.ok) courseBad.set(id, k.issues); });
  // 시간표 검증: 반마다 학기별로 학생 모두가 그룹(A~E · F~I)마다 한 과목씩 들을 수 있는지
  const ttCheck = placement?.rooms ? summary.map(x => {
    const c = x.cls; const ids = Object.entries(placement.students).filter(([, v]) => Number(v.cls) === c).map(([id]) => id);
    const sems = Object.keys(placement.rooms.letters).map(sem => {
      const letters = placement.rooms.letters[sem] || [];
      const blocked = letters.filter(l => !(placement.rooms.part?.[sem]?.[l] || []).map(Number).includes(c));
      const obc = placement.rooms.ob?.[c]?.[sem] || [];
      const slot = Object.fromEntries(letters.map(l => [l, new Map()]));
      const bad = [];
      ids.forEach(id => {
        const k = cc(id, c); const t = k?.tt?.[sem];
        if (!t) { bad.push({ id, why: ["과목 정보 없음"] }); return; }
        letters.forEach(l => { if (blocked.includes(l)) return; const n = t.by[l]; if (n) slot[l].set(n, (slot[l].get(n) || 0) + 1); });
        const why = (k.issues || []).filter(i => String(i.sem) === String(sem)).map(courseIssueText);
        const empty = letters.filter(l => !blocked.includes(l) && !t.by[l]);
        if (!why.length && empty.length) why.push(`${empty.join("·")}그룹 과목 없음`);
        if (why.length) bad.push({ id, why });
      });
      return { sem, letters, blocked, obc, slot, bad, common: placement.rooms.common?.[sem]?.[c] || commonFor(c, sem, classes) };
    });
    return { cls: c, n: ids.length, sems, bad: sems.reduce((t, x) => t + x.bad.length, 0) };
  }) : [];
  const ttBadN = ttCheck.filter(x => x.bad).length;
  const groupRange = placement?.rooms ? Object.entries(placement.rooms.letters).map(([sem, l]) => `${sem}학기 ${l[0]}~${l[l.length - 1]}`).join(", ") : "1학기 A~E, 2학기 F~I";
  const allView = tab === "all";
  // 인쇄·PDF: 반별 현황표 + 반마다 한 장(학생 명단·표시·메모)
  const doPrint = () => {
    // 인쇄용 이동: 초기 엑셀과 지금이 다른 학생만(갔다가 돌아온 건 빼요). 서로 반이 바뀐 두 학생은 맞바꿈 한 줄로.
    const netPartner = {};
    changedIds.forEach(id => { if (netPartner[id]) return; const x = placement.students[id]; const mv = lastMoveOf(id); const other = mv?.swap ? (mv.sid === id ? mv.swap : mv.sid) : "";
      const y = other && placement.students[other];
      if (y && !netPartner[other] && Number(y.orig) === Number(x.cls) && Number(y.cls) === Number(x.orig)) { netPartner[id] = other; netPartner[other] = id; } });
    const done = new Set();
    const netMoves = changedIds.slice().sort((a, b) => Number(placement.students[a].orig) - Number(placement.students[b].orig) || a.localeCompare(b)).flatMap(id => {
      if (done.has(id)) return []; done.add(id); const x = placement.students[id]; const pt = netPartner[id] || ""; if (pt) done.add(pt);
      const mv = lastMoveOf(id);
      return [{ from: Number(x.orig), to: Number(x.cls), name: nameOf(id), old: oldLabel(id), swap: pt ? nameOf(pt) : "", swapOld: pt ? oldLabel(pt) : "", by: mv?.by || "", at: mv ? fmt(mv.at) : "" }]; });
    const marksOf = (sid, key) => (review.students[sid]?.marks?.[key] || []).length > 0;
    const inCls = c => Object.entries(placement.students).filter(([, x]) => Number(x.cls) === c);
    const classRows = summary.map(x => { const ids = inCls(x.cls).map(([sid]) => sid); const cls = review.classes[x.cls] || {};
      return { cls: x.cls, n: x.n, m: x.m, f: x.f, inn: x.inn || 0, out: x.out || 0,
        flags: Object.fromEntries(STUDENT_FLAGS.map(f => [f.key, ids.filter(sid => marksOf(sid, f.key)).length])),
        miss: ids.filter(sid => missSet.has(sid)).length,
        combo: comboClusters(x.cls).length,
        group: groupsIn(x.cls).length, checks: CLASS_CHECKS.filter(c => (cls.marks?.[c.key] || []).length).map(c => c.label) }; });
    const pick = printOpt.scope === "all" ? summary : summary.filter(x => x.cls === curTab);
    const classesOut = pick.map(x => ({ cls: x.cls, notes: ((review.classes[x.cls] || {}).memos || []).map(m => `${m.text} (${m.by})`),
      students: inCls(x.cls).sort((a, b) => (a[1].no || 99) - (b[1].no || 99) || a[0].localeCompare(b[0])).map(([sid, v]) => { const r = resultOf(sid); const cs = combosOf(sid); const notes = [];
        const moved = Number(v.cls) !== Number(v.orig);
        if (cs.length) notes.push(`조합 상대: ${cs.map(c => `${nameOf(c.other)}(${placement.students[c.other]?.cls || "?"}반)`).join(", ")}`);
        groupsOf(sid).forEach(g => notes.push(`그룹 ${g.name}`));
        if (courseBad.has(sid)) notes.push(`⚠ 수강 불가: ${courseBad.get(sid).map(courseIssueText).join(", ")}`);
        return { no: v.no || "", old: oldLabel(sid), name: nameOf(sid), gender: genderOf(sid), flags: STUDENT_FLAGS.filter(f => marksOf(sid, f.key)).map(f => f.key),
          sep: r ? (r.status === "same" ? "미반영" : r.status === "ok" ? "반영" : "확인") : "",
          move: moved ? { from: v.orig, partner: netPartner[sid] ? nameOf(netPartner[sid]) : "" } : null, alert: missSet.has(sid) || comboSame(sid).length > 0 || courseBad.has(sid), notes,
          memos: (review.students[sid]?.memos || []).map(m => `${m.text} (${m.by})`) }; }) }));
    const ok = printPlacement({ title: `${year + 1}학년도 ${nextGrade}학년 반편성`, subtitle: `${placement.fileName || "반편성 결과"} · ${fmt(placement.at)} ${placement.by} 반영`,
      flags: STUDENT_FLAGS.map(f => ({ key: f.key, label: f.label, tone: f.tone })), classRows, changed: changedIds.length,
      moves: netMoves,
      classes: classesOut }, { overview: printOpt.overview && printOpt.scope === "all", roster: printOpt.roster || printOpt.scope !== "all", memos: printOpt.memos });
    if (!ok) showToast?.("인쇄 창을 열지 못했어요. 팝업 차단을 풀어 주세요.", "error");
    else setPrintOpen(false);
  };
  const curTab = classes.includes(tab) ? tab : classes[0];

  return <div className="kpl" data-roster={curView === "roster" || undefined}><style>{CSS}</style>
    {head}{previewBox}
    {trainingOpen && <PlacementTraining {...{year, grade, roster, gone, classes, training}} students={placement.students}
      saving={trainingSaving} onSave={saveTraining} onClose={() => setTrainingOpen(false)}
      onShow={() => {
        setTrainingOpen(false); setTab("all"); setFind(""); setToFilter(0);
        setRowFilter([TRAINING.key]); setMoveSid(""); setOpenSid(""); revealRoster();
      }} />}
    {groupEdit && <GroupModal group={groupEdit} placement={placement} nameOf={nameOf} curTab={curTab} onSave={saveGroup} onRemove={groupEdit.id ? () => removeGroup(groupEdit.id) : null} onClose={() => setGroupEdit(null)} />}
    {printOpen && <div className="kpl-modal" role="dialog" aria-modal="true" aria-label="인쇄·PDF" onClick={e => e.target === e.currentTarget && setPrintOpen(false)}><div className="box prn">
      <b className="t"><Printer size={18} /> 반편성 현황 인쇄·PDF</b>
      <div className="opt"><small>범위</small><div className="seg">{[["all", "전체 반"], ["cur", `지금 반(${curTab}반)`]].map(([k, l]) => <button key={k} type="button" data-kdn-bare className={printOpt.scope === k ? "on" : ""} onClick={() => setPrintOpt(o => ({ ...o, scope: k }))}>{l}</button>)}</div></div>
      <div className="opt"><small>넣을 것</small><div className="cks">
        {printOpt.scope === "all" && <label><input type="checkbox" checked={printOpt.overview} onChange={e => setPrintOpt(o => ({ ...o, overview: e.target.checked }))} /> 반별 현황표 · 이동 내역 (각각 한 장)</label>}
        {printOpt.scope === "all" && <label><input type="checkbox" checked={printOpt.roster} onChange={e => setPrintOpt(o => ({ ...o, roster: e.target.checked }))} /> 반별 학생 명단 (반마다 한 장)</label>}
        <label><input type="checkbox" checked={printOpt.memos} onChange={e => setPrintOpt(o => ({ ...o, memos: e.target.checked }))} /> 선생님 메모·반 의견</label>
      </div></div>
      <p>인쇄 창에서 '대상'을 <b>PDF로 저장</b>으로 바꾸면 PDF 파일로 받을 수 있어요. 학생 정보가 담겨 있으니 보관에 주의해 주세요.</p>
      <div className="ft"><button type="button" className="kpl-btn" onClick={() => setPrintOpen(false)}>닫기</button><button type="button" className="kpl-btn pri" disabled={printOpt.scope === "all" && !printOpt.overview && !printOpt.roster} onClick={doPrint}><Printer size={15} /> 인쇄 미리보기</button></div>
    </div></div>}
    {groupAlert && <div className="kpl-modal" role="alertdialog" aria-modal="true" onClick={e => e.target === e.currentTarget && setGroupAlert(null)}><div className="box alert">
      <span className="ico"><AlertTriangle size={22} /></span>
      <b className="t">{groupAlert.cls}반에 같은 조합 그룹 학생이 함께 있어요</b>
      {groupAlert.groups.map(g => <div key={g.id} className="ga"><b><Users size={13} /> {g.name}</b><span>{g.here.map(nameOf).join(", ")}</span>{g.memo && <small>{g.memo}</small>}</div>)}
      <p>반별 명단에서 '이동'으로 다른 반으로 옮기거나, 괜찮다면 그대로 두세요.</p>
      <div className="ft"><button type="button" className="kpl-btn" onClick={() => { setAlertSeen(v => ({ ...v, [groupAlert.sig]: true })); setGroupAlert(null); }}>이 반은 그만 알리기</button><button type="button" className="kpl-btn pri" onClick={() => setGroupAlert(null)}>확인</button></div>
    </div></div>}
    <PlacementWorkTabs current={curView} pairs={pairs.length} enrolled={enrollN} placement={placement}
      changed={changedIds.length} timetable={ttBadN} same={count("same")} unknown={count("unknown")}
      onSelect={key => { setView(key); if (key === "roster" && !allView) openClassAlert(curTab); }} />

    {curView === "sep" && separation}
    {curView === "enroll" && enrollPanel}
    {curView === "ver" && placement.versions?.length > 0 && <VersionCompare placement={placement} nameOf={nameOf} canMove={canMove} commit={commit} me={me} />}
    {curView === "sj" && <PlacementSubjects placement={placement} roster={roster} canEdit={canMove} commit={commit} me={me} homeroomClass={homeroomClass} />}
    {curView === "roster" && (() => {
      const q = find.trim();
      // 구반 필터: 지금 반(구반) 학생을 새 반과 상관없이 모아 봐요(담임이 우리 반 학생 생활지도 표시할 때).
      const oldOf = sid => Number(String(sid).slice(1, 3));
      const oldClasses = Array.from(new Set(Object.keys(placement.students).map(oldOf))).filter(Boolean).sort((a, b) => a - b);
      const oldPicked = rowFilter.filter(k => /^o\d+$/.test(k) && oldClasses.includes(Number(k.slice(1))));
      const oldOn = oldPicked.length > 0;
      const wide = !!q || allView || oldOn; // 검색·전체 보기·구반 필터: 모든 반 학생을 한 표로
      const base = Object.entries(placement.students).filter(([sid, s]) => (q ? String(nameOf(sid)).includes(q) || (/^\d{5}$/.test(q) && sid === q) || oldLabel(sid).includes(q) : allView || oldOn || Number(s.cls) === curTab));
      const markedAny = sid => SCREEN_FLAGS.some(f => (review.students[sid]?.marks?.[f.key] || []).length > 0);
      const FILTERS = [{ key: "marked", group: "mark", label: "표시한 학생 전체", tone: "mute", test: ([sid]) => markedAny(sid) }, ...SCREEN_FLAGS.map(f => ({ key: f.key, group: "mark", label: f.label, tone: f.tone, test: ([sid]) => (review.students[sid]?.marks?.[f.key] || []).length > 0 })),
        { key: "miss", group: "check", label: "분리희망 미반영", tone: "bad", test: ([sid]) => missSet.has(sid) }, ...(together.length ? [{ key: "apart", group: "check", label: "같은 반 희망 떨어짐", tone: "warn", test: ([sid]) => apartSet.has(sid) }] : []), { key: "comboSame", group: "check", label: "조합 우려 같은 반", tone: "warn", test: ([sid]) => comboSame(sid).length > 0 || groupSame(sid) },
        ...(placement.rooms ? [{ key: "course", group: "check", label: "수강 불가 과목", tone: "bad", test: ([sid]) => courseBad.has(sid) }, { key: "nomove", group: "check", label: "이동 불가 학생", tone: "bad", test: ([sid, x]) => !movableOk(sid).some(c => Number(c) !== Number(x.cls)) }] : []), { key: "moved", group: "check", label: "받은 학생", tone: "info", test: ([, x]) => Number(x.cls) !== Number(x.orig) }, { key: "memo", group: "check", label: "메모 있음", tone: "info", test: ([sid]) => (review.students[sid]?.memos || []).length > 0 },
        ...oldClasses.map(c => ({ key: `o${c}`, group: "old", label: `구반 ${c}반`, tone: "mute", test: ([sid]) => oldOf(sid) === c })),
        { key: "m", group: "gender", label: "남학생", tone: "mute", test: ([sid]) => /남/.test(genderOf(sid)) }, { key: "f", group: "gender", label: "여학생", tone: "mute", test: ([sid]) => /여/.test(genderOf(sid)) }];
      const FGROUPS = [["old", "구반"], ["mark", "학생 표시"], ["check", "배정 점검"], ["gender", "성별"]];
      const picked = FILTERS.filter(f => rowFilter.includes(f.key));
      // 묶음마다: 고른 것 중 하나라도 맞으면 통과. except: 그 묶음은 빼고(칩 옆 숫자 = 다른 조건과 함께 골랐을 때 인원)
      const passes = (e, except = "") => FGROUPS.every(([g]) => { if (g === except) return true; const fs = picked.filter(f => f.group === g); return !fs.length || fs.some(f => f.test(e)); });
      const activeF = picked.length ? { label: picked.map(f => f.label).join(" · ") } : null;
      const canGo = (sid, c) => movableOk(sid).includes(Number(c));
      const toF = allView && !q ? toFilter || 0 : toFilter && toFilter !== curTab && !wide ? toFilter : 0;
      // '옮길 반'까지 건 학생(필터 칩 숫자도 이 학생들 기준)
      const inTo = ([sid, x]) => !toF || (canGo(sid, toF) && Number(x.cls) !== toF);
      const baseTo = base.filter(inTo);
      // 구반을 고르면 새 반 제한이 풀리므로 구반 인원도 같은 범위에서 센다.
      const oldCandidates = wide ? baseTo : Object.entries(placement.students);
      const list = baseTo.filter(e => passes(e)).sort((a, b) => (oldOn && !allView && !q ? a[0].localeCompare(b[0]) : 0) || (wide ? a[1].cls - b[1].cls : 0) || (a[1].no || 99) - (b[1].no || 99) || a[0].localeCompare(b[0]));
      const sm = summary.find(s => s.cls === curTab) || {};
      const cls = review.classes[curTab] || {};
      const flagCount = key => base.filter(([sid]) => (review.students[sid]?.marks?.[key] || []).length).length;
      const missN = base.filter(([sid]) => missSet.has(sid)).length;
      const comboN = comboClusters(curTab).length;
      const ob = placement.classOb?.[curTab] || [];
      const cols = SCREEN_FLAGS.length + (wide ? 6 : 5);
      const total = summary.reduce((t, x) => ({ n: t.n + (x.n || 0), m: t.m + (x.m || 0), f: t.f + (x.f || 0) }), { n: 0, m: 0, f: 0 });
      const counts = new Map(summary.map(s => [s.cls, { miss: 0, blocked: 0 }]));
      let totalMiss = 0;
      for (const [id, student] of Object.entries(placement.students)) {
        const row = counts.get(Number(student.cls));
        if (missSet.has(id)) { row.miss++; totalMiss++; }
        if (courseBad.has(id)) row.blocked++;
      }
      const classRows = [
        { ...total, cls: "all", miss: totalMiss, blocked: courseBad.size, planned: marked.size || null },
        ...summary.map(s => ({ ...s, ...counts.get(s.cls), planned: marked.size ? training.counts[s.cls] || 0 : null })),
      ];
      const goClass = c => { setTab(Number(c)); setFind(""); setOpenSid(""); setMoveSid(""); openClassAlert(Number(c)); };
      const chooseClass = c => {
        if (oldOn) setRowFilter(v => v.filter(k => !/^o\d+$/.test(k)));
        if (c === "all") { setTab("all"); setFind(""); setOpenSid(""); setMoveSid(""); setToFilter(0); }
        else goClass(c);
      };
      const mPct = sm.n ? Math.round((sm.m / sm.n) * 100) : 0;
      const Stat = ({ icon = "", label, n, unit = "", tone = "", hint = "" }) => <div className={`st-row ${tone}`} title={hint}><i className={`ic-${icon}`} /><span>{label}</span><b>{n}<small>{unit}</small></b></div>;
      return <>
        {placement.kind === "program" && !placement.rooms && <div className="kpl-noinfo"><AlertTriangle size={16} /><div><b>수강 확인 정보가 없어요</b><small>이 반편성은 과목·강의실 배정 정보가 들어오기 전에 올린 거예요. {canManage ? "같은 반편성 파일을 '다시 올리기'로 올리고 확인 창에서 '확인'을 누르면 이동 기록은 그대로 두고 원반 과목·수강 불가 과목·이동 불가 반이 표시돼요." : "관리자·부장님이 같은 파일을 다시 올리면 원반 과목·수강 불가 과목·이동 불가 반이 표시돼요."}</small></div>{canManage && <button type="button" data-kdn-bare className="kpl-btn pri" onClick={() => input.current?.click()}><Upload size={14} /> 같은 파일 다시 올리기</button>}</div>}
        <PlacementClassTabs rows={classRows} changed={changedIds.length} onSelect={chooseClass} find={find} onFind={setFind}
          selected={q || oldOn ? null : allView ? "all" : curTab} />
        <div className={`kpl-split2${wide ? " searching" : ""}`} data-folded={!wide && summaryHidden || undefined}>
          {!wide && <aside id={summaryId} className="kpl-side2" aria-label="반 요약">
            <header><b>{nextGrade}학년 {curTab}반</b><span>{sm.n}명</span></header>
            <div className="gender"><span className="m">남 {sm.m}</span><span className="bar"><i style={{ width: `${mPct}%` }} /></span><span className="f">여 {sm.f}</span></div>
            {(() => { const courseN = placement.rooms ? base.filter(([sid]) => courseBad.has(sid)).length : 0; const fixedN = placement.rooms ? base.filter(([sid, x]) => !movableOk(sid).some(c => Number(c) !== Number(x.cls))).length : 0;
              const controls = { filters: rowFilter, onFilter: toggleFilter };
              return <div className="tiles">
                <h6>배정 점검</h6>
                <ClassMetric {...controls} filterKey="miss" label="분리희망 미반영" n={missN} tone={missN ? "bad" : ""} />
                {together.length > 0 && (() => { const n = base.filter(([sid]) => apartSet.has(sid)).length; return <ClassMetric {...controls} filterKey="apart" label="같은 반 희망 떨어짐" n={n} tone="warn" hint="같은 반 희망 학생이 다른 반에 배정된 학생" />; })()}
                <ClassMetric {...controls} filterKey="comboSame" label="조합 우려 같은 반" n={comboN} unit="묶음" tone={comboN ? "bad" : ""} hint="이 반 안에서 조합 우려(지목·조합 그룹)로 이어진 학생들을 한 묶음으로 센 수" />
                {placement.rooms && <ClassMetric {...controls} filterKey="course" label="수강 불가 과목" n={courseN} tone={courseN ? "bad" : ""} hint="옮겨 와서 들을 수 없는 과목이 생긴 학생" />}
                {placement.rooms && <ClassMetric {...controls} filterKey="nomove" label="이동 불가(고정)" n={fixedN} hint="원반 과목·시간표 규칙상 다른 반으로 못 가는 학생" />}
                <ClassMetric {...controls} filterKey="moved" label="받은 학생" dot="in" n={sm.inn || 0} tone="in" hint="초기 엑셀 대비 이 반에 온 학생" />
                <ClassMetric label="보낸 학생" dot="out" n={sm.out || 0} tone="out" hint="초기 엑셀 대비 다른 반에 간 학생" />
                <h6>학생 표시</h6>
                <ClassMetric {...controls} filterKey={TRAINING.key} label={TRAINING.label} dot="info" n={flagCount(TRAINING.key)} tone="info" hint={TRAINING.hint} />
                <ClassMetric {...controls} filterKey="leader" label="리더 후보" dot="good" n={flagCount("leader")} tone="good" hint="선생님들이 리더 후보로 표시한 학생" />
                <ClassMetric {...controls} filterKey="combo" label="조합 우려" dot="warn" n={flagCount("combo")} tone="warn" />
                <ClassMetric {...controls} filterKey="care" label="배려 필요" dot="info" n={flagCount("care")} tone="info" />
                <ClassMetric {...controls} filterKey="guide" label="생활지도 주의" dot="bad" n={flagCount("guide")} tone="bad" />
                <ClassMetric {...controls} filterKey="move" label="이동 희망" dot="mv" n={flagCount("move")} tone="mv" hint="다른 반으로 옮기는 게 좋겠다고 표시한 학생" />
              </div>; })()}
            {placement.kind === "program" && <div className="blk row"><h5>원반 과목</h5>{placement.rooms ? (() => { const o = placement.rooms.ob?.[curTab] || {}; const sems = Object.keys(placement.rooms.letters || {}); return <div className="obs">{sems.map(sem => <span key={sem} className="r"><small>{sem}학기</small>{(o[sem] || []).length ? (o[sem] || []).map(x => <i key={x}>{x}</i>) : <em>없음</em>}</span>)}</div>; })() : ob.length ? <div className="ob">{ob.map(x => <span key={x}>{x}</span>)}</div> : <p className="nil">없음</p>}</div>}
            {placement.rooms && (() => { const bad = base.filter(([sid]) => courseBad.has(sid)); return bad.length > 0 && <div className="blk"><h5>수강 불가 과목 <small>옮겨 온 학생</small></h5><ul className="cbl">{bad.map(([sid]) => <li key={sid}><button type="button" data-kdn-bare onClick={() => { openPanel(sid, "sep"); setMoveSid(""); }}>{nameOf(sid)}</button><span>{courseBad.get(sid).map(i => `${i.n}(${i.sem}학기)`).join(", ")}</span></li>)}</ul></div>; })()}
            {(() => { const on = CLASS_CHECKS.filter(c => (cls.marks?.[c.key] || []).length); return <details className="blk fold"><summary><h5>반 점검</h5>{on.length ? on.map(c => <span key={c.key} className="pill">{c.label}</span>) : <small>체크 없음</small>}</summary>
              <ul className="chk">{CLASS_CHECKS.map(c => { const marks = cls.marks?.[c.key] || []; const mine = marks.some(m => m.byId === me.id); return <li key={c.key}><button type="button" data-kdn-bare className={`${marks.length ? "on" : ""}${mine ? " mine" : ""}`} title={c.hint} onClick={() => toggleMark("classes", curTab, c.key)}><i>{mine ? "✓" : ""}</i><span>{c.label}</span>{marks.length ? <small>{marks.map(m => m.by).join(", ")}</small> : null}</button></li>; })}</ul></details>; })()}
            <details className="blk fold"><summary><h5>반 의견</h5><small>{(cls.memos || []).length ? `${(cls.memos || []).length}개` : "없음"}</small></summary><Memos item={cls} me={me} onAdd={t => addMemo("classes", curTab, t)} onRemove={at => removeMemo("classes", curTab, at)} placeholder="예: 리더 후보가 없어 교환 검토" /></details>
          </aside>}
          <section className="kpl-tbl" ref={listTop}>
            <div className="tools2">
              <div className="kpl-list-count">
                {!wide && <button type="button" data-kdn-bare className="kpl-summary-toggle"
                  aria-controls={summaryId} aria-expanded={!summaryHidden}
                  aria-label={summaryHidden ? "반 요약 펼치기" : "반 요약 접기"}
                  title={summaryHidden ? "반 요약 펼치기" : "반 요약 접기"}
                  onClick={() => setSummaryHidden(v => !v)}>
                  {summaryHidden ? <><PanelLeftOpen size={17}/>반 요약</> : <PanelLeftClose size={17}/>}
                </button>}
                <b role="status">{q ? "전체 반 검색" : oldOn ? "구반 명단" : allView ? "전체 학생" : `${curTab}반 명단`} <span>{list.length}명</span></b>
                {q && <button type="button" data-kdn-bare onClick={() => setFind("")}><X size={14} />검색 지우기</button>}
                {!q && oldOn && <button type="button" data-kdn-bare onClick={() => setRowFilter(v => v.filter(k => !/^o\d+$/.test(k)))}><X size={14} />구반 필터 끄기</button>}
              </div>
              <button type="button" data-kdn-bare className="tb" aria-label="위탁 예정 명단 관리" aria-haspopup="dialog"
                onClick={() => setTrainingOpen(true)}><ClipboardList size={15} />위탁 예정{marked.size > 0 && <em>{marked.size}</em>}</button>
              <button type="button" data-kdn-bare className={`tb${fOpen ? " open" : ""}${picked.length ? " act" : ""}`} onClick={() => setFOpen(v => !v)} aria-expanded={fOpen}>상세 필터{picked.length ? <em>{picked.length}</em> : null}<span className="car">{fOpen ? "▴" : "▾"}</span></button>
              {(!wide || (allView && !q)) && (placement.kind === "program" || Object.values(placement.students).some(x => x.can)) && <label className={`tsel${toF ? " act" : ""}`}><span>{allView ? "옮길 반" : `${curTab}반 →`}</span><select value={toF || 0} onChange={e => { setToFilter(Number(e.target.value)); setOpenSid(""); }}>
                <option value={0}>{allView ? "전체" : "옮길 반 전체"}</option>
                {(allView ? classes : classes.filter(c => c !== curTab)).map(c => { const fb = base.filter(e => passes(e)); const n = allView ? fb.filter(([sid, x]) => Number(x.cls) !== c && canGo(sid, c)).length : fb.filter(([sid]) => canGo(sid, c)).length; return <option key={c} value={c} disabled={!n && toF !== c}>{allView ? `${c}반으로 갈 수 있는 학생 (${n}명)` : `${c}반 (${n}명 가능)`}</option>; })}
              </select></label>}
              {Number(homeroomClass) > 0 && oldClasses.includes(Number(homeroomClass)) && (() => { const k = `o${Number(homeroomClass)}`; const on = rowFilter.includes(k); return <button type="button" data-kdn-bare className={`tb mine${on ? " act" : ""}`} aria-pressed={on} onClick={() => toggleFilter(k)} title="지금 우리 반(구반) 학생을 새 반과 상관없이 모아 봐요">{on ? <Check size={14} /> : <Users size={14} />} 우리 반(구반 {Number(homeroomClass)}반)</button>; })()}
              <button type="button" data-kdn-bare className="tb grp" onClick={() => setGroupEdit({ name: "", memo: "", members: [] })}><Users size={14} /> 조합 그룹</button></div>
            {(picked.length > 0 || !!toF) && <div className="achips">{picked.map(f => <button key={f.key} type="button" data-kdn-bare className={`t-${f.tone}`} onClick={() => toggleFilter(f.key)}>{f.label}<X size={11} /></button>)}{toF ? <button type="button" data-kdn-bare className="t-info" onClick={() => setToFilter(0)}>{allView ? `${toF}반으로 갈 수 있음` : `${curTab}반 → ${toF}반 가능`}<X size={11} /></button> : null}<button type="button" data-kdn-bare className="clr" onClick={() => { setRowFilter([]); setToFilter(0); }}>모두 지우기</button></div>}
            <div className="kpl-context">
            {(() => { const related = (review.groups || []).filter(g => wide || g.members.some(m => Number(placement.students[m]?.cls) === curTab)); return related.length > 0 && <div className="kpl-groups"><small>조합 그룹</small>{related.map(g => { const here = g.members.filter(m => Number(placement.students[m]?.cls) === curTab); return <button key={g.id} type="button" data-kdn-bare className={here.length >= 2 ? "hot" : ""} onClick={() => setGroupEdit({ ...g })} title={g.members.map(m => `${nameOf(m)}(${placement.students[m]?.cls || "?"}반)`).join("\n")}><Users size={13} /><b>{g.name}</b><span>{here.length >= 2 ? `이 반에 ${here.length}명` : `${g.members.length}명`}</span></button>; })}</div>; })()}
            {!wide && (() => { const mv = (placement.moves || []).filter(m => Number(m.from) === curTab || Number(m.to) === curTab).slice().reverse(); return mv.length > 0 && <details className="kpl-mvlog">
              <summary><ArrowLeftRight size={14} /><b>{curTab}반 이동 기록 {mv.length}건</b><small>{inOutText(sm.inn, sm.out) || "초기 엑셀과 같아요(갔다가 돌아온 이동만 있어요)"}</small></summary>
              <ul>{mv.map(m => { const outMe = Number(m.from) === curTab; const a = outMe ? m.sid : m.swap; const b = outMe ? m.swap : m.sid; return <li key={m.id}>
                {m.swap ? <><span className="out">보냄 <b>{nameOf(a)}</b> → {outMe ? m.to : m.from}반</span><span className="ar"><ArrowLeftRight size={13} /></span><span className="in">받음 <b>{nameOf(b)}</b> ← {outMe ? m.to : m.from}반</span><em>맞바꿈</em></>
                  : outMe ? <><span className="out">보냄 <b>{nameOf(m.sid)}</b> → {m.to}반</span><em className="one">옮기기만</em></> : <><span className="in">받음 <b>{nameOf(m.sid)}</b> ← {m.from}반</span><em className="one">옮기기만</em></>}
                <small>{m.by} · {fmt(m.at)}</small></li>; })}</ul>
            </details>; })()}
            </div>
            {fOpen && <div className="kpl-filter multi" role="group" aria-label="학생 필터">
              <div className="fhd"><small>같은 줄은 하나라도, 다른 줄끼리는 모두 맞는 학생</small></div>
              {FGROUPS.map(([g, gl]) => <div key={g} className="frow"><small>{gl}</small>{FILTERS.filter(f => f.group === g).map(f => { const on = rowFilter.includes(f.key); const n = (g === "old" ? oldCandidates : baseTo).filter(e => passes(e, g) && f.test(e)).length; return <button key={f.key} type="button" data-kdn-bare aria-pressed={on} disabled={!n && !on} className={`t-${f.tone}${on ? " on" : ""}`} onClick={() => toggleFilter(f.key)}>{on && <Check size={12} />}{f.label} <b>{n}</b></button>; })}</div>)}
            </div>}
            {fOpen && wide && activeF && <div className="kpl-dist" aria-label="반별 인원"><small>반별</small>{classes.map(c => { const n = list.filter(([, x]) => Number(x.cls) === c).length; return <button key={c} type="button" data-kdn-bare className={n ? "has" : ""} onClick={() => chooseClass(c)} title={`${c}반 명단으로`}>{c}반 <b>{n}</b></button>; })}</div>}
            <div className="scroll"><table className="kpl-grid">
              <thead><tr>{wide && <th className="c">새 반</th>}<th className="c">구반·번호</th><th>이름</th><th className="c">분리희망</th>{SCREEN_FLAGS.map(f => <th key={f.key} className={`c fh t-${f.tone}`} title={f.hint}>{f.label}<small>{list.filter(([sid]) => (review.students[sid]?.marks?.[f.key] || []).length).length}</small></th>)}<th className="c">메모</th><th className="c">이동</th></tr></thead>
              <tbody>{list.map(([sid, s]) => { const item = review.students[sid] || {}; const memoN = (item.memos || []).length; const r = resultOf(sid); const moved = Number(s.cls) !== Number(s.orig); const targets = movableOk(sid); const g = genderOf(sid); const cs = combosOf(sid); const same = comboSame(sid); return <React.Fragment key={sid}>
                <tr className={`${missSet.has(sid) ? "miss" : ""}${moved ? " moved" : ""}${courseBad.has(sid) ? " nocourse" : ""}${moveSid === sid || openSid === sid ? " active" : ""}`}>
                  {wide && <td className="c"><button type="button" data-kdn-bare className="go-cls" onClick={() => goClass(s.cls)} title={`${s.cls}반 명단으로`}>{s.cls}반</button></td>}
                  <td className="c no">{oldLabel(sid)}</td>
                  <td className="nm"><div className="nl"><button type="button" data-kdn-bare className={`nmb${openSid === sid && openKind === "sep" ? " on" : ""}`} onClick={() => { openPanel(sid, "sep"); setMoveSid(""); }} title="눌러서 분리희망·조합 상대 보기">{s.name || roster[sid]?.name || sid}</button>{g && <i className={`g ${/남/.test(g) ? "m" : "f"}`}>{g}</i>}{marked.has(sid) && <span className="kpl-training-tag">위탁 예정</span>}</div>{(() => { const fixed = canMove && !targets.length; const ap = apartSet.has(sid); return (courseBad.has(sid) || moved || moveInfo.has(sid) || fixed || setNo[sid]) && <div className="tags">{setNo[sid] ? <span className={`tset${ap ? " apart" : ""}`} style={{ "--sc": ["#22c55e", "#06b6d4", "#a855f7", "#f59e0b", "#ec4899", "#3b82f6"][(setNo[sid] - 1) % 6] }} title={`같은 반 희망: ${togetherOf(sid).map(t => `${nameOf(t.other)}(${placement.students[t.other]?.cls || "?"}반)`).join(", ")}`}><i className="dot" />🔗 세트 {setNo[sid]}{ap ? " · 떨어짐" : ""}</span> : null}{fixed && <span className="fixed" title="원반 과목·시간표 규칙상 옮길 수 있는 다른 반이 없어요">🔒 {s.cls}반 고정</span>}{courseBad.has(sid) && <button type="button" data-kdn-bare className="cbad" onClick={() => { openPanel(sid, "sep"); setMoveSid(""); }} title={courseBad.get(sid).map(courseIssueText).join("\n")}><AlertTriangle size={11} /> 수강 불가 {courseBad.get(sid).length}</button>}{(() => { const mi = moveInfo.get(sid); if (!moved && !mi) return null;
                    if (!moved) { const pth = pathOf(sid); return <span className="mvbadge back" title={`이동 기록: ${pth.map(c => `${c}반`).join(" → ")}`}><RotateCcw size={11} />{pth.slice(1, -1).map(c => `${c}반`).join("·")} 다녀옴 · 초기 반</span>; } const from = mi && Number(mi.to) === Number(s.cls) ? mi.from : s.orig;
                    return <span className={`mvbadge${mi?.partner ? " sw" : ""}`} title={mi ? `${mi.from}반 → ${mi.to}반${mi.partner ? ` · 맞바꾼 학생: ${nameOf(mi.partner)}` : ""} · ${mi.by || ""} ${fmt(mi.at)}` : ""}><ArrowLeftRight size={11} />{from}반에서 옴{mi?.partner ? <> · 맞바꾼 학생 <b>{nameOf(mi.partner)}</b></> : ""}</span>; })()}</div>; })()}</td>
                  <td className="c">{r ? <button type="button" data-kdn-bare className={`st ${STATUS[r.status].tone}`} onClick={() => { openPanel(sid, "sep"); setMoveSid(""); }} title={r.items.map(i => `${nameOf(i.other)}(${i.level}) ${STATUS[i.status].label}`).join("\n")}>{r.status === "same" ? "미반영" : r.status === "ok" ? "반영" : "확인"} {r.items.length}</button> : <span className="dash">-</span>}</td>
                  {SCREEN_FLAGS.map(f => { const marks = item.marks?.[f.key] || []; const mine = marks.some(m => m.byId === me.id); const isCombo = f.key === "combo";
                    if (f === TRAINING) return <td key={f.key} className="c fc">
                      <button type="button" data-kdn-bare aria-pressed={!!marks.length} aria-label={nameOf(sid) + " 위탁 예정"}
                        className={`ck t-info${marks.length ? " on" : ""}${mine ? " mine" : ""}`}
                        title={marks.length ? "위탁 예정 · " + marks.map(m => m.by).join(", ") + (mine ? " · 눌러서 해제" : " · 표시한 교사만 해제 가능") : "위탁 예정 표시"}
                        disabled={trainingSaving || (!!marks.length && !mine)}
                        onClick={() => saveTraining([sid], !marks.length)}>{marks.length ? "✓" : ""}</button>
                    </td>;
                    return <td key={f.key} className="c fc">
                    <button type="button" data-kdn-bare aria-pressed={mine} aria-label={`${s.name || nameOf(sid)} ${f.label}`} className={`ck t-${f.tone}${marks.length ? " on" : ""}${mine ? " mine" : ""}`} title={`${f.label}: ${f.hint}${marks.length ? `\n표시: ${marks.map(m => m.by).join(", ")}` : "\n눌러서 표시"}`} onClick={() => { toggleMark("students", sid, f.key); if (isCombo && !mine) { openPanel(sid, "combo", false); setMoveSid(""); } }}>{marks.length ? (marks.length > 1 ? marks.length : "✓") : ""}</button>
                    {isCombo && groupsOf(sid).length > 0 && <span className={`gtag${groupsOf(sid).some(g => g.members.some(m => m !== sid && Number(placement.students[m]?.cls) === Number(s.cls))) ? " hot" : ""}`} title={groupsOf(sid).map(g => g.name).join(", ")}>그룹</span>}
                    {isCombo && (marks.length > 0 || cs.length > 0) && <button type="button" data-kdn-bare className={`cmb${same.length ? " hot" : ""}`} onClick={() => { openPanel(sid, "combo"); setMoveSid(""); }} title={cs.length ? cs.map(c => `${nameOf(c.other)}(${placement.students[c.other]?.cls || "?"}반)`).join("\n") : "상대 학생 지정"}>{cs.length ? `상대 ${cs.length}${same.length ? " · 같은 반" : ""}` : "상대 지정"}</button>}
                  </td>; })}
                  <td className="c"><button type="button" data-kdn-bare className={`ic${memoN ? " has" : ""}${openSid === sid && openKind === "memo" ? " on" : ""}`} onClick={() => { openPanel(sid, "memo"); setMoveSid(""); }} title="메모"><MessageSquare size={14} />{memoN ? <small>{memoN}</small> : null}</button></td>
                  <td className="c">{canMove && <button type="button" data-kdn-bare className={`mvb${moveSid === sid ? " on" : ""}`}
                    title={targets.length ? `갈 수 있는 반: ${targets.join(", ")}반` : "원반 과목·시간표 규칙상 갈 수 있는 다른 반이 없어요"}
                    onClick={() => { setMoveSid(v => (v === sid ? "" : sid)); setMoveTo(toF && targets.includes(toF) ? toF : 0); setOpenSid(""); }}>
                    {!targets.length ? <><AlertTriangle size={13} /> 사유</> : <><ArrowLeftRight size={13} /> 이동</>}
                  </button>}{canMove && moved && <button type="button" data-kdn-bare className="rst" onClick={() => restoreOrig(sid)} title={`원래 배정 반(${s.orig}반)으로 되돌리기`}><RotateCcw size={12} /> {s.orig}반으로</button>}</td>
                </tr>
                {openSid === sid && openKind === "sep" && <tr className="sub"><td colSpan={cols}><div className="panel2 sepp">
                  <div className="ph"><b>{s.name || nameOf(sid)}</b><small>{oldLabel(sid)} · 지금 {s.cls}반</small><button type="button" data-kdn-bare className="x" onClick={() => setOpenSid("")} aria-label="닫기"><X size={14} /></button></div>
                  <div className="sec"><h6>분리희망 <small>{r ? `${r.items.length}명 · 같은 반이면 빨강` : ""}</small></h6>
                    {r ? <table className="sept"><thead><tr><th>학생</th><th className="c">구반-번호</th><th className="c">지금 반</th><th className="c">정도</th><th className="c">결과</th><th>사유</th></tr></thead><tbody>
                      {r.items.map(i => { const oc = placement.students[i.other]?.cls; return <tr key={i.other} className={i.status}><td><b>{nameOf(i.other)}</b></td><td className="c">{oldLabel(i.other)}</td><td className="c"><button type="button" data-kdn-bare className="go-cls" onClick={() => { setTab(Number(oc)); setFind(""); setOpenSid(""); }} title={`${oc}반 명단으로`}>{oc || "?"}반</button></td><td className="c"><span className="lv">{i.level}</span></td><td className="c"><span className={`st ${STATUS[i.status].tone}`}>{STATUS[i.status].label}</span></td><td className="rs">{(i.reasons || []).join(", ") || <span className="dash">-</span>}</td></tr>; })}
                    </tbody></table> : <p className="kpl-nil">이 학생은 분리희망이 없어요.</p>}</div>
                  {placement.rooms && moved && (() => { const k = cc(sid, s.cls); if (!k) return null; return <div className="sec"><h6>수강 확인 <small>{s.orig}반 → {s.cls}반</small></h6>
                    {k.issues.length ? <div className="cissue">{k.issues.map((i, n) => <span key={n}><AlertTriangle size={12} /> 수강 불가: {courseIssueText(i)}</span>)}</div> : <p className="kpl-nil">{s.cls}반에서 모든 과목을 들을 수 있어요.</p>}</div>; })()}
                  {togetherOf(sid).length > 0 && <div className="sec"><h6>같은 반 희망 <small>분리와 반대 · 같은 반이면 초록</small></h6><div className="chips">{togetherOf(sid).map(t => { const oc = placement.students[t.other]?.cls; const ok = Number(oc) === Number(s.cls); return <span key={t.other} className={ok ? "tok" : "hot"}>{nameOf(t.other)} · {oc || "?"}반 {ok ? "✓ 같은 반" : "떨어짐"}{t.reasons.length ? ` · ${t.reasons.join(", ")}` : ""}</span>; })}</div></div>}
                  {(cs.length > 0 || groupsOf(sid).length > 0) && <div className="sec"><h6>조합 우려</h6><div className="chips">{cs.map(c => { const oc = placement.students[c.other]?.cls; return <span key={c.other} className={Number(oc) === Number(s.cls) ? "hot" : ""}>{nameOf(c.other)} · {oc || "?"}반</span>; })}{groupsOf(sid).map(g => <span key={g.id} className="grp"><Users size={12} /> 그룹 {g.name}</span>)}</div></div>}
                  {canMove && targets.length > 0 && <div className="act"><button type="button" data-kdn-bare className="mvb" onClick={() => { setMoveSid(sid); setMoveTo(toF && targets.includes(toF) ? toF : 0); setOpenSid(""); }}><ArrowLeftRight size={13} /> 이 학생 옮기기</button>{moved && <button type="button" data-kdn-bare className="mvb rst2" onClick={() => restoreOrig(sid)}><RotateCcw size={13} /> 원래 반({s.orig}반)으로</button>}</div>}
                </div></td></tr>}
                {openSid === sid && openKind === "memo" && <tr className="sub"><td colSpan={cols}><div className="panel2 memo">
                  <div className="ph"><b>메모</b><small>{(item.memos || []).length ? `${(item.memos || []).length}개` : "아직 없어요"}</small>
                    {cs.length > 0 && <button type="button" data-kdn-bare className={`cmb${same.length ? " hot" : ""}`} onClick={() => openPanel(sid, "combo", false)} title={cs.map(c => `${nameOf(c.other)}(${placement.students[c.other]?.cls || "?"}반)`).join("\n")}>조합 상대 {cs.length}{same.length ? " · 같은 반" : ""}</button>}</div>
                  <Memos item={item} me={me} onAdd={t => addMemo("students", sid, t)} onRemove={at => removeMemo("students", sid, at)} placeholder={`${s.name || ""} 학생에 대한 의견`} />
                </div></td></tr>}
                {openSid === sid && openKind === "combo" && <tr className="sub"><td colSpan={cols}><div className="panel2">
                  <ComboPicker sid={sid} placement={placement} combos={cs} mine={(item.combos || []).filter(c => c.byId === me.id).map(c => c.with)} theirsMine={cs.map(c => c.other).filter(o => (review.students[o]?.combos || []).some(c => c.with === sid && c.byId === me.id))} nameOf={nameOf} onAdd={o => addCombo(sid, o)} onRemove={o => removeCombo(sid, o)} />
                </div></td></tr>}
                {moveSid === sid && <tr className="sub"><td colSpan={cols}><MovePanel training={training} course={placement.rooms ? cc : null} setMates={setNo[sid] ? Object.keys(setNo).filter(id => id !== sid && setNo[id] === setNo[sid] && Number(placement.students[id]?.cls) === Number(s.cls)) : []} setNum={setNo[sid] || 0} canGoTo={(id, c) => movableOk(id).includes(Number(c))} placement={placement} sid={sid} to={moveTo} setTo={setMoveTo} summary={summary} nameOf={nameOf} genderOf={genderOf} missSet={missSet} pairs={[...checked, ...comboPairs]} flagsOf={x => SCREEN_FLAGS.filter(f => (review.students[x]?.marks?.[f.key] || []).length)} onMove={doMove} onClose={() => setMoveSid("")} /></td></tr>}
              </React.Fragment>; })}</tbody>
            </table></div>
            {!list.length && <p className="kpl-nil">{toF ? (allView ? `${toF}반으로 옮길 수 있는 학생이 없어요.` : `${curTab}반에서 ${toF}반으로 옮길 수 있는 학생이 없어요.`) : activeF ? "고른 필터에 맞는 학생이 없어요."  : "찾는 학생이 없어요."}</p>}
          </section>
        </div>
      </>;
    })()}
    {curView === "stats" && (() => {
      // 반별 현황 그래프: 지표마다 반 10개 막대 + 평균선, 평균보다 크게 몰린 반(3명 이상, 평균의 1.6배 이상)은 진하게
      const ids = c => Object.entries(placement.students).filter(([, x]) => Number(x.cls) === c).map(([id]) => id);
      const byCls = Object.fromEntries(classes.map(c => [c, ids(c)]));
      const marked = (c, key) => byCls[c].filter(id => (review.students[id]?.marks?.[key] || []).length).length;
      const COLORS = { good: "#16a34a", warn: "#d97706", info: "#2563eb", bad: "#dc2626", mv: "#7c3aed" };
      const metrics = [
        ...SCREEN_FLAGS.map(f => ({ key: f.key, label: f.label, color: COLORS[f.tone] || "#475569", unit: "명", val: c => marked(c, f.key), filter: f.key, low: f.key === "leader" })),
        { key: "miss", label: "분리희망 미반영", color: "#dc2626", unit: "명", val: c => byCls[c].filter(id => missSet.has(id)).length, filter: "miss", alert: true },
        ...(together.length ? [{ key: "apart", label: "같은 반 희망 떨어짐", color: "#16a34a", unit: "명", val: c => byCls[c].filter(id => apartSet.has(id)).length, filter: "apart", alert: true }] : []),
        { key: "comboSame", label: "조합 우려 같은 반", color: "#d97706", unit: "묶음", val: c => comboClusters(c).length, filter: "comboSame", alert: true },
        ...(placement.rooms ? [{ key: "course", label: "수강 불가 과목", color: "#dc2626", unit: "명", val: c => byCls[c].filter(id => courseBad.has(id)).length, filter: "course", alert: true }] : []),
      ];
      const go = (c, f) => { setView("roster"); setTab(c); setFind(""); setToFilter(0); if (f) setRowFilter([f]); revealRoster(); };
      return <div className="kpl-stv">
        
        <section className="gcard wide ov"><header><b>반별 한눈에</b><small>진한 칸 = 다른 반보다 몰림 · 숫자를 누르면 그 반 명단을 그 조건으로 열어요</small></header>
          <div className="hscroll"><table className="ovt"><thead>
            <tr className="grp"><th colSpan={3} className="g0">기본</th><th colSpan={SCREEN_FLAGS.length} className="g1">학생 표시</th><th colSpan={metrics.length - SCREEN_FLAGS.length} className="g2">배정 점검</th><th className="g3">이동</th></tr>
            <tr><th className="cl">반</th><th className="nn">인원</th><th className="gd">남 · 여</th>
            {metrics.map((m, mi) => { const vals = classes.map(c => m.val(c)); const tot = vals.reduce((a, b) => a + b, 0); return <th key={m.key} className={mi === 0 || mi === SCREEN_FLAGS.length ? "gs" : ""} style={{ "--c": m.color }}><span className="hd"><i className="sw" />{m.label}</span><small>{tot ? `합 ${tot}` : "없음"}</small></th>; })}
            <th className="io gs">받음 · 보냄</th></tr></thead>
            <tbody>{summary.map(x => <tr key={x.cls}>
              <th className="cl"><button type="button" data-kdn-bare onClick={() => go(x.cls)}>{x.cls}반</button></th>
              <td className="nn">{x.n}</td>
              <td className="gd"><b className="m">남 {x.m}</b><b className="f">여 {x.f}</b></td>
              {metrics.map((m, mi) => { const vals = classes.map(c => m.val(c)); const v = m.val(x.cls); const max = Math.max(1, ...vals); const avg = vals.reduce((a, b) => a + b, 0) / Math.max(1, vals.length); const hot = m.low ? v === 0 : (m.alert ? v > 0 : v >= 3 && v >= avg * 1.6);
                return <td key={m.key} className={mi === 0 || mi === SCREEN_FLAGS.length ? "gs" : ""} style={{ "--c": m.color }}>{v || (m.low && !v) ? <button type="button" data-kdn-bare className={`cv${hot ? " hot" : ""}${m.low && !v ? " none" : ""}`} onClick={() => go(x.cls, m.filter)} title={`${x.cls}반 ${m.label} ${v}${m.unit} (가장 많은 반 ${max})`}>{m.low && !v ? "없음" : v}</button> : <span className="z">–</span>}</td>; })}
              <td className="io gs">{x.inn ? <i className="in">+{x.inn}</i> : null}{x.out ? <i className="out">−{x.out}</i> : null}{!x.inn && !x.out ? <span className="z">–</span> : null}</td>
            </tr>)}</tbody></table></div></section>
        <details className="morecharts"><summary>지표별 그래프 펼치기</summary>
        <div className="grid">{metrics.filter(m => classes.some(c => m.val(c))).map(m => { const vals = classes.map(c => m.val(c)); const total = vals.reduce((a, b) => a + b, 0); const avg = total / Math.max(1, classes.length); const max = Math.max(1, ...vals, Math.ceil(avg));
          const hot = v => (m.low ? v === 0 : v >= 3 && v >= avg * 1.6) || (m.alert && v > 0);
          return <section key={m.key} className={`gcard${m.low ? " low" : ""}`} style={{ "--c": m.color }}><header><i className="sw" /><b>{m.label}</b><small>합계 {total}{m.unit} · 평균 {avg.toFixed(1)}</small></header>
            <div className="chart"><span className="avg" style={{ bottom: `${(avg / max) * 100}%` }} title={`평균 ${avg.toFixed(1)}`} />
              {classes.map((c, k) => { const v = vals[k]; return <button key={c} type="button" data-kdn-bare className={`col${hot(v) ? " hot" : ""}${v ? "" : " zero"}`} onClick={() => go(c, m.filter)} title={`${c}반 ${m.label} ${v}${m.unit}${hot(v) ? (m.low ? " · 없음" : " · 몰림") : ""}`}><span className="v">{m.low && !v ? "없음" : v}</span><span className="b" style={{ height: `${(v / max) * 100}%` }} /></button>; })}
              {!total && <span className="allzero">모든 반 0{m.unit}</span>}
            </div>
            <div className="xs">{classes.map(c => <span key={c}>{c}반</span>)}</div>
          </section>; })}</div>
        </details>
      </div>; })()}
    {curView === "tt" && placement.rooms && (() => {
      const sel = ttCheck.find(x => x.cls === ttSel) || ttCheck.find(x => x.bad) || ttCheck[0];
      const badIds = x => Array.from(new Set(x.sems.flatMap(t => t.bad.map(b => b.id))));
      return <div className="kpl-ttv">
        <div className="note"><b>반별 시간표 검증</b><small>반마다 공통 과목 5개 + 그룹 과목({groupRange})으로 시간표를 짤 수 있는지 봐요. 반 학생 모두가 그룹마다 한 과목씩 들을 수 있으면 ✓예요(이동 반영).</small></div>
        <div className="ctiles">{ttCheck.map(x => <button key={x.cls} type="button" data-kdn-bare className={`${x.bad ? "bad" : "ok"}${sel?.cls === x.cls ? " on" : ""}`} onClick={() => setTtSel(x.cls)}>
          <span className="top"><b>{x.cls}반</b><span className="st">{x.bad ? `문제 ${badIds(x).length}` : "가능"}</span></span><span className="sems">{x.sems.map(t => <i key={t.sem} className={t.bad.length ? "no" : "ok"} title={`${t.sem}학기 ${t.bad.length ? `문제 ${t.bad.length}명` : "가능"}`}>{t.sem}학기</i>)}</span></button>)}</div>
        {sel && <section className={`card${sel.bad ? " bad" : ""}`}>
          <header><b>{sel.cls}반</b><span>{sel.n}명</span>{sel.bad ? <em className="no">문제 학생 {badIds(sel).length}명</em> : <em className="ok">시간표 가능</em>}<button type="button" data-kdn-bare className="go" onClick={() => { setView("roster"); setTab(sel.cls); setFind(""); }}>명단 보기</button></header>
          {sel.sems.map(t => <div key={t.sem} className="sem">
            <div className="semh"><b>{t.sem}학기</b><span className="cm"><small>공통</small>{t.common.map(n => <i key={n}>{n}</i>)}</span></div>
            <div className="grid" style={{ "--n": t.letters.length }}>{t.letters.map(l => <div key={l} className={`g${t.blocked.includes(l) ? " ob" : ""}${!t.blocked.includes(l) && !t.slot[l].size ? " empty" : ""}`}>
              <div className="gl">{l}그룹{t.blocked.includes(l) && <small>원반</small>}</div>
              {t.blocked.includes(l) ? <div className="obn">{t.obc.join(", ") || "원반 수업"}<small>반 전체</small></div>
                : t.slot[l].size ? Array.from(t.slot[l]).sort((a, b) => b[1] - a[1]).map(([n, k]) => <div key={n} className="sub"><span>{n}</span><i>{k}</i></div>) : <div className="none">수업 없음</div>}
            </div>)}</div>
            {t.bad.length > 0 && <ul className="bad">{t.bad.map(b => <li key={b.id}><b>{nameOf(b.id)}</b> <small>{oldLabel(b.id)}</small> {b.why.map((w, k) => <em key={k}>{w}</em>)}</li>)}</ul>}
          </div>)}
        </section>}
        <p className="kpl-nil">{placement.rooms.common ? "공통 과목은 반편성 파일의 시수배당표에서 반마다 읽었어요." : `공통 과목은 교육과정 편성표 기준이에요(음악·미술 감상과 비평은 1~${Math.ceil(classes.length / 2)}반과 ${Math.ceil(classes.length / 2) + 1}~${classes[classes.length - 1]}반이 학기마다 엇갈려요).`} 그룹 칸 숫자는 그 반에서 그 과목을 듣는 학생 수예요.</p>
      </div>; })()}
    {curView === "check" && <>
      {together.length > 0 && <section className="kpl-tg"><header><b>같은 반 희망</b><small>{together.length}쌍 · 떨어짐 {together.filter(p => p.apart).length}쌍</small></header>
        <table className="kpl-pairs"><thead><tr><th>학생</th><th>학생</th><th className="c">결과</th><th>사유</th></tr></thead><tbody>{together.slice().sort((x, y) => y.apart - x.apart).map(p => <tr key={`${p.a}|${p.b}`} className={p.apart ? "bad" : ""}><td><b>{nameOf(p.a)}</b> <small>{oldLabel(p.a)} → {p.ca || "?"}반</small></td><td><b>{nameOf(p.b)}</b> <small>{oldLabel(p.b)} → {p.cb || "?"}반</small></td><td className="c">{p.apart ? <span className="st bad">떨어짐</span> : <span className="st good">같은 반</span>}</td><td><small>{p.reasons.join(", ") || "-"}</small></td></tr>)}</tbody></table></section>}
      <div className="kpl-sum">
        <div><small>분리희망 쌍</small><b>{checked.length}</b></div>
        <div className="good"><small>반영 (다른 반)</small><b>{count("ok")}</b></div>
        <div className="bad"><small>미반영 (같은 반)</small><b>{count("same")}</b></div>
        <div className="mute"><small>확인 필요</small><b>{count("unknown")}</b></div>
      </div>
      {mustMiss > 0 && <p className="kpl-alert"><AlertTriangle size={16} /> '반드시 분리' 쌍 {mustMiss}개가 같은 반이에요. 반별 명단에서 '이동'으로 옮겨 주세요.</p>}
      <div className="kpl-bar">
        <div className="chips">{[["", "전체", checked.length], ["same", "미반영", count("same")], ["unknown", "확인 필요", count("unknown")], ["ok", "반영", count("ok")]].map(([k, l, n]) => <button key={k} type="button" data-kdn-bare className={`${k || "all"}${filter === k ? " on" : ""}`} onClick={() => setFilter(k)}>{l} <small>{n}</small></button>)}</div>
        <div className="seg"><button type="button" data-kdn-bare className={by === "student" ? "on" : ""} onClick={() => setBy("student")}>학생별</button><button type="button" data-kdn-bare className={by === "pair" ? "on" : ""} onClick={() => setBy("pair")}>쌍별</button></div>
      </div>
      {by === "student" ? <div className="kpl-students">{results.filter(s => !filter || s.status === filter).sort((a, b) => ORDER.indexOf(a.status) - ORDER.indexOf(b.status) || a.sid.localeCompare(b.sid)).map(s => { const st = STATUS[s.status]; return <article key={s.sid} className={`t-${st.tone}`}>
          <header><b>{nameOf(s.sid)}</b><small>{oldLabel(s.sid)}</small><span className="to">{s.cls ? `→ ${s.cls}반` : "→ 결과 없음"}</span><span className={`st ${st.tone}`}><st.Icon size={13} /> {s.status === "same" ? "미반영 있음" : s.status === "ok" ? "모두 반영" : "확인 필요"}</span>
            {canMove && s.cls && s.status === "same" && <button type="button" data-kdn-bare className="go" onClick={() => { setView("roster"); setTab(s.cls); setFind(""); setMoveSid(s.sid); setMoveTo(0); }}>옮기러 가기 <ArrowRight size={12} /></button>}</header>
          <ul>{[...s.items].sort((a, b) => ORDER.indexOf(a.status) - ORDER.indexOf(b.status)).map(i => <li key={i.other} className={i.status}><span className={`lv t-${LEVEL_INFO[i.level]?.tone || "low"}`}>{i.level}</span><b>{nameOf(i.other)}</b><small>{oldLabel(i.other)}{i.otherCls ? ` → ${i.otherCls}반` : ""}</small><em>{STATUS[i.status].label}</em></li>)}</ul>
        </article>; })}</div>
        : <ReviewScroll><table className="kpl-pairs"><thead><tr><th>분리 등급</th><th>학생</th><th>학생</th><th>결과</th></tr></thead><tbody>{checked.filter(p => !filter || p.status === filter).sort((a, b) => ORDER.indexOf(a.status) - ORDER.indexOf(b.status)).map(p => <tr key={`${p.a}|${p.b}`} className={p.status}>
          <td><span className={`lv t-${LEVEL_INFO[p.level]?.tone || "low"}`}>{p.level}</span></td>
          <td><b>{nameOf(p.a)}</b> <small>{oldLabel(p.a)} → {p.ca ? `${p.ca}반` : "?"}</small></td>
          <td><b>{nameOf(p.b)}</b> <small>{oldLabel(p.b)} → {p.cb ? `${p.cb}반` : "?"}</small></td>
          <td><span className={`st ${STATUS[p.status].tone}`}>{STATUS[p.status].label}</span></td></tr>)}</tbody></table></ReviewScroll>}
      {!checked.length && <p className="kpl-nil">입력된 분리희망이 없어요. ‘분리희망 입력’ 탭에서 입력해요.</p>}
    </>}

    {curView === "moves" && <>
      <div className="kpl-sum">
        <div className={changedIds.length ? "chg" : ""}><small>초기 엑셀과 달라진 학생</small><b>{changedIds.length}</b></div>
        <div><small>이동 기록</small><b>{placement.moves.length}</b></div>
        <div className={count("same") ? "bad" : "good"}><small>분리 미반영</small><b>{count("same")}</b></div>
        <div><small>반 인원</small><b className="sm">{Math.min(...summary.map(s => s.n))}~{Math.max(...summary.map(s => s.n))}명</b></div>
      </div>
      <ReviewScroll split>
      <ReviewScroll><table className="kpl-pairs kpl-csum"><thead><tr><th>반</th><th>처음</th><th>지금</th><th>남</th><th>여</th><th>받은 학생</th><th>보낸 학생</th><th>분리 미반영</th><th>원반 과목</th></tr></thead><tbody>{summary.map(s => { const miss = Object.entries(placement.students).filter(([id, x]) => x.cls === s.cls && missSet.has(id)).length; return <tr key={s.cls}>
        <td className="c"><button type="button" data-kdn-bare className="lnk" onClick={() => { setView("roster"); setTab(s.cls); setFind(""); }}>{s.cls}반</button></td><td className="c">{s.orig}</td><td className={`c${s.n !== s.orig ? " chg" : ""}`}><b>{s.n}</b>{s.n !== s.orig ? <small> ({s.n > s.orig ? "+" : ""}{s.n - s.orig})</small> : null}</td><td className="c">{s.m}</td><td className="c">{s.f}</td><td className="c">{s.inn || ""}</td><td className="c">{s.out || ""}</td><td className="c">{miss ? <span className="st bad">{miss}</span> : ""}</td><td className="ob">{(placement.classOb?.[s.cls] || []).join(", ")}</td></tr>; })}</tbody></table></ReviewScroll>
      <div className="kpl-diff">
        <div className="hd"><h4 className="kpl-h">초기 엑셀과 달라진 학생 <small>{changedIds.length}명 · 처음 올린 엑셀의 반과 지금 반이 다른 학생</small></h4>{canManage && changedIds.length > 0 && <button type="button" data-kdn-bare className="reset" onClick={resetAll}><RotateCcw size={13} /> 모두 초기 엑셀대로</button>}</div>
        {changedIds.length ? <ReviewScroll><table className="kpl-pairs kpl-dtbl"><thead><tr><th>학생</th><th className="c">구반-번호</th><th className="c">초기 반</th><th className="c">지금 반</th><th>거쳐 간 반</th>{placement.rooms && <th>수강 확인</th>}<th className="c">되돌리기</th></tr></thead><tbody>
          {changedIds.sort((a, b) => Number(placement.students[a].orig) - Number(placement.students[b].orig) || a.localeCompare(b)).map(id => { const x = placement.students[id]; return <tr key={id}>
            <td><b>{nameOf(id)}</b></td><td className="c">{oldLabel(id)}</td><td className="c"><b>{x.orig}반</b></td><td className="c"><button type="button" data-kdn-bare className="lnk" onClick={() => { setView("roster"); setTab(Number(x.cls)); setFind(""); }}>{x.cls}반</button></td>
            <td className="path">{pathOf(id).map((c, i) => <React.Fragment key={i}>{i > 0 && <span className="ar">→</span>}<span className={i === 0 ? "o" : ""}>{c}반</span></React.Fragment>)}</td>
            {placement.rooms && <td className="ck2">{courseBad.has(id) ? courseBad.get(id).map((i, n) => <em key={n}>{courseIssueText(i)}</em>) : <span className="ok">문제없음</span>}</td>}
            <td className="c">{canMove && <button type="button" data-kdn-bare className="undo" onClick={() => restoreOrig(id)}><RotateCcw size={13} /> {x.orig}반으로</button>}</td></tr>; })}
        </tbody></table></ReviewScroll> : <p className="kpl-nil">모든 학생이 초기 엑셀의 반에 있어요.</p>}
      </div>
      </ReviewScroll>
      <h4 className="kpl-h">이동 기록 <small>시간 순서대로 쌓인 기록 · 되돌리기는 그 학생의 마지막 이동만</small></h4>
      {placement.moves.length ? <ReviewScroll><table className="kpl-pairs kpl-mvt"><thead><tr><th>시각</th><th>학생</th><th>옮김</th><th>맞바꾼 학생</th><th>옮긴 사람</th><th /></tr></thead><tbody>{[...placement.moves].reverse().map(m => <tr key={m.id}>
        <td className="c">{fmt(m.at)}</td><td><b>{nameOf(m.sid)}</b> <small>{oldLabel(m.sid)}</small></td><td className="c"><b>{m.from}반 → {m.to}반</b></td><td>{m.swap ? <><b>{nameOf(m.swap)}</b> <small>{m.to}반 → {m.from}반</small></> : <small>-</small>}</td><td className="c">{m.by}</td>
        <td className="c">{(canManage || m.by === me.name) && (undoOk(m) ? <button type="button" data-kdn-bare className="undo" onClick={() => window.confirm("이 이동을 되돌릴까요?") && doUndo(m.id)}><RotateCcw size={13} /> 되돌리기</button> : <small className="nou" title="이 학생이 이후에 또 옮겨져서 이 기록만 되돌릴 수 없어요. 위 '초기 엑셀과 달라진 학생'에서 되돌려 주세요.">이후 이동 있음</small>)}</td></tr>)}</tbody></table></ReviewScroll> : <p className="kpl-nil">아직 옮긴 학생이 없어요. 반별 명단에서 '이동'으로 옮겨요.</p>}
    </>}
  </div>;
}

function ReviewScroll({ split = false, children }) {
  if (getUiMode() !== "light-new") return children;
  return <div className={split ? "ln-move-summary" : "ln-move-table"}>{children}</div>;
}

// 반편성 파일 비교: 다시 올린 파일과 이전 버전 사이에 무엇이 반영됐는지
// 학적 변동: 자퇴·유예·전출 학생을 반편성 명단·분리희망에서 빼고(숨김), 언제든 되돌려요.
function EnrollPanel({ roster = {}, placement = null, entries = {}, canManage = false, onAdd, onRestore }) {
  const [q, setQ] = React.useState("");
  const [pick, setPick] = React.useState("");
  const [kind, setKind] = React.useState(ENROLL_KINDS[0]);
  const [note, setNote] = React.useState("");
  const pool = React.useMemo(() => { const out = {}; Object.entries(roster || {}).forEach(([sid, s]) => { out[sid] = { name: s?.name || "", cls: s?.class, no: s?.number }; }); Object.entries(placement?.students || {}).forEach(([sid, s]) => { if (!out[sid]) out[sid] = { name: s?.name || "", cls: Number(String(sid).slice(1, 3)), no: Number(String(sid).slice(3, 5)) }; }); return out; }, [roster, placement]);
  const term = q.trim();
  const hits = term ? Object.entries(pool).filter(([sid, s]) => !entries[sid] && (sid.includes(term) || String(s.name).includes(term) || `${s.cls}-${s.no}` === term)).slice(0, 8) : [];
  const list = Object.entries(entries).sort((a, b) => a[0].localeCompare(b[0]));
  const add = async () => { if (!pick) return; const ok = await onAdd(pick, kind, note.trim()); if (ok) { setPick(""); setQ(""); setNote(""); } };
  return <section className="kpl-enroll" aria-label="학적 변동">
    <p className="kpl-enroll-lead">자퇴·유예·전출한 학생을 반편성 명단과 분리희망 확인에서 빼요. 지우지 않고 숨기는 거라 언제든 되돌릴 수 있어요.</p>
    {canManage ? <div className="kpl-enroll-form">
      <label className="find"><span>학생</span><input value={pick ? `${pick} ${pool[pick]?.name || ""}` : q} onChange={e => { setPick(""); setQ(e.target.value); }} placeholder="학번·이름·반-번호(예: 1-6)" aria-label="뺄 학생 찾기" />
        {!pick && hits.length > 0 && <ul className="hits" role="listbox">{hits.map(([sid, s]) => <li key={sid}><button type="button" data-kdn-bare role="option" onClick={() => { setPick(sid); setQ(""); }}><b>{sid}</b> {s.name}<small>{s.cls}반 {s.no}번</small></button></li>)}</ul>}
      </label>
      <label><span>구분</span><select value={kind} onChange={e => setKind(e.target.value)}>{ENROLL_KINDS.map(k => <option key={k} value={k}>{k}</option>)}</select></label>
      <label className="grow"><span>메모(선택)</span><input value={note} onChange={e => setNote(e.target.value)} placeholder="예: 12월 공문" /></label>
      <button type="button" className="kpl-btn pri" disabled={!pick} onClick={add}>명단에서 빼기</button>
    </div> : <p className="kpl-enroll-ro">학적 변동 반영은 관리자·학년부장·학년부 계정에서 할 수 있어요.</p>}
    {list.length ? <div className="kpl-enroll-tw"><table><thead><tr><th>학번</th><th className="l">이름</th><th>구분</th><th className="l">메모</th><th>반영</th>{canManage && <th />}</tr></thead>
      <tbody>{list.map(([sid, e]) => <tr key={sid}><td>{sid}</td><td className="l"><b>{e.name || pool[sid]?.name || ""}</b></td><td><span className={`k k-${ENROLL_KINDS.indexOf(e.kind)}`}>{e.kind}</span></td><td className="l">{e.note || "–"}</td><td><small>{fmt(e.at)}{e.by ? ` · ${e.by}` : ""}</small></td>{canManage && <td><button type="button" className="kpl-btn" onClick={() => onRestore(sid)}><RotateCcw size={14} /> 되돌리기</button></td>}</tr>)}</tbody></table></div>
      : <p className="kpl-empty">아직 뺀 학생이 없어요.</p>}
  </section>;
}

function VersionCompare({ placement, nameOf, canMove, commit, me }) {
  const [vi, setVi] = React.useState(0);
  const [onlyMiss, setOnlyMiss] = React.useState(false);
  const v = placement.versions[Math.min(vi, placement.versions.length - 1)];
  const cur = id => placement.students[id];
  const moveNow = x => (cur(x.id) ? Number(cur(x.id).cls) === x.want : false);
  const subjNow = x => (cur(x.id) ? sameSubjects(cur(x.id).sj, x.want) : false);
  const chText = list => (list || []).map(c => `${c.sem}학기 ${c.out.join("·") || "-"} → ${c.in.join("·") || "-"}`).join(" / ") || "변화 없음";
  const reqRows = [
    ...v.moveReq.map(x => ({ ...x, kind: "반", ask: `${x.prevFile}반 → ${x.want}반`, inFile: `${x.file}반`, now: moveNow(x) })),
    ...v.subjReq.map(x => ({ ...x, kind: "과목", ask: chText(x.ask), inFile: x.ok ? "요청과 같음" : x.file?.length ? chText(x.file) : "이전 엑셀과 같음(요청 빠짐)", now: subjNow(x) })),
  ].sort((a, b) => Number(a.ok) - Number(b.ok) || Number(a.now) - Number(b.now) || String(a.name).localeCompare(String(b.name), "ko"));
  const shown = onlyMiss ? reqRows.filter(r => !r.ok) : reqRows;
  const okN = reqRows.filter(r => r.ok).length, keptN = reqRows.filter(r => !r.ok && r.now).length, missN = reqRows.filter(r => !r.ok && !r.now).length;
  const reapply = async r => {
    const at = new Date().toISOString();
    if (r.kind === "반") await commit(p => { const st = { ...p.students }; const x = st[r.id]; if (!x) return p; const from = Number(x.cls); st[r.id] = { ...x, cls: r.want }; return { ...p, students: st, moves: [...(p.moves || []), { id: `m${Date.now().toString(36)}`, sid: r.id, from, to: r.want, swap: "", by: me.name, at, note: "이전 버전 요청 다시 적용" }] }; }, `${nameOf(r.id)} 학생을 ${r.want}반으로 다시 옮겼어요.`);
    else await commit(p => { const st = { ...p.students }; const x = st[r.id]; if (!x) return p; st[r.id] = { ...x, sj0: x.sj0 || x.sj, sj: r.want }; return { ...p, students: st }; }, `${nameOf(r.id)} 학생의 바꾼 과목을 다시 적용했어요.`);
  };
  return <div className="kpl-ver">
    <div className="vh"><div><b>파일 비교</b><small>{v.prevFileName || "이전 파일"} → <b>{v.fileName || "새 파일"}</b> · {fmt(v.at)} {v.by} 올림</small></div>
      {placement.versions.length > 1 && <label>비교 기록 <select value={vi} onChange={e => setVi(Number(e.target.value))}>{placement.versions.map((x, i) => <option key={x.id} value={i}>{fmt(x.at)} · {x.fileName || "파일"}</option>)}</select></label>}</div>
    <div className="kpl-sum ver">
      <div className="good"><small>홈페이지 요청 → 새 파일에 반영</small><b>{okN}<span>/{reqRows.length}</span></b></div>
      <div className={missN ? "bad" : ""}><small>새 파일에 없고 지금도 빠짐</small><b>{missN}</b></div>
      <div className={keptN ? "chg" : ""}><small>새 파일엔 없지만 홈페이지에서 유지 중</small><b>{keptN}</b></div>
      <div><small>엑셀에서만 바뀜 · 새 학생 · 빠진 학생</small><b className="sm">반 {v.fileMoves.length} · 과목 {v.fileSubj.length} · +{v.added.length} · −{v.removed.length}</b></div>
    </div>
    <div className="hd2"><h4 className="kpl-h">홈페이지에서 고친 것 <small>이전 버전에서 옮긴 반·바꾼 과목이 새 엑셀에 들어갔는지</small></h4><label className="ck"><input type="checkbox" checked={onlyMiss} onChange={e => setOnlyMiss(e.target.checked)} /> 새 파일에 반영 안 된 것만</label></div>
    {shown.length ? <table className="kpl-pairs kpl-vt"><thead><tr><th>학생</th><th className="c">구반-번호</th><th className="c">종류</th><th>요청한 내용</th><th>새 파일</th><th className="c">결과</th><th className="c">조치</th></tr></thead><tbody>
      {shown.map(r => <tr key={`${r.kind}${r.id}`} className={r.ok ? "ok" : r.now ? "kept" : "miss"}>
        <td><b>{r.name || nameOf(r.id)}</b></td><td className="c">{oldLabel(r.id)}</td><td className="c"><span className={`kd ${r.kind === "반" ? "c1" : "c2"}`}>{r.kind}</span></td>
        <td>{r.ask}</td><td>{r.inFile}</td>
        <td className="c">{r.ok ? <span className="st good">반영됨</span> : r.now ? <span className="st chg">홈페이지에서 유지</span> : <span className="st bad">미반영</span>}</td>
        <td className="c">{!r.ok && !r.now && canMove && cur(r.id) ? <button type="button" data-kdn-bare className="undo" onClick={() => window.confirm(`${r.name || nameOf(r.id)} 학생에게 이전 요청(${r.ask})을 다시 적용할까요?`) && reapply(r)}><RotateCcw size={13} /> 다시 적용</button> : <small>-</small>}</td></tr>)}
    </tbody></table> : <p className="kpl-nil">{reqRows.length ? "새 파일에 모두 반영됐어요." : "이전 버전에서 홈페이지로 고친 반·과목이 없었어요."}</p>}
    {(v.fileMoves.length > 0 || v.fileSubj.length > 0) && <><h4 className="kpl-h">엑셀에서만 바뀐 것 <small>홈페이지 요청 없이 새 파일에서 달라진 학생</small></h4>
      <table className="kpl-pairs kpl-vt"><thead><tr><th>학생</th><th className="c">구반-번호</th><th className="c">종류</th><th>바뀐 내용</th></tr></thead><tbody>
        {v.fileMoves.map(x => <tr key={`m${x.id}`}><td><b>{x.name || nameOf(x.id)}</b></td><td className="c">{oldLabel(x.id)}</td><td className="c"><span className="kd c1">반</span></td><td>{x.from}반 → <b>{x.to}반</b></td></tr>)}
        {v.fileSubj.map(x => <tr key={`s${x.id}`}><td><b>{x.name || nameOf(x.id)}</b></td><td className="c">{oldLabel(x.id)}</td><td className="c"><span className="kd c2">과목</span></td><td>{chText(x.changes)}</td></tr>)}
      </tbody></table></>}
    {(v.added.length > 0 || v.removed.length > 0) && <div className="kpl-vchips">{v.added.length > 0 && <div><b>새로 들어온 학생 {v.added.length}명</b>{v.added.map(x => <span key={x.id}>{x.name || nameOf(x.id)} <small>{oldLabel(x.id)} → {x.cls}반</small></span>)}</div>}{v.removed.length > 0 && <div><b>빠진 학생 {v.removed.length}명</b>{v.removed.map(x => <span key={x.id} className="rm">{x.name || x.id} <small>{oldLabel(x.id)}</small></span>)}</div>}</div>}
  </div>;
}

// 조합 우려 상대 고르기: 이름·구반-번호로 찾아 추가, 같은 새 반이면 경고
function ComboPicker({ sid, placement, combos, mine, theirsMine = [], nameOf, onAdd, onRemove }) {
  const [q, setQ] = React.useState("");
  const me = placement.students[sid];
  const myCls = Number(me?.cls);
  const partnerIds = new Set(combos.map(c => c.other));
  const removable = id => mine.includes(id) || theirsMine.includes(id);
  const sameClass = Object.entries(placement.students).filter(([id, x]) => id !== sid && Number(x.cls) === myCls).sort((a, b) => (a[1].no || 99) - (b[1].no || 99) || a[0].localeCompare(b[0]));
  const others = combos.filter(c => Number(placement.students[c.other]?.cls) !== myCls);
  const hits = q.trim() ? Object.entries(placement.students).filter(([id, x]) => id !== sid && Number(x.cls) !== myCls && !partnerIds.has(id) && (String(x.name || nameOf(id)).includes(q.trim()) || oldLabel(id).includes(q.trim()))).slice(0, 10) : [];
  const toggle = id => { if (partnerIds.has(id)) { if (removable(id)) onRemove(id); } else onAdd(id); };
  return <div className="kpl-combo">
    <div className="ch"><b>조합 우려 상대</b><small>같은 반이 되면 서로 영향이 큰 학생을 골라요. 같은 반이면 빨갛게 표시돼요.</small></div>
    <div className="part"><h6>우리 반({myCls}반) 학생에서 고르기 <small>눌러서 선택 · 다시 누르면 빼기</small></h6>
      <div className="pick">{sameClass.map(([id, x]) => { const on = partnerIds.has(id); return <button key={id} type="button" data-kdn-bare className={on ? "on" : ""} disabled={on && !removable(id)} title={on && !removable(id) ? "다른 선생님이 지정한 상대예요" : ""} onClick={() => toggle(id)}><b>{x.name || nameOf(id)}</b><small>{oldLabel(id)}</small></button>; })}</div></div>
    <div className="part"><h6>다른 반 학생 찾기 <small>이름 또는 구반-번호</small></h6>
      {others.length > 0 && <div className="list">{others.map(c => { const o = placement.students[c.other] || {}; return <span key={c.other} title={`표시: ${c.by.join(", ")}`}><b>{nameOf(c.other)}</b><small>{oldLabel(c.other)} · 지금 {o.cls || "?"}반</small>{removable(c.other) && <button type="button" data-kdn-bare onClick={() => onRemove(c.other)} aria-label="빼기"><X size={11} /></button>}</span>; })}</div>}
      <label className="find"><Search size={14} /><input value={q} onChange={e => setQ(e.target.value)} placeholder="예: 김○○, 4-15" /></label>
      {q.trim() && <div className="hits">{hits.length ? hits.map(([id, x]) => <button key={id} type="button" data-kdn-bare onClick={() => { onAdd(id); setQ(""); }}><b>{x.name || nameOf(id)}</b><small>{oldLabel(id)} · 지금 {x.cls}반</small></button>) : <p className="nil">다른 반에서 찾는 학생이 없어요.</p>}</div>}
    </div>
  </div>;
}

// 조합 그룹 만들기·고치기: 이름 · 메모 · 학생(우리 반 체크 + 다른 반 검색)
function GroupModal({ group, placement, nameOf, curTab, onSave, onRemove, onClose }) {
  const [g, setG] = React.useState({ name: group.name || "", memo: group.memo || "", members: group.members || [], id: group.id });
  const [q, setQ] = React.useState("");
  const has = id => g.members.includes(id);
  const toggle = id => setG(v => ({ ...v, members: has(id) ? v.members.filter(x => x !== id) : [...v.members, id] }));
  const mine = Object.entries(placement.students).filter(([, x]) => Number(x.cls) === Number(curTab)).sort((a, b) => (a[1].no || 99) - (b[1].no || 99) || a[0].localeCompare(b[0]));
  const hits = q.trim() ? Object.entries(placement.students).filter(([id, x]) => Number(x.cls) !== Number(curTab) && !has(id) && (String(x.name || nameOf(id)).includes(q.trim()) || oldLabel(id).includes(q.trim()))).slice(0, 10) : [];
  return <div className="kpl-modal" role="dialog" aria-modal="true" onClick={e => e.target === e.currentTarget && onClose()}><div className="box grp">
    <header><b><Users size={17} /> {group.id ? "조합 그룹 고치기" : "조합 그룹 만들기"}</b><button type="button" data-kdn-bare className="x" onClick={onClose} aria-label="닫기"><X size={16} /></button></header>
    <p className="lead">같은 반이 되면 서로 영향이 큰 학생들을 한 묶음으로 골라요. 그룹 학생이 한 반에 2명 이상이면 자동으로 알림이 떠요.</p>
    <label className="fld"><span>그룹 이름</span><input value={g.name} onChange={e => setG(v => ({ ...v, name: e.target.value }))} placeholder="예: 쉬는 시간 다툼 그룹" /></label>
    <label className="fld"><span>메모 <small>(선택)</small></span><input value={g.memo} onChange={e => setG(v => ({ ...v, memo: e.target.value }))} placeholder="예: 같은 반이면 수업 방해가 잦음" /></label>
    <div className="sel"><span>고른 학생 <b>{g.members.length}</b>명</span><div className="chips">{g.members.length ? g.members.map(id => <span key={id}>{nameOf(id)}<small>{placement.students[id]?.cls}반</small><button type="button" data-kdn-bare onClick={() => toggle(id)} aria-label="빼기"><X size={11} /></button></span>) : <em>아래에서 학생을 골라 주세요</em>}</div></div>
    <div className="part"><h6>{curTab}반 학생에서 고르기</h6><div className="pick">{mine.map(([id, x]) => <button key={id} type="button" data-kdn-bare className={has(id) ? "on" : ""} onClick={() => toggle(id)}><b>{x.name || nameOf(id)}</b><small>{oldLabel(id)}</small></button>)}</div></div>
    <div className="part"><h6>다른 반 학생 찾기</h6><label className="find"><Search size={14} /><input value={q} onChange={e => setQ(e.target.value)} placeholder="이름 또는 구반-번호" /></label>
      {q.trim() && <div className="pick">{hits.length ? hits.map(([id, x]) => <button key={id} type="button" data-kdn-bare onClick={() => { toggle(id); setQ(""); }}><b>{x.name || nameOf(id)}</b><small>{oldLabel(id)} · {x.cls}반</small></button>) : <p className="nil">찾는 학생이 없어요.</p>}</div>}</div>
    <footer>{onRemove && <button type="button" className="kpl-btn del" onClick={onRemove}><Trash2 size={14} /> 그룹 지우기</button>}<span className="sp" /><button type="button" className="kpl-btn" onClick={onClose}>취소</button><button type="button" className="kpl-btn pri" disabled={g.members.length < 2} onClick={() => onSave(g)}><Plus size={14} /> 저장</button></footer>
  </div></div>;
}

// 이동 패널: 갈 수 있는 반(인원 변화) → 그냥 옮기기 또는 맞바꿀 학생 고르기
// 이동 전 두 학급을 함께 확인한다. 후보 선별과 저장은 기존 MovePanel, doMove를 공유한다.
function MoveComparison({ training, placement, sid, to, setTo, targets, size, nameOf, genderOf, missSet, flagsOf,
  pairs, course, canGoTo, clash, candidates, cutN, setMates, setNum, onMove, onClose }) {
  const dialog = React.useRef(null);
  const [swapMode, setSwapMode] = React.useState(false);
  const [partner, setPartner] = React.useState("");
  const [withSet, setWithSet] = React.useState(true);
  const [query, setQuery] = React.useState("");
  const [same, setSame] = React.useState(false);
  const [safe, setSafe] = React.useState(false);
  const [pending, setPending] = React.useState(false);
  const students = placement.students;
  const from = Number(students[sid].cls);
  const activeTargets = targets.filter(c => canGoTo(sid, c));
  const blocked = targets.filter(c => !activeTargets.includes(c));
  const gender = genderOf(sid);
  React.useEffect(() => {
    const el = dialog.current;
    el.showModal();
    return () => el.close();
  }, []);
  React.useEffect(() => {
    if (!to && activeTargets.length) setTo(activeTargets.find(c => !clash(sid, c)) || activeTargets[0]);
  }, [to, sid]);
  const rows = cls => Object.keys(students).filter(id => Number(students[id].cls) === cls).sort();
  const alongside = setMates.filter(m => canGoTo(m, to));
  const mates = !swapMode && withSet ? alongside : [];
  const delta = swapMode ? 0 : 1 + mates.length;
  const matches = id => !query.trim() || [id, nameOf(id), oldLabel(id)].some(v => String(v).includes(query.trim()));
  // 수강 조건을 통과한 후보 중 같은 성별이며 분리·조합 문제가 없는 학생부터 보여 준다.
  const eligible = candidates.map(({sid:id}) => {
    const sameGender = !!gender && genderOf(id) === gender;
    const issue = clash(id, from);
    return { id, sameGender, issue, recommended: sameGender && !issue && !missSet.has(id) };
  }).filter(row => (!same || row.sameGender) && (!safe || !row.issue) && matches(row.id))
    .sort((a,b) => b.recommended - a.recommended || a.issue - b.issue || b.sameGender - a.sameGender || a.id.localeCompare(b.id));
  const candidateInfo = new Map(eligible.map(row => [row.id,row]));
  const selected = swapMode && candidateInfo.has(partner) ? partner : "";
  const next = id => id === sid || mates.includes(id) ? to : id === selected ? from : Number(students[id]?.cls);
  const conflicts = pairs.filter(({a,b}) => [a,b].some(id => id === sid || id === selected || mates.includes(id)) && next(a) === next(b));
  const candidateList = swapMode ? [...candidateInfo.keys()] : rows(to);
  const changeClass = c => { setTo(c); setPartner(""); setQuery(""); };
  const submit = async () => {
    if (!activeTargets.includes(to) || (swapMode && !selected) || pending) return;
    setPending(true);
    try { await onMove(sid, to, selected, mates); }
    finally { setPending(false); }
  };
  const roster = (source, ids) => {
    const cls = source ? from : to;
    return <section className={source ? "ln-origin" : "ln-target"}>
      <header><b>{cls ? cls + "반" : "이동할 반"}</b><span>{cls ? size(cls) + "명" : ""}</span>
        <em>{source ? "현재 배정" : swapMode ? "맞바꾸기 후보" : "이동할 반"}</em></header>
      {!source && swapMode && <div className="ln-cand">
        <input type="search" value={query} placeholder="이름·학번·구반-번호 검색" aria-label="맞바꾸기 후보 찾기" onChange={e=>setQuery(e.target.value)}/>
        <label><input type="checkbox" checked={same} disabled={!gender} onChange={e=>setSame(e.target.checked)}/> 같은 성별{gender ? `(${gender})` : " 미등록"}</label>
        <label><input type="checkbox" checked={safe} onChange={e=>setSafe(e.target.checked)}/> 분리·조합 제외</label>
      </div>}
      <div className="ln-mrows" key={cls}>
        <table><thead><tr><th>학번/구반-번호</th><th>이름 · 성별</th><th>배정 조건</th></tr></thead>
          <tbody>{ids.map(id => {
            const pick = sid === id || selected === id;
            const related = pairs.some(p => (p.a === sid && p.b === id) || (p.b === sid && p.a === id));
            const candidate = !source && swapMode ? candidateInfo.get(id) : null;
            const note = [pick && "선택", related && "분리·조합", setMates.includes(id) && "세트",
              candidate?.issue && `${from}반 조합 주의`, missSet.has(id) && "분리 미반영", candidate?.recommended && "추천", ...flagsOf(id).map(f=>f.label)].filter(Boolean);
            return <tr key={id} className={pick ? "picked" : ""}>
              <td>{id}<small>{oldLabel(id)}</small></td>
              <td>{candidate ? <button type="button" aria-pressed={pick} disabled={pending} onClick={()=>setPartner(id)}>{nameOf(id)}</button> : nameOf(id)}
                <small>{genderOf(id) || "미등록"}</small></td>
              <td>{note.length ? note.map(n=><span key={n} className={n==="추천" ? "recommended" : /주의|미반영/.test(n) ? "warn" : ""}>{n}</span>) : "–"}</td>
            </tr>;
          })}</tbody>
        </table>
        {!ids.length && <p>{swapMode && !candidates.length ? `${to}반에서 ${from}반으로 올 수 있는 학생이 없습니다.` : "조건에 맞는 학생이 없습니다."}</p>}
      </div>
      <footer>{swapMode && !source ? <>후보 {ids.length}명 / {candidates.length}명{cutN ? " · 수강 불가 " + cutN + "명 제외" : ""}
        <small>추천 기준 · 같은 성별, 조합 주의와 분리 미반영 없음</small></> : `총 ${ids.length}명`}</footer>
    </section>;
  };
  return <dialog ref={dialog} aria-label="반편성 조정" className="ln-move" onCancel={e=>{e.preventDefault(); if(!pending)onClose();}}>
    <header><b>반편성 조정</b><span>{activeTargets.length ? "반영 전 미리보기" : `${nameOf(sid)} · ${sid} · ${from}반`}</span>
      <button type="button" aria-label="조정 닫기" disabled={pending} onClick={onClose}><X size={18}/></button></header>
    <div className="ln-mclass">
      {Array.from(new Set([from, ...targets])).sort((a,b)=>a-b).map(c => {
        const status = c === from ? "현재 배정" : !activeTargets.includes(c) ? "수강 불가" : c === to ? "이동 예정" : clash(sid, c) ? "분리·조합" : "이동 가능";
        return <button type="button" key={c} disabled={!activeTargets.includes(c) || pending} aria-pressed={c===to}
          className={c===from ? "here" : ""} onClick={()=>changeClass(c)}><b>{c}반</b> {size(c)}명<small>{status}</small>{training.marked.size > 0 && <small>위탁 예정 {training.counts[c] || 0}</small>}</button>;
      })}
    </div>
    {blocked.length > 0 && <details className="ln-blocked" open={!activeTargets.length}>
      <summary>이동 불가 {blocked.length}개 반 · 과목별 사유</summary>
      <dl>{blocked.map(c => <div key={c}><dt>{c}반</dt>
        <dd>{course?.(sid,c)?.issues?.map(courseIssueText).join(" · ") || "배정 가능 학급을 확인하세요."}</dd></div>)}</dl>
    </details>}
    {!activeTargets.length ? <p className="ln-fixed">{targets.length
      ? "현재 시간표에서 모든 선택 과목을 들을 수 있는 다른 반이 없습니다."
      : "반편성 자료의 배정 가능 학급에 다른 반이 없습니다. 원반 과목과 배정 조건을 확인하세요."}</p>
    : <div className="ln-placement-compare">
      {roster(true, [sid, ...rows(from).filter(id=>id!==sid)])}
      <section className="ln-preview">
        <header><b>{nameOf(sid)}</b><span>{sid}</span>
          <div><button type="button" aria-pressed={!swapMode} onClick={()=>setSwapMode(false)}>이동</button>
          <button type="button" className="ln-swap" aria-pressed={swapMode} onClick={()=>setSwapMode(true)}>맞바꾸기</button></div>
        </header>
        {to ? <>
          <div className="ln-change"><div><b>{from}반</b>{size(from)}명 → {size(from)-delta}명</div><ArrowRight size={18}/>
            <div><b>{to}반</b>{size(to)}명 → {size(to)+delta}명</div></div>
          {(!swapMode || selected) && <TrainingPreview training={training} from={from} to={to} moving={[sid, ...mates]} swap={selected} />}
          <strong>이동 후 배정 조건</strong>
          <div className="ln-rules">
            {swapMode && <p><em>맞바꾸기</em>{selected ? nameOf(selected) + " · " + selected : "대상 반에서 이름을 선택하세요."}</p>}
            <p><em>분리·조합</em>{conflicts.length ? conflicts.map(({a,b})=>nameOf(a)+" · "+nameOf(b)).join(", ")+" 확인 필요" : "해당 충돌 없음"}</p>
            <p><em>세트</em>{setMates.length ? swapMode ? "맞바꾸기는 한 명씩 이동합니다." : <label>
              <input type="checkbox" checked={withSet && !!alongside.length} disabled={!alongside.length} onChange={e=>setWithSet(e.target.checked)}/>
              {setNum}번 세트 함께 이동 · {alongside.map(nameOf).join(", ") || "가능한 학생 없음"}
              {setMates.some(id=>!alongside.includes(id)) && " / 이동 불가 " + setMates.filter(id=>!alongside.includes(id)).map(nameOf).join(", ")}
            </label> : "해당 없음"}</p>
            <p><em>수강 조건</em>{course && course(sid,to)?.ok ? "시간표 확인 완료" : "배정 가능 학급 기준"}</p>
          </div>
          <button className="ln-apply" type="button" disabled={pending || !activeTargets.includes(to) || (swapMode && !selected)} onClick={submit}>
            {pending ? "처리 중" : swapMode ? "맞바꾸기 적용" : to+"반으로 "+(mates.length ? "함께 " : "")+"이동"}
          </button>
        </> : <p>현재 이동 가능한 반이 없습니다.</p>}
      </section>
      {roster(false, candidateList)}
    </div>}
  </dialog>;
}

function MovePanel({ training, course = null, setMates = [], setNum = 0, canGoTo = () => true, placement, sid, to, setTo, summary, nameOf, genderOf, missSet, pairs, onMove, onClose, flagsOf = () => [] }) {
  const [q, setQ] = React.useState("");
  const [sameG, setSameG] = React.useState(false);
  const [safe, setSafe] = React.useState(false);
  const [withSet, setWithSet] = React.useState(true);
  const s = placement.students[sid];
  const targets = movableClasses(placement, sid);
  const size = c => summary.find(x => x.cls === c)?.n || 0;
  const clash = (a, cls) => pairs.filter(p => (p.a === a || p.b === a)).some(p => { const other = p.a === a ? p.b : p.a; return Number(placement.students[other]?.cls) === Number(cls) && other !== a; });
  const toBlocked = course && to && Number(to) !== Number(s.orig) && course(sid, to)?.ok === false;
  if (toBlocked) to = 0;
  // 맞바꾸기 후보: 그 학생이 이 반으로 와도 수강 불가 과목이 없는 학생만
  const allCands = to ? swapCandidates(placement, sid, to) : [];
  const cands = allCands.filter(x => !course || Number(s.cls) === Number(x.orig) || course(x.sid, s.cls)?.ok !== false);
  const cutN = allCands.length - cands.length;
  // 이동 불가 학생은 두 테마 모두 조정 창의 읽기 전용 사유만 표시한다.
  if (getUiMode() === "light-new" || !targets.some(c => canGoTo(sid, c))) {
    return <MoveComparison {...{ training, placement, sid, to, setTo, targets, size, nameOf, genderOf, missSet, flagsOf,
      pairs, course, canGoTo, clash, candidates: cands, cutN, setMates, setNum, onMove, onClose }} />;
  }
  return <div className="kpl-move">
    <div className="hd"><b>{nameOf(sid)}</b><span>{s.cls}반 → 어디로?</span><small>원반 과목·시간표 규칙으로 갈 수 있는 반만 고를 수 있어요</small><button type="button" data-kdn-bare className="x" onClick={onClose} aria-label="닫기"><X size={14} /></button></div>
    <div className="tgts">{targets.map(c => { const k = course && Number(c) !== Number(s.orig) ? course(sid, c) : null; const nc = k && !k.ok; return <button key={c} type="button" data-kdn-bare disabled={nc} className={`${to === c && !nc ? "on" : ""}${clash(sid, c) ? " clash" : ""}${nc ? " nocourse" : ""}`} onClick={() => !nc && setTo(c)} title={[clash(sid, c) ? "이 반에 분리희망 또는 조합 우려 학생이 있어요" : "", nc ? k.issues.map(courseIssueText).join("\n") : ""].filter(Boolean).join("\n")}><b>{c}반</b><small>{size(c)}명</small>{training.marked.size > 0 && <small>위탁 예정 {training.counts[c] || 0}</small>}{clash(sid, c) && <em>분리·조합 학생 있음</em>}{nc && <em className="nc">이동 불가</em>}</button>; })}</div>
    {course && (() => { const bl = targets.map(c => [c, Number(c) !== Number(s.orig) ? course(sid, c) : null]).filter(([, k]) => k && !k.ok); return bl.length > 0 && <div className="nolist"><b><AlertTriangle size={13} /> 이동 불가 반 <small>옮기면 수강 불가 과목이 생겨요</small></b>{bl.map(([c, k]) => <div key={c} className="row"><span className="c">{c}반</span><span className="why">{k.issues.map((i, n) => <em key={n}>{courseIssueText(i)}</em>)}</span></div>)}</div>; })()}
    {to ? <div className="swap">
      <TrainingPreview training={training} from={s.cls} to={to} moving={[sid, ...(withSet ? setMates.filter(m => canGoTo(m, to)) : [])]} />
      {setMates.length > 0 && (() => { const okM = setMates.filter(m => canGoTo(m, to)); const noM = setMates.filter(m => !canGoTo(m, to)); return <label className={`setmv${withSet ? " on" : ""}`}><input type="checkbox" checked={withSet} disabled={!okM.length} onChange={e => setWithSet(e.target.checked)} /><span className="tag">🔗 세트 {setNum}</span><span>같은 반 희망 학생 <b>{okM.map(nameOf).join(", ") || "-"}</b>도 {to}반으로 함께 옮기기{noM.length ? <small> · {noM.map(nameOf).join(", ")}은(는) {to}반으로 갈 수 없어 그대로 있어요</small> : null}</span></label>; })()}
      <div className="opt"><button type="button" className="kpl-btn" onClick={() => onMove(sid, to, "", withSet ? setMates.filter(m => canGoTo(m, to)) : [])}>{withSet && setMates.some(m => canGoTo(m, to)) ? "세트와 함께 옮기기" : "그냥 옮기기"}</button><small>{(() => { const k = 1 + (withSet ? setMates.filter(m => canGoTo(m, to)).length : 0); return `${s.cls}반 ${size(s.cls) - k}명 · ${to}반 ${size(to) + k}명이 돼요`; })()}</small></div>
      {(() => {
        const myG = genderOf(sid);
        const meBad = course && Number(to) !== Number(s.orig) ? course(sid, to)?.ok === false : false;
        const rows = cands.map(x => { const bad = clash(x.sid, s.cls); const same = !!myG && genderOf(x.sid) === myG; const ck = course && Number(s.cls) !== Number(x.orig) ? course(x.sid, s.cls) : null; const nc = ck && !ck.ok ? ck.issues : null; return { ...x, bad, same, nc, miss: missSet.has(x.sid), flags: flagsOf(x.sid), rec: same && !bad && !nc && !meBad && !missSet.has(x.sid) }; })
          .sort((a, b) => (b.rec - a.rec) || (!!a.nc - !!b.nc) || (a.bad - b.bad) || (b.same - a.same) || a.sid.localeCompare(b.sid));
        const shown = rows.filter(x => (!sameG || x.same) && (!safe || !x.bad) && (!q.trim() || String(x.name || nameOf(x.sid)).includes(q.trim()) || oldLabel(x.sid).includes(q.trim())));
        return <>
          <div className="sh2"><b>맞바꾸기</b><small>{to}반에서 {s.cls}반으로 올 수 있는 학생 {cands.length}명{cutN ? ` (수강 불가 과목이 생기는 ${cutN}명은 뺐어요)` : ""} · <em>추천</em> = 같은 성별이고 걸리는 것 없음</small></div>
          {cands.length > 0 && <div className="stools"><label className="sq"><Search size={13} /><input value={q} onChange={e => setQ(e.target.value)} placeholder="이름·구반-번호" /></label>
            <button type="button" data-kdn-bare aria-pressed={sameG} className={sameG ? "on" : ""} onClick={() => setSameG(v => !v)}>{sameG && <Check size={12} />}같은 성별({myG || "-"})만</button>
            <button type="button" data-kdn-bare aria-pressed={safe} className={safe ? "on" : ""} onClick={() => setSafe(v => !v)}>{safe && <Check size={12} />}분리·조합 걸리는 학생 빼기</button>
            <span className="n">{shown.length}명</span></div>}
          {cands.length ? (shown.length ? <div className="stbl"><table><thead><tr><th>이름</th><th className="c">구반-번호</th><th className="c">성별</th><th>학생 표시</th><th>주의</th><th className="c">맞바꾸기</th></tr></thead><tbody>
            {shown.map(x => <tr key={x.sid} className={x.bad ? "clash" : x.rec ? "rec" : ""}>
              <td className="nm"><b title={x.name || nameOf(x.sid)}>{x.name || nameOf(x.sid)}</b>{x.rec && <span className="rec">추천</span>}</td>
              <td className="c no">{oldLabel(x.sid)}</td>
              <td className="c"><i className={`g ${/남/.test(genderOf(x.sid)) ? "m" : "f"}`}>{genderOf(x.sid)}</i></td>
              <td className="flg">{x.flags.length ? x.flags.map(f => <span key={f.key} className={`tg t-${f.tone}`}>{f.label}</span>) : <span className="dash">-</span>}</td>
              <td className="wr">{x.bad || x.miss || x.nc ? <>{x.bad && <em>{s.cls}반에 분리·조합 학생</em>}{x.miss && <em>분리희망 미반영</em>}{x.nc && <em title={x.nc.map(courseIssueText).join("\n")}>{s.cls}반에서 수강 불가: {x.nc.map(i => i.n).join(", ")}</em>}</> : <span className="dash">-</span>}</td>
              <td className="c"><button type="button" data-kdn-bare className="swp" onClick={() => onMove(sid, to, x.sid)}><ArrowLeftRight size={13} /> 맞바꾸기</button></td>
            </tr>)}</tbody></table></div> : <p className="kpl-nil">조건에 맞는 학생이 없어요.</p>) : <p className="kpl-nil">원반 과목 때문에 {to}반에서 {s.cls}반으로 올 수 있는 학생이 없어요.</p>}
        </>;
      })()}
    </div> : <p className="kpl-nil">옮길 반을 골라 주세요.</p>}
  </div>;
}

function Memos({ item = {}, me, onAdd, onRemove, placeholder }) {
  const [text, setText] = React.useState("");
  const list = item.memos || [];
  const send = () => { if (!text.trim()) return; onAdd(text); setText(""); };
  return <div className="kpl-memos">
    {list.length > 0 && <ul>{list.map(m => <li key={`${m.byId}-${m.at}`}><b>{m.by}</b><small>{fmt(m.at)}</small>{m.byId === me.id && <button type="button" data-kdn-bare onClick={() => onRemove(m.at)} title="지우기"><X size={12} /></button>}<span>{m.text}</span></li>)}</ul>}
    <div className="new"><input value={text} onChange={e => setText(e.target.value)} placeholder={placeholder} onKeyDown={e => { if (e.key === "Enter" && !e.nativeEvent.isComposing && e.keyCode !== 229) send(); }} /><button type="button" className="kpl-btn" disabled={!text.trim()} onClick={send}>남기기</button></div>
  </div>;
}

const CSS = `
.kpl-enroll{display:grid;gap:12px;padding:16px 18px;border:1px solid var(--kdn-line,#e2e8f0);border-radius:16px;background:var(--kdn-surface,#fff)}
.kpl-enroll-lead,.kpl-enroll-ro{margin:0;font-size:14.5px;color:var(--kdn-ink-soft,#3a4150)}
.kpl-enroll-form{display:flex;flex-wrap:wrap;align-items:flex-end;gap:10px}
.kpl-enroll-form label{position:relative;display:grid;gap:5px;font-size:13px;font-weight:700;color:var(--kdn-muted,#5d6574)}
.kpl-enroll-form label.find{flex:1 1 260px}.kpl-enroll-form label.grow{flex:1 1 200px}
.kpl-enroll-form input,.kpl-enroll-form select{height:40px;padding:0 12px;border-radius:10px;border:1px solid var(--kdn-control-line,#cfd5df);background:var(--kdn-surface,#fff);font:inherit;font-size:15px;color:var(--kdn-ink,#1f2430)}
.kpl-enroll-form .hits{position:absolute;z-index:20;top:100%;left:0;right:0;margin:4px 0 0;padding:4px;list-style:none;border:1px solid var(--kdn-line,#e2e8f0);border-radius:12px;background:var(--kdn-surface,#fff);box-shadow:0 12px 28px rgba(15,23,42,.14)}
.kpl-enroll-form .hits button{display:flex;align-items:baseline;gap:8px;width:100%;padding:8px 10px;border:0;border-radius:8px;background:none;font:inherit;font-size:14.5px;color:var(--kdn-ink,#1f2430);text-align:left;cursor:pointer}
.kpl-enroll-form .hits button:hover{background:var(--kdn-surface-2,#f0f1f5)}.kpl-enroll-form .hits small{margin-left:auto;font-size:13px;color:var(--kdn-muted,#5d6574)}
.kpl-enroll-tw{border:1px solid var(--kdn-line,#e2e8f0);border-radius:12px;overflow:hidden}
.kpl-enroll table{width:100%;border-collapse:collapse;font-size:14.5px}
.kpl-enroll th,.kpl-enroll td{padding:9px 10px;border-bottom:1px solid var(--kdn-line,#e2e8f0);border-right:1px solid var(--kdn-line,#e2e8f0);text-align:center}
.kpl-enroll tr>*:last-child{border-right:0}.kpl-enroll tbody tr:last-child>*{border-bottom:0}
.kpl-enroll th{background:var(--kdn-surface-2,#f0f1f5);font-size:13.5px;color:var(--kdn-ink-soft,#3a4150)}
.kpl-enroll .l{text-align:left}.kpl-enroll td small{font-size:13px;color:var(--kdn-muted,#5d6574)}
.kpl-enroll .k{display:inline-block;padding:2px 10px;border-radius:99px;background:var(--kdn-surface-2,#f0f1f5);font-size:13px;font-weight:800;color:var(--kdn-ink-soft,#3a4150)}
.kpl-enroll .k-0{background:#fdecea;color:#b42318}.kpl-enroll .k-1{background:#fef3c7;color:#92400e}.kpl-enroll .k-2{background:#e0ecff;color:#1d4ed8}
.kpl{display:grid;gap:14px;color:var(--kdn-ink,#1f2937);line-height:1.5}
.kpl .spin{animation:kpl-spin 1s linear infinite}@keyframes kpl-spin{to{transform:rotate(360deg)}}
.kpl-nil{margin:0;display:flex;gap:6px;align-items:center;font-size:14px;color:var(--kdn-muted,#64748b)}
.kpl-btn{display:inline-flex;align-items:center;gap:6px;min-height:38px;padding:0 14px;border-radius:10px;border:1px solid var(--kdn-line,#d5dbe3);background:var(--kdn-surface,#fff);color:var(--kdn-ink,#1f2937);font:inherit;font-size:14px;font-weight:700;cursor:pointer;white-space:nowrap}
.kpl-btn.pri{background:var(--kdn-accent,#2563eb);border-color:var(--kdn-accent,#2563eb);color:#fff}.kpl-btn:disabled{opacity:.5;cursor:default}.kpl-btn.sm{min-height:32px;padding:0 11px;font-size:13px}
.kpl-head{display:flex;flex-wrap:wrap;align-items:center;gap:12px 16px;padding:16px 18px;border-radius:16px;border:1px solid var(--kdn-line,#e2e8f0);background:var(--kdn-surface,#fff)}
.kpl-head .t{display:grid;gap:3px;flex:1 1 300px}.kpl-head .t b{font-size:19px;font-weight:800}.kpl-head .t small{font-size:13.5px;color:var(--kdn-muted,#64748b)}
.kpl-head .acts{display:flex;flex-wrap:wrap;gap:8px}
.kpl-preview{display:grid;gap:8px;padding:14px 18px;border-radius:16px;border:1.5px solid #2563eb;background:color-mix(in srgb,#2563eb 5%,var(--kdn-surface,#fff))}
.kpl-preview>b{display:flex;gap:6px;align-items:center}.kpl-preview ul{margin:0;padding-left:18px;display:grid;gap:3px;font-size:14px}.kpl-preview em{font-style:normal;font-weight:800}.kpl-preview li.warn{color:#b45309}
.kpl-preview .ft{display:flex;justify-content:flex-end;gap:8px}
.kpl-sum{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px}
.kpl-ver{display:grid;gap:12px}.kpl-ver .vh{display:flex;flex-wrap:wrap;align-items:flex-end;justify-content:space-between;gap:8px 16px}.kpl-ver .vh>div{display:grid;gap:2px}.kpl-ver .vh>div>b{font-size:17px}.kpl-ver .vh small{font-size:13px;color:var(--kdn-muted,#64748b)}.kpl-ver .vh label{display:inline-flex;align-items:center;gap:6px;font-size:12.5px;font-weight:700;color:var(--kdn-muted,#64748b)}
.kpl-sum.ver b span{font-size:15px;color:var(--kdn-muted,#64748b);font-weight:700}
.kpl-ver .hd2{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:6px 12px}.kpl-ver .hd2 .kpl-h{margin:0}.kpl-ver .ck{display:inline-flex;align-items:center;gap:6px;font-size:13px;font-weight:700}
.kpl-vt tr.miss td{background:color-mix(in srgb,#dc2626 7%,transparent)}.kpl-vt tr.kept td{background:color-mix(in srgb,#f59e0b 8%,transparent)}
.kpl-vt .kd{display:inline-block;padding:1px 8px;border-radius:99px;font-size:12px;font-weight:800}.kpl-vt .kd.c1{background:#dbeafe;color:#1d4ed8}.kpl-vt .kd.c2{background:#ede9fe;color:#6d28d9}
.kpl-vt .st{display:inline-block;padding:2px 9px;border-radius:99px;font-size:12px;font-weight:800;white-space:nowrap}.kpl-vt .st.good{background:#dcfce7;color:#15803d}.kpl-vt .st.bad{background:#fee2e2;color:#b91c1c}.kpl-vt .st.chg{background:#fef3c7;color:#92400e}
.kpl-vchips{display:grid;gap:8px}.kpl-vchips>div{display:flex;flex-wrap:wrap;align-items:center;gap:6px}.kpl-vchips b{font-size:13px;margin-right:4px}.kpl-vchips span{padding:2px 9px;border-radius:99px;background:var(--kdn-surface-2,#f1f5f9);font-size:12.5px;font-weight:700}.kpl-vchips span small{color:var(--kdn-muted,#64748b);font-weight:600}.kpl-vchips span.rm{text-decoration:line-through;text-decoration-color:#dc2626}
.kpl-sum>div{display:grid;gap:2px;padding:14px 16px;border-radius:14px;border:1px solid var(--kdn-line,#e2e8f0);background:var(--kdn-surface,#fff);border:1px solid color-mix(in srgb,#94a3b8 45%,var(--kdn-line,#e2e8f0))}
.kpl-sum small{font-size:12.5px;font-weight:700;color:var(--kdn-muted,#64748b)}.kpl-sum b{font-size:26px;font-weight:800;font-variant-numeric:tabular-nums}.kpl-sum b.sm{font-size:20px}
.kpl-sum .good{border-top-color:#16a34a}.kpl-sum .good b{color:#15803d}.kpl-sum .bad{border-top-color:#dc2626}.kpl-sum .bad b{color:#b91c1c}.kpl-sum .mute{border-top-color:#cbd5e1}
@media (max-width:640px){.kpl-sum{grid-template-columns:1fr 1fr}}
.kpl-alert{margin:0;display:flex;gap:8px;align-items:center;padding:10px 14px;border-radius:12px;background:#fef2f2;border:1px solid #fecaca;color:#b91c1c;font-size:14px;font-weight:700}
.kpl-bar{display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:space-between}
.kpl-bar .chips{display:flex;flex-wrap:wrap;gap:6px}
.kpl-bar .chips button{display:inline-flex;align-items:center;gap:6px;height:34px;padding:0 13px;border-radius:99px;border:1px solid var(--kdn-line,#d5dbe3);background:var(--kdn-surface,#fff);color:var(--kdn-ink-soft,#334155);font:inherit;font-size:13.5px;font-weight:700;cursor:pointer}
.kpl-bar .chips button small{font-size:12px;font-weight:800;color:var(--kdn-muted,#64748b)}
.kpl-bar .chips button.on{background:var(--kdn-ink,#111827);border-color:var(--kdn-ink,#111827);color:var(--kdn-surface,#fff)}.kpl-bar .chips button.on small{color:inherit}
.kpl-bar .chips button.same.on{background:#dc2626;border-color:#dc2626}.kpl-bar .chips button.ok.on{background:#16a34a;border-color:#16a34a}
.kpl-bar .seg{display:inline-flex;padding:3px;border-radius:10px;background:var(--kdn-surface-2,#f1f5f9);border:1px solid var(--kdn-line,#e2e8f0)}
.kpl-bar .seg button{height:30px;padding:0 14px;border:0;border-radius:8px;background:transparent;color:var(--kdn-muted,#64748b);font:inherit;font-size:13.5px;font-weight:700;cursor:pointer}.kpl-bar .seg button.on{background:var(--kdn-surface,#fff);color:var(--kdn-ink,#111827);box-shadow:0 1px 3px rgba(15,23,42,.12)}
.kpl-students{display:grid;grid-template-columns:repeat(auto-fill,minmax(320px,1fr));gap:10px}
.kpl-students article{display:grid;gap:8px;padding:12px 14px;border-radius:14px;border:1px solid var(--kdn-line,#e2e8f0);border:1px solid color-mix(in srgb,#94a3b8 45%,var(--kdn-line,#e2e8f0));background:var(--kdn-surface,#fff)}
.kpl-students article.t-bad{border-left-color:#dc2626;background:color-mix(in srgb,#dc2626 4%,var(--kdn-surface,#fff))}.kpl-students article.t-good{border-left-color:#16a34a}
.kpl-students header{display:flex;flex-wrap:wrap;align-items:center;gap:4px 8px}.kpl-students header b{font-size:15.5px}.kpl-students header small{font-size:12.5px;color:var(--kdn-muted,#64748b)}
.kpl-students header .to{font-size:13px;font-weight:800;color:var(--kdn-ink-soft,#334155)}.kpl-students header .st{margin-left:auto}
.kpl-students header .go{display:inline-flex;align-items:center;gap:3px;border:0;background:none;padding:0;color:#b91c1c;font:inherit;font-size:12.5px;font-weight:800;cursor:pointer}
.kpl-students ul{list-style:none;margin:0;padding:0;display:grid;gap:4px}
.kpl-students li{display:grid;grid-template-columns:auto auto minmax(0,1fr) auto;align-items:center;gap:8px;padding:6px 8px;border-radius:9px;background:var(--kdn-surface-2,#f8fafc);font-size:13.5px}
.kpl-students li small{font-size:12px;color:var(--kdn-muted,#64748b)}.kpl-students li em{font-style:normal;font-size:12px;font-weight:800}
.kpl-students li.same{background:#fef2f2}.kpl-students li.same em{color:#b91c1c}.kpl-students li.ok em{color:#15803d}.kpl-students li.unknown em{color:#64748b}
.kpl .st{display:inline-flex;align-items:center;gap:4px;padding:2px 9px;border-radius:99px;font-size:12px;font-weight:800;white-space:nowrap}
.kpl .st.bad{background:#fee2e2;color:#b91c1c}.kpl .st.good{background:#dcfce7;color:#15803d}.kpl .st.mute{background:#f1f5f9;color:#64748b}
.kpl .lv{display:inline-flex;padding:1px 8px;border-radius:99px;font-size:11.5px;font-weight:800;white-space:nowrap}
.kpl .lv.t-must{background:color-mix(in srgb,#dc2626 16%,transparent);color:#b91c1c}.kpl .lv.t-high{background:color-mix(in srgb,#ea580c 16%,transparent);color:#c2410c}.kpl .lv.t-mid{background:color-mix(in srgb,#ca8a04 18%,transparent);color:#a16207}.kpl .lv.t-low{background:color-mix(in srgb,#64748b 16%,transparent);color:#475569}
.kpl-pairs,.kpl-roster{width:100%;border-collapse:collapse;background:var(--kdn-surface,#fff);border-radius:14px;overflow:hidden;border:1px solid var(--kdn-line,#e2e8f0);font-size:14px}
.kpl-pairs th,.kpl-roster th{padding:10px 12px;background:var(--kdn-surface-2,#f8fafc);font-size:12.5px;color:var(--kdn-muted,#64748b);text-align:left;border-bottom:1px solid var(--kdn-line,#e2e8f0);white-space:nowrap}
.kpl-pairs td,.kpl-roster td{padding:9px 12px;border-bottom:1px solid var(--kdn-line,#eef2f7);vertical-align:middle}
.kpl-pairs td small,.kpl-roster td small{color:var(--kdn-muted,#64748b);font-size:12.5px}.kpl-pairs tr.same{background:#fef2f2}
.kpl .c{text-align:center;white-space:nowrap}.kpl-roster th:not(:nth-last-child(-n+2)){text-align:center}.kpl-roster th:nth-child(2):not(:first-child),.kpl-roster th:nth-last-child(2){text-align:left}
.kpl-csum td.chg b{color:#1d4ed8}.kpl-csum td.ob{font-size:12.5px;color:var(--kdn-ink-soft,#334155)}
.kpl-csum .lnk{border:0;background:none;padding:0;font:inherit;font-weight:800;color:var(--kdn-accent,#2563eb);cursor:pointer}
.kpl .undo{display:inline-flex;align-items:center;gap:4px;height:28px;padding:0 10px;border-radius:8px;border:1px solid var(--kdn-line,#d5dbe3);background:var(--kdn-surface,#fff);color:var(--kdn-ink-soft,#334155);font:inherit;font-size:12.5px;font-weight:700;cursor:pointer}
.kpl-h{margin:4px 0 0;font-size:15px}
.kpl-roster tr.miss{background:#fef2f2}.kpl-roster tr.moved td:first-child{box-shadow:inset 3px 0 0 #2563eb}.kpl-roster tr.moving{background:color-mix(in srgb,#2563eb 8%,var(--kdn-surface,#fff))}
.kpl-roster .mvtag{margin-left:8px;padding:1px 7px;border-radius:99px;background:#dbeafe;color:#1d4ed8;font-size:11.5px;font-weight:800;white-space:nowrap}
.kpl-roster td.acts{white-space:nowrap}.kpl-roster td.acts>button+button{margin-left:4px}
.kpl-roster .mvbtn{display:inline-flex;align-items:center;gap:4px;height:28px;padding:0 10px;border-radius:8px;border:1px solid #93c5fd;background:var(--kdn-surface,#fff);color:#1d4ed8;font:inherit;font-size:12.5px;font-weight:800;cursor:pointer;white-space:nowrap}
.kpl-roster .mvbtn.on{background:#2563eb;color:#fff}.kpl-roster .mvbtn:disabled{opacity:.4;cursor:not-allowed}
.kpl-ctabs{display:grid;grid-template-columns:repeat(auto-fill,minmax(92px,1fr));gap:6px}
.kpl-ctabs button{display:grid;justify-items:center;gap:1px;padding:8px 6px;border-radius:12px;border:1.5px solid var(--kdn-line,#d5dbe3);background:var(--kdn-surface,#fff);color:var(--kdn-ink,#111827);font:inherit;cursor:pointer}
.kpl-ctabs button b{font-size:15.5px}.kpl-ctabs button small{font-size:11.5px;color:var(--kdn-muted,#64748b)}
.kpl-ctabs .dots{display:flex;gap:3px;min-height:16px}.kpl-ctabs .dots i{display:grid;place-items:center;min-width:16px;height:16px;padding:0 4px;border-radius:99px;font-style:normal;font-size:10px;font-weight:800;color:#fff}
.kpl-ctabs .dots i.bad{background:#dc2626}.kpl-ctabs .dots i.warn{background:#d97706}.kpl-ctabs .dots i.mv{background:#2563eb}
.kpl-ctabs button.on{border-color:var(--kdn-accent,#2563eb);background:color-mix(in srgb,var(--kdn-accent,#2563eb) 9%,var(--kdn-surface,#fff))}
.kpl-find{display:flex;align-items:center;gap:8px;max-width:420px;height:38px;padding:0 12px;border-radius:10px;border:1px solid var(--kdn-line,#d5dbe3);background:var(--kdn-surface,#fff);color:var(--kdn-muted,#64748b)}
.kpl-find input{flex:1;min-width:0;border:0;outline:0;background:transparent;font:inherit;font-size:14px;color:var(--kdn-ink,#111827)}
.kpl-class{display:grid;gap:10px;padding:14px 18px;border-radius:16px;border:1px solid var(--kdn-line,#e2e8f0);background:var(--kdn-surface,#fff)}
.kpl-class .hd{display:flex;flex-wrap:wrap;align-items:baseline;gap:4px 12px}.kpl-class .hd b{font-size:18px}.kpl-class .hd span{font-size:13.5px;color:var(--kdn-ink-soft,#334155)}
.kpl-class .ob{margin:0;display:flex;flex-wrap:wrap;align-items:center;gap:6px;font-size:13px}.kpl-class .ob b{font-size:12.5px;color:var(--kdn-muted,#64748b);margin-right:2px}
.kpl-class .ob span{padding:2px 10px;border-radius:99px;background:#ede9fe;color:#6d28d9;font-weight:700}.kpl-class .ob span.nil{background:var(--kdn-surface-2,#f1f5f9);color:var(--kdn-muted,#64748b)}
.kpl-class .checks{display:flex;flex-wrap:wrap;align-items:center;gap:6px}.kpl-class .checks>small{font-size:12.5px;font-weight:800;color:var(--kdn-muted,#64748b);margin-right:4px}
.kpl-class .checks button{display:inline-flex;align-items:center;gap:5px;height:32px;padding:0 12px;border-radius:99px;border:1px dashed var(--kdn-line,#cbd5e1);background:transparent;color:var(--kdn-ink-soft,#334155);font:inherit;font-size:13px;font-weight:700;cursor:pointer}
.kpl-class .checks button.on{border-style:solid;border-color:#d97706;background:#fffbeb;color:#b45309}.kpl-class .checks button.mine{background:#d97706;color:#fff}
.kpl-class .checks button small{font-size:11px;font-weight:800}
.kpl-legend{display:flex;flex-wrap:wrap;align-items:center;gap:6px}.kpl-legend small{font-size:12.5px;color:var(--kdn-muted,#64748b);margin-left:4px}
.kpl .fl{display:inline-flex;align-items:center;gap:3px;height:28px;padding:0 10px;border-radius:99px;border:1px dashed var(--kdn-line,#cbd5e1);background:transparent;color:var(--kdn-muted,#64748b);font:inherit;font-size:12.5px;font-weight:700;cursor:pointer;white-space:nowrap}
.kpl-legend .fl{cursor:default;border-style:solid}.kpl .fl.on{border-style:solid}.kpl .fl small{font-size:10.5px;font-weight:800}
.kpl .fl.t-good.on,.kpl-legend .fl.t-good{border-color:#16a34a;color:#15803d;background:#f0fdf4}.kpl .fl.t-warn.on,.kpl-legend .fl.t-warn{border-color:#d97706;color:#b45309;background:#fffbeb}
.kpl .fl.t-info.on,.kpl-legend .fl.t-info{border-color:#2563eb;color:#1d4ed8;background:#eff6ff}.kpl .fl.t-bad.on,.kpl-legend .fl.t-bad{border-color:#dc2626;color:#b91c1c;background:#fef2f2}
.kpl .fl.mine.t-good{background:#16a34a;color:#fff}.kpl .fl.mine.t-warn{background:#d97706;color:#fff}.kpl .fl.mine.t-info{background:#2563eb;color:#fff}.kpl .fl.mine.t-bad{background:#dc2626;color:#fff}
.kpl-roster .flags{display:flex;flex-wrap:wrap;gap:4px}
.kpl-roster .memo{display:inline-flex;align-items:center;gap:3px;height:28px;padding:0 8px;border-radius:8px;border:1px solid var(--kdn-line,#d5dbe3);background:var(--kdn-surface,#fff);color:var(--kdn-muted,#64748b);cursor:pointer}.kpl-roster .memo.has{color:#1d4ed8;border-color:#93c5fd}.kpl-roster .memo small{font-size:11px;font-weight:800}
.kpl-roster tr.sub-row>td{background:var(--kdn-surface-2,#f8fafc)}
.kpl-move{display:grid;gap:10px;padding:4px 2px}
.kpl-move .hd{display:flex;flex-wrap:wrap;align-items:baseline;gap:4px 10px}.kpl-move .hd b{font-size:15px}.kpl-move .hd span{font-weight:800;color:#1d4ed8}.kpl-move .hd small{font-size:12.5px;color:var(--kdn-muted,#64748b)}
.kpl-move .hd .x{margin-left:auto;border:0;background:transparent;color:var(--kdn-muted,#64748b);cursor:pointer}
.kpl-move .tgts{display:flex;flex-wrap:wrap;gap:6px}
.kpl-move .tgts button{display:grid;justify-items:center;gap:1px;min-width:74px;padding:7px 10px;border-radius:11px;border:1.5px solid #93c5fd;background:var(--kdn-surface,#fff);color:var(--kdn-ink,#111827);font:inherit;cursor:pointer}
.kpl-move .tgts button b{font-size:15px}.kpl-move .tgts button small{font-size:11.5px;color:var(--kdn-muted,#64748b)}.kpl-move .tgts button em{font-style:normal;font-size:10.5px;font-weight:800;color:#b91c1c}
.kpl-move .tgts button.on{background:#2563eb;border-color:#2563eb;color:#fff}.kpl-move .tgts button.on small,.kpl-move .tgts button.on em{color:#fff}.kpl-move .tgts button.clash:not(.on){border-color:#fca5a5}
.kpl-move .swap{display:grid;gap:8px}.kpl-move .opt{display:flex;flex-wrap:wrap;align-items:center;gap:8px}.kpl-move .opt small{font-size:12.5px;color:var(--kdn-muted,#64748b)}
.kpl-move .sh{font-size:13.5px}.kpl-move .sh small{font-weight:600;color:var(--kdn-muted,#64748b);margin-left:6px}
.kpl-move ul{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:6px;max-height:280px;overflow:auto}
.kpl-move li{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:6px 8px 6px 12px;border-radius:10px;background:var(--kdn-surface,#fff);border:1px solid var(--kdn-line,#e2e8f0)}
.kpl-move li.clash{border-color:#fca5a5;background:#fff7f7}.kpl-move li small{font-size:12px;color:var(--kdn-muted,#64748b)}
.kpl-memos{display:grid;gap:6px}.kpl-memos ul{list-style:none;margin:0;padding:0;display:grid;gap:4px}
.kpl-memos li{display:flex;flex-wrap:wrap;align-items:baseline;gap:4px 8px;padding:6px 10px;border-radius:9px;background:var(--kdn-surface,#fff);border:1px solid var(--kdn-line,#e2e8f0);font-size:13.5px}
.kpl-memos li small{font-size:11.5px;color:var(--kdn-muted,#64748b)}.kpl-memos li span{flex:1 1 100%}.kpl-memos li button{margin-left:auto;border:0;background:transparent;color:var(--kdn-muted,#64748b);cursor:pointer}
.kpl-memos .new{display:flex;gap:6px}.kpl-memos .new input{flex:1;min-width:0;height:36px;padding:0 10px;border-radius:9px;border:1px solid var(--kdn-line,#d5dbe3);background:var(--kdn-surface,#fff);color:var(--kdn-ink,#111827);font:inherit;font-size:13.5px}
@media (max-width:760px){.kpl-roster th:nth-child(4),.kpl-roster td:nth-child(4){display:none}.kpl-students{grid-template-columns:1fr}.kpl-roster{font-size:13px}.kpl-roster td,.kpl-roster th{padding:8px 6px}}
.kpl-csum th{text-align:center!important}.kpl-csum th:last-child{text-align:left!important}
.kpl-mvt th{text-align:center!important}.kpl-mvt th:nth-child(2),.kpl-mvt th:nth-child(4){text-align:left!important}

/* ── 반별 명단 새 디자인 ── */
.kpl-ctabs{grid-template-columns:repeat(auto-fill,minmax(104px,1fr))!important;gap:8px!important}
.kpl-ctabs button{justify-items:stretch!important;gap:6px!important;padding:10px 12px!important;text-align:left;border-radius:14px!important}
.kpl-ctabs .top{display:flex;align-items:center;justify-content:space-between;gap:4px}.kpl-ctabs .top b{font-size:17px}
.kpl-ctabs .top em{font-style:normal;padding:1px 7px;border-radius:99px;font-size:10.5px;font-weight:800;color:#fff;white-space:nowrap}
.kpl-ctabs .top em.bad{background:#dc2626}.kpl-ctabs .top em.warn{background:#d97706}.kpl-ctabs .top em.mv{background:#2563eb}
.kpl-ctabs .gbar{display:block;height:6px;border-radius:99px;background:#f9a8d4;overflow:hidden}.kpl-ctabs .gbar i{display:block;height:100%;background:#60a5fa}
.kpl-ctabs .sub{font-size:12.5px;font-weight:800;color:var(--kdn-ink-soft,#334155)}.kpl-ctabs .sub small{font-weight:600;color:var(--kdn-muted,#64748b);margin-left:2px}
.kpl-ctabs button.on{box-shadow:0 0 0 3px color-mix(in srgb,var(--kdn-accent,#2563eb) 18%,transparent)}
.kpl-split{display:grid;grid-template-columns:minmax(260px,300px) minmax(0,1fr);gap:16px;align-items:start}
@media (max-width:980px){.kpl-split{grid-template-columns:1fr}}
.kpl-cside{position:sticky;top:76px;display:grid;gap:14px;padding:16px;border-radius:16px;border:1px solid var(--kdn-line,#e2e8f0);background:var(--kdn-surface,#fff)}
@media (max-width:980px){.kpl-cside{position:static}}
.kpl-cside .hd{display:flex;align-items:baseline;justify-content:space-between}.kpl-cside .hd b{font-size:20px}.kpl-cside .hd span{font-size:14px;font-weight:800;color:var(--kdn-muted,#64748b)}
.kpl-cside .stats{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.kpl-cside .stats>div{display:grid;gap:1px;padding:9px 11px;border-radius:11px;background:var(--kdn-surface-2,#f4f6fa)}
.kpl-cside .stats small{font-size:11.5px;font-weight:700;color:var(--kdn-muted,#64748b)}.kpl-cside .stats b{font-size:16px;font-variant-numeric:tabular-nums}
.kpl-cside .stats .warn{background:#fffbeb}.kpl-cside .stats .warn b{color:#b45309}.kpl-cside .stats .bad{background:#fef2f2}.kpl-cside .stats .bad b{color:#b91c1c}
.kpl-cside .sec{display:grid;gap:6px}.kpl-cside .sec>small{font-size:12px;font-weight:800;color:var(--kdn-muted,#64748b)}.kpl-cside .sec>small em{font-style:normal;font-weight:600;margin-left:4px}
.kpl-cside .ob{margin:0;display:flex;flex-wrap:wrap;gap:4px}.kpl-cside .ob span{padding:3px 10px;border-radius:99px;background:#ede9fe;color:#6d28d9;font-size:12.5px;font-weight:700}.kpl-cside .ob span.nil{background:var(--kdn-surface-2,#f1f5f9);color:var(--kdn-muted,#64748b)}
.kpl-cside .checks{display:flex;flex-wrap:wrap;gap:5px}
.kpl-cside .checks button{display:inline-flex;align-items:center;gap:4px;height:30px;padding:0 10px;border-radius:99px;border:1px dashed var(--kdn-line,#cbd5e1);background:transparent;color:var(--kdn-ink-soft,#334155);font:inherit;font-size:12.5px;font-weight:700;cursor:pointer}
.kpl-cside .checks button.on{border-style:solid;border-color:#d97706;background:#fffbeb;color:#b45309}.kpl-cside .checks button.mine{background:#d97706;border-color:#d97706;color:#fff}
.kpl-cside .checks button small{font-size:10.5px;font-weight:800}
.kpl-cside .kpl-memos .new{flex-direction:column}.kpl-cside .kpl-memos .new .kpl-btn{align-self:flex-end;min-height:32px}
.kpl-slist{display:grid;gap:10px;min-width:0}
.kpl-slist .tools{display:flex;flex-wrap:wrap;gap:8px 12px;align-items:center;justify-content:space-between}.kpl-slist .kpl-find{flex:1 1 260px;max-width:none}
.kpl-slist .legend{display:flex;flex-wrap:wrap;gap:4px}.kpl-slist .legend .fl{cursor:default;height:26px;font-size:12px}
.kpl-slist .rows{list-style:none;margin:0;padding:0;display:grid;border-radius:16px;border:1px solid var(--kdn-line,#e2e8f0);background:var(--kdn-surface,#fff);overflow:hidden}
.kpl-slist .rows>li{border-bottom:1px solid var(--kdn-line,#eef2f7)}.kpl-slist .rows>li:last-child{border-bottom:0}
.kpl-slist .row{display:grid;grid-template-columns:auto 56px minmax(120px,190px) minmax(0,1fr) auto;align-items:center;gap:10px;min-height:50px;padding:6px 14px}
.kpl-slist .row:not(:has(.ncls)){grid-template-columns:56px minmax(120px,190px) minmax(0,1fr) auto}
.kpl-slist .ncls{font-weight:800;color:var(--kdn-accent,#2563eb);font-size:13.5px}
.kpl-slist .no{font-size:13px;font-weight:700;color:var(--kdn-muted,#64748b);font-variant-numeric:tabular-nums}
.kpl-slist .nm{display:flex;align-items:center;gap:6px;min-width:0}.kpl-slist .nm b{font-size:15px;white-space:nowrap}
.kpl-slist .g{font-style:normal;display:inline-grid;place-items:center;width:20px;height:20px;border-radius:6px;font-size:11px;font-weight:800}.kpl-slist .g.m{background:#dbeafe;color:#1d4ed8}.kpl-slist .g.f{background:#fce7f3;color:#be185d}
.kpl-slist .tags{display:flex;flex-wrap:wrap;gap:4px;min-width:0}
.kpl-slist .memo-n{display:inline-flex;align-items:center;gap:3px;height:24px;padding:0 8px;border-radius:99px;background:#eff6ff;color:#1d4ed8;font-size:11.5px;font-weight:800}
.kpl-slist .tags .fl{height:24px;font-size:11.5px;cursor:default}
.kpl-slist .acts{display:flex;gap:4px;white-space:nowrap}
.kpl-slist .act{display:inline-flex;align-items:center;gap:4px;height:30px;padding:0 10px;border-radius:9px;border:1px solid var(--kdn-line,#d5dbe3);background:var(--kdn-surface,#fff);color:var(--kdn-ink-soft,#334155);font:inherit;font-size:12.5px;font-weight:800;cursor:pointer}
.kpl-slist .act.on{background:var(--kdn-ink,#111827);border-color:var(--kdn-ink,#111827);color:var(--kdn-surface,#fff)}
.kpl-slist .act.mv{border-color:#93c5fd;color:#1d4ed8}.kpl-slist .act.mv.on{background:#2563eb;border-color:#2563eb;color:#fff}.kpl-slist .act:disabled{opacity:.35;cursor:not-allowed}
.kpl-slist li.miss .row{background:#fef2f2}.kpl-slist li.moved .row{box-shadow:inset 4px 0 0 #2563eb}.kpl-slist li.active .row{background:color-mix(in srgb,var(--kdn-accent,#2563eb) 7%,var(--kdn-surface,#fff))}
.kpl-slist .panel{display:grid;gap:10px;padding:12px 14px 14px;background:var(--kdn-surface-2,#f8fafc);border-top:1px dashed var(--kdn-line,#e2e8f0)}
.kpl-slist .panel .flags{display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:6px}
.kpl .fl.big{height:auto;padding:8px 12px;border-radius:12px;justify-content:flex-start;text-align:left;white-space:normal;background:var(--kdn-surface,#fff)}
.kpl .fl.big span{display:grid;gap:1px}.kpl .fl.big b{font-size:13.5px}.kpl .fl.big small{font-size:11.5px;font-weight:600;opacity:.85}
@media (max-width:760px){.kpl-slist .row,.kpl-slist .row:not(:has(.ncls)){grid-template-columns:44px minmax(0,1fr) auto;row-gap:4px}.kpl-slist .tags{grid-column:2/4;grid-row:2}.kpl-slist .ncls{display:none}}

/* 구분선 대신 카드형 줄 */
.kpl-slist .rows{gap:6px;border:0!important;background:transparent!important;overflow:visible!important;border-radius:0!important}
.kpl-slist .rows>li{border:1px solid var(--kdn-line,#e5e9f0)!important;border-radius:12px;background:var(--kdn-surface,#fff);overflow:hidden;transition:border-color .12s,box-shadow .12s}
.kpl-slist .rows>li:hover{border-color:color-mix(in srgb,var(--kdn-accent,#2563eb) 35%,var(--kdn-line,#e5e9f0))}
.kpl-slist .rows>li.active{border-color:var(--kdn-accent,#2563eb)!important;box-shadow:0 0 0 3px color-mix(in srgb,var(--kdn-accent,#2563eb) 14%,transparent)}
.kpl-slist .rows>li.miss{border-color:#fca5a5!important}
.kpl-slist .rows>li.moved{box-shadow:inset 4px 0 0 #2563eb}.kpl-slist li.moved .row{box-shadow:none!important}
.kpl-slist .panel{border-top:1px solid var(--kdn-line,#eef2f7)!important}
/* 필터 */
.kpl .fl.t-mv.on,.kpl-legend .fl.t-mv{border-color:#7c3aed;color:#6d28d9;background:#f5f3ff}.kpl .fl.mine.t-mv{background:#7c3aed;color:#fff}
.kpl-filter button.t-mv{color:#6d28d9;border-color:#ddd6fe}.kpl-filter button.t-mv.on{background:#7c3aed}
.kpl-grid th.fh.t-mv{color:#6d28d9}.kpl-grid .ck.on.t-mv{border-color:#7c3aed;background:#ede9fe;color:#6d28d9}.kpl-grid .ck.mine.t-mv{background:#7c3aed;color:#fff}
.kpl-students article.t-mv{border-left-color:#7c3aed}

.kpl-filter{display:flex;flex-wrap:wrap;align-items:center;gap:6px;padding:8px 10px;border-radius:12px;background:var(--kdn-surface,#fff);border:1px solid var(--kdn-line,#e5e9f0)}
.kpl-modal .box.prn{display:grid;gap:12px;width:min(460px,100%)}.kpl-modal .box.prn .t{display:flex;align-items:center;gap:8px;font-size:17px}
.kpl-modal .box.prn .opt{display:grid;gap:6px}.kpl-modal .box.prn .opt>small{font-size:12.5px;font-weight:800;color:var(--kdn-muted,#64748b)}
.kpl-modal .box.prn .seg{display:grid;grid-template-columns:1fr 1fr;gap:4px;padding:3px;border-radius:11px;background:var(--kdn-surface-2,#eef2f7)}.kpl-modal .box.prn .seg button{min-height:36px;border-radius:9px;border:0;background:transparent;font:inherit;font-weight:700;color:var(--kdn-muted,#64748b);cursor:pointer}.kpl-modal .box.prn .seg button.on{background:var(--kdn-surface,#fff);color:var(--kdn-ink,#111827);box-shadow:0 1px 3px rgba(15,23,42,.12)}
.kpl-modal .box.prn .cks{display:grid;gap:6px}.kpl-modal .box.prn .cks label{display:flex;align-items:center;gap:8px;font-size:14px}.kpl-modal .box.prn .cks input{width:16px;height:16px;accent-color:#2563eb}
.kpl-modal .box.prn p{margin:0;font-size:13px;color:var(--kdn-muted,#64748b)}.kpl-modal .box.prn .ft{display:flex;justify-content:flex-end;gap:8px}
.kpl-filter.multi{display:grid;gap:6px;padding:10px 12px}
.kpl-filter.multi .fhd{display:flex;flex-wrap:wrap;align-items:center;gap:4px 10px}.kpl-filter.multi .fhd b{font-size:14px}.kpl-filter.multi .fhd small{font-size:12px;color:var(--kdn-muted,#64748b)}
.kpl-filter.multi .fhd .cnt{margin-left:auto;padding:2px 10px;border-radius:99px;background:#2563eb;color:#fff;font-size:12.5px;font-weight:800}.kpl-filter.multi .fhd .cnt.mute{background:var(--kdn-surface-2,#eef2f7);color:var(--kdn-ink-soft,#334155)}
.kpl-filter.multi .fhd .reset{height:28px;padding:0 10px;font-size:12.5px;font-weight:800;color:#b91c1c;border-color:#fecaca}
.kpl-filter.multi .frow{display:flex;flex-wrap:wrap;align-items:center;gap:6px;padding-top:6px;border-top:1px dashed var(--kdn-line,#e5e9f0)}
.kpl-filter.multi .frow>small{flex:0 0 64px;font-size:12px;font-weight:800;color:var(--kdn-muted,#64748b)}
@media (max-width:560px){.kpl-filter.multi .frow>small{flex-basis:100%}}
.kpl-filter>small{font-size:12px;font-weight:800;color:var(--kdn-muted,#64748b);margin-right:2px}
.kpl-filter button{display:inline-flex;align-items:center;gap:5px;height:30px;padding:0 11px;border-radius:99px;border:1px solid var(--kdn-line,#d5dbe3);background:var(--kdn-surface,#fff);color:var(--kdn-ink-soft,#334155);font:inherit;font-size:12.5px;font-weight:700;cursor:pointer}
.kpl-filter button b{font-size:11.5px;font-weight:800;color:var(--kdn-muted,#64748b)}
.kpl-filter button:disabled{opacity:.4;cursor:default}
.kpl-filter button.t-good{color:#15803d;border-color:#bbf7d0}.kpl-filter button.t-warn{color:#b45309;border-color:#fde68a}.kpl-filter button.t-info{color:#1d4ed8;border-color:#bfdbfe}.kpl-filter button.t-bad{color:#b91c1c;border-color:#fecaca}
.kpl-filter button.on{color:#fff!important;border-color:transparent}.kpl-filter button.on b{color:#fff}
.kpl-filter button.all.on,.kpl-filter button.t-mute.on{background:var(--kdn-ink,#111827)}.kpl-filter button.t-good.on{background:#16a34a}.kpl-filter button.t-warn.on{background:#d97706}.kpl-filter button.t-info.on{background:#2563eb}.kpl-filter button.t-bad.on{background:#dc2626}

/* 조합 우려 상대 */
.kpl .fl.hot{border-color:#dc2626!important;background:#fef2f2!important;color:#b91c1c!important}
.kpl .fl em{font-style:normal;margin-left:4px;padding:0 6px;border-radius:99px;background:#dc2626;color:#fff;font-size:10.5px;font-weight:800}
.kpl-combo{display:grid;gap:6px;padding:10px 12px;border-radius:12px;background:#fffbeb;border:1px solid #fde68a}
.kpl-combo>b{font-size:13.5px;color:#92400e}.kpl-combo>b small{margin-left:6px;font-weight:600;color:#a16207}
.kpl-combo .list{display:flex;flex-wrap:wrap;gap:6px}
.kpl-combo .list>span{display:inline-flex;align-items:center;gap:6px;height:32px;padding:0 6px 0 12px;border-radius:99px;background:var(--kdn-surface,#fff);border:1px solid #fde68a;font-size:13px}
.kpl-combo .list>span small{font-size:11.5px;color:var(--kdn-muted,#64748b)}.kpl-combo .list>span i{font-style:normal;font-size:11px;font-weight:800;color:#15803d}
.kpl-combo .list>span em{font-style:normal;font-size:11px;font-weight:800;padding:1px 7px;border-radius:99px;background:#dc2626;color:#fff}
.kpl-combo .list>span.same{border-color:#fca5a5;background:#fef2f2}
.kpl-combo .list button{display:grid;place-items:center;width:20px;height:20px;border:0;border-radius:50%;background:transparent;color:var(--kdn-muted,#64748b);cursor:pointer}
.kpl-combo .find{display:flex;align-items:center;gap:6px;height:34px;padding:0 10px;border-radius:9px;border:1px solid #fde68a;background:var(--kdn-surface,#fff);color:#a16207}
.kpl-combo .find input{flex:1;min-width:0;border:0;outline:0;background:transparent;font:inherit;font-size:13.5px;color:var(--kdn-ink,#111827)}
.kpl-combo .hits{display:flex;flex-wrap:wrap;gap:6px}
.kpl-combo .hits button{display:grid;gap:0;padding:6px 10px;border-radius:10px;border:1px solid var(--kdn-line,#e2e8f0);background:var(--kdn-surface,#fff);text-align:left;font:inherit;cursor:pointer}
.kpl-combo .hits button b{font-size:13px}.kpl-combo .hits button small{font-size:11.5px;color:var(--kdn-muted,#64748b)}.kpl-combo .hits button:hover{border-color:#d97706}
.kpl-cside .kpl-memos .new input{flex:none;height:38px}

/* ── 반별 명단 v3: 현황 목록 · 표시 열 표 ── */
.kpl-split2{display:grid;grid-template-columns:280px minmax(0,1fr);gap:16px;align-items:start}
@media (max-width:1000px){.kpl-split2{grid-template-columns:1fr}}
.kpl-side2{position:sticky;top:76px;display:grid;border-radius:16px;border:1px solid var(--kdn-line,#e2e8f0);background:var(--kdn-surface,#fff);overflow:hidden}
@media (max-width:1000px){.kpl-side2{position:static}}
.kpl-side2>header{display:flex;align-items:baseline;justify-content:space-between;padding:14px 16px 10px}.kpl-side2>header b{font-size:19px}.kpl-side2>header span{font-size:15px;font-weight:800;color:var(--kdn-ink-soft,#334155)}
.kpl-side2 .gender{display:grid;grid-template-columns:auto 1fr auto;align-items:center;gap:8px;padding:0 16px 12px;font-size:12.5px;font-weight:800}
.kpl-side2 .gender .m{color:#1d4ed8}.kpl-side2 .gender .f{color:#be185d}
.kpl-side2 .gender .bar{height:8px;border-radius:99px;background:#f9a8d4;overflow:hidden}.kpl-side2 .gender .bar i{display:block;height:100%;background:#60a5fa}
.kpl-side2 .stat-list{border-top:1px solid var(--kdn-line,#eef1f5)}
.kpl-side2 .st-row{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:10px 16px;border-bottom:1px solid var(--kdn-line,#eef1f5);font-size:13.5px}
.kpl-side2 .st-row span{color:var(--kdn-ink-soft,#334155)}.kpl-side2 .st-row b{font-size:14.5px;font-variant-numeric:tabular-nums;white-space:nowrap}
.kpl-side2 .st-row.warn{background:#fffbeb}.kpl-side2 .st-row.warn b{color:#b45309}
.kpl-side2 .st-row.bad{background:#fef2f2}.kpl-side2 .st-row.bad b{color:#b91c1c}
.kpl-side2 .st-row.info b{color:#1d4ed8}
.kpl-side2 .blk{display:grid;gap:8px;padding:12px 16px;border-bottom:1px solid var(--kdn-line,#eef1f5)}.kpl-side2 .blk:last-child{border-bottom:0}
.kpl-side2 h5{margin:0;font-size:12.5px;font-weight:800;color:var(--kdn-muted,#64748b)}.kpl-side2 h5 small{font-weight:600;margin-left:4px}
.kpl-side2 .ob{display:flex;flex-wrap:wrap;gap:4px}.kpl-side2 .ob span{padding:3px 10px;border-radius:99px;background:#ede9fe;color:#6d28d9;font-size:12.5px;font-weight:700}
.kpl-side2 .nil{margin:0;font-size:13px;color:var(--kdn-muted,#64748b)}
.kpl-side2 .chk{list-style:none;margin:0;padding:0;display:grid;gap:2px}
.kpl-side2 .chk button{display:grid;grid-template-columns:20px minmax(0,1fr);column-gap:8px;align-items:center;width:100%;padding:6px 8px;border:0;border-radius:8px;background:transparent;text-align:left;font:inherit;font-size:13.5px;color:var(--kdn-ink,#111827);cursor:pointer}
.kpl-side2 .chk button:hover{background:var(--kdn-surface-2,#f4f6fa)}
.kpl-side2 .chk i{display:grid;place-items:center;width:18px;height:18px;border-radius:5px;border:1.5px solid #cbd5e1;font-style:normal;font-size:12px;font-weight:900;color:#fff}
.kpl-side2 .chk button.on i{border-color:#d97706}.kpl-side2 .chk button.mine i{background:#d97706;border-color:#d97706}
.kpl-side2 .chk button.on span{font-weight:800;color:#b45309}
.kpl-side2 .chk small{grid-column:2;font-size:11.5px;color:var(--kdn-muted,#64748b)}
.kpl-side2 .kpl-memos .new{flex-direction:column}.kpl-side2 .kpl-memos .new input{flex:none;height:38px}.kpl-side2 .kpl-memos .new .kpl-btn{align-self:flex-end;min-height:32px}
.kpl-tbl{display:grid;gap:10px;min-width:0}
.kpl-tbl .scroll{overflow-x:auto;border-radius:14px;border:1px solid var(--kdn-line,#e2e8f0);background:var(--kdn-surface,#fff)}
.kpl-grid{width:100%;border-collapse:collapse;font-size:14px;min-width:0}
.kpl-grid th{position:sticky;top:0;z-index:1;padding:9px 8px;background:var(--kdn-surface-2,#f6f8fb);border-bottom:1px solid var(--kdn-line,#e2e8f0);font-size:12.5px;font-weight:800;color:var(--kdn-ink-soft,#334155);text-align:left;white-space:nowrap}
.kpl-grid th.fh{width:84px}.kpl-grid th.fh small{display:inline-block;margin-left:4px;padding:0 6px;border-radius:99px;background:var(--kdn-surface,#fff);font-size:11px}
.kpl-grid th.fh.t-good{color:#15803d}.kpl-grid th.fh.t-warn{color:#b45309}.kpl-grid th.fh.t-info{color:#1d4ed8}.kpl-grid th.fh.t-bad{color:#b91c1c}
.kpl-grid td{padding:7px 8px;border-bottom:1px solid var(--kdn-line,#eef1f5);vertical-align:middle;height:46px}
.kpl-grid tbody tr:hover>td{background:color-mix(in srgb,var(--kdn-accent,#2563eb) 3%,var(--kdn-surface,#fff))}
.kpl-grid tr.miss>td{background:#fef2f2}.kpl-grid tr.active>td{background:color-mix(in srgb,var(--kdn-accent,#2563eb) 7%,var(--kdn-surface,#fff))}
.kpl-grid .c{text-align:center}.kpl-grid td.no{font-size:13px;font-weight:700;color:var(--kdn-muted,#64748b);font-variant-numeric:tabular-nums;width:76px}
.kpl-grid td.nm{white-space:normal;text-align:left!important;min-width:150px}.kpl-grid td.nm .nl{display:flex;align-items:center;gap:6px;white-space:nowrap}.kpl-grid td.nm .tags{display:flex;flex-wrap:wrap;gap:4px;margin-top:4px}.kpl-grid td.nm .tags>*{margin-left:0!important;font-size:11.5px!important;padding:1px 7px!important}.kpl-grid td.nm b{font-size:14.5px}
.kpl-grid .g{font-style:normal;display:inline-grid;place-items:center;width:20px;height:20px;margin-left:6px;border-radius:6px;font-size:11px;font-weight:800;vertical-align:1px}.kpl-grid .g.m{background:#dbeafe;color:#1d4ed8}.kpl-grid .g.f{background:#fce7f3;color:#be185d}
.kpl-grid td.nm .nmb{border:0;background:transparent;padding:0;font:inherit;font-size:14.5px;font-weight:800;color:var(--kdn-ink,#111827);cursor:pointer;text-decoration:underline dotted #94a3b8;text-underline-offset:4px}.kpl-grid td.nm .nmb:hover,.kpl-grid td.nm .nmb.on{color:#1d4ed8;text-decoration-color:#1d4ed8}
.kpl-grid td button.st{border:0;cursor:pointer;font-family:inherit;font-size:12px;font-weight:800;line-height:1.5}
.kpl-grid .panel2.sepp{padding:12px 14px;border-radius:12px;border:1.5px solid #f59e0b;background:#fffdf5;text-align:left}
.kpl-grid .panel2.sepp .ph{display:flex;align-items:baseline;gap:8px}.kpl-grid .panel2.sepp .ph b{font-size:15.5px}.kpl-grid .panel2.sepp .ph small{font-size:12.5px;color:var(--kdn-muted,#64748b)}.kpl-grid .panel2.sepp .ph .x{margin-left:auto;border:0;background:transparent;cursor:pointer;color:var(--kdn-muted,#64748b)}
.kpl-grid .panel2.sepp .sec{display:grid;gap:6px}.kpl-grid .panel2.sepp h6{margin:0;font-size:13.5px;font-weight:800}.kpl-grid .panel2.sepp h6 small{font-weight:600;color:var(--kdn-muted,#64748b);margin-left:6px}
.kpl-grid .sept{width:100%;border-collapse:collapse;background:var(--kdn-surface,#fff);border:1px solid #cbd5e1!important;border-radius:10px;overflow:hidden;font-size:14px}
.kpl-grid .sept th{position:static;padding:7px 10px!important;background:#f1f5f9;font-size:12.5px;border-bottom:1.5px solid #94a3b8!important}.kpl-grid .sept td{height:auto!important;padding:7px 10px!important}.kpl-grid .sept th+th,.kpl-grid .sept td+td{border-left:1px solid #e2e8f0!important}
.kpl-grid .sept tr.same td{background:#fef2f2}.kpl-grid .sept td.rs{font-size:13px;color:var(--kdn-ink-soft,#334155);white-space:normal}
.kpl-grid .sept .lv{padding:1px 8px;border-radius:6px;background:#fef3c7;color:#92400e;font-size:12px;font-weight:800;white-space:nowrap}
.kpl-grid .panel2.sepp .chips{display:flex;flex-wrap:wrap;gap:6px}.kpl-grid .panel2.sepp .chips span{display:inline-flex;align-items:center;gap:4px;padding:3px 10px;border-radius:99px;border:1px solid #fde68a;background:#fffbeb;color:#92400e;font-size:13px;font-weight:700}.kpl-grid .panel2.sepp .chips span.hot{border-color:#fca5a5;background:#fee2e2;color:#b91c1c}.kpl-grid .panel2.sepp .chips span.grp{border-color:#ddd6fe;background:#f5f3ff;color:#6d28d9}
.kpl-grid .panel2.sepp .act{display:flex;justify-content:flex-end}.kpl-grid .panel2.sepp .act .mvb{display:inline-flex;align-items:center;gap:4px;height:34px;padding:0 14px;border-radius:9px;border:1px solid #93c5fd;background:var(--kdn-surface,#fff);color:#1d4ed8;font:inherit;font-weight:800;cursor:pointer}
.kpl-grid td .rst{display:flex;align-items:center;justify-content:center;gap:3px;margin:4px auto 0;height:26px;padding:0 9px;border-radius:8px;border:1px solid #c4b5fd;background:#f5f3ff;color:#6d28d9;font:inherit;font-size:12px;font-weight:800;cursor:pointer;white-space:nowrap}.kpl-grid td .rst:hover{background:#7c3aed;border-color:#7c3aed;color:#fff}
.kpl-grid .panel2.sepp .act{gap:8px}.kpl-grid .panel2.sepp .act .rst2{border-color:#c4b5fd;color:#6d28d9;background:#f5f3ff}
.kpl-noinfo{display:flex;flex-wrap:wrap;align-items:center;gap:10px 12px;padding:12px 16px;border-radius:14px;border:1.5px solid #fcd34d;background:#fffbeb;color:#92400e}.kpl-noinfo>div{flex:1 1 320px;display:grid;gap:2px}.kpl-noinfo b{font-size:14.5px}.kpl-noinfo small{font-size:13px;color:#78350f;line-height:1.5}
.kpl-side2 .tiles{display:grid;grid-template-columns:1fr 1fr;gap:6px;padding:10px 12px;border-top:1px solid var(--kdn-line,#eef1f5);border-bottom:1px solid var(--kdn-line,#eef1f5)}.kpl-side2 .tiles h6{grid-column:1/-1;margin:4px 2px 0;font-size:11.5px;font-weight:800;color:var(--kdn-muted,#64748b)}
.kpl-side2 .tile{display:grid;gap:0;padding:6px 9px;border-radius:9px;background:var(--kdn-surface-2,#f6f8fb);border:1px solid transparent;min-width:0}.kpl-side2 .tile small{font-size:11.5px;color:var(--kdn-ink-soft,#475569);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.kpl-side2 .tile b{font-size:17px;font-weight:800;line-height:1.2;font-variant-numeric:tabular-nums}.kpl-side2 .tile b em{font-style:normal;font-size:11.5px;font-weight:700;color:var(--kdn-muted,#64748b);margin-left:2px}
.kpl-side2 .tile.bad{background:#fef2f2;border-color:#fecaca}.kpl-side2 .tile.bad b{color:#b91c1c}.kpl-side2 .tile.warn{background:#fffbeb;border-color:#fde68a}.kpl-side2 .tile.warn b{color:#b45309}.kpl-side2 .tile.good b{color:#15803d}
.kpl-side2 .blk.row{display:flex;flex-wrap:wrap;align-items:center;gap:6px 10px}
.kpl-side2 .fold{padding:0!important}.kpl-side2 .fold summary{display:flex;flex-wrap:wrap;align-items:center;gap:5px;padding:11px 16px;cursor:pointer;list-style:none}.kpl-side2 .fold summary::-webkit-details-marker{display:none}.kpl-side2 .fold summary::after{content:"▾";margin-left:auto;color:var(--kdn-muted,#94a3b8);font-size:12px}.kpl-side2 .fold[open] summary::after{content:"▴"}
.kpl-side2 .fold summary h5{margin-right:4px}.kpl-side2 .fold summary small{font-size:12px;color:var(--kdn-muted,#94a3b8)}.kpl-side2 .fold .pill{padding:1px 8px;border-radius:99px;background:#fef3c7;color:#b45309;font-size:11.5px;font-weight:800}.kpl-side2 .fold>.chk,.kpl-side2 .fold>.kpl-memos{padding:0 12px 12px}
.kpl-grid td.nm .tags .fixed{display:inline-flex;align-items:center;gap:3px;border-radius:7px;background:#f1f5f9;color:#475569;font-weight:800;border:1px solid #cbd5e1}
.kpl-side2 .obs{display:flex;flex-wrap:wrap;gap:4px 10px}.kpl-side2 .obs .r{display:inline-flex;flex-wrap:wrap;align-items:center;gap:4px}.kpl-side2 .obs i{font-style:normal;padding:2px 8px;border-radius:7px;background:#ede9fe;color:#6d28d9;font-size:12px;font-weight:800}.kpl-side2 .obs small{min-width:40px;font-size:12px;font-weight:800;color:var(--kdn-muted,#64748b)}.kpl-side2 .obs span{padding:2px 9px;border-radius:7px;background:#ede9fe;color:#6d28d9;font-size:12.5px;font-weight:800}.kpl-side2 .obs em{font-style:normal;font-size:12.5px;color:var(--kdn-muted,#94a3b8)}
.kpl-side2 .cbl{list-style:none;margin:0;padding:0;display:grid;gap:5px}.kpl-side2 .cbl li{display:grid;gap:1px;padding:6px 8px;border-radius:8px;background:#fef2f2;border:1px solid #fecaca}.kpl-side2 .cbl button{justify-self:start;border:0;background:transparent;padding:0;font:inherit;font-size:13.5px;font-weight:800;color:#991b1b;cursor:pointer;text-decoration:underline dotted;text-underline-offset:3px}.kpl-side2 .cbl span{font-size:12.5px;color:#7f1d1d}
.kpl-grid .cbad{display:inline-flex;align-items:center;gap:3px;margin-left:6px;padding:2px 8px;border-radius:7px;border:1px solid #fca5a5;background:#fee2e2;color:#b91c1c;font:inherit;font-size:12px;font-weight:800;cursor:pointer;white-space:nowrap}
.kpl-grid tr.nocourse td{background:#fff1f1!important}.kpl-grid tr.nocourse td.nm{box-shadow:inset 4px 0 0 #dc2626!important}
.kpl-grid .panel2.sepp .cissue,.kpl-grid .panel2.sepp .cplan{display:flex;flex-wrap:wrap;gap:6px}.kpl-grid .panel2.sepp .cissue span{display:inline-flex;align-items:center;gap:4px;padding:3px 10px;border-radius:8px;background:#fee2e2;color:#b91c1c;font-size:13px;font-weight:800}.kpl-grid .panel2.sepp .cplan span{padding:3px 10px;border-radius:8px;background:#e0f2fe;color:#0369a1;font-size:13px;font-weight:700}
.kpl-move .tgts button:disabled{cursor:not-allowed;opacity:1}.kpl-move .tgts button.nocourse{border-color:#fca5a5!important;background:#fef2f2!important;color:#991b1b}.kpl-move .tgts button.nocourse b{text-decoration:line-through}
.kpl-move .nolist{display:grid;gap:4px;padding:10px 12px;border-radius:12px;border:1px solid #fecaca;background:#fff5f5}.kpl-move .nolist>b{display:flex;align-items:center;gap:6px;font-size:13.5px;color:#b91c1c}.kpl-move .nolist>b small{font-weight:600;color:#7f1d1d}
.kpl-move .nolist .row{display:flex;align-items:flex-start;gap:8px;padding-top:4px;border-top:1px dashed #fecaca}.kpl-move .nolist .row .c{flex:none;min-width:38px;font-weight:900;color:#991b1b}.kpl-move .nolist .row .why{display:flex;flex-wrap:wrap;gap:4px}.kpl-move .nolist .row em{font-style:normal;padding:1px 8px;border-radius:6px;background:#fee2e2;color:#991b1b;font-size:12.5px;font-weight:700}
.kpl-move .tgts button em.nc{color:#b91c1c}.kpl-move .tgts button.on em.nc{color:#fff;background:#dc2626;padding:0 5px;border-radius:5px}.kpl-move .tgts button.nocourse:not(.on){border-color:#fca5a5;background:#fff5f5}
.kpl-move .cinfo{display:flex;flex-wrap:wrap;align-items:center;gap:6px 8px;padding:10px 12px;border-radius:12px;border:1px solid #bae6fd;background:#f0f9ff;font-size:13px}.kpl-move .cinfo>b{flex-basis:100%;font-size:13.5px;color:#0369a1}.kpl-move .cinfo>span{padding:2px 9px;border-radius:7px;background:#e0f2fe;color:#0369a1;font-weight:700}
.kpl-move .cinfo.bad{border-color:#fca5a5;background:#fff5f5}.kpl-move .cinfo.bad>b{color:#b91c1c}.kpl-move .cinfo>span.i{display:inline-flex;align-items:center;gap:4px;background:#fee2e2;color:#b91c1c;font-weight:800}
.kpl-dtbl td.ck2 em{display:inline-block;margin:1px 4px 1px 0;padding:1px 8px;border-radius:6px;background:#fee2e2;color:#b91c1c;font-style:normal;font-size:12px;font-weight:800}.kpl-dtbl td.ck2 .ok{font-size:12.5px;color:#15803d;font-weight:700}
.kpl-grid .mvbadge.back{background:#f1f5f9;color:#475569}
.kpl-diff{display:grid;gap:8px;padding:12px 14px;border-radius:14px;border:1.5px solid #c4b5fd;background:#faf8ff}.kpl-diff .hd{display:flex;flex-wrap:wrap;align-items:center;gap:8px}.kpl-diff .hd .kpl-h{margin:0}.kpl-h small{font-size:12.5px;font-weight:600;color:var(--kdn-muted,#64748b);margin-left:6px}
.kpl-diff .reset{margin-left:auto;display:inline-flex;align-items:center;gap:4px;height:34px;padding:0 14px;border-radius:9px;border:1px solid #fca5a5;background:var(--kdn-surface,#fff);color:#b91c1c;font:inherit;font-size:13px;font-weight:800;cursor:pointer}.kpl-diff .reset:hover{background:#dc2626;color:#fff;border-color:#dc2626}
.kpl-dtbl td.path{font-weight:700;white-space:nowrap}.kpl-dtbl td.path .ar{margin:0 5px;color:#94a3b8}.kpl-dtbl td.path .o{padding:1px 6px;border-radius:6px;background:#ede9fe;color:#6d28d9}
.kpl-sum .chg b{color:#6d28d9}.kpl-mvt small.nou{font-size:11.5px;color:var(--kdn-muted,#94a3b8)}
.kpl-grid .mvbadge{display:inline-flex;align-items:center;gap:4px;margin-left:8px;padding:2px 9px;border-radius:7px;background:#dbeafe;color:#1d4ed8;font-size:12px;font-weight:800;white-space:nowrap}.kpl-grid .mvbadge.sw{background:#ede9fe;color:#6d28d9}.kpl-grid .mvbadge b{font-weight:900;text-decoration:underline;text-underline-offset:2px}
.kpl-grid tr.moved td{background:#f5f3ff}.kpl-grid tr.moved td.nm{box-shadow:inset 4px 0 0 #7c3aed}
.kpl-mvlog{border:1.5px solid #c4b5fd;border-radius:12px;background:#faf8ff;overflow:hidden}
.kpl-mvlog summary{display:flex;flex-wrap:wrap;align-items:center;gap:6px 10px;padding:10px 14px;cursor:pointer;color:#5b21b6;list-style:none}.kpl-mvlog summary::-webkit-details-marker{display:none}.kpl-mvlog summary b{font-size:14.5px}.kpl-mvlog summary small{font-size:12.5px;color:#6b7280}
.kpl-mvlog ul{list-style:none;margin:0;padding:0;border-top:1px solid #ddd6fe}
.kpl-mvlog li{display:flex;flex-wrap:wrap;align-items:center;gap:6px 10px;padding:9px 14px;border-top:1px solid #ede9fe;font-size:13.5px;background:var(--kdn-surface,#fff)}.kpl-mvlog li:first-child{border-top:0}
.kpl-mvlog li .out{color:#b91c1c}.kpl-mvlog li .in{color:#15803d}.kpl-mvlog li b{color:var(--kdn-ink,#111827);font-weight:800;margin:0 2px}
.kpl-mvlog li .ar{display:inline-grid;place-items:center;width:24px;height:24px;border-radius:99px;background:#ede9fe;color:#6d28d9}
.kpl-mvlog li em{font-style:normal;padding:1px 8px;border-radius:6px;background:#ede9fe;color:#6d28d9;font-size:11.5px;font-weight:800}.kpl-mvlog li em.one{background:#e0f2fe;color:#0369a1}
.kpl-mvlog li small{margin-left:auto;font-size:12px;color:#6b7280}
.kpl-grid .mvtag{margin-left:6px;padding:1px 7px;border-radius:99px;background:#dbeafe;color:#1d4ed8;font-size:11px;font-weight:800}
.kpl-grid .dash{color:#cbd5e1}
.kpl-grid td.fc{width:84px}
.kpl-grid .ck{display:inline-grid;place-items:center;width:26px;height:26px;border-radius:8px;border:1.5px solid #d6dce5;background:var(--kdn-surface,#fff);color:#fff;font:inherit;font-size:13px;font-weight:900;cursor:pointer;vertical-align:middle}
.kpl-grid .ck:hover{border-color:#94a3b8}
.kpl-grid .ck.on.t-good{border-color:#16a34a;background:#dcfce7;color:#15803d}.kpl-grid .ck.on.t-warn{border-color:#d97706;background:#fef3c7;color:#b45309}.kpl-grid .ck.on.t-info{border-color:#2563eb;background:#dbeafe;color:#1d4ed8}.kpl-grid .ck.on.t-bad{border-color:#dc2626;background:#fee2e2;color:#b91c1c}
.kpl-grid .ck.mine.t-good{background:#16a34a;color:#fff}.kpl-grid .ck.mine.t-warn{background:#d97706;color:#fff}.kpl-grid .ck.mine.t-info{background:#2563eb;color:#fff}.kpl-grid .ck.mine.t-bad{background:#dc2626;color:#fff}
.kpl-grid .cmb{display:block;margin:3px auto 0;padding:0 6px;border:0;border-radius:6px;background:transparent;color:#b45309;font:inherit;font-size:11px;font-weight:800;cursor:pointer;white-space:nowrap}.kpl-grid .cmb.hot{background:#dc2626;color:#fff}
.kpl-grid .ic{display:inline-flex;align-items:center;gap:3px;height:28px;padding:0 8px;border-radius:8px;border:1px solid var(--kdn-line,#d5dbe3);background:var(--kdn-surface,#fff);color:var(--kdn-muted,#64748b);cursor:pointer}.kpl-grid .ic.has{color:#1d4ed8;border-color:#93c5fd}.kpl-grid .ic.on{background:var(--kdn-ink,#111827);color:#fff;border-color:var(--kdn-ink,#111827)}.kpl-grid .ic small{font-size:11px;font-weight:800}
.kpl-grid .mvb{display:inline-flex;align-items:center;gap:4px;height:28px;padding:0 10px;border-radius:8px;border:1px solid #93c5fd;background:var(--kdn-surface,#fff);color:#1d4ed8;font:inherit;font-size:12.5px;font-weight:800;cursor:pointer;white-space:nowrap}.kpl-grid .mvb.on{background:#2563eb;color:#fff}.kpl-grid .mvb:disabled{opacity:.35;cursor:not-allowed}
.kpl-grid tr.sub>td{height:auto;padding:12px 14px;background:var(--kdn-surface-2,#f8fafc)}
.kpl-grid .panel2{display:grid;gap:10px;text-align:left}
.kpl-grid .panel2.memo{padding:12px 14px;border-radius:12px;border:1.5px solid var(--kdn-accent,#2563eb);background:color-mix(in srgb,var(--kdn-accent,#2563eb) 4%,var(--kdn-surface,#fff))}
.kpl-grid .panel2.memo .ph{display:flex;align-items:center;gap:8px}.kpl-grid .panel2.memo .ph b{font-size:15px;font-weight:800}.kpl-grid .panel2.memo .ph small{font-size:12.5px;color:var(--kdn-muted,#64748b)}.kpl-grid .panel2.memo .ph .cmb{margin:0 0 0 auto!important}
.kpl-grid .panel2.memo .kpl-memos li{font-size:14.5px;padding:8px 12px}

/* 맞바꾸기 후보: 이름 크게, 정보·경고 줄 나눔 */
.kpl-move .sh2{display:flex;flex-wrap:wrap;align-items:baseline;gap:4px 10px}.kpl-move .sh2 b{font-size:14.5px}.kpl-move .sh2 small{font-size:12.5px;color:var(--kdn-muted,#64748b)}.kpl-move .sh2 em{font-style:normal;padding:0 6px;border-radius:5px;background:#dcfce7;color:#15803d;font-weight:800}
.kpl-move .stools{display:flex;flex-wrap:wrap;align-items:center;gap:6px}
.kpl-move .stools .sq{display:flex;align-items:center;gap:6px;height:32px;padding:0 10px;border-radius:9px;border:1px solid var(--kdn-line,#d5dbe3);background:var(--kdn-surface,#fff);color:var(--kdn-muted,#64748b)}.kpl-move .stools .sq input{width:130px;border:0;outline:0;background:transparent;font:inherit;font-size:13.5px;color:var(--kdn-ink,#111827)}
.kpl-move .stools button{display:inline-flex;align-items:center;gap:4px;height:32px;padding:0 12px;border-radius:99px;border:1px solid var(--kdn-line,#d5dbe3);background:var(--kdn-surface,#fff);color:var(--kdn-ink-soft,#334155);font:inherit;font-size:13px;font-weight:700;cursor:pointer}.kpl-move .stools button.on{background:var(--kdn-ink,#111827);border-color:transparent;color:#fff}
.kpl-move .stools .n{margin-left:auto;font-size:12.5px;font-weight:800;color:var(--kdn-muted,#64748b)}
.kpl-move .stbl{max-height:400px;overflow:auto;border:1px solid #cbd5e1!important;border-radius:12px;background:var(--kdn-surface,#fff)}
.kpl-move .stbl table{width:100%;border-collapse:collapse;font-size:14px}
.kpl-move .stbl th{position:sticky;top:0;z-index:1;padding:8px 10px;background:#f1f5f9;border-bottom:1.5px solid #94a3b8!important;font-size:12.5px;font-weight:800;color:#334155;text-align:left;white-space:nowrap}
.kpl-move .stbl td{padding:8px 10px;border-bottom:1px solid #e2e8f0!important;vertical-align:middle}
.kpl-move .stbl th+th,.kpl-move .stbl td+td{border-left:1px solid #e2e8f0!important}
.kpl-move .stbl .c{text-align:center}.kpl-move .stbl td{height:auto!important;padding:7px 10px!important}.kpl-move .stbl th{padding:8px 10px!important}.kpl-move .stbl tbody tr:last-child td{border-bottom:0!important}.kpl-move .stbl tbody tr:hover td{background:#f8fafc}
.kpl-move .stbl td.nm{min-width:120px}.kpl-move .stbl td.nm b{font-size:14.5px;font-weight:800;color:var(--kdn-ink,#111827)}.kpl-move .stbl td.nm .rec{margin-left:6px;padding:1px 7px;border-radius:6px;background:#dcfce7;color:#15803d;font-size:11.5px;font-weight:800;white-space:nowrap}
.kpl-move .stbl td.no{font-variant-numeric:tabular-nums;font-weight:700;color:#475569;white-space:nowrap}
.kpl-move .stbl .g{font-style:normal;display:inline-grid;place-items:center;width:22px;height:22px;border-radius:6px;font-size:12px;font-weight:800}.kpl-move .stbl .g.m{background:#dbeafe;color:#1d4ed8}.kpl-move .stbl .g.f{background:#fce7f3;color:#be185d}
.kpl-move .stbl .tg{display:inline-block;margin:1px 4px 1px 0;padding:1px 7px;border-radius:6px;font-size:11.5px;font-weight:800;white-space:nowrap;background:#f1f5f9;color:#334155}
.kpl-move .stbl .tg.t-good{background:#dcfce7;color:#15803d}.kpl-move .stbl .tg.t-warn{background:#fef3c7;color:#b45309}.kpl-move .stbl .tg.t-info{background:#dbeafe;color:#1d4ed8}.kpl-move .stbl .tg.t-bad{background:#fee2e2;color:#b91c1c}.kpl-move .stbl .tg.t-mv{background:#ede9fe;color:#6d28d9}
.kpl-move .stbl td.wr em{display:inline-block;margin:1px 4px 1px 0;padding:1px 8px;border-radius:6px;background:#fee2e2;color:#b91c1c;font-style:normal;font-size:12px;font-weight:800;white-space:nowrap}
.kpl-move .stbl .dash{color:#cbd5e1}
.kpl-move .stbl tr.clash td{background:#fff5f5}.kpl-move .stbl tr.rec td.nm{box-shadow:inset 3px 0 0 #16a34a}
.kpl-move .stbl .swp{display:inline-flex;align-items:center;gap:4px;height:32px;padding:0 12px;border-radius:9px;border:1px solid #93c5fd;background:var(--kdn-surface,#fff);color:#1d4ed8;font:inherit;font-size:13px;font-weight:800;cursor:pointer;white-space:nowrap}.kpl-move .stbl .swp:hover{background:#2563eb;border-color:#2563eb;color:#fff}
.kpl-move .stbl tr.clash .swp{border-color:#fca5a5;color:#b91c1c}.kpl-move .stbl tr.clash .swp:hover{background:#dc2626;border-color:#dc2626;color:#fff}
.kpl-move ul{grid-template-columns:repeat(auto-fill,minmax(240px,1fr))!important;gap:8px!important;max-height:360px!important}
.kpl-move li{align-items:center!important;padding:10px 10px 10px 14px!important;border-radius:12px!important;min-height:62px}
.kpl-move li .who{display:grid;gap:3px;min-width:0}
.kpl-move li .who>b{font-size:15px;font-weight:800;line-height:1.3;color:var(--kdn-ink,#111827);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.kpl-move li .meta{display:flex;align-items:center;gap:6px;font-size:12.5px;font-weight:700;color:var(--kdn-muted,#64748b);font-variant-numeric:tabular-nums}
.kpl-move li .g{font-style:normal;display:inline-grid;place-items:center;width:20px;height:20px;border-radius:6px;font-size:11px;font-weight:800}.kpl-move li .g.m{background:#dbeafe;color:#1d4ed8}.kpl-move li .g.f{background:#fce7f3;color:#be185d}
.kpl-move li .warns{display:flex;flex-wrap:wrap;gap:4px}.kpl-move li .warns em{font-style:normal;padding:1px 8px;border-radius:99px;background:#fee2e2;color:#b91c1c;font-size:11.5px;font-weight:800}
.kpl-move li .swp{flex:none;display:inline-flex;align-items:center;gap:4px;height:32px;padding:0 12px;border-radius:9px;border:1px solid #93c5fd;background:var(--kdn-surface,#fff);color:#1d4ed8;font:inherit;font-size:13px;font-weight:800;cursor:pointer;white-space:nowrap}
.kpl-move li .swp:hover{background:#2563eb;border-color:#2563eb;color:#fff}
.kpl-move li.clash .swp{border-color:#fca5a5;color:#b91c1c}.kpl-move li.clash .swp:hover{background:#dc2626;border-color:#dc2626;color:#fff}

/* ── 표 구분선(사이트 공통 스타일보다 우선) ── */
.kpl-grid{border-collapse:separate!important;border-spacing:0!important}
.kpl-grid th,.kpl-grid td{border-bottom:1px solid #e3e7ee!important}
.kpl-grid tbody tr:last-child>td{border-bottom:0!important}
.kpl-grid th:not(:last-child),.kpl-grid td:not(:last-child){border-right:1px solid #f0f2f6!important}
.kpl-grid th.fh,.kpl-grid td.fc{background-clip:padding-box}
.kpl-grid thead th{border-bottom:2px solid #d5dbe5!important}
.kpl-grid tr.sub>td{border-right:0!important}
.kpl-grid tbody tr:nth-child(even):not(.sub):not(.miss):not(.active)>td{background:#fbfcfe}
/* ── 반 현황 ── */
.kpl-side2 .stat-list{padding:4px 0}
.kpl-side2 .stat-list h6{margin:8px 16px 2px;font-size:11.5px;font-weight:800;letter-spacing:.02em;color:var(--kdn-muted,#64748b)}
.kpl-side2 .st-row{display:grid!important;grid-template-columns:10px minmax(0,1fr) auto;gap:10px!important;padding:8px 16px!important;border-bottom:0!important;border-radius:0}
.kpl-side2 .st-row+.st-row{box-shadow:inset 0 1px 0 #f1f3f7}
.kpl-side2 .st-row>i{width:8px;height:8px;border-radius:50%;background:#cbd5e1}
.kpl-side2 .st-row>i.ic-good{background:#16a34a}.kpl-side2 .st-row>i.ic-info{background:#2563eb}.kpl-side2 .st-row>i.ic-bad{background:#dc2626}.kpl-side2 .st-row>i.ic-warn{background:#d97706}.kpl-side2 .st-row>i.ic-mv{background:#7c3aed}
.kpl-side2 .st-row span{font-size:13.5px}
.kpl-side2 .st-row b{font-size:17px!important;font-weight:800;text-align:right;min-width:42px}.kpl-side2 .st-row b small{font-size:12px;font-weight:700;margin-left:2px;color:var(--kdn-muted,#64748b)}
.kpl-side2 .st-row.warn{background:#fffbeb!important}.kpl-side2 .st-row.bad{background:#fef2f2!important}
.kpl-side2 .stat-list{border-bottom:1px solid var(--kdn-line,#eef1f5)}
/* ── 조합 우려 상대 고르기 ── */
.kpl-combo{gap:12px!important;padding:14px 16px!important;justify-items:stretch;text-align:left}
.kpl-combo .ch{display:grid;gap:2px}.kpl-combo .ch b{font-size:14.5px;color:#92400e}.kpl-combo .ch small{font-size:12.5px;color:#a16207}
.kpl-combo .part{display:grid;gap:8px;padding:10px 12px;border-radius:12px;background:var(--kdn-surface,#fff);border:1px solid #fde68a}
.kpl-combo h6{margin:0;font-size:13px;font-weight:800;color:var(--kdn-ink,#111827)}.kpl-combo h6 small{margin-left:6px;font-weight:600;color:var(--kdn-muted,#64748b)}
.kpl-combo .pick{display:grid;grid-template-columns:repeat(auto-fill,minmax(112px,1fr));gap:6px}
.kpl-combo .pick button{display:grid;gap:1px;padding:7px 10px;border-radius:10px;border:1px solid var(--kdn-line,#dfe4ec);background:var(--kdn-surface,#fff);text-align:left;font:inherit;cursor:pointer}
.kpl-combo .pick button b{font-size:13.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.kpl-combo .pick button small{font-size:11.5px;color:var(--kdn-muted,#64748b)}
.kpl-combo .pick button:hover{border-color:#f59e0b}
.kpl-combo .pick button.on{background:#dc2626;border-color:#dc2626;color:#fff}.kpl-combo .pick button.on small{color:#fee2e2}
.kpl-combo .pick button:disabled{cursor:not-allowed;opacity:.85}
.kpl-combo .list>span{border-color:#e5e7eb!important}
.kpl-combo .find{height:38px!important;border-color:var(--kdn-line,#dfe4ec)!important;color:var(--kdn-muted,#64748b)!important}
.kpl-combo .hits .nil{margin:0;font-size:13px;color:var(--kdn-muted,#64748b)}

.kpl-grid th.fh{white-space:normal!important;line-height:1.25;min-width:58px}
/* PC 반별 명단은 표시 이름과 인원수를 서로 다른 줄에 맞춘다. */
@media screen and (min-width:1025px){
  .kpl .kpl-side2 .kpl-memos, .kpl .kpl-side2 .kpl-memos .new{min-width:0;grid-template-columns:minmax(0,1fr)}
  .kpl .kpl-side2 .kpl-memos .new input{width:100%;box-sizing:border-box}
  .kpl .kpl-split2 .kpl-tbl .kpl-grid {
    & > thead > tr > th, & > tbody > tr:not(.sub) > td {padding-inline:4px}
    & > thead > tr > th.fh{min-width:64px;padding-inline:2px;font-size:13px;word-break:keep-all;text-align:center}
  }
  .kpl .kpl-split2 .kpl-tbl .kpl-grid > thead > tr > th.fh.t-bad{min-width:94px}
  .kpl .kpl-grid th.fh small{display:block;margin:3px auto 0;width:fit-content;line-height:1.25;font-size:13px}
  .kpl .kpl-grid td.nm .nl{flex-wrap:wrap}
  .kpl .kpl-grid td.nm .nmb{width:max-content;max-width:205px;white-space:normal;word-break:normal;overflow-wrap:anywhere}
}
@media screen and (min-width:1241px) and (max-width:1400px){
  .kpl .kpl-split2{grid-template-columns:244px minmax(0,1fr)}
}
.kpl-ttv{display:grid;gap:12px}
.kpl-ttv .ctiles{display:grid;grid-template-columns:repeat(auto-fill,minmax(108px,1fr));gap:8px}
.kpl-ttv .ctiles button{display:grid;gap:2px;justify-items:start;padding:10px 12px;border-radius:12px;border:1.5px solid #bbf7d0;background:#f0fdf4;font:inherit;text-align:left;cursor:pointer}.kpl-ttv .ctiles button b{font-size:16px}.kpl-ttv .ctiles button .st{font-size:13px;font-weight:800;color:#15803d}.kpl-ttv .ctiles button small{font-size:11px;color:#64748b}
.kpl-ttv .ctiles button.bad{border-color:#fca5a5;background:#fef2f2}.kpl-ttv .ctiles button.bad .st{color:#b91c1c}.kpl-ttv .ctiles button.on{box-shadow:0 0 0 3px #2563eb55;border-color:#2563eb}
.kpl-ttv .sem .semh{display:flex;flex-wrap:wrap;align-items:center;gap:6px 12px}.kpl-ttv .sem .semh>b{font-size:15px}.kpl-ttv .sem .semh .cm{display:flex;flex-wrap:wrap;align-items:center;gap:4px}.kpl-ttv .sem .semh .cm small{font-size:12px;font-weight:800;color:#0369a1;margin-right:2px}.kpl-ttv .sem .semh .cm i{font-style:normal;padding:2px 9px;border-radius:7px;background:#e0f2fe;color:#075985;font-size:12.5px;font-weight:700}
.kpl-ttv .sem .grid{display:grid;grid-template-columns:repeat(var(--n),minmax(0,1fr));border:1px solid #cbd5e1;border-radius:12px;overflow:hidden;background:var(--kdn-surface,#fff)}
@media (max-width:760px){.kpl-ttv .sem .grid{grid-template-columns:1fr 1fr}}
.kpl-ttv .sem .g{display:grid;align-content:start;gap:2px;padding:8px 10px 10px;border-left:1px solid #e2e8f0;min-width:0}.kpl-ttv .sem .g:first-child{border-left:0}
.kpl-ttv .sem .gl{display:flex;align-items:center;gap:6px;margin:-8px -10px 6px;padding:6px 10px;background:#fef3c7;color:#92400e;font-size:13px;font-weight:900;border-bottom:1px solid #fde68a}.kpl-ttv .sem .g.ob .gl{background:#ede9fe;color:#6d28d9;border-color:#ddd6fe}.kpl-ttv .sem .gl small{font-size:11px;font-weight:800}
.kpl-ttv .sem .g.ob{background:#faf8ff}.kpl-ttv .sem .obn{font-size:13px;font-weight:800;color:#5b21b6}.kpl-ttv .sem .obn small{display:block;font-size:11px;font-weight:600;color:#7c3aed}
.kpl-ttv .sem .g.empty{background:#fff5f5}.kpl-ttv .sem .none{font-size:12.5px;color:#b91c1c;font-weight:700}.kpl-ttv .note{display:grid;gap:3px;padding:12px 16px;border-radius:14px;border:1px solid #bfdbfe;background:#eff6ff}.kpl-ttv .note b{font-size:15px;color:#1d4ed8}.kpl-ttv .note small{font-size:13px;color:#334155;line-height:1.55}
.kpl-ttv .ttsum tr.bad td{background:#fff5f5}.kpl-ttv .ttsum a{color:inherit;text-decoration:none}.kpl-ttv .ok{color:#15803d;font-weight:800}.kpl-ttv .no{color:#b91c1c;font-weight:800}
.kpl-ttv .card{display:grid;gap:10px;padding:14px 16px;border-radius:14px;border:1.5px solid var(--kdn-line,#dbe1ea);background:var(--kdn-surface,#fff);scroll-margin-top:80px}.kpl-ttv .card.bad{border-color:#fca5a5}
.kpl-ttv .card header{display:flex;flex-wrap:wrap;align-items:center;gap:8px}.kpl-ttv .card header b{font-size:18px}.kpl-ttv .card header span{font-size:13px;color:var(--kdn-muted,#64748b)}.kpl-ttv .card header em{font-style:normal;padding:2px 10px;border-radius:99px;font-size:12.5px}.kpl-ttv .card header em.ok{background:#dcfce7}.kpl-ttv .card header em.no{background:#fee2e2}
.kpl-ttv .card header .go{margin-left:auto;height:30px;padding:0 12px;border-radius:8px;border:1px solid var(--kdn-line,#d5dbe3);background:var(--kdn-surface,#fff);font:inherit;font-size:12.5px;font-weight:700;cursor:pointer}
.kpl-ttv .sem{display:grid;gap:6px;overflow-x:auto}.kpl-ttv .sem table{width:100%;border-collapse:collapse;table-layout:fixed;font-size:12.5px;min-width:720px}
.kpl-ttv .sem th,.kpl-ttv .sem td{border:1px solid #cbd5e1;padding:6px 5px;text-align:center;vertical-align:top;word-break:keep-all;line-height:1.35}
.kpl-ttv .sem th{background:#f1f5f9;font-size:12px;font-weight:800;color:#334155}.kpl-ttv .sem th.sl{width:56px;vertical-align:middle;background:#e2e8f0}.kpl-ttv .sem th.grp.cm{background:#e0f2fe;color:#0369a1}.kpl-ttv .sem th.grp.gr{background:#fef3c7;color:#92400e}.kpl-ttv .sem th.ob{background:#ede9fe;color:#6d28d9}
.kpl-ttv .sem td.sl{background:#f1f5f9;font-weight:800;color:#475569;vertical-align:middle}.kpl-ttv .sem td.sl small,.kpl-ttv .sem td.cm small{display:block;font-size:11px;font-weight:600;color:#64748b}.kpl-ttv .sem td.cm{background:#f8fbff;vertical-align:middle}.kpl-ttv .sem td.cm b{font-size:12.5px}.kpl-ttv .sem td.ob{background:#f5f3ff;vertical-align:middle}.kpl-ttv .sem td.ob small{display:block;font-size:11px;color:#6d28d9}.kpl-ttv .sem td.empty{color:#cbd5e1;vertical-align:middle}
.kpl-ttv .sem .sub{display:flex;justify-content:space-between;gap:4px;padding:2px 0;border-bottom:1px dotted #e2e8f0;text-align:left}.kpl-ttv .sem .sub:last-child{border-bottom:0}.kpl-ttv .sem .sub i{font-style:normal;font-weight:800;color:#64748b;font-variant-numeric:tabular-nums}
.kpl-ttv ul.bad{list-style:none;margin:0;padding:8px 10px;border-radius:10px;background:#fff5f5;border:1px solid #fecaca;display:grid;gap:4px;font-size:13px}.kpl-ttv ul.bad em{font-style:normal;margin-left:6px;padding:1px 8px;border-radius:6px;background:#fee2e2;color:#991b1b;font-size:12px;font-weight:700}.kpl-ttv ul.bad small{color:#64748b}
.kpl-failed{display:grid;justify-items:center;gap:8px}.kpl-failed b{font-size:16px;color:var(--kdn-ink,#1f2430)}
.kpl-empty{margin:0;padding:28px;border-radius:16px;border:1px dashed var(--kdn-line,#cbd5e1);text-align:center;font-size:14px;color:var(--kdn-muted,#64748b)}

/* 조합 그룹 */
.kpl-tbl .tools{display:flex;flex-wrap:wrap;gap:8px;align-items:center}.kpl-tbl .tools .kpl-find{flex:1 1 280px}
.kpl-btn.grp-add{border-color:#fcd34d;color:#b45309}.kpl-btn.grp-add:hover{background:#fffbeb}
.kpl-groups{display:flex;flex-wrap:wrap;align-items:center;gap:6px}.kpl-groups>small{font-size:12px;font-weight:800;color:var(--kdn-muted,#64748b);margin-right:2px}
.kpl-groups button{display:inline-flex;align-items:center;gap:6px;height:32px;padding:0 12px;border-radius:99px;border:1px solid #fcd34d;background:#fffbeb;color:#92400e;font:inherit;font-size:13px;cursor:pointer}
.kpl-groups button span{font-size:12px;font-weight:700;color:#a16207}
.kpl-groups button.hot{border-color:#dc2626;background:#fef2f2;color:#b91c1c}.kpl-groups button.hot span{color:#b91c1c;font-weight:800}
.kpl-grid .gtag{display:inline-block;margin-left:4px;padding:0 5px;border-radius:5px;background:#fef3c7;color:#92400e;font-size:10.5px;font-weight:800;vertical-align:middle}.kpl-grid .gtag.hot{background:#dc2626;color:#fff}
.kpl-modal{position:fixed;inset:0;z-index:1100;display:grid;place-items:center;padding:16px;background:rgba(15,18,25,.48)}
.kpl-modal .box{width:min(620px,100%);max-height:calc(100vh - 32px);overflow:auto;display:grid;gap:12px;padding:20px 22px;border-radius:18px;background:var(--kdn-surface,#fff);color:var(--kdn-ink,#111827);box-shadow:0 24px 60px rgba(15,18,25,.3)}
.kpl-modal header{display:flex;align-items:center}.kpl-modal header b{flex:1;display:flex;align-items:center;gap:6px;font-size:17px}
.kpl-modal .x{display:grid;place-items:center;width:32px;height:32px;border:0;border-radius:8px;background:transparent;color:var(--kdn-muted,#64748b);cursor:pointer}
.kpl-modal .lead{margin:0;font-size:13.5px;color:var(--kdn-ink-soft,#334155);line-height:1.6}
.kpl-modal .fld{display:grid;gap:4px}.kpl-modal .fld span{font-size:12.5px;font-weight:800;color:var(--kdn-muted,#64748b)}.kpl-modal .fld input{height:40px;padding:0 12px;border-radius:10px;border:1px solid var(--kdn-line,#d5dbe3);background:var(--kdn-surface,#fff);color:var(--kdn-ink,#111827);font:inherit;font-size:14px}
.kpl-modal .sel{display:grid;gap:6px;padding:10px 12px;border-radius:12px;background:#fffbeb;border:1px solid #fde68a}.kpl-modal .sel>span{font-size:13px;font-weight:700;color:#92400e}
.kpl-modal .sel .chips{display:flex;flex-wrap:wrap;gap:6px}.kpl-modal .sel .chips>span{display:inline-flex;align-items:center;gap:6px;height:30px;padding:0 6px 0 12px;border-radius:99px;background:var(--kdn-surface,#fff);border:1px solid #fde68a;font-size:13px;font-weight:700}
.kpl-modal .sel .chips small{font-size:11.5px;color:var(--kdn-muted,#64748b);font-weight:600}.kpl-modal .sel .chips button{display:grid;place-items:center;width:20px;height:20px;border:0;border-radius:50%;background:transparent;color:var(--kdn-muted,#64748b);cursor:pointer}
.kpl-modal .sel em{font-style:normal;font-size:13px;color:#a16207}
.kpl-modal .part{display:grid;gap:8px}.kpl-modal h6{margin:0;font-size:13px;font-weight:800}
.kpl-modal .pick{display:grid;grid-template-columns:repeat(auto-fill,minmax(110px,1fr));gap:6px}
.kpl-modal .pick button{display:grid;gap:1px;padding:7px 10px;border-radius:10px;border:1px solid var(--kdn-line,#dfe4ec);background:var(--kdn-surface,#fff);text-align:left;font:inherit;cursor:pointer}
.kpl-modal .pick button b{font-size:13.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.kpl-modal .pick button small{font-size:11.5px;color:var(--kdn-muted,#64748b)}
.kpl-modal .pick button.on{background:#d97706;border-color:#d97706;color:#fff}.kpl-modal .pick button.on small{color:#fef3c7}
.kpl-modal .find{display:flex;align-items:center;gap:6px;height:38px;padding:0 10px;border-radius:10px;border:1px solid var(--kdn-line,#d5dbe3);color:var(--kdn-muted,#64748b)}.kpl-modal .find input{flex:1;min-width:0;border:0;outline:0;background:transparent;font:inherit;font-size:14px;color:var(--kdn-ink,#111827)}
.kpl-modal .nil{margin:0;font-size:13px;color:var(--kdn-muted,#64748b)}
.kpl-modal footer{display:flex;gap:8px;align-items:center}.kpl-modal footer .sp{flex:1}.kpl-modal .kpl-btn.del{color:#b91c1c;border-color:#fecaca}
.kpl-modal .box.alert{width:min(440px,100%);justify-items:start;border-top:6px solid #dc2626}
.kpl-modal .box.alert .ico{display:grid;place-items:center;width:44px;height:44px;border-radius:14px;background:#fee2e2;color:#b91c1c}
.kpl-modal .box.alert .t{font-size:18px;line-height:1.4}
.kpl-modal .ga{justify-self:stretch;display:grid;gap:3px;padding:10px 12px;border-radius:12px;background:#fef2f2;border:1px solid #fecaca}.kpl-modal .ga b{display:flex;align-items:center;gap:5px;font-size:14px;color:#b91c1c}.kpl-modal .ga span{font-size:14px;font-weight:700}.kpl-modal .ga small{font-size:12.5px;color:var(--kdn-muted,#64748b)}
.kpl-modal .box.alert p{margin:0;font-size:13.5px;color:var(--kdn-ink-soft,#334155)}
.kpl-modal .box.alert .ft{justify-self:stretch;display:flex;justify-content:flex-end;gap:8px}

.kpl-filter.kpl-to{background:color-mix(in srgb,#2563eb 4%,var(--kdn-surface,#fff));border-color:#dbeafe}
.kpl-filter.kpl-to>small{color:#1d4ed8}
.kpl-filter.kpl-to button i{font-style:normal;font-size:10.5px;font-weight:700;color:var(--kdn-muted,#64748b);margin-left:1px}
.kpl-filter.kpl-to button.on i{color:#dbeafe}
.kpl-filter.kpl-to>small em{font-style:normal;font-weight:600;color:var(--kdn-muted,#64748b);margin-left:6px}

.kpl-split2.searching{grid-template-columns:1fr!important}
.kpl-dist{display:flex;flex-wrap:wrap;align-items:center;gap:6px}.kpl-dist small{font-size:12.5px;font-weight:800;color:var(--kdn-muted,#64748b);margin-right:2px}
.kpl-dist button{height:30px;padding:0 10px;border-radius:99px;border:1px solid var(--kdn-line,#e2e8f0);background:var(--kdn-surface,#fff);color:var(--kdn-muted,#64748b);font:inherit;font-size:12.5px;cursor:pointer}
.kpl-dist button b{margin-left:3px;font-variant-numeric:tabular-nums}.kpl-dist button.has{color:var(--kdn-ink,#111827);border-color:#93c5fd}.kpl-dist button.has b{color:#1d4ed8}
.kpl-grid .go-cls{display:inline-flex;align-items:center;height:28px;padding:0 10px;border-radius:99px;border:0;background:#2563eb;color:#fff;font:inherit;font-size:13px;font-weight:800;cursor:pointer;white-space:nowrap}
.kpl-filter.kpl-to button{min-width:52px;justify-content:center;font-size:13.5px;font-weight:800}

/* ── 리디자인(차분하게) ── */
.tools2{display:flex;flex-wrap:wrap;align-items:center;gap:8px}
.tools2 .tb{display:inline-flex;align-items:center;gap:6px;height:38px;padding:0 14px;border-radius:10px;border:1px solid var(--kdn-line,#d1d5db);background:var(--kdn-surface,#fff);color:var(--kdn-ink,#111827);font:inherit;font-size:13.5px;font-weight:700;cursor:pointer}
.tools2 .tb em{font-style:normal;min-width:18px;padding:0 6px;border-radius:99px;background:#2563eb;color:#fff;font-size:11.5px;text-align:center}.tools2 .tb .car{font-size:10px;color:var(--kdn-muted,#9ca3af)}
.tools2 .tb.open,.tools2 .tb.act{border-color:#93c5fd;background:#eff6ff}.tools2 .tb.grp{color:#92400e}
.tools2 .tsel{display:inline-flex;align-items:center;gap:6px;height:38px;padding:0 4px 0 12px;border-radius:10px;border:1px solid var(--kdn-line,#d1d5db);background:var(--kdn-surface,#fff);font-size:13px;font-weight:700;color:var(--kdn-muted,#6b7280)}
.tools2 .tsel select{height:32px;border:0;background:transparent;font:inherit;font-size:13.5px;font-weight:800;color:var(--kdn-ink,#111827);cursor:pointer;max-width:220px}.tools2 .tsel.act{border-color:#93c5fd;background:#eff6ff}
.achips{display:flex;flex-wrap:wrap;align-items:center;gap:6px}.achips .res{font-size:13px;font-weight:800;color:#1d4ed8;margin-right:2px}
.achips button{display:inline-flex;align-items:center;gap:4px;height:28px;padding:0 10px;border-radius:99px;border:1px solid #bfdbfe;background:#eff6ff;color:#1d4ed8;font:inherit;font-size:12.5px;font-weight:700;cursor:pointer}
.achips button.t-bad{border-color:#fecaca;background:#fef2f2;color:#b91c1c}.achips button.t-warn{border-color:#fde68a;background:#fffbeb;color:#b45309}.achips button.t-good{border-color:#bbf7d0;background:#f0fdf4;color:#15803d}.achips button.t-mv{border-color:#ddd6fe;background:#f5f3ff;color:#6d28d9}.achips button.t-mute{border-color:#e5e7eb;background:#f9fafb;color:#374151}
.achips .clr{border:0!important;background:transparent!important;color:var(--kdn-muted,#6b7280)!important;text-decoration:underline}
.kpl-filter.multi{padding:8px 12px!important;border-radius:12px!important;box-shadow:0 4px 14px rgba(15,23,42,.06)}.kpl-filter.multi .fhd small{font-size:12px}
.kpl-filter.multi .frow{border-top:1px solid var(--kdn-line,#f1f3f6)!important}
.kpl-mvlog{border:1px solid #e9d5ff!important;border-radius:10px!important;background:#faf5ff!important}.kpl-mvlog summary{padding:8px 12px!important}.kpl-mvlog summary b{font-size:13.5px!important}
.kpl-groups{gap:6px!important}
/* 옆 현황: 목록형 */
.kpl-side2>header{padding:12px 14px 8px!important}.kpl-side2>header b{font-size:17px!important}
.kpl-side2 .gender{padding:0 14px 10px!important}
.kpl-side2 .tiles{grid-template-columns:1fr!important;gap:0!important;padding:4px 14px 10px!important;background:transparent}
.kpl-grid td{height:auto!important;padding-top:7px!important;padding-bottom:7px!important}
.kpl-side2 .tiles h6{margin:8px 0 2px!important;font-size:11px!important;letter-spacing:.04em}
.kpl-side2 .tile{display:flex!important;align-items:baseline;justify-content:space-between;gap:6px;padding:6px 0!important;border-radius:0!important;background:transparent!important;border:0!important;border-bottom:1px solid var(--kdn-line,#f1f3f6)!important}
.kpl-side2 .tile small{font-size:12.5px!important;color:var(--kdn-ink-soft,#4b5563)!important}.kpl-side2 .tile b{font-size:15px!important}.kpl-side2 .tile b em{font-size:11px!important}
.kpl-side2 .tile.bad small,.kpl-side2 .tile.bad b{color:#b91c1c!important}.kpl-side2 .tile.warn small,.kpl-side2 .tile.warn b{color:#b45309!important}.kpl-side2 .tile.good b{color:#15803d!important}
.kpl-side2 .blk.row{padding:10px 14px!important}.kpl-side2 .obs i{background:#f5f3ff!important}.kpl-side2 .obs .r small{min-width:0}
.kpl-side2 .fold summary{padding:10px 14px!important}.kpl-side2 .fold .pill{background:#fff7ed!important;color:#c2410c!important;font-weight:700!important}
.kpl-split2{gap:14px!important}

/* 옆 현황: 표와 같은 결 */
.kpl-side2 .tiles{padding:0 0 6px!important}
.kpl-side2 .tiles h6{margin:0!important;padding:6px 14px!important;background:var(--kdn-surface-2,#f6f8fb);border-top:1px solid var(--kdn-line,#e5e9f0);border-bottom:1px solid var(--kdn-line,#e5e9f0);font-size:11.5px!important;color:var(--kdn-ink-soft,#475569)!important}
.kpl-side2 .tile{padding:7px 14px!important}.kpl-side2 .tile:last-child{border-bottom:0!important}
.kpl-side2 .tile small{display:inline-flex;align-items:center;gap:7px}.kpl-side2 .tile .dot{width:7px;height:7px;border-radius:2px;background:#cbd5e1}
.kpl-side2 .tile .dot.good{background:#16a34a}.kpl-side2 .tile .dot.warn{background:#d97706}.kpl-side2 .tile .dot.info{background:#2563eb}.kpl-side2 .tile .dot.bad{background:#dc2626}.kpl-side2 .tile .dot.mv{background:#7c3aed}
.kpl-side2 .tile b{color:var(--kdn-ink,#111827)}.kpl-side2 .tile:not(.bad):not(.warn):not(.good):not(.info):not(.mv):not(.in):not(.out) b{color:#9ca3af!important}.kpl-side2 .tile.in b{color:#15803d!important}.kpl-side2 .tile.out b{color:#c2410c!important}.kpl-side2 .tile .dot.in{background:#16a34a;border-radius:50%}.kpl-side2 .tile .dot.out{background:#ea580c;border-radius:50%}
.kpl-side2 .tile.info b{color:#1d4ed8!important}.kpl-side2 .tile.mv b{color:#6d28d9!important}
.kpl-side2 .tile.bad small,.kpl-side2 .tile.warn small{color:var(--kdn-ink-soft,#4b5563)!important}
/* 시간표 검증 반 타일 */
.kpl-ttv .ctiles{grid-template-columns:repeat(auto-fill,minmax(96px,1fr))!important;gap:6px!important}
.kpl-ttv .ctiles button{gap:6px!important;padding:8px 10px!important;border-radius:10px!important;border:1px solid var(--kdn-line,#e5e7eb)!important;background:var(--kdn-surface,#fff)!important}
.kpl-ttv .ctiles .top{display:flex;align-items:center;justify-content:space-between;width:100%;gap:6px}.kpl-ttv .ctiles .top b{font-size:14.5px!important}
.kpl-ttv .ctiles .st{padding:1px 7px;border-radius:99px;background:#dcfce7;color:#15803d!important;font-size:11.5px!important;font-weight:800;white-space:nowrap}
.kpl-ttv .ctiles button.bad .st{background:#fee2e2;color:#b91c1c!important}.kpl-ttv .ctiles button.bad{border-color:#fecaca!important}
.kpl-ttv .ctiles .sems{display:flex;gap:4px}.kpl-ttv .ctiles .sems i{font-style:normal;padding:0 5px;border-radius:5px;font-size:10.5px;font-weight:700;white-space:nowrap}.kpl-ttv .ctiles .sems i.ok{background:#f0fdf4;color:#15803d}.kpl-ttv .ctiles .sems i.no{background:#fef2f2;color:#b91c1c}
.kpl-ttv .ctiles button.on{border-color:#2563eb!important;background:#eff6ff!important;box-shadow:inset 0 0 0 1px #2563eb!important}

.kpl-stv{display:grid;gap:12px}.kpl-stv .note{display:grid;gap:3px;padding:12px 16px;border-radius:14px;border:1px solid #bfdbfe;background:#eff6ff}.kpl-stv .note b{font-size:15px;color:#1d4ed8}.kpl-stv .note small{font-size:13px;color:#334155;line-height:1.55}
.kpl-stv .grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:12px}
.kpl-stv .gcard{display:grid;gap:8px;padding:14px 16px 12px;border-radius:14px;border:1px solid var(--kdn-line,#e5e7eb);background:var(--kdn-surface,#fff)}
.kpl-stv .gcard header{display:flex;align-items:center;gap:8px}.kpl-stv .gcard header b{font-size:14.5px}.kpl-stv .gcard header small{margin-left:auto;font-size:12px;color:var(--kdn-muted,#6b7280)}.kpl-stv .gcard .sw{width:10px;height:10px;border-radius:3px;background:var(--c)}
.kpl-stv .chart{position:relative;display:grid;grid-template-columns:repeat(var(--n,10),minmax(0,1fr));align-items:end;gap:6px;height:130px;padding-top:16px;border-bottom:1px solid #cbd5e1}
.kpl-stv .chart{grid-template-columns:repeat(auto-fit,minmax(0,1fr))}
.kpl-stv .chart .avg{position:absolute;left:0;right:0;border-top:1.5px dashed #94a3b8;pointer-events:none}
.kpl-stv .chart .col{position:relative;display:flex;flex-direction:column;justify-content:flex-end;align-items:center;height:100%;border:0;background:transparent;padding:0;cursor:pointer;font:inherit}
.kpl-stv .chart .col:hover{background:rgba(15,23,42,.04);border-radius:6px 6px 0 0}
.kpl-stv .chart .b{display:block;width:100%;max-width:26px;min-height:0;border-radius:4px 4px 0 0;background:color-mix(in srgb,var(--c) 38%,#fff)}
.kpl-stv .chart .col.hot .b{background:var(--c)}
.kpl-stv .chart .v{font-size:11.5px;font-weight:800;color:var(--kdn-ink-soft,#374151);margin-bottom:2px;font-variant-numeric:tabular-nums}.kpl-stv .chart .col.zero .v{color:#cbd5e1}.kpl-stv .chart .col.hot .v{color:var(--kdn-ink,#111827)}
.kpl-stv .xs{display:grid;grid-template-columns:repeat(auto-fit,minmax(0,1fr));gap:6px;font-size:11px;color:var(--kdn-muted,#6b7280);text-align:center}
.kpl-stv .gender{display:grid;gap:5px}.kpl-stv .gender button{display:grid;grid-template-columns:44px 1fr 44px;align-items:center;gap:8px;border:0;background:transparent;padding:2px 0;font:inherit;cursor:pointer}.kpl-stv .gender button:hover .bar{opacity:.85}
.kpl-stv .gender .lab{font-size:12.5px;font-weight:800;text-align:right}.kpl-stv .gender .n{font-size:12px;color:var(--kdn-muted,#6b7280)}
.kpl-stv .gender .bar{display:flex;gap:2px;height:18px}.kpl-stv .gender .bar i{display:flex;align-items:center;padding:0 6px;font-style:normal;font-size:11px;font-weight:800;color:#fff;min-width:0;overflow:hidden}.kpl-stv .gender .bar i.m{background:#3b82f6;border-radius:4px 0 0 4px}.kpl-stv .gender .bar i.f{background:#ec4899;border-radius:0 4px 4px 0;justify-content:flex-end}

.kpl-stv .gcard.low .chart .b{background:var(--c)}.kpl-stv .chart .col.hot.zero .v{color:#dc2626!important;font-size:11px}
.kpl-stv .chart .allzero{position:absolute;inset:16px 0 0;display:grid;place-items:center;font-size:12.5px;font-weight:700;color:var(--kdn-muted,#9ca3af);pointer-events:none}

/* 시간표 검증 다듬기 */
.kpl-ttv{font-size:13px}
.kpl-ttv .ctiles .top b{color:var(--kdn-ink,#111827)!important}
.kpl-ttv .card{gap:14px!important;padding:16px 18px!important}
.kpl-ttv .card header b{font-size:17px!important}.kpl-ttv .card header span{font-size:12.5px!important}
.kpl-ttv .sem{gap:8px!important}
.kpl-ttv .sem .semh>b{font-size:14px!important;min-width:44px}
.kpl-ttv .sem .semh .cm small{font-size:11.5px!important;color:var(--kdn-muted,#6b7280)!important;font-weight:800}
.kpl-ttv .sem .semh .cm i{font-size:12px!important;font-weight:600!important;padding:2px 8px!important;background:#f1f5f9!important;color:#334155!important;border:1px solid #e2e8f0}
.kpl-ttv .sem .grid{border-color:#e2e8f0!important;border-radius:10px!important}
.kpl-ttv .sem .g{padding:0 0 8px!important;gap:0!important}
.kpl-ttv .sem .gl{margin:0 0 4px!important;padding:6px 10px!important;background:#f8fafc!important;color:#374151!important;border-bottom:1px solid #e2e8f0!important;font-size:12.5px!important;font-weight:800}
.kpl-ttv .sem .g.ob .gl{background:#f5f3ff!important;color:#6d28d9!important;border-color:#ede9fe!important}
.kpl-ttv .sem .sub{padding:4px 10px!important;border-bottom:0!important;font-size:13px;line-height:1.4;color:var(--kdn-ink,#1f2937)}
.kpl-ttv .sem .sub span{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.kpl-ttv .sem .sub i{font-size:12px!important;font-weight:700!important;color:#64748b!important;flex:none}
.kpl-ttv .sem .sub:nth-child(odd){background:#fcfcfd}
.kpl-ttv .sem .obn{padding:6px 10px;font-size:13px!important}.kpl-ttv .sem .none{padding:6px 10px}
.kpl-ttv ul.bad{font-size:12.5px!important}.kpl-ttv ul.bad b{font-size:13px}
.kpl-ttv>.kpl-nil{font-size:12px!important}

/* 히트맵 */
.kpl-stv .hscroll{overflow-x:auto}
.kpl-stv .hm{width:100%;border-collapse:separate;border-spacing:3px;font-size:12.5px;min-width:560px}
.kpl-stv .hm th{font-size:12px;font-weight:800;color:var(--kdn-muted,#6b7280);text-align:center;padding:2px 4px;white-space:nowrap}
.kpl-stv .hm tbody th{text-align:left;color:var(--kdn-ink,#111827);font-size:12.5px;padding-right:10px}.kpl-stv .hm tbody th .sw{display:inline-block;width:8px;height:8px;border-radius:2px;background:var(--c);margin-right:6px}
.kpl-stv .hm td{padding:0}.kpl-stv .hm td button{display:block;width:100%;min-width:38px;height:30px;border:0;border-radius:6px;background:color-mix(in srgb,var(--c) calc(var(--a) * 100%),#f8fafc);font:inherit;font-size:12.5px;font-weight:800;color:var(--kdn-ink,#111827);cursor:pointer;font-variant-numeric:tabular-nums}
.kpl-stv .hm td button.dk{color:#fff}.kpl-stv .hm td button.z{color:#cbd5e1;background:#f8fafc}.kpl-stv .hm td button.none{background:#fee2e2;color:#b91c1c;font-size:11.5px}
.kpl-stv .hm td button:hover{outline:2px solid var(--c);outline-offset:-2px}
.kpl-stv .hm td.sum{text-align:center;font-weight:800;color:var(--kdn-ink-soft,#374151)}.kpl-stv .hm th.sum{color:var(--kdn-ink-soft,#374151)}

.kpl-stv .zline{margin:0;padding:10px 14px;border-radius:10px;background:var(--kdn-surface-2,#f8fafc);border:1px dashed var(--kdn-line,#e2e8f0);font-size:12.5px;color:var(--kdn-muted,#6b7280)}

/* 반별 한눈에 표 */
.kpl-stv .ov{padding:14px 16px!important}
.kpl-stv .ovt{width:100%;border-collapse:collapse;font-size:13px;min-width:820px}
.kpl-stv .ovt th,.kpl-stv .ovt td{padding:6px 6px;border-bottom:1px solid var(--kdn-line,#eef1f5);text-align:center;vertical-align:middle}
.kpl-stv .ovt thead th{background:var(--kdn-surface-2,#f8fafc);border-bottom:1.5px solid #cbd5e1;font-size:12px;font-weight:800;color:var(--kdn-ink-soft,#374151);white-space:nowrap}
.kpl-stv .ovt thead th .hd{display:inline-flex;align-items:center;gap:5px}.kpl-stv .ovt thead th .sw{width:8px;height:8px;border-radius:2px;background:var(--c)}.kpl-stv .ovt thead th small{display:block;font-size:10.5px;font-weight:600;color:var(--kdn-muted,#9ca3af)}
.kpl-stv .ovt th.cl{width:52px}.kpl-stv .ovt tbody th.cl button{border:0;background:transparent;font:inherit;font-size:13.5px;font-weight:800;color:var(--kdn-ink,#111827);cursor:pointer;text-decoration:underline dotted #cbd5e1;text-underline-offset:3px}
.kpl-stv .ovt td.nn{font-weight:800;width:44px}
.kpl-stv .ovt td.gd{width:110px}.kpl-stv .ovt td.gd .gb{display:flex;gap:1px;height:6px;border-radius:3px;overflow:hidden}.kpl-stv .ovt td.gd .gb .m{background:#60a5fa}.kpl-stv .ovt td.gd .gb .f{background:#f472b6}.kpl-stv .ovt td.gd small{font-size:11.5px;color:var(--kdn-muted,#6b7280)}.kpl-stv .ovt td.gd b.m{color:#1d4ed8}.kpl-stv .ovt td.gd b.f{color:#be185d}
.kpl-stv .ovt tbody tr:hover td,.kpl-stv .ovt tbody tr:hover th{background:#f8fafc}
.kpl-stv .ovt .cv{display:inline-grid;justify-items:center;gap:3px;min-width:44px;padding:3px 6px;border:0;border-radius:7px;background:transparent;font:inherit;cursor:pointer}
.kpl-stv .ovt .cv b{font-size:13.5px;font-weight:800;color:var(--kdn-ink,#111827);font-variant-numeric:tabular-nums}
.kpl-stv .ovt .cv .db{display:block;width:36px;height:4px;border-radius:2px;background:#eef1f5;overflow:hidden}.kpl-stv .ovt .cv .db i{display:block;height:100%;background:color-mix(in srgb,var(--c) 55%,#fff);border-radius:2px}
.kpl-stv .ovt .cv:hover{background:color-mix(in srgb,var(--c) 10%,#fff)}
.kpl-stv .ovt .cv.hot{background:var(--c)}.kpl-stv .ovt .cv.hot b{color:#fff}.kpl-stv .ovt .cv.hot .db{background:rgba(255,255,255,.35)}.kpl-stv .ovt .cv.hot .db i{background:#fff}
.kpl-stv .ovt .cv.none{background:#fee2e2}.kpl-stv .ovt .cv.none b{color:#b91c1c;font-size:12px}
.kpl-stv .ovt .z{color:#d1d5db;font-weight:800}
.kpl-stv .ovt td.io i{display:inline-block;margin:0 2px;padding:0 6px;border-radius:5px;font-style:normal;font-size:11.5px;font-weight:800}.kpl-stv .ovt td.io i.in{background:#dcfce7;color:#15803d}.kpl-stv .ovt td.io i.out{background:#ffedd5;color:#c2410c}
.kpl-stv .morecharts{border-radius:12px;border:1px solid var(--kdn-line,#e5e7eb);background:var(--kdn-surface,#fff)}.kpl-stv .morecharts>summary{padding:10px 14px;font-size:13.5px;font-weight:700;color:var(--kdn-ink-soft,#4b5563);cursor:pointer}.kpl-stv .morecharts>.grid{padding:0 12px 12px}

/* 반별 한눈에 표: 구분선·묶음 머리글, 막대 없이 숫자만 */
.kpl-stv .ovt{border:1px solid #cbd5e1;border-radius:10px;border-collapse:separate;border-spacing:0;overflow:hidden;font-size:13.5px}
.kpl-stv .ovt th,.kpl-stv .ovt td{padding:8px 6px!important;border-bottom:1px solid #e5e7eb!important;border-left:1px solid #f1f3f6}
.kpl-stv .ovt tr>*:first-child{border-left:0}
.kpl-stv .ovt .gs{border-left:1.5px solid #94a3b8!important}
.kpl-stv .ovt thead tr.grp th{padding:5px 6px!important;background:#eef2f7;font-size:11.5px;letter-spacing:.02em;color:#475569;border-bottom:1px solid #cbd5e1!important}
.kpl-stv .ovt thead tr.grp th.g1,.kpl-stv .ovt thead tr.grp th.g2,.kpl-stv .ovt thead tr.grp th.g3{border-left:1.5px solid #94a3b8!important}
.kpl-stv .ovt thead tr:last-child th{background:#f8fafc;border-bottom:1.5px solid #94a3b8!important;font-size:12px}
.kpl-stv .ovt tbody tr:last-child>*{border-bottom:0!important}
.kpl-stv .ovt tbody tr:nth-child(even)>*{background:#fbfcfd}
.kpl-stv .ovt tbody th.cl{background:#f8fafc!important}
.kpl-stv .ovt td.gd{white-space:nowrap}.kpl-stv .ovt td.gd b{font-size:12.5px;font-weight:700;margin:0 3px}.kpl-stv .ovt td.gd b.m{color:#1d4ed8}.kpl-stv .ovt td.gd b.f{color:#be185d}
.kpl-stv .ovt .cv{display:inline-block;min-width:34px;padding:2px 8px;border-radius:6px;font-size:13.5px;font-weight:700;color:var(--kdn-ink,#1f2937);font-variant-numeric:tabular-nums}
.kpl-stv .ovt .cv.hot{color:#fff;font-weight:800}.kpl-stv .ovt .cv.none{font-size:12px;font-weight:800;background:#fee2e2!important;color:#b91c1c!important}
.kpl-stv .ovt .z{color:#d1d5db;font-weight:400}

.kpl-grid td.nm .tags .apart{display:inline-flex;align-items:center;border-radius:7px;background:#fef3c7;color:#b45309;border:1px solid #fde68a;font-weight:800}
.kpl-grid .panel2.sepp .chips span.tok{border-color:#bbf7d0;background:#f0fdf4;color:#15803d}
.kpl-tg{display:grid;gap:8px;padding:14px 16px;border-radius:14px;border:1px solid #bbf7d0;background:#f7fdf9}.kpl-tg header{display:flex;align-items:baseline;gap:8px}.kpl-tg header b{font-size:15px;color:#166534}.kpl-tg header small{font-size:12.5px;color:#4b5563}.kpl-tg tr.bad td{background:#fffbeb}

.kpl-grid td.nm .tags .tset{display:inline-flex;align-items:center;border-radius:7px;font-weight:800;border:1.5px solid transparent}
.kpl-grid td.nm .tags .tset.c0{background:#dcfce7;color:#166534}.kpl-grid td.nm .tags .tset.c1{background:#ccfbf1;color:#115e59}.kpl-grid td.nm .tags .tset.c2{background:#e0f2fe;color:#075985}.kpl-grid td.nm .tags .tset.c3{background:#fef9c3;color:#854d0e}.kpl-grid td.nm .tags .tset.c4{background:#fae8ff;color:#86198f}.kpl-grid td.nm .tags .tset.c5{background:#ffe4e6;color:#9f1239}
.kpl-grid td.nm .tags .tset.apart{border-color:#f59e0b;box-shadow:0 0 0 1px #fde68a}

.kpl-grid td.nm .tags .tset{gap:4px;background:#1e293b!important;color:#fff!important;border:0!important;box-shadow:none!important;font-weight:700}
.kpl-grid td.nm .tags .tset .dot{width:7px;height:7px;border-radius:50%;background:var(--sc)}
.kpl-grid td.nm .tags .tset.apart{background:#fff7ed!important;color:#9a3412!important;outline:1.5px dashed #f59e0b}
.kpl-move .setmv{display:flex;flex-wrap:wrap;align-items:center;gap:6px 8px;padding:9px 12px;border-radius:10px;border:1px solid #cbd5e1;background:#f8fafc;font-size:13.5px;cursor:pointer}.kpl-move .setmv.on{border-color:#1e293b;background:#f1f5f9}
.kpl-move .setmv input{width:16px;height:16px;accent-color:#1e293b}.kpl-move .setmv .tag{padding:1px 8px;border-radius:6px;background:#1e293b;color:#fff;font-size:12px;font-weight:700}.kpl-move .setmv small{color:#b45309}
`;
