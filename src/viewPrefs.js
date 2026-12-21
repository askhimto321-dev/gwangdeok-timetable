// 보기 설정(시안 4): 글자 크기 · 표 줄 간격 · 대비 높이기. 이 기기에만 저장하고, 화면 맨 바깥(html)에 표시를 달아
// uiMode.js의 CSS가 사이트 전체에 적용합니다. 인쇄물에는 영향을 주지 않습니다.
const KEY = "kd_view_prefs_v1";
export const FONT_SCALES = [["normal", "보통", "본문 14px"], ["large", "크게", "본문 15~16px"], ["xlarge", "아주 크게", "본문 17~18px"]];
export const DENSITIES = [["normal", "보통", "읽기 편하게"], ["compact", "촘촘", "한 화면에 많이"]];
// 머리 띠(DetailHero) 모양: 기본 띠 + 미래 도시(FUI·사이버펑크) 시안들
export const HERO_STYLES = [["hud", "HUD 청록"], ["hud-print", "HUD 청사진"], ["hud-silver", "HUD 실버"], ["hud-ice", "HUD 아이스"], ["hud-tone", "HUD 뜻 색"], ["hud-amber", "HUD 앰버"], ["band", "기본 띠"], ["terminal", "터미널"]];
// 글꼴: 둥근 글꼴(나눔스퀘어라운드, 많은 사이트가 쓰는 둥근 고딕) · 기본(Pretendard)
export const FONT_FACES = [["pretendard", "기본 글꼴"], ["round", "둥근 글꼴"]];
export const DEFAULT_VIEW_PREFS = { font: "normal", density: "normal", contrast: false, hero: "hud", face: "pretendard" };

export function normalizeViewPrefs(value = {}) {
  return {
    font: FONT_SCALES.some(([key]) => key === value?.font) ? value.font : "normal",
    density: DENSITIES.some(([key]) => key === value?.density) ? value.density : "normal",
    contrast: !!value?.contrast,
    hero: HERO_STYLES.some(([key]) => key === value?.hero) ? value.hero : "hud",
    face: FONT_FACES.some(([key]) => key === value?.face) ? value.face : DEFAULT_VIEW_PREFS.face,
  };
}
export function readViewPrefs() {
  try { return normalizeViewPrefs(JSON.parse(localStorage.getItem(KEY) || "{}")); } catch { return { ...DEFAULT_VIEW_PREFS }; }
}
export function applyViewPrefs(prefs = readViewPrefs()) {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  root.dataset.kdFont = prefs.font;
  root.dataset.kdDensity = prefs.density;
  if (prefs.contrast) root.dataset.kdContrast = "high"; else delete root.dataset.kdContrast;
  if (prefs.hero && prefs.hero !== "band") root.dataset.kdHero = prefs.hero; else delete root.dataset.kdHero;
  root.dataset.kdFace = prefs.face || DEFAULT_VIEW_PREFS.face;
}
export function saveViewPrefs(next) {
  const prefs = normalizeViewPrefs(next);
  try { localStorage.setItem(KEY, JSON.stringify(prefs)); } catch { /* 저장 못 해도 이번 화면에는 적용 */ }
  applyViewPrefs(prefs);
  return prefs;
}
