// 생기부 › 점검 › 동아리 찾기: 학생별 동아리·지도교사를 찾아요.
// 자료 두 가지: ① 동아리 최종 신청 결과(반별 시트 엑셀) ② 동아리 목록(지도교사) — 구글 시트 주소나 엑셀·CSV
// 학교 전체가 같이 쓰는 자료라 저장소 한 곳(kd_club_v1:연도)에 두고, 저장은 updateStorage로 최신 값에 고쳐 넣어요.
import React, { useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, Check, FileSpreadsheet, Link2, Loader2, RefreshCw, Search, Upload, Users } from "lucide-react";
import { readStorage, updateStorage } from "./storage.js";
import { parseClubStudents, parseClubList, clubTable, sheetCsvUrl, parseCsv } from "./clubFinder.js";

const EMPTY = { students: [], clubs: [], fix: {}, studentsSrc: null, clubsSrc: null };
const keyOf = year => `kd_club_v1:${year}`;

async function readSheets(file) {
  const mod = await import("xlsx"); const XLSX = mod.default?.utils ? mod.default : mod;
  if (/\.csv$/i.test(file.name)) return [{ name: file.name, rows: parseCsv(await file.text()) }];
  const wb = XLSX.read(await file.arrayBuffer(), { type: "array" });
  return wb.SheetNames.map(name => ({ name, rows: XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, defval: "", raw: false }) }));
}

export default function ClubFinder({ year, by = "", canEdit = true, showToast = () => {}, defaultGrade = "", defaultCls = "" }) {
  const [doc, setDoc] = useState(EMPTY);
  const [loaded, setLoaded] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [busy, setBusy] = useState("");
  const [view, setView] = useState("students");
  const [grade, setGrade] = useState(String(defaultGrade || ""));
  const [cls, setCls] = useState(String(defaultCls || ""));
  const [query, setQuery] = useState("");
  const [onlyClub, setOnlyClub] = useState("");
  const [url, setUrl] = useState("");
  const [fixDraft, setFixDraft] = useState({});
  const stuRef = useRef(null), listRef = useRef(null);

  useEffect(() => {
    let alive = true;
    readStorage(keyOf(year), EMPTY).then(v => { if (!alive) return; setDoc({ ...EMPTY, ...(v || {}) }); setUrl(v?.clubsSrc?.url || ""); setLoaded(true); })
      .catch(() => { if (alive) { setLoadFailed(true); setLoaded(true); } });
    return () => { alive = false; };
  }, [year]);

  const save = async fn => {
    if (loadFailed) { showToast("저장된 자료를 읽지 못해 저장하지 않았어요. 새로고침 뒤 다시 해 주세요."); return false; }
    try { const next = await updateStorage(keyOf(year), EMPTY, cur => fn({ ...EMPTY, ...(cur || {}) })); setDoc({ ...EMPTY, ...(next || {}) }); return true; }
    catch { showToast("저장하지 못했어요. 잠시 뒤 다시 해 주세요."); return false; }
  };

  const uploadStudents = async file => {
    if (!file) return; setBusy("students");
    try {
      const students = parseClubStudents(await readSheets(file));
      if (!students.length) { showToast("'학년·반·번호·이름·동아리' 머리줄이 있는 엑셀이 아니에요."); return; }
      if (await save(cur => ({ ...cur, students, studentsSrc: { file: file.name, at: Date.now(), by, count: students.length } }))) showToast(`학생 ${students.length}명의 동아리를 불러왔어요.`);
    } catch { showToast("엑셀을 읽지 못했어요."); } finally { setBusy(""); }
  };
  const applyList = async (rows, src) => {
    const clubs = parseClubList(rows);
    if (!clubs.length) { showToast("'동아리 이름'·'지도교사' 머리줄이 있는 목록이 아니에요."); return; }
    if (await save(cur => ({ ...cur, clubs, clubsSrc: { ...src, at: Date.now(), by, count: clubs.length } }))) showToast(`동아리 목록 ${clubs.length}개를 불러왔어요.`);
  };
  const uploadList = async file => {
    if (!file) return; setBusy("clubs");
    try { const sheets = await readSheets(file); const best = sheets.map(s => s.rows).find(rows => parseClubList(rows).length) || sheets[0]?.rows || []; await applyList(best, { file: file.name }); }
    catch { showToast("파일을 읽지 못했어요."); } finally { setBusy(""); }
  };
  const fetchList = async () => {
    const csv = sheetCsvUrl(url);
    if (!csv) { showToast("구글 시트 주소(docs.google.com/spreadsheets/…)를 넣어 주세요."); return; }
    setBusy("clubs");
    try {
      const res = await fetch(csv); if (!res.ok) throw new Error(String(res.status));
      const text = await res.text(); if (/^\s*</.test(text)) throw new Error("html");
      await applyList(parseCsv(text), { url: url.trim() });
    } catch { showToast("시트를 불러오지 못했어요. 공유가 '링크가 있는 모든 사용자'인지 확인하거나, 엑셀로 받아 올려 주세요."); }
    finally { setBusy(""); }
  };
  const saveFix = async name => {
    const v = String(fixDraft[name] ?? "").trim();
    if (await save(cur => { const fix = { ...(cur.fix || {}) }; if (v) fix[name] = v; else delete fix[name]; return { ...cur, fix }; })) { setFixDraft(d => { const { [name]: _gone, ...rest } = d; return rest; }); showToast(v ? `${name} 지도교사를 적었어요.` : `${name} 지도교사를 지웠어요.`); }
  };

  const table = useMemo(() => clubTable(doc.students, doc.clubs, doc.fix), [doc.students, doc.clubs, doc.fix]);
  const byClub = useMemo(() => new Map(table.map(c => [c.name, c])), [table]);
  const grades = useMemo(() => [...new Set(doc.students.map(s => s.grade).filter(Boolean))].sort((a, b) => a - b), [doc.students]);
  const classes = useMemo(() => [...new Set(doc.students.filter(s => String(s.grade) === grade).map(s => s.cls).filter(Boolean))].sort((a, b) => a - b), [doc.students, grade]);
  useEffect(() => { if (grades.length && !grades.map(String).includes(grade)) setGrade(String(grades[0])); }, [grades, grade]);
  useEffect(() => { if (classes.length && cls !== "all" && !classes.map(String).includes(cls)) setCls(String(classes[0])); }, [classes, cls]);

  const q = query.trim();
  const shown = useMemo(() => {
    const list = doc.students.filter(s => {
      if (onlyClub) return s.club === onlyClub;
      if (q) { const c = byClub.get(s.club); return s.name.includes(q) || s.club.includes(q) || (c?.teacher || "").includes(q) || `${s.grade}${String(s.cls).padStart(2, "0")}${String(s.no).padStart(2, "0")}` === q; }
      return String(s.grade) === grade && (cls === "all" || String(s.cls) === cls);
    });
    return list;
  }, [doc.students, onlyClub, q, grade, cls, byClub]);
  const missing = table.filter(c => !c.teacher);

  if (!loaded) return <div className="kcf-empty"><Loader2 size={18} className="spin" /> 불러오는 중…</div>;
  const fmt = t => { if (!t) return ""; const d = new Date(t); return `${d.getMonth() + 1}.${d.getDate()}`; };
  const hasData = doc.students.length > 0;

  return <div className="kcf">
    <style>{CSS}</style>
    <section className="kcf-src" aria-label="자료">
      <table className="kcf-t kcf-src-t">
        <colgroup><col className="c-k" /><col /><col className="c-n" /><col className="c-dt" /><col className="c-do" /></colgroup>
        <thead><tr><th>자료</th><th>파일 · 주소</th><th>개수</th><th>불러온 날</th><th>불러오기</th></tr></thead>
        <tbody>
          <tr>
            <th scope="row">학생 신청 결과</th>
            <td className="fn">{doc.studentsSrc ? <span title={doc.studentsSrc.file}><FileSpreadsheet size={15} aria-hidden="true" /> {doc.studentsSrc.file.replace(/\.(xlsx?|csv)$/i, "")}</span> : <span className="mu">반별 시트(학년·반·번호·이름·동아리) 엑셀</span>}</td>
            <td className="n">{doc.studentsSrc ? <>{doc.studentsSrc.count}<small>명</small></> : "–"}</td>
            <td className="dt">{fmt(doc.studentsSrc?.at)}{doc.studentsSrc?.by && <small>{doc.studentsSrc.by}</small>}</td>
            <td className="do">{canEdit && <button type="button" data-kdn-bare className="krw-btn" disabled={!!busy} onClick={() => stuRef.current?.click()}>{busy === "students" ? <Loader2 size={14} className="spin" /> : <Upload size={14} />} 엑셀 올리기</button>}</td>
          </tr>
          <tr>
            <th scope="row">동아리 목록</th>
            <td className="fn">{canEdit ? <div className="url"><Link2 size={15} aria-hidden="true" /><input value={url} onChange={e => setUrl(e.target.value)} placeholder="구글 시트 주소 붙여넣기" aria-label="동아리 목록 구글 시트 주소" /></div>
              : doc.clubsSrc ? <span>{doc.clubsSrc.file || "구글 시트"}</span> : <span className="mu">없음</span>}
              {doc.clubsSrc?.file && <small className="mu">엑셀: {doc.clubsSrc.file}</small>}</td>
            <td className="n">{doc.clubsSrc ? <>{doc.clubsSrc.count}<small>개</small></> : "–"}</td>
            <td className="dt">{fmt(doc.clubsSrc?.at)}{doc.clubsSrc?.by && <small>{doc.clubsSrc.by}</small>}</td>
            <td className="do">{canEdit && <><button type="button" data-kdn-bare className="krw-btn" disabled={!!busy || !url.trim()} onClick={fetchList}>{busy === "clubs" ? <Loader2 size={14} className="spin" /> : <RefreshCw size={14} />} 시트 불러오기</button>
              <button type="button" data-kdn-bare className="krw-btn" disabled={!!busy} onClick={() => listRef.current?.click()}><Upload size={14} /> 엑셀</button></>}</td>
          </tr>
        </tbody>
      </table>
      <input ref={stuRef} type="file" hidden accept=".xlsx,.xls,.csv" onChange={e => { uploadStudents(e.target.files?.[0]); e.target.value = ""; }} />
      <input ref={listRef} type="file" hidden accept=".xlsx,.xls,.csv" onChange={e => { uploadList(e.target.files?.[0]); e.target.value = ""; }} />
    </section>

    {!hasData ? <div className="kcf-empty"><Users size={20} /><b>동아리 신청 결과 엑셀을 올려 주세요.</b><span>반별 시트에 학년·반·번호·이름·동아리가 있는 파일이에요. 지도교사는 동아리 목록(구글 시트)에서 이름으로 찾아 붙여요.</span></div> : <>
      <div className="kcf-bar">
        <div className="krw-chk-view" role="tablist" aria-label="보는 형태">
          <button type="button" data-kdn-bare role="tab" aria-selected={view === "students"} onClick={() => setView("students")}><Users size={14} /> 학생별</button>
          <button type="button" data-kdn-bare role="tab" aria-selected={view === "clubs"} onClick={() => setView("clubs")}><FileSpreadsheet size={14} /> 동아리별{missing.length > 0 && <em className="warn" title="지도교사를 못 찾은 동아리">{missing.length}</em>}</button>
        </div>
        <dl className="kcf-kpi">
          <div><dt>학생</dt><dd>{doc.students.length}</dd></div>
          <div><dt>동아리</dt><dd>{table.length}</dd></div>
          <div className={missing.length ? "warn" : "ok"}><dt>지도교사 못 찾음</dt><dd>{missing.length}</dd></div>
        </dl>
      </div>

      {view === "students" ? <section className="kcf-pane">
        <div className="kcf-filter">
          <div className="kcf-search"><Search size={15} aria-hidden="true" /><input value={query} onChange={e => { setQuery(e.target.value); setOnlyClub(""); }} placeholder="이름 · 학번 · 동아리 · 지도교사" aria-label="학생 찾기" /></div>
          {!q && !onlyClub && <>
            <select value={grade} onChange={e => setGrade(e.target.value)} aria-label="학년">{grades.map(g => <option key={g} value={g}>{g}학년</option>)}</select>
            <select value={cls} onChange={e => setCls(e.target.value)} aria-label="반"><option value="all">전체 반</option>{classes.map(c => <option key={c} value={c}>{c}반</option>)}</select>
          </>}
          {onlyClub && <button type="button" data-kdn-bare className="kcf-tag" onClick={() => setOnlyClub("")} title="동아리 거르기 풀기">{onlyClub} ✕</button>}
          <span className="cnt">{shown.length}명</span>
        </div>
        <div className="kcf-wrap"><table className="kcf-t kcf-stu">
          <colgroup><col className="c-num" /><col className="c-num" /><col className="c-num" /><col className="c-name" /><col /><col className="c-teach" /><col className="c-place" /></colgroup>
          <thead><tr><th>학년</th><th>반</th><th>번호</th><th>이름</th><th className="h-club">동아리</th><th className="h-teach">지도교사</th><th>장소</th></tr></thead>
          <tbody>{shown.map((s, i) => { const c = byClub.get(s.club); return <tr key={`${s.grade}-${s.cls}-${s.no}-${i}`}>
            <td className="n">{s.grade}</td><td className="n">{s.cls}</td><td className="n">{s.no}</td><td className="nm">{s.name}</td>
            <td className="club">{s.club ? <button type="button" data-kdn-bare onClick={() => { setOnlyClub(s.club); setQuery(""); }} title="이 동아리 학생 모두 보기">{s.club}</button> : <span className="mu">–</span>}</td>
            <td className={`teach${c && !c.teacher ? " is-miss" : ""}`}>{c?.teacher || (s.club ? <span title="동아리 목록에서 찾지 못했어요. 동아리별에서 적어 주세요.">못 찾음</span> : "")}</td>
            <td>{s.place || c?.place || ""}</td>
          </tr>; })}
          {!shown.length && <tr><td colSpan={7} className="none">찾는 학생이 없어요.</td></tr>}</tbody>
        </table></div>
      </section>
      : <section className="kcf-pane">
        {missing.length > 0 && <p className="kcf-note"><AlertTriangle size={15} aria-hidden="true" /> 지도교사를 못 찾은 동아리 {missing.length}개는 목록과 이름이 달라요. 지도교사 칸에 적고 저장하면 학생별에도 나와요.</p>}
        <div className="kcf-wrap"><table className="kcf-t kcf-club">
          <colgroup><col /><col className="c-teach2" /><col className="c-place" /><col className="c-num" /><col className="c-num" /><col className="c-num" /><col className="c-num" /></colgroup>
          <thead><tr><th className="h-club">동아리</th><th className="h-teach">지도교사</th><th>장소</th><th>1학년</th><th>2학년</th><th>3학년</th><th>합계</th></tr></thead>
          <tbody>{[...table].sort((a, b) => (a.teacher ? 1 : 0) - (b.teacher ? 1 : 0)).map(c => { const editing = fixDraft[c.name] !== undefined; return <tr key={c.name} className={!c.teacher ? "is-miss" : ""}>
            <td className="club"><button type="button" data-kdn-bare onClick={() => { setOnlyClub(c.name); setQuery(""); setView("students"); }} title={c.listName && c.listName !== c.name ? `목록 이름: ${c.listName}` : "이 동아리 학생 보기"}>{c.name}</button></td>
            <td className="teach">{editing ? <div className="fix"><input autoFocus value={fixDraft[c.name]} onChange={e => setFixDraft(d => ({ ...d, [c.name]: e.target.value }))} onKeyDown={e => { if (e.key === "Enter") saveFix(c.name); if (e.key === "Escape") setFixDraft(d => { const { [c.name]: _gone, ...rest } = d; return rest; }); }} aria-label={`${c.name} 지도교사`} placeholder="지도교사" /><button type="button" data-kdn-bare className="krw-btn" onClick={() => saveFix(c.name)}><Check size={14} /> 저장</button></div>
              : <div className="val">{c.teacher ? <span>{c.teacher}</span> : <span className="miss">못 찾음</span>}{c.fixed && <small title="선생님이 직접 적은 지도교사">직접</small>}{canEdit && <button type="button" data-kdn-bare className="kcf-edit" onClick={() => setFixDraft(d => ({ ...d, [c.name]: c.fixed ? c.teacher : "" }))}>{c.teacher ? "고치기" : "적기"}</button>}</div>}</td>
            <td>{c.place}</td>
            {[1, 2, 3].map(g => <td key={g} className="n">{c.count[g] || ""}</td>)}<td className="n sum">{c.count[0]}</td>
          </tr>; })}</tbody>
        </table></div>
      </section>}
    </>}
  </div>;
}

const CSS = `
.kcf{display:grid;gap:12px;font-variant-numeric:tabular-nums}
.kcf-src{border:1px solid var(--kdn-line,#e7e5e0);border-radius:14px;overflow:hidden;background:var(--kdn-surface,#fff)}
.kcf-t{width:100%;border-collapse:collapse;table-layout:fixed;font-size:14px}
.kcf-t th,.kcf-t td{border:1px solid var(--kdn-line,#e7e5e0);padding:8px 10px;text-align:center;vertical-align:middle}
.kcf-t thead th{background:var(--kdn-surface-2,#f6f5f2);font-size:13px;font-weight:800;color:var(--kdn-ink-soft,#5b606b)}
.kcf-src-t{border-style:hidden}
.kcf-src-t col.c-k{width:130px}.kcf-src-t col.c-n{width:80px}.kcf-src-t col.c-dt{width:110px}.kcf-src-t col.c-do{width:240px}
.kcf-src-t tbody th{font-weight:800;background:color-mix(in srgb,#0f766e 7%,var(--kdn-surface,#fff));color:#115e59}
.kcf-src-t td.fn{text-align:left}.kcf-src-t td.fn span{display:inline-flex;align-items:center;gap:6px;font-weight:700;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.kcf-src-t td.fn svg{flex:none;color:#1d7a46}
.kcf-src-t td.fn small{display:block;margin-top:3px;font-size:13px}
.kcf-src-t .url{display:flex;align-items:center;gap:6px}.kcf-src-t .url svg{flex:none;color:var(--kdn-muted,#8a8f99)}
.kcf-src-t .url input{flex:1;min-width:0;height:34px;padding:0 10px;border:1px solid var(--kdn-line,#e2dfd8);border-radius:8px;background:var(--kdn-surface,#fff);color:var(--kdn-ink,#17181d);font:inherit;font-size:14px}
.kcf-src-t td.n small,.kcf-t td.n small{margin-left:1px;font-size:13px;color:var(--kdn-muted,#8a8f99)}
.kcf-src-t td.dt small{display:block;font-size:13px;color:var(--kdn-muted,#8a8f99)}
.kcf-src-t td.do{white-space:nowrap}.kcf-src-t td.do .krw-btn{margin:2px}
.kcf .mu{color:var(--kdn-muted,#8a8f99);font-weight:500}
.kcf-bar{display:flex;flex-wrap:wrap;align-items:center;gap:10px 16px}
.kcf-bar .krw-chk-view em{display:inline-grid;place-items:center;min-width:20px;height:20px;padding:0 6px;border-radius:99px;font-style:normal;font-size:12px;font-weight:800}
.kcf-bar .krw-chk-view em.warn{background:#fff1d6;color:#94560a}
.kcf-kpi{display:flex;gap:6px;margin:0}
.kcf-kpi div{display:flex;align-items:baseline;gap:6px;padding:6px 12px;border:1px solid var(--kdn-line,#e7e5e0);border-radius:10px;background:var(--kdn-surface,#fff)}
.kcf-kpi dt{font-size:13px;color:var(--kdn-ink-soft,#5b606b)}.kcf-kpi dd{margin:0;font-size:17px;font-weight:800}
.kcf-kpi .warn{border-color:#f0c98a;background:#fffaf0}.kcf-kpi .warn dd{color:#b45309}.kcf-kpi .ok dd{color:#15803d}
.kcf-pane{display:grid;gap:10px;padding:12px;border:1px solid var(--kdn-line,#e7e5e0);border-radius:14px;background:var(--kdn-surface,#fff)}
.kcf-filter{display:flex;flex-wrap:wrap;align-items:center;gap:8px}
.kcf-search{display:flex;align-items:center;gap:6px;width:280px;max-width:100%;height:36px;padding:0 10px;border:1px solid var(--kdn-line,#e2dfd8);border-radius:10px;background:var(--kdn-surface,#fff)}
.kcf-search svg{flex:none;color:var(--kdn-muted,#8a8f99)}.kcf-search input{flex:1;min-width:0;border:0;outline:0;background:transparent;color:var(--kdn-ink,#17181d);font:inherit;font-size:14px}
.kcf-search:focus-within{border-color:#0f766e;box-shadow:0 0 0 3px color-mix(in srgb,#0f766e 18%,transparent)}
.kcf-filter select{height:36px;padding:0 10px;border:1px solid var(--kdn-line,#e2dfd8);border-radius:10px;background:var(--kdn-surface,#fff);color:var(--kdn-ink,#17181d);font:inherit;font-size:14px;font-weight:700}
.kcf-filter .cnt{margin-left:auto;font-size:13px;color:var(--kdn-ink-soft,#5b606b)}
.kcf-tag{height:32px;padding:0 12px;border:1px solid #99d5cf;border-radius:99px;background:#ecfaf8;color:#115e59;font:inherit;font-size:13px;font-weight:800;cursor:pointer;transition:background-color .15s,transform .1s}.kcf-tag:hover{background:#d8f3ef}.kcf-tag:active{transform:scale(.97)}
.kcf-wrap{overflow:auto;max-height:70vh;border-radius:10px}
.kcf-stu col.c-num,.kcf-club col.c-num{width:64px}.kcf-stu col.c-name{width:120px}.kcf-t col.c-teach{width:170px}.kcf-t col.c-teach2{width:240px}.kcf-t col.c-place{width:150px}
.kcf-stu thead th,.kcf-club thead th{position:sticky;top:0;z-index:1}
.kcf-t thead th.h-club{background:color-mix(in srgb,#0f766e 10%,var(--kdn-surface,#fff));color:#115e59}
.kcf-t thead th.h-teach{background:color-mix(in srgb,#ea580c 10%,var(--kdn-surface,#fff));color:#9a3412}
.kcf-t td.nm{font-weight:700}
.kcf-t td.club button{border:0;background:transparent;padding:2px 4px;border-radius:6px;color:#115e59;font:inherit;font-weight:700;cursor:pointer;text-decoration:underline;text-decoration-color:color-mix(in srgb,#0f766e 35%,transparent);text-underline-offset:3px;transition:background-color .15s}
.kcf-t td.club button:hover{background:#ecfaf8;text-decoration-color:currentColor}
.kcf-t td.teach{font-weight:700;color:var(--kdn-ink,#17181d)}
.kcf-t td.teach.is-miss,.kcf-t td.teach .miss{color:#b45309;font-weight:800}
.kcf-club tr.is-miss td{background:#fffaf0}
.kcf-club td.teach .val{display:flex;align-items:center;justify-content:center;gap:6px;flex-wrap:wrap}
.kcf-club td.teach .val small{font-size:12.5px;font-weight:800;padding:1px 7px;border-radius:99px;background:var(--kdn-surface-2,#f3f2ef);color:var(--kdn-ink-soft,#5b606b)}
.kcf-edit{height:28px;padding:0 10px;border:1px solid var(--kdn-line,#e2dfd8);border-radius:8px;background:var(--kdn-surface,#fff);color:var(--kdn-ink-soft,#5b606b);font:inherit;font-size:13px;font-weight:700;cursor:pointer;transition:background-color .15s,transform .1s}.kcf-edit:hover{background:var(--kdn-surface-2,#f6f5f2)}.kcf-edit:active{transform:scale(.97)}
.kcf-club td.teach .fix{display:flex;gap:6px}.kcf-club td.teach .fix input{flex:1;min-width:0;height:32px;padding:0 8px;border:1px solid #f0c98a;border-radius:8px;background:var(--kdn-surface,#fff);color:var(--kdn-ink,#17181d);font:inherit;font-size:14px}
.kcf-club td.sum{font-weight:800}
.kcf-t td.none{padding:28px;color:var(--kdn-muted,#8a8f99)}
.kcf-note{display:flex;align-items:center;gap:6px;margin:0;font-size:14px;color:#92400e}
.kcf-empty{display:grid;justify-items:center;gap:6px;padding:36px 18px;border-radius:16px;border:1.5px dashed var(--kdn-line,#e2dfd8);color:var(--kdn-muted,#8a8f99);text-align:center}.kcf-empty b{color:var(--kdn-ink,#17181d);font-size:15px}.kcf-empty span{font-size:14px;max-width:520px}
[data-kd-ui="dark"] .kcf-src-t tbody th{background:#183330!important;color:#9fe3da!important}
[data-kd-ui="dark"] .kcf-t thead th.h-club{background:#183330!important;color:#9fe3da!important}
[data-kd-ui="dark"] .kcf-t thead th.h-teach{background:#3a2516!important;color:#fdba8c!important}
[data-kd-ui="dark"] .kcf-t td.club button{color:#7dd3c8!important}
[data-kd-ui="dark"] .kcf-club tr.is-miss td,[data-kd-ui="dark"] .kcf-kpi .warn{background:#2b2418!important}
[data-kd-ui="dark"] .kcf-t td.teach.is-miss,[data-kd-ui="dark"] .kcf-t td.teach .miss,[data-kd-ui="dark"] .kcf-kpi .warn dd,[data-kd-ui="dark"] .kcf-note{color:#f5c77e!important}
[data-kd-ui="dark"] .kcf-tag{background:#183330!important;border-color:#2c5a54!important;color:#9fe3da!important}
@media (max-width:760px){.kcf-src-t col.c-do{width:150px}.kcf-src-t col.c-dt{width:80px}.kcf-src-t col.c-k{width:96px}}
`;
