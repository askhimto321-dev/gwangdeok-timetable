// 동아리 찾기: 학생 동아리 신청 결과(반별 시트) + 동아리 목록(지도교사)을 맞춰 학생별 동아리·지도교사를 찾아요.
// 화면 없이 쓰는 부분(읽기·맞추기)만 여기 두고 테스트해요.

const cell = v => String(v ?? "").replace(/\s+/g, " ").trim();
const findCol = (head, tests) => head.findIndex(h => tests.some(t => (t instanceof RegExp ? t.test(h) : h === t)));

// 이름 비교용: 띄어쓰기·괄호·기호를 빼고, 자주 섞여 쓰는 글자를 맞춰요(컨텐츠 → 콘텐츠)
export const clubKey = s => cell(s).toLowerCase().replace(/컨텐츠/g, "콘텐츠").replace(/[\s()（）[\]{}_,.·:;'"!?~\-/&+]/g, "");
// 괄호 속·'_' 뒤 덧붙인 말을 뺀 기본 이름: "과학탐구1반_화학" → "과학탐구1반", "언론미디어반(방송반)" → "언론미디어반"
export const clubBase = s => clubKey(cell(s).replace(/\s*[(（][^)）]*[)）]?\s*$/, "").replace(/_.*$/, ""));

// 두 글자씩 겹치는 정도(0~1)
export function clubSimilar(a, b) {
  const x = clubKey(a), y = clubKey(b); if (!x || !y) return 0; if (x === y) return 1;
  const grams = s => { const set = new Set(); for (let i = 0; i < s.length - 1; i++) set.add(s.slice(i, i + 2)); return set; };
  const A = grams(x), B = grams(y); let hit = 0; A.forEach(v => { if (B.has(v)) hit++; });
  return (2 * hit) / Math.max(1, A.size + B.size);
}

// 학생 신청 결과: 시트마다 '학년·반·번호·이름·동아리(·장소)' 머리줄. sheets: [{ name, rows: 2차원 배열 }]
export function parseClubStudents(sheets) {
  const out = []; const seen = new Set();
  for (const { name: sheetName, rows } of sheets || []) {
    const hi = (rows || []).slice(0, 10).findIndex(r => (r || []).map(cell).includes("이름") && (r || []).map(cell).some(h => /동아리/.test(h)));
    if (hi < 0) continue;
    const head = rows[hi].map(cell);
    const col = { grade: findCol(head, ["학년"]), cls: findCol(head, ["반"]), no: findCol(head, ["번호", "번"]), name: findCol(head, ["이름", "성명"]), club: findCol(head, [/^동아리(명|\s*이름)?$/, /동아리/]), place: findCol(head, ["장소", /활동\s*장소/]) };
    const [sg, sc] = String(sheetName || "").split("-").map(Number); // 시트 이름 "1-3"이면 학년·반으로도 써요
    for (const r of rows.slice(hi + 1)) {
      const name = cell(r[col.name]); const club = cell(r[col.club]);
      if (!name) continue;
      const grade = Number(cell(r[col.grade])) || sg || null, cls = Number(cell(r[col.cls])) || sc || null, no = Number(cell(r[col.no])) || null;
      const key = `${grade}-${cls}-${no}-${name}-${club}`; if (seen.has(key)) continue; seen.add(key);
      out.push({ grade, cls, no, name, club, place: col.place >= 0 ? cell(r[col.place]) : "" });
    }
  }
  return out.sort((a, b) => (a.grade - b.grade) || (a.cls - b.cls) || ((a.no || 99) - (b.no || 99)));
}

// 동아리 목록: '동아리 이름'·'지도교사' 머리줄(구분·대분류·희망장소는 있으면). rows: 2차원 배열
export function parseClubList(rows) {
  const hi = (rows || []).slice(0, 15).findIndex(r => { const h = (r || []).map(cell); return h.some(x => /지도\s*교사|담당\s*교사/.test(x)) && h.some(x => /동아리/.test(x)); });
  if (hi < 0) return [];
  const head = rows[hi].map(cell);
  const col = { name: findCol(head, [/동아리\s*(이름|명)/, /^동아리$/]), teacher: findCol(head, [/지도\s*교사/, /담당\s*교사/]), place: findCol(head, [/장소/]), area: findCol(head, ["대분류", /계열/]), status: findCol(head, [/구분/]) };
  if (col.name < 0 || col.teacher < 0) return [];
  const out = [];
  for (const r of rows.slice(hi + 1)) {
    const name = cell(r[col.name]);
    if (!name || /^\d+$/.test(name)) continue; // 빈 줄·계열별 합계 줄
    out.push({ name, teacher: cell(r[col.teacher]), place: col.place >= 0 ? cell(r[col.place]) : "", area: col.area >= 0 ? cell(r[col.area]) : "", closed: col.status >= 0 && /폐지/.test(cell(r[col.status])) });
  }
  return out;
}

// 학생 파일의 동아리 이름 → 목록의 동아리. 같은 이름 → 기본 이름이 같거나 한쪽이 다른 쪽으로 시작 → 비슷한 이름(0.8 이상)
// 폐지된 동아리·지도교사 없는 줄보다 운영 중이고 지도교사가 있는 쪽을 먼저 골라요. 반환: { club, how } (how: exact · base · close · "")
export function matchClub(name, list) {
  const k = clubKey(name); if (!k || !list?.length) return { club: null, how: "" };
  const rank = c => (c.closed ? 0 : 2) + (c.teacher ? 1 : 0);
  const best = arr => arr.slice().sort((a, b) => rank(b) - rank(a) || clubKey(b.name).length - clubKey(a.name).length)[0] || null;
  const exact = best(list.filter(c => clubKey(c.name) === k)); if (exact) return { club: exact, how: "exact" };
  const base = clubBase(name);
  const byBase = best(list.filter(c => { const ck = clubKey(c.name), cb = clubBase(c.name); return (base && (cb === base || ck === base)) || (ck.length >= 3 && k.startsWith(ck)) || (k.length >= 3 && ck.startsWith(k)); }));
  if (byBase) return { club: byBase, how: "base" };
  const scored = list.map(c => [c, clubSimilar(name, c.name)]).filter(([, s]) => s >= 0.8).sort((a, b) => b[1] - a[1] || rank(b[0]) - rank(a[0]));
  return scored.length ? { club: scored[0][0], how: "close" } : { club: null, how: "" };
}

// 학생 파일의 동아리마다 목록과 맞춘 결과. fix: { 동아리 이름: 지도교사 } (선생님이 직접 적은 지도교사가 먼저)
export function clubTable(students, list, fix = {}) {
  const byName = new Map();
  for (const s of students || []) {
    if (!s.club) continue;
    const it = byName.get(s.club) || { name: s.club, places: new Map(), count: [0, 0, 0, 0] };
    it.count[0]++; if (s.grade >= 1 && s.grade <= 3) it.count[s.grade]++;
    if (s.place) it.places.set(s.place, (it.places.get(s.place) || 0) + 1);
    byName.set(s.club, it);
  }
  return [...byName.values()].map(it => {
    const { club, how } = matchClub(it.name, list);
    const fixed = cell(fix[it.name]);
    const place = [...it.places.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || club?.place || "";
    return { name: it.name, teacher: fixed || club?.teacher || "", fixed: !!fixed, listName: club?.name || "", how: fixed ? "fix" : how, area: club?.area || "", place, count: it.count };
  }).sort((a, b) => a.name.localeCompare(b.name, "ko"));
}

// 구글 시트 주소 → CSV 주소(gviz). 시트 번호(gid)는 주소에 있으면 그대로
export function sheetCsvUrl(url) {
  const m = String(url || "").match(/docs\.google\.com\/spreadsheets\/d\/([A-Za-z0-9_-]+)/); if (!m) return "";
  const gid = (String(url).match(/[#?&]gid=(\d+)/) || [])[1];
  return `https://docs.google.com/spreadsheets/d/${m[1]}/gviz/tq?tqx=out:csv${gid ? `&gid=${gid}` : ""}`;
}

// CSV 글 → 2차원 배열(따옴표 안 쉼표·줄바꿈 처리)
export function parseCsv(text) {
  const rows = []; let row = [], cur = "", q = false;
  const s = String(text || "").replace(/^﻿/, "");
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (q) { if (ch === '"') { if (s[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += ch; continue; }
    if (ch === '"') q = true; else if (ch === ",") { row.push(cur); cur = ""; } else if (ch === "\n" || ch === "\r") { if (ch === "\r" && s[i + 1] === "\n") i++; row.push(cur); rows.push(row); row = []; cur = ""; } else cur += ch;
  }
  if (cur || row.length) { row.push(cur); rows.push(row); }
  return rows;
}
