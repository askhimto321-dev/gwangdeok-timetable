// 봉사활동 실시 확인서(스캔 PDF) 읽기: 표 격자를 찾아 칸마다 글자를 읽어요.
// 이미지 처리(격자·기울기)는 순수 함수라 브라우저·테스트에서 같이 써요.
// 글자 읽기(ocr)는 밖에서 넣어 줘요: ocr({ g, w, x0, y0, x1, y1 }, "digit" | "text") → { text, conf }

import { spellingOnly, isSpellingAccepted } from "./volunteerSpelling.js";

export const DARK = 150;
const LINE_DARK = 200; // 흐리게 스캔된 표 선도 잡게 글자보다 넉넉히

export function toGray({ data, width, height }) {
  const n = width * height; const ch = Math.round(data.length / n); const g = new Uint8Array(n);
  for (let i = 0; i < n; i++) { const o = i * ch; g[i] = ch >= 3 ? (data[o] * 0.3 + data[o + 1] * 0.59 + data[o + 2] * 0.11) : data[o]; }
  return g;
}

function clusters(list, minGap = 4) {
  const out = []; let start = -1, prev = -99;
  for (const v of list) { if (v - prev > minGap) { if (start >= 0) out.push(Math.round((start + prev) / 2)); start = v; } prev = v; }
  if (start >= 0) out.push(Math.round((start + prev) / 2));
  return out;
}

// 기울어진 스캔: 어두운 점을 각도별로 가로줄에 모아 가장 뾰족해지는 각도
export function findSkew(g, w, h, { maxDeg = 3, step = 0.05 } = {}) {
  const pts = []; for (let y = 0; y < h; y += 2) for (let x = 0; x < w; x += 2) if (g[y * w + x] < DARK) pts.push(x, y);
  let best = 0, bestScore = -1; const bins = new Float64Array(h + w * 2);
  for (let d = -maxDeg; d <= maxDeg + 1e-9; d += step) {
    const t = Math.tan(d * Math.PI / 180); bins.fill(0);
    for (let i = 0; i < pts.length; i += 2) { const yy = Math.round(pts[i + 1] - pts[i] * t) + w; if (yy >= 0 && yy < bins.length) bins[yy]++; }
    let s = 0; for (const v of bins) s += v * v;
    if (s > bestScore) { bestScore = s; best = d; }
  }
  return Math.round(best * 100) / 100;
}

export function rotate(g, w, h, deg) {
  if (Math.abs(deg) < 0.03) return g;
  const a = deg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), cx = w / 2, cy = h / 2; const o = new Uint8Array(w * h).fill(255);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const dx = x - cx, dy = y - cy; const sx = Math.round(cx + dx * c - dy * s), sy = Math.round(cy + dx * s + dy * c); if (sx >= 0 && sx < w && sy >= 0 && sy < h) o[y * w + x] = g[sy * w + sx]; }
  return o;
}

// 선 픽셀: 어둡고, 양옆(가로선은 위아래)보다 확실히 더 어두운 점. 회색으로 칠한 칸 전체를 선으로 잘못 보지 않게
const lineH = (g, w, h, x, y, dark) => { const v = g[y * w + x]; if (v >= dark) return false; const a = y >= 6 ? g[(y - 6) * w + x] : 255, b = y + 6 < h ? g[(y + 6) * w + x] : 255; return v < a - 25 || v < b - 25; };
const lineV = (g, w, x, y, dark) => { const i = y * w + x; const v = g[i]; if (v >= dark) return false; const a = x >= 6 ? g[i - 6] : 255, b = x + 6 < w ? g[i + 6] : 255; return v < a - 25 || v < b - 25; };

// 가로선: 위아래 몇 줄 안에서 길게 이어지는 어두운 줄
export function findH(g, w, h, { x0 = 0, x1 = w, minFrac = 0.5, tol = 3, dark = LINE_DARK } = {}) {
  const ys = []; const span = x1 - x0;
  for (let y = tol; y < h - tol; y++) {
    let run = 0, best = 0, gap = 0;
    for (let x = x0; x < x1; x++) {
      let d = false; for (let k = -tol; k <= tol && !d; k++) if (lineH(g, w, h, x, y + k, dark)) d = true;
      if (d) { run += 1 + gap; gap = 0; } else if (run > 0 && gap < 14) gap++; else { run = 0; gap = 0; }
      if (run > best) best = run;
    }
    if (best >= span * minFrac) ys.push(y);
  }
  return clusters(ys);
}

export function findV(g, w, h, { y0, y1, minFrac = 0.8, tol = 3, dark = LINE_DARK }) {
  const xs = []; const span = Math.max(1, y1 - y0);
  for (let x = tol; x < w - tol; x++) {
    let c = 0;
    for (let y = y0; y < y1; y++) { let d = false; for (let k = -tol; k <= tol && !d; k++) if (lineV(g, w, x + k, y, dark)) d = true; if (d) c++; }
    if (c >= span * minFrac) xs.push(x);
  }
  return clusters(xs);
}

export function inkRatio(g, w, x0, y0, x1, y1) {
  let c = 0; const n = Math.max(1, (x1 - x0) * (y1 - y0));
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) if (g[y * w + x] < 140) c++;
  return c / n;
}

// ── 숫자 칸: 글자 모양 비교로 읽기(OCR보다 빠르고 이 양식 글꼴에 정확) ─────────────────
export const GLYPH_W = 12, GLYPH_H = 18;
// 칸 안 숫자 덩어리들을 잘라 GLYPH_W×GLYPH_H 크기(높이 맞춤, 가로 가운데)로 바꿔요. 반환: [{ v: Float32Array, w, h }]
export function cellGlyphs(g, w, x0, y0, x1, y1) {
  const cols = [];
  for (let x = x0; x < x1; x++) { let c = 0; for (let y = y0; y < y1; y++) if (g[y * w + x] < DARK) c++; cols.push(c); }
  const groups = []; let start = -1, gap = 0;
  for (let i = 0; i <= cols.length; i++) {
    const on = i < cols.length && cols[i] > 0;
    if (on) { if (start < 0) start = i; gap = 0; } else if (start >= 0 && (++gap >= 2 || i === cols.length)) { groups.push([start, i - gap + 1]); start = -1; gap = 0; }
  }
  const out = [];
  for (const [a, b] of groups) {
    const gx0 = x0 + a, gx1 = x0 + b; let gy0 = y1, gy1 = y0, ink = 0;
    for (let y = y0; y < y1; y++) for (let x = gx0; x < gx1; x++) if (g[y * w + x] < DARK) { ink++; if (y < gy0) gy0 = y; if (y > gy1) gy1 = y; }
    if (!ink) continue;
    out.push({ x0: gx0, x1: gx1, y0: gy0, y1: gy1 + 1, ink });
  }
  // 칸 가장자리에 붙은 가는 세로 줄(표 선 남은 것)이나 칸 높이를 거의 다 채운 줄은 글자가 아니에요
  const cellH = y1 - y0;
  const real = out.filter(o => !((o.x1 - o.x0) <= 4 && (o.x0 - x0 <= 3 || x1 - o.x1 <= 3)) && (o.y1 - o.y0) < cellH * 0.95);
  const maxH = Math.max(0, ...real.map(o => o.y1 - o.y0));
  return real.filter(o => o.y1 - o.y0 >= maxH * 0.55 && o.ink >= 12).map(o => {
    const gw = o.x1 - o.x0, gh = o.y1 - o.y0;
    const glyph = { box: o, v: glyphVector(g, w, o), w: gw, h: gh, aspect: gw / gh, slope: glyphSlope(g, w, o) };
    // 기울어진 글자(이탤릭 1 등): 세워서 다시 본 모양도 같이 들고 가요(readDigitCell이 더 가까운 쪽을 골라요)
    if (Math.abs(glyph.slope) >= 0.12) glyph.upright = uprightGlyph(g, w, o, glyph.slope);
    return glyph;
  });
}

// 글자 덩어리를 12×18로 줄인 값. slope(가로/세로 기울기)를 주면 기울기를 되돌려 세운 모양으로 읽어요
function glyphVector(g, w, o, slope = 0, box = o) {
  const gw = box.x1 - box.x0, gh = box.y1 - box.y0, yc = (o.y0 + o.y1) / 2; const scale = GLYPH_H / gh; const tw = Math.min(GLYPH_W, Math.max(1, Math.round(gw * scale))); const off = Math.floor((GLYPH_W - tw) / 2);
  const v = new Float32Array(GLYPH_W * GLYPH_H);
  for (let ty = 0; ty < GLYPH_H; ty++) for (let tx = 0; tx < tw; tx++) {
    const sx0 = box.x0 + (tx / tw) * gw, sx1 = box.x0 + ((tx + 1) / tw) * gw, sy0 = box.y0 + (ty / GLYPH_H) * gh, sy1 = box.y0 + ((ty + 1) / GLYPH_H) * gh;
    let sum = 0, n = 0;
    for (let y = Math.floor(sy0); y < Math.max(Math.floor(sy0) + 1, Math.ceil(sy1)); y++) for (let x = Math.floor(sx0); x < Math.max(Math.floor(sx0) + 1, Math.ceil(sx1)); x++) {
      const sx = Math.round(x + slope * (y - yc)); sum += sx >= o.x0 && sx < o.x1 && g[y * w + sx] < DARK ? 1 : 0; n++;
    }
    v[ty * GLYPH_W + tx + off] = sum / n;
  }
  return v;
}
// 기울기: 줄마다 잉크 가운데를 이은 직선의 기울기(아래로 갈수록 왼쪽이면 음수). 위 30%(7의 가로획, 1의 깃)는 빼요
function glyphSlope(g, w, o) {
  const pts = [];
  for (let y = o.y0 + Math.floor((o.y1 - o.y0) * 0.3); y < o.y1; y++) { let sx = 0, n = 0; for (let x = o.x0; x < o.x1; x++) if (g[y * w + x] < DARK) { sx += x; n++; } if (n) pts.push([y, sx / n]); }
  if (pts.length < 6) return 0;
  const my = pts.reduce((t, p) => t + p[0], 0) / pts.length, mx = pts.reduce((t, p) => t + p[1], 0) / pts.length;
  let a = 0, b = 0; pts.forEach(([y, x]) => { a += (y - my) * (x - mx); b += (y - my) ** 2; });
  return b ? a / b : 0;
}
function uprightGlyph(g, w, o, slope) {
  const yc = (o.y0 + o.y1) / 2; let nx0 = Infinity, nx1 = -Infinity;
  for (let y = o.y0; y < o.y1; y++) for (let x = o.x0; x < o.x1; x++) if (g[y * w + x] < DARK) { const nx = x - slope * (y - yc); if (nx < nx0) nx0 = nx; if (nx > nx1) nx1 = nx; }
  const box = { x0: Math.floor(nx0), x1: Math.ceil(nx1) + 1, y0: o.y0, y1: o.y1 };
  return { v: glyphVector(g, w, o, slope, box), w: box.x1 - box.x0, h: o.y1 - o.y0, aspect: (box.x1 - box.x0) / (o.y1 - o.y0) };
}

// 숫자 하나 고르기: 가장 가까운 대표 모양. margin: 다른 숫자 중 가장 가까운 것과의 차이(작을수록 애매)
export function classifyGlyph(glyph, protos) {
  const f = glyph.v, a = glyph.aspect * 3, n = f.length;
  let best = Infinity, bestD = -1; const perDigit = new Array(10).fill(Infinity);
  for (const p of protos) {
    let s = 0; for (let j = 0; j < n; j++) { const t = f[j] - p.c[j]; s += t * t; }
    const t = a - p.c[n]; s += t * t;
    if (s < perDigit[p.d]) perDigit[p.d] = s;
    if (s < best) { best = s; bestD = p.d; }
  }
  const second = Math.min(...perDigit.filter((_, d) => d !== bestD));
  const margin = second - best;
  return { d: bestD, dist: best, margin, ...(margin < 8 ? { alt: perDigit.findIndex((v, i) => i !== bestD && v === second) } : {}) };
}
// 아래 받침이 넓은 1은 대표 모양보다 2·6에 가깝게 나올 수 있어요.
// 위쪽 깃, 일직선인 가운데 기둥, 넓은 받침이 모두 보일 때만 낮은 신뢰도로 보완해요.
function digitShape(gl, protos) {
  const pick = classifyGlyph(gl, protos);
  if (pick.dist <= 14 || gl.aspect < 0.34 || gl.aspect > 0.68) return pick;
  const widthAt = y => {
    let left = GLYPH_W, right = -1;
    for (let x = 0; x < GLYPH_W; x++) if (gl.v[y * GLYPH_W + x] > 0.45) {
      left = Math.min(left, x); right = x;
    }
    return { left, right, width: right - left + 1 };
  };
  const stem = widthAt(9);
  if (stem.width < 2 || stem.width > 6 || Math.abs(stem.left + stem.right - 11) > 2) return pick;
  for (let y = 5; y <= 13; y++) {
    const line = widthAt(y);
    if (Math.abs(line.left - stem.left) > 1 || Math.abs(line.right - stem.right) > 1) return pick;
  }
  const flag = [0, 1, 2, 3].some(y => widthAt(y).left <= stem.left - 2);
  const base = [16, 17].some(y => widthAt(y).width >= stem.width + 3);
  if (!flag || !base) return pick;
  return { d: 1, dist: 15, margin: 0, ...(pick.d !== 1 ? { alt: pick.d } : {}) };
}

// 기울어진 글자는 세운 모양으로도 비교해 더 가까운 쪽을 써요.
function bestDigit(gl, protos) {
  const p = digitShape(gl, protos);
  if (!gl.upright) return p;
  const q = digitShape(gl.upright, protos);
  return q.dist < p.dist ? q : p;
}

// 좁은 자간의 두 숫자는 빈 열이 0~1개라 한 덩어리로 잡혀요. 한 글자로 읽기 어려운
// 넓은 모양만 양쪽 획이 적게 이어진 위치에서 나눠 보고, 양쪽 모두 더 잘 맞아야 채택해요.
function splitDigits(g, w, gl, single, protos) {
  if (gl.aspect < 0.48 || gl.aspect > 1.7 || gl.h < 10 || single.dist <= 14) return null;
  const { x0, x1, y0, y1 } = gl.box;
  let score = Infinity, best = null;
  const edge = Math.ceil(gl.w * 0.32);
  for (let cut = x0 + edge; cut <= x1 - edge; cut++) {
    let bridges = 0;
    for (let y = y0; y < y1; y++) if (g[y*w + cut-1] < DARK && g[y*w + cut] < DARK) bridges++;
    if (bridges > gl.h * 0.2) continue;
    const halves = [[x0, cut], [cut, x1]].map(([a, b]) => {
      let lo = y1, hi = y0, left = b, right = a;
      for (let x = a; x < b; x++) for (let y = y0; y < y1; y++) if (g[y*w+x] < DARK) {
        lo = Math.min(lo, y); hi = Math.max(hi, y+1); left = Math.min(left, x); right = Math.max(right, x+1);
      }
      const aspect = (right-left)/(hi-lo);
      if (hi-lo < gl.h * 0.8 || aspect < 0.17 || aspect > 0.8) return null;
      return digitShape({ aspect, v: glyphVector(g, w, { x0:left, x1:right, y0:lo, y1:hi }) }, protos);
    });
    if (!halves.every(p => p && p.dist < Math.min(51, single.dist))) continue;
    // 11처럼 폭이 좁을 때는 한 자리 숫자를 잘못 나누지 않도록 양쪽 모두 선명해야 해요.
    if (gl.aspect < 0.84 && (!halves.some(p => p.d === 1) || halves.some(p => p.dist > 15))) continue;
    const cost = halves[0].dist + halves[1].dist + 4 * bridges;
    if (cost < score) { score = cost; best = halves; }
  }
  return best;
}

// 숫자 칸 읽기(글자 모양 비교). 애매하면 conf를 낮춰 확인 표시가 붙어요
export function readDigitCell({ g, w, x0, y0, x1, y1 }, protos) {
  const glyphs = cellGlyphs(g, w, x0, y0, x1, y1);
  if (!glyphs.length || glyphs.length > 3) return { text: "", conf: 0 };
  const picks = glyphs.map(gl => bestDigit(gl, protos));
  const pair = glyphs.length === 1 && splitDigits(g, w, glyphs[0], picks[0], protos);
  const chosen = pair || picks;
  const unsure = !!pair || chosen.some(p => p.margin < 8 || p.dist > 14);
  // 모양 점수가 비슷할 때만 한 자리씩 바꾼 대안도 남겨, 명렬과 대조할 때 참고해요.
  const text = chosen.map(p => p.d).join("");
  const alts = chosen.flatMap((p, i) => p.alt >= 0 ? [text.slice(0, i) + p.alt + text.slice(i+1)] : []);
  return { text, conf: unsure ? 40 : 95, ...(pair ? { split:true } : {}), ...(alts.length ? { alts } : {}) };
}

// 칸 안 글자 덩어리 수(빈 세로줄로 나뉜 묶음). 숫자 칸에서 '11'을 '1'로 읽은 것처럼 자릿수가 다르면 확인 표시
export function inkGroups(g, w, x0, y0, x1, y1) {
  let groups = 0, inGroup = false, gap = 0;
  for (let x = x0; x < x1; x++) {
    let d = false; for (let y = y0; y < y1 && !d; y++) if (g[y * w + x] < DARK) d = true;
    if (d) { if (!inGroup) { groups++; inGroup = true; } gap = 0; } else if (inGroup && ++gap >= 3) inGroup = false;
  }
  return groups;
}

// 칸마다 짧게 가로로 그어 지운 글자(2̶ 4̶ 1̶0̶): 글자 덩어리의 가운데 띠(위아래 25~62%)에
// 덩어리 너비를 거의 다 덮는 가로 줄이 있으면 그은 칸으로 봐요. 4의 가로획은 보통 그보다 아래(65% 이후)에 있어요.
// wide=true(이름 칸): 여러 글자를 한 줄로 이어 덮어야 해요(한글 가로획은 글자 사이에서 끊겨요).
export function crossedCell(g, w, x0, y0, x1, y1, { wide = false } = {}) {
  let bx0 = x1, bx1 = x0, by0 = y1, by1 = y0;
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) if (g[y * w + x] < DARK) { if (x < bx0) bx0 = x; if (x > bx1) bx1 = x; if (y < by0) by0 = y; if (y > by1) by1 = y; }
  const bw = bx1 - bx0 + 1, bh = by1 - by0 + 1;
  if (bw < 6 || bh < 8) return false;
  if (wide && bw < bh * 2) return false;
  const ya = by0 + Math.floor(bh * 0.25), yb = by0 + Math.ceil(bh * 0.62);
  for (let y = ya; y <= yb; y++) {
    let run = 0, best = 0, gap = 0;
    for (let x = bx0; x <= bx1; x++) {
      // 곧은 한 줄이어야 해요(6·8·9의 둥근 획은 한 줄로 이어지지 않아요). 한두 칸 끊김만 봐줘요
      if (g[y * w + x] < DARK) { run += 1 + gap; gap = 0; if (run > best) best = run; } else if (++gap > 1) { run = 0; gap = 0; }
    }
    if (best >= bw * (wide ? 0.85 : 0.9)) return true;
  }
  return false;
}

// 줄 그어 지운 줄: 손으로 그은 선이라 조금 기울어도 되게, 칸마다 가운데 띠를 가로로 거의 다 덮는지 봐요.
// 6칸 중 4칸 이상이 덮이면 지운 줄(글자만 있는 칸은 글자 사이가 비어 덮이지 않아요)
export function struckRow(g, w, xs, y0, y1) {
  const b0 = y0 + Math.floor((y1 - y0) * 0.2), b1 = y0 + Math.ceil((y1 - y0) * 0.8);
  let covered = 0;
  for (let c = 0; c < xs.length - 1; c++) {
    const x0 = xs[c] + 8, x1 = xs[c + 1] - 8; let hit = 0;
    for (let x = x0; x < x1; x++) { let d = false; for (let y = b0; y < b1 && !d; y++) if (g[y * w + x] < DARK) d = true; if (d) hit++; }
    if (hit >= (x1 - x0) * 0.85) covered++;
  }
  return covered >= 4;
}

// 참여자 명단 표 칸 너비 비율(순서·학년·반·번호·성명·인정시간 ×2)
const COL_TEMPLATE = [93, 98, 97, 96, 165, 110, 95, 94, 95, 94, 174, 110];
function pickColumns(xs, { templateOnly = false } = {}) {
  if (xs.length < 13) return null;
  const total = COL_TEMPLATE.reduce((a, b) => a + b, 0);
  const cum = [0]; COL_TEMPLATE.forEach(v => cum.push(cum[cum.length - 1] + v / total));
  // 양 끝 선 두 개를 고르고, 그 사이 칸선이 틀(비율)대로 있는지: 가장 가까운 선까지 거리 합이 가장 작은 쪽
  let best = null, bestErr = Infinity;
  for (let i = 0; i < xs.length; i++) for (let j = xs.length - 1; j > i; j--) {
    const span = xs[j] - xs[i]; if (span < 600) break;
    const picked = []; let err = 0, worst = 0;
    for (let k = 0; k <= 12; k++) { const want = xs[i] + span * cum[k]; let near = xs[0]; xs.forEach(x => { if (Math.abs(x - want) < Math.abs(near - want)) near = x; }); const d = Math.abs(near - want); err += d; worst = Math.max(worst, d); picked.push(near); }
    if (worst < span * 0.02 && err < bestErr && new Set(picked).size === 13) { bestErr = err; best = picked; }
  }
  if (best || templateOnly) return best;
  // 틀과 칸 너비가 다른 양식(예: 학년·번호 칸이 좁고 인정시간 칸이 넓음): 이어진 세로선 13개로 12칸, 칸마다 너무 좁거나 넓지 않고,
  // 양쪽 '성명' 칸(5·11번째)이 그 쪽 번호 칸들보다 넓을 때만. 가장 넓은 묶음으로
  for (let i = 0; i + 12 < xs.length; i++) {
    const cut = xs.slice(i, i + 13); const wd = cut.slice(1).map((x, k) => x - cut[k]); const span = cut[12] - cut[0];
    if (span < 1000 || wd.some(v => v < 55 || v > 260)) continue;
    if (!(wd[4] > Math.max(wd[1], wd[2], wd[3]) && wd[10] > Math.max(wd[7], wd[8], wd[9]))) continue;
    if (!best || span > best[12] - best[0]) best = cut;
  }
  return best;
}

// 칸 구분선이 이 줄(y0~y1)에 실제로 지나가는지(명단 표의 줄인지)
function rowHasColumns(g, w, V, y0, y1, dark = LINE_DARK) {
  const top = y0 + 4, bottom = y1 - 4, need = (bottom - top) * 0.7; let hit = 0;
  for (let k = 1; k < V.length - 1; k++) {
    let ok = false;
    for (let dx = -9; dx <= 9 && !ok; dx++) { const x = V[k] + dx; let c = 0; for (let y = top; y < bottom; y++) if (lineV(g, w, x, y, dark) || lineV(g, w, x + 1, y, dark)) c++; if (c >= need) ok = true; }
    if (ok) hit++;
  }
  return hit >= V.length - 4;
}

// 확인서 한 장의 격자. 실패하면 null
// H: 가로선(가까운 선은 하나로), head: 명단 머리줄 윗선 번호, rows: 명단 줄 [위, 아래], fields: 머리칸 7줄 [위, 아래]
// opts.lineDark: 선으로 볼 어둡기(흐린 스캔은 높게, 진한 음영 스캔은 낮게 다시 시도)
export function locateForm(g, w, h, opts = {}) {
  const dark = opts.lineDark ?? LINE_DARK;
  const edge = 30; // 스캔 가장자리 그림자는 선이 아니에요
  const raw = findH(g, w, h, { dark }).filter(y => y > edge && y < h - edge);
  const H = []; raw.forEach(y => { if (H.length && y - H[H.length - 1] < 20) H[H.length - 1] = y; else H.push(y); }); // 음영 경계로 겹친 선은 아래 선으로
  if (H.length < 11) return null;
  const bottom = H[H.length - 2];
  // 칸선은 표 아래쪽(늘 명단 줄)에서 찾고, 아래에서 위로 칸선이 지나가는 줄을 따라 올라가 명단 머리줄을 찾아요
  const colsIn = (y0, y1, minFrac, opts) => pickColumns(findV(g, w, h, { y0, y1, minFrac, dark }).filter(x => x > edge && x < w - edge), opts);
  // 표가 쪽 끝까지 이어지면 마지막 선이 표 아랫선이에요. 칸선이 군데군데 흐리면 기준을 낮춰 다시
  const V = colsIn(H[H.length - 5], bottom, 0.8) || colsIn(H[H.length - 4], H[H.length - 1], 0.8) || colsIn(H[H.length - 5], bottom, 0.55) || colsIn(H[H.length - 4], H[H.length - 1], 0.55);
  if (!V) return null;
  let head = H.length - 2;
  while (head > 0 && rowHasColumns(g, w, V, H[head - 1], H[head], dark)) head--;
  // head: 칸선이 있는 첫 줄(머리줄)의 윗선. 그 위 한 줄은 '참여자 명단' 제목, 그 위 7줄이 머리칸
  if (head < 8) return null;
  // 스캔이 살짝 휘면 위아래 칸선 위치가 몇 px 달라요: 명단 전체로 칸선을 다시 잡아요
  // 가운데 선이 흐리면 아래쪽 이름의 획이 칸선으로 잡혀 오른쪽 명단이 한 칸씩 밀릴 수 있어요.
  // 약한 선을 다시 찾을 때는 양식에 맞는 13개 선을 모두 확인한 경우만 채택해요.
  const V2 = colsIn(H[head], bottom, 0.7) || colsIn(H[head], bottom, 0.55, { templateOnly: true });
  if (V2) { V.splice(0, 13, ...V2); head = H.length - 2; while (head > 0 && rowHasColumns(g, w, V, H[head - 1], H[head], dark)) head--; if (head < 8) return null; }
  const rows = []; for (let r = head + 1; r < H.length - 1; r++) { if (!rowHasColumns(g, w, V, H[r], H[r + 1], dark)) break; rows.push([H[r], H[r + 1]]); }
  // '참여자 명단' 제목 줄은 음영 경계로 선이 하나 더 잡힐 때가 있어요: 제목 높이(약 60px)가 찰 때까지 위로
  // 단, 제목 줄이 낮게 스캔된 확인서도 있어요: 위 조각도 보통 칸보다 낮을 때(나뉜 조각)만 합쳐요. 아니면 '활동 내용' 칸을 먹어 머리칸이 한 줄씩 밀려요
  const gaps = []; for (let k = 1; k <= head; k++) gaps.push(H[k] - H[k - 1]); gaps.sort((a, b) => a - b);
  const typ = gaps[gaps.length >> 1] || 60;
  let title = head - 1; while (title > 7 && H[head] - H[title] < 45 && H[title] - H[title - 1] < typ * 0.75) title--;
  if (title < 7) return null;
  const fields = []; for (let k = title - 7; k < title; k++) fields.push([H[k], H[k + 1]]);
  return { H, V, head, rows, fields };
}

// 앞 쪽에서 이어지는 명단(머리칸 없이 명단 줄만 있는 쪽). 위에서부터 칸선이 지나가는 줄을 모아요. 실패하면 null
export function locateContinuation(g, w, h, opts = {}) {
  const dark = opts.lineDark ?? LINE_DARK; const edge = 30;
  const raw = findH(g, w, h, { dark }).filter(y => y > edge && y < h - edge);
  const H = []; raw.forEach(y => { if (H.length && y - H[H.length - 1] < 20) H[H.length - 1] = y; else H.push(y); });
  for (let start = 0; start < Math.min(H.length - 1, 3); start++) {
    const V = [0.8, 0.55].map(f => pickColumns(findV(g, w, h, { y0: H[start], y1: H[start + 1], minFrac: f, dark }).filter(x => x > edge && x < w - edge))).find(Boolean);
    if (!V) continue;
    const rows = []; for (let r = start; r < H.length - 1; r++) { if (!rowHasColumns(g, w, V, H[r], H[r + 1], dark)) break; rows.push([H[r], H[r + 1]]); }
    if (rows.length) return { H, V, head: start - 1, rows, fields: null, continuation: true };
  }
  return null;
}

// '학교교육과정 내( ) / 외( )' 중 동그라미 친 쪽. 글 끝의 '외( )' 괄호 안에 동그라미가 있으면 외, 비었으면 내.
// 반환: true(내) · false(외) · null(모름)
export function circledInside(g, w, h, layout) {
  const top = layout.fields[0][0] + 6, bottom = layout.fields[0][1] - 6; const tall = (bottom - top) * 0.8;
  const fv = findV(g, w, h, { y0: top, y1: bottom });
  if (fv.length < 2) return null;
  const x0 = fv[fv.length > 2 ? 1 : 0] + 6, x1 = fv[fv.length - 1] - 6;
  const ink = []; for (let x = x0; x < x1; x++) { let c = 0; for (let y = top; y < bottom; y++) if (g[y * w + x] < DARK) c++; ink.push(c >= tall ? 0 : c); } // 세로 선은 빼요
  let last = ink.length - 1; while (last > 0 && ink[last] === 0) last--;
  if (last < 200) return null;
  let sum = 0; for (let x = last - 46; x < last - 9; x++) sum += ink[x] || 0;
  return sum < 25;
}

// 칸 안 글줄: 가로로 잉크가 있는 줄 묶음. 줄 사이가 4px 이상 비어 있고 각 줄이 8px 이상이면 따로 봐요
export function textBands(g, w, x0, y0, x1, y1) {
  const rowInk = []; for (let y = y0; y < y1; y++) { let c = 0; for (let x = x0; x < x1; x++) if (g[y * w + x] < DARK) c++; rowInk.push(c); }
  const bands = []; let start = -1, gap = 0;
  rowInk.forEach((c, i) => {
    if (c >= 2) { if (start < 0) start = i; gap = 0; }
    else if (start >= 0 && ++gap >= 4) { bands.push([start, i - gap + 1]); start = -1; gap = 0; }
  });
  if (start >= 0) bands.push([start, rowInk.length]);
  const kept = bands.filter(([a, b]) => b - a >= 8);
  return kept.length >= 2 ? kept.map(([a, b]) => [y0 + Math.max(0, a - 3), y0 + Math.min(rowInk.length, b + 3)]) : [];
}

const FIELD_ROWS = ["kind", "who", "period", "org", "area", "place", "content"];

const num = text => { const m = String(text || "").replace(/[Oo]/g, "0").replace(/[lI|]/g, "1").match(/\d+/); return m ? Number(m[0]) : null; };

export function validDay(value) {
  if (typeof value !== "string" || !/^20\d{2}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + "T00:00:00Z");
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

const periodDivider = /[~∼～〜]|부터/;

// 기간 표시 앞에서 날짜를 못 읽어도 뒤의 종료일을 시작일로 옮기지 않는다.
export function parsePeriod(text) {
  const t = cleanText(text).replace(/(\d)\s*윌(?=\s*\d)/g, "$1월");
  const parts = t.split(periodDivider);
  const found = [];
  let year = (parts[0].match(/20\d\d/) || [])[0] || "";
  for (const part of parts.slice(0, 2)) {
    const before = found.length;
    for (const m of part.matchAll(/(?<!\d)(?:(20\d\d)\s*[년.\-/]\s*)?(\d{1,2})\s*[월.\-/]\s*(\d{1,2})(?!\d)\s*일?/g)) {
      if (m[1]) year = m[1];
      const date = year + "-" + m[2].padStart(2, "0") + "-" + m[3].padStart(2, "0");
      found.push(validDay(date) ? date : "");
      if (parts.length > 1) break;
    }
    if (found.length === before) found.push("");
  }
  return { start: found[0] || "", end: found[1] && found[1] !== found[0] ? found[1] : "" };
}

// 같은 칸의 다른 해상도에서 기간을 온전히 읽었고, 이미 읽은 날짜와 모순되지 않을 때만 보완한다.
export function periodText(primary, alternate) {
  const first = cleanText(primary);
  const second = cleanText(alternate);
  if (!second) return first;
  const a = parsePeriod(first), b = parsePeriod(second);
  if (a.start && a.end || !b.start || !b.end || b.end < b.start) return first;
  if (!periodDivider.test(first) && (first.match(/20\d\d/g) || []).length < 2) return first;
  if (a.start && a.start !== b.start || a.end && a.end !== b.end) return first;
  return second;
}

export function periodWarning({ start, end }) {
  if (!validDay(start)) return "시작일을 원본과 대조해 주세요.";
  if (end && !validDay(end)) return "종료일을 원본과 대조해 주세요.";
  if (end && end < start) return "종료일이 시작일보다 빠릅니다. 원본의 연도를 확인해 주세요.";
  return "";
}

// 인적사항 "광덕고등학교 1학년 1반 ..." → 학년
export const parseGrade = text => { const m = String(text || "").match(/([1-3])\s*학\s*년/); return m ? Number(m[1]) : null; };

// 칸 오른쪽 세로선을 'ㅣ'·'|'로 읽어 끝에 붙는 일이 많아요: 앞뒤의 그런 글자는 떼요
export const cleanText = text => String(text || "").replace(/[|_]/g, " ").replace(/\s+/g, " ").trim().replace(/^[ㅣl1I!]\s+/, "").replace(/\s*ㅣ+$/, "").replace(/\s+[lI!]$/, "").replace(/(^|\s)[.,'"“”‘’`^]+(?=\s|$)/g, " ").replace(/\s+/g, " ").trim();
const cleanName = text => String(text || "").replace(/[^가-힣A-Za-z]/g, "");
const missingFirst = (short, full) => /^[가-힣]{2,3}$/.test(short) && /^[가-힣]$/.test(full?.[0]) && full.slice(1) === short;

// 한 장 읽기. layout: locateForm 결과. 반환: { fields, rows, grade }
// digits(cell) → { text, conf }: 숫자 칸 읽기(글자 모양 비교, 동기). 없으면 ocr(cell, "digit")
// 글자 칸(머리칸·이름)은 ocr(cell, "text")를 한꺼번에 보내 여러 일꾼이 나눠 읽어요
export async function readForm(g, w, h, layout, ocr, { digits = null } = {}) {
  const { V } = layout;
  // 머리칸의 '이름 | 값' 경계: 표 너비의 약 20.6% 자리. 근처에 실제 세로선이 있으면 그 선으로
  const guess = V[0] + (V[12] - V[0]) * 0.206;
  const fieldJobs = !layout.fields ? [] : FIELD_ROWS.map((key, i) => {
    const [top, bottom] = layout.fields[i];
    const fv = findV(g, w, h, { y0: top + 4, y1: bottom - 4 });
    const near = fv.filter(x => Math.abs(x - guess) < 25).sort((a, b) => Math.abs(a - guess) - Math.abs(b - guess))[0];
    const left = near ?? Math.round(guess);
    const box = { g, w, x0: left + 8, y0: top + 6, x1: V[12] - 6, y1: bottom - 6 };
    // 글이 길어 칸 안에 두 줄로 적힌 경우: 한 줄씩 읽어 이어 붙여요(한 줄 읽기로 두 줄을 읽으면 글자가 깨져요)
    const bands = textBands(g, w, box.x0, box.y0, box.x1, box.y1);
    if (key === "period") {
      const lines = bands.length >= 2 ? bands.map(([y0, y1]) => ({...box, y0, y1})) : [box];
      return Promise.all(lines.map(line => ocr(line, "period"))).then(list => [key,
        periodText(list.map(r => r.text).join(" "), list.map(r => r.alts?.[0] || r.text).join(" "))]);
    }
    if (bands.length >= 2) return Promise.all(bands.map(([a, b]) => ocr({ ...box, y0: a, y1: b }, "text"))).then(list => [key, cleanText(list.map(r => cleanText(r.text)).join(" "))]);
    return ocr(box, "text").then(res => [key, cleanText(res.text)]);
  });
  const rows = []; const nameJobs = [];
  for (const [rowTop, rowBottom] of layout.rows) {
    const ya = rowTop + 5, yb = rowBottom - 5;
    if (yb - ya < 12) continue;
    for (const half of [0, 6]) {
      const cell = c => ({ x0: V[half + c] + 6, x1: V[half + c + 1] - 6 });
      const has = [1, 2, 3, 4, 5].map(c => { const { x0, x1 } = cell(c); return inkRatio(g, w, x0, ya, x1, yb) >= 0.004; });
      if (!has.some(Boolean)) continue;
      const struck = struckRow(g, w, V.slice(half, half + 7), ya - 3, yb + 3);
      const out = { struck, conf: {}, box: { x0: V[half], x1: V[half + 6], y0: rowTop, y1: rowBottom } };
      // 빗금 친 줄: 숫자에 사선을 그으면 글자가 넓어져요(보통 숫자는 가로/세로 0.78 이하). 위탁·결석처럼 글자로 쓴 칸도 넓어요.
      // 학년·반·번호·시간 중 3칸 이상이 그러면 시간을 주지 않는 줄로 봐요
      let slashed = 0;
      // 가로로 짧게 그은 칸: 이름 칸이 그어졌거나, 학년·반·번호·시간 중 2칸 이상이 그어졌으면
      // (4의 가로획은 그은 줄과 닮아 숫자를 읽은 뒤 4가 든 칸은 세지 않아요)
      const crossedCells = [[1, "grade"], [2, "cls"], [3, "no"], [5, "hours"]].filter(([c]) => { if (!has[c - 1]) return false; const { x0, x1 } = cell(c); return crossedCell(g, w, x0, ya, x1, yb); }).map(([, key]) => key);
      const nameCrossed = has[3] && (() => { const { x0, x1 } = cell(4); return crossedCell(g, w, x0, ya, x1, yb, { wide: true }); })();
      for (const [c, key] of [[1, "grade"], [2, "cls"], [3, "no"], [5, "hours"]]) {
        const { x0, x1 } = cell(c);
        if (!has[c - 1]) { out[key] = null; out.conf[key] = 0; continue; }
        const box = { g, w, x0, y0: ya, x1, y1: yb };
        const res = digits ? digits(box) : await ocr(box, "digit");
        // 두 자리로 다시 분리한 칸은 넓어도 빗금으로 세지 않아요.
        if (!res.split && cellGlyphs(g, w, x0, ya, x1, yb).some(q => q.aspect > 0.78)) slashed++;
        out[key] = num(res.text); out.conf[key] = Math.round(res.conf || 0);
        if (key === "no" && res.alts?.length) {
          const alts = res.alts.map(num).filter(no => no >= 1 && no <= 45 && no !== out.no);
          if (alts.length) out.noAlts = [...new Set(alts)].slice(0, 2);
        }
        if (!digits && out[key] != null && inkGroups(g, w, x0, ya, x1, yb) !== String(out[key]).length) out.conf[key] = Math.min(out.conf[key], 40);
      }
      if (slashed >= 3) { out.struck = true; out.autoStruck = "빗금"; }
      if (!out.struck) {
        const crossed = crossedCells.filter(key => !String(out[key] ?? "").includes("4")).length;
        if ((nameCrossed && crossed >= 1) || crossed >= 3) { out.struck = true; out.autoStruck = "빗금"; }
      }
      if (has[3]) {
        const { x0, x1 } = cell(4);
        nameJobs.push(ocr({ g, w, x0, y0: ya, x1, y1: yb }, "name").then(async res => {
          const first = cleanName(res.text);
          const names = [...new Set([first, ...(res.alts || []).map(cleanName)].filter(Boolean))];
          // 두 번 읽은 이름이 맨 앞 글자만 차이 나면 긴 쪽을 우선하되 짧은 이름도 남겨요.
          out.name = names.find(n => missingFirst(first, n)) || names[0] || "";
          out.conf.name = out.name === first && first ? Math.round(res.conf || 0) : 40;
          const alts = names.filter(a => a !== out.name);
          if (alts.length) out.nameAlts = alts;
          // '이 하 여 백'이 네 칸에 나뉘면 숫자 판독이 가짜 학번·시간을 만들 수 있다.
          // 네 글자를 각각 확인한다. 재인식 때 이전 줄과 대조할 수 있게 원본 위치를 남긴다.
          const from = !has[0] && has.slice(1).every(Boolean) ? 2
            : !has[4] && has.slice(0, 4).every(Boolean) ? 1 : 0;
          if (from && out.name.length <= 1 && !isFillerName(out.name)) {
            const letters = await Promise.all([..."이하여백"].map(async (letter, i) => {
              if (from + i === 4) return names.includes(letter);
              const r = await ocr({ g, w, ...cell(from + i), y0: ya, y1: yb }, "name");
              return [r.text, ...(r.alts || [])].some(t => cleanName(t) === letter);
            }));
            if (letters.every(Boolean)) { out.struck = true; out.autoStruck = "여백"; }
          }
        }));
      } else { out.name = ""; out.conf.name = 0; }
      rows.push(out);
    }
  }
  const fields = Object.fromEntries(await Promise.all(fieldJobs));
  await Promise.all(nameJobs);
  // "이하 여백" 줄·빈 줄은 빼요
  const kept = rows.filter(out => (out.no || out.cls || out.name) && !isFillerName(out.name) && !(/^(성명|이름)$/.test(out.name) && !out.no));
  // 인정 시간 0은 시간을 주지 않은 줄
  kept.forEach(out => { if (!out.struck && out.hours === 0) { out.struck = true; out.autoStruck = "0시간"; } });
  return { fields, rows: kept, grade: parseGrade(fields.who), inCurriculum: layout.fields ? circledInside(g, w, h, layout) : null };
}

// 학년은 확인서에 한 학년만 있을 때가 많아요: 비거나 이상한 칸을 다수값으로 메우고 표시
export function tidyRows(rows, formGrade) {
  const students = rows.filter(r => r.autoStruck !== "여백");
  const gradeVotes = {}; students.forEach(r => { if (r.grade >= 1 && r.grade <= 3) gradeVotes[r.grade] = (gradeVotes[r.grade] || 0) + 1; });
  const topGrade = Number(Object.entries(gradeVotes).sort((a, b) => b[1] - a[1])[0]?.[0]) || formGrade || null;
  const hourVotes = {}; students.forEach(r => { if (r.hours > 0 && r.hours <= 80) hourVotes[r.hours] = (hourVotes[r.hours] || 0) + 1; });
  const topHours = Number(Object.entries(hourVotes).sort((a, b) => b[1] - a[1])[0]?.[0]) || null;
  return rows.map(r => {
    if (r.autoStruck === "여백") return { grade:null, cls:null, no:null, name:"", hours:0, struck:true, autoStruck:"여백", warn:[], box:r.box };
    const warn = [];
    let grade = r.grade;
    if (!(grade >= 1 && grade <= 3)) { grade = topGrade; warn.push("grade"); }
    let hours = r.hours;
    if (!(hours > 0 && hours <= 80)) { hours = topHours; warn.push("hours"); }
    const cls = r.cls >= 1 && r.cls <= 20 ? r.cls : null; if (!cls) warn.push("cls");
    const no = r.no >= 1 && r.no <= 45 ? r.no : null; if (!no) warn.push("no");
    // 두 방식 읽기가 엇갈린 칸(conf<60)은 확인 표시. 학년·시간은 확인서의 다수값과 같으면 믿어요
    Object.entries(r.conf || {}).forEach(([k, v]) => {
      if (k === "seq" || v >= 60 || warn.includes(k)) return;
      if (k === "grade" && grade === topGrade) return;
      if (k === "hours" && hours === topHours) return;
      warn.push(k);
    });
    return { grade, cls, no, ...(r.noAlts ? { noAlts: r.noAlts } : {}), name: r.name || "", ...(r.nameAlts ? { nameAlts: r.nameAlts } : {}), hours: r.autoStruck === "0시간" ? 0 : hours, struck: !!r.struck, autoStruck: r.autoStruck || "", warn: r.struck ? [] : warn, box: r.box };
  });
}

// 읽은 머리칸 → 기록 한 건
export function formRecord(read, { file = "", page = 0 } = {}) {
  const f = read.fields || {};
  const period = parsePeriod(f.period);
  const inside = read.inCurriculum ?? null; // 참고용(동그라미). 영역구분은 areaFor로 정해요
  return {
    id: `${(f.content || "확인서").slice(0, 12)}-${period.start}-${Math.random().toString(36).slice(2, 7)}`,
    file, page,
    content: f.content || "",
    start: period.start, end: period.end,
    place: (f.place || "").replace(/[^가-힣A-Za-z0-9()]/g, "") || "광덕고등학교",
    inCurriculum: inside,
    areaMode: "auto",
    rows: tidyRows(read.rows || [], read.grade),
  };
}

// '이하 여백' 줄: 이름 칸에 '백'·'여백'·'이하여백'(잘못 읽은 '벽'·'빽'도) 같은 글자만 있으면 학생이 아니에요
export const isFillerName = name => { const v = String(name || "").replace(/[\s\-·.]/g, ""); return !!v && /^[이하여백빈칸벽빽맥]+$/.test(v) && /[백칸벽빽맥]/.test(v); };

// 학생 키: 학년-반-번호
// 예전 확인서에 저장된 04반·03번과 엑셀의 4반·3번을 같은 학번으로 대조한다.
const seatPart = n => typeof n==="string" && /^\d+$/.test(n.trim()) ? Number(n) : n;
export const studentKey = (grade, cls, no) => `${seatPart(grade)}-${seatPart(cls)}-${seatPart(no)}`;

// 확인서들 → 학생별 누가기록(나이스 화면 순서)
// 영역구분: 반 전체가 받는 교육(봉사활동 사전교육·소양교육 등)만 '자율·자치활동', 나머지는 해당없음(빈칸).
// 확인서마다 직접 고를 수 있어요(areaMode: auto · in · none)
export const CLASS_WIDE_RE = /사전\s*교육|소양\s*교육/;
export function isClassWide(form, classSize) {
  if (CLASS_WIDE_RE.test(form?.content || "")) return true;
  const rows = (form?.rows || []).filter(r => !r.struck && r.cls);
  const classes = new Set(rows.map(r => `${r.grade}-${r.cls}`));
  if (classes.size !== 1 || rows.length < 15) return false;
  const size = classSize ? classSize(rows[0].grade, rows[0].cls) : 0;
  return size ? rows.length >= size * 0.8 : rows.length >= 20;
}
export function areaFor(form, classSize) {
  const mode = form?.areaMode || "auto";
  if (mode === "in") return "자율·자치활동";
  if (mode === "none") return "";
  return isClassWide(form, classSize) ? "자율·자치활동" : "";
}

export function buildLedger(forms, { classSize } = {}) {
  const map = new Map();
  (forms || []).forEach(form => { const area = areaFor(form, classSize); (form.rows || []).forEach((row, rowIndex) => {
    if (row.struck || !row.grade || !row.cls || !row.no || isFillerName(row.name)) return;
    const key = studentKey(row.grade, row.cls, row.no);
    if (!map.has(key)) map.set(key, { key, grade: seatPart(row.grade), cls: seatPart(row.cls), no: seatPart(row.no), names: {}, items: [] });
    const s = map.get(key);
    if (row.name) s.names[row.name] = (s.names[row.name] || 0) + 1;
    const flags = row.checked ? [] : [...new Set([...(row.warn || []).filter(k => k !== "seq"), ...(row.moved || row.movedFrom ? ["id"] : []), ...(row.readName ? ["name"] : []), ...(row.recheck ? ["recheck"] : [])])];
    s.items.push({ formId: form.id, rowIndex, ...(row.acceptedSpelling ? {acceptedSpelling:row.acceptedSpelling} : {}), start: form.start, end: form.end, area, content: form.content, kind: "학교", place: `(학교)${form.place || "광덕고등학교"}`, hours: Number(row.hours) || 0, name: row.name || "", readName: row.readName || "", moved: row.moved || row.movedFrom || "", flags, checked: !!row.checked, hasImg: !!form.hasImg });
  }); });
  return [...map.values()].map(s => {
    // 같은 활동(내용·시작·종료가 같음)이 확인서 두 장에 겹쳐 나오면 한 줄로(시간은 한 번만), 겹친 수를 남겨요
    const seen = new Map(); const uniq = [];
    s.items.forEach(item => { const k = `${norm(item.content)}|${item.start}|${item.end}`; const first = seen.get(k); if (first) { first.dups = (first.dups || 1) + 1; first.dupHours = [...(first.dupHours || [first.hours]), item.hours]; } else { seen.set(k, item); uniq.push(item); } });
    s.items = uniq;
    const items = s.items.sort((a, b) => String(a.start).localeCompare(String(b.start)) || String(a.content).localeCompare(String(b.content)));
    let acc = 0; items.forEach(item => { acc += item.hours; item.total = acc; });
    const name = Object.entries(s.names).sort((a, b) => b[1] - a[1])[0]?.[0] || "";
    return { ...s, name, items, total: acc };
  }).sort((a, b) => a.grade - b.grade || a.cls - b.cls || a.no - b.no);
}

// ── 나이스 '봉사활동 누가기록' 엑셀 읽기 ───────────────────────────────
const neisDate = v => { const m = String(v || "").match(/(20\d\d)\D(\d{1,2})\D(\d{1,2})/); return m ? `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}` : ""; };
// 나이스 › 학급담임 › 창의적체험활동 › 봉사활동실적관리 › 출력 › 저장(XLS · XLS data) 엑셀을 읽어요.
// 머리줄 이름으로 칸을 찾아서 칸 순서가 달라도 돼요. 학년·반 칸이 없으면 "2026학년도 2학년 04반" 줄, 그것도 없으면 fallback
export function parseNeisVolunteerRows(rows, fallback = {}) {
  const out = []; let grade = fallback.grade ? Number(fallback.grade) : null, cls = fallback.cls ? Number(fallback.cls) : null, cur = null; let col = null;
  const find = (line, re) => line.findIndex(v => re.test(v.replace(/\s/g, "")));
  rows.forEach(row => {
    const line = row.map(v => String(v ?? "").trim());
    const joined = line.join(" ");
    // 활동명이나 장소의 '1학년 4반'은 누가기록의 학반이 아니다. 자료 행을 머리글로 읽지 않는다.
    const isActivity = col && (line[col.content] || line[col.start] || /^\d+$/.test(line[col.no]));
    const gm = !isActivity && joined.match(/([1-3])\s*학년\s*0?(\d{1,2})\s*반/);
    if (gm && col?.grade == null) {
      if (grade !== Number(gm[1]) || cls !== Number(gm[2])) cur = null;
      grade = Number(gm[1]); cls = Number(gm[2]);
    }
    if (find(line, /^성명$/) >= 0 && find(line, /봉사활동내용|활동내용/) >= 0) {
      col = { no: find(line, /^번호$/), name: find(line, /^성명$/), start: find(line, /^시작일/), end: find(line, /^종료일/), area: find(line, /영역/), content: find(line, /봉사활동내용|활동내용/), place: find(line, /장소|기관/), hours: find(line, /^시간$|인정시간/), grade: find(line, /^학년$/), cls: find(line, /^반$/) };
      if (col.grade < 0) col.grade = null; if (col.cls < 0) col.cls = null;
      return;
    }
    if (!col) return;
    const at = k => (col[k] == null || col[k] < 0 ? "" : line[col[k]] || "");
    // 표시한 학급은 학년·반 열 자체가 없는 파일에만 쓴다. 값이 비거나 잘못된 열은 기존 반에 합치지 않는다.
    const no = at("no");
    if (/^\d+$/.test(no)) {
      const g = col.grade == null ? grade : Number(at("grade").match(/^(\d+)\s*(?:학년)?$/)?.[1]);
      const c = col.cls == null ? cls : Number(at("cls").match(/^(\d+)\s*반?$/)?.[1]);
      cur = { grade: g, cls: c, no: Number(no), name: at("name") || "" };
    }
    else if (cur && at("name") && at("name") !== cur.name) cur = null; // 번호 없이 다른 이름이면 새 학생인데 번호를 모름
    const content = at("content");
    if (!cur || !content || !cur.grade || !cur.cls) return;
    out.push({ ...cur, start: neisDate(at("start")), end: neisDate(at("end")), area: at("area"), content, place: at("place"), hours: Number(String(at("hours")).replace(/[^\d.]/g, "")) || 0 });
  });
  return out;
}

// 파일명·시트명·행 순서가 달라도 반 전체의 내용과 각 행의 등장 횟수가 같으면 사본이다.
// 한 원본에 여러 번 적혀 있는 같은 활동은 줄 단위로 지우지 않는다.
export function planNeisUpload(sheets) {
  const groups = new Map(), conflicts = [], split = [], rows = [], fileOf = {};
  let duplicates = 0;
  for (const sheet of sheets) {
    const classes = new Map();
    for (const row of sheet.rows) {
      const key = `${row.grade}-${row.cls}`;
      if (!classes.has(key)) classes.set(key, []);
      classes.get(key).push(row);
    }
    for (const [key, batch] of classes) {
      const lines = batch.map(r => JSON.stringify([r.no, r.name, r.start, r.end, r.area, r.content, r.place, r.hours])).sort();
      const signature = JSON.stringify(lines);
      if (!groups.has(key)) groups.set(key, { lines: new Set(), signatures: new Set(), names: new Set() });
      const seen = groups.get(key);
      if (seen.signatures.has(signature)) { duplicates++; continue; }
      if (seen.signatures.size) {
        const title = `${batch[0].grade}학년 ${batch[0].cls}반`;
        if (lines.some(line => seen.lines.has(line))) conflicts.push(title);
        else split.push(title);
      }
      seen.signatures.add(signature);
      lines.forEach(line => seen.lines.add(line));
      seen.names.add(sheet.file);
      fileOf[key] = [...seen.names].join(", ");
      rows.push(...batch);
    }
  }
  return { rows, fileOf, duplicates, conflicts: [...new Set(conflicts)], split: [...new Set(split)] };
}

const norm = text => String(text || "").replace(/[\s·.,()\-]/g, "").toLowerCase();
export function similar(a, b) {
  const x = norm(a), y = norm(b); if (!x || !y) return 0; if (x === y) return 1;
  if (x.includes(y) || y.includes(x)) return 0.9;
  const grams = s => { const set = new Set(); for (let i = 0; i < s.length - 1; i++) set.add(s.slice(i, i + 2)); return set; };
  const A = grams(x), B = grams(y); let hit = 0; A.forEach(v => { if (B.has(v)) hit++; });
  return (2 * hit) / Math.max(1, A.size + B.size);
}

// 확인서(기준) ↔ 나이스 대조: 학생마다 줄별로 다른 점을 모두 모아요
// issues: start(시작일) end(종료일) area(영역) content(활동명) hours(시간) name(이름) id(학번) missing(나이스에 없음) extra(확인서 없음)
export const ISSUE_LABEL = { start: "시작일 불일치", end: "종료일 불일치", area: "영역 불일치", content: "활동명 불일치", hours: "시간 불일치", name: "이름 불일치", id: "학번 불일치", missing: "나이스에 없음", extra: "확인서 미연결" };
export const ISSUE_ORDER = ["missing", "extra", "id", "name", "start", "end", "area", "content", "hours"];
const sameText = (a, b) => norm(a) === norm(b);
const sameArea = (a, b) => norm(a).replace(/활동$/, "") === norm(b).replace(/활동$/, "");
export function compareWithNeis(ledger, neisRows) {
  const byStudent = new Map();
  (neisRows || []).forEach(r => { const k = studentKey(r.grade, r.cls, r.no); if (!byStudent.has(k)) byStudent.set(k, []); byStudent.get(k).push(r); });
  const neisClasses = new Set((neisRows || []).map(r => `${seatPart(r.grade)}-${seatPart(r.cls)}`));
  const keys = new Set([...ledger.map(s => s.key), ...byStudent.keys()]);
  const result = [];
  keys.forEach(key => {
    const s = ledger.find(x => x.key === key);
    const neisList = byStudent.get(key) || [];
    const neis = neisList.map(r => ({ ...r, used: false }));
    const neisName = neisList[0]?.name || "";
    const lines = [];
    const first0 = s || neisList[0];
    // 나이스 엑셀을 올리지 않은 반은 대조하지 않아요
    if (!neisClasses.has(`${seatPart(first0.grade)}-${seatPart(first0.cls)}`)) {
      result.push({ key, grade: first0.grade, cls: first0.cls, no: first0.no, name: s?.name || "", formName: s?.name || "", formNames: [], neisName: "", noNeis: true, notInNeis: false, studentIssues: [], counts: {}, lines: (s?.items || []).map(item => ({ status: "", issues: [], form: item, neis: null })), formTotal: s?.total || 0, neisTotal: 0, problems: 0 });
      return;
    }
    // 확인서 줄 × 나이스 줄 점수를 모두 구해 높은 짝부터 맺어요(같은 활동이 1·2학기에 따로 있어도 날짜·시간으로 바른 짝)
    const items = s?.items || [];
    const pairs = [];
    items.forEach((item, ii) => neis.forEach((r, ri) => { let score = spellingOnly(item.content,r.content) ? 1 : similar(item.content, r.content); if (r.start === item.start) score += 0.3; if ((r.end || "") === (item.end || "")) score += 0.1; if (Number(r.hours) === Number(item.hours)) score += 0.05; if (score >= 0.8) pairs.push([score, ii, ri]); }));
    pairs.sort((a, b) => b[0] - a[0]);
    const matchOf = new Map(); const usedItem = new Set();
    pairs.forEach(([, ii, ri]) => { if (usedItem.has(ii) || neis[ri].used) return; usedItem.add(ii); neis[ri].used = true; matchOf.set(ii, neis[ri]); });
    items.forEach((item, ii) => {
      const issues = [];
      if (item.moved && !item.checked) issues.push("id");
      if (neisName && item.name && item.name !== neisName && !item.checked) issues.push("name");
      const best = matchOf.get(ii);
      if (best) {
        if (best.start !== item.start) issues.push("start");
        if ((best.end || "") !== (item.end || "")) issues.push("end");
        if (!sameArea(best.area, item.area)) issues.push("area");
        const spellingAccepted=isSpellingAccepted(item,best);
        if (!spellingAccepted && !sameText(best.content, item.content)) issues.push("content");
        if (Number(best.hours) !== Number(item.hours)) issues.push("hours");
        lines.push({ status: issues[0] ? ISSUE_ORDER.find(k => issues.includes(k)) : "ok", issues, form: item, neis: best, ...(spellingAccepted ? {spellingAccepted:true} : {}) });
      } else lines.push({ status: "missing", issues: ["missing", ...issues], form: item, neis: null });
    });
    neis.filter(r => !r.used).forEach(r => lines.push({ status: "extra", issues: ["extra"], form: null, neis: r }));
    lines.sort((a, b) => String((a.form || a.neis).start).localeCompare(String((b.form || b.neis).start)));
    const first = s || neisList[0];
    const formNames = [...new Set((s?.items || []).map(i => i.name).filter(Boolean))];
    // 나이스 엑셀을 올린 반인데 그 번호 학생이 나이스에 없으면 학번부터 확인
    const notInNeis = !!s && !neisList.length && neisClasses.has(`${first.grade}-${first.cls}`);
    const studentIssues = [];
    if (notInNeis) studentIssues.push("id");
    if (neisName && (s?.items || []).some(i => !i.checked && i.name && i.name !== neisName)) studentIssues.push("name");
    const counts = {}; lines.forEach(l => l.issues.forEach(k => { counts[k] = (counts[k] || 0) + 1; })); studentIssues.forEach(k => { counts[k] = Math.max(counts[k] || 0, 1); });
    result.push({ key, grade: first.grade, cls: first.cls, no: first.no, name: neisName || s?.name || "", formName: s?.name || "", formNames, neisName, notInNeis, studentIssues, counts, lines,
      formTotal: s?.total || 0, neisTotal: neisList.reduce((sum, r) => sum + (Number(r.hours) || 0), 0),
      problems: lines.filter(l => l.status !== "ok").length + (notInNeis ? 1 : 0) });
  });
  return result.sort((a, b) => a.grade - b.grade || a.cls - b.cls || a.no - b.no);
}

// 이름 한 글자만 다르게 읽었는지(같은 길이, 다른 글자 수)
export function nameDiff(a, b) {
  a = String(a || ""); b = String(b || "");
  if (!a || !b) return 99;
  if (a.length !== b.length) return 99;
  let d = 0; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) d++;
  return d;
}

// 읽은 줄 하나를 명단(people: [{grade,cls,no,name}])의 학생과 맞춰요.
// ok: 반·번호·이름 그대로 맞음 · moved: 이름이 꼭 같은 학생(그 학년에 한 명)으로 반·번호 옮김
// renamed: 반·번호 자리 학생 이름과 한 글자만 다름(이름을 잘못 읽음) · fuzzy: 한 글자만 다른 이름의 학생이 한 명뿐이라 그 학생으로
// unknown: 못 찾음
export function matchPerson(row, people) {
  const inGrade = (people || []).filter(p => Number(p.grade) === Number(row.grade) && p.name);
  if (!inGrade.length || !row.name) return { status: "unknown", person: null };
  const at = inGrade.find(p => Number(p.cls) === Number(row.cls) && Number(p.no) === Number(row.no));
  const uncertainSeat = row.warn?.some(k => ["grade", "cls", "no"].includes(k));
  // 반·번호까지 흐린 줄은 짧게 읽힌 이름과 같은 학생이나 한 글자만 비슷한 학생에게 곧바로 옮기지 않아요.
  const longer = inGrade.filter(p => missingFirst(row.name, p.name));
  if (uncertainSeat && (longer.length || (row.warn.includes("name") && at?.name !== row.name))) {
    return { status: "unknown", person: at || null };
  }
  if (at && at.name === row.name) return { status: "ok", person: at };
  // 이름을 두 번 읽은 것 중 하나가 이 자리 학생과 꼭 맞으면 그대로 맞음(잘못 읽은 쪽은 버려요)
  if (at && (row.nameAlts || []).includes(at.name)) return { status: "ok", person: at };
  // 읽은 반의 명단을 모르면(그 반 명단·나이스 엑셀 없음) 다른 반 학생으로 옮기지 않아요(같은 이름·비슷한 이름의 다른 학생일 수 있어요)
  if (!inGrade.some(p => Number(p.cls) === Number(row.cls))) return { status: "unknown", person: null };
  // 일부 학생만 있는 명렬에서는 원래 학번의 부재가 오인식의 근거가 될 수 없다.
  if (!at && Number(row.no) > 0) return { status: "unknown", person: null };
  const uniq = list => { const m = new Map(); list.forEach(p => m.set(`${p.cls}-${p.no}`, p)); return [...m.values()]; };
  const exact = uniq(inGrade.filter(p => p.name === row.name));
  if (longer.length) {
    if (!exact.length && at && longer.includes(at)) return { status: "renamed", person: at };
    return { status: "unknown", person: at || null };
  }
  if (exact.length === 1) return { status: "moved", person: exact[0] };
  if (exact.length > 1 || uncertainSeat) return { status: "unknown", person: at || null };
  if (at && nameDiff(at.name, row.name) <= 1) return { status: "renamed", person: at };
  const near = uniq(inGrade.filter(p => nameDiff(p.name, row.name) <= 1));
  const sameClass = near.filter(p => Number(p.cls) === Number(row.cls));
  // 비슷한 이름만으로 다른 학생에게 시간을 옮기지 않는다. 같은 반에서 두 자리 번호를
  // 한 자리로 읽었거나 숫자 판독의 다른 후보가 일치하는 경우에만 보정한다.
  if (at && sameClass.length === 1) {
    const p = sameClass[0];
    if ((+row.no > 0 && +row.no < 10 && +p.no > 9 && +p.no % 10 === +row.no) ||
        row.noAlts?.some(n => +n === +p.no)) return { status: "fuzzy", person: p };
  }
  return { status: "unknown", person: at || null };
}

// 명단(학교 명단 + 나이스 엑셀 이름)으로 반·번호·이름 바로잡기(예: 11번을 1번으로, 이름 한 글자를 잘못 읽음).
// 반·번호를 옮긴 줄은 moved에 확인서에서 읽은 자리를 남겨 '학번 다름'으로 보여 줘요
export function fixByRoster(forms, people) {
  // 같은 활동을 이미 가진 자리에 다시 옮기면 누가기록 중복 제거로 다른 학생의 줄이 사라진다.
  const activitySeat = (f, r) => JSON.stringify([norm(f.content), f.start, f.end || "", studentKey(r.grade, r.cls, r.no)]);
  const occupied = new Set();
  for (const form of forms || []) for (const r of form.rows || []) {
    if (!r.struck && r.no && !isFillerName(r.name)) occupied.add(activitySeat(form, r));
  }
  return (forms || []).map(form => ({ ...form, rows: (form.rows || []).map(row => {
    // 직접 수정·확인한 값과 다시 읽어 대조 중인 후보는 원장을 만들 때 다시 바꾸지 않아요.
    if (row.struck || row.checked || row.edited || row.recheck || row.inferred || row.suggestions || row.rosterPending || !row.name || !row.grade) return row;
    const { status, person } = matchPerson(row, people);
    if (status === "ok") { const fixed = person.name !== row.name ? { ...row, name: person.name } : row; return fixed.warn?.length ? { ...fixed, warn: fixed.warn.filter(k => !["name", "cls", "no", "grade"].includes(k)) } : fixed; } // 명단과 꼭 맞으면 학번·이름 확인 표시는 필요 없어요
    if (!person || status === "unknown") return row;
    if ((status === "moved" || status === "fuzzy") && occupied.has(activitySeat(form, person))) return row;
    const out = { ...row, name: person.name };
    if (person.name !== row.name) out.readName = row.name;
    if (Number(person.cls) !== Number(row.cls) || Number(person.no) !== Number(row.no)) { out.cls = Number(person.cls); out.no = Number(person.no); out.moved = `${row.cls}반 ${row.no}번`; }
    return out;
  }) }));
}

// 표 찾기: 기본으로 안 되면 선 어둡기를 바꿔 다시(흐린 스캔·진한 음영)
export function locateFormRetry(g, w, h) {
  for (const opts of [{}, { lineDark: 230 }, { lineDark: 170 }]) { const L = locateForm(g, w, h, opts); if (L) return L; }
  return null;
}

// 같은 활동 확인서 묶음: 활동명이 같거나 비슷하고(잘못 읽은 글자 몇 개 차이) 시작일이 같은 확인서들
// (반마다 따로 낸 확인서, 1장에서 잘못 읽은 활동명을 나이스대로 고칠 때 함께 고쳐요)
// 수정본 찾기: 새로 읽은 확인서 중, 조치 전 메모(isOpen)가 있는 저장된 확인서와 같은 활동(활동명 비슷)이고
// 학생이 절반 이상 겹치는 것. 반환: Map(새 확인서 id → 바꿀 저장된 확인서). 저장된 확인서 하나는 한 번만 짝지어요
export function findCorrections(saved, fresh, isOpen) {
  const stuOf = f => new Set((f.rows || []).filter(r => !r.struck && !isFillerName(r.name)).map(r => studentKey(r.grade, r.cls, r.no)));
  const out = new Map(); const taken = new Set();
  (fresh || []).forEach(nf => {
    const ns = stuOf(nf); if (!ns.size) return;
    const old = (saved || []).find(o => {
      if (taken.has(o.id) || !isOpen(o) || similar(o.content, nf.content) < 0.6) return false;
      const os = stuOf(o); if (!os.size) return false;
      let hit = 0; ns.forEach(k => { if (os.has(k)) hit++; });
      return hit >= Math.ceil(Math.min(os.size, ns.size) / 2);
    });
    if (old) { out.set(nf.id, old); taken.add(old.id); }
  });
  return out;
}

// 수정본을 다 읽지 못했는지: 멈췄거나 못 읽은 쪽이 있으면 그 쪽의 확인서가 '수정본에 없는 것'처럼 보여요. 이때는 기존 확인서를 지우지 않아요.
// scan: { done: 끝까지 읽음, stopped: 중간에 멈춤, failed: 못 읽은 쪽 목록 }. 반환: 확인창에 쓸 까닭(다 읽었으면 "")
export function unreadReason(scan) {
  if (!scan?.done || scan.stopped) return "읽기가 중간에 멈춰";
  const pages = [...new Set((scan.failed || []).map(f => Number(f?.page)).filter(Boolean))].sort((a, b) => a - b);
  if (!(scan.failed || []).length) return "";
  return pages.length ? `수정본 ${pages.slice(0, 6).join(", ")}쪽${pages.length > 6 ? ` 외 ${pages.length - 6}쪽` : ""}을 읽지 못해` : "수정본에 읽지 못한 쪽이 있어";
}

// 파일 수정본 짝짓기: 바꿀 파일의 확인서(olds)와 수정본에서 새로 읽은 확인서(news)를
// 활동명 비슷 + 학생 절반 이상 겹침으로 먼저, 안 되면 같은 쪽 번호로 짝지어요.
// 반환: { pairs: Map(새 id → 옛 확인서), addOnly: 짝 없는 새 확인서, dropOld: 짝 없는 옛 확인서 }
export function planFileFix(olds, news) {
  const stuOf = f => new Set((f.rows || []).filter(r => !r.struck && !isFillerName(r.name)).map(r => studentKey(r.grade, r.cls, r.no)));
  const pairs = new Map(); const taken = new Set();
  const overlap = (a, b) => { const x = stuOf(a), y = stuOf(b); if (!x.size || !y.size) return false; let hit = 0; y.forEach(k => { if (x.has(k)) hit++; }); return hit >= Math.ceil(Math.min(x.size, y.size) / 2); };
  (news || []).forEach(nf => { const o = (olds || []).find(o => !taken.has(o.id) && similar(o.content, nf.content) >= 0.6 && overlap(o, nf)); if (o) { pairs.set(nf.id, o); taken.add(o.id); } });
  // 쪽 번호로 짝지을 때도 활동명이 비슷하거나 같은 학생이 있어야 해요(한쪽을 못 읽어 비교할 수 없으면 쪽 번호를 믿어요)
  const related = (a, b) => { const x = stuOf(a), y = stuOf(b); if ((!a.content || !b.content) && (!x.size || !y.size)) return true; return (!!a.content && !!b.content && similar(a.content, b.content) >= 0.5) || [...y].some(k => x.has(k)); };
  (news || []).forEach(nf => { if (pairs.has(nf.id) || !nf.page) return; const o = (olds || []).find(o => !taken.has(o.id) && o.page === nf.page && related(o, nf)); if (o) { pairs.set(nf.id, o); taken.add(o.id); } });
  return { pairs, addOnly: (news || []).filter(nf => !pairs.has(nf.id)), dropOld: (olds || []).filter(o => !taken.has(o.id)) };
}

export function sameActivityForms(forms, base) {
  return (forms || []).filter(f => f.id === base.id || ((f.start || "") === (base.start || "") && similar(f.content, base.content) >= 0.75));
}

// 저장할 때는 사진과 명렬 후보 목록은 빼고, 재검토가 필요한지만 남긴다.
// 후보는 확인할 때의 학교 명렬에서 다시 조회한다.
export function storedScanRow({crop,box,conf,suggestions,...row}) {
  if (suggestions?.length) row.rosterPending=true;
  return row;
}

// 다시 읽은 쪽을 저장된 확인서에 합치기: 선생님이 고치거나(edited) 확인한(checked) 줄은 그대로,
// 나머지 줄과(확인서를 손대지 않았으면) 활동명·장소는 새로 읽은 값으로. 반환: { form, rowMap } (새 줄 번호 → 판독 줄 번호)
export function mergeReread(saved, rec) {
  const key = r => `${r.grade}-${r.cls}-${r.no}`;
  const keep = (saved.rows || []).filter(r => r.checked || r.edited || r.acceptedSpelling);
  const used = new Set();
  const rows = []; const rowMap = {};
  (rec.rows || []).forEach((nr, ni) => {
    const k = keep.findIndex((r, i) => !used.has(i) && (key(r) === key(nr) || (r.name && r.name === nr.name)));
    if (k >= 0) { used.add(k); rows.push(keep[k]); } else { rows.push(storedScanRow(nr)); }
    rowMap[rows.length - 1] = ni;
  });
  keep.forEach((r, i) => { if (!used.has(i)) rows.push(r); });
  // 빈 종료일 보완은 재인식 비교에서 직접 선택한다. 자동 병합은 기존 기간을 지킨다.
  const head = saved.edited ? {} : { content: rec.content || saved.content,
    ...(!saved.start && !saved.end && !rec.end && rec.start ? { start: rec.start } : {}), place: rec.place || saved.place };
  return { form: { ...saved, ...head, rows, rereadAt: Date.now() }, rowMap };
}

// 다시 읽은 쪽(rec)을 저장된 확인서에 합친 확인서와 줄 사진. 저장하는 순간의 최신 확인서(saved)로 불러야
// 읽는 동안 다른 선생님이 고치거나 확인한 줄·오류 메모가 되돌아가지 않아요. imgs: 새 사진이 없으면 null
export function applyReread(saved, rec) {
  const { form, rowMap } = mergeReread(saved, rec);
  const rows = {};
  form.rows.forEach((r, i) => { const ni = rowMap[i]; const crop = ni != null ? rec.rows[ni]?.crop : null; if (crop) rows[i] = crop; });
  const imgs = rec.preview || Object.keys(rows).length ? { preview: rec.preview || "", rows } : null;
  return { form: { ...form, hasImg: !!imgs || !!saved.hasImg, pdfKey: rec.pdfKey || saved.pdfKey || "", file: rec.file || saved.file, page: rec.page || saved.page }, imgs };
}

// 확인서 바꾸기: changes는 Map(id → { build(최신 확인서), lost }). 그사이 다른 선생님이 그 확인서를 지웠으면 lost를 새로 넣어요
export function applyFormChanges(forms, changes) {
  const seen = new Set();
  const next = (forms || []).map(f => { const c = changes.get(f.id); if (!c) return f; seen.add(f.id); return c.build(f); });
  return [...next, ...[...changes].filter(([id, c]) => !seen.has(id) && c.lost).map(([, c]) => c.lost)];
}

// 이어지는 명단 쪽 찾기(선 어둡기를 바꿔 다시)
export function locateContinuationRetry(g, w, h) {
  for (const opts of [{}, { lineDark: 230 }, { lineDark: 170 }]) { const L = locateContinuation(g, w, h, opts); if (L) return L; }
  return null;
}
