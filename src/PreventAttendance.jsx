import {
  changeAbsence, checkChange, AttendanceConflict, changeParticipation, addPlannedSessions,
  clearParticipation, undoParticipation, undoDay, appendManualSessions, newSessionId, programCredit as progFor,
} from "./preventEdit.js";
import LoadState from "./LoadState.jsx";
import { SectionMark } from "./ToolMark.jsx";
import MoreMenu from "./MoreMenu.jsx";
// 최성보 '출결·추가학습': 출석 2/3 이수 기준까지 과목별 여유(안전 카운트)를 나이스 등록 시수로 세고, 추가학습(예방지도) 출석부를 만들어요.
// 단계: ① 자료 올리기(나이스 과목별 이수 현황·개인별 출결 현황·학생별 프로그램 시수) → ② 현황(학생별 카드)
// → ③ 출결 입력(남은 등교일 표·달력) → ④ 예방지도 출석부(최대 인정 시수만큼 등교한 날로 자동 채우기·인쇄)
import React, { useEffect, useMemo, useRef, useState } from "react";
import NeisLessons from "./NeisLessons.jsx";
import MinimumPrint from "./MinimumPrint.jsx";
import { isNewUi } from "./uiMode.js";
import "./graphiteMinimum.css";
import "./preventControls.css";
import "./preventStatusReview.css";
import { currentShortage, statusCsv } from "./preventStatusReview.js";
import "./minimumProgress.css";
import "./preventLedger.css";
import "./neisStatus.css";
import "./preventWorkspace.css";
import "./attendanceLayout.css";
import { createPortal } from "react-dom";
import { PanelRightClose, PanelRightOpen, ArrowLeft, ArrowRight, BookOpen, Users, ChevronDown, Download, Compass, Bell, CalendarDays, Table2, User, Lightbulb, RotateCcw, Check, ChevronLeft, ChevronRight, ClipboardCheck, FileText, FileUp, Loader2, Plus, Printer, Shuffle, Trash2, Upload, Wand2, X } from "lucide-react";
import { readStorage, updateStorage, writeStorage } from "./storage.js";
import { booksForAssignment } from "./lessonStamps.js";
import AddLearningPlan, { planKeyOf } from "./AddLearningPlan.jsx";
import { RecognitionReason } from "./PlanRecognition.jsx";
import { confirmList, failByStudent, markFail, marksOf, verdict } from "./addFail.js";
import { patchBook } from "./addDates.js";
import { assignedTeachers, dropStudent, goneTeachers, stripPlanTeachers } from "./leaveStudent.js";
import { PREVENT_NOTICE_KEY } from "./PreventNotice.jsx";
import { schoolYearOf } from "./curriculum.js";
import { attendanceBook, partOf, spanLabel } from "./preventBook.js";
import { BOOK_CSS, printFrame } from "./bookPrint.js";
import { parseSubjectStatusSheets, parseAttendanceRows, parseProgramRows, offDaysFrom, schoolDays, registrationDate, subjectStatus, forecastLabel, sessionHours, sameSubject, absenceEffect, attendanceMark, isoOf, dateOf, PREVENT_METHODS, EMO_METHODS, parseTeacherSheets, attendHours, spreadDays, guidanceText, progGenCap, PROG_GEN_RATE, pickSessionDates } from "./preventAttendance.js";

import { preventionSemester as semesterNow } from "./rolloverSafety.js";
// 학년마다 따로 저장해요(2학년은 예전 키 그대로)
const keyOf = (year, sem, grade = "2") => `kd_min_prevent_v1:${year}:${sem}${String(grade) === "2" ? "" : `:g${grade}`}`;
const EMPTY = { baseDate: "", endDate: "", offDays: [], students: {}, absences: {}, programs: {}, sessions: {}, teachers: {}, maxHours: {}, uploads: {} };
const WD = ["일", "월", "화", "수", "목", "금", "토"];
const md = iso => { const d = dateOf(iso); return `${d.getMonth() + 1}/${d.getDate()}(${WD[d.getDay()]})`; };
const creditOf = row => Math.max(1, Math.round((Number(row?.credit) || Number(row?.total) || 16) / 16));
// 교수부 프로그램 인정 시수: 과목 없이 적힌 공통(정서지원) 시수는 추가학습 시수의 60%까지만, 과목이 적힌 시수는 그대로
const ACAD = { reached: ["k-ok", "도달"], fail: ["k-bad", "미도달 → 보충지도"], risk: ["k-mid", "주의"], check: ["", "확인 필요"] };
function AcadCell({ a, compact = false }) {
  if (!a) return <td className="muted">–</td>;
  const [cls, txt] = ACAD[a.status] || ["", "확인 필요"];
  const score = (a.status === "reached" || a.status === "fail") && Number.isFinite(a.score) ? ` · ${a.score}점` : "";
  return <td title={a.label || ""}><em className={`tag ${cls}`}>{compact && a.status === "fail"
    ? <span>미도달{score}<br />보충지도</span>
    : txt + score}</em></td>;
}
const toneOf = st => st.status === "check" ? "mid" : (st.status === "fail" ? "bad" : st.status === "ok" ? "ok" : st.safe <= 2 ? "mid" : "fine");

async function readSheets(file) {
  const mod = await import("xlsx"); const XLSX = mod.default?.utils ? mod.default : mod;
  const wb = XLSX.read(await file.arrayBuffer(), { type: "array" });
  return wb.SheetNames.map(name => ({ name, rows: XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, defval: "" }) }));
}

const NO_DRAFT = {}, failDrafts = { all: {} }, dateDraftsKept = { all: {} };
export default function PreventAttendance({ route, onView, grade = "2", siteDb = {}, accounts = {}, roster = {}, academics = {}, academicCalendar = {}, weeklyOf = null, actor = null, showToast = () => {} }) {
  const year = schoolYearOf(); const [sem, setSem] = useState(semesterNow());
  const key = keyOf(year, sem, grade);
  SITE_TEACHERS = useMemo(() => buildSiteTeachers(accounts, siteDb, grade, sem), [accounts, siteDb, grade, sem]);
  // 공통과목 학업성취율(최성보 현황 확인의 계산): 과목마다 40% 도달 여부
  const acadOf = (sid, subject) => (academics?.[sid] || []).find(a => a.courseType === "common" && sameSubject(a.subject, subject)) || null;
  const hasAcad = Object.values(academics || {}).some(list => (list || []).some(a => a.courseType === "common"));
  const [data, setData] = useState(null);
  const [step, setStep] = useState("");
  const [focus, setFocus] = useState("");
  const [flt, setFlt] = useState("all");
  const firstRef = useRef("");
  // 화면 기억: 단계·탭·학생·과목을 기억해 다시 들어와도 그 화면으로 열려요. 이동할 때마다 '이전 화면'으로 돌아갈 수 있어요.
  const [ui, setUiRaw] = useState({});
  const [hist, setHist] = useState([]);
  const pendingY = useRef(null);
  const setUi = patch => setUiRaw(u => ({ ...u, ...patch }));
  const [flowOpen, setFlowOpen] = useState(false);
  const [semesterOpen, setSemesterOpen] = useState(false);
  const statsId = React.useId();
  // 처음 온 선생님에게 화면을 하이라이트하며 소개해요(한 번 보면 다시 뜨지 않고, '둘러보기'로 다시 볼 수 있어요)
  const [tour, setTour] = useState(null);
  // 둘러보기는 저절로 열지 않아요(다른 안내 팝업과 겹치지 않게). 위쪽 '둘러보기' 단추로 열어요.
  useEffect(() => { if (!focus && firstRef.current) setFocus(firstRef.current); });
  const today = isoOf(new Date());
  const [retryLoad, setRetryLoad] = useState(0);
  const [readError, setReadError] = useState(false);
  const activeKey = useRef(null);
  useEffect(() => {
    let on = true;
    setData(null);
    setReadError(false);
    readStorage(key, EMPTY, { throwOnError: true }).then(v => {
      if (!on) return;
      const d = { ...EMPTY, ...(v || {}) };
      let mem = null;
      try { mem = JSON.parse(localStorage.getItem(`kd_kpa_nav:${key}`) || "null"); } catch {}
      activeKey.current = key;
      setHist([]);
      setUiRaw(mem?.ui || {});
      setFlt("all");
      setFocus(mem?.focus || "");
      setData(d);
      setStep(Object.keys(d.students || {}).length ? (mem?.step || "status") : "upload");
    }).catch(() => { if (on) setReadError(true); });
    return () => { on = false; activeKey.current = null; };
  }, [key, retryLoad]);
  useEffect(() => { if (activeKey.current !== key || !data || !step) return; try { localStorage.setItem(`kd_kpa_nav:${key}`, JSON.stringify({ step, focus, ui })); } catch { /* 저장소를 못 쓰면 기억하지 않아요 */ } }, [key, data, step, focus, ui]);
  useEffect(() => { if (pendingY.current == null) return; const y = pendingY.current; pendingY.current = null; requestAnimationFrame(() => window.scrollTo?.({ top: y, behavior: "smooth" })); });
  // 미도달 확정에서 고르고 아직 '확정'을 누르지 않은 선택. 다른 단계나 탭에 다녀와도 남는다.
  const draftId = `${key}|${actor?.id || ""}`;
  const [drafts, setDrafts] = useState(failDrafts.all);
  const failDraft = drafts[draftId] || NO_DRAFT;
  const setFailDraft = fn => setDrafts(all => (failDrafts.all = { ...all, [draftId]: fn(all[draftId] || NO_DRAFT) }));
  // 추가학습 출석부 날짜에서 고치고 아직 저장하지 않은 값
  const [dateDrafts, setDateDrafts] = useState(dateDraftsKept.all);
  const dateDraft = dateDrafts[draftId] || NO_DRAFT;
  const setDateDraft = fn => setDateDrafts(all => (dateDraftsKept.all = { ...all, [draftId]: fn(all[draftId] || NO_DRAFT) }));
  const hasDraft = Object.keys(failDraft).length + Object.keys(dateDraft).length > 0;
  useEffect(() => {
    if (!hasDraft) return undefined;
    const leave = e => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", leave);
    return () => window.removeEventListener("beforeunload", leave);
  }, [hasDraft]);
  const save = async (fn, msg) => {
    if (activeKey.current !== key) return false;
    let conflict = null;
    const result = await updateStorage(key, EMPTY, cur => {
      const current = { ...EMPTY, ...cur };
      conflict = null;
      try {
        const next = fn(current);
        return next === current ? cur : next;
      } catch (error) {
        if (error instanceof AttendanceConflict) conflict = current;
        throw error;
      }
    }, { requireLoaded: true })
      .catch(error => ({ ok: false, error: error?.message }));
    if (activeKey.current !== key) return false;
    if (conflict) setData(conflict);
    if (!result?.ok) { showToast(result?.error || "저장하지 못했습니다. 다시 시도해 주세요.", "error"); return false; }
    if (activeKey.current === key) {
      setData({ ...EMPTY, ...result.value });
      if (msg) showToast(msg, "success");
    }
    return true;
  };
  // 학생 빼기: 그 학생의 담당 선생님 지정과 미도달 확정, 그 학생 때문에만 계획서에 들어간 담당교사까지 정리한다.
  const removeStudent = async sid => {
    let gone = [];
    const ok = await save(v => {
      gone = goneTeachers(v, sid, { teacherFor, official: s => subjectTeacherNames(accounts, grade, sem, s), same: sameSubject });
      return dropStudent(v, sid);
    });
    if (!ok) return;
    setFailDraft(d => Object.fromEntries(Object.entries(d).filter(([, e]) => e.sid !== sid)));
    setDateDraft(d => Object.fromEntries(Object.entries(d).filter(([path]) => JSON.parse(path)[1] !== sid)));
    const plans = gone.length ? await updateStorage(planKeyOf(year, sem, grade), {}, cur => stripPlanTeachers(cur, gone, sameSubject), { requireLoaded: true })
      .catch(() => ({ ok: false })) : { ok: true };
    showToast(plans?.ok ? "학생을 대상에서 뺐습니다." : "학생은 뺐지만 추가학습 계획서의 담당교사는 고치지 못했습니다. 계획서에서 확인하세요.", plans?.ok ? "success" : "error");
  };
  const by = actor?.name || actor?.id || "교사";
  const resolveName = useMemo(() => { const map = new Map(); Object.entries(roster || {}).forEach(([sid, s]) => { const n = String(s?.name || "").trim(); if (!n) return; map.set(n, map.has(n) ? "" : sid); }); return n => map.get(String(n || "").trim()) || ""; }, [roster]);

  const off = useMemo(() => offDaysFrom(academicCalendar, data?.offDays || []), [academicCalendar, data?.offDays]);
  const registered = useMemo(() => Object.fromEntries(Object.entries(data?.students || {}).map(([sid, student]) =>
    [sid, registrationDate(student)])), [data?.students]);
  const firstDate = [data?.baseDate, ...Object.values(registered)].filter(Boolean).sort()[0];
  const endGuess = useMemo(() => (academicCalendar?.events || []).filter(e => /방학식|종업식/.test(e.label || "")).map(e => e.date).filter(d => firstDate && d > firstDate).sort()[0] || "", [academicCalendar, firstDate]);
  const endDate = data?.endDate || endGuess;
  const days = useMemo(() => { if (!firstDate || !endDate) return []; const d = dateOf(firstDate); d.setDate(d.getDate() + 1); return schoolDays(isoOf(d), endDate, off); }, [firstDate, endDate, off]);
  const leftDays = days.filter(d => d >= today).length;
  const sids = useMemo(() => Object.keys(data?.students || {}).sort(), [data?.students]);
  const weeklyCache = useMemo(() => { const out = {}; if (weeklyOf) sids.forEach(sid => { try { out[sid] = weeklyOf(sid, sem, grade); } catch { out[sid] = null; } }); return out; }, [weeklyOf, sids, sem, grade]);
  const sessionsFor = subject => Object.entries(data?.sessions || {}).filter(([s]) => sameSubject(s, subject)).flatMap(([, list]) => list);
  const statusOf = (sid, row) => {
    const sess = sessionHours(sessionsFor(row.subject), sid).total;
    const prog = progFor(data.programs?.[sid], row.subject, Number(Object.entries(data.maxHours || {}).find(([k]) => sameSubject(k, row.subject))?.[1]) || creditOf(row) * 3);
    return { ...subjectStatus({
      row, days, registered: registered[sid], baseDate: data.baseDate,
      absences: data.absences?.[sid], weekly: data.weekly?.[sid] || weeklyCache[sid],
      dayTT: data.dayTT?.[sid], checks: data.lessonChecks?.[sid]?.[row.subject],
      subjects: data.students[sid].subjects.map(r => r.subject),
    }), sess, prog };
  };
  const subjects = useMemo(() => { const set = []; sids.forEach(sid => (data.students[sid].subjects || []).forEach(r => { if (!set.some(s => sameSubject(s, r.subject))) set.push(r.subject); })); return set.sort((a, b) => a.localeCompare(b, "ko")); }, [data?.students, sids]); // eslint-disable-line react-hooks/exhaustive-deps

  const compact = isNewUi();
  const lastRoute = useRef(null);
  useEffect(() => {
    if (!data || !compact || !route || route === lastRoute.current) return;
    lastRoute.current = route;
    const nextStep = route.target === "plan" ? "plan" : sids.length ? "status" : "upload";
    if (step && (step !== nextStep || (step === "status" && (ui.sview === "matrix") !== (route.target === "matrix")))) {
      setHist(h => [...h.slice(-19), {step, focus, ui, y:0}]);
    }
    setStep(nextStep);
    setUi({sview:route.target==="matrix"?"matrix":"summary",planSubject:"",planRecognition:false,planFail:""});
  }, [route, data, compact]);
  useEffect(() => {
    if (compact && data) onView?.(step==="plan"?"plan":step==="status"&&ui.sview==="matrix"?"matrix":"prevent", step);
  }, [compact, step, ui.sview, !!data, onView]);
  if (readError) return <div className="kpa" role="alert"><style>{CSS}</style>출결 자료를 불러오지 못했습니다. <button type="button" className="kpa-btn" onClick={()=>setRetryLoad(n=>n+1)}>다시 불러오기</button></div>;
  if (!data || activeKey.current !== key) return <div className="kpa"><style>{CSS}</style><LoadState title="예방지도 출결"/></div>;
  const nameOf = sid => data.students[sid]?.name || roster?.[sid]?.name || sid;
  const label = sid => `${Number(sid.slice(1, 3))}-${Number(sid.slice(3, 5))} ${nameOf(sid)}`;
  const info = {};
  sids.forEach(sid => { const list = (data.students[sid].subjects || []).map(row => ({ row, st: statusOf(sid, row) })).sort((a, b) => rankOf(a.st) - rankOf(b.st)); info[sid] = { list, fail: list.filter(x => x.st.status === "fail").length, risk: list.filter(x => x.st.status === "possible" && x.st.safe <= 2).length, check: list.filter(x => x.st.status === "check").length, min: list.length ? rankOf(list[0].st) : 1000 }; });
  const failN = sids.reduce((a, sid) => a + info[sid].fail, 0), riskN = sids.reduce((a, sid) => a + info[sid].risk, 0);
  const ranked = [...sids].sort((a, b) => (info[a].min - info[b].min) || a.localeCompare(b));
  const ids = ranked.filter(sid => flt === "all" || (flt === "risk" ? info[sid].fail : info[sid].list.some(x => sameSubject(x.row.subject, flt.slice(2)))));
  const fsid = focus && sids.includes(focus) ? focus : ids[0] || ranked[0] || "";
  firstRef.current = fsid;
  const sessN = Object.values(data.sessions || {}).reduce((a, l) => a + l.length, 0);
  const cur = step || (sids.length ? "status" : "upload");
  const planMode = compact && cur === "plan" && !tour;
  const bookMode = compact && cur === "book" && !tour;
  const linkRate = Number.isFinite(Number(data.linkRate)) && data.linkRate !== "" && data.linkRate != null ? Number(data.linkRate) : 60;
  // 두 화면 모두 출석부의 전체 차시를 사용한다. 표시 중인 4개 차시로 합계를 제한하지 않는다.
  const recognitionOf = requestedSubject => {
    const subject = subjects.find(s => sameSubject(s, requestedSubject)) || requestedSubject;
    const entries = sids.flatMap(sid => {
      const item = info[sid].list.find(({ row }) => sameSubject(row.subject, subject));
      return item ? [{ sid, ...item }] : [];
    });
    const max = Number(data.maxHours?.[subject]) || creditOf(entries[0]?.row) * 3;
    const cap = Math.floor((max * linkRate) / 100);
    return entries.map(({ sid, st }) => {
      const prog = progFor(data.programs?.[sid], subject, max);
      const row = { sid, label: label(sid), name: nameOf(sid), st, max, cap, prog, got: st.sess };
      return { ...row, ...participationFor(row) };
    });
  };
  // 추가학습 출석부·총괄표 명단: 선생님이 확정한 미도달 학생. 판정을 못 했고 확정하지도 않은 학생은 수만 알린다.
  const confirmOf = subject => confirmList(recognitionOf(subject).map(({ sid, name, st }) => ({
    sid, name, status: verdict(st), auto: st.status === "fail", need: st.need, att: st.status === "check" ? null : st.att,
  })), marksOf(data, subject, sameSubject)).map(s => ({
    ...s, label: `${Number(s.sid.slice(1, 3))}-${Number(s.sid.slice(3, 5))} ${s.name || nameOf(s.sid)}`, name: s.name || nameOf(s.sid), teacher: teacherFor(data, subject, s.sid),
  }));
  const targetsOf = subject => {
    const list = confirmOf(subject);
    return {
      targets: list.filter(s => s.on).map(({ sid, name, teacher }) => ({ sid, name, teacher })),
      unsure: list.filter(s => !s.marked && s.status === "확인 필요").length,
    };
  };
  const rosterNames = Object.fromEntries(Object.entries({ ...roster, ...data.students }).filter(([sid, s]) => /^\d{5}$/.test(sid) && sid[0] === String(grade) && s?.name).map(([sid, s]) => [sid, String(s.name).trim()]).sort(([a], [b]) => a.localeCompare(b)));
  const STEPS = [["upload", "자료 올리기", sids.length ? `학생 ${sids.length}명 · 기준일 ${data.baseDate ? md(data.baseDate) : "-"}` : "나이스 파일 3종"], ["status", "현황 보기", sids.length ? `미도달 ${failN} · 위험 ${riskN}` : "자료를 먼저 올려요"], ["attend", "출결 입력", endDate ? `남은 등교일 ${leftDays}일` : "학기 끝 날짜 필요"], ["book", "예방지도 출석부", `차시 ${sessN}개 · 인정 ${linkRate}%`], ["plan", "추가학습 계획서", "학교 양식 · 한글 파일"]];
  // 1학년: 현황 보기 다음에 반별 분류(성적 미도달·예상 → 추가학습, 출결 미도달 → 예방지도)
  if (String(grade) === "1") STEPS.splice(2, 0, ["sort", "반별 분류", sortNote(sids, info, acadOf)]);
  const next = (String(grade) === "1" ? { upload: "status", status: "sort", sort: "attend", attend: "book", book: "plan" } : { upload: "status", status: "attend", attend: "book", book: "plan" })[cur];
  const snap = () => ({ step: cur, focus: fsid, ui, y: window.scrollY || 0 });
  const nav = ({ step: st, focus: fc, ui: u } = {}, { top = false } = {}) => {
    setHist(h => [...h.slice(-19), snap()]);
    if (st === "plan") {
      const fromBook = cur === "book" && ui.book === "subject";
      const planSubject = fromBook ? subjects.find(s => s === ui.bsub) || subjects[0] : ui.planSubject;
      setUi({ planRecognition: fromBook, planSubject, planFail: "" });
    }
    if (st) setStep(st); if (fc) setFocus(fc); if (u) setUi(u);
    if (top) { const el = document.querySelector(".kpa"); const y = el ? el.getBoundingClientRect().top + window.scrollY - 70 : 0; if ((window.scrollY || 0) > y) window.scrollTo?.({ top: y, behavior: "smooth" }); }
  };
  const back = () => { const last = hist[hist.length - 1]; if (!last) return; setHist(h => h.slice(0, -1)); setStep(last.step); setFocus(last.focus); setUiRaw(last.ui || {}); pendingY.current = last.y; };
  const placeOf = x => { if (!x) return ""; const nm = (STEPS.find(s => s[0] === x.step) || [])[1] || ""; if (x.step === "book") return x.ui?.book === "subject" ? `과목별 출석부${x.ui?.bsub ? ` · ${x.ui.bsub}` : ""}` : `학생별로 만들기${x.focus && sids.includes(x.focus) ? ` · ${label(x.focus)}` : ""}`; if (x.step === "status") return `현황 보기 · ${({summary:"출결 요약",matrix:"과목별 현황",subject:"과목별",student:"학생별"})[x.ui?.sview] || (compact ? "출결 요약" : "학생별")}`; return nm; };
  const prev = hist[hist.length - 1];
  const backButton = (prev || compact) && <div className="kpa-back"><button type="button" data-kdn-bare disabled={!prev} onClick={back} title={`이전 화면 · ${placeOf(prev)}`}><ArrowLeft size={15} /> 이전 화면<span>{placeOf(prev)}</span></button></div>;
  const common = { resolveName, ui, setUi, nav, weeklyCache, data, save, sids, ids, info, label, nameOf, statusOf, days, off, today, subjects, endDate, by, showToast, year, sem, focus: fsid, setFocus, flt, setFlt, linkRate, academicCalendar, acadOf, hasAcad, grade, go: k => nav({ step: k }, { top: true }) };

  const has = sids.length > 0;
  const tourSteps = [
    { sel: ".kpa-steps", title: `${STEPS.length}단계로 진행해요`, body: `${STEPS.map(([, label]) => label).join(" → ")} 순서예요. 단계를 누르면 언제든 그 화면으로 가요.` },
    ...(compact ? [{ sel: ".kpa-sem", title: "학기", body: "보고 싶은 학기를 여기서 바꿔요." },
      { go: () => setStep("upload"), sel: ".kpa-enddate", title: "마지막 수업일", body: "이 날짜까지의 시간표로 예상 수업을 표시해요." }]
      : [{ sel: ".kpa-ctl", title: "학기와 마지막 수업일", body: "이 날짜까지의 시간표로 예상 수업을 표시해요." }]),
    has && { go: () => setStep("status"), sel: ".kpa-sum2", title: "현황 보기", body: "나이스에 등록된 과목별 출석시수로만 도달을 판정해요. 미도달 학생이 예방지도 대상이에요." },
    has && { go: () => { setStep("status"); setUi({ sview: "student" }); }, sel: ".kpa-pane .kpa-split", title: "학생별 · 과목별로 보기", body: "왼쪽에서 학생(또는 과목)을 고르면 과목마다 이수 기준 출석, 나이스 출석, 결석 가능 시간이 나와요." },
    has && { go: () => setStep("attend"), sel: ".kpa-pane", title: "출결 입력", body: "나이스 이수 현황 등록일 이후의 결석·출석정지를 적어요. 칸이나 달력의 날짜를 누르면 지각·조퇴와 시간표 변경(교체·보강)도 적을 수 있고, 예상 시수에만 반영돼요." },
    has && { go: () => setStep("book"), sel: ".kpa-bigtabs", title: "예방지도 출석부", body: "학생별로 만들기는 학생 한 명의 과목마다 날짜를 채우고, 과목별 출석부는 과목 하나를 고치고 인쇄해요." },
    has && { go: () => { setStep("book"); setUi({ book: "student" }); }, sel: '.kpa-tbin[aria-label="채우기 설정"]', title: "채우기 설정", body: "날짜를 고르는 방식, 기간, 운영 방법을 여기서 바로 바꿔요." },
    has && { go: () => setStep("plan"), sel: ".kap-batch-open", title: "추가학습 계획서", body: "차시 일괄 입력에서 여러 차시의 학습 내용과 담당 교사를 한꺼번에 적거나 엑셀을 붙여넣을 수 있어요." },
    { sel: ".kpa-tour-btn", title: "언제든 다시 보기", body: "이 안내는 '둘러보기'로, 예방지도와 추가학습의 관계는 '전체 흐름 보기'로 다시 볼 수 있어요." },
  ].filter(Boolean);
  const semesterButtons = className => <div className={className} role="group" aria-label="학기">{["1", "2"].map(v => <button key={v} type="button" data-kdn-bare aria-pressed={sem === v} onClick={() => setSem(v)}>{v}학기</button>)}</div>;
  const saveEndDate = value => save(v => ({ ...v, endDate: value }));
  const endTour = () => { try { localStorage.setItem(TOUR_KEY, "1"); } catch { /* 저장소를 못 쓰면 다음에 또 보여요 */ } if (tour) { setStep(tour.step || cur); setUiRaw(tour.ui || {}); } setTour(null); };

  return <div className="kpa" data-book-mode={bookMode || undefined}><style>{CSS}</style>
    {tour && <Tour steps={tourSteps} onClose={endTour} />}
    {(() => { const startIso = data.attFrom || data.baseDate || ""; const t0 = startIso ? dateOf(startIso).getTime() : 0, t1 = endDate ? dateOf(endDate).getTime() : 0, tn = dateOf(today).getTime(); const pct = t0 && t1 > t0 ? Math.round(Math.max(0, Math.min(1, (tn - t0) / (t1 - t0))) * 100) : 0;
      return <section className="kpa-hd" data-plan-mode={planMode || undefined}>
        <div className="band" id={statsId} hidden={compact && !tour && !semesterOpen}>
          <div className="top">
            <span className="ey">{year}학년도 {sem}학기 · {grade}학년 최성보</span>
            <div className="ctl">
              {!compact && <div className="kpa-ctl">
                {semesterButtons("seg")}
                <label className="dt" title="마지막 수업일"><CalendarDays size={15} aria-hidden="true" /><span>마지막 수업</span><input type="date" value={endDate || ""} onChange={e => saveEndDate(e.target.value)} aria-label="마지막 수업일" /></label>
              </div>}
              <span className="kpa-pills"><button type="button" data-kdn-bare className={`kpa-pill${flowOpen ? " on" : ""}`} aria-expanded={flowOpen} onClick={() => setFlowOpen(v => !v)}><BookOpen size={15} /> {flowOpen ? "흐름 접기" : "전체 흐름"}</button><button type="button" data-kdn-bare className="kpa-pill kpa-tour-btn" onClick={() => setTour({ step: cur, ui })}><Compass size={15} /> 둘러보기</button></span>
            </div>
          </div>
          <div className="mid">
            <div className="left"><small>남은 등교일</small><div><b>{endDate ? leftDays : "-"}</b><span>일</span></div></div>
            {sids.length > 0 && <dl className="nums">
              <div><dt>학생</dt><dd>{sids.length}<small>명</small></dd></div>
              <div className={failN ? "bad" : ""}><dt>미도달</dt><dd>{failN}<small>건</small></dd></div>
              <div className={riskN ? "warn" : ""}><dt>위험</dt><dd>{riskN}<small>건</small></dd></div>
              <div><dt>예방지도 차시</dt><dd>{sessN}<small>개</small></dd></div>
              <div><dt>출결 파일 종료일</dt><dd className="dt">{data.baseDate ? md(data.baseDate) : "-"}</dd></div>
            </dl>}
          </div>
          {startIso && endDate && <div className="prog" title={`학기 ${pct}% 지남`}><span>{md(startIso)}</span><i><u style={{ width: `${Math.max(2, pct)}%` }} /></i><span>{md(endDate)} 마지막 수업</span></div>}
        </div>
        {compact && flowOpen && <div className="kpa-current-step">
          <b>{STEPS.find(([key]) => key === cur)?.[1]} 안내</b>
          {startIso && endDate && <span>{md(startIso)} – {md(endDate)} · 학기 진행률 {pct}%</span>}
          <p>{STEP_HINT[cur](linkRate)}</p>
        </div>}
        <nav className="kpa-steps" data-count={STEPS.length} aria-label="단계">{STEPS.map(([k, l, note], i) => <button key={k} title={note} type="button" data-kdn-bare aria-current={cur === k ? "step" : undefined} className={cur === k ? "on" : ""} onClick={() => { if (k !== cur) nav({ step: k }); }}><i>{compact && k === "upload" && has && k !== cur ? <Check size={15} aria-label="자료 등록됨"/> : i + 1}</i><span><b>{l}</b><small>{note}</small></span></button>)}</nav>
        {compact ? <div className={`kpa-stage-tools kpa-book-tools${planMode ? " kpa-plan-tools" : ""}`}>
          {planMode && <select aria-label="최성보 단계 이동" value={cur} onChange={e => nav({step:e.target.value},{top:true})}>
            {STEPS.map(([k,l],i)=><option key={k} value={k}>{i+1} · {l}</option>)}
          </select>}
          {semesterButtons("kpa-sem")}
          <button type="button" data-kdn-bare className="kpa-book-toggle" aria-expanded={semesterOpen} aria-controls={statsId} aria-label={sem+"학기 현황"}
            onClick={()=>setSemesterOpen(v=>!v)}>현황 <ChevronDown size={15} /></button>
          {backButton}
        </div> : backButton}
      </section>; })()}
    {flowOpen && <FlowGuide cur={cur} steps={STEPS} linkRate={linkRate} setRate={v => save(d => ({ ...d, linkRate: v }))} onClose={() => setFlowOpen(false)} />}
    {!bookMode && <p className="kpa-hint" role="note"><Lightbulb size={16} aria-hidden="true" /><b>{STEPS.findIndex(s => s[0] === cur) + 1}단계 · 할 일</b><span>{STEP_HINT[cur](linkRate)}</span></p>}
    {!sids.length && cur !== "upload" && <p className="nil">아직 대상 학생이 없어요. ① 자료 올리기에서 나이스 '과목별 이수 현황'을 올려 주세요.</p>}
    <div className="kpa-pane" key={cur}>
    {cur === "upload" && <UploadStep {...common} onEndDate={compact ? saveEndDate : null} resolveName={resolveName} onRemove={removeStudent} failsOf={() => new Map(failByStudent(subjects.map(s => [s, confirmOf(s)])).map(s => [s.sid, s.count]))} />}
    {cur === "status" && sids.length > 0 && <StatusStep {...common} failN={failN} riskN={riskN} leftDays={leftDays} />}
    {cur === "sort" && sids.length > 0 && <SortStep {...common} />}
    {cur === "attend" && sids.length > 0 && <AttendStep {...common} />}
    {cur === "book" && sids.length > 0 && <BookStep {...common} recognitionOf={recognitionOf} sessionsFor={sessionsFor} foldSettings={bookMode} />}
    {cur === "plan" && <AddLearningPlan initialSubject={ui.planSubject} initialRecognition={ui.planRecognition} initialFail={ui.planFail} registered={sids.map(sid => ({ sid, label: label(sid), name: nameOf(sid) }))}
      recognitionOf={recognitionOf} linkRate={linkRate} targetsOf={targetsOf} confirmOf={confirmOf} rosterNames={rosterNames}
      draft={failDraft} setDraft={setFailDraft}
      dateInfo={{ saved: data.addBook, draft: dateDraft, setDraft: setDateDraft, absences: data.absences, off, endDate, basis: data.baseDate ? md(data.baseDate) : "",
        onSave: async patch => { const ok = await save(v => ({ ...v, addBook: patchBook(v.addBook, patch) })); if (ok) setDateDraft(d => Object.fromEntries(Object.entries(d).filter(([k, x]) => patch[k] !== x))); return ok; } }}
      onConfirm={entries => save(v => entries.reduce((data, e) => markFail(data, e.subject, e, e.on, sameSubject), v))}
      onTeacher={(subject, sid, name) => save(v => setTeacherOf(v, subject, sid, name))}
      onEditTeachers={() => nav({ step: "book", ui: { book: "teachers" } }, { top: true })}
      onShowBook={subject => nav({ step: "book", ui: { book: "subject", bsub: subject } }, { top: true })} year={year} sem={sem} grade={grade} subjects={subjects} by={by} showToast={showToast}
      creditOf={subject => { const vals = sids.flatMap(sid => (data.students[sid].subjects || []).filter(r => sameSubject(r.subject, subject)).map(r => Number(r.credit) || Number(r.total) || 0)).filter(Boolean); if (!vals.length) return 4; const v = vals.sort((a, b) => vals.filter(x => x === b).length - vals.filter(x => x === a).length)[0]; return Math.max(1, Math.min(4, v <= 4 ? v : Math.round(v / 16))); }}
      teachersOf={subject => Array.from(new Set(sids.filter(sid => (data.students[sid].subjects || []).some(r => sameSubject(r.subject, subject))).map(sid => teacherFor(data, subject, sid)).filter(Boolean)))}
      allTeachersOf={subject => subjectTeacherNames(accounts, grade, sem, subject)} />}
    </div>
    {next && (cur === "upload" ? sids.length > 0 : true) && <div className="kpa-next"><button type="button" data-kdn-bare onClick={() => nav({ step: next }, { top: true })}>다음: {STEPS.find(s => s[0] === next)[1]} <ArrowRight size={15} /></button></div>}
  </div>;
}

// ── 1학년 반별 분류(단계 마법사): ① 반 고르기 → ② 분류 확인 → ③ 학생별 처리
// 성적(공통과목 학업성취율 40%) 미도달·미도달 예상이면 출결과 관계없이 추가학습, 그 밖에 출결 미도달이면 예방지도
const ACAD_LOW = a => a && (a.status === "fail" || a.status === "risk");
const TRACKS = [["add", "추가학습"], ["prev", "예방지도"], ["none", "제외"]];
function sortItems(sids, info, acadOf, track = {}) {
  const out = [];
  sids.forEach(sid => (info[sid]?.list || []).forEach(({ row, st }) => {
    const a = acadOf(sid, row.subject); const byAcad = ACAD_LOW(a); const byAtt = needsBook(st);
    if (!byAcad && !byAtt) return;
    const auto = byAcad ? "add" : "prev"; const set = track[sid]?.[row.subject];
    out.push({ sid, row, st, a, byAcad, byAtt, auto, track: TRACKS.some(t => t[0] === set) ? set : auto });
  }));
  return out;
}
const classOf = sid => Number(String(sid).slice(1, 3)) || 0;
function sortNote(sids, info, acadOf) { const it = sortItems(sids, info, acadOf); return sids.length ? `추가학습 ${it.filter(x => x.auto === "add").length} · 예방지도 ${it.filter(x => x.auto === "prev").length}` : "자료를 먼저 올려요"; }
function SortStep({ ui = {}, setUi = () => {}, nav = () => {}, data, save, sids, info, label, nameOf, acadOf, year, sem, showToast = () => {} }) {
  const items = sortItems(sids, info, acadOf, data.track1);
  const classes = [...new Set(sids.map(classOf))].sort((a, b) => a - b);
  const cls = classes.includes(Number(ui.wcls)) ? Number(ui.wcls) : 0;
  const wz = cls ? (ui.wz === "do" ? "do" : "see") : "pick";
  const stepsRef = useRef(null);
  const go = (w, c = cls) => {
    setUi({ wz: w, wcls: c });
    if (stepsRef.current?.getBoundingClientRect().top < 60) stepsRef.current.scrollIntoView({ block: "start" });
  };
  const inCls = items.filter(x => classOf(x.sid) === cls);
  const stuN = c => sids.filter(sid => classOf(sid) === c).length;
  const attTxt = st => (st.status === "fail" ? `출결 미도달 · ${st.short}시간 부족` : `출결 위험 · 결석 가능 ${st.safe}시간`);
  const acadTxt = a => (a.status === "fail" ? "성적 미도달" : "성적 미도달 예상") + (a.score != null ? ` · ${Math.round(a.score * 10) / 10}%` : "") + (a.status === "risk" && a.label ? ` · ${a.label}` : "");
  const setTrack = (x, t) => save(v => { const all = { ...(v.track1 || {}) }; const m = { ...(all[x.sid] || {}) }; if (t === x.auto) delete m[x.row.subject]; else m[x.row.subject] = t; if (Object.keys(m).length) all[x.sid] = m; else delete all[x.sid]; return { ...v, track1: all }; });
  const addList = list => list.filter(x => x.track === "add");
  const downloadAdd = async list => {
    const rows = addList(list); if (!rows.length) { showToast("추가학습 대상이 없어요.", "error"); return; }
    const mod = await import("xlsx"); const XLSX = mod.default?.utils ? mod.default : mod;
    const head = ["반", "번호", "학번", "이름", "과목", "학점", "추가학습 시수", "근거", "학업성취율", "출결"];
    const aoa = [[`${year}학년도 ${sem}학기 1학년 추가학습 대상${cls ? ` (${cls}반)` : ""}`], [], head, ...rows.map(x => [classOf(x.sid), Number(String(x.sid).slice(3, 5)), x.sid, nameOf(x.sid), x.row.subject, creditOf(x.row), creditOf(x.row) * 3, x.byAcad ? (x.a.status === "fail" ? "성적 미도달" : "성적 미도달 예상") : "출결", x.a?.score != null ? Math.round(x.a.score * 10) / 10 : "", x.byAtt ? attTxt(x.st) : x.st.status === "ok" ? "도달" : tagText(x.st)])];
    const ws = XLSX.utils.aoa_to_sheet(aoa); ws["!cols"] = head.map((h, i) => ({ wch: [4, 4, 8, 10, 14, 5, 9, 14, 9, 22][i] })); ws["!merges"] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: head.length - 1 } }];
    const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, "추가학습 대상"); XLSX.writeFile(wb, `${year}학년도 ${sem}학기 1학년 추가학습 대상${cls ? ` ${cls}반` : " 전체"}.xlsx`);
    showToast(`추가학습 대상 ${rows.length}건을 엑셀로 받았어요.`, "success");
  };
  const wzSteps = [["pick", "반 고르기", cls ? `${cls}반` : "반을 골라요"], ["see", "분류 확인", cls ? `추가학습 ${inCls.filter(x => x.auto === "add").length} · 예방지도 ${inCls.filter(x => x.auto === "prev").length}` : "-"], ["do", "학생별 처리", cls ? `${inCls.length}건` : "-"]];
  return <div className="kpa-wz">
    <ol ref={stepsRef} className="kpa-wz-steps">{wzSteps.map(([k, l, n], i) => <li key={k}><button type="button" data-kdn-bare aria-current={wz === k ? "step" : undefined} className={wz === k ? "on" : ""} disabled={k !== "pick" && !cls} onClick={() => go(k)}><i>{i + 1}</i><span><b>{l}</b><small>{n}</small></span></button></li>)}</ol>
    {wz === "pick" && <section className="kpa-card">
      <div className="kpa-card-h"><b>반 고르기</b><small>반마다 추가학습·예방지도로 나눌 학생 수예요. 반을 누르면 다음 단계로 가요.</small><button type="button" data-kdn-bare className="kpa-btn" style={{ marginLeft: "auto" }} onClick={() => downloadAdd(items).catch(e => showToast(`엑셀을 만들지 못했어요: ${e.message}`, "error"))}><Download size={15} /> 전체 반 추가학습 대상 엑셀</button></div>
      <div className="kpa-wz-cls">{classes.map(c => { const l = items.filter(x => classOf(x.sid) === c); const nA = new Set(l.filter(x => x.track === "add").map(x => x.sid)).size, nP = new Set(l.filter(x => x.track === "prev").map(x => x.sid)).size;
        return <button key={c} type="button" data-kdn-bare onClick={() => go("see", c)}><b>{c}반</b><small>학생 {stuN(c)}명</small><span className="ct"><em className="a">추가학습 {nA}명</em><em className="p">예방지도 {nP}명</em></span></button>; })}</div>
    </section>}
    {wz === "see" && <section className="kpa-card">
      <div className="kpa-card-h"><b>{cls}반 분류 확인</b><small>성적 미도달·예상이면 출결과 관계없이 추가학습이에요. 그 밖에 출결 미도달이면 예방지도예요.</small></div>
      <div className="kpa-wz-two">
        <div className="col a"><h4>추가학습 <small>성적 미도달 · 미도달 예상</small><em>{inCls.filter(x => x.auto === "add").length}건</em></h4>
          {inCls.filter(x => x.auto === "add").length ? <ul>{inCls.filter(x => x.auto === "add").map(x => <li key={x.sid + x.row.subject}><b>{label(x.sid)}</b><span>{x.row.subject}</span><small>{acadTxt(x.a)}{x.byAtt ? ` · ${attTxt(x.st)}` : ""}</small></li>)}</ul> : <p className="none">성적으로 추가학습할 학생이 없어요.</p>}</div>
        <div className="col p"><h4>예방지도 <small>출결 미도달 · 위험</small><em>{inCls.filter(x => x.auto === "prev").length}건</em></h4>
          {inCls.filter(x => x.auto === "prev").length ? <ul>{inCls.filter(x => x.auto === "prev").map(x => <li key={x.sid + x.row.subject}><b>{label(x.sid)}</b><span>{x.row.subject}</span><small>{attTxt(x.st)}</small></li>)}</ul> : <p className="none">출결로 예방지도할 학생이 없어요.</p>}</div>
      </div>
      <div className="kpa-wz-nav"><button type="button" data-kdn-bare className="kpa-btn" onClick={() => go("pick", 0)}><ArrowLeft size={15} /> 반 다시 고르기</button><button type="button" data-kdn-bare className="kpa-btn pri" onClick={() => go("do")}>학생별 처리 <ArrowRight size={15} /></button></div>
    </section>}
    {wz === "do" && <section className="kpa-card">
      <div className="kpa-card-h"><b>{cls}반 학생별 처리</b><small>처리를 바꾸면 바로 저장돼요. 예방지도는 ‘출석부 채우기’로 그 학생의 예방지도 출석부로 가요.</small>
        <button type="button" data-kdn-bare className="kpa-btn" style={{ marginLeft: "auto" }} onClick={() => downloadAdd(inCls).catch(e => showToast(`엑셀을 만들지 못했어요: ${e.message}`, "error"))}><Download size={15} /> {cls}반 추가학습 대상 엑셀</button></div>
      {inCls.length ? <div className="kpa-tw"><table className="kpa-table kpa-wz-table"><thead><tr><th>학생</th><th>과목</th><th className="l">근거</th><th>처리</th><th>다음 할 일</th></tr></thead>
        <tbody>{inCls.map(x => <tr key={x.sid + x.row.subject} className={`t-${x.track}`}>
          <th>{label(x.sid)}</th><td>{x.row.subject}</td>
          <td className="l">{x.byAcad && <em className="tag k-bad">{acadTxt(x.a)}</em>}{x.byAtt && <em className={`tag ${x.st.status === "fail" ? "k-bad" : "k-mid"}`}>{attTxt(x.st)}</em>}</td>
          <td><span className="kpa-seg" role="radiogroup" aria-label={`${label(x.sid)} ${x.row.subject} 처리`}>{TRACKS.map(([k, l]) => <button key={k} type="button" data-kdn-bare role="radio" aria-checked={x.track === k} className={x.track === k ? "on" : ""} onClick={() => setTrack(x, k)}>{l}{k === x.auto ? <small> 기본</small> : null}</button>)}</span></td>
          <td>{x.track === "prev" ? <button type="button" data-kdn-bare className="kpa-btn" onClick={() => nav({ step: "book", focus: x.sid, ui: { book: "student" } }, { top: true })}>출석부 채우기 <ArrowRight size={14} /></button> : x.track === "add" ? <span className="muted">추가학습 {creditOf(x.row) * 3}시수</span> : <span className="muted">-</span>}</td></tr>)}</tbody></table></div>
        : <p className="kpa-none">{cls}반은 성적·출결 미도달이나 위험한 학생이 없어요.</p>}
      <div className="kpa-wz-nav"><button type="button" data-kdn-bare className="kpa-btn" onClick={() => go("see")}><ArrowLeft size={15} /> 분류 확인</button>{classes.indexOf(cls) < classes.length - 1 && <button type="button" data-kdn-bare className="kpa-btn pri" onClick={() => go("see", classes[classes.indexOf(cls) + 1])}>다음 반 ({classes[classes.indexOf(cls) + 1]}반) <ArrowRight size={15} /></button>}</div>
    </section>}
  </div>;
}
const TOUR_KEY = "kd_kpa_tour_v1";
function Tour({ steps, onClose }) {
  const [i, setI] = useState(0);
  const [box, setBox] = useState(null);
  const dir = useRef(1); const elRef = useRef(null);
  const st = steps[i];
  // 화면을 옮긴 뒤 대상이 나타나면 바로 잡고, 부드럽게 스크롤하는 동안에도 하이라이트가 따라가요(어둡게 깜빡이지 않게 이전 위치를 유지)
  useEffect(() => {
    if (!st) { onClose(); return undefined; }
    let alive = true; let raf = 0; elRef.current = null; st.go?.();
    const t0 = performance.now();
    const find = () => {
      if (!alive) return;
      const el = document.querySelector(st.sel);
      if (!el) { if (performance.now() - t0 < 900) { raf = requestAnimationFrame(find); return; } const n = i + dir.current; if (n < 0 || n >= steps.length) onClose(); else setI(n); return; }
      elRef.current = el; const r = el.getBoundingClientRect(); const vh = window.innerHeight;
      const fits = r.top >= 70 && r.bottom <= vh - 20;
      if (!fits) { const y = window.scrollY + r.top - Math.max(80, (vh - Math.min(r.height, vh * 0.6)) / 2); window.scrollTo({ top: Math.max(0, y), behavior: "smooth" }); }
      const follow = () => { if (!alive) return; measure(); if (performance.now() - t0 < 1200) raf = requestAnimationFrame(follow); };
      follow();
    };
    raf = requestAnimationFrame(find);
    return () => { alive = false; cancelAnimationFrame(raf); };
  }, [i]); // eslint-disable-line react-hooks/exhaustive-deps
  const measure = () => { const el = elRef.current; if (!el) return; const r = el.getBoundingClientRect(); setBox({ x: r.left - 6, y: r.top - 6, w: r.width + 12, h: r.height + 12 }); };
  useEffect(() => {
    const on = () => measure();
    const key = e => { if (e.key === "Escape") onClose(); else if (e.key === "ArrowRight") next(); else if (e.key === "ArrowLeft") prev(); };
    window.addEventListener("scroll", on, true); window.addEventListener("resize", on); window.addEventListener("keydown", key);
    return () => { window.removeEventListener("scroll", on, true); window.removeEventListener("resize", on); window.removeEventListener("keydown", key); };
  });
  const next = () => { dir.current = 1; if (i >= steps.length - 1) onClose(); else setI(i + 1); };
  const prev = () => { if (i > 0) { dir.current = -1; setI(i - 1); } };
  if (!st) return null;
  const vw = window.innerWidth, vh = window.innerHeight, W = Math.min(360, vw - 32);
  let pos = { left: (vw - W) / 2, top: vh / 2 - 90 };
  if (box) {
    const left = Math.max(16, Math.min(box.x, vw - W - 16));
    if (box.h > vh * 0.55) pos = { left: Math.max(16, Math.min(box.x + box.w - W - 16, vw - W - 16)), top: Math.max(16, Math.min(box.y + 16, vh - 220)) };
    else if (box.y + box.h + 210 < vh) pos = { left, top: box.y + box.h + 12 };
    else pos = { left, top: Math.max(16, box.y - 12), up: true };
  }
  return createPortal(<div className="kpa-tour" role="dialog" aria-modal="true" aria-label="출결·예방지도 둘러보기">
    {box ? <div className="spot" style={{ left: box.x, top: box.y, width: box.w, height: box.h }} /> : <div className="dim" />}
    <div className={`card${pos.up ? " up" : ""}`} style={{ left: pos.left, top: pos.top, width: W }}>
      <div className="hd"><Compass size={15} /><span>둘러보기 {i + 1} / {steps.length}</span><button type="button" data-kdn-bare className="x" onClick={onClose} aria-label="둘러보기 닫기"><X size={15} /></button></div>
      <b className="tt">{st.title}</b><p>{st.body}</p>
      <div className="ft"><span className="dots">{steps.map((_, k) => <i key={k} className={k === i ? "on" : ""} />)}</span>
        {i > 0 && <button type="button" data-kdn-bare className="kpa-btn" onClick={prev}>이전</button>}
        <button type="button" data-kdn-bare className="kpa-btn pri" onClick={next}>{i >= steps.length - 1 ? "시작하기" : "다음"}</button></div>
    </div>
  </div>, document.body);
}

// ── 전체 흐름: 예방지도(학기 중) → 이수 판정(학기 말) → 보충지도·추가학습(학기 말 이후) ──
const STEP_HINT = {
  upload: () => "나이스에서 받은 '과목별 이수 현황'·'개인별 출결 현황'과 교수부 프로그램 시수 파일을 올려요. 올린 학생들이 대상이에요.",
  status: () => "학기 말 이수 판정(수업 출석이 학점 × 16회의 2/3 이상)을 지금 미리 계산해요. 미도달 과목이 있는 학생이 예방지도 출석부 대상이에요.",
  sort: () => "반을 고르면 성적 미도달·예상 학생은 추가학습, 출결 미도달 학생은 예방지도로 나눠요. 성적 미도달이면 출결과 관계없이 추가학습이에요.",
  attend: () => "나이스 이수 현황 등록일 이후의 결석·지각을 이어서 적어요. 예상 시수에만 반영돼요.",
  book: r => `학기 중 예방지도 출석부를 만들어요. 예방지도에 참여한 시수는 추가학습 시수(학점 × 3)의 ${r}%까지 추가학습에 참여한 것으로 인정돼요.`,
  plan: () => "과목 대표 교사 한 분이 학교 양식대로 과목별 추가학습 계획(학점 × 3시수)을 적고 한글 파일로 받아요. 담당교사 성명은 모두 적어요.",
};
function FlowGuide({ cur, steps, linkRate, setRate, onClose }) {
  const position = key => steps.findIndex(([id]) => id === key) + 1;
  const ex = Math.floor((12 * linkRate) / 100);
  const stage = { book: 0, status: 1, sort: 1, attend: 1, plan: 2 }[cur] ?? -1;
  const lanes = [
    { n: 1, when: "학기 중", title: "예방지도", tone: "g", here: `${position("book")}단계에서`, rows: [["대상", <>미도달 <u>예상</u> 학생 (희망·동의)</>], ["방법", "정서지원(교수부 프로그램) · 보충과제 · 온라인 콘텐츠"], ["기록", "예방지도 출석부"]] },
    { n: 2, when: "학기 말", title: "이수 판정", tone: "b", here: `${position("status")}~${position("attend")}단계에서`, rows: [["출석률", "수업 출석 ≥ 학점 × 16회의 2/3 (출석인정 결석 포함)"], ["성취율", "40% 이상"], ["미리 보기", "나이스 과목별 이수 현황 등록 시 갱신"]] },
    { n: 3, when: "학기 말 ~ 다음 학기 전", title: "보충지도 · 추가학습", tone: "o", here: `${position("plan")}단계에서`, rows: [["보충지도", "성취율 40% 미달"], ["추가학습", "출석률 2/3 미달"], ["운영", "학점 × 3시수, 그중 2/3 이상 참여하면 이수"]] },
  ];
  return <section className="kpa-flow" aria-label="최성보 흐름">
    <header><b>한눈에 보는 흐름</b><span className="src">교육부 지침 기준</span><button type="button" data-kdn-bare className="kpa-x" onClick={onClose}><X size={14} /> 접기</button></header>
    <ol className="lanes">{lanes.map((l, i) => <li key={l.n} className={`lane t-${l.tone}${stage === i ? " on" : ""}`}>
      <div className="lh"><i>{l.n}</i><span><small>{l.when}</small><b>{l.title}</b></span>{l.here && <em className="here">{l.here}</em>}</div>
      <dl>{l.rows.map(([k, v]) => <React.Fragment key={k}><dt>{k}</dt><dd>{v}</dd></React.Fragment>)}</dl>
    </li>)}</ol>
    <div className="link">
      <div className="lt"><b>예방지도를 추가학습으로 인정</b><span>예방지도에 실제 참여한 시수 중 추가학습 시수의 <label className="rate"><input type="number" min="0" max="100" value={linkRate} onChange={e => setRate(Math.max(0, Math.min(100, Number(e.target.value) || 0)))} aria-label="연계 인정 비율" /><em>%</em></label>까지 추가학습 참여 시수로 인정 <small>(우리 학교 기준 · 학업성적관리위원회 심의)</small></span></div>
      <div className="calc" aria-label="4학점 과목 예시"><span className="cap">예) 4학점 과목</span>
        <span className="box"><small>추가학습 시수</small><b>12</b><small>시수</small></span><span className="op">→</span>
        <span className="box"><small>이수 기준 참여</small><b>8</b><small>시수 (2/3)</small></span><span className="op">−</span>
        <span className="box g"><small>미리 인정</small><b>{Math.min(ex, 8)}</b><small>시수 ({linkRate}%까지)</small></span><span className="op">=</span>
        <span className="box o"><small>미도달 시 추가학습 참여</small><b>{Math.max(0, 8 - ex)}</b><small>시수</small></span>
        <span className="foot">미도달이면 학기 말 추가학습은 <b>12시수 그대로 운영</b>하고, 예방지도 인정분은 참여한 것으로 쳐요.</span></div>
    </div>
  </section>;
}

// ── ① 자료 올리기: 파일 3종 + 학생별 반영 상태표 ──
function UploadStep({ data, save, sids, label, resolveName, showToast, by, nav, failsOf, onRemove, sem, endDate, onEndDate }) {
  const fails = failsOf();
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState("");
  const [neisDate, setNeisDate] = useState("");
  const stamp = kind => ({ [kind]: { at: new Date().toISOString(), by } });
  const run = async (files, kind) => {
    setBusy(kind); const notes = [];
    try {
      for (const file of files) {
        const sheets = await readSheets(file);
        if (kind === "status") {
          const r = parseSubjectStatusSheets(sheets, { resolveName }); const n = Object.keys(r.students).length;
          if (!n) { notes.push(`${file.name}: 과목별 이수 현황(머리글 '과목명'·'총 수업시수')을 찾지 못했어요.`); continue; }
          await save(v => ({ ...v, students: { ...v.students, ...Object.fromEntries(Object.entries(r.students).map(([sid, s]) => [sid, { ...(v.students?.[sid] || {}), ...s, neisDate, uploadedAt: new Date().toISOString() }])) }, uploads: { ...v.uploads, ...stamp("status") } }));
          notes.push(`${file.name}: 학생 ${n}명${r.unmatched.length ? ` (이름으로 못 찾은 시트 ${r.unmatched.length}개)` : ""}`);
        } else if (kind === "att") {
          let n = 0;
          for (const sh of sheets) {
            const r = parseAttendanceRows(sh.rows, { resolveName }); const ids = Object.keys(r.absences); if (!ids.length) continue; n += ids.length;
            await save(v => { const abs = { ...(v.absences || {}) }; const att = { ...(v.attBase || {}) }; ids.forEach(sid => { const fresh = r.absences[sid] || {}; const inRange = d => (!r.from || d >= r.from) && (!r.to || d <= r.to);
              // 다시 올려도 지우지 않아요: 새 파일 기간 밖의 기록(이전 나이스·홈페이지 입력)은 그대로, 기간 안은 나이스가 기준이되 나이스에 없는 날의 홈페이지 입력은 남겨요
              const kept = Object.fromEntries(Object.entries(abs[sid] || {}).filter(([d, e]) => !inRange(d) || (e.src === "web" && !fresh[d])));
              abs[sid] = { ...kept, ...Object.fromEntries(Object.entries(fresh).map(([d, e]) => [d, { ...e, src: "neis" }])) }; att[sid] = [att[sid], r.to].filter(Boolean).sort().pop() || ""; }); return { ...v, absences: abs, attBase: att, baseDate: r.to && r.to > (v.baseDate || "") ? r.to : v.baseDate, attFrom: r.from && (!v.attFrom || r.from < v.attFrom) ? r.from : v.attFrom, uploads: { ...v.uploads, ...stamp("att") } }; });
          }
          notes.push(n ? `${file.name}: 학생 ${n}명 출결` : `${file.name}: 출결 현황(머리글 '출결일자'·'출결구분')을 찾지 못했어요.`);
        } else {
          const r = parseProgramRows(sheets[0]?.rows || []); const n = Object.keys(r).length;
          if (!n) { notes.push(`${file.name}: 학번·프로그램 열을 찾지 못했어요.`); continue; }
          await save(v => ({ ...v, programs: { ...(v.programs || {}), ...r }, uploads: { ...v.uploads, ...stamp("prog") } })); // 다시 올리면 파일에 있는 학생만 바꾸고 나머지는 그대로
          notes.push(`${file.name}: 학생 ${n}명 프로그램 시수`);
        }
      }
    } catch (e) { notes.push(`읽지 못했어요: ${e.message}`); }
    setBusy(""); setMsg(notes.join(" · "));
  };
  const up = data.uploads || {};
  // 반영 표시: 무엇이 들어갔는지 + 올린 날·사람(기록이 있을 때만)
  const doneText = kind => { const at = up[kind]?.at ? new Date(up[kind].at) : null; const when = at && at.getFullYear() > 2000 ? ` · ${at.getMonth() + 1}/${at.getDate()} 올림` : ""; const who = up[kind]?.by ? ` · ${up[kind].by}` : "";
    const what = kind === "status" ? `학생 ${sids.length}명 반영됨` : kind === "att" ? `${md(data.baseDate)}까지 출결 반영됨` : `학생 ${Object.keys(data.programs || {}).length}명 반영됨`; return `${what}${when}${who}`; };
  const card = (kind, n, title, desc, done) => <label className={`kpa-up${done ? " done" : ""}`}>
    <span className="no">{done ? <Check size={16} /> : n}</span>
    <span className="tx"><b>{title}</b><small>{desc}</small>{done && <em>{doneText(kind)}</em>}</span>
    <span className="bt">{busy === kind ? <Loader2 size={15} className="spin" /> : <FileUp size={15} />} 파일 고르기</span>
    <input type="file" accept=".xlsx,.xls" multiple hidden disabled={!!busy} onChange={e => { const f = Array.from(e.target.files || []); e.target.value = ""; if (f.length) run(f, kind); }} />
  </label>;
  return <>
    <label className="kpa-registration">나이스 이수 현황 등록일
      <input type="date" value={neisDate} disabled={!!busy} onChange={e=>setNeisDate(e.target.value)}/>
      <span>새로 올릴 과목별 이수 현황에만 적용합니다. 비우면 파일을 등록한 한국 날짜를 씁니다.</span>
    </label>
    {onEndDate && <label className="kpa-registration kpa-enddate">{sem}학기 마지막 수업일
      <input type="date" value={endDate || ""} onChange={e=>onEndDate(e.target.value)}/>
      <span>남은 등교일과 예상 출석을 이 날짜까지 셉니다.</span>
    </label>}
    <div className="kpa-ups">
      {card("status", 1, "과목별 이수 현황", "이 파일의 출석시수로만 도달을 판정합니다. 학생별로 여러 파일을 함께 올릴 수 있어요.", sids.length > 0)}
      {card("att", 2, "개인별 출결 현황", "나이스 '개인별 출결 현황'. 출결 기간은 달력과 예상 시수에만 사용해요.", !!data.baseDate)}
      {card("prog", 3, "학생별 프로그램 시수", "교수부 파일. 괄호 안 과목은 그 과목에만, 과목이 없는 시수는 모든 과목에 인정 시수로 더해요.", Object.keys(data.programs || {}).length > 0)}
    </div>
    {msg && <p className="kpa-msg">{msg}</p>}
    <div className="kpa-card">
      <div className="kpa-card-h"><b>반영 상태</b><small>학생마다 세 자료가 들어갔는지 확인해요</small></div>
      <div className="kpa-tw"><table className="kpa-table kpa-upt"><thead><tr><th>학생</th><th>과목 이수 현황</th><th>출결 현황</th><th>프로그램 시수</th><th>미도달 확정</th><th /></tr></thead>
        <tbody>{sids.length ? sids.map(sid => { const s = data.students[sid]; const abs = Object.values(data.absences?.[sid] || {}); const p = data.programs?.[sid];
          return <tr key={sid}><th>{label(sid)}</th>
            <td data-th="이수 현황"><span className="pill k-ok"><Check size={12} /> {s.subjects.length}과목</span> · 등록 {registrationDate(s) || "미확인"}</td>
            <td data-th="출결 현황">{abs.length ? <span className="pill k-ok"><Check size={12} /> {abs.filter(e => absenceEffect(e).whole).length}일 결석 · 기준 {data.attBase?.[sid] ? md(data.attBase[sid]) : md(data.baseDate)}</span> : <span className="pill k-no">없음</span>}</td>
            <td data-th="프로그램 시수">{p ? <span className="pill k-ok"><Check size={12} /> 공통 {p.general}h{Object.keys(p.subj || {}).length ? ` · ${Object.entries(p.subj).map(([k, h]) => `${k} ${h}h`).join(", ")}` : ""}</span> : <span className="pill k-no">없음(0시간)</span>}</td>
            <td data-th="미도달 확정"><button type="button" data-kdn-bare className="kpa-btn" aria-label={`${label(sid)} 미도달 확정 과목 고르기`} onClick={() => nav({ step: "plan", focus: sid, ui: { planFail: sid } }, { top: true })}>{fails.get(sid) || 0}과목 <ChevronRight size={14} aria-hidden="true" /></button></td>
            <td><button type="button" data-kdn-bare className="kpa-x" onClick={() => { if (window.confirm(`${label(sid)} 학생을 대상에서 뺄까요?\n담당 선생님 지정과 미도달 확정도 함께 지웁니다.`)) onRemove(sid); }}><X size={13} /> 빼기</button></td></tr>; })
          : <tr><td colSpan={6} className="empty">아직 올린 학생이 없어요.</td></tr>}</tbody></table></div>
    </div>
  </>;
}

// ── 공통: 학생 고르기(위험한 순서) ──
// 상태 표시는 행·칩 모두 'k-' 접두사 클래스로 써요(사이트 전체의 .ok/.bad 같은 클래스와 겹치지 않게).
const rankOf = st => st.status === "check" ? -1 : (st.status === "fail" ? -1000 - st.short : st.status === "ok" ? 1000 : st.safe);
const kc = st => `k-${toneOf(st)}`;
// 예방지도 대상(미도달) 과목은 교수부 프로그램(학습코칭 등)만으로 인정 시수가 다 찼어도 출석부가 있어야 해서, 적은 예방지도가 없으면 최소 1시수는 넣어요
const needsBook = st => st?.status === "fail"; // 예방지도 출석부 필수 · 자동 고르기 · 알림 대상은 미도달 과목만(결석 가능 2시간 이하 '위험'은 표시만)
const minOne = (st, got) => (needsBook(st) && !got ? 1 : 0);
const tagText = st => st.status === "check" ? "확인 필요" : (st.status === "fail" ? `미도달 · ${st.short}시간 부족` : st.status === "ok" ? "충족" : st.safe <= 2 ? "위험" : "안정");
const safeText = st => st.status === "check" ? "–" : (st.status === "fail" ? `${st.short} 부족` : st.status === "ok" ? "–" : `${st.safe}`);
function FilterSelect({ flt, setFlt, subjects, info, ids }) {
  const count = s => ids.filter(sid => info[sid].list.some(x => sameSubject(x.row.subject, s) && x.st.status !== "ok")).length;
  return <label className="fld kpa-flt"><span>학생 보기</span><select value={flt} onChange={e => setFlt(e.target.value)}>
    <option value="all">전체 학생</option><option value="risk">미도달 학생만</option>
    <optgroup label="과목별 (수강 학생)">{subjects.map(s => { const n = count(s); return <option key={s} value={`s:${s}`}>{s}{n ? ` · 주의 ${n}명` : ""}</option>; })}</optgroup>
  </select></label>;
}
function Worst({ st }) {
  if (!st || st.status === "check") return null;
  return <span className={`worst ${kc(st)}`}>{st.status === "fail" ? <><small>부족</small>{st.short}</> : st.status === "ok" ? <small>충족</small> : <><small>결석 가능</small>{st.safe}</>}</span>;
}
function StudentList({ ids, info, label, focus, setFocus }) {
  if (!ids.length) return <p className="kpa-none">조건에 맞는 학생이 없어요.</p>;
  return <ul className="kpa-list">{ids.map(sid => { const f = info[sid];
    return <li key={sid}><button type="button" data-kdn-bare className={focus === sid ? "on" : ""} aria-pressed={focus === sid} onClick={() => setFocus(sid)}>
      <span className="nm"><b>{label(sid)}</b><span className="chips">{f.fail > 0 && <em className="k-bad">미도달 {f.fail}</em>}{f.risk > 0 && <em className="k-mid">위험 {f.risk}</em>}{f.check > 0 && <em className="k-check">확인 필요 {f.check}</em>}{!f.fail && !f.risk && !f.check && <em className="k-ok">안정</em>}</span></span>
      <Worst st={f.list[0]?.st} />
    </button></li>; })}</ul>;
}
function Seg({ value, onChange, items }) {
  return <div className="kpa-seg" role="tablist">{items.map(([k, l]) => <button key={k} type="button" role="tab" data-kdn-bare aria-selected={value === k} className={value === k ? "on" : ""} onClick={() => onChange(k)}>{l}</button>)}</div>;
}
const credText = (st) => (st.prog || st.sess ? `${st.prog + st.sess}` : "0");

// ── ② 현황: 학생별(학생 → 과목) · 과목별(과목 → 학생) ──
// 미도달·결석 여유는 수업 출석만으로 세요. 교수부 프로그램·추가학습 인정 시수는 참고로 따로 보여 줘요.
// 담당 담임(반)·교과 선생님(나이스 파일의 담당교사 이름)에게 로그인 팝업으로 알릴 내용을 만들어요.
function buildNotice({ sids, info, label, by, year, sem }) {
  const classes = {}, teachers = {};
  sids.forEach(sid => {
    const bad = info[sid].list.filter(x => x.st.status === "fail"); if (!bad.length) return;
    const g = Number(sid.slice(0, 1)), c = Number(sid.slice(1, 3));
    (classes[`${g}-${c}`] = classes[`${g}-${c}`] || []).push({ sid, label: label(sid), subjects: bad.map(x => ({ s: x.row.subject, t: tagText(x.st), bad: x.st.status === "fail" })) });
    bad.forEach(x => String(x.row.teacher || "").split(/[,/·\s]+/).map(t => t.trim()).filter(Boolean).forEach(t => { (teachers[t] = teachers[t] || []).push({ sid, label: label(sid), s: x.row.subject, t: tagText(x.st), bad: x.st.status === "fail" }); }));
  });
  return { id: Date.now().toString(36), at: new Date().toISOString(), by, year, sem, classes, teachers };
}
function NoticeButton({ sids, info, label, by, year, sem, showToast }) {
  const [last, setLast] = useState(null);
  useEffect(() => { readStorage(PREVENT_NOTICE_KEY, null).then(v => setLast(v)).catch(() => {}); }, []);
  const send = async () => {
    const n = buildNotice({ sids, info, label, by, year, sem }); const nc = Object.keys(n.classes).length, nt = Object.keys(n.teachers).length;
    if (!nc && !nt) { showToast("미도달 학생이 없어서 알릴 내용이 없어요.", "error"); return; }
    if (!window.confirm(`담임 ${nc}개 반, 교과 선생님 ${nt}명에게 다음 로그인 때 팝업으로 알려요. 보낼까요?\n(미도달 학생과 과목만 담겨요)`)) return;
    const r = await writeStorage(PREVENT_NOTICE_KEY, n);
    if (r?.ok === false) { showToast(r.error || "보내지 못했어요.", "error"); return; }
    setLast(n); showToast(`담임 ${nc}개 반 · 교과 ${nt}명에게 알림을 보냈어요.`, "success");
  };
  return <button type="button" data-kdn-bare className="kpa-btn" onClick={send} title={last?.at ? `마지막 알림: ${new Date(last.at).toLocaleString("ko-KR")}` : "아직 보낸 적 없어요"}><Bell size={15} /> 담당 선생님께 알리기{last?.at ? ` · ${new Date(last.at).getMonth() + 1}/${new Date(last.at).getDate()}` : ""}</button>;
}
// 한 학생이 여러 과목에 포함될 수 있으므로 집계 단위는 학생·과목이다.
const participationFor = r => { const need2 = Math.ceil((r.max * 2) / 3); const done = r.prog + r.got; const credited = Math.min(r.cap, done); return { need2, done, over: Math.max(0, done - r.cap), credited, still: Math.max(0, need2 - credited), room: Math.max(minOne(r.st, r.got), r.cap - r.prog - r.got) }; };

function ForecastBadge({ st }) {
  const label = forecastLabel(st);
  return label ? <small className="kpa-forecast">{label}</small> : null;
}
const attendanceTag = st => st.status === "check" ? "확인 필요" : st.status==="fail" ? "미도달" : st.status==="possible" && st.safe<=2 ? "위험" : st.status==="ok" ? "충족" : "안정";

function AttendanceTable({grouped, nameOf, chosen, selectCourse}) {
  return <table className="ln-students" aria-label="학생별 과목 출결 요약">
    <thead><tr>{["학번","이름","과목","나이스 출석","남은 수업","이수 기준","판정"].map(l=><th key={l} scope="col">{l}</th>)}</tr></thead>
    {Array.from(grouped,([sid,list])=><tbody key={sid} data-current={chosen?.sid===sid}>
      {list.map((r,i)=><tr key={r.row.subject} style={{"--ln-row":i}} data-on={r===chosen} onClick={selectCourse && (e=>{ if (chosen?.sid!==sid || !e.target.closest("th")) selectCourse(r); })}>
        {i===0 && <>
          <th scope="rowgroup" rowSpan={list.length} className="ln-sid"><span>{sid}</span></th>
          <th scope="rowgroup" rowSpan={list.length} className="ln-name"><span>{nameOf(sid)}</span></th>
        </>}
        <td className="ln-course">{selectCourse ? <button type="button" aria-label={sid+" "+nameOf(sid)+" "+r.subject} aria-pressed={r===chosen}>{r.subject}</button> : r.subject}</td>
        <td data-label="나이스 출석"><b title={"나이스 등록일 " + (r.st.registered || "미확인")}>{r.st.att}시간</b></td>
        <td data-label="남은 수업">{r.st.remaining}시간</td>
        <td data-label="이수 기준">{r.st.need}시간</td>
        <td className="ln-verdict"><em data-tag={r.tag}>{r.tag}</em><ForecastBadge st={r.st} /></td>
      </tr>)}
    </tbody>)}
  </table>;
}

// 접힘은 화면에만 적용한다. 인쇄 범위와 학생 선택은 기존 필터를 그대로 따른다.
function useProgressPanel(title = "학생별 이수 현황", closeLabel = "현황 접기") {
  const id = React.useId();
  const [folded, setFolded] = useState(false);
  const Icon = folded ? PanelRightOpen : PanelRightClose;
  const toggle = <button type="button" className="kpa-progress-toggle" data-kdn-bare
    aria-expanded={!folded} aria-controls={id} aria-label={title + (folded ? " 열기" : " 접기")}
    onClick={() => setFolded(value => !value)}>
    <Icon size={16} aria-hidden="true"/>{folded ? title : closeLabel}
  </button>;
  return { id, folded, toggle };
}

function AttendanceOverview({save,year, sem, grade, info, sids, nameOf, subjects, nav, ui, setUi, focus, setFocus, data, linkRate, renderToolbar}) {
  const matrix = ui.sview === "matrix";
  const panel = useProgressPanel(matrix ? "선택한 반 명단" : "학생별 이수 현황", matrix ? "명단 접기" : "현황 접기");
  const rows = sids.flatMap(sid=>info[sid].list.map(({row,st})=>({
    sid, cls:Number(sid.slice(1,3)), subject:subjects.find(name=>sameSubject(name,row.subject)) || row.subject, row, st,
    tag:attendanceTag(st)
  })));
  const rooms = [...new Set(rows.map(r=>r.cls))].sort((a,b)=>a-b);
  const [type,setType] = useState("");
  const [pick,setPick] = useState(null);
  const [room,setRoom] = useState(0);
  const viewport = useRef(null);
  const byRoom = rows.filter(r=>matrix || !room || r.cls===room);
  const matches = (r, t) => !t || r.tag === t || forecastLabel(r.st) === t;
  const active = byRoom.filter(r=>type ? matches(r,type) : !matrix || ["미도달","위험","확인 필요"].includes(r.tag) || forecastLabel(r.st));
  const grouped = new Map();
  for (const r of active) {
    const key = matrix ? r.subject+"|"+r.cls : r.sid;
    if (!grouped.has(key)) grouped.set(key,[]);
    grouped.get(key).push(r);
  }
  const current = matrix && (active.find(r=>r.subject===pick?.subject && r.cls===pick.cls) || active[0]);
  const group = current ? grouped.get(current.subject+"|"+current.cls) : [];
  const studentRows = !matrix && grouped.get(focus);
  const chosen = !matrix && (studentRows?.find(r=>r.subject===ui.detailSubject) || studentRows?.[0] || active[0]);
  const selectCourse = r=>{ setFocus(r.sid); setUi({detailSubject:r.subject}); };
  // 반별 인원에서 돌아오거나 필터를 변경해도 선택 과목이 표 머리글 뒤에 가려지지 않게 한다.
  useEffect(()=>{
    const box = viewport.current;
    const tr = box?.querySelector('tr[data-on=true]');
    if (!tr) return;
    const reveal = ()=>{
      const head = box.querySelector("thead");
      const mobile = head.offsetHeight <= 1;
      const offset = mobile ? tr.closest("tbody").querySelector(".ln-name").offsetHeight : head.offsetHeight;
      const cell = tr.querySelector(".ln-course");
      const top = cell.getBoundingClientRect().top - box.getBoundingClientRect().top;
      const bottom = top + cell.offsetHeight + (mobile ? cell.nextElementSibling.offsetHeight : 0);
      if (top < offset || bottom > box.clientHeight) box.scrollTop += top - offset;
    };
    reveal();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(reveal);
    observer.observe(box);
    return ()=>observer.disconnect();
  }, [room,type,chosen?.sid,chosen?.subject]);
  const view = r=>nav({step:"status",focus:r.sid,ui:{sview:"summary",detailSubject:r.subject}},{top:true});
  const display = matrix ? group : chosen ? [chosen] : [];
  const detail = !matrix && chosen ? reportRowsFor({data, sid:chosen.sid, info, subjects, linkRate})
    .find(r=>r.row===chosen.row) : null;
  const participation = detail ? participationFor(detail) : null;
  const attendanceTable = !matrix && <AttendanceTable {...{grouped, nameOf, chosen, selectCourse}}/>;
  const matrixTable = matrix && <table className="ln-room-grid" style={{"--room-count":rooms.length}} aria-label="과목·학급별 출결 확인 건수">
        <thead><tr><th scope="col">과목</th>{rooms.map(c=><th scope="col" key={c}>{c}반</th>)}<th scope="col">합계</th></tr></thead>
        <tbody>{subjects.map(s=><tr key={s}><th scope="row">{s}</th>{rooms.map(c=>{
          const list = grouped.get(s+"|"+c);
          return <td key={c}>{list && <button type="button" aria-label={s+" "+c+"반 "+list.length+"명"} aria-pressed={current?.subject===s && current.cls===c} data-level={Math.min(3,list.length)} onClick={()=>setPick({subject:s,cls:c})}>{list.length}</button>}</td>;
        })}<th>{active.filter(r=>r.subject===s).length}</th></tr>)}
          <tr><th scope="row">합계</th>{rooms.map(c=><th key={c}>{active.filter(r=>r.cls===c).length}</th>)}<th>{active.length}</th></tr>
        </tbody></table>;
  // 화면에 보이는 범위를 그대로 쓴다. 반별 인원에서는 오른쪽에 선택된 학급·과목만 인쇄한다.
  const cards = matrix ? group.map(row => ({ sid: row.sid, list: [row] })) : Array.from(grouped, ([sid, list]) => ({ sid, list }));
  return <>
    {renderToolbar(cards)}
    <div className="ln-attendance" data-folded={panel.folded} key={matrix?"matrix":"list"}>
    <MinimumPrint>{()=><>
      <h1>{matrix?"과목별 출결 현황":"출결·예방지도"}</h1>
      <p>{year}학년도 {sem}학기 · {grade}학년 {room && !matrix ? room+"반" : "전체 학급"} · {type || (matrix?"확인 대상":"전체")} {active.length}건 · 학생별 나이스 등록 기준</p>
      {matrix ? <>
        {matrixTable}
        {current && <h2>{current.cls}반 · {current.subject} · {group.length}명</h2>}
        {group.length>0 && <table><thead><tr><th>학번</th><th>이름</th><th>나이스 출석</th><th>남은 수업</th><th>이수 기준</th><th>판정</th></tr></thead>
          <tbody>{group.map(r=><tr key={r.sid}><td>{r.sid}</td><td>{nameOf(r.sid)}</td><td>{r.st.att}</td><td>{r.st.remaining}</td><td>{r.st.need}</td><td>{r.tag}{forecastLabel(r.st) && " · " + forecastLabel(r.st)}</td></tr>)}</tbody></table>}
      </> : <>
        {detail && <div className="ln-min-summary">
          <b>{chosen.sid} {nameOf(chosen.sid)} · {chosen.subject}</b>
          <p>운영 {detail.max}시수 · 참여 기준 {participation.need2}시수 · 미리 인정 {participation.credited}시수 (최대 {detail.cap}시수)</p>
          <p>출석부 {detail.got}시수 + 프로그램 {detail.prog}시수 · 미도달 시 필요한 추가학습 참여 {participation.still}시수</p>
        </div>}
        {attendanceTable}
      </>}
    </>}</MinimumPrint>
    <section className="ln-map">
      <header>{matrix ? <b>출결 확인이 필요한 학생</b> : <select aria-label="출결 학급" value={room} onChange={e=>setRoom(Number(e.target.value))}><option value={0}>전체 학급</option>{rooms.map(c=><option key={c} value={c}>{c}반</option>)}</select>}
        <div>{["","미도달","위험","예상만 충족","이전 합산 제외"].map(t=><button type="button" key={t} aria-pressed={type===t} onClick={()=>setType(t)}>{t || (matrix?"확인 대상":"전체")}{!matrix && " "+byRoom.filter(r=>matches(r,t)).length}</button>)}</div>
        {panel.toggle}
      </header>
      <div className="ln-aw" ref={viewport}>
      {matrix ? matrixTable : attendanceTable}
      </div>
      <footer><span>{matrix?"학생이 여러 과목에 포함될 수 있습니다.":grouped.size+"명 · "+active.length+"건"+" · 나이스 등록 기준"}</span>
        <button type="button" onClick={()=>setUi({sview:matrix?"summary":"matrix"})}>{matrix?"출결 요약":"반별 인원"}</button></footer>
    </section>
    <section className="ln-map-side" id={panel.id}>
      {!matrix && <div className="kpa-progress-title"><SectionMark icon={User} tone="teal"/>학생별 이수 현황</div>}
      {matrix && current && <header><b>{current.cls}반 · {current.subject}</b><em>{group.length}명</em></header>}
      {!display.length && <p>조건에 해당하는 학생이 없습니다.</p>}
      {matrix && display.length > 0 && <table className="ln-group" aria-label={`${current.cls}반 ${current.subject} 학생별 출석`}>
        <thead><tr><th scope="col">학생</th><th scope="col">출석 / 기준</th><th scope="col">남은 수업</th><th scope="col">판정</th></tr></thead>
        <tbody>{display.map(r=><tr key={r.sid}>
          <th scope="row"><button type="button" title={r.sid+" 출결·예방지도 열기"} onClick={()=>view(r)}>{nameOf(r.sid)}<ArrowRight size={14} aria-hidden="true"/></button></th>
          <td><b>{r.st.att}</b> / {r.st.need}</td><td>{r.st.remaining}</td>
          <td><em data-tag={r.tag}>{r.tag}</em><ForecastBadge st={r.st}/></td></tr>)}</tbody></table>}
      {!matrix && display.map(r=>{
        const {st,sid,row}=r;
        const amount = Math.max(1, st.need, st.best);
        return <article key={sid}>
          <header><b>{nameOf(sid)}</b><small>{sid}</small><em data-tag={r.tag}>{r.tag}</em></header>
          <p>{r.subject} · {creditOf(row)}학점 <strong>{st.status === "check" ? "자료 확인" : st.status === "ok" ? "기준 충족" : "현재 "+(st.need-st.att)+"시간 부족"}</strong></p>
          <div className="ln-abar kpa-neis-bar"><i style={{width:st.att/amount*100+"%"}}/><i style={{width:st.projected/amount*100+"%"}}/></div>
          <small>나이스 출석 {st.att}시간 · 이수 기준 {st.need}시간 · 잔여 {st.remaining}시간</small>
          <NeisLessons key={sid + row.subject} st={st} sid={sid} subject={row.subject} data={data} save={save} />
          <>
            <header><b>예방지도 출석부</b><em>최대 {linkRate}% 인정</em></header>
            {detail && <div className="ln-credit">
              <div className="ln-astats">
                <div>운영 시수<b>{detail.max}시수</b></div>
                <div>참여 기준<b>{participation.need2}시수</b></div>
                <div>미리 인정<b>{participation.credited} / {detail.cap}시수</b></div>
              </div>
              <div className="ln-hourbar" aria-hidden="true">
                {Array.from({length:participation.need2},(_,i)=><i key={i} data-filled={i<participation.credited?"yes":i<detail.cap?"open":"required"}/>)}
              </div>
              <small>출석부 {detail.got}시수 + 프로그램 {detail.prog}시수{participation.over>0 ? " · 초과 "+participation.over+"시수 제외":""}</small>
              <div className="ln-still"><span>{st.status==="fail"?"필요한 추가학습 참여":"미도달 시 필요한 추가학습 참여"}</span><b>{participation.still}시수</b></div>
            </div>}
            <footer><button type="button" onClick={()=>nav({step:"book",focus:sid,ui:{book:"student"}},{top:true})}>출석부 열기</button>
            <button type="button" onClick={()=>nav({step:"plan",focus:sid,ui:{planSubject:r.subject}},{top:true})}>추가학습 계획서</button></footer>
          </>
        </article>;
      })}
    </section>
    </div>
  </>;
}

function StatusReview({rows,subject,nameOf,year,sem,acadOf,hasAcad,onStudent,dates,date,onDate}) {
  const download=()=>{
    const csv=statusCsv(rows,nameOf,attendanceTag,year,sem);
    const url=URL.createObjectURL(new Blob([csv],{type:"text/csv;charset=utf-8"}));
    const a=document.createElement("a");
    a.href=url;
    a.download=`${year}학년도 ${sem}학기 ${subject} ${date||"전체 등록일"} 출결 총괄표.csv`.replace(/[\\/:*?"<>|]/g,"_");
    a.click();
    setTimeout(()=>URL.revokeObjectURL(url),30000);
  };
  return <div className="kps-review">
    {subject ? <div className="kps-tools">
      <label>나이스 등록일
        <select value={date} onChange={e=>onDate(e.target.value)}>
          <option value="">전체 등록일</option>
          {dates.map(d=><option key={d}>{d}</option>)}
        </select>
      </label>
      <span>선택 {rows.length}명 · 충족 {rows.filter(r=>r.st.status==="ok").length}명</span>
      <button type="button" data-kdn-bare className="kpa-btn" disabled={!rows.length} onClick={download}>
        <Download size={16}/>과목별 총괄표 CSV · {rows.length}명
      </button>
    </div> : <b>학생별 판정 근거 · 나이스 {rows[0]?.st.registered||"등록일 미확인"}</b>}
    <p>출석 판정에는 나이스 출석만 반영합니다. 예상은 앞으로 더 출석할 시수이며, 교수부 프로그램과 예방지도는 별도입니다.</p>
    <table aria-label={subject ? subject+" 과목별 출결" : "학생별 판정 근거"}>
      <thead><tr>
        {subject ? <><th className="kps-sid">학번</th><th className="kps-name">이름</th></> : <th className="kps-sub">과목</th>}
        <th>출석 / 기준</th><th>현재 부족</th><th>예상 추가</th><th>남은 수업</th><th>결석 가능</th><th>출석 판정</th>
        <th>교수부</th><th>예방지도</th>{hasAcad && <th>학업성취율</th>}
      </tr></thead>
      <tbody>{rows.map(({sid,row,st})=>{
        const valid=st.status!=="check";
        const shortage=currentShortage(st);
        return <tr key={sid+":"+row.subject} className={kc(st)}>
          {subject ? <><th className="kps-sid">{sid}</th><th className="kps-name">
            <button type="button" data-kdn-bare onClick={()=>onStudent(sid)} title="학생별 판정 근거 보기">{nameOf(sid)}</button>
          </th></> : <th className="kps-sub">{row.subject}</th>}
          <td data-key="출석 / 기준"><strong>{valid?st.att:"–"} / {st.need||"–"}</strong>
            {!subject && valid && <meter aria-label="출석 기준 대비 현재 출석" min="0" max={st.need} value={Math.min(st.need,st.att)}/>}
          </td>
          <td data-key="현재 부족" data-short={shortage>0}>{shortage??"–"}</td>
          <td data-key="예상 추가">{valid&&st.registered ? "+"+st.projected : "–"}</td>
          <td data-key="남은 수업">{valid?st.remaining:"–"}{st.planned>0&&<small>예정 결석 {st.planned}</small>}</td>
          <td data-key="결석 가능">{st.status==="fail"?"–":safeText(st)}</td>
          <td data-key="출석 판정"><em className={`tag ${kc(st)}`}>{attendanceTag(st)}</em><ForecastBadge st={st}/></td>
          <td data-key="교수부">{st.prog}</td>
          <td data-key="예방지도">{st.sess}</td>
          {hasAcad && <AcadCell compact a={acadOf(sid,row.subject)}/>}
        </tr>;
      })}</tbody>
    </table>
  </div>;
}

function StatusStep({ save, grade, linkRate, ui = {}, setUi = () => {}, nav = () => {}, data, ids, sids, label, info, failN, riskN, leftDays, year, sem, nameOf, focus, setFocus, flt, setFlt, subjects, go, by, showToast, acadOf = () => null, hasAcad = false }) {
  const compact = isNewUi();
  const view = compact ? ui.sview || "summary" : ui.sview === "subject" ? "subject" : "student"; const setView = v => { if (v !== view) nav({ ui: { sview: v } }); };
  const [showOk, setShowOk] = useState(false);
  const subj = ui.ssubj || ""; const setSubj = v => setUi({ ssubj: v, statusDate: "" });
  const subjStats = subjects.map(s => { const rows = sids.flatMap(sid => info[sid].list.filter(x => sameSubject(x.row.subject, s)).map(x => ({ sid, ...x }))).sort((a, b) => rankOf(a.st) - rankOf(b.st)); return { s, rows, fail: rows.filter(x => x.st.status === "fail").length, risk: rows.filter(x => x.st.status === "possible" && x.st.safe <= 2).length, check: rows.filter(x => x.st.status === "check").length }; })
    .sort((a, b) => (b.fail - a.fail) || (b.risk - a.risk) || a.s.localeCompare(b.s, "ko"));
  const cur = subjStats.find(x => x.s === subj) || subjStats[0];
  const f = info[focus];
  const dates = [...new Set(cur?.rows.map(r=>r.st.registered||"미확인")||[])].sort();
  const date = compact && dates.includes(ui.statusDate) ? ui.statusDate : "";
  const visibleRows = (cur?.rows||[]).filter(r=>!date || (r.st.registered||"미확인")===date);
  const cards = view === "subject"
    ? visibleRows.map(row => ({ sid: row.sid, list: [row] }))
    : ids.map(sid => ({ sid, list: info[sid].list }));
  const okN = list => list.filter(x => x.st.status === "ok").length;
  const allOk = !!f && f.list.length > 0 && okN(f.list) === f.list.length;
  const shortTag = st => compact ? attendanceTag(st) : tagText(st); // 부족 시간은 '결석 가능' 칸에 한 번만
  const head = first => <thead><tr><th className="c-name">{first}</th><th>상태{hasAcad ? " (출결)" : ""}</th>{hasAcad && <th>학업성취율<small>공통과목 40%</small></th>}<th title="앞으로 더 결석해도 이수 기준을 지킬 수 있는 시간">결석 가능<small>시간</small></th><th className="h-need" title="학점 × 16회의 2/3(올림)">이수 기준 출석</th><th className="h-att" title="학생별 나이스 과목별 이수 현황에 등록된 출석시수">나이스 출석</th><th>남은 수업</th><th title="교수부 프로그램 + 예방지도 출석부. 이수 판정에는 넣지 않아요">예방지도<small>참고</small></th>{first === "학생" && <th />}</tr></thead>;
  const okRow = (n, what, cols) => n > 0 && <tr className="kpa-okrow"><td colSpan={cols}><button type="button" data-kdn-bare onClick={() => setShowOk(v => !v)}>{showOk ? `충족 ${what} 접기` : `충족 ${n}${what === "과목" ? "과목" : "명"} 더 보기`}</button></td></tr>;
  const renderToolbar = cards => (
    <div className="kpa-sum2">
      <div className={compact ? "kpa-utabs kpa-map-tabs" : "kpa-utabs"} role="tablist">{[...(compact ? [["summary","출결 요약",Table2],["matrix","반별 인원",ClipboardCheck]]:[]),["student", "학생별", User], ["subject", "과목별", BookOpen]].map(([k, l, Ic]) => <button key={k} type="button" role="tab" data-kdn-bare aria-selected={view === k} className={view === k ? "on" : ""} onClick={() => { setView(k); setShowOk(false); }}><Ic size={18} /><span>{l}</span></button>)}</div>
      <span className="stats"><span className={`st${failN ? " bad" : ""}`}><i />미도달 확정 <b>{failN}</b>과목</span><span className={`st${riskN ? " mid" : ""}`} title="결석 가능 시간이 2시간 이하"><i />위험 <b>{riskN}</b>과목</span></span>
      <div className="tools"><NoticeButton sids={sids} info={info} label={label} by={by} year={year} sem={sem} showToast={showToast} /><button type="button" data-kdn-bare className="kpa-btn" disabled={!cards.length}
        title={view === "matrix" ? "선택한 학급·과목의 안내문만 인쇄합니다." : "현재 목록의 학생별 안내문을 인쇄합니다."}
        onClick={() => printGuides({ cards, label, year, sem })}>
        <Printer size={15} /> {view === "matrix" ? "선택 반·과목 안내문" : "학생별 안내문"} 인쇄·PDF ({cards.length}명)
      </button></div>
    </div>
  );
  if (compact && ["matrix","summary"].includes(view)) {
    return <AttendanceOverview key={view} {...{save,year,sem,grade,info,sids,nameOf,subjects,nav,ui,setUi,focus,setFocus,data,linkRate,renderToolbar}} />;
  }
  return <>
    {compact && ["student","subject"].includes(view) && <MinimumPrint>{()=>{
      // 이전에 저장한 학생별/과목별 화면도 선택한 목록 전체를 출력한다.
      const entries = view === "subject"
        ? visibleRows.map(r => [r.sid, [r]])
        : ids.map(sid => [sid, info[sid].list]);
      const grouped = entries.map(([sid,list]) => [sid, list.map(({row,st}) => ({
        row, st, subject:row.subject, tag:attendanceTag(st),
      }))]);
      const count = grouped.reduce((n,[,list]) => n + list.length, 0);
      return <>
        <h1>출결·예방지도 · {view === "subject" ? cur?.s : "학생별 현황"}</h1>
        <p>{year}학년도 {sem}학기 · {grade}학년 · {grouped.length}명 · {count}건 · 학생별 나이스 등록 기준</p>
        <AttendanceTable grouped={grouped} nameOf={nameOf}/>
      </>;
    }}</MinimumPrint>}
    {renderToolbar(cards)}
    {view === "student" ? <div className="kpa-split">
      <aside className="kpa-side"><FilterSelect flt={flt} setFlt={setFlt} subjects={subjects} info={info} ids={sids} /><StudentList ids={ids} info={info} label={label} focus={focus} setFocus={setFocus} /></aside>
      {f ? <section className="kpa-detail">
        <header><b>{label(focus)}</b>{f.fail > 0 && <em className="tag k-bad">미도달 확정 {f.fail}과목</em>}{f.risk > 0 && <em className="tag k-mid">위험 {f.risk}과목</em>}{f.check > 0 && <em className="tag k-check">확인 필요 {f.check}과목</em>}{!f.fail && !f.risk && !f.check && <em className="tag k-ok">안정</em>}
          <span className="acts"><button type="button" data-kdn-bare className="kpa-btn" onClick={() => go("attend")}><CalendarDays size={15} /> 출결 입력</button><button type="button" data-kdn-bare className="kpa-btn pri" onClick={() => go("book")}><ClipboardCheck size={15} /> 이 학생 예방지도 출석부</button></span></header>
        {f.list[0] && f.list[0].st.status !== "ok" && <p className={`kpa-guide ${kc(f.list[0].st)}`}><b>{f.list[0].row.subject}</b> · {guidanceText(f.list[0].st)}</p>}
        {compact ? <StatusReview {...{nameOf,year,sem,acadOf,hasAcad}} rows={f.list.map(r=>({...r,sid:focus}))}/> : <div className="kpa-tw"><table className="kpa-st">{head("과목")}
          <tbody>{f.list.filter(x => showOk || allOk || x.st.status !== "ok").map(({ row, st }) => <tr key={row.subject} className={kc(st)}><th className="c-name">{row.subject}</th><td><em className={`tag ${kc(st)}`}>{shortTag(st)}</em><ForecastBadge st={st} /></td>{hasAcad && <AcadCell a={acadOf(focus, row.subject)} />}<td className="big"><b>{safeText(st)}</b></td><td className="c-need"><b>{st.need}</b></td><td className="c-att"><b>{st.att}</b></td><td>{st.remaining}{st.planned > 0 && <small className="plan">예정 결석 −{st.planned}</small>}</td><td className="muted">{credText(st)}</td></tr>)}
            {!allOk && okRow(okN(f.list), "과목", hasAcad ? 8 : 7)}</tbody></table></div>}
      </section> : <p className="kpa-none">명단에서 학생을 골라 주세요.</p>}
    </div> : <div className="kpa-split">
      <aside className="kpa-side"><ul className="kpa-list">{subjStats.map(x => <li key={x.s}><button type="button" data-kdn-bare className={cur?.s === x.s ? "on" : ""} aria-pressed={cur?.s === x.s} onClick={() => { setSubj(x.s); setShowOk(false); }}>
        <span className="nm"><b>{x.s}</b><span className="chips">{x.fail > 0 && <em className="k-bad">미도달 {x.fail}</em>}{x.risk > 0 && <em className="k-mid">위험 {x.risk}</em>}{x.check > 0 && <em className="k-check">확인 필요 {x.check}</em>}<em>수강 {x.rows.length}명</em></span></span><Worst st={x.rows[0]?.st} /></button></li>)}</ul></aside>
      {cur && <section className="kpa-detail">
        <header><b>{cur.s}</b><em className="tag">수강 {cur.rows.length}명</em>{cur.fail > 0 && <em className="tag k-bad">미도달 확정 {cur.fail}명</em>}{cur.risk > 0 && <em className="tag k-mid">위험 {cur.risk}명</em>}{cur.check > 0 && <em className="tag k-check">확인 필요 {cur.check}명</em>}{!cur.fail && !cur.risk && !cur.check && <em className="tag k-ok">모두 안정</em>}</header>
        {compact ? <StatusReview {...{nameOf,year,sem,acadOf,hasAcad,dates,date}} subject={cur.s} rows={visibleRows}
          onDate={statusDate=>setUi({statusDate})}
          onStudent={sid=>nav({focus:sid,ui:{sview:"student"}},{top:true})}/> : <div className="kpa-tw"><table className="kpa-st">{head("학생")}
          <tbody>{cur.rows.filter(x => showOk || x.st.status !== "ok").map(({ sid, st }) => <tr key={sid} className={kc(st)}><th className="c-name">{label(sid)}</th><td><em className={`tag ${kc(st)}`}>{shortTag(st)}</em><ForecastBadge st={st} /></td>{hasAcad && <AcadCell a={acadOf(sid, cur.s)} />}<td className="big"><b>{safeText(st)}</b></td><td className="c-need"><b>{st.need}</b></td><td className="c-att"><b>{st.att}</b></td><td>{st.remaining}{st.planned > 0 && <small className="plan">예정 결석 −{st.planned}</small>}</td><td className="muted">{credText(st)}</td>
            <td><button type="button" data-kdn-bare className="kpa-link" onClick={() => { nav({ focus: sid, ui: { sview: "student" } }, { top: true }); setShowOk(false); }}>학생 보기 <ArrowRight size={13} /></button></td></tr>)}
            {okRow(okN(cur.rows), "학생", hasAcad ? 9 : 8)}
            {!cur.rows.some(x => x.st.status !== "ok") && !showOk && <tr><td colSpan={hasAcad ? 9 : 8} className="muted">위험한 학생이 없어요.</td></tr>}</tbody></table></div>}
      </section>}
    </div>}
  </>;
}
function printGuides({ cards, label, year, sem }) {
  const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const w = printFrame(); if (!w) return;
  const body = cards.map(({ sid, list }) => `<section><h1>${esc(label(sid))} · ${year}학년도 ${sem}학기 과목별 출석 이수 현황</h1><p class="d">나이스 등록일 ${esc(list[0]?.st.registered || "미확인")} · 예상 시수 제외</p>
  <table><thead><tr><th>과목명</th><th>총 수업시수</th><th>필요 출석</th><th>나이스 출석</th><th>남은 수업</th><th>결석 가능</th><th>안내</th></tr></thead><tbody>${list.map(({ row, st }) => `<tr class="${toneOf(st)}"><td>${esc(row.subject)}</td><td>${row.total}${row.credit ? `(${row.credit})` : ""}</td><td>${st.need}</td><td>${st.att}</td><td>${st.remaining}</td><td><b>${st.status === "fail" ? `−${st.short}` : st.status === "ok" ? "충족" : st.safe}</b></td><td class="g">${esc(guidanceText(st))}</td></tr>`).join("")}</tbody></table></section>`).join("");
  w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>학생별 출석 이수 안내</title><style>@page{size:A4;margin:14mm}body{font-family:"Malgun Gothic","Apple SD Gothic Neo",sans-serif;color:#111;font-size:12px}section{page-break-after:always}h1{font-size:17px;margin:0 0 4px}.d{margin:0 0 10px;color:#555}table{border-collapse:collapse;width:100%;table-layout:fixed;font-variant-numeric:tabular-nums}
  th,td{box-sizing:border-box;border:1px solid #333;padding:6px 4px;text-align:center;word-break:keep-all;overflow-wrap:anywhere;line-height:1.5}
  th{background:#eee;width:10%}th:first-child{width:15%}th:nth-child(2),th:nth-child(4){width:12%}th:last-child{width:31%}
  tr{break-inside:avoid}td.g{text-align:left}tr.bad td{background:#fde2e2}tr.mid td{background:#fff3d6}tr.ok td{background:#e6f6ea}</style></head><body>${body}<script>window.onload=()=>window.print()</script></body></html>`);
  w.document.close();
}

// ── ③ 출결 입력: 남은 등교일 표(학생 × 날짜) + 고른 학생 큰 달력 ──
function AttendanceProgress({ panel, name, sid, student }) {
  return <aside className="kpa-progress" id={panel.id} aria-label="학생별 이수 현황">
    <div className="kpa-progress-title"><SectionMark icon={User} tone="teal"/>학생별 이수 현황</div>
    <div className="kpa-progress-name" aria-live="polite">
      <b>{name}</b><span>{sid} · 나이스 {student.list[0]?.st.registered || "등록일 미확인"}</span>
    </div>
    {student.list.length ? <table aria-label={name + " 과목별 출석 시수"}>
      <thead><tr><th scope="col">과목</th><th scope="col">출석 / 기준</th><th scope="col">남은 수업</th><th scope="col">판정</th></tr></thead>
      <tbody>{student.list.map(({ row, st }, index) => {
        const tag = attendanceTag(st);
        return <tr key={index}>
          <th scope="row">{row.subject}</th>
          <td><b>{st.att}</b> / {st.need}</td>
          <td>{st.remaining}</td>
          <td><span data-tag={tag}>{tag}</span><ForecastBadge st={st} /></td>
        </tr>;
      })}</tbody>
    </table> : <p>등록된 과목이 없습니다.</p>}
  </aside>;
}

function AttendStep({ data, save, sids, ids, info, subjects, flt, setFlt, label, days, off, today, by, focus, setFocus, showToast, weeklyCache = {} }) {
  const [query, setQuery] = useState("");
  const [room, setRoom] = useState("");
  const [order, setOrder] = useState("sid");
  const rooms = [...new Set(sids.map(sid => Number(sid.slice(1,3))))].sort((a,b)=>a-b);
  const keyword = query.trim().toLowerCase();
  const matches = ids.filter(sid => (!room || Number(sid.slice(1,3)) === Number(room)) &&
    (!keyword || (sid+" "+label(sid)).toLowerCase().includes(keyword)));
  if (order === "sid") matches.sort();
  const panel = useProgressPanel("학생별 이수 현황", "이수 현황 접기");
  const sel = matches.includes(focus) ? focus : matches[0] || focus, setSel = setFocus;
  const [sheet, setSheet] = useState("table");
  const asCalendar = sheet === "cal" && matches.length > 0;
  const [pick, setPick] = useState(null); // { sid, iso }
  // 고른 날: 오늘이 아닌 날을 눌러도 표·달력·요일별 시간표에 어느 날을 보고 있는지 표시해요
  const [selDay, setSelDay] = useState("");
  // 표를 열면 오늘(또는 고른 날) 칸이 보이도록 가로로 옮겨 줘요
  const attRef = useRef(null);
  useEffect(() => { const box = attRef.current; if (!box) return; const th = box.querySelector("thead th.sel") || box.querySelector("thead th.today"); if (!th) return; const st = box.querySelector("th.st"); const left = th.offsetLeft - (st?.offsetWidth || 0) - 120; if (left > box.scrollLeft + box.clientWidth - 200 || left < box.scrollLeft) box.scrollTo({ left: Math.max(0, left), behavior: "smooth" }); }, [selDay, days.length, panel.folded]);
  const openDay = (sid, iso) => { setSelDay(iso); setPick({ sid, iso, opened: data }); };
  // 날짜별 시간표 변경(교체·보강 등): 그 학생(원하면 같은 반 모두)의 그날 시간표를 따로 저장해요
  const baseOf = sid => data.weekly?.[sid] || weeklyCache[sid] || {};
  const dayListOf = (sid, iso) => { const o = data.dayTT?.[sid]?.[iso]; return Array.isArray(o) ? o : (baseOf(sid)[WD[dateOf(iso).getDay()]] || []); };
  // 출결과 해당 날짜의 시간표 수정을 한 번에 반영한다. 같은 반은 바뀐 교시만 덮어쓴다.
  const changeDay = (v, sid, iso, entry, timetable, opened) => {
    // 시간표만 고쳤을 때는 다른 교사가 입력한 출결이나 나이스 사유·출처를 덮어쓰지 않는다.
    const updated = changeAbsence(v, opened, sid, iso, entry, by);
    if (!timetable) return updated;
    const {list, withClass} = timetable;
    const all = { ...v.dayTT };
    const wd = WD[dateOf(iso).getDay()];
    const previous = x => opened.dayTT?.[x]?.[iso] || (opened.weekly?.[x] || weeklyCache[x] || {})[wd] || [];
    const changed = list.map((value, i) => value !== (previous(sid)[i] || "") ? i : -1).filter(i => i >= 0);
    const targets = withClass ? sids.filter(x => x.slice(0,3) === sid.slice(0,3)) : [sid];
    for (const x of targets) {
      const original = (v.weekly?.[x] || weeklyCache[x] || {})[wd] || [];
      const mine = { ...all[x] };
      const next = [...(mine[iso] || original)];
      for (const i of changed) {
        checkChange(previous(x)[i] || "", next[i] || "", list[i] || "", `${x} · ${i + 1}교시`);
        while (next.length <= i) next.push("");
        next[i] = list[i] || "";
      }
      while (next.length && !next.at(-1)) next.pop();
      if (Array.from({length:Math.max(next.length,original.length)},(_,i)=>(next[i]||"")===(original[i]||"")).every(Boolean)) delete mine[iso];
      else mine[iso] = next;
      all[x] = mine;
    }
    return { ...updated, dayTT: all };
  };
  const saveDay = async (sid, iso, entry, timetable, opened = data) => {
    let before, after;
    const ok = await save(v => { before = v; after = changeDay(v, sid, iso, entry, timetable, opened); return after; });
    if (!ok) return ok;
    const what = [entry !== undefined && (entry?.kind || "등교"), timetable && "시간표"].filter(Boolean).join("·");
    showToast(`${label(sid)} · ${md(iso)} ${what} 저장`, "success", before === after ? null : {
      label: "되돌리기", onClick: () => save(v => undoDay(v, before, after, iso), `${label(sid)} · ${md(iso)} 되돌렸습니다.`),
    });
    return ok;
  };
  useEffect(() => { if (attRef.current) attRef.current.scrollTop = 0; }, [query, room, order, flt]);
  const weeks = []; days.forEach(iso => { const d = dateOf(iso); const monday = new Date(d); monday.setDate(d.getDate() - ((d.getDay() + 6) % 7)); const k = isoOf(monday); const w = weeks.find(x => x.k === k); if (w) w.days.push(iso); else weeks.push({ k, days: [iso] }); });
  return <>
    <div className="kpa-bar kpa-entry-filters">
      <FilterSelect flt={flt} setFlt={setFlt} subjects={subjects} info={info} ids={sids} />
      <label>학급<select aria-label="출결 입력 학급" value={room} onChange={e=>setRoom(e.target.value)}><option value="">전체 학급</option>{rooms.map(n=><option value={n} key={n}>{n}반</option>)}</select></label>
      <label>학생 검색<input type="search" aria-label="출결 입력 학생 검색" value={query} onChange={e=>setQuery(e.target.value)} placeholder="학번 또는 이름"/></label>
      <label>정렬<select aria-label="출결 입력 정렬" value={order} onChange={e=>setOrder(e.target.value)}><option value="sid">학번순</option><option value="risk">위험순</option></select></label>
      <b role="status">{matches.length}명</b>
      <div className="kpa-entry-view"><Seg value={asCalendar ? "cal" : "table"} onChange={setSheet} items={[["table", "반 전체 표"], ["cal", "학생 달력"]]} />
      {matches.length > 0 && !asCalendar && panel.toggle}</div>
    </div>
    <p className="kpa-help">칸을 누르면 그날의 출결과 시간표 변경을 고르는 창이 열립니다. 앞으로의 날도 미리 적을 수 있습니다.</p>
    {!asCalendar && <><div className="kpa-entry-layout" data-folded={panel.folded || !matches.length}>
    <div className="kpa-card scroll kpa-entry-sheet" ref={attRef} role="region" aria-label="학생별 출결 입력표">
      <table className="kpa-att"><thead>
        <tr><th rowSpan={2} className="st">학생</th>{weeks.map(w => <th key={w.k} colSpan={w.days.length} className="wk">{md(w.days[0]).split("(")[0]} 주</th>)}<th rowSpan={2}>결석</th></tr>
        <tr>{days.map(iso => <th key={iso} className={`${iso === today ? "today" : ""}${iso === selDay ? " sel" : ""}`}>{dateOf(iso).getDate()}<small>{iso === today ? "오늘" : WD[dateOf(iso).getDay()]}</small></th>)}</tr></thead>
        <tbody>{matches.map(sid => { const abs = data.absences?.[sid] || {}; const n = days.filter(iso => absenceEffect(abs[iso]).whole && !/출석인정/.test(abs[iso]?.kind || "")).length;
          return <tr key={sid} data-current={sel === sid}><th className="st"><button type="button" data-kdn-bare className={sel === sid ? "on" : ""} onClick={() => setSel(sid)}>{label(sid)}</button></th>
            {days.map(iso => { const e = abs[iso]; const { tone, mark, label: detail } = attendanceMark(e); const future = iso > today; return <td key={iso} className={`${tone}${future ? (e ? " plan" : " fut") : ""}${iso === today ? " today" : ""}${iso === selDay ? " sel" : ""}`}><button type="button" data-kdn-bare aria-label={`${label(sid)} ${md(iso)} ${detail || (future ? "예정 결석" : "등교")} · 출결 고르기`} title={`${md(iso)} ${detail || (future ? "예정 결석 적기" : "등교")}`} onClick={() => { if (sel !== sid) setSel(sid); openDay(sid, iso); }}>{mark || (future ? "+" : "·")}</button></td>; })}
            <td className="n"><b>{n}</b></td></tr>; })}</tbody></table>
    </div>
    {matches.length > 0 && <AttendanceProgress key={sel} panel={panel} name={label(sel)} sid={sel} student={info[sel]} />}
    </div>
    {!matches.length&&<p role="status">조건에 맞는 학생이 없습니다.</p>}
    <div className="kpa-legend"><span><i className="abs" />결석(결·병)</span><span><i className="part" />지각·조퇴·결과(교시)</span><span><i className="ack" />출석인정</span><span><i className="plan" />미리 적은 결석</span><span><i className="fut">+</i>앞으로의 날</span></div></>}
    {asCalendar && <div className="kpa-calendar-area">
    <BigCalendar sid={sel} sids={matches} setSel={setSel} label={label} data={data} days={days} off={off} today={today} selDay={selDay} onPick={iso => openDay(sel, iso)} showToast={showToast} />
    <WeeklyEditor sid={sel} label={label} data={data} save={save} base={weeklyCache[sel]} selDay={selDay} today={today} onClearDay={() => setSelDay("")} /></div>}
    {pick && <DayEditor pick={pick} today={today} baseDate={registrationDate(data.students[pick.sid])} label={label} entry={data.absences?.[pick.sid]?.[pick.iso]}
      dayList={dayListOf(pick.sid, pick.iso)} origList={baseOf(pick.sid)[WD[dateOf(pick.iso).getDay()]] || []} subs={(data.students[pick.sid]?.subjects || []).map(r => r.subject)} classN={sids.filter(x => x !== pick.sid && x.slice(0, 3) === pick.sid.slice(0, 3)).length}
      onClose={() => setPick(null)} onSave={(entry,tt)=>saveDay(pick.sid,pick.iso,entry,tt,pick.opened)} />}
  </>;
}
// 요일별 시간표: 학생별 시간표에서 가져오고, 바꾸면 이 학생만 따로 저장해요(남은 수업 세기에 써요).
const DAYS5 = ["월", "화", "수", "목", "금"];
function WeeklyEditor({ sid, label, data, save, base, selDay = "", today = "", onClearDay = () => {} }) {
  const [edit, setEdit] = useState(false);
  const [open, setOpen] = useState(true);
  const selWd = selDay ? WD[dateOf(selDay).getDay()] : today ? WD[dateOf(today).getDay()] : "";
  const dayChanged = selDay && Array.isArray(data.dayTT?.[sid]?.[selDay]) ? data.dayTT[sid][selDay] : null;
  const own = data.weekly?.[sid]; const cur = own || base || {};
  const subs = (data.students[sid]?.subjects || []).map(r => r.subject);
  const maxP = Math.max(7, ...DAYS5.map(d => (cur[d] || []).length));
  const match = v => subs.find(x => v && sameSubject(x, v)) || "";
  const setCell = (d, i, v) => save(x => { const w = JSON.parse(JSON.stringify(x.weekly?.[sid] || base || {})); const list = [...(w[d] || [])]; checkChange(cur[d]?.[i] || "", list[i] || "", v, "요일 시간표"); while (list.length <= i) list.push(""); list[i] = v; w[d] = list; return { ...x, weekly: { ...(x.weekly || {}), [sid]: w } }; });
  const reset = () => save(x => {
    const w = { ...x.weekly };
    checkChange(own, w[sid], undefined, "초기화할 요일 시간표");
    delete w[sid];
    return { ...x, weekly: w };
  });
  const count = s => DAYS5.reduce((a, d) => a + (cur[d] || []).filter(v => v && sameSubject(v, s)).length, 0);
  const none = subs.filter(s => !count(s));
  return <section className="kpa-week">
    <header><b>요일별 시간표</b><span>{label(sid)}</span><em className={`tag${own ? " k-mid" : ""}`}>{own ? "직접 고친 시간표" : base ? "학생별 시간표" : "시간표 없음"}</em>
      <span className="acts"><button type="button" data-kdn-bare className="kpa-btn" aria-expanded={open} onClick={() => { setOpen(v => !v); setEdit(false); }}>{open ? "시간표 접기" : "시간표 펼치기"}</button>{open && <>{own && <button type="button" data-kdn-bare className="kpa-btn" onClick={() => { if (window.confirm("학생별 시간표로 되돌릴까요?")) reset(); }}><RotateCcw size={14} /> 학생별 시간표로</button>}<button type="button" data-kdn-bare className={`kpa-btn${edit ? " pri" : ""}`} onClick={() => setEdit(v => !v)}>{edit ? <><Check size={14} /> 다 고쳤어요</> : "시간표 고치기"}</button></>}</span></header>
    {open && <div className="kpa-tw"><table className="kpa-wk"><thead><tr><th>교시</th>{DAYS5.map(d => <th key={d} className={d === selWd ? "sel" : ""}>{d}{d === selWd && <small>{selDay ? `${md(selDay).split("(")[0]} 고름` : "오늘"}</small>}</th>)}</tr></thead>
      <tbody>{Array.from({ length: maxP }, (_, i) => <tr key={i}><th>{i + 1}</th>{DAYS5.map(d => { const v = (cur[d] || [])[i] || ""; const m = match(v);
        return <td key={d} className={`${m ? "has" : v ? "other" : ""}${d === selWd ? " sel" : ""}`}>{edit ? <select value={m || v} onChange={e => setCell(d, i, e.target.value)} aria-label={`${d} ${i + 1}교시`}><option value="">수업 없음</option>{!m && v && <option value={v}>{v}</option>}{subs.map(x => <option key={x} value={x}>{x}</option>)}</select> : <span title={v}>{v || "–"}</span>}</td>; })}</tr>)}</tbody></table></div>}
    {selDay && <p className="kpa-selday"><CalendarDays size={14} /><b>{md(selDay)}</b>을(를) 고른 상태예요{dayChanged ? <> · <em>이날은 시간표가 바뀌었어요: {dayChanged.map((x, i) => x ? `${i + 1}교시 ${x}` : "").filter(Boolean).join(", ")}</em></> : ""}<button type="button" data-kdn-bare className="kpa-x" onClick={onClearDay}><X size={13} /> 고른 날 지우기</button></p>}
    <div className="cnt"><span className="lb">주당 수업</span>{subs.map(x => <span key={x} className={count(x) ? "" : "zero"}><em>{x}</em><b>{count(x)}<small>시간</small></b></span>)}</div>
    {none.length > 0 && <small className="kpa-note">시간표에 없는 과목: {none.join(", ")}</small>}
  </section>;
}
function BigCalendar({ sid, sids, setSel, label, data, days, off, today, onPick, selDay = "", showToast = () => {} }) {
  const abs = data.absences?.[sid] || {};
  const [month, setMonth] = useState(() => { const d = dateOf(today); return new Date(d.getFullYear(), d.getMonth(), 1); });
  const cells = []; for (let i = 0; i < month.getDay(); i++) cells.push(null); for (let d = new Date(month); d.getMonth() === month.getMonth(); d.setDate(d.getDate() + 1)) cells.push(isoOf(d));
  const list = Object.entries(abs).filter(([, e]) => attendanceMark(e).mark).sort(([a], [b]) => b.localeCompare(a));
  const monthAbs = list.filter(([iso]) => iso.startsWith(isoOf(month).slice(0, 7)));
  return <div className="kpa-cal">
    <div className="kpa-cal-main">
      <div className="h"><select aria-label="출결 달력 학생" value={sid} onChange={e => setSel(e.target.value)}>{sids.map(s => <option key={s} value={s}>{label(s)}</option>)}</select>
        <span className="nav"><button type="button" data-kdn-bare aria-label="이전 달" onClick={() => setMonth(m => new Date(m.getFullYear(), m.getMonth() - 1, 1))}><ChevronLeft size={16} /></button><b>{month.getFullYear()}년 {month.getMonth() + 1}월</b><button type="button" data-kdn-bare aria-label="다음 달" onClick={() => setMonth(m => new Date(m.getFullYear(), m.getMonth() + 1, 1))}><ChevronRight size={16} /></button></span>
        <small>이번 달 출결 {monthAbs.length}건</small></div>
      <div className="g">{WD.map((w, i) => <span key={w} className={`wd${i === 0 || i === 6 ? " we" : ""}`}>{w}</span>)}{cells.map((iso, i) => { if (!iso) return <span key={i} />; const e = abs[iso]; const detail = attendanceMark(e); const w = dateOf(iso).getDay(); const weekend = w === 0 || w === 6; const isOff = weekend || off.has(iso);
        const c = e ? detail.tone : isOff ? "off" : iso > today ? "fut" : "";
        return <button key={iso} type="button" data-kdn-bare aria-disabled={isOff || undefined} onClick={() => (isOff ? showToast(weekend ? "주말이에요." : "휴업일이에요.", "error") : onPick(iso))} className={`day ${c}${weekend ? " wkend" : ""}${iso === today ? " today" : ""}${iso === selDay ? " sel" : ""}${iso === data.baseDate ? " base" : ""}`} title={e ? `${detail.label}${e.reason ? ` · ${e.reason}` : ""}` : ""}>
          <b>{dateOf(iso).getDate()}{iso === today && <em className="tdy">오늘</em>}</b>{data.dayTT?.[sid]?.[iso] && <i className="ttm" title="이날 시간표가 바뀌었어요">시간표 변경</i>}<small>{e ? detail.label : isOff && !weekend ? "휴업일" : iso === data.baseDate ? "나이스 기준일" : ""}</small></button>; })}</div>
    </div>
    <aside className="kpa-cal-side"><b>출결 기록 {list.length}건</b><ul>{list.map(([iso, e]) => {
      const { tone, label: detail } = attendanceMark(e);
      return <li key={iso}><span>{md(iso)}</span><em className={tone}>{detail}</em><small>{e.src === "web" ? "홈페이지" : "나이스"}</small></li>;
    })}</ul></aside>
  </div>;
}
function DayEditor({ pick, today = "", baseDate = "", label, entry, onClose, onSave, dayList = [], origList = [], subs = [], classN = 0 }) {
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const [kind, setKind] = useState(entry?.kind || "등교");
  const [periods, setPeriods] = useState(entry?.periods || []);
  const [noPeriods, setNoPeriods] = useState(entry?.noPeriods === true);
  const allowNone = /지각|조퇴/.test(kind) && !/출석인정/.test(kind);
  const nP = Math.max(7, dayList.length, origList.length);
  const [tt, setTT] = useState(() => Array.from({ length: nP }, (_, i) => dayList[i] || ""));
  const [ttOpen, setTTOpen] = useState(() => tt.some((x, i) => x !== (origList[i] || "")));
  const [withClass, setWithClass] = useState(false);
  const ttChanged = tt.some((x, i) => (x || "") !== (dayList[i] || ""));
  const isSwapped = i => (tt[i] || "") !== (origList[i] || "");
  const opts = v => <>{<option value="">수업 없음</option>}{v && v !== "다른 과목" && !subs.includes(v) && <option value={v}>{v}</option>}{subs.map(x => <option key={x} value={x}>{x}</option>)}<option value="다른 과목">다른 과목</option></>;
  const partial = /지각|조퇴|결과/.test(kind) && !/출석인정/.test(kind);
  const missing = partial && !periods.length && !(allowNone && noPeriods);
  const attendanceChanged = kind !== (entry?.kind || "등교") || (partial && (
    periods.join(",") !== (entry?.periods || []).join(",") || noPeriods !== (entry?.noPeriods === true)
  ));
  return <div className="kpa-modal" role="dialog" aria-label="출결 고치기" onClick={e => { if (!pending && e.target === e.currentTarget) onClose(); }}><div className="box" inert={pending ? "" : undefined}>
    <header><b>{label(pick.sid)} · {md(pick.iso)}</b><button type="button" data-kdn-bare onClick={onClose}><X size={16} /></button></header>
    {today && pick.iso > today && <p className="kpa-infobox">앞으로의 날이에요. 출석정지·체험학습처럼 정해진 일정을 미리 적어 두면, 예상 출석만 조정돼요. 나이스 출석은 그대로예요.</p>}
    {baseDate && pick.iso <= baseDate && <p className="kpa-warnbox">나이스 이수 현황 등록일({md(baseDate)})까지의 날짜예요. 이수 현황은 나이스 파일 숫자로 세니, 출결을 고쳤다면 나이스에서 고친 뒤 파일을 다시 올려 주세요. 여기서 고친 내용은 달력과 예방지도 날짜 고르기에만 쓰여요.</p>}
    <div className="opts">{["등교", "미인정결석", "질병결석", "기타결석", "출석정지", "출석인정결석", "미인정지각", "질병지각", "미인정조퇴", "질병조퇴", "미인정결과"].map(k => <button key={k} type="button" data-kdn-bare className={kind === k ? "on" : ""} aria-pressed={kind === k} onClick={() => { if (kind !== k) setNoPeriods(false); setKind(k); }}>{k}</button>)}</div>
    {partial && <>
      <div className="per" role="group" aria-label="빠진 교시">
        <span>빠진 교시</span>
        {tt.map((subject, i) => {
          const period = i + 1;
          return <button key={period} type="button" data-kdn-bare aria-pressed={periods.includes(period)} className={periods.includes(period) ? "on" : ""} title={subject} onClick={() => {
            setNoPeriods(false);
            setPeriods(v => v.includes(period) ? v.filter(x => x !== period) : [...v, period].sort((a, b) => a - b));
          }}><b>{period}</b>{subject && <small>{shortSubj(subject)}</small>}</button>;
        })}
        {allowNone && <button type="button" data-kdn-bare aria-pressed={noPeriods} className={noPeriods ? "on" : ""} onClick={() => { setPeriods([]); setNoPeriods(true); }}>빠진 교시 없음</button>}
      </div>
      {missing && <p className="kpa-warnbox" role="status">{allowNone ? "빠진 교시를 고르거나 ‘빠진 교시 없음’을 선택하세요." : "결과로 처리할 교시를 선택하세요."}</p>}
    </>}
    <section className="kpa-daytt">
      <button type="button" data-kdn-bare className="hd" aria-expanded={ttOpen} onClick={() => setTTOpen(v => !v)}><CalendarDays size={15} /><b>이날 시간표</b><span>{tt.some((_, i) => isSwapped(i)) ? "바뀐 시간표" : "요일 시간표 그대로"}</span><em>{ttOpen ? "접기" : "시간표 변경(교체·보강) 적기"}</em></button>
      {ttOpen && <><ol>{tt.map((v, i) => <li key={i} className={isSwapped(i) ? "sw" : ""}><span>{i + 1}교시</span><select value={v} onChange={e => setTT(l => l.map((x, k) => (k === i ? e.target.value : x)))} aria-label={`${i + 1}교시 과목`}>{opts(v)}</select>{isSwapped(i) && <small title={`원래: ${origList[i] || "빈칸"}`}>원래 {origList[i] ? shortSubj(origList[i]) : "빈칸"}</small>}</li>)}</ol>
        <div className="ft">{classN > 0 && <label className="ck"><input type="checkbox" checked={withClass} onChange={e => setWithClass(e.target.checked)} /> 같은 반 학생 {classN}명도 바뀐 교시를 똑같이 바꿔요</label>}<button type="button" data-kdn-bare className="kpa-x" onClick={() => setTT(Array.from({ length: nP }, (_, i) => origList[i] || ""))}><RotateCcw size={13} /> 요일 시간표로</button></div></>}
    </section>
    {failed && <p className="kpa-warnbox" role="alert">저장되지 않았습니다. 다른 화면의 수정이 있으면 이 창을 닫고 최신 출결을 다시 확인하세요.</p>}
    <footer><button type="button" data-kdn-bare className="kpa-btn" onClick={onClose}>취소</button><button type="button" data-kdn-bare className="kpa-btn pri" disabled={pending || missing} onClick={async () => {
      if (!attendanceChanged && !ttChanged) { onClose(); return; }
      setPending(true);
      try {
        const next = kind === "등교" ? null : {
          kind, periods: partial ? periods : [],
          ...(allowNone && noPeriods ? { noPeriods: true } : {}),
          ...(entry?.kind === kind && entry.reason ? { reason: entry.reason } : {}),
        };
        const ok = await onSave(attendanceChanged ? next : undefined, ttChanged ? { list: tt, withClass } : null);
        if (ok) onClose(); else setFailed(true);
      } finally { setPending(false); }
    }}>{pending?"저장 중":"저장"}</button></footer>
  </div></div>;
}

// ── ④ 추가학습 출석부: 학생별(학생 → 과목마다 남은 인정 시수만큼) · 과목별(기존 표) ──
// 한 번에 내려받기: 모든 탭에서 보여요(현황 보고서 모음 · 과목별 총괄표 모음)
// 모든 과목의 출석부(교사마다 따로)를 교사 이름 → 과목 순으로
function allTeacherBooks({ data, subjects, sids, nameOf, year, sem }) {
  return subjects.flatMap(subject => { const sessions = subjSessions(data.sessions, subject); const takers = sids.filter(sid => (data.students[sid].subjects || []).some(r => sameSubject(r.subject, subject)));
    const credit = creditOf((data.students[takers[0]]?.subjects || []).find(r => sameSubject(r.subject, subject)));
    return teacherBooks({ data, subject, sessions, sids: takers, base: { year, sem, nameOf, data, credit } }); })
    .sort((a, b) => (!a.teacher) - (!b.teacher) || String(a.teacher).localeCompare(String(b.teacher), "ko") || a.subject.localeCompare(b.subject, "ko"));
}
// 최성보 담당 교사 명단: 출석부 한 부마다 한 줄(교사 이름은 합쳐서), 확인 칸은 비워 두고 출석부를 받은 뒤 표시해요
function teacherListRows(books) { const by = new Map(); books.forEach(b => { const t = b.teacher || "담당교사 미정"; if (!by.has(t)) by.set(t, []); by.get(t).push({ subject: b.subject, n: b.takers.length }); }); return [...by.entries()].map(([teacher, list]) => ({ teacher, list })); }
function printTeacherList(books, { year, sem, grade }) {
  const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const groups = teacherListRows(books); let no = 0;
  const body = groups.map((g, gi) => g.list.map((x, k) => `<tr class="${k === g.list.length - 1 ? "end" : ""}">${k === 0 ? `<td rowspan="${g.list.length}">${gi + 1}</td><td rowspan="${g.list.length}" class="t">${esc(g.teacher)}</td>` : ""}<td class="s">${esc(x.subject)}</td><td>${x.n}명</td><td class="box"><span class="ck"></span></td><td></td></tr>`).join("")).join("");
  no = books.length;
  const w = printFrame(); if (!w) return;
  w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${year}학년도 ${sem}학기 ${grade}학년 최성보 담당 교사 명단</title><style>
  @page{size:A4 portrait;margin:14mm 12mm}*{-webkit-print-color-adjust:exact;print-color-adjust:exact}body{font-family:"Malgun Gothic","Apple SD Gothic Neo",sans-serif;color:#111;font-size:13px}
  h1{text-align:center;font-size:20px;margin:0 0 4px}.sub{text-align:center;margin:0 0 14px;font-size:13px;color:#333}
  table{width:100%;border-collapse:collapse;table-layout:fixed}th,td{border:1px solid #333;padding:6px 6px;text-align:center;vertical-align:middle}
  thead th{background:#dcefe8;font-weight:700;white-space:nowrap}col.no{width:52px}col.n{width:72px}col.st{width:84px}col.ck{width:72px}col.t{width:110px}col.memo{width:120px}
  td.t{font-weight:700}td.s{text-align:left;padding-left:10px}tr td{height:30px}tr.end td{border-bottom:1.6px solid #111}
  .ck{display:inline-block;width:16px;height:16px;border:1.5px solid #333;border-radius:3px;vertical-align:middle}
  .foot{display:flex;justify-content:space-between;margin-top:8px;font-size:12px;color:#333}
  @media screen{body{background:#e5e7eb;padding:16px}.pg{background:#fff;max-width:800px;margin:0 auto;padding:22px 26px}}</style></head><body><div class="pg">
  <h1>${year}학년도 ${sem}학기 ${grade}학년 최소성취수준 보장지도 담당 교사 명단</h1><p class="sub">예방지도 출석부 ${no}부 · 교사 ${groups.length}명</p>
  <table><colgroup><col class="no"><col class="t"><col><col class="n"><col class="ck"><col class="memo"></colgroup>
  <thead><tr><th>순번</th><th>담당교사</th><th>과목</th><th>학생 수</th><th>확인</th><th>비고</th></tr></thead><tbody>${body}</tbody></table>
  <div class="foot"><span>출력일 ${new Date().toLocaleDateString("ko-KR")}</span><span>출석부를 받은 뒤 확인 칸에 표시해요.</span></div></div>
  <script>window.onload=()=>window.print()</script></body></html>`);
  w.document.close();
}
async function downloadTeacherList(books, { year, sem, grade }) {
  const mod = await import("xlsx"); const XLSX = mod.default?.utils ? mod.default : mod;
  const groups = teacherListRows(books); const head = ["순번", "담당교사", "과목", "학생 수", "확인", "비고"];
  const rows = []; const merges = [{ s: { r: 0, c: 0 }, e: { r: 0, c: head.length - 1 } }];
  groups.forEach((g, gi) => { const r0 = 3 + rows.length; g.list.forEach((x, k) => rows.push([k === 0 ? gi + 1 : "", k === 0 ? g.teacher : "", x.subject, x.n, "", ""])); if (g.list.length > 1) { merges.push({ s: { r: r0, c: 0 }, e: { r: r0 + g.list.length - 1, c: 0 } }, { s: { r: r0, c: 1 }, e: { r: r0 + g.list.length - 1, c: 1 } }); } });
  const ws = XLSX.utils.aoa_to_sheet([[`${year}학년도 ${sem}학기 ${grade}학년 최소성취수준 보장지도 담당 교사 명단`], [], head, ...rows]); ws["!cols"] = [6, 12, 18, 8, 8, 18].map(wch => ({ wch })); ws["!merges"] = merges;
  const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, "담당 교사 명단"); XLSX.writeFile(wb, `${year}학년도 ${sem}학기 ${grade}학년 최성보 담당교사 명단.xlsx`);
}
function BulkBar({ data, sids, subjects, nameOf, label, info, year, sem, grade = "2", linkRate = 60, showToast = () => {} }) {
  const [who, setWho] = useState("");
  const books = useMemo(() => allTeacherBooks({ data, subjects, sids, nameOf, year, sem }), [data, subjects, sids, nameOf, year, sem]);
  const teachers = [...new Set(books.map(b => b.teacher || ""))];
  const NONE = "\u0000";
  const printTeacher = () => { const list = who === "" ? books : books.filter(b => (b.teacher || NONE) === who); if (!list.length) { showToast("인쇄할 출석부가 없어요. 예방지도에 참여한 학생이 있는 과목만 나와요.", "error"); return; }
    printBooks(list, who === "" ? `${year}학년도 ${sem}학기 예방지도 출석부 (교사별 ${list.length}부)` : `${who === NONE ? "담당교사 미정" : who} 예방지도 출석부`); };
  // 교사별 출석부 한글: 고른 교사(전체면 모두)의 출석부만, 과목 순서대로 한 파일
  const hwpTeacher = () => { const list = who === "" ? books : books.filter(b => (b.teacher || NONE) === who); if (!list.length) { showToast("출석부가 없어요. 예방지도에 참여한 학생이 있는 과목만 나와요.", "error"); return; }
    downloadSummaryHwpx([], list, { year, sem, part: "book", label: who === "" ? "교사별" : who === NONE ? "담당교사 미정" : who }).then(() => showToast(`출석부 ${list.length}부를 한글 파일로 받았어요.`, "success")).catch(e => showToast(`한글 파일을 만들지 못했어요: ${e.message}`, "error")); };
  const [summarySubject, setSummarySubject] = useState("");
  const reports = () => { if (!sids.length) { showToast("대상 학생이 없어요. ① 자료 올리기에서 먼저 올려 주세요.", "error"); return; }
    printReports(sids.map(sid => reportHtml({ who: label(sid), sid, year, sem, rows: reportRowsFor({ data, sid, info, subjects, linkRate }), p: data.programs?.[sid], linkRate, baseDate: registrationDate(data.students[sid]) })), `${year}학년도 ${sem}학기 예방지도·추가학습 현황 (${sids.length}명)`); };
  // 한 번에 내려받기: 버튼 하나 → 펼친 메뉴(항목마다 이름·설명·버튼). 바깥을 누르거나 Esc로 닫혀요.
  const [open, setOpen] = useState(false); const box = useRef(null);
  useEffect(() => { if (!open) return undefined; const out = e => { if (box.current && !box.current.contains(e.target)) setOpen(false); }; const key = e => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", out); document.addEventListener("keydown", key); return () => { document.removeEventListener("mousedown", out); document.removeEventListener("keydown", key); }; }, [open]);
  const summaries = useMemo(() => open ? summaryList({ data, subjects, sids, nameOf }) : [], [open, data, subjects, sids, nameOf]);
  const selected = summarySubject ? summaries.filter(x => x.subject === summarySubject) : summaries;
  const summaryName = summarySubject || `전체 ${selected.length}과목`;
  const run = fn => () => { setOpen(false); fn(); };
  const xl = (fn, ok) => run(() => fn().then(() => showToast(ok, "success")).catch(e => showToast(`엑셀을 만들지 못했어요: ${e.message}`, "error")));
  const noBooks = () => { showToast("출석부가 없어요. 예방지도에 참여한 학생이 있는 과목만 나와요.", "error"); };
  return <div className="kpa-dl" ref={box}>
    <button type="button" data-kdn-bare className={`kpa-btn kpa-dl-btn${open ? " on" : ""}`} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(v => !v)}><Download size={15} /> 한 번에 내려받기 <ChevronDown size={15} className="chev" /></button>
    {open && <div className="kpa-dl-menu" role="menu" aria-label="한 번에 내려받기">
      <div className="it"><div className="tx"><b>현황 보고서 모음</b><small>대상 학생 {sids.length}명 · 학생마다 새 쪽</small></div><div className="bt"><button type="button" data-kdn-bare role="menuitem" className="kpa-btn" onClick={run(reports)}><Download size={15} /> PDF</button></div></div>
      <div className="it"><div className="tx"><b>교사별 출석부</b><small>교사 이름 · 과목 순서로 {books.length}부</small></div><div className="bt"><select aria-label="교사 고르기" value={who} onChange={e => setWho(e.target.value)}><option value="">전체 교사 ({books.length}부)</option>{teachers.map(t => <option key={t || NONE} value={t || NONE}>{t || "담당교사 미정"} ({books.filter(b => (b.teacher || "") === t).length}부)</option>)}</select><button type="button" data-kdn-bare role="menuitem" className="kpa-btn" onClick={run(printTeacher)}><Printer size={15} /> 인쇄</button><button type="button" data-kdn-bare role="menuitem" className="kpa-btn" title="예방지도 출석부 한글 파일" onClick={run(hwpTeacher)}><FileText size={15} /> 한글</button></div></div>
      <div className="it"><div className="tx"><b>담당 교사 명단</b><small>확인 칸이 있는 표</small></div><div className="bt"><button type="button" data-kdn-bare role="menuitem" className="kpa-btn" onClick={run(() => (books.length ? printTeacherList(books, { year, sem, grade }) : noBooks()))}><Printer size={15} /> 인쇄·PDF</button><button type="button" data-kdn-bare role="menuitem" className="kpa-btn" onClick={books.length ? xl(() => downloadTeacherList(books, { year, sem, grade }), "담당 교사 명단을 엑셀로 받았어요.") : run(noBooks)}><Download size={15} /> 엑셀</button></div></div>
      <div className="it kpa-sum-export">
        <div className="tx"><b>과목별 총괄표</b><small>{summaries.length ? "예방지도 참여시수 · 전체 또는 한 과목" : "예방지도 참여 기록이 있는 과목이 없어요."}</small></div>
        <div className="bt">
          <select aria-label="총괄표 과목" value={summarySubject} disabled={!summaries.length} onChange={e => setSummarySubject(e.target.value)}>
            <option value="">전체 과목 ({summaries.length}개)</option>
            {summarySubject && !selected.length && <option value={summarySubject} disabled>{summarySubject} (참여 기록 없음)</option>}
            {summaries.map(x => <option key={x.subject} value={x.subject}>{x.subject} ({x.rows.length}명)</option>)}
          </select>
          <button type="button" data-kdn-bare role="menuitem" className="kpa-btn" disabled={!selected.length} onClick={run(() => printSummaries(selected, { year, sem }))}><Printer size={15} /> 인쇄·PDF</button>
          <button type="button" data-kdn-bare role="menuitem" className="kpa-btn" disabled={!selected.length} onClick={xl(() => downloadSummaries(selected, { year, sem }), `${summaryName} 총괄표를 엑셀로 받았어요.`)}><Download size={15} /> 엑셀</button>
          <button type="button" data-kdn-bare role="menuitem" className="kpa-btn" disabled={!selected.length} title="예방지도 참여시수 총괄표 한글 파일" onClick={run(() => downloadSummaryHwpx(selected, [], { year, sem }).then(() => showToast(`${summaryName} 총괄표를 한글 파일로 받았어요.`, "success")).catch(e => showToast(`한글 파일을 만들지 못했어요. ${e.message}`, "error")))}><FileText size={15} /> 한글</button>
        </div>
      </div>
    </div>}
  </div>;
}
function BookStep(props) {
  const view = ["subject", "teachers"].includes(props.ui?.book) ? props.ui.book : "student";
  const setView = v => { if (v !== view) props.nav({ ui: { book: v } }, { top: true }); };
  return <>
    <div className="kpa-booktop"><div className="kpa-bigtabs is-3" role="tablist">{[["student", "학생별로 만들기", "학생 한 명을 골라 과목마다 예방지도 날짜를 채워요", User], ["subject", "과목별 출석부", "과목 하나의 출석부를 보고 고치고 인쇄해요", ClipboardCheck], ["teachers", "담당 교사", "학생마다 담당 교사를 적어 교사별로 출석부를 나눠요", Users]].map(([k, l, d, Ic]) => <button key={k} type="button" role="tab" data-kdn-bare aria-selected={view === k} className={view === k ? "on" : ""} onClick={() => setView(k)} title={d}><Ic size={20} className="ic" /><span><b>{l}</b><small>{d}</small></span></button>)}</div>
    <BulkBar key={`${props.year}-${props.sem}-${props.grade}`} {...props} /></div>
    <div className="kpa-pane" key={view}>{view === "student" ? <StudentBook {...props} /> : view === "teachers" ? <TeacherTab {...props} /> : <SubjectBook {...props} onOpenStudent={sid => props.nav({ focus: sid, ui: { book: "student" } }, { top: true })} />}</div>
  </>;
}
// 담당 교사 탭: 과목마다 학생별 담당 교사를 적어요. 인쇄할 때 같은 교사는 한 출석부로, 다른 교사는 교사마다 따로 나와요.
function TeacherTab({ ui = {}, setUi = () => {}, data, save, sids, label, nameOf, subjects, showToast = () => {}, resolveName = null }) {
  const mode = ui.tmode === "student" ? "student" : "subject";
  const takersOf = subject => sids.filter(sid => (data.students[sid].subjects || []).some(r => sameSubject(r.subject, subject)));
  const known = knownTeachers(data, sids);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef(null);
  // 과목별: 학생을 먼저 골라 두고(체크) 그 학생들에게만 담당 교사 넣기
  const [openSub, setOpenSub] = useState("");
  const [picked, setPicked] = useState(() => new Set());
  const openPick = x => { setOpenSub(o => (o === x ? "" : x)); setPicked(new Set()); };
  const togglePick = sid => setPicked(prev => { const n = new Set(prev); if (n.has(sid)) n.delete(sid); else n.add(sid); return n; });
  const setPickedTo = (subject, name) => { const list = [...picked]; if (!list.length) return; save(v => { const tm = { ...(v.teacherOf || {}) }; const m = { ...(tm[subject] || {}) }; list.forEach(sid => { if (name.trim()) m[sid] = name.trim(); else delete m[sid]; }); tm[subject] = m; return { ...v, teacherOf: tm }; }, name.trim() ? `${subject} · 고른 ${list.length}명을 ${name.trim()} 선생님으로 적었어요.` : `${subject} · 고른 ${list.length}명의 직접 적은 이름을 지웠어요.`); setPicked(new Set()); };
  const setSubjectTeacher = (subject, name) => save(v => withSubjectTeacher(v, subject, name));
  // 같은 선생님으로 묶인 학생들을 한 번에 바꿔요(모아 보기 표)
  const setGroup = (subject, list, name) => save(v => { const tm = { ...(v.teacherOf || {}) }; const m = { ...(tm[subject] || {}) }; list.forEach(sid => { if (name.trim()) m[sid] = name.trim(); else delete m[sid]; }); tm[subject] = m; return { ...v, teacherOf: tm }; });
  const setOne = (subject, sid, name) => save(v => setTeacherOf(v, subject, sid, name));
  // 엑셀 양식: '과목별'(과목명·담당교사명) + '학생별'(학번·이름·과목명·담당교사명), 지금 값으로 채워서
  const downloadTemplate = async () => {
    const mod = await import("xlsx"); const XLSX = mod.default?.utils ? mod.default : mod;
    const subj = [["과목명", "담당교사명"], ...subjects.map(x => [x, subjectTeacher(data, x)])];
    const rows = [["학번", "이름", "과목명", "담당교사명"]];
    subjects.forEach(x => takersOf(x).forEach(sid => rows.push([sid, nameOf(sid), x, teacherOfMap(data, x)[sid] || ""])));
    const wb = XLSX.utils.book_new();
    const ws1 = XLSX.utils.aoa_to_sheet(subj); ws1["!cols"] = [{ wch: 18 }, { wch: 12 }];
    const ws2 = XLSX.utils.aoa_to_sheet(rows); ws2["!cols"] = [{ wch: 8 }, { wch: 10 }, { wch: 18 }, { wch: 12 }];
    XLSX.utils.book_append_sheet(wb, ws1, "과목별"); XLSX.utils.book_append_sheet(wb, ws2, "학생별");
    XLSX.writeFile(wb, "예방지도_담당교사_양식.xlsx");
  };
  const upload = async files => {
    if (!files?.length) return; setBusy(true);
    try {
      const sheets = []; for (const f of files) sheets.push(...await readSheets(f));
      const r = parseTeacherSheets(sheets, { resolveName, subjects });
      const nStu = Object.values(r.perStudent).reduce((a, m) => a + Object.values(m).filter(Boolean).length, 0), nSub = Object.values(r.perSubject).filter(Boolean).length;
      if (!nStu && !nSub) { showToast("담당 교사를 찾지 못했어요. '과목명'과 '담당교사명(담당과목T)' 칸이 있는지 확인해 주세요.", "error"); return; }
      await save(v => { const tm = { ...(v.teacherOf || {}) }; Object.entries(r.perStudent).forEach(([k, m]) => { const cur = { ...(tm[k] || {}) }; Object.entries(m).forEach(([sid, t]) => { if (t) cur[sid] = t; else delete cur[sid]; }); tm[k] = cur; }); const t = { ...(v.teachers || {}) }; Object.entries(r.perSubject).forEach(([k, n]) => { if (n) t[k] = n; else delete t[k]; }); return { ...v, teacherOf: tm, teachers: t }; },
        [nSub ? `과목별 ${nSub}과목` : "", nStu ? `학생별 ${nStu}칸` : ""].filter(Boolean).join(" · ") + " 담당 교사를 넣었어요." + (r.unknown.length ? ` (모르는 과목: ${r.unknown.slice(0, 3).join(", ")}${r.unknown.length > 3 ? " 외" : ""})` : "") + (r.skipped.length ? ` · 학생을 못 찾은 줄 ${r.skipped.length}개` : ""));
    } catch (e) { showToast(`파일을 읽지 못했어요: ${e.message}`, "error"); } finally { setBusy(false); }
  };
  if (!subjects.length) return <p className="kpa-none">과목이 없어요. ① 자료 올리기에서 이수 현황 파일을 올려 주세요.</p>;
  const summary = subject => groupByTeacher(data, subject, takersOf(subject));
  return <section className="kpa-card kpa-tt">
    <div className="kpa-tt-top">
      <div className="kpa-utabs" role="tablist" aria-label="담당 교사 적는 방법">{[["subject", "과목별", BookOpen], ["student", "학생별", User]].map(([k, l, Ic]) => <button key={k} type="button" role="tab" data-kdn-bare aria-selected={mode === k} className={mode === k ? "on" : ""} onClick={() => setUi({ tmode: k })}><Ic size={18} /><span>{l}</span></button>)}</div>
      <div className="x"><button type="button" data-kdn-bare className="kpa-btn" onClick={downloadTemplate}><Download size={15} /> 엑셀 양식 받기</button>
        <button type="button" data-kdn-bare className="kpa-btn" disabled={busy} onClick={() => fileRef.current?.click()}>{busy ? <Loader2 size={15} className="spin" /> : <Upload size={15} />} 엑셀 올리기</button>
        <input ref={fileRef} type="file" accept=".xlsx,.xls" multiple hidden onChange={e => { const f = Array.from(e.target.files || []); e.target.value = ""; upload(f); }} /></div>
    </div>
    <p className="kpa-tt-note">홈페이지 반 설정(선생님 계정의 담당 과목·반)이 있으면 그 선생님이 먼저 들어가요. 바꾸려면 <b>과목별</b>로 과목 전체를, <b>학생별</b>로 학생 한 명씩 적으면 돼요. 인쇄할 때 같은 교사는 한 부, 다른 교사는 교사마다 따로 나와요.</p>
    <datalist id="kpa-tt-names">{known.map(n => <option key={n} value={n} />)}</datalist>
    {mode === "subject" ? (() => {
      // 과목별: 왼쪽 과목 목록(상태 표시) → 오른쪽에서 ① 과목 전체 담당 교사 ② 필요하면 학생마다 다르게 → 다음 과목
      const stat = x => { const g = summary(x); const named = g.filter(t => t.teacher); if (g.length === 1 && g[0].teacher) return { kind: "ok", text: g[0].teacher }; if (named.length > 1 || (named.length && g.length > 1)) return { kind: "mix", text: `${g.length}명으로 나뉨` }; return { kind: "none", text: "아직 없음" }; };
      const doneN = subjects.filter(x => stat(x).kind !== "none").length;
      const cur = subjects.includes(openSub) ? openSub : (subjects.find(x => stat(x).kind === "none") || subjects[0]);
      const ci = subjects.indexOf(cur);
      const list = takersOf(cur); const st = subjectTeacher(data, cur); const g = summary(cur); const inh = !st && g.length === 1 ? g[0].teacher : ""; const own = teacherOfMap(data, cur);
      const go = i => { const x = subjects[(i + subjects.length) % subjects.length]; setOpenSub(x); setPicked(new Set()); };
      return <div className="kpa-tw2">
        <div className="kpa-tw2-prog"><b>담당 교사 정한 과목 {doneN} / {subjects.length}</b><span className="bar" role="progressbar" aria-valuemin={0} aria-valuemax={subjects.length} aria-valuenow={doneN} aria-label="담당 교사 정한 과목"><i style={{ width: `${subjects.length ? Math.round(doneN / subjects.length * 100) : 0}%` }} /></span></div>
        <div className="kpa-tw2-body">
          <ul className="kpa-tw2-list" role="listbox" aria-label="과목">{subjects.map(x => { const t = stat(x); return <li key={x}><button type="button" data-kdn-bare role="option" aria-selected={x === cur} className={x === cur ? "on" : ""} onClick={() => { setOpenSub(x); setPicked(new Set()); }}>
            <span className={`ic ${t.kind}`} aria-hidden="true">{t.kind === "ok" ? <Check size={13} strokeWidth={3} /> : t.kind === "mix" ? <Users size={12} strokeWidth={2.4} /> : null}</span>
            <span className="tx"><b>{x}</b><small>{takersOf(x).length}명 · {t.text}</small></span></button></li>; })}</ul>
          <div className="kpa-tw2-panel">
            <div className="hd"><b>{cur}</b><span>{list.length}명</span><span className="nav"><button type="button" data-kdn-bare className="kpa-btn" onClick={() => go(ci - 1)} aria-label="이전 과목"><ArrowLeft size={15} /> 이전</button><button type="button" data-kdn-bare className="kpa-btn" onClick={() => go(ci + 1)} aria-label="다음 과목">다음 과목 <ArrowRight size={15} /></button></span></div>
            <div className="st"><i>1</i><div><b>과목 전체 담당 교사</b><small>대부분 한 선생님이면 여기서 한 번에 정해요</small></div></div>
            <div className="pick1"><TeacherPicker value={st} names={known} placeholder={inh || (g.length > 1 ? "학생마다 다름" : "선생님 고르기")} inherited={!!inh} label={`${cur} 과목 전체 담당교사`} onPick={name => setSubjectTeacher(cur, name)} /></div>
            <div className="st"><i>2</i><div><b>학생마다 다르면</b><small>다른 선생님 학생만 골라 바꿔요 · 지금 {g.map(t => `${t.teacher || "없음"} ${t.sids.length}`).join(" · ")}</small></div></div>
            <ul className="kpa-tw2-stu">{list.map(sid => <li key={sid}><span className="nm">{label(sid)}</span><TeacherPicker value={own[sid] || ""} names={known} placeholder={teacherFor(data, cur, sid) || "선생님 고르기"} inherited={!own[sid] && !!teacherFor(data, cur, sid)} label={`${label(sid)} ${cur} 담당교사`} onPick={name => setOne(cur, sid, name)} /></li>)}</ul>
          </div>
        </div>
      </div>; })()
    : <div className="kpa-tw"><table className="kpa-tt-table is-fit is-grp"><thead><tr><th>과목명</th><th>담당교사</th><th>학생</th><th className="src">어디서 왔나</th></tr></thead>
      {/* 과목마다 선생님별로 한 줄: 담당교사를 바꾸면 그 줄 학생이 모두 바뀌어요. 한 학생만 바꿀 때는 '과목별로 정하기' */}
      <tbody>{subjects.flatMap(x => { const gs = groupByTeacher(data, x, takersOf(x)); const n = takersOf(x).length; return gs.map((gr, i) => <tr key={`${x}|${gr.teacher}`} className={i === 0 ? "first" : ""}>
        {i === 0 && <td className="l subj" rowSpan={gs.length}><b>{x}</b><small>{n}명{gs.length > 1 ? ` · 선생님 ${gs.length}명` : ""}</small></td>}
        <td><TeacherPicker value={gr.teacher} names={known} placeholder="선생님 고르기" label={`${x} ${gr.sids.length}명 담당교사`} onPick={name => setGroup(x, gr.sids, name)} /></td>
        <td className="l"><div className="kpa-stus">{gr.sids.map(sid => <TeacherPicker key={sid} chip={label(sid)} value={teacherFor(data, x, sid)} names={known} label={`${label(sid)} ${x} 담당교사 바꾸기`} onPick={name => setOne(x, sid, name)} />)}</div></td>
        <td className="src">{[...new Set(gr.sids.map(sid => teacherSource(data, x, sid)).filter(Boolean))].join(" · ") || "–"}</td></tr>); })}</tbody></table></div>}
  </section>;
}
// 교사 고르기: 이름 목록에서 고르거나 찾아 쓰기(새 이름도 바로). 표 안에서도 잘리지 않게 화면 기준으로 띄워요.
function TeacherPicker({ value = "", names = [], placeholder = "선생님 고르기", inherited = false, label = "담당 교사", onPick, chip = null }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [pos, setPos] = useState(null);
  const btn = useRef(null); const pop = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    // 화면 기준 위치: 열 때와 스크롤·크기 바뀔 때 다시 맞춰요(스크롤해도 닫히지 않게)
    const place = () => { const el = btn.current; if (!el) return; const r = el.getBoundingClientRect(); const below = window.innerHeight - r.bottom > 300; setPos({ left: Math.max(8, Math.min(r.left, window.innerWidth - Math.max(r.width, 260) - 8)), top: below ? r.bottom + 6 : undefined, bottom: below ? undefined : window.innerHeight - r.top + 6, width: Math.max(r.width, 260) }); };
    place();
    const close = e => { if (!pop.current?.contains(e.target) && !btn.current?.contains(e.target)) setOpen(false); };
    const key = e => { if (e.key === "Escape") { setOpen(false); btn.current?.focus(); } };
    document.addEventListener("mousedown", close); document.addEventListener("keydown", key); window.addEventListener("scroll", place, true); window.addEventListener("resize", place);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", key); window.removeEventListener("scroll", place, true); window.removeEventListener("resize", place); };
  }, [open]);
  const t = q.trim();
  const list = names.filter(n => !t || n.includes(t));
  const pick = n => { onPick(n); setOpen(false); setQ(""); btn.current?.focus(); };
  return <div className={`kpa-tp${chip ? " is-chip" : ""}`}>
    {chip ? <button ref={btn} type="button" data-kdn-bare className={`kpa-tp-chip${open ? " on" : ""}`} aria-haspopup="listbox" aria-expanded={open} aria-label={label} title="눌러서 이 학생만 다른 선생님으로" onClick={() => setOpen(v => !v)}>{chip}</button>
    : <button ref={btn} type="button" data-kdn-bare className={`kpa-tp-btn${value ? " has" : ""}${open ? " on" : ""}`} aria-haspopup="listbox" aria-expanded={open} aria-label={label} onClick={() => setOpen(v => !v)}>
      <span>{value || <i className={inherited ? "inh" : ""}>{placeholder}{inherited ? " · 기본값" : ""}</i>}</span><ChevronDown size={16} aria-hidden="true" /></button>}
    {open && pos && createPortal(<div ref={pop} className="kpa-tp-pop" style={{ left: pos.left, top: pos.top, bottom: pos.bottom, width: pos.width }}>
      <input ref={el => { if (el && !el.dataset.f) { el.dataset.f = "1"; el.focus({ preventScroll: true }); } }} value={q} onChange={e => setQ(e.target.value)} placeholder="이름 찾기 · 새 이름 쓰기" aria-label="선생님 이름 찾기"
        onKeyDown={e => { if (e.key === "Escape") { setOpen(false); btn.current?.focus(); } else if (e.key === "Enter" && !e.nativeEvent.isComposing) { e.preventDefault(); if (t) pick(names.includes(t) ? t : (list[0] || t)); else setOpen(false); } }} />
      <ul role="listbox" aria-label="선생님">{list.map(n => <li key={n}><button type="button" data-kdn-bare role="option" aria-selected={n === value} className={n === value ? "on" : ""} onClick={() => pick(n)}><span>{n}</span>{n === value && <Check size={15} />}</button></li>)}
        {!list.length && !t && <li className="none">아직 적은 이름이 없어요. 위에 이름을 써 주세요.</li>}</ul>
      {t && !names.includes(t) && <button type="button" data-kdn-bare className="kpa-tp-new" onClick={() => pick(t)}><Plus size={15} /> ‘{t}’ 선생님으로 적기</button>}
      {value && <button type="button" data-kdn-bare className="kpa-tp-clear" onClick={() => pick("")}><X size={14} /> 직접 적은 이름 지우기</button>}
    </div>, document.body)}
  </div>;
}
const shuffled = a => { const b = a.slice(); for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };
// 학기 기간: 1학기 3월 초~6월 말, 2학기 8월 개학~12월
// 학기 기간: 홈페이지 학사일정(개학·입학식·시업식 ~ 방학식·종업식)을 먼저 쓰고, 없으면 1학기 3/1~6/30, 2학기 8/1~12/31
const semRange = (year, sem, cal) => {
  const ev = (cal?.events || []).filter(e => e?.date && e.label);
  const find = (re, lo, hi) => ev.filter(e => re.test(e.label) && e.date >= lo && e.date <= hi).map(e => e.date).sort();
  if (String(sem) === "1") {
    const s = find(/입학식|시업식|개학/, `${year}-02-15`, `${year}-03-31`)[0]; const e = find(/방학식/, `${year}-06-15`, `${year}-08-15`)[0];
    return [s || `${year}-03-01`, e || `${year}-06-30`, !!s];
  }
  const s = find(/개학/, `${year}-07-15`, `${year}-09-15`)[0]; const e = find(/방학식|종업식/, `${year}-12-01`, `${year + 1}-02-28`)[0];
  return [s || `${year}-08-01`, e || `${year}-12-31`, !!s];
};
// 같은 과목이 다른 표기(예: 미적분I / 미적분Ⅰ)로 따로 저장돼 있어도 한 과목으로 모아 읽고, 쓸 때는 한 이름으로 합쳐요
// 홈페이지 반 설정(선생님 계정의 담당 과목·반/분반)에서 찾은 담당 교사: "과목|학번" → 이름. 부모 화면이 그릴 때마다 채워요.
let SITE_TEACHERS = new Map();
const siteKey = (subject, sid) => `${normSubjectKey(subject)}|${sid}`;
const normSubjectKey = s => String(s || "").replace(/\s+/g, "").replace(/Ⅰ/g, "1").replace(/Ⅱ/g, "2").replace(/Ⅲ/g, "3").replace(/(?<=[가-힣])III(?![A-Za-z])/g, "3").replace(/(?<=[가-힣])II(?![A-Za-z])/g, "2").replace(/(?<=[가-힣])I(?![A-Za-z])/g, "1").replace(/[·.()]/g, "");
function buildSiteTeachers(accounts, siteDb, grade, sem) {
  const map = new Map(); const semester = String(sem) === "1" ? "sem1" : "sem2"; const scope = `${grade}-${semester}`;
  const roster = siteDb?.roster?.[scope] || {}; const enrollments = siteDb?.enrollments?.[scope] || {};
  (accounts?.teacher || []).forEach(t => (t?.assignments || []).filter(a => a?.subject && String(a.grade || grade) === String(grade) && String(a.semester || semester) === semester).forEach(a => {
    try { booksForAssignment(a, { roster, enrollments, grade, semester }).forEach(book => book.students.forEach(st => { const k = siteKey(book.subject, st.sid); const prev = map.get(k); const name = t.name || t.id; map.set(k, prev && prev !== name ? `${prev}·${name}` : name); })); } catch { /* 반 설정이 없으면 건너뛰어요 */ }
  }));
  return map;
}
// 그 과목을 맡은 모든 선생님(홈페이지 계정의 담당 과목 · 이 학년 · 이 학기): 대상 학생이 없는 반 선생님도 들어가요
function subjectTeacherNames(accounts, grade, sem, subject) {
  const semester = String(sem) === "1" ? "sem1" : "sem2";
  return [...new Set((accounts?.teacher || []).filter(t => (t?.assignments || []).some(a => a?.subject && sameSubject(a.subject, subject) && String(a.grade || grade) === String(grade) && String(a.semester || semester) === semester)).map(t => String(t.name || t.id || "").trim()).filter(Boolean))].sort((x, y) => x.localeCompare(y, "ko"));
}
const siteTeacher = (subject, sid) => SITE_TEACHERS.get(siteKey(subject, sid)) || "";
// 학생마다 담당 교사: 학생별로 적은 이름 → 과목별 담당교사 → 홈페이지 반 설정 → 나이스 파일의 담당 교사
const setTeacherOf = (v, subject, sid, name) => { const tm = { ...(v.teacherOf || {}) }; const m = { ...(tm[subject] || {}) }; if (name.trim()) m[sid] = name.trim(); else delete m[sid]; tm[subject] = m; return { ...v, teacherOf: tm }; };
const teacherOfMap = (data, subject) => Object.entries(data.teacherOf || {}).filter(([k]) => sameSubject(k, subject)).reduce((a, [, m]) => ({ ...a, ...(m || {}) }), {});
const fileTeacher = (data, subject, sid) => ((data.students?.[sid]?.subjects || []).find(r => sameSubject(r.subject, subject)) || {}).teacher || "";
const subjectTeacher = (data, subject) => Object.entries(data.teachers || {}).find(([k]) => sameSubject(k, subject))?.[1] || "";
const teacherFor = (data, subject, sid) => String(teacherOfMap(data, subject)[sid] || subjectTeacher(data, subject) || siteTeacher(subject, sid) || fileTeacher(data, subject, sid) || "").trim();
const teacherSource = (data, subject, sid) => teacherOfMap(data, subject)[sid] ? "학생별로 적음" : subjectTeacher(data, subject) ? "과목별 담당교사" : siteTeacher(subject, sid) ? "홈페이지 반 설정" : fileTeacher(data, subject, sid) ? "나이스 파일" : "";
// 교사별로 묶기: 같은 교사면 한 묶음(한 출석부), 다르면 교사마다 따로
// 고를 수 있는 선생님 이름: 학생별·과목별로 적은 이름 + 홈페이지 반 설정 + 나이스 파일
const knownTeachers = (data, sids) => [...new Set([...assignedTeachers(data, sameSubject), ...[...SITE_TEACHERS.values()].flatMap(v => v.split("·")), ...sids.flatMap(sid => (data.students[sid]?.subjects || []).map(r => r.teacher))].map(x => String(x || "").trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, "ko"));
const withSubjectTeacher = (v, subject, name) => { const t = { ...(v.teachers || {}) }; Object.keys(t).filter(k => sameSubject(k, subject)).forEach(k => { delete t[k]; }); if (String(name || "").trim()) t[subject] = String(name).trim(); return { ...v, teachers: t }; };
const groupByTeacher = (data, subject, sidList) => { const g = new Map(); sidList.forEach(sid => { const t = teacherFor(data, subject, sid); if (!g.has(t)) g.set(t, []); g.get(t).push(sid); }); return [...g.entries()].map(([teacher, list]) => ({ teacher, sids: list })).sort((a, b) => (a.teacher ? 0 : 1) - (b.teacher ? 0 : 1) || a.teacher.localeCompare(b.teacher, "ko")); };
// 인쇄할 출석부 묶음: 교사마다 그 교사 학생이 들은 차시만
const teacherBooks = ({ data, subject, sessions, sids: list, base }) => groupByTeacher(data, subject, list).map(g => { const ss = sessions.filter(s => g.sids.some(x => s.attend?.[x])); return { ...base, subject, teacher: g.teacher, sessions: ss, takers: g.sids.filter(x => ss.some(s => s.attend?.[x])) }; }).filter(b => b.takers.length);
const subjKeys = (sessions, subject) => Object.keys(sessions || {}).filter(k => sameSubject(k, subject));
const subjSessions = (sessions, subject) => subjKeys(sessions, subject).flatMap(k => sessions[k] || []).sort((a, b) => String(a.date).localeCompare(String(b.date)));
const withSubjSessions = (v, subject, fn) => { const ss = { ...(v.sessions || {}) }; const cur = subjSessions(ss, subject); subjKeys(ss, subject).forEach(k => { delete ss[k]; }); ss[subject] = fn(cur); return { ...v, sessions: ss }; };
const shortSubj = s => String(s || "").replace(/\s+/g, "").slice(0, 3);
// 날짜별 과목 칩을 달마다 월~금 칸에 보여 줘요. 새로 넣을(new) 칩은 눌러서 뺄 수 있어요.
function PlanCalendar({ items, from, to, off, absent, onRemove }) {
  const [showAll, setShowAll] = useState(false);
  const byDate = {}; items.forEach(it => { (byDate[it.date] = byDate[it.date] || []).push(it); });
  const dates = Object.keys(byDate).sort();
  const start = [from, dates[0]].filter(Boolean).sort()[0]; const end = [to, dates[dates.length - 1]].filter(Boolean).sort().pop();
  if (!start || !end) return null;
  const months = []; for (let d = new Date(dateOf(start).getFullYear(), dateOf(start).getMonth(), 1); isoOf(d) <= end; d = new Date(d.getFullYear(), d.getMonth() + 1, 1)) months.push(new Date(d));
  const recorded = new Set(dates.map(d => d.slice(0, 7)));
  const filterable = recorded.size > 0 && recorded.size < months.length;
  const visible = showAll || !filterable ? months : months.filter(m => recorded.has(isoOf(m).slice(0, 7)));
  return <>
    {filterable && <div className="kpa-calendar-scope">
      <button type="button" className="kpa-book-toggle" data-kdn-bare aria-pressed={showAll} onClick={()=>setShowAll(v=>!v)}>
        <CalendarDays size={15} /> {showAll ? "기록 있는 달만 보기" : "빈 달도 보기"}
      </button>
    </div>}
    <div className="kpa-pcal">{visible.map(m => { const cells = []; const first = new Date(m); const lead = (first.getDay() + 6) % 7; for (let i = 0; i < Math.min(lead, 5); i++) cells.push(null);
    for (let d = new Date(m); d.getMonth() === m.getMonth(); d.setDate(d.getDate() + 1)) { const w = d.getDay(); if (w !== 0 && w !== 6) cells.push(isoOf(d)); }
    const n = items.filter(it => it.date.startsWith(isoOf(m).slice(0, 7))).length;
    return <div key={isoOf(m)} className="mo"><div className="mh"><b>{m.getMonth() + 1}월</b>{n > 0 && <small>{n}시간</small>}</div>
      <div className="g">{["월", "화", "수", "목", "금"].map(w => <span key={w} className="wd">{w}</span>)}
        {cells.map((iso, i) => { if (!iso) return <span key={`e${i}`} />; const out = iso < from || iso > to; const list = byDate[iso] || [];
          return <div key={iso} className={`c${off.has(iso) ? " off" : ""}${absent(iso) ? " abs" : ""}${out ? " out" : ""}`}><i>{dateOf(iso).getDate()}</i>
            {list.map((it, k) => <button key={k} type="button" data-kdn-bare className={`chip ${it.kind}`} title={`${it.subject} · ${it.method}${it.kind === "new" ? " (눌러서 빼기)" : " (저장됨)"}`} disabled={it.kind !== "new" || !onRemove} onClick={() => onRemove?.(it)}>{shortSubj(it.subject)}</button>)}</div>; })}</div></div>; })}</div>
  </>;
}
function EqV({ l, v, sub, tone = "" }) { return <span className={`v ${tone}`}><small>{l}</small><b>{v}</b>{sub && <small className="sub">{sub}</small>}</span>; }
// 학생별·과목별 출석부에서 날짜 범위와 배정 방식을 같은 순서로 제시한다.
function FillSettings({ opt, onChange, from, to, min, max, startTitle, children }) {
  return <div className="kpa-fill-fields" data-student={!!children}>
    <div className="kpa-fill-period" role="group" aria-label="지도 기간">
      <span>지도 기간</span>
      <div>
        <input aria-label="지도 시작일" type="date" min={min} max={max} value={from} onChange={e => onChange({ from: e.target.value })} title={startTitle} />
        <span aria-hidden="true">~</span>
        <input aria-label="지도 종료일" type="date" min={min} max={max} value={to} onChange={e => onChange({ to: e.target.value })} />
        <button type="button" data-kdn-bare onClick={() => onChange({ from: "", to: "" })} title="이번 학기 기간으로 되돌리기">학기 전체</button>
      </div>
    </div>
    <label><span>날짜 배분</span><select value={opt.mode} onChange={e => onChange({ mode: e.target.value })}>
      <option value="spread">기간에 고르게</option><option value="order">앞 날짜부터</option><option value="random">무작위</option>
    </select></label>
    {children}
    <label><span>지도 방법</span><select value={opt.method} onChange={e => onChange({ method: e.target.value })}><MethodOptions alt cur={opt.method} /></select></label>
  </div>;
}
// 접어도 입력한 기간과 배정 방법을 그대로 유지하고, 둘러보기에서는 기존 입력 칸을 보여 준다.
function useBookSettings(foldSettings, label, from, to, method) {
  const [open, setOpen] = useState(false);
  const id = React.useId();
  const toggle = foldSettings && <button type="button" data-kdn-bare className="kpa-book-toggle"
    aria-expanded={open} aria-controls={id} onClick={()=>setOpen(v=>!v)}>
    <span className="kpa-range">{md(from)} – {md(to)} · {method}</span>
    {label} <ChevronDown size={15} />
  </button>;
  return { toggle, panel: { id, className: "kpa-book-fields", hidden: foldSettings && !open } };
}
function StudentBook({ foldSettings, ui = {}, setUi = () => {}, data, save, sids, ids, label, nameOf, info, focus, setFocus, flt, setFlt, subjects, days, off, today, year, sem, showToast, linkRate, academicCalendar, acadOf = () => null, hasAcad = false }) {
  const sid = focus;
  const panel = useProgressPanel();
  const keyOfSubj = s => subjects.find(x => sameSubject(x, s)) || s;
  const maxFor = (key, row) => Number(data.maxHours?.[key]) || creditOf(row) * 3;
  const range = semRange(year, sem, academicCalendar); const [rFrom, rTo] = range;
  const [opt, setOpt] = useState(() => ({ mode: "spread", method: "보충과제", from: "", to: "", target: "cap", overlap: "allow", ...(ui.sopt2 || {}) }));
  useEffect(() => { setUi({ sopt2: opt }); }, [opt]); // eslint-disable-line react-hooks/exhaustive-deps
  const setO = patch => { setOpt(o => ({ ...o, ...patch })); setPlan(null); };
  const from = opt.from || rFrom; const to = [opt.to || rTo, today].sort()[0];
  const settings = useBookSettings(foldSettings, "채우기 설정", from, to, opt.method);
  const [plan, setPlan] = useState(null);
  const [picked, setPicked] = useState(null);
  const [undo, setUndo] = useState([]); // 저장·지우기 전 이 학생의 예방지도 상태(되돌리기용)
  const [view, setView] = useState("table");
  const [exKey, setExKey] = useState("");
  const [openKey, setOpenKey] = useState("");
  useEffect(() => { setPicked(null); setPlan(null); setUndo([]); }, [sid, sem]);
  const rows = (info[sid]?.list || []).map(({ row, st }) => { const key = keyOfSubj(row.subject); const max = maxFor(key, row); const prog = progFor(data.programs?.[sid], row.subject, max); const got = sessionHours(subjSessions(data.sessions, key), sid).total; const saved = subjSessions(data.sessions, key).filter(s => s.attend?.[sid]);
    const cap = Math.floor((max * linkRate) / 100); const goal = opt.target === "max" ? max : cap;
    return { key, row, st, max, cap, goal, prog, got, room: Math.max(minOne(st, got), goal - prog - got), saved }; });
  const defPick = () => new Set(rows.filter(r => r.room > 0 && needsBook(r.st)).map(r => r.key));
  const pick = picked || defPick();
  const setPick = fn => { setPicked(fn(new Set(pick))); setPlan(null); };
  const absentOn = iso => absenceEffect(data.absences?.[sid]?.[iso]).whole;
  const p = data.programs?.[sid];
  const totalRoom = rows.filter(r => pick.has(r.key)).reduce((a, r) => a + r.room, 0);
  const planBy = key => (plan?.items || []).filter(it => it.key === key).length;
  const activeStudent = useRef(sid);
  activeStudent.current = sid;
  const makePlan = () => {
    const chosen = rows.filter(r => pick.has(r.key) && r.room > 0);
    if (!chosen.length) { showToast("채울 과목이 없어요. 과목을 고르거나 채울 시수 기준을 확인해 주세요.", "error"); return; }
    if (from > to) { showToast("기간을 확인해 주세요. 오늘 이후 날짜는 쓰지 않아요.", "error"); return; }
    // 우선순위: 나이스 출결 파일 기간(결석을 아는 날) → 기준일 이후 오늘까지 → 그 밖의 학기 날짜
    const grp = d => (data.attFrom && data.baseDate && d >= data.attFrom && d <= data.baseDate ? 0 : data.baseDate && d > data.baseDate ? 1 : 2);
    const base = schoolDays(from, to, off).filter(d => !absentOn(d));
    const order = opt.mode === "random" ? shuffled(base) : base;
    const pool = order.map((d, i) => ({ d, g: grp(d), i }));
    if (!pool.length) { showToast("고를 수 있는 등교일이 없어요. 기간을 넓혀 주세요.", "error"); return; }
    const methods = opt.method === "번갈아" ? ["보충과제", "온라인 콘텐츠"] : [opt.method];
    const load = {}; rows.forEach(r => r.saved.forEach(s => { load[s.date] = (load[s.date] || 0) + 1; }));
    const items = []; const short = [];
    chosen.forEach(({ key, row, room, saved }, ci) => {
      const mine = new Set(saved.map(s => s.date)); let mi = saved.length, got = 0;
      for (let k = 0; k < room; k++) {
        // 기간에 고르게: 과목마다 조금씩 엇갈린 목표 위치에서 가장 가까운 날(같은 날 겹침이 적은 날 먼저)
        const tgt = opt.mode === "spread" ? Math.floor(((k + (ci + 0.5) / chosen.length) * pool.length) / room) : 0;
        const dist = y => (opt.mode === "spread" ? Math.abs(y.i - tgt) : y.i);
        const x = pool.filter(y => !mine.has(y.d) && (opt.overlap === "allow" || !load[y.d])).sort((a, b) => (load[a.d] || 0) - (load[b.d] || 0) || dist(a) - dist(b))[0];
        if (!x) break; mine.add(x.d); load[x.d] = (load[x.d] || 0) + 1; got++;
        items.push({ key, subject: row.subject, date: x.d, method: methods[mi % methods.length], kind: "new" }); mi++;
      }
      if (got < room) short.push(`${row.subject} ${room - got}시수`);
    });
    setPlan({ items, short });
  };
  const applyPlan = async () => {
    const items = plan?.items || [];
    if (!items.length) return;
    const requested = items.map(item => {
      const row = rows.find(r => r.key === item.key);
      return { ...item, sid, required: needsBook(row?.st), defaultMax: creditOf(row?.row) * 3 };
    });
    let changes;
    const ok = await save(v => {
      const result = addPlannedSessions(v, requested, { off, allowOverlap: opt.overlap !== "deny", full: opt.target === "max" });
      changes = result.changes;
      return result.value;
    });
    if (!ok || activeStudent.current !== sid) return;
    if (changes.length) setUndo(u => [...u, { what: `${changes.length}시간 저장`, changes }]);
    const skipped = items.length - changes.length;
    showToast(`${changes.length}시간 저장${skipped ? ` · 중복·결석·한도 등으로 ${skipped}시간 제외` : ""}`, skipped ? "info" : "success");
    setPlan(null);
  };
  const restore = async () => {
    const last = undo.at(-1);
    if (!last || last.changes.some(c => c.sid !== sid)) return;
    const ok = await save(v => undoParticipation(v, last.changes));
    if (!ok || activeStudent.current !== sid) return;
    setUndo(u => u.filter(entry => entry !== last));
    setPlan(null);
    showToast(`${last.what} 작업을 되돌렸습니다.`, "success");
  };
  const clearShown = async (key, what) => {
    let changes;
    const ok = await save(v => {
      const result = clearParticipation(v, data, sid, key);
      changes = result.changes;
      return result.value;
    });
    if (!ok || activeStudent.current !== sid) return;
    if (changes.length) setUndo(u => [...u, { what, changes }]);
    setPlan(null);
    showToast(`확인한 참여 기록 ${changes.length}건을 지웠습니다.`, changes.length ? "success" : "info");
  };
  const clear = key => {
    if (window.confirm(`${label(sid)} 학생의 ${key} 예방지도를 지울까요?`)) return clearShown(key, `${key} 지우기`);
  };
  const resetMine = () => {
    const n = rows.reduce((a, r) => a + r.saved.length, 0);
    if (!n) { showToast("지울 예방지도가 없어요.", "error"); return; }
    if (window.confirm(`${label(sid)} 학생의 예방지도 ${n}개를 모든 과목에서 지울까요?\n(바로 아래 '되돌리기'로 되살릴 수 있어요)`)) return clearShown(null, "이 학생 초기화");
  };
  const printMine = () => {
    const keys = rows.filter(r => r.saved.length).map(r => r.key);
    if (!keys.length) { showToast("인쇄할 출석부가 없어요. 먼저 채워서 저장해 주세요.", "error"); return; }
    // 학생별 출석부: 이 학생이 들은 차시만, 이 학생 한 명만(같은 날 다른 학생이 함께 들어도 넣지 않아요)
    printBooks(keys.map(key => { const sessions = subjSessions(data.sessions, key).filter(s => s.attend?.[sid]); const row = rows.find(r => r.key === key).row;
      return { year, sem, subject: key, teacher: teacherFor(data, key, sid), sessions, takers: [sid], nameOf, data, credit: creditOf(row) }; }), `${label(sid)} 예방지도 출석부`);
  };
  const savedItems = rows.flatMap(r => r.saved.map(s => ({ key: r.key, subject: r.row.subject, date: s.date, method: s.method, kind: "saved" })));
  const removeItem = it => setPlan(pl => ({ ...pl, items: pl.items.filter(x => x !== it) }));
  const nPlan = plan?.items.length || 0;
  const ex = rows.find(r => r.key === exKey) || rows.find(r => pick.has(r.key)) || rows[0];
  const selectedCount = rows.filter(r => pick.has(r.key) && r.room > 0).length;
  const floorApplied = ex && ex.goal - ex.prog - ex.got < ex.room;
  const roomNote = !floorApplied ? "기록한 시수를 제외한 나머지"
    : ex.room ? "미도달 과목은 출석부에 최소 1시수가 필요합니다." : "이미 목표 시수를 채웠습니다.";
  return <div className="kpa-split kpa-book-split" data-folded={panel.folded && !!info[sid]}>
    <aside className="kpa-side" id={panel.id}>
      <div className="kpa-progress-title"><SectionMark icon={User} tone="teal"/>학생별 이수 현황</div>
      <FilterSelect flt={flt} setFlt={setFlt} subjects={subjects} info={info} ids={sids} /><StudentList ids={ids} info={info} label={label} focus={focus} setFocus={setFocus} /></aside>
    {sid && info[sid] ? <section className="kpa-detail kpa-sb">
      <header><b>{label(sid)}</b><em className="tag">교수부 인정 {p ? `공통 ${p.general}시간${Object.keys(p.subj || {}).length ? ` · ${Object.entries(p.subj).map(([k, h]) => `${k} ${h}시간`).join(", ")}` : ""}` : "없음"}</em>
        <span className="acts"><button type="button" data-kdn-bare className="kpa-btn report" onClick={() => printStudentReport({ who: label(sid), sid, year, sem, rows, p, linkRate, baseDate: registrationDate(data.students[sid]) })}><Download size={15} /> 현황 보고서 PDF</button><button type="button" data-kdn-bare className="kpa-btn" onClick={printMine}><Printer size={15} /> 출석부 인쇄·PDF</button>{panel.toggle}</span></header>

      <div className="kpa-tbin kpa-fill" role="group" aria-label="채우기 설정">
        <details className="kpa-formula2">
          <summary>
            <b><Wand2 size={16} aria-hidden="true" /> 자동 채우기</b>
            <span className="kpa-fill-total" aria-live="polite">{selectedCount}과목 · 목표 {totalRoom}시수</span>
            <span className="kpa-fill-toggle">계산 방법 <ChevronDown size={16} aria-hidden="true" /></span>
          </summary>
          <div className="kpa-eq">
            <div className="exsel"><span>과목</span><select aria-label="시수 계산 과목" value={ex?.key || ""} onChange={e => setExKey(e.target.value)}>{rows.map(r => <option key={r.key} value={r.key}>{r.row.subject}</option>)}</select>{ex && <small>{creditOf(ex.row)}학점</small>}</div>
            {ex && <ol>
              <li><i>1</i><div className="tt"><b>최대 인정</b><small>인정 비율 적용 후 소수점 버림</small></div>
                <div className="eq"><EqV l="추가학습 시수" v={ex.max} sub="학점 × 3" /><em>×</em><EqV l="인정 비율" v={`${linkRate}%`} /><em>=</em><EqV l="최대 인정" v={ex.cap} tone="k" /></div></li>
              <li><i>2</i><div className="tt"><b>채울 시수</b><small>{roomNote}</small></div>
                <div className="eq"><EqV l={opt.target === "max" ? "추가학습 시수" : "최대 인정"} v={ex.goal} tone="k" /><em>−</em><EqV l="교수부 프로그램" v={ex.prog} tone="s1" /><em>−</em><EqV l="기록한 예방지도" v={ex.got} tone="s2" /><em>{floorApplied ? "→" : "="}</em><EqV l="채울 시수" v={ex.room} tone="s3" /></div></li>
              <li><i>3</i><div className="tt"><b>미도달 시 추가학습 참여</b><small>추가학습 {ex.max}시수 운영 기준</small></div>
                <div className="eq"><EqV l="이수 기준 참여(2/3)" v={Math.ceil((ex.max * 2) / 3)} /><em>−</em><EqV l="미리 인정" v={Math.min(ex.cap, ex.prog + ex.got)} sub={`최대 ${ex.cap}${ex.prog + ex.got > ex.cap ? ` · ${ex.prog + ex.got - ex.cap} 초과` : ""}`} tone="k" /><em>=</em><EqV l="추가학습 참여" v={Math.max(0, Math.ceil((ex.max * 2) / 3) - Math.min(ex.cap, ex.prog + ex.got))} tone="o" /></div></li>
            </ol>}
          </div>
        </details>

        {settings.toggle}
        <div {...settings.panel}>
          <FillSettings opt={opt} onChange={setO} from={from} to={to} min={rFrom} max={[rTo, today].sort()[0]}
            startTitle={range[2] ? `학사일정 개학일 ${md(rFrom)}` : "학사일정에 개학일이 없어 기본값을 써요"}>
            <label><span>같은 날</span><select value={opt.overlap} onChange={e => setO({ overlap: e.target.value })}><option value="allow">여러 과목 가능</option><option value="deny">하루 1과목만</option></select></label>
            <label><span>채울 시수</span><select value={opt.target} onChange={e => { setO({ target: e.target.value }); setPicked(null); }}><option value="cap">최대 인정 {linkRate}%까지</option><option value="max">추가학습 시수 전체</option></select></label>
          </FillSettings>
          {opt.target === "max" && <small className="warn">전체를 채워도 추가학습 시수의 {linkRate}%까지만 인정됩니다.</small>}
        </div>
      </div>

      <div className="kpa-bar2">
        <div className="kpa-utabs" role="tablist" aria-label="학생별 출석부 보기">{[["table", "과목 표", Table2, ""], ["cal", "달력", CalendarDays, nPlan ? `+${nPlan}` : savedItems.length ? `${savedItems.length}` : ""]].map(([k, l, Ic, n]) => <button key={k} type="button" role="tab" data-kdn-bare aria-selected={view === k} className={view === k ? "on" : ""} onClick={() => setView(k)}><Ic size={18} /><span>{l}</span>{n && <em>{n}</em>}</button>)}</div>
        <span className="acts">
          <button type="button" data-kdn-bare className="kpa-btn preview" aria-disabled={!totalRoom || undefined} onClick={() => { if (!totalRoom) { showToast(opt.target === "cap" ? "고른 과목에 더 채울 시수가 없어요. 표에서 과목을 체크하거나 '채울 시수'를 '추가학습 시수 전체'로 바꿔 보세요." : "고른 과목에 더 채울 시수가 없어요. 표에서 과목을 체크해 주세요.", "error"); return; } makePlan(); setView("cal"); }}><Wand2 size={15} /> {plan ? "다시 배정" : "미리보기"}</button>
          <button type="button" data-kdn-bare className="kpa-btn pri" aria-disabled={!nPlan || undefined} onClick={() => { if (nPlan) { applyPlan(); return; } if (!totalRoom) { showToast("저장할 날짜가 없어요. 표에서 과목을 체크해 주세요.", "error"); return; } makePlan(); setView("cal"); showToast("먼저 미리보기를 만들었어요. 달력에서 날짜를 확인하고 '저장하기'를 한 번 더 눌러 주세요.", "success"); }}><Check size={15} /> {nPlan ? `${nPlan}시수 저장하기` : "저장하기"}</button>
          <button type="button" data-kdn-bare className="kpa-btn" aria-disabled={!undo.length || undefined} onClick={() => (undo.length ? restore() : showToast("되돌릴 작업이 없어요. 저장하거나 지운 뒤에 쓸 수 있어요.", "error"))} title={undo.length ? `마지막 작업(${undo[undo.length - 1].what}) 되돌리기` : "되돌릴 작업이 없어요"}><RotateCcw size={15} /> 되돌리기</button>
          {plan && <button type="button" data-kdn-bare className="kpa-x" onClick={() => setPlan(null)}><X size={13} /> 미리보기 취소</button>}
          <MoreMenu items={[{ text: "이 학생 초기화", icon: <Trash2 size={15} aria-hidden="true" />, danger: true, title: "이 학생의 예방지도를 모든 과목에서 지워요", onClick: resetMine }]} />
        </span>
      </div>
      {plan && <p className={`kpa-pv${plan.short.length ? " warn" : ""}`}><b>미리보기 · 아직 저장 전</b>{new Set(plan.items.map(i => i.key)).size}과목 {nPlan}시수 · {md(from)}~{md(to)} · {opt.overlap === "allow" ? "하루 여러 과목" : "하루 1과목"}{plan.short.length > 0 && <> · 날짜 모자람: {plan.short.join(", ")}</>}</p>}

      {view === "table" ? <>
        <div className="kpa-combo-top">
          <div className="kpa-quick"><button type="button" data-kdn-bare className="main" onClick={() => { setPicked(defPick()); setPlan(null); }}><Check size={15} aria-hidden="true" /> 미도달 과목 고르기</button><button type="button" data-kdn-bare onClick={() => { setPicked(new Set(rows.filter(r => r.room > 0).map(r => r.key))); setPlan(null); }}>가능한 과목 모두</button><button type="button" data-kdn-bare onClick={() => { setPicked(new Set()); setPlan(null); }}>모두 해제</button>
            <span className="kpa-legend2">
              {rows.some(r => r.prog > 0) && <span><i className="s1" />교수부 프로그램</span>}
              {rows.some(r => r.got > 0) && <span><i className="s2" />기록한 예방지도</span>}
              {nPlan > 0 && <span><i className="s3" />미리보기</span>}
              {rows.some(r => r.prog + r.got + planBy(r.key) > r.goal) && <span><i className="ov" />한도 초과</span>}
            </span>
          </div>
        </div>
        <div className="kpa-tw"><table className="kpa-st book3 combo"><thead>
          <tr className="band"><th rowSpan={2} className="c-name">과목</th><th colSpan={hasAcad ? 5 : 4} className="b1">이수 판정 <small>나이스 출석{hasAcad ? "·성취율" : ""}</small></th><th colSpan={7} className="b2 g2s">예방지도 <small>이수 판정과 별도</small></th></tr>
          <tr><th>상태</th><th className="h-need" title="이수 기준 출석: 학점 × 16회의 2/3(올림)">기준<br />출석</th><th className="h-att" title="나이스에 등록된 출석시수">현재<br />출석</th><th title="앞으로 더 결석해도 되는 시간">결석<br />가능</th>{hasAcad && <th>성취율(40%)</th>}<th className="g2s" title="체크한 과목에 예방지도를 넣어요">넣기</th><th title="미도달이 되면 운영하는 추가학습 시수(학점 × 3)">추가학습<br />시수</th><th title="이수 기준 참여: 추가학습 시수의 2/3">기준<br />참여</th><th className="c-bar" title={`교수부 프로그램과 예방지도의 합계 중 추가학습 시수의 ${linkRate}%까지만 인정됩니다.`}>{opt.target === "max" ? "채운 시수 / 전체" : `미리 인정 (최대 ${linkRate}%)`}</th><th title="미도달이 되면 추가학습에서 더 참여해야 하는 시수">미도달 시<br />참여</th><th title="선택한 목표까지 더 넣을 수 있는 시수">입력 가능<br />시수</th><th title="저장된 예방지도를 과목별로 지워요">지우기</th></tr></thead>
          <tbody>{rows.map(r => { const np = planBy(r.key); const done = r.prog + r.got + np; const credited = Math.min(r.cap, done); const need2 = Math.ceil((r.max * 2) / 3); const still = Math.max(0, need2 - credited); const goal = Math.max(1, r.goal); const pct = v => `${(Math.max(0, Math.min(v, goal)) / goal) * 100}%`; const more = Math.max(0, r.room - np);
            const isOpen = openKey === r.key;
            const items = (p?.items || []).filter(it => !it.subject || sameSubject(it.subject, r.row.subject));
            const gen = Number(p?.general) || 0, genCap = progGenCap(r.max), genUsed = Math.min(gen, genCap);
            return <React.Fragment key={r.key}><tr className={`${kc(r.st)}${pick.has(r.key) ? " picked" : " unpicked"}${isOpen ? " open" : ""}`}>
            <th className="c-name">{r.row.subject}</th>
            <td><em className={`tag ${kc(r.st)}`} title={tagText(r.st)}>{r.st.status === "fail" ? "미도달" : tagText(r.st)}</em></td>
            <td className="c-need"><b>{r.st.need}</b></td><td className="c-att"><b>{r.st.att}</b></td><td className="big"><b>{safeText(r.st)}</b></td>
            {hasAcad && <AcadCell compact a={acadOf(sid, r.row.subject)} />}
            <td className="g2s" title={!r.room ? `이미 다 채웠어요 (교수부 ${r.prog} + 저장된 예방지도 ${r.got})` : ""}><input type="checkbox" aria-label={`${r.row.subject} 고르기`} checked={pick.has(r.key)} disabled={!r.room && !pick.has(r.key)} onChange={() => setPick(s => { if (s.has(r.key)) s.delete(r.key); else s.add(r.key); return s; })} /></td>
            <td><b>{r.max}</b></td><td>{need2}</td>
            <td className="c-bar"><button type="button" data-kdn-bare className="fill1 btn" aria-expanded={isOpen} onClick={() => setOpenKey(isOpen ? "" : r.key)} title="눌러서 무엇이 인정됐는지 보기">
              {/* 막대 길이는 모든 줄이 같아요. 한도(목표)를 넘으면 전체를 '참여 합계' 기준으로 줄이고, 넘친 만큼을 빨간 조각으로 붙여요(세로선 = 한도) */}
              {(() => { const over = Math.max(0, done - r.goal); const tot = Math.max(goal, done); const w = v => `${(Math.max(0, v) / tot) * 100}%`; const a = Math.min(r.prog, r.goal), b2 = Math.min(r.got, Math.max(0, r.goal - r.prog)), c3 = Math.min(np, Math.max(0, r.goal - r.prog - r.got));
                return <div className={`track${over ? " is-over" : ""}`} title={over ? `참여 ${done}시수 · 목표 ${r.goal}시수 · 인정 ${credited}시수` : undefined}><i className="s1" style={{ width: w(a) }} /><i className="s2" style={{ width: w(b2) }} /><i className="s3" style={{ width: w(c3) }} />{over > 0 && <><i className="ov" style={{ marginLeft: `calc(${w(r.goal)} - ${w(a + b2 + c3)})`, width: w(over) }} /><span className="cap" style={{ left: w(r.goal) }} /></>}</div>; })()}
              <span className="num"><b>{Math.min(done, r.goal)}</b> / {r.goal}<small className="ovn">{done > r.goal ? `+${done - r.goal}` : ""}</small></span><ChevronRight size={16} className="chev" /></button></td>
            <td>{still ? <b>{still}</b> : <span className="kpa-done"><Check size={13} /> 없음</span>}</td>
            <td>{more && minOne(r.st, r.got) && r.goal - r.prog - r.got <= 0 ? <span className="room-min" title={`교수부 프로그램 등으로 ${r.goal}시수는 이미 채웠지만, 미도달 과목은 예방지도 출석부에 1시수 이상 남겨야 해요.`}>1시수 필요</span> : more ? <b className="room-n">{more}</b> : <span className="kpa-done" title="예방지도에 더 입력할 시수가 없습니다. 과목 이수 여부는 왼쪽 판정에서 확인하세요.">0</span>}</td>
            <td>{r.saved.length > 0 ? <button type="button" data-kdn-bare className="kpa-link" aria-label={`${r.row.subject} 예방지도 ${r.saved.length}개 지우기`} title={`${r.saved.length}개 지우기`} onClick={() => clear(r.key)}><Trash2 size={13} /> {r.saved.length}개</button> : <span className="muted">–</span>}</td></tr>
            {isOpen && <tr className="kpa-why"><td colSpan={hasAcad ? 13 : 12}><div className="why">
              <div className="col"><div className="h"><i className="k1" /><b>교수부 프로그램</b><em>{r.prog}시수 인정</em></div>
                {items.length ? <ul>{items.map((it, n) => <li key={n}><span className="nm">{it.program}</span><span className={`ty${it.subject ? " s" : ""}`}>{it.subject ? `${it.subject}만` : "모든 과목"}</span><b>{it.hours}시간</b></li>)}</ul> : <p className="none">교수부 파일에 이 학생 프로그램이 없어요.</p>}
                {gen > genUsed && <p className="cut">공통 {gen}시간 중 <b>{genUsed}시수</b>만 인정 · 공통 프로그램은 추가학습 시수의 {PROG_GEN_RATE}%까지</p>}</div>
              <div className="col"><div className="h"><i className="k2" /><b>예방지도 출석부</b><em>{r.got}시수</em></div>
                {r.saved.length ? <ul>{r.saved.slice().sort((x, y) => x.date.localeCompare(y.date)).map(sv => <li key={sv.id || sv.date}><span className="nm">{md(sv.date)}</span><span className="ty">{sv.method}</span><b>{Number(sv.hours) || 1}시간</b></li>)}</ul> : <p className="none">아직 적은 예방지도가 없어요.</p>}
                {np > 0 && <p className="cut">미리보기에서 <b>+{np}시수</b> 넣는 중(저장 전)</p>}</div>
              <div className="col sum"><div className="h"><b>미도달이 되면</b></div>
                <dl className="calc"><dt>추가학습 시수</dt><dd>{r.max}시수</dd><dt>이수 기준 참여 (2/3)</dt><dd>{need2}시수</dd>{done > r.cap && <><dt className="dim" title="교수부 프로그램 + 예방지도">참여 합계 ({r.prog}+{r.got + np})</dt><dd className="dim">{done}시수</dd><dt className="over">한도 초과 · 인정 안 됨</dt><dd className="over">{done - r.cap}시수</dd></>}<dt className="minus">미리 인정 (최대 {r.cap})</dt><dd className="minus">− {credited}시수</dd><dt className="res">추가학습 참여</dt><dd className="res">{still}시수</dd></dl>
                <p className="dim">예방지도는 출석이 아니에요 · 나이스 출석 {r.st.att}/{r.st.need} (① 칸)</p></div>
            </div></td></tr>}
            </React.Fragment>; })}</tbody></table></div>
      </> : <div className="kpa-cal-wrap"><div className="ph"><b>{plan ? "미리보기 달력" : "저장된 예방지도 달력"}</b>{plan && <span>새로 배정한 과목을 누르면 해당 차시만 빠집니다.</span>}<span className="lg"><i className="new" />새로 배정<i className="saved" />저장됨<i className="abs" />결석<i className="off" />휴업일</span></div>
        {savedItems.length || plan ? <PlanCalendar items={[...savedItems, ...(plan?.items || [])]} from={from} to={to} off={off} absent={absentOn} onRemove={plan ? removeItem : null} /> : <p className="kpa-none">아직 저장된 예방지도가 없어요. '과목 표'에서 과목을 고르고 '미리보기'를 눌러 보세요.</p>}
      </div>}
    </section> : <p className="kpa-none">명단에서 학생을 골라 주세요.</p>}
  </div>;
}

const SESSION_PAGE_SIZE = 4;

function SessionHeader({ session, number, setMethod, remove }) {
  if (!session) return <th scope="col" aria-label="차시 없음">–</th>;
  const s = session;
  return <th scope="col">
    <div className="pl-number">
      <b>{number}</b>
      <button data-kdn-bare type="button" onClick={() => remove(s.id)} aria-label={`${number}차시 지우기`} title="이 차시 지우기"><X size={14} /></button>
    </div>
    <span title={s.to ? `${md(s.date)} – ${md(s.to)}` : md(s.date)}>{spanLabel(s)}</span>
    <select aria-label={`${number}차시 운영 방법`} title={`${s.method} · 운영 방법 바꾸기`} value={s.method}
      onChange={e => setMethod([s.id], e.target.value)}><MethodOptions cur={s.method} short /></select>
    {(s.hours > 1 || s.to) && <div>{s.to && "최대 "}{s.hours}시수</div>}
  </th>;
}

function SessionCell({ session, number, row, toggle, absentOn }) {
  if (!session) return <td />;
  const { sid, label } = row;
  const s = session;
  if (!s.to && absentOn(sid, s.date)) return <td className="pl-absent">결석</td>;
  const n = s.to ? Number(attendHours(s, sid)) || 0 : Number(!!s.attend?.[sid]);
  return <td>
    <button type="button" data-kdn-bare className="pl-check" onClick={() => toggle(s.id, sid)}
      aria-label={`${label} ${number}차시${s.to ? ` ${n}시수 변경` : ""}`} aria-pressed={s.to ? undefined : !!n}
      data-active={!!n} title={s.to ? "눌러서 시수 바꾸기" : "참여 여부 바꾸기"}>
      {!n ? "–" : s.to ? n : <Check size={17} strokeWidth={2.5} />}
    </button>
    {s.to && n > 0 && <div>{(s.on?.[sid] || []).map(d => `${Number(d.slice(8))}일`).join(" ")}</div>}
  </td>;
}

function SubjectLedger({ subject, rows, sessions, start, pickSet, setChosen, togglePick, onOpenStudent,
  setMethod, remove, toggle, absentOn, linkRate, go }) {
  const [detail, setDetail] = useState("");
  const slots = Array.from({ length: SESSION_PAGE_SIZE }, (_, i) => sessions[start + i]);
  return <div className="kpa-bookwrap">
    <div className="pl-scroll" role="region" aria-label={`${subject} 과목별 출석부`} tabIndex={0}>
      <table className="kpa-book kpa-ledger" aria-label={`${subject} 출석과 추가학습 시수 인정`}>
        <colgroup>{[12.5,8,6,12,6,6,6,6,7,6,8,7.5,9].map((width, i) => <col key={i} style={{ width: width + "%" }} />)}</colgroup>
        <thead>
          <tr>
            <th scope="col" rowSpan={2}><label className="pl-person"><input type="checkbox" aria-label="표의 학생 모두 고르기"
              checked={!!rows.length && rows.every(r => pickSet.has(r.sid))} onChange={e => setChosen(new Set(e.target.checked ? rows.map(r => r.sid) : []))} />학생</label></th>
            <th scope="colgroup" colSpan={3} className="pl-course">이수 판정 · 나이스 출석</th>
            <th scope="colgroup" colSpan={4}>예방지도 출석부</th>
            <th scope="colgroup" colSpan={5} className="pl-recognition">추가학습 시수 인정</th>
          </tr>
          <tr>
            <th scope="col">출석 / 기준</th><th scope="col">남은 수업</th><th scope="col">판정 (시간)</th>
            {slots.map((s, i) => <SessionHeader session={s} key={s?.id || i} number={start+i+1} setMethod={setMethod} remove={remove} />)}
            <th scope="col">예방지도</th><th scope="col" title="교수부 프로그램으로 인정되는 시수">교수부</th><th scope="col">미리 인정</th>
            <th scope="col">입력 가능<br />시수</th><th scope="col">미도달 시<br />추가 참여</th>
          </tr>
        </thead>
        <tbody>{rows.map(row => {
          const { sid, st, label, prog, got, credited, cap, room, still, over } = row;
          const tone = toneOf(st);
          const open = sid === detail;
          return <React.Fragment key={sid}>
            <tr className={pickSet.has(sid) ? "pl-picked" : ""}>
              <th scope="row">
                <div className="pl-person"><input type="checkbox" aria-label={`${label} 고르기`} checked={pickSet.has(sid)} onChange={() => togglePick(sid)} />
                  <button type="button" data-kdn-bare onClick={() => onOpenStudent(sid)} title={`${label} · 학생별로 만들기`}>{label}</button>
                </div>
              </th>
              <td><b>{st.att} / {st.need}</b></td><td>{st.remaining}</td>
              <td><span className={`pl-tag pl-${tone}`}>{st.status === "check" ? "확인 필요" : tone === "bad" ? `미도달 · ${st.short} 부족` : tone === "ok" ? "충족" : `${tone === "mid" ? "위험" : "안정"} · 여유 ${st.safe}`}</span><ForecastBadge st={st} /></td>
              {slots.map((s, i) => <SessionCell key={s?.id || i} session={s} number={start+i+1} row={row} toggle={toggle} absentOn={absentOn} />)}
              <td>{got}</td><td>{prog}</td>
              <td><button data-kdn-bare type="button" className="pl-credit" aria-expanded={open}
                aria-label={`${label} 미리 인정 ${credited} / ${cap}시수 계산 내역`} title="시수 계산 내역 보기" onClick={() => setDetail(open ? "" : sid)}>
                {credited} / {cap}<ChevronDown size={13} /></button>
                {over > 0 && <div className="pl-over">초과 {over}</div>}
              </td>
              <td>{room ? <b className="pl-room">{credited >= cap ? "필수 1" : room}</b> : <b className="pl-done" title="예방지도에 더 입력할 시수가 없습니다.">0</b>}</td>
              <td className={tone === "bad" ? "pl-required" : ""}>{tone === "ok" ? "–" : <b>{still}시수</b>}</td>
            </tr>
            {open && <tr><td colSpan={13} className="pl-detail"><RecognitionReason row={row} linkRate={linkRate} /></td></tr>}
          </React.Fragment>;
        })}</tbody>
      </table>
      {!rows.length && <p className="kpa-none">해당하는 학생이 없습니다.</p>}
    </div>
    <div className="pl-footer"><span>{rows.length}명 · 미리 인정 칸에서 계산 내역을 볼 수 있습니다.</span>
      <button type="button" data-kdn-bare className="kpa-btn" onClick={() => go("plan")}>추가학습 계획서 <ArrowRight size={15} /></button>
    </div>
    {!sessions.length && <p className="kpa-none"><ClipboardCheck size={16} /> 아직 차시가 없어요. 학생을 고르고 '고른 학생 자동 채우기'를 눌러 보세요.</p>}
  </div>;
}

// 운영 방법 고르기: 학교 출석부 양식 순서(보충과제 · 정서적 지원 프로그램 · 학습멘토링 · 기초학력 연계)
const SHORT_M = { 보충과제: "보충과제", "상담 프로그램": "상담", "학습코칭 프로그램": "학습코칭", 두드림학교: "두드림", 학습멘토링: "멘토링", "기초학력 연계": "기초학력", "온라인 콘텐츠": "온라인", 정서지원: "정서지원" };
function MethodOptions({ cur = "", alt = false, short = false }) {
  const o = (m, long) => <option key={m} value={m}>{short ? SHORT_M[m] || m : long || m}</option>;
  return <>{alt && <option value="번갈아">보충과제·온라인 번갈아</option>}{o("보충과제")}<optgroup label="정서적 지원 프로그램">{EMO_METHODS.map(m => o(m))}</optgroup>{o("학습멘토링")}{o("기초학력 연계", "기초학력 연계(향상도 검사)")}{o("온라인 콘텐츠")}{cur && cur !== "번갈아" && !PREVENT_METHODS.includes(cur) && o(cur)}</>;
}
function CommitInput({ value = "", onCommit, ...rest }) {
  const [draft, setDraft] = useState(value);
  const [editing, setEditing] = useState(false);
  useEffect(() => { if (!editing) setDraft(value); }, [value, editing]);
  const commit = () => { setEditing(false); if (String(draft) !== String(value)) onCommit(String(draft)); };
  // 고치는 중에 다른 탭·화면으로 넘어가도 적은 내용이 저장되게 해요
  const live = useRef({}); live.current = { draft, value, editing, onCommit };
  useEffect(() => () => { const x = live.current; if (x.editing && String(x.draft) !== String(x.value)) x.onCommit(String(x.draft)); }, []);
  return <input {...rest} value={draft} onFocus={() => setEditing(true)} onChange={e => { setEditing(true); setDraft(e.target.value); }} onBlur={commit} onKeyDown={e => { if (e.key === "Enter" && !e.nativeEvent.isComposing) { e.currentTarget.blur(); } }} />;
}
function SubjectBook({ recognitionOf, go, foldSettings, ui = {}, setUi = () => {}, linkRate = 60, onOpenStudent = () => {}, academicCalendar = {}, showToast = () => {}, data, save, sids, label, nameOf, statusOf, days, off, today, subjects, year, sem }) {
  const subject = subjects.find(x => x === ui.bsub) || subjects[0] || ""; const setSubject = v => setUi({ bsub: v });
  const [bulkM, setBulkM] = useState(PREVENT_METHODS[0]);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [page, setPage] = useState(0);
  const [filter, setFilter] = useState("all");
  const [undoM, setUndoM] = useState(null);
  const [undoReset, setUndoReset] = useState(null);
  useEffect(() => { setUndoM(null); setUndoReset(null); }, [subject]);
  const [chosen, setChosen] = useState(null);
  useEffect(() => { setChosen(null); setPage(0); setFilter("all"); }, [subject]);
  const recognition = recognitionOf(subject);
  const takers = recognition.map(r => r.sid);
  const rows = filter === "all" ? recognition : recognition.filter(r => toneOf(r.st) === filter);
  const rowOf = sid => (data.students[sid].subjects || []).find(r => sameSubject(r.subject, subject));
  const sessions = subjSessions(data.sessions, subject);
  const credit = creditOf(rowOf(takers[0]));
  const maxH = recognition[0]?.max ?? credit * 3;
  const lastPage = Math.max(0, Math.ceil(sessions.length / SESSION_PAGE_SIZE) - 1);
  const start = Math.min(page, lastPage) * SESSION_PAGE_SIZE;
  useEffect(() => { setPage(n => Math.min(n, lastPage)); }, [lastPage]);
  // 기간: 학사일정의 학기 시작일 ~ 오늘(오늘 이후는 쓰지 않아요)
  const [rFrom, rTo] = semRange(year, sem, academicCalendar);
  const [opt, setOpt] = useState(() => ({ mode: "spread", method: "보충과제", from: "", to: "", ...(ui.bopt2 || {}) }));
  useEffect(() => { setUi({ bopt2: opt }); }, [opt]); // eslint-disable-line react-hooks/exhaustive-deps
  const from = opt.from || rFrom; const to = [opt.to || rTo, today].sort()[0];
  const settings = useBookSettings(foldSettings, "과목 설정", from, to, opt.method);
  const [addOpen, setAddOpen] = useState(false);
  const [sview, setSview] = useState("table");
  const [lastAdded, setLastAdded] = useState([]);
  useEffect(() => { setLastAdded([]); }, [subject]);
  const [form, setForm] = useState({ date: today, to: "", period: false, method: PREVENT_METHODS[0], hours: 1 });
  const absentOn = (sid, iso) => absenceEffect(data.absences?.[sid]?.[iso]).whole;
  const isSchool = iso => { const w = dateOf(iso).getDay(); return w !== 0 && w !== 6 && !off.has(iso); };
  const setSessions = fn => save(v => withSubjSessions(v, subject, fn));
  const activeSubject = useRef(subject);
  activeSubject.current = subject;
  const setMethod = async (ids, method, bulk = false) => {
    let changes;
    const ok = await save(v => withSubjSessions(v, subject, list => {
      if (ids.some(id => !list.some(s => s.id === id))) throw new AttendanceConflict("변경할 차시");
      changes = [];
      return list.map(s => {
        if (!ids.includes(s.id)) return s;
        const old = sessions.find(x => x.id === s.id);
        if (!old || old.method === method || !checkChange(old.method, s.method, method, "운영 방법")) return s;
        changes.push({ id: s.id, before: s.method, after: method });
        return { ...s, method };
      });
    }));
    if (ok && bulk && activeSubject.current === subject) {
      if (changes.length) setUndoM(changes);
      showToast(`운영 방법 ${changes.length}건 변경`, changes.length ? "success" : "info");
    }
  };
  const restoreMethods = async () => {
    const ok = await setSessions(list => {
      if (undoM.some(x => !list.some(s => s.id === x.id))) throw new AttendanceConflict("되돌릴 차시");
      return list.map(s => {
        const change = undoM.find(x => x.id === s.id);
        if (!change || !checkChange(change.after, s.method, change.before, "운영 방법")) return s;
        return { ...s, method: change.before };
      });
    });
    if (ok && activeSubject.current === subject) {
      setUndoM(null);
      showToast("운영 방법 변경을 되돌렸습니다.", "success");
    }
  };
  // 기본 담당교사: 직접 고른 이름이 없으면 홈페이지 반 설정·나이스 파일에서 자동으로(학생마다 같을 때) 채워요
  const ownTeacher = subjectTeacher(data, subject);
  const autoTeachers = [...new Set(takers.map(sid => String(teacherOfMap(data, subject)[sid] || siteTeacher(subject, sid) || fileTeacher(data, subject, sid) || "").trim()).filter(Boolean))];
  const autoTeacher = autoTeachers.length === 1 ? autoTeachers[0] : "";
  const tGroups = groupByTeacher(data, subject, takers.filter(sid => sessions.some(x => x.attend?.[sid])));
  // 학생마다 더 인정받을 수 있는 시수: 최대 인정(운영 기준 × 비율) − 프로그램 − 이미 받은 예방지도
  const cap = recognition[0]?.cap ?? Math.floor((maxH * linkRate) / 100);
  const byStudent = new Map(recognition.map(r => [r.sid, r]));
  const room = sid => byStudent.get(sid).room;
  const riskSids = () => recognition.filter(r => r.room > 0 && needsBook(r.st)).map(r => r.sid);
  // 처음엔 아무도 고르지 않아요(고른 학생만 들어가게). 미도달 학생은 위 버튼으로 한 번에 고를 수 있어요.
  const pickSet = chosen || new Set();
  const targets = takers.filter(sid => pickSet.has(sid));
  const togglePick = sid => setChosen(() => { const n = new Set(pickSet); if (n.has(sid)) n.delete(sid); else n.add(sid); return n; });
  const autoFill = async () => {
    if (!targets.length) { showToast("예방지도를 넣을 학생을 먼저 골라 주세요(표 왼쪽 체크칸).", "error"); return; }
    const need = Math.max(0, ...targets.map(room));
    if (!need) { showToast("고른 학생은 모두 최대 인정 시수를 이미 채웠어요.", "error"); return; }
    // 기간(학기 시작~오늘) 안의 등교일을 앞 날짜부터(또는 무작위로) 골라요. 결석한 날은 빼요.
    if (from > to) { showToast("기간을 확인해 주세요. 오늘 이후 날짜는 쓰지 않아요.", "error"); return; }
    const used = sessions.map(s => s.date); const seed = Date.now() % 100000;
    const dates = pickSessionDates({ days: schoolDays(from, to, off), sids: targets, absences: data.absences, used, count: need, mode: opt.mode, need: "any", seed });
    if (!dates.length) { showToast("고를 수 있는 등교일이 없어요. 기간을 넓혀 주세요(오늘 이후 날짜는 쓰지 않아요).", "error"); return; }
    const methods = opt.method === "번갈아" ? ["보충과제", "온라인 콘텐츠"] : [opt.method];
    const left = Object.fromEntries(targets.map(sid => [sid, room(sid)]));
    const requested = dates.flatMap((date, i) => targets.filter(sid => {
      if (left[sid] <= 0 || absentOn(sid, date)) return false;
      left[sid] -= 1;
      return true;
    }).map(sid => ({ key: subject, sid, date, method: methods[i % methods.length], defaultMax: credit * 3, required: needsBook(statusOf(sid, rowOf(sid))) })));
    let changes;
    const ok = await save(v => {
      const result = addPlannedSessions(v, requested, { off });
      changes = result.changes;
      return result.value;
    });
    if (!ok || activeSubject.current !== subject) return;
    const added = [...new Set(changes.map(c => c.session.id))];
    setLastAdded(added);
    if (!added.length) { showToast("이미 입력됐거나 결석·한도에 해당하여 추가하지 않았습니다.", "info"); return; }
    setSview("cal");
    showToast(`${added.length}차시를 저장했습니다.${added.length < need ? ` 날짜·결석·한도 확인 후 ${need}차시 중 일부만 반영했습니다.` : ""}`, "success");
  };
  // 기간 차시: 학생마다 참여한 날은 기간 안 등교일에서 자동으로 정해요(결석한 날 빼고)
  const availIn = (s, sid) => schoolDays(s.date, s.to, off).filter(d => !absentOn(sid, d));
  const appendSession = entry => save(v => {
    for (const [sid, hours] of Object.entries(entry.attend)) {
      if (!hours) continue;
      if (!v.students?.[sid] || (entry.on?.[sid] || [entry.date]).some(day => absenceEffect(v.absences?.[sid]?.[day]).whole || v.offDays?.includes(day))) throw new AttendanceConflict("참여 날짜");
    }
    return withSubjSessions(v, subject, list => appendManualSessions(list, sessions, [entry]));
  });
  const addPeriod = () => {
    const to = form.to; const h = Math.max(1, Number(form.hours) || 1);
    if (!to || to < form.date || to > today) { showToast("기간 끝 날짜를 확인해 주세요. 오늘 이후 날짜는 쓰지 않아요.", "error"); return; }
    if (!targets.length) { showToast("차시에 넣을 학생을 먼저 골라 주세요(표 왼쪽 체크칸).", "error"); return; }
    const base = { id: newSessionId(), date: form.date, to, method: form.method, hours: h };
    const attend = {}, on = {};
    targets.forEach(sid => { const av = availIn(base, sid); if (!av.length) return; attend[sid] = h; on[sid] = spreadDays(av, h); });
    if (!Object.keys(attend).length) { showToast("고른 학생이 그 기간에 모두 결석이에요.", "error"); return; }
    return appendSession({ ...base, attend, on });
  };
  // 기간 차시 칸을 누르면 그 학생 시수가 0 → 1 → … → 운영시수 → 0 으로 바뀌고, 날짜도 다시 정해요
  const toggle = (id, sid) => {
    const shown = sessions.find(s => s.id === id);
    return save(v => {
      if (!shown || !v.students?.[sid]) throw new AttendanceConflict("출석부");
      const available = shown.to ? schoolDays(shown.date, shown.to, off).filter(d => !v.offDays?.includes(d) && !absenceEffect(v.absences?.[sid]?.[d]).whole) : [];
      if (!shown.to && !shown.attend?.[sid] && (v.offDays?.includes(shown.date) || absenceEffect(v.absences?.[sid]?.[shown.date]).whole)) throw new AttendanceConflict("출결");
      return withSubjSessions(v, subject, list => changeParticipation(list, shown, sid, available));
    });
  };
  const add = () => {
    if (form.period) return addPeriod();
    if (!isSchool(form.date) || form.date > today) return;
    if (!targets.length) { showToast("차시에 넣을 학생을 먼저 골라 주세요(표 왼쪽 체크칸).", "error"); return; }
    const attend = Object.fromEntries(targets.filter(sid => !absentOn(sid, form.date)).map(sid => [sid, true]));
    if (!Object.keys(attend).length) { showToast("선택한 학생이 모두 결석한 날입니다.", "error"); return; }
    return appendSession({ ...form, to: "", id: newSessionId(), hours: Number(form.hours) || 1, attend });
  };
  const remove = id => setSessions(list => list.filter(s => {
    if (s.id !== id) return true;
    checkChange(sessions.find(old => old.id === id), s, undefined, "지울 차시");
    return false;
  }));
  const resetSubject = async () => {
    if (!window.confirm(`${subject} 예방지도 차시 ${sessions.length}개를 모두 지울까요?`)) return;
    const ok = await setSessions(latest => {
      if (JSON.stringify(latest) !== JSON.stringify(sessions)) throw new AttendanceConflict("초기화할 차시");
      return [];
    });
    if (ok && activeSubject.current === subject) { setUndoReset(sessions); setLastAdded([]); }
  };
  const restoreSubject = async () => {
    const ok = await setSessions(latest => appendManualSessions(latest, [], undoReset));
    if (ok && activeSubject.current === subject) {
      setUndoReset(null);
      showToast("초기화 전 차시를 복원했습니다.", "success");
    }
  };
  return <>
    <div className="kpa-card kpa-sbh">
      <div className="hd">
        <label className="subj"><span className="sr">과목</span><select value={subject} onChange={e => setSubject(e.target.value)}>{subjects.map(s => <option key={s}>{s}</option>)}</select></label>
        <span className="meta">{credit}학점 · 추가학습 <b>{maxH}시수</b> · 참여 기준 <b>{Math.ceil(maxH * 2 / 3)}시수</b> · 최대 인정 <b>{cap}시수</b> ({linkRate}%)</span>
        {settings.toggle}
        <button type="button" data-kdn-bare className="kpa-btn print" onClick={() => { const books = teacherBooks({ data, subject, sessions, sids: takers, base: { year, sem, nameOf, data, credit } }); if (!books.length) { showToast("예방지도에 참여한 학생이 없어서 인쇄할 출석부가 없어요.", "error"); return; } printBooks(books, `${subject} 예방지도 출석부`); }}><Printer size={15} /> 인쇄·PDF{tGroups.length > 1 ? ` (교사 ${tGroups.length}명 · ${tGroups.length}부)` : ""}</button>
      </div>
      <div {...settings.panel}>
        <div className="kpa-tbin is-subj" role="group" aria-label="과목 설정"><span className="t">과목</span>
          <div className="ci tp"><span>기본 담당교사{!ownTeacher && autoTeacher ? <small className="auto"> 자동</small> : null}</span><TeacherPicker value={ownTeacher} names={knownTeachers(data, sids)} placeholder={autoTeacher || (autoTeachers.length > 1 ? `학생마다 다름 (${autoTeachers.length}명)` : "선생님 고르기")} inherited={!ownTeacher && !!autoTeacher} label={`${subject} 기본 담당교사`} onPick={name => save(v => withSubjectTeacher(v, subject, name), name.trim() ? `${subject} 기본 담당교사를 ${name.trim()} 선생님으로 정했어요.` : `${subject} 기본 담당교사를 지웠어요. 홈페이지 반 설정·나이스 파일 이름을 따라가요.`)} /></div>
          <label className="ci"><span>추가학습 시수</span><CommitInput type="number" min="0" value={String(maxH)} onCommit={val => save(v => ({ ...v, maxHours: { ...(v.maxHours || {}), [subject]: Number(val) || 0 } }))} /></label>
        </div>
        <div className="kpa-tbin kpa-fill" role="group" aria-label="채우기 설정">
          <FillSettings opt={opt} onChange={patch => setOpt(o => ({ ...o, ...patch }))} from={from} to={to} min={rFrom} max={today} />
        </div>
      </div>
    </div>
    <div className="kpa-bar2">
      <div className="kpa-utabs" role="tablist" aria-label="과목별 출석부 보기">{[["table", "출석부 표", Table2, `${sessions.length}차시`], ["cal", "달력", CalendarDays, lastAdded.length ? `새로 ${lastAdded.length}` : ""]].map(([k, l, Ic, n]) => <button key={k} type="button" role="tab" data-kdn-bare aria-selected={sview === k} className={sview === k ? "on" : ""} onClick={() => setSview(k)}><Ic size={18} /><span>{l}</span>{n && <em>{n}</em>}</button>)}</div>
      <span className="acts">
        <button type="button" data-kdn-bare className="kpa-btn pri" onClick={autoFill}><Wand2 size={15} /> 고른 학생 자동 채우기</button>
        <button type="button" data-kdn-bare className={`kpa-btn${addOpen ? " on" : ""}`} aria-expanded={addOpen} onClick={() => setAddOpen(v => !v)}><Plus size={15} /> 직접 더하기</button>
        {sessions.length > 0 && <button type="button" data-kdn-bare className={`kpa-btn${bulkOpen ? " on" : ""}`} aria-expanded={bulkOpen} onClick={() => setBulkOpen(v => !v)}><Shuffle size={15} /> 방법 바꾸기</button>}
        {sessions.length > 0 && <button type="button" data-kdn-bare className="kpa-btn danger" title="이 과목의 예방지도 차시를 모두 지워요" onClick={resetSubject}><Trash2 size={15} /> 초기화</button>}
      </span>
    </div>
    {addOpen && <div className="kpa-row add">
      <b>직접 더하기</b>
      <label className="fld chk"><span>기간으로</span><input type="checkbox" checked={form.period} onChange={e => setForm(f => ({ ...f, period: e.target.checked }))} /></label>
      <label className="fld"><span>{form.period ? "시작" : "날짜"}</span><input type="date" max={today} value={form.date} onChange={e => setForm(f => ({ ...f, date: e.target.value }))} /></label>
      {form.period && <label className="fld"><span>끝</span><input type="date" min={form.date} max={today} value={form.to} onChange={e => setForm(f => ({ ...f, to: e.target.value }))} /></label>}
      <label className="fld"><span>운영방법</span><select value={form.method} onChange={e => setForm(f => ({ ...f, method: e.target.value }))}><MethodOptions /></select></label>
      <label className="fld"><span>{form.period ? "운영시수(최대)" : "시수"}</span><input type="number" min="1" max="8" value={form.hours} onChange={e => setForm(f => ({ ...f, hours: e.target.value }))} style={{ width: 64 }} /></label>
      <button type="button" data-kdn-bare className="kpa-btn" disabled={form.period ? !form.to || form.to < form.date || form.to > today : !isSchool(form.date) || form.date > today} onClick={add}><Plus size={15} /> 더하기</button>
      {form.period && <small className="hint">고른 학생마다 기간 안 등교일에 날짜를 자동으로 나눠 넣어요. 표에서 숫자 칸을 누르면 시수가 바뀌어요.</small>}
      
    </div>}
    {undoReset && <p className="kpa-pv warn"><b>초기화했어요</b>{subject} 차시 {undoReset.length}개를 지웠어요.<button type="button" data-kdn-bare className="kpa-x" onClick={restoreSubject}><RotateCcw size={13} /> 되돌리기</button></p>}
    {lastAdded.length > 0 && <p className="kpa-pv"><b>방금 채운 날짜</b>{sessions.filter(x => lastAdded.includes(x.id)).map(x => md(x.date)).join(", ")}<button type="button" data-kdn-bare className="kpa-x" onClick={() => setLastAdded([])}><X size={13} /> 표시 지우기</button></p>}
    {bulkOpen && sessions.length > 0 && <div className="kpa-tbin kpa-bulk"><span className="t">방법 한꺼번에</span>
      <span className="mix">{[...new Set(sessions.map(x => x.method))].map(m => <em key={m}>{m} <b>{sessions.filter(x => x.method === m).length}</b></em>)}</span>
      <label className="ci"><span>모든 차시를</span><select value={bulkM} onChange={e => setBulkM(e.target.value)}><MethodOptions /></select></label>
      <button type="button" data-kdn-bare className="kpa-btn" aria-disabled={sessions.every(x => x.method === bulkM) || undefined} onClick={() => { if (sessions.every(x => x.method === bulkM)) { showToast(`이미 모든 차시가 ${bulkM}이에요.`, "error"); return; } setMethod(sessions.map(x => x.id), bulkM, true); }}><Check size={14} /> 모두 바꾸기</button>
      {undoM && <button type="button" data-kdn-bare className="kpa-x" onClick={restoreMethods}><RotateCcw size={13} /> 되돌리기</button>}
    </div>}
    <div className="kpa-quick pl-tools">
      <span>선택 <b className="cnt">{targets.length}명</b></span>
      <button type="button" data-kdn-bare onClick={() => { setFilter("all"); setChosen(new Set(riskSids())); }}>미도달 학생</button>
      <button type="button" data-kdn-bare onClick={() => { setFilter("all"); setChosen(new Set(takers.filter(sid => room(sid) > 0))); }}>채울 수 있는 학생 모두</button>
      <button type="button" data-kdn-bare onClick={() => setChosen(new Set())}>모두 해제</button>
      {sview === "table" && <div className="pl-pages">
        <select aria-label="출석 판정별 보기" value={filter} onChange={e => { setFilter(e.target.value); setChosen(null); }}>
          <option value="all">전체 {takers.length}명</option>
          <option value="bad">미도달 {recognition.filter(r => toneOf(r.st) === "bad").length}명</option>
          <option value="mid">위험 {recognition.filter(r => toneOf(r.st) === "mid").length}명</option>
        </select>
        {sessions.length > SESSION_PAGE_SIZE && <>
          <button type="button" data-kdn-bare disabled={!start} aria-label="이전 차시" onClick={() => setPage(n => n - 1)}><ChevronLeft size={17} /></button>
          <b aria-live="polite">{start+1}–{Math.min(start+SESSION_PAGE_SIZE, sessions.length)} / {sessions.length}차시</b>
          <button type="button" data-kdn-bare disabled={page >= lastPage} aria-label="다음 차시" onClick={() => setPage(n => n + 1)}><ChevronRight size={17} /></button>
        </>}
      </div>}
    </div>
    {sview === "cal" ? <div className="kpa-cal-wrap"><div className="ph"><b>{subject} 예방지도 달력</b><span>칩 = 그날 차시에 들어간 학생 수</span><span className="lg"><i className="new" />방금 채운<i className="saved" />저장됨<i className="off" />휴업일</span></div>
      {sessions.length ? <PlanCalendar items={sessions.map(x => ({ key: x.id, subject: `${Object.values(x.attend || {}).filter(Boolean).length}명`, date: x.date, method: x.method, kind: lastAdded.includes(x.id) ? "new" : "saved" }))} from={from} to={to} off={off} absent={() => false} onRemove={null} /> : <p className="kpa-none">아직 차시가 없어요. 학생을 고르고 '고른 학생 자동 채우기'를 눌러 보세요.</p>}
    </div> : <SubjectLedger key={subject} {...{ subject, rows, sessions, start, pickSet, setChosen, togglePick, onOpenStudent,
      setMethod, remove, toggle, absentOn, linkRate, go }} />}
  </>;
}

// 인쇄 양식(학교 예방지도 출석부): 위 운영 표 → 차시 표 → 다음 쪽 총괄표
// 차시 표는 학생마다 2줄(이름 위 · 서명 아래). 하루 차시는 두 줄을 합쳐 시수(안 들었으면 0, 결석은 /),
// 기간 차시(예: 10/12~16)만 위에 시수, 아래에 참여한 날(12일 13일)을 적어요.
function bookHtml(book) {
  const { year, sem, subject, teacher, credit, info, aggRange, aggregates, cols: sessions, students } = attendanceBook(book);
  const { online, sup: supOp, on: onOp } = info;
  const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const n = Math.max(12, sessions.length);
  const cols = Array.from({ length: n }, (_, i) => sessions[i]);
  const sign = `<div class="sign"><span>출력일 ${new Date().toLocaleDateString("ko-KR")}</span></div>`; // 출석부 아래는 출력일만(담당교사 확인 줄은 빼요)
  const rowsHtml = Array.from({ length: Math.max(6, students.length) }, (_, k) => {
    const row = students[k];
    const top = [], bot = [];
    cols.forEach(s => {
      if (!s || !row) { top.push("<td></td>"); bot.push('<td class="lo"></td>'); return; }
      const h = s.vals[row.sid];
      if (s.period && h) {
        top.push(`<td>${h}</td>`);
        bot.push(`<td class="lo dy">${esc(s.days[row.sid])}</td>`);
      } else top.push(`<td rowspan="2"${h ? "" : ' class="no"'}>${h || 0}</td>`);
    });
    const agg = aggregates.map(({ key }) => `<td rowspan="2" class="ag">${row ? row[key] : ""}</td>`).join("");
    const tot = row ? `<b>${row.total}</b>` : "";
    return `<tr class="hi"><td rowspan="2">${k + 1}</td><td rowspan="2">${esc(row?.sid)}</td><td class="nm">${esc(row?.name)}</td><td rowspan="2" class="lb"></td>${top.join("")}${agg}<td rowspan="2">${tot}</td></tr><tr class="lo"><td class="sg"></td>${bot.join("")}</tr>`;
  }).join("");
  return `<section class="pg"><h1>${year}학년도 ${sem}학기 ( ${esc(subject)} ) 예방지도 출석부</h1><p class="t">담당교사 : ${esc(teacher) || "&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;"} (인)</p>
  <table class="info"><colgroup><col class="i-cr"><col class="i-kd"><col>${online ? "<col>" : ""}<col><col><col><col><col class="i-wide"></colgroup>
  <tr><th rowspan="2">학점</th><th rowspan="2">구분</th><th rowspan="2">보충과제</th>${online ? '<th rowspan="2">온라인 콘텐츠</th>' : ""}<th colspan="3">정서적지원 프로그램</th><th rowspan="2">학습멘토링</th><th rowspan="2">기초학력 연계<br>(향상도 검사 실시)</th></tr>
  <tr><th>상담 프로그램</th><th>학습코칭 프로그램</th><th>두드림학교</th></tr>
  <tr><td>${credit || ""}</td><td>시수</td><td>${supOp}</td>${online ? `<td>${onOp}</td>` : ""}<td colspan="5" class="vary">학생 선택에 따라 다름</td></tr></table>
  <table class="bk"><colgroup><col class="c-no"><col class="c-sid"><col class="c-nm"><col class="c-lb">${cols.map(() => "<col>").join("")}<col class="c-ag"><col class="c-ag"><col class="c-ag"><col class="c-tot"></colgroup>
  <thead><tr><th rowspan="4">순<br>번</th><th rowspan="4">학번</th><th rowspan="4">이름<br>(서명)</th><th class="lb">차시</th>${cols.map((_, i) => `<th>${i + 1}</th>`).join("")}${[1, 2, 3].map(j => `<th>${n + j}</th>`).join("")}<th rowspan="4">총계</th></tr>
  <tr><th class="lb">운영방법</th>${cols.map(s => `<td class="mt">${esc(s?.method)}</td>`).join("")}${aggregates.map(a => `<td class="mt ag">${a.label}</td>`).join("")}</tr>
  <tr><th class="lb">날짜</th>${cols.map(s => `<td>${esc(s?.date)}</td>`).join("")}<td colspan="3" class="pd">${aggRange}</td></tr>
  <tr><th class="lb">운영시수<br>(참여시간)</th>${cols.map(s => `<td>${esc(s?.hours)}</td>`).join("")}${aggregates.map(a => `<td>${a.hours}</td>`).join("")}</tr></thead><tbody>${rowsHtml}</tbody></table>
  ${sign}</section>`;
}
// 학생 한 명 현황 보고서(A4 세로): 과목 요약 표 + 과목마다 교수부 프로그램 · 예방지도 출석부 · 미도달이 되면
function reportHtml({ who, sid, year, sem, rows, p, linkRate, baseDate }) {
  const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const md2 = iso => { if (!iso) return "-"; const d = new Date(`${iso}T00:00:00`); return `${d.getMonth() + 1}/${d.getDate()}(${"일월화수목금토"[d.getDay()]})`; };
  const tone = st => st.status === "fail" ? "bad" : st.status === "ok" ? "ok" : st.safe <= 2 ? "mid" : "fine";
  const tag = st => [tagText(st), forecastLabel(st)].filter(Boolean).join(" · ");
  const calc = participationFor;
  const sum = rows.map(r => { const c = calc(r); return `<tr class="${tone(r.st)}"><th>${esc(r.row.subject)}</th><td><span class="tag ${tone(r.st)}">${tag(r.st)}</span></td><td>${r.st.need}</td><td>${r.st.att}</td><td class="k">${r.st.status === "fail" ? `${r.st.short} 부족` : r.st.status === "ok" ? "–" : r.st.safe}</td><td class="gs">${r.max}</td><td>${c.need2}</td><td>${c.credited} / ${r.cap}${c.over ? `<small class="ov">+${c.over} 초과</small>` : ""}</td><td class="hot">${c.still}</td><td class="${c.room ? "" : "dim"}">${c.room || "다 채움"}</td></tr>`; }).join("");
  const blocks = rows.map(r => { const c = calc(r); const items = (p?.items || []).filter(it => !it.subject || sameSubject(it.subject, r.row.subject)); const gen = Number(p?.general) || 0, genCap = progGenCap(r.max);
    return `<section class="subj ${tone(r.st)}"><h2>${esc(r.row.subject)} <span class="tag ${tone(r.st)}">${tag(r.st)}</span><small>출석 <b>${r.st.att} / ${r.st.need}</b> · 추가학습 <b>${r.max}시수</b> · 최대 인정 <b>${r.cap}시수</b>(${linkRate}%)</small></h2>
    <div class="g3">
      <div class="box"><h3><i class="k1"></i>교수부 프로그램<em>${r.prog}시수 인정</em></h3>${items.length ? `<ul>${items.map(it => `<li><span>${esc(it.program)}</span><small>${it.subject ? `${esc(it.subject)}만` : "모든 과목"}</small><b>${it.hours}시간</b></li>`).join("")}</ul>` : `<p class="none">교수부 프로그램 없음</p>`}${gen > Math.min(gen, genCap) ? `<p class="cut">공통 ${gen}시간 중 ${Math.min(gen, genCap)}시수만 인정 (추가학습 시수의 ${PROG_GEN_RATE}%까지)</p>` : ""}</div>
      <div class="box"><h3><i class="k2"></i>예방지도 출석부<em>${r.got}시수</em></h3>${r.saved.length ? `<ul>${r.saved.slice().sort((a, b) => String(a.date).localeCompare(String(b.date))).map(sv => `<li><span>${md2(sv.date)}${sv.to ? `~${md2(sv.to)}` : ""}</span><small>${esc(sv.method)}</small><b>${attendHours(sv, sid) || (Number(sv.hours) || 1)}시간</b></li>`).join("")}</ul>` : `<p class="none">아직 적은 예방지도 없음</p>`}</div>
      <div class="box sumbox"><h3><i class="k3"></i>미도달이 되면</h3><dl><dt>추가학습 시수</dt><dd>${r.max}시수</dd><dt>이수 기준 참여 (2/3)</dt><dd>${c.need2}시수</dd>${c.over ? `<dt class="dim">참여 합계 (${r.prog}+${r.got})</dt><dd class="dim">${c.done}시수</dd><dt class="ov">한도 초과 · 인정 안 됨</dt><dd class="ov">${c.over}시수</dd>` : ""}<dt class="minus">미리 인정 (최대 ${r.cap})</dt><dd class="minus">− ${c.credited}시수</dd><dt class="res">추가학습 참여</dt><dd class="res">${c.still}시수</dd></dl></div>
    </div></section>`; }).join("");
  return `<article class="rp">
  <header><div><h1>${year}학년도 ${sem}학기 예방지도 · 추가학습 현황</h1><div class="who">${esc(who)}</div></div><div class="meta">나이스 등록일 <b>${md2(baseDate)}</b><br>출력일 ${new Date().toLocaleDateString("ko-KR")}${p ? `<br>교수부 공통 <b>${Number(p.general) || 0}시간</b>` : ""}</div></header>
  <table class="sum"><thead><tr><th rowspan="2" class="c0">과목</th><th colspan="4" class="b1">지금 이수 판정 (수업 출석)</th><th colspan="5" class="b2 gs">미도달 대비 · 예방지도</th></tr>
  <tr><th class="b1">상태</th><th class="b1">이수 기준 출석</th><th class="b1">나이스 출석</th><th class="b1">결석 가능</th><th class="b2 gs">추가학습 시수</th><th class="b2">이수 기준 참여</th><th class="b2">미리 인정 (최대 ${linkRate}%)</th><th class="b2">미도달 시 추가학습 참여</th><th class="b2">더 넣을 수 있는 시수</th></tr></thead><tbody>${sum}</tbody></table>
  ${blocks}
  <footer>미리 인정 = 교수부 프로그램 + 예방지도, 최대 인정(추가학습 시수의 ${linkRate}%)까지만 세요. 넘는 시수는 ‘초과’로 따로 적고 인정하지 않아요. 예방지도는 출석이 아니에요. 미도달이 되면 추가학습은 학점 × 3시수를 운영하고, 예방지도·교수부 프로그램 인정분(추가학습 시수의 ${linkRate}%까지)을 참여한 것으로 봐요.</footer>
  </article>`;
}
const REPORT_CSS = `
  @page{size:A4 portrait;margin:11mm 10mm}*{box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact}
  body{margin:0;font-family:"Pretendard","Malgun Gothic","Apple SD Gothic Neo",sans-serif;color:#15181f;font-size:12px;line-height:1.5;letter-spacing:-.01em;font-variant-numeric:tabular-nums}
  header{display:flex;justify-content:space-between;align-items:flex-end;gap:12px;padding-bottom:9px;border-bottom:2.5px solid #15181f;margin-bottom:12px}
  header h1{margin:0;font-size:19px;font-weight:800;letter-spacing:-.03em}header .who{display:inline-block;margin-top:5px;padding:2px 10px;border-radius:6px;background:#15181f;color:#fff;font-size:14px;font-weight:700}
  header .meta{text-align:right;font-size:11px;line-height:1.6;color:#4b5263}header .meta b{color:#15181f;font-weight:700}
  table.sum{width:100%;border-collapse:collapse;margin-bottom:14px;border:2px solid #15181f}
  table.sum th,table.sum td{border:1px solid #c3c8d1;padding:5px 4px;text-align:center;vertical-align:middle}
  table.sum thead th{font-size:11px;font-weight:700;line-height:1.3;word-break:keep-all;color:#2a2f3a}
  table.sum thead tr:first-child th{font-size:12px;font-weight:800;padding:6px 4px}
  table.sum thead th.c0{background:#e4e7ec;color:#15181f;font-size:12px}
  table.sum .b1{background:#e6edfb}table.sum thead tr:first-child .b1{background:#cfdcf7;color:#173a8a}
  table.sum .b2{background:#fdeee2}table.sum thead tr:first-child .b2{background:#f9d9c2;color:#8a3510}
  table.sum thead tr:last-child th{border-bottom:2px solid #15181f}
  table.sum .gs{border-left:2px solid #15181f}
  table.sum tbody th{text-align:left;padding-left:9px;font-weight:700;font-size:12.5px;white-space:nowrap;background:#fafbfc}
  table.sum tbody td{font-size:12.5px}table.sum tbody tr:nth-child(even) td{background:#f7f8fa}
  table.sum tbody tr.bad th,table.sum tbody tr.mid th{box-shadow:inset 3px 0 0 var(--tc)}tr.bad{--tc:#c4271b}tr.mid{--tc:#d97706}
  table.sum td.k{font-weight:800;color:#15181f}table.sum td.hot{font-weight:800;color:#b23e0c}table.sum td.dim{color:#6b7280}
  .tag{display:inline-block;white-space:nowrap;padding:1px 8px;border-radius:99px;font-size:11px;font-weight:700;line-height:1.5;border:1px solid transparent}
  .tag.bad{background:#fde3e1;color:#a61b10;border-color:#f3a7a0}.tag.mid{background:#fdf0d5;color:#9a4a06;border-color:#f2c77c}.tag.ok{background:#e3f4e8;color:#13703a;border-color:#9fd7b1}.tag.fine{background:#e6edfb;color:#1b45b5;border-color:#a9bff0}
  section.subj{break-inside:avoid;page-break-inside:avoid;margin-bottom:11px;border:1px solid #c3c8d1;border-radius:8px;overflow:hidden}
  section.subj h2{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin:0;padding:7px 11px;font-size:14px;font-weight:800;background:#f1f3f6;border-bottom:1px solid #c3c8d1;box-shadow:inset 4px 0 0 var(--tc,#8a8f99)}
  section.subj.bad h2{--tc:#c4271b}section.subj.mid h2{--tc:#d97706}section.subj.ok h2{--tc:#16a34a}section.subj.fine h2{--tc:#2f5fd0}
  section.subj h2 small{margin-left:auto;font-size:11px;font-weight:500;color:#3d4350}section.subj h2 small b{color:#15181f;font-weight:700}
  .g3{display:grid;grid-template-columns:1.1fr 1.1fr 1fr;gap:0}
  .box{padding:8px 11px 9px;background:#fff;border-left:1px solid #dde1e7}.box:first-child{border-left:0}.sumbox{background:#fff8f2}
  .box h3{display:flex;align-items:center;gap:6px;margin:0 0 5px;padding-bottom:5px;border-bottom:1px solid #15181f;font-size:12px;font-weight:800}
  .box h3 em{margin-left:auto;font-style:normal;font-size:11.5px;font-weight:800;color:#15181f}
  .box h3 i{width:9px;height:9px;border-radius:2px;display:inline-block}.box h3 i.k1{background:#2f5fd0}.box h3 i.k2{background:#16a34a}.box h3 i.k3{background:#d9570f}
  .box ul{list-style:none;margin:0;padding:0}.box li{display:grid;grid-template-columns:1fr auto auto;gap:6px;align-items:center;padding:3px 0;border-bottom:1px solid #eceef2}.box li:last-child{border-bottom:0}
  .box li small{font-size:10.5px;color:#3d4350;background:#f1f3f6;border-radius:4px;padding:0 5px}.box li b{font-weight:700}
  .box .none{margin:0;color:#6b7280}.box .cut{margin:6px 0 0;padding:4px 7px;border-left:2px solid #d97706;background:#fdf6ea;font-size:11px;color:#5b3a07}
  dl{display:grid;grid-template-columns:1fr auto;gap:3px 0;margin:0}dt{color:#3d4350}dd{margin:0;padding-left:8px;text-align:right;font-weight:700}
  dt.minus,dd.minus{color:#13703a}dt.res,dd.res{margin-top:2px;padding-top:5px;border-top:1.5px solid #15181f;font-weight:800}dd.res{color:#b23e0c;font-size:14px}
  footer{margin-top:8px;padding-top:6px;border-top:1px solid #c3c8d1;font-size:10.5px;color:#4b5263}
  table.sum small.ov{display:block;margin-top:1px;font-size:10px;font-weight:700;color:#9a4a06}dt.dim,dd.dim{color:#6b7280;font-weight:500}dt.ov,dd.ov{color:#9a4a06}
  .rp{break-after:page;page-break-after:always}.rp:last-child{break-after:auto;page-break-after:auto}
  @media screen{body{background:#e5e7eb;padding:16px}.rp{background:#fff;max-width:800px;margin:0 auto 20px;padding:20px 22px}}
`;
// 현황 보고서 인쇄: 한 명이든 여러 명이든 한 파일로(학생마다 새 쪽)
function printReports(pages, title) {
  const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const w = printFrame(); if (!w) return;
  w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title><link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/static/pretendard.css"><style>${REPORT_CSS}</style></head><body>${pages.join("")}
  <script>window.onload=()=>{const go=()=>window.print();(document.fonts&&document.fonts.ready?Promise.race([document.fonts.ready,new Promise(r=>setTimeout(r,1500))]):Promise.resolve()).then(go)}</script></body></html>`);
  w.document.close();
}
const printStudentReport = args => printReports([reportHtml(args)], `${args.who} 예방지도·추가학습 현황`);
// 현황 보고서에 쓰는 학생 한 명의 과목 줄(학생별로 만들기 화면과 같은 계산)
function reportRowsFor({ data, sid, info, subjects, linkRate }) {
  const keyOfSubj = s => subjects.find(x => sameSubject(x, s)) || s;
  return (info[sid]?.list || []).map(({ row, st }) => { const key = keyOfSubj(row.subject); const max = Number(data.maxHours?.[key]) || creditOf(row) * 3; const prog = progFor(data.programs?.[sid], row.subject, max); const ss = subjSessions(data.sessions, key);
    const cap = Math.floor((max * linkRate) / 100); const got = sessionHours(ss, sid).total; return { key, row, st, max, cap, goal: cap, prog, got, room: Math.max(minOne(st, got), cap - prog - got), saved: ss.filter(x => x.attend?.[sid]) }; });
}
// 과목별 총괄표 모음(별도 파일): 과목마다 한 장(원본 양식: 순번·학번·이름·보충 과제·정서적지원·학습멘토링·기초학력 연계·총계)
function summaryList({ data, subjects, sids, nameOf }) {
  return subjects.map(subject => {
    const sessions = subjSessions(data.sessions, subject);
    const inSubj = sids.filter(sid => (data.students[sid].subjects || []).some(r => sameSubject(r.subject, subject)));
    const credit = creditOf((data.students[inSubj[0]]?.subjects || []).find(r => sameSubject(r.subject, subject)));
    const rows = inSubj.map(sid => ({ sid, name: nameOf(sid), ...partOf({ data, subject, sessions, sid, credit }) })).filter(r => r.total > 0);
    return { subject, credit, online: sessions.some(s => s.method === "온라인 콘텐츠"), rows };
  }).filter(x => x.rows.length);
}
function printSummaries(list, { year, sem }) {
  const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const w = printFrame(); if (!w) return;
  const page = x => `<section class="pg sumpg"><h1 class="sum">${year}학년도 ${sem}학기 ( ${esc(x.subject)} ) 예방지도 참여시수 총괄표</h1>
  <table><thead><tr><th>순번</th><th>학번</th><th>이름</th><th>보충 과제</th>${x.online ? "<th>온라인 콘텐츠</th>" : ""}<th>정서적지원</th><th>학습멘토링</th><th>기초학력<br>연계</th><th>총계</th></tr></thead>
  <tbody>${x.rows.map((r, k) => `<tr><td>${k + 1}</td><td>${esc(r.sid)}</td><td class="nm">${esc(r.name)}</td><td>${r.sup}</td>${x.online ? `<td>${r.on}</td>` : ""}<td>${r.emo}</td><td>${r.men}</td><td>${r.base}</td><td><b>${r.total}</b></td></tr>`).join("")}</tbody></table>
</section>`;
  w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${year}학년도 ${sem}학기 예방지도 참여시수 총괄표(과목별)</title><style>${BOOK_CSS}</style></head><body>${list.map(page).join("")}<script>window.onload=()=>window.print()</script></body></html>`);
  w.document.close();
}
async function downloadSummaries(list, { year, sem }) {
  const mod = await import("xlsx"); const XLSX = mod.default?.utils ? mod.default : mod;
  const wb = XLSX.utils.book_new(); const used = new Set();
  list.forEach(x => {
    const head = ["순번", "학번", "이름", "보충 과제", ...(x.online ? ["온라인 콘텐츠"] : []), "정서적지원", "학습멘토링", "기초학력 연계", "총계"];
    const aoa = [[`${year}학년도 ${sem}학기 ( ${x.subject} ) 예방지도 참여시수 총괄표`], [], head, ...x.rows.map((r, k) => [k + 1, r.sid, r.name, r.sup, ...(x.online ? [r.on] : []), r.emo, r.men, r.base, r.total])];
    const ws = XLSX.utils.aoa_to_sheet(aoa); ws["!cols"] = head.map((h, i) => ({ wch: i === 2 ? 14 : i === 1 ? 10 : Math.max(9, 2 * h.length + 2) })); ws["!merges"] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: head.length - 1 } }];
    let name = String(x.subject).replace(/[\\/?*[\]:]/g, " ").slice(0, 31) || "과목"; let n = 2; while (used.has(name)) name = `${name.slice(0, 28)}(${n++})`; used.add(name);
    XLSX.utils.book_append_sheet(wb, ws, name);
  });
  const scope = list.length === 1 ? list[0].subject : "과목별";
  XLSX.writeFile(wb, `${year}학년도 ${sem}학기 예방지도 총괄표 ${scope}.xlsx`.replace(/[\\/:*?"<>|]/g, " "));
}
// 인쇄·엑셀과 같은 자료를 사용해 교수부 프로그램 세 항목을 각각 표시한다.
async function downloadSummaryHwpx(list, books, { year, sem, part = "sum", label = "" }) {
  const { buildAddBookHwpx } = await import("./addBookHwpx.js");
  const res = await fetch("/forms/addbook-template.hwpx"); if (!res.ok) throw new Error("한글 양식을 불러오지 못했어요");
  const tpl = await res.arrayBuffer();
  // 교사별 묶음은 인쇄 순서를 그대로 유지한다. 비슷한 과목명으로 다시 묶지 않는다.
  const subjects = part === "book" ? books.map(b => ({
    year, sem, subject: b.subject, books: [attendanceBook(b)],
  })) : list.map(x => ({ year, sem, subject: x.subject, sum: { rows: x.rows, online: x.online } }));
  const bytes = await buildAddBookHwpx(tpl, subjects, part);
  const url = URL.createObjectURL(new Blob([bytes], { type: "application/hwp+zip" }));
  const el = document.createElement("a"); el.href = url; el.download = `${year}학년도 ${sem}학기 ${label ? `${label} ` : subjects.length === 1 ? `${subjects[0].subject} ` : `${subjects.length}과목 `}${part === "book" ? "예방지도 출석부" : "예방지도 참여시수 총괄표"}.hwpx`.replace(/[\\/:*?"<>|]/g, " ");
  document.body.appendChild(el); el.click(); el.remove(); setTimeout(() => URL.revokeObjectURL(url), 4000);
}
function printBooks(list, title) {
  const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const w = printFrame(); if (!w) return;
  w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title><style>${BOOK_CSS}</style></head><body>
  ${list.map(b => bookHtml(b)).join("")}
  <script>window.onload=()=>window.print()</script></body></html>`);
  w.document.close();
}

const CSS = `
.kpa{--ka:var(--kdn-accent,#ea580c);--kl:var(--kdn-line,#e5e7eb);--ks:var(--kdn-surface,#fff);--ks2:var(--kdn-surface-2,#f4f5f7);--ki:var(--kdn-ink,#111827);--kis:var(--kdn-ink-soft,#4b5563);--km:var(--kdn-muted,#6b7280);
  --bad:#dc2626;--bad-bg:color-mix(in srgb,#dc2626 9%,var(--ks));--mid:#c2410c;--mid-bg:color-mix(in srgb,#f59e0b 12%,var(--ks));--good:#15803d;--good-bg:color-mix(in srgb,#16a34a 10%,var(--ks));--info:#2563eb;
  display:grid;grid-template-columns:minmax(0,1fr);gap:16px;min-width:0;max-width:100%;font-size:14px;line-height:1.5;color:var(--ki);font-variant-numeric:tabular-nums;letter-spacing:-.005em}
[data-kd-ui="dark"] .kpa,.dark .kpa{--bad:#f87171;--mid:#fbbf24;--good:#4ade80;--info:#60a5fa}
.kpa b{font-weight:800}
.kpa .nil{display:flex;align-items:center;gap:8px;margin:0;padding:16px;border-radius:12px;background:var(--ks2);color:var(--kis)}
.room-min{display:inline-flex;align-items:center;height:24px;padding:0 9px;border-radius:999px;background:#fff4e0;color:#a15c00;font-size:13px;font-weight:700;white-space:nowrap;cursor:help}
.kpa-hd{display:grid;gap:12px;background:transparent}
.kpa-hd .band{display:grid;gap:16px;padding:18px 22px 18px;border-radius:18px;background:radial-gradient(520px 200px at 100% 0%,rgba(14,124,134,.42),transparent),#1d1f26;color:#eef3f3}
.kpa-hd .top{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px 16px}
.kpa-hd .ey{padding:3px 10px;border-radius:999px;background:rgba(255,255,255,.12);font-size:13px;font-weight:700;color:#a8e6ea}
.kpa-hd .ctl{display:flex;flex-wrap:wrap;align-items:center;gap:8px}
.kpa-hd .kpa-ctl{display:flex;flex-wrap:nowrap;align-items:center;gap:8px}
.kpa-hd .kpa-ctl .seg{display:inline-flex;padding:3px;border-radius:10px;background:rgba(255,255,255,.08);box-shadow:inset 0 0 0 1px rgba(255,255,255,.14)}
.kpa-hd .kpa-ctl .seg button{height:30px;padding:0 12px;border:0;border-radius:8px;background:transparent;color:#c9d4d6;font:inherit;font-size:13.5px;font-weight:700;cursor:pointer;transition:background-color .15s ease,color .15s ease}
.kpa-hd .kpa-ctl .seg button[aria-pressed="true"]{background:#3cc6cf;color:#0c2426}
.kpa-hd .kpa-ctl label.dt{display:inline-flex;grid-auto-flow:unset;align-items:center;gap:7px;height:36px;padding:0 6px 0 12px;border:0;border-radius:10px;background:rgba(255,255,255,.08);box-shadow:inset 0 0 0 1px rgba(255,255,255,.14);color:#c9d4d6}
.kpa-hd .kpa-ctl label.dt span{font-size:13px;font-weight:700;color:#c9d4d6}
.kpa-hd .kpa-ctl label.dt input{height:28px;padding:0 4px;border:0;background:transparent;color:#fff;font:inherit;font-size:14px;font-weight:700;color-scheme:dark;font-variant-numeric:tabular-nums}
.kpa-hd .kpa-pills{display:flex;gap:6px}
.kpa-hd .kpa-pill{height:36px;padding:0 12px;display:inline-flex;align-items:center;gap:6px;border:1px solid;border-radius:10px;font-size:13.5px;font-weight:700;background:transparent!important;border-color:rgba(255,255,255,.22)!important;color:#eef3f3!important}
.kpa-hd .kpa-pill.on{background:#fff!important;color:#1f2430!important}
.kpa-hd .kpa-pill svg{color:#3cc6cf!important}.kpa-hd .kpa-pill:hover{background:rgba(255,255,255,.1)!important}
.kpa-hd .mid{display:grid;grid-template-columns:auto minmax(0,1fr);align-items:end;gap:28px}
.kpa-hd .left{display:grid;gap:2px}
.kpa-hd .left small{font-size:13px;font-weight:700;color:#a7b4b6}
.kpa-hd .left>div{display:flex;align-items:baseline;gap:3px}
.kpa-hd .left b{font-size:48px;font-weight:800;line-height:1;color:#fff;letter-spacing:-.02em;font-variant-numeric:tabular-nums}
.kpa-hd .left span{font-size:18px;font-weight:700;color:#fff}
.kpa-hd .nums{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));margin:0;border-radius:12px;background:rgba(255,255,255,.06);box-shadow:inset 0 0 0 1px rgba(255,255,255,.12)}
.kpa-hd .nums div{display:grid;justify-items:center;gap:2px;padding:10px 6px}
.kpa-hd .nums div+div{box-shadow:inset 1px 0 0 rgba(255,255,255,.12)}
.kpa-hd .nums dt{font-size:13px;font-weight:600;color:#c3cdcf}
.kpa-hd .nums dd{margin:0;font-size:22px;font-weight:800;color:#fff;font-variant-numeric:tabular-nums}
.kpa-hd .nums dd small{margin-left:2px;font-size:13px;font-weight:600;color:#a7b4b6}
.kpa-hd .nums dd.dt{font-size:17px}
.kpa-hd .nums .bad dd{color:#ff9a9a}.kpa-hd .nums .warn dd{color:#ffd27a}
.kpa-hd .prog{display:flex;align-items:center;gap:10px;font-size:13px;color:#a7b4b6;white-space:nowrap}
.kpa-hd .prog i{display:block;flex:1;height:6px;border-radius:999px;background:rgba(255,255,255,.14);overflow:hidden}
.kpa-hd .prog u{display:block;height:100%;border-radius:999px;background:#3cc6cf}
.kpa-hd .kpa-steps{border-radius:14px}
@media (max-width:980px){.kpa-hd .mid{grid-template-columns:1fr}.kpa-hd .nums{grid-template-columns:repeat(3,minmax(0,1fr))}.kpa-hd .nums div:nth-child(4){box-shadow:none}.kpa-hd .nums div:nth-child(n+4){box-shadow:inset 0 1px 0 rgba(255,255,255,.12)}}
@media (prefers-reduced-motion:reduce){.kpa-hd .kpa-ctl .seg button{transition:none}}
.kpa-head{display:flex;flex-wrap:wrap;align-items:flex-end;justify-content:space-between;gap:12px 16px}
.kpa-title{display:grid;gap:4px;min-width:0}.kpa-title b{font-size:20px;letter-spacing:-.02em}.kpa-title span{font-size:13px;color:var(--kis)}
.kpa-meta{display:flex;flex-wrap:wrap;gap:8px;align-items:stretch}
.kpa-meta label,.kpa-meta .big{display:grid;gap:4px;align-content:start;padding:8px 12px;border-radius:12px;background:var(--ks);border:1px solid var(--kl)}
.kpa-meta span{font-size:12px;font-weight:700;color:var(--km)}.kpa-meta .big b{font-size:24px;line-height:34px;color:var(--ka)}
.kpa select,.kpa input[type=date],.kpa input[type=number],.kpa input:not([type]){height:34px;border-radius:8px;border:1px solid var(--kl);background:var(--ks);color:var(--ki);font:inherit;font-size:13px;padding:0 8px;min-width:0}
.kpa select:focus-visible,.kpa input:focus-visible,.kpa button:focus-visible{outline:2px solid var(--ka);outline-offset:1px}
.kpa-steps{display:grid;grid-auto-flow:column;grid-auto-columns:minmax(0,1fr);border:1px solid var(--kl);border-radius:14px;overflow:hidden;background:var(--ks)}
.kpa-steps button{position:relative;display:flex;align-items:center;gap:10px;min-width:0;padding:12px 14px;border:0;border-left:1px solid var(--kl);background:transparent;color:var(--kis);font:inherit;text-align:left;cursor:pointer;transition:background .15s}
.kpa-steps button:first-child{border-left:0}.kpa-steps button:hover{background:var(--ks2)}
.kpa-steps i{flex:none;width:26px;height:26px;border-radius:99px;display:grid;place-items:center;font-style:normal;font-weight:800;font-size:13px;background:var(--ks2);color:var(--km);border:1px solid var(--kl)}
.kpa-steps span{display:grid;gap:1px;min-width:0}.kpa-steps b{font-size:14px;color:var(--ki)}.kpa-steps small{font-size:12px;color:var(--km);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.kpa-steps button.on{background:color-mix(in srgb,var(--ka) 8%,var(--ks));box-shadow:inset 0 -3px 0 var(--ka)}.kpa-steps button.on i{background:var(--ka);border-color:var(--ka);color:#fff}.kpa-steps button.on b{color:var(--ka)}
.kpa-next{display:flex;justify-content:flex-end;padding-right:72px}
.kpa-next button{display:inline-flex;align-items:center;gap:6px;height:38px;padding:0 16px;border-radius:10px;border:1px solid var(--ka);background:var(--ks);color:var(--ka);font:inherit;font-size:14px;font-weight:800;cursor:pointer}
.kpa-help{margin:0;font-size:13px;line-height:1.6;color:var(--kis)}.kpa-help b{color:var(--ki)}
.kpa-card{border:1px solid var(--kl);border-radius:14px;background:var(--ks);padding:14px 16px}.kpa-card.scroll{overflow:auto;padding:0}
.kpa-card-h{display:flex;flex-wrap:wrap;gap:4px 10px;align-items:baseline;margin-bottom:10px}.kpa-card-h b{font-size:16px}.kpa-card-h small{color:var(--km);font-size:13px}
.kpa-acts{margin-left:auto;display:inline-flex;flex-wrap:wrap;align-items:center;gap:8px}
.kpa-wz{display:grid;gap:12px}
.kpa-wz-steps{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px}
.kpa-wz-steps button{display:flex;align-items:center;gap:10px;width:100%;padding:10px 14px;border:1px solid var(--kl);border-radius:12px;background:var(--ks);color:var(--kis);font:inherit;text-align:left;cursor:pointer;transition:border-color .15s,background .15s,transform .12s}
.kpa-wz-steps button:hover:not(:disabled){border-color:var(--kis)}.kpa-wz-steps button:active:not(:disabled){transform:scale(.99)}.kpa-wz-steps button:disabled{opacity:.5;cursor:default}
.kpa-wz-steps i{display:inline-grid;place-items:center;flex:none;width:26px;height:26px;border-radius:99px;background:var(--ks2);font-style:normal;font-size:13px;font-weight:800;color:var(--kis)}
.kpa-wz-steps span{display:grid;gap:1px}.kpa-wz-steps b{font-size:15px;color:var(--ki)}.kpa-wz-steps small{font-size:13px;color:var(--km)}
.kpa-wz-steps button.on{border-color:var(--ka);background:color-mix(in srgb,var(--ka) 6%,var(--ks))}.kpa-wz-steps button.on i{background:var(--ka);color:#fff}
.kpa-wz-cls{display:grid;grid-template-columns:repeat(auto-fill,minmax(170px,1fr));gap:8px}
.kpa-wz-cls button{display:grid;gap:4px;justify-items:start;padding:12px 14px;border:1px solid var(--kl);border-radius:12px;background:var(--ks);color:var(--ki);font:inherit;text-align:left;cursor:pointer;transition:border-color .15s,transform .12s}
.kpa-wz-cls button:hover{border-color:var(--ka)}.kpa-wz-cls button:active{transform:scale(.98)}.kpa-wz-cls b{font-size:18px}.kpa-wz-cls small{font-size:13px;color:var(--km)}
.kpa-wz-cls .ct{display:flex;flex-wrap:wrap;gap:4px}.kpa-wz-cls em{font-style:normal;font-size:13px;font-weight:700;padding:1px 8px;border-radius:99px;background:var(--ks2);color:var(--kis)}.kpa-wz-cls em.a{background:var(--bad-bg);color:var(--bad)}.kpa-wz-cls em.p{background:var(--mid-bg);color:var(--mid)}
.kpa-wz-two{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}@media(max-width:820px){.kpa-wz-two,.kpa-wz-steps{grid-template-columns:1fr}}
.kpa-wz-two .col{border:1px solid var(--kl);border-radius:12px;padding:12px 14px;border:1px solid color-mix(in srgb,var(--mid) 45%,var(--kl))}.kpa-wz-two .col.a{border-top-color:var(--bad)}
.kpa-wz-two h4{display:flex;align-items:baseline;gap:8px;margin:0 0 8px;font-size:16px}.kpa-wz-two h4 small{font-size:13px;font-weight:500;color:var(--km)}.kpa-wz-two h4 em{margin-left:auto;font-style:normal;font-size:14px;font-weight:800}
.kpa-wz-two ul{list-style:none;margin:0;padding:0}.kpa-wz-two li{display:grid;grid-template-columns:auto 1fr;gap:2px 10px;padding:8px 0;border-top:1px solid var(--kl)}.kpa-wz-two li:first-child{border-top:0}
.kpa-wz-two li b{font-size:14px}.kpa-wz-two li span{font-size:14px;color:var(--kis)}.kpa-wz-two li small{grid-column:1/-1;font-size:13px;color:var(--km)}.kpa-wz-two .none{margin:0;font-size:14px;color:var(--km)}
.kpa-wz-nav{display:flex;justify-content:space-between;gap:8px;margin-top:12px}
.kpa .kpa-wz-table td.l,.kpa .kpa-wz-table th.l{text-align:left!important}.kpa .kpa-wz-table th,.kpa .kpa-wz-table td{white-space:nowrap}.kpa .kpa-wz-table td.l{white-space:normal;min-width:200px}.kpa .kpa-wz-table td.l .tag{white-space:nowrap}.kpa-wz-table td.l .tag{margin:2px 4px 2px 0}.kpa-wz-table .muted{font-size:13px;color:var(--km)}
.kpa .kpa-seg button small{font-size:11px;font-weight:600;color:var(--km)}.kpa .kpa-seg button.on small{color:inherit;opacity:.85}
.kpa-wz-table tr.t-add th{box-shadow:inset 3px 0 0 var(--bad)}.kpa-wz-table tr.t-prev th{box-shadow:inset 3px 0 0 var(--mid)}
.kpa-legend2 i.ov{background:var(--bad)}.kpa .kpa-st.book3 .fill1 .track{flex:none;width:84px}.kpa .kpa-st.book3 .track .ov{background:var(--bad)}.kpa .kpa-st.book3 .track .cap{position:absolute;top:-3px;bottom:-3px;width:2px;margin-left:-1px;background:var(--ki);border-radius:1px}.kpa .kpa-st.book3 .track.is-over{overflow:visible}
.kpa .kpa-st.book3 .num{min-width:46px;text-align:left}.kpa .kpa-st.book3 .num small.ovn{display:inline-block;min-width:22px;margin-left:5px;font-size:12px;font-weight:800;color:var(--bad)}
.kpa .calc dt.dim,.kpa .calc dd.dim{color:var(--km);font-weight:500}.kpa .calc dt.over,.kpa .calc dd.over{color:var(--mid)}
.kpa .kpa-row .fld .auto{font-weight:600;color:var(--ka)}.kpa .kpa-row .fld .kpa-tp{min-width:180px}
.kpa-ups{display:grid;grid-template-columns:repeat(auto-fit,minmax(250px,1fr));gap:10px}
.kpa-up{display:grid;grid-template-columns:auto 1fr;gap:8px 12px;padding:14px 16px;border-radius:14px;border:1.5px dashed var(--kl);background:var(--ks);cursor:pointer;transition:border-color .15s}
.kpa-up:hover{border-color:var(--ka)}.kpa-up .no{grid-row:span 2;width:28px;height:28px;border-radius:99px;display:grid;place-items:center;font-weight:800;font-size:13px;background:var(--ks2);color:var(--kis)}
.kpa-up .tx{display:grid;gap:4px}.kpa-up .tx b{font-size:15px}.kpa-up .tx small{font-size:13px;line-height:1.55;color:var(--kis)}.kpa-up .tx em{font-style:normal;font-size:12px;font-weight:700;color:var(--good)}
.kpa-up .bt{justify-self:start;display:inline-flex;align-items:center;gap:6px;height:32px;padding:0 12px;border-radius:8px;border:1px solid var(--kl);background:var(--ks);font-size:13px;font-weight:700}
.kpa-up.done{border-style:solid;border-color:color-mix(in srgb,var(--good) 40%,var(--kl))}.kpa-up.done .no{background:var(--good);color:#fff}
.kpa-msg{margin:0;padding:8px 12px;border-radius:10px;background:var(--ks2);font-size:13px;color:var(--kis)}
.kpa-tw{overflow-x:auto;margin:0 -4px;padding:0 4px}.kpa .kpa-table{width:100%;border-collapse:collapse;font-size:13px}
.kpa .kpa-table th,.kpa .kpa-table td{padding:10px 12px;border:0;border-top:1px solid var(--kl);text-align:left;background:transparent;vertical-align:middle;font-weight:500}
.kpa .kpa-table thead th{border-top:0;font-size:12px;font-weight:700;color:var(--km);background:var(--ks2)}
.kpa .kpa-table tbody th{font-weight:800;white-space:nowrap}.kpa .kpa-table :is(th,td){text-align:left!important}.kpa .kpa-table td:last-child{width:1%;text-align:right!important}.kpa .kpa-table .empty{text-align:center;color:var(--km)}
.kpa .pill{display:inline-flex;align-items:center;gap:4px;padding:3px 10px;border-radius:99px;font-size:12px;font-weight:700;white-space:nowrap}.kpa .pill.k-ok{background:var(--good-bg);color:var(--good)}.kpa .pill.k-no{background:var(--ks2);color:var(--km)}
.kpa-x{display:inline-flex;align-items:center;gap:4px;min-height:28px;padding:0 6px;border:0;border-radius:8px;background:transparent;color:var(--km);cursor:pointer;font:inherit;font-size:13px;white-space:nowrap;transition:color .15s,background .15s}.kpa-x:hover{background:var(--bad-bg)}.kpa-x:hover{color:var(--bad)}
.kpa-btn{display:inline-flex;align-items:center;gap:6px;height:36px;padding:0 14px;border-radius:10px;border:1px solid var(--kl);background:var(--ks);color:var(--ki);font:inherit;font-size:13px;font-weight:700;cursor:pointer;white-space:nowrap}.kpa-btn:hover{border-color:var(--ka)}
.kpa-btn.pri{background:var(--ka);border-color:var(--ka);color:#fff}.kpa-btn:disabled{opacity:.45;cursor:not-allowed}
.kpa-sum{display:flex;flex-wrap:wrap;gap:8px;align-items:stretch}.kpa-sum .s{display:grid;gap:2px;min-width:120px;padding:10px 14px;border-radius:12px;background:var(--ks);border:1px solid var(--kl)}
.kpa-sum .s b{font-size:24px;line-height:1.15}.kpa-sum .s span{font-size:12px;color:var(--km);font-weight:700}
.kpa-sum .s.is-bad{border-color:color-mix(in srgb,var(--bad) 35%,var(--kl))}.kpa-sum .s.is-bad b{color:var(--bad)}.kpa-sum .s.is-mid{border-color:color-mix(in srgb,var(--mid) 35%,var(--kl))}.kpa-sum .s.is-mid b{color:var(--mid)}
.kpa-sum .tools{margin-left:auto;display:flex;flex-wrap:wrap;gap:10px;align-items:center}.kpa .ck{display:inline-flex;gap:6px;align-items:center;font-size:13px;font-weight:700;color:var(--kis)}
.kpa-stu{border:1px solid var(--kl);border-radius:14px;background:var(--ks);padding:14px 16px;display:grid;gap:10px}
.kpa-stu header{display:flex;align-items:center;gap:8px}.kpa-stu header b{font-size:16px}.kpa-stu header em{font-style:normal;padding:2px 9px;border-radius:99px;font-size:12px;font-weight:700}
.kpa-stu header em.bad{background:var(--bad-bg);color:var(--bad)}.kpa-stu header em.mid{background:var(--mid-bg);color:var(--mid)}.kpa-stu header em.ok{background:var(--good-bg);color:var(--good)}
.kpa-stu .tiles{display:grid;grid-template-columns:repeat(auto-fill,minmax(190px,1fr));gap:8px}.kpa-stu .tiles:empty{display:none}
.kpa-stu .tile{display:grid;gap:4px;padding:10px 12px;border-radius:12px;border:1px solid var(--kl);background:var(--ks)}
.kpa-stu .tile .sj{font-size:13px;font-weight:700;color:var(--kis);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.kpa-stu .tile .num{display:flex;align-items:baseline;gap:4px}.kpa-stu .tile .num b{font-size:26px;line-height:1.1;color:var(--c)}.kpa-stu .tile .num small{font-size:12px;color:var(--km);font-weight:700}
.kpa-stu .tile .bar{height:4px;border-radius:99px;background:var(--ks2);overflow:hidden}.kpa-stu .tile .bar i{display:block;height:100%;background:var(--c)}
.kpa-stu .tile .sub{font-size:12px;color:var(--km);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.kpa-stu .tile.fine{--c:var(--info)}.kpa-stu .tile.mid{--c:var(--mid);background:var(--mid-bg);border-color:color-mix(in srgb,var(--mid) 35%,var(--kl))}.kpa-stu .tile.bad{--c:var(--bad);background:var(--bad-bg);border-color:color-mix(in srgb,var(--bad) 40%,var(--kl))}
.kpa-stu .oks{display:flex;flex-wrap:wrap;align-items:center;gap:6px}.kpa-stu .oks>span{font-size:12px;font-weight:800;color:var(--good);margin-right:2px}
.kpa-stu .oks em{font-style:normal;font-size:12px;font-weight:700;padding:3px 9px;border-radius:99px;background:var(--ks2);color:var(--kis)}.kpa-stu .oks em small{color:var(--km);font-weight:600}
@media screen{
  .kpa .kpa-entry-sheet{max-height:clamp(275px,47dvh,580px);scrollbar-gutter:stable;scroll-padding-top:78px}
  .kpa .kpa-entry-sheet table.kpa-att thead{position:sticky;top:0;z-index:3;background:var(--ks2)}
  .kpa .kpa-entry-sheet table.kpa-att thead th:not(.st){position:static!important}
  .kpa .kpa-entry-sheet .kpa-att tbody tr[data-current=true]>td{background:color-mix(in srgb,var(--ka) 8%,var(--ks))!important}
  .kpa .kpa-entry-sheet .kpa-att td.fut button{cursor:pointer}
  .kpa .kpa-entry-filters{align-items:end;gap:8px}
  .kpa .kpa-entry-filters>label{display:grid;gap:4px;font-size:12px;font-weight:700;color:var(--kis)}
  .kpa .kpa-entry-filters select,.kpa .kpa-entry-filters input{height:34px;padding:4px 9px;border-radius:6px;border:1px solid var(--kl);background:var(--ks);color:var(--ki);font:inherit}
  .kpa .kpa-entry-filters b{line-height:34px;color:var(--ka)}
  .kpa .kpa-entry-filters>button{margin-left:auto;min-height:34px}
  .kpa .kpa-calendar-area{display:grid;gap:12px;min-width:0;scroll-margin-top:72px}
}
.kpa .kpa-att{border-collapse:separate;border-spacing:0;font-size:12px}
.kpa .kpa-att th,.kpa .kpa-att td{border:0;border-bottom:1px solid var(--kl);border-left:1px solid var(--kl);text-align:center;padding:0;background:var(--ks)}
.kpa .kpa-att thead th{background:var(--ks2);padding:4px 2px;font-weight:700;color:var(--kis);min-width:30px}.kpa .kpa-att thead th small{display:block;font-size:11px;color:var(--km);font-weight:600}
.kpa .kpa-att thead th.wk{font-size:12px;color:var(--ki)}
.kpa .kpa-att th.st{position:sticky;left:0;z-index:1;text-align:left;border-left:0;padding:0 6px;white-space:nowrap;background:var(--ks)}.kpa .kpa-att thead th.st{background:var(--ks2)}
.kpa .kpa-att th.st button{border:0;background:transparent;font:inherit;font-size:13px;font-weight:700;color:var(--ki);cursor:pointer;padding:6px 8px;border-radius:7px}.kpa .kpa-att th.st button.on{background:color-mix(in srgb,var(--ka) 14%,transparent);color:var(--ka)}
.kpa .kpa-att td button{width:30px;height:34px;border:0;background:transparent;font:inherit;font-size:12px;font-weight:800;color:var(--km);cursor:pointer}.kpa .kpa-att td button:not(:disabled):hover{background:var(--ks2)}
.kpa .kpa-att td.abs button{background:var(--bad);color:#fff}.kpa .kpa-att td.part button{width:100%;min-width:max-content;white-space:nowrap;padding:0 4px;font-size:13px;background:#f59e0b;color:#111}.kpa .kpa-att td.ack button{background:#60a5fa;color:#fff}
.kpa .kpa-att td.fut button{font-weight:500}
.kpa .kpa-att .today{box-shadow:inset 0 0 0 2px var(--ka)}.kpa .kpa-att td.n{padding:0 10px}.kpa .kpa-att td.n b{color:var(--bad)}
.kpa-legend{display:flex;flex-wrap:wrap;gap:6px 14px;font-size:12px;color:var(--kis)}.kpa-legend i{display:inline-block;width:12px;height:12px;border-radius:4px;margin-right:5px;vertical-align:-1px}
.kpa-legend .abs{background:var(--bad)}.kpa-legend .part{background:#f59e0b}.kpa-legend .ack{background:#60a5fa}.kpa-legend .fut{display:inline-grid;place-items:center;font-style:normal;font-size:12px;line-height:1;color:var(--km);border:1px solid var(--kl)}
.kpa-cal{display:grid;grid-template-columns:minmax(0,1fr) 260px;gap:12px}@media (max-width:900px){.kpa-cal{grid-template-columns:1fr}}
.kpa-cal-main{border:1px solid var(--kl);border-radius:14px;background:var(--ks);padding:14px}
.kpa-cal-main .h{display:flex;flex-wrap:wrap;align-items:center;gap:10px;margin-bottom:12px}.kpa-cal-main .h small{margin-left:auto;font-size:12px;color:var(--km)}
.kpa-cal-main .nav{display:inline-flex;align-items:center;gap:6px}.kpa-cal-main .nav b{min-width:100px;text-align:center;font-size:16px}
.kpa-cal-main .nav button{width:32px;height:32px;border-radius:8px;border:1px solid var(--kl);background:var(--ks);color:var(--ki);cursor:pointer;display:grid;place-items:center}
.kpa-cal-main .g{display:grid;grid-template-columns:.6fr repeat(5,minmax(0,1fr)) .6fr;gap:4px}
.kpa-cal-main .wd{text-align:center;font-size:12px;font-weight:700;color:var(--kis);padding:2px 0 4px}.kpa-cal-main .wd.we{color:var(--km);opacity:.7}
.kpa-cal-main .day{min-height:56px;display:flex;flex-direction:column;align-items:flex-start;gap:2px;padding:6px 8px;border-radius:9px;border:1px solid var(--kl);background:var(--ks);font:inherit;text-align:left;color:var(--ki);cursor:pointer;min-width:0}
.kpa-cal-main .day:not(:disabled):hover{border-color:var(--ka)}.kpa-cal-main .day:disabled{cursor:default}
.kpa-cal-main .day b{font-size:13px;font-weight:700}.kpa-cal-main .day small{font-size:11px;font-weight:700;line-height:1.3;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.kpa-cal-main .day.wkend{background:transparent;border-color:transparent;color:var(--km);opacity:.6;min-height:0}
.kpa-cal-main .day.off:not(.wkend){background:var(--ks2);border-color:transparent;color:var(--km)}.kpa-cal-main .day.fut{border-style:dashed;color:var(--kis)}
.kpa-cal-main .day.abs{background:var(--bad-bg);border-color:var(--bad);color:var(--bad)}.kpa-cal-main .day.part{background:var(--mid-bg);border-color:#f59e0b;color:var(--mid)}.kpa-cal-main .day.ack{background:color-mix(in srgb,#60a5fa 14%,var(--ks));border-color:#60a5fa;color:var(--info)}
.kpa-cal-main .day.today{box-shadow:0 0 0 2px var(--ka)}.kpa-cal-main .day.base{border-bottom:3px solid var(--ki)}
.kpa-cal-side{border:1px solid var(--kl);border-radius:14px;background:var(--ks);padding:14px;max-height:460px;overflow:auto}.kpa-cal-side>b{font-size:14px}
.kpa-cal-side ul{list-style:none;margin:10px 0 0;padding:0;display:grid;gap:2px}
.kpa-cal-side li{display:grid;grid-template-columns:72px 1fr auto;gap:6px;align-items:center;font-size:12px;padding:6px 4px;border-bottom:1px solid var(--kl)}.kpa-cal-side li:last-child{border-bottom:0}
.kpa-cal-side em{font-style:normal;font-weight:700}.kpa-cal-side em.abs{color:var(--bad)}.kpa-cal-side em.part{color:var(--mid)}.kpa-cal-side em.ack{color:var(--info)}.kpa-cal-side small{color:var(--km);font-size:11px}
.kpa-modal{position:fixed;inset:0;z-index:90;display:grid;place-items:center;background:rgba(15,18,26,.45);padding:16px}
.kpa-modal .box{width:min(460px,100%);display:grid;gap:14px;padding:18px;border-radius:16px;background:var(--ks);color:var(--ki);box-shadow:0 20px 50px rgba(0,0,0,.25)}
.kpa-modal header{display:flex;justify-content:space-between;align-items:center}.kpa-modal header b{font-size:16px}.kpa-modal header button{border:0;background:transparent;color:var(--km);cursor:pointer}
.kpa-modal .opts{display:flex;flex-wrap:wrap;gap:6px}.kpa-modal .opts button,.kpa-modal .per button{height:34px;padding:0 12px;border-radius:8px;border:1px solid var(--kl);background:var(--ks);color:var(--ki);font:inherit;font-size:13px;font-weight:700;cursor:pointer}
.kpa-modal .opts button.on,.kpa-modal .per button.on{background:var(--ki);border-color:var(--ki);color:var(--ks)}.kpa-modal .per{display:flex;flex-wrap:wrap;gap:6px;align-items:center}.kpa-modal .per span{font-size:12px;font-weight:700;color:var(--km);margin-right:4px}
.kpa-modal footer{display:flex;justify-content:flex-end;gap:8px}
.kpa-row{display:flex;flex-wrap:wrap;align-items:flex-end;gap:10px 12px}.kpa-row .hint{color:var(--km);font-size:12px;padding-bottom:9px;flex:1 1 220px}
.kpa-row.add{padding:12px 16px;border-radius:12px;border:1px solid var(--kl);background:var(--ks2)}.kpa-row.add>b{align-self:center;font-size:14px;margin-right:4px}
.kpa .fld{display:grid;gap:4px;font-size:12px;font-weight:700;color:var(--km)}
.kpa-auto{display:grid;gap:12px;padding:14px 16px;border-radius:14px;border:1px solid var(--kl);border:1px solid color-mix(in srgb,var(--ka) 45%,var(--kl));background:var(--ks)}
.kpa-auto .t{display:flex;flex-wrap:wrap;align-items:center;gap:4px 8px;color:var(--ka)}.kpa-auto .t b{font-size:16px;color:var(--ki)}.kpa-auto .t small{flex-basis:100%;font-size:13px;line-height:1.55;color:var(--kis)}
.kpa .kpa-book{border-collapse:separate;border-spacing:0;font-size:12px}
.kpa .kpa-book th,.kpa .kpa-book td{border:0;border-bottom:1px solid var(--kl);border-left:1px solid var(--kl);padding:6px 8px;text-align:center;white-space:nowrap;background:var(--ks)}
.kpa .kpa-book thead th{position:relative;background:var(--ks2);font-weight:700;color:var(--kis);padding-top:8px}.kpa .kpa-book thead th b{font-size:13px;color:var(--ki)}.kpa .kpa-book thead th small{display:block;font-size:11px;font-weight:600;color:var(--km)}
.kpa .kpa-book thead th .del{position:absolute;top:0;right:0;display:grid;place-items:center;width:24px;height:24px;border:0;border-radius:6px;background:transparent;color:var(--km);cursor:pointer;padding:0;opacity:.55;transition:opacity .15s,background .15s,color .15s}.kpa .kpa-book thead th .del:hover{background:var(--bad-bg);color:var(--bad)}.kpa .kpa-book thead th:hover .del{opacity:1}
.kpa .kpa-book th.st{position:sticky;left:0;z-index:1;text-align:left;border-left:0;font-size:13px;font-weight:700}.kpa .kpa-book thead th.st{background:var(--ks2)}
.kpa .kpa-book td b{font-size:13px}
.kpa .kpa-book .chk{width:24px;height:24px;border-radius:6px;border:1.5px solid var(--kl);background:var(--ks);color:#fff;cursor:pointer;display:inline-grid;place-items:center}.kpa .kpa-book .chk.on{background:#16a34a;border-color:#16a34a}
.kpa .kpa-book td.absd{background:var(--bad-bg);color:var(--bad);font-weight:700}
.kpa .kpa-book td.st-bad b{color:var(--bad)}.kpa .kpa-book td.st-mid b{color:var(--mid)}.kpa .kpa-book td.st-ok b{color:var(--good)}
.kpa .empty{display:flex;align-items:center;gap:8px;justify-content:center;margin:0;padding:18px;color:var(--km);font-size:13px}
.kpa .kpa-table td.empty{display:table-cell;width:auto!important;text-align:center!important;padding:22px;font-size:14px}
/* 채우기 설정: 줄이 바뀌어도 둘째 줄이 첫 칸과 같은 왼쪽 선에서 시작하게('채우기' 이름은 왼쪽 고정 칸) */
@media (min-width:641px){.kpa .kpa-tbin{position:relative;padding-left:84px!important}.kpa .kpa-tbin .t{position:absolute;left:16px;top:35px;margin:0;line-height:38px}.kpa .kpa-sbh .kpa-tbin{padding-left:84px!important}.kpa .kpa-sbh .kpa-tbin .t{top:35px}}
/* 담당 교사(과목별): 왼쪽 과목 목록 + 오른쪽 단계 패널 */
.kpa-tw2{display:grid;gap:12px}
.kpa-tw2-prog{display:flex;align-items:center;gap:14px}.kpa-tw2-prog b{flex:none;font-size:14px;font-weight:800;color:var(--ki)}
.kpa-tw2-prog .bar{flex:1 1 auto;height:8px;border-radius:99px;background:var(--ks2);overflow:hidden}.kpa-tw2-prog .bar i{display:block;height:100%;border-radius:99px;background:var(--ka);transition:width .4s ease}
.kpa-tw2-body{display:grid;grid-template-columns:minmax(220px,280px) minmax(0,1fr);gap:14px;align-items:start}
.kpa-tw2-list{display:grid;gap:4px;margin:0;padding:6px;list-style:none;border:1px solid var(--kl);border-radius:14px;background:var(--ks);max-height:560px;overflow-y:auto}
.kpa-tw2-list button{display:flex;align-items:center;gap:10px;width:100%;min-height:48px;padding:6px 10px;border:0;border-radius:10px;background:transparent;font:inherit;text-align:left;cursor:pointer;color:var(--ki);transition:background .15s}
.kpa-tw2-list button:hover{background:var(--ks2)}.kpa-tw2-list button.on{background:color-mix(in srgb,var(--ka) 10%,var(--ks));box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--ka) 45%,var(--kl))}
.kpa-tw2-list .ic{display:inline-grid;place-items:center;flex:none;width:22px;height:22px;border-radius:50%;border:1.5px dashed var(--kl);font-size:13px;font-weight:800;color:var(--km)}
.kpa-tw2-list .ic.ok{border:0;background:color-mix(in srgb,#16a34a 16%,transparent);color:#15803d}.kpa-tw2-list .ic.mix{border:0;background:color-mix(in srgb,#2563eb 14%,transparent);color:#1d4ed8}
.kpa-tw2-list .tx{display:grid;min-width:0;line-height:1.3}.kpa-tw2-list .tx b{font-size:14.5px;font-weight:700;word-break:keep-all;overflow-wrap:anywhere}.kpa-tw2-list .tx small{font-size:13px;color:var(--kis);word-break:keep-all}
.kpa-tw2-panel{display:grid;gap:12px;padding:16px 18px;border:1px solid var(--kl);border-radius:14px;background:var(--ks)}
.kpa-tw2-panel .hd{display:flex;align-items:center;gap:10px;padding-bottom:12px;border-bottom:1px solid var(--kl)}.kpa-tw2-panel .hd>b{font-size:18px;font-weight:800;color:var(--ki)}.kpa-tw2-panel .hd>span{font-size:13.5px;font-weight:700;color:var(--kis)}
.kpa-tw2-panel .hd .nav{display:flex;gap:6px;margin-left:auto}
.kpa-tw2-panel .st{display:flex;align-items:flex-start;gap:10px}.kpa-tw2-panel .st i{display:inline-grid;place-items:center;flex:none;width:24px;height:24px;border-radius:50%;background:var(--ka);color:#fff;font-style:normal;font-size:13px;font-weight:800}
.kpa-tw2-panel .st div{display:grid;line-height:1.35}.kpa-tw2-panel .st b{font-size:15px;color:var(--ki)}.kpa-tw2-panel .st small{font-size:13px;color:var(--kis)}
.kpa-tw2-panel .pick1{padding-left:34px;max-width:420px}
.kpa-tw2-stu{display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:6px;margin:0 0 0 34px;padding:0;list-style:none}
.kpa-tw2-stu li{display:grid;grid-template-columns:minmax(0,1fr) minmax(120px,150px);align-items:center;gap:8px;padding:6px 6px 6px 12px;border:1px solid var(--kl);border-radius:10px;background:var(--ks2)}
.kpa-tw2-stu .nm{font-size:14px;font-weight:700;color:var(--ki);word-break:keep-all;overflow-wrap:anywhere}
@media (max-width:900px){.kpa-tw2-body{grid-template-columns:1fr}.kpa-tw2-list{max-height:240px}.kpa-tw2-panel .pick1,.kpa-tw2-stu{padding-left:0;margin-left:0}}
@media (prefers-reduced-motion: reduce){.kpa-tw2-prog .bar i,.kpa-tw2-list button{transition:none}}
.kpa-bar{display:flex;flex-wrap:wrap;align-items:center;gap:8px 14px}.kpa-bar>small{flex:1 1 280px;font-size:13px;color:var(--kis);line-height:1.5}
.kpa-seg{display:inline-flex;padding:3px;border-radius:11px;background:var(--ks2);border:1px solid var(--kl)}
.kpa-seg button{height:34px;padding:0 14px;border:0;border-radius:8px;background:transparent;color:var(--kis);font:inherit;font-size:13px;font-weight:700;cursor:pointer;white-space:nowrap}.kpa-seg button.on{background:var(--ks);color:var(--ki);box-shadow:0 1px 3px rgba(0,0,0,.12)}
.kpa-split{display:grid;grid-template-columns:260px minmax(0,1fr);gap:12px;align-items:start}
.kpa-side{display:grid;gap:10px;padding:12px;border:1px solid var(--kl);border-radius:14px;background:var(--ks);position:sticky;top:84px;max-height:calc(100vh - 104px);overflow:auto}
.kpa-flt select{width:100%}
.kpa-list{list-style:none;margin:0;padding:0;display:grid;gap:2px}
.kpa-list button{width:100%;display:grid;gap:4px;padding:8px 10px;border:0;border-radius:9px;background:transparent;color:var(--ki);font:inherit;text-align:left;cursor:pointer}
.kpa-list button:hover{background:var(--ks2)}.kpa-list button.on{background:color-mix(in srgb,var(--ka) 10%,var(--ks));box-shadow:inset 3px 0 0 var(--ka)}
.kpa-list b{font-size:14px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.kpa-list .chips{display:flex;flex-wrap:wrap;gap:4px}
.kpa-none{margin:0;padding:16px;font-size:13px;color:var(--km);text-align:center}
.kpa-detail{display:grid;gap:12px;padding:16px;border:1px solid var(--kl);border-radius:14px;background:var(--ks);min-width:0}
.kpa-detail>header{display:flex;flex-wrap:wrap;align-items:center;gap:8px}.kpa-detail>header>b{font-size:18px;letter-spacing:-.01em}.kpa-detail .acts{margin-left:auto;display:flex;flex-wrap:wrap;gap:8px}
.kpa .tag{display:inline-flex;align-items:center;font-style:normal;font-size:12px;font-weight:700;padding:3px 10px;border-radius:99px;background:var(--ks2);color:var(--kis);white-space:nowrap;line-height:1.3}
.kpa :is(.tag,.kpa-list em).k-bad{background:var(--bad-bg);color:var(--bad)}.kpa :is(.tag,.kpa-list em):is(.k-mid,.k-check){background:var(--mid-bg);color:var(--mid)}.kpa :is(.tag,.kpa-list em).k-fine{background:color-mix(in srgb,var(--info) 10%,var(--ks));color:var(--info)}.kpa :is(.tag,.kpa-list em).k-ok{background:var(--good-bg);color:var(--good)}
.kpa-list button{grid-template-columns:minmax(0,1fr) auto;align-items:center}.kpa-list .nm{display:grid;gap:4px;min-width:0}
.kpa-list em{font-style:normal;font-size:11px;font-weight:700;padding:1px 7px;border-radius:99px;background:var(--ks2);color:var(--km)}
.kpa .worst{display:grid;justify-items:end;line-height:1.1;font-size:18px;font-weight:800;min-width:38px}.kpa .worst small{font-size:10.5px;font-weight:700;color:var(--km)}
.kpa .worst.k-bad{color:var(--bad)}.kpa .worst.k-mid{color:var(--mid)}.kpa .worst.k-fine{color:var(--info)}.kpa .worst.k-ok small{color:var(--good)}
.kpa-guide{margin:0;padding:10px 12px;border-radius:10px;font-size:13px;background:var(--ks2);color:var(--kis)}.kpa-guide.k-bad{background:var(--bad-bg)}.kpa-guide.k-mid{background:var(--mid-bg)}.kpa-guide b{color:var(--ki)}
.kpa .kpa-st{width:100%;border-collapse:collapse;font-size:13px;table-layout:auto}
/* 바깥 화면(최소성취수준)의 표 최소 너비 900px가 여기까지 내려오지 않게 */
.kpa table.kpa-st{min-width:0}
.kpa .kpa-st :is(th,td){height:44px;padding:8px 10px;border:1px solid var(--kl)!important;text-align:center!important;vertical-align:middle!important;background:transparent!important;font-weight:500;white-space:nowrap;line-height:1.35}
.kpa .kpa-st thead th{height:auto;padding:9px 10px;font-size:12px;font-weight:700;color:var(--kis);background:var(--ks2)!important}.kpa .kpa-st thead th small{display:block;font-size:10.5px;font-weight:600;color:var(--km)}
.kpa .kpa-st tbody th{font-weight:700;color:var(--ki)}.kpa .kpa-st .c-name{min-width:120px}
.kpa .kpa-st td.big b{font-size:16px}.kpa .kpa-st tr.k-bad td.big b{color:var(--bad)}.kpa .kpa-st tr.k-mid td.big b{color:var(--mid)}.kpa .kpa-st tr.k-fine td.big b{color:var(--info)}.kpa .kpa-st tr.k-ok td.big b{color:var(--good)}
.kpa .kpa-st tbody tr.k-bad :is(th,td){background:color-mix(in srgb,var(--bad) 6%,transparent)!important}.kpa .kpa-st tbody tr.k-mid :is(th,td){background:color-mix(in srgb,var(--mid) 7%,transparent)!important}
.kpa .kpa-st .muted{color:var(--km)}.kpa .kpa-st td.room{color:var(--ka);font-weight:800}.kpa .kpa-st b.plus{color:var(--ka)}
.kpa .kpa-st.book tr.unpicked :is(th,td):not(:first-child){color:var(--km)}.kpa .kpa-st.book tr.unpicked .tag{opacity:.6}
.kpa .kpa-st tr.kpa-okrow td{height:auto;padding:0}.kpa .kpa-st tr.kpa-okrow button{width:100%;height:38px;border:0;background:var(--ks2);color:var(--ka);font:inherit;font-size:13px;font-weight:700;cursor:pointer}
.kpa .kpa-link{display:inline-flex;align-items:center;gap:4px;min-height:28px;padding:0 6px;border:0;border-radius:8px;background:transparent;color:var(--ka);font:inherit;font-size:13px;font-weight:700;cursor:pointer;white-space:nowrap;transition:background .15s}.kpa .kpa-link:hover{background:color-mix(in srgb,var(--ka) 10%,transparent)}
.kpa .rng{display:flex;align-items:center;gap:6px}.kpa .rng em{font-style:normal;color:var(--km)}
.kpa .kpa-chip{height:34px;padding:0 12px;border-radius:99px;border:1px solid var(--kl);background:var(--ks);color:var(--kis);font:inherit;font-size:12.5px;font-weight:700;cursor:pointer;white-space:nowrap}.kpa .kpa-chip:hover{border-color:var(--ka);color:var(--ka)}
.kpa-preview{display:grid;gap:8px;padding:12px 14px;border-radius:12px;border:1.5px solid var(--ka);background:color-mix(in srgb,var(--ka) 6%,var(--ks))}
.kpa :is(.kpa-preview,.kpa-cal-wrap) .ph{display:flex;flex-wrap:wrap;align-items:center;gap:8px 12px}.kpa .ph>b{font-size:15px}.kpa .ph>span:not(.acts):not(.lg){font-size:13px;color:var(--kis)}.kpa .ph .acts{margin-left:auto;display:flex;flex-wrap:wrap;gap:8px}
.kpa-cal-wrap{display:grid;gap:10px}.kpa .lg{margin-left:auto;display:flex;flex-wrap:wrap;align-items:center;gap:4px 10px;font-size:12px;color:var(--kis)}.kpa .lg i{display:inline-block;width:11px;height:11px;border-radius:3px;margin-right:-5px}
.kpa .lg i.new{background:var(--ka)}.kpa .lg i.saved{background:var(--km)}.kpa .lg i.abs{background:var(--bad-bg);border:1px solid var(--bad)}.kpa .lg i.off{background:var(--ks2);border:1px solid var(--kl)}
.kpa-pcal{display:grid;grid-template-columns:repeat(auto-fill,minmax(280px,1fr));gap:10px}
.kpa-pcal .mo{border:1px solid var(--kl);border-radius:12px;padding:8px;background:var(--ks)}.kpa-pcal .mh{display:flex;align-items:baseline;gap:8px;margin:0 2px 6px}.kpa-pcal .mh b{font-size:14px}.kpa-pcal .mh small{font-size:12px;color:var(--ka);font-weight:700}
.kpa-pcal .g{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:3px}.kpa-pcal .wd{text-align:center;font-size:11px;font-weight:700;color:var(--km)}
.kpa-pcal .c{min-height:48px;display:flex;flex-direction:column;align-items:stretch;gap:2px;padding:3px;border-radius:7px;border:1px solid var(--kl);background:var(--ks)}
.kpa-pcal .c i{font-style:normal;font-size:10.5px;font-weight:700;color:var(--km);line-height:1.2}
.kpa-pcal .c.off{background:var(--ks2);border-color:transparent}.kpa-pcal .c.abs{background:var(--bad-bg);border-color:color-mix(in srgb,var(--bad) 40%,transparent)}.kpa-pcal .c.abs i{color:var(--bad)}.kpa-pcal .c.out{opacity:.6}
.kpa-pcal .chip{display:block;width:100%;border:0;border-radius:5px;padding:1px 2px;font:inherit;font-size:10.5px;letter-spacing:-.03em;font-weight:700;line-height:1.35;text-align:center;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.kpa-pcal .chip.saved{background:var(--ks2);color:var(--kis);border:1px solid var(--kl)}.kpa-pcal .chip.new{background:var(--ka);color:#fff;cursor:pointer}.kpa-pcal .chip.new:hover{text-decoration:line-through}
.kpa-more{justify-self:start;border:0;background:transparent;color:var(--ka);font:inherit;font-size:13px;font-weight:700;cursor:pointer;padding:2px 0}
.kpa-opts{display:flex;flex-wrap:wrap;align-items:flex-end;gap:10px 12px;padding:12px;border-radius:12px;background:var(--ks2)}
.kpa-note{margin:0;font-size:12.5px;line-height:1.65;color:var(--km)}
.kpa-quick{display:flex;flex-wrap:wrap;align-items:center;gap:6px}.kpa-quick span{font-size:12px;font-weight:700;color:var(--km);margin-right:2px}
.kpa-quick button{height:28px;padding:0 10px;border-radius:99px;border:1px solid var(--kl);background:var(--ks);color:var(--kis);font:inherit;font-size:12px;font-weight:700;cursor:pointer}.kpa-quick button:hover{border-color:var(--ka);color:var(--ka)}
@media (max-width:1180px){.kpa-split{grid-template-columns:1fr}.kpa-side{position:static;max-height:300px}.kpa-detail .acts{margin-left:0;width:100%}}
.kpa{word-break:keep-all;overflow-wrap:anywhere}
.kpa-hint{margin:0;display:flex;align-items:flex-start;gap:8px 10px;padding:11px 14px;border-radius:12px;border:1px solid color-mix(in srgb,var(--ka) 28%,var(--kl));background:var(--kdn-accent-soft,color-mix(in srgb,var(--ka) 8%,var(--ks)));font-size:13.5px;line-height:1.6;color:var(--ki)}
.kpa-hint>svg{flex:none;margin-top:2px;color:var(--ka)}.kpa-hint>b{flex:none;padding:1px 9px;border-radius:99px;background:var(--ka);color:#fff;font-size:12px;line-height:1.7;white-space:nowrap}.kpa-hint>span{min-width:0}
.kpa-flow{display:grid;gap:12px;padding:16px 18px;border-radius:16px;border:1px solid var(--kl);background:var(--ks)}
.kpa-flow>header{display:flex;flex-wrap:wrap;align-items:center;gap:6px 10px}.kpa-flow>header b{font-size:16px;letter-spacing:-.01em}.kpa-flow>header .src{font-size:12px;font-weight:700;color:var(--km);padding:2px 8px;border-radius:99px;background:var(--ks2)}.kpa-flow>header .kpa-x{margin-left:auto}
.kpa-flow .lanes{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;counter-reset:none}
.kpa-flow .lane{position:relative;display:grid;align-content:start;gap:10px;padding:14px 16px;border-radius:14px;border:1px solid var(--kl);background:var(--ks2)}
.kpa-flow .lane:not(:last-child)::after{content:"";position:absolute;right:-9px;top:50%;width:8px;height:8px;border-top:2px solid var(--km);border-right:2px solid var(--km);transform:translateY(-50%) rotate(45deg);opacity:.6}
.kpa-flow .lane{--lc:var(--km)}.kpa-flow .lane.t-g{--lc:#16a34a}.kpa-flow .lane.t-b{--lc:var(--info)}.kpa-flow .lane.t-o{--lc:#ea8a0c}
.kpa-flow .lh{display:flex;align-items:center;gap:10px}.kpa-flow .lh i{flex:none;width:30px;height:30px;border-radius:10px;display:grid;place-items:center;font-style:normal;font-family:var(--kdn-num-font,inherit);font-weight:900;font-size:15px;color:#fff;background:var(--lc)}
.kpa-flow .lh span{display:grid;gap:1px;min-width:0}.kpa-flow .lh small{font-size:11.5px;font-weight:700;color:var(--lc)}.kpa-flow .lh b{font-size:15.5px;letter-spacing:-.01em;color:var(--ki)}
.kpa-flow .here{margin-left:auto;align-self:flex-start;font-style:normal;padding:2px 8px;border-radius:99px;background:var(--ks);border:1px solid var(--kl);color:var(--kis);font-size:11px;font-weight:800;white-space:nowrap}
.kpa-flow .lane.on{background:var(--ks);border-color:var(--lc);box-shadow:0 0 0 3px color-mix(in srgb,var(--lc) 18%,transparent)}.kpa-flow .lane.on .here{background:var(--lc);border-color:var(--lc);color:#fff}
.kpa-flow dl{margin:0;display:grid;grid-template-columns:64px minmax(0,1fr);gap:6px 8px;font-size:12.5px;line-height:1.55}
.kpa-flow dt{font-weight:800;color:var(--ki)}.kpa-flow dd{margin:0;color:var(--kis)}.kpa-flow u{text-decoration-color:var(--ka);text-decoration-thickness:2px;text-underline-offset:3px}
.kpa-flow .link{display:grid;gap:10px;padding:12px 14px;border-radius:14px;border:1px dashed color-mix(in srgb,var(--ka) 45%,var(--kl));background:var(--kdn-accent-soft,color-mix(in srgb,var(--ka) 6%,var(--ks)))}
.kpa-flow .lt{display:flex;flex-wrap:wrap;align-items:center;gap:4px 12px;font-size:13px;color:var(--kis);line-height:1.6}.kpa-flow .lt>b{font-size:14px;color:var(--kdn-accent-text,var(--ka))}.kpa-flow .lt small{color:var(--km);font-size:12px}
.kpa-flow .rate{display:inline-flex;align-items:center;gap:2px;margin:0 2px;vertical-align:middle}.kpa-flow .rate input{width:56px;height:28px;padding:0 4px;text-align:center;font-family:var(--kdn-num-font,inherit);font-size:14px;font-weight:800;color:var(--ka)}.kpa-flow .rate em{font-style:normal;font-weight:800;color:var(--ka)}
.kpa-flow .calc{display:flex;flex-wrap:wrap;align-items:center;gap:8px}.kpa-flow .calc .cap{font-size:12px;font-weight:800;color:var(--km);margin-right:2px}
.kpa-flow .calc .box{display:inline-flex;align-items:baseline;gap:4px;padding:6px 12px;border-radius:10px;background:var(--ks);border:1px solid var(--kl);font-size:12px;color:var(--kis)}
.kpa-flow .calc .box b{font-family:var(--kdn-num-font,inherit);font-size:18px;line-height:1;color:var(--ki)}.kpa-flow .calc .box.g b{color:#16a34a}.kpa-flow .calc .box.o b{color:#ea8a0c}
.kpa-flow .calc .op{color:var(--km);font-weight:800}.kpa-flow .calc .foot{flex-basis:100%;font-size:12.5px;color:var(--kis)}.kpa-flow .calc .foot b{color:var(--ki)}
.kpa-title .kpa-link{margin-left:6px;font-size:12.5px}
@media (max-width:900px){.kpa-flow .lanes{grid-template-columns:1fr}.kpa-flow .lane:not(:last-child)::after{right:50%;top:auto;bottom:-9px;transform:translateX(50%) rotate(135deg)}}
.kpa-formula{display:grid;gap:6px;padding:12px 14px;border-radius:12px;background:var(--ks2);border:1px solid var(--kl)}
.kpa-formula .h{font-size:12px;font-weight:800;color:var(--km)}
.kpa-formula .f{display:flex;flex-wrap:wrap;align-items:center;gap:6px}.kpa-formula em{font-style:normal;font-weight:900;color:var(--km);font-size:15px}
.kpa-formula .t{display:inline-grid;justify-items:center;gap:0;padding:4px 10px;border-radius:9px;background:var(--ks);border:1px solid var(--kl);font-size:12.5px;font-weight:800;color:var(--ki);line-height:1.3}.kpa-formula .t small{font-size:10.5px;font-weight:700;color:var(--km)}
.kpa-formula .t.k{border-color:var(--ka);color:var(--kdn-accent-text,var(--ka))}.kpa-formula .t.s1{border-color:#94a3b8}.kpa-formula .t.s2{border-color:#16a34a;color:#15803d}.kpa-formula .t.s3{background:var(--ka);border-color:var(--ka);color:#fff}.kpa-formula .t.s3 small{color:#fff;opacity:.85}
.kpa-opts2{display:grid;grid-template-columns:minmax(0,1.4fr) minmax(0,1fr);gap:10px}
.kpa-opts2 .grp{display:flex;flex-wrap:wrap;align-items:flex-end;gap:10px 12px;padding:12px 14px;border-radius:12px;background:var(--ks2)}
.kpa-opts2 .gl{flex-basis:100%;font-size:12px;font-weight:900;color:var(--ka);letter-spacing:.02em}
.kpa-opts2 .warn{flex-basis:100%;font-size:12px;color:var(--mid)}
.kpa-opts2 .kpa-seg{background:var(--ks)}
.kpa-actions{display:flex;flex-wrap:wrap;align-items:center;gap:8px;padding:10px 12px;border-radius:12px;border:1px solid var(--kl);background:var(--ks)}.kpa-actions .kpa-note{flex:1 1 220px}
.kpa .kpa-st.book2 th small,.kpa .kpa-st.book2 td small{display:block;font-size:11px;font-weight:600;color:var(--km)}
.kpa .kpa-st.book2 tbody th.c-name small{margin-top:2px}
.kpa .kpa-st.book2 .c-bar{min-width:260px}
.kpa .kpa-st.book2 .fill{display:grid;gap:4px;justify-items:start}
.kpa .kpa-st.book2 .track{position:relative;display:flex;height:12px;border-radius:99px;background:color-mix(in srgb,var(--km) 14%,var(--ks));overflow:visible}
.kpa .kpa-st.book2 .track i{display:block;height:100%}.kpa .kpa-st.book2 .track i:first-child{border-radius:99px 0 0 99px}
.kpa .kpa-st.book2 .track .s1,.kpa-legend2 i.s1{background:#94a3b8}.kpa .kpa-st.book2 .track .s2,.kpa-legend2 i.s2{background:#16a34a}.kpa .kpa-st.book2 .track .s3,.kpa-legend2 i.s3{background:var(--ka)}
.kpa .kpa-st.book2 .capmark{position:absolute;top:-3px;bottom:-3px;width:2px;margin-left:-1px;background:var(--ki);border-radius:2px}
.kpa .kpa-st.book2 .nums{font-family:var(--kdn-num-font,inherit);font-size:12.5px;font-weight:700;color:var(--km)}.kpa .kpa-st.book2 .nums .s1{color:#64748b}.kpa .kpa-st.book2 .nums .s2{color:#16a34a}.kpa .kpa-st.book2 .nums .s3{color:var(--ka)}.kpa .kpa-st.book2 .nums em{font-style:normal;margin:0 3px}.kpa .kpa-st.book2 .nums b{color:var(--ki)}
.kpa .kpa-st.book2 td.room{color:var(--ka);font-weight:800;font-size:15px}
.kpa-legend2{display:flex;flex-wrap:wrap;gap:6px 14px;font-size:12px;color:var(--kis)}.kpa-legend2 i{display:inline-block;width:12px;height:12px;border-radius:3px;margin-right:5px;vertical-align:-2px}.kpa-legend2 i.cap{width:3px;background:var(--ki)}
@media (max-width:900px){.kpa-opts2{grid-template-columns:1fr}}
.kpa-sb{gap:10px}
.kpa-formula2{border:1px solid var(--kl);border-radius:11px;background:var(--ks2)}
.kpa-formula2>summary{display:flex;flex-wrap:wrap;align-items:center;gap:4px 8px;padding:8px 12px;cursor:pointer;list-style:none;font-size:12.5px;color:var(--kis)}.kpa-formula2>summary::-webkit-details-marker{display:none}
.kpa-formula2>summary>b{padding:1px 8px;border-radius:99px;background:var(--ki);color:var(--ks);font-size:11.5px}
.kpa-formula2>summary em{font-style:normal;font-weight:800}.kpa-formula2>summary em.k{color:var(--kdn-accent-text,var(--ka))}.kpa-formula2>summary em.s1{color:#64748b}.kpa-formula2>summary em.s2{color:#15803d}
.kpa-formula2>summary .dim{color:var(--km)}.kpa-formula2>summary u{margin-left:auto;color:var(--ka);font-weight:700;text-decoration:none}.kpa-formula2[open]>summary u{visibility:hidden}
.kpa-formula2 .kpa-formula{border:0;border-top:1px dashed var(--kl);border-radius:0 0 11px 11px}
.kpa-tb{display:flex;flex-wrap:wrap;align-items:center;gap:8px 12px;padding:8px 12px;border-radius:12px;background:var(--ks2);border:1px solid var(--kl)}
.kpa-tb>label,.kpa-tb>.it{display:inline-flex;align-items:center;gap:6px}.kpa-tb>label>span,.kpa-tb>.it>span{font-size:12px;font-weight:800;color:var(--km);white-space:nowrap}
.kpa-tb .per em{font-style:normal;color:var(--km)}.kpa-tb .per input{width:132px}.kpa-tb .kpa-chip{height:30px;padding:0 10px;font-size:12px}
.kpa-tb .sep{width:1px;align-self:stretch;background:var(--kl)}
.kpa-tb .kpa-seg{background:var(--ks);padding:2px}.kpa-tb .kpa-seg button{height:28px;padding:0 10px;font-size:12.5px}
.kpa-tb select{height:32px}.kpa-tb input[type=date]{height:32px}
.kpa-tb .warn{flex-basis:100%;font-size:12px;color:var(--mid)}
.kpa-bar2{position:sticky;top:72px;z-index:3;display:flex;flex-wrap:wrap;align-items:center;gap:8px;padding:6px 0;background:var(--ks)}
.kpa-bar2 .acts{margin-left:auto;display:flex;flex-wrap:wrap;align-items:center;gap:6px}
.kpa-pv{margin:0;display:flex;flex-wrap:wrap;align-items:center;gap:4px 10px;padding:8px 12px;border-radius:10px;border:1.5px solid var(--ka);background:color-mix(in srgb,var(--ka) 7%,var(--ks));font-size:13px;color:var(--kis)}.kpa-pv b{color:var(--ka)}.kpa-pv.warn{border-color:var(--mid)}
.kpa-sb .kpa-quick .kpa-legend2{margin-left:auto}
.kpa .kpa-st.book2 :is(th,td){height:40px;padding:6px 10px}
@media (max-width:640px){.kpa-tb .sep{display:none}.kpa-bar2{position:static}.kpa-bar2 .acts{margin-left:0}.kpa-sb .kpa-quick .kpa-legend2{margin-left:0;flex-basis:100%}}
.kpa-eq{display:grid;gap:10px;padding:12px 14px;border-top:1px dashed var(--kl);background:var(--ks);border-radius:0 0 11px 11px}
.kpa-eq .exsel{display:flex;flex-wrap:wrap;align-items:center;gap:6px 10px;font-size:13px}.kpa-eq .exsel>span{font-weight:800;color:var(--ki)}.kpa-eq .exsel small{color:var(--km);font-size:12px}
.kpa-eq ol{list-style:none;margin:0;padding:0;display:grid;gap:8px}
.kpa-eq li{display:grid;grid-template-columns:28px minmax(180px,240px) minmax(0,1fr);align-items:center;gap:8px 12px;padding:10px 12px;border-radius:12px;border:1px solid var(--kl);background:var(--ks2)}
.kpa-eq li>i{width:26px;height:26px;border-radius:8px;display:grid;place-items:center;font-style:normal;font-weight:900;font-size:13px;color:#fff;background:var(--ki)}
.kpa-eq .tt{display:grid;gap:2px}.kpa-eq .tt b{font-size:14.5px;color:var(--ki)}.kpa-eq .tt small{font-size:12px;line-height:1.45;color:var(--kis)}
.kpa-eq .eq{display:flex;flex-wrap:wrap;align-items:center;gap:6px 8px}.kpa-eq .eq>em{font-style:normal;font-size:20px;font-weight:900;color:var(--kis)}
.kpa-eq .v{display:inline-grid;justify-items:center;min-width:78px;padding:6px 10px;border-radius:10px;background:var(--ks);border:1.5px solid var(--kl)}
.kpa-eq .v small{font-size:11.5px;font-weight:700;color:var(--kis);white-space:nowrap}.kpa-eq .v b{font-family:var(--kdn-num-font,inherit);font-size:22px;line-height:1.15;color:var(--ki)}.kpa-eq .v small.sub{font-size:10.5px;color:var(--km)}
.kpa-eq .v.k{border-color:var(--ka)}.kpa-eq .v.k b{color:var(--kdn-accent-text,var(--ka))}
.kpa-eq .v.s1{border-color:#94a3b8}.kpa-eq .v.s2{border-color:#16a34a}.kpa-eq .v.s2 b{color:#15803d}
.kpa-eq .v.s3{background:var(--ka);border-color:var(--ka)}.kpa-eq .v.s3 b,.kpa-eq .v.s3 small{color:#fff}
.kpa-eq .v.o{border-color:#ea8a0c}.kpa-eq .v.o b{color:#c2410c}
@media (max-width:900px){.kpa-eq li{grid-template-columns:28px minmax(0,1fr)}.kpa-eq .eq{grid-column:1/-1}}
.kpa .kpa-btn[aria-disabled="true"]{opacity:.62;cursor:help}.kpa .kpa-btn.pri[aria-disabled="true"]{opacity:.7}
.kpa .kpa-att td button[aria-disabled="true"],.kpa-cal-main .day[aria-disabled="true"]{cursor:not-allowed}
.kpa .kpa-warnbox{margin:0;padding:9px 12px;border-radius:10px;background:var(--mid-bg);border:1px solid color-mix(in srgb,var(--mid) 35%,transparent);color:var(--ki);font-size:12.5px;line-height:1.6}
.kpa .kpa-st.book2 .track{background:color-mix(in srgb,var(--km) 24%,var(--ks))}
.kpa{--need:#7c3aed;--attc:#0f766e}[data-kd-ui="dark"] .kpa{--need:#c4b5fd;--attc:#5eead4}
.kpa .c-need,.kpa .c-need b{color:var(--need)}.kpa .c-att,.kpa .c-att b{color:var(--attc)}
.kpa .kpa-st th.h-need{box-shadow:inset 0 -3px 0 var(--need);color:var(--need)}.kpa .kpa-st th.h-att{box-shadow:inset 0 -3px 0 var(--attc);color:var(--attc)}
.kpa .kpa-st td.c-need b,.kpa .kpa-st td.c-att b{font-size:15px}
.kpa .kpa-st small.plan{display:block;font-size:11px;font-weight:700;color:var(--bad)}
.kpa .kpa-att td.plan button{background:var(--bad-bg);color:var(--bad);outline:2px dashed var(--bad);outline-offset:-3px}
.kpa-legend .plan{background:var(--bad-bg);border:2px dashed var(--bad)}
.kpa .kpa-infobox{margin:0;padding:9px 12px;border-radius:10px;background:color-mix(in srgb,var(--info) 10%,var(--ks));border:1px solid color-mix(in srgb,var(--info) 35%,transparent);color:var(--ki);font-size:12.5px;line-height:1.6}
.kpa-week{display:grid;gap:8px;padding:14px 16px;border-radius:14px;border:1px solid var(--kl);background:var(--ks)}
.kpa-week>header{display:flex;flex-wrap:wrap;align-items:center;gap:6px 10px}.kpa-week>header>b{font-size:15px}.kpa-week>header>span:not(.acts){font-size:13px;color:var(--kis);font-weight:700}.kpa-week .acts{margin-left:auto;display:flex;gap:6px}
.kpa .kpa-wk{width:100%;border-collapse:collapse;font-size:12.5px;table-layout:fixed}
.kpa .kpa-wk :is(th,td){border:1px solid var(--kl);padding:6px;text-align:center;height:34px;background:var(--ks)}
.kpa .kpa-wk thead th{background:var(--ks2);font-weight:800;color:var(--kis)}.kpa .kpa-wk tbody th{width:52px;background:var(--ks2);color:var(--km);font-weight:800}
.kpa .kpa-wk td span{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.kpa .kpa-wk td.has{background:color-mix(in srgb,var(--info) 8%,var(--ks));font-weight:700;color:var(--ki)}.kpa .kpa-wk td.other{color:var(--km)}
.kpa .kpa-wk select{width:100%;height:28px;font-size:12px;padding:0 4px}
.kpa-week .cnt{display:flex;flex-wrap:wrap;gap:6px}.kpa-week .cnt span{padding:2px 9px;border-radius:99px;background:var(--ks2);font-size:12px;color:var(--kis)}.kpa-week .cnt span b{color:var(--ki)}.kpa-week .cnt span.zero{background:var(--mid-bg);color:var(--mid)}
.kpa .kpa-st.book2 .c-bar{min-width:300px}
.kpa .kpa-st.book2 .fill{gap:5px;padding:18px 0 2px}
.kpa{--seg1:color-mix(in srgb,var(--kis) 50%,var(--ks))}
.kpa .kpa-st.book2 .track{background:color-mix(in srgb,var(--km) 16%,var(--ks))!important}
.kpa .kpa-st.book2 .track .s1,.kpa .kpa-legend2 i.s1,.kpa .kpa-st.book2 .labs .l1::before{background:var(--seg1)!important}.kpa .kpa-st.book2 .labs .l1{color:var(--kis)!important}
.kpa .kpa-st.book2 .bar-row{display:flex;align-items:center;gap:8px;width:100%}
.kpa .kpa-st.book2 .track{height:14px}.kpa .kpa-st.book2 .track i{flex:none}
.kpa .kpa-st.book2 .track .s4,.kpa-legend2 i.s4{background:repeating-linear-gradient(135deg,color-mix(in srgb,var(--ka) 35%,transparent) 0 3px,transparent 3px 6px);box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--ka) 45%,transparent)}
.kpa .kpa-st.book2 .capmark{top:-4px;bottom:-4px;width:3px;margin-left:-1.5px}
.kpa .kpa-st.book2 .capmark span{position:absolute;bottom:100%;left:50%;transform:translateX(-50%);margin-bottom:1px;padding:0 5px;border-radius:5px;background:var(--ki);color:var(--ks);font-size:10.5px;font-weight:800;line-height:1.5;white-space:nowrap}
.kpa .kpa-st.book2 .end{font-size:11px;font-weight:800;color:var(--km);white-space:nowrap}
.kpa .kpa-st.book2 .labs{display:flex;flex-wrap:wrap;gap:4px 10px;font-size:11.5px;font-weight:700}
.kpa .kpa-st.book2 .labs span::before{content:"";display:inline-block;width:8px;height:8px;border-radius:2px;margin-right:4px;vertical-align:0}
.kpa .kpa-st.book2 .labs .l1{color:#475569}.kpa .kpa-st.book2 .labs .l1::before{background:#94a3b8}
.kpa .kpa-st.book2 .labs .l2{color:#15803d}.kpa .kpa-st.book2 .labs .l2::before{background:#16a34a}
.kpa .kpa-st.book2 .labs .l3{color:var(--ka)}.kpa .kpa-st.book2 .labs .l3::before{background:var(--ka)}
.kpa .kpa-st.book2 .labs .l4{color:var(--kdn-accent-text,var(--ka))}.kpa .kpa-st.book2 .labs .l4::before{background:repeating-linear-gradient(135deg,var(--ka) 0 2px,transparent 2px 4px);box-shadow:inset 0 0 0 1px var(--ka)}
[data-kd-ui="dark"] .kpa .kpa-st.book2 .labs .l1{color:#cbd5e1}[data-kd-ui="dark"] .kpa .kpa-st.book2 .labs .l2{color:#4ade80}
.kpa .kpa-st.book2 td small{display:block;font-size:11px;font-weight:600;color:var(--km)}.kpa .kpa-st.book2 td.room b{font-size:16px}
.kpa .kpa-read{margin:0;font-size:13px;line-height:1.6;color:var(--kis)}.kpa .kpa-read>b{margin-right:6px;color:var(--ki)}
.kpa .kpa-read .k1,.kpa .kpa-read .k2,.kpa .kpa-read .k3{font-weight:800}.kpa .kpa-read .k1{color:var(--kis)}.kpa .kpa-read .k2{color:#15803d}.kpa .kpa-read .k3{color:var(--ka)}
.kpa .kpa-read .k1::before,.kpa .kpa-read .k2::before,.kpa .kpa-read .k3::before{content:"";display:inline-block;width:10px;height:10px;border-radius:3px;margin-right:4px;vertical-align:-1px}
.kpa .kpa-read .k1::before{background:var(--seg1)}.kpa .kpa-read .k2::before{background:#16a34a}.kpa .kpa-read .k3::before{background:var(--ka)}
.kpa .kpa-st.book3 :is(th,td){height:46px;padding:6px 12px;font-size:14px}
.kpa .kpa-st.book3 thead th{font-size:13px;height:40px}
.kpa .kpa-st.book3 td b{font-size:16px}
.kpa .kpa-st.book3 .c-bar{min-width:0}
.kpa .kpa-st.book3 .fill1{display:flex;align-items:center;gap:10px}
.kpa .kpa-st.book3 .track{position:relative;flex:1;display:flex;height:16px;border-radius:99px;overflow:hidden;background:color-mix(in srgb,var(--km) 16%,var(--ks))!important;box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--km) 22%,transparent)}
.kpa .kpa-st.book3 .track i{flex:none;display:block;height:100%}
.kpa .kpa-st.book3 .track .s1{background:var(--seg1)}.kpa .kpa-st.book3 .track .s2{background:#16a34a}.kpa .kpa-st.book3 .track .s3{background:var(--ka)}
.kpa .kpa-st.book3 .num{min-width:52px;text-align:right;font-family:var(--kdn-num-font,inherit);font-size:14px;color:var(--kis);white-space:nowrap}.kpa .kpa-st.book3 .num b{color:var(--ki)}
.kpa .kpa-st.book3 td.room b{color:var(--ka);font-size:18px}.kpa .kpa-st.book3 td.muted{color:var(--km);font-size:13px}
.kpa .kpa-seg button.on,.kpa .kpa-seg button.on:hover{background:var(--ka)!important;color:#fff!important;box-shadow:0 1px 3px color-mix(in srgb,var(--ka) 45%,transparent)!important}
.kpa .kpa-seg button:not(.on):hover{background:color-mix(in srgb,var(--ki) 6%,transparent);color:var(--ki)}
.kpa .kpa-tb .kpa-seg{border:1px solid var(--kl)}
.kpa-flow dl{font-size:13.5px!important;grid-template-columns:72px minmax(0,1fr)!important;gap:7px 10px!important}.kpa-flow dd{color:var(--ki)!important}.kpa-flow dt{color:var(--kis)!important}
.kpa-flow .lh small{font-size:12.5px!important}.kpa-flow .lh b{font-size:16.5px!important}
.kpa-flow .here{font-size:12px!important;padding:3px 10px!important}
.kpa-flow .lt{font-size:14px!important;color:var(--ki)!important}.kpa-flow .lt small{font-size:12.5px!important}.kpa-flow .calc .box{font-size:13px!important}.kpa-flow .calc .foot{font-size:13.5px!important;color:var(--ki)!important}
.kpa-key{display:flex;flex-wrap:wrap;align-items:center;gap:6px 8px;padding:10px 12px;border-radius:12px;background:var(--ks2);border:1px solid var(--kl)}
.kpa-key .t{font-size:13.5px;font-weight:900;color:var(--ki);margin-right:4px}
.kpa-key .c{display:inline-flex;align-items:center;gap:6px;padding:4px 11px;border-radius:99px;background:var(--ks);border:1px solid var(--kl);font-size:13.5px;font-weight:700;color:var(--ki)}
.kpa-key .c i{width:14px;height:14px;border-radius:4px}.kpa-key i.k1{background:var(--seg1)}.kpa-key i.k2{background:#16a34a}.kpa-key i.k3{background:var(--ka)}
.kpa-key i.k0{width:26px!important;height:10px!important;border-radius:99px!important;background:linear-gradient(90deg,var(--seg1) 0 40%,#16a34a 40% 70%,var(--ka) 70%)}
.kpa-key .c.full{margin-left:auto}.kpa-key .c.strong{background:var(--ki);border-color:var(--ki);color:var(--ks)}
.kpa-key2{display:flex;flex-wrap:wrap;align-items:center;gap:6px 12px;padding:11px 14px;border-radius:12px;border:1px solid color-mix(in srgb,#ea8a0c 40%,var(--kl));background:color-mix(in srgb,#f59e0b 8%,var(--ks));font-size:14px;color:var(--ki)}
.kpa-key2 b{font-size:14px}.kpa-key2 .f{padding:3px 10px;border-radius:8px;background:var(--ks);border:1px solid var(--kl);font-weight:800;font-size:13.5px}
@media (max-width:640px){.kpa-key .c.full{margin-left:0}}
.kpa .kpa-st.book3 .fill1.btn{width:100%;border:0;background:transparent;padding:4px 2px;border-radius:9px;cursor:pointer;font:inherit;color:inherit}.kpa .kpa-st.book3 .fill1.btn:hover{background:var(--ks2)}
.kpa .kpa-st.book3 .fill1 .chev{flex:none;color:var(--km);transition:transform .15s}.kpa .kpa-st.book3 .fill1[aria-expanded="true"] .chev{transform:rotate(90deg);color:var(--ka)}
.kpa .kpa-st.book3 tr.open :is(th,td){background:color-mix(in srgb,var(--ka) 5%,transparent)!important}
.kpa .kpa-st.book3 tr.kpa-why td{padding:0!important;height:auto;text-align:left!important;background:var(--ks2)!important}
.kpa .kpa-st.book3 tr.kpa-why td,.kpa .kpa-why .why *{white-space:normal!important;overflow-wrap:anywhere}
.kpa .kpa-why .h em,.kpa .kpa-why li b{white-space:nowrap!important}
.kpa .kpa-why .why{display:grid;grid-template-columns:repeat(auto-fit,minmax(250px,1fr));gap:12px;padding:14px 16px}
/* 표가 넓어 가로로 밀어도 펼친 설명은 보이는 칸 너비에 맞춰 붙어 있어요 */
.kpa .kpa-tw{container-type:inline-size}
/* 표를 가로로 밀어도 과목 이름은 왼쪽에 남아요 */
.kpa .kpa-st.book3 .c-name{position:sticky;left:0;z-index:2;background:var(--ks)!important;box-shadow:inset -1px 0 0 var(--kl)}.kpa .kpa-st.book3 thead .c-name{z-index:3;background:var(--ks2)!important}.kpa .kpa-why .why{position:sticky;left:0;box-sizing:border-box;width:100cqi;max-width:100cqi}
.kpa .kpa-why .col{display:grid;align-content:start;gap:8px;padding:12px 14px;border-radius:12px;background:var(--ks);border:1px solid var(--kl);font-size:13.5px;text-align:left}
.kpa .kpa-why .h{display:flex;align-items:center;gap:7px;font-size:14px}.kpa .kpa-why .h em{margin-left:auto;font-style:normal;font-weight:800;color:var(--ka)}.kpa .kpa-why .h i{width:12px;height:12px;border-radius:4px}.kpa .kpa-why i.k1{background:var(--seg1)}.kpa .kpa-why i.k2{background:#16a34a}
.kpa .kpa-why ul{list-style:none;margin:0;padding:0;display:grid;gap:4px}.kpa .kpa-why li{display:grid;grid-template-columns:minmax(0,1fr) auto auto;gap:8px;align-items:center;padding:6px 8px;border-radius:8px;background:var(--ks2)}
.kpa .kpa-why li small{font-size:12px;color:var(--kis)}.kpa .kpa-why li b{font-size:13.5px}
.kpa .kpa-why p{margin:0;line-height:1.6;color:var(--ki)}.kpa .kpa-why p.none,.kpa .kpa-why p.dim{color:var(--kis)}.kpa .kpa-why p.cut{padding:8px 10px;border-radius:8px;background:var(--mid-bg);font-size:13px}
@media (max-width:1000px){.kpa .kpa-why .why{grid-template-columns:1fr}}
.kpa-pane{display:grid;gap:10px;padding:14px 16px;border-radius:14px;border:1px solid var(--kl);background:var(--ks);border:1px solid color-mix(in srgb,var(--pc) 45%,var(--kl))}
.kpa-pane.att{--pc:var(--info)}.kpa-pane.prev{--pc:#16a34a}
.kpa-pane>header{display:flex;flex-wrap:wrap;align-items:center;gap:6px 10px}.kpa-pane>header>b{font-size:16px}.kpa-pane>header>em{font-style:normal;padding:2px 10px;border-radius:99px;font-size:12.5px;font-weight:800;background:color-mix(in srgb,var(--pc) 12%,var(--ks));color:color-mix(in srgb,var(--pc) 80%,var(--ki))}
.kpa-pane>header>span{flex-basis:100%;font-size:13.5px;line-height:1.6;color:var(--ki)}
.kpa-pane .kpa-st.book3 thead th{line-height:1.35}
.kpa-bigtabs{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));border-bottom:2px solid var(--kl)}
.kpa-bigtabs button{display:grid;gap:3px;justify-items:start;padding:10px 16px 12px;border:0;background:transparent;text-align:left;cursor:pointer;font:inherit;color:var(--kis);margin-bottom:-2px;border-bottom:3px solid transparent}
.kpa-bigtabs button b{font-size:16px;color:var(--kis)}.kpa-bigtabs button small{font-size:13px;color:var(--km)}
.kpa-bigtabs button:hover{background:var(--ks2)}.kpa-bigtabs button.on{border-bottom-color:var(--ka)}.kpa-bigtabs button.on b{color:var(--ki)}.kpa-bigtabs button.on small{color:var(--kis)}
.kpa-bar[hidden]{display:none!important}
.kpa-tbsum{display:flex;flex-wrap:wrap;align-items:center;gap:6px 8px;padding:8px 10px 8px 14px;border-radius:12px;background:var(--ks2);border:1px solid var(--kl)}
.kpa-tbsum .t{font-size:13px;font-weight:900;color:var(--ki);margin-right:4px}.kpa-tbsum .c{padding:3px 10px;border-radius:99px;background:var(--ks);border:1px solid var(--kl);font-size:13px;font-weight:700;color:var(--ki)}
.kpa-tbsum .kpa-btn{margin-left:auto;height:32px}
.kpa-utabs{display:flex;gap:4px;border-bottom:1px solid var(--kl)}
.kpa-utabs button{height:38px;padding:0 14px;border:0;background:transparent;font:inherit;font-size:14px;font-weight:700;color:var(--kis);cursor:pointer;border-bottom:3px solid transparent;margin-bottom:-1px}
.kpa-utabs button:hover{color:var(--ki)}.kpa-utabs button.on{color:var(--ki);border-bottom-color:var(--ki)}
.kpa-combo-top{display:grid;gap:8px}
.kpa .kpa-rule{margin:0;font-size:13.5px;line-height:1.6;color:var(--ki)}.kpa .kpa-rule>b{display:inline-grid;place-items:center;width:20px;height:20px;border-radius:6px;background:var(--info);color:#fff;font-size:12px;vertical-align:1px}.kpa .kpa-rule>b.g{background:#16a34a}.kpa .kpa-rule .sep{color:var(--km);margin:0 6px}
.kpa .kpa-st.combo :is(th,td){height:40px;padding:5px 6px}
.kpa .kpa-st.combo thead tr.band th{height:36px;font-size:13.5px;color:#fff!important}
.kpa .kpa-st.combo thead tr.band th small{display:inline;margin-left:6px;font-size:11.5px;opacity:.9;color:#fff!important}
.kpa .kpa-st.combo thead tr.band th.c-name{background:var(--ks2)!important;color:var(--kis)!important}
.kpa .kpa-st.combo thead tr.band th.b1{background:var(--info)!important}.kpa .kpa-st.combo thead tr.band th.b2{background:#16a34a!important}
.kpa .kpa-st.combo .g2s{border-left:3px solid #16a34a!important}
.kpa .kpa-st.combo .c-bar{min-width:150px}
.kpa .kpa-st.combo :is(th,td){padding-left:8px!important;padding-right:8px!important}
.kpa .kpa-st.combo b.room-n{color:var(--ka);font-size:16px}
/* 학생별 표가 가로 스크롤 없이 들어가게: 머리글·과목명 줄바꿈, 좁은 여백, 막대는 칸 너비만큼(같은 칸이라 모든 줄 길이는 같아요) */
.kpa .kpa-st.combo :is(th,td){padding-left:5px!important;padding-right:5px!important}
.kpa .kpa-st.combo thead th{white-space:normal;word-break:keep-all;overflow-wrap:normal;min-width:44px}
.kpa .kpa-st.combo .c-name{white-space:normal;word-break:keep-all;min-width:64px;max-width:96px}
.kpa .kpa-st.combo .c-bar{min-width:0;width:100px}.kpa .kpa-st.book3 .num small.ovn:empty{display:none}.kpa .kpa-st.book3.combo .fill1{gap:5px}
.kpa .kpa-st.book3.combo .fill1 .track{flex:1 1 auto;width:auto;min-width:40px}.kpa .kpa-st.book3.combo .num{min-width:44px}
.kpa .kpa-done{display:inline-flex;align-items:center;gap:4px;padding:3px 9px;border-radius:99px;background:var(--good-bg);color:var(--good);font-size:12.5px;font-weight:800;white-space:nowrap}
.kpa-bigtabs{display:grid!important;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;border-bottom:0!important}
.kpa-bigtabs button{border:1.5px solid var(--kl)!important;border-radius:14px!important;margin:0!important;background:var(--ks)!important;padding:12px 16px!important}
.kpa-bigtabs button:hover{border-color:color-mix(in srgb,var(--ka) 45%,var(--kl))!important}
.kpa-bigtabs button.on{border-color:var(--ka)!important;background:color-mix(in srgb,var(--ka) 7%,var(--ks))!important;box-shadow:0 0 0 3px color-mix(in srgb,var(--ka) 14%,transparent)}
.kpa-bigtabs button.on b{color:var(--kdn-accent-text,var(--ka))!important}
.kpa .kpa-why .col{gap:10px!important;padding:14px 16px!important;font-size:14px!important}
.kpa .kpa-why .h{display:flex;align-items:center;gap:8px;padding-bottom:8px;border-bottom:1px solid var(--kl)}.kpa .kpa-why .h b{font-size:15px}.kpa .kpa-why .h em{margin-left:auto;font-style:normal;padding:2px 10px;border-radius:99px;background:color-mix(in srgb,var(--ka) 12%,var(--ks));color:var(--kdn-accent-text,var(--ka));font-size:13px;font-weight:800}
.kpa .kpa-why li{grid-template-columns:minmax(0,1fr) auto 64px!important;padding:8px 10px!important}
.kpa .kpa-why li .nm{font-size:14px;font-weight:700;color:var(--ki)}
.kpa .kpa-why li .ty{padding:2px 9px;border-radius:99px;background:var(--ks);border:1px solid var(--kl);font-size:12.5px;font-weight:700;color:var(--kis);white-space:nowrap}.kpa .kpa-why li .ty.s{border-color:color-mix(in srgb,var(--info) 40%,var(--kl));color:var(--info)}
.kpa .kpa-why li b{text-align:right;font-size:15px!important}
.kpa .kpa-why p.cut{font-size:13px!important}
.kpa .kpa-why dl.calc{margin:0;display:grid;grid-template-columns:minmax(0,1fr) auto;gap:6px 12px;font-size:14px}
.kpa .kpa-why dl.calc dt{color:var(--kis)}.kpa .kpa-why dl.calc dd{margin:0;text-align:right;font-weight:800;color:var(--ki);white-space:nowrap}
.kpa .kpa-why dl.calc .minus{color:#15803d}
.kpa .kpa-why dl.calc dt.res,.kpa .kpa-why dl.calc dd.res{padding-top:8px;border-top:1.5px solid var(--ki);font-size:15px;color:var(--ki)}.kpa .kpa-why dl.calc dd.res{color:var(--ka);font-size:17px}
.kpa .kpa-why p.dim{font-size:12.5px!important}
.kpa .kpa-book th.st .pk{display:flex;align-items:center;gap:8px}
.kpa .kpa-book th.st .pk .nm{border:0;background:transparent;padding:4px 2px;font:inherit;font-weight:800;color:var(--ki);cursor:pointer;text-decoration:underline;text-decoration-color:var(--kl);text-underline-offset:3px}.kpa .kpa-book th.st .pk .nm:hover{color:var(--ka);text-decoration-color:var(--ka)}
.kpa .kpa-book tr.pk-on th.st,.kpa .kpa-book tr.pk-on td{background:color-mix(in srgb,var(--ka) 5%,var(--ks))}
.kpa .kpa-quick .cnt{margin-left:4px;color:var(--ka)}.kpa .kpa-chip-info{align-self:center;padding:6px 12px;border-radius:10px;background:var(--ks2);border:1px solid var(--kl);font-size:13px;color:var(--ki)}.kpa .kpa-chip-info b{color:var(--ka)}.kpa .kpa-btn.on{border-color:var(--ki);background:var(--ks2)}.kpa .kpa-pv .kpa-x{margin-left:auto}.kpa .kpa-quick .hintx{flex-basis:100%;font-size:12.5px;color:var(--kis)}
.kpa-tbin{display:flex;flex-wrap:wrap;align-items:center;gap:8px;padding:8px 10px 8px 14px;border-radius:12px;background:var(--ks2);border:1px solid var(--kl)}
.kpa-tbin .t{font-size:13px;font-weight:900;color:var(--ki);margin-right:2px}
.kpa-tbin .ci{display:inline-flex;align-items:center;gap:6px;height:36px;padding:0 4px 0 12px;border-radius:99px;background:var(--ks);border:1px solid var(--kl);font-size:13px}
.kpa-tbin .ci:hover{border-color:color-mix(in srgb,var(--ka) 45%,var(--kl))}
.kpa-tbin .ci>span{font-size:12px;font-weight:800;color:var(--km);white-space:nowrap}
.kpa-tbin .ci select,.kpa-tbin .ci input{height:30px!important;border:0!important;background:transparent!important;font-weight:800;color:var(--ki);padding:0 6px!important;box-shadow:none!important}
.kpa-tbin .ci select{padding-right:22px!important}.kpa-tbin .ci input[type=date]{width:128px}.kpa-tbin .ci em{font-style:normal;color:var(--km)}
.kpa-tbin .ci .mini{height:26px;padding:0 10px;border-radius:99px;border:1px solid var(--kl);background:var(--ks2);font:inherit;font-size:12px;font-weight:800;color:var(--kis);cursor:pointer;margin-right:2px}
.kpa-tbin .ci.info{padding:0 12px;color:var(--ki)}.kpa-tbin .ci.info b{color:var(--ka)}
.kpa-tbin .warn{flex-basis:100%;font-size:12px;color:var(--mid)}
.kpa-bigtabs{display:grid!important;grid-template-columns:repeat(2,minmax(0,1fr));gap:4px!important;padding:5px;border-radius:16px;background:var(--ks2);border:1px solid var(--kl)!important}
.kpa-bigtabs button{display:flex!important;align-items:center;gap:12px;border:0!important;border-radius:12px!important;background:transparent!important;box-shadow:none!important;padding:10px 16px!important}
.kpa-bigtabs button .ic{flex:none;color:var(--km)}.kpa-bigtabs button>span{display:grid;gap:2px;text-align:left}
.kpa-bigtabs button:hover{background:color-mix(in srgb,var(--ks) 60%,transparent)!important}
.kpa-bigtabs button.on{background:var(--ks)!important;box-shadow:0 1px 3px rgba(15,23,42,.12),0 0 0 1px var(--kl)!important}
.kpa-bigtabs button.on .ic{color:var(--ka)}.kpa-bigtabs button.on b{color:var(--ki)!important}
.kpa-utabs{display:flex!important;gap:2px!important;padding:0!important;border:0!important;border-bottom:1px solid var(--kl)!important;border-radius:0!important;background:transparent!important}
.kpa-utabs button{display:inline-flex;align-items:center;gap:7px;height:40px!important;padding:0 14px!important;border-radius:0!important;background:transparent!important;color:var(--kis)!important;box-shadow:none!important;border-bottom:3px solid transparent!important;margin-bottom:-1px!important}
.kpa-utabs button:hover{color:var(--ki)!important}.kpa-utabs button.on{color:var(--ki)!important;border-bottom-color:var(--ka)!important;font-weight:800}
.kpa-book .chk.num{font-weight:800;font-size:13px;color:#fff}.kpa-book .chk.num:not(.on){color:var(--km)}
.kpa-book td small.days{display:block;margin-top:2px;font-size:11px;color:var(--kis);white-space:nowrap}
.kpa-row.add .fld.chk{flex-direction:row;align-items:center;gap:6px}.kpa-row.add .hint{flex-basis:100%;color:var(--kis);font-size:12.5px}
.kpa-tour{--ka:var(--kdn-accent,#ea580c);--kl:var(--kdn-line,#e5e7eb);--ks:var(--kdn-surface,#fff);--ks2:var(--kdn-surface-2,#f4f5f7);--ki:var(--kdn-ink,#111827);--kis:var(--kdn-ink-soft,#4b5563);--km:var(--kdn-muted,#6b7280);position:fixed;inset:0;z-index:4000;font-size:14px;color:var(--ki)}
.kpa-tour .dim{position:fixed;inset:0;background:rgba(15,18,25,.55)}
.kpa-tour .spot{position:fixed;border-radius:14px;box-shadow:0 0 0 9999px rgba(15,18,25,.55),0 0 0 3px var(--ka);pointer-events:none;will-change:left,top,width,height}
.kpa-tour .card{position:fixed;padding:14px 16px 12px;border-radius:14px;background:var(--ks);border:1px solid var(--kl);box-shadow:0 18px 40px rgba(0,0,0,.28);animation:kpa-in .22s ease-out}
.kpa-tour .card.up{transform:translateY(-100%);animation:none}
.kpa-tour .hd{display:flex;align-items:center;gap:6px;font-size:12px;font-weight:800;color:var(--ka)}.kpa-tour .hd .x{margin-left:auto;border:0;background:transparent;color:var(--km);cursor:pointer;padding:2px;display:inline-flex}
.kpa-tour .tt{display:block;margin:6px 0 4px;font-size:16.5px;font-weight:900;letter-spacing:-.01em}
.kpa-tour p{margin:0 0 12px;font-size:14px;line-height:1.65;color:var(--kis);word-break:keep-all}
.kpa-tour .ft{display:flex;align-items:center;gap:8px}.kpa-tour .ft .dots{display:inline-flex;gap:5px;margin-right:auto}.kpa-tour .ft .dots i{width:6px;height:6px;border-radius:99px;background:var(--kl)}.kpa-tour .ft .dots i.on{width:16px;background:var(--ka)}
.kpa .kpa-tour-btn{display:inline-flex;align-items:center;gap:4px;margin-left:10px}
.kpa .kpa-hint{border-color:var(--kl)!important;background:var(--ks)!important;color:var(--kis)}
.kpa .kpa-hint>b{background:color-mix(in srgb,var(--ka) 12%,var(--ks))!important;color:var(--ka)!important}
/* 읽기 쉬운 대비: 흐린 회색 글씨를 한 단계 진하게 */
.kpa{--kis:color-mix(in srgb,var(--kdn-ink,#111827) 84%,var(--kdn-surface,#fff));--km:color-mix(in srgb,var(--kdn-ink,#111827) 68%,var(--kdn-surface,#fff))}
.kpa .kpa-title span{font-size:13.5px;color:var(--kis)}
.kpa-title .kpa-pills{display:flex;flex-wrap:wrap;gap:8px;margin-top:6px}
.kpa .kpa-pill{display:inline-flex;align-items:center;gap:6px;height:32px;padding:0 13px;border-radius:999px;border:1px solid var(--kl);background:var(--ks);color:var(--ki);font:inherit;font-size:13px;font-weight:800;cursor:pointer;transition:border-color .15s,background .15s}
.kpa .kpa-pill svg{color:var(--ka)}.kpa .kpa-pill:hover{border-color:var(--ka);background:color-mix(in srgb,var(--ka) 6%,var(--ks))}.kpa .kpa-pill.on{border-color:var(--ka);background:color-mix(in srgb,var(--ka) 10%,var(--ks));color:var(--ka)}
.kpa .kpa-tour-btn{margin-left:0}
/* 학기·마지막 수업일·남은 등교일: 한 덩어리 카드 */
.kpa .kpa-meta{display:flex!important;flex-wrap:nowrap;gap:0!important;border:1px solid var(--kl);border-radius:14px;background:var(--ks);overflow:hidden;box-shadow:0 1px 2px rgba(15,23,42,.04)}
.kpa .kpa-meta label,.kpa .kpa-meta .big{display:grid;gap:2px;align-content:center;padding:9px 18px!important;border:0!important;border-radius:0!important;background:transparent!important;min-width:0}
.kpa .kpa-meta>*+*{border-left:1px solid var(--kl)!important}
.kpa .kpa-meta label:hover{background:var(--ks2)!important}
.kpa .kpa-meta span{font-size:12px;font-weight:800;color:var(--km);letter-spacing:.01em}
.kpa .kpa-meta select,.kpa .kpa-meta input{height:28px!important;padding:0 2px!important;border:0!important;background:transparent!important;box-shadow:none!important;font:inherit;font-size:15px!important;font-weight:800!important;color:var(--ki)!important;cursor:pointer}
.kpa .kpa-meta .big{background:color-mix(in srgb,var(--ka) 6%,var(--ks))!important;text-align:right}.kpa .kpa-meta .big b{font-size:22px!important;line-height:28px!important;color:var(--ka)}
/* 현황: 보기 탭 + 숫자 + 도구를 한 줄로 */
.kpa-sum2{display:flex;flex-wrap:wrap;align-items:center;gap:10px 16px;border-bottom:1px solid var(--kl)}
.kpa-sum2 .kpa-utabs{border-bottom:0!important}
.kpa-sum2 .stats{display:inline-flex;gap:8px;flex-wrap:wrap}
.kpa-sum2 .st{display:inline-flex;align-items:center;gap:6px;height:32px;padding:0 12px;border-radius:999px;background:var(--ks2);font-size:13px;font-weight:700;color:var(--kis)}
.kpa-sum2 .st i{width:8px;height:8px;border-radius:99px;background:var(--km)}.kpa-sum2 .st b{font-size:15px;color:var(--ki)}
.kpa-sum2 .st.bad{background:var(--bad-bg);color:var(--bad)}.kpa-sum2 .st.bad i{background:var(--bad)}.kpa-sum2 .st.bad b{color:var(--bad)}
.kpa-sum2 .st.mid{background:var(--mid-bg);color:var(--mid)}.kpa-sum2 .st.mid i{background:var(--mid)}.kpa-sum2 .st.mid b{color:var(--mid)}
.kpa-sum2 .tools{margin-left:auto;display:flex;flex-wrap:wrap;gap:8px;padding-bottom:6px}
/* 과목별 출석부 표: 차시 칸 폭 고정, 학생 이름(왼쪽)과 합계(오른쪽)는 고정해서 가운데만 넘겨 봐요 */
.kpa .kpa-book{width:max-content;min-width:100%}
.kpa .kpa-book th.sx{width:78px;min-width:78px;max-width:78px;white-space:normal}
.kpa .kpa-book th.sx select.mth{width:100%;font-size:11.5px}
.kpa .kpa-book .rs{position:sticky;z-index:1;width:78px;min-width:78px;max-width:78px;padding-left:4px;padding-right:4px;white-space:normal;line-height:1.3}
.kpa .kpa-book .r0{right:0}.kpa .kpa-book .r1{right:78px}.kpa .kpa-book .r2{right:156px}.kpa .kpa-book .r3{right:234px;box-shadow:-8px 0 10px -8px rgba(15,23,42,.22)}
.kpa .kpa-book thead .rs{z-index:2}
.kpa .kpa-book tr.band th{padding:6px 8px;font-size:12.5px;font-weight:800;color:#fff;border-left:0}
.kpa .kpa-book tr.band th small{display:inline;margin-left:6px;font-size:11px;font-weight:600;color:inherit;opacity:.85}
.kpa .kpa-book tr.band th.bs{background:color-mix(in srgb,var(--ki) 78%,var(--ks))!important}
.kpa .kpa-book tr.band th.b1{background:#2563eb!important}.kpa .kpa-book tr.band th.b2{background:#16a34a!important}
.kpa .kpa-book tr.band th.st{color:var(--ki);font-size:13px}
.kpa .kpa-book tr.band th.r0w{right:0;width:234px;min-width:234px;max-width:234px}
.kpa .kpa-book tr.band th.bs{text-align:left!important;padding-left:14px}
.kpa .kpa-book th.b1c,.kpa .kpa-book td.b1c{border-left:2px solid #2563eb!important}
.kpa .kpa-book th.g2,.kpa .kpa-book td.g2{border-left:2px solid #16a34a!important}
.kpa .kpa-book .room-n{color:var(--mid)}.kpa .kpa-book .kpa-done{font-size:11.5px}.kpa .kpa-book thead th.st{position:sticky!important;left:0;z-index:3}
.kpa .kpa-book th.st{box-shadow:8px 0 10px -8px rgba(15,23,42,.18)}
.kpa .kpa-card.scroll{scrollbar-width:thin}
.kpa-bookwrap{display:grid;gap:8px;min-width:0}
.kpa-pager{display:flex;align-items:center;justify-content:flex-end;gap:6px}.kpa-pager span{margin-right:6px;font-size:13px;color:var(--kis)}.kpa-pager span b{color:var(--ki);margin-right:2px}.kpa-pager .kpa-btn{height:30px;padding:0 10px}
/* 이날 시간표(시간표 변경) */
.kpa-daytt{border:1px solid var(--kl);border-radius:12px;background:var(--ks2);overflow:hidden}
.kpa-daytt .hd{display:flex;align-items:center;gap:8px;width:100%;padding:10px 12px;border:0;background:transparent;font:inherit;color:var(--ki);cursor:pointer;text-align:left}
.kpa-daytt .hd span{font-size:12.5px;color:var(--kis)}.kpa-daytt .hd em{margin-left:auto;font-style:normal;font-size:12.5px;font-weight:800;color:var(--ka)}
.kpa-daytt ol{list-style:none;margin:0;padding:0 12px 8px;display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:6px}
.kpa-daytt li{display:grid;grid-template-columns:auto 1fr;align-items:center;gap:2px 8px;padding:6px 8px;border-radius:9px;background:var(--ks);border:1px solid var(--kl)}
.kpa-daytt li>span{font-size:12px;font-weight:800;color:var(--km)}.kpa-daytt li select{height:28px;font-size:13px;font-weight:700;min-width:0}
.kpa-daytt li small{grid-column:1/-1;font-size:11.5px;color:var(--mid);font-weight:700}
.kpa-daytt li.sw{border-color:var(--mid);background:var(--mid-bg)}
.kpa-daytt .ft{display:flex;flex-wrap:wrap;align-items:center;gap:8px;padding:0 12px 10px}.kpa-daytt .ft .kpa-x{margin-left:auto}
.kpa-modal .per button{display:inline-flex;flex-direction:column;align-items:center;justify-content:center;gap:0;min-width:46px;height:44px!important;line-height:1.15}.kpa-modal .per button small{font-size:10.5px;font-weight:600;opacity:.85}
.kpa-cal-main .day .ttm{font-style:normal;font-size:10.5px;font-weight:800;padding:0 5px;border-radius:5px;background:color-mix(in srgb,var(--info) 14%,var(--ks));color:var(--info)}
.kpa-modal .box{max-height:calc(100vh - 40px);overflow:auto}
/* 오늘과 고른 날 구분: 오늘은 '오늘' 표시, 고른 날은 진한 테두리와 옅은 배경 */
.kpa-cal-main .day.today{box-shadow:none!important}.kpa-cal-main .day .tdy{display:inline-block;height:17px;line-height:17px;margin-left:6px;padding:0 7px;border-radius:99px;background:var(--ka);color:#fff;font-style:normal;font-size:10.5px;font-weight:800;vertical-align:1px}
.kpa-cal-main .day.sel{box-shadow:0 0 0 2.5px var(--ki)!important;background:color-mix(in srgb,var(--ki) 6%,var(--ks))}
.kpa .kpa-att .today{box-shadow:none!important}.kpa .kpa-att th.today small{color:var(--ka);font-weight:800}
.kpa .kpa-att th.sel{background:var(--ki)!important;color:var(--ks)!important}.kpa .kpa-att th.sel small{color:var(--ks)!important}
.kpa .kpa-att td.sel{box-shadow:inset 2px 0 0 var(--ki),inset -2px 0 0 var(--ki)}
.kpa .kpa-wk th.sel{background:var(--ki)!important;color:var(--ks)!important}.kpa .kpa-wk th.sel small{display:block;font-size:10.5px;font-weight:700;opacity:.85}
.kpa .kpa-wk td.sel{box-shadow:inset 2px 0 0 var(--ki),inset -2px 0 0 var(--ki)}
.kpa-selday{display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin:0;padding:8px 12px;border-radius:10px;background:var(--ks2);font-size:13px;color:var(--kis)}.kpa-selday b{color:var(--ki)}.kpa-selday em{font-style:normal;color:var(--info);font-weight:700}.kpa-selday .kpa-x{margin-left:auto}
.kpa-week .cnt{display:grid!important;grid-template-columns:repeat(auto-fill,minmax(190px,1fr));gap:8px!important;align-items:stretch;margin-top:6px;padding-top:14px;border-top:1px dashed var(--kl)}
.kpa-week .cnt .lb{grid-column:1/-1}
.kpa-week .cnt span:not(.lb){justify-content:space-between}
.kpa .kpa-btn.danger{color:var(--bad)}.kpa .kpa-btn.danger:hover{border-color:var(--bad);background:var(--bad-bg)}.kpa-week .cnt .lb{padding:0!important;background:transparent!important;font-size:12.5px!important;font-weight:800;color:var(--km)!important}
.kpa-week .cnt span:not(.lb){display:inline-flex;align-items:center;gap:8px;padding:4px 4px 4px 12px!important;border-radius:10px!important;border:1px solid var(--kl);background:var(--ks)!important;font-size:13.5px!important;color:var(--ki)!important}
.kpa-week .cnt span em{font-style:normal;font-weight:700}
.kpa-week .cnt span b{display:inline-flex;align-items:baseline;gap:1px;min-width:34px;justify-content:center;padding:2px 8px;border-radius:7px;background:color-mix(in srgb,var(--info) 12%,var(--ks));color:var(--info)!important;font-size:15px;font-weight:900}
.kpa-week .cnt span b small{font-size:10.5px;font-weight:700}
.kpa-week .cnt span.zero{border-color:var(--mid)}.kpa-week .cnt span.zero b{background:var(--mid-bg);color:var(--mid)!important}
/* 보기 탭(과목 표/달력 등) v3: 크게, 회색 바탕 안에서 고른 탭은 흰 카드로 떠 보이게(design-taste-frontend: 대비로 강조) */
.kpa .kpa-utabs{display:inline-flex!important;gap:4px!important;padding:4px!important;border:1px solid color-mix(in srgb,var(--ki) 10%,transparent)!important;border-radius:14px!important;background:var(--ks2)!important}
.kpa .kpa-sum2 .kpa-utabs{border:1px solid color-mix(in srgb,var(--ki) 10%,transparent)!important;margin-bottom:8px}
.kpa .kpa-utabs button{display:inline-flex!important;align-items:center;gap:8px;height:44px!important;padding:0 20px!important;margin:0!important;border:0!important;border-radius:10px!important;background:transparent!important;color:var(--kis)!important;font-size:15.5px!important;font-weight:700!important;box-shadow:none!important;transition:background .15s,color .15s,transform .12s}
.kpa .kpa-utabs button:hover{color:var(--ki)!important;background:color-mix(in srgb,var(--ki) 5%,transparent)!important}
.kpa .kpa-utabs button:active{transform:scale(.97)}
.kpa .kpa-utabs button.on{background:var(--ks)!important;color:var(--ki)!important;font-weight:800!important;box-shadow:0 1px 3px rgba(20,24,33,.12),0 0 0 1px color-mix(in srgb,var(--ki) 8%,transparent)!important}
.kpa .kpa-utabs button.on svg{color:var(--ka)}
.kpa .kpa-utabs button em{font-style:normal;padding:2px 8px;border-radius:99px;background:color-mix(in srgb,var(--ki) 8%,transparent);font-size:13px;font-weight:700;color:var(--kis);font-variant-numeric:tabular-nums}
.kpa .kpa-utabs button.on em{background:color-mix(in srgb,var(--ka) 14%,var(--ks));color:var(--ka)}
@media (prefers-reduced-motion:reduce){.kpa .kpa-utabs button{transition:none}}
/* 담당 교사 탭 */
.kpa .kpa-bigtabs.is-3{grid-template-columns:repeat(3,minmax(0,1fr))!important}
.kpa-tt{display:grid;gap:14px}
.kpa-tt-h{display:flex;flex-wrap:wrap;align-items:flex-end;gap:12px 20px}
.kpa-tt-h .grp{display:flex;flex-wrap:wrap;gap:6px;align-self:center}
.kpa-tt-h .grp span{display:inline-flex;align-items:center;gap:6px;height:32px;padding:0 12px;border-radius:99px;border:1px solid color-mix(in srgb,var(--ki) 12%,transparent);background:var(--ks);font-size:13.5px;color:var(--kis);font-variant-numeric:tabular-nums}
.kpa-tt-h .grp span b{color:var(--ki);font-weight:800}.kpa-tt-h .grp span.none{border-style:dashed;color:var(--mid)}.kpa-tt-h .grp span.none b{color:var(--mid)}
.kpa-tt-h .all{display:flex;align-items:flex-end;gap:8px;margin-left:auto}
.kpa-tt-note{margin:0;font-size:14px;color:var(--kis)}.kpa-tt-note b{color:var(--ki)}
.kpa .kpa-tt-table{width:100%;border-collapse:separate;border-spacing:0;font-size:14.5px}
.kpa .kpa-tt-table :is(th,td){height:48px;padding:0 14px;border-bottom:1px solid color-mix(in srgb,var(--ki) 10%,transparent)!important;text-align:center!important}
.kpa .kpa-tt-table :is(th,td)+:is(th,td){border-left:1px solid color-mix(in srgb,var(--ki) 10%,transparent)!important}
.kpa .kpa-tt-table thead th{height:42px;background:var(--ks2);font-size:13px;font-weight:700;color:var(--kis)}
.kpa .kpa-tt-table :is(th,td).l{text-align:left!important}.kpa .kpa-tt-table .no{width:64px;color:var(--kis)}.kpa .kpa-tt-table .src{width:140px;font-size:13.5px;color:var(--kis)}
.kpa-tt-top{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px 16px}.kpa-tt-top .x{display:flex;gap:8px;flex-wrap:wrap}
.kpa .kpa-tt-table .n{width:84px;font-variant-numeric:tabular-nums}
.kpa .kpa-tt-table .grp{display:flex;flex-wrap:wrap;gap:6px}.kpa .kpa-tt-table .grp span{display:inline-flex;gap:6px;align-items:center;height:28px;padding:0 10px;border-radius:99px;border:1px solid color-mix(in srgb,var(--ki) 12%,transparent);font-size:13px;color:var(--kis)}.kpa .kpa-tt-table .grp span b{color:var(--ki)}.kpa .kpa-tt-table .grp span.none{border-style:dashed;color:var(--mid)}
.kpa .kpa-tt-table td.subj{vertical-align:top;padding-top:14px;width:180px;background:var(--ks)}.kpa .kpa-tt-table td.subj small{display:block;margin-top:2px;font-size:13px;color:var(--kis)}
.kpa .kpa-tt-table tr.first td{border-top:2px solid color-mix(in srgb,var(--ki) 16%,transparent)}
.kpa .kpa-tt-table .act{width:170px}
/* 학생별 담당교사 표: 내용 너비만큼(학생·교사 칸이 넓게 늘어나지 않게) · 모든 칸 가운데 · 칸마다 테두리 */
.kpa .kpa-tt-table.is-fit{width:auto;min-width:0;border:1px solid color-mix(in srgb,var(--ki) 12%,transparent);border-radius:12px;overflow:hidden}
.kpa .kpa-tt-table.is-fit :is(th,td){padding:0 12px;text-align:center!important;white-space:nowrap}
.kpa .kpa-tt-table.is-fit td.subj{width:auto;min-width:120px;text-align:center!important}
.kpa .kpa-tt-table.is-fit .src{width:auto}
.kpa .kpa-tt-table.is-fit td.subj+td,.kpa .kpa-tt-table.is-fit tr:not(.first) td:first-child{border-left:1px solid color-mix(in srgb,var(--ki) 10%,transparent)!important}
.kpa .kpa-tt-table.is-fit .kpa-tp{width:160px;max-width:160px;vertical-align:middle}
.kpa .kpa-tt-table.is-fit .kpa-tp-btn{height:34px}
.kpa .kpa-stus{display:flex;flex-wrap:wrap;gap:6px;padding:7px 0;max-width:520px;white-space:normal}.kpa .kpa-tt-table.is-fit .kpa-tp.is-chip{width:auto;max-width:none}.kpa .kpa-tp-chip{display:inline-flex;align-items:center;height:28px;padding:0 10px;border:1px solid color-mix(in srgb,var(--ki) 14%,transparent);border-radius:99px;background:var(--ks);color:var(--ki);font:inherit;font-size:13px;font-weight:700;cursor:pointer;transition:border-color .15s,background .15s}.kpa .kpa-tp-chip:hover,.kpa .kpa-tp-chip.on{border-color:var(--ka);background:color-mix(in srgb,var(--ka) 6%,var(--ks))}.kpa .kpa-tp-chip:active{transform:scale(.97)}@media (prefers-reduced-motion:reduce){.kpa .kpa-tp-chip{transition:none}.kpa .kpa-tp-chip:active{transform:none}}.kpa .kpa-tt-table.is-grp .src{white-space:normal;max-width:160px}
.kpa .kpa-tt-table tr.is-open td{background:color-mix(in srgb,var(--ka) 4%,var(--ks))}
.kpa .kpa-tt-table tr.kpa-tt-pickrow td{padding:0!important;height:auto!important;background:var(--ks2)}
.kpa .kpa-tt-pick{text-align:left!important}
.kpa-tt-pick{display:grid;gap:12px;padding:14px 16px 16px;border-left:3px solid var(--ka)}
.kpa-tt-pick .step{display:flex;flex-wrap:wrap;align-items:center;gap:8px 12px}
.kpa-tt-pick .step>i{display:inline-grid;place-items:center;width:22px;height:22px;border-radius:99px;background:var(--ki);color:var(--ks);font-style:normal;font-size:12px;font-weight:800}
.kpa-tt-pick .step>b{font-size:14.5px;color:var(--ki)}.kpa-tt-pick .step>b em{font-style:normal;color:var(--ka)}
.kpa-tt-pick .q{display:inline-flex;gap:6px;margin-left:4px}
.kpa-tt-pick .q button{height:30px;padding:0 10px;border:1px solid color-mix(in srgb,var(--ki) 14%,transparent);border-radius:99px;background:var(--ks);color:var(--kis);font:inherit;font-size:13px;font-weight:700;cursor:pointer;transition:border-color .15s,transform .12s}
.kpa-tt-pick .q button:hover{border-color:var(--ki);color:var(--ki)}.kpa-tt-pick .q button:active{transform:scale(.97)}
.kpa-tt-pick .chips{display:grid;grid-template-columns:repeat(auto-fill,minmax(180px,1fr));gap:8px}
.kpa-tt-pick .chip{display:grid;grid-template-columns:auto 1fr;grid-template-rows:auto auto;column-gap:8px;align-items:center;padding:8px 10px;border:1px solid color-mix(in srgb,var(--ki) 12%,transparent);border-radius:10px;background:var(--ks);cursor:pointer;transition:border-color .15s,background .15s}
.kpa-tt-pick .chip input{grid-row:span 2;width:18px;height:18px;accent-color:var(--ka)}
.kpa-tt-pick .chip .nm{font-size:14px;font-weight:700;color:var(--ki)}.kpa-tt-pick .chip small{font-size:13px;color:var(--kis)}
.kpa-tt-pick .chip:hover{border-color:color-mix(in srgb,var(--ki) 30%,transparent)}
.kpa-tt-pick .chip.on{border-color:var(--ka);background:color-mix(in srgb,var(--ka) 8%,var(--ks))}
.kpa-tt-pick .apply{min-width:240px}
.kpa-tt-x{display:flex;flex-wrap:wrap;align-items:center;gap:8px 10px;padding:12px 14px;border-radius:12px;background:var(--ks2);border:1px solid color-mix(in srgb,var(--ki) 8%,transparent)}
.kpa-tt-x>span{flex:1 1 320px;font-size:14px;color:var(--kis)}.kpa-tt-x>span b{color:var(--ki);margin-right:6px}
.kpa-tp{position:relative;display:inline-block;width:100%;max-width:300px}
.kpa .kpa-tp-btn{display:flex;align-items:center;justify-content:space-between;gap:8px;width:100%;height:40px;padding:0 12px;border:1px solid color-mix(in srgb,var(--ki) 16%,transparent);border-radius:10px;background:var(--ks);color:var(--ki);font:inherit;font-size:14.5px;font-weight:700;cursor:pointer;text-align:left;transition:border-color .15s,box-shadow .15s}
.kpa .kpa-tp-btn:hover{border-color:color-mix(in srgb,var(--ki) 34%,transparent)}
.kpa .kpa-tp-btn.on,.kpa .kpa-tp-btn:focus-visible{border-color:var(--ka);box-shadow:0 0 0 3px color-mix(in srgb,var(--ka) 16%,transparent);outline:0}
.kpa .kpa-tp-btn i{font-style:normal;font-weight:500;color:var(--km)}.kpa .kpa-tp-btn i.inh{color:var(--kis)}
.kpa .kpa-tp-btn svg{flex:none;color:var(--km);transition:transform .15s}.kpa .kpa-tp-btn.on svg{transform:rotate(180deg)}
.kpa-tp-pop{position:fixed;z-index:3000;display:grid;gap:6px;padding:8px;border-radius:12px;background:var(--kdn-surface,#fff);border:1px solid color-mix(in srgb,var(--kdn-ink,#1f2430) 12%,transparent);box-shadow:0 16px 36px rgba(15,18,25,.18);color:var(--kdn-ink,#1f2430);font-size:14.5px;animation:kpa-in .14s ease-out}
.kpa-tp-pop input{height:38px;padding:0 10px;border:1px solid color-mix(in srgb,var(--kdn-ink,#1f2430) 14%,transparent);border-radius:8px;background:var(--kdn-surface-2,#f4f5f7);color:inherit;font:inherit}
.kpa-tp-pop input:focus{outline:2px solid var(--kdn-accent,#cf4a12);outline-offset:-1px;background:var(--kdn-surface,#fff)}
.kpa-tp-pop ul{list-style:none;margin:0;padding:0;max-height:240px;overflow:auto;display:grid;gap:2px}
.kpa-tp-pop li button{display:flex;align-items:center;justify-content:space-between;width:100%;height:38px;padding:0 10px;border:0;border-radius:8px;background:transparent;color:inherit;font:inherit;font-weight:600;cursor:pointer;text-align:left}
.kpa-tp-pop li button:hover{background:color-mix(in srgb,var(--kdn-ink,#1f2430) 6%,transparent)}
.kpa-tp-pop li button.on{background:color-mix(in srgb,var(--kdn-accent,#cf4a12) 10%,transparent);color:var(--kdn-accent-text,#b23e0c);font-weight:800}
.kpa-tp-pop li.none{padding:8px 10px;font-size:13.5px;color:var(--kdn-muted,#5d6574)}
.kpa-tp-new,.kpa-tp-clear{display:flex;align-items:center;gap:6px;height:38px;padding:0 10px;border:0;border-top:1px solid color-mix(in srgb,var(--kdn-ink,#1f2430) 10%,transparent);background:transparent;color:var(--kdn-accent-text,#b23e0c);font:inherit;font-weight:700;cursor:pointer;text-align:left;border-radius:0}
.kpa-tp-clear{color:var(--kdn-muted,#5d6574);font-weight:600}
.kpa-tt-h .all .fld{min-width:220px}
.kpa .kpa-tt-table tbody tr:hover td{background:color-mix(in srgb,var(--ki) 3%,transparent)}
.kpa-back{display:flex;margin:-6px 0 -4px}
.kpa-back button{display:inline-flex;align-items:center;gap:7px;height:34px;padding:0 14px 0 10px;border:1px solid var(--kl);border-radius:999px;background:var(--ks);color:var(--ki);font:inherit;font-size:13.5px;font-weight:800;cursor:pointer;transition:border-color .15s,box-shadow .15s}
.kpa-back button span{font-weight:600;color:var(--kis);padding-left:8px;border-left:1px solid var(--kl)}
.kpa-back button:hover{border-color:var(--ka);box-shadow:0 2px 8px color-mix(in srgb,var(--ka) 18%,transparent)}
.kpa-pane{display:grid;grid-template-columns:minmax(0,1fr);gap:16px;min-width:0;animation:kpa-in .22s ease-out}
@keyframes kpa-in{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}
@media (prefers-reduced-motion:reduce){.kpa-pane{animation:none}}
.kpa-bulk .mix{display:inline-flex;gap:6px}.kpa-bulk .mix em{font-style:normal;font-size:13px;padding:2px 9px;border-radius:999px;background:var(--ks);border:1px solid var(--kl);color:var(--kis)}.kpa-bulk .mix em b{color:var(--ki)}
.kpa-bulk small{color:var(--km);font-size:12.5px;margin-left:auto}
.kpa-book th select.mth{display:block;margin:2px auto 0;max-width:100%;height:24px;padding:0 4px;border:1px solid transparent;border-radius:6px;background:transparent;color:var(--kis);font:inherit;font-size:12px;text-align:center;text-align-last:center;cursor:pointer;appearance:none;-webkit-appearance:none}
.kpa-book th select.mth:hover,.kpa-book th select.mth:focus{border-color:var(--kl);background:var(--ks);color:var(--ki)}
@media (max-width:860px){.kpa-steps{grid-auto-flow:row;grid-template-columns:1fr 1fr}.kpa-steps button:nth-child(3){border-left:0}.kpa-steps button:nth-child(n+3){border-top:1px solid var(--kl)}}
@media (max-width:640px){
  .kpa-head{align-items:stretch}.kpa-meta{display:grid;grid-template-columns:1fr 1fr;width:100%}.kpa-meta label:first-child{grid-column:1/-1}.kpa-meta select,.kpa-meta input{width:100%}
  .kpa-steps button{padding:10px 12px;gap:8px}.kpa-steps small{display:none}
  .kpa-sum .s{min-width:0;flex:1 1 30%}.kpa-sum .tools{margin-left:0;width:100%;justify-content:space-between}
  .kpa-row .fld{flex:1 1 140px}.kpa-row .fld select,.kpa-row .fld input{width:100%!important}.kpa-row .hint{padding-bottom:0}
  .kpa-next{padding-right:0}.kpa-next button{width:100%;justify-content:center}
  .kpa .kpa-st .hs,.kpa .kpa-st .hi{display:none}.kpa .kpa-st :is(th,td){padding:8px 6px}
  .kpa-hint{flex-wrap:wrap}.kpa-hint>span{flex-basis:100%}
  .kpa-cal-main{padding:10px}.kpa-cal-main .day{min-height:44px;padding:4px 5px}.kpa-cal-main .day small{font-size:10px}
}
/* ── 예방지도 출석부 단계 상단 정리(taste: 중립색 + 강조색 하나, 가는 선, 한 가지 입력 칸 모양) ── */
.kpa-booktop{display:flex;align-items:stretch;gap:10px}.kpa-booktop .kpa-bigtabs{flex:1;min-width:0}
.kpa-dl{position:relative;display:flex}
.kpa .kpa-dl-btn{height:auto;min-height:44px;padding:0 16px;border-radius:14px;font-size:14px;gap:8px}
.kpa .kpa-dl-btn .chev{transition:transform .15s;color:var(--km)}.kpa .kpa-dl-btn.on{border-color:var(--ka)}.kpa .kpa-dl-btn.on .chev{transform:rotate(180deg);color:var(--ka)}
.kpa-dl-menu{position:absolute;right:0;top:calc(100% + 8px);z-index:40;width:min(470px,calc(100vw - 32px));padding:4px 6px;border:1px solid var(--kl);border-radius:14px;background:var(--ks);box-shadow:0 18px 40px rgba(15,23,42,.16);animation:kpa-in .14s ease-out}
.kpa-dl-menu .it{display:flex;flex-wrap:wrap;align-items:center;gap:8px 12px;padding:12px 10px}.kpa-dl-menu .it+.it{border-top:1px solid var(--kl)}
.kpa-dl-menu .tx{display:grid;gap:2px;flex:1 1 170px;min-width:0}.kpa-dl-menu .tx b{font-size:14px;color:var(--ki)}.kpa-dl-menu .tx small{font-size:13px;color:var(--km)}
.kpa-dl-menu .bt{display:flex;gap:6px;flex:none}
.kpa-dl-menu select{height:36px;max-width:170px;padding:0 8px;border:1px solid var(--kl);border-radius:10px;background:var(--ks);color:var(--ki);font:inherit;font-size:13px;font-weight:600;cursor:pointer}
@media (max-width:900px){.kpa-booktop{flex-direction:column}.kpa-dl{justify-content:flex-end}}
@media (prefers-reduced-motion:reduce){.kpa-dl-menu{animation:none}.kpa .kpa-dl-btn .chev{transition:none}}
/* 과목 카드: 과목 이름 줄 + 가는 선으로 나눈 '과목'·'채우기' 설정 */
.kpa .kpa-sbh{display:grid;padding:0}
.kpa-sbh .hd{display:flex;flex-wrap:wrap;align-items:center;gap:8px 14px;padding:14px 16px}
.kpa-sbh .subj{position:relative;display:inline-flex}.kpa-sbh .sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
.kpa .kpa-sbh .subj select{height:42px;padding:0 34px 0 12px;border:1px solid var(--kl);border-radius:10px;background-color:var(--ks);font:inherit;font-size:17px;font-weight:800;color:var(--ki);cursor:pointer;transition:border-color .15s}
.kpa .kpa-sbh .subj select:hover{border-color:color-mix(in srgb,var(--ki) 30%,var(--kl))}
.kpa-sbh .meta{font-size:14px;color:var(--kis)}.kpa-sbh .meta b{color:var(--ki);font-weight:700}
.kpa .kpa-sbh .print{margin-left:auto}
.kpa .kpa-sbh .kpa-tbin{border:0!important;border-top:1px solid var(--kl)!important;border-radius:0!important;background:transparent!important;padding:12px 16px!important}
/* 채우기·과목 설정 줄(학생별·과목별 같은 모양): 이름은 칸 위, 칸은 38px 한 모양 */
.kpa .kpa-tbin{display:flex;flex-wrap:wrap;align-items:flex-end;gap:10px 14px;padding:12px 16px;border-radius:14px;background:var(--ks);border:1px solid var(--kl)}
.kpa .kpa-tbin .t{align-self:flex-end;min-width:52px;margin:0;line-height:38px;font-size:13px;font-weight:800;color:var(--km)}.kpa .kpa-tbin>.mix{align-self:flex-end;margin-bottom:6px}
.kpa .kpa-tbin .ci{display:grid;gap:5px;height:auto;padding:0;border:0;border-radius:0;background:transparent}
.kpa .kpa-tbin .ci:hover{border-color:transparent}
.kpa .kpa-tbin .ci>span{font-size:13px;font-weight:600;color:var(--km);white-space:nowrap}.kpa .kpa-tbin .ci>span .auto{margin-left:4px;font-weight:700;color:var(--ka)}
.kpa .kpa-tbin .ci select,.kpa .kpa-tbin .ci input{height:38px!important;padding:0 10px!important;border:1px solid var(--kl)!important;border-radius:10px!important;background:var(--ks)!important;font-size:14px;font-weight:600;color:var(--ki);box-shadow:none!important;transition:border-color .15s}
.kpa .kpa-tbin .ci select{padding-right:28px!important}
.kpa .kpa-tbin .ci select:hover,.kpa .kpa-tbin .ci input:hover{border-color:color-mix(in srgb,var(--ki) 30%,var(--kl))!important}
.kpa .kpa-tbin .ci select:focus-visible,.kpa .kpa-tbin .ci input:focus-visible{outline:2px solid var(--ka);outline-offset:1px}
.kpa .kpa-tbin .ci.per{grid-template-columns:auto auto auto auto;align-items:center;column-gap:6px}.kpa .kpa-tbin .ci.per>span{grid-column:1/-1}
.kpa .kpa-tbin .ci input[type=date]{width:150px}.kpa .kpa-tbin .ci input[type=number]{width:96px}
.kpa .kpa-tbin .ci .mini{height:38px;margin:0;padding:0 12px;border-radius:10px;border:1px solid var(--kl);background:var(--ks);font-size:13px;font-weight:700;color:var(--kis);transition:border-color .15s,color .15s}.kpa .kpa-tbin .ci .mini:hover{border-color:var(--ki);color:var(--ki)}.kpa .kpa-tbin .ci .mini:active{transform:scale(.97)}
.kpa .kpa-tbin .ci.tp .kpa-tp{min-width:200px}.kpa .kpa-tbin .ci.tp .kpa-tp-btn{height:38px}
.kpa .kpa-tbin .warn{flex-basis:100%}
@media (max-width:640px){.kpa .kpa-tbin .t{flex-basis:100%}.kpa .kpa-sbh .print{margin-left:0}}

/* 단계 화면 통일: 왼쪽 목록에서 고른 줄은 5단계(추가학습 계획서) 과목 목록과 같은 진한 칸으로 */
.kpa .kpa-list button.on,.kpa .kpa-tw2-list button.on{background:var(--ki)!important;color:var(--ks)!important;box-shadow:none!important}
.kpa .kpa-list button.on b,.kpa .kpa-tw2-list button.on .tx b{color:var(--ks)!important}
.kpa .kpa-list button.on small,.kpa .kpa-list button.on .nm small,.kpa .kpa-tw2-list button.on .tx small{color:color-mix(in srgb,var(--ks) 72%,transparent)!important}
.kpa .kpa-list button.on em{background:color-mix(in srgb,var(--ks) 18%,transparent)!important;color:var(--ks)!important}
.kpa .kpa-tw2-list button.on .ic{border-color:color-mix(in srgb,var(--ks) 50%,transparent)!important;color:var(--ks)!important}
.kpa .kpa-list button,.kpa .kpa-tw2-list button{border-radius:9px}
`;
