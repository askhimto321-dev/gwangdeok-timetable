// 나이스 누가기록 입력 도우미: 나이스 '누가기록 일괄등록' 창 옆에 띄워 두는 작은 새 창.
// 한 번에 한 활동만 크게(일자 · 교시 · 이수시간 · 활동내용) 보여 주고, 복사 · 입력함 표시 · 다음으로 넘기기를 해요.
// 입력함 표시는 이 브라우저에만 기억해요(학생 정보 없음, 활동 id만).
import { localYearKey } from "./schoolYear.js";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { neisDate, neisWeekday } from "./neisDate.js";

const DONE_KEY = localYearKey("kd_neis_record_done_v1");
const readDone = () => { try { return new Set(JSON.parse(localStorage.getItem(DONE_KEY) || "[]")); } catch { return new Set(); } };
const writeDone = set => { try { localStorage.setItem(DONE_KEY, JSON.stringify([...set])); } catch { /* 기억 못 해도 동작 */ } };

const CSS = `
*{box-sizing:border-box}html,body{margin:0;height:100%;overflow:hidden;background:#f4f5f7}
/* 위(제목·카드·단추)는 그대로 두고 아래 목록만 스크롤: 입력함 · 다음을 눌러도 화면이 내려가지 않아요 */
.app{display:flex;flex-direction:column;height:100%;overflow-y:auto}.app>*{flex:none}.app>.list{flex:1 1 auto;min-height:80px;overflow-y:auto;overscroll-behavior:contain}body{font-family:Pretendard,"Malgun Gothic","Apple SD Gothic Neo",system-ui,sans-serif;color:#191f28;-webkit-font-smoothing:antialiased}
.h{position:sticky;top:0;z-index:2;display:flex;align-items:center;gap:8px;padding:10px 14px;background:#1d1f26;color:#fff}
.h b{font-size:15px;font-weight:800}.h select{margin-left:auto;height:30px;border:0;border-radius:8px;padding:0 8px;font:inherit;font-size:13px}
.pg{display:flex;align-items:center;gap:10px;padding:10px 14px 0;font-size:13px;color:#4e5968}
.pg .bar{flex:1;height:6px;border-radius:999px;background:#e5e8eb;overflow:hidden}.pg .bar i{display:block;height:100%;background:#13804f}
.pg label{display:inline-flex;align-items:center;gap:5px;cursor:pointer;white-space:nowrap}
.card{margin:10px 14px;padding:16px;border-radius:16px;background:#fff;box-shadow:0 0 0 1px #e5e8eb}
.card.is-done{box-shadow:0 0 0 2px #13804f}
.top{display:flex;align-items:center;gap:8px;margin-bottom:12px}
.cat{padding:3px 10px;border-radius:999px;background:#eef1f5;font-size:12.5px;font-weight:700;color:#4e5968}
.num{margin-left:auto;font-size:13px;font-weight:700;color:#6b7684}
.done-tag{padding:3px 10px;border-radius:999px;background:#e3f4ea;color:#13804f;font-size:12.5px;font-weight:800}
.f{display:grid;grid-template-columns:64px minmax(0,1fr) auto;align-items:center;gap:10px;padding:10px 0;border-top:1px solid #f0f1f3}
.f:first-of-type{border-top:0}
.f>span{font-size:13px;font-weight:700;color:#6b7684}
.f>b{font-size:20px;font-weight:800;font-variant-numeric:tabular-nums}
.f.rec{align-items:start}.f.rec>b{font-size:19px;line-height:1.45;word-break:keep-all}
.cp{height:32px;padding:0 12px;border:1px solid #d1d6db;border-radius:9px;background:#fff;font:inherit;font-size:13px;font-weight:700;color:#333d4b;cursor:pointer}
.cp:hover{border-color:#333d4b}.cp.ok{border-color:#13804f;color:#13804f}
.nav{display:grid;grid-template-columns:auto 1fr auto;gap:8px;margin:0 14px 10px}
.nav button{height:44px;border:0;border-radius:12px;font:inherit;font-size:15px;font-weight:800;cursor:pointer}
.nav .sec{padding:0 16px;background:#e5e8eb;color:#333d4b}.nav .pri{background:#13804f;color:#fff}.nav .pri.undo{background:#fff;color:#13804f;box-shadow:inset 0 0 0 1.5px #13804f}
.nav button:disabled{opacity:.4;cursor:default}
.kb{margin:0 14px 8px;font-size:12px;color:#8b95a1}
.list{position:relative;margin:0 14px 16px;border-radius:12px;background:#fff;box-shadow:0 0 0 1px #e5e8eb}
.list button{display:grid;grid-template-columns:18px 86px minmax(0,1fr);align-items:center;gap:8px;width:100%;padding:8px 12px;border:0;border-top:1px solid #f0f1f3;background:#fff;font:inherit;font-size:13.5px;text-align:left;cursor:pointer;color:#333d4b}
.list button:first-child{border-top:0}.list button:hover{background:#f7f8f9}.list button.on{background:#1d1f26;color:#fff}
.list i{width:14px;height:14px;border-radius:50%;box-shadow:inset 0 0 0 1.5px #c4cad1}.list i.d{background:#13804f;box-shadow:none}
.list small{font-variant-numeric:tabular-nums;color:inherit;opacity:.75}.list span{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.empty{margin:30px 14px;text-align:center;color:#6b7684}
`;

function Helper({ win, items, schoolYear }) {
  const categories = useMemo(() => [...new Set(items.map(it => it.category).filter(Boolean))], [items]);
  const [cat, setCat] = useState("전체");
  const [left, setLeft] = useState(false);
  const [done, setDone] = useState(readDone);
  const [cur, setCur] = useState(0);
  const [copied, setCopied] = useState("");
  const listRef = useRef(null);
  const list = items.filter(it => (cat === "전체" || it.category === cat) && (!left || !done.has(it.id)));
  const at = Math.min(cur, Math.max(0, list.length - 1));
  const item = list[at];
  const all = items.filter(it => cat === "전체" || it.category === cat);
  const doneN = all.filter(it => done.has(it.id)).length;
  const toggle = (id, on) => setDone(prev => { const next = new Set(prev); if (on ?? !next.has(id)) next.add(id); else next.delete(id); writeDone(next); return next; });
  const copy = async (what, text) => { try { await win.navigator.clipboard.writeText(text); } catch { const ta = win.document.createElement("textarea"); ta.value = text; win.document.body.appendChild(ta); ta.select(); win.document.execCommand("copy"); ta.remove(); } setCopied(what); win.setTimeout(() => setCopied(""), 1200); };
  const markNext = () => { if (!item) return; const wasDone = done.has(item.id); toggle(item.id, true); if (left) { if (wasDone) setCur(c => Math.min(c + 1, list.length - 1)); } else setCur(c => Math.min(c + 1, list.length - 1)); };
  useEffect(() => { const onKey = e => { if (e.target?.tagName === "SELECT") return; if (e.key === "ArrowRight") setCur(c => Math.min(c + 1, list.length - 1)); else if (e.key === "ArrowLeft") setCur(c => Math.max(0, c - 1)); else if (e.key === "Enter") { e.preventDefault(); markNext(); } }; win.addEventListener("keydown", onKey); return () => win.removeEventListener("keydown", onKey); });
  // 고른 줄이 보이게 목록 안에서만 움직여요(scrollIntoView는 창 전체를 내려서 쓰지 않아요)
  useEffect(() => { const box = listRef.current, el = box?.querySelector(".on"); if (!box || !el) return;
    const top = el.offsetTop, bottom = top + el.offsetHeight;
    if (top < box.scrollTop) box.scrollTop = top; else if (bottom > box.scrollTop + box.clientHeight) box.scrollTop = bottom - box.clientHeight; }, [at, cat, left]);
  const date = item ? neisDate(item.date, schoolYear) : "";
  return <>
    <div className="h"><b>나이스 누가기록 입력</b><select value={cat} onChange={e => { setCat(e.target.value); setCur(0); }} aria-label="영역">{["전체", ...categories].map(c => <option key={c} value={c}>{c === "전체" ? "전체 영역" : c}</option>)}</select></div>
    <div className="pg"><span>입력함 <b>{doneN}</b> / {all.length}</span><span className="bar"><i style={{ width: `${all.length ? (doneN / all.length) * 100 : 0}%` }} /></span><label><input type="checkbox" checked={left} onChange={e => { setLeft(e.target.checked); setCur(0); }} /> 남은 것만</label></div>
    {item ? <>
      <div className={`card${done.has(item.id) ? " is-done" : ""}`}>
        <div className="top"><span className="cat">{item.category}</span>{done.has(item.id) && <span className="done-tag">입력함</span>}<span className="num">{at + 1} / {list.length}</span></div>
        <div className="f"><span>일자</span><b>{date || "-"}{neisWeekday(date) && <small style={{ fontSize: 15, color: "#6b7684", fontWeight: 700 }}> ({neisWeekday(date)})</small>}</b><button type="button" className={`cp${copied === "d" ? " ok" : ""}`} onClick={() => copy("d", date)}>{copied === "d" ? "복사됨" : "복사"}</button></div>
        <div className="f"><span>이수시간</span><b>{item.hours || "-"}<small style={{ fontSize: 14, color: "#6b7684", fontWeight: 600 }}>{item.period ? `  ${item.period}교시` : ""}</small></b><button type="button" className={`cp${copied === "h" ? " ok" : ""}`} onClick={() => copy("h", String(item.hours || ""))}>{copied === "h" ? "복사됨" : "복사"}</button></div>
        <div className="f rec"><span>활동내용</span><b>{item.record}</b><button type="button" className={`cp${copied === "r" ? " ok" : ""}`} onClick={() => copy("r", item.record)}>{copied === "r" ? "복사됨" : "복사"}</button></div>
      </div>
      <div className="nav"><button type="button" className="sec" onClick={() => setCur(c => Math.max(0, c - 1))} disabled={at <= 0}>이전</button>
        {done.has(item.id) && !left ? <button type="button" className="pri undo" onClick={() => toggle(item.id, false)}>입력함 취소</button> : <button type="button" className="pri" onClick={markNext}>입력함 · 다음</button>}
        <button type="button" className="sec" onClick={() => setCur(c => Math.min(c + 1, list.length - 1))} disabled={at >= list.length - 1}>다음</button></div>
      <p className="kb">← → 넘기기 · Enter 입력함 표시하고 다음</p>
      <div className="list" ref={listRef}>{list.map((it, i) => <button key={it.id} type="button" className={i === at ? "on" : ""} onClick={() => setCur(i)}><i className={done.has(it.id) ? "d" : ""} /><small>{neisDate(it.date, schoolYear).slice(5)}{neisWeekday(neisDate(it.date, schoolYear)) ? `(${neisWeekday(neisDate(it.date, schoolYear))})` : ""}</small><span>{it.record}</span></button>)}</div>
    </> : <p className="empty">{left ? "남은 활동이 없어요. 모두 입력했어요." : "활동이 없어요."}</p>}
  </>;
}

// 새 창을 열고 그 안에 도우미를 그려요. 창을 닫으면 onClose.
export default function NeisRecordHelper({ items, schoolYear, onClose }) {
  const [root, setRoot] = useState(null);
  const winRef = useRef(null);
  useEffect(() => {
    const win = window.open("", localYearKey("kd_neis_record_helper"), "width=470,height=760,resizable=yes,scrollbars=yes");
    if (!win) { onClose?.("blocked"); return undefined; }
    winRef.current = win;
    win.document.title = "나이스 누가기록 입력 도우미";
    win.document.body.innerHTML = "";
    document.querySelectorAll('link[rel="stylesheet"]').forEach(link => { if (/font|pretendard/i.test(link.href)) { const l = win.document.createElement("link"); l.rel = "stylesheet"; l.href = link.href; win.document.head.appendChild(l); } });
    const style = win.document.createElement("style"); style.textContent = CSS; win.document.head.appendChild(style);
    const div = win.document.createElement("div"); div.className = "app"; win.document.body.appendChild(div); setRoot(div);
    const timer = window.setInterval(() => { if (win.closed) { window.clearInterval(timer); onClose?.(); } }, 700);
    return () => { window.clearInterval(timer); try { win.close(); } catch { /* 이미 닫힘 */ } };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return root ? createPortal(<Helper win={winRef.current} items={items} schoolYear={schoolYear} />, root) : null;
}
