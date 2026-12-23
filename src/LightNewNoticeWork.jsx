import React, { useRef, useState } from "react";
import "./publishedNotices.css";
import "./noticeCenter.css";
import { schoolNoticeKind } from "./noticeOrder.js";
import { Bell, CalendarDays, ChevronLeft, ChevronRight, Eye, Megaphone, Paperclip, Pencil, Search, Trash2, X } from "lucide-react";

const pad = n => String(n).padStart(2, "0");
const iso = date => [String(date.getFullYear()).padStart(4, "0"), pad(date.getMonth() + 1), pad(date.getDate())].join("-");
const noticeKey = item => JSON.stringify([item.scopeKey, item.targetKey, item.notice.id || item.notice.updatedAt]);
function noticeTime(source, compact = false) {
  if (!source) return "";
  const d = new Date(source);
  if (!Number.isFinite(d.getTime())) return "";
  const day = pad(d.getMonth() + 1) + "." + pad(d.getDate());
  return compact ? day : d.getFullYear() + "." + day + "  " + pad(d.getHours()) + ":" + pad(d.getMinutes());
}
function scopeName(key) {
  const [grade, semester] = String(key).split("-");
  return [grade && grade + "학년", semester === "sem2" ? "2학기" : semester === "sem1" ? "1학기" : ""].filter(Boolean).join(" ");
}

// Only authored entries arrive here. Student device read markers do not represent delivery receipts.
export function PublishedNotices({ items, onDelete, renderAttachments, onCreate }) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const [choice, setChoice] = useState("");
  const detailRef = useRef(null);
  const types = Array.from(new Set(items.map(item => item.notice.category || "공지")));
  const type = types.includes(category) ? category : "";
  const search = query.trim().toLocaleLowerCase();
  const matches = items.filter(({ notice, targetLabel, scopeKey }) =>
    (!type || type === (notice.category || "공지")) && (!search ||
      [notice.title, notice.text, targetLabel, scopeName(scopeKey), notice.category, notice.dueDate]
        .some(value => String(value || "").toLocaleLowerCase().includes(search))));
  const selected = matches.find(item => noticeKey(item) === choice) || matches[0];
  const current = selected?.notice;
  const grade = String(selected?.scopeKey || "").split("-")[0] + "학년 ";
  const recipient = selected?.targetLabel?.startsWith(grade) ? selected.targetLabel.slice(grade.length) : selected?.targetLabel;
  const today = iso(new Date());
  const withDue = items.filter(({ notice }) => notice.dueDate);
  const open = withDue.filter(({ notice }) => notice.dueDate >= today).length;
  const select = item => {
    setChoice(noticeKey(item));
    if (window.matchMedia("(max-width: 760px)").matches) {
      requestAnimationFrame(() => {
        detailRef.current?.focus({ preventScroll: true });
        detailRef.current?.scrollIntoView({ block: "start" });
      });
    }
  };
  return <section className="ln-published" aria-label="내가 올린 모든 공지">
    <header>
      <h2>내가 올린 공지 <small>{items.length}건</small></h2>
      <span>마감 남음 <b>{open}건</b></span>
      <span>마감 지남 <b>{withDue.length - open}건</b></span>
      {!!withDue.length && <progress value={open} max={withDue.length} aria-label="마감이 있는 공지 중 진행 중인 공지"/>}
      <span>첨부·링크 <b>{items.filter(({ notice }) => notice.attachments?.length).length}건</b></span>
      <button type="button" data-kdn-bare onClick={onCreate}><Pencil size={15}/> 새 공지 작성</button>
    </header>
    <div className="ln-posts">
      <aside>
        <div className="ln-post-search">
          <label><Search size={15}/><input type="search" value={query} aria-label="내 공지 검색" placeholder="제목·내용·대상 검색" onChange={e => setQuery(e.target.value)}/></label>
          <select value={type} aria-label="공지 유형" onChange={e => setCategory(e.target.value)}>
            <option value="">전체 유형</option>
            {types.map(t => <option key={t}>{t}</option>)}
          </select>
        </div>
        <div className="ln-post-list">
          {matches.map(item => {
            const n = item.notice;
            return <button key={noticeKey(item)} data-kdn-bare type="button" aria-pressed={item === selected} onClick={() => select(item)}>
              <span><em data-kind={n.category}>{n.category || "공지"}</em>{item.targetLabel}
                {n.dueDate === today ? <strong className="ln-post-urgent">오늘 마감</strong> : <time>{noticeTime(n.updatedAt, true)}</time>}</span>
              <b>{n.title || n.text || "제목 없음"}{!!n.attachments?.length && <Paperclip size={14} aria-label="첨부 있음"/>}</b>
            </button>;
          })}
        </div>
        <footer aria-live="polite">{matches.length}건 표시 · 전체 {items.length}건</footer>
      </aside>
      <article ref={detailRef} tabIndex={-1} aria-label="선택한 공지">
        {current ? <>
          <header><em data-kind={current.category}>{current.category || "공지"}</em>
            <time>{noticeTime(current.updatedAt)}</time>
            <button type="button" data-kdn-bare onClick={() => onDelete(selected)} aria-label="선택한 공지 삭제"><Trash2 size={15}/> 삭제</button>
          </header>
          <h3>{current.title || current.category || "공지사항"}</h3>
          <div className="ln-post-target">{scopeName(selected.scopeKey)} · {recipient}</div>
          {current.dueDate && <footer data-done={current.dueDate < today} data-today={current.dueDate === today}>
            <CalendarDays size={16}/> 마감 {current.dueDate} {Number.isFinite(Date.parse(current.dueDate)) && `(${weekdays[new Date(current.dueDate + "T12:00:00").getDay()]})`} <b>{current.dueDate < today ? "마감됨" : current.dueDate === today ? "오늘 마감" : "진행 중"}</b>
          </footer>}
          {current.text && <p>{current.text}</p>}
          {!!current.attachments?.length && <div className="ln-post-files" key={noticeKey(selected)}>
            <strong>첨부·링크 {current.attachments.length}건</strong>{renderAttachments(current.attachments)}
          </div>}
        </> : <p className="ln-post-empty">{items.length ? "검색 조건에 맞는 공지가 없습니다." : "아직 작성한 공지가 없습니다."}</p>}
      </article>
    </div>
  </section>;
}

// Static copy of the dialog layout. No modal, no dismissal and no read state.
export function PopupDraftPreview({ audience, title, body }) {
  const kind = schoolNoticeKind({ title, body });
  const target = audience === "staff" ? "교직원" : audience === "student" ? "학생" : "전체 이용자";
  return <aside className="ln-popup-preview no-print" aria-label="팝업 공지 미리보기">
    <h3><Eye size={16}/>{target} 화면 미리보기</h3>
    <div className="kd-inbox is-preview">
      <div className="ki-window">
        <div className="ki-head" aria-hidden="true"><Bell size={19}/><b>안내 모아보기</b><span>1건</span><X size={20}/></div>
        <div className="ki-panel" data-type={kind}>
          <div className="ki-title">
            <i className="ki-mark" aria-hidden="true"><Megaphone size={24}/></i>
            <h3>{title.trim() || "공지 제목"}</h3>
            <p className="ki-tags"><span>{kind === "urgent" ? "긴급 공지" : "학교 공지"}</span><span>{new Date().toLocaleDateString("ko-KR", { year:"numeric", month:"long", day:"numeric" })}</span></p>
          </div>
          <div className="ki-body"><p className="ki-letter">{body.trim() || "입력한 안내 내용이 여기에 표시됩니다."}</p>
            <div className="ki-actions" aria-hidden="true"><b>이 공지 다시 보지 않기</b></div></div>
        </div>
        <div className="ki-foot" aria-hidden="true"><span className="ki-hint">닫은 뒤 내 계정에서 다시 볼 수 있어요.</span><b className="ki-main">닫기</b></div>
      </div>
    </div>
  </aside>;
}

export function StaffReadProgress({ item, staff, audience }) {
  const read = new Set(item.readBy || []);
  const targets = new Set(staff.filter(person => person.id && audience(item, person))
    .map(person => person.accountType + ":" + person.id));
  const seen = [...targets].filter(token => read.has(token)).length;
  return <div className="ln-staff-read">
    {targets.size ? <>
      <span>현재 수신 대상 기준</span>
      <progress value={seen} max={targets.size} aria-label="교직원 공지 읽음"/>
      <b>읽음 {seen} / {targets.size}명</b>
    </> : <span>현재 수신 대상 없음</span>}
    {read.size > seen && <small>전체 읽음 기록 {read.size}건</small>}
  </div>;
}

// The drag payload is a marker only. The source stays inside this mounted board.
export function FeedbackColumns({ rows, statuses, filter, enabled, onMove, children }) {
  const source = useRef(null);
  const [dragId, setDragId] = useState(null);
  const [target, setTarget] = useState("");
  const movable = enabled && filter === "전체";
  const finish = () => { source.current = null; setDragId(null); setTarget(""); };
  const canDrop = status => movable && source.current && statuses.includes(status)
    && rows.some(row => row.id === source.current.id && (row.status || "접수") !== status);
  const dragOver = (e, status) => {
    if (!canDrop(status)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    setTarget(status);
  };
  const drop = (e, status) => {
    if (!canDrop(status)) return;
    e.preventDefault();
    const id = source.current.id;
    finish();
    onMove(id, status);
  };
  if (!enabled) return <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>{rows.map(children)}</div>;
  const groups = new Map((filter === "전체" ? statuses : [filter]).map(status => [status, []]));
  for (const row of rows) {
    const key = row.status || "접수";
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row);
  }
  return <section className="ln-feedback-columns" aria-label="상태별 건의와 버그">
    {[...groups].map(([status, items]) => <section key={status} data-status={status} data-over={target === status}
      onDragOver={e => dragOver(e, status)}
      onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget)) setTarget(""); }}
      onDrop={e => drop(e, status)}>
      <h3><i aria-hidden="true"/>{status} <small>{items.length}건</small></h3>
      {items.length ? items.map(item => <div key={item.id} className="ln-feedback-item"
        draggable={movable && !!item.id} data-dragging={dragId != null && dragId === item.id}
        onDragStart={e => {
          if (!movable || !item.id || e.target !== e.currentTarget) return;
          e.dataTransfer.effectAllowed = "move";
          e.dataTransfer.setData("application/x-kd-feedback", "move");
          source.current = item;
          setDragId(item.id);
        }} onDragEnd={finish}>{children(item)}</div>) : <p>해당 항목이 없습니다.</p>}
    </section>)}
  </section>;
}

const weekdays = ["일","월","화","수","목","금","토"];
const monthDate = value => Number(value.slice(5, 7)) + "." + pad(Number(value.slice(8, 10)));
function rangeText({ date, endDate }) {
  if (!endDate || endDate <= date) return monthDate(date);
  return monthDate(date) + "–" + (endDate.startsWith(date.slice(0, 7)) ? endDate.slice(8, 10) : monthDate(endDate));
}
export function AcademicMonth({ events, sem1Start, sem2Start, focusEvent, onAdd, onImport, saving }) {
  const now = new Date();
  const today = iso(now);
  const [month, setMonth] = useState(() => new Date(now.getFullYear(), now.getMonth(), 1));
  const year = month.getFullYear(), number = month.getMonth();
  const first = iso(month), last = iso(new Date(year, number + 1, 0));
  const length = new Date(year, number + 1, 0).getDate();
  const starts = [sem1Start, sem2Start].map((date, index) => ({ date, label: (index + 1) + "학기 개학일", index: -1 }));
  const dated = events.map((event, index) => ({ ...event, index, label: String(event.label || "").trim() })).filter(event => event.date && event.label);
  const items = dated.concat(starts.filter(s => s.date && !dated.some(e => e.date === s.date && e.label.includes("개학"))))
    .filter(e => e.date <= last && (e.endDate > e.date ? e.endDate : e.date) >= first)
    .sort((a, b) => a.date.localeCompare(b.date));
  const weeks = Math.ceil((month.getDay() + length) / 7);
  const move = offset => setMonth(new Date(year, number + offset, 1));
  return <section className="ln-academic-month no-print" aria-label="월별 학사일정 미리보기">
    <div className="kd-month-actions">
      <strong aria-live="polite">{number + 1}월 일정 {items.length}건</strong>
      <button data-kdn-bare type="button" disabled={saving} onClick={onAdd}>+ 일정 추가</button>
      <button data-kdn-bare type="button" onClick={onImport}>파일 불러오기</button>
    </div>
    <div>
      <header>
        <h3 aria-live="polite">{year}년 {number + 1}월</h3>
        <button type="button" data-kdn-bare aria-label="이전 달" onClick={() => move(-1)}><ChevronLeft size={17}/></button>
        <button type="button" data-kdn-bare onClick={() => setMonth(new Date(now.getFullYear(), now.getMonth(), 1))}>오늘</button>
        <button type="button" data-kdn-bare aria-label="다음 달" onClick={() => move(1)}><ChevronRight size={17}/></button>
      </header>
      <table aria-label={year + "년 " + (number + 1) + "월 학사일정"}>
        <thead><tr>{weekdays.map(d => <th key={d} scope="col">{d}</th>)}</tr></thead>
        <tbody>{Array.from({ length: weeks }, (_, w) => <tr key={w}>
          {weekdays.map((day, d) => {
            const value = w * 7 + d + 1 - month.getDay();
            if (value < 1 || value > length) return <td key={day} className="ln-blank"/>;
            const date = iso(new Date(year, number, value));
            const onDay = items.filter(e => e.date === date || (e.date < date && e.endDate >= date));
            return <td key={day} aria-current={date === today ? "date" : undefined} title={onDay.map(e => e.label).join(" · ")}>
              <b>{value}</b>
              {!!onDay.length && <span className="ln-day-label">
                <span>{onDay[0].label}</span>{onDay.length > 1 && <strong>+{onDay.length - 1}</strong>}
                <small>{onDay.length}건</small>
              </span>}
            </td>;
          })}
        </tr>)}</tbody>
      </table>
    </div>
    <aside>
      <header><h3>주요 일정</h3></header>
      {!items.length && <p>등록된 일정 없음</p>}
      <div className="ln-month-events">{items.map(event => {
        const active = event.date === today || (event.date < today && event.endDate >= today);
        const content = <><time>{rangeText(event)}</time><b>{event.label}</b>{event.index >= 0 && <Pencil size={14} aria-hidden="true"/>}</>;
        return event.index < 0 ? <div key={event.label}>{content}</div> :
          <button key={event.index} type="button" data-kdn-bare onClick={() => focusEvent(event.index)} data-today={active} aria-label={event.label + " 일정 편집"}>{content}</button>;
      })}</div>
      {items.some(e=>e.index >= 0) && <small>일정을 선택해 편집</small>}
    </aside>
  </section>;
}
