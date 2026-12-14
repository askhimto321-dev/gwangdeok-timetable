// 생기부 › 봉사활동: 봉사활동 실시 확인서(스캔 PDF)를 올려 학생별 누가기록을 나이스 화면처럼 보고,
// 나이스 '봉사활동 누가기록' 엑셀과 대조해 점검 결과를 엑셀로 받아요.
import React, { useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, Check, Download, FileSpreadsheet, FileText, Loader2, Pencil, Search, Trash2, Upload } from "lucide-react";
import { readStorage, updateStorage } from "./storage.js";
import { areaFor, buildLedger, compareWithNeis, fixByRoster, matchPerson, parseNeisVolunteerRows, studentKey, ISSUE_LABEL, ISSUE_ORDER } from "./volunteerOcr.js";

const storageKey = year => `kd_volunteer_v1:${year}`;
const EMPTY = { forms: [], neis: null };
const LOAD_FAILED = Symbol("load-failed");
const neisDot = d => d ? `${d.replaceAll("-", ".")}.` : "";
const CLASS_WIDE_HINT = form => areaFor({ ...form, areaMode: "auto" }) ? "자율·자치활동" : "해당없음";
const ISSUE_TONE = { missing: "is-bad", extra: "is-info", id: "is-bad", name: "is-bad" }; // 나머지(날짜·영역·활동명·시간)는 is-warn
const issueChip = k => <span key={k} className={`kvc-chip ${ISSUE_TONE[k] || "is-warn"}`}>{ISSUE_LABEL[k]}</span>;
const FIELD_LABEL = { grade: "학년", cls: "반", no: "번호", name: "이름", hours: "시간" };

// 명단(학교 명단 + 나이스 이름)으로 읽은 줄 맞춰 보기: 이름이 꼭 같거나 한 글자만 다르면 그 학생의 반·번호·이름으로 고쳐요
function checkWithRoster(rows, people) {
  return rows.map(row => {
    if (row.struck || !row.grade) return row;
    const { status, person } = matchPerson(row, people);
    if (status === "unknown") return person || people.some(p => Number(p.grade) === Number(row.grade)) ? { ...row, rosterName: person?.name || "", warn: [...new Set([...row.warn, "name"])] } : row;
    const clean = row.warn.filter(k => !["cls", "no", "grade", "name"].includes(k));
    const moved = Number(person.cls) !== Number(row.cls) || Number(person.no) !== Number(row.no);
    return { ...row, cls: Number(person.cls), no: Number(person.no), name: person.name, rosterName: person.name, readName: person.name !== row.name ? row.name : "", fixed: status !== "ok", movedFrom: moved ? `${row.cls}반 ${row.no}번` : "", warn: clean };
  });
}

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
    const bad = r > 0 && st && st !== "일치";
    cell.s = { alignment: { vertical: "center", horizontal: c === 8 || c === 13 || c === 15 ? "left" : "center", wrapText: true }, border: ["top", "bottom", "left", "right"].reduce((o, k) => ({ ...o, [k]: { style: "thin", color: { rgb: "D5D3CE" } } }), {}),
      font: r === 0 ? { bold: true } : bad && c === 15 ? { bold: true, color: { rgb: "B42318" } } : undefined,
      fill: r === 0 ? { fgColor: { rgb: c >= 10 && c <= 14 ? "E3ECFA" : c >= 5 && c <= 9 ? "FCE9DC" : "F3F2EF" } } : bad ? { fgColor: { rgb: "FFF6E5" } } : undefined };
  }
  const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, "봉사활동 점검");
  const data = XLSX.write(wb, { bookType: "xlsx", type: "array" });
  const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([data], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" })); a.download = fileName; document.body.appendChild(a); a.click(); a.remove();
  window.setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

export default function VolunteerCheck({ year, rosterFor, by = "", showToast = () => {}, canEdit = true, defaultGrade = "1" }) {
  const [doc, setDoc] = useState(EMPTY);
  const [loaded, setLoaded] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [view, setView] = useState("students");
  const [pending, setPending] = useState([]); // 방금 읽은 확인서(검토 뒤 저장)
  const [progress, setProgress] = useState(null);
  const [failed, setFailed] = useState([]);
  const [grade, setGrade] = useState(String(defaultGrade || "1"));
  const [cls, setCls] = useState("");
  const [pickKey, setPickKey] = useState("");
  const [query, setQuery] = useState("");
  const [issueFilter, setIssueFilter] = useState(""); // "" 전체 · "any" 다른 점 있는 학생 · 다른 점 종류
  const abortRef = useRef(null);
  const fileRef = useRef(null);
  const neisRef = useRef(null);

  useEffect(() => { let alive = true; readStorage(storageKey(year), null).catch(() => LOAD_FAILED).then(value => { if (!alive) return; setLoadFailed(value === LOAD_FAILED); setDoc(value === LOAD_FAILED ? EMPTY : { ...EMPTY, ...(value || {}) }); setLoaded(true); }); return () => { alive = false; }; }, [year]);
  useEffect(() => () => { abortRef.current?.abort(); import("./volunteerScan.js").then(m => m.closeScanner()).catch(() => {}); }, []);

  const save = async patch => {
    if (loadFailed) { showToast("저장소를 못 읽어 저장하지 않았어요. 새로고침해 주세요."); return false; }
    const res = await updateStorage(storageKey(year), EMPTY, cur => patch({ ...EMPTY, ...(cur || {}) }));
    if (res?.ok === false) { showToast("저장하지 못했어요."); return false; }
    if (res?.value) setDoc({ ...EMPTY, ...res.value });
    return true;
  };

  // 명단: 학교 명단(1~3학년) + 나이스 엑셀 이름. 읽은 이름으로 반·번호를 바로잡을 때 써요
  const people = useMemo(() => {
    const out = [];
    ["1", "2", "3"].forEach(g => Object.values(rosterFor(g) || {}).forEach(s => { if (s?.name && s.class && s.number) out.push({ grade: Number(g), cls: Number(s.class), no: Number(s.number), name: s.name }); }));
    (doc.neis?.rows || []).forEach(r => out.push({ grade: r.grade, cls: r.cls, no: r.no, name: r.name }));
    return out;
  }, [rosterFor, doc.neis]);
  const classSize = useMemo(() => { const m = {}; people.forEach(p => { const k = `${p.grade}-${p.cls}`; (m[k] = m[k] || new Set()).add(p.no); }); return (g, c) => m[`${g}-${c}`]?.size || 0; }, [people]);
  const ledger = useMemo(() => buildLedger(fixByRoster(doc.forms, people), { classSize }), [doc.forms, people, classSize]);
  const [focusForm, setFocusForm] = useState("");
  const editForm = id => { setFocusForm(id); setView("forms"); };
  const setHours = (formId, rowIndex, hours) => patchForm(formId, f => ({ ...f, rows: f.rows.map((r, j) => j === rowIndex ? { ...r, hours, warn: (r.warn || []).filter(k => k !== "hours") } : r) }), false);
  const compared = useMemo(() => doc.neis?.rows?.length ? compareWithNeis(ledger, doc.neis.rows) : null, [ledger, doc.neis]);

  // 화면 목록: 명단 + 확인서에 나온 학생
  const students = useMemo(() => {
    const map = new Map();
    Object.values(rosterFor(grade) || {}).forEach(s => { if (!s?.class || !s?.number) return; const key = studentKey(Number(grade), Number(s.class), Number(s.number)); map.set(key, { key, grade: Number(grade), cls: Number(s.class), no: Number(s.number), name: s.name || "" }); });
    ledger.filter(s => String(s.grade) === grade).forEach(s => { if (!map.has(s.key)) map.set(s.key, { key: s.key, grade: s.grade, cls: s.cls, no: s.no, name: s.name }); });
    (compared || []).filter(s => String(s.grade) === grade).forEach(s => { if (!map.has(s.key)) map.set(s.key, { key: s.key, grade: s.grade, cls: s.cls, no: s.no, name: s.name }); });
    return [...map.values()].map(s => {
      const led = ledger.find(x => x.key === s.key); const cmp = compared?.find(x => x.key === s.key);
      return { ...s, name: s.name || led?.name || cmp?.name || "", total: led?.total || 0, count: led?.items.length || 0, problems: cmp?.problems ?? null, counts: cmp?.counts || {} };
    }).sort((a, b) => a.cls - b.cls || a.no - b.no);
  }, [rosterFor, grade, ledger, compared]);
  const classes = useMemo(() => [...new Set(students.map(s => s.cls))].sort((a, b) => a - b), [students]);
  useEffect(() => { if (!classes.length) return; if (!cls || !classes.includes(Number(cls))) setCls(String(classes[0])); }, [classes, cls]);
  const shown = students.filter(s => String(s.cls) === cls && (!query || s.name.includes(query) || String(s.no) === query) && (!issueFilter || (issueFilter === "any" ? s.problems > 0 : (s.counts[issueFilter] || 0) > 0)));
  const picked = students.find(s => s.key === pickKey && String(s.cls) === cls) || shown[0] || null;
  const pickedLedger = picked ? ledger.find(s => s.key === picked.key) : null;
  const pickedCmp = picked && compared ? compared.find(s => s.key === picked.key) : null;
  const classStudents = students.filter(s => String(s.cls) === cls);
  const classProblems = compared ? classStudents.filter(s => s.problems > 0).length : null;
  const classIssue = k => classStudents.filter(s => (s.counts[k] || 0) > 0).length;

  const startScan = async files => {
    if (!files?.length) return;
    const list = [...files].filter(f => /\.(pdf|png|jpe?g)$/i.test(f.name));
    if (!list.length) { showToast("PDF나 사진 파일을 올려 주세요."); return; }
    setView("forms"); setFailed([]); setProgress({ done: 0, total: 0, phase: "준비" });
    const ctrl = new AbortController(); abortRef.current = ctrl;
    try {
      const { scanFiles } = await import("./volunteerScan.js");
      const res = await scanFiles(list, { signal: ctrl.signal, onProgress: p => setProgress(p), onForm: rec => setPending(cur => [...cur, { ...rec, rows: checkWithRoster(rec.rows, people) }]) });
      setFailed(res.failed || []);
      if (res.stopped) showToast("읽기를 멈췄어요. 읽은 것까지는 아래에 있어요.");
    } catch (error) { showToast(`글자 읽기 도구를 불러오지 못했어요: ${String(error?.message || error).slice(0, 80)}`); }
    setProgress(null); abortRef.current = null;
  };

  const savePending = async () => {
    const clean = pending.map(({ preview, ...form }) => ({ ...form, rows: form.rows.map(({ crop, box, conf, ...row }) => row), savedAt: Date.now(), by }));
    const sig = f => `${String(f.content).replace(/\s/g, "")}|${f.start}|${f.end}|${f.rows.filter(r => !r.struck).map(r => studentKey(r.grade, r.cls, r.no)).sort().join(",")}`;
    const ok = await save(cur => { const have = new Set(cur.forms.map(sig)); return { ...cur, forms: [...cur.forms, ...clean.filter(f => !have.has(sig(f)))] }; });
    if (ok) { const dup = clean.length - clean.filter(f => !doc.forms.some(o => sig(o) === sig(f))).length; showToast(`확인서 ${clean.length - dup}장을 저장했어요.${dup ? ` (이미 있는 ${dup}장은 건너뜀)` : ""}`); setPending([]); setView("students"); }
  };

  const patchForm = (id, fn, isPending) => {
    if (isPending) { setPending(cur => cur.map(f => f.id === id ? fn(f) : f)); return; }
    save(cur => ({ ...cur, forms: cur.forms.map(f => f.id === id ? fn(f) : f) }));
  };
  const removeForm = (id, isPending) => {
    if (isPending) { setPending(cur => cur.filter(f => f.id !== id)); return; }
    if (!window.confirm("이 확인서를 지울까요? 학생 누가기록에서도 빠져요.")) return;
    save(cur => ({ ...cur, forms: cur.forms.filter(f => f.id !== id) }));
  };

  const uploadNeis = async files => {
    if (!files?.length) return;
    try {
      const mod = await import("xlsx"); const XLSX = mod.default?.utils ? mod.default : mod;
      let rows = [];
      for (const file of files) { const wb = XLSX.read(await file.arrayBuffer(), { type: "array" }); wb.SheetNames.forEach(n => { rows = rows.concat(parseNeisVolunteerRows(XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, defval: "" }))); }); }
      if (!rows.length) { showToast("나이스 '봉사활동 누가기록' 엑셀 모양이 아니에요."); return; }
      const classesIn = new Set(rows.map(r => `${r.grade}-${r.cls}`));
      const ok = await save(cur => ({ ...cur, neis: { at: Date.now(), by, rows: [...(cur.neis?.rows || []).filter(r => !classesIn.has(`${r.grade}-${r.cls}`)), ...rows] } }));
      if (ok) { showToast(`나이스 누가기록 ${classesIn.size}개 반 · ${rows.length}줄을 올렸어요.`); const first = rows[0]; setGrade(String(first.grade)); setCls(String(first.cls)); setView("students"); }
    } catch (error) { showToast(`엑셀을 읽지 못했어요: ${String(error?.message || error).slice(0, 80)}`); }
  };

  const downloadCheck = () => {
    const data = compared || ledger.map(s => ({ ...s, neisName: "", lines: s.items.map(item => ({ status: "", issues: [], form: item, neis: null })) }));
    const scope = data.filter(s => String(s.grade) === grade);
    const rows = [];
    scope.forEach(s => s.lines.forEach(l => {
      const f = l.form, n = l.neis;
      const notes = ISSUE_ORDER.filter(k => l.issues.includes(k)).map(k => k === "id" && f?.moved ? `${ISSUE_LABEL[k]}(확인서 ${f.moved})` : k === "name" && f ? `${ISSUE_LABEL[k]}(확인서 ${f.name})` : ISSUE_LABEL[k]);
      rows.push([s.grade, s.cls, s.no, s.neisName || s.name, f?.name || "",
        neisDot(f?.start), neisDot(f?.end), f?.area || "", f?.content || "", f ? f.hours : "",
        neisDot(n?.start), neisDot(n?.end), n?.area || "", n?.content || "", n ? n.hours : "",
        compared ? (l.status === "ok" ? "일치" : notes.join(", ")) : ""]);
    }));
    if (!rows.length) { showToast("받을 내용이 없어요."); return; }
    exportCheck(`${year}학년도 ${grade}학년 봉사활동 점검.xlsx`, rows);
  };

  const busy = !!progress;
  const pct = progress?.total ? Math.round((progress.done / progress.total) * 100) : 0;

  return <div className="kvc">
    <style>{CSS}</style>
    <div className="kvc-bar">
      <div className="kvc-seg" role="tablist" aria-label="봉사활동 보기">
        <button type="button" data-kdn-bare role="tab" aria-selected={view === "students"} onClick={() => setView("students")}>학생별 누가기록</button>
        <button type="button" data-kdn-bare role="tab" aria-selected={view === "forms"} onClick={() => setView("forms")}>확인서 <em>{doc.forms.length + pending.length}</em></button>
      </div>
      <div className="kvc-acts">
        {canEdit && <button type="button" data-kdn-bare className="kvc-btn is-main" disabled={busy || !loaded} onClick={() => fileRef.current?.click()}><Upload size={15} /> 확인서 올리기</button>}
        {canEdit && <button type="button" data-kdn-bare className="kvc-btn" disabled={busy || !loaded} onClick={() => neisRef.current?.click()} title="나이스 › 봉사활동 누가기록 화면의 '출력' 엑셀(반별)"><FileSpreadsheet size={15} /> 나이스 엑셀 대조</button>}
        <button type="button" data-kdn-bare className="kvc-btn" onClick={downloadCheck} disabled={!ledger.length && !compared}><Download size={15} /> 점검 엑셀</button>
        <input ref={fileRef} type="file" accept=".pdf,image/png,image/jpeg" multiple hidden onChange={e => { startScan(e.target.files); e.target.value = ""; }} />
        <input ref={neisRef} type="file" accept=".xlsx,.xls" multiple hidden onChange={e => { uploadNeis([...e.target.files]); e.target.value = ""; }} />
      </div>
    </div>

    {!loaded ? <div className="kvc-empty"><Loader2 size={18} className="spin" /> 불러오는 중</div>
      : view === "students" ? <div className="kvc-main">
        <aside className="kvc-side">
          <div className="kvc-pick">
            <select value={grade} onChange={e => { setGrade(e.target.value); setPickKey(""); }} aria-label="학년">{["1", "2", "3"].map(g => <option key={g} value={g}>{g}학년</option>)}</select>
            <select value={cls} onChange={e => { setCls(e.target.value); setPickKey(""); }} aria-label="반">{classes.map(c => <option key={c} value={String(c)}>{c}반</option>)}</select>
          </div>
          <label className="kvc-search"><Search size={14} /><input value={query} onChange={e => setQuery(e.target.value)} placeholder="이름 · 번호" aria-label="학생 찾기" /></label>
          {compared && <label className={`kvc-only${issueFilter ? " is-on" : ""}`}><AlertTriangle size={13} /><select value={issueFilter} onChange={e => setIssueFilter(e.target.value)} aria-label="다른 점으로 거르기">
            <option value="">전체 학생 ({classStudents.length})</option>
            <option value="any">다른 점 있는 학생 ({classProblems})</option>
            {ISSUE_ORDER.map(k => <option key={k} value={k} disabled={!classIssue(k)}>{ISSUE_LABEL[k]} ({classIssue(k)})</option>)}
          </select></label>}
          <ol className="kvc-list">{shown.map(s => <li key={s.key}><button type="button" data-kdn-bare aria-current={picked?.key === s.key} onClick={() => setPickKey(s.key)}>
            <span className="no">{s.no}</span><span className="nm">{s.name || "-"}</span>
            {s.problems > 0 ? <span className="st is-bad" title={ISSUE_ORDER.filter(k => s.counts[k]).map(k => `${ISSUE_LABEL[k]} ${s.counts[k]}`).join(" · ")}>{s.problems}</span> : s.problems === 0 && s.count ? <span className="st is-ok" title="나이스와 같아요"><Check size={11} /></span> : null}
            <span className="hr">{s.total}<small>시간</small></span>
          </button></li>)}</ol>
          {!shown.length && <p className="kvc-note">학생이 없어요.</p>}
        </aside>
        <section className="kvc-sheet">
          {!picked ? <div className="kvc-empty"><FileText size={20} /><b>확인서를 올리면 학생별 누가기록이 여기 나와요.</b></div> : <>
            <header className="kvc-sheet-h">
              <h3>봉사활동 누가기록 - {picked.no}번 {pickedCmp?.neisName || picked.name}</h3>
              <span className="tot">Total {pickedCmp ? pickedCmp.lines.length : pickedLedger?.items.length || 0}</span>
              {pickedCmp && <span className="cmp">확인서 <b>{pickedCmp.formTotal}</b>시간 · 나이스 <b className={pickedCmp.formTotal !== pickedCmp.neisTotal ? "is-diff" : ""}>{pickedCmp.neisTotal}</b>시간</span>}
              {pickedCmp?.notInNeis && <span className="kvc-chip is-bad" title="나이스 엑셀의 이 반에 이 번호 학생이 없어요. 확인서의 학번을 확인해 주세요.">학번 다름 · 나이스 {picked.cls}반에 {picked.no}번 없음</span>}
              {pickedCmp?.studentIssues?.includes("name") && <span className="kvc-chip is-bad" title="확인서에 적힌 이름과 나이스 이름이 달라요">이름 다름 · 확인서 {pickedCmp.formNames.filter(n => n !== pickedCmp.neisName).join(", ")}</span>}
            </header>
            <div className="kvc-table-wrap"><table className="kvc-table">
              <thead><tr><th>시작일자</th><th>종료일자</th><th>영역구분</th><th className="ct">봉사활동내용</th><th>학교/개인<br />구분</th><th>장소 또는 주관<br />기관명</th><th>시간</th><th>시간<br />누계</th>{compared && <th>나이스</th>}</tr></thead>
              <tbody>{(pickedCmp ? pickedCmp.lines : (pickedLedger?.items || []).map(item => ({ form: item, issues: [] }))).map((line, i, all) => {
                const src = line.form || line.neis; const has = k => line.form && line.neis && line.issues.includes(k);
                const acc = all.slice(0, i + 1).reduce((sum, l) => sum + (l.form ? Number(l.form.hours) || 0 : 0), 0);
                const diff = (k, v) => has(k) ? <small className="diff">나이스 {v || "(빈칸)"}</small> : null;
                return <tr key={i} className={line.status && line.status !== "ok" ? `is-${["missing", "extra", "id", "name"].includes(line.status) ? line.status : "warn"}` : ""}>
                  <td className={`d${has("start") ? " x" : ""}`}>{neisDot(src.start)}{diff("start", neisDot(line.neis?.start))}</td>
                  <td className={`d${has("end") ? " x" : ""}`}>{neisDot(src.end)}{diff("end", neisDot(line.neis?.end))}</td>
                  <td className={`ar${has("area") ? " x" : ""}`}>{src.area || ""}{diff("area", line.neis?.area)}</td>
                  <td className={`ct${has("content") ? " x" : ""}`}>{src.content}{diff("content", line.neis?.content)}{line.form && canEdit && <button type="button" data-kdn-bare className="kvc-edit" onClick={() => editForm(line.form.formId)} title="이 확인서 고치기(날짜·활동명·영역·학생)" aria-label="이 확인서 고치기"><Pencil size={13} /></button>}</td>
                  <td>{line.form ? "학교" : (line.neis?.kind || "")}</td><td className="pl">{line.form ? line.form.place : line.neis?.place}</td>
                  <td className={`n${has("hours") ? " x" : ""}`}>{line.form && canEdit ? <HoursInput value={line.form.hours} onCommit={v => setHours(line.form.formId, line.form.rowIndex, v)} /> : line.form ? line.form.hours : line.neis?.hours}{diff("hours", line.neis?.hours)}</td><td className="n acc">{line.form ? acc : ""}</td>
                  {compared && <td className="iss">{line.status === "ok" ? <span className="kvc-chip is-ok">일치</span> : ISSUE_ORDER.filter(k => line.issues.includes(k)).map(issueChip)}
                    {line.issues.includes("id") && <small className="diff">확인서 {line.form.moved}</small>}
                    {line.issues.includes("name") && line.form && <small className="diff">확인서 {line.form.name}</small>}</td>}
                </tr>; })}
                {!(pickedCmp ? pickedCmp.lines.length : pickedLedger?.items.length) && <tr><td colSpan={compared ? 9 : 8} className="none">기록이 없어요.</td></tr>}
              </tbody>
            </table></div>
            {doc.neis?.at && <p className="kvc-note">나이스 엑셀 {new Date(doc.neis.at).toLocaleString("ko-KR", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" })} 기준 · 같은 반을 다시 올리면 바꿔 넣어요.</p>}
          </>}
        </section>
      </div>
      : <FormsView doc={doc} pending={pending} progress={progress} pct={pct} failed={failed} busy={busy} canEdit={canEdit}
        onAddBlank={() => setPending(cur => [{ id: `manual-${Date.now().toString(36)}`, file: "", page: 0, content: "", start: "", end: "", place: "광덕고등학교", areaMode: "auto", rows: Array.from({ length: 5 }, () => ({ grade: Number(grade) || null, cls: null, no: null, name: "", hours: null, struck: false, warn: [] })) }, ...cur])}
        focusId={focusForm} onStop={() => abortRef.current?.abort()} onSave={savePending} onDiscard={() => setPending([])} onPatch={patchForm} onRemove={removeForm} onUpload={() => fileRef.current?.click()} />}
  </div>;
}

function FormsView({ doc, pending, progress, pct, failed, busy, canEdit, onStop, onSave, onDiscard, onPatch, onRemove, onUpload, onAddBlank, focusId = "" }) {
  const warnCount = pending.reduce((n, f) => n + f.rows.filter(r => !r.struck && r.warn.length).length, 0);
  return <div className="kvc-forms">
    {busy && <div className="kvc-progress" role="status">
      <Loader2 size={16} className="spin" />
      <div className="t"><b>확인서 읽는 중 {progress.done}/{progress.total || "?"}장</b><small>{progress.file ? `${progress.file} · ${progress.page}쪽` : "글자 읽기 도구 준비 중(처음 한 번 몇 초 걸려요)"}</small></div>
      <div className="bar"><i style={{ width: `${pct}%` }} /></div>
      <button type="button" data-kdn-bare className="kvc-btn" onClick={onStop}>멈추기</button>
    </div>}
    {failed.length > 0 && <p className="kvc-alert"><AlertTriangle size={14} /> 표를 찾지 못한 쪽 {failed.length}개: {failed.slice(0, 6).map(f => `${f.file} ${f.page}쪽`).join(", ")}{failed.length > 6 ? " …" : ""}{canEdit && <button type="button" data-kdn-bare className="kvc-link" onClick={onAddBlank}>직접 입력하기</button>}</p>}
    {pending.length > 0 && <div className="kvc-review-h">
      <b>방금 읽은 확인서 {pending.length}장</b>
      {warnCount > 0 ? <span className="kvc-chip is-warn">확인할 칸 있는 줄 {warnCount}</span> : <span className="kvc-chip is-ok">확인할 칸 없음</span>}
      <span className="sp" />
      <button type="button" data-kdn-bare className="kvc-btn" disabled={busy} onClick={onDiscard}>버리기</button>
      <button type="button" data-kdn-bare className="kvc-btn is-main" disabled={busy} onClick={onSave}><Check size={15} /> 검토 끝, 저장</button>
    </div>}
    {pending.map(form => <FormCard key={form.id} form={form} isPending canEdit={canEdit} onPatch={onPatch} onRemove={onRemove} />)}
    {pending.length > 0 && doc.forms.length > 0 && <h4 className="kvc-sub">저장된 확인서 {doc.forms.length}장</h4>}
    {doc.forms.slice().sort((a, b) => String(a.start).localeCompare(String(b.start))).map(form => <FormCard key={form.id} form={form} focused={form.id === focusId} canEdit={canEdit} onPatch={onPatch} onRemove={onRemove} />)}
    {!pending.length && !doc.forms.length && !busy && <div className="kvc-empty kvc-drop">
      <Upload size={22} /><b>봉사활동 실시 확인서 PDF를 올려 주세요.</b>
      <small>스캔한 PDF 여러 개를 한 번에 올려도 돼요. 파일은 이 컴퓨터 안에서만 읽고, 읽은 글자(학생·시간)만 저장해요.</small>
      {canEdit && <button type="button" data-kdn-bare className="kvc-btn is-main" onClick={onUpload}><Upload size={15} /> 확인서 올리기</button>}
    </div>}
  </div>;
}

function HoursInput({ value, onCommit }) {
  const [v, setV] = useState(String(value ?? ""));
  useEffect(() => { setV(String(value ?? "")); }, [value]);
  const commit = () => { const n = Number(v); if (v !== "" && n >= 0 && n !== Number(value)) onCommit(n); else setV(String(value ?? "")); };
  return <input className="kvc-hours" inputMode="decimal" value={v} onChange={e => setV(e.target.value.replace(/[^\d.]/g, ""))} onBlur={commit} onKeyDown={e => { if (e.key === "Enter") e.currentTarget.blur(); if (e.key === "Escape") { setV(String(value ?? "")); e.currentTarget.blur(); } }} aria-label="인정 시간 고치기" title="인정 시간을 고쳐요(확인서에 저장)" />;
}

function FormCard({ form, isPending = false, focused = false, canEdit, onPatch, onRemove }) {
  const [open, setOpen] = useState(() => focused || (isPending && form.rows.some(r => !r.struck && r.warn.length)));
  const ref = useRef(null);
  useEffect(() => { if (focused) { setOpen(true); window.setTimeout(() => ref.current?.scrollIntoView({ block: "start", behavior: window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }), 60); } }, [focused]);
  const active = form.rows.filter(r => !r.struck);
  const warn = active.filter(r => r.warn.length).length;
  const set = (patch) => onPatch(form.id, f => ({ ...f, ...patch }), isPending);
  const setRow = (i, patch) => onPatch(form.id, f => ({ ...f, rows: f.rows.map((r, j) => j === i ? { ...r, ...patch, warn: r.warn.filter(k => !(k in patch)) } : r) }), isPending);
  const ro = !canEdit;
  const classes = [...new Set(active.map(r => r.cls).filter(Boolean))].sort((a, b) => a - b);
  return <article ref={ref} className={`kvc-card${warn ? " has-warn" : ""}${focused ? " is-focus" : ""}`}>
    <header>
      <button type="button" data-kdn-bare className="kvc-card-t" aria-expanded={open} onClick={() => setOpen(v => !v)}>
        <b>{form.content || "(활동 내용 없음)"}</b>
        <span className="meta">{neisDot(form.start)}{form.end ? ` ~ ${neisDot(form.end)}` : ""} · {active.length}명 · {active[0]?.grade || "?"}학년 {classes.length > 3 ? `${classes[0]}~${classes[classes.length - 1]}반` : classes.map(c => `${c}반`).join(" ")}</span>
        {warn > 0 && <span className="kvc-chip is-warn">확인 {warn}</span>}
        {form.file && <span className="src" title={form.file}>{form.file.replace(/\.pdf$/i, "")} {form.page}쪽</span>}
      </button>
      {canEdit && <button type="button" data-kdn-bare className="kvc-icon" onClick={() => onRemove(form.id, isPending)} aria-label="이 확인서 지우기" title="지우기"><Trash2 size={15} /></button>}
    </header>
    {open && <div className="kvc-card-b">
      <div className={`kvc-head2${form.preview ? " has-img" : ""}`}>{form.preview && <img className="kvc-preview" src={form.preview} alt="확인서 머리 부분 원본" />}
      <table className="kvc-fields"><tbody>
        <tr><th>활동 내용</th><td colSpan={3}><input disabled={ro} value={form.content} onChange={e => set({ content: e.target.value })} /></td></tr>
        <tr><th>시작일자</th><td><input type="date" disabled={ro} value={form.start} onChange={e => set({ start: e.target.value })} /></td><th>종료일자</th><td><input type="date" disabled={ro} value={form.end} onChange={e => set({ end: e.target.value })} /></td></tr>
        <tr><th>영역구분</th><td><select disabled={ro} value={form.areaMode || "auto"} onChange={e => set({ areaMode: e.target.value })} title="반 전체가 받는 봉사활동 사전교육·소양교육 등은 자율·자치활동, 나머지는 해당없음"><option value="auto">자동 · {CLASS_WIDE_HINT(form)}</option><option value="in">자율·자치활동</option><option value="none">해당없음</option></select></td><th>장소</th><td><input disabled={ro} value={form.place} onChange={e => set({ place: e.target.value })} /></td></tr>
      </tbody></table></div>
      <div className="kvc-table-wrap"><table className="kvc-rows">
        <thead><tr>{isPending && <th className="img">원본</th>}<th>학년</th><th>반</th><th>번호</th><th>이름</th><th>시간</th><th>지움</th></tr></thead>
        <tbody>{form.rows.map((row, i) => <tr key={i} className={row.struck ? "is-struck" : ""}>
          {isPending && <td className="img">{row.crop && <img src={row.crop} alt="" />}</td>}
          {["grade", "cls", "no"].map(k => <td key={k} className={row.warn.includes(k) ? "is-warn" : ""}><input inputMode="numeric" disabled={ro} value={row[k] ?? ""} onChange={e => setRow(i, { [k]: Number(e.target.value.replace(/\D/g, "")) || null })} aria-label={FIELD_LABEL[k]} /></td>)}
          <td className={row.warn.includes("name") ? "is-warn" : ""}><input disabled={ro} value={row.name} onChange={e => setRow(i, { name: e.target.value })} aria-label="이름" />{row.fixed && <small className="fix" title="명단과 이름이 같거나 한 글자만 달라 명단대로 고쳤어요">명단대로 고침{row.movedFrom || row.readName ? ` · 읽은 값 ${[row.movedFrom, row.readName].filter(Boolean).join(" ")}` : ""}</small>}{row.warn.includes("name") && row.rosterName && <small className="fix" title="이 반·번호의 명단 이름">명단: {row.rosterName}</small>}</td>
          <td className={row.warn.includes("hours") ? "is-warn" : ""}><input inputMode="numeric" disabled={ro} value={row.hours ?? ""} onChange={e => setRow(i, { hours: Number(e.target.value.replace(/[^\d.]/g, "")) || null })} aria-label="시간" /></td>
          <td><input type="checkbox" disabled={ro} checked={!!row.struck} onChange={e => setRow(i, { struck: e.target.checked })} aria-label="줄 그어 지운 학생(빼기)" title="줄 그어 지운 학생은 빼요" /></td>
        </tr>)}</tbody>
      </table></div>
      {canEdit && <button type="button" data-kdn-bare className="kvc-link" onClick={() => onPatch(form.id, f => ({ ...f, rows: [...f.rows, { grade: f.rows[0]?.grade || null, cls: null, no: null, name: "", hours: f.rows[0]?.hours || null, struck: false, warn: [] }] }), isPending)}>+ 학생 줄 더하기</button>}
    </div>}
  </article>;
}

const CSS = `
.kvc{display:grid;gap:12px;font-variant-numeric:tabular-nums}
.kvc-bar{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px}
.kvc-seg{display:inline-flex;gap:4px;padding:4px;border-radius:12px;background:var(--kdn-surface,#fff);border:1px solid var(--kdn-line,#e7e5e0)}
.kvc-seg button{padding:7px 14px;border:0;border-radius:9px;background:transparent;color:var(--kdn-ink-soft,#5b606b);font:inherit;font-size:14px;font-weight:700;cursor:pointer}
.kvc-seg button[aria-selected="true"]{background:#d9561a;color:#fff}
.kvc-seg button:not([aria-selected="true"]):hover{background:var(--kdn-surface-2,#f6f5f2)}
.kvc-seg em{font-style:normal;margin-left:4px;font-family:var(--kdn-num-font,inherit)}
.kvc-acts{display:flex;flex-wrap:wrap;gap:6px}
.kvc-btn{display:inline-flex;align-items:center;gap:6px;height:36px;padding:0 14px;border:1px solid var(--kdn-control-line,var(--kdn-line,#dcd9d2));border-radius:10px;background:var(--kdn-surface,#fff);color:var(--kdn-ink,#17181d);font:inherit;font-size:14px;font-weight:700;cursor:pointer;transition:background .15s,transform .1s}
.kvc-btn:hover:not(:disabled){background:var(--kdn-surface-2,#f6f5f2)}.kvc-btn:active:not(:disabled){transform:translateY(1px)}
.kvc-btn:disabled{opacity:.45;cursor:default}
.kvc-btn.is-main{background:#d9561a;border-color:#d9561a;color:#fff}.kvc-btn.is-main:hover:not(:disabled){background:#c24a12}
.kvc-main{display:grid;grid-template-columns:250px minmax(0,1fr);gap:12px;align-items:start}
@media (max-width:860px){.kvc-main{grid-template-columns:1fr}}
.kvc-side{display:grid;gap:8px;min-width:0;box-sizing:border-box;padding:10px;border:1px solid var(--kdn-line,#e7e5e0);border-radius:14px;background:var(--kdn-surface,#fff);position:sticky;top:76px}
.kvc-pick{display:grid;grid-template-columns:1fr 1fr;gap:6px}
.kvc-pick select{width:100%;min-width:0;box-sizing:border-box;height:34px;padding:0 8px;border:1px solid var(--kdn-control-line,var(--kdn-line));border-radius:9px;background:var(--kdn-surface,#fff);color:var(--kdn-ink);font:inherit;font-size:14px;font-weight:700}
.kvc-search{box-sizing:border-box;min-width:0;display:flex;align-items:center;gap:6px;height:34px;padding:0 10px;border:1px solid var(--kdn-control-line,var(--kdn-line));border-radius:9px;color:var(--kdn-muted)}
.kvc-search input{flex:1;min-width:0;border:0;background:transparent;font:inherit;font-size:14px;color:var(--kdn-ink);outline:none}
.kvc-only{display:flex;align-items:center;gap:6px;height:32px;padding:0 10px;border:1px solid var(--kdn-line);border-radius:9px;background:transparent;color:var(--kdn-ink-soft);font:inherit;font-size:13px;font-weight:700;cursor:pointer}
.kvc-only select{flex:1;min-width:0;height:28px;border:0;background:transparent;color:inherit;font:inherit;font-size:13px;font-weight:700;cursor:pointer;outline:none}.kvc-only.is-on{background:#fff4e5;border-color:#f3c58a;color:#8a4b00}
.kvc-list{list-style:none;margin:0;padding:0;display:grid;gap:2px;max-height:min(62vh,620px);overflow:auto}
.kvc-list button{display:grid;grid-template-columns:28px minmax(0,1fr) auto 52px;align-items:center;gap:6px;width:100%;padding:7px 8px;border:0;border-radius:8px;background:transparent;color:var(--kdn-ink);font:inherit;font-size:14px;text-align:left;cursor:pointer}
.kvc-list button:hover{background:var(--kdn-surface-2,#f6f5f2)}
.kvc-list button[aria-current="true"]{background:color-mix(in srgb,#d9561a 12%,transparent);box-shadow:inset 0 0 0 1px color-mix(in srgb,#d9561a 40%,transparent)}
.kvc-list .no{color:var(--kdn-muted);font-weight:700;text-align:right}.kvc-list .nm{font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.kvc-list .hr{text-align:right;font-weight:800;font-family:var(--kdn-num-font,inherit)}.kvc-list .hr small{margin-left:1px;font-size:12px;font-weight:600;color:var(--kdn-muted)}
.kvc-list .st{display:inline-grid;place-items:center;min-width:20px;height:20px;padding:0 5px;border-radius:99px;font-size:12px;font-weight:800}
.st.is-bad{background:#fde8e6;color:#b42318}.st.is-ok{background:#e3f4ea;color:#13804f}
.kvc-sheet{display:grid;gap:8px;min-width:0;padding:14px;border:1px solid var(--kdn-line,#e7e5e0);border-radius:14px;background:var(--kdn-surface,#fff)}
.kvc-sheet-h{display:flex;flex-wrap:wrap;align-items:baseline;gap:6px 12px}
.kvc-sheet-h h3{margin:0;font-size:17px;font-weight:800;color:#1f4fa3}
.kvc-sheet-h .tot{font-size:14px;color:var(--kdn-ink-soft)}
.kvc-sheet-h .cmp{margin-left:auto;font-size:14px;color:var(--kdn-ink-soft)}.kvc-sheet-h .cmp b{color:var(--kdn-ink)}.kvc-sheet-h .cmp b.is-diff{color:#b42318}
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
.kvc-chip.is-ok{background:#e3f4ea;color:#13804f}.kvc-chip.is-warn{background:#fff1d6;color:#8a4b00}.kvc-chip.is-bad{background:#fde8e6;color:#b42318}.kvc-chip.is-info{background:#e8effc;color:#1f4fa3}
.kvc-note{margin:0;font-size:13px;color:var(--kdn-muted)}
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
.kvc-card.has-warn{border-color:#f3c58a}.kvc-card{scroll-margin-top:84px}.kvc-card.is-focus{box-shadow:0 0 0 2px #d9561a}
.kvc-edit{display:inline-grid;place-items:center;width:26px;height:26px;margin-left:4px;vertical-align:middle;border:0;border-radius:7px;background:transparent;color:var(--kdn-muted);cursor:pointer}.kvc-edit:hover{background:color-mix(in srgb,#d9561a 12%,transparent);color:#c2410c}
.kvc-hours{width:48px;height:30px;padding:0 4px;border:1px solid transparent;border-radius:7px;background:transparent;color:inherit;font:inherit;font-weight:800;text-align:center;font-family:var(--kdn-num-font,inherit)}.kvc-hours:hover{border-color:var(--kdn-line)}.kvc-hours:focus{border-color:#d9561a;outline:none;background:var(--kdn-surface)}
.kvc-card>header{display:flex;align-items:center;gap:4px;padding-right:6px}
.kvc-card-t{display:flex;flex-wrap:wrap;align-items:center;gap:4px 10px;flex:1;min-width:0;padding:10px 14px;border:0;background:transparent;color:var(--kdn-ink);font:inherit;text-align:left;cursor:pointer}
.kvc-card-t b{font-size:15px}.kvc-card-t .meta{font-size:13px;color:var(--kdn-ink-soft)}.kvc-card-t .src{margin-left:auto;font-size:12.5px;color:var(--kdn-muted);max-width:280px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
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
`;
