import LoadState from "./LoadState.jsx";
import { batchRows, PLAN_COLUMNS, isContentLink } from "./addPlanBatch.js";
import MinimumPrint from "./MinimumPrint.jsx";
import PlanRecognition from "./PlanRecognition.jsx";
import StudentTeachers from "./StudentTeachers.jsx";
import FailConfirm from "./FailConfirm.jsx";
import FailByStudent from "./FailByStudent.jsx";
import PlanDownloads from "./PlanDownloads.jsx";
import { getUiMode } from "./uiMode.js";
// 최성보 '추가학습 계획서': 학교 양식(2026학년도 2학기 (과목명) 추가학습 운영 계획)대로 과목마다 계획을 적고 한글(HWPX)로 받아요.
// 저장: kd_addplan_v1:{학년도}:{학기}:g{학년} → { [과목]: 계획 } (과목 대표 교사 1인이 작성, 같은 학년 선생님이 함께 봐요)
import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import MoreMenu from "./MoreMenu.jsx";
import { Check, ChevronDown, Settings2, ListChecks, Download, Eye, FileDown, Files, Loader2, Minus, Plus, RotateCcw, Save, Search, StickyNote, Trash2, Wand2, X } from "lucide-react";
import { readStorage, updateStorage } from "./storage.js";
import { ADD_METHODS, methodLabel, CREDIT_TABLE, EMO_CAP, EMO_MAX, EMO_BLOCK, programPeriod, emoWhenText, DEFAULT_EMO_TOPIC, MEMO_GUIDE, SPLIT_MODES, splitFor, changeSplit, sumHours, MAX_HOURS, hoursOf, buildRows, hiddenPlanSlots, reconfigurePlan, checkPlan, freshPlan, buildAddPlanHwpx, buildAddPlanHwpxMany } from "./addPlanHwpx.js";
import { ATTEND_MEMO, buildAddAttendHwpx } from "./addAttendHwpx.js";
import AddDates from "./AddDates.jsx";
import { awayOf, clashes, dateGroups, dateScope, daysOf, patchBook, periodOf, readProgramPeriod, withHours } from "./addDates.js";
import { setDraft, waiting, withDraft } from "./addFail.js";
import { builtInUnits, fillTaskTopics } from "./curriculum2022.js";

// 학년 공통 입력은 달력 검사를 거친 뒤에만 여러 과목에 반영한다.
function ProgramInput({ value, year, onCommit, ...props }) {
  const [draft, setDraft] = useState(null);
  const text = draft ?? value;
  const { error } = readProgramPeriod(text, year);
  const finish = () => {
    if (draft === null || error) return;
    if (text !== value) onCommit(text);
    setDraft(null);
  };
  return <>
    <input {...props} value={text} onChange={e => setDraft(e.target.value)} onBlur={finish}
      onKeyDown={e => { if (e.key === "Escape") setDraft(null); if (e.key === "Enter" && !e.nativeEvent.isComposing) e.target.blur(); }}
      aria-invalid={!!error} />
    {error && <span className="kap-period-error" role="alert">{error} {draft !== null && "저장하지 않았습니다."}</span>}
  </>;
}

export const planKeyOf = (year, sem, grade) => `kd_addplan_v1:${year}:${sem}:g${grade}`;
const METHOD_TONE = { emo: "m", task: "g", online: "w" };

// 과목별 입력과 학년 공통 수정은 같은 문서를 쓴다. 짧은 간격의 입력을 순서대로
// 한 번에 적용하고, 재조회는 직전 화면의 쓰기가 끝난 다음 시작한다.
const writing = new Map();
function validPlans(value) {
  const record = obj => obj && typeof obj === "object" && !Array.isArray(obj);
  if (!record(value)) return false;
  return Object.entries(value).every(([name, p]) => {
    if (!record(p)) return false;
    if (name === "__shared") return true;
    if (p.split !== undefined && !record(p.split)) return false;
    if (p.teacherPool != null && !Array.isArray(p.teacherPool)) return false;
    return p.rows === undefined || (Array.isArray(p.rows) && p.rows.every(record));
  });
}
function usePlanStorage(key, showToast) {
  const [all, setAll] = useState(null);
  const [saved, setSaved] = useState("");
  const [reload, setReload] = useState(0);
  const [loadError, setLoadError] = useState(false);
  const queue = useRef([]);
  const timer = useRef();
  const active = useRef(false);
  const saving = useRef(null);

  const flush = () => {
    window.clearTimeout(timer.current);
    if (saving.current) return saving.current;
    if (!queue.current.length) return Promise.resolve(true);
    const commit = async () => {
      if (active.current) setSaved("saving");
      while (queue.current.length) {
        const batch = queue.current.slice();
        const result = await updateStorage(key, {}, current => {
          if (!validPlans(current)) throw new Error("저장된 계획서의 형식을 확인하세요. 기존 자료는 유지됩니다.");
          return batch.reduce((value, apply) => apply(value), current);
        }, { requireLoaded: true })
          .catch(e => ({ ok: false, error: e?.message }));
        if (!result?.ok) {
          if (active.current) setSaved("error");
          showToast(result?.error || "저장에 실패했습니다. 입력 내용을 확인하고 다시 저장해 주세요.", "error");
          return false;
        }
        queue.current.splice(0, batch.length);
        if (!queue.current.length && active.current && result.value) setAll(result.value);
      }
      if (active.current) setSaved("saved");
      return true;
    };
    const request = commit().finally(() => {
      saving.current = null;
      if (writing.get(key) === request) writing.delete(key);
    });
    saving.current = request;
    writing.set(key, request);
    return request;
  };
  const stage = (apply, now = false) => {
    setAll(apply);
    queue.current.push(apply);
    window.clearTimeout(timer.current);
    if (now) return flush();
    setSaved("dirty");
    timer.current = window.setTimeout(flush, 650);
  };
  useEffect(() => {
    active.current = true;
    let cancelled = false;
    setLoadError(false);
    const load = async () => {
      await writing.get(key);
      const value = await readStorage(key, {}, { throwOnError: true });
      if (!validPlans(value)) throw new Error("계획서 형식을 확인하세요.");
      if (!cancelled) setAll(value);
    };
    load().catch(() => { if (!cancelled) setLoadError(true); });
    const leave = e => {
      if (!queue.current.length) return;
      flush();
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", leave);
    return () => {
      cancelled = true;
      active.current = false;
      window.removeEventListener("beforeunload", leave);
      flush();
    };
  }, [key, reload]);
  return { all, saved, stage, flush, loadError, retry: () => setReload(v => v + 1) };
}

export default function AddLearningPlan(props) {
  return <PlanEditor key={planKeyOf(props.year, props.sem, props.grade)} {...props} />;
}


function PlanEditor({ initialSubject, initialRecognition, initialFail = "", registered = [], recognitionOf, confirmOf, draft, setDraft: changeDraft = () => {}, dateInfo = {}, onConfirm, onTeacher, rosterNames = {}, targetsOf = () => ({ targets: [], unsure: 0 }), onEditTeachers, linkRate, onShowBook, year, sem, grade, subjects = [], creditOf = () => 4, teachersOf = () => [], allTeachersOf = () => [], by = "", showToast = () => {} }) {
  // 화면: "" 운영 일정 · "fail" 미도달 확정 · "credit" 학생별 인정 · "teachers" 학생별 담당 선생님 · "dates" 출석부 날짜
  const [view, setView] = useState(initialFail ? "fail" : initialRecognition ? "credit" : "");
  // 미도달 확정은 학생별로 과목을 고르거나 과목별로 학생을 고른다.
  const [failBy, setFailBy] = useState("student");
  // 고르기는 화면에만 두고, '확정'을 눌러야 저장한다. 저장하지 못하면 고른 것은 그대로 남는다.
  const [confirming, setConfirming] = useState(false);
  const pickFail = (entry, saved) => changeDraft(d => setDraft(d, entry, saved));
  const confirmFail = async entries => {
    if (confirming || !entries.length) return false;
    setConfirming(true);
    const ok = await Promise.resolve(onConfirm(entries)).catch(() => false);
    setConfirming(false);
    if (!ok) return false;
    changeDraft(d => entries.reduce((rest, e) => setDraft(rest, e, e.on), d));
    const people = new Set(entries.map(e => e.sid)).size, picked = entries.filter(e => e.on);
    const what = list => (list.length === 1 ? list[0].subject : `${list.length}과목`);
    showToast(people > 1 ? `${people}명의 미도달 과목을 확정했습니다.` : picked.length ? `${entries[0].label} · ${what(picked)} 미도달을 확정했습니다.` : `${entries[0].label} · ${what(entries)} 확정을 해제했습니다.`, "success");
    return true;
  };
  // 출석부 날짜: 고친 값은 저장을 누르거나 출석부·총괄표를 받을 때 저장한다.
  const [single, setSingle] = useState(false);
  const [currentRow, setCurrentRow] = useState(0);
  const [dateBy, setDateBy] = useState("all");
  const [dateSaving, setDateSaving] = useState(false);
  const { saved: savedBook, draft: dateDraft = {}, setDraft: setDateDraft = () => {}, onSave: onSaveDates, absences, off, endDate, basis } = dateInfo;
  const book = useMemo(() => patchBook(savedBook, dateDraft), [savedBook, dateDraft]);
  const scopeText = scope => [
    scope.names.length && `과목별 변경 · ${scope.names.join(", ")}`,
    scope.common && `학년 공통 · 기간·수업일·등교일 변경 ${scope.common}건 (다른 과목에도 반영)`,
    Object.keys(scope.rest).length && "선택하지 않은 과목의 변경은 저장 전으로 남습니다.",
  ].filter(Boolean).join("\n");
  const saveDates = async (scope, printing = "") => {
    if (!scope.dirty) return true;
    if (dateSaving) return false;
    if ((printing || scope.common || scope.names.length > 1)
        && !window.confirm(`${scopeText(scope)}\n\n${printing ? `출력 대상 · ${printing}\n출석부 변경을 저장한 뒤 출력할까요?` : "출석부 변경을 저장할까요?"}`)) return false;
    setDateSaving(true);
    try { return !!(await onSaveDates(scope.patch)); }
    catch { showToast("출석부 날짜를 저장하지 못했습니다. 다시 시도하세요.", "error"); return false; }
    finally { setDateSaving(false); }
  };
  const dateView = () => {
    const period = periodOf(book, { year, sem, endDate }), allDays = daysOf(period, off, endDate), days = allDays.filter(d => !book.skip?.[d]);
    return { period, allDays, days, away: awayOf(book, absences), recorded: awayOf({}, absences) };
  };
  const [batch, setBatch] = useState(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const teacherRef = useRef(null);
  const editorRef = useRef(null);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [toolsOpen, setToolsOpen] = useState(false);
  const key = planKeyOf(year, sem, grade);
  const { all, saved, stage, flush, loadError, retry } = usePlanStorage(key, showToast);
  const [subject, setSubjectName] = useState(subjects.includes(initialSubject) ? initialSubject : subjects[0] || "");
  const [addName, setAddName] = useState("");
  const [unitsOpen, setUnitsOpen] = useState(false);
  const [find, setFind] = useState("");
  const [busy, setBusy] = useState(false);
  // 새 과목의 첫 렌더부터 이전 과목의 붙여넣기 미리보기가 섞이지 않게 함께 전환한다.
  const setSubject = React.useCallback(next => {
    setBatch(null);
    setUnitsOpen(false);
    setAddName("");
    setCurrentRow(0);
    setSubjectName(next);
  }, []);
  useEffect(() => { if (subjects.length && !subjects.includes(subject)) setSubject(subjects[0]); }, [subjects, subject, setSubject]);

  // 학점에 따라 자동 배정: 과목 자료의 학점으로 시수 · 방법별 시수 · 시수별 줄을 바로 만들어요
  const modeOf = m => (!m || m === "base" ? "mix" : m === "taskEmo" ? "task" : m);
  // 정서적 지원 프로그램(학년 공통, SLAT 등): 이름 · 운영시기를 한 곳에 두고 모든 과목에 같이 써요
  const shared = all?.__shared || {};
  // 정서 줄 이름 넣기: 1~4번째 정서 줄은 첫 프로그램, 5~8번째는 둘째 프로그램
  const emoNames = (rows, a, b) => { let n = 0; return (rows || []).map(r => { if (r.method !== "emo") return r; const k = n; n += 1; const t = k < EMO_BLOCK ? a : b; return t == null ? r : { ...r, topic: t }; }); };
  const withShared = p => ({ ...p, ...(shared.emoWhen != null ? { emoWhen: shared.emoWhen } : {}), ...(shared.emoWhen2 != null ? { emoWhen2: shared.emoWhen2 } : {}), rows: emoNames(p.rows, shared.emoTopic, shared.emoTopic2) });
  // 담당교사 기본값: 그 과목을 맡은 모든 반 선생님(홈페이지 계정) + 대상 학생 선생님
  const teachersAll = s => [...new Set([...allTeachersOf(s), ...teachersOf(s)].map(x => String(x).trim()).filter(Boolean))];
  const freshOf = (s, mode = "mix", fill = true) => { const p0 = freshPlan(s, Number(creditOf(s)) || 4, teachersAll(s).join(", "), mode); const sp = splitFor(p0.credit, mode, shared.emoHours ?? null); const p = { ...p0, split: sp, rows: buildRows(sp) }; return withShared(fill ? { ...p, rows: fillTaskTopics(p.rows, builtInUnits(s, { year, grade })) } : p); };
  const [allMode, setAllMode] = useState("mix");
  const [allFill, setAllFill] = useState(true);
  const fresh = useMemo(() => freshOf(subject), [subject, shared.emoTopic, shared.emoTopic2, shared.emoWhen, shared.emoWhen2, shared.emoHours]); // eslint-disable-line react-hooks/exhaustive-deps
  const planOf = s => ({ ...freshOf(s), ...(all?.[s] || {}) });
  const [memoOpen, setMemoOpen] = useState(false);
  const plan = { ...fresh, ...(all?.[subject] || {}) };
  const credit = Number(plan.credit) || 4;
  const total = hoursOf(credit);
  const sum = sumHours(plan.split);
  const periodIssues = p => [0, 1].filter(i => p.split?.emo > i * EMO_BLOCK)
    .map(i => readProgramPeriod(programPeriod(p, i), year).error).filter(Boolean);
  const issues = [...checkPlan(plan), ...periodIssues(plan)];
  const periodsOK = items => {
    // 입력 중인 잘못된 날짜는 아직 공통 설정에 올리지 않은 상태다.
    const error = editorRef.current?.querySelector(".kap-period-error");
    if (error && items.some(p => p.subject === subject)) {
      showToast(error.textContent, "error");
      error.previousElementSibling?.focus();
      return false;
    }
    const first = items.find(p => periodIssues(p).length);
    if (!first) return true;
    showToast(`${first.subject} · ${periodIssues(first)[0]} 운영시기를 확인하세요.`, "error");
    return false;
  };

  const save = (next, now = false) => {
    const value = { ...next, subject, updatedAt: new Date().toISOString(), updatedBy: by };
    return stage(cur => ({ ...cur, [subject]: value }), now);
  };
  const edit = patch => save({ ...plan, ...patch });
  const saveNow = async () => {
    if (!periodsOK([plan])) return;
    const ok = saved === "error" || saved === "dirty" ? await flush() : await save(plan, true);
    if (ok) showToast("추가학습 계획을 저장했습니다.", "success");
  };
  // 단원 목록: 과목마다 저장(없으면 2022 개정 교육과정 참고 영역). 보충과제 주제를 차례로 채워요.
  const unitsText = plan.units ?? builtInUnits(subject, { year, grade }).join("\n");
  const unitList = String(unitsText).split("\n").map(x => x.trim()).filter(Boolean);
  const repartition = (p, split, units) => {
    const change = reconfigurePlan(p, split);
    const rows = emoNames(change.rows, shared.emoTopic, shared.emoTopic2);
    return { ...change, rows: units ? fillTaskTopics(rows, units) : rows };
  };
  const confirmChange = split => {
    const slots = hiddenPlanSlots(plan, split);
    return !slots.length || window.confirm(`기존 ${slots.join(", ")}차시의 일부 입력이 새 계획서에서 빠집니다. 변경할까요?\n\n빠진 내용은 초안에 보관하고, 같은 구성으로 돌아오면 복원합니다.`);
  };
  const setCredit = c => {
    const split = splitFor(c, modeOf(plan.mode), shared.emoHours);
    if (confirmChange(split)) edit({ credit: c, ...repartition(plan, split, unitList) });
  };
  const setSplit = (k, v) => {
    const split = changeSplit(credit, modeOf(plan.mode), plan.split, k, v);
    if (!confirmChange(split)) return;
    edit(repartition(plan, split));
    if (k === "emo") setShared({ emoHours: split.emo });
  };
  const setRow = (i, patch) => edit({ rows: plan.rows.map((r, j) => (j === i ? { ...r, ...patch } : r)) });
  // 공통 값 바꾸기: 저장된 모든 과목 계획의 정서 지원 줄 · 운영시기를 한 번에 바꿔요
  const setShared = patch => {
    const stamp = { updatedAt: new Date().toISOString(), updatedBy: by };
    const apply = cur => { const next = { ...(cur || {}), __shared: { ...((cur || {}).__shared || {}), ...patch } };
      Object.keys(next).forEach(k => { if (k === "__shared" || !next[k] || typeof next[k] !== "object") return; const p = next[k];
        next[k] = { ...p, ...(patch.emoWhen != null ? { emoWhen: patch.emoWhen } : {}), ...(patch.emoWhen2 != null ? { emoWhen2: patch.emoWhen2 } : {}), rows: emoNames(p.rows, patch.emoTopic, patch.emoTopic2) }; });
      if (!next[subject] && (patch.emoTopic != null || patch.emoTopic2 != null || patch.emoWhen != null || patch.emoWhen2 != null)) next[subject] = { ...plan, ...stamp, ...(patch.emoWhen != null ? { emoWhen: patch.emoWhen } : {}), ...(patch.emoWhen2 != null ? { emoWhen2: patch.emoWhen2 } : {}), rows: emoNames(plan.rows, patch.emoTopic, patch.emoTopic2) };
      return next; };
    stage(apply);
  };
  const setEmoAll = topic => setShared({ emoTopic: topic });
  const setEmo2All = topic => setShared({ emoTopic2: topic });

  const resplit = (mode = modeOf(plan.mode)) => {
    const split = splitFor(credit, mode, plan.split?.emo ?? null);
    if (confirmChange(split)) edit({ mode, ...repartition(plan, split, unitList) });
  };
  const fillUnits = () => {
    if (!unitList.length) { setUnitsOpen(true); showToast("단원 목록을 먼저 적어 주세요(한 줄에 하나).", "info"); return; }
    const empty = plan.rows.some(r => r.method === "task" && !String(r.topic || "").trim());
    const overwrite = !empty && window.confirm("보충과제 주제가 모두 적혀 있어요. 단원으로 다시 채울까요?");
    if (!empty && !overwrite) return;
    edit({ rows: fillTaskTopics(plan.rows, unitList, { overwrite }) });
  };
  const fetchTemplate = async (name = "addplan") => { const res = await fetch(`/forms/${name}-template.hwpx`); if (!res.ok) throw new Error("양식 파일을 불러오지 못했어요"); return res.arrayBuffer(); };
  const saveFile = (bytes, name) => { const url = URL.createObjectURL(new Blob([bytes], { type: "application/hwp+zip" })); const a = document.createElement("a"); a.href = url; a.download = name; a.click(); window.setTimeout(() => URL.revokeObjectURL(url), 2000); };
  // 일괄 만들기: 아직 계획이 없는 과목을 학점대로 한 번에 만들어 저장해요(적어 둔 과목은 그대로)
  // 일괄: 계획이 없는 과목은 학점대로 새로 만들고, 이미 있는 과목은 (물어본 뒤) 고른 구성으로 다시 나눠요. 단원 채우기는 빈 주제만.
  const makeAll = async () => {
    if (!subjects.length) return;
    const missing = subjects.filter(s => !all?.[s]);
    const existing = subjects.filter(s => all?.[s]);
    const changes = existing.map(s => {
      const p = planOf(s);
      const split = splitFor(Number(p.credit) || 4, allMode, shared.emoHours ?? p.split?.emo ?? null);
      return { s, p, split, slots: hiddenPlanSlots(p, split) };
    });
    const hidden = changes.filter(change => change.slots.length)
      .map(({ s, slots }) => `${s} · 기존 ${slots.join(", ")}차시`).join("\n");
    const warning = hidden ? `\n\n아래 차시에서 빠지는 입력은 초안에 보관하고 같은 구성으로 돌아오면 복원합니다.\n${hidden}` : "";
    const redo = existing.length > 0 && window.confirm(`이미 만든 ${existing.length}과목도 '${SPLIT_MODES.find(([k]) => k === allMode)?.[1]}' 구성으로 다시 나눌까요?${allFill ? " 비어 있는 보충과제 주제는 단원으로 채워요." : ""}${warning}\n\n취소를 누르면 계획이 없는 과목만 만들어요.`);
    if (!missing.length && !redo) { showToast("모든 과목에 계획이 이미 있어요.", "info"); return; }
    const stamp = { updatedAt: new Date().toISOString(), updatedBy: by };
    const add = Object.fromEntries(missing.map(s => [s, { ...freshOf(s, allMode, allFill), ...stamp }]));
    if (redo) changes.forEach(({ s, p, split }) => {
      const units = String(p.units ?? builtInUnits(s, { year, grade }).join("\n")).split("\n").map(x => x.trim()).filter(Boolean);
      add[s] = { ...p, mode: allMode, ...repartition(p, split, allFill ? units : null), ...stamp };
    });
    const ok = await stage(cur => ({ ...cur, ...add }), true);
    if (ok) showToast(`${Object.keys(add).length}과목 계획을 ${redo ? "만들고 다시 나눴어요" : "학점대로 만들었어요"}.`, "success");
  };
  const downloadAll = async () => {
    setBusy(true);
    try {
      const list = (subjects.length ? subjects : [subject]).filter(Boolean).map(s => ({ ...planOf(s), subject: s, year, sem, grade }));
      if (!periodsOK(list)) return;
      saveFile(await buildAddPlanHwpxMany(await fetchTemplate(), list), `${year}학년도 ${sem}학기 ${grade}학년 추가학습 운영 계획 합본(${list.length}과목).hwpx`);
      const open = list.filter(p => checkPlan(p).length).length;
      showToast(open ? `합본을 받았어요. ${open}과목은 빈 곳이 있어요.` : `${list.length}과목 합본을 받았어요.`, open ? "info" : "success");
    } catch (e) { showToast(e.message || "합본을 만들지 못했어요.", "error"); } finally { setBusy(false); }
  };
  // 추가학습 출석부·총괄표: 시수는 계획서, 명단과 담당교사는 출석 자료에서 가져온다.
  const attendOf = s => ({ ...planOf(s), subject: s, year, sem, grade, ...targetsOf(s), dates: book.dates?.[s] });
  const downloadAttend = async (part, picked, forAll, pdf) => {
    if (!periodsOK(picked.map(s => ({ ...planOf(s), subject: s })))) return;
    setBusy(true);
    try {
      const view = dateView(), list = picked.map(s => withHours(attendOf(s), book, year, view.away));
      const groups = dateGroups(list, book, year);
      const cells = groups.flatMap(g => g.sessions.map(x => [g, x])), blank = cells.filter(([, x]) => !x.date).length;
      const invalid = cells.find(([, s]) => s.invalid || (!s.date && s.periodError));
      if (invalid) {
        const [g, s] = invalid;
        showToast(`${g.subject} ${s.no}차시 · ${s.invalid || s.periodError} 출석부 날짜를 확인하세요.`, "error"); return;
      }
      const wrong = cells.filter(([g, x]) => clashes(g, x, view)).length;
      const check = blank ? `날짜를 정하지 않은 ${blank}칸은 ${part === "book" ? "날짜와 참여시간" : "참여시수"}을 비웠습니다. '출석부 날짜'에서 배정하세요.` : wrong && `결석한 학생이 있거나 수업일이 아닌 날짜가 ${wrong}칸 있습니다. '출석부 날짜'에서 확인하세요.`;
      const label = part === "sum" ? "추가학습 참여시수 총괄표" : "추가학습 출석부";
      if (part === "sum" && blank && !window.confirm(`${picked.join(", ")} · 날짜를 정하지 않은 차시가 ${blank}칸 있습니다.\n해당 운영 방법은 비워 두고, 날짜가 모두 있는 운영 방법만 합산합니다. 계속할까요?`)) return;
      const scope = dateScope(dateDraft, groups, picked);
      if (!(await saveDates(scope, `${picked.join(", ")} · ${label}`))) return;
      if (pdf) { const { printAttend } = await import("./addPrint.js"); printAttend(list, part, `${year}학년도 ${sem}학기 ${forAll ? `${grade}학년 ` : `${picked[0]} `}${label}`); if (check) showToast(check, "info"); return; }
      const bytes = await buildAddAttendHwpx(await fetchTemplate("addbook"), list, part);
      saveFile(bytes, `${year}학년도 ${sem}학기 ${forAll ? `${grade}학년 ` : `${picked[0]} `}${label}${forAll ? `(${list.length}과목)` : ""}.hwpx`);
      const unsure = (forAll ? subjects.map(s => targetsOf(s).unsure) : [list[0].unsure]).reduce((a, b) => a + b, 0);
      const noTeacher = part === "book" && list.some(p => p.targets.some(t => !t.teacher));
      showToast([`${label}를 받았습니다.`, check,
        unsure && `나이스 판정을 확인해야 하는 학생 ${unsure}명은 빠졌습니다. '미도달 확정'에서 확인하세요.`,
        noTeacher && "담당교사가 없는 출석부는 이름을 적어 주세요."].filter(Boolean).join(" "), check || unsure || noTeacher ? "info" : "success");
    } catch (e) { showToast(e.message || `${pdf ? "인쇄 화면을" : "한글 파일을"} 만들지 못했습니다.`, "error"); } finally { setBusy(false); }
  };
  const downloadAttendBlank = async () => {
    try { saveFile(new Uint8Array(await fetchTemplate("addbook")), `${year}학년도 ${sem}학기 추가학습 출석부 및 총괄표 양식.hwpx`); showToast("출석부·총괄표 빈 양식을 받았습니다.", "success"); }
    catch (e) { showToast(e.message || "양식을 받지 못했습니다.", "error"); }
  };
  const downloadPlans = async (picked, forAll, pdf) => {
    if (!pdf) return forAll ? downloadAll() : download(picked[0]);
    setBusy(true);
    try {
      const [{ renderToStaticMarkup }, { printPlans }] = await Promise.all([import("react-dom/server"), import("./addPrint.js")]);
      const list = picked.map(s => ({ ...planOf(s), subject: s, year, sem, grade })), open = list.filter(p => checkPlan(p).length).length;
      if (!periodsOK(list)) return;
      printPlans(renderToStaticMarkup(<>{list.map(p => <PlanPages key={p.subject} plan={p} />)}</>), `${year}학년도 ${sem}학기 ${forAll ? `${grade}학년` : picked[0]} 추가학습 운영 계획`);
      if (open) showToast(forAll ? `${open}과목은 빈 곳이 있습니다.` : "계획서에 빈 곳이 있습니다.", "info");
    } catch (e) { showToast(e.message || "인쇄 화면을 만들지 못했습니다.", "error"); } finally { setBusy(false); }
  };
  const [preview, setPreview] = useState(false);
  // 초기화: 이 과목(또는 이 학년·학기 전체)의 저장된 계획을 지우고 학점대로 다시 시작해요
  const resetPlans = async which => {
    const list = which === "all" ? subjects.filter(x => all?.[x]) : [subject].filter(x => all?.[x]);
    if (!list.length) { showToast("지울 저장 내용이 없어요.", "info"); return; }
    if (!window.confirm(which === "all" ? `${grade}학년 ${sem}학기 추가학습 계획 ${list.length}과목을 모두 지울까요?\n지운 뒤에는 학점대로 처음부터 다시 만들어요.` : `'${subject}' 계획을 지울까요?\n학점대로 처음부터 다시 만들어요.`)) return;
    const ok = await stage(cur => {
      const next = { ...cur };
      list.forEach(s => delete next[s]);
      return next;
    }, true);
    if (ok) showToast(`${list.length}과목 계획을 지웠어요.`, "success");
  };
  const downloadBlank = async () => { try { saveFile(new Uint8Array(await fetchTemplate()), `${year}학년도 ${sem}학기 (과목명) 추가학습 운영 계획 양식.hwpx`); showToast("운영 계획 빈 양식을 받았습니다.", "success"); } catch (e) { showToast(e.message || "양식을 받지 못했어요.", "error"); } };
  const download = async (name = subject) => {
    const target = { ...planOf(name), subject: name }, issues = checkPlan(target);
    setBusy(true);
    try {
      if (!periodsOK([target])) return;
      saveFile(await buildAddPlanHwpx(await fetchTemplate(), { ...target, year, sem, grade }), `${year}학년도 ${sem}학기 ${name || "과목"} 추가학습 운영 계획.hwpx`);
      showToast(issues.length ? `한글 파일을 받았어요. 빠진 곳 ${issues.length}개는 파일에서 채워 주세요.` : "한글 파일을 받았어요.", issues.length ? "info" : "success");
    } catch (e) { showToast(e.message || "한글 파일을 만들지 못했어요.", "error"); } finally { setBusy(false); }
  };

  // 명단 계산은 출결 자료가 바뀔 때만 한다. 계획서를 적는 동안에는 다시 하지 않는다.
  const failLists = useMemo(() => new Map([...new Set([...subjects, subject])].filter(Boolean).map(s => [s, confirmOf?.(s) || []])), [confirmOf, subjects, subject]);
  const failNow = useMemo(() => withDraft(failLists, draft), [failLists, draft]);
  if (loadError) return <section className="kpa-card kap"><div role="alert">계획을 불러오지 못했습니다. <button type="button" className="kap-b" onClick={retry}>다시 불러오기</button></div></section>;
  if (all == null) return <section className="kpa-card kap"><LoadState title="추가학습 계획"/></section>;
  const hoursIn = s => sumHours(all?.[s]?.split) || hoursOf(Number(all?.[s]?.credit || creditOf(s)) || 4);
  const done = s => { const p = all?.[s]; return p && !checkPlan({ ...p, subject: s }).length && !periodIssues(p).length; };
  const compact = getUiMode() !== "classic";
  const canReview = compact && typeof recognitionOf === "function" && subjects.includes(subject);
  const canConfirm = typeof confirmOf === "function" && !!subject;
  const shown = (view === "fail" || view === "dates" ? canConfirm : canReview) ? view : "", reviewing = !!shown;
  const failOf = s => failLists.get(s) || [];
  // 과목 하나가 아니라 전체 과목을 함께 보는 화면
  const failStudents = shown === "fail" && failBy === "student" && subjects.length > 0, whole = shown === "teachers" || failStudents || (shown === "dates" && dateBy === "all");
  const failTotal = new Set([...failLists.values()].flatMap(list => list.filter(s => s.on).map(s => s.sid))).size;
  const teacherEntries = shown === "teachers" ? subjects.flatMap(s => failOf(s).map(r => ({ sid: r.sid, label: r.label, subject: s, teacher: r.teacher, status: r.status, fail: r.on }))) : [];
  const printPlan = { ...plan, subject, year, sem, grade };
  const names = [...new Set([...teachersAll(subject), ...(plan.teacherPool || []), ...String(plan.teachers || "").split(/[,·、]/)].map(x=>x.trim()).filter(Boolean))];
  const emoTopic = plan.rows.find(r => r.method === "emo")?.topic ?? DEFAULT_EMO_TOPIC;
  const emoTopic2 = plan.rows.filter(r => r.method === "emo")[EMO_BLOCK]?.topic ?? "";
  const emoIdx = (() => { let n = 0; return plan.rows.map(r => (r.method === "emo" ? n++ : -1)); })();
  const pasteRows = e => {
    const text = e.clipboardData?.getData("text/plain") || "";
    const multiple = text.includes("\t") || /[\n\r]/.test(text.trimEnd());
    if (!multiple || !e.target.matches("input,textarea")) return;
    const field = { 2:"topic", 3:"link", 4:"teacher" }[e.target.closest("td")?.cellIndex];
    if (!field) return;
    e.preventDefault();
    const start = e.target.closest("tr").rowIndex;
    setBatch(previous => ({ start, paste:text, column:field, version:(previous?.version || 0) + 1 }));
  };
  const selectSubject = next => {
    // 담당 선생님 보기는 과목과 상관없으므로, 과목을 고르면 그 계획서로 돌아간다.
    if (shown === "teachers") setView("");
    if (failStudents) setFailBy("subject");
    if (shown === "dates") setDateBy("subject");
    if (next === subject) return;
    flush();
    setSubject(next);
    setSettingsOpen(false);
    setReviewOpen(false);
    setToolsOpen(false);
    setMemoOpen(false);
  };
  const makeButtons = <span className="kap-mk"><select value={allMode} onChange={e => setAllMode(e.target.value)} aria-label="일괄 구성" title="정서적 지원은 학점 상한으로 고정, 나머지 시수를 채우는 방법">{SPLIT_MODES.map(([k, l]) => <option key={k} value={k}>정서+{k === "mix" ? "보충·온라인" : l}</option>)}</select><label className="kap-ck" title="보충과제 주제를 2022 개정 교육과정 단원으로(빈 칸만)"><input type="checkbox" checked={allFill} onChange={e => setAllFill(e.target.checked)} /> 단원 채우기</label><button type="button" data-kdn-bare className="kap-b" onClick={makeAll} disabled={!subjects.length}><Wand2 size={15} /> {compact ? `${subjects.length}과목 만들기` : "전체 과목 일괄 만들기"}</button></span>;
  const resetButtons = <div className="kap-reset"><button type="button" data-kdn-bare onClick={() => resetPlans("one")} disabled={!all?.[subject]} title="이 과목의 저장된 계획을 지우고 학점대로 다시 시작"><RotateCcw size={14} /> 이 과목 초기화</button><button type="button" data-kdn-bare onClick={() => resetPlans("all")} disabled={!subjects.some(x => all?.[x])} title="이 학년·학기의 모든 과목 계획을 지워요"><Trash2 size={14} /> 전체 초기화</button></div>;
  const moreMenu = <MoreMenu items={[
    { text: `${subject || "이 과목"} 계획 초기화`, icon: <RotateCcw size={15} aria-hidden="true" />, danger: true, disabled: !all?.[subject], onClick: () => resetPlans("one") },
    { text: "전체 과목 계획 초기화", icon: <Trash2 size={15} aria-hidden="true" />, danger: true, disabled: !subjects.some(x => all?.[x]), onClick: () => resetPlans("all") },
  ]} />;
  const memoButton = <button type="button" data-kdn-bare className="kap-b" onClick={() => setMemoOpen(v => !v)} aria-expanded={memoOpen}><StickyNote size={15} /> 양식 메모 {MEMO_GUIDE.length + ATTEND_MEMO.length}</button>;
  const blankButton = <button type="button" data-kdn-bare className="kap-b" onClick={downloadBlank}><FileDown size={15} /> 빈 양식 받기</button>;
  const combinedButton = <button type="button" data-kdn-bare className="kap-b is-strong" onClick={downloadAll} disabled={busy || !subjects.length}><Files size={15} /> 합본 한글 파일({subjects.length}과목)</button>;
  const downloadButton = <button type="button" data-kdn-bare className="kap-dl" onClick={() => download()} disabled={busy || !plan.subject}>{busy ? <Loader2 size={15} className="spin" /> : <Download size={15} />} 이 과목 한글로 받기</button>;
  const downloads = <PlanDownloads whole={whole} waitingOf={s => waiting(new Map([[s, failNow.get(s) || []]]))} onConfirm={confirmFail} subject={subject} subjects={subjects} targetsOf={targetsOf} busy={busy || dateSaving} memoCount={MEMO_GUIDE.length + ATTEND_MEMO.length}
    hoursText={s => { const c = Number(planOf(s).credit) || 4; return `${c}학점 · ${sumHours(planOf(s).split) || hoursOf(c)}시수`; }}
    onPlan={downloadPlans} onAttend={downloadAttend} onBlank={part => (part === "book" ? downloadAttendBlank() : downloadBlank())}
    onStudents={s => { if (s) selectSubject(s); setFailBy(s ? "subject" : "student"); setView("fail"); }} onMemo={() => { setView(""); setMemoOpen(true); }} />;
  const viewTabs = canConfirm && <span className="kap-seg kap-views" role="group" aria-label="보기">
    {[["", "운영 일정"], ["fail", "미도달 확정"], ...(canReview ? [["credit", "학생별 인정"], ["teachers", "학생별 담당 선생님"]] : []), ["dates", "출석부 날짜"]].map(([k, name]) =>
      <button key={k} type="button" data-kdn-bare aria-pressed={shown === k} onClick={() => setView(k)}>{name}{k === "fail" && <em>{failTotal}</em>}</button>)}
  </span>;
  const failModes = subjects.length > 0 && <span className="kap-seg kap-fail-by" role="group" aria-label="확정 방법">
    {[["student", "학생별"], ["subject", "과목별"]].map(([k, name]) => <button key={k} type="button" data-kdn-bare aria-pressed={failBy === k} onClick={() => setFailBy(k)}>{name}</button>)}
  </span>;
  const failView = failStudents ? <FailByStudent lists={failNow} registered={registered} subjects={subjects} modes={failModes} initialQuery={initialFail} saving={confirming} onPick={pickFail} onConfirm={confirmFail} /> : shown === "fail" && <FailConfirm key={subject} subject={subject} list={failNow.get(subject) || []} roster={rosterNames} grade={grade} teachers={names} modes={failModes} showToast={showToast}
    saving={confirming} onPick={pickFail} onConfirm={confirmFail} onTeacher={(sid, name) => onTeacher(subject, sid, name)} />;
  const activeRow = Math.min(currentRow, Math.max(0, plan.rows.length - 1));
  const one = compact && single && plan.rows.length > 0;
  // 계획서 순서와 출석부 순서가 다를 수 있으므로, 운영 방법별 순번으로 날짜를 찾는다.
  const lesson = plan.rows[activeRow];
  const lessonIndex = plan.rows.slice(0, activeRow).filter(r => r.method === lesson?.method).length;
  const lessonDates = one && !reviewing && canConfirm
    ? dateGroups([attendOf(subject)], book, year).map(group => {
      const session = group.sessions.find(s => s.key === lesson.method && s.k === lessonIndex);
      return { teacher:group.teacher, text:session?.invalid || (!session?.date && session?.periodError) ? "날짜 확인" : session?.date || "미배정" };
    }) : [];
  const datesView = shown === "dates" && (() => {
    const list = [...new Set([...subjects, subject])].filter(Boolean).map(attendOf);
    const groups = dateGroups(list, book, year), filter = dateBy === "all" ? null : [subject];
    const scope = dateScope(dateDraft, groups, filter);
    return <AddDates {...dateView()} groups={groups} subject={filter ? subject : ""} book={book} basis={basis} dirty={scope.dirty} saving={dateSaving || busy} showToast={showToast}
      onPatch={patch => setDateDraft(d => ({ ...d, ...patch }))} onReset={() => {
        if (window.confirm(`${scopeText(scope)}\n\n저장하지 않은 변경을 되돌릴까요?`)) setDateDraft(d => dateScope(d, groups, filter).rest);
      }}
      onSave={async () => { if (await saveDates(scope)) showToast("출석부 날짜와 참여시간을 저장했습니다.", "success"); }} onStudents={() => setView("fail")}
      modes={subjects.length > 0 && <span className="kap-seg kap-fail-by" role="group" aria-label="볼 과목">
        {[["all", "전체 과목"], ["subject", subject]].map(([k, name]) => <button key={k} type="button" data-kdn-bare aria-pressed={dateBy === k} onClick={() => setDateBy(k)}>{name}</button>)}
      </span>} />;
  })();
  const saveStatus = <span className="kap-save" role="status" data-state={saved}>{saved === "saving" ? "저장 중" : saved === "dirty" ? "적는 중" : saved === "saved" && plan.updatedAt ? "저장됨" : saved === "error" ? "저장 실패 · 다시 저장하세요" : plan.updatedAt ? `${plan.updatedBy || ""} 저장` : ""}</span>;
  const saveButton = <button type="button" data-kdn-bare className={`kap-b kap-save-b${saved === "dirty" ? " is-dirty" : ""}`} onClick={saveNow} title={`${subject} 계획서 저장`} disabled={!subject || saved === "saving"}>{saved === "saving" ? <Loader2 size={15} className="spin" /> : <Save size={15} />} {saved === "saving" ? "저장 중" : <>{compact && subject && <span className="kap-mobile-name">{subject} </span>}저장</>}</button>;
  const previewButton = <button type="button" data-kdn-bare className="kap-b" onClick={() => setPreview(true)} disabled={!plan.subject}><Eye size={15} /> 미리보기</button>;
  const batchButton = <button type="button" data-kdn-bare className="kap-mini kap-batch-open" aria-expanded={!!batch} onClick={()=>setBatch(batch ? null : {})}>차시 일괄 입력</button>;
  const unitButtons = plan.rows.some(r => r.method === "task") && <><button type="button" data-kdn-bare className="kap-mini is-strong" onClick={fillUnits} title="단원 목록으로 보충과제 주제를 차례로 채워요(빈 칸만, 다 적혀 있으면 물어봐요)"><Wand2 size={13} /> 단원으로 보충과제 채우기</button><button type="button" data-kdn-bare className="kap-mini" onClick={() => setUnitsOpen(v => !v)} aria-expanded={unitsOpen}>단원 목록 {unitList.length}</button></>;
  const unitEditor = unitsOpen && <div className="kap-units"><textarea rows={Math.min(8, Math.max(3, unitList.length + 1))} value={unitsText} onChange={e => edit({ units: e.target.value })} placeholder={"한 줄에 단원 하나\n예) 함수의 극한과 연속\n미분\n적분"} aria-label="단원 목록" /><small>{builtInUnits(subject, { year, grade }).length ? `${Number(year) - Number(grade) + 1 < 2025 ? "2015" : "2022"} 개정 교육과정 영역·성취기준으로 넣어 두었어요. 학교 교과서 단원과 다르면 고쳐 쓰세요(과목마다 저장).` : "이 과목은 단원 목록이 없어요. 교과서 대단원을 한 줄에 하나씩 적으면 과목마다 저장돼요."}</small></div>;
  const noTopic = plan.rows.flatMap((r, i) => r.method !== "emo" && !String(r.topic || "").trim() ? [i] : []);
  const noLink = plan.rows.flatMap((r, i) => r.method === "online" && !isContentLink(r.link) ? [i] : []);
  const showTeacher = () => {
    setSettingsOpen(true);
    requestAnimationFrame(() => {
      teacherRef.current?.focus();
      teacherRef.current?.scrollIntoView({ block:"center", inline:"nearest" });
    });
  };
  const report = issues.length > 0 && (() => {
      const other = issues.filter(t => !t.startsWith("학습 내용") && !t.startsWith("온라인 콘텐츠 링크"));
      const jump = (i, what) => {
        setCurrentRow(i);
        requestAnimationFrame(() => document.getElementById(`kap-${what}-${i}`)?.focus());
      };
      return <div className="kap-check" role="status"><b className="hd">점검 {issues.length}</b>
        {other.map(t => <div key={t} className="row">{compact && t.startsWith("담당교사") ? <button type="button" data-kdn-bare className="kap-b" onClick={showTeacher}>담당교사 입력</button> : <span className="tag">확인</span>}<span className="tx">{t}</span></div>)}
        {noTopic.length > 0 && <div className="row"><span className="tag">학습 내용</span><span className="chips">{noTopic.map(i => <button key={i} type="button" aria-label={`${i+1}차시 학습 내용 입력`} data-kdn-bare onClick={() => jump(i, "topic")}>{i + 1}시수</button>)}</span></div>}
        {noLink.length > 0 && <div className="row"><span className="tag">콘텐츠 링크</span><span className="chips">http:// 또는 https://로 시작하는 주소를 확인해 주세요. {noLink.map(i => <button key={i} type="button" aria-label={`${i+1}차시 콘텐츠 링크 입력`} data-kdn-bare onClick={() => jump(i, "link")}>{i + 1}시수</button>)}</span></div>}
      </div>; })();
  const reviewNames = [
    !String(subject || "").trim() && "과목명",
    !String(plan.teachers || "").trim() && "담당교사",
    noTopic.length && "학습 내용",
    noLink.length && "콘텐츠 링크",
  ].filter(Boolean);
  if (issues.length > reviewNames.length) reviewNames.push("운영 설정");
  return <section className="kpa-card kap" data-recognition={reviewing}><style>{CSS}</style>
    <MinimumPrint>{()=><PlanPages plan={printPlan}/>}</MinimumPrint>
    <aside className="kap-side" aria-label="과목">
      <div className="hd"><b>과목</b><span>완료 <em>{subjects.filter(done).length}</em> / {subjects.length}</span></div>
      {compact && subjects.length > 0 && <button type="button" className="kap-tools-toggle" data-kdn-bare onClick={()=>{setView("");setToolsOpen(reviewing || !toolsOpen);}} aria-expanded={!reviewing && toolsOpen}><Wand2 size={15} aria-hidden="true"/>전체 과목 일괄 만들기 <ChevronDown size={14}/></button>}
      {subjects.length > 6 && <label className="kap-find"><Search size={14} aria-hidden="true" /><input value={find} onChange={e => setFind(e.target.value)} placeholder="과목 찾기" aria-label="과목 찾기" />{find && <button type="button" data-kdn-bare onClick={() => setFind("")} aria-label="지우기"><X size={13} /></button>}</label>}
      {subjects.length > 0 ? <ul className="kap-list" role="tablist" aria-orientation="vertical">{subjects.filter(x => !find.trim() || x.includes(find.trim())).map(x => { const ok = done(x), started = !!all?.[x]; return <li key={x}><button type="button" data-kdn-bare role="tab" aria-selected={x === subject && !whole} onClick={() => selectSubject(x)}><i className={ok ? "ok" : started ? "wip" : ""} aria-label={ok ? "다 적음" : started ? "적는 중" : "아직"}>{ok && <Check size={11} strokeWidth={3.5} />}</i><span>{x}</span><small>{shown === "fail" ? `확정 ${failOf(x).filter(s => s.on).length}` : `${hoursIn(x)}시수`}</small></button></li>; })}</ul>
        : <input className="kap-in" value={subject} placeholder="과목명" onChange={e => setSubject(e.target.value)} aria-label="과목명" />}
      {compact && <div className="kap-side-tools">{blankButton}{moreMenu}</div>}
      {compact && <div className="ln-plan-check">
        <span>운영 시수 <b title={`${credit}학점은 최소 ${total}시수입니다`}>{sum} / 최소 {total}</b></span>
        <span>차시별 담당 <b>{plan.rows.filter(r=>r.teacher).length} / {plan.rows.length}</b></span>
      </div>}
      {!compact && resetButtons}
    </aside>
    <div className="kap-main" ref={editorRef}>
    {compact ? <>
      <div className="kap-title">
        <b className="kap-current">{whole ? "전체 과목" : subject || "과목"}</b>
        {subjects.length > 0
          ? <select className="kap-choose" aria-label="계획서 과목" value={subject} onChange={e=>selectSubject(e.target.value)}>
            {subjects.map(x=><option key={x} value={x}>{x} · {hoursIn(x)}시수{done(x)?" · 완료":""}</option>)}
          </select>
          : <input className="kap-choose" value={subject} placeholder="과목명" onChange={e=>setSubject(e.target.value)} aria-label="과목명" />}
        {!whole && <span className="kap-credit">{credit}학점 · {sum}시수</span>}
        <span className="sp" />
        {reviewing && !whole && shown !== "fail" && shown !== "dates" && saveStatus}
        <div className="kap-work-tools">
        {viewTabs}
        {!reviewing && <>
        <button type="button" data-kdn-bare className="kap-b kap-settings" title="운영 설정" aria-expanded={settingsOpen} onClick={()=>setSettingsOpen(v=>!v)} aria-label="운영 설정"><Settings2 size={15}/><span>운영 설정</span></button>
        {batchButton}
        <button type="button" className="kap-b kap-tools-mobile" data-kdn-bare aria-label="전체 과목 일괄 만들기" title="전체 과목 일괄 만들기" onClick={()=>setToolsOpen(v=>!v)} aria-expanded={toolsOpen}><Files size={15}/></button>
        </>}
        {downloads}
        </div>
        {!reviewing && <div className="kap-primary">{saveStatus}{previewButton}{saveButton}</div>}
      </div>
      {failView || datesView || (shown === "teachers" ? <StudentTeachers entries={teacherEntries} onEdit={onEditTeachers} showToast={showToast}
        fileName={`${year}학년도 ${sem}학기 ${grade}학년 학생별 담당 선생님`}/> : reviewing ? <PlanRecognition key={subject} subject={subject} rows={recognitionOf(subject)}
        linkRate={linkRate} planHours={total} planCap={CREDIT_TABLE[credit]?.[1]} onShowBook={onShowBook}/> : null)}
      {!reviewing && <>
      {toolsOpen && <div className="kap-bar kap-bulk-tools"><b>전체 과목 일괄 만들기</b>{makeButtons}{resetButtons}</div>}
      {issues.length ? <>
        <button type="button" data-kdn-bare className="kap-review" aria-expanded={reviewOpen} onClick={()=>setReviewOpen(v=>!v)}>
          <b><ListChecks size={16}/>점검 {issues.length}건</b>
          <span>{reviewNames.join(" · ")}</span>
          <strong>점검 항목 보기</strong><ChevronDown size={15}/>
        </button>
        {reviewOpen && report}
      </> : <div className="kap-review pass" role="status"><b><Check size={16}/>계획서 점검 통과</b></div>}
      </>}
    </> : <>
    <div className="kap-title"><b>{subject || "과목"}</b>{saveStatus}<span className="sp" />{saveButton}{previewButton}{downloadButton}</div>
    <div className="kap-bar">
      {makeButtons}
      {memoButton}
      {blankButton}
      <span className="sp" />
      {combinedButton}
      {viewTabs}
      {downloads}
    </div>
    {failView}
    </>}
    {preview && <PlanPreview plan={printPlan} onClose={() => setPreview(false)} onDownload={() => download()} />}
    {/* 일괄 입력 중인 값은 인정 내역을 보는 동안에도 유지한다. */}
    <div className="kap-edit-body" hidden={reviewing}>
    {compact && memoOpen && <div><button type="button" data-kdn-bare className="kap-b" onClick={() => setMemoOpen(false)}><X size={15} aria-hidden="true" /> 양식 메모 닫기</button></div>}
    {memoOpen && <div className="kap-tw"><table className="kap-t kap-memo"><thead><tr><th>#</th><th>어디에</th><th>양식 메모</th></tr></thead><tbody>{[...MEMO_GUIDE, ...ATTEND_MEMO].map(([where, text], i) => <tr key={where}><td className="num">{i + 1}</td><th scope="row">{where}</th><td className="l">{text}</td></tr>)}</tbody></table></div>}

    {(!compact || settingsOpen) && <>
    <h4 className="kap-h">1. 운영 개요</h4>
    <div className="kap-tw"><table className="kap-t">
      <thead><tr><th>과목명</th><th>학년</th><th>학점 수</th><th className="r">추가학습 시수</th><th>예방지도 인정</th><th>정서 지원 인정</th><th>이수 기준</th><th>담당교사</th></tr></thead>
      <tbody><tr>
        <td><b>{plan.subject || "-"}</b></td><td>{grade}</td>
        <td><span className="kap-seg" role="group" aria-label="학점 수">{[4, 3, 2, 1].map(c => <button key={c} type="button" data-kdn-bare aria-pressed={credit === c} onClick={() => setCredit(c)}>{c}</button>)}</span></td>
        <td className="r num">{CREDIT_TABLE[credit][0]}</td><td className="num">{CREDIT_TABLE[credit][1]}</td><td className="num">{CREDIT_TABLE[credit][2]}</td><td className="num">{CREDIT_TABLE[credit][3]}</td>
        <td><input ref={teacherRef} className="kap-in w-t" value={plan.teachers || ""} placeholder="담당교사 모두" onChange={e => edit({ teachers: e.target.value })} aria-label="담당교사" title="과목 대표 교사 1인이 작성하고, 담당교사 성명은 모두 적어요(대상 학생 유무와 관계없이)" /></td>
      </tr></tbody>
    </table></div>
    {(() => { // 담당교사 확인: 그 과목을 맡은 모든 반 선생님(홈페이지 계정) + 대상 학생 선생님. 누르면 넣고 빼요
      const official = teachersAll(subject);
      const cur = String(plan.teachers || "").split(/[,·、]\s*|\s{2,}/).map(x => x.trim()).filter(Boolean);
      // 과목에서 직접 더한 선생님(teacherPool)은 빼도 단추가 남아요
      const cand = [...new Set([...official, ...(plan.teacherPool || []), ...cur])];
      const has = n => cur.includes(n); const missing = official.filter(n => !has(n));
      const put = (list, extra = {}) => edit({ teachers: list.join(", "), ...extra });
      const addOne = () => { const n = addName.trim(); if (!n) return; if (!has(n)) put([...cur, n], { teacherPool: [...new Set([...(plan.teacherPool || []), n])] }); setAddName(""); };
      return <div className="kap-who" role="group" aria-label="담당교사 확인">
        <span className="lb">담당교사 확인</span>
        {cand.length ? cand.map(n => <button key={n} type="button" data-kdn-bare aria-pressed={has(n)} onClick={() => put(has(n) ? cur.filter(x => x !== n) : [...cur, n])} title={has(n) ? "눌러서 빼기" : "눌러서 넣기"}>{has(n) && <Check size={13} />}{n}</button>) : <span className="none">홈페이지 계정에 이 과목을 맡은 선생님이 없어요. 옆 칸에 이름을 적어 더해 주세요.</span>}
        {missing.length > 0 && <button type="button" data-kdn-bare className="all" onClick={() => put([...cur, ...missing])}>{missing.length}명 모두 넣기</button>}
        <span className="add"><input className="kap-in" value={addName} placeholder="선생님 이름" onChange={e => setAddName(e.target.value)} onKeyDown={e => { if (e.key === "Enter" && !e.nativeEvent.isComposing) { e.preventDefault(); addOne(); } }} aria-label="이 과목 담당교사 더하기" /><button type="button" data-kdn-bare onClick={addOne} disabled={!addName.trim()}><Plus size={13} /> 더하기</button></span>
        <span className={`st${missing.length ? " warn" : " ok"}`} title="모든 반 담당 교사 성명을 적어요(대상 학생 유무와 관계없이)">{cand.length ? (missing.length ? `${missing.length}명 빠짐` : "모두 적음") : ""}</span>
      </div>; })()}

    <h4 className="kap-h">2. 운영 방법별 시수 <span className={`kap-sum${sum >= total && sum <= MAX_HOURS ? " ok" : " bad"}`}>{sum} / 최소 {total}</span><span className="kap-fix" title="정서적 지원(SLAT 등)은 아래 칸에서 8시수까지 늘릴 수 있어요(4시수씩 두 프로그램)">정서 {Number(plan.split.emo) || 0} +</span><span className="kap-modes" role="group" aria-label="나머지 시수 구성">{SPLIT_MODES.map(([k, l]) => <button key={k} type="button" data-kdn-bare aria-pressed={modeOf(plan.mode) === k} onClick={() => resplit(k)} title="학점 시수를 이 구성으로 다시 나눠요(적은 내용은 그대로)">{l}</button>)}</span><button type="button" data-kdn-bare className="kap-mini" onClick={() => resplit()} title="고른 구성으로 학점 시수를 다시 나눠요(적은 내용은 그대로)"><RotateCcw size={13} /> 다시 나누기</button></h4>
    <div className="kap-tw"><table className="kap-t">
      <thead><tr><th>구분</th>{ADD_METHODS.slice().reverse().map(([k, label]) => <th key={k} className={`m-${METHOD_TONE[k]}`}>{label}</th>)}</tr></thead>
      <tbody>
        <tr><th scope="row">시수</th>{ADD_METHODS.slice().reverse().map(([k]) => { const v = Number(plan.split[k]) || 0; const cap = k === "emo" ? EMO_MAX : MAX_HOURS, full = v >= cap || (sum >= MAX_HOURS && (k !== "emo" || sum > total)); return <td key={k}><span className="kap-step"><button type="button" data-kdn-bare onClick={() => setSplit(k, v - 1)} disabled={v <= 0} aria-label="하나 줄이기"><Minus size={14} /></button><b className={k === "emo" && v > cap ? "bad" : ""}>{v}</b><button type="button" data-kdn-bare onClick={() => setSplit(k, v + 1)} disabled={full} aria-label="하나 늘리기"><Plus size={14} /></button></span></td>; })}</tr>
        <tr><th scope="row">운영시기</th><td colSpan={2}><input className="kap-in" value={plan.when || ""} onChange={e => edit({ when: e.target.value })} aria-label="온라인·보충과제 운영시기" /></td><td>{(Number(plan.split.emo) || 0) > EMO_BLOCK ? <div className="kap-when2"><ProgramInput key={subject + "1"} year={year} className="kap-in" value={programPeriod(plan)} placeholder="예) 12월 31일(목) 1-4교시" onCommit={emoWhen => setShared({ emoWhen })} aria-label="첫 프로그램 운영시기" title={`학년 공통 · 1~${EMO_BLOCK}시수 프로그램 운영시기. 고치면 모든 과목에 같이 바뀌어요`} /><ProgramInput key={subject + "2"} year={year} className="kap-in" value={programPeriod(plan, 1)} placeholder="두 번째 프로그램 운영시기" onCommit={emoWhen2 => setShared({ emoWhen2 })} aria-label="두 번째 프로그램 운영시기" title={`학년 공통 · ${EMO_BLOCK + 1}~${EMO_MAX}시수 프로그램 운영시기. 고치면 모든 과목에 같이 바뀌어요`} /></div> : <ProgramInput key={subject + "1"} year={year} className="kap-in" value={programPeriod(plan)} placeholder="예) 12월 31일(목) 1-4교시" onCommit={emoWhen => setShared({ emoWhen })} aria-label="정서적 지원 프로그램 운영시기" title="학년 공통: 고치면 모든 과목에 같이 바뀌어요" />}</td></tr>
      </tbody>
    </table></div>

    </>}
    {!compact && <h4 className="kap-h">3. 추가학습 내용 {batchButton}{unitButtons}</h4>}
    {!compact && unitEditor}
    {batch && <PlanBatch key={subject + "|" + (batch.version || 0)} rows={plan.rows} initial={batch} onClose={()=>setBatch(null)} onApply={rows=>{
      setBatch(null);
      save({ ...plan, rows }, true);
    }}/>}
    <datalist id="kap-teacher-options">{names.map(n=><option key={n} value={n}/>)}</datalist>
    {compact && <div className="kad-display">
      <div role="group" aria-label="차시 보기 방식">
        <button type="button" data-kdn-bare aria-pressed={!one} onClick={()=>setSingle(false)}>A　전체 차시</button>
        <button type="button" data-kdn-bare aria-pressed={one} disabled={!plan.rows.length} onClick={()=>setSingle(true)}>B　한 차시</button>
      </div>
      {one && <div role="group" aria-label="차시 이동">
        <button type="button" data-kdn-bare disabled={!activeRow} onClick={()=>setCurrentRow(activeRow-1)}>이전</button>
        <select aria-label="편집할 차시" value={activeRow} onChange={e=>setCurrentRow(+e.target.value)}>
          {plan.rows.map((r,i)=><option key={i} value={i}>{i+1} / {plan.rows.length}차시</option>)}
        </select>
        <button type="button" data-kdn-bare disabled={activeRow===plan.rows.length-1} onClick={()=>setCurrentRow(activeRow+1)}>다음</button>
      </div>}
      {one && canConfirm && <button type="button" data-kdn-bare onClick={()=>{setDateBy("subject");setView("dates");}}>출석부 날짜 보기</button>}
    </div>}
    {one && lessonDates.length>0 && <div className="kad-date-ref" role="status">
      <b>출석부 날짜</b>
      {lessonDates.map(d=><span key={d.teacher}>{d.teacher || "담당 미정"} · {d.text}</span>)}
      {!!Object.keys(dateDraft).length && <b>출석부 변경 사항 저장 전</b>}
    </div>}
    <div className="kap-tw kap-sessions" data-single={one || undefined}><table className="kap-t is-rows" aria-label={`${subject} 추가학습 운영 일정`} onPaste={pasteRows}>
      <thead><tr><th>{compact ? "차시" : "시수"}</th><th>운영 방법</th><th>학습 내용</th><th>콘텐츠 링크</th><th>담당 교사</th></tr></thead>
      <tbody>{plan.rows.map((row, i) => <tr key={i} hidden={one && i!==activeRow} className={`m-${METHOD_TONE[row.method]}`}>
        <td className="num">{i + 1}</td>
        <td><span className="kap-tag">{compact && row.method==="emo" ? "정서적 지원 · 공통" : ADD_METHODS.find(([k]) => k === row.method)?.[1]}</span></td>
        <td>{row.method === "emo" ? (emoIdx[i] === 0 ? <input className="kap-in" value={emoTopic} onChange={e => setEmoAll(e.target.value)} aria-label="정서적 지원 첫 프로그램 (모든 과목 공통)" title="학년 공통: 1~4시수 프로그램. 여기서 고치면 모든 과목에 같이 바뀌어요" /> : emoIdx[i] === EMO_BLOCK ? <input className="kap-in" value={emoTopic2} placeholder="두 번째 프로그램 이름" onChange={e => setEmo2All(e.target.value)} aria-label="정서적 지원 두 번째 프로그램 (모든 과목 공통)" title="학년 공통: 5~8시수 프로그램. 여기서 고치면 모든 과목에 같이 바뀌어요" /> : <span className="kap-same">{emoIdx[i] < EMO_BLOCK ? emoTopic : (emoTopic2 || "두 번째 프로그램")}</span>)
          : <textarea rows={2} className="kap-in kap-topic" value={row.topic || ""} placeholder={row.method === "online" ? "강의 제목(20분 이상)" : "단원명 또는 학습 주제"} id={`kap-topic-${i}`} onChange={e => setRow(i, { topic: e.target.value })} aria-label={`${i + 1}시수 학습 내용`} />}</td>
        <td>{row.method === "online" ? <input className="kap-in mono" value={row.link || ""} placeholder="https://" aria-invalid={!isContentLink(row.link)} id={`kap-link-${i}`} onChange={e => setRow(i, { link: e.target.value })} aria-label={`${i + 1}시수 콘텐츠 링크`} title="EBSi 최소 성취수준 보장지도 콘텐츠. 없는 과목은 20분 이상 콘텐츠 링크(학관위 심의 후 활용)" /> : <span className="kap-na">-</span>}</td>
        <td><input className="kap-in" list="kap-teacher-options" placeholder="교사명" aria-label={`${i+1}차시 담당 교사`} value={row.teacher || ""} onChange={e=>setRow(i,{teacher:e.target.value})}/></td>
      </tr>)}</tbody>
    </table></div>

    {compact ? <div className="kap-session-foot">
      <span>차시별 담당 교사는 선택 사항입니다.</span>
      {unitButtons}
    </div> : report}
    {compact && unitEditor}
    </div>
    </div>
  </section>;
}

function PlanBatch({ rows, initial, onApply, onClose }) {
  const panel = useRef(null);
  useEffect(() => { panel.current?.scrollIntoView({ block:"nearest" }); }, []);
  const [start, setStart] = useState(initial.start || 1);
  const [end, setEnd] = useState(rows.length);
  const [method, setMethod] = useState("");
  const [overwrite, setOverwrite] = useState(false);
  const [values, setValues] = useState({});
  const [sheet, setSheet] = useState(!!initial.paste);
  const [paste, setPaste] = useState(initial.paste || "");
  const [column, setColumn] = useState(initial.column || "topic");
  const result = batchRows(rows, { start, end, method, values, overwrite, column, paste: sheet ? paste : null });
  const apply = () => {
    if (!result.count) return;
    if (result.replaced && !window.confirm(`이미 입력한 ${result.replaced}칸을 포함해 총 ${result.count}칸을 바꿀까요?`)) return;
    onApply(result.rows);
  };
  const choices = rows.map((_, i) => <option value={i+1} key={i}>{i+1}차시</option>);
  const changed = result.changed || [];
  const range = changed.length > 1 && changed.at(-1) - changed[0] === changed.length - 1
    ? `${changed[0]}~${changed.at(-1)}` : changed.join(", ");
  const summary = [result.count && `${range}차시 · ${result.count}칸 입력`,
    result.kept && `기존 ${result.kept}칸 유지`, result.replaced && `기존 ${result.replaced}칸 변경`,
    result.skipped && `적용 제외 ${result.skipped}칸`].filter(Boolean).join("  /  ");
  return <section ref={panel} className="kap-batch" aria-label="차시 일괄 입력" onKeyDown={e => {if (e.key === "Escape") onClose();}}>
    <div className="kap-batch-row">
      <div className="kap-seg" role="group" aria-label="입력 방식">
        <button type="button" data-kdn-bare aria-pressed={!sheet} onClick={()=>setSheet(false)}>같은 값 채우기</button>
        <button type="button" data-kdn-bare aria-pressed={sheet} onClick={()=>setSheet(true)}>엑셀 붙여넣기</button>
      </div>
      <div className="kap-batch-range">
        <select value={start} aria-label="시작 차시" onChange={e=>{const n=+e.target.value;setStart(n);setEnd(Math.max(n,end));}}>{choices}</select>
        <span>~</span>
        <select value={end} aria-label="마지막 차시" onChange={e=>{const n=+e.target.value;setEnd(n);setStart(Math.min(n,start));}}>{choices}</select>
        <select value={method} aria-label="적용할 운영 방법" onChange={e=>setMethod(e.target.value)}>
          <option value="">모든 방법</option>
          {[["emo","정서 지원"],["task","보충과제"],["online","온라인"]].filter(([key])=>rows.some(r=>r.method===key)).map(([key,name])=><option key={key} value={key}>{name}</option>)}
        </select>
      </div>
      <label className="kap-ck"><input type="checkbox" checked={overwrite} onChange={e=>setOverwrite(e.target.checked)}/>기존 값도 변경</label>
    </div>
    {sheet ? <>
      <div className="kap-batch-row">
        <label>첫 열 <select aria-label="붙여넣기 첫 열" value={column} onChange={e=>setColumn(e.target.value)}>
          {Object.entries(PLAN_COLUMNS).map(([key, label])=><option key={key} value={key}>{label}</option>)}
        </select></label>
        <small>학습 내용 → 콘텐츠 링크 → 담당 교사 순서입니다. 차시·운영 방법이 있는 표는 제목 행까지 복사하세요. 차시 번호에 맞춰 반영합니다.</small>
      </div>
      <textarea value={paste} aria-label="엑셀 여러 행 붙여넣기" rows={3} onChange={e=>setPaste(e.target.value)} placeholder="한 줄에 한 차시씩 붙여넣으세요."/>
    </> : <div className="kap-batch-fields">
      {["topic","link","teacher"].filter(k=>k!=="link" || rows.some(r=>r.method==="online")).map(k=><label key={k}>{PLAN_COLUMNS[k]}
        <input type="text" aria-label={`일괄 ${PLAN_COLUMNS[k]}`} list={k==="teacher" ? "kap-teacher-options" : undefined}
          value={values[k] || ""} onChange={e=>setValues(cur=>({...cur,[k]:e.target.value}))}
          disabled={k==="topic" && method==="emo" || k==="link" && method!=="" && method!=="online"}
          placeholder={{teacher:"교사명",topic:"보충과제·온라인",link:"온라인 수업만"}[k]}/>
      </label>)}
    </div>}
    <div className="kap-batch-row">
      <small role="status">{result.error || summary || "입력한 항목만 빈칸에 채웁니다. 정서 지원 학습 내용은 학년 공통입니다."}</small>
      <button type="button" className="kap-b" data-kdn-bare onClick={onClose}>취소</button>
      <button type="button" className="kap-b is-strong" data-kdn-bare disabled={!result.count} onClick={apply}>일괄 적용</button>
    </div>
  </section>;
}


// 미리보기: 한글 파일과 같은 순서 · 같은 표 모양으로 A4 두 쪽(1쪽: 운영 개요 · 방법별 시수, 2쪽: 추가학습 내용)
function PlanPreview({ plan, onClose, onDownload }) {
  useEffect(() => { const esc = e => e.key === "Escape" && onClose(); document.addEventListener("keydown", esc); return () => document.removeEventListener("keydown", esc); }, [onClose]);
  return createPortal(<div className="kap-pv-back" role="dialog" aria-modal="true" aria-label="추가학습 계획서 미리보기" onClick={e => e.target === e.currentTarget && onClose()}><style>{PV_CSS}</style>
    <div className="kap-pv-bar"><b>미리보기 · {plan.subject}</b><span className="sp" /><button type="button" data-kdn-bare onClick={()=>window.print()}>인쇄·PDF</button><button type="button" data-kdn-bare onClick={onDownload}><Download size={15} /> 한글로 받기</button><button type="button" data-kdn-bare className="x" onClick={onClose} aria-label="닫기"><X size={18} /></button></div>
    <PlanPages plan={plan}/>
  </div>, document.body);
}
function PlanPages({ plan }) {
  const c = Number(plan.credit) || 4; const [tot, prev, emoCap, pass] = CREDIT_TABLE[c];
  const hasTeacher = plan.rows.some(r => r.teacher);
  return <div className="kap-pv-pages">
      <section className="pg">
        <h1>{plan.year}학년도 {plan.sem}학기 {plan.subject} 추가학습 운영 계획</h1>
        <p className="who">◦담당교사: <span>{plan.teachers}</span></p>
        <h2>1. 운영 개요</h2>
        <table><thead><tr><th>과목명</th><th>학년</th><th>학점 수</th><th>추가학습 시수</th><th>추가학습 시수로 인정하는 예방 지도 시수</th><th>정서적 지원 프로그램 인정 시수</th><th>이수 기준</th></tr></thead>
          <tbody><tr><td>{plan.subject}</td><td>{plan.grade}</td><td>{c}</td><td>{tot}</td><td>{prev}</td><td>{emoCap}</td><td>{pass}</td></tr></tbody></table>
        <ul className="nt"><li>※ 과목 출석률 미도달(2/3 미만)의 경우 실시하는 추가학습은 최소 성취수준 보장지도(보충지도)에 준하여 실시</li><li>※ 추가학습 시수로 인정하는 예방지도의 최대 시수는 총 추가학습 시수의 60%(12시수 기준 7시수)이내로 정함</li><li>※ 정서적 지원 프로그램 운영 시는 총 추가학습 시수의 60%(12시수 기준 7시수) 이내로 운영함</li></ul>
        <h2>2. 추가학습 계획</h2>
        <p className="ln">가. 대상: 과목 출석률 2/3에 미달한 학생</p><p className="ln">나. 운영 시기: 학기 말부터 다음 학기 시작 전까지</p><p className="ln">다. 운영 방법별 시수</p>
        <table><thead><tr><th>구분</th><th>온라인 콘텐츠 수강</th><th>보충과제 부여</th><th>정서적 지원 프로그램(학년 공통)</th></tr></thead>
          <tbody><tr><th>시수</th><td>{plan.split.online}</td><td>{plan.split.task}</td><td>( {plan.split.emo} )</td></tr><tr><th>운영시기</th><td colSpan={2}>{plan.when}</td><td>{emoWhenText(plan)}</td></tr></tbody></table>
        <ul className="nt"><li>※ 온라인 콘텐츠 수강: EBSi의 최소 성취수준 보장지도 동영상의 콘텐츠 등을 다양하게 활용</li><li>※ 보충과제 부여: 최소 성취수준에 해당하는 과제를 제시하고 기간 내에 해결하여 제출하는 방법으로 대면 지도와 비대면 지도로 과제 점검</li><li>※ 정서적 지원 프로그램(1, 2학년 공통): 기업가정신프로그램</li></ul>
        <span className="pn">1 / 2</span>
      </section>
      <section className="pg">
        <p className="ln">라. 추가학습 내용</p>
        <table className="rows"><thead><tr><th>시수</th><th>운영 방법</th><th>학습 내용</th>{hasTeacher && <th>담당 교사</th>}</tr></thead>
          <tbody>{plan.rows.map((r, i) => <tr key={i}><td>{i + 1}</td><td>{methodLabel(r.method)}</td><td className="l">{r.method === "online" && r.link ? <><span className="lk">{r.link}</span><br /></> : null}{r.topic || <span className="empty">비어 있음</span>}</td>{hasTeacher && <td>{r.teacher || "–"}</td>}</tr>)}</tbody></table>
        <ul className="nt"><li>※ 실제 출석률 미도달 학생 파악 후 추가학습 프로그램 운영 시 변경하여 운영할 수 있음</li><li>※ 실제 미도달 학생의 예방 지도 참여 시수 파악 후 추가학습 프로그램 운영 시 변경하여 운영할 수 있음</li><li>※ 추가학습 프로그램은 동학년 동교과인 경우 대표교사가 운영할 수 있음</li></ul>
        <span className="pn">2 / 2</span>
      </section>
    </div>;
}
const PV_CSS = `
.kap-pv-back{position:fixed;inset:0;z-index:1000;display:grid;grid-template-rows:auto minmax(0,1fr);background:rgba(20,24,32,.72);backdrop-filter:blur(2px)}
.kap-pv-bar{display:flex;align-items:center;gap:8px;padding:10px 18px;background:#1d1f26;color:#fff;font-family:Pretendard,system-ui,sans-serif}
.kap-pv-bar b{font-size:15px}.kap-pv-bar .sp{flex:1}
.kap-pv-bar button{display:inline-flex;align-items:center;gap:6px;height:34px;padding:0 12px;border:1px solid rgba(255,255,255,.2);border-radius:9px;background:transparent;color:#fff;font:inherit;font-size:14px;font-weight:600;cursor:pointer}
.kap-pv-bar button:hover{background:rgba(255,255,255,.1)}.kap-pv-bar .x{width:34px;padding:0;justify-content:center}
.kap-pv-pages{overflow:auto;padding:24px;display:grid;justify-content:center;gap:24px}
.kap-pv-pages .pg{position:relative;width:min(794px,92vw);min-height:1123px;padding:64px 60px;background:#fff;color:#000;box-shadow:0 10px 30px rgba(0,0,0,.35);font-family:"Malgun Gothic","Apple SD Gothic Neo",sans-serif;font-size:14px;line-height:1.6}
.kap-pv-pages h1{margin:0 0 26px;padding:14px 0;border-top:3px solid #2f4f8f;border-bottom:3px solid #c0504d;text-align:center;font-size:21px;font-weight:700}
.kap-pv-pages .who{margin:0 0 18px;text-align:right;font-weight:700}
.kap-pv-pages h2{margin:18px 0 8px;font-size:16px;font-weight:700}
.kap-pv-pages .ln{margin:4px 0 4px 12px}
.kap-pv-pages table{width:100%;border-collapse:collapse;margin:6px 0 4px;font-size:13.5px}
.kap-pv-pages th,.kap-pv-pages td{border:1px solid #000;padding:5px 6px;text-align:center;vertical-align:middle}
.kap-pv-pages thead th{background:#e2f0d9;font-weight:700}
.kap-pv-pages td.l{text-align:left}.kap-pv-pages .lk{font-size:12.5px;word-break:break-all}
.kap-pv-pages .empty{color:#b42318}
.kap-pv-pages .nt{margin:4px 0 0;padding:0;list-style:none;font-size:13px}
.kap-pv-pages .pn{position:absolute;bottom:22px;left:0;right:0;text-align:center;font-size:12.5px;color:#666}
@media print{.kap-pv-back{display:none}}
`;

const CSS = `
@media screen{
  .kap .kap-main .kap-sessions{overflow:auto;max-height:clamp(290px,48dvh,570px);scroll-padding-top:45px}
  .kap-main .kap-sessions .kap-t.is-rows{min-width:640px}
  .kap .kap-sessions thead{position:sticky;top:0;z-index:2;background:var(--ks)}
  .kap .kap-sessions .kap-t.is-rows th:first-child{width:46px}
  .kap .kap-sessions .kap-t.is-rows th:nth-child(2){width:130px}
  .kap .kap-sessions .kap-t.is-rows th:nth-child(4){width:200px}
  .kap .kap-sessions .kap-t.is-rows th:nth-child(5){width:114px}
  .kap .kap-sessions .kap-t.is-rows td .kap-in{min-width:0}
  .kap .kap-sessions .kap-t.is-rows td:nth-child(3) input{text-align:left;padding-inline:8px}
  html:root .kap .kap-sessions table.kap-t.is-rows td textarea.kap-topic{display:block;box-sizing:border-box;height:auto!important;min-height:34px;max-height:112px;padding:6px 8px;line-height:1.42;text-align:left;field-sizing:content;white-space:pre-wrap;overflow-wrap:anywhere;resize:vertical}
  .kap .kap-sessions .kap-t.is-rows tr:focus-within td{background:color-mix(in srgb,#19816a 9%,var(--ks))}
  .kap .kap-sessions .kap-t.is-rows tr:focus-within td:first-child{box-shadow:inset 3px 0 #19816a}
}
.kap-main .kap-batch{scroll-margin-block:80px;container-type:inline-size;display:grid;grid-template-columns:minmax(0,1fr);gap:9px;padding:10px;border-radius:8px;border:1px solid #a2c8be;background:#f2f8f6;color:#143a35;font-size:13px}
.kap-batch-row,.kap-batch-range{display:flex;align-items:center;flex-wrap:wrap;gap:6px}
.kap-batch-row .kap-ck{margin-left:auto}
.kap-batch-row small{font-size:13px;color:#385663;line-height:1.5;flex:1 1 220px;word-break:keep-all}
.kap-batch-fields{display:grid;grid-template-columns:1.8fr 1.4fr 1fr;gap:8px}
.kap-batch-fields label{display:grid;min-width:0;gap:4px;font-weight:650}
.kap-batch-fields input,.kap-batch-row select,.kap-batch textarea{height:33px;padding:4px 6px;border:1px solid #b4c7ce;border-radius:6px;font-size:13px;font-family:inherit;color:#182d43;background:white}
.kap-batch-fields input,.kap-batch textarea{width:100%;box-sizing:border-box;min-width:0}
.kap-batch-fields input:disabled{opacity:.5}
.kap-batch textarea{height:auto;resize:vertical;line-height:1.5}
.kap-main .kap-batch button.kap-b.is-strong,.kap-main button.kap-mini.kap-batch-open{color:white!important;background:#006856!important;border-color:#006856!important;white-space:nowrap}
.kap-batch button:disabled{opacity:.55}
.kap-main .kap-h{gap:6px}
.kap-main .kap-h .kap-mini{margin-left:0}
.kap-main .kap-h .kap-mini[aria-expanded=true]{box-shadow:inset 0 0 0 2px #accfc8}
@container (max-width:650px){.kap-batch-fields{grid-template-columns:1fr 1fr}.kap-batch-row .kap-ck{margin-left:0}}
@container (max-width:330px){.kap-batch-fields{grid-template-columns:1fr}.kap-batch-range select{padding-inline:2px}}

.kap-main .kap-batch .kap-seg button{width:auto;white-space:nowrap;padding-inline:7px;font-size:13px}
.kap{display:grid;gap:12px}
.kap-load{display:flex;gap:8px;align-items:center;margin:0;color:var(--kis)}
.kap{grid-template-columns:230px minmax(0,1fr)!important;align-items:start;gap:0!important;padding:0!important;overflow:hidden}
.kap-side{display:grid;grid-template-columns:minmax(0,1fr);gap:10px;align-content:start;align-self:stretch;min-width:0;padding:16px 12px;border-right:1px solid color-mix(in srgb,var(--ki) 10%,transparent);background:color-mix(in srgb,var(--ki) 3%,var(--ks))}
.kap-side .hd{display:flex;align-items:baseline;justify-content:space-between;padding:0 6px}
.kap-side .hd b{font-size:15px}.kap-side .hd span{font-size:13px;color:var(--km)}.kap-side .hd em{font-style:normal;font-weight:800;color:#13804f}
.kap-find{display:flex;align-items:center;gap:6px;height:36px;padding:0 10px;border-radius:10px;border:1px solid color-mix(in srgb,var(--ki) 14%,transparent);background:var(--ks);color:var(--km)}
.kap-find input{flex:1;min-width:0;width:100%;border:0!important;outline:0;background:transparent!important;font:inherit;font-size:14px;color:var(--ki);height:auto!important;padding:0!important}
.kap-find button{display:grid;place-items:center;width:22px;height:22px;border:0;border-radius:6px;background:transparent;color:var(--km);cursor:pointer}
.kap-list{display:grid;grid-template-columns:minmax(0,1fr);gap:2px;margin:0;padding:0;list-style:none;max-height:560px;overflow:auto}
.kap-list button{display:grid;grid-template-columns:18px minmax(0,1fr) auto;align-items:center;gap:9px;width:100%;min-height:38px;padding:0 10px;border:0;border-radius:9px;background:transparent;font:inherit;font-size:14.5px;font-weight:600;color:var(--kis);text-align:left;cursor:pointer;transition:background-color .15s ease}
.kap-list button:hover{background:color-mix(in srgb,var(--ki) 6%,var(--ks))}
.kap-list button[aria-selected=true]{background:var(--ki);color:var(--ks)}
.kap-list button span{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.kap-list button small{font-size:12px;font-weight:600;color:var(--km);font-variant-numeric:tabular-nums}
.kap-list button[aria-selected=true] small{color:color-mix(in srgb,var(--ks) 70%,transparent)}
.kap-list i{display:grid;place-items:center;width:18px;height:18px;border-radius:999px;box-shadow:inset 0 0 0 1.5px color-mix(in srgb,var(--ki) 25%,transparent);color:#fff}
.kap-list i.wip{box-shadow:inset 0 0 0 1.5px #d98a00;background:radial-gradient(circle,#f0a500 0 3px,transparent 3.5px)}
.kap-list i.ok{background:#13804f;box-shadow:none}
.kap-main{display:grid;gap:12px;min-width:0;padding:16px 18px 18px}
.kap-save[data-state=error]{color:#ac341d;font-weight:700}
.kap-save-b.is-dirty{border-color:#d9561a!important;color:#b8460f!important}
.kap-title{display:flex;align-items:center;flex-wrap:wrap;gap:8px 10px}.kap-title .sp{flex:1}
.kap-title b{font-size:18px;font-weight:800}
.kap-reset{display:grid;gap:2px;padding-top:8px;border-top:1px solid color-mix(in srgb,var(--ki) 10%,transparent)}
.kap-reset button{display:inline-flex;align-items:center;gap:6px;height:32px;padding:0 10px;border:0;border-radius:8px;background:transparent;font:inherit;font-size:13px;font-weight:600;color:#b42318;cursor:pointer}
@media (max-width:900px){.kap{grid-template-columns:1fr!important}.kap-side{border-right:0;border-bottom:1px solid color-mix(in srgb,var(--ki) 10%,transparent)}.kap-list{grid-template-columns:repeat(auto-fill,minmax(160px,1fr));max-height:240px}}
@media (prefers-reduced-motion:reduce){.kap-list button{transition:none}}
.kap-reset button:hover{background:#fdecea}.kap-reset button:disabled{opacity:.4;cursor:default;background:transparent}
.kap-save{font-size:13px;color:var(--kis)}
.kap-dl{display:inline-flex;align-items:center;gap:6px;height:36px;padding:0 14px;border:0;border-radius:10px;background:#2457c5;font:inherit;font-size:14px;font-weight:700;color:#fff;cursor:pointer;transition:transform .16s cubic-bezier(.23,1,.32,1),filter .15s ease}
.kap-dl:hover{filter:brightness(.94)}.kap-dl:active{transform:scale(.97)}.kap-dl:disabled{opacity:.5;cursor:default}
.kap-bar{display:flex;flex-wrap:wrap;align-items:center;gap:6px;padding:8px;border:1px solid color-mix(in srgb,var(--ki) 12%,transparent);border-radius:12px;background:var(--ks2)}
.kap-bar .sp{flex:1}
.kap-prog{padding:0 8px;font-size:14px;color:var(--kis)}.kap-prog b{color:#13804f;font-variant-numeric:tabular-nums}
.kap-b{display:inline-flex;align-items:center;gap:6px;height:34px;padding:0 12px;border:1px solid color-mix(in srgb,var(--ki) 16%,transparent);border-radius:9px;background:var(--ks);font:inherit;font-size:14px;font-weight:600;color:var(--ki);cursor:pointer;transition:background-color .15s ease,transform .16s cubic-bezier(.23,1,.32,1)}
.kap-b:hover{background:color-mix(in srgb,var(--ki) 5%,var(--ks))}.kap-b:active{transform:scale(.97)}.kap-b:disabled{opacity:.5;cursor:default}
.kap-b[aria-expanded=true]{border-color:#a15c00;color:#a15c00;background:#fff4dc}
.kap-b.is-strong{border-color:#2457c5;color:#2457c5}
.kap-b.is-danger{color:#b42318}.kap-b.is-danger:hover{background:#fdecea}
.kap-memo td.l{text-align:left;white-space:normal;line-height:1.55}
.kap-memo thead th{background:color-mix(in srgb,#a15c00 10%,var(--ks));color:#7a4500}
.kap-memo tbody th{min-width:130px;color:#a15c00}
.kap-mini{display:inline-flex;align-items:center;gap:4px;height:28px;margin-left:4px;padding:0 10px;border:1px solid color-mix(in srgb,var(--ki) 16%,transparent);border-radius:8px;background:var(--ks);font:inherit;font-size:13px;font-weight:600;color:var(--kis);cursor:pointer}
.kap-mini:hover{color:var(--ki)}
.kap-modes{display:inline-flex;padding:3px;border-radius:9px;background:color-mix(in srgb,var(--ki) 6%,var(--ks));box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--ki) 12%,transparent)}
.kap-modes button{height:26px;padding:0 10px;border:0;border-radius:7px;background:transparent;font:inherit;font-size:13px;font-weight:600;color:var(--kis);cursor:pointer}
.kap-modes button[aria-pressed=true]{background:var(--ks);color:var(--ki);font-weight:800;box-shadow:0 1px 3px rgba(16,24,40,.12)}
.kap-fix{font-size:13px;font-weight:700;color:#0e7c86}
.kap-mini.is-strong{border-color:#2457c5;color:#2457c5}
.kap-units{display:grid;gap:6px;padding:10px 12px;border-radius:12px;background:color-mix(in srgb,var(--ki) 4%,var(--ks));box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--ki) 10%,transparent)}
.kap-units textarea{width:100%;box-sizing:border-box;padding:8px 10px;border:1px solid color-mix(in srgb,var(--ki) 16%,transparent);border-radius:8px;background:var(--ks);font:inherit;font-size:14px;line-height:1.6;color:var(--ki);resize:vertical}
.kap-units small{font-size:13px;color:var(--km)}
.kap-mk{display:inline-flex;align-items:center;gap:6px;padding:2px 2px 2px 0}.kap-ck{display:inline-flex;align-items:center;gap:5px;font-size:13px;font-weight:600;color:var(--kis);white-space:nowrap;cursor:pointer}.kap-ck input{width:15px;height:15px;accent-color:#2457c5}.kap-mk select{height:34px;max-width:150px;border-radius:9px;border:1px solid color-mix(in srgb,var(--ki) 16%,transparent);background:var(--ks);font:inherit;font-size:13px;color:var(--ki);padding:0 6px}
.kap-h{display:flex;flex-wrap:wrap;align-items:center;gap:10px;margin:4px 0 0;font-size:15px;font-weight:700;color:var(--ki)}
.kap-sum{padding:1px 10px;border-radius:999px;font-size:13px;font-weight:700;font-variant-numeric:tabular-nums}
.kap-sum.ok{background:#e6f4ec;color:#0f6f43}.kap-sum.bad{background:#fff4dc;color:#a15c00}
.kap-tw{overflow-x:auto}
.kap-t{width:100%!important;border-collapse:collapse;font-size:14px;min-width:0}
.kap-t :is(th,td){height:44px;padding:4px 10px;border:1px solid color-mix(in srgb,var(--ki) 14%,transparent);text-align:center;vertical-align:middle;white-space:nowrap}
.kap-t thead th{height:38px;background:color-mix(in srgb,#0e7c86 9%,var(--ks));font-size:13px;font-weight:700;color:#0b5c63}
.kap-t tbody th{background:var(--ks2);font-size:13px;font-weight:700;color:var(--kis)}
.kap-t .num{font-variant-numeric:tabular-nums;font-weight:700}
.kap-t th.r,.kap-t td.r{background:color-mix(in srgb,#d9561a 8%,var(--ks));color:#b8430f}
.kap-t th.m-m{background:#e2f3f4;color:#0b5c63}.kap-t th.m-g{background:#e6f4ec;color:#0e6a40}.kap-t th.m-w{background:#eaf0fc;color:#1d3f8f}
.kap-t.is-rows tr.m-m td:nth-child(2){background:#f1f9fa}.kap-t.is-rows tr.m-g td:nth-child(2){background:#f2faf5}.kap-t.is-rows tr.m-w td:nth-child(2){background:#f3f6fd}
.kap-tag{font-size:13px;font-weight:600}
.kap-in{width:220px;height:34px;padding:0 10px;border:1px solid color-mix(in srgb,var(--ki) 16%,transparent);border-radius:8px;background:var(--ks);font:inherit;font-size:14px;color:var(--ki);text-align:center}
.kap-t td .kap-in{width:100%;min-width:140px}.kap-t td[colspan] .kap-in{min-width:260px}.kap-when2{display:grid;gap:6px}
.kap-who{display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin:8px 0 0;font-size:13px}
.kap-who .lb{font-weight:700;color:var(--kis,#475569);margin-right:4px}
.kap-who button{display:inline-flex;align-items:center;gap:4px;height:30px;padding:0 11px;border:1px solid color-mix(in srgb,var(--ki) 16%,transparent);border-radius:99px;background:var(--ks);color:var(--ki);font:inherit;font-size:13px;cursor:pointer;transition:background .15s,border-color .15s}
.kap-who button:hover{border-color:color-mix(in srgb,var(--ka) 45%,transparent)}
.kap-who button:active{transform:scale(.97)}
.kap-who button[aria-pressed="true"]{background:color-mix(in srgb,var(--ka) 10%,var(--ks));border-color:var(--ka);color:var(--ki);font-weight:700}
.kap-who button.all{border-style:dashed;color:var(--ka)}
.kap-who .add{display:inline-flex;gap:4px;align-items:center}.kap-who .add .kap-in{width:120px;height:30px;font-size:13px}.kap-who .add button:disabled{opacity:.5;cursor:default}
.kap-who .st{margin-left:auto;font-size:13px;font-weight:700}.kap-who .st.ok{color:#16a34a}.kap-who .st.warn{color:#b45309}
.kap-who .none{color:var(--km,#64748b)}
@media (prefers-reduced-motion:reduce){.kap-who button{transition:none}.kap-who button:active{transform:none}}
.kap-in.w-t{min-width:200px}.kap-in.mono{min-width:220px;font-family:ui-monospace,Consolas,monospace;font-size:13px;text-align:left}
.kap-in:focus{outline:2px solid #2457c5;outline-offset:1px}
.kap-same{font-size:14px;color:var(--kis)}.kap-na{color:var(--kis)}
.kap-seg{display:inline-flex;padding:3px;border-radius:9px;background:var(--ks2)}
.kap-seg button{width:30px;height:28px;border:0;border-radius:7px;background:transparent;font:inherit;font-size:14px;font-weight:700;color:var(--kis);cursor:pointer;font-variant-numeric:tabular-nums}
.kap-seg button[aria-pressed=true]{background:var(--ks);color:var(--ki);box-shadow:0 1px 3px rgba(16,24,40,.14)}
.kap-step{display:inline-flex;align-items:center;gap:8px}
.kap-step button{display:grid;place-items:center;width:28px;height:28px;border:1px solid color-mix(in srgb,var(--ki) 16%,transparent);border-radius:7px;background:var(--ks);color:var(--ki);cursor:pointer}
.kap-step button:disabled{opacity:.35;cursor:default}
.kap-step b{min-width:22px;font-size:17px;font-variant-numeric:tabular-nums}.kap-step b.bad{color:#b42318}
.kap-check{display:grid;border:1px solid color-mix(in srgb,var(--ki) 14%,transparent);border-radius:12px;overflow:hidden;background:var(--ks)}
.kap-check .hd{padding:8px 14px;background:color-mix(in srgb,#a15c00 10%,var(--ks));font-size:14px;color:#7a4500;border-bottom:1px solid color-mix(in srgb,var(--ki) 10%,transparent)}
.kap-check .row{display:grid;grid-template-columns:120px minmax(0,1fr);gap:12px;align-items:center;min-height:42px;padding:6px 14px;border-top:1px solid color-mix(in srgb,var(--ki) 8%,transparent)}
.kap-check .hd+.row{border-top:0}
.kap-check .tag{justify-self:start;padding:2px 10px;border-radius:999px;background:#fff4dc;color:#a15c00;font-size:13px;font-weight:700}
.kap-check .tx{font-size:14px;color:var(--ki)}
.kap-check .chips{display:flex;flex-wrap:wrap;gap:6px}
.kap-check .chips button{height:28px;padding:0 10px;border:1px solid color-mix(in srgb,var(--ki) 16%,transparent);border-radius:8px;background:var(--ks);font:inherit;font-size:13px;font-weight:600;color:var(--ki);cursor:pointer;font-variant-numeric:tabular-nums}
.kap-check .chips button:hover{border-color:#2457c5;color:#2457c5}
:root[data-kd-ui="dark"] .kap-check .hd{color:#fcd27a}:root[data-kd-ui="dark"] .kap-check .tag{background:rgba(245,158,11,.16);color:#fcd27a}
:root[data-kd-ui="dark"] .kap-t thead th{background:#123033;color:#8fdde3}
@media (prefers-reduced-motion:reduce){.kap-dl{transition:none}}
`;
