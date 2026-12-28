import { NameEntryButton } from "./GradeNameEntry.jsx";
// 성적 산출 결과(새 UI) 보기 B·C. A(대시보드)는 TeacherGradeAnalyzer.jsx의 기존 지표·등급컷·표를 그대로 씁니다.
// B: 학생 목록 + 오른쪽 상세 / C: 점수 분포 차트(점 하나 = 학생, 세로선 = 등급컷).
import React from "react";
import { ArrowLeft, BarChart3, ChevronRight, Columns3, Layers, ListChecks, MapPin, PencilLine, Search, Target, Users } from "lucide-react";
import { SectionMark } from "./ToolMark.jsx";
import { getUiMode, rawColors } from "./uiMode.js";

const fmt = (value, digits = 1) => (value == null || !Number.isFinite(Number(value)) ? "-" : Number(value).toFixed(digits));
// 등급 색: 결과 요약 곁 칸과 같은 단계(밝게 남색→청록→연두, 어둡게 파랑 단계). 색 값은 uiMode.js의 --q1~--q5 / --n1~--n9
export const gradeColor = (grade, system = 5) => { const g = Math.max(1, Math.min(Number(system) > 5 ? 9 : 5, Number(grade) || 9)); return Number(system) > 5 ? `var(--n${g})` : `var(--q${g})`; };
// 막대·띠처럼 넓게 칠하는 곳의 등급 색. 이웃한 등급이 섞여 보이지 않게 고른 --qb/--nb를 쓰고, 없는 화면은 글자용 색을 그대로 쓴다.
export const gradeFill = (grade, system = 5) => gradeColor(grade, system).replace(/^var\(--([qn])(\d)\)$/, "var(--$1b$2,var(--$1$2))");
const gradeInk = (grade, system = 5) => (Number(system) > 5 ? ([3, 4, 5, 6, 7].includes(Number(grade)) ? "var(--qt-l)" : "var(--qt-d)") : `var(--qt${Math.max(1, Math.min(5, Number(grade) || 5))})`);

function StudentDistribution({ allRows, scoreOf, selected, maxScore, sorted, onSelect }) {
  const score = scoreOf(selected);
  const scores = allRows.map(scoreOf).filter(Number.isFinite);
  if (selected.excluded || !Number.isFinite(score) || !scores.length) return null;
  const avg = scores.reduce((sum, value) => sum + value, 0) / scores.length;
  const gap = Number((score - avg).toFixed(1));
  const bins = Array(20).fill(0);
  const max = Math.max(1, Number(maxScore) || 100, ...scores);
  const binOf = value => Math.max(0, Math.min(bins.length - 1, Math.floor(value / max * bins.length)));
  scores.forEach(value => bins[binOf(value)]++);
  const peak = Math.max(...bins);
  const peers = selected.rank && selected.tieCount > 1
    ? allRows.filter(row => row.rank === selected.rank && row.sid !== selected.sid) : [];
  return <>
    <section className="tg-detail-hist" aria-label="전체 점수 분포">
      <header><b><SectionMark icon={BarChart3}/>전체 점수 분포</b>
        <span className="tg-hist-key"><i data-key="score" aria-hidden="true"/>이 학생 <strong>{fmt(score)}점</strong></span>
        <span className="tg-hist-key"><i data-key="mean" aria-hidden="true"/>전체 평균 <strong>{fmt(avg)}점</strong></span>
        <span className="tg-hist-gap">평균 대비 <strong data-sign={Math.sign(gap)}>{gap > 0 ? "+" : ""}{fmt(gap)}점</strong></span>
      </header>
      <div className="tg-detail-bars" role="img" aria-label={`전체 ${scores.length}명 중 이 학생과 같은 점수 구간 ${bins[binOf(score)]}명`}>
        {bins.map((n, index) => <i key={index} className={index === binOf(score) ? "is-score" : ""}
          title={`${fmt(index * max / bins.length)}점 이상 · ${fmt((index + 1) * max / bins.length)}점 ${index === bins.length - 1 ? "이하" : "미만"} · ${n}명`}
          style={{ height: n ? `max(2px, ${n / peak * 100}%)` : 0 }}/>)}
        <span style={{ left: `${Math.max(0, avg) / max * 100}%` }} aria-hidden="true"/>
      </div>
      <footer><span>0점</span><span>{max}점</span></footer>
    </section>
    {peers.length > 0 && <section className="tg-peers">
      <header><b>같은 석차의 다른 학생 {peers.length}명</b><span>중간석차 {selected.midRank}</span></header>
      <div>{peers.map(peer => {
        const label = <><span>{peer.sid}</span><b>{peer.name || "이름 미연결"}</b></>;
        return sorted.includes(peer)
          ? <button key={peer.sid} type="button" data-kdn-bare onClick={() => onSelect(peer.sid)}>{label}</button>
          : <span key={peer.sid} title="현재 목록 필터 밖의 학생">{label}</span>;
      })}</div>
    </section>}
  </>;
}

// 다섯 자리 학번에는 반·번호가 들어 있어, 이름 대신 학번을 보일 때는 반·번호를 다시 적지 않는다.
const sidHasSeat = row => /^\d{5}$/.test(String(row?.sid || ""))
  && Number(String(row.sid).slice(1, 3)) === Number(row.classNumber)
  && Number(String(row.sid).slice(3)) === Number(row.number);

export function ResultListDetail({ studentLinks, allRows = [], overview, onName, initialSid = "", onSelect, onBack, rows = [], scoreOf, maxScore = 100, written = [], areas = [], combined = false, total = 0, onEdit, cutoffs = [], order = "rank" }) {
  // 석차순이면 등급별로 묶고, 학번·반번호순이면 위 도구 줄에서 정한 순서(rows) 그대로 반별로 묶어요.
  const byRank = order === "rank";
  const sorted = React.useMemo(() => byRank ? [...rows].sort((a, b) => (a.rank || 9999) - (b.rank || 9999) || (scoreOf(b) ?? -1) - (scoreOf(a) ?? -1)) : rows, [rows, scoreOf, byRank]);
  const [selectedSid, setSelectedSid] = React.useState(initialSid);
  const selected = sorted.find(row => row.sid === selectedSid) || sorted[0] || null;
  const listRef = React.useRef(null);
  React.useEffect(() => {
    if (onSelect) onSelect(selected?.sid || "");
  }, [onSelect, selected?.sid]);
  // 반·등급·정렬을 바꿔도 선택 행이 목록의 고정 머리줄에 가려지지 않도록 한다.
  React.useLayoutEffect(() => {
    const list = listRef.current;
    const option = list?.querySelector('[aria-selected=true]');
    if (!option) return;
    const top = list.getBoundingClientRect().top;
    const bounds = option.getBoundingClientRect();
    const header = list.querySelector(".kdn-gr-list-head").offsetHeight + list.querySelector(".kgl-gh").offsetHeight;
    if (bounds.top < top + header) list.scrollTop -= top + header - bounds.top;
    else if (bounds.bottom > top + list.clientHeight) list.scrollTop += bounds.bottom - top - list.clientHeight;
  }, [rows, selected?.sid, order]);
  const onKey = event => {
    if (!selected || !["ArrowDown", "ArrowUp"].includes(event.key)) return;
    event.preventDefault();
    const index = sorted.indexOf(selected);
    const next = sorted[Math.max(0, Math.min(sorted.length - 1, index + (event.key === "ArrowDown" ? 1 : -1)))];
    if (next) {
      setSelectedSid(next.sid);
      window.requestAnimationFrame(() => {
        const option = listRef.current?.querySelector('[aria-selected="true"]');
        option?.focus({ preventScroll: true });
        option?.scrollIntoView({ block: "nearest" });
      });
    }
  };
  if (!sorted.length) return null;
  const system = cutoffs.length > 5 || sorted.some(item => Number(item.grade) > 5) ? 9 : 5;
  const score = selected ? scoreOf(selected) : null;
  const percentile = selected?.rank && total ? Math.max(1, Math.round((selected.rank / total) * 100)) : null;
  const parts = combined ? [
    ...written.map(item => ({ label: item.title, value: selected?.writtenScores?.[item.id], max: Number(item.maxScore) || 100, kind: "w" })),
    ...areas.map(area => ({ label: area.name, value: selected?.areaScores?.[area.id], max: Number(area.maxScore) || 100, kind: "p" })),
  ] : [];
  // 학년 내 위치: 등급 인원만큼 띠를 나눠 칠하고, 그 위에 이 학생 자리를 표시
  const segs = cutoffs.filter(item => item.count > 0);
  const segTotal = segs.reduce((t, item) => t + item.count, 0) || total || 1;
  const pos = selected?.rank && total ? Math.min(100, ((selected.rank - 0.5) / Math.max(1, total)) * 100) : null;
  let lastGrade = null;
  const named = sorted.some(row => row.name);
  return <div className="kdn-gr-split kgl" data-names={named ? undefined : "none"}>
    <div className="kdn-gr-list" ref={listRef} role="listbox" aria-label={`학생 목록 ${sorted.length}명 (위·아래 화살표로 이동)`} onKeyDown={onKey}>
      <div className="kdn-gr-list-head" aria-hidden="true">
        <span>{byRank ? "석차" : "번호"}</span><b>{named ? "이름" : "학번"}</b><span>점수</span><span>등급</span>
      </div>
      {sorted.map(row => { const g = Number(row.grade) || 0; const key = byRank ? g : Number(row.classNumber) || 0; const head = key !== lastGrade; lastGrade = key; const cnt = head ? sorted.filter(item => (byRank ? Number(item.grade) || 0 : Number(item.classNumber) || 0) === key).length : 0;
        return <React.Fragment key={row.sid}>
          {head && (byRank ? <div className="kgl-gh" style={{ "--gc": g ? gradeColor(g, system) : "#9aa3b3" }}><i aria-hidden="true" />{g ? `${g}등급` : "등급 없음"}<em>{cnt}명</em></div>
            : <div className="kgl-gh is-cls" style={{ "--gc": "#64748b" }}><i aria-hidden="true" />{key ? `${key}반` : "반 없음"}<em>{cnt}명</em></div>)}
          <button type="button" data-kdn-bare role="option" tabIndex={row === selected ? 0 : -1} data-sid={row.sid} aria-selected={row === selected} className={row === selected ? "is-on" : ""} style={{ "--gc": g ? gradeColor(g, system) : "#9aa3b3" }} onClick={() => setSelectedSid(row.sid)}>
            <span className="no" title={byRank ? "석차" : "번호"}>{byRank ? row.rank || "-" : row.number || "-"}</span>
            <span className="who"><b title={row.name || row.sid}>{row.name || row.sid}</b>{!row.name && (sidHasSeat(row) || !row.classNumber) ? null : <small>{row.classNumber ? `${row.classNumber}반 ${row.number || ""}번` : row.sid}</small>}</span>
            <span className="sc">{fmt(scoreOf(row), combined ? 2 : 1)}</span>
            {row.grade ? <span className="gr" style={{ background: gradeColor(row.grade, system), color: gradeInk(row.grade, system) }}>{row.grade}</span> : <span className="gr is-none">-</span>}
          </button>
        </React.Fragment>; })}
    </div>
    {selected && <section className="kdn-gr-detail" style={{ "--gc": selected.grade ? gradeColor(selected.grade, system) : "#9aa3b3" }}>
      <div className="kdn-gr-detail-head">
        <div className="tg-detail-identity">
          <b>{selected.name || selected.sid}</b>
          {(selected.name || !sidHasSeat(selected)) && <small>{selected.classNumber || "-"}반 {selected.number || "-"}번{selected.name && <span>학번 {selected.sid}</span>}</small>}
          {!selected.name && (onName?.ids.has(selected.sid)
            ? <NameEntryButton row={selected} open={onName.open}/>
            : <small>이름 미연결</small>)}
          {selected.excluded && <strong>{selected.enrollmentStatus === "withdrawn" ? "자퇴" : "전출"} · 산출 제외</strong>}
        </div>
        {studentLinks?.(selected)}
        {onBack && <button type="button" className="tg-return-sheet" data-kdn-bare onClick={() => onBack(selected.sid)}><ArrowLeft size={15} aria-hidden="true"/>성적표</button>}
        {onEdit && <button type="button" className="tg-detail-edit" data-kdn-bare onClick={() => onEdit(selected)}><PencilLine size={14} aria-hidden="true"/>성적 수정</button>}
      </div>
      <dl className="tg-detail-metrics" aria-label="학생 성적 요약">
        <div className={combined ? "is-result" : "is-exam"}>
          <dt>{combined ? "환산 점수" : "점수"}</dt>
          <dd>{fmt(score, combined ? 2 : 1)}<small> / {maxScore}</small></dd>
        </div>
        <div><dt>석차</dt>
          <dd>{selected.rank || "–"}<small> / {total}명</small>
            {selected.rank && (selected.tieCount > 1 || percentile) ?
              <span>{selected.tieCount > 1 ? `동석차 ${selected.tieCount}명` : `상위 ${percentile}%`}</span> : null}
          </dd>
        </div>
        <div><dt>등급</dt><dd>{selected.grade ? <><i aria-hidden="true"/>{selected.grade}등급</> : "–"}</dd></div>
        {combined && <div><dt>성취도</dt>
          <dd>{selected.achievement || "–"}{selected.officialScore != null && <span>원점수 {selected.officialScore}</span>}</dd>
        </div>}
      </dl>
      {parts.length > 0 && <div className="kdn-gr-parts">
        <div className="kdn-gr-parts-head"><b><SectionMark icon={ListChecks}/>평가별 점수</b></div>
        {parts.map(part => { const ratio = part.value == null ? 0 : Math.max(0, Math.min(1, Number(part.value) / part.max)); return <div key={part.label} className={`kdn-gr-part is-${part.kind}`} title="막대 = 만점 대비 비율"><span>{part.label}</span><div className="bar"><i style={{ width: `${ratio * 100}%` }} /></div><b>{fmt(part.value, 1)}<small> / {part.max}</small></b></div>; })}
      </div>}
      {pos != null && <div className="kdn-gr-pos kgl-pos">
        <div className="kdn-gr-parts-head"><b><SectionMark icon={MapPin} tone="orange"/>수강생 내 위치</b><span>{total}명 중 <strong>{selected.rank}등</strong></span></div>
        <div className="kgl-track" title="왼쪽일수록 높은 석차 · 색 = 등급 구간">
          {segs.length ? segs.map(item => <span key={item.grade} title={`${item.grade}등급 · ${item.count}명`} style={{ width: `${(item.count / segTotal) * 100}%`, background: gradeFill(item.grade, system) }}>{item.count / segTotal >= 0.035 && <em>{item.grade}{item.count / segTotal >= 0.085 ? "등급" : ""}</em>}</span>) : <span style={{ width: "100%" }} />}
          <i style={{ left: `${pos}%` }} aria-hidden="true" />
        </div>
        <div className="axis"><span>1등</span><span>{total}등</span></div>
      </div>}
      <StudentDistribution allRows={allRows} scoreOf={scoreOf} selected={selected} maxScore={maxScore}
        sorted={sorted} onSelect={sid => {
          setSelectedSid(sid);
          window.requestAnimationFrame(() => listRef.current?.querySelector('[aria-selected="true"]')?.focus({ preventScroll: true }));
        }} />
      {overview}
    </section>}
  </div>;
}

export function ResultDistribution({ onGrade, rows = [], scoreOf, maxScore = 100, cutoffs = [], stats = {}, combined = false, total = 0 }) {
  const points = React.useMemo(() => rows.map(row => ({ row, score: scoreOf(row) })).filter(point => Number.isFinite(point.score)), [rows, scoreOf]);
  const [hover, setHover] = React.useState(null);
  if (!points.length) return <div className="kdn-gr-empty">점수가 있는 학생이 없습니다.</div>;
  // 두 테마에서 등급컷을 축 위에 겹쳐 쓰지 않고 같은 등급별 범례로 제공한다.
  const compact = ["light-new", "dark"].includes(getUiMode());
  const maximum = Number(maxScore) > 0 ? Number(maxScore) : 100;
  const low = Math.max(0, Math.min(maximum - 10, Math.floor(Math.min(...points.map(p => p.score)) / 10) * 10));
  const high = Math.min(maximum, Math.max(low + 10, Math.ceil(Math.max(...points.map(p => p.score)) / 10) * 10));
  const span = high - low;
  const x = value => `${((value - low) / span) * 100}%`;
  // 5점 구간 막대(히스토그램). 막대 안은 등급별로 색을 나눠 쌓아 등급 경계에 걸친 구간도 보이게 합니다.
  const STEP = span > 40 ? 5 : 2;
  const grades = cutoffs.length;
  const bins = Array.from({ length: Math.ceil(span / STEP) }, (_, index) => ({ lo: low + index * STEP, hi: Math.min(high, low + (index + 1) * STEP), count: 0, byGrade: {} }));
  points.forEach(point => {
    const index = Math.min(bins.length - 1, Math.max(0, Math.floor((point.score - low) / STEP)));
    const bin = bins[index]; const g = point.row.grade || 0;
    bin.count += 1; bin.byGrade[g] = (bin.byGrade[g] || 0) + 1;
  });
  const maxCount = Math.max(1, ...bins.map(bin => bin.count));
  const BAR_H = compact ? 214 : 230;
  const sortedScores = points.map(p => p.score).sort((p, q) => p - q);
  const median = sortedScores.length % 2 ? sortedScores[(sortedScores.length - 1) / 2] : (sortedScores[sortedScores.length / 2 - 1] + sortedScores[sortedScores.length / 2]) / 2;
  const mean = sortedScores.reduce((t, v) => t + v, 0) / sortedScores.length;
  const sd = Math.sqrt(sortedScores.reduce((t, v) => t + (v - mean) ** 2, 0) / sortedScores.length);
  const peak = bins.reduce((best, bin) => bin.count > best.count ? bin : best, bins[0]);
  const ticks = Array.from({ length: Math.floor(span / 10) + 1 }, (_, index) => low + index * 10);
  if (ticks.at(-1) !== high) {
    if (ticks.length > 1 && high - ticks.at(-1) < 5) ticks.pop();
    ticks.push(high);
  }
  const shown = bins.find(b => b.lo === hover) || peak;
  const ordered = cutoffs.filter(item => item.min != null).slice().sort((a, b) => a.grade - b.grade);
  const zones = ordered.map((item, index) => {
    const hi = index === 0 ? high : ordered[index - 1].min;
    const lo = index === ordered.length - 1 ? low : item.min;
    return { grade: item.grade, lo: Math.max(low, Math.min(high, lo)), hi: Math.max(low, Math.min(high, hi)) };
  });
  // 등급 이름표는 아래 막대그래프의 점수 구간과 같은 폭으로 놓아, 이름표 바로 밑이 그 등급의 점수가 되게 한다.
  const heads = zones.slice().reverse().map(zone => ({ ...zone, ...cutoffs.find(item => item.grade === zone.grade) }));
  const drawn = zones.filter(zone => zone.hi - zone.lo > 0.01);
  return <section className="kdn-gr-dist">
    {compact ? <>
      <div className="tg-dist-title"><strong><SectionMark icon={BarChart3}/>{combined ? "학기말 환산 점수" : "지필 점수"} 분포</strong>
        <span>{points.length}명, {STEP}점 간격</span>
      </div>
      <div className="tg-dist-key" role="group" aria-label="등급별 인원과 최저점">{heads.map(item =>
        <button key={item.grade} type="button" data-kdn-bare onClick={() => onGrade(item.grade)}
          style={{ "--grade": gradeColor(item.grade, grades), "--fill": gradeFill(item.grade, grades), flexGrow: item.hi - item.lo }}
          title={`${item.grade}등급 ${item.count}명 성적표 보기`} aria-label={`${item.grade}등급 ${item.count}명, 최저 ${fmt(item.min, 2)}점. 성적표 보기`}>
          <span><strong>{item.grade}등급</strong><b>{item.count}명</b></span>
          <small>최저 {fmt(item.min, combined ? 2 : 1)}</small>
        </button>)}</div>
    </> : <div className="kdn-gr-dist-head">
      <div title={`막대 = ${STEP}점 구간 학생 수 · 막대 색 = 등급 · 세로선 = 등급컷`}><span>{combined ? "학기말 환산 점수" : "지필 점수"} 분포</span><b>학생 {points.length}명은 어디에 있을까요?</b></div>
      <div className="kdn-gr-legend">{cutoffs.filter(item => item.count > 0).map(item => <span key={item.grade}><i style={{ background: gradeColor(item.grade, cutoffs.length) }} />{item.grade}등급 {item.count}</span>)}</div>
    </div>}
    <div className="kdn-gr-plot is-hist" style={{ height: BAR_H + (compact ? 84 : 130) }}>
      {/* 등급 구간을 옅은 등급색 띠로 깔고, 띠 아래에 등급 이름을 붙여 경계가 한눈에 보이게 합니다. */}
      {drawn.map(zone => <div key={`z${zone.grade}`} className="zone" style={{ left: x(zone.lo), width: `${((zone.hi - zone.lo) / span) * 100}%`, "--zc": gradeFill(zone.grade, cutoffs.length) }}>{!compact && <em>{zone.grade}등급</em>}</div>)}
      {cutoffs.filter(item => item.grade < cutoffs.length && item.min != null && item.min > low && item.min < high).map((item, index) => <div key={item.grade} className={`cut${index % 2 ? " alt" : ""}`} style={{ left: x(item.min), "--zc": gradeColor(item.grade, cutoffs.length) }}>{!compact && <span>{item.grade}|{item.grade + 1}등급 <b>{fmt(item.min, 1)}</b></span>}</div>)}
      {Number.isFinite(stats.average) && <div className="avg" style={{ left: x(stats.average) }}><span>평균 {fmt(stats.average, 1)}</span></div>}
      <div className="hbars">{bins.map(bin => {
        const label = `${bin.lo}점 이상 ${bin.hi}점 ${bin.hi === high ? "이하" : "미만"}`;
        const parts = Object.entries(bin.byGrade).sort((p, q) => Number(q[0]) - Number(p[0]));
        return <button key={bin.lo} type="button" data-kdn-bare className={`hbar${shown === bin ? " is-on" : ""}`} aria-label={`${label} ${bin.count}명`}
          onMouseEnter={() => setHover(bin.lo)} onFocus={() => setHover(bin.lo)} onClick={() => setHover(bin.lo)}
          style={{ left: x(bin.lo), width: `calc(${((bin.hi - bin.lo) / span) * 100}% - 3px)`, height: bin.count ? Math.max(6, (bin.count / maxCount) * BAR_H) : 0 }}>
          {bin.count > 0 && <b>{bin.count}</b>}
          {parts.map(([g, n]) => <i key={g} style={{ flexGrow: n, background: g === "0" ? "#9aa3af" : gradeFill(Number(g), grades) }} />)}
        </button>;
      })}</div>
      <div className="axis">{ticks.map(tick => <span key={tick} style={{ left: x(tick) }}>{tick}</span>)}</div>
    </div>
    <div className="kdn-gr-dist-foot">
      {shown && <div className="tip"><b>{shown.lo}점 이상 {shown.hi}점 {shown.hi === high ? "이하" : "미만"} · {shown.count}명</b><span>{Object.entries(shown.byGrade).filter(([g]) => g !== "0").sort((p, q) => Number(p[0]) - Number(q[0])).map(([g, n]) => `${g}등급 ${n}명`).join(" · ") || "학생 없음"}</span></div>}
      <div className="stat" data-main=""><span>평균</span><b>{fmt(stats.average, 1)}</b></div>
      <div className="stat"><span>중앙값</span><b>{fmt(median, 1)}</b></div>
      <div className="stat"><span>표준편차</span><b>{fmt(sd, 1)}</b></div>
      {compact ? <>
        <div className="stat"><span>최고</span><b>{fmt(sortedScores.at(-1), 1)}</b></div>
        <div className="stat"><span>최저</span><b>{fmt(sortedScores[0], 1)}</b></div>
      </> : <div className="stat"><span>산출 인원</span><b>{total}</b></div>}
    </div>
  </section>;
}

// D: 반별 비교. 같은 시험(또는 학기말 환산)을 반끼리 비교합니다.
// - 평균 막대(0점 기준)와 전체 평균 점선
// - 등급 띠: 반 안의 등급 인원
// - 학기말 보기에서는 정기시험(1차·2차 …)별 반 평균과 변화를 표로 함께 보여줍니다.
const quantile = (sorted, q) => {
  if (!sorted.length) return null;
  const pos = (sorted.length - 1) * q, lo = Math.floor(pos), hi = Math.ceil(pos);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
};
function classStatsOf(rows, scoreOf, gradeSystem) {
  const groups = new Map();
  rows.forEach(row => {
    if (row.excluded) return;
    const score = scoreOf(row);
    if (!Number.isFinite(score)) return;
    const key = String(row.classNumber || "?");
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row);
  });
  return Array.from(groups.entries()).map(([classNo, list]) => {
    const scores = list.map(scoreOf).sort((a, b) => a - b);
    const mean = scores.reduce((sum, value) => sum + value, 0) / scores.length;
    const sd = Math.sqrt(scores.reduce((sum, value) => sum + (value - mean) ** 2, 0) / scores.length);
    const grades = Array.from({ length: gradeSystem }, (_, index) => list.filter(row => Number(row.grade) === index + 1).length);
    const graded = list.map(row => Number(row.grade)).filter(Number.isFinite);
    const meanGrade = graded.length ? graded.reduce((sum, value) => sum + value, 0) / graded.length : null;
    return { classNo, rows: list, n: scores.length, mean, sd, meanGrade, min: scores[0], max: scores[scores.length - 1], median: quantile(scores, 0.5), q1: quantile(scores, 0.25), q3: quantile(scores, 0.75), grades };
  }).sort((a, b) => b.mean - a.mean);
}
function ClassBreakdown({ compact, label, children }) {
  if (!compact) return children;
  return <details className="class-breakdown">
    <summary>{label}</summary>
    {children}
  </details>;
}

const classCompareStyles = `
@media screen {
  html:root:is([data-kd-theme="light-new"],[data-kd-ui="dark"]) body .kdn-app .teacher-grade-analyzer:has(.kdn-gr-cls) .kdg-sum {
    & .kdg-tile {display:flex;align-items:center;justify-content:center;gap:7px;padding:8px 5px!important;flex-wrap:wrap}
    & .kdg-tile .v {font-size:18px!important}
    & .kdg-tile .meter {display:none}
    & .kdg-tile:first-child {background:var(--gd-selected)!important}
    @media(max-width:900px) {
      & .kdg-tile {gap:3px;padding:6px 2px!important}
      & .kdg-tile .v {font-size:15px!important}
      & .kdg-tile .s {font-size:12px}
    }
  }
  html:is([data-kd-theme="light-new"],[data-kd-ui="dark"]) .teacher-grade-analyzer .kdn-gr-cls {
    min-width:0;grid-template-columns:minmax(0,1fr);gap:8px;font-variant-numeric:tabular-nums;
    & .kdn-gr-cls-head {gap:8px;align-items:center}
    & .kdn-gr-cls-head>div:first-child {display:flex;align-items:center;gap:10px;flex-wrap:wrap}
    & .kdn-gr-cls-head b {font-size:16px}
    & .kdn-gr-cls-sort {gap:3px}
    & .kdn-gr-cls-sort button {padding-inline:8px;border-radius:5px}
  }
  html[data-kd-theme="light-new"] .teacher-grade-analyzer .kdn-gr-cls {
    & .kdn-gr-cls-sort button[aria-pressed=true] {background:#006650;color:white}
    & .kdn-gr-cls-chart {gap:0;padding:0;border-radius:8px;border-color:#acc2cc;overflow:hidden;min-width:0}
    & :is(.kdn-gr-cls-colhead,.kdn-gr-cls-row) {
      grid-template-columns:115px minmax(0,1fr) 64px minmax(300px,36%);gap:10px;
      min-height:30px!important;padding:2px 10px!important;border-color:#cbd9df;
    }
    & .kdn-gr-cls-colhead {background:#eaf1f5;color:#284858;text-align:center}
    & .kdn-gr-cls-row:hover {background:#ecf7f3}
    & .kdn-gr-cls-row .lbl {display:grid;grid-template-columns:24px 38px 1fr;gap:4px;text-align:center;white-space:nowrap}
    & .rk {height:21px;width:21px}
    & .class-mean {display:grid;align-items:center;grid-template-columns:minmax(0,1fr) 48px;text-align:right;font-size:14px}
    & .kdn-gr-cls-row .bartrack {height:14px!important}
    & .kdn-gr-cls-row .bartrack .bar {position:static;min-width:0;padding:0;height:100%;border-radius:3px;background:#89b6ce!important}
    & .kdn-gr-cls-row.is-top .bartrack .bar {background:#147961!important}
    & .kdn-gr-cls-row .gap {text-align:center}
    & .kdn-gr-gcells {grid-column:auto;gap:2px!important}
    & .kdn-gr-gcells>span {height:24px;border-radius:3px;box-shadow:none}
    & .legend {display:none}
    & .class-breakdown {min-width:0;border:1px solid #b9ccd4;border-radius:7px;background:white}
    & summary {cursor:pointer;padding:10px 12px;font-size:14px;font-weight:670;color:#17394c}
    & summary:is(:hover,:focus-visible) {background:#e8f4ef}
    & .kdn-gr-cls-tablewrap {border-radius:0;border-width:1px 0 0}
    & .class-breakdown {scroll-margin-top:80px}
    & .kdn-gr-cls-table tr:first-child>th[rowspan]:nth-child(2),
    & .kdn-gr-cls-table:has(th[rowspan]) tbody td:nth-child(2),
    & .kdn-gr-cls-table:has(caption) tr>:first-child {position:sticky;left:0;background:#edf5f7;z-index:1;box-shadow:1px 0 #c2d1da}
    & .kdn-gr-cls-table :is(th,td) {padding:5px!important;border-color:#bfced7;font-size:14px!important}
    & .kdn-gr-cls-table td b {font-size:14px!important}
    & .kdn-gr-cls-table td.g :is(b,small) {display:inline-block;min-width:19px}
    & .kdn-gr-cls-table td.g small {margin-left:3px}
    @media(max-width:900px) {
      & .kdn-gr-cls-head>div:first-child {gap:4px}
      & .kdn-gr-cls-sort button {padding-inline:5px}
      & :is(.kdn-gr-cls-row,.kdn-gr-cls-colhead) {grid-template-columns:86px 36px 44px minmax(0,1fr);padding:3px!important;gap:3px;min-height:34px!important}
      & .kdn-gr-cls-row .lbl {grid-template-columns:20px 32px 1fr;gap:1px}
      & .class-mean {display:block;text-align:center;font-size:13px}
      & .class-mean .bartrack {display:none}
      & .kdn-gr-cls-colhead small, & .avgline {display:none}
      & .kdn-gr-gcells.is-head em span {display:none}
      & .kdn-gr-gcells.is-head::before {content:"등급별 인원 (명)";grid-column:1/-1}
      & .kdn-gr-gcells>span {font-size:12px}
    }
  }
}
`;

function ClassTracker({ stat, rank, gradeSystem, onClass, overall }) {
  const label = stat.classNo === "?" ? "미지정" : stat.classNo + "반";
  const gap = Number((stat.mean - overall).toFixed(1));
  return <section className="tg-class-tracker" aria-label="선택 반 요약">
    <div>
      <header><strong><SectionMark icon={Users}/>{label}</strong><em>평균 {rank}위</em>
        {stat.classNo !== "?" && <button type="button" data-kdn-bare onClick={() => onClass(stat.classNo)}>{label} 성적표<ChevronRight size={15} aria-hidden="true"/></button>}
      </header>
      <dl className="tg-class-stats">
        <div data-main=""><dt>평균</dt><dd>{fmt(stat.mean)}</dd></div>
        <div data-sign={Math.sign(gap)}><dt>전체 대비</dt><dd>{gap > 0 ? "+" : ""}{fmt(gap)}</dd></div>
        <div><dt>중앙값</dt><dd>{fmt(stat.median)}</dd></div>
        <div><dt>최고</dt><dd>{fmt(stat.max)}</dd></div>
        <div><dt>최저</dt><dd>{fmt(stat.min)}</dd></div>
      </dl>
    </div>
    <div className="tg-class-grades">
      <header><strong><SectionMark icon={Layers} tone="orange"/>등급별 인원</strong><span>{stat.n}명</span></header>
      <div role="img" aria-label={`${label} 등급별 인원 ${stat.grades.map((n, index) => `${index + 1}등급 ${n}명`).join(", ")}`}>{rawColors(() => stat.grades.map((n, index) => n > 0 &&
        <span key={index} style={{ flexGrow: n, "--fill": gradeColor(index + 1, gradeSystem), "--on": gradeInk(index + 1, gradeSystem) }} title={`${index + 1}등급 ${n}명 · ${fmt(n / stat.n * 100)}%`}>
          <b>{n}명</b><small>{index + 1}등급</small>
        </span>))}
      </div>
    </div>
  </section>;
}

const CLASS_ORDERS = [["mean", "평균"], ["median", "중앙값"], ["top", "1등급 비율"], ["sd", "고른 정도"], ["classNo", "반 순서"]];

export function ResultClassCompare({ onClass, rows = [], scoreOf, maxScore = 100, gradeSystem = 5, written = [], combined = false, title = "" }) {
  const mode = getUiMode();
  const lightNew = mode === "light-new";
  const separateMean = lightNew || mode === "dark";
  const [sortKey, setSortKey] = React.useState("mean");
  const [pickedClass, setPickedClass] = React.useState(null);
  const stats = React.useMemo(() => classStatsOf(rows, scoreOf, gradeSystem), [rows, scoreOf, gradeSystem]);
  if (stats.length < 2) return <div className="kdn-gr-empty">반이 2개 이상일 때 반별 비교를 볼 수 있습니다.</div>;
  const all = stats.flatMap(stat => stat.rows.map(scoreOf));
  const overall = all.reduce((sum, value) => sum + value, 0) / all.length;
  const sorters = { mean: (a, b) => b.mean - a.mean, median: (a, b) => b.median - a.median, top: (a, b) => (b.grades[0] / b.n) - (a.grades[0] / a.n), sd: (a, b) => a.sd - b.sd, classNo: (a, b) => Number(a.classNo) - Number(b.classNo) };
  const ordered = stats.slice().sort(sorters[sortKey] || sorters.mean);
  const current = ordered.find(stat => stat.classNo === pickedClass) || ordered[0];
  // 정렬 방식을 바꿔도 반 평균 순위는 유지한다. 평균이 동점인 반은 같은 순위다.
  const rankOf = new Map(stats.map(stat => [stat.classNo, stats.findIndex(other => other.mean === stat.mean) + 1]));
  const barMax = Math.min(Number(maxScore) || 100, Math.ceil((Math.max(...stats.map(stat => stat.mean)) + 8) / 10) * 10) || 100;
  // 학기말 보기: 정기시험별 반 평균(득점) 표
  const examRows = combined ? stats.slice().sort((a, b) => Number(a.classNo) - Number(b.classNo)).map(stat => ({
    classNo: stat.classNo,
    exams: written.map(item => { const values = stat.rows.map(row => Number(row.writtenScores?.[item.id])).filter(Number.isFinite); return values.length ? values.reduce((s, v) => s + v, 0) / values.length : null; }),
  })) : [];
  const examOverall = written.map(item => { const values = stats.flatMap(stat => stat.rows.map(row => Number(row.writtenScores?.[item.id]))).filter(Number.isFinite); return values.length ? values.reduce((s, v) => s + v, 0) / values.length : null; });
  return <section className="kdn-gr-cls">
    {separateMean && <style>{classCompareStyles}</style>}
    <div className="kdn-gr-cls-head">
      <div>{separateMean ? <><b><SectionMark icon={Columns3}/>반별 비교</b><span>{stats.length}개 반, 전체 평균 {fmt(overall, 1)}점</span></> : <><span>{title || (combined ? "학기말 환산 점수" : "지필 점수")} · 반별 비교</span><b>{stats.length}개 반 · 전체 평균 {fmt(overall, 1)}점</b></>}{!separateMean && <small>막대 = 반 평균 · 점선 = 전체 평균 · 오른쪽 = 반 안의 등급 인원. 중앙값·최고·최저는 아래 표에 있습니다.</small>}</div>
      {separateMean ? <label className="tg-class-order">정렬<select value={sortKey} onChange={event => setSortKey(event.target.value)}>
        {CLASS_ORDERS.map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
      : <div className="kdn-gr-cls-sort" role="group" aria-label="반 정렬 기준"><span>정렬</span>{CLASS_ORDERS.map(([key, label]) => <button key={key} type="button" data-kdn-bare aria-pressed={sortKey === key} onClick={() => setSortKey(key)}>{label}</button>)}</div>}
    </div>
    {separateMean && <ClassTracker stat={current} rank={rankOf.get(current.classNo)} overall={overall} gradeSystem={gradeSystem} onClass={onClass}/>}
    {/* 반별 평균 막대(0점 기준, 값은 막대 끝에) + 등급 구성 100% 막대. 세부 통계는 아래 표에서 봅니다. */}
    <div className="kdn-gr-cls-chart">
      <div className="kdn-gr-cls-colhead">{separateMean ? <span className="lbl"><span>순위</span><span>반</span><span>인원</span></span> : <span/>}<span title={separateMean ? "점선은 전체 평균입니다. 막대를 누르면 위쪽에 그 반의 등급별 인원이 나옵니다." : undefined}>{separateMean ? "평균" : <>평균 점수 <small>(점선 = 전체 평균 {fmt(overall, 1)})</small></>}</span><span>{separateMean ? "평균차" : "전체 대비"}</span><span className="kdn-gr-gcells is-head" style={{ "--gn": gradeSystem }}>{rawColors(() => Array.from({ length: gradeSystem }, (_, index) => <em key={index} style={{ "--gcx": gradeColor(index + 1, gradeSystem) }}>{index + 1}<span>등급</span></em>))}</span></div>
      {ordered.map(stat => { const rank = rankOf.get(stat.classNo); const gap = stat.mean - overall; const high = separateMean ? gap >= 0 : rank <= 3; return <div key={stat.classNo} className={`kdn-gr-cls-row${high ? " is-top" : ""}`}>
        <div className="lbl"><span className={`rk${high ? " top" : ""}`}>{rank}</span>{stat.classNo === "?" ? <b>미지정</b> :
          <button className="tg-open-group" data-kdn-bare type="button" aria-label={`${stat.classNo}반 학생 목록 열기`} onClick={() => onClass(stat.classNo)}>{stat.classNo}반</button>}<small>{stat.n}명</small></div>
        {separateMean ? <button type="button" data-kdn-bare className="class-mean tg-class-bar"
          aria-pressed={current === stat} aria-label={`${stat.classNo === "?" ? "미지정" : stat.classNo + "반"} 평균 ${fmt(stat.mean)}점 · 등급 분포 보기`}
          onClick={() => setPickedClass(stat.classNo)}>
          <span className="bartrack" aria-hidden="true">
            <i className="avgline" style={{left:`${overall / barMax * 100}%`}}/>
            <span className="bar" style={{width:`${stat.mean / barMax * 100}%`}}/>
          </span>
          <b>{fmt(stat.mean, 1)}</b>
        </button> : <div className="bartrack"><i className="avgline" style={{ left: `${(overall / barMax) * 100}%` }} /><span className="bar" style={{ width: `${Math.max(2, (stat.mean / barMax) * 100)}%` }}><b>{fmt(stat.mean, 1)}</b></span></div>}
        <div className={`gap ${gap >= 0 ? "up" : "down"}`}>{gap >= 0 ? "▲" : "▼"} {fmt(Math.abs(gap), 1)}</div>
        <div className="grades kdn-gr-gcells" style={{ "--gn": stat.grades.length }} title={stat.grades.map((count, index) => `${index + 1}등급 ${count}명`).join(" · ")}>{rawColors(() => stat.grades.map((count, index) => <span key={index} className={count ? "" : "is-zero"} style={{ "--gcx": gradeFill(index + 1, gradeSystem), "--gk": stat.n ? Math.min(1, count / stat.n / 0.4) : 0 }}><b>{count}</b></span>))}</div>
      </div>; })}
      <div className="legend"><span><i className="bar" />반 평균</span><span><i className="avgline" />전체 평균</span></div>
    </div>
    <ClassBreakdown compact={separateMean} label="반별 상세 통계 · 등급별 인원과 비율">
    <div className="kdn-gr-cls-tablewrap"><table className="kdn-gr-cls-table">
      {/* 점수 통계 + 반 평균 등급 + 등급별 인원(인원 / 반 안 비율). 0명 칸은 흐리게. */}
      <thead><tr><th rowSpan={2}>평균 순위</th><th rowSpan={2}>반</th><th rowSpan={2}>인원</th><th rowSpan={2}>평균</th><th rowSpan={2}>전체 대비</th><th rowSpan={2}>평균 등급</th><th rowSpan={2}>중앙값</th><th rowSpan={2}>최고</th><th rowSpan={2}>최저</th><th rowSpan={2}>표준편차</th><th colSpan={gradeSystem} className="grp">등급별 인원</th></tr>
        <tr>{rawColors(() => Array.from({ length: gradeSystem }, (_, index) => <th key={index} className="g" style={{ "--gcx": gradeColor(index + 1, gradeSystem) }}>{rawColors(() => <i style={{ background: gradeColor(index + 1, gradeSystem) }} />)}{index + 1}등급</th>))}</tr></thead>
      <tbody>{ordered.map(stat => <tr key={stat.classNo}><td><span className={`rk${rankOf.get(stat.classNo) <= 3 ? " top" : ""}`}>{rankOf.get(stat.classNo)}</span></td><td><b>{stat.classNo}반</b></td><td>{stat.n}명</td><td className="mean"><b>{fmt(stat.mean, 1)}</b></td><td><span className={stat.mean - overall >= 0 ? "up" : "down"}>{stat.mean - overall >= 0 ? "▲" : "▼"} {fmt(Math.abs(stat.mean - overall), 1)}</span></td>{rawColors(() => <td className="mg" style={stat.meanGrade == null ? undefined : { "--gcx": gradeColor(Math.min(gradeSystem, Math.max(1, Math.round(stat.meanGrade))), gradeSystem) }}><b>{stat.meanGrade == null ? "-" : fmt(stat.meanGrade, 2)}</b></td>)}<td>{fmt(stat.median, 1)}</td><td>{fmt(stat.max, 1)}</td><td>{fmt(stat.min, 1)}</td><td>{fmt(stat.sd, 1)}</td>{rawColors(() => stat.grades.map((count, index) => <td key={index} className={`g${count ? "" : " zero"}`} style={{ "--gcx": gradeColor(index + 1, gradeSystem), "--gk": stat.n ? `${Math.round(Math.min(1, count / stat.n / 0.5) * 34)}%` : "0%" }}>{count ? <><b>{count}</b><small>{fmt(count / stat.n * 100, 0)}%</small></> : <b className="nil">–</b>}</td>))}</tr>)}</tbody>
    </table></div>
    </ClassBreakdown>
    {combined && written.length > 0 && <ClassBreakdown compact={separateMean} label="정기시험별 반 평균 · 점수 변화">
    <div className="kdn-gr-cls-tablewrap"><table className="kdn-gr-cls-table">
      <caption>정기시험별 반 평균 (원점수)</caption>
      <thead><tr><th>반</th>{written.map(item => <th key={item.id}>{item.title}<small> / {item.maxScore || 100}</small></th>)}{written.length >= 2 && <th>{written[0].title} → {written[written.length - 1].title}</th>}</tr></thead>
      <tbody>{examRows.map(row => { const first = row.exams[0], last = row.exams[row.exams.length - 1]; const d = first != null && last != null ? last - first : null; return <tr key={row.classNo}><td><b>{row.classNo}반</b></td>{row.exams.map((value, index) => <td key={written[index].id}>{fmt(value, 1)}{value != null && examOverall[index] != null && <small className={value - examOverall[index] >= 0 ? "up" : "down"}> {value - examOverall[index] >= 0 ? "+" : "−"}{fmt(Math.abs(value - examOverall[index]), 1)}</small>}</td>)}{written.length >= 2 && <td>{d == null ? "-" : <span className={d >= 0 ? "up" : "down"}>{d >= 0 ? "▲" : "▼"} {fmt(Math.abs(d), 1)}</span>}</td>}</tr>; })}
        <tr className="total"><td><b>전체</b></td>{examOverall.map((value, index) => <td key={written[index].id}><b>{fmt(value, 1)}</b></td>)}{written.length >= 2 && <td>{examOverall[0] != null && examOverall[examOverall.length - 1] != null ? fmt(examOverall[examOverall.length - 1] - examOverall[0], 1) : "-"}</td>}</tr></tbody>
    </table></div>
    </ClassBreakdown>}
  </section>;
}

// 시안 분포 C: 학번·이름으로 한 학생의 점수·석차·등급을 바로 확인하고,
// 오른쪽에는 등급컷 ±1점 안의 경계 학생(동점·근소 차이)을 컷별로 모아 재확인할 수 있게 합니다.
const NINE_CUMULATIVE = [0.04, 0.11, 0.23, 0.4, 0.6, 0.77, 0.89, 0.96, 1];
export function ResultStudentLookup({ rows = [], scoreOf, maxScore = 100, cutoffs = [], written = [], areas = [], combined = false, total = 0, gradeSystem = 5, onEdit }) {
  const points = React.useMemo(() => rows.map(row => ({ row, score: scoreOf(row) })).filter(point => Number.isFinite(point.score) && point.row.rank), [rows, scoreOf]);
  const [query, setQuery] = React.useState("");
  const [selectedSid, setSelectedSid] = React.useState("");
  const [open, setOpen] = React.useState(false);
  const digits = combined ? 2 : 1;
  // 5등급제 과목은 같은 석차를 9등급 비율(4·11·23·40·60·77·89·96%)에 대 본 참고 등급을 함께 보여줍니다.
  const nine = React.useMemo(() => {
    if (Number(gradeSystem) === 9 || !points.length) return null;
    const count = points.length;
    return rank => NINE_CUMULATIVE.findIndex(ratio => rank <= Math.max(1, Math.round(count * ratio))) + 1;
  }, [points, gradeSystem]);
  const matches = React.useMemo(() => {
    const q = query.trim();
    if (!q) return [];
    return points.filter(({ row }) => String(row.sid).includes(q) || String(row.name || "").includes(q)).slice(0, 8);
  }, [points, query]);
  const selected = points.find(point => point.row.sid === selectedSid) || null;
  const pick = sid => { setSelectedSid(sid); setOpen(false); const hit = points.find(point => point.row.sid === sid); if (hit) setQuery(`${hit.row.sid} ${hit.row.name || ""}`.trim()); };
  // 등급컷 ±1점 안의 학생을 컷마다 모은다. 0은 컷에 걸린 학생, 음수는 컷 아래 학생이다.
  const boundary = React.useMemo(() => cutoffs.slice(0, -1).filter(item => item.min != null).map(item => ({
    grade: item.grade, min: item.min,
    list: points.map(point => ({ ...point, diff: Number((point.score - item.min).toFixed(2)) }))
      .filter(point => Math.abs(point.diff) <= 1).sort((a, b) => b.score - a.score || (a.row.rank || 0) - (b.row.rank || 0)),
  })), [points, cutoffs]);
  const row = selected?.row;
  const score = selected?.score;
  const percent = row?.rank && total ? ((row.rank / total) * 100) : null;
  const g5 = row?.grade || null;
  const g9 = nine && row ? nine(row.rank) : null;
  const parts = combined && row ? [
    ...written.map(item => ({ label: item.title, value: row.writtenScores?.[item.id], max: Number(item.maxScore) || 100, kind: "w" })),
    ...areas.map(area => ({ label: area.name, value: row.areaScores?.[area.id], max: Number(area.maxScore) || 100, kind: "p" })),
  ] : [];
  return <div className="kdn-lk">
    <section className="kdn-lk-main">
      <div className="kdn-lk-search">
        <span className="ic" aria-hidden="true"><Search size={18}/></span>
        <input value={query} placeholder="학번 또는 이름으로 등급 확인" onFocus={() => setOpen(true)} onChange={event => { setQuery(event.target.value); setOpen(true); }}
          onKeyDown={event => { if (event.key === "Enter" && matches[0]) pick(matches[0].row.sid); }} aria-label="학생 학번 또는 이름" />
        {open && matches.length > 0 && <div className="kdn-lk-suggest" role="listbox">{matches.map(({ row: item, score: value }) => <button key={item.sid} type="button" data-kdn-bare role="option" onMouseDown={event => event.preventDefault()} onClick={() => pick(item.sid)}><b>{item.sid}</b><span>{item.name || ""}</span><small>{item.classNumber ? `${item.classNumber}반 ${item.number || ""}번` : ""}</small><em>{fmt(value, digits)}점 · {item.grade || "-"}등급</em></button>)}</div>}
      </div>
      {!row ? <div className="kdn-lk-empty"><b>학생을 고르세요</b><span>학번이나 이름으로 찾거나, 등급 경계 학생을 누르면 점수와 석차가 나옵니다.</span></div> : <>
        <div className="kdn-lk-who"><span className="av">{String(row.name || "?").charAt(0)}</span><div><b>{row.name || row.sid}</b><small>{row.sid} · {row.classNumber || "-"}반 {row.number || "-"}번 · {combined ? "학기말 환산 점수 기준" : "정기시험 점수 기준"}</small></div>{onEdit && <button type="button" onClick={() => onEdit(row)}>성적 수정</button>}</div>
        <div className="kdn-lk-big">
          <div><span>{combined ? "환산 점수" : "점수"}</span><b>{fmt(score, digits)}</b><small>{combined && row.officialScore != null ? `원점수 ${row.officialScore}` : `${maxScore}점 만점`}</small></div>
          <div><span>석차</span><b>{row.rank}<em> / {total}</em></b><small>{row.tieCount > 1 ? `동석차 ${row.tieCount}명` : percent != null ? `상위 ${percent.toFixed(1)}%` : ""}</small></div>
          <div className="is-accent"><span>{gradeSystem}등급제</span><b>{g5 || "-"}<em>등급</em></b><small>{combined && row.achievement ? `성취도 ${row.achievement}` : ""}</small></div>
          {g9 && <div><span>9등급제 (참고)</span><b>{g9}<em>등급</em></b><small>같은 석차 기준</small></div>}
        </div>
        {parts.length > 0 && <div className="kdn-gr-parts kgl kdn-lk-bars">
          <div className="kdn-gr-parts-head"><b><SectionMark icon={ListChecks}/>평가별 점수</b></div>
          {parts.map(part => { const ratio = part.value == null ? 0 : Math.max(0, Math.min(1, Number(part.value) / part.max)); return <div key={part.label} className={`kdn-gr-part is-${part.kind}`}><span title={part.label}>{part.label}</span><div className="bar"><i style={{ width: `${ratio * 100}%` }} /></div><b>{fmt(part.value, 1)}<small> / {part.max}</small></b></div>; })}
        </div>}
      </>}
    </section>
    <aside className="kdn-lk-side">
      <div className="h"><b><SectionMark icon={Target} tone="orange"/>등급 경계 학생</b><span title="동점자를 정하거나 채점을 다시 확인할 때 봅니다.">등급컷 ±1점</span></div>
      <div className="list">{boundary.map(cut => <section key={cut.grade}>
        <header><b>{cut.grade}등급 컷</b><span>{fmt(cut.min, digits)}점</span></header>
        {cut.list.map(item => <button key={item.row.sid} type="button" data-kdn-bare aria-pressed={item.row.sid === selectedSid} className={item.row.sid === selectedSid ? "is-on" : ""} onClick={() => pick(item.row.sid)}>
          <b className="sc">{fmt(item.score, digits)}</b><span className="nm">{item.row.name || item.row.sid}</span><small>{item.row.classNumber ? `${item.row.classNumber}반 ${item.row.number || ""}번` : item.row.sid}</small>
          <em className={`tg ${item.diff === 0 ? "cut" : ""}`}>{item.diff === 0 ? "컷" : `${item.diff > 0 ? "+" : "−"}${fmt(Math.abs(item.diff), digits)}`}</em>
        </button>)}
      </section>)}</div>
    </aside>
  </div>;
}
