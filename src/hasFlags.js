// :has() 규칙은 글자 하나만 바뀌어도 감싸는 상자 전체의 모양을 다시 계산하게 해서 입력이 끊긴다.
// 그래서 :has(조건)을 표시 속성([data-kdh번호])으로 바꾸고, 화면 구조가 바뀔 때만 조건에 맞는 요소를 찾아 표시한다.
// 마우스·포커스·체크처럼 구조가 바뀌지 않아도 달라지는 조건은 브라우저의 :has()를 그대로 쓴다.
import { isPrintOnly } from "./printStyles.js";

const LIVE = /:(?!has\(|not\(|is\(|where\(|empty|only-|first-|last-|nth-|enabled|disabled|root)[a-z-]+/;
const ATTR = /\[\s*([\w-]+)/g;
const TOKEN = /[.#][\w-]+/g;

function closing(text, open) {
  let depth = 0, quote = "";
  for (let i = open; i < text.length; i += 1) {
    const ch = text[i];
    if (quote) { if (ch === "\\") i += 1; else if (ch === quote) quote = ""; }
    else if (ch === '"' || ch === "'") quote = ch;
    else if (ch === "(" || ch === "[") depth += 1;
    else if (ch === ")" || ch === "]") { depth -= 1; if (!depth) return i; }
  }
  return -1;
}
export function splitList(text) {
  const parts = [];
  let depth = 0, quote = "", from = 0;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (quote) { if (ch === "\\") i += 1; else if (ch === quote) quote = ""; }
    else if (ch === '"' || ch === "'") quote = ch;
    else if (ch === "(" || ch === "[") depth += 1;
    else if (ch === ")" || ch === "]") depth -= 1;
    else if (ch === "," && !depth) { parts.push(text.slice(from, i).trim()); from = i + 1; }
  }
  return [...parts, text.slice(from).trim()];
}
// 괄호 안을 지운 겉 글자(클래스·아이디를 찾을 때 :not(.x) 안의 것을 세지 않는다).
const bare = text => { let out = text, before; do { before = out; out = out.replace(/\([^()]*\)/g, ""); } while (out !== before); return out.replace(/\[[^\]]*\]/g, ""); };

// 선택자의 명시도 [아이디, 클래스, 태그]. 표시 속성으로 바꿔도 규칙의 우선순위가 달라지지 않게 맞춘다.
export function weight(selector) {
  const best = list => list.map(weight).sort((a, b) => b[0] - a[0] || b[1] - a[1] || b[2] - a[2])[0];
  const list = splitList(selector);
  if (list.length > 1) return best(list);
  const sum = [0, 0, 0];
  let rest = selector, at;
  while ((at = rest.search(/:(?:not|is|has|where|nth-[a-z-]+)\(/)) >= 0) {
    const open = rest.indexOf("(", at), end = closing(rest, open), name = rest.slice(at + 1, open);
    if (name.startsWith("nth-")) sum[1] += 1;
    else if (name !== "where") best(splitList(rest.slice(open + 1, end))).forEach((n, i) => { sum[i] += n; });
    rest = rest.slice(0, at) + rest.slice(end + 1);
  }
  rest = rest.replace(/::[\w-]+/g, () => { sum[2] += 1; return ""; }).replace(/\[[^\]]*\]/g, () => { sum[1] += 1; return ""; });
  rest = rest.replace(/#[\w-]+/g, () => { sum[0] += 1; return ""; }).replace(/[.:][\w-]+/g, () => { sum[1] += 1; return ""; });
  sum[2] += (rest.match(/[a-zA-Z][\w-]*/g) || []).length;
  return sum;
}
const flagged = (name, [a, b, c]) => {
  const mark = b ? `[${name}]`.repeat(b) : `:where([${name}])`;
  return a + c ? `${mark}:not(${"kd ".repeat(c).trim()}${"#kd".repeat(a)}:not(*))` : mark;
};

// 조건 앞에 붙은 이름(태그·클래스·아이디)만 남긴다. 규칙에도 원래 이름이 남아 있어 넉넉히 표시해도 모양은 같다.
function anchorOf(selector, at, parent) {
  let from = at, depth = 0;
  while (from > 0) {
    const ch = selector[from - 1];
    if (ch === ")" || ch === "]") depth += 1;
    else if (ch === "(" || ch === "[") { if (!depth) break; depth -= 1; }
    else if (!depth && /[\s,>+~]/.test(ch)) break;
    from -= 1;
  }
  const own = selector.slice(from, at);
  if (!own && selector.slice(0, from).endsWith(":not(")) return anchorOf(selector, from - 5, parent);
  if (own.includes("&")) {
    const names = splitList(parent || "").map(part => {
      const text = bare(part), last = text.split(/[\s>+~]+/).filter(Boolean).at(-1) || "";
      return part.includes("&") ? "" : (last.match(/^[a-zA-Z][\w-]*|[.#][\w-]+/g) || []).join("");
    });
    const extra = (bare(own).match(TOKEN) || []).join("");
    return names.every(Boolean) && names.length ? `:is(${names.join(",")})${extra}` : extra || "*";
  }
  return (bare(own).replace(/::?[\w-]+/g, "").match(/^[a-zA-Z][\w-]*|[.#][\w-]+/g) || []).join("") || "*";
}

// 선택자의 :has()를 표시 속성으로 바꾼다. flag(대상, 조건)은 속성 이름을 돌려준다.
export function replaceHas(selector, flag, parent = "") {
  let out = "", from = 0, at;
  while ((at = selector.indexOf(":has(", from)) >= 0) {
    const end = closing(selector, at + 4);
    if (end < 0) break;
    const inside = selector.slice(at + 5, end);
    out += selector.slice(from, at);
    const name = LIVE.test(inside) || inside.includes("&") ? "" : flag(anchorOf(selector, at, parent), inside);
    out += name ? flagged(name, weight(inside)) : selector.slice(at, end + 1);
    from = end + 1;
  }
  return out + selector.slice(from);
}

const flags = new Map();
const converted = new WeakSet();
const watched = new Set(["class", "id"]);
// 이름(.클래스, #아이디, 태그, [속성)마다 그 이름이 나오는 조건들. 바뀐 요소와 상관있는 조건만 다시 찾는다.
const byName = new Map();
const positional = new Set();
let observer = null, extended = false;

// 순서나 '아님'을 보는 조건은 어떤 요소가 들고 나도 달라질 수 있다.
const ORDER = /:(?:nth-|first-|last-|only-|empty|not\()|[+*]/;
export function namesIn(selector) {
  const names = new Set([...selector.matchAll(ATTR)].map(([, name]) => `[${name.toLowerCase()}`));
  if (/:(?:dis|en)abled/.test(selector)) names.add("[disabled");
  const text = selector.replace(/\[[^\]]*\]/g, " ");
  for (const [name] of text.matchAll(TOKEN)) names.add(name);
  for (const [, name] of text.matchAll(/(?:^|[\s>+~(,])([a-zA-Z][\w-]*)/g)) names.add(name.toLowerCase());
  return names;
}

function flagName(anchor, inside) {
  const key = `${anchor}|${inside}`;
  if (!flags.has(key)) {
    const query = `${anchor === "*" ? "" : anchor}:has(${inside})`;
    try { document.querySelector(query); } catch { return ""; }
    // 한 갈래라도 찾을 이름이 없으면 미리 거를 수 없다.
    const need = splitList(inside).map(part => (bare(part).match(TOKEN) || [])[0]);
    const flag = { name: `data-kdh${flags.size + 1}`, query, need: need.every(Boolean) ? need : null, host: (bare(anchor).match(TOKEN) || [])[0], marked: new Set() };
    flags.set(key, flag);
    const names = namesIn(inside);
    if (!names.size || ORDER.test(inside)) positional.add(flag);
    for (const name of [...names, ...anchor.match(TOKEN) || []]) {
      if (!byName.has(name)) byName.set(name, new Set());
      byName.get(name).add(flag);
      if (name[0] === "[" && !watched.has(name.slice(1))) { watched.add(name.slice(1)); extended = true; }
    }
  }
  return flags.get(key).name;
}
const exists = token => token[0] === "#" ? document.getElementById(token.slice(1)) : document.getElementsByClassName(token.slice(1)).length;

export function refreshHasFlags(list = flags.values()) {
  const seen = new Map();
  const present = token => { if (!seen.has(token)) seen.set(token, !!exists(token)); return seen.get(token); };
  for (const flag of list) {
    const found = flag.host && !present(flag.host) || flag.need && !flag.need.some(present) ? [] : document.querySelectorAll(flag.query);
    if (!found.length && !flag.marked.size) continue;
    const next = new Set(found);
    for (const el of flag.marked) if (!next.has(el)) el.removeAttribute(flag.name);
    for (const el of next) if (!el.hasAttribute(flag.name)) el.setAttribute(flag.name, "");
    flag.marked = next;
  }
}

const words = text => (text || "").split(/\s+/).filter(Boolean);
function affected(records) {
  const found = new Set(), names = new Set();
  let moved = false;
  const take = name => { if (!names.has(name)) { names.add(name); for (const flag of byName.get(name) || []) found.add(flag); } };
  const read = el => {
    take(el.localName);
    if (el.id) take(`#${el.id}`);
    for (const name of el.classList) take(`.${name}`);
    for (const { name } of el.attributes) take(`[${name}`);
  };
  for (const { type, target, attributeName, oldValue, addedNodes, removedNodes } of records) {
    if (type === "attributes") {
      if (attributeName === "class") {
        const was = new Set(words(oldValue)), now = new Set(target.classList);
        for (const name of was) if (!now.has(name)) take(`.${name}`);
        for (const name of now) if (!was.has(name)) take(`.${name}`);
      } else if (attributeName === "id") { take(`#${oldValue}`); take(`#${target.id}`); }
      take(`[${attributeName}`);
      continue;
    }
    for (const list of [addedNodes, removedNodes]) for (const node of list) {
      if (node.nodeType !== 1) continue;
      moved = true;
      const inside = node.getElementsByTagName("*");
      if (inside.length > 1500) return flags.values();
      read(node);
      for (const el of inside) read(el);
    }
    // 글자가 들고 나면 비어 있는지(:empty)만 달라진다.
    if (!moved && (!target.firstChild || addedNodes.length === target.childNodes.length)) moved = true;
  }
  if (moved) for (const flag of positional) found.add(flag);
  return found;
}
function watch() {
  observer?.disconnect();
  observer = new MutationObserver(records => refreshHasFlags(affected(records)));
  observer.observe(document, { subtree: true, childList: true, attributes: true, attributeOldValue: true, attributeFilter: [...watched] });
  extended = false;
}

function convertRules(rules, parent) {
  let changed = false;
  for (const rule of Array.from(rules || [])) {
    if (isPrintOnly(rule.media?.mediaText)) continue;
    const before = rule.selectorText;
    if (before?.includes(":has(")) {
      const next = replaceHas(before, flagName, parent);
      if (next !== before) { rule.selectorText = next; changed = true; }
    }
    if (rule.cssRules?.length && convertRules(rule.cssRules, before || parent)) changed = true;
  }
  return changed;
}
export function convertHasSheet(sheet) {
  if (!sheet || converted.has(sheet) || isPrintOnly(sheet.media?.mediaText)) return;
  let changed = false;
  try { changed = convertRules(sheet.cssRules, ""); converted.add(sheet); } catch { return; /* 다른 출처의 시트는 읽을 수 없다 */ }
  if (!changed) return;
  if (!observer) window.addEventListener("beforeprint", () => refreshHasFlags());
  if (!observer || extended) watch();
  refreshHasFlags();
}
