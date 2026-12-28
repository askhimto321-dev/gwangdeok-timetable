// 반편성 결과 알림 팝업: 반편성 결과가 올라와 있으면 2학년 담임·부장·부서·관리자에게 로그인 뒤 한 번 띄워요.
// '오늘 그만 보기'(오늘만) · '이 결과는 그만 보기'(새 파일·이동이 생기면 다시 떠요)
import { localYearKey } from "./schoolYear.js";
import React from "react";
import { NoticeItem, useCloseNotices } from "./NoticeCenter.jsx";
import { ArrowRight, ChevronDown } from "lucide-react";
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
  const closeAll = useCloseNotices();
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
  const detail = `${year + 1}학년도` + (Number.isNaN(d.getTime()) ? "" : ` · ${d.getMonth() + 1}월 ${d.getDate()}일 반영`);
  return <NoticeItem kind="placement" title={`${Number(info.grade) + 1}학년 반편성 결과`} detail={detail}>
    <div className="ki-placement">
        <div className="kp-summary">
          <strong>{info.classes.length}개 반 <span>·</span> {info.n}명</strong>
          <b>이동 {info.moves}건</b>
        </div>
        {rows.length > 0 && <div className="kp-distribution" role="group" aria-label="반별 인원">
          {rows.map(row => <table key={row[0][0]} style={{ width: `${row.length / rows[0].length * 100}%` }}>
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
    </div>
    <div className="ki-actions">
      <button data-kdn-bare type="button" onClick={() => close("day")}>오늘 그만 보기</button>
      <button data-kdn-bare type="button" onClick={() => close("seen")}>이 결과는 그만 보기</button>
      <button data-kdn-bare type="button" className="ki-main" onClick={() => { closeAll(); onOpen?.(info.grade); }}>반편성 열기 <ArrowRight size={16}/></button>
    </div>
  </NoticeItem>;
}
