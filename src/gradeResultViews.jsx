// 성적 산출 결과(새 UI) 보기 B·C. A(대시보드)는 TeacherGradeAnalyzer.jsx의 기존 지표·등급컷·표를 그대로 씁니다.
// B: 학생 목록 + 오른쪽 상세 / C: 점수 분포 차트(점 하나 = 학생, 세로선 = 등급컷).
import React from "react";
import { rawColors } from "./uiMode.js";

const fmt = (value, digits = 1) => (value == null || !Number.isFinite(Number(value)) ? "-" : Number(value).toFixed(digits));
// 등급 색: 결과 요약 곁 칸과 같은 단계(밝게 남색→청록→연두, 어둡게 파랑 단계). 색 값은 uiMode.js의 --q1~--q5 / --n1~--n9
const gradeColor = (grade, system = 5) => { const g = Math.max(1, Math.min(Number(system) > 5 ? 9 : 5, Number(grade) || 9)); return Number(system) > 5 ? `var(--n${g})` : `var(--q${g})`; };
const gradeInk = (grade, system = 5) => (Number(system) > 5 ? ([3, 4, 5, 6, 7].includes(Number(grade)) ? "var(--qt-l)" : "var(--qt-d)") : `var(--qt${Math.max(1, Math.min(5, Number(grade) || 5))})`);

export function ResultListDetail({ rows = [], scoreOf, maxScore = 100, written = [], areas = [], combined = false, total = 0, onEdit, cutoffs = [], order = "rank" }) {
  // 석차순이면 등급별로 묶고, 학번·반번호순이면 위 도구 줄에서 정한 순서(rows) 그대로 반별로 묶어요.
  const byRank = order === "rank";
  const sorted = React.useMemo(() => byRank ? [...rows].sort((a, b) => (a.rank || 9999) - (b.rank || 9999) || (scoreOf(b) ?? -1) - (scoreOf(a) ?? -1)) : rows, [rows, scoreOf, byRank]);
  const [selectedSid, setSelectedSid] = React.useState("");
  const selected = sorted.find(row => row.sid === selectedSid) || sorted[0] || null;
  const listRef = React.useRef(null);
  const onKey = event => {
    if (!selected || !["ArrowDown", "ArrowUp"].includes(event.key)) return;
    event.preventDefault();
    const index = sorted.indexOf(selected);
    const next = sorted[Math.max(0, Math.min(sorted.length - 1, index + (event.key === "ArrowDown" ? 1 : -1)))];
    if (next) { setSelectedSid(next.sid); window.requestAnimationFrame(() => listRef.current?.querySelector(`[data-sid="${next.sid}"]`)?.scrollIntoView({ block: "nearest" })); }
  };
  if (!sorted.length) return <div className="kdn-gr-empty">조건에 맞는 학생이 없습니다.</div>;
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
  return <div className="kdn-gr-split kgl">
    <div className="kdn-gr-list" ref={listRef} role="listbox" tabIndex={0} aria-label="학생 목록 (위·아래 화살표로 이동)" onKeyDown={onKey}>
      <div className="kdn-gr-list-head" title="위·아래 화살표로 이동"><b>학생 <em>{sorted.length}</em>명</b><span>{byRank ? "석차순" : order === "sid" ? "학번순" : "반·번호순"}</span></div>
      {sorted.map(row => { const g = Number(row.grade) || 0; const key = byRank ? g : Number(row.classNumber) || 0; const head = key !== lastGrade; lastGrade = key; const cnt = head ? sorted.filter(item => (byRank ? Number(item.grade) || 0 : Number(item.classNumber) || 0) === key).length : 0;
        return <React.Fragment key={row.sid}>
          {head && (byRank ? <div className="kgl-gh" style={{ "--gc": g ? gradeColor(g, system) : "#9aa3b3" }}><i aria-hidden="true" />{g ? `${g}등급` : "등급 없음"}<em>{cnt}명</em></div>
            : <div className="kgl-gh is-cls" style={{ "--gc": "#64748b" }}><i aria-hidden="true" />{key ? `${key}반` : "반 없음"}<em>{cnt}명</em></div>)}
          <button type="button" data-kdn-bare role="option" data-sid={row.sid} aria-selected={row === selected} className={row === selected ? "is-on" : ""} style={{ "--gc": g ? gradeColor(g, system) : "#9aa3b3" }} onClick={() => setSelectedSid(row.sid)}>
            <span className="no" title={byRank ? "석차" : "번호"}>{byRank ? row.rank || "-" : row.number || "-"}</span>
            <span className="who"><b>{row.name || row.sid}</b><small>{row.classNumber ? `${row.classNumber}반 ${row.number || ""}번` : row.sid}</small></span>
            <span className="sc">{fmt(scoreOf(row), combined ? 2 : 1)}</span>
            {row.grade ? <span className="gr" style={{ background: gradeColor(row.grade, system), color: gradeInk(row.grade, system) }}>{row.grade}</span> : <span className="gr is-none">-</span>}
          </button>
        </React.Fragment>; })}
    </div>
    {selected && <section className="kdn-gr-detail" style={{ "--gc": selected.grade ? gradeColor(selected.grade, system) : "#9aa3b3" }}>
      <div className="kdn-gr-detail-head">
        <span className="kdn-gr-avatar">{String(selected.name || "?").charAt(0)}</span>
        <div><b>{selected.name || "이름 없음"}</b><small><span className="kgl-cls">{selected.classNumber || "-"}반 {selected.number || "-"}번</span>{selected.sid}{selected.excluded ? " · 산출 제외" : ""}</small></div>
        {onEdit && <button type="button" onClick={() => onEdit(selected)}>성적 수정</button>}
      </div>
      <div className="kdn-gr-kpis kgl-kpis">
        <div className={combined ? "is-res" : "is-w"}><span>{combined ? "환산 점수" : "점수"}</span><b>{fmt(score, combined ? 2 : 1)}<small> / {maxScore}</small></b></div>
        <div><span>석차</span><b>{selected.rank || "-"}<small> / {total}</small></b>{(selected.tieCount > 1 || percentile) && <small className="kgl-tag">{selected.tieCount > 1 ? `동석 ${selected.tieCount}명` : `상위 ${percentile}%`}</small>}</div>
        <div className="is-g"><span>등급</span><b>{selected.grade ? `${selected.grade}등급` : "-"}</b></div>
        {combined && <div className="is-res"><span>성취도</span><b>{selected.achievement || "-"}</b>{selected.officialScore != null && <small className="kgl-tag">원점수 {selected.officialScore}</small>}</div>}
      </div>
      {parts.length > 0 && <div className="kdn-gr-parts">
        <div className="kdn-gr-parts-head"><b>평가별 점수</b></div>
        {parts.map(part => { const ratio = part.value == null ? 0 : Math.max(0, Math.min(1, Number(part.value) / part.max)); return <div key={part.label} className={`kdn-gr-part is-${part.kind}`} title="막대 = 만점 대비 비율"><span>{part.label}</span><div className="bar"><i style={{ width: `${ratio * 100}%` }} /></div><b>{fmt(part.value, 1)}<small> / {part.max}</small></b></div>; })}
      </div>}
      {pos != null && <div className="kdn-gr-pos kgl-pos">
        <div className="kdn-gr-parts-head"><b>학년 내 위치</b></div>
        <div className="kgl-track" title="왼쪽일수록 높은 석차 · 색 = 등급 구간">
          {segs.length ? segs.map(item => <span key={item.grade} style={{ width: `${(item.count / segTotal) * 100}%`, background: gradeColor(item.grade, system) }}><em>{item.grade}</em></span>) : <span style={{ width: "100%" }} />}
          <i style={{ left: `${pos}%` }}><b>{selected.rank}등</b></i>
        </div>
        <div className="axis"><span>1등</span><span>{total}등</span></div>
      </div>}
    </section>}
  </div>;
}

export function ResultDistribution({ rows = [], scoreOf, maxScore = 100, cutoffs = [], stats = {}, combined = false, total = 0 }) {
  const points = React.useMemo(() => rows.map(row => ({ row, score: scoreOf(row) })).filter(point => Number.isFinite(point.score)), [rows, scoreOf]);
  const [hover, setHover] = React.useState(null);
  if (!points.length) return <div className="kdn-gr-empty">점수가 있는 학생이 없습니다.</div>;
  const low = Math.max(0, Math.floor(Math.min(...points.map(p => p.score)) / 10) * 10);
  const high = Math.min(Number(maxScore) || 100, Math.ceil(Math.max(...points.map(p => p.score)) / 10) * 10) || 100;
  const span = Math.max(10, high - low);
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
  const BAR_H = 230;
  const sortedScores = points.map(p => p.score).sort((p, q) => p - q);
  const median = sortedScores.length % 2 ? sortedScores[(sortedScores.length - 1) / 2] : (sortedScores[sortedScores.length / 2 - 1] + sortedScores[sortedScores.length / 2]) / 2;
  const mean = sortedScores.reduce((t, v) => t + v, 0) / sortedScores.length;
  const sd = Math.sqrt(sortedScores.reduce((t, v) => t + (v - mean) ** 2, 0) / sortedScores.length);
  const peak = bins.reduce((best, bin) => bin.count > best.count ? bin : best, bins[0]);
  const ticks = Array.from({ length: Math.floor(span / 10) + 1 }, (_, index) => low + index * 10);
  const shown = hover || peak;
  const ordered = cutoffs.filter(item => item.min != null).slice().sort((a, b) => a.grade - b.grade);
  const zones = ordered.map((item, index) => {
    const hi = index === 0 ? high : ordered[index - 1].min;
    const lo = index === ordered.length - 1 ? low : item.min;
    return { grade: item.grade, lo: Math.max(low, Math.min(high, lo)), hi: Math.max(low, Math.min(high, hi)) };
  }).filter(zone => zone.hi - zone.lo > 0.01);
  return <section className="kdn-gr-dist">
    <div className="kdn-gr-dist-head">
      <div title={`막대 = ${STEP}점 구간 학생 수 · 막대 색 = 등급 · 세로선 = 등급컷`}><span>{combined ? "학기말 환산 점수" : "지필 점수"} 분포</span><b>학생 {points.length}명은 어디에 있을까요?</b></div>
      <div className="kdn-gr-legend">{cutoffs.filter(item => item.count > 0).map(item => <span key={item.grade}><i style={{ background: gradeColor(item.grade, cutoffs.length) }} />{item.grade}등급 {item.count}</span>)}</div>
    </div>
    <div className="kdn-gr-plot is-hist" style={{ height: BAR_H + 130 }}>
      {/* 등급 구간을 옅은 등급색 띠로 깔고, 띠 아래에 등급 이름을 붙여 경계가 한눈에 보이게 합니다. */}
      {zones.map(zone => <div key={`z${zone.grade}`} className="zone" style={{ left: x(zone.lo), width: `${((zone.hi - zone.lo) / span) * 100}%`, "--zc": gradeColor(zone.grade, cutoffs.length) }}><em>{zone.grade}등급</em></div>)}
      {cutoffs.filter(item => item.grade < cutoffs.length && item.min != null && item.min > low && item.min < high).map((item, index) => <div key={item.grade} className={`cut${index % 2 ? " alt" : ""}`} style={{ left: x(item.min), "--zc": gradeColor(item.grade, cutoffs.length) }}><span>{item.grade}|{item.grade + 1}등급 <b>{fmt(item.min, 1)}</b></span></div>)}
      {Number.isFinite(stats.average) && <div className="avg" style={{ left: x(stats.average) }}><span>평균 {fmt(stats.average, 1)}</span></div>}
      <div className="hbars">{bins.map(bin => {
        const label = `${fmt(bin.lo, 0)}~${fmt(bin.hi, 0)}점`;
        const parts = Object.entries(bin.byGrade).sort((p, q) => Number(q[0]) - Number(p[0]));
        return <button key={bin.lo} type="button" data-kdn-bare className={`hbar${shown === bin ? " is-on" : ""}`} aria-label={`${label} ${bin.count}명`}
          onMouseEnter={() => setHover(bin)} onFocus={() => setHover(bin)} onClick={() => setHover(bin)}
          style={{ left: x(bin.lo), width: `calc(${((bin.hi - bin.lo) / span) * 100}% - 3px)`, height: bin.count ? Math.max(6, (bin.count / maxCount) * BAR_H) : 0 }}>
          {bin.count > 0 && <b>{bin.count}</b>}
          {parts.map(([g, n]) => <i key={g} style={{ flexGrow: n, background: g === "0" ? "#9aa3af" : gradeColor(Number(g), grades) }} />)}
        </button>;
      })}</div>
      <div className="axis">{ticks.map(tick => <span key={tick} style={{ left: x(tick) }}>{tick}</span>)}</div>
    </div>
    <div className="kdn-gr-dist-foot">
      {shown && <div className="tip"><b>{fmt(shown.lo, 0)}~{fmt(shown.hi, 0)}점 · {shown.count}명</b><span>{Object.entries(shown.byGrade).filter(([g]) => g !== "0").sort((p, q) => Number(p[0]) - Number(q[0])).map(([g, n]) => `${g}등급 ${n}명`).join(" · ") || "학생 없음"}</span></div>}
      <div className="stat"><span>중앙값</span><b>{fmt(median, 1)}</b></div>
      <div className="stat"><span>표준편차</span><b>{fmt(sd, 1)}</b></div>
      <div className="stat"><span>평균</span><b>{fmt(stats.average, 1)}</b></div>
      <div className="stat"><span>산출 인원</span><b>{total}</b></div>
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
export function ResultClassCompare({ rows = [], scoreOf, maxScore = 100, gradeSystem = 5, written = [], combined = false, title = "" }) {
  const [sortKey, setSortKey] = React.useState("mean");
  const stats = React.useMemo(() => classStatsOf(rows, scoreOf, gradeSystem), [rows, scoreOf, gradeSystem]);
  if (stats.length < 2) return <div className="kdn-gr-empty">반이 2개 이상일 때 반별 비교를 볼 수 있습니다.</div>;
  const all = stats.flatMap(stat => stat.rows.map(scoreOf));
  const overall = all.reduce((sum, value) => sum + value, 0) / all.length;
  const sorters = { mean: (a, b) => b.mean - a.mean, median: (a, b) => b.median - a.median, top: (a, b) => (b.grades[0] / b.n) - (a.grades[0] / a.n), sd: (a, b) => a.sd - b.sd, classNo: (a, b) => Number(a.classNo) - Number(b.classNo) };
  const ordered = stats.slice().sort(sorters[sortKey] || sorters.mean);
  const rankOf = new Map(stats.map((stat, index) => [stat.classNo, index + 1]));
  const barMax = Math.min(Number(maxScore) || 100, Math.ceil((Math.max(...stats.map(stat => stat.mean)) + 8) / 10) * 10) || 100;
  // 학기말 보기: 정기시험별 반 평균(득점) 표
  const examRows = combined ? stats.slice().sort((a, b) => Number(a.classNo) - Number(b.classNo)).map(stat => ({
    classNo: stat.classNo,
    exams: written.map(item => { const values = stat.rows.map(row => Number(row.writtenScores?.[item.id])).filter(Number.isFinite); return values.length ? values.reduce((s, v) => s + v, 0) / values.length : null; }),
  })) : [];
  const examOverall = written.map(item => { const values = stats.flatMap(stat => stat.rows.map(row => Number(row.writtenScores?.[item.id]))).filter(Number.isFinite); return values.length ? values.reduce((s, v) => s + v, 0) / values.length : null; });
  return <section className="kdn-gr-cls">
    <div className="kdn-gr-cls-head">
      <div><span>{title || (combined ? "학기말 환산 점수" : "지필 점수")} · 반별 비교</span><b>{stats.length}개 반 · 전체 평균 {fmt(overall, 1)}점</b><small>막대 = 반 평균 · 점선 = 전체 평균 · 오른쪽 = 반 안의 등급 인원. 중앙값·최고·최저는 아래 표에 있습니다.</small></div>
      <div className="kdn-gr-cls-sort" role="group" aria-label="반 정렬 기준"><span>정렬</span>{[["mean", "평균"], ["median", "중앙값"], ["top", "1등급 비율"], ["sd", "고른 정도"], ["classNo", "반 순서"]].map(([key, label]) => <button key={key} type="button" data-kdn-bare aria-pressed={sortKey === key} onClick={() => setSortKey(key)}>{label}</button>)}</div>
    </div>
    {/* 반별 평균 막대(0점 기준, 값은 막대 끝에) + 등급 구성 100% 막대. 세부 통계는 아래 표에서 봅니다. */}
    <div className="kdn-gr-cls-chart">
      <div className="kdn-gr-cls-colhead"><span /><span>평균 점수 <small>(점선 = 전체 평균 {fmt(overall, 1)})</small></span><span>전체 대비</span><span className="kdn-gr-gcells is-head" style={{ "--gn": gradeSystem }}>{rawColors(() => Array.from({ length: gradeSystem }, (_, index) => <em key={index} style={{ "--gcx": gradeColor(index + 1, gradeSystem) }}>{index + 1}등급</em>))}</span></div>
      {ordered.map(stat => { const rank = rankOf.get(stat.classNo); const gap = stat.mean - overall; return <div key={stat.classNo} className={`kdn-gr-cls-row${rank <= 3 ? " is-top" : ""}`}>
        <div className="lbl"><span className={`rk${rank <= 3 ? " top" : ""}`}>{rank}</span><b>{stat.classNo}반</b><small>{stat.n}명</small></div>
        <div className="bartrack"><i className="avgline" style={{ left: `${(overall / barMax) * 100}%` }} /><span className="bar" style={{ width: `${Math.max(2, (stat.mean / barMax) * 100)}%` }}><b>{fmt(stat.mean, 1)}</b></span></div>
        <div className={`gap ${gap >= 0 ? "up" : "down"}`}>{gap >= 0 ? "▲" : "▼"} {fmt(Math.abs(gap), 1)}</div>
        <div className="grades kdn-gr-gcells" style={{ "--gn": stat.grades.length }} title={stat.grades.map((count, index) => `${index + 1}등급 ${count}명`).join(" · ")}>{rawColors(() => stat.grades.map((count, index) => <span key={index} className={count ? "" : "is-zero"} style={{ "--gcx": gradeColor(index + 1, gradeSystem), "--gk": stat.n ? Math.min(1, count / stat.n / 0.4) : 0 }}><b>{count}</b></span>))}</div>
      </div>; })}
      <div className="legend"><span><i className="bar" />반 평균</span><span><i className="avgline" />전체 평균</span></div>
    </div>
    <div className="kdn-gr-cls-tablewrap"><table className="kdn-gr-cls-table">
      {/* 점수 통계 + 반 평균 등급 + 등급별 인원(인원 / 반 안 비율). 0명 칸은 흐리게. */}
      <thead><tr><th rowSpan={2}>순위</th><th rowSpan={2}>반</th><th rowSpan={2}>인원</th><th rowSpan={2}>평균</th><th rowSpan={2}>전체 대비</th><th rowSpan={2}>평균 등급</th><th rowSpan={2}>중앙값</th><th rowSpan={2}>최고</th><th rowSpan={2}>최저</th><th rowSpan={2}>표준편차</th><th colSpan={gradeSystem} className="grp">등급별 인원</th></tr>
        <tr>{rawColors(() => Array.from({ length: gradeSystem }, (_, index) => <th key={index} className="g" style={{ "--gcx": gradeColor(index + 1, gradeSystem) }}>{rawColors(() => <i style={{ background: gradeColor(index + 1, gradeSystem) }} />)}{index + 1}등급</th>))}</tr></thead>
      <tbody>{ordered.map(stat => <tr key={stat.classNo}><td><span className={`rk${rankOf.get(stat.classNo) <= 3 ? " top" : ""}`}>{rankOf.get(stat.classNo)}</span></td><td><b>{stat.classNo}반</b></td><td>{stat.n}명</td><td className="mean"><b>{fmt(stat.mean, 1)}</b></td><td><span className={stat.mean - overall >= 0 ? "up" : "down"}>{stat.mean - overall >= 0 ? "▲" : "▼"} {fmt(Math.abs(stat.mean - overall), 1)}</span></td>{rawColors(() => <td className="mg" style={stat.meanGrade == null ? undefined : { "--gcx": gradeColor(Math.min(gradeSystem, Math.max(1, Math.round(stat.meanGrade))), gradeSystem) }}><b>{stat.meanGrade == null ? "-" : fmt(stat.meanGrade, 2)}</b></td>)}<td>{fmt(stat.median, 1)}</td><td>{fmt(stat.max, 1)}</td><td>{fmt(stat.min, 1)}</td><td>{fmt(stat.sd, 1)}</td>{rawColors(() => stat.grades.map((count, index) => <td key={index} className={`g${count ? "" : " zero"}`} style={{ "--gcx": gradeColor(index + 1, gradeSystem), "--gk": stat.n ? `${Math.round(Math.min(1, count / stat.n / 0.5) * 34)}%` : "0%" }}>{count ? <><b>{count}</b><small>{fmt(count / stat.n * 100, 0)}%</small></> : <b className="nil">–</b>}</td>))}</tr>)}</tbody>
    </table></div>
    {combined && written.length > 0 && <div className="kdn-gr-cls-tablewrap"><table className="kdn-gr-cls-table">
      <caption>정기시험별 반 평균 (원점수)</caption>
      <thead><tr><th>반</th>{written.map(item => <th key={item.id}>{item.title}<small> / {item.maxScore || 100}</small></th>)}{written.length >= 2 && <th>{written[0].title} → {written[written.length - 1].title}</th>}</tr></thead>
      <tbody>{examRows.map(row => { const first = row.exams[0], last = row.exams[row.exams.length - 1]; const d = first != null && last != null ? last - first : null; return <tr key={row.classNo}><td><b>{row.classNo}반</b></td>{row.exams.map((value, index) => <td key={written[index].id}>{fmt(value, 1)}{value != null && examOverall[index] != null && <small className={value - examOverall[index] >= 0 ? "up" : "down"}> {value - examOverall[index] >= 0 ? "+" : "−"}{fmt(Math.abs(value - examOverall[index]), 1)}</small>}</td>)}{written.length >= 2 && <td>{d == null ? "-" : <span className={d >= 0 ? "up" : "down"}>{d >= 0 ? "▲" : "▼"} {fmt(Math.abs(d), 1)}</span>}</td>}</tr>; })}
        <tr className="total"><td><b>전체</b></td>{examOverall.map((value, index) => <td key={written[index].id}><b>{fmt(value, 1)}</b></td>)}{written.length >= 2 && <td>{examOverall[0] != null && examOverall[examOverall.length - 1] != null ? fmt(examOverall[examOverall.length - 1] - examOverall[0], 1) : "-"}</td>}</tr></tbody>
    </table></div>}
  </section>;
}

// 시안 분포 C: 학번·이름으로 한 학생의 점수·석차·등급과 다음 등급까지 남은 점수를 바로 확인하고,
// 오른쪽에는 등급컷 ±1점 안의 경계 학생(동점·근소 차이)을 모아 재확인할 수 있게 합니다.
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
    const gradeOf = rank => NINE_CUMULATIVE.findIndex(ratio => rank <= Math.max(1, Math.round(count * ratio))) + 1;
    const mins = {};
    for (const point of points) { const g = gradeOf(point.row.rank); mins[g] = Math.min(mins[g] ?? Infinity, point.score); }
    return { gradeOf, mins };
  }, [points, gradeSystem]);
  const matches = React.useMemo(() => {
    const q = query.trim();
    if (!q) return [];
    return points.filter(({ row }) => String(row.sid).includes(q) || String(row.name || "").includes(q)).slice(0, 8);
  }, [points, query]);
  const selected = points.find(point => point.row.sid === selectedSid) || null;
  const pick = sid => { setSelectedSid(sid); setOpen(false); const hit = points.find(point => point.row.sid === sid); if (hit) setQuery(`${hit.row.sid} ${hit.row.name || ""}`.trim()); };
  const cutOf = grade => cutoffs.find(item => Number(item.grade) === Number(grade))?.min ?? null;
  const boundary = React.useMemo(() => {
    const list = [];
    cutoffs.slice(0, -1).forEach(item => {
      if (item.min == null) return;
      const atCut = points.filter(point => point.score === item.min).length;
      points.forEach(point => {
        const diff = point.score - item.min;
        if (Math.abs(diff) > 1) return;
        const tag = diff === 0 ? (atCut > 1 ? { text: `컷 동점 ${atCut}명`, tone: "tie" } : { text: "컷 학생", tone: "cut" }) : diff > 0 ? { text: `${fmt(diff, digits)} 여유`, tone: "up" } : { text: `${fmt(-diff, digits)} 부족`, tone: "down" };
        list.push({ ...point, label: `${item.grade}/${Number(item.grade) + 1} 컷`, tag, diff });
      });
    });
    return list.sort((a, b) => b.score - a.score);
  }, [points, cutoffs, digits]);
  const row = selected?.row;
  const score = selected?.score;
  const percent = row?.rank && total ? ((row.rank / total) * 100) : null;
  const band = (current, next, value) => current == null || next == null || next <= current ? null : Math.max(0, Math.min(100, ((value - current) / (next - current)) * 100));
  const g5 = row?.grade || null;
  const cur5 = g5 ? cutOf(g5) : null, next5 = g5 > 1 ? cutOf(g5 - 1) : null;
  const g9 = nine && row ? nine.gradeOf(row.rank) : null;
  const cur9 = g9 ? nine.mins[g9] : null, next9 = g9 > 1 ? nine.mins[g9 - 1] : null;
  const bars = [
    g5 && { key: "5", title: `${gradeSystem}등급제`, head: g5 === 1 ? "최상위 등급" : next5 == null ? "상위 컷 없음" : `${g5 - 1}등급까지 ${fmt(Math.max(0, next5 - score), digits)}점 · 컷 ${fmt(next5, digits)}`, foot: g5 === 1 ? `1등급 컷 ${fmt(cur5, digits)}보다 ${fmt(score - cur5, digits)}점 위` : `${g5}등급 컷 ${fmt(cur5, digits)} ↔ ${g5 - 1}등급 컷 ${fmt(next5, digits)}`, pos: g5 === 1 ? 100 : band(cur5, next5, score) },
    g9 && { key: "9", title: "9등급제 (참고)", head: g9 === 1 ? "최상위 등급" : `${g9 - 1}등급까지 ${fmt(Math.max(0, next9 - score), digits)}점 · 컷 ${fmt(next9, digits)}`, foot: g9 === 1 ? "같은 석차를 9등급 비율로 환산" : `${g9}등급 컷 ${fmt(cur9, digits)} ↔ ${g9 - 1}등급 컷 ${fmt(next9, digits)}`, pos: g9 === 1 ? 100 : band(cur9, next9, score) },
  ].filter(Boolean);
  const parts = combined && row ? [
    ...written.map(item => ({ label: item.title, value: row.writtenScores?.[item.id], max: Number(item.maxScore) || 100, kind: "w" })),
    ...areas.map(area => ({ label: area.name, value: row.areaScores?.[area.id], max: Number(area.maxScore) || 100, kind: "p" })),
  ] : [];
  return <div className="kdn-lk">
    <section className="kdn-lk-main">
      <div className="kdn-lk-search">
        <span className="ic" aria-hidden="true">⌕</span>
        <input value={query} placeholder="학번 또는 이름으로 등급 확인" onFocus={() => setOpen(true)} onChange={event => { setQuery(event.target.value); setOpen(true); }}
          onKeyDown={event => { if (event.key === "Enter" && matches[0]) pick(matches[0].row.sid); }} aria-label="학생 학번 또는 이름" />
        {open && matches.length > 0 && <div className="kdn-lk-suggest" role="listbox">{matches.map(({ row: item, score: value }) => <button key={item.sid} type="button" data-kdn-bare role="option" onMouseDown={event => event.preventDefault()} onClick={() => pick(item.sid)}><b>{item.sid}</b><span>{item.name || ""}</span><small>{item.classNumber ? `${item.classNumber}반 ${item.number || ""}번` : ""}</small><em>{fmt(value, digits)}점 · {item.grade || "-"}등급</em></button>)}</div>}
      </div>
      {!row ? <div className="kdn-lk-empty"><b>학생을 검색하세요</b><span>학번이나 이름을 입력하면 점수·석차·등급과 다음 등급까지 남은 점수를 보여줍니다. 오른쪽 경계 학생을 눌러도 됩니다.</span></div> : <>
        <div className="kdn-lk-who"><span className="av">{String(row.name || "?").charAt(0)}</span><div><b>{row.name || row.sid}</b><small>{row.sid} · {row.classNumber || "-"}반 {row.number || "-"}번 · {combined ? "학기말 환산 점수 기준" : "정기시험 점수 기준"}</small></div>{onEdit && <button type="button" onClick={() => onEdit(row)}>성적 수정</button>}</div>
        <div className="kdn-lk-big">
          <div><span>{combined ? "환산 점수" : "점수"}</span><b>{fmt(score, digits)}</b><small>{combined && row.officialScore != null ? `원점수 ${row.officialScore}` : `${maxScore}점 만점`}</small></div>
          <div><span>석차</span><b>{row.rank}<em> / {total}</em></b><small>{row.tieCount > 1 ? `동석차 ${row.tieCount}명` : percent != null ? `상위 ${percent.toFixed(1)}%` : ""}</small></div>
          <div className="is-accent"><span>{gradeSystem}등급제</span><b>{g5 || "-"}<em>등급</em></b><small>{combined && row.achievement ? `성취도 ${row.achievement}` : ""}</small></div>
          {g9 && <div><span>9등급제 (참고)</span><b>{g9}<em>등급</em></b><small>같은 석차 기준</small></div>}
        </div>
        <div className="kdn-lk-next">{bars.map(bar => <div key={bar.key}><div className="t"><b>{bar.title}</b><span>{bar.head}</span></div><div className="prog">{bar.pos != null && <i style={{ width: `${bar.pos}%` }} />}</div><small>{bar.foot}{bar.pos != null && g5 !== 1 && bar.key === "5" ? ` 사이 ${Math.round(bar.pos)}% 지점` : ""}{bar.pos != null && g9 !== 1 && bar.key === "9" ? ` 사이 ${Math.round(bar.pos)}% 지점` : ""}</small></div>)}</div>
        {parts.length > 0 && <div className="kdn-gr-parts kgl kdn-lk-bars">
          <div className="kdn-gr-parts-head"><b>평가별 점수</b></div>
          {parts.map(part => { const ratio = part.value == null ? 0 : Math.max(0, Math.min(1, Number(part.value) / part.max)); return <div key={part.label} className={`kdn-gr-part is-${part.kind}`}><span title={part.label}>{part.label}</span><div className="bar"><i style={{ width: `${ratio * 100}%` }} /></div><b>{fmt(part.value, 1)}<small> / {part.max}</small></b></div>; })}
        </div>}
      </>}
    </section>
    <aside className="kdn-lk-side">
      <div className="h"><b>등급 경계 학생</b><span>컷 ±1점 안 · 동점자·재확인 대상</span></div>
      {!boundary.length ? <p className="none">컷 ±1점 안에 있는 학생이 없습니다.</p> : <div className="list">{boundary.map(item => <button key={`${item.label}-${item.row.sid}`} type="button" data-kdn-bare className={item.row.sid === selectedSid ? "is-on" : ""} onClick={() => pick(item.row.sid)}>
        <b className="sc">{fmt(item.score, digits)}</b><span className="nm">{item.row.name || item.row.sid}<small>{item.row.classNumber ? `${item.row.classNumber}반 · ` : ""}{item.label}</small></span><em className={`tg ${item.tag.tone}`}>{item.tag.text}</em>
      </button>)}</div>}
    </aside>
  </div>;
}
