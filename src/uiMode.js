import { convertHasSheet } from "./hasFlags.js";
import { isPrintOnly, mapScreenBlocks } from "./printStyles.js";

/* 화면 모드(라이트(NEW) / 다크) 선택과 색 변환 엔진.

   이 앱의 색은 대부분 컴포넌트마다 인라인 style 객체에 직접 적힌 hex 값(4천 개 이상)이라
   화면을 하나씩 고치는 대신, 색이 쓰이는 "역할"(배경 · 글자 · 테두리 · 그래픽)을 보고
   한 곳에서 일괄 변환합니다.
   - 인라인 style · <style> 문자열 · SVG fill/stroke: src/kdjsx/의 JSX 런타임이 렌더 직전에 변환
   - .css 파일: 문서에 붙은 스타일시트 규칙을 CSSOM으로 한 번 변환 (나중에 붙는 시트도 감시)
   '기존 UI'(classic)를 고르면 아무것도 바꾸지 않으므로 이전 화면과 완전히 같습니다. */

// 모드는 같은 브라우저에서 로그인 전후에 공통으로 사용합니다.
export const UI_MODES = [
  { key: "light-new", label: "라이트(NEW)", short: "라이트(NEW)" },
  { key: "dark", label: "다크 모드", short: "다크" },
];
const STORAGE_KEY = "kd_ui_mode";
const DEFAULT_MIGRATION_KEY = "kd_ui_mode_default_v2";
export const DEFAULT_UI_MODE = "light-new";

function saveMode(storage, mode) {
  // 모드 저장에 실패하면 전환 완료로 표시하지 않습니다.
  storage.setItem(STORAGE_KEY, mode);
  if (storage.getItem(DEFAULT_MIGRATION_KEY) !== DEFAULT_UI_MODE) {
    storage.setItem(DEFAULT_MIGRATION_KEY, DEFAULT_UI_MODE);
  }
}

function readStoredMode() {
  try {
    const storage = globalThis.localStorage;
    if (!storage) return DEFAULT_UI_MODE;
    // 이전 버전이 저장한 라이트·다크도 최초 한 번만 전환합니다.
    // 지원 중인 선택은 그대로 유지합니다. 구 라이트로 다시 바꿨던 기기도 새 화면으로 옮깁니다.
    if (storage.getItem(DEFAULT_MIGRATION_KEY) === DEFAULT_UI_MODE) {
      const value = storage.getItem(STORAGE_KEY);
      if (UI_MODES.some(mode => mode.key === value)) return value;
    }
    saveMode(storage, DEFAULT_UI_MODE);
  } catch { /* localStorage unavailable */ }
  return DEFAULT_UI_MODE;
}

// 페이지를 여는 순간 한 번 정해지고, 바꿀 때는 저장 후 새로고침합니다. 화면 전체(모듈 상수 스타일,
// 이미 붙은 CSS 규칙 포함)가 같은 모드로 다시 그려져야 섞이지 않기 때문입니다.
const ACTIVE_MODE = typeof window === "undefined" ? "classic" : readStoredMode();

export function getUiMode() { return ACTIVE_MODE; }
export function isNewUi(mode = ACTIVE_MODE) { return mode !== "classic"; }

export function setUiMode(next) {
  if (!UI_MODES.some(mode => mode.key === next) || next === ACTIVE_MODE) return;
  try { saveMode(globalThis.localStorage, next); } catch { return; }
  window.location.reload();
}

/* ---------- 색 계산 (sRGB ↔ OKLab/OKLCH) ---------- */

const NAMED = { white: [255, 255, 255, 1], black: [0, 0, 0, 1] };

function parseColor(token) {
  const t = token.trim().toLowerCase();
  if (NAMED[t]) return NAMED[t];
  if (t[0] === "#") {
    let h = t.slice(1);
    if (h.length === 3 || h.length === 4) h = h.split("").map(c => c + c).join("");
    if (h.length !== 6 && h.length !== 8) return null;
    const n = [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16));
    const a = h.length === 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1;
    return n.some(Number.isNaN) ? null : [...n, a];
  }
  const m = t.match(/^rgba?\(([^)]*)\)$/);
  if (!m) return null;
  const parts = m[1].split(/[\s,/]+/).filter(Boolean);
  if (parts.length < 3) return null;
  const rgb = parts.slice(0, 3).map(p => p.endsWith("%") ? parseFloat(p) * 2.55 : parseFloat(p));
  let a = parts[3] == null ? 1 : parts[3].endsWith("%") ? parseFloat(parts[3]) / 100 : parseFloat(parts[3]);
  if (rgb.some(Number.isNaN) || Number.isNaN(a)) return null;
  return [...rgb, a];
}

const toLinear = c => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
const fromLinear = c => { const v = c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055; return Math.round(Math.min(1, Math.max(0, v)) * 255); };

function rgbToOklch([r, g, b]) {
  const [lr, lg, lb] = [toLinear(r), toLinear(g), toLinear(b)];
  const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
  const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
  const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return [L, Math.hypot(A, B), Math.atan2(B, A)];
}

function oklchToRgb([L, C, H]) {
  // 색역 밖이면 채도를 줄여 맞춥니다(밝기 유지).
  for (let c = C; ; c *= 0.85) {
    const A = c * Math.cos(H), B = c * Math.sin(H);
    const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3;
    const m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3;
    const s = (L - 0.0894841775 * A - 1.291485548 * B) ** 3;
    const lin = [
      4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
      -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
      -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
    ];
    if (c < 0.002 || lin.every(v => v >= -0.0005 && v <= 1.0005)) return lin.map(fromLinear);
  }
}

const hex = n => n.toString(16).padStart(2, "0");
function formatColor([r, g, b], a) {
  if (a >= 0.999) return `#${hex(r)}${hex(g)}${hex(b)}`;
  return `rgba(${r}, ${g}, ${b}, ${+a.toFixed(3)})`;
}

/* ---------- 새 UI 팔레트 ---------- */

// 새 UI(다크·라이트 공통)에서 기존 브랜드 색을 새 색으로 바꾸는 표. 값은 '라이트 기준'이고,
// 다크 모드에서는 이 결과에 다시 역할별 다크 변환이 적용됩니다.
const NEW_UI_SWAPS = {
  "#faf8f3": "#f4f5f8", // 페이지 바탕(따뜻한 미색 → 중립)
  "#2b2620": "#1f2430", // 기본 글자색
  "#3d5c3a": "#cf4a12", // 기존 초록 강조색 → 새 주황 강조색
  "#eaf0e8": "#fff0e6",
  "#9a3412": "#cf4a12", // 브랜드 테라코타 → 새 주황
  "#7a290d": "#a83a0c",
  "#fff4e9": "#fff0e6",
  "#c36e3e": "#ef8a55",
};
// 그래파이트에서는 화면의 깊이는 무채색 명도로, 작업 선택은 연두색으로 구분한다.
// 차트와 점검 상태에 쓰이는 실제 색은 아래의 밝기 보정만 거친다.
const GRAPHITE = {
  page: "#151516", surface: "#202122", raised: "#292b2c", line: "#393b3e", edge: "#4a4d4f",
  ink: "#f2f3ed", dim: "#babdbd", accent: "#c4e59d", onAccent: "#1e2814", selected: "#354233",
};
function graphiteColor(key, role) {
  if (role === "bg") {
    if (key === "#faf8f3") return GRAPHITE.page;
    if (key === "#ffffff") return GRAPHITE.surface;
    if (key === "#eaf0e8") return GRAPHITE.selected;
    if (key === "#3d5c3a") return "#395434"; // 기존 흰색 글자가 있는 채움
  }
  if (role === "text") {
    if (key === "#2b2620") return GRAPHITE.ink;
    if (key === "#3d5c3a") return GRAPHITE.accent;
  }
  if (role === "graphic" && key === "#3d5c3a") return GRAPHITE.accent;
  if (role === "border" && key === "#3d5c3a") return "#779367";
  return null;
}

function swapKey(rgb, a) { return a >= 0.999 ? formatColor(rgb, 1) : null; }

// 다크 모드: 역할별 밝기 재배치. L/C는 OKLCH 기준(0~1).
function darkMap(role, [L, C, H]) {
  if (role === "bg") {
    if (L >= 0.8 && C < 0.028) return [0.248 + (1 - L) * 0.72, 0.003, 230 * Math.PI / 180];
    if (L >= 0.8) return [0.245 + (1 - L) * 0.85, Math.min(C * 1.4, 0.06), H];
    if (L >= 0.55) return [0.4 + (0.8 - L) * 0.4, C * 0.9, H];
    if (C < 0.03 && L < 0.42) return [0.42, C, H];
    return [L, C, H];
  }
  if (role === "text") {
    // 핵심 글자(진한 잉크)는 거의 흰색으로, 보조 글자(중간 회색)도 어두운 바탕에서 또렷한 밝은 회색으로.
    if (L < 0.45) return [C > 0.04 ? 0.86 : 0.965, C > 0.04 ? Math.min(C, 0.16) : C, H];
    if (L < 0.7) return [0.9 - (L - 0.45) * 0.36, C > 0.04 ? Math.min(C, 0.16) : C, H];
    return [L, C, H];
  }
  if (role === "border") {
    // 밝은 표의 가로·세로선은 카드와 같은 색조의 회색을 사용한다.
    if (L >= 0.75) return C < 0.035 ? [0.34 + (1 - L) * 0.23, 0.005, 245 * Math.PI / 180] : [0.36 + (1 - L) * 0.3, C * 0.8, H];
    if (C < 0.03 && L < 0.45) return [0.5, C, H];
    return [L, C, H];
  }
  // graphic(SVG 채우기·선): 아주 밝은 면만 어둡게, 진한 회색 선은 밝게.
  if (L >= 0.85) return darkMap("bg", [L, C, H]);
  if (C < 0.03 && L < 0.4) return darkMap("text", [L, C, H]);
  return [L, C, H];
}

// 라이트 모드: 따뜻한 미색 계열 바탕을 중립 회색으로만 정리합니다.
function lightMap(role, [L, C, H]) {
  // 미색(따뜻한 회백색)만 중립으로 바꾸고, 파랑·초록 같은 옅은 색 바탕은 그대로 둡니다.
  // 라이트 모드의 아주 옅은 테두리(흰 바탕 위에서 거의 안 보이는 선)는 한 단계 진하게 해서 상자 경계를 드러냅니다.
  if (role === "border" && L >= 0.86 && L <= 0.975 && C < 0.05) return [0.86 + (L - 0.86) * 0.45, C < 0.015 ? Math.min(C, 0.006) : C, C < 0.015 ? 4.4 : H];
  if ((role === "bg" || role === "border") && L >= 0.88 && C < 0.015) return [L, Math.min(C, 0.004), 4.4];
  if (role === "text" && L < 0.5 && C < 0.03) return [L, Math.min(C, 0.012), 4.4];
  // 흰 바탕 위 옅은 회색 보조 글자(학년·학기 칩, 비활성 탭, 안내 문구)는 대비 4.5:1 이상이 되도록 한 단계 진하게.
  if (role === "text" && C < 0.05 && L >= 0.5 && L < 0.78) return [0.47 + (L - 0.5) * 0.12, Math.min(C, 0.02), C < 0.015 ? 4.4 : H];
  return [L, C, H];
}

const colorCache = new Map();
export function mapColor(token, role, mode = ACTIVE_MODE) {
  if (mode === "classic") return token;
  const cacheKey = `${mode}|${role}|${token}`;
  const cached = colorCache.get(cacheKey);
  if (cached !== undefined) return cached;
  let result = token;
  const parsed = parseColor(token);
  if (parsed && parsed[3] > 0.02) {
    let rgb = parsed.slice(0, 3), a = parsed[3];
    const key = swapKey(rgb, a);
    const graphite = mode === "dark" && graphiteColor(key, role);
    if (graphite) {
      result = graphite;
    } else {
      const swap = NEW_UI_SWAPS[key];
      if (swap) rgb = parseColor(swap).slice(0, 3);
      const lch = rgbToOklch(rgb);
      result = formatColor(oklchToRgb(mode === "dark" ? darkMap(role, lch) : lightMap(role, lch)), a);
    }
  }
  colorCache.set(cacheKey, result);
  return result;
}

const COLOR_TOKEN = /#[0-9a-fA-F]{3,8}\b|rgba?\([^)]*\)|\b(?:white|black)\b/g;
export function mapColorsInValue(value, role, mode = ACTIVE_MODE) {
  if (mode === "classic" || typeof value !== "string") return value;
  return value.replace(COLOR_TOKEN, token => mapColor(token, role, mode));
}

/* ---------- 스타일 속성 → 역할 ---------- */

// 새 UI 본문 서체: 둥근 서체는 작은 글씨에서 뭉개져 보여, 획이 또렷한 Pretendard를 맨 앞에 둡니다
// (theme.css에 등록한 가변 서체입니다).
const NEW_UI_FONT = "'Pretendard'";
const propertyRoles = new Map();
function roleForProperty(name) {
  if (propertyRoles.has(name)) return propertyRoles.get(name);
  const role = classifyProperty(name);
  if (propertyRoles.size < 512) propertyRoles.set(name, role);
  return role;
}
function classifyProperty(name) {
  const p = name.toLowerCase().replace(/-/g, "");
  if (p === "color" || p === "caretcolor" || p === "textdecorationcolor" || p === "webkittextfillcolor") return "text";
  if (p.startsWith("background")) return "bg";
  if (p.startsWith("border") || p.startsWith("outline")) return p.includes("radius") || p.includes("width") || p.includes("style") || p.includes("collapse") || p.includes("spacing") || p.includes("image") ? null : "border";
  if (p === "fill" || p === "stroke" || p === "stopcolor" || p === "floodcolor") return "graphic";
  return null;
}

function mapFontFamily(value, mode) {
  if (mode === "classic" || typeof value !== "string" || !/KDRound/.test(value) || /^\s*'?Pretendard/.test(value)) return value;
  return `${NEW_UI_FONT},${value}`;
}

/* 강조 요소 통일: 새 UI에서는 '흰 글자 + 진한 채움' 요소(주요 버튼 · 선택된 탭 · 활성 칩)를
   화면마다 제각각이던 파랑 · 초록 · 갈색 · 보라 대신 하나의 강조색(주황)으로 맞춥니다.
   빨강(경고)과 초록(충족)처럼 의미가 있는 상태색은 그대로 둡니다.
   그라데이션 배너(섹션 머리)는 강조색 대신 차분한 단색 패널로 바꿉니다. */
// 표와 명단의 각 행마다 같은 색의 명도·채도를 반복 계산하지 않는다.
const tones = new Map();
function toneFor(token) {
  if (typeof token !== "string") return null;
  if (tones.has(token)) return tones.get(token);
  const color = parseColor(token);
  const tone = color ? [...rgbToOklch(color), color[3]] : null;
  if (token.length <= 80 && tones.size < 512) tones.set(token, tone);
  return tone;
}
const isWhiteish = value => {
  const tone = toneFor(value);
  return !!tone && tone[3] > 0.9 && tone[0] > 0.92;
};
function emphasisKind(token) {
  const tone = toneFor(token);
  if (!tone || tone[3] < 0.9) return null;
  const [L, C, H] = tone;
  if (L < 0.18 || L > 0.66) return null;
  const hue = ((H * 180) / Math.PI + 360) % 360;
  const semanticRed = C >= 0.1 && (hue < 45 || hue > 345);
  const semanticGreen = C >= 0.08 && hue >= 120 && hue <= 185;
  if (semanticRed || semanticGreen) return null;
  return (hue >= 200 && hue <= 330) || C < 0.08 ? "accent" : null;
}
function emphasisFill(style) {
  if (!isWhiteish(style.color)) return null;
  const bg = style.background ?? style.backgroundColor ?? style.backgroundImage;
  if (typeof bg !== "string" || bg.includes("var(") || bg.includes("url(")) return null;
  const tokens = bg.match(COLOR_TOKEN) || [];
  if (!tokens.length || !tokens.every(token => emphasisKind(token))) return null;
  return /gradient/.test(bg) ? "panel" : "accent";
}

// 가독성: 새 UI에서는 9~11px처럼 너무 작은 글자를 한 단계 키웁니다(12.5px 이상은 그대로).
export function readableFontSize(value) {
  const px = typeof value === "number" ? value : (typeof value === "string" && /^\d+(\.\d+)?px$/.test(value.trim()) ? parseFloat(value) : null);
  if (px == null || px >= 12.5 || px <= 0) return value;
  const next = Math.max(11.5, Math.round((px + 1) * 2) / 2);
  return typeof value === "number" ? next : `${next}px`;
}

// 해상도 활용: 새 UI에서는 화면 너비용 컨테이너(1000~1300px 고정)를 넓은 모니터에서 최대 1440px까지 넓힙니다.
export function wideMaxWidth(value) {
  if (typeof value !== "number" || value < 1000 || value > 1300) return value;
  return "min(1440px, calc(100vw - 48px))";
}

const styleCaches = { light: new WeakMap(), 'light-new': new WeakMap(), dark: new WeakMap() };
/* 라이트 모드 깊이감: 흰 바탕 + 테두리 + 둥근 모서리(14px 이상)인 '카드'에 아주 옅은 그림자를 더해
   바탕과 카드가 평평하게 붙어 보이지 않게 합니다(이미 그림자가 있으면 그대로). */
const LIGHT_CARD_SHADOW = "0 1px 2px rgba(20,24,33,.04), 0 6px 20px rgba(20,24,33,.05)";
function lightCardShadow(style) {
  if (style.boxShadow || (pxOf(style.borderRadius) ?? 0) < 14) return style;
  const bg = style.background ?? style.backgroundColor;
  if (typeof bg !== "string" || !isWhiteish(bg) || !hasVisibleBorder(style)) return style;
  return { ...style, boxShadow: LIGHT_CARD_SHADOW };
}
/* 밝은 배경에 쓰는 작은 회색 제목은 본문보다 굵게 유지한다. */
export function softenType(style, mode = ACTIVE_MODE) {
  const weight = Number(style.fontWeight);
  if (!weight || weight < 650) return style;
  const size = pxOf(style.fontSize);
  if (size != null && size >= 18) return style;
  let next = weight >= 850 ? 750 : weight;
  const color = toneFor(style.color);
  if (color && color[3] > 0.5) {
    const [L, C] = color;
    if (L >= 0.42 && L <= 0.78 && C < 0.06) next = mode === "light-new" ? 600 : 500;
  }
  return next === weight ? style : { ...style, fontWeight: next };
}
export function mapStyleObject(style, mode = ACTIVE_MODE) {
  if (mode === "classic" || !style || typeof style !== "object") return style;
  const styleCache = styleCaches[mode] ?? styleCaches.light;
  const cached = styleCache.get(style);
  if (cached) return cached;
  const shaped = softenType(mode === "light" || mode === "light-new" ? lightCardShadow(style) : style, mode);
  const result = mapStyleColors(shaped, mode);
  // 화면 글자는 13px 아래로 내려가지 않게(11~12.5px 이름표·설명). 10px 안팎의 인쇄용 아주 작은 글자는 한 단계만 키워요.
  const raw = typeof result.fontSize === "number" ? result.fontSize : null;
  const size = raw != null && raw >= 11 && raw < 13 ? 13 : readableFontSize(result.fontSize);
  const width = wideMaxWidth(result.maxWidth);
  // 작은 글자(16px 미만)는 굵기 700까지 · 자간 좁히기 없음: 윈도우 화면에서 아주 굵은 작은 한글이 뭉개져 보여서
  const px = typeof size === "number" ? size : (typeof size === "string" && /^\d+(\.\d+)?px$/.test(size) ? parseFloat(size) : null);
  const small = px != null && px < 16;
  const weight = small && Number(result.fontWeight) > 700 ? 700 : result.fontWeight;
  const spacing = small && typeof result.letterSpacing === "string" && /^-/.test(result.letterSpacing.trim()) ? "normal" : result.letterSpacing;
  const changed = size !== result.fontSize || width !== result.maxWidth || weight !== result.fontWeight || spacing !== result.letterSpacing;
  const finalStyle = changed ? { ...result, fontSize: size, maxWidth: width, ...(weight !== result.fontWeight ? { fontWeight: weight } : {}), ...(spacing !== result.letterSpacing ? { letterSpacing: spacing } : {}) } : result;
  styleCache.set(style, finalStyle);
  return finalStyle;
}

function mapStyleColors(style, mode) {
  const fill = emphasisFill(style);
  if (fill) {
    const out = { ...style };
    for (const key of ["background", "backgroundColor", "backgroundImage"]) if (key in out) out[key] = undefined;
    out.background = fill === "accent" ? "var(--kdn-accent)" : "var(--kdn-panel)";
    out.color = fill === "accent" ? "var(--kdn-accent-ink)" : "#ffffff";
    for (const key of Object.keys(out)) {
      if (typeof out[key] !== "string") continue;
      if (/^(border|outline)/.test(key) && roleForProperty(key)) {
        out[key] = out[key].replace(COLOR_TOKEN, token => emphasisKind(token) ? (fill === "accent" ? "var(--kdn-accent)" : "var(--kdn-panel)") : mapColor(token, "border", mode));
      } else if (key === "fontFamily") out[key] = mapFontFamily(out[key], mode);
      else if (key !== "background" && key !== "color" && roleForProperty(key)) out[key] = mapColorsInValue(out[key], roleForProperty(key), mode);
    }
    return out;
  }
  let out = null;
  for (const key of Object.keys(style)) {
    const value = style[key];
    if (typeof value !== "string") continue;
    let next = value;
    if (key === "fontFamily") next = mapFontFamily(value, mode);
    else {
      const role = roleForProperty(key);
      if (role) next = mapColorsInValue(value, role, mode);
    }
    if (next !== value) { out ??= { ...style }; out[key] = next; }
  }
  return out || style;
}

const cssTextCache = new Map();
export function mapCssText(css, mode = ACTIVE_MODE) {
  if (mode === "classic" || typeof css !== "string") return css;
  const cacheKey = `${mode}|${css}`;
  if (cssTextCache.has(cacheKey)) return cssTextCache.get(cacheKey);
  const result = mapScreenBlocks(css, block => block.replace(/([a-zA-Z-]+)(\s*:\s*)([^;{}]+)/g, (whole, prop, sep, value) => {
    if (prop.toLowerCase() === "font-family") return prop + sep + mapFontFamily(value, mode);
    if (prop.toLowerCase() === "font-size") return prop + sep + readableFontSize(value.trim());
    const role = roleForProperty(prop);
    return role ? prop + sep + mapColorsInValue(value, role, mode) : whole;
  }));
  if (cssTextCache.size > 200) cssTextCache.clear();
  cssTextCache.set(cacheKey, result);
  return result;
}

/* ---------- JSX props 변환 (src/kdjsx 런타임이 호출) ---------- */

const GRAPHIC_ATTRS = ["fill", "stroke", "stopColor", "floodColor"];
/* 표 가독성: 넓은 화면에서 표가 9~11px 글자로 남아 잘 안 보이던 문제. 표 전체 글자는 14px(열이 아주 많은
   '전체 열' 표는 12.5px)로, 칸마다 따로 작게 지정한 글자는 12.5px 이상으로 올립니다. 시간표 표는 칸이 좁아 제외합니다. */
const tableCache = new WeakMap();
function tableReadable(type, style, className = "") {
  if (/timetable/.test(className || "")) return style;
  const cached = tableCache.get(style);
  if (cached) return cached;
  const px = typeof style.fontSize === "number" ? style.fontSize : (typeof style.fontSize === "string" && /^\d+(\.\d+)?px$/.test(style.fontSize) ? parseFloat(style.fontSize) : null);
  let next = style;
  if (type === "table" && px != null && px < 13.5) next = { ...style, fontSize: px < 9.5 ? 12.5 : 14 };
  else if (type !== "table" && px != null && px < 12.5) next = { ...style, fontSize: 12.5 };
  tableCache.set(style, next);
  return next;
}
/* 버튼 경계: 새 UI에서 테두리도 채움도 없는(또는 흰색·옅은 회색 채움) 버튼은 바탕과 구분되지 않아
   눌러지는 요소인지 알기 어렵습니다. 크기(높이·좌우 여백)로 보아 '버튼 모양'인 것에만 1px 테두리를
   붙입니다. 글자 링크처럼 여백이 없는 버튼과 data-kdn-bare 표시가 있는 버튼은 그대로 둡니다. */
const pxOf = value => (typeof value === "number" ? value : typeof value === "string" && /^-?\d+(\.\d+)?px$/.test(value.trim()) ? parseFloat(value) : null);
function looksLikeControl(style) {
  if ((pxOf(style.minHeight) ?? 0) >= 26 || (pxOf(style.height) ?? 0) >= 26) return true;
  const pad = style.padding;
  if (typeof pad === "number") return pad >= 8;
  if (typeof pad === "string") { const parts = pad.trim().split(/\s+/); return (pxOf(parts[1] ?? parts[0]) ?? 0) >= 8; }
  return (pxOf(style.paddingLeft) ?? pxOf(style.paddingInline) ?? 0) >= 8;
}
function hasVisibleBorder(style) {
  for (const key of Object.keys(style)) {
    if (!/^border/.test(key) || /Radius$/.test(key) || key === "borderCollapse" || key === "borderSpacing") continue;
    const value = style[key];
    if (key === "border" && (value === 0 || /^(0(px)?|none)$/.test(String(value).trim()) || /transparent/.test(String(value)))) continue;
    if (style.borderColor === "transparent" && (key === "borderColor" || key === "borderWidth" || key === "borderStyle")) continue;
    if (value == null || value === "") continue;
    return true;
  }
  return false;
}
function plainBackground(style) {
  const bg = style.background ?? style.backgroundColor;
  if (bg == null || bg === "") return true;
  if (typeof bg !== "string") return false;
  const v = bg.trim();
  if (/^(transparent|none|inherit)$/.test(v) || /^var\(--kdn-(surface|surface-2|bg)/.test(v)) return true;
  if (/gradient|url\(/.test(v)) return false;
  const c = parseColor(v);
  if (!c) return false;
  if (c[3] < 0.1) return true;
  const [L, C] = rgbToOklch(c);
  return L >= 0.9 && C < 0.03;
}
const controlCache = new WeakMap();
export function withControlBorder(style) {
  if (!style || typeof style !== "object") return style;
  const cached = controlCache.get(style);
  if (cached) return cached;
  let out = style;
  if (!hasVisibleBorder(style) && plainBackground(style) && looksLikeControl(style)) {
    out = { ...style };
    if (out.borderColor === "transparent") out.borderColor = "var(--kdn-control-line)";
    else if (typeof out.border === "string" && /transparent/.test(out.border)) out.border = out.border.replace("transparent", "var(--kdn-control-line)");
    else out.border = "1px solid var(--kdn-control-line)";
  }
  controlCache.set(style, out);
  return out;
}
/* 인쇄용 종이 양식처럼 화면 모드와 상관없이 원래 색(흰 종이)으로 그려야 하는 부분은
   rawColors(() => <...>)로 감싸면 그 안에서 만들어지는 요소의 색을 변환하지 않습니다.
   (개발 서버는 JSX 런타임을 따로 묶어 이 모듈이 두 벌 생기므로 카운터는 globalThis에 둡니다.) */
const RAW_KEY = "__kdRawColorDepth";
export function rawColors(render) {
  globalThis[RAW_KEY] = (globalThis[RAW_KEY] || 0) + 1;
  try { return render(); } finally { globalThis[RAW_KEY] -= 1; }
}
export function mapElementProps(type, props, mode = ACTIVE_MODE) {
  if (mode === "classic" || globalThis[RAW_KEY] > 0 || !props) return props;
  let out = null;
  const set = (key, value) => { if (value !== props[key]) { out ??= { ...props }; out[key] = value; } };
  if (props.style && typeof props.style === "object" && (type === "table" || type === "td" || type === "th")) {
    const tuned = tableReadable(type, props.style, props.className);
    if (tuned !== props.style) props = { ...props, style: tuned };
  }
  if (props.style && typeof props.style === "object") {
    const base = type === "button" && !props["data-kdn-bare"] && !/^(menuitem|option)/.test(props.role || "") ? withControlBorder(props.style) : props.style;
    const mapped = mapStyleObject(base, mode);
    // 실제 HTML 요소에만 적용합니다. 컴포넌트에 전달되는 수치 props와 인쇄 양식은 그대로 둡니다.
    const size = typeof type === "string" ? steppedFontSize(mapped.fontSize, strongText(mapped.fontWeight, type)) : mapped.fontSize;
    set("style", size === mapped.fontSize ? mapped : { ...mapped, fontSize: size });
  }
  if (typeof type === "string") {
    if (type === "style" && !isPrintOnly(props.media) && typeof props.children === "string") set("children", mapCssText(props.children, mode));
    for (const attr of GRAPHIC_ATTRS) if (typeof props[attr] === "string") set(attr, mapColorsInValue(props[attr], "graphic", mode));
  } else if (typeof props.color === "string" && props.color !== "currentColor") {
    // lucide 아이콘 등 color prop으로 색을 받는 컴포넌트
    set("color", mapColorsInValue(props.color, "text", mode));
  }
  return out || props;
}

/* ---------- 문서 전체 적용 (main.jsx에서 1회 호출) ---------- */

const processedSheets = new WeakSet();
// 화면 글자 하한(13px): 인쇄용 규칙(@media print, 인쇄·용지 선택자)은 A4 배치가 깨지지 않게 그대로 둬요.
const PRINT_WORDS = /print|sheet|pdf|paper/i;
// '.no-print'(화면 전용 표시)는 인쇄용이 아니에요: 그 낱말을 빼고 인쇄·용지 선택자인지 봐요.
const PRINT_SELECTOR = { test: sel => PRINT_WORDS.test(String(sel || "").replace(/no-print/gi, "")) };
export function screenFontFloor(value) {
  const px = typeof value === "string" && /^\d+(\.\d+)?px$/.test(value.trim()) ? parseFloat(value) : null;
  return px != null && px > 0 && px < 13 ? "13px" : value;
}
// 글자 크기는 기존 값을 기본으로 두고, PC 업무 표 안에서만 CSS 변수가 하한을 지정합니다.
// 숫자 강조(14px 이상), 숨김(0px), 상대 단위 및 아이콘은 바꾸지 않습니다.
export function tableFontSize(value) {
  const px = pxOf(value);
  return px != null && px >= 8 && px < 14 ? `var(--kd-cell-size, ${px}px)` : value;
}
// PC 업무 화면의 글자 크기는 13·14·15·17·20·22·30 일곱 단계로 모읍니다. --s 변수는 넓은 화면에서만 정해 두어(dataType.css)
// 휴대폰과 인쇄물은 원래 크기를 그대로 씁니다. 시계처럼 34px보다 큰 숫자는 바꾸지 않습니다.
const TYPE_STEPS = [[13.3, 13], [14.3, 14], [15.8, 15], [18.6, 17], [20.9, 20], [26, 22], [34, 30]];
export function typeStep(px, strong = false) {
  if (!(px >= 13) || px > 34) return null;
  if (px > 15.8 && px <= 16.3 && !strong) return 15;
  return TYPE_STEPS.find(([max]) => px <= max)?.[1] ?? null;
}
// 표 안의 하한(--kd-cell-size)은 그대로 두고 그 안쪽 크기만 단계에 맞춥니다.
export function steppedFontSize(value, strong = false) {
  const sized = tableFontSize(value);
  if (typeof sized === "number") {
    const step = typeStep(sized, strong);
    return step && step !== sized ? `var(--s${step}, ${sized}px)` : sized;
  }
  if (typeof sized !== "string" || sized.includes("--s")) return sized;
  return sized.replace(/(\d+(?:\.\d+)?)px/, (all, n) => {
    const step = typeStep(Number(n), strong);
    return step && step !== Number(n) ? `var(--s${step}, ${all})` : all;
  });
}
const strongText = (weight, selector = "") => {
  const w = weight === "bold" ? 700 : Number(weight);
  return w ? w >= 650 : /(^|[\s>+~,(])(h[1-6]|b|strong)(?![\w-])[^\s>+~]*$/.test(selector.trim());
};
function tableFontRules(css) {
  return css.replace(/([\s;{]font(?:-size\s*:\s*|\s*:\s*[\w\s]*?\s*))(\d+(?:\.\d+)?px)\b/g, (all, prop, value, at) => {
    // 같은 묶음 안의 굵기와 선택자를 보고 제목인지 본문인지 가립니다.
    const open = css.lastIndexOf("{", at);
    const end = css.slice(at).search(/[{}]/);
    const from = Math.max(open, css.lastIndexOf("}", at));
    const selector = open < 0 ? "" : css.slice(Math.max(css.lastIndexOf("}", open), css.lastIndexOf("{", open - 1), css.lastIndexOf(";", open), css.lastIndexOf("*/", open)) + 1, open);
    const short = !prop.includes("-size");
    if (PRINT_SELECTOR.test(selector)) return short ? all : prop + tableFontSize(value);
    const weight = short ? prop.match(/\b(bold|\d{3})\b/)?.[1] : css.slice(from, end < 0 ? css.length : at + end).match(/font-weight\s*:\s*(\w+)/)?.[1];
    return prop + steppedFontSize(value, strongText(weight, selector));
  });
}
// 공통 새 UI CSS 안의 11~12.5px 글자도 13px로(인쇄·용지 규칙은 그대로)
// 규칙 하나: 16px 미만 글자에 800 이상 굵기 → 700, 음수 자간 → normal (인쇄용 규칙은 그대로)
function crispSmallText(style) {
  if (!style) return;
  const fs = style.getPropertyValue("font-size");
  const px = /^\d+(\.\d+)?px$/.test((fs || "").trim()) ? parseFloat(fs) : null;
  if (px == null || px >= 16) return;
  const w = Number(style.getPropertyValue("font-weight"));
  if (w > 700) style.setProperty("font-weight", "700", style.getPropertyPriority("font-weight"));
  const ls = style.getPropertyValue("letter-spacing");
  if (ls && /^-/.test(ls.trim())) style.setProperty("letter-spacing", "normal", style.getPropertyPriority("letter-spacing"));
}
function crispSharedText(css) {
  return css.replace(/([^{}]*)\{([^{}]*)\}/g, (all, sel, body) => {
    if (PRINT_SELECTOR.test(sel.replace(/\/\*[\s\S]*?\*\//g, ""))) return all;
    const m = body.match(/font-size:\s*(\d+(?:\.\d+)?)px/);
    if (!m || Number(m[1]) >= 16) return all;
    return `${sel}{${body.replace(/font-weight:\s*(\d{3})/g, (x, n) => (Number(n) > 700 ? "font-weight:700" : x)).replace(/letter-spacing:\s*-[^;!}]*/g, "letter-spacing:normal")}}`;
  });
}
function floorSharedFonts(css) {
  return css.replace(/([^{}]*)\{([^{}]*)\}/g, (all, sel, body) => (PRINT_SELECTOR.test(sel.replace(/\/\*[\s\S]*?\*\//g, "")) ? all : `${sel}{${body.replace(/font-size:\s*(\d+(?:\.\d+)?)px/g, (m, n) => (Number(n) >= 11 && Number(n) < 13 ? "font-size:13px" : m))}}`));
}
function mapRules(rules, mode) {
  for (const rule of Array.from(rules || [])) {
    if (isPrintOnly(rule.media?.mediaText) || rule.type === 6 /* CSSRule.PAGE_RULE */) continue;
    if (rule.cssRules && !rule.style) { mapRules(rule.cssRules, mode); continue; }
    const style = rule.style;
    if (!style) continue;
    const printish = PRINT_SELECTOR.test(rule.selectorText || "");
    for (let i = 0; i < style.length; i++) {
      const name = style[i];
      const value = style.getPropertyValue(name);
      const next = name === "font-family" ? mapFontFamily(value, mode) : name === "font-size" ? (printish ? readableFontSize(value) : screenFontFloor(readableFontSize(value))) : (roleForProperty(name) ? mapColorsInValue(value, roleForProperty(name), mode) : value);
      if (next !== value) style.setProperty(name, next, style.getPropertyPriority(name));
    }
    if (!printish && mode !== "classic") crispSmallText(style);
    applyCellSize(style, rule.selectorText, printish);
    // CSS 중첩 선택자에는 색이나 굵기를 재적용하지 않고 표 안의 작은 글씨만 처리합니다.
    if (rule.cssRules?.length) mapNestedCellSizes(rule.cssRules);
  }
}
function applyCellSize(style, selector = "", printish = PRINT_SELECTOR.test(selector)) {
  const size = style.getPropertyValue("font-size");
  const next = printish ? tableFontSize(size) : steppedFontSize(size, strongText(style.getPropertyValue("font-weight"), selector));
  if (size !== next) style.setProperty("font-size", next, style.getPropertyPriority("font-size"));
}
function mapNestedCellSizes(rules) {
  for (const rule of rules) {
    if (isPrintOnly(rule.media?.mediaText) || rule.type === 6) continue;
    if (rule.style) applyCellSize(rule.style, rule.selectorText);
    if (rule.cssRules?.length) mapNestedCellSizes(rule.cssRules);
  }
}
function mapSheet(sheet, mode) {
  if (!sheet || processedSheets.has(sheet) || isPrintOnly(sheet.media?.mediaText)) return;
  if (sheet.ownerNode?.id === "kd-ui-mode-base") { processedSheets.add(sheet); convertHasSheet(sheet); return; }
  try { mapRules(sheet.cssRules, mode); processedSheets.add(sheet); } catch { /* 다른 출처(CDN 폰트) 시트는 읽을 수 없음 */ }
  convertHasSheet(sheet);
}

const BASE_CSS = {
  dark: `
    :root{color-scheme:dark;
      --kdn-bg:${GRAPHITE.page};--kdn-surface:${GRAPHITE.surface};--kdn-surface-2:${GRAPHITE.raised};
      --kdn-line:${GRAPHITE.line};--kdn-control-line:${GRAPHITE.edge};
      --kdn-ink:${GRAPHITE.ink};--kdn-ink-soft:#dfe1df;--kdn-muted:${GRAPHITE.dim};
      --kdn-accent:${GRAPHITE.accent};--kdn-accent-ink:${GRAPHITE.onAccent};
      --kdn-accent-soft:${GRAPHITE.selected};--kdn-accent-text:var(--kdn-accent);
      --kdn-hero-art:#262c2a;--kdn-panel:#313637}
    html,body{background:var(--kdn-bg);color:var(--kdn-ink);word-break:keep-all;overflow-wrap:break-word}
    body,.kdn-app{background:var(--kdn-bg)!important}
    .kdn-top-nav{background:var(--kdn-bg)!important;border-bottom-color:var(--kdn-line)!important}
    .kdn-work-bar{background:var(--kdn-surface)!important}
    ::selection{background:#c4e59d;color:#1e2814}`,
  light: `
    :root{color-scheme:light;--kdn-bg:#f4f5f8;--kdn-surface:#ffffff;--kdn-surface-2:#f0f1f5;--kdn-line:#dfe2e8;--kdn-ink:#1f2430;--kdn-ink-soft:#3a4150;--kdn-muted:#5d6574;--kdn-accent:#cf4a12;--kdn-accent-ink:#ffffff;--kdn-accent-soft:#fff0e6;--kdn-accent-text:#b23e0c;--kdn-hero-art:#1f2238;--kdn-panel:#2a3040;--kdn-control-line:#c3c9d3}
    html,body{background:#f4f5f8;color:#1f2430;word-break:keep-all;overflow-wrap:break-word}
    body,.kdn-app{background:radial-gradient(1100px 520px at 6% 0,#ffe3d1 0,rgba(255,227,209,0) 72%),radial-gradient(1000px 520px at 98% 0,#dbe6ff 0,rgba(219,230,255,0) 72%),#f4f5f8!important;background-repeat:no-repeat!important}
    /* 위쪽 메뉴·작업 줄은 반투명 + 흐림으로, 뒤의 옅은 색 번짐이 비쳐 화면이 덜 밋밋하게 */
    .kdn-work-bar{background:rgba(255,255,255,.62)!important;-webkit-backdrop-filter:saturate(1.4) blur(14px);backdrop-filter:saturate(1.4) blur(14px)}
    /* 라이트 모드에도 다크 모드의 상단 메뉴를 그대로 씁니다(밝은 본문 + 진한 머리 줄로 화면에 무게 중심). */
    .kdn-top-nav{color-scheme:dark;--kdn-bg:#1d1e24;--kdn-surface:#272830;--kdn-surface-2:#31323c;--kdn-line:#3b3c47;--kdn-ink:#f4f1ea;--kdn-ink-soft:#e8e5df;--kdn-muted:#cfccc5;--kdn-accent:#ff7a3d;--kdn-accent-ink:#1b1006;--kdn-accent-soft:#3a2a20;--kdn-accent-text:#ffb089;--kdn-control-line:#50525f;background:rgba(26,27,33,.94)!important;border-bottom-color:#2c2d36!important;-webkit-backdrop-filter:blur(14px);backdrop-filter:blur(14px)}`,
};

// 다크 · 라이트 공통: 새 상단 메뉴의 모바일 배치, 겹치는 옛 머리 줄 숨김, 떠 있는 버튼 색 정리.
const SHARED_NEW_CSS = `
  :root:root{--kd-brand:#c8470f;--kd-brand-dark:#a0390b;--kd-brand-border:#e07a45}
  .kdn-mode-short{display:none}
  /* 좁은 화면은 모드 버튼 오른쪽에도 다른 버튼이 있어, 메뉴를 도구 모음 끝에 맞춥니다. */
  @media(max-width:760px) {
    .kdn-nav-actions:has(.kdn-mode-wrap) {position:relative}
    .kdn-nav-actions>.kdn-mode-wrap {position:static!important}
  }
  /* 포커스: 마우스 클릭 뒤 남는 검은 기본 테두리 대신, 키보드로 이동할 때만 강조색 링 */
  button:focus:not(:focus-visible),summary:focus:not(:focus-visible){outline:none}
  button:focus-visible,summary:focus-visible,a:focus-visible{outline:2px solid var(--kdn-accent);outline-offset:2px}
  /* 숫자는 고정폭(표·카드에서 자릿수가 흔들리지 않게) */
  b,strong{font-variant-numeric:tabular-nums}
  @media screen{.kdn-print-only{display:none!important}}
  /* 학생 작업 줄: 안내 문구를 줄이고 버튼을 크게 */
  .kdn-hide-new{display:none!important}
  .kd-workspace-top-row{grid-template-columns:minmax(260px,.8fr) minmax(0,1.6fr)!important;align-items:center!important}
  .kdn-openers{border:0!important;background:transparent!important;padding:0!important}
  .kdn-openers button{min-height:40px!important;font-size:13.5px!important;border-radius:11px!important}
  .kdn-openers .kd-workspace-opener-row>span{font-size:13px!important;min-height:40px;display:inline-flex!important;align-items:center;justify-content:center}
  .kdn-search-wrap input{min-height:48px!important;font-size:16px!important}
  @media (max-width:760px){
    .kdn-work-bar{position:static!important}
    .kdn-current-student{flex:1 1 100%}
    .kdn-current-student>span:nth-child(2){flex:1}
    .kdn-recent-students>span{white-space:nowrap}
    .kdn-current-student{min-width:0;box-sizing:border-box}
    .kdn-recent-students{flex:1 1 100%;min-width:0;max-width:100%;flex-wrap:nowrap!important;overflow-x:auto;scrollbar-width:none;border-left:0!important;padding-left:0!important}
    .kdn-recent-students::-webkit-scrollbar{display:none}
    .kdn-recent-students>button{flex:none}
  }
  /* 시간표: 넓은 화면에서는 표 옆에 공지(학급·수업 공지)를 나란히 */
  @media screen and (min-width:1100px){
    .kdn-tt-layout{display:grid;grid-template-columns:minmax(0,1fr) 340px;gap:20px;align-items:start}
    .kdn-tt-layout>.kdn-tt-side{position:sticky;top:150px;max-height:calc(100vh - 170px);overflow:auto}
    .kdn-tt-layout>.kdn-tt-side>*{margin-top:0!important}
  }
  /* 선생님 ZONE 공지: 대상 선택·단계는 왼쪽 고정 패널, 작성 화면은 오른쪽 */
  @media screen and (min-width:1000px){
    .kdn-notice-layout{display:grid;grid-template-columns:300px minmax(0,1fr);column-gap:20px;align-items:start}
    .kdn-notice-layout>*{grid-column:2;min-width:0}
    .kdn-notice-layout>.kdn-notice-hero{grid-column:1/-1}
    .kdn-notice-layout>.kdn-notice-side{grid-column:1;grid-row:2/span 40;position:sticky;top:90px}
    .kdn-notice-side .teacher-workflow-steps{display:grid!important;grid-template-columns:1fr!important;gap:6px!important}
    .kdn-notice-side .teacher-workflow-steps+div{margin-top:12px}
    .kdn-notice-side button{width:100%;justify-content:flex-start}
    .kdn-notice-side .teacher-zone-target-row,.kdn-notice-side .teacher-zone-target-row>div{display:grid!important;grid-template-columns:1fr!important;gap:6px!important}
  }
  /* 성적·진학: 교사용 분석 도구는 눈에 덜 띄는 보조 도구 줄로 */
  .kdn-staff-tools{background:transparent!important;border:0!important;box-shadow:none!important;padding:4px 0!important}
  .kdn-staff-tools-head span{display:none!important}
  /* 상담 4단계: 바깥 상자 없이 단계 버튼만 한 줄로 */
  .kd-counsel-flow{border:0!important;background:transparent!important;box-shadow:none!important;padding:0!important;margin-bottom:10px!important}
  .kd-counsel-flow>div:last-child{gap:12px!important}
  .kd-counsel-flow button{min-height:58px!important;padding:10px 14px!important}
  .kdn-staff-tools{margin:6px 0 16px!important}
  .kdn-staff-tools button{min-height:38px!important;padding:0 12px!important}
  /* NAVI: 시험 운영 안내는 한 줄로, 자동 반영 설명 문단은 숨김, 필터 글자 크게 */
  .susi-beta-beta-notice{padding-top:10px!important;padding-bottom:10px!important}
  .susi-beta-beta-notice>div{display:flex!important;flex-wrap:wrap;gap:4px 10px;align-items:baseline;min-width:0}
  .susi-beta-beta-notice br{display:none}
  .susi-beta-beta-notice span{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%;min-width:0;flex:1 1 300px}
  .susi-beta-student-auto p{display:none!important}
  .susi-beta-filter-grid label,.susi-beta-filter-grid button{font-size:14px!important}
  .susi-beta-query input{font-size:16px!important}
  /* NAVI 기준 설정: 작은 이름표 글자를 읽을 수 있는 크기로, 회차 버튼 상자는 바탕 없이 */
  .susi-beta-student-auto span,.susi-beta-student-auto small{font-size:13px!important;font-weight:750;color:var(--kdn-muted)}
  .susi-beta-student-auto b{font-size:16px!important}
  .kdn-mock-rounds{background:transparent!important;border-color:var(--kdn-line)!important}
  .kdn-mock-rounds span{font-size:13px!important}
  .kdn-mock-rounds b{font-size:15px!important}
  .kdn-mock-rounds p{font-size:12.5px!important;color:var(--kdn-muted)!important}
  :root .susi-beta-support-filter [aria-label="지원 구간 비교 기준"] button small{color:var(--kdn-muted)!important;font-size:12px}
  :root .susi-beta-support-filter [aria-label="지원 구간 비교 기준"] button[aria-pressed="true"] small{color:var(--kdn-accent-text)!important}
  .susi-beta-view-tabs button small{font-size:12.5px}
  /* 선택된 탭·버튼 안의 보조 글자: 예전 '진한 채움' 기준의 흰 글자 규칙이 남아 옅은 강조 바탕에서 안 보이던 문제 */
  :root .susi-beta-view-tabs button[role="tab"] small{color:var(--kdn-muted)!important}
  :root .susi-beta-view-tabs button[role="tab"][aria-selected="true"] small{color:var(--kdn-accent-text)!important;opacity:.9}
  :root .susi-beta-view-toolbar [role="tab"][aria-selected="true"]>span{background:var(--kdn-accent)!important;color:var(--kdn-accent-ink)!important}
  :root .susi-beta-view-toolbar [role="tab"]>span{background:var(--kdn-surface-2);color:var(--kdn-ink-soft)}
  :root .susi-beta-connection-panel [role="tab"][aria-selected="true"]>span{background:var(--kdn-accent)!important;color:var(--kdn-accent-ink)!important}
  .susi-beta-tab-panel details>summary>span:first-child{font-size:13px!important;font-weight:800;color:var(--kdn-ink-soft)}
  /* 화면 정리: 학생 작업 줄(상단 탭)이 있으면 같은 이동을 하는 상담 4단계 카드와 중복 버튼은 숨깁니다. */
  body:has(.kdn-work-bar) .kd-counsel-flow{display:none!important}
  body:has(.kdn-work-bar) .kdn-staff-tools .kdn-dup-nav{display:none!important}
  .kdn-staff-tools{display:flex!important;justify-content:flex-end!important;align-items:center!important;gap:10px!important}
  .kdn-staff-tools-head{opacity:.85}
  /* NAVI 머리: 한 줄 제목 + 자료 수치. 설명 문장·지원 구성 버튼(요약 카드·4번 탭과 중복)은 숨김 */
  /* NAVI 머리: 대시보드 섹션 제목처럼 상자 없이 큰 제목 + 오른쪽 자료 수치 알약 */
  .susi-beta-hero p,.susi-beta-hero .kd-support-plan-button{display:none!important}
  .susi-beta-hero h2{margin:4px 0 0!important;font-size:28px!important;font-weight:900!important;letter-spacing:-.025em!important}
  .susi-beta-hero h2 span{font-size:14px;font-weight:700;vertical-align:middle;padding:3px 9px;border-radius:999px;background:var(--kdn-accent-soft);color:var(--kdn-accent-text)}
  .susi-beta-hero>div:first-child>div:first-child{font-size:13px!important;font-weight:500!important;color:var(--kdn-accent-text)!important}
  .susi-beta-hero>div:last-child>div{display:flex!important;gap:8px;align-items:center;min-width:0!important}
  .susi-beta-hero>div:last-child>div>*{display:inline-flex;align-items:center;min-height:32px;padding:0 12px;border-radius:999px;background:var(--kdn-surface);border:1px solid var(--kdn-line);font-size:13px!important;font-weight:600!important;color:var(--kdn-ink-soft)!important;white-space:nowrap}
  .susi-beta-hero>div:last-child>div>b{color:var(--kdn-ink)!important;font-weight:800!important}
  /* 상담 작업 바로가기(1~4)와 성적 기준 안내: 알약 버튼 + 상자 없는 보조 문장 */
  .kd-workspace-jumps{display:flex!important;flex-wrap:wrap;gap:8px!important;border:0!important;background:none!important;padding:0!important}
  .kd-workspace-jumps button{min-height:38px!important;padding:0 16px!important;border-radius:999px!important;border:1px solid var(--kdn-line)!important;background:var(--kdn-surface)!important;color:var(--kdn-ink-soft)!important;font-size:14px!important;font-weight:600!important;box-shadow:none!important}
  .kd-workspace-jumps button:hover{border-color:var(--kdn-accent)!important;color:var(--kdn-accent-text)!important}
  .kd-comparison-note{border:0!important;background:none!important;padding:0 4px!important;margin:0!important;font-size:13px!important;font-weight:500!important;color:var(--kdn-muted)!important}
  .susi-beta-beta-notice{border:0!important;background:transparent!important;padding:0 4px!important;font-size:12.5px!important;color:var(--kdn-muted)!important}
  .susi-beta-beta-notice svg{color:#c08a1e}
  /* 수시 지원 구성: 섹션 제목과 설명을 두 줄로, 빈 자리는 번호만 작게(같은 안내 문장 6번 반복 금지) */
  .kd-plan-section>div:first-child>div:first-child{display:grid!important;gap:4px}
  .kd-plan-section>div:first-child>div:first-child>b{font-size:20px;font-weight:850!important;letter-spacing:-.02em;color:var(--kdn-ink)}
  .kd-plan-section>div:first-child>div:first-child>span{font-size:14px;font-weight:500;color:var(--kdn-muted)}
  .susi-beta-plan-empty{min-height:0!important;padding:14px!important;display:flex!important;align-items:center;justify-content:center;gap:8px!important}
  .susi-beta-plan-empty small{display:none}
  .susi-beta-plan-empty:first-of-type small{display:block;flex-basis:100%;text-align:center}
  .susi-beta-plan-empty:first-of-type{flex-wrap:wrap}
  /* 관심대학 카드: 학생↔컷 막대가 좁은 칸에 눌려 겹치던 문제 — 줄바꿈을 허용하고 막대 줄은 카드 폭을 씁니다 */
  .kd-consultation-ui .favorite-print-item-detail>summary{flex-wrap:wrap!important;align-items:flex-start!important;row-gap:8px!important}
  .kd-consultation-ui .favorite-print-item-text{flex:1 1 560px!important;min-width:0!important}
  .kd-consultation-ui .favorite-print-item-text>span.no-print{width:100%;max-width:880px}
  .kd-consultation-ui .favorite-print-course-preview{flex:1 1 100%!important;margin:2px 0 0 39px!important}
  .kd-consultation-ui .favorite-print-course-preview em{font-size:12.5px!important}
  .kd-consultation-ui .favorite-print-course-preview small{font-size:12px!important;padding:3px 8px!important}
  /* 표: 머리 줄은 진하게, 줄마다 마우스를 올리면 옅은 강조(시간표 제외) */
  table:not(.student-timetable-table) thead th{color:var(--kdn-ink)!important;font-weight:800}
  table:not(.student-timetable-table) tbody tr:hover>td{box-shadow:inset 0 0 0 999px rgba(207,74,18,.045)}
  table:not(.student-timetable-table) td{color:var(--kdn-ink)}
  /* NAVI 기준 설정 2단계: 위쪽 단계 표시 + 단계별 다음/이전 버튼 */
  .kdn-search-steps{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
  .kdn-search-steps button{display:grid;grid-template-columns:32px minmax(0,1fr);grid-template-rows:auto auto;column-gap:10px;align-items:center;text-align:left;padding:12px 16px;border-radius:14px;border:1px solid var(--kdn-control-line);background:var(--kdn-surface);color:var(--kdn-ink-soft);cursor:pointer;font:inherit}
  .kdn-search-steps button>span{grid-row:1/3;width:32px;height:32px;border-radius:999px;display:inline-flex;align-items:center;justify-content:center;background:var(--kdn-surface-2);font-weight:800;font-size:15px}
  .kdn-search-steps button>b{font-size:16px;font-weight:800;color:var(--kdn-ink)}
  .kdn-search-steps button>small{font-size:13px;font-weight:500;color:var(--kdn-muted)}
  .kdn-search-steps button.is-active{border-color:var(--kdn-accent);background:var(--kdn-accent-soft);box-shadow:inset 0 0 0 1px var(--kdn-accent)}
  .kdn-search-steps button.is-active>span{background:var(--kdn-accent);color:var(--kdn-accent-ink)}
  .kdn-search-steps button.is-active>b{color:var(--kdn-accent-text)}
  .kdn-step-next{display:flex;align-items:center;justify-content:flex-end;gap:14px;flex-wrap:wrap;margin-top:16px;padding-top:14px;border-top:1px solid var(--kdn-line)}
  .kdn-step-next span{font-size:14px;color:var(--kdn-muted)}
  .kdn-step-next button{min-height:46px;padding:0 20px;border-radius:12px;border:0;background:var(--kdn-accent);color:var(--kdn-accent-ink);font-size:15px;font-weight:800;cursor:pointer}
  .kdn-step-next .kdn-step-prev{background:var(--kdn-surface);color:var(--kdn-ink-soft);border:1px solid var(--kdn-control-line);font-weight:700}
  .kdn-calc-steps{grid-template-columns:repeat(3,minmax(0,1fr));margin:2px 0 4px}
  @media (max-width:760px){.kdn-search-steps{grid-template-columns:1fr}}
  .kdn-step-back{margin-bottom:12px;min-height:36px;padding:0 14px;border-radius:999px;border:1px solid var(--kdn-control-line);background:var(--kdn-surface);color:var(--kdn-ink-soft);font-size:13.5px;font-weight:600;cursor:pointer}
  /* 공지 작성 페이지 나누기: ① 대상 선택(전체 폭) → ② 작성(대상 선택 패널 숨김) → ③ 내 공지 관리 */
  .kdn-notice-layout.kdn-notice-staged{display:grid!important;grid-template-columns:minmax(0,1fr)!important;gap:14px}
  .kdn-notice-staged>*{grid-column:1!important;grid-row:auto!important}
  .kdn-notice-staged .kdn-notice-side{position:static!important;max-width:none}
  .kdn-notice-staged .teacher-workflow-steps{display:none!important}
  .kdn-notice-staged.is-compose .kdn-notice-side,.kdn-notice-staged.is-manage .kdn-notice-side{display:none!important}
  .kdn-notice-staged.is-select .kdn-notice-side button{width:auto!important}
  .kdn-notice-staged.is-select .teacher-zone-target-row>div:last-child{display:grid!important;grid-template-columns:repeat(auto-fill,minmax(220px,1fr))!important;gap:10px!important}
  .kdn-notice-staged.is-select .teacher-zone-target-row>div:last-child>button{min-height:72px!important;width:100%!important;justify-content:flex-start;text-align:left;font-size:16px!important}
  .kdn-notice-steps{grid-template-columns:repeat(3,minmax(0,1fr))}
  .kdn-notice-steps button:disabled{opacity:.5;cursor:not-allowed}
  .kdn-notice-compose-bar{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:10px 14px;border-radius:12px;border:1px solid var(--kdn-line);background:var(--kdn-surface);font-size:14px;color:var(--kdn-ink-soft)}
  .kdn-notice-compose-bar b{color:var(--kdn-ink)}
  .kdn-notice-compose-bar button{min-height:36px;padding:0 14px;border-radius:999px;border:1px solid var(--kdn-control-line);background:var(--kdn-surface);color:var(--kdn-ink-soft);font-weight:600;cursor:pointer}
  /* KDTIME 이름 아래 날짜·시간 줄(머리 줄 디자인에 맞춘 작은 줄) */
  .kdn-nav-clock{display:inline-flex;align-items:center;gap:6px;margin-top:3px;font-size:12px;color:var(--kdn-muted);white-space:nowrap;line-height:1}
  .kdn-nav-clock-sem{display:inline-flex;align-items:center;height:17px;padding:0 6px;border-radius:5px;background:var(--kdn-accent);color:var(--kdn-accent-ink);font-size:11px;font-weight:800}
  .kdn-nav-clock-date{font-weight:600;color:var(--kdn-ink-soft);font-variant-numeric:tabular-nums}
  .kdn-nav-clock-date small{font-weight:500;color:var(--kdn-muted);font-size:13px}
  .kdn-nav-clock-time{font-family:var(--kdn-num-font);font-weight:700;font-size:12.5px;color:var(--kdn-ink);font-variant-numeric:tabular-nums}
  .kdn-nav-clock-time i{font-style:normal;color:var(--kdn-accent);animation:kdn-blink 1s steps(1) infinite}
  .kdn-nav-clock-period{font-size:11px;font-weight:800;color:var(--kdn-accent-text)}
  @keyframes kdn-blink{50%{opacity:.25}}
  /* 대시보드 그림 위 시계 배지 */
  .kdn-hero-clock{position:absolute;left:22px;top:20px;display:grid;gap:4px;padding:12px 16px 12px;border-radius:18px;background:rgba(12,13,18,.42);-webkit-backdrop-filter:blur(8px);backdrop-filter:blur(8px);color:#fff;border:1px solid rgba(255,255,255,.18)}
  .kdn-hero-clock-date{font-size:12.5px;font-weight:600;opacity:.9;letter-spacing:.02em}
  .kdn-hero-clock-time{font-family:var(--kdn-num-font);font-size:40px;line-height:1;font-weight:700;letter-spacing:-.01em;font-variant-numeric:tabular-nums}
  .kdn-hero-clock-time i{font-style:normal;color:#ffb089;animation:kdn-blink 1s steps(1) infinite}
  .kdn-hero-clock-time small{font-size:16px;margin-left:6px;opacity:.75}
  .kdn-hero-clock-chips{display:flex;gap:6px;flex-wrap:wrap;margin-top:4px}
  .kdn-hero-clock-chips em{font-style:normal;font-size:12px;font-weight:700;padding:3px 9px;border-radius:999px;background:rgba(255,255,255,.18)}
  .kdn-hero-clock-chips em:first-child{background:#ff7a3d;color:#1b1006}
  .kdn-hero-clock-chips em.is-dday{background:#ffffff;color:#1b1006}
  @media (prefers-reduced-motion:reduce){.kdn-nav-clock-time i,.kdn-hero-clock-time i{animation:none}}
  /* 현재 학생 칸: 옆의 학년·검색 칸과 같은 흰 바탕(아래 학생 요약 카드만 진한 색) */
  .kdn-current-student{border-color:color-mix(in srgb,var(--kdn-accent) 35%,var(--kdn-line))!important}
  @media (max-width:900px){.kdn-sum{grid-template-columns:minmax(0,1fr)!important}.kdn-sum>div:first-child{border-right:0!important;padding-right:0!important}}
  @media (max-width:560px){.kdn-sum>div:last-child{grid-template-columns:minmax(0,1fr)!important}}
  /* NAVI 기준 설정 ① 계산기형(시안 A) */
  :root{--kdn-num-font:Pretendard,KDRound,'Apple SD Gothic Neo','Malgun Gothic',system-ui,sans-serif}
  /* 상담 요약 카드 모양 전환 + 시안 B(리포트형) */
  .kdn-sum-switch{display:inline-flex;padding:3px;border-radius:10px;background:var(--kdn-surface-2);border:1px solid var(--kdn-line);gap:2px}
  .kdn-sum-switch button{min-height:30px;padding:0 12px;border:0;border-radius:8px;background:transparent;color:var(--kdn-muted);font:inherit;font-size:13px;font-weight:600;cursor:pointer}
  .kdn-sum-switch button.is-on{background:var(--kdn-surface);color:var(--kdn-ink);box-shadow:0 1px 3px rgba(20,24,33,.18)}
  .kdn-sumb{display:flex;flex-direction:column;gap:24px;padding:28px 32px;border-radius:24px;background:radial-gradient(700px 260px at 0% 0%,rgba(255,122,61,.26),rgba(255,122,61,0) 70%),linear-gradient(135deg,#17181d 0%,#23201d 100%)!important;color:#f4f1ea;border:1px solid #3a2d24;box-shadow:0 14px 34px rgba(20,12,6,.22)}
  .kdn-sumb-top{display:flex;justify-content:space-between;align-items:flex-start;gap:20px;flex-wrap:wrap}
  .kdn-sumb-id{display:flex;flex-direction:column;gap:10px;min-width:0}
  .kdn-sumb-eyebrow{font-size:13px;font-weight:600;color:#ffb089;letter-spacing:.08em}
  .kdn-sumb-name{display:flex;align-items:baseline;gap:14px;flex-wrap:wrap}
  .kdn-sumb-name b{font-size:40px;font-weight:800;letter-spacing:-.02em;line-height:1;color:#ffffff}
  .kdn-sumb-name span{font-family:var(--kdn-num-font);font-size:18px;font-weight:600;color:#cfccc5;font-variant-numeric:tabular-nums;letter-spacing:.04em}
  .kdn-sumb-chips{display:flex;gap:6px;flex-wrap:wrap}
  .kdn-sumb-chips span{padding:5px 11px;border-radius:999px;background:rgba(255,255,255,.1);color:#f4f1ea;font-size:13px;font-weight:600}
  .kdn-sumb-chips span.is-accent{background:#ff7a3d;color:#1b1006;font-weight:700}
  .kdn-sumb-actions{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
  .kdn-sumb .kdn-sum-switch{background:rgba(255,255,255,.08);border-color:rgba(255,255,255,.14)}
  .kdn-sumb .kdn-sum-switch button{color:#cfccc5}
  .kdn-sumb .kdn-sum-switch button.is-on{background:#ffffff;color:#1f2430}
  .kdn-sumb-cta{min-height:42px;padding:0 18px;border-radius:12px;border:0!important;background:#ff7a3d!important;color:#1b1006!important;font:inherit;font-size:14px;font-weight:800;cursor:pointer}
  .kdn-sumb-scale{display:flex;flex-direction:column;gap:10px}
  .kdn-sumb-scale-head{display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;font-size:13.5px;color:#cfccc5}
  .kdn-sumb-track{position:relative;height:50px}
  .kdn-sumb-track i{position:absolute;display:block}
  .kdn-sumb-track .bar{left:0;right:0;top:26px;height:12px;border-radius:999px;background:linear-gradient(90deg,#ff7a3d 0%,#f6c37a 30%,#5a5e6b 60%,#3a3d47 100%)}
  .kdn-sumb-track .band{top:21px;height:22px;min-width:8px;border-radius:6px;background:rgba(255,255,255,.26);border:1px solid rgba(255,255,255,.6);box-sizing:border-box}
  .kdn-sumb-track .ghost{top:18px;width:3px;height:28px;margin-left:-1.5px;border-radius:2px;background:#9aa0ab}
  .kdn-sumb-track .mark{top:14px;width:4px;height:36px;margin-left:-2px;border-radius:2px;background:#ffffff;box-shadow:0 0 0 3px rgba(255,122,61,.45)}
  .kdn-sumb-track .tip{position:absolute;top:-8px;transform:translateX(-50%);font-family:var(--kdn-num-font);font-size:18px;font-weight:800;color:#ffffff;font-variant-numeric:tabular-nums;white-space:nowrap}
  .kdn-sumb-track .tick{top:40px;width:1px;height:5px;margin-left:-.5px;background:rgba(255,255,255,.28)}
  .kdn-sumb-track .tick.major{top:38px;height:9px;width:1.5px;margin-left:-.75px;background:rgba(255,255,255,.55)}
  .kdn-sumb-track .tip.is-start{transform:none;margin-left:-4px}.kdn-sumb-track .tip.is-end{transform:translateX(-100%);margin-left:4px}
  .kdn-sumb-axis{position:relative;height:16px;margin-top:-6px;font-size:12px;color:#9aa0ab;font-variant-numeric:tabular-nums}
  .kdn-sumb-axis span{position:absolute;top:0;transform:translateX(-50%);white-space:nowrap}

  .kdn-sumb-stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));border-top:1px solid rgba(255,255,255,.14);padding-top:18px}
  .kdn-sumb-stats>div{display:flex;flex-direction:column;gap:6px;padding:0 18px;border-left:1px solid rgba(255,255,255,.14)}
  .kdn-sumb-stats>div:first-child{padding-left:0;border-left:0}
  .kdn-sumb-stats span{font-size:13px;color:#cfccc5}
  .kdn-sumb-stats b{font-family:var(--kdn-num-font);font-size:30px;font-weight:800;line-height:1;color:#ffffff;font-variant-numeric:tabular-nums}
  .kdn-sumb-stats b small{font-size:13px;font-weight:500;color:#9aa0ab}
  .kdn-sumb-stats b.is-accent{color:#ffb089}
  @media (max-width:720px){.kdn-sumb{padding:22px}.kdn-sumb-name b{font-size:32px}.kdn-sumb-stats>div{padding:10px 0;border-left:0}}
  /* NAVI 기준 설정(시안 B): 단계 목록 | 질문 | 결과 패널 */
  .kdn-wiz{display:grid;grid-template-columns:250px minmax(0,1fr) minmax(330px,400px);gap:18px;align-items:stretch}
  @media (max-width:1280px){.kdn-wiz{grid-template-columns:230px minmax(0,1fr)}.kdn-wiz>.kdn-calc-result{grid-column:1/-1}}
  @media (max-width:820px){.kdn-wiz{grid-template-columns:minmax(0,1fr)}}
  .kdn-wiz-steps{display:flex;flex-direction:column;gap:4px;padding:20px 14px;border-radius:22px;background:var(--kdn-surface);border:1px solid var(--kdn-line)}
  .kdn-wiz-eyebrow{font-size:13px;font-weight:700;color:var(--kdn-accent-text);letter-spacing:.03em;padding:0 8px 10px}
  .kdn-wiz-steps>button{display:flex!important;gap:12px;align-items:flex-start;padding:11px 10px!important;border-radius:14px!important;border:0!important;background:transparent!important;text-align:left;font:inherit;color:var(--kdn-ink);cursor:pointer;box-shadow:none!important;min-height:0!important}
  .kdn-wiz-steps>button:hover{background:var(--kdn-surface-2)!important}
  .kdn-wiz-steps>button.is-on{background:var(--kdn-accent-soft)!important;box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--kdn-accent) 45%,transparent)!important}
  .kdn-wiz-dot{width:28px;height:28px;flex:none;border-radius:999px;display:inline-flex;align-items:center;justify-content:center;font-size:14px;font-weight:800;border:1.5px solid var(--kdn-control-line);color:var(--kdn-muted);box-sizing:border-box}
  .kdn-wiz-steps>button.is-done .kdn-wiz-dot{background:#16a34a;border-color:#16a34a;color:#ffffff}
  .kdn-wiz-steps>button.is-on .kdn-wiz-dot{background:var(--kdn-accent);border-color:var(--kdn-accent);color:var(--kdn-accent-ink)}
  .kdn-wiz-label{display:flex;flex-direction:column;gap:2px;min-width:0}
  .kdn-wiz-label b{font-size:15px;font-weight:700;color:var(--kdn-ink)}
  .kdn-wiz-steps>button.is-on .kdn-wiz-label b{color:var(--kdn-accent-text)}
  .kdn-wiz-label small{font-size:12.5px;line-height:1.45;color:var(--kdn-muted);word-break:keep-all}
  .kdn-wiz-steps p{margin:auto 0 0;padding:12px;border-radius:12px;background:var(--kdn-surface-2);font-size:12.5px;line-height:1.6;color:var(--kdn-ink-soft)}
  .kdn-wiz-main{display:flex;flex-direction:column;border-radius:22px;background:var(--kdn-surface);border:1px solid var(--kdn-line);overflow:hidden;min-width:0}
  .kdn-wiz-body{display:flex;flex-direction:column;gap:20px;padding:28px 30px;flex:1}
  .kdn-wiz-q{display:flex;flex-direction:column;gap:6px}
  .kdn-wiz-q>span{font-family:var(--kdn-num-font);font-size:13.5px;font-weight:700;color:var(--kdn-accent-text);letter-spacing:.04em}
  .kdn-wiz-q>b{font-size:26px;font-weight:800;letter-spacing:-.02em;color:var(--kdn-ink);line-height:1.3;word-break:keep-all}
  .kdn-wiz-q>small{font-size:15px;line-height:1.6;color:var(--kdn-muted);word-break:keep-all}
  .kdn-wiz-student{display:flex;align-items:center;gap:14px;padding:16px 18px;border-radius:16px;background:var(--kdn-surface-2);border:1px solid var(--kdn-line)}
  .kdn-wiz-student>div{display:flex;flex-direction:column;gap:3px}
  .kdn-wiz-student b{font-size:20px;font-weight:800;color:var(--kdn-ink)}
  .kdn-wiz-student small{font-size:14px;color:var(--kdn-muted)}
  .kdn-wiz-avatar{width:48px;height:48px;flex:none;border-radius:999px;display:inline-flex;align-items:center;justify-content:center;background:linear-gradient(135deg,#ff9a5c,#e2531a);color:#ffffff;font-size:20px;font-weight:800}
  .kdn-wiz-rounds{display:flex;flex-wrap:wrap;gap:8px}
  .kdn-wiz-rounds button{display:inline-flex!important;align-items:center;gap:8px;min-height:46px!important;padding:0 16px!important;border-radius:12px!important;border:1.5px solid var(--kdn-control-line)!important;background:var(--kdn-surface)!important;color:var(--kdn-ink)!important;font:inherit;cursor:pointer;box-shadow:none!important}
  .kdn-wiz-rounds button b{font-size:15px;font-weight:700}
  .kdn-wiz-rounds button small{font-family:var(--kdn-num-font);font-size:13px;font-weight:700;color:var(--kdn-muted)}
  .kdn-wiz-rounds button.is-on{border:2px solid var(--kdn-accent)!important;background:var(--kdn-accent-soft)!important}
  .kdn-wiz-rounds button.is-on small{color:var(--kdn-accent-text)}
  .kdn-calc-choices.is-three{grid-template-columns:repeat(3,minmax(0,1fr))}
  @media (max-width:980px){.kdn-calc-choices.is-three{grid-template-columns:minmax(0,1fr)}}
  .kdn-calc-choice{position:relative}
  .kdn-wiz-radio{position:absolute;top:16px;right:16px;width:20px;height:20px;border-radius:999px;border:2px solid var(--kdn-control-line);box-sizing:border-box}
  .kdn-calc-choice.is-on .kdn-wiz-radio{border:6px solid var(--kdn-accent)}
  .kdn-calc-choice input{width:100%;height:52px;margin-top:4px;padding:0 14px;border-radius:12px;border:1.5px solid var(--kdn-control-line);background:var(--kdn-surface);color:var(--kdn-ink);font-family:var(--kdn-num-font);font-size:22px;font-weight:700;box-sizing:border-box}
  .kdn-wiz-foot{display:flex;align-items:center;gap:12px;flex-wrap:wrap;padding:16px 30px;border-top:1px solid var(--kdn-line);background:var(--kdn-surface-2)}
  .kdn-wiz-now{font-size:14px;color:var(--kdn-muted)}
  .kdn-wiz-now b{margin-left:6px;padding:6px 12px;border-radius:999px;background:var(--kdn-ink);color:var(--kdn-surface);font-size:13.5px;font-weight:700}
  .kdn-wiz-prev{margin-left:auto;min-height:46px;padding:0 18px;border-radius:12px;font:inherit;font-size:15px;font-weight:600;cursor:pointer}
  .kdn-wiz-next{min-height:46px;padding:0 22px;border-radius:12px;border:0!important;background:var(--kdn-accent)!important;color:var(--kdn-accent-ink)!important;font:inherit;font-size:15px;font-weight:800;cursor:pointer}
  .kdn-wiz-prev+.kdn-wiz-next{margin-left:0}
  .kdn-wiz-now+.kdn-wiz-next{margin-left:auto}
  /* 보기 전환 공용(표/카드/지도 등) */
  .kdn-card-return{position:fixed;left:50%;bottom:18px;transform:translateX(-50%);width:max-content;max-width:calc(100% - 32px);z-index:60;display:flex;align-items:center;flex-wrap:wrap;gap:6px 12px;margin:0;padding:8px 12px;border-radius:14px;border:1px solid var(--kdn-accent,#2563eb);background:var(--kdn-surface,#fff);box-shadow:0 6px 18px rgba(15,23,42,.12)}
  .kdn-card-return button{min-height:38px;padding:0 14px;border-radius:10px;border:0;background:var(--kdn-accent,#2563eb);color:#fff;font:inherit;font-size:14.5px;font-weight:800;cursor:pointer}
  .kdn-card-return span{font-size:13px;font-weight:600;color:var(--kdn-muted)}
  @media (max-width:640px){.kdn-card-return{bottom:12px}.kdn-card-return span{display:none}}
  .kdn-view-switch{display:flex;justify-content:flex-end;align-items:center;gap:4px;margin:0 0 12px;flex-wrap:wrap}
  .kdn-view-switch>span{font-size:13px;font-weight:700;color:var(--kdn-muted);margin-right:6px}
  .kdn-view-switch button{min-height:38px;padding:0 14px;border-radius:10px;border:1px solid var(--kdn-line);background:var(--kdn-surface);color:var(--kdn-ink-soft);font:inherit;font-size:14px;font-weight:700;cursor:pointer}
  .kdn-view-switch button.is-on{background:var(--kdn-ink);border-color:var(--kdn-ink);color:var(--kdn-surface)}
  /* NAVI 결과 B: 카드 격자 */
  .kdn-rgrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));grid-auto-flow:dense;gap:14px}
  .kdn-rcard{position:relative;display:flex;flex-direction:column;gap:10px;padding:20px 20px 16px;border-radius:20px;background:var(--kdn-surface);border:1px solid var(--kdn-line);overflow:hidden}
  .kdn-rcard::before{content:"";position:absolute;left:0;right:0;top:0;height:4px;background:var(--band)}
  .kdn-rcard-head{display:flex;justify-content:space-between;align-items:flex-start;gap:10px}
  .kdn-rcard-head>div{display:flex;flex-direction:column;gap:3px;min-width:0}
  .kdn-rcard-head small{font-size:13px;font-weight:600;color:var(--kdn-muted);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .kdn-rcard-head b{font-size:18px;font-weight:800;color:var(--kdn-ink);line-height:1.3;word-break:keep-all}
  .kdn-rcard-tag{flex:none;padding:4px 11px;border-radius:999px;background:var(--band-bg);color:var(--band);font-size:13px;font-weight:800;border:1px solid var(--band)}
  .kdn-rcard-tag.is-none{color:var(--kdn-muted);border-color:var(--kdn-line)}
  .kdn-rcard-gap{display:flex;align-items:baseline;gap:8px;flex-wrap:wrap}
  .kdn-rcard-gap b{font-family:var(--kdn-num-font);font-size:32px;font-weight:800;line-height:1;color:var(--band);font-variant-numeric:tabular-nums}
  .kdn-rcard-gap span{font-size:13.5px;color:var(--kdn-muted)}
  .kdn-rcard-scale{position:relative;height:26px}
  .kdn-rcard-scale i{position:absolute;display:block}
  .kdn-rcard-scale .t{left:0;right:0;top:10px;height:6px;border-radius:999px;background:var(--kdn-surface-2);box-shadow:inset 0 0 0 1px var(--kdn-line)}
  .kdn-rcard-scale .z{top:7px;height:12px;min-width:8px;border-radius:6px;background:rgba(79,70,229,.55)}
  .kdn-rcard-scale .me{top:1px;width:4px;height:24px;margin-left:-2px;border-radius:2px;background:#e2531a}
  .kdn-rcard-axis{display:flex;justify-content:space-between;margin-top:-6px;font-family:var(--kdn-num-font);font-size:12px;color:var(--kdn-muted)}
  .kdn-rcard-foot{display:grid;grid-template-columns:auto minmax(0,1fr) auto auto;align-items:center;gap:8px;margin-top:auto;padding-top:12px;border-top:1px solid var(--kdn-line)}
  .kdn-rcard-foot small{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .kdn-rcard-foot>span{padding:4px 9px;border-radius:8px;background:var(--kdn-surface-2);font-size:13px;font-weight:700;color:var(--kdn-ink-soft)}
  .kdn-rcard-foot>span.is-ok{background:#e7f7ee;color:#236b45}
  .kdn-rcard-foot>span.is-bad{background:#fdeceb;color:#b3413a}
  .kdn-rcard-foot small{font-size:12.5px;color:var(--kdn-muted)}
  .kdn-rcard-foot button{display:inline-flex;align-items:center;gap:5px;min-height:36px;padding:0 12px;border-radius:10px;font:inherit;font-size:13px;font-weight:700;cursor:pointer}
  .kdn-rcard-foot button[aria-pressed="true"]{color:#b07800}
  /* NAVI 결과 C: 컷 분포 지도 */
  .kdn-rmap{display:grid;grid-template-columns:minmax(0,1fr) 340px;gap:16px}
  @media (max-width:1100px){.kdn-rmap{grid-template-columns:minmax(0,1fr)}}
  .kdn-rmap-chart{display:flex;flex-direction:column;gap:14px;padding:22px 24px;border-radius:20px;background:var(--kdn-surface);border:1px solid var(--kdn-line);min-width:0}
  .kdn-rmap-head{display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap}
  .kdn-rmap-head>div:first-child{display:flex;flex-direction:column;gap:4px}
  .kdn-rmap-head b{font-size:19px;font-weight:800;color:var(--kdn-ink)}
  .kdn-rmap-head span{font-size:13.5px;color:var(--kdn-muted)}
  .kdn-rmap-legend{display:flex;gap:12px;flex-wrap:wrap;align-items:center}
  .kdn-rmap-legend span{display:inline-flex;align-items:center;gap:5px;font-size:13px;font-weight:800}
  .kdn-rmap-legend i{width:10px;height:10px;border-radius:999px}
  .kdn-rmap-plot{position:relative;display:grid;grid-template-rows:repeat(var(--lanes),minmax(64px,1fr));padding-bottom:28px}
  .kdn-rmap-lane{display:grid;grid-template-columns:96px minmax(0,1fr);align-items:center}
  .kdn-rmap-lane span{font-size:13px;font-weight:700;color:var(--kdn-ink-soft);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;padding-right:8px}
  .kdn-rmap-lane div{height:1px;background:var(--kdn-line)}
  .kdn-rmap-dots{position:absolute;left:96px;right:0;top:0;bottom:28px}
  .kdn-rmap-dots button{position:absolute;width:12px!important;height:12px!important;min-height:0!important;padding:0!important;border-radius:999px!important;border:2px solid var(--kdn-surface)!important;transform:translate(-50%,-50%);cursor:pointer;box-shadow:0 1px 3px rgba(20,24,33,.3)}
  .kdn-rmap-dots button:hover,.kdn-rmap-dots button.is-on{width:18px!important;height:18px!important;border:3px solid var(--kdn-ink)!important;z-index:2}
  :root[data-kd-ui="dark"] .kdn-rmap-dots button,:root[data-kd-ui="dark"] .kdn-gr-plot>button{filter:brightness(1.45) saturate(1.15)}
  .kdn-rmap-me{position:absolute;top:-6px;bottom:0;width:3px;margin-left:-1.5px;border-radius:2px;background:#e2531a;z-index:1;pointer-events:none}
  .kdn-rmap-me-tip{position:absolute;bottom:-26px;transform:translateX(-50%);padding:2px 8px;border-radius:7px;background:#e2531a;color:#ffffff;font-family:var(--kdn-num-font);font-size:12.5px;font-weight:800;z-index:3}
  .kdn-rmap-axis{position:absolute;left:96px;right:0;bottom:0;display:flex;justify-content:space-between;font-family:var(--kdn-num-font);font-size:12px;color:var(--kdn-muted)}
  .kdn-rmap-note,.kdn-rmap-empty{font-size:13px;color:var(--kdn-muted)}
  .kdn-rmap-detail{display:flex;flex-direction:column;gap:14px;padding:22px;border-radius:20px;background:linear-gradient(160deg,#17181d 0%,#26211d 100%)!important;color:#f4f1ea;border:1px solid #3a2d24;align-self:start}
  .kdn-rmap-eyebrow{font-size:13px;font-weight:700;color:#ffb089;letter-spacing:.04em}
  .kdn-rmap-detail>div:not(.kdn-rmap-verdict){display:flex;flex-direction:column;gap:4px}
  .kdn-rmap-detail small{font-size:13.5px;color:#cfccc5}
  .kdn-rmap-detail>div>b{font-size:23px;font-weight:800;color:#ffffff;line-height:1.3;word-break:keep-all}
  .kdn-rmap-verdict{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
  .kdn-rmap-verdict span{padding:5px 12px;border-radius:999px;color:#ffffff;font-size:14px;font-weight:800}
  .kdn-rmap-verdict em{font-style:normal;font-size:14px;color:#cfccc5}
  .kdn-rmap-verdict em b{font-family:var(--kdn-num-font);color:#ffffff}
  .kdn-rmap-detail dl{margin:0;display:flex;flex-direction:column}
  .kdn-rmap-detail dl>div{display:flex;justify-content:space-between;gap:10px;padding:10px 0;border-bottom:1px solid rgba(255,255,255,.1);font-size:14px}
  .kdn-rmap-detail dt{color:#9aa0ab}
  .kdn-rmap-detail dd{margin:0;font-weight:700;color:#ffffff;font-family:var(--kdn-num-font)}
  .kdn-rmap-fav{min-height:46px;display:inline-flex!important;align-items:center;justify-content:center;gap:6px;border-radius:12px!important;border:0!important;background:#ff7a3d!important;color:#1b1006!important;font:inherit;font-size:14px;font-weight:800;cursor:pointer}
  .kdn-rmap-fav:disabled{opacity:.5;cursor:default}
  .kdn-view-switch.is-left{justify-content:flex-start}
  /* 성적 리포트(시안 C): 인사이트 + 교과별 큰 그래프 + 과목×학기 히트맵 */
  .kdn-gi{display:flex;flex-direction:column;gap:16px}
  .kdn-gi-hero{display:grid;grid-template-columns:minmax(0,1fr) minmax(220px,340px);gap:24px;align-items:center;padding:26px 30px;border-radius:22px;background:radial-gradient(600px 240px at 0% 0%,rgba(255,122,61,.3),rgba(255,122,61,0) 70%),linear-gradient(135deg,#17181d 0%,#23201d 100%)!important;color:#f4f1ea;border:1px solid #3a2d24}
  @media (max-width:760px){.kdn-gi-hero{grid-template-columns:minmax(0,1fr)}}
  .kdn-gi-hero-copy{display:flex;flex-direction:column;gap:10px;min-width:0}
  .kdn-gi-hero-copy>span{font-size:13px;font-weight:700;color:#ffb089;letter-spacing:.05em}
  .kdn-gi-hero-copy>b{font-size:30px;font-weight:800;line-height:1.35;letter-spacing:-.02em;color:#ffffff;word-break:keep-all}
  .kdn-gi-hero-copy>b em{font-style:normal;font-family:var(--kdn-num-font);color:#ff9a66;font-variant-numeric:tabular-nums}
  .kdn-gi-hero-copy>small{font-size:14px;color:#cfccc5}
  .kdn-gi-spark{width:100%;height:auto;overflow:visible}
  .kdn-gi-spark .area{fill:rgba(255,122,61,.18)}
  .kdn-gi-spark .line{fill:none;stroke:#ff7a3d;stroke-width:4;stroke-linecap:round;stroke-linejoin:round}
  .kdn-gi-spark .dot{fill:#17181d;stroke:#ff7a3d;stroke-width:3}
  .kdn-gi-spark .dot.is-last{fill:#ff7a3d}
  .kdn-gi-spark .val{fill:#cfccc5;font-size:13px;font-weight:600;font-family:var(--kdn-num-font)}
  .kdn-gi-spark .val.is-last{fill:#ffffff;font-weight:800}
  .kdn-gi-cards{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}
  @media (max-width:900px){.kdn-gi-cards{grid-template-columns:minmax(0,1fr)}}
  .kdn-gi-card{display:flex;flex-direction:column;gap:8px;padding:18px 20px;border-radius:18px;background:var(--kdn-surface);border:1px solid var(--kdn-line)}
  .kdn-gi-card .tag{align-self:flex-start;padding:4px 10px;border-radius:999px;font-size:13px;font-weight:800}
  .kdn-gi-card.is-good .tag{background:#dcfce7;color:#166534}
  .kdn-gi-card.is-grow .tag{background:#dbeafe;color:#1e40af}
  .kdn-gi-card.is-care .tag{background:#ffedd5;color:#b23e0c}
  .kdn-gi-card>b{font-size:18px;font-weight:800;color:var(--kdn-ink);line-height:1.4;font-variant-numeric:tabular-nums}
  .kdn-gi-card p{margin:0;font-size:14px;line-height:1.6;color:var(--kdn-muted);word-break:keep-all}
  .kdn-gi-subs{display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:12px}
  .kdn-gi-sub{display:flex;flex-direction:column;gap:4px;padding:16px 16px 10px;border-radius:18px;background:var(--kdn-surface);border:1px solid var(--kdn-line);box-shadow:inset 0 3px 0 var(--c)}
  .kdn-gi-sub-head{display:flex;justify-content:space-between;align-items:center}
  .kdn-gi-sub-head b{font-size:16px;font-weight:800;color:var(--kdn-ink)}
  .kdn-gi-sub-head span{font-size:13px;font-weight:800;font-family:var(--kdn-num-font)}
  .kdn-gi-sub-head .is-up{color:#16a34a}.kdn-gi-sub-head .is-down{color:#dc2626}
  .kdn-gi-sub-value{display:flex;align-items:baseline;gap:6px;font-family:var(--kdn-num-font);font-size:28px;font-weight:800;color:var(--c);font-variant-numeric:tabular-nums}
  .kdn-gi-sub-value small{font-family:inherit;font-size:12.5px;font-weight:600;color:var(--kdn-muted)}
  .kdn-gi-sub svg{width:100%;height:auto;overflow:visible}
  .kdn-gi-sub .grid{stroke:var(--kdn-line);stroke-width:1}
  .kdn-gi-sub .axis{fill:var(--kdn-muted);font-size:11px;font-family:var(--kdn-num-font)}
  .kdn-gi-sub .line{fill:none;stroke:var(--c);stroke-width:3.5;stroke-linecap:round;stroke-linejoin:round}
  .kdn-gi-sub .dot{fill:var(--kdn-surface);stroke:var(--c);stroke-width:3}
  .kdn-gi-sub .dot.is-last{fill:var(--c)}
  .kdn-gi-sub .val{fill:var(--kdn-ink);font-size:13px;font-weight:800;font-family:var(--kdn-num-font)}
  .kdn-gi-sub .sem{fill:var(--kdn-muted);font-size:12px;font-weight:600;font-family:var(--kdn-num-font)}
  .kdn-gi-empty{padding:24px;text-align:center;font-size:14px;color:var(--kdn-muted)}
  .kdn-gi-heat-wrap{display:flex;flex-direction:column;gap:14px;overflow-x:auto}
  .kdn-gi-heat-head{display:flex;justify-content:space-between;align-items:flex-end;gap:12px;flex-wrap:wrap}
  .kdn-gi-heat-head>div:first-child{display:flex;flex-direction:column;gap:4px}
  .kdn-gi-heat-head b{font-size:18px;font-weight:800;color:var(--kdn-ink)}
  .kdn-gi-heat-head span{font-size:13.5px;color:var(--kdn-muted)}
  .kdn-gi-legend{display:flex;gap:10px;align-items:center;flex-wrap:wrap}
  .kdn-gi-legend span{display:inline-flex;align-items:center;gap:5px;font-size:12.5px;font-weight:600;color:var(--kdn-muted)}
  .kdn-gi-legend i{width:22px;height:14px;min-height:0!important;border-radius:4px;display:inline-block}
  .kdn-gi-heat{display:grid;gap:6px;align-items:stretch;min-width:420px}
  .kdn-gi-col{font-size:13px;font-weight:700;color:var(--kdn-muted);text-align:center;padding-bottom:2px;font-family:var(--kdn-num-font)}
  .kdn-gi-name{display:flex;flex-direction:column;justify-content:center;padding:0 6px;min-width:0}
  .kdn-gi-name b{font-size:14.5px;font-weight:700;color:var(--kdn-ink);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .kdn-gi-name small{font-size:12px;color:var(--kdn-muted)}
  .kdn-gi-name.is-total{border-top:2px solid var(--kdn-ink);padding-top:6px}
  .kdn-gi-cell{display:flex;align-items:center;justify-content:center;min-height:40px;border-radius:10px;font-size:13px;font-style:normal}
  .kdn-gi-cell b{font-family:var(--kdn-num-font);font-size:18px;font-weight:800;font-variant-numeric:tabular-nums}
  .kdn-gi-cell.l1{background:#e2531a;color:#ffffff}
  .kdn-gi-cell.l2{background:#f6a37a;color:#3b1505}
  .kdn-gi-cell.l3{background:#fde3d3;color:#7a2a08}
  .kdn-gi-cell.l4{background:#e5e7eb;color:#374151}
  .kdn-gi-cell.l0{background:repeating-linear-gradient(45deg,var(--kdn-surface-2) 0 6px,var(--kdn-surface) 6px 12px);color:var(--kdn-muted);box-shadow:inset 0 0 0 1px var(--kdn-line)}
  .kdn-gi-cell.is-total{border-top:2px solid var(--kdn-ink);border-radius:0 0 10px 10px;background:var(--kdn-accent-soft);color:var(--kdn-accent-text)}
  .kdn-gi-dist{display:flex;flex-direction:column;gap:8px}
  .kdn-gi-dist>span{font-size:13px;font-weight:700;color:var(--kdn-muted)}
  .kdn-gi-dist-bar{display:flex;height:30px;border-radius:10px;overflow:hidden;gap:2px}
  .kdn-gi-dist-bar i{min-height:30px;border-radius:0;font-size:12.5px;font-weight:800;white-space:nowrap;overflow:hidden}
  /* 성적 산출 결과 B: 학생 목록 + 상세 */
  .kdn-gr-empty{padding:28px;text-align:center;font-size:14px;color:var(--kdn-muted)}
  .kdn-gr-split{display:grid;grid-template-columns:minmax(260px,340px) minmax(0,1fr);gap:16px;align-items:start}
  @media (max-width:860px){.kdn-gr-split{grid-template-columns:minmax(0,1fr)}}
  .kdn-gr-list{display:flex;flex-direction:column;gap:2px;max-height:620px;overflow:auto;padding:12px;border-radius:20px;background:var(--kdn-surface);border:1px solid var(--kdn-line);outline:none}
  .kdn-gr-list:focus-visible{box-shadow:0 0 0 3px var(--kdn-accent-soft)}
  .kdn-gr-list-head{display:flex;justify-content:space-between;align-items:baseline;padding:4px 8px 10px;position:sticky;top:-12px;background:var(--kdn-surface);z-index:1}
  .kdn-gr-list-head b{font-size:16px;font-weight:800;color:var(--kdn-ink)}
  .kdn-gr-list-head span{font-size:12.5px;color:var(--kdn-muted)}
  .kdn-gr-list>button{flex:none;display:grid!important;grid-template-columns:34px minmax(0,1fr) auto 30px;gap:10px;align-items:center;padding:9px 10px!important;border-radius:12px!important;border:0!important;background:transparent!important;text-align:left;font:inherit;color:var(--kdn-ink);cursor:pointer;box-shadow:none!important;min-height:0!important}
  .kdn-gr-list>button:hover{background:var(--kdn-surface-2)!important}
  .kdn-gr-list>button.is-on{background:var(--kdn-accent-soft)!important;box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--kdn-accent) 45%,transparent)!important}
  .kdn-gr-list .no{font-family:var(--kdn-num-font);font-size:13px;font-weight:700;color:var(--kdn-muted);text-align:center}
  .kdn-gr-list .who{display:flex;flex-direction:column;min-width:0}
  .kdn-gr-list .who b{font-size:15px;font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .kdn-gr-list .who small{font-size:12px;color:var(--kdn-muted)}
  .kdn-gr-list .sc{font-family:var(--kdn-num-font);font-size:15.5px;font-weight:800;font-variant-numeric:tabular-nums}
  .kdn-gr-list .gr{display:inline-flex;align-items:center;justify-content:center;width:28px;height:26px;border-radius:8px;color:#ffffff;font-family:var(--kdn-num-font);font-size:13.5px;font-weight:800}
  .kdn-gr-list .gr.is-none{background:var(--kdn-surface-2);color:var(--kdn-muted)}
  .kdn-gr-detail{display:flex;flex-direction:column;gap:18px;padding:24px 26px;border-radius:20px;background:var(--kdn-surface);border:1px solid var(--kdn-line);min-width:0}
  .kdn-gr-detail-head{display:flex;align-items:center;gap:14px}
  .kdn-gr-detail-head>div{display:flex;flex-direction:column;gap:2px;min-width:0;flex:1}
  .kdn-gr-detail-head b{font-size:24px;font-weight:800;color:var(--kdn-ink);letter-spacing:-.02em}
  .kdn-gr-detail-head small{font-size:14px;color:var(--kdn-muted)}
  .kdn-gr-detail-head button{min-height:42px;padding:0 16px;border-radius:12px;font:inherit;font-size:14px;font-weight:700;cursor:pointer}
  .kdn-gr-avatar{width:52px;height:52px;flex:none;border-radius:16px;display:inline-flex;align-items:center;justify-content:center;background:linear-gradient(135deg,#ff9a66,#e2531a);color:#ffffff;font-size:22px;font-weight:800}
  .kdn-gr-kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:10px}
  .kdn-gr-kpis>div{display:flex;flex-direction:column;gap:3px;padding:14px 16px;border-radius:14px;background:var(--kdn-surface-2)}
  .kdn-gr-kpis span{font-size:12.5px;font-weight:600;color:var(--kdn-muted)}
  .kdn-gr-kpis b{font-family:var(--kdn-num-font);font-size:28px;font-weight:800;line-height:1.1;color:var(--kdn-ink);font-variant-numeric:tabular-nums}
  .kdn-gr-kpis b small{font-size:14px;font-weight:600;color:var(--kdn-muted)}
  .kdn-gr-kpis>div>small{font-size:12.5px;color:var(--kdn-muted)}
  .kdn-gr-kpis>div.is-dark{background:linear-gradient(160deg,#17181d,#26211d)!important}
  .kdn-gr-kpis>div.is-dark span{color:#ffb089}.kdn-gr-kpis>div.is-dark b{color:#ffffff}.kdn-gr-kpis>div.is-dark small{color:#cfccc5}
  .kdn-gr-kpis>div.is-accent{background:var(--kdn-accent-soft)}
  .kdn-gr-kpis>div.is-accent b{color:var(--kdn-accent-text)}
  .kdn-gr-parts,.kdn-gr-pos{display:flex;flex-direction:column;gap:8px}
  .kdn-gr-parts-head{display:flex;justify-content:space-between;align-items:baseline}
  .kdn-gr-parts-head b{font-size:15px;font-weight:800;color:var(--kdn-ink)}
  .kdn-gr-parts-head span{font-size:12.5px;color:var(--kdn-muted)}
  .kdn-gr-part{display:grid;grid-template-columns:minmax(90px,150px) minmax(0,1fr) 92px;gap:12px;align-items:center;padding:8px 0;border-bottom:1px solid var(--kdn-line)}
  .kdn-gr-part>span{font-size:14px;font-weight:600;color:var(--kdn-ink-soft);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .kdn-gr-part .bar{height:10px;border-radius:999px;background:var(--kdn-surface-2);overflow:hidden}
  .kdn-gr-part .bar i{display:block;height:100%;border-radius:999px;background:var(--kdn-accent)}
  .kdn-gr-part>b{font-family:var(--kdn-num-font);font-size:15px;font-weight:800;text-align:right;color:var(--kdn-ink)}
  .kdn-gr-part>b small{font-size:12px;font-weight:500;color:var(--kdn-muted)}
  .kdn-gr-pos .track{position:relative;height:12px;border-radius:999px;background:linear-gradient(90deg,#e2531a,#f6b26b 30%,#cbd5e1 70%,#64748b)}
  .kdn-gr-pos .track i{position:absolute;top:-6px;width:6px;height:24px;margin-left:-3px;border-radius:3px;background:var(--kdn-ink);box-shadow:0 0 0 2px var(--kdn-surface)}
  .kdn-gr-pos .axis{display:flex;justify-content:space-between;font-family:var(--kdn-num-font);font-size:12px;color:var(--kdn-muted)}
  /* 성적 산출 결과 C: 분포 차트 */
  .kdn-gr-dist{display:flex;flex-direction:column;gap:18px;padding:26px 30px;border-radius:22px;background:radial-gradient(700px 300px at 100% 0%,rgba(255,122,61,.18),rgba(255,122,61,0) 70%),linear-gradient(160deg,#17181d 0%,#23201d 100%)!important;color:#f4f1ea;border:1px solid #3a2d24;margin-bottom:14px}
  .kdn-gr-dist-head{display:flex;justify-content:space-between;gap:16px;flex-wrap:wrap}
  .kdn-gr-dist-head>div:first-child{display:flex;flex-direction:column;gap:6px}
  .kdn-gr-dist-head>div:first-child>span{font-size:13px;font-weight:700;color:#ffb089;letter-spacing:.05em}
  .kdn-gr-dist-head>div:first-child>b{font-size:26px;font-weight:800;letter-spacing:-.02em;color:#ffffff}
  .kdn-gr-dist-head>div:first-child>small{font-size:14px;color:#cfccc5}
  .kdn-gr-legend{display:flex;gap:10px;flex-wrap:wrap;align-items:flex-start;max-width:420px}
  .kdn-gr-legend span{display:inline-flex;align-items:center;gap:5px;font-size:13px;font-weight:700;color:#e7e3dc}
  .kdn-gr-legend i{width:11px;height:11px;border-radius:999px}
  .kdn-gr-plot{position:relative;margin:30px 10px 0}
  .kdn-gr-plot>button{position:absolute;transform:translateX(-50%);padding:0!important;min-height:0!important;border-radius:999px!important;border:1.5px solid rgba(23,24,29,.85)!important;cursor:pointer;box-shadow:none!important}
  .kdn-gr-plot>button.is-on,.kdn-gr-plot>button:hover{outline:3px solid #ffffff;z-index:3}
  .kdn-gr-plot .zone{position:absolute;top:22px;bottom:26px;background:color-mix(in srgb,var(--zc) 16%,transparent);border-top:3px solid color-mix(in srgb,var(--zc) 80%,transparent)}
  .kdn-gr-plot .zone em{position:absolute;left:50%;bottom:6px;transform:translateX(-50%);font-style:normal;font-size:13px;font-weight:800;color:color-mix(in srgb,var(--zc) 70%,#ffffff);white-space:nowrap;opacity:.95}
  .kdn-gr-plot .cut{position:absolute;top:22px;bottom:26px;z-index:1;border-left:2px solid rgba(255,255,255,.75)}
  .kdn-gr-plot .cut span{position:absolute;top:-22px;left:0;transform:translateX(-50%);padding:2px 8px;border-radius:7px;background:#ffffff;color:#1f2430;font-size:12px;font-weight:700;white-space:nowrap;font-family:var(--kdn-num-font);box-shadow:0 2px 6px rgba(0,0,0,.25)}
  .kdn-gr-plot .cut span b{color:#c2410c}
  .kdn-gr-plot .cut.alt span{top:-2px}
  .kdn-gr-plot .avg{position:absolute;top:40px;bottom:26px;z-index:1;border-left:2px dashed #ffb089}
  .kdn-gr-plot .avg span{position:absolute;top:0;left:5px;font-size:12px;font-weight:800;color:#ffb089;white-space:nowrap}
  .kdn-gr-plot .axis{position:absolute;left:0;right:0;bottom:0;height:24px;border-top:2px solid rgba(255,255,255,.2)}
  .kdn-gr-plot .axis span{position:absolute;top:6px;transform:translateX(-50%);font-family:var(--kdn-num-font);font-size:12.5px;color:#9aa0ab}
  .kdn-gr-dist-foot{display:grid;grid-template-columns:minmax(220px,2fr) repeat(4,minmax(80px,1fr));gap:10px}
  @media (max-width:760px){.kdn-gr-dist-foot{grid-template-columns:repeat(2,minmax(0,1fr))}.kdn-gr-dist-foot .tip{grid-column:1/-1}}
  .kdn-gr-dist-foot>div{display:flex;flex-direction:column;gap:4px;padding:12px 14px;border-radius:14px;background:rgba(255,255,255,.07)}
  .kdn-gr-dist-foot .tip{background:#ffffff}
  .kdn-gr-dist-foot .tip b{font-size:15px;font-weight:800;color:#1f2430}
  .kdn-gr-dist-foot .tip span{font-size:13px;color:#4a5262}
  .kdn-gr-dist-foot .stat span{font-size:12px;color:#9aa0ab}
  .kdn-gr-dist-foot .stat b{font-family:var(--kdn-num-font);font-size:22px;font-weight:800;color:#ffffff}
  /* 오른쪽 아래 떠 있는 바로가기·건의 버튼이 페이지 마지막 버튼(다음 단계 등)을 가리지 않도록 아래 여백 */
  .kdn-app{padding-bottom:max(110px,var(--kdn-float-gap,0px))!important}
  /* 학생 성적 시뮬레이터 */
  .kdn-sim{display:flex;flex-direction:column;gap:16px}
  .kdn-sim-empty{padding:28px;text-align:center;font-size:14px;color:var(--kdn-muted)}
  .kdn-sim-hero{display:grid;grid-template-columns:minmax(0,1fr) minmax(240px,360px);gap:24px;align-items:center;padding:24px 28px;border-radius:22px;background:radial-gradient(600px 240px at 0% 0%,rgba(255,122,61,.3),rgba(255,122,61,0) 70%),linear-gradient(135deg,#17181d 0%,#23201d 100%)!important;color:#f4f1ea;border:1px solid #3a2d24}
  @media (max-width:820px){.kdn-sim-hero{grid-template-columns:minmax(0,1fr)}}
  .kdn-sim-hero-copy{display:flex;flex-direction:column;gap:10px;min-width:0}
  .kdn-sim-hero-copy>span{font-size:13px;font-weight:700;color:#ffb089;letter-spacing:.05em}
  .kdn-sim-hero-copy>b{font-size:28px;font-weight:800;line-height:1.35;color:#ffffff;word-break:keep-all}
  .kdn-sim-hero-copy>b em{font-style:normal;font-family:var(--kdn-num-font);color:#ff9a66;font-variant-numeric:tabular-nums}
  .kdn-sim-hero-copy>b small{margin-left:10px;padding:3px 10px;border-radius:999px;background:rgba(255,255,255,.12);font-size:14px;font-weight:700;color:#e7e3dc;vertical-align:middle}
  .kdn-sim-hero-copy>b small.is-up{background:rgba(34,197,94,.2);color:#86efac}
  .kdn-sim-hero-copy>b small.is-down{background:rgba(239,68,68,.2);color:#fca5a5}
  .kdn-sim-hero-copy>p{margin:0;font-size:14.5px;color:#cfccc5}
  .kdn-sim-hero-copy>p strong{color:#ffffff;font-family:var(--kdn-num-font)}
  .kdn-sim-spark{width:100%;height:auto;overflow:visible}
  .kdn-sim-spark .line{stroke:#ff7a3d;stroke-width:3.5;stroke-linecap:round}
  .kdn-sim-spark .line.is-sim{stroke-dasharray:5 7;stroke:#ffb089}
  .kdn-sim-spark .dot{fill:#ff7a3d;stroke:#17181d;stroke-width:2}
  .kdn-sim-spark .dot.is-sim{fill:#17181d;stroke:#ffb089;stroke-width:2.5;stroke-dasharray:3 2}
  .kdn-sim-spark .val{fill:#ffffff;font-size:12.5px;font-weight:700;font-family:var(--kdn-num-font)}
  .kdn-sim-spark .sem{fill:#9aa0ab;font-size:11.5px;font-family:var(--kdn-num-font)}
  .kdn-sim-body{display:grid;grid-template-columns:minmax(0,1fr) 320px;gap:16px;align-items:start}
  @media (max-width:1100px){.kdn-sim-body{grid-template-columns:minmax(0,1fr)}}
  .kdn-sim-editor,.kdn-sim-side>div{display:flex;flex-direction:column;gap:12px;padding:20px 22px;border-radius:20px;background:var(--kdn-surface);border:1px solid var(--kdn-line);min-width:0}
  .kdn-sim-side{display:flex;flex-direction:column;gap:12px}
  .kdn-sim-tabs{display:flex;gap:6px;flex-wrap:wrap}
  .kdn-sim-tabs button{display:flex!important;flex-direction:column;align-items:flex-start;gap:2px;min-height:0!important;padding:10px 16px!important;border-radius:12px!important;border:1.5px solid var(--kdn-line)!important;background:var(--kdn-surface)!important;color:var(--kdn-ink)!important;font:inherit;cursor:pointer;box-shadow:none!important}
  .kdn-sim-tabs button b{font-size:14.5px;font-weight:700}
  .kdn-sim-tabs button small{font-size:12px;color:var(--kdn-muted)}
  .kdn-sim-tabs button.is-on{border:2px solid var(--kdn-accent)!important;background:var(--kdn-accent-soft)!important}
  .kdn-sim-tabs button.is-on small{color:var(--kdn-accent-text)}
  .kdn-sim-tools{display:flex;gap:8px;align-items:center;flex-wrap:wrap;font-size:13.5px;color:var(--kdn-ink-soft)}
  .kdn-sim-tools>button{display:inline-flex;align-items:center;gap:6px;min-height:38px;padding:0 12px;border-radius:10px;font:inherit;font-size:13.5px;font-weight:700;cursor:pointer}
  .kdn-sim-tools label{display:inline-flex;align-items:center;gap:6px;font-weight:600}
  .kdn-sim-tools select{height:38px;padding:0 10px;border-radius:10px;border:1.5px solid var(--kdn-control-line);background:var(--kdn-surface);color:var(--kdn-ink);font:inherit;font-size:13.5px}
  .kdn-sim-check input{width:16px;height:16px;accent-color:var(--kdn-accent)}
  .kdn-sim-table{display:flex;flex-direction:column;gap:6px;overflow-x:auto}
  .kdn-sim-row{display:grid;grid-template-columns:minmax(120px,1.3fr) minmax(96px,.8fr) 64px minmax(200px,1.6fr) 74px 38px;gap:8px;align-items:center;min-width:640px}
  .kdn-sim-row.is-head{font-size:12.5px;font-weight:700;color:var(--kdn-muted);padding:0 2px}
  .kdn-sim-row input,.kdn-sim-row select{height:40px;padding:0 10px;border-radius:10px;border:1.5px solid var(--kdn-control-line);background:var(--kdn-surface);color:var(--kdn-ink);font:inherit;font-size:14px;box-sizing:border-box;min-width:0;width:100%}
  .kdn-sim-row input[type=number]{font-family:var(--kdn-num-font);text-align:center}
  .kdn-sim-grades{display:flex;gap:4px;align-items:center}
  .kdn-sim-grades button{flex:1;min-width:30px;height:36px;min-height:0!important;padding:0!important;border-radius:9px!important;border:1.5px solid var(--kdn-control-line)!important;background:var(--kdn-surface)!important;color:var(--kdn-ink-soft)!important;font-family:var(--kdn-num-font);font-size:14px;font-weight:700;cursor:pointer;box-shadow:none!important}
  .kdn-sim-grades button.is-on{border-color:transparent!important;color:#ffffff!important}
  .kdn-sim-grades button.g1{background:#e2531a!important}.kdn-sim-grades button.g2{background:#f08a4b!important}.kdn-sim-grades button.g3{background:#d39a3a!important}
  .kdn-sim-grades button.g4{background:#64748b!important}.kdn-sim-grades button.g5,.kdn-sim-grades button.g6,.kdn-sim-grades button.g7,.kdn-sim-grades button.g8,.kdn-sim-grades button.g9{background:#475569!important}
  .kdn-sim-grades span{font-size:11.5px;color:var(--kdn-muted);white-space:nowrap;min-width:46px}
  .kdn-sim-grades span:not(.is-none){display:none}
  .kdn-sim-del{display:inline-flex;align-items:center;justify-content:center;width:36px;height:36px;padding:0;border-radius:10px;cursor:pointer}
  .kdn-sim-blank{padding:18px;border-radius:12px;background:var(--kdn-surface-2);font-size:14px;color:var(--kdn-muted);text-align:center}
  .kdn-sim-add{align-self:flex-start;display:inline-flex;align-items:center;gap:6px;min-height:40px;padding:0 14px;border-radius:10px;border:1.5px dashed var(--kdn-control-line)!important;background:transparent!important;color:var(--kdn-ink)!important;font:inherit;font-size:14px;font-weight:700;cursor:pointer}
  .kdn-sim-auto{display:flex;gap:8px;align-items:flex-start;margin:0;padding:10px 12px;border-radius:12px;background:var(--kdn-accent-soft);color:var(--kdn-ink-soft);font-size:13px;line-height:1.55}.kdn-sim-auto svg{flex:none;margin-top:3px;color:var(--kdn-accent)}.kdn-sim-auto b{color:var(--kdn-ink)}
  .kdn-sim-note{margin:0;font-size:12.5px;line-height:1.6;color:var(--kdn-muted)}
  .kdn-sim-groups-head,.kdn-sim-group{display:grid;grid-template-columns:minmax(0,1fr) 54px 64px 56px;gap:6px;align-items:baseline}
  .kdn-sim-groups-head{display:flex;justify-content:space-between}
  .kdn-sim-groups-head b,.kdn-sim-save>b,.kdn-sim-presets>b{font-size:15px;font-weight:800;color:var(--kdn-ink)}
  .kdn-sim-groups-head span{font-size:12.5px;color:var(--kdn-muted)}
  .kdn-sim-group{padding:8px 0;border-bottom:1px solid var(--kdn-line)}
  .kdn-sim-group span{font-size:14px;font-weight:600;color:var(--kdn-ink-soft)}
  .kdn-sim-group em{font-style:normal;font-family:var(--kdn-num-font);font-size:14px;color:var(--kdn-muted);text-align:right}
  .kdn-sim-group b{font-family:var(--kdn-num-font);font-size:19px;font-weight:800;color:var(--kdn-ink);text-align:right}
  .kdn-sim-group small{font-family:var(--kdn-num-font);font-size:12.5px;font-weight:700;color:var(--kdn-muted);text-align:right}
  .kdn-sim-group small.is-up{color:#16a34a}.kdn-sim-group small.is-down{color:#dc2626}
  .kdn-sim-save>div{display:flex;gap:6px}
  .kdn-sim-save input{flex:1;min-width:0;height:42px;padding:0 12px;border-radius:10px;border:1.5px solid var(--kdn-control-line);background:var(--kdn-surface);color:var(--kdn-ink);font:inherit;font-size:14px}
  .kdn-sim-save button{display:inline-flex;align-items:center;gap:6px;min-height:42px;padding:0 14px;border-radius:10px;border:0!important;background:var(--kdn-accent)!important;color:var(--kdn-accent-ink)!important;font:inherit;font-size:14px;font-weight:800;cursor:pointer}
  .kdn-sim-save button:disabled{opacity:.45;cursor:default}
  .kdn-sim-save small,.kdn-sim-presets small{font-size:12.5px;color:var(--kdn-muted);line-height:1.5}
  .kdn-sim-msg{color:var(--kdn-accent-text)!important;font-weight:600}
  .kdn-sim-preset{display:flex;gap:6px;align-items:stretch}
  .kdn-sim-preset>button:first-child{flex:1;display:flex!important;flex-direction:column;align-items:flex-start;gap:2px;min-height:0!important;padding:10px 12px!important;border-radius:12px!important;border:1px solid var(--kdn-line)!important;background:var(--kdn-surface-2)!important;color:var(--kdn-ink)!important;font:inherit;text-align:left;cursor:pointer;box-shadow:none!important}
  .kdn-sim-preset>button:first-child b{font-size:14.5px;font-weight:700}
  .kdn-sim-preset>button:first-child small{font-family:var(--kdn-num-font)}
  .kdn-sim-chips{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
  .kdn-sim-chips>span:first-child{font-size:13px;font-weight:700;color:var(--kdn-muted);margin-right:4px}
  .kdn-sim-chips button,.kdn-sim-chip{display:inline-flex!important;align-items:baseline;gap:6px;min-height:36px!important;padding:6px 12px!important;border-radius:999px!important;border:1.5px dashed var(--kdn-accent)!important;background:var(--kdn-surface)!important;color:var(--kdn-ink)!important;font:inherit;font-size:13.5px;cursor:pointer;box-shadow:none!important;box-sizing:border-box}
  .kdn-sim-chip{cursor:default}
  .kdn-sim-chips b{font-weight:700}
  .kdn-sim-chips small{font-family:var(--kdn-num-font);font-size:13px;font-weight:700;color:var(--kdn-accent-text)}
  .kdn-sim-chips button.is-on{border-style:solid!important;background:var(--kdn-accent-soft)!important}
  /* 학생 성적 비교 */
  .kdn-cmp{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.2fr);gap:14px}
  @media (max-width:900px){.kdn-cmp{grid-template-columns:minmax(0,1fr)}}
  .kdn-cmp-card{display:flex;flex-direction:column;gap:12px;padding:18px 20px;border-radius:18px;background:var(--kdn-surface);border:1px solid var(--kdn-line);min-width:0}
  .kdn-cmp-head{display:flex;justify-content:space-between;align-items:baseline;gap:8px}
  .kdn-cmp-head b{font-size:16px;font-weight:800;color:var(--kdn-ink)}
  .kdn-cmp-head span{font-size:12.5px;color:var(--kdn-muted)}
  .kdn-cmp-bars{display:flex;flex-direction:column;gap:8px}
  .kdn-cmp-bar{display:grid;grid-template-columns:24px minmax(90px,130px) minmax(0,1fr) 88px;gap:10px;align-items:center}
  .kdn-cmp-bar .rk{font-family:var(--kdn-num-font);font-size:14px;font-weight:800;color:var(--kdn-muted);text-align:center}
  .kdn-cmp-bar .nm{display:flex;align-items:center;gap:6px;font-size:14px;font-weight:700;color:var(--kdn-ink);min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .kdn-cmp-bar .nm i{width:9px;height:9px;border-radius:99px;flex:none}
  .kdn-cmp-bar .nm small{font-size:11.5px;font-weight:500;color:var(--kdn-muted)}
  .kdn-cmp-bar .tr{height:14px;border-radius:999px;background:var(--kdn-surface-2);overflow:hidden}
  .kdn-cmp-bar .tr i{display:block;height:100%;border-radius:999px}
  .kdn-cmp-bar .vl{display:flex;flex-direction:column;align-items:flex-end;line-height:1.15}
  .kdn-cmp-bar .vl b{font-family:var(--kdn-num-font);font-size:17px;font-weight:800;color:var(--kdn-ink)}
  .kdn-cmp-bar .vl small{font-size:11.5px;color:var(--kdn-muted)}
  .kdn-cmp-svg{width:100%;height:auto}
  .kdn-cmp-svg .grid{stroke:var(--kdn-line)}
  .kdn-cmp-svg .axis,.kdn-cmp-svg .sem{fill:var(--kdn-muted);font-size:11.5px;font-family:var(--kdn-num-font)}
  .kdn-cmp-legend{display:flex;gap:12px;flex-wrap:wrap}
  .kdn-cmp-legend span{display:inline-flex;align-items:center;gap:5px;font-size:13px;font-weight:700;color:var(--kdn-ink-soft)}
  .kdn-cmp-legend i{width:12px;height:4px;border-radius:2px}
  .kdn-cmp-chips{display:flex;gap:5px;flex-wrap:wrap}
  .kdn-cmp-chip{display:inline-flex;align-items:stretch;border-radius:8px;overflow:hidden;border:1px solid var(--kdn-line)}
  .kdn-cmp-chip small{display:flex;align-items:center;padding:4px 7px;background:var(--kdn-surface-2);font-size:11.5px;font-weight:600;color:var(--kdn-muted)}
  .kdn-cmp-chip b{display:flex;align-items:center;padding:4px 8px;font-family:var(--kdn-num-font);font-size:14px;font-weight:800;color:var(--kdn-ink)}
  .kdn-mpage-off{display:none!important}
  @media print{body.print-minimum-dashboard .kdn-mpage-off{display:block!important}body.print-minimum-dashboard .minimum-rule-grid.kdn-mpage-off{display:grid!important}}
  /* NAVI 상세 카드(접힌 상태): 왼쪽 대학 요약 · 오른쪽 전형별 컷 비교를 나란히 두어 세로 길이를 줄입니다 */
  .kdn-rc-top{display:grid;grid-template-columns:minmax(250px,320px) minmax(0,1fr);grid-template-areas:"id cuts" "key cuts" "act act";column-gap:18px;row-gap:10px;padding:16px 18px 12px;align-items:start}
  @media (max-width:980px){.kdn-rc-top{grid-template-columns:minmax(0,1fr);grid-template-areas:"id" "key" "cuts" "act"}}
  .kdn-rc-top>.kdn-rc-summary{display:contents!important}
  .kdn-rc-top>.kdn-rc-summary>div:first-child{grid-area:id;min-width:0}
  .kdn-rc-top>.kdn-rc-summary>div:nth-child(2):not(:last-child){grid-area:key;display:flex!important;align-items:baseline;flex-wrap:wrap;gap:8px!important;padding:8px 12px!important;border-left:0!important;border-radius:12px;background:var(--kdn-surface-2);min-width:0!important}
  .kdn-rc-top>.kdn-rc-summary>div:nth-child(2):not(:last-child) b{font-size:22px!important}
  .kdn-rc-top>.kdn-rc-summary>div:last-child{grid-area:act;display:flex!important;flex-wrap:wrap!important;gap:6px!important;justify-content:flex-end!important;padding-top:10px;border-top:1px solid var(--kdn-line)}
  .kdn-rc-top>.kdn-rc-summary>div:last-child button{min-height:36px!important;padding:0 12px!important;font-size:13px!important}
  .kdn-rc-cuts{grid-area:cuts;min-width:0}
  .kdn-rc-nocut{padding:14px;border-radius:12px;background:var(--kdn-surface-2);font-size:13.5px;color:var(--kdn-muted)}
  .kdn-rc-compact{border-left:4px solid var(--kdn-accent)!important}
  .kdn-nrt-row:hover{background:var(--kdn-surface-2)!important}
  /* 광덕고 대입 결과(새 UI) */
  .kdn-case-hero{display:grid;grid-template-columns:minmax(0,1fr);gap:18px;padding:26px 30px;border-radius:24px;background:radial-gradient(700px 260px at 0% 0%,rgba(255,122,61,.28),rgba(255,122,61,0) 70%),linear-gradient(135deg,#17181d 0%,#23201d 100%)!important;color:#f4f1ea;border:1px solid #3a2d24}
  .kdn-case-hero-copy span{font-size:13px;font-weight:700;color:#ffb089;letter-spacing:.05em}
  .kdn-case-hero-copy h2{margin:6px 0 6px;font-size:30px;font-weight:800;letter-spacing:-.02em;color:#ffffff}
  .kdn-case-hero-copy p{margin:0;font-size:14.5px;color:#cfccc5}
  .kdn-case-hero-copy p b{color:#ffffff}
  .kdn-case-kpis{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:10px}
  @media (max-width:900px){.kdn-case-kpis{grid-template-columns:repeat(2,minmax(0,1fr))}}
  .kdn-case-kpis>div{display:flex;flex-direction:column;gap:4px;padding:14px 16px;border-radius:16px;background:rgba(255,255,255,.07)}
  .kdn-case-kpis>div.is-accent{background:rgba(255,122,61,.16)}
  .kdn-case-kpis span{font-size:12.5px;color:#cfccc5}
  .kdn-case-kpis b{font-family:var(--kdn-num-font);font-size:30px;font-weight:800;line-height:1.05;color:#ffffff;font-variant-numeric:tabular-nums}
  .kdn-case-kpis b em{font-style:normal;font-size:16px;margin-left:2px;color:#ffb089}
  .kdn-case-kpis small{font-size:12px;color:#9aa0ab}
  .kdn-case-stack{display:flex;flex-direction:column;gap:8px}
  .kdn-case-stack .bar{display:flex;height:14px;border-radius:999px;overflow:hidden;gap:2px;background:rgba(255,255,255,.08)}
  .kdn-case-stack .bar i{display:block;height:100%}
  .kdn-case-stack .legend{display:flex;gap:16px;flex-wrap:wrap}
  .kdn-case-stack .legend span{display:inline-flex;align-items:center;gap:6px;font-size:13px;color:#cfccc5}
  .kdn-case-stack .legend i{width:10px;height:10px;border-radius:3px}
  .kdn-case-stack .legend b{font-family:var(--kdn-num-font);color:#ffffff}
  .kdn-case-stack .legend small{color:#9aa0ab}
  .kdn-case-top{display:grid;grid-template-columns:minmax(0,1.25fr) minmax(0,1fr);gap:14px;align-items:stretch}
  .kdn-case-top>*{margin:0!important;min-width:0}
  @media (max-width:980px){.kdn-case-top{grid-template-columns:minmax(0,1fr)}}
  .kdn-case-tabs{display:flex!important;gap:4px!important;padding:5px!important;border-radius:14px!important;background:var(--kdn-surface-2)!important;border:1px solid var(--kdn-line)}
  .kdn-case-tabs button{flex:1;min-height:44px;font-size:14.5px!important;border-radius:10px!important}
  .kdn-case-tabs button[style*="box-shadow"]{box-shadow:0 1px 3px rgba(20,24,33,.16),inset 0 -3px 0 var(--kdn-accent)!important;color:var(--kdn-accent-text)!important}
  .kdn-case-filterbar{display:flex;align-items:center;gap:12px;flex-wrap:wrap;padding:14px 18px;border-radius:16px;background:var(--kdn-surface);border:1px solid var(--kdn-line)}
  .kdn-case-filterbar-title{display:inline-flex;align-items:center;gap:8px;color:var(--kdn-ink)}
  .kdn-case-filterbar-title b{font-size:16px;font-weight:800}
  .kdn-case-filterbar-title span{padding:3px 10px;border-radius:999px;background:var(--kdn-accent-soft);color:var(--kdn-accent-text);font-size:12.5px;font-weight:700}
  .kdn-case-filterbar-chips{display:flex;gap:6px;flex-wrap:wrap;flex:1;min-width:0;align-items:center}
  .kdn-case-filterbar-chips em{font-style:normal;padding:4px 10px;border-radius:999px;background:var(--kdn-surface-2);border:1px solid var(--kdn-line);font-size:13px;font-weight:600;color:var(--kdn-ink-soft)}
  .kdn-case-filterbar-chips small{font-size:13px;color:var(--kdn-muted)}
  .kdn-case-reset,.kdn-case-open,.kdn-case-close{display:inline-flex;align-items:center;gap:6px;min-height:40px;padding:0 14px;border-radius:11px;font:inherit;font-size:13.5px;font-weight:700;cursor:pointer}
  .kdn-case-open{border:0!important;background:var(--kdn-ink)!important;color:var(--kdn-surface)!important}
  .kdn-case-close{float:right;margin:-4px 0 6px 10px}
  .kdn-case-table-toggle>summary{cursor:pointer;font-size:13.5px;font-weight:700;color:var(--kdn-ink-soft);padding:8px 0}
  .kdn-gband{display:flex;flex-direction:column;gap:8px;margin-bottom:16px}
  .kdn-gband-legend{display:flex;gap:14px;flex-wrap:wrap;align-items:center;font-size:13px;color:var(--kdn-ink-soft)}
  .kdn-gband-legend span{display:inline-flex;align-items:center;gap:5px;font-weight:600}
  .kdn-gband-legend i{width:11px;height:11px;border-radius:3px}
  .kdn-gband-legend small{margin-left:auto;color:var(--kdn-muted)}
  .kdn-gband-row{display:grid;grid-template-columns:80px minmax(0,1fr) 84px 96px;gap:12px;align-items:center;padding:6px 0;border-bottom:1px solid var(--kdn-line)}
  .kdn-gband-row.no-cut{grid-template-columns:80px minmax(0,1fr) 84px}
  .kdn-gband-row .lb{font-size:14.5px;font-weight:800;color:var(--kdn-ink)}
  .kdn-gband-row .tr{display:flex;align-items:center;gap:8px;min-width:0}
  .kdn-gband-row .fill{display:flex;height:18px;border-radius:6px;overflow:hidden;gap:1px;min-width:4px}
  .kdn-gband-row .fill i{display:block;height:100%}
  .kdn-gband-row .tr span{font-family:var(--kdn-num-font);font-size:12.5px;color:var(--kdn-muted);white-space:nowrap}
  .kdn-gband-row .rt,.kdn-gband-row .ct{display:flex;flex-direction:column;align-items:flex-end;line-height:1.15}
  .kdn-gband-row .rt b{font-family:var(--kdn-num-font);font-size:16px;font-weight:800;color:#15803d}
  .kdn-gband-row .ct b{font-family:var(--kdn-num-font);font-size:16px;font-weight:800;color:var(--kdn-ink)}
  .kdn-gband-row small{font-size:11.5px;color:var(--kdn-muted)}
  .kdn-case-strip{display:flex;gap:16px;flex-wrap:wrap;align-items:center;padding:12px 16px;border-radius:14px;background:var(--kdn-surface);border:1px solid var(--kdn-line);font-size:14px;color:var(--kdn-muted)}
  .kdn-case-strip>span{display:inline-flex;align-items:center;gap:6px}
  .kdn-case-strip b{font-family:var(--kdn-num-font);font-size:17px;font-weight:800;color:var(--kdn-ink)}
  .kdn-case-strip button{min-height:30px;padding:0 10px;border-radius:8px;font:inherit;font-size:13px;font-weight:700;cursor:pointer}
  .kdn-case-strip button.is-on{background:var(--kdn-ink)!important;color:var(--kdn-surface)!important;border-color:var(--kdn-ink)!important}
  .kdn-case-table-wrap{overflow-x:auto;border-radius:14px;border:1px solid var(--kdn-line)}
  .kdn-case-table{width:100%;min-width:900px;border-collapse:collapse;font-size:14px}
  .kdn-case-table th{padding:11px 12px;text-align:left;font-size:12.5px;font-weight:700;color:var(--kdn-muted);background:var(--kdn-surface-2);border-bottom:1px solid var(--kdn-line);white-space:nowrap}
  .kdn-case-table td{padding:11px 12px;border-bottom:1px solid var(--kdn-line);color:var(--kdn-ink-soft);vertical-align:middle}
  .kdn-case-table tbody tr{cursor:pointer;transition:background .12s}
  .kdn-case-table tbody tr:nth-child(even){background:rgba(100,116,139,.04)}
  .kdn-case-table tbody tr:hover{background:var(--kdn-accent-soft)}
  .kdn-case-table .n{text-align:right;font-family:var(--kdn-num-font);font-variant-numeric:tabular-nums}
  .kdn-case-table td.n b{font-size:15.5px;font-weight:800;color:var(--kdn-ink)}
  .kdn-case-table td.ok{color:#15803d;font-weight:800}.kdn-case-table td.no{color:#b91c1c;font-weight:700}
  .kdn-case-table .uni{display:inline-flex;align-items:center;gap:8px}
  .kdn-case-table .uni b{font-size:15px;font-weight:800;color:var(--kdn-ink)}
  .kdn-case-table .fav{display:inline-flex;align-items:center;justify-content:center;width:30px;height:30px;padding:0;border-radius:8px;border:1px solid var(--kdn-line);background:var(--kdn-surface);color:var(--kdn-muted);cursor:pointer}
  .kdn-case-table .fav.is-on{color:#e0a000;border-color:#f3d27a}
  .kdn-case-table .rate{display:inline-flex;align-items:center;gap:8px}
  .kdn-case-table .rate i{display:block;width:80px;height:8px;border-radius:999px;background:var(--kdn-surface-2);overflow:hidden}
  .kdn-case-table .rate em{display:block;height:100%;background:#16a34a;border-radius:999px}
  .kdn-case-table .rate small{font-family:var(--kdn-num-font);font-size:12.5px;font-weight:700;color:var(--kdn-ink-soft)}
  .kdn-case-table .go{color:var(--kdn-muted);text-align:right}
  /* 교과 × 학기 성취 지도 */
  .kdn-gh{display:grid;gap:6px;min-width:560px}
  .kdn-gh-corner{display:flex;align-items:flex-end;padding:0 8px 6px;font-size:12px;font-weight:700;color:var(--kdn-muted)}
  .kdn-gh-col{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;padding:10px 8px;border-radius:12px;background:var(--kdn-ink);color:var(--kdn-surface)}
  .kdn-gh-col b{font-size:14.5px;font-weight:800}
  .kdn-gh-col small{font-family:var(--kdn-num-font);font-size:12px;opacity:.75}
  .kdn-gh-row{display:flex;flex-direction:column;justify-content:center;gap:2px;padding:10px 12px;border-radius:12px;background:var(--kdn-surface-2);box-shadow:inset 4px 0 0 var(--c)}
  .kdn-gh-row b{font-size:15px;font-weight:800;color:var(--kdn-ink)}
  .kdn-gh-row small{font-family:var(--kdn-num-font);font-size:12px;color:var(--kdn-muted)}
  .kdn-gh-cell{display:flex;flex-wrap:wrap;align-content:center;gap:5px;padding:8px;border-radius:12px;border:1px solid var(--kdn-line);background:var(--kdn-surface);min-height:46px}
  .kdn-gh-cell.is-empty{justify-content:center;background:repeating-linear-gradient(45deg,var(--kdn-surface-2) 0 6px,var(--kdn-surface) 6px 12px)}
  .kdn-gh-cell.is-empty small{font-size:12px;color:var(--kdn-muted)}
  .kdn-gh-chip{display:inline-flex;align-items:stretch;border-radius:9px;overflow:hidden;font-size:13px;max-width:100%}
  .kdn-gh-chip em{font-style:normal;padding:5px 8px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:130px;background:rgba(255,255,255,.55);color:#1f2430}
  .kdn-gh-chip b{display:flex;align-items:center;padding:5px 9px;font-family:var(--kdn-num-font);font-size:15px;font-weight:800}
  .kdn-gh-chip.l1{background:#e2531a;color:#ffffff}.kdn-gh-chip.l2{background:#f6a37a;color:#3b1505}.kdn-gh-chip.l3{background:#fde3d3;color:#7a2a08}.kdn-gh-chip.l4{background:#e5e7eb;color:#374151}.kdn-gh-chip.l0{background:#f1f5f9;color:#475569;box-shadow:inset 0 0 0 1px #e2e8f0}
  .kdn-uni-panel{display:grid;gap:14px;padding:18px;border-radius:18px;background:var(--kdn-surface);border:1px solid var(--kdn-line)}
  .kdn-uni-toolbar{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
  .kdn-uni-toolbar>small{font-size:13px;color:var(--kdn-muted);font-family:var(--kdn-num-font)}
  .kdn-uni-search{display:inline-flex;align-items:center;gap:8px;flex:1 1 260px;min-width:0;max-width:420px;height:42px;padding:0 12px;border-radius:12px;border:1px solid var(--kdn-line);background:var(--kdn-surface-2);color:var(--kdn-muted)}
  .kdn-uni-search input{flex:1;min-width:0;border:0!important;outline:0;background:transparent!important;font:inherit;font-size:15px;color:var(--kdn-ink);box-shadow:none!important}
  .kdn-uni-search button{border:0;background:transparent;color:var(--kdn-muted);font-size:18px;cursor:pointer;padding:0 4px}
  .kdn-uni-sort{display:inline-flex;gap:4px;padding:3px;border-radius:11px;background:var(--kdn-surface-2);border:1px solid var(--kdn-line)}
  .kdn-uni-sort button{min-height:34px;padding:0 12px;border-radius:8px;border:0!important;background:transparent;font:inherit;font-size:13px;font-weight:700;color:var(--kdn-muted);cursor:pointer}
  .kdn-uni-sort button.is-on{background:var(--kdn-surface);color:var(--kdn-ink);box-shadow:0 1px 3px rgba(0,0,0,.12)}
  .kdn-uni-clear{margin-left:auto;min-height:34px;padding:0 12px;border-radius:9px;font:inherit;font-size:13px;font-weight:700;color:var(--kdn-accent);background:var(--kdn-accent-soft);cursor:pointer}
  .kdn-uni-table{min-width:760px}
  .kdn-uni-table td:first-child,.kdn-uni-table th:first-child{text-align:center!important}
  .kdn-uni-table tbody tr.is-selected{background:var(--kdn-accent-soft)!important}
  .kdn-uni-chip{padding:2px 8px;border-radius:999px;background:var(--kdn-accent);color:var(--kdn-accent-ink);font-size:11.5px;font-weight:800}
  .kdn-uni-pager{display:flex;align-items:center;justify-content:center;gap:10px;font-size:14px;color:var(--kdn-muted)}
  .kdn-uni-toolbar .kdn-uni-pager{margin-left:auto}
  .kdn-uni-pager b{font-family:var(--kdn-num-font);color:var(--kdn-ink)}
  .kdn-uni-pager button{min-height:32px;padding:0 12px;border-radius:8px;font:inherit;font-size:13px;font-weight:700;cursor:pointer}
  .kdn-uni-pager button:disabled{opacity:.4;cursor:default}
  .kdn-uni-two{display:grid;grid-template-columns:repeat(auto-fit,minmax(380px,1fr));gap:14px}
  .kdn-uni-card{display:grid;align-content:start;gap:12px;padding:16px;border-radius:14px;border:1px solid var(--kdn-line);background:var(--kdn-surface-2);min-width:0}
  .kdn-uni-card-title{font-size:15px;font-weight:800;color:var(--kdn-ink)}
  .kdn-uni-empty{font-size:14px;color:var(--kdn-muted)}
  .kdn-uni-next{display:flex;justify-content:flex-end}
  .kdn-uni-next button{display:inline-flex;align-items:center;gap:6px;min-height:42px;padding:0 18px;border-radius:12px;font:inherit;font-size:14.5px;font-weight:800;background:var(--kdn-accent)!important;color:var(--kdn-accent-ink)!important;border:0!important;cursor:pointer}
  @media (max-width:640px){.kdn-uni-two{grid-template-columns:1fr}.kdn-uni-panel{padding:12px}.kdn-uni-clear{margin-left:0}}
  .kdn-conn{display:grid;gap:14px;padding:20px;border-radius:20px;background:var(--kdn-surface);border:1px solid var(--kdn-line)}
  .kdn-conn-head{display:flex;justify-content:space-between;align-items:flex-start;gap:12px;flex-wrap:wrap}
  .kdn-conn-head b{display:block;font-size:20px;font-weight:800;color:var(--kdn-ink)}
  .kdn-conn-head span{font-size:14px;color:var(--kdn-muted)}
  .kdn-conn-ghost{min-height:34px;padding:0 12px;border-radius:9px;font:inherit;font-size:13.5px;font-weight:700;background:var(--kdn-surface);color:var(--kdn-ink-soft);cursor:pointer}
  .kdn-conn-bar{display:flex;align-items:stretch;gap:10px;flex-wrap:wrap;padding:12px;border-radius:14px;background:var(--kdn-surface-2);border:1px solid var(--kdn-line)}
  .kdn-conn-seg{display:inline-flex;gap:3px;padding:3px;border-radius:11px;background:var(--kdn-surface);border:1px solid var(--kdn-line);align-self:center}
  .kdn-conn-seg button{min-height:38px;padding:0 14px;border-radius:8px;border:0!important;background:transparent;font:inherit;font-size:14px;font-weight:700;color:var(--kdn-muted);cursor:pointer;white-space:nowrap}
  .kdn-conn-seg.sm button{min-height:32px;font-size:13px;padding:0 11px}
  .kdn-conn-seg button.is-on{background:var(--kdn-ink);color:var(--kdn-surface)}
  .kdn-conn-crit{display:flex;gap:6px;flex-wrap:wrap}
  .kdn-conn-crit span,.kdn-conn-field,.kdn-conn-total{display:flex;flex-direction:column;justify-content:center;gap:2px;padding:6px 12px;border-radius:10px;background:var(--kdn-surface);border:1px solid var(--kdn-line);min-width:0}
  .kdn-conn-crit small,.kdn-conn-field small,.kdn-conn-total small{font-size:11.5px;font-weight:600;color:var(--kdn-muted)}
  .kdn-conn-crit b{font-family:var(--kdn-num-font);font-size:17px;font-weight:800;color:var(--kdn-ink)}
  .kdn-conn-crit b.sm{font-family:inherit;font-size:13px;font-weight:700}
  .kdn-conn-field select{border:0!important;background:transparent!important;font:inherit;font-size:15px;font-weight:800;color:var(--kdn-ink);padding:0;min-width:110px;box-shadow:none!important}
  .kdn-conn-total{margin-left:auto;flex-direction:row;align-items:baseline;gap:5px;background:var(--kdn-accent-soft);border-color:transparent}
  .kdn-conn-total b{font-family:var(--kdn-num-font);font-size:24px;font-weight:800;color:var(--kdn-accent-text)}
  .kdn-conn-total span{font-size:13px;color:var(--kdn-accent-text)}
  .kdn-conn-bands{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
  .kdn-conn-bands .lb{font-size:13px;font-weight:700;color:var(--kdn-muted);margin-right:4px}
  .kdn-conn-bands>button:not(.kdn-conn-ghost){display:inline-flex;align-items:center;gap:6px;min-height:32px;padding:0 12px;border-radius:999px;border:1px solid;font:inherit;font-size:13.5px;font-weight:800;cursor:pointer}
  .kdn-conn-bands>button em{font-style:normal;font-family:var(--kdn-num-font);font-size:12px;opacity:.85}
  .kdn-conn-bands>button:disabled{opacity:.45;cursor:default}
  .kdn-conn-src{margin-left:auto;font-size:12.5px;color:var(--kdn-muted)}.kdn-conn-src b{font-family:var(--kdn-num-font);color:var(--kdn-ink-soft)}
  .kdn-conn-tools{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
  .kdn-conn-search{display:inline-flex;align-items:center;gap:8px;flex:1 1 260px;height:40px;padding:0 12px;border-radius:11px;border:1px solid var(--kdn-line);background:var(--kdn-surface-2);color:var(--kdn-muted)}
  .kdn-conn-search input{flex:1;min-width:0;border:0!important;outline:0;background:transparent!important;font:inherit;font-size:14.5px;color:var(--kdn-ink);box-shadow:none!important}
  .kdn-conn-search button{border:0;background:transparent;color:var(--kdn-muted);cursor:pointer;display:flex}
  .kdn-conn-table{min-width:980px}
  .kdn-conn-table th{padding:11px 14px!important;font-size:12.5px!important;font-weight:700!important;color:var(--kdn-muted)!important}
  .kdn-conn-table td{padding:11px 14px!important;border-bottom:1px solid var(--kdn-line)!important}
  .kdn-conn-table tbody tr:nth-child(even){background:transparent!important}
  .kdn-conn-table tbody tr:hover{background:var(--kdn-surface-2)!important}
  .kdn-conn-table .u{font-size:14.5px!important;font-weight:700!important}
  .kdn-conn-table .d{font-size:13.5px!important;font-weight:500!important}
  .kdn-conn-table td.n b{font-size:15px!important;font-weight:700!important}
  .kdn-conn-table td.n b[style]{font-size:14px!important}
  .kdn-conn-table .kdn-conn-band{display:inline-block;padding:3px 10px!important;border-radius:999px!important;border:1px solid!important;font-size:12.5px!important;font-weight:700!important}
  .kdn-conn-table td:nth-child(7){color:var(--kdn-muted);font-size:13px}
  .kdn-conn-table .kdn-conn-school{border:0!important;background:transparent!important;padding:0!important;gap:7px!important}
  .kdn-conn-table .kdn-conn-school .rate i{width:64px!important;height:7px!important}
  .kdn-conn-table .kdn-conn-school small{min-width:40px;text-align:right;font-family:var(--kdn-num-font);font-weight:700;color:var(--kdn-ink-soft)}
  .kdn-conn-table td.go{width:36px;color:var(--kdn-muted)}
  .kdn-conn-table th.n,.kdn-conn-table td.n,.kdn-conn-table th.c,.kdn-conn-table td.c{text-align:center!important}.kdn-conn-table td.n{font-variant-numeric:tabular-nums}
  .kdn-conn-table td{vertical-align:middle}
  .kdn-conn-table .u{display:block;font-size:15px;font-weight:800;color:var(--kdn-ink)}
  .kdn-conn-table .d{display:block;font-size:14px;font-weight:600;color:var(--kdn-ink-soft)}
  .kdn-conn-table .m{font-size:12px;color:var(--kdn-muted)}.kdn-conn-table .warn{font-style:normal;color:#b91c1c;font-weight:700}
  .kdn-conn-table .t{display:block;font-size:13.5px;color:var(--kdn-ink-soft)}
  .kdn-conn-table .src{display:inline-block;margin-top:3px;padding:1px 7px;border-radius:6px;font-size:11.5px;font-weight:700}
  .kdn-conn-table .src.off{background:#e6f4ea;color:#15803d}.kdn-conn-table .src.int{background:#eef2ff;color:#4338ca}
  [data-kd-ui="dark"] .vp .vppf-paper.vppf-form,[data-kd-ui="dark"] .vp .vppf-form .sheet{background:#fff!important;color:#000!important}
  [data-kd-ui="dark"] .kdn-conn-table .src.off{background:rgba(34,197,94,.14);color:#86efac}[data-kd-ui="dark"] .kdn-conn-table .src.int{background:rgba(129,140,248,.16);color:#c7d2fe}
  .kdn-conn-table tr.is-selected{background:var(--kdn-accent-soft)!important}
  .kdn-conn-table td.fv{width:44px}
  .kdn-conn-school{display:inline-flex;align-items:center;gap:5px;padding:4px 8px;border-radius:8px;border:1px solid var(--kdn-line)!important;background:var(--kdn-surface);font:inherit;font-size:13px;color:var(--kdn-muted);cursor:pointer;white-space:nowrap}
  .kdn-conn-school b{font-family:var(--kdn-num-font);font-size:14px;color:var(--kdn-ink)}.kdn-conn-school b.ok{color:#15803d}
  .kdn-conn-school .rate i{display:block;width:44px;height:6px;border-radius:99px;background:var(--kdn-surface-2);overflow:hidden}.kdn-conn-school .rate em{display:block;height:100%;background:#16a34a}
  .kdn-conn-school:hover{border-color:var(--kdn-accent)!important;color:var(--kdn-accent-text)}
  .kdn-conn-empty{padding:28px;text-align:center;border-radius:14px;border:1px dashed var(--kdn-line);color:var(--kdn-muted);font-size:14.5px}
  .kdn-conn-note{margin:0;font-size:12.5px;line-height:1.6;color:var(--kdn-muted)}
  .kdn-conn-card{display:grid;gap:10px;padding:14px;border-radius:14px;border:1px solid var(--kdn-line);background:var(--kdn-surface);cursor:pointer}
  .kdn-conn-card:hover{border-color:var(--kdn-accent)}
  .kdn-conn-card .top{display:flex;justify-content:space-between;gap:8px}.kdn-conn-card .top b{display:block;font-size:16px;font-weight:800;color:var(--kdn-ink)}.kdn-conn-card .top span{display:block;font-size:14px;color:var(--kdn-ink-soft)}.kdn-conn-card .top small{font-size:12px;color:var(--kdn-muted)}
  .kdn-conn-card .nums{display:grid;grid-template-columns:repeat(3,1fr);gap:6px}.kdn-conn-card .nums span{padding:7px 9px;border-radius:9px;background:var(--kdn-surface-2)}.kdn-conn-card .nums small{display:block;font-size:11.5px;color:var(--kdn-muted)}.kdn-conn-card .nums b{font-family:var(--kdn-num-font);font-size:16px;font-weight:800;color:var(--kdn-ink)}
  .kdn-conn-card .foot{display:flex;justify-content:space-between;align-items:center}
  .kdn-conn-link{border:0;background:transparent;font:inherit;font-size:13px;font-weight:700;color:var(--kdn-accent-text);cursor:pointer}
  .kdn-conn .fav{display:inline-flex;align-items:center;justify-content:center;width:30px;height:30px;padding:0;border-radius:8px;border:1px solid var(--kdn-line);background:var(--kdn-surface);color:var(--kdn-muted);cursor:pointer}
  .kdn-conn .fav.is-on{color:#e0a000;border-color:#f3d27a}
  @media (max-width:640px){.kdn-conn{padding:12px}.kdn-conn-total{margin-left:0}.kdn-conn-src{margin-left:0;width:100%}}
  .kdn-case-layout-switch{display:flex;align-items:center;justify-content:flex-end;gap:10px;flex-wrap:wrap}
  .kdn-case-layout-switch>span{font-size:13px;font-weight:700;color:var(--kdn-muted)}
  .kdn-case-layout-switch>div{display:inline-flex;gap:3px;padding:3px;border-radius:11px;background:var(--kdn-surface-2);border:1px solid var(--kdn-line)}
  .kdn-case-layout-switch button{min-height:32px;padding:0 13px;border-radius:8px;border:0!important;background:transparent;font:inherit;font-size:13px;font-weight:700;color:var(--kdn-muted);cursor:pointer}
  .kdn-case-layout-switch button.is-on{background:var(--kdn-ink);color:var(--kdn-surface)}
  .kdn-case-a-grid{display:grid;grid-template-columns:230px minmax(0,1fr);gap:18px;align-items:start}
  .kdn-case-a-side{position:sticky;top:76px;display:grid;gap:12px}
  .kdn-case-a-main{display:grid;gap:14px;min-width:0}
  .kdn-case-a-main>*{margin:0!important}
  .kdn-case-a-nav{display:grid;gap:2px;padding:8px;border-radius:16px;background:var(--kdn-surface);border:1px solid var(--kdn-line)}
  .kdn-case-a-nav button{display:flex;align-items:center;justify-content:space-between;min-height:44px;padding:0 12px;border-radius:11px;border:0;background:transparent;font:inherit;font-size:14.5px;font-weight:700;color:var(--kdn-ink-soft);cursor:pointer;text-align:left}
  .kdn-case-a-nav button svg{opacity:.35}
  .kdn-case-a-nav button:hover{background:var(--kdn-surface-2)}
  .kdn-case-a-nav button.is-on{background:var(--kdn-accent-soft);color:var(--kdn-accent-text)}.kdn-case-a-nav button.is-on svg{opacity:1}
  .kdn-case-a-cond{display:grid;gap:8px;padding:14px;border-radius:16px;background:var(--kdn-surface);border:1px solid var(--kdn-line)}
  .kdn-case-a-cond>b{font-size:13.5px;color:var(--kdn-ink)}
  .kdn-case-a-cond .cnt{display:flex;align-items:baseline;gap:5px}.kdn-case-a-cond .cnt b{font-family:var(--kdn-num-font);font-size:24px;font-weight:800;color:var(--kdn-accent-text)}.kdn-case-a-cond .cnt span{font-size:12.5px;color:var(--kdn-muted)}
  .kdn-case-a-cond .chips{display:flex;flex-wrap:wrap;gap:5px}.kdn-case-a-cond .chips span{padding:3px 9px;border-radius:999px;background:var(--kdn-surface-2);font-size:12px;font-weight:700;color:var(--kdn-ink-soft)}
  .kdn-case-a-cond small{font-size:12.5px;color:var(--kdn-muted)}
  .kdn-case-a-cond>button{justify-self:start;min-height:30px;padding:0 10px;border-radius:8px;font:inherit;font-size:12.5px;font-weight:700;color:var(--kdn-accent-text);background:transparent;cursor:pointer}
  .kdn-case-a-cond .stu{display:grid;gap:2px;padding-top:8px;border-top:1px solid var(--kdn-line)}.kdn-case-a-cond .stu b{font-size:15px;color:var(--kdn-ink)}.kdn-case-a-cond .stu span{font-size:12.5px;color:var(--kdn-muted)}
  @media (max-width:900px){.kdn-case-a-grid{grid-template-columns:minmax(0,1fr)}.kdn-case-a-side{position:static}.kdn-case-a-nav{grid-auto-flow:column;grid-auto-columns:max-content;overflow-x:auto}.kdn-case-a-nav button svg{display:none}}
  .kdn-case-b-step{display:grid;gap:14px;padding:18px;border-radius:20px;background:var(--kdn-surface);border:1px solid var(--kdn-line)}
  .kdn-case-b-step>*{margin:0!important}
  .kdn-case-b-step.is-result{padding:14px}
  .kdn-case-b-guide{display:grid;gap:4px;padding:14px 16px;border-radius:14px;background:linear-gradient(160deg,#17181d,#2a221c);color:#f4f1ea}
  .kdn-case-b-guide b{font-size:17px;color:#ffffff}.kdn-case-b-guide span{font-size:13.5px;color:#cfccc5}
  .kdn-case-b-next{display:flex;justify-content:flex-end;gap:8px;flex-wrap:wrap}
  .kdn-case-b-next button{min-height:42px;padding:0 18px;border-radius:12px;font:inherit;font-size:14.5px;font-weight:800;cursor:pointer;background:var(--kdn-accent)!important;color:var(--kdn-accent-ink)!important;border:0!important}
  .kdn-case-b-next button.ghost{background:var(--kdn-surface)!important;color:var(--kdn-ink-soft)!important;border:1px solid var(--kdn-line)!important}
  .kdn-case-c-hero{display:grid;gap:14px;padding:26px 28px;border-radius:24px;background:radial-gradient(700px 260px at 0% 0%,rgba(255,122,61,.28),rgba(255,122,61,0)),linear-gradient(160deg,#17181d,#2a221c);color:#f4f1ea}
  .kdn-case-c-copy span{font-size:13px;font-weight:700;color:#ffb089}
  .kdn-case-c-copy h2{margin:4px 0;font-size:26px;font-weight:800;color:#ffffff}
  .kdn-case-c-copy small{font-size:13.5px;color:#cfccc5}
  .kdn-case-c-search{display:flex;align-items:center;gap:10px;height:56px;padding:0 18px;border-radius:15px;background:#ffffff;color:#5d6574}
  .kdn-case-c-search input{flex:1;min-width:0;border:0!important;outline:0;background:transparent!important;font:inherit;font-size:18px;font-weight:600;color:#1f2430!important;box-shadow:none!important}
  .kdn-case-c-search button{border:0;background:transparent;color:#5d6574;font-size:22px;cursor:pointer}
  .kdn-case-c-results{display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:12px}
  .kdn-case-c-results>div{display:grid;align-content:start;gap:4px;padding:10px;border-radius:14px;background:rgba(255,255,255,.06)}
  .kdn-case-c-results small,.kdn-case-c-chips small{font-size:12.5px;font-weight:700;color:#ffb089;padding:2px 6px}
  .kdn-case-c-results button{display:flex;justify-content:space-between;gap:10px;align-items:baseline;padding:9px 10px;border-radius:10px;border:0;background:transparent;font:inherit;text-align:left;cursor:pointer;color:#f4f1ea}
  .kdn-case-c-results button:hover{background:rgba(255,255,255,.1)}
  .kdn-case-c-results button b{font-size:15px;font-weight:700}.kdn-case-c-results button span{font-size:12.5px;color:#cfccc5;white-space:nowrap}
  .kdn-case-c-results em{font-style:normal;font-size:13px;color:#a8a49c;padding:6px}
  .kdn-case-c-chips{display:flex;flex-wrap:wrap;align-items:center;gap:6px}
  .kdn-case-c-chips button{min-height:32px;padding:0 12px;border-radius:999px;border:0;background:#2e3040;color:#f4f1ea;font:inherit;font-size:13px;font-weight:600;cursor:pointer}
  .kdn-case-c-chips button:hover{background:#e2531a}
  .kdn-case-c-tabs{display:flex;gap:6px;flex-wrap:wrap;padding-top:12px;border-top:1px solid rgba(255,255,255,.12)}
  .kdn-case-c-tabs button{min-height:36px;padding:0 14px;border-radius:10px;border:0;background:transparent;color:#cfccc5;font:inherit;font-size:14px;font-weight:700;cursor:pointer}
  .kdn-case-c-tabs button.is-on{background:#ffffff;color:#1f2430}
  .kdn-case-c-more{border-radius:16px;background:var(--kdn-surface);border:1px solid var(--kdn-line)}
  .kdn-case-c-more>summary{display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;padding:14px 18px;font-size:14.5px;font-weight:700;color:var(--kdn-ink);cursor:pointer}
  .kdn-case-c-more>summary span{font-size:13px;font-weight:600;color:var(--kdn-muted)}
  .kdn-case-c-more-body{display:grid;gap:14px;padding:0 14px 14px}.kdn-case-c-more-body>*{margin:0!important}
  .admission-case-ui .admission-quick-filter{background:var(--kdn-surface)!important;border:1px solid var(--kdn-line)!important;border-radius:16px!important}
  .admission-case-ui .admission-quick-filter-group{background:var(--kdn-surface-2)!important;border-color:var(--kdn-line)!important}
  .admission-case-ui .admission-filter-chip{min-height:36px!important;border-radius:999px!important;background:var(--kdn-surface)!important;color:var(--kdn-ink-soft)!important;border:1px solid var(--kdn-line)!important;font-weight:700!important;box-shadow:none!important}
  .admission-case-ui .admission-filter-chip.is-active{background:var(--kdn-ink)!important;color:var(--kdn-surface)!important;border-color:var(--kdn-ink)!important}
  .admission-case-ui .admission-quick-filter-note{color:var(--kdn-muted)!important;font-size:12.5px!important}
  .kdn-minb{display:grid;gap:12px}
  .kdn-minb-sum{display:flex;flex-wrap:wrap;align-items:stretch;gap:8px}
  .kdn-minb-sum button{display:grid;gap:2px;min-width:110px;padding:10px 14px;border-radius:14px;border:1px solid var(--kdn-line);background:var(--kdn-surface);text-align:left;font:inherit;cursor:pointer}
  .kdn-minb-sum button small{font-size:12.5px;font-weight:700;color:var(--kdn-muted)}
  .kdn-minb-sum button b{font-family:var(--kdn-num-font);font-size:22px;font-weight:800;color:var(--kdn-ink)}
  .kdn-minb-sum button.ok b{color:#15803d}.kdn-minb-sum button.no b{color:#b91c1c}.kdn-minb-sum button.rv b{color:#a16207}
  .kdn-minb-sum button.is-on{border-color:var(--kdn-accent);box-shadow:0 0 0 2px var(--kdn-accent-soft);background:var(--kdn-accent-soft)}
  .kdn-minb-sum .hint{align-self:center;font-size:12.5px;color:var(--kdn-muted);margin-left:4px}
  .kdn-minb-uni{border:1px solid var(--kdn-line);border-radius:16px;background:var(--kdn-surface);overflow:hidden}
  .kdn-minb-uni>header{display:flex;align-items:center;gap:10px;flex-wrap:wrap;padding:11px 16px;background:var(--kdn-surface-2);border-bottom:1px solid var(--kdn-line)}
  .kdn-minb-uni>header>b{font-size:16px;font-weight:800;color:var(--kdn-ink)}
  .kdn-minb-uni>header .rg{padding:2px 9px;border-radius:999px;background:var(--kdn-surface);border:1px solid var(--kdn-line);font-size:12px;font-weight:700;color:var(--kdn-ink-soft)}
  .kdn-minb-uni>header .ct{font-size:13px;color:var(--kdn-muted)}.kdn-minb-uni>header .ct b{color:#15803d;font-family:var(--kdn-num-font)}
  .kdn-minb-uni>header .cs{margin-left:auto;border:0;background:transparent;font:inherit;font-size:13px;font-weight:700;color:var(--kdn-accent-text);cursor:pointer}
  .kdn-minb-row{border-top:1px solid var(--kdn-line)}
  .kdn-minb-row:first-of-type{border-top:0}
  .kdn-minb-row .line{display:grid;grid-template-columns:34px minmax(170px,1.25fr) minmax(150px,1fr) minmax(240px,1.25fr) 122px 112px;gap:12px;align-items:center;padding:9px 14px}
  .kdn-minb-row.s-unsatisfied .line{box-shadow:inset 3px 0 0 #dc2626}
  .kdn-minb-row.s-satisfied .line,.kdn-minb-row.s-no-minimum .line{box-shadow:inset 3px 0 0 #16a34a}
  .kdn-minb-row .fav{display:inline-flex;align-items:center;justify-content:center;width:28px;height:28px;padding:0;border-radius:8px;border:1px solid var(--kdn-line);background:var(--kdn-surface);color:var(--kdn-muted);cursor:pointer}
  .kdn-minb-row .fav.is-on{color:#e0a000;border-color:#f3d27a}
  .kdn-minb-row .dep{display:grid;gap:1px;min-width:0}.kdn-minb-row .dep b{font-size:14.5px;font-weight:800;color:var(--kdn-ink)}.kdn-minb-row .dep span{font-size:13px;color:var(--kdn-ink-soft)}.kdn-minb-row .dep small{font-size:11.5px;color:var(--kdn-muted)}
  .kdn-minb-row .subj{min-width:0;font-size:12.5px}
  .kdn-minb-row .cmp{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
  .kdn-minb-row .cmp .need,.kdn-minb-row .cmp .mine{display:grid;gap:0;padding:4px 10px;border-radius:9px}
  .kdn-minb-row .cmp .need{background:#fff7e6;color:#8a5a12}.kdn-minb-row .cmp .mine{background:#eef4ff;color:#2b5588}
  .kdn-minb-row .cmp small{font-size:10.5px;font-weight:700;opacity:.85}.kdn-minb-row .cmp b{font-family:var(--kdn-num-font);font-size:15px;font-weight:800}
  .kdn-minb-row .cmp .arrow{color:var(--kdn-muted);font-size:13px}
  .kdn-minb-row .cmp em{font-style:normal;font-size:12.5px;font-weight:800;padding:2px 8px;border-radius:999px}.kdn-minb-row .cmp em.up{background:#e6f4ea;color:#15803d}.kdn-minb-row .cmp em.down{background:#fdecea;color:#b91c1c}
  .kdn-minb-row .cmp .none{font-size:13px;font-weight:700;color:var(--kdn-muted)}
  .kdn-minb-row .mt{color:var(--kdn-muted)}
  .kdn-minb-row .st{justify-self:start;padding:4px 10px!important;border-radius:999px!important;font-size:12.5px!important;font-weight:800!important;white-space:nowrap}
  .kdn-minb-row .act{display:flex;align-items:center;justify-content:flex-end;gap:6px;flex-wrap:wrap}
  .kdn-minb-row .more{min-height:28px;padding:0 10px;border-radius:8px;border:1px solid var(--kdn-line);background:var(--kdn-surface);font:inherit;font-size:12.5px;font-weight:700;color:var(--kdn-ink-soft);cursor:pointer}
  .kdn-minb-row.is-open .more{background:var(--kdn-ink);color:var(--kdn-surface);border-color:var(--kdn-ink)}
  .kdn-minb-row .detail{display:flex;flex-wrap:wrap;gap:6px 14px;padding:10px 16px 12px 60px;background:var(--kdn-surface-2);font-size:13px;line-height:1.55;color:var(--kdn-ink-soft)}
  .kdn-minb-row .detail span{max-width:100%;overflow-wrap:anywhere}.kdn-minb-row .detail .src{color:var(--kdn-muted)}.kdn-minb-row .detail .adv{color:#a16207;font-weight:700}.kdn-minb-row .detail .elg{color:#9c5a1d}
  .kdn-mcalc{display:grid;grid-template-columns:52px minmax(0,1fr);align-items:center;gap:8px 12px}
  .kdn-mcalc.in-row{padding:2px 16px 12px 60px}
  .kdn-mcalc .mc-lb{font-size:12px;font-weight:800;color:var(--kdn-muted)}
  .kdn-mcalc .mc-mine{display:flex;flex-wrap:wrap;gap:5px}
  .kdn-mcalc .mc-g{white-space:nowrap;display:inline-flex;align-items:baseline;gap:5px;padding:3px 9px;border-radius:8px;border:1px dashed var(--kdn-line);color:var(--kdn-muted)}
  .kdn-mcalc .mc-g small{font-size:11.5px;font-weight:700}.kdn-mcalc .mc-g b{font-family:var(--kdn-num-font);font-size:14px;font-weight:800}
  .kdn-mcalc .mc-g.on{border:1px solid #9fb6d6;background:#eef4ff;color:#23466f}
  .kdn-mcalc .mc-g.on.ok{border-color:#9fd3b0;background:#e6f4ea;color:#15803d}
  .kdn-mcalc .mc-g.on.no{border-color:#f0aaa3;background:#fdecea;color:#b91c1c}
  .kdn-mcalc .mc-judge{display:flex;align-items:center;gap:8px 10px;flex-wrap:wrap}
  .kdn-mcalc .mc-need{white-space:nowrap;display:inline-flex;align-items:baseline;gap:7px;padding:5px 12px;border-radius:10px;background:var(--kdn-ink);color:var(--kdn-surface)}
  .kdn-mcalc .mc-need small{font-size:11.5px;font-weight:700;opacity:.8}.kdn-mcalc .mc-need b{font-family:var(--kdn-num-font);font-size:16px;font-weight:900;letter-spacing:-.01em}
  .kdn-mcalc .mc-sum{white-space:nowrap;display:inline-flex;align-items:baseline;gap:6px;padding:5px 11px;border-radius:10px;border:1px solid}
  .kdn-mcalc .mc-sum small{font-size:11.5px;font-weight:700}.kdn-mcalc .mc-sum b{font-family:var(--kdn-num-font);font-size:16px;font-weight:900}
  .kdn-mcalc .mc-sum.no{background:#fdecea;border-color:#f5c2bd;color:#b91c1c}.kdn-mcalc .mc-sum.ok{background:#e6f4ea;border-color:#b7e0c3;color:#15803d}
  .kdn-mcalc .mc-bar{position:relative;flex:1 1 220px;min-width:180px;max-width:420px;height:24px;margin:22px 0 0 4px;border-radius:7px;background:var(--kdn-surface-2)}
  .kdn-mcalc .mc-bar .mc-seg{position:absolute;top:0;bottom:0;background:#c7d4e6;border-right:2px solid var(--kdn-surface);display:flex;align-items:center;justify-content:center;overflow:hidden}
  .kdn-mcalc .mc-bar .mc-seg:first-child{border-radius:7px 0 0 7px}
  .kdn-mcalc .mc-bar .mc-seg em{font-style:normal;font-size:11.5px;font-weight:800;color:#2b4260;white-space:nowrap}
  .kdn-mcalc .mc-bar .mc-gap{position:absolute;top:0;bottom:0;border-radius:0 7px 7px 0}
  .kdn-mcalc .mc-bar .mc-gap.no{background:repeating-linear-gradient(135deg,rgba(220,38,38,.55) 0 5px,rgba(220,38,38,.3) 5px 10px)}
  .kdn-mcalc .mc-bar .mc-gap.ok{background:repeating-linear-gradient(135deg,rgba(22,163,74,.22) 0 5px,rgba(22,163,74,.1) 5px 10px);border:1px dashed #16a34a}
  .kdn-mcalc .mc-bar .mc-cut{position:absolute;top:-6px;bottom:-6px;width:0;border-left:3px solid var(--kdn-ink)}
  .kdn-mcalc .mc-bar .mc-cut em{position:absolute;bottom:100%;left:0;transform:translate(-50%,-2px);white-space:nowrap;padding:1px 6px;border-radius:6px;background:var(--kdn-ink);color:var(--kdn-surface);font-style:normal;font-family:var(--kdn-num-font);font-size:11.5px;font-weight:900}
  .kdn-mcalc .mc-tip{justify-self:start;display:inline-flex;align-items:center;gap:6px;flex-wrap:wrap;padding:4px 10px;border-radius:9px;background:#fff7e6;color:#8a5a12;font-size:12.5px}
  .kdn-mcalc .mc-tip b{font-family:var(--kdn-num-font);font-weight:800}.kdn-mcalc .mc-tip b+b::before{content:"또는 ";font-family:inherit;font-weight:600}
  .kdn-mcalc .mc-tip small{font-size:12.5px;font-weight:600}
  .kdn-mcalc.is-compact{grid-template-columns:minmax(0,1fr);gap:7px;padding:9px 10px 10px;border-radius:10px;background:var(--kdn-surface)}
  .kdn-mcalc.is-compact .mc-lb{display:none}
  .kdn-mcalc.is-compact .mc-bar{flex-basis:100%;max-width:none;margin:22px 0 0}
  /* 업무 인수인계 단계의 참고 메모(*): 다크에서도 눈에 띄게(호박색 바탕 · 밝은 글씨 · 테두리) */
  [data-kd-ui="dark"] .kho-detail .dn{background:rgba(234,179,8,.14)!important;border:1px solid rgba(234,179,8,.38)!important;color:#fde68a!important;font-weight:600}[data-kd-ui="dark"] .kho-detail .dn svg{color:#facc15!important}
  [data-kd-ui="dark"] .kdn-mcalc .mc-g.on{background:rgba(96,165,250,.16);border-color:rgba(96,165,250,.4);color:#bcd5ff}
  [data-kd-ui="dark"] .kdn-mcalc .mc-g.on.ok,[data-kd-ui="dark"] .kdn-mcalc .mc-sum.ok{background:rgba(34,197,94,.14);border-color:rgba(34,197,94,.35);color:#86efac}
  [data-kd-ui="dark"] .kdn-mcalc .mc-g.on.no,[data-kd-ui="dark"] .kdn-mcalc .mc-sum.no{background:rgba(239,68,68,.16);border-color:rgba(239,68,68,.38);color:#fca5a5}
  [data-kd-ui="dark"] .kdn-mcalc .mc-bar .mc-seg{background:#3b4d66}[data-kd-ui="dark"] .kdn-mcalc .mc-bar .mc-seg em{color:#dbe6f5}
  [data-kd-ui="dark"] .kdn-mcalc .mc-tip{background:rgba(245,158,11,.16);color:#fcd27a}
  @media (max-width:900px){.kdn-mcalc{grid-template-columns:minmax(0,1fr)}.kdn-mcalc.in-row{padding-left:16px}.kdn-mcalc .mc-lb{display:none}.kdn-mcalc .mc-bar{flex-basis:100%;max-width:none;margin:22px 0 0}}
  .kdn-minb-row .detail .tag{display:inline-flex;align-items:center;gap:4px;padding:2px 9px;border-radius:999px;background:var(--kdn-surface);border:1px solid var(--kdn-line);font-size:12px;font-weight:700;color:var(--kdn-ink-soft)}
  .kdn-minb-row .detail .tag.warn{color:#9c5a1d;border-color:#f0d3a8}
  .kd-minx{display:grid;gap:8px}
  .kd-minx-head{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
  .kd-minx-verdict{padding:3px 10px;border-radius:999px;font-size:12.5px;font-weight:800;background:var(--kdn-surface-2);color:var(--kdn-ink-soft);border:1px solid var(--kdn-line)}
  .kd-minx-verdict.is-satisfied{background:#e6f4ea;color:#15803d;border-color:#b7e0c3}.kd-minx-verdict.is-unsatisfied{background:#fdecea;color:#b91c1c;border-color:#f5c2bd}.kd-minx-verdict.is-manual{background:#fff7e6;color:#8a5a12;border-color:#f0d3a8}
  .kd-minx-need{display:inline-flex;align-items:baseline;gap:6px;padding:4px 11px;border-radius:9px;background:var(--kdn-ink);color:var(--kdn-surface)}.kd-minx-need small{font-size:11px;font-weight:700;opacity:.8}.kd-minx-need b{font-family:var(--kdn-num-font);font-size:14.5px;font-weight:900}
  .kd-minx-opts{list-style:none;margin:0;padding:0;display:grid;gap:4px}
  .kd-minx-opts li{display:grid;grid-template-columns:minmax(90px,auto) minmax(0,1fr);gap:10px;align-items:baseline;padding:7px 10px;border-radius:9px;background:var(--kdn-surface-2);font-size:13px;line-height:1.5}
  .kd-minx-opts li b{font-weight:800;color:var(--kdn-ink)}.kd-minx-opts li span{color:var(--kdn-ink-soft)}
  .kd-minx-opts li.is-none span{color:var(--kdn-muted)}
  .kd-minx-rule{margin:0;display:grid;gap:2px;padding:8px 10px;border-radius:9px;background:var(--kdn-surface-2);font-size:13px;line-height:1.55;color:var(--kdn-ink-soft)}.kd-minx-rule small{font-size:11.5px;font-weight:800;color:var(--kdn-muted)}
  .kd-minx-note{font-size:12.5px;color:var(--kdn-muted)}
  .kd-minx-mock{display:flex;align-items:center;gap:5px;flex-wrap:wrap}.kd-minx-mock small{font-size:12px;font-weight:800;color:var(--kdn-muted);margin-right:3px}
  .kd-minx-mock span{display:inline-flex;align-items:baseline;gap:4px;padding:2px 8px;border-radius:8px;border:1px solid var(--kdn-line);font-size:12px;color:var(--kdn-ink-soft)}.kd-minx-mock span b{font-family:var(--kdn-num-font);font-size:13.5px;color:var(--kdn-ink)}
  .kd-minx-meta{display:flex;gap:6px;flex-wrap:wrap}.kd-minx-meta span{font-size:11.5px;font-weight:700;color:var(--kdn-muted)}.kd-minx-meta span+span::before{content:"·";margin-right:6px}
  [data-kd-ui="dark"] .kd-minx-verdict.is-satisfied{background:rgba(34,197,94,.14);border-color:rgba(34,197,94,.35);color:#86efac}
  [data-kd-ui="dark"] .kd-minx-verdict.is-unsatisfied{background:rgba(239,68,68,.16);border-color:rgba(239,68,68,.38);color:#fca5a5}
  [data-kd-ui="dark"] .kd-minx-verdict.is-manual{background:rgba(245,158,11,.16);border-color:rgba(245,158,11,.35);color:#fcd27a}
  .kdn-nrd{display:grid;gap:10px;padding-top:4px;text-align:left}
  .kdn-nrd-more{justify-self:start;min-height:32px;padding:0 12px;border-radius:9px;border:1px solid var(--kdn-line);background:var(--kdn-surface);font:inherit;font-size:13px!important;font-weight:700;color:var(--kdn-ink-soft);cursor:pointer}
  .kdn-nrd-min{display:grid;gap:8px;padding:12px 14px;border-radius:14px;background:var(--kdn-surface);border:1px solid var(--kdn-line)}
  .kdn-nrd-min .hd{font-size:13px;font-weight:900;color:var(--kdn-ink)}
  .kdn-nrd-min .list{display:grid;align-items:start;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:10px}
  .kdn-nrd-min .it{display:grid;gap:6px;align-content:start;padding:10px;border-radius:12px;background:var(--kdn-surface-2)}
  .kdn-nrd-min .top{display:flex;align-items:center;gap:8px;flex-wrap:wrap}.kdn-nrd-min .top b{font-size:14px;font-weight:800;color:var(--kdn-ink)}.kdn-nrd-min .top small{font-size:12px;color:var(--kdn-muted)}.kdn-nrd-min .top>span{margin-left:auto}
  .kdn-nrd-min .why{font-size:12.5px;color:var(--kdn-muted)}
  .kd-plan-print-choice{display:inline-flex;gap:2px;padding:3px;border-radius:11px;background:var(--kdn-surface-2);border:1px solid var(--kdn-line)}
  .kd-plan-tools .kd-plan-print-choice .kd-plan-print-option,.kd-plan-print-choice .kd-plan-print-option{display:inline-flex;align-items:center;gap:6px;min-height:32px;padding:0 11px;border:0;border-radius:8px;background:transparent;color:var(--kdn-muted);font:inherit;font-size:13px;font-weight:700;box-shadow:none;cursor:pointer}
  .kd-plan-tools .kd-plan-print-choice .kd-plan-print-option[aria-pressed="true"],.kd-plan-print-choice .kd-plan-print-option[aria-pressed="true"]{background:var(--kdn-surface);color:var(--kdn-ink);box-shadow:0 1px 4px rgba(15,23,42,.12)}
  .kd-plan-print-icon{flex:none}
  .kdn-recent-x{display:inline-flex;align-items:center;justify-content:center;width:20px;height:20px;margin-left:-4px;border:0;border-radius:999px;background:transparent;color:var(--kdn-muted);cursor:pointer;opacity:.55}
  .kdn-recent-chip:hover .kdn-recent-x,.kdn-recent-x:focus-visible{opacity:1}.kdn-recent-x:hover{background:var(--kdn-surface-2);color:var(--kdn-ink)}
  .kdn-recent-clear{border:0;background:transparent;padding:4px 6px;font:inherit;font-size:12.5px;font-weight:700;color:var(--kdn-muted);cursor:pointer;text-decoration:underline;text-underline-offset:3px}.kdn-recent-clear:hover{color:var(--kdn-ink)}
  .kdn-nrd-tracks{display:grid;gap:2px;padding:12px 14px;border-radius:14px;background:var(--kdn-surface);border:1px solid var(--kdn-line)}
  .kdn-nrd-tracks .hd{display:flex;align-items:baseline;gap:10px;flex-wrap:wrap;margin-bottom:6px}.kdn-nrd-tracks .hd b{font-size:14px;font-weight:900;color:var(--kdn-ink)}.kdn-nrd-tracks .hd small{font-size:12px;color:var(--kdn-muted)}
  .kdn-nrd-tracks .th,.kdn-nrd-tracks .tr{display:grid;grid-template-columns:minmax(180px,1.6fr) 64px 64px minmax(130px,1fr) 64px 112px;gap:10px;align-items:center}
  .kdn-nrd-tracks .th{padding:0 10px 6px;border-bottom:1px solid var(--kdn-line);font-size:12px;font-weight:700;color:var(--kdn-muted);text-align:center}.kdn-nrd-tracks .th span:first-child{text-align:left}
  .kdn-nrd-tracks .tr{width:100%;padding:9px 10px;border:0;border-radius:10px;background:transparent;font:inherit;color:inherit;text-align:center;cursor:pointer}
  .kdn-nrd-tracks .tr:hover{background:var(--kdn-surface-2)}.kdn-nrd-tracks .tr.is-open{background:var(--kdn-surface-2);border-radius:10px 10px 0 0}
  .kdn-nrd-tracks .nm{display:flex;align-items:center;gap:8px;min-width:0;text-align:left}.kdn-nrd-tracks .nm>span{display:grid;min-width:0}.kdn-nrd-tracks .nm b{font-size:14px;font-weight:800;color:var(--kdn-ink);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.kdn-nrd-tracks .nm small{font-size:11.5px;color:var(--kdn-muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .kdn-nrd-tracks .k{flex:none;padding:2px 8px;border-radius:999px;font-style:normal;font-size:11.5px;font-weight:900}.kdn-nrd-tracks .k.tea{color:#1f6b65;background:#e3f4f1}.kdn-nrd-tracks .k.hol{color:#6a3fa0;background:#f1eafb}
  .kdn-nrd-tracks .num{font-family:var(--kdn-num-font);font-size:14px;font-weight:600;color:var(--kdn-muted);font-variant-numeric:tabular-nums}.kdn-nrd-tracks .num.on{font-size:15.5px;font-weight:800;color:var(--kdn-ink)}
  .kdn-nrd-tracks .gap{display:grid;justify-items:center;gap:3px}.kdn-nrd-tracks .gap em{font-style:normal;font-size:14px;font-weight:800;white-space:nowrap}.kdn-nrd-tracks .gap em.up{color:#15803d}.kdn-nrd-tracks .gap em.down{color:#b91c1c}
  .kdn-nrd-tracks .mn{display:inline-flex;align-items:center;justify-content:flex-end;gap:6px}.kdn-nrd-tracks .chev{font-style:normal;font-size:11px;color:var(--kdn-muted)}
  .kdn-nrd .mb{display:inline-flex;padding:3px 9px;border-radius:999px;font-size:12px;font-weight:800;white-space:nowrap;border:1px solid var(--kdn-line);background:var(--kdn-surface);color:var(--kdn-muted)}
  .kdn-nrd .mb.ok{background:#e6f4ea;border-color:#b7e0c3;color:#15803d}.kdn-nrd .mb.no{background:#fdecea;border-color:#f5c2bd;color:#b91c1c}.kdn-nrd .mb.rv{background:#fff7e6;border-color:#f0d3a8;color:#8a5a12}
  .kdn-nrd-tracks .tr-open{padding:4px 10px 12px;border-radius:0 0 10px 10px;background:var(--kdn-surface-2)}.kdn-nrd-tracks .tr-open .why{font-size:13px;line-height:1.55;color:var(--kdn-ink-soft)}
  .kdn-nrd-tracks .kdn-nrd-more{margin-top:8px}
  .kdn-nrd-foot{display:flex;align-items:center;justify-content:flex-end;gap:8px;flex-wrap:wrap}
  .kdn-nrd-foot .school{margin-right:auto;display:inline-flex;align-items:baseline;gap:5px;padding:6px 12px;border-radius:10px;background:var(--kdn-surface);border:1px solid var(--kdn-line);font-size:13px;color:var(--kdn-ink-soft)}
  .kdn-nrd-foot .school b{font-family:var(--kdn-num-font);font-size:15px;color:var(--kdn-ink)}.kdn-nrd-foot .school b.ok{color:#15803d}.kdn-nrd-foot .school small{font-size:12px;color:var(--kdn-muted)}
  .kdn-nrd-foot button{min-height:34px;padding:0 14px;border-radius:10px;border:1px solid var(--kdn-accent);background:var(--kdn-surface);color:var(--kdn-accent-text);font:inherit;font-size:13.5px;font-weight:800;cursor:pointer}
  .kdn-nrd-foot button.ghost{border-color:var(--kdn-line);color:var(--kdn-ink)}
  .kdn-rgrid-detail{grid-column:1/-1;display:grid;gap:8px;padding:14px;border-radius:16px;background:var(--kdn-accent-soft);border:1px solid var(--kdn-line)}
  .kdn-rgrid-detail-head{display:flex;align-items:center;justify-content:space-between;gap:10px}.kdn-rgrid-detail-head b{font-size:15px;font-weight:800;color:var(--kdn-ink)}.kdn-rgrid-detail-head button{border:0;background:transparent;font:inherit;font-size:13px;font-weight:700;color:var(--kdn-muted);cursor:pointer}
  .kdn-rcard-foot .kdn-rcard-more{min-height:30px;padding:0 10px;border-radius:8px;border:1px solid var(--kdn-line);background:var(--kdn-surface);font:inherit;font-size:12.5px;font-weight:800;color:var(--kdn-ink);cursor:pointer}
  .kdn-rcard.is-open{outline:2px solid var(--kdn-accent);outline-offset:-1px}
  [data-kd-ui="dark"] .kdn-nrd .mb.ok{background:rgba(34,197,94,.14);border-color:rgba(34,197,94,.35);color:#86efac}[data-kd-ui="dark"] .kdn-nrd .mb.no{background:rgba(239,68,68,.16);border-color:rgba(239,68,68,.38);color:#fca5a5}[data-kd-ui="dark"] .kdn-nrd .mb.rv{background:rgba(245,158,11,.16);border-color:rgba(245,158,11,.35);color:#fcd27a}
  [data-kd-ui="dark"] .kdn-nrd-tracks .k.tea{background:rgba(45,212,191,.14);color:#7fe0cf}[data-kd-ui="dark"] .kdn-nrd-tracks .k.hol{background:rgba(167,139,250,.16);color:#c9b5ff}
  @media (max-width:760px){.kdn-nrd-tracks .th{display:none}.kdn-nrd-tracks .tr{grid-template-columns:minmax(0,1fr) auto auto;row-gap:4px}.kdn-nrd-tracks .tr .num{display:none}.kdn-nrd-tracks .tr .gap{grid-column:1}.kdn-nrd-tracks .tr .nm{grid-column:1/-1}}
  .kdn-conn-second{display:flex;align-items:center;gap:8px 10px;flex-wrap:wrap;padding:10px 14px;border-radius:14px;background:var(--kdn-surface);border:1px solid var(--kdn-line)}
  .kdn-conn-second .lb{font-size:13px;font-weight:800;color:var(--kdn-ink-soft)}
  .kdn-conn-second .chips{display:flex;flex-wrap:wrap;gap:6px;flex:1 1 100%}
  .kdn-conn-second .chips button{display:inline-flex;align-items:baseline;gap:5px;min-height:30px;padding:0 11px;border-radius:999px;border:1px solid var(--kdn-line);background:var(--kdn-surface);font:inherit;font-size:13px!important;font-weight:700;color:var(--kdn-ink-soft);cursor:pointer}
  .kdn-conn-second .chips button small{font-size:11.5px;color:var(--kdn-muted);font-weight:700}
  .kdn-conn-second .chips button.is-on{background:var(--kdn-ink);border-color:var(--kdn-ink);color:var(--kdn-surface)}.kdn-conn-second .chips button.is-on small{color:inherit;opacity:.75}
  .kdn-conn-second .chips button.clear{border-style:dashed;color:var(--kdn-muted)}
  .kdn-conn-grouprow td{padding:10px 14px 6px!important;background:var(--kdn-surface-2);text-align:left!important;cursor:default}
  .kdn-conn-grouprow b{font-size:14px;font-weight:900;color:var(--kdn-ink);margin-right:8px}.kdn-conn-grouprow small{font-size:12px;color:var(--kdn-muted);font-weight:700}
  .kdn-conn-plan{min-height:30px;padding:0 10px;border-radius:8px;border:1px solid var(--kdn-accent);background:var(--kdn-surface);font:inherit;font-size:12.5px;font-weight:800;color:var(--kdn-accent-text);white-space:nowrap;cursor:pointer}
  .kdn-conn-plan.is-on{border-color:#9fd3b0;background:#e6f4ea;color:#15803d}
  [data-kd-ui="dark"] .kdn-conn-plan.is-on{background:rgba(34,197,94,.14);border-color:rgba(34,197,94,.35);color:#86efac}
  .kdn-rcard-foot>span,.kdn-rcard-foot button{white-space:nowrap}
  .kdn-nrd-tracks .tr-open .kdn-mcalc{max-width:620px}
  .kdn-ncd{display:grid;gap:12px;padding:0 18px 16px}
  .kdn-ncd-meta{display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;padding:8px 12px;border-radius:10px;background:var(--kdn-surface-2);font-size:13px;color:var(--kdn-muted)}.kdn-ncd-meta b{color:var(--kdn-ink);font-weight:800}
  .kdn-ncd-split{display:grid;grid-template-columns:minmax(220px,300px) minmax(0,1fr);gap:14px;align-items:start}
  .kdn-ncd-list{list-style:none;margin:0;padding:6px;display:grid;gap:3px;max-height:520px;overflow:auto;border-radius:14px;background:var(--kdn-surface-2);border:1px solid var(--kdn-line)}
  .kdn-ncd-list button{display:grid;gap:4px;width:100%;padding:9px 11px;border-radius:10px;border:1px solid transparent;background:transparent;font:inherit;text-align:left;cursor:pointer}
  .kdn-ncd-list button:hover{background:var(--kdn-surface)}.kdn-ncd-list button.is-on{background:var(--kdn-surface);border-color:var(--kdn-accent);box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--kdn-accent) 45%,transparent)}
  .kdn-ncd-list .top{display:flex;align-items:center;gap:7px;min-width:0}.kdn-ncd-list .top b{font-size:14px;font-weight:800;color:var(--kdn-ink);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .kdn-ncd-list .bot{display:flex;align-items:center;gap:5px;flex-wrap:wrap}.kdn-ncd-list .bot small{font-size:12px;color:var(--kdn-muted);margin-right:2px;font-family:var(--kdn-num-font)}
  .kdn-ncd .k{flex:none;padding:2px 8px;border-radius:999px;font-style:normal;font-size:11.5px;font-weight:900;background:var(--kdn-surface);color:var(--kdn-ink-soft);border:1px solid var(--kdn-line)}.kdn-ncd .k.tea{color:#1f6b65;background:#e3f4f1;border-color:transparent}.kdn-ncd .k.hol{color:#6a3fa0;background:#f1eafb;border-color:transparent}
  .kdn-ncd .mb{display:inline-flex;padding:2px 8px;border-radius:999px;font-size:11.5px;font-weight:800;white-space:nowrap;border:1px solid var(--kdn-line);background:var(--kdn-surface);color:var(--kdn-muted)}
  .kdn-ncd .mb.ok{background:#e6f4ea;border-color:#b7e0c3;color:#15803d}.kdn-ncd .mb.no{background:#fdecea;border-color:#f5c2bd;color:#b91c1c}.kdn-ncd .mb.rv{background:#fff7e6;border-color:#f0d3a8;color:#8a5a12}
  .kdn-ncd-pane{display:grid;gap:12px;align-content:start;padding:16px;border-radius:16px;background:var(--kdn-surface);border:1px solid var(--kdn-line)}
  .kdn-ncd-pane>header{display:flex;align-items:center;gap:8px;flex-wrap:wrap}.kdn-ncd-pane>header b{font-size:17px;font-weight:800;color:var(--kdn-ink);margin-right:auto}
  .kdn-ncd-var{display:grid;gap:6px;margin-top:8px;padding:10px 12px;border-radius:12px;background:var(--kdn-surface-2);border:1px dashed var(--kdn-control-line,var(--kdn-line))}
  .kdn-ncd-var b{font-size:13px;font-weight:800;color:var(--kdn-ink)}.kdn-ncd-var small{font-size:12px;color:var(--kdn-muted)}
  .kdn-ncd-var ul{margin:0;padding:0;list-style:none;display:grid;gap:4px}.kdn-ncd-var li{display:grid;grid-template-columns:minmax(0,1fr) auto auto;gap:12px;font-size:13px;color:var(--kdn-ink-soft)}.kdn-ncd-var li b{font-variant-numeric:tabular-nums}
  .kdn-ncd-warn{margin:8px 0 0;font-size:12.5px;font-weight:700;color:#b45309}[data-kd-ui="dark"] .kdn-ncd-warn{color:#fbbf24}
  .kdn-nrd small.warn{display:block;font-size:11.5px;font-weight:700;color:#b45309}[data-kd-ui="dark"] .kdn-nrd small.warn{color:#fbbf24}
  .kdn-ncd-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px}
  .kdn-ncd-grid .box{display:grid;gap:2px;padding:10px 12px;border-radius:12px;background:var(--kdn-surface-2)}
  .kdn-ncd-grid .box small{font-size:12px;font-weight:700;color:var(--kdn-muted)}.kdn-ncd-grid .box b{font-family:var(--kdn-num-font);font-size:19px;font-weight:800;color:var(--kdn-ink-soft)}.kdn-ncd-grid .box b.sm{font-size:14px}
  .kdn-ncd-grid .box.on{outline:2px solid var(--kdn-ink);outline-offset:-2px;background:var(--kdn-surface)}.kdn-ncd-grid .box.on b{color:var(--kdn-ink)}
  .kdn-ncd-grid .box.me{background:var(--kdn-accent-soft)}.kdn-ncd-grid .box.me b{color:var(--kdn-accent-text)}
  .kdn-ncd-grid .box.gap.up b{color:#15803d}.kdn-ncd-grid .box.gap.down b{color:#b91c1c}.kdn-ncd-grid .box.gap b{font-size:16px}
  .kdn-ncd-grid .box.wide{grid-column:span 3}.kdn-ncd-grid .note{grid-column:1/-1;margin:0;font-size:13px;color:var(--kdn-ink-soft)}
  .kdn-ncd-pane .src{font-size:12px;color:var(--kdn-muted);margin-top:-4px}
  .kdn-ncd-pane .sub{display:grid;gap:8px;padding-top:10px;border-top:1px dashed var(--kdn-line)}
  .kdn-ncd-pane .sub h6{display:flex;align-items:center;gap:8px;margin:0;font-size:14px;font-weight:800;color:var(--kdn-ink)}.kdn-ncd-pane .sub h6 small{font-size:12px;font-weight:600;color:var(--kdn-muted)}
  .kdn-ncd-pane .why{margin:0;font-size:13px;line-height:1.55;color:var(--kdn-ink-soft)}
  .kdn-ncd-pane .act{display:flex;justify-content:flex-end}
  .kdn-ncd-more{border-radius:12px;border:1px solid var(--kdn-line);background:var(--kdn-surface)}.kdn-ncd-more>summary{padding:10px 14px;font-size:13.5px;font-weight:800;color:var(--kdn-ink-soft);cursor:pointer}.kdn-ncd-more .body{display:grid;gap:10px;padding:0 14px 14px}
  .kdn-ncd-empty{padding:16px;text-align:center;color:var(--kdn-muted)}
  [data-kd-ui="dark"] .kdn-ncd .k.tea{background:rgba(45,212,191,.14);color:#7fe0cf}[data-kd-ui="dark"] .kdn-ncd .k.hol{background:rgba(167,139,250,.16);color:#c9b5ff}
  [data-kd-ui="dark"] .kdn-ncd .mb.ok{background:rgba(34,197,94,.14);border-color:rgba(34,197,94,.35);color:#86efac}[data-kd-ui="dark"] .kdn-ncd .mb.no{background:rgba(239,68,68,.16);border-color:rgba(239,68,68,.38);color:#fca5a5}[data-kd-ui="dark"] .kdn-ncd .mb.rv{background:rgba(245,158,11,.16);border-color:rgba(245,158,11,.35);color:#fcd27a}
  @media (max-width:820px){.kdn-ncd-split{grid-template-columns:minmax(0,1fr)}.kdn-ncd-list{max-height:260px}.kdn-ncd-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.kdn-ncd-grid .box.wide{grid-column:span 2}}
  .kdn-minb-row .kdn-mcalc.in-row{margin:0 16px 10px 60px;padding:10px 14px;border-radius:12px;background:var(--kdn-surface-2)}
  .kdn-minb-meta{display:flex;align-items:center;gap:6px 8px;flex-wrap:wrap;padding:0 16px 12px 60px;font-size:12.5px;color:var(--kdn-muted)}
  .kdn-minb-meta .m{font-weight:700}
  .kdn-minb-meta .c{padding:2px 8px;border-radius:999px;border:1px solid var(--kdn-line);font-weight:700;color:var(--kdn-ink-soft)}.kdn-minb-meta .c.warn{color:#9c5a1d;border-color:#f0d3a8}
  .kdn-minb-meta .o{flex:1 1 220px;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  @media (max-width:900px){.kdn-minb-row .kdn-mcalc.in-row{margin-left:16px}.kdn-minb-meta{padding-left:16px}}
  .kdn-dash-upcoming{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin:0}
  .kdn-dash-upcoming .hd{display:inline-flex;align-items:center;gap:5px;font-size:13px;font-weight:800;color:var(--kdn-muted)}
  .kdn-dash-upcoming ul{list-style:none;margin:0;padding:0;display:flex;gap:6px;flex-wrap:wrap}
  .kdn-dash-upcoming li{display:inline-flex;align-items:baseline;gap:6px;padding:4px 10px;border-radius:999px;background:var(--kdn-surface);border:1px solid var(--kdn-line);font-size:13px;white-space:nowrap}
  .kdn-dash-upcoming .dt{font-family:var(--kdn-num-font);font-size:12.5px;font-weight:700;color:var(--kdn-muted)}
  .kdn-dash-upcoming b{font-weight:700;color:var(--kdn-ink);max-width:150px;overflow:hidden;text-overflow:ellipsis}
  .kdn-dash-upcoming em{font-style:normal;font-family:var(--kdn-num-font);font-size:12px;font-weight:800;color:var(--kdn-muted)}
  .kdn-dash-upcoming em.is-soon{color:var(--kdn-accent-text)}.kdn-dash-upcoming em.is-now{color:#15803d}
  .kd-quick-links-trigger,.kd-feedback-fab,.kd-history-edge{display:none!important}
  .kd-quick-links{bottom:84px!important}
  /* 오른쪽 아래 + 단추가 마지막 카드 글자를 가리지 않게 본문 아래 여백 */
  main.kdn-dash-tight,main.kdm-dash,main.kdl-main{padding-bottom:96px!important}
  .kdn-fab{position:fixed;right:22px;bottom:22px;z-index:130;display:flex;flex-direction:column;align-items:flex-end;gap:10px}
  .kdn-fab-btn{width:56px;height:56px;display:inline-flex;align-items:center;justify-content:center;border:0;border-radius:999px;background:var(--kdn-ink);color:var(--kdn-surface);box-shadow:0 10px 28px rgba(15,23,42,.28);cursor:pointer;transition:transform .15s}
  .kdn-fab-btn:hover{transform:translateY(-1px)}.kdn-fab-btn.is-open{transform:rotate(45deg)}
  .kdn-fab-menu{width:260px;display:grid;gap:2px;padding:8px;border-radius:18px;background:var(--kdn-surface);border:1px solid var(--kdn-line);box-shadow:0 18px 44px rgba(15,23,42,.2)}
  .kdn-fab-menu>button{display:flex;align-items:center;gap:12px;width:100%;padding:9px 10px;border:0;border-radius:12px;background:transparent;font:inherit;text-align:left;cursor:pointer;color:var(--kdn-ink)}
  .kdn-fab-menu>button:hover{background:var(--kdn-surface-2)}
  .kdn-fab-menu i{flex:none;width:34px;height:34px;display:inline-flex;align-items:center;justify-content:center;border-radius:10px;background:var(--kdn-surface-2);color:var(--kdn-ink-soft);font-style:normal}
  .kdn-fab-menu span{display:grid;gap:1px}.kdn-fab-menu b{font-size:14px;font-weight:800}.kdn-fab-menu small{font-size:12px;color:var(--kdn-muted)}
  .kdn-fab-nav{display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-top:4px;padding-top:8px;border-top:1px solid var(--kdn-line)}
  .kdn-fab-nav button{display:inline-flex;align-items:center;justify-content:center;gap:5px;min-height:34px;border:1px solid var(--kdn-line);border-radius:10px;background:var(--kdn-surface);font:inherit;font-size:12.5px;font-weight:700;color:var(--kdn-ink-soft);cursor:pointer}.kdn-fab-nav button:disabled{opacity:.4;cursor:default}
  .kdn-cmdk-overlay,.kdn-cal-overlay{position:fixed;inset:0;z-index:200;display:flex;align-items:flex-start;justify-content:center;padding:9vh 16px 16px;background:rgba(15,23,42,.42);backdrop-filter:blur(2px)}
  .kdn-cmdk{width:min(640px,100%);max-height:100%;display:grid;grid-template-columns:minmax(0,1fr);grid-template-rows:auto auto minmax(0,1fr) auto;border-radius:20px;overflow:hidden;background:var(--kdn-surface);border:1px solid var(--kdn-line);box-shadow:0 28px 70px rgba(15,23,42,.35)}
  .kdn-cmdk-input{display:flex;align-items:center;gap:10px;padding:14px 18px;border-bottom:1px solid var(--kdn-line);color:var(--kdn-muted)}
  .kdn-cmdk-input input{flex:1;min-width:0;border:0;outline:none;background:transparent;font:inherit;font-size:17px;font-weight:700;color:var(--kdn-ink)}
  .kdn-cmdk-input kbd{padding:2px 8px;border-radius:7px;border:1px solid var(--kdn-line);font:inherit;font-size:12px;color:var(--kdn-muted)}
  .kdn-cmdk-list{display:grid;grid-template-columns:minmax(0,1fr);gap:2px;max-height:min(60vh,460px);overflow:auto;overscroll-behavior:contain;overflow-wrap:anywhere;padding:8px}
  .kdn-cmdk-group{display:flex;align-items:center;justify-content:space-between;padding:8px 10px 4px;font-size:12px;font-weight:800;color:var(--kdn-muted)}
  .kdn-cmdk-clear{border:0;background:transparent;padding:0 2px;font:inherit;font-size:12px;font-weight:700;color:var(--kdn-muted);cursor:pointer;text-decoration:underline;text-underline-offset:3px}.kdn-cmdk-clear:hover{color:var(--kdn-ink)}
  .kdn-cmdk-tabs{display:flex;gap:6px;padding:10px 18px 2px}
  .kdn-cmdk-tabs button{min-height:32px;padding:0 13px;border:1px solid var(--kdn-line);border-radius:999px;background:var(--kdn-surface);color:var(--kdn-ink-soft);font:inherit;font-size:13px;font-weight:800;cursor:pointer}
  .kdn-cmdk-tabs button[aria-selected="true"]{background:var(--kdn-ink);border-color:var(--kdn-ink);color:var(--kdn-surface)}
  .kdn-cmdk-row{display:flex;align-items:center;gap:8px;border-radius:12px;padding-right:8px}
  .kdn-cmdk-row.is-on{background:var(--kdn-accent-soft);box-shadow:inset 0 0 0 1.5px color-mix(in srgb,var(--kdn-accent) 45%,transparent)}
  .kdn-cmdk-row .main{display:flex;align-items:center;gap:12px;flex:1;min-width:0;padding:9px 10px;border:0;border-radius:12px;background:transparent;font:inherit;text-align:left;cursor:pointer;color:var(--kdn-ink)}
  .kdn-cmdk-row .quick{display:flex;gap:5px;flex:none}
  .kdn-cmdk-row .quick button{min-height:30px;padding:0 10px;border:1px solid var(--kdn-line);border-radius:8px;background:var(--kdn-surface);color:var(--kdn-ink);font:inherit;font-size:12.5px;font-weight:800;cursor:pointer}
  .kdn-cmdk-row .quick button:hover{border-color:var(--kdn-accent);color:var(--kdn-accent-text)}
  .kdn-cmdk-list i{flex:none;width:34px;height:34px;display:inline-flex;align-items:center;justify-content:center;border-radius:10px;background:var(--kdn-surface-2);color:var(--kdn-ink-soft);font-style:normal;font-weight:900;font-size:15px}
  .kdn-cmdk-list i.t-student{background:var(--kdn-accent);color:#fff}
  .kdn-cmdk-list i.t-todo{background:color-mix(in srgb,#7c3aed 15%,transparent);color:#7c3aed}
  .kdn-cmdk-list span{display:grid;gap:1px;flex:1;min-width:0}.kdn-cmdk-list b{font-size:15px;font-weight:800}.kdn-cmdk-list small{font-size:12.5px;color:var(--kdn-muted)}
  .kdn-cmdk-list em{font-style:normal;font-size:12px;font-weight:700;color:var(--kdn-muted);white-space:nowrap}
  .kdn-cmdk-empty{margin:0;padding:18px;text-align:center;color:var(--kdn-muted)}
  .kdn-cmdk-foot{display:flex;flex-wrap:wrap;gap:6px 16px;padding:10px 18px;border-top:1px solid var(--kdn-line);background:var(--kdn-surface-2);font-size:12.5px;color:var(--kdn-muted)}.kdn-cmdk-foot b{color:var(--kdn-ink)}.kdn-cmdk-foot .sp{margin-left:auto}
  @media (max-width:560px){.kdn-cmdk-row .quick{display:none}.kdn-cmdk-foot .sp{display:none}}
  @media (max-width:360px){.kdn-cmdk-tabs{padding-inline:10px}.kdn-cmdk-tabs button{padding-inline:9px}}
  @media (max-height:450px){.kdn-cmdk-overlay{padding-top:12px}.kdn-cmdk-foot{display:none}}
  .kdn-cal-overlay{padding-top:5vh}
  .kdn-cal{width:min(1080px,100%);max-height:90vh;display:grid;grid-template-rows:auto minmax(0,1fr);border-radius:22px;overflow:hidden;background:var(--kdn-surface);border:1px solid var(--kdn-line);box-shadow:0 28px 70px rgba(15,23,42,.35)}
  .kdn-cal-head{display:flex;align-items:center;gap:14px;flex-wrap:wrap;padding:14px 20px;border-bottom:1px solid var(--kdn-line)}
  .kdn-cal-head>b{font-size:18px;font-weight:900;color:var(--kdn-ink)}
  .kdn-cal-head .lg{display:inline-flex;align-items:center;gap:6px 10px;flex-wrap:wrap;font-size:12px;color:var(--kdn-muted)}.kdn-cal-head .lg i{display:inline-block;width:10px;height:10px;border-radius:3px;margin-right:2px;vertical-align:-1px}
  .kdn-cal-head .x{margin-left:auto;width:36px;height:36px;display:inline-flex;align-items:center;justify-content:center;border:0;border-radius:10px;background:var(--kdn-surface-2);color:var(--kdn-ink-soft);cursor:pointer}
  .kdn-cal-body{display:grid;grid-template-columns:minmax(0,1fr) 320px;min-height:0;overflow:auto}
  .kdn-cal-month{display:grid;gap:10px;align-content:start;padding:16px 20px}
  .kdn-cal-month .nav{display:flex;align-items:center;justify-content:space-between;gap:10px}.kdn-cal-month .nav b{font-size:17px;font-weight:900;color:var(--kdn-ink)}
  .kdn-cal-month .nav span{display:inline-flex;gap:4px}.kdn-cal-month .nav button{min-height:30px;padding:0 10px;border-radius:8px;border:1px solid var(--kdn-line);background:var(--kdn-surface);font:inherit;font-size:12.5px;font-weight:700;color:var(--kdn-ink-soft);cursor:pointer}
  .kdn-cal-month .grid{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:4px}
  .kdn-cal-month .wd{text-align:center;font-size:12px;font-weight:800;color:var(--kdn-muted);padding-bottom:2px}.kdn-cal-month .sun{color:#dc2626}.kdn-cal-month .sat{color:#2563eb}
  .kdn-cal-month .d{min-height:74px;display:grid;align-content:start;gap:3px;padding:5px 6px;border-radius:10px;background:var(--kdn-surface-2);cursor:pointer;min-width:0}
  .kdn-cal-month .d.out{opacity:.4}.kdn-cal-month .d.today{outline:2px solid var(--kdn-ink);outline-offset:-2px;background:var(--kdn-surface)}
  .kdn-cal-month .n{font-family:var(--kdn-num-font);font-size:12.5px;font-weight:800;color:var(--kdn-ink-soft)}
  .kdn-cal-month .d em{display:block;padding:1px 6px;border-radius:6px;font-style:normal;font-size:11.5px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .kdn-cal-month .more{font-size:11px;color:var(--kdn-muted)}
  .kdn-cal .exam{background:#ffedd5;color:#9a3412}.kdn-cal .off{background:#fee2e2;color:#b91c1c}.kdn-cal .csat{background:#ede9fe;color:#6d28d9}.kdn-cal .etc{background:#dbeafe;color:#1d4ed8}.kdn-cal .mine{background:#dcfce7;color:#15803d}
  .kdn-cal-side{display:grid;gap:12px;align-content:start;padding:16px 18px;border-left:1px solid var(--kdn-line);background:var(--kdn-surface)}
  .kdn-cal-side h4{display:flex;align-items:baseline;gap:6px;margin:0;font-size:14.5px;font-weight:900;color:var(--kdn-ink)}.kdn-cal-side h4 small{font-size:12px;font-weight:600;color:var(--kdn-muted)}
  .kdn-cal-side .up{list-style:none;margin:0;padding:0;display:grid;gap:6px}
  .kdn-cal-side .up li{display:grid;grid-template-columns:minmax(0,1fr) auto auto;align-items:center;gap:8px;padding:8px 10px;border-radius:12px;background:var(--kdn-surface-2)!important;color:var(--kdn-ink)!important;border-left:4px solid transparent}
  .kdn-cal-side .up li.exam{border-left-color:#f97316}.kdn-cal-side .up li.off{border-left-color:#ef4444}.kdn-cal-side .up li.csat{border-left-color:#8b5cf6}.kdn-cal-side .up li.etc{border-left-color:#3b82f6}.kdn-cal-side .up li.mine{border-left-color:#22c55e}
  .kdn-cal-side .up span{display:grid;min-width:0}.kdn-cal-side .up b{font-size:13.5px;font-weight:800;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.kdn-cal-side .up small{font-size:12px;color:var(--kdn-muted)}
  .kdn-cal-side .up em{font-style:normal;font-family:var(--kdn-num-font);font-size:14px;font-weight:900;color:var(--kdn-muted)}.kdn-cal-side .up em.soon{color:var(--kdn-accent-text)}.kdn-cal-side .up em.now{color:#15803d}
  .kdn-cal-side .up button{border:0;background:transparent;color:var(--kdn-muted);cursor:pointer;padding:2px}
  .kdn-cal-side .add{display:grid;gap:6px;padding-top:12px;border-top:1px dashed var(--kdn-line)}
  .kdn-cal-side .add .row{display:flex;align-items:center;gap:6px}.kdn-cal-side .add input{flex:1;min-width:0;min-height:34px;padding:0 9px;border-radius:9px;border:1px solid var(--kdn-line);background:var(--kdn-surface);font:inherit;font-size:13px;color:var(--kdn-ink)}
  .kdn-cal-side .add button{min-height:34px;padding:0 14px;border-radius:9px;border:0;background:var(--kdn-ink);color:var(--kdn-surface);font:inherit;font-size:13px;font-weight:800;cursor:pointer}.kdn-cal-side .add button:disabled{opacity:.45}
  .kdn-cal-side .empty,.kdn-cal-side .note{margin:0;font-size:12.5px;line-height:1.55;color:var(--kdn-muted)}.kdn-cal-side .link{border:0;background:none;padding:0;font:inherit;font-weight:800;color:var(--kdn-accent-text);cursor:pointer}
  [data-kd-ui="dark"] .kdn-cal .exam{background:rgba(249,115,22,.2);color:#fdba74}[data-kd-ui="dark"] .kdn-cal .off{background:rgba(239,68,68,.2);color:#fca5a5}[data-kd-ui="dark"] .kdn-cal .csat{background:rgba(139,92,246,.22);color:#c4b5fd}[data-kd-ui="dark"] .kdn-cal .etc{background:rgba(59,130,246,.2);color:#93c5fd}[data-kd-ui="dark"] .kdn-cal .mine{background:rgba(34,197,94,.18);color:#86efac}
  .kdn-dash-upcoming .hd{border:0;background:none;padding:0;font:inherit;cursor:pointer}.kdn-dash-upcoming .hd:hover{color:var(--kdn-ink)}
  @media (max-width:860px){.kdn-cal-body{grid-template-columns:minmax(0,1fr)}.kdn-cal-side{border-left:0;border-top:1px solid var(--kdn-line)}.kdn-cal-month .d{min-height:54px}.kdn-cal-month .d em{font-size:10.5px;padding:0 3px}}
  /* 사이트 공통 표 규칙(제안③): 흰 바탕 + 얇은 가로선, 세로선·줄무늬 없음, 숫자 고정폭 가운데, 보조 숫자 회색, 마우스 올린 줄만 연한 강조, 긴 이름은 칸 안에서 줄바꿈 */
  html:root :is(.teacher-grade-result-table,.grade-cutoff-table,.minimum-final-table,.kdn-mock-table,.kdn-case-table,.kdx-table,.pm-table){background:var(--kdn-surface);font-variant-numeric:tabular-nums}
  html:root :is(.teacher-grade-result-table,.grade-cutoff-table,.minimum-final-table,.kdn-mock-table,.kdn-case-table,.kdx-table,.pm-table) th{background:var(--kdn-surface-2)!important;color:var(--kdn-muted)!important;font-size:12.5px;font-weight:700!important;border-left:0!important;border-right:0!important;border-bottom:1px solid var(--kdn-line)!important}
  html:root :is(.teacher-grade-result-table,.grade-cutoff-table,.minimum-final-table,.kdn-mock-table,.kdn-case-table,.kdx-table,.pm-table) td{border-left:0!important;border-right:0!important;border-bottom:1px solid var(--kdn-line)!important}
  html:root :is(.teacher-grade-result-table,.grade-cutoff-table,.minimum-final-table,.kdn-mock-table,.kdn-case-table,.kdx-table,.pm-table) tbody tr:nth-child(even){background:transparent}
  html:root :is(.teacher-grade-result-table,.grade-cutoff-table,.minimum-final-table,.kdn-mock-table,.kdn-case-table,.kdx-table,.pm-table) tbody tr:nth-child(even):not(.is-excluded-student):not([class*="row-"]):not(.is-selected):not(.kdn-conn-grouprow) td{background:transparent!important}
  html:root :is(.teacher-grade-result-table,.grade-cutoff-table,.minimum-final-table,.kdn-mock-table,.kdn-case-table,.kdx-table,.pm-table) tbody tr:not(.kdn-conn-grouprow):hover td{background:var(--kdn-accent-soft)!important}
  html:root :is(.teacher-grade-result-table,.grade-cutoff-table,.minimum-final-table,.kdn-mock-table,.kdn-case-table,.kdx-table,.pm-table) td small{color:var(--kdn-muted)}
  html:root :is(.teacher-grade-result-table,.minimum-final-table) :is(.student-id-cell,.minimum-class-cell) b{font-family:var(--kdn-num-font);font-weight:600;color:var(--kdn-ink-soft)}
  html:root :is(.teacher-grade-result-table,.minimum-final-table) :is(.student-name-cell,.minimum-name-cell){min-width:120px}
  html:root :is(.teacher-grade-result-table,.minimum-final-table) :is(.student-name-cell,.minimum-name-cell) b{white-space:normal;word-break:keep-all;overflow-wrap:normal}
  .counseling-print-option-overlay{background:rgba(15,23,42,.42)}
  .counseling-print-option-modal{border-color:var(--kdn-line)!important;border-radius:20px!important;background:var(--kdn-surface)!important;box-shadow:0 28px 70px rgba(15,23,42,.3)!important;font-family:inherit!important}
  .counseling-print-option-head{padding:18px 20px 14px!important;border-color:var(--kdn-line)!important}.counseling-print-option-head b{font-size:17px!important;font-weight:900;color:var(--kdn-ink)!important}.counseling-print-option-head span{font-size:13px!important;color:var(--kdn-muted)!important}
  .counseling-print-option-head button{border-color:var(--kdn-line)!important;background:var(--kdn-surface-2)!important;color:var(--kdn-ink-soft)!important;border-radius:10px!important}
  .counseling-print-option-body{gap:10px!important;padding:16px 20px!important}
  .counseling-print-option-body label{padding:13px 14px!important;border-color:var(--kdn-line)!important;border-radius:14px!important;background:var(--kdn-surface)!important}
  .counseling-print-option-body label:has(input:checked){border-color:var(--kdn-accent)!important;background:var(--kdn-accent-soft)!important}
  .counseling-print-option-body input{accent-color:var(--kdn-accent);width:17px;height:17px}
  .counseling-print-option-body b{font-size:14.5px!important;color:var(--kdn-ink)!important}.counseling-print-option-body span{font-size:12.5px!important;color:var(--kdn-muted)!important}
  .counseling-print-paper-row{padding:12px 14px!important;border-color:var(--kdn-line)!important;border-radius:14px!important;background:var(--kdn-surface-2)!important}
  .counseling-print-paper-row>span>b{font-size:14px!important;color:var(--kdn-ink)!important}.counseling-print-paper-row>span>small{font-size:12px!important;color:var(--kdn-muted)!important}
  .counseling-print-paper-row button{min-width:56px!important;padding:8px 12px!important;border-color:var(--kdn-line)!important;border-radius:10px!important;background:var(--kdn-surface)!important;color:var(--kdn-ink-soft)!important;font-size:13px!important}
  .counseling-print-paper-row button.is-active{background:var(--kdn-ink)!important;border-color:var(--kdn-ink)!important;color:var(--kdn-surface)!important}
  .counseling-print-option-actions{padding:14px 20px 18px!important;border-color:var(--kdn-line)!important}
  .counseling-print-option-actions button{display:inline-flex;align-items:center;gap:6px;padding:10px 16px!important;border-color:var(--kdn-line)!important;border-radius:11px!important;background:var(--kdn-surface)!important;color:var(--kdn-ink-soft)!important;font-size:13.5px!important}
  .counseling-print-option-actions button.primary{background:var(--kdn-accent)!important;border-color:var(--kdn-accent)!important;color:#fff!important}
  .kdn-cc-savestate{display:inline-flex;align-items:center;height:30px;padding:0 11px;border-radius:99px;font-size:12.5px;font-weight:700;background:var(--kdn-surface-2);color:var(--kdn-muted);border:1px solid var(--kdn-line)}
  .kdn-cc-savestate.is-ok{color:#15803d;background:color-mix(in srgb,#16a34a 9%,var(--kdn-surface));border-color:color-mix(in srgb,#16a34a 30%,var(--kdn-line))}
  .kdn-cc-savestate.is-warn{color:#b45309;background:color-mix(in srgb,#f59e0b 10%,var(--kdn-surface));border-color:color-mix(in srgb,#f59e0b 35%,var(--kdn-line))}
  .kdn-gate{margin-top:18px;display:grid;gap:10px;padding:14px 16px 4px;border:1.5px solid color-mix(in srgb,#4f46e5 35%,var(--kdn-line));border-radius:16px;background:color-mix(in srgb,#4f46e5 3%,var(--kdn-surface))}
  .kdn-gate-head{display:flex;align-items:baseline;gap:10px;flex-wrap:wrap}
  .kdn-gate-head b{font-size:15.5px;font-weight:850;color:var(--kdn-ink)}
  .kdn-gate-head span{font-size:13px;color:var(--kdn-muted)}
  .kd-criteria-presets[open]>summary{margin-bottom:4px}
  .kdn-gate-steps{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:10px}
  .kdn-gate-steps li{--gate:#64748b;display:flex;align-items:center;gap:10px;padding:12px 14px;border-radius:14px;border:1px solid var(--kdn-line);background:var(--kdn-surface);min-width:0}
  .kdn-gate-steps li.is-criteria{--gate:#4f46e5}
  .kdn-gate-steps li.is-shared{--gate:#0d9488}
  .kdn-gate-steps li i{flex:none;width:28px;height:28px;border-radius:99px;display:grid;place-items:center;font-style:normal;font-size:13px;font-weight:800;background:var(--kdn-surface-2);color:var(--kdn-muted);border:1px solid var(--kdn-line)}
  .kdn-gate-steps li>div{flex:1;min-width:0;display:grid;gap:2px}
  .kdn-gate-steps li b{font-size:14px;font-weight:800;color:var(--kdn-ink)}
  .kdn-gate-steps li small{font-size:12px;color:var(--kdn-muted);line-height:1.35}
  .kdn-gate-steps li button{flex:none;display:inline-flex;align-items:center;gap:5px;height:38px;padding:0 14px;border-radius:10px;border:0;background:var(--gate);color:#fff;font:inherit;font-size:13.5px;font-weight:800;cursor:pointer;white-space:nowrap}
  .kdn-gate-steps li button:disabled{cursor:not-allowed;opacity:.45}
  .kdn-gate-steps li.is-now{border-color:color-mix(in srgb,var(--gate) 55%,var(--kdn-line));background:color-mix(in srgb,var(--gate) 7%,var(--kdn-surface));box-shadow:0 0 0 3px color-mix(in srgb,var(--gate) 12%,transparent)}
  .kdn-gate-steps li.is-now i{background:var(--gate);border-color:var(--gate);color:#fff}
  .kdn-gate-steps li.is-done{border-color:color-mix(in srgb,#16a34a 30%,var(--kdn-line));background:color-mix(in srgb,#16a34a 6%,var(--kdn-surface))}
  .kdn-gate-steps li.is-done i{background:#16a34a;border-color:#16a34a;color:#fff}
  .kdn-gate-steps li.is-done button{background:transparent;color:#15803d;opacity:1;cursor:default;padding:0 6px}
  .kdn-gate .kdn-step-next{margin-top:2px;padding-bottom:10px}
  .kdn-gate .kdn-step-next button:disabled{opacity:.45;cursor:not-allowed}
  .kdn-calc-steps button.is-locked span{font-size:12px}
  .kdn-calc-steps button.is-locked small{color:#b45309}
  .kdn-minb-pager{display:flex;align-items:center;justify-content:center;gap:10px;font-size:13.5px;color:var(--kdn-muted)}.kdn-minb-pager b{color:var(--kdn-ink)}
  .kdn-minb-pager button{min-height:32px;padding:0 12px;border-radius:8px;font:inherit;font-size:13px;font-weight:700;cursor:pointer}.kdn-minb-pager button:disabled{opacity:.4}
  [data-kd-ui="dark"] .kdn-minb-row .cmp .need{background:rgba(245,158,11,.16);color:#fcd27a}
  [data-kd-ui="dark"] .kdn-minb-row .cmp .mine{background:rgba(96,165,250,.16);color:#a9c8ff}
  [data-kd-ui="dark"] .kdn-minb-row .cmp em.up{background:rgba(34,197,94,.16);color:#86efac}
  [data-kd-ui="dark"] .kdn-minb-row .cmp em.down{background:rgba(239,68,68,.18);color:#fca5a5}
  @media (max-width:900px){.kdn-minb-row .line{grid-template-columns:30px minmax(0,1fr) auto;row-gap:6px}.kdn-minb-row .subj,.kdn-minb-row .cmp{grid-column:2/-1}.kdn-minb-row .act{grid-column:2/-1;justify-content:flex-start}.kdn-minb-row .detail{padding-left:16px}}
  .kd-consult-body{display:grid;gap:14px;align-items:start}
  .kd-consult-body>*{min-width:0;margin:0!important}
  /* 상담 기록 중심: 왼쪽 요약(지원 구성·확인할 일·최근 상담·관심 대학) | 가운데 상담 기록(크게), 아래 관심 대학 목록+상세 */
  .kd-consult-body.is-workbench{grid-template-columns:280px minmax(0,1fr);grid-template-areas:"side notes" "fav fav"}
  .kd-consult-body.is-workbench>.kd-consult-side{grid-area:side;position:sticky;top:80px}
  .kd-consult-body.is-workbench>.counseling-print-notes{grid-area:notes;padding:0!important;background:#fbf7f0!important;border:1px solid #eadfcd!important;border-radius:18px!important}
  .kd-consult-body.is-workbench>.counseling-print-notes>div:first-child{align-items:center!important;padding:12px 16px;background:#3b3226;border-radius:17px 17px 0 0}
  .kd-consult-body.is-workbench>.counseling-print-notes>div:first-child .section-heading{margin:0!important}
  .kd-consult-body.is-workbench>.counseling-print-notes>div:first-child .section-heading-title{color:#fff!important}
  .kd-consult-body.is-workbench>.counseling-print-notes>div:first-child .section-heading-description{display:none}
  .kd-consult-body.is-workbench>.counseling-print-notes>div:first-child button{background:rgba(255,255,255,.12)!important;border-color:rgba(255,255,255,.25)!important;color:#fff!important}
  .kd-consult-body.is-workbench>.counseling-print-notes>*:not(:first-child){margin-left:14px!important;margin-right:14px!important}
  .kd-consult-body.is-workbench>.counseling-print-notes>*:last-child{margin-bottom:14px!important}
  .kd-consult-body.is-workbench>.counseling-print-notes textarea{min-height:120px}
  [data-kd-ui="dark"] .kd-consult-body.is-workbench>.counseling-print-notes{background:#221d16!important;border-color:#3d3427!important}
  .kd-consult-body.is-workbench>.counseling-print-favorites{grid-area:fav}
  .kd-consult-body.is-workbench .favorite-print-section{background:transparent!important;border:0!important;padding:0!important;box-shadow:none!important}
  @media (max-width:1000px){.kd-consult-body.is-workbench{grid-template-columns:minmax(0,1fr);grid-template-areas:"notes" "side" "fav"}.kd-consult-body.is-workbench>.kd-consult-side{position:static}}
  /* 상담 연결 줄(새 UI): 숫자 세 개는 알약 한 줄, 이동 버튼은 오른쪽 */
  .kd-consult-linkhub.is-compact{display:flex!important;align-items:center;gap:10px;flex-wrap:wrap;padding:10px 12px!important}
  .kd-consult-linkhub.is-compact .kd-consult-linkhub-stats{display:flex!important;gap:6px;flex-wrap:wrap;width:auto!important;max-width:100%}
  .kd-consult-linkhub.is-compact .kd-consult-linkhub-stats>span{display:inline-flex!important;align-items:baseline;gap:6px;min-width:0!important;padding:6px 12px!important;border-radius:999px!important;border:1px solid var(--kdn-line)!important;background:var(--kdn-surface)!important}
  .kd-consult-linkhub.is-compact .kd-consult-linkhub-stats small{font-size:12.5px!important;color:var(--kdn-muted)!important}
  .kd-consult-linkhub.is-compact .kd-consult-linkhub-stats b{font-size:15px!important;color:var(--kdn-ink)!important}
  .kd-consult-linkhub.is-compact>div:last-child{margin-left:auto}
  /* 화면 구성 고르기: 이름 + 한 줄 설명 */
  .kd-consult-modes{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px;padding:5px;border-radius:14px;background:var(--kdn-surface-2);border:1px solid var(--kdn-line)}
  .kd-consult-modes button{display:grid;gap:1px;justify-items:start;padding:8px 14px;border:0;border-radius:10px;background:transparent;font:inherit;text-align:left;cursor:pointer;color:var(--kdn-ink-soft)}
  .kd-consult-modes button b{font-size:14px;font-weight:800}
  .kd-consult-modes button small{font-size:12px;color:var(--kdn-muted)}
  .kd-consult-modes button:hover{background:var(--kdn-surface)}
  .kd-consult-modes button.is-on{background:var(--kdn-surface);color:var(--kdn-ink);box-shadow:0 1px 3px rgba(20,24,33,.12),0 0 0 1px var(--kdn-line)}
  .kd-consult-modes button.is-on b{color:var(--kdn-accent-text)}
  @media (max-width:640px){.kd-consult-modes{gap:2px;padding:4px}.kd-consult-modes button{justify-items:center;padding:8px 4px;text-align:center}.kd-consult-modes button b{font-size:13px}.kd-consult-modes button small{display:none}}
  /* 위 학생 요약 카드가 있으므로 화면에서는 학생 배너를 숨깁니다(인쇄에는 그대로) */
  @media screen{.kd-consultation-ui .counseling-print-student-banner{display:none}}
  .kd-consult-side{display:grid;gap:12px}
  .kd-consult-side>section{display:grid;gap:8px;padding:14px;border-radius:16px;background:var(--kdn-surface);border:1px solid var(--kdn-line)}
  .kd-consult-side b{font-size:14.5px;color:var(--kdn-ink)}
  .kd-consult-side small{font-size:12.5px;color:var(--kdn-muted)}
  .kd-consult-side p{margin:0;font-size:13.5px;line-height:1.6;color:var(--kdn-ink-soft)}
  .kd-consult-side .slots{display:grid;grid-template-columns:repeat(6,1fr);gap:4px}.kd-consult-side .slots i{height:10px;border-radius:4px;background:var(--kdn-surface-2);border:1px solid var(--kdn-line)}
  .kd-consult-side .slots i.is-on{background:#3b82f6;border-color:#3b82f6}.kd-consult-side .slots i.is-h{background:#a855f7;border-color:#a855f7}
  .kd-consult-side .chips{display:flex;flex-wrap:wrap;gap:5px}.kd-consult-side .chips span{padding:3px 9px;border-radius:999px;background:var(--kdn-surface-2);font-size:12px;font-weight:700;color:var(--kdn-ink-soft)}
  .kd-consult-side button{justify-self:start;min-height:30px;padding:0 10px;border-radius:8px;font:inherit;font-size:12.5px;font-weight:700;cursor:pointer}
  .kd-consult-side .links{display:flex;gap:6px;flex-wrap:wrap}
  .kd-consult-todo{display:grid;gap:8px;padding:14px;border-radius:16px;background:var(--kdn-surface);border:1px solid var(--kdn-line)}
  .kd-consult-todo>b{font-size:14.5px;color:var(--kdn-ink)}.kd-consult-todo>b small{font-size:13px;font-weight:700;color:var(--kdn-accent-text);margin-left:6px}
  .kd-consult-todo>small{font-size:13px;color:var(--kdn-muted)}.kd-consult-todo .err{color:#b91c1c}
  .kd-consult-todo ul{list-style:none;margin:0;padding:0;display:grid;gap:4px}
  .kd-consult-todo li{display:flex;align-items:center;gap:8px;padding:6px 8px;border-radius:9px;background:var(--kdn-surface-2)}
  .kd-consult-todo li label{display:flex;align-items:center;gap:8px;flex:1;min-width:0;font-size:13.5px;color:var(--kdn-ink);cursor:pointer}
  .kd-consult-todo li input{width:16px;height:16px;accent-color:var(--kdn-accent);flex:none}
  .kd-consult-todo li.is-done label span{color:var(--kdn-muted);text-decoration:line-through}
  .kd-consult-todo li button{border:0;background:transparent;color:var(--kdn-muted);cursor:pointer;font-size:12px}
  .kd-consult-todo .add{display:flex;gap:6px}
  .kd-consult-todo .add input{flex:1;min-width:0;height:34px;padding:0 10px;border-radius:9px;border:1px solid var(--kdn-line);background:var(--kdn-surface-2);font:inherit;font-size:13.5px;color:var(--kdn-ink)}
  .kd-consult-todo .add button{min-height:34px;padding:0 12px;border-radius:9px;font:inherit;font-size:13px;font-weight:800;background:var(--kdn-accent)!important;color:var(--kdn-accent-ink)!important;border:0!important;cursor:pointer}
  .kd-consult-todo .add button:disabled{opacity:.45}
  .kd-consult-todo-row .kd-consult-todo{grid-template-columns:auto minmax(0,1fr) minmax(260px,auto);align-items:center}
  .kd-consult-todo-row .kd-consult-todo ul{display:flex;flex-wrap:wrap}
  @media (max-width:900px){.kd-consult-todo-row .kd-consult-todo{grid-template-columns:minmax(0,1fr)}}
  .kd-consult-board{display:grid;gap:12px;padding:16px;border-radius:20px;background:var(--kdn-surface);border:1px solid var(--kdn-line)}
  .kd-consult-board>header{display:flex;align-items:center;gap:10px;flex-wrap:wrap}.kd-consult-board>header b{font-size:17px;color:var(--kdn-ink)}.kd-consult-board>header span{font-size:13px;color:var(--kdn-muted)}
  .kd-consult-board>header button{margin-left:auto;min-height:32px;padding:0 12px;border-radius:9px;font:inherit;font-size:13px;font-weight:700;cursor:pointer}
  .kd-consult-board .slots{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:10px}
  .kd-consult-board .slot{display:grid;align-content:start;gap:3px;min-height:118px;padding:11px 12px;border-radius:14px;border:1px solid var(--kdn-line);background:var(--kdn-surface-2)}
  .kd-consult-board .slot.t-교과{background:rgba(59,130,246,.08);border-color:rgba(59,130,246,.35)}
  .kd-consult-board .slot.t-종합{background:rgba(168,85,247,.08);border-color:rgba(168,85,247,.35)}
  .kd-consult-board .slot .top{display:flex;align-items:center;gap:6px}
  .kd-consult-board .slot .top b{font-family:var(--kdn-num-font);font-size:13px;color:var(--kdn-muted)}
  .kd-consult-board .slot .top em{font-style:normal;font-size:11.5px;font-weight:800;padding:1px 7px;border-radius:999px;background:var(--kdn-surface);color:var(--kdn-ink-soft)}
  .kd-consult-board .slot .top button{margin-left:auto;width:24px;height:24px;border-radius:7px;border:1px solid var(--kdn-line);background:var(--kdn-surface);color:var(--kdn-muted);cursor:pointer;font-size:12px}
  .kd-consult-board .slot strong{font-size:15px;font-weight:800;color:var(--kdn-ink);line-height:1.3}
  .kd-consult-board .slot span{font-size:13.5px;color:var(--kdn-ink-soft)}.kd-consult-board .slot small{font-size:12px;color:var(--kdn-muted)}
  .kd-consult-board .slot.is-empty{border:2px dashed var(--kdn-line);background:transparent;justify-items:center;align-content:center;text-align:center}
  .kd-consult-board .slot.is-empty b{font-family:var(--kdn-num-font);font-size:13px;color:var(--kdn-muted)}
  .kd-consult-board .pool{display:grid;gap:8px;padding-top:12px;border-top:1px solid var(--kdn-line)}
  .kd-consult-board .pool>b{font-size:14.5px;color:var(--kdn-ink)}.kd-consult-board .pool>small{font-size:13px;color:var(--kdn-muted)}
  .kd-consult-board .pool .chips{display:flex;flex-wrap:wrap;gap:8px}
  .kd-consult-board .pool button{display:inline-flex;align-items:center;gap:8px;min-height:36px;padding:0 6px 0 12px;border-radius:999px;border:1px solid var(--kdn-line);background:var(--kdn-surface-2);font:inherit;font-size:13.5px;font-weight:700;color:var(--kdn-ink);cursor:pointer}
  .kd-consult-board .pool button small{font-size:12px;color:var(--kdn-muted);font-weight:600}
  .kd-consult-board .pool button em{font-style:normal;padding:3px 9px;border-radius:999px;background:var(--kdn-accent);color:var(--kdn-accent-ink);font-size:12px;font-weight:800}
  .kd-consult-board .pool button:disabled{opacity:.5;cursor:default}
  .kd-consult-board .err{padding:8px 12px;border-radius:10px;background:#fdecea;color:#b91c1c;font-size:13px}
  @media (max-width:1000px){.kd-consult-board .slots{grid-template-columns:repeat(3,minmax(0,1fr))}}
  @media (max-width:560px){.kd-consult-board .slots{grid-template-columns:repeat(2,minmax(0,1fr))}}
  .kdn-cs-table{min-width:900px}
  .admission-case-ui .kdn-cs-table th,.admission-case-ui .kdn-cs-table td{text-align:center!important;border-left:0!important;border-right:0!important;vertical-align:middle}
  .admission-case-ui .kdn-cs-table th.n,.admission-case-ui .kdn-cs-table td.n{text-align:center!important}
  .kdn-cs-table tbody tr{cursor:default}
  .kdn-cs-table td{padding:9px 12px}
  .kdn-cs-table td.fv{width:44px}
  .kdn-cs-table .fav{display:inline-flex;align-items:center;justify-content:center;width:30px;height:30px;padding:0;border-radius:8px;border:1px solid var(--kdn-line);background:var(--kdn-surface);color:var(--kdn-muted);cursor:pointer}
  .kdn-cs-table .fav.is-on{color:#e0a000;border-color:#f3d27a}
  .kdn-cs-table .u{display:block;font-size:14.5px;font-weight:800;color:var(--kdn-ink)}
  .kdn-cs-table .d{display:block;font-size:13.5px;font-weight:600;color:var(--kdn-ink-soft)}
  .kdn-cs-table .m{display:block;font-size:12px;color:var(--kdn-muted)}
  .kdn-cs-table .t{display:block;font-size:13.5px;font-weight:700;color:var(--kdn-ink-soft)}
  .kdn-cs-table td.n{text-align:right}
  .kdn-cs-table .g{display:block;font-family:var(--kdn-num-font);font-size:17px;font-weight:800;color:var(--kdn-ink)}
  .kdn-cs-table .kdn-cs-band{display:inline-block;margin-top:3px;font-size:11.5px!important}
  .kdn-cs-table td.sub span{display:block;font-family:var(--kdn-num-font);font-size:13.5px;font-weight:700;color:var(--kdn-ink-soft)}
  .kdn-cs-table td.sub small{font-family:inherit;font-size:11px;font-weight:600;color:var(--kdn-muted);margin-right:5px}
  .kdn-cs-result{display:inline-block;padding:3px 10px;border-radius:999px;border:1px solid;font-size:12.5px;font-weight:800;white-space:nowrap}
  .kdn-cs-table .reg{display:block;margin-top:3px;font-size:12px;font-weight:700}
  .kdn-cs-table td.act{white-space:nowrap}
  .kdn-cs-btn{min-height:30px;padding:0 10px;margin-right:4px;border-radius:8px;border:1px solid var(--kdn-line);background:var(--kdn-surface);font:inherit;font-size:12.5px;font-weight:800;color:var(--kdn-ink-soft);cursor:pointer}
  .kdn-cs-btn.is-accent{background:var(--kdn-accent-soft);color:var(--kdn-accent-text);border-color:transparent}
  .kdn-cs-btn:hover{border-color:var(--kdn-accent)}
  .admission-case-ui .admission-case-search-actions{display:flex!important;flex-wrap:wrap!important;align-items:stretch!important;gap:8px!important}
  .admission-case-ui .admission-case-search-actions>*{flex:1 1 auto;min-width:0}
  .admission-case-ui .admission-case-range-filter{flex:0 1 auto;overflow:visible!important;flex-wrap:nowrap!important}
  .admission-case-ui .admission-case-sort-control{flex:1 1 200px}
  .admission-case-ui .admission-case-print-control{flex:0 0 auto!important}
  .admission-case-ui .admission-case-print-control{display:flex!important;align-items:center!important;gap:8px!important;min-width:0}
  .admission-case-ui .admission-case-print-control label{flex:1 1 auto;min-width:96px}
  .admission-case-ui .admission-case-print-control select{min-width:88px;font-size:13px!important;padding-right:22px!important}
  .admission-case-ui .admission-case-print-control .admission-case-print-button{flex:none;width:auto!important;white-space:nowrap;font-size:12.5px!important}
  .admission-case-ui .admission-case-compact-control>span,.admission-case-ui .admission-case-compact-control label>span{font-size:11.5px!important}
  .kdn-app .kdr-page{padding-bottom:0!important} /* 아래 여백은 .kdn-app 한 곳에서만(오른쪽 아래 + 버튼 자리) */
  .kd-history-edge{top:auto!important;bottom:20px!important;transform:none!important;width:40px!important;height:40px!important;border-radius:999px!important;box-shadow:0 4px 14px rgba(20,24,33,.12)}
  .kd-history-edge-left{left:18px!important}.kd-history-edge-right{left:64px!important;right:auto!important}
  .kdn-tz{display:grid;gap:14px}
  .kdn-tz-hero{display:flex;align-items:center;gap:14px;flex-wrap:wrap;padding:18px 22px;border-radius:20px;background:radial-gradient(420px 160px at 100% 0%,rgba(226,83,26,.35),transparent),linear-gradient(160deg,#17181d,#2a221c);color:#f4f1ea}
  .kdn-tz-hero .av{width:46px;height:46px;border-radius:14px;background:#e2531a;color:#fff;display:grid;place-items:center;flex:none}
  .kdn-tz-hero small{display:block;font-size:13px;font-weight:700;color:#ffb089}
  .kdn-tz-hero b{display:block;font-size:21px;font-weight:800;color:#ffffff;line-height:1.35}
  .kdn-tz-hero button{margin-left:auto;min-height:42px;padding:0 18px;border-radius:12px;border:0!important;background:#e2531a!important;color:#fff!important;font:inherit;font-size:14.5px;font-weight:800;cursor:pointer}
  .kdn-tz-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:14px}
  @media (max-width:1000px){.kdn-tz-grid{grid-template-columns:repeat(2,minmax(0,1fr))}}
  @media (max-width:640px){.kdn-tz-grid{grid-template-columns:minmax(0,1fr)}.kdn-tz-hero button{margin-left:0}}
  .kdn-tz-card{position:relative;display:flex;flex-direction:column;gap:10px;padding:20px 18px 18px;border-radius:18px;background:var(--kdn-surface);border:1px solid var(--kdn-line);overflow:hidden}
  .kdn-tz-card::before{content:"";position:absolute;inset:0 0 auto 0;height:5px;background:var(--a)}
  .kdn-tz-card.is-last{border-color:var(--a);box-shadow:0 10px 26px rgba(20,24,33,.10)}
  .kdn-tz-card .top{display:flex;align-items:center;gap:10px}
  .kdn-tz-card .ic{width:44px;height:44px;border-radius:13px;display:grid;place-items:center;background:var(--s);color:var(--a);flex:none}
  .kdn-tz-card h4{margin:0;font-size:17px;font-weight:800;color:var(--kdn-ink)}
  .kdn-tz-card .tag{margin-left:auto;padding:3px 10px;border-radius:999px;border:1.5px solid var(--a);color:var(--a);background:var(--kdn-surface);font-size:12px;font-weight:800;white-space:nowrap}
  .kdn-tz-card p{margin:0;font-size:14px;line-height:1.6;color:var(--kdn-ink-soft)}
  .kdn-tz-card ul{margin:0;padding:10px 12px;list-style:none;display:grid;gap:5px;border-radius:12px;background:var(--kdn-surface-2);border:1px solid var(--kdn-line)}
  .kdn-tz-card li{display:flex;align-items:center;gap:7px;font-size:13px;color:var(--kdn-ink-soft)}
  .kdn-tz-card li::before{content:"";width:6px;height:6px;border-radius:99px;background:var(--a);flex:none}
  .kdn-tz-card .acts{margin-top:auto;display:flex;gap:6px}
  .kdn-tz-card .acts .p{min-height:38px;padding:0 14px;border-radius:10px;border:0!important;background:var(--a)!important;color:#fff!important;font:inherit;font-size:13.5px;font-weight:800;cursor:pointer}
  [data-kd-ui="dark"] .kdn-tz-card .ic{background:rgba(255,255,255,.06);color:#f4f1ea}
  [data-kd-ui="dark"] .kdn-tz-card .tag{color:#f4f1ea}
  .kdn-ttb-layout{display:grid;grid-template-columns:minmax(0,1fr) 300px;gap:16px;align-items:start;margin-top:6px}
  .kdn-ttb{display:grid;gap:10px;padding:14px;border-radius:18px;background:var(--kdn-surface);border:1px solid var(--kdn-line);min-width:0}
  .kdn-ttb-grid{display:grid;grid-template-columns:58px repeat(5,minmax(0,1fr));gap:6px}
  .kdn-ttb-dh{display:flex;align-items:center;justify-content:center;gap:6px;height:36px;border-radius:10px;background:var(--kdn-surface-2);font-size:14px;font-weight:700;color:var(--kdn-muted)}
  .kdn-ttb-dh.is-today{background:var(--kdn-ink);color:var(--kdn-surface)}
  .kdn-ttb-dh span{padding:1px 8px;border-radius:999px;background:#e2531a;color:#fff;font-size:11px;font-weight:800}
  .kdn-ttb-pt{display:grid;align-content:center;justify-items:center}.kdn-ttb-pt b{font-size:15px;font-weight:800;color:var(--kdn-ink)}.kdn-ttb-pt small{font-size:11px;color:var(--kdn-muted);font-family:var(--kdn-num-font)}
  .kdn-ttb-cell{position:relative;display:grid;align-content:center;gap:2px;min-height:64px;padding:6px 10px 6px 12px;border-radius:12px;background:var(--bg);border-left:4px solid var(--fg);min-width:0}
  .kdn-ttb-cell b{font-size:14px;font-weight:800;color:var(--fg);line-height:1.3;word-break:keep-all}
  .kdn-ttb-cell small{font-size:11.5px;color:#5d6574;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .kdn-ttb-cell em{position:absolute;top:6px;right:7px;font-style:normal;font-size:10.5px;font-weight:800;padding:1px 6px;border-radius:999px;background:#ffffff;color:var(--fg)}
  .kdn-ttb-cell i{position:absolute;bottom:6px;right:7px;font-style:normal;font-size:13px;font-weight:800;padding:2px 7px;border-radius:999px;background:#e2531a;color:#fff}
  .kdn-ttb-cell .mv{display:flex;align-items:center;gap:4px;flex-wrap:wrap;min-width:0}
  .kdn-ttb-cell .mv .g{font-size:11.5px;font-weight:600;color:#5d6574}
  .kdn-ttb-cell .mv .rm{padding:1px 7px;border-radius:6px;background:#ffffff;border:1px solid var(--fg);color:var(--fg);font-size:12px;font-weight:800;white-space:nowrap}
  .kdn-ttb-cell .mv .rm.go{background:var(--fg);color:#ffffff}
  [data-kd-ui="dark"] .kdn-ttb-cell .mv .g{color:#b8b4ac}
  [data-kd-ui="dark"] .kdn-ttb-cell .mv .rm{background:#18191d;color:color-mix(in srgb,var(--fg) 45%,#ffffff);border-color:color-mix(in srgb,var(--fg) 60%,#ffffff)}
  [data-kd-ui="dark"] .kdn-ttb-cell .mv .rm.go{background:color-mix(in srgb,var(--fg) 70%,#ffffff);color:#111215}
  .kdn-ttb-cell.is-empty{background:repeating-linear-gradient(135deg,var(--kdn-surface-2) 0 6px,transparent 6px 12px);border-left:4px solid var(--kdn-line)}
  .kdn-ttb-cell.is-today{box-shadow:inset 0 0 0 1px rgba(226,83,26,.22)}
  .kdn-ttb-cell.is-past{opacity:.45}
  .kdn-ttb-cell.is-now{outline:3px solid #e2531a;outline-offset:1px;box-shadow:0 8px 20px rgba(226,83,26,.25)}
  .kdn-ttb-legend{display:flex;align-items:center;gap:12px;flex-wrap:wrap;font-size:12px;color:var(--kdn-muted)}
  .kdn-ttb-legend span{display:inline-flex;align-items:center;gap:5px}.kdn-ttb-legend i{width:12px;height:12px;border-radius:3px;border-left:3px solid}
  .kdn-ttb-legend .r{margin-left:auto}
  [data-kd-ui="dark"] .kdn-ttb-cell:not(.is-empty){background:color-mix(in srgb,var(--fg) 20%,#18191d)}
  [data-kd-ui="dark"] .kdn-ttb-cell b{color:color-mix(in srgb,var(--fg) 45%,#ffffff)}
  [data-kd-ui="dark"] .kdn-ttb-cell small{color:#b8b4ac}
  [data-kd-ui="dark"] .kdn-ttb-cell em{background:#18191d;color:color-mix(in srgb,var(--fg) 45%,#ffffff)}
  .kdn-ttb-side{display:grid;gap:12px;position:sticky;top:76px}
  .kdn-ttl{display:grid;gap:8px;padding:18px;border-radius:18px;background:radial-gradient(260px 140px at 100% 0%,rgba(226,83,26,.45),transparent),linear-gradient(160deg,#17181d,#2a221c);color:#f4f1ea}
  .kdn-ttl .k{display:flex;align-items:center;gap:8px}.kdn-ttl .k span{padding:2px 9px;border-radius:999px;font-size:12px;font-weight:800}.kdn-ttl .k .live{background:#e2531a;color:#fff}.kdn-ttl .k .next{background:#2e3040;color:#f4f1ea}
  .kdn-ttl .k small{font-size:12.5px;font-weight:700;color:#ffb089}
  .kdn-ttl>b{font-size:26px;font-weight:800;color:#ffffff;line-height:1.2}
  .kdn-ttl .pl{font-size:14px;color:#cfccc5}
  .kdn-ttl .bar{height:8px;border-radius:99px;background:rgba(255,255,255,.15);overflow:hidden}.kdn-ttl .bar i{display:block;height:100%;background:linear-gradient(90deg,#ff9a66,#e2531a)}
  .kdn-ttl .ft{display:flex;justify-content:space-between;font-size:12.5px;color:#cfccc5}.kdn-ttl .ft b{color:#ffffff}
  .kdn-ttl.is-off>b{font-size:18px}.kdn-ttl.is-off small{font-size:12.5px;font-weight:700;color:#ffb089}.kdn-ttl.is-off span{font-size:13px;color:#cfccc5}
  .kdn-ttr{display:grid;gap:9px;padding:14px 16px;border-radius:18px;background:var(--kdn-surface);border:1px solid var(--kdn-line)}
  .kdn-ttr .h{font-size:14.5px;font-weight:800;color:var(--kdn-ink)}
  .kdn-ttr .row{display:grid;grid-template-columns:44px 12px minmax(0,1fr);gap:8px;align-items:center;font-size:13.5px;color:var(--kdn-ink-soft)}
  .kdn-ttr .row b{font-size:12.5px;color:var(--kdn-muted)}
  .kdn-ttr .row i{width:12px;height:12px;border-radius:99px;border:3px solid var(--kdn-line);background:var(--kdn-surface)}
  .kdn-ttr .row span{display:flex;align-items:center;gap:6px;min-width:0;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
  .kdn-ttr .row small{font-size:12px;color:var(--kdn-muted)}
  .kdn-ttr .row em{font-style:normal;padding:1px 7px;border-radius:7px;background:#dff4f7;color:#0e7490;font-size:12px;font-weight:700}
  [data-kd-ui="dark"] .kdn-ttr .row em{background:rgba(14,116,144,.25);color:#9be3ef}
  .kdn-ttr .row.done{opacity:.5}.kdn-ttr .row.done i{background:var(--kdn-line)}
  .kdn-ttr .row.cur b{color:#c2410c}.kdn-ttr .row.cur i{border-color:#e2531a;background:#e2531a;box-shadow:0 0 0 4px rgba(226,83,26,.18)}
  @media print{
    html,body{background:#ffffff!important}
    .kdn-ttb-printwrap{margin-top:3mm}
    .student-timetable-card{background:#ffffff!important;color:#1f2430!important;border-color:#e3e6ec!important;box-shadow:none!important}
    .student-timetable-card .timetable-print-header,.student-timetable-card .timetable-print-header *{color:#1f2430!important;background:transparent!important}
    .student-timetable-card .timetable-print-meta,.student-timetable-card .timetable-print-class{color:#5d6574!important}
    .kdn-ttb.is-print{padding:0!important;border:0!important;border-radius:0!important;gap:2mm!important;background:#ffffff!important}
    .kdn-ttb.is-print *{-webkit-print-color-adjust:exact!important;print-color-adjust:exact!important}
    .kdn-ttb.is-print .kdn-ttb-grid{grid-template-columns:13mm repeat(5,minmax(0,1fr))!important;gap:1.4mm!important}
    .kdn-ttb.is-print .kdn-ttb-dh{height:8mm!important;font-size:10pt!important;background:#f1f3f6!important;color:#1f2430!important}
    .kdn-ttb.is-print .kdn-ttb-pt b{font-size:11pt!important;color:#1f2430!important}.kdn-ttb.is-print .kdn-ttb-pt small{font-size:7.5pt!important;color:#5d6574!important}
    .kdn-ttb.is-print .kdn-ttb-cell{min-height:18mm!important;padding:1.4mm 2mm 1.4mm 2.6mm!important;border-radius:2.4mm!important;box-shadow:none!important;outline:0!important;opacity:1!important;break-inside:avoid}
    .kdn-ttb.is-print .kdn-ttb-cell:not(.is-empty){background:var(--bg)!important}
    .kdn-ttb.is-print .kdn-ttb-cell b{font-size:10.5pt!important;color:var(--fg)!important}
    .kdn-ttb.is-print .kdn-ttb-cell small,.kdn-ttb.is-print .kdn-ttb-cell .mv .g{font-size:7.5pt!important;color:#5d6574!important}
    .kdn-ttb.is-print .kdn-ttb-cell .mv .rm{font-size:8pt!important;background:#ffffff!important;color:var(--fg)!important;border-color:var(--fg)!important}
    .kdn-ttb.is-print .kdn-ttb-cell .mv .rm.go{background:var(--fg)!important;color:#ffffff!important}
    .kdn-ttb.is-print .kdn-ttb-cell em{font-size:7pt!important;background:#ffffff!important;color:var(--fg)!important}
    .kdn-ttb.is-print .kdn-ttb-cell.is-empty{background:repeating-linear-gradient(135deg,#f1f3f6 0 4px,#ffffff 4px 8px)!important;border-left-color:#e3e6ec!important}
    .kdn-ttb.is-print .kdn-ttb-legend{font-size:8pt!important;color:#5d6574!important}
    .kdn-ttb.is-print .kdn-ttb-legend i{border-left-width:2px!important}
    .per-page-2 .kdn-ttb.is-print .kdn-ttb-cell{min-height:9.5mm!important;padding:0.8mm 1.6mm 0.8mm 2.2mm!important}
    .per-page-2 .kdn-ttb.is-print .kdn-ttb-cell b{font-size:8.5pt!important}
    .per-page-2 .kdn-ttb.is-print .kdn-ttb-cell small,.per-page-2 .kdn-ttb.is-print .kdn-ttb-cell em{display:none!important}
    .per-page-2 .kdn-ttb.is-print .kdn-ttb-dh{height:6mm!important;font-size:9pt!important}
    .per-page-2 .kdn-ttb.is-print .kdn-ttb-legend{display:none!important}
  }
  @media (max-width:1000px){.kdn-ttb-layout{grid-template-columns:minmax(0,1fr)}.kdn-ttb-side{position:static}}
  @media (max-width:640px){.kdn-ttb{padding:8px}.kdn-ttb-grid{grid-template-columns:34px repeat(5,minmax(0,1fr));gap:3px}.kdn-ttb-cell{min-height:52px;padding:4px 4px 4px 6px;border-left-width:3px}.kdn-ttb-cell b{font-size:11.5px;word-break:break-all;letter-spacing:-.03em}.kdn-ttb-cell small,.kdn-ttb-cell em,.kdn-ttb-cell i,.kdn-ttb-dh span,.kdn-ttb-cell .mv .g{display:none}.kdn-ttb-cell .mv .rm{font-size:10px;padding:0 4px}.kdn-ttb-pt small{display:none}.kdn-ttb-legend .r{margin-left:0}}
  .admission-case-ui .kdn-case-table th,.admission-case-ui .kdn-case-table td{text-align:center!important;border-left:0!important;border-right:0!important}
  .admission-case-ui .kdn-case-table th.n,.admission-case-ui .kdn-case-table td.n{text-align:center!important}
  .admission-case-ui .kdn-case-table td.go,.admission-case-ui .kdn-case-table th:last-child:empty{text-align:center!important;width:40px}
  .kdn-case-table th{font-size:12.5px!important}
  /* 대입결과 · 학생 연동 + 비교 기준 한 장 (CaseStudentBar) */
  .kdn-csb{container-type:inline-size;position:relative;background:var(--kdn-surface);border:1px solid var(--kdn-line);border-radius:18px;box-shadow:0 6px 18px rgba(31,36,48,.05);min-width:0}
  .kdn-csb-top{display:grid;grid-template-columns:minmax(180px,280px) minmax(0,1fr) auto auto;gap:16px;align-items:center;padding:14px 16px}
  .kdn-csb-top:has(>.kdn-csb-res){grid-template-columns:minmax(170px,230px) minmax(0,1fr) auto auto}
  .kdn-csb.is-empty .kdn-csb-top{grid-template-columns:minmax(200px,300px) minmax(0,1fr)}
  .kdn-csb.is-empty p{margin:0;font-size:14px;line-height:1.5;color:var(--kdn-muted);word-break:keep-all}
  .kdn-csb-search{position:relative;display:flex;align-items:center;gap:8px;height:44px;padding:0 12px;border:1.5px solid var(--kdn-control-line);border-radius:12px;background:var(--kdn-surface-2);color:var(--kdn-muted)}
  .kdn-csb-search:focus-within{border-color:var(--kdn-accent)}
  .kdn-csb-search input{flex:1;min-width:0;height:100%;border:0!important;outline:0;background:transparent!important;box-shadow:none!important;padding:0!important;font:inherit;font-size:15px;font-weight:600;color:var(--kdn-ink)}
  .kdn-csb-hits{position:absolute;z-index:30;top:calc(100% + 6px);left:0;right:0;display:grid;padding:6px;border-radius:12px;background:var(--kdn-surface);border:1px solid var(--kdn-line);box-shadow:0 14px 30px rgba(20,24,32,.16)}
  .kdn-csb-hits button{display:grid;grid-template-columns:auto 1fr auto;gap:10px;align-items:center;padding:8px 10px;border:0;border-radius:9px;background:transparent;color:var(--kdn-ink);font:inherit;text-align:left;cursor:pointer}
  .kdn-csb-hits button:hover{background:var(--kdn-surface-2)}
  .kdn-csb-hits span{font-variant-numeric:tabular-nums;color:var(--kdn-muted);font-size:13px}.kdn-csb-hits b{font-size:14px}.kdn-csb-hits small{font-size:12px;color:var(--kdn-accent-text)}
  .kdn-csb-who{display:flex;align-items:center;gap:12px;min-width:0}
  .kdn-csb-who .av{flex:none;width:44px;height:44px;border-radius:14px;display:grid;place-items:center;background:var(--kdn-accent-soft);color:var(--kdn-accent-text);font-weight:800;font-size:16px}
  .kdn-csb-who .sid{margin-right:6px;font-size:14px;color:var(--kdn-muted);font-variant-numeric:tabular-nums}.kdn-csb-who b{font-size:19px;color:var(--kdn-ink)}
  .kdn-csb-who .tags{display:flex;flex-wrap:wrap;gap:5px;margin-top:4px}.kdn-csb-who .tags span{white-space:nowrap;padding:2px 8px;border-radius:7px;background:var(--kdn-surface-2);font-size:12px;font-weight:600;color:var(--kdn-ink-soft)}
  .kdn-csb-mock{display:flex;gap:6px}
  .kdn-csb-mock>span{display:grid;justify-items:center;min-width:54px;padding:6px 8px;border-radius:12px;background:var(--kdn-surface-2);border:1px solid var(--kdn-line)}
  .kdn-csb-mock>span small{font-size:11.5px;color:var(--kdn-muted)}.kdn-csb-mock>span b{font-size:19px;color:var(--kdn-ink);font-variant-numeric:tabular-nums}
  .kdn-csb-mock>.lbl{align-content:center;justify-items:start;min-width:0;padding:0 4px 0 0;background:none;border:0}.kdn-csb-mock>.lbl small:first-child{font-weight:700;color:var(--kdn-ink-soft)}
  .kdn-csb-flow{display:grid;grid-template-columns:auto auto minmax(0,1fr) auto auto;gap:12px;align-items:center;padding:14px 16px;background:color-mix(in srgb,var(--kdn-accent) 5%,var(--kdn-surface));border-top:1px solid color-mix(in srgb,var(--kdn-accent) 14%,var(--kdn-line))}
  .kdn-csb-flow .arr{font-size:18px;color:color-mix(in srgb,var(--kdn-accent) 45%,var(--kdn-muted))}
  .kdn-csb-cell{display:grid;gap:2px;padding:10px 14px;border-radius:13px;background:var(--kdn-surface);border:1px solid var(--kdn-line)}
  .kdn-csb-cell small{font-size:12px;font-weight:600;color:var(--kdn-muted)}.kdn-csb-cell b{font-size:22px;color:var(--kdn-ink);font-variant-numeric:tabular-nums}.kdn-csb-cell em{font-style:normal;font-size:11.5px;color:var(--kdn-muted)}
  .kdn-csb-pick{display:flex;flex-wrap:wrap;gap:10px 12px;align-items:end;min-width:0}
  .kdn-csb-seg{display:flex;gap:4px;padding:4px;border-radius:12px;background:var(--kdn-surface-2)}
  .kdn-csb-seg button{display:grid;gap:1px;padding:7px 14px;border:0;border-radius:9px;background:transparent;color:var(--kdn-muted);font:inherit;font-size:14px;font-weight:700;text-align:left;cursor:pointer}
  .kdn-csb-seg button small{font-size:11.5px;font-weight:500}
  .kdn-csb-seg button em{display:inline-block;margin-left:4px;padding:1px 5px;border-radius:5px;background:#ede9fe;color:#6d28d9;font-style:normal;font-size:10.5px}
  .kdn-csb-seg button[aria-pressed="true"]{background:var(--kdn-surface);color:var(--kdn-ink);box-shadow:0 2px 8px rgba(80,50,20,.12)}
  .kdn-csb-sel{display:grid;gap:3px;min-width:150px}.kdn-csb-sel small{font-size:12px;font-weight:600;color:var(--kdn-muted)}
  .kdn-csb-sel select{height:38px;padding:0 10px;border:1.5px solid var(--kdn-control-line);border-radius:10px;background:var(--kdn-surface);color:var(--kdn-ink);font:inherit;font-size:14px;font-weight:700}
  .kdn-csb-res{display:grid;gap:2px;padding:10px 18px;border-radius:14px;background:var(--kdn-accent);color:var(--kdn-accent-ink);box-shadow:0 8px 18px color-mix(in srgb,var(--kdn-accent) 30%,transparent)}
  .kdn-csb-res small{font-size:12px;font-weight:600;opacity:.9}.kdn-csb-res b{font-size:28px;line-height:1.05;font-variant-numeric:tabular-nums}.kdn-csb-res em{font-style:normal;font-size:11.5px;opacity:.92}
  .kdn-csb-res.is-dark{background:var(--kdn-panel);color:#fff;box-shadow:none}
  .kdn-csb-note{margin:0;padding:9px 16px;border-top:1px dashed var(--kdn-line);font-size:12.5px;line-height:1.5;color:var(--kdn-muted);word-break:keep-all}
  .kdn-csb-note.is-warning{color:#9a5b16;background:color-mix(in srgb,#f59e0b 8%,var(--kdn-surface))}
  [data-kd-ui="dark"] .kdn-csb-seg button em{background:#3b2f5c;color:#d8c8ff}
  [data-kd-ui="dark"] .kdn-csb-note.is-warning{color:#f5c27a}
  @container (max-width:820px){.kdn-csb-top{grid-template-columns:minmax(0,1fr) auto}.kdn-csb-top>.kdn-csb-search{grid-column:1/-1}.kdn-csb-top>.kdn-csb-res{grid-column:1/-1;justify-self:start}.kdn-csb-flow{grid-template-columns:auto auto;justify-content:start}.kdn-csb-flow .arr{display:none}.kdn-csb-pick{grid-column:1/-1;order:3}}
  @container (max-width:600px){.kdn-csb-top,.kdn-csb.is-empty .kdn-csb-top{grid-template-columns:minmax(0,1fr);gap:12px;padding:12px}.kdn-csb-flow{grid-template-columns:1fr 1fr;justify-content:stretch;padding:12px}.kdn-csb-seg{flex:1 1 100%}.kdn-csb-seg button{flex:1}.kdn-csb-sel{flex:1 1 100%}}
  /* 수시 지원 구성 · 6칸 리본 + 균형 (PlanOverview) */
  .kdn-spw{display:grid;gap:14px;margin-bottom:14px;padding:16px 18px;border-radius:18px;background:var(--kdn-surface);border:1px solid var(--kdn-line);box-shadow:0 6px 18px rgba(31,36,48,.05);--b-up:#dc2626;--b-reach:#ea580c;--b-fit:#ca8a04;--b-safe:#16a34a;--b-down:#2563eb;--b-none:#94a3b8}
  .kdn-spw-head{display:flex;flex-wrap:wrap;gap:12px;align-items:center}
  .kdn-spw-head small{font-size:12.5px;font-weight:700;color:var(--kdn-accent-text)}
  .kdn-spw-head b{display:block;font-size:21px;color:var(--kdn-ink)}.kdn-spw-head b span{font-size:14px;font-weight:500;color:var(--kdn-muted)}
  .kdn-spw-tools{margin-left:auto;display:flex;flex-wrap:wrap;gap:6px;align-items:center}
  .kdn-spw-tools .kd-plan-action,.kdn-spw-tools>button{display:inline-flex;align-items:center;gap:6px;min-height:36px;padding:0 13px;border-radius:10px;border:1px solid var(--kdn-control-line);background:var(--kdn-surface);color:var(--kdn-ink-soft);font:inherit;font-size:13px;font-weight:700;box-shadow:none;cursor:pointer;white-space:nowrap}
  .kdn-spw-tools .kd-plan-action[aria-pressed="true"]{background:var(--kdn-panel);border-color:var(--kdn-panel);color:#fff}
  .kdn-spw-tools .kd-plan-action.is-summary-print{border-style:dashed}
  .kdn-spw-tools .kd-plan-action.is-print{background:var(--kdn-accent)!important;border-color:var(--kdn-accent)!important;color:var(--kdn-accent-ink)!important}
  .kdn-spw-tools button:disabled{opacity:.5;cursor:not-allowed}
  .kdn-spw-slots{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:8px}
  .kdn-spw-slot{--c:var(--b-none);position:relative;display:grid;align-content:start;gap:3px;min-width:0;padding:11px 12px 10px;border-radius:13px;border:1.5px solid color-mix(in srgb,var(--c) 35%,var(--kdn-line));background:color-mix(in srgb,var(--c) 7%,var(--kdn-surface))}
  .kdn-spw-slot.is-up{--c:var(--b-up)}.kdn-spw-slot.is-reach{--c:var(--b-reach)}.kdn-spw-slot.is-fit{--c:var(--b-fit)}.kdn-spw-slot.is-safe{--c:var(--b-safe)}.kdn-spw-slot.is-down{--c:var(--b-down)}
  .kdn-spw-slot .no{position:absolute;top:9px;right:10px;font-size:12px;font-weight:800;color:var(--c)}
  .kdn-spw-slot b{padding-right:16px;font-size:14.5px;color:var(--kdn-ink);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .kdn-spw-slot small{font-size:12px;color:var(--kdn-muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .kdn-spw-slot .band{justify-self:start;margin-top:4px;padding:2px 9px;border-radius:7px;background:var(--c);color:#fff;font-size:12px;font-weight:700}
  .kdn-spw-slot.is-empty{place-content:center;justify-items:center;text-align:center;border-style:dashed;border-color:var(--kdn-control-line);background:var(--kdn-surface-2)}
  .kdn-spw-slot.is-empty b{padding:0;font-size:13px;color:var(--kdn-muted)}
  .kdn-spw-stats{display:grid;grid-template-columns:minmax(0,1.4fr) repeat(3,minmax(0,1fr));gap:10px}
  .kdn-spw-stat{display:grid;align-content:start;gap:6px;min-width:0;padding:12px 14px;border-radius:13px;background:var(--kdn-surface-2);border:1px solid var(--kdn-line)}
  .kdn-spw-stat>small{font-size:12px;font-weight:600;color:var(--kdn-muted)}
  .kdn-spw-stat>b{font-size:18px;color:var(--kdn-ink)}.kdn-spw-stat>b .ok{color:#15803d}.kdn-spw-stat>b .ng{font-size:14px;color:#b42318}
  .kdn-spw-stat>em{font-style:normal;font-size:12px;color:var(--kdn-muted)}
  .kdn-spw-stat.is-balance{background:var(--kdn-surface)}
  .kdn-spw-meter{display:flex;height:12px;border-radius:99px;overflow:hidden;background:var(--kdn-line)}
  .kdn-spw-meter i{display:block;height:100%}
  .kdn-spw-meter .is-up{background:var(--b-up)}.kdn-spw-meter .is-reach{background:var(--b-reach)}.kdn-spw-meter .is-fit{background:var(--b-fit)}.kdn-spw-meter .is-safe{background:var(--b-safe)}.kdn-spw-meter .is-down{background:var(--b-down)}
  .kdn-spw-legend{display:flex;flex-wrap:wrap;gap:4px 12px;font-size:12.5px;font-weight:600;color:var(--kdn-ink-soft)}
  .kdn-spw-legend span{display:inline-flex;align-items:center;gap:5px}.kdn-spw-legend span::before{content:"";width:9px;height:9px;border-radius:3px;background:var(--c,var(--b-none))}
  .kdn-spw-legend .is-up{--c:var(--b-up)}.kdn-spw-legend .is-reach{--c:var(--b-reach)}.kdn-spw-legend .is-fit{--c:var(--b-fit)}.kdn-spw-legend .is-safe{--c:var(--b-safe)}.kdn-spw-legend .is-down{--c:var(--b-down)}
  .kdn-spw-legend .is-zero{opacity:.5}
  .kdn-spw-chips{display:flex;flex-wrap:wrap;gap:5px}.kdn-spw-chips span{padding:2px 8px;border-radius:7px;font-size:12px;font-weight:700;background:var(--kdn-surface);color:var(--kdn-ink-soft);border:1px solid var(--kdn-line)}
  .kdn-spw-chips .is-academic{background:#eaf3fc;color:#1f5f9e;border-color:#b9d7f0}.kdn-spw-chips .is-general{background:#f3edfb;color:#6a3fa0;border-color:#d7c3ee}.kdn-spw-chips .is-essay{background:#fdf1e2;color:#a3631b;border-color:#eecfa0}.kdn-spw-chips .is-talent{background:#e8f7f1;color:#1c7a63;border-color:#b7e2d1}
  .kdn-spw-tip{margin:0;padding:9px 12px;border-radius:11px;background:#fff7ed;border:1px solid #fed7aa;color:#9a3412;font-size:13px;font-weight:600;line-height:1.5;word-break:keep-all}
  .kdn-spw-tip::before{content:"⚠ "}
  [data-kd-ui="dark"] .kdn-spw-tip{background:#3a2616;border-color:#6b3d1c;color:#ffc79a}
  [data-kd-ui="dark"] .kdn-spw-stat>b .ok{color:#6ee7a0}[data-kd-ui="dark"] .kdn-spw-stat>b .ng{color:#ff9b8f}
  [data-kd-ui="dark"] .kdn-spw-chips .is-academic{background:#1b2c40;color:#9cc8f2;border-color:#2d4766}[data-kd-ui="dark"] .kdn-spw-chips .is-general{background:#2a2140;color:#cdb4f2;border-color:#45366a}[data-kd-ui="dark"] .kdn-spw-chips .is-essay{background:#3a2a17;color:#f2c58a;border-color:#5c4224}[data-kd-ui="dark"] .kdn-spw-chips .is-talent{background:#15302a;color:#8fe0c4;border-color:#24503f}
  @media screen{
    .susi-beta-workspace .kd-decision-card{border-top:5px solid var(--b-c,#94a3b8)!important}
    .susi-beta-workspace .kd-decision-card.is-band-up{--b-c:#dc2626}.susi-beta-workspace .kd-decision-card.is-band-reach{--b-c:#ea580c}.susi-beta-workspace .kd-decision-card.is-band-fit{--b-c:#ca8a04}.susi-beta-workspace .kd-decision-card.is-band-safe{--b-c:#16a34a}.susi-beta-workspace .kd-decision-card.is-band-down{--b-c:#2563eb}
  }
  .susi-beta-workspace .kd-decision-primary{grid-template-columns:minmax(0,1fr)!important}
  .susi-beta-workspace .kd-decision-numbers{display:grid!important;grid-template-columns:minmax(0,1fr) auto minmax(0,1fr)}
  .susi-beta-workspace .kd-decision-num-box{display:grid;justify-items:center;align-content:center;writing-mode:horizontal-tb}
  .susi-beta-workspace .kd-decision-num-box.is-student{background:var(--kdn-accent-soft);border-color:color-mix(in srgb,var(--kdn-accent) 35%,var(--kdn-line))}
  .susi-beta-workspace .kd-decision-card .kd-decision-num-box.is-student b,.susi-beta-workspace .kd-decision-card .kd-decision-num-box.is-student small{color:var(--kdn-accent-text)}
  @media (max-width:1100px){.kdn-spw-slots{grid-template-columns:repeat(3,minmax(0,1fr))}.kdn-spw-stats{grid-template-columns:repeat(2,minmax(0,1fr))}}
  @media (max-width:640px){.kdn-spw{padding:14px}.kdn-spw-slots{grid-template-columns:repeat(2,minmax(0,1fr))}.kdn-spw-stats{grid-template-columns:minmax(0,1fr)}.kdn-spw-tools{margin-left:0}}
  /* 수시 지원 구성 · 판정 카드 보기 A/B/C (SupportPlanViews) */
  .kdn-pv-bar{display:flex;align-items:center;gap:10px;margin:4px 0 10px}.kdn-pv-bar>b{font-size:16px;color:var(--kdn-ink)}.kdn-pv-bar .kdn-view-switch{margin:0 0 0 auto}
  .kdn-pv-grid,.kdn-pv-split,.kdn-pv-tablewrap{--b-up:#dc2626;--b-reach:#ea580c;--b-fit:#ca8a04;--b-safe:#16a34a;--b-down:#2563eb;--b-none:#94a3b8;margin-bottom:12px}
  .kdn-pv-grid .is-up,.kdn-pv-split .is-up,.kdn-pv-tablewrap .is-up{--c:var(--b-up)}.kdn-pv-grid .is-reach,.kdn-pv-split .is-reach,.kdn-pv-tablewrap .is-reach{--c:var(--b-reach)}.kdn-pv-grid .is-fit,.kdn-pv-split .is-fit,.kdn-pv-tablewrap .is-fit{--c:var(--b-fit)}.kdn-pv-grid .is-safe,.kdn-pv-split .is-safe,.kdn-pv-tablewrap .is-safe{--c:var(--b-safe)}.kdn-pv-grid .is-down,.kdn-pv-split .is-down,.kdn-pv-tablewrap .is-down{--c:var(--b-down)}
  .kdn-pv-band{display:inline-block;padding:1px 8px;border-radius:6px;background:var(--c,var(--b-none));color:#fff;font-size:12px;font-weight:700;white-space:nowrap;font-variant-numeric:tabular-nums}
  .kdn-pv-no{display:inline-grid;place-items:center;width:24px;height:24px;border-radius:8px;background:var(--c,var(--kdn-panel));color:#fff;font-size:12px;font-weight:800}
  .kdn-pv-track{display:inline-block;padding:1px 7px;border-radius:6px;font-size:11.5px;font-weight:700;white-space:nowrap;background:var(--kdn-surface-2);color:var(--kdn-ink-soft)}
  .kdn-pv-track.is-academic{background:#eaf3fc;color:#1f5f9e}.kdn-pv-track.is-general{background:#f3edfb;color:#6a3fa0}.kdn-pv-track.is-essay{background:#fdf1e2;color:#a3631b}.kdn-pv-track.is-talent{background:#e8f7f1;color:#1c7a63}
  .kdn-pv-min{display:inline-block;padding:1px 8px;border-radius:6px;font-size:12px;font-weight:700;white-space:nowrap;background:var(--kdn-surface-2);color:var(--kdn-muted)}
  .kdn-pv-min.is-ok{background:#e7f7ee;color:#15803d}.kdn-pv-min.is-ng{background:#fdeceb;color:#b42318}.kdn-pv-min.is-warn{background:#fff4d9;color:#8a5a0b}
  .kdn-pv-acts{display:inline-flex;gap:4px;margin-left:auto}
  .kdn-pv-acts button,.kdn-pv-more{display:inline-flex;align-items:center;height:28px;padding:0 10px;border-radius:8px;border:1px solid var(--kdn-control-line);background:var(--kdn-surface);color:var(--kdn-ink-soft);font:inherit;font-size:12.5px;font-weight:700;cursor:pointer;white-space:nowrap}
  .kdn-pv-acts button:disabled{opacity:.5;cursor:not-allowed}
  .kdn-pv-acts button.case{background:var(--kdn-accent);border-color:var(--kdn-accent);color:var(--kdn-accent-ink,#fff)}.kdn-pv-acts button.case:hover{filter:brightness(1.05)}
  .kdn-pv-empty{padding:18px;border-radius:14px;border:1.5px dashed var(--kdn-control-line);color:var(--kdn-muted);font-size:14px;text-align:center;margin-bottom:12px}
  /* A */
  .kdn-pv-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;align-items:start}
  .kdn-pv-tile{position:relative;display:grid;gap:8px;min-width:0;padding:12px 14px;border-radius:14px;background:var(--kdn-surface);border:1px solid var(--kdn-line);border:1px solid color-mix(in srgb,var(--c,var(--b-none)) 45%,var(--kdn-line))}
  .kdn-pv-tile.is-open{grid-column:span 2}
  .kdn-pv-tile>.kdn-pv-no{position:absolute;top:10px;right:12px;background:var(--kdn-panel)}
  .kdn-pv-name{display:flex;align-items:baseline;gap:8px;min-width:0;padding-right:30px}.kdn-pv-name b{font-size:16px;color:var(--kdn-ink);white-space:nowrap}.kdn-pv-name small{font-size:12.5px;color:var(--kdn-muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .kdn-pv-cmp{display:flex;align-items:center;gap:8px;padding:8px 10px;border-radius:10px;background:var(--kdn-surface-2)}
  .kdn-pv-cmp .v{display:grid;line-height:1.15}.kdn-pv-cmp .v small{font-size:11px;color:var(--kdn-muted)}.kdn-pv-cmp .v b{font-size:18px;color:var(--kdn-ink);font-variant-numeric:tabular-nums}.kdn-pv-cmp .me b{color:var(--kdn-accent-text)}
  .kdn-pv-cmp i{font-style:normal;font-size:12px;color:var(--kdn-muted)}
  .kdn-pv-cmp .r{margin-left:auto;display:grid;justify-items:end;gap:2px}.kdn-pv-cmp .r small{font-size:11.5px;color:var(--kdn-muted)}
  .kdn-pv-line{display:flex;flex-wrap:wrap;align-items:center;gap:6px}.kdn-pv-line small{font-size:12px;color:var(--kdn-muted)}
  .kdn-pv-foot{display:flex;align-items:center;gap:8px;font-size:12.5px;color:var(--kdn-muted)}.kdn-pv-foot b{color:var(--kdn-ink)}
  /* 상세 */
  .kdn-pv-detail{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;align-items:stretch}
  .kdn-pv-detailrow .kdn-pv-detail{grid-template-columns:minmax(0,1fr) minmax(0,1fr) minmax(0,1.7fr)}.kdn-pv-detailrow .kdn-pv-evidence{grid-column:auto}
  @container (max-width:1000px){.kdn-pv-detailrow .kdn-pv-detail{grid-template-columns:repeat(2,minmax(0,1fr))}.kdn-pv-detailrow .kdn-pv-evidence{grid-column:1/-1}}
  @media (max-width:560px){.kdn-pv-detail,.kdn-pv-detailrow .kdn-pv-detail{grid-template-columns:minmax(0,1fr)}}
  .kdn-pv-dbox{display:grid;align-content:start;gap:6px;min-width:0;padding:11px 12px;border-radius:12px;background:var(--kdn-surface);border:1px solid var(--kdn-line);font-size:13px;color:var(--kdn-ink-soft)}
  .kdn-pv-dbox h5{display:flex;justify-content:space-between;align-items:center;gap:6px;margin:0;font-size:13px;color:var(--kdn-ink)}
  .kdn-pv-dbox.is-satisfied{background:color-mix(in srgb,#16a34a 6%,var(--kdn-surface));border-color:color-mix(in srgb,#16a34a 28%,var(--kdn-line))}
  .kdn-pv-dbox.is-unsatisfied{background:color-mix(in srgb,#dc2626 6%,var(--kdn-surface));border-color:color-mix(in srgb,#dc2626 28%,var(--kdn-line))}
  .kdn-pv-year{padding:1px 7px;border-radius:99px;background:var(--kdn-surface-2);font-size:11px;font-weight:700;color:var(--kdn-muted)}
  .kdn-pv-dbox .kd-course-details{margin:0;border:0;padding:0;background:transparent}
  .kdn-pv-evidence p{margin:0;font-size:12.5px}.kdn-pv-evidence p b{display:inline-block;min-width:92px;color:var(--kdn-muted);font-weight:600}.kdn-pv-evidence small{font-size:11.5px;color:var(--kdn-muted);line-height:1.5}
  .kdn-pv-evidence{grid-column:1/-1}
  .kdn-pv-ev2{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
  .kdn-pv-ev2 .col{display:grid;align-content:start;gap:5px;padding:10px 12px;border-radius:11px;background:var(--kdn-surface-2);border:1px solid color-mix(in srgb,#2563eb 45%,var(--kdn-line))}
  .kdn-pv-ev2 .col.is-school{border-top-color:var(--kdn-accent)}.kdn-pv-ev2 .col.is-none{border-top-color:var(--kdn-control-line)}
  .kdn-pv-ev2 .col>b{display:flex;align-items:center;gap:6px;font-size:13px;color:var(--kdn-ink)}
  .kdn-pv-ev2 .tier{display:inline-grid;place-items:center;width:20px;height:20px;border-radius:6px;background:var(--kdn-accent);color:var(--kdn-accent-ink);font-style:normal;font-size:12px;font-weight:800}
  .kdn-pv-ev2 .tier-C .tier,.kdn-pv-ev2 .tier-D .tier{background:var(--kdn-control-line);color:var(--kdn-ink)}
  .kdn-pv-ev2 p{display:flex;flex-wrap:wrap;align-items:baseline;gap:4px 8px;margin:0;font-size:13px;color:var(--kdn-ink);font-variant-numeric:tabular-nums}
  .kdn-pv-ev2 p span{min-width:84px;font-size:12px;font-weight:600;color:var(--kdn-muted)}
  .kdn-pv-ev2 p em{font-style:normal;font-size:12px;color:var(--kdn-muted)}
  .kdn-pv-ev2 p.lv{font-size:12.5px;font-weight:700;color:var(--kdn-accent-text)}.kdn-pv-ev2 .is-none p.lv{color:var(--kdn-muted)}
  .kdn-pv-ev2 p.me{padding-top:5px;border-top:1px dashed var(--kdn-line);font-weight:700}
  @media (max-width:640px){.kdn-pv-ev2{grid-template-columns:minmax(0,1fr)}}
  .kdn-pv-warn{grid-column:1/-1;margin:0;padding:8px 10px;border-radius:9px;background:#fff4d9;color:#8a5a0b;font-size:12.5px}
  /* B */
  .kdn-pv-tablewrap{container-type:inline-size;overflow-x:auto;border-radius:16px;border:1px solid var(--kdn-line);background:var(--kdn-surface)}
  .kdn-pv-table{width:100%;min-width:900px;border-collapse:collapse;font-size:13.5px;color:var(--kdn-ink)}
  .kdn-pv-table th{padding:9px 12px;text-align:left;font-size:12px;font-weight:600;color:var(--kdn-muted);background:var(--kdn-surface-2);border-bottom:1px solid var(--kdn-line);white-space:nowrap}
  .kdn-pv-table th small{font-weight:500}
  .kdn-pv-table td{padding:10px 12px;border-bottom:1px solid var(--kdn-line);vertical-align:middle}
  .kdn-pv-table .c{width:40px;text-align:center}.kdn-pv-table .n{white-space:nowrap;font-variant-numeric:tabular-nums}.kdn-pv-table .nw{white-space:nowrap}
  .kdn-pv-table .u{font-size:15px}.kdn-pv-table .d{display:block;font-size:12px;color:var(--kdn-muted);font-weight:500}
  .kdn-pv-table .me{color:var(--kdn-accent-text)}.kdn-pv-table .sl{color:var(--kdn-muted)}.kdn-pv-table .df{margin-left:6px;font-size:12px;color:var(--kdn-muted);font-variant-numeric:tabular-nums}
  .kdn-pv-table tr.is-open td{background:color-mix(in srgb,var(--kdn-accent) 4%,var(--kdn-surface))}
  .kdn-pv-detailrow td{background:var(--kdn-surface-2)!important;padding:12px 14px}
  .kdn-pv-rowacts{display:flex;align-items:center;gap:8px;margin:0 0 10px}.kdn-pv-rowacts>b{font-size:13.5px;color:var(--kdn-ink)}
  .kdn-pv-detailrow .kdn-pv-detail,.kdn-pv-detailrow .kdn-pv-rowacts{position:sticky;left:14px;box-sizing:border-box;width:calc(100cqw - 28px)}
  .kdn-pv-scale{position:relative;width:220px;height:50px;margin:0 14px}
  .kdn-pv-scale .ln{position:absolute;top:22px;left:0;right:0;height:6px;border-radius:99px;background:var(--kdn-line)}
  .kdn-pv-scale .gap{position:absolute;top:22px;height:6px;border-radius:99px}
  .kdn-pv-scale .gap.ok{background:#22c55e}.kdn-pv-scale .gap.bad{background:#ef4444}
  .kdn-pv-scale .cut{position:absolute;z-index:2;top:15px;width:4px;height:20px;margin-left:-2px;border-radius:2px;background:var(--kdn-ink)}
  .kdn-pv-scale .cut em{position:absolute;top:21px;left:50%;transform:translateX(-50%);font-style:normal;font-size:11.5px;font-weight:800;color:var(--kdn-ink);white-space:nowrap}
  .kdn-pv-scale .me{position:absolute;top:17px;width:16px;height:16px;margin-left:-8px;border-radius:99px;background:var(--kdn-accent);border:2.5px solid var(--kdn-surface);box-shadow:0 0 0 1.5px var(--kdn-accent),0 2px 6px rgba(0,0,0,.18);z-index:1}
  .kdn-pv-scale .me em{position:absolute;bottom:17px;left:50%;transform:translateX(-50%);padding:1px 6px;border-radius:6px;background:var(--kdn-accent);color:#fff;font-style:normal;font-size:11.5px;font-weight:800;white-space:nowrap}
  /* C */
  .kdn-pv-split{display:grid;grid-template-columns:minmax(260px,360px) minmax(0,1fr);gap:12px;align-items:start}
  .kdn-pv-list{display:grid;gap:6px}
  .kdn-pv-item{display:grid;grid-template-columns:26px minmax(0,1fr) auto;gap:10px;align-items:center;padding:10px 12px;border-radius:12px;background:var(--kdn-surface);border:1px solid var(--kdn-line);color:var(--kdn-ink);font:inherit;text-align:left;cursor:pointer}
  .kdn-pv-item.is-on{border-color:var(--kdn-accent);box-shadow:0 0 0 2px color-mix(in srgb,var(--kdn-accent) 22%,transparent)}
  .kdn-pv-item .t{min-width:0}.kdn-pv-item .t b{display:block;font-size:14.5px}.kdn-pv-item .t small{display:block;font-size:12px;color:var(--kdn-muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .kdn-pv-item .r{display:grid;justify-items:end;gap:3px}
  .kdn-pv-pane{display:grid;gap:12px;min-width:0;padding:16px 18px;border-radius:16px;background:var(--kdn-surface);border:1px solid var(--kdn-line);border:1px solid color-mix(in srgb,var(--c,var(--b-none)) 45%,var(--kdn-line))}
  .kdn-pv-panehead{display:flex;align-items:flex-start;gap:10px}.kdn-pv-panehead h3{margin:0;font-size:19px;color:var(--kdn-ink);word-break:keep-all}.kdn-pv-panehead .sub{margin-top:5px;font-size:12.5px;color:var(--kdn-muted)}
  .kdn-pv-kpis{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px}
  .kdn-pv-kpis span{display:grid;gap:2px;padding:10px 12px;border-radius:12px;background:var(--kdn-surface-2)}.kdn-pv-kpis small{font-size:11.5px;color:var(--kdn-muted)}.kdn-pv-kpis b{font-size:20px;color:var(--kdn-ink);font-variant-numeric:tabular-nums}
  .kdn-pv-kpis .me{background:var(--kdn-accent-soft)}.kdn-pv-kpis .me b{color:var(--kdn-accent-text)}
  .kdn-pv-kpis .band{background:var(--c,var(--b-none))}.kdn-pv-kpis .band small,.kdn-pv-kpis .band b{color:#fff}
  [data-kd-ui="dark"] .kdn-pv-track.is-academic{background:#1b2c40;color:#9cc8f2}[data-kd-ui="dark"] .kdn-pv-track.is-general{background:#2a2140;color:#cdb4f2}[data-kd-ui="dark"] .kdn-pv-track.is-essay{background:#3a2a17;color:#f2c58a}[data-kd-ui="dark"] .kdn-pv-track.is-talent{background:#15302a;color:#8fe0c4}
  [data-kd-ui="dark"] .kdn-pv-min.is-ok{background:#15302a;color:#6ee7a0}[data-kd-ui="dark"] .kdn-pv-min.is-ng{background:#3a1d1b;color:#ff9b8f}[data-kd-ui="dark"] .kdn-pv-min.is-warn,[data-kd-ui="dark"] .kdn-pv-warn{background:#3a2a17;color:#f2c58a}
  [data-kd-ui="dark"] .kdn-pv-dbox .kd-status-pill.is-satisfied{background:#15302a;color:#6ee7a0;border-color:#24503f}[data-kd-ui="dark"] .kdn-pv-dbox .kd-status-pill.is-unsatisfied{background:#3a1d1b;color:#ff9b8f;border-color:#5c2c28}
  @media (max-width:1100px){.kdn-pv-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.kdn-pv-split{grid-template-columns:minmax(0,1fr)}.kdn-pv-kpis{grid-template-columns:repeat(2,minmax(0,1fr))}}
  @media (max-width:640px){.kdn-pv-grid{grid-template-columns:minmax(0,1fr)}.kdn-pv-tile.is-open{grid-column:auto}.kdn-pv-bar{flex-wrap:wrap}.kdn-pv-bar .kdn-view-switch{margin:0}}
  /* 성적 산출 · 산출 기준 설정 (새 UI) */
  .kdn-cc{display:grid;gap:12px}
  .kdn-cc-top,.kdn-cc-sec,.kdn-cc-opts,.kdn-cc-rules{background:var(--kdn-surface);border:1px solid var(--kdn-line);border-radius:16px}
  .kdn-cc-top{display:grid;gap:12px;padding:16px 18px}
  .kdn-cc-head{display:flex;flex-wrap:wrap;align-items:center;gap:12px}
  .kdn-cc-head small{display:block;font-size:13px;font-weight:700;color:var(--kdn-accent-text)}.kdn-cc-head b{display:block;font-size:21px;color:var(--kdn-ink)}
  .kdn-cc-total{margin-left:auto;padding:5px 13px;border-radius:99px;font-size:14px;font-weight:700}
  .kdn-cc-total.is-ok{background:#e7f7ee;color:#15803d}.kdn-cc-total.is-warn{background:#fff4d9;color:#8a5a0b}
  .kdn-cc-save{display:inline-flex;align-items:center;gap:6px;height:40px;padding:0 16px;border-radius:11px;border:0;background:var(--kdn-accent);color:var(--kdn-accent-ink);font:inherit;font-size:14px;font-weight:700;cursor:pointer}
  .kdn-cc-save:disabled{opacity:.55;cursor:not-allowed}
  .kdn-cc-bar{display:flex;gap:2px;height:36px;border-radius:10px;overflow:hidden;background:var(--kdn-surface-2)}
  .kdn-cc-bar i{display:grid;place-items:center;min-width:0;padding:0 6px;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;font-style:normal;font-size:13px;font-weight:700;color:#fff}
  .kdn-cc-bar .is-w.n0{background:#2563eb}.kdn-cc-bar .is-w.n1{background:#3b82f6}.kdn-cc-bar .is-w.n2{background:#60a5fa}
  .kdn-cc-bar .is-p.n0{background:#e2531a}.kdn-cc-bar .is-p.n1{background:#f08a5d}.kdn-cc-bar .is-p.n2{background:#f6b896;color:#7a2a08}
  .kdn-cc-bar .is-empty{background:repeating-linear-gradient(45deg,var(--kdn-surface-2),var(--kdn-surface-2) 6px,var(--kdn-line) 6px,var(--kdn-line) 7px);color:var(--kdn-muted)}
  .kdn-cc-cols{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.35fr);gap:12px;align-items:start}
  .kdn-cc-sec{display:grid;gap:8px;padding:14px 16px}
  .kdn-cc-sec h4{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin:0;font-size:16px;color:var(--kdn-ink)}
  .kdn-cc-sec .dot{width:10px;height:10px;border-radius:3px;background:#2563eb}.kdn-cc-sec.is-p .dot{background:#e2531a}
  .kdn-cc-sec .sum{margin-left:auto;font-size:21px;color:#2563eb;font-variant-numeric:tabular-nums}.kdn-cc-sec.is-p .sum{color:var(--kdn-accent-text)}
  .kdn-cc-row{display:grid;grid-template-columns:minmax(0,1fr) auto 32px;gap:10px;align-items:center;padding:10px 12px;border-radius:12px;background:var(--kdn-surface-2)}
  .kdn-cc-row>div{min-width:0}
  .kdn-cc-row b{display:block;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;font-size:15px;color:var(--kdn-ink)}
  .kdn-cc-row small{display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin-top:2px;font-size:12.5px;color:var(--kdn-muted)}
  .kdn-cc-row .tag{padding:1px 7px;border-radius:6px;font-size:11.5px;font-weight:700}.kdn-cc-row .tag.is-ok{background:#e7f7ee;color:#15803d}.kdn-cc-row .tag.is-plan{background:#fff4d9;color:#8a5a0b}
  .kdn-cc-name{width:100%;box-sizing:border-box;height:34px;padding:0 10px;border:1.5px solid var(--kdn-control-line);border-radius:9px;background:var(--kdn-surface);color:var(--kdn-ink);font:inherit;font-size:14.5px;font-weight:700}
  .kdn-cc-max{display:inline-flex;align-items:center;gap:3px}.kdn-cc-max input{width:56px;height:26px;padding:0 6px;border:1px solid var(--kdn-control-line);border-radius:7px;background:var(--kdn-surface);color:var(--kdn-ink);font:inherit;font-size:12.5px}
  .kdn-cc-inp{display:inline-flex;align-items:center;gap:4px;font-size:15px;font-weight:700;color:var(--kdn-muted)}
  .kdn-cc-inp input{width:72px;height:40px;box-sizing:border-box;padding:0 8px;border:1.5px solid var(--kdn-control-line);border-radius:10px;background:var(--kdn-surface);color:var(--kdn-ink);font:inherit;font-size:17px;font-weight:700;text-align:center;font-variant-numeric:tabular-nums}
  .kdn-cc-inp input:focus{outline:none;border-color:var(--kdn-accent)}
  .kdn-cc-x{width:32px;height:32px;border-radius:9px;border:1px solid color-mix(in srgb,#dc2626 30%,var(--kdn-line));background:var(--kdn-surface);color:#c0262d;font-size:14px;cursor:pointer}
  .kdn-cc-x:disabled{opacity:.4;cursor:not-allowed}
  .kdn-cc-add{padding:10px;border-radius:12px;border:1.5px dashed var(--kdn-control-line);background:transparent;color:var(--kdn-muted);font:inherit;font-size:14px;font-weight:700;cursor:pointer}
  .kdn-cc-add:hover{color:var(--kdn-accent-text);border-color:var(--kdn-accent)}
  .kdn-cc-empty{margin:0;padding:12px;border-radius:12px;background:var(--kdn-surface-2);font-size:14px;color:var(--kdn-muted)}
  .kdn-cc-opts{display:grid;grid-template-columns:repeat(3,minmax(0,1fr)) minmax(0,1.3fr);gap:12px;align-items:start;padding:14px 16px}
  .kdn-cc-opt small{display:block;margin-bottom:6px;font-size:13px;font-weight:600;color:var(--kdn-muted)}
  .kdn-cc-seg{display:flex;gap:3px;padding:3px;border-radius:11px;background:var(--kdn-surface-2)}
  .kdn-cc-seg button{flex:1;min-height:38px;padding:0 8px;border:0;border-radius:9px;background:transparent;color:var(--kdn-muted);font:inherit;font-size:14px;font-weight:700;cursor:pointer;white-space:nowrap}
  .kdn-cc-seg button[aria-pressed="true"]{background:var(--kdn-panel);color:#fff}
  .kdn-cc-seg button:disabled{cursor:not-allowed}
  .kdn-cc-rule{display:grid;gap:3px;padding:10px 12px;border-radius:12px;background:color-mix(in srgb,var(--kdn-accent) 7%,var(--kdn-surface));font-size:13.5px;line-height:1.55}
  .kdn-cc-rule b{color:var(--kdn-ink)}.kdn-cc-rule span{color:var(--kdn-muted)}
  .kdn-cc-manual{grid-column:1/-1}
  .kdn-cc-rules{padding:0}
  .kdn-cc-rules summary{display:flex;flex-wrap:wrap;align-items:center;gap:10px;padding:13px 16px;cursor:pointer;font-size:14px;color:var(--kdn-muted)}
  .kdn-cc-rules summary b{font-size:14.5px;color:var(--kdn-ink)}
  .kdn-cc-rules ol{display:flex;flex-wrap:wrap;gap:6px;margin:0;padding:0 16px 4px;list-style:none;counter-reset:r}
  .kdn-cc-rules li{counter-increment:r;padding:5px 10px;border-radius:9px;background:var(--kdn-surface-2);font-size:13.5px;font-weight:600;color:var(--kdn-ink-soft)}
  .kdn-cc-rules li::before{content:counter(r) ". ";color:var(--kdn-accent-text);font-weight:800}
  .kdn-cc-rules p{margin:8px 16px;font-size:13.5px;line-height:1.6;color:var(--kdn-muted)}
  .kdn-cc-rules p:last-child{margin-bottom:14px}
  [data-kd-ui="dark"] .kdn-cc-total.is-ok,[data-kd-ui="dark"] .kdn-cc-row .tag.is-ok{background:#15302a;color:#6ee7a0}
  [data-kd-ui="dark"] .kdn-cc-total.is-warn,[data-kd-ui="dark"] .kdn-cc-row .tag.is-plan{background:#3a2a17;color:#f2c58a}
  @media (max-width:1000px){.kdn-cc-cols{grid-template-columns:minmax(0,1fr)}.kdn-cc-opts{grid-template-columns:repeat(3,minmax(0,1fr))}.kdn-cc-rule{grid-column:1/-1}}
  @media (max-width:640px){.kdn-cc-opts{grid-template-columns:minmax(0,1fr)}.kdn-cc-head .kdn-cc-total{margin-left:0}.kdn-cc-row{grid-template-columns:minmax(0,1fr) auto}.kdn-cc-row>.kdn-cc-x,.kdn-cc-row>span:last-child{grid-column:2;grid-row:1}.kdn-cc-row>.kdn-cc-inp{grid-column:1/-1}}
  /* 성적 산출 결과 표 (새 UI): 이름·학번 왼쪽, 숫자 가운데, 행 간격·구분선 정리 */
  .teacher-grade-analyzer .teacher-grade-result-table{border-collapse:separate!important;border-spacing:0!important}
  .teacher-grade-analyzer .teacher-grade-result-table th{padding:12px 12px!important;font-size:13px!important;font-weight:700!important;color:var(--kdn-ink-soft)!important;background:var(--kdn-surface-2)!important;border-right:1px solid var(--kdn-line)!important;border-bottom:1.5px solid var(--kdn-control-line)!important;text-align:center!important;white-space:nowrap}
  .teacher-grade-analyzer .teacher-grade-result-table td{padding:12px 12px!important;font-size:14px!important;line-height:1.35!important;color:var(--kdn-ink-soft)!important;border-right:1px solid var(--kdn-line)!important;border-bottom:1px solid var(--kdn-line)!important;text-align:center!important;font-variant-numeric:tabular-nums}
  .teacher-grade-analyzer .teacher-grade-result-table tbody tr:nth-child(even) td{background:color-mix(in srgb,var(--kdn-surface-2) 55%,var(--kdn-surface))!important}
  .teacher-grade-analyzer .teacher-grade-result-table tbody tr:hover td{background:color-mix(in srgb,var(--kdn-accent) 6%,var(--kdn-surface))!important}
  .teacher-grade-analyzer .teacher-grade-result-table th.student-id-head,.teacher-grade-analyzer .teacher-grade-result-table th.student-name-head,.teacher-grade-analyzer .teacher-grade-result-table td.student-id-cell,.teacher-grade-analyzer .teacher-grade-result-table td.student-name-cell{text-align:center!important}
  .teacher-grade-analyzer .teacher-grade-result-table td.student-id-cell b{font-size:14px!important;font-weight:600!important;color:var(--kdn-muted)!important;letter-spacing:.02em}
  .teacher-grade-analyzer .teacher-grade-result-table td.student-name-cell b{font-size:15px!important;font-weight:700!important;color:var(--kdn-ink)!important}
  .teacher-grade-analyzer .teacher-grade-result-table td.student-class-cell b,.teacher-grade-analyzer .teacher-grade-result-table td.student-number-cell b{font-weight:600!important;color:var(--kdn-ink-soft)!important}
  .teacher-grade-analyzer .teacher-grade-result-table td.score-cell b{font-size:16px!important;font-weight:800!important;color:var(--kdn-ink)!important;letter-spacing:.01em}
  .teacher-grade-analyzer .teacher-grade-result-table td.rank-cell{font-size:15px!important;font-weight:700!important;color:var(--kdn-ink)!important}
  .teacher-grade-analyzer .teacher-grade-result-table td.rank-cell small{display:table;margin:4px auto 0;padding:1px 7px;border-radius:6px;background:#ede9fe;font-size:11.5px!important;font-weight:700!important;color:#5b21b6!important;white-space:nowrap}
  [data-kd-ui="dark"] .teacher-grade-analyzer .teacher-grade-result-table td.rank-cell small{background:#2e2547;color:#cdb4f2!important}
  .teacher-grade-analyzer .teacher-grade-result-table td.rank-cell.is-tied{color:var(--kdn-ink)!important}
  .kdn-app .teacher-grade-analyzer .teacher-grade-result-table td.rank-cell.is-tied :is(small,em,span){background:var(--kdn-surface-2)!important;color:var(--kdn-ink-soft)!important;border-color:var(--kdn-line)!important}
  .teacher-grade-analyzer .teacher-grade-result-table .student-row-edit{min-height:30px;padding:0 12px;border-radius:8px;border:1px solid var(--kdn-control-line);background:var(--kdn-surface);color:var(--kdn-ink-soft);font-size:13px;font-weight:700}
  .kdn-gbadge{display:inline-flex;align-items:center;justify-content:center;min-width:54px;padding:4px 10px;border-radius:999px;font-size:13px;font-weight:800;white-space:nowrap}
  .kdn-gbadge.g1{background:#e2531a;color:#fff}.kdn-gbadge.g2{background:#fde4d6;color:#b23e0c}.kdn-gbadge.g3{background:#fef3c7;color:#8a5a0b}.kdn-gbadge.g4{background:#e5e9f0;color:#3a4150}.kdn-gbadge.g5{background:#d4d9e2;color:#2a3040}
  [data-kd-ui="dark"] .kdn-gbadge.g2{background:#4a2617;color:#ffb089}[data-kd-ui="dark"] .kdn-gbadge.g3{background:#3a2f17;color:#f2d38a}[data-kd-ui="dark"] .kdn-gbadge.g4{background:#2e3240;color:#d6dae3}[data-kd-ui="dark"] .kdn-gbadge.g5{background:#3a3f4e;color:#e8ebf0}
  .kdn-top-nav .kdn-brand-home{color:var(--kdn-ink)!important;border:0!important;box-shadow:none!important;outline:none}
  .kdn-top-nav .kdn-brand-home:focus-visible{outline:2px solid var(--kdn-accent);outline-offset:4px;border-radius:12px}
  .kdn-top-nav .kdn-brand-home:hover>span:first-child{filter:brightness(1.08)}
  [data-kd-ui="dark"] .kdn-recog{background:#2e2547;color:#cdb4f2}[data-kd-ui="dark"] .kdn-recog-btn,[data-kd-ui="dark"] .student-score-recog-helper button{background:#1d1b26;border-color:#4c3d7a;color:#cdb4f2}
  [data-kd-ui="dark"] .student-score-recog-wrap.is-on{background:#221d33;border-color:#3b2f5c}[data-kd-ui="dark"] .student-score-editor label.student-score-recog{color:#cdb4f2}[data-kd-ui="dark"] .student-score-recog-helper{color:#d6d3e6}
  /* 성적 산출 결과 · 반별 비교 */
  .kdn-gr-cls{display:grid;gap:14px;margin-bottom:14px}
  .kdn-gr-cls-head{display:flex;flex-wrap:wrap;justify-content:space-between;gap:12px;align-items:flex-end}
  .kdn-gr-cls-head>div:first-child{display:grid;gap:4px}
  .kdn-gr-cls-head>div:first-child>span{font-size:13px;font-weight:700;color:var(--kdn-accent-text)}
  .kdn-gr-cls-head>div:first-child>b{font-size:22px;color:var(--kdn-ink)}
  .kdn-gr-cls-head>div:first-child>small{font-size:13px;color:var(--kdn-muted)}
  .kdn-gr-cls-sort{display:flex;flex-wrap:wrap;align-items:center;gap:6px}.kdn-gr-cls-sort>span{font-size:13px;font-weight:700;color:var(--kdn-muted)}
  .kdn-gr-cls-sort button{min-height:32px;padding:0 12px;border-radius:999px;border:1px solid var(--kdn-line);background:var(--kdn-surface);color:var(--kdn-ink-soft);font:inherit;font-size:13px;font-weight:700;cursor:pointer}
  .kdn-gr-cls-sort button[aria-pressed="true"]{background:var(--kdn-panel);border-color:var(--kdn-panel);color:#fff}
  .kdn-gr-cls-chart{display:grid;gap:4px;padding:14px 16px;border-radius:16px;background:var(--kdn-surface);border:1px solid var(--kdn-line)}
  .kdn-gr-cls-row,.kdn-gr-cls-colhead{display:grid;grid-template-columns:118px minmax(0,1fr) 78px minmax(160px,300px);gap:16px;align-items:center}
  .kdn-gr-cls-colhead{padding-bottom:6px;font-size:12.5px;font-weight:700;color:var(--kdn-muted)}.kdn-gr-cls-colhead small{font-weight:500}
  .kdn-gr-cls-row{padding:9px 0;border-top:1px solid var(--kdn-line)}
  .kdn-gr-cls-row .lbl{display:flex;align-items:center;gap:8px}.kdn-gr-cls-row .lbl b{font-size:15.5px;color:var(--kdn-ink)}.kdn-gr-cls-row .lbl small{font-size:12px;color:var(--kdn-muted)}
  .kdn-gr-cls .rk{display:inline-grid;place-items:center;width:26px;height:26px;border-radius:999px;background:var(--kdn-surface-2);color:var(--kdn-ink-soft);font-size:12.5px;font-weight:800}
  .kdn-gr-cls .rk.top{background:var(--kdn-accent-soft);color:var(--kdn-accent-text);box-shadow:inset 0 0 0 1.5px color-mix(in srgb,var(--kdn-accent) 45%,transparent)}
  .kdn-gr-cls-row .bartrack{position:relative;height:30px;border-radius:8px;background:var(--kdn-surface-2)}
  .kdn-gr-cls-row .bar{position:absolute;left:0;top:0;bottom:0;display:flex;align-items:center;justify-content:flex-end;padding-right:8px;border-radius:8px;background:color-mix(in srgb,var(--kdn-ink-soft) 30%,var(--kdn-surface-2));box-sizing:border-box;min-width:46px}
  .kdn-gr-cls-row.is-top .bar{background:var(--kdn-accent)}
  .kdn-gr-cls-row .bar b{font-size:14.5px;font-weight:800;color:var(--kdn-ink);font-variant-numeric:tabular-nums}
  .kdn-gr-cls-row.is-top .bar b{color:var(--kdn-accent-ink)}
  .kdn-gr-cls-row .avgline{position:absolute;top:-4px;bottom:-4px;z-index:1;border-left:2px dashed var(--kdn-ink);opacity:.55}
  .kdn-gr-cls-row .gap{font-size:13.5px;font-weight:800;text-align:right;font-variant-numeric:tabular-nums}
  .kdn-gr-cls .up{color:#15803d}.kdn-gr-cls .down{color:#c0262d}
  [data-kd-ui="dark"] .kdn-gr-cls .up{color:#6ee7a0}[data-kd-ui="dark"] .kdn-gr-cls .down{color:#ff9b8f}
  .kdn-gr-cls-row .grades{display:flex;gap:2px;height:30px;border-radius:8px;overflow:hidden}
  .kdn-gr-cls-row .grades span{display:grid;place-items:center;min-width:0;font-size:12.5px;font-weight:800}
  .kdn-gr-cls-chart .legend{display:flex;flex-wrap:wrap;gap:6px 14px;padding-top:8px;border-top:1px solid var(--kdn-line);font-size:12px;color:var(--kdn-muted)}
  .kdn-gr-cls-chart .legend span{display:inline-flex;align-items:center;gap:5px}.kdn-gr-cls-chart .legend i{display:inline-block;width:10px;height:10px;border-radius:3px}
  .kdn-gr-cls-chart .legend i.bar{background:var(--kdn-accent)}.kdn-gr-cls-chart .legend i.avgline{width:0;height:12px;border-left:1.5px dashed var(--kdn-muted);border-radius:0}
  .kdn-gr-cls-tablewrap{overflow-x:auto;border-radius:16px;border:1px solid var(--kdn-line);background:var(--kdn-surface)}
  .kdn-gr-cls-table{width:100%;min-width:720px;border-collapse:collapse;font-size:14px;color:var(--kdn-ink-soft)}
  .kdn-gr-cls-table caption{caption-side:top;text-align:left;padding:12px 14px 4px;font-size:14px;font-weight:800;color:var(--kdn-ink)}
  .kdn-gr-cls-table th{padding:10px 12px;font-size:12.5px;font-weight:700;color:var(--kdn-ink-soft);background:var(--kdn-surface-2);border-bottom:1.5px solid var(--kdn-control-line);border-right:1px solid var(--kdn-line);text-align:center;white-space:nowrap}
  .kdn-gr-cls-table td{padding:10px 12px;border-bottom:1px solid var(--kdn-line);border-right:1px solid var(--kdn-line);text-align:center;font-variant-numeric:tabular-nums;white-space:nowrap}
  .kdn-gr-cls-table th:last-child,.kdn-gr-cls-table td:last-child{border-right:0}
  .kdn-gr-cls-table td b{color:var(--kdn-ink)}.kdn-gr-cls-table td small{font-size:11.5px}
  .kdn-gr-cls-table tr.total td{background:var(--kdn-surface-2)}
  /* 반별 비교 표: 성적 산출 화면 기본 표 글꼴(작게)보다 크게 */
  .teacher-grade-analyzer .kdn-gr-cls-table,.kdn-gr-cls-table{font-size:15px}
  .teacher-grade-analyzer .kdn-gr-cls-table th,.kdn-gr-cls-table th{font-size:13.5px;padding:11px 10px}
  .teacher-grade-analyzer .kdn-gr-cls-table td,.kdn-gr-cls-table td{font-size:15px;padding:11px 10px}
  .teacher-grade-analyzer .kdn-gr-cls-table td b,.kdn-gr-cls-table td b{font-size:16px}
  .kdn-gr-cls-table th.grp{border-bottom:1px solid var(--kdn-line)}
  .kdn-gr-cls-table th.g i{display:inline-block;width:8px;height:8px;border-radius:2px;margin-right:4px;vertical-align:1px}
  .kdn-gr-cls-table td.g{line-height:1.15}.kdn-gr-cls-table td.g b{display:block;font-size:15.5px}.kdn-gr-cls-table td.g small{display:block;font-size:12px;color:var(--kdn-muted)}
  .kdn-gr-cls-table td.g.zero{opacity:.38}
  @media (max-width:900px){.kdn-gr-cls-row,.kdn-gr-cls-colhead{grid-template-columns:92px minmax(0,1fr) 60px}.kdn-gr-cls-row .grades{grid-column:1/-1}.kdn-gr-cls-colhead>span:last-child{display:none}}
  /* 성적 산출 결과 확인 (새 UI): 시험 탭 · 요약 줄 · 등급컷 카드 */
  .kdn-rs-tabs{display:inline-flex;flex-wrap:wrap;gap:3px;padding:3px;margin:4px 0 12px;border-radius:12px;background:var(--kdn-surface-2)}
  .kdn-rs-tabs button{display:inline-flex;align-items:center;gap:5px;min-height:38px;padding:0 15px;border:0;border-radius:9px;background:transparent;color:var(--kdn-muted);font:inherit;font-size:14.5px;font-weight:700;cursor:pointer}
  .kdn-rs-tabs button[aria-selected="true"]{background:var(--kdn-panel);color:#fff}
  .kdn-rs-tabs button.is-min[aria-selected="true"]{background:#15803d}
  .kdn-rs-bar{display:flex;flex-wrap:wrap;align-items:center;gap:10px;margin-bottom:12px}
  .kdn-rs-bar .kdn-view-switch{margin:0 0 0 auto!important}
  .kdn-rs-stats{display:flex;flex-wrap:wrap;gap:8px}
  .kdn-rs-stats>span{display:inline-flex;align-items:baseline;gap:5px;padding:7px 12px;border-radius:10px;background:var(--kdn-surface-2);font-size:13px;color:var(--kdn-muted)}
  .kdn-rs-stats b{font-size:18px;color:var(--kdn-ink);font-variant-numeric:tabular-nums}.kdn-rs-stats small{font-size:12px}
  .kdn-rs-stats .is-warn{background:#fff4d9;color:#8a5a0b}.kdn-rs-stats .is-warn b{color:#8a5a0b}
  [data-kd-ui="dark"] .kdn-rs-stats .is-warn{background:#3a2a17;color:#f2c58a}[data-kd-ui="dark"] .kdn-rs-stats .is-warn b{color:#f2c58a}
  .kdn-cutcards-hint{margin-left:8px;font-size:12px;font-weight:500;color:var(--kdn-muted)}
  .kdn-cutcards{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:10px;margin-top:10px}
  .kdn-cutcards.is-9{grid-template-columns:repeat(auto-fill,minmax(120px,1fr))}
  .kdn-cutcard{display:grid;gap:5px;padding:12px 14px;border-radius:14px;background:var(--kdn-surface-2);border:1px solid color-mix(in srgb,var(--c) 45%,var(--kdn-line))}
  .kdn-cutcard .g{justify-self:start;padding:2px 10px;border-radius:99px;background:var(--c);color:#fff;font-size:13px;font-weight:800}
  .kdn-cutcard small{font-size:12px;color:var(--kdn-muted)}
  .kdn-cutcard .v{font-size:25px;font-weight:800;color:var(--kdn-ink);font-variant-numeric:tabular-nums}
  .kdn-cutcard .meter{position:relative;height:8px;border-radius:99px;background:var(--kdn-line)}
  .kdn-cutcard .meter i{position:absolute;left:0;top:0;bottom:0;border-radius:99px;background:var(--c)}
  .kdn-cutcard .meter em{position:absolute;top:-3px;bottom:-3px;width:2px;margin-left:-1px;background:var(--kdn-ink)}
  .kdn-cutcard .cnt{display:flex;flex-wrap:wrap;justify-content:space-between;gap:2px 6px;font-size:12.5px;color:var(--kdn-muted)}.kdn-cutcard .cnt b{color:var(--kdn-ink)}
  @media (max-width:900px){.kdn-cutcards{grid-template-columns:repeat(2,minmax(0,1fr))}.kdn-rs-bar .kdn-view-switch{margin:0!important}}
  /* 대입결과 새 UI: 조건 바 · 공용 세그먼트 · 지원·합격 보기 · 사례 검색 도구 줄 */
  .kdn-seg{display:inline-flex;flex-wrap:wrap;gap:3px;padding:3px;border-radius:11px;background:var(--kdn-surface-2)}
  .kdn-seg button{min-height:34px;padding:0 13px;border:0;border-radius:8px;background:transparent;color:var(--kdn-muted);font:inherit;font-size:13.5px;font-weight:700;cursor:pointer;white-space:nowrap}
  .kdn-seg button[aria-pressed="true"]{background:var(--kdn-panel);color:#fff}
  .kdn-seg button:disabled{opacity:.45;cursor:not-allowed}
  .kdn-seg.sm button{min-height:30px;padding:0 10px;font-size:12.5px}
  .kdn-cbar{display:grid;gap:10px;padding:12px 16px;border-radius:16px;background:var(--kdn-surface);border:1px solid var(--kdn-line);box-shadow:0 4px 14px rgba(31,36,48,.04)}
  .kdn-cbar-top{display:flex;flex-wrap:wrap;align-items:center;gap:10px}
  .kdn-cbar-title{display:inline-flex;align-items:center;gap:7px;color:var(--kdn-ink)}.kdn-cbar-title b{font-size:15.5px}
  .kdn-cbar-title span{padding:2px 9px;border-radius:999px;background:var(--kdn-accent-soft);color:var(--kdn-accent-text);font-size:12.5px;font-weight:800}
  .kdn-cbar-chips{display:flex;flex-wrap:wrap;gap:5px;flex:1;min-width:0}
  .kdn-cbar-chips em{padding:2px 9px;border-radius:999px;background:var(--kdn-surface-2);color:var(--kdn-ink-soft);font-style:normal;font-size:12.5px;font-weight:700}
  .kdn-cbar-chips small{font-size:13px;color:var(--kdn-muted)}
  .kdn-cbar-reset,.kdn-cbar-open{display:inline-flex;align-items:center;gap:5px;min-height:34px;padding:0 12px;border-radius:10px;border:1px solid var(--kdn-control-line);background:var(--kdn-surface);color:var(--kdn-ink-soft);font:inherit;font-size:13px;font-weight:700;cursor:pointer}
  .kdn-cbar-open{background:var(--kdn-panel);border-color:var(--kdn-panel);color:#fff}
  .kdn-cbar-quick{display:flex;flex-wrap:wrap;gap:10px 22px;align-items:center;padding-top:10px;border-top:1px dashed var(--kdn-line)}
  .kdn-cbar-quick .grp{display:flex;align-items:center;gap:8px}.kdn-cbar-quick .grp>small{font-size:12.5px;font-weight:700;color:var(--kdn-muted);white-space:nowrap}
  .kdn-cbar-quick .seg{display:inline-flex;gap:3px;padding:3px;border-radius:10px;background:var(--kdn-surface-2)}
  .kdn-cbar-quick .seg button{min-height:30px;padding:0 11px;border:0;border-radius:8px;background:transparent;color:var(--kdn-muted);font:inherit;font-size:13px;font-weight:700;cursor:pointer}
  .kdn-cbar-quick .seg button[aria-pressed="true"]{background:var(--kdn-panel);color:#fff}
  .kdn-cbar-quick .bands{display:inline-flex;flex-wrap:wrap;gap:5px}
  .kdn-cbar-quick .band{min-height:30px;padding:0 12px;border-radius:999px;border:1.5px solid color-mix(in srgb,var(--bc) 40%,transparent);background:var(--bb);color:var(--bc);font:inherit;font-size:13px;font-weight:800;cursor:pointer}
  .kdn-cbar-quick .band[aria-pressed="true"]{background:var(--bc);border-color:var(--bc);color:#fff}
  .kdn-cbar-quick .band:disabled{opacity:.4;cursor:not-allowed}
  .kdn-cbar-quick .clear{min-height:30px;padding:0 9px;border-radius:999px;border:1px solid var(--kdn-line);background:var(--kdn-surface);color:var(--kdn-muted);font:inherit;cursor:pointer}
  [data-kd-ui="dark"] .kdn-cbar-quick .band:not([aria-pressed="true"]){background:color-mix(in srgb,var(--bc) 14%,var(--kdn-surface));color:color-mix(in srgb,var(--bc) 55%,#ffffff)}
  .kdn-ov .admission-section-heading{align-items:center}
  .kdn-gst td,.kdn-gst th{white-space:nowrap}
  .kdn-gst td.ok{color:#15803d;font-weight:700}.kdn-gst td.wl{color:#2563eb;font-weight:700}.kdn-gst td.ng{color:#c0262d}
  [data-kd-ui="dark"] .kdn-gst td.ok{color:#6ee7a0}[data-kd-ui="dark"] .kdn-gst td.wl{color:#93c5fd}[data-kd-ui="dark"] .kdn-gst td.ng{color:#ff9b8f}
  .kdn-rate{display:inline-block;padding:2px 9px;border-radius:999px;font-size:12.5px;font-weight:800}
  .kdn-rate.hi{background:#e7f7ee;color:#15803d}.kdn-rate.mid{background:#fff4d9;color:#8a5a0b}.kdn-rate.lo{background:#fdeceb;color:#b42318}
  [data-kd-ui="dark"] .kdn-rate.hi{background:#15302a;color:#6ee7a0}[data-kd-ui="dark"] .kdn-rate.mid{background:#3a2a17;color:#f2c58a}[data-kd-ui="dark"] .kdn-rate.lo{background:#3a1d1b;color:#ff9b8f}
  .kdn-cs-controls{display:grid;gap:10px;margin-bottom:10px}
  .kdn-cs-strip{display:flex;flex-wrap:wrap;align-items:center;gap:8px 12px;padding:10px 14px;border-radius:14px;background:var(--kdn-surface);border:1px solid var(--kdn-line)}
  .kdn-cs-strip .it{display:inline-flex;align-items:center;gap:7px;min-width:0}
  .kdn-cs-strip .it>small{font-size:12.5px;font-weight:700;color:var(--kdn-muted);white-space:nowrap}
  .kdn-cs-strip .bench{padding:4px 6px 4px 10px;border-radius:12px;background:var(--kdn-accent-soft)}
  .kdn-cs-strip .bench>b{font-size:18px;color:var(--kdn-accent-text);font-variant-numeric:tabular-nums}
  .kdn-cs-strip select{min-height:34px;padding:0 8px;border-radius:9px;border:1px solid var(--kdn-control-line);background:var(--kdn-surface);color:var(--kdn-ink);font:inherit;font-size:13px;font-weight:700}
  .kdn-cs-strip .print{margin-left:auto}
  .kdn-cs-strip .print button{display:inline-flex;align-items:center;gap:5px;min-height:34px;padding:0 12px;border-radius:9px;border:0;background:var(--kdn-panel);color:#fff;font:inherit;font-size:13px;font-weight:700;cursor:pointer}
  @media (max-width:760px){.kdn-cs-strip .print{margin-left:0}.kdn-cbar-quick{gap:10px}}
  [data-kd-ui="dark"] .kdn-seg button[aria-pressed="true"],[data-kd-ui="dark"] .kdn-cbar-quick .seg button[aria-pressed="true"],[data-kd-ui="dark"] .kdn-rs-tabs button[aria-selected="true"],[data-kd-ui="dark"] .kdn-cc-seg button[aria-pressed="true"],[data-kd-ui="dark"] .kdn-gr-cls-sort button[aria-pressed="true"]{background:var(--kdn-accent);color:var(--kdn-accent-ink)}
  [data-kd-ui="dark"] .kdn-cbar-open,[data-kd-ui="dark"] .kdn-cs-strip .print button{background:var(--kdn-accent);border-color:var(--kdn-accent);color:var(--kdn-accent-ink)}
  .kdn-cs-strip select{width:auto!important;min-width:0}
  .kdn-cs-strip{gap:8px 10px}
  .kdn-case-strip button{border:0!important;background:var(--kdn-surface-2)!important;color:var(--kdn-muted)!important}
  .kdn-case-strip button.is-on{background:var(--kdn-panel)!important;color:#fff!important}
  [data-kd-ui="dark"] .kdn-case-strip button.is-on{background:var(--kdn-accent)!important;color:var(--kdn-accent-ink)!important}
  .kdn-cs-top{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:10px;align-items:center}
  .kdn-cs-print{display:inline-flex;gap:6px;align-items:center}
  .kdn-cs-print select{min-height:40px;padding:0 8px;border-radius:10px;border:1px solid var(--kdn-control-line);background:var(--kdn-surface);color:var(--kdn-ink);font:inherit;font-size:13px;font-weight:700;width:auto!important}
  .kdn-cs-print button{display:inline-flex;align-items:center;gap:5px;min-height:40px;padding:0 14px;border-radius:10px;border:0;background:var(--kdn-panel);color:#fff;font:inherit;font-size:13.5px;font-weight:700;cursor:pointer;white-space:nowrap}
  [data-kd-ui="dark"] .kdn-cs-print button{background:var(--kdn-accent);color:var(--kdn-accent-ink)}
  @media (max-width:640px){.kdn-cs-top{grid-template-columns:minmax(0,1fr)}}
  /* 관리자 홈 (새 UI) */
  .kdn-ah{display:grid;gap:16px}
  .kdn-ah-hero{padding:18px 20px;border-radius:18px;background:radial-gradient(420px 160px at 100% 0%,rgba(226,83,26,.35),transparent),linear-gradient(160deg,#17181d,#2a221c);color:#f4f1ea}
  .kdn-ah-hero small{display:block;font-size:13px;font-weight:700;color:#ffb089}.kdn-ah-hero b{display:block;margin-top:4px;font-size:22px;color:#fff}
  .kdn-ah-hero .todo{display:flex;flex-wrap:wrap;gap:6px;margin-top:12px}
  .kdn-ah-hero .todo button{min-height:32px;padding:0 12px;border-radius:999px;border:1px solid rgba(255,176,137,.45);background:rgba(255,255,255,.06);color:#ffd9c4;font:inherit;font-size:13px;font-weight:700;cursor:pointer}
  .kdn-ah-group h3{margin:0 0 8px;font-size:14px;font-weight:800;color:var(--kdn-muted)}
  .kdn-ah-cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:10px}
  .kdn-ah-card{--a:#64748b;position:relative;display:grid;grid-template-columns:auto 1fr auto;align-items:center;gap:4px 10px;padding:14px 16px;border-radius:16px;border:1px solid var(--kdn-line);border:1px solid color-mix(in srgb,var(--a) 45%,var(--kdn-line));background:var(--kdn-surface);color:var(--kdn-ink);font:inherit;text-align:left;cursor:pointer;transition:transform .12s ease,box-shadow .12s ease}
  .kdn-ah-card:hover{transform:translateY(-2px);box-shadow:0 10px 22px rgba(31,36,48,.1)}
  .kdn-ah-card .ic{grid-row:span 1;display:grid;place-items:center;width:38px;height:38px;border-radius:12px;background:color-mix(in srgb,var(--a) 14%,var(--kdn-surface));color:var(--a)}
  .kdn-ah-card .tt{font-size:15px;font-weight:800}
  .kdn-ah-card .flag{padding:2px 8px;border-radius:999px;background:#fff4d9;color:#8a5a0b;font-size:11.5px;font-weight:800;white-space:nowrap}
  .kdn-ah-card .v{grid-column:1/-1;margin-top:6px;font-size:24px;font-weight:800;font-variant-numeric:tabular-nums}
  .kdn-ah-card small{grid-column:1/-1;font-size:12.5px;color:var(--kdn-muted)}
  .kdn-ah-card .bar{grid-column:1/-1;height:7px;margin-top:4px;border-radius:99px;background:var(--kdn-surface-2);overflow:hidden}.kdn-ah-card .bar i{display:block;height:100%;border-radius:99px;background:var(--a)}
  .kdn-ah-card.is-todo{box-shadow:0 0 0 2px color-mix(in srgb,#f59e0b 35%,transparent)}
  .kdn-ah-card.is-teal{--a:#0e7490}.kdn-ah-card.is-blue{--a:#2563eb}.kdn-ah-card.is-violet{--a:#7c3aed}.kdn-ah-card.is-amber{--a:#d97706}.kdn-ah-card.is-green{--a:#16a34a}.kdn-ah-card.is-sky{--a:#0284c7}.kdn-ah-card.is-orange{--a:#e2531a}.kdn-ah-card.is-pink{--a:#db2777}.kdn-ah-card.is-red{--a:#dc2626}
  [data-kd-ui="dark"] .kdn-ah-card .flag{background:#3a2a17;color:#f2c58a}
  .kdn-cutcard{gap:8px!important}
  .kdn-cutcard{min-width:0;padding:12px!important}
  .kdn-cutcard .top{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:6px;min-width:0}
  .kdn-cutcard .top .people{display:inline-flex;align-items:baseline;padding:2px 9px;border-radius:10px;background:color-mix(in srgb,var(--c) 16%,var(--kdn-surface));font-size:24px;font-weight:800;line-height:1.15;color:var(--kdn-ink);font-variant-numeric:tabular-nums;white-space:nowrap}
  .kdn-cutcard .top .people em{margin-left:1px;font-style:normal;font-size:13px;font-weight:700;color:var(--kdn-muted)}
  .kdn-cutcard .cut{display:flex;align-items:baseline;gap:6px;flex-wrap:wrap;min-width:0}
  .kdn-cutcard .cut .v{font-size:21px;line-height:1.1}
  .kdn-cutcard .meter{height:10px!important}
  .kdn-cutcard .cnt .over{color:#c2410c}.kdn-cutcard .cnt .under{color:#2563eb}
  /* 사례 검색 표 압축(한 줄 행) */
  .kdn-cs-table.is-compact{table-layout:fixed}
  .kdn-cs-table.is-compact td{padding:7px 10px;white-space:nowrap}
  .kdn-cs-table.is-compact td.ud,.kdn-cs-table.is-compact td.tp{overflow:hidden;text-overflow:ellipsis}
  .kdn-cs-table.is-compact .u,.kdn-cs-table.is-compact .d,.kdn-cs-table.is-compact .t{display:inline!important}
  .kdn-cs-table.is-compact .u{font-size:14px}
  .kdn-cs-table.is-compact .d{margin-left:6px;font-size:13.5px}
  .kdn-cs-table.is-compact .t{font-size:13.5px;font-weight:700;color:var(--kdn-ink-soft)}
  .kdn-cs-table.is-compact .m{display:inline!important;margin-left:6px;font-size:12px;color:var(--kdn-muted)}
  .kdn-cs-table.is-compact td.gr{display:table-cell}
  .kdn-cs-table.is-compact td.gr .g{font-size:15.5px}
  .kdn-cs-table.is-compact td.gr .kdn-cs-band{display:inline-block!important;margin:0 0 0 6px!important;vertical-align:middle}
  .kdn-cs-table.is-compact td.sub2{font-size:13.5px;font-weight:700;color:var(--kdn-ink-soft);font-variant-numeric:tabular-nums}
  .kdn-cs-table.is-compact td.sub2 .sl{margin:0 4px;color:var(--kdn-muted);font-weight:400}
  .kdn-cs-table.is-compact td.rs .reg{display:inline!important;margin-left:6px;font-size:12px;font-weight:700}
  .kdn-cs-table.is-compact td.act{text-align:center!important}
  .kdn-cs-table.is-compact .kdn-cs-btn{min-height:28px;padding:0 9px;font-size:12.5px}
  .kdn-cs-table.is-compact tbody tr:hover td{background:color-mix(in srgb,var(--kdn-accent) 5%,var(--kdn-surface))}
  /* 대입결과 시안 A 홈 · B 마법사 · C 검색 상세 */
  .kdn-case-a-brand{display:grid;gap:3px;padding:16px 18px;margin-bottom:12px;border-radius:16px;background:radial-gradient(320px 120px at 100% 0%,rgba(226,83,26,.35),transparent),linear-gradient(160deg,#17181d,#2a221c);color:#f4f1ea}
  .kdn-case-a-brand small{font-size:12.5px;font-weight:700;color:#ffb089}.kdn-case-a-brand b{font-size:20px;color:#fff}.kdn-case-a-brand span{font-size:12.5px;color:#cfccc5}
  .kdn-ch{display:grid;gap:12px}
  .kdn-ch-kpis{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px}
  .kdn-ch-kpis>div{display:grid;gap:2px;padding:14px 16px;border-radius:16px;background:var(--kdn-surface);border:1px solid var(--kdn-line)}
  .kdn-ch-kpis small{font-size:12.5px;color:var(--kdn-muted)}.kdn-ch-kpis b{font-size:26px;font-weight:800;color:var(--kdn-ink);font-variant-numeric:tabular-nums}.kdn-ch-kpis b em{font-style:normal;font-size:15px;margin-left:2px}
  .kdn-ch-kpis b.ok{color:#15803d}.kdn-ch-kpis .me{background:var(--kdn-accent-soft);border-color:color-mix(in srgb,var(--kdn-accent) 35%,var(--kdn-line))}.kdn-ch-kpis .me b{color:var(--kdn-accent-text)}
  [data-kd-ui="dark"] .kdn-ch-kpis b.ok{color:#6ee7a0}
  .kdn-ch-two{display:grid;grid-template-columns:minmax(0,1.2fr) minmax(0,1fr);gap:12px}
  .kdn-ch-card{display:grid;align-content:start;gap:10px;padding:16px 18px;border-radius:16px;background:var(--kdn-surface);border:1px solid var(--kdn-line)}
  .kdn-ch-card h4{margin:0;font-size:16px;color:var(--kdn-ink)}
  .kdn-ch-bar{display:grid;grid-template-columns:92px minmax(0,1fr) 46px;gap:10px;align-items:center}
  .kdn-ch-bar b{font-size:14px;color:var(--kdn-ink)}.kdn-ch-bar b i{margin-left:4px;font-style:normal;font-size:11.5px;color:var(--kdn-accent-text)}
  .kdn-ch-bar .tr{height:12px;border-radius:99px;background:var(--kdn-surface-2);overflow:hidden}.kdn-ch-bar .tr i{display:block;height:100%;border-radius:99px;background:#16a34a}
  .kdn-ch-bar.is-me b{color:var(--kdn-accent-text)}.kdn-ch-bar.is-me .tr{box-shadow:0 0 0 2px color-mix(in srgb,var(--kdn-accent) 45%,transparent)}
  .kdn-ch-bar em{font-style:normal;font-size:14px;font-weight:800;text-align:right;color:var(--kdn-ink);font-variant-numeric:tabular-nums}
  .kdn-ch-tiles{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
  .kdn-ch-tiles>div{display:grid;gap:2px;padding:12px 14px;border-radius:12px;background:var(--kdn-surface-2)}
  .kdn-ch-tiles small{font-size:12.5px;color:var(--kdn-muted)}.kdn-ch-tiles b{font-size:22px;color:var(--kdn-ink)}.kdn-ch-tiles span{font-size:12px;color:var(--kdn-muted)}
  .kdn-ch-head{display:flex;align-items:center;gap:10px}.kdn-ch-head button{margin-left:auto;border:0;background:transparent;color:var(--kdn-accent-text);font:inherit;font-size:13.5px;font-weight:700;cursor:pointer;text-decoration:underline}
  .kdn-ch-band{display:inline-block;padding:2px 9px;border-radius:7px;border:1px solid;font-size:12.5px;font-weight:800}
  .kdn-ch-rate{display:inline-block;width:80px;height:9px;border-radius:99px;background:var(--kdn-surface-2);vertical-align:middle;overflow:hidden}.kdn-ch-rate i{display:block;height:100%;background:#16a34a}
  .kdn-case-b-top{display:flex;flex-wrap:wrap;align-items:flex-end;gap:12px;margin-bottom:12px}
  .kdn-case-b-top small{font-size:13px;font-weight:700;color:var(--kdn-accent-text)}.kdn-case-b-top h2{margin:2px 0 0;font-size:26px;color:var(--kdn-ink)}
  .kdn-case-b-top .kdn-case-layout-switch{margin:0 0 0 auto}
  .kdn-case-b-body{display:grid;grid-template-columns:minmax(0,1fr) 280px;gap:14px;align-items:start;margin-top:14px}
  .kdn-case-b-side{display:grid;gap:12px;position:sticky;top:90px}
  .kdn-case-b-tip{display:grid;gap:6px;padding:16px 18px;border-radius:16px;background:linear-gradient(160deg,#17181d,#2a221c);color:#f4f1ea}
  .kdn-case-b-tip small{font-size:12.5px;font-weight:700;color:#ffb089}.kdn-case-b-tip b{font-size:15.5px;line-height:1.55;color:#fff;word-break:keep-all}
  .kdn-case-b-sel{display:grid;gap:6px;padding:14px 16px;border-radius:16px;background:var(--kdn-surface);border:1px solid var(--kdn-line);font-size:13.5px;color:var(--kdn-ink)}
  .kdn-case-b-sel>b{font-size:14.5px}.kdn-case-b-sel p{margin:0}.kdn-case-b-sel p span{display:inline-block;min-width:42px;color:var(--kdn-muted)}
  .kdn-case-b-sel button{justify-self:start;margin-top:4px;border:0;background:transparent;color:var(--kdn-accent-text);font:inherit;font-weight:700;text-decoration:underline;cursor:pointer}
  .kdn-cq{display:grid;gap:12px;padding:16px 18px;border-radius:18px;background:var(--kdn-surface);border:1px solid var(--kdn-line)}
  .kdn-cq-head{display:flex;flex-wrap:wrap;align-items:flex-start;gap:10px}.kdn-cq-head h3{margin:0;font-size:20px;color:var(--kdn-ink)}.kdn-cq-head small{font-size:13px;color:var(--kdn-muted)}.kdn-cq-head .kdn-seg{margin-left:auto}
  .kdn-cq-pager{display:flex;justify-content:center;align-items:center;gap:10px;font-size:13px;color:var(--kdn-muted)}
  .kdn-cq-pager button{width:32px;height:32px;border-radius:9px;border:1px solid var(--kdn-line);background:var(--kdn-surface);color:var(--kdn-ink);cursor:pointer}.kdn-cq-pager button:disabled{opacity:.4}
  .kdn-cq-others{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:8px}
  .kdn-cq-others button{display:grid;gap:2px;padding:10px 12px;border-radius:12px;border:1px solid var(--kdn-line);background:var(--kdn-surface-2);color:var(--kdn-ink);font:inherit;text-align:left;cursor:pointer}
  .kdn-cq-others button.is-on{border-color:var(--kdn-accent);background:var(--kdn-accent-soft)}.kdn-cq-others span{font-size:12px;color:var(--kdn-muted)}
  .kdn-cq-verdict{margin:0;padding:11px 14px;border-radius:12px;background:var(--kdn-accent-soft);font-size:13.5px;line-height:1.6;color:var(--kdn-ink)}
  .kdn-cq-verdict b{color:var(--kdn-accent-text)}
  .kdn-cq-foot{display:flex;justify-content:flex-end}.kdn-cq-foot button{border:0;background:transparent;color:var(--kdn-accent-text);font:inherit;font-size:13.5px;font-weight:700;cursor:pointer}
  .kdn-case-c-results button.is-on{outline:2px solid var(--kdn-accent)}
  @media (max-width:980px){.kdn-ch-kpis{grid-template-columns:repeat(2,minmax(0,1fr))}.kdn-ch-two,.kdn-case-b-body{grid-template-columns:minmax(0,1fr)}.kdn-case-b-side{position:static}}
  .kdn-case-b-main,.kdn-case-b-main>.kdn-case-b-step{min-width:0;max-width:100%;box-sizing:border-box}
  .kdn-case-b-main .kdn-case-b-step.is-result>*{max-width:100%;box-sizing:border-box}
  .kdn-cs-table.is-compact td.gr .g{display:inline!important}
  .kdn-case-b-body.is-wide{grid-template-columns:minmax(0,1fr)}
  .kdn-case-b-body.is-wide .kdn-case-b-side{position:static;grid-row:1;grid-template-columns:minmax(0,1fr) minmax(0,1.3fr)}
  .kdn-case-b-body.is-wide .kdn-case-b-sel{display:flex;flex-wrap:wrap;align-items:center;gap:6px 16px}
  @media (max-width:760px){.kdn-case-b-body.is-wide .kdn-case-b-side{grid-template-columns:minmax(0,1fr)}}
  /* 지원 가능성 진단 새 시안: 대학 카드 2열 + 전형 한 줄 */
  .kdn-minb-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;align-items:start}
  .kdn-minb-uni>header .ct{display:inline-flex;align-items:center;gap:6px;margin-left:auto}
  .kdn-minb-uni>header .ct .mt{display:inline-block;width:56px;height:7px;border-radius:99px;background:var(--kdn-line);overflow:hidden}.kdn-minb-uni>header .ct .mt em{display:block;height:100%;background:#16a34a}
  .kdn-minb-uni>header .cs{margin-left:0!important}
  .kdn-minb-row .line{grid-template-columns:30px minmax(0,1fr) 136px 52px 112px!important;gap:10px!important;padding:9px 12px!important}
  .kdn-minb-row.s-manual .line,.kdn-minb-row.s-unlinked .line{box-shadow:inset 3px 0 0 #d97706}
  .kdn-minb-row.s-no-minimum .line{box-shadow:inset 3px 0 0 #94a3b8}
  .kdn-minb-row .dep b{font-size:14px!important}.kdn-minb-row .dep span{font-size:12.5px!important;color:var(--kdn-muted)!important;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .kdn-minb-row .rule{display:grid;gap:2px;min-width:0}.kdn-minb-row .rule>b{font-size:15px;font-weight:800;color:var(--kdn-ink);font-variant-numeric:tabular-nums}.kdn-minb-row .rule>b.none{font-size:13.5px;color:var(--kdn-muted)}
  .kdn-minb-row .rule>small{font-size:11.5px;color:var(--kdn-muted)}
  .kdn-minb-row .rule>*:not(b):not(small){font-size:11.5px!important;white-space:nowrap!important;overflow:hidden;text-overflow:ellipsis;max-width:100%;justify-self:start}
  .kdn-minb-row .mine{display:grid;justify-items:center;line-height:1.15}.kdn-minb-row .mine small{font-size:11px;color:var(--kdn-muted)}.kdn-minb-row .mine b{font-size:19px;font-weight:800;color:#1d4ed8;font-variant-numeric:tabular-nums}.kdn-minb-row .mine b.dash{color:var(--kdn-muted)}
  [data-kd-ui="dark"] .kdn-minb-row .mine b{color:#93c5fd}
  .kdn-minb-row .mine b.each{font-size:14px;letter-spacing:.02em;white-space:nowrap}
  .kdn-minb-row .line>.st{display:grid;justify-items:end;gap:3px;padding:0!important;border-radius:0!important;background:none!important}
  .kdn-minb-row .line>.st>span:first-child{padding:2px 10px;border-radius:999px;font-size:12.5px;font-weight:800;white-space:nowrap}
  .kdn-minb-row .line>.st em{font-style:normal;font-size:11.5px;font-weight:800}.kdn-minb-row .line>.st em.up{color:#15803d}.kdn-minb-row .line>.st em.down{color:#c0262d}
  [data-kd-ui="dark"] .kdn-minb-row .line>.st em.up{color:#6ee7a0}[data-kd-ui="dark"] .kdn-minb-row .line>.st em.down{color:#ff9b8f}
  .kdn-minb-row .line>.st .act{display:flex;gap:4px;justify-content:flex-end}
  .kdn-minb-row .line>.st .act .more{min-height:24px;padding:0 8px;font-size:11.5px}
  .kdn-minb-row .detail{padding:10px 14px 12px 46px!important}
  .kdn-minb-sum{display:grid!important;grid-template-columns:repeat(4,minmax(0,1fr)) minmax(0,1.6fr)}
  .kdn-minb-sum button{border-top:4px solid var(--kdn-ink)!important}.kdn-minb-sum button.ok{border-top-color:#16a34a!important}.kdn-minb-sum button.no{border-top-color:#dc2626!important}.kdn-minb-sum button.rv{border-top-color:#d97706!important}
  .kdn-minb-sum button b{font-size:26px!important}
  @media (max-width:1100px){.kdn-minb-grid{grid-template-columns:minmax(0,1fr)}}
  @media (max-width:760px){.kdn-minb-sum{grid-template-columns:repeat(2,minmax(0,1fr))}.kdn-minb-sum .hint{grid-column:1/-1}.kdn-minb-row .line{grid-template-columns:26px minmax(0,1fr) auto!important}.kdn-minb-row .rule,.kdn-minb-row .mine{grid-column:2}.kdn-minb-row .line>.st{grid-column:3;grid-row:1/span 3}.kdn-minb-row .mine{grid-auto-flow:column;justify-content:start;align-items:baseline;gap:6px}}
  /* 진단 도구 줄(새 UI) · 추가 대학 자료 표 */
  .kdn-mtool{display:grid;gap:10px;margin:6px 0 14px;padding:12px 16px;border-radius:16px;background:var(--kdn-surface);border:1px solid var(--kdn-line)}
  .kdn-mtool .row{display:flex;flex-wrap:wrap;align-items:center;gap:8px 10px}
  .kdn-mtool .lbl{font-size:12.5px;font-weight:700;color:var(--kdn-muted)}
  .kdn-mtool .srch{display:flex;align-items:center;gap:6px;flex:0 1 240px;height:38px;padding:0 10px;border-radius:10px;border:1.5px solid var(--kdn-control-line);background:var(--kdn-surface-2);color:var(--kdn-muted)}
  .kdn-mtool .srch input{flex:1;min-width:0;border:0!important;background:transparent!important;outline:0;font:inherit;font-size:14px;color:var(--kdn-ink);padding:0!important;box-shadow:none!important}
  .kdn-mtool .kdn-seg button i{margin-left:4px;font-style:normal;font-size:11.5px;opacity:.75}
  .kdn-mtool select{min-height:34px;padding:0 8px;border-radius:9px;border:1px solid var(--kdn-control-line);background:var(--kdn-surface);color:var(--kdn-ink);font:inherit;font-size:13px;font-weight:700;width:auto!important}
  .kdn-mtool .push{margin-left:auto}
  .admission-extra-docs-table th{background:var(--kdn-surface-2)!important;color:var(--kdn-ink-soft)!important;font-size:12.5px!important;border-color:var(--kdn-line)!important}
  .admission-extra-docs-table td{border-color:var(--kdn-line)!important;font-size:13.5px!important}
  /* 성취도 분포: 새 UI에서 범례·기준 글씨를 읽기 좋은 크기로 */
  [data-kd-ui] .teacher-grade-analyzer .achievement-donut-shell{height:auto!important;grid-template-rows:auto auto!important}
  [data-kd-ui] .teacher-grade-analyzer .achievement-donut-layout{grid-template-columns:150px minmax(0,1fr)!important;gap:18px!important}
  [data-kd-ui] .teacher-grade-analyzer .achievement-donut{width:144px!important;height:144px!important}
  [data-kd-ui] .teacher-grade-analyzer .achievement-donut>div{width:88px!important;height:88px!important}
  [data-kd-ui] .teacher-grade-analyzer .achievement-donut b{font-size:20px!important}[data-kd-ui] .teacher-grade-analyzer .achievement-donut span{font-size:12px!important}
  [data-kd-ui] .teacher-grade-analyzer .achievement-donut-legend>div{grid-template-columns:12px 30px 1fr auto!important;gap:8px!important;padding:9px 12px!important;font-size:14px!important}
  [data-kd-ui] .teacher-grade-analyzer .achievement-donut-legend i{width:11px!important;height:11px!important}
  [data-kd-ui] .teacher-grade-analyzer .achievement-legend-label{font-size:14.5px!important}
  [data-kd-ui] .teacher-grade-analyzer .achievement-donut-legend>div b{font-size:15px!important}
  [data-kd-ui] .teacher-grade-analyzer .achievement-donut-legend>div small{font-size:12px!important}
  [data-kd-ui] .teacher-grade-analyzer .achievement-cut-guide>strong{font-size:13px!important}
  [data-kd-ui] .teacher-grade-analyzer .achievement-cut-guide b{font-size:13px!important}
  [data-kd-ui] .teacher-grade-analyzer .achievement-cut-guide small{font-size:12px!important}
  [data-kd-ui] .teacher-grade-analyzer .achievement-cut-guide span{padding:5px 9px!important}
  @media (max-width:760px){[data-kd-ui] .teacher-grade-analyzer .achievement-donut-layout{grid-template-columns:1fr!important}}
  /* 성적 산출 · 학생 조회(시안 분포 C) */
  .kdn-lk{display:grid;grid-template-columns:minmax(0,1.55fr) minmax(280px,1fr);gap:14px;align-items:start;margin-top:12px}
  .kdn-lk-main,.kdn-lk-side{display:grid;gap:14px;padding:18px 20px;border-radius:18px;background:var(--kdn-surface);border:1px solid var(--kdn-line);min-width:0}
  .kdn-lk-search{position:relative;display:flex;align-items:center;gap:10px;height:48px;padding:0 14px;border-radius:13px;border:1.5px solid var(--kdn-line-strong,var(--kdn-line));background:var(--kdn-surface-2)}
  .kdn-lk-search:focus-within{border-color:var(--kdn-accent)}
  .kdn-lk-search .ic{font-size:18px;color:var(--kdn-muted)}
  .kdn-lk-search input{flex:1;min-width:0;height:100%;border:0!important;outline:0;background:transparent!important;box-shadow:none!important;font:inherit;font-size:16px;font-weight:700;color:var(--kdn-ink)}
  .kdn-lk-suggest{position:absolute;z-index:30;top:52px;left:0;right:0;display:grid;padding:5px;border-radius:12px;background:var(--kdn-surface);border:1px solid var(--kdn-line);box-shadow:0 14px 30px rgba(15,23,42,.14)}
  .kdn-lk-suggest button{display:grid;grid-template-columns:62px minmax(0,1fr) auto auto;gap:10px;align-items:center;padding:9px 10px;border:0;border-radius:9px;background:transparent;text-align:left;font:inherit;font-size:14px;color:var(--kdn-ink);cursor:pointer}
  .kdn-lk-suggest button:hover{background:var(--kdn-accent-soft)}
  .kdn-lk-suggest b{font-variant-numeric:tabular-nums}.kdn-lk-suggest small{font-size:12.5px;color:var(--kdn-muted)}.kdn-lk-suggest em{font-style:normal;font-size:12.5px;font-weight:700;color:var(--kdn-ink-soft)}
  .kdn-lk-empty{display:grid;gap:6px;padding:26px 18px;border-radius:14px;border:1.5px dashed var(--kdn-line);text-align:center;color:var(--kdn-muted);font-size:14px}.kdn-lk-empty b{font-size:16px;color:var(--kdn-ink)}
  .kdn-lk-who{display:flex;align-items:center;gap:12px}
  .kdn-lk-who .av{display:grid;place-items:center;width:44px;height:44px;border-radius:14px;background:var(--kdn-accent-soft);color:var(--kdn-accent-text);font-size:17px;font-weight:800;flex:none}
  .kdn-lk-who>div{display:grid;gap:2px;min-width:0}.kdn-lk-who b{font-size:19px;color:var(--kdn-ink)}.kdn-lk-who small{font-size:13px;color:var(--kdn-muted)}
  .kdn-lk-who button{margin-left:auto;min-height:34px;padding:0 12px;border-radius:10px;font:inherit;font-size:13px;font-weight:700;cursor:pointer}
  .kdn-lk-big{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:10px}
  .kdn-lk-big>div{display:grid;gap:3px;padding:13px 15px;border-radius:14px;background:var(--kdn-surface-2);border:1px solid var(--kdn-line)}
  .kdn-lk-big span{font-size:12.5px;font-weight:700;color:var(--kdn-muted)}
  .kdn-lk-big b{font-size:30px;font-weight:800;line-height:1.1;color:var(--kdn-ink);font-variant-numeric:tabular-nums}.kdn-lk-big b em{font-style:normal;font-size:14px;font-weight:700;color:var(--kdn-muted);margin-left:2px}
  .kdn-lk-big small{font-size:12.5px;color:var(--kdn-muted)}
  .kdn-lk-big .is-accent{background:var(--kdn-accent-soft);border-color:color-mix(in srgb,var(--kdn-accent) 35%,transparent)}.kdn-lk-big .is-accent b{color:var(--kdn-accent-text)}
  .kdn-lk-next{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:10px}
  .kdn-lk-next>div{display:grid;gap:8px;padding:14px 16px;border-radius:14px;border:1px solid var(--kdn-line)}
  .kdn-lk-next .t{display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;font-size:14px;color:var(--kdn-ink)}.kdn-lk-next .t span{font-weight:700;color:var(--kdn-accent-text)}
  .kdn-lk-next .prog{height:12px;border-radius:99px;background:var(--kdn-line);overflow:hidden}.kdn-lk-next .prog i{display:block;height:100%;border-radius:99px;background:var(--kdn-accent)}
  .kdn-lk-next small{font-size:12.5px;color:var(--kdn-muted)}
  .kdn-lk-parts{display:flex;flex-wrap:wrap;gap:8px}
  .kdn-lk-parts span{display:grid;gap:1px;padding:8px 12px;border-radius:11px;background:var(--kdn-surface-2)}
  .kdn-lk-parts small{font-size:12px;color:var(--kdn-muted)}.kdn-lk-parts b{font-size:16px;color:var(--kdn-ink);font-variant-numeric:tabular-nums}.kdn-lk-parts b em{font-style:normal;font-size:12px;color:var(--kdn-muted)}
  .kdn-lk-side .h{display:grid;gap:2px}.kdn-lk-side .h b{font-size:16px;color:var(--kdn-ink)}.kdn-lk-side .h span{font-size:12.5px;color:var(--kdn-muted)}
  .kdn-lk-side .none{margin:0;font-size:13.5px;color:var(--kdn-muted)}
  .kdn-lk-side .list{display:grid;max-height:560px;overflow:auto}
  .kdn-lk-side .list button{display:grid;grid-template-columns:58px minmax(0,1fr) auto;gap:10px;align-items:center;padding:10px 6px;border:0;border-bottom:1px solid var(--kdn-line);border-radius:0;background:transparent;text-align:left;font:inherit;cursor:pointer}
  .kdn-lk-side .list button:hover,.kdn-lk-side .list button.is-on{background:var(--kdn-accent-soft)}
  .kdn-lk-side .sc{font-size:16px;font-weight:800;color:var(--kdn-ink);font-variant-numeric:tabular-nums}
  .kdn-lk-side .nm{display:grid;gap:1px;min-width:0;font-size:14px;font-weight:700;color:var(--kdn-ink)}.kdn-lk-side .nm small{font-size:12px;font-weight:500;color:var(--kdn-muted)}
  .kdn-lk-side .tg{font-style:normal;padding:3px 9px;border-radius:8px;font-size:12px;font-weight:800;white-space:nowrap}
  .kdn-lk-side .tg.tie{background:#fef3c7;color:#92400e}.kdn-lk-side .tg.cut{background:#ede9fe;color:#5b21b6}.kdn-lk-side .tg.up{background:#dcfce7;color:#166534}.kdn-lk-side .tg.down{background:#fee2e2;color:#991b1b}
  [data-kd-ui="dark"] .kdn-lk-side .tg.tie{background:rgba(245,158,11,.18);color:#fcd34d}[data-kd-ui="dark"] .kdn-lk-side .tg.cut{background:rgba(139,92,246,.2);color:#c4b5fd}[data-kd-ui="dark"] .kdn-lk-side .tg.up{background:rgba(34,197,94,.16);color:#86efac}[data-kd-ui="dark"] .kdn-lk-side .tg.down{background:rgba(239,68,68,.18);color:#fca5a5}
  @media (max-width:900px){.kdn-lk{grid-template-columns:minmax(0,1fr)}.kdn-lk-suggest button{grid-template-columns:56px minmax(0,1fr) auto}.kdn-lk-suggest button small{display:none}}
  /* NAVI 전형별 비교(새 UI): 모집단위 카드 + 전형 한 줄 */
  .kdn-tcmp{display:grid;gap:12px;padding:18px 20px;border-radius:18px;background:var(--kdn-surface);border:1px solid var(--kdn-line)}
  .kdn-tcmp-head{display:flex;align-items:center;gap:14px;flex-wrap:wrap}
  .kdn-tcmp-head>div:first-child{flex:1;min-width:240px}.kdn-tcmp-head h3{margin:0;font-size:19px;color:var(--kdn-ink)}
  .kdn-tcmp-head p{margin:3px 0 0;font-size:13px;color:var(--kdn-muted)}
  .kdn-tcmp-head p i{display:inline-block;vertical-align:middle;margin:0 2px}
  .kdn-tcmp-head p i.me{width:11px;height:11px;border-radius:99px;background:var(--kdn-accent)}.kdn-tcmp-head p i.cut{width:3px;height:13px;border-radius:2px;background:var(--kdn-ink)}
  .kdn-tcmp-me{display:grid;justify-items:end;padding:6px 14px;border-radius:12px;background:var(--kdn-accent-soft)}
  .kdn-tcmp-me small{font-size:11.5px;font-weight:700;color:var(--kdn-accent-text)}.kdn-tcmp-me b{font-size:24px;font-weight:800;line-height:1.1;color:var(--kdn-accent-text);font-variant-numeric:tabular-nums}
  .kdn-tcmp-count{padding:6px 12px;border-radius:99px;background:var(--kdn-surface-2);font-size:13px;color:var(--kdn-ink-soft)}
  .kdn-tcmp-info{border-radius:12px;background:var(--kdn-surface-2);border:1px solid var(--kdn-line)}
  .kdn-tcmp-info summary{padding:9px 14px;font-size:13px;font-weight:700;color:var(--kdn-ink-soft);cursor:pointer}
  .kdn-tcmp-info p{margin:0;padding:0 14px 8px;font-size:12.5px;line-height:1.6;color:var(--kdn-muted)}
  .kdn-tcmp-warn{margin:0;padding:9px 12px;border-radius:10px;background:#fff7ed;border:1px solid #fed7aa;color:#9a3412;font-size:13px}
  [data-kd-ui="dark"] .kdn-tcmp-warn{background:rgba(249,115,22,.12);border-color:rgba(249,115,22,.3);color:#fdba74}
  .kdn-tcmp-bar{display:flex;align-items:center;gap:12px;flex-wrap:wrap}.kdn-tcmp-bar>span{font-size:13px;color:var(--kdn-muted)}
  .kdn-tcmp-groups{display:grid;gap:12px}
  .kdn-tcmp-group{border:1px solid var(--kdn-line);border-radius:16px;overflow:hidden}
  .kdn-tcmp-group>header{display:flex;align-items:center;gap:10px;padding:11px 16px;background:var(--kdn-surface-2);border-bottom:1px solid var(--kdn-line)}
  .kdn-tcmp-group>header>div{display:flex;align-items:baseline;gap:8px;flex-wrap:wrap;flex:1;min-width:0}
  .kdn-tcmp-group>header b{font-size:17px;font-weight:800;color:var(--kdn-ink)}.kdn-tcmp-group>header span{font-size:14.5px;font-weight:700;color:var(--kdn-ink-soft)}.kdn-tcmp-group>header small{font-size:12px;color:var(--kdn-muted)}
  .kdn-tcmp-group>header .rm{min-height:28px;padding:0 10px;border-radius:8px;border:1px solid var(--kdn-line);background:var(--kdn-surface);font:inherit;font-size:12.5px;font-weight:700;color:var(--kdn-muted);cursor:pointer}
  .kdn-tcmp-row{border-top:1px solid var(--kdn-line)}.kdn-tcmp-group>header+.kdn-tcmp-row{border-top:0}
  .kdn-tcmp-row.is-missing{padding:12px 16px;font-size:13px;color:var(--kdn-muted)}
  .kdn-tcmp-row .line{display:grid;grid-template-columns:minmax(170px,1fr) minmax(220px,1.25fr) 110px minmax(170px,1fr) auto;gap:14px;align-items:center;padding:12px 16px}
  .kdn-tcmp-row .tr{display:grid;gap:4px;justify-items:start;min-width:0}
  .kdn-tcmp-row .tr small{font-size:12px;color:var(--kdn-muted)}.kdn-tcmp-row .tr .el.is-eligible,.kdn-tcmp-row .tr .el.is-ok{color:#15803d}
  .kdn-tcmp-row .cutbox{display:grid;gap:6px;min-width:0}
  .kdn-tcmp-row .nums{display:flex;align-items:baseline;gap:6px;flex-wrap:wrap}
  .kdn-tcmp-row .nums b{font-size:17px;font-weight:800;color:var(--kdn-ink);font-variant-numeric:tabular-nums}.kdn-tcmp-row .nums b.me{color:var(--kdn-accent-text)}
  .kdn-tcmp-row .nums span{font-size:12px;color:var(--kdn-muted)}.kdn-tcmp-row .nums small{margin-left:auto;font-size:12px;color:var(--kdn-muted)}
  .kdn-tcmp-row .scale{position:relative;height:18px}
  .kdn-tcmp-row .scale i{position:absolute;display:block}
  .kdn-tcmp-row .scale .ln{top:6px;left:0;right:0;height:6px;border-radius:99px;background:var(--kdn-line)}
  .kdn-tcmp-row .scale .gap{top:6px;height:6px;border-radius:99px}.kdn-tcmp-row .scale .gap.ok{background:#22c55e}.kdn-tcmp-row .scale .gap.bad{background:#ef4444}
  .kdn-tcmp-row .scale .cut{z-index:2;top:0;width:4px;height:18px;margin-left:-2px;border-radius:2px;background:var(--kdn-ink)}
  .kdn-tcmp-row .scale .me{top:1px;width:16px;height:16px;margin-left:-8px;border-radius:99px;background:var(--kdn-accent);border:2.5px solid var(--kdn-surface);box-shadow:0 0 0 1.5px var(--kdn-accent);z-index:1}
  .kdn-tcmp-row .band{display:grid;justify-items:start;gap:3px}.kdn-tcmp-row .band em{font-style:normal;font-size:12.5px;font-weight:800;font-variant-numeric:tabular-nums}.kdn-tcmp-row .band em.ok{color:#15803d}.kdn-tcmp-row .band em.bad{color:#c0262d}
  [data-kd-ui="dark"] .kdn-tcmp-row .band em.ok{color:#6ee7a0}[data-kd-ui="dark"] .kdn-tcmp-row .band em.bad{color:#ff9b8f}
  .kdn-tcmp-row .min{display:grid;justify-items:start;gap:3px;min-width:0}
  .kdn-tcmp-row .min small{max-width:100%;font-size:12.5px;color:var(--kdn-ink-soft);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .kdn-tcmp-row .min small.yr{font-size:11.5px;color:var(--kdn-muted)}.kdn-tcmp-row .min small.yr.is-ref{color:#b45309}
  .kdn-tcmp-row .act{display:flex;align-items:center;gap:6px;justify-content:flex-end}
  .kdn-tcmp-row .act .more{min-height:32px;padding:0 10px;border-radius:9px;border:1px solid var(--kdn-line);background:var(--kdn-surface);font:inherit;font-size:12.5px;font-weight:700;color:var(--kdn-ink-soft);cursor:pointer}
  .kdn-tcmp-row.is-open .act .more{background:var(--kdn-ink);color:var(--kdn-surface);border-color:var(--kdn-ink)}
  .kdn-tcmp-row .detail{display:grid;gap:8px;padding:12px 16px 14px;background:var(--kdn-surface-2);font-size:13px;line-height:1.55;color:var(--kdn-ink-soft)}
  .kdn-tcmp-row .detail p{margin:0}.kdn-tcmp-row .detail b{margin-right:6px;color:var(--kdn-ink)}.kdn-tcmp-row .detail .mock{display:block;margin-top:2px;color:var(--kdn-muted)}
  .kdn-tcmp-row .detail .ev{display:flex;flex-wrap:wrap;gap:6px 18px}
  .kdn-tcmp-empty{display:grid;gap:4px;padding:24px;border-radius:14px;border:1.5px dashed var(--kdn-line);text-align:center;color:var(--kdn-muted)}.kdn-tcmp-empty b{color:var(--kdn-ink)}.kdn-tcmp-empty p{margin:0}
  .kdn-tcmp-foot{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;font-size:12.5px;color:var(--kdn-muted)}
  .kdn-tcmp-foot button{min-height:36px;padding:0 14px;border-radius:10px;font:inherit;font-size:13px;font-weight:700;cursor:pointer}
  @media (max-width:1000px){.kdn-tcmp-row .line{grid-template-columns:minmax(0,1fr) minmax(0,1fr)}.kdn-tcmp-row .act{grid-column:1/-1;justify-content:flex-start}}
  @media (max-width:560px){.kdn-tcmp{padding:14px}.kdn-tcmp-row .line{grid-template-columns:minmax(0,1fr)}}
  /* 관심대학·상담 D안: 목록 + 상세 + 상담 기록(종이 톤으로 분리) */
  .kd-consult-body.is-explorer{grid-template-columns:minmax(0,1fr) 340px}
  .kd-consult-body.is-explorer .favorite-print-section{background:transparent!important;border:0!important;padding:0!important;box-shadow:none!important}
  .kd-fav-explorer{display:grid;grid-template-columns:240px minmax(0,1fr);gap:12px;align-items:start;min-width:0}
  @media screen{.kd-fav-hidden{display:none!important}}
  .kd-fav-list{position:sticky;top:80px;display:flex;flex-direction:column;gap:2px;padding:12px 10px;border-radius:18px;background:var(--kdn-surface);border:1px solid var(--kdn-line);max-height:calc(100vh - 100px);overflow:auto}
  .kd-fav-list .hd{display:flex;align-items:center;justify-content:space-between;padding:0 8px 8px}.kd-fav-list .hd b{font-size:15px;color:var(--kdn-ink)}.kd-fav-list .hd small{font-size:12.5px;color:var(--kdn-muted)}
  .kd-fav-list .chips{display:flex;flex-wrap:wrap;gap:4px;padding:0 6px 8px}
  .kd-fav-list .chips button{padding:4px 10px;border-radius:99px;border:0;background:var(--kdn-surface-2);font:inherit;font-size:12.5px;font-weight:700;color:var(--kdn-ink-soft);cursor:pointer}
  .kd-fav-list .chips button.is-on{background:var(--kdn-ink);color:var(--kdn-surface)}
  .kd-fav-list .it{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:2px 8px;align-items:center;padding:10px 10px;border:0;border-radius:11px;background:transparent;text-align:left;font:inherit;cursor:pointer}
  .kd-fav-list .it:hover{background:var(--kdn-surface-2)}
  .kd-fav-list .it b{font-size:14.5px;color:var(--kdn-ink);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .kd-fav-list .it small{grid-column:1;font-size:12.5px;color:var(--kdn-muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .kd-fav-list .it em{grid-row:1/span 2;grid-column:2;min-width:24px;padding:2px 7px;border-radius:7px;background:var(--kdn-surface-2);font-style:normal;font-size:12px;font-weight:800;text-align:center;color:var(--kdn-ink-soft)}
  .kd-fav-list .it.is-on{background:var(--kdn-accent-soft);box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--kdn-accent) 45%,transparent)}.kd-fav-list .it.is-on em{background:var(--kdn-accent);color:var(--kdn-accent-ink,#fff)}
  .kd-fav-list .add{margin:8px 8px 0;padding-top:10px;border-top:1px dashed var(--kdn-line);font-size:12.5px;color:var(--kdn-muted)}
  .favorite-print-card.is-explorer{min-width:0}
  .favorite-print-card.is-explorer .favorite-print-header{flex-wrap:wrap;row-gap:8px}
  .favorite-print-card.is-explorer .favorite-print-header>*{min-width:0}
  .kd-consult-body.is-explorer>.counseling-print-notes{position:sticky;top:80px;max-height:calc(100vh - 100px);overflow:auto;padding:0!important;background:#fbf7f0!important;border:1px solid #eadfcd!important;border-radius:18px!important}
  .kd-consult-body.is-explorer>.counseling-print-notes>div:first-child{position:sticky;top:0;z-index:2;align-items:center!important;padding:12px 16px;background:#3b3226;border-radius:17px 17px 0 0}
  .kd-consult-body.is-explorer>.counseling-print-notes>div:first-child .section-heading{margin:0!important}
  .kd-consult-body.is-explorer>.counseling-print-notes>div:first-child .section-heading-title{color:#fff!important}
  .kd-consult-body.is-explorer>.counseling-print-notes>div:first-child .section-heading-description{display:none}
  .kd-consult-body.is-explorer>.counseling-print-notes>div:first-child button{background:rgba(255,255,255,.12)!important;border-color:rgba(255,255,255,.25)!important;color:#fff!important}
  .kd-consult-body.is-explorer>.counseling-print-notes>*:not(:first-child){margin-left:12px!important;margin-right:12px!important}
  .kd-consult-body.is-explorer>.counseling-print-notes>*:last-child{margin-bottom:12px!important}
  .kd-consult-body.is-explorer>.counseling-print-notes textarea{min-height:84px}
  [data-kd-ui="dark"] .kd-consult-body.is-explorer>.counseling-print-notes{background:#221d16!important;border-color:#3d3427!important}
  [data-kd-ui="dark"] .kd-consult-body.is-explorer>.counseling-print-notes>div:first-child{background:#3b3226}
  @media (max-width:1240px){.kd-consult-body.is-explorer{grid-template-columns:minmax(0,1fr)}.kd-consult-body.is-explorer>.counseling-print-notes{position:static;max-height:none}}
  @media (max-width:760px){.kd-fav-explorer{grid-template-columns:minmax(0,1fr)}.kd-fav-list{position:static;max-height:none;flex-direction:row;flex-wrap:wrap}.kd-fav-list .it{flex:1 1 150px}.kd-fav-list .hd,.kd-fav-list .chips,.kd-fav-list .add{flex-basis:100%}}
  /* 상담 D안 상세(kdx) */
  .kdx{display:grid;gap:12px;min-width:0;padding:16px 18px;border-radius:18px;background:var(--kdn-surface);border:1px solid var(--kdn-line)}
  .kdx-head{display:flex;align-items:flex-start;gap:10px;flex-wrap:wrap}
  .kdx-head .t{display:grid;gap:3px;flex:1 1 260px;min-width:0}.kdx-head .t b{font-size:19px;font-weight:800;color:var(--kdn-ink);line-height:1.3;word-break:keep-all}.kdx-head .t small{font-size:12.5px;color:var(--kdn-muted)}
  .kdx-head .acts{display:flex;align-items:center;gap:6px;flex-wrap:wrap;justify-content:flex-end}
  .kdx-head .acts>button{min-height:34px;padding:0 12px;border-radius:10px;border:1px solid var(--kdn-line);background:var(--kdn-surface);font:inherit;font-size:13px;font-weight:700;color:var(--kdn-ink-soft);cursor:pointer;white-space:nowrap}
  .kdx-head .acts>button.rm{color:var(--kdn-muted)}
  .kdx-head .acts .kd-favorite-plan-picker{position:relative}
  .kdx-head .acts .kd-favorite-plan-picker>button{min-height:34px;padding:0 13px;border-radius:10px;border:1px solid var(--kdn-accent)!important;background:var(--kdn-accent)!important;color:var(--kdn-accent-ink,#fff)!important;font:inherit;font-size:13px;font-weight:800;cursor:pointer;white-space:nowrap}
  .kdx-depts{display:flex;gap:6px;flex-wrap:wrap}
  .kdx-depts button{padding:6px 12px;border-radius:99px;border:1px solid var(--kdn-line);background:var(--kdn-surface);font:inherit;font-size:13px!important;font-weight:700;color:var(--kdn-ink-soft);cursor:pointer}
  .kdx-depts button small{font-weight:500;color:var(--kdn-muted)}
  .kdx-depts button.is-on{background:var(--kdn-ink);border-color:var(--kdn-ink);color:var(--kdn-surface)}.kdx-depts button.is-on small{color:inherit;opacity:.75}
  .kdx-kpi{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));border:1px solid var(--kdn-line);border-radius:14px;overflow:hidden}
  .kdx-kpi>div{display:grid;gap:2px;padding:10px 14px;border-left:1px solid var(--kdn-line);min-width:0}.kdx-kpi>div:first-child{border-left:0}
  .kdx-kpi small{font-size:12px;font-weight:700;color:var(--kdn-muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .kdx-kpi b{font-size:21px;font-weight:800;color:var(--kdn-ink);font-variant-numeric:tabular-nums;white-space:nowrap}.kdx-kpi b span{font-size:13px;font-weight:600;color:var(--kdn-muted)}.kdx-kpi b.me{color:var(--kdn-accent-text)}
  .kdx-kpi em{font-style:normal;font-size:12px;color:var(--kdn-muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .kdx-tabs{display:flex;align-items:center;gap:2px;flex-wrap:wrap}
  .kdx-tabs button{display:inline-flex;align-items:center;gap:5px;padding:7px 13px;border:0;border-radius:9px;background:var(--kdn-surface-2);font:inherit;font-size:13.5px;font-weight:700;color:var(--kdn-ink-soft);cursor:pointer}
  .kdx-tabs button em{font-style:normal;font-size:11.5px;padding:0 6px;border-radius:99px;background:var(--kdn-line);color:var(--kdn-ink-soft)}
  .kdx-tabs button.is-on{background:var(--kdn-ink);color:var(--kdn-surface)}.kdx-tabs button.is-on em{background:rgba(255,255,255,.2);color:inherit}
  .kdx-tabs .lg{margin-left:auto;display:inline-flex;align-items:center;gap:5px;font-size:12px;color:var(--kdn-muted)}
  .kdx-tabs .lg i.me{width:10px;height:10px;border-radius:99px;background:var(--kdn-accent)}.kdx-tabs .lg i.cut{width:3px;height:12px;border-radius:2px;background:var(--kdn-ink);margin-left:6px}
  .kdx-body{min-width:0;overflow-x:auto}
  .kdx-table{width:100%;border-collapse:collapse;font-size:13.5px;color:var(--kdn-ink)}
  .kdx-table th{padding:8px 8px;text-align:left;font-size:12px;font-weight:700;color:var(--kdn-muted);background:var(--kdn-surface-2);border-bottom:1px solid var(--kdn-line);white-space:nowrap}
  .kdx-table td{padding:10px 8px;border-bottom:1px solid var(--kdn-line);vertical-align:middle;white-space:nowrap}
  .kdx-table .n{text-align:center;font-variant-numeric:tabular-nums}
  .kdx-table .nm{display:inline-block;max-width:180px;overflow:hidden;text-overflow:ellipsis;vertical-align:middle;font-weight:700}
  .kdx-table .df{font-weight:800}.kdx-table .df.ok{color:#15803d}.kdx-table .df.bad{color:#b91c1c}
  [data-kd-ui="dark"] .kdx-table .df.ok{color:#6ee7a0}[data-kd-ui="dark"] .kdx-table .df.bad{color:#ff9b8f}
  .kdx-kind{display:inline-block;margin-right:6px;padding:2px 7px;border-radius:7px;font-size:11.5px;font-weight:800;vertical-align:middle}
  .kdx-kind.sub{background:#ecfeff;color:#0e7490}.kdx-kind.hol{background:#f5f3ff;color:#6d28d9}
  .kdx-table small.kdx-unit,.kdx-table small.kdx-var,.kdx-table small.kdx-warn{display:block;margin-top:3px;font-size:12px;font-weight:600;line-height:1.35;color:var(--kdn-muted,#64748b)}
  .kdx-table small.kdx-warn{color:#b45309}[data-kd-ui="dark"] .kdx-table small.kdx-warn{color:#fbbf24}
  [data-kd-ui="dark"] .kdx-kind.sub{background:rgba(6,182,212,.16);color:#67e8f9}[data-kd-ui="dark"] .kdx-kind.hol{background:rgba(139,92,246,.18);color:#c4b5fd}
  .kdx-scale{position:relative;width:110px;height:20px}.kdx-scale i{position:absolute;display:block}
  .kdx-scale .ln{top:7px;left:0;right:0;height:6px;border-radius:99px;background:var(--kdn-line)}
  .kdx-scale .gap{top:7px;height:6px;border-radius:99px}.kdx-scale .gap.ok{background:#22c55e}.kdx-scale .gap.bad{background:#ef4444}
  .kdx-scale .cut{z-index:2;top:1px;width:4px;height:18px;margin-left:-2px;border-radius:2px;background:var(--kdn-ink)}
  .kdx-scale .me{z-index:1;top:2px;width:16px;height:16px;margin-left:-8px;border-radius:99px;background:var(--kdn-accent);border:2.5px solid var(--kdn-surface);box-shadow:0 0 0 1.5px var(--kdn-accent)}
  .kdx-band{display:inline-block;padding:3px 10px;border-radius:99px;border:1px solid;font-size:12px;font-weight:800}
  .kdx-min{display:inline-block;padding:3px 9px;border-radius:99px;font-size:12px;font-weight:800;white-space:nowrap}
  .kdx-min.ok{background:#dcfce7;color:#166534}.kdx-min.bad{background:#fee2e2;color:#991b1b}.kdx-min.warn{background:#fef3c7;color:#92400e}.kdx-min.none{background:var(--kdn-surface-2);color:var(--kdn-muted)}
  [data-kd-ui="dark"] .kdx-min.ok{background:rgba(34,197,94,.16);color:#86efac}[data-kd-ui="dark"] .kdx-min.bad{background:rgba(239,68,68,.18);color:#fca5a5}[data-kd-ui="dark"] .kdx-min.warn{background:rgba(245,158,11,.18);color:#fcd34d}
  .kdx-res{display:inline-block;padding:2px 9px;border-radius:99px;font-size:12px;font-weight:800}.kdx-res.ok{background:#dbeafe;color:#1e40af}.kdx-res.bad{background:#fee2e2;color:#991b1b}
  [data-kd-ui="dark"] .kdx-res.ok{background:rgba(59,130,246,.18);color:#93c5fd}[data-kd-ui="dark"] .kdx-res.bad{background:rgba(239,68,68,.18);color:#fca5a5}
  .kdx-list{list-style:none;margin:0;padding:0;display:grid;gap:6px}
  .kdx-list li{display:grid;grid-template-columns:auto minmax(0,1fr) auto auto auto;gap:4px 10px;align-items:center;padding:10px 12px;border-radius:12px;border:1px solid var(--kdn-line)}
  .kdx-list li .nm{font-size:14px;font-weight:700;color:var(--kdn-ink);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .kdx-list li .rule{font-size:13.5px;font-weight:800;color:var(--kdn-ink)}.kdx-list li .mine{font-size:12.5px;color:var(--kdn-muted)}.kdx-list li .mine b{color:var(--kdn-accent-text)}
  .kdx-list li small{grid-column:2/-1;font-size:12px;color:var(--kdn-muted);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .kdx-courses{display:grid;gap:10px}.kdx-courses>p{margin:0;font-size:13px;color:var(--kdn-muted)}.kdx-courses>p b{color:var(--kdn-ink);font-size:15px}
  .kdx-courses .grp{display:grid;gap:5px}.kdx-courses .grp small{font-size:12px;font-weight:700;color:var(--kdn-muted)}
  .kdx-courses .grp div{display:flex;flex-wrap:wrap;gap:5px}
  .kdx-courses .grp span{padding:4px 10px;border-radius:8px;font-size:12.5px;font-weight:600;background:var(--kdn-surface-2);color:var(--kdn-muted);border:1px solid var(--kdn-line)}
  .kdx-courses .grp span.on{background:#ecfdf5;color:#047857;border-color:#bbf7d0}
  [data-kd-ui="dark"] .kdx-courses .grp span.on{background:rgba(16,185,129,.16);color:#6ee7b7;border-color:rgba(16,185,129,.35)}
  .kdx-empty,.kdx-more{margin:0;padding:14px;border-radius:12px;background:var(--kdn-surface-2);font-size:13px;color:var(--kdn-muted)}.kdx-more{padding:8px 0 0;background:none;font-size:12px}
  .kdx-verdict{margin:0;padding:11px 14px;border-radius:12px;background:#fff7ed;border:1px solid #fed7aa;font-size:13.5px;line-height:1.55;color:#7c2d12}
  [data-kd-ui="dark"] .kdx-verdict{background:rgba(249,115,22,.1);border-color:rgba(249,115,22,.3);color:#fdba74}
  @media (max-width:760px){.kdx{padding:14px}.kdx-kpi{grid-template-columns:repeat(2,minmax(0,1fr))}.kdx-kpi>div:nth-child(3){border-left:0}.kdx-kpi>div:nth-child(n+3){border-top:1px solid var(--kdn-line)}.kdx-list li{grid-template-columns:auto minmax(0,1fr) auto}.kdx-list li .mine{grid-column:2}}
  /* 모의고사 분석(새 UI): 인라인 스타일을 덮어 반별 성적과 같은 톤으로 */
  .kdn-mock{display:grid;gap:14px}
  .kdn-mock>*{margin:0!important}
  .kdn-mock-hero{padding:20px 24px!important;border:0!important;border-radius:20px!important;background:radial-gradient(420px 160px at 100% 0%,rgba(226,83,26,.32),transparent),linear-gradient(160deg,#17181d,#2a221c)!important;box-shadow:none!important}
  .kdn-mock-hero>div:first-child>div:first-child{font-size:21px!important;font-weight:800!important;color:#fff!important}
  .kdn-mock-hero>div:first-child>div:last-child{font-size:13.5px!important;color:#cfccc5!important}
  .kdn-mock-months{background:transparent!important;border:0!important;padding:0!important;gap:6px!important}
  .kdn-mock-months button{min-height:36px!important;padding:0 14px!important;border-radius:10px!important;border:1px solid rgba(255,255,255,.2)!important;background:rgba(255,255,255,.08)!important;color:#e5e1d8!important;font-size:13.5px!important;font-weight:700!important;box-shadow:none!important}
  .kdn-mock-months button[aria-pressed="true"]{background:#fff!important;color:#1f2430!important;border-color:#fff!important}
  .kdn-mock-tabs{padding:4px!important;border-radius:14px!important;background:var(--kdn-surface-2)!important;border:1px solid var(--kdn-line)!important;gap:4px!important;box-shadow:none!important}
  .kdn-mock-tabs button{border:0!important;border-radius:11px!important;padding:10px 14px!important;background:transparent!important;box-shadow:none!important}
  .kdn-mock-tabs button b{font-size:14px!important;color:var(--kdn-ink-soft)!important}.kdn-mock-tabs button small,.kdn-mock-tabs button span{font-size:12px!important;color:var(--kdn-muted)!important}
  .kdn-mock-tabs button[aria-pressed="true"]{background:var(--kdn-surface)!important;box-shadow:0 1px 4px rgba(15,23,42,.08)!important}
  .kdn-mock-tabs button[aria-pressed="true"] b{color:var(--kdn-ink)!important}
  .kdn-mock-filter{padding:10px 14px!important;border-radius:14px!important;border:1px solid var(--kdn-line)!important;border-left:1px solid var(--kdn-line)!important;background:var(--kdn-surface)!important;box-shadow:none!important}
  .kdn-mock-filter select{min-height:36px!important;border-radius:10px!important;font-size:13.5px!important}
  .kdn-mock-filter div[style]{font-size:12.5px!important}
  .kdn-mock-filter span[style]{font-size:12.5px!important;padding:5px 11px!important}
  .kdn-mock-kpis{gap:10px!important;margin:0!important}
  .kdn-mock-kpi{padding:14px 16px!important;border-radius:14px!important;background:var(--kdn-surface)!important;border:1px solid var(--kdn-line)!important;border-top:1px solid var(--kdn-line)!important;box-shadow:none!important}
  .kdn-mock-kpi>span{background:var(--kdn-surface-2)!important}
  .kdn-mock-kpi b,.kdn-mock-kpi div>div:first-child{font-size:24px!important;font-weight:800!important;color:var(--kdn-ink)!important}
  .kdn-mock-kpi small,.kdn-mock-kpi div>div:last-child{font-size:12.5px!important;color:var(--kdn-muted)!important}
  .kdn-mock-card{padding:16px 18px!important;border-radius:18px!important;border:1px solid var(--kdn-line)!important;border-top:1px solid var(--kdn-line)!important;background:var(--kdn-surface)!important;box-shadow:none!important}
  .kdn-mock-card.is-cut{padding:0!important}.kdn-mock-card.is-cut>button{background:var(--kdn-surface-2)!important;padding:14px 18px!important}
  .kdn-mock-card>div:first-child>div>div:first-child,.kdn-mock-card>div:first-child>div:first-child>div:first-child{font-size:16px!important;font-weight:800!important;color:var(--kdn-ink)!important}
  .kdn-mock-card>div:first-child>div>div:last-child{font-size:12.5px!important;color:var(--kdn-muted)!important}
  .kdn-mock-table{border-collapse:separate!important;border-spacing:0!important;border:1px solid var(--kdn-line)!important;border-radius:12px!important;overflow:hidden}
  .kdn-mock-table th{position:sticky;top:0;z-index:1;padding:10px 8px!important;background:var(--kdn-surface-2)!important;color:var(--kdn-ink-soft)!important;font-size:12.5px!important;font-weight:700!important;border:0!important;border-bottom:1px solid var(--kdn-line)!important}
  .kdn-mock-table td{padding:9px 8px!important;font-size:14px!important;color:var(--kdn-ink-soft)!important;border:0!important;border-bottom:1px solid var(--kdn-line)!important;background:var(--kdn-surface)!important}
  .kdn-mock-table tbody tr:nth-child(even) td{background:var(--kdn-surface-2)!important}
  .kdn-mock-table tbody tr:hover td{background:var(--kdn-accent-soft)!important}
  .kdn-mock-table td b,.kdn-mock-table td strong{color:var(--kdn-ink)!important}
  .kdn-mock-rank{display:inline-grid!important;place-items:center;min-width:32px!important;height:26px!important;padding:0 6px!important;border-radius:8px!important;background:var(--kdn-surface-2)!important;color:var(--kdn-ink-soft)!important;box-shadow:none!important;font-weight:800}
  .kdn-mock-rank.is-top{background:#fff0e6!important;color:#c2410c!important;box-shadow:inset 0 0 0 1.5px #f6b48f!important}
  [data-kd-ui="dark"] .kdn-mock-rank.is-top{background:rgba(249,115,22,.16)!important;color:#fdba74!important;box-shadow:inset 0 0 0 1.5px rgba(249,115,22,.4)!important}
  .kdn-mock-g{font-size:11.5px!important;padding:1px 8px!important}
  .kdn-mock-table .kdn-mock-rank{background:var(--kdn-surface)!important;border:1px solid var(--kdn-line)}
  .kdn-mock-table tbody tr.kdn-mock-top td{background:#fffbeb!important}
  [data-kd-ui="dark"] .kdn-mock-table tbody tr.kdn-mock-top td{background:rgba(245,158,11,.08)!important}
  .kdn-mock-table tr.kdn-mock-top .kdn-mock-rank{border-color:transparent}
  .kdn-mock-table th{background:#fff3ea!important;color:#9a3412!important;border-bottom:2px solid #fdba74!important}
  [data-kd-ui="dark"] .kdn-mock-table th{background:rgba(249,115,22,.14)!important;color:#fdba74!important;border-bottom-color:rgba(249,115,22,.45)!important}
  .kdn-mock-table td.is-name{color:var(--kdn-ink)!important;font-weight:800!important}
  .kdn-mock-table td.is-total{color:var(--kdn-accent-text)!important;font-weight:800!important;font-size:15px!important}
  .kdn-mock-table td.is-absent{color:#b91c1c!important;font-weight:800!important}
  .kdn-mock-table tr.kdn-mock-top td{background:#fffbeb!important}
  [data-kd-ui="dark"] .kdn-mock-table tr.kdn-mock-top td{background:rgba(245,158,11,.08)!important}
  .kdn-mock-table tr.kdn-mock-top .kdn-mock-rank{background:#f59e0b!important;color:#fff!important;box-shadow:none!important}
  .kdn-mock-table tr.kdn-mock-top.r2 .kdn-mock-rank{background:#94a3b8!important}.kdn-mock-table tr.kdn-mock-top.r3 .kdn-mock-rank{background:#c2773a!important}
  .kdn-mock-table td.kdn-mock-heat{background-image:linear-gradient(rgba(34,197,94,calc(var(--t,0) * .22)),rgba(34,197,94,calc(var(--t,0) * .22)))!important}
  .kdn-mock-table td.kdn-mock-heat.is-max{color:#15803d!important;font-weight:800!important}
  .kdn-mock-table td.kdn-mock-heat.is-min{color:#b91c1c!important;font-weight:800!important}
  [data-kd-ui="dark"] .kdn-mock-table td.kdn-mock-heat.is-max{color:#86efac!important}[data-kd-ui="dark"] .kdn-mock-table td.kdn-mock-heat.is-min{color:#fca5a5!important}
  .kdn-mock-table td:first-child{font-weight:800}
  .kdn-mock-kpi b,.kdn-mock-kpi div>div:first-child{color:var(--kdn-accent-text)!important}
  .kdn-mock-kpis>.kdn-mock-kpi:nth-child(2) b,.kdn-mock-kpis>.kdn-mock-kpi:nth-child(2) div>div:first-child{color:#1d4ed8!important}
  .kdn-mock-kpis>.kdn-mock-kpi:nth-child(3) b,.kdn-mock-kpis>.kdn-mock-kpi:nth-child(3) div>div:first-child{color:#15803d!important}
  .kdn-mock-kpis>.kdn-mock-kpi:nth-child(4) b,.kdn-mock-kpis>.kdn-mock-kpi:nth-child(4) div>div:first-child{color:#6d28d9!important}
  [data-kd-ui="dark"] .kdn-mock-kpis>.kdn-mock-kpi:nth-child(2) b,[data-kd-ui="dark"] .kdn-mock-kpis>.kdn-mock-kpi:nth-child(2) div>div:first-child{color:#93c5fd!important}
  [data-kd-ui="dark"] .kdn-mock-kpis>.kdn-mock-kpi:nth-child(3) b,[data-kd-ui="dark"] .kdn-mock-kpis>.kdn-mock-kpi:nth-child(3) div>div:first-child{color:#86efac!important}
  [data-kd-ui="dark"] .kdn-mock-kpis>.kdn-mock-kpi:nth-child(4) b,[data-kd-ui="dark"] .kdn-mock-kpis>.kdn-mock-kpi:nth-child(4) div>div:first-child{color:#c4b5fd!important}
  .kdn-mock-tabs button[aria-pressed="true"]{background:var(--kdn-ink)!important;box-shadow:0 4px 12px rgba(15,23,42,.18)!important}
  .kdn-mock-tabs button[aria-pressed="true"] b,.kdn-mock-tabs button[aria-pressed="true"] small,.kdn-mock-tabs button[aria-pressed="true"] span,.kdn-mock-tabs button[aria-pressed="true"] div{color:var(--kdn-surface)!important}
  [data-kd-ui="dark"] .kdn-mock-tabs button[aria-pressed="true"]{background:var(--kdn-accent)!important}[data-kd-ui="dark"] .kdn-mock-tabs button[aria-pressed="true"] *{color:#fff!important}
  .kdn-mock-tabs button:not([aria-pressed="true"]):hover{background:var(--kdn-surface)!important}
  .kdn-mock-table{table-layout:fixed!important;width:100%}
  .kdn-mock-table col{width:auto!important}
  .kdn-mock-table th,.kdn-mock-table td{white-space:nowrap;text-align:center!important}
  .kdn-mock-kpi{position:relative;overflow:hidden}
  .kdn-mock-kpi::before{content:"";position:absolute;left:0;top:0;bottom:0;width:4px;background:var(--kdn-accent)}
  .kdn-mock-kpis>.kdn-mock-kpi:nth-child(2)::before{background:#2563eb}.kdn-mock-kpis>.kdn-mock-kpi:nth-child(3)::before{background:#16a34a}.kdn-mock-kpis>.kdn-mock-kpi:nth-child(4)::before{background:#7c3aed}
  .kdn-mock-kpi>span{color:var(--kdn-accent-text)!important}
  .kdn-mock-gdist{gap:8px!important;align-items:end}
  .kdn-mock-gdist .gcell{position:relative;display:flex;flex-direction:column;justify-content:flex-end;min-height:120px;padding:8px 5px!important;border-radius:12px!important;border:1px solid var(--kdn-line)!important;background:linear-gradient(to top,var(--bar,#cbd5e1) var(--h),var(--kdn-surface-2) var(--h))!important;color:var(--kdn-ink)!important}
  .kdn-mock-gdist .gcell.g1{--bar:#86efac}.kdn-mock-gdist .gcell.g2{--bar:#93c5fd}
  [data-kd-ui="dark"] .kdn-mock-gdist .gcell{--bar:rgba(148,163,184,.35)}[data-kd-ui="dark"] .kdn-mock-gdist .gcell.g1{--bar:rgba(34,197,94,.45)}[data-kd-ui="dark"] .kdn-mock-gdist .gcell.g2{--bar:rgba(59,130,246,.45)}
  .kdn-mock-gdist .gcell b{font-size:12.5px!important}.kdn-mock-gdist .gcell strong{font-size:20px!important}.kdn-mock-gdist .gcell small{font-size:11px!important}
  .kdn-mock-bar{grid-template-columns:44px minmax(0,1fr) 54px!important;font-size:13.5px!important;color:var(--kdn-ink)}
  .kdn-mock-bar>div>div:first-child{height:12px!important;background:var(--kdn-surface-2)!important}
  .kdn-mock-bar>div>div:first-child>div{background:linear-gradient(90deg,#e2531a,#f6b26b)!important}
  .kdn-mock-bar span{font-size:12px!important}
  .kdn-mock .kdn-mock-card div[style*="maxHeight"]{border-radius:12px}
  /* 새 UI: 위 학생 요약 카드와 겹치는 학생 배너는 화면 제목 + 버튼만 남긴 얇은 줄로(인쇄는 그대로) */
  @media screen{
    .student-identity-banner{padding:12px 18px!important;border-radius:16px!important;min-height:0!important}
    .student-identity-banner .student-identity-title-row,.student-identity-banner .student-identity-subtitle,.student-identity-banner .student-identity-badges{display:none!important}
    .student-identity-banner .student-identity-eyebrow{margin:0!important;font-size:16px!important;font-weight:800!important;letter-spacing:0!important;color:#fff!important;opacity:1!important;text-transform:none!important}
    .student-identity-banner .student-identity-top{align-items:center!important}
  }
  /* 대학별 지원 가능성 진단: 왼쪽 대학 목록 + 오른쪽 선택 대학 상세(상담 D안과 같은 구조) */
  .kdn-minb-ex{display:grid;grid-template-columns:260px minmax(0,1fr);gap:14px;align-items:start}
  .kdn-minb-empty{padding:24px;border-radius:14px;border:1.5px dashed var(--kdn-line);text-align:center;color:var(--kdn-muted)}
  .kdn-minb-list{position:sticky;top:var(--cg-sticky-top,80px);display:flex;flex-direction:column;gap:2px;max-height:calc(100vh - 120px);overflow:auto;padding:10px 8px;border-radius:16px;background:var(--kdn-surface);border:1px solid var(--kdn-line)}
  .kdn-minb-list .hd{display:flex;align-items:baseline;justify-content:space-between;padding:2px 8px 8px}.kdn-minb-list .hd b{font-size:15px;color:var(--kdn-ink)}.kdn-minb-list .hd small{font-size:12px;color:var(--kdn-muted)}
  .kdn-minb-list .it{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:2px 8px;align-items:center;padding:9px 10px;border:0;border-radius:11px;background:transparent;text-align:left;font:inherit;cursor:pointer}
  .kdn-minb-list .it:hover{background:var(--kdn-surface-2)}
  .kdn-minb-list .it b{font-size:14px;color:var(--kdn-ink);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .kdn-minb-list .it small{grid-column:1;font-size:12px;color:var(--kdn-muted)}
  .kdn-minb-list .it .st{grid-row:1/span 2;grid-column:2;display:grid;justify-items:end;gap:3px}
  .kdn-minb-list .it em{font-style:normal;font-size:11.5px;font-weight:800;padding:1px 7px;border-radius:7px;white-space:nowrap}
  .kdn-minb-list .it em.ok{background:var(--kdn-surface-2);color:var(--kdn-ink-soft)}.kdn-minb-list .it em.ok.all{background:#dcfce7;color:#166534}.kdn-minb-list .it em.bad{background:#fee2e2;color:#991b1b}
  [data-kd-ui="dark"] .kdn-minb-list .it em.ok.all{background:rgba(34,197,94,.16);color:#86efac}[data-kd-ui="dark"] .kdn-minb-list .it em.bad{background:rgba(239,68,68,.18);color:#fca5a5}
  .kdn-minb-list .it .mt{grid-column:1/-1;display:block;height:4px;border-radius:99px;background:var(--kdn-line);overflow:hidden;margin-top:3px}.kdn-minb-list .it .mt i{display:block;height:100%;background:#16a34a}
  .kdn-minb-list .it.is-on{background:var(--kdn-accent-soft);box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--kdn-accent) 45%,transparent)}
  .kdn-minb-detail{min-width:0}
  .kdn-minb-dsum{display:flex;flex-wrap:wrap;gap:8px;padding:12px 18px;border-bottom:1px solid var(--kdn-line)}
  .kdn-minb-dsum span{display:grid;gap:1px;min-width:92px;padding:8px 12px;border-radius:11px;background:var(--kdn-surface-2)}
  .kdn-minb-dsum small{font-size:11.5px;font-weight:700;color:var(--kdn-muted)}.kdn-minb-dsum b{font-size:19px;font-weight:800;color:var(--kdn-ink);font-variant-numeric:tabular-nums}
  .kdn-minb-dsum .ok b{color:#15803d}.kdn-minb-dsum .no b{color:#b91c1c}.kdn-minb-dsum .rv b{color:#a16207}.kdn-minb-dsum .cs b{color:var(--kdn-accent-text)}
  [data-kd-ui="dark"] .kdn-minb-dsum .ok b{color:#86efac}[data-kd-ui="dark"] .kdn-minb-dsum .no b{color:#fca5a5}[data-kd-ui="dark"] .kdn-minb-dsum .rv b{color:#fcd34d}
  .kdn-minb-detail .kdn-minb-uni>header{padding:14px 18px}
  .kdn-minb-detail .kdn-minb-uni>header>b{font-size:19px}
  .kdn-minb-detail .kdn-minb-row .line{grid-template-columns:32px minmax(0,1.2fr) minmax(170px,1fr) 70px 150px!important;gap:14px!important;padding:12px 18px!important}
  .kdn-minb-detail .kdn-minb-row .dep b{font-size:15.5px}
  .kdn-minb-detail .kdn-minb-row .rule>b{font-size:16px}
  .kdn-minb-detail .kdn-minb-row .mine b{font-size:22px}
  .kdn-minb-detail .kdn-minb-row .line>.st{grid-template-columns:auto auto;align-items:center;justify-content:end;column-gap:8px}
  .kdn-minb-detail .kdn-minb-row .line>.st .act{grid-column:1/-1}
  @media (max-width:900px){.kdn-minb-ex{grid-template-columns:minmax(0,1fr)}.kdn-minb-list{position:static;max-height:280px}}
  @media (max-width:760px){.kdn-minb-detail .kdn-minb-row .line{grid-template-columns:26px minmax(0,1fr) auto!important;padding:10px 12px!important}}
  /* 대학 탐색 · 추가 대학 자료(새 UI 카드) */
  .kdn-xdocs{display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:10px}
  .kdn-xdoc{display:grid;gap:10px;padding:14px 16px;border-radius:14px;background:var(--kdn-surface);border:1px solid var(--kdn-line)}
  .kdn-xdoc header{display:grid;gap:3px}.kdn-xdoc header b{font-size:16px;color:var(--kdn-ink)}.kdn-xdoc header .rg{font-size:12.5px;color:var(--kdn-muted)}
  .kdn-xdoc .docs{display:grid;gap:5px}.kdn-xdoc .docs small{font-size:11.5px;font-weight:700;color:var(--kdn-muted)}.kdn-xdoc .docs>div{display:flex;flex-wrap:wrap;gap:6px}
  .kdn-xdoc footer{padding-top:10px;border-top:1px solid var(--kdn-line);font-size:12.5px;color:var(--kdn-muted)}
  .kdn-xdoc footer button{border:0;background:transparent;padding:0;font:inherit;font-size:13px;font-weight:700;color:var(--kdn-accent-text);cursor:pointer}
  /* 표 정렬 통일(새 UI): 모든 표의 머리글·칸을 가운데로. 긴 문장을 쓰는 교사용 기록 표(gdt-table)만 제외 */
  table:not(.gdt-table) th,table:not(.gdt-table) td{text-align:center!important;vertical-align:middle}
  table:not(.gdt-table) td>.kdx-scale,table:not(.gdt-table) td>.kdn-pv-scale{margin-left:auto!important;margin-right:auto!important}
  table:not(.gdt-table) td .cg-name{justify-items:center;text-align:center;margin:0 auto}
  table:not(.gdt-table) td .kdn-conn-school{justify-content:center;margin:0 auto}
  table:not(.gdt-table) td .cg-chg,table:not(.gdt-table) td .cg-ids{justify-content:center}
  /* 시안 2 표 가독성: 같은 폭 숫자, 세 줄마다 옅은 띠(가로 읽기), 줄 간격 설정 */
  table:not(.student-timetable-table) td{font-variant-numeric:tabular-nums}
  /* :where로 우선순위 0 — 색칠된 칸(히트맵·강조)은 언제나 그 색이 이깁니다 */
  :where(table:not(.student-timetable-table):not(.gdt-table) tbody>tr:nth-child(6n+4)>td,table:not(.student-timetable-table):not(.gdt-table) tbody>tr:nth-child(6n+5)>td,table:not(.student-timetable-table):not(.gdt-table) tbody>tr:nth-child(6n)>td){background-color:color-mix(in srgb,var(--kdn-ink) 2.6%,transparent)}
  :root[data-kd-density="compact"] table:not(.student-timetable-table) td{padding-top:5px!important;padding-bottom:5px!important;line-height:1.35}
  :root[data-kd-density="compact"] table:not(.student-timetable-table) th{padding-top:6px!important;padding-bottom:6px!important}
  /* 시안 4 글자 크기: 화면 전체를 비율로 키움(인쇄물·팝업 인쇄 문서는 그대로) */
  :root[data-kd-font="large"] #root{zoom:1.08}
  :root[data-kd-font="xlarge"] #root{zoom:1.16}
  @media print{:root[data-kd-font] #root{zoom:1!important}}
  /* 시안 4 대비 높이기: 회색 설명 글자와 선을 한 단계 진하게 */
  :root[data-kd-contrast="high"]{--kdn-muted:var(--kdn-ink-soft);--kdn-line:color-mix(in srgb,var(--kdn-ink) 26%,var(--kdn-surface))}
  :root[data-kd-contrast="high"] small,:root[data-kd-contrast="high"] .kdn-sc-desc{color:var(--kdn-ink-soft)}
  /* 빈 화면 안내 */
  .kdn-empty-box{display:grid;justify-items:center;gap:8px;padding:34px 20px;border:1px dashed var(--kdn-control-line,#cfd5df);border-radius:18px;background:var(--kdn-surface);text-align:center}
  .kdn-empty-box .ic{display:grid;place-items:center;width:52px;height:52px;border-radius:16px;background:var(--kdn-accent-soft);color:var(--kdn-accent-text)}
  .kdn-empty-box b{font-size:17px;font-weight:850;color:var(--kdn-ink)}
  .kdn-empty-box p{margin:0;max-width:560px;font-size:14.5px;line-height:1.6;color:var(--kdn-muted)}
  .kdn-empty-box button{margin-top:4px;min-height:42px;padding:0 18px;border-radius:11px;border:0;background:var(--kdn-accent);color:var(--kdn-accent-ink,#fff);font:inherit;font-size:14.5px;font-weight:800;cursor:pointer}
  /* 경로 표시 */
  .kdn-trail{display:flex;align-items:center;gap:12px;max-width:1280px;margin:0 auto;padding:12px 24px 0;box-sizing:border-box}
  .kdn-trail ol{display:flex;flex-wrap:wrap;align-items:center;gap:2px 6px;margin:0;padding:0;list-style:none;min-width:0}
  .kdn-trail li{display:inline-flex;align-items:center;gap:6px;color:var(--kdn-muted);font-size:13.5px;font-weight:700}
  .kdn-trail li button{min-height:30px;padding:0 6px;border:0;border-radius:8px;background:transparent;color:var(--kdn-muted);font:inherit;cursor:pointer}
  .kdn-trail li button:hover{background:var(--kdn-surface-2);color:var(--kdn-ink)}
  .kdn-trail li span[aria-current]{padding:0 2px;color:var(--kdn-ink);font-weight:850}
  @media (max-width:760px){.kdn-trail{padding:10px 14px 0}.kdn-trail li{font-size:12.5px}}
  /* 넓은 화면 좌우 패널: SideRails가 남는 폭(글자 크기 배율 반영)을 재서 :root[data-kd-rails="on"]을 답니다.
     켜지면 가운데 내용을 좌우 296px씩 비켜 놓아 패널과 절대 겹치지 않고, 위쪽 메뉴는 화면 끝까지 그대로 둡니다. */
  .kdn-rail{display:none}
  :root[data-kd-rails="on"] .kdn-app{padding-left:296px!important;padding-right:296px!important}
  :root[data-kd-rails="on"] .kdn-app>.kdn-top-nav{margin-left:-296px;margin-right:-296px}
  :root[data-kd-rails="on"] .kdn-rail{position:fixed;top:var(--kdn-rail-top,92px);z-index:30;display:flex;flex-direction:column;gap:12px;width:260px;max-height:calc(100vh - var(--kdn-rail-top,92px) - 24px);overflow:auto;padding-bottom:12px;box-sizing:border-box}
  :root[data-kd-rails="on"] .kdn-rail.is-left{left:20px}
  :root[data-kd-rails="on"] .kdn-rail.is-right{right:20px}
  :root[data-kd-rails="on"] .kdp-dock{display:none!important}
  /* 패널이 켜지면: 위쪽 '최근 본 학생' 줄은 왼쪽 패널과 겹치므로 숨기고, 학생 작업 줄은 바탕과 섞여 떠 보이지 않게 */
  :root[data-kd-rails="on"] .kdn-work-bar{background:color-mix(in srgb,var(--kdn-bg) 45%,transparent)!important;border-bottom-color:transparent!important;-webkit-backdrop-filter:blur(16px) saturate(1.2);backdrop-filter:blur(16px) saturate(1.2)}
  @media print{.kdn-rail{display:none!important}:root[data-kd-rails="on"] .kdn-app{padding-left:0!important;padding-right:0!important}}
  .kdn-rail-card{display:grid;gap:10px;padding:16px;border-radius:18px;border:1px solid var(--kdn-line);background:var(--kdn-surface)}
  .kdn-rail-card .hd{display:flex;align-items:center;gap:6px;font-size:14.5px;font-weight:850;color:var(--kdn-ink)}
  .kdn-rail-card .hd.sub{margin-top:4px;font-size:13px;color:var(--kdn-muted)}
  .kdn-rail-card .hd-row{display:flex;align-items:center;justify-content:space-between;gap:8px}
  .kdn-rail-card .hd-row em{font-style:normal;padding:2px 9px;border-radius:99px;background:var(--kdn-accent);color:var(--kdn-accent-ink,#fff);font-size:12px;font-weight:800}.kdn-rail-card .hd-row em.ok{background:color-mix(in srgb,#16a34a 15%,transparent);color:#15803d}
  .kdn-rail-card{min-width:0;box-sizing:border-box}.kdn-rail-card .tip{display:block;word-break:keep-all;font-size:12.5px;line-height:1.5;color:var(--kdn-muted)}
  .kdn-rail-card .none{display:flex;align-items:center;gap:5px;font-size:12.5px;line-height:1.5;color:var(--kdn-muted)}
  .kdn-rail-find{display:flex;align-items:center;gap:8px;min-height:44px;padding:0 10px;border-radius:12px;border:1.5px solid var(--kdn-control-line,var(--kdn-line));background:var(--kdn-surface-2);color:var(--kdn-muted)}
  .kdn-rail-find:focus-within{border-color:var(--kdn-accent)}
  .kdn-rail-find input{flex:1;min-width:0!important;width:0;border:0;outline:0;background:transparent;color:var(--kdn-ink);font:inherit;font-size:14px;font-weight:700}
  .kdn-rail-find kbd,.kdn-nav-find kbd{padding:1px 6px;border-radius:6px;border:1px solid var(--kdn-line);font:inherit;font-size:11px;font-weight:800;color:var(--kdn-muted);white-space:nowrap}
  .kdn-rail-up{display:grid;gap:6px}
  .kdn-rail-up span{display:flex;align-items:center;gap:8px;min-width:0;font-size:13.5px}
  .kdn-rail-up em{flex:none;padding:1px 8px;border-radius:99px;background:color-mix(in srgb,#2563eb 13%,transparent);color:#1d4ed8;font-style:normal;font-size:12px;font-weight:800}
  .kdn-rail-up em.day{background:var(--kdn-surface-2);color:var(--kdn-ink-soft)}
  :root[data-kd-ui="dark"] .kdn-rail-up em{color:#93c5fd}:root[data-kd-ui="dark"] .kdn-rail-up em.day{color:var(--kdn-ink-soft)}
  .kdn-rail-up b{font-weight:700;color:var(--kdn-ink);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .kdn-rail-card .go{justify-self:end;display:inline-flex;align-items:center;gap:3px;border:0;background:none;color:var(--kdn-accent-text);font:inherit;font-size:13px;font-weight:800;cursor:pointer}
  /* 위쪽 찾기 칸 */
  .kdn-nav-find{display:inline-flex;align-items:center;gap:8px;min-width:230px;min-height:40px;padding:0 10px 0 12px;border-radius:12px;border:1.5px solid var(--kdn-control-line,var(--kdn-line));background:var(--kdn-surface);color:var(--kdn-muted);font:inherit;font-size:14px;font-weight:700;cursor:text}
  .kdn-nav-find span{flex:1;text-align:left}
  @media (min-width:1025px){.kdn-nav-inner{flex-wrap:nowrap!important}.kdn-nav-tabs{flex-wrap:nowrap!important;min-width:0}.kdn-nav-actions{flex-wrap:nowrap!important;flex:none}}
  @media (max-width:1024px) and (min-width:761px){.kdn-nav-inner{flex-wrap:wrap!important;row-gap:0!important;padding-top:8px!important}.kdn-nav-tabs{order:3;flex:1 1 100%!important;flex-wrap:nowrap!important;overflow-x:auto;scrollbar-width:none}.kdn-nav-tabs>button{white-space:nowrap;flex:none;padding-top:12px!important;padding-bottom:10px!important}}
  @media (max-width:1500px) and (min-width:761px){.kdn-nav-actions .kdn-mode-long,.kdn-nav-actions .kdn-nav-label{display:none}.kdn-nav-find{min-width:0!important}.kdn-nav-find kbd{display:none}}
  @media (max-width:1180px) and (min-width:761px){.kdn-nav-find span{display:none}.kdn-nav-tabs>button{padding-left:8px!important;padding-right:8px!important;font-size:14px!important}}
  .kdn-nav-find:hover{border-color:var(--kdn-accent)}
  @media (max-width:760px){.kdn-nav-find{min-width:0}.kdn-nav-find span,.kdn-nav-find kbd{display:none}}
  /* 휴대폰 아래 탭: 진한 떠 있는 탭(지금 화면은 흰 글씨 + 주황 점) */
  .kdn-tabbar{display:none}
  .kdn-more-overlay{display:none}
  @media (max-width:760px){
    .kdn-tabbar{position:fixed;left:12px;right:12px;bottom:calc(12px + env(safe-area-inset-bottom));z-index:125;display:grid;grid-auto-flow:column;grid-auto-columns:1fr;align-items:center;height:66px;padding:0 6px;border-radius:24px;background:rgba(23,24,29,.94);-webkit-backdrop-filter:blur(14px);backdrop-filter:blur(14px);box-shadow:0 12px 30px rgba(20,24,33,.28)}
    .kdn-tabbar button{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px;min-height:56px;border:0;border-radius:16px;background:transparent;color:#9a9ea8;font:inherit;font-size:11px;font-weight:600;cursor:pointer}
    .kdn-tabbar button i{width:4px;height:4px;border-radius:99px;background:transparent}
    .kdn-tabbar button.is-on{color:#ffffff;font-weight:800}
    .kdn-tabbar button.is-on i{background:#ff7a3d}
    .kdn-app{padding-bottom:calc(92px + env(safe-area-inset-bottom))}
    .kdn-fab{bottom:calc(92px + env(safe-area-inset-bottom))!important}
    .kdp-dock{left:12px!important;right:12px!important;width:auto!important;bottom:calc(92px + env(safe-area-inset-bottom))!important}
    /* 더보기 창 */
    .kdn-more-overlay{position:fixed;inset:0;z-index:140;display:flex;align-items:flex-end;background:rgba(12,13,17,.42)}
    .kdn-more{width:100%;max-height:86vh;overflow:auto;box-sizing:border-box;margin:0 8px calc(8px + env(safe-area-inset-bottom));padding:10px 18px 18px;border-radius:30px;background:var(--kdn-surface);box-shadow:0 -10px 40px rgba(12,13,17,.25);display:flex;flex-direction:column;gap:14px;animation:kdn-sheet-up .22s ease-out}
    .kdn-more .grab{align-self:center;width:36px;height:5px;border-radius:99px;background:var(--kdn-line)}
    .kdn-more-head{display:flex;align-items:center;justify-content:space-between}
    .kdn-more-head b{font-size:20px;font-weight:800;color:var(--kdn-ink)}
    .kdn-more-head button{width:40px;height:40px;border:0;border-radius:99px;background:var(--kdn-surface-2);color:var(--kdn-muted);display:flex;align-items:center;justify-content:center;cursor:pointer}
    .kdn-more-profile{display:flex;align-items:center;gap:12px;padding:12px 14px;border-radius:20px;background:linear-gradient(135deg,#1c1d24 0%,#2b2621 100%);color:#fff}
    .kdn-more-profile>span{width:40px;height:40px;border-radius:99px;background:linear-gradient(135deg,#ff9a5c,#e2531a);display:flex;align-items:center;justify-content:center;font-weight:800}
    .kdn-more-profile div{display:flex;flex-direction:column}.kdn-more-profile b{font-size:15px}.kdn-more-profile small{font-size:12px;color:#cfccc5}
    .kdn-more-sec{display:flex;flex-direction:column;gap:6px}
    .kdn-more-sec>small{padding:0 4px;font-size:12px;font-weight:800;color:var(--kdn-muted)}
    .kdn-more-sec .list{display:flex;flex-direction:column;border-radius:18px;background:var(--kdn-surface-2);overflow:hidden}
    .kdn-more-sec .list button{display:flex;align-items:center;justify-content:space-between;min-height:48px;padding:0 14px;border:0;border-top:1px solid var(--kdn-line);background:transparent;color:var(--kdn-ink);font:inherit;font-size:15px;text-align:left;cursor:pointer}
    .kdn-more-sec .list button:first-child{border-top:0}
    .kdn-more-sec .list button svg{color:var(--kdn-muted)}
    .kdn-more-sec em{font-style:normal;padding:2px 8px;border-radius:99px;background:var(--kdn-surface);font-size:11px;font-weight:700;color:var(--kdn-muted)}
    .kdn-more-sec .grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px}
    .kdn-more-sec .grid button{min-height:58px;padding:6px;border:0;border-radius:16px;background:var(--kdn-surface-2);color:var(--kdn-ink);font:inherit;font-size:13px;font-weight:700;cursor:pointer}
    .kdn-more-foot button{width:100%;min-height:48px;border:0;border-radius:16px;background:var(--kdn-surface-2);color:var(--kdn-ink);font:inherit;font-size:15px;font-weight:700;cursor:pointer}
    .kdn-more-foot button.is-danger{color:#b42318}
    @keyframes kdn-sheet-up{from{transform:translateY(24px);opacity:0}to{transform:none;opacity:1}}
    /* 모바일 공통: 표는 첫 열 고정(가로로 밀 때 과목·이름이 남게). :where로 다른 색 지정은 그대로 둡니다. */
    :where(.kdn-app) :where(table) :where(thead th:first-child, tbody th:first-child, tbody td:first-child){position:sticky;left:0;z-index:1;background-color:var(--kdn-surface)}
    /* 모바일 공통: 화면 가운데 창은 아래에서 올라오는 창처럼 */
    .counseling-print-option-overlay,.grade-print-option-overlay{align-items:flex-end!important;padding:0!important}
    .counseling-print-option-modal,.grade-print-option-modal{width:100%!important;max-width:none!important;max-height:88vh!important;border-radius:28px 28px 0 0!important;margin:0!important}
  }
  /* 모바일 2단계: 홈 · 학생 작업 줄 · 내신 카드 · 모의고사 칸 */
  .kdm-viewtoggle,.kdm-mock-tiles,.kdm-subjects,.kdm-pc-note{display:none}
  @media (max-width:760px) and (orientation:portrait){.kdm-pc-note{display:block;margin:0 0 12px;padding:12px 14px;border-radius:16px;background:color-mix(in srgb,#ff7a3d 10%,var(--kdn-surface));color:var(--kdn-ink-soft);font-size:13px;line-height:1.5}}
  @media (max-width:760px){
    .kdm-dash{display:flex;flex-direction:column;gap:14px;padding:18px 16px 24px;color:var(--kdn-ink)}
    .kdm-dash-head{display:flex;flex-direction:column;gap:4px;padding:4px 4px 0}
    .kdm-dash-head small{font-size:12px;font-weight:700;letter-spacing:.08em;color:var(--kdn-muted)}
    .kdm-dash-head b{font-size:24px;font-weight:800;letter-spacing:-.02em}
    .kdm-hero{position:relative;overflow:hidden;display:flex;flex-direction:column;gap:6px;padding:20px;border-radius:26px;background:linear-gradient(135deg,#1c1d24 0%,#2b2621 100%);color:#fff;box-shadow:0 14px 34px rgba(20,12,6,.22)}
    .kdm-hero::before{content:"";position:absolute;right:-60px;top:-80px;width:230px;height:230px;border-radius:99px;background:radial-gradient(circle,rgba(255,122,61,.38),rgba(255,122,61,0) 70%);pointer-events:none}
    .kdm-hero>*{position:relative}
    .kdm-hero:not(.is-lesson) span,.kdm-hero:not(.is-lesson) b,.kdm-hero:not(.is-lesson) div{color:inherit!important}
    .kdm-hero:not(.is-lesson)>span:first-child{color:#ffb089!important;font-size:12px!important;font-weight:700!important}
    .kdm-hero:not(.is-lesson) b{color:#fff!important}
    .kdm-hero:not(.is-lesson) button{background:rgba(255,255,255,.1)!important;color:#fff!important;border:0!important;border-radius:14px!important;min-height:44px}
    .kdm-hero:not(.is-lesson) button:last-child{background:#ff7a3d!important;color:#1b1006!important}
    .kdm-lesson{display:flex;flex-direction:column;gap:4px;width:100%;padding:0;border:0;background:transparent;color:#fff;font:inherit;text-align:left;cursor:pointer}
    .kdm-lesson .k{display:flex;align-items:baseline;justify-content:space-between}
    .kdm-lesson .k b{font-size:12px;font-weight:700;color:#ffb089!important}
    .kdm-lesson .k time{font-size:13px;color:#cfccc5;font-variant-numeric:tabular-nums}
    .kdm-lesson strong{display:flex;align-items:baseline;flex-wrap:wrap;gap:4px 8px;font-size:26px;font-weight:800;color:#fff;line-height:1.25}
    .kdm-lesson strong small{font-size:14px;font-weight:500;color:#cfccc5}
    .kdm-lesson .strip{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:4px;margin-top:12px}
    .kdm-lesson .strip i{padding:6px 0;border-radius:10px;background:rgba(255,255,255,.12);font-style:normal;text-align:center;font-size:11px;color:#fff;overflow:hidden;white-space:nowrap}
    .kdm-lesson .strip i.past{background:rgba(255,255,255,.06);color:#8f939c}
    .kdm-lesson .strip i.on{background:#ff7a3d;color:#1b1006;font-weight:800}
    .kdm-quick{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px 8px}
    .kdm-quick button{display:flex;flex-direction:column;align-items:center;gap:8px;border:0;background:transparent;font:inherit;color:var(--kdn-ink);cursor:pointer}
    :where(.kdm-quick) .ic{--i1:#e6e8ee;--i2:#cfd4de;--i3:#ff9a5c;width:60px;height:60px;padding:12px;box-sizing:border-box;border-radius:20px;background:var(--kdn-surface);box-shadow:0 1px 2px rgba(20,24,33,.04),0 8px 20px rgba(20,24,33,.06)}
    [data-kd-ui="dark"] :where(.kdm-quick) .ic{--i1:rgba(255,255,255,.1);--i2:rgba(255,255,255,.2)}
    .kdm-quick .ic svg{width:100%;height:100%}
    .kdm-quick .lb{font-size:12px;font-weight:700;text-align:center;line-height:1.3;word-break:keep-all}
    .kdm-upcoming{padding:14px 16px;border-radius:22px;background:color-mix(in srgb,var(--kdn-surface) 60%,transparent)}
    /* 학생 작업 줄: 학년·검색·현재 학생은 한 줄씩, 탭 묶음은 한 줄로 옆으로 밀기 */
    .kdn-work-bar [role="tablist"]{flex-wrap:nowrap!important;overflow-x:auto;scrollbar-width:none;padding-bottom:10px!important}
    .kdn-work-bar [role="tablist"]::-webkit-scrollbar{display:none}
    .kdn-work-bar [role="tablist"]>div{flex:none!important;max-width:none!important}
    /* 내신 카드 · 모의고사 칸 */
    .kdm-viewtoggle{display:inline-grid;grid-auto-flow:column;gap:2px;padding:4px;margin:0 0 12px;border-radius:12px;background:var(--kdn-surface-2)}
    .kdm-viewtoggle button{min-height:34px;padding:0 16px;border:0;border-radius:9px;background:transparent;font:inherit;font-size:13px;font-weight:700;color:var(--kdn-muted);cursor:pointer}
    .kdm-viewtoggle button[aria-pressed="true"]{background:var(--kdn-surface);color:var(--kdn-ink);box-shadow:0 1px 2px rgba(20,24,33,.1)}
    .kdm-subjects{display:flex;flex-direction:column;gap:8px}
    .kdm-subj{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:6px 10px;padding:12px 14px 12px 16px;border-radius:18px;background:var(--kdn-surface);box-shadow:0 1px 2px rgba(20,24,33,.04),0 6px 16px rgba(20,24,33,.05);border:1px solid color-mix(in srgb,var(--cat,#9aa0ab) 45%,var(--kdn-line))}
    .kdm-subj .nm{display:flex;flex-direction:column;gap:2px;min-width:0}
    .kdm-subj .nm b{font-size:15px;font-weight:800;color:var(--kdn-ink)}
    .kdm-subj .nm span{font-size:12px;color:var(--kdn-muted)}
    .kdm-subj .gr{display:flex;flex-direction:column;align-items:flex-end;justify-content:center}
    .kdm-subj .gr b{font-size:24px;font-weight:800;line-height:1;color:var(--kdn-ink);font-variant-numeric:tabular-nums}
    .kdm-subj .gr b.ach{font-size:20px}
    .kdm-subj .gr small{font-size:11px;color:var(--kdn-muted)}
    .kdm-subj .ft{grid-column:1/-1;display:flex;flex-wrap:wrap;gap:4px 12px;font-size:12px;color:var(--kdn-muted)}
    .kdm-subj .ft em{font-style:normal;font-weight:700;color:var(--kdn-ink-soft)}
    .kdm-subj .ft i{font-style:normal;margin-left:4px;padding:1px 6px;border-radius:99px;background:color-mix(in srgb,#16a34a 14%,transparent);color:#15803d;font-weight:700}
    .kdm-hint,.kdm-empty{margin:6px 4px 0;font-size:12px;color:var(--kdn-muted)}
    .kdm-mock-tiles{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:6px;margin-bottom:10px}
    .kdm-mock-tiles>div{display:flex;flex-direction:column;align-items:center;gap:4px;padding:12px 0;border-radius:16px;background:var(--kdn-surface-2)}
    .kdm-mock-tiles small{font-size:11px;color:var(--kdn-muted)}
    .kdm-mock-tiles b{font-size:24px;font-weight:800;color:var(--kdn-ink);font-variant-numeric:tabular-nums}
    .kdm-mock-tiles>div.is-top{background:linear-gradient(135deg,#1c1d24,#2b2621)}.kdm-mock-tiles>div.is-top small{color:#ffd2b8}.kdm-mock-tiles>div.is-top b{color:#ff9a5c}
    .kdm-mock-tiles p{grid-column:1/-1;margin:0;padding:14px;font-weight:800;color:#9a493c}
    /* 입력칸이 폭 100%일 때 테두리만큼 삐져나가지 않게 */
    :where(.kdn-app) :where(input:not([type=checkbox]):not([type=radio]),textarea,select){box-sizing:border-box;max-width:100%}
    /* 진학 상담: 화면 구성 줄을 작게 */
    .kdn-case-layout-switch>span{display:none}
    .kdn-case-layout-switch{width:100%;overflow-x:auto}
    /* 성적 리포트 4단계 버튼: 한 줄 알약으로 */
    .kdn-substeps.kdn-report-pages{display:flex!important;margin:12px 0 14px!important;flex-wrap:nowrap!important;gap:6px!important;overflow-x:auto;scrollbar-width:none;padding:2px 0 6px!important;grid-template-columns:none!important}
    .kdn-report-pages::-webkit-scrollbar{display:none}
    .kdn-substeps.kdn-report-pages>button{flex:none!important;display:inline-flex!important;align-items:center;gap:6px;min-height:40px!important;padding:0 14px!important;border-radius:99px!important;width:auto!important}
    .kdn-substeps.kdn-report-pages>button small{display:none!important}
    .kdn-substeps.kdn-report-pages>button>span{width:20px!important;height:20px!important;min-width:0!important;font-size:11px!important}
    .kdn-substeps.kdn-report-pages>button b{font-size:13px!important;white-space:nowrap}
    /* 모의고사 등급 분포: 과목 고르기 + 1~9등급 막대 */
    .kdm-mkdist{display:flex;flex-direction:column;gap:12px}
    .kdm-mkdist-subj{display:flex;gap:6px;overflow-x:auto;scrollbar-width:none}
    .kdm-mkdist-subj::-webkit-scrollbar{display:none}
    .kdm-mkdist-subj button{flex:none;min-height:34px;padding:0 14px;border:0;border-radius:99px;background:var(--kdn-surface-2);font:inherit;font-size:13px!important;font-weight:700;color:var(--kdn-ink-soft);cursor:pointer}
    .kdm-mkdist-subj button[aria-pressed="true"]{background:#17181d;color:#fff}
    [data-kd-ui="dark"] .kdm-mkdist-subj button[aria-pressed="true"]{background:#f4f3f0;color:#17181d}
    .kdm-mkdist-hd{display:flex;align-items:baseline;justify-content:space-between}
    .kdm-mkdist-hd b{font-size:15px;font-weight:800}
    .kdm-mkdist-hd span{font-size:12px;color:var(--kdn-muted)}
    .kdm-mkdist-bars{display:grid;grid-template-columns:repeat(9,minmax(0,1fr));gap:6px;height:150px;align-items:end}
    .kdm-mkdist-bars>div{display:flex;flex-direction:column;align-items:center;justify-content:flex-end;gap:4px;height:100%}
    .kdm-mkdist-bars small{font-size:11px;font-weight:700;color:var(--kdn-ink-soft);font-variant-numeric:tabular-nums}
    .kdm-mkdist-bars i{display:block;width:100%;max-height:calc(100% - 38px);border-radius:8px 8px 4px 4px;background:color-mix(in srgb,var(--kdn-ink) 18%,transparent)}
    .kdm-mkdist-bars .g1 i,.kdm-mkdist-bars .g2 i{background:#ff7a3d}.kdm-mkdist-bars .g3 i{background:#ffb089}
    .kdm-mkdist-bars span{font-size:12px;color:var(--kdn-muted);font-variant-numeric:tabular-nums}
    .kdm-mkdist-go{align-self:flex-start;min-height:40px;padding:0;border:0;background:transparent;font:inherit;font-size:13px!important;font-weight:800;color:var(--kdn-accent-text);cursor:pointer}
    /* 반별 성적 순위 목록 */
    .kdm-rank{display:flex;flex-direction:column;padding:4px 0;border-radius:22px;background:var(--kdn-surface);box-shadow:0 1px 2px rgba(20,24,33,.04),0 10px 26px rgba(20,24,33,.06);overflow:hidden}
    .kdm-rank-hd,.kdm-rank>button,.kdm-rank>div{display:grid;grid-template-columns:40px minmax(0,1fr) 60px 62px;align-items:center;gap:6px;padding:0 14px}
    .kdm-rank-hd{min-height:36px;font-size:11px;font-weight:700;color:var(--kdn-muted)}
    .kdm-rank-hd span:nth-child(n+3){text-align:right}
    .kdm-rank>button,.kdm-rank>div:not(.kdm-rank-hd){min-height:56px;border:0;border-top:1px solid color-mix(in srgb,var(--kdn-ink) 6%,transparent);background:transparent;font:inherit;color:var(--kdn-ink);text-align:left;cursor:pointer}
    .kdm-rank .r{display:grid;place-items:center;width:28px;height:28px;border-radius:10px;background:var(--kdn-surface-2);font-size:13px;font-weight:800;font-variant-numeric:tabular-nums}
    .kdm-rank .r.top{background:#17181d;color:#ff9a5c}
    [data-kd-ui="dark"] .kdm-rank .r.top{background:#ff7a3d;color:#1b1006}
    .kdm-rank .nm{display:flex;flex-direction:column;min-width:0}
    .kdm-rank .nm b{font-size:15px;font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
    .kdm-rank .nm small{font-size:12px;color:var(--kdn-muted)}
    .kdm-rank .v{text-align:right;font-size:17px;font-weight:800;font-variant-numeric:tabular-nums}
    .kdm-rank em{text-align:right;font-style:normal;font-size:12px;font-weight:700;color:var(--kdn-muted);font-variant-numeric:tabular-nums}
    .kdm-rank em.up{color:#15803d}.kdm-rank em.down{color:#c0262d}
    .kdm-rank .kdm-hint{padding:10px 14px 6px;margin:0}
    /* 시간표: 요일 고르기 + 하루 목록 */
    .kdn-ttb-layout{display:block!important}
    .kdn-ttb-side .kdn-ttl,.kdn-ttb-side .kdn-ttr{display:none!important}
    .kdn-ttb-side{margin-top:14px}
    .kdm-tt{display:flex;flex-direction:column;gap:14px}
    .kdm-tt-days{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:6px}
    .kdm-tt-days button{min-height:58px;border:0;border-radius:18px;background:transparent;font:inherit;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;color:var(--kdn-muted);cursor:pointer}
    .kdm-tt-days button span{font-size:12px}
    .kdm-tt-days button b{font-size:17px;font-weight:700;font-variant-numeric:tabular-nums}
    .kdm-tt-days button.is-today{color:var(--kdn-ink)}
    .kdm-tt-days button[aria-pressed="true"]{background:#17181d;color:#fff;box-shadow:0 8px 20px rgba(20,24,33,.22)}
    .kdm-tt-days button[aria-pressed="true"] span{color:#ff9a5c}
    [data-kd-ui="dark"] .kdm-tt-days button[aria-pressed="true"]{background:#f4f3f0;color:#17181d}
    [data-kd-ui="dark"] .kdm-tt-days button[aria-pressed="true"] span{color:#c2410c}
    .kdm-tt-list{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:6px}
    .kdm-tt-list li{display:grid;grid-template-columns:46px minmax(0,1fr);align-items:center;gap:8px}
    .kdm-tt-list time{font-size:13px;font-weight:600;color:var(--kdn-muted);font-variant-numeric:tabular-nums}
    .kdm-tt-list .cell{position:relative;overflow:hidden;min-height:54px;box-sizing:border-box;padding:8px 14px;border-radius:18px;background:var(--kdn-surface);box-shadow:0 1px 2px rgba(20,24,33,.04),0 6px 16px rgba(20,24,33,.05);display:flex;align-items:center;gap:12px;border-left:4px solid var(--fg,transparent)}
    .kdm-tt-list .cell>b{font-size:13px;color:var(--kdn-muted);font-variant-numeric:tabular-nums}
    .kdm-tt-list .cell .tx{display:flex;flex-direction:column;min-width:0}
    .kdm-tt-list .cell strong{font-size:15px;font-weight:700;color:var(--kdn-ink);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
    .kdm-tt-list .cell small{font-size:12px;color:var(--kdn-muted);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
    .kdm-tt-list .cell i{margin-left:auto;padding:2px 8px;border-radius:99px;background:rgba(255,122,61,.12);color:#c2410c;font-style:normal;font-size:11px;font-weight:800}
    .kdm-tt-list .cell.is-empty{background:transparent;box-shadow:none;border:1.5px dashed var(--kdn-line);color:var(--kdn-muted)}
    .kdm-tt-list .cell.is-empty span{font-size:14px}
    .kdm-tt-list li.is-past{opacity:.45}
    .kdm-tt-list li.is-lunch span{padding:0 14px;font-size:13px;color:var(--kdn-muted)}
    .kdm-tt-list li.is-focus time{color:#c2410c;font-weight:700}
    .kdm-tt-list li.is-focus .cell{min-height:76px;border-left:0;border-radius:22px;background:linear-gradient(135deg,#1c1d24,#2b2621);box-shadow:0 12px 28px rgba(20,12,6,.22)}
    .kdm-tt-list li.is-focus .cell::before{content:"";position:absolute;right:-40px;top:-50px;width:150px;height:150px;border-radius:99px;background:radial-gradient(circle,rgba(255,122,61,.4),rgba(255,122,61,0) 70%)}
    .kdm-tt-list li.is-focus .cell>*{position:relative}
    .kdm-tt-list li.is-focus .cell>b{color:#ff9a5c}
    .kdm-tt-list li.is-focus .cell strong{font-size:17px;font-weight:800;color:#fff}
    .kdm-tt-list li.is-focus .cell small{color:#cfccc5}
    .kdm-tt-list li.is-focus .cell em{margin-left:auto;padding:4px 10px;border-radius:99px;background:#ff7a3d;color:#1b1006;font-style:normal;font-size:12px;font-weight:800;white-space:nowrap}
  }
  /* 생기부 마감 띠 */
  .kdn-recdl{display:flex;flex-wrap:wrap;align-items:center;gap:10px 18px;margin:0 0 14px;padding:14px 18px;border-radius:20px;background:var(--kdn-surface);border:1px solid var(--kdn-line);box-shadow:0 1px 2px rgba(20,24,33,.04),0 8px 22px rgba(20,24,33,.05);border:1px solid color-mix(in srgb,#d0612a 45%,var(--kdn-line))}
  .kdn-recdl .t{display:grid;gap:2px;flex:1 1 220px;min-width:0}
  .kdn-recdl .t em{justify-self:start;padding:2px 9px;border-radius:99px;background:color-mix(in srgb,#d0612a 12%,transparent);color:#c2410c;font-style:normal;font-size:12px;font-weight:800}
  .kdn-recdl .t b{font-size:17px;font-weight:800;color:var(--kdn-ink);letter-spacing:-.01em}
  .kdn-recdl ol{display:flex;gap:8px;margin:0;padding:0;list-style:none}
  .kdn-recdl li{display:grid;gap:1px;min-width:118px;padding:8px 12px;border-radius:14px;background:var(--kdn-surface-2)}
  .kdn-recdl li span{font-size:11.5px;font-weight:700;color:var(--kdn-muted)}
  .kdn-recdl li b{font-size:16px;font-weight:800;color:var(--kdn-ink);font-variant-numeric:tabular-nums}
  .kdn-recdl li i{justify-self:start;font-style:normal;font-size:12px;font-weight:800;color:var(--kdn-ink-soft);font-variant-numeric:tabular-nums}
  .kdn-recdl li.is-next{background:#17181d}.kdn-recdl li.is-next span{color:#cfccc5}.kdn-recdl li.is-next b{color:#fff}.kdn-recdl li.is-next i{color:#ff9a5c}
  .kdn-recdl li.is-done{opacity:.5}.kdn-recdl li.is-done b{text-decoration:line-through}
  /* 마감·주의는 노랑(앰버), 주요 버튼·선택만 주황: 주황이 모든 곳에 쓰여 무엇이 중요한지 흐려지지 않게 */
  .kdn-recdl{border-left-color:#f59e0b!important}
  .kdn-recdl .t em{background:color-mix(in srgb,#f59e0b 18%,transparent)!important;color:#b45309!important}
  [data-kd-ui="dark"] .kdn-recdl .t em{color:#fbbf24!important}
  .kdn-recdl li.is-next{background:color-mix(in srgb,#f59e0b 14%,var(--kdn-surface))!important;box-shadow:inset 0 0 0 1.5px color-mix(in srgb,#f59e0b 55%,transparent)}
  .kdn-recdl li.is-next span{color:var(--kdn-ink-soft)!important}.kdn-recdl li.is-next b{color:var(--kdn-ink)!important}.kdn-recdl li.is-next i{color:#d97706!important}
  [data-kd-ui="dark"] .kdn-recdl li.is-next i{color:#fbbf24!important}
  /* 작은 글씨 최소 크기(설명·칩): 너무 작아 읽기 어려운 글씨를 12px 아래로 내려가지 않게 */
  [data-kd-ui] small{font-size:var(--s13,max(12px,.86em))}
  /* 휴대폰: 아래 탭바가 있으면 위쪽 메뉴 줄은 숨겨요(같은 메뉴가 두 번 나오지 않게, 머리글을 낮게) */
  @media (max-width:760px){body:has(.kdn-tabbar) .kdn-nav-tabs{display:none!important}body:has(.kdn-tabbar) .kdn-nav-inner{padding-bottom:10px!important}.kdn-nav-actions .kd-as-btn{font-size:0!important;gap:0!important;padding:0 10px!important}.kdn-nav-actions .kd-as-btn svg{width:16px;height:16px}body:has(.kdn-tabbar) .kdn-nav-inner{flex-wrap:nowrap!important;justify-content:space-between}.kdn-nav-actions .kdn-nav-label,.kdn-nav-actions .kdn-mode-short{display:none!important}.kdn-nav-actions button{padding-left:9px!important;padding-right:9px!important}.kdn-nav-actions svg.lucide-chevron-down{display:none}}
  .kdn-recdl button{display:inline-flex;align-items:center;gap:6px;min-height:42px;padding:0 16px;border:0;border-radius:12px;background:#ff7a3d;color:#1b1006;font:inherit;font-size:14px;font-weight:800;cursor:pointer}
  .kdn-recdl.is-near{border-left-color:#ea580c}.kdn-recdl.is-hot{border-left-color:#dc2626;background:color-mix(in srgb,#dc2626 5%,var(--kdn-surface))}.kdn-recdl.is-hot .t em{background:#dc2626;color:#fff}
  [data-kd-ui="dark"] .kdn-recdl li.is-next{background:#f4f3f0}[data-kd-ui="dark"] .kdn-recdl li.is-next b{color:#17181d}[data-kd-ui="dark"] .kdn-recdl li.is-next span{color:#5b606b}[data-kd-ui="dark"] .kdn-recdl li.is-next i{color:#c2410c}
  @media (max-width:760px){.kdn-recdl{margin:0;padding:12px 14px;border-radius:18px}.kdn-recdl ol{width:100%}.kdn-recdl li{flex:1;min-width:0}.kdn-recdl button{width:100%;justify-content:center}}
  /* 학년·학기 선택(시간표·관리자·선생님 ZONE 공통): 묶음 버튼, 고른 칸은 진하게 */
.kd-scope{display:inline-flex!important;align-items:center!important;gap:8px!important}
.kd-tcard{display:grid;gap:12px}
.kd-tcard-tabs{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:4px;padding:4px;border-radius:12px;background:#f3f2ef}
.kd-tcard-tabs button{display:grid;gap:1px;justify-items:start;min-width:0;padding:8px 12px;border:0;border-radius:9px;background:transparent;font:inherit;color:#5b606b;text-align:left;cursor:pointer}
.kd-tcard-tabs button b{font-size:13.5px;font-weight:800}.kd-tcard-tabs button small{max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:11.5px;color:#8a8f99}
.kd-tcard-tabs button[aria-selected="true"]{background:#fff;color:#17181d;box-shadow:0 1px 4px rgba(20,24,33,.1)}.kd-tcard-tabs button[aria-selected="true"] small{color:#c2410c}
.kd-tcard-body{display:grid;gap:4px}
[data-kd-ui="dark"] .kd-tcard-tabs{background:rgba(255,255,255,.06)}[data-kd-ui="dark"] .kd-tcard-tabs button{color:#b7bcc6}[data-kd-ui="dark"] .kd-tcard-tabs button[aria-selected="true"]{background:rgba(255,255,255,.1);color:#fff}
@media (max-width:640px){.kd-tcard-tabs button small{display:none}}
.kd-scope-label{font-size:12.5px!important;font-weight:800!important;color:var(--kdn-muted)!important;white-space:nowrap}
.kd-scope-row{display:inline-flex!important;gap:2px!important;padding:3px;border-radius:12px;background:var(--kdn-surface-2);border:1px solid var(--kdn-line)}
.kd-scope-btn{min-height:32px;border:0!important;border-radius:9px!important;padding:0 13px!important;background:transparent!important;color:var(--kdn-ink-soft)!important;font-size:13.5px!important;font-weight:800!important;white-space:nowrap;cursor:pointer;transition:background .15s,color .15s}
.kd-scope-btn:hover:not(:disabled){color:var(--kdn-ink)!important;background:color-mix(in srgb,var(--kdn-ink) 6%,transparent)!important}
.kd-scope-btn[aria-pressed="true"]{background:var(--kdn-ink)!important;color:var(--kdn-surface)!important;box-shadow:0 1px 3px rgba(15,18,26,.25)}
.kd-scope-btn:disabled{opacity:.4!important;cursor:not-allowed}
.kd-scope-bar{display:flex;align-items:center;gap:14px;flex-wrap:wrap}
.kd-tz-toolbar{flex-wrap:wrap!important;overflow:visible!important;align-items:flex-end!important;gap:10px 8px!important;padding:12px 14px 13px!important;border-radius:18px!important;box-shadow:0 1px 2px rgba(15,23,42,.04),0 4px 16px rgba(15,23,42,.04)}
.kd-tz-toolbar .kd-tz-tabs{display:contents!important}
.kd-tz-group{display:grid!important;gap:7px!important;--g:var(--kdn-muted);min-width:0}
.kd-tz-group[data-tone="class"]{--g:var(--kdn-accent)}.kd-tz-group[data-tone="student"]{--g:#a16207}.kd-tz-group[data-tone="work"]{--g:#475569}
:root[data-kd-ui="dark"] .kd-tz-group[data-tone="student"]{--g:#d9a441}:root[data-kd-ui="dark"] .kd-tz-group[data-tone="work"]{--g:#94a3b8}
.kd-tz-label{display:flex!important;align-items:center;gap:7px;padding-left:4px!important;font-size:12px!important;font-weight:800!important;letter-spacing:.01em!important;color:var(--kdn-ink-soft)!important;line-height:1.2}
.kd-tz-group[data-tone]:not([data-tone="home"]) .kd-tz-label::before{content:"";width:3px;height:12px;border-radius:3px;background:var(--g)}
.kd-tz-row{display:flex!important;flex-wrap:nowrap!important;gap:2px!important;padding:4px!important;border-radius:14px!important;background:color-mix(in srgb,var(--g) 5%,var(--kdn-surface))!important;border:1px solid color-mix(in srgb,var(--g) 16%,var(--kdn-line))!important}
.kd-tz-group[data-tone="home"] .kd-tz-row{background:var(--kdn-surface-2)!important;border-color:var(--kdn-line)!important}
.kd-tz-tab{min-height:36px;padding:0 8px!important;border-radius:10px!important;font-size:14px!important;font-weight:700!important;letter-spacing:-.01em;color:var(--kdn-ink-soft)!important;box-shadow:none!important;transition:background .15s,color .15s}
.kd-tz-tab:not([aria-current]):hover{background:color-mix(in srgb,var(--kdn-ink) 6%,transparent)!important;color:var(--kdn-ink)!important}
.kd-tz-tab[aria-current="page"]{background:var(--kdn-ink)!important;color:var(--kdn-surface)!important;font-weight:800!important;box-shadow:0 2px 6px rgba(15,23,42,.18)!important}
.kd-tz-tab:focus-visible{outline:2px solid var(--kdn-accent)!important;outline-offset:2px}
.kd-tz-tab svg{display:none!important}
.kd-tz-group[data-tone="class"]{flex:5 1 auto}.kd-tz-group[data-tone="student"]{flex:2.2 1 auto}.kd-tz-group[data-tone="work"]{flex:3 1 auto}.kd-tz-group[data-tone="home"],.kd-tz-scope{flex:none}
.kd-tz-group[data-tone]:not([data-tone="home"]) .kd-tz-row{width:100%}.kd-tz-group[data-tone]:not([data-tone="home"]) .kd-tz-tab{flex:1 1 auto;justify-content:center;position:relative}
.kd-tz-group[data-tone] .kd-tz-tab+.kd-tz-tab::before{content:"";position:absolute;left:-2px;top:11px;bottom:11px;width:1px;background:color-mix(in srgb,var(--g) 30%,var(--kdn-line));pointer-events:none}
.kd-tz-group[data-tone] .kd-tz-tab[aria-current]::before,.kd-tz-group[data-tone] .kd-tz-tab[aria-current]+.kd-tz-tab::before{opacity:0}
.kd-tz-scope{margin-left:auto;display:grid!important;gap:7px!important}
.kd-tz-scope .kd-tz-label{color:var(--kdn-muted)!important}
.kd-tz-sel{display:flex;gap:0;padding:0;border-radius:12px;background:var(--kdn-surface);border:1px solid var(--kdn-control-line,var(--kdn-line));overflow:hidden;box-shadow:0 1px 2px rgba(15,23,42,.05)}
.kd-tz-sel select{appearance:none;-webkit-appearance:none;border:0!important;box-shadow:none!important;border-radius:0!important;background:transparent url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='6' viewBox='0 0 10 6'%3E%3Cpath d='M1 1l4 4 4-4' fill='none' stroke='%238a8f99' stroke-width='1.6' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E") no-repeat right 11px center!important;color:var(--kdn-ink)!important;font-family:inherit;font-size:14px;font-weight:800;line-height:1.3;padding:10px 32px 10px 14px!important;min-height:0!important;height:auto!important;cursor:pointer}
.kd-tz-sel select+select{border-left:1px solid var(--kdn-line)!important}
.kd-tz-sel select:hover{background-color:var(--kdn-surface-2)!important}
.kd-tz-sel select:focus-visible{outline:2px solid var(--kdn-accent);outline-offset:-2px}
@media (max-width:1400px){.kd-tz-tab{padding:0 6px!important;font-size:13.5px!important}.kd-tz-toolbar{gap:8px 6px!important;padding:10px 10px 11px!important}.kd-tz-sel select{padding:9px 26px 9px 11px!important;font-size:13.5px}}
@media (max-width:760px){.kd-tz-row{flex-wrap:wrap!important}.kd-tz-scope{margin-left:0}}
@media (max-width:760px){.kd-scope-label{font-size:12px!important}.kd-scope-btn{padding:0 10px!important;font-size:13px!important}*:has(> .kd-scope){flex-wrap:wrap!important;row-gap:6px!important;max-width:100%}}
/* 저장 상태 표시 */
  .kdn-savestate{display:inline-flex;align-items:center;gap:7px;min-height:32px;padding:0 12px;border-radius:999px;font-size:13px;font-weight:800;white-space:nowrap}
  .kdn-savestate i{width:8px;height:8px;border-radius:99px;background:currentColor}
  .kdn-savestate.is-ok{background:color-mix(in srgb,#16a34a 13%,transparent);color:#15803d}
  .kdn-savestate.is-busy{background:var(--kdn-surface-2);color:var(--kdn-muted)}.kdn-savestate.is-busy i{animation:kdn-pulse 1s ease-in-out infinite}
  .kdn-savestate.is-error{background:color-mix(in srgb,#dc2626 14%,transparent);color:#b91c1c}
  :root[data-kd-ui="dark"] .kdn-savestate.is-ok{color:#86efac}:root[data-kd-ui="dark"] .kdn-savestate.is-error{color:#fca5a5}
  @keyframes kdn-pulse{0%,100%{opacity:.35}50%{opacity:1}}
  @media (max-width:760px){.kdn-savestate{padding:0 9px;font-size:12px}}
  /* 보기 설정 메뉴 */
  .kdn-viewprefs{display:grid;gap:7px;margin-top:8px;padding:10px 6px 4px;border-top:1px solid var(--kdn-line)}
  .kdn-viewprefs .hd{padding:2px 4px 0;font-size:13px;font-weight:800;color:var(--kdn-muted)}
  .kdn-viewprefs .seg{display:grid;grid-auto-flow:column;grid-auto-columns:1fr;gap:4px;padding:3px;border-radius:11px;background:var(--kdn-surface-2)}
  .kdn-viewprefs .seg.is-grid{grid-auto-flow:row;grid-template-columns:repeat(3,minmax(0,1fr))}
  .kdn-viewprefs .seg button{min-height:34px;border:0;border-radius:8px;background:transparent;color:var(--kdn-ink-soft);font:inherit;font-size:13px;font-weight:800;cursor:pointer}
  .kdn-viewprefs .seg button.f-large{font-size:14.5px}.kdn-viewprefs .seg button.f-xlarge{font-size:16px}
  .kdn-viewprefs .seg button[aria-pressed="true"]{background:var(--kdn-surface);color:var(--kdn-accent-text);box-shadow:0 1px 4px rgba(15,23,42,.16)}
  .kdn-viewprefs .sw{display:flex;align-items:center;justify-content:space-between;min-height:40px;padding:0 6px;border:0;background:transparent;color:var(--kdn-ink);font:inherit;font-size:14px;font-weight:700;cursor:pointer}
  .kdn-viewprefs .sw i{position:relative;width:40px;height:24px;border-radius:99px;background:var(--kdn-control-line,#cfd5df);transition:background .15s}
  .kdn-viewprefs .sw i::after{content:"";position:absolute;left:3px;top:3px;width:18px;height:18px;border-radius:99px;background:#fff;transition:left .15s}
  .kdn-viewprefs .sw[aria-checked="true"] i{background:var(--kdn-accent)}.kdn-viewprefs .sw[aria-checked="true"] i::after{left:19px}
  .kdn-viewprefs small{padding:0 4px;font-size:12px;color:var(--kdn-muted)}
  .kdx-table .nm{max-width:160px}
  .kdn-cutstrip-head>*,.kdn-cutstrip-row>*{text-align:center!important;justify-self:center;justify-content:center}
  /* 선생님 ZONE 홈 보강: 카드 머리 색 띠·떠오르는 효과, 히어로 칩, 정기시험 강조 */
  .kdn-tz-hero{padding:22px 26px!important}
  .kdn-tz-hero .tx{display:grid;gap:4px;min-width:0}
  .kdn-tz-hero .chips{display:flex;gap:6px;flex-wrap:wrap;margin-top:6px}
  .kdn-tz-hero .chips em{font-style:normal;padding:3px 10px;border-radius:99px;background:rgba(255,255,255,.1);border:1px solid rgba(255,255,255,.18);font-size:12.5px;font-weight:700;color:#e7e2d8}
  .kdn-tz-hero .chips em.ex{background:#e2531a;border-color:#e2531a;color:#fff}
  .kdn-tz-card{background:linear-gradient(180deg,var(--s) 0,var(--kdn-surface) 96px)!important;transition:transform .15s ease,box-shadow .15s ease}
  .kdn-tz-card:hover{transform:translateY(-2px);box-shadow:0 12px 28px rgba(20,24,33,.10)}
  .kdn-tz-card .ic{background:var(--a)!important;color:#fff!important;box-shadow:0 6px 14px color-mix(in srgb,var(--a) 35%,transparent)}
  .kdn-tz-card h4{font-size:18px!important}
  .kdn-tz-card ul{background:var(--kdn-surface)!important}
  [data-kd-ui="dark"] .kdn-tz-card{background:linear-gradient(180deg,color-mix(in srgb,var(--a) 18%,var(--kdn-surface)) 0,var(--kdn-surface) 96px)!important}
  [data-kd-ui="dark"] .kdn-tz-card ul{background:var(--kdn-surface-2)!important}
  .kdn-tz-card.is-featured{grid-column:span 2;grid-row:span 2;border:2px solid var(--a)!important;box-shadow:0 14px 32px color-mix(in srgb,var(--a) 22%,transparent)}
  .kdn-tz-card.is-featured h4{font-size:21px!important}
  .kdn-tz-card.is-featured .tag{background:var(--a)!important;color:#fff!important;animation:kdnTzPulse 1.8s ease-in-out infinite}
  .kdn-tz-card.is-featured .acts .p{min-height:44px;padding:0 20px;font-size:15px}
  .kdn-tz-steps{flex:1;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));grid-auto-rows:1fr;gap:10px}
  .kdn-tz-exam .sub{font-size:13px;color:var(--kdn-muted)}
  .kdn-tz-steps>div{display:grid;grid-template-columns:auto minmax(0,1fr);gap:4px 12px;align-items:center;align-content:center;padding:14px 16px;border-radius:14px;background:var(--kdn-surface);border:1px solid var(--kdn-line)}
  .kdn-tz-steps em{grid-row:1/span 2;display:grid;place-items:center;width:34px;height:34px;border-radius:11px;background:var(--kdn-surface-2);font-style:normal;font-size:15px;font-weight:800;color:var(--kdn-ink-soft)}
  .kdn-tz-steps b{font-size:16px;color:var(--kdn-ink);align-self:end}.kdn-tz-steps small{align-self:start}.kdn-tz-steps small{font-size:12.5px;color:var(--kdn-muted)}
  .kdn-tz-steps>div.on{border:2px solid var(--a);background:color-mix(in srgb,var(--a) 7%,var(--kdn-surface))}.kdn-tz-steps>div.on em{background:var(--a);color:#fff}
  @media (max-width:640px){.kdn-tz-steps{grid-template-columns:minmax(0,1fr)}}
  @keyframes kdnTzPulse{0%,100%{box-shadow:0 0 0 0 color-mix(in srgb,var(--a) 45%,transparent)}50%{box-shadow:0 0 0 6px transparent}}
  .kdn-tz-exam{display:flex;align-items:center;gap:16px;flex-wrap:wrap;padding:16px 20px;border-radius:18px;background:#fff7ed;border:1.5px solid #fdba74}
  [data-kd-ui="dark"] .kdn-tz-exam{background:rgba(249,115,22,.1);border-color:rgba(249,115,22,.4)}
  .kdn-tz-exam .dd{display:grid;justify-items:center;min-width:92px;padding:8px 12px;border-radius:14px;background:#c2410c;color:#fff}
  .kdn-tz-exam .dd small{font-size:11.5px;font-weight:700;opacity:.9}.kdn-tz-exam .dd b{font-size:24px;font-weight:800;line-height:1.1}
  .kdn-tz-exam>div{flex:1;min-width:240px;display:grid;gap:8px}
  .kdn-tz-exam>div>b{font-size:15.5px;color:var(--kdn-ink)}
  .kdn-tz-exam ol{display:flex;gap:6px;flex-wrap:wrap;margin:0;padding:0;list-style:none;counter-reset:s}
  .kdn-tz-exam li{counter-increment:s;display:inline-flex;align-items:center;gap:6px;padding:4px 11px 4px 5px;border-radius:99px;background:var(--kdn-surface);border:1px solid var(--kdn-line);font-size:12.5px;font-weight:700;color:var(--kdn-ink-soft)}
  .kdn-tz-exam li::before{content:counter(s);display:grid;place-items:center;width:20px;height:20px;border-radius:99px;background:var(--kdn-surface-2);font-size:11.5px}
  .kdn-tz-exam li.on{background:#c2410c;border-color:#c2410c;color:#fff}.kdn-tz-exam li.on::before{background:rgba(255,255,255,.25)}
  .kdn-tz-exam>button{min-height:42px;padding:0 18px;border-radius:12px;border:0!important;background:#c2410c!important;color:#fff!important;font:inherit;font-size:14.5px;font-weight:800;cursor:pointer}
  .kdn-tz-card.is-featured p{font-size:15px}.kdn-tz-card.is-featured ul{padding:14px 16px;gap:8px}.kdn-tz-card.is-featured li{font-size:14px}
  @media (max-width:1000px){.kdn-tz-card.is-featured{grid-row:auto}}
  @media (max-width:640px){.kdn-tz-card.is-featured{grid-column:auto}}
  .kdn-dash-exam{display:flex;align-items:center;gap:18px;flex-wrap:wrap;margin:0 0 14px;padding:16px 20px;border-radius:20px;background:linear-gradient(100deg,#fff1e6,var(--kdn-surface) 62%);border:1.5px solid #fdba8c;box-shadow:0 10px 26px rgba(234,88,12,.12)}
  [data-kd-ui="dark"] .kdn-dash-exam{background:linear-gradient(100deg,rgba(249,115,22,.2),var(--kdn-surface) 62%);border-color:rgba(249,115,22,.5);box-shadow:none}
  .kdn-dash-exam-dd{display:grid;justify-items:center;align-content:center;min-width:90px;height:66px;border-radius:15px;background:#ea580c;color:#fff}
  .kdn-dash-exam-dd small{font-size:11.5px;font-weight:700;opacity:.9}.kdn-dash-exam-dd b{font-size:25px;font-weight:900;line-height:1.05}
  .kdn-dash-exam-text{display:grid;gap:2px;min-width:220px}
  .kdn-dash-exam-text small{font-size:12.5px;font-weight:800;color:#c2410c}[data-kd-ui="dark"] .kdn-dash-exam-text small{color:#fdba8c}
  .kdn-dash-exam-text b{font-size:20px;font-weight:900}.kdn-dash-exam-text span{font-size:13px;color:var(--kdn-muted)}
  .kdn-dash-exam-days{flex:1 1 320px;display:flex;gap:5px;margin:0;padding:0;list-style:none}
  .kdn-dash-exam-days li{flex:1;min-width:0;text-align:center;font-size:12px;font-weight:700;color:var(--kdn-muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .kdn-dash-exam-days li i{display:block;height:7px;margin-bottom:6px;border-radius:99px;background:var(--kdn-line)}
  .kdn-dash-exam-days li.is-next{color:#c2410c}.kdn-dash-exam-days li.is-next i{background:#f97316}
  .kdn-dash-exam-days li.is-done i{background:#fdba8c}[data-kd-ui="dark"] .kdn-dash-exam-days li.is-done i{background:rgba(249,115,22,.4)}
  .kdn-dash-exam-days li.is-today{color:var(--kdn-ink);font-weight:900}.kdn-dash-exam-days li.is-today i{background:#c2410c;box-shadow:0 0 0 3px rgba(234,88,12,.22)}
  [data-kd-ui="dark"] .kdn-dash-exam-days li.is-next{color:#fdba8c}
  .kdn-dash-exam-go{display:inline-flex;align-items:center;gap:6px;min-height:44px;padding:0 16px;border:0;border-radius:12px;background:var(--kdn-ink);color:var(--kdn-bg);font:inherit;font-size:14.5px;font-weight:900;cursor:pointer;white-space:nowrap}
  .kdn-dash-zone-note{margin-left:10px;font-size:14px;font-weight:800;color:#c2410c}[data-kd-ui="dark"] .kdn-dash-zone-note{color:#fdba8c}
  @media (max-width:560px){.kdn-dash-zone{grid-column:auto}.kdn-dash-zone-items{grid-template-columns:minmax(0,1fr)}.kdn-dash-zone-note{display:block;margin:4px 0 0}.kdn-dash-exam{margin-top:-28px}.kdn-dash-exam-days{flex-basis:100%}.kdn-dash-exam-days li{font-size:11px}.kdn-dash-exam-days li.is-step{display:none}}
  /* 시험 기간 대시보드는 띠·성적 ZONE이 더해지므로 한 화면에 들어오게 히어로와 카드를 조금 줄입니다. */
  .kdn-dash-tight h1{font-size:clamp(34px,4.2vw,52px)!important}
  .kdn-dash-tight section:has(>div>h1) > div:first-child{gap:16px!important}
  /* 성적 산출 머리: 설명 대신 탭, 버튼은 한 줄 */
  .teacher-grade-hero .teacher-grade-module-tabs{margin-top:10px}
  .teacher-grade-hero-actions{max-width:none!important;flex-wrap:nowrap!important}
  @media (max-width:900px){.teacher-grade-hero-actions{flex-wrap:wrap!important}}
  .teacher-grade-analyzer-upload p{font-size:13.5px!important;line-height:1.5!important}
  .teacher-grade-analyzer-upload small{font-size:13.5px!important}
  .teacher-grade-analyzer-upload>div>div:first-child{font-size:16px!important}
  /* 성적 산출 1단계 안내: 제목 한 줄 + 등록 상태 칩 + 한 줄 팁 4개 (글자는 읽기 편한 크기) */
  /* 성적 산출 업로드 카드: NEIS 메뉴 경로를 단계 칩으로(글 한 줄보다 읽기 쉽게) */
  .tg-path{display:flex;flex-wrap:wrap;align-items:center;gap:4px;margin:4px 0 2px!important}.tg-path span{padding:2px 8px;border-radius:6px;background:color-mix(in srgb,var(--kdn-ink,#191f28) 6%,transparent);font-size:13px;font-weight:600;color:var(--kdn-ink,#191f28);white-space:nowrap}.tg-path svg{flex:none;opacity:.55}
  .kdn-up-guide{display:grid;gap:12px;margin-top:14px;padding:14px 18px;border-radius:16px;background:color-mix(in srgb,var(--kdn-accent) 6%,var(--kdn-surface));border:1px solid color-mix(in srgb,var(--kdn-accent) 20%,var(--kdn-line))}
  .kdn-up-guide-head{display:flex;flex-wrap:wrap;align-items:center;gap:8px 14px}
  .kdn-up-guide-head>b{font-size:16px;font-weight:900;color:var(--kdn-ink)}
  .kdn-up-guide-now{display:flex;flex-wrap:wrap;gap:6px}
  .kdn-up-guide-now span{padding:3px 11px;border-radius:99px;font-size:13px;font-weight:800;border:1px solid transparent}
  .kdn-up-guide-now .is-ok{background:#e7f7ee;color:#15803d}
  .kdn-up-guide-now .is-wait{background:#fff4d9;color:#8a5a0b}
  .kdn-up-guide-now .is-plan{color:var(--kdn-muted);border-color:var(--kdn-control-line);border-style:dashed}
  [data-kd-ui="dark"] .kdn-up-guide-now .is-ok{background:rgba(34,197,94,.15);color:#86efac}
  [data-kd-ui="dark"] .kdn-up-guide-now .is-wait{background:rgba(245,158,11,.16);color:#fcd27a}
  .kdn-up-guide-tips{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;margin:0;padding:0;list-style:none}
  .kdn-up-guide-tips li{display:grid;gap:3px;padding:11px 14px;border-radius:12px;background:var(--kdn-surface);border:1px solid var(--kdn-line)}
  .kdn-up-guide-tips b{font-size:15px;font-weight:800;color:var(--kdn-ink)}
  .kdn-up-guide-tips span{font-size:13.5px;color:var(--kdn-ink-soft)}
  @media (max-width:900px){.kdn-up-guide-tips{grid-template-columns:repeat(2,minmax(0,1fr))}}
  /* 대시보드 바로가기 카드(F안): 흰 카드 + 제목·짧은 설명 + 오른쪽 아래 둥근 도형 그림(저채도, 주황 점 하나). */
  .kdn-sc{position:relative;overflow:hidden;display:flex;flex-direction:column;gap:6px;min-width:0;min-height:168px;padding:18px 18px 16px;border-radius:24px;border:1px solid var(--kdn-line);background:var(--kdn-surface);box-shadow:0 1px 2px rgba(16,24,40,.04);color:var(--kdn-ink);font:inherit;text-align:left;cursor:pointer;transition:transform .16s ease,box-shadow .16s ease,border-color .16s ease}
  .kdn-sc:hover{transform:translateY(-2px);box-shadow:0 12px 26px rgba(16,24,40,.08);border-color:color-mix(in srgb,var(--kdn-accent) 35%,var(--kdn-line))}
  .kdn-sc-head{position:relative;z-index:1;display:flex;align-items:flex-start;justify-content:space-between;gap:8px}
  .kdn-sc-title{font-size:17px;font-weight:900;letter-spacing:-.01em;line-height:1.3}
  .kdn-sc-arrow{flex:none;margin-top:2px;color:var(--kdn-muted);transition:transform .16s ease,color .16s ease}
  .kdn-sc:hover .kdn-sc-arrow{color:var(--kdn-accent);transform:translateX(3px)}
  .kdn-sc-desc{position:relative;z-index:1;max-width:100%;font-size:13px;line-height:1.5;color:var(--kdn-ink-soft);word-break:keep-all}
  .kdn-sc-illo{position:absolute;right:4px;bottom:0;width:92px;height:76px;pointer-events:none}
  .kdn-sc-illo svg{display:block}
  .kdn-sc,.kdn-dash-zone{--i3:#ffb089}
  .il-grades{--i1:#dfe6f5;--i2:#c9d5ef}.il-classGrades,.il-gradeLookup,.kdn-dash-zone{--i1:#ffd8bf;--i2:#ffb98e;--i3:#f97316}.il-timetable{--i1:#d9eee8;--i2:#b9e0d4}.il-teacherZone{--i1:#e4dcf6;--i2:#d3c6f1}.il-minimumAchievement{--i1:#f6e9cc;--i2:#d48a1b}.il-admin{--i1:#e6e8ee;--i2:#cfd4de}
  [data-kd-ui="dark"] .kdn-sc{--i3:#ff9a5c}
  [data-kd-ui="dark"] .il-grades{--i1:rgba(120,150,220,.22);--i2:rgba(120,150,220,.38)}[data-kd-ui="dark"] .il-classGrades,[data-kd-ui="dark"] .il-gradeLookup,[data-kd-ui="dark"] .kdn-dash-zone{--i1:rgba(249,115,22,.25);--i2:rgba(249,115,22,.45);--i3:#f97316}[data-kd-ui="dark"] .il-timetable{--i1:rgba(45,180,150,.2);--i2:rgba(45,180,150,.36)}[data-kd-ui="dark"] .il-teacherZone{--i1:rgba(150,120,230,.22);--i2:rgba(150,120,230,.38)}[data-kd-ui="dark"] .il-minimumAchievement{--i1:rgba(230,170,60,.2);--i2:#e0a23a}[data-kd-ui="dark"] .il-admin{--i1:rgba(255,255,255,.08);--i2:rgba(255,255,255,.16)}
  .kdn-dash-zone{grid-column:span 2;position:relative;overflow:hidden;display:flex;flex-direction:column;gap:10px;min-height:168px;padding:16px 18px;border-radius:24px;border:1.5px solid #f8c7a7;background:linear-gradient(160deg,#fff3ea,var(--kdn-surface) 60%)}
  [data-kd-ui="dark"] .kdn-dash-zone{border-color:rgba(249,115,22,.5);background:linear-gradient(160deg,rgba(249,115,22,.16),var(--kdn-surface) 60%)}
  .kdn-sc-illo.is-zone{top:6px;right:8px;bottom:auto;width:84px;height:68px}
  .kdn-dash-zone-head{position:relative;z-index:1;display:flex;flex-wrap:wrap;align-items:center;gap:4px 8px;padding-right:84px}
  .kdn-dash-zone-badge{font-style:normal;padding:3px 10px;border-radius:99px;background:#ea580c;color:#fff;font-size:12px;font-weight:800}
  .kdn-dash-zone-sub{flex-basis:100%;font-size:13px;color:var(--kdn-ink-soft)}
  .kdn-dash-zone-items{position:relative;z-index:1;margin-top:auto;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px}
  .kdn-dash-zone-items button{display:grid;gap:1px;align-content:center;text-align:left;padding:8px 12px;border-radius:14px;border:1px solid color-mix(in srgb,#ea580c 16%,var(--kdn-line));background:var(--kdn-surface);color:var(--kdn-ink);font:inherit;cursor:pointer;transition:border-color .16s ease}
  .kdn-dash-zone-items button:hover{border-color:#f97316}
  .kdn-dash-zone-items b{font-size:14.5px;font-weight:900;line-height:1.3;word-break:keep-all}
  .kdn-dash-zone-items span{font-size:12px;line-height:1.35;color:var(--kdn-muted);word-break:keep-all}
  @media (max-width:560px){.kdn-dash-zone{grid-column:auto}.kdn-dash-zone-items{grid-template-columns:minmax(0,1fr)}.kdn-sc{min-height:118px}.kdn-sc-illo{width:70px;height:58px}.kdn-sc-desc{padding-right:64px}}
  /* 높이가 낮은 화면(노트북 등)에서 시험 기간에도 바로가기까지 한 화면에 들어오도록 조금씩 줄입니다. */
  @media (min-width:561px) and (max-height:900px){
    .kdn-dash-tight.is-exam{padding-top:12px!important}
    .kdn-dash-tight.is-exam .kdn-dash-exam{padding:10px 16px;margin-bottom:10px}
    .kdn-dash-tight.is-exam .kdn-dash-exam-dd{height:54px;min-width:80px}.kdn-dash-tight.is-exam .kdn-dash-exam-dd b{font-size:21px}
    .kdn-dash-tight.is-exam .kdn-dash-exam-text b{font-size:18px}
    .kdn-dash-tight.is-exam [aria-hidden="true"][style*="height: 300px"]{height:266px!important}
    .kdn-dash-tight.is-exam h1{font-size:clamp(32px,3.8vw,48px)!important}
    .kdn-dash-tight.is-exam section:has(>div>h1) > div:first-child{gap:12px!important}
    .kdn-dash-tight.is-exam h1 + p{font-size:16px!important;line-height:1.6!important}
    .kdn-dash-tight.is-exam #kdn-dash-shortcuts{font-size:21px!important}
    .kdn-dash-tight.is-exam section[aria-labelledby="kdn-dash-shortcuts"]{margin-top:8px!important;gap:10px!important}
    .kdn-dash-tight.is-exam .kdn-sc,.kdn-dash-tight.is-exam .kdn-dash-zone{min-height:150px}
    .kdn-dash-tight.is-exam .kdn-sc-illo{width:80px;height:66px}
    .kdn-dash-tight.is-exam .kdn-dash-float{margin-top:-122px!important;padding:16px 20px 14px!important;gap:6px!important}
  }
  /* 선생님 ZONE 홈(새 디자인): 대시보드 바로가기와 같은 흰 카드. 평소 3열 2줄, 시험 기간 4열(성적 산출 3칸 + 최성보) 2줄. */
  .kdn-tz2{display:grid;gap:16px}
  .kdn-tz2-hero{display:flex;align-items:center;gap:12px 18px;flex-wrap:wrap;padding:20px 24px;border-radius:22px;background:radial-gradient(420px 160px at 100% 0%,rgba(226,83,26,.32),transparent),linear-gradient(160deg,#17181d,#2a221c);color:#f4f1ea}
  .kdn-tz2-hero .tx{display:grid;gap:4px;min-width:0;flex:1 1 360px}
  .kdn-tz2-hero small{font-size:13px;font-weight:700;color:#ffb089}
  .kdn-tz2-hero b{font-size:21px;font-weight:800;color:#fff;line-height:1.35;word-break:keep-all}
  .kdn-tz2-hero .chips{display:flex;gap:6px;flex-wrap:wrap}
  .kdn-tz2-hero .chips em{font-style:normal;padding:4px 11px;border-radius:99px;background:rgba(255,255,255,.1);border:1px solid rgba(255,255,255,.18);font-size:13px;font-weight:700;color:#e7e2d8}
  .kdn-tz2-hero .chips em.ex{background:#e2531a;border-color:#e2531a;color:#fff}
  .kdn-tz2-hero button{min-height:42px;padding:0 18px;border-radius:12px;border:0!important;background:#e2531a!important;color:#fff!important;font:inherit;font-size:14.5px;font-weight:800;cursor:pointer}
  .kdn-tz2-duo{cursor:default}.kdn-tz2-duo-acts{display:flex;flex-wrap:wrap;gap:8px;margin-top:auto;position:relative;z-index:1}
  .kdn-tz2-duo-acts button{display:inline-flex;align-items:center;gap:5px;min-height:36px;padding:0 13px;border-radius:10px;border:0!important;background:#c2410c!important;color:#fff!important;font:inherit;font-size:14px;font-weight:800;cursor:pointer}
  .kdn-tz2-duo-acts button.sub{background:color-mix(in srgb,#b42318 12%,var(--kdn-surface))!important;color:#b42318!important}
  .kdn-tz2-sep{display:flex;align-items:center;flex-wrap:wrap;gap:14px 18px;padding:18px 22px;border-radius:22px;border:1.5px solid color-mix(in srgb,#dc2626 34%,var(--kdn-line));background:linear-gradient(120deg,color-mix(in srgb,#dc2626 9%,var(--kdn-surface)),var(--kdn-surface) 70%)}
  .kdn-tz2-sep .ic{display:grid;place-items:center;flex:none;width:52px;height:52px;border-radius:16px;background:color-mix(in srgb,#dc2626 14%,var(--kdn-surface));color:#dc2626}
  .kdn-tz2-sep .tx{flex:1 1 360px;display:grid;gap:4px;min-width:0}.kdn-tz2-sep em{font-style:normal;font-size:12.5px;font-weight:800;color:#b91c1c;letter-spacing:.02em}[data-kd-ui="dark"] .kdn-tz2-sep em{color:#fca5a5}
  .kdn-tz2-sep b{font-size:19px;font-weight:800;color:var(--kdn-ink)}.kdn-tz2-sep span{font-size:14px;line-height:1.5;color:var(--kdn-ink-soft)}
  .kdn-tz2-sep .lv{display:flex;gap:6px;margin-top:4px;font-style:normal}.kdn-tz2-sep .lv s{text-decoration:none;padding:2px 9px;border-radius:999px;font-size:12px;font-weight:800}
  .kdn-tz2-sep .lv .must{background:color-mix(in srgb,#dc2626 15%,transparent);color:#b91c1c}.kdn-tz2-sep .lv .high{background:color-mix(in srgb,#ea580c 15%,transparent);color:#c2410c}.kdn-tz2-sep .lv .mid{background:color-mix(in srgb,#ca8a04 17%,transparent);color:#a16207}.kdn-tz2-sep .lv .low{background:color-mix(in srgb,#64748b 15%,transparent);color:#475569}
  .kdn-tz2-sep>button{display:inline-flex;align-items:center;gap:6px;min-height:46px;padding:0 20px;border-radius:13px;border:0!important;background:#dc2626!important;color:#fff!important;font:inherit;font-size:15px;font-weight:800;cursor:pointer;box-shadow:0 6px 16px rgba(220,38,38,.25)}
  .kdn-tz2-nosubj{display:flex;align-items:center;flex-wrap:wrap;gap:10px 16px;padding:14px 18px;border-radius:16px;background:color-mix(in srgb,#2563eb 8%,var(--kdn-surface));border:1px solid color-mix(in srgb,#2563eb 30%,var(--kdn-line))}
  .kdn-tz2-nosubj>div{flex:1 1 320px;display:grid;gap:2px}.kdn-tz2-nosubj b{font-size:15px;font-weight:800;color:var(--kdn-ink)}.kdn-tz2-nosubj span{font-size:13.5px;color:var(--kdn-ink-soft)}
  .kdn-tz2-nosubj button{min-height:40px;padding:0 16px;border-radius:11px;border:0!important;background:#2563eb!important;color:#fff!important;font:inherit;font-size:14px;font-weight:800;cursor:pointer}
  .kdn-tz2-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(270px,1fr));grid-auto-rows:minmax(150px,auto);gap:14px}
  .kdn-tz2.is-exam .kdn-tz2-grid{grid-template-columns:repeat(4,minmax(0,1fr))}
  .kdn-tz2-card{min-height:150px}.kdn-tz2-duo .kdn-sc-illo{display:none}
  .kdn-tz2-card.is-last{border-color:color-mix(in srgb,var(--kdn-accent) 45%,var(--kdn-line))}
  .kdn-tz2-tag{flex:none;padding:3px 10px;border-radius:99px;background:var(--kdn-surface-2);color:var(--kdn-ink-soft);font-size:12px;font-weight:700;white-space:nowrap}
  .kdn-tz2-card.is-last .kdn-tz2-tag{background:color-mix(in srgb,var(--kdn-accent) 14%,var(--kdn-surface));color:var(--kdn-accent-text)}
  .kdn-tz2-go{position:relative;z-index:1;margin-top:auto;display:inline-flex;align-items:center;gap:5px;font-size:14px;font-weight:800;color:var(--kdn-accent-text)}
  .kdn-tz2-card:hover .kdn-tz2-go svg{transform:translateX(3px)}.kdn-tz2-go svg{transition:transform .16s ease}
  .kdn-tz2-feature{grid-column:span 3;position:relative;overflow:hidden;display:flex;flex-direction:column;gap:12px;padding:20px 22px;border-radius:24px;border:1.5px solid #f8c7a7;background:linear-gradient(160deg,#fff3ea,var(--kdn-surface) 55%)}
  [data-kd-ui="dark"] .kdn-tz2-feature{border-color:rgba(249,115,22,.5);background:linear-gradient(160deg,rgba(249,115,22,.16),var(--kdn-surface) 55%)}
  .kdn-tz2-feature .hd{position:relative;z-index:1;display:flex;align-items:center;gap:10px}
  .kdn-tz2-feature .hd b{font-size:21px;font-weight:900;color:var(--kdn-ink)}
  .kdn-tz2-feature .badge{font-style:normal;padding:4px 11px;border-radius:99px;background:#ea580c;color:#fff;font-size:12.5px;font-weight:800}
  .kdn-tz2-feature>p{position:relative;z-index:1;margin:0;font-size:14.5px;color:var(--kdn-ink-soft)}
  .kdn-tz2-steps{position:relative;z-index:1;display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;margin:0;padding:0 100px 0 0;list-style:none}
  .kdn-tz2-steps li>button{flex:1;min-width:0;display:flex;align-items:center;gap:9px;padding:10px 12px;border:0;border-radius:13px;background:transparent;color:inherit;font:inherit;text-align:left;cursor:pointer}
  .kdn-tz2-steps li:hover{border-color:#f97316}
  .kdn-tz2-quick{display:flex;align-items:center;flex-wrap:wrap;gap:7px;margin:0 0 14px;padding:10px 14px;border:1px solid var(--kdn-line);border-radius:14px;background:var(--kdn-surface)}
  .kdn-tz2-quick{align-items:flex-start;flex-direction:column}
  .kdn-tz2-quick-row{display:flex;align-items:center;flex-wrap:wrap;gap:7px}
  .kdn-tz2-quick-row>small{min-width:40px;font-size:12px;font-weight:850;color:var(--kdn-muted)}
  .kdn-tz2-quick-row>button{display:inline-flex;align-items:center;gap:5px;height:32px;padding:0 12px;border:1px solid var(--kdn-control-line);border-radius:99px;background:var(--kdn-surface-2);color:var(--kdn-ink);font:inherit;font-size:13px;font-weight:800;cursor:pointer}
  .kdn-tz2-quick-row>button:hover{border-color:#f97316;color:#c2410c}
  .kdn-gcp-back{position:fixed;inset:0;z-index:90;display:grid;place-items:center;padding:16px;background:rgba(15,20,30,.45)}
  .kdn-gcp{width:min(520px,100%);max-height:calc(100vh - 32px);overflow:auto;display:grid;gap:14px;padding:22px;border-radius:20px;background:var(--kdn-surface);color:var(--kdn-ink);border:1px solid var(--kdn-line);box-shadow:0 24px 60px rgba(15,20,30,.28)}
  .kdn-gcp-head{display:grid;gap:4px}
  .kdn-gcp-head em{justify-self:start;font-style:normal;padding:3px 10px;border-radius:99px;background:#ea580c;color:#fff;font-size:12px;font-weight:850}
  .kdn-gcp-head b{font-size:19px;font-weight:900}
  .kdn-patch-list{display:grid;gap:12px;max-height:min(52vh,420px);overflow:auto}.kdn-patch-list section{display:grid;gap:6px;padding:12px 14px;border-radius:12px;background:var(--kdn-surface-2)}.kdn-patch-list b{font-size:14.5px;color:var(--kdn-ink)}.kdn-patch-list ul{margin:0;padding-left:18px;display:grid;gap:5px}.kdn-patch-list li{font-size:13.5px;line-height:1.55;color:var(--kdn-ink-soft)}
  .kdn-gcp-head span,.kdn-gcp-empty{font-size:13.5px;color:var(--kdn-muted);margin:0}
  .kdn-gcp-groups{display:grid;gap:10px}
  .kdn-gcp-class{display:flex;align-items:center;gap:12px;flex-wrap:wrap;padding:12px 14px;border-radius:14px;background:color-mix(in srgb,#ea580c 10%,transparent);border:1px solid color-mix(in srgb,#ea580c 35%,transparent)}
  .kdn-gcp-class>div{display:grid;gap:3px;flex:1 1 240px}
  .kdn-gcp-class b{font-size:14.5px;font-weight:900}
  .kdn-gcp-class span{font-size:12.5px;color:var(--kdn-muted)}
  .kdn-gcp-class button{display:inline-flex;align-items:center;gap:6px;height:36px;padding:0 14px;border:0;border-radius:10px;background:#ea580c;color:#fff;font:inherit;font-size:13.5px;font-weight:850;cursor:pointer}
  .kdn-gcp-row{display:grid;grid-template-columns:48px 1fr;align-items:start;gap:8px}
  .kdn-gcp-row>small{padding-top:8px;font-size:12.5px;font-weight:850;color:var(--kdn-muted)}
  .kdn-gcp-row>div{display:flex;flex-wrap:wrap;gap:7px}
  .kdn-gcp-row button{display:inline-flex;align-items:center;gap:5px;height:34px;padding:0 13px;border:1px solid var(--kdn-control-line);border-radius:99px;background:var(--kdn-surface-2);color:var(--kdn-ink);font:inherit;font-size:13.5px;font-weight:800;cursor:pointer}
  .kdn-gcp-row button:hover{border-color:#f97316;color:#c2410c}
  .kdn-gcp-foot{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
  .kdn-gcp-foot button{display:inline-flex;align-items:center;gap:6px;height:38px;padding:0 14px;border-radius:11px;font:inherit;font-size:13.5px;font-weight:850;cursor:pointer}
  .kdn-gcp-foot .ghost{border:1px solid var(--kdn-control-line);background:transparent;color:var(--kdn-ink-soft)}
  .kdn-gcp-foot .go{border:0;background:#ea580c;color:#fff}
  .kdn-tz2-quick>b{font-size:13px;font-weight:850;color:var(--kdn-ink);margin-right:4px}
  .kdn-tz2-quick>button{display:inline-flex;align-items:center;gap:5px;height:32px;padding:0 12px;border:1px solid var(--kdn-control-line);border-radius:99px;background:var(--kdn-surface-2);color:var(--kdn-ink);font:inherit;font-size:13px;font-weight:800;cursor:pointer}
  .kdn-tz2-quick>button:hover{border-color:#f97316;color:#c2410c}
  .kdn-tz2-steps li{display:flex;align-items:center;padding:0;border-radius:13px;background:var(--kdn-surface);border:1px solid var(--kdn-line);font-size:14px;font-weight:800;color:var(--kdn-ink);white-space:nowrap}
  .kdn-tz2-steps i{flex:none;width:24px;height:24px;border-radius:99px;display:grid;place-items:center;font-style:normal;font-size:12.5px;font-weight:900;background:var(--kdn-surface-2);color:var(--kdn-ink-soft)}
  .kdn-tz2-steps li.is-on{border-color:#f97316;box-shadow:0 0 0 2px rgba(249,115,22,.15)}.kdn-tz2-steps li.is-on i{background:#ea580c;color:#fff}
  .kdn-tz2-steps li.is-done{color:var(--kdn-muted)}.kdn-tz2-steps li.is-done i{background:#fed7aa;color:#9a3412}
  .kdn-tz2-feature .go{position:relative;z-index:1;align-self:flex-start;margin-top:auto;display:inline-flex;align-items:center;gap:6px;min-height:42px;padding:0 18px;border-radius:12px;border:0!important;background:#ea580c!important;color:#fff!important;font:inherit;font-size:14.5px;font-weight:800;cursor:pointer}
  .kdn-sc-illo.is-feature{right:16px;bottom:12px;width:110px;height:92px}
  @media (max-width:1100px){.kdn-tz2.is-exam .kdn-tz2-grid,.kdn-tz2-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.kdn-tz2-feature{grid-column:span 2}.kdn-tz2-steps{grid-template-columns:repeat(2,minmax(0,1fr));padding-right:0}}
  @media (max-width:640px){.kdn-tz2.is-exam .kdn-tz2-grid,.kdn-tz2-grid{grid-template-columns:minmax(0,1fr)}.kdn-tz2-feature{grid-column:auto}.kdn-sc-illo.is-feature{display:none}}
  @media (max-width:640px){.kdn-tz2-grid{grid-auto-rows:auto!important;gap:10px}.kdn-tz2-card{min-height:0!important;padding:14px 16px;border-radius:20px;gap:4px}.kdn-tz2-card .kdn-sc-illo{width:56px;height:46px}.kdn-tz2-card .kdn-sc-desc{padding-right:60px}.kdn-tz2-card .kdn-tz2-go,.kdn-tz2-card .kdn-tz2-duo-acts{margin-top:6px}}
  @media (max-height:860px){.kdn-tz2{gap:12px}.kdn-tz2-hero{padding:14px 22px}.kdn-tz2-grid{gap:12px;grid-auto-rows:minmax(160px,auto)}.kdn-tz2-card{min-height:160px}}
  /* 성적 산출 저장 상태 줄 */
  .kdn-save-bar{display:flex;align-items:center;flex-wrap:wrap;gap:6px 12px;padding:10px 16px;border-radius:14px;background:color-mix(in srgb,#f59e0b 9%,var(--kdn-surface));border:1px solid color-mix(in srgb,#f59e0b 35%,var(--kdn-line));font-size:13.5px;color:var(--kdn-ink-soft)}
  .kdn-save-bar.is-shared{background:color-mix(in srgb,#16a34a 8%,var(--kdn-surface));border-color:color-mix(in srgb,#16a34a 30%,var(--kdn-line))}
  .kdn-save-bar .dot{width:9px;height:9px;border-radius:99px;background:#f59e0b;flex:none}.kdn-save-bar.is-shared .dot{background:#16a34a}
  .kdn-save-bar b{font-size:14px;font-weight:800;color:var(--kdn-ink)}
  .kdn-save-bar strong{color:var(--kdn-ink);font-weight:800}
  .kdn-save-co{padding:3px 10px;border-radius:99px;background:color-mix(in srgb,#2563eb 12%,var(--kdn-surface));color:#1d4ed8;font-weight:800;font-size:13px}[data-kd-ui="dark"] .kdn-save-co{color:#93c5fd}
  .kdn-save-note{font-weight:700;color:#15803d}[data-kd-ui="dark"] .kdn-save-note{color:#86efac}
  .kdn-save-bar button{margin-left:auto;min-height:34px;padding:0 14px;border-radius:10px;border:0!important;background:var(--kdn-accent)!important;color:var(--kdn-accent-ink)!important;font:inherit;font-size:13.5px;font-weight:800;cursor:pointer}
  .kdn-calc{display:grid;grid-template-columns:minmax(0,1fr) minmax(360px,460px);gap:18px}
  @media (max-width:980px){.kdn-calc{grid-template-columns:minmax(0,1fr)}}
  .kdn-calc-input{display:flex;flex-direction:column;gap:20px;padding:26px 28px;border-radius:22px;background:var(--kdn-surface);border:1px solid var(--kdn-line)}
  .kdn-calc-head{display:flex;justify-content:space-between;align-items:flex-start;gap:12px;flex-wrap:wrap}
  .kdn-calc-head>div{display:grid;gap:4px}
  .kdn-calc-head b{font-size:22px;font-weight:800;color:var(--kdn-ink)}
  .kdn-calc-head span{font-size:14px;color:var(--kdn-muted)}
  .kdn-calc-head em{font-style:normal;padding:6px 12px;border-radius:999px;background:#e8f7ee;color:#166534;font-size:13px;font-weight:600;white-space:nowrap}
  .kdn-calc-row{display:grid;grid-template-columns:200px minmax(0,1fr);gap:16px}
  @media (max-width:640px){.kdn-calc-row{grid-template-columns:minmax(0,1fr)}}
  .kdn-calc-field{display:flex;flex-direction:column;gap:8px;font-size:14px;font-weight:600;color:var(--kdn-ink-soft)}
  .kdn-calc-field input,.kdn-calc-field select,.kdn-calc-static{height:60px;padding:0 16px;border-radius:14px;border:1.5px solid var(--kdn-control-line);background:var(--kdn-surface);color:var(--kdn-ink);font:inherit;font-size:17px;font-weight:600;box-sizing:border-box;display:flex;align-items:center}
  .kdn-calc-field.is-grade input{font-family:var(--kdn-num-font);font-size:28px;font-weight:700}
  .kdn-calc-choices{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
  .kdn-calc-choice{display:flex;flex-direction:column;gap:6px;align-items:flex-start;padding:16px 18px;border-radius:16px;border:1.5px solid var(--kdn-control-line);background:var(--kdn-surface);font:inherit;text-align:left;color:var(--kdn-ink);cursor:pointer}
  .kdn-calc-choice.is-on{border:2px solid var(--kdn-accent);background:var(--kdn-accent-soft)}
  .kdn-calc-choice b{font-size:16px;font-weight:800;display:inline-flex;gap:6px;align-items:center}
  .kdn-calc-choice b em{font-style:normal;font-size:11.5px;padding:2px 7px;border-radius:999px;background:var(--kdn-accent);color:var(--kdn-accent-ink)}
  .kdn-calc-choice span{font-size:13px;font-weight:500;color:var(--kdn-muted)}
  .kdn-calc-choice strong{font-family:var(--kdn-num-font);font-size:22px;font-weight:700;color:var(--kdn-ink-soft)}
  .kdn-calc-inline{display:flex;align-items:center;gap:12px;flex-wrap:wrap;font-size:14px;font-weight:600;color:var(--kdn-ink-soft)}
  .kdn-calc-inline select{height:44px;padding:0 14px;border-radius:12px;border:1.5px solid var(--kdn-control-line);background:var(--kdn-surface);color:var(--kdn-ink);font:inherit;font-size:15px}
  .kdn-calc-inline select:disabled{opacity:.5}
  .kdn-calc-inline small{font-size:13px;font-weight:500;color:var(--kdn-muted)}
  .kdn-calc-result{display:flex;flex-direction:column;gap:14px;padding:26px 28px;border-radius:22px;background:linear-gradient(160deg,#17181d 0%,#27211c 100%)!important;color:#f4f1ea;border:1px solid #3a2d24}
  .kdn-calc-eyebrow{font-size:14px;font-weight:600;color:#ffb089;letter-spacing:.04em}
  .kdn-calc-big{display:flex;align-items:baseline;gap:12px}
  .kdn-calc-big b{font-family:var(--kdn-num-font);font-size:80px;font-weight:700;line-height:.95;letter-spacing:-.03em;color:#ffffff}
  .kdn-calc-big span{font-size:16px;color:#cfccc5}
  .kdn-calc-sub{font-size:15px;color:#cfccc5}
  .kdn-calc-sub b{color:#ffffff;font-weight:600}
  .kdn-calc-scale{position:relative;height:40px;margin-top:4px}
  .kdn-calc-scale .track{position:absolute;left:0;right:0;top:16px;height:8px;border-radius:999px;background:rgba(255,255,255,.14)}
  .kdn-calc-scale .band{position:absolute;top:12px;height:16px;min-width:8px;border-radius:6px;background:rgba(255,122,61,.45)}
  .kdn-calc-scale .ghost{position:absolute;top:8px;width:3px;height:24px;margin-left:-1.5px;border-radius:2px;background:#9aa0ab}
  .kdn-calc-scale .mark{position:absolute;top:4px;width:4px;height:32px;margin-left:-2px;border-radius:2px;background:#ff7a3d}
  .kdn-calc-axis{display:flex;justify-content:space-between;font-size:12px;color:#9aa0ab;margin-top:-8px}
  .kdn-calc-compare{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
  .kdn-calc-compare>div{display:flex;flex-direction:column;gap:4px;padding:12px 14px;border-radius:14px;background:rgba(255,255,255,.06)}
  .kdn-calc-compare>div.is-accent{background:rgba(255,122,61,.14)}
  .kdn-calc-compare span{font-size:12.5px;color:#9aa0ab}
  .kdn-calc-compare>div.is-accent span{color:#ffb089}
  .kdn-calc-compare b{font-family:var(--kdn-num-font);font-size:22px;color:#ffffff}
  .kdn-calc-compare b small{font-size:13px;color:#ffb089}
  .kdn-calc-result p{margin:0;font-size:12.5px;line-height:1.6;color:#9aa0ab}
  .kdn-calc-next{margin-top:auto;min-height:52px;border-radius:14px;border:0;background:#ff7a3d;color:#1b1006;font:inherit;font-size:16px;font-weight:800;cursor:pointer}
  /* NAVI: 선택된 큰 탭은 주황 그라데이션, 기준 설정 안 작은 단계는 얇은 진행 줄, 패널 위쪽 강조선 */
  :root .susi-beta-view-tabs button[role="tab"][aria-selected="true"]{background:linear-gradient(135deg,#ff8a4c,#d9480f)!important;border-color:transparent!important;box-shadow:0 8px 20px rgba(217,72,15,.28)!important;color:#ffffff!important}
  :root .susi-beta-view-tabs button[role="tab"][aria-selected="true"] b,:root .susi-beta-view-tabs button[role="tab"][aria-selected="true"] small{color:#ffffff!important;opacity:.95}
  :root .susi-beta-view-toolbar [role="tab"][aria-selected="true"]>span{background:#ffffff!important;color:#d9480f!important}
  /* 페이지 단계 탭: 각 단계를 테두리 있는 칸으로 나누고, 현재 단계는 진한 칸으로 확실히 구분 */
  .kdn-substeps{display:grid!important;grid-auto-flow:column;grid-auto-columns:minmax(0,1fr);gap:10px!important;padding:0!important;margin:20px 0 16px!important;background:transparent!important;border:0!important}
  @media (max-width:760px){.kdn-substeps{grid-auto-flow:row}}
  .kdn-substeps button{position:relative;padding:12px 16px!important;border-radius:14px!important;border:1.5px solid var(--kdn-line)!important;background:var(--kdn-surface)!important;box-shadow:none!important;transition:border-color .15s,background .15s}
  .kdn-substeps button:hover{border-color:var(--kdn-control-line)!important;background:var(--kdn-surface-2)!important}
  .kdn-substeps button.is-active{background:var(--kdn-ink)!important;border-color:var(--kdn-ink)!important;box-shadow:0 8px 20px rgba(20,24,33,.18)!important}
  .kdn-substeps button.is-active>b{color:var(--kdn-surface)!important}
  .kdn-substeps button.is-active>small{color:var(--kdn-surface)!important;opacity:.75}
  .kdn-substeps button.is-active>span{background:var(--kdn-accent)!important;color:var(--kdn-accent-ink)!important}
  .kdn-accent-panel{position:relative;overflow:hidden}
  .kdn-accent-panel::before{content:"";position:absolute;left:0;right:0;top:0;height:3px;background:linear-gradient(90deg,#ff8a4c,#d9480f 60%,transparent)}
  .kdn-step-badge{background:linear-gradient(135deg,#ff8a4c,#d9480f)!important;color:#ffffff!important;border-radius:999px!important;box-shadow:0 3px 8px rgba(217,72,15,.3)}
  /* 관리자 시간표 데이터: 4단계 + 보조 보기 탭, 업로드 안의 파일 선택 → 미리보기 → 반영 표시 */
  .kdn-admin-steps{grid-template-columns:repeat(4,minmax(0,1fr));margin:6px 0 14px}
  .kdn-admin-aux-tabs{display:flex;gap:6px;flex-wrap:wrap;margin:10px 0 10px}
  .kdn-admin-aux-tabs button{display:inline-flex;align-items:center;gap:6px;min-height:34px;padding:0 12px;border-radius:999px;border:1px solid var(--kdn-control-line);background:var(--kdn-surface);color:var(--kdn-ink-soft);font-size:13px;font-weight:600;cursor:pointer}
  .kdn-admin-aux-tabs button[aria-pressed="true"]{border-color:var(--kdn-accent);background:var(--kdn-accent-soft);color:var(--kdn-accent-text);font-weight:800}
  .kdn-upload-stages{display:flex;gap:8px;flex-wrap:wrap;margin:0 0 12px}
  .kdn-upload-stages span{display:inline-flex;align-items:center;gap:8px;min-height:34px;padding:0 14px 0 6px;border-radius:999px;border:1px solid var(--kdn-line);background:var(--kdn-surface);color:var(--kdn-muted);font-size:13.5px;font-weight:600}
  .kdn-upload-stages span b{width:24px;height:24px;border-radius:999px;display:inline-flex;align-items:center;justify-content:center;background:var(--kdn-surface-2);color:var(--kdn-ink-soft);font-size:12.5px}
  .kdn-upload-stages span.is-active{border-color:var(--kdn-accent);background:var(--kdn-accent-soft);color:var(--kdn-accent-text)}
  .kdn-upload-stages span.is-active b{background:var(--kdn-accent);color:var(--kdn-accent-ink)}
  .kdn-upload-stages span.is-done{color:var(--kdn-ink-soft)}
  .kdn-upload-box.is-collapsed{display:none!important}
  .kdn-upload-done{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;margin:0 0 12px;padding:12px 16px;border-radius:12px;border:1px solid #9fd6b2;background:#eaf8ef;color:#1d5c34;font-size:14px}
  .kdn-upload-done button{min-height:40px;padding:0 16px;border-radius:10px;border:0;background:var(--kdn-accent);color:var(--kdn-accent-ink);font-weight:800;cursor:pointer}
  /* 성적 산출·최성보: 진한 배너 대신 대시보드식 페이지 머리(큰 제목 + 설명 + 오른쪽 버튼).
     주요 동작(학교 공동 저장 / 출결 확인 저장)만 강조색, 나머지는 테두리 버튼 */
  .kdn-notice-hero{background:transparent!important;border:0!important;box-shadow:none!important;padding:6px 2px 4px!important;color:var(--kdn-ink)!important}
  .kdn-notice-hero span{color:var(--kdn-accent-text)!important;font-size:13px!important;font-weight:600!important;opacity:1!important}
  .kdn-notice-hero h1{color:var(--kdn-ink)!important;font-size:30px!important;font-weight:900!important;letter-spacing:-.025em!important;margin:4px 0!important}
  .kdn-notice-hero p{color:var(--kdn-muted)!important;font-size:15px!important;font-weight:500!important;opacity:1!important;margin:0!important}
  .teacher-grade-hero,.minimum-hero{background:transparent!important;border:0!important;box-shadow:none!important;padding:6px 2px 4px!important;color:var(--kdn-ink)!important;align-items:end!important}
  .teacher-grade-hero::before,.teacher-grade-hero::after,.minimum-hero::before,.minimum-hero::after{display:none!important}
  .teacher-grade-hero-copy>div:first-child,.minimum-hero>div:first-child>span:first-child{color:var(--kdn-accent-text)!important;font-size:13px!important;font-weight:600!important;opacity:1!important;letter-spacing:.01em}
  .teacher-grade-hero h2,.minimum-hero h2{color:var(--kdn-ink)!important;font-size:30px!important;font-weight:900!important;letter-spacing:-.025em!important;margin:4px 0 4px!important;line-height:1.2!important}
  .teacher-grade-hero p,.minimum-hero p{color:var(--kdn-muted)!important;font-size:15px!important;font-weight:500!important;opacity:1!important;margin:0!important}
  .teacher-grade-hero-actions button,.minimum-hero-actions button{min-height:42px!important;padding:0 16px!important;border-radius:12px!important;border:1px solid var(--kdn-control-line)!important;background:var(--kdn-surface)!important;color:var(--kdn-ink)!important;font-size:14px!important;font-weight:700!important;box-shadow:none!important;opacity:1}
  .teacher-grade-hero-actions button.is-primary,.minimum-hero-actions button:nth-child(2){background:var(--kdn-accent)!important;border-color:var(--kdn-accent)!important;color:var(--kdn-accent-ink)!important}
  .teacher-grade-hero-actions button:disabled,.minimum-hero-actions button:disabled{opacity:.45!important;cursor:not-allowed}
  .teacher-grade-hero-actions,.minimum-hero-actions{display:flex!important;flex-wrap:wrap;gap:8px!important;justify-content:flex-end}
  /* 화면 안 보조 탭(성적 산출/데이터 관리, 현황 확인/데이터 관리): 알약 묶음 */
  .teacher-grade-module-tabs{justify-self:start;align-self:start}
  .teacher-grade-module-tabs,.minimum-module-toolbar>div:first-child{display:inline-flex!important;gap:2px!important;padding:4px!important;border-radius:14px!important;background:var(--kdn-surface-2)!important;border:1px solid var(--kdn-line)!important;box-shadow:none!important;width:auto!important}
  .teacher-grade-module-tabs button,.minimum-module-toolbar>div:first-child button{min-height:38px!important;padding:0 14px!important;border-radius:10px!important;border:0!important;background:transparent!important;color:var(--kdn-ink-soft)!important;font-size:14px!important;font-weight:600!important;box-shadow:none!important}
  .teacher-grade-module-tabs button[style*="kdn-accent"],.minimum-module-toolbar>div:first-child button[style*="kdn-accent"]{background:var(--kdn-surface)!important;color:var(--kdn-accent-text)!important;font-weight:800!important;box-shadow:0 1px 3px rgba(20,24,33,.14)!important}
  .minimum-open-gradecalc{color:var(--kdn-ink-soft)!important}
  /* NAVI 대학 상세: 검색·필터·적용 조건을 한 상자(툴바)로. 검색 줄이 맨 위 */
  .kdn-navi-toolbar{display:flex;flex-direction:column;gap:14px;padding:16px 18px;border:1px solid var(--kdn-line);border-radius:16px;background:var(--kdn-surface)}
  .kdn-navi-toolbar>*{border:0!important;background:transparent!important;box-shadow:none!important;padding:0!important}
  .kdn-navi-toolbar>.susi-beta-detail-search{order:-1}
  .kdn-navi-toolbar>.susi-beta-result-controls+div{padding-top:12px!important;border-top:1px solid var(--kdn-line)!important}
  .kdn-navi-toolbar label>span{font-size:13px!important}
  /* NAVI 결과 카드: 전형별 '수시지원 추가'는 테두리 버튼으로(강조 버튼이 너무 많지 않게), 펼친 상세는 전형 카드를 넓게 */
  .susi-beta-result-card button.kd-support-plan-button.kd-support-plan-button.is-compact:not(.is-saved){background:transparent;color:var(--kdn-accent-text);border-color:var(--kdn-accent);box-shadow:none;min-height:38px}
  .susi-beta-result-card button.kd-support-plan-button.kd-support-plan-button.is-compact:not(.is-saved):hover{background:var(--kdn-accent);color:var(--kdn-accent-ink)}
  .kdn-result-body{display:grid!important;grid-template-columns:minmax(0,1fr)!important}
  .kdn-result-body>.susi-beta-result-identity{order:2;display:grid!important;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:10px;align-items:start}
  /* 관리자: 상단 탭 줄을 왼쪽 메뉴로 */
  .kdn-admin-layout{display:flex;flex-wrap:wrap;gap:20px;align-items:flex-start}
  .kdn-admin-layout>.kdn-admin-nav{flex:1 1 210px;max-width:260px;flex-direction:column!important;flex-wrap:nowrap!important;gap:4px!important;padding:10px;border-radius:20px;background:var(--kdn-surface);border:1px solid var(--kdn-line);position:sticky;top:84px}
  .kdn-admin-layout>.kdn-admin-nav>button{width:100%;justify-content:flex-start;min-height:44px;padding:0 14px!important;font-size:14px!important;border-radius:12px!important;border-color:transparent!important}
  .kdn-admin-layout>.kdn-admin-main{flex:999 1 640px;min-width:0}
  @media (max-width:760px){.kdn-admin-layout>.kdn-admin-nav{max-width:none;flex-direction:row!important;overflow-x:auto;position:static}.kdn-admin-layout>.kdn-admin-nav>button{width:auto;flex:none;white-space:nowrap}}
  /* 시간표: 지금 교시 칸 강조(화면에서만) */
  @media screen{.kdn-now-cell{box-shadow:inset 0 0 0 3px var(--kdn-accent)!important;position:relative}}
  /* 상담 기록: 날짜순 타임라인(최근 기록에 강조색 점) */
  .kdn-note-timeline:has(>.counseling-print-note){position:relative;margin-left:6px;padding-left:22px!important;border-left:2px solid var(--kdn-line)}
  .kdn-note-timeline>.counseling-print-note{position:relative}
  .kdn-note-timeline>.counseling-print-note::before{content:"";position:absolute;left:-31px;top:18px;width:12px;height:12px;border-radius:50%;background:var(--kdn-line);box-shadow:0 0 0 3px var(--kdn-bg)}
  .kdn-note-timeline>.counseling-print-note:first-child::before{background:var(--kdn-accent)}
  .kd-legacy-section-header{display:none!important}
  .kd-quick-links-trigger{background:var(--kdn-surface-2)!important;color:var(--kdn-ink)!important;border-color:var(--kdn-line)!important}
  .kd-history-edge{background:var(--kdn-surface)!important;color:var(--kdn-ink-soft)!important;border-color:var(--kdn-line)!important}
  .kd-history-edge:hover:not(:disabled){background:var(--kdn-accent)!important;color:var(--kdn-accent-ink)!important;border-color:var(--kdn-accent)!important}
  @media (max-width: 760px){
    .kdn-nav-inner{gap:10px!important;padding:10px 14px 0!important}
    .kdn-nav-tabs{order:3;flex:1 1 100%!important;flex-wrap:nowrap!important;overflow-x:auto;scrollbar-width:none;margin:0 -14px;padding:0 6px}
    .kdn-nav-tabs::-webkit-scrollbar{display:none}
    .kdn-nav-tabs>button{white-space:nowrap;padding:12px 10px 10px!important;flex:none}
    .kdn-nav-actions{gap:6px!important}
    .kdn-brand-sub{display:none}
    .kdn-nav-clock-date,.kdn-nav-clock-period{display:none}
    .kdn-mode-long{display:none}.kdn-mode-short{display:inline}
  }
  /* 학생 화면 탭(성적·진학): 한 줄 탭 + 묶음 사이 가는 세로선, 마우스 올림·눌림 반응 */
  .kdn-wgroup{align-items:center!important}
  .kdn-wgroup>span{align-self:center}
  .kdn-wtab{transition:color .15s ease,box-shadow .2s ease,background-color .15s ease}
  .kdn-wtab:hover{color:var(--kdn-ink)!important;background:color-mix(in srgb,var(--kdn-ink) 4%,transparent)!important}
  .kdn-wtab[aria-selected="true"]:hover{background:transparent!important}
  .kdn-wtab:active{background:color-mix(in srgb,var(--kdn-ink) 8%,transparent)!important}
  .kdn-wtab:focus-visible{outline:2px solid var(--kdn-accent);outline-offset:-2px;border-radius:6px}
  .kdn-empty-cta{transition:transform .12s ease,filter .15s ease}.kdn-empty-cta:hover{filter:brightness(1.06)}.kdn-empty-cta:active{transform:scale(.97)}
  /* 관리자 홈 카드: 카드마다 다른 색 대신 중립색 하나, '확인 필요'만 강조색 띠로 구분 */
  .kdn-ah-card,.kdn-ah-card[class*="is-"]{--a:var(--kdn-ink-soft);border-top:1px solid var(--kdn-line)!important;border-radius:14px;transition:transform .18s ease,box-shadow .18s ease,border-color .18s ease}
  .kdn-ah-card:hover{border-color:color-mix(in srgb,var(--kdn-ink) 22%,var(--kdn-line))!important}
  .kdn-ah-card:active{transform:translateY(0) scale(.99)}
  .kdn-ah-card .ic{background:var(--kdn-surface-2)!important;color:var(--kdn-ink-soft)!important;border:1px solid var(--kdn-line)}
  .kdn-ah-card small{font-size:13px}
  .kdn-ah-card .bar i{background:var(--kdn-accent)!important}
  .kdn-ah-card.is-todo{box-shadow:none!important;border-color:color-mix(in srgb,var(--kdn-accent) 45%,var(--kdn-line))!important}
  .kdn-ah-card.is-todo:hover{box-shadow:0 10px 22px rgba(31,36,48,.1)!important}
  .kdn-ah-card .flag{background:color-mix(in srgb,var(--kdn-accent) 12%,var(--kdn-surface))!important;color:var(--kdn-accent-text,var(--kdn-accent))!important;font-size:12px}
  .kdn-ah-card.is-todo .ic{color:var(--kdn-accent)!important}
  /* 선생님 ZONE 위쪽 업무 탭: 성적·진학과 같은 밑줄 탭(묶음 색·상자·세로선 없이, 묶음 이름은 회색 작은 글씨) */
  .kd-tz-group,.kd-tz-group[data-tone]{--g:var(--kdn-line)!important}
  .kd-tz-toolbar{gap:8px 28px!important;padding:12px 16px 0!important;align-items:flex-end!important}
  .kd-tz-group[data-tone]:not([data-tone="home"]) .kd-tz-label::before{display:none!important}
  .kd-tz-label{font-size:13px!important;font-weight:700!important;color:var(--kdn-muted)!important;padding-left:2px!important}
  .kd-tz-row,.kd-tz-group[data-tone="home"] .kd-tz-row{padding:0!important;border:0!important;border-radius:0!important;background:transparent!important;gap:4px!important}
  .kd-tz-group[data-tone] .kd-tz-tab+.kd-tz-tab::before{display:none!important}
  .kd-tz-tab{min-height:44px!important;padding:0 10px!important;border-radius:0!important;font-size:15px!important;font-weight:650!important;background:transparent!important;box-shadow:inset 0 -2px 0 transparent!important;transition:color .15s ease,box-shadow .2s ease,background-color .15s ease}
  .kd-tz-tab:not([aria-current]):hover{background:color-mix(in srgb,var(--kdn-ink) 4%,transparent)!important;color:var(--kdn-ink)!important}
  .kd-tz-tab:active{background:color-mix(in srgb,var(--kdn-ink) 8%,transparent)!important}
  .kd-tz-tab[aria-current="page"]{background:transparent!important;color:var(--kdn-ink)!important;font-weight:800!important;box-shadow:inset 0 -2px 0 var(--kdn-accent)!important}
  .kd-tz-scope{padding-bottom:8px}
  @media (max-width:1400px){.kd-tz-tab{padding:0 8px!important;font-size:14.5px!important}.kd-tz-toolbar{gap:8px 20px!important}}
  /* 선생님 ZONE 카드: 장식 그림 대신 제목 앞 작은 아이콘 칩, 마우스 올리면 2px 떠요 */
  .kdn-tz2-card .kdn-sc-head{justify-content:flex-start;align-items:center}.kdn-tz2-card .kdn-tz2-tag{margin-left:auto}
  .kdn-tz2-ic{display:inline-grid;place-items:center;flex:none;width:34px;height:34px;border-radius:10px;background:var(--kdn-surface-2);border:1px solid var(--kdn-line);color:var(--kdn-ink-soft)}
  .kdn-tz2-ic svg{width:18px;height:18px}
  .kdn-tz2-card.is-last .kdn-tz2-ic{color:var(--kdn-accent)}
  .kdn-tz2-card .kdn-sc-desc{padding-right:0!important}
  .kdn-tz2-card{transition:transform .18s ease,box-shadow .18s ease,border-color .18s ease}.kdn-tz2-card:hover{transform:translateY(-2px)}.kdn-tz2-card:active{transform:translateY(0) scale(.99)}
  /* 담당 과목 안내 띠: 파란색 대신 중립 바탕 + 강조색 버튼 하나 */
  .kdn-tz2-nosubj{background:var(--kdn-surface)!important;border:1px solid var(--kdn-line)!important;box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--kdn-accent) 45%,transparent)}
  .kdn-tz2-nosubj span{font-size:14px!important}
  .kdn-tz2-nosubj button{background:var(--kdn-accent)!important;color:var(--kdn-accent-ink)!important;transition:transform .12s ease,filter .15s ease}.kdn-tz2-nosubj button:hover{filter:brightness(1.06)}.kdn-tz2-nosubj button:active{transform:scale(.97)}
  @media (prefers-reduced-motion: reduce){.kdn-wtab,.kdn-empty-cta,.kdn-ah-card,.kd-tz-tab,.kdn-tz2-card,.kdn-tz2-nosubj button{transition:none}.kdn-ah-card:hover,.kdn-tz2-card:hover{transform:none}}
  /* ===== 업무 화면 왼쪽 메뉴(WorkRail) · 메뉴별 색 · 선생님 ZONE 홈(오늘 띠·바로가기) ===== */
  /* 메뉴별 색: 성적·진학 파랑 · 시간표 청록 · 관리자 흑연(선생님 ZONE·최소성취수준은 기본 주황). 상태색(초록·빨강)은 그대로 */
  .kdn-app{--kdr-sec:#cf4a12}
  .kdn-app[data-kd-sec="grades"]{--kdr-sec:#1d4ed8;--kdn-accent:#1d4ed8;--kdn-accent-ink:#ffffff;--kdn-accent-soft:#eaf0fd;--kdn-accent-text:#1e40af}
  .kdn-app[data-kd-sec="timetable"]{--kdr-sec:#0b6e64;--kdn-accent:#0b6e64;--kdn-accent-ink:#ffffff;--kdn-accent-soft:#e3f4f1;--kdn-accent-text:#0a5f56}
  .kdn-app[data-kd-sec="admin"]{--kdr-sec:#334155;--kdn-accent:#334155;--kdn-accent-ink:#ffffff;--kdn-accent-soft:#edf0f4;--kdn-accent-text:#1e293b}
  :root[data-kd-ui="dark"] .kdn-app[data-kd-sec]{
    --kdr-sec:var(--kdn-accent);--kdn-accent:inherit;--kdn-accent-ink:inherit;--kdn-accent-soft:inherit;--kdn-accent-text:inherit
  }
  .kdn-app[data-kd-sec]>.kdn-top-nav{box-shadow:inset 0 3px 0 var(--kdr-sec)}
  /* 왼쪽 메뉴: 위쪽 메뉴 바로 아래부터 화면 끝까지 고정. 761px 이상에서만(폰은 위쪽 탭 그대로) */
  .kdr-rail{display:none}
  @media (min-width:761px){
    .kdn-app:has(.kdr-rail){--kdr-w:212px;padding-left:var(--kdr-w)!important}
    .kdn-app:has(.kdr-rail)>.kdn-top-nav{margin-left:calc(-1 * var(--kdr-w))}
    /* 오른쪽 패널이 켜진 넓은 화면: 왼쪽 메뉴와 오른쪽 패널 사이 한가운데(양쪽 틈 같게) */
    :root[data-kd-rails="on"] .kdn-app:has(.kdr-rail){padding-left:calc(var(--kdr-w) + 16px)!important}
    :root[data-kd-rails="on"] .kdn-app:has(.kdr-rail)>.kdn-top-nav{margin-left:calc(-1 * (var(--kdr-w) + 16px))}
    /* 왼쪽 메뉴 오른쪽 공간에서 [내용 + 오른쪽 패널]을 조금 오른쪽으로: 남는 틈을 왼쪽 8 : 오른쪽 2로 나눠요(내용과 패널 사이 24px).
       --kdr-x = (화면 - 메뉴 - 내용 최대 1440 - 패널 260 - 사이 4 - 패널 바깥 20) / 2, 0 이상 */
    :root[data-kd-rails="on"] .kdn-app:has(.kdr-rail){--kdr-x:max(0px,calc((100vw - var(--kdr-w) - 1724px) / 2));padding-left:calc(var(--kdr-w) + var(--kdr-x) * 1.6)!important;padding-right:calc(284px + var(--kdr-x) * .4)!important}
    :root[data-kd-rails="on"] .kdn-app:has(.kdr-rail)>.kdn-top-nav{margin-left:calc(-1 * (var(--kdr-w) + var(--kdr-x) * 1.6));margin-right:calc(-1 * (284px + var(--kdr-x) * .4))}
    :root[data-kd-rails="on"] .kdn-app:has(.kdr-rail) .kdn-rail.is-right{right:calc(20px + var(--kdr-x) * .4)}
    .kdn-app:has(.kdr-rail) .kdn-rail.is-left{display:none!important}
    .kdr-rail{display:block;position:fixed;left:0;top:var(--kdr-top,68px);bottom:0;z-index:31;width:var(--kdr-w,212px);background:#23262e;color:#d6d9df;border-right:1px solid #1b1d23;box-sizing:border-box}
    .kdn-app:has(.kdr-rail) .kd-tz-toolbar,.kdn-app:has(.kdr-rail) .kdn-wtabs,.kdn-app:has(.kdr-rail) .kdn-admin-layout>.kdn-admin-nav{display:none!important}
    .kdn-app:has(.kdr-rail) .kdn-work-bar>div{padding-bottom:12px!important}
  }
  /* 오른쪽 패널이 없을 때는 메뉴 오른쪽 남은 공간의 한가운데에 내용을 둬요(오른쪽에 메뉴 폭만큼 비우면 왼쪽으로 쏠려 보여서 뺌) */
  @media (min-width:761px) and (max-width:1200px){.kdn-app:has(.kdr-rail){--kdr-w:200px}.kdr-item{gap:9px;padding:0 10px;font-size:14.5px}.kdr-b{padding:0 6px}}
  :root[data-kd-ui="dark"] .kdr-rail{background:#0d0e12;border-right-color:#22242b}
  .kdr-scroll{height:100%;overflow-y:auto;overscroll-behavior:contain;padding:16px 0 20px 10px;box-sizing:border-box;scrollbar-width:thin;scrollbar-color:#454a55 transparent}
  .kdr-group+.kdr-group{margin:16px 10px 0 0;padding-top:16px;border-top:1px solid #343843}
  :root[data-kd-ui="dark"] .kdr-group+.kdr-group{border-top-color:#25272e}
  .kdr-h{display:flex;align-items:center;gap:7px;margin:0 10px 8px;font-size:13px;font-weight:700;letter-spacing:0;color:#aab0ba}
  .kdr-h::before{content:"";width:6px;height:6px;border-radius:50%;background:var(--kdr-sec)}
  .kdr-group+.kdr-group .kdr-item{margin-right:-10px;width:calc(100% + 10px)}
  .kdr-item{position:relative;display:flex;align-items:center;gap:11px;width:100%;min-height:42px;margin:1px 0;padding:0 12px;border:0;border-radius:10px 0 0 10px;background:none;color:#d6d9df;font:inherit;font-size:15px;font-weight:600;letter-spacing:-.01em;text-align:left;cursor:pointer;transition:background-color .15s ease,color .15s ease}
  .kdr-item:hover{background:#30343e;color:#ffffff}
  :root[data-kd-ui="dark"] .kdr-item:hover{background:#1c1e24}
  .kdr-item:active{transform:translateX(1px)}
  .kdr-item:focus-visible{outline:2px solid var(--kdr-sec);outline-offset:-2px}
  .kdr-item[aria-current="page"]{background:var(--kdn-bg);color:var(--kdn-ink);font-weight:800}
  
  .kdr-ic{display:inline-flex;flex:none;color:#aeb3bc}.kdr-item:hover .kdr-ic{color:#ffffff}.kdr-item[aria-current="page"] .kdr-ic{color:var(--kdn-accent-text)}
  .kdr-tx{flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .kdr-ext{flex:none;color:#8f96a1}.kdr-item:hover .kdr-ext{color:#ffffff}
  .kdr-b{flex:none;display:inline-grid;place-items:center;min-width:22px;height:22px;padding:0 7px;border-radius:99px;box-sizing:border-box;font-size:13px;font-weight:800;line-height:1;font-variant-numeric:tabular-nums;white-space:nowrap}
  .kdr-b.cnt{background:var(--kdr-sec);color:#ffffff}
  :root[data-kd-ui="dark"] .kdr-b.cnt{color:#111215}
  .kdr-b.dd{background:#343843;color:#e8eaee}.kdr-b.dd.hot{background:#5a2d17;color:#ffc4a3}
  .kdr-b.rec{width:22px;padding:0;background:#343843;color:#dfe2e7}
  .kdr-b.new{width:22px;padding:0;background:#1f7a4d;color:#ffffff}
  .kdr-b.dot{min-width:0;width:8px;height:8px;padding:0;background:var(--kdr-sec)}
  .kdr-item[aria-current="page"] .kdr-b.dd,.kdz-tile .kdr-b.dd{background:var(--kdn-surface-2);color:var(--kdn-ink-soft)}
  .kdr-item[aria-current="page"] .kdr-b.dd.hot,.kdz-tile .kdr-b.dd.hot{background:#fdecea;color:#b42318}
  :root[data-kd-ui="dark"] .kdr-item[aria-current="page"] .kdr-b.dd.hot,:root[data-kd-ui="dark"] .kdz-tile .kdr-b.dd.hot{background:#3a1b1a;color:#fca5a5}
  .kdr-item[aria-current="page"] .kdr-b.rec,.kdz-tile .kdr-b.rec{background:var(--kdn-surface-2);color:var(--kdn-ink-soft)}
  .kdz-tile .kdr-b.cnt{background:var(--kdn-accent);color:var(--kdn-accent-ink)}
  .kdr-foot{margin:18px 10px 0 0;padding:16px 10px 0;border-top:1px solid #343843}
  :root[data-kd-ui="dark"] .kdr-foot{border-top-color:#25272e}
  .kdr-scope .kdr-h{margin:0 0 8px}
  .kdr-sel{display:flex;gap:6px}
  .kdr-rail .kdr-sel select{flex:1 1 0;min-width:0;height:36px;padding:0 8px;border-radius:9px!important;border:1px solid #454a55!important;background-color:#2c3039!important;color:#f1f2f4!important;font:inherit;font-size:14px!important;font-weight:700;cursor:pointer;box-shadow:none!important}
  :root[data-kd-ui="dark"] .kdr-rail .kdr-sel select{background-color:#17181d!important;border-color:#30333b!important}
  .kdr-sel select:focus-visible{outline:2px solid var(--kdr-sec);outline-offset:1px}
  .kdr-legend{display:grid;grid-template-columns:repeat(2,auto);justify-content:start;gap:9px 14px;margin:18px 10px 0 0;padding:16px 10px 0;border-top:1px solid #343843;font-size:13px;font-weight:600;color:#b9bec7}
  :root[data-kd-ui="dark"] .kdr-legend{border-top-color:#25272e}
  .kdr-legend>span{display:flex;align-items:center;gap:6px}
  @media print{.kdr-rail{display:none!important}.kdn-app:has(.kdr-rail){padding-left:0!important}}
  @media (prefers-reduced-motion: reduce){.kdr-item{transition:none}.kdr-item:active{transform:none}}
  /* 선생님 ZONE 홈: 오늘 띠 */
  .kdz-today{display:grid;gap:14px;margin:0 0 18px}
  .kdz-head{display:flex;align-items:center;flex-wrap:wrap;gap:10px 16px;padding-bottom:14px;border-bottom:1px solid var(--kdn-line)}
  .kdz-head h2{margin:0;font-size:22px;font-weight:800;letter-spacing:-.02em;color:var(--kdn-ink);line-height:1.2}
  .kdz-chips{display:flex;flex-wrap:wrap;gap:6px;margin-left:auto}
  .kdz-chips em{font-style:normal;padding:4px 11px;border-radius:99px;background:var(--kdn-surface-2);border:1px solid var(--kdn-line);font-size:13.5px;font-weight:700;color:var(--kdn-ink-soft)}
  .kdz-chips em.ex{background:var(--kdn-accent-soft);border-color:transparent;color:var(--kdn-accent-text)}
  .kdz-cards{display:grid;grid-template-columns:minmax(0,1.6fr) minmax(0,1fr);gap:14px}.kdz-cards.is-one{grid-template-columns:minmax(0,1fr)}
  .kdz-now,.kdz-next{display:flex;align-items:center;justify-content:space-between;gap:18px;padding:16px 20px;border-radius:16px;border:1px solid var(--kdn-line);background:var(--kdn-surface)}
  .kdz-next{display:grid;align-content:center;justify-content:start;gap:4px}
  .kdz-now .tx{display:grid;gap:4px;min-width:0}
  .kdz-now b{margin-top:2px;font-size:20px;font-weight:800;letter-spacing:-.02em;color:var(--kdn-ink);line-height:1.2}
  .kdz-next b{margin-top:2px;font-size:20px;font-weight:800;letter-spacing:-.02em;color:var(--kdn-ink);line-height:1.2}
  .kdz-now .sub,.kdz-next .sub{font-size:15px;font-weight:500;color:var(--kdn-ink-soft);font-variant-numeric:tabular-nums}
  .kdz-tag{display:inline-flex;align-items:center;gap:7px;justify-self:start;height:26px;padding:0 10px;border-radius:99px;background:var(--kdn-accent-soft);color:var(--kdn-accent-text);font-size:13.5px;font-weight:800}
  .kdz-tag.is-quiet{background:var(--kdn-surface-2);color:var(--kdn-ink-soft)}
  .kdz-tag.is-live i{width:7px;height:7px;border-radius:50%;background:var(--kdn-accent);animation:kdzPulse 2s ease-in-out infinite}
  @keyframes kdzPulse{50%{opacity:.35}}
  .kdz-ring{position:relative;flex:none;width:80px;height:80px}
  .kdz-ring svg{width:100%;height:100%;transform:rotate(-90deg)}
  .kdz-ring circle{fill:none;stroke-width:7}.kdz-ring .bg{stroke:var(--kdn-surface-2)}.kdz-ring .fg{stroke:var(--kdn-accent);stroke-linecap:round;transition:stroke-dasharray 1s cubic-bezier(.2,.8,.2,1)}
  .kdz-ring span{position:absolute;inset:0;display:grid;place-content:center;text-align:center;line-height:1}
  .kdz-ring b{font-size:22px;font-weight:800;letter-spacing:-.03em;color:var(--kdn-ink);font-variant-numeric:tabular-nums}
  .kdz-ring small{margin-top:3px;font-size:13px;font-weight:700;color:var(--kdn-ink-soft)}
  .kdz-periods{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:8px;margin:0;padding:0;list-style:none}
  .kdz-periods li{display:grid;gap:2px;padding:10px 12px 12px;border:1px solid var(--kdn-line);border-radius:12px;background:var(--kdn-surface)}
  .kdz-periods i{display:inline-grid;place-items:center;width:24px;height:24px;margin-bottom:4px;border-radius:50%;background:var(--kdn-surface-2);font-style:normal;font-size:13px;font-weight:800;color:var(--kdn-ink-soft)}
  .kdz-periods b{font-size:15px;font-weight:800;color:var(--kdn-ink)}
  .kdz-periods small{font-size:13.5px;font-weight:500;color:var(--kdn-ink-soft);font-variant-numeric:tabular-nums;white-space:nowrap}
  .kdz-periods li.is-done{background:var(--kdn-surface-2)}.kdz-periods li.is-done b{font-weight:600;color:var(--kdn-ink-soft)}
  .kdz-periods li.is-done i{background:color-mix(in srgb,#16a34a 16%,transparent);color:#15803d}
  :root[data-kd-ui="dark"] .kdz-periods li.is-done i{color:#86efac}
  .kdz-periods li.is-on{border-color:var(--kdn-accent);box-shadow:0 0 0 1px var(--kdn-accent);background:var(--kdn-accent-soft)}
  .kdz-periods li.is-on i{background:var(--kdn-accent);color:var(--kdn-accent-ink)}
  /* 선생님 ZONE 홈: 바로가기 */
  .kdz-quick{display:grid;gap:10px;margin-top:18px}
  .kdz-h{display:flex;align-items:center;gap:8px;margin:0;font-size:16px;font-weight:800;color:var(--kdn-ink)}
  .kdz-h::before{content:"";width:8px;height:8px;border-radius:2px;background:var(--kdr-sec)}
  .kdz-tiles{display:grid;grid-template-columns:repeat(auto-fill,minmax(232px,1fr));gap:10px}
  .kdz-tile{display:flex;align-items:center;gap:12px;min-height:60px;padding:10px 14px;border-radius:14px;border:1px solid var(--kdn-line);background:var(--kdn-surface);color:var(--kdn-ink);font:inherit;font-size:15px;font-weight:700;text-align:left;cursor:pointer;transition:border-color .15s ease,transform .15s ease}
  .kdz-tile:hover{border-color:var(--kdn-accent);transform:translateY(-2px)}.kdz-tile:active{transform:scale(.98)}
  .kdz-tile:focus-visible{outline:2px solid var(--kdn-accent);outline-offset:2px}
  .kdz-tile .ic{display:inline-grid;place-items:center;flex:none;width:38px;height:38px;border-radius:11px;background:var(--kdn-accent-soft);color:var(--kdn-accent-text)}
  .kdz-tile .nm{flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  @media (max-width:1100px){.kdz-periods{gap:6px}.kdz-periods li{padding:9px 9px 10px}.kdz-periods b{font-size:14.5px}}
  @media (max-width:760px){.kdz-cards{grid-template-columns:1fr}.kdz-periods{grid-template-columns:repeat(4,minmax(0,1fr))}.kdz-now b{font-size:19px}.kdz-chips{margin-left:0}}
  @media (prefers-reduced-motion: reduce){.kdz-tag.is-live i{animation:none}.kdz-ring .fg,.kdz-tile{transition:none}.kdz-tile:hover{transform:none}}
  /* ===== 성적 산출 · 최소성취수준 다듬기 ===== */
  .kdn-app:has(.kdr-rail) .minimum-module-toolbar{display:none!important}
  @media (max-width:760px){.kdn-app .minimum-module-toolbar{display:flex!important}}
  .kdn-app .teacher-grade-hero h2,.kdn-app .minimum-hero h2{font-size:24px!important;font-weight:800!important}
  /* 단계: 따로 떨어진 상자 대신 한 줄로 이어진 진행 막대(지난 단계는 ✓, 지금 단계는 아래 굵은 선) */
  .kdn-app .kdn-calc-steps{gap:0!important;border:1px solid var(--kdn-line);border-radius:14px;background:var(--kdn-surface);overflow:hidden}
  .kdn-app .kdn-calc-steps button{position:relative;border:0!important;border-radius:0!important;background:transparent!important;box-shadow:none!important;padding:14px 18px 15px!important;transition:background-color .15s ease}
  .kdn-app .kdn-calc-steps button+button{border-left:1px solid var(--kdn-line)!important}
  .kdn-app .kdn-calc-steps button:hover{background:var(--kdn-surface-2)!important}
  .kdn-app .kdn-calc-steps button.is-active{background:var(--kdn-accent-soft)!important}
  .kdn-app .kdn-calc-steps button.is-active::after{content:"";position:absolute;left:0;right:0;bottom:0;height:3px;background:var(--kdn-accent)}
  .kdn-app .kdn-calc-steps button.is-done>span{background:color-mix(in srgb,#16a34a 16%,transparent);color:#15803d}
  :root[data-kd-ui="dark"] .kdn-app .kdn-calc-steps button.is-done>span{color:#86efac}
  .kdn-app .kdn-calc-steps button.is-done>b{color:var(--kdn-ink-soft)}
  .kdn-app .kdn-calc-steps button>b{font-size:15.5px}
  /* 파일 올리기 칸: 점선 끌어다 놓기 영역 */
  .kdn-app .teacher-grade-analyzer-upload{position:relative;border:1.5px dashed var(--kdn-control-line,var(--kdn-line))!important;background:color-mix(in srgb,var(--kdn-accent) 3%,var(--kdn-surface))!important;transition:border-color .15s ease,background-color .15s ease}
  .kdn-app .teacher-grade-analyzer-upload:hover{border-color:var(--kdn-accent)!important}
  .kdn-app .teacher-grade-analyzer-upload.is-drag{border-color:var(--kdn-accent)!important;background:var(--kdn-accent-soft)!important}
  .kdn-app .teacher-grade-analyzer-upload.is-drag::after{content:attr(data-drop-hint);position:absolute;inset:0;display:grid;place-items:center;border-radius:inherit;background:color-mix(in srgb,var(--kdn-accent-soft) 92%,transparent);color:var(--kdn-accent-text);font-size:16px;font-weight:800;pointer-events:none}
  @media (prefers-reduced-motion: reduce){.kdn-app .kdn-calc-steps button,.kdn-app .teacher-grade-analyzer-upload{transition:none}}
  /* ===== 업무 화면을 덜 '확대된' 느낌으로: 위쪽 여백·머리말을 줄이고 제목·탭·버튼을 한 줄에 ===== */
  @media (min-width:761px){
    .kdn-app:has(.kdr-rail) .kdn-trail{display:none!important}
    .kdn-app:has(.kdr-rail) .kdr-page{padding-top:14px!important}
    /* 성적 산출 머리: 제목 · 성적 산출/데이터 관리 탭 · 버튼을 한 줄로 */
    .kdn-app .teacher-grade-hero{display:flex!important;flex-wrap:wrap;align-items:center!important;gap:10px 16px!important;padding:0!important;margin:0!important}
    .kdn-app .teacher-grade-hero-copy{display:flex;align-items:center;flex-wrap:wrap;gap:8px 16px;flex:1 1 auto;min-width:0}
    .kdn-app .teacher-grade-hero h2{margin:0!important;font-size:22px!important}
    .kdn-app .teacher-grade-hero .teacher-grade-module-tabs{margin-top:0!important}
    .kdn-app .teacher-grade-hero-actions{margin-left:auto}
    /* 최성보 머리: 제목(지금 메뉴 이름) + 작은 학년 표시 + 버튼 한 줄, 부제·머리말 숨김 */
    .kdn-app:has(.kdr-rail) .minimum-hero{padding:0!important;margin:0!important;align-items:center!important}
    .kdn-app:has(.kdr-rail) .minimum-hero p,.kdn-app:has(.kdr-rail) .minimum-hero>div:first-child>span:first-child{display:none!important}
    .kdn-app:has(.kdr-rail) .minimum-hero h2{display:flex;align-items:center;gap:10px;margin:0!important;font-size:22px!important}
    .kdr-h2-chip{padding:3px 10px;border-radius:99px;background:var(--kdn-surface-2);border:1px solid var(--kdn-line);font-size:13px;font-weight:700;letter-spacing:0;color:var(--kdn-ink-soft)}
    /* 예방지도 머리: 같은 제목·긴 설명은 빼고, 흐름 보기·둘러보기와 학기·마지막 수업일·남은 등교일을 한 줄에 */
    .kdn-app:has(.kdr-rail) .kpa-head{align-items:center!important}
    .kdn-app:has(.kdr-rail) .kpa-title>b,.kdn-app:has(.kdr-rail) .kpa-title>span:not(.kpa-pills){display:none!important}
    .kdn-app:has(.kdr-rail) .kpa-title .kpa-pills{margin-top:0!important}
    .kdn-app:has(.kdr-rail) .kpa-meta label,.kdn-app:has(.kdr-rail) .kpa-meta .big{grid-auto-flow:column;align-items:center;gap:10px;padding:6px 12px}
    .kdn-app:has(.kdr-rail) .kpa-meta .big b{font-size:18px;line-height:28px}
  }
  /* ===== 선생님 ZONE 홈: 두 칸 대시보드(왼쪽 오늘·할 일 / 오른쪽 바로가기 격자) ===== */
  .kdz-home{display:grid;grid-template-columns:minmax(0,1.7fr) minmax(300px,1fr);gap:16px;align-items:start}
  .kdz-main{display:grid;gap:16px;min-width:0}
  .kdz-card{padding:16px 18px;border-radius:16px;border:1px solid var(--kdn-line);background:var(--kdn-surface)}
  .kdz-home .kdz-today{margin:0;padding:16px 18px;border-radius:16px;border:1px solid var(--kdn-line);background:var(--kdn-surface);gap:12px}
  .kdz-home .kdz-head{padding-bottom:10px}
  .kdz-home .kdz-head h2{font-size:20px}
  .kdz-home .kdz-cards{gap:0;border:1px solid var(--kdn-line);border-radius:12px;overflow:hidden}
  .kdz-home .kdz-now,.kdz-home .kdz-next{border:0;border-radius:0;padding:12px 16px;background:transparent}
  .kdz-home .kdz-next{border-left:1px solid var(--kdn-line)}
  .kdz-home .kdz-now b,.kdz-home .kdz-next b{font-size:18px}
  .kdz-home .kdz-ring{width:68px;height:68px}.kdz-home .kdz-ring b{font-size:20px}.kdz-home .kdz-ring small{margin-top:1px;font-size:13px}
  .kdz-home .kdz-periods{gap:6px}
  .kdz-home .kdz-periods li{padding:8px 10px;border-radius:10px;gap:0}
  .kdz-home .kdz-periods i{width:20px;height:20px;margin-bottom:2px;font-size:13px}
  .kdz-home .kdz-periods b{font-size:14px}.kdz-home .kdz-periods small{font-size:13px}
  .kdz-home .kdz-h{margin:0 0 10px}
  .kdz-todo ul{display:grid;margin:0;padding:0;list-style:none}
  .kdz-todo li{display:flex;align-items:center;gap:12px;min-height:52px;padding:6px 0;border-top:1px solid var(--kdn-line)}
  .kdz-todo li:first-child{border-top:0}
  .kdz-todo .tx{display:grid;flex:1 1 auto;min-width:0;line-height:1.35}
  .kdz-todo .tx b{font-size:15px;font-weight:700;color:var(--kdn-ink);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .kdz-todo .tx small{font-size:13px;color:var(--kdn-ink-soft)}
  .kdz-todo li.is-quiet .tx b{font-weight:600;color:var(--kdn-ink-soft)}
  .kdz-todo .kdr-b{min-width:46px}
  .kdz-todo .kdr-b.dd{background:var(--kdn-surface-2);color:var(--kdn-ink-soft)}
  .kdz-todo .kdr-b.dd.hot{background:#fdecea;color:#b42318}
  :root[data-kd-ui="dark"] .kdz-todo .kdr-b.dd.hot{background:#3a1b1a;color:#fca5a5}
  .kdr-b.cnt-soft{background:var(--kdn-accent-soft);color:var(--kdn-accent-text)}
  .kdz-todo .go{display:inline-flex;align-items:center;gap:4px;flex:none;height:34px;padding:0 12px;border-radius:10px;border:1px solid var(--kdn-line);background:var(--kdn-surface);color:var(--kdn-ink);font:inherit;font-size:13.5px;font-weight:700;cursor:pointer;transition:border-color .15s ease,background-color .15s ease}
  .kdz-todo .go:hover{border-color:var(--kdn-accent);background:var(--kdn-accent-soft)}.kdz-todo .go:active{transform:scale(.97)}
  .kdz-launch{position:sticky;top:calc(var(--kdr-top,68px) + 14px)}
  .kdz-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}
  .kdz-app{position:relative;display:grid;justify-items:center;align-content:start;gap:8px;min-height:96px;padding:14px 6px 10px;border-radius:14px;border:1px solid transparent;background:var(--kdn-surface-2);color:var(--kdn-ink);font:inherit;font-size:13.5px;font-weight:700;line-height:1.3;text-align:center;cursor:pointer;transition:background-color .15s ease,border-color .15s ease,transform .15s ease}
  .kdz-app:hover{background:var(--kdn-surface);border-color:var(--kdn-accent);transform:translateY(-2px)}
  .kdz-app:active{transform:scale(.97)}
  .kdz-app:focus-visible{outline:2px solid var(--kdn-accent);outline-offset:2px}
  .kdz-app .ic{display:inline-grid;place-items:center;width:42px;height:42px;border-radius:12px;background:var(--kdn-surface);color:var(--kdn-accent-text);box-shadow:0 1px 2px rgba(15,23,42,.08)}
  .kdz-app .nm{max-width:100%;word-break:keep-all}
  .kdz-app .kdr-b{position:absolute;top:6px;right:6px}
  .kdz-app .kdr-b.dd{background:var(--kdn-surface);color:var(--kdn-ink-soft);border:1px solid var(--kdn-line)}
  .kdz-app .kdr-b.dd.hot{background:#fdecea;color:#b42318;border-color:transparent}
  :root[data-kd-ui="dark"] .kdz-app .kdr-b.dd.hot{background:#3a1b1a;color:#fca5a5}
  .kdz-app .kdr-b.rec{background:var(--kdn-surface);color:var(--kdn-ink-soft)}
  .kdz-app .kdr-b.cnt{background:var(--kdn-accent);color:var(--kdn-accent-ink)}
  @media (max-width:1180px){.kdz-home{grid-template-columns:minmax(0,1fr)}.kdz-launch{position:static}.kdz-grid{grid-template-columns:repeat(auto-fill,minmax(110px,1fr))}}
  @media (max-width:760px){.kdz-home .kdz-next{border-left:0;border-top:1px solid var(--kdn-line)}}
  @media (prefers-reduced-motion: reduce){.kdz-app,.kdz-todo .go{transition:none}.kdz-app:hover{transform:none}}
  /* ===== 선생님 ZONE 홈 v3: 진행 중 업무 강조 · 담임 학급 시간표 · 학사일정 (빈 아래쪽을 쓸모 있는 정보로) ===== */
  .kdz-home{grid-template-columns:minmax(0,1.65fr) minmax(300px,1fr)}
  .kdz-home>.kdz-live{grid-column:1/-1}
  .kdz-side{display:grid;gap:16px;min-width:0;align-content:start}
  .kdz-side .kdz-launch{position:static}
  .kdz-clock{margin-left:10px;padding:2px 9px;border-radius:8px;background:var(--kdn-surface-2);font-size:15px;font-weight:800;color:var(--kdn-ink-soft);font-variant-numeric:tabular-nums;vertical-align:middle}
  .kdz-home .kdz-cards{border:0;border-radius:0;border-top:1px solid var(--kdn-line);border-bottom:1px solid var(--kdn-line);padding:4px 0}
  .kdz-home .kdz-now{padding-left:0}
  .kdz-home .kdz-cards:last-child{border-bottom:0;padding-bottom:0}
  .kdz-home .kdz-periods b{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .kdz-live{display:grid;grid-template-columns:repeat(auto-fit,minmax(320px,1fr));gap:12px}
  .kdz-live-card{display:grid;gap:8px;padding:14px 18px 14px;border-radius:16px;border:1px solid color-mix(in srgb,var(--kdn-accent) 35%,var(--kdn-line));background:linear-gradient(0deg,var(--kdn-surface),var(--kdn-surface)) padding-box;background:color-mix(in srgb,var(--kdn-accent) 7%,var(--kdn-surface))}
  .kdz-live-card .top{display:flex;align-items:center;gap:10px}
  .kdz-live-card .range{font-size:13.5px;font-weight:700;color:var(--kdn-ink-soft);font-variant-numeric:tabular-nums}
  .kdz-live-card .top .kdr-b{margin-left:auto;padding:0 9px}
  .kdz-live-card .kdr-b.dd{background:var(--kdn-surface);color:var(--kdn-ink-soft);border:1px solid var(--kdn-line)}
  .kdz-live-card .kdr-b.dd.hot{background:#fdecea;color:#b42318;border-color:transparent}
  :root[data-kd-ui="dark"] .kdz-live-card .kdr-b.dd.hot{background:#3a1b1a;color:#fca5a5}
  .kdz-live-card .t{font-size:18px;font-weight:800;letter-spacing:-.01em;color:var(--kdn-ink)}
  .kdz-live-card .bar{display:block;height:8px;border-radius:99px;background:color-mix(in srgb,var(--kdn-accent) 16%,var(--kdn-surface-2));overflow:hidden}
  .kdz-live-card .bar i{display:block;height:100%;min-width:8px;border-radius:99px;background:var(--kdn-accent);transition:width .8s cubic-bezier(.2,.8,.2,1)}
  .kdz-live-card .bot{display:flex;align-items:center;gap:12px}
  .kdz-live-card .bot small{flex:1 1 auto;min-width:0;font-size:13.5px;color:var(--kdn-ink-soft)}
  .kdz-live-card .go{display:inline-flex;align-items:center;gap:4px;flex:none;height:34px;padding:0 14px;border-radius:10px;border:0;background:var(--kdn-accent);color:var(--kdn-accent-ink);font:inherit;font-size:13.5px;font-weight:800;cursor:pointer;transition:filter .15s ease,transform .12s ease}
  .kdz-live-card .go:hover{filter:brightness(1.06)}.kdz-live-card .go:active{transform:scale(.97)}
  /* 담임 학급 이번 주 시간표 */
  .kdz-h small{margin-left:4px;font-size:13px;font-weight:600;color:var(--kdn-ink-soft)}
  .kdz-week-tw{border:1px solid var(--kdn-line);border-radius:12px;overflow:hidden}
  .kdz-week table{width:100%;border-collapse:collapse;table-layout:fixed;font-size:14px}
  .kdz-week th,.kdz-week td{padding:7px 6px;border-right:1px solid var(--kdn-line);border-bottom:1px solid var(--kdn-line);text-align:center;vertical-align:middle}
  .kdz-week tr>*:last-child{border-right:0}.kdz-week tbody tr:last-child>*{border-bottom:0}
  .kdz-week thead th{background:var(--kdn-surface-2);font-size:13.5px;font-weight:800;color:var(--kdn-ink-soft)}
  .kdz-week thead th:first-child{width:72px}
  .kdz-week tbody th{background:var(--kdn-surface-2);font-weight:700}
  .kdz-week tbody th b{display:block;font-size:14px;color:var(--kdn-ink)}.kdz-week tbody th small{font-size:13px;font-weight:500;color:var(--kdn-ink-soft);font-variant-numeric:tabular-nums}
  .kdz-week td{font-weight:600;color:var(--kdn-ink);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .kdz-week .none{color:var(--kdn-muted)}
  .kdz-week th.is-today{color:var(--kdn-accent-text);background:var(--kdn-accent-soft)}
  .kdz-week td.is-today{background:color-mix(in srgb,var(--kdn-accent) 5%,var(--kdn-surface))}
  .kdz-week td.is-now{background:var(--kdn-accent-soft);box-shadow:inset 0 0 0 2px var(--kdn-accent);color:var(--kdn-accent-text);font-weight:800}
  /* 다가오는 학사일정 */
  .kdz-events ul{display:grid;margin:0;padding:0;list-style:none}
  .kdz-events li{display:flex;align-items:center;gap:12px;padding:8px 0;border-top:1px solid var(--kdn-line)}.kdz-events li:first-child{border-top:0}
  .kdz-events .d{display:grid;justify-items:center;flex:none;width:52px;line-height:1.15}
  .kdz-events .d b{font-size:18px;font-weight:800;color:var(--kdn-ink);font-variant-numeric:tabular-nums}.kdz-events .d small{font-size:13px;color:var(--kdn-ink-soft)}
  .kdz-events .l{flex:1 1 auto;min-width:0;font-size:15px;font-weight:700;color:var(--kdn-ink);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .kdz-events .kdr-b.dd{background:var(--kdn-surface-2);color:var(--kdn-ink-soft)}.kdz-events .kdr-b.dd.hot{background:#fdecea;color:#b42318}
  :root[data-kd-ui="dark"] .kdz-events .kdr-b.dd.hot{background:#3a1b1a;color:#fca5a5}
  @media (max-width:1180px){.kdz-side{grid-template-columns:repeat(auto-fit,minmax(300px,1fr))}}
  @media (prefers-reduced-motion: reduce){.kdz-live-card .bar i,.kdz-live-card .go{transition:none}}
  /* 시간표: 넓은 화면은 왼쪽 메뉴, 위쪽 탭 줄 숨김 */
  @media (min-width:761px){.kdn-app:has(.kdr-rail) .kdr-tt-bar,.kdn-app:has(.kdr-rail) .kdr-legacy-nav{display:none!important}}
  /* 말줄임(…) 없애기: 학급 시간표·교시 띠는 줄을 바꿔 다 보이게, 좁은 카드에서는 칸을 접어요 */
  .kdz-week td{white-space:normal;text-overflow:clip;word-break:keep-all;overflow-wrap:anywhere;line-height:1.3;font-size:13.5px;padding:6px 4px}
  .kdz-week td .s{display:block}.kdz-week td small{display:block;font-size:13px;font-weight:600;color:var(--kdn-ink-soft)}
  .kdz-week td.is-now small{color:inherit}
  .kdz-home .kdz-periods{grid-template-columns:repeat(auto-fit,minmax(84px,1fr))}
  .kdz-home .kdz-periods b{white-space:normal;overflow:visible;text-overflow:clip;word-break:keep-all;overflow-wrap:anywhere;line-height:1.25;font-size:14px}
  .kdz-home .kdz-today,.kdz-home .kdz-week,.kdz-home .kdz-todo,.kdz-home .kdz-launch,.kdz-home .kdz-events{width:100%;box-sizing:border-box}
  @media (max-width:760px){.kdz-home .kdz-cards{grid-template-columns:1fr}.kdz-home .kdz-next{border-left:0;border-top:1px solid var(--kdn-line);padding-left:0}.kdz-home .kdz-periods{grid-template-columns:repeat(4,minmax(0,1fr))}}
  @media (max-width:760px){.kdz-week thead th:first-child{width:52px}.kdz-week tbody th small{display:none}}
  .kdz-todo .tx b,.kdz-events .l{white-space:normal;overflow:visible;text-overflow:clip;word-break:keep-all;overflow-wrap:anywhere}

  /* 세로로 길어지지 않게: 칸마다 한 줄, 좁으면 두 칸 배치를 한 칸으로 */
  .kdz-week td{white-space:nowrap;font-size:13.5px;padding:7px 4px}
  .kdz-week td .s{display:inline}
  .kdz-week td small{display:inline-grid;place-items:center;min-width:18px;height:18px;margin-left:4px;padding:0 4px;border-radius:5px;background:var(--kdn-surface-2);font-size:13px;font-weight:800;line-height:1;vertical-align:1px}
  .kdz-week td.is-now small{background:var(--kdn-surface)}
  .kdz-week tbody th{white-space:nowrap}
  .kdz-week tbody th b{display:inline;margin-right:6px}.kdz-week tbody th small{display:inline}
  .kdz-week thead th:first-child{width:96px}
  .kdz-home .kdz-periods{grid-template-columns:repeat(7,minmax(0,1fr))}
  .kdz-home .kdz-periods b{white-space:nowrap}
  @media (max-width:1300px){.kdz-home{grid-template-columns:minmax(0,1fr)!important}.kdz-side{grid-template-columns:repeat(2,minmax(0,1fr))}.kdz-side>.kdz-launch{grid-row:span 2}}
  @media (max-width:900px){.kdz-side{grid-template-columns:minmax(0,1fr)}.kdz-side>.kdz-launch{grid-row:auto}.kdz-home .kdz-periods{grid-template-columns:repeat(4,minmax(0,1fr))}.kdz-week thead th:first-child{width:60px}.kdz-week tbody th small{display:none}}
  /* ===== 성적 산출 등급 분포(dataviz 규칙): 순서 있는 값 → 한 색 진하게→옅게, 막대 16px · 2px 틈 · 바깥 끝만 둥글게, 범례 표 ===== */
  .kdn-gdist{--g0:#c2410c;--g1:#ea7a1a;--g2:#f5a623;--g3:#f7cf5a;--g4:#f3e6b0;display:grid;gap:14px}
  :root[data-kd-ui="dark"] .kdn-gdist{--g0:#ffb089;--g1:#f58a4e;--g2:#d9621f;--g3:#a8481a;--g4:#6e3416}
  .kdn-gdist .bar{display:flex;gap:2px;height:16px}
  .kdn-gdist .bar span{min-width:3px;border-radius:0;background:var(--c);transition:opacity .15s ease}
  .kdn-gdist .bar span:first-child{border-radius:4px 0 0 4px}.kdn-gdist .bar span:last-child{border-radius:0 4px 4px 0}
  .kdn-gdist .c0{--c:var(--g0)}.kdn-gdist .c1{--c:var(--g1)}.kdn-gdist .c2{--c:var(--g2)}.kdn-gdist .c3{--c:var(--g3)}.kdn-gdist .c4{--c:var(--g4)}.kdn-gdist .c5{--c:var(--g5)}.kdn-gdist .c6{--c:var(--g6)}.kdn-gdist .c7{--c:var(--g7)}.kdn-gdist .c8{--c:var(--g8)}
  .kdn-gdist.is-9{--g0:#9a3412;--g1:#c2410c;--g2:#e0611a;--g3:#ea7a1a;--g4:#f2921f;--g5:#f5a623;--g6:#f7bd3e;--g7:#f7cf5a;--g8:#f3e6b0}
  :root[data-kd-ui="dark"] .kdn-gdist.is-9{--g0:#ffc7a6;--g1:#ffb089;--g2:#f8975f;--g3:#ef7c3c;--g4:#d9621f;--g5:#b9501a;--g6:#984116;--g7:#783313;--g8:#5a2710}
  .kdn-gdist .bar span.is-dim{opacity:.35}
  .kdn-gdist .legend{display:grid;grid-template-columns:repeat(var(--n),minmax(0,1fr));border-top:1px solid var(--kdn-line)}
  .kdn-gdist .col{display:grid;align-content:start;gap:1px;padding:10px 12px 4px;border-left:1px solid var(--kdn-line);border-radius:8px;transition:background-color .15s ease}
  .kdn-gdist .col:first-child{border-left:0}
  .kdn-gdist .col.is-hover{background:var(--kdn-surface-2)}
  .kdn-gdist .g{display:flex;align-items:center;gap:6px;font-size:13.5px;font-weight:700;color:var(--kdn-ink-soft)}
  .kdn-gdist .g i{width:10px;height:10px;border-radius:3px;background:var(--c);box-shadow:0 0 0 1px color-mix(in srgb,var(--kdn-ink) 10%,transparent)}
  .kdn-gdist .v{margin-top:4px;font-size:22px;font-weight:800;letter-spacing:-.02em;line-height:1.1;color:var(--kdn-ink);font-variant-numeric:tabular-nums}
  .kdn-gdist .cap{font-size:13px;color:var(--kdn-muted)}
  .kdn-gdist .n{margin-top:6px;font-size:13.5px;color:var(--kdn-ink-soft);font-variant-numeric:tabular-nums}.kdn-gdist .n b{color:var(--kdn-ink)}
  .kdn-gdist .t{font-size:13px;color:var(--kdn-muted);font-variant-numeric:tabular-nums}
  .kdn-gdist .t em{font-style:normal;font-weight:800}.kdn-gdist .t em.over{color:#b42318}.kdn-gdist .t em.under{color:#1d4ed8}
  :root[data-kd-ui="dark"] .kdn-gdist .t em.over{color:#fca5a5}:root[data-kd-ui="dark"] .kdn-gdist .t em.under{color:#93c5fd}
  .kdn-gdist.is-9 .v{font-size:16px}.kdn-gdist.is-9 .col{padding:8px 6px 4px}
  @media (max-width:900px){.kdn-gdist .legend{grid-template-columns:repeat(3,minmax(0,1fr))}.kdn-gdist .col{border-top:1px solid var(--kdn-line)}}
  @media (prefers-reduced-motion: reduce){.kdn-gdist .bar span,.kdn-gdist .col{transition:none}}
  /* ===== 선생님 ZONE 홈 v4: 우리 반 시간표는 맨 아래 전체 폭 · 과목 이름 전체 · 교시 띠 두 줄까지 ===== */
  .kdz-home>.kdz-week{grid-column:1/-1}
  .kdz-week table{font-size:14px}
  .kdz-week td{white-space:normal!important;word-break:keep-all;overflow-wrap:anywhere;line-height:1.3;padding:9px 8px!important;height:52px}
  .kdz-week td .s{display:inline}
  .kdz-week thead th:first-child{width:104px}
  .kdz-home .kdz-periods li{min-height:78px;align-content:start}
  .kdz-home .kdz-periods b{white-space:normal!important;word-break:keep-all;overflow-wrap:anywhere;line-height:1.25;font-size:14px}
  /* 다가오는 학사일정: 달력 날짜 칩 + 일정 이름 + 남은 날 */
  .kdz-events li{gap:14px;padding:10px 0}
  .kdz-events .d{width:54px;padding:6px 0 7px;border-radius:12px;border:1px solid var(--kdn-line);background:var(--kdn-surface);gap:1px;flex-direction:column}
  .kdz-events .d small{order:-1;font-size:13px;font-weight:700;color:var(--kdn-ink-soft)}
  .kdz-events .d b{font-size:20px;line-height:1}
  .kdz-events li.is-exam .d{border-color:transparent;background:var(--kdn-accent-soft)}
  .kdz-events li.is-exam .d b,.kdz-events li.is-exam .d small{color:var(--kdn-accent-text)}
  .kdz-events .l{display:grid;font-size:15px;font-weight:700;line-height:1.3}.kdz-events .l small{font-size:13px;font-weight:500;color:var(--kdn-ink-soft)}
  /* 학급별 조회: 화면에는 고른 학생 한 장만(인쇄는 반 전체) */
  @media screen{.kdn-app .class-print-root>.class-print-sheet:not(.is-preview){display:none}}
  .kdc-pick{display:grid;grid-template-columns:repeat(auto-fill,minmax(118px,1fr));gap:6px;margin:12px 0 4px}
  .kdc-pick button{display:flex;align-items:center;gap:8px;min-height:40px;padding:0 10px;border-radius:10px;border:1px solid var(--kdn-line);background:var(--kdn-surface);color:var(--kdn-ink);font:inherit;font-size:14.5px;font-weight:700;text-align:left;cursor:pointer;transition:border-color .15s ease,background-color .15s ease}
  .kdc-pick button:hover{border-color:var(--kdn-accent)}
  .kdc-pick button[aria-pressed=true]{background:var(--kdn-accent-soft);border-color:color-mix(in srgb,var(--kdn-accent) 45%,var(--kdn-line));color:var(--kdn-accent-text)}
  .kdc-pick em{display:inline-grid;place-items:center;min-width:24px;height:24px;border-radius:7px;background:var(--kdn-surface-2);font-style:normal;font-size:13px;font-weight:800;color:var(--kdn-ink-soft)}
  /* 상담: 위 학생 요약·지원 구성 줄과 겹치는 숫자 칸은 숨기고 연결 단추만 한 줄로 */
  @media (min-width:761px){.kdn-app .kd-consult-linkhub.is-compact .kd-consult-linkhub-stats,.kdn-app .kd-consult-linkhub-stats{display:none!important}.kdn-app .kd-consult-linkhub{padding:8px 12px!important;min-height:0!important}}
  /* 화면 안에 직접 적힌(인라인) 작은 글자도 13px로(인쇄 영역은 그대로) */
  @media screen{.kdn-app [style*="font-size: 9px"]:not(#print-area *):not(.class-print-root *):not([class*="print-sheet"] *):not(.kd-print-doc *):not(.print-only *),.kdn-app [style*="font-size: 9.5px"]:not(#print-area *):not(.class-print-root *):not([class*="print-sheet"] *):not(.kd-print-doc *):not(.print-only *),.kdn-app [style*="font-size: 10px"]:not(#print-area *):not(.class-print-root *):not([class*="print-sheet"] *):not(.kd-print-doc *):not(.print-only *),.kdn-app [style*="font-size: 10.5px"]:not(#print-area *):not(.class-print-root *):not([class*="print-sheet"] *):not(.kd-print-doc *):not(.print-only *),.kdn-app [style*="font-size: 11px"]:not(#print-area *):not(.class-print-root *):not([class*="print-sheet"] *):not(.kd-print-doc *):not(.print-only *),.kdn-app [style*="font-size: 11.5px"]:not(#print-area *):not(.class-print-root *):not([class*="print-sheet"] *):not(.kd-print-doc *):not(.print-only *),.kdn-app [style*="font-size: 12px"]:not(#print-area *):not(.class-print-root *):not([class*="print-sheet"] *):not(.kd-print-doc *):not(.print-only *),.kdn-app [style*="font-size: 12.5px"]:not(#print-area *):not(.class-print-root *):not([class*="print-sheet"] *):not(.kd-print-doc *):not(.print-only *){font-size:13px!important}}
  /* 진한 그라데이션 머리 → 단색(글자 대비는 그대로) */
  .kdn-app .cg-hero{background:#1d1f26!important}
  .kdn-app .kpa-hd .band{background:radial-gradient(520px 200px at 100% 0%,rgba(14,124,134,.42),transparent),#1d1f26!important;color:#eef3f3!important}
  .kdn-app .kpa-hd .nums{background:rgba(255,255,255,.06)!important}.kdn-app .kpa-hd .nums dd{color:#fff!important}.kdn-app .kpa-hd .kpa-ctl .seg button[aria-pressed="true"]{background:#3cc6cf!important;color:#0c2426!important}
  .kdn-app .kpa-hd .prog i{background:rgba(255,255,255,.16)!important}.kdn-app .kpa-hd .ey{background:rgba(255,255,255,.12)!important}
  .kdn-app .kpa-hd .nums .bad dd{color:#ff9a9a!important}.kdn-app .kpa-hd .nums .warn dd{color:#ffd27a!important}
  /* 관리자 긴 목록: 선생님 계정은 두 칸(펼친 카드는 한 줄 전체), 학사일정은 넓으면 두 칸 */
  @media (min-width:1100px){
    .kdn-app .kda-tlist{display:grid!important;grid-template-columns:repeat(2,minmax(0,1fr));align-items:start}
    .kdn-app .kda-tlist>details[open]{grid-column:1/-1}
    .kdn-app .kda-evlist{grid-template-columns:repeat(auto-fill,minmax(560px,1fr));column-gap:20px!important}
    .kdn-app .kda-ev{flex-wrap:nowrap!important;padding:4px 0;border-bottom:1px solid var(--kdn-line)}
    .kdn-app .kda-ev input[type=date]{flex:0 0 150px!important;width:150px!important}
  }
  @media screen{.kdn-app .class-print-layout-control,.kdn-app .class-print-layout-control *{font-size:13px!important}}
  /* ===== 홈(로그인 뒤 첫 화면): 칠판 머리 · 하루 교시 띠 (다크 색 변환을 피하려고 공통 CSS에 둠) ===== */

.kdb{display:grid;gap:16px;margin-top:6px}
.kdb-after{margin-top:16px}
.kdb-board{--ch:#f3f2ec;--ch2:#c5d2ca;--bd:#1f3a31;--bd2:#2a4a3f;position:relative;display:grid;gap:22px;padding:22px 28px 20px;border-radius:20px;background:var(--bd);color:var(--ch);box-shadow:0 1px 0 rgba(255,255,255,.06) inset,0 10px 28px rgba(16,34,27,.18)}
:root[data-kd-ui="dark"] .kdb-board{--bd:#18302a;--bd2:#224038}
.kdb-top{display:flex;align-items:center;gap:12px 16px;flex-wrap:wrap}
.kdb-date{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin:0;font-size:16px;font-weight:700;color:var(--ch)}
.kdb-date span{padding:2px 10px;border-radius:99px;background:var(--bd2);font-size:13.5px;font-weight:700;color:var(--ch2)}
.kdb-find{display:inline-flex;align-items:center;gap:10px;margin-left:auto;min-width:min(340px,100%);height:44px;padding:0 10px 0 14px;border-radius:12px;border:1px solid rgba(243,242,236,.22);background:rgba(243,242,236,.08);color:var(--ch);font:inherit;font-size:15px;font-weight:600;cursor:pointer;transition:background-color .15s ease,border-color .15s ease}
.kdb-find:hover{background:rgba(243,242,236,.14);border-color:rgba(243,242,236,.4)}.kdb-find:active{transform:scale(.99)}
.kdb-find:focus-visible{outline:2px solid #ffb089;outline-offset:2px}
.kdb-find span{flex:1;text-align:left;color:var(--ch2)}
.kdb-find kbd{padding:2px 7px;border-radius:6px;border:1px solid rgba(243,242,236,.25);background:transparent;font-family:inherit;font-size:13px;font-weight:700;line-height:1.4;color:var(--ch2)}
.kdb-mid{display:flex;align-items:flex-end;gap:14px 28px;flex-wrap:wrap}
.kdb-clock{font-size:clamp(64px,7vw,96px);font-weight:700;line-height:.9;letter-spacing:-.035em;font-variant-numeric:tabular-nums;color:var(--ch)}
.kdb-clock i{font-style:normal;opacity:.55;margin:0 .02em}
.kdb-say{display:grid;gap:4px;padding-bottom:6px}
.kdb-say b{font-size:22px;font-weight:800;letter-spacing:-.01em}
.kdb-say span{font-size:16px;color:var(--ch2)}
.kdb-rail{position:relative;padding-bottom:34px}
.kdb-rail .track{position:relative;height:10px;border-radius:99px;background:rgba(243,242,236,.12)}
.kdb-rail .fill{position:absolute;left:0;top:0;bottom:0;border-radius:99px;background:rgba(243,242,236,.34);transform-origin:left;transform:scaleX(0);transition:transform .9s cubic-bezier(.23,1,.32,1)}
.kdb-rail.is-drawn .fill{transform:scaleX(1)}
.kdb-board .kdb-rail .blk{position:absolute;top:-3px;height:16px;border-radius:5px;border:1.5px solid rgba(243,242,236,.38)!important;background:var(--bd)!important}
.kdb-board .kdb-rail .blk.done{background:rgba(243,242,236,.3)!important;border-color:transparent!important}
.kdb-board .kdb-rail .blk.on{background:#ff8a4c!important;border-color:#ff8a4c!important;box-shadow:0 0 0 3px rgba(255,138,76,.25)}
.kdb-rail .now{position:absolute;top:-8px;width:2px;height:26px;margin-left:-1px;border-radius:2px;background:#ffb089}
.kdb-rail .lbl{position:absolute;left:0;right:0;top:20px;height:20px}
.kdb-rail .lbl span{position:absolute;display:flex;gap:5px;white-space:nowrap;font-size:13px;color:var(--ch2);font-variant-numeric:tabular-nums}
.kdb-rail .lbl b{font-weight:800;color:var(--ch)}
.kdb-rail .lbl .lunch{transform:translateX(-50%);color:rgba(243,242,236,.5)}
.kdb-rail.is-off{opacity:.55}
.kdb-row{display:grid;grid-template-columns:minmax(0,1.3fr) minmax(0,1fr) minmax(280px,.9fr);gap:16px;align-items:start}
.kdb-row:not(:has(.kdb-due)){grid-template-columns:minmax(0,1.5fr) minmax(300px,1fr)}
/* 메인 위쪽: 시간대별 교실 사진 위에 날짜·시계·교시 띠(사진 왼쪽은 어둡게 덮어 글자 대비 확보) */
.kdb-board.is-photo{--bd:rgba(14,16,20,.5);--bd2:rgba(255,255,255,.16);--ch2:#e4e7ec;min-height:380px;overflow:hidden;isolation:isolate;align-content:space-between;background:#16181d;box-shadow:0 10px 28px rgba(16,18,24,.16)}
.kdb-board.is-photo>.kdb-photo{position:absolute;inset:0;z-index:-2;width:100%;height:100%;object-fit:cover;object-position:center 60%}
.kdb-board.is-photo>.kdb-shade{position:absolute;inset:0;z-index:-1;background:linear-gradient(90deg,rgba(12,14,18,.86) 0%,rgba(12,14,18,.62) 40%,rgba(12,14,18,.12) 75%,rgba(12,14,18,0) 100%),linear-gradient(0deg,rgba(12,14,18,.55) 0%,rgba(12,14,18,0) 38%)}
.kdb-board.is-photo .kdb-find{background:rgba(12,14,18,.55);border-color:rgba(255,255,255,.28)}
.kdb-board.is-photo .kdb-find:hover{background:rgba(12,14,18,.72)}
.kdb-board.is-photo .kdb-clock{font-size:clamp(72px,8.5vw,120px);font-weight:800}
.kdb-board.is-photo .kdb-rail .track{background:rgba(255,255,255,.18)}
.kdb-credit{margin:0;font-size:13px;color:var(--kdn-muted)}
.kdb-due{align-content:start}
.kdb-due h2{font-size:16px!important;margin-top:4px!important}
.kdb-due .ex{display:grid;grid-template-columns:auto minmax(0,1fr);gap:14px;align-items:center}
.kdb-due .dd{display:grid;place-items:center;width:72px;height:72px;border-radius:14px;background:var(--kdn-accent);color:var(--kdn-accent-ink);line-height:1.05}
.kdb-due .dd b{font-size:24px;font-weight:800;font-variant-numeric:tabular-nums}
.kdb-due .dd small{font-size:13px;font-weight:700}
.kdb-due .tx{display:grid;gap:2px}
.kdb-due .tx b{font-size:16px;font-weight:800;color:var(--kdn-ink);word-break:keep-all}
.kdb-due .tx>span{font-size:14px;color:var(--kdn-ink-soft)}
.kdb-due .days{display:flex;gap:4px;margin-top:6px}
.kdb-due .days i{flex:1;height:6px;border-radius:3px;background:var(--kdn-line)}
.kdb-due .days i.done{background:var(--kdn-muted)}
.kdb-due .days i.today{background:var(--kdn-accent)}
.kdb-go{display:inline-flex;align-items:center;justify-content:center;gap:6px;height:40px;padding:0 14px;border-radius:10px;border:0;background:var(--kdn-accent);color:var(--kdn-accent-ink);font:inherit;font-size:14px;font-weight:800;cursor:pointer;transition:transform .12s ease,filter .15s ease}
.kdb-go:hover{filter:brightness(1.06)}.kdb-go:active{transform:scale(.98)}
.kdb-due .rc{display:grid;gap:6px;margin:0;padding:0;list-style:none}
.kdb-due .rc li{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:9px 12px;border-radius:10px;background:var(--kdn-surface-2);font-size:14px;font-weight:700;color:var(--kdn-ink)}
.kdb-due .rc li small{display:block;font-size:13px;font-weight:500;color:var(--kdn-ink-soft)}
.kdb-due .rc em{font-style:normal;font-size:13px;font-weight:800;padding:2px 9px;border-radius:99px;background:var(--kdn-surface);color:var(--kdn-ink-soft);white-space:nowrap}
.kdb-due .rc li.hot em{background:var(--kdn-accent);color:var(--kdn-accent-ink)}
@media (max-width:1180px){.kdb-row{grid-template-columns:minmax(0,1fr) minmax(0,1fr)}.kdb-row>.kdb-st{grid-column:1/-1}}
.kdb-card{display:grid;gap:10px;padding:16px 18px;border-radius:16px;border:1px solid var(--kdn-line);background:var(--kdn-surface)}
.kdb-card header{display:flex;align-items:center;justify-content:space-between;gap:10px}
.kdb-card h2{margin:0;font-size:17px;font-weight:800;color:var(--kdn-ink)}
.kdb-link{display:inline-flex;align-items:center;gap:4px;border:0;background:none;padding:4px 0;font:inherit;font-size:14px;font-weight:700;color:var(--kdn-accent-text);cursor:pointer}
.kdb-link:hover{text-decoration:underline;text-underline-offset:3px}
.kdb-ev{display:grid;margin:0;padding:0;list-style:none}
.kdb-ev li{display:flex;align-items:center;gap:14px;padding:9px 0;border-top:1px solid var(--kdn-line)}.kdb-ev li:first-child{border-top:0}
.kdb-ev .d{display:grid;justify-items:center;flex:none;width:52px;padding:5px 0 6px;border-radius:12px;border:1px solid var(--kdn-line);line-height:1.1}
.kdb-ev .d small{font-size:13px;font-weight:700;color:var(--kdn-ink-soft)}.kdb-ev .d b{font-size:20px;font-weight:800;color:var(--kdn-ink);font-variant-numeric:tabular-nums}
.kdb-ev li.is-exam .d{border-color:transparent;background:var(--kdn-accent-soft)}.kdb-ev li.is-exam .d b,.kdb-ev li.is-exam .d small{color:var(--kdn-accent-text)}
.kdb-ev .l{display:grid;flex:1;min-width:0;line-height:1.3}.kdb-ev .l b{font-size:15px;font-weight:700;color:var(--kdn-ink);word-break:keep-all}.kdb-ev .l small{font-size:13px;color:var(--kdn-ink-soft)}
.kdb-ev em{flex:none;padding:2px 9px;border-radius:99px;background:var(--kdn-surface-2);font-style:normal;font-size:13px;font-weight:800;color:var(--kdn-ink-soft);font-variant-numeric:tabular-nums}
.kdb-ev em.soon{background:#fdecea;color:#b42318}.kdb-ev em.now{background:var(--kdn-accent);color:var(--kdn-accent-ink)}
:root[data-kd-ui="dark"] .kdb-ev em.soon{background:#3a1b1a;color:#fca5a5}
.kdb-ev+*,.kdb .none{margin:0;color:var(--kdn-muted);font-size:14px}
.kdb-st{align-content:start}
@media (max-width:900px){.kdb-row,.kdb-row:not(:has(.kdb-due)){grid-template-columns:minmax(0,1fr)}.kdb-board{padding:18px}.kdb-rail .lbl span:not(.lunch) b+*{display:none}}
@media (prefers-reduced-motion: reduce){.kdb-rail .fill{transition:none;transform:none}.kdb-find{transition:none}}

  /* 글자 하한: 크기를 정하지 않은 <small>(브라우저 기본 '조금 작게' ≈ 12px)도 13px 이상. 클래스로 크기를 정한 곳은 그대로(:where로 우선순위 0) */
  :where(.kdn-app) small:where(:not(#print-area *, .class-print-root *, .print-only *)){font-size:var(--s13,max(13px,.8em))}
  /* 입력 칸 이름 옆 '선택' 같은 짧은 보조말: 같은 줄에 */
  .kdn-app .kd-opt{display:inline;margin-left:6px;font-size:13px;font-weight:700;color:var(--kdn-muted)}
  /* 상담: 왼쪽 메뉴가 있는 넓은 화면에서는 '대학 탐색·NAVI·광덕고 사례' 바로가기 줄이 메뉴와 겹쳐서 숨겨요(수시 지원 구성은 위쪽 학생 카드에 있어요) */
  @media (min-width:761px){.kdn-app:has(.kdr-rail) .kd-consult-linkhub{display:none!important}}
  /* ── 성적 산출 표(사용자 규칙): 칸마다 테두리 · 머리줄은 뜻 색 · 칸 안은 모두 가운데 정렬 · 숫자는 고정폭 ── */
  .kdn-app .teacher-grade-analyzer{--kd-w:#2457c5;--kd-w-s:#eaf0fc;--kd-p:#13804f;--kd-p-s:#e6f4ec;--kd-r:#d9561a;--kd-r-s:#fdeee5;--kd-m:#0e7c86;--kd-m-s:#e2f3f4;--kd-a:#a15c00;--kd-a-s:#fff4dc}
  :root[data-kd-ui="dark"] .kdn-app .teacher-grade-analyzer{--kd-w:#8fb0f5;--kd-w-s:#1c2a4a;--kd-p:#6fd3a1;--kd-p-s:#16352a;--kd-r:#ff9a63;--kd-r-s:#3a2419;--kd-m:#6fd0d8;--kd-m-s:#143338;--kd-a:#f2c58a;--kd-a-s:#33270f}
  .kdn-app .teacher-grade-analyzer table.teacher-grade-result-table{border-collapse:collapse!important;border:1px solid var(--kdn-line)!important}
  .kdn-app .teacher-grade-analyzer table.teacher-grade-result-table :is(th,td){border:1px solid var(--kdn-line)!important;text-align:center!important;font-variant-numeric:tabular-nums}
  .kdn-app .teacher-grade-analyzer table.teacher-grade-result-table thead th{background:var(--kdn-surface-2)!important;color:var(--kdn-ink-soft)!important;font-size:13px!important;font-weight:700!important}
  .kdn-app .teacher-grade-analyzer table.teacher-grade-result-table thead th.score-head{background:var(--kd-w-s)!important;color:var(--kd-w)!important}
  .kdn-app .teacher-grade-analyzer table.teacher-grade-result-table thead th.performance-score-head{background:var(--kd-p-s)!important;color:var(--kd-p)!important}
  .kdn-app .teacher-grade-analyzer table.teacher-grade-result-table thead :is(th.rank-head,th.grade-head,th.achievement-head,th.is-r){background:var(--kd-r-s)!important;color:var(--kd-r)!important}
  .kdn-app .teacher-grade-analyzer table.teacher-grade-result-table thead th.is-m{background:var(--kd-m-s)!important;color:var(--kd-m)!important}
  .kdn-app .teacher-grade-analyzer table.teacher-grade-result-table tbody tr:nth-child(even) td{background:transparent!important}
  .kdn-app .teacher-grade-analyzer table.teacher-grade-result-table tbody tr:hover td{background:var(--kdn-surface-2)!important}
  .kdn-app .teacher-grade-analyzer table.teacher-grade-result-table td :is(b,small){display:inline}
  .kdn-app .kdn-min-callout{display:flex;gap:10px;align-items:center;margin:0 0 10px;padding:10px 14px;border-radius:12px;background:var(--kd-m-s,#e2f3f4);color:var(--kd-m,#0e7c86);font-size:14px}
  .kdn-app .kdn-prog{display:inline-flex;align-items:center;gap:8px;font-weight:700}
  .kdn-app .kdn-prog i{display:block;width:64px;height:6px;border-radius:3px;background:var(--kdn-line);overflow:hidden}
  .kdn-app .kdn-prog i b{display:block!important;height:100%;background:var(--kd-m,#0e7c86)}
  /* ── 예상 결과(다시): 왼쪽 가정 · 오른쪽 분포 그래프(등급 구간 띠) · 등급컷 칸 · 성취도 띠 ── */
  .kdn-fc2 .fc-grid{display:grid;grid-template-columns:minmax(280px,360px) minmax(0,1fr);gap:12px;align-items:start}
  .kdn-fc2 .fc-card{border:1px solid var(--kdn-line);border-radius:14px;background:var(--kdn-surface);overflow:hidden}
  .kdn-fc2 .fc-card>header{display:flex;flex-wrap:wrap;align-items:baseline;justify-content:space-between;gap:4px 10px;padding:11px 16px;border-bottom:1px solid var(--kdn-line);background:var(--kdn-surface-2)}
  .kdn-fc2 .fc-main>header{background:var(--kd-r-s,#fdeee5)}.kdn-fc2 .fc-main>header h3{color:#8f3a0c}
  .kdn-fc2 .fc-card>header h3{margin:0;font-size:16px;font-weight:800;color:var(--kdn-ink)}
  .kdn-fc2 .fc-card>header span{font-size:13px;color:var(--kdn-muted)}
  .kdn-fc2 .fc-item{display:grid;gap:6px;padding:12px 16px;border-bottom:1px solid var(--kdn-line)}
  .kdn-fc2 .fc-item .t{display:flex;justify-content:space-between;gap:8px;align-items:baseline}
  .kdn-fc2 .fc-item .t b{font-size:15px;font-weight:800;color:var(--kdn-ink)}
  .kdn-fc2 .fc-item.is-w .t b{color:var(--kd-w,#2457c5)}.kdn-fc2 .fc-item.is-p .t b{color:var(--kd-p,#13804f)}
  .kdn-fc2 .fc-item .t em{font-style:normal;font-size:13px;font-weight:700;color:var(--kdn-muted);white-space:nowrap}
  .kdn-fc2 .fc-item .m{display:flex;align-items:center;gap:8px}
  .kdn-fc2 .fc-item select{flex:1;height:34px;border-radius:9px;border:1px solid var(--kdn-control-line,#cfd5df);background:var(--kdn-surface);font:inherit;font-size:13px;color:var(--kdn-ink)}
  .kdn-fc2 .fc-item .m small{font-size:13px;color:var(--kdn-muted);white-space:nowrap}
  .kdn-fc2 .fc-item .r{display:grid;gap:4px;font-size:13px;color:var(--kdn-ink-soft)}
  .kdn-fc2 .fc-item .r input{width:100%;accent-color:var(--kd-r,#d9561a)}
  .kdn-fc2 .fc-item .r2{display:flex;gap:10px;font-size:13px;color:var(--kdn-ink-soft)}
  .kdn-fc2 .fc-item .r2 input{width:64px;height:32px;margin:0 4px;border-radius:8px;border:1px solid var(--kdn-control-line,#cfd5df);text-align:right;font:inherit}
  .kdn-fc2 .fc-item .ok{font-size:13px;font-weight:700;color:var(--kd-p,#13804f)}
  .kdn-fc2 .fc-as>footer{display:flex;flex-wrap:wrap;gap:8px;align-items:center;padding:12px 16px}
  .kdn-fc2 .fc-as>footer label{display:inline-flex;align-items:center;gap:6px;font-size:13px;color:var(--kdn-ink-soft)}
  .kdn-fc2 .fc-as>footer button{display:inline-flex;align-items:center;gap:5px;height:32px;padding:0 12px;border-radius:9px;border:1px solid var(--kdn-line);background:var(--kdn-surface);font:inherit;font-size:13px;font-weight:700;color:var(--kdn-ink);cursor:pointer}
  .kdn-fc2 .fc-hist{padding:14px 16px 6px}
  .kdn-fc2 .fc-hist svg{display:block;overflow:visible}
  .kdn-fc2 .fc-cuts{display:grid;grid-template-columns:repeat(var(--n),minmax(0,1fr));border-top:1px solid var(--kdn-line)}
  .kdn-fc2 .fc-cuts>div{display:grid;gap:2px;padding:10px 12px;border-left:1px solid var(--kdn-line)}.kdn-fc2 .fc-cuts>div:first-child{border-left:0}
  .kdn-fc2 .fc-cuts span{font-size:13px;font-weight:700;color:var(--kdn-ink-soft)}.kdn-fc2 .fc-cuts span em{display:block;font-style:normal;font-weight:500;color:var(--kdn-muted)}
  .kdn-fc2 .fc-cuts b{font-size:20px;font-weight:800;color:var(--kdn-ink);font-variant-numeric:tabular-nums}.kdn-fc2 .fc-cuts b small{font-size:13px;font-weight:600;color:var(--kdn-muted)}
  .kdn-fc2 .fc-cuts>div>small{font-size:13px;color:var(--kdn-muted)}
  .kdn-fc2 .fc-sub{display:flex;flex-wrap:wrap;align-items:baseline;justify-content:space-between;gap:4px 10px;padding:10px 16px;border-top:1px solid var(--kdn-line);background:var(--kdn-surface-2)}
  .kdn-fc2 .fc-sub h4{margin:0;font-size:15px;font-weight:800;color:var(--kdn-ink)}.kdn-fc2 .fc-sub span{font-size:13px;color:var(--kdn-muted)}
  .kdn-fc2 .fc-ach{display:flex;height:30px;margin:12px 16px 6px;border-radius:8px;overflow:hidden}
  .kdn-fc2 .fc-ach span{display:flex;align-items:center;justify-content:center;border-right:2px solid var(--kdn-surface);color:#fff;font-size:13px;font-weight:800}.kdn-fc2 .fc-ach span:last-child{border-right:0}
  .kdn-fc2 :is(.fc-ach span,.fc-leg i).a0{background:#1f4e8c}.kdn-fc2 :is(.fc-ach span,.fc-leg i).a1{background:#3a6fb0}.kdn-fc2 :is(.fc-ach span,.fc-leg i).a2{background:#6b93c8}.kdn-fc2 :is(.fc-ach span,.fc-leg i).a3{background:#97b4dc;color:#173f70}.kdn-fc2 :is(.fc-ach span,.fc-leg i).a4{background:#c3d4ec;color:#173f70}.kdn-fc2 :is(.fc-ach span,.fc-leg i).ax{background:#b42318}
  .kdn-fc2 .fc-leg{display:flex;flex-wrap:wrap;gap:4px 16px;padding:0 16px 14px;font-size:13px;color:var(--kdn-ink-soft)}
  .kdn-fc2 .fc-leg i{display:inline-block;width:10px;height:10px;margin-right:6px;border-radius:3px;vertical-align:-1px}
  .kdn-fc2 .kdn-fc-list{margin-top:12px}
  @media (max-width:1000px){.kdn-fc2 .fc-grid{grid-template-columns:minmax(0,1fr)}.kdn-fc2 .fc-cuts{grid-template-columns:repeat(2,minmax(0,1fr))}}
  /* 최성보 요약: 청록 */
  .kdn-app .kdg-sum.is-min .kdg-tile:first-child{background:var(--kd-a-s,#fff4dc)}
  .kdn-app .kdg-sum.is-min .kdg-tile.is-risk .v{color:var(--kd-a,#a15c00)}
  .kdn-app .kdg-sum.is-min .kdg-tile.is-fail{background:#fdecea}.kdn-app .kdg-sum.is-min .kdg-tile.is-fail .v{color:#b42318}
  :root[data-kd-ui="dark"] .kdn-app .kdg-sum.is-min .kdg-tile.is-fail{background:#3a1b1a}
  .kdn-app .kdg-sum.is-min{border-color:color-mix(in srgb,var(--kd-m,#0e7c86) 35%,var(--kdn-line))}
  /* 학생 요약 9등급 눈금(다시) */
  .kdn-gauge{position:relative;height:82px;margin:2px 8px 0}
  .kdn-gauge .trk{position:absolute;left:0;right:0;top:36px;display:flex;gap:3px;height:12px}
  .kdn-gauge .trk span{flex:1;border-radius:6px;background:#2c3341}
  .kdn-gauge .trk span.in{background:linear-gradient(90deg,#3b4456,#4a5469)}
  .kdn-gauge .rng{position:absolute;top:32px;height:20px;min-width:10px;border-radius:10px;background:rgba(255,122,61,.28);box-shadow:inset 0 0 0 1.5px rgba(255,160,110,.9)}
  .kdn-gauge .old{position:absolute;top:36px;width:12px;height:12px;margin-left:-6px;border-radius:50%;border:2px solid #aeb6c4;background:#1d1f26;box-sizing:border-box}
  .kdn-gauge .knob{position:absolute;top:29px;width:26px;height:26px;margin-left:-13px;border-radius:50%;background:#fff;box-shadow:0 0 0 5px rgba(255,122,61,.35),0 2px 6px rgba(0,0,0,.4)}
  .kdn-gauge .knob::after{content:"";position:absolute;inset:7px;border-radius:50%;background:#ff7a3d}
  .kdn-gauge .bub{position:absolute;top:-2px;transform:translateX(-50%);padding:2px 10px;border-radius:8px;background:#ff7a3d;color:#1c212c;font-size:15px;font-weight:800;white-space:nowrap;font-variant-numeric:tabular-nums}
  .kdn-gauge .bub::after{content:"";position:absolute;left:50%;bottom:-5px;width:10px;height:10px;margin-left:-5px;background:#ff7a3d;transform:rotate(45deg);border-radius:2px}
  .kdn-gauge .bub.is-start{transform:translateX(-14px)}.kdn-gauge .bub.is-start::after{left:14px}
  .kdn-gauge .bub.is-end{transform:translateX(calc(-100% + 14px))}.kdn-gauge .bub.is-end::after{left:auto;right:9px}
  .kdn-gauge .nums{position:absolute;left:0;right:0;top:56px;height:18px}
  .kdn-gauge .nums span{position:absolute;transform:translateX(-50%);font-size:13px;font-weight:700;color:#8e97a8;font-variant-numeric:tabular-nums}
  .kdn-gauge .nums span.in{color:#fff}
  .kdn-gauge-key{display:flex;flex-wrap:wrap;gap:4px 14px;font-size:13px;color:#b9c0cc}
  .kdn-gauge-key i{display:inline-block;margin-right:6px;vertical-align:-2px}
  .kdn-gauge-key .k-now{width:12px;height:12px;border-radius:50%;background:#ff7a3d;box-shadow:0 0 0 3px rgba(255,122,61,.35)}
  .kdn-gauge-key .k-rng{width:22px;height:10px;border-radius:5px;background:rgba(255,122,61,.28);box-shadow:inset 0 0 0 1.5px rgba(255,160,110,.9)}
  .kdn-gauge-key .k-old{width:10px;height:10px;border-radius:50%;border:2px solid #aeb6c4;box-sizing:border-box}
  /* 수시 지원 구성 6칸: 숫자도 본문 글꼴(따로 노는 숫자 글꼴 빼기), 글자 크기 3단계(13·15·16), 전형 표시 색 = 교과 파랑 · 종합 초록 */
  .kdn-app .kd-consult-board,.kdn-app .kd-consult-board *{font-family:inherit!important}
  .kdn-app .kd-consult-board>header b{font-size:16px!important;font-weight:800}
  .kdn-app .kd-consult-board .slot{min-height:104px!important;gap:2px!important;padding:10px 12px!important;border-radius:12px!important;background:var(--kdn-surface)!important;border:1px solid var(--kdn-line)!important}
  .kdn-app .kd-consult-board .slot .top b{font-size:13px!important;font-weight:700;color:var(--kdn-muted)!important}
  .kdn-app .kd-consult-board .slot .top em{font-size:13px!important;font-weight:800!important;padding:1px 8px!important;border-radius:6px!important}
  .kdn-app .kd-consult-board .slot.t-교과 .top em{background:#eaf0fc!important;color:#2457c5!important}
  .kdn-app .kd-consult-board .slot.t-종합 .top em{background:#e6f4ec!important;color:#13804f!important}
  .kdn-app .kd-consult-board .slot.t-교과{border-color:color-mix(in srgb,#2457c5 30%,var(--kdn-line))!important}
  .kdn-app .kd-consult-board .slot.t-종합{border-color:color-mix(in srgb,#13804f 30%,var(--kdn-line))!important}
  .kdn-app .kd-consult-board .slot strong{font-size:16px!important;font-weight:800!important;margin-top:4px}
  .kdn-app .kd-consult-board .slot span,.kdn-app .kd-consult-board .slot small{font-size:13px!important;color:var(--kdn-ink-soft)!important}
  .kdn-app .kd-consult-board .slot small{color:var(--kdn-muted)!important}
  .kdn-app .kd-consult-board .slot .top button{width:26px!important;height:26px!important;font-size:13px!important}
  .kdn-app .kd-consult-board .slot.is-empty{border:1.5px dashed var(--kdn-control-line,#cfd5df)!important;background:transparent!important}
  /* 제목 옆 범위 표시(2학년 | 최성보): 칸이 나뉜 알약, 본문 글꼴 · 제목과 같은 굵기 체계 */
  .kdn-app .kdr-h2-chip.is-scope{display:inline-flex;align-items:stretch;padding:0;overflow:hidden;border-radius:999px;border:1px solid var(--kdn-control-line,#cfd5df);background:var(--kdn-surface);font-family:inherit;font-size:14px;font-weight:700;letter-spacing:-.01em;vertical-align:4px}
  .kdn-app .kdr-h2-chip.is-scope span{display:inline-flex;align-items:center;padding:3px 12px;color:var(--kdn-ink)}
  .kdn-app .kdr-h2-chip.is-scope span+span{border-left:1px solid var(--kdn-control-line,#cfd5df);background:#e2f3f4;color:#0e7c86}
  :root[data-kd-ui="dark"] .kdn-app .kdr-h2-chip.is-scope span+span{background:#143338;color:#6fd0d8}
  /* 출결·예방지도 목록 표(kpa-table)도 같은 표 규칙: 칸 테두리 · 가운데 정렬 · 머리줄 청록(최성보) */
  .kdn-app .kpa .kpa-table{border-collapse:collapse}
  .kdn-app .kpa .kpa-table :is(th,td){border:1px solid var(--kdn-line)!important;text-align:center!important}
  .kdn-app .kpa .kpa-table thead th{background:#e2f3f4!important;color:#0a5a61!important;font-size:13px!important}
  :root[data-kd-ui="dark"] .kdn-app .kpa .kpa-table thead th{background:#143338!important;color:#9fe2e8!important}
  .kdn-app .kpa .kpa-table td:last-child{width:auto}
  .kdn-app .kpa .kpa-st thead th{font-size:13px!important}.kdn-app .kpa .kpa-st thead th small{font-size:13px!important}
  /* ── 공지 쓰기(다시): 머리 한 줄 · 종류는 색 알약 · 오른쪽 위 학생 화면 미리보기 ── */
  /* 위 "대상 1반 · 학급 전체" 줄과 겹쳐서 작성 상자 머리는 숨겨요 */
  .kdn-app .kdn-ntc-head{display:none!important}
  .kdn-app .kdn-ntc-head>div>div{font-size:18px!important}
  .kdn-app .kdn-ntc-to{margin-right:8px;font-size:14px;font-weight:700;color:var(--kdn-muted)}
  .kdn-app .kdn-kind{display:inline-flex!important;align-items:center;gap:6px;height:36px!important;padding:0 14px!important;border-radius:999px!important;border:1px solid var(--kdn-control-line,#cfd5df)!important;background:var(--kdn-surface)!important;font-size:14px!important;font-weight:700!important;color:var(--kc)!important;box-shadow:none!important}
  .kdn-app .kdn-kind::before{content:"";width:8px;height:8px;border-radius:50%;background:var(--kc)}
  .kdn-app .kdn-kind[aria-pressed="true"]{border-color:var(--kc)!important;box-shadow:inset 0 0 0 1px var(--kc)!important;background:color-mix(in srgb,var(--kc) 8%,var(--kdn-surface))!important}
  .kdn-app .k0{--kc:#2457c5}.kdn-app .k1{--kc:#d9561a}.kdn-app .k2{--kc:#13804f}.kdn-app .k3{--kc:#0e7c86}.kdn-app .k4{--kc:#a15c00}
  .kdn-app .kdn-ntc-prev{display:grid;gap:8px;padding:12px;margin:0 0 4px;border-radius:12px;background:var(--kdn-surface-2)}
  .kdn-app .kdn-ntc-prev>small{font-size:13px;font-weight:700;color:var(--kdn-muted)}
  .kdn-app .kdn-ntc-prev .post{display:grid;gap:6px;padding:12px 14px;border:1px solid var(--kdn-line);border-radius:12px;background:var(--kdn-surface)}
  .kdn-app .kdn-ntc-prev .post header{display:flex;align-items:center;gap:8px;font-size:13px;color:var(--kdn-muted)}
  .kdn-app .kdn-ntc-prev .post .k{padding:2px 9px;border-radius:999px;font-size:13px;font-weight:800;color:var(--kc);background:color-mix(in srgb,var(--kc) 12%,transparent)}
  .kdn-app .kdn-ntc-prev .post b{font-size:16px;font-weight:800;color:var(--kdn-ink)}
  .kdn-app .kdn-ntc-prev .post p{margin:0;font-size:14px;color:var(--kdn-ink-soft);white-space:pre-wrap}
  .kdn-app .kdn-ntc-prev .post footer{display:flex;gap:12px;padding-top:6px;border-top:1px solid var(--kdn-line);font-size:13px;color:var(--kdn-muted)}
  .kdn-app .kdn-ntc-prev .post footer span{display:inline-flex;align-items:center;gap:4px}
  .kdn-app .kdn-ntc-diag{padding:8px!important;background:transparent!important}
  .kdn-app .kd-consult-todo small{font-size:13px!important}.kdn-app .kd-consult-todo li button{font-size:13px}
  .kdn-app .kdn-rs-print{display:inline-flex;align-items:center;gap:6px;height:38px;padding:0 14px;margin-left:auto;border-radius:10px;border:1px solid var(--kdn-line);background:var(--kdn-surface);font:inherit;font-size:14px;font-weight:700;color:var(--kdn-ink);cursor:pointer}
  .kdn-app .kdn-rs-head{min-height:48px}
  /* 지필 결과 '점수 요약' 카드(4칸 대신): 큰 평균 · 범위 막대 · 세 숫자 한 줄 */
  .kdn-app .kdg-sum2{display:grid;align-content:start;gap:14px}
  .kdg-sum2 .avg{display:flex;align-items:baseline;gap:8px;padding-top:4px}
  .kdg-sum2 .avg span{font-size:14px;font-weight:700;color:var(--kdn-ink-soft)}
  .kdg-sum2 .avg b{font-size:44px;font-weight:800;letter-spacing:-.03em;line-height:1;color:var(--kdn-ink);font-variant-numeric:tabular-nums}
  .kdg-sum2 .avg em{font-style:normal;font-size:15px;font-weight:600;color:var(--kdn-muted)}
  .kdg-sum2 .range{position:relative;height:64px;margin:0 6px}
  .kdg-sum2 .range .trk{position:absolute;left:0;right:0;top:22px;height:8px;border-radius:4px;background:var(--kdn-surface-2)}
  .kdg-sum2 .range .span{position:absolute;top:22px;height:8px;border-radius:4px;background:color-mix(in srgb,var(--kd-r,#d9561a) 35%,transparent)}
  .kdg-sum2 .range .pt{position:absolute;top:19px;width:14px;height:14px;margin-left:-7px;border-radius:50%;background:var(--kdn-surface);border:3px solid var(--kd-r,#d9561a);box-sizing:border-box}
  .kdg-sum2 .range .pt.av{top:15px;width:22px;height:22px;margin-left:-11px;background:var(--kd-r,#d9561a);border-color:var(--kdn-surface);box-shadow:0 0 0 2px var(--kd-r,#d9561a)}
  .kdg-sum2 .range .lb{position:absolute;top:0;transform:translateX(-50%);font-size:13px;font-weight:700;color:var(--kdn-ink-soft);font-variant-numeric:tabular-nums;white-space:nowrap}
  .kdg-sum2 .range .ax{position:absolute;left:0;right:0;top:40px;display:flex;justify-content:space-between;font-size:13px;color:var(--kdn-muted)}
  .kdg-sumt{width:100%;border-collapse:separate;border-spacing:0;border:1px solid var(--kdn-line);border-radius:12px;overflow:hidden;table-layout:fixed}
  .kdg-sumt th,.kdg-sumt td{text-align:center;border-left:1px solid var(--kdn-line);font-variant-numeric:tabular-nums}
  .kdg-sumt tr>*:first-child{border-left:0}
  .kdg-sumt th{height:36px;background:var(--kdn-surface-2);border-bottom:1px solid var(--kdn-line);font-size:14px;font-weight:700;color:var(--kdn-ink-soft)}
  .kdg-sumt th.av{background:var(--kd-r-s,#fdeee5);color:#8f3a0c}
  .kdg-sumt td{height:64px;font-size:24px;font-weight:700;color:var(--kdn-ink)}
  .kdg-sumt td.av{font-size:30px;color:#c2410c;background:color-mix(in srgb,#fdeee5 45%,var(--kdn-surface))}
  .kdg-sumt td small{font-size:13px;font-weight:600;color:var(--kdn-ink-soft);white-space:nowrap}
  .kdg-sumt td:last-child{white-space:nowrap;font-size:21px}
  .kdg-sumt td small{display:inline!important;margin-left:2px}
  :root[data-kd-ui="dark"] .kdg-ladder2 .hd>span:last-child{color:var(--kdn-surface)}
  :root[data-kd-ui="dark"] .kdg-ladder2 :is(.c1,.c2,.c3,.c4) .track b.in{color:var(--kdn-surface)}
  :root[data-kd-ui="dark"] .kdg-ladder2 .track b.in{color:#fff}
  :root[data-kd-ui="dark"] .kdg-sumt th.av{background:#3a2216;color:#ffc3a1}:root[data-kd-ui="dark"] .kdg-sumt td.av{color:#ff9a63;background:#24180f}
  .kdg-sum2 .range{height:78px;margin:6px 34px 0}
  .kdg-sum2 .range .trk,.kdg-sum2 .range .span{top:30px}
  .kdg-sum2 .range .pt{top:27px}.kdg-sum2 .range .pt.av{top:23px}
  .kdg-sum2 .range .lb{top:2px;font-size:14px;font-weight:700;color:var(--kdn-ink)}
  .kdg-sum2 .range .lb.av{top:52px;color:#c2410c}
  :root[data-kd-ui="dark"] .kdg-sum2 .range .lb.av{color:#ff9a63}
  .kdg-sum2 .range .ax{top:52px;font-size:13px}
  .kdg-sum2 .range .ax span:first-child{transform:translateX(-30px)}.kdg-sum2 .range .ax span:last-child{transform:translateX(32px)}
  .kdg-sumt td{height:58px;font-size:20px}
  .kdg-sumt td.av{font-size:26px}
  .kdg-sumt th{font-size:13px}
  .kdg-sumt td:last-child{font-size:19px}
  .kdg-hist{--g1:#c2410c;--g2:#ea7a1a;--g3:#f5a623;--g4:#f7cf5a;--g5:#f3e6b0;display:grid;grid-template-columns:repeat(10,minmax(0,1fr));align-items:end;gap:4px;height:132px;margin-top:2px;padding:0 2px;border-bottom:1px solid var(--kdn-line)}
  .kdg-hist.is-9{--g1:#9a3412;--g2:#c2410c;--g3:#e0611a;--g4:#ea7a1a;--g5:#f2921f;--g6:#f5a623;--g7:#f7bd3e;--g8:#f7cf5a;--g9:#f3e6b0}
  .kdg-hist .b{position:relative;display:flex;flex-direction:column;justify-content:flex-end;align-items:center;height:100%;min-width:0}
  .kdg-hist .b i{display:block;width:100%;min-height:2px;border-radius:5px 5px 0 0;background:var(--c,var(--kdn-control-line,#cfd5df));transform-origin:bottom;animation:kdgHistIn .5s cubic-bezier(.23,1,.32,1) both}
  @keyframes kdgHistIn{from{transform:scaleY(0)}}
  .kdg-hist .c{font-size:13px;font-weight:700;color:var(--kdn-ink-soft);font-variant-numeric:tabular-nums;line-height:1.4}
  .kdg-hist small{position:absolute;bottom:-20px;left:0;transform:translateX(-50%);font-size:13px;color:var(--kdn-muted);font-variant-numeric:tabular-nums}
  .kdg-hist{margin-bottom:22px}
  .kdg-hist .g1{--c:var(--g1)}.kdg-hist .g2{--c:var(--g2)}.kdg-hist .g3{--c:var(--g3)}.kdg-hist .g4{--c:var(--g4)}.kdg-hist .g5{--c:var(--g5)}.kdg-hist .g6{--c:var(--g6)}.kdg-hist .g7{--c:var(--g7)}.kdg-hist .g8{--c:var(--g8)}.kdg-hist .g9{--c:var(--g9)}
  @media (prefers-reduced-motion:reduce){.kdg-hist .b i{animation:none}}
  .kdg-sumt th{height:auto;padding:0 8px;background:var(--kdn-surface-2);border-bottom:0;font-size:13px;font-weight:700;color:var(--kdn-ink-soft);width:16%}
  .kdg-sumt th.av{background:var(--kd-r-s,#fdeee5);color:#8f3a0c}
  .kdg-sumt td{height:52px;font-size:20px;width:17.3%}
  .kdg-sumt td.av{font-size:24px}
  .kdg-sumt td:last-child{font-size:20px}
  .kdg-sumt tr+tr>*{border-top:1px solid var(--kdn-line)}
  .kdg-hist{position:relative;height:170px;margin-top:6px;padding-top:28px}
  .kdg-hist .avl{position:absolute;top:4px;bottom:0;width:0;border-left:2px dashed #c2410c;z-index:1;pointer-events:none}
  .kdg-hist .avl b{position:absolute;top:0;left:6px;padding:1px 7px;border-radius:6px;background:#c2410c;color:#fff;font-size:13px;font-weight:700;white-space:nowrap;font-variant-numeric:tabular-nums}
  .kdn-app .kdg-card.kdg-sum2>header{background:#eaf0fc;border-bottom-color:#cfdcf6}
  .kdn-app .kdg-card.kdg-sum2>header h3{color:#1d3f8f}
  :root[data-kd-ui="dark"] .kdn-app .kdg-card.kdg-sum2>header{background:#1b2540;border-bottom-color:#2b3a5e}
  :root[data-kd-ui="dark"] .kdn-app .kdg-card.kdg-sum2>header h3{color:#b3c8ff}
  .kdg-sumt thead th,.kdg-sumt .lbl th{height:32px;padding:0 6px;width:auto;background:var(--kdn-surface-2);border-bottom:0;font-size:13px}
  .kdg-sumt td{height:48px;width:33.3%;font-size:20px}
  .kdg-sumt td.av{font-size:22px}
  .kdg-sumt td small{font-size:13px}
  .kdg-sumt td{height:44px}
  .kdg-hist{height:150px}
  .kdg-ladder2:not(.is-9) .row{min-height:58px}
  /* 등급컷 카드와 점수 요약 카드 높이 맞추기: 등급컷 표가 카드 남는 높이를 행마다 나눠 채워요 */
  .kdn-app .kdg-card:has(>.kdg-ladder2){display:flex;flex-direction:column}
  .kdn-app .kdg-card>.kdg-ladder2{flex:1;grid-template-rows:40px;grid-auto-rows:minmax(56px,1fr)}
  .kdg-hist .avl.r b{left:auto;right:6px}
  .kdg-hist .end{left:auto!important;right:0;transform:translateX(50%)!important}
  .kdg-hist .b:first-child small{transform:none}
  .kdg-sum2 .mini{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;margin:0}
  .kdg-sum2 .mini div{padding:10px 12px;border-radius:10px;background:var(--kdn-surface-2)}
  .kdg-sum2 .mini dt{font-size:13px;font-weight:700;color:var(--kdn-muted)}
  .kdg-sum2 .mini dd{margin:2px 0 0;font-size:20px;font-weight:800;color:var(--kdn-ink);font-variant-numeric:tabular-nums}
  .kdg-sum2 .mini dd small{font-size:13px;font-weight:600;color:var(--kdn-muted)}
  /* ── 선생님 ZONE 홈(다시) ── */
  .kdz2{display:grid;gap:14px}
  .kdz2-row{display:grid;grid-template-columns:minmax(0,1.5fr) minmax(300px,1fr);gap:14px;align-items:start}
  .kdz2-row.is-one{grid-template-columns:minmax(0,1fr)}
  .kdz2-card{border:1px solid var(--kdn-line);border-radius:16px;background:var(--kdn-surface);overflow:hidden}
  .kdz2-card>header{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:12px 18px;border-bottom:1px solid var(--kdn-line)}
  .kdz2-card>header h3{margin:0;font-size:16px;font-weight:800;color:var(--kdn-ink)}
  .kdz2-card>header span{font-size:13px;font-weight:700;color:var(--kdn-muted)}
  .kdz2-card .lk{display:inline-flex;align-items:center;gap:4px;border:0;background:none;padding:4px 0;font:inherit;font-size:14px;font-weight:700;color:var(--kdn-accent-text);cursor:pointer}
  .kdz2-card .lk:hover{text-decoration:underline;text-underline-offset:3px}
  .kdz2-work ul,.kdz2-agenda ul{margin:0;padding:0;list-style:none}
  .kdz2-work li{display:grid;grid-template-columns:12px minmax(140px,1fr) minmax(120px,1.2fr) auto auto;gap:14px;align-items:center;padding:14px 18px;border-top:1px solid var(--kdn-line)}
  .kdz2-work li:first-child{border-top:0}
  .kdz2-work .t-w{--t:#2457c5}.kdz2-work .t-m{--t:#0e7c86}.kdz2-work .t-r{--t:#d9561a}
  .kdz2-work .dot{width:12px;height:12px;border-radius:4px;background:var(--t)}
  .kdz2-work .tx b{display:block;font-size:16px;font-weight:800;color:var(--kdn-ink)}
  .kdz2-work .tx small{font-size:13px;color:var(--kdn-muted);font-variant-numeric:tabular-nums}
  .kdz2-work .bar{display:block;height:8px;border-radius:4px;background:var(--kdn-surface-2);overflow:hidden}
  .kdz2-work .bar i{display:block;height:100%;border-radius:4px;background:var(--t)}
  .kdz2-work .steps{display:flex;flex-wrap:wrap;gap:6px}
  .kdz2-work .steps button{display:inline-flex;align-items:center;gap:6px;height:30px;padding:0 10px;border-radius:8px;border:1px solid var(--kdn-line);background:var(--kdn-surface);font:inherit;font-size:13px;font-weight:700;color:var(--kdn-ink);cursor:pointer}
  .kdz2-work .steps button:hover{background:var(--kdn-surface-2)}
  .kdz2-work .steps i{display:grid;place-items:center;width:18px;height:18px;border-radius:50%;background:color-mix(in srgb,var(--t) 15%,transparent);color:var(--t);font-style:normal;font-size:12px;font-weight:800}
  .kdz2-work .dd{padding:3px 10px;border-radius:999px;background:var(--kdn-surface-2);font-size:13px;font-weight:800;color:var(--kdn-ink-soft);white-space:nowrap;font-variant-numeric:tabular-nums}
  .kdz2-work .dd.hot{background:#fdecea;color:#b42318}
  .kdz2-work .go{display:inline-flex;align-items:center;gap:6px;height:36px;padding:0 14px;border-radius:10px;border:1px solid color-mix(in srgb,var(--t) 40%,var(--kdn-line));background:color-mix(in srgb,var(--t) 8%,var(--kdn-surface));font:inherit;font-size:14px;font-weight:800;color:var(--t);cursor:pointer;white-space:nowrap;transition:transform .16s cubic-bezier(.23,1,.32,1),background-color .15s ease}
  .kdz2-work .go:hover{background:color-mix(in srgb,var(--t) 14%,var(--kdn-surface))}.kdz2-work .go:active{transform:scale(.97)}
  .kdz2-agenda li{display:grid;grid-template-columns:52px minmax(0,1fr) auto;gap:12px;align-items:center;padding:11px 18px;border-top:1px solid var(--kdn-line)}
  .kdz2-agenda li:first-child{border-top:0}
  .kdz2-agenda .when{font-size:13px;font-weight:800;color:var(--kdn-ink-soft);font-variant-numeric:tabular-nums;white-space:nowrap}
  .kdz2-agenda .is-hot .when{color:#b42318}.kdz2-agenda .is-exam .when{color:var(--kdn-accent-text)}
  .kdz2-agenda .tx b{font-size:15px;font-weight:700;color:var(--kdn-ink)}.kdz2-agenda .tx small{margin-left:8px;font-size:13px;color:var(--kdn-muted)}
  .kdz2-agenda .is-quiet .tx b{font-weight:600;color:var(--kdn-muted)}
  .kdz2-apps{display:grid;grid-template-columns:repeat(auto-fill,minmax(170px,1fr));gap:8px;padding:10px}
  .kdz2-apps .app{position:relative;display:flex;align-items:center;gap:10px;min-height:52px;padding:8px 12px;border-radius:12px;border:1px solid transparent;background:var(--kdn-surface-2);font:inherit;font-size:14px;font-weight:700;color:var(--kdn-ink);cursor:pointer;text-align:left;transition:transform .16s cubic-bezier(.23,1,.32,1),background-color .15s ease,border-color .15s ease}
  .kdz2-apps .app:hover{background:var(--kdn-surface);border-color:var(--kdn-line)}.kdz2-apps .app:active{transform:scale(.98)}
  .kdz2-apps .ic{display:grid;place-items:center;flex:none;width:34px;height:34px;border-radius:9px;background:var(--kdn-surface);color:var(--kdn-accent-text)}
  .kdz2-apps .nm{flex:1;min-width:0}
  .kdz2-apps .kdr-b{position:static}
  @media (max-width:1100px){.kdz2-row{grid-template-columns:minmax(0,1fr)}.kdz2-work li{grid-template-columns:12px minmax(0,1fr) auto;row-gap:8px}.kdz2-work .bar,.kdz2-work .steps{grid-column:2/-1;grid-row:2}.kdz2-work .go{grid-column:3;grid-row:1}.kdz2-work .dd{display:none}}
  /* ── 선생님 ZONE 홈 v4: Linear식 업무 판(목록 + 자세히) 위주, 일정·할 일·시간표는 머리 색으로 구분 ── */
  .kdz4{display:grid;grid-template-columns:minmax(0,1fr);gap:16px}
  .kdz4>*{min-width:0}
  .kdz4 .t-w{--t:#2457c5;--ts:#eaf0fc}.kdz4 .t-m{--t:#0e7c86;--ts:#e2f3f4}.kdz4 .t-r{--t:#d9561a;--ts:#fdeee5}
  .kdz4 .kdz-today{margin:0;padding:16px 18px;border-radius:18px;border:1px solid var(--kdn-line);background:var(--kdn-surface);gap:12px}
  /* 머리줄: 색 배지 + 제목 + 개수. 영역마다 배지 색이 달라 한눈에 구분돼요 */
  .kdz4-hd{--h:var(--kdn-accent);display:flex;align-items:center;gap:10px;margin:0;padding:0 18px;height:54px;border-bottom:1px solid var(--kdn-line)}
  .kdz4-hd.is-work{--h:#d9561a}.kdz4-hd.is-cal{--h:#2457c5}.kdz4-hd.is-todo{--h:#13804f}
  .kdz4-hd .bdg{display:grid;place-items:center;width:30px;height:30px;border-radius:9px;background:color-mix(in srgb,var(--h) 13%,var(--kdn-surface));color:var(--h)}
  .kdz4-hd h3{margin:0;font-size:16px;font-weight:700;color:var(--kdn-ink)}
  .kdz4-hd .n{min-width:22px;height:22px;padding:0 7px;border-radius:999px;background:var(--kdn-surface-2);display:grid;place-items:center;font-size:13px;font-weight:700;color:var(--kdn-ink-soft);font-variant-numeric:tabular-nums}
  .kdz4-hd .lk{margin-left:auto}
  .kdz4 .lk{display:inline-flex;align-items:center;gap:4px;border:0;background:none;padding:4px 0;font:inherit;font-size:14px;font-weight:700;color:var(--kdn-accent-text);cursor:pointer}
  .kdz4 .lk:hover{text-decoration:underline;text-underline-offset:3px}
  .kdz4 .dd{padding:3px 10px;border-radius:999px;background:var(--kdn-surface-2);font-size:13px;font-weight:700;color:var(--kdn-ink-soft);white-space:nowrap;font-variant-numeric:tabular-nums}
  .kdz4 .dd.hot{background:#fdecea;color:#b42318}
  /* 업무 판 */
  .kdz4-board,.kdz4-card{border:1px solid var(--kdn-line);border-radius:18px;background:var(--kdn-surface);overflow:hidden;box-shadow:0 1px 2px rgba(16,24,40,.04),0 8px 24px -12px rgba(16,24,40,.10)}
  .kdz4-split{display:grid;grid-template-columns:minmax(0,1fr) minmax(300px,380px)}
  .kdz4-list{margin:0;padding:8px;list-style:none;display:grid;gap:4px;align-content:start;background:var(--kdn-surface-2);border-right:1px solid var(--kdn-line)}
  .kdz4-list button{display:grid;grid-template-columns:40px minmax(0,1fr) 96px auto;gap:14px;align-items:center;width:100%;min-height:64px;padding:10px 14px;border:1px solid transparent;border-radius:12px;background:transparent;font:inherit;text-align:left;cursor:pointer;transition:background-color .15s ease,border-color .15s ease,transform .16s cubic-bezier(.23,1,.32,1)}
  .kdz4-list button:hover{background:var(--kdn-surface)}
  .kdz4-list button:active{transform:scale(.99)}
  .kdz4-list button[aria-pressed="true"]{background:var(--kdn-surface);border-color:color-mix(in srgb,var(--t) 35%,var(--kdn-line));box-shadow:0 1px 3px rgba(16,24,40,.08)}
  .kdz4-list .ic{display:grid;place-items:center;width:40px;height:40px;border-radius:11px;background:var(--ts);color:var(--t)}
  .kdz4-list .tx small{display:block;margin-top:1px;font-size:13px;color:var(--kdn-muted);font-variant-numeric:tabular-nums}
  .kdz4-list .tx b{display:block;font-size:15px;font-weight:700;line-height:1.35;color:var(--kdn-ink)}
  .kdz4-list .dd{min-width:88px;text-align:center;background:var(--kdn-surface);box-shadow:inset 0 0 0 1px var(--kdn-line)}
  .kdz4-list .dd.hot{background:#fdecea;box-shadow:none}
  .kdz4-list .mb{height:6px;border-radius:3px;background:color-mix(in srgb,var(--t) 12%,var(--kdn-surface-2));overflow:hidden}
  .kdz4-list .mb i{display:block;height:100%;border-radius:3px;background:var(--t)}
  .kdz4-det{display:grid;align-content:start;gap:16px;padding:0 0 20px;animation:kdz4In .22s cubic-bezier(.23,1,.32,1)}
  @keyframes kdz4In{from{opacity:.4;transform:translateY(4px)}}
  .kdz4-det .top{display:flex;justify-content:space-between;align-items:flex-start;gap:12px;padding:18px 22px;background:linear-gradient(180deg,var(--ts),color-mix(in srgb,var(--ts) 30%,var(--kdn-surface)));border-bottom:1px solid color-mix(in srgb,var(--t) 18%,var(--kdn-line))}
  .kdz4-det .eb{display:inline-flex;align-items:center;gap:6px;font-size:13px;font-weight:700;color:var(--t)}
  .kdz4-det h4{margin:6px 0 0;font-size:20px;font-weight:700;line-height:1.3;color:var(--kdn-ink)}
  .kdz4-det .big{font-size:34px;font-weight:700;line-height:1;letter-spacing:-.01em;color:var(--t);font-variant-numeric:tabular-nums;white-space:nowrap}
  .kdz4-det .big.hot{color:#b42318}
  .kdz4-det dl{display:grid;grid-template-columns:56px minmax(0,1fr);row-gap:10px;margin:0;padding:0 22px;font-size:14px}
  .kdz4-det dt{color:var(--kdn-muted)}
  .kdz4-det dd{display:flex;align-items:center;gap:10px;margin:0;font-weight:600;color:var(--kdn-ink);font-variant-numeric:tabular-nums}
  .kdz4-det .bar{flex:1;height:8px;border-radius:4px;background:var(--kdn-surface-2);overflow:hidden}
  .kdz4-det .bar i{display:block;height:100%;border-radius:4px;background:var(--t)}
  .kdz4-det dd b{font-size:13px;font-weight:700;color:var(--kdn-ink-soft)}
  .kdz4-det .stepper{position:relative;margin:0 22px;padding:0;list-style:none;display:grid;gap:4px}
  .kdz4-det .stepper::before{content:"";position:absolute;left:21px;top:20px;bottom:20px;width:2px;background:var(--kdn-line)}
  .kdz4-det .stepper button{position:relative;display:grid;grid-template-columns:24px minmax(0,1fr) 14px;gap:12px;align-items:center;width:100%;height:42px;padding:0 10px;border:0;border-radius:10px;background:transparent;font:inherit;font-size:14px;font-weight:600;color:var(--kdn-ink);text-align:left;cursor:pointer;transition:background-color .12s ease}
  .kdz4-det .stepper button:hover{background:var(--kdn-surface-2)}
  .kdz4-det .stepper button>svg{color:var(--kdn-muted)}
  .kdz4-det .stepper i{display:grid;place-items:center;width:24px;height:24px;border-radius:50%;border:2px solid var(--kdn-control-line,#c3cad4);background:var(--kdn-surface);font-style:normal;font-size:12px;font-weight:700;color:var(--kdn-muted)}
  .kdz4-det .stepper .is-done i{border-color:#13804f;background:#13804f;color:#fff}
  .kdz4-det .stepper .is-now i{border-color:var(--t);background:var(--t);color:#fff;box-shadow:0 0 0 4px color-mix(in srgb,var(--t) 18%,transparent)}
  .kdz4-det .stepper .is-now button{background:color-mix(in srgb,var(--t) 7%,var(--kdn-surface))}
  .kdz4-det .go{justify-self:start;margin:0 22px;display:inline-flex;align-items:center;gap:8px;height:42px;padding:0 18px;border:0;border-radius:11px;background:var(--t);font:inherit;font-size:15px;font-weight:700;color:#fff;cursor:pointer;box-shadow:0 1px 2px rgba(16,24,40,.12);transition:transform .16s cubic-bezier(.23,1,.32,1),filter .15s ease}
  .kdz4-det .go:hover{filter:brightness(.94)}.kdz4-det .go:active{transform:scale(.97)}
  /* 일정(달력 날짜 칸) · 할 일(네모 체크) */
  .kdz4-duo{display:grid;grid-template-columns:minmax(0,1.25fr) minmax(0,1fr);gap:16px;align-items:stretch}
  .kdz4-up{margin:0;padding:10px;list-style:none;display:grid;gap:6px}
  .kdz4-up li{display:grid;grid-template-columns:52px minmax(0,1fr) auto;gap:14px;align-items:center;padding:8px 10px;border-radius:12px;transition:background-color .15s ease}
  .kdz4-up li:hover{background:var(--kdn-surface-2)}
  .kdz4-up .cal{--c:#2457c5;display:grid;justify-items:center;width:52px;padding:6px 0;border-radius:12px;background:color-mix(in srgb,var(--c) 8%,var(--kdn-surface));box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--c) 20%,var(--kdn-line));line-height:1.15;font-variant-numeric:tabular-nums}
  .kdz4-up .cal small:first-child{font-size:12.5px;font-weight:700;color:var(--c)}
  .kdz4-up .cal b{font-size:20px;font-weight:700;color:var(--kdn-ink)}
  .kdz4-up .cal small:last-child{font-size:12.5px;font-weight:600;color:var(--kdn-muted)}
  .kdz4-up .is-exam .cal{--c:#d9561a}
  .kdz4-up .l{font-size:15px;font-weight:600;color:var(--kdn-ink)}
  .kdz4-empty{margin:0;padding:22px 18px;font-size:15px;color:var(--kdn-muted)}
  .kdz4-todo{margin:0;padding:6px 0;list-style:none}
  .kdz4-todo li{display:grid;grid-template-columns:18px minmax(0,1fr) auto;gap:12px;align-items:center;min-height:46px;padding:6px 18px}
  .kdz4-todo li+li{border-top:1px solid var(--kdn-line)}
  .kdz4-todo .bx{width:18px;height:18px;border-radius:6px;border:2px solid #13804f;background:color-mix(in srgb,#13804f 6%,var(--kdn-surface))}
  .kdz4-todo .is-hot .bx{border-color:#b42318;background:color-mix(in srgb,#b42318 6%,var(--kdn-surface))}
  .kdz4-todo .is-quiet .bx{border-color:var(--kdn-control-line,#c3cad4);background:transparent}
  .kdz4-todo .tx{font-size:15px;color:var(--kdn-ink)}
  .kdz4-todo .is-quiet .tx{color:var(--kdn-muted)}
  .kdz4-todo .when{font-size:13px;font-weight:700;color:var(--kdn-ink-soft);font-variant-numeric:tabular-nums;white-space:nowrap}
  .kdz4-todo .is-hot .when{color:#b42318}
  /* 담임 시간표: 제목과 표 사이를 띄우고(붙어 보이지 않게) 청록 머리로 구분 */
  .kdz4 .kdz-week{padding:0 18px 18px;border-radius:18px;border:1px solid var(--kdn-line);background:var(--kdn-surface);box-shadow:0 1px 2px rgba(16,24,40,.04),0 8px 24px -12px rgba(16,24,40,.10)}
  .kdz4 .kdz-week>.kdz-h{display:flex;align-items:center;gap:10px;margin:0 -18px 16px;padding:0 18px;height:54px;border-bottom:1px solid var(--kdn-line);font-size:16px;font-weight:700;color:var(--kdn-ink)}
  .kdz4 .kdz-week>.kdz-h::before{content:"";flex:none;width:30px;height:30px;border-radius:9px;background:color-mix(in srgb,#0e7c86 13%,var(--kdn-surface)) url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='16' height='16' viewBox='0 0 24 24' fill='none' stroke='%230e7c86' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Crect x='3' y='4' width='18' height='17' rx='2'/%3E%3Cpath d='M3 10h18M9 10v11M15 10v11'/%3E%3C/svg%3E") center/16px no-repeat}
  .kdz4 .kdz-week>.kdz-h small{padding:2px 9px;border-radius:999px;background:var(--kdn-surface-2);font-size:13px;font-weight:600;color:var(--kdn-ink-soft)}
  .kdz4 .kdz-week thead th{height:40px;background:color-mix(in srgb,#0e7c86 8%,var(--kdn-surface));color:#0b5c63}
  .kdz4 .kdz-week td,.kdz4 .kdz-week tbody th{height:46px;padding:8px 6px}
  /* 폰: 바로가기는 가로로 넘기는 한 줄(왼쪽 메뉴가 있는 넓은 화면에선 숨김) */
  .kdz4-apps{display:flex;gap:6px;overflow-x:auto;padding:2px 0 4px}
  .kdz4-apps button{flex:none;display:inline-flex;align-items:center;gap:8px;height:40px;padding:0 14px;border:1px solid var(--kdn-line);border-radius:12px;background:var(--kdn-surface);font:inherit;font-size:14px;font-weight:600;color:var(--kdn-ink);white-space:nowrap;cursor:pointer}
  .kdz4-apps .ic{display:grid;place-items:center;color:var(--kdn-accent-text)}
  .kdz4-apps .kdr-b{position:static}
  @media (min-width:761px){.kdn-app:has(.kdr-rail) .kdz4-apps{display:none}}
  :root[data-kd-ui="dark"] .kdz4 .t-w{--t:#86a9f5;--ts:#1b2540}:root[data-kd-ui="dark"] .kdz4 .t-m{--t:#5ccfd8;--ts:#10302f}:root[data-kd-ui="dark"] .kdz4 .t-r{--t:#ff9a63;--ts:#3a2216}
  :root[data-kd-ui="dark"] .kdz4 .dd.hot{background:rgba(255,120,100,.16);color:#ffb4a6}
  :root[data-kd-ui="dark"] .kdz4 .kdz-week thead th{color:#8fdde3}
  :root[data-kd-ui="dark"] .kdz4-det .go{color:#111418}
  @media (max-width:1180px){.kdz4-split{grid-template-columns:minmax(0,1fr)}.kdz4-list{border-right:0;border-bottom:1px solid var(--kdn-line)}.kdz4-det .top{padding-top:16px}}
  @media (max-width:900px){.kdz4-duo{grid-template-columns:minmax(0,1fr)}}
  @media (max-width:640px){.kdz4-list button{grid-template-columns:36px minmax(0,1fr) auto;gap:10px}.kdz4-list .mb{display:none}.kdz4 .kdz-week-tw{overflow-x:auto}.kdz4 .kdz-week table{min-width:560px}.kdz4-det .big{font-size:26px}}
  @media (prefers-reduced-motion:reduce){.kdz4-det{animation:none}.kdz4-list button,.kdz4-det .go{transition:none}}
  /* ── 선생님 ZONE 홈 v5: 사진판(시계·교시·하루 진행선) + H(Linear식) 업무 판 ── */
  .kdh5{position:relative;isolation:isolate;overflow:hidden;display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:end;gap:18px 24px;min-height:232px;padding:24px 26px 30px;border-radius:20px;background:#15181e;color:#fff}
  .kdh5 .ph{position:absolute;inset:0;z-index:-2;width:100%;height:100%;object-fit:cover;object-position:center 58%;transform:scale(1.08);transition:transform 1.6s cubic-bezier(.23,1,.32,1)}
  .kdh5.is-ready .ph{transform:scale(1);animation:kdh5Drift 38s ease-in-out 1.6s infinite alternate}
  @keyframes kdh5Drift{to{transform:scale(1.05) translate3d(-1%,-1%,0)}}
  .kdh5 .sh{position:absolute;inset:0;z-index:-1;background:linear-gradient(90deg,rgba(10,12,16,.88) 0%,rgba(10,12,16,.6) 45%,rgba(10,12,16,.25) 100%),linear-gradient(0deg,rgba(10,12,16,.7),rgba(10,12,16,0) 55%)}
  .kdh5 .tx{display:grid;gap:4px;align-content:end}
  .kdh5 .dt{font-size:15px;font-weight:600;color:#d7dce4}
  .kdh5 .clk{font-size:60px;font-weight:700;line-height:1;letter-spacing:-.02em;font-variant-numeric:tabular-nums;color:#fff}
  .kdh5 .st{display:flex;flex-wrap:wrap;align-items:center;gap:10px;margin-top:6px;font-size:16px;font-weight:600;color:#eef1f5}
  .kdh5 .st em{display:inline-flex;align-items:center;gap:6px;padding:3px 10px;border-radius:999px;background:rgba(255,255,255,.16);font-style:normal;font-size:13px;font-weight:700;color:#fff;backdrop-filter:blur(6px)}
  .kdh5 .st em.is-live{background:#e5484d}
  .kdh5 .st em i{width:7px;height:7px;border-radius:50%;background:#fff;animation:kdh5Pulse 1.6s ease-in-out infinite}
  @keyframes kdh5Pulse{50%{opacity:.35;transform:scale(.7)}}
  .kdh5 .chips{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}
  .kdh5 .chips em{padding:3px 10px;border-radius:999px;background:rgba(255,255,255,.14);font-style:normal;font-size:13px;font-weight:600;color:#fff}
  .kdh5 .chips em.ex{background:rgba(255,138,76,.28);color:#ffd3b8}
  .kdh5 .tl{display:grid;grid-template-columns:repeat(7,minmax(64px,1fr));gap:6px;margin:0;padding:8px;list-style:none;border-radius:16px;background:rgba(255,255,255,.1);box-shadow:inset 0 0 0 1px rgba(255,255,255,.14);backdrop-filter:blur(12px)}
  .kdh5 .tl li{position:relative;overflow:hidden;display:grid;gap:2px;padding:8px 8px 9px;border-radius:11px;background:rgba(255,255,255,.08);min-width:0}
  .kdh5 .tl li::before{content:"";position:absolute;inset:0 auto 0 0;width:var(--f,0%);background:rgba(255,255,255,.14);transition:width 1.2s cubic-bezier(.23,1,.32,1);z-index:0}
  .kdh5 .tl li.is-on{background:rgba(255,255,255,.2);box-shadow:inset 0 0 0 1.5px #ff8a4c}
  .kdh5 .tl li.is-on::before{background:linear-gradient(90deg,rgba(255,138,76,.25),rgba(255,138,76,.55))}
  .kdh5 .tl li.is-done{opacity:.62}
  .kdh5 .tl li>*{position:relative;z-index:1}
  .kdh5 .tl .n{display:grid;place-items:center;width:20px;height:20px;border-radius:50%;background:rgba(255,255,255,.18);font-size:12px;font-weight:700;color:#fff}
  .kdh5 .tl b{font-size:14px;font-weight:600;color:#fff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .kdh5 .tl small{font-size:13px;color:#c9d0da;font-variant-numeric:tabular-nums}
  .kdh5 .dp{position:absolute;left:0;right:0;bottom:0;height:4px;background:rgba(255,255,255,.14)}
  .kdh5 .dp i{position:relative;display:block;height:100%;background:linear-gradient(90deg,#ffb37f,#ff7a3d);transition:width 1.6s cubic-bezier(.23,1,.32,1)}
  .kdh5 .dp i::after{content:"";position:absolute;right:-5px;top:-4px;width:12px;height:12px;border-radius:50%;background:#ff7a3d;box-shadow:0 0 0 4px rgba(255,122,61,.3),0 0 14px rgba(255,122,61,.8)}
  .kdz5-credit{margin:0;font-size:13px;color:var(--kdn-muted)}
  @media (max-width:1180px){.kdh5{grid-template-columns:minmax(0,1fr)}}
  @media (max-width:640px){.kdh5{padding:20px 16px 26px}.kdh5 .clk{font-size:46px}.kdh5 .tl{grid-template-columns:repeat(7,minmax(54px,1fr));overflow-x:auto}}
  /* H 업무 판 */
  .kh{--k-ink:#191f28;--k-soft:#4e5968;--k-mute:#6b7684;--k-line:#e5e8eb;--k-bg:#fbfbfc;--k-hov:#f4f6f8;--k-sel:#f1f4fb;display:grid;grid-template-columns:220px minmax(0,1fr);min-height:420px;border:1px solid var(--k-line);border-radius:16px;overflow:hidden;background:#fff;box-shadow:0 12px 40px rgba(25,31,40,.08);font-size:14px;color:var(--k-ink)}
  .kh.has-det{grid-template-columns:220px minmax(0,1fr) 360px}
  .kh .t-w{--t:#2457c5}.kh .t-m{--t:#0e7c86}.kh .t-r{--t:#d9561a}.kh .t-g{--t:#13804f}.kh .t-k{--t:#6b7684}
  .kh-side{padding:14px 10px;background:var(--k-bg);border-right:1px solid var(--k-line)}
  .kh-side .who{display:flex;align-items:center;gap:10px;padding:4px 8px 14px;font-weight:600}
  .kh-side .who i{display:grid;place-items:center;min-width:26px;height:26px;padding:0 6px;border-radius:7px;background:var(--k-ink);color:#fff;font-style:normal;font-size:13px;font-weight:700}
  .kh-side button{display:flex;align-items:center;gap:10px;width:100%;height:32px;padding:0 8px;border:0;border-radius:7px;background:transparent;font:inherit;font-size:14px;font-weight:600;color:var(--k-soft);text-align:left;cursor:pointer;transition:background-color .12s ease}
  .kh-side button:hover{background:#eef0f3;color:var(--k-ink)}
  .kh-side .v[aria-pressed="true"]{background:#e8ebef;color:var(--k-ink)}
  .kh-side .v svg{color:var(--k-mute)}
  .kh-side .nm{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .kh-side .n{font-size:13px;font-weight:600;color:var(--k-mute);font-variant-numeric:tabular-nums}
  .kh-side h5{margin:16px 8px 4px;font-size:13px;font-weight:600;color:var(--k-mute)}
  .kh-side .apps .ic{display:grid;place-items:center;color:var(--c)}
  .kh-side .kdr-b{position:static}
  .kh-list{min-width:0;background:#fff;border-right:1px solid var(--k-line);animation:khIn .2s cubic-bezier(.23,1,.32,1)}
  @keyframes khIn{from{opacity:.5}}
  .kh-top{display:flex;align-items:center;gap:8px;height:48px;padding:0 18px;border-bottom:1px solid var(--k-line)}
  .kh-top .tab{padding:4px 10px;border-radius:7px;font-weight:600;color:var(--k-mute)}.kh-top .tab.on{background:#f1f3f5;color:var(--k-ink)}
  .kh-top .lk,.kh .lk{margin-left:auto;display:inline-flex;align-items:center;gap:4px;border:0;background:none;padding:4px 0;font:inherit;font-size:14px;font-weight:600;color:#2457c5;cursor:pointer}
  .kh .lk:hover{text-decoration:underline;text-underline-offset:3px}
  .kh-list .gh{display:flex;align-items:center;gap:8px;height:36px;padding:0 18px;background:#f7f8f9;border-bottom:1px solid var(--k-line);font-size:13px;font-weight:600;color:var(--k-soft)}
  .kh-list .gh span{font-weight:400;color:var(--k-mute);font-variant-numeric:tabular-nums}
  .kh-list ul{margin:0;padding:0;list-style:none}
  .kh-list li>button,.kh-list li>.r{display:grid;grid-template-columns:22px 18px minmax(0,1fr) auto 52px;gap:10px;align-items:center;width:100%;height:46px;padding:0 18px;border:0;border-bottom:1px solid #f0f2f4;background:transparent;font:inherit;color:var(--k-ink);text-align:left;cursor:pointer;transition:background-color .12s ease}
  .kh-list li>.r{cursor:default}
  .kh-list li>button:hover{background:#f7f8f9}
  .kh-list li>button[aria-pressed="true"]{background:var(--k-sel)}
  .kh-list .pr{font-size:13px;font-weight:700;letter-spacing:-1px;color:var(--k-mute)}.kh-list .pr.u{color:#e5484d}
  .kh .pie{width:16px;height:16px;border-radius:50%;background:conic-gradient(var(--t) var(--p),transparent 0);box-shadow:inset 0 0 0 1.5px var(--t),inset 0 0 0 3px #fff}
  .kh-list .ring{width:16px;height:16px;border-radius:50%;border:1.5px dashed var(--t)}
  .kh-list .bx{width:16px;height:16px;border-radius:5px;border:1.5px solid var(--t)}
  .kh-list b{font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .kh-list .lab{display:inline-flex;align-items:center;gap:5px;padding:1px 9px;border:1px solid var(--k-line);border-radius:999px;font-size:13px;color:var(--k-soft);white-space:nowrap}
  .kh-list .lab i{width:7px;height:7px;border-radius:50%;background:var(--t)}
  .kh-list .due{font-size:13px;color:var(--k-mute);text-align:right;font-variant-numeric:tabular-nums}.kh-list .due.u{color:#e5484d;font-weight:600}
  .kh-list .empty{display:flex;gap:10px;align-items:center;margin:0;padding:22px 18px;font-size:15px;color:var(--k-mute)}
  .kh-list .empty .lk{margin-left:0}
  .kh-det{display:grid;align-content:start;gap:16px;padding:20px 22px;background:#fff;animation:khIn .22s cubic-bezier(.23,1,.32,1)}
  .kh-det .crumb{font-size:13px;color:var(--k-mute)}
  .kh-det h2{margin:-8px 0 0;font-size:22px;font-weight:700;letter-spacing:-.01em;color:var(--k-ink)}
  .kh-det dl{display:grid;grid-template-columns:64px minmax(0,1fr);row-gap:9px;margin:0}
  .kh-det dt{color:var(--k-mute)}
  .kh-det dd{display:flex;align-items:center;gap:10px;margin:0;font-weight:600;font-variant-numeric:tabular-nums}
  .kh-det dd.u{color:#e5484d}
  .kh-det .bar{flex:1;height:6px;border-radius:3px;background:#eef0f3;overflow:hidden}.kh-det .bar i{display:block;height:100%;background:var(--t)}
  .kh-det .sub{border:1px solid var(--k-line);border-radius:10px;overflow:hidden}
  .kh-det .sub button{display:grid;grid-template-columns:18px minmax(0,1fr) auto;gap:10px;align-items:center;width:100%;height:42px;padding:0 12px;border:0;border-top:1px solid var(--k-line);background:#fff;font:inherit;color:var(--k-ink);text-align:left;cursor:pointer;transition:background-color .12s ease}
  .kh-det .sub button:first-child{border-top:0}
  .kh-det .sub button:hover{background:#f7f8f9}
  .kh-det .sub i{display:grid;place-items:center;width:16px;height:16px;border-radius:50%;border:1.5px solid #9aa3b3;color:#fff}
  .kh-det .sub .is-done i{border-color:#13804f;background:#13804f}
  .kh-det .sub .is-now i{border-color:var(--t);box-shadow:inset 0 0 0 3px #fff;background:var(--t)}
  .kh-det .sub small{font-size:13px;color:var(--k-mute)}.kh-det .sub .is-now small{color:var(--t);font-weight:600}
  .kh-det .go{justify-self:start;display:inline-flex;align-items:center;height:38px;padding:0 16px;border:0;border-radius:9px;background:var(--k-ink);font:inherit;font-weight:600;color:#fff;cursor:pointer;transition:transform .16s cubic-bezier(.23,1,.32,1),filter .15s ease}
  .kh-det .go:hover{filter:brightness(1.25)}.kh-det .go:active{transform:scale(.97)}
  /* 자세히 창(다시): 뜻 색 머리 띠 + D-day 고리 + 기간 진행선 + 숫자 세 칸 + 넓은 여는 단추 */
  .kh-det{gap:14px;padding:0 0 20px;align-content:start}
  .kh-det>*:not(.hero){margin-inline:20px}
  .kh-det .hero{display:flex;align-items:center;justify-content:space-between;gap:14px;padding:20px;background:linear-gradient(135deg,color-mix(in srgb,var(--t) 16%,#fff),color-mix(in srgb,var(--t) 4%,#fff));border-bottom:1px solid color-mix(in srgb,var(--t) 20%,var(--k-line))}
  .kh-det .hero .tx{display:grid;gap:6px;min-width:0}
  .kh-det .chip{justify-self:start;display:inline-flex;align-items:center;gap:6px;padding:3px 10px;border-radius:999px;background:var(--t);color:#fff;font-size:13px;font-weight:700}
  .kh-det .hero h2{margin:0;font-size:22px;font-weight:700;line-height:1.3;color:var(--k-ink)}
  .kh-det .hero .who2{font-size:13px;color:var(--k-soft)}
  .kh-det .ring{flex:none;width:88px;height:88px}
  .kh-det .ring circle{fill:none;stroke-width:8;transform:rotate(-90deg);transform-origin:42px 42px}
  .kh-det .ring .bg{stroke:color-mix(in srgb,var(--t) 16%,#fff)}
  .kh-det .ring .fg{stroke:var(--t);stroke-linecap:round;transition:stroke-dasharray .8s cubic-bezier(.23,1,.32,1)}
  .kh-det .ring text{font:700 17px Pretendard,system-ui,sans-serif;fill:var(--t);font-variant-numeric:tabular-nums}
  .kh-det .tline{display:grid;gap:6px;padding-top:18px}
  .kh-det .tline .trk{position:relative;height:10px;border-radius:5px;background:repeating-linear-gradient(90deg,#eef0f3 0 10px,#e6e9ee 10px 12px)}
  .kh-det .tline .trk i{display:block;height:100%;border-radius:5px;background:linear-gradient(90deg,color-mix(in srgb,var(--t) 55%,#fff),var(--t))}
  .kh-det .tline .trk b{position:absolute;top:-22px;transform:translateX(-50%);padding:1px 7px;border-radius:6px;background:var(--k-ink);color:var(--kdn-surface);font-size:13px;font-weight:700;white-space:nowrap}
  .kh-det .tline .ends{display:flex;justify-content:space-between;font-size:13px;color:var(--k-mute);font-variant-numeric:tabular-nums}
  .kh-det .tline .ends .u{color:#e5484d;font-weight:700}
  .kh-det .stats{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));border:1px solid var(--k-line);border-radius:12px;overflow:hidden}
  .kh-det .stats div{display:grid;justify-items:center;gap:2px;padding:10px 6px;border-left:1px solid var(--k-line)}
  .kh-det .stats div:first-child{border-left:0}
  .kh-det .stats small{font-size:13px;color:var(--k-mute)}
  .kh-det .stats b{font-size:19px;font-weight:700;color:var(--k-ink);font-variant-numeric:tabular-nums}
  .kh-det .stats b.u{color:#e5484d}
  .kh-det .go{justify-self:stretch;justify-content:center;gap:8px;height:44px;border-radius:11px;background:var(--t);font-size:15px}
  .kh-det .go:hover{filter:brightness(.93)}
  /* 밝은 화면도 어두운 화면처럼: 뜻 색으로 진하게 채운 머리 띠 + 흰 글자 + 흰 고리 */
  .kh-det .hero{background:linear-gradient(135deg,color-mix(in srgb,var(--t) 88%,#0b1220),color-mix(in srgb,var(--t) 62%,#0b1220));border-bottom:0;color:#fff}
  .kh-det .hero h2{color:#fff}
  .kh-det .hero .who2{color:rgba(255,255,255,.78)}
  .kh-det .chip{background:rgba(255,255,255,.18);color:#fff;box-shadow:inset 0 0 0 1px rgba(255,255,255,.28)}
  .kh-det .ring .bg{stroke:rgba(255,255,255,.2)}
  .kh-det .ring .fg{stroke:#fff}
  .kh-det .ring text{fill:#fff}
  :root[data-kd-ui="dark"] .kh-det .hero{background:linear-gradient(135deg,color-mix(in srgb,var(--t) 22%,#14171c),#14171c)}
  :root[data-kd-ui="dark"] .kh-det .ring .bg{stroke:color-mix(in srgb,var(--t) 20%,#14171c)}
  :root[data-kd-ui="dark"] .kh-det .tline .trk{background:#232933}
  :root[data-kd-ui="dark"] .kh-det .chip{background:var(--t);color:#14171c;box-shadow:none}:root[data-kd-ui="dark"] .kh-det .ring .fg{stroke:var(--t)}:root[data-kd-ui="dark"] .kh-det .ring text{fill:var(--t)}
  @media (prefers-reduced-motion:reduce){.kh-det .ring .fg{transition:none}}
  .kh-det2{display:flex;flex-direction:column;min-width:0;background:var(--kdn-surface)}
  .kh-det2>.kdhx{flex:1;margin:0;border:0;border-radius:0;box-shadow:none;align-content:start;grid-template-rows:auto 1fr}
  .kh-det2>.kdhx>.body{align-content:start}
  .kh-steps{border:1px solid var(--k-line,#e5e8eb);border-radius:10px;overflow:hidden}
  .kh-steps button{display:grid;grid-template-columns:18px minmax(0,1fr) auto;gap:10px;align-items:center;width:100%;height:42px;padding:0 12px;border:0;border-top:1px solid var(--k-line,#e5e8eb);background:transparent;font:inherit;color:inherit;text-align:left;cursor:pointer}
  .kh-steps button:first-child{border-top:0}
  .kh-steps i{display:grid;place-items:center;width:16px;height:16px;border-radius:50%;border:1.5px solid #9aa3b3;color:#fff}
  .kh-steps .is-done i{border-color:#13804f;background:#13804f}.kh-steps .is-now i{border-color:var(--t);background:var(--t)}
  .kh-steps small{font-size:13px;opacity:.75}
  @media (max-width:1180px){.kh-det2{grid-column:1/-1;border-top:1px solid var(--k-line)}}
  :root[data-kd-ui="dark"] .kh{--k-ink:#eef1f5;--k-soft:#c3cad4;--k-mute:#97a1ae;--k-line:#2c323b;--k-bg:#181c22;--k-sel:#1f2836;background:#14171c;box-shadow:none}
  :root[data-kd-ui="dark"] .kh-list,:root[data-kd-ui="dark"] .kh-det,:root[data-kd-ui="dark"] .kh-det .sub button{background:#14171c}
  :root[data-kd-ui="dark"] .kh-list .gh{background:#1a1e24}:root[data-kd-ui="dark"] .kh-top .tab.on,:root[data-kd-ui="dark"] .kh-side .v[aria-pressed="true"],:root[data-kd-ui="dark"] .kh-side button:hover,:root[data-kd-ui="dark"] .kh-list li>button:hover,:root[data-kd-ui="dark"] .kh-det .sub button:hover{background:#232933}
  :root[data-kd-ui="dark"] .kh-list li>button,:root[data-kd-ui="dark"] .kh-list li>.r{border-bottom-color:#22272e}
  :root[data-kd-ui="dark"] .kh .pie{box-shadow:inset 0 0 0 1.5px var(--t),inset 0 0 0 3px #14171c}
  :root[data-kd-ui="dark"] .kh .t-w{--t:#86a9f5}:root[data-kd-ui="dark"] .kh .t-m{--t:#5ccfd8}:root[data-kd-ui="dark"] .kh .t-r{--t:#ff9a63}:root[data-kd-ui="dark"] .kh .t-g{--t:#5fd39a}
  :root[data-kd-ui="dark"] .kh-side .who i{background:#eef1f5;color:#14171c}:root[data-kd-ui="dark"] .kh-det .go{color:#14171c}
  :root[data-kd-ui="dark"] .kh .lk{color:#86a9f5}
  @media (max-width:1180px){.kh.has-det{grid-template-columns:200px minmax(0,1fr)}.kh-det{grid-column:1/-1;border-top:1px solid var(--k-line)}}
  @media (max-width:760px){.kh,.kh.has-det{grid-template-columns:minmax(0,1fr)}.kh-side .apps,.kh-side h5,.kh-side .who{display:none}.kh-side{display:flex;gap:4px;padding:8px;border-right:0;border-bottom:1px solid var(--k-line);overflow-x:auto}.kh-side .v{width:auto;flex:none}.kh-list{border-right:0}.kh-list li>button,.kh-list li>.r{grid-template-columns:22px 18px minmax(0,1fr) 46px;padding:0 14px}.kh-list .lab{display:none}}
  @media (prefers-reduced-motion:reduce){.kdh5 .ph,.kdh5.is-ready .ph{transition:none;animation:none;transform:none}.kdh5 .st em i{animation:none}.kdh5 .tl li::before,.kdh5 .dp i{transition:none}.kh-list,.kh-det{animation:none}}
  /* ── 자세히 머리 띠(공용, DetailHero.jsx) ── */
  .kdhx{--t:#4e5968;--k-ink:var(--kdn-ink,#191f28);--k-line:var(--kdn-line,#e5e8eb);--k-mute:var(--kdn-muted,#6b7684);display:grid;border:1px solid var(--k-line);border-radius:16px;overflow:hidden;background:var(--kdn-surface,#fff);box-shadow:0 1px 2px rgba(16,24,40,.04),0 8px 24px -14px rgba(16,24,40,.12);font-family:Pretendard,system-ui,sans-serif;margin:0 0 14px}
  .kdhx.t-w{--t:#2457c5}.kdhx.t-m{--t:#0e7c86}.kdhx.t-r{--t:#d9561a}.kdhx.t-g{--t:#13804f}.kdhx.t-p{--t:#6d4bb0}.kdhx.t-a{--t:#a15c00}.kdhx.t-k{--t:#3b4453}
  .kdhx .hero{display:flex;align-items:center;justify-content:space-between;gap:16px;padding:18px 20px;background:linear-gradient(135deg,color-mix(in srgb,var(--t) 88%,#0b1220),color-mix(in srgb,var(--t) 62%,#0b1220));color:#fff}
  .kdhx .hero .tx{display:grid;gap:6px;min-width:0}
  .kdhx .chip{justify-self:start;display:inline-flex;align-items:center;gap:6px;padding:3px 10px;border-radius:999px;background:rgba(255,255,255,.18);box-shadow:inset 0 0 0 1px rgba(255,255,255,.28);color:#fff;font-size:13px;font-weight:700}
  .kdhx .chip svg{width:14px;height:14px}
  .kdhx .hero h3{margin:0;font-size:21px;font-weight:700;line-height:1.3;color:#fff;letter-spacing:-.01em}
  .kdhx .hero .sub{font-size:14px;color:rgba(255,255,255,.8)}
  .kdhx .ring{flex:none;width:84px;height:84px}
  .kdhx .ring circle{fill:none;stroke-width:8;transform:rotate(-90deg);transform-origin:42px 42px}
  .kdhx .ring .bg{stroke:rgba(255,255,255,.2)}
  .kdhx .ring .fg{stroke:#fff;stroke-linecap:round;transition:stroke-dasharray .8s cubic-bezier(.23,1,.32,1)}
  .kdhx .ring text{font:700 17px Pretendard,system-ui,sans-serif;fill:#fff;font-variant-numeric:tabular-nums}
  .kdhx .ring text.sm{font-size:14px}
  .kdhx .ring text.u{font-size:12px;font-weight:600;fill:rgba(255,255,255,.8)}
  .kdhx .body{display:grid;gap:14px;padding:18px 20px}
  .kdhx .tline{display:grid;gap:6px;padding-top:16px}
  .kdhx .tline .trk{position:relative;height:10px;border-radius:5px;background:repeating-linear-gradient(90deg,#eef0f3 0 10px,#e6e9ee 10px 12px)}
  .kdhx .tline .trk i{display:block;height:100%;border-radius:5px;background:linear-gradient(90deg,color-mix(in srgb,var(--t) 55%,#fff),var(--t))}
  .kdhx .tline .trk b{position:absolute;top:-23px;transform:translateX(-50%);padding:1px 7px;border-radius:6px;background:var(--k-ink);color:var(--kdn-surface,#fff);font-size:13px;font-weight:700;white-space:nowrap}
  .kdhx .tline .ends{display:flex;justify-content:space-between;font-size:13px;color:var(--k-mute);font-variant-numeric:tabular-nums}
  .kdhx .tline .ends .u{color:#e5484d;font-weight:700}
  .kdhx .stats{display:grid;grid-template-columns:repeat(var(--n,3),minmax(0,1fr));border:1px solid var(--k-line);border-radius:12px;overflow:hidden}
  .kdhx .stats div{display:grid;justify-items:center;gap:2px;padding:10px 6px;border-left:1px solid var(--k-line);text-align:center}
  .kdhx .stats div:first-child{border-left:0}
  .kdhx .stats small{font-size:13px;color:var(--k-mute)}
  .kdhx .stats b{font-size:19px;font-weight:700;color:var(--k-ink);font-variant-numeric:tabular-nums}
  .kdhx .stats b.u{color:#e5484d}
  .kdhx .go{display:inline-flex;align-items:center;justify-content:center;gap:8px;height:44px;border:0;border-radius:11px;background:var(--t);font:inherit;font-size:15px;font-weight:700;color:#fff;cursor:pointer;transition:transform .16s cubic-bezier(.23,1,.32,1),filter .15s ease}
  .kdhx .tseg{--tp:#f08c2e;position:relative;display:grid;gap:8px;padding-top:4px}
  .kdhx .tseg.has-today{padding-top:34px}
  .kdhx .tseg ol{display:grid;grid-template-columns:repeat(var(--n),minmax(0,1fr));gap:3px;margin:0;padding:0;list-style:none}
  .kdhx .tseg li{position:relative;height:8px;border-radius:3px;background:var(--kdn-line,#e5e8eb)}
  .kdhx .tseg li:first-child{border-radius:999px 3px 3px 999px}.kdhx .tseg li:last-child{border-radius:3px 999px 999px 3px}
  .kdhx .tseg li.is-off{background:repeating-linear-gradient(135deg,var(--kdn-line,#e5e8eb) 0 2px,transparent 2px 5px)}
  .kdhx .tseg li.is-done{background:color-mix(in srgb,var(--t) 70%,var(--kdn-surface,#fff))}
  .kdhx .tseg li.is-today{background:var(--tp)}
  .kdhx .tseg li.is-end:not(.is-today){background:#d92d3f}
  .kdhx .tseg .pin{position:absolute;top:0;transform:translateX(-50%);padding:3px 9px;border-radius:7px;background:var(--tp);color:#fff;font-size:12.5px;font-weight:800;white-space:nowrap;font-variant-numeric:tabular-nums}
  .kdhx .tseg .pin::after{content:"";position:absolute;left:50%;bottom:-4px;margin-left:-4px;border:4px solid transparent;border-bottom:0;border-top:4px solid var(--tp)}
  .kdhx .tseg .lb{display:flex;justify-content:space-between;gap:8px}
  .kdhx .tseg .lb span{font-size:13px;font-weight:600;color:var(--kdn-muted,#6b7684);white-space:nowrap;font-variant-numeric:tabular-nums}
  .kdhx .tseg .lb .e.u{font-weight:800;color:#d92d3f}
  .kh-det2>.kdhx>.body{display:flex;flex-direction:column;gap:16px}
  .kh-det2>.kdhx>.body>.go{margin-top:6px}
  /* 고리 안 긴 글자(D-DAY 등)는 테두리에 닿지 않게: 모든 머리 띠 모양에서 */
  :root .kdhx .ring text.sm{font-size:13px!important;letter-spacing:-.02em}
  .kdhx .go:hover{filter:brightness(.93)}.kdhx .go:active{transform:scale(.97)}
  .kdhx.is-compact .hero{padding:14px 18px}.kdhx.is-compact .hero h3{font-size:18px}.kdhx.is-compact .ring{width:70px;height:70px}
  .kdhx.is-compact .body{padding:14px 18px;gap:12px}
  /* 넓은 화면: 띠 옆에 숫자 칸을 붙인 가로형(목록 위 머리용) */
  .kdhx.is-row{grid-template-columns:minmax(0,1.1fr) minmax(0,1fr)}
  .kdhx.is-row .body{align-content:center}
  @media (max-width:900px){.kdhx.is-row{grid-template-columns:minmax(0,1fr)}}
  @media (max-width:520px){.kdhx .stats{grid-template-columns:repeat(min(var(--n,3),3),minmax(0,1fr))}.kdhx .hero h3{font-size:18px}.kdhx .ring{width:68px;height:68px}}
  :root[data-kd-ui="dark"] .kdhx{background:#14171c;border-color:#2c323b;box-shadow:none;--k-ink:#eef1f5;--k-line:#2c323b;--k-mute:#97a1ae}
  :root[data-kd-ui="dark"] .kdhx.t-w{--t:#86a9f5}:root[data-kd-ui="dark"] .kdhx.t-m{--t:#5ccfd8}:root[data-kd-ui="dark"] .kdhx.t-r{--t:#ff9a63}:root[data-kd-ui="dark"] .kdhx.t-g{--t:#5fd39a}:root[data-kd-ui="dark"] .kdhx.t-p{--t:#b9a0f0}:root[data-kd-ui="dark"] .kdhx.t-a{--t:#f0b75a}:root[data-kd-ui="dark"] .kdhx.t-k{--t:#c3cad4}
  :root[data-kd-ui="dark"] .kdhx .hero{background:linear-gradient(135deg,color-mix(in srgb,var(--t) 22%,#14171c),#14171c);color:var(--k-ink)}
  :root[data-kd-ui="dark"] .kdhx .hero h3{color:#eef1f5}:root[data-kd-ui="dark"] .kdhx .hero .sub{color:#c3cad4}
  :root[data-kd-ui="dark"] .kdhx .chip{background:var(--t);color:#14171c;box-shadow:none}
  :root[data-kd-ui="dark"] .kdhx .ring .bg{stroke:color-mix(in srgb,var(--t) 20%,#14171c)}:root[data-kd-ui="dark"] .kdhx .ring .fg{stroke:var(--t)}:root[data-kd-ui="dark"] .kdhx .ring text{fill:var(--t)}
  :root[data-kd-ui="dark"] .kdhx .tline .trk{background:#232933}
  :root[data-kd-ui="dark"] .kdhx .go{color:#14171c}
  @media (prefers-reduced-motion:reduce){.kdhx .ring .fg,.kdhx .go{transition:none}}
  @media print{.kdhx{box-shadow:none;-webkit-print-color-adjust:exact;print-color-adjust:exact}.kdhx .go{display:none}}

  /* ── 머리 띠 시안(보기 설정 '머리 띠 모양'): 미래 도시 FUI · 사이버펑크 계열 ── */
  :root[data-kd-hero] .kdhx{position:relative;isolation:isolate}
  :root[data-kd-hero] .kdhx .mono,:root[data-kd-hero] .kdhx .stats small,:root[data-kd-hero] .kdhx .chip,:root[data-kd-hero] .kdhx .tline .ends,:root[data-kd-hero] .kdhx .ring text{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,"Pretendard",monospace;letter-spacing:.02em}

  /* HUD 계열(미래 도시 FUI): 격자 바탕 · 모서리 꺾쇠 · 눈금 고리 · Rajdhani 숫자. 색은 변수로 바꿔요 */
  :root[data-kd-hero="hud"] .kdhx{--hb:#06121c;--h:#4fe3ff;--hi:#eafcff;--hs:#8fd8e8;--hl:rgba(79,227,255,.07);--hr:rgba(79,227,255,.3);--hh:#ff5c7a}
  :root[data-kd-hero="hud-tone"] .kdhx{--hb:#0b1322;--h:color-mix(in srgb,var(--t) 55%,#dff3ff);--hi:#f1f6ff;--hs:color-mix(in srgb,var(--t) 35%,#c8d4e6);--hl:color-mix(in srgb,var(--t) 12%,transparent);--hr:color-mix(in srgb,var(--t) 45%,transparent);--hh:#ff7a8a}
  :root[data-kd-hero="hud-amber"] .kdhx{--hb:#140e09;--h:#ffb35c;--hi:#fff3e2;--hs:#e3b98a;--hl:rgba(255,179,92,.07);--hr:rgba(255,179,92,.32);--hh:#ff6b5c}
  :root[data-kd-hero="hud-light"] .kdhx{--hb:#f7fafd;--h:var(--t);--hi:#152033;--hs:#5b6a80;--hl:color-mix(in srgb,var(--t) 7%,transparent);--hr:color-mix(in srgb,var(--t) 35%,transparent);--hh:#d92d3f}
  /* HUD 청록 · 밝은 화면: 어두운 판 대신 지금 흰 카드에 HUD 요소만(모서리 꺾쇠 · 눈금 고리 · Rajdhani 숫자 · 잘린 모서리 단추 · 머리 띠의 옅은 격자) */
  :root:not([data-kd-ui="dark"])[data-kd-hero="hud"] .kdhx{--hb:var(--kdn-surface,#fff);--h:var(--t);--hi:var(--kdn-ink,#191f28);--hs:var(--kdn-muted,#6b7684);--hl:transparent;--hr:color-mix(in srgb,var(--t) 22%,var(--kdn-line,#e5e8eb));--hh:#d92d3f;background-image:none;border-radius:14px;box-shadow:0 1px 2px rgba(16,24,40,.04),0 10px 26px -18px color-mix(in srgb,var(--t) 45%,transparent)}
  :root:not([data-kd-ui="dark"])[data-kd-hero="hud"] .kdhx::before,:root:not([data-kd-ui="dark"])[data-kd-hero="hud"] .kdhx::after{width:14px;height:14px;border-width:2px;border-color:var(--t)}
  :root:not([data-kd-ui="dark"])[data-kd-hero="hud"] .kdhx::before{border-top-left-radius:14px}:root:not([data-kd-ui="dark"])[data-kd-hero="hud"] .kdhx::after{border-bottom-right-radius:14px}
  :root:not([data-kd-ui="dark"])[data-kd-hero="hud"] .kdhx .hero{background-color:color-mix(in srgb,var(--t) 7%,var(--hb));background-image:radial-gradient(520px 220px at 100% 0%,color-mix(in srgb,var(--t) 22%,transparent),transparent 70%),linear-gradient(120deg,color-mix(in srgb,var(--t) 10%,transparent),transparent 65%);background-size:auto;border-bottom:1px solid var(--hr)}
  :root:not([data-kd-ui="dark"])[data-kd-hero="hud"] .kdhx .hero h3,:root:not([data-kd-ui="dark"])[data-kd-hero="hud"] .kdhx .stats b{text-shadow:none}
  :root:not([data-kd-ui="dark"])[data-kd-hero="hud"] .kdhx .ring .fg{filter:none}
  :root:not([data-kd-ui="dark"])[data-kd-hero="hud"] .kdhx .ring .bg{stroke:color-mix(in srgb,var(--t) 30%,transparent)}
  :root:not([data-kd-ui="dark"])[data-kd-hero="hud"] .kdhx .ring text{fill:var(--t)}
  :root:not([data-kd-ui="dark"])[data-kd-hero="hud"] .kdhx .tline .trk{background:repeating-linear-gradient(90deg,color-mix(in srgb,var(--t) 30%,transparent) 0 2px,transparent 2px 9px)}
  :root:not([data-kd-ui="dark"])[data-kd-hero="hud"] .kdhx .tline .trk i{background:linear-gradient(90deg,color-mix(in srgb,var(--t) 35%,transparent),var(--t));box-shadow:none}
  :root:not([data-kd-ui="dark"])[data-kd-hero="hud"] .kdhx .tline .trk b{background:var(--t);color:#fff;box-shadow:none}
  :root:not([data-kd-ui="dark"])[data-kd-hero="hud"] .kdhx .stats{border-radius:10px}
  :root:not([data-kd-ui="dark"])[data-kd-hero="hud"] .kdhx .go{background:color-mix(in srgb,var(--t) 55%,var(--hb));color:var(--t)}:root:not([data-kd-ui="dark"])[data-kd-hero="hud"] .kdhx .go::before{background:color-mix(in srgb,var(--t) 8%,var(--hb))}
  :root:not([data-kd-ui="dark"])[data-kd-hero="hud"] .kdhx .go:hover{background:var(--t);color:#fff}:root:not([data-kd-ui="dark"])[data-kd-hero="hud"] .kdhx .go:hover::before{background:var(--t)}
  :root:not([data-kd-ui="dark"])[data-kd-hero="hud"] .kdb-tile{border-radius:10px;background:var(--hb)}
  :root:not([data-kd-ui="dark"])[data-kd-hero="hud"] .kdb-tile:hover{box-shadow:0 8px 20px -14px var(--t);border-color:var(--t)}
  :root:not([data-kd-ui="dark"])[data-kd-hero="hud"] .kdb-tiles.is-zone .kdb-tile{--h:#d9561a;--hr:color-mix(in srgb,#d9561a 35%,var(--kdn-line,#e5e8eb));background:color-mix(in srgb,#d9561a 5%,var(--hb))}
  :root:not([data-kd-ui="dark"])[data-kd-hero="hud"] .kdb-hlink{color:var(--t);border-color:color-mix(in srgb,var(--t) 45%,transparent)}
  :root:not([data-kd-ui="dark"])[data-kd-hero="hud"] .kdb-dock-tag{background:#d9561a;color:#fff}
  /* 홈(밝은 화면) 색 정리: 판 머리는 흰 바탕(격자·옅은 색 빼기), 색은 꼬리표·고리·숫자에만. 주황은 지금/시험 쪽 강조 하나 */
  :root:not([data-kd-ui="dark"])[data-kd-hero="hud"] .kdb-p.kdhx .hero{background-color:var(--kdn-surface,#fff);background-image:none;border-bottom:1px solid var(--kdn-line,#e5e8eb)}
  :root:not([data-kd-ui="dark"])[data-kd-hero="hud"] .kdb-p.kdhx{border-color:var(--kdn-line,#e5e8eb)}
  :root:not([data-kd-ui="dark"])[data-kd-hero="hud"] .kdb-p.kdhx.t-r .go{background:#d9561a;color:#fff}
  :root:not([data-kd-ui="dark"])[data-kd-hero="hud"] .kdb-p.kdhx.t-r .go::before{display:none}
  :root:not([data-kd-ui="dark"])[data-kd-hero="hud"] .kdb-p.kdhx.t-r .go:hover{background:#b8460f}
  :root:not([data-kd-ui="dark"])[data-kd-hero="hud"] .kdb-tiles.is-zone .kdb-tile{background:var(--kdn-surface,#fff);--hr:color-mix(in srgb,#d9561a 30%,var(--kdn-line,#e5e8eb))}
  :root:not([data-kd-ui="dark"])[data-kd-hero="hud"] .kdb-tile{border-color:var(--kdn-line,#e5e8eb)}
  /* 밝은 화면 HUD: 숫자·꼬리표도 본문과 같은 Pretendard(한글과 섞여 따로 놀지 않게). 미래 느낌 글꼴은 어두운 화면에만 */
  :root:not([data-kd-ui="dark"])[data-kd-hero="hud"] .kdhx :is(.ring text,.stats b,.stats small,.tline .ends,.chip,.tline .trk b),:root:not([data-kd-ui="dark"])[data-kd-hero="hud"] :is(.kdb-tline .dt b,.kdb-tline em,.kdb-tile .no,.kdb-rc li em,.kdb-console .pr,.kdb-console kbd){font-family:"Pretendard","Apple SD Gothic Neo","Malgun Gothic",system-ui,sans-serif;letter-spacing:normal;font-variant-numeric:tabular-nums}
  :root:not([data-kd-ui="dark"])[data-kd-hero="hud"] .kdhx .ring text{font-size:20px;font-weight:700}:root:not([data-kd-ui="dark"])[data-kd-hero="hud"] .kdhx .ring text.sm{font-size:16px}:root:not([data-kd-ui="dark"])[data-kd-hero="hud"] .kdhx .ring text.u{font-size:12px;font-weight:600;fill:var(--hs)}
  :root:not([data-kd-ui="dark"])[data-kd-hero="hud"] .kdhx:not(.is-compact) .ring{width:96px;height:96px}
  :root:not([data-kd-ui="dark"])[data-kd-hero="hud"] .kdhx .hero h3{font-size:22px;font-weight:700;letter-spacing:-.01em;line-height:1.3}
  :root:not([data-kd-ui="dark"])[data-kd-hero="hud"] .kdhx.is-compact .hero h3{font-size:19px}
  :root:not([data-kd-ui="dark"])[data-kd-hero="hud"] .kdhx .hero .sub{font-size:14px;font-weight:500;color:var(--hs)}
  /* 밝은 화면 머리 띠를 덜 밋밋하게: 뜻 색 바탕을 진하게(왼쪽 위 → 오른쪽 아래로 옅게) · 색 채운 칩 · 진한 제목 · 숫자는 뜻 색 굵게 */
  :root:not([data-kd-ui="dark"])[data-kd-hero="hud"] .kdhx:not(.kdb-p) .hero{background-color:color-mix(in srgb,var(--t) 12%,var(--hb));background-image:radial-gradient(520px 220px at 100% 0%,color-mix(in srgb,var(--t) 26%,transparent),transparent 70%),linear-gradient(120deg,color-mix(in srgb,var(--t) 14%,transparent),transparent 65%);background-size:auto;border-bottom:1px solid color-mix(in srgb,var(--t) 26%,var(--kdn-line,#e5e8eb))}
  :root:not([data-kd-ui="dark"])[data-kd-hero="hud"] .kdhx:not(.kdb-p) .chip{background:var(--t);color:#fff;box-shadow:none;font-weight:700}:root:not([data-kd-ui="dark"])[data-kd-hero="hud"] .kdhx:not(.kdb-p) .chip svg{color:#fff}
  :root:not([data-kd-ui="dark"])[data-kd-hero="hud"] .kdhx:not(.kdb-p) .hero h3{font-weight:800;color:color-mix(in srgb,var(--t) 45%,#0b1220)}
  :root:not([data-kd-ui="dark"])[data-kd-hero="hud"] .kdhx:not(.kdb-p) .hero .sub{color:color-mix(in srgb,var(--t) 35%,#475467)}
  :root:not([data-kd-ui="dark"])[data-kd-hero="hud"] .kdhx:not(.kdb-p) .ring .bg{stroke:color-mix(in srgb,var(--t) 22%,transparent)}:root:not([data-kd-ui="dark"])[data-kd-hero="hud"] .kdhx:not(.kdb-p) .ring text:not(.u){font-weight:800}
  :root:not([data-kd-ui="dark"])[data-kd-hero="hud"] .kdhx:not(.kdb-p) .stats{background:var(--kdn-surface,#fff);border-color:color-mix(in srgb,var(--t) 22%,var(--kdn-line,#e5e8eb))}
  :root:not([data-kd-ui="dark"])[data-kd-hero="hud"] .kdhx:not(.kdb-p) .stats div{border-left-color:color-mix(in srgb,var(--t) 16%,var(--kdn-line,#e5e8eb))}
  :root:not([data-kd-ui="dark"])[data-kd-hero="hud"] .kdhx:not(.kdb-p) .stats b{font-size:21px;font-weight:800;color:color-mix(in srgb,var(--t) 70%,#0b1220)}:root:not([data-kd-ui="dark"])[data-kd-hero="hud"] .kdhx:not(.kdb-p) .stats small{font-weight:600;color:#475467}
  :root:not([data-kd-ui="dark"])[data-kd-hero="hud"] .kdhx .stats b{font-size:22px;font-weight:700;line-height:1.2;color:var(--hi)}:root:not([data-kd-ui="dark"])[data-kd-hero="hud"] .kdhx .stats small{font-size:13px;font-weight:600;color:var(--hs)}:root:not([data-kd-ui="dark"])[data-kd-hero="hud"] .kdhx .stats div{padding:12px 6px}
  :root:not([data-kd-ui="dark"])[data-kd-hero="hud"] .kdhx .tline .ends{font-size:13px;font-weight:600;color:var(--hs)}
  :root:not([data-kd-ui="dark"])[data-kd-hero="hud"] .kdhx .chip{font-size:13px;font-weight:700}
  :root:not([data-kd-ui="dark"])[data-kd-hero="hud"] .kdb-tline .dt b{font-size:18px}:root:not([data-kd-ui="dark"])[data-kd-hero="hud"] .kdb-tline em{font-size:13px}:root:not([data-kd-ui="dark"])[data-kd-hero="hud"] .kdb-tile .no{font-size:13px}:root:not([data-kd-ui="dark"])[data-kd-hero="hud"] .kdb-rc li em{font-size:15px}
  /* 밝은 화면용 HUD: 청사진 · 실버 · 아이스(어두운 화면에선 HUD 청록으로) */
  :root[data-kd-hero="hud-print"] .kdhx{--hb:#f3faff;--h:#0a8fc4;--hi:#0b2a3d;--hs:#4d6e82;--hl:rgba(10,143,196,.1);--hr:rgba(10,143,196,.38);--hh:#d92d3f}
  :root[data-kd-hero="hud-silver"] .kdhx{--hb:#eef1f5;--h:#0aa5c8;--hi:#121a24;--hs:#5a6675;--hl:rgba(18,26,36,.05);--hr:rgba(18,26,36,.2);--hh:#d92d3f}
  :root[data-kd-hero="hud-ice"] .kdhx{--hb:#e9f8fc;--h:#0098b8;--hi:#06313d;--hs:#3f7380;--hl:rgba(0,152,184,.09);--hr:rgba(0,152,184,.42);--hh:#d92d3f}
  :root[data-kd-ui="dark"]:is([data-kd-hero="hud-print"],[data-kd-hero="hud-silver"],[data-kd-hero="hud-ice"]) .kdhx{--hb:#06121c;--h:#4fe3ff;--hi:#eafcff;--hs:#8fd8e8;--hl:rgba(79,227,255,.07);--hr:rgba(79,227,255,.3);--hh:#ff5c7a}
  :root:not([data-kd-ui="dark"]):root:is([data-kd-hero="hud-print"],[data-kd-hero="hud-silver"],[data-kd-hero="hud-ice"]) .kdhx .hero h3,:root:not([data-kd-ui="dark"]):root:is([data-kd-hero="hud-print"],[data-kd-hero="hud-silver"],[data-kd-hero="hud-ice"]) .kdhx .stats b{text-shadow:none}
  :root:not([data-kd-ui="dark"]):root:is([data-kd-hero="hud-print"],[data-kd-hero="hud-silver"],[data-kd-hero="hud-ice"]) .kdhx .ring .fg{filter:drop-shadow(0 0 3px color-mix(in srgb,var(--h) 45%,transparent))}
  :root:not([data-kd-ui="dark"]):root:is([data-kd-hero="hud-print"],[data-kd-hero="hud-silver"],[data-kd-hero="hud-ice"]) .kdhx{box-shadow:0 12px 30px -20px var(--hr)}
  :root:not([data-kd-ui="dark"])[data-kd-hero="hud-print"] .kdhx .hero{background:linear-gradient(90deg,rgba(10,143,196,.14),rgba(10,143,196,0) 75%)}
  :root:not([data-kd-ui="dark"])[data-kd-hero="hud-print"] .kdhx .go{background:var(--h);color:#fff}:root:not([data-kd-ui="dark"])[data-kd-hero="hud-print"] .kdhx .go::before{display:none}
  :root:not([data-kd-ui="dark"])[data-kd-hero="hud-silver"] .kdhx{background-image:linear-gradient(135deg,#f8fafc,#e2e7ed);background-size:100% 100%}
  :root:not([data-kd-ui="dark"])[data-kd-hero="hud-silver"] .kdhx::before,:root:not([data-kd-ui="dark"])[data-kd-hero="hud-silver"] .kdhx::after{border-color:#121a24}
  :root:not([data-kd-ui="dark"])[data-kd-hero="hud-silver"] .kdhx .hero{background:linear-gradient(90deg,rgba(255,255,255,.8),rgba(255,255,255,0) 80%)}
  :root:not([data-kd-ui="dark"])[data-kd-hero="hud-silver"] .kdhx .chip{color:#121a24;box-shadow:inset 0 0 0 1px #121a24}
  :root:not([data-kd-ui="dark"])[data-kd-hero="hud-silver"] .kdhx .go{background:#121a24;color:#5fe3ff}:root:not([data-kd-ui="dark"])[data-kd-hero="hud-silver"] .kdhx .go::before{display:none}
  :root:not([data-kd-ui="dark"])[data-kd-hero="hud-ice"] .kdhx{box-shadow:inset 0 0 0 3px #e9f8fc,inset 0 0 0 4px rgba(0,152,184,.25),0 12px 30px -20px var(--hr)}
  :root:not([data-kd-ui="dark"])[data-kd-hero="hud-ice"] .kdhx .hero{background:radial-gradient(120% 160% at 100% 0%,rgba(0,152,184,.16),transparent 60%)}
  :root:not([data-kd-ui="dark"])[data-kd-hero="hud-ice"] .kdhx .stats div{background:rgba(255,255,255,.55)}
  :root:not([data-kd-ui="dark"])[data-kd-hero="hud-ice"] .kdhx .go{background:linear-gradient(90deg,#00b4d8,#0098b8);color:#fff}:root:not([data-kd-ui="dark"])[data-kd-hero="hud-ice"] .kdhx .go::before{display:none}
  :root[data-kd-hero="hud-light"][data-kd-ui="dark"] .kdhx{--hb:#10151d;--h:color-mix(in srgb,var(--t) 60%,#fff);--hi:#eef2f7;--hs:#9aa7b8;--hh:#ff7a8a}
  :root:is([data-kd-hero="hud"],[data-kd-hero="hud-tone"],[data-kd-hero="hud-amber"],[data-kd-hero="hud-light"],[data-kd-hero="hud-print"],[data-kd-hero="hud-silver"],[data-kd-hero="hud-ice"]) .kdhx{background-color:var(--hb);background-image:radial-gradient(520px 220px at 100% 0%,color-mix(in srgb,var(--t,#0e7c86) 34%,transparent),transparent 70%),linear-gradient(120deg,color-mix(in srgb,var(--t,#0e7c86) 10%,transparent),transparent 60%);background-size:auto;border:1px solid var(--hr);border-radius:4px;box-shadow:0 0 0 1px var(--hl),0 0 30px -10px var(--hr)}
  :root[data-kd-hero="hud-light"] .kdhx{box-shadow:0 10px 30px -18px var(--hr)}
  :root:is([data-kd-hero="hud"],[data-kd-hero="hud-tone"],[data-kd-hero="hud-amber"],[data-kd-hero="hud-light"],[data-kd-hero="hud-print"],[data-kd-hero="hud-silver"],[data-kd-hero="hud-ice"]) .kdhx::before,:root:is([data-kd-hero="hud"],[data-kd-hero="hud-tone"],[data-kd-hero="hud-amber"],[data-kd-hero="hud-light"],[data-kd-hero="hud-print"],[data-kd-hero="hud-silver"],[data-kd-hero="hud-ice"]) .kdhx::after{content:"";position:absolute;width:18px;height:18px;border:2px solid var(--h);pointer-events:none;z-index:2}
  :root:is([data-kd-hero="hud"],[data-kd-hero="hud-tone"],[data-kd-hero="hud-amber"],[data-kd-hero="hud-light"],[data-kd-hero="hud-print"],[data-kd-hero="hud-silver"],[data-kd-hero="hud-ice"]) .kdhx::before{left:-1px;top:-1px;border-right:0;border-bottom:0}
  :root:is([data-kd-hero="hud"],[data-kd-hero="hud-tone"],[data-kd-hero="hud-amber"],[data-kd-hero="hud-light"],[data-kd-hero="hud-print"],[data-kd-hero="hud-silver"],[data-kd-hero="hud-ice"]) .kdhx::after{right:-1px;bottom:-1px;border-left:0;border-top:0}
  :root:is([data-kd-hero="hud"],[data-kd-hero="hud-tone"],[data-kd-hero="hud-amber"],[data-kd-hero="hud-light"],[data-kd-hero="hud-print"],[data-kd-hero="hud-silver"],[data-kd-hero="hud-ice"]) .kdhx .hero{background:linear-gradient(90deg,var(--hl),transparent 70%);border-bottom:1px solid var(--hr);color:var(--hi)}
  :root:is([data-kd-hero="hud"],[data-kd-hero="hud-tone"],[data-kd-hero="hud-amber"],[data-kd-hero="hud-light"],[data-kd-hero="hud-print"],[data-kd-hero="hud-silver"],[data-kd-hero="hud-ice"]) .kdhx .hero h3{color:var(--hi);text-shadow:0 0 14px var(--hr)}
  :root[data-kd-hero="hud-light"] .kdhx .hero h3{text-shadow:none}
  :root:is([data-kd-hero="hud"],[data-kd-hero="hud-tone"],[data-kd-hero="hud-amber"],[data-kd-hero="hud-light"],[data-kd-hero="hud-print"],[data-kd-hero="hud-silver"],[data-kd-hero="hud-ice"]) .kdhx .hero .sub{color:var(--hs)}
  :root:is([data-kd-hero="hud"],[data-kd-hero="hud-tone"],[data-kd-hero="hud-amber"],[data-kd-hero="hud-light"],[data-kd-hero="hud-print"],[data-kd-hero="hud-silver"],[data-kd-hero="hud-ice"]) .kdhx .chip{background:transparent;color:var(--h);box-shadow:inset 0 0 0 1px var(--h);border-radius:2px;font-family:"JetBrains Mono",ui-monospace,"Pretendard",monospace;font-size:12.5px;letter-spacing:.04em}
  :root:is([data-kd-hero="hud"],[data-kd-hero="hud-tone"],[data-kd-hero="hud-amber"],[data-kd-hero="hud-light"],[data-kd-hero="hud-print"],[data-kd-hero="hud-silver"],[data-kd-hero="hud-ice"]) .kdhx .ring .bg{stroke:var(--hr);stroke-dasharray:2 4;stroke-width:6}
  :root:is([data-kd-hero="hud"],[data-kd-hero="hud-tone"],[data-kd-hero="hud-amber"],[data-kd-hero="hud-light"],[data-kd-hero="hud-print"],[data-kd-hero="hud-silver"],[data-kd-hero="hud-ice"]) .kdhx .ring .fg{stroke:var(--h);stroke-linecap:butt;filter:drop-shadow(0 0 4px var(--h))}
  :root[data-kd-hero="hud-light"] .kdhx .ring .fg{filter:none}
  :root:is([data-kd-hero="hud"],[data-kd-hero="hud-tone"],[data-kd-hero="hud-amber"],[data-kd-hero="hud-light"],[data-kd-hero="hud-print"],[data-kd-hero="hud-silver"],[data-kd-hero="hud-ice"]) .kdhx .ring text{fill:var(--hi);font-family:"Rajdhani","Pretendard",sans-serif;font-size:21px;font-weight:700;letter-spacing:.02em}
  :root:is([data-kd-hero="hud"],[data-kd-hero="hud-tone"],[data-kd-hero="hud-amber"],[data-kd-hero="hud-light"],[data-kd-hero="hud-print"],[data-kd-hero="hud-silver"],[data-kd-hero="hud-ice"]) .kdhx .ring text.sm{font-size:17px}:root:is([data-kd-hero="hud"],[data-kd-hero="hud-tone"],[data-kd-hero="hud-amber"],[data-kd-hero="hud-light"],[data-kd-hero="hud-print"],[data-kd-hero="hud-silver"],[data-kd-hero="hud-ice"]) .kdhx .ring text.u{fill:var(--hs);font-size:12px;font-family:"Pretendard",sans-serif;font-weight:600}
  :root:is([data-kd-hero="hud"],[data-kd-hero="hud-tone"],[data-kd-hero="hud-amber"],[data-kd-hero="hud-light"],[data-kd-hero="hud-print"],[data-kd-hero="hud-silver"],[data-kd-hero="hud-ice"]) .kdhx .tline .trk{background:repeating-linear-gradient(90deg,var(--hr) 0 2px,transparent 2px 10px);border-radius:0;height:8px}
  :root:is([data-kd-hero="hud"],[data-kd-hero="hud-tone"],[data-kd-hero="hud-amber"],[data-kd-hero="hud-light"],[data-kd-hero="hud-print"],[data-kd-hero="hud-silver"],[data-kd-hero="hud-ice"]) .kdhx .tline .trk i{border-radius:0;background:linear-gradient(90deg,var(--hl),var(--h));box-shadow:0 0 10px var(--hr)}
  :root:is([data-kd-hero="hud"],[data-kd-hero="hud-tone"],[data-kd-hero="hud-amber"],[data-kd-hero="hud-light"],[data-kd-hero="hud-print"],[data-kd-hero="hud-silver"],[data-kd-hero="hud-ice"]) .kdhx .tline .trk b{background:var(--hb);color:var(--h);box-shadow:inset 0 0 0 1px var(--h);border-radius:2px}
  :root:is([data-kd-hero="hud"],[data-kd-hero="hud-tone"],[data-kd-hero="hud-amber"],[data-kd-hero="hud-light"],[data-kd-hero="hud-print"],[data-kd-hero="hud-silver"],[data-kd-hero="hud-ice"]) .kdhx .tline .ends{color:var(--hs);font-family:"Rajdhani","Pretendard",sans-serif;font-size:15px;font-weight:600}:root:is([data-kd-hero="hud"],[data-kd-hero="hud-tone"],[data-kd-hero="hud-amber"],[data-kd-hero="hud-light"],[data-kd-hero="hud-print"],[data-kd-hero="hud-silver"],[data-kd-hero="hud-ice"]) .kdhx .tline .ends .u{color:var(--hh)}
  :root:is([data-kd-hero="hud"],[data-kd-hero="hud-tone"],[data-kd-hero="hud-amber"],[data-kd-hero="hud-light"],[data-kd-hero="hud-print"],[data-kd-hero="hud-silver"],[data-kd-hero="hud-ice"]) .kdhx .stats{border-color:var(--hr);border-radius:2px}
  :root:is([data-kd-hero="hud"],[data-kd-hero="hud-tone"],[data-kd-hero="hud-amber"],[data-kd-hero="hud-light"],[data-kd-hero="hud-print"],[data-kd-hero="hud-silver"],[data-kd-hero="hud-ice"]) .kdhx .stats div{border-color:var(--hr)}
  :root:is([data-kd-hero="hud"],[data-kd-hero="hud-tone"],[data-kd-hero="hud-amber"],[data-kd-hero="hud-light"],[data-kd-hero="hud-print"],[data-kd-hero="hud-silver"],[data-kd-hero="hud-ice"]) .kdhx .stats small{color:var(--hs);font-family:"Pretendard",sans-serif}
  :root:is([data-kd-hero="hud"],[data-kd-hero="hud-tone"],[data-kd-hero="hud-amber"],[data-kd-hero="hud-light"],[data-kd-hero="hud-print"],[data-kd-hero="hud-silver"],[data-kd-hero="hud-ice"]) .kdhx .stats b{color:var(--hi);font-family:"Rajdhani","Pretendard",sans-serif;font-size:24px;line-height:1.1;text-shadow:0 0 10px var(--hr)}
  :root[data-kd-hero="hud-light"] .kdhx .stats b{text-shadow:none}
  :root:is([data-kd-hero="hud"],[data-kd-hero="hud-tone"],[data-kd-hero="hud-amber"],[data-kd-hero="hud-light"],[data-kd-hero="hud-print"],[data-kd-hero="hud-silver"],[data-kd-hero="hud-ice"]) .kdhx .stats b.u{color:var(--hh)}
  :root:is([data-kd-hero="hud"],[data-kd-hero="hud-tone"],[data-kd-hero="hud-amber"],[data-kd-hero="hud-light"],[data-kd-hero="hud-print"],[data-kd-hero="hud-silver"],[data-kd-hero="hud-ice"]) .kdhx .go{position:relative;isolation:isolate;background:var(--h);color:var(--h);border:0;border-radius:0;clip-path:polygon(12px 0,100% 0,100% calc(100% - 12px),calc(100% - 12px) 100%,0 100%,0 12px)}
  :root:is([data-kd-hero="hud"],[data-kd-hero="hud-tone"],[data-kd-hero="hud-amber"],[data-kd-hero="hud-light"],[data-kd-hero="hud-print"],[data-kd-hero="hud-silver"],[data-kd-hero="hud-ice"]) .kdhx .go::before{content:"";position:absolute;inset:1px;z-index:-1;background:color-mix(in srgb,var(--h) 9%,var(--hb));clip-path:polygon(11.5px 0,100% 0,100% calc(100% - 11.5px),calc(100% - 11.5px) 100%,0 100%,0 11.5px);transition:background-color .15s ease}
  :root:is([data-kd-hero="hud"],[data-kd-hero="hud-tone"],[data-kd-hero="hud-amber"],[data-kd-hero="hud-light"],[data-kd-hero="hud-print"],[data-kd-hero="hud-silver"],[data-kd-hero="hud-ice"]) .kdhx .go:hover{filter:none}
  :root:is([data-kd-hero="hud"],[data-kd-hero="hud-tone"],[data-kd-hero="hud-amber"],[data-kd-hero="hud-light"],[data-kd-hero="hud-print"],[data-kd-hero="hud-silver"],[data-kd-hero="hud-ice"]) .kdhx .go:hover::before{background:color-mix(in srgb,var(--h) 26%,var(--hb))}
  :root[data-kd-hero="hud-light"] .kdhx .go{background:var(--h);color:#fff}:root[data-kd-hero="hud-light"] .kdhx .go::before{display:none}
  :root[data-kd-hero="hud-tone"] .kdhx .go{color:var(--hi)}
  /* 3) 터미널: 검정 + 초록 형광 글자, 고정폭, 깜빡이는 커서, 블록 진행선 */
  :root[data-kd-hero="terminal"] .kdhx{--g:#3dff7a;background:#060a07;border:1px solid #1d4d2a;border-radius:6px;box-shadow:0 0 0 1px rgba(61,255,122,.06),0 0 28px -10px rgba(61,255,122,.4);font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,"Pretendard",monospace}
  :root[data-kd-hero="terminal"] .kdhx .hero{background:#060a07;border-bottom:1px dashed #1d4d2a;color:var(--g)}
  :root[data-kd-hero="terminal"] .kdhx .hero h3{color:var(--g);font-family:inherit;text-shadow:0 0 8px rgba(61,255,122,.5)}
  :root[data-kd-hero="terminal"] .kdhx .hero h3::before{content:"> ";color:#1fa34c}
  :root[data-kd-hero="terminal"] .kdhx .hero h3::after{content:"_";margin-left:2px;animation:kdhxBlink 1s steps(1) infinite}
  @keyframes kdhxBlink{50%{opacity:0}}
  :root[data-kd-hero="terminal"] .kdhx .hero .sub{color:#2fbf5c;font-family:inherit}
  :root[data-kd-hero="terminal"] .kdhx .chip{background:transparent;color:var(--g);box-shadow:none;border-radius:0;padding:0}
  :root[data-kd-hero="terminal"] .kdhx .chip::before{content:"[ "}:root[data-kd-hero="terminal"] .kdhx .chip::after{content:" ]"}
  :root[data-kd-hero="terminal"] .kdhx .ring .bg{stroke:rgba(61,255,122,.2);stroke-dasharray:6 3}
  :root[data-kd-hero="terminal"] .kdhx .ring .fg{stroke:var(--g);stroke-linecap:butt;stroke-dasharray:inherit}
  :root[data-kd-hero="terminal"] .kdhx .ring text{fill:var(--g)}:root[data-kd-hero="terminal"] .kdhx .ring text.u{fill:#2fbf5c}
  :root[data-kd-hero="terminal"] .kdhx .tline .trk{height:14px;border-radius:0;background:repeating-linear-gradient(90deg,rgba(61,255,122,.12) 0 9px,transparent 9px 12px)}
  :root[data-kd-hero="terminal"] .kdhx .tline .trk i{border-radius:0;background:repeating-linear-gradient(90deg,var(--g) 0 9px,transparent 9px 12px)}
  :root[data-kd-hero="terminal"] .kdhx .tline .trk b{background:var(--g);color:#060a07;border-radius:0}
  :root[data-kd-hero="terminal"] .kdhx .tline .ends{color:#2fbf5c}:root[data-kd-hero="terminal"] .kdhx .tline .ends .u{color:#ffd166}
  :root[data-kd-hero="terminal"] .kdhx .stats{border:1px dashed #1d4d2a;border-radius:0}
  :root[data-kd-hero="terminal"] .kdhx .stats div{border-left:1px dashed #1d4d2a}
  :root[data-kd-hero="terminal"] .kdhx .stats small{color:#2fbf5c}
  :root[data-kd-hero="terminal"] .kdhx .stats b{color:var(--g);font-family:inherit}:root[data-kd-hero="terminal"] .kdhx .stats b.u{color:#ffd166}
  :root[data-kd-hero="terminal"] .kdhx .go{background:transparent;color:var(--g);border:1px solid var(--g);border-radius:0;font-family:inherit}
  :root[data-kd-hero="terminal"] .kdhx .go:hover{background:var(--g);color:#060a07;filter:none}

  @media (prefers-reduced-motion:reduce){:root[data-kd-hero="terminal"] .kdhx .hero h3::after{animation:none}}
  @media print{:root[data-kd-hero] .kdhx{clip-path:none;outline:0}}
  /* ── 선생님 홈 아래(다시): HUD 판 세 개(일정 시간선 · 시험·마감 · 학생 찾기) + 바로가기 독 ── */
  .kdb-row.is-hud{display:grid;grid-template-columns:minmax(0,1.15fr) minmax(0,1fr) minmax(0,1fr);gap:16px;align-items:stretch}
  .kdb .kdb-p,.kdn-app .kdb-p{margin:0}
  .kdb-p.kdhx{grid-template-rows:auto 1fr}
  .kdb-p .body{align-content:start}
  .kdb-hlink{display:inline-flex;align-items:center;gap:4px;flex:none;height:30px;padding:0 10px;border:1px solid currentColor;border-radius:4px;background:transparent;font:inherit;font-size:13px;font-weight:700;color:inherit;opacity:.85;cursor:pointer;transition:opacity .15s ease,background-color .15s ease}
  .kdb-hlink:hover{opacity:1;background:rgba(255,255,255,.1)}
  .kdb-hlink.is-body{justify-self:start;color:var(--h,var(--t));border-color:var(--hr,var(--k-line))}
  .kdb-tline{position:relative;display:grid;gap:2px;margin:0;padding:0 0 0 4px;list-style:none}
  .kdb-tline::before{content:"";position:absolute;left:10px;top:14px;bottom:14px;width:2px;background:var(--hr,var(--k-line))}
  .kdb-tline li{position:relative;display:grid;grid-template-columns:16px 58px minmax(0,1fr) auto;gap:10px;align-items:center;min-height:44px}
  .kdb-tline .node{position:relative;z-index:1;width:12px;height:12px;margin-left:1px;border-radius:50%;background:var(--hb,var(--kdn-surface,#fff));box-shadow:inset 0 0 0 2px var(--hr,var(--k-line))}
  .kdb-tline li.is-hot .node{box-shadow:inset 0 0 0 2px var(--h,var(--t)),0 0 10px var(--h,transparent);background:var(--h,var(--t))}
  .kdb-tline li.is-exam .node{background:#ff8a4c;box-shadow:0 0 10px rgba(255,138,76,.8)}
  .kdb-tline .dt{display:grid;line-height:1.05}
  .kdb-tline .dt b{font-family:"Rajdhani","Pretendard",sans-serif;font-size:21px;font-weight:700;color:var(--hi,var(--k-ink));font-variant-numeric:tabular-nums}
  .kdb-tline .dt small{font-size:13px;color:var(--hs,var(--k-mute))}
  .kdb-tline .lb{font-size:15px;font-weight:600;color:var(--hi,var(--k-ink));white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .kdb-tline em{font-style:normal;padding:2px 8px;border-radius:3px;box-shadow:inset 0 0 0 1px var(--hr,var(--k-line));font-family:"Rajdhani","Pretendard",sans-serif;font-size:15px;font-weight:700;color:var(--hs,var(--k-mute));white-space:nowrap}
  .kdb-tline li.is-hot em{color:var(--hh,#d92d3f);box-shadow:inset 0 0 0 1px var(--hh,#d92d3f)}
  .kdb-p .none{margin:0;font-size:15px;color:var(--hs,var(--k-mute))}
  .kdb-rc{display:grid;gap:6px;margin:0;padding:0;list-style:none}
  .kdb-rc li{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:8px 12px;border:1px solid var(--hr,var(--k-line));border-radius:4px}
  .kdb-rc li span{display:grid;font-size:14px;font-weight:600;color:var(--hi,var(--k-ink))}.kdb-rc li small{font-size:13px;font-weight:400;color:var(--hs,var(--k-mute))}
  .kdb-rc li em{font-style:normal;font-family:"Rajdhani","Pretendard",sans-serif;font-size:17px;font-weight:700;color:var(--hs,var(--k-mute))}.kdb-rc li.hot em{color:var(--hh,#d92d3f)}
  .kdb-console{display:flex;align-items:center;gap:10px;width:100%;height:48px;padding:0 14px;border:1px solid var(--hr,var(--k-line));border-radius:4px;background:color-mix(in srgb,var(--h,var(--t)) 6%,transparent);font:inherit;text-align:left;cursor:text;transition:border-color .15s ease,box-shadow .15s ease}
  .kdb-console:hover{border-color:var(--h,var(--t));box-shadow:0 0 0 3px color-mix(in srgb,var(--h,var(--t)) 15%,transparent)}
  .kdb-console .pr{font-family:"JetBrains Mono",ui-monospace,monospace;font-size:18px;font-weight:700;color:var(--h,var(--t))}
  .kdb-console .ph{flex:1;font-size:15px;color:var(--hs,var(--k-mute))}
  .kdb-console .ph::after{content:"";display:inline-block;width:8px;height:16px;margin-left:4px;vertical-align:-3px;background:var(--h,var(--t));animation:kdhxBlink 1s steps(1) infinite}
  .kdb-console kbd{padding:2px 7px;border-radius:3px;box-shadow:inset 0 0 0 1px var(--hr,var(--k-line));font-family:"JetBrains Mono",ui-monospace,monospace;font-size:12.5px;color:var(--hs,var(--k-mute))}
  .kdb-qlinks{display:flex;flex-wrap:wrap;gap:6px}
  .kdb-qlinks button{display:inline-flex;align-items:center;gap:6px;height:34px;padding:0 12px;border:1px solid var(--hr,var(--k-line));border-radius:4px;background:transparent;font:inherit;font-size:14px;font-weight:600;color:var(--hi,var(--k-ink));cursor:pointer;transition:border-color .15s ease,color .15s ease}
  .kdb-qlinks button:hover{border-color:var(--h,var(--t));color:var(--h,var(--t))}
  /* 바로가기 독: 같은 크기 칸 한 줄(많으면 두 줄 같은 수) · 번호 · 아이콘 · 이름 · 한 줄 설명 */
  .kdb-dock{margin-top:16px!important}
  .kdb-dock-tag{flex:none;padding:3px 10px;border-radius:3px;background:#ff8a4c;color:#1a0c04;font-size:13px;font-weight:700}
  .kdb-tiles{display:grid;grid-template-columns:repeat(var(--n,4),minmax(0,1fr));gap:10px}
  .kdb-tile{position:relative;display:grid;align-content:start;gap:6px;min-height:118px;padding:14px 16px;border:1px solid var(--hr,var(--k-line));border-radius:4px;background:color-mix(in srgb,var(--h,var(--t)) 4%,transparent);font:inherit;text-align:left;color:var(--hi,var(--k-ink));cursor:pointer;transition:border-color .15s ease,box-shadow .2s ease,transform .18s cubic-bezier(.23,1,.32,1)}
  .kdb-tile:hover{border-color:var(--h,var(--t));box-shadow:0 0 0 1px var(--h,var(--t)),0 0 18px -4px var(--h,transparent);transform:translateY(-2px)}
  .kdb-tile:active{transform:translateY(0) scale(.98)}
  .kdb-tile .no{font-family:"Rajdhani","Pretendard",sans-serif;font-size:14px;font-weight:700;color:var(--h,var(--t));letter-spacing:.06em}
  .kdb-tile .ic{position:absolute;right:14px;top:12px;color:var(--hs,var(--k-mute))}
  .kdb-tile .ic svg{width:20px;height:20px}
  .kdb-tile b{font-size:16px;font-weight:700;color:var(--hi,var(--k-ink))}
  .kdb-tile small{font-size:13px;line-height:1.45;color:var(--hs,var(--k-mute))}
  .kdb-tile .ar{position:absolute;right:14px;bottom:12px;color:var(--h,var(--t));opacity:.6;transition:opacity .15s ease,transform .18s ease}
  .kdb-tile:hover .ar{opacity:1;transform:translateX(3px)}
  .kdb-tiles.is-zone{margin-bottom:10px}
  .kdb-tiles.is-zone .kdb-tile{--h:#ff8a4c;--hr:rgba(255,138,76,.45);min-height:92px;background:rgba(255,138,76,.08)}
  .kdb .kdb-credit{margin-top:4px}
  @media (max-width:1180px){.kdb-row.is-hud{grid-template-columns:minmax(0,1fr) minmax(0,1fr)}.kdb-row.is-hud>.kdb-tl{grid-column:1/-1}}
  @media (max-width:900px){.kdb-tiles{grid-template-columns:repeat(2,minmax(0,1fr))!important}}
  @media (max-width:640px){.kdb-row.is-hud{grid-template-columns:minmax(0,1fr)}}
  @media (prefers-reduced-motion:reduce){.kdb-tile,.kdb-tile .ar{transition:none}.kdb-console .ph::after{animation:none}}
  /* 글꼴: 둥근 글꼴(나눔스퀘어라운드)을 화면 전체에(고정폭 · 아이콘 · 인쇄는 그대로) */
  @media screen{:root[data-kd-face="round"] :is(.kdn-app,.kdn-app :not(svg):not(svg *):not(code):not(kbd):not(pre):not(.mono):not(.kap-in.mono)){font-family:"NanumSquareRound","Pretendard","Apple SD Gothic Neo","Malgun Gothic",system-ui,sans-serif!important}}
  /* 선생님 홈 '다가오는 일정'(다시): 달 머리 · 큰 날짜 칸 · 이어진 선 · 다음 일정 강조 */
  .kdb-tl2{position:relative;display:grid;gap:8px;margin:0;padding:0 0 0 22px;list-style:none}
  .kdb-tl2::before{content:"";position:absolute;left:7px;top:6px;bottom:6px;width:2px;border-radius:1px;background:linear-gradient(180deg,var(--t,#2457c5),color-mix(in srgb,var(--t,#2457c5) 15%,transparent))}
  .kdb-tl2 li{position:relative;display:grid;gap:6px}
  .kdb-tl2 .mo{margin:2px 0 -2px -22px;padding-left:22px;font-size:13px;font-weight:700;color:var(--t,#2457c5);letter-spacing:.02em}
  .kdb-tl2 .node{position:absolute;left:-20px;top:22px;width:12px;height:12px;border-radius:50%;background:var(--kdn-surface,#fff);box-shadow:inset 0 0 0 2px color-mix(in srgb,var(--t,#2457c5) 45%,transparent)}
  .kdb-tl2 li:has(.mo) .node{top:44px}
  .kdb-tl2 .card{display:grid;grid-template-columns:48px minmax(0,1fr) auto;gap:12px;align-items:center;padding:8px 12px 8px 8px;border:1px solid var(--kdn-line,#e5e8eb);border-radius:12px;background:var(--kdn-surface,#fff);transition:border-color .15s ease,transform .18s cubic-bezier(.23,1,.32,1),box-shadow .2s ease}
  .kdb-tl2 .card:hover{border-color:color-mix(in srgb,var(--t,#2457c5) 40%,transparent);transform:translateX(2px)}
  .kdb-tl2 .day{display:grid;justify-items:center;padding:4px 0;border-radius:10px;background:color-mix(in srgb,var(--t,#2457c5) 8%,var(--kdn-surface,#fff));line-height:1.1}
  .kdb-tl2 .day b{font-size:20px;font-weight:800;color:var(--kdn-ink,#191f28);font-variant-numeric:tabular-nums}
  .kdb-tl2 .day small{font-size:12.5px;font-weight:700;color:var(--t,#2457c5)}
  .kdb-tl2 .tx{display:grid;gap:2px;min-width:0}
  .kdb-tl2 .tx b{font-size:15px;font-weight:700;color:var(--kdn-ink,#191f28);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .kdb-tl2 .tx small{font-size:13px;color:var(--kdn-muted,#6b7684);font-variant-numeric:tabular-nums}
  .kdb-tl2 em{font-style:normal;padding:3px 9px;border-radius:999px;background:var(--kdn-surface-2,#f2f4f6);font-size:13px;font-weight:700;color:var(--kdn-ink-soft,#4e5968);white-space:nowrap;font-variant-numeric:tabular-nums}
  .kdb-tl2 em.hot{background:#fdecea;color:#b42318}
  .kdb-tl2 .is-exam .day{background:#fdeee5}.kdb-tl2 .is-exam .day small{color:#d9561a}
  .kdb-tl2 .is-exam .node{box-shadow:inset 0 0 0 2px #d9561a}
  .kdb-tl2 .is-next .node{background:var(--t,#2457c5);box-shadow:0 0 0 4px color-mix(in srgb,var(--t,#2457c5) 18%,transparent)}
  .kdb-tl2 .is-next.is-exam .node{background:#d9561a;box-shadow:0 0 0 4px rgba(217,86,26,.18)}
  .kdb-tl2 .is-next .card{border-color:color-mix(in srgb,var(--t,#2457c5) 35%,transparent);box-shadow:0 6px 18px -12px var(--t,#2457c5)}
  .kdb-tl2 .is-next.is-exam .card{border-color:rgba(217,86,26,.4);box-shadow:0 6px 18px -12px #d9561a}
  .kdb-tl2 .is-now .node{animation:kdbPulse 1.8s ease-in-out infinite}
  @keyframes kdbPulse{50%{box-shadow:0 0 0 7px color-mix(in srgb,var(--t,#2457c5) 8%,transparent)}}
  :root[data-kd-ui="dark"] .kdb-tl2 .is-exam .day{background:#3a2216}
  :root[data-kd-ui="dark"] .kdb-tl2 em.hot{background:rgba(255,120,100,.16);color:#ffb4a6}
  @media (prefers-reduced-motion:reduce){.kdb-tl2 .is-now .node{animation:none}.kdb-tl2 .card{transition:none}}
  /* 맨 위 묶음(머리 + 탭 한 판): 이 화면의 진한 판 · 따뜻한 빛 · 주황 강조를 그대로 키워요 */
  .kdn-app .krw-head.is-top{padding:22px 22px 8px;gap:20px}
  .kdn-app .krw-head.is-top .krw-tabs{flex:1 1 100%}.krw-head.is-top .krw-tabs button{flex:1}
  .kdn-app .krw-tabs button{background:rgba(255,255,255,.07)!important;box-shadow:inset 0 0 0 1px rgba(255,255,255,.13)!important;color:#ece9e2!important}.kdn-app .krw-tabs button small{color:#c3bfb7!important}
  .kdn-app .krw-tabs button:not([aria-selected="true"]):hover{background:rgba(255,255,255,.13)!important;box-shadow:inset 0 0 0 1px rgba(255,255,255,.3)!important}
  .kdn-app .krw-tabs button[aria-selected="true"]{background:#fff!important;box-shadow:0 4px 14px rgba(0,0,0,.28)!important;color:#17181d!important}.kdn-app .krw-tabs button[aria-selected="true"] b{color:#c2410c!important}.kdn-app .krw-tabs button[aria-selected="true"] small{color:#5b606b!important}
  .kdn-app .krw-dl{position:relative;z-index:1;flex:1 1 100%;display:grid;grid-template-columns:minmax(0,1fr) auto;grid-template-areas:"tt cd" "days days";gap:20px 32px;align-items:center}
  .kdn-app .krw-dl .tt{grid-area:tt;display:grid;gap:4px}
  .kdn-app .krw-dl .sc{justify-self:start;padding:3px 10px;border-radius:999px;background:rgba(255,255,255,.1);font-size:13px;font-weight:700;color:#ffd3b8}
  .kdn-app .krw-dl h2{margin:6px 0 0;font-size:28px;font-weight:800;letter-spacing:-.02em;line-height:1.15;color:#fff}
  .kdn-app .krw-dl .tt p{margin:0;font-size:14px;color:#cfccc5}
  .kdn-app .krw-dl .cd{grid-area:cd;display:flex;align-items:baseline;gap:12px;text-align:right}
  .kdn-app .krw-dl .cd b{order:2;font-size:44px;font-weight:800;line-height:1;letter-spacing:-.02em;color:#ff8a4c;font-variant-numeric:tabular-nums}
  .kdn-app .krw-dl .cd.is-hot b{color:#ff6b5c}
  .kdn-app .krw-dl .cd span{order:1;font-size:14px;font-weight:600;color:#a9a49a}
  .kdn-app .krw-dl .days{grid-area:days;display:grid;grid-auto-flow:column;grid-auto-columns:minmax(0,1fr);gap:6px;margin:0;padding:0;list-style:none}
  .kdn-app .krw-dl .days li{position:relative;display:grid;justify-items:center;gap:1px;padding:8px 0 9px;border-radius:12px;background:rgba(255,255,255,.06);box-shadow:inset 0 0 0 1px rgba(255,255,255,.08)}
  .kdn-app .krw-dl .days small{font-size:12.5px;font-weight:600;color:#a9a49a}
  .kdn-app .krw-dl .days b{font-size:19px;font-weight:800;color:#fff;font-variant-numeric:tabular-nums}
  .kdn-app .krw-dl .days em{position:absolute;top:-9px;padding:0 7px;border-radius:999px;font-style:normal;font-size:12px;font-weight:700;line-height:18px;background:#3a3d46;color:#e8e4dc}
  .kdn-app .krw-dl .days .is-done{background:rgba(255,138,76,.16);box-shadow:inset 0 0 0 1px rgba(255,138,76,.25)}
  .kdn-app .krw-dl .days .is-done b{color:#ffc3a1}
  .kdn-app .krw-dl .days .is-today{background:#ff8a4c;box-shadow:0 8px 20px -8px rgba(255,138,76,.8)}
  .kdn-app .krw-dl .days .is-today small,.kdn-app .krw-dl .days .is-today b{color:#1d1f26}
  .kdn-app .krw-dl .days .is-today em{background:#fff;color:#c2410c}
  .kdn-app .krw-dl .days .is-end{box-shadow:inset 0 0 0 2px #ff8a4c}
  .kdn-app .krw-dl .days .is-end em{background:#ff8a4c;color:#1d1f26}
  .kdn-app .krw-dl .days .is-off b,.kdn-app .krw-dl .days .is-off small{opacity:.55}
  @media (max-width:640px){.kdn-app .krw-dl{grid-template-columns:minmax(0,1fr);grid-template-areas:"tt" "cd" "days"}.kdn-app .krw-dl .cd{justify-items:start;text-align:left}.kdn-app .krw-dl .cd b{font-size:40px}.kdn-app .krw-dl .days{overflow-x:auto;grid-auto-columns:44px}}
  .kdn-app .krw-head.is-top{background:#1d1f26;color:#fff}
  .kdn-app .krw-head.is-top::before{opacity:1}
  /* 예상 결과 가정(다시): 두 칸 토글 · 채워지는 막대 · 켜고 끄는 스위치 */
  .kdn-fc2 .fc-item{gap:8px!important}
  .kdn-fc2 .fc-item .m{justify-content:space-between}
  .kdn-fc2 .fc-seg{display:inline-flex;padding:3px;border-radius:10px;background:var(--kdn-surface-2)}
  .kdn-fc2 .fc-seg button{height:30px;padding:0 12px;border:0;border-radius:8px;background:transparent;font:inherit;font-size:13px;font-weight:700;color:var(--kdn-ink-soft);cursor:pointer;transition:background-color .15s ease,color .15s ease}
  .kdn-fc2 .fc-seg button[aria-pressed="true"]{background:var(--kdn-surface);color:var(--kdn-ink);box-shadow:0 1px 3px rgba(16,24,40,.14)}
  .kdn-fc2 .fc-item .r{display:grid!important;grid-template-columns:minmax(0,1fr) 56px;align-items:center;gap:10px}
  .kdn-fc2 .fc-item .r b{text-align:right;font-size:15px;font-weight:800;color:var(--kdn-ink-soft);font-variant-numeric:tabular-nums}
  .kdn-fc2 .fc-item .r b.up{color:#13804f}.kdn-fc2 .fc-item .r b.dn{color:#b42318}
  .kdn-fc2 .fc-item input[type=range]{-webkit-appearance:none;appearance:none;width:100%;height:24px;background:transparent;cursor:pointer}
  .kdn-fc2 .fc-item input[type=range]::-webkit-slider-runnable-track{height:6px;border-radius:3px;background:linear-gradient(90deg,transparent calc(50% - 1px),var(--kdn-control-line,#cfd5df) calc(50% - 1px) calc(50% + 1px),transparent calc(50% + 1px)),var(--kdn-surface-2);box-shadow:inset 0 0 0 1px var(--kdn-line)}
  .kdn-fc2 .fc-item input[type=range]::-webkit-slider-thumb{-webkit-appearance:none;width:20px;height:20px;margin-top:-7px;border-radius:50%;background:var(--kdn-surface);border:2px solid var(--kd-r,#d9561a);box-shadow:0 1px 3px rgba(16,24,40,.2)}
  .kdn-fc2 .fc-item input[type=range]::-moz-range-track{height:6px;border-radius:3px;background:var(--kdn-surface-2);box-shadow:inset 0 0 0 1px var(--kdn-line)}
  .kdn-fc2 .fc-item input[type=range]::-moz-range-thumb{width:16px;height:16px;border-radius:50%;background:var(--kdn-surface);border:2px solid var(--kd-r,#d9561a)}
  .kdn-fc2 .fc-item input[type=range]:focus-visible{outline:2px solid var(--kd-r,#d9561a);outline-offset:2px;border-radius:6px}
  .kdn-fc2 .fc-sw{display:inline-flex;align-items:center;gap:8px;height:32px;padding:0 4px;border:0;background:none;font:inherit;font-size:13px;font-weight:700;color:var(--kdn-ink-soft);cursor:pointer}
  .kdn-fc2 .fc-sw i{position:relative;width:34px;height:20px;border-radius:999px;background:var(--kdn-control-line,#cfd5df);transition:background-color .15s ease}
  .kdn-fc2 .fc-sw i::after{content:"";position:absolute;left:2px;top:2px;width:16px;height:16px;border-radius:50%;background:#fff;box-shadow:0 1px 2px rgba(0,0,0,.2);transition:transform .16s cubic-bezier(.23,1,.32,1)}
  .kdn-fc2 .fc-sw[aria-checked="true"] i{background:var(--kd-r,#d9561a)}.kdn-fc2 .fc-sw[aria-checked="true"] i::after{transform:translateX(14px)}
  .kdn-fc2 .fc-as>footer{justify-content:space-between}
  @media (prefers-reduced-motion:reduce){.kdn-fc2 .fc-sw i,.kdn-fc2 .fc-sw i::after{transition:none}}
  /* 결과 카드 머리: 결과·등급 = 주황 띠 */
  .kdn-app .kdg-card>header{margin:-14px -16px 6px;padding:11px 16px;border-bottom:1px solid var(--kdn-line);border-radius:14px 14px 0 0;background:var(--kd-r-s,#fdeee5)}
  .kdn-app .kdg-card>header h3{color:#8f3a0c}
  :root[data-kd-ui="dark"] .kdn-app .kdg-card>header h3{color:#ffc3a1}
  .kdn-app .kdg-sum .kdg-tile:first-child{background:var(--kd-r-s,#fdeee5)}
  /* ── 등급 사다리 v2 · 등급별 보기 단추 ── */
  .kdg-ladder2{--g0:#c2410c;--g1:#ea7a1a;--g2:#f5a623;--g3:#f7cf5a;--g4:#f3e6b0;display:grid;padding:4px 0 0}
  .kdg-ladder2.is-9,.kdg-gtabs .is-9{--g0:#9a3412;--g1:#c2410c;--g2:#e0611a;--g3:#ea7a1a;--g4:#f2921f;--g5:#f5a623;--g6:#f7bd3e;--g7:#f7cf5a;--g8:#f3e6b0}
  .kdg-ladder2 .row{display:grid;grid-template-columns:44px minmax(0,1fr) 84px 104px;gap:12px;align-items:center;padding:7px 0;border-bottom:1px solid var(--kdn-line)}
  .kdg-ladder2 .row:last-of-type{border-bottom:0}
  .kdg-ladder2 .gd{display:grid;place-items:center;width:40px;height:40px;border-radius:11px;background:var(--c);color:#fff;font-size:17px;font-weight:800;line-height:1}
  .kdg-ladder2 .gd small{font-size:10px;font-weight:700;opacity:.9}
  .kdg-ladder2 .c1 .gd,.kdg-ladder2 .c2 .gd,.kdg-ladder2 .c3 .gd,.kdg-ladder2 .c4 .gd{color:#5a2406}
  .kdg-ladder2 .track{position:relative;height:26px;border-radius:7px;background:var(--kdn-surface-2)}
  .kdg-ladder2 .track i{position:absolute;left:0;top:0;bottom:0;border-radius:7px;background:var(--c)}
  .kdg-ladder2 .track u{position:absolute;top:-4px;bottom:-4px;width:2px;margin-left:-1px;border-radius:1px;background:var(--kdn-ink);opacity:.55}
  .kdg-ladder2 .track b{position:absolute;top:50%;transform:translateY(-50%);font-size:13.5px;font-weight:800;color:var(--kdn-ink);white-space:nowrap;font-variant-numeric:tabular-nums}
  .kdg-ladder2 .track b.in{color:#fff}.kdg-ladder2 .c1 .track b.in,.kdg-ladder2 .c2 .track b.in,.kdg-ladder2 .c3 .track b.in,.kdg-ladder2 .c4 .track b.in{color:#5a2406}
  .kdg-ladder2 .track b em{font-style:normal;font-weight:700;opacity:.85}
  .kdg-ladder2 .cut{text-align:right;font-variant-numeric:tabular-nums}.kdg-ladder2 .cut b{display:block;font-size:19px;font-weight:800;line-height:1.1;color:var(--kdn-ink)}.kdg-ladder2 .cut small{font-size:13px;color:var(--kdn-muted)}
  .kdg-ladder2 .c0{--c:var(--g0)}.kdg-ladder2 .c1{--c:var(--g1)}.kdg-ladder2 .c2{--c:var(--g2)}.kdg-ladder2 .c3{--c:var(--g3)}.kdg-ladder2 .c4{--c:var(--g4)}.kdg-ladder2 .c5{--c:var(--g5)}.kdg-ladder2 .c6{--c:var(--g6)}.kdg-ladder2 .c7{--c:var(--g7)}.kdg-ladder2 .c8{--c:var(--g8)}
  .kdg-ladder2 .tg{display:inline-flex;align-items:center;justify-content:flex-end;gap:5px;font-size:14px;font-weight:700;color:var(--kdn-ink-soft);font-variant-numeric:tabular-nums;white-space:nowrap}
  .kdg-ladder2 .tg em{font-style:normal;font-size:12.5px;font-weight:800;padding:1px 6px;border-radius:6px}
  .kdg-ladder2 .tg em.over{background:#fdecea;color:#b42318}.kdg-ladder2 .tg em.under{background:#eaf0fc;color:#1f4e8c}
  .kdg-ladder2 .hd{display:grid;grid-template-columns:44px minmax(0,1fr) 84px 104px;gap:12px;padding:0 0 6px;border-bottom:1px solid var(--kdn-line);font-size:13px;font-weight:700;color:var(--kdn-muted)}
  .kdg-ladder2 .hd span:nth-child(n+3){text-align:right}
  .kdg-ladder2 .foot{margin:8px 0 0;font-size:13px;color:var(--kdn-muted)}
  .kdg-ladder2 .foot u{display:inline-block;width:2px;height:12px;margin-right:6px;vertical-align:-2px;background:var(--kdn-ink);opacity:.55}
  :root[data-kd-ui="dark"] .kdg-ladder2 .track b{color:var(--kdn-ink)}
  /* 등급컷 표(다시): 칸마다 구분선 · 머리줄 주황 · 등급컷 열은 남색으로 따로 강조 · 모두 가운데 정렬 */
  .kdg-ladder2{padding:0;border:1px solid var(--kdn-line);border-radius:12px;overflow:hidden}
  .kdg-ladder2 .hd,.kdg-ladder2 .row{grid-template-columns:60px minmax(0,1fr) 96px 120px;gap:0;padding:0}
  .kdg-ladder2 .hd{height:40px;background:var(--kd-r-s,#fdeee5);border-bottom:1px solid color-mix(in srgb,#d9561a 25%,var(--kdn-line))}
  .kdg-ladder2 .hd>span{display:grid;place-items:center;text-align:center!important;font-size:14px;font-weight:700;color:#8f3a0c;border-left:1px solid color-mix(in srgb,#d9561a 20%,var(--kdn-line))}
  .kdg-ladder2 .hd>span:first-child{border-left:0}
  .kdg-ladder2 .hd>span:last-child{background:var(--kdn-ink);color:var(--kdn-surface);border-left-color:var(--kdn-ink)}
  .kdg-ladder2 .row>*{align-self:stretch;display:flex;align-items:center;justify-content:center;padding:8px 12px;border-left:1px solid var(--kdn-line)}
  .kdg-ladder2 .row>*:first-child{border-left:0}
  .kdg-ladder2 .row>.gc{padding:7px 0}
  .kdg-ladder2 .row .gd{width:36px;height:36px;border-radius:10px;font-size:16px;font-weight:700}
  .kdg-ladder2 .row>.tc{padding:0 14px}.kdg-ladder2 .row>.tc>.track{flex:1}
  .kdg-ladder2 .row>.tc .track b{font-size:14px;font-weight:700}
  .kdg-ladder2 .row>.tg{justify-content:center;font-size:15px;font-weight:600;color:var(--kdn-ink)}
  .kdg-ladder2 .row>.cut{justify-content:center;text-align:center;box-shadow:inset 2px 0 0 var(--kdn-ink)}
  .kdg-ladder2 .row>.cut b{font-size:20px;font-weight:700;color:var(--kdn-ink);letter-spacing:0}
  :root[data-kd-ui="dark"] .kdg-ladder2 .hd{background:#3a2216}:root[data-kd-ui="dark"] .kdg-ladder2 .hd>span{color:#ffc3a1}
  .kdn-app .kdn-rs-looks+.kdn-rs-print{margin-left:0}
  .kdg-gtabs{--g0:#c2410c;--g1:#ea7a1a;--g2:#f5a623;--g3:#f7cf5a;--g4:#f3e6b0;display:flex;flex-wrap:wrap;gap:6px;margin:0 0 8px}
  .kdg-gtabs button{display:inline-flex;align-items:center;gap:7px;height:36px;padding:0 12px;border-radius:10px;border:1px solid var(--kdn-line);background:var(--kdn-surface);color:var(--kdn-ink);font:inherit;font-size:14px;font-weight:700;cursor:pointer;transition:transform .16s cubic-bezier(.23,1,.32,1),background-color .15s ease}
  .kdg-gtabs button:hover{background:var(--kdn-surface-2)}.kdg-gtabs button:active{transform:scale(.97)}
  .kdg-gtabs button[aria-pressed="true"]{border-color:var(--kdn-ink);box-shadow:inset 0 0 0 1px var(--kdn-ink)}
  .kdg-gtabs button i{width:10px;height:10px;border-radius:3px;background:var(--c)}
  .kdg-gtabs button em{font-style:normal;font-weight:600;color:var(--kdn-muted);font-variant-numeric:tabular-nums}
  .kdg-gtabs .c0{--c:var(--g0)}.kdg-gtabs .c1{--c:var(--g1)}.kdg-gtabs .c2{--c:var(--g2)}.kdg-gtabs .c3{--c:var(--g3)}.kdg-gtabs .c4{--c:var(--g4)}.kdg-gtabs .c5{--c:var(--g5)}.kdg-gtabs .c6{--c:var(--g6)}.kdg-gtabs .c7{--c:var(--g7)}.kdg-gtabs .c8{--c:var(--g8)}
  /* ── 2단계 반영비율: 줄 나열 → 칸이 나뉜 표(이름 | 만점 | 상태 | 반영비율 | 지우기), 지필=파랑 · 수행=초록 ── */
  .kdn-app .kdn-cc-sec{gap:0!important}
  .kdn-app .kdn-cc-sec h4{margin:0 0 10px!important}
  .kdn-app .kdn-cc-sec.is-p .dot{background:#13804f!important}.kdn-app .kdn-cc-sec.is-p .sum{color:#13804f!important}.kdn-app .kdn-cc-sec .sum{color:#2457c5}
  .kdn-app .kdn-cc-row{grid-template-columns:minmax(0,1fr) 96px 104px 116px 76px!important;gap:0!important;padding:0!important;border-radius:0!important;background:var(--kdn-surface)!important;border:1px solid var(--kdn-line);border-top:0;min-height:46px}
  .kdn-app .kdn-cc-row>*{display:flex;align-items:center;justify-content:center;height:100%;min-height:46px;padding:4px 8px;border-left:1px solid var(--kdn-line);text-align:center}
  .kdn-app .kdn-cc-row>*:first-child{border-left:0;justify-content:center}
  .kdn-app .kdn-cc-row .mx{font-size:14px;font-weight:700;color:var(--kdn-ink-soft);font-variant-numeric:tabular-nums}
  .kdn-app .kdn-cc-row .tag{font-size:13px!important}
  .kdn-app .kdn-cc-row.is-hd{min-height:36px;border-top:1px solid var(--kdn-line);border-radius:10px 10px 0 0!important;background:#eaf0fc!important}
  .kdn-app .kdn-cc-sec.is-p .kdn-cc-row.is-hd{background:#e6f4ec!important}
  .kdn-app .kdn-cc-row.is-hd>span{min-height:36px;font-size:13px;font-weight:700;color:#173f94}
  .kdn-app .kdn-cc-sec.is-p .kdn-cc-row.is-hd>span{color:#0d5e3a}
  :root[data-kd-ui="dark"] .kdn-app .kdn-cc-row.is-hd{background:#1c2a4a!important}:root[data-kd-ui="dark"] .kdn-app .kdn-cc-sec.is-p .kdn-cc-row.is-hd{background:#16352a!important}
  :root[data-kd-ui="dark"] .kdn-app .kdn-cc-row.is-hd>span{color:#c9d8fb}:root[data-kd-ui="dark"] .kdn-app .kdn-cc-sec.is-p .kdn-cc-row.is-hd>span{color:#bfe9d3}
  .kdn-app .kdn-cc-row .kdn-cc-inp input{height:34px;width:64px;text-align:right}
  .kdn-app .kdn-cc-row .kdn-cc-x{width:28px;height:28px}
  .kdn-app .kdn-cc-row .kdn-cc-name{height:32px}
  .kdn-app .kdn-cc-add{margin-top:8px}
  /* 고르기(석차등급·과목 구분·성취도): 둘 중 하나라 내용 너비만큼만, 이름 옆에 붙여 한 줄로, 묶음 사이 세로선 */
  .kdn-app .kdn-cc-opts{display:flex!important;flex-wrap:wrap;align-items:center;gap:10px 0!important}
  .kdn-app .kdn-cc-opt{display:flex;align-items:center;gap:10px;padding:0 22px;border-left:1px solid var(--kdn-line)}
  .kdn-app .kdn-cc-opt:first-child{padding-left:0;border-left:0}
  .kdn-app .kdn-cc-opt small{margin:0!important;font-size:14px!important;font-weight:700!important;color:var(--kdn-ink-soft)!important}
  .kdn-app .kdn-cc-opt .kdn-cc-seg{display:inline-flex!important;width:auto!important;grid-template-columns:none!important}
  .kdn-app .kdn-cc-opt .kdn-cc-seg button{flex:0 0 auto!important;width:auto!important;padding:0 14px!important}
  .kdn-app .kdn-cc-opts>.kdn-cc-rule{flex:1 1 100%;margin-top:2px}
  @media (max-width:760px){.kdn-app .kdn-cc-opt{padding:0;border-left:0;flex:1 1 100%}}
  /* ── 성적 산출 과목 바(예전 '과목별 공동 작업' 상자 → 한 줄): 과목 이름 버튼 · 저장 상태 · 함께 작업 · 사용법, 과목 목록은 펼침 상자 ── */
  .kdn-app .tg-subj-bar{position:relative;display:flex;flex-wrap:wrap;align-items:center;gap:8px 14px;padding:8px 10px;margin:0 0 10px;border:1px solid var(--kdn-line);border-radius:14px;background:var(--kdn-surface)}
  .kdn-app .tg-subj-cur{display:flex;align-items:center;gap:10px;min-height:48px;padding:4px 12px 4px 4px;border-radius:12px;border:1px solid var(--kdn-control-line,#cfd5df);background:var(--kdn-surface);cursor:pointer;text-align:left;font:inherit;color:var(--kdn-ink);transition:transform .16s cubic-bezier(.23,1,.32,1),background-color .15s ease}
  .kdn-app .tg-subj-cur:hover{background:var(--kdn-surface-2)}.kdn-app .tg-subj-cur:active{transform:scale(.98)}
  .kdn-app .tg-subj-cur>i{display:grid;place-items:center;width:38px;height:38px;border-radius:10px;background:var(--kdn-accent-soft);color:var(--kdn-accent-text);font-style:normal;font-weight:800;font-size:16px}
  .kdn-app .tg-subj-cur b{display:block;font-size:17px;font-weight:800;line-height:1.2}
  .kdn-app .tg-subj-cur small{display:block;font-size:13px;color:var(--kdn-muted)}
  .kdn-app .tg-subj-cur[aria-expanded="true"] svg{transform:rotate(180deg)}
  .kdn-app .tg-subj-bar .kdn-save-bar{display:flex!important;flex:1 1 360px;flex-wrap:wrap;align-items:center;gap:6px 10px;margin:0!important;padding:0!important;border:0!important;background:transparent!important;box-shadow:none!important;font-size:13px}
  .kdn-app .tg-subj-bar .kdn-save-bar>b{display:inline-flex;align-items:center;height:28px;padding:0 10px;border-radius:999px;background:#fdeee5;color:#a8420f;font-size:13px;font-weight:700}
  .kdn-app .tg-subj-bar .kdn-save-bar>span:not(.dot){display:inline-flex;align-items:center;min-height:28px;padding:0 10px;border-radius:999px;background:var(--kdn-surface-2);font-size:13px;color:var(--kdn-ink-soft)}
  .kdn-app .tg-subj-bar .kdn-save-bar.is-shared>span:not(.dot):first-of-type{background:#e6f4ec;color:#13804f;font-weight:700}
  .kdn-app .tg-subj-bar .kdn-save-bar>.dot{display:none}
  .kdn-app .tg-subj-bar>span{font-size:13px!important;padding:4px 10px!important;max-width:none!important}
  .kdn-app .tg-subj-pop{position:absolute;left:0;top:calc(100% + 6px);z-index:40;display:grid;gap:10px;width:min(560px,calc(100vw - 32px));max-height:min(70vh,560px);overflow:auto;padding:12px;border:1px solid var(--kdn-control-line,#cfd5df);border-radius:14px;background:var(--kdn-surface);box-shadow:0 14px 36px rgba(20,28,45,.18)}
  .kdn-app .tg-subj-pop[hidden]{display:none!important}
  .kdn-app .tg-subj-pop .tg-ws-tabs{display:grid!important;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px!important;padding:8px 0 0!important;border-top:1px solid var(--kdn-line)!important}
  .kdn-app .tg-subj-pop .tg-ws-tabs-label{grid-column:1/-1;margin:0}
  .kdn-app .tg-subj-pop .tg-ws-tab{justify-content:space-between}
  @media (max-width:640px){.kdn-app .tg-subj-pop .tg-ws-tabs{grid-template-columns:minmax(0,1fr)}}
  /* ── 성적 산출 결과 다시 짜기(2): 요약 카드 · 등급/성취도 사다리 · 버튼 체계 ── */
  .kdn-app .teacher-grade-analyzer{--kdg-ease:cubic-bezier(.23,1,.32,1)}
  /* 버튼 하나의 모양: 높이 40 · 둥글기 10 · 테두리 1px, 누르면 살짝 작아짐(0.97), 마우스 올리면 바탕색 */
  .kdn-app .teacher-grade-analyzer :is(.kdn-rs-tabs button,.kdn-rs-looks button,.student-score-edit-launch,.student-row-edit,.kdn-step-next button,.kdn-step-prev){transition:transform .16s var(--kdg-ease),background-color .15s ease,border-color .15s ease,color .15s ease}
  .kdn-app .teacher-grade-analyzer :is(.kdn-rs-tabs button,.kdn-rs-looks button,.student-score-edit-launch,.student-row-edit):active{transform:scale(.97)}
  .kdn-app .kdn-rs-head{border-bottom:0!important;margin:0 0 12px!important;align-items:center!important}
  .kdn-app .kdn-rs-head .kdn-rs-tabs{display:flex;gap:6px!important}
  .kdn-app .kdn-rs-head .kdn-rs-tabs button{min-height:40px!important;padding:0 16px!important;border-radius:10px!important;border:1px solid var(--kdn-line)!important;background:var(--kdn-surface)!important;color:var(--kdn-ink-soft)!important;font-size:15px!important;font-weight:700!important;box-shadow:none!important}
  .kdn-app .kdn-rs-head .kdn-rs-tabs button:hover{background:var(--kdn-surface-2)!important;color:var(--kdn-ink)!important}
  .kdn-app .kdn-rs-head .kdn-rs-tabs button[aria-selected="true"]{background:var(--kdn-ink)!important;border-color:var(--kdn-ink)!important;color:var(--kdn-surface)!important;box-shadow:none!important}
  .kdn-app .kdn-rs-head .kdn-rs-tabs button.is-min[aria-selected="true"]{background:#15803d!important;border-color:#15803d!important}
  .kdn-app .kdn-rs-head .kdn-rs-looks{margin:0!important;padding:4px!important;gap:2px!important;border-radius:12px!important;background:var(--kdn-surface-2)!important}
  .kdn-app .kdn-rs-head .kdn-rs-looks button{display:inline-flex;align-items:center;gap:6px;min-height:34px!important;padding:0 12px!important;border-radius:9px!important;font-size:14px!important;font-weight:700!important;color:var(--kdn-ink-soft)!important}
  .kdn-app .kdn-rs-head .kdn-rs-looks button:hover{color:var(--kdn-ink)!important}
  .kdn-app .kdn-rs-head .kdn-rs-looks button.is-on{background:var(--kdn-surface)!important;color:var(--kdn-ink)!important;box-shadow:0 1px 3px rgba(16,24,40,.14)!important}
  .kdn-app .kdn-rs-head .kdn-rs-looks button svg{color:var(--kdn-muted)}.kdn-app .kdn-rs-head .kdn-rs-looks button.is-on svg{color:var(--kdn-accent)}
  /* 요약 카드: 한 상자 안에 칸 4~5개, 칸 사이 가는 선, 산출 진행·평균은 작은 막대 */
  .kdg-sum{margin:0 0 12px;border:1px solid var(--kdn-line);border-radius:14px;background:var(--kdn-surface);overflow:hidden}
  .kdg-sum-tiles{display:grid;grid-template-columns:repeat(var(--n),minmax(0,1fr))}
  .kdg-tile{display:grid;align-content:start;gap:4px;padding:14px 18px;border-left:1px solid var(--kdn-line)}
  .kdg-tile:first-child{border-left:0;background:var(--kdn-surface-2)}
  .kdg-tile .k{font-size:13px;font-weight:700;color:var(--kdn-ink-soft)}
  .kdg-tile .v{font-size:30px;font-weight:800;line-height:1.05;letter-spacing:-.02em;color:var(--kdn-ink);font-variant-numeric:tabular-nums}
  .kdg-tile .v small{margin-left:3px;font-size:15px;font-weight:700;color:var(--kdn-ink-soft)}
  .kdg-tile .s{font-size:13px;color:var(--kdn-muted)}
  .kdg-tile .meter{display:block;height:6px;margin:4px 0 2px;border-radius:3px;background:var(--kdn-line);overflow:hidden}
  .kdg-tile .meter i{display:block;height:100%;border-radius:3px;background:var(--kdn-ink-soft)}
  .kdg-tile.is-go .meter i{background:var(--kdn-accent)}.kdg-tile.is-ok .meter i{background:#15803d}
  .kdg-tile.is-warn{background:#fff7e6}.kdg-tile.is-warn .v{color:#9a5b00}
  :root[data-kd-ui="dark"] .kdg-tile.is-warn{background:#33270f}:root[data-kd-ui="dark"] .kdg-tile.is-warn .v{color:#f2c58a}
  .kdg-sum-notes{display:flex;flex-wrap:wrap;gap:6px 18px;margin:0;padding:10px 18px;list-style:none;border-top:1px solid var(--kdn-line);background:#fffaf0;font-size:14px;color:#7a4a00}
  .kdg-sum-notes li{display:inline-flex;align-items:center;gap:6px}
  :root[data-kd-ui="dark"] .kdg-sum-notes{background:#2b2114;color:#f2c58a}
  @media (max-width:900px){.kdg-sum-tiles{grid-template-columns:repeat(2,minmax(0,1fr))}.kdg-tile{border-top:1px solid var(--kdn-line)}}
  /* 등급 · 성취도 카드 두 개를 나란히(같은 높이) */
  .kdg-grid{display:grid;grid-template-columns:minmax(0,1.35fr) minmax(0,1fr);gap:12px;margin:0 0 12px;align-items:stretch}
  .kdg-grid.is-written{grid-template-columns:minmax(0,1.6fr) minmax(300px,1fr)}
  .kdg-sum.is-stack{margin:0;display:grid}
  .kdg-sum.is-stack .kdg-sum-tiles{grid-template-columns:repeat(2,minmax(0,1fr));height:100%}
  .kdg-sum.is-stack .kdg-tile{border-top:1px solid var(--kdn-line);align-content:center}
  .kdg-sum.is-stack .kdg-tile:nth-child(-n+2){border-top:0}
  .kdg-sum.is-stack .kdg-tile:nth-child(odd){border-left:0}
  .kdg-sum.is-stack .kdg-tile:first-child{background:var(--kdn-surface-2)}
  .kdg-card{display:grid;align-content:start;gap:8px;padding:14px 16px;border:1px solid var(--kdn-line);border-radius:14px;background:var(--kdn-surface)}
  .kdg-card>header{display:flex;flex-wrap:wrap;align-items:baseline;justify-content:space-between;gap:4px 12px}
  .kdg-card h3{margin:0;font-size:16px;font-weight:800;color:var(--kdn-ink)}
  .kdg-card>header span{font-size:13px;color:var(--kdn-muted)}
  .kdg-ladder{--g0:#c2410c;--g1:#ea7a1a;--g2:#f5a623;--g3:#f7cf5a;--g4:#f3e6b0;--a0:#1f4e8c;--a1:#3a6fb0;--a2:#6b93c8;--a3:#97b4dc;--a4:#c3d4ec;display:grid}
  .kdg-ladder.is-9{--g0:#9a3412;--g1:#c2410c;--g2:#e0611a;--g3:#ea7a1a;--g4:#f2921f;--g5:#f5a623;--g6:#f7bd3e;--g7:#f7cf5a;--g8:#f3e6b0}
  .kdg-ladder .hd,.kdg-ladder .row{display:grid;grid-template-columns:74px minmax(0,1fr) 96px 62px 64px;align-items:center;gap:12px}
  .kdg-ladder.is-ach .hd,.kdg-ladder.is-ach .row{grid-template-columns:74px minmax(0,1fr) 62px}
  .kdg-ladder .hd{padding:0 0 6px;border-bottom:1px solid var(--kdn-line);font-size:13px;font-weight:700;color:var(--kdn-muted)}
  .kdg-ladder .hd span:nth-child(n+3){text-align:right}
  .kdg-ladder .row{min-height:38px;border-bottom:1px solid var(--kdn-line);font-size:14px;color:var(--kdn-ink)}
  .kdg-ladder .row:last-of-type{border-bottom:0}
  .kdg-ladder .row:hover{background:var(--kdn-surface-2)}
  .kdg-ladder .g{display:inline-flex;align-items:center;gap:7px;font-weight:800}
  .kdg-ladder .g i{width:12px;height:12px;border-radius:3px;background:var(--c)}
  .kdg-ladder .bar{display:flex;align-items:center;gap:8px;min-width:0}
  .kdg-ladder .bar i{height:14px;border-radius:0 4px 4px 0;background:var(--c);transition:width .5s var(--kdg-ease,ease)}
  .kdg-ladder .bar b{flex:none;font-size:14px;font-weight:800;font-variant-numeric:tabular-nums}
  .kdg-ladder .cut{text-align:right;white-space:nowrap}.kdg-ladder .cut b{font-size:18px;font-weight:800;font-variant-numeric:tabular-nums}.kdg-ladder .cut small{margin-left:4px;font-size:13px;color:var(--kdn-muted)}
  .kdg-ladder .pct,.kdg-ladder .tg{text-align:right;font-variant-numeric:tabular-nums;color:var(--kdn-ink-soft);white-space:nowrap}
  .kdg-ladder .tg em{margin-left:4px;font-style:normal;font-weight:800}.kdg-ladder .tg em.over{color:#b42318}.kdg-ladder .tg em.under{color:#1f4e8c}
  .kdg-ladder .c0{--c:var(--g0)}.kdg-ladder .c1{--c:var(--g1)}.kdg-ladder .c2{--c:var(--g2)}.kdg-ladder .c3{--c:var(--g3)}.kdg-ladder .c4{--c:var(--g4)}.kdg-ladder .c5{--c:var(--g5)}.kdg-ladder .c6{--c:var(--g6)}.kdg-ladder .c7{--c:var(--g7)}.kdg-ladder .c8{--c:var(--g8)}
  .kdg-ladder .a0{--c:var(--a0)}.kdg-ladder .a1{--c:var(--a1)}.kdg-ladder .a2{--c:var(--a2)}.kdg-ladder .a3{--c:var(--a3)}.kdg-ladder .a4{--c:var(--a4)}.kdg-ladder .ax{--c:#b42318}
  .kdg-ladder .foot{margin:8px 0 0;font-size:13px;color:var(--kdn-muted)}
  :root[data-kd-ui="dark"] .kdg-ladder{--g0:#ffb089;--g1:#f58a4e;--g2:#d9621f;--g3:#a8481a;--g4:#6e3416;--a0:#a9c4ef;--a1:#7fa3dc;--a2:#5b84c4;--a3:#3e67a3;--a4:#2c4b7a}
  .kdg-empty{display:grid;justify-items:center;gap:4px;padding:28px 12px;border:1px dashed var(--kdn-line);border-radius:12px;text-align:center;color:var(--kdn-muted);font-size:14px}
  .kdg-empty b{font-size:15px;color:var(--kdn-ink)}
  @media (max-width:1100px){.kdg-grid{grid-template-columns:minmax(0,1fr)}}
  @media (prefers-reduced-motion:reduce){.kdg-ladder .bar i{transition:none}.kdn-app .teacher-grade-analyzer :is(.kdn-rs-tabs button,.kdn-rs-looks button,.student-score-edit-launch,.student-row-edit):active{transform:none}}
  /* 표 위 도구 줄: 검색 칸·고르기·버튼을 같은 높이(40)로 한 줄 */
  .kdn-app .teacher-result-toolbar{display:flex!important;flex-wrap:wrap;align-items:center;gap:8px!important;padding:10px!important;margin:0 0 10px!important;border:1px solid var(--kdn-line)!important;border-radius:14px!important;background:var(--kdn-surface-2)!important}
  .kdn-app .teacher-result-toolbar>div:first-child{flex:1 1 260px!important;min-height:40px!important;height:40px;padding:0 12px!important;border-radius:10px!important;border:1px solid var(--kdn-line)!important;background:var(--kdn-surface)!important;box-shadow:none!important}
  .kdn-app .teacher-result-toolbar>div:first-child small{display:none!important}
  .kdn-app .teacher-result-toolbar>div:first-child>span{background:transparent!important;width:auto!important;height:auto!important;color:var(--kdn-muted)!important}
  .kdn-app .teacher-result-toolbar select{height:40px!important;min-height:40px!important;border-radius:10px!important;border:1px solid var(--kdn-line)!important;background-color:var(--kdn-surface)!important;font-size:14px!important;font-weight:700!important}
  .kdn-app .teacher-result-toolbar .student-score-edit-launch{min-height:40px!important;padding:0 16px!important;border-radius:10px!important;border:1px solid var(--kdn-accent)!important;background:var(--kdn-accent)!important;color:var(--kdn-accent-ink)!important;font-size:14px!important;font-weight:800!important}
  .kdn-app .teacher-result-toolbar .student-score-edit-launch:hover{filter:brightness(1.06)}
  .kdn-app .teacher-result-toolbar>span:last-child{font-size:13px!important;color:var(--kdn-muted)!important;margin-left:4px}
  .kdn-app .teacher-grade-analyzer .student-row-edit{min-height:30px!important;padding:0 12px!important;border-radius:8px!important;border:1px solid var(--kdn-line)!important;background:var(--kdn-surface)!important;font-size:13px!important;font-weight:700!important;color:var(--kdn-ink)!important}
  .kdn-app .teacher-grade-analyzer .student-row-edit:hover{background:var(--kdn-surface-2)!important}
  /* 성적 산출 결과 표: 한 학생 한 줄(반복 글자 줄이고 칸 여백 줄임) */
  .kdn-app .teacher-grade-analyzer .teacher-grade-result-table th{font-size:13px;padding:8px 8px}
  .kdn-app .teacher-grade-analyzer .teacher-grade-result-table td{font-size:14px;padding:6px 8px}
  .kdn-app .teacher-grade-analyzer .teacher-grade-result-table td.rank-cell small{display:inline-block!important;margin:0 0 0 6px!important;padding:1px 6px;border-radius:99px;font-size:13px!important;vertical-align:1px}
  .kdn-app .teacher-grade-analyzer .teacher-grade-result-table .performance-score-cell .none{color:var(--kdn-muted)}
  .kdn-app .teacher-grade-analyzer .teacher-grade-result-table .student-row-edit{min-height:30px;padding:0 10px}
  /* 동점자 문항 점수: 접힌 요약 한 줄, 열면 한 학생 한 줄 표 */
  .kdn-tie{margin:0 0 14px;border:1px solid var(--kdn-line);border-radius:14px;background:var(--kdn-surface)}
  .kdn-tie>summary{display:flex;flex-wrap:wrap;align-items:center;gap:6px 14px;padding:12px 16px;cursor:pointer;list-style:none}
  .kdn-tie>summary::-webkit-details-marker{display:none}
  .kdn-tie>summary span{display:inline-flex;align-items:center;gap:6px;font-size:15px;font-weight:800;color:var(--kdn-ink)}
  .kdn-tie>summary span svg{color:#b45309}
  .kdn-tie>summary em{font-style:normal;font-size:14px;font-weight:700;color:var(--kdn-ink-soft)}
  .kdn-tie>summary small{margin-left:auto;font-size:13px;color:var(--kdn-muted)}
  .kdn-tie>summary::after{content:"열기";font-size:13px;font-weight:700;color:var(--kdn-accent-text)}
  .kdn-tie[open]>summary::after{content:"접기"}
  .kdn-tie-body{padding:0 16px 14px}
  .kdn-tie-body>p{margin:0 0 10px;font-size:14px;color:var(--kdn-ink-soft)}
  .kdn-tie-scroll{overflow-x:auto}
  .kdn-tie-table{width:100%;border-collapse:collapse;font-size:14px}
  .kdn-tie-table thead th{padding:8px 6px;font-size:13px;font-weight:700;color:var(--kdn-muted);text-align:left;border-bottom:1px solid var(--kdn-line);white-space:nowrap}
  .kdn-tie-table tbody{border-top:1px solid var(--kdn-line)}
  .kdn-tie-table tbody th{width:96px;padding:8px 6px;text-align:left;vertical-align:top;font-weight:400;background:var(--kdn-surface-2)}
  .kdn-tie-table tbody th b{display:block;font-size:15px;font-weight:800;color:var(--kdn-ink)}
  .kdn-tie-table tbody th small,.kdn-tie-table .who small{display:block;font-size:13px;color:var(--kdn-muted)}
  .kdn-tie-table td{padding:5px 6px;vertical-align:middle}
  .kdn-tie-table .who b{font-weight:700;color:var(--kdn-ink)}
  .kdn-tie-table .num input{width:58px;height:34px;padding:0 6px;border-radius:8px;border:1px solid var(--kdn-control-line,#cfd5df);background:var(--kdn-surface);font:inherit;font-size:14px;text-align:right;font-variant-numeric:tabular-nums}
  .kdn-tie-table select{height:34px;padding:0 8px;border-radius:8px;border:1px solid var(--kdn-control-line,#cfd5df);background:var(--kdn-surface);font:inherit;font-size:14px}
  /* 성적 산출 결과(다시 디자인): 결과 종류는 밑줄 탭, 보기 방식은 같은 줄 오른쪽 · 요약 숫자는 상자 없이 크게 */
  .kdn-rs-head{display:flex;flex-wrap:wrap;align-items:flex-end;justify-content:space-between;gap:10px 16px;margin:0 0 14px;border-bottom:1px solid var(--kdn-line)}
  .kdn-app .kdn-rs-head .kdn-rs-tabs{display:flex;gap:4px;padding:0;margin:0;border-radius:0;background:transparent}
  .kdn-app .kdn-rs-head .kdn-rs-tabs button{position:relative;min-height:44px;padding:0 14px;border-radius:0;background:transparent!important;color:var(--kdn-ink-soft);font-size:15px;font-weight:700}
  .kdn-app .kdn-rs-head .kdn-rs-tabs button:hover{color:var(--kdn-ink)}
  .kdn-app .kdn-rs-head .kdn-rs-tabs button[aria-selected="true"]{color:var(--kdn-ink);font-weight:800;box-shadow:inset 0 -3px 0 var(--kdn-accent)}
  .kdn-app .kdn-rs-head .kdn-rs-tabs button.is-min[aria-selected="true"]{box-shadow:inset 0 -3px 0 #15803d}
  .kdn-app .kdn-rs-head .kdn-rs-looks{margin:0 0 8px!important;gap:2px;padding:3px;border-radius:10px;background:var(--kdn-surface-2)}
  .kdn-app .kdn-rs-head .kdn-rs-looks button{min-height:34px;padding:0 12px;border:0;border-radius:8px;background:transparent}
  .kdn-app .kdn-rs-head .kdn-rs-looks button.is-on{background:var(--kdn-surface);color:var(--kdn-ink);border:0;box-shadow:0 1px 2px rgba(16,24,40,.12)}
  .kdn-app .kdn-rs-bar{margin:0 0 14px}
  .kdn-app .kdn-rs-stats{gap:8px 28px}
  .kdn-app .kdn-rs-stats>span{display:grid;gap:0;padding:0;background:transparent;font-size:13px;color:var(--kdn-muted);line-height:1.25}
  .kdn-app .kdn-rs-stats>span b{font-size:26px;font-weight:800;letter-spacing:-.02em;color:var(--kdn-ink)}
  .kdn-app .kdn-rs-stats>span small{font-size:13px;font-weight:700}
  .kdn-app .kdn-rs-stats>span b i{font-style:normal;font-size:15px;font-weight:700;margin-left:2px;color:var(--kdn-ink-soft)}
  .kdn-app .kdn-rs-stats>span em{font-style:normal;font-size:13px;color:var(--kdn-muted)}
  .kdn-app .kdn-rs-stats>span.is-warn{padding:0;background:transparent;color:#8a5a0b}
  /* 과목 작업 줄: 공동 작업 표시는 제목 옆, 저장된 과목은 이름·날짜만(지우기 ×는 마우스를 올리거나 키보드로 고를 때) */
  .kdn-app .teacher-grade-workspace-browser{background:var(--kdn-surface)!important;border-color:var(--kdn-line)!important;box-shadow:none!important}
  .kdn-app .teacher-grade-workspace-browser>div:first-child{order:0}
  .kdn-app .teacher-grade-workspace-browser>span{order:1;font-size:13px!important;padding:4px 10px!important}
  .kdn-app .teacher-grade-workspace-browser>.tg-ws-tabs{order:5}
  .kdn-app .teacher-grade-analyzer .tg-ws-tabs{border-top:1px solid var(--kdn-line);gap:8px}
  .kdn-app .teacher-grade-analyzer .tg-ws-tab{min-height:44px;padding:4px 8px 4px 4px;border-radius:10px;background:var(--kdn-surface);box-shadow:none}
  .kdn-app .teacher-grade-analyzer .tg-ws-tab.is-on{background:var(--kdn-accent-soft);box-shadow:none}
  .kdn-app .teacher-grade-analyzer .tg-ws-open b{font-size:14.5px;font-weight:800}
  .kdn-app .teacher-grade-analyzer .tg-ws-badge{height:22px;padding:0 6px;font-size:13px;font-weight:700;background:transparent!important;gap:4px}
  .kdn-app .teacher-grade-analyzer .tg-ws-badge::before{content:"";width:7px;height:7px;border-radius:50%;background:currentColor}
  .kdn-app .teacher-grade-analyzer .tg-ws-badge button{width:20px;height:20px;opacity:0;font-size:14px;transition:opacity .15s ease}
  .kdn-app .teacher-grade-analyzer .tg-ws-tab:hover .tg-ws-badge button,.kdn-app .teacher-grade-analyzer .tg-ws-badge button:focus-visible{opacity:.75}
  .kdn-app .teacher-grade-analyzer .tg-ws-tabs-label{font-size:13px;font-weight:700}
  @media (hover:none){.kdn-app .teacher-grade-analyzer .tg-ws-badge button{opacity:.6}}
  /* 성적 산출 위쪽: 저장 줄 · 과목 작업 상자를 얇게 */
  .kdn-app .kdn-save-bar{padding:7px 12px!important;font-size:13.5px!important;gap:6px 12px!important;border-radius:10px!important}
  .kdn-app .teacher-grade-workspace-browser{padding:10px 14px!important;gap:8px 12px!important}
  .kdn-app .teacher-grade-workspace-browser>div:first-child span{display:none}
  .kdn-app .tg-ws-tab small{font-size:13px}
  /* 관리자 홈 확인할 일 · 넓은 화면 제목 숨김 */
  .kdn-ah-todo{margin-bottom:4px}
  @media (min-width:761px){.kdn-app:has(.kdr-rail) .kdr-hide-wide{display:none!important}}
  /* 성적·진학 첫 화면: 우리 반 학생 바로 고르기 */
  .kdn-gs{max-width:1440px;margin:20px auto 8px;padding:0 20px;display:grid;grid-template-columns:minmax(0,1fr);gap:16px}
  .kdn-gs-hero{position:relative;isolation:isolate;overflow:visible;display:grid;align-items:end;min-height:220px;border-radius:22px;background:#1d1f26;color:#f4f1ea}
  .kdn-gs-hero .sr-only{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
  .kdn-gs-hero .ph{position:absolute;inset:0;z-index:-2;width:100%;height:100%;object-fit:cover;object-position:center 58%;border-radius:22px}
  .kdn-gs-hero .sh{position:absolute;inset:0;z-index:-1;border-radius:22px;background:linear-gradient(90deg,rgba(17,19,24,.62) 0%,rgba(17,19,24,.3) 45%,rgba(17,19,24,0) 75%),linear-gradient(180deg,rgba(17,19,24,0) 40%,rgba(17,19,24,.45) 100%)}
  .kdn-gs-hero .tx{display:grid;grid-template-columns:minmax(0,1fr);justify-items:start;gap:18px;padding:26px 32px 28px;min-width:0}
  .kdn-gs-hero .clock{display:grid;gap:2px;color:#fff;text-shadow:0 2px 12px rgba(0,0,0,.35)}
  .kdn-gs-hero .clock .dt{font-size:15px;font-weight:600;color:#eef1f5}
  .kdn-gs-hero .clock time{font-size:56px;font-weight:700;line-height:1.02;letter-spacing:-.02em;font-variant-numeric:tabular-nums}
  .kdn-gs-hero .clock .tag{justify-self:start;display:inline-flex;align-items:center;gap:6px;margin-top:4px;padding:3px 10px;border-radius:999px;background:rgba(17,19,24,.45);font-size:13px;font-weight:700;color:#fff;text-shadow:none;backdrop-filter:blur(6px)}
  .kdn-gs-hero .clock .tag.is-live{background:#e5484d}
  .kdn-gs-hero .clock .tag i{width:7px;height:7px;border-radius:50%;background:#fff;animation:kdh5Pulse 1.6s ease-in-out infinite}
  @media (prefers-reduced-motion:reduce){.kdn-gs-hero .clock .tag i{animation:none}}
  .kdn-gs-hero .ey{padding:4px 11px;border-radius:999px;background:rgba(255,255,255,.14);font-size:13px;font-weight:700;color:#ffd9c2}
  .kdn-gs-hero h2{margin:0 0 6px;font-size:30px;font-weight:800;letter-spacing:-.01em;color:#fff}
  .kdn-gs-find{position:relative;display:flex;align-items:center;gap:12px;width:min(620px,100%);max-width:100%;box-sizing:border-box;height:58px;padding:0 16px 0 18px;border-radius:16px;background:#fff;color:#5d6574;box-shadow:0 12px 30px rgba(0,0,0,.28)}
  .kdn-gs-find input{flex:1;min-width:0;height:100%;border:0;outline:0;background:transparent;font:inherit;font-size:18px;font-weight:600;color:#1f2430}
  .kdn-gs-find input::placeholder{color:#8a92a0;font-weight:500}
  .kdn-gs-find kbd{display:inline-grid;place-items:center;min-width:26px;height:26px;border-radius:7px;border:1px solid #d6d9df;font:inherit;font-size:13px;font-weight:800;color:#5d6574}
  .kdn-gs-find:focus-within{box-shadow:0 0 0 3px rgba(240,140,46,.6),0 12px 30px rgba(0,0,0,.28)}
  .kdn-gs-list{position:absolute;left:0;right:0;top:64px;z-index:20;display:grid;padding:6px;border-radius:14px;background:#fff;border:1px solid #e3e6ec;box-shadow:0 18px 40px rgba(20,24,33,.22)}
  .kdn-gs-list button{display:grid;grid-template-columns:minmax(0,1fr) auto 64px;align-items:center;gap:12px;min-height:46px;padding:0 12px;border:0;border-radius:10px;background:transparent;font:inherit;text-align:left;cursor:pointer;color:#1f2430}
  .kdn-gs-list button[aria-selected="true"]{background:#fff1e7}
  .kdn-gs-list b{font-size:16px;font-weight:800}.kdn-gs-list span{font-size:14px;color:#4b5263}.kdn-gs-list em{font-style:normal;font-size:14px;color:#8a92a0;font-variant-numeric:tabular-nums;text-align:right}
  .kdn-gs-list p{margin:0;padding:12px;font-size:15px;color:#6b7280}
  /* 성적·진학 첫 화면 아래: 바로 가기 = 설정 앱처럼 묶은 목록(색 아이콘 + 꺾쇠), 우리 반 = 성 글자 얼굴 + 이름 + 번호, 최근 학생은 겹친 얼굴과 주황 고리 */
  .kdn-gs-board{display:grid;grid-template-columns:minmax(280px,340px) minmax(0,1fr);gap:16px;align-items:stretch}
  .kdn-gs-board .go{display:grid;align-content:start;gap:12px}
  .kdn-gs-board .grp{display:grid;border-radius:16px;background:var(--kdn-surface);box-shadow:0 0 0 1px var(--kdn-line),0 1px 2px rgba(16,24,40,.04);overflow:hidden}
  .kdn-gs-board h5{margin:0;padding:12px 16px 4px;font-size:13px;font-weight:700;color:var(--kdn-muted)}
  .kdn-gs-board ul{margin:0;padding:0 0 4px;list-style:none}
  .kdn-gs-board li+li button::before{content:"";position:absolute;left:58px;right:0;top:0;height:1px;background:var(--kdn-line)}
  .kdn-gs-board .go button{--c:#64748b;position:relative;display:grid;grid-template-columns:30px minmax(0,1fr) 16px;align-items:center;gap:12px;width:100%;min-height:50px;padding:0 14px 0 16px;border:0;background:transparent;font:inherit;font-size:15px;font-weight:600;color:var(--kdn-ink);text-align:left;cursor:pointer;transition:background-color .15s ease}
  .kdn-gs-board .go button:hover{background:var(--kdn-surface-2)}
  .kdn-gs-board .go button:active{background:color-mix(in srgb,var(--kdn-ink) 8%,var(--kdn-surface))}
  .kdn-gs-board .go button:focus-visible{outline:2px solid var(--c);outline-offset:-2px}
  .kdn-gs-board .go button.is-on{background:var(--kdn-surface-2)}
  .kdn-gs-board .go button i{display:grid;place-items:center;width:30px;height:30px;border-radius:9px;background:var(--kdn-surface-2);color:var(--kdn-ink-soft);box-shadow:inset 0 0 0 1px var(--kdn-line);transition:background-color .15s ease,color .15s ease}
  .kdn-gs-board .go button:hover i{background:var(--kdn-ink);color:var(--kdn-surface)}
  .kdn-gs-board .go button .ch{color:var(--kdn-muted);opacity:.55;transition:transform .18s cubic-bezier(.23,1,.32,1),opacity .15s ease,color .15s ease}
  .kdn-gs-board .go button:hover .ch{transform:translateX(3px);opacity:1;color:var(--kdn-ink)}
  .kdn-gs-board .go button{--c:var(--kdn-ink-soft,#4b5263)}
  .kdn-gs-board .cls{display:grid;grid-template-rows:auto 1fr;gap:16px;padding:16px 20px 20px;border-radius:16px;background:var(--kdn-surface);box-shadow:0 0 0 1px var(--kdn-line),0 1px 2px rgba(16,24,40,.04);min-width:0}
  .kdn-gs-board .cls header{display:flex;align-items:center;flex-wrap:wrap;gap:8px 12px}
  .kdn-gs-board .cls header b{font-size:17px;font-weight:800;color:var(--kdn-ink)}
  .kdn-gs-board .cls header .meta{font-size:14px;color:var(--kdn-muted)}
  .kdn-gs-board .stack{display:inline-flex;align-items:center;margin-left:auto}
  .kdn-gs-board .stack small{margin-right:8px;font-size:13px;font-weight:700;color:var(--kdn-muted)}
  .kdn-gs-board .stack button{display:grid;place-items:center;width:32px;height:32px;margin-left:-8px;border:0;border-radius:50%;background:var(--kdn-surface-2);color:var(--kdn-ink-soft);font:inherit;font-size:13.5px;font-weight:800;cursor:pointer;box-shadow:0 0 0 2px var(--kdn-surface),0 0 0 3.5px #f08c2e;transition:transform .15s cubic-bezier(.23,1,.32,1)}
  .kdn-gs-board .stack small+button{margin-left:0}
  .kdn-gs-board .stack button:hover{transform:translateY(-2px);z-index:1}
  .kdn-gs-board .none{margin:0;padding:18px 4px;font-size:15px;color:var(--kdn-muted)}
  .kdn-gs-roster{display:grid;grid-template-columns:repeat(auto-fill,minmax(92px,1fr));align-content:start;gap:10px 6px}
  .kdn-gs-roster button{display:grid;justify-items:center;gap:4px;padding:8px 4px 6px;border:0;border-radius:14px;background:transparent;font:inherit;color:var(--kdn-ink);cursor:pointer;transition:background-color .15s ease}
  .kdn-gs-roster button:hover{background:var(--kdn-surface-2)}
  .kdn-gs-roster button:focus-visible{outline:2px solid #f08c2e;outline-offset:1px}
  .kdn-gs-roster i{display:grid;place-items:center;width:46px;height:46px;margin-bottom:2px;border-radius:50%;background:var(--kdn-surface-2);color:var(--kdn-ink-soft);box-shadow:inset 0 0 0 1px var(--kdn-line);font-style:normal;font-size:18px;font-weight:800;transition:transform .18s cubic-bezier(.23,1,.32,1),box-shadow .15s ease}
  .kdn-gs-roster button:hover i{transform:translateY(-2px);background:var(--kdn-ink);color:var(--kdn-surface);box-shadow:none}
  .kdn-gs-roster button:active i{transform:scale(.96)}
  .kdn-gs-roster button.is-seen i{box-shadow:0 0 0 2px var(--kdn-surface),0 0 0 3.5px #f08c2e}
  .kdn-gs-roster b{max-width:100%;font-size:14.5px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .kdn-gs-roster small{font-size:12.5px;font-weight:600;color:var(--kdn-muted);font-variant-numeric:tabular-nums}
  @media (max-width:980px){.kdn-gs-board{grid-template-columns:1fr}.kdn-gs-board .go{grid-template-columns:1fr 1fr}}
  @media (max-width:640px){.kdn-gs{padding:0 14px}.kdn-gs-hero .tx{padding:22px 20px}.kdn-gs-board .go{grid-template-columns:1fr}.kdn-gs-board .stack{margin-left:0}.kdn-gs-roster{grid-template-columns:repeat(auto-fill,minmax(80px,1fr))}}
  @media (prefers-reduced-motion:reduce){.kdn-gs-board .go button .ch,.kdn-gs-roster i,.kdn-gs-board .stack button{transition:none}.kdn-gs-board .go button:hover .ch,.kdn-gs-roster button:hover i,.kdn-gs-board .stack button:hover{transform:none}}
  /* 밝은 화면 HUD: 각진 요소(모서리 꺾쇠 · 잘린 모서리 단추 · 네모 꼬리표)를 빼고 모두 둥근 모양 하나로 */
  :root:not([data-kd-ui="dark"])[data-kd-hero="hud"] .kdhx::before,:root:not([data-kd-ui="dark"])[data-kd-hero="hud"] .kdhx::after{display:none}
  :root:not([data-kd-ui="dark"])[data-kd-hero="hud"] .kdhx .chip{border-radius:999px;padding:3px 10px;background:color-mix(in srgb,var(--t) 10%,var(--kdn-surface,#fff));box-shadow:none;color:var(--t)}
  :root:not([data-kd-ui="dark"])[data-kd-hero="hud"] .kdhx .go{border-radius:12px;clip-path:none}
  :root:not([data-kd-ui="dark"])[data-kd-hero="hud"] .kdhx .go::before{clip-path:none;border-radius:11px}
  :root:not([data-kd-ui="dark"])[data-kd-hero="hud"] .kdhx .tline .trk b{border-radius:999px}
  /* 선생님 ZONE 업무 자세히 카드: 틀(꼬리표·제목·고리·단계·여는 단추)은 그대로, 글자·색·간격을 한 가지 결로. 머리 띠 모양 설정과 관계없이 같은 모양 */
  :root:root .kh .kh-det2>.kdhx.kdhx.kdhx{font-family:"Pretendard","Apple SD Gothic Neo","Malgun Gothic",system-ui,sans-serif;background:var(--kdn-surface,#fff);clip-path:none;outline:0}
  :root:root .kh .kh-det2>.kdhx.kdhx.kdhx::before,:root:root .kh .kh-det2>.kdhx.kdhx.kdhx::after{display:none}
  :root:root .kh .kh-det2>.kdhx.kdhx.kdhx .hero{align-items:flex-start;gap:14px;padding:22px 22px 8px;background:linear-gradient(180deg,color-mix(in srgb,var(--t) 8%,var(--kdn-surface,#fff)),var(--kdn-surface,#fff));background-size:auto;border:0;color:var(--kdn-ink,#191f28)}
  :root:root .kh .kh-det2>.kdhx.kdhx.kdhx .hero .tx{gap:0}
  :root:root .kh .kh-det2>.kdhx.kdhx.kdhx .chip{display:inline-flex;align-items:center;gap:5px;height:24px;padding:0 9px;border-radius:7px;background:color-mix(in srgb,var(--t) 12%,var(--kdn-surface,#fff));box-shadow:none;color:color-mix(in srgb,var(--t) 82%,#000);font:700 12.5px/1 "Pretendard",system-ui,sans-serif;letter-spacing:0}
  :root:root .kh .kh-det2>.kdhx.kdhx.kdhx .chip svg{width:13px;height:13px;color:inherit}
  :root:root .kh .kh-det2>.kdhx.kdhx.kdhx .hero h3{margin:10px 0 0;font-size:21px;font-weight:700;line-height:1.3;letter-spacing:-.02em;color:var(--kdn-ink,#191f28);text-shadow:none}
  :root:root .kh .kh-det2>.kdhx.kdhx.kdhx .hero h3::before,:root:root .kh .kh-det2>.kdhx.kdhx.kdhx .hero h3::after{content:none}
  :root:root .kh .kh-det2>.kdhx.kdhx.kdhx .hero .sub{margin-top:4px;font-size:13.5px;font-weight:500;line-height:1.45;color:var(--kdn-muted,#6b7684);font-variant-numeric:tabular-nums}
  :root:root .kh .kh-det2>.kdhx.kdhx.kdhx .ring{width:78px;height:78px;margin-top:-2px}
  :root:root .kh .kh-det2>.kdhx.kdhx.kdhx .ring circle{stroke-width:7}
  :root:root .kh .kh-det2>.kdhx.kdhx.kdhx .ring .bg{stroke:color-mix(in srgb,var(--t) 15%,var(--kdn-surface,#fff));stroke-dasharray:none;filter:none}
  :root:root .kh .kh-det2>.kdhx.kdhx.kdhx .ring .fg{stroke:var(--t);stroke-linecap:round;filter:none}
  :root:root .kh .kh-det2>.kdhx.kdhx.kdhx .ring text{font:800 15px "Pretendard",system-ui,sans-serif;letter-spacing:-.01em;fill:var(--t);font-variant-numeric:tabular-nums}
  :root:root .kh .kh-det2>.kdhx.kdhx.kdhx .ring text{font-size:19px}
  :root:root .kh .kh-det2>.kdhx.kdhx.kdhx .ring text.sm{font-size:14.5px!important}
  :root:root .kh .kh-det2>.kdhx.kdhx.kdhx .ring text.u{font-size:11.5px;font-weight:600;letter-spacing:0;fill:var(--kdn-muted,#6b7684)}
  :root:root .kh .kh-det2>.kdhx.kdhx.kdhx>.body{gap:14px;padding:16px 22px 22px}
  :root:root .kh .kh-det2>.kdhx.kdhx.kdhx>.body>.go{margin-top:auto}
  :root:root .kh .kh-det2>.kdhx.kdhx.kdhx .tseg .lb span{font-size:13px}
  :root:root .kh .kh-det2>.kdhx.kdhx.kdhx .kh-steps{border:1px solid var(--kdn-line,#e5e8eb);border-radius:12px;overflow:hidden;background:var(--kdn-surface,#fff)}
  :root:root .kh .kh-det2>.kdhx.kdhx.kdhx .kh-steps button{grid-template-columns:24px minmax(0,1fr) auto;gap:12px;height:48px;padding:0 14px;font-size:14.5px;color:var(--kdn-ink-soft,#4e5968);transition:background-color .15s ease}
  :root:root .kh .kh-det2>.kdhx.kdhx.kdhx .kh-steps button:hover{background:var(--kdn-surface-2,#f6f7f9)}
  :root:root .kh .kh-det2>.kdhx.kdhx.kdhx .kh-steps button:active{background:color-mix(in srgb,var(--t) 8%,var(--kdn-surface,#fff))}
  :root:root .kh .kh-det2>.kdhx.kdhx.kdhx .kh-steps button span{font-weight:600}
  :root:root .kh .kh-det2>.kdhx.kdhx.kdhx .kh-steps i{width:22px;height:22px;border:1.5px solid var(--kdn-line,#d5dae1);background:var(--kdn-surface,#fff);color:var(--kdn-muted,#8b95a1);font:700 12px/1 "Pretendard",system-ui,sans-serif;font-style:normal;font-variant-numeric:tabular-nums}
  :root:root .kh .kh-det2>.kdhx.kdhx.kdhx .kh-steps .is-done i{border-color:#13804f;background:#13804f;color:#fff}
  :root:root .kh .kh-det2>.kdhx.kdhx.kdhx .kh-steps .is-done span{color:var(--kdn-muted,#6b7684)}
  :root:root .kh .kh-det2>.kdhx.kdhx.kdhx .kh-steps .is-now{background:color-mix(in srgb,var(--t) 6%,var(--kdn-surface,#fff))}
  :root:root .kh .kh-det2>.kdhx.kdhx.kdhx .kh-steps .is-now i{border-color:var(--t);background:var(--t);color:#fff}
  :root:root .kh .kh-det2>.kdhx.kdhx.kdhx .kh-steps .is-now span{font-weight:700;color:var(--kdn-ink,#191f28)}
  :root:root .kh .kh-det2>.kdhx.kdhx.kdhx .kh-steps small{font-size:12.5px;font-weight:600;opacity:1;color:var(--kdn-muted,#8b95a1)}
  :root:root .kh .kh-det2>.kdhx.kdhx.kdhx .kh-steps .is-done small{color:#13804f}
  :root:root .kh .kh-det2>.kdhx.kdhx.kdhx .kh-steps .is-now small{padding:3px 8px;border-radius:6px;background:var(--t);color:#fff;font-weight:700}
  :root:root .kh .kh-det2>.kdhx.kdhx.kdhx .go{position:relative;height:46px;border:0;border-radius:12px;background:var(--t);color:#fff;font:700 15px "Pretendard",system-ui,sans-serif;clip-path:none;filter:none;box-shadow:0 1px 2px rgba(16,24,40,.08);transition:background-color .15s ease,transform .16s cubic-bezier(.23,1,.32,1)}
  :root:root .kh .kh-det2>.kdhx.kdhx.kdhx .go::before{display:none}
  :root:root .kh .kh-det2>.kdhx.kdhx.kdhx .go svg{transition:transform .2s cubic-bezier(.23,1,.32,1)}
  :root:root .kh .kh-det2>.kdhx.kdhx.kdhx .go:hover{background:color-mix(in srgb,var(--t) 86%,#000);color:#fff;filter:none}
  :root:root .kh .kh-det2>.kdhx.kdhx.kdhx .go:hover svg{transform:translateX(3px)}
  :root:root .kh .kh-det2>.kdhx.kdhx.kdhx .go:active{transform:scale(.98)}
  :root:root .kh .kh-det2>.kdhx.kdhx.kdhx .go:focus-visible{outline:2px solid var(--t);outline-offset:2px}
  :root:root[data-kd-ui="dark"] .kh .kh-det2>.kdhx.kdhx.kdhx{background:#14171c}
  :root:root[data-kd-ui="dark"] .kh .kh-det2>.kdhx.kdhx.kdhx .hero{background:linear-gradient(180deg,color-mix(in srgb,var(--t) 14%,#14171c),#14171c);color:#eef1f5}
  :root:root[data-kd-ui="dark"] .kh .kh-det2>.kdhx.kdhx.kdhx .chip{background:color-mix(in srgb,var(--t) 22%,#14171c);color:var(--t)}
  :root:root[data-kd-ui="dark"] .kh .kh-det2>.kdhx.kdhx.kdhx .hero h3{color:#eef1f5}
  :root:root[data-kd-ui="dark"] .kh .kh-det2>.kdhx.kdhx.kdhx .hero .sub,:root:root[data-kd-ui="dark"] .kh .kh-det2>.kdhx.kdhx.kdhx .ring text.u{color:#a3adba;fill:#a3adba}
  :root:root[data-kd-ui="dark"] .kh .kh-det2>.kdhx.kdhx.kdhx .ring .bg{stroke:color-mix(in srgb,var(--t) 22%,#14171c)}
  :root:root[data-kd-ui="dark"] .kh .kh-det2>.kdhx.kdhx.kdhx .kh-steps{border-color:#2c323b;background:#14171c}
  :root:root[data-kd-ui="dark"] .kh .kh-det2>.kdhx.kdhx.kdhx .kh-steps button{border-top-color:#2c323b;color:#c3cad4}
  :root:root[data-kd-ui="dark"] .kh .kh-det2>.kdhx.kdhx.kdhx .kh-steps button:hover{background:#1c2129}
  :root:root[data-kd-ui="dark"] .kh .kh-det2>.kdhx.kdhx.kdhx .kh-steps i{border-color:#3a414c;background:#14171c;color:#97a1ae}
  :root:root[data-kd-ui="dark"] .kh .kh-det2>.kdhx.kdhx.kdhx .kh-steps .is-now{background:color-mix(in srgb,var(--t) 12%,#14171c)}
  :root:root[data-kd-ui="dark"] .kh .kh-det2>.kdhx.kdhx.kdhx .kh-steps .is-now span{color:#eef1f5}
  :root:root[data-kd-ui="dark"] .kh .kh-det2>.kdhx.kdhx.kdhx .kh-steps .is-done i{border-color:#2f9e6a;background:#2f9e6a;color:#14171c}:root:root[data-kd-ui="dark"] .kh .kh-det2>.kdhx.kdhx.kdhx .kh-steps .is-done small{color:#5fd39a}
  :root:root[data-kd-ui="dark"] .kh .kh-det2>.kdhx.kdhx.kdhx .kh-steps .is-now small{color:#14171c}:root:root[data-kd-ui="dark"] .kh .kh-det2>.kdhx.kdhx.kdhx .kh-steps .is-now i{border-color:var(--t);background:var(--t);color:#14171c}
  :root:root[data-kd-ui="dark"] .kh .kh-det2>.kdhx.kdhx.kdhx .go{color:#14171c}:root:root[data-kd-ui="dark"] .kh .kh-det2>.kdhx.kdhx.kdhx .go:hover{background:color-mix(in srgb,var(--t) 85%,#fff);color:#14171c}
  @media (prefers-reduced-motion:reduce){:root:root .kh .kh-det2>.kdhx.kdhx.kdhx .go,:root:root .kh .kh-det2>.kdhx.kdhx.kdhx .go svg,:root:root .kh .kh-det2>.kdhx.kdhx.kdhx .kh-steps button{transition:none}:root:root .kh .kh-det2>.kdhx.kdhx.kdhx .go:hover svg{transform:none}}
  /* 성적 산출 결과 틀: 표(왼쪽, 맨 위부터) + 요약 곁 칸(오른쪽, 따라옴). 새 이름(kdr-)이라 예전 덮어쓰기 규칙과 섞이지 않아요 */
  .kgr{display:grid;grid-template-columns:minmax(0,1fr) 296px;gap:16px;align-items:start}
  .kgr-off{display:contents}
  .kgr-main{min-width:0;display:grid;gap:10px;align-content:start}
  .kgr-main>*{margin-top:0!important;margin-bottom:0!important}
  @media (max-width:1100px){.kgr{grid-template-columns:minmax(0,1fr)}.kgr-side{order:-1;position:static!important}}
  .kgr-side{position:sticky;top:76px;display:grid;gap:10px;font-family:"Pretendard",system-ui,sans-serif;font-variant-numeric:tabular-nums}
  .kgr-box{padding:12px 12px 10px;border:1px solid var(--kdn-line,#e5e8eb);border-radius:12px;background:var(--kdn-surface,#fff)}
  .kgr-box h3{display:flex;align-items:baseline;gap:6px;margin:0 0 8px;font-size:14px;font-weight:700;color:var(--kdn-ink,#191f28)}
  .kgr-box h3 small{font-size:12.5px;font-weight:600;color:var(--kdn-muted,#6b7684)}
  .kgr-cuts,.kgr-ach{list-style:none;margin:0;padding:0;display:grid;gap:2px}
  .kgr-cuts{--c0:var(--q1);--c1:var(--q2);--c2:var(--q3);--c3:var(--q4);--c4:var(--q5)}
  .kgr-cuts.is-9{--c0:var(--n1);--c1:var(--n2);--c2:var(--n3);--c3:var(--n4);--c4:var(--n5);--c5:var(--n6);--c6:var(--n7);--c7:var(--n8);--c8:var(--n9)}
  .kgr-cuts button{display:grid;grid-template-columns:24px 64px minmax(0,1fr) 52px;align-items:center;gap:8px;width:100%;height:34px;padding:0 6px;border:0;border-radius:8px;background:transparent;font:inherit;color:var(--kdn-ink);text-align:left;cursor:pointer;transition:background-color .15s}
  .kgr-cuts button:hover{background:var(--kdn-surface-2,#f6f7f9)}
  .kgr-cuts button[aria-pressed="true"]{background:color-mix(in srgb,var(--cc) 10%,var(--kdn-surface,#fff));box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--cc) 40%,transparent)}
  .kgr-cuts li{--cc:var(--c0);--bb:var(--b0)}
  .kgr-cuts li.g0{--cc:var(--c0);--bb:var(--b0,var(--c0))}.kgr-cuts li.g1{--cc:var(--c1);--bb:var(--b1,var(--c1))}.kgr-cuts li.g2{--cc:var(--c2);--bb:var(--b2,var(--c2))}.kgr-cuts li.g3{--cc:var(--c3);--bb:var(--b3,var(--c3))}.kgr-cuts li.g4{--cc:var(--c4);--bb:var(--b4,var(--c4))}.kgr-cuts li.g5{--cc:var(--c5);--bb:var(--b5,var(--c5))}.kgr-cuts li.g6{--cc:var(--c6);--bb:var(--b6,var(--c6))}.kgr-cuts li.g7{--cc:var(--c7);--bb:var(--b7,var(--c7))}.kgr-cuts li.g8{--cc:var(--c8);--bb:var(--b8,var(--c8))}
  .kgr-cuts .gd{display:grid;place-items:center;width:22px;height:22px;border-radius:6px;background:var(--cc);color:#fff;font-size:12.5px;font-weight:800}
  .kgr-cuts .cut{font-size:17px;font-weight:800;color:var(--cc);text-align:right;letter-spacing:-.01em}
  .kgr-cuts .bar,.kgr-ach .bar{height:6px;border-radius:3px;background:var(--kdn-surface-2,#eef0f3);overflow:hidden}
  .kgr-cuts .bar i,.kgr-ach .bar i{display:block;height:100%;border-radius:3px;background:var(--bb)}
  .kgr-cuts .cnt,.kgr-ach .cnt{font-size:13px;font-weight:700;color:var(--kdn-ink-soft);text-align:right;white-space:nowrap}
  .kgr-cuts .cnt small,.kgr-ach .cnt small{font-size:11.5px;font-weight:600;margin-left:1px}
  .kgr-cuts .cnt em{display:block;font-style:normal;font-size:11px;font-weight:800;line-height:1}.kgr-cuts .cnt em.over{color:#b42318}.kgr-cuts .cnt em.under{color:#2457c5}
  .kgr-ach li{display:grid;grid-template-columns:44px minmax(0,1fr) 52px;align-items:center;gap:8px;height:28px;padding:0 6px;--bb:#13804f}
  .kgr-ach b{font-size:13.5px;font-weight:800;color:var(--kdn-ink)}
  .kgr-ach li.a1{--bb:#2f9e6a}.kgr-ach li.a2{--bb:#79c29b}.kgr-ach li.a3{--bb:#e0a030}.kgr-ach li.a4{--bb:#e58a3a}.kgr-ach li.ax{--bb:#d92d3f}
  .kgr-stats{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));margin:0;border:1px solid var(--kdn-line,#e5e8eb);border-radius:10px;overflow:hidden}
  .kgr-stats>div{display:grid;gap:1px;justify-items:center;padding:6px 4px;border-left:1px solid var(--kdn-line,#e5e8eb);border-top:1px solid var(--kdn-line,#e5e8eb)}
  .kgr-stats>div:nth-child(3n+1){border-left:0}.kgr-stats>div:nth-child(-n+3){border-top:0}
  .kgr-stats dt{font-size:12px;font-weight:600;color:var(--kdn-muted,#6b7684)}
  .kgr-stats dd{margin:0;font-size:16px;font-weight:800;color:var(--kdn-ink)}.kgr-stats dd small{font-size:11.5px;font-weight:600;color:var(--kdn-muted)}
  .kgr-stats .av dd{color:#c2410c}
  /* 산출 기준(2단계): 다른 탭 크기로 — 줄 높이·글자·입력칸을 줄여요. 만점 칸은 '100'이 잘리지 않게 넓혀요 */
  html:root body .kdn-app .kdn-cc{gap:10px!important}
  html:root body .kdn-app .kdn-cc-head b{font-size:17px!important}
  html:root body .kdn-app .kdn-cc-bar{min-height:26px!important}html:root body .kdn-app .kdn-cc-bar>*{font-size:12.5px!important;min-height:26px!important}
  html:root body .kdn-app .kdn-cc-sec{padding:12px 14px!important}
  html:root body .kdn-app .kdn-cc-sec h3,html:root body .kdn-app .kdn-cc-sec header b{font-size:15px!important}
  html:root body .kdn-app .kdn-cc-sec .sum{font-size:17px!important}
  html:root body .kdn-app .teacher-grade-analyzer .kdn-cc-row{min-height:40px!important}
  html:root body .kdn-app .teacher-grade-analyzer .kdn-cc-row.is-hd{min-height:32px!important}
  html:root body .kdn-app .teacher-grade-analyzer .kdn-cc-row b,html:root body .kdn-app .teacher-grade-analyzer .kdn-cc-row .mx{font-size:14px!important}
  html:root body .kdn-app .teacher-grade-analyzer .kdn-cc-row .tag{font-size:12px!important;padding:1px 7px!important}
  html:root body .kdn-app .teacher-grade-analyzer .kdn-cc-row .kdn-cc-inp{font-size:13px!important}
  html:root body .kdn-app .teacher-grade-analyzer .kdn-cc-row .kdn-cc-inp input{height:30px!important;width:58px!important;font-size:14px!important}
  html:root body .kdn-app .teacher-grade-analyzer .kdn-cc-row .kdn-cc-max input,html:root body .kdn-app .teacher-grade-analyzer .kdn-cc-max input{width:64px!important;min-width:64px!important;height:30px!important;font-size:14px!important;text-align:center!important;padding:0 6px!important}
  html:root body .kdn-app .teacher-grade-analyzer .kdn-cc-row .kdn-cc-name,html:root body .kdn-app .teacher-grade-analyzer .kdn-cc-row .kdn-cc-name input{height:30px!important;font-size:14px!important}
  html:root body .kdn-app .teacher-grade-analyzer .kdn-cc-row .kdn-cc-x{width:26px!important;height:26px!important}
  html:root body .kdn-app .kdn-cc-add{min-height:34px!important;font-size:13px!important}
  html:root body .kdn-app .kdn-cc-opt small{font-size:13px!important}
  html:root body .kdn-app .kdn-cc-seg button{height:30px!important;padding:0 11px!important;font-size:13px!important}
  html:root body .kdn-app .kdn-cc-rule b{font-size:14px!important}html:root body .kdn-app .kdn-cc-rule span{font-size:12.5px!important}
  html:root body .kdn-app .kdn-cc-manual .tg-cut-grid input{height:34px!important;font-size:15px!important}
  html:root body .kdn-app .kdn-gate-head b,html:root body .kdn-app .kdn-gate-head h3{font-size:15px!important}
  html:root body .kdn-app .kdn-gate-steps li{padding:9px 12px!important}html:root body .kdn-app .kdn-gate-steps li b{font-size:14px!important}html:root body .kdn-app .kdn-gate-steps li small{font-size:12.5px!important}
  /* 결과 곁 칸: 등급컷·평균은 크게(한눈에 읽는 숫자) */
  .kgr{grid-template-columns:minmax(0,1fr) 320px!important}
  .kgr-box h3{font-size:15px!important}
  .kgr-cuts button{grid-template-columns:26px 78px minmax(0,1fr) 54px!important;height:42px!important}
  .kgr-cuts .gd{width:24px!important;height:24px!important;font-size:13px!important}
  .kgr-cuts .cut{font-size:17px!important}
  .kgr-cuts .cnt{font-size:14px!important}
  .kgr-stats>div{padding:8px 4px!important}
  .kgr-stats dt{font-size:12.5px!important}
  .kgr-stats dd{font-size:21px!important}
  .kgr-stats .av dd{font-size:24px!important}
  .kgr-ach li{height:32px!important}.kgr-ach b{font-size:15px!important}.kgr-ach .cnt{font-size:14px!important}
  html:root body .kdn-app .kgr-main table.teacher-grade-result-table{width:100%!important;min-width:0!important}
  .kgr-cuts-colors{--c0:var(--q1);--c1:var(--q2);--c2:var(--q3);--c3:var(--q4);--c4:var(--q5)}
  .kgr-cuts-colors.is-9{--c0:var(--n1);--c1:var(--n2);--c2:var(--n3);--c3:var(--n4);--c4:var(--n5);--c5:var(--n6);--c6:var(--n7);--c7:var(--n8);--c8:var(--n9)}
  
  .kgr-hist{position:relative;display:grid;grid-template-columns:repeat(10,minmax(0,1fr));align-items:end;gap:3px;height:120px;padding-top:16px;border-bottom:1px solid var(--kdn-line,#e5e8eb)}
  .kgr-hist .b{display:flex;flex-direction:column;justify-content:flex-end;align-items:center;height:100%;min-width:0}
  .kgr-hist .b em{font-style:normal;font-size:11.5px;font-weight:700;color:var(--kdn-ink-soft);line-height:1.3}
  .kgr-hist .b i{display:block;width:100%;min-height:2px;border-radius:3px 3px 0 0;background:var(--cx,#cfd5df)}
  .kgr-hist .g0{--cx:var(--c0)}.kgr-hist .g1{--cx:var(--c1)}.kgr-hist .g2{--cx:var(--c2)}.kgr-hist .g3{--cx:var(--c3)}.kgr-hist .g4{--cx:var(--c4)}.kgr-hist .g5{--cx:var(--c5)}.kgr-hist .g6{--cx:var(--c6)}.kgr-hist .g7{--cx:var(--c7)}.kgr-hist .g8{--cx:var(--c8)}
  .kgr-hist u{position:absolute;top:6px;bottom:0;width:0;border-left:2px dashed #c2410c;pointer-events:none}
  [data-kd-ui="dark"] .kgr-hist u{border-left-color:#ff9a63}
  .kgr-hist-ax{position:relative;height:20px;margin-top:2px;font-size:12.5px;font-weight:600;color:var(--kdn-ink-soft,#4e5968);font-variant-numeric:tabular-nums}
  .kgr-hist-ax span{position:absolute;top:4px;transform:translateX(-50%);line-height:1}
  .kgr-hist-ax span::before{content:"";position:absolute;left:50%;top:-5px;width:1px;height:4px;background:var(--kdn-line,#cfd5df)}
  .kgr-hist-ax span:first-child{transform:none}.kgr-hist-ax span:first-child::before{left:0}.kgr-hist-ax span:last-child{transform:translateX(-100%)}.kgr-hist-ax span:last-child::before{left:auto;right:0}
  .kgr-hist{border-bottom-color:var(--kdn-ink-soft,#8b95a1)!important}
  .kgr-hist .b em{font-size:12px!important;color:var(--kdn-ink,#191f28)!important}
  /* 등급 색: 한 가지 파랑의 진하기(1등급이 가장 진함) — 순서가 있는 값이라 무지개 대신 한 색 단계로 */
  :root{--q1:#d15c56;--q2:#e18344;--q3:#e1b850;--q4:#42a878;--q5:#4682cc;--qt1:#fff;--qt2:#2a1a0c;--qt3:#2a1f0a;--qt4:#0f2a1c;--qt5:#fff;--a1:var(--q1);--a2:var(--q2);--a3:var(--q3);--a4:var(--q4);--a5:var(--q5);--ax:#3d4148}
  :root[data-kd-ui="dark"]{--q1:#f28881;--q2:#f6a56d;--q3:#edce79;--q4:#73cd9f;--q5:#7aaeef;--qt1:#14171c;--qt2:#14171c;--qt3:#14171c;--qt4:#14171c;--qt5:#14171c;--a1:var(--q1);--a2:var(--q2);--a3:var(--q3);--a4:var(--q4);--a5:var(--q5);--ax:#9aa3ad}
  .kgr-cuts .gd{color:#fff}.kgr-cuts:not(.is-9) li:is(.g1,.g2,.g3) .gd{color:#2a1f0a}.kgr-cuts.is-9 li:is(.g2,.g3,.g4,.g5,.g6) .gd{color:#2a1f0a}
  :root[data-kd-ui="dark"] .kgr-cuts .gd{color:#0f1420!important}
  .kgr-cuts .cut{color:var(--kdn-ink,#191f28)!important}
  .kgr-cuts .bar i,.kgr-ach .bar i{background:var(--cc)}
  .kgr-cuts button[aria-pressed="true"]{background:var(--kdn-surface-2,#f3f5f8)!important;box-shadow:inset 0 0 0 1px var(--kdn-line,#dfe3e8)!important}
  .kgr-ach li{--cc:var(--a1)}.kgr-ach li.a1{--cc:var(--a2)}.kgr-ach li.a2{--cc:var(--a3)}.kgr-ach li.a3{--cc:var(--a4)}.kgr-ach li.a4{--cc:var(--a5)}.kgr-ach li.ax{--cc:var(--ax)}.kgr-ach li.ax{--cc:#d92d3f}
  /* 결과 표(새 UI): 숫자 열만 진하게, 나머지는 옅게. 가는 선 · 넉넉한 줄 높이 · 상태는 체크 아이콘 · 수정은 연필 */
  html:root body .kdn-app .teacher-grade-analyzer table.teacher-grade-result-table{border-color:var(--kdn-line,#e5e8eb)!important}
  html:root body .kdn-app .teacher-grade-analyzer table.teacher-grade-result-table thead th{height:38px!important;background:var(--kdn-surface,#fff)!important;color:var(--kdn-muted,#6b7684)!important;font-weight:600!important;border-bottom:1px solid var(--kdn-line,#e5e8eb)!important}
  html:root body .kdn-app .teacher-grade-analyzer table.teacher-grade-result-table thead th.score-head{color:var(--kdn-ink,#191f28)!important}
  html:root body .kdn-app .teacher-grade-analyzer table.teacher-grade-result-table :is(th,td){border-color:color-mix(in srgb,var(--kdn-line,#e5e8eb) 65%,transparent)!important}
  html:root body .kdn-app .teacher-grade-analyzer table.teacher-grade-result-table td{height:44px!important;padding-top:0!important;padding-bottom:0!important;font-weight:400!important;color:var(--kdn-ink-soft,#4e5968)!important}
  html:root body .kdn-app .teacher-grade-analyzer table.teacher-grade-result-table tbody tr:hover td{background:var(--kdn-surface-2,#f6f7f9)!important}
  html:root body .kdn-app .teacher-grade-analyzer table.teacher-grade-result-table td.student-id-cell b{font-weight:400!important;color:var(--kdn-muted,#8b95a1)!important}
  html:root body .kdn-app .teacher-grade-analyzer table.teacher-grade-result-table td.student-name-cell b{font-weight:600!important;color:var(--kdn-ink,#191f28)!important}
  html:root body .kdn-app .teacher-grade-analyzer table.teacher-grade-result-table td.score-cell b{font-weight:700!important;color:var(--kdn-ink,#191f28)!important}
  html:root body .kdn-app .teacher-grade-analyzer table.teacher-grade-result-table td.rank-cell{font-weight:500!important;color:var(--kdn-ink,#191f28)!important}
  html:root body .kdn-app .teacher-grade-analyzer table.teacher-grade-result-table td.rank-cell.is-mid{color:var(--kdn-muted,#8b95a1)!important;font-weight:400!important}
  html:root body .kdn-app .teacher-grade-analyzer table.teacher-grade-result-table td.rank-cell small{display:inline!important;margin:0 0 0 5px!important;padding:0!important;background:none!important;font-size:12px!important;font-weight:600!important;color:var(--kdn-muted,#8b95a1)!important}
  html:root body .kdn-app .kdn-gbadge{display:inline-flex!important;align-items:center;gap:6px;min-width:0!important;padding:0!important;background:none!important;font-size:13.5px!important;font-weight:600!important;color:var(--kdn-ink,#191f28)!important}
  html:root body .kdn-app .kdn-gbadge i{width:9px;height:9px;border-radius:3px;background:var(--q1)}
  html:root body .kdn-app .kdn-gbadge.g2 i{background:var(--q2)}html:root body .kdn-app .kdn-gbadge.g3 i{background:var(--q3)}html:root body .kdn-app .kdn-gbadge.g4 i{background:var(--q4)}html:root body .kdn-app .kdn-gbadge.g5 i{background:var(--q5);box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--q3) 50%,transparent)}
  html:root body .kdn-app .kgr-ok{display:inline-grid;place-items:center;color:#2f9e6a}
  html:root body .kdn-app .kgr-edit{display:inline-grid!important;place-items:center;width:30px!important;min-height:30px!important;height:30px!important;padding:0!important;border:1px solid transparent!important;border-radius:8px!important;background:transparent!important;color:var(--kdn-muted,#8b95a1)!important;transition:background-color .15s,color .15s}
  html:root body .kdn-app .kgr-edit:hover{background:var(--kdn-surface-2,#f3f5f8)!important;color:var(--kdn-ink,#191f28)!important;border-color:var(--kdn-line,#e5e8eb)!important}
  html:root body .kdn-app .kgr-edit:focus-visible{outline:2px solid #3a5f9c;outline-offset:1px}
  /* 동석차: 호박색 작은 꼬리표(석차 숫자 옆) */
  html:root body .kdn-app .teacher-grade-analyzer table.teacher-grade-result-table td.rank-cell small.kgr-tie{display:inline-flex!important;align-items:center;height:19px;margin:0 0 0 6px!important;padding:0 6px!important;border-radius:6px!important;background:#fff1d6!important;color:#8a4b00!important;font-size:11.5px!important;font-weight:700!important;vertical-align:1px}
  html:root[data-kd-ui="dark"] body .kdn-app .teacher-grade-analyzer table.teacher-grade-result-table td.rank-cell small.kgr-tie{background:#3a2c14!important;color:#f2c26b!important}
  /* 지필 결과 표: 칸 너비를 일정하게(긴 제목은 두 줄로) */
  html:root body .kdn-app .teacher-grade-analyzer table.teacher-grade-result-table.is-written{table-layout:fixed!important}
  html:root body .kdn-app .teacher-grade-analyzer table.teacher-grade-result-table thead th{white-space:normal!important;word-break:keep-all!important;line-height:1.3!important;padding-top:7px!important;padding-bottom:7px!important}
  html:root body .kdn-app .teacher-grade-analyzer table.teacher-grade-result-table.is-written th.class-head{width:62px!important}
  html:root body .kdn-app .teacher-grade-analyzer table.teacher-grade-result-table.is-written th.student-id-head{width:13%!important}
  html:root body .kdn-app .teacher-grade-analyzer table.teacher-grade-result-table.is-written th.student-name-head{width:16%!important}
  html:root body .kdn-app .teacher-grade-analyzer table.teacher-grade-result-table.is-written th.score-head{width:16%!important}
  html:root body .kdn-app .teacher-grade-analyzer table.teacher-grade-result-table.is-written th.rank-head{width:13%!important}
  html:root body .kdn-app .teacher-grade-analyzer table.teacher-grade-result-table.is-written th.grade-head{width:16%!important}
  html:root body .kdn-app .teacher-grade-analyzer table.teacher-grade-result-table.is-written th.status-head{width:13%!important}
  html:root body .kdn-app .teacher-grade-analyzer table.teacher-grade-result-table.is-written th.edit-head{width:13%!important}
  html:root body .kdn-app .teacher-grade-analyzer table.teacher-grade-result-table.is-written td{padding-left:8px!important;padding-right:8px!important}
  /* 화면별 크기 맞추기: 성적 산출 단계 띠·과목 고르기, 관리자 첫 화면 카드 숫자 */
  html:root body .kdn-app .kdn-calc-steps button{padding:8px 14px!important;grid-template-columns:26px minmax(0,1fr)!important;border-radius:12px!important}
  html:root body .kdn-app .kdn-calc-steps button>span{width:26px!important;height:26px!important;font-size:13px!important}
  html:root body .kdn-app .kdn-calc-steps button>b{font-size:14.5px!important}
  html:root body .kdn-app .kdn-calc-steps button>small{font-size:12.5px!important}
  html:root body .kdn-app .tg-subj-cur b{font-size:15px!important}
  html:root body .kdn-app .kdn-ah-card .v{font-size:20px!important;margin-top:4px!important}
  html:root body .kdn-app .kdn-ah-card{padding:12px 14px!important}
  /* 등급 색 단계(공용): --q1~5(5등급) · --n1~9(9등급) · 글자색 --qt-d(진한 칸 위)/--qt-l(옅은 칸 위) */
  :root{--n1:#bc484b;--n2:#d15d4d;--n3:#df7940;--n4:#e49839;--n5:#deba50;--n6:#8fb763;--n7:#3da97b;--n8:#0099ae;--n9:#407bc5;--qt-d:#ffffff;--qt-l:#2a1f0a}
  :root[data-kd-ui="dark"]{--n1:#eb817f;--n2:#f8907c;--n3:#fca676;--n4:#f5bb75;--n5:#eed27d;--n6:#afd28c;--n7:#79cca4;--n8:#59c2d4;--n9:#7aaeef;--qt-d:#14171c;--qt-l:#14171c}
  /* 반별 비교: 줄·글자를 다른 화면 크기로, 막대는 중립색(위 3개 반만 진하게), 등급 구성은 칸마다 인원 숫자 */
  .kdn-gr-cls-row{min-height:38px!important;padding-top:3px!important;padding-bottom:3px!important}
  .kdn-gr-cls-row .lbl b{font-size:14px!important}.kdn-gr-cls-row .lbl small{font-size:12px!important}
  .kdn-gr-cls-row .bartrack{height:22px!important}
  .kdn-gr-cls-row .bartrack .bar{background:#cdd3dc!important;color:var(--kdn-ink,#191f28)!important}
  .kdn-gr-cls-row.is-top .bartrack .bar{background:var(--q2)!important;color:#fff!important}
  :root[data-kd-ui="dark"] .kdn-gr-cls-row:not(.is-top) .bartrack .bar{background:#3a414c!important;color:#eef1f5!important}:root[data-kd-ui="dark"] .kdn-gr-cls-row.is-top .bartrack .bar{background:var(--q2)!important}:root[data-kd-ui="dark"] .kdn-gr-cls-row.is-top .bartrack .bar{color:#0f1420!important}
  .kdn-gr-cls-row .bartrack .bar b{font-size:13px!important}
  .kdn-gr-cls-row .gap{font-size:13px!important}
  :is(.kdn-gr-cls-row,.kdn-gr-cls-table) .rk.top{background:var(--q1)!important;color:#fff!important;border-color:var(--q1)!important}
  :root[data-kd-ui="dark"] :is(.kdn-gr-cls-row,.kdn-gr-cls-table) .rk.top{color:#0f1420!important}
  .kdn-gr-gcells{display:grid!important;grid-template-columns:repeat(var(--gn,5),minmax(0,1fr))!important;gap:3px!important;height:auto!important;background:none!important;border-radius:0!important;overflow:visible!important}
  .kdn-gr-gcells>span{display:grid;place-items:center;height:28px;border-radius:6px;background:color-mix(in srgb,var(--gcx) calc(12% + var(--gk,0) * 45%),var(--kdn-surface,#fff));box-shadow:inset 0 -3px 0 var(--gcx);font-size:13.5px;font-weight:800;color:var(--kdn-ink,#191f28);font-variant-numeric:tabular-nums}
  .kdn-gr-gcells>span.is-zero{background:var(--kdn-surface-2,#f3f5f8);box-shadow:none;color:var(--kdn-muted,#a0a8b3);font-weight:500}
  .kdn-gr-gcells.is-head{gap:3px}.kdn-gr-gcells.is-head em{font-style:normal;font-size:12px;font-weight:700;text-align:center;color:var(--kdn-ink-soft,#4e5968);border-bottom:2px solid var(--gcx);padding-bottom:2px}
  /* 예상 결과: 컷 숫자·성취도 막대도 같은 결로 */
  .kdn-fc2 .fc-cuts b{font-size:17px!important}
  .kdn-fc2 .fc-cuts>div{padding:8px 12px!important}
  .kdn-fc2 :is(.fc-ach span,.fc-leg i).a0{background:var(--a1)!important}.kdn-fc2 :is(.fc-ach span,.fc-leg i).a1{background:var(--a2)!important}.kdn-fc2 :is(.fc-ach span,.fc-leg i).a2{background:var(--a3)!important}.kdn-fc2 :is(.fc-ach span,.fc-leg i).a3{background:var(--a4)!important}.kdn-fc2 :is(.fc-ach span,.fc-leg i).a4{background:var(--a5)!important}.kdn-fc2 :is(.fc-ach span,.fc-leg i).ax{background:var(--ax)!important}
  .kdn-fc2 .fc-ach span:is(.a1,.a2,.a3){color:#2a1f0a!important}.kdn-fc2 .fc-ach span:is(.a0,.a4,.ax){color:#fff!important}:root[data-kd-ui="dark"] .kdn-fc2 .fc-ach span:not(.ax){color:#0f1420!important}
  .kdn-fc2 .fc-card>header{background:var(--kdn-surface,#fff)!important;border-bottom:1px solid var(--kdn-line,#e5e8eb)!important}
  .kdn-fc2 .fc-card>header h3{color:var(--kdn-ink,#191f28)!important}
  html:root body .kdn-app .kdg-sum .kdg-tile .v{font-size:22px!important}html:root body .kdn-app .kdg-sum .kdg-tile{padding:10px 14px!important}
  html:root body .kdn-app .kdg-sum .kdg-tile.is-go .meter i{background:var(--q2)!important}html:root body .kdn-app .kdg-sum .kdg-tile.is-ok .meter i{background:#2f9e6a!important}
  .kdn-fc2 .fc-cuts>div{box-shadow:inset 0 3px 0 var(--fcc,transparent)}
  .kdn-fc2 .fc-cuts>div.c0{--fcc:var(--q1)}.kdn-fc2 .fc-cuts>div.c1{--fcc:var(--q2)}.kdn-fc2 .fc-cuts>div.c2{--fcc:var(--q3)}.kdn-fc2 .fc-cuts>div.c3{--fcc:var(--q4)}.kdn-fc2 .fc-cuts>div.c4{--fcc:var(--q5)}
  .kdn-fc2 .fc-ach{margin:14px 16px 0!important;height:30px!important}
  .kdn-fc2 .fc-leg{display:flex!important;flex-wrap:wrap;gap:8px 18px!important;margin:0!important;padding:14px 16px 16px!important;font-size:13.5px!important;font-weight:600;color:var(--kdn-ink-soft,#4e5968)!important;font-variant-numeric:tabular-nums}
  .kdn-fc2 .fc-leg span{display:inline-flex;align-items:center;gap:6px}
  .kdn-fc2 .fc-leg i{width:10px!important;height:10px!important;border-radius:3px!important}
  /* 결과 '분포'·'목록' 보기: 밝은 화면에서 혼자 어두운 판이던 것을 다른 탭과 같은 흰 카드로(어두운 화면은 그대로) */
  :root:not([data-kd-ui="dark"]) .kdn-gr-dist{background:var(--kdn-surface,#fff)!important;border:1px solid var(--kdn-line,#e5e8eb);border-radius:14px;padding:18px 20px;gap:12px;color:var(--kdn-ink,#191f28)}
  :root:not([data-kd-ui="dark"]) .kdn-gr-dist-head>div:first-child>span{color:#c2410c;letter-spacing:0}
  :root:not([data-kd-ui="dark"]) .kdn-gr-dist-head>div:first-child>b{font-size:18px;font-weight:700;color:var(--kdn-ink,#191f28)}
  :root:not([data-kd-ui="dark"]) .kdn-gr-dist-head>div:first-child>small{font-size:13px;color:var(--kdn-muted,#6b7684)}
  :root:not([data-kd-ui="dark"]) .kdn-gr-legend span{color:var(--kdn-ink-soft,#4e5968)}
  :root:not([data-kd-ui="dark"]) .kdn-gr-plot>button{border:1.5px solid var(--kdn-surface,#fff)!important}
  :root:not([data-kd-ui="dark"]) .kdn-gr-plot>button.is-on,:root:not([data-kd-ui="dark"]) .kdn-gr-plot>button:hover{outline:2px solid var(--kdn-ink,#191f28)}
  :root:not([data-kd-ui="dark"]) .kdn-gr-plot .zone em{color:color-mix(in srgb,var(--zc) 75%,#000)}
  :root:not([data-kd-ui="dark"]) .kdn-gr-plot .cut{border-left-color:rgba(25,31,40,.35)}
  :root:not([data-kd-ui="dark"]) .kdn-gr-plot .cut span{background:var(--kdn-surface,#fff);border:1px solid var(--kdn-line,#e5e8eb);box-shadow:none}
  :root:not([data-kd-ui="dark"]) .kdn-gr-plot .avg{border-left-color:#c2410c}:root:not([data-kd-ui="dark"]) .kdn-gr-plot .avg span{color:#c2410c}
  :root:not([data-kd-ui="dark"]) .kdn-gr-plot .axis{border-top-color:var(--kdn-line,#d5dae1)}:root:not([data-kd-ui="dark"]) .kdn-gr-plot .axis span{color:var(--kdn-muted,#6b7684)}
  :root:not([data-kd-ui="dark"]) .kdn-gr-dist-foot>div{background:var(--kdn-surface-2,#f6f7f9)}
  :root:not([data-kd-ui="dark"]) .kdn-gr-dist-foot .tip{background:var(--kdn-surface,#fff);border:1px solid var(--kdn-line,#e5e8eb)}
  :root:not([data-kd-ui="dark"]) .kdn-gr-dist-foot .stat span{color:var(--kdn-muted,#6b7684)}:root:not([data-kd-ui="dark"]) .kdn-gr-dist-foot .stat b{font-size:20px;color:var(--kdn-ink,#191f28)}
  :root:not([data-kd-ui="dark"]) .kdn-gr-kpis>div.is-dark{background:var(--kdn-surface-2,#f6f7f9)!important}
  :root:not([data-kd-ui="dark"]) .kdn-gr-kpis>div.is-dark span{color:var(--kdn-muted,#6b7684)}:root:not([data-kd-ui="dark"]) .kdn-gr-kpis>div.is-dark b{color:var(--kdn-ink,#191f28)}:root:not([data-kd-ui="dark"]) .kdn-gr-kpis>div.is-dark small{color:var(--kdn-muted,#6b7684)}
  .kdn-gr-kpis b{font-size:22px!important}
  .kdn-gr-pos .track{background:linear-gradient(90deg,var(--q1),var(--q2) 25%,var(--q3) 50%,var(--q4) 75%,var(--q5))!important}
  .kdn-gr-cls-colhead small,.kdn-gr-cls-table small{font-size:12.5px!important}
  /* 초기화: 저장·엑셀과 떨어뜨리고 위험 버튼 모양으로 */
  html:root body .kdn-app .kgr-act-sep{display:inline-block;width:1px;height:24px;margin:0 6px 0 10px;background:var(--kd-line,#d9dee6);align-self:center}
  html:root body .kdn-app button.kgr-danger{color:#b42318!important;border:1px solid #f1c4bf!important;background:#fff7f6!important}
  html:root body .kdn-app button.kgr-danger:hover{background:#fdeceb!important;border-color:#e59b93!important}
  html:root body .kdn-app button.kgr-danger:active{transform:translateY(1px)}
  :root[data-kd-ui="dark"] body .kdn-app button.kgr-danger{color:#ff9b91!important;border-color:#6b2b27!important;background:#2a1716!important}
  :root[data-kd-ui="dark"] body .kdn-app .kgr-act-sep{background:#3a414b}
  /* 요약 곁 칸 접기 */
  html:root body .kdn-app .kgr.is-folded{grid-template-columns:minmax(0,1fr)!important}
  /* 요약을 접었을 때 학기말 표가 가로 스크롤 없이 한 화면에 들어오게: 칸 좌우 여백만 줄임 */
  html:root body .kdn-app .kgr.is-folded table.teacher-grade-result-table :is(th,td){padding-left:6px!important;padding-right:6px!important}
  html:root body .kdn-app .kgr.is-folded table.teacher-grade-result-table .student-name-cell{min-width:0!important}
  html:root body .kdn-app .kgr.is-folded>.kgr-side{order:-1;position:static!important;display:flex;align-items:center;gap:10px 14px;flex-wrap:wrap;padding:8px 10px 8px 14px;border:1px solid var(--kdn-line,#e5e8eb);border-radius:12px;background:var(--kdn-surface,#fff)}
  /* 접힌 요약 띠: 표 위에서 바로 보이게 평균·최고·최저 + 분포 막대 + 성취도 + 등급컷 */
  html:root body .kdn-app .kgr.is-folded>.kgr-side{display:grid!important;grid-template-columns:auto minmax(150px,240px) minmax(180px,1fr) auto;grid-template-areas:"st hi ac un" "sh sc sc sc";align-items:center;gap:12px 20px;padding:14px 16px!important}
  html:root body .kdn-app .kgr.is-folded>.kgr-side>.kgr-band-stats{grid-area:st}
  html:root body .kdn-app .kgr.is-folded>.kgr-side>.is-hist{grid-area:hi}
  html:root body .kdn-app .kgr.is-folded>.kgr-side>.is-ach{grid-area:ac}
  html:root body .kdn-app .kgr.is-folded>.kgr-side>.kgr-unfold{grid-area:un;justify-self:end}
  html:root body .kdn-app .kgr.is-folded>.kgr-side>.kgr-strip-h{grid-area:sh;align-self:stretch;display:flex;align-items:center;padding-top:12px;border-top:1px solid var(--kdn-line,#e5e8eb)}
  html:root body .kdn-app .kgr.is-folded>.kgr-side>:is(.kgr-strip,.kgr-empty){padding-top:12px;margin-left:-20px;padding-left:20px;border-top:1px solid var(--kdn-line,#e5e8eb)}
  html:root body .kdn-app .kgr.is-folded>.kgr-side>.kgr-strip,html:root body .kdn-app .kgr.is-folded>.kgr-side>.kgr-empty{grid-area:sc}
  @media (max-width:900px){html:root body .kdn-app .kgr.is-folded>.kgr-side{grid-template-columns:1fr auto;grid-template-areas:"st un" "hi hi" "ac ac" "sh sh" "sc sc"}}
  html:root body .kdn-app .kgr-band-stats{display:flex;gap:0;margin:0}
  html:root body .kdn-app .kgr-band-stats>div{display:grid;gap:2px;padding:0 16px;border-left:1px solid var(--kdn-line,#e5e8eb);text-align:center}
  html:root body .kdn-app .kgr-band-stats>div:first-child{padding-left:0;border-left:0}
  html:root body .kdn-app .kgr-band-stats dt{font-size:13px;font-weight:600;color:var(--kdn-muted,#6b7684)}
  html:root body .kdn-app .kgr-band-stats dd{margin:0;font-size:20px;font-weight:800;line-height:1.1;color:var(--kdn-ink,#191f28);font-variant-numeric:tabular-nums}
  html:root body .kdn-app .kgr-band-stats .av dd{font-size:24px;color:#c2410c}
  html:root body .kdn-app .kgr-band-stats dd small{font-size:13px;font-weight:600;color:var(--kdn-muted,#6b7684)}
  /* 요약 띠 구역 나누기: 숫자 | 점수 분포 | 성취도 — 구역마다 이름표와 세로 구분선 */
  html:root body .kdn-app .kgr-band-fig{display:grid;gap:6px;margin:0;padding-left:20px;border-left:1px solid var(--kdn-line,#e5e8eb);align-self:stretch;align-content:start;grid-auto-rows:min-content}
  html:root body .kdn-app .kgr-band-fig.is-ach .kgr-band-ach{margin-top:10px}
  html:root body .kdn-app .kgr-band-fig figcaption{font-size:13px;font-weight:700;color:var(--kdn-muted,#6b7684);line-height:1}
  html:root body .kdn-app .kgr-band-fig.is-hist figcaption{color:#46557a}
  html:root body .kdn-app .kgr-band-fig.is-ach figcaption{color:#13804f}
  html:root body .kdn-app .kgr-band-axis{display:flex;justify-content:space-between;margin-top:-3px;font-size:12px;font-weight:600;color:var(--kdn-muted,#8b95a1);font-variant-numeric:tabular-nums;line-height:1}
  html:root body .kdn-app .kgr-band-fig .kgr-band-hist{height:40px}
  :root[data-kd-ui="dark"] body .kdn-app .kgr-band-fig.is-hist figcaption{color:#aab8d6!important}
  :root[data-kd-ui="dark"] body .kdn-app .kgr-band-fig.is-ach figcaption{color:#5fd39a!important}
  html:root body .kdn-app .kgr-band-hist{display:flex;align-items:flex-end;gap:3px;height:46px;padding-bottom:2px;border-bottom:1px solid var(--kdn-line,#e5e8eb)}
  html:root body .kdn-app .kgr-band-hist i{flex:1;border-radius:3px 3px 0 0;background:#7c8db0}
  html:root body .kdn-app .kgr-band-ach{display:flex;height:28px;border-radius:8px;overflow:hidden;gap:2px}
  html:root body .kdn-app .kgr-band-ach span{display:flex;align-items:center;justify-content:center;gap:4px;min-width:4px;font-size:13px;font-weight:800;color:#fff;background:#13804f}
  html:root body .kdn-app .kgr-band-ach span small{font-size:12px;font-weight:700;opacity:.85;font-variant-numeric:tabular-nums}
  html:root body .kdn-app .kgr-band-ach .a1{background:#2f9e6a}html:root body .kdn-app .kgr-band-ach .a2{background:#79c29b;color:#0b3d24}html:root body .kdn-app .kgr-band-ach .a3{background:#e0a030;color:#3d2a00}html:root body .kdn-app .kgr-band-ach .a4{background:#e58a3a}html:root body .kdn-app .kgr-band-ach .ax{background:#d92d3f}
  :root[data-kd-ui="dark"] body .kdn-app .kgr-band-stats .av dd{color:#ff9a63!important}
  :root[data-kd-ui="dark"] body .kdn-app .kgr-band-hist i{background:#8597bd!important}
  /* 학기말 표: 지필 점수는 또렷하게, 최종(환산점수)은 가장 눈에 띄게 */
  html:root body .kdn-app .teacher-grade-analyzer table.teacher-grade-result-table td.score-cell.is-w{font-size:15px!important;font-weight:600!important;color:var(--kdn-ink,#191f28)!important;font-variant-numeric:tabular-nums}
  html:root body .kdn-app .teacher-grade-analyzer table.teacher-grade-result-table td.score-cell.is-raw{font-size:14px!important;color:var(--kdn-ink-soft,#4e5968)!important}
  html:root body .kdn-app .teacher-grade-analyzer table.teacher-grade-result-table td.score-cell.is-final{background:color-mix(in srgb,#d9561a 7%,var(--kdn-surface,#fff))!important}
  html:root body .kdn-app .teacher-grade-analyzer table.teacher-grade-result-table td.score-cell.is-final b{font-size:17px!important;font-weight:800!important;color:#b5410f!important}
  html:root body .kdn-app .teacher-grade-analyzer table.teacher-grade-result-table th.score-head.is-final{background:color-mix(in srgb,#d9561a 14%,var(--kdn-surface,#fff))!important;color:#9a3d0a!important}
  html:root body .kdn-app .teacher-grade-analyzer table.teacher-grade-result-table th.performance-score-head{color:#13804f!important}
  html:root body .kdn-app .teacher-grade-analyzer table.teacher-grade-result-table td.performance-score-cell>b{font-size:15px!important;font-weight:700!important}
  :root[data-kd-ui="dark"] body .kdn-app .teacher-grade-analyzer table.teacher-grade-result-table td.score-cell.is-w{color:#e6e8eb!important}
  :root[data-kd-ui="dark"] body .kdn-app .teacher-grade-analyzer table.teacher-grade-result-table td.score-cell.is-final{background:rgba(255,154,99,.08)!important}
  :root[data-kd-ui="dark"] body .kdn-app .teacher-grade-analyzer table.teacher-grade-result-table td.score-cell.is-final b{color:#ffb27a!important}
  :root[data-kd-ui="dark"] body .kdn-app .teacher-grade-analyzer table.teacher-grade-result-table th.score-head.is-final{background:rgba(255,154,99,.14)!important;color:#ffb27a!important}
  :root[data-kd-ui="dark"] body .kdn-app .teacher-grade-analyzer table.teacher-grade-result-table th.performance-score-head{color:#5fd39a!important}
  html:root body .kdn-app .tg-cut-warn{display:flex;align-items:center;gap:6px;margin-top:8px;padding:7px 10px;border:1px solid #f2c46b;border-radius:8px;background:#fff6e0;color:#8a5a00;font-size:13.5px;font-weight:700;line-height:1.4}
  html:root body .kdn-app .tg-cut-warn svg{flex:none}
  html:root body .kdn-app .kgr.is-folded>.kgr-side>.kgr-band-warn{grid-column:1/-1;margin:0}
  :root[data-kd-ui="dark"] body .kdn-app .tg-cut-warn{background:rgba(242,180,60,.12)!important;border-color:rgba(242,180,60,.4)!important;color:#f5c76a!important}
  /* 석차: 회색·보통 굵기라 묻히던 것을 환산점수와 같은 결과 묶음으로 또렷하게 */
  html:root body .kdn-app .teacher-grade-analyzer table.teacher-grade-result-table td.rank-cell,html:root body .kdn-app .teacher-grade-analyzer table.teacher-grade-result-table td.rank-cell.is-mid{font-size:16px!important;font-weight:800!important;color:var(--kdn-ink,#191f28)!important;background:color-mix(in srgb,#d9561a 4%,var(--kdn-surface,#fff))!important;font-variant-numeric:tabular-nums}
  :root[data-kd-ui="dark"] body .kdn-app .teacher-grade-analyzer table.teacher-grade-result-table td.rank-cell{color:#f2f4f6!important;background:rgba(255,154,99,.05)!important}
  html:root body .kdn-app .kgr-strip-h{font-size:13.5px;font-weight:700;color:var(--kdn-ink,#191f28);white-space:nowrap}
  html:root body .kdn-app .kgr-strip{display:flex;flex-wrap:wrap;gap:6px;margin:0;padding:0;list-style:none}
  html:root body .kdn-app .kgr-strip button{display:inline-flex;align-items:center;gap:6px;height:32px;padding:0 10px 0 5px;border:1px solid var(--kdn-line,#e5e8eb);border-radius:8px;background:transparent;color:var(--kdn-ink,#191f28);font:inherit;cursor:pointer}
  html:root body .kdn-app .kgr-strip button:hover{background:#f2f4f6}
  html:root body .kdn-app .kgr-strip button[aria-pressed="true"]{border-color:#191f28;box-shadow:inset 0 0 0 1px #191f28}
  html:root body .kdn-app .kgr-strip .gd{display:grid;place-items:center;width:22px;height:22px;border-radius:6px;font-size:12.5px;font-weight:800}
  html:root body .kdn-app .kgr-strip b{font-size:15px;font-weight:800;font-variant-numeric:tabular-nums}
  html:root body .kdn-app .kgr-strip small{font-size:12.5px;color:#6b7684;font-variant-numeric:tabular-nums}
  html:root body .kdn-app .kgr-fold,html:root body .kdn-app .kgr-unfold{justify-self:end;display:inline-flex;align-items:center;gap:5px;height:30px;padding:0 11px;border:1px solid var(--kdn-line,#e5e8eb);border-radius:8px;background:var(--kdn-surface,#fff);color:#4e5968;font:inherit;font-size:13px;font-weight:600;cursor:pointer;white-space:nowrap}
  html:root body .kdn-app .kgr-unfold{margin-left:auto}
  html:root body .kdn-app .kgr-fold:hover,html:root body .kdn-app .kgr-unfold:hover{background:#f2f4f6;color:#191f28}
  html:root body .kdn-app .kgr-fold:active,html:root body .kdn-app .kgr-unfold:active,html:root body .kdn-app .kgr-strip button:active{transform:translateY(1px)}
  :root[data-kd-ui="dark"] body .kdn-app .kgr-fold,:root[data-kd-ui="dark"] body .kdn-app .kgr-unfold{background:#1b1f25;border-color:#323843;color:#c3cad3}
  :root[data-kd-ui="dark"] body .kdn-app .kgr-fold:hover,:root[data-kd-ui="dark"] body .kdn-app .kgr-unfold:hover,:root[data-kd-ui="dark"] body .kdn-app .kgr-strip button:hover{background:#242a32;color:#fff}
  :root[data-kd-ui="dark"] body .kdn-app .kgr-strip small{color:#9aa3ad}
  :root[data-kd-ui="dark"] body .kdn-app .kgr-strip button[aria-pressed="true"]{border-color:#e6e8eb;box-shadow:inset 0 0 0 1px #e6e8eb}
  /* 단계 띠 통일: 성적 산출 단계 띠를 최성보 단계 띠와 같은 높이·칸 모양으로 */
  html:root body .kdn-app .kdn-calc-steps{padding:0!important;gap:0!important;overflow:hidden}
  html:root body .kdn-app .kdn-calc-steps>button{min-height:64px!important;padding:12px 14px!important;border-radius:0!important;border:0!important;border-left:1px solid var(--kdn-line,#e5e8eb)!important}
  html:root body .kdn-app .kdn-calc-steps>button:first-child{border-left:0!important}
  html:root body .kdn-app .kdn-calc-steps>button.is-active{box-shadow:inset 0 -3px 0 #cf4a12!important}
  :root[data-kd-ui="dark"] body .kdn-app .kdn-calc-steps>button{border-left-color:#323843!important}
  :root[data-kd-ui="dark"] body .kdn-app .kdn-calc-steps>button.is-active{box-shadow:inset 0 -3px 0 #ff8a4c!important}
  /* 다른 성적 화면도 성적 산출 등급 색으로: 학생 열지도·분포 막대·등급 시뮬레이터 */
  html:root body .kdn-gi-cell.l1,html:root body .kdn-gh-chip.l1{background:var(--q1);color:var(--qt1)}
  html:root body .kdn-gi-cell.l2,html:root body .kdn-gh-chip.l2{background:var(--q2);color:var(--qt2)}
  html:root body .kdn-gi-cell.l3,html:root body .kdn-gh-chip.l3{background:var(--q3);color:var(--qt3)}
  html:root body .kdn-gi-cell.l4,html:root body .kdn-gh-chip.l4{background:var(--q4);color:var(--qt4)}
  html:root body .kdn-gi-cell.l5,html:root body .kdn-gh-chip.l5{background:var(--q5);color:var(--qt5)}
  html:root body .kdn-sim-grades button.is-on.g1{background:var(--q1)!important;color:var(--qt1)!important}
  html:root body .kdn-sim-grades button.is-on.g2{background:var(--q2)!important;color:var(--qt2)!important}
  html:root body .kdn-sim-grades button.is-on.g3{background:var(--q3)!important;color:var(--qt3)!important}
  html:root body .kdn-sim-grades button.is-on.g4{background:var(--q4)!important;color:var(--qt4)!important}
  html:root body .kdn-sim-grades button.is-on.g5{background:var(--q5)!important;color:var(--qt5)!important}
  html:root body .kdn-sim-grades.is-9 button.is-on.g1{background:var(--n1)!important;color:var(--qt-d)!important}
  html:root body .kdn-sim-grades.is-9 button.is-on.g2{background:var(--n2)!important;color:var(--qt-l)!important}
  html:root body .kdn-sim-grades.is-9 button.is-on.g3{background:var(--n3)!important;color:var(--qt-l)!important}
  html:root body .kdn-sim-grades.is-9 button.is-on.g4{background:var(--n4)!important;color:var(--qt-l)!important}
  html:root body .kdn-sim-grades.is-9 button.is-on.g5{background:var(--n5)!important;color:var(--qt-l)!important}
  html:root body .kdn-sim-grades.is-9 button.is-on.g6{background:var(--n6)!important;color:var(--qt-l)!important}
  html:root body .kdn-sim-grades.is-9 button.is-on.g7{background:var(--n7)!important;color:var(--qt-d)!important}
  html:root body .kdn-sim-grades.is-9 button.is-on.g8{background:var(--n8)!important;color:var(--qt-d)!important}
  html:root body .kdn-sim-grades.is-9 button.is-on.g9{background:var(--n9)!important;color:var(--qt-d)!important}
  /* 업데이트 안내: 화면별로 묶고, 줄을 누르면 자세히 */
  html:root body .kdn-patch-list section{gap:8px}
  html:root body .kdn-patch-list section>b{display:flex;align-items:baseline;gap:6px;font-size:14.5px}
  html:root body .kdn-patch-list section>b small{font-size:12.5px;font-weight:600;color:var(--kdn-muted,#6b7684)}
  html:root body .kdn-patch-list section>ul{list-style:none;padding:0;gap:2px}
  html:root body .kdn-patch-list details summary{display:flex;align-items:center;gap:8px;min-height:30px;padding:3px 8px;border-radius:8px;font-size:14px;font-weight:600;color:var(--kdn-ink,#191f28);cursor:pointer;list-style:none}
  html:root body .kdn-patch-list details summary::-webkit-details-marker{display:none}
  html:root body .kdn-patch-list details summary::before{content:"";flex:none;width:6px;height:6px;border-right:1.5px solid currentColor;border-bottom:1.5px solid currentColor;transform:rotate(-45deg);opacity:.55;transition:transform .15s ease-out}
  html:root body .kdn-patch-list details[open] summary::before{transform:rotate(45deg)}
  html:root body .kdn-patch-list details summary:hover{background:color-mix(in srgb,var(--kdn-ink,#191f28) 6%,transparent)}
  html:root body .kdn-patch-list details ul{margin:2px 0 8px;padding-left:30px;display:grid;gap:5px}
  html:root body .kdn-patch-tip{font-size:12.5px;color:var(--kdn-muted,#6b7684)}
  @media (prefers-reduced-motion:reduce){html:root body .kdn-patch-list details summary::before{transition:none}}
  /* 밝은 화면 제목 띠: 흰 판 대신 주황→흰→하늘로 은은하게 흐르는 띠(다크의 그라데이션 띠와 짝) */
  :root:not([data-kd-ui="dark"]) body .kdn-app :is(.kho-top,.teacher-grade-hero,.minimum-hero){padding:12px 16px 12px 20px!important;border:1px solid color-mix(in srgb,#e2531a 16%,#e5e8eb)!important;border-radius:16px!important;background:radial-gradient(420px 160px at 0% 0%,color-mix(in srgb,#ff8a4c 20%,transparent),transparent 70%),radial-gradient(520px 200px at 100% 100%,color-mix(in srgb,#4f8df7 16%,transparent),transparent 70%),linear-gradient(100deg,#fff8f3,#ffffff 50%,#f3f7ff)!important;box-shadow:0 1px 2px rgba(25,31,40,.04)!important}
  /* 밝은 화면 카드 머리(DetailHero): 흰 판 대신 다크처럼 진한 그라데이션 띠로 대비를 줘요(최성보 띠와 같은 결) */
  :root:not([data-kd-ui="dark"]) body .kdhx:not(.kdb-p):not(.kh-det2>.kdhx)>.hero{background:radial-gradient(520px 220px at 100% 0%,color-mix(in srgb,var(--t,#0e7c86) 55%,transparent),transparent 72%),linear-gradient(120deg,color-mix(in srgb,var(--t,#0e7c86) 30%,#161a21),#1d2027 70%)!important;border-bottom:0!important;color:#eef3f3!important}
  :root:not([data-kd-ui="dark"]) body .kdhx:not(.kdb-p):not(.kh-det2>.kdhx)>.hero :is(.tx b,.tx h2,.tx h3,.tx strong,.ttl,.title){color:#fff!important}
  :root:not([data-kd-ui="dark"]) body .kdhx:not(.kdb-p):not(.kh-det2>.kdhx)>.hero .sub{color:rgba(238,243,243,.78)!important}
  :root:not([data-kd-ui="dark"]) body .kdhx:not(.kdb-p):not(.kh-det2>.kdhx)>.hero .chip{background:color-mix(in srgb,var(--t,#0e7c86) 40%,transparent)!important;color:#fff!important;border-color:color-mix(in srgb,var(--t,#0e7c86) 70%,#fff)!important}
  :root:not([data-kd-ui="dark"]) body .kdhx:not(.kdb-p):not(.kh-det2>.kdhx)>.hero .ring .bg{stroke:rgba(255,255,255,.18)!important}
  :root:not([data-kd-ui="dark"]) body .kdhx:not(.kdb-p):not(.kh-det2>.kdhx)>.hero .ring .fg{stroke:color-mix(in srgb,var(--t,#0e7c86) 60%,#fff)!important}
  :root:not([data-kd-ui="dark"]) body .kdhx:not(.kdb-p):not(.kh-det2>.kdhx)>.hero .ring text{fill:#fff!important}
  /* 예상 결과: 컷 선·컷 점수 꼬리표·등급별 인원 */
  html:root body .kdn-fc2 .fc-hist .fc-gl{stroke:var(--kdn-line,#e3e7ee);stroke-dasharray:2 4}
  html:root body .kdn-fc2 .fc-hist .fc-now{fill:#d7dce5}
  :root[data-kd-ui="dark"] body .kdn-fc2 .fc-hist .fc-now{fill:rgba(255,255,255,.14)!important}
  html:root body .kdn-fc2 .fc-hist .fc-cl{stroke-width:1.5;stroke-dasharray:5 4}
  html:root body .kdn-fc2 .fc-hist .fc-zg{font-size:13px;font-weight:800;paint-order:stroke;stroke:var(--kdn-surface,#fff);stroke-width:3px}
  html:root body .kdn-fc2 .fc-hist .fc-zn{font-size:19px;font-weight:800;fill:var(--kdn-ink,#191f28);font-variant-numeric:tabular-nums}
  html:root body .kdn-fc2 .fc-hist .fc-zu{font-size:13px;font-weight:600;fill:var(--kdn-muted,#5f6878)}
  html:root body .kdn-fc2 .fc-hist .fc-cv{font-size:12.5px;font-weight:800;font-variant-numeric:tabular-nums}
  :root[data-kd-ui="dark"] body .kdn-fc2 .fc-hist .fc-zn{fill:#eef1f6!important}
  html:root body .kdn-fc2 .fc-cuts{margin-top:6px!important}
  html:root body .kdn-fc2 .fc-cuts>div{gap:4px!important;padding:10px 12px!important;background:linear-gradient(180deg,color-mix(in srgb,var(--fcc,transparent) 16%,transparent),transparent 78%)!important}
  html:root body .kdn-fc2 .fc-cuts>div>span{display:flex;align-items:baseline;justify-content:space-between;gap:6px}
  html:root body .kdn-fc2 .fc-cuts>div>span i{font-style:normal;font-size:13px;font-weight:800;color:color-mix(in srgb,var(--fcc,#5f6878) 72%,var(--kdn-ink,#191f28))}
  html:root body .kdn-fc2 .fc-cuts>div>span strong{font-size:20px;font-weight:800;color:var(--kdn-ink,#191f28);font-variant-numeric:tabular-nums}
  html:root body .kdn-fc2 .fc-cuts>div>span strong small{margin-left:1px;font-size:13px;font-weight:600;color:var(--kdn-muted,#5f6878)}
  html:root body .kdn-fc2 .fc-cuts>div>b{font-size:15px!important;font-weight:700!important;color:var(--kdn-ink-soft,#4e5968)!important;font-variant-numeric:tabular-nums}
  html:root body .kdn-fc2 .fc-cuts>div>b small{margin-left:2px;font-size:13px;color:var(--kdn-muted,#5f6878)}
  :root[data-kd-ui="dark"] body .kdn-fc2 .fc-cuts>div>span i{color:color-mix(in srgb,var(--fcc,#aab2c0) 80%,#fff)!important}
  :root[data-kd-ui="dark"] body .kdn-fc2 .fc-cuts>div>span strong{color:#eef1f6!important}
  html:root body .kdn-fc2 .fc-cuts.is-9>div.c0{--fcc:var(--n1)}html:root body .kdn-fc2 .fc-cuts.is-9>div.c1{--fcc:var(--n2)}html:root body .kdn-fc2 .fc-cuts.is-9>div.c2{--fcc:var(--n3)}html:root body .kdn-fc2 .fc-cuts.is-9>div.c3{--fcc:var(--n4)}html:root body .kdn-fc2 .fc-cuts.is-9>div.c4{--fcc:var(--n5)}html:root body .kdn-fc2 .fc-cuts.is-9>div.c5{--fcc:var(--n6)}html:root body .kdn-fc2 .fc-cuts.is-9>div.c6{--fcc:var(--n7)}html:root body .kdn-fc2 .fc-cuts.is-9>div.c7{--fcc:var(--n8)}html:root body .kdn-fc2 .fc-cuts.is-9>div.c8{--fcc:var(--n9)}
  html:root body .kdn-fc2 .fc-ach span{background-image:linear-gradient(180deg,rgba(255,255,255,.22),rgba(255,255,255,0) 70%)}
  html:root body .kdn-fc2 .fc-leg span b{font-weight:800;color:var(--kdn-ink,#191f28)}
  html:root body .kdn-fc2 .fc-leg span em{font-style:normal;font-weight:600;color:var(--kdn-muted,#5f6878)}
  html:root body .kdn-fc2 .fc-leg span strong{margin-left:4px;font-weight:800;color:var(--kdn-ink,#191f28)}
  html:root body .kdn-fc2 .fc-leg span small{font-size:13px;font-weight:600;color:var(--kdn-muted,#5f6878)}
  :root[data-kd-ui="dark"] body .kdn-fc2 .fc-leg span :is(b,strong){color:#eef1f6!important}
  html:root body .kdn-fc2 .fc-hist .fc-brk{fill:none;stroke:var(--kdn-muted,#5f6878);stroke-width:1.5}
  html:root body .kdn-fc2 .fc-achtab{width:calc(100% - 32px);margin:12px 16px 16px;border-collapse:collapse;table-layout:fixed;font-size:13.5px;font-variant-numeric:tabular-nums}
  html:root body .kdn-fc2 .fc-achtab :is(th,td){padding:7px 6px;border:1px solid var(--kdn-line,#e3e7ee);text-align:center;color:var(--kdn-ink-soft,#4e5968);white-space:nowrap}
  html:root body .kdn-fc2 .fc-achtab th{font-weight:800;color:var(--kdn-ink,#191f28)}
  html:root body .kdn-fc2 .fc-achtab tbody th{width:64px;background:var(--kdn-soft,#f6f7f9);font-weight:700;color:var(--kdn-muted,#5f6878)}
  html:root body .kdn-fc2 .fc-achtab thead th:first-child{width:64px;background:var(--kdn-soft,#f6f7f9);color:var(--kdn-muted,#5f6878);font-weight:700}
  html:root body .kdn-fc2 .fc-achtab thead th.a0{--ac:var(--a1)}html:root body .kdn-fc2 .fc-achtab thead th.a1{--ac:var(--a2)}html:root body .kdn-fc2 .fc-achtab thead th.a2{--ac:var(--a3)}html:root body .kdn-fc2 .fc-achtab thead th.a3{--ac:var(--a4)}html:root body .kdn-fc2 .fc-achtab thead th.a4{--ac:var(--a5)}html:root body .kdn-fc2 .fc-achtab thead th.ax{--ac:var(--ax)}
  html:root body .kdn-fc2 .fc-achtab thead th[class]{background:linear-gradient(180deg,color-mix(in srgb,var(--ac) 30%,transparent),color-mix(in srgb,var(--ac) 12%,transparent));box-shadow:inset 0 3px 0 var(--ac)}
  html:root body .kdn-fc2 .fc-achtab td{background:transparent!important}
  html:root body .kdn-fc2 .fc-achtab td b{font-weight:800;color:var(--kdn-ink,#191f28)}
  :root[data-kd-ui="dark"] body .kdn-fc2 .fc-achtab :is(th,td){border-color:rgba(255,255,255,.1)!important}
  :root[data-kd-ui="dark"] body .kdn-fc2 .fc-achtab :is(thead th,td b){color:#eef1f6!important}
  :root[data-kd-ui="dark"] body .kdn-fc2 .fc-achtab :is(tbody th,thead th:first-child){background:rgba(255,255,255,.04)!important}
  /* 과목 고르기 창 */
  html:root body .kdn-app .tg-subj-pop{gap:0!important;padding:0!important;border-radius:16px!important;overflow:auto;box-shadow:0 18px 44px rgba(20,28,45,.2),0 2px 6px rgba(20,28,45,.06)!important}
  html:root body .kdn-app .tg-subj-pop>.tg-pop-legend{display:flex!important;align-items:center;gap:12px!important;padding:12px 16px!important;font-size:13px!important;font-weight:700!important;color:var(--kdn-muted,#5f6878)!important;background:linear-gradient(100deg,color-mix(in srgb,var(--kdn-accent,#e8590c) 13%,var(--kdn-surface,#fff)),var(--kdn-surface,#fff) 55%,color-mix(in srgb,#4f7fae 12%,var(--kdn-surface,#fff)))!important;border-bottom:1px solid var(--kdn-line,#e3e7ee)}
  html:root body .kdn-app .tg-subj-pop .tg-pop-title{margin-right:auto;font-size:15px;font-weight:800;color:var(--kdn-ink,#191f28)}
  html:root body .kdn-app .tg-subj-pop .tg-pop-start{display:flex;gap:8px;align-items:stretch;padding:12px 16px}
  html:root body .kdn-app .tg-subj-pop .tg-pop-start>:first-child{flex:1 1 auto;min-width:0}
  html:root body .kdn-app .tg-subj-pop .tg-pop-start>button{flex:0 0 auto;min-height:40px;padding:0 16px!important;border-radius:10px!important;border:0!important;background:var(--kdn-accent,#e8590c)!important;color:#fff!important;font-size:14px!important;font-weight:800!important;cursor:pointer;transition:filter .15s ease,transform .1s ease}
  html:root body .kdn-app .tg-subj-pop .tg-pop-start>button:hover:not(:disabled){filter:brightness(1.06)}
  html:root body .kdn-app .tg-subj-pop .tg-pop-start>button:active:not(:disabled){transform:scale(.97)}
  html:root body .kdn-app .tg-subj-pop .tg-pop-start>button:disabled{background:var(--kdn-surface-2,#eef1f5)!important;color:var(--kdn-muted,#5f6878)!important;cursor:not-allowed}
  html:root body .kdn-app .tg-subj-pop .tg-ws-tabs{gap:8px!important;padding:12px 16px 16px!important;background:var(--kdn-surface-2,#f6f7f9)}
  html:root body .kdn-app .tg-subj-pop .tg-ws-tabs-label{display:flex;align-items:center;gap:6px;font-size:13px!important;font-weight:800!important;color:var(--kdn-ink-soft,#4e5968)}
  html:root body .kdn-app .tg-subj-pop .tg-ws-tabs-label em{min-width:20px;padding:0 6px;border-radius:999px;background:var(--kdn-surface,#fff);border:1px solid var(--kdn-line,#e3e7ee);font-style:normal;font-size:12.5px;text-align:center;font-variant-numeric:tabular-nums}
  html:root body .kdn-app .tg-subj-pop .tg-ws-tab{position:relative;min-height:52px!important;padding:6px 8px 6px 6px!important;border:1px solid var(--kdn-line,#e3e7ee)!important;border-radius:12px!important;background:var(--kdn-surface,#fff)!important;transition:border-color .15s ease,box-shadow .15s ease,transform .15s ease}
  html:root body .kdn-app .tg-subj-pop .tg-ws-tab:hover{border-color:color-mix(in srgb,var(--kdn-accent,#e8590c) 45%,var(--kdn-line,#e3e7ee))!important;box-shadow:0 4px 12px rgba(20,28,45,.08)!important;transform:translateY(-1px)}
  html:root body .kdn-app .tg-subj-pop .tg-ws-tab.is-on{border-color:var(--kdn-accent,#e8590c)!important;background:linear-gradient(100deg,color-mix(in srgb,var(--kdn-accent,#e8590c) 14%,var(--kdn-surface,#fff)),var(--kdn-surface,#fff) 80%)!important;box-shadow:inset 3px 0 0 var(--kdn-accent,#e8590c)!important}
  html:root body .kdn-app .tg-subj-pop .tg-ws-open{display:grid!important;grid-template-columns:34px minmax(0,1fr);grid-template-rows:auto auto;column-gap:10px;align-items:center;text-align:left}
  html:root body .kdn-app .tg-subj-pop .tg-ws-ini{grid-row:1/3;display:grid;place-items:center;width:34px;height:34px;border-radius:9px;background:var(--kdn-surface-2,#eef1f5);color:var(--kdn-ink-soft,#4e5968);font-style:normal;font-size:14px;font-weight:800}
  html:root body .kdn-app .tg-subj-pop .tg-ws-open b{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  html:root body .kdn-app .tg-subj-pop .tg-ws-open small{color:var(--kdn-muted,#5f6878);font-variant-numeric:tabular-nums}
  html:root body .kdn-app .tg-subj-pop .tg-ws-badges{display:flex;flex-direction:column;gap:3px;align-items:stretch}
  html:root body .kdn-app .tg-subj-pop .tg-ws-badge{justify-content:center;height:20px!important;padding:0 8px!important;border-radius:999px!important;font-size:12.5px!important}
  html:root body .kdn-app .tg-subj-pop .tg-ws-badge::before{display:none}
  html:root body .kdn-app .tg-subj-pop .tg-ws-badge.is-local{background:color-mix(in srgb,#d58f54 18%,transparent)!important;color:#9a4f14!important}
  html:root body .kdn-app .tg-subj-pop .tg-ws-badge.is-shared{background:color-mix(in srgb,#4f7fae 18%,transparent)!important;color:#2f5f8f!important}
  :root[data-kd-ui="dark"] body .kdn-app .tg-subj-pop>.tg-pop-legend{background:linear-gradient(100deg,rgba(232,89,12,.2),transparent 55%,rgba(79,127,174,.2))!important;border-color:rgba(255,255,255,.08)!important}
  :root[data-kd-ui="dark"] body .kdn-app .tg-subj-pop .tg-pop-title{color:#eef1f6!important}
  :root[data-kd-ui="dark"] body .kdn-app .tg-subj-pop .tg-ws-tabs{background:rgba(0,0,0,.18)!important}
  :root[data-kd-ui="dark"] body .kdn-app .tg-subj-pop .tg-ws-tab{border-color:rgba(255,255,255,.1)!important}
  :root[data-kd-ui="dark"] body .kdn-app .tg-subj-pop .tg-ws-tab.is-on{background:linear-gradient(100deg,rgba(232,89,12,.22),transparent 80%)!important;border-color:var(--kdn-accent,#ff8a3d)!important}
  :root[data-kd-ui="dark"] body .kdn-app .tg-subj-pop .tg-ws-badge.is-local{color:#f3b07a!important}
  :root[data-kd-ui="dark"] body .kdn-app .tg-subj-pop .tg-ws-badge.is-shared{color:#9cc2e8!important}
  :root[data-kd-ui="dark"] body .kdn-app .tg-subj-pop .tg-ws-tabs-label em{background:transparent!important;border-color:rgba(255,255,255,.14)!important}
  @media (prefers-reduced-motion:reduce){html:root body .kdn-app .tg-subj-pop .tg-ws-tab{transition:none}html:root body .kdn-app .tg-subj-pop .tg-ws-tab:hover{transform:none}}
  html:root body .kdn-app .tg-subj-pop .tg-ws-ini{background:oklch(0.94 0.045 var(--h,40))!important;color:oklch(0.45 0.12 var(--h,40))!important;box-shadow:inset 0 0 0 1px oklch(0.86 0.06 var(--h,40))}
  html:root body .kdn-app .tg-subj-pop .tg-ws-tab.is-on .tg-ws-ini{background:linear-gradient(150deg,oklch(0.68 0.16 var(--h,40)),oklch(0.55 0.15 var(--h,40)))!important;color:#fff!important;box-shadow:none}
  html:root body .kdn-app .tg-subj-pop .tg-ws-open b{font-size:15px!important;font-weight:800!important;letter-spacing:-.01em;color:var(--kdn-ink,#191f28)}
  html:root body .kdn-app .tg-subj-pop .tg-ws-tab.is-on .tg-ws-open b{color:oklch(0.42 0.13 var(--h,40))}
  html:root body .kdn-app .tg-subj-pop .tg-ws-open small{font-size:13px!important;font-weight:500;color:var(--kdn-muted,#5f6878)}
  html:root body .kdn-app .tg-subj-pop .tg-ws-open small time{margin-right:2px;font-weight:700;color:var(--kdn-ink-soft,#4e5968);font-variant-numeric:tabular-nums;letter-spacing:.01em}
  :root[data-kd-ui="dark"] body .kdn-app .tg-subj-pop .tg-ws-ini{background:oklch(0.32 0.06 var(--h,40))!important;color:oklch(0.86 0.09 var(--h,40))!important;box-shadow:inset 0 0 0 1px oklch(0.4 0.07 var(--h,40))!important}
  :root[data-kd-ui="dark"] body .kdn-app .tg-subj-pop .tg-ws-open b{color:#eef1f6!important}
  :root[data-kd-ui="dark"] body .kdn-app .tg-subj-pop .tg-ws-tab.is-on .tg-ws-open b{color:oklch(0.85 0.1 var(--h,40))!important}
  :root[data-kd-ui="dark"] body .kdn-app .tg-subj-pop .tg-ws-open small time{color:#c9d0db!important}
  html:root body .kdn-app .tg-subj-cur[style]>i{background:oklch(0.94 0.045 var(--h,40))!important;color:oklch(0.45 0.12 var(--h,40))!important;box-shadow:inset 0 0 0 1px oklch(0.86 0.06 var(--h,40))}
  :root[data-kd-ui="dark"] body .kdn-app .tg-subj-cur[style]>i{background:oklch(0.32 0.06 var(--h,40))!important;color:oklch(0.86 0.09 var(--h,40))!important;box-shadow:inset 0 0 0 1px oklch(0.4 0.07 var(--h,40))!important}
  /* 홈 업무 판: 왼쪽 보기·가운데 목록을 오른쪽 자세히 카드와 같은 결로 */
  :root:root .kh .kh-side{background:linear-gradient(180deg,color-mix(in srgb,var(--kdn-accent,#e8590c) 6%,var(--k-bg)),var(--k-bg) 45%)}
  :root:root .kh .kh-side .who{padding:6px 8px 16px;font-size:15px;font-weight:800}
  :root:root .kh .kh-side .who i{min-width:30px;height:30px;border-radius:9px;background:linear-gradient(150deg,#3a2a22,#191f28);font-size:14px;font-weight:800;box-shadow:0 2px 6px rgba(25,31,40,.18)}
  :root:root .kh .kh-side .v{height:40px;margin-bottom:2px;padding:0 10px;border-radius:10px;font-size:14.5px;font-weight:600;color:var(--k-soft);outline:0;box-shadow:none;border:0}
  :root:root .kh .kh-side .v:hover{background:color-mix(in srgb,var(--kdn-accent,#e8590c) 6%,transparent);color:var(--k-ink)}
  :root:root .kh .kh-side .v:active{transform:scale(.98)}
  :root:root .kh .kh-side .v[aria-pressed="true"]{background:var(--kdn-surface,#fff);color:var(--k-ink);font-weight:800;box-shadow:inset 3px 0 0 var(--kt),0 1px 3px rgba(25,31,40,.08),0 0 0 1px var(--k-line)}
  :root:root .kh .kh-side .v[aria-pressed="true"] svg{color:var(--kt)}
  :root:root .kh .kh-side .v .n{min-width:24px;padding:1px 7px;border-radius:999px;background:color-mix(in srgb,var(--k-mute) 12%,transparent);text-align:center;font-size:13px;font-weight:700}
  :root:root .kh .kh-side .v[aria-pressed="true"] .n{background:var(--kt);color:#fff}
  :root:root .kh .kh-top{height:52px;background:linear-gradient(100deg,color-mix(in srgb,var(--kdn-accent,#e8590c) 9%,var(--kdn-surface,#fff)),var(--kdn-surface,#fff) 50%,color-mix(in srgb,#2457c5 7%,var(--kdn-surface,#fff)))}
  :root:root .kh .kh-top .tab.on{padding:0;background:transparent;font-size:16px;font-weight:800;color:var(--k-ink)}
  :root:root .kh .kh-list .gh{height:34px;background:var(--kdn-surface,#fff);font-size:13px;font-weight:800;color:var(--k-soft);letter-spacing:.01em}
  :root:root .kh .kh-list .gh span{min-width:20px;padding:0 6px;border-radius:999px;background:color-mix(in srgb,var(--k-mute) 12%,transparent);text-align:center;font-weight:700}
  :root:root .kh .kh-list .gh.hot::before{content:"";width:7px;height:7px;border-radius:50%;background:#e5484d}
  :root:root .kh .kh-list li.wk>button{position:relative;grid-template-columns:36px minmax(0,1fr) auto 64px;gap:12px;height:64px;padding:0 18px}
  :root:root .kh .kh-list li.wk>button:hover{background:color-mix(in srgb,var(--t) 4%,var(--kdn-surface,#fff))}
  :root:root .kh .kh-list li.wk>button:active{background:color-mix(in srgb,var(--t) 8%,var(--kdn-surface,#fff))}
  :root:root .kh .kh-list li.wk>button[aria-pressed="true"]{background:linear-gradient(100deg,color-mix(in srgb,var(--t) 11%,var(--kdn-surface,#fff)),var(--kdn-surface,#fff) 75%);box-shadow:inset 3px 0 0 var(--t)}
  :root:root .kh .kh-list li.wk .pie{display:grid;place-items:center;width:36px;height:36px;border-radius:50%;color:var(--t);background:radial-gradient(closest-side,color-mix(in srgb,var(--t) 12%,var(--kdn-surface,#fff)) 78%,transparent 80% 100%),conic-gradient(var(--t) var(--p),color-mix(in srgb,var(--t) 16%,transparent) 0);box-shadow:none}
  :root:root .kh .kh-list li.wk .tt{display:grid;gap:2px;min-width:0}
  :root:root .kh .kh-list li.wk .tt b{font-size:15px;font-weight:800;color:var(--k-ink)}
  :root:root .kh .kh-list li.wk .tt small{font-size:13px;font-weight:500;color:var(--k-mute);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  :root:root .kh .kh-list li.wk .lab{border:0;background:color-mix(in srgb,var(--t) 11%,transparent);color:color-mix(in srgb,var(--t) 78%,#000);font-weight:700}
  :root:root .kh .kh-list li.wk .due{display:grid;justify-items:end;gap:1px}
  :root:root .kh .kh-list li.wk .due em{font-style:normal;font-size:14px;font-weight:800;color:var(--k-soft);font-variant-numeric:tabular-nums}
  :root:root .kh .kh-list li.wk .due.u em{padding:1px 7px;border-radius:6px;background:#e5484d;color:#fff}
  :root:root .kh .kh-list li.wk .due small{font-size:13px;color:var(--k-mute);font-variant-numeric:tabular-nums}
  :root[data-kd-ui="dark"] .kh .kh-side{background:linear-gradient(180deg,rgba(232,89,12,.08),#181c22 45%)!important}
  :root[data-kd-ui="dark"] .kh .kh-side .v[aria-pressed="true"]{background:#1f242c!important;box-shadow:inset 3px 0 0 var(--kt),0 0 0 1px #2c323b!important}
  :root[data-kd-ui="dark"] .kh .kh-top{background:linear-gradient(100deg,rgba(232,89,12,.16),#14171c 50%,rgba(36,87,197,.14))!important}
  :root[data-kd-ui="dark"] .kh .kh-list .gh{background:#14171c!important}
  :root[data-kd-ui="dark"] .kh .kh-list li.wk>button[aria-pressed="true"]{background:linear-gradient(100deg,color-mix(in srgb,var(--t) 22%,#14171c),#14171c 75%)!important}
  :root[data-kd-ui="dark"] .kh .kh-list li.wk .pie{background:radial-gradient(closest-side,color-mix(in srgb,var(--t) 22%,#14171c) 78%,transparent 80% 100%),conic-gradient(var(--t) var(--p),color-mix(in srgb,var(--t) 22%,transparent) 0)!important;color:color-mix(in srgb,var(--t) 60%,#fff)!important}
  :root[data-kd-ui="dark"] .kh .kh-list li.wk .lab{background:color-mix(in srgb,var(--t) 22%,transparent)!important;color:color-mix(in srgb,var(--t) 50%,#fff)!important}
  @media (prefers-reduced-motion:reduce){:root:root .kh .kh-side .v:active{transform:none}}
  /* 홈 업무 판(라이트 B · 슬레이트): 진한 덩어리 없이 회청 바탕끼리 이어지게, 강조는 주황 하나 */
  html:not([data-kd-ui="dark"]):root body .kh{--m-ink:#18202e;--m-soft:#4b5567;--m-mute:#8a94a6;--m-line:#dfe5ee;border-color:var(--m-line);background:#f4f7fb;box-shadow:0 10px 30px rgba(24,32,46,.06)}
  html:not([data-kd-ui="dark"]):root body .kh .kh-side{background:#eef2f7;border-right-color:var(--m-line)}
  html:not([data-kd-ui="dark"]):root body .kh .kh-side .who{color:var(--m-ink)}
  html:not([data-kd-ui="dark"]):root body .kh .kh-side .who i{background:var(--kt);box-shadow:none;transition:background-color .3s ease}
  html:not([data-kd-ui="dark"]):root body .kh .kh-side .v{color:var(--m-soft)}
  html:not([data-kd-ui="dark"]):root body .kh .kh-side .v:hover{background:rgba(255,255,255,.6)}
  html:not([data-kd-ui="dark"]):root body .kh .kh-side .v .n{background:rgba(24,32,46,.07);color:var(--m-soft)}
  html:not([data-kd-ui="dark"]):root body .kh .kh-top{background:#f8fafc;border-bottom-color:var(--m-line)}
  html:not([data-kd-ui="dark"]):root body .kh .kh-list{background:#fff;border-right-color:var(--m-line)}
  html:not([data-kd-ui="dark"]):root body .kh .kh-list .gh{background:#f3f6fa;border-color:var(--m-line);color:var(--m-soft)}
  html:not([data-kd-ui="dark"]):root body .kh .kh-list li.wk>button{background:#fff;border-bottom:1px solid var(--m-line)}
  html:not([data-kd-ui="dark"]):root body .kh .kh-list li.wk>button[aria-pressed="true"]{background:color-mix(in srgb,var(--t) 6%,#fff);transition:background-color .3s ease;box-shadow:inset 3px 0 0 var(--t)}
  html:not([data-kd-ui="dark"]):root body .kh .kh-det2{background:#f4f7fb}
  html:not([data-kd-ui="dark"]):root body .kh .kh-det2>.kdhx.kdhx.kdhx{background:transparent}
  html:not([data-kd-ui="dark"]):root body .kh .kh-det2>.kdhx.kdhx.kdhx .hero{background:linear-gradient(180deg,color-mix(in srgb,var(--t) 13%,#eef2f7) 0%,#f4f7fb 100%)}
  html:not([data-kd-ui="dark"]):root body .kh .kh-det2>.kdhx.kdhx.kdhx .chip{background:#fff;box-shadow:0 0 0 1px var(--m-line)}
  html:not([data-kd-ui="dark"]):root body .kh .kh-det2>.kdhx.kdhx.kdhx .kh-steps{border-color:var(--m-line);background:#fff}
  /* 제목 앞 막대 · 기준일 칩 */
  :root:root .kh .kh-top{gap:10px}
  :root:root .kh .kh-top .tab.on{display:inline-flex;align-items:center;gap:10px;font-size:17px}
  :root:root .kh .kh-top .tab.on::before{content:"";width:4px;height:18px;border-radius:2px;background:var(--kt);transition:background-color .3s ease}
  .kh-asof{padding:3px 9px;border-radius:999px;background:color-mix(in srgb,var(--kt) 11%,#fff);color:color-mix(in srgb,var(--kt) 72%,#000);font-size:13px;font-weight:700;font-variant-numeric:tabular-nums;transition:background-color .3s ease,color .3s ease}
  :root[data-kd-ui="dark"] .kh-asof{background:color-mix(in srgb,var(--kt) 20%,transparent)!important;color:color-mix(in srgb,var(--kt) 55%,#fff)!important}
  /* 고른 업무의 뜻 색(--kt)을 판 전체의 강조로: 성적=주황, 최성보=청록, 생기부=파랑 */
  .kh{--kt:#4b5567}.kh.sel-r{--kt:#d9561a}.kh.sel-m{--kt:#0e7c86}.kh.sel-w{--kt:#2457c5}.kh.sel-g{--kt:#13804f}
  :root[data-kd-ui="dark"] .kh.sel-r{--kt:#ff9a63}:root[data-kd-ui="dark"] .kh.sel-m{--kt:#5ccfd8}:root[data-kd-ui="dark"] .kh.sel-w{--kt:#86a9f5}:root[data-kd-ui="dark"] .kh.sel-g{--kt:#5fd39a}
  html:not([data-kd-ui="dark"]):root body .kh .kh-side .v[aria-pressed="true"]{background:#fff;box-shadow:inset 3px 0 0 var(--kt),0 1px 2px rgba(24,32,46,.05);color:var(--m-ink);transition:box-shadow .3s ease}
  html:not([data-kd-ui="dark"]):root body .kh .kh-side .v[aria-pressed="true"] .n{background:var(--kt);color:#fff;transition:background-color .3s ease}
  /* 줄 정렬: 제목·단계·막대는 왼쪽 한 줄기, 남은 날·날짜는 오른쪽 끝을 맞춤 */
  :root:root .kh .kh-list li.wk>button{align-items:center}
  :root:root .kh .kh-list li.wk .tt{display:grid;gap:3px;align-content:center;min-width:0}
  :root:root .kh .kh-list li.wk .tt small{line-height:1.3}
  :root:root .kh .kh-list li.wk .due{display:grid;justify-items:end;align-content:center;gap:4px;text-align:right}
  :root:root .kh .kh-list li.wk .due small{line-height:1}
  @media (prefers-reduced-motion:reduce){.kh .kh-side .who i,.kh .kh-top .tab.on::before,.kh-asof,.kh .kh-side .v{transition:none!important}}
  /* 목록 줄: 네모 아이콘 + 단계 막대 + 큰 숫자 */
  :root:root .kh .kh-list li.wk>button{height:76px;grid-template-columns:40px minmax(0,1fr) auto 70px}
  .kh .kh-list li.wk .ic{display:grid;place-items:center;width:40px;height:40px;border-radius:11px;background:color-mix(in srgb,var(--t) 13%,#fff);color:var(--t)}
  :root[data-kd-ui="dark"] .kh .kh-list li.wk .ic{background:color-mix(in srgb,var(--t) 22%,#14171c)!important}
  .kh .kh-list li.wk .bar{display:flex;gap:4px;width:150px;max-width:100%;margin-top:5px}
  .kh .kh-list li.wk .bar i{flex:1;height:5px;border-radius:3px;background:color-mix(in srgb,var(--t) 15%,#e8ebf0)}
  .kh .kh-list li.wk .bar i.on{background:var(--t)}
  .kh .kh-list li.wk .bar i.now{background:linear-gradient(90deg,var(--t) 50%,color-mix(in srgb,var(--t) 22%,#e8ebf0) 50%)}
  .kh .kh-list li.wk .bar i.fill{background:linear-gradient(90deg,var(--t) var(--p),color-mix(in srgb,var(--t) 15%,#e8ebf0) var(--p))}
  :root[data-kd-ui="dark"] .kh .kh-list li.wk .bar i{background:color-mix(in srgb,var(--t) 25%,#252a31)!important}
  :root[data-kd-ui="dark"] .kh .kh-list li.wk .bar i.on{background:var(--t)!important}
  :root[data-kd-ui="dark"] .kh .kh-list li.wk .bar i.now{background:linear-gradient(90deg,var(--t) 50%,color-mix(in srgb,var(--t) 25%,#252a31) 50%)!important}
  :root[data-kd-ui="dark"] .kh .kh-list li.wk .bar i.fill{background:linear-gradient(90deg,var(--t) var(--p),color-mix(in srgb,var(--t) 25%,#252a31) var(--p))!important}
  :root:root .kh .kh-list li.wk .due em,:root:root .kh .kh-list li.wk .due.u em{display:inline-flex;align-items:baseline;gap:2px;padding:0;background:none;color:var(--k-ink)}
  :root:root .kh .kh-list li.wk .due em b{font:800 28px/1 "Pretendard",system-ui,sans-serif;letter-spacing:-.02em;font-variant-numeric:tabular-nums}
  :root:root .kh .kh-list li.wk .due em b.t{font-size:18px;color:#e5484d}
  :root:root .kh .kh-list li.wk .due em b{color:color-mix(in srgb,var(--t) 88%,#000)}
  :root[data-kd-ui="dark"] .kh .kh-list li.wk .due em b{color:var(--t)!important}
  :root:root .kh .kh-list li.wk .due em span{font-size:13px;font-weight:700;color:var(--k-mute)}
  /* 홈 업무 판 글꼴: 제목·큰 숫자는 둥근 나눔스퀘어라운드로 부드럽게(본문은 그대로) */
  :root:root .kh :is(.kh-det2 .hero h3,.kdhx .cd .dg b,.kdhx .cd .lb,.kh-det2 .hero .sub,.kh-steps span,.kh-list li.wk .tt b,.kh-list li.wk .due em b,.kh-top .tab.on,.kh-side .who,.kh-side .v .nm){font-family:"NanumSquareRound","Pretendard",system-ui,sans-serif!important}
  :root:root .kh .kh-det2>.kdhx.kdhx.kdhx .hero h3{font-size:25px;font-weight:700;letter-spacing:-.01em;color:color-mix(in srgb,var(--t) 30%,#232b38)}
  :root[data-kd-ui="dark"] .kh .kh-det2 .kdhx .hero h3{color:color-mix(in srgb,var(--t) 18%,#fff)!important}
  :root:root .kh .kh-list li.wk .tt b,:root:root .kh .kh-steps .is-now span{font-weight:700}:root:root .kh .kh-steps span{font-weight:700}
  :root:root .kh .kdhx .cd .dg b,:root:root .kh .kh-list li.wk .due em b{letter-spacing:-.01em}
  /* 마감까지 카운트다운(숫자 칸에 여백 넉넉히) */
  /* 자세히 머리 글자: 제목은 크고 굵게, 담임·마감은 나눠서 마감을 뜻 색 알약으로 */
  :root:root .kh .kh-det2>.kdhx.kdhx.kdhx .hero h3{margin-top:12px;line-height:1.25}
  :root:root .kh .kh-det2>.kdhx.kdhx.kdhx .hero .sub{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin-top:10px}
  :root:root .kh .kh-det2>.kdhx.kdhx.kdhx .hero .sub .who{font-size:14px;font-weight:600;color:var(--kdn-ink-soft,#4b5567)}
  :root:root .kh .kh-det2>.kdhx.kdhx.kdhx .hero .sub .dt{display:inline-flex;align-items:center;gap:5px;height:26px;padding:0 10px;border-radius:999px;background:#fff;box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--t) 30%,#fff);color:color-mix(in srgb,var(--t) 82%,#000);font-size:13px;font-weight:700;font-variant-numeric:tabular-nums}
  :root:root .kh .kh-det2>.kdhx.kdhx.kdhx .hero .sub .dt svg{width:14px;height:14px}
  :root[data-kd-ui="dark"] .kh .kh-det2 .kdhx .hero .sub .who{color:rgba(255,255,255,.72)!important}
  :root[data-kd-ui="dark"] .kh .kh-det2 .kdhx .hero .sub .dt{background:color-mix(in srgb,var(--t) 16%,transparent)!important;box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--t) 40%,transparent)!important;color:color-mix(in srgb,var(--t) 60%,#fff)!important}
  .kh .kh-det2 .kdhx .cd .lb{display:inline-flex;align-items:center;gap:8px;font-size:13px;font-weight:800;letter-spacing:.06em;color:color-mix(in srgb,var(--t) 80%,#000)}
  .kh .kh-det2 .kdhx .cd .lb::before{content:"";width:14px;height:2px;border-radius:1px;background:var(--t)}
  :root[data-kd-ui="dark"] .kh .kh-det2 .kdhx .cd .lb{color:var(--t)!important}
  .kdhx .cd{display:grid;gap:8px;margin-top:16px;padding-bottom:6px}
  .kdhx .cd .lb{font-size:13px;font-weight:700;color:var(--kdn-muted,#4b5567)}
  .kdhx .cd .dg{display:flex;align-items:center;gap:8px}
  .kdhx .cd .dg span{display:grid;justify-items:center;gap:4px;min-width:78px;padding:12px 12px 9px;border-radius:14px;background:#fff;box-shadow:0 0 0 1px #dfe5ee,0 2px 6px rgba(24,32,46,.04)}
  .kdhx .cd .dg b{font:800 32px/1 "Pretendard",system-ui,sans-serif;letter-spacing:-.02em;color:#18202e;font-variant-numeric:tabular-nums}
  .kdhx .cd .dg span.is-d b{color:var(--t)}
  .kdhx .cd .dg small{font-size:13px;font-weight:600;color:#8a94a6}
  .kdhx .cd .dg i{font:700 22px/1 system-ui;font-style:normal;color:#a3acbb}
  :root[data-kd-ui="dark"] .kdhx .cd .lb,:root[data-kd-ui="dark"] .kdhx .cd .dg small,:root[data-kd-ui="dark"] .kdhx .cd .dg i{color:rgba(255,255,255,.6)!important}
  :root[data-kd-ui="dark"] .kdhx .cd .dg span{background:rgba(255,255,255,.05)!important;box-shadow:0 0 0 1px rgba(255,255,255,.08)!important}
  :root[data-kd-ui="dark"] .kdhx .cd .dg b{color:#fff!important}:root[data-kd-ui="dark"] .kdhx .cd .dg span.is-d b{color:var(--t)!important}
  /* 결과 표 등급 뱃지: 등급 색 옅은 바탕 + 진한 글자 */
  html:root body .kdn-app .kdn-gbadge{--gc:var(--q1);gap:6px!important;min-width:64px!important;justify-content:center;padding:3px 10px 3px 8px!important;border-radius:999px!important;background:color-mix(in srgb,var(--gc) 16%,var(--kdn-surface,#fff))!important;box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--gc) 38%,transparent);color:color-mix(in srgb,var(--gc) 55%,#1a1206)!important;font-weight:800!important;font-variant-numeric:tabular-nums}
  html:root body .kdn-app .kdn-gbadge.g2{--gc:var(--q2)}html:root body .kdn-app .kdn-gbadge.g3{--gc:var(--q3)}html:root body .kdn-app .kdn-gbadge.g4{--gc:var(--q4)}html:root body .kdn-app .kdn-gbadge.g5{--gc:var(--q5)}
  html:root body .kdn-app .kdn-gbadge i{width:8px!important;height:8px!important;border-radius:50%!important;background:var(--gc)!important}
  :root[data-kd-ui="dark"] body .kdn-app .kdn-gbadge{background:color-mix(in srgb,var(--gc) 22%,transparent)!important;color:color-mix(in srgb,var(--gc) 45%,#fff)!important}
  /* 등급컷 줄: 뱃지 · 컷 · 막대 · 인원 간격을 고르게 */
  html:root body .kdn-app .kgr-cuts{gap:4px}
  html:root body .kdn-app .kgr-cuts button{grid-template-columns:26px 64px minmax(0,1fr) 52px!important;gap:12px!important;height:40px!important;padding:0 10px!important;border-radius:10px}
  html:root body .kdn-app .kgr-cuts .cut{text-align:left!important;font-size:16px!important;font-variant-numeric:tabular-nums}
  html:root body .kdn-app .kgr-cuts .bar{height:8px;border-radius:4px;background:color-mix(in srgb,var(--cc) 12%,var(--kdn-surface-2,#eef0f3))}
  html:root body .kdn-app .kgr-cuts .bar i{border-radius:4px;background:linear-gradient(90deg,color-mix(in srgb,var(--cc) 70%,#fff),var(--cc))!important}
  html:root body .kdn-app .kgr-cuts .cnt{font-variant-numeric:tabular-nums}
  html:root body .kdn-app .kgr-cuts button:hover{background:color-mix(in srgb,var(--cc) 7%,var(--kdn-surface,#fff))!important}
  html:root body .kdn-app .kgr-cuts button[aria-pressed="true"]{background:color-mix(in srgb,var(--cc) 13%,var(--kdn-surface,#fff))!important;box-shadow:inset 3px 0 0 var(--cc),inset 0 0 0 1px color-mix(in srgb,var(--cc) 35%,transparent)!important;outline:0}
  html:root body .kdn-app .kgr-cuts button:focus-visible{outline:2px solid var(--kdn-accent,#e8590c);outline-offset:1px}
  html:root body .kdn-app .kgr-box h3 .kgr-fhint{display:inline-flex;align-items:center;gap:4px;margin-left:auto;padding:2px 8px;border-radius:999px;background:var(--kdn-surface-2,#f3f5f8);font-size:12.5px;font-weight:600;color:var(--kdn-muted,#5f6878)}
  html:root body .kdn-app .kgr-box h3:has(.kgr-fhint){display:flex;align-items:center;gap:8px}
  html:root body .kdn-app .kgr-fchip{display:inline-flex;align-items:center;gap:6px;height:32px;padding:0 10px 0 12px;border:0;border-radius:999px;background:var(--kdn-accent,#e8590c);color:#fff;font:inherit;font-size:13.5px;font-weight:800;cursor:pointer;transition:filter .15s ease,transform .1s ease}
  html:root body .kdn-app .kgr-fchip:hover{filter:brightness(1.06)}html:root body .kdn-app .kgr-fchip:active{transform:scale(.97)}
  :root[data-kd-ui="dark"] body .kdn-app .kgr-box h3 .kgr-fhint{background:rgba(255,255,255,.06)!important}
  @media (prefers-reduced-motion:reduce){html:root body .kdn-app .kgr-fchip{transition:none}}
  /* 동점자 우선순위 줄·표시 인원 */
  html:root body .kdn-app .kdn-tie{border-color:color-mix(in srgb,#d97706 30%,var(--kdn-line,#e3e7ee))!important;background:linear-gradient(100deg,color-mix(in srgb,#f59e0b 12%,var(--kdn-surface,#fff)),var(--kdn-surface,#fff) 45%)!important;box-shadow:inset 3px 0 0 #d97706;overflow:hidden}
  html:root body .kdn-app .kdn-tie>summary{gap:8px!important;min-height:52px;padding:8px 12px 8px 16px!important;flex-wrap:nowrap!important}
  html:root body .kdn-app .kdn-tie>summary span{font-size:15px!important}
  html:root body .kdn-app .kdn-tie>summary em{display:inline-flex;align-items:baseline;gap:2px;padding:2px 10px;border-radius:999px;background:var(--kdn-surface,#fff);box-shadow:inset 0 0 0 1px color-mix(in srgb,#d97706 28%,transparent);font-size:13px!important;font-weight:600!important;color:var(--kdn-muted,#5f6878)!important}
  html:root body .kdn-app .kdn-tie>summary em b{font-size:14.5px;font-weight:800;color:#92400e;font-variant-numeric:tabular-nums}
  html:root body .kdn-app .kdn-tie>summary::after{content:"순서 정하기  ▾"!important;margin-left:auto;padding:7px 14px;border-radius:9px;background:var(--kdn-surface,#fff);box-shadow:inset 0 0 0 1px color-mix(in srgb,#d97706 40%,transparent);font-size:13.5px!important;font-weight:800!important;color:#92400e!important;white-space:pre;transition:background-color .15s ease}
  html:root body .kdn-app .kdn-tie>summary:hover::after{background:color-mix(in srgb,#f59e0b 14%,var(--kdn-surface,#fff))}
  html:root body .kdn-app .kdn-tie[open]>summary::after{content:"접기  ▴"!important}
  html:root body .kdn-app .kgr-count{display:inline-flex;align-items:baseline;gap:2px;margin-left:auto;padding:6px 12px;border-radius:10px;background:var(--kdn-surface-2,#f3f5f8);font-size:13px;font-weight:600;color:var(--kdn-muted,#5f6878);white-space:nowrap}
  html:root body .kdn-app .kgr-count b{font-size:17px;font-weight:800;color:var(--kdn-ink,#191f28);font-variant-numeric:tabular-nums}
  :root[data-kd-ui="dark"] body .kdn-app .kdn-tie{background:linear-gradient(100deg,rgba(245,158,11,.14),transparent 45%)!important;border-color:rgba(245,158,11,.3)!important}
  :root[data-kd-ui="dark"] body .kdn-app .kdn-tie>summary em,:root[data-kd-ui="dark"] body .kdn-app .kdn-tie>summary::after{background:rgba(255,255,255,.04)!important}
  :root[data-kd-ui="dark"] body .kdn-app .kdn-tie>summary em b,:root[data-kd-ui="dark"] body .kdn-app .kdn-tie>summary::after{color:#fbbf24!important}
  :root[data-kd-ui="dark"] body .kdn-app .kgr-count{background:rgba(255,255,255,.06)!important}
  :root[data-kd-ui="dark"] body .kdn-app .kgr-count b{color:#eef1f6!important}
  /* 결과 표 반 칸: 반마다 다른 색 */
  html:root body .kdn-app .teacher-grade-result-table .class-cell{width:64px}
  html:root body .kdn-app .kgr-cls{display:inline-flex;align-items:center;justify-content:center;gap:5px;min-width:48px;height:24px;padding:0 9px;line-height:1;border-radius:7px;background:var(--kdn-surface-2,#f3f5f8);color:var(--kdn-ink-soft,#4e5968);font-size:14px;font-weight:700;font-variant-numeric:tabular-nums}
  html:root body .kdn-app .kgr-cls::before{content:"";width:6px;height:6px;border-radius:50%;background:oklch(0.66 0.07 var(--ch))}
  :root[data-kd-ui="dark"] body .kdn-app .kgr-cls{background:rgba(255,255,255,.06)!important;color:#c9d0db!important}
  html:root body .kdn-app .kgr-cuts button{grid-template-columns:26px 64px minmax(0,1fr) 72px!important}
  html:root body .kdn-app .kgr-cuts .cnt{display:inline-flex;align-items:baseline;justify-content:flex-end;gap:1px;white-space:nowrap}
  html:root body .kdn-app .kgr-cuts .cnt em{display:inline!important;margin-left:4px;font-size:12.5px!important}
  /* 분포(라이트): 등급 띠·점·컷을 또렷하게 */
  html:not([data-kd-ui="dark"]):root body .kdn-gr-plot .zone{background:linear-gradient(180deg,color-mix(in srgb,var(--zc) 7%,transparent),color-mix(in srgb,var(--zc) 26%,transparent))!important;border-top:3px solid var(--zc)!important}
  html:not([data-kd-ui="dark"]):root body .kdn-gr-plot .zone em{bottom:6px;padding:2px 9px;border-radius:999px;background:var(--zc);color:#fff!important;font-size:12.5px;opacity:1;text-shadow:0 1px 1px rgba(0,0,0,.18)}
  html:not([data-kd-ui="dark"]):root body .kdn-gr-plot>button{border:1.5px solid #fff!important;box-shadow:0 1px 2px rgba(25,31,40,.28)!important;filter:saturate(1.15) brightness(.94)}
  html:not([data-kd-ui="dark"]):root body .kdn-gr-plot .cut{border-left:2px dashed color-mix(in srgb,var(--zc,#191f28) 70%,#191f28)!important}
  html:not([data-kd-ui="dark"]):root body .kdn-gr-plot .cut span{border:0!important;background:var(--kdn-ink,#191f28)!important;color:#fff!important;box-shadow:0 2px 6px rgba(25,31,40,.2)!important;font-size:12.5px}
  html:not([data-kd-ui="dark"]):root body .kdn-gr-plot .cut span b{color:#ffb089!important}
  html:not([data-kd-ui="dark"]):root body .kdn-gr-plot .avg{border-left:2px dashed #c2410c!important}
  html:not([data-kd-ui="dark"]):root body .kdn-gr-plot .avg span{padding:1px 7px;border-radius:6px;background:#fff1e8;color:#c2410c!important}
  html:not([data-kd-ui="dark"]):root body .kdn-gr-plot .axis{border-top:2px solid #c9d0db!important}
  html:not([data-kd-ui="dark"]):root body .kdn-gr-plot .axis span{color:var(--kdn-ink-soft,#4e5968)!important;font-weight:600}
  html:not([data-kd-ui="dark"]):root body .kdn-gr-dist{background:linear-gradient(180deg,#fbfaf8,var(--kdn-surface,#fff) 30%)!important}
  /* 결과 표 반 칸은 내용 너비만큼 */
  html:root body .kdn-app .kgr-cls{min-width:0!important}
  /* 목록 보기: 등급 묶음 · 등급 색 선택 · 위치 띠 */
  html:root body .kdn-app .kgl .kdn-gr-list{gap:0;padding:0 0 8px;border:1px solid var(--kdn-line,#e5e8eb);border-radius:14px;background:var(--kdn-surface,#fff)}
  html:root body .kdn-app .kgl .kdn-gr-list-head{position:sticky;top:0;z-index:2;margin:0;padding:12px 14px;background:linear-gradient(100deg,color-mix(in srgb,var(--kdn-accent,#e8590c) 9%,var(--kdn-surface,#fff)),var(--kdn-surface,#fff) 70%);border-bottom:1px solid var(--kdn-line,#e5e8eb)}
  html:root body .kdn-app .kgl .kdn-gr-list-head em{font-style:normal;color:var(--kdn-accent-text,#c2410c);font-variant-numeric:tabular-nums}
  html:root body .kdn-app .kgl .kgl-gh{position:sticky;top:45px;z-index:1;display:flex;align-items:center;gap:8px;padding:6px 14px;background:color-mix(in srgb,var(--gc) 10%,var(--kdn-surface,#fff));border-bottom:1px solid color-mix(in srgb,var(--gc) 25%,transparent);font-size:13px;font-weight:800;color:color-mix(in srgb,var(--gc) 60%,#1a1206)}
  html:root body .kdn-app .kgl .kgl-gh i{width:8px;height:8px;border-radius:50%;background:var(--gc)}
  html:root body .kdn-app .kgl .kgl-gh em{margin-left:auto;font-style:normal;font-weight:700;color:var(--kdn-muted,#6b7684);font-variant-numeric:tabular-nums}
  html:root body .kdn-app .kgl .kdn-gr-list>button{grid-template-columns:34px minmax(0,1fr) auto 28px!important;gap:10px!important;min-height:50px;margin:0!important;padding:6px 14px!important;border-radius:0!important;border-bottom:1px solid var(--kdn-line-soft,#f0f2f4)!important;box-shadow:none!important;transition:background-color .12s ease}
  html:root body .kdn-app .kgl .kdn-gr-list>button:hover{background:color-mix(in srgb,var(--gc) 6%,var(--kdn-surface,#fff))!important}
  html:root body .kdn-app .kgl .kdn-gr-list>button.is-on{background:linear-gradient(100deg,color-mix(in srgb,var(--gc) 16%,var(--kdn-surface,#fff)),var(--kdn-surface,#fff) 85%)!important;box-shadow:inset 3px 0 0 var(--gc)!important}
  html:root body .kdn-app .kgl .kdn-gr-list .no{text-align:center;font-size:13.5px;font-weight:700;color:var(--kdn-muted,#6b7684);font-variant-numeric:tabular-nums}
  html:root body .kdn-app .kgl .kdn-gr-list .who b{font-size:15px;font-weight:700}
  html:root body .kdn-app .kgl .kdn-gr-list .who small{font-size:13px;color:var(--kdn-muted,#6b7684)}
  html:root body .kdn-app .kgl .kdn-gr-list .sc{font-size:16px;font-weight:800;font-variant-numeric:tabular-nums}
  html:root body .kdn-app .kgl .kdn-gr-list .gr{width:26px;height:26px;border-radius:8px;font-size:13px;font-weight:800}
  html:root body .kdn-app .kgl .kdn-gr-detail{gap:18px;padding:0 0 22px!important;overflow:hidden;border:1px solid var(--kdn-line,#e5e8eb)!important;border-radius:14px!important;background:var(--kdn-surface,#fff)!important}
  html:root body .kdn-app .kgl .kdn-gr-detail-head{padding:20px 22px;background:linear-gradient(110deg,color-mix(in srgb,var(--gc) 22%,var(--kdn-surface,#fff)),color-mix(in srgb,var(--gc) 6%,var(--kdn-surface,#fff)) 60%,var(--kdn-surface,#fff));border-bottom:1px solid color-mix(in srgb,var(--gc) 25%,var(--kdn-line,#e5e8eb))}
  html:root body .kdn-app .kgl .kdn-gr-avatar{display:grid;place-items:center;width:52px;height:52px;border-radius:14px;background:linear-gradient(150deg,color-mix(in srgb,var(--gc) 85%,#fff),var(--gc));color:#fff;font-size:22px;font-weight:800;box-shadow:0 4px 12px color-mix(in srgb,var(--gc) 35%,transparent)}
  html:root body .kdn-app .kgl .kdn-gr-detail-head small{display:flex;align-items:center;gap:8px;font-size:14px;font-variant-numeric:tabular-nums}
  html:root body .kdn-app .kgl .kgl-cls{padding:1px 8px;border-radius:6px;background:var(--kdn-surface,#fff);box-shadow:inset 0 0 0 1px var(--kdn-line,#e5e8eb);font-weight:700;color:var(--kdn-ink-soft,#4e5968)}
  html:root body .kdn-app .kgl .kdn-gr-detail-head button{background:var(--kdn-surface,#fff)!important}
  html:root body .kdn-app .kgl .kdn-gr-detail>:not(.kdn-gr-detail-head){margin:0 22px}
  html:root body .kdn-app .kgl-kpis>div{gap:6px!important;padding:14px 16px!important;border-radius:12px!important;background:var(--kdn-surface-2,#f6f7f9)!important;box-shadow:inset 0 3px 0 var(--kc,#c9d0db)}
  html:root body .kdn-app .kgl-kpis>div.is-w{--kc:#2457c5;background:color-mix(in srgb,#2457c5 7%,var(--kdn-surface,#fff))!important}
  html:root body .kdn-app .kgl-kpis>div.is-res{--kc:#d9561a;background:color-mix(in srgb,#d9561a 7%,var(--kdn-surface,#fff))!important}
  html:root body .kdn-app .kgl-kpis>div.is-g{--kc:var(--gc);background:color-mix(in srgb,var(--gc) 12%,var(--kdn-surface,#fff))!important}
  html:root body .kdn-app .kgl-kpis span{font-size:13px!important;font-weight:700!important;color:var(--kdn-muted,#6b7684)!important}
  html:root body .kdn-app .kgl-kpis b{font-size:28px!important;color:var(--kdn-ink,#191f28)!important;font-variant-numeric:tabular-nums}
  html:root body .kdn-app .kgl-kpis>div.is-g b{color:color-mix(in srgb,var(--gc) 65%,#1a1206)!important}
  html:root body .kdn-app .kgl-kpis .kgl-tag{align-self:flex-start;padding:1px 8px;border-radius:999px;background:var(--kdn-surface,#fff);box-shadow:inset 0 0 0 1px var(--kdn-line,#e5e8eb);font-size:13px!important;font-weight:600;color:var(--kdn-ink-soft,#4e5968)!important}
  html:root body .kdn-app .kgl .kdn-gr-part.is-w .bar i{background:#2457c5!important}
  html:root body .kdn-app .kgl .kdn-gr-part.is-p .bar i{background:#13804f!important}
  html:root body .kdn-app .kgl-track{position:relative;display:flex;height:14px;margin-top:26px;border-radius:999px;overflow:visible}
  html:root body .kdn-app .kgl-track>span{position:relative;display:block;height:100%;opacity:.85;background:#d5dae1}
  html:root body .kdn-app .kgl-track>span:first-child{border-radius:999px 0 0 999px}html:root body .kdn-app .kgl-track>span:last-child{border-radius:0 999px 999px 0}
  html:root body .kdn-app .kgl-track>span+span{box-shadow:inset 2px 0 0 var(--kdn-surface,#fff)}
  html:root body .kdn-app .kgl-track>span em{position:absolute;left:50%;top:18px;transform:translateX(-50%);font-style:normal;font-size:12.5px;font-weight:700;color:var(--kdn-muted,#6b7684)}
  html:root body .kdn-app .kgl-track>i{position:absolute;top:-4px;width:4px;height:22px;margin-left:-2px;border-radius:2px;background:var(--kdn-ink,#191f28);box-shadow:0 0 0 2px var(--kdn-surface,#fff)}
  html:root body .kdn-app .kgl-track>i b{position:absolute;bottom:26px;left:50%;transform:translateX(-50%);padding:2px 8px;border-radius:7px;background:var(--kdn-ink,#191f28);color:#fff;font-size:12.5px;font-weight:800;white-space:nowrap;font-variant-numeric:tabular-nums}
  html:root body .kdn-app .kgl-pos .axis{margin-top:18px}
  :root[data-kd-ui="dark"] body .kdn-app .kgl .kdn-gr-list,:root[data-kd-ui="dark"] body .kdn-app .kgl .kdn-gr-detail{background:#14171c!important;border-color:#2c323b!important}
  :root[data-kd-ui="dark"] body .kdn-app .kgl .kdn-gr-list-head{background:linear-gradient(100deg,rgba(232,89,12,.16),#14171c 70%)!important}
  :root[data-kd-ui="dark"] body .kdn-app .kgl .kgl-gh{background:color-mix(in srgb,var(--gc) 16%,#14171c)!important;color:color-mix(in srgb,var(--gc) 55%,#fff)!important}
  :root[data-kd-ui="dark"] body .kdn-app .kgl .kdn-gr-list>button.is-on{background:linear-gradient(100deg,color-mix(in srgb,var(--gc) 24%,#14171c),#14171c 85%)!important}
  :root[data-kd-ui="dark"] body .kdn-app .kgl .kdn-gr-detail-head{background:linear-gradient(110deg,color-mix(in srgb,var(--gc) 26%,#14171c),#14171c 70%)!important;border-color:#2c323b!important}
  :root[data-kd-ui="dark"] body .kdn-app .kgl-kpis>div{background:rgba(255,255,255,.04)!important}
  :root[data-kd-ui="dark"] body .kdn-app .kgl-kpis b{color:#eef1f6!important}
  :root[data-kd-ui="dark"] body .kdn-app .kgl-kpis>div.is-g b{color:color-mix(in srgb,var(--gc) 55%,#fff)!important}
  :root[data-kd-ui="dark"] body .kdn-app .kgl .kgl-cls,:root[data-kd-ui="dark"] body .kdn-app .kgl-kpis .kgl-tag{background:rgba(255,255,255,.06)!important;color:#c9d0db!important;box-shadow:none!important}
  :root[data-kd-ui="dark"] body .kdn-app .kgl-track>i,:root[data-kd-ui="dark"] body .kdn-app .kgl-track>i b{background:#eef1f6!important;color:#14171c!important}
  :root[data-kd-ui="dark"] body .kdn-app .kgl .kdn-gr-list>button{border-bottom-color:#22272f!important}
  @media (prefers-reduced-motion:reduce){html:root body .kdn-app .kgl .kdn-gr-list>button{transition:none}}
  /* 분포: 점수 구간 막대(히스토그램) */
  html:root body .kdn-gr-plot.is-hist .zone em{top:8px;bottom:auto}
  html:root body .kdn-gr-plot.is-hist{margin-bottom:30px}
  html:root body .kdn-gr-plot.is-hist .avg{top:22px!important;bottom:-30px!important;z-index:3;pointer-events:none}
  html:root body .kdn-gr-plot.is-hist .avg span{top:auto!important;bottom:0;left:0!important;transform:translateX(-50%);padding:2px 9px!important;border-radius:999px!important;background:#c2410c!important;color:#fff!important;font-family:var(--kdn-num-font);font-size:12.5px;font-weight:800}
  :root[data-kd-ui="dark"] body .kdn-gr-plot.is-hist .avg span{background:#ffb089!important;color:#1a1206!important}
  html:root body .kdn-gr-plot .hbars{position:absolute;left:0;right:0;bottom:26px;top:0;z-index:2;pointer-events:none}
  html:root body .kdn-gr-plot .hbar{position:absolute;bottom:0;display:flex;flex-direction:column-reverse;margin:0 0 0 1.5px!important;padding:0!important;min-height:0!important;border:0!important;border-radius:5px 5px 0 0!important;background:none!important;box-shadow:none!important;cursor:pointer;pointer-events:auto;transition:filter .12s ease}
  html:root body .kdn-gr-plot .hbar>i{display:block;flex-basis:0;min-height:0}
  html:root body .kdn-gr-plot .hbar>i:last-child{border-radius:5px 5px 0 0}
  html:root body .kdn-gr-plot .hbar>b{position:absolute;left:50%;bottom:calc(100% + 3px);transform:translateX(-50%);font-family:var(--kdn-num-font);font-size:12.5px;font-weight:800;color:#e7e3dc;white-space:nowrap}
  html:root body .kdn-gr-plot .hbar:hover,html:root body .kdn-gr-plot .hbar.is-on{filter:brightness(1.12)}
  html:root body .kdn-gr-plot .hbar.is-on{outline:2px solid #fff;outline-offset:1px}
  html:not([data-kd-ui="dark"]):root body .kdn-gr-plot .hbar>b{color:var(--kdn-ink,#191f28)}
  html:not([data-kd-ui="dark"]):root body .kdn-gr-plot .hbar:hover,html:not([data-kd-ui="dark"]):root body .kdn-gr-plot .hbar.is-on{filter:brightness(.92)}
  html:not([data-kd-ui="dark"]):root body .kdn-gr-plot .hbar.is-on{outline-color:var(--kdn-ink,#191f28)}
  html:not([data-kd-ui="dark"]):root body .kdn-gr-plot.is-hist .zone{background:linear-gradient(180deg,color-mix(in srgb,var(--zc) 4%,transparent),color-mix(in srgb,var(--zc) 12%,transparent))!important}
  @media (prefers-reduced-motion:reduce){html:root body .kdn-gr-plot .hbar{transition:none}}
  /* 결과 표 반 칸: 칩이 학번 칸을 넘지 않게 고정 너비 */
  html:root body .kdn-app .teacher-grade-result-table :is(.class-head,.class-cell){width:62px!important;min-width:62px!important;padding-left:6px!important;padding-right:6px!important}
  html:root body .kdn-app .kgr-cls{padding:0 7px!important;gap:4px!important}
  /* 인쇄 항목 고르기 창 */
  .kpd-back{position:fixed;inset:0;z-index:4000;display:grid;place-items:center;padding:16px;background:rgba(20,23,28,.42);animation:kpd-fade .16s ease-out}
  .kpd{width:min(400px,100%);overflow:hidden;border-radius:16px;background:var(--kdn-surface,#fff);color:var(--kdn-ink,#191f28);box-shadow:0 24px 60px rgba(20,23,28,.28);animation:kpd-in .2s cubic-bezier(.2,.8,.2,1)}
  .kpd-head{display:flex;align-items:center;justify-content:space-between;padding:16px 18px;background:linear-gradient(100deg,#fff1e8,var(--kdn-surface,#fff) 75%);border-bottom:1px solid var(--kdn-line,#e5e8eb)}
  .kpd-head b{display:inline-flex;align-items:center;gap:8px;font-size:16px;font-weight:800}.kpd-head b svg{color:#c2410c}
  .kpd-x{display:grid;place-items:center;width:32px;height:32px;padding:0!important;border:0!important;background:none!important;box-shadow:none!important;border-radius:8px;color:var(--kdn-muted,#6b7684)}.kpd-x:hover{background:var(--kdn-surface-2,#f3f5f8)!important}
  .kpd-list{display:grid;gap:6px;padding:14px 18px}
  .kpd-list label{display:flex;align-items:center;gap:10px;min-height:42px;padding:0 12px;border:1px solid var(--kdn-line,#e5e8eb);border-radius:10px;font-size:15px;font-weight:600;cursor:pointer;transition:background-color .12s ease,border-color .12s ease}
  .kpd-list label:hover{background:var(--kdn-surface-2,#f6f7f9)}
  .kpd-list label.is-on{border-color:#f0b48f;background:#fff7f1}
  .kpd-list input{width:18px;height:18px;margin:0;accent-color:#c2410c}
  .kpd-scope{display:flex;align-items:center;gap:6px;flex-wrap:wrap;padding:0 18px 12px}
  .kpd-scope>span{margin-right:4px;font-size:14px;font-weight:700;color:var(--kdn-muted,#6b7684)}
  .kpd-scope button{height:32px;padding:0 12px;border-radius:999px;border:1px solid var(--kdn-line,#e5e8eb);font-size:14px;font-weight:600;font-variant-numeric:tabular-nums}
  .kpd-scope button.is-on{border-color:#c2410c;background:#c2410c;color:#fff}
  .kpd-foot{display:flex;justify-content:flex-end;gap:8px;padding:12px 18px 16px;border-top:1px solid var(--kdn-line,#e5e8eb)}
  .kpd-foot button{display:inline-flex;align-items:center;gap:6px;height:38px;padding:0 16px;border-radius:10px;font-size:15px;font-weight:700;transition:transform .1s ease,filter .12s ease}
  .kpd-foot button:active{transform:scale(.97)}
  .kpd-cancel{border:1px solid var(--kdn-line,#e5e8eb)!important;background:var(--kdn-surface,#fff)!important;color:var(--kdn-ink,#191f28)!important}
  .kpd-go{border:0!important;background:#c2410c!important;color:#fff!important}.kpd-go:hover{filter:brightness(1.06)}.kpd-go:disabled{opacity:.45;cursor:not-allowed}
  @keyframes kpd-fade{from{opacity:0}}@keyframes kpd-in{from{opacity:0;transform:translateY(8px) scale(.98)}}
  @media (prefers-reduced-motion:reduce){.kpd-back,.kpd{animation:none}.kpd-list label,.kpd-foot button{transition:none}}
  :root[data-kd-ui="dark"] .kpd{background:#1a1d23!important;color:#eef1f6!important}
  :root[data-kd-ui="dark"] .kpd-head{background:linear-gradient(100deg,rgba(232,89,12,.18),#1a1d23 75%)!important;border-color:#2c323b!important}
  :root[data-kd-ui="dark"] .kpd-list label,:root[data-kd-ui="dark"] .kpd-scope button,:root[data-kd-ui="dark"] .kpd-foot,:root[data-kd-ui="dark"] .kpd-cancel{border-color:#2c323b!important}
  :root[data-kd-ui="dark"] .kpd-list label.is-on{border-color:#7a3d1a!important;background:rgba(232,89,12,.12)!important}
  :root[data-kd-ui="dark"] .kpd-cancel{background:#22262d!important;color:#eef1f6!important}
  :root[data-kd-ui="dark"] .kpd-scope button.is-on{background:#e8590c!important;border-color:#e8590c!important}
  /* 학적 변동 확인(자퇴·전출·전입 후보) */
  html:root body .kdn-enroll{margin:0 0 12px;border:1px solid #f1d79a;border-radius:14px;background:linear-gradient(100deg,#fff8e6,var(--kdn-surface,#fff) 60%);overflow:hidden}
  html:root body .kdn-enroll>summary{display:flex;align-items:center;gap:10px;min-height:46px;padding:0 16px;cursor:pointer;list-style:none;font-size:15px;font-weight:800;color:#7a4b00}
  html:root body .kdn-enroll>summary::-webkit-details-marker{display:none}
  html:root body .kdn-enroll>summary span{display:inline-flex;align-items:center;gap:7px}
  html:root body .kdn-enroll>summary em{padding:1px 9px;border-radius:999px;background:#fde7b0;font-style:normal;font-size:13px;color:#7a4b00;font-variant-numeric:tabular-nums}
  html:root body .kdn-enroll>summary em b{font-weight:800}
  html:root body .kdn-enroll-scroll{max-height:320px;overflow:auto;padding:0 16px 14px}
  html:root body .kdn-enroll-table{width:100%;border-collapse:collapse;background:var(--kdn-surface,#fff);font-variant-numeric:tabular-nums}
  html:root body .kdn-enroll-table :is(th,td){border:1px solid #ecdcb5;padding:7px 10px;text-align:center;font-size:14px}
  html:root body .kdn-enroll-table th{position:sticky;top:0;background:#fdf1d3;font-size:13px;font-weight:700;color:#7a4b00}
  html:root body .kdn-enroll-table .num{font-family:var(--kdn-num-font)}
  html:root body .kdn-enroll-table .tag{display:inline-block;margin-right:7px;padding:1px 8px;border-radius:6px;font-size:12.5px;font-weight:800}
  html:root body .kdn-enroll-table .tag.is-left{background:#fde2d6;color:#a8380c}
  html:root body .kdn-enroll-table .tag.is-joined{background:#d9ecfb;color:#1c5a9c}
  html:root body .kdn-enroll-table .acts{display:inline-flex;gap:6px}
  html:root body .kdn-enroll-table .acts button{height:30px;padding:0 12px;border-radius:8px;border:1px solid var(--kdn-line,#d5dae1);background:var(--kdn-surface,#fff);font-size:13.5px;font-weight:700;color:var(--kdn-ink,#191f28);transition:background-color .12s ease,transform .1s ease}
  html:root body .kdn-enroll-table .acts button:hover{background:#fff4e8}
  html:root body .kdn-enroll-table .acts button:active{transform:scale(.97)}
  html:root body .kdn-enroll-table .acts button.is-main{border-color:#c2410c;background:#c2410c;color:#fff}
  html:root body .kdn-enroll-table .acts button.is-ghost{border-color:transparent;background:none;color:var(--kdn-muted,#6b7684)}
  html:root body .kdn-enroll-table .acts button:disabled{opacity:.45;cursor:not-allowed}
  @media (prefers-reduced-motion:reduce){html:root body .kdn-enroll-table .acts button{transition:none}}
  :root[data-kd-ui="dark"] body .kdn-enroll{border-color:#5a4520!important;background:linear-gradient(100deg,rgba(240,180,60,.12),#14171c 60%)!important}
  :root[data-kd-ui="dark"] body .kdn-enroll>summary{color:#f3cf7a!important}
  :root[data-kd-ui="dark"] body .kdn-enroll>summary em{background:rgba(240,180,60,.2)!important;color:#f3cf7a!important}
  :root[data-kd-ui="dark"] body .kdn-enroll-table{background:#14171c!important}
  :root[data-kd-ui="dark"] body .kdn-enroll-table :is(th,td){border-color:#3a3322!important;color:#e7e3dc}
  :root[data-kd-ui="dark"] body .kdn-enroll-table th{background:#2a2416!important;color:#f3cf7a!important}
  :root[data-kd-ui="dark"] body .kdn-enroll-table .acts button{background:#22262d!important;border-color:#363c46!important;color:#eef1f6!important}
  :root[data-kd-ui="dark"] body .kdn-enroll-table .acts button.is-main{background:#e8590c!important;border-color:#e8590c!important;color:#fff!important}
  :root[data-kd-ui="dark"] body .kdn-enroll-table .acts button.is-ghost{background:none!important;border-color:transparent!important;color:#9aa3ad!important}
  /* 학생 성적 입력·수정 창 — 바깥 여백 20, 상자 안 16, 칸 사이 12 */
  html:root body .student-score-editor.kse{width:min(720px,96vw);padding:0!important;display:flex;flex-direction:column;overflow:hidden;border-radius:18px;background:var(--kdn-surface,#fff);color:var(--kdn-ink,#191f28);font-family:inherit}
  html:root body .kse-head{display:flex;align-items:center;gap:14px;padding:16px 20px;background:linear-gradient(105deg,#fff1e8,var(--kdn-surface,#fff) 70%);border-bottom:1px solid var(--kdn-line,#e5e8eb)}
  html:root body .kse-av{display:grid;place-items:center;flex:none;width:44px;height:44px;border-radius:12px;background:linear-gradient(150deg,#f08a4b,#c2410c);color:#fff;font-size:19px;font-weight:800}
  html:root body .kse-title{display:grid;gap:2px;min-width:0;flex:1}
  html:root body .kse-title b{display:flex;align-items:baseline;gap:8px;font-size:19px;font-weight:800;letter-spacing:-.01em}
  html:root body .kse-title b small{font-size:14px;font-weight:700;color:var(--kdn-ink-soft,#4e5968);font-variant-numeric:tabular-nums}
  html:root body .kse-title>span{font-size:13px;font-weight:600;color:var(--kdn-muted,#6b7684)}
  html:root body .kse-x{display:grid;place-items:center;width:36px;height:36px;padding:0!important;border:0!important;border-radius:10px;background:none!important;color:var(--kdn-muted,#6b7684);cursor:pointer}
  html:root body .kse-x:hover{background:var(--kdn-surface-2,#f3f5f8)!important}
  html:root body .kse-body{display:grid;gap:12px;padding:16px 20px;overflow:auto;max-height:calc(90vh - 150px)}
  html:root body .kse-sec{--sc:#8b95a1;--sb:var(--kdn-surface,#fff);--sl:var(--kdn-line,#e5e8eb);--st:#f1f3f6;display:grid;gap:12px;padding:16px;border-radius:14px;background:var(--sb);border:1px solid var(--sl)}
  html:root body .kse-sec.is-w{--sc:#2457c5;--sb:#f6f9fe;--sl:#dbe5f6;--st:#e8effc}
  html:root body .kse-sec.is-p{--sc:#13804f;--sb:#f4faf7;--sl:#d5ebdf;--st:#e4f3ea}
  html:root body .kse-sec h3{display:flex;align-items:center;gap:8px;margin:0;font-size:15px;font-weight:800;line-height:1.2}
  html:root body .kse-sec h3::before{content:"";width:4px;height:15px;border-radius:2px;background:var(--sc)}
  html:root body .kse-id{display:grid;grid-template-columns:1.2fr 1.6fr 1fr 1fr;gap:12px}
  html:root body .kse label,html:root body .kse-field{display:grid;gap:6px;min-width:0;align-content:start}
  html:root body .kse label>span,html:root body .kse-lab{font-size:13px;font-weight:700;line-height:1.2;color:var(--kdn-ink-soft,#4e5968)}
  html:root body .kse input:not([type=checkbox]){width:100%;min-width:0;height:42px;min-height:0!important;margin:0;padding:0 12px;border:1px solid var(--kdn-line,#d5dae1);border-radius:10px;background:var(--kdn-surface,#fff);color:var(--kdn-ink,#191f28);font-size:15px;font-weight:600;text-align:left;outline:none;transition:border-color .12s ease,box-shadow .12s ease}
  html:root body .kse input.num{font-variant-numeric:tabular-nums}
  html:root body .kse input:not([type=checkbox]):focus{border-color:#e8590c;box-shadow:0 0 0 3px rgba(232,89,12,.16)}
  html:root body .kse input::placeholder{color:#a0a8b3;font-weight:500}
  html:root body .kse-status{display:flex;align-items:flex-end;gap:12px 24px;flex-wrap:wrap}
  html:root body .kse-seg{display:inline-flex;justify-self:start;gap:2px;padding:3px;border-radius:10px;background:var(--kdn-surface,#fff);border:1px solid var(--kdn-line,#d5dae1)}
  html:root body .kse-seg button{height:34px;min-height:0!important;padding:0 14px!important;border:0!important;border-radius:7px;background:none!important;font-size:14px;font-weight:700;color:var(--kdn-ink-soft,#4e5968);cursor:pointer;transition:background-color .12s ease,color .12s ease}
  html:root body .kse-seg button:hover{background:var(--kdn-surface-2,#f3f5f8)!important;color:var(--kdn-ink,#191f28)}
  html:root body .kse-seg button.is-on{background:#191f28!important;color:#fff}
  html:root body .kse-warn{display:flex;align-items:center;gap:8px;margin:0;padding:10px 12px;border-radius:10px;background:#fff7e0;border:1px solid #f1d79a;font-size:14px;font-weight:600;line-height:1.4;color:#7a4b00}
  html:root body .kse-warn svg{flex:none}
  html:root body .kse-cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:12px}
  html:root body .kse-card{display:grid;gap:10px;align-content:start;padding:14px;border-radius:12px;background:var(--kdn-surface,#fff);border:1px solid var(--sl)}
  html:root body .kse-card>label>span{font-size:14px;font-weight:700;color:var(--kdn-ink,#191f28)}
  html:root body .kse-card.is-empty{border-style:dashed}
  html:root body .kse-card.is-recog{border:1px solid var(--sc)}
  html:root body .kse-inp{position:relative}
  html:root body .kse-inp input{padding-right:60px!important;font-size:18px!important;font-weight:800!important;text-align:right!important}
  html:root body .kse-inp input::placeholder{font-size:15px}
  html:root body .kse-inp em{position:absolute;right:12px;top:50%;transform:translateY(-50%);font-style:normal;font-size:13px;font-weight:600;color:var(--kdn-muted,#6b7684);font-variant-numeric:tabular-nums;pointer-events:none}
  html:root body .kse label.kse-recog{display:inline-flex;align-items:center;gap:6px;justify-self:start;height:28px;padding:0 10px 0 8px;border-radius:999px;background:var(--kdn-surface-2,#f3f5f8);font-size:13px;font-weight:700;color:var(--kdn-ink-soft,#4e5968);cursor:pointer}
  html:root body .kse label.kse-recog input{width:15px;height:15px;min-height:0!important;padding:0!important;margin:0;accent-color:var(--sc)}
  html:root body .kse-card.is-recog label.kse-recog{background:var(--st);color:var(--sc)}
  html:root body .kse-helper{display:grid;grid-template-columns:max-content 64px max-content 1fr;align-items:center;gap:6px;white-space:nowrap;font-size:13px;font-weight:600;color:var(--kdn-ink-soft,#4e5968)}
  html:root body .kse-helper input{height:32px!important;padding:0 6px!important;text-align:center!important;font-size:14px!important}
  html:root body .kse-helper button{justify-self:end;height:32px;min-height:0!important;padding:0 10px!important;border-radius:8px;border:1px solid var(--sc)!important;background:var(--kdn-surface,#fff)!important;color:var(--sc)!important;font-size:13px;font-weight:700;white-space:nowrap;cursor:pointer}
  html:root body .kse-helper button:disabled{opacity:.5;cursor:not-allowed}
  html:root body .kse-none{margin:0;font-size:14px;color:var(--kdn-muted,#6b7684)}
  html:root body .kse-foot{display:flex;align-items:center;gap:8px;padding:14px 20px;border-top:1px solid var(--kdn-line,#e5e8eb);background:var(--kdn-surface,#fff)}
  html:root body .kse-foot>span{flex:1}
  html:root body .kse-foot button{display:inline-flex;align-items:center;gap:6px;height:40px;min-height:0!important;padding:0 16px!important;border-radius:10px;font-size:15px;font-weight:700;cursor:pointer;transition:transform .1s ease,filter .12s ease}
  html:root body .kse-foot button:active{transform:scale(.97)}
  html:root body .kse-cancel{border:1px solid var(--kdn-line,#d5dae1)!important;background:var(--kdn-surface,#fff)!important;color:var(--kdn-ink,#191f28)!important}
  html:root body .kse-save{border:0!important;background:#c2410c!important;color:#fff!important}
  html:root body .kse-save:hover{filter:brightness(1.06)}
  html:root body .kse-reset{border:1px solid #efc8c1!important;background:#fff6f4!important;color:#a24a3f!important}
  @media (max-width:640px){html:root body .kse-id{grid-template-columns:1fr 1fr}}
  @media (prefers-reduced-motion:reduce){html:root body .kse input,html:root body .kse-seg button,html:root body .kse-foot button{transition:none}}
  :root[data-kd-ui="dark"] body .student-score-editor.kse,:root[data-kd-ui="dark"] body .kse-foot{background:#1a1d23!important;color:#eef1f6!important;border-color:#2c323b!important}
  :root[data-kd-ui="dark"] body .kse-head{background:linear-gradient(105deg,rgba(232,89,12,.18),#1a1d23 70%)!important;border-color:#2c323b!important}
  :root[data-kd-ui="dark"] body .kse-title b{color:#eef1f6!important}
  :root[data-kd-ui="dark"] body .kse input:not([type=checkbox]){background:#14171c!important;border-color:#363c46!important;color:#eef1f6!important}
  :root[data-kd-ui="dark"] body .kse-sec{--sb:rgba(255,255,255,.02);--sl:#2c323b;--st:#22262d;background:var(--sb)!important;border-color:var(--sl)!important}
  :root[data-kd-ui="dark"] body .kse-sec.is-w{--sc:#7aaeef;--sb:rgba(36,87,197,.07);--sl:#2a3a5c;--st:rgba(122,174,239,.16)}
  :root[data-kd-ui="dark"] body .kse-sec.is-p{--sc:#73cd9f;--sb:rgba(19,128,79,.07);--sl:#24473a;--st:rgba(115,205,159,.16)}
  :root[data-kd-ui="dark"] body .kse-card{background:#1a1d23!important;border-color:var(--sl)!important}
  :root[data-kd-ui="dark"] body .kse-card.is-recog{border-color:var(--sc)!important}
  :root[data-kd-ui="dark"] body .kse-card>label>span{color:#eef1f6!important}
  :root[data-kd-ui="dark"] body .kse-seg{background:#14171c!important;border-color:#363c46!important}
  :root[data-kd-ui="dark"] body .kse-seg button:hover{background:#22262d!important}
  :root[data-kd-ui="dark"] body .kse-seg button.is-on{background:#eef1f6!important;color:#14171c!important}
  :root[data-kd-ui="dark"] body .kse-warn{background:rgba(240,180,60,.12)!important;border-color:#5a4520!important;color:#f3cf7a!important}
  :root[data-kd-ui="dark"] body .kse label.kse-recog{background:#22262d!important;color:#c9d0db!important}
  :root[data-kd-ui="dark"] body .kse-card.is-recog label.kse-recog{background:var(--st)!important;color:var(--sc)!important}
  :root[data-kd-ui="dark"] body .kse-helper{color:#c9d0db!important}
  :root[data-kd-ui="dark"] body .kse-helper button{background:#14171c!important;border-color:var(--sc)!important;color:var(--sc)!important}
  :root[data-kd-ui="dark"] body .kse-cancel{background:#22262d!important;border-color:#363c46!important;color:#eef1f6!important}
  :root[data-kd-ui="dark"] body .kse-save{background:#e8590c!important}
  :root[data-kd-ui="dark"] body .kse-reset{background:rgba(220,80,60,.12)!important;border-color:#5c2f2a!important;color:#f2a08f!important}
  .kgr-empty{margin:0;font-size:13px;color:var(--kdn-muted)}
  .kgr-notes{margin:0!important}
  [data-kd-ui="dark"] .kgr-box{background:#14171c;border-color:#2c323b}
  
  [data-kd-ui="dark"] .kgr-cuts .gd{color:#0f1420}
  [data-kd-ui="dark"] .kgr-stats .av dd{color:#ff9a63}
  @media (prefers-reduced-motion:reduce){.kgr-cuts button{transition:none}}
  /* 성적 산출 결과(요약·표): 주황 일색 → 등급은 파랑 단계 한 줄, 주황은 평균 표시 하나만. 줄 높이·글자를 다른 탭 크기로 줄이고, 표는 내용 너비만큼 */
  html:root[data-kd-ui="dark"] body .kdn-app .kdg-ladder2 :is(.c0,.c1) :is(.gd,.track b.in){color:#0f1a33!important}html:root[data-kd-ui="dark"] body .kdn-app .kdg-ladder2 :is(.c2,.c3,.c4) :is(.gd,.track b.in){color:#eef2ff!important}
  html:root body .kdn-app .teacher-grade-analyzer table.teacher-grade-result-table{width:100%!important;min-width:0!important}
  html:root body .kdn-app .teacher-grade-analyzer table.teacher-grade-result-table thead th{padding:8px 16px!important;font-size:12.5px!important;background:var(--kdn-surface-2)!important;color:var(--kdn-ink-soft)!important}
  html:root body .kdn-app .teacher-grade-analyzer table.teacher-grade-result-table thead th.score-head{color:#1f4fa3!important}html:root[data-kd-ui="dark"] body .kdn-app .teacher-grade-analyzer table.teacher-grade-result-table thead th.score-head{color:#9db8ff!important}
  html:root body .kdn-app .teacher-grade-analyzer table.teacher-grade-result-table td{padding:7px 16px!important;font-size:13.5px!important}
  html:root body .kdn-app .teacher-grade-analyzer table.teacher-grade-result-table :is(th.score-head,td.score-cell,th.rank-head,td.rank-cell){min-width:0!important;width:auto!important}
  html:root body .kdn-app .teacher-grade-analyzer table.teacher-grade-result-table td.score-cell b{font-size:15px!important}
  html:root body .kdn-app .teacher-grade-analyzer table.teacher-grade-result-table td.rank-cell{font-size:14px!important}
  html:root body .kdn-app .teacher-grade-analyzer table.teacher-grade-result-table td.student-name-cell b{font-size:14px!important}
  html:root body .kdn-app .teacher-grade-analyzer table.teacher-grade-result-table td.student-id-cell b{font-size:13px!important}
  :root:not([data-kd-ui="dark"])[data-kd-hero="hud"] .kdb-hlink{border-radius:999px}
  :root:not([data-kd-ui="dark"])[data-kd-hero="hud"] .kdb-dock-tag{border-radius:999px;padding:3px 10px}
  :root:not([data-kd-ui="dark"])[data-kd-hero="hud"] .kdb-console{border-radius:12px!important}
  :root:not([data-kd-ui="dark"])[data-kd-hero="hud"] .kdb-console kbd{border-radius:6px!important}
  :root:not([data-kd-ui="dark"])[data-kd-hero="hud"] .kdb-qlinks button{border-radius:999px!important}
  /* 홈 바로가기: 번호 없이 아이콘 칸 + 이름 + 한 줄 설명, 시험 기간 줄만 주황 한 가지 */
  .kdb-dock .kdb-tiles{gap:10px}
  .kdb-dock .kdb-tile{display:grid!important;grid-template-columns:40px minmax(0,1fr)!important;grid-template-rows:auto auto;column-gap:12px;row-gap:1px;align-items:center;align-content:center!important;min-height:74px!important;padding:14px 36px 14px 14px!important;border:1px solid var(--kdn-line,#e5e8eb)!important;border-radius:14px!important;background:var(--kdn-surface,#fff)!important;box-shadow:none!important;transition:border-color .15s ease,background-color .15s ease,transform .15s cubic-bezier(.23,1,.32,1)!important}
  .kdb-dock .kdb-tile:hover{border-color:color-mix(in srgb,var(--kdn-ink,#191f28) 28%,var(--kdn-line,#e5e8eb))!important;background:var(--kdn-surface-2,#f7f8f9)!important;transform:translateY(-1px)!important;box-shadow:none!important}
  .kdb-dock .kdb-tile .ic{position:static!important;grid-row:1/3;display:grid;place-items:center;width:40px;height:40px;border-radius:11px;background:var(--kdn-surface-2,#f2f4f6);color:var(--kdn-ink-soft,#4e5968)!important}
  .kdb-dock .kdb-tile .ic svg{width:20px;height:20px}
  .kdb-dock .kdb-tile b{font-family:inherit!important;font-size:15.5px!important;font-weight:700!important;letter-spacing:-.01em;color:var(--kdn-ink,#191f28)!important;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .kdb-dock .kdb-tile small{font-family:inherit!important;font-size:13px!important;color:var(--kdn-muted,#6b7684)!important;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .kdb-dock .kdb-tile .ar{right:14px!important;top:50%;bottom:auto!important;margin-top:-8px;color:var(--kdn-muted,#6b7684)!important;opacity:0!important;transition:opacity .15s ease,transform .18s ease}
  .kdb-dock .kdb-tile:hover .ar{opacity:1!important;transform:translateX(3px)}
  .kdb-dock .kdb-tiles.is-zone .kdb-tile .ic{background:color-mix(in srgb,#d9561a 12%,var(--kdn-surface,#fff));color:#c2410c!important}
  .kdb-dock .kdb-tiles.is-zone .kdb-tile{border-color:color-mix(in srgb,#d9561a 28%,var(--kdn-line,#e5e8eb))!important}
  .kdb-dock .kdb-tile .no{display:none}
  :root[data-kd-ui="dark"] .kdb-dock .kdb-tiles.is-zone .kdb-tile .ic{color:#ff9a63!important}
  @media (prefers-reduced-motion:reduce){.kdb-dock .kdb-tile{transition:none!important}.kdb-dock .kdb-tile:hover{transform:none!important}}
  .kdn-classmates{display:grid;gap:10px}
  .kdn-classmates .hd{font-size:13.5px;font-weight:700;color:var(--kdn-muted)}
  .kdn-classmates .list{display:grid;grid-template-columns:repeat(auto-fill,minmax(120px,1fr));gap:6px}
  .kdn-classmates button{display:flex;align-items:center;gap:8px;min-height:44px;padding:0 12px;border-radius:12px;border:1px solid var(--kdn-line);background:var(--kdn-surface-2);color:var(--kdn-ink);font:inherit;font-size:15px;font-weight:700;text-align:left;cursor:pointer;transition:border-color .15s ease,background-color .15s ease}
  .kdn-classmates button:hover{border-color:var(--kdn-accent);background:var(--kdn-surface)}.kdn-classmates button:active{transform:scale(.98)}
  .kdn-classmates em{display:inline-grid;place-items:center;flex:none;min-width:26px;height:26px;border-radius:8px;background:var(--kdn-surface);font-style:normal;font-size:13px;font-weight:800;color:var(--kdn-ink-soft);font-variant-numeric:tabular-nums}
  /* 최성보 현황: 과목 × 반 색 칸 */
  .kdm-heat{display:grid;gap:10px;margin:0 0 14px;padding:14px 16px;border-radius:16px;border:1px solid var(--kdn-line);background:var(--kdn-surface)}
  .kdm-heat .hd{display:flex;flex-wrap:wrap;align-items:center;gap:8px 14px}.kdm-heat .hd b{font-size:16px;color:var(--kdn-ink)}
  .kdm-heat .lg{display:flex;align-items:center;gap:6px;font-size:13px;color:var(--kdn-ink-soft)}.kdm-heat .lg i{width:12px;height:12px;border-radius:3px}.kdm-heat .lg i.f{background:#dc2626}.kdm-heat .lg i.r{margin-left:6px;background:#ea8a3c}
  .kdm-heat .tw{overflow-x:auto;border:1px solid var(--kdn-line);border-radius:12px}
  .kdm-heat table{width:100%;border-collapse:collapse;font-size:14px}
  .kdm-heat th,.kdm-heat td{padding:5px;border-right:1px solid var(--kdn-line);border-bottom:1px solid var(--kdn-line);text-align:center}
  .kdm-heat tr>*:last-child{border-right:0}.kdm-heat tbody tr:last-child>*{border-bottom:0}
  .kdm-heat thead th{background:var(--kdn-surface-2);font-size:13.5px;font-weight:800;color:var(--kdn-ink-soft)}
  .kdm-heat tbody th{text-align:left;padding:6px 10px;font-weight:700;color:var(--kdn-ink);white-space:nowrap}
  .kdm-heat td button{display:inline-flex;align-items:center;justify-content:center;gap:4px;width:100%;min-width:44px;height:34px;border:0;border-radius:8px;font:inherit;font-weight:800;cursor:pointer;transition:transform .12s ease}
  .kdm-heat td button.f{background:rgb(220 38 38 / var(--a));color:#7f1d1d}.kdm-heat td button.r{background:rgb(234 138 60 / var(--a));color:#5a2a06}
  :root[data-kd-ui="dark"] .kdm-heat td button.f{color:#fee2e2}:root[data-kd-ui="dark"] .kdm-heat td button.r{color:#ffedd5}
  .kdm-heat td button em{font-style:normal;font-weight:700;opacity:.85}
  .kdm-heat td button:hover{transform:scale(1.04)}.kdm-heat td button:focus-visible{outline:2px solid var(--kdn-accent);outline-offset:2px}
  .kdm-heat td .z{color:var(--kdn-muted)}
  .kdm-heat td.sum{font-size:13.5px;color:var(--kdn-ink-soft);white-space:nowrap}.kdm-heat td.sum b{color:#b42318}
  :root[data-kd-ui="dark"] .kdm-heat td.sum b{color:#fca5a5}
  @media (prefers-reduced-motion: reduce){.kdm-heat td button,.kdn-classmates button{transition:none}.kdm-heat td button:hover{transform:none}}
  /* ===== 학생 요약(상담·대입 결과 위) 얇게: 이름 줄 + [9등급 눈금 | 지표 4칸] 두 줄, 단색 바탕 ===== */
  @media (min-width:761px){
    .kdn-app .kdn-sumb{display:grid!important;grid-template-columns:minmax(0,1.25fr) minmax(0,1fr);gap:10px 28px!important;padding:16px 20px!important;border-radius:16px!important;background:#1d1f26!important}
    .kdn-app .kdn-sumb-top{grid-column:1/-1;align-items:center!important}
    .kdn-app .kdn-sumb-id{flex-direction:row!important;align-items:center;flex-wrap:wrap;gap:8px 14px!important}
    .kdn-app .kdn-sumb-eyebrow{display:none!important}
    .kdn-app .kdn-sumb-name b{font-size:24px!important}.kdn-app .kdn-sumb-name span{font-size:15px!important}
    .kdn-app .kdn-sumb-cta{min-height:38px!important;padding:0 14px!important;font-size:14px!important}
    .kdn-app .kdn-sumb-scale{gap:4px!important;align-self:center}
    .kdn-app .kdn-sumb-scale-head{font-size:13px!important}
    .kdn-app .kdn-sumb-track{height:44px!important}.kdn-app .kdn-sumb-track .bar{top:28px!important;height:8px!important;background:#3a3d47!important}
    /* 9등급 눈금 다시: 값 글자는 막대 위 자기 줄, 눈금선은 빼고 숫자만 막대 아래(겹침 없음) */
    .kdn-app .kdn-sumb-track .tick{display:none!important}
    .kdn-app .kdn-sumb-track .tip{top:0!important;font-size:18px!important;line-height:22px}
    .kdn-app .kdn-sumb-track .mark{top:24px!important;height:16px!important;width:4px!important;box-shadow:0 0 0 2px #1d1f26,0 0 0 4px #ff7a3d!important}
    .kdn-app .kdn-sumb-track .band{top:25px!important;height:14px!important}
    .kdn-app .kdn-sumb-track .ghost{top:25px!important;height:14px!important;width:2px!important;background:#c3c7cf!important}
    .kdn-app .kdn-sumb-axis{height:18px;margin-top:2px!important;font-size:13px!important;color:#b9bec8!important}
    .kdn-app .kdn-sumb-axis span:first-child{transform:none!important}.kdn-app .kdn-sumb-axis span:last-child{transform:translateX(-100%)!important}
    .kdn-app .kdn-sumb-stats{display:grid!important;grid-template-columns:repeat(auto-fit,minmax(96px,1fr));gap:0!important;align-self:center;border:1px solid #33363f;border-radius:12px;overflow:hidden;padding:0!important;margin:0!important}
    .kdn-app .kdn-sumb-stats>div{padding:8px 12px!important;border-left:1px solid #33363f;border-top:0!important}
    .kdn-app .kdn-sumb-stats>div:first-child{border-left:0}
    .kdn-app .kdn-sumb-stats b{font-size:20px!important}
    /* 상담 머리: 부제 숨기고 한 줄, 화면 구성은 낮은 버튼 줄 */
    .kdn-app .kd-consult-toolbar p{display:none}
    .kdn-app .kd-consult-toolbar h3{margin:0;font-size:18px}
    .kdn-app .kd-consult-modes{display:inline-flex!important;justify-self:start;gap:2px!important;padding:3px!important;border-radius:10px!important}
    .kdn-app .kd-consult-modes button{display:inline-flex!important;align-items:center;padding:6px 14px!important;border-radius:8px!important}
    .kdn-app .kd-consult-modes button small{display:none}
  }
  /* ===== 성적 산출 2·3단계 정리(2026-12): 글자 단계 · 뜻 색 · 고르기와 실행 단추 구분 =====
     글자: 13 표 머리·작은 표시 / 14 단추·고르기·보조 글 / 15 읽는 글·표 값 / 17 묶음 제목 / 20 단계 제목, 숫자는 고정폭.
     뜻 색: 지필=파랑 · 수행=초록 · 결과·등급=주황 · 최성보=청록 · 주의=호박. 보라·남색은 쓰지 않음.
     고르기(탭·둘 중 하나)는 옅은 바탕 위 흰 칸, 실행은 꽉 찬 주황 단추 하나 + 테두리 단추. */
  .kdn-app .teacher-grade-analyzer{--tg-w:#2457c5;--tg-w-s:#eaf0fc;--tg-w-l:#cfdcf6;--tg-p:#13804f;--tg-p-s:#e6f4ec;--tg-p-l:#c4e3d1;--tg-r:#c2410c;--tg-r-s:#fdeee5;--tg-r-l:#f3cdb6;--tg-m:#0e7c86;--tg-a:#8a5a0b;--tg-a-s:#fff4dc;--tg-a-l:#f1d7a0;--tg-ok:#15803d}
  :root[data-kd-ui="dark"] .kdn-app .teacher-grade-analyzer{--tg-w:#9db8ff;--tg-w-s:#1c2a4a;--tg-w-l:#2b3a5e;--tg-p:#7ad9a6;--tg-p-s:#16352a;--tg-p-l:#24503d;--tg-r:#ff9a63;--tg-r-s:#3a2216;--tg-r-l:#5a3420;--tg-m:#5fd0d8;--tg-a:#f2c58a;--tg-a-s:#3a2a17;--tg-a-l:#5a4220;--tg-ok:#86efac}
  .kdn-app .teacher-grade-analyzer :is(.kdn-cc,.kdn-gate,.kdn-rs-head,.kdg-card) :is(input,b,td,.sum,.mx){font-variant-numeric:tabular-nums}
  /* 2단계 머리: 제목 한 줄 + 합계·저장 상태 */
  .kdn-app .teacher-grade-analyzer .kdn-cc-head b{font-size:20px!important;font-weight:700!important;line-height:1.35}
  .kdn-app .teacher-grade-analyzer .kdn-cc-total{font-size:14px!important;font-weight:700!important;padding:5px 12px!important}
  .kdn-app .teacher-grade-analyzer .kdn-cc-savestate{display:inline-flex;gap:5px;height:30px!important;font-size:13px!important;font-weight:700!important}
  /* 반영비율 띠: 지필은 파랑 단계, 수행은 초록 단계 */
  .kdn-app .teacher-grade-analyzer .kdn-cc-bar{height:34px!important;border-radius:9px!important}
  .kdn-app .teacher-grade-analyzer .kdn-cc-bar i{font-size:13px!important;font-weight:700!important}
  .kdn-app .teacher-grade-analyzer .kdn-cc-bar .is-w.n0{background:#2457c5!important}.kdn-app .teacher-grade-analyzer .kdn-cc-bar .is-w.n1{background:#3a6fd8!important}.kdn-app .teacher-grade-analyzer .kdn-cc-bar .is-w.n2{background:#86a9ef!important;color:#10295e!important}
  .kdn-app .teacher-grade-analyzer .kdn-cc-bar .is-p.n0{background:#13804f!important}.kdn-app .teacher-grade-analyzer .kdn-cc-bar .is-p.n1{background:#2e9d68!important}.kdn-app .teacher-grade-analyzer .kdn-cc-bar .is-p.n2{background:#8fd0ad!important;color:#0b3d25!important}
  /* 지필·수행 두 표 */
  .kdn-app .teacher-grade-analyzer .kdn-cc-cols{grid-template-columns:minmax(0,1fr) minmax(0,1.2fr)!important}
  .kdn-app .teacher-grade-analyzer .kdn-cc-sec{padding:16px 18px!important}
  .kdn-app .teacher-grade-analyzer .kdn-cc-sec h4{font-size:17px!important;font-weight:700!important;gap:10px!important;margin:0 0 12px!important}
  .kdn-app .teacher-grade-analyzer .kdn-cc-sec .dot{background:var(--tg-w)!important}.kdn-app .teacher-grade-analyzer .kdn-cc-sec.is-p .dot{background:var(--tg-p)!important}
  .kdn-app .teacher-grade-analyzer .kdn-cc-sec .sum{font-size:20px!important;font-weight:700!important;color:var(--tg-w)!important}.kdn-app .teacher-grade-analyzer .kdn-cc-sec.is-p .sum{color:var(--tg-p)!important}
  .kdn-app .teacher-grade-analyzer .kdn-cc-row{grid-template-columns:minmax(7.5em,1fr) 80px 96px 112px 44px!important;min-height:48px}
  .kdn-app .teacher-grade-analyzer .kdn-cc-row>*{min-height:48px!important}
  .kdn-app .teacher-grade-analyzer .kdn-cc-row b{font-size:15px!important;font-weight:700!important}
  .kdn-app .teacher-grade-analyzer .kdn-cc-row .mx{font-size:15px!important;font-weight:600!important}
  .kdn-app .teacher-grade-analyzer .kdn-cc-row .tag{padding:2px 8px!important;border-radius:6px!important;font-size:13px!important;font-weight:700!important}
  .kdn-app .teacher-grade-analyzer .kdn-cc-row.is-hd,.kdn-app .teacher-grade-analyzer .kdn-cc-row.is-hd>*{min-height:38px!important}
  .kdn-app .teacher-grade-analyzer .kdn-cc-row.is-hd{background:var(--tg-w-s)!important}.kdn-app .teacher-grade-analyzer .kdn-cc-sec.is-p .kdn-cc-row.is-hd{background:var(--tg-p-s)!important}
  .kdn-app .teacher-grade-analyzer .kdn-cc-row.is-hd>span{font-size:13px!important;font-weight:700!important;color:var(--tg-w)!important}.kdn-app .teacher-grade-analyzer .kdn-cc-sec.is-p .kdn-cc-row.is-hd>span{color:var(--tg-p)!important}
  .kdn-app .teacher-grade-analyzer .kdn-cc-row .kdn-cc-inp{font-size:14px!important;font-weight:600!important}
  .kdn-app .teacher-grade-analyzer .kdn-cc-row .kdn-cc-inp input{width:62px!important;height:36px!important;font-size:16px!important;font-weight:700!important;text-align:center!important}
  .kdn-app .teacher-grade-analyzer .kdn-cc-row .kdn-cc-name{font-size:15px!important;font-weight:600!important}
  .kdn-app .teacher-grade-analyzer .kdn-cc-max input{height:32px!important;font-size:15px!important;text-align:center}
  .kdn-app .teacher-grade-analyzer .kdn-cc-x{display:inline-grid;place-items:center;width:30px!important;height:30px!important;padding:0;border:1px solid var(--kdn-line)!important;border-radius:8px!important;background:var(--kdn-surface)!important;color:var(--kdn-muted)!important;transition:color .15s ease,border-color .15s ease,background-color .15s ease}
  .kdn-app .teacher-grade-analyzer .kdn-cc-x:hover:not(:disabled){color:#b42318!important;border-color:color-mix(in srgb,#dc2626 45%,var(--kdn-line))!important;background:color-mix(in srgb,#dc2626 6%,var(--kdn-surface))!important}
  .kdn-app .teacher-grade-analyzer .kdn-cc-add{min-height:42px;font-size:14px!important;font-weight:700!important}
  .kdn-app .teacher-grade-analyzer .kdn-cc-empty{font-size:15px!important}
  /* 고르기(석차등급·과목 구분·성취도): 옅은 바탕 위 흰 칸 = 고른 것(실행 단추와 다른 모양) */
  .kdn-app .teacher-grade-analyzer .kdn-cc-opts{padding:16px 18px!important;gap:14px 0!important}
  .kdn-app .teacher-grade-analyzer .kdn-cc-opt small{font-size:14px!important;font-weight:600!important;color:var(--kdn-ink-soft)!important}
  .kdn-app .teacher-grade-analyzer .kdn-cc-seg{padding:3px!important;gap:2px!important;border-radius:10px!important;background:var(--kdn-surface-2)!important;border:1px solid var(--kdn-line)}
  .kdn-app .teacher-grade-analyzer .kdn-cc-seg button{min-height:36px!important;border-radius:8px!important;font-size:14px!important;font-weight:600!important;color:var(--kdn-muted)!important;background:transparent!important;transition:color .15s ease,background-color .15s ease}
  .kdn-app .teacher-grade-analyzer .kdn-cc-seg button:hover:not(:disabled):not([aria-pressed="true"]){color:var(--kdn-ink)!important}
  .kdn-app .teacher-grade-analyzer .kdn-cc-seg button[aria-pressed="true"],:root[data-kd-ui="dark"] .kdn-app .teacher-grade-analyzer .kdn-cc-seg button[aria-pressed="true"]{background:var(--kdn-surface)!important;color:var(--kdn-accent-text)!important;font-weight:700!important;box-shadow:0 1px 3px rgba(16,24,40,.14),0 0 0 1px color-mix(in srgb,var(--kdn-accent) 40%,transparent)!important}
  :root[data-kd-ui="dark"] .kdn-app .teacher-grade-analyzer .kdn-cc-seg button[aria-pressed="true"]{background:#33343b!important}
  /* 성취도 기준 한 줄: 상자 대신 가는 선 아래 글 */
  .kdn-app .teacher-grade-analyzer .kdn-cc-rule{padding:12px 0 0!important;border-radius:0!important;border-top:1px solid var(--kdn-line);background:transparent!important;gap:4px!important}
  .kdn-app .teacher-grade-analyzer .kdn-cc-rule b{font-size:15px!important;font-weight:700!important;color:var(--tg-r)!important}
  .kdn-app .teacher-grade-analyzer .kdn-cc-rule span{font-size:14px!important;color:var(--kdn-ink-soft)!important}
  /* 추정분할 컷: 안내 한 줄(호박색) + 같은 크기 입력칸 */
  .kdn-app .teacher-grade-analyzer .kdn-cc-manual{flex:1 1 100%}
  .kdn-app .teacher-grade-analyzer .kdn-cc-manual .tg-cut-note{margin:0!important;padding:8px 12px!important;border-radius:10px!important;border:1px solid var(--tg-a-l);background:var(--tg-a-s)!important;color:var(--tg-a)!important;font-size:14px!important;line-height:1.5!important}
  .kdn-app .teacher-grade-analyzer .kdn-cc-manual .tg-cut-grid{grid-template-columns:repeat(auto-fill,minmax(112px,1fr))!important;gap:10px!important;margin-top:10px!important}
  .kdn-app .teacher-grade-analyzer .kdn-cc-manual .tg-cut-grid label{display:grid;gap:4px}
  .kdn-app .teacher-grade-analyzer .kdn-cc-manual .tg-cut-grid label span{font-size:13px;font-weight:700;color:var(--tg-r)}
  .kdn-app .teacher-grade-analyzer .kdn-cc-manual .tg-cut-grid input{width:100%;box-sizing:border-box;height:40px;padding:0 10px;border:1.5px solid var(--kdn-control-line);border-radius:10px;background:var(--kdn-surface);color:var(--kdn-ink);font:inherit;font-size:16px;font-weight:700;text-align:center;font-variant-numeric:tabular-nums}
  .kdn-app .teacher-grade-analyzer .kdn-cc-manual .tg-cut-grid input:focus{outline:none;border-color:var(--kdn-accent)}
  /* 산출 규칙·프리셋: 접힌 한 줄 */
  .kdn-app .teacher-grade-analyzer .kdn-cc-rules summary{padding:14px 18px!important;font-size:14px!important}
  .kdn-app .teacher-grade-analyzer .kdn-cc-rules summary b{font-size:15px!important;font-weight:700!important}
  .kdn-app .teacher-grade-analyzer .kdn-cc-rules li{font-size:14px!important;font-weight:600!important}
  .kdn-app .teacher-grade-analyzer .kdn-cc-rules p{margin:10px 18px!important;font-size:15px!important;line-height:1.65!important;color:var(--kdn-ink-soft)!important}
  .kdn-app .teacher-grade-analyzer .kd-criteria-presets{margin-top:12px!important;padding:12px 18px!important;border-radius:16px!important;border-color:var(--kdn-line)!important;background:var(--kdn-surface)!important}
  .kdn-app .teacher-grade-analyzer .kd-criteria-presets summary b{font-size:15px!important;font-weight:700!important}
  .kdn-app .teacher-grade-analyzer .kd-criteria-presets summary span{font-size:14px!important}
  /* 저장 3칸: 보라 없이 중립 상자, 지금 할 칸만 주황, 끝난 칸은 초록 체크 */
  .kdn-app .teacher-grade-analyzer .kdn-gate{margin-top:12px!important;gap:12px!important;padding:16px 18px 4px!important;border:1px solid var(--kdn-line)!important;border-radius:16px!important;background:var(--kdn-surface)!important}
  .kdn-app .teacher-grade-analyzer .kdn-gate-head{align-items:center!important}
  .kdn-app .teacher-grade-analyzer .kdn-gate-head b{font-size:17px!important;font-weight:700!important}
  .kdn-app .teacher-grade-analyzer .kdn-gate-head span.is-ok{display:inline-flex;align-items:center;gap:4px;font-size:14px!important;font-weight:700;color:var(--tg-ok)!important}
  .kdn-app .teacher-grade-analyzer .kdn-gate-steps li{--gate:var(--kdn-accent)!important;padding:14px 16px!important;border-color:var(--kdn-line)!important;background:var(--kdn-surface)!important;box-shadow:none!important}
  .kdn-app .teacher-grade-analyzer .kdn-gate-steps li b{font-size:15px!important;font-weight:700!important}
  .kdn-app .teacher-grade-analyzer .kdn-gate-steps li small{font-size:13px!important;line-height:1.45!important}
  .kdn-app .teacher-grade-analyzer .kdn-gate-steps li i{width:30px!important;height:30px!important;font-size:14px!important;font-weight:700!important}
  .kdn-app .teacher-grade-analyzer .kdn-gate-steps li.is-now{border-color:color-mix(in srgb,var(--kdn-accent) 60%,var(--kdn-line))!important;background:var(--kdn-accent-soft)!important}
  .kdn-app .teacher-grade-analyzer .kdn-gate-steps li.is-now i{background:var(--kdn-accent)!important;border-color:var(--kdn-accent)!important;color:var(--kdn-accent-ink)!important}
  .kdn-app .teacher-grade-analyzer .kdn-gate-steps li.is-done i{background:var(--tg-ok)!important;border-color:var(--tg-ok)!important;color:var(--kdn-surface)!important}
  .kdn-app .teacher-grade-analyzer .kdn-gate-steps li button{height:40px!important;padding:0 16px!important;border-radius:10px!important;background:var(--kdn-accent)!important;color:var(--kdn-accent-ink)!important;font-size:14px!important;font-weight:700!important}
  .kdn-app .teacher-grade-analyzer .kdn-gate-steps li.is-todo button{background:var(--kdn-surface)!important;color:var(--kdn-muted)!important;border:1px solid var(--kdn-line)!important;opacity:1!important}
  .kdn-app .teacher-grade-analyzer .kdn-gate-steps li.is-done button{background:transparent!important;color:var(--tg-ok)!important;border:0!important;padding:0 4px!important}
  /* 이전·다음: 테두리 단추 + 꽉 찬 주황 단추 하나 */
  .kdn-app .teacher-grade-analyzer .kdn-step-next{border-top-color:var(--kdn-line)}
  .kdn-app .teacher-grade-analyzer .kdn-step-next span{font-size:14px!important;color:var(--kdn-muted)!important}
  .kdn-app .teacher-grade-analyzer .kdn-step-next button{min-height:44px!important;padding:0 20px!important;border-radius:10px!important;font-size:15px!important;font-weight:700!important}
  .kdn-app .teacher-grade-analyzer .kdn-step-next button:disabled{background:var(--kdn-surface-2)!important;color:var(--kdn-muted)!important;opacity:1!important;border:1px solid var(--kdn-line)!important}
  .kdn-app .teacher-grade-analyzer .kdn-step-next button:hover:not(:disabled):not(.kdn-step-prev){filter:brightness(1.06)}
  .kdn-app .teacher-grade-analyzer .kdn-step-next .kdn-step-prev:hover{background:var(--kdn-surface-2)!important}
  .kdn-app .teacher-grade-analyzer :is(.kdn-step-next button,.kdn-gate-steps li button):active:not(:disabled){transform:scale(.97)}
  /* 3단계 머리: 1줄 = 결과 종류(밑줄 탭), 2줄 = 보기 방식(흰 칸 고르기) + 인쇄(테두리 단추) */
  .kdn-app .teacher-grade-analyzer .kdn-rs-head{display:flex!important;flex-wrap:wrap!important;align-items:center!important;gap:12px 12px!important;margin:0 0 16px!important;border-bottom:0!important}
  .kdn-app .teacher-grade-analyzer .kdn-rs-head .kdn-rs-tabs{flex:1 1 100%;display:flex!important;flex-wrap:wrap;gap:2px!important;padding:0!important;margin:0!important;border-radius:0!important;background:transparent!important;border-bottom:1px solid var(--kdn-line)}
  .kdn-app .teacher-grade-analyzer .kdn-rs-head .kdn-rs-tabs button{position:relative;display:inline-flex;align-items:center;gap:6px;min-height:46px!important;padding:0 16px!important;margin-bottom:-1px;border:0!important;border-radius:0!important;background:transparent!important;color:var(--kdn-muted)!important;font-size:15px!important;font-weight:600!important;box-shadow:none!important}
  .kdn-app .teacher-grade-analyzer .kdn-rs-head .kdn-rs-tabs button:hover{color:var(--kdn-ink)!important;background:transparent!important}
  .kdn-app .teacher-grade-analyzer .kdn-rs-head .kdn-rs-tabs button[aria-selected="true"]{color:var(--kdn-ink)!important;font-weight:700!important;box-shadow:inset 0 -3px 0 var(--kdn-accent)!important}
  .kdn-app .teacher-grade-analyzer .kdn-rs-head .kdn-rs-tabs button.is-min svg{color:var(--tg-m)}
  .kdn-app .teacher-grade-analyzer .kdn-rs-head .kdn-rs-tabs button.is-min[aria-selected="true"]{background:transparent!important;box-shadow:inset 0 -3px 0 var(--tg-m)!important}
  .kdn-app .teacher-grade-analyzer .kdn-rs-head .kdn-rs-tabs button:active{transform:none!important}
  .kdn-app .teacher-grade-analyzer .kdn-rs-head .kdn-rs-looks{margin:0!important;padding:3px!important;gap:2px!important;border:1px solid var(--kdn-line);border-radius:10px!important;background:var(--kdn-surface-2)!important}
  .kdn-app .teacher-grade-analyzer .kdn-rs-head .kdn-rs-looks button{min-height:36px!important;padding:0 14px!important;border-radius:8px!important;font-size:14px!important;font-weight:600!important;color:var(--kdn-muted)!important}
  .kdn-app .teacher-grade-analyzer .kdn-rs-head .kdn-rs-looks button.is-on{background:var(--kdn-surface)!important;color:var(--kdn-accent-text)!important;font-weight:700!important;box-shadow:0 1px 3px rgba(16,24,40,.14),0 0 0 1px color-mix(in srgb,var(--kdn-accent) 40%,transparent)!important}
  :root[data-kd-ui="dark"] .kdn-app .teacher-grade-analyzer .kdn-rs-head .kdn-rs-looks button.is-on{background:#33343b!important}
  .kdn-app .teacher-grade-analyzer .kdn-rs-head .kdn-rs-print{margin-left:auto!important;height:40px!important;border-radius:10px!important;border:1px solid var(--kdn-control-line,var(--kdn-line))!important;background:var(--kdn-surface)!important;color:var(--kdn-ink-soft)!important;font-size:14px!important;font-weight:700!important}
  .kdn-app .teacher-grade-analyzer .kdn-rs-head .kdn-rs-print:hover{background:var(--kdn-surface-2)!important;color:var(--kdn-ink)!important}
  /* 결과 카드 머리: 등급컷 = 주황, 지필 점수 요약 = 파랑 */
  .kdn-app .teacher-grade-analyzer .kdg-card>header h3{font-size:16px!important;font-weight:700!important;color:var(--tg-r)!important}
  .kdn-app .teacher-grade-analyzer .kdg-card.kdg-sum2>header h3{color:var(--tg-w)!important}
  /* 등급컷 표: 머리줄은 옅은 주황, 등급컷 칸은 검은 칸 대신 주황 글자 머리 + 굵은 숫자 */
  .kdn-app .teacher-grade-analyzer .kdg-ladder2 .hd{background:var(--tg-r-s)!important;border-bottom:1px solid var(--tg-r-l)!important}
  .kdn-app .teacher-grade-analyzer .kdg-ladder2 .hd>span{font-size:13px!important;font-weight:700!important;color:var(--tg-r)!important;border-left-color:var(--tg-r-l)!important}
  .kdn-app .teacher-grade-analyzer .kdg-ladder2 .hd>span:last-child,:root[data-kd-ui="dark"] .kdn-app .teacher-grade-analyzer .kdg-ladder2 .hd>span:last-child{background:color-mix(in srgb,var(--tg-r) 16%,var(--kdn-surface))!important;color:var(--tg-r)!important}
  .kdn-app .teacher-grade-analyzer .kdg-ladder2 .row>.cut{box-shadow:none!important;background:color-mix(in srgb,var(--tg-r) 4%,var(--kdn-surface))}
  .kdn-app .teacher-grade-analyzer .kdg-ladder2 .row>.cut b{font-size:20px!important;font-weight:700!important}
  .kdn-app .teacher-grade-analyzer .kdg-ladder2 .row>.tg{font-size:15px!important}
  .kdn-app .teacher-grade-analyzer .kdg-ladder2 .tg em{font-size:13px!important;font-weight:700!important}
  .kdn-app .teacher-grade-analyzer .kdg-ladder2 .track{height:28px!important}
  .kdn-app .teacher-grade-analyzer .kdg-ladder2 .row>.tc .track b{font-size:14px!important}
  .kdn-app .teacher-grade-analyzer .kdg-ladder2 .track u{opacity:.7!important}
  /* 점수 요약 · 분포 막대: 머리줄 파랑, 막대 높이 키움 */
  .kdn-app .teacher-grade-analyzer .kdg-sumt :is(thead th,.lbl th){background:var(--tg-w-s)!important;color:var(--tg-w)!important;font-size:13px!important;font-weight:700!important}
  .kdn-app .teacher-grade-analyzer .kdg-sumt .lbl th.av{background:var(--tg-r-s)!important;color:var(--tg-r)!important}
  .kdn-app .teacher-grade-analyzer .kdg-sumt td{font-size:20px!important;font-weight:700!important}
  .kdn-app .teacher-grade-analyzer .kdg-sumt td.av{font-size:22px!important;color:var(--tg-r)!important}
  .kdn-app .teacher-grade-analyzer .kdg-hist{height:176px!important}
  .kdn-app .teacher-grade-analyzer .kdg-hist .c,.kdn-app .teacher-grade-analyzer .kdg-hist small{font-size:13px!important}
  /* 동점자 줄 · 등급별 거르기 글자 */
  .kdn-app .teacher-grade-analyzer .kdn-tie>summary span{font-size:15px!important;font-weight:700!important}
  .kdn-app .teacher-grade-analyzer .kdn-tie>summary :is(em,small){font-size:14px!important}
  .kdn-app .teacher-grade-analyzer .kdg-gtabs button{font-size:14px!important;font-weight:600!important}
  /* 라이트: 등급 단계색은 노랑 없이 진한 주황 → 옅은 살구(넓은 면적의 노랑·주황을 줄여 글자가 잘 읽히게) */
  :root:not([data-kd-ui="dark"]) .kdn-app .teacher-grade-analyzer :is(.kdg-ladder2,.kdg-gtabs){--g0:#b93c0c;--g1:#dd6a2b;--g2:#ec9a66;--g3:#f3bf9c;--g4:#f7dccb}
  :root:not([data-kd-ui="dark"]) .kdn-app .teacher-grade-analyzer .kdg-hist{--g1:#b93c0c;--g2:#dd6a2b;--g3:#ec9a66;--g4:#f3bf9c;--g5:#f7dccb}
  :root:not([data-kd-ui="dark"]) .kdn-app .teacher-grade-analyzer :is(.kdg-ladder2.is-9,.kdg-gtabs .is-9){--g0:#9a3412;--g1:#b93c0c;--g2:#d4561c;--g3:#e47637;--g4:#ec9a66;--g5:#f1b28a;--g6:#f4c6a8;--g7:#f7d9c6;--g8:#faeadf}
  :root:not([data-kd-ui="dark"]) .kdn-app .teacher-grade-analyzer .kdg-hist.is-9{--g1:#9a3412;--g2:#b93c0c;--g3:#d4561c;--g4:#e47637;--g5:#ec9a66;--g6:#f1b28a;--g7:#f4c6a8;--g8:#f7d9c6;--g9:#faeadf}
  :root:not([data-kd-ui="dark"]) .kdn-app .teacher-grade-analyzer .kdg-ladder2 .track i{box-shadow:inset 0 0 0 1px rgba(120,45,10,.12)}
  /* 머리줄·제목: 바탕만 뜻 색으로 아주 옅게, 글자는 검정 계열 */
  .kdn-app .teacher-grade-analyzer .kdg-card>header{background:color-mix(in srgb,var(--tg-r) 7%,var(--kdn-surface))!important;border-bottom-color:var(--kdn-line)!important}
  .kdn-app .teacher-grade-analyzer .kdg-card.kdg-sum2>header{background:color-mix(in srgb,var(--tg-w) 7%,var(--kdn-surface))!important}
  .kdn-app .teacher-grade-analyzer .kdg-card>header h3,.kdn-app .teacher-grade-analyzer .kdg-card.kdg-sum2>header h3{color:var(--kdn-ink)!important}
  .kdn-app .teacher-grade-analyzer .kdg-card>header h3::before{content:"";display:inline-block;width:10px;height:10px;margin-right:8px;border-radius:3px;background:var(--tg-r);vertical-align:0}
  .kdn-app .teacher-grade-analyzer .kdg-card.kdg-sum2>header h3::before{background:var(--tg-w)}
  .kdn-app .teacher-grade-analyzer .kdg-ladder2 .hd{background:color-mix(in srgb,var(--tg-r) 6%,var(--kdn-surface))!important;border-bottom-color:var(--kdn-line)!important}
  .kdn-app .teacher-grade-analyzer .kdg-ladder2 .hd>span{color:var(--kdn-ink-soft)!important;border-left-color:var(--kdn-line)!important}
  .kdn-app .teacher-grade-analyzer .kdg-ladder2 .hd>span:last-child,:root[data-kd-ui="dark"] .kdn-app .teacher-grade-analyzer .kdg-ladder2 .hd>span:last-child{background:color-mix(in srgb,var(--tg-r) 12%,var(--kdn-surface))!important;color:var(--kdn-ink)!important}
  .kdn-app .teacher-grade-analyzer .kdg-sumt :is(thead th,.lbl th){background:color-mix(in srgb,var(--tg-w) 6%,var(--kdn-surface))!important;color:var(--kdn-ink-soft)!important}
  .kdn-app .teacher-grade-analyzer .kdg-sumt .lbl th.av{background:color-mix(in srgb,var(--tg-r) 9%,var(--kdn-surface))!important;color:var(--kdn-ink)!important}
  .kdn-app .teacher-grade-analyzer .kdg-sumt td.av{background:transparent!important}
  .kdn-app .teacher-grade-analyzer .kdn-cc-rule b{color:var(--kdn-ink)!important}
  .kdn-app .teacher-grade-analyzer .kdn-cc-row.is-hd>span{color:var(--kdn-ink-soft)!important}
  .kdn-app .teacher-grade-analyzer .kdn-cc-sec.is-p .kdn-cc-row.is-hd>span{color:var(--kdn-ink-soft)!important}
  /* 2단계 화면 나누기: 넓은 화면은 왼쪽 표 | 오른쪽 따라 내려오는 옆 패널(등급 기준 · 저장 단계 · 다음) */
  .kdn-app .teacher-grade-analyzer .tg-split{display:grid;grid-template-columns:minmax(0,1fr) minmax(360px,410px);gap:12px;align-items:start}
  .kdn-app .teacher-grade-analyzer .tg-split-main,.kdn-app .teacher-grade-analyzer .tg-split-side{display:grid;gap:12px;min-width:0;align-content:start}
  .kdn-app .teacher-grade-analyzer .tg-split-side{position:sticky;top:84px}
  .kdn-app .teacher-grade-analyzer .tg-split-main .kdn-cc-cols{grid-template-columns:minmax(0,1fr)!important}
  .kdn-app .teacher-grade-analyzer .tg-split-main .kd-criteria-presets{margin-top:0!important}
  .kdn-app .teacher-grade-analyzer .tg-split-side .kdn-cc-opts{display:grid!important;grid-template-columns:minmax(0,1fr)!important;gap:10px!important}
  .kdn-app .teacher-grade-analyzer .tg-split-side .kdn-cc-opt{display:grid!important;grid-template-columns:72px auto;justify-content:start;align-items:center;gap:10px;padding:0!important;border-left:0!important}
  .kdn-app .teacher-grade-analyzer .tg-split-side .kdn-cc-opts>.kdn-cc-rule{margin-top:4px}
  .kdn-app .teacher-grade-analyzer .tg-split-side .kdn-cc-manual .tg-cut-grid{grid-template-columns:repeat(2,minmax(0,1fr))!important}
  .kdn-app .teacher-grade-analyzer .tg-split-side .kdn-gate{margin-top:0!important}
  .kdn-app .teacher-grade-analyzer .tg-split-side .kdn-gate-steps{grid-template-columns:minmax(0,1fr)!important;gap:8px!important}
  .kdn-app .teacher-grade-analyzer .tg-split-side .kdn-gate-steps li{padding:12px 14px!important}
  .kdn-app .teacher-grade-analyzer .tg-split-side .kdn-step-next{gap:8px 10px!important}
  .kdn-app .teacher-grade-analyzer .tg-split-side .kdn-step-next>span{flex:1 1 100%!important;order:-1;font-size:13px!important}
  .kdn-app .teacher-grade-analyzer .tg-split-side .kdn-step-next>span:empty{display:none}
  .kdn-app .teacher-grade-analyzer .tg-split-side .kdn-step-next>button:not(.kdn-step-prev){flex:1}
  @media (max-width:1240px){.kdn-app .teacher-grade-analyzer .kdg-grid,.kdn-app .teacher-grade-analyzer .kdg-grid.is-written{grid-template-columns:minmax(0,1fr)}}
  @media (max-width:1180px){.kdn-app .teacher-grade-analyzer .tg-split{grid-template-columns:minmax(0,1fr)}.kdn-app .teacher-grade-analyzer .tg-split-side{position:static}}
  /* 3단계 학생 표: 화면 높이 안에서 스크롤, 머리줄 고정(페이지가 끝없이 길어지지 않게) */
  .kdn-app .teacher-grade-analyzer .tg-table-scroll{max-height:calc(100vh - 150px);overflow:auto!important;overscroll-behavior:contain}
  .kdn-app .teacher-grade-analyzer .tg-table-scroll thead th{position:sticky;top:0;z-index:2}
  /* 학기말 표: 수행 칸은 환산(굵게) 아래 영역 점수 한 줄, 머리줄은 줄바꿈·잘림 없이(표는 가로 스크롤) */
  .kdn-app .teacher-grade-analyzer .teacher-grade-result-table thead th{white-space:nowrap!important;overflow:visible!important;text-overflow:clip!important}
  .kdn-app .teacher-grade-analyzer .teacher-grade-result-table .performance-score-cell,.kdn-app .teacher-grade-analyzer .teacher-grade-result-table .performance-score-head{width:auto!important;min-width:132px!important;max-width:none!important;white-space:nowrap}
  .kdn-app .teacher-grade-analyzer .teacher-grade-result-table .performance-score-cell>b{display:block!important;font-size:15px;font-weight:700;font-variant-numeric:tabular-nums}
  .kdn-app .teacher-grade-analyzer .teacher-grade-result-table .performance-score-cell>small{display:block;margin-top:2px;font-size:13px;font-weight:500;color:var(--kdn-muted);font-variant-numeric:tabular-nums;white-space:nowrap!important;overflow-wrap:normal!important;word-break:keep-all!important}
  /* 넘침 검사로 찾은 칸: 시험 점수 머리줄·석차(동석차 표시) 칸은 글자만큼 넓게, 비율 표 이름은 잘리지 않고 두 줄까지 */
  .kdn-app .teacher-grade-analyzer .teacher-grade-result-table :is(th.score-head,td.score-cell){width:auto!important;min-width:124px!important;max-width:none!important}
  .kdn-app .teacher-grade-analyzer .teacher-grade-result-table :is(th.rank-head,td.rank-cell){width:auto!important;min-width:136px!important;max-width:none!important;white-space:nowrap!important}
  .kdn-app .teacher-grade-analyzer .kdn-cc-row .nm b{white-space:normal!important;overflow:visible!important;text-overflow:clip!important;word-break:keep-all;line-height:1.35}
  /* ===== 성적 산출 3차(2026-12-13): 표 안 정렬 · 표 아래 도구 줄 · 동점 그룹 표 ===== */
  .kdn-app .teacher-grade-analyzer .kdn-cc-row{grid-template-columns:minmax(7.5em,1fr) 96px 96px 112px 44px!important}
  .kdn-app .teacher-grade-analyzer .kdn-cc-row>div{min-width:0;display:flex;align-items:center;justify-content:center;gap:4px;padding:0 8px;box-sizing:border-box}
  .kdn-app .teacher-grade-analyzer .kdn-cc-row>.nm{justify-content:flex-start}
  .kdn-app .teacher-grade-analyzer .kdn-cc-max{gap:4px;white-space:nowrap}.kdn-app .teacher-grade-analyzer .kdn-cc-max input{width:52px!important}
  .kdn-app .teacher-grade-analyzer .kdn-cc-name{width:100%!important;min-width:0!important;box-sizing:border-box}
  .kdn-app .teacher-grade-analyzer .tg-wp-links{margin:0!important;padding:8px 12px!important;gap:8px!important;border:1px solid var(--kdn-line);border-top:0;background:var(--kdn-surface-2)}
  .kdn-app .teacher-grade-analyzer .tg-wp-links button{height:30px!important;font-size:13px!important;background:var(--kdn-surface)!important;border-color:var(--kdn-line)!important}
  .kdn-tie-body>p{margin:0 0 10px!important;font-size:14px;color:var(--kdn-muted)}
  .tg-tie-wrap{max-height:440px;overflow:auto;border:1px solid var(--kdn-line);border-radius:12px;background:var(--kdn-surface)}
  .tg-tie-table{width:100%;border-collapse:separate;border-spacing:0;font-size:14px;font-variant-numeric:tabular-nums}
  .tg-tie-table th{position:sticky;top:0;z-index:1;padding:9px 10px;background:color-mix(in srgb,#d9561a 9%,var(--kdn-surface));color:var(--kdn-ink);font-size:13px;font-weight:700;text-align:center;border-bottom:1px solid var(--kdn-line)}
  .tg-tie-table td{padding:7px 10px;text-align:center;border-bottom:1px solid var(--kdn-line);color:var(--kdn-ink)}
  .tg-tie-table :is(th,td)+:is(th,td){border-left:1px solid var(--kdn-line)}
  .tg-tie-table td[rowspan]{background:var(--kdn-surface-2)}
  .tg-tie-table tr.is-first:not(:first-child) td{border-top:2px solid color-mix(in srgb,#d9561a 30%,var(--kdn-line))}
  .tg-tie-table td.g b{display:inline-grid;place-items:center;min-width:26px;height:26px;padding:0 6px;border-radius:8px;background:color-mix(in srgb,#d9561a 14%,transparent);color:#c2410c;font-weight:800}
  .tg-tie-table td.sc{font-size:16px;font-weight:800}
  .kdn-tie .tg-tie-table td{padding:4px 10px!important;height:40px}
  .tg-tie-table th:nth-child(-n+2){width:84px}
  .tg-tie-table td.nm{font-weight:700}
  .tg-tie-table select{height:32px;min-width:92px;padding:0 8px;border:1px solid var(--kdn-control-line,var(--kdn-line));border-radius:8px;background:var(--kdn-surface);color:var(--kdn-ink);font:inherit;font-size:14px;cursor:pointer}
  [data-kd-ui="dark"] .tg-tie-table td.g b{color:#ffb27a!important}
  .tg-miss{display:inline-flex;align-items:center;gap:4px;padding:3px 9px;border-radius:999px;background:color-mix(in srgb,#d97706 13%,transparent);color:#92400e;font-size:13px;font-weight:700;white-space:nowrap;cursor:help}
  [data-kd-ui="dark"] .tg-miss{color:#fbbf24!important}
  /* 과목 줄 안내: 한 문장이 칸 셋으로 갈라지지 않게(굵은 글자도 같은 줄 흐름) */
  .kdn-app .tg-subj-bar .kdn-save-bar>span:not(.dot){display:block!important;padding:4px 12px!important;border-radius:10px!important;font-size:14px!important;line-height:1.5}
  @media (max-width:760px){.kdn-app .teacher-grade-analyzer .kdn-cc-cols{grid-template-columns:minmax(0,1fr)!important}.kdn-app .teacher-grade-analyzer .kdn-rs-head .kdn-rs-print{margin-left:0!important}}
  /* ===== 성적 산출(2026-12-16): 학기말 표 — 줄 전체 번갈아 칠하기, 수행은 반영 점수 하나, 스크롤바와 표 사이 여백 ===== */
  html:root body .kdn-app .teacher-grade-analyzer table.teacher-grade-result-table tbody tr:not(#kd_z) td,html:root body .kdn-app .teacher-grade-analyzer table.teacher-grade-result-table tbody tr:not(#kd_z) td.score-cell.is-final,html:root body .kdn-app .teacher-grade-analyzer table.teacher-grade-result-table tbody tr:not(#kd_z) td.rank-cell{background:var(--kdn-surface,#fff)!important}
  html:root body .kdn-app .teacher-grade-analyzer table.teacher-grade-result-table tbody tr:nth-child(even):not(.is-excluded-student):not(#kd_z) td,html:root body .kdn-app .teacher-grade-analyzer table.teacher-grade-result-table tbody tr:nth-child(even):not(.is-excluded-student):not(#kd_z) td.score-cell.is-final,html:root body .kdn-app .teacher-grade-analyzer table.teacher-grade-result-table tbody tr:nth-child(even):not(.is-excluded-student):not(#kd_z) td.rank-cell{background:#eff2f7!important}
  html:root body .kdn-app .teacher-grade-analyzer table.teacher-grade-result-table tbody tr:not(#kd_z):hover td,html:root body .kdn-app .teacher-grade-analyzer table.teacher-grade-result-table tbody tr:not(#kd_z):hover td.score-cell.is-final,html:root body .kdn-app .teacher-grade-analyzer table.teacher-grade-result-table tbody tr:not(#kd_z):hover td.rank-cell{background:color-mix(in srgb,#d9561a 6%,var(--kdn-surface,#fff))!important}
  html:root body .kdn-app .teacher-grade-analyzer table.teacher-grade-result-table :is(th.performance-score-head,td.performance-score-cell){min-width:80px!important;width:auto!important;text-align:center!important;vertical-align:middle!important}
  html:root body .kdn-app .teacher-grade-analyzer table.teacher-grade-result-table td.performance-score-cell>b{display:inline!important;font-size:15px!important;font-weight:700!important;font-variant-numeric:tabular-nums;color:var(--kdn-ink,#191f28)}
  html:root body .kdn-app .teacher-grade-analyzer table.teacher-grade-result-table td.performance-score-cell{cursor:help}
  html:root body .kdn-app .teacher-grade-analyzer table.teacher-grade-result-table :is(th.rank-head,td.rank-cell){min-width:84px!important}
  html:root body .kdn-app .teacher-grade-analyzer table.teacher-grade-result-table :is(th.score-head,td.score-cell){min-width:78px!important}
  html:root body .kdn-app .teacher-grade-analyzer .tg-table-scroll{padding-bottom:12px;scrollbar-gutter:stable}
  html:root[data-kd-ui="dark"] body .kdn-app .teacher-grade-analyzer table.teacher-grade-result-table tbody tr:not(#kd_z) td,html:root[data-kd-ui="dark"] body .kdn-app .teacher-grade-analyzer table.teacher-grade-result-table tbody tr:not(#kd_z) td.score-cell.is-final,html:root[data-kd-ui="dark"] body .kdn-app .teacher-grade-analyzer table.teacher-grade-result-table tbody tr:not(#kd_z) td.rank-cell{background:var(--kdn-surface)!important}
  html:root[data-kd-ui="dark"] body .kdn-app .teacher-grade-analyzer table.teacher-grade-result-table tbody tr:nth-child(even):not(.is-excluded-student):not(#kd_z) td,html:root[data-kd-ui="dark"] body .kdn-app .teacher-grade-analyzer table.teacher-grade-result-table tbody tr:nth-child(even):not(.is-excluded-student):not(#kd_z) td.score-cell.is-final,html:root[data-kd-ui="dark"] body .kdn-app .teacher-grade-analyzer table.teacher-grade-result-table tbody tr:nth-child(even):not(.is-excluded-student):not(#kd_z) td.rank-cell{background:rgba(255,255,255,.05)!important}
  html:root[data-kd-ui="dark"] body .kdn-app .teacher-grade-analyzer table.teacher-grade-result-table tbody tr:not(#kd_z):hover td,html:root[data-kd-ui="dark"] body .kdn-app .teacher-grade-analyzer table.teacher-grade-result-table tbody tr:not(#kd_z):hover td.score-cell.is-final,html:root[data-kd-ui="dark"] body .kdn-app .teacher-grade-analyzer table.teacher-grade-result-table tbody tr:not(#kd_z):hover td.rank-cell{background:rgba(255,154,99,.08)!important}
  [data-kd-ui="dark"] body .kdn-app .teacher-grade-analyzer table.teacher-grade-result-table td.performance-score-cell>b{color:var(--kdn-ink)!important}
  /* 요약 보기(요약 펼침): 입력·학적·수정 칸을 뺀 좁은 표 — 이름을 누르면 수정, 미입력·제외는 이름 옆 작은 표시. 석차 칸은 숫자만큼 */
  html:root body .kdn-app .teacher-grade-analyzer table.teacher-grade-result-table :is(th.rank-head,td.rank-cell){min-width:64px!important}
  html:root body .kdn-app .teacher-grade-analyzer table.teacher-grade-result-table.is-compact :is(th.score-head,td.score-cell){min-width:70px!important}
  html:root body .kdn-app .teacher-grade-analyzer table.teacher-grade-result-table.is-compact :is(th.performance-score-head,td.performance-score-cell){min-width:70px!important}
  html:root body .kdn-app .teacher-grade-analyzer table.teacher-grade-result-table.is-compact :is(th,td){padding-left:6px!important;padding-right:6px!important}
  html:root body .kdn-app .teacher-grade-analyzer table.teacher-grade-result-table.is-compact :is(th.class-head,td:first-child){min-width:52px!important;width:52px!important}
  html:root body .kdn-app .teacher-grade-analyzer table.teacher-grade-result-table.is-compact :is(th.student-id-head,td.student-id-cell){min-width:60px!important;width:auto!important}
  html:root body .kdn-app .teacher-grade-analyzer table.teacher-grade-result-table.is-compact :is(th.student-name-head,td.student-name-cell){min-width:72px!important;width:auto!important;white-space:nowrap!important}
  html:root body .kdn-app .teacher-grade-analyzer table.teacher-grade-result-table.is-compact :is(th.score-head,td.score-cell,th.performance-score-head,td.performance-score-cell){min-width:62px!important}
  html:root body .kdn-app .teacher-grade-analyzer table.teacher-grade-result-table.is-compact :is(th.rank-head,td.rank-cell){min-width:56px!important}
  html:root body .kdn-app .teacher-grade-analyzer table.teacher-grade-result-table.is-compact :is(th.grade-head,th.achievement-head){min-width:0!important;width:auto!important}
  .kdn-app .teacher-grade-analyzer .kgr-namebtn,.kdn-app .teacher-grade-analyzer .kgr-namebtn b{white-space:nowrap!important;word-break:keep-all!important}
  .kdn-app .teacher-grade-analyzer .kgr-namebtn{padding:2px 4px;border:0;border-radius:6px;background:transparent;color:inherit;font:inherit;cursor:pointer;text-decoration:underline;text-decoration-color:transparent;text-underline-offset:3px;transition:text-decoration-color .15s,background-color .15s}
  .kdn-app .teacher-grade-analyzer .kgr-namebtn:hover{text-decoration-color:currentColor;background:color-mix(in srgb,#d9561a 8%,transparent)}
  .kdn-app .teacher-grade-analyzer .kgr-namebtn:active{transform:scale(.97)}
  .kdn-app .teacher-grade-analyzer .kgr-namebtn:focus-visible{outline:2px solid #d9561a;outline-offset:1px}
  .kdn-app .teacher-grade-analyzer .kgr-flag{display:inline-block;margin-left:4px;padding:0 6px;border-radius:6px;background:#fff1d6;color:#8a4b00;font-style:normal;font-size:12.5px;font-weight:700;vertical-align:1px}
  [data-kd-ui="dark"] .kdn-app .teacher-grade-analyzer .kgr-flag{background:#3a2c14!important;color:#f2c26b!important}
  /* 목록 보기: 이름과 반·번호 사이 숨 쉴 틈, 반별 묶음 머리 */
  html:root body .kdn-app .kgl .kdn-gr-list .who{gap:3px}
  html:root body .kdn-app .kgl .kdn-gr-list .who b{line-height:1.3}
  html:root body .kdn-app .kgl .kdn-gr-list .who small{line-height:1.3}
  /* 반별 표: 등급별 인원은 비율만큼 등급색으로 칠하고(0명은 –), 평균 칸에는 옅은 막대, 평균 등급은 등급색 글자 */
  .kdn-app .kdn-gr-cls-table th.g{background:color-mix(in srgb,var(--gcx) 14%,var(--kdn-surface,#fff))!important;color:var(--kdn-ink)!important}
  .kdn-app .kdn-gr-cls-table th.grp{background:color-mix(in srgb,#64748b 10%,var(--kdn-surface,#fff))!important}
  .kdn-app .kdn-gr-cls-table td.g{background:color-mix(in srgb,var(--gcx) var(--gk),var(--kdn-surface,#fff))!important;opacity:1!important}
  .kdn-app .kdn-gr-cls-table td.g .nil{color:var(--kdn-muted)!important;font-weight:500!important}
  .kdn-app .kdn-gr-cls-table td.g small{color:var(--kdn-ink-soft)!important}
  .kdn-app .kdn-gr-cls-table td.mean b{color:#b5410f!important}
  [data-kd-ui="dark"] .kdn-app .kdn-gr-cls-table td.mean b{color:#ffb27a!important}
  .kdn-app .kdn-gr-cls-table td.mg b::before{content:"";display:inline-block;width:9px;height:9px;margin-right:6px;border-radius:50%;background:var(--gcx);vertical-align:1px}
  .kdn-app .kdn-gr-cls-table tbody tr:nth-child(even) td:not(.g){background:color-mix(in srgb,var(--kdn-surface-2,#f2f4f6) 60%,var(--kdn-surface,#fff))}
  .kdn-app .kdn-gr-cls-table tbody tr:hover td:not(.g){background-color:color-mix(in srgb,#d9561a 5%,var(--kdn-surface,#fff))}
  @media (prefers-reduced-motion:reduce){.kdn-app .teacher-grade-analyzer .kgr-namebtn{transition:none}}
  /* 성적 산출 › 데이터 관리: 저장본 카드 대신 표(칸마다 1px, 머리줄 옅게, 가운데 정렬, 고정폭 숫자) */
  .kdn-app .teacher-grade-analyzer .kdm-wrap{overflow-x:auto;border:1px solid var(--kdn-line);border-radius:12px;background:var(--kdn-surface,#fff)}
  .kdn-app .teacher-grade-analyzer .kdm-t{width:100%;min-width:820px;border-collapse:collapse;font-size:14px;color:var(--kdn-ink)}
  .kdn-app .teacher-grade-analyzer .kdm-t th{padding:9px 10px;font-size:13.5px;font-weight:700;color:#1f4fa3;background:color-mix(in srgb,#1f4fa3 7%,var(--kdn-surface,#fff));border-bottom:1px solid var(--kdn-line);border-right:1px solid var(--kdn-line);text-align:center;white-space:nowrap}
  .kdn-app .teacher-grade-analyzer .kdm-t td{padding:8px 10px;border-bottom:1px solid var(--kdn-line);border-right:1px solid var(--kdn-line);text-align:center;vertical-align:middle}
  .kdn-app .teacher-grade-analyzer .kdm-t :is(th,td):last-child{border-right:0}.kdn-app .teacher-grade-analyzer .kdm-t tbody tr:last-child td{border-bottom:0}
  .kdn-app .teacher-grade-analyzer .kdm-t tbody tr:hover td{background:color-mix(in srgb,#d9561a 5%,var(--kdn-surface,#fff))}
  .kdn-app .teacher-grade-analyzer .kdm-t td.num{font-variant-numeric:tabular-nums;white-space:nowrap;font-weight:600}.kdn-app .teacher-grade-analyzer .kdm-t td.num small{display:inline!important;margin:0 0 0 1px!important;font-size:12.5px;font-weight:500;color:var(--kdn-muted)}
  .kdn-app .teacher-grade-analyzer .kdm-t td.is-w{color:#2457c5}.kdn-app .teacher-grade-analyzer .kdm-t td.is-p{color:#13804f}.kdn-app .teacher-grade-analyzer .kdm-t td.dt{font-weight:500;color:var(--kdn-ink-soft)}
  .kdn-app .teacher-grade-analyzer .kdm-t td.sub b{display:block;max-width:220px;margin:0 auto;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:800}
  .kdn-app .teacher-grade-analyzer .kdm-t td.cls{max-width:200px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-variant-numeric:tabular-nums}.kdn-app .teacher-grade-analyzer .kdm-t .none{color:var(--kdn-muted)}
  .kdn-app .teacher-grade-analyzer .kdm-src{display:inline-flex;align-items:center;height:24px;padding:0 9px;border-radius:99px;font-size:12.5px;font-weight:700;white-space:nowrap}
  .kdn-app .teacher-grade-analyzer .kdm-src.is-shared{background:#e7f6ee;color:#13804f}.kdn-app .teacher-grade-analyzer .kdm-src.is-local{background:#fff1e6;color:#b5410f}
  .kdn-app .teacher-grade-analyzer .kdm-del{display:inline-grid;place-items:center;width:32px;height:32px;padding:0;border:1px solid var(--kdn-line);border-radius:8px;background:var(--kdn-surface,#fff);color:#b42318;cursor:pointer;transition:background-color .15s,transform .1s}
  .kdn-app .teacher-grade-analyzer .kdm-del:hover:not(:disabled){background:#fdecea}.kdn-app .teacher-grade-analyzer .kdm-del:active:not(:disabled){transform:scale(.95)}
  [data-kd-ui="dark"] .kdn-app .teacher-grade-analyzer .kdm-t th{background:rgba(111,155,255,.1)!important;color:#9db8ff!important}
  [data-kd-ui="dark"] .kdn-app .teacher-grade-analyzer .kdm-t td.is-w{color:#9db8ff!important}[data-kd-ui="dark"] .kdn-app .teacher-grade-analyzer .kdm-t td.is-p{color:#5fd39a!important}
  [data-kd-ui="dark"] .kdn-app .teacher-grade-analyzer .kdm-src.is-shared{background:#173a2a!important;color:#5fd39a!important}[data-kd-ui="dark"] .kdn-app .teacher-grade-analyzer .kdm-src.is-local{background:#3a2414!important;color:#ffb27a!important}
  [data-kd-ui="dark"] .kdn-app .teacher-grade-analyzer .kdm-del{background:transparent!important;color:#ff8a80!important}
  @media (prefers-reduced-motion:reduce){.kdn-app .teacher-grade-analyzer .kdm-del{transition:none}}
  /* 수행 반영비율이 만점과 짝이 엇갈렸을 때 알림(주의 = 호박색) */
  .kdn-app .teacher-grade-analyzer .kdn-wswap{display:flex;flex-wrap:wrap;align-items:center;gap:8px 10px;margin:8px 0;padding:9px 12px;border:1px solid #f1c46b;border-radius:10px;background:#fff7e6;color:#7a4a00;font-size:14px;font-weight:600;line-height:1.45}
  .kdn-app .teacher-grade-analyzer .kdn-wswap svg{flex:none;color:#b7791f}
  .kdn-app .teacher-grade-analyzer .kdn-wswap b{font-weight:800;font-variant-numeric:tabular-nums;white-space:nowrap}
  .kdn-app .teacher-grade-analyzer .kdn-wswap button{margin-left:auto;height:32px;padding:0 12px;border:1px solid #d9a03a;border-radius:8px;background:#fff;color:#7a4a00;font:inherit;font-size:13.5px;font-weight:700;cursor:pointer;transition:background-color .15s,transform .1s}
  .kdn-app .teacher-grade-analyzer .kdn-wswap button:hover{background:#fdecc8}.kdn-app .teacher-grade-analyzer .kdn-wswap button:active{transform:scale(.97)}
  [data-kd-ui="dark"] .kdn-app .teacher-grade-analyzer .kdn-wswap{background:#3a2c14!important;border-color:#7a5a1e!important;color:#f2c26b!important}
  [data-kd-ui="dark"] .kdn-app .teacher-grade-analyzer .kdn-wswap button{background:#2a2110!important;border-color:#7a5a1e!important;color:#f2c26b!important}
  /* 학생 조회: 평가별 점수도 목록 화면처럼 막대(지필 파랑 · 수행 초록), 긴 영역 이름은 넓게 */
  .kdn-app .kdn-lk .kdn-lk-bars{margin-top:4px}
  .kdn-app .kdn-lk .kdn-lk-bars .kdn-gr-part,html:root body .kdn-app .kgl .kdn-gr-detail .kdn-gr-part{grid-template-columns:minmax(140px,1.15fr) minmax(120px,1fr) 92px}
  .kdn-app .kdn-lk .kdn-lk-bars .kdn-gr-part.is-w .bar i{background:#2457c5}
  .kdn-app .kdn-lk .kdn-lk-bars .kdn-gr-part.is-p .bar i{background:#13804f}
  [data-kd-ui="dark"] .kdn-app .kdn-lk .kdn-lk-bars .kdn-gr-part.is-w .bar i{background:#6f9bff!important}
  [data-kd-ui="dark"] .kdn-app .kdn-lk .kdn-lk-bars .kdn-gr-part.is-p .bar i{background:#4cc38a!important}
  @media (prefers-reduced-motion:reduce){.kdn-app .teacher-grade-analyzer .kdn-wswap button{transition:none}}
  @media (prefers-reduced-motion:reduce){.kdn-app .teacher-grade-analyzer .kdn-cc-x,.kdn-app .teacher-grade-analyzer .kdn-cc-seg button{transition:none}.kdn-app .teacher-grade-analyzer :is(.kdn-step-next button,.kdn-gate-steps li button):active{transform:none}}`;

// 배포 빌드에서 한 번 계산한다. 개발 서버와 테스트는 동일한 함수를 직접 쓴다.
export function compileSharedTheme() {
  return crispSharedText(floorSharedFonts(SHARED_NEW_CSS));
}

export function applyUiModeToDocument(selection = ACTIVE_MODE, lightNewCss = "", graphiteCss = "") {
  if (typeof document === "undefined") return;
  // 새 모드에서도 기존 밝은 바탕용 대비와 인쇄 규칙을 공유합니다.
  const isLightNew = selection === "light-new" || selection === "light";
  const mode = isLightNew ? "light" : selection;
  document.documentElement.dataset.kdUi = mode;
  if (isLightNew) document.documentElement.dataset.kdTheme = "light-new";
  else delete document.documentElement.dataset.kdTheme;
  if (mode === "classic") return;
  if (!document.getElementById("kd-ui-mode-base")) {
    const base = document.createElement("style");
    base.id = "kd-ui-mode-base";
    const shared = typeof __KD_STATIC_THEME__ === "string" ? __KD_STATIC_THEME__ : compileSharedTheme();
    base.textContent = (BASE_CSS[mode] || "") + shared;
    if (isLightNew && lightNewCss) base.textContent += "\n@media screen {\n" + lightNewCss + "\n}";
    if (mode === "dark" && graphiteCss) base.textContent += "\n@media screen {\n" + graphiteCss + "\n}";
    base.textContent = tableFontRules(base.textContent);
    document.head.appendChild(base);
  }
  const sweep = () => { for (const sheet of Array.from(document.styleSheets)) mapSheet(sheet, mode); };
  sweep();
  // 지연 로딩되는 화면이 나중에 붙이는 CSS(<style>/<link>)도 같은 모드로 변환합니다.
  new MutationObserver(records => {
    for (const record of records) for (const node of record.addedNodes) {
      if (node.nodeName === "LINK") node.addEventListener("load", () => mapSheet(node.sheet, mode), { once: true });
      if (node.nodeName === "STYLE" || node.nodeName === "LINK") mapSheet(node.sheet, mode);
    }
  }).observe(document.head, { childList: true });
  // 화면 안에서 붙는 <style>(각 화면이 직접 넣는 CSS)도 글자 하한(13px)만 맞춰요. 색은 건드리지 않아요.
  const floorStyle = el => { if (el?.sheet && !isPrintOnly(el.media) && !floored.has(el.sheet)) { floored.add(el.sheet); try { floorRules(el.sheet.cssRules); } catch { /* 읽을 수 없는 시트 */ } convertHasSheet(el.sheet); } };
  Array.from(document.body?.getElementsByTagName("style") || []).forEach(floorStyle);
  if (document.body) new MutationObserver(records => {
    for (const record of records) for (const node of record.addedNodes) {
      if (node.nodeName === "STYLE") floorStyle(node);
      else if (record.target.nodeName === "STYLE") floorStyle(record.target);
      else if (node.nodeType === 1 && node.getElementsByTagName) Array.from(node.getElementsByTagName("style")).forEach(floorStyle);
    }
  }).observe(document.body, { childList: true, subtree: true });
}
const floored = new WeakSet();
function floorRules(rules) {
  for (const rule of Array.from(rules || [])) {
    if (isPrintOnly(rule.media?.mediaText) || rule.type === 6) continue;
    if (rule.cssRules && !rule.style) { floorRules(rule.cssRules); continue; }
    if (rule.cssRules?.length) mapNestedCellSizes(rule.cssRules);
    const style = rule.style;
    if (!style) continue;
    const value = style.getPropertyValue("font-size");
    const printish = PRINT_SELECTOR.test(rule.selectorText || "");
    const size = printish ? value : screenFontFloor(value);
    if (!printish) crispSmallText(style);
    const next = printish ? tableFontSize(size) : steppedFontSize(size, strongText(style.getPropertyValue("font-weight"), rule.selectorText));
    if (next && next !== value) style.setProperty("font-size", next, style.getPropertyPriority("font-size"));
  }
}
