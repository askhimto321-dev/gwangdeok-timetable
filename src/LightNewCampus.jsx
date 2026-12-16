import React from "react";

export function CampusMark({ inverse = false }) {
  return <svg className={inverse ? "ln-mark inverse" : "ln-mark"} viewBox="0 0 36 36" width="34" height="34" aria-hidden="true">
    <path d="M2 5Q2 2 5 2h6v32H5q-3 0-3-3zM14 17 25 3Q26 2 28 2h7L22 19H14z" />
    <path d="m14 21 9 0 12 13h-9q-2 0-3-1L14 23z" />
  </svg>;
}

// 수업 시작을 알리는 종이비행기. 그림은 한 번만 움직이고 본문·포커스를 가리지 않습니다.
export function CampusFlight() {
  return <svg className="ln-flight" viewBox="0 0 400 145" aria-hidden="true" fill="none">
    <path className="ln-trail" d="M5 130C90 147 191 121 165 75C140 31 108 124 203 103C245 94 272 83 322 43" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeDasharray="4 7" />
    <g className="ln-plane" strokeLinejoin="round" stroke="#f6fff8" strokeWidth="1.4">
      <path fill="#fbfff8" d="M300 26 373 5 344 63 333 39Z"/>
      <path fill="#a4d8b8" d="M325 34 373 5 333 39 318 52Z"/>
      <path fill="#527f71" d="M318 52 333 39 336 45Z"/>
    </g>
  </svg>;
}

export function CampusLoading({ done, total }) {
  const count = Math.max(0, Math.min(done, total));
  return <main className="ln-start" role="status" aria-live="polite">
    <div className="ln-start-brand"><CampusMark inverse /><b>KDTIME</b><span>광덕고등학교</span></div>
    <section>
      <CampusFlight />
      <h1>{count ? <>학교 자료를<br />불러오고 있어요</> : <>오늘의 학교를<br />준비하고 있어요</>}</h1>
      <div className="ln-progress-label"><span>{count ? "학교 자료" : "접속 확인 중"}</span>{count > 0 && <strong>{count} / {total}</strong>}</div>
      <div className="ln-progress" aria-hidden="true">
        {Array.from({ length: total }, (_, i) => <i key={i} className={i < count ? "done" : i === count ? "active" : undefined} />)}
      </div>
    </section>
  </main>;
}
