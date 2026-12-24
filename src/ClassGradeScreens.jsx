// 내신 성적 화면(내신 총합 순위, 과목별 순위, 반별 비교, 반 성적표)의 표와 고르기 칸.
// 값은 Grades.jsx가 계산해 넘긴다. 순위는 한 표에 한 가지 기준만 보인다.
import React, { useLayoutEffect, useRef, useState } from "react";
import { ChevronDown, Printer, Search } from "lucide-react";
import { chartTerms, latestRise, termSeries } from "./classTermChart.js";
import "./classGradeScreens.css";

const fixed = value => value == null ? "–" : Number(value).toFixed(2);

export function Seg({ label, items, value, onChange }) {
  return <div className="kg-pick">
    <em>{label}</em>
    <div className="kg-seg" role="group" aria-label={label}>{items.map(item =>
      <button key={item.value} type="button" data-kdn-bare title={item.title} aria-pressed={item.value === value} data-own={item.own || undefined}
        onClick={() => onChange(item.value)}>{item.label}</button>)}</div>
  </div>;
}

export function Chips({ label, items, value, onChange }) {
  return <div className="kg-chips" role="group" aria-label={label}>{items.map(item =>
    <button key={item.value} type="button" data-kdn-bare aria-pressed={item.value === value} onClick={() => onChange(item.value)}>{item.label}</button>)}</div>;
}

// 제목 줄. 찾기, 보기, 엑셀, 인쇄는 어느 화면이든 오른쪽 위 같은 자리에 둔다.
export function ScreenHead({ mark, title, note, search = null, views = [], view, onView, excel, onPrint, canPrint = true, help }) {
  return <header className="kg-head">
    <h3>{mark}<span>{title}</span>{note && <small>{note}</small>}</h3>
    {help}
    <div className="kg-tools no-print">
      {search && <div className="kg-find" data-wide={search.menu !== undefined || undefined}><Search size={16} aria-hidden="true" />
        <input type="search" autoComplete="off" aria-label={search.label || "학번이나 이름으로 찾기"} placeholder={search.placeholder || "학번·이름"} disabled={search.disabled} value={search.value} onChange={event => search.onChange(event.target.value)}
          onKeyDown={search.onEnter && (event => { if (event.key === "Enter" && !event.nativeEvent.isComposing) search.onEnter(); else if (event.key === "Escape") search.onChange(""); })} />{search.menu}</div>}
      {views.length > 1 && <div className="kg-seg" role="group" aria-label="보기">{views.map(([key, label]) =>
        <button key={key} type="button" data-kdn-bare aria-pressed={view === key} onClick={() => onView(key)}>{label}</button>)}</div>}
      {excel}
      <button type="button" data-kdn-bare className="kg-btn" disabled={!canPrint} onClick={onPrint}><Printer size={15} aria-hidden="true" />인쇄·PDF</button>
    </div>
  </header>;
}

// 등급은 어디서나 색 막대와 ‘1등급’ 글자로 적는다.
export function GradeBar({ value, scale = 5 }) {
  const grade = Number(value);
  if (value == null || !Number.isFinite(grade)) return <span className="kg-none">–</span>;
  return <span className="kg-grade" data-scale={scale} data-g={Math.round(grade)}><i aria-hidden="true" />{Number.isInteger(grade) ? grade : grade.toFixed(1)}등급</span>;
}

export function Rank({ value }) {
  if (value == null) return <span className="kg-none">–</span>;
  return <span className="kg-rank" data-top={value <= 3 ? value : undefined}>{value}위</span>;
}

// 표가 화면보다 넓을 때만 표 안에서 옆으로 움직인다. 아니면 머리글이 위쪽 메뉴 아래에 붙는다.
export function TableBox({ children, foot, minWidth = 0, label, className = "" }) {
  const box = useRef(null);
  const [wide, setWide] = useState(false);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el || typeof ResizeObserver === "undefined") return undefined;
    const check = () => setWide(minWidth > el.clientWidth + 1);
    const observer = new ResizeObserver(check);
    observer.observe(el);
    check();
    return () => observer.disconnect();
  }, [minWidth]);
  return <section className={`kg-card kg-tablebox ${className}`}>
    <div className="kg-scroll" ref={box} data-wide={wide || undefined} tabIndex={wide ? 0 : undefined} role={wide ? "region" : undefined} aria-label={wide ? label : undefined}
      style={{ "--min": `${minWidth}px` }}>{children}</div>
    {foot && <footer className="kg-foot">{foot}</footer>}
  </section>;
}

function SortHead({ on, onClick, children, sub, className, ...rest }) {
  return <th scope="col" aria-sort={on ? "ascending" : undefined} className={className} {...rest}>
    <button type="button" data-kdn-bare onClick={onClick}><span>{children}{on && <ChevronDown size={14} aria-hidden="true" />}</span>{sub && <small>{sub}</small>}</button>
  </th>;
}

function Name({ row, onOpen, title = "성적 리포트 열기" }) {
  return onOpen ? <button type="button" data-kdn-bare className="kg-name" title={title} onClick={event => { event.stopPropagation(); onOpen(row.sid); }}>{row.name}</button> : <b>{row.name}</b>;
}

function Trend({ values, name, onClick }) {
  const known = values.filter(value => value != null);
  const rise = latestRise(values);
  const tone = rise > 0 ? "up" : rise < 0 ? "down" : "same";
  const text = rise == null ? "–" : rise === 0 ? "유지" : `${rise > 0 ? "▲" : "▼"} ${Math.abs(rise)}`;
  const note = rise == null ? "직전 비교 자료 없음" : rise === 0 ? "순위 유지" : `${Math.abs(rise)}계단 ${rise > 0 ? "상승" : "하락"}`;
  const low = Math.min(...known), high = Math.max(...known);
  const at = (value, index) => [values.length < 2 ? 28 : 4 + index * 48 / (values.length - 1), high === low ? 11 : 4 + (value - low) / (high - low) * 14];
  const points = values.map((value, index) => value == null ? null : at(value, index));
  const line = points.map((point, index) => point ? `${points[index - 1] ? "L" : "M"}${point.join(",")}` : "").join(" ");
  return <button type="button" data-kdn-bare className="kg-trend" data-tone={tone} title={`${note} · 그래프로 보기`} aria-label={`${name} 순위 그래프 보기, ${note}`} onClick={onClick}>
    <svg width="56" height="22" viewBox="0 0 56 22" aria-hidden="true"><path d={line} />{points.map((point, index) => point && <circle key={index} cx={point[0]} cy={point[1]} r="2.3" />)}</svg>
    <span>{text}</span>
  </button>;
}

// 학기별 내신과 순위. 학생을 볼 때와 반을 볼 때(누적) 같이 쓴다.
export function TotalTable({ ranking, term, rankTitle, sort, onSort, onTerm, own = "", onOpen, onGraph, lastSid, metric, foot }) {
  const { columns, ordered, byRoom } = ranking;
  const active = columns.find(column => column.term === term) || columns[0];
  const terms = chartTerms(columns);
  const showTrend = terms.length > 1;
  const converted = !byRoom && ordered.some(row => row[metric]?.converted != null);
  const heads = column => [`${column.label} 등급`, ...(column.term === "rank" && converted ? ["9등급 환산"] : []), ...(column === active ? [] : [`${column.label} ${rankTitle}`])];
  return <TableBox label={rankTitle} minWidth={byRoom ? 620 : 700} foot={foot}>
    <table className="kg-table" aria-label={rankTitle}>
      <colgroup><col style={{ width: byRoom ? "12%" : "11%" }} /><col style={{ width: byRoom ? "15%" : "10%" }} />{!byRoom && <col style={{ width: "14%" }} />}{columns.map(column => <col key={column.term} />)}{showTrend && <col style={{ width: "15%" }} />}</colgroup>
      <thead><tr>
        <SortHead on={sort !== "sid"} onClick={() => onSort("rank")} sub={active.term === "rank" ? null : active.term} data-x={`${active.label} ${rankTitle}`}>{rankTitle}</SortHead>
        <SortHead on={sort === "sid"} onClick={() => onSort("sid")} data-x={byRoom ? "반" : "학번"}>{byRoom ? "반" : "학번"}</SortHead>
        {!byRoom && <th scope="col">이름</th>}
        {columns.map(column => <th key={column.term} scope="col" className={column === active ? "is-basis" : undefined} data-x-heads={JSON.stringify(heads(column))}>
          <button type="button" data-kdn-bare title={`${column.label} 순위로 보기`} aria-pressed={column === active} onClick={() => { onTerm(column.term); onSort("rank"); }}><span>{column.term === "rank" ? "누적 등급" : column.label}</span></button></th>)}
        {showTrend && <th scope="col" data-x-heads="[]">순위 추이</th>}
      </tr></thead>
      <tbody>{ordered.map(row => {
        const mine = own && String(row.classNumber) === String(own);
        return <tr key={row.sid} data-own={mine || undefined} data-last={row.sid === lastSid || undefined}>
          <td><Rank value={active.ranks.get(row.sid)} /></td>
          {byRoom ? <td data-x={row.name}><Name row={row} onOpen={onOpen} title="이 반의 순위 보기" />{mine && <span className="kg-mine">우리 반</span>}</td> : <td className="is-quiet">{row.sid}</td>}
          {!byRoom && <td><Name row={row} onOpen={onOpen} /></td>}
          {columns.map(column => {
            const value = column.value(row), rank = column.ranks.get(row.sid), basis = column === active;
            const nine = column.term === "rank" ? row[metric]?.converted : null;
            return <td key={column.term} className={basis ? "is-basis" : undefined} title={nine != null ? `9등급 환산 ${fixed(nine)}` : undefined}
              data-x-parts={JSON.stringify([value ?? "", ...(column.term === "rank" && converted ? [nine ?? ""] : []), ...(basis ? [] : [rank ?? ""])])}>
              {value == null ? <span className="kg-none">–</span> : <span className="kg-pair"><b>{fixed(value)}</b>{!basis && <small>{rank}위</small>}</span>}</td>;
          })}
          {showTrend && <td data-x-parts="[]"><Trend name={row.name} values={termSeries(terms, row, false)} onClick={() => onGraph(row.sid)} /></td>}
        </tr>;
      })}</tbody>
    </table>
    {!ordered.length && <p className="kg-empty" role="status">찾는 {byRoom ? "반이" : "학생이"} 없어요</p>}
  </TableBox>;
}

export function SubjectTable({ rows, rankTitle, scoreLabel = "원점수", showAchievement = true, scale, sort, onSort, own = "", onOpen, lastSid, foot, emptyText }) {
  return <TableBox label={rankTitle} minWidth={560} foot={foot}>
    <table className="kg-table" aria-label={rankTitle}>
      <colgroup><col style={{ width: "15%" }} /><col style={{ width: "14%" }} /><col style={{ width: showAchievement ? "26%" : "30%" }} /><col /><col />{showAchievement && <col style={{ width: "13%" }} />}</colgroup>
      <thead><tr>
        <SortHead on={sort !== "sid"} onClick={() => onSort("rank")} data-x={rankTitle}>{rankTitle}</SortHead>
        <SortHead on={sort === "sid"} onClick={() => onSort("sid")} data-x="학번">학번</SortHead>
        <th scope="col">이름</th><th scope="col">{scoreLabel}</th><th scope="col" className="is-basis" data-x-heads={JSON.stringify(["등급", "석차", "수강자수"])}>등급</th>{showAchievement && <th scope="col">성취도</th>}
      </tr></thead>
      <tbody>{rows.map(row => <tr key={row.sid} data-own={own && String(row.classNumber) === String(own) || undefined} data-last={row.sid === lastSid || undefined}>
        <td>{row.away ? <span className="kg-none">–</span> : <Rank value={row.rank} />}</td>
        <td className="is-quiet">{row.sid}</td>
        <td><Name row={row} onOpen={onOpen} /></td>
        {row.away ? <><td className="kg-none">미수강</td><td className="kg-none" data-x-parts='["","",""]'>–</td>{showAchievement && <td className="kg-none">–</td>}</> : <>
          <td><b>{row.score}</b></td>
          <td className="is-basis" title={row.official ? `석차 ${row.official}${row.size ? ` / ${row.size}명` : ""}` : undefined} data-x-parts={JSON.stringify([row.grade ?? "", row.official ?? "", row.size ?? ""])}><GradeBar value={row.grade} scale={scale} /></td>
          {showAchievement && <td>{row.achievement || "–"}</td>}</>}
      </tr>)}</tbody>
    </table>
    {!rows.length && <p className="kg-empty" role="status">{emptyText || "찾는 학생이 없어요"}</p>}
  </TableBox>;
}

// 과목별 순위 오른쪽: 반별 평균과 등급별 인원.
export function RoomBars({ title, items, digits = 2 }) {
  return <section className="kg-card kg-side"><h4>{title}</h4>
    <ul className="kg-bars">{items.map(item => <li key={item.no} data-own={item.own || undefined} title={`${item.n}명`}>
      <span>{item.no}반</span><u aria-hidden="true"><i style={{ width: `${item.width}%` }} /></u><b>{item.value == null ? "–" : item.value.toFixed(digits)}</b></li>)}</ul>
  </section>;
}

export function GradeCounts({ title, counts, scale }) {
  return <section className="kg-card kg-side"><h4>{title}</h4>
    <dl className="kg-counts" data-scale={scale}>{counts.map((count, index) => <div key={index} data-scale={scale} data-g={index + 1}>
      <dt>{index + 1}{scale === 5 ? "등급" : ""}</dt><dd>{count}{scale === 5 && <small>명</small>}</dd></div>)}</dl>
  </section>;
}

// 정기시험 전 과목: 과목마다 원점수와 참고 등급.
export function ExamTable({ rows, subjects, rankTitle, sort, onSort, own = "", onOpen, lastSid, foot }) {
  return <TableBox label={rankTitle} minWidth={400 + subjects.length * 112} foot={foot}>
    <table className="kg-table is-sheet" aria-label={rankTitle}>
      <colgroup><col style={{ width: 92 }} /><col style={{ width: 84 }} /><col style={{ width: 116 }} /><col style={{ width: 104 }} />{subjects.map(item => <col key={item.subject} />)}</colgroup>
      <thead><tr>
        <SortHead on={sort !== "sid"} onClick={() => onSort("rank")} data-x={rankTitle}>{rankTitle}</SortHead>
        <SortHead on={sort === "sid"} onClick={() => onSort("sid")} data-x="학번">학번</SortHead>
        <th scope="col">이름</th><th scope="col" className="is-basis">평균 등급</th>
        {subjects.map(item => <th key={item.subject} scope="col" title={`${item.maxScore}점 만점${item.pending ? " · 논술형 전" : ""}`} data-x-heads={JSON.stringify([`${item.subject} 원점수`, `${item.subject} 등급`])}>{item.subject}</th>)}
      </tr></thead>
      <tbody>{rows.map(row => <tr key={row.sid} data-own={own && String(row.classNumber) === String(own) || undefined} data-last={row.sid === lastSid || undefined}>
        <td><Rank value={row.rank} /></td><td className="is-quiet">{row.sid}</td><td><Name row={row} onOpen={onOpen} /></td>
        <td className="is-basis" title={row.taken < subjects.length ? `${row.taken}과목 응시` : undefined}><b>{fixed(row.avg)}</b></td>
        {row.cells.map((cell, index) => <td key={index} data-x-parts={JSON.stringify([cell.score ?? "", cell.grade ?? ""])}>{cell.score == null ? <span className="kg-none">–</span> :
          <span className="kg-score"><b>{Number(cell.score).toFixed(1).replace(/\.0$/, "")}</b><GradeBar value={cell.grade} /></span>}</td>)}
      </tr>)}</tbody>
    </table>
    {!rows.length && <p className="kg-empty" role="status">찾는 학생이 없어요</p>}
  </TableBox>;
}

// 반별 비교: 반이 줄, 과목이 칸. 가장 좋은 반은 꽉 찬 배지, 가장 낮은 반은 테두리 배지로 모양을 달리하고
// 숫자 아래 막대는 가운데가 학년 평균이다(오른쪽이 좋음).
export function RoomsTable({ table, basis, onBasis, own = "", onOpen, label }) {
  const { order, ranks, column } = basis;
  const gapOf = (item, value) => value == null || item.all == null ? null : Math.round((item.highIsGood ? value - item.all : item.all - value) * 100) / 100;
  const widest = Object.fromEntries([true, false].map(high => [high, Math.max(0.01, ...table.columns.filter(item => !!item.highIsGood === high)
    .flatMap(item => table.classes.map(no => Math.abs(gapOf(item, item.cells[no]) ?? 0))))]));
  const digits = item => item.highIsGood ? 1 : 2;
  const cell = (item, no) => {
    const value = item.cells[no];
    if (value == null) return <span className="kg-none">–</span>;
    const gap = gapOf(item, value);
    const mark = value === item.best ? "best" : value === item.worst ? "worst" : undefined;
    return <span className="kg-room"><b data-mark={mark}>{value.toFixed(digits(item))}</b>
      <i aria-hidden="true" data-dir={gap > 0 ? "up" : gap < 0 ? "down" : undefined} style={{ "--w": `${Math.abs(gap || 0) / widest[!!item.highIsGood] * 50}%` }} /></span>;
  };
  const note = (item, no) => {
    const value = item.cells[no], gap = gapOf(item, value);
    if (value == null) return undefined;
    return `${no}반 ${item.label} ${value.toFixed(digits(item))} · ${item.counts[no]}명 · 학년 평균${gap === 0 ? "과 같음" : `보다 ${Math.abs(gap).toFixed(digits(item))} ${gap > 0 ? "좋음" : "낮음"}`}`;
  };
  return <TableBox label={label} minWidth={210 + table.columns.length * 74} className="is-rooms" foot={<ul className="kg-keys">
    <li className="kg-room"><b data-mark="best">가장 좋은 반</b></li>
    <li className="kg-room"><b data-mark="worst">가장 낮은 반</b></li>
    <li><span className="kg-room"><i data-dir="up" style={{ "--w": "36%" }} /></span>학년 평균보다 좋음</li>
    <li><span className="kg-room"><i data-dir="down" style={{ "--w": "36%" }} /></span>학년 평균보다 낮음</li>
  </ul>}>
    <table className="kg-table is-sheet has-fixed" style={{ "--first": "76px" }} aria-label={label}>
      <colgroup><col style={{ width: 76 }} /><col style={{ width: 104 }} />{table.columns.map(item => <col key={item.id} />)}</colgroup>
      <thead><tr><th scope="col" data-x={`${column?.label || ""} 순위`}>순위<small>{column?.label}</small></th><th scope="col">반</th>
        {table.columns.map(item => <th key={item.id} scope="col" aria-sort={item === column ? "ascending" : undefined} className={item === column ? "is-basis" : undefined} data-x={item.label}>
          <button type="button" data-kdn-bare title={`${item.label} 순위로 보기`} aria-pressed={item === column} onClick={() => onBasis(item.id)}><span>{item.label}</span></button></th>)}
      </tr></thead>
      <tbody>{order.map(no => { const mine = String(own) === String(no); return <tr key={no} data-own={mine || undefined}>
        <td><Rank value={ranks.get(no)} /></td>
        <td data-x={`${no}반`}><Name row={{ sid: no, name: `${no}반` }} onOpen={onOpen} title="이 반의 순위 보기" />{mine && <span className="kg-mine">우리 반</span>}</td>
        {table.columns.map(item => <td key={item.id} className={item === column ? "is-basis" : undefined} title={note(item, no)} data-x={item.cells[no] ?? ""}>{cell(item, no)}</td>)}
      </tr>; })}
      <tr className="is-all"><td data-x="" /><td>학년 평균</td>{table.columns.map(item => <td key={item.id} className={item === column ? "is-basis" : undefined}>{item.all == null ? "–" : item.all.toFixed(digits(item))}</td>)}</tr></tbody>
    </table>
  </TableBox>;
}

// 반 성적표: 학기 내신과 누적 내신을 이름 바로 옆에 둔다.
export function SheetTable({ rows, subjects, mode, scale, onOpen, lastSid, foot, label }) {
  const [picked, setPicked] = useState(lastSid ?? null);
  return <TableBox label={label} minWidth={314 + subjects.length * 64} foot={foot}>
    <table className="kg-table is-sheet has-fixed" aria-label={label}>
      <colgroup><col style={{ width: 70 }} /><col style={{ width: 104 }} /><col style={{ width: 70 }} /><col style={{ width: 70 }} />{subjects.map(name => <col key={name} />)}</colgroup>
      <thead><tr><th scope="col">학번</th><th scope="col">이름</th><th scope="col" className="is-basis">학기 내신</th><th scope="col" className="is-basis">누적 내신</th>
        {subjects.map(name => <th key={name} scope="col">{name}</th>)}</tr></thead>
      <tbody>{rows.map(row => <tr key={row.sid} data-last={picked === row.sid || undefined} onClick={() => setPicked(picked === row.sid ? null : row.sid)}>
        <td className="is-quiet">{row.sid}</td><td><Name row={row} onOpen={onOpen} /></td>
        <td className="is-basis"><b>{fixed(row.term)}</b></td><td className="is-basis"><b>{fixed(row.total)}</b></td>
        {row.cells.map((value, index) => <td key={index} data-x={value ?? ""}>{value == null ? <span className="kg-none">–</span> : mode === "석차등급" ? <GradeBar value={value} scale={scale} /> : value}</td>)}
      </tr>)}</tbody>
    </table>
    {!rows.length && <p className="kg-empty" role="status">찾는 학생이 없어요</p>}
  </TableBox>;
}

// 요약에서 쓰는 표. 등급 인원은 한 줄 막대로 그린다.
export function DistBar({ counts, scale }) {
  const total = counts.reduce((sum, count) => sum + count, 0);
  if (!total) return <span className="kg-none">–</span>;
  return <span className="kg-dist">{counts.map((count, index) => count > 0 && <i key={index} data-scale={scale} data-g={index + 1} title={`${index + 1}등급 ${count}명`} style={{ flexGrow: count }}>{count / total >= 0.06 ? count : ""}</i>)}</span>;
}

export function StatTable({ label, heads, rows, own = "", onOpen, widths = [], minWidth = 640 }) {
  return <TableBox label={label} minWidth={minWidth}>
    <table className="kg-table" aria-label={label}>
      <colgroup>{heads.map((head, index) => <col key={head.label || head} style={widths[index] ? { width: widths[index] } : undefined} />)}</colgroup>
      <thead><tr>{heads.map(head => { const item = typeof head === "string" ? { label: head } : head; return <th key={item.label} scope="col" className={item.basis ? "is-basis" : undefined} data-x-heads={item.parts ? JSON.stringify(item.parts) : undefined}>{item.label}</th>; })}</tr></thead>
      <tbody>{rows.map(row => { const mine = own && row.id === String(own); return <tr key={row.id} data-own={mine || undefined} className={row.all ? "is-all" : undefined}>{row.cells.map((value, index) => {
        const head = heads[index], basis = head.basis ? "is-basis" : undefined;
        if (value && typeof value === "object" && value.counts) return <td key={index} data-x-parts={JSON.stringify(value.counts)}><DistBar {...value} /></td>;
        if (head.name) return <td key={index} data-x={value}>{onOpen && !row.all ? <Name row={{ sid: row.id, name: value }} onOpen={onOpen} title={head.title} /> : <b>{value}</b>}{mine && <span className="kg-mine">우리 반</span>}</td>;
        if (head.rank) return <td key={index}><Rank value={value} /></td>;
        if (head.change) return <td key={index} data-x={value == null ? "" : value}><Change value={value} digits={head.digits} /></td>;
        return <td key={index} className={basis}>{basis ? <b>{value ?? "–"}</b> : value ?? "–"}</td>;
      })}</tr>; })}</tbody>
    </table>
  </TableBox>;
}

export function Change({ value, digits = 2 }) {
  if (value == null) return <span className="kg-none">–</span>;
  const tone = !Number(Math.abs(value).toFixed(digits)) ? "same" : value > 0 ? "up" : "down";
  return <span className="kg-change" data-tone={tone}>{tone === "same" ? "같음" : `${tone === "up" ? "▲" : "▼"} ${Math.abs(value).toFixed(digits)}`}</span>;
}

// 등급 변화: 누적, 9등급 환산, 학기마다 앞 학기와의 차이.
export function ChangeTable({ rows, terms, converted, onOpen, foot }) {
  return <TableBox label="학기별 등급 변화" minWidth={520 + terms.length * 96} foot={foot}>
    <table className="kg-table" aria-label="학기별 등급 변화">
      <thead><tr><th scope="col">학번</th><th scope="col">이름</th><th scope="col" className="is-basis">누적 등급</th>{converted && <th scope="col">9등급 환산</th>}<th scope="col" data-x="직전 대비 변화량(+ 상승)">직전 대비</th>
        {terms.map(term => <th key={term.key} scope="col" data-x-heads={JSON.stringify([term.label, `${term.label} 변화량(+ 상승)`])}>{term.label}</th>)}</tr></thead>
      <tbody>{rows.map(row => <tr key={row.sid}><td className="is-quiet">{row.sid}</td><td><Name row={row} onOpen={onOpen} /></td>
        <td className="is-basis"><b>{fixed(row.total)}</b></td>{converted && <td>{fixed(row.nine)}</td>}<td data-x={row.change ?? ""}><Change value={row.change} /></td>
        {row.cells.map((cell, index) => <td key={index} data-x-parts={JSON.stringify([cell.value ?? "", cell.change ?? ""])}>{cell.value == null ? <span className="kg-none">–</span> :
          <span className="kg-pair"><b>{fixed(cell.value)}</b>{cell.change != null && <Change value={cell.change} />}</span>}</td>)}
      </tr>)}</tbody>
    </table>
  </TableBox>;
}

// 학생별 비교 표: 고른 교과의 순위와 누적, 교과 조합별 누적, 학기별 등급.
export function CompareTable({ items, metrics, metric, terms, converted }) {
  return <TableBox label="학생별 비교" minWidth={430 + (metrics.length + terms.length + (converted ? 1 : 0)) * 82}>
    <table className="kg-table" aria-label="학생별 비교">
      <colgroup><col style={{ width: 84 }} /><col style={{ width: 82 }} /><col style={{ width: 156 }} />{[...metrics, ...(converted ? [0] : []), ...terms].map((_, index) => <col key={index} />)}</colgroup>
      <thead><tr><th scope="col">순위</th><th scope="col">학번</th><th scope="col">이름</th>
        {metrics.map(([key, label]) => <th key={key} scope="col" className={key === metric ? "is-basis" : undefined} data-x={`${label} 누적`}>{label}<small>누적</small></th>)}
        {converted && <th scope="col">9등급 환산</th>}{terms.map(term => <th key={term} scope="col">{term}</th>)}</tr></thead>
      <tbody>{items.map(item => <tr key={item.sid}><td><Rank value={item.rank} /></td><td className="is-quiet">{item.sid}</td><td data-x={item.name}><span className="kg-person"><i data-tone={item.tone} aria-hidden="true" /><b>{item.name}</b></span></td>
        {item.metrics.map((value, index) => <td key={index} className={metrics[index][0] === metric ? "is-basis" : undefined}>{metrics[index][0] === metric ? <b>{fixed(value)}</b> : fixed(value)}</td>)}
        {converted && <td>{fixed(item.nine)}</td>}{item.terms.map((value, index) => <td key={index}>{fixed(value)}</td>)}</tr>)}</tbody>
    </table>
  </TableBox>;
}
