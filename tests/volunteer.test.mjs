import test from "node:test";
import assert from "node:assert/strict";
import { ledgerDates, shortPeriod, volunteerPeriod } from "../src/volunteerPeriod.js";
import { parsePeriod, parseNeisVolunteerRows, buildLedger, compareWithNeis, tidyRows, locateContinuation, locateForm, cleanText, mergeReread } from "../src/volunteerOcr.js";

test("확인서 기간 읽기", () => {
  assert.deepEqual(parsePeriod("2026년 4월 1일 ~ 2026년 7월 21일"), { start: "2026-04-01", end: "2026-07-21" });
  assert.deepEqual(parsePeriod("2026년 3월 6일"), { start: "2026-03-06", end: "" });
  assert.deepEqual(parsePeriod("2026년 3월 30일 ~ 11월 30일"), { start: "2026-03-30", end: "2026-11-30" });
});

test("빈 칸은 다수값으로 메우고 확인 표시", () => {
  const rows = tidyRows([{ grade: 1, cls: 1, no: 1, name: "가", hours: 5, conf: {} }, { grade: null, cls: 2, no: 3, name: "나", hours: null, conf: {} }, { grade: 1, cls: 3, no: 4, name: "다", hours: 5, conf: { no: 30 } }], 1);
  assert.equal(rows[1].grade, 1); assert.equal(rows[1].hours, 5);
  assert.deepEqual(rows[1].warn.sort(), ["grade", "hours"]);
  assert.deepEqual(rows[2].warn, ["no"]);
});

const forms = [
  { id: "a", content: "봉사활동 사전교육", start: "2026-03-06", end: "", place: "광덕고등학교", inCurriculum: true, rows: [{ grade: 2, cls: 4, no: 1, name: "학생가", hours: 1 }, { grade: 2, cls: 4, no: 2, name: "학생나", hours: 1, struck: true }] },
  { id: "b", content: "교육과정 박람회 서포터즈", start: "2026-04-24", end: "2026-06-05", place: "광덕고등학교", inCurriculum: false, rows: [{ grade: 2, cls: 4, no: 1, name: "학생가", hours: 10 }] },
];

test("확인서 → 학생별 누가기록(나이스 순서·누계)", () => {
  const led = buildLedger(forms);
  assert.equal(led.length, 1);
  assert.deepEqual(led[0].items.map(i => [i.area, i.hours, i.total]), [["자율·자치활동", 1, 1], ["", 10, 11]]);
  assert.equal(led[0].items[0].place, "(학교)광덕고등학교");
});

test("나이스 엑셀 읽기와 대조", () => {
  const sheet = [
    ["", "", "", "", "봉사활동 누가기록"],
    ["2026학년도 2학년   04반", "", "", "", "", "", "", "조회일자 : "],
    ["번호", "성명", "시작일", "종료일", "영역구분", "봉사활동 내용", "장소또는주관기관명", "시간", "시간누계"],
    [1, "학생가", "2026.03.06.(금)", "", "자율·자치활동", "봉사활동 사전교육", "(학교)광덕고등학교", 1, 1],
    ["", "", "2026.04.24.(금)", "2026.06.05.(금)", "", "교육과정 박람회 서포터즈", "(학교)광덕고등학교", 8, 9],
    ["", "", "2026.08.21.(금)", "", "자율·자치활동", "봉사활동 소양교육", "(학교)광덕고등학교", 1, 10],
  ];
  const neis = parseNeisVolunteerRows(sheet);
  assert.equal(neis.length, 3);
  assert.deepEqual(neis[1], { grade: 2, cls: 4, no: 1, name: "학생가", start: "2026-04-24", end: "2026-06-05", area: "", content: "교육과정 박람회 서포터즈", place: "(학교)광덕고등학교", hours: 8 });
  const [s] = compareWithNeis(buildLedger(forms), neis);
  assert.deepEqual(s.lines.map(l => l.status), ["ok", "hours", "extra"]);
  assert.equal(s.problems, 2);
  assert.equal(s.formTotal, 11); assert.equal(s.neisTotal, 10);
});

test("명단 이름으로 반·번호 바로잡기", async () => {
  const { fixByRoster } = await import("../src/volunteerOcr.js");
  const forms = [{ id: "x", rows: [{ grade: 2, cls: 4, no: 1, name: "학생라", hours: 5 }, { grade: 2, cls: 4, no: 2, name: "학생없음", hours: 5 }] }];
  const people = [{ grade: 2, cls: 4, no: 11, name: "학생라" }, { grade: 2, cls: 4, no: 1, name: "학생가" }];
  const [f] = fixByRoster(forms, people);
  assert.equal(f.rows[0].no, 11); assert.equal(f.rows[0].moved, "4반 1번");
  assert.equal(f.rows[1].no, 2);
  // 같은 학년에 같은 이름이 둘이면 건드리지 않아요
  const [g] = fixByRoster(forms, [...people, { grade: 2, cls: 7, no: 3, name: "학생라" }]);
  assert.equal(g.rows[0].no, 1);
});

test("대조: 날짜·영역·활동명·이름·학번·시간을 줄마다 모두 표시", async () => {
  const { compareWithNeis, buildLedger } = await import("../src/volunteerOcr.js");
  const forms = [
    { id: "a", content: "교내 카페 운영", start: "2026-04-06", end: "2026-07-14", place: "광덕고등학교", areaMode: "in", rows: [{ grade: 2, cls: 4, no: 2, name: "학생나", hours: 5, moved: "4반 12번" }] },
    { id: "b", content: "학급 스마트기기 관리 도우미", start: "2026-04-01", end: "2026-07-21", place: "광덕고등학교", inCurriculum: false, rows: [{ grade: 2, cls: 4, no: 2, name: "학생다", hours: 5 }] },
    { id: "c", content: "봉사활동 사전교육", start: "2026-03-06", end: "", place: "광덕고등학교", inCurriculum: true, rows: [{ grade: 2, cls: 4, no: 30, name: "학생마", hours: 1 }] },
  ];
  const neis = [
    { grade: 2, cls: 4, no: 2, name: "학생나", start: "2026-04-06", end: "2026-07-15", area: "", content: "교내 카페운영", place: "(학교)광덕고등학교", hours: 4 },
    { grade: 2, cls: 4, no: 2, name: "학생나", start: "2026-04-02", end: "2026-07-21", area: "", content: "학급 스마트기기 관리도우미", place: "(학교)광덕고등학교", hours: 5 },
  ];
  const out = compareWithNeis(buildLedger(forms), neis);
  const s2 = out.find(s => s.no === 2);
  const cafe = s2.lines.find(l => l.form?.content === "교내 카페 운영");
  assert.deepEqual(cafe.issues.sort(), ["area", "end", "hours", "id"]); // 띄어쓰기만 다른 활동명은 같게
  const smart = s2.lines.find(l => l.form?.content?.startsWith("학급"));
  assert.deepEqual(smart.issues.sort(), ["name", "start"]);
  assert.ok(s2.studentIssues.includes("name"));
  const s30 = out.find(s => s.no === 30);
  assert.equal(s30.notInNeis, true); assert.ok(s30.studentIssues.includes("id"));
  assert.equal(s30.lines[0].status, "missing");
});

test("대조: 활동명이 다르면 표시", async () => {
  const { compareWithNeis, buildLedger } = await import("../src/volunteerOcr.js");
  const forms = [{ id: "a", content: "교육과정 박람회 서포터즈", start: "2026-04-24", end: "2026-06-05", place: "광덕고등학교", inCurriculum: false, rows: [{ grade: 2, cls: 4, no: 1, name: "학생가", hours: 10 }] }];
  const neis = [{ grade: 2, cls: 4, no: 1, name: "학생가", start: "2026-04-24", end: "2026-06-05", area: "", content: "교육과정 박람회 도우미", place: "(학교)광덕고등학교", hours: 10 }];
  const [s] = compareWithNeis(buildLedger(forms), neis);
  assert.deepEqual(s.lines[0].issues, ["content"]);
});

test("이름을 한 글자 틀리고 11번을 1번으로 읽어도 명단 학생으로", async () => {
  const { matchPerson, fixByRoster } = await import("../src/volunteerOcr.js");
  const people = [{ grade: 2, cls: 3, no: 1, name: "가나다" }, { grade: 2, cls: 3, no: 11, name: "라마바" }, { grade: 2, cls: 5, no: 4, name: "라마사" }];
  const m = matchPerson({ grade: 2, cls: 3, no: 1, name: "라마빠" }, people);
  assert.equal(m.status, "fuzzy"); assert.equal(m.person.no, 11);
  const [f] = fixByRoster([{ rows: [{ grade: 2, cls: 3, no: 1, name: "라마빠", hours: 5 }] }], people);
  assert.deepEqual([f.rows[0].cls, f.rows[0].no, f.rows[0].name, f.rows[0].moved], [3, 11, "라마바", "3반 1번"]);
  // 자리 학생과 한 글자만 다르면 이름만 잘못 읽은 것
  assert.equal(matchPerson({ grade: 2, cls: 3, no: 1, name: "가나라" }, people).status, "renamed");
});

test("영역구분: 반 전체 사전·소양교육만 자율·자치활동", async () => {
  const { areaFor } = await import("../src/volunteerOcr.js");
  const rows = n => Array.from({ length: n }, (_, i) => ({ grade: 1, cls: 2, no: i + 1, hours: 1 }));
  assert.equal(areaFor({ content: "봉사활동 소양교육", rows: rows(3) }), "자율·자치활동");
  assert.equal(areaFor({ content: "학급 환경 정리", rows: rows(25) }, () => 26), "자율·자치활동");
  assert.equal(areaFor({ content: "교내 카페 운영", rows: rows(10) }, () => 26), "");
  assert.equal(areaFor({ content: "교내 카페 운영", rows: rows(10), areaMode: "in" }), "자율·자치활동");
  assert.equal(areaFor({ content: "봉사활동 사전교육", rows: rows(25), areaMode: "none" }), "");
});

test("숫자 모양 비교: 대표 모양은 자기 숫자로, 표 선 조각은 글자가 아님", async () => {
  const { classifyGlyph, cellGlyphs, GLYPH_W, GLYPH_H } = await import("../src/volunteerOcr.js");
  const { DIGIT_PROTOS } = await import("../src/volunteerDigits.js");
  assert.equal(DIGIT_PROTOS.length, 60);
  for (const p of DIGIT_PROTOS) { const n = GLYPH_W * GLYPH_H; const r = classifyGlyph({ v: p.c.slice(0, n), aspect: p.c[n] / 3 }, DIGIT_PROTOS); assert.equal(r.d, p.d); }
  // 칸 가장자리의 세로 선만 있는 칸 → 글자 없음
  const w = 40, h = 30, g = new Uint8Array(w * h).fill(255); for (let y = 0; y < h; y++) { g[y * w + 1] = 0; g[y * w + 2] = 0; }
  assert.equal(cellGlyphs(g, w, 0, 0, w, h).length, 0);
});

test("같은 활동이 확인서 두 장에 겹치면 한 줄, 확인함은 학번·이름 표시를 지움", async () => {
  const { buildLedger, compareWithNeis } = await import("../src/volunteerOcr.js");
  const base = { content: "학급 스마트기기 관리 도우미", start: "2026-04-01", end: "2026-07-21", place: "광덕고등학교" };
  const forms = [{ id: "a", ...base, rows: [{ grade: 2, cls: 4, no: 2, name: "학생나", hours: 5 }] }, { id: "b", ...base, content: "학급 스마트기기 관리도우미", rows: [{ grade: 2, cls: 4, no: 2, name: "학생나", hours: 5, warn: ["no"] }] }];
  const [s] = buildLedger(forms);
  assert.equal(s.items.length, 1); assert.equal(s.items[0].dups, 2); assert.equal(s.total, 5);
  const neis = [{ grade: 2, cls: 4, no: 2, name: "학생나", ...base, area: "", hours: 5 }];
  assert.deepEqual(compareWithNeis([s], neis)[0].lines.map(l => l.status), ["ok"]);
  const moved = buildLedger([{ id: "c", ...base, rows: [{ grade: 2, cls: 4, no: 2, name: "학생나", hours: 5, moved: "4반 1번" }] }]);
  assert.deepEqual(moved[0].items[0].flags, ["id"]);
  assert.deepEqual(compareWithNeis(moved, neis)[0].lines[0].issues, ["id"]);
  const checked = buildLedger([{ id: "c", ...base, rows: [{ grade: 2, cls: 4, no: 2, name: "학생나", hours: 5, moved: "4반 1번", checked: true }] }]);
  assert.deepEqual(checked[0].items[0].flags, []);
  assert.equal(compareWithNeis(checked, neis)[0].lines[0].status, "ok");
});

test("나이스 XLS data: 머리줄 이름으로 칸 찾기, 학년·반 칸 사용", async () => {
  const { parseNeisVolunteerRows } = await import("../src/volunteerOcr.js");
  const sheet = [["학년", "반", "번호", "성명", "시작일", "종료일", "영역구분", "봉사활동내용", "장소또는주관기관명", "시간", "시간누계"],
    [2, "04", 1, "학생가", "2026.03.06.(금)", "", "자율·자치활동", "봉사활동 사전교육", "(학교)광덕고등학교", 1, 1],
    [2, "04", 1, "학생가", "2026.04.24.(금)", "2026.06.05.(금)", "", "교육과정 박람회 서포터즈", "(학교)광덕고등학교", 10, 11]];
  const r = parseNeisVolunteerRows(sheet);
  assert.equal(r.length, 2); assert.deepEqual([r[1].grade, r[1].cls, r[1].no, r[1].end, r[1].hours], [2, 4, 1, "2026-06-05", 10]);
  const noClass = parseNeisVolunteerRows(sheet.map(row => row.slice(2)), { grade: 1, cls: 3 });
  assert.deepEqual([noClass[0].grade, noClass[0].cls], [1, 3]);
});

test("같은 활동 1·2학기: 날짜·시간으로 바른 짝, 나이스 없는 반은 대조 안 함", async () => {
  const { buildLedger, compareWithNeis } = await import("../src/volunteerOcr.js");
  const mk = (id, end, hours) => ({ id, content: "교내 카페 운영", start: "2026-04-06", end, place: "광덕고등학교", rows: [{ grade: 2, cls: 4, no: 2, name: "학생나", hours }] });
  const led = buildLedger([mk("b", "2026-11-03", 10), mk("a", "2026-07-14", 5), { id: "x", content: "교내 카페 운영", start: "2026-04-06", end: "2026-07-14", place: "광덕고등학교", rows: [{ grade: 2, cls: 5, no: 1, name: "학생다", hours: 5 }] }]);
  const neis = [{ grade: 2, cls: 4, no: 2, name: "학생나", start: "2026-04-06", end: "2026-07-14", area: "", content: "교내 카페 운영", hours: 5 }, { grade: 2, cls: 4, no: 2, name: "학생나", start: "2026-04-06", end: "2026-11-03", area: "", content: "교내 카페 운영", hours: 10 }];
  const out = compareWithNeis(led, neis);
  assert.deepEqual(out.find(s => s.cls === 4).lines.map(l => l.status), ["ok", "ok"]);
  const other = out.find(s => s.cls === 5); assert.equal(other.noNeis, true); assert.equal(other.problems, 0);
});

test("같은 활동 확인서 묶음(활동명 비슷·시작일 같음)", async () => {
  const { sameActivityForms } = await import("../src/volunteerOcr.js");
  const forms = [
    { id: "a", content: "디지털 미디어 환경에서 505 마케팅이 국제정치 여론 형성에 미치는 영향", start: "2026-04-27" },
    { id: "b", content: "디지털 미디어 환경에서 sns 마케팅이 국제정치 여론 형성에 미치는 영향", start: "2026-04-27" },
    { id: "c", content: "디지털 미디어 환경에서 sns 마케팅이 국제정치 여론 형성에 미치는 영향", start: "2026-09-01" },
    { id: "d", content: "교내 카페 운영", start: "2026-04-27" },
  ];
  assert.deepEqual(sameActivityForms(forms, forms[0]).map(f => f.id), ["a", "b"]);
});

test("'이하 여백' 줄은 학생이 아님", async () => {
  const { isFillerName, buildLedger } = await import("../src/volunteerOcr.js");
  ["백", "여백", "이하여백", "이 하 여 백", "벽", "빈칸"].forEach(n => assert.equal(isFillerName(n), true, n));
  ["", "백민서", "이하나", "김하여"].forEach(n => assert.equal(isFillerName(n), false, n));
  const led = buildLedger([{ id: "a", content: "x", start: "2026-03-06", rows: [{ grade: 1, cls: 1, no: 4, name: "백", hours: 1 }, { grade: 1, cls: 1, no: 3, name: "가나다", hours: 1 }] }]);
  assert.deepEqual(led.map(s => s.no), [3]);
});

test("명단에 없는 반으로 읽은 줄은 다른 반 학생으로 옮기지 않음", async () => {
  const { matchPerson } = await import("../src/volunteerOcr.js");
  const people = [{ grade: 2, cls: 4, no: 2, name: "가나다" }];
  assert.equal(matchPerson({ grade: 2, cls: 10, no: 4, name: "가나라" }, people).status, "unknown");
  assert.equal(matchPerson({ grade: 2, cls: 10, no: 4, name: "가나다" }, people).status, "unknown");
});

test("다시 읽기: 고치거나 확인한 줄은 그대로, 나머지는 새로 읽은 값으로", async () => {
  const { mergeReread } = await import("../src/volunteerOcr.js");
  const saved = { id: "a", content: "카페 운엉", start: "2026-04-06", rows: [
    { grade: 2, cls: 4, no: 1, name: "가", hours: 8 },
    { grade: 2, cls: 4, no: 2, name: "나", hours: 3, edited: true },
    { grade: 2, cls: 4, no: 3, name: "다", hours: 5, checked: true },
  ] };
  const rec = { content: "카페 운영", start: "2026-04-06", rows: [
    { grade: 2, cls: 4, no: 1, name: "가", hours: 6, crop: "x" }, { grade: 2, cls: 4, no: 2, name: "나", hours: 9 }, { grade: 2, cls: 4, no: 3, name: "다", hours: 1 }, { grade: 2, cls: 4, no: 4, name: "라", hours: 6 },
  ] };
  const { form, rowMap } = mergeReread(saved, rec);
  assert.equal(form.content, "카페 운영");
  assert.deepEqual(form.rows.map(r => r.hours), [6, 3, 5, 6]);
  assert.equal(form.rows[0].crop, undefined); assert.equal(rowMap[3], 3);
  const kept = mergeReread({ ...saved, edited: true }, rec).form; assert.equal(kept.content, "카페 운엉");
});

test("가로로 짧게 그은 칸(crossedCell): 고리 숫자 0은 아니고, 가운데를 가로지르면 그은 칸", async () => {
  const { crossedCell } = await import("../src/volunteerOcr.js");
  const w = 60, h = 40; const draw = strike => {
    const g = new Uint8Array(w * h).fill(255);
    for (let y = 6; y < 34; y++) for (let x = 22; x < 38; x++) { const dx = (x - 29.5) / 8, dy = (y - 19.5) / 14; const r = dx * dx + dy * dy; if (r <= 1 && r >= 0.55) g[y * w + x] = 0; }
    if (strike) for (let x = 20; x < 40; x++) { g[18 * w + x] = 0; g[19 * w + x] = 0; }
    return g;
  };
  assert.equal(crossedCell(draw(false), w, 0, 0, w, h), false);
  assert.equal(crossedCell(draw(true), w, 0, 0, w, h), true);
  // 이름 칸: 글자 사이가 비면 그은 줄이 아니에요
  const name = new Uint8Array(120 * 40).fill(255);
  for (const x0 of [10, 45, 80]) for (let y = 8; y < 32; y++) for (let x = x0; x < x0 + 28; x++) if (y === 18 || x === x0 || x === x0 + 27) name[y * 120 + x] = 0;
  assert.equal(crossedCell(name, 120, 0, 0, 120, 40, { wide: true }), false);
  for (let x = 6; x < 112; x++) name[20 * 120 + x] = 0;
  assert.equal(crossedCell(name, 120, 0, 0, 120, 40, { wide: true }), true);
});

test("이름을 두 번 읽은 것 중 하나가 그 자리 명단 이름과 같으면 맞음으로", async () => {
  const { matchPerson, fixByRoster } = await import("../src/volunteerOcr.js");
  const people = [{ grade: 2, cls: 5, no: 16, name: "학생가나" }, { grade: 2, cls: 5, no: 17, name: "학생다라" }];
  const row = { grade: 2, cls: 5, no: 16, name: "학생가마", nameAlts: ["학생가나"], hours: 3 };
  assert.equal(matchPerson(row, people).status, "ok");
  const [form] = fixByRoster([{ rows: [row] }], people);
  assert.equal(form.rows[0].name, "학생가나");
  assert.equal(form.rows[0].readName, undefined);
});

test("기울어진 숫자: 세운 모양으로도 비교해 더 가까운 쪽(글자 덩어리에 upright)", async () => {
  const { cellGlyphs } = await import("../src/volunteerOcr.js");
  const w = 40, h = 40, g = new Uint8Array(w * h).fill(255);
  for (let y = 6; y < 34; y++) { const x = Math.round(26 - (y - 6) * 0.35); g[y * w + x] = 0; g[y * w + x + 1] = 0; g[y * w + x + 2] = 0; }
  const [gl] = cellGlyphs(g, w, 0, 0, w, h);
  assert.ok(gl.slope < -0.25 && gl.upright, "기울기를 재고 세운 모양을 만들어요");
  assert.ok(gl.upright.aspect < gl.aspect / 2, "세우면 좁아져요");
});

// 명단이 길어 다음 쪽으로 이어진 확인서: 머리칸 없이 명단 줄만 있는 쪽
test("이어지는 명단 쪽은 명단 줄만 찾아요", () => {
  const w = 1654, h = 2339, g = new Uint8ClampedArray(w * h).fill(255);
  const widths = [93, 98, 97, 96, 165, 110, 95, 94, 95, 94, 174, 110]; const xs = [176]; widths.forEach(v => xs.push(xs[xs.length - 1] + v));
  const ys = [183, 231, 279, 328, 377];
  ys.forEach(y => { for (let x = xs[0]; x <= xs[12]; x++) for (let t = 0; t < 2; t++) g[(y + t) * w + x] = 40; });
  xs.forEach(x => { for (let y = ys[0]; y <= ys[4]; y++) for (let t = 0; t < 2; t++) g[y * w + x + t] = 40; });
  // 표 아래 확인 문구 테두리
  for (let x = 160; x < 1500; x++) { g[837 * w + x] = 40; g[838 * w + x] = 40; }
  assert.equal(locateForm(g, w, h), null);
  const L = locateContinuation(g, w, h);
  assert.ok(L && L.continuation);
  assert.equal(L.rows.length, 4);
  assert.equal(L.V.length, 13);
});

test("머리칸 글 끝에 붙은 세로선(ㅣ)은 떼요", () => {
  assert.equal(cleanText("단체 헌혈 ㅣ"), "단체 헌혈");
  assert.equal(cleanText("단체 헌혈ㅣ"), "단체 헌혈");
  assert.equal(cleanText("ㅣ 광덕고등학교 |"), "광덕고등학교");
  assert.equal(cleanText("2학년 1반"), "2학년 1반");
  assert.equal(cleanText("진로 설계를 위한 . 방문자 상담"), "진로 설계를 위한 방문자 상담");
  assert.equal(cleanText("광덕고등학교 ” “ ."), "광덕고등학교");
  assert.equal(cleanText("2026년 3월 16일 ~ 2027년 1월 5일"), "2026년 3월 16일 ~ 2027년 1월 5일");
});

test("'참여자 명단' 제목 줄이 낮아도 머리칸 7줄은 밀리지 않아요(활동 내용 = 마지막 칸)", () => {
  const w = 1654, h = 2339, g = new Uint8ClampedArray(w * h).fill(255);
  const widths = [93, 98, 97, 96, 165, 110, 95, 94, 95, 94, 174, 110]; const xs = [171]; widths.forEach(v => xs.push(xs[xs.length - 1] + v));
  const hline = y => { for (let x = xs[0]; x <= xs[12]; x++) for (let t = 0; t < 2; t++) g[(y + t) * w + x] = 40; };
  const vline = (x, y0, y1) => { for (let y = y0; y <= y1; y++) for (let t = 0; t < 2; t++) g[y * w + x + t] = 40; };
  // 제목(87) · 머리칸 7줄(67) · 낮은 '참여자 명단' 제목 줄(40) · 명단 머리줄(79) · 명단 15줄(50) · 아래 문구 칸
  const ys = [192, 279]; for (let k = 0; k < 7; k++) ys.push(ys[ys.length - 1] + 67);
  const titleTop = ys[ys.length - 1]; const head = titleTop + 40; ys.push(head);
  const rowsTop = head + 79; ys.push(rowsTop); for (let k = 0; k < 15; k++) ys.push(ys[ys.length - 1] + 50);
  const listBottom = ys[ys.length - 1]; ys.push(2125);
  ys.forEach(hline);
  vline(xs[0], ys[0], 2125); vline(xs[12], ys[0], 2125); vline(440, 279, titleTop);
  xs.slice(1, 12).forEach(x => vline(x, head, listBottom));
  const L = locateForm(g, w, h);
  assert.ok(L);
  assert.equal(L.fields.length, 7);
  assert.deepEqual(L.fields[6].map(v => Math.round(v / 10)), [Math.round((titleTop - 67) / 10), Math.round(titleTop / 10)]);
  assert.equal(L.rows.length, 15);
});

test("칸 너비가 다른 확인서 양식(학년·번호 칸이 좁음)도 명단 칸 13줄을 찾아요", () => {
  const w = 1654, h = 2339, g = new Uint8ClampedArray(w * h).fill(255);
  // 실제 다른 양식의 너비: 왼쪽·오른쪽 학년/반/번호가 좁고 이름·인정시간이 넓어요
  const xs = [184, 278, 352, 442, 516, 673, 846, 941, 1036, 1131, 1225, 1397, 1508];
  const hline = y => { for (let x = xs[0]; x <= xs[12]; x++) for (let t = 0; t < 2; t++) g[(y + t) * w + x] = 40; };
  const vline = (x, y0, y1) => { for (let y = y0; y <= y1; y++) for (let t = 0; t < 2; t++) g[y * w + x + t] = 40; };
  const ys = [192, 279]; for (let k = 0; k < 7; k++) ys.push(ys[ys.length - 1] + 67);
  const titleTop = ys[ys.length - 1]; const head = titleTop + 60; ys.push(head);
  const rowsTop = head + 79; ys.push(rowsTop); for (let k = 0; k < 15; k++) ys.push(ys[ys.length - 1] + 50);
  const listBottom = ys[ys.length - 1]; ys.push(2125);
  ys.forEach(hline);
  vline(xs[0], ys[0], 2125); vline(xs[12], ys[0], 2125); vline(440, 279, titleTop);
  xs.slice(1, 12).forEach(x => vline(x, head, listBottom));
  const L = locateForm(g, w, h);
  assert.ok(L, "양식을 찾아요");
  assert.equal(L.V.length, 13);
  assert.equal(L.rows.length, 15);
});

test("같은 확인서를 다시 읽어도 오류 메모·확인 완료·확인한 줄은 그대로예요", () => {
  const saved = { id: "f1", content: "교내 봉사", start: "2026-03-02", end: "2026-07-10", place: "학교",
    issue: { tags: ["날짜"], text: "종료일 확인", at: 1, by: "교사A", done: false }, reviewed: { at: 2, by: "교사A" },
    rows: [{ grade: 2, cls: 1, no: 3, name: "학생가", hours: 4, checked: true, checkedAt: 3 }, { grade: 2, cls: 1, no: 4, name: "학생나", hours: 2 }] };
  const rec = { content: "교내 봉사활동", start: "2026-03-02", end: "2026-07-10", rows: [{ grade: 2, cls: 1, no: 3, name: "학생기", hours: 9 }, { grade: 2, cls: 1, no: 4, name: "학생나", hours: 3 }] };
  const { form } = mergeReread(saved, rec);
  assert.deepEqual(form.issue, saved.issue);
  assert.deepEqual(form.reviewed, saved.reviewed);
  assert.equal(form.rows[0].name, "학생가"); assert.equal(form.rows[0].hours, 4); // 확인한 줄은 그대로
  assert.equal(form.rows[1].hours, 3); // 손대지 않은 줄은 새로 읽은 값
});

test("수정본 확인서 찾기: 조치 전 메모 + 같은 활동 + 학생 겹침", async () => {
  const { findCorrections } = await import("../src/volunteerOcr.js");
  const row = (no, extra = {}) => ({ grade: 2, cls: 1, no, name: `학생${no}`, hours: 5, ...extra });
  const open = f => !!(f.issue && f.issue.text && !f.issue.done);
  const saved = [
    { id: "a", content: "칠판 정리 도우미", issue: { text: "종료일 오류" }, rows: [row(1), row(2), row(3)] },
    { id: "b", content: "칠판 정리 도우미", issue: { text: "x", done: true }, rows: [row(1), row(2)] },
    { id: "c", content: "교내 카페 운영", issue: { text: "시간 오류" }, rows: [row(1), row(2)] },
  ];
  const fresh = [
    { id: "n1", content: "칠판 정리 도우미 활동", rows: [row(1), row(2), row(4)] },
    { id: "n2", content: "교내 카페 운영", rows: [row(7), row(8), row(9)] },
    { id: "n3", content: "급식 도우미", rows: [row(1), row(2)] },
  ];
  const m = findCorrections(saved, fresh, open);
  assert.deepEqual([...m].map(([k, v]) => [k, v.id]), [["n1", "a"]]);
});

test("파일 수정본 짝짓기: 활동·학생으로 먼저, 다음 쪽 번호", async () => {
  const { planFileFix } = await import("../src/volunteerOcr.js");
  const row = no => ({ grade: 2, cls: 1, no, name: `학생${no}`, hours: 2 });
  const olds = [
    { id: "o1", page: 1, content: "교내 카페 운영", rows: [row(1), row(2)] },
    { id: "o2", page: 2, content: "급식 도우미", rows: [row(3), row(4)] },
    { id: "o3", page: 3, content: "도서관 정리", rows: [row(5)] },
  ];
  const news = [
    { id: "n1", page: 2, content: "교내 카페 운영", rows: [row(1), row(2)] },
    { id: "n2", page: 1, content: "급식도우미 활동", rows: [row(3), row(9)] },
    { id: "n3", page: 3, content: "전혀 다른 활동", rows: [row(7)] },
    { id: "n4", page: 4, content: "새 활동", rows: [row(8)] },
  ];
  const { pairs, addOnly, dropOld } = planFileFix(olds, news);
  assert.deepEqual([...pairs].map(([k, v]) => [k, v.id]), [["n1", "o1"], ["n2", "o2"]]);
  // 쪽 번호만 같고 활동도 학생도 다르면 다른 확인서예요
  assert.deepEqual(addOnly.map(f => f.id), ["n3", "n4"]);
  assert.deepEqual(dropOld.map(f => f.id), ["o3"]);
});

test("수정본을 다 읽지 못했으면 기존 확인서를 지우지 않게 까닭을 알림", async () => {
  const { unreadReason } = await import("../src/volunteerOcr.js");
  assert.equal(unreadReason({ done: true, stopped: false, failed: [] }), "");
  assert.equal(unreadReason({ done: true, failed: [{ page: 4 }, { page: 3 }, { page: 4 }] }), "수정본 3, 4쪽을 읽지 못해");
  assert.equal(unreadReason({ done: true, failed: [{ file: "a.pdf" }] }), "수정본에 읽지 못한 쪽이 있어");
  assert.equal(unreadReason({ done: true, stopped: true, failed: [] }), "읽기가 중간에 멈춰");
  assert.equal(unreadReason({ done: false }), "읽기가 중간에 멈춰");
  assert.equal(unreadReason(null), "읽기가 중간에 멈춰");
});

test("쪽 번호 짝: 활동명이 비슷하거나 같은 학생이 있을 때, 또는 못 읽어 비교할 수 없을 때", async () => {
  const { planFileFix } = await import("../src/volunteerOcr.js");
  const row = no => ({ grade: 2, cls: 1, no, name: `학생${no}`, hours: 2 });
  const old = { id: "o", page: 1, content: "도서관 정리", rows: [row(1), row(2), row(3), row(4)] };
  const pairOf = nf => planFileFix([old], [{ id: "n", page: 1, ...nf }]).pairs.get("n")?.id;
  assert.equal(pairOf({ content: "급식 도우미", rows: [row(1), row(8), row(9), row(10)] }), "o"); // 활동명을 고친 수정본
  assert.equal(pairOf({ content: "도서관 정리", rows: [row(8)] }), "o"); // 학생을 고친 수정본
  assert.equal(pairOf({ content: "", rows: [] }), "o");
  assert.equal(pairOf({ content: "급식 도우미", rows: [row(8)] }), undefined);
});

test("읽는 동안 다른 선생님이 고치고 확인한 것은 다시 읽기에도 그대로", async () => {
  const { applyFormChanges, applyReread } = await import("../src/volunteerOcr.js");
  const row = (no, more = {}) => ({ grade: 2, cls: 1, no, name: `학생${no}`, hours: 2, ...more });
  const rec = { content: "도서관 정리", start: "2026-09-01", end: "", place: "", file: "a.pdf", page: 1, pdfKey: "k", preview: "사진", rows: [row(1, { crop: "c1" }), row(2, { crop: "c2" })] };
  // 읽기 시작할 때는 hours 2였지만 저장할 때 보니 다른 선생님이 4로 고치고 메모를 남긴 상태
  const latest = [{ id: "f", content: "도서관 정리", start: "2026-09-01", issue: { text: "메모" }, rows: [row(1, { hours: 4, edited: true }), row(2)] }, { id: "g", rows: [] }];
  let imgs;
  const next = applyFormChanges(latest, new Map([["f", { build: cur => { const r = applyReread(cur, rec); imgs = r.imgs; return r.form; } }]]));
  assert.deepEqual(next[0].rows.map(r => r.hours), [4, 2]);
  assert.equal(next[0].issue.text, "메모");
  assert.equal(next[0].pdfKey, "k");
  assert.ok(next[0].rows.every(r => !("crop" in r)));
  assert.deepEqual(imgs, { preview: "사진", rows: { 0: "c1", 1: "c2" } });
  assert.equal(next[1], latest[1]);
});

test("바꾸려던 확인서를 그사이 다른 선생님이 지웠으면 수정본을 새로 넣음", async () => {
  const { applyFormChanges } = await import("../src/volunteerOcr.js");
  const changes = new Map([["gone", { build: f => f, lost: { id: "gone", content: "수정본" } }], ["none", { build: f => f }]]);
  assert.deepEqual(applyFormChanges([{ id: "a" }], changes).map(f => f.id), ["a", "gone"]);
});

test("나이스 같은 반의 복제 파일만 제외하고 한 원본 안의 정상 반복과 다른 반은 유지한다", async () => {
  const { planNeisUpload } = await import("../src/volunteerOcr.js");
  const rows = (cls, n) => Array.from({ length: n }, (_, i) => ({ grade: 2, cls, no: i + 1, hours: 2, content: "테스트" }));
  const first = rows(1, 14), second = rows(2, 8);
  const duplicate = planNeisUpload([
    { file: "원본", rows: [...first, ...second] },
    { file: "다른 이름", rows: [...first].reverse() },
  ]);
  assert.equal(duplicate.duplicates, 1);
  assert.equal(duplicate.rows.length, 22);
  assert.equal(duplicate.fileOf["2-1"], "원본");
  const partial = planNeisUpload([{ file: "A", rows: first }, { file: "B", rows: first.slice(1) }]);
  assert.deepEqual(partial.conflicts, ["2학년 1반"]);
  const disjoint = planNeisUpload([{ file: "C", rows: [first[0], first[0]] }, { file: "D", rows: first.slice(1) }]);
  assert.deepEqual(disjoint.split, ["2학년 1반"]);
  assert.equal(disjoint.rows.length, 15);
});

test("활동명이나 장소의 학반이 학생의 실제 학반을 바꾸지 않는다", () => {
  const header = ["번호", "성명", "시작일", "종료일", "영역구분", "봉사활동 내용", "장소", "시간"];
  const rows = parseNeisVolunteerRows([
    ["2026학년도 2학년 01반"], header,
    [1, "가상가", "2026.04.01", "", "", "1학년 4반 환경 정리", "학교", 1],
    ["", "", "2026.04.02", "", "", "도서 정리", "3학년 5반", 1],
    [2, "가상나", "2026.04.02", "", "", "도서 정리", "학교", 1],
    ["2026학년도 2학년 02반"], header,
    [1, "가상다", "2026.04.03", "", "", "환경 정리", "학교", 1],
  ]);
  assert.deepEqual(rows.map(r => [r.grade, r.cls, r.no]), [[2,1,1], [2,1,1], [2,1,2], [2,2,1]]);
});

test("학반을 명시한 표에서 값이 누락되면 화면에서 선택한 학급으로 다른 학생을 옮기지 않는다",()=>{
  const header=["학년","반","번호","성명","시작일","봉사활동내용","시간"];
  const rows=parseNeisVolunteerRows([header,
    ["2학년","03반",1,"가상가","2026.05.12","정리",1],
    ["","","","","2026.05.13","안내",2],
    ["","",2,"가상나","2026.05.13","안내",1],
    [2,"오류",3,"가상다","2026.05.13","안내",1],
  ],{grade:1,cls:4});
  assert.deepEqual(rows.map(r=>[r.grade,r.cls,r.no]),[[2,3,1],[2,3,1]]);
});

test("봉사 기간 표시에서 종료일이 비었거나 시작일과 같으면 한 날짜만 쓴다", () => {
  for (const end of [null, undefined, "", "  ", "-", " – ", "—", "0000-00-00", "N/A", "없음", "미입력", "2026-08-21", "2026.08.21."]) {
    assert.equal(volunteerPeriod("2026-08-21", end), "2026.08.21.");
    assert.equal(volunteerPeriod("2026-08-21", end, { multiline: true }), "2026.08.21.");
    assert.equal(shortPeriod("2026-08-21", end), "8.21");
    assert.deepEqual(ledgerDates("2026-08-21", end), ["2026.08.21."]);
  }
  assert.equal(volunteerPeriod("", ""), "");
  assert.equal(volunteerPeriod("", "2026-08-21"), "종료 2026.08.21.");
});

test("학생별 봉사 기간은 연도가 바뀌어도 두 날짜의 연도를 모두 표시한다", () => {
  assert.deepEqual(ledgerDates("2026-03-03", "2027-01-06"), ["2026.03.03.", "2027.01.06."]);
  assert.deepEqual(ledgerDates("2026.3.3.", "2026-03-03"), ["2026.03.03."]);
  assert.deepEqual(ledgerDates("", "2027-01-06"), ["–", "2027.01.06."]);
  assert.deepEqual(ledgerDates("", ""), ["–"]);
});

test("나이스와 날짜가 다르면 두 날짜 칸을 유지해 다른 값의 위치를 맞춘다", () => {
  assert.deepEqual(ledgerDates("2026-08-21", "", { split: true }), ["2026.08.21.", "–"]);
  assert.deepEqual(ledgerDates("2026-08-21", "2026-08-21", { split: true }), ["2026.08.21.", "2026.08.21."]);
});

test("봉사 기간 표시에서 실제 기간과 연도가 바뀌는 활동은 끝 날짜까지 보인다", () => {
  assert.equal(volunteerPeriod("2026-08-13", "2026-12-31"), "2026.08.13. ~ 2026.12.31.");
  assert.equal(volunteerPeriod("2026-08-13", "2026-12-31", { multiline: true }), "2026.08.13.\n~ 2026.12.31.");
  assert.equal(shortPeriod("2026-08-13", "2026-12-31"), "8.13 ~ 12.31");
  assert.equal(shortPeriod("2026-12-28", "2027-01-05"), "26.12.28 ~ 27.1.5");
});

test("학번이 두 자리 문자로 저장된 확인서도 숫자형 나이스 학번과 한 번만 대조한다",()=>{
  const ledger=buildLedger([{id:"one",content:"가상 봉사",start:"2026-03-01",rows:[{grade:"01",cls:"04",no:"03",name:"가상학생",hours:1}]}]);
  const neis=[{grade:1,cls:4,no:3,name:"가상학생",start:"2026-03-01",content:"가상 봉사",hours:1}];
  const result=compareWithNeis(ledger,neis);
  assert.equal(result.length,1);
  assert.equal(result[0].lines[0].status,"ok");
  assert.equal(result[0].formTotal,1);
});
