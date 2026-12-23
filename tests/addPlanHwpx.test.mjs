import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { defaultSplit, buildRows, hiddenPlanSlots, changeSplit, planHoursError, reconfigurePlan, splitFor, checkPlan, hoursOf, buildAddPlanHwpx, buildAddPlanHwpxMany, freshPlan, unzip, emoWhenText } from "../src/addPlanHwpx.js";

const template = fs.readFileSync(new URL("../public/forms/addplan-template.hwpx", import.meta.url));
const texts = xml => [...xml.matchAll(/<hp:t>(.*?)<\/hp:t>/gs)].map(m => m[1]);

test("시수 나누기: 학점 × 3, 정서 상한", () => {
  assert.deepEqual(defaultSplit(4), { emo: 4, task: 4, online: 4 });
  assert.deepEqual(defaultSplit(3), { emo: 4, task: 3, online: 2 });
  assert.deepEqual(defaultSplit(2), { emo: 3, task: 2, online: 1 });
  assert.deepEqual(defaultSplit(1), { emo: 1, task: 1, online: 1 });
  [1, 2, 3, 4].forEach(c => { const s = defaultSplit(c); assert.equal(s.emo + s.task + s.online, hoursOf(c)); });
});

test("줄 만들기: 정서 → 보충과제 → 온라인, 적은 내용 이어 받기", () => {
  const rows = buildRows({ emo: 1, task: 2, online: 1 }, [{ method: "task", topic: "1단원" }, { method: "online", topic: "1강", link: "https://a" }]);
  assert.deepEqual(rows.map(r => r.method), ["emo", "task", "task", "online"]);
  assert.equal(rows[1].topic, "1단원"); assert.equal(rows[3].link, "https://a");
});

test("점검: 합계 · 정서 상한 · 온라인 링크", () => {
  const plan = { subject: "경제", teachers: "가", credit: 4, split: { emo: 9, task: 2, online: 1 }, rows: buildRows({ emo: 9, task: 2, online: 1 }) };
  const issues = checkPlan(plan);
  assert.ok(issues.some(t => t.includes("정서적 지원")));
  assert.ok(issues.some(t => t.includes("링크")));
  assert.ok(!issues.some(t => t.includes("합계")));
});

test("한글 양식 채우기: 제목 · 담당교사 · 학점 줄 · 시수 · 내용 줄 수 · 메모 제거", async () => {
  const split = defaultSplit(3);
  const rows = buildRows(split).map(r => (r.method === "task" ? { ...r, topic: "보충 <과제>" } : r.method === "online" ? { ...r, topic: "EBSi 1강", link: "https://www.ebsi.co.kr/" } : r));
  const out = await buildAddPlanHwpx(template, { year: 2026, sem: 2, subject: "경제", grade: 2, credit: 3, teachers: "교사가, 교사나", split, rows });
  const files = await unzip(out);
  assert.equal(files[0].name, "mimetype");
  const xml = new TextDecoder().decode(files.find(f => f.name === "Contents/section0.xml").bytes);
  const t = texts(xml);
  assert.ok(t.includes("경제") && t.some(x => x.trim() === "교사가, 교사나"));
  // 담당교사: 줄바꿈 없이(SQUEEZE) 넉넉한 칸 너비
  { const t0 = xml.indexOf("담당교사:"); const tb = xml.slice(xml.lastIndexOf("<hp:tbl", t0), xml.indexOf("</hp:tbl>", t0)); assert.match(tb, /lineWrap="SQUEEZE"/); assert.ok(Number(tb.match(/<hp:cellSz width="(\d+)"/)[1]) >= 14000); }
  // 담당교사: 이름은 '◦담당교사:'와 같은 run(같은 글자 모양) 안에
  assert.match(xml, /<hp:run charPrIDRef="(\d+)">(?:<hp:t>[^<]*<\/hp:t>)*<hp:t>담당교사:<\/hp:t><hp:t> 교사가, 교사나<\/hp:t><\/hp:run>/);
  assert.ok(t.includes("( 4 )") && t.includes("보충 &lt;과제&gt;"));
  assert.equal(xml.includes('type="MEMO"'), false);
  const last = xml.slice(xml.lastIndexOf("<hp:tbl"));
  assert.match(last, /rowCnt="10"/);
  assert.equal((last.match(/<hp:tr\b/g) || []).length, 10);
});

test("운영 개요: 그 학점 줄만 남기기(양식 메모)", async () => {
  const out = await buildAddPlanHwpx(template, { year: 2026, sem: 2, subject: "경제", grade: 2, credit: 2, teachers: "가" });
  const xml = new TextDecoder().decode((await unzip(out)).find(f => f.name === "Contents/section0.xml").bytes);
  const tbls = [...xml.matchAll(/<hp:tbl\b[\s\S]*?<\/hp:tbl>/g)].map(m => m[0]);
  assert.match(tbls[2], /rowCnt="2"/);
  assert.equal((tbls[2].match(/<hp:tr\b/g) || []).length, 2);
  assert.ok(!/rowAddr="[2-4]"/.test(tbls[2]));
});

test("합본: 과목마다 구역 하나 · 목록 · 구역 수", async () => {
  const plans = ["경제", "미적분Ⅰ", "영어Ⅱ"].map((s, i) => ({ ...freshPlan(s, 4 - i, "가"), year: 2026, sem: 2, grade: 2 }));
  const files = await unzip(await buildAddPlanHwpxMany(template, plans));
  const names = files.map(f => f.name);
  assert.ok(["Contents/section0.xml", "Contents/section1.xml", "Contents/section2.xml"].every(n => names.includes(n)));
  const dec = new TextDecoder();
  const hpf = dec.decode(files.find(f => f.name === "Contents/content.hpf").bytes);
  assert.equal((hpf.match(/idref="section\d"/g) || []).length, 3);
  assert.match(dec.decode(files.find(f => f.name === "Contents/header.xml").bytes), /secCnt="3"/);
  assert.ok(dec.decode(files.find(f => f.name === "Contents/section1.xml").bytes).includes("<hp:t>미적분Ⅰ</hp:t>"));
});

test("글씨 검정 · '라.' 새 쪽", async () => {
  const files = await unzip(await buildAddPlanHwpx(template, { ...freshPlan("경제", 4, "가"), year: 2026, sem: 2, grade: 2 }));
  const dec = new TextDecoder();
  const head = dec.decode(files.find(f => f.name === "Contents/header.xml").bytes);
  assert.ok(!/textColor="#(?!000000")[0-9A-Fa-f]{6}"/.test(head));
  const xml = dec.decode(files.find(f => f.name === "Contents/section0.xml").bytes);
  const i = xml.indexOf("라. 추가학습 내용");
  assert.match(xml.slice(xml.lastIndexOf("<hp:p ", i), i), /pageBreak="1"/);
});

test("시수 구성: 정서 고정 + 보충과제만 · 온라인만 · 둘 다", async () => {
  const { splitFor, hoursOf } = await import("../src/addPlanHwpx.js");
  assert.deepEqual(splitFor(3, "task"), { emo: 4, task: 5, online: 0 });
  assert.deepEqual(splitFor(2, "online"), { emo: 3, task: 0, online: 3 });
  const b = splitFor(4, "mix"); assert.equal(b.emo, 4); assert.equal(b.emo + b.task + b.online, hoursOf(4));
});

test("단원으로 보충과제 주제 채우기: 빈 칸만 · 단원 차례 · 로마 숫자 과목명", async () => {
  const { builtInUnits, fillTaskTopics } = await import("../src/curriculum2022.js");
  assert.deepEqual(builtInUnits("미적분Ⅰ"), ["함수의 극한과 연속", "미분", "적분"]);
  assert.ok(builtInUnits("일본어 회화").length > 0 && builtInUnits("영어Ⅱ").length > 0 && builtInUnits("세포와 물질대사").length === 3);
  assert.deepEqual(builtInUnits("없는 과목"), []);
  const rows = [{ method: "emo", topic: "x" }, { method: "task", topic: "" }, { method: "task", topic: "이미 적음" }, { method: "task", topic: "" }, { method: "task", topic: "" }];
  const out = fillTaskTopics(rows, ["A", "B", "C"]);
  assert.equal(out[0].topic, "x");
  assert.equal(out[1].topic, "A 핵심 개념 정리");
  assert.equal(out[2].topic, "이미 적음");
  assert.equal(out[4].topic, "A 기본 문제 풀이");
  assert.equal(fillTaskTopics(rows, ["A"], { overwrite: true })[2].topic, "A 기본 문제 풀이");
});

test("단원 목록: 입학년도로 2015/2022 개정 고르기 · 1학년 공통과목", async () => {
  const { builtInUnits } = await import("../src/curriculum2022.js");
  assert.equal(builtInUnits("경제", { year: 2026, grade: 3 }).at(-1), "경제생활과 금융");
  assert.equal(builtInUnits("경제", { year: 2026, grade: 2 }).length, 4);
  assert.ok(builtInUnits("수학Ⅱ", { year: 2026, grade: 3 }).includes("미분"));
  assert.ok(builtInUnits("공통영어1", { year: 2026, grade: 1 }).length > 0);
});

test("정서적 지원 8시수: 두 프로그램 이름 · 점검 · 한글 안내 문구", async () => {
  const { splitFor } = await import("../src/addPlanHwpx.js");
  assert.deepEqual(splitFor(4, "task", 8), { emo: 8, task: 4, online: 0 });
  const rows = buildRows({ emo: 8, task: 4, online: 0 });
  assert.equal(rows.filter(r => r.method === "emo").length, 8);
  assert.equal(rows[0].topic, "기업가정신프로그램"); assert.equal(rows[4].topic, "");
  const plan = { subject: "경제", teachers: "가", credit: 4, emoWhen: "12월 31일", split: { emo: 8, task: 4, online: 0 }, rows };
  assert.ok(checkPlan(plan).some(t => t.includes("두 번째 프로그램")));
  const named = rows.map((r, i) => (r.method === "emo" && i >= 4 ? { ...r, topic: "또래상담" } : r.method === "task" ? { ...r, topic: "x" } : r));
  assert.ok(!checkPlan({ ...plan, rows: named }).some(t => t.includes("정서")));
  const out = await buildAddPlanHwpx(template, { ...plan, rows: named, year: 2026, sem: 2, grade: 2 });
  const files = await unzip(out);
  const xml = new TextDecoder().decode(files.find(f => f.name === "Contents/section0.xml").bytes);
  assert.ok(xml.includes("): 기업가정신프로그램, 또래상담</hp:t>"));
});

test("정서 운영시기: 8시수면 두 시기를 함께 적어요", () => {
  assert.equal(emoWhenText({ emoWhen: "1월 5일", emoWhen2: "1월 6일", split: { emo: 8 } }), "1월 5일 / 1월 6일");
  assert.equal(emoWhenText({ emoWhen: "1월 5일", emoWhen2: "1월 6일", split: { emo: 4 } }), "1월 5일");
  assert.equal(emoWhenText({ emoWhen: "1월 5일", emoWhen2: "", split: { emo: 8 } }), "1월 5일");
});

test("방법을 바꾸면 숨길 차시를 알리고 저장·재진입 후에도 내용과 링크를 같은 순서로 되살린다", async () => {
  const before = freshPlan("수학", 4, "담당");
  before.rows = before.rows.map((r, i) => ({
    ...r, teacher: `담당${i+1}`,
    ...(r.method === "online" && { topic: `강의${i+1}`, link: `https://example.org/lesson/${i+1}` }),
  }));
  const tasks = splitFor(4, "task");
  assert.deepEqual(hiddenPlanSlots(before, tasks), [9,10,11,12]);
  const saved = JSON.parse(JSON.stringify({ ...before, ...reconfigurePlan(before, tasks) }));
  assert.equal(saved.rows[11].link, "");
  assert.equal(saved.rows[11].teacher, "담당12");
  const files = await unzip(await buildAddPlanHwpx(template, saved));
  const xml = new TextDecoder().decode(files.find(f => f.name === "Contents/section0.xml").bytes);
  assert.doesNotMatch(xml, /example\.org|강의12/);
  const restored = reconfigurePlan(saved, before.split);
  assert.deepEqual(restored.rows, before.rows);
  assert.deepEqual(restored.inactive, {});
  restored.rows[11].link = "";
  const back = reconfigurePlan(reconfigurePlan(restored, tasks), before.split);
  assert.equal(back.rows[11].link, "");
});

test("학점·시수를 줄였다가 늘려도 마지막 담당은 차시에, 과제는 방법 안의 순서에 남는다", () => {
  const p = freshPlan("수학", 4, "담당");
  p.rows[4].topic = "첫 과제";
  p.rows[11].teacher = "담당";
  const small = reconfigurePlan(p, splitFor(1, "task"));
  assert.equal(small.rows[1].topic, "첫 과제");
  assert.equal(small.rows.length, 3);
  const restored = reconfigurePlan(JSON.parse(JSON.stringify(small)), p.split);
  assert.deepEqual(restored.rows, p.rows);
  assert.deepEqual(restored.inactive, {});
});

test("한글 개별·합본은 학점별 시수 및 본문 불일치를 거부하고 초안에는 마지막 차시를 남긴다", async () => {
  const valid = freshPlan("수학", 4);
  const excess = { ...valid, subject:"과학", ...reconfigurePlan(valid, { ...valid.split, online:5 }) };
  excess.rows[12].topic = "추가 강의";
  await assert.rejects(buildAddPlanHwpx(template, excess), /과학.*13시수.*12시수/);
  await assert.rejects(buildAddPlanHwpxMany(template, [valid, excess]), /과학.*13시수/);
  assert.equal(excess.rows[12].topic, "추가 강의");
  await assert.rejects(buildAddPlanHwpx(template, { ...valid, rows:valid.rows.slice(0,11) }), /실제 차시/);
  await assert.rejects(buildAddPlanHwpx(template, { ...valid, split:{ emo:4, task:3, online:5 } }), /실제 차시/);
});

test("지운 운영시기는 빈칸으로 내보내며 양식 예시를 되살리지 않는다", async () => {
  const plan = { ...freshPlan("수학", 4), when:"", emoWhen:"" };
  const files = await unzip(await buildAddPlanHwpxMany(template, [plan, { ...plan, subject:"과학", when:"여름 & 겨울" }]));
  const section = i => new TextDecoder().decode(files.find(f=>f.name===`Contents/section${i}.xml`).bytes);
  assert.doesNotMatch(section(0), /학기 말\(SLAT 포함\), 방학 중|12월 31일\(목\) 1-4교시/);
  assert.match(section(1), /여름 &amp; 겨울/);
});

test("양식에 없는 차시별 날짜는 예전에 저장된 값이 있어도 파일에 쓰지 않는다", async () => {
  const plan = freshPlan("기하", 4);
  plan.rows.forEach(r => { r.date = "2026-12-24"; });
  plan.rows[4].teacher = "담당";
  assert.equal(emoWhenText(plan), "");
  assert.ok(checkPlan(plan).some(t => t.includes("운영시기")));
  const files = await unzip(await buildAddPlanHwpx(template, plan));
  const xml = new TextDecoder().decode(files.find(f => f.name === "Contents/section0.xml").bytes);
  assert.doesNotMatch(xml, /2026-12-24|12월 24일|12월 31일/);
  assert.match(xml, /\(담당\)/);
  assert.ok(reconfigurePlan(plan, splitFor(4, "task")).rows.every(r => !("date" in r)));
  const filled = { ...plan, emoWhen: "12월 31일(목) 1-4교시" };
  assert.equal(emoWhenText(filled), "12월 31일(목) 1-4교시");
  assert.ok(!checkPlan(filled).some(t => t.includes("운영시기")));
});

test("학점 × 3은 최소 시수다: 넘겨도 되고, 모자라거나 양식의 12시수를 넘으면 막는다", async () => {
  const of = (credit, split) => ({ subject: "가상 과목", credit, split, rows: buildRows(split) });
  assert.equal(planHoursError(of(1, { emo: 3, task: 1, online: 0 })), "");
  assert.match(planHoursError(of(1, { emo: 1, task: 1, online: 0 })), /3시수\(학점 × 3\) 이상/);
  assert.equal(planHoursError(of(3, { emo: 4, task: 8, online: 0 })), "");
  assert.match(planHoursError(of(4, { emo: 4, task: 9, online: 0 })), /12시수까지/);
  assert.match(planHoursError({ ...of(1, { emo: 3, task: 1, online: 0 }), rows: buildRows({ emo: 3 }) }), /실제 차시가 다릅니다/);
  const tpl = template;
  const xml = new TextDecoder().decode((await unzip(await buildAddPlanHwpx(tpl.buffer.slice(tpl.byteOffset, tpl.byteOffset + tpl.length), of(1, { emo: 3, task: 1, online: 0 })))).find(f => f.name === "Contents/section0.xml").bytes);
  assert.ok(xml.includes('rowCnt="5"'));
});

test("시수 바꾸기: 정서는 최소 시수에 맞춰 나머지를 나누고, 넘긴 계획은 다른 칸을 지키며 12시수에서 멈춘다", () => {
  const exact = { emo: 1, task: 1, online: 1 };
  assert.deepEqual(changeSplit(1, "mix", exact, "emo", 2), { emo: 2, task: 1, online: 0 });
  assert.deepEqual(changeSplit(1, "mix", { emo: 3, task: 0, online: 0 }, "emo", 4), { emo: 4, task: 0, online: 0 });
  assert.deepEqual(changeSplit(1, "mix", { emo: 3, task: 1, online: 0 }, "emo", 4), { emo: 4, task: 1, online: 0 });
  assert.deepEqual(changeSplit(1, "mix", exact, "task", 2), { emo: 1, task: 2, online: 1 });
  assert.deepEqual(changeSplit(4, "mix", { emo: 4, task: 4, online: 4 }, "emo", 5), { emo: 5, task: 4, online: 3 });
  assert.deepEqual(changeSplit(4, "mix", { emo: 4, task: 4, online: 4 }, "task", 5), { emo: 4, task: 4, online: 4 });
  assert.deepEqual(changeSplit(3, "mix", { emo: 4, task: 4, online: 4 }, "emo", 9), { emo: 4, task: 4, online: 4 });
});
