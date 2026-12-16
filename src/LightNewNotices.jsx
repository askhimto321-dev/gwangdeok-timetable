import React, { useId, useLayoutEffect, useRef, useState } from "react";
import { BellRing, Check, CheckCheck, ChevronDown, Megaphone, NotebookPen, X } from "lucide-react";

function NoticeSheet({ label, title, subtitle, kind, children, footer, close }) {
  const ref = useRef(null);
  const id = useId();
  const Icon = kind === "update" ? NotebookPen : kind === "personal" ? BellRing : Megaphone;
  useLayoutEffect(() => {
    const dialog = ref.current;
    // 네이티브 대화상자가 배경 클릭과 키보드 초점 이동을 막고 닫힐 때 초점을 돌려줍니다.
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return <dialog role="dialog" className="ln-sheet no-print" data-kind={kind} ref={ref} aria-label={label} aria-modal="true"
    onCancel={e => { e.preventDefault(); close(); }}
    onClick={e => { if (e.target === e.currentTarget) close(); }}>
    <div className="ln-dialog">
      <header>
        <div className="ln-kicker"><Icon size={17}/>{label}</div>
        <button type="button" data-kdn-bare className="ln-close" aria-label="닫기" onClick={close}><X size={20}/></button>
        <h2 id={id}>{title}</h2>
        {subtitle && <p>{subtitle}</p>}
      </header>
      <div className="ln-message" tabIndex={0} role="region" aria-labelledby={id}>{children}</div>
      <footer>{footer}</footer>
    </div>
  </dialog>;
}

export function SchoolNotice({ item, count, close, never }) {
  const stamp = new Date(item.createdAt);
  const date = item.createdAt && Number.isFinite(stamp.getTime()) ? stamp.toLocaleDateString("ko-KR", {year:"numeric", month:"long", day:"numeric"}) : "";
  return <NoticeSheet kind="school" label="학교 공지" title={item.title || "공지사항"}
    subtitle={[date, count > 1 && `다음 공지 ${count-1}건`].filter(Boolean).join("  ·  ")} close={close}
    footer={<><button type="button" data-kdn-bare className="ln-quiet" onClick={never}>다시 보지 않음</button>
      <button type="button" data-kdn-bare className="ln-primary" onClick={close}>{count > 1 ? "다음 공지" : "확인"}</button></>}>
    <p className="ln-letter">{item.body || "내용 없음"}</p>
  </NoticeSheet>;
}

export function Updates({ groups, days, count, close }) {
  const [area, setArea] = useState("");
  const visible = groups.filter(group => !area || area === group.area);
  return <NoticeSheet kind="update" label="업데이트 안내" title="새로 바뀐 점"
    subtitle={`${days.join(" · ")}   /   전체 ${count}건`} close={close}
    footer={<><span>제목을 누르면 세부 내용이 열려요.</span>
      <button type="button" data-kdn-bare className="ln-primary" onClick={close}><Check size={17}/>확인했어요</button></>}>
    {groups.length > 1 && <label className="ln-filter">업무별 보기
      <select value={area} onChange={e => {setArea(e.target.value); e.currentTarget.closest(".ln-message").scrollTop=0;}}>
        <option value="">전체 업무</option>
        {groups.map(g => <option key={g.area} value={g.area}>{g.area} ({g.notes.length})</option>)}
      </select></label>}
    {visible.map(group => <section key={group.area} className="ln-release">
      <h3>{group.area}<small>{group.notes.length}건</small></h3>
      {group.notes.map(note => <details key={note.id}><summary>{note.short}<ChevronDown size={17}/></summary>
        <ul>{note.items.map((item,i) => <li key={i}>{item.text}</li>)}</ul>
      </details>)}
    </section>)}
  </NoticeSheet>;
}

function AlertBody({item, preview}) {
  const [open, setOpen] = useState(false);
  const full = String(item?.text || item?.body || "").trim();
  const short = preview(item);
  if (full.length <= short.length) return <p>{short}</p>;
  return <><p>{open ? full : short + "…"}</p>
    <button type="button" data-kdn-bare className="ln-quiet" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? "접기" : "전문 보기"}</button></>;
}

export function PersonalAlerts({ alerts, markOne, markAll, preview }) {
  const [open,setOpen] = useState(false);
  const unread = alerts.filter(a => a.unread).length;
  useLayoutEffect(() => {
    if (open && document.activeElement === document.body) {
      document.querySelector('.ln-sheet[open][data-kind="personal"] .ln-message')?.focus({preventScroll:true});
    }
  }, [open, unread]);
  return <>
    <button type="button" data-kdn-bare className="ln-alert-btn" aria-label={`개인 알림 ${alerts.length}건`}
      aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(true)} title="개인 알림">
      <BellRing size={17}/><b>{alerts.length > 99 ? '99+' : alerts.length}</b>
    </button>
    {open && <NoticeSheet kind="personal" label="개인 알림" title="공지와 마감 일정" close={() => setOpen(false)}
      subtitle={`전체 ${alerts.length}건   ·   안 읽은 공지 ${unread}건`}
      footer={<>{markAll && unread > 0 && <button type="button" data-kdn-bare className="ln-quiet" onClick={markAll}><CheckCheck size={16}/>관리자 공지 모두 읽음</button>}
        <button type="button" data-kdn-bare className="ln-primary" onClick={() => setOpen(false)}>확인</button></>}>
      {alerts.map(({item, source, kind, due, unread: fresh}, index) => <article className="ln-alert" key={`${item.id}-${index}`}>
        <div><b>{source || (kind === "own" ? "내 공지" : "관리자")}</b>{fresh && <span>안 읽음</span>}{due && <em>{due.label}</em>}</div>
        <h3>{item.title || item.category || "공지사항"}</h3>
        <AlertBody item={item} preview={preview}/>
        {fresh && kind !== "own" && <button type="button" data-kdn-bare className="ln-quiet" onClick={() => markOne(item.id)}><Check size={15}/>읽음 처리</button>}
      </article>)}
    </NoticeSheet>}
  </>;
}
