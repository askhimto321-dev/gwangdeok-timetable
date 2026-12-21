import React from "react";
import { BookOpen, CalendarDays, GraduationCap, Home, PanelLeftClose, PanelLeftOpen, Search, Settings2, ShieldCheck } from "lucide-react";
import { CampusMark } from "./LightNewCampus.jsx";

export const WorkspaceNavigation = React.createContext(null);
const sections = {
  home: [Home,"홈"], grades: [GraduationCap,"성적·진학"], timetable: [CalendarDays,"시간표"],
  teacherZone: [BookOpen,"교사 업무"], minimumAchievement: [ShieldCheck,"최성보"], admin:[Settings2,"관리자"],
};

// 주 메뉴는 화면을 바꿔도 같은 위치에 두고, 오른쪽 업무 목록만 교체한다.
export default function WorkspaceRail({ navigation, label, activeItem, folded, resizing, onToggle, listId, footer, children }) {
  const { current, items, navigate, search } = navigation;
  const list = React.useRef(null);
  const menuToggle = React.useRef(null);
  React.useLayoutEffect(() => {
    const menu = list.current;
    const item = !folded && menu.querySelector('[aria-current="page"]');
    if (!item) return;
    const row = item.getBoundingClientRect();
    const box = menu.getBoundingClientRect();
    const offset = Math.min(0, row.top - box.top) || Math.max(0, row.bottom - box.bottom);
    if (offset) menu.scrollTop += offset / (menu.currentCSSZoom || 1);
  }, [activeItem, folded]);
  const Toggle = folded ? PanelLeftOpen : PanelLeftClose;
  const toggleText = folded ? "메뉴 펼치기" : "메뉴 접기";
  return <nav className="kdr-rail kw-rail no-print" aria-label={label}
    data-folded={folded || undefined} data-resizing={resizing || undefined}>
    <div className="kw-modules" role="group" aria-label="주 메뉴">
      <button type="button" className="kw-logo" data-kdn-bare onClick={() => navigate("home")}
        aria-current={current === "home" ? "page" : undefined} aria-label="KDTIME 홈" title="업무 홈"><CampusMark inverse/></button>
      {items.map(({key, label:text}) => {
        const [Icon, short] = sections[key];
        const here = key === current;
        return <button key={key} type="button" data-kdn-bare className="kw-section" title={text} aria-label={text}
          aria-current={here ? "location" : undefined} aria-controls={here ? listId : undefined}
          aria-expanded={here ? !folded : undefined} onClick={() => here ? onToggle() : navigate(key)}>
          <Icon size={20} aria-hidden="true"/><span>{short}</span>
        </button>;
      })}
      {search && <button type="button" className="kw-section kw-search" data-kdn-bare title="학생·메뉴 찾기 (Ctrl K)" aria-label="학생·메뉴 찾기 (Ctrl K)" onClick={search}>
        <Search size={19} aria-hidden="true"/><span>찾기</span>
      </button>}
      <button type="button" data-kdn-bare ref={menuToggle} className="kw-fold" aria-controls={listId} aria-expanded={!folded}
        aria-label={toggleText} title={toggleText} onClick={onToggle}><Toggle size={19} aria-hidden="true"/><span>{folded ? "펼치기" : "접기"}</span></button>
    </div>
    <div className="kw-tasks" hidden={!!folded} id={listId}>
      <div className="kw-title">KDTIME
        <button type="button" data-kdn-bare className="kw-close-tasks" aria-controls={listId} aria-expanded={!folded}
          title="왼쪽 업무 메뉴 접기" aria-label="왼쪽 업무 메뉴 접기" onClick={() => {
            menuToggle.current?.focus({ preventScroll: true });
            onToggle();
          }}>
          <PanelLeftClose size={18} aria-hidden="true"/>
        </button>
      </div>
      <div ref={list} className="kdr-scroll">{children}</div>
      {footer && <div className="kdr-foot">{footer}</div>}
    </div>
  </nav>;
}
