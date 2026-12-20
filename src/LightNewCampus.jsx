import "./arrival.css";
import React from "react";
import { campusScenes, firstCampusScene, nextCampusScene } from "./campusScenes.js";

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
  const progress=count > 0 && total>0;
  return <main className="kd-arrival">
    <div className="kd-arrival-brand"><CampusMark inverse/>KDTIME<span>광덕고등학교</span></div>
    <div className="kd-arrival-content">
      <CampusFlight/>
      <h1>{progress ? <>학교 자료를<br/>불러오고 있어요</> : <>오늘의 학교를<br/>준비하고 있어요</>}</h1>
      <div className="kd-arrival-label" role="status">
        {progress?"학교 자료":"접속 확인 중"}
        {progress && <b aria-hidden="true">{count} / {total}</b>}
      </div>
      {progress ? <div className="kd-arrival-track" role="progressbar" aria-label="학교 자료" aria-valuenow={count} aria-valuemin={0} aria-valuemax={total}>
        <i style={{width:(100*count/total)+"%"}}/>
      </div> : <div className="kd-arrival-track" aria-hidden="true"><i/></div>}
      {stalled && <div className="kd-arrival-delay" role="status">연결이 지연되고 있습니다. <button type="button" onClick={()=>window.location.reload()}>다시 시도</button></div>}
    </div>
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

// 사진을 다 읽은 뒤에만 넘긴다. 읽기 실패나 느린 연결에서도 교시와 시각은 그대로 남는다.
const pauseKey = "kd_home_slideshow_paused";
export function CampusScenes() {
  const [index, change] = React.useState(() => {
    try {
      const pinned = Number(sessionStorage.getItem(pauseKey + "_index") ?? -1);
      if (sessionStorage.getItem(pauseKey) === "1" && campusScenes[pinned]) return pinned;
    } catch { /* 사진 설정을 읽지 못하면 접속 시각을 사용한다. */ }
    return firstCampusScene(new Date().getHours());
  });
  const [loaded, setLoaded] = React.useState([]);
  const [failed, setFailed] = React.useState([]);
  const [visible, setVisible] = React.useState(index);
  const [hidden, hide] = React.useState(document.hidden);
  const [reduced, reduce] = React.useState(() => matchMedia("(prefers-reduced-motion: reduce)").matches);
  const [paused, pause] = React.useState(() => {
    try { return sessionStorage.getItem(pauseKey) === "1"; }
    catch { return false; }
  });
  const toggle = () => {
    pause(!paused);
    try { sessionStorage.setItem(pauseKey, paused ? "0" : "1"); }
    catch { /* 저장이 제한된 창에서도 재생 제어는 가능하다. */ }
  };
  React.useEffect(() => {
    const update = () => hide(document.hidden);
    const pref = matchMedia("(prefers-reduced-motion: reduce)");
    const motion = () => reduce(pref.matches);
    document.addEventListener("visibilitychange", update);
    pref.addEventListener("change", motion);
    return () => {
      document.removeEventListener("visibilitychange", update);
      pref.removeEventListener("change", motion);
    };
  }, []);
  React.useEffect(() => {
    if (!paused) return;
    try { sessionStorage.setItem(pauseKey + "_index", String(visible)); }
    catch { /* 화면 안에서는 현재 사진을 그대로 유지한다. */ }
  }, [paused, visible]);
  const scenes = campusScenes;
  const count = scenes.length - failed.length;
  const stopped = paused || reduced || hidden;
  React.useEffect(() => {
    if (failed.includes(index)) {
      if (count) change(nextCampusScene(index, 1, failed));
      return;
    }
    if (!loaded.includes(index)) return;
    setVisible(index);
    if (stopped || count < 2) return;
    const timer = window.setTimeout(() => change(nextCampusScene(index, 1, failed)), 16000);
    return () => window.clearTimeout(timer);
  }, [index, stopped, count, failed, loaded]);
  const move = dir => change(i => nextCampusScene(i, dir, failed));
  const number = visible + 1 - failed.filter(i => i < visible).length;
  const next = nextCampusScene(visible, 1, failed);
  return <>
    <div className="ln-scenes" data-paused={stopped} aria-hidden="true">
      {scenes.map(({src, position}, i) => {
        if (failed.includes(i)) return null;
        if (index !== i && !loaded.includes(i) && (stopped || i !== next || !loaded.includes(visible))) return null;
        return <img key={src} src={src} alt="" decoding="async" style={{objectPosition:position}}
          onLoad={() => setLoaded(list => list.includes(i) ? list : [...list, i])}
          onError={() => setFailed(list => list.includes(i) ? list : [...list, i])}
          className={i === visible ? "show" : ""}/>;
      })}
    </div>
    {count > 1 && <div className="ln-scene-tools" role="group" aria-label="홈 사진" title="학교를 주제로 만든 이미지">
      <button type="button" data-kdn-bare aria-label="이전 사진" title="이전 사진" onClick={() => move(-1)}>
        <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M13 4l-6 6 6 6" stroke="currentColor" strokeWidth="2" fill="none"/></svg>
      </button>
      <span title={scenes[visible].label} role="img" aria-label={scenes[visible].label}>{String(number).padStart(2,"0")} / {String(count).padStart(2,"0")}</span>
      {!reduced && <button type="button" data-kdn-bare onClick={toggle}
        aria-label={paused ? "자동 재생" : "일시 정지"} title={paused ? "자동 재생" : "일시 정지"}>
        <svg viewBox="0 0 20 20" aria-hidden="true"><path fill="currentColor" d={paused ? "M5 3 17 10 5 17Z" : "M5 4h3v12H5zM12 4h3v12h-3z"}/></svg>
      </button>}
      <button type="button" data-kdn-bare aria-label="다음 사진" title="다음 사진" onClick={() => move(1)}>
        <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M7 4l6 6-6 6" stroke="currentColor" strokeWidth="2" fill="none"/></svg>
      </button>
    </div>}
  </>;
}
