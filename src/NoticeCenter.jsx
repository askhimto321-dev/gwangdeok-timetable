import React, { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowUp, Bell, CalendarClock, ChevronLeft, ChevronRight, ClipboardCheck, GraduationCap, Megaphone, NotebookPen, ShieldAlert, TriangleAlert, Users, X } from "lucide-react";
import { sortNotices } from "./noticeOrder.js";
import "./noticeCenter.css";

const categories = {
  school: ["학교 공지", Megaphone],
  urgent: ["긴급 공지", TriangleAlert],
  grade: ["성적 확인", ClipboardCheck],
  prevention: ["예방지도", ShieldAlert],
  placement: ["반편성", Users],
  planner: ["마감 일정", CalendarClock],
  mock: ["모의고사", GraduationCap],
  updates: ["업데이트", NotebookPen],
};

const NoticeContext = createContext(null);
export function useCloseNotices() {
  return useContext(NoticeContext).close;
}

// 기존 권한 및 표시 기한을 각 업무에서 판별한다. 목록에 제목과 요약만 등록하고 선택된 본문만 그린다.
export function NoticeItem({ kind, id = kind, order = 0, title, detail = "", listDetail = detail, children }) {
  const { register, activeId, target } = useContext(NoticeContext);
  useLayoutEffect(() => register({ id, order, kind, title, detail, listDetail }), [register, id, order, kind, title, detail, listDetail]);
  return target && activeId === id ? createPortal(children, target) : null;
}

// 본문이 길어도 늘 보이도록 창 아래 단추 줄에 놓는 단추.
export function NoticeFoot({ children }) {
  const { foot } = useContext(NoticeContext);
  return foot ? createPortal(children, foot) : null;
}

export function NoticeCenter({ children, classic }) {
  const [entries, setEntries] = useState([]);
  const [selected, setSelected] = useState("");
  const [closed, setClosed] = useState(false);
  const [requested, setRequested] = useState(false);
  const [target, setTarget] = useState(null);
  const [foot, setFoot] = useState(null);
  const [scrolled, setScrolled] = useState(false);
  const dialog = useRef(null);
  const list = useRef(null);
  const body = useRef(null);
  const closeButton = useRef(null);
  const hadEntries = useRef(false);
  const register = useCallback(entry => {
    setEntries(prev => sortNotices([...prev.filter(v => v.id !== entry.id), entry]));
    return () => setEntries(prev => prev.filter(v => v !== entry));
  }, []);
  const close = useCallback(() => {
    // 닫기·바깥 클릭·Esc는 확인 상태와 무관하다. 늦게 도착하는 항목도 새 창을 띄우지 않는다.
    setClosed(true);
    setRequested(false);
  }, []);
  useEffect(() => {
    const open = () => { setRequested(true); setClosed(false); };
    window.addEventListener("kd:notices", open);
    return () => window.removeEventListener("kd:notices", open);
  }, []);
  useLayoutEffect(() => {
    if (hadEntries.current && !entries.length) close();
    hadEntries.current = !!entries.length;
  }, [entries.length, close]);
  const current = entries.find(entry => entry.id === selected) || entries[0];
  const index = entries.indexOf(current);
  const show = !closed && (!!current || requested);
  const many = entries.length > 1;
  const pick = entry => {
    if (!entry) return;
    setSelected(entry.id);
  };
  const moveInList = e => {
    if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    const count = entries.length;
    let next;
    switch (e.key) {
      case "ArrowUp": next = (index + count - 1) % count; break;
      case "ArrowDown": next = (index + 1) % count; break;
      case "Home": next = 0; break;
      case "End": next = count - 1; break;
      default: return;
    }
    e.preventDefault();
    e.stopPropagation();
    pick(entries[next]);
    e.currentTarget.children[next].focus({ preventScroll: true });
  };
  const backToTop = () => {
    body.current.scrollTop = 0;
    body.current.focus({preventScroll:true});
  };
  useLayoutEffect(() => {
    if (!show) return;
    const node = dialog.current;
    node.showModal();
    closeButton.current?.focus({ preventScroll: true });
    return () => node.close();
  }, [show]);
  useLayoutEffect(() => {
    setScrolled(false);
    if (!show || !current) return;
    // 뒤늦게 받은 안내가 늘어나도 사용자가 읽던 항목을 바꾸지 않는다.
    setSelected(current.id);
    if (body.current) body.current.scrollTop = 0;
    const chosen = list.current?.querySelector('[aria-selected="true"]');
    if (chosen && list.current.scrollHeight > list.current.clientHeight) {
      chosen.scrollIntoView({block:"nearest", inline:"nearest"});
    }
    if (dialog.current && !dialog.current.contains(document.activeElement)) closeButton.current?.focus();
  }, [show, current?.id]);
  const [category, Icon] = current ? categories[current.kind] : ["", Bell];
  return <NoticeContext.Provider value={{ register, close, activeId: show ? current?.id : null, target, foot }}>
    {children}
    {show && <dialog ref={dialog} className="kd-inbox no-print" role="dialog" aria-modal="true" aria-label="안내 모아보기"
      onClick={e => { if (e.target === e.currentTarget) close(); }}
      onKeyDown={e => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(); } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { close(); } }}
      onCancel={e => { e.preventDefault(); close(); }}>
      <div className="ki-window">
        <header className="ki-head">
          <Bell size={19} aria-hidden="true"/><h2>안내 모아보기</h2>
          <span>{entries.length}건</span>
          <button type="button" data-kdn-bare aria-label="닫기" title="닫기 (Esc)" onClick={close} ref={closeButton}><X size={21}/></button>
        </header>
        <div className="ki-layout" data-many={many}>
          {many && <div ref={list} className="ki-list" role="tablist" aria-label="안내 목록" aria-orientation="vertical" onKeyDown={moveInList}>
            {entries.map(entry => {
              const [name, Mark] = categories[entry.kind];
              return <button key={entry.id} type="button" data-kdn-bare role="tab" aria-selected={current === entry}
                tabIndex={current === entry ? 0 : -1} aria-controls="ki-panel" title={entry.title}
                onClick={() => pick(entry)} data-type={entry.kind}>
                <i className="ki-mark" aria-hidden="true"><Mark size={18}/></i>
                <b>{entry.title}</b>
                <span><em>{name}</em>{entry.listDetail && <small>{entry.listDetail}</small>}</span>
              </button>;
            })}
          </div>}
          {many && <label className="ki-select">안내 선택
            <select value={current.id} onChange={e => setSelected(e.target.value)}>{entries.map(entry =>
              <option value={entry.id} key={entry.id}>{categories[entry.kind][0]} · {entry.title}</option>)}</select>
          </label>}
          <div className="ki-panel" data-type={current?.kind}>
            <div className="ki-title" aria-live="polite" aria-atomic="true">
              <i className="ki-mark" aria-hidden="true"><Icon size={24}/></i>
              <h3 id="ki-title">{current?.title || "새 안내가 없습니다."}</h3>
              {current && <p className="ki-tags"><span>{category}</span>
                {String(current.detail || "").split(" · ").filter(Boolean).map(text => <span key={text}>{text}</span>)}</p>}
            </div>
            <div id="ki-panel" className="ki-body" data-topic={current?.kind} tabIndex={0} ref={body}
              role={many ? "tabpanel" : "article"} aria-labelledby="ki-title"
              onScroll={e => setScrolled(e.currentTarget.scrollTop > Math.min(260, e.currentTarget.clientHeight / 2))}>
              <div className="ki-message" ref={setTarget}/>
            </div>
          </div>
        </div>
        <footer className="ki-foot">
          {many && <div className="ki-step">
            <button data-kdn-bare type="button" aria-label="이전 안내" title={entries[index-1]?.title} aria-disabled={index === 0} onClick={() => pick(entries[index-1])}><ChevronLeft size={17}/><span>이전</span></button>
            <span><b>{index+1}</b> / {entries.length}</span>
            <button data-kdn-bare type="button" aria-label="다음 안내" title={entries[index+1]?.title} aria-disabled={index === entries.length-1} onClick={() => pick(entries[index+1])}><span>다음</span><ChevronRight size={17}/></button>
          </div>}
          {scrolled ? <button type="button" data-kdn-bare className="ki-top" onClick={backToTop}><ArrowUp size={16} aria-hidden="true"/>맨 위로</button>
            : <span className="ki-hint">{classic ? "상단의 종 아이콘으로 다시 볼 수 있어요." : "닫은 뒤 내 계정에서 다시 볼 수 있어요."}</span>}
          <div className="ki-foot-more" ref={setFoot}/>
          <button className="ki-main" type="button" data-kdn-bare onClick={close}>{many ? "모두 닫기" : "닫기"}</button>
        </footer>
      </div>
    </dialog>}
  </NoticeContext.Provider>;
}
