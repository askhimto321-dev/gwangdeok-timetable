import LoadState from "./LoadState.jsx";
// 생기부 › 동아리: 반별 · 동아리별로 학생의 동아리·지도교사를 찾아요.
// 자료 두 가지: ① 동아리 최종 신청 결과(반별 시트 엑셀) ② 동아리 목록(지도교사) — 구글 시트 주소나 엑셀·CSV
// 학교 전체가 같이 쓰는 자료라 저장소 한 곳(kd_club_v1:연도)에 두고, 저장은 updateStorage로 최신 값에 고쳐 넣어요.
import { localYearKey } from "./schoolYear.js";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, Check, Download, FileSpreadsheet, LayoutGrid, Link2, Loader2, RefreshCw, Save, Search, Upload, UserRound, Users } from "lucide-react";
import { readStorage, updateStorage } from "./storage.js";
import { parseClubStudents, parseClubList, clubTable, sheetCsvUrl, parseCsv } from "./clubFinder.js";

import { emptyClub as EMPTY, loadClub, saveClub } from "./clubStorage.js";
// 고른 화면·학년·반은 이 브라우저에 기억해요(저장 뒤 화면이 다시 그려져도 그대로)
const UI_KEY = localYearKey("kd_club_ui_v1");
const readUi = () => { try { return JSON.parse(localStorage.getItem(UI_KEY) || "{}") || {}; } catch { return {}; } };
const writeUi = patch => { try { localStorage.setItem(UI_KEY, JSON.stringify({ ...readUi(), ...patch })); } catch { /* 기억은 편의 기능 */ } };

async function readSheets(file) {
  const mod = await import("xlsx"); const XLSX = mod.default?.utils ? mod.default : mod;
  if (/\.csv$/i.test(file.name)) return [{ name: file.name, rows: parseCsv(await file.text()) }];
  const wb = XLSX.read(await file.arrayBuffer(), { type: "array" });
  return wb.SheetNames.map(name => ({ name, rows: XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, defval: "", raw: false }) }));
}

export default function ClubFinder({ year, by = "", canEdit = true, showToast = () => {}, defaultGrade = "", defaultCls = "" }) {
  const [doc, setDoc] = useState(EMPTY);
  const [loadedYear, setLoadedYear] = useState(null);
  const [attempt,retry] = React.useReducer(n=>n+1,0);
  const [loadFailed, setLoadFailed] = useState(false);
  const [busy, setBusy] = useState("");
  const ui0 = useMemo(readUi, []);
  const [view, setViewRaw] = useState({ students: "class", clubs: "club" }[ui0.view] || ui0.view || "class");
  const [pickClub, setPickClubRaw] = useState(ui0.club || "");
  const setPickClub = v => { setPickClubRaw(v); writeUi({ club: v }); };
  const [clubQ, setClubQ] = useState("");
  const [fixAll, setFixAll] = useState(false);
  const [grade, setGradeRaw] = useState(String(ui0.grade || defaultGrade || ""));
  const [cls, setClsRaw] = useState(String(ui0.cls || defaultCls || ""));
  const setView = v => { setViewRaw(v); writeUi({ view: v }); };
  const setGrade = v => { setGradeRaw(v); writeUi({ grade: v }); };
  const setCls = v => { setClsRaw(v); writeUi({ cls: v }); };
  const [query, setQuery] = useState("");
  const [url, setUrl] = useState("");
  const [fixDraft, setFixDraft] = useState({});
  const stuRef = useRef(null), listRef = useRef(null);

  useEffect(() => {
    let alive = true;
    setLoadFailed(false); setLoadedYear(null); setFixDraft({}); setDoc(EMPTY); setUrl("");
    loadClub(readStorage,year).then(v => { if (!alive) return; setDoc(v); setUrl(v.clubsSrc?.url || ""); setLoadedYear(year); })
      .catch(() => { if (alive) { setLoadFailed(true); } });
    return () => { alive = false; };
  }, [year,attempt]);

  const save = async fn => {
    if (loadFailed || loadedYear !== year) { showToast("저장된 자료를 읽지 못해 저장하지 않았어요. 새로고침 뒤 다시 해 주세요."); return false; }
    try {
      const next = await saveClub(updateStorage, year, doc, fn);
      setDoc(next);
      return true;
    } catch (error) { showToast(error?.message || "저장하지 못했어요. 잠시 뒤 다시 해 주세요."); return false; }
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
  // 지도교사 고친 칸을 모아 한 번에 저장해요(저장소 최신 값에 고친 칸만 넣어요).
  const dirty = Object.entries(fixDraft).filter(([name, v]) => String(v).trim() !== String(doc.fix?.[name] || "").trim());
  const saveFixes = async () => {
    if (!dirty.length || busy) return;
    setBusy("fix");
    const edits = dirty.map(([name, v]) => [name, String(v).trim()]);
    if (await save(cur => { const fix = { ...(cur.fix || {}) }; edits.forEach(([name, v]) => { if (v) fix[name] = v; else delete fix[name]; }); return { ...cur, fix, fixSrc: { at: Date.now(), by } }; })) {
      setFixDraft({}); showToast(`지도교사 ${edits.length}곳을 저장했어요.`);
    }
    setBusy("");
  };

  const table = useMemo(() => clubTable(doc.students, doc.clubs, doc.fix), [doc.students, doc.clubs, doc.fix]);
  const byClub = useMemo(() => new Map(table.map(c => [c.name, c])), [table]);
  const grades = useMemo(() => [...new Set(doc.students.map(s => s.grade).filter(Boolean))].sort((a, b) => a - b), [doc.students]);
  const classCount = useMemo(() => { const m = new Map(); doc.students.filter(s => String(s.grade) === grade).forEach(s => m.set(s.cls, (m.get(s.cls) || 0) + 1)); return [...m.entries()].filter(([c]) => c).sort((a, b) => a[0] - b[0]); }, [doc.students, grade]);
  const classes = classCount.map(([c]) => c);
  useEffect(() => { if (grades.length && !grades.map(String).includes(grade)) setGrade(String(grades[0])); }, [grades, grade]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (classes.length && cls !== "all" && !classes.map(String).includes(cls)) setCls(String(classes[0])); }, [classes.join(","), cls]); // eslint-disable-line react-hooks/exhaustive-deps
  const clubList = useMemo(() => [...table].sort((a, b) => a.name.localeCompare(b.name, "ko")), [table]);
  useEffect(() => { if (clubList.length && !byClub.has(pickClub)) setPickClub(clubList[0].name); }, [clubList, byClub, pickClub]); // eslint-disable-line react-hooks/exhaustive-deps

  const q = query.trim();
  const order = (a, b) => a.grade - b.grade || a.cls - b.cls || a.no - b.no;
  const shown = useMemo(() => doc.students.filter(s => {
    if (q) { const c = byClub.get(s.club); return s.name.includes(q) || s.club.includes(q) || (c?.teacher || "").includes(q) || `${s.grade}${String(s.cls).padStart(2, "0")}${String(s.no).padStart(2, "0")}` === q; }
    return String(s.grade) === grade && (cls === "all" || String(s.cls) === cls);
  }).sort(order), [doc.students, q, grade, cls, byClub]);
  const missing = table.filter(c => !c.teacher);
  const oneClass = !q && cls !== "all";
  const cq = clubQ.trim();
  const clubShown = cq ? clubList.filter(c => c.name.includes(cq) || (c.teacher || "").includes(cq) || (c.place || "").includes(cq)) : clubList;
  // 검색 중에는 보이는 목록과 오른쪽 명단·엑셀의 대상이 항상 같아야 한다.
  const club = clubShown.find(c => c.name === pickClub) || clubShown[0];
  const activeName = club?.name;
  const members = useMemo(() => activeName ? doc.students.filter(s => s.club === activeName).sort(order) : [], [doc.students, activeName]);
  const clubOptions = useRef(null);
  useEffect(() => {
    const list = clubOptions.current;
    const option = list?.querySelector('[aria-selected="true"]');
    if (!option) return;
    const box = list.getBoundingClientRect(), row = option.getBoundingClientRect();
    if (row.top < box.top) list.scrollTop += row.top - box.top;
    else if (row.bottom > box.bottom) list.scrollTop += row.bottom - box.bottom;
  }, [activeName, view, cq, loadedYear]);
  const moveClub = event => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const options = [...event.currentTarget.querySelectorAll('[role="option"]')];
    const index = options.indexOf(event.target);
    if (index < 0) return;
    const target = { ArrowDown:index+1, ArrowUp:index-1, Home:0, End:options.length-1 }[event.key];
    if (typeof target !== "number") return;
    event.preventDefault();
    const i = Math.max(0, Math.min(target, options.length-1));
    setPickClub(clubShown[i].name);
    options[i].focus({preventScroll:true});
  };

  const exportXlsx = async (list, scope) => {
    setBusy("export");
    try {
      const mod = await import("xlsx"); const XLSX = mod.default?.utils ? mod.default : mod;
      const rows = [["학년", "반", "번호", "이름", "동아리", "지도교사", "장소"], ...list.map(s => { const c = byClub.get(s.club); return [s.grade, s.cls, s.no, s.name, s.club, c?.teacher || "", s.place || c?.place || ""]; })];
      const wb = XLSX.utils.book_new(); const ws = XLSX.utils.aoa_to_sheet(rows); ws["!cols"] = [6, 5, 6, 10, 24, 12, 14].map(wch => ({ wch }));
      XLSX.utils.book_append_sheet(wb, ws, "동아리"); XLSX.writeFile(wb, `동아리_${scope.replace(/[\\/:*?"<>|]/g, "")}.xlsx`);
    } catch { showToast("엑셀을 만들지 못했어요."); } finally { setBusy(""); }
  };
  const goClub = name => { setPickClub(name); setClubQ(""); setView("club"); };

  if (loadFailed || loadedYear !== year) return <LoadState title="동아리 명단" error={loadFailed && "연결을 확인하고 다시 불러오세요."} onRetry={retry}/>;
  const fmt = t => { if (!t) return ""; const d = new Date(t); return `${d.getMonth() + 1}.${d.getDate()}`; };
  const hasData = doc.students.length > 0;
  const split = (list, max, per0 = 12) => { const n = Math.min(max, Math.max(1, Math.ceil(list.length / per0))); const per = Math.ceil(list.length / n); return Array.from({ length: n }, (_, k) => list.slice(k * per, (k + 1) * per)).filter(x => x.length); };
  const fixRows = (fixAll ? clubList : clubList.filter(c => !c.teacher || c.fixed || fixDraft[c.name] !== undefined)).slice().sort((a, b) => (a.teacher ? 1 : 0) - (b.teacher ? 1 : 0));
  const tabView = !hasData ? "data" : view;

  return <div className="kcf">
    <style>{CSS}</style>
    <div className="kcf-bar">
      <div className="kcf-parts" role="tablist" aria-label="동아리 보기">
        <button type="button" data-kdn-bare role="tab" aria-selected={tabView === "class"} disabled={!hasData} onClick={() => setView("class")}><LayoutGrid size={14} /> 반별</button>
        <button type="button" data-kdn-bare role="tab" aria-selected={tabView === "club"} disabled={!hasData} onClick={() => setView("club")}><Users size={14} /> 동아리별</button>
        <button type="button" data-kdn-bare role="tab" aria-selected={tabView === "data"} onClick={() => setView("data")}><FileSpreadsheet size={14} /> 데이터 관리{(missing.length > 0 || !hasData) && <em className="warn" title={hasData ? "지도교사를 못 찾은 동아리" : "불러온 자료가 없어요"}>{hasData ? missing.length : "!"}</em>}</button>
      </div>
      {hasData && <dl className="kcf-kpi">
        <div><dt>학생</dt><dd>{doc.students.length}</dd></div>
        <div><dt>동아리</dt><dd>{table.length}</dd></div>
        <div className={missing.length ? "warn" : "ok"}><dt>지도교사 미확인</dt><dd>{missing.length}</dd></div>
      </dl>}
    </div>
    <input ref={stuRef} type="file" hidden accept=".xlsx,.xls,.csv" onChange={e => { uploadStudents(e.target.files?.[0]); e.target.value = ""; }} />
    <input ref={listRef} type="file" hidden accept=".xlsx,.xls,.csv" onChange={e => { uploadList(e.target.files?.[0]); e.target.value = ""; }} />

    {tabView === "class" && <section className="kcf-classview">
      <div className="kcf-classbar">
        <div className="kcf-seg" role="radiogroup" aria-label="학년">{grades.map(g => <button key={g} type="button" data-kdn-bare role="radio" aria-checked={!q && String(g) === grade} onClick={() => { setGrade(String(g)); setQuery(""); }}>{g}학년</button>)}</div>
        <div className="kcf-cls" role="radiogroup" aria-label="반">
          {classCount.map(([c, n]) => <button key={c} type="button" data-kdn-bare role="radio" aria-checked={!q && String(c) === cls} onClick={() => { setCls(String(c)); setQuery(""); }}><b>{c}반</b><small>{n}명</small></button>)}
          <button type="button" data-kdn-bare role="radio" className="all" aria-checked={!q && cls === "all"} onClick={() => { setCls("all"); setQuery(""); }}><b>전체</b><small>{classCount.reduce((t, [, n]) => t + n, 0)}명</small></button>
        </div>
        <div className="kcf-search"><Search size={15} aria-hidden="true" /><input type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder="이름·학번·동아리·교사" aria-label="학생 찾기" /></div>
      </div>
      <div className="kcf-main">
        <header className="kcf-mh">
          <h3>{q ? <>‘{q}’ 찾기</> : cls === "all" ? `${grade}학년 전체` : `${grade}학년 ${cls}반`}<span>{shown.length}명</span></h3>
          <button type="button" data-kdn-bare className="krw-btn" disabled={!shown.length || !!busy} onClick={() => exportXlsx(shown, q ? `찾기 ${q}` : cls === "all" ? `${grade}학년` : `${grade}-${cls}`)}>{busy === "export" ? <Loader2 size={14} className="spin" /> : <Download size={14} />} 엑셀로 저장</button>
        </header>
        {shown.length ? <div className="kcf-cols" style={{ "--n": shown.length > 3 ? 2 : 1 }}>
          {split(shown, shown.length > 3 ? 2 : 1, 1).map((part, k) => <table key={k} className="kcf-t kcf-stu">
            <colgroup>{!oneClass && <col className="c-gc" />}<col className="c-num" /><col className="c-name" /><col /><col className="c-teach" /></colgroup>
            <thead><tr>{!oneClass && <th>반</th>}<th>번호</th><th>이름</th><th className="h-club">동아리</th><th className="h-teach">지도교사</th></tr></thead>
            <tbody>{part.map((s, i) => { const c = byClub.get(s.club); return <tr key={`${s.grade}-${s.cls}-${s.no}-${i}`}>
              {!oneClass && <td className="n">{s.grade}-{s.cls}</td>}<td className="n">{s.no}</td><td className="nm">{s.name}</td>
              <td className="club" title={s.place || c?.place || ""}>{s.club ? <button type="button" data-kdn-bare onClick={() => goClub(s.club)} title={`${s.club} 명단 보기`}>{s.club}</button> : <span className="mu">–</span>}</td>
              <td className={`teach${c && !c.teacher ? " is-miss" : ""}`} title={c?.teacher || ""}>{c?.teacher || (s.club ? "미확인" : "")}</td>
            </tr>; })}</tbody>
          </table>)}
        </div> : <p className="kcf-none">찾는 학생이 없어요.</p>}
      </div>
    </section>}

    {tabView === "club" && <section className="kcf-md is-club">
      <aside className="kcf-rail" aria-label="동아리 고르기">
        <div className="kcf-search"><Search size={15} aria-hidden="true" /><input type="search" value={clubQ} onChange={e => setClubQ(e.target.value)} placeholder="동아리 · 지도교사 · 장소" aria-label="동아리 찾기" /></div>
        <ul className="kcf-clubs" role="listbox" aria-label="동아리" ref={clubOptions} onKeyDown={moveClub}>
          {clubShown.map(c => <li key={c.name} role="presentation"><button type="button" data-kdn-bare role="option" aria-selected={c.name === activeName} tabIndex={c.name === activeName ? 0 : -1} className={!c.teacher ? "is-miss" : ""} onClick={() => setPickClub(c.name)}>
            <b>{c.name}</b>
            <small className="kcf-advisor">
              {c.teacher ? <UserRound size={14} aria-hidden="true" /> : <AlertTriangle size={14} aria-hidden="true" />}
              <span>지도교사</span><span className="kcf-advisor-name">{c.teacher || "미확인"}</span>
            </small>
            <em>{c.count[0]}명</em>
          </button></li>)}
        </ul>
      </aside>
      {!club && <p className="kcf-none" role="status">{cq ? "검색 조건에 맞는 동아리가 없습니다." : "등록된 동아리가 없습니다."}</p>}
      {club && <div className="kcf-main">
        <header className="kcf-mh">
          <h3><strong>{club.name}</strong><span>{members.length}명</span></h3>
          <button type="button" data-kdn-bare className="krw-btn" disabled={!members.length || !!busy} onClick={() => exportXlsx(members, club.name)}>{busy === "export" ? <Loader2 size={14} className="spin" /> : <Download size={14} />} 엑셀로 저장</button>
        </header>
        <div className="kcf-facts">
          <dl>
            <div className="t"><dt>지도교사</dt><dd className={!club.teacher ? "is-miss" : ""}>{club.teacher || (!canEdit ? "미확인" : <button type="button" data-kdn-bare className="kcf-link" onClick={() => setView("data")}>지도교사 입력</button>)}{club.fixed && <small className="kcf-own" title="선생님이 직접 적은 지도교사">직접</small>}</dd></div>
            <div><dt>장소</dt><dd>{club.place || "–"}</dd></div>
          </dl>
          <div className="kcf-gbar" aria-label={`1학년 ${club.count[1] || 0}명, 2학년 ${club.count[2] || 0}명, 3학년 ${club.count[3] || 0}명`}>
            <div className="bar">{[1, 2, 3].map(g => club.count[g] ? <i key={g} className={`g${g}`} style={{ flexGrow: club.count[g] }} /> : null)}</div>
            <div className="lg">{[1, 2, 3].map(g => <span key={g} className={`g${g}`}><i />{g}학년 <b>{club.count[g] || 0}</b></span>)}</div>
          </div>
        </div>
        <div className="kcf-bygrade">
          {[1, 2, 3].map(g => { const list = members.filter(s => Number(s.grade) === g); return <section key={g} className={`g${g}`}>
            <h4>{g}학년<span>{list.length}명</span></h4>
            {list.length ? <table className="kcf-t kcf-mem">
              <colgroup><col className="c-gc" /><col className="c-num" /><col /></colgroup>
              <thead><tr><th>반</th><th>번호</th><th>이름</th></tr></thead>
              <tbody>{list.map((s, i) => <tr key={`${s.cls}-${s.no}-${i}`}><td className="n">{s.cls}반</td><td className="n">{s.no}</td><td className="nm">{s.name}</td></tr>)}</tbody>
            </table> : <p className="kcf-none">없음</p>}
          </section>; })}
        </div>
      </div>}
    </section>}

    {tabView === "data" && <section className="kcf-data">
      <div className="kcf-steps">
        <article className={`kcf-step${doc.studentsSrc ? " is-done" : ""}`}>
          <header><span className="no">{doc.studentsSrc ? <Check size={14} strokeWidth={3} /> : 1}</span><b>학생 신청 결과</b></header>
          <dl>
            <div><dt>파일</dt><dd title={doc.studentsSrc?.file || ""}>{doc.studentsSrc ? doc.studentsSrc.file.replace(/\.(xlsx?|csv)$/i, "") : <span className="mu">반별 시트(학년·반·번호·이름·동아리) 엑셀</span>}</dd></div>
            <div><dt>학생</dt><dd className="n">{doc.studentsSrc ? `${doc.studentsSrc.count}명` : "–"}</dd></div>
            <div><dt>불러온 날</dt><dd>{doc.studentsSrc ? `${fmt(doc.studentsSrc.at)}${doc.studentsSrc.by ? ` · ${doc.studentsSrc.by}` : ""}` : "–"}</dd></div>
          </dl>
          {canEdit && <div className="acts"><button type="button" data-kdn-bare className={`krw-btn${doc.studentsSrc ? "" : " pri"}`} disabled={!!busy} onClick={() => stuRef.current?.click()}>{busy === "students" ? <Loader2 size={14} className="spin" /> : <Upload size={14} />} {doc.studentsSrc ? "엑셀 다시 올리기" : "엑셀 올리기"}</button></div>}
        </article>
        <article className={`kcf-step${doc.clubsSrc ? " is-done" : ""}`}>
          <header><span className="no">{doc.clubsSrc ? <Check size={14} strokeWidth={3} /> : 2}</span><b>동아리 목록 · 지도교사</b></header>
          <dl>
            <div><dt>주소</dt><dd>{canEdit ? <div className="url"><Link2 size={15} aria-hidden="true" /><input value={url} onChange={e => setUrl(e.target.value)} placeholder="구글 시트 주소 붙여넣기" aria-label="동아리 목록 구글 시트 주소" /></div> : doc.clubsSrc ? (doc.clubsSrc.file || "구글 시트") : <span className="mu">없음</span>}</dd></div>
            <div><dt>동아리</dt><dd className="n">{doc.clubsSrc ? `${doc.clubsSrc.count}개` : "–"}{doc.clubsSrc?.file && <span className="mu"> · 엑셀 {doc.clubsSrc.file}</span>}</dd></div>
            <div><dt>불러온 날</dt><dd>{doc.clubsSrc ? `${fmt(doc.clubsSrc.at)}${doc.clubsSrc.by ? ` · ${doc.clubsSrc.by}` : ""}` : "–"}</dd></div>
          </dl>
          {canEdit && <div className="acts"><button type="button" data-kdn-bare className="krw-btn" disabled={!!busy || !url.trim()} onClick={fetchList}>{busy === "clubs" ? <Loader2 size={14} className="spin" /> : <RefreshCw size={14} />} 시트 불러오기</button><button type="button" data-kdn-bare className="krw-btn" disabled={!!busy} onClick={() => listRef.current?.click()}><Upload size={14} /> 엑셀로 올리기</button></div>}
        </article>
      </div>
      {hasData && <article className={`kcf-step is-wide${missing.length ? "" : " is-done"}`}>
        <header><span className="no">{missing.length ? 3 : <Check size={14} strokeWidth={3} />}</span><b>지도교사 맞추기</b>
          {missing.length > 0 && <span className="kcf-note"><AlertTriangle size={15} aria-hidden="true" /> 목록에서 못 찾은 동아리 {missing.length}개</span>}
          <span className="sp" />
          <label className="kcf-chk"><input type="checkbox" checked={fixAll} onChange={e => setFixAll(e.target.checked)} /> 전체 동아리 {table.length}개</label>
          {canEdit && <button type="button" data-kdn-bare className={`krw-btn kcf-save${dirty.length ? " is-dirty" : ""}`} disabled={!dirty.length || !!busy} onClick={saveFixes}>{busy === "fix" ? <Loader2 size={14} className="spin" /> : <Save size={14} />} {dirty.length ? `저장 ${dirty.length}` : "저장됨"}</button>}
        </header>
        {fixRows.length ? <div className="kcf-wrap"><table className="kcf-t kcf-club">
          <colgroup><col /><col className="c-teach2" /><col className="c-place" /><col className="c-num" /></colgroup>
          <thead><tr><th className="h-club">동아리</th><th className="h-teach">지도교사</th><th>장소</th><th>인원</th></tr></thead>
          <tbody>{fixRows.map(c => { const val = fixDraft[c.name] ?? (c.fixed ? c.teacher : ""); const changed = fixDraft[c.name] !== undefined && String(fixDraft[c.name]).trim() !== String(doc.fix?.[c.name] || "").trim(); return <tr key={c.name} className={!c.teacher ? "is-miss" : ""}>
            <td className="club"><span className="kcf-key" aria-hidden="true">동아리</span><button type="button" data-kdn-bare onClick={() => goClub(c.name)} title={c.listName && c.listName !== c.name ? `목록 이름: ${c.listName}` : "이 동아리 명단 보기"}>{c.name}</button></td>
            <td className="teach"><span className="kcf-key" aria-hidden="true">지도교사</span>{canEdit ? <div className={`fix${changed ? " is-changed" : ""}`}><input value={val} onChange={e => setFixDraft(d => ({ ...d, [c.name]: e.target.value }))} onKeyDown={e => { if (e.key === "Enter") saveFixes(); if (e.key === "Escape") setFixDraft(d => { const { [c.name]: _gone, ...rest } = d; return rest; }); }} aria-label={`${c.name} 지도교사`} placeholder={c.teacher && !c.fixed ? c.teacher : "지도교사 적기"} />{c.fixed && <small className="kcf-own" title="선생님이 직접 적은 지도교사">직접</small>}</div> : (c.teacher || <span className="miss">미확인</span>)}</td>
            <td><span className="kcf-key" aria-hidden="true">장소</span>{c.place || "–"}</td><td className="n"><span className="kcf-key" aria-hidden="true">인원</span>{c.count[0]}</td>
          </tr>; })}</tbody>
        </table></div> : <p className="kcf-none">못 찾은 지도교사가 없어요.</p>}
      </article>}
    </section>}
  </div>;
}

const CSS = `
.kcf{display:grid;grid-template-columns:minmax(0,1fr);min-width:0;gap:12px;font-variant-numeric:tabular-nums}
.kcf .mu{color:var(--kdn-muted,#8a8f99);font-weight:500}
.kcf-bar{display:flex;flex-wrap:wrap;align-items:center;gap:10px 16px}
.kcf-parts{display:inline-flex;gap:4px;padding:4px;border:1px solid var(--kdn-line,#e7e5e0);border-radius:12px;background:var(--kdn-surface-2,#f3f2ef)}
.kcf-parts button{display:inline-flex;align-items:center;gap:6px;height:38px;padding:0 16px;border:0;border-radius:9px;background:transparent;color:var(--kdn-ink-soft,#5b606b);font:inherit;font-size:14.5px;font-weight:800;cursor:pointer;transition:background-color .15s,color .15s,transform .1s}
.kcf-parts button:hover:not([aria-selected="true"]):not(:disabled){background:color-mix(in srgb,var(--kdn-ink,#17181d) 6%,transparent);color:var(--kdn-ink,#17181d)}.kcf-parts button:active:not(:disabled){transform:scale(.97)}
.kcf-parts button:disabled{opacity:.45;cursor:default}
.kcf-parts button[aria-selected="true"]{background:#17181d;color:#fff;box-shadow:0 2px 6px rgba(0,0,0,.18)}
.kcf-parts em{display:inline-grid;place-items:center;min-width:20px;height:20px;padding:0 6px;border-radius:99px;font-style:normal;font-size:12px;font-weight:800}.kcf-parts em.warn{background:#fff1d6;color:#94560a}
.kcf-parts button[aria-selected="true"] em.warn{background:#f59e0b;color:#1f1300}
.kcf-kpi{display:flex;gap:6px;margin:0}
.kcf-kpi div{display:flex;align-items:baseline;gap:6px;padding:6px 12px;border:1px solid var(--kdn-line,#e7e5e0);border-radius:10px;background:var(--kdn-surface,#fff)}
.kcf-kpi dt{font-size:13px;color:var(--kdn-ink-soft,#5b606b)}.kcf-kpi dd{margin:0;font-size:17px;font-weight:800}
.kcf-kpi .warn{border-color:#f0c98a;background:#fffaf0}.kcf-kpi .warn dd{color:#b45309}.kcf-kpi .ok dd{color:#15803d}
.kcf-md{display:grid;grid-template-columns:232px minmax(0,1fr);gap:12px;align-items:start}
.kcf-md.is-club{grid-template-columns:clamp(260px,24%,340px) minmax(0,1fr)}
.kcf-md>*{min-width:0}.kcf-search input{width:100%}
.kcf-rail{grid-template-columns:minmax(0,1fr);position:sticky;top:76px;display:grid;gap:10px;padding:12px;border:1px solid var(--kdn-line,#e7e5e0);border-radius:14px;background:var(--kdn-surface,#fff)}
.kcf-main{display:grid;grid-template-columns:minmax(0,1fr);gap:10px;align-content:start;min-width:0;padding:12px 14px 14px;border:1px solid var(--kdn-line,#e7e5e0);border-radius:14px;background:var(--kdn-surface,#fff)}
.kcf-mh{display:flex;align-items:center;flex-wrap:wrap;gap:8px 12px;min-width:0}
.kcf-mh h3{display:flex;align-items:baseline;gap:8px;min-width:0;line-height:1.4;overflow-wrap:anywhere;word-break:keep-all;margin:0 auto 0 0;font-size:18px;font-weight:800;color:var(--kdn-ink,#17181d)}.kcf-mh h3 strong{font-weight:inherit}.kcf-mh h3 span{white-space:nowrap;font-size:14px;font-weight:700;color:var(--kdn-ink-soft,#5b606b)}
.kcf-search{display:flex;align-items:center;gap:6px;height:36px;padding:0 10px;border:1px solid var(--kdn-line,#e2dfd8);border-radius:10px;background:var(--kdn-surface,#fff)}
.kcf-search svg{flex:none;color:var(--kdn-muted,#8a8f99)}.kcf-search input{flex:1;min-width:0;border:0;outline:0;background:transparent;color:var(--kdn-ink,#17181d);font:inherit;font-size:14px}
.kcf-search:focus-within{border-color:#0f766e;box-shadow:0 0 0 3px color-mix(in srgb,#0f766e 18%,transparent)}
.kcf-seg{display:grid;grid-auto-flow:column;grid-auto-columns:1fr;padding:3px;border-radius:11px;background:var(--kdn-surface-2,#f3f2ef);border:1px solid var(--kdn-line,#e7e5e0)}
.kcf-seg button{height:32px;border:0;border-radius:8px;background:transparent;color:var(--kdn-ink-soft,#5b606b);font:inherit;font-size:14px;font-weight:800;cursor:pointer;transition:background-color .15s,color .15s,transform .1s}
.kcf-seg button:hover{color:var(--kdn-ink,#17181d)}.kcf-seg button:active{transform:scale(.97)}
.kcf-seg button[aria-selected="true"],.kcf-seg button[aria-checked="true"]{background:var(--kdn-surface,#fff);color:#115e59;box-shadow:0 1px 2px rgba(15,23,42,.12)}
.kcf-clsgrid{display:grid;grid-template-columns:repeat(3,1fr);gap:5px}
.kcf-clsgrid button{display:grid;justify-items:center;gap:0;padding:6px 0;border:1px solid var(--kdn-line,#e2dfd8);border-radius:9px;background:var(--kdn-surface,#fff);color:var(--kdn-ink,#17181d);font:inherit;cursor:pointer;transition:background-color .15s,border-color .15s,transform .1s}
.kcf-clsgrid button b{font-size:14px;font-weight:800}.kcf-clsgrid button small{font-size:13px;color:var(--kdn-muted,#8a8f99)}
.kcf-clsgrid button:hover{background:var(--kdn-surface-2,#f6f5f2)}.kcf-clsgrid button:active{transform:scale(.97)}
.kcf-clsgrid button.all{grid-column:1/-1;grid-auto-flow:column;gap:6px;justify-content:center;align-items:baseline}
.kcf-clsgrid button[aria-selected="true"]{background:#0f766e;border-color:#0f766e;color:#fff}.kcf-clsgrid button[aria-selected="true"] small{color:#ccefe9}
.kcf-clubs{grid-template-columns:minmax(0,1fr);list-style:none;margin:0 -4px;padding:0 4px;display:grid;max-height:min(64vh,640px);overflow:auto;overscroll-behavior:contain}
.kcf-clubs li+li{border-top:1px solid var(--kdn-line,#eceae5)}
.kcf-clubs button{display:grid;grid-template-columns:minmax(0,1fr) auto;grid-template-areas:"n c" "t t";align-items:center;gap:4px 8px;width:100%;padding:9px 10px;border:0;border-radius:10px;background:transparent;color:var(--kdn-ink,#17181d);font:inherit;text-align:left;cursor:pointer;transition:background-color .15s}
.kcf-clubs b{grid-area:n;font-size:15.5px;font-weight:750;line-height:1.4;letter-spacing:-.01em;word-break:keep-all;overflow-wrap:anywhere}
.kcf-clubs .kcf-advisor{grid-area:t;display:grid;grid-template-columns:14px auto minmax(0,1fr);align-items:baseline;gap:5px;font-size:14px;font-weight:500;line-height:1.45;color:var(--kdn-ink-soft,#455969);word-break:keep-all;overflow-wrap:anywhere}
.kcf-advisor svg{align-self:start;margin-top:3px}
.kcf-advisor span:first-of-type{font-size:13px;font-weight:500;margin-right:3px}
.kcf-advisor .kcf-advisor-name{font-weight:600}
.kcf-clubs button:focus-visible{outline:2px solid currentColor;outline-offset:-2px}
.kcf-clubs:empty{display:none}
.kcf-key{display:none}
.kcf-clubs .is-miss small{color:#b45309;font-weight:700}
.kcf-clubs em{grid-area:c;min-width:42px;padding:2px 6px;border-radius:6px;align-self:start;line-height:1.45;background:var(--kdn-surface-2,#f3f2ef);font-style:normal;font-size:13px;font-weight:800;text-align:center;color:var(--kdn-ink-soft,#5b606b);font-variant-numeric:tabular-nums}
.kcf-clubs button:hover{background:var(--kdn-surface-2,#f6f5f2)}
.kcf-clubs button:active{transform:scale(.995)}
.kcf-clubs button[aria-selected="true"]{background:color-mix(in srgb,#0f766e 10%,var(--kdn-surface,#fff));box-shadow:inset 0 0 0 1.5px color-mix(in srgb,#0f766e 50%,transparent)}
.kcf-clubs button[aria-selected="true"] b{color:#115e59}.kcf-clubs button[aria-selected="true"] em{background:#0f766e;color:#fff}
.kcf-clubs li:has(button[aria-selected="true"])+li,.kcf-clubs li:has(+li button[aria-selected="true"]){border-top-color:transparent}
.kcf-t{width:100%;border-collapse:collapse;table-layout:fixed;font-size:14px}
.kcf-t th,.kcf-t td{border:1px solid var(--kdn-line,#e7e5e0);padding:7px 8px;text-align:center;vertical-align:middle}
.kcf-t thead th{background:var(--kdn-surface-2,#f6f5f2);font-size:13px;font-weight:800;color:var(--kdn-ink-soft,#5b606b)}
.kcf-t thead th.h-club{background:color-mix(in srgb,#0f766e 10%,var(--kdn-surface,#fff));color:#115e59}
.kcf-t thead th.h-teach{background:color-mix(in srgb,#ea580c 10%,var(--kdn-surface,#fff));color:#9a3412}
.kcf-t col.c-num{width:52px}.kcf-t col.c-gc{width:56px}.kcf-t col.c-name{width:84px}.kcf-t col.c-teach{width:124px}.kcf-t col.c-teach2{width:260px}.kcf-t col.c-place{width:140px}
.kcf-t td.nm{font-weight:700}
.kcf-t td.club{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.kcf-t td.club button{border:0;background:transparent;padding:2px 4px;border-radius:6px;color:#115e59;font:inherit;font-weight:700;cursor:pointer;text-decoration:underline;text-decoration-color:color-mix(in srgb,#0f766e 35%,transparent);text-underline-offset:3px;transition:background-color .15s}
.kcf-t td.club button:hover{background:#ecfaf8;text-decoration-color:currentColor}
.kcf-t td.teach{font-weight:700;color:var(--kdn-ink,#17181d)}
.kcf-t td.teach.is-miss,.kcf-t .miss{color:#b45309;font-weight:800}
.kcf-t td.sum{font-weight:800}
.kcf-cols{display:grid;grid-template-columns:repeat(var(--n,1),minmax(0,1fr));gap:12px;align-items:start}
@media (max-width:1180px){.kcf-cols{grid-template-columns:1fr}}
.kcf-classview{display:grid;gap:12px}
.kcf-classbar{display:flex;flex-wrap:wrap;align-items:center;gap:10px 14px;padding:10px 12px;border:1px solid var(--kdn-line,#e7e5e0);border-radius:14px;background:var(--kdn-surface,#fff)}
.kcf-classbar .kcf-seg{display:inline-grid}.kcf-classbar .kcf-seg button{padding:0 12px}
.kcf-classbar .kcf-search{margin-left:auto;width:240px}
.kcf-cls{display:flex;flex-wrap:wrap;gap:6px}
.kcf-cls button{display:grid;justify-items:center;align-content:center;gap:1px;min-width:60px;height:46px;padding:0 10px;border:1px solid var(--kdn-line,#e2dfd8);border-radius:10px;background:var(--kdn-surface,#fff);color:var(--kdn-ink,#17181d);font:inherit;cursor:pointer;transition:background-color .15s,border-color .15s,transform .1s}
.kcf-cls button b{font-size:14.5px;font-weight:800}.kcf-cls button small{font-size:12.5px;font-weight:700;color:var(--kdn-muted,#8a8f99)}
.kcf-cls button:hover:not([aria-checked="true"]){background:var(--kdn-surface-2,#f6f5f2)}.kcf-cls button:active{transform:scale(.97)}
.kcf-cls button.all{border-style:dashed}
.kcf-cls button[aria-checked="true"]{background:#0f766e;border-color:#0f766e;border-style:solid;color:#fff}.kcf-cls button[aria-checked="true"] small{color:#ccefe9}
.kcf-facts{display:flex;flex-wrap:wrap;align-items:stretch;gap:12px}
.kcf-facts dl{display:flex;flex-wrap:wrap;min-width:0;max-width:100%;margin:0;border:1px solid var(--kdn-line,#e7e5e0);border-radius:10px;overflow:hidden}
.kcf-facts dl div{display:flex;flex:auto;min-width:0;align-items:stretch}.kcf-facts dl div+div{border-left:1px solid var(--kdn-line,#e7e5e0)}
.kcf-facts dt{display:grid;flex:none;white-space:nowrap;place-items:center;padding:0 12px;background:var(--kdn-surface-2,#f6f5f2);font-size:13px;font-weight:800;color:var(--kdn-ink-soft,#5b606b);border-right:1px solid var(--kdn-line,#e7e5e0)}
.kcf-facts .t dt{background:color-mix(in srgb,#ea580c 10%,var(--kdn-surface,#fff));color:#9a3412}
.kcf-facts dd{display:flex;align-items:center;justify-content:center;flex:auto;min-width:0;margin:0;padding:8px 12px;font-size:15px;font-weight:650;word-break:keep-all;overflow-wrap:anywhere;text-align:center}.kcf-facts dd.is-miss{color:#b45309}
.kcf-gbar{flex:1;min-width:260px;display:grid;gap:6px;align-content:center;padding:8px 12px;border:1px solid var(--kdn-line,#e7e5e0);border-radius:10px}
.kcf-gbar .bar{display:flex;gap:2px;height:10px;border-radius:99px;overflow:hidden;background:var(--kdn-surface-2,#f3f2ef)}
.kcf-gbar .bar i{display:block;flex-basis:0}
.kcf-gbar .lg{display:flex;gap:14px;font-size:13px;font-weight:700;color:var(--kdn-ink-soft,#5b606b)}.kcf-gbar .lg b{color:var(--kdn-ink,#17181d);font-weight:800}
.kcf-gbar .lg span{display:inline-flex;align-items:center;gap:5px}.kcf-gbar .lg i{width:9px;height:9px;border-radius:3px}
.kcf-gbar .g1 i,.kcf-gbar .bar i.g1{background:#2563eb}.kcf-gbar .g2 i,.kcf-gbar .bar i.g2{background:#0f766e}.kcf-gbar .g3 i,.kcf-gbar .bar i.g3{background:#d97706}
.kcf-bygrade{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;align-items:start}
@media (max-width:1100px){.kcf-bygrade{grid-template-columns:1fr}}
.kcf-bygrade section{display:grid;min-width:0;grid-template-columns:minmax(0,1fr);gap:6px}
.kcf-bygrade h4{display:flex;align-items:baseline;gap:6px;margin:0;padding-left:2px;font-size:14.5px;font-weight:800}.kcf-bygrade h4 span{font-size:13px;color:var(--kdn-ink-soft,#5b606b)}
.kcf-bygrade h4::before{content:"";align-self:center;width:9px;height:9px;border-radius:3px}
.kcf-bygrade .g1 h4::before{background:#2563eb}.kcf-bygrade .g2 h4::before{background:#0f766e}.kcf-bygrade .g3 h4::before{background:#d97706}
.kcf-bygrade .g1 thead th{background:color-mix(in srgb,#2563eb 8%,var(--kdn-surface,#fff));color:#1e40af}
.kcf-bygrade .g2 thead th{background:color-mix(in srgb,#0f766e 9%,var(--kdn-surface,#fff));color:#115e59}
.kcf-bygrade .g3 thead th{background:color-mix(in srgb,#d97706 10%,var(--kdn-surface,#fff));color:#92400e}
.kcf-bygrade .kcf-none{padding:16px;border:1px dashed var(--kdn-line,#e2dfd8);border-radius:10px}
.kcf-mem td.nm{text-align:center}

.kcf-link{border:0;background:transparent;padding:0;color:#b45309;font:inherit;font-weight:800;cursor:pointer;text-decoration:underline;text-underline-offset:3px}
.kcf-own{margin-left:6px;font-size:13px;font-weight:700;padding:1px 7px;border-radius:99px;background:var(--kdn-surface-2,#f3f2ef);color:var(--kdn-ink-soft,#5b606b)}
.kcf-data{display:grid;grid-template-columns:minmax(0,1fr);gap:12px}
.kcf-steps{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
@media (max-width:980px){.kcf-steps{grid-template-columns:1fr}}
.kcf-step{display:grid;grid-template-columns:minmax(0,1fr);min-width:0;gap:10px;align-content:start;padding:14px;border:1px solid var(--kdn-line,#e7e5e0);border-radius:14px;background:var(--kdn-surface,#fff)}
.kcf-step>header{display:flex;flex-wrap:wrap;align-items:center;gap:8px 10px}
.kcf-step>header b{font-size:16px;font-weight:800}.kcf-step>header .sp{flex:1}
.kcf-step .no{display:inline-grid;place-items:center;width:26px;height:26px;border-radius:99px;background:#17181d;color:#fff;font-size:13px;font-weight:800}
.kcf-step.is-done .no{background:#15803d}
.kcf-steps .acts .krw-btn.pri{background:var(--kdn-accent,#006d59)!important;border-color:var(--kdn-accent,#006d59)!important;color:var(--kdn-accent-ink,#fff)!important}.kcf-steps .kcf-step:first-child .no{background:#1d4ed8}.kcf-steps .kcf-step:first-child dt{background:color-mix(in srgb,#1d4ed8 8%,var(--kdn-surface,#fff));color:#1e40af}.kcf-steps .kcf-step+.kcf-step .no{background:#0f766e}
[data-kd-ui="dark"] .kcf-steps .kcf-step:first-child dt{background:#1c2a47!important;color:#c3d5ff!important}
.kcf-step dl{display:grid;margin:0;border:1px solid var(--kdn-line,#e7e5e0);border-radius:10px;overflow:hidden}
.kcf-step dl div{display:grid;grid-template-columns:92px minmax(0,1fr);align-items:center}
.kcf-step dl div+div{border-top:1px solid var(--kdn-line,#e7e5e0)}
.kcf-step dt{align-self:stretch;display:grid;place-items:center;padding:8px;background:color-mix(in srgb,#0f766e 7%,var(--kdn-surface,#fff));color:#115e59;font-size:13px;font-weight:800;border-right:1px solid var(--kdn-line,#e7e5e0)}
.kcf-step dd{margin:0;padding:8px 10px;font-size:14px;font-weight:550;overflow-wrap:anywhere;word-break:keep-all;line-height:1.5}
.kcf-step .url{display:flex;align-items:center;gap:6px}.kcf-step .url svg{flex:none;color:var(--kdn-muted,#8a8f99)}
.kcf-step .url input{flex:1;min-width:0;height:32px;padding:0 8px;border:1px solid var(--kdn-line,#e2dfd8);border-radius:8px;background:var(--kdn-surface,#fff);color:var(--kdn-ink,#17181d);font:inherit;font-size:14px;font-weight:500}
.kcf-step .acts{display:flex;flex-wrap:wrap;gap:6px}
.kcf-chk{display:inline-flex;align-items:center;gap:6px;font-size:14px;font-weight:700;color:var(--kdn-ink-soft,#5b606b);cursor:pointer}
.kcf-save.is-dirty{background:#0f766e!important;border-color:#0f766e!important;color:#fff!important}
.kcf-wrap{overflow:auto;max-height:60vh;border-radius:10px}
.kcf-club thead th{position:sticky;top:0;z-index:1}
.kcf-club tr.is-miss td{background:#fffaf0}
.kcf-club td.teach .fix{display:flex;align-items:center;gap:6px}
.kcf-club td.teach .fix input{flex:1;min-width:0;height:32px;padding:0 8px;border:1px solid var(--kdn-line,#e2dfd8);border-radius:8px;background:var(--kdn-surface,#fff);color:var(--kdn-ink,#17181d);font:inherit;font-size:14px}
.kcf-club tr.is-miss td.teach .fix input{border-color:#f0c98a}
.kcf-club td.teach .fix.is-changed input{border-color:#0f766e;background:#ecfaf8}
.kcf-note{display:inline-flex;align-items:center;gap:6px;margin:0;font-size:14px;font-weight:700;color:#92400e}
.kcf-none{margin:0;padding:24px;text-align:center;color:var(--kdn-muted,#8a8f99)}
.kcf-empty{display:grid;justify-items:center;gap:6px;padding:36px 18px;border-radius:16px;border:1.5px dashed var(--kdn-line,#e2dfd8);color:var(--kdn-muted,#8a8f99);text-align:center}
@media (max-width:860px){.kcf-md,.kcf-md.is-club{grid-template-columns:1fr}.kcf-rail{position:static}.kcf-clubs{max-height:240px}}
@media (prefers-reduced-motion:reduce){.kcf-parts button,.kcf-seg button,.kcf-clsgrid button,.kcf-clubs button{transition:none}}
[data-kd-ui="dark"] .kcf-parts{background:#1b1d22!important;border-color:#30333b!important}
[data-kd-ui="dark"] .kcf .kcf-parts button[role="tab"][aria-selected="true"]{background:#ece9e2!important;color:#17181d!important;box-shadow:none!important}
[data-kd-ui="dark"] .kcf-seg button[aria-selected="true"],.kcf-seg button[aria-checked="true"]{background:#2b2e35!important;color:#9fe3da!important}
[data-kd-ui="dark"] .kcf-cls button[aria-checked="true"]{background:#14b8a6!important;border-color:#14b8a6!important;color:#04201d!important}
[data-kd-ui="dark"] .kcf-cls button[aria-checked="true"] small{color:#0b3b36!important}
[data-kd-ui="dark"] .kcf-seg button[aria-checked="true"]{background:#2b2e35!important;color:#9fe3da!important}
[data-kd-ui="dark"] .kcf-facts .t dt{background:#3a2516!important;color:#fdba8c!important}
[data-kd-ui="dark"] .kcf-bygrade .g1 thead th{background:#172338!important;color:#93c5fd!important}[data-kd-ui="dark"] .kcf-bygrade .g2 thead th{background:#183330!important;color:#9fe3da!important}[data-kd-ui="dark"] .kcf-bygrade .g3 thead th{background:#33260f!important;color:#fcd38d!important}
[data-kd-ui="dark"] .kcf-clsgrid button[aria-selected="true"]{background:#14b8a6!important;border-color:#14b8a6!important;color:#04201d!important}
[data-kd-ui="dark"] .kcf-clsgrid button[aria-selected="true"] small{color:#0b3b36!important}
[data-kd-ui="dark"] .kcf-clubs button[aria-selected="true"]{background:#183330!important}[data-kd-ui="dark"] .kcf-clubs button[aria-selected="true"] em{background:#2a8a80!important;color:#fff!important}
[data-kd-ui="dark"] .kcf-clubs button[aria-selected="true"] b,[data-kd-ui="dark"] .kcf-t td.club button{color:#7dd3c8!important}
[data-kd-ui="dark"] .kcf-t thead th.h-club,[data-kd-ui="dark"] .kcf-step dt{background:#183330!important;color:#9fe3da!important}
[data-kd-ui="dark"] .kcf-t thead th.h-teach{background:#3a2516!important;color:#fdba8c!important}
[data-kd-ui="dark"] .kcf-club tr.is-miss td,[data-kd-ui="dark"] .kcf-kpi .warn{background:#2b2418!important}
[data-kd-ui="dark"] .kcf-t td.teach.is-miss,[data-kd-ui="dark"] .kcf-t .miss,[data-kd-ui="dark"] .kcf-kpi .warn dd,[data-kd-ui="dark"] .kcf-note,[data-kd-ui="dark"] .kcf-clubs .is-miss small,[data-kd-ui="dark"] .kcf-link{color:#f5c77e!important}
[data-kd-ui="dark"] .kcf-step .no{background:#ece9e2!important;color:#17181d!important}[data-kd-ui="dark"] .kcf-step.is-done .no{background:#22c55e!important;color:#052e16!important}
[data-kd-ui="dark"] .kcf-save.is-dirty{background:#14b8a6!important;border-color:#14b8a6!important;color:#04201d!important}
[data-kd-ui="dark"] .kcf-club td.teach .fix.is-changed input{background:#183330!important;border-color:#2c8a80!important}
@media screen and (min-width:1001px) {
  html:root[data-kd-ui] body .kdr-page .kcf {
    & .kcf-cls button[aria-checked=true] small {color:inherit!important;opacity:1}
    & .kcf-cls button small {font-size:13px}
    & .kcf-clubs :is(b,small) {white-space:normal;overflow-wrap:anywhere}
    & .kcf-t {
      & :is(th,td) {height:36px; font-size:14px; line-height:1.4; vertical-align:middle}
      & td.n {font-weight:600; font-variant-numeric:tabular-nums}
      & col.c-name {width:106px}
      & col.c-teach {width:138px}
      & td.nm {font-weight:600; font-size:15px}
      & td:is(.nm,.teach,.club), & td.club button {
        overflow-wrap:anywhere; white-space:normal; word-break:keep-all; text-wrap:balance; max-width:100%;
      }
    }
  }
}
`;
