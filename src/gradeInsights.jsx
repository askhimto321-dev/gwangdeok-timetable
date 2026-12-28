// 성적 리포트의 평균·추이는 Grades가 계산한 displayGroups, 과목별 성취 지도는 원등급을 사용한다.
import React from "react";
import { GradeTrendLine, TrendLegend, labelBelow } from "./GradeTrendLine.jsx";
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, Minus } from "lucide-react";
import { useIsMobile } from "./useMobile.js";
import { schoolGradeTrend } from "./schoolGradeTrend.js";
import { getSubjectGrade, normalizeCategory } from "./gradeEngine.js";

const CATEGORIES = ["국어", "영어", "수학", "사회", "과학"];
const fmt = value => value == null || !Number.isFinite(Number(value)) ? "–" : Number(value).toFixed(2);

function Change({ delta }) {
  if (delta == null) return <span className="rp-delta">–</span>;
  if (Math.abs(delta) < .005) return <span className="rp-delta"><Minus size={15} aria-hidden="true" />유지</span>;
  const up = delta > 0;
  return <span className="rp-delta" data-dir={up ? "up" : "down"}>
    {up ? <ArrowUp size={15} aria-hidden="true" /> : <ArrowDown size={15} aria-hidden="true" />}{fmt(Math.abs(delta))} {up ? "상승" : "하락"}</span>;
}

function seriesFor(groups, name, field, keys, allKeys) {
  return keys.map(key => groups?.[name]?.[field]?.[allKeys.indexOf(key)] ?? null);
}

export function ReportTrend({ title, values, labels, scale, gradeLabel, emptyText, choices, selected, onSelect }) {
  const latest = values.reduce((last, value, i) => value == null ? last : i, -1);
  const narrow = useIsMobile("(max-width: 1040px)");
  const phone = useIsMobile("(max-width: 380px)");
  const [offset, setOffset] = React.useState(0);
  const size = narrow && labels[0]?.includes("월") ? (phone ? 3 : 4) : labels.length;
  const start = Math.max(0, labels.length - size - offset);
  const end = Math.min(labels.length, start + size);
  const terms = labels.map((key, i) => ({ key, value: values[i] }));
  const { columns, ticks, segments, change } = schoolGradeTrend(terms, labels, labels[latest], scale);
  const shown = columns.slice(start, end);
  let streak = 0;
  for (let i = latest; i > 0 && values[i - 1] != null && values[i] < values[i - 1]; i--) streak++;
  return <section className="kdrp-trend">
    <div className="kdrp-heading">
      <h4 title="위쪽이 우수">{title}</h4>
      {choices && <select aria-label="그래프 과목 선택" value={selected} onChange={event => onSelect(event.target.value)}>
        {choices.map(choice => <option key={choice}>{choice}</option>)}
      </select>}
      <span>{gradeLabel}</span>
    </div>
    {!segments.length ? <p className="kdrp-empty">{emptyText}</p> : <>
      <div className="kdrp-latest">
        <span>{labels[latest]}</span><strong>{fmt(values[latest])}</strong>
        {change != null && <span>직전 기록 대비 <Change delta={change} /></span>}
        {!choices && streak >= 2 && <b>{streak}학기 연속 상승</b>}
      </div>
      {size < labels.length && <div className="kdrp-rounds kdrp-switch">
        <button type="button" data-kdn-bare disabled={!start} onClick={() => setOffset(offset + size - 1)}><ChevronLeft size={15} aria-hidden="true" />이전</button>
        <span aria-live="polite">{start + 1}–{end} / {labels.length}회</span>
        <button type="button" data-kdn-bare disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - size + 1))}>다음<ChevronRight size={15} aria-hidden="true" /></button>
      </div>}
      {shown.some((c,i) => c.value != null && shown[i-1]?.value != null) && <TrendLegend single/>}
      <div className="kdrp-scroll">
        <div role="img" className="kdrp-plot" style={{ minWidth: size * (labels[0]?.includes("월") ? 70 : 38) }}
          aria-label={`${title}. ${labels.map((label, i) => label + " " + (values[i] == null ? "자료 없음" : fmt(values[i]))).join(", ")}`}>
          {ticks.map((level, i) => <div className="kdrp-gridline" key={level} style={{ top: 25 * i + "%" }}><span>{level}</span></div>)}
          <svg viewBox={`${100 * start / labels.length} 0 ${100 * size / labels.length} 100`} preserveAspectRatio="none" aria-hidden="true">
            <GradeTrendLine points={shown}/>
          </svg>
          {labels.map((label, i) => {
            if (i < start || i >= end) return null;
            const [year, term] = label.split(" · ");
            return <div key={label} className="kdrp-observation" style={{ left: 100 * (i - start + .5) / size + "%" }} data-latest={latest === i}>
              {columns[i].value != null ? <span style={{ top: columns[i].y + "%" }}><b style={labelBelow(shown,i-start) ? {top:11,bottom:"auto"} : undefined}>{fmt(values[i])}</b></span> : <span className="kdrp-gap">–</span>}
              <strong>{term || label}<small>{term ? year : ""}</small></strong>
            </div>;
          })}
        </div>
      </div>
    </>}
  </section>;
}

export function GradeInsights({ groups, groupField, semesterKeys, allKeys, labels, scale, gradeLabel, overallAverage }) {
  // 강점·관리는 원래 인사이트의 학기 평균을 사용하고, 전과목 누적은 학점 가중평균을 사용한다.
  const rows = ["전과목", ...CATEGORIES].map(name => {
    const values = seriesFor(groups, name, groupField, semesterKeys, allKeys);
    const valid = values.filter(value => value != null);
    const avg = valid.length ? valid.reduce((sum, v) => sum + v, 0) / valid.length : null;
    return { name, values, avg, first: valid[0], last: valid.at(-1), delta: valid.length > 1 ? valid[0] - valid.at(-1) : null };
  });
  const [selected, select] = React.useState("전과목");
  const current = rows.find(row => row.name === selected);
  const ranked = rows.slice(1).filter(row => row.avg != null).sort((a, b) => a.avg - b.avg);
  const best = ranked[0], worst = ranked.at(-1);
  const grown = ranked.filter(row => row.delta > .005).sort((a,b) => b.delta - a.delta)[0];
  return <>
    <div className="kdrp-insights">
      <ReportTrend title={`${current.name} 평균 등급`} values={current.values} labels={labels} scale={scale} gradeLabel={gradeLabel}
        emptyText="표시할 내신 등급이 없습니다." />
      <section>
        <div className="kdrp-heading"><h4>교과별 변화</h4><span>전과목 누적 평균 <b>{fmt(overallAverage)}</b></span></div>
        <div className="kdrp-matrix" role="group" aria-label="등급 추이를 볼 교과 선택">
          <div><span>교과</span><span>첫 기록</span><span>최근</span><span>변화</span></div>
          {rows.map(row => <button key={row.name} type="button" data-kdn-bare aria-pressed={selected === row.name}
            disabled={row.avg == null && row.name !== "전과목"} onClick={() => select(row.name)}>
            <b>{row.name}</b><span>{fmt(row.first)}</span><b>{fmt(row.last)}</b>
            <Change delta={row.delta} />
          </button>)}
        </div>
      </section>
    </div>
    {ranked.length > 0 && <div className="kdrp-notes">
      <div><span>강점 교과</span><b>{best.name}</b> 학기 평균 {fmt(best.avg)}</div>
      <div><span>가장 큰 상승</span>{grown ? <><b>{grown.name}</b> {fmt(grown.first)} → {fmt(grown.last)}</> : "상승 기록 없음"}</div>
      <div><span>보완 교과</span>{worst.avg !== best.avg ? <><b>{worst.name}</b> 학기 평균 {fmt(worst.avg)}</> : "비교 대상 없음"}</div>
    </div>}
  </>;
}

export function heatLevel(grade, scale) {
  if (grade == null) return 0;
  const g = Math.round(Number(grade));
  return Math.min(5, Math.max(1, scale === 9 ? Math.floor(g / 2) + 1 : g));
}

const HEAT_ORDER = ["국어", "수학", "영어", "한국사", "사회", "과학", "기술가정/정보", "제2외국어/한문", "기타"];

export function GradeHeatmap({ subjectLists = [], semesterKeys = [], allKeys = [], labels = [], gradeSystem = 5, groups, groupField }) {
  const scale = Number(gradeSystem) === 9 ? 9 : 5;
  const grid = React.useMemo(() => {
    const byCat = new Map();
    semesterKeys.forEach((key, column) => {
      (subjectLists[allKeys.indexOf(key)] || []).forEach(subject => {
        const grade = getSubjectGrade(subject);
        if (!subject?.subject) return;
        const category = normalizeCategory(subject.category, subject.subject);
        if (!byCat.has(category)) byCat.set(category, semesterKeys.map(() => []));
        byCat.get(category)[column].push({ name: String(subject.subject).trim(), grade, credit: Number(subject.credit) || 0, achievement: subject.achievement || "" });
      });
    });
    const order = name => HEAT_ORDER.includes(name) ? HEAT_ORDER.indexOf(name) : 99;
    return [...byCat.entries()].sort((a, b) => order(a[0]) - order(b[0]));
  }, [subjectLists, semesterKeys, allKeys]);
  const counts = {};
  grid.forEach(([, cells]) => cells.flat().forEach(item => { if (item.grade != null) { const g = Math.round(item.grade); counts[g] = (counts[g] || 0) + 1; } }));
  const total = Object.values(counts).reduce((sum, value) => sum + value, 0);
  const overall = seriesFor(groups, "전과목", groupField, semesterKeys, allKeys);
  if (!grid.length) return <p className="kdrp-empty">등록된 과목 성적이 없습니다.</p>;
  const catAvg = cells => {
    const all = cells.flat().filter(item => item.grade != null && item.credit > 0);
    const credits = all.reduce((sum, item) => sum + item.credit, 0);
    return credits ? all.reduce((sum, item) => sum + item.grade * item.credit, 0) / credits : null;
  };
  return <section className="kdrp-heatmap">
    <div className="kdrp-heading"><h4 title="등급이 없으면 성취도 표시">과목별 등급</h4><span>{scale}등급제 원등급</span></div>
    <table className="kdrp-table" aria-label="교과별 학기별 등급">
      <thead><tr>
        <th scope="col">교과</th>
        <th scope="col" className="rp-category-avg" title="교과별 학점 가중평균">평균등급</th>
        {labels.map((label, index) => <th scope="col" key={label}>{label}<small>전과목 평균 {fmt(overall[index])}</small></th>)}
      </tr></thead>
      <tbody>{grid.map(([category, cells]) => <tr key={category}>
        <th scope="row">{category}</th>
        <td className="rp-category-avg">{fmt(catAvg(cells))}</td>
        {cells.map((items, index) => <td key={index}>
          <small>{labels[index]}<span>전과목 평균 {fmt(overall[index])}</span></small>
          <div>{items.length ? items.map((item,i) => <div key={i}
            title={`${item.name} · ${item.credit}단위${item.grade != null ? ` · ${item.grade}등급` : ""}${item.achievement ? ` · 성취도 ${item.achievement}` : ""}`}>
            <span>{item.name}</span><b data-level={heatLevel(item.grade, scale)}>{item.grade ?? (item.achievement || "–")}</b>
          </div>) : "–"}</div>
        </td>)}
      </tr>)}</tbody>
    </table>
    {total > 0 && <div className="kdrp-dist">
      <strong>등급 분포 · {total}개 성적</strong>
      {Object.entries(counts).map(([grade,count]) => <span key={grade}><b data-level={heatLevel(Number(grade), scale)}>{grade}등급</b> {count}개</span>)}
    </div>}
  </section>;
}
