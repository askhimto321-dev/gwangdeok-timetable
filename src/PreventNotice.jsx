// 최성보 예방지도 알림 팝업: '출결·예방지도'에서 보낸 알림 중 내 반(담임)·내 과목(교과 담당) 학생이 있으면 로그인 뒤 띄워요.
// '오늘 그만 보기'(오늘만) · '이 알림은 그만 보기'(새 알림이 오면 다시 떠요)
import { localYearKey } from "./schoolYear.js";
import React from "react";
import { NoticeItem, useCloseNotices } from "./NoticeCenter.jsx";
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
  const closeAll = useCloseNotices();
  if (!n) return null;
  const close = mode => { try { if (mode === "day") localStorage.setItem(kDay, today()); if (mode === "seen") localStorage.setItem(kSeen, n.id); } catch { /* 편의 기능 */ } setN(null); };
  const d = new Date(n.at);
  const failN = n.mine.reduce((a, x) => a + x.subjects.filter(s => s.bad).length, 0) + n.subj.filter(x => x.bad).length;
  return <NoticeItem kind="prevention" title="출석 이수 위험 학생을 확인하세요" detail="최소성취수준">
    <div className="ki-prevention">
      <div className="nums">{n.mine.length > 0 && <span>우리 반 <b>{n.mine.length}</b>명</span>}{n.subj.length > 0 && <span>내 과목 <b>{new Set(n.subj.map(x => x.sid)).size}</b>명</span>}{failN > 0 && <span className="bad">미도달 확정 <b>{failN}</b>과목</span>}</div>
      {n.mine.length > 0 && <section><b className="h">우리 반 ({homeroom.replace("-", "학년 ")}반)</b><ul>{n.mine.slice(0, 8).map(x => <li key={x.sid}><span className="who">{x.label}</span><span className="tags">{x.subjects.map(s => <em key={s.s} className={s.bad ? "bad" : ""}>{s.s} · {s.t}</em>)}</span></li>)}</ul>{n.mine.length > 8 && <small className="more">외 {n.mine.length - 8}명</small>}</section>}
      {n.subj.length > 0 && <section><b className="h">내 과목</b><ul>{n.subj.slice(0, 8).map((x, i) => <li key={`${x.sid}${x.s}${i}`}><span className="who">{x.label}</span><span className="tags"><em className={x.bad ? "bad" : ""}>{x.s} · {x.t}</em></span></li>)}</ul>{n.subj.length > 8 && <small className="more">외 {n.subj.length - 8}건</small>}</section>}
      <p>결석 가능 시간이 얼마 남지 않은 학생은 <em>학기 중 예방지도</em>에 참여하면 추가학습 시수 일부로 인정돼요. 학생·학부모 안내와 예방지도 참여 독려를 부탁드려요.</p>
      {!Number.isNaN(d.getTime()) && <small className="meta">{d.getMonth() + 1}월 {d.getDate()}일 {n.by ? `${n.by} 선생님이 ` : ""}보냄 · {n.year}학년도 {n.sem}학기</small>}
    </div>
    <div className="ki-actions">
      <button type="button" data-kdn-bare onClick={() => close("day")}>오늘 그만 보기</button>
      <button type="button" data-kdn-bare onClick={() => close("seen")}>이 알림은 그만 보기</button>
      {canOpen && <button type="button" data-kdn-bare className="ki-main" onClick={() => { closeAll(); onOpen?.(); }}>출결·예방지도 열기</button>}
    </div>
  </NoticeItem>;
}
