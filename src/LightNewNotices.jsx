import { NoticeFoot, NoticeItem } from "./NoticeCenter.jsx";
import { schoolNoticeKind } from "./noticeOrder.js";
import React, { useId, useLayoutEffect, useRef, useState } from "react";
import { BellRing, BookOpen, Check, CheckCheck, ChevronDown, ClipboardList, FileSpreadsheet, GraduationCap, HandHeart, Megaphone, NotebookPen, PanelsTopLeft, ShieldCheck, X } from "lucide-react";
import { patchItemParts } from "./patchNotes.js";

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

export function SchoolNotice({ item, order, never }) {
  const stamp = new Date(item.createdAt);
  const date = item.createdAt && Number.isFinite(stamp.getTime()) ? stamp.toLocaleDateString("ko-KR", {year:"numeric", month:"long", day:"numeric"}) : "";
  return <NoticeItem kind={schoolNoticeKind(item)} id={`school-${item.id}`} order={order} title={item.title || "공지사항"} detail={date}>
    <p className="ki-letter">{item.body || "내용 없음"}</p>
    <div className="ki-actions">
      <button type="button" data-kdn-bare onClick={never}>이 공지 다시 보지 않기</button>
    </div>
  </NoticeItem>;
}

const familyIcons = { grades: FileSpreadsheet, minimum: ShieldCheck, volunteer: HandHeart, records: BookOpen, work: ClipboardList, career: GraduationCap, common: PanelsTopLeft };
const shortDay = value => String(value || "").replace(/^\d{4}-(\d{2})-(\d{2})$/, (_, m, d) => Number(m) + "." + Number(d));

export function Updates({ groups, days, count, close }) {
  const [area, setArea] = useState("");
  const visible = groups.filter(group => !area || area === group.key);
  const pick = (e, key) => { setArea(key); e.currentTarget.closest(".ki-body")?.scrollTo(0, 0); };
  return <NoticeItem kind="updates" title="새로 바뀐 점" detail={`${days.join(" · ")} · ${count}건`} listDetail={`${count}건`}>
    {groups.length > 1 && <div className="ln-filter" role="group" aria-label="업무별 보기">
      <button type="button" data-kdn-bare aria-pressed={!area} onClick={e => pick(e, "")}>전체 <em>{count}</em></button>
      {groups.map(g => {
        const Mark = familyIcons[g.key];
        return <button key={g.key} type="button" data-kdn-bare data-family={g.key} aria-pressed={area === g.key} onClick={e => pick(e, g.key)}>
          <Mark size={16} aria-hidden="true"/>{g.area} <em>{g.notes.length}</em></button>;
      })}
    </div>}
    {visible.map(group => {
      const Mark = familyIcons[group.key];
      return <section key={group.key} className="ln-release" data-family={group.key}>
        <h3><i aria-hidden="true"><Mark size={17}/></i>{group.area}<small>{group.notes.length}건</small></h3>
        {group.notes.map(note => <details key={note.id}>
          <summary><span>{note.short}</span><time dateTime={note.date}>{shortDay(note.date)}</time><ChevronDown size={18} aria-hidden="true"/></summary>
          <ul>{note.items.map((item, i) => {
            const part = patchItemParts(item.text);
            return <li key={i}>{part.label && <b>{part.label}</b>}<span>{part.text}</span></li>;
          })}</ul>
        </details>)}
      </section>;
    })}
    <NoticeFoot><button type="button" data-kdn-bare onClick={close}><Check size={16}/>업데이트 확인했어요</button></NoticeFoot>
  </NoticeItem>;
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
