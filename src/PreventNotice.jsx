// 최성보 예방지도 알림 팝업: '출결·예방지도'에서 보낸 알림 중 내 반(담임)·내 과목(교과 담당) 학생이 있으면 로그인 뒤 띄워요.
// '오늘 그만 보기'(오늘만) · '이 알림은 그만 보기'(새 알림이 오면 다시 떠요)
import { localYearKey } from "./schoolYear.js";
import React from "react";
import { createPortal } from "react-dom";
import { ShieldAlert, X } from "lucide-react";
import { readStorage } from "./storage.js";

export const PREVENT_NOTICE_KEY = "kd_min_prevent_notice";
const today = () => { const d = new Date(); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; };

export default function PreventNotice({ userKey = "", teacherName = "", homeroom = "", canOpen = false, onOpen }) {
  const [n, setN] = React.useState(null);
  const kDay = localYearKey(`kd_prevent_notice_day_${userKey}`);
  const kSeen = localYearKey(`kd_prevent_notice_seen_${userKey}`);
  React.useEffect(() => {
    let on = true;
    (async () => {
      try { if (localStorage.getItem(kDay) === today()) return; } catch { /* 기억 못 해도 띄워요 */ }
      const v = await readStorage(PREVENT_NOTICE_KEY, null).catch(() => null);
      if (!on || !v?.id) return;
      try { if (localStorage.getItem(kSeen) === v.id) return; } catch { /* 기억 못 해도 띄워요 */ }
      const mine = homeroom ? v.classes?.[homeroom] || [] : [];
      const subj = teacherName ? v.teachers?.[String(teacherName).trim()] || [] : [];
      if (!mine.length && !subj.length) return;
      setN({ ...v, mine, subj });
    })();
    return () => { on = false; };
  }, [userKey, teacherName, homeroom]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!n) return null;
  const close = mode => { try { if (mode === "day") localStorage.setItem(kDay, today()); if (mode === "seen") localStorage.setItem(kSeen, n.id); } catch { /* 편의 기능 */ } setN(null); };
  const d = new Date(n.at);
  const failN = n.mine.reduce((a, x) => a + x.subjects.filter(s => s.bad).length, 0) + n.subj.filter(x => x.bad).length;
  return createPortal(<div className="kpvn" role="dialog" aria-modal="true" aria-label="최성보 예방지도 알림" onClick={e => e.target === e.currentTarget && close("")}><style>{CSS}</style>
    <div className="box">
      <button type="button" data-kdn-bare className="x" onClick={() => close("")} aria-label="닫기"><X size={16} /></button>
      <div className="top"><span className="ico"><ShieldAlert size={22} /></span><span><small className="eye">최성보 · 예방지도 요청</small><h3>출석 이수가 위험한 학생이 있어요</h3></span></div>
      <div className="nums">{n.mine.length > 0 && <span>우리 반 <b>{n.mine.length}</b>명</span>}{n.subj.length > 0 && <span>내 과목 <b>{new Set(n.subj.map(x => x.sid)).size}</b>명</span>}{failN > 0 && <span className="bad">미도달 확정 <b>{failN}</b>과목</span>}</div>
      {n.mine.length > 0 && <section><b className="h">우리 반 ({homeroom.replace("-", "학년 ")}반)</b><ul>{n.mine.slice(0, 8).map(x => <li key={x.sid}><span className="who">{x.label}</span><span className="tags">{x.subjects.map(s => <em key={s.s} className={s.bad ? "bad" : ""}>{s.s} · {s.t}</em>)}</span></li>)}</ul>{n.mine.length > 8 && <small className="more">외 {n.mine.length - 8}명</small>}</section>}
      {n.subj.length > 0 && <section><b className="h">내 과목</b><ul>{n.subj.slice(0, 8).map((x, i) => <li key={`${x.sid}${x.s}${i}`}><span className="who">{x.label}</span><span className="tags"><em className={x.bad ? "bad" : ""}>{x.s} · {x.t}</em></span></li>)}</ul>{n.subj.length > 8 && <small className="more">외 {n.subj.length - 8}건</small>}</section>}
      <p>결석 가능 시간이 얼마 남지 않은 학생은 <em>학기 중 예방지도</em>에 참여하면 추가학습 시수 일부로 인정돼요. 학생·학부모 안내와 예방지도 참여 독려를 부탁드려요.</p>
      {!Number.isNaN(d.getTime()) && <small className="meta">{d.getMonth() + 1}월 {d.getDate()}일 {n.by ? `${n.by} 선생님이 ` : ""}보냄 · {n.year}학년도 {n.sem}학기</small>}
      {canOpen && <button type="button" data-kdn-bare className="go" onClick={() => { close("seen"); onOpen?.(); }}>출결·예방지도 열기</button>}
      <div className="later"><button type="button" data-kdn-bare onClick={() => close("day")}>오늘 그만 보기</button><button type="button" data-kdn-bare onClick={() => close("seen")}>이 알림은 그만 보기</button></div>
    </div>
  </div>, document.body);
}

const CSS = `
.kpvn{position:fixed;inset:0;z-index:1200;font-family:Pretendard,KDRound,'Apple SD Gothic Neo','Malgun Gothic',system-ui,sans-serif;display:grid;place-items:center;padding:16px;background:rgba(15,18,25,.5);animation:kpvn-in .18s ease-out}
@keyframes kpvn-in{from{opacity:0}to{opacity:1}}
.kpvn .box{position:relative;width:min(480px,100%);max-height:calc(100vh - 32px);overflow:auto;display:grid;gap:12px;padding:24px 22px 18px;border-radius:22px;background:var(--kdn-surface,#fff);color:var(--kdn-ink,#111827);box-shadow:0 24px 60px rgba(15,18,25,.35);border-top:6px solid var(--kdn-accent,#cf4a12);word-break:keep-all}
.kpvn .x{position:absolute;top:12px;right:12px;display:grid;place-items:center;width:32px;height:32px;border:0;border-radius:9px;background:transparent;color:var(--kdn-muted,#64748b);cursor:pointer}
.kpvn .top{display:flex;align-items:center;gap:12px}.kpvn .ico{flex:none;display:grid;place-items:center;width:46px;height:46px;border-radius:14px;background:var(--kdn-accent-soft,#fff0e6);color:var(--kdn-accent,#cf4a12)}
.kpvn .eye{display:block;font-size:12.5px;font-weight:800;color:var(--kdn-accent-text,#b23e0c)}.kpvn h3{margin:2px 0 0;font-size:19px;line-height:1.35}
.kpvn .nums{display:flex;flex-wrap:wrap;gap:6px}.kpvn .nums span{padding:4px 12px;border-radius:99px;background:var(--kdn-surface-2,#f1f5f9);font-size:13px;font-weight:700}.kpvn .nums b{font-size:15px;margin:0 1px}.kpvn .nums .bad{background:#fee2e2;color:#b91c1c}
.kpvn section{display:grid;gap:6px}.kpvn .h{font-size:13px}
.kpvn ul{list-style:none;margin:0;padding:0;display:grid;gap:4px}.kpvn li{display:grid;grid-template-columns:96px minmax(0,1fr);gap:8px;align-items:start;padding:7px 10px;border-radius:10px;background:var(--kdn-surface-2,#f6f7f9);font-size:13px}
.kpvn .who{font-weight:800}.kpvn .tags{display:flex;flex-wrap:wrap;gap:4px}.kpvn .tags em{font-style:normal;padding:1px 8px;border-radius:99px;background:#fef3c7;color:#92400e;font-size:12px;font-weight:700}.kpvn .tags em.bad{background:#fee2e2;color:#b91c1c}
.kpvn .more{font-size:12px;color:var(--kdn-muted,#64748b)}
.kpvn p{margin:0;font-size:13.5px;line-height:1.65;color:var(--kdn-ink-soft,#334155)}.kpvn p em{font-style:normal;font-weight:800;color:var(--kdn-ink,#111827)}
.kpvn .meta{font-size:12px;color:var(--kdn-muted,#64748b)}
.kpvn .go{height:46px;border:0;border-radius:14px;background:var(--kdn-accent,#cf4a12);color:#fff;font:inherit;font-size:15.5px;font-weight:800;cursor:pointer}
.kpvn .later{display:flex;justify-content:space-between}.kpvn .later button{border:0;background:none;padding:4px 2px;font:inherit;font-size:13px;color:var(--kdn-muted,#64748b);cursor:pointer}
`;
