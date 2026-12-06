// 새 UI 업무 화면의 왼쪽 메뉴(성적·진학 / 선생님 ZONE / 관리자에서 같이 씁니다).
// - 묶음(수업·평가 등)마다 이름과 여백·가는 선으로 나누고, 메뉴 이름은 늘 보입니다.
// - 메뉴 옆 표시 4가지: 새 알림 수(cnt) · 마감(D-n) · 최근 작업(시계) · 새로 바뀐 기능(N). 맨 아래에 뜻을 적어 둡니다.
// - 넓은 화면(761px 이상)에서만 보이고, 폰에서는 원래 위쪽 탭을 그대로 씁니다(CSS).
import React from "react";
import { ArrowUpRight, Clock } from "lucide-react";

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
      const bottom = nav ? Math.max(0, nav.getBoundingClientRect().bottom) : 68;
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

export default function WorkRail({ label = "메뉴", groups = [], footer = null, legend = true }) {
  useRailTop();
  const shown = groups.map(group => ({ ...group, items: (group.items || []).filter(Boolean) })).filter(group => group.items.length);
  const used = new Set(shown.flatMap(group => group.items.map(item => (item.badge && typeof item.badge === "object" ? item.badge.kind : item.badge ? "cnt" : ""))).filter(Boolean));
  return <nav className="kdr-rail no-print" aria-label={label}>
    <div className="kdr-scroll">
      {shown.map((group, index) => <div key={group.label || `g${index}`} className={`kdr-group${group.label ? "" : " is-plain"}`} role="group" aria-label={group.label || undefined}>
        {group.label && <h4 className="kdr-h">{group.label}</h4>}
        {group.items.map(item => <button key={item.key} type="button" data-kdn-bare className={`kdr-item${item.external ? " is-ext" : ""}`} aria-current={item.active ? "page" : undefined}
          title={item.title || (item.external ? `${item.label} · ${item.external}(으)로 이동` : item.label)} onClick={() => openItem(item)} onMouseEnter={item.onHover} onFocus={item.onHover}>
          <span className="kdr-ic" aria-hidden="true">{item.icon}</span>
          <span className="kdr-tx">{item.label}</span>
          {item.external && !item.badge ? <ArrowUpRight className="kdr-ext" size={14} aria-label="다른 메뉴로 이동" /> : null}
          <RailBadge badge={item.badge} />
        </button>)}
      </div>)}
      {footer && <div className="kdr-foot">{footer}</div>}
      {legend && used.size > 0 && <div className="kdr-legend" aria-label="표시 뜻">
        {used.has("cnt") && <span><RailBadge badge={{ kind: "cnt", value: 2 }} />새 알림</span>}
        {used.has("dday") && <span><RailBadge badge={{ kind: "dday", value: "D-1" }} />마감</span>}
        {used.has("recent") && <span><RailBadge badge={{ kind: "recent" }} />최근</span>}
        {used.has("new") && <span><RailBadge badge={{ kind: "new" }} />새 기능</span>}
        {used.has("dot") && <span><RailBadge badge={{ kind: "dot" }} />확인 필요</span>}
      </div>}
    </div>
  </nav>;
}
