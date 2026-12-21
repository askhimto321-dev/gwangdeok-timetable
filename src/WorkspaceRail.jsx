import React from "react";
import { BookOpen, CalendarDays, ChevronDown, GraduationCap, Home, PanelLeftClose, PanelLeftOpen, Search, Settings2, ShieldCheck } from "lucide-react";
import { CampusMark } from "./LightNewCampus.jsx";
import "./workspaceRail.css";

export const WorkspaceNavigation = React.createContext(null);
const sectionIcons = { grades: GraduationCap, timetable: CalendarDays, teacherZone: BookOpen, minimumAchievement: ShieldCheck, admin: Settings2, home: Home };

// 기존 권한별 주 메뉴와 현재 화면의 업무 목록을 합친다. 화면 전환은 기존 이동 함수만 사용한다.
export default function WorkspaceRail({ navigation, label, activeItem, folded, resizing, onToggle, listId, footer, children }) {
  const { current, items, navigate, search } = navigation;
  const [expanded, setExpanded] = React.useState(true);
  const list = React.useRef(null);
  React.useLayoutEffect(() => {
    if (!expanded) return;
    const menu = list.current;
    const item = menu.querySelector('[aria-current="page"]');
    if (!item) return;
    // 짧은 창에서는 트리 전체가, 긴 창에서는 하위 목록만 스크롤된다. 본문 위치는 유지한다.
    for (const container of [menu, menu.parentElement]) {
      if (container.scrollHeight <= container.clientHeight) continue;
      const row = item.getBoundingClientRect();
      const box = container.getBoundingClientRect();
      const offset = Math.min(0, row.top - box.top) || Math.max(0, row.bottom - box.bottom);
      if (offset) container.scrollTop += offset / (container.currentCSSZoom || 1);
    }
  }, [activeItem, expanded, folded]);
  const index = items.findIndex(item => item.key === current);
  const active = items[index] || { key: "home", label };
  const Toggle = folded ? PanelLeftOpen : PanelLeftClose;
  const toggleText = folded ? "메뉴 펼치기" : "메뉴 접기";
  const renderSection = ({ key, label: text }) => {
    const Icon = sectionIcons[key];
    const here = key === current;
    return <button key={key} type="button" data-kdn-bare className="kw-section" title={text}
      aria-current={here ? "location" : undefined} aria-controls={here ? listId : undefined}
      aria-expanded={here ? expanded : undefined}
      onClick={() => here ? setExpanded(value => !value) : navigate(key)}>
      <Icon size={18} aria-hidden="true"/><span className="kdr-tx">{text}</span>
      {here && <ChevronDown className="kw-chevron" size={15} aria-hidden="true"/>}
    </button>;
  };
  return <nav className="kdr-rail kw-rail no-print" aria-label={label}
    data-folded={folded || undefined} data-resizing={resizing || undefined}>
    <div className="kw-logo">
      <button type="button" data-kdn-bare onClick={() => navigate("home")} aria-label="KDTIME 홈" title="홈">
        <CampusMark inverse/><strong>KDTIME</strong>
      </button>
      <button type="button" data-kdn-bare className="ln-rail-toggle" aria-controls={listId} aria-expanded={!folded}
        aria-label={toggleText} title={toggleText} onClick={onToggle}><Toggle size={18} aria-hidden="true"/></button>
    </div>
    {search && <button type="button" className="kw-search" data-kdn-bare title="학생·메뉴 찾기 (Ctrl K)" aria-label="학생·메뉴 찾기 (Ctrl K)" onClick={search}>
      <Search size={16} aria-hidden="true"/><span>학생·메뉴 찾기</span><kbd>Ctrl K</kbd>
    </button>}
    <div className="kw-tree">
      {(index < 0 ? items : items.slice(0, index)).map(renderSection)}
      {renderSection(active)}
      <div ref={list} id={listId} className="kdr-scroll" hidden={!expanded}>{children}</div>
      {index >= 0 && items.slice(index + 1).map(renderSection)}
    </div>
    {footer && <div className="kdr-foot">{footer}</div>}
  </nav>;
}
