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
  const [stalled, setStalled] = React.useState(false);
  React.useEffect(()=>{
    setStalled(false);
    const timeout = setTimeout(()=>setStalled(true),12000);
    return ()=>clearTimeout(timeout);
  }, [done,total]);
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
      {stalled && <div className="ln-delay">연결이 지연되고 있습니다. <button type="button" onClick={()=>window.location.reload()}>다시 시도</button></div>}
    </section>
  </main>;
}

// 본문만 짧게 전환해 검색·메뉴 포커스와 이미 열린 입력 화면을 그대로 둡니다.
export function LightNewTransition({section, view}) {
  const previous = React.useRef(section);
  React.useLayoutEffect(() => {
    const switched = previous.current !== section;
    previous.current = section;
    if (switched) window.scrollTo({top:0, left:0, behavior:"instant"});
    if (section === "teacherZone" && !view) return undefined;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return undefined;
    const root = document.querySelector(".kdn-app");
    if (!root) return undefined;
    const sel = section === "grades" ? ".ln-grades-root"
      : section === "teacherZone" ? ".kdr-page[data-ln-zone] > :not(.kdr-rail,.ln-work-menu,.kd-tz-toolbar,style)"
      : section === "home" ? ".ln-school-home, .kdn-dash-tight, .kdm-dash"
      : section === "timetable" ? ".ln-tt-body" : null;
    if (!sel) return undefined;
    const animations = Array.from(root.querySelectorAll(sel))
      .filter(el => !el.hidden && el.getAttribute("aria-hidden") !== "true" && el.animate)
      .map(el => el.animate([{opacity:.66},{opacity:1}], {duration:155,easing:"ease-out"}));
    return () => animations.forEach(a => a.cancel());
  }, [section, view]);
  return null;
}

// 원본 화면의 시각·교시 정보는 고정하고 사진과 종이비행기만 전환합니다.
const scenes = [
  ["/images/kd-film-roof.webp", "여름 옥상", "61% 44%"],
  ["/images/kd-film-field.webp", "비 갠 운동장", "78% 52%"],
  ["/images/kd-film-sunset.webp", "노을 진 하굣길", "62% 63%"],
];
const flightPath = "M-36 115 C75 158 266 115 207 56 C156 5 99 106 224 109 C298 111 313 69 369 70 Q450 71 509 34";
export function CampusScenes() {
  const [index, change] = React.useState(() => {
    const hour = new Date().getHours();
    return hour >= 16 || hour < 5 ? 2 : hour >= 12 ? 1 : 0;
  });
  const [ready, setReady] = React.useState(false);
  const [hidden, hide] = React.useState(document.hidden);
  React.useEffect(() => {
    const update = () => hide(document.hidden);
    document.addEventListener("visibilitychange",update);
    return () => document.removeEventListener("visibilitychange",update);
  }, []);
  const [reduced, reduce] = React.useState(() => matchMedia("(prefers-reduced-motion: reduce)").matches);
  const [paused, pause] = React.useState(false);
  React.useEffect(() => {
    const pref = matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => reduce(pref.matches);
    pref.addEventListener("change",update);
    return () => pref.removeEventListener("change", update);
  }, []);
  React.useEffect(() => {
    if (paused || reduced || hidden) return;
    const timer = window.setTimeout(() => change(i => (i+1)%scenes.length), 12500);
    return () => window.clearTimeout(timer);
  }, [index, paused, reduced, hidden]);
  const maskId = React.useId().replace(/:/g, "");
  return <>
    <div className="ln-scenes" data-paused={paused || hidden} aria-hidden="true">
      {scenes.map(([src, , position], i) => (i===index || ready) &&
        <img key={src} src={src} alt="" decoding="async" style={{objectPosition:position}}
          onLoad={()=>setReady(true)} onError={()=>setReady(true)} className={i === index ? "show" : ""}/>)}
      {index===0 && !reduced && <svg className="ln-sky" viewBox="0 0 560 155" fill="none" key={index}>
        <defs><mask id={maskId}><path className="ln-draw" d={flightPath} pathLength="1" stroke="#fff" strokeWidth="7" /></mask></defs>
        <path d={flightPath} stroke="white" strokeWidth="2.4" strokeLinecap="round" strokeDasharray="5 9" mask={`url(#${maskId})`}/>
        <g className="ln-glider" style={{offsetPath:`path("${flightPath}")`}}>
          <g transform="rotate(27)" stroke="#fff" strokeWidth="1.3" strokeLinejoin="round">
            <path fill="#fff" d="M-43 -9 39 -32 6 33 -7 6Z"/>
            <path fill="#a6f3d3" d="M-14 3 39 -32 -7 6 -17 21Z"/>
            <path fill="#347c68" d="M-17 21 -7 6 -3 12Z"/>
          </g>
        </g>
      </svg>}
    </div>
    <div className="ln-scene-tools" role="group" aria-label="홈 사진" title="학교를 주제로 만든 이미지">
      <button type="button" data-kdn-bare aria-label="이전 사진" title="이전 사진" onClick={() => change(i=>(i+scenes.length-1)%scenes.length)}>
        <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M13 4l-6 6 6 6" stroke="currentColor" strokeWidth="2" fill="none"/></svg>
      </button>
      <span title={scenes[index][1]} aria-label={scenes[index][1]}>{String(index+1).padStart(2,"0")} / {String(scenes.length).padStart(2,"0")}</span>
      {!reduced && <button type="button" data-kdn-bare onClick={() => pause(p=>!p)}
        aria-label={paused ? "자동 재생" : "일시 정지"} title={paused ? "자동 재생" : "일시 정지"}>
        <svg viewBox="0 0 20 20" aria-hidden="true"><path fill="currentColor" d={paused ? "M5 3 17 10 5 17Z" : "M5 4h3v12H5zM12 4h3v12h-3z"}/></svg>
      </button>}
      <button type="button" data-kdn-bare aria-label="다음 사진" title="다음 사진" onClick={() => change(i=>(i+1)%scenes.length)}>
        <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M7 4l6 6-6 6" stroke="currentColor" strokeWidth="2" fill="none"/></svg>
      </button>
    </div>
  </>;
}
