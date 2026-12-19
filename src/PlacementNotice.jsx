// 반편성 결과 알림 팝업: 반편성 결과가 올라와 있으면 2학년 담임·부장·부서·관리자에게 로그인 뒤 한 번 띄워요.
// '오늘 그만 보기'(오늘만) · '이 결과는 그만 보기'(새 파일·이동이 생기면 다시 떠요)
import { localYearKey } from "./schoolYear.js";
import React from "react";
import { createPortal } from "react-dom";
import { ArrowRight, ChevronDown, X } from "lucide-react";
import { readStorage } from "./storage.js";
import { schoolYearOf } from "./curriculum.js";
import { placementKey } from "./classPlacement.js";

const today = () => { const d = new Date(); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; };
export default function PlacementNotice({ userKey = "", grades = ["2"], onOpen }) {
  const [info, setInfo] = React.useState(null);
  const year = schoolYearOf();
  // 학년마다 따로 기억해요(2학년은 예전 키 그대로)
  const kOf = g => (String(g) === "2" ? "" : `_g${g}`);
  const kDay = localYearKey(`kd_placement_notice_day_${userKey}`);
  React.useEffect(() => {
    let on = true;
    (async () => {
      try { if (localStorage.getItem(kDay) === today()) return; } catch { /* 기억 못 해도 띄워요 */ }
      for (const g of grades) {
        const p = await readStorage(placementKey(year, g), null).catch(() => null);
        if (!on) return;
        if (!p || !(p.students || p.bySid)) continue;
        const stamp = `${p.at || ""}|${(p.moves || []).length}`;
        const kSeen = localYearKey(`kd_placement_notice_seen_${userKey}${kOf(g)}`);
        try { if (localStorage.getItem(kSeen) === stamp) continue; } catch { /* 기억 못 해도 띄워요 */ }
        const students = p.students ? Object.values(p.students) : Object.values(p.bySid);
        const counts = new Map();
        for (const student of students) {
          const cls = Number(student?.cls ?? student);
          if (Number.isInteger(cls) && cls > 0) counts.set(cls, (counts.get(cls) || 0) + 1);
        }
        const classes = [...counts].sort(([a], [b]) => a - b);
        setInfo({ grade: String(g), kSeen, stamp, n: students.length, classes, moves: (p.moves || []).length, file: p.fileName || "", at: p.at || "" });
        return;
      }
    })();
    return () => { on = false; };
  }, [userKey, grades.join(",")]); // eslint-disable-line react-hooks/exhaustive-deps
  const ref = React.useRef(null);
  React.useLayoutEffect(() => {
    if (!info) return;
    const dialog = ref.current;
    dialog.showModal();
    return () => dialog.close();
  }, [info]);
  if (!info) return null;
  const close = mode => {
    try {
      if (mode === "day") localStorage.setItem(kDay, today());
      if (mode === "seen") localStorage.setItem(info.kSeen, info.stamp);
    } catch { /* 편의 기능 */ }
    setInfo(null);
  };
  const d = new Date(info.at);
  const unassigned = info.n - info.classes.reduce((n, [, count]) => n + count, 0);
  const rows = [];
  for (let i = 0; i < info.classes.length; i += 5) rows.push(info.classes.slice(i, i + 5));
  return createPortal(<dialog ref={ref} className="kd-placement no-print" aria-modal="true" aria-label="반편성 알림"
    onCancel={e => { e.preventDefault(); close(""); }} onClick={e => { if (e.target === e.currentTarget) close(""); }}>
    <style>{CSS}</style>
    <div className="kp-content">
      <header>
        <div>{year + 1}학년도{!Number.isNaN(d.getTime()) && <span>{d.getMonth() + 1}월 {d.getDate()}일 반영</span>}</div>
        <h2>{Number(info.grade) + 1}학년 반편성 결과</h2>
        <button data-kdn-bare type="button" className="kp-x" aria-label="닫기" onClick={() => close("")}><X size={20}/></button>
      </header>
      <section>
        <div className="kp-summary">
          <strong>{info.classes.length}개 반 <span>·</span> {info.n}명</strong>
          <b>이동 {info.moves}건</b>
        </div>
        {rows.length > 0 && <div className="kp-distribution" role="group" aria-label="반별 인원">
          {rows.map(row => <table key={row[0][0]}>
            <thead><tr>{row.map(([cls]) => <th scope="col" key={cls}>{cls}반</th>)}</tr></thead>
            <tbody><tr>{row.map(([cls, count]) => <td key={cls}>{count}</td>)}</tr></tbody>
          </table>)}
        </div>}
        {unassigned > 0 && <div className="kp-pending">반 미지정 {unassigned}명</div>}
        <p>새 명단에서 <strong>분리 희망</strong>이 반영됐는지 확인해 주세요.</p>
        <details>
          <summary>점검 항목{info.file && " · 원본 파일"} <ChevronDown size={16}/></summary>
          <div>학생별로 리더 후보, 조합 우려, 배려 필요, 생활지도 주의를 표시할 수 있습니다. 반별로는 리더 후보 부족과 성비 불균형을 확인하세요.</div>
          {info.file && <div className="kp-file">{info.file}</div>}
        </details>
        <button data-kdn-bare type="button" className="kp-open" onClick={() => { close("seen"); onOpen?.(info.grade); }}>반편성 열기 <ArrowRight size={17}/></button>
      </section>
      <footer>
        <button data-kdn-bare type="button" onClick={() => close("day")}>오늘 그만 보기</button>
        <button data-kdn-bare type="button" onClick={() => close("seen")}>이 결과는 그만 보기</button>
      </footer>
    </div>
  </dialog>, document.body);
}

const CSS = `
html:has(dialog.kd-placement[open]){overflow:hidden;scrollbar-gutter:stable}
dialog.kd-placement{
  --kp-rule:#c5d7d6;--kp-bg:#fff;--kp-subtle:#edf6f3;--kp-fg:#122e3d;--kp-green:#006654;--kp-muted:#496370;
  --kp-pad:clamp(16px,4vw,28px);box-sizing:border-box;position:fixed;inset:0;margin:auto;padding:0;border:0;
  border-radius:16px;background:var(--kp-bg);color:var(--kp-fg);font:500 15px/1.55 Pretendard,"Malgun Gothic",sans-serif;
  width:min(540px,calc(100vw - 24px));max-width:none;max-height:calc(100dvh - 24px);overflow:auto;overscroll-behavior:contain;
  box-shadow:0 16px 54px #041f2940;word-break:keep-all;overflow-wrap:anywhere;font-variant-numeric:tabular-nums
}
html[data-kd-ui="dark"] dialog.kd-placement{--kp-bg:#142632;--kp-fg:#f4fbff;--kp-subtle:#1d3940;--kp-green:#85ecd4;--kp-rule:#39535b;--kp-muted:#bfd2dc}
dialog.kd-placement::backdrop{background:#061e28a1;backdrop-filter:blur(3px)}
.kd-placement .kp-content button{display:flex;align-items:center;justify-content:center;gap:8px;margin:0;background:none;border:0;min-height:38px;color:inherit;font:inherit;font-size:14px;cursor:pointer;border-radius:7px}
.kd-placement .kp-content :is(button,summary):focus-visible{outline:2px solid var(--kp-green);outline-offset:2px}
.kd-placement header{padding:22px var(--kp-pad) 18px;border-bottom:1px solid var(--kp-rule);position:relative;background:var(--kp-subtle)}
.kd-placement header div{display:flex;gap:10px;align-items:center;color:var(--kp-green);font-size:14px;font-weight:750;flex-wrap:wrap;padding-right:32px}
.kd-placement header div span{border-left:1px solid var(--kp-rule);padding-left:10px;font-weight:500;color:var(--kp-muted)}
.kd-placement header h2{font-size:clamp(22px,4.5vw,27px);line-height:1.3;margin:5px 0 0;letter-spacing:-.03em;color:inherit}
.kd-placement .kp-content button.kp-x{position:absolute;top:12px;right:12px;width:38px}
.kd-placement .kp-content section{padding:19px var(--kp-pad) 15px}
.kd-placement .kp-summary{display:flex;justify-content:space-between;align-items:baseline;gap:6px;flex-wrap:wrap;margin-bottom:10px}
.kd-placement .kp-summary strong{font-size:19px;letter-spacing:-.02em}
.kd-placement .kp-summary strong span{color:var(--kp-muted);margin-inline:3px}
.kd-placement .kp-summary b,.kd-placement .kp-pending{color:var(--kp-green)}
.kd-placement .kp-distribution{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));row-gap:6px;overflow:auto}
.kd-placement .kp-distribution table:only-child{grid-column:1/-1}
.kd-placement .kp-distribution table:nth-child(even){margin-left:-1px;width:calc(100% + 1px)}
.kd-placement .kp-content table{border-collapse:collapse;table-layout:fixed;width:100%;margin:0}
.kd-placement .kp-content :is(th,td){text-align:center;padding:5px 1px;white-space:nowrap;border:1px solid var(--kp-rule);font-size:15px;color:inherit;background:var(--kp-bg);font-weight:700}
.kd-placement .kp-content th{background:var(--kp-subtle);font-size:13px;color:var(--kp-green);font-weight:650}
.kd-placement .kp-content p{font-size:16px;margin:18px 0 4px;color:inherit}
.kd-placement details{color:var(--kp-muted);font-size:14px}
.kd-placement summary{width:fit-content;display:flex;align-items:center;gap:4px;cursor:pointer;min-height:32px}
.kd-placement details[open] svg{transform:rotate(180deg)}
.kd-placement details div{padding:5px 0;line-height:1.6}
.kd-placement details .kp-file{word-break:break-all;border-top:1px solid var(--kp-rule)}
.kd-placement .kp-content button.kp-open{margin-top:15px;background:#006755;color:white;font-weight:700;width:100%;min-height:45px;font-size:16px}
.kd-placement .kp-content button.kp-open:hover{background:#004e43}
.kd-placement footer{padding:7px var(--kp-pad);display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;border-top:1px solid var(--kp-rule);color:var(--kp-muted);gap:4px}
.kd-placement .kp-content footer button{padding-inline:0;font-weight:550}
.kd-placement .kp-content footer button:hover,.kd-placement summary:hover{color:var(--kp-green);text-decoration:underline;text-underline-offset:3px}
.kd-placement .kp-content button.kp-x:hover{background:var(--kp-rule)}
@media(max-width:410px){.kd-placement .kp-distribution{grid-template-columns:1fr}.kd-placement .kp-distribution table:nth-child(even){margin:0;width:100%}.kd-placement .kp-content footer button{font-size:13px}}
@media(prefers-reduced-motion:no-preference){.kd-placement[open]{animation:kp-appear .17s ease-out}.kd-placement .kp-content button{transition:background-color .15s ease-out}@keyframes kp-appear{from{opacity:0;transform:translateY(5px)}to{opacity:1;transform:none}}}
`;
