import { canReviewSpelling, spellingGroup, setSpellingReview } from "./volunteerSpelling.js";
import "./volunteerSpelling.css";
import { rosterIndex, checkWithRoster, reviewCandidates } from "./volunteerRoster.js";
import { createPortal } from "react-dom";
import VolunteerLink from "./VolunteerLink.jsx";
import { linkVolunteerRow } from "./volunteerLink.js";
import { relatedForms } from "./volunteerRelated.js";
import { matchStoredPdf, pdfSource, pdfViewer, relinkVerifiedCopy, unusedPdfName } from "./volunteerPdfSource.js";
import { findSavedForm, planReread, applyRereadPlan, needsRereadReview, carryChecks } from "./volunteerReread.js";
import RereadDialog from "./VolunteerRereadDialog.jsx";
import LoadState from "./LoadState.jsx";
// 생기부 › 봉사활동: 봉사활동 실시 확인서(스캔 PDF)를 올려 학생별 누가기록을 나이스 화면처럼 보고,
// 나이스 '봉사활동 누가기록' 엑셀과 대조해 점검 결과를 엑셀로 받아요.
import { isNewUi } from "./uiMode.js";
import "./volunteerNavigation.css";
import "./volunteerReview.css";
import { ledgerDates, neisDot, shortPeriod, volunteerPeriod } from "./volunteerPeriod.js";
import { volunteerTabCounts, volunteerFileList, VolunteerConflict, checkNeisClasses, mergeVolunteerForm, sameVolunteerData, setVolunteerReviewed } from "./volunteerEdits.js";
import VolunteerSummary from "./VolunteerSummary.jsx";
import RecordWorkspacePrint from "./RecordWorkspacePrint.jsx";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, ChevronDown, ListChecks, Columns2, AlertTriangle, Check, HelpCircle, ChevronLeft, ChevronRight, CircleSlash, Download, FilePen, FileSpreadsheet, FileText, Image as ImageIcon, Loader2, Maximize2, Minus, Pencil, Plus, Printer, RotateCcw, Search, StickyNote, Trash2, Upload, X } from "lucide-react";
import StartPanel from "./StartPanel.jsx";
import { readStorage, deleteVolunteerPdf, readVolunteerPdf, saveVolunteerPdf, verifyVolunteerPdfCopy, updateStorage, writeStorage } from "./storage.js";
import { areaFor, periodWarning, findCorrections, unreadReason, isFillerName, applyReread, applyFormChanges, planFileFix, sameActivityForms, similar, buildLedger, compareWithNeis, fixByRoster, storedScanRow, studentKey, ISSUE_LABEL, ISSUE_ORDER } from "./volunteerOcr.js";

const storageKey = year => `kd_volunteer_v1:${year}`;
// 확인서 원본 조각(머리칸·학생 줄 그림)은 확인서마다 따로 저장해요(기록 저장을 가볍게, 필요할 때만 읽기)
const imgKey = (year, formId) => `kd_volunteer_img_v1:${year}:${formId}`;
const imgCache = new Map();
const PdfContext=React.createContext(null);
const ImageRevision = React.createContext(0);
const loadImgs = (year, formId) => {
  const key=imgKey(year,formId);
  if(!imgCache.has(key)){
    const pending=readStorage(key, null, {throwOnError:true}).then(value=>{
      if (!value && imgCache.get(key)===pending) imgCache.delete(key);
      return value;
    }).catch(error=>{
      if(imgCache.get(key)===pending) imgCache.delete(key);
      throw error;
    });
    imgCache.set(key,pending);
  }
  return imgCache.get(key);
};
// 명단 줄 사진: 맨 앞 '순서'(연번) 칸은 잘라 보여요(학년·반·번호·이름·시간만). 순서 칸은 줄 너비의 약 14.1%
const SEQ = 0.141;
function RowShot({ src, alt = "확인서 명단 줄", children = null }) {
  return <span className="kvc-rowshot"><img src={src} alt={alt} style={{ width: `${100 / (1 - SEQ)}%`, marginLeft: `${-100 * SEQ / (1 - SEQ)}%` }} />{children}</span>;
}
function OrigImg({ year, formId, rowIndex = null, head = false, alt = "확인서 원본", children = null }) {
  const revision=React.useContext(ImageRevision);
  const key=JSON.stringify([year,formId,rowIndex,head,revision]);
  const [image,setImage]=useState(null);
  const [attempt,retry]=React.useReducer(n=>n+1,0);
  useEffect(() => {
    let alive=true;
    loadImgs(year,formId).then(v=>{
      if(alive)setImage({key,src:head?v?.preview:v?.rows?.[rowIndex]});
    }).catch(()=>{if(alive)setImage({key,failed:true});});
    return ()=>{alive=false;};
  },[year,formId,rowIndex,head,key,attempt]);
  if(image?.key!==key) return <span className="kvc-orig-none">원본 확인 중</span>;
  if(image.failed) return <button type="button" data-kdn-bare className="kvc-btn" onClick={e=>{e.stopPropagation();setImage(null);retry();}}>원본 다시 읽기</button>;
  const {src}=image;
  if (!src) return <span className="kvc-orig-none">원본 그림 없음</span>;
  return head ? <img className="kvc-orig-head" src={src} alt={alt} /> : <RowShot src={src} alt={alt}>{children}</RowShot>;
}
// 도구 사이에서는 Tab으로, 한 묶음 안에서는 화살표로 이동한다.
function stepRadio(event) {
  const { key, currentTarget, target } = event;
  if (event.altKey || event.ctrlKey || event.metaKey || !["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End"].includes(key)) return;
  const buttons = Array.from(currentTarget.querySelectorAll('button[role="radio"]'));
  const index = buttons.indexOf(target);
  if (index < 0) return;
  event.preventDefault();
  const delta = key === "ArrowLeft" || key === "ArrowUp" ? -1 : 1;
  const next = key === "Home" ? 0 : key === "End" ? buttons.length - 1 : (index + delta + buttons.length) % buttons.length;
  buttons[next].focus();
  if (next !== index) buttons[next].click();
}
const EMPTY = { forms: [], neis: null, pdfs: [] };
const LOAD_FAILED = Symbol("load-failed");
const sameName = (a, b) => String(a || "").replace(/\s/g, "") === String(b || "").replace(/\s/g, "");
const CLASS_WIDE_HINT = form => areaFor({ ...form, areaMode: "auto" }) ? "자율·자치활동" : "해당없음";
const FLAG_SHORT = { id: "학번", name: "이름", grade: "학년", cls: "반", no: "번호", hours: "시간" };
const FLAG_LABEL = { id: "학번 확인", name: "이름 확인", grade: "학년 확인", cls: "반 확인", no: "번호 확인", hours: "시간 확인" };
// 두 글에서 다른 낱말만 진하게(띄어쓰기는 무시하고 낱말 단위로)
function Marked({ text, other }) {
  const words = String(other || "").split(/\s+/).filter(Boolean); const set = new Set(words.map(x => x.replace(/[·.,]/g, "")));
  const joinedOther = words.join("");
  return <>{String(text || "").split(/(\s+)/).map((t, i) => /^\s+$/.test(t) || !t ? t : set.has(t.replace(/[·.,]/g, "")) || joinedOther.includes(t) ? <span key={i}>{t}</span> : <mark key={i}>{t}</mark>)}</>;
}
// 나이스에서 누가기록 엑셀 받는 길(실제 나이스 화면 캡처 중 이름이 없는 부분만 잘라 씀)
function VolunteerMenu({title, children, output = false}) {
  const root = useRef(null);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const close = e => { if (!root.current?.contains(e.target)) setOpen(false); };
    document.addEventListener("pointerdown", close);
    document.addEventListener("focusin", close);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("focusin", close);
    };
  }, [open]);
  return <div className="kvc-menu" data-output={output || undefined} ref={root} onKeyDown={e=>{
    if(open && e.key==="Escape"){
      e.stopPropagation(); setOpen(false); root.current.querySelector("button").focus();
    }
  }}>
    <button type="button" className="kvc-btn" data-kdn-bare aria-expanded={open} onClick={()=>setOpen(!open)}>{title}<ChevronDown size={14}/></button>
    {open && <div className="kvc-menu-body" onClick={e=>{if(e.target.closest("button")){root.current.querySelector("button").focus();setOpen(false);}}}>{children}</div>}
  </div>;
}

function NeisGuide({ onClose }) {
  return <section className="kvc-guide" aria-label="나이스 누가기록 엑셀 받는 방법">
    <header><b>나이스에서 누가기록 엑셀 받기</b><button type="button" data-kdn-bare className="kvc-inline" onClick={onClose}>닫기</button></header>
    <p className="kvc-path"><span>나이스</span><ChevronRight size={15} aria-hidden="true" /><span>학급담임</span><ChevronRight size={15} aria-hidden="true" /><span>창의적체험활동</span><ChevronRight size={15} aria-hidden="true" /><span>봉사활동실적관리</span><ChevronRight size={15} aria-hidden="true" /><span>개인별</span><em>학년·반 고르고 [조회]</em></p>
    <ol className="kvc-guide-steps">
      <li><div className="hd"><span className="num">1</span><b>누가기록 위 단추 줄에서 <mark>출력</mark></b></div><img src="/guide/neis-vol-1.png" alt="나이스 봉사활동 누가기록 단추 줄의 출력 단추" /></li>
      <li><div className="hd"><span className="num">2</span><b>출력기간(학년도 전체) · <mark>봉사활동</mark> 고르고 <mark>출력</mark></b></div><img src="/guide/neis-vol-2.png" alt="출력기간선택 창" /></li>
      <li><div className="hd"><span className="num">3</span><b>미리보기 위 저장 단추 › <mark>XLS data</mark></b></div><img src="/guide/neis-vol-3.png" alt="미리보기 저장 메뉴의 XLS data" /></li>
    </ol>
    <p className="kvc-note">자료 올리기 → 나이스 반별 엑셀 올리기에서 여러 반을 함께 선택할 수 있습니다. 같은 반의 기존 자료는 새 파일로 대체됩니다.</p>
  </section>;
}
const ISSUE_TONE = { missing: "is-bad", extra: "is-info", id: "is-bad", name: "is-bad" }; // 나머지(날짜·영역·활동명·시간)는 is-warn
const issueChip = k => <span key={k} className={`kvc-chip ${ISSUE_TONE[k] || "is-warn"}`}>{ISSUE_LABEL[k]}</span>;
const FIELD_LABEL = { grade: "학년", cls: "반", no: "번호", name: "이름", hours: "시간" };

// 선택 후 다시 읽기나 다른 사용자의 수정으로 행이 바뀌면 같은 순번이라도 확인하지 않는다.
function selectionKey({ isPending, form, i, row }) {
  return JSON.stringify([isPending, form.id, form.start, form.end, form.content, form.file, form.page, i,
    row.grade, row.cls, row.no, row.name, row.hours, row.struck, row.autoStruck, row.warn,
    row.readName, row.movedFrom, row.moved, row.fixed, row.checked, row.checkedAt, row.recheck, row.inferred, row.suggestions, row.rosterPending, row.edited, form.rereadAt]);
}
function matchesSelection(form, expected) {
  return expected.every(it => form.rows[it.i] &&
    selectionKey(it) === selectionKey({ ...it, form, row: form.rows[it.i] }));
}

// 전산명으로 수정해도 학번이나 시간 경고가 남아 있으면 별도로 확인해야 한다.
function applyRosterName(row, name) {
  const warn = (row.warn || []).filter(key => key !== "name");
  const readName = row.readName || (sameName(row.name, name) ? "" : row.name);
  const next = { ...row, name, readName, warn, checked: warn.length === 0 && !row.recheck && !row.rosterPending && !row.inferred };
  if (!next.checked) {
    delete next.checkedAt;
    delete next.checkedBy;
  }
  return next;
}

const UNREGISTERED = "나이스 미등록";
async function exportCheck(fileName, rows) {
  const mod = await import("xlsx-js-style");
  const XLSX = mod.default?.utils ? mod.default : mod;
  const header = ["학년", "반", "번호", "성명(나이스)", "확인서 이름", "확인서 시작일자", "확인서 종료일자", "확인서 영역구분", "확인서 봉사활동내용", "확인서 시간", "나이스 시작일자", "나이스 종료일자", "나이스 영역구분", "나이스 봉사활동내용", "나이스 시간", "점검"];
  const ws = XLSX.utils.aoa_to_sheet([header, ...rows]);
  ws["!cols"] = [6, 5, 6, 10, 10, 13, 13, 13, 30, 8, 13, 13, 13, 30, 8, 28].map(wch => ({ wch }));
  const range = XLSX.utils.decode_range(ws["!ref"] || "A1");
  for (let r = range.s.r; r <= range.e.r; r += 1) for (let c = range.s.c; c <= range.e.c; c += 1) {
    const cell = ws[XLSX.utils.encode_cell({ r, c })]; if (!cell) continue;
    const st = r > 0 ? String(rows[r - 1][15] || "") : "";
    const bad = r > 0 && st && st !== "일치" && st !== UNREGISTERED;
    cell.s = { alignment: { vertical: "center", horizontal: c === 8 || c === 13 || c === 15 ? "left" : "center", wrapText: true }, border: ["top", "bottom", "left", "right"].reduce((o, k) => ({ ...o, [k]: { style: "thin", color: { rgb: "D5D3CE" } } }), {}),
      font: r === 0 ? { bold: true } : bad && c === 15 ? { bold: true, color: { rgb: "B42318" } } : undefined,
      fill: r === 0 ? { fgColor: { rgb: c >= 10 && c <= 14 ? "E3ECFA" : c >= 5 && c <= 9 ? "FCE9DC" : "F3F2EF" } } : bad ? { fgColor: { rgb: "FFF6E5" } } : undefined };
  }
  const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, "봉사활동 점검");
  const data = XLSX.write(wb, { bookType: "xlsx", type: "array" });
  const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([data], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" })); a.download = fileName; document.body.appendChild(a); a.click(); a.remove();
  window.setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

export const checkViews = [["students", "학생별 대조"], ["todo", "확인 대기"], ["all", "확인서 목록"], ["files", "확인서 파일"], ["neis", "나이스 엑셀"]];

export default function VolunteerCheck({ navSlot, active = true, initialView = "students", onEnter, year, rosterFor, by = "", showToast = () => {}, canEdit = true, defaultGrade = "1" }) {
  const viewer=useMemo(()=>pdfViewer(readVolunteerPdf,async (...args)=>{
    const {renderPdfPages}=await import("./volunteerScan.js");
    return renderPdfPages(...args);
  }),[year]);
  const [doc, setDoc] = useState(EMPTY);
  const [loaded, setLoaded] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [reload, setReload] = useState(0);
  const [shownView, setView] = useState(initialView);
  const [showRoster, setShowRoster] = useState(false);
  const [showClasses,setShowClasses] = useState(false);
  const unsavedForm = useRef(false);
  const [pending, setPending] = useState([]); // 방금 읽은 확인서(검토 뒤 저장)
  const [progress, setProgress] = useState(null);
  const [failed, setFailed] = useState([]);
  const [grade, setGrade] = useState(String(defaultGrade || "1"));
  const [cls, setCls] = useState("");
  const [clsPrinting, setClsPrinting] = useState(false);
  const modern = isNewUi();
  const desktop = useMemo(() => window.matchMedia("(min-width: 1001px)"), []);
  const [desk, setDesk] = useState(modern && desktop.matches);
  useEffect(() => {
    const update = () => setDesk(modern && desktop.matches);
    desktop.addEventListener("change", update);
    return () => desktop.removeEventListener("change", update);
  }, [desktop, modern]);
  const [summary, setSummary] = useState(false);
  const [compareMode,setCompareMode] = useState(modern);
  const listRef = useRef(null);
  const activitySelect = useRef(null);
  const sheetRef = useRef(null);
  const origin = useRef(null);
  const [lineChoice, setLineChoice] = useState("");
  const [notes,setNotes] = useState({});
  const [posting,setPosting] = useState(false);
  const [pickKey, setPickKey] = useState("");
  const [query, setQuery] = useState("");
  const [stuOrder, setStuOrder] = useState("no"); // 학생 목록: 번호순 · 이름순
  const [issueFilter, setIssueFilter] = useState(""); // "" 전체 · "any" 다른 점 있는 학생 · 다른 점 종류
  const abortRef = useRef(null);
  const docRef = useRef(EMPTY);
  const fileRef = useRef(null);
  // 확인서 파일 탭의 '수정본 올리기': 어느 파일을 바꿀지 기억해 두고 파일을 고르게 해요
  const fixRef = useRef(null); const fixTargetRef = useRef(null);
  const fixScanRef = useRef(null); // 수정본을 끝까지 읽었는지(못 읽은 쪽이 있으면 기존 확인서를 지우지 않아요)
  const neisRef = useRef(null);

  useEffect(() => { let alive = true; setLoaded(false); readStorage(storageKey(year), null, { throwOnError: true }).catch(() => LOAD_FAILED).then(value => { if (!alive) return; setLoadFailed(value === LOAD_FAILED); setDoc(value === LOAD_FAILED ? EMPTY : { ...EMPTY, ...(value || {}) }); setLoaded(true); }); return () => { alive = false; }; }, [year, reload]);
  useEffect(() => () => { abortRef.current?.abort(); import("./volunteerScan.js").then(m => m.closeScanner()).catch(() => {}); }, []);

  // 원본 그림은 확인서마다 따로(6개씩 나눠 저장). 실패해도 기록은 이미 저장됐어요
  const [imageRevision,refreshImages]=React.useReducer(n=>n+1,0);
  const saveImages = async list => {
    if (!list.length) return;
    for (const [id,v] of list) imgCache.set(imgKey(year,id),Promise.resolve(v));
    // 재인식 전후에 확인서 ID가 같아도 새 원본 줄을 표시한다.
    refreshImages();
    for (let i=0; i<list.length; i+=6) {
      await Promise.all(list.slice(i,i+6).map(([id,v])=>writeStorage(imgKey(year,id),v).catch(()=>null)));
    }
  };
  // 이 창의 저장 응답이 순서가 바뀌어 더 최근 입력을 덮지 않도록 직렬로 보낸다.
  // 비교 기준은 요청을 만든 시점의 값 그대로 유지한다.
  const writeQueue = useRef(Promise.resolve());
  const save = (patch, onConflict) => {
    const run = async () => {
      if (!loaded || loadFailed || !canEdit) { showToast("저장할 수 없습니다. 읽기 상태와 수정 권한을 확인하세요."); return false; }
      let collision = null, latest = null;
      const res = await updateStorage(storageKey(year), EMPTY, cur => {
        const current = { ...EMPTY, ...(cur || {}) };
        try {
          const next = patch(current);
          return next === current ? cur : next;
        } catch (error) {
          if (error instanceof VolunteerConflict) { collision = error; latest = current; }
          // 저장 상태 표시도 미반영으로 남겨야 한다.
          throw error;
        }
      }, { requireLoaded: true }).catch(() => ({ ok: false }));
      if (!res?.ok) {
        if (collision) {
          setDoc(latest);
          onConflict?.(collision);
        }
        showToast(collision?.message || "저장하지 못했어요. 입력한 내용을 확인하고 다시 저장하세요.");
        return false;
      }
      if (res.value) setDoc({ ...EMPTY, ...res.value });
      return true;
    };
    const task = writeQueue.current.then(run, run);
    writeQueue.current = task;
    return task;
  };

  // 명단: 학교 명단(1~3학년) + 나이스 엑셀 이름. 읽은 이름으로 반·번호를 바로잡을 때 써요
  const people = useMemo(() => {
    const out = [];
    ["1", "2", "3"].forEach(g => Object.values(rosterFor(g) || {}).forEach(s => { if (s?.name && s.class && s.number) out.push({ grade: Number(g), cls: Number(s.class), no: Number(s.number), name: s.name }); }));
    (doc.neis?.rows || []).forEach(r => out.push({ grade: r.grade, cls: r.cls, no: r.no, name: r.name }));
    return out;
  }, [rosterFor, doc.neis]);
  const roster = useMemo(()=>rosterIndex(people),[people]);
  // 전산 명단 이름(학교 명단 → 없으면 나이스 엑셀): 학년·반·번호로 찾아요. 나이스 파일 없이도 잘못 읽은 이름을 고칠 수 있게
  const rosterName = useMemo(()=>(g,c,n)=>roster.seats.get(studentKey(+g,+c,+n))?.name || "",[roster]);
  // 학생별 대조에서 선택한 행만 수정한다.
  const adoptRosterNames = list => {
    const byForm = new Map();
    const original = new Map(doc.forms.map(f => [f.id, f]));
    const expected = [];
    list.forEach(({ formId, rowIndex, name }) => {
      const form = original.get(formId);
      expected.push({ form, i: rowIndex, row: form?.rows?.[rowIndex] });
      if (!byForm.has(formId)) byForm.set(formId, new Map());
      byForm.get(formId).set(rowIndex, name);
    });
    const now = Date.now();
    return save(cur => {
      const current = new Map(cur.forms.map(f => [f.id, f]));
      if (expected.some(it => !it.row || !current.has(it.form.id) || !matchesSelection(current.get(it.form.id), [it]))) throw new VolunteerConflict();
      return { ...cur, forms: cur.forms.map(f => {
        const names = byForm.get(f.id);
        if (!names) return f;
        return { ...f, rows: f.rows.map((row, index) => {
          if (!names.has(index)) return row;
          const next = applyRosterName(row, names.get(index));
          return { ...next, edited: true, ...(next.checked ? { checkedAt: now, checkedBy: by || "" } : {}) };
        }) };
      }) };
    }).then(ok => {
      if (ok) showToast(`${list.length}줄을 전산 명단 이름으로 고쳤어요.`);
      return ok;
    });
  };
  const classSize = useMemo(() => { const m = {}; people.forEach(p => { const k = `${p.grade}-${p.cls}`; (m[k] = m[k] || new Set()).add(p.no); }); return (g, c) => m[`${g}-${c}`]?.size || 0; }, [people]);
  docRef.current = doc;
  const ledger = useMemo(() => buildLedger(fixByRoster(doc.forms, people), { classSize }), [doc.forms, people, classSize]);
  const [focusForm, setFocusForm] = useState("");
  const [guideOpen, setGuideOpen] = useState(false);
  const [origToggle, setOrigToggle] = useState({});
  // 확인함: 학번·이름이 명단과 달라 고쳤거나 애매하게 읽은 줄의 '!'를 지워요
  const setChecked = (formId, rowIndex, checked = true) => {
    const form = doc.forms.find(f => f.id === formId);
    if (!form?.rows[rowIndex]) return;
    return patchForm(formId, f => ({ ...f, rows: f.rows.map((r, j) => j === rowIndex ? { ...r, checked } : r) }), false,
      [{ form, i: rowIndex, row: form.rows[rowIndex] }]);
  };
  // 나이스대로: 확인서에서 잘못 읽은 값을 나이스 값으로 바꿔요(내용·날짜·영역은 확인서 전체, 시간은 그 학생 줄)
  const adoptNeis = (line, key) => {
    const f = line.form, n = line.neis; if (!f || !n) return;
    if (key === "hours") { setHours(f.formId, f.rowIndex, Number(n.hours) || 0, n); return; } // 시간은 학생마다 달라 이 줄만
    const patch = key === "content" ? { content: n.content } : key === "start" ? { start: n.start } : key === "end" ? { end: n.end } : key === "area" ? { areaMode: n.area ? "in" : "none" } : null;
    if (!patch) return;
    // 같은 활동(반마다 낸 확인서 포함) 모두 함께 고쳐요
    const base = doc.forms.find(x => x.id === f.formId); if (!base) return;
    const group = sameActivityForms(doc.forms, base); const ids = new Set(group.map(x => x.id));
    const people = group.reduce((sum, x) => sum + x.rows.filter(r => !r.struck).length, 0);
    const what = { content: "활동명", start: "시작일", end: "종료일", area: "영역구분" }[key];
    if (!window.confirm(`${what}을(를) 나이스 값으로 바꿀까요?\n같은 활동 확인서 ${group.length}장(학생 ${people}명)에 함께 바뀌어요. 시간은 그대로예요.`)) return;
    save(cur => {
      checkNeisClasses(doc.neis, cur.neis, new Set([n.grade + "-" + n.cls]));
      if (group.some(f => !sameVolunteerData(f, cur.forms.find(item => item.id === f.id)))) throw new VolunteerConflict();
      return { ...cur, forms: cur.forms.map(x => ids.has(x.id) ? { ...x, ...patch, edited: true } : x) };
    }).then(ok => { if (ok) showToast(`${what}을 확인서 ${group.length}장에 고쳤어요.`); });
  };
  const editForm = id => { setFocusForm(""); setView("all"); window.setTimeout(() => setFocusForm(id), 0); };
  // 확인서 목록의 '확인 N'을 누르면 확인 대기에서 그 확인서부터
  const [reviewFocus, setReviewFocus] = useState({ id: "", n: 0 });
  const reviewPosition = useRef(null);
  const reviewForm = id => { setView("todo"); setReviewFocus(v => ({ id, n: v.n + 1 })); };
  // 0시간: 시간을 주지 않은 학생이라 확인서에서 빠진 줄(빗금과 같게)로 둬요
  const setHours = (formId, rowIndex, hours, source = null) => {
    const form = doc.forms.find(f => f.id === formId);
    if (!form?.rows[rowIndex]) return;
    const edited = { ...form, rows: form.rows.map((r, j) => j === rowIndex ? { ...r, hours,
      ...(hours === 0 ? { struck: true, autoStruck: "0시간" } : {}), warn: (r.warn || []).filter(k => k !== "hours") } : r) };
    return patchForm(formId, (f, cur) => {
      if (source) checkNeisClasses(doc.neis, cur.neis, new Set([source.grade + "-" + source.cls]));
      return mergeVolunteerForm(form, edited, f);
    }, false);
  };
  const compared = useMemo(() => doc.neis?.rows?.length ? compareWithNeis(ledger, doc.neis.rows) : null, [ledger, doc.neis]);

  // 화면 목록: 명단 + 확인서에 나온 학생
  const students = useMemo(() => {
    const map = new Map();
    Object.values(rosterFor(grade) || {}).forEach(s => { if (!s?.class || !s?.number) return; const key = studentKey(Number(grade), Number(s.class), Number(s.number)); map.set(key, { key, grade: Number(grade), cls: Number(s.class), no: Number(s.number), name: s.name || "" }); });
    ledger.filter(s => String(s.grade) === grade).forEach(s => { if (!map.has(s.key)) map.set(s.key, { key: s.key, grade: s.grade, cls: s.cls, no: s.no, name: s.name }); });
    (compared || []).filter(s => String(s.grade) === grade).forEach(s => { if (!map.has(s.key)) map.set(s.key, { key: s.key, grade: s.grade, cls: s.cls, no: s.no, name: s.name }); });
    return [...map.values()].map(s => {
      const led = ledger.find(x => x.key === s.key); const cmp = compared?.find(x => x.key === s.key);
      return { ...s, name: s.name || led?.name || cmp?.name || "", total: led?.total || 0, count: led?.items.length || 0, neisHours: cmp && !cmp.noNeis && !cmp.notInNeis ? cmp.neisTotal : null, problems: cmp?.problems ?? null, counts: cmp?.counts || {}, flags: led ? led.items.filter(i => i.flags.length).length : 0 };
    }).sort((a, b) => a.cls - b.cls || a.no - b.no);
  }, [rosterFor, grade, ledger, compared]);
  const neisClassSet = useMemo(() => new Set((doc.neis?.rows || []).map(r => `${r.grade}-${r.cls}`)), [doc.neis]);
  const classStats = useMemo(() => {
    // 활동 한 건이 아니라 학생 한 명당 한 번만 센다. students는 반·번호순이다.
    const groups = new Map();
    for (const s of students) {
      if (!groups.has(s.cls)) groups.set(s.cls, { c: s.cls, bad: 0, warn: 0 });
      const group = groups.get(s.cls);
      if (s.problems > 0) group.bad++;
      if (s.flags > 0) group.warn++;
    }
    return [...groups.values()].map(({ c, bad, warn }) => ({
      c, bad, warn, status: bad ? "bad" : warn ? "warn" : neisClassSet.has(`${grade}-${c}`) ? "pass" : "none",
    }));
  }, [students, neisClassSet, grade]);
  const gradeProblems = classStats.reduce((sum, item) => sum + item.bad, 0);
  const hasComparison = classStats.some(item => neisClassSet.has(`${grade}-${item.c}`));
  useEffect(() => {
    if (!classStats.some(item => String(item.c) === cls)) setCls(classStats.length ? String(classStats[0].c) : "");
  }, [classStats, cls]);
  const matches = s => neisClassSet.has(`${s.grade}-${s.cls}`) && s.count > 0 && !s.problems && !s.flags;
  const shown = students.filter(s => String(s.cls) === cls && (!query || s.name.includes(query) || String(s.no) === query) && (!issueFilter || (issueFilter === "match" ? matches(s) : issueFilter === "any" ? s.problems > 0 : issueFilter === "flag" ? s.flags > 0 : (s.counts[issueFilter] || 0) > 0)));
  if (modern && stuOrder === "name") shown.sort((a,b) => String(a.name).localeCompare(String(b.name),"ko") || a.no-b.no);
  const picked = (modern ? shown : students).find(s => s.key === pickKey && String(s.cls) === cls) || shown[0] || null;
  const pickedLedger = picked ? ledger.find(s => s.key === picked.key) : null;
  const pickedCmp = picked && compared ? compared.find(s => s.key === picked.key) : null;
  const two = !!pickedCmp && !pickedCmp.noNeis;
  const headerRows = desk || two ? 2 : 1;
  const pickedRoster = picked ? rosterName(picked.grade, picked.cls, picked.no) : "";
  const nameOff = f => !!(f && pickedRoster && f.name && !f.checked && !sameName(f.name, pickedRoster));
  const offLines = (pickedLedger?.items || []).filter(nameOff); // 나이스가 있는 반: 시간·누계를 확인서 / 나이스 칸으로 나눠요
  const classStudents = students.filter(s => String(s.cls) === cls);
  // 영역 구분이 없는 학급에서도 학생을 바꿀 때 열 위치는 유지한다.
  const hasArea = !modern || (compared || ledger).some(s =>
    String(s.grade) === grade && String(s.cls) === cls &&
    (s.lines ? s.lines.some(l => l.form?.area || l.neis?.area || l.issues.includes("area")) : s.items.some(i => i.area)));
  const ledgerColumns = (two ? 8 : 6) + Number(modern) + Number(hasArea);
  const classProblems = compared ? classStudents.filter(s => s.problems > 0).length : null;
  const lineItems = pickedCmp?.lines || (pickedLedger?.items || []).map(form => ({ form, issues:[] }));
  const related=useMemo(()=>{
    const lines=pickedCmp?.lines || [];
    const matched=new Set(lines.filter(l=>l.form && l.neis).map(l=>l.form.formId));
    return new Map(lines.filter(l=>!l.form && l.neis).map(l=>[l,relatedForms(doc.forms,{
      ...l.neis, name:l.neis.name || pickedCmp.neisName || pickedRoster,
    },matched)]));
  },[pickedCmp,doc.forms,pickedRoster]);
  const lineKey = l => l.form ? l.form.formId+"-"+l.form.rowIndex : "neis-"+lineItems.indexOf(l);
  const selectedLine = lineItems.find(l => lineChoice === picked?.key+"|"+lineKey(l));
  const chosen = selectedLine || lineItems.find(l => l.issues.length || l.form?.flags?.length) || lineItems[0];
  const studentIndex = shown.findIndex(s => s.key === picked?.key);
  const ready = modern && classStudents.some(s => s.count || s.problems);
  // 원본에서 돌아와도 현재 학생이 명단 안에 보이도록 목록만 이동한다.
  useEffect(() => {
    const list = listRef.current;
    const row = list?.querySelector('button[aria-current="true"]');
    if (!modern || !row) return;
    const reveal = () => {
      const box = list.getBoundingClientRect(), item = row.getBoundingClientRect();
      if (item.top < box.top) list.scrollTop += item.top - box.top;
      else if (item.bottom > box.bottom) list.scrollTop += item.bottom - box.bottom;
    };
    reveal();
    const observer = new ResizeObserver(reveal);
    observer.observe(list);
    return () => observer.disconnect();
  }, [modern, shownView, ready, picked?.key, stuOrder, query, issueFilter]);
  const openActivity = line => {
    if (!line || !picked) return;
    const scroll = sheetRef.current?.querySelector(".kvt-wrap");
    origin.current = { key:picked.key, y:window.scrollY, top:scroll?.scrollTop, left:scroll?.scrollLeft };
    setLineChoice(picked.key+"|"+lineKey(line));
    setCompareMode(true);
    // 명단과 학생 머리글은 유지한다. 화면 밖에서 활동을 열었을 때만 상세로 이동한다.
    requestAnimationFrame(() => {
      const select = activitySelect.current;
      if (!select) return;
      select.focus({ preventScroll: true });
      const top = select.getBoundingClientRect().top;
      if (top < 145 || top > window.innerHeight - 160) sheetRef.current?.scrollIntoView({ block: "start" });
    });
  };
  const returnToLedger = () => {
    const previous = origin.current;
    origin.current = null;
    setCompareMode(false);
    requestAnimationFrame(() => {
      const sheet = sheetRef.current;
      if (!sheet) return;
      if (previous?.key === picked?.key) {
        const wrap = sheet.querySelector(".kvt-wrap");
        if (wrap) { wrap.scrollTop = previous.top || 0; wrap.scrollLeft = previous.left || 0; }
        window.scrollTo({ top:previous.y, behavior:"instant" });
      }
      const buttons = [...sheet.querySelectorAll(".kvc-open")].filter(button => button.offsetWidth);
      const trigger = buttons.find(button => button.dataset.current === "true") || buttons[0];
      trigger?.focus({ preventScroll: true });
      const rect = trigger?.getBoundingClientRect();
      if (rect && (rect.top < 120 || rect.bottom > innerHeight - 32)) trigger.scrollIntoView({ block:"center",inline:"nearest" });
      else trigger?.scrollIntoView({ block:"nearest",inline:"nearest" });
    });
  };
  const changeScope = () => {
    setPickKey("");
    if (modern) { setIssueFilter(""); setQuery(""); setLineChoice(""); }
  };
  const showUploaded = student => {
    changeScope();
    setQuery("");
    setIssueFilter("");
    setCompareMode(false);
    if (student) {
      setGrade(String(student.grade));
      setCls(String(student.cls));
      setPickKey(studentKey(student.grade, student.cls, student.no));
    }
    setView("students");
  };
  const classIssue = k => classStudents.filter(s => (s.counts[k] || 0) > 0).length;

  // 이미 확인한 행도 다시 판독한다. 사진·기록은 비교 화면에서 선택한 뒤에만 갱신한다.
  const [comparison,setComparison] = useState(null);
  const [comparisonBusy,setComparisonBusy] = useState(false);
  const applyComparison = async (selected,sourceOnly=false) => {
    if (comparisonBusy || !comparison || comparison.year!==year) return;
    setComparisonBusy(true);
    let result, message;
    const now=Date.now();
    const ok=await save(cur=>{
      result=applyRereadPlan(cur,comparison,selected,now,sourceOnly);
      return result.doc;
    },error=>{ message=error.message; });
    if (ok) {
      await saveImages(result.images);
      if (comparison.pendingIds) setPending(cur=>cur.filter(f=>!comparison.pendingIds.has(f.id)));
      setComparison(null);
      setView("todo");
      const first=comparison.forms.find(f=>f.items.some(e=>selected.has(e.id)));
      reviewPosition.current=null;
      setReviewFocus(v=>({id:first?.saved.id || "",n:v.n+1,kind:first?"recheck":"all"}));
      const dates=result.addedEnds ? `활동 기간 ${result.addedEnds}건을 반영했습니다.` : "";
      const rows=result.reopened ? `재인식 ${result.reopened}줄을 다시 확인 목록에 넣었습니다. 선택하지 않은 값과 오류 메모는 유지했습니다.` : "";
      showToast([dates,rows].filter(Boolean).join(" ") || "학생 기록과 확인 상태를 유지하고 원본과 사진을 갱신했습니다.");
    }
    setComparisonBusy(false);
    if (!ok) return message || "저장하지 못했습니다. 네트워크와 수정 권한을 확인해 주세요.";
  };
  const startScan = async (files, { fromStored = false, fixFor = null } = {}) => {
    if (!files?.length || !loaded || loadFailed || !canEdit || abortRef.current || comparison) return;
    if (unsavedForm.current || pending.some(f=>f.fixFor)) { showToast("검토 중인 수정 내용을 먼저 저장하거나 취소하세요."); return; }
    const list = [...files].filter(f => /\.(pdf|png|jpe?g)$/i.test(f.name));
    if (!list.length) { showToast("PDF나 사진 파일을 올려 주세요."); return; }
    if (!fromStored && new Set(list.map(f=>f.name)).size!==list.length) { showToast("이름이 같은 파일은 한 번에 하나씩 올려 주세요."); return; }
    reviewPosition.current = null;
    setReviewFocus(v=>({id:"",n:v.n+1}));
    setView("todo"); setFailed([]); setProgress({ done: 0, total: 0, phase: "준비" });
    const ctrl = new AbortController(); abortRef.current = ctrl;
    let before=docRef.current;
    if (fixFor) fixScanRef.current = { done: false };
    try {
      const aliases=new Map();
      if (!fromStored) {
        const have=before.pdfs || [], added=[];
        for (const [i,file] of list.entries()) {
          if (!/\.pdf$/i.test(file.name)) continue;
          let old;
          try { old=await matchStoredPdf(file,have,readVolunteerPdf); }
          catch (error) {
            if (!error.sources?.length || ctrl.signal.aborted) throw error;
            // 파일명·용량만으로는 기존 확인서의 연결을 덮어쓰지 않는다.
            const possible=error.sources[0];
            if (error.sources.length===1 && await verifyVolunteerPdfCopy(possible.key,file)) {
              if (!window.confirm("저장된 PDF를 읽지 못했지만 올린 파일의 검증값이 원본과 같습니다. 학생 기록을 그대로 두고 PDF 연결을 복구한 뒤 다시 읽을까요?")) return;
              const key=await saveVolunteerPdf(file);
              const copy={key,at:Date.now(),by,size:file.size};
              if (!await matchStoredPdf(file,[{...possible,...copy}],readVolunteerPdf)) throw new Error("복구본을 확인하지 못했습니다.");
              if (ctrl.signal.aborted) return;
              const ok=await save(cur=>{
                try { return relinkVerifiedCopy(cur,possible,copy); }
                catch(e) { throw new VolunteerConflict(e.message); }
              });
              if (!ok) return;
              before=relinkVerifiedCopy(before,possible,copy);
              old={...possible,...copy};
              if (fixFor?.key===possible.key) fixFor=null;
              showToast("원본 PDF 연결을 복구했습니다. 기존 확인서와 학생 기록은 유지했습니다.");
            } else if (!window.confirm("같은 이름의 저장 PDF를 읽지 못해 동일한 파일인지 확인할 수 없습니다. 기존 원본을 유지하고 새 파일로 따로 읽어 비교할까요?")) return;
          }
          if (ctrl.signal.aborted) return;
          const name=old?.name || unusedPdfName(file.name,[...have,...added]);
          if (name!==file.name) aliases.set(name,file.name);
          const source=name===file.name ? file : new File([file],name,{type:"application/pdf"});
          list[i]=source;
          if (old) {
            source.kdKey=old.key;
            viewer.remember(old.key,source);
            // 동일한 원본은 별도 수정본으로 교체하거나 오류 메모를 닫지 않는다.
            if (fixFor?.key===old.key) fixFor=null;
            continue;
          }
          try {
            const key=await saveVolunteerPdf(source);
            source.kdKey=key;
            viewer.remember(key,source);
            added.push({key,name,size:file.size,at:Date.now(),by,...(name===file.name?{}:{sourceName:file.name})});
          } catch { showToast("원본 PDF는 저장하지 못해 인식 결과와 사진만 읽습니다."); }
        }
        if (added.length && !await save(cur=>({...cur,pdfs:[...(cur.pdfs||[]),...added]}))) return;
      }
      if (list.some(file=>file.kdKey && pending.some(f=>f.pdfKey===file.kdKey))) {
        showToast("이 파일에서 읽은 줄을 검토 중입니다. 먼저 저장하거나 검토를 취소해 주세요.");
        return;
      }
      const { scanFiles } = await import("./volunteerScan.js");
      const merged=[], fresh=[];
      const res=await scanFiles(list,{signal:ctrl.signal,onProgress:setProgress,onForm:rec=>{
        const rows=checkWithRoster(rec.rows,roster);
        const page={...rec,rows,pdfKey:rec.pdfKey || ""};
        if (fixFor) { fresh.push({...page,fixFor}); return; }
        const saved=findSavedForm(before.forms,page,fromStored,aliases.get(page.file));
        if (saved) merged.push({saved,rec:page});
        else fresh.push(page);
      }});
      if (fixFor) fixScanRef.current={done:true,stopped:!!res.stopped,failed:res.failed || []};
      setFailed(res.failed || []);
      const failed=new Set((res.failed||[]).map(it=>it.file));
      const complete=merged.filter(({rec})=>!failed.has(rec.file));
      if (res.stopped || ctrl.signal.aborted) {
        showToast("읽기를 멈췄습니다. 저장된 확인서는 변경하지 않았습니다.");
        return;
      }
      if (fresh.length) setPending(cur=>[...cur,...fresh]);
      if (complete.length!==merged.length) showToast("읽지 못한 쪽이 있는 파일의 기존 확인서는 변경하지 않았습니다.");
      if (!complete.length) return;
      const plan=planReread(complete);
      if (needsRereadReview(plan)) {
        setComparison({...plan,year,freshCount:fresh.length});
        return;
      }
      const imgsOf = new Map();
      const changes = new Map(complete.map(({saved,rec})=>[saved.id,{ build:cur=>{
        const {form,imgs}=applyReread(cur,rec);
        if (imgs) imgsOf.set(cur.id,imgs);
        return form;
      }}]));
      const ok=await save(cur=>{
        if (complete.some(({saved})=>!sameVolunteerData(saved,cur.forms.find(f=>f.id===saved.id)))) throw new VolunteerConflict();
        return {...cur,forms:applyFormChanges(cur.forms,changes)};
      });
      if (ok) { await saveImages([...imgsOf]); showToast(`확인서 ${complete.length}장을 다시 읽었습니다.`); }
    } catch (error) { showToast(`확인서를 읽지 못했습니다. ${String(error?.message || error).slice(0,100)}`); }
    finally { setProgress(null); abortRef.current=null; }
  };
  // 저장된 PDF로 다시 읽기(올렸던 파일을 다시 고를 필요 없이)
  const rereadStored = async only => {
    const pdfs = Array.isArray(only) ? only : doc.pdfs || [];
    if (!pdfs.length) { showToast("저장된 PDF가 없어요. 확인서 PDF를 한 번 올리면 그때부터 저장돼요."); return; }
    setProgress({ done: 0, total: 0, phase: "준비" });
    const files = [];
    for (const p of pdfs) { try { const blob = await readVolunteerPdf(p.key); viewer.remember(p.key,blob); const file = new File([blob], p.name, { type: "application/pdf" }); file.kdKey = p.key; files.push(file); } catch { /* 못 읽은 파일은 건너뜀 */ } }
    setProgress(null);
    if (!files.length) { showToast("저장된 PDF를 불러오지 못했어요."); return; }
    if (files.length!==pdfs.length) showToast("원본을 불러오지 못한 파일은 제외했습니다.");
    await startScan(files, { fromStored: true });
  };

  const savePending = async () => {
    const sig = f => `${String(f.content).replace(/\s/g, "")}|${f.start}|${f.end}|${f.rows.filter(r => !r.struck).map(r => studentKey(r.grade, r.cls, r.no)).sort().join(",")}`;
    // 검토 중 기존 자료와 새로 연결된 경우에도 같은 비교 화면을 거친다.
    const existingOf = p => doc.forms.find(o=>p.pdfKey && p.pdfKey===o.pdfKey && Number(p.page)===Number(o.page)) ||
      doc.forms.find(o=>sig(o)===sig(p) || ((!p.pdfKey || !o.pdfKey) && p.file && o.file===p.file && Number(o.page)===Number(p.page)));
    const matches=pending.filter(p=>!p.fixFor).map(rec=>({saved:existingOf(rec),rec})).filter(m=>m.saved);
    if (matches.length) {
      try {
        const plan=planReread(matches);
        setComparison({...plan,year,pendingIds:new Set(plan.forms.map(m=>m.rec.id))});
      } catch(error) { showToast(error.message); }
      return;
    }
    const fresh = [], images = [];
    // 수정본으로 읽은 것(파일 하나)은 따로: 그 파일의 확인서와 짝지어 바꾸고, 오류 메모는 '조치 완료'로 닫아요
    const fixPend = pending.filter(p => p.fixFor); const target = fixPend[0]?.fixFor || null;
    let fixPlan = null, fixForms = [], keepOld = false;
    if (target) {
      const owns = f => (target.key && f.pdfKey === target.key) || (!f.pdfKey && f.file === target.name);
      fixForms = fixPend.map(({ preview, fixFor, ...p }) => ({ ...p, rows: p.rows.map(storedScanRow) }));
      fixPlan = planFileFix(doc.forms.filter(owns), fixForms);
      const unread = unreadReason(fixScanRef.current);
      keepOld = !!unread && fixPlan.dropOld.length > 0;
      const dropNames = fixPlan.dropOld.slice(0, 5).map(o => `   - ${o.content || "활동명 없음"}${o.page ? ` (${o.page}쪽)` : ""}`).join("\n") + (fixPlan.dropOld.length > 5 ? `\n   - 외 ${fixPlan.dropOld.length - 5}장` : "");
      const dropText = !fixPlan.dropOld.length ? "" : keepOld
        ? `\n· ${unread} 짝을 못 찾은 기존 확인서 ${fixPlan.dropOld.length}장은 지우지 않고 남겨요\n${dropNames}`
        : `\n· 수정본에 없는 기존 확인서 ${fixPlan.dropOld.length}장은 지워요\n${dropNames}`;
      const memoN = [...fixPlan.pairs.values()].filter(issueOpen).length;
      if (!window.confirm(`'${target.name}'을(를) 수정본 '${fixPend[0].file || ""}'(으)로 바꿀까요?\n\n· 바꾸는 확인서 ${fixPlan.pairs.size}장${memoN ? `(오류 메모 ${memoN}개는 조치 완료로 닫아요)` : ""}\n· 수정본에만 있는 확인서 ${fixPlan.addOnly.length}장은 새로 넣어요${dropText}\n\n맞음 확인한 줄은 학번·이름·시간·제외 여부가 같으면 그대로 둬요.`)) return;
    }
    pending.filter(p => !p.fixFor).forEach(p => {
      const { preview, ...form } = p;
      fresh.push({ ...form, hasImg: !!(preview || form.rows.some(r => r.crop)), rows: form.rows.map(storedScanRow), savedAt: Date.now(), by });
      if (preview || p.rows.some(r => r.crop)) images.push([p.id, { preview: preview || "", rows: Object.fromEntries(p.rows.map((r, i) => [i, r.crop || ""]).filter(([, v]) => v)) }]);
    });
    // 수정본: 조치 전 메모가 있는 확인서와 같은 활동·같은 학생인 새 확인서는 그 확인서를 바꾸고 메모를 '조치 완료'로 닫아요
    const fixOf = findCorrections(doc.forms, fresh, issueOpen);
    if (fixOf.size && !window.confirm(`수정본으로 보이는 확인서가 ${fixOf.size}장 있어요.\n${[...fixOf.values()].slice(0, 5).map(o => `· ${o.content || "활동명 없음"} (${o.file || ""} ${o.page || ""}쪽)`).join("\n")}\n\n기존 확인서를 수정본으로 바꾸고 오류 메모를 '조치 완료'로 닫을까요?\n(취소하면 새 확인서로 따로 저장해요)`)) fixOf.clear();
    const now = Date.now();
    const replaced = new Map([...fixOf].map(([nid, o]) => { const nf = fresh.find(f => f.id === nid); const build = cur => ({ ...nf, id: o.id, issue: { ...(cur.issue || o.issue), done: true, doneAt: now, doneBy: by || "", fixFile: nf.file || "" }, reviewed: null }); return [o.id, { build, lost: build(o) }]; }));
    images.forEach(im => { const o = fixOf.get(im[0]); if (o) im[0] = o.id; });
    const freshLeft = fresh.filter(f => !fixOf.has(f.id));
    const changes = new Map(replaced);
    const dropIds = new Set();
    if (fixPlan) {
      const fixFile = fixPend[0].file || "";
      fixPend.forEach(p => {
        const old = fixPlan.pairs.get(p.id); const nf = fixForms.find(f => f.id === p.id);
        const id = old ? old.id : p.id;
        if (p.preview || p.rows.some(r => r.crop)) images.push([id, { preview: p.preview || "", rows: Object.fromEntries(p.rows.map((r, i) => [i, r.crop || ""]).filter(([, v]) => v)) }]);
        if (!old) { freshLeft.push({ ...nf, hasImg: !!(p.preview || p.rows.some(r => r.crop)), savedAt: now, by, fixedFrom: target.name }); return; }
        // 맞음 확인한 줄은 학번·이름·시간·제외 여부가 모두 같으면 확인 그대로
        const build = old => {
          const rows = carryChecks(old,nf.rows);
        const issue = old.issue && (old.issue.text || old.issue.tags?.length) ? (old.issue.done ? old.issue : { ...old.issue, done: true, doneAt: now, doneBy: by || "", fixFile }) : undefined;
        return { ...nf, id: old.id, rows, hasImg: !!(p.preview || p.rows.some(r => r.crop)), savedAt: old.savedAt || now, by: old.by || by, fixedAt: now, fixedBy: by || "", fixedFrom: target.name, ...(issue ? { issue } : {}) };
        };
        changes.set(old.id, { build, lost: build(old) });
      });
      if (!keepOld) fixPlan.dropOld.forEach(o => dropIds.add(o.id));
    }
    const ok = await save(cur => {
      // 사용자가 교체·삭제할 확인서를 살펴본 뒤 동료가 수정했으면 파일 전체를 다시 검토한다.
      const swapping = new Set([...dropIds, ...replaced.keys(), ...(fixPlan ? [...fixPlan.pairs.values()].map(o => o.id) : [])]);
      if (swapping.size) {
        const before = new Map(doc.forms.map(f => [f.id, f]));
        const latest = new Map(cur.forms.map(f=>[f.id,f]));
        if ([...swapping].some(id=>!sameVolunteerData(before.get(id),latest.get(id)))) throw new VolunteerConflict();
      }
      if (freshLeft.some(f=>!f.fixedFrom && f.pdfKey && (cur.forms.some(o=>o.pdfKey===f.pdfKey && Number(o.page)===Number(f.page)) ||
        !(cur.pdfs||[]).some(pdf=>pdf.key===f.pdfKey)))) throw new VolunteerConflict("원본이 바뀌었거나 이미 저장된 확인서입니다. 다시 확인해 주세요.");
      const have = new Set(cur.forms.map(sig)); return { ...cur,
      forms: [...applyFormChanges(cur.forms.filter(f => !dropIds.has(f.id)), changes), ...freshLeft.filter(f => !have.has(sig(f)))],
      // 바꾼 파일은 목록에서 빼요(원본은 백업처럼 남겨 둬요). 남긴 확인서가 있거나 이름·크기가 같아 같은 파일로 저장된 수정본이면 그대로 둬요
      pdfs: target && !keepOld && !(target.key && fixPend.some(p => p.pdfKey === target.key)) ? (cur.pdfs || []).filter(p => !(target.key && p.key === target.key) && !(!target.key && p.name === target.name)) : cur.pdfs }; });
    if (ok) await saveImages(images);
    if (ok && fixPlan) { dropIds.forEach(id => { imgCache.delete(imgKey(year, id)); writeStorage(imgKey(year, id), null).catch(() => null); }); showToast(`'${target.name}'을(를) 수정본으로 바꿨어요. 확인서 ${fixPlan.pairs.size}장 바꿈${fixPlan.addOnly.length ? ` · ${fixPlan.addOnly.length}장 새로` : ""}${fixPlan.dropOld.length ? ` · ${fixPlan.dropOld.length}장 ${keepOld ? "남김" : "지움"}` : ""}.`); setPending([]); setView("files"); return; }
    if (ok) { showToast(`확인서 ${freshLeft.length}장을 새로 저장했어요.${replaced.size ? ` 수정본 ${replaced.size}장으로 바꾸고 메모를 조치 완료로 닫았어요.` : ""}`); setPending([]);
      showUploaded(buildLedger(fixByRoster(pending, people), { classSize })[0]);
    }
  };

  // 선생님이 고친 확인서·줄은 표시(edited)해 두고, 다시 읽어도 그대로 둬요
  const markEdits = (before, after) => {
    const next = { ...after, edited: after.edited || ["content", "start", "end", "place", "areaMode"].some(k => before[k] !== after[k]),
      rows: (after.rows || []).map((r, i) => { const b = before.rows?.[i]; return !b || r !== b && ["grade", "cls", "no", "name", "hours", "struck"].some(k => b[k] !== r[k]) ? { ...r, edited: true } : r; }) };
    if (next.rows.some(r=>r.recheck && !r.checked)) delete next.reviewed;
    return next;
  };
  // 확인함을 누른 줄에 언제·누가 확인했는지 남겨요(확인한 줄 목록에서 볼 수 있게). 확인을 풀면 지워요
  const stampChecks = (before, after) => ({ ...after, rows: (after.rows || []).map((r, i) => { const b = before.rows?.[i]; if (!b || r === b) return r;
    if (r.checked && !b.checked) return { ...r, checkedAt: Date.now(), checkedBy: by || "" };
    if (!r.checked && b.checked) { const { checkedAt, checkedBy, memoed, ...rest } = r; return {...rest,recheck:true}; }
    return r; }) });
  // 나이스와 불일치가 인식 오류가 아니라 확인서 자체의 잘못일 때: 그 내용을 확인서 오류 메모에 한 줄로 더해요
  const memoFromLine = async (line, who, neisName = "", note = "") => {
    const f = line.form, n = line.neis; if (!f) return;
    const TAG = { hours: "시간", start: "날짜", end: "날짜", content: "활동명" };
    const ks = ISSUE_ORDER.filter(k => line.issues.includes(k));
    const part = k => k === "hours" ? `시간 확인서 ${f.hours} / 나이스 ${n?.hours ?? "-"}` : k === "start" ? `시작일 확인서 ${neisDot(f.start)} / 나이스 ${neisDot(n?.start) || "빈칸"}` : k === "end" ? `종료일 확인서 ${neisDot(f.end) || "빈칸"} / 나이스 ${neisDot(n?.end) || "빈칸"}` : k === "content" ? `활동명 나이스 '${n?.content || ""}'` : k === "area" ? `영역 확인서 ${f.area || "해당없음"} / 나이스 ${n?.area || "해당없음"}` : k === "name" ? `이름 확인서 '${f.name}' / 나이스 '${neisName || ""}'` : k === "id" && f.moved ? `학번 확인서 ${f.moved}` : ISSUE_LABEL[k];
    const text = `${who}: ${[ks.map(part).join(", "),note.trim().replace(/\s+/g," ")].filter(Boolean).join(" · ")}`;
    const tags = [...new Set(ks.map(k => TAG[k]).filter(Boolean))];
    const ok = await patchForm(f.formId, cur => { const old = cur.issue || {}; const lines = String(old.text || "").split("\n").filter(Boolean); if (lines.includes(text)) return cur;
      return { ...cur, issue: { ...old, tags: [...new Set([...(old.tags || []), ...tags])], text: [...lines, text].join("\n"), at: Date.now(), by, done: false, doneAt: null, doneBy: "" } }; }, false);
    if (ok !== false) showToast("확인서 오류 메모에 넣었어요.");
    return ok;
  };
  // 인식 확인 줄 → 확인서 오류 메모로: 확인서 자체가 잘못된 줄이면 메모에 한 줄씩 넣고 그 줄은 확인한 것으로
  const memoRows = async (formId, rows) => {
    const TAGS = { hours: "시간", name: "학번·이름 오류", grade: "학번·이름 오류", cls: "학번·이름 오류", no: "학번·이름 오류" };
    const lineOf = r => { const parts = [];
      if (r.readName) parts.push(`이름 확인서 '${r.readName}' / 명단 '${r.name}'`);
      if (r.movedFrom || r.moved) parts.push(`학번 확인서 ${r.movedFrom || r.moved}`);
      const ws = (r.warn || []).filter(k => k in FIELD_LABEL); if (ws.length) parts.push(`${ws.map(k => FIELD_LABEL[k]).join("·")} 알아보기 어려움`);
      if (autoOut(r)) parts.push(`${r.autoStruck || "제외"}`);
      return `${r.grade ?? "?"}-${r.cls ?? "?"}-${r.no ?? "?"} ${r.name || ""}: ${parts.join(", ") || "확인 필요"}`; };
    const texts = rows.map(({ row }) => lineOf(row));
    const tags = [...new Set(rows.flatMap(({ row }) => [...(row.warn || []).map(k => TAGS[k]), row.readName || row.movedFrom || row.moved ? "학번·이름 오류" : ""]).filter(Boolean))];
    const idx = new Set(rows.map(r => r.i));
    const ok = await patchForm(formId, cur => { const old = cur.issue || {}; const lines = String(old.text || "").split("\n").filter(Boolean); const add = texts.filter(t => !lines.includes(t));
      return { ...cur, rows: cur.rows.map((r, j) => idx.has(j) ? { ...r, checked: true, memoed: true } : r), issue: { ...old, tags: [...new Set([...(old.tags || []), ...tags])], text: [...lines, ...add].join("\n"), at: Date.now(), by, done: false, doneAt: null, doneBy: "" } }; }, false, rows);
    if (ok !== false) showToast(`${rows.length}줄을 확인서 오류 메모로 넘겼어요.`);
  };
  const patchForm = (id, fn, isPending, expected = [], onConflict) => {
    if (isPending) {
      setPending(cur => cur.map(f => f.id === id && matchesSelection(f, expected) ? markEdits(f, stampChecks(f, fn(f))) : f));
      return;
    }
    return save(cur => {
      const index = cur.forms.findIndex(form => form.id === id);
      const target = cur.forms[index];
      if (!target || !matchesSelection(target, expected)) throw new VolunteerConflict();
      const next = fn(target, cur);
      if (next === target) return cur;
      const forms = cur.forms.slice();
      forms[index] = markEdits(target, stampChecks(target, next));
      return { ...cur, forms };
    }, onConflict);
  };
  // 저장된 파일 지우기: 원본 PDF와 그 파일에서 읽은 확인서(학생 누가기록 줄 포함)·사진까지
  const removeFile = async it => {
    const key = it.pdf?.key || "";
    const owns = f => (key && f.pdfKey === key) || (!f.pdfKey && f.file === it.name);
    const ids = doc.forms.filter(owns).map(f => f.id);
    if (!window.confirm(`'${it.name}' 파일을 지울까요?\n이 파일에서 읽은 확인서 ${ids.length}장도 함께 지워져 학생 누가기록에서 빠져요. 되돌리려면 관리자 › 백업·복원을 써야 해요.`)) return;
    const ok = await save(cur => {
      if (!sameVolunteerData(cur.forms.filter(owns), doc.forms.filter(owns))) throw new VolunteerConflict();
      return { ...cur, forms: cur.forms.filter(f => !owns(f)), pdfs: (cur.pdfs || []).filter(p => !(key && p.key === key) && !(!key && p.name === it.name)) };
    });
    if (!ok) return;
    ids.forEach(id => { imgCache.delete(imgKey(year, id)); writeStorage(imgKey(year, id), null).catch(() => null); });
    if (key) { const res = await deleteVolunteerPdf(key).catch(() => ({ ok: false })); if (res?.ok === false) showToast("확인서는 지웠지만 원본 PDF 파일은 지우지 못했어요."); else showToast(`파일과 확인서 ${ids.length}장을 지웠어요.`); }
    else showToast(`확인서 ${ids.length}장을 지웠어요.`);
  };
  const removeForm = (id, isPending) => {
    if (isPending) { setPending(cur => cur.filter(f => f.id !== id)); return; }
    if (!window.confirm("이 확인서를 지울까요? 학생 누가기록에서도 빠져요.")) return;
    save(cur => {
      if (!sameVolunteerData(cur.forms.find(f => f.id === id), doc.forms.find(f => f.id === id))) throw new VolunteerConflict();
      return { ...cur, forms: cur.forms.filter(f => f.id !== id) };
    }).then(ok => { if (ok) { imgCache.delete(imgKey(year, id)); writeStorage(imgKey(year, id), null).catch(() => null); } });
  };

  const uploadNeis = async files => {
    if (!files?.length) return;
    try {
      const { openNeisExcel } = await import("./projectNeis.js");
      const { rows, fileOf, duplicates, split } = await openNeisExcel(files, year, { grade, cls });
      const classesIn = new Set(Object.keys(fileOf));
      const warnings = split.length ? [`${split.join(", ")}의 서로 다른 파일·시트를 합칩니다. 같은 활동의 수정본이라면 취소하고 최신 자료 하나만 올려 주세요.`] : [];
      for (const key of classesIn) {
        const belongs = r => `${r.grade}-${r.cls}` === key;
        const before = (doc.neis?.rows || []).filter(belongs).length, after = rows.filter(belongs).length;
        if (before > after) warnings.push(`${key.replace("-", "학년 ")}반 기존 ${before}줄 → ${after}줄로 교체됩니다.`);
      }
      if (warnings.length && !window.confirm([...warnings, "나이스 누가기록을 반영할까요?"].join("\n"))) return;
      // 반마다 언제·누가·어떤 파일로 올렸는지 남겨요(나이스 엑셀 탭에서 보고 반별로 지울 수 있게)
      const at = Date.now(); const meta = Object.fromEntries([...classesIn].map(k => [k, { at, by, file: fileOf[k] || "" }]));
      const ok = await save(cur => {
        checkNeisClasses(doc.neis, cur.neis, classesIn);
        return { ...cur, neis: { at, by, rows: [...(cur.neis?.rows || []).filter(r => !classesIn.has(`${r.grade}-${r.cls}`)), ...rows], classes: { ...(cur.neis?.classes || {}), ...meta } } };
      });
      if (ok) { showToast(`나이스 누가기록 ${classesIn.size}개 반 · ${rows.length}줄을 올렸어요.${duplicates ? ` (중복 자료 ${duplicates}건 제외)` : ""}`); showUploaded(rows[0]); }
    } catch (error) { showToast(`엑셀을 읽지 못했어요: ${String(error?.message || error).slice(0, 80)}`); }
  };

  // 나이스 엑셀 반 하나 지우기: 그 반 누가기록 줄만 빼요(확인서는 그대로)
  const removeNeisClass = async key => {
    const [g, c] = key.split("-");
    if (!window.confirm(`나이스 누가기록 ${g}학년 ${c}반을 지울까요?\n확인서는 그대로이고, 이 반은 나이스와 대조하지 않게 돼요.`)) return;
    const ok = await save(cur => {
      checkNeisClasses(doc.neis, cur.neis, new Set([key]));
      const rows = (cur.neis?.rows || []).filter(r => `${r.grade}-${r.cls}` !== key);
      if (!rows.length) return { ...cur, neis: null };
      const { [key]: _gone, ...classes } = cur.neis?.classes || {};
      return { ...cur, neis: { ...cur.neis, rows, classes } };
    });
    if (ok) showToast(`${g}학년 ${c}반 나이스 누가기록을 지웠어요.`);
  };
  const checkRows = () => {
    const data = compared || ledger.map(s => ({ ...s, neisName: "", lines: s.items.map(item => ({ status: "", issues: [], form: item, neis: null })) }));
    const scope = data.filter(s => String(s.grade) === grade);
    const rows = [];
    scope.forEach(s => s.lines.forEach(l => {
      const f = l.form, n = l.neis;
      const notes = ISSUE_ORDER.filter(k => l.issues.includes(k)).map(k => k === "id" && f?.moved ? `${ISSUE_LABEL[k]}(확인서 ${f.moved})` : k === "name" && f ? `${ISSUE_LABEL[k]}(확인서 ${f.name})` : ISSUE_LABEL[k]);
      rows.push([s.grade, s.cls, s.no, s.neisName || s.name, f?.name || "",
        neisDot(f?.start), neisDot(f?.end), f?.area || "", f?.content || "", f ? f.hours : "",
        neisDot(n?.start), neisDot(n?.end), n?.area || "", n?.content || "", n ? n.hours : "",
        !compared || s.noNeis ? UNREGISTERED : l.status === "ok" ? "일치" : notes.join(", ")]);
    }));
    return rows;
  };
  const downloadCheck = () => {
    const rows = checkRows();
    if (!rows.length) { showToast("받을 내용이 없어요."); return; }
    exportCheck(`${year}학년도 ${grade}학년 봉사활동 점검.xlsx`, rows);
  };
  const printCheck = () => {
    const rows = checkRows();
    if (!rows.length) { showToast("받을 내용이 없어요."); return; }
    printResult(`${year}학년도 ${grade}학년 봉사활동 점검`, rows, !!compared);
  };

  const busy = !!progress || comparisonBusy;
  // 확인할 것: 애매하게 읽었거나 명단대로 고친 줄 · 자동 제외된 줄
  const candidates = useMemo(()=>reviewCandidates([...pending,...doc.forms],roster),[pending,doc.forms,roster]);
  const todo = [];
  [...pending.map(f => [f, true]), ...doc.forms.map(f => [f, false])].forEach(([form, isPending]) => form.rows.forEach((row, i) => { if (needsCheck(row) || autoOut(row)) todo.push({ form, isPending, row, i, suggestions:candidates.get(row) }); }));
  // 확인한 줄: 저장된 확인서에서 '확인함'(또는 '제외 맞음')을 누른 줄
  const done = [];
  doc.forms.forEach(form => form.rows.forEach((row, i) => { if (row.checked && !isFillerName(row.name)) done.push({ form, isPending: false, row, i }); }));
  const counts = volunteerTabCounts(doc, pending, todo.length, failed.length);
  const neisClasses = doc.neis?.rows?.length ? new Set(doc.neis.rows.map(r => `${r.grade}-${r.cls}`)).size : 0;
  const neisTitle = neisClasses ? `나이스 엑셀 ${new Date(doc.neis.at).toLocaleString("ko-KR")} 기준` : "나이스 엑셀을 올리면 확인서와 줄마다 대조해요";
  const totals = { todo:counts.review, all:counts.forms, files:counts.files, neis:neisClasses };
  const viewName = checkViews.find(([k])=>k===shownView)?.[1];
  const navigate = key => {
    if (key !== shownView && shownView === "all" && unsavedForm.current && !window.confirm("저장하지 않은 확인서 수정 내용이 있습니다. 변경을 취소하고 이동할까요?")) return;
    if (!active) onEnter?.();
    if (key !== shownView) setView(key);
  };
  const navigation = checkViews.map(([key,label])=>
    <button key={key} type="button" data-kdn-bare role="tab" title={key === "neis" ? neisTitle : key === "todo" ? "확인할 인식 결과와 읽지 못한 쪽" : undefined}
      aria-selected={active && shownView === key} onClick={()=>navigate(key)}>{label}
      {!!totals[key] && loaded && !loadFailed && <em className={key==="todo"?"t-warn":""}>{totals[key]}{key==="neis"?"개 반":""}</em>}
    </button>);
  const linkStudent = async (neis,student,form,choice,hours,offset) => {
    if (!canEdit || busy || posting || comparison || loadFailed) return "현재 변경 사항을 저장할 수 없습니다.";
    setPosting(true);
    const now=Date.now();
    let index, failure;
    try {
      const ok=await save(cur=>{
        const result=linkVolunteerRow(cur,{before:doc,form,neis,student,people,roster,choice,hours,offset,by,now});
        index=result.index;
        return result.doc;
      },error=>{failure=error.message;});
      if (!ok) return failure || "저장되지 않았습니다. 다시 확인하세요.";
      setIssueFilter("");
      setPickKey(picked.key);
      setLineChoice(picked.key+"|"+form.id+"-"+index);
      showToast("확인서에 "+hours+"시간을 연결했습니다. 나이스 원본은 그대로입니다.");
    } finally { setPosting(false); }
  };
  const spellingControls = line => {
    if (!canReviewSpelling(line)) return null;
    const group=spellingGroup(compared,line);
    const accepted=!!line.spellingAccepted;
    const review=async lines=>{
      if (!canEdit || busy || posting || loadFailed || comparison) return;
      if (lines.length>1) {
        const classes=new Set(lines.map(l=>l.neis.grade+"-"+l.neis.cls));
        if (!window.confirm(line.form.content+" · "+shortPeriod(line.form.start,line.form.end)+
          "\n"+line.neis.grade+"학년 "+classes.size+"개 반의 같은 표기 차이 "+lines.length+"건을 "+(accepted?"인정 취소":"인정")+"할까요?"+
          "\n활동명 원문은 그대로 두고 시간·기간 등 다른 항목은 계속 대조합니다.")) return;
      }
      setPosting(true);
      try {
        const at=Date.now();
        const ok=await save(cur=>setSpellingReview(cur,doc,lines,!accepted,by,at));
        if (ok) {
          setIssueFilter("");
          setPickKey(picked.key);
          setLineChoice(picked.key+"|"+lineKey(line));
          showToast("활동명 표기 차이 "+lines.length+"건을 "+(accepted?"인정 취소했습니다.":"인정했습니다."));
        }
      } finally {setPosting(false);}
    };
    const disabled=busy || posting || loadFailed || !!comparison;
    return <div className="kv-spelling">
      <span>{accepted?"표기 차이 인정됨 · 원문 유지":"가운데점·띄어쓰기 차이"}</span>
      {canEdit && <>
        <button type="button" data-kdn-bare className="kvt-btn" disabled={disabled} onClick={()=>review([line])}
          title="이 학생의 활동명만 처리합니다">{accepted?"인정 취소":"표기 차이 인정"}</button>
        {group.length>1 && <button type="button" data-kdn-bare className="kvt-btn" disabled={disabled} onClick={()=>review(group)}>
          같은 표기 차이 {group.length}건 {accepted?"인정 취소":"인정"}
        </button>}
      </>}
    </div>;
  };
  const compareDetail = line => {
    if (!line) return <p className="kvc-empty">이 학생의 봉사활동 기록이 없습니다.</p>;
    const f = line.form, n = line.neis;
    if (!f) return <RelatedEvidence key={picked.key+lineKey(line)} year={year} neis={n}
      student={{...n,name:n.name || pickedCmp?.neisName || pickedRoster}} canEdit={canEdit}
      disabled={busy || posting || !!comparison || loadFailed} roster={roster} onLink={linkStudent}
      matches={related.get(line) || []} pdfs={doc.pdfs} onOpen={editForm} onFiles={()=>setView("files")}/>;
    const form = doc.forms.find(x => x.id === f.formId);
    const src = form ? pdfSource(form,doc.pdfs,f.rowIndex) : null;
    const draftKey = picked.key+"|"+lineKey(line);
    const who = `${picked.grade}-${picked.cls}-${picked.no} ${pickedCmp?.neisName || picked.name}`;
    const note = notes[draftKey] || "";
    const saved = String(form?.issue?.text || "").split("\n").filter(t => t.startsWith(who+":")).at(-1);
    const saveNote = async () => {
      if (!canEdit || posting || (!note.trim() && !line.issues.length)) return;
      setPosting(true);
      try {
        const ok = await memoFromLine(line, who, pickedCmp?.neisName, note);
        if (ok !== false) setNotes(prev => prev[draftKey] === note ? { ...prev, [draftKey]:"" } : prev);
      } finally { setPosting(false); }
    };
    return <LineDetail key={draftKey} featured student={picked} year={year} line={line} f={f} n={n} spelling={spellingControls(line)} src={src} flag={!!f.flags?.length}
      neisKs={line.issues} canEdit={canEdit} onAdopt={k => adoptNeis(line,k)} onHours={v => setHours(f.formId,f.rowIndex,v)}
      onChecked={() => setChecked(f.formId,f.rowIndex)} onUnchecked={() => setChecked(f.formId,f.rowIndex,false)} onEdit={() => editForm(f.formId)}
      rosterNm={pickedRoster} onRosterName={() => adoptRosterNames([{formId:f.formId,rowIndex:f.rowIndex,name:pickedRoster}])}>
      {(saved || canEdit) && <div className="kvc-line-note">
        <strong>수정 요청 메모</strong>
        {saved && <p>{saved}</p>}
        {canEdit && <><textarea rows={2} aria-label="수정 요청 메모" value={note} onChange={e => setNotes({...notes,[draftKey]:e.target.value})}
          placeholder={line.issues.length ? "불일치 항목과 함께 남길 내용을 입력하세요." : "확인서에 남길 내용을 입력하세요."}/>
          <div><small>{line.issues.length ? "불일치 내용이 함께 저장됩니다." : "확인서별로 기록합니다."}</small>
            <button className="kvc-btn is-main" data-kdn-bare type="button" onClick={saveNote} disabled={posting || (!note.trim() && !line.issues.length)}><StickyNote size={15}/>메모 저장</button>
          </div></>}
      </div>}
    </LineDetail>;
  };
  const pct = progress?.total ? Math.round((progress.done / progress.total) * 100) : 0;

  const hasResults = (compared || ledger).some(s => String(s.grade) === grade && (s.lines || s.items)?.length);
  const gradePrint = (
        <div className="kvc-output" role="group" aria-label={`${grade}학년 결과 출력`}>
          {!modern && <strong>{grade}학년<span> 결과</span></strong>}
          <button type="button" data-kdn-bare className="kvc-btn kvc-print" onClick={printCheck} disabled={!hasResults}
            aria-label={`${grade}학년 결과 인쇄 · PDF`} title="학년 전체 점검 결과를 인쇄하거나 PDF로 저장">
            <Printer size={16} aria-hidden="true"/>{modern ? "학년 결과 인쇄·PDF" : "인쇄·PDF"}</button>
          <button type="button" data-kdn-bare className="kvc-btn" onClick={downloadCheck} disabled={!hasResults}
            aria-label={`${grade}학년 결과 엑셀`} title="학년 전체 점검 결과를 엑셀로 다운로드">
            <FileSpreadsheet size={16} aria-hidden="true"/>{modern ? "학년 결과 엑셀" : "엑셀"}</button>
        </div>
  );
  const studentPrint = <>
      {modern && <button data-kdn-bare type="button" className="kvc-btn kvt-btn kvc-student-print" aria-label="학생별 대조 PDF" title="선택한 학생의 봉사활동 대조표 인쇄·PDF" disabled={!lineItems.length || !picked} onClick={() => window.print()}><Printer size={15}/>{desk ? "학생 대조표" : "학생 PDF"}</button>}
      {cls && <button type="button" data-kdn-bare className="kvc-btn kvt-btn kvc-clsprint" aria-label={`${grade}학년 ${cls}반 확인서 모아 PDF`} disabled={clsPrinting} onClick={async () => { setClsPrinting(true); try { await printClassForms({ year, forms: doc.forms, pdfs: doc.pdfs || [], grade, cls }); } finally { setClsPrinting(false); } }} title="이 반 학생이 들어 있는 확인서를 원본 쪽째로 모아 인쇄하거나 PDF로 저장해요">{clsPrinting ? <Loader2 size={15} className="spin" /> : <Printer size={15} />} {desk ? "학급 확인서 모음" : modern ? "학급 PDF" : `${grade}학년 ${cls}반 확인서 모아 PDF`}</button>}
  </>;
  const classIndex = classStats.findIndex(item => String(item.c) === cls);
  const goClass = value => {
    setCls(String(value));
    changeScope();
  };
  const emptyLedger = <div className="vd-empty">
    <FileText size={28} aria-hidden="true"/>
    <strong>{picked ? "등록된 봉사활동이 없습니다" : "등록된 학급이 없습니다"}</strong>
    {canEdit && <div>
      <button type="button" data-kdn-bare className="kvc-btn" disabled={busy} onClick={() => fileRef.current?.click()}>
        <Upload size={16}/>확인서 올리기</button>
      <button type="button" data-kdn-bare className="kvc-btn" disabled={busy} onClick={() => neisRef.current?.click()}>
        <FileSpreadsheet size={16}/>나이스 엑셀 올리기</button>
    </div>}
  </div>;

  return <PdfContext.Provider value={{viewer,revision:imageRevision,upload:canEdit && !busy && !loadFailed && !comparison ? ()=>fileRef.current?.click() : null}}>
    <ImageRevision.Provider value={imageRevision}>
    {navSlot && createPortal(navigation, navSlot)}
    <div className="kvc" data-desk={desk || undefined} data-view={shownView}>
    <style>{CSS}</style>
    {comparison && comparison.year===year && <RereadDialog plan={comparison} rosterName={rosterName} busy={comparisonBusy} onCancel={()=>setComparison(null)} onApply={applyComparison}/>}
    {modern && loaded && !loadFailed && summary && shownView === "students" ?
      <VolunteerSummary year={year} grade={grade} cls={cls} students={classStudents} hasNeis={neisClassSet.has(`${grade}-${cls}`)}
        onClose={() => setSummary(false)} onPick={key => {
          setSummary(false);
          if (!shown.some(s => s.key === key)) { setQuery(""); setIssueFilter(""); }
          setPickKey(key);
          setCompareMode(false);
          requestAnimationFrame(() => listRef.current?.closest(".kvc-main")?.querySelector(".kvc-sheet")?.scrollIntoView({block:"nearest"}));
        }}/> :
      modern && loaded && !loadFailed && <VolunteerPrint year={year} view={shownView} picked={picked} lines={lineItems} forms={doc.forms} neis={doc.neis} compared={two} todo={todo}/>}
    <div className="kvc-bar">
      {!navSlot && <div role="tablist" className="vp-checknav" aria-label="봉사활동 보기">{navigation}</div>}
      <strong className="vd-viewname">{viewName}</strong>
      <span className="sp" />
      <div className="kvc-acts">
        {canEdit && <VolunteerMenu title={<><Upload size={15}/>자료 올리기</>}>
          <button type="button" data-kdn-bare className="kvc-btn" disabled={busy || !loaded || loadFailed} onClick={()=>fileRef.current?.click()}>
            <FileText size={15}/>확인서 PDF · 사진</button>
          <button type="button" data-kdn-bare className="kvc-btn" disabled={busy || !loaded || loadFailed} onClick={()=>neisRef.current?.click()}>
            <FileSpreadsheet size={15}/>나이스 반별 엑셀 올리기</button>
          <button type="button" data-kdn-bare className="kvc-btn" aria-expanded={guideOpen} onClick={()=>setGuideOpen(v=>!v)}>
            <HelpCircle size={15}/>나이스 엑셀 받는 곳</button>
        </VolunteerMenu>}
        {modern ? <VolunteerMenu output title={<><Printer size={16}/>인쇄·PDF·엑셀</>}>
          {shownView === "students" && <>
            <span>{grade}학년 {cls ? cls+"반" : ""} {picked ? "· "+picked.no+"번 "+(pickedCmp?.neisName || picked.name) : ""}</span>
            {studentPrint}
            <button type="button" data-kdn-bare className="kvc-btn" aria-haspopup="dialog" disabled={!classStudents.length} onClick={() => setSummary(true)}>
              <ListChecks size={15}/>학급 요약표 보기·인쇄</button>
          </>}
          <span>{grade}학년 전체{hasComparison && ` · 불일치 ${gradeProblems}명`}</span>
          {gradePrint}
        </VolunteerMenu> : gradePrint}
      </div>
      {modern && shownView === "students" && !loadFailed && <div className="vd-scope">
        <select value={grade} aria-label="봉사활동 학년" onChange={e => {setGrade(e.target.value);goClass("");}}>
          {["1","2","3"].map(g => <option key={g} value={g}>{g}학년</option>)}
        </select>
        <select value={cls} aria-label="봉사활동 반" disabled={!classStats.length} onChange={e=>goClass(e.target.value)}>
          {!classStats.length && <option value="">등록된 반 없음</option>}
          {classStats.map(({c,bad,warn,status}) => <option key={c} value={c}>{c}반 · {status === "bad" ? "불일치 "+bad+"명" : status === "warn" ? "인식 확인 "+warn+"명" : status === "pass" ? "일치" : "나이스 미등록"}</option>)}
        </select>
        <button type="button" data-kdn-bare aria-label="이전 반" disabled={classIndex <= 0} onClick={()=>goClass(classStats[classIndex-1].c)}><ChevronLeft size={16}/></button>
        <button type="button" data-kdn-bare aria-label="다음 반" disabled={classIndex < 0 || classIndex >= classStats.length-1} onClick={()=>goClass(classStats[classIndex+1].c)}><ChevronRight size={16}/></button>
        {!desk && <button className="vd-classes" data-kdn-bare type="button" aria-expanded={showClasses} onClick={()=>setShowClasses(value=>!value)}>반별 현황<ChevronDown size={14}/></button>}
      </div>}
      <input ref={fileRef} type="file" accept=".pdf,image/png,image/jpeg" multiple hidden onChange={e => { startScan(e.target.files); e.target.value = ""; }} />
      <input ref={fixRef} type="file" accept=".pdf" hidden onChange={e => { const t = fixTargetRef.current; const f = e.target.files?.[0]; e.target.value = ""; if (!t || !f) return; if (pending.length) { showToast("검토 중인 확인서를 먼저 저장하거나 버려 주세요."); return; } showToast(`'${t.name}' 수정본을 읽어요. 검토한 뒤 '검토 끝, 저장'을 누르면 바꿔요.`); startScan([f], { fixFor: { name: t.name, key: t.pdf?.key || "" } }); }} />
      <input ref={neisRef} type="file" accept=".xlsx,.xls" multiple hidden onChange={e => { uploadNeis([...e.target.files]); e.target.value = ""; }} />
    </div>
    {guideOpen && <NeisGuide onClose={() => setGuideOpen(false)} />}
    {!desk && (!modern || showClasses) && shownView === "students" && !loadFailed && <div className="kvc-classbar" data-few={modern && classStats.length <= 4 ? "" : undefined}>
      <div className="kvc-grade" role="radiogroup" aria-label="학년" onKeyDown={modern ? stepRadio : undefined}>
        {["1", "2", "3"].map(g => <button key={g} type="button" data-kdn-bare role="radio" aria-checked={grade === g}
          tabIndex={modern && grade !== g ? -1 : 0} onClick={() => { setGrade(g); changeScope(); }}>{g}학년</button>)}
      </div>
      {modern && <div className="kvc-class-key">
        {classStats.length ? <>
          {hasComparison && <span>불일치 <b data-clear={!gradeProblems}>{gradeProblems}명</b></span>}
          {classStats.some(item => item.status === "pass") && <span><Check size={15} strokeWidth={2.5} aria-hidden="true"/>일치</span>}
          {classStats.some(item => item.status === "warn") && <span><AlertTriangle size={14} aria-hidden="true"/>인식 확인</span>}
          {classStats.some(item => item.status === "none") && <span><i aria-hidden="true">−</i>{hasComparison ? "미등록" : "나이스 미등록"}</span>}
        </> : loaded ? "반 정보가 없습니다" : "반 정보 불러오는 중"}
      </div>}
      <div className="kvc-cls" role="radiogroup" aria-label="반" onKeyDown={modern ? stepRadio : undefined}>
        {classStats.map(({ c, bad, warn, status }) => {
          const selected = cls === String(c);
          const title = status === "bad" ? `나이스와 불일치 학생 ${bad}명` : status === "warn" ? `인식 확인이 필요한 학생 ${warn}명` :
            status === "pass" ? "나이스와 일치" : "나이스 엑셀 미등록";
          const label = status === "bad" ? `불일치 ${bad}` : status === "warn" ? `확인 ${warn}` : status === "pass" ? "통과" : "나이스 없음";
          return <button key={c} type="button" data-kdn-bare role="radio" aria-checked={selected}
            tabIndex={modern && !selected ? -1 : 0} className={`s-${status}`} onClick={() => { setCls(String(c)); changeScope(); }}
            aria-label={`${c}반 · ${title}`} title={title}>
            <b>{c}반</b>
            <small aria-hidden="true">{modern ? (
              status === "bad" ? bad : status === "warn" ? <AlertTriangle size={15} /> :
              status === "pass" ? <Check size={16} strokeWidth={2.5} /> : "−"
            ) : <>{status === "pass" && <Check size={11} strokeWidth={3} />}{label}</>}</small>
          </button>;
        })}
      </div>
      {studentPrint}
    </div>}

    {!loaded || loadFailed ? <LoadState title="봉사활동 대조 자료"
      error={loaded && loadFailed && "저장된 자료는 그대로입니다. 연결을 확인하고 다시 불러오세요."} onRetry={()=>setReload(n=>n+1)}/>
      : shownView === "students" ? <div className="kvc-main">
        <aside className="kvc-side" data-open={showRoster || !picked}>
          {modern && <div className="kvc-roster-title"><strong>{cls ? grade+"학년 "+cls+"반" : grade+"학년"}</strong>
            <span>{shown.length === classStudents.length ? shown.length : shown.length+" / "+classStudents.length}명</span>
            <button type="button" data-kdn-bare aria-haspopup="dialog" disabled={!classStudents.length} onClick={() => setSummary(true)}>학급 요약</button>
            <button type="button" data-kdn-bare className="vd-expand" aria-expanded={showRoster || !picked} disabled={!picked} onClick={()=>setShowRoster(v=>!v)}>
              {showRoster || !picked ? "명단 접기" : "명단 검색"}<ChevronDown size={15}/>
            </button>
          </div>}
          {modern && compared && <div className="kvc-compare-tabs vd-filters" role="group" aria-label="대조 결과">
                  {[["","전체",classStudents.length],["any","불일치",classProblems],["match","일치",classStudents.filter(matches).length]].map(([key,label,total]) =>
                    <button type="button" key={key} data-kdn-bare aria-pressed={issueFilter === key} disabled={!total && key!==""} onClick={() => { setQuery("");setIssueFilter(key);setShowRoster(true); }}>{label} {total || 0}명</button>)}
                </div>}
          <label className="kvc-search"><Search size={14} /><input value={query} onChange={e => setQuery(e.target.value)} placeholder="이름 · 번호" aria-label="학생 찾기" /></label>
          <label className={`kvc-only${issueFilter ? " is-on" : ""}`}><AlertTriangle size={13} /><select value={issueFilter} onChange={e => setIssueFilter(e.target.value)} aria-label="점검 상태 필터">
            <option value="">{desk ? "전체 학생" : "전체 학생 ("+classStudents.length+")"}</option>
            {modern && compared && <option value="match">{desk ? "일치" : "나이스와 일치 학생"} ({classStudents.filter(matches).length})</option>}
            <option value="flag" disabled={!classStudents.some(x => x.flags)}>{desk ? "인식 확인" : "! 인식 확인 줄 있는 학생"} ({classStudents.filter(x => x.flags).length})</option>
            {compared && <option value="any">{desk ? "불일치" : "나이스와 불일치 학생"} ({classProblems})</option>}
            {compared && ISSUE_ORDER.map(k => <option key={k} value={k} disabled={!classIssue(k)}>{ISSUE_LABEL[k]} ({classIssue(k)})</option>)}
          </select></label>
          <div className="kvl-box"><div className="kvl-h"><button type="button" data-kdn-bare aria-pressed={stuOrder === "no"} onClick={() => setStuOrder("no")} title="번호순">번호</button><button type="button" data-kdn-bare aria-pressed={stuOrder === "name"} onClick={() => setStuOrder("name")} title="이름 가나다순">이름</button><span>점검</span>{modern ? <><span className="k-f" title="확인서 누계 시간">확인서</span><span className="k-n" title="나이스 누계 시간">나이스</span></> : <span>시간</span>}</div>
          <ol className="kvl" ref={listRef}>{(!modern && stuOrder === "name" ? shown.slice().sort((a, b) => String(a.name).localeCompare(String(b.name), "ko") || a.no - b.no) : shown).map(s => { const st = s.problems > 0 ? "bad" : s.flags > 0 ? "warn" : s.count ? ((modern ? s.neisHours != null : s.problems === 0) ? "ok" : "none") : "empty";
            const tip = s.problems > 0 ? ISSUE_ORDER.filter(k => s.counts[k]).map(k => `${ISSUE_LABEL[k]} ${s.counts[k]}`).join(" · ") : s.flags > 0 ? `인식 확인 줄 ${s.flags}` : st === "ok" ? "나이스와 같아요" : st === "empty" ? "확인서 기록 없음" : "나이스 엑셀 없음";
            return <li key={s.key}><button type="button" data-kdn-bare aria-current={picked?.key === s.key} onClick={() => {setPickKey(s.key);setShowRoster(false);}} title={`${s.name} · ${tip}`}>
              <span className="no">{s.no}</span><span className="nm">{s.name || "-"}</span>
              <span className={`sd s-${st}`}>{st === "bad" ? <i>불일치 {s.problems}</i> : st === "warn" ? <i>확인 {s.flags}</i> : st === "ok" ? <Check size={13} strokeWidth={2.8} aria-label="일치" /> : st === "empty" ? "–" : ""}</span>
              {modern ? <>
                <span className="hr k-f" title="확인서 누계 시간">{s.count ? s.total : "–"}</span>
                <span className={"hr k-n"+(s.neisHours != null && s.total !== s.neisHours ? " is-diff" : "")} title="나이스 누계 시간">{s.neisHours ?? "–"}</span>
              </> : <span className="hr">{s.total}<small>h</small></span>}
            </button></li>; })}</ol></div>
          {!shown.length && <p className="kvc-note">{desk ? "표시할 학생이 없습니다" : "학생이 없어요."}</p>}
        </aside>
        <section className="kvc-sheet" ref={sheetRef} onKeyDown={event => {
          if (!compareMode || event.key !== "Escape" || event.defaultPrevented || event.target.closest("input,select,textarea,dialog,[role=dialog],[contenteditable]")) return;
          event.preventDefault();
          returnToLedger();
        }}>
          {!desk && ready && <div className="kv-mode-line no-print">
            <div className="kv-modes" role="group" aria-label="학생별 보기">
              <button data-kdn-bare type="button" aria-pressed={!compareMode} onClick={() => { if(compareMode) returnToLedger(); }}><ListChecks size={18} aria-hidden="true"/>학생별 모아보기</button>
              <button data-kdn-bare type="button" aria-pressed={compareMode} disabled={!chosen} onClick={() => { if(!compareMode) openActivity(chosen); }}><Columns2 size={17} aria-hidden="true"/>확인서 대조</button>
            </div>
          </div>}
          {desk && !picked ? query || issueFilter ? <div className="vd-empty">
            <strong>조건에 맞는 학생이 없습니다</strong>
            <button type="button" className="kvc-btn" data-kdn-bare onClick={changeScope}>검색 조건 해제</button>
          </div> : emptyLedger : !picked ? <div className="kvc-empty"><FileText size={20} /><b>{modern && (query || issueFilter) ? "조건에 맞는 학생이 없습니다." : "확인서를 올리면 학생별 누가기록이 여기 나와요."}</b></div> : <>
            <header className="kvc-sheet-h">
              <h3><span className="who">{picked.cls}반 {picked.no}번</span>{pickedCmp?.neisName || picked.name}{!desk && <small>봉사활동 누가기록</small>}</h3>
              <span className="tot" title="기록 줄 수">{desk && "활동 "}{lineItems.length}건</span>
              {desk && !two && picked.count > 0 && <span className="cmp"><span className="k-f">확인서 <b>{picked.total}</b>시간</span></span>}
              {pickedCmp?.noNeis && <span className="kvc-chip" title="이 반의 나이스 엑셀을 올리면 대조해요">나이스 엑셀 없음(이 반)</span>}
              {pickedCmp && !pickedCmp.noNeis && <span className="cmp"><span className="k-f">확인서 <b>{pickedCmp.formTotal}</b>시간</span><span className={`k-n${pickedCmp.formTotal !== pickedCmp.neisTotal ? " is-diff" : ""}`}>나이스 <b>{pickedCmp.neisTotal}</b>시간</span></span>}
              {desk && ready && (chosen || compareMode) && <button type="button" className="kvc-btn vd-mode" data-kdn-bare onClick={compareMode ? returnToLedger : () => openActivity(chosen)}>
                {compareMode ? <><ArrowLeft size={15}/>목록으로</> : <><Columns2 size={15}/>확인서 대조</>}
              </button>}
              {pickedCmp?.notInNeis && <span className="kvc-chip is-bad" title="나이스 엑셀의 이 반에 이 번호 학생이 없어요. 확인서의 학번을 확인해 주세요.">학번 불일치 · 나이스 {picked.cls}반에 {picked.no}번 없음</span>}
              {canEdit && offLines.length > 0 && <button type="button" data-kdn-bare className="kvt-btn sm" onClick={() => adoptRosterNames(offLines.map(f => ({ formId: f.formId, rowIndex: f.rowIndex, name: pickedRoster })))} title={`확인서에 다르게 적힌(읽힌) 이름: ${[...new Set(offLines.map(f => f.name))].join(", ")}`}>이름 불일치 {offLines.length}줄 · 전산 이름으로</button>}
              {pickedCmp?.studentIssues?.includes("name") && <span className="kvc-chip is-bad" title="확인서에 적힌 이름과 나이스 이름이 달라요">이름 불일치 · 확인서 {pickedCmp.formNames.filter(n => n !== pickedCmp.neisName).join(", ")}</span>}
            </header>
            {ready && compareMode ? <section className="kvc-match" aria-label="활동별 확인서 대조">
              <header>
                {(query || !["","match","any"].includes(issueFilter)) && <button type="button" data-kdn-bare className="kvt-btn" onClick={() => { setQuery("");setIssueFilter(""); }}>검색 조건 해제</button>}
                <div className="kvc-compare-picker">
                  <button type="button" data-kdn-bare className="kvt-btn" aria-label="이전 학생" disabled={studentIndex <= 0} onClick={() => setPickKey(shown[studentIndex-1].key)}><ChevronLeft size={15}/></button>
                  <select aria-label="대조할 학생" value={picked?.key || ""} onChange={e => setPickKey(e.target.value)}>{shown.map(s => <option key={s.key} value={s.key}>{s.no}번 {s.name}</option>)}</select>
                  <button type="button" data-kdn-bare className="kvt-btn" aria-label="다음 학생" disabled={studentIndex < 0 || studentIndex === shown.length-1} onClick={() => setPickKey(shown[studentIndex+1].key)}><ChevronRight size={15}/></button>
                </div>
                {!!chosen && <select ref={activitySelect} aria-label="대조할 활동" value={picked.key+"|"+lineKey(chosen)} onChange={e=>setLineChoice(e.target.value)}>
                  {lineItems.map(l => <option key={lineKey(l)} value={picked.key+"|"+lineKey(l)}>{l.issues.length ? "불일치 · " : ""}{shortPeriod((l.form || l.neis).start,(l.form || l.neis).end)} {(l.form || l.neis).content || "활동명 없음"}</option>)}
                </select>}
              </header>
              {compareDetail(chosen)}
              <footer className="kv-end no-print">
                <button type="button" data-kdn-bare className="kv-ledger-back" onClick={returnToLedger}><ArrowLeft size={16}/>학생별 모아보기로 돌아가기</button>
                {chosen && <span>{lineItems.indexOf(chosen)+1} / {lineItems.length}건</span>}
              </footer>
            </section> : <>
            {desk && !lineItems.length && emptyLedger}
            {(!desk || lineItems.length > 0) && <>
            {modern && <CompactLedger desk={desk} lines={lineItems} selected={selectedLine} compared={two} onOpen={openActivity}/>}
            <div className="kvt-wrap"><table className={`kvt kvs-t${two ? " is-two" : ""}`}>
              <colgroup><col className="c-d" /><col className="c-d" /></colgroup>
              <colgroup>{hasArea && <col className="c-a" />}<col /></colgroup>
              <colgroup><col className="c-h" />{two && <col className="c-h" />}</colgroup>
              <colgroup><col className="c-h" />{two && <col className="c-h" />}</colgroup>
              <colgroup><col className="c-s" />{modern && <col className="c-view"/>}</colgroup>
              <thead>
                <tr>
                  {desk ? <th scope="colgroup" colSpan={2}>활동 기간</th> : <><th rowSpan={headerRows}>시작일자</th><th rowSpan={headerRows}>종료일자</th></>}
                  {hasArea && <th rowSpan={headerRows}>영역구분</th>}<th rowSpan={headerRows}>봉사활동 내용</th>
                  {two ? <><th scope="colgroup" colSpan={2}>시간</th><th scope="colgroup" colSpan={2}>누계</th></> :
                    <><th rowSpan={headerRows}>시간</th><th rowSpan={headerRows}>누계</th></>}
                  <th rowSpan={headerRows}>점검</th>{modern && <th rowSpan={headerRows}>상세</th>}
                </tr>
                {headerRows === 2 && <tr className="sub">
                  {desk && <DateHeaders/>}
                  {two && <><th className="k-f">확인서</th><th className="k-n">나이스</th><th className="k-f">확인서</th><th className="k-n">나이스</th></>}
                </tr>}
              </thead>
              <tbody>{lineItems.map((line, i, all) => {
                const src = line.form || line.neis; const f = line.form; const n = line.neis;
                const has = k => !!(f && n && line.issues.includes(k));
                const flag = f?.flags?.length > 0;
                const neisKs = compared && line.status && line.status !== "ok" ? ISSUE_ORDER.filter(k => line.issues.includes(k) && !(flag && (k === "id" || k === "name"))) : [];
                const off = nameOff(f);
                const problem = flag || neisKs.length > 0 || off;
                const key = f ? `${f.formId}|${f.rowIndex}` : `${picked.key}|n${i}`;
                const open = !!origToggle[key];
                const acc = all.slice(0, i + 1).reduce((sum, l) => sum + (l.form ? Number(l.form.hours) || 0 : 0), 0);
                const accN = all.slice(0, i + 1).reduce((sum, l) => sum + (l.neis ? Number(l.neis.hours) || 0 : 0), 0);
                const nv = k => { if (!has(k)) return null; const v = k === "start" || k === "end" ? neisDot(n[k]) : n[k]; return v ? <span className="nv-v"><em>나이스</em>{v}</span> : <span className="nv-v is-blank" title="나이스 엑셀의 이 칸이 비어 있어요"><em>나이스</em><b>안 적힘</b></span>; };
                const nvRow = !!n && ["start", "end", "area", "content"].some(has);
                // 나이스 줄이 있으면 같은 값(다르지 않은 칸)은 두 줄을 하나로 합쳐 보여 줘요
                const rs = k => nvRow && !has(k) ? 2 : undefined;
                const RS = nvRow ? 2 : undefined;
                const tone = neisKs.some(k => k !== "extra") ? "bad" : neisKs.includes("extra") || line.status === "extra" ? "info" : flag || off ? "warn" : "ok";
                const label = !f && n ? (related.get(line)?.length ? "후보 "+related.get(line).length+"장" : "미연결") :
                  neisKs.length ? ISSUE_LABEL[neisKs[0]] : flag ? "읽기 확인" : off ? "이름 불일치" : line.spellingAccepted ? "표기 인정" : "";
                const toggle = () => setOrigToggle(t => ({ ...t, [key]: !open }));
                const canOpen = !!(f || n);
                return <React.Fragment key={i}>
                  <tr className={`kvt-row is-${problem ? tone : line.status === "extra" ? "info" : "plain"}${open ? " is-open" : ""}`}>
                    <LedgerDateCells line={line} desk={desk} rows={RS}/>
                    {hasArea && <td rowSpan={rs("area")} className={`a${has("area") ? " is-diff" : ""}`}>{src.area || "–"}</td>}
                    <td rowSpan={rs("content")} className={`c${has("content") ? " is-diff" : ""}`}>{src.content || <span className="mu">활동명을 읽지 못했어요</span>}</td>
                    {two ? <>
                      <td rowSpan={RS} className={`n k-f${has("hours") ? " is-diff" : ""}`}>{f ? f.hours : <span className="mu">–</span>}</td>
                      <td rowSpan={RS} className={`n k-n${has("hours") ? " is-diff" : ""}`}>{n ? n.hours : <span className="mu">–</span>}</td>
                      <td rowSpan={RS} className="n acc k-f">{f ? acc : ""}</td>
                      <td rowSpan={RS} className="n acc k-n">{n ? accN : ""}</td>
                    </> : <>
                      <td rowSpan={RS} className="n">{f ? f.hours : <span className="mu">{n?.hours}</span>}</td>
                      <td rowSpan={RS} className="n acc">{f ? acc : ""}</td>
                    </>}
                    <td rowSpan={RS} className="s">{label
                      ? (canOpen ? <button type="button" data-kdn-bare className={`kvt-st t-${tone} is-btn`} aria-expanded={open} onClick={toggle}>{label}<ChevronRight size={14} aria-hidden="true" /></button> : <span className={`kvt-st t-${tone}`}>{label}</span>)
                      : compared && line.status === "ok" ? (canOpen ? <button type="button" data-kdn-bare className="kvt-ok" aria-expanded={open} onClick={toggle} aria-label="일치 · 확인서 사진 보기" title="일치 · 누르면 확인서 사진"><Check size={16} strokeWidth={2.8} /></button> : <Check size={16} strokeWidth={2.8} className="kvt-okc" aria-label="일치" />)  : f ? <button type="button" data-kdn-bare className={`kvt-st ${f.checked ? "t-ok" : "t-mute"} is-btn`} aria-expanded={open} onClick={toggle} title="확인서 펼쳐 보기">{f.checked ? <><Check size={12} strokeWidth={2.8} /> 맞음 확인</> : "보기"}<ChevronRight size={14} aria-hidden="true" /></button>: null}</td>
                    {modern && <td rowSpan={RS}><button type="button" className="kvc-open" data-kdn-bare data-current={line === selectedLine} onClick={() => openActivity(line)} aria-label={`${i+1}번째 활동 대조 · ${src.content || "활동명 없음"}`}>대조<ChevronRight size={13}/></button></td>}
                  </tr>
                  {nvRow && <tr className={`kvt-nv${open ? " is-open" : ""}`}>{has("start") && <td className="d c1">{nv("start")}</td>}{has("end") && <td className="d">{nv("end")}</td>}{has("area") && <td className="a">{nv("area")}</td>}{has("content") && <td className="c">{nv("content")}</td>}</tr>}
                  {open && !f && <tr className="kvt-detail"><td colSpan={ledgerColumns}>{compareDetail(line)}</td></tr>}
                  {open && f && <tr className="kvt-detail"><td colSpan={ledgerColumns}><LineDetail year={year} line={line} f={f} n={n} spelling={spellingControls(line)} src={(() => { const fm = doc.forms.find(x => x.id === f.formId); return fm ? pdfSource(fm,doc.pdfs,f.rowIndex) : null; })()} flag={flag} neisKs={neisKs} canEdit={canEdit} onAdopt={k => adoptNeis(line, k)} onHours={v => setHours(f.formId, f.rowIndex, v)} onChecked={() => setChecked(f.formId, f.rowIndex)} onUnchecked={() => setChecked(f.formId, f.rowIndex, false)} onEdit={() => editForm(f.formId)} onMemo={neisKs.length ? () => memoFromLine(line, `${picked.grade}-${picked.cls}-${picked.no} ${pickedCmp?.neisName || picked.name}`, pickedCmp?.neisName) : null} rosterNm={pickedRoster} onRosterName={() => adoptRosterNames([{ formId: f.formId, rowIndex: f.rowIndex, name: pickedRoster }])} /></td></tr>}
                </React.Fragment>; })}
                {!(pickedCmp ? pickedCmp.lines.length : pickedLedger?.items.length) && <tr><td colSpan={ledgerColumns} className="none">기록이 없어요.</td></tr>}
              </tbody>
            </table></div>
            </>}
            </>}
          </>}
        </section>
      </div>
      : <FormsView unsavedForm={unsavedForm} compared={compared} rosterName={rosterName} mode={shownView} todo={todo} done={done} onReread={rereadStored} onRereadOne={p => rereadStored([p])} onFixFile={it => { fixTargetRef.current = it; fixRef.current?.click(); }} by={by} onRemoveFile={removeFile} onRemoveNeis={removeNeisClass} onCompare={it=>{setGrade(String(it.grade));goClass(it.cls);setCompareMode(true);setView("students");}} onUploadNeis={() => neisRef.current?.click()} year={year} doc={doc} pending={pending} progress={progress} pct={pct} failed={failed} busy={busy} canEdit={canEdit}
        onAddBlank={src => setPending(cur => [{ id: `manual-${Date.now().toString(36)}`, file: src?.file || "", page: src?.page || 0, preview: src?.thumb || "", content: "", start: "", end: "", place: "광덕고등학교", areaMode: "auto", rows: Array.from({ length: 5 }, () => ({ grade: Number(grade) || null, cls: null, no: null, name: "", hours: null, struck: false, warn: [] })) }, ...cur])}
        focusId={focusForm} onOpenForm={editForm} reviewFocus={reviewFocus} reviewPosition={reviewPosition} onReview={reviewForm} onMemoRows={memoRows} onStop={() => abortRef.current?.abort()} onSave={savePending} onDiscard={() => setPending([])} onPatch={patchForm} onRemove={removeForm} onUpload={() => fileRef.current?.click()} />}
  </div></ImageRevision.Provider></PdfContext.Provider>;
}

// 인식 확인 줄: 애매하게 읽었거나 명단대로 고친 줄(확인함 전) · 자동 제외: 빗금·0시간·여백으로 뺀 줄(맞는지 확인 전)
const needsCheck = row => !row.struck && !row.checked && !isFillerName(row.name) && !!(row.recheck || row.rosterPending || row.suggestions?.length || row.warn?.length || row.fixed || row.movedFrom || row.readName || row.moved);
const autoOut = row => row.struck && (row.recheck || row.autoStruck) && !row.checked && !isFillerName(row.name);
function FormsView({ unsavedForm, compared, onFixFile, reviewFocus, reviewPosition, onReview, onMemoRows, rosterName = () => "", mode: shownMode, by = "", todo, done = [], onReread, onRereadOne, onRemoveFile, onRemoveNeis, onCompare, onUploadNeis, year, doc, pending, progress, pct, failed, busy, canEdit, onStop, onSave, onDiscard, onPatch, onRemove, onUpload, onAddBlank, focusId = "", onOpenForm }) {
  const dateCount = pending.filter(f => periodWarning(f)).length;
  const warnCount = pending.reduce((n, f) => n + f.rows.filter(r => needsCheck(r) || autoOut(r)).length, 0);
  return <div className="kvc-forms">
    {progress && <div className="kvc-progress" role="status">
      <Loader2 size={16} className="spin" />
      <div className="t"><b>확인서 읽는 중 {progress.done}/{progress.total || "?"}장</b><small>{progress.file ? `${progress.file} · ${progress.page}쪽` : "글자 읽기 도구 준비 중(처음 한 번 몇 초 걸려요)"}</small></div>
      <div className="bar"><i style={{ width: `${pct}%` }} /></div>
      <button type="button" data-kdn-bare className="kvc-btn" onClick={onStop}>멈추기</button>
    </div>}
    {pending.length > 0 && <div className="kvc-review-h">
      <b>방금 읽은 확인서 {pending.length}장</b>
      {warnCount > 0 ? <span className="kvc-chip is-warn">확인할 줄 {warnCount}개</span> : !dateCount && <span className="kvc-chip is-ok">확인 대기 없음</span>}
      {dateCount > 0 && <span className="kvc-chip is-warn">활동 기간 확인 {dateCount}장</span>}
      <span className="sp" />
      <button type="button" data-kdn-bare className="kvc-btn" disabled={busy} onClick={onDiscard}>버리기</button>
      <button type="button" data-kdn-bare className="kvc-btn is-main" disabled={busy} onClick={onSave}><Check size={15} /> 검토 끝, 저장</button>
    </div>}
    {failed.length > 0 && shownMode === "todo" && <FailedPages failed={failed} canEdit={canEdit} onAddBlank={onAddBlank} />}
    {shownMode === "todo" && <ReviewBoard key={reviewFocus.n} year={year} items={todo} done={done} forms={doc.forms} canEdit={canEdit} onPatch={onPatch} rosterName={rosterName} onOpenForm={onOpenForm} focus={reviewFocus} position={reviewPosition} onMemoRows={onMemoRows}
      busy={busy} failed={failed.length} pending={pending.length} />}
    {!busy && canEdit && shownMode !== "neis" && ((doc.pdfs || []).length > 0 || doc.forms.some(f => !f.hasImg)) && <div className="kvr-reread">
      <div><b>{(doc.pdfs || []).length ? `저장된 확인서 PDF ${(doc.pdfs || []).length}개` : "확인서 PDF 원본이 아직 저장되지 않았어요"}</b>
        <small>{(doc.pdfs || []).length ? "이미 확인한 줄도 다시 읽습니다. 원본과 비교해 선택한 줄만 다시 확인합니다." : `사진이 없는 확인서 ${doc.forms.filter(f => !f.hasImg).length}장 · 같은 PDF를 한 번 올리면 원본이 저장되고 사진·다시 읽기가 돼요. 고친 내용은 그대로예요.`}</small></div>
      {(doc.pdfs || []).length ? <button type="button" data-kdn-bare className="kvt-btn" onClick={onReread}>저장된 PDF로 다시 읽기</button> : <button type="button" data-kdn-bare className="kvt-btn" onClick={onUpload}>PDF 올리기</button>}
    </div>}
    {shownMode === "neis" && <NeisFiles onCompare={onCompare} neis={doc.neis} canEdit={canEdit} onRemove={onRemoveNeis} onUpload={onUploadNeis} />}
    {shownMode === "files" && <SavedFiles blank={!pending.length && !doc.forms.length && !busy} doc={doc} pending={pending} canEdit={canEdit} busy={busy} onRereadOne={onRereadOne} onRemoveFile={onRemoveFile} onFixFile={onFixFile} />}
    {shownMode === "all" && <FormList dirtyRef={unsavedForm} compared={compared} onReview={onReview} rosterName={rosterName} year={year} doc={doc} pending={pending} failed={failed} by={by} canEdit={canEdit} focusId={focusId} onPatch={onPatch} onRemove={onRemove} onAddBlank={onAddBlank} />}
    {!pending.length && !doc.forms.length && !busy && shownMode !== "neis" && !(shownMode === "todo" && failed.length) && <StartPanel icon={FileText} tone="green" headline="올린 확인서가 없어요" text="봉사활동 실시 확인서 PDF의 원본과 읽은 내용, 명단·머리글 그림을 저장해요.">
      {canEdit && <button type="button" data-kdn-bare className="go" onClick={onUpload}><Upload size={16} aria-hidden="true" />확인서 올리기</button>}
    </StartPanel>}
  </div>;
}


// 수정사항 모아 인쇄: 확인한 줄(고친 값·처리·확인한 사람)과 오류 메모를 확인서마다 원본 쪽 그림과 함께. 새 창에서 인쇄 · PDF로 저장
const esc = v => String(v ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const doneLabel = r => r.struck ? (r.autoStruck === "제외" ? "제외함" : r.autoStruck === "0시간" ? "0시간으로 뺌" : r.autoStruck === "여백" ? "이하 여백 · 제외 확인" : "빗금 · 제외 맞음") : "인식값 확인";
const PRINT_BASE = `*{box-sizing:border-box}body{margin:0;padding:16px;font:13px/1.5 "Pretendard","Noto Sans KR",sans-serif;color:#17181d;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.top{display:flex;align-items:baseline;gap:12px;padding:0 0 8px;border-bottom:2px solid #17181d;margin-bottom:10px}.top h1{margin:0;font-size:18px}.top span{color:#5b606b}
.bar{display:flex;gap:8px;padding:10px 0}.bar button{font:inherit;font-weight:700;padding:6px 14px;border:1px solid #c9c6bf;border-radius:8px;background:#fff;cursor:pointer}
table{width:100%;border-collapse:collapse;font-variant-numeric:tabular-nums}th,td{border:1px solid #d9d6cf;padding:4px 6px;text-align:center;vertical-align:middle}
@media print{.bar{display:none}body{padding:0}}`;
const openPrintWindow = (title, wait = "불러오는 중…") => {
  const win = window.open("", "_blank");
  if (!win) { window.alert("새 창이 막혀 있어요. 브라우저에서 팝업을 허용한 뒤 다시 눌러 주세요."); return null; }
  win.document.write(`<!doctype html><meta charset='utf-8'><title>${esc(title)}</title><p style='font:16px sans-serif;padding:24px'>${esc(wait)}</p>`);
  return win;
};
const fillPrintWindow = async (win, title, sub, css, body) => {
  win.document.open(); win.document.write(`<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>${esc(title)}</title><style>${PRINT_BASE}${css}</style></head><body><div class="top"><h1>${esc(title)}</h1><span>${esc(sub)}</span></div><div class="bar"><button onclick="print()">인쇄·PDF</button></div>${body}</body></html>`); win.document.close();
  await Promise.all([...win.document.images].map(im => im.complete ? null : new Promise(res => { im.onload = im.onerror = res; })));
  win.focus(); win.print();
};
// 결과 PDF: 반마다 한 장, 학생마다 한 덩어리(머리 줄 + 활동 줄). 나이스 값은 다를 때만 그 칸 아래에 따로
function printResult(title, rows, compared) {
  const win = openPrintWindow(title); if (!win) return;
  const byCls = new Map(); rows.forEach(r => { const k = `${r[0]}-${r[1]}`; if (!byCls.has(k)) byCls.set(k, []); byCls.get(k).push(r); });
  const isBad = r => compared && r[15] && r[15] !== "일치" && r[15] !== UNREGISTERED;
  const wrapArea = v => esc(v).replace(/·/g, "·<wbr>");
  const diff = (r, k) => isBad(r) && String(r[15]).includes(ISSUE_LABEL[k]);
  // 시작일과 종료일을 구분하는 학년 출력표에서는 대조에 필요한 종료일만 남긴다.
  const endCell = (r, start, end) => start === end && !diff(r, "end") ? "" : end;
  const cellOf = (r, fv, nv, k, fmt = esc) => {
    const f = r[4] || r[9] !== "" ? fv : "", hasF = !!(r[4] || r[9] !== "");
    const top = hasF ? (f ? fmt(f) : "") : `<span class="mu">${nv ? fmt(nv) : ""}</span>`;
    if (!compared || !hasF || !diff(r, k)) return top;
    return `${top}<span class="nv"><em>나이스</em>${nv ? fmt(nv) : "<b>안 적힘</b>"}</span>`;
  };
  const sections = [...byCls].sort((a, b) => Number(a[1][0][1]) - Number(b[1][0][1])).map(([, list]) => {
    const studs = []; list.forEach(r => { const last = studs[studs.length - 1]; if (last && last.no === r[2]) last.rows.push(r); else studs.push({ no: r[2], name: r[3], rows: [r] }); });
    const badLines = list.filter(isBad).length, badStuds = studs.filter(st => st.rows.some(isBad)).length;
    // 일부 반만 올린 학년에서는 나이스 미등록을 0시간이나 일치로 판정하지 않는다.
    const paired = compared && list[0][15] !== UNREGISTERED;
    const cols = paired ? 7 : 5;
    const blocks = studs.map(st => {
      const nb = st.rows.filter(isBad).length;
      const sf = st.rows.reduce((n, r) => n + (Number(r[9]) || 0), 0), sn = st.rows.reduce((n, r) => n + (Number(r[14]) || 0), 0);
      const head = `<tr class="sh${nb ? " is-bad" : ""}"><th colspan="${cols}"><span class="who"><b>${esc(st.no)}번</b> ${esc(st.name)}</span><span class="sum">확인서 <b>${sf}시간</b>${paired ? ` · 나이스 <b>${sn}시간</b>` : ""}</span>${paired ? `<span class="chip ${nb ? "bad" : "ok"}">${nb ? `불일치 ${nb}줄` : "모두 일치"}</span>` : ""}</th></tr>`;
      const body = st.rows.map(r => `<tr class="${isBad(r) ? "bad" : ""}"><td class="d">${cellOf(r, r[5], r[10], "start")}</td><td class="d">${cellOf(r, endCell(r, r[5], r[6]), endCell(r, r[10], r[11]), "end")}</td><td class="a">${cellOf(r, r[7], r[12], "area", wrapArea)}</td><td class="c">${cellOf(r, r[8], r[13], "content")}</td><td class="h">${r[9] === "" ? "<span class=\"mu\">–</span>" : esc(r[9])}</td>${paired ? `<td class="h n">${r[14] === "" ? "<span class=\"mu\">–</span>" : esc(r[14])}</td><td class="st">${isBad(r) ? esc(r[15]).replace(/, /g, "<br>") : "일치"}</td>` : ""}</tr>`).join("");
      return `<tbody class="stu">${head}${body}</tbody>`;
    }).join("");
    return `<section><h2>${list[0][0]}학년 ${list[0][1]}반<span class="m">${studs.length}명</span>${paired ? `<span class="m ${badStuds ? "bad" : "ok"}">${badStuds ? `불일치 학생 ${badStuds}명 · ${badLines}줄` : "모두 일치"}</span>` : `<span class="m">${UNREGISTERED}</span>`}</h2><table><colgroup><col style="width:11%"><col style="width:11%"><col style="width:10%"><col>${paired ? `<col style="width:6.5%"><col style="width:6.5%"><col style="width:13%">` : `<col style="width:8%">`}</colgroup><thead><tr class="section-name"><th colspan="${cols}">${esc(list[0][0])}학년 ${esc(list[0][1])}반 · ${paired ? "확인서와 나이스 대조" : UNREGISTERED}</th></tr><tr><th>시작일</th><th>종료일</th><th>영역</th><th>봉사활동 내용</th>${paired ? `<th class="kf">확인서<br>시간</th><th class="kn">나이스<br>시간</th><th>점검</th>` : `<th>시간</th>`}</tr></thead>${blocks}</table></section>`;
  }).join("");
  const css = `@page{size:A4 landscape;margin:9mm}section{break-after:page}section:last-child{break-after:auto}
h2{display:flex;align-items:baseline;gap:10px;margin:4px 0 10px;font-size:20px;font-weight:800}h2 .m{padding:2px 10px;border:1px solid #d9d6cf;border-radius:7px;font-size:13px;font-weight:700;color:#3d4250}h2 .m.bad{border-color:#f0b4ad;background:#fff4f2;color:#b42318}h2 .m.ok{border-color:#a9dcc0;background:#f1faf4;color:#0f6b41}
table{table-layout:fixed}th,td{word-break:keep-all;overflow-wrap:break-word;line-height:1.45}
thead .section-name th{text-align:left;background:#e7f2ef;color:#154b42}thead th{padding:7px 6px;background:#f3f2ef;font-size:12.5px;color:#3d4250}thead th.kf{background:#e8f0fd;color:#1f4f99}thead th.kn{background:#e6f4f1;color:#0f5f58}
tbody.stu{break-inside:avoid}tbody.stu tr.sh th{padding:7px 10px;border-top:2px solid #17181d;background:#f7f6f3;text-align:left;font-size:13px;font-weight:600;color:#3d4250}
tr.sh .who{font-size:15px;color:#17181d;margin-right:14px}tr.sh .who b{font-weight:800}tr.sh .sum b{color:#17181d;font-variant-numeric:tabular-nums}tr.sh .chip{float:right;padding:1px 10px;border-radius:99px;font-size:12.5px;font-weight:800}tr.sh .chip.ok{background:#e3f5ea;color:#0f6b41}tr.sh .chip.bad{background:#fde3df;color:#b42318}
tr.sh.is-bad th{background:#fff4f2}
td{padding:4px 6px;font-size:12.5px}td.d{white-space:nowrap;font-variant-numeric:tabular-nums}td.c{text-align:left}td.h{font-weight:800;font-size:13px}td.h.n{color:#0f5f58}
td.st{font-size:12px;color:#0f6b41;font-weight:700}tr.bad td.st{color:#b42318;font-weight:800}tr.bad td{background:#fff7f6}
td .nv{display:block;margin-top:4px;padding-top:3px;border-top:1px dashed #a9d3d6;color:#0b5f66;font-weight:700}td .nv em{font-style:normal;margin-right:4px;padding:0 5px;border-radius:4px;background:#dff1f2;font-size:11px}td .nv b{padding:0 6px;border:1px dashed #d97706;border-radius:4px;color:#a15c07;background:#fff7e6}
.mu{color:#8a8f99}`;
  fillPrintWindow(win, title, new Date().toLocaleDateString("ko-KR"), css, sections);
}
// 학급담임용: 한 반 학생이 들어 있는 확인서를 모두 모아 원본 쪽째로 인쇄 · PDF 저장
async function printClassForms({ year, forms, pdfs = [], grade, cls }) {
  const g = Number(grade), c = Number(cls);
  const mine = f => (f.rows || []).filter(r => !r.struck && !isFillerName(r.name) && Number(r.grade) === g && Number(r.cls) === c).sort((a, b) => (a.no || 0) - (b.no || 0));
  const list = (forms || []).filter(f => mine(f).length).sort(ORDER.date);
  const title = `${g}학년 ${c}반 봉사활동 확인서`;
  const win = openPrintWindow(title, "확인서 원본을 불러오는 중…"); if (!win) return;
  const keyOf = f => pdfSource(f,pdfs).pdfKey;
  const pages = {};
  try {
    const byPdf = new Map(); list.forEach(f => { const k = keyOf(f); if (k && f.page) { if (!byPdf.has(k)) byPdf.set(k, []); byPdf.get(k).push(f.page); } });
    const { renderPdfPages } = await import("./volunteerScan.js");
    for (const [key, ps] of byPdf) { try { const blob = await readVolunteerPdf(key); const got = await renderPdfPages(blob, [...new Set(ps)]); Object.entries(got).forEach(([n, url]) => { pages[`${key}#${n}`] = url; }); } catch { /* 원본이 없으면 머리 그림으로 */ } }
  } catch { /* 그림 없이도 인쇄 */ }
  const today = new Date().toLocaleDateString("ko-KR");
  const total = list.reduce((n, f) => n + mine(f).reduce((m, r) => m + (Number(r.hours) || 0), 0), 0);
  const sections = [];
  for (const [i, f] of list.entries()) {
    const imgs = await loadImgs(year, f.id).catch(() => null);
    const full = pages[`${keyOf(f)}#${Number(f.page)}`];
    const orig = full ? `<img class="pg" src="${full}" alt="확인서 원본">` : imgs?.preview ? `<img class="pg head" src="${imgs.preview}" alt="확인서 머리 부분"><p class="note">원본 PDF가 저장되지 않아 머리 부분만 보여요.</p>` : `<p class="note">원본 그림이 없어요.</p>`;
    const rows = mine(f);
    sections.push(`<section class="one"><header><span class="no">${i + 1} / ${list.length}</span><h2>${esc(f.content || "활동명을 읽지 못했어요")}</h2><p>${esc(volunteerPeriod(f.start, f.end))}${f.place ? ` · ${esc(f.place)}` : ""}</p></header>`
      + `<table class="meta"><tr><th>PDF 파일</th><td class="fn">${esc(f.file || "파일 이름 없음")}</td><th>쪽</th><td class="pgno">${f.page ? `${f.page}쪽` : "-"}</td></tr><tr><th>우리 반</th><td colspan="3" class="st">${rows.map(r => `<span>${r.no ?? "?"}번 ${esc(r.name)} <b>${r.hours ?? "-"}시간</b></span>`).join("")}</td></tr></table>`
      + `<div class="photo">${orig}</div></section>`);
  }
  const trs = list.map((f, i) => `<tr><td class="n">${i + 1}</td><td class="t"><b>${esc(f.content || "활동명 없음")}</b></td><td>${esc(shortPeriod(f.start, f.end))}</td><td class="n">${mine(f).length}명</td><td class="t fl">${esc((f.file || "").replace(/\.pdf$/i, ""))}${f.page ? ` · ${f.page}쪽` : ""}</td></tr>`).join("");
  sections.unshift(`<section class="sum"><div class="cover"><p class="k">${esc(String(year || ""))}학년도 봉사활동</p><h2>${g}학년 ${c}반 확인서</h2><div class="nums"><span>확인서 <b>${list.length}장</b></span><span>학생 시간 합계 <b>${total}시간</b></span><span>${esc(today)}</span></div></div><table class="sumt"><colgroup><col style="width:8%"><col><col style="width:17%"><col style="width:11%"><col style="width:30%"></colgroup><thead><tr><th>번호</th><th>활동명</th><th>기간</th><th>우리 반</th><th>PDF 파일 · 쪽</th></tr></thead><tbody>${trs}</tbody></table></section>`);
  const css = `@page{size:A4 portrait;margin:10mm}*{box-sizing:border-box}body{margin:0;padding:16px;font:13.5px/1.5 "Pretendard","Noto Sans KR",sans-serif;color:#17181d;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.top{display:flex;align-items:baseline;gap:12px;padding:0 0 8px;border-bottom:2px solid #17181d;margin-bottom:10px}.top h1{margin:0;font-size:18px}.top span{color:#5b606b}
.bar{display:flex;gap:8px;padding:10px 0}.bar button{font:inherit;font-weight:700;padding:6px 14px;border:1px solid #c9c6bf;border-radius:8px;background:#fff;cursor:pointer}
section{break-after:page;page-break-after:always}section:last-child{break-after:auto}@media screen{body{background:#e9e7e2}section{max-width:860px;margin:0 auto 28px;padding:22px 24px;background:#fff;border:1px solid #d0cdc6;border-radius:4px;box-shadow:0 2px 10px rgba(0,0,0,.08)}}
table{width:100%;border-collapse:collapse;font-variant-numeric:tabular-nums}th,td{border:1px solid #d9d6cf;padding:6px 8px;text-align:center;vertical-align:middle}thead th{background:#fbeee6;color:#9a3412;font-size:13px}
.cover{margin:0 0 18px;padding:18px 0 16px;border-bottom:3px solid #17181d}.cover .k{margin:0 0 4px;font-size:14px;font-weight:700;color:#c2410c}.cover h2{margin:0 0 12px;font-size:30px;font-weight:800}
.cover .nums{display:flex;gap:10px;flex-wrap:wrap}.cover .nums span{padding:5px 14px;border:1px solid #d9d6cf;border-radius:8px;font-size:14px;color:#3d4250;font-variant-numeric:tabular-nums}.cover .nums b{margin-left:2px;font-size:18px;color:#17181d}
.sumt{table-layout:fixed;font-size:13.5px}.sumt td{padding:9px 8px;word-break:keep-all;overflow-wrap:anywhere}.sumt td.t{text-align:left}.sumt td.n{font-weight:700}.sumt td.fl{font-size:12.5px;color:#3d4250}.sumt tbody tr:nth-child(even) td{background:#faf9f6}
section.one header{margin-bottom:10px;padding-bottom:10px;border-bottom:3px solid #17181d}
section.one .no{display:inline-block;margin-bottom:6px;padding:2px 10px;border-radius:6px;background:#17181d;color:#fff;font-size:14px;font-weight:800;font-variant-numeric:tabular-nums}section.one h2{margin:0 0 2px;font-size:24px;font-weight:800;line-height:1.3}section.one header p{margin:0;color:#5b606b;font-size:14px;font-variant-numeric:tabular-nums}
table.meta{margin:0 0 10px;font-size:14px}table.meta th{width:86px;background:#f3f1ec;color:#3d4250;font-size:13px}table.meta td.fn{text-align:left;font-weight:700;word-break:break-all}table.meta td.pgno{width:70px;font-weight:800}
table.meta td.st{text-align:left;line-height:1.9}table.meta td.st span{display:inline-block;margin:0 14px 0 0;white-space:nowrap}table.meta td.st b{color:#c2410c;font-weight:700}
.photo{text-align:center}.photo .pg{width:auto;max-width:100%;max-height:205mm;border:1px solid #d9d6cf}.photo .pg.head{max-height:none;width:100%}.note{color:#8a8f99;font-size:12px;margin:4px 0}
@media print{
  .bar{display:none}body{padding:0}
  section.one{display:grid;grid-template-rows:auto auto minmax(0,1fr);height:274mm}
  section.one .photo{min-height:0;position:relative}
  section.one .photo .pg:not(.head){position:absolute;inset:0;width:100%;height:100%;max-height:none;object-fit:contain;border:0}
  section.one .photo .pg.head{max-height:90%;object-fit:contain}
}`;
  const html = `<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>${esc(title)} ${esc(today)}</title><style>${css}</style></head><body><div class="top"><h1>${esc(title)}</h1><span>${list.length}장 · ${esc(today)}</span></div><div class="bar"><button onclick="print()">인쇄·PDF</button></div>${list.length ? sections.join("") : "<p>이 반 학생이 들어 있는 확인서가 없어요.</p>"}</body></html>`;
  win.document.open(); win.document.write(html); win.document.close();
  const imgsIn = [...win.document.images];
  await Promise.all(imgsIn.map(im => im.complete ? null : new Promise(res => { im.onload = im.onerror = res; })));
  win.focus(); if (list.length) win.print();
}

async function printCorrections({ year, forms, done, title = "봉사 확인서 수정사항", summary = false }) {
  const PORTRAIT = summary;
  const win = openPrintWindow(title, "확인서 원본을 불러오는 중…"); if (!win) return;
  const rowsBy = new Map(); done.filter(it => !it.isPending).forEach(it => { if (!rowsBy.has(it.form.id)) rowsBy.set(it.form.id, []); rowsBy.get(it.form.id).push(it); });
  const list = forms.filter(f => rowsBy.has(f.id) || hasMemo(f)).sort(ORDER.date);
  const pages = {};
  try {
    const byPdf = new Map(); list.forEach(f => { if (f.pdfKey && f.page) { if (!byPdf.has(f.pdfKey)) byPdf.set(f.pdfKey, []); byPdf.get(f.pdfKey).push(f.page); } });
    const { renderPdfPages } = await import("./volunteerScan.js");
    for (const [key, ps] of byPdf) { try { const blob = await readVolunteerPdf(key); const got = await renderPdfPages(blob, ps); Object.entries(got).forEach(([n, url]) => { pages[`${key}#${n}`] = url; }); } catch { /* 원본이 없으면 머리 그림으로 */ } }
  } catch { /* 그림 없이도 인쇄 */ }
  const sections = [];
  for (const f of list) {
    const imgs = await loadImgs(year, f.id).catch(() => null);
    const full = f.pdfKey && pages[`${f.pdfKey}#${Number(f.page)}`];
    const orig = full ? `<img class="pg" src="${full}" alt="확인서 원본">` : imgs?.preview ? `<img class="pg head" src="${imgs.preview}" alt="확인서 머리 부분"><p class="note">원본 PDF가 저장되지 않아 머리 부분만 보여요.</p>` : `<p class="note">원본 그림이 없어요.</p>`;
    const memo = hasMemo(f) ? `<div class="memo${f.issue.done ? " done" : ""}"><b>확인서 오류 메모${f.issue.done ? " · 조치 완료" : ""}</b>${(f.issue.tags || []).length ? `<p class="tags">${f.issue.tags.map(t => `<i>${esc(t)}</i>`).join("")}</p>` : ""}${f.issue.text ? `<p>${esc(f.issue.text)}</p>` : ""}</div>` : "";
    const items = (rowsBy.get(f.id) || []).sort((a, b) => a.i - b.i);
    const hasShot = items.some(it => imgs?.rows?.[it.i]);
    const body = items.map(({ row: r, i }) => {
      const shot = hasShot ? `<td class="img">${imgs?.rows?.[i] ? `<img src="${imgs.rows[i]}" alt="">` : ""}</td>` : "";
      const fixes = [r.readName && `이름 ${esc(r.readName)} → ${esc(r.name)}`, (r.movedFrom || r.moved) && `학번 확인서 ${esc(r.movedFrom || r.moved)} → ${r.grade}-${r.cls}-${r.no}`].filter(Boolean).join("<br>") || "-";
      return `<tr>${shot}<td>${r.grade ?? ""}-${r.cls ?? ""}-${r.no ?? ""}</td><td><b>${esc(r.name)}</b></td><td>${r.hours ?? ""}</td><td class="fx">${fixes}</td><td class="${r.struck ? "out" : "ok"}">${doneLabel(r)}</td><td class="st">${esc(stampOf(r))}</td></tr>`;
    }).join("");
    const table = items.length ? `<table><thead><tr>${hasShot ? "<th>원본 줄</th>" : ""}<th>학번</th><th>이름</th><th>시간</th><th>고친 점</th><th>처리</th><th>확인</th></tr></thead><tbody>${body}</tbody></table>` : "";
    if (summary) { // 담당 선생님께 넘기는 쪽: 맨 위에 잘못된 부분(메모), 그 아래 확인서 사진을 크게
      const head = `<header><span class="no">수정 ${list.indexOf(f) + 1} / ${list.length}</span><h2>${esc(f.content || "활동명을 읽지 못했어요")}</h2><p>${esc(volunteerPeriod(f.start, f.end))}${f.place ? ` · ${esc(f.place)}` : ""}</p></header>`
        + `<table class="meta"><tr><th>PDF 파일</th><td class="fn">${esc(f.file || "파일 이름 없음")}</td><th>잘못된 쪽</th><td class="pgno">${f.page ? `${f.page}쪽` : "-"}</td></tr></table>`;
      // 잘못된 쪽의 부분: 날짜·활동명 문제는 확인서 위쪽(기간·장소·활동명 칸), 학생 문제는 메모·확인에 나온 학번의 명단 줄을 잘라 크게
      const tags = f.issue?.tags || [], txt = f.issue?.text || "";
      const wantHead = tags.some(t => t === "날짜" || t === "활동명") || /날짜|기간|시작|종료|활동명|장소/.test(txt);
      const sidOf = r => `${r.grade}-${r.cls}-${r.no}`;
      const rowIdx = [...new Set([...(f.rows || []).map((r, i) => (r.grade && r.cls && r.no && txt.includes(sidOf(r))) ? i : -1).filter(i => i >= 0), ...items.map(it => it.i)])].sort((x, y) => x - y);
      const parts = [
        wantHead && full && imgs?.preview ? `<figure><figcaption>확인서 위쪽 · 기간·장소·활동명</figcaption><img src="${imgs.preview}" alt="확인서 위쪽"></figure>` : "",
        ...rowIdx.filter(i => imgs?.rows?.[i]).map(i => { const r = f.rows[i]; return `<figure><figcaption>명단 ${i + 1}번째 줄 · ${esc(sidOf(r))} ${esc(r.name || "")}</figcaption><img src="${imgs.rows[i]}" alt="명단 줄"></figure>`; }),
      ].filter(Boolean).join("");
      const zoom = parts ? `<div class="zoom"><b>잘못된 부분 확대</b>${parts}</div>` : "";
      const fix = hasMemo(f) ? `<div class="memo big${f.issue.done ? " done" : ""}"><b>잘못된 부분${f.issue.done ? " · 조치 완료" : ""}</b>${(f.issue.tags || []).length ? `<p class="tags">${f.issue.tags.map(t => `<i>${esc(t)}</i>`).join("")}</p>` : ""}${f.issue.text ? `<p>${esc(f.issue.text).replace(/\n/g, "<br>")}</p>` : ""}</div>` : "";
      sections.push(`<section class="ho">${head}${fix}${zoom}<div class="photo"><p class="cap">${esc(f.file || "")}${f.page ? ` · ${f.page}쪽 전체` : ""}</p>${orig}</div></section>`);
      continue;
    }
    sections.push(`<section><header><h2>${esc(f.content || "활동명을 읽지 못했어요")}</h2><p>${esc(volunteerPeriod(f.start, f.end))}${f.place ? ` · ${esc(f.place)}` : ""}${f.file ? ` · ${esc(f.file)}${f.page ? ` ${f.page}쪽` : ""}` : ""}</p></header><div class="cols"><div class="orig">${orig}</div><div class="fix">${memo}${table}</div></div></section>`);
  }
  const today = new Date().toLocaleDateString("ko-KR");
  // 확인서 문제 모아 보기: 첫 장에 문제 목록 표(활동 담당 선생님께 돌려줄 때), 그 뒤에 확인서마다 원본
  if (summary && list.length) {
    const md = t => t ? new Date(t).toLocaleDateString("ko-KR", { month: "numeric", day: "numeric" }) : "";
    const clsOf = f => { const a = f.rows.filter(r => !r.struck && !isFillerName(r.name)); const g = a[0]?.grade || "?"; const cs = [...new Set(a.map(r => r.cls).filter(Boolean))].sort((x, y) => x - y); return `${g}학년 ${cs.length > 3 ? `${cs[0]}~${cs[cs.length - 1]}반` : cs.map(c => `${c}반`).join(" ")}`; };
    const open = list.filter(f => !f.issue?.done).length;
    const trs = list.map((f, i) => `<tr class="${f.issue?.done ? "done" : ""}"><td class="n">${i + 1}</td><td class="t"><b>${esc(f.content || "활동명 없음")}</b><small>${esc(clsOf(f))}</small></td><td class="t fl">${esc((f.file || "").replace(/\.pdf$/i, ""))}<small>${f.page ? `${f.page}쪽` : "쪽 없음"}</small></td><td class="t">${(f.issue?.tags || []).length ? `<p class="tgs">${f.issue.tags.map(t => `<i class="tg">${esc(t)}</i>`).join("")}</p>` : ""}${f.issue?.text ? `<p class="tx">${esc(f.issue.text).replace(/\n/g, "<br>")}</p>` : ""}</td><td class="${f.issue?.done ? "ok" : "out"}">${f.issue?.done ? "조치 완료" : "해결 전"}</td></tr>`).join("");
    sections.unshift(`<section class="sum"><div class="cover"><p class="k">${esc(String(year || ""))}학년도 봉사활동</p><h2>확인서 수정 요청</h2><div class="nums"><span>모두 <b>${list.length}장</b></span><span class="o">조치 전 <b>${open}장</b></span><span>${esc(today)}</span></div></div><table class="sumt"><colgroup><col style="width:7%"><col style="width:27%"><col style="width:24%"><col><col style="width:11%"></colgroup><thead><tr><th>번호</th><th>활동명 · 반</th><th>PDF 파일 · 쪽</th><th>잘못된 부분</th><th>조치</th></tr></thead><tbody>${trs}</tbody></table></section>`);
  }
  const css = `@page{size:A4 ${PORTRAIT ? "portrait" : "landscape"};margin:10mm}*{box-sizing:border-box}body{margin:0;padding:16px;font:13px/1.5 "Pretendard","Noto Sans KR",sans-serif;color:#17181d;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.top{display:flex;align-items:baseline;gap:12px;padding:0 0 8px;border-bottom:2px solid #17181d;margin-bottom:10px}.top h1{margin:0;font-size:18px}.top span{color:#5b606b}
.bar{display:flex;gap:8px;padding:10px 0}.bar button{font:inherit;font-weight:700;padding:6px 14px;border:1px solid #c9c6bf;border-radius:8px;background:#fff;cursor:pointer}
section{break-after:page;page-break-after:always}section:last-child{break-after:auto}@media screen{body{background:#e9e7e2}section{max-width:960px;margin:0 auto 28px;padding:20px 22px;background:#fff;border:1px solid #d0cdc6;border-radius:4px;box-shadow:0 2px 10px rgba(0,0,0,.08)}}
header{display:flex;align-items:baseline;gap:12px;margin-bottom:8px}header h2{margin:0;font-size:16px}header p{margin:0;color:#5b606b;font-variant-numeric:tabular-nums}
.cols{display:grid;grid-template-columns:44% 1fr;gap:14px;align-items:start}
.orig .pg{width:100%;border:1px solid #d9d6cf}.orig .pg.head{width:100%}.note{color:#8a8f99;font-size:12px;margin:4px 0}
.memo{border:1px solid #f0c27a;background:#fff8ea;border-radius:8px;padding:8px 10px;margin-bottom:10px}.memo.done{border-color:#a9dcc0;background:#f1faf4}.memo b{color:#94560a}.memo.done b{color:#0f6b41}.memo p{margin:4px 0 0}
.tags i{font-style:normal;display:inline-block;margin:0 4px 0 0;padding:0 7px;border-radius:99px;background:#fde7c2;color:#7a4508;font-weight:700;font-size:12px}
table{width:100%;border-collapse:collapse;font-variant-numeric:tabular-nums}th,td{border:1px solid #d9d6cf;padding:4px 6px;text-align:center;vertical-align:middle}
thead th{background:#fbeee6;color:#9a3412;font-size:12px}td.img{width:34%;padding:2px}td.img img{width:100%;display:block}
section.ho header{display:block;margin-bottom:10px;padding-bottom:10px;border-bottom:3px solid #17181d}
section.ho header .no{display:inline-block;margin-bottom:6px;padding:2px 10px;border-radius:6px;background:#b42318;color:#fff;font-size:14px;font-weight:800;font-variant-numeric:tabular-nums}section.ho header h2{margin:0 0 2px;font-size:26px;font-weight:800;line-height:1.25}section.ho header p{font-size:14px}section.ho header .src{font-size:12px;color:#8a8f99}
.memo.big{padding:10px 12px;border-width:2px;font-size:14.5px}.memo.big b{font-size:15px}
table.meta{margin:0 0 8px;font-size:14px}table.meta th{width:86px;background:#f3f1ec;color:#3d4250;font-size:12.5px}table.meta td.fn{text-align:left;font-weight:700;word-break:break-all}table.meta td.pgno{width:70px;font-size:16px;font-weight:800;color:#b42318}
.zoom{margin:0 0 10px;padding:8px 10px;border:1.5px solid #e8988e;border-radius:8px;background:#fff7f6}.zoom>b{display:block;color:#b42318;font-size:14px;margin-bottom:6px}.zoom figure{margin:0 0 8px;break-inside:avoid}.zoom figure:last-child{margin-bottom:0}.zoom figcaption{font-size:12.5px;font-weight:700;color:#5b606b;margin-bottom:3px}.zoom img{display:block;max-width:100%;border:1px solid #d9d6cf;background:#fff}
.photo{break-inside:avoid}.memo,.zoom figure,table.meta{break-inside:avoid}.photo .cap{margin:0 0 4px;font-size:12px;color:#5b606b;text-align:left}
.photo{text-align:center}.photo .pg{width:auto;max-width:100%;max-height:164mm;border:1px solid #d9d6cf}.photo .pg.head{max-height:none;width:100%}
.cover{margin:0 0 18px;padding:18px 0 16px;border-bottom:3px solid #17181d}.cover .k{margin:0 0 4px;font-size:14px;font-weight:700;color:#c2410c;letter-spacing:.02em}.cover h2{margin:0 0 12px;font-size:30px;font-weight:800;letter-spacing:-.01em}
.cover .nums{display:flex;gap:10px;flex-wrap:wrap}.cover .nums span{padding:5px 14px;border:1px solid #d9d6cf;border-radius:8px;font-size:14px;color:#3d4250;font-variant-numeric:tabular-nums}.cover .nums b{margin-left:2px;font-size:18px;color:#17181d}.cover .nums .o{border-color:#f0b4ad;background:#fff4f2}.cover .nums .o b{color:#b42318}
.sumt{table-layout:fixed;font-size:13.5px;line-height:1.5}.sumt th{padding:8px 6px;font-size:13px}.sumt td{padding:9px 8px;white-space:normal;word-break:keep-all;overflow-wrap:anywhere}.sumt td.n{font-weight:800}.sumt td.t{text-align:left}.sumt td.t b{display:block;font-size:14px}.sumt td small{display:block;margin-top:2px;font-size:12px;color:#5b606b}.sumt td.fl{font-size:12.5px;color:#3d4250}.sumt p{margin:0}.sumt .tgs{margin-bottom:3px}.sumt .tx{font-size:13px}.sumt tbody tr:nth-child(even) td{background:#faf9f6}.sumt tr.done td{color:#8a8f99}.tg{font-style:normal;display:inline-block;white-space:nowrap;margin:1px 3px 1px 0;padding:0 7px;border-radius:99px;background:#fde7c2;color:#7a4508;font-weight:700;font-size:11.5px}
td{white-space:nowrap}td.fx{font-size:12px;color:#1f5fae;white-space:normal}td.ok{color:#0f6b41;font-weight:700}td.out{color:#b42318;font-weight:700}td.st{font-size:11.5px;color:#5b606b}
@media print{.bar{display:none}body{padding:0}}`;
  const html = `<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>${esc(title)} ${esc(today)}</title><style>${css}</style></head><body><div class="top"><h1>${esc(title)}</h1><span>${list.length}장 · ${esc(today)}</span></div><div class="bar"><button onclick="print()">인쇄·PDF</button></div>${sections.join("") || "<p>모을 수정사항이 없어요.</p>"}</body></html>`;
  win.document.open(); win.document.write(html); win.document.close();
  const imgsIn = [...win.document.images];
  await Promise.all(imgsIn.map(im => im.complete ? null : new Promise(res => { im.onload = im.onerror = res; })));
  win.focus(); win.print();
}

// 색상 외에도 확인할 칸과 처리 범위를 명시한다. 인식값 확인은 봉사 심의와 별개다.
const KIND = [["all", "모든 사유"], ["recheck", "다시 확인"], ["roster", "명단 기준 수정"], ["digit", "학번·시간 확인"], ["name", "이름 확인"], ["out", "자동 제외"]];
const identityFields = ["grade", "cls", "no", "name"];
const reviewStudent = row => `${row.grade || "?"}학년 ${row.cls || "?"}반 ${row.no || "?"}번 ${row.name || "이름 미상"}`;
function reviewReason(row) {
  if (autoOut(row) && row.autoStruck === "여백") return "이하 여백 · 자동 제외";
  if (autoOut(row)) return row.autoStruck === "0시간" ? "0시간 · 자동 제외" : row.autoStruck === "제외" ? "제외" : "빗금 · 자동 제외";
  const fields = [...new Set((row.warn || []).map(k => FIELD_LABEL[k]).filter(Boolean))];
  const reason = row.inferred ? "명렬 대조" : fields.length ? fields.join("·") : "";
  if (row.recheck) return reason ? reason+" · 다시 확인" : "다시 확인";
  return reason ? reason+" 확인 필요" : "명단 기준 수정";
}
function reviewAction(row) {
  if (row.warn?.length === 1 && row.warn[0] === "hours" && row.hours != null) return row.hours+"시간으로 확인";
  return "인식값 확인";
}

const stampOf = r => r.checkedAt ? `${new Date(r.checkedAt).toLocaleDateString("ko-KR", { month: "numeric", day: "numeric" })} ${new Date(r.checkedAt).toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit", hour12: false })}${r.checkedBy ? ` · ${r.checkedBy}` : ""}` : "";
const kindOf = r => r.recheck ? "recheck" : autoOut(r) ? "out" : (r.warn || []).some(k => ["grade", "cls", "no", "hours"].includes(k)) ? "digit" : (r.warn || []).includes("name") ? "name" : "roster";
// 임시 명단도 한 칸을 다 쓴 후 반영한다. 앞자리만 쓴 시점에 행이 사라지지 않도록 한다.
function ReviewInput({ item, field, disabled, numeric, onEdit, unsaved }) {
  const [input, setInput] = useState(null);
  const cancel = useRef(false);
  const token = useRef({});
  // 저장 실패 후 화면에 남은 입력값 대신 이전 저장값을 확인해 버리지 않게 한다.
  useEffect(()=>()=>{
    unsaved.current.delete(token.current);
  },[unsaved]);
  const parse = value => !numeric ? value : value === "" ? null : field === "hours" ? Number(value) : Number(value) || null;
  const commit = async () => {
    if (!input || cancel.current) { cancel.current = false; unsaved.current.delete(token.current); setInput(null); return; }
    const value = parse(input.text);
    if (numeric && value !== null && !Number.isFinite(value)) { setInput({...input,failed:true}); return; }
    const ok = value === input.base.row[field] || (await onEdit(input.base, field, value)) !== false;
    if (ok && unsaved.current.get(token.current) === input.text) unsaved.current.delete(token.current);
    setInput(cur => cur !== input ? cur : ok ? null : { ...cur, failed: true });
  };
  return <>
    <input inputMode={numeric ? (field === "hours" ? "decimal" : "numeric") : undefined} disabled={disabled}
      onFocus={e=>e.currentTarget.select()}
      value={input?.text ?? item.row[field] ?? ""} aria-label={FIELD_LABEL[field]} aria-invalid={input?.failed || undefined}
      onChange={e => {
        const text = numeric ? e.target.value.replace(field === "hours" ? /[^\d.]/g : /\D/g, "") : e.target.value;
        unsaved.current.set(token.current,text);
        setInput(prev => ({ base: prev?.base || item, text }));
      }} onBlur={commit} onKeyDown={e => {
        if (e.nativeEvent.isComposing || !["Escape", "Enter"].includes(e.key)) return;
        e.preventDefault(); cancel.current = e.key === "Escape"; e.currentTarget.blur();
      }} />
    {input?.failed && <small role="alert">미저장 · Esc로 취소</small>}
  </>;
}

function ReviewBoard({ year, items, busy, failed, pending, done = [], forms = [], canEdit, onPatch, rosterName = () => "", onOpenForm, focus = null, position, onMemoRows = null }) {
  // 원본을 열거나 탭을 바꾸기 전의 분류와 확인서를 학년도별로 이어 본다.
  const previous = position.current?.year === year ? position.current : null;
  const requested = !!focus?.id && focus.n !== previous?.request && focus.id !== previous?.id;
  const [kindPick, setKind] = useState(() => !requested && previous ? previous.kind : focus?.kind || "all");
  // 한 장씩: 확인서 하나의 줄만 보여 주고 이전·다음으로 넘겨요(세로로 길게 늘어지지 않게)
  const [step, setStep] = useState(() => { if (requested) return true; try { return localStorage.getItem("kd_vol_review_view") !== "all"; } catch { return true; } });
  const setStepView = v => { setStep(v); try { localStorage.setItem("kd_vol_review_view", v ? "step" : "all"); } catch { /* 화면만 바뀜 */ } };
  const [at, setAt] = useState(() => previous?.at ?? 0);
  const [wantId, setWantId] = useState(() => requested ? focus.id : previous?.id || "");
  const [printing, setPrinting] = useState(false);
  const fixCount = new Set([...done.map(it => it.form.id), ...forms.filter(hasMemo).map(f => f.id)]).size;
  const doPrint = async () => { setPrinting(true); try { await printCorrections({ year, forms, done }); } finally { setPrinting(false); } };
  const count = k => k === "done" ? done.length : k === "all" ? items.length : items.filter(it => kindOf(it.row) === k).length;
  // 마지막 줄을 처리하면 완료 내역을 자동으로 열지 않는다. 선택한 분류가 비면 남은 대기를 보여 준다.
  const kind = count(kindPick) ? kindPick : "all";
  const list = kind === "done" ? done.slice().sort((a, b) => (b.row.checkedAt || 0) - (a.row.checkedAt || 0)) : kind === "all" ? items : items.filter(it => kindOf(it.row) === kind);
  const groups = []; list.forEach(it => { const g = groups.find(x => x.form.id === it.form.id); if (g) g.items.push(it); else groups.push({ form: it.form, isPending: it.isPending, items: [it] }); });
  const wantAt = wantId ? groups.findIndex(g => g.form.id === wantId) : -1;
  useEffect(() => { if (wantAt >= 0) { setAt(wantAt); setWantId(""); } }, [wantAt]);
  const stepOn = step && kind !== "done" && groups.length > 1;
  const cur = Math.min(at, Math.max(0, groups.length - 1));
  const shown = stepOn ? groups.slice(cur, cur + 1) : groups;
  const visibleId = groups[cur]?.form.id;
  useEffect(() => {
    position.current = { year, id: visibleId, kind, at: cur, request: focus?.n };
  }, [position, year, visibleId, kind, cur, focus?.n]);
  const withImg = list.some(it => it.isPending ? it.row.crop : it.form.hasImg);
  const history = kind === "done";
  const selectable = canEdit && !history;
  const cols = 6 + Number(withImg) + Number(selectable) + Number(!history);
  const [selection,setSelection] = useState(new Set());
  const [expanded,setExpanded] = useState(null);
  const unsaved = useRef(new Map());
  const ready = () => {
    if (!unsaved.current.size) return true;
    window.alert("저장되지 않은 입력이 있습니다. 저장 상태를 확인한 뒤 다시 시도하세요.");
    return false;
  };
  const toggle = (it, panel) => {
    const key = selectionKey(it);
    setExpanded(prev=>prev?.key === key && prev.panel === panel ? null : { key, panel });
  };
  // 값이 바뀌거나 화면에서 사라진 행은 일괄 처리하지 않는다.
  useEffect(()=>{ setSelection(new Set()); setExpanded(null); },[kind,stepOn,cur,focus?.n]);
  const displayed = shown.flatMap(group=>group.items);
  const selected = selectable ? displayed.filter(it=>selection.has(selectionKey(it))) : [];
  const chosen = new Set(selected.map(selectionKey));
  const selectRows = (rows,on) => {
    const next = new Set(chosen);
    rows.forEach(it => on ? next.add(selectionKey(it)) : next.delete(selectionKey(it)));
    setSelection(next);
  };
  const excluded = selected.filter(it=>autoOut(it.row));
  const setRow = (it, patch) => onPatch(it.form.id, f => ({ ...f, rows: f.rows.map((r, j) => j === it.i ? { ...r, ...patch } : r) }), it.isPending, [it]);
  // 수기 수정과 명렬 후보 적용은 확인과 분리한다. 수정 후에도 원본을 대조할 수 있게 남겨 둔다.
  const correction = (row, values) => {
    const next = { ...row, ...values, checked:false, recheck:true,
      warn:(row.warn || []).filter(k=>!Object.hasOwn(values,k)) };
    delete next.checkedAt;
    delete next.checkedBy;
    if (identityFields.some(k=>Object.hasOwn(values,k))) {
      delete next.suggestions;
      delete next.rosterPending;
      delete next.inferred;
      next.rosterName = rosterName(next.grade,next.cls,next.no) || "";
      if (row.name && !sameName(row.name,next.name)) next.readName = row.readName || row.name;
      if (row.cls !== next.cls || row.no !== next.no) next.movedFrom = row.movedFrom || row.moved || `${row.cls ?? "?"}반 ${row.no ?? "?"}번`;
    }
    if (values.hours === 0) Object.assign(next,{ struck:true, autoStruck:"0시간" });
    return next;
  };
  const correctRow = (it,values) => onPatch(it.form.id, f=>({ ...f,
    rows:f.rows.map((row,i)=>i === it.i ? correction(row,values) : row)
  }),it.isPending,[it]);
  const edit = (it,k,v) => correctRow(it,{[k]:v});
  const applyCandidate = (it,person) => {
    if (!ready()) return;
    const sameSeat = (row) => +row.grade === +person.grade && +row.cls === +person.cls && +row.no === +person.no;
    if (it.form.rows.some((row,i)=>i !== it.i && !row.struck && sameSeat(row)) &&
        !window.confirm("같은 확인서의 다른 줄에도 이 학번이 있습니다. 원본을 확인하고 이 후보를 적용하시겠습니까?")) return;
    correctRow(it,person);
    setExpanded(null);
  };
  const reopen = async it => {
    const ok = await setRow(it,{checked:false,recheck:true});
    if (ok === false) return;
    setWantId(it.form.id);
    setKind("recheck");
  };
  const changeSelected = (items, changeRow) => {
    const byForm = new Map();
    for (const it of items) {
      const key = JSON.stringify([it.isPending, it.form.id]);
      if (!byForm.has(key)) byForm.set(key, new Map());
      byForm.get(key).set(it.i, it);
    }
    byForm.forEach(group => {
      const expected = [...group.values()];
      const { form, isPending } = expected[0];
      onPatch(form.id, f => ({ ...f, rows: f.rows.map((r, j) =>
        group.has(j) ? changeRow(r, group.get(j)) : r) }), isPending, expected);
    });
  };
  const rnOf = it => { const r = it.row; if (r.struck || !r.grade || !r.cls || !r.no) return ""; const rn = rosterName(r.grade, r.cls, r.no); return rn && !sameName(rn, r.name) ? rn : ""; };
  const candidatesOf = it => it.suggestions || it.row.suggestions || [];
  const uncertain = it => !!(it.row.recheck || it.row.inferred || candidatesOf(it).length || rnOf(it) ||
    identityFields.some(k=>!it.row[k] || it.row.warn?.includes(k)));
  const confirmRows = (items, onlyOut = false) => {
    if (!ready()) return;
    const rows = items.filter(it => !!autoOut(it.row) === onlyOut);
    const doubtful = rows.filter(uncertain);
    if (doubtful.length) {
      const target = rows.length === 1 ? reviewStudent(rows[0].row) :
        `선택한 ${rows.length}건 중 ${doubtful.length}건은 원본과 대조가 필요합니다.`;
      const action = onlyOut ? "제외 처리" : "확인 처리";
      if (!window.confirm(`${target}\n원본과 대조하셨나요? 현재 값으로 ${rows.length}건을 ${action}합니다.`)) return;
    }
    changeSelected(rows, row => ({ ...row, checked:true }));
  };
  const toRoster = items => {
    if (!ready()) return;
    const targets = items.filter(rnOf);
    if (targets.some(it=>it.row.warn?.some(k=>["grade","cls","no"].includes(k)) || candidatesOf(it).length) &&
        !window.confirm("학번이 다르면 다른 학생의 이름이 들어갈 수 있습니다. 원본의 학년·반·번호를 확인하셨나요?")) return;
    changeSelected(targets, (row,it)=>correction(row,{name:rnOf(it)}));
  };
  const cell = (it, k, numeric = true) => { const r = it.row; const warn = !r.checked && (r.warn || []).includes(k);
    const moved = r.movedFrom || r.moved || "";
    const before = k==="name" ? r.readName : k==="cls" ? moved.match(/(\d+)반/)?.[1] :
      k==="no" ? moved.match(/(\d+)번/)?.[1] : null;
    const fixed = before && String(before) !== String(r[k]);
    return <td className={`in${warn ? " is-warn" : fixed ? " is-fixed" : ""}`} title={warn ? FIELD_LABEL[k]+" 확인 필요" : fixed ? `처음 읽은 값 ${before}` : undefined}>
      <ReviewInput item={it} field={k} disabled={!canEdit || history} numeric={numeric} onEdit={edit} unsaved={unsaved} />
      {fixed && <small>{before}</small>}
      {k === "name" && selectable && !r.struck && !candidatesOf(it).length && rnOf(it) && <button type="button" data-kdn-bare className="kvc-rn" onClick={() => toRoster([it])} title="전산 명단과 이름을 맞춥니다. 다른 경고는 그대로 남습니다.">전산명 {rnOf(it)}</button>}
    </td>; };
  if (!items.length && (busy || (!forms.length && !pending))) return null;
  const reviewStatus = failed ? "읽지 못한 쪽을 확인하세요." : pending ? "검토한 확인서를 저장하세요." :
    done.length ? "인식 결과를 모두 확인했습니다." : "확인할 인식 결과가 없습니다.";
  return <section className="kvr">
    {!items.length && <div className="kvr-status" data-ready={!failed && !pending}>
      <strong role="status">{failed ? <AlertTriangle size={19} aria-hidden="true"/> : pending ? <FilePen size={19} aria-hidden="true"/> : <Check size={19} aria-hidden="true"/>}{reviewStatus}</strong>
      {!!done.length && <button type="button" data-kdn-bare className="kvt-btn" aria-expanded={history} onClick={()=>setKind(history ? "all" : "done")}>
        확인 완료 {done.length}줄 {history ? "접기" : "보기"}<ChevronDown size={15} aria-hidden="true"/>
      </button>}
    </div>}
    {!!list.length && <>
    <div className="kvr-bar">
      {!!items.length && <>
        <strong className="kvr-count">{history?"확인 완료":"확인할 항목"} {list.length}건</strong>
        {!history && <select aria-label="확인 사유" value={kind} onChange={e=>{setKind(e.target.value);setAt(0);}}>
          {KIND.map(([k,label])=><option key={k} value={k} disabled={!count(k)}>{label} {count(k)}건</option>)}
        </select>}
        {!!done.length && <button type="button" data-kdn-bare className="kvt-btn" aria-pressed={history}
          onClick={()=>setKind(history?"all":"done")}>{history?"대기로 돌아가기":"확인 완료 "+done.length+"건"}</button>}
      </>}
      {kind === "done" && fixCount > 0 && <button type="button" data-kdn-bare className="kvt-btn" disabled={printing} onClick={doPrint} title="확인한 줄(고친 점·처리·확인한 사람)과 그 확인서의 오류 메모를 확인서 원본과 함께 모아 인쇄 · PDF로 저장">{printing ? <Loader2 size={15} className="spin" /> : <Printer size={15} />} 확인 내역 PDF <em className="kvt-n">{fixCount}장</em></button>}
      {kind !== "done" && groups.length > 1 && <div className="kvc-order kvr-view" role="radiogroup" aria-label="보기"><button type="button" data-kdn-bare role="radio" aria-checked={stepOn} onClick={() => setStepView(true)}>한 장씩</button><button type="button" data-kdn-bare role="radio" aria-checked={!stepOn} onClick={() => setStepView(false)}>모두</button></div>}
    </div>
    {selectable && <p className="kvr-hint">원본과 다르면 칸을 눌러 수정하세요.{displayed.some(it=>candidatesOf(it).length>0) && " 명렬 후보를 적용한 뒤에도 원본 대조가 필요합니다."}</p>}
    {selected.length>0 && <div className="kvr-selected">
      <strong>{selected.length}건 선택</strong>
      {selected.length>excluded.length && <button type="button" data-kdn-bare className="kvt-btn" onClick={()=>confirmRows(selected)}>인식값 확인 {selected.length-excluded.length}건</button>}
      {!!excluded.length && <button type="button" data-kdn-bare className="kvt-btn" onClick={()=>confirmRows(excluded,true)}>제외 확인 {excluded.length}건</button>}
      {selected.some(rnOf) && <button type="button" data-kdn-bare className="kvt-btn" onClick={()=>toRoster(selected)} title="선택한 학생의 이름만 전산 명단에 맞춥니다. 다른 경고는 그대로 남습니다.">전산명으로 변경 {selected.filter(rnOf).length}건</button>}
      <button type="button" data-kdn-bare className="kvt-btn" onClick={()=>setSelection(new Set())}>선택 해제</button>
    </div>}
    {stepOn && <div className="kvr-step">
      <button type="button" data-kdn-bare className="kvt-btn sm" disabled={cur === 0} onClick={() => setAt(cur - 1)} aria-label="이전 확인서"><ChevronRight size={15} style={{ transform: "rotate(180deg)" }} aria-hidden="true" /> 이전</button>
      <b className="pos"><em>{cur + 1}</em> / {groups.length}</b>
      <select value={cur} onChange={e => setAt(Number(e.target.value))} aria-label="확인서 고르기">{groups.map((g, k) => <option key={g.form.id} value={k}>{k + 1}. {g.form.content || "활동명 없음"} · {g.items.length}줄</option>)}</select>
      <button type="button" data-kdn-bare className="kvt-btn sm" disabled={cur >= groups.length - 1} onClick={() => setAt(cur + 1)} aria-label="다음 확인서">다음 <ChevronRight size={15} aria-hidden="true" /></button>
    </div>}
    <div className="kvt-wrap"><table className="kvt kvr-t">
      <colgroup>{selectable && <col className="c-pick"/>}{withImg && <col className="c-img" />}<col className="c-n" /><col className="c-n" /><col className="c-n" /><col className="c-nm" /><col className="c-n" />{!history && <col className="c-reason"/>}<col className="c-do" /></colgroup>
      <thead><tr>{selectable && <th className="kvr-pick">
          <input type="checkbox" aria-label="보이는 행 전체 선택" checked={!!displayed.length && selected.length===displayed.length}
            ref={el=>{if(el)el.indeterminate=selected.length>0&&selected.length<displayed.length;}}
            onChange={e=>selectRows(displayed,e.target.checked)}/></th>}
        {withImg && <th className="kvr-img">확인서 원본</th>}<th>학년</th><th>반</th><th>번호</th><th>이름</th><th>시간</th>{!history && <th className="kvr-why">확인 사유</th>}<th>처리</th></tr></thead>
      {shown.map(g => {
        const picked = g.items.filter(it=>chosen.has(selectionKey(it)));
        return <tbody key={g.form.id} className="kvr-g">
        <tr className="kvr-gh"><th colSpan={cols} title={g.form.file ? `${g.form.file} · ${g.form.page}쪽` : undefined}>
          <span className="ttl">{g.form.content || "활동명을 읽지 못했어요"}</span><span className="per">{volunteerPeriod(g.form.start, g.form.end)}</span>{g.isPending && <span className="kvt-st t-info">저장 전</span>}
          {!g.isPending && onOpenForm && <button type="button" data-kdn-bare className="kvt-btn sm ghost kvr-open" onClick={() => onOpenForm(g.form.id)} title="확인서 목록에서 이 확인서를 펼쳐요">확인서 열기<ChevronRight size={14} aria-hidden="true" /></button>}
          {canEdit && kind !== "done" && !g.isPending && onMemoRows && !!picked.length && <button type="button" data-kdn-bare className="kvt-btn sm" onClick={() => onMemoRows(g.form.id, picked)} title="인식 오류가 아니라 확인서가 실제로 잘못 적힌 줄이면, 이 줄들을 확인서 목록의 오류 메모로 넘기고 확인한 것으로 해요"><StickyNote size={13} /> 선택 {picked.length}건 메모로</button>}
        </th></tr>
        {g.items.map(it => { const r = it.row; const out = autoOut(r);
          const panel = expanded?.key === selectionKey(it) ? expanded.panel : "";
          const suggestions = selectable && !out ? candidatesOf(it) : [];
          const only = suggestions.length===1 && suggestions[0].cls===+r.cls ? suggestions[0] : null;
          const basis = [r.inferred, r.movedFrom || r.moved, r.readName].filter(Boolean).join(" · ");
          return <React.Fragment key={it.i}><tr className={out ? "is-out" : ""}>
            {selectable && <td className="kvr-pick"><input type="checkbox" aria-label={(r.name || (it.i+1)+"번 행")+" 선택"}
              checked={chosen.has(selectionKey(it))} onChange={e=>selectRows([it],e.target.checked)}/></td>}
            {withImg && <td className="img">{it.isPending ? (r.crop ? <RowShot src={r.crop} /> : null) : g.form.hasImg ? <OrigImg year={year} formId={g.form.id} rowIndex={it.i} alt="확인서 원본 줄" /> : null}</td>}
            {cell(it, "grade")}{cell(it, "cls")}{cell(it, "no")}{cell(it, "name", false)}{cell(it, "hours")}
            {!history && <td className="kvr-why" title={basis || undefined}>
              <span className={"kvt-st "+(out?"t-mute":r.warn?.length || r.recheck?"t-warn":"t-info")}>{reviewReason(r)}</span>
              {!!suggestions.length && <button type="button" data-kdn-bare className="kvt-btn sm kvr-candidates"
                aria-expanded={panel === "candidate"} onClick={()=>toggle(it,"candidate")}
                title={only ? "명렬 후보 · "+only.reason : "명렬 후보 보기"}>
                {only ? "후보 "+only.no+"번 "+only.name : "명렬 후보 "+suggestions.length}<ChevronDown size={14}/>
              </button>}
            </td>}
            <td className="do">{kind === "done" ? <><span className="kvt-st t-ok" title={r.checkedAt ? "확인한 때 · 확인한 사람" : "확인한 때가 남기 전(이 기능 전)에 확인한 줄"}><Check size={12} strokeWidth={2.8} /> {r.struck ? (r.autoStruck === "제외" ? "제외함" : "제외 맞음") : r.memoed ? "메모로 넘김" : "인식값 확인"}{stampOf(r) ? ` · ${stampOf(r)}` : ""}</span>{canEdit && <button type="button" data-kdn-bare className="kvt-btn sm ghost" onClick={() => reopen(it)} title="확인 대기로 돌려보내 원본과 다시 비교합니다."><Pencil size={13}/>확인 풀고 수정</button>}</> : canEdit && (out ? <>
                <button type="button" data-kdn-bare className="kvt-btn sm" onClick={()=>confirmRows([it],true)}>제외 확인</button>
                <button type="button" data-kdn-bare className="kvt-btn sm ghost" onClick={()=>ready() && setRow(it,{struck:false,autoStruck:"",checked:false,recheck:true,hours:r.hours||null})}>다시 포함</button>
              </> : <>
                <button type="button" data-kdn-bare className="kvt-btn sm kvr-accept" data-check={uncertain(it) || undefined} onClick={()=>confirmRows([it])}
                  title="원본과 대조한 후 현재 값으로 확인합니다.">{uncertain(it) ? "원본과 일치" : <><Check size={14}/>{reviewAction(r)}</>}</button>
                {!it.isPending && onMemoRows && <button type="button" data-kdn-bare className="kvt-btn sm" onClick={()=>onMemoRows(it.form.id,[it])}
                  title="확인서의 오류 메모로 옮기고 확인 처리합니다."><StickyNote size={14}/>메모</button>}
                <button type="button" data-kdn-bare className="kvt-btn sm" aria-expanded={panel === "exclude"}
                  onClick={()=>toggle(it,"exclude")}>제외<ChevronDown size={14}/></button>
              </>)}</td>
          </tr>
          {selectable && panel && <tr className="kvr-extra"><td colSpan={cols}>
            <div role="group" aria-label={panel === "candidate" ? "명렬 후보 선택" : "제외 방식 선택"}>
              {panel === "candidate" ? suggestions.map(({grade,cls,no,name,reason})=>
                <button type="button" data-kdn-bare className="kvt-btn" key={studentKey(grade,cls,no)}
                  onClick={()=>applyCandidate(it,{grade,cls,no,name})}>
                  <b>{reviewStudent({grade,cls,no,name})}</b>{reason && <small>{reason}</small>}
                </button>) : <>
                <button type="button" data-kdn-bare className="kvt-btn is-danger" onClick={()=>setRow(it,{struck:true,autoStruck:"제외",checked:true})}>시간 유지 · 제외</button>
                <button type="button" data-kdn-bare className="kvt-btn is-danger" onClick={()=>setRow(it,{hours:0,struck:true,autoStruck:"0시간",checked:true})}>0시간으로 제외</button>
              </>}
              <button type="button" data-kdn-bare className="kvt-btn ghost" onClick={()=>setExpanded(null)}>닫기</button>
            </div>
          </td></tr>}
          </React.Fragment>; })}
      </tbody>;})}
    </table></div>
    </>}
  </section>;
}

function SavedFiles({ blank, doc, pending = [], canEdit, busy, onRereadOne, onRemoveFile, onFixFile }) {
  const [opening, setOpening] = useState("");
  const [query,setQuery] = useState("");
  const list = volunteerFileList(doc, pending);
  const shown = list.filter(it=>it.name.toLowerCase().includes(query.trim().toLowerCase()));
  const open = async p => {
    setOpening(p.key);
    try { const blob = await readVolunteerPdf(p.key); const url = URL.createObjectURL(blob); const a = document.createElement("a"); a.href = url; a.download = p.name; document.body.appendChild(a); a.click(); a.remove(); window.setTimeout(() => URL.revokeObjectURL(url), 4000); }
    catch { window.alert("파일을 불러오지 못했어요."); }
    setOpening("");
  };
  const fmtDate = t => t ? new Date(t).toLocaleDateString("ko-KR", { month: "numeric", day: "numeric" }) : "";
  if (!list.length) return blank ? null : <div className="kvc-empty"><FileText size={20} /><b>올린 확인서 파일이 없어요.</b></div>;
  const totalForms = list.reduce((t, it) => t + it.forms, 0), withPdf = list.filter(it => it.pdf).length;
  return <div className="kvf">
    <div className="kvf-sum"><span>파일 <b>{list.length}</b>개</span><span>확인서 <b>{totalForms}</b>장</span><span className={withPdf < list.length ? "is-warn" : ""} title="원본이 저장된 파일만 열기·다시 읽기·원본 사진이 돼요">원본 저장 <b>{withPdf}</b>/{list.length}</span>
      <FileSearchBox query={query} setQuery={setQuery} label="파일명 검색"/>
    </div>
    <div className="kvt-wrap"><table className="kvt kvf-t">
    <colgroup><col /><col className="c-n" /><col className="c-st" /><col className="c-dt" /><col className="c-do" /></colgroup>
    <thead><tr><th>파일 이름</th><th>확인서</th><th>원본</th><th>올린 날</th><th>관리</th></tr></thead>
    <tbody>{!shown.length && <tr><td colSpan={5}>검색 결과가 없습니다.</td></tr>}{shown.map(it => <tr key={it.name}>
      <td className="fn"><div className="in"><FileText size={16} aria-hidden="true" /><span title={it.name}>{it.name.replace(/\.pdf$/i, "")}</span></div></td>
      <td className="n">{it.forms}<small>장</small>{it.pending > 0 && <span className="kvt-st t-warn kvf-pend" title="읽었지만 아직 저장하지 않았어요. 확인 대기 위의 '검토 끝, 저장'을 누르면 확인서에 들어가요.">저장 전 {it.pending}</span>}</td>
      <td>{it.pdf ? <span className="kvt-st t-ok" title={it.pdf.size ? `${(it.pdf.size / 1048576).toFixed(1)}MB` : undefined}><Check size={13} strokeWidth={2.8} /> 저장됨</span> : <span className="kvt-st t-mute" title="원본 저장 기능 전에 올린 파일이에요. 같은 PDF를 한 번 다시 올리면 저장돼요.">없음</span>}</td>
      <td className="dt">{fmtDate(it.at) || "–"}{it.by && <small>{it.by}</small>}</td>
      <td className="do"><div className="kvf-acts">{it.pdf && <><button type="button" data-kdn-bare className="kvt-btn sm" disabled={opening === it.pdf.key} onClick={() => open(it.pdf)} title="원본 PDF 내려받기">{opening === it.pdf.key ? <Loader2 size={13} className="spin" /> : <Download size={13} />} 열기</button>
        {canEdit && <button type="button" data-kdn-bare className="kvt-btn sm" disabled={busy} onClick={() => onRereadOne(it.pdf)} title="확인한 줄도 다시 읽고 원본과 비교합니다."><RotateCcw size={13} /> 다시 읽기</button>}</>}
        {canEdit && onFixFile && <button type="button" data-kdn-bare className="kvt-btn sm" disabled={busy} onClick={() => onFixFile(it)} title="고쳐 받은 확인서 PDF로 이 파일을 바꿔요. 이 파일 확인서의 오류 메모는 조치 완료로 닫혀요"><FilePen size={13} /> 수정본 올리기</button>}
        {canEdit && <button type="button" data-kdn-bare className="kvc-icon" disabled={busy} onClick={() => onRemoveFile(it)} aria-label={`${it.name} 지우기`} title="파일과 그 확인서 지우기"><Trash2 size={15} /></button>}</div></td>
    </tr>)}</tbody>
  </table></div></div>;
}

// 나이스 누가기록 엑셀(반별): 반마다 학생·줄 수, 파일 이름, 올린 날·사람, 지우기
function FileSearchBox({ query, setQuery, label }) {
  return <label className="kvc-search vd-find"><Search size={16}/><input type="search" value={query} onChange={e=>setQuery(e.target.value)} placeholder={label} aria-label={label}/></label>;
}

function NeisFiles({ neis, canEdit, onRemove, onUpload, onCompare }) {
  const [query,setQuery] = useState("");
  const groups = new Map();
  (neis?.rows || []).forEach(r => { const k = `${r.grade}-${r.cls}`; const g = groups.get(k) || { key: k, grade: Number(r.grade), cls: Number(r.cls), rows: 0, students: new Set() }; g.rows++; g.students.add(r.no); groups.set(k, g); });
  const list = [...groups.values()].sort((a, b) => a.grade - b.grade || a.cls - b.cls).map(g => ({ ...g, meta: neis?.classes?.[g.key] || { at: neis?.at, by: neis?.by, file: "" } }));
  const fmt = t => t ? new Date(t).toLocaleDateString("ko-KR", { month: "numeric", day: "numeric" }) : "";
  if (!list.length) return <StartPanel icon={FileSpreadsheet} tone="blue" headline="올린 나이스 엑셀이 없어요" text="반별 누가기록을 올리면 확인서와 시간을 대조해요.">
    {canEdit && <button type="button" data-kdn-bare className="go" onClick={onUpload}><Upload size={16} aria-hidden="true" />나이스 엑셀 올리기</button>}
  </StartPanel>;
  const shown = list.filter(it=>[it.key, it.meta.file, it.grade+"학년 "+it.cls+"반"].some(v=>String(v||"").toLowerCase().includes(query.trim().toLowerCase())));
  const grades = [...new Set(shown.map(it => it.grade))];
  const totalStu = list.reduce((t, it) => t + it.students.size, 0), totalRows = list.reduce((t, it) => t + it.rows, 0);
  return <div className="kvf kvn">
    <div className="kvf-sum"><span>반 <b>{list.length}</b>개</span><span>학생 <b>{totalStu}</b>명</span><span>기록 <b>{totalRows}</b>줄</span>
      <FileSearchBox query={query} setQuery={setQuery} label="학년·반·파일명 검색"/>
    </div>
    <div className="kvt-wrap"><table className="kvt kvn-t">
    <colgroup><col className="c-g" /><col className="c-c" /><col className="c-n" /><col className="c-n" /><col /><col className="c-dt" /><col className="c-do" /></colgroup>
    <thead><tr><th>학년</th><th>반</th><th>학생</th><th>기록</th><th>파일 이름</th><th>올린 날</th><th>관리</th></tr></thead>
    {!shown.length && <tbody><tr><td colSpan={7}>검색 결과가 없습니다.</td></tr></tbody>}
    {grades.map(g => { const cs = shown.filter(it => it.grade === g); return <tbody key={g}>{cs.map((it, i) => <tr key={it.key}>
      {i === 0 && <th scope="rowgroup" rowSpan={cs.length} className="g" title={`${g}학년 ${cs.length}개 반 · 학생 ${cs.reduce((t, x) => t + x.students.size, 0)}명`}>{g}학년<small>{cs.length}개 반</small></th>}
      <td className="c"><b><span className="vd-mobile-grade">{it.grade}학년 </span>{it.cls}반</b></td>
      <td className="n">{it.students.size}<small>명</small></td>
      <td className="n">{it.rows}<small>줄</small></td>
      <td className="fn"><div className="in"><FileSpreadsheet size={16} aria-hidden="true" />{it.meta.file ? <span title={it.meta.file}>{it.meta.file.replace(/\.xlsx?$/i, "")}</span> : <span className="none" title="파일 이름을 남기기 전에 올린 반이에요">파일 이름 없음</span>}</div></td>
      <td className="dt">{fmt(it.meta.at)}{it.meta.by && <small>{it.meta.by}</small>}</td>
      <td className="do"><div className="kvf-acts">
        <button type="button" data-kdn-bare className="kvt-btn sm" aria-label={it.grade+"학년 "+it.cls+"반 대조 열기"} onClick={()=>onCompare(it)}>대조 열기<ChevronRight size={14}/></button>
        {canEdit && <button type="button" data-kdn-bare className="kvc-icon" onClick={() => onRemove(it.key)} aria-label={`${it.grade}학년 ${it.cls}반 나이스 누가기록 지우기`} title="이 반 나이스 누가기록 지우기"><Trash2 size={15} /></button>}</div></td>
    </tr>)}</tbody>; })}
    </table></div></div>;
}

// 표를 못 찾은 쪽: 그림을 보여 주고, 보면서 직접 입력
function FailedPages({ failed, canEdit, onAddBlank }) {
  const [big, setBig] = useState(null);
  return <section className="kvc-failed">
    <p className="kvc-alert"><AlertTriangle size={14} /> 표를 찾지 못한 쪽 {failed.length}개 · 그림을 눌러 크게 보고, 확인서가 맞으면 <b>직접 입력</b>해 주세요(빈 쪽·다른 양식이면 넘어가도 돼요).</p>
    <div className="thumbs">{failed.map((f, i) => <figure key={i}>
      {f.thumb ? <button type="button" data-kdn-bare className="th" onClick={() => setBig(big === i ? null : i)} aria-label={`${f.file} ${f.page}쪽 크게 보기`}><img src={f.thumb} alt="" /></button> : <div className="th none">그림 없음</div>}
      <figcaption title={f.file}>{f.file.replace(/\.pdf$/i, "")} · {f.page}쪽</figcaption>
      {canEdit && <button type="button" data-kdn-bare className="kvc-link" onClick={() => onAddBlank(f)}>직접 입력</button>}
    </figure>)}</div>
    {big != null && failed[big]?.thumb && <button type="button" data-kdn-bare className="kvc-big" onClick={() => setBig(null)} aria-label="닫기"><img src={failed[big].thumb} alt={`${failed[big].file} ${failed[big].page}쪽`} /></button>}
  </section>;
}

// 줄 자세히: 왼쪽 확인서 사진(문제 칸에 테두리) · 오른쪽 확인서와 나이스 값 비교와 고치기
// 명단 줄 사진 안 칸 위치(확인서 양식 칸 너비 비율): 순서·학년·반·번호·성명·인정시간
// 연번 칸을 뺀 사진 기준 칸 위치(학년·반·번호 / 이름 / 시간)
const CELL_AT = { id: [0, 0.514], name: [0.514, 0.806], hours: [0.806, 1] };
function DateHeaders() {
  return <><th scope="col" className="kv-date">시작일</th><th scope="col" className="kv-date">종료일</th></>;
}

function LedgerDateCells({ line, desk, rows }) {
  const src = line.form || line.neis;
  const changed = key => !!(line.form && line.neis && line.issues.includes(key));
  // 날짜가 다르면 해당 칸만 나이스 원본과 위아래로 대조할 수 있게 분리한다.
  const dates = ledgerDates(src.start, src.end, { split: !desk || changed("start") || changed("end") });
  if (dates.length === 1) return <td className="d c1" colSpan={2} rowSpan={rows}>{dates[0]}</td>;
  return <>
    <td rowSpan={changed("start") ? undefined : rows} className={`d c1${changed("start") ? " is-diff" : ""}`}>{dates[0]}</td>
    <td rowSpan={changed("end") ? undefined : rows} className={`d${changed("end") ? " is-diff" : ""}`}>{dates[1]}</td>
  </>;
}

// 좁은 열에서는 활동별로 확인서와 나이스의 시간·누계를 나란히 놓는다.
function CompactLedger({desk, lines, selected, compared, onOpen}) {
  let formSum = 0, neisSum = 0;
  if (!lines.length) return <p className="kvc-compact-ledger kvc-note">기록이 없습니다.</p>;
  return <table className="kvc-compact-ledger">
    <colgroup>{desk && <col className="kv-date" span={2}/>}<col/><col className="kv-hour"/>{compared && <col className="kv-hour"/>}<col className="kv-status"/></colgroup>
    <thead><tr>{desk && <DateHeaders/>}<th>봉사활동</th><th className="k-f">확인서<small>시간 (누계)</small></th>
      {compared && <th className="k-n">나이스<small>시간 (누계)</small></th>}<th>점검</th></tr></thead>
    <tbody>{lines.map((line,i) => {
      const f = line.form, n = line.neis, src = f || n;
      formSum += Number(f?.hours) || 0;
      neisSum += Number(n?.hours) || 0;
      const status = line.issues.map(k => ISSUE_LABEL[k]).join(" · ") ||
        (f?.flags?.length ? "인식 확인" : compared ? "일치" : "나이스 없음");
      return <tr key={i}>
        {desk && <LedgerDateCells line={line} desk/>}
        <td className="kv-activity">{src.content || "활동명 없음"}{desk ? src.area && <small>{src.area}</small> :
          <small title={volunteerPeriod(src.start, src.end)}>{[shortPeriod(src.start, src.end), src.area].filter(Boolean).join(" · ")}</small>}</td>
        <td className="k-f">{f ? <>{f.hours}<small>({formSum})</small></> : "–"}</td>
        {compared && <td className={line.issues.includes("hours") ? "is-diff" : "k-n"}>{n ? <>{n.hours}<small>({neisSum})</small></> : "–"}</td>}
        <td><strong data-issue={!!(line.issues.length || f?.flags?.length)}>{status}</strong>
          <button type="button" className="kvc-open" data-kdn-bare data-current={line === selected} onClick={() => onOpen(line)} aria-label={`${i+1}번째 활동 대조 · ${src.content || "활동명 없음"}`}>대조<ChevronRight size={14}/></button>
        </td>
      </tr>;
    })}</tbody>
  </table>;
}

function VolunteerPrint({ year,view,picked,lines,forms,neis,compared,todo }) {
  if (view !== "students") {
    const list = view === "neis" ? neis?.rows || [] : view === "todo" ? todo.map(it => ({ ...it.form, ...it.row })) : forms;
    return <RecordWorkspacePrint title={view === "neis" ? "나이스 봉사활동" : view === "todo" ? "인식 확인" : "봉사활동 확인서 목록"} subtitle={year+"학년도 · "+list.length+"건"}>
      <table><thead><tr><th>기간</th><th>활동명</th><th>대상</th><th>원본</th></tr></thead><tbody>
        {list.map((r,i) => <tr key={i}><td>{shortPeriod(r.start,r.end)}</td><td>{r.content}</td><td>{r.name || (r.rows || []).filter(x => !x.struck).length+"명"}</td><td>{r.file || "나이스"} {r.page && r.page+"쪽"}</td></tr>)}
      </tbody></table>
    </RecordWorkspacePrint>;
  }
  return <RecordWorkspacePrint title={year+"학년도 봉사활동 대조"} subtitle={picked ? picked.grade+"학년 "+picked.cls+"반 "+picked.no+"번 "+picked.name : "학생 미선택"}>
    <table><colgroup><col style={{width:"10%"}}/><col style={{width:"10%"}}/><col style={{width:"19%"}}/><col/><col style={{width:"9%"}}/><col style={{width:"16%"}}/></colgroup>
      <thead><tr><th>기록</th><th>이름</th><th>활동 기간</th><th>활동 내용 · 영역</th><th>인정 시간</th><th>대조 결과</th></tr></thead>
      {lines.map((l,i) => {
        const src = forms.find(f => f.id === l.form?.formId);
        const label = l.issues.map(k => ISSUE_LABEL[k]).join(" · ") || (!compared ? "나이스 미등록" : l.form?.flags?.length ? "인식 확인" : "일치");
        return <tbody className="group" key={i}>
          {[l.form,l.neis].map((x,j) => <tr key={j}>
            <th className={j ? "neis" : "cert"}>{j ? "나이스" : "확인서"}</th><td>{x?.name || "–"}</td>
            <td>{volunteerPeriod(x?.start, x?.end) || "–"}</td>
            <td className="left">{x ? [x.content,x.area].filter(Boolean).join(" · ") : "기록 없음"}</td>
            <td className={l.issues.includes("hours") ? "bad" : ""}>{x?.hours ?? "–"}</td>
            {!j && <td rowSpan={2} className={l.issues.length ? "bad" : ""}>{label}</td>}
          </tr>)}
          {src && <tr><td colSpan={6} className="left first">원본　{src.file || "확인서"} {src.page ? src.page+"쪽" : ""}</td></tr>}
        </tbody>;
      })}
    </table>
    {!lines.length && <p>기록이 없습니다.</p>}
  </RecordWorkspacePrint>;
}

function LineDetail({ featured = false, student, children, spelling, year, line, f, n, flag, neisKs, canEdit, onAdopt, onHours, onChecked, onUnchecked, onEdit, onMemo = null, rosterNm = "", onRosterName, src = null }) {
  const modern = isNewUi();
  const rosterDiff = !!(rosterNm && f.name && !sameName(f.name, rosterNm));
  const marks = [...new Set([...(line.issues.includes("hours") || f.flags.includes("hours") ? ["hours"] : []), ...(f.flags.includes("id") || line.issues.includes("id") || f.flags.some(k => ["grade", "cls", "no"].includes(k)) ? ["id"] : []), ...(f.flags.includes("name") || line.issues.includes("name") ? ["name"] : [])])];
  const rows = [];
  const add = (k, label, a, b, adopt = true) => rows.push({ k, label, a, b, adopt });
  if (modern) {
    for (const [k,label] of [["start","시작일"],["end","종료일"],["area","영역"],["content","활동명"]]) {
      const value = src => !src ? "–" : ["start","end"].includes(k) ? neisDot(src[k]) || "–" : src[k] || (k === "area" ? "해당없음" : "–");
      add(k,label,value(f),value(n),!!n && line.issues.includes(k));
    }
  } else if (n) {
    if (line.issues.includes("start")) add("start", "시작일", neisDot(f.start), neisDot(n.start));
    if (line.issues.includes("end")) add("end", "종료일", neisDot(f.end) || "(없음)", neisDot(n.end) || "(없음)");
    if (line.issues.includes("area")) add("area", "영역", f.area || "해당없음", n.area || "해당없음");
    if (line.issues.includes("content") || spelling) add("content", "활동명", f.content, n.content, line.issues.includes("content"));
  }
  const why = [];
  if (featured && n && neisKs.includes("name")) why.push(`확인서 이름은 '${f.name}', 나이스 이름은 '${n.name}'입니다.`);
  if (neisKs.includes("missing")) why.push("나이스 누가기록에 이 활동이 없어요. 나이스에 입력했는지 확인해 주세요.");
  if (f.moved) why.push(`확인서에는 ${f.moved}으로 적혀(읽혀) 있었는데 명단 이름과 맞춰 이 학생으로 넣었어요.`);
  if (f.readName) why.push(`확인서 이름 칸을 '${f.readName}'(으)로 읽었는데, 이 반·번호 명단은 '${f.name}'(이)라 명단 이름으로 맞췄어요. 사진과 다르면 '확인서 고치기'로 바꿔 주세요.`);
  if (rosterDiff) why.push(`확인서 이름이 '${f.name}'인데 전산 명단(이 반·번호)은 '${rosterNm}'이에요. 사진을 보고 맞으면 전산 이름으로 고쳐 주세요.`);
  if (flag && f.flags.includes("recheck")) why.push("다시 확인할 줄입니다. 원본과 대조해 주세요.");
  else if (flag && !f.moved && !f.readName) why.push(`스캔에서 ${f.flags.map(k => FLAG_SHORT[k] || k).join("·")} 글자가 애매하게 읽혔어요.`);
  return <div className="kvt-d">
    <figure className="ph">
      {modern && <figcaption className="kv-cert-title"><FileText size={15}/>{src?.file || "봉사활동 확인서"}{src?.page ? " · "+src.page+"쪽" : ""}</figcaption>}
      {featured && src ? <FullPage {...src} featured fallback={f.hasImg &&
        <SavedEvidence year={year} formId={f.formId} rowIndex={f.rowIndex}/>}/> : <>
      {modern && !f.hasImg && <dl className="kv-cert">
        <dt>확인서 기록</dt><dd>{f.name}</dd><dt>활동 기간</dt><dd>{shortPeriod(f.start,f.end)}</dd>
        <dt>활동 내용</dt><dd>{f.content || "–"}</dd><dt>인정 시간</dt><dd>{f.hours}시간</dd>
      </dl>}
      {f.hasImg ? <>
        <figcaption>확인서 명단 줄{marks.length > 0 && <span> · 테두리 친 칸을 봐 주세요</span>}</figcaption>
        <div className="shot"><OrigImg year={year} formId={f.formId} rowIndex={f.rowIndex} alt="이 학생 확인서 명단 줄" />{marks.map(m => <i key={m} className="hl" style={{ left: `${CELL_AT[m][0] * 100}%`, width: `${(CELL_AT[m][1] - CELL_AT[m][0]) * 100}%` }} />)}</div>
        <figcaption>확인서 기간·활동명</figcaption>
        <div className="shot head"><OrigImg year={year} formId={f.formId} head alt="확인서 머리" /></div>
      </> : <p className="noimg">이 확인서는 사진 저장 기능이 생기기 전에 올려서 사진이 저장되어 있지 않아요.</p>}
      {src && <FullPage pdfKey={src.pdfKey} page={src.page} file={src.file} />}
      </>}
    </figure>
    <div className="cmp">
      {featured && <header><b>확인서와 나이스 대조</b>
        <span className={"kvc-chip " + (line.issues.length || flag ? "is-warn" : n ? "is-ok" : "")}>
          {line.issues.length ? "불일치 "+line.issues.length+"건" : flag ? "인식 확인" : n ? "일치" : "나이스 미등록"}
        </span></header>}
      {why.length > 0 && <ul className="why">{why.map((w, k) => <li key={k}>{w}</li>)}</ul>}
      <table className="kvt-cmp"><thead><tr><th>항목</th><th>확인서</th><th>나이스</th><th>{featured && "대조"}</th></tr></thead><tbody>
        <tr className={line.issues.includes("hours") ? "is-diff" : ""}><th>인정 시간</th><td>{canEdit ? <HoursInput value={f.hours} onCommit={onHours} /> : f.hours}</td><td>{n ? n.hours : "–"}</td><td>{featured && !n && "–"}{featured && n && !line.issues.includes("hours") && <Check size={15} aria-label="일치"/>}{canEdit && line.issues.includes("hours") && <button type="button" data-kdn-bare className="kvt-btn" onClick={() => onAdopt("hours")} aria-label="확인서 인정 시간을 나이스 값으로 적용" title="확인서 인정 시간을 나이스 값으로 변경">{featured ? "값 적용" : "나이스 값으로"}</button>}</td></tr>
        {rows.map(r => <tr key={r.k} className={r.adopt ? "is-diff" : ""}><th>{r.label}</th><td>{r.k === "content" && r.adopt ? <Marked text={r.a} other={r.b} /> : r.a}</td><td>{r.k === "content" && r.adopt ? <Marked text={r.b} other={r.a} /> : r.b}</td><td>{canEdit && r.adopt && !(r.k==="content" && spelling) && <button type="button" data-kdn-bare className="kvt-btn" onClick={() => onAdopt(r.k)} aria-label={`${r.label}에 나이스 값 적용`} title="같은 활동 확인서 모두에 나이스 값을 적용해요">{featured ? "값 적용" : "나이스 값으로"}</button>}{modern && n && !r.adopt && <Check size={15} aria-label="일치" />}{r.k==="content" && spelling && r.adopt && <span>표기 차이</span>}{featured && !n && "–"}</td></tr>)}
      </tbody></table>
      {spelling}
      {children}
      <div className="acts">
        {rosterDiff && canEdit && onRosterName && <button type="button" data-kdn-bare className="kvt-btn is-pri" onClick={onRosterName}><Check size={15} /> 전산 이름 '{rosterNm}'으로</button>}
        {flag && canEdit && <button type="button" data-kdn-bare className="kvt-btn is-pri" onClick={onChecked}><Check size={15} /> 사진 보고 맞음</button>}
        {f.checked && canEdit && onUnchecked && <button type="button" data-kdn-bare className="kvt-btn" onClick={onUnchecked} title="맞음 표시를 풀어 다시 '확인 대기'로">확인 풀기</button>}
        {canEdit && onMemo && <button type="button" data-kdn-bare className="kvt-btn" onClick={onMemo} title="인식 오류가 아니라 확인서가 실제로 잘못 적힌 경우: 이 불일치 내용을 확인서 오류 메모에 한 줄로 넣어요"><StickyNote size={14} /> 불일치를 확인서 메모로</button>}
        {canEdit && <button type="button" data-kdn-bare className="kvt-btn" onClick={onEdit}><Pencil size={14} /> 확인서 고치기</button>}
        {canEdit && <button type="button" data-kdn-bare className="kvt-btn" onClick={() => { if (window.confirm("이 학생을 0시간으로 고쳐 확인서에서 뺄까요?\n빗금 친 줄과 같게 시간에 넣지 않아요.")) onHours(0); }} title="빗금 쳤거나 시간을 주지 않은 학생"><CircleSlash size={14} /> 0시간으로 빼기</button>}
      </div>
    </div>
  </div>;
}

function HoursInput({ value, onCommit }) {
  const [input, setInput] = useState(null);
  const cancel = useRef(false);
  const commit = async () => {
    if (!input || cancel.current) { cancel.current = false; setInput(null); return; }
    const n = Number(input.text);
    if (!input.text || !Number.isFinite(n) || n < 0 || n === Number(value)) { setInput(null); return; }
    const ok = await input.submit(n);
    // 응답이 오는 사이 새로 쓴 내용과 겹치면 초안을 유지한다.
    setInput(cur => cur !== input ? cur : ok ? null : { ...cur, failed: true });
  };
  return <><input className="kvc-hours" inputMode="decimal" value={input?.text ?? String(value ?? "")}
    aria-invalid={input?.failed || undefined}
    onChange={e => {
      const text = e.target.value.replace(/[^\d.]/g, "");
      setInput(prev => ({ text, submit: prev?.submit || onCommit }));
    }} onBlur={commit}
    onKeyDown={e => {
      if (e.key !== "Enter" && e.key !== "Escape") return;
      e.preventDefault();
      cancel.current = e.key === "Escape";
      e.currentTarget.blur();
    }} aria-label="인정 시간 고치기" title="인정 시간을 고쳐요(확인서에 저장)" />
    {input?.failed && <small role="alert">미저장 · Esc로 취소</small>}
  </>;
}

// 확인서 목록: 확인서 자체의 오류(날짜·시간이 틀리게 적힘, 학생 빠짐, 도장 없음 등)를 메모해 두고 메모 있는 것만 골라 봐요
const ISSUE_TAGS = ["날짜", "시간", "학번·이름 오류", "학생 빠짐", "학생 더 있음", "활동명", "서명·도장", "다시 받기"];
const issueOpen = f => !!(f.issue && (f.issue.text || f.issue.tags?.length) && !f.issue.done);
const issueDone = f => !!(f.issue && (f.issue.text || f.issue.tags?.length) && f.issue.done);
const isReviewed = f => !!f.reviewed;
// 자동 확인: 인식 확인 줄·자동 제외 줄·조치 전 메모가 하나도 없는 확인서(읽은 그대로 맞아요)
const autoOk = f => !periodWarning(f) && !f.reviewed && !issueOpen(f) && !f.rows.some(r => needsCheck(r) || autoOut(r)) && f.rows.some(r => !r.struck && !isFillerName(r.name));
const hasMemo = f => issueOpen(f) || issueDone(f);
const ORDER = { file: (a, b) => String(a.file || "").localeCompare(String(b.file || ""), "ko") || (a.page || 0) - (b.page || 0), date: (a, b) => String(a.start).localeCompare(String(b.start)) || String(a.content || "").localeCompare(String(b.content || ""), "ko"), name: (a, b) => String(a.content || "").localeCompare(String(b.content || ""), "ko") || String(a.start).localeCompare(String(b.start)) };
function FormList({ dirtyRef, compared, onReview, year, doc, pending, failed, by, canEdit, focusId, onPatch, onRemove, onAddBlank, rosterName }) {
  const [filter, setFilter] = useState("all");
  const [order, setOrder] = useState("file");
  const [q, setQ] = useState("");
  const [printing, setPrinting] = useState(false);
  // 왼쪽 목록에서 고른 확인서를 오른쪽에 펼쳐 보여요(학생별처럼 나눈 화면)
  const [selId, setSelId] = useState(focusId || "");
  const differences = useMemo(() => {
    const counts = new Map();
    for (const student of compared || []) {
      if (student.noNeis) continue;
      for (const line of student.lines || []) {
        const id = line.form?.formId;
        if (!id) continue;
        counts.set(id, (counts.get(id) || 0) + (line.issues.length ? 1 : 0));
      }
    }
    return counts;
  }, [compared]);
  useEffect(() => () => { dirtyRef.current = false; }, [dirtyRef]);
  const navRef = useRef(null);
  const detailRef = useRef(null);
  useEffect(() => { if (focusId) setSelId(focusId); }, [focusId]);
  const goToList = () => {
    const item = navRef.current?.querySelector('[aria-current="true"]');
    item?.focus({preventScroll:true});
    item?.scrollIntoView({block:"center"});
  };
  const choose = id => {
    if (!id) return;
    if (id !== sel?.id && dirtyRef.current && !window.confirm("저장하지 않은 수정 내용이 있습니다. 변경을 취소하고 다른 확인서를 열까요?")) return;
    if (id !== sel?.id) { dirtyRef.current = false; setEditing(null); }
    setSelId(id);
    requestAnimationFrame(() => {
      const target = detailRef.current;
      if (!target) return;
      target.focus({ preventScroll:true });
      if (target.getBoundingClientRect().top < 95 || window.matchMedia("(max-width: 1060px)").matches) target.scrollIntoView({block:"start"});
    });
  };
  const saved = useMemo(() => doc.forms.slice().sort(ORDER[order]), [doc.forms,order]);
  const both = [...saved, ...pending];
  const TEST = { all: () => true, todo: f => !isReviewed(f) && !autoOk(f), reviewed: f => isReviewed(f) || autoOk(f), memo: hasMemo, open: issueOpen, mismatch: f => differences.get(f.id) > 0 };
  const qq = q.trim();
  const hit = f => !qq || [f.content, f.file, f.place, f.start].some(v => String(v || "").includes(qq)) || f.rows.some(r => String(r.name || "").includes(qq));
  // 이름·날짜 변경으로 필터에서 빠지거나 동료가 원본을 지워도 작성 중인 카드는 보존한다.
  const [editing, setEditing] = useState(null);
  const pick = list => list.filter(f => f.id === editing?.id || (TEST[filter](f) && hit(f)));
  const shownPending = pick(pending.slice().sort(ORDER[order])), shownSaved = pick(saved);
  if (editing && !both.some(item => item.id === editing.id)) shownSaved.unshift(editing);
  const F = [["all", "전체"], ["todo", "확인 전"], ["reviewed", "확인 완료"], ["memo", "메모 있음"], ["open", "조치 전 메모"], ...(compared ? [["mismatch", "불일치"]] : [])].map(([k, l]) => [k, l, both.filter(TEST[k]).length]);
  const EMPTY_MSG = { mismatch: "불일치가 있는 확인서가 없습니다.", all: "찾는 확인서가 없어요.", todo: "확인 전인 확인서가 없어요.", reviewed: "확인 완료한 확인서가 없어요.", memo: "메모가 있는 확인서가 없어요.", open: "조치 전 메모가 없어요." };
    // 확인서 자체의 문제(오류 메모): '조치 전 메모'를 보고 있으면 조치 전만, 아니면 메모 있는 확인서 모두
  const memoForms = doc.forms.filter(filter === "open" ? issueOpen : hasMemo).sort(ORDER.date);
  const printMemos = async () => { setPrinting(true); try { await printCorrections({ year, forms: memoForms, done: [], title: filter === "open" ? "봉사활동 확인서 수정 요청(조치 전)" : "봉사활동 확인서 수정 요청", summary: true }); } finally { setPrinting(false); } };
  // 파일별: 같은 PDF 확인서끼리 묶어 머리에 파일 이름을 한 번만
  const groups = []; shownSaved.forEach(f => { const k = order === "file" ? f.file || "" : ""; const g = groups[groups.length - 1]; if (g && g.k === k) g.list.push(f); else groups.push({ k, list: [f] }); });
  if (shownPending.length) groups.unshift({ k:"저장 전", list:shownPending, pending:true });
  const visible = [...shownPending,...shownSaved];
  const sel = visible.find(f => f.id === (editing?.id || selId)) || visible[0];
  const current = visible.indexOf(sel);
  const selectedPending = shownPending.includes(sel);
  useEffect(() => {
    const nav = navRef.current;
    const row = nav?.querySelector('[aria-current="true"]');
    if (!row) return;
    const box = nav.getBoundingClientRect(), rect = row.getBoundingClientRect();
    if (rect.top < box.top || rect.bottom > box.bottom) nav.scrollTop += rect.top - box.top - 48;
  }, [sel?.id,order,filter,q]);
  // 검색·필터로 수정 중인 확인서가 목록 밖으로 밀리면 저장하지 않은 입력이 사라진다.
  const reportDirty = dirty => { dirtyRef.current = dirty; setEditing(dirty ? sel : null); };
  useEffect(() => { if (!sel) reportDirty(false); }, [!!sel]);
  return <>
    {failed.length > 0 && filter === "all" && <FailedPages failed={failed} canEdit={canEdit} onAddBlank={onAddBlank} />}
    {editing && <p className="kv-edit-note" role="status">수정한 내용을 저장하거나 취소하면 목록 검색과 필터를 다시 사용할 수 있습니다.</p>}
    <div className="kvc-listbar">
      <div className="kvc-tabs is-sub" role="tablist" aria-label="확인서 거르기">{F.map(([k, label, n]) => <button key={k} type="button" data-kdn-bare role="tab" aria-selected={filter === k} disabled={!!editing} onClick={() => setFilter(k)} title={k === "reviewed" ? "확인 완료로 누른 것 + 인식 확인 줄 없이 자동 확인된 것" : undefined}>{label}<em className={k === "open" && n ? "t-warn" : k === "reviewed" && n ? "t-ok" : ""}>{n}</em></button>)}</div>
      <label className="kvc-search kvc-fsearch"><Search size={14} aria-hidden="true" /><input disabled={!!editing} value={q} onChange={e => setQ(e.target.value)} placeholder="활동명 · 학생 · 파일 · 장소" aria-label="확인서 찾기" /></label>
      <div className="kvc-order" role="radiogroup" aria-label="정렬">{[["file", "파일별"], ["date", "날짜순"], ["name", "이름순"]].map(([k, l]) => <button key={k} type="button" data-kdn-bare role="radio" aria-checked={order === k} onClick={() => setOrder(k)} title={k === "file" ? "올린 PDF 파일별로 묶어 쪽 순서대로" : k === "name" ? "활동명 가나다순" : "시작일순"}>{l}</button>)}</div>
      <button type="button" data-kdn-bare className="kvt-btn" disabled={!memoForms.length || printing} onClick={printMemos} title="봉사 담당 선생님께 넘길 묶음: 첫 장에 수정이 필요한 확인서 목록, 뒤에 확인서마다 잘못된 부분(메모)과 확인서 사진. '조치 전 메모'를 고르면 조치 전만">{printing ? <Loader2 size={15} className="spin" /> : <Printer size={15} />} 확인서 수정 요청 PDF <em className="kvt-n">{memoForms.length}장</em></button>
    </div>
    {sel ? <div className="kvc-split">
      <nav ref={navRef} className="kvc-fnav" aria-label="확인서 목록">
        {groups.map((g, gi) => <div key={g.pending ? "pending" : gi} className="kvc-fgrp">
          <h4 className="kvc-fg" title={g.k}><FileText size={15} aria-hidden="true" /><span>{g.pending ? "검토 중 · 저장 전" : order === "file" ? (g.k || "파일 이름 없음").replace(/\.pdf$/i,"") : "저장한 확인서"}</span><em>{g.list.length}장</em></h4>
          {g.list.map(f => <FormItem key={f.id} form={f} on={sel === f} mismatch={differences.get(f.id)} withFile={order !== "file" || g.pending} onPick={() => choose(f.id)} />)}
        </div>)}
      </nav>
      <div className="kvc-detail" ref={detailRef} tabIndex={-1}>
        <div className="kv-doc-steps no-print">
          <button data-kdn-bare type="button" onClick={goToList}><ListChecks size={16}/>목록</button>
          <span aria-live="polite">{selectedPending ? "저장 전 · " : ""}{current+1} / {visible.length}장</span>
          {differences.get(sel.id) > 0 && <b className="kv-diff">나이스 불일치 {differences.get(sel.id)}건</b>}
          <button data-kdn-bare type="button" disabled={!current} onClick={() => choose(visible[current-1]?.id)} aria-label="이전 확인서"><ChevronLeft size={16}/>이전</button>
          <button data-kdn-bare type="button" disabled={current+1 === visible.length} onClick={() => choose(visible[current+1]?.id)} aria-label="다음 확인서">다음<ChevronRight size={16}/></button>
        </div>
        <FormCard key={sel.id} year={year} form={sel} isPending={selectedPending} by={by} canEdit={canEdit} onPatch={onPatch} onRemove={onRemove} rosterName={rosterName} onReview={selectedPending ? undefined : onReview} onDirty={reportDirty} pdfKey={pdfSource(sel,doc.pdfs).pdfKey} />
      </div>
    </div> : both.length > 0 && <div className="kvc-empty"><StickyNote size={20} /><b>{EMPTY_MSG[qq ? "all" : filter]}</b></div>}
  </>;
}

// 확인서 오류 메모: 종류(여러 개) + 내용, 쓴 사람·날짜, 조치 완료 표시. 학생별·인식 확인에서 줄을 확인해도 메모는 그대로이고, 조치 완료를 누르거나 수정본 확인서를 올려야 닫혀요. 메모는 확인서 고치기와 따로 바로 저장해요
function IssueNote({ issue, editing, canEdit, onEdit, onSave, onClose }) {
  const [tags, setTags] = useState(issue?.tags || []);
  const [text, setText] = useState(issue?.text || "");
  const [busy, setBusy] = useState(false);
  const initialIssue = useRef(issue);
  useEffect(() => { if (editing) { initialIssue.current = issue; setTags(issue?.tags || []); setText(issue?.text || ""); } }, [editing]); // eslint-disable-line react-hooks/exhaustive-deps
  const stamp = (t, who) => t ? `${new Date(t).toLocaleDateString("ko-KR", { month: "numeric", day: "numeric" })}${who ? ` · ${who}` : ""}` : "";
  const run = async patch => { setBusy(true); try { await onSave(patch, initialIssue.current); } finally { setBusy(false); } };
  if (editing) return <div className="kvc-issue is-edit">
    <div className="tags" role="group" aria-label="오류 종류">{ISSUE_TAGS.map(t => <button key={t} type="button" data-kdn-bare disabled={busy} aria-pressed={tags.includes(t)} onClick={() => setTags(v => v.includes(t) ? v.filter(x => x !== t) : [...v, t])}>{t}</button>)}</div>
    <textarea rows={2} readOnly={busy} value={text} onChange={e => setText(e.target.value)} placeholder="예: 종료일이 7월인데 실제 활동은 6월까지" aria-label="오류 메모 내용" />
    <div className="acts">
      {issue && <button type="button" data-kdn-bare className="kvc-btn" disabled={busy} onClick={() => run(null)}>메모 지우기</button>}
      <span className="sp" />
      <button type="button" data-kdn-bare className="kvc-btn" disabled={busy} onClick={onClose}>취소</button>
      <button type="button" data-kdn-bare className="kvc-btn is-main" disabled={busy || (!text.trim() && !tags.length)} onClick={() => run({ tags, text: text.trim() })}><Check size={15} /> 메모 저장</button>
    </div>
  </div>;
  if (!issue || (!issue.text && !issue.tags?.length)) return null;
  return <div className={`kvc-issue${issue.done ? " is-done" : ""}`}>
    <StickyNote size={16} aria-hidden="true" />
    <div className="body">
      {issue.tags?.length > 0 && <span className="tagline">{issue.tags.map(t => <i key={t}>{t}</i>)}</span>}
      {issue.text && <p>{issue.text}</p>}
      <small>{stamp(issue.at, issue.by)}{issue.done ? ` · 조치 완료 ${stamp(issue.doneAt, issue.doneBy)}${issue.fixFile ? ` · 수정본 '${issue.fixFile}'` : ""}` : ""}</small>
    </div>
    {canEdit && <div className="acts">
      <button type="button" data-kdn-bare className="kvt-btn sm" onClick={onEdit}><Pencil size={13} /> 고치기</button>
      <button type="button" data-kdn-bare className="kvt-btn sm" onClick={() => onSave({ ...issue, toggleDone: true })}>{issue.done ? "조치 풀기" : <><Check size={13} /> 조치 완료</>}</button>
    </div>}
  </div>;
}

// 100%는 창 너비 기준. 확대 전 보고 있던 부분이 가운데에 남도록 한다.
function PageView({src,alt,action}) {
  const [zoom,setZoom]=useState(100);
  const frame=useRef(null);
  const center=useRef(null);
  function changeZoom(value) {
    const el=frame.current;
    if (value===zoom) return;
    center.current=[(el.scrollLeft+el.clientWidth/2)/el.scrollWidth,(el.scrollTop+el.clientHeight/2)/el.scrollHeight];
    setZoom(value);
  }
  React.useLayoutEffect(()=>{
    const el=frame.current;
    if (!center.current) return;
    const [x,y]=center.current;
    el.scrollLeft=x*el.scrollWidth-el.clientWidth/2;
    el.scrollTop=y*el.scrollHeight-el.clientHeight/2;
  },[zoom]);
  return <>
    <div className="kvc-zoom">
      <button type="button" data-kdn-bare aria-label="축소" disabled={zoom<=50} onClick={()=>changeZoom(zoom-25)}><Minus size={17}/></button>
      <button type="button" data-kdn-bare title="너비 맞춤" aria-label={"너비 맞춤 · 현재 "+zoom+"%"} onClick={()=>changeZoom(100)}>{zoom}%</button>
      <button type="button" data-kdn-bare aria-label="확대" disabled={zoom>=300} onClick={()=>changeZoom(zoom+25)}><Plus size={17}/></button>
      {action}
    </div>
    <figure ref={frame} tabIndex={0} className="kv-page-scroll" aria-label={alt}>
      <img style={{width:zoom+"%"}} src={src} alt={alt}/>
    </figure>
  </>;
}

function CertificatePage({src,alt}) {
  const modal=useRef(null);
  const opener=useRef(null);
  const [expanded,setExpanded]=useState(false);
  React.useLayoutEffect(()=>{
    if (expanded) modal.current.showModal();
  },[expanded]);
  return <>
    <PageView src={src} alt={alt} action={<button ref={opener} type="button" data-kdn-bare
      className="kv-page-open" aria-haspopup="dialog" onClick={()=>setExpanded(true)}><Maximize2 size={16}/>크게 보기</button>}/>
    {expanded && <dialog ref={modal} aria-label="확인서 원본 크게 보기" className="kv-page-dialog"
      onClose={()=>{setExpanded(false);opener.current?.focus({preventScroll:true});}}>
      <strong>{alt}</strong>
      <PageView src={src} alt={alt} action={<button type="button" data-kdn-bare onClick={()=>modal.current.close()}><X size={17}/>닫기</button>}/>
    </dialog>}
  </>;
}

// 확인서 원본 한 쪽 전체: 저장된 PDF에서 그 쪽만 그려 보여요(통과·확인 완료한 확인서도)
// PDF가 열리지 않을 때도 저장된 머리글과 이 학생의 명단 줄을 볼 수 있다.
function FullPage({pdfKey,page,file,featured=false,fallback=null}) {
  const {viewer,upload,revision}=React.useContext(PdfContext);
  const [show,setShow]=useState(featured);
  const [attempt,retry]=React.useReducer(n=>n+1,0);
  const [state,setState]=useState(null);
  const key=JSON.stringify([pdfKey,page,revision,attempt]);
  const current=state?.key===key ? state : null;
  useEffect(()=>{
    if (!show || !pdfKey || !page) return;
    let alive=true;
    viewer.page(pdfKey,page).then(src=>{
      if (alive) setState({key,src});
    },e=>{
      if (alive) setState({key,error:e.message});
    });
    return ()=>{alive=false;};
  },[show,viewer,pdfKey,page,key]);

  const problem=!pdfKey ? "link" : !page ? "page" : current?.error;
  const message={
    link:"연결된 PDF 원본이 없습니다.",
    page:"원본에서 해당 쪽을 찾지 못했습니다.",
    read:"저장된 PDF를 불러오지 못했습니다.",
    render:"PDF 미리보기를 만들지 못했습니다.",
  }[problem];
  const status=message ? <div className="kv-pdf-status" role="status">
    <b>{message}</b>
    <div className="kv-pdf-actions">
      {!!pdfKey && !!page && <button type="button" className="kvt-btn" data-kdn-bare onClick={retry}>원본 다시 열기</button>}
      {upload && <button type="button" className="kvt-btn" data-kdn-bare onClick={upload}>PDF 다시 올리기</button>}
    </div>
    {fallback}
  </div> : <p className="kvc-fullpage-none" role="status"><Loader2 size={14} className="spin"/> 원본을 불러오는 중입니다.</p>;
  const alt=file+" "+page+"쪽 원본";
  if (featured) return <div className="kvc-preview">
    {current?.src ? <CertificatePage key={key} src={current.src} alt={alt}/> : status}
  </div>;
  if (!pdfKey || !page) return status;
  return <div className="kvc-fullpage">
    <button type="button" data-kdn-bare className="kvc-btn" aria-expanded={show} onClick={()=>{if(!show)retry();setShow(!show);}}><FileText size={15}/> {show ? "원본 쪽 접기" : `원본 쪽 전체 보기 · ${page}쪽`}</button>
    {show && (current?.src ? <figure><figcaption>{file} · {page}쪽</figcaption><img src={current.src} alt={alt}/></figure> : status)}
  </div>;
}

function SavedEvidence({year,formId,rowIndex}) {
  return <div className="kv-evidence">
    <span>저장된 확인서 사진</span>
    <OrigImg year={year} formId={formId} head alt="확인서 기간과 활동명"/>
    {rowIndex!=null && <OrigImg year={year} formId={formId} rowIndex={rowIndex} alt="확인서 학생 명단 줄"/>}
  </div>;
}

// 원본 열람과 재판독은 미리보기 전용이다. 확인한 한 줄만 별도로 저장한다.
function RelatedEvidence({year,neis,matches,pdfs,onOpen,onFiles,student,canEdit,disabled,roster,onLink}) {
  const {viewer,revision}=React.useContext(PdfContext);
  const [choice,choose]=useState("");
  const selected=matches.find(m=>m.form.id===choice) || matches[0];
  const {form,rowIndex,reason}=selected || {};
  const [pageChoice,setPageChoice]=useState(null);
  const src=form && pdfSource(form,pdfs,rowIndex);
  const otherPage=src?.page && pageChoice?.id===form.id && pageChoice.page!==src.page;
  if (otherPage) src.page=pageChoice.page;
  return <div className="kvt-d kv-related">
    {form && <figure className="ph">
      <figcaption className="kv-cert-title"><FileText size={15}/>{src.file || "관련 확인서"}{src.page ? " · "+src.page+"쪽" : ""}</figcaption>
      <FullPage {...src} featured fallback={!otherPage && form.hasImg && <SavedEvidence year={year} formId={form.id} rowIndex={rowIndex}/>}/>
    </figure>}
    <div className="cmp">
      <header><b>나이스 기록</b><span className="kvt-st t-info">확인서 미연결</span></header>
      <div className="kv-related-info">
        <b>{neis.content} · {neis.hours}시간</b>
        <span>{shortPeriod(neis.start,neis.end)}{neis.area && " · "+neis.area}</span>
      </div>
      {form ? <>
        <label>관련 확인서 {matches.length}장
          <select aria-label="관련 확인서 선택" value={form.id} onChange={e=>choose(e.target.value)}>
            {matches.map(({form:f,rowIndex:i})=><option key={f.id} value={f.id}>
              {shortPeriod(f.start,f.end)} · {f.content || "활동명 미인식"} · {f.file} {pdfSource(f,pdfs,i).page || "–"}쪽
            </option>)}
          </select>
        </label>
        {form.pages>1 && src.page>0 && <label>원본 쪽<select aria-label="찾아볼 원본 쪽" value={src.page}
          onChange={e=>setPageChoice({id:form.id,page:Number(e.target.value)})}>
          {Array.from({length:form.pages},(_,i)=>Number(form.page)+i).map(p=><option key={p} value={p}>{p}쪽</option>)}
        </select></label>}
        <p>{reason}</p>
        {canEdit ? <VolunteerLink key={JSON.stringify([form.id,src.pdfKey,src.page,revision,student.name,neis.start,neis.content])}
          form={form} student={student} roster={roster} src={src} viewer={viewer} disabled={disabled}
          renderStored={i=><OrigImg year={year} formId={form.id} rowIndex={i} alt="저장된 명단 줄"/>}
          onLink={(...args)=>onLink(neis,student,...args)} />
          : <p>원본에서 학생의 이름과 번호, 제외 표시를 확인하세요.</p>}
      </> : <p>저장된 같은 반 확인서에서 이 활동의 후보를 찾지 못했습니다. 올린 파일과 확인 대기 목록을 확인하세요.</p>}
      <div className="kv-pdf-actions">
        {form && <button type="button" data-kdn-bare className="kvt-btn" onClick={()=>onOpen(form.id)}>확인서 명단 열기</button>}
        <button type="button" data-kdn-bare className="kvt-btn" onClick={onFiles}>확인서 파일 보기</button>
      </div>
    </div>
  </div>;
}

// 나눈 화면 왼쪽 한 줄: 쪽 · 활동명(기간·반·인원) · 상태
function FormItem({ form, on, withFile, onPick, mismatch }) {
  const active = form.rows.filter(r => !r.struck && !isFillerName(r.name));
  const classes = [...new Set(active.map(r => r.cls).filter(Boolean))].sort((a, b) => a - b);
  const warn = form.rows.filter(r => needsCheck(r) || autoOut(r)).length;
  const cls = classes.length > 3 ? `${classes[0]}~${classes[classes.length - 1]}반` : classes.map(c => `${c}반`).join(" ");
  const st = periodWarning(form) ? <span className="kvc-chip is-warn">기간 확인</span>
    : warn ? <span className="kvc-chip is-warn">확인 {warn}</span>
    : issueOpen(form) ? <span className="kvc-chip is-memo">오류 메모</span>
    : form.reviewed ? <span className="kvc-chip is-ok"><Check size={12} strokeWidth={2.8} /> 인식 확인</span>
    : autoOk(form) ? <span className="kvc-chip is-auto"><Check size={12} strokeWidth={2.8} /> 자동 확인</span> : null;
  return <button type="button" data-kdn-bare className={`kvc-fi${on ? " is-on" : ""}`} aria-current={on ? "true" : undefined} onClick={onPick}>
    <span className="pg">{form.page ? `${form.page}쪽` : "–"}</span>
    <span className="nm">{form.content || "활동명 없음"}<small>{shortPeriod(form.start,form.end) || "날짜 미입력"} · {withFile && form.file ? `${form.file.replace(/\.pdf$/i, "")} · ` : ""}{cls || `${active[0]?.grade || "?"}학년`} · {active.length}명</small></span>
    <span className="st">{mismatch > 0 ? <b className="kv-diff">불일치 {mismatch}건</b> : null}{st}{issueOpen(form) && warn ? <span className="kvc-chip is-memo" title="오류 메모">메모</span> : null}</span><ChevronRight size={15} aria-hidden="true"/>
  </button>;
}

function FormCard({ onDirty = null, onReview = null, year, form, isPending = false, by = "", canEdit, onPatch, onRemove, rosterName = () => "", pdfKey = "" }) {
  const [noteEdit, setNoteEdit] = useState(false);
  // 저장된 확인서는 고치는 동안 이 카드 안에서만 바꾸고(입력이 바로바로), '저장'을 눌러야 저장소에 넣어요
  const [draft, setDraft] = useState(null);
  const [saving, setSaving] = useState(false);
  const [collision, setCollision] = useState(null);
  const base = form;
  if (!isPending && draft) form = draft.value;
  const dirty = !isPending && !!draft;
  useEffect(() => { onDirty?.(dirty || noteEdit); }, [dirty, noteEdit]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!dirty) return; const stop = e => { e.preventDefault(); e.returnValue = ""; }; window.addEventListener("beforeunload", stop); return () => window.removeEventListener("beforeunload", stop); }, [dirty]);
  const change = fn => isPending ? onPatch(base.id, fn, true) :
    setDraft(d => ({ initial: d?.initial || base, value: fn(d?.value || base) }));
  const commit = async () => {
    if (!draft || saving) return;
    setSaving(true);
    try {
      const ok = await onPatch(base.id, latest => mergeVolunteerForm(draft.initial, draft.value, latest), false, [], setCollision);
      if (ok) {
        setCollision(null);
        // 저장을 누른 뒤 입력한 값은 다음 저장의 초안으로 남긴다.
        setDraft(current => !current || current === draft ? null : { initial: draft.value, value: current.value });
      }
    } finally { setSaving(false); }
  };
  const conflictField = collision?.field;
  const describe = value => value === true ? "예" : value === false ? "아니요" : value == null || value === "" ? "없음" : String(value);
  const resolveField = useMine => {
    const { index, key, value } = conflictField;
    const update = f => index === null ? { ...f, [key]: value } :
      { ...f, rows: f.rows.map((row, i) => i === index ? { ...row, [key]: value } : row) };
    setDraft(d => ({ initial: update(d.initial), value: useMine ? d.value : update(d.value) }));
    setCollision(null);
  };
  const active = form.rows.filter(r => !r.struck && !isFillerName(r.name));
  const warn = form.rows.filter(needsCheck).length;
  // 펼친 카드는 문제 있는 줄만 먼저 보여 줘요(명단 전체는 버튼으로)
  const [allRows, setAllRows] = useState(false);
  const isProb = r => needsCheck(r) || autoOut(r);
  const probN = form.rows.filter(isProb).length;
  const probKinds = KIND.filter(([k]) => k !== "all" && k !== "done").map(([k, t]) => [t, form.rows.filter(r => isProb(r) && kindOf(r) === k).length]).filter(([, n]) => n);
  const showImg = isPending || form.hasImg;
  const set = (patch) => change(f => ({ ...f, ...patch }));
  const setRow = (i, patch) => change(f => ({ ...f, rows: f.rows.map((r, j) => j === i ? { ...r, ...patch, warn: (r.warn || []).filter(k => !(k in patch)) } : r) }));
  const ro = !canEdit;
  const classes = [...new Set(active.map(r => r.cls).filter(Boolean))].sort((a, b) => a - b);
  // 메모는 고치는 중인 내용(draft)과 상관없이 저장소의 확인서에 바로 넣어요
  const saveIssue = async (patch, expected) => {
    const now = Date.now();
    const ok = await onPatch(base.id, f => {
      const previous = patch?.toggleDone ? base.issue : expected;
      if (!sameVolunteerData(previous, f.issue)) throw new VolunteerConflict("동료가 수정한 메모가 있습니다. 입력한 내용을 복사한 뒤 메모를 다시 열어 주세요.");
      if (!patch) { const { issue: _gone, ...rest } = f; return rest; }
      if (patch.toggleDone) { const done = !base.issue?.done; return { ...f, issue: { ...f.issue, done, doneAt: done ? now : null, doneBy: done ? by : "", fixFile: "" } }; }
      return { ...f, issue: { ...(f.issue || {}), tags: patch.tags, text: patch.text, at: now, by, done: false, doneAt: null, doneBy: "" } };
    }, isPending);
    if (ok !== false) setNoteEdit(false);
  };
  const issue = base.issue;
  // 확인 완료: 이 확인서를 다 봤다는 표시(바로 저장, 고치는 중인 내용과 따로)
  const toggleReviewed = () => {
    const desired = base.reviewed ? null : { at: Date.now(), by };
    return onPatch(base.id, latest => setVolunteerReviewed(base, latest, desired), isPending);
  };
  const rnOf = r => { if (r.struck || !r.grade || !r.cls || !r.no || isFillerName(r.name)) return ""; const rn = rosterName(r.grade, r.cls, r.no); return rn && !sameName(rn, r.name) ? rn : ""; };
  const offRows = form.rows.map((r, i) => [r, i]).filter(([r]) => rnOf(r));
  const toRoster = idx => change(f => ({ ...f, rows: f.rows.map((r, j) => idx.includes(j) && rnOf(r) ? applyRosterName(r, rnOf(r)) : r) }));
  const rv = base.reviewed;
  return <article className={`kvc-card is-detail${warn ? " has-warn" : ""}${dirty ? " is-dirty" : ""}`}>
    <header>
      <div className="kvc-card-t">
        <span className="c-nm" title={form.content || ""}>{form.content || <i className="mu">활동명을 읽지 못했어요</i>}</span>
        <span className="c-fl" title={form.file ? `${form.file} · ${form.page}쪽` : undefined}>{form.file ? <>{form.file.replace(/\.pdf$/i, "")}<i> · {form.page}쪽</i></> : "–"}</span>
        <span className="c-dt" title={volunteerPeriod(form.start, form.end)}>{shortPeriod(form.start, form.end) || "–"}</span>
        <span className="c-cl">{active[0]?.grade || "?"}학년 {classes.length > 3 ? `${classes[0]}~${classes[classes.length - 1]}반` : classes.map(c => `${c}반`).join(" ")}</span>
        <span className="c-n">{active.length}<small>명</small></span>
        <span className="c-st">{warn > 0 && <span className="kvc-chip is-warn">확인 {warn}</span>}{dirty && <span className="kvc-chip is-info">저장 안 함</span>}{issueOpen(base) && <span className="kvc-chip is-memo">오류 메모</span>}{rv && <span className="kvc-chip is-ok" title={`${new Date(rv.at).toLocaleString("ko-KR")}${rv.by ? ` · ${rv.by}` : ""}`}><Check size={12} strokeWidth={2.8} /> 확인 완료</span>}{!warn && !dirty && !issueOpen(base) && !rv && (autoOk(base) ? <span className="kvc-chip is-auto" title="인식 확인 줄이 없어 읽은 그대로 맞아요"><Check size={12} strokeWidth={2.8} /> 자동 확인</span> : <span className="none">–</span>)}</span>
      </div>
      {canEdit && <div className="kvc-cacts">
      {canEdit && <button type="button" data-kdn-bare className={`kvc-done${rv ? " is-on" : ""}`} aria-pressed={!!rv} onClick={toggleReviewed} title={rv ? "확인 완료 풀기" : "이 확인서를 다 봤어요"}><Check size={14} strokeWidth={2.6} /> {rv ? "확인 완료" : "확인 완료로"}</button>}
      {canEdit && <button type="button" data-kdn-bare className={`kvc-icon${issueOpen(base) ? " is-memo" : ""}`} aria-pressed={noteEdit} onClick={() => setNoteEdit(v => !v)} aria-label="이 확인서 오류 메모" title="오류 메모"><StickyNote size={15} /></button>}
      {canEdit && <button type="button" data-kdn-bare className="kvc-icon" onClick={() => onRemove(form.id, isPending)} aria-label="이 확인서 지우기" title="지우기"><Trash2 size={15} /></button>}
      </div>}
    </header>
    {periodWarning(form) && <p className="kvc-issue" role="status"><AlertTriangle size={16} aria-hidden="true" />{periodWarning(form)}</p>}
    <IssueNote issue={issue} editing={noteEdit} canEdit={canEdit} onEdit={() => setNoteEdit(true)} onClose={() => setNoteEdit(false)} onSave={saveIssue} />
    <div className="kvc-card-b">
      <div className={`kvc-head2${form.preview || form.hasImg ? " has-img" : ""}`}>{form.preview ? <img className="kvc-preview" src={form.preview} alt="확인서 머리 부분 원본" /> : form.hasImg ? <OrigImg year={year} formId={form.id} head alt="확인서 머리 부분 원본" /> : null}
      <table className="kvc-fields"><tbody>
        <tr><th>활동 내용</th><td colSpan={3}><input disabled={ro} value={form.content} onChange={e => set({ content: e.target.value })} /></td></tr>
        <tr><th>시작일자</th><td><input type="date" disabled={ro} value={form.start} onChange={e => set({ start: e.target.value })} /></td><th>종료일자</th><td><input type="date" disabled={ro} value={form.end} onChange={e => set({ end: e.target.value })} /></td></tr>
        <tr><th>영역구분</th><td><select disabled={ro} value={form.areaMode || "auto"} onChange={e => set({ areaMode: e.target.value })} title="반 전체가 받는 봉사활동 사전교육·소양교육 등은 자율·자치활동, 나머지는 해당없음"><option value="auto">자동 · {CLASS_WIDE_HINT(form)}</option><option value="in">자율·자치활동</option><option value="none">해당없음</option></select></td><th>장소</th><td><input disabled={ro} value={form.place} onChange={e => set({ place: e.target.value })} /></td></tr>
      </tbody></table></div>
      {!isPending && <FullPage pdfKey={pdfKey || form.pdfKey} page={form.page} file={form.file} />}
      {probN > 0 && <div className="kvc-prob">
        <b>인식 확인 {probN}줄</b>
        {probKinds.map(([t, n]) => <span key={t} className="kvc-chip is-warn">{t} {n}</span>)}
        {!isPending && onReview && <button type="button" data-kdn-bare className="kvt-btn sm" onClick={() => onReview(form.id)}>확인 대기에서 보기<ChevronRight size={14} aria-hidden="true" /></button>}
        <button type="button" data-kdn-bare className="kvc-link" aria-pressed={allRows} onClick={() => setAllRows(v => !v)}>{allRows ? `문제 ${probN}줄만 보기` : `전체 명단 ${form.rows.filter(r => !isFillerName(r.name)).length}줄 보기`}</button>
      </div>}
      <div className="kvc-table-wrap"><table className="kvc-rows">
        <thead><tr>{showImg && <th className="img">원본</th>}<th>학년</th><th>반</th><th>번호</th><th className="nm">이름</th><th>시간</th><th>제외</th><th>확인</th></tr></thead>
        <tbody>{form.rows.map((row, i) => isFillerName(row.name) || (probN > 0 && !allRows && !isProb(row)) ? null : <tr key={i} className={row.struck ? "is-struck" : ""}>
          {showImg && <td className="img">{isPending ? (row.crop && <RowShot src={row.crop} />) : <OrigImg year={year} formId={form.id} rowIndex={i} />}</td>}
          {["grade", "cls", "no"].map(k => <td key={k} className={!row.checked && row.warn?.includes(k) ? "is-warn" : ""}><input inputMode="numeric" disabled={ro} value={row[k] ?? ""} onChange={e => setRow(i, { [k]: Number(e.target.value.replace(/\D/g, "")) || null })} aria-label={FIELD_LABEL[k]} /></td>)}
          <td className={!row.checked && row.warn?.includes("name") ? "is-warn" : ""}><input disabled={ro} value={row.name} onChange={e => setRow(i, { name: e.target.value })} aria-label="이름" />{row.fixed && <small className="fix" title="명단과 이름이 같거나 한 글자만 달라 명단대로 고쳤어요">명단대로 고침{row.movedFrom || row.readName ? ` · 읽은 값 ${[row.movedFrom, row.readName].filter(Boolean).join(" ")}` : ""}</small>}{!ro && rnOf(row) ? <button type="button" data-kdn-bare className="kvc-rn" onClick={() => toRoster([i])} title="이 반·번호의 전산 명단 이름으로 고쳐요">전산: {rnOf(row)}</button> : row.warn?.includes("name") && row.rosterName && <small className="fix" title="이 반·번호의 명단 이름">명단: {row.rosterName}</small>}</td>
          <td className={!row.checked && row.warn?.includes("hours") ? "is-warn" : ""}><input inputMode="numeric" disabled={ro} value={row.hours ?? ""} onChange={e => { const t = e.target.value.replace(/[^\d.]/g, ""); const v = t === "" ? null : Number(t); setRow(i, { hours: v, ...(v === 0 ? { struck: true, autoStruck: "0시간" } : {}) }); }} aria-label="시간" /></td>
          <td><input type="checkbox" disabled={ro} checked={!!row.struck} onChange={e => setRow(i, { struck: e.target.checked })} aria-label="제외(실적에서 빼기)" title="줄 그어 지웠거나 실적에서 뺄 학생" />{row.autoStruck && row.struck && <small className="fix">자동</small>}</td>
          <td>{row.checked ? <button type="button" data-kdn-bare className="kvc-ok is-on" disabled={ro} onClick={() => setRow(i, { checked: false })} title="인식값 확인 취소"><Check size={12} /> 확인 완료</button>
            : needsCheck(row) ? <button type="button" data-kdn-bare className="kvc-ok" disabled={ro} onClick={() => change(f => ({ ...f, rows: f.rows.map((r, j) => j === i ? { ...r, checked: true } : r) }))} title="표시된 인식값으로 이 행을 확인합니다.">{reviewAction(row)}</button> : null}</td>
        </tr>)}</tbody>
      </table></div>
      {canEdit && offRows.length > 1 && <button type="button" data-kdn-bare className="kvc-link" onClick={() => toRoster(offRows.map(([, i]) => i))}>이름이 전산 명단과 다른 {offRows.length}줄 모두 전산 이름으로</button>}
      {canEdit && <button type="button" data-kdn-bare className="kvc-link" onClick={() => change(f => ({ ...f, rows: [...f.rows, { grade: f.rows[0]?.grade || null, cls: null, no: null, name: "", hours: f.rows[0]?.hours || null, struck: false, warn: [] }] }))}>+ 학생 줄 더하기</button>}
      {canEdit && !isPending && <div className={`kvc-savebar${dirty ? " is-on" : ""}`}>
        {collision ? <div className="kvc-collision" role="alert">
          <strong>{collision.message}</strong>
          {conflictField && <div>
            <button type="button" data-kdn-bare className="kvc-btn" onClick={() => resolveField(false)}>최신값 선택 · {describe(conflictField.value)}</button>
            <button type="button" data-kdn-bare className="kvc-btn" onClick={() => resolveField(true)}>내 값 선택 · {describe((conflictField.index === null ? form : form.rows[conflictField.index])[conflictField.key])}</button>
          </div>}
        </div> : <span>{saving ? "확인서를 저장하고 있습니다." : dirty ? "고친 내용이 아직 저장되지 않았어요." : "고친 뒤 저장을 눌러 주세요."}</span>}
        <button type="button" data-kdn-bare className="kvc-btn" disabled={!dirty || saving} onClick={() => { setDraft(null); setCollision(null); }}>되돌리기</button>
        <button type="button" data-kdn-bare className="kvc-btn is-main" disabled={!dirty || saving || !!conflictField} onClick={commit}>{saving ? <Loader2 size={15} className="spin" /> : <Check size={15} />} 저장</button>
      </div>}
    </div>
  </article>;
}

const CSS = `
.kvf{display:grid;gap:8px}.kvf-sum{display:flex;flex-wrap:wrap;gap:6px 18px;margin:0;padding:0 2px;font-size:14px;color:var(--kdn-ink-soft)}.kvf-sum b{color:var(--kdn-ink);font-size:15px}.kvf-sum .is-warn b{color:#b45309}
.kvf-acts{display:flex;align-items:center;justify-content:center;gap:6px}
.kvn{display:grid;gap:14px}.kvn-g h4{margin:0 0 8px;font-size:15px}.kvn-g h4 small{margin-left:6px;font-size:13px;font-weight:600;color:var(--kdn-muted)}
.kvc{display:grid;gap:12px;font-variant-numeric:tabular-nums}
.kvc-listbar{display:flex;flex-wrap:wrap;align-items:center;gap:8px 14px}
.kvc-listbar .hint{display:inline-flex;align-items:center;gap:6px;font-size:13px;color:var(--kdn-muted,#8a8f99)}
.kvc-chip.is-memo{background:#fff1d6;color:#94560a}
.kvl-h button{padding:0;border:0;background:transparent;color:inherit;font:inherit;cursor:pointer;text-decoration:underline;text-decoration-color:transparent;text-underline-offset:3px;transition:text-decoration-color .15s}.kvl-h button:hover{text-decoration-color:currentColor}.kvl-h button[aria-pressed="true"]{color:#c2410c;text-decoration-color:currentColor}
.kvc-order{display:inline-flex;gap:2px;padding:3px;margin-left:auto;border:1px solid var(--kdn-line,#e7e5e0);border-radius:10px;background:var(--kdn-surface,#fff)}
.kvc-order button{padding:5px 12px;border:0;border-radius:7px;background:transparent;color:var(--kdn-ink-soft,#5b606b);font:inherit;font-size:13px;font-weight:700;cursor:pointer;transition:background-color .15s}
.kvc-order button[aria-checked="true"]{background:#17181d;color:#fff}.kvc-order button:not([aria-checked="true"]):hover{background:var(--kdn-surface-2,#f6f5f3)}
.kvc-done{display:inline-flex;align-items:center;gap:4px;height:30px;padding:0 10px;border:1px solid var(--kdn-line,#e2dfd8);border-radius:8px;background:var(--kdn-surface,#fff);color:var(--kdn-ink-soft,#5b606b);font:inherit;font-size:13px;font-weight:800;white-space:nowrap;cursor:pointer;transition:background-color .15s,transform .1s}
.kvc-done:hover{background:#e3f4ea;color:#0f6b41}.kvc-done:active{transform:scale(.97)}
.kvc-done.is-on{border-color:#a9dcc0;background:#e3f4ea;color:#0f6b41}
.kvc-rn{display:block;margin:3px auto 0;padding:1px 8px;border:1px solid #9fc3f0;border-radius:6px;background:#eef5fe;color:#1f5fae;font:inherit;font-size:12.5px;font-weight:800;white-space:nowrap;cursor:pointer;transition:background-color .15s}.kvc-rn:hover{background:#dcebfd}
[data-kd-ui="dark"] .kvc-order button[aria-checked="true"]{background:#e8e6e1!important;color:#17181d!important}
[data-kd-ui="dark"] .kvc-done.is-on,[data-kd-ui="dark"] .kvc-done:hover{background:#163526!important;border-color:#2b6a48!important;color:#86e0ae!important}
[data-kd-ui="dark"] .kvc-rn{background:#172a42!important;border-color:#2f5584!important;color:#9cc6f5!important}
.kvc-icon.is-memo{color:#b45309}.kvc-icon[aria-pressed="true"]{background:color-mix(in srgb,#d97706 14%,transparent);color:#b45309}
.kvc-issue{display:flex;align-items:flex-start;gap:10px;margin:0 12px 12px;padding:10px 12px;border:1px solid #f0c98a;border-radius:10px;background:#fffaf0;color:var(--kdn-ink,#17181d)}
.kvc-issue>svg{flex:none;margin-top:3px;color:#b45309}
.kvc-issue .body{flex:1;min-width:0;display:grid;gap:4px}
.kvc-issue p{margin:0;font-size:16px;line-height:1.5;white-space:pre-wrap;overflow-wrap:anywhere}
.kvc-issue small{font-size:13px;color:var(--kdn-muted,#8a8f99)}
.kvc-issue .tagline{display:flex;flex-wrap:wrap;gap:4px}.kvc-issue .tagline i{font-style:normal;font-size:13px;font-weight:700;padding:1px 8px;border-radius:99px;background:#fde7c2;color:#8a4b08}
.kvc-issue .acts{display:flex;flex-wrap:wrap;gap:6px;flex:none}
.kvc-issue.is-done{border-color:var(--kdn-line,#e7e5e0);background:var(--kdn-surface-2,#f6f5f2)}
.kvc-issue.is-done>svg{color:#8a8f99}.kvc-issue.is-done .tagline i{background:var(--kdn-line,#e7e5e0);color:var(--kdn-ink-soft,#5b606b)}.kvc-issue.is-done p{color:var(--kdn-ink-soft,#5b606b)}
.kvc-issue.is-edit{display:grid;gap:8px}
.kvc-issue.is-edit .tags{display:flex;flex-wrap:wrap;gap:6px}
.kvc-issue.is-edit .tags button{height:30px;padding:0 12px;border:1px solid #f0c98a;border-radius:99px;background:#fff;color:#8a4b08;font:inherit;font-size:13px;font-weight:700;cursor:pointer;transition:background-color .15s,transform .1s}
.kvc-issue.is-edit .tags button:hover{background:#fff3df}.kvc-issue.is-edit .tags button:active{transform:scale(.97)}
.kvc-issue.is-edit .tags button[aria-pressed="true"]{background:#d97706;border-color:#d97706;color:#fff}
.kvc-issue.is-edit textarea{width:100%;box-sizing:border-box;padding:8px 10px;border:1px solid #f0c98a;border-radius:8px;background:#fff;color:var(--kdn-ink,#17181d);font:inherit;font-size:16px;line-height:1.5;resize:vertical}
.kvc-issue.is-edit .acts{display:flex;align-items:center;gap:6px}.kvc-issue.is-edit .acts .sp{flex:1}
[data-kd-ui="dark"] .kvc-issue{background:#2b2418!important;border-color:#6b4f22!important}
[data-kd-ui="dark"] .kvc-issue.is-done{background:#24262c!important;border-color:#3a3f4a!important}
[data-kd-ui="dark"] .kvc-issue .tagline i{background:#4a3818!important;color:#f5c77e!important}
[data-kd-ui="dark"] .kvc-issue.is-edit textarea,[data-kd-ui="dark"] .kvc-issue.is-edit .tags button:not([aria-pressed="true"]){background:#1d1f24!important;border-color:#5c4523!important;color:#f3e6cf!important}
[data-kd-ui="dark"] .kvc-chip.is-memo{background:#4a3818!important;color:#f5c77e!important}
.kvc-bar{display:flex;flex-wrap:wrap;align-items:center;gap:8px 10px;padding:8px 10px;border:1px solid var(--kdn-line,#e7e5e0);border-radius:14px;background:var(--kdn-surface,#fff)}
.kvc-bar .sp{flex:1}
.kvc-tabs{display:inline-flex;gap:2px;padding:3px;border-radius:11px;background:var(--kdn-surface-2,#f3f2ef)}
.kvc-tabs button{display:inline-flex;align-items:center;gap:6px;height:34px;padding:0 12px;border:0;border-radius:9px;background:transparent;color:var(--kdn-ink-soft,#5b606b);font:inherit;font-size:14px;font-weight:700;cursor:pointer;transition:background-color .15s,color .15s}
.kvc-tabs button:hover:not([aria-selected="true"]){color:var(--kdn-ink,#17181d)}
.kvc-tabs button[aria-selected="true"]{background:var(--kdn-surface,#fff);color:var(--kdn-ink,#17181d);box-shadow:0 1px 3px rgba(0,0,0,.12)}
.kvc-tabs em{display:inline-grid;place-items:center;min-width:20px;height:20px;padding:0 6px;border-radius:99px;background:var(--kdn-line,#e7e5e0);color:var(--kdn-ink-soft);font-style:normal;font-size:12px;font-weight:800;font-family:var(--kdn-num-font,inherit)}
.kvc-tabs em.t-warn{background:#fff1d6;color:#94560a}.kvc-tabs em.t-ok{background:#e3f4ea;color:#0f6b41}
[data-kd-ui="dark"] .kvc-tabs button[aria-selected="true"]{background:#3a3f4a!important;color:#fff!important}
.kvc-bar{gap:10px 12px;padding:8px}
.kvc-bar>.kvc-tabs{gap:4px;padding:4px;background:var(--kdn-surface-2,#f3f2ef);border:1px solid var(--kdn-line,#e7e5e0)}
.kvc-bar>.kvc-tabs button{height:38px;padding:0 14px;font-size:14.5px;font-weight:800}
.kvc-bar>.kvc-tabs button:hover:not([aria-selected="true"]){background:color-mix(in srgb,var(--kdn-ink,#17181d) 6%,transparent)}
.kvc-bar>.kvc-tabs button[aria-selected="true"]{background:#17181d;color:#fff;box-shadow:0 2px 6px rgba(0,0,0,.18)}
.kvc-bar>.kvc-tabs button[aria-selected="true"] em{background:rgba(255,255,255,.18);color:#fff}
.kvc-bar>.kvc-tabs button[aria-selected="true"] em.t-warn{background:#f59e0b;color:#1f1300}
.kvc-bar>.sp{flex:0 0 100%;height:1px;background:var(--kdn-line,#e7e5e0)}
.kvc-bar>.kvc-acts{margin-left:auto}
[data-kd-ui="dark"] .kvc-bar>.kvc-tabs{background:#1b1d22!important;border-color:#30333b!important}
[data-kd-ui="dark"] .kvc-bar>.kvc-tabs button[aria-selected="true"]{background:#ece9e2!important;color:#17181d!important}
[data-kd-ui="dark"] .kvc-bar>.kvc-tabs button[aria-selected="true"] em{background:rgba(0,0,0,.12)!important;color:#17181d!important}
.kvc-acts{display:flex;flex-wrap:wrap;align-items:center;gap:6px}
.kvc-pair{display:inline-flex;align-items:center;gap:2px}.kvc-pair.is-join{gap:6px}
.kvc-help{display:grid;place-items:center;width:30px;height:36px;border:0;border-radius:9px;background:transparent;color:var(--kdn-muted,#8a8f99);cursor:pointer}.kvc-help:hover,.kvc-help[aria-expanded="true"]{color:#c2410c;background:color-mix(in srgb,#d9561a 10%,transparent)}
.kvc-classbar{display:flex;flex-wrap:wrap;align-items:center;gap:8px 12px;padding:10px 12px;border:1px solid var(--kdn-line,#e7e5e0);border-radius:14px;background:var(--kdn-surface,#fff)}
.kvc-grade{display:inline-flex;gap:2px;padding:3px;border-radius:10px;background:var(--kdn-surface-2,#f3f2ef)}
.kvc-grade button{height:32px;padding:0 12px;border:0;border-radius:8px;background:transparent;color:var(--kdn-ink-soft);font:inherit;font-size:14px;font-weight:700;cursor:pointer}
.kvc-grade button[aria-checked="true"]{background:var(--kdn-ink,#17181d);color:var(--kdn-surface,#fff)}
.kvc-cls{display:flex;flex-wrap:wrap;gap:6px}
.kvc-cls button{display:grid;justify-items:center;align-content:center;gap:1px;min-width:68px;height:48px;padding:0 10px;border:1px solid var(--kdn-control-line,var(--kdn-line,#e2dfd8));border-radius:10px;background:var(--kdn-surface,#fff);color:var(--kdn-ink);font:inherit;cursor:pointer;transition:background-color .15s,border-color .15s,transform .1s}
.kvc-cls button b{font-size:14.5px;font-weight:800}
.kvc-cls button small{display:inline-flex;align-items:center;gap:2px;font-size:12px;font-weight:800;white-space:nowrap}
.kvc-cls button.s-bad small{color:#b42318}.kvc-cls button.s-warn small{color:#94560a}.kvc-cls button.s-pass small{color:#0f6b41}.kvc-cls button.s-none small{color:var(--kdn-muted,#8a8f99);font-weight:700}
.kvc-cls button.s-bad{border-color:#f3b7b0}.kvc-cls button.s-warn{border-color:#f0cf95}.kvc-cls button.s-pass{background:#f1faf4;border-color:#b5dfc4}
.kvc-cls button:hover:not([aria-checked="true"]){background:var(--kdn-surface-2,#f6f5f2)}.kvc-cls button:active{transform:scale(.97)}
.kvc-cls button[aria-checked="true"]{background:var(--kdn-ink,#17181d);border-color:var(--kdn-ink,#17181d);color:var(--kdn-surface,#fff)}
.kvc-cls button[aria-checked="true"].s-bad small{color:#ffb4ab}.kvc-cls button[aria-checked="true"].s-warn small{color:#fcd38d}.kvc-cls button[aria-checked="true"].s-pass small{color:#86efac}.kvc-cls button[aria-checked="true"].s-none small{color:#b6b2aa}
[data-kd-ui="dark"] .kvc-cls button.s-pass:not([aria-checked="true"]){background:#13261b!important;border-color:#24553a!important}
[data-kd-ui="dark"] .kvc-cls button.s-pass small{color:#86efac!important}[data-kd-ui="dark"] .kvc-cls button.s-bad small{color:#ffb4ab!important}[data-kd-ui="dark"] .kvc-cls button.s-warn small{color:#fcd38d!important}
[data-kd-ui="dark"] .kvc-cls button[aria-checked="true"]{background:#ece9e2!important;border-color:#ece9e2!important;color:#17181d!important}
[data-kd-ui="dark"] .kvc-cls button[aria-checked="true"].s-pass small{color:#15803d!important}[data-kd-ui="dark"] .kvc-cls button[aria-checked="true"].s-bad small{color:#b42318!important}[data-kd-ui="dark"] .kvc-cls button[aria-checked="true"].s-warn small{color:#94560a!important}
@media (prefers-reduced-motion:reduce){.kvc-tabs button,.kvc-cls button{transition:none}}
.kvc-btn{display:inline-flex;align-items:center;gap:6px;height:36px;padding:0 14px;border:1px solid var(--kdn-control-line,var(--kdn-line,#dcd9d2));border-radius:10px;background:var(--kdn-surface,#fff);color:var(--kdn-ink,#17181d);font:inherit;font-size:14px;font-weight:700;cursor:pointer;transition:background .15s,transform .1s}
.kvc-btn:hover:not(:disabled){background:var(--kdn-surface-2,#f6f5f2)}.kvc-btn:active:not(:disabled){transform:translateY(1px)}
.kvc-btn:disabled{opacity:.45;cursor:default}
.kvc-btn.is-main{background:#d9561a;border-color:#d9561a;color:#fff}.kvc-btn.is-main:hover:not(:disabled){background:#c24a12}
.kvc-main{display:grid;grid-template-columns:300px minmax(0,1fr);gap:12px;align-items:start}
@media (max-width:1500px){.kvc-main{grid-template-columns:264px minmax(0,1fr)}}@media (max-width:860px){.kvc-main{grid-template-columns:1fr}}
.kvc-side{display:grid;gap:8px;min-width:0;box-sizing:border-box;padding:10px;border:1px solid var(--kdn-line,#e7e5e0);border-radius:14px;background:var(--kdn-surface,#fff);position:sticky;top:76px}
.kvc-search{box-sizing:border-box;min-width:0;display:flex;align-items:center;gap:6px;height:34px;padding:0 10px;border:1px solid var(--kdn-control-line,var(--kdn-line));border-radius:9px;color:var(--kdn-muted)}
.kvc-search input{flex:1;min-width:0;border:0;background:transparent;font:inherit;font-size:14px;color:var(--kdn-ink);outline:none}
.kvc-only{display:flex;align-items:center;gap:6px;height:32px;padding:0 10px;border:1px solid var(--kdn-line);border-radius:9px;background:transparent;color:var(--kdn-ink-soft);font:inherit;font-size:13px;font-weight:700;cursor:pointer}
.kvc-only select{flex:1;min-width:0;height:28px;border:0;background:transparent;color:inherit;font:inherit;font-size:13px;font-weight:700;cursor:pointer;outline:none}.kvc-only.is-on{background:#fff4e5;border-color:#f3c58a;color:#8a4b00}
.kvc-list{list-style:none;margin:0;padding:0;display:grid;gap:2px;max-height:min(62vh,620px);overflow:auto}
.kvc-list button{display:grid;grid-template-columns:28px minmax(0,1fr) auto 44px;align-items:center;gap:6px;width:100%;padding:7px 8px;border:0;border-radius:8px;background:transparent;color:var(--kdn-ink);font:inherit;font-size:14px;text-align:left;cursor:pointer}
.kvc-list button:hover{background:var(--kdn-surface-2,#f6f5f2)}
.kvc-list button[aria-current="true"]{background:color-mix(in srgb,#d9561a 12%,transparent);box-shadow:inset 0 0 0 1px color-mix(in srgb,#d9561a 40%,transparent)}
.kvc-list .no{color:var(--kdn-muted);font-weight:700;text-align:right}.kvc-list .nm{font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.kvc-list .hr{text-align:right;font-weight:800;font-family:var(--kdn-num-font,inherit);padding-left:8px;border-left:1px solid var(--kdn-line)}
.kvc-list .mk{display:inline-flex;gap:3px}
.kvc-list-h{display:grid;grid-template-columns:28px minmax(0,1fr) auto 44px;gap:6px;padding:0 8px 4px;border-bottom:1px solid var(--kdn-line);font-size:12px;font-weight:700;color:var(--kdn-muted)}.kvc-list-h span:first-child,.kvc-list-h span:last-child{text-align:right}
.kvc-list .st{display:inline-grid;place-items:center;min-width:20px;height:20px;padding:0 5px;border-radius:99px;font-size:12px;font-weight:800}
.st.is-bad{background:#fde8e6;color:#b42318}.st.is-flag{background:#fff1d6;color:#a15c00}.st.is-ok{background:#e3f4ea;color:#0f6b41}
.kvc-sheet{display:grid;gap:8px;min-width:0;padding:14px;border:1px solid var(--kdn-line,#e7e5e0);border-radius:14px;background:var(--kdn-surface,#fff)}
.kvc-sheet-h{display:flex;flex-wrap:wrap;align-items:center;gap:8px 12px;padding-bottom:10px;border-bottom:1px solid var(--kdn-line)}
.kvc-sheet-h h3{display:flex;align-items:center;gap:8px;margin:0;font-size:18px;font-weight:800;color:var(--kdn-ink)}.kvc-sheet-h h3 .who{padding:2px 9px;border-radius:7px;background:var(--kdn-surface-2,#f1f3f6);font-size:14px;font-weight:700;color:var(--kdn-ink-soft);font-variant-numeric:tabular-nums}.kvc-sheet-h h3 small{font-size:14px;font-weight:600;color:var(--kdn-muted)}
.kvc-sheet-h .tot{padding:2px 9px;border-radius:99px;background:var(--kdn-surface-2,#f1f3f6);font-size:13px;font-weight:700;color:var(--kdn-ink-soft);font-variant-numeric:tabular-nums}
.kvc-sheet-h .cmp{display:inline-flex;gap:6px;margin-left:auto}.kvc-sheet-h .cmp>span{padding:4px 10px;border-radius:8px;font-size:13.5px;font-weight:600;font-variant-numeric:tabular-nums}.kvc-sheet-h .cmp b{font-size:15px;font-weight:800}.kvc-sheet-h .cmp .k-f{background:color-mix(in srgb,#1f4fa3 9%,var(--kdn-surface,#fff));color:#1f4fa3}.kvc-sheet-h .cmp .k-n{background:color-mix(in srgb,#0e7c86 9%,var(--kdn-surface,#fff));color:#0b6870}.kvc-sheet-h .cmp .k-n.is-diff{background:#fde8e6;color:#b42318}
.kvc-table-wrap{overflow:auto;border:1px solid var(--kdn-line,#dcd9d2);border-radius:10px}
.kvc-table{width:100%;border-collapse:collapse;font-size:14px}
.kvc-table th{padding:8px 8px;background:color-mix(in srgb,#1f4fa3 7%,var(--kdn-surface,#fff));color:var(--kdn-ink);font-size:13px;font-weight:700;text-align:center;line-height:1.3;border-bottom:1px solid var(--kdn-line)}
.kvc-table td{padding:8px 8px;text-align:center;border-top:1px solid var(--kdn-line);color:var(--kdn-ink)}
.kvc-table :is(th,td)+:is(th,td){border-left:1px solid var(--kdn-line)}
.kvc-table td.d{white-space:nowrap;font-family:var(--kdn-num-font,inherit)}.kvc-table td.n{font-weight:800;font-family:var(--kdn-num-font,inherit)}
.kvc-table td.acc{color:#1f4fa3}.kvc-table td.ar{white-space:nowrap}.kvc-table td.ct{min-width:150px}.kvc-table td.pl{min-width:110px;word-break:keep-all}
.kvc-table td.none{padding:28px;color:var(--kdn-muted)}
.kvc-table tr.is-missing td,.kvc-table tr.is-id td,.kvc-table tr.is-name td{background:#fff1f0}.kvc-table tr.is-warn td{background:#fffaf0}.kvc-table tr.is-extra td{background:#f1f5fd}
.kvc-table td.x{box-shadow:inset 0 0 0 2px #f0b35a;background:#fff1d6!important;font-weight:700}
.kvc-table td.iss{min-width:92px}.kvc-table th,.kvc-table td{padding-left:6px!important;padding-right:6px!important}.kvc-table td.iss .kvc-chip{margin:1px}
.kvc-table small.diff{display:block;font-size:12px;font-weight:700;color:#b42318}
.kvc-chip{display:inline-flex;align-items:center;gap:4px;padding:2px 8px;border-radius:99px;font-size:12.5px;font-weight:800;white-space:nowrap;background:var(--kdn-surface-2);color:var(--kdn-ink-soft)}
.kvc-chip.is-ok{background:#e3f4ea;color:#0f6b41}.kvc-chip.is-warn{background:#fff1d6;color:#8a4b00}.kvc-chip.is-bad{background:#fde8e6;color:#b42318}.kvc-chip.is-info{background:#e8effc;color:#1f4fa3}
.kvc-note{margin:0;font-size:13.5px;line-height:1.55;color:var(--kdn-ink-soft)}
.kvc-empty{display:grid;justify-items:center;gap:8px;padding:40px 16px;color:var(--kdn-ink-soft);text-align:center}.kvc-empty b{font-size:16px;color:var(--kdn-ink)}
.kvc-drop{border:1.5px dashed var(--kdn-line);border-radius:14px;background:var(--kdn-surface)}.kvc-drop small{max-width:460px;font-size:14px;line-height:1.5}
.kvc-forms{display:grid;gap:10px}
.kvc-progress{display:grid;grid-template-columns:auto minmax(0,1fr) minmax(120px,240px) auto;align-items:center;gap:12px;padding:12px 14px;border:1px solid color-mix(in srgb,#d9561a 35%,var(--kdn-line));border-radius:12px;background:color-mix(in srgb,#d9561a 6%,var(--kdn-surface))}
.kvc-progress .t{display:grid}.kvc-progress .t b{font-size:14px}.kvc-progress .t small{font-size:13px;color:var(--kdn-ink-soft);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.kvc-progress .bar{height:8px;border-radius:99px;background:var(--kdn-surface-2);overflow:hidden}.kvc-progress .bar i{display:block;height:100%;background:#d9561a;transition:width .3s}
.kvc-link{margin-left:auto;padding:4px 8px;border:0;border-radius:7px;background:transparent;color:#c2410c;font:inherit;font-size:13px;font-weight:800;cursor:pointer;justify-self:start}.kvc-link:hover{background:color-mix(in srgb,#d9561a 10%,transparent)}
.kvc-alert{display:flex;align-items:center;gap:6px;margin:0;padding:8px 12px;border-radius:10px;background:#fff6e5;color:#8a4b00;font-size:13px}
.kvc-review-h{display:flex;flex-wrap:wrap;align-items:center;gap:8px}.kvc-review-h b{font-size:15px}.kvc-review-h .sp{flex:1}
.kvc-sub{margin:8px 0 0;font-size:14px;color:var(--kdn-ink-soft)}
.kvc-card{border:1px solid var(--kdn-line,#e7e5e0);border-radius:12px;background:var(--kdn-surface,#fff);overflow:hidden}
.kvc-flist{border:1px solid var(--kdn-line,#e7e5e0);border-radius:12px;background:var(--kdn-surface,#fff);overflow:hidden}
.kvc-flist .kvc-card{border:0;border-radius:0;border-top:1px solid var(--kdn-line,#eceae5)}.kvc-flist .kvc-cardhead+.kvc-card,.kvc-flist .kvc-fg+.kvc-card{border-top:0}
.kvc-flist .kvc-card:nth-of-type(even) .kvc-card-t{background:color-mix(in srgb,var(--kdn-surface-2,#f6f5f2) 45%,transparent)}
.kvc-flist .kvc-card.is-open{box-shadow:inset 0 0 0 2px color-mix(in srgb,#d9561a 55%,transparent)}.kvc-flist .kvc-card.is-open .kvc-card-t{background:color-mix(in srgb,#d9561a 6%,var(--kdn-surface,#fff))}
.kvc-fg{display:flex;align-items:center;gap:6px;margin:0;padding:9px 14px 7px;border-top:1px solid var(--kdn-line,#e7e5e0);background:var(--kdn-surface-2,#f6f5f2);font-size:13.5px;font-weight:700;color:var(--kdn-ink-soft)}
.kvc-fg span{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.kvc-fg em{margin-left:auto;font-style:normal;color:var(--kdn-ink);font-size:13.5px;font-weight:800;font-variant-numeric:tabular-nums}.kvc-fg.is-pend{background:#eef4fe;color:#1f4fa3}.kvc-fg.is-pend b{margin-left:0}
.kvc-fsearch{width:190px}.kvc-chip.is-auto{background:#eef7f1;color:#2f7a52;font-weight:700}
[data-kd-ui="dark"] .kvc-fg{background:#1d1f25!important;color:#b9bcc4!important}[data-kd-ui="dark"] .kvc-chip.is-auto{background:#173126!important;color:#8fd3ad!important}
.kvc-card.has-warn{border-color:#f3c58a}.kvc-card.is-dirty{box-shadow:0 0 0 2px color-mix(in srgb,#2457c5 45%,transparent)}
.kvc-collision{margin-right:auto;min-width:0;overflow-wrap:anywhere;font-size:14px}.kvc-collision div{display:flex;gap:8px;flex-wrap:wrap;margin-top:6px}.kvc-collision .kvc-btn{white-space:normal;max-width:100%;height:auto;min-height:32px;overflow-wrap:anywhere}
.kvc-savebar{position:sticky;bottom:8px;z-index:2;display:flex;align-items:center;justify-content:flex-end;gap:8px;padding:8px 10px;border:1px solid var(--kdn-line,#e7e5e0);border-radius:12px;background:var(--kdn-surface,#fff)}.kvc-savebar span{margin-right:auto;font-size:13.5px;color:var(--kdn-ink-soft)}.kvc-savebar.is-on{border-color:color-mix(in srgb,#2457c5 40%,var(--kdn-line));background:color-mix(in srgb,#2457c5 6%,var(--kdn-surface,#fff));box-shadow:0 6px 18px -10px rgba(16,24,40,.35)}.kvc-savebar.is-on span{color:#1f4fa3;font-weight:700}.kvc-card{scroll-margin-top:84px}.kvc-card.is-focus{box-shadow:0 0 0 2px #d9561a}
.kvc-edit{display:inline-grid;place-items:center;width:26px;height:26px;margin-left:4px;vertical-align:middle;border:0;border-radius:7px;background:transparent;color:var(--kdn-muted);cursor:pointer}.kvc-edit:hover{background:color-mix(in srgb,#d9561a 12%,transparent);color:#c2410c}
.kvc-hours{width:48px;height:30px;padding:0 4px;border:1px solid transparent;border-radius:7px;background:transparent;color:inherit;font:inherit;font-weight:800;text-align:center;font-family:var(--kdn-num-font,inherit)}.kvc-hours:hover{border-color:var(--kdn-line)}.kvc-hours:focus{border-color:#d9561a;outline:none;background:var(--kdn-surface)}
.kvc-card>header{display:flex;align-items:center;gap:4px;padding-right:6px}
.kvc-card-t,.kvc-cardhead{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,.55fr) 118px 104px 52px 150px;align-items:center;gap:0 12px;font-variant-numeric:tabular-nums}
.kvc-card-t{flex:1;min-width:0;padding:0 14px;min-height:46px;border:0;background:transparent;color:var(--kdn-ink);font:inherit;text-align:left;cursor:pointer;transition:background-color .15s}
.kvc-card-t:hover{background:color-mix(in srgb,#d9561a 4%,transparent)}
.kvc-card-t .c-nm{min-width:0;font-size:14.5px;font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.kvc-card-t .c-nm .mu{font-style:normal;font-weight:600;color:var(--kdn-muted)}
.kvc-card-t .c-fl{min-width:0;font-size:13px;color:var(--kdn-muted);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;text-align:center}.kvc-card-t .c-fl i{font-style:normal}
.kvc-card-t .src{font-size:13px;color:var(--kdn-muted);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.kvc-card-t .c-dt,.kvc-card-t .c-cl,.kvc-card-t .c-n{text-align:center;font-size:14px;font-weight:700;color:var(--kdn-ink-soft);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.kvc-card-t .c-n{color:var(--kdn-ink);font-weight:800}.kvc-card-t .c-n small{margin-left:1px;font-size:13px;font-weight:600;color:var(--kdn-muted)}
.kvc-card-t .c-st{display:flex;flex-wrap:wrap;justify-content:center;gap:4px}.kvc-card-t .c-st .none{color:var(--kdn-muted)}
.kvc-cacts{display:flex;align-items:center;justify-content:flex-end;gap:2px;width:178px;flex:none}
.kvc-cardhead{padding:8px 14px;border:0;border-bottom:1px solid var(--kdn-line,#e7e5e0);border-radius:0;background:color-mix(in srgb,#d9561a 7%,var(--kdn-surface,#fff));font-size:13px;font-weight:800;color:var(--kdn-ink-soft)}
.kvc-cardhead.has-acts{padding-right:198px}.kvc-cardhead span{text-align:center}.kvc-cardhead span:first-child{text-align:left}
[data-kd-ui="dark"] .kvc-cardhead{background:#221a15!important;color:#e9c3a4!important}
[data-kd-ui="dark"] .kvc-card-t:hover{background:rgba(255,255,255,.03)!important}
@media (max-width:900px){.kvc-cardhead{display:none}.kvc-card-t{display:flex;flex-wrap:wrap;gap:4px 10px}.kvc-card-t .c-nm{flex-basis:100%}.kvc-card>header{flex-wrap:wrap}.kvc-cacts{width:auto}}
.kvc-icon{display:grid;place-items:center;width:32px;height:32px;border:0;border-radius:8px;background:transparent;color:var(--kdn-muted);cursor:pointer}.kvc-icon:hover{background:#fde8e6;color:#b42318}
.kvc-card-b{display:grid;gap:10px;padding:0 14px 14px}
.kvc-head2{display:grid;gap:10px;align-items:start}.kvc-head2.has-img{grid-template-columns:minmax(0,440px) minmax(0,1fr)}@media (max-width:980px){.kvc-head2.has-img{grid-template-columns:1fr}}
.kvc-preview{width:100%;height:auto;border:1px solid var(--kdn-line);border-radius:8px}
.kvc-fields{width:100%;border-collapse:collapse;font-size:14px;border:1px solid var(--kdn-line)}
.kvc-fields th{width:90px;padding:6px 8px;background:color-mix(in srgb,#d9561a 7%,var(--kdn-surface));font-size:13px;font-weight:700;text-align:center;border:1px solid var(--kdn-line)}
.kvc-fields td{padding:4px;border:1px solid var(--kdn-line)}
.kvc-fields :is(input,select),.kvc-rows input:not([type=checkbox]){width:100%;height:32px;padding:0 8px;border:1px solid transparent;border-radius:6px;background:transparent;color:var(--kdn-ink);font:inherit;font-size:14px;box-sizing:border-box}
.kvc-fields :is(input,select):hover:not(:disabled),.kvc-rows input:hover:not(:disabled){border-color:var(--kdn-line)}
.kvc-fields :is(input,select):focus,.kvc-rows input:focus{border-color:#d9561a;outline:none;background:var(--kdn-surface)}
.kvr-step{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin:0 0 8px}
.kvr-step .pos{font-size:15px;font-variant-numeric:tabular-nums;min-width:56px;text-align:center}.kvr-step .pos em{font-style:normal;color:#c2410c}
.kvr-step select{height:32px;max-width:420px;padding:0 8px;border:1px solid var(--kdn-line);border-radius:7px;background:var(--kdn-surface);color:var(--kdn-ink);font:inherit;font-size:14px}
.kvc-clsprint{margin-left:auto}
.kvc-split{display:grid;grid-template-columns:minmax(250px,292px) minmax(0,1fr);gap:16px;align-items:start}
.kvc-fnav{position:sticky;top:76px;display:grid;gap:12px;max-height:calc(100vh - 96px);overflow:auto;padding:0 2px 2px 0}
.kvc-fgrp{border:1px solid var(--kdn-line);border-radius:12px;background:var(--kdn-surface);overflow:hidden}
.kvc-fnav .kvc-fg{display:grid;grid-template-columns:16px minmax(0,1fr) auto;align-items:start;gap:8px;margin:0;padding:11px 12px 10px;border-top:0;border-bottom:1px solid var(--kdn-line);background:color-mix(in srgb,#d9561a 6%,var(--kdn-surface));color:var(--kdn-ink);font-size:13.5px;font-weight:700;line-height:1.5;letter-spacing:.02em;word-break:keep-all}
.kvc-fnav .kvc-fg svg{margin-top:3px;color:#c2410c}
.kvc-fnav .kvc-fg span{overflow:visible;white-space:normal;text-overflow:clip;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.kvc-fnav .kvc-fg em{margin:0;padding:1px 8px;border-radius:999px;background:var(--kdn-surface);border:1px solid var(--kdn-line);font-size:13px;font-weight:700;color:var(--kdn-ink-soft)}
.kvc-fi{display:grid;grid-template-columns:36px minmax(0,1fr) auto;align-items:center;gap:8px;width:100%;padding:10px 12px 10px 8px;border:0;border-top:1px solid var(--kdn-line);background:transparent;color:var(--kdn-ink);font:inherit;text-align:left;cursor:pointer;transition:background-color .15s}
.kvc-fg+.kvc-fi{border-top:0}
.kvc-fi:hover{background:var(--kdn-surface-2,#f6f5f3)}
.kvc-fi.is-on{background:color-mix(in srgb,#d9561a 12%,var(--kdn-surface));color:#9a3412}
.kvc-fi .pg{font-size:13px;color:var(--kdn-ink-soft);text-align:center;font-variant-numeric:tabular-nums;letter-spacing:.02em}
.kvc-fi .nm{min-width:0;font-size:14.5px;font-weight:650;line-height:1.5;letter-spacing:.025em;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.kvc-fi .nm small{display:block;margin-top:3px;font-size:13px;font-weight:500;line-height:1.45;letter-spacing:.03em;word-spacing:.06em;color:var(--kdn-ink-soft);font-variant-numeric:tabular-nums;overflow:hidden;text-overflow:ellipsis}
.kvc-fi .st{display:flex;flex-direction:column;align-items:flex-end;gap:5px}
.kvc-detail{min-width:0}
.kvc-card.is-detail{margin:0}
.kvc-card.is-detail>header{align-items:flex-start;padding:10px 8px 8px 0;border-bottom:1px solid var(--kdn-line)}
.kvc-card.is-detail .kvc-card-t{display:flex;flex-wrap:wrap;align-items:center;gap:8px 18px;padding:4px 16px;line-height:1.45;cursor:default}
.kvc-card.is-detail .kvc-card-t:hover{background:transparent}
.kvc-card.is-detail .kvc-card-t .c-nm{flex-basis:100%;font-size:19px;white-space:normal;margin-bottom:2px}
.kvc-card.is-detail .kvc-card-t :is(.c-fl,.c-dt,.c-cl,.c-n){flex:none;text-align:left}
.kvc-card.is-detail .kvc-card-t .c-st{justify-content:flex-start}
.kvc-card.is-detail .kvc-cacts{width:auto}
.kvc-card.is-detail .kvc-card-b{padding:16px 16px 16px;gap:14px}
.kvc-card.is-detail .kvc-fields :is(th,td){padding-top:4px;padding-bottom:4px}
.kvc-card.is-detail .kvc-rows td{padding:6px 6px}
.kvc-card.is-detail .kvc-rows th:not(.img){width:56px}.kvc-card.is-detail .kvc-rows th.nm{width:auto;min-width:110px}.kvc-card.is-detail .kvc-rows input:not([type=checkbox]){padding:0 4px}
.kvc-card.is-detail .kvc-card-t:disabled{opacity:1;color:inherit}
@media (max-width:900px){.kvc-split{grid-template-columns:1fr}.kvc-fnav{position:static;max-height:360px}}
[data-kd-ui="dark"] .kvc-fnav .kvc-fg{background:rgba(217,86,26,.1)!important;color:#ede9e3!important}
[data-kd-ui="dark"] .kvc-fi.is-on{background:rgba(217,86,26,.2)!important;color:#fdba74!important}
.kvc-prob{display:flex;align-items:center;flex-wrap:wrap;gap:6px 8px;margin:0 0 8px;padding:8px 10px;border:1px solid #f3c98b;border-radius:9px;background:#fff7ea}
.kvc-prob>b{font-size:14px;color:#8a4b00}
.kvc-prob .kvc-link{margin-left:auto}
[data-kd-ui="dark"] .kvc-prob{background:rgba(245,158,11,.1)!important;border-color:rgba(245,158,11,.35)!important}
[data-kd-ui="dark"] .kvc-prob>b{color:#fcd34d!important}
.kvc-rows{width:100%;border-collapse:collapse;font-size:14px}
.kvc-rows th{padding:7px 6px;background:color-mix(in srgb,#d9561a 7%,var(--kdn-surface));font-size:13px;font-weight:700;border-bottom:1px solid var(--kdn-line)}
.kvc-rows td{padding:3px 4px;text-align:center;border-top:1px solid var(--kdn-line)}
.kvc-rows :is(th,td)+:is(th,td){border-left:1px solid var(--kdn-line)}
.kvc-rows input{text-align:center;font-family:var(--kdn-num-font,inherit)}
.kvc-rows th:not(.img){width:70px}.kvc-rows td.img{width:52%;padding:2px}.kvc-rows td.img img{display:block;max-width:100%;height:auto}
.kvc-rows td.is-warn{background:#fff1d6}
.kvc-rows tr.is-struck td:not(:last-child){opacity:.45;text-decoration:line-through}
.kvc-rows small.fix{display:block;font-size:12px;color:#8a4b00}
.kvc .spin{animation:kvc-spin 1s linear infinite}@keyframes kvc-spin{to{transform:rotate(360deg)}}
@media (prefers-reduced-motion:reduce){.kvc .spin{animation:none}.kvc-progress .bar i{transition:none}}
.kvc-inline{padding:0;border:0;background:transparent;color:#c2410c;font:inherit;font-weight:800;text-decoration:underline;text-underline-offset:3px;cursor:pointer}
.kvc-guide{display:grid;gap:14px;padding:16px 18px;border:1px solid var(--kdn-line,#e7e5e0);border-radius:14px;background:var(--kdn-surface,#fff)}
.kvc-guide header{display:flex;justify-content:space-between;align-items:center}.kvc-guide header b{font-size:16px;font-weight:800}
.kvc-path{display:flex;flex-wrap:wrap;align-items:center;gap:4px 6px;margin:0;font-size:15px;font-weight:700;color:var(--kdn-ink)}
.kvc-path svg{color:var(--kdn-muted)}.kvc-path em{margin-left:6px;font-style:normal;font-weight:600;color:var(--kdn-ink-soft)}
.kvc-guide-steps{display:grid;grid-template-columns:minmax(0,1.5fr) minmax(0,1fr) minmax(0,.62fr);gap:14px;margin:0;padding:0;list-style:none;align-items:start}
@media (max-width:980px){.kvc-guide-steps{grid-template-columns:1fr}}
.kvc-guide-steps>li{display:grid;gap:8px;align-content:start}
.kvc-guide-steps .hd{display:flex;align-items:flex-start;gap:8px;min-height:44px}
.kvc-guide-steps .num{flex:none;display:grid;place-items:center;width:26px;height:26px;border-radius:99px;background:#d9561a;color:#fff;font-size:13px;font-weight:800}
.kvc-guide-steps .hd b{font-size:14.5px;font-weight:700;line-height:1.5;padding-top:2px;text-wrap:pretty}
.kvc-guide-steps mark{background:none;color:#c2410c;font-weight:800}
.kvc-guide-steps img{display:block;max-width:100%;max-height:230px;width:auto;height:auto;object-fit:contain;border:1px solid var(--kdn-line);border-radius:8px;background:#fff}
.kvc-table tr:not(:hover) .kvc-edit{opacity:.35}
.kvc-table .pair{display:grid;gap:3px;text-align:left}.kvc-table .pair>span{display:flex;gap:6px;align-items:baseline;font-weight:600}
.kvc-table .pair em,.kvc-table .nh em{flex:none;padding:0 5px;border-radius:5px;background:var(--kdn-surface-2);color:var(--kdn-ink-soft);font-size:11.5px;font-style:normal;font-weight:700}
.kvc-table .pair .nv{color:#1f4fa3}.kvc-table .pair .nv em{background:#e3ecfa;color:#1f4fa3}
.kvc-table .pair>span{flex-wrap:wrap;font-size:13.5px}.kvc-table td.n .kvc-adopt{display:block;margin:3px auto 0}
.kvc-table mark{background:#ffe3b3;color:inherit;border-radius:3px;padding:0 2px;font-weight:800}
.kvc-table td.x{box-shadow:none!important;background:#fff8ec!important;font-weight:400}
.kvc-table .nh{display:flex;align-items:center;justify-content:center;gap:4px;margin-top:3px;color:#1f4fa3;font-size:13px;font-weight:800}
.kvc-adopt{justify-self:start;padding:2px 8px;border:1px solid #c9d7f0;border-radius:7px;background:var(--kdn-surface);color:#1f4fa3;font:inherit;font-size:12px;font-weight:800;cursor:pointer}.kvc-adopt:hover{background:#e3ecfa}

.flag-box{display:inline-grid;justify-items:center;gap:3px}.flag-box .note{font-size:12px;color:#a15c00;font-weight:700}
.kvc-chip.is-flag{background:#fff1d6;color:#a15c00}
.kvc-ok{display:inline-flex;align-items:center;gap:3px;padding:2px 8px;border:1px solid #f0c98a;border-radius:7px;background:var(--kdn-surface);color:#a15c00;font:inherit;font-size:12px;font-weight:800;cursor:pointer;white-space:nowrap}.kvc-ok:hover:not(:disabled){background:#fff1d6}
.kvc-ok.is-on{border-color:#a9dcc0;color:#0f6b41}.kvc-ok.is-on:hover:not(:disabled){background:#e3f4ea}
.kvc-failed{display:grid;gap:8px}.kvc-failed .thumbs{display:flex;flex-wrap:wrap;gap:10px}
.kvc-failed figure{display:grid;gap:4px;justify-items:center;margin:0;width:132px}
.kvc-failed .th{display:block;padding:0;border:1px solid var(--kdn-line);border-radius:8px;background:#fff;overflow:hidden;cursor:zoom-in}.kvc-failed .th img{display:block;width:130px;height:auto}.kvc-failed .th.none{width:130px;height:90px;display:grid;place-items:center;color:var(--kdn-muted);font-size:12px}
.kvc-failed figcaption{max-width:132px;font-size:12px;color:var(--kdn-ink-soft);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.kvc-big{justify-self:start;padding:0;border:1px solid var(--kdn-line);border-radius:10px;background:#fff;cursor:zoom-out;max-width:min(100%,760px)}.kvc-big img{display:block;width:100%;height:auto}
.kvc-table td.iss{min-width:150px;text-align:left}
.kvc-table .iss-in{display:grid;gap:6px;justify-items:start}
.kvc-table .grp{display:grid;gap:4px;width:100%;padding:6px 8px;border-radius:9px}
.kvc-table .grp .gl{font-size:11.5px;font-weight:800;letter-spacing:.02em}
.kvc-table .grp .its{display:flex;flex-wrap:wrap;gap:3px}
.kvc-table .g-read{background:#fff7e6;border:1px solid #f3d38a}.kvc-table .g-read .gl{color:#a15c00}
.kvc-table .g-neis{background:#fff1f0;border:1px solid #f3c1bb}.kvc-table .g-neis .gl{color:#b42318}
.kvc-table .g-neis.is-whole{background:#fde8e6}
.kvc-table .grp .note{font-size:12px;font-weight:700;color:#a15c00}
.kvc-table .grp .kvc-ok{justify-self:start}
.kvc-table td.rd{background:#fff7e6!important}
.kvc-orig-btn{display:inline-flex;align-items:center;gap:4px;padding:2px 8px;border:1px solid var(--kdn-line);border-radius:7px;background:var(--kdn-surface);color:var(--kdn-ink-soft);font:inherit;font-size:12px;font-weight:700;cursor:pointer}.kvc-orig-btn:hover{background:var(--kdn-surface-2)}
.kvc-table tr.orig-row td{padding:6px 10px 10px;background:var(--kdn-surface-2,#f6f5f2);text-align:left}
.kvc-orig-wrap{display:grid;gap:6px;justify-items:start}.kvc-orig-wrap .lb{font-size:12px;font-weight:800;color:var(--kdn-ink-soft)}
.kvc-orig{max-width:100%;height:auto;border:1px solid var(--kdn-line);border-radius:6px;background:#fff}
.kvc-orig-head{max-width:min(100%,560px);height:auto;border:1px solid var(--kdn-line);border-radius:6px;background:#fff;margin-top:4px}
.kvc-orig-wrap details summary{font-size:12.5px;font-weight:700;color:#1f4fa3;cursor:pointer}
.kvc-orig-none{font-size:12px;color:var(--kdn-muted)}
.kvc-board-h{display:flex;flex-wrap:wrap;align-items:center;gap:8px}
.kvc-board{border:1px solid var(--kdn-line,#e7e5e0);border-radius:14px;background:var(--kdn-surface,#fff);overflow:auto}
.kvc-board-t{width:100%;border-collapse:collapse;font-size:14px}
.kvc-board-t thead th{position:sticky;top:0;z-index:1;padding:8px 6px;background:color-mix(in srgb,#d9561a 8%,var(--kdn-surface));font-size:13px;font-weight:700;border-bottom:1px solid var(--kdn-line);text-align:center}
.kvc-board-t td{padding:4px 6px;border-top:1px solid var(--kdn-line);text-align:center;vertical-align:middle}
.kvc-board-t :is(th,td)+:is(th,td){border-left:1px solid var(--kdn-line)}
.kvc-board-t tr.grp-h th{padding:9px 12px;text-align:left!important;background:var(--kdn-surface-2,#f6f5f2);border-top:2px solid var(--kdn-line);font-weight:400}
.kvc-board-t tr.grp-h b{font-size:14.5px;margin-right:10px}.kvc-board-t tr.grp-h span{margin-right:10px;font-size:13px;color:var(--kdn-ink-soft)}.kvc-board-t tr.grp-h .src{color:var(--kdn-muted)}
.kvc-board-t td.img{width:42%;text-align:left}.kvc-board-t td.img .kvc-orig{display:block;width:100%;max-width:520px}
.kvc-board-t input{width:100%;min-width:44px;height:32px;padding:0 6px;border:1px solid transparent;border-radius:6px;background:transparent;color:var(--kdn-ink);font:inherit;font-size:14px;text-align:center;box-sizing:border-box;font-family:var(--kdn-num-font,inherit)}
.kvc-board-t input:hover:not(:disabled){border-color:var(--kdn-line)}.kvc-board-t input:focus{border-color:#d9561a;outline:none;background:var(--kdn-surface)}
.kvc-board-t td.is-warn{background:#fff1d6}
.kvc-board-t td.what{text-align:left;min-width:150px}.kvc-board-t td.what .kvc-chip{margin:2px}
.kvc-board-t td.act{min-width:96px}.kvc-board-t td.act>*{margin:2px}
.kvc-board-t tr.is-out td:not(.img):not(.act):not(.what){color:var(--kdn-muted);text-decoration:line-through}
.kvc-board-t tr.grp-h .kvc-ok.all{float:right}
.kvc-board-ok{border:1px solid var(--kdn-line);border-radius:14px;background:var(--kdn-surface);color:#0f6b41}
.kvc-noimg{font-size:12px;color:var(--kdn-muted);line-height:1.4}
.kvc-alert.is-info{background:#eef3fc;color:#1f4fa3}
.kvc-photo{display:inline-flex;align-items:center;gap:4px;padding:3px 9px;border:1px solid #9db4dc;border-radius:7px;background:#eef3fc;color:#1f4fa3;font:inherit;font-size:12px;font-weight:800;cursor:pointer;white-space:nowrap}
.kvc-photo:hover{background:#e3ecfa}.kvc-photo.is-on{background:#1f4fa3;border-color:#1f4fa3;color:#fff}.kvc-photo.is-none{border-style:dashed;background:transparent}
.kvc-table .grp .acts{display:flex;flex-wrap:wrap;gap:4px}
.kvc-orig-wrap{display:grid!important;grid-template-columns:minmax(0,1.2fr) minmax(0,1fr);gap:14px;align-items:start}
@media (max-width:1100px){.kvc-orig-wrap{grid-template-columns:1fr}}
.kvc-orig-wrap .pane{display:grid;gap:5px;justify-items:start;width:100%}
.kvc-orig-wrap .kvc-orig{width:100%;max-width:680px}
.kvc-orig-wrap .kvc-orig-head{width:100%;max-width:560px;margin:0}
.kvc-table td.iss{min-width:170px;text-align:left}
.kvc-table .iss-in{display:grid;gap:5px;justify-items:start;font-size:13.5px;line-height:1.4}
.kvc-table .st-ok{display:inline-flex;align-items:center;gap:4px;color:#0f6b41;font-weight:700}
.kvc-table .st-neis{color:#b42318;font-weight:800}
.kvc-table .st-read{color:#a15c00;font-weight:800}.kvc-table .st-read em{display:block;font-style:normal;font-weight:600;font-size:12.5px;color:#8a6a3a}
.kvc-table .st-info{color:#1f4fa3;font-weight:700;font-size:12.5px}
.kvc-table .acts{display:flex;flex-wrap:wrap;gap:4px;margin-top:1px}
.kvc-act{display:inline-flex;align-items:center;gap:4px;height:28px;padding:0 9px;border:1px solid var(--kdn-control-line,var(--kdn-line));border-radius:7px;background:var(--kdn-surface);color:var(--kdn-ink);font:inherit;font-size:12.5px;font-weight:700;cursor:pointer;white-space:nowrap;transition:background .15s}
.kvc-act:hover{background:var(--kdn-surface-2)}.kvc-act:active{transform:translateY(1px)}
.kvc-act.is-on{background:var(--kdn-ink,#17181d);border-color:var(--kdn-ink,#17181d);color:var(--kdn-surface,#fff)}
.kvc-act.is-ok{color:#0f6b41;border-color:#a9dcc0}.kvc-act.is-ok:hover{background:#e3f4ea}
.kvc-act.is-muted{color:var(--kdn-ink-soft);border-style:dashed;font-weight:600}
.kvc-table tr.is-missing td,.kvc-table tr.is-id td,.kvc-table tr.is-name td{background:#fff6f5}
.kvc-table tr.is-warn td{background:#fffcf5}
.kvc-table tr.has-flag:not(.is-missing):not(.is-id):not(.is-name):not(.is-warn) td{background:#fffcf2}
@media (prefers-reduced-motion:reduce){.kvc-act{transition:none}.kvc-act:active{transform:none}}
/* 학생별 누가기록 표(2026-12-14 다시): 날짜·영역·내용·시간·누계·상태 + 줄을 누르면 자세히(사진·비교·고치기) */
.kvt-wrap{border:1px solid var(--kdn-line,#e5e3de);border-radius:12px;overflow:hidden;background:var(--kdn-surface,#fff)}
.kvc-fullpage{display:grid;gap:8px;justify-items:start;margin:10px 0}.kvc-fullpage figure{margin:0;width:100%;max-width:900px}.kvc-fullpage figcaption{font-size:13px;font-weight:600;color:var(--kdn-ink-soft,#4e5968);margin-bottom:4px}.kvc-fullpage img{display:block;width:100%;height:auto;border:1px solid var(--kdn-line,#e5e3de);border-radius:6px;background:#fff}.kvc-fullpage-none{display:flex;align-items:center;gap:6px;margin:8px 0;font-size:13px;color:var(--kdn-muted,#6b7684)}
.kvt{width:100%;border-collapse:collapse;font-size:15px;font-variant-numeric:tabular-nums}
.kvt col.c-d{width:132px}.kvt col.c-a{width:96px}.kvt col.c-h{width:64px}.kvt col.c-s{width:150px}.kvt col.c-x{width:44px}
.kvt thead th{padding:10px 10px;background:color-mix(in srgb,#1f4fa3 6%,var(--kdn-surface,#fff));color:var(--kdn-ink-soft,#5b606b);font-size:13px;font-weight:700;text-align:center;border-bottom:1px solid var(--kdn-line)}
.kvt th.l,.kvt td.l{text-align:left}
.kvt td{padding:12px 10px;border-top:1px solid var(--kdn-line);text-align:center;vertical-align:middle;color:var(--kdn-ink)}
.kvt :is(th,td)+:is(th,td){border-left:1px solid var(--kdn-line)}
.kvt tbody tr:first-child td{border-top:0}
.kvt td.d{white-space:nowrap;font-size:14px}.kvt td.d small{display:block;margin-top:2px;font-size:13px;color:var(--kdn-ink-soft)}
.kvt td.a{font-size:13.5px}.kvt .mu{color:var(--kdn-muted,#9aa0a8)}
.kvt td.c{line-height:1.5}.kvt td.c .dup{display:block;margin-top:3px;font-size:12.5px;color:#1f4fa3}
.kvt td.n{font-weight:800;font-size:16px}.kvt td.n small{display:block;margin-top:2px;font-size:12.5px;font-weight:700;color:#b42318}
.kvt td.n.is-diff{color:#b42318}.kvt td.acc{color:#1f4fa3}
.kvt.is-two thead tr:first-child th{border-bottom:1px solid var(--kdn-line)}
.kvt.is-two thead tr.sub th{padding:6px 4px;font-size:12.5px}
.kvt th.k-f{background:color-mix(in srgb,#1f4fa3 11%,var(--kdn-surface,#fff));color:#1f4fa3}.kvt th.k-n{background:color-mix(in srgb,#0e7c86 11%,var(--kdn-surface,#fff));color:#0b6870}
.kvt td.acc.k-n{color:#0b6870}
.kvt.is-two col.c-d{width:96px}.kvt.is-two col.c-a{width:86px}.kvt.is-two td.a{word-break:keep-all}.kvt.is-two col.c-h{width:50px}.kvt.is-two col.c-s{width:130px}.kvt.is-two :is(td,th){padding-left:6px;padding-right:6px}
.kvt td.is-diff{background:#fdeeec!important;box-shadow:inset 0 0 0 1px #f3b8b1}.kvt td.n.is-diff{color:#b42318}
.kvt tr.kvt-row:has(+tr.kvt-nv) td{border-bottom:1px dashed #a9d3d6!important}
.kvt tr.kvt-row:has(+tr.kvt-nv)>td{border-top:2px solid #0e7c86!important}
.kvt tr.kvt-nv>td{border-bottom:2px solid #0e7c86!important}
.kvt tr.kvt-row:has(+tr.kvt-nv)>td[rowspan]{border-bottom:2px solid #0e7c86!important;vertical-align:middle}
.kvt tr.kvt-row:has(+tr.kvt-nv)>td.c1,.kvt tr.kvt-nv>td.c1{border-left:2px solid #0e7c86!important}
.kvt tr.kvt-row:has(+tr.kvt-nv)>td:last-child{border-right:2px solid #0e7c86!important}
[data-kd-ui="dark"] .kvt tr.kvt-row:has(+tr.kvt-nv)>td{border-top-color:#3fb6bf!important}
[data-kd-ui="dark"] .kvt tr.kvt-nv>td{border-bottom-color:#3fb6bf!important}
[data-kd-ui="dark"] .kvt tr.kvt-row:has(+tr.kvt-nv)>td[rowspan]{border-bottom-color:#3fb6bf!important}
[data-kd-ui="dark"] .kvt tr.kvt-row:has(+tr.kvt-nv)>td.c1,[data-kd-ui="dark"] .kvt tr.kvt-nv>td.c1{border-left-color:#3fb6bf!important}
[data-kd-ui="dark"] .kvt tr.kvt-row:has(+tr.kvt-nv)>td:last-child{border-right-color:#3fb6bf!important}.kvt tr.kvt-nv td{padding:7px 8px 9px;border-top:0;background:color-mix(in srgb,#0e7c86 5%,var(--kdn-surface,#fff))}.kvt tr.kvt-nv .nv-v.is-blank b{padding:1px 8px;border:1px dashed #d97706;border-radius:5px;background:#fff7e6;color:#a15c07;font-weight:800}
[data-kd-ui="dark"] .kvt tr.kvt-nv .nv-v.is-blank b{background:rgba(245,158,11,.12)!important;border-color:#b7791f!important;color:#fcd34d!important}
.kvt tr.kvt-nv .nv-v{display:inline-flex;align-items:baseline;justify-content:center;flex-wrap:wrap;gap:2px 6px;font-size:13.5px;font-weight:700;line-height:1.4;color:#0b5f66}.kvt tr.kvt-nv .nv-v em{flex:none;padding:1px 6px;border-radius:5px;background:color-mix(in srgb,#0e7c86 14%,var(--kdn-surface,#fff));color:#0b5f66;font-style:normal;font-size:11.5px;font-weight:800}
[data-kd-ui="dark"] .kvt th.k-f{background:#1d2a44!important;color:#9db9f5!important}[data-kd-ui="dark"] .kvt th.k-n{background:#15353a!important;color:#6fd3dc!important}[data-kd-ui="dark"] .kvt td.acc.k-n{color:#6fd3dc!important}
[data-kd-ui="dark"] .kvt td.is-diff{background:#3a1d1d!important;box-shadow:inset 0 0 0 1px #6b2a26!important;color:#ffb4a8!important}[data-kd-ui="dark"] .kvt tr.kvt-row:has(+tr.kvt-nv) td{border-bottom-color:#2a5559!important}[data-kd-ui="dark"] .kvt tr.kvt-nv td{background:#10292b!important}[data-kd-ui="dark"] .kvt tr.kvt-nv .nv-v{color:#9fe3e8!important}[data-kd-ui="dark"] .kvt tr.kvt-nv .nv-v em{background:#17474b!important;color:#c4f1f4!important}
.kvt-st{display:inline-flex;align-items:center;gap:4px;padding:4px 10px;border-radius:99px;font-size:13px;font-weight:800;white-space:nowrap}
.kvt-st em{font-style:normal;font-weight:700;opacity:.75}
.kvt-st.t-ok{background:#e6f4ec;color:#0f6b41}.kvt-st.t-bad{background:#fde8e6;color:#b42318}.kvt-st.t-warn{background:#fff1d6;color:#94560a}.kvt-st.t-info{background:#e8effc;color:#1f4fa3}
.kvt-row.is-problem{cursor:pointer}.kvt-row.is-problem td{background:color-mix(in srgb,#b42318 3%,var(--kdn-surface,#fff))}
.kvt-row.is-problem:hover td{background:color-mix(in srgb,#b42318 6%,var(--kdn-surface,#fff))}
.kvt-row.is-open td{border-bottom:0}
.kvt-more{display:grid;place-items:center;width:30px;height:30px;margin:auto;border:0;border-radius:8px;background:transparent;color:var(--kdn-ink-soft);cursor:pointer;transition:transform .2s cubic-bezier(.23,1,.32,1),background .15s}
.kvt-more:hover{background:var(--kdn-surface-2)}.kvt-more[aria-expanded="true"]{transform:rotate(90deg)}
.kvt-detail td{padding:0 12px 14px!important;border-top:0!important;background:color-mix(in srgb,#b42318 3%,var(--kdn-surface,#fff))}
.kvt-d{display:grid;grid-template-columns:minmax(0,1.15fr) minmax(0,1fr);gap:16px;padding:14px;border:1px solid var(--kdn-line);border-radius:12px;background:var(--kdn-surface,#fff);text-align:left}
@media (max-width:1100px){.kvt-d{grid-template-columns:1fr}}
.kvt-d .ph{display:grid;gap:6px;margin:0;align-content:start}
.kvt-d figcaption{font-size:13px;font-weight:700;color:var(--kdn-ink-soft)}.kvt-d figcaption span{color:#c2410c}
.kvt-d .shot{position:relative;line-height:0;border:1px solid var(--kdn-line);border-radius:6px;overflow:hidden;background:#fff}
.kvt-d .shot img{display:block;height:auto;border:0!important;border-radius:0!important;max-width:none!important;margin-top:0!important;margin-bottom:0!important}
.kvt-d .shot.head img{width:100%;margin-left:0}
.kvt-d .shot.head{max-width:520px}
.kvt-d .shot .hl{position:absolute;top:0;bottom:0;border:3px solid #d9561a;border-radius:4px;box-shadow:0 0 0 2px rgba(255,255,255,.85)}
.kvt-d .noimg{margin:0;padding:14px;border-radius:8px;background:var(--kdn-surface-2,#f4f4f2);font-size:14px;color:var(--kdn-ink-soft)}
.kvt-d .cmp{display:grid;gap:10px;align-content:start}
.kvt-d .why{margin:0;padding:0 0 0 18px;font-size:14px;line-height:1.55;color:var(--kdn-ink)}
.kvt-cmp{width:100%;border-collapse:collapse;font-size:14.5px;border:1px solid var(--kdn-line)}
.kvt-cmp th,.kvt-cmp td{padding:8px 10px;border:1px solid var(--kdn-line);text-align:center}
.kvt-cmp thead th{background:var(--kdn-surface-2,#f4f4f2);font-size:13px;color:var(--kdn-ink-soft)}
.kvt-cmp tbody th{width:84px;font-weight:700;color:var(--kdn-ink-soft);background:var(--kdn-surface-2,#f7f7f5)}
.kvt-cmp tr.is-diff td{color:#b42318;font-weight:700}
.kvt-cmp mark{background:#ffe3b3;color:inherit;border-radius:3px;padding:0 2px}
.kvt-cmp .kvc-hours{width:56px;font-size:15px}
.kvt-d .acts{display:flex;flex-wrap:wrap;gap:8px}
.kvt-btn{display:inline-flex;align-items:center;gap:6px;height:34px;padding:0 12px;border:1px solid var(--kdn-control-line,var(--kdn-line));border-radius:9px;background:var(--kdn-surface,#fff);color:var(--kdn-ink);font:inherit;font-size:13.5px;font-weight:700;cursor:pointer;white-space:nowrap;transition:background .15s,transform .1s}
.kvt-btn:hover{background:var(--kdn-surface-2)}.kvt-btn:active{transform:translateY(1px)}
.kvt-btn.is-pri{background:#d9561a;border-color:#d9561a;color:#fff}.kvt-btn.is-pri:hover{background:#c24a12}
.kvt-more:focus-visible,.kvt-btn:focus-visible,.kvc-act:focus-visible,.kvc-btn:focus-visible,.kvc-list button:focus-visible{outline:2px solid #d9561a;outline-offset:2px}
@media (prefers-reduced-motion:reduce){.kvt-more,.kvt-btn{transition:none}.kvt-btn:active{transform:none}}
/* 확인할 것(2026-12-14 다시) */
.kvr{display:grid;gap:10px}
.kvr-bar{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px}
.kvr-kinds{display:inline-flex;flex-wrap:wrap;gap:4px;padding:4px;border-radius:12px;background:var(--kdn-surface,#fff);border:1px solid var(--kdn-line)}
.kvr-kinds button{display:inline-flex;align-items:center;gap:6px;height:34px;padding:0 12px;border:0;border-radius:9px;background:transparent;color:var(--kdn-ink-soft);font:inherit;font-size:14px;font-weight:700;cursor:pointer}
.kvr-kinds button em{font-style:normal;font-variant-numeric:tabular-nums;color:var(--kdn-muted)}
.kvr-kinds button[aria-selected="true"]{background:#17181d;color:#fff}.kvr-kinds button[aria-selected="true"] em{color:#ffb089}
.kvr-kinds button:disabled{opacity:.4;cursor:default}.kvr-kinds button:not([aria-selected="true"]):not(:disabled):hover{background:var(--kdn-surface-2)}
.kvr-t col.c-img{width:300px}.kvr-t col.c-act{width:220px}.kvr-t col.c-n{width:62px}.kvr-t col.c-nm{width:96px}.kvr-t col.c-do{width:120px}
.kvr-t td{padding:6px 8px}
.kvr-t tbody.kvr-g{border-top:2px solid var(--kdn-line-strong,#cfcbc3)}
.kvr-t td.act{text-align:left;vertical-align:top;background:var(--kdn-surface-2,#f7f6f3)}
.kvr-t td.act b{display:block;font-size:14.5px;line-height:1.4}.kvr-t td.act small{display:block;margin-top:3px;font-size:12.5px;color:var(--kdn-ink-soft)}.kvr-t td.act .src{color:var(--kdn-muted)}.kvr-t td.act .kvt-st{margin-top:6px}
.kvr-t td.img{padding:4px}.kvr-t td.img .kvc-orig{display:block;width:100%;max-width:none;border:0;border-radius:4px}
.kvr-t td.in{padding:2px}
.kvr-t td.in input{width:100%;height:36px;padding:0 4px;border:1px solid transparent;border-radius:6px;background:transparent;color:var(--kdn-ink);font:inherit;font-size:15px;font-weight:700;text-align:center;box-sizing:border-box;font-variant-numeric:tabular-nums}
.kvr-t td.in input:hover:not(:disabled){border-color:var(--kdn-line)}.kvr-t td.in input:focus{border-color:#d9561a;outline:none;background:var(--kdn-surface)}
.kvr-t td.in.is-warn{background:#fff1d6}
.kvr-t td.what{text-align:left}.kvr-t td.what .kvt-st{margin:2px}.kvr-t td.what .read{display:block;margin-top:3px;font-size:12.5px;color:var(--kdn-ink-soft)}
.kvr-t td.do{white-space:nowrap}.kvr-t td.do>*{margin:2px}
.kvr-t tr.is-out td:not(.act):not(.do):not(.what):not(.img){color:var(--kdn-muted);text-decoration:line-through}
.kvt-st.t-mute{background:var(--kdn-surface-2);color:var(--kdn-ink-soft)}
.kvt-btn.sm{height:30px;padding:0 10px;font-size:13px}.kvt-n{font-style:normal;font-size:12.5px;font-weight:800;color:var(--kdn-muted,#8a8f99)}.kvt-btn.sm+.kvt-btn.sm{margin-left:6px}.kvt-btn.ghost{border-style:dashed}.kvt-btn.ghost.is-danger{border-style:solid}.kvt-btn.is-danger{color:#c0362c;border-color:color-mix(in srgb,#c0362c 35%,transparent)}.kvt-btn.is-danger:hover:not(:disabled){background:color-mix(in srgb,#c0362c 8%,transparent)}[data-kd-ui="dark"] .kvt-btn.is-danger{color:#ff8a80}
.kvr-reread{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;padding:12px 16px;border:1px solid var(--kdn-line);border-radius:12px;background:var(--kdn-surface,#fff)}
.kvr-reread>div{display:grid;gap:2px}.kvr-reread b{font-size:14.5px}.kvr-reread small{font-size:13.5px;color:var(--kdn-ink-soft)}
/* 학생 명단(2026-12-14 다시): 번호 · 이름 · 상태 · 시간 네 칸, 고른 학생은 진하게 */
.kvl-box{border:1px solid var(--kdn-line,#e5e3de);border-radius:10px;overflow:hidden;background:var(--kdn-surface,#fff)}
.kvl-h,.kvl button{display:grid;grid-template-columns:44px minmax(0,1fr) 72px 56px;align-items:stretch}
.kvl-h{background:color-mix(in srgb,#1f4fa3 7%,var(--kdn-surface,#fff));border-bottom:1px solid var(--kdn-line);font-size:13px;font-weight:700;color:#1f4fa3}
.kvl-h span{display:grid;place-items:center;height:34px}
.kvl-h span+span,.kvl button>span+span{border-left:1px solid var(--kdn-line)}
.kvl{list-style:none;margin:0;padding:0;display:grid;max-height:min(64vh,640px);overflow:auto;overscroll-behavior:contain}
/* 목록에 세로 스크롤바가 생겨도 머리줄과 칸이 어긋나지 않게 양쪽에 같은 홈을 둬요 */
.kvl-h,.kvl{scrollbar-gutter:stable}.kvl-h{overflow:hidden}
.kvl li+li{border-top:1px solid var(--kdn-line)}
.kvl button{width:100%;min-height:42px;padding:0;border:0;background:transparent;color:var(--kdn-ink);font:inherit;font-size:15px;text-align:center;cursor:pointer;transition:background-color .12s}
.kvl button>span{display:flex;align-items:center;justify-content:center;min-width:0;padding:0 8px}
.kvl button:hover{background:var(--kdn-surface-2,#f6f5f2)}
.kvl button[aria-current="true"]{background:color-mix(in srgb,#e8590c 10%,var(--kdn-surface,#fff));box-shadow:inset 3px 0 0 #e8590c}
.kvl .no{font-size:14px;font-weight:700;color:var(--kdn-ink-soft);font-variant-numeric:tabular-nums}
.kvl button[aria-current="true"] .no{color:#c2410c}
.kvl .nm{display:block!important;font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;line-height:42px}
.kvl .sd>*{flex:none}
.kvl .sd i{display:inline-flex;align-items:center;height:24px;padding:0 7px;border-radius:99px;font-style:normal;font-size:12.5px;font-weight:800;white-space:nowrap}
.kvl .s-bad i{background:#fde8e6;color:#b42318}.kvl .s-warn i{background:#fff1d6;color:#94560a}.kvl .s-ok{color:#0f6b41}.kvl .s-empty{color:var(--kdn-muted)}
.kvl .hr{font-weight:800;font-variant-numeric:tabular-nums}.kvl .hr small{margin-left:1px;font-size:12px;font-weight:600;color:var(--kdn-muted)}
@media (prefers-reduced-motion:reduce){.kvl button{transition:none}}
/* 활동 줄 경계: 줄마다 진한 선, 번갈아 옅은 바탕, 열린 자세히는 그 줄과 한 덩어리로 */
.kvt tbody tr.kvt-row td{border-top:1px solid var(--kdn-line-strong,#d7d3cb)}
.kvt tbody tr.kvt-row.is-alt:not(.is-problem) td{background:color-mix(in srgb,var(--kdn-ink) 2.5%,var(--kdn-surface,#fff))}
.kvt tr.kvt-row.is-open td{border-bottom:0;background:color-mix(in srgb,#d9561a 6%,var(--kdn-surface,#fff))!important}
.kvt tr.kvt-detail td{background:color-mix(in srgb,#d9561a 6%,var(--kdn-surface,#fff))!important}
.kvt td.c .mu{font-style:italic}
/* 2026-12-14 다시: 나이스처럼 시작·종료일자 따로, 일치는 체크만, 문제 줄만 색 · 확인할 것은 칸 색으로 */
.kvt col.c-d{width:98px}.kvt col.c-a{width:96px}.kvt col.c-h{width:50px}.kvt col.c-s{width:112px}
.kvt td{padding:13px 8px}.kvt.kvs-t{table-layout:fixed}
.kvt tbody tr.kvt-row td{border-top:1px solid var(--kdn-line,#e5e3de);background:var(--kdn-surface,#fff)}
.kvt tbody tr.kvt-row.is-alt td{background:var(--kdn-surface,#fff)}
.kvt tr.kvt-row.is-bad td{background:#fff7f6}.kvt tr.kvt-row.is-warn td{background:#fffaf0}.kvt tr.kvt-row.is-info td{background:#f6f9ff}
.kvt tr.kvt-row.is-open td{background:color-mix(in srgb,#d9561a 6%,var(--kdn-surface,#fff))!important}
.kvt td.d{font-size:14.5px}.kvt td.a{font-size:14px}
.kvt-st.is-btn{border:0;cursor:pointer;font:inherit;font-size:13px;font-weight:800}.kvt-st.is-btn svg{transition:transform .2s cubic-bezier(.23,1,.32,1)}.kvt-st.is-btn[aria-expanded="true"] svg{transform:rotate(90deg)}
.kvt-ok{display:grid;place-items:center;width:30px;height:30px;margin:auto;border:0;border-radius:8px;background:transparent;color:#0f6b41;cursor:pointer}.kvt-ok:hover{background:#e6f4ec}.kvt-ok[aria-expanded="true"]{background:#e6f4ec}
.kvt-okc{color:#0f6b41;display:block;margin:auto}
.kvr-legend{display:inline-flex;align-items:center;gap:6px;font-size:13px;color:var(--kdn-ink-soft)}
.kvr-legend i{display:inline-block;width:14px;height:14px;border-radius:4px;margin-left:6px}.kvr-legend .lg-warn{background:#fff1d6;border:1px solid #f0c98a}.kvr-legend .lg-fixed{background:#e8effc;border:1px solid #b9cdf2}
.kvr-t col.c-img{width:300px}.kvr-t col.c-n{width:64px}.kvr-t col.c-nm{width:104px}.kvr-t col.c-do{width:220px}
.kvr-t tr.kvr-gh th{padding:9px 12px;background:var(--kdn-surface-2,#f4f3f0);border-top:2px solid var(--kdn-line-strong,#cfcbc3);text-align:left!important;font-weight:400}
.kvr-t tr.kvr-gh .ttl{font-size:14.5px;font-weight:800;color:var(--kdn-ink)}.kvr-t tr.kvr-gh .per{margin-left:10px;font-size:13px;color:var(--kdn-ink-soft);font-variant-numeric:tabular-nums}
.kvr-t tr.kvr-gh .kvt-st{margin-left:8px}.kvr-t tr.kvr-gh .kvt-btn{float:right;margin-top:-3px}
.kvr-t td.in{position:relative}
.kvr-t td.in.is-fixed{background:#e8effc}
.kvr-t td.in small{display:block;margin-top:-4px;padding-bottom:3px;font-size:12px;color:#5a6f97;text-decoration:line-through;text-decoration-color:rgba(90,111,151,.5)}
.kvr-t td.why{text-align:center}
.kvc-rowshot{display:block;width:100%;overflow:hidden;line-height:0;border-radius:4px;background:#fff;position:relative}
.kvc-rowshot img{display:block;max-width:none!important;height:auto;border:0!important;margin-top:0!important;margin-bottom:0!important}
.kvt-d .shot .kvc-rowshot{border-radius:0}
.kvn-t col.c-g{width:96px}.kvn-t col.c-c{width:80px}.kvn-t col.c-n{width:84px}.kvn-t col.c-dt{width:150px}.kvn-t col.c-do{width:84px}
.kvn-t th.g{background:color-mix(in srgb,#0f6b41 8%,var(--kdn-surface,#fff));color:#0f6b41;font-size:15px;font-weight:800;vertical-align:middle;border-right:1px solid var(--kdn-line)}.kvn-t th.g small{display:block;margin-top:2px;font-size:12.5px;font-weight:600;color:var(--kdn-muted)}
.kvn-t td.c b{color:#0f6b41;font-weight:800}.kvn-t td.n{white-space:nowrap;font-weight:700;font-variant-numeric:tabular-nums}.kvn-t td.n small{display:inline!important;margin:0 0 0 1px!important;font-size:12px;font-weight:600;color:var(--kdn-muted)}
.kvn-t td.fn{text-align:left;font-weight:600}.kvn-t td.fn .in{display:flex;align-items:center;gap:8px;min-width:0}.kvn-t td.fn svg{flex:none;color:#0f6b41}.kvn-t td.fn span{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.kvn-t td.fn .none{color:var(--kdn-muted);font-weight:500}
.kvn-t td.dt small{display:inline!important;margin-left:4px;font-size:12.5px;color:var(--kdn-muted)}.kvn-t td{padding-top:7px!important;padding-bottom:7px!important}.kvn-t tbody+tbody tr:first-child>*{border-top:2px solid var(--kdn-line-strong,#d7d3cb)}
[data-kd-ui="dark"] .kvn-t th.g,[data-kd-ui="dark"] .kvn-t td.c b,[data-kd-ui="dark"] .kvn-t td.fn svg{color:#5fd39a!important}
.kvf-t col.c-n{width:80px}.kvf-t col.c-st{width:150px}.kvf-t col.c-dt{width:110px}.kvf-t col.c-do{width:190px}
.kvf-t td.fn{text-align:left;font-weight:700}.kvf-t td.fn .in{display:flex;align-items:center;gap:8px;min-width:0}.kvf-t td.fn svg{flex:none;color:#b42318}.kvf-t td.fn span{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.kvf-t td.n{white-space:nowrap}.kvf-t td.n .kvf-pend{display:flex;width:max-content;margin:4px auto 0;padding:2px 8px}.kvf-t col.c-n{width:96px}
.kvf-t td.n small{display:inline;margin-left:1px;font-size:12px;font-weight:600;color:var(--kdn-muted)}
.kvf-t td.dt small{display:block;font-size:12px;color:var(--kdn-muted)}
.kvf-t td.do>*{margin:0}.kvf-t td{padding-top:7px!important;padding-bottom:7px!important}.kvf-t col.c-do{width:350px}.kvf-t col.c-st{width:120px}.kvf-acts .kvt-btn{white-space:nowrap}.kvf-t td.dt small{display:inline;margin-left:4px}
.kvn-t col.c-cls{width:80px}.kvn-t col.c-do{width:110px}.kvn-t td.fn svg{color:#1d7a46}.kvn-t td.fn span{font-weight:600}
`;
