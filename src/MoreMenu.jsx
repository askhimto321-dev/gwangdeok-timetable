import React, { useEffect, useRef, useState } from "react";
import { MoreHorizontal } from "lucide-react";
import "./moreMenu.css";

// 자주 쓰지 않거나 지우는 작업을 모아 둔 메뉴. 바깥을 누르거나 Esc로 닫는다.
export default function MoreMenu({ items, label = "더 보기" }) {
  const [open, setOpen] = useState(false);
  const box = useRef(null), toggle = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const out = e => { if (!box.current?.contains(e.target)) setOpen(false); };
    const key = e => { if (e.key === "Escape") { setOpen(false); toggle.current?.focus(); } };
    document.addEventListener("mousedown", out);
    document.addEventListener("keydown", key);
    return () => { document.removeEventListener("mousedown", out); document.removeEventListener("keydown", key); };
  }, [open]);
  return <div className="kd-more" ref={box}>
    <button type="button" data-kdn-bare className="kd-more-btn" ref={toggle} aria-expanded={open} onClick={() => setOpen(v => !v)}>
      <MoreHorizontal size={16} aria-hidden="true" /> {label}
    </button>
    {open && <div className="kd-more-list" role="group" aria-label={label}>
      {items.map(({ text, icon, danger, disabled, title, onClick }) => <button key={text} type="button" data-kdn-bare className={danger ? "is-danger" : ""}
        disabled={disabled} title={title} onClick={() => { setOpen(false); onClick(); }}>{icon}{text}</button>)}
    </div>}
  </div>;
}
