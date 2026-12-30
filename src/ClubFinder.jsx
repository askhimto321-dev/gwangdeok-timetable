import LoadState from "./LoadState.jsx";
// 생기부 › 동아리: 반별 · 동아리별로 학생의 동아리·지도교사를 찾아요.
// 자료 두 가지: ① 동아리 최종 신청 결과(반별 시트 엑셀) ② 동아리 목록(지도교사) — 구글 시트 주소나 엑셀·CSV
// 학교 전체가 같이 쓰는 자료라 저장소 한 곳(kd_club_v1:연도)에 두고, 저장은 updateStorage로 최신 값에 고쳐 넣어요.
import { localYearKey } from "./schoolYear.js";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, Check, ChevronDown, ChevronRight, ChevronUp, Download, FileSpreadsheet, Link2, Loader2, MapPin, RefreshCw, Save, Search, Upload, UserRound, Users, X, Table2, BookOpen, Music, FlaskConical, Landmark, Palette, Trophy, Leaf, Code2, Orbit } from "lucide-react";
import { readStorage, updateStorage } from "./storage.js";
import { parseClubStudents, parseClubList, clubTable, sheetCsvUrl, parseCsv } from "./clubFinder.js";

import { emptyClub as EMPTY, loadClub, saveClub } from "./clubStorage.js";
import "./clubFinder.css";

function Campus(){
 return <svg className="cf-campus" aria-hidden="true" viewBox="0 0 410 160" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round">
 <path d="M0 149Q60 66 135 95T270 86T410 56V160H0" fill="currentColor" opacity=".09" stroke="none"/>
 <circle cx="344" cy="38" r="25" fill="#e8b84a" opacity=".34" stroke="none"/>
 <path d="M86 48q7-14 15 0q7-14 15 0M112 29q5-9 10 0q5-9 10 0M245 34h40q-2-7-11-6q-8-17-19 0q-7-1-10 6Z"/>
 <g fill="var(--cf-sky)"><path d="M72 160V79l128-22 153 24v79M71 79h286v6H71Z"/><path d="M178 160V42h54v118m-60-118 33-19 33 19Z"/><circle cx="205" cy="60" r="10"/></g>
 <path d="M205 53v7l6 3M205 23V4l18 5-18 5M183 160v-37h44v37M198 160v-36m14 36v-36M76 120h102m54 0h116M76 145h102m54 0h116"/>
 {Array.from({length:16},(_,i)=><g key={i} transform={'translate('+(i%8<4?82+24*(i%8):243+24*(i%4))+' '+(i<8?94:126)+')'}><path d="M0 0h16v14H0z" fill="currentColor" opacity=".18"/><path d="M0 0h16v14H0zM8 0v14"/></g>)}
 {[[42,155,1],[347,155,.65],[377,155,1.25],[69,155,.6]].map(([x,y,z],i)=><g key={i} transform={'translate('+x+' '+y+')scale('+z+')'}><path d="M-19-33Q-22-46-12-54Q-7-72 4-68Q13-68 17-48Q28-32 14-23Q-3-12-19-33Z" fill="var(--cf-sky)"/><path d="M0 4V-49m0 19 11-11M0-35l-10-9"/></g>)}
 </svg>
}

const clean = text => String(text ?? "").replace(/\s/g, "").toLowerCase();
const matches = (q, ...values) => values.some(value => clean(value).includes(clean(q)));
const sid = s => s.grade && s.cls && s.no ? s.grade + String(s.cls).padStart(2, "0") + String(s.no).padStart(2, "0") : "";
const roomNumber = s => [s.cls && s.cls+"반", s.no && String(s.no).padStart(2, "0")+"번"].filter(Boolean).join(" ") || "–";
const groupOf = s => [1,2,3].includes(Number(s.grade)) ? Number(s.grade) : -1;
const groupName = n => n === -1 ? "학년 미확인" : n+"학년";

function ClubIcon({ club }) {
  const icon = [[/독서|도서|글쓰기/, BookOpen], [/음악|노래|밴드/, Music], [/과학|물리|화학|생명/, FlaskConical],
    [/건축|역사/, Landmark], [/그림|미술|디자인/, Palette], [/스포츠|축구|농구|배구|풋살/, Trophy],
    [/기후|환경|생태/, Leaf], [/코딩|프로그래밍|컴퓨터/, Code2]];
  const Mark = icon.find(([test]) => test.test(club.name))?.[1] || Orbit;
  return <Mark size={17} aria-hidden="true" />;
}

function Teacher({ club }) {
  if (!club?.teacher) return <span className="cf-warn"><AlertTriangle size={15} /> 미확인</span>;
  return <span className="cf-teachers">
    {club.teacher.split(/[,，]/).map((name,i) => name.trim() && <span key={i}><UserRound size={14} />{name.trim()}</span>)}
    {club.fixed && <small title="직접 입력한 지도교사">직접</small>}
  </span>;
}

function SearchField({ value, set, label }) {
  return <label className="cf-search">
    <Search size={17} aria-hidden="true" />
    <input type="search" value={value} aria-label={label} placeholder={label} onChange={e => set(e.target.value)} />
  </label>;
}

function Choices({ label, options, value, set }) {
  return <div className="cf-options" role="group" aria-label={label}>
    {options.map(([key,title]) => <button key={key} type="button" data-kdn-bare aria-pressed={key === value} onClick={() => set(key)}>{title}</button>)}
  </div>;
}

function StudentInfo({ student:s, club, close, open }) {
  const dialog = useRef(null);
  useEffect(() => { dialog.current.showModal(); }, []);
  return <dialog ref={dialog} className="cf-info" aria-label="학생 동아리 정보" onClose={close}>
    <div className="cf-row"><h3>{s.name}</h3><button type="button" data-kdn-bare className="cf-btn" aria-label="닫기" onClick={() => dialog.current.close()}><X size={17} /></button></div>
    <p>{groupName(groupOf(s))} {roomNumber(s)} {sid(s) && " · "+sid(s)}</p>
    <h3>{s.club || "동아리 미배정"}</h3>
    {club && <>
      <p className="cf-row">지도교사 <Teacher club={club} /></p>
      <p><MapPin size={16} /> {s.place || club.place || "장소 미확인"}</p>
      <button type="button" data-kdn-bare className="cf-btn" onClick={() => { dialog.current.close(); open(s.club); }}>동아리 명단 이동 <ChevronRight size={16}/></button>
    </>}
  </dialog>;
}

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
  const [view, setViewRaw] = useState({ students: "class", clubs: "club" }[ui0.view] || ui0.view || "club");
  const [pickClub, setPickClubRaw] = useState(ui0.club || "");
  const setPickClub = v => { setPickClubRaw(v); writeUi({ club: v }); };
  const [clubQ, setClubQ] = useState("");
  const [compare, setCompare] = useState(false);
  const [expanded, setExpanded] = useState(true);
  const [railOpen, setRailOpen] = useState(false);
  const [byTeacher, setByTeacher] = useState(false);
  const [student, setStudent] = useState(null);
  const [memberQ, setMemberQ] = useState("");
  const [memberGrade, setMemberGrade] = useState(0);
  const [fixFilter, setFixFilter] = useState("missing");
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
    setLoadFailed(false); setLoadedYear(null); setStudent(null); setFixDraft({}); setDoc(EMPTY); setUrl("");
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
    if (q) { const c = byClub.get(s.club); return matches(q, s.name, s.club, c?.teacher, sid(s)); }
    return String(s.grade) === grade && (cls === "all" || String(s.cls) === cls);
  }).sort(order), [doc.students, q, grade, cls, byClub]);
  const missing = table.filter(c => !c.teacher);
  const oneClass = !q && cls !== "all";
  const cq = clubQ.trim();
  const clubShown = clubList.filter(c => matches(cq, c.name, c.teacher, c.place));
  if (byTeacher && !compare) clubShown.sort((a,b) => Number(!a.teacher)-Number(!b.teacher) || a.teacher.localeCompare(b.teacher, "ko"));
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
  }, [activeName, view, cq, loadedYear, compare, byTeacher, railOpen]);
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
  useEffect(() => { setMemberQ(""); setMemberGrade(0); }, [activeName]);
  const goClub = name => {
    setPickClub(name); setClubQ(""); setCompare(false); setRailOpen(false);
    setMemberQ(""); setMemberGrade(0); setView("club");
  };

  if (loadFailed || loadedYear !== year) return <LoadState title="동아리 명단" error={loadFailed && "연결을 확인하고 다시 불러오세요."} onRetry={retry}/>;
  const hasData = doc.students.length > 0;
  const tabView = hasData ? view : "data";
  const nameButton = s => <button type="button" data-kdn-bare className="cf-name" onClick={() => setStudent(s)}>{s.name}</button>;
  const download = (rows, scope) => <button type="button" data-kdn-bare className="cf-btn" disabled={!rows.length || !!busy} onClick={() => exportXlsx(rows, scope)}>
    {busy === "export" ? <Loader2 size={16} className="spin" /> : <Download size={16} />} 엑셀로 저장
  </button>;
  const status = <button type="button" data-kdn-bare className="cf-link" onClick={() => { setFixFilter(missing.length ? "missing" : "all"); setView("data"); }}>
    {missing.length ? <><AlertTriangle size={16} /> 지도교사 미확인 {missing.length}개</> : <><Check size={16} /> 지도교사 연결 완료</>} <ChevronRight size={16}/>
  </button>;
  const findClub = <SearchField value={clubQ} set={setClubQ} label="동아리·지도교사·장소" />;
  const noResults = <p className="cf-empty" role="status">{cq ? "검색 조건에 맞는 동아리가 없습니다." : "등록된 동아리가 없습니다."}</p>;
  const groups = members.some(s => groupOf(s) < 0) ? [1,2,3,-1] : [1,2,3];
  const filtered = members.filter(s => (!memberGrade || groupOf(s) === memberGrade) && matches(memberQ, s.name, sid(s), roomNumber(s)));
  const fixRows = clubList.filter(c => fixFilter === "all" || (fixFilter === "manual" ? c.fixed : !c.teacher))
    .sort((a, b) => Number(!!a.teacher) - Number(!!b.teacher));
  const source = src => src && [src.file || "구글 시트", src.at && new Date(src.at).toLocaleDateString("ko-KR"), src.by].filter(Boolean).join(" · ");

  return <div className="kcf">
    <div className="cf-row cf-top">
      <div className="cf-view" role="group" aria-label="동아리 보기">
        {[["club","동아리별"], ["class","반별"], ["data","데이터 관리"]].map(([key,label]) =>
          <button key={key} type="button" data-kdn-bare aria-pressed={tabView === key} disabled={!hasData && key !== "data"} onClick={() => setView(key)}>{label}</button>)}
      </div>
      {hasData && <small className="cf-totals">학생 {doc.students.length}명 · 동아리 {table.length}개</small>}
      {tabView === "club" && <Choices label="명단 형식" value={compare} set={v => {setCompare(v);setExpanded(true);}} options={[[false,<><Users size={16}/> 명단</>],[true,<><Table2 size={16}/> 편성표</>]]}/>}
    </div>

    {tabView === "club" && !compare && <div className="cf-layout">
      <aside className="cf-card cf-rail" aria-label="동아리 고르기">
        <button type="button" data-kdn-bare className="cf-mobile" aria-expanded={railOpen} onClick={() => setRailOpen(!railOpen)}>
          <Search size={16}/> 동아리·지도교사 찾기 {railOpen ? <ChevronUp size={16}/> : <ChevronDown size={16}/>}
        </button>
        <div className="cf-chooser">
          <div className="cf-toolbar">
            <div className="cf-row"><h3>동아리 찾기</h3><small>{cq ? "검색 " : "전체 "}{clubShown.length}개</small></div>
            {findClub}
            <Choices label="동아리 정렬" value={byTeacher} set={setByTeacher} options={[[false,"동아리순"],[true,"지도교사순"]]} />
          </div>
          <ul className="cf-list" role="listbox" aria-label="동아리" ref={clubOptions} onKeyDown={moveClub}>
            {clubShown.map(c => <li key={c.name} role="presentation">
              <button type="button" data-kdn-bare role="option" aria-label={c.name+" · 지도교사 "+(c.teacher || "미확인")+" · "+c.count[0]+"명"}
                aria-selected={c.name === activeName} tabIndex={c.name === activeName ? 0 : -1}
                onClick={() => { setPickClub(c.name); setRailOpen(false); }}>
                <span className="cf-art">{byTeacher ? <UserRound size={17}/> : <ClubIcon club={c} />}</span>
                <span>{byTeacher ? <>{c.teacher || "미확인"}<small>{c.name}</small></> : c.name}</span>
                <small>{!c.teacher && <AlertTriangle className="cf-warn" size={14} aria-label="지도교사 미확인"/>} {c.count[0]}명</small>
              </button>
            </li>)}
          </ul>
          {status}
        </div>
      </aside>
      {!club ? noResults : <section className="cf-card cf-main">
        <header className="cf-banner">
          <Campus />
          <div className="cf-row"><h2>{club.name}</h2><span className="cf-count">{members.length}명</span></div>
          <div className="cf-row cf-facts">
            <span>지도교사</span>
            {!club.teacher && canEdit ? <button type="button" data-kdn-bare className="cf-link" onClick={() => {setFixFilter("missing");setView("data");}}>지도교사 입력</button> : <Teacher club={club} />}
            <span className="cf-place"><MapPin size={17}/>{club.place || "장소 미확인"}</span>
          </div>
        </header>
        <div className="cf-row cf-tools">
          <Choices label="명단 학년" value={memberGrade} set={setMemberGrade} options={[[0,"전체"], ...groups.map(n => [n, groupName(n)])]} />
          <SearchField value={memberQ} set={setMemberQ} label="이름·학번 찾기" />
          {download(filtered, club.name)}
        </div>
        <div className="cf-roster">
          {groups.map(g => {
            const rows = filtered.filter(s => groupOf(s) === g);
            if (!rows.length) return null;
            return <section key={g} className="cf-band" data-year={g}>
              <h4>{groupName(g)}<small>{rows.length}명</small><span aria-hidden="true"><i style={{width: (rows.length / members.length * 100)+"%"}}/></span></h4>
              <div className="cf-people">{rows.map((s,i) => <div key={i}><small>{roomNumber(s)}</small>{nameButton(s)}</div>)}</div>
            </section>;
          })}
          {!filtered.length && <p className="cf-empty">조건에 맞는 학생이 없습니다.</p>}
        </div>
      </section>}
    </div>}

    {tabView === "club" && compare && <section className="cf-card cf-fill">
      <div className="cf-row"><h3>동아리 편성표 <small>{clubShown.length}개</small></h3>{status}{findClub}</div>
      {clubShown.length ? <table className="cf-compare cf-adapt">
        <colgroup><col style={{width:"26%"}}/><col style={{width:"21%"}}/><col style={{width:"15%"}}/>{[1,2,3].map(n => <col key={n} style={{width:"7%"}}/>)}<col/><col style={{width:"9%"}}/></colgroup>
        <thead><tr>{["동아리","지도교사","장소","1학년","2학년","3학년","합계","명단"].map(title => <th key={title} scope="col">{title}</th>)}</tr></thead>
        <tbody>{clubShown.map(c => {
          const selected = activeName === c.name && expanded;
          const toggle = () => {setPickClub(c.name);setExpanded(!selected);};
          return <React.Fragment key={c.name}>
            <tr className={selected ? "cf-picked" : ""}>
              <td data-label="동아리"><button type="button" data-kdn-bare className="cf-link" onClick={toggle} aria-expanded={selected}><ClubIcon club={c}/>{c.name}</button></td>
              <td data-label="지도교사"><Teacher club={c}/></td>
              <td data-label="장소">{c.place || "–"}</td>
              {[1,2,3].map(n => <td key={n} data-label={groupName(n)}>{c.count[n]}</td>)}
              <td data-label="합계"><strong>{c.count[0]}명</strong></td>
              <td data-label="명단"><button type="button" data-kdn-bare className="cf-btn" aria-expanded={selected} onClick={toggle}>{selected ? <><ChevronUp size={15}/> 접기</> : <><ChevronDown size={15}/> 보기</>}</button></td>
            </tr>
            {selected && <tr><td colSpan={8} className="cf-details">
              <div className="cf-breakdown">
                {groups.map(g => {
                  const rows = members.filter(s => groupOf(s) === g);
                  return <section key={g} data-year={g}>
                    <h4>{groupName(g)}　{rows.length}명</h4>
                    {rows.length ? <table>
                      <thead><tr><th>반</th><th>번호</th><th style={{width:"52%"}}>이름</th></tr></thead>
                      <tbody>{rows.map((s,i) => <tr key={i}><td>{s.cls ? s.cls+"반" : "–"}</td><td>{s.no || "–"}</td><td>{nameButton(s)}</td></tr>)}</tbody>
                    </table> : <p className="cf-empty">없음</p>}
                  </section>;
                })}
              </div>
              {download(members,c.name)}
            </td></tr>}
          </React.Fragment>;
        })}</tbody>
      </table> : noResults}
    </section>}

    {tabView === "class" && <section className="cf-card cf-fill">
      <div className="cf-row">
        <select aria-label="학년" value={grade} onChange={e => {setGrade(e.target.value);setQuery("");}}>
          {grades.map(g => <option key={g} value={g}>{g}학년</option>)}
        </select>
        <Choices label="반" value={!q && cls} set={v => {setCls(v);setQuery("");}}
          options={[...classCount.map(([c,n]) => [String(c),<>{c}반 <small>{n}명</small></>]),["all","전체"]]} />
        <small>{q ? "전교 검색 " : ""}{shown.length}명</small>
        <SearchField value={query} set={setQuery} label="이름·학번·동아리·교사" />
        {download(shown, q ? "찾기 "+q : cls === "all" ? grade+"학년" : grade+"-"+cls)}
      </div>
      {shown.length ? <div className="cf-class-grid">
        {[shown.slice(0,Math.ceil(shown.length/2)),shown.slice(Math.ceil(shown.length/2))].map((rows,k) => !!rows.length && <table key={k} className="cf-class">
          <colgroup><col style={{width:oneClass ? "12%" : "19%"}}/><col style={{width:"20%"}}/><col/><col style={{width:"28%"}}/></colgroup>
          <thead><tr><th>{oneClass ? "번호" : "반·번호"}</th><th>이름</th><th>동아리</th><th>지도교사</th></tr></thead>
          <tbody>{rows.map((s,i) => {
            const c = byClub.get(s.club);
            return <tr key={i}>
              <td>{oneClass ? s.no || "–" : (s.grade || "–")+"-"+(s.cls || "–")+" "+(s.no || "–")+"번"}</td>
              <td>{nameButton(s)}</td>
              <td title={s.place || c?.place || ""}>{s.club ? <button type="button" data-kdn-bare className="cf-link" onClick={() => goClub(s.club)} title={s.club+" 명단 보기"}>{s.club}</button> : "–"}</td>
              <td>{c ? <Teacher club={c}/> : "–"}</td>
            </tr>;
          })}</tbody>
        </table>)}
      </div> : <p className="cf-empty">찾는 학생이 없습니다.</p>}
    </section>}

    {tabView === "data" && <>
      <div className="cf-sources">
        <section className="cf-card cf-file">
          <FileSpreadsheet size={24}/>
          <div><h3>학생 신청 결과</h3><small>{doc.studentsSrc ? source(doc.studentsSrc)+" · "+doc.studentsSrc.count+"명" : "학년·반·번호·이름·동아리가 있는 반별 시트 엑셀"}</small></div>
          {canEdit && <>
            <input ref={stuRef} type="file" hidden accept=".xlsx,.xls,.csv" onChange={e => { uploadStudents(e.target.files?.[0]); e.target.value = ""; }} />
            <button type="button" data-kdn-bare className="cf-btn" disabled={!!busy} onClick={() => stuRef.current?.click()}>{busy === "students" ? <Loader2 size={16} className="spin"/> : <Upload size={16}/>} {doc.studentsSrc ? "엑셀 다시 올리기" : "엑셀 올리기"}</button>
          </>}
        </section>
        <section className="cf-card cf-file">
          <FileSpreadsheet size={24}/>
          <div><h3>동아리 목록 및 지도교사</h3><small>{doc.clubsSrc ? source(doc.clubsSrc)+" · "+doc.clubsSrc.count+"개" : "동아리 이름·지도교사 목록 엑셀 또는 구글 시트"}</small></div>
          {canEdit && <>
            <input ref={listRef} type="file" hidden accept=".xlsx,.xls,.csv" onChange={e => { uploadList(e.target.files?.[0]); e.target.value = ""; }} />
            <button type="button" data-kdn-bare className="cf-btn" disabled={!!busy} onClick={() => listRef.current?.click()}><Upload size={16}/> 엑셀로 올리기</button>
            <details>
              <summary>구글 시트에서 불러오기</summary>
              <div className="cf-row">
                <label className="cf-search"><Link2 size={16}/><input value={url} onChange={e => setUrl(e.target.value)} placeholder="구글 시트 주소 붙여넣기" aria-label="동아리 목록 구글 시트 주소"/></label>
                <button type="button" data-kdn-bare className="cf-btn" disabled={!!busy || !url.trim()} onClick={fetchList}>{busy === "clubs" ? <Loader2 size={16} className="spin" /> : <RefreshCw size={16}/>} 시트 불러오기</button>
              </div>
            </details>
          </>}
        </section>
      </div>

      {hasData && <section className="cf-card cf-fill">
        <div className="cf-row">
          <h3>지도교사 연결</h3>
          <Choices label="교사 연결 상태" value={fixFilter} set={setFixFilter} options={[["missing","미확인 "+missing.length],["manual","직접 입력 "+table.filter(c => c.fixed).length],["all","전체 "+table.length]]} />
          {canEdit && <button type="button" data-kdn-bare className={"cf-btn"+(dirty.length ? " cf-save" : "")} disabled={!dirty.length || !!busy} onClick={saveFixes}>
            {busy === "fix" ? <Loader2 size={16} className="spin"/> : <Save size={16}/>} {dirty.length ? dirty.length+"건 저장" : "저장됨"}
          </button>}
        </div>
        {fixRows.length ? <table className="cf-adapt">
          <colgroup><col/><col style={{width:"34%"}}/><col style={{width:"22%"}}/><col style={{width:"12%"}}/></colgroup>
          <thead><tr><th>동아리</th><th>지도교사</th><th>활동 장소</th><th>인원</th></tr></thead>
          <tbody>{fixRows.map(c => {
            const val = fixDraft[c.name] ?? (c.fixed ? c.teacher : "");
            const changed = dirty.some(([name]) => name === c.name);
            return <tr key={c.name}>
              <td data-label="동아리"><button type="button" data-kdn-bare className="cf-link" onClick={() => goClub(c.name)} title={c.listName && c.listName !== c.name ? "목록 이름 "+c.listName : "이 동아리 명단 보기"}>{c.name}</button></td>
              <td data-label="지도교사">{canEdit ? <label className="cf-edit">
                <input value={val} disabled={!!busy} className={changed ? "cf-changed" : ""} onChange={e => setFixDraft(d => ({ ...d, [c.name]: e.target.value }))}
                  onKeyDown={e => {
                    if (e.nativeEvent.isComposing) return;
                    if (e.key === "Enter") saveFixes();
                    if (e.key === "Escape") setFixDraft(d => { const { [c.name]: _gone, ...rest } = d; return rest; });
                  }}
                  aria-label={c.name+" 지도교사"} placeholder={c.teacher && !c.fixed ? c.teacher : "지도교사 입력"}/>
                {c.fixed && <small>직접</small>}
              </label> : <Teacher club={c} />}</td>
              <td data-label="장소">{c.place || "–"}</td><td data-label="인원">{c.count[0]}명</td>
            </tr>;
          })}</tbody>
        </table> : <p className="cf-empty">{fixFilter === "missing" ? "모든 동아리에 지도교사가 연결되었습니다." : "해당하는 동아리가 없습니다."}</p>}
      </section>}
    </>}
    {student && <StudentInfo student={student} club={byClub.get(student.club)} close={() => setStudent(null)} open={goClub}/>}
  </div>;
}
