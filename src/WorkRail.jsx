// 새 UI 업무 화면의 왼쪽 메뉴(성적·진학 / 선생님 ZONE / 관리자에서 같이 씁니다).
// - 라이트(NEW)에서는 아이콘만 남길 수 있습니다. 각 버튼을 가리키거나 키보드로 탭하면 이름을 보여 줍니다.
// - 메뉴 옆 표시 4가지: 새 알림 수(cnt) · 마감(D-n) · 최근 작업(시계) · 새로 바뀐 기능(N). 라이트(NEW)에서는 메뉴에서 직접 설명을 확인합니다.
// - 넓은 화면(761px 이상)에서만 보이고, 폰에서는 원래 위쪽 탭을 그대로 씁니다(CSS).
import React from "react";
import { ArrowUpRight, Clock, PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { getUiMode } from "./uiMode.js";
import WorkspaceRail, { WorkspaceNavigation } from "./WorkspaceRail.jsx";
export { WorkspaceNavigation };

function createMediaHook(query) {
  const media = typeof window !== "undefined" && window.matchMedia?.(query);
  function subscribe(update) {
    media?.addEventListener?.("change", update);
    return () => media?.removeEventListener?.("change", update);
  }
  const matches = () => !!media?.matches;
  return function useMedia() {
    return React.useSyncExternalStore(subscribe, matches, () => false);
  };
}
export const useDesktopRail = createMediaHook("(min-width: 1024px)");
const useNarrowRail = createMediaHook("(1024px <= width < 1180px)");
const railPreference = "kd_light_new_rail_collapsed";

function readRailPreference() {
  try { return localStorage.getItem(railPreference) === "1"; }
  catch { return false; }
}

export function RailBadge({ badge }) {
  if (!badge) return null;
  const { kind, value, title } = typeof badge === "object" ? badge : { kind: "cnt", value: badge };
  if (kind === "dot") return <span className="kdr-b dot" title={title || "확인 필요"} aria-label={title || "확인 필요"} />;
  if (kind === "recent") return <span className="kdr-b rec" title={title || "최근 작업"} aria-label={title || "최근 작업"}><Clock size={13} strokeWidth={2.4} aria-hidden="true" /></span>;
  if (kind === "new") return <span className="kdr-b new" title={title || "새로 바뀐 기능"} aria-label={title || "새 기능"}>N</span>;
  if (kind === "dday") {
    const days = Number(String(value).replace(/[^0-9]/g, ""));
    const hot = ["D-DAY", "오늘"].includes(String(value)) || (Number.isFinite(days) && days <= 3);
    return <span className={`kdr-b dd${hot ? " hot" : ""}`} title={title || "마감"}>{value}</span>;
  }
  if (!Number(value)) return null;
  return <span className="kdr-b cnt" title={title || "새 알림"}>{Number(value) > 99 ? "99+" : value}</span>;
}

// 위쪽 메뉴 아래부터 시작하도록 높이를 재서 --kdr-top 으로 넘깁니다.
function useRailTop() {
  React.useEffect(() => {
    const root = document.documentElement;
    const update = () => {
      const nav = document.querySelector(".kdn-top-nav");
      // getBoundingClientRect에는 큰 글자 보기의 #root 배율이 반영돼 있다.
      const rect = nav?.getBoundingClientRect();
      const scale = nav?.currentCSSZoom || (rect?.height && nav.offsetHeight ? rect.height / nav.offsetHeight : 1);
      const bottom = rect ? Math.max(0, rect.bottom / scale) : 68;
      root.style.setProperty("--kdr-top", `${Math.round(bottom)}px`);
    };
    update();
    window.addEventListener("resize", update);
    window.addEventListener("scroll", update, { passive: true });
    const nav = document.querySelector(".kdn-top-nav");
    const resize = typeof ResizeObserver !== "undefined" && nav ? new ResizeObserver(update) : null;
    resize?.observe(nav);
    return () => { window.removeEventListener("resize", update); window.removeEventListener("scroll", update); resize?.disconnect(); };
  }, []);
}

// 메뉴를 바꾸면 새 화면을 맨 위부터 보여 줘요(이전 화면의 스크롤 위치에서 시작하지 않게).
function openItem(item) {
  item.onClick?.();
  if (typeof window !== "undefined" && window.scrollY > 0) window.scrollTo({ top: 0, behavior: "auto" });
}

export default function WorkRail({ label = "메뉴", compact = false, groups = [], footer = null, legend = true }) {
  useRailTop();
  const navigation = React.useContext(WorkspaceNavigation);
  const canFold = getUiMode() === "light-new";
  const [preference, setFolded] = React.useState(readRailPreference);
  const activeItem = groups.flatMap(group => group.items || []).find(item => item?.active)?.key;
  // 바로가기가 있는 홈과 작성 화면에서는 임시로 폭을 넓힌다. 사용자가 선택한 다른 업무의 메뉴 너비는 유지한다.
  const autoFold = navigation?.current === "home" || (navigation?.current === "teacherZone" && activeItem === "records");
  const [showInFocus, setShowInFocus] = React.useState(false);
  React.useEffect(() => { if (!autoFold) setShowInFocus(false); }, [autoFold]);
  // 좁은 PC에서는 업무를 고르면 보조 메뉴만 닫는다. 넓은 화면의 설정은 바꾸지 않는다.
  const narrow = useNarrowRail() && !!navigation;
  const [dismissed, setDismissed] = React.useState(!narrow || preference);
  React.useEffect(() => { if (!narrow) setDismissed(true); }, [narrow]);
  const folded = autoFold ? !showInFocus : narrow ? dismissed : (navigation || canFold) && preference;
  function closePanel() {
    setDismissed(true);
    setShowInFocus(false);
  }
  React.useEffect(() => {
    if (!narrow || folded) return;
    const outside = event => { if (!event.target.closest?.(".kw-rail")) closePanel(); };
    const escape = event => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      if (document.activeElement?.closest(".kw-tasks")) document.querySelector(".kw-fold")?.focus();
      closePanel();
    };
    document.addEventListener("pointerdown", outside, true);
    document.addEventListener("focusin", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside, true);
      document.removeEventListener("focusin", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [narrow, folded]);
  const [resizing, setResizing] = React.useState(false);
  React.useEffect(() => {
    if (!resizing) return;
    const finish = window.setTimeout(() => setResizing(false), 240);
    return () => window.clearTimeout(finish);
  }, [resizing, folded]);
  const listId = React.useId();
  const toggleLabel = folded ? "메뉴 펼치기" : "메뉴 접기";
  const ToggleIcon = folded ? PanelLeftOpen : PanelLeftClose;
  function toggleRail() {
    setResizing(true);
    if (autoFold) { setShowInFocus(folded); return; }
    if (narrow) { setDismissed(!folded); return; }
    setFolded(!folded);
    try { localStorage.setItem(railPreference, folded ? "0" : "1"); }
    catch { /* 설정을 저장할 수 없어도 현재 화면에서는 접고 펼칠 수 있습니다. */ }
  }
  const shown = groups.map(group => ({ ...group, items: (group.items || []).filter(Boolean) })).filter(group => group.items.length);
  const used = new Set(shown.flatMap(group => group.items.map(item => (item.badge && typeof item.badge === "object" ? item.badge.kind : item.badge ? "cnt" : ""))).filter(Boolean));
  const heading = label.replace(/ 메뉴$/, "");
  const entries = shown.flatMap(group => group.items);
  const unified = !!navigation;
  // 홈과 선생님 ZONE의 같은 목적지 바로가기는 주 메뉴에 이미 있다.
  const visibleGroups = unified ? shown.map(group => ({ ...group, items: group.items.filter(item =>
    !(navigation.current === "home" && ["home", "timetable"].includes(item.key)) &&
    !(navigation.current === "teacherZone" && item.key === "minimum")
  ) })).filter(group => group.items.length) : shown;
  const workGroups = visibleGroups.map((group, index) => <div key={group.label || `g${index}`} className={`kdr-group${group.label ? "" : " is-plain"}`} role="group" aria-label={group.label || undefined}>
    {group.label && <h4 className="kdr-h">{group.label}</h4>}
    {group.items.map(item => <button key={item.key} type="button" data-kdn-bare className={`kdr-item${item.external ? " is-ext" : ""}`} aria-current={item.active ? "page" : undefined}
      title={item.title || (item.external ? `${item.label} · ${item.external}(으)로 이동` : item.label)}
      onClick={() => { if (narrow) closePanel(); openItem(item); }} onMouseEnter={item.onHover} onFocus={item.onHover}>
      <span className="kdr-ic" aria-hidden="true">{item.icon}</span>
      <span className="kdr-tx">{item.label}</span>
      {item.external && !item.badge ? <ArrowUpRight className="kdr-ext" size={14} aria-label="다른 메뉴로 이동" /> : null}
      <RailBadge badge={item.badge} />
    </button>)}
  </div>);
  if (unified) return <WorkspaceRail key={navigation.current} navigation={navigation} label={label} activeItem={activeItem}
    folded={folded} resizing={resizing} onToggle={toggleRail} listId={listId} footer={footer}>
    {workGroups}
  </WorkspaceRail>;
  return <>
    {compact && <label className="ln-work-menu no-print">
      <span>{label.replace(/ 메뉴$/, "")}</span>
      <select aria-label={label} value={entries.find(item => item.active)?.key || ""}
        onChange={event => { const item = entries.find(i => i.key === event.target.value); if (item) openItem(item); }}>
        <option value="" disabled>메뉴 선택</option>
        {shown.map(group => <optgroup key={group.label || "main"} label={group.label || "바로가기"}>
          {group.items.map(item => <option key={item.key} value={item.key}>{item.label}</option>)}
        </optgroup>)}
      </select>
    </label>}
    <nav className="kdr-rail no-print" aria-label={label} data-folded={folded || undefined} data-resizing={resizing || undefined}>
    {canFold && <button className="ln-rail-toggle" type="button" data-kdn-bare
      aria-controls={listId} aria-expanded={!folded} aria-label={toggleLabel} title={toggleLabel} onClick={toggleRail}>
      <span>{heading}</span>
      <ToggleIcon size={19} aria-hidden="true" />
    </button>}
    <div className="kdr-scroll" id={listId} style={canFold ? { "--ln-rail-count": Math.max(12, entries.length) } : undefined}>
      {workGroups}
      {footer && <div className="kdr-foot">{footer}</div>}
      {legend && !canFold && used.size > 0 && <div className="kdr-legend" aria-label="표시 뜻">
        {used.has("cnt") && <span><RailBadge badge={{ kind: "cnt", value: 2 }} />새 알림</span>}
        {used.has("dday") && <span><RailBadge badge={{ kind: "dday", value: "D-1" }} />마감</span>}
        {used.has("recent") && <span><RailBadge badge={{ kind: "recent" }} />최근</span>}
        {used.has("new") && <span><RailBadge badge={{ kind: "new" }} />새 기능</span>}
        {used.has("dot") && <span><RailBadge badge={{ kind: "dot" }} />확인 필요</span>}
      </div>}
    </div>
  </nav></>;
}
