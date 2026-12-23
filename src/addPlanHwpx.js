import { isContentLink } from "./addPlanBatch.js";

// 추가학습 운영 계획(학교 양식 HWPX) 채우기.
// public/forms/addplan-template.hwpx(학교에서 쓰는 양식)를 그대로 두고, 표 칸의 글만 바꿔 같은 모양의 한글 파일을 만듭니다.
// 표 순서: 0 제목 · 1 담당교사 · 2 운영 개요(학점별 4줄) · 3 운영 방법별 시수 · 4 추가학습 내용(시수별 12줄)

export const ADD_METHODS = [["emo", "정서적 지원 프로그램(학년 공통)"], ["task", "보충과제 부여"], ["online", "온라인 콘텐츠 수강"]];
export const methodLabel = key => (ADD_METHODS.find(([k]) => k === key) || [, ""])[1];
// 학점별 기준(양식 첫 번째 표): 추가학습 시수 · 예방지도 인정 · 정서적 지원 인정 · 이수 기준
export const CREDIT_TABLE = { 4: [12, 7, 7, 8], 3: [9, 5, 5, 6], 2: [6, 3, 3, 4], 1: [3, 1, 1, 2] };
// 정서적 지원 프로그램(하루 1~4교시)은 4·3학점 4시간, 2학점 3시간, 1학점 1시간까지 인정
export const EMO_CAP = { 4: 4, 3: 4, 2: 3, 1: 1 };
export const DEFAULT_EMO_TOPIC = "기업가정신프로그램";
// 정서적 지원(SLAT 등)은 8시수까지: 4시수씩 두 프로그램(1~4시수 · 5~8시수)으로 이름을 따로 적을 수 있어요
export const EMO_MAX = 8, EMO_BLOCK = 4;
// 양식에는 차시별 날짜 칸이 없다. 운영시기는 '운영시기' 칸에 적은 문구만 쓴다.
export function programPeriod(plan, block = 0) {
  return String((block === 0 ? plan?.emoWhen : plan?.emoWhen2) ?? "");
}
export function emoWhenText(plan) {
  const a = programPeriod(plan).trim();
  const b = Number(plan?.split?.emo) > EMO_BLOCK ? programPeriod(plan, 1).trim() : "";
  return [...new Set([a, b].filter(Boolean))].join(" / ");
}

// 학교 양식(한글 파일)에 달린 작성 안내 메모 6개(화면 '양식 메모'에 그대로 보여 줘요)
export const MEMO_GUIDE = [
  ["담당교사", "작성은 과목 대표 교사 1인이 작성해주시되, 담당교사 성명을 다 써주세요.(그 반에 대상 학생이 있든, 없든)"],
  ["운영 개요", "해당 학점 내용에 작성하고, 나머지는 삭제"],
  ["운영 방법별 시수", "총 시수가 ‘학점수×3’이 나오도록 시간 계획 수립 (실제 이수 결과에 따른 출석부 기재는 달라도 됨. 예방지도 실시 여부에 따라 또 달라질 수도 있기에...)"],
  ["정서적 지원 프로그램", "1~4교시 운영함. 4, 3학점 과목은 4시간 인정 가능, 2학점 과목은 3시간 까지만.. 1학점 과목은 1시간까지만 인정됨을 주의(첫번째 표 내용 참조)"],
  ["운영 방법", "온라인 콘텐츠 수강(ebsi 최성보 프로그램을 활용해야 함. 만약 이에 없는 과목이라면 20분 이상의 콘텐츠 선정 후 링크 및 상세한 학습 내용 명시->학관위 심의 후 활용 가능), 보충과제 부여, 정서적 지원 프로그램 중에서 작성"],
  ["학습 내용", "단원명 혹은 학습 주제 작성"],
];

// 과목 하나의 기본 계획(학점대로 자동 배정)
// 시수 구성: 정서적 지원은 늘 학점 상한(4·3학점 4, 2학점 3, 1학점 1)으로 고정, 나머지를 보충과제 · 온라인으로 어떻게 채울지
export const SPLIT_MODES = [["mix", "보충과제 + 온라인"], ["task", "보충과제만"], ["online", "온라인만"]];
export function splitFor(credit, mode = "mix", emoHours = null) {
  const total = hoursOf(credit), emo = Math.min(emoHours != null ? Math.min(EMO_MAX, Math.max(0, Number(emoHours) || 0)) : (EMO_CAP[Number(credit)] ?? 4), total), rest = total - emo;
  if (mode === "task" || mode === "taskEmo") return { emo, task: rest, online: 0 };
  if (mode === "online") return { emo, task: 0, online: rest };
  const task = Math.ceil(rest / 2);
  return { emo, task, online: rest - task };
}
export function freshPlan(subject, credit = 4, teachers = "", mode = "mix") {
  const c = Number(credit) || 4; const split = splitFor(c, mode);
  return { subject, credit: c, teachers, mode, split, rows: buildRows(split), when: "학기 말(SLAT 포함), 방학 중" };
}

// 차시 표가 12줄이라 한 과목은 12시수까지 담는다.
export const MAX_HOURS = 12;
export const sumHours = split => ADD_METHODS.reduce((n, [key]) => n + (Number(split?.[key]) || 0), 0);
// 시수 하나를 바꾼다. 학점 × 3은 최소 시수라 넘겨도 된다. 정서를 바꾸면 나머지를 최소 시수에 맞추되, 이미 넘긴 계획은 다른 칸을 그대로 둔다.
export function changeSplit(credit, mode, split, key, value) {
  const total = hoursOf(credit), others = sumHours({ ...split, [key]: 0 });
  const v = Math.max(0, Math.min(key === "emo" ? EMO_MAX : MAX_HOURS, value)), kept = { ...split, [key]: Math.min(v, Math.max(0, MAX_HOURS - others)) };
  if (key !== "emo" || (sumHours(split) > total && sumHours(kept) >= total)) return kept;
  return v >= total ? { emo: v, task: 0, online: 0 } : splitFor(credit, mode, v);
}

export function hoursOf(credit) { return (CREDIT_TABLE[Number(credit)] || CREDIT_TABLE[4])[0]; }

// 시수 나누기 기본값: 정서 = 상한, 남은 시수를 보충과제 · 온라인으로 반씩(보충과제 쪽이 하나 더)
export function defaultSplit(credit) {
  const total = hoursOf(credit), emo = Math.min(EMO_CAP[Number(credit)] ?? 4, total);
  const rest = total - emo, task = Math.ceil(rest / 2);
  return { emo, task, online: rest - task };
}

// 시수별 줄 만들기: 정서 → 보충과제 → 온라인 순. 이미 적은 내용은 같은 방법·순서대로 이어 받아요.
export function buildRows(split, prev = []) {
  const out = [];
  const take = (method, n) => { const old = prev.filter(r => r.method === method); for (let i = 0; i < n; i += 1) out.push({ method, topic: old[i]?.topic ?? (method === "emo" ? (i < EMO_BLOCK ? DEFAULT_EMO_TOPIC : (old[EMO_BLOCK]?.topic ?? "")) : ""), link: old[i]?.link ?? "" }); };
  take("emo", Math.max(0, Number(split.emo) || 0)); take("task", Math.max(0, Number(split.task) || 0)); take("online", Math.max(0, Number(split.online) || 0));
  // 담당 교사는 운영 순서에 귀속한다. 구성 변경 시에도 같은 차시에 남긴다.
  return out.map((r, i) => (prev[i]?.teacher ? { ...r, teacher: prev[i].teacher } : r));
}

// 현재 입력 중 변경 후 계획서에서 보이지 않을 차시를 미리 안내한다.
export function hiddenPlanSlots(plan, split) {
  const remaining = Object.fromEntries(ADD_METHODS.map(([key]) => [key, Number(split[key] || 0)]));
  const total = Object.values(remaining).reduce((n, v) => n + v, 0);
  return (plan.rows || []).flatMap(({ method, topic, link, teacher }, i) => {
    const hidesContent = --remaining[method] < 0 && (topic || link);
    const hidesSchedule = i >= total && teacher;
    return hidesContent || hidesSchedule ? [i + 1] : [];
  });
}

// 화면에서 빠진 입력만 초안에 남긴다. 내용·링크는 같은 방법 내 순서, 담당은 차시 번호를 따른다.
// 별도로 저장하므로 자동 저장 후 다시 열어도 복원되고, 출력에는 현재 차시만 포함된다.
export function reconfigurePlan(plan, split) {
  const inactive = { ...plan.inactive };
  const ordinal = () => {
    const counts = new Map();
    return method => {
      const n = (counts.get(method) || 0) + 1;
      counts.set(method, n);
      return method + n;
    };
  };
  const previous = ordinal();
  (plan.rows || []).forEach(({ method, topic, link, teacher }, i) => {
    const key = previous(method);
    if (topic || link) inactive[key] = { topic: topic ?? "", link: link ?? "" };
    else delete inactive[key];
    if (teacher) inactive["slot" + i] = { teacher };
    else delete inactive["slot" + i];
  });
  const current = ordinal();
  const rows = buildRows(split, plan.rows).map((row, i) => {
    const key = current(row.method), slot = "slot" + i;
    const restored = { ...row, ...inactive[key], ...(inactive[slot]?.teacher ? { teacher: inactive[slot].teacher } : {}) };
    delete inactive[key];
    delete inactive[slot];
    return restored;
  });
  return { split, rows, inactive };
}

// 초안은 보관하되 양식의 학점·요약과 본문이 일치할 때만 내보낸다.
export function planHoursError(plan) {
  const credit = Number(plan.credit ?? 4);
  if (!CREDIT_TABLE[credit]) return "학점은 1~4 중에서 선택해 주세요";
  const total = hoursOf(credit), split = plan.split || defaultSplit(credit);
  const counts = ADD_METHODS.map(([key]) => Number(split[key] ?? 0));
  if (counts.some(n => !Number.isInteger(n) || n < 0)) return "운영 방법별 시수를 0 이상의 정수로 입력해 주세요";
  const sum = counts.reduce((a, b) => a + b, 0);
  if (sum < total) return `시수 합계가 ${sum}시수예요. ${credit}학점은 ${total}시수(학점 × 3) 이상이어야 해요`;
  if (sum > MAX_HOURS) return `시수 합계가 ${sum}시수예요. 양식에는 ${MAX_HOURS}시수까지 담을 수 있어요`;
  if (counts[0] > EMO_MAX) return `정서적 지원 프로그램은 ${EMO_MAX}시수까지 적을 수 있어요`;
  if (plan.rows && (plan.rows.length !== sum || ADD_METHODS.some(([key], i) =>
    plan.rows.filter(r => r.method === key).length !== counts[i]))) {
    return "운영 방법별 시수와 실제 차시가 다릅니다. 시수를 다시 나눠 주세요";
  }
  return "";
}

// 계획 점검: 맞지 않는 것만 짧게
const emoCount = plan => (plan.rows || []).filter(r => r.method === "emo").length;
export function checkPlan(plan) {
  const issues = [];
  if (!String(plan.subject || "").trim()) issues.push("과목명을 적어 주세요");
  if (!String(plan.teachers || "").trim()) issues.push("담당교사 성명을 모두 적어 주세요");
  const hoursError = planHoursError(plan);
  if (hoursError) issues.push(hoursError);
  { const emoRows = (plan.rows || []).filter(r => r.method === "emo"); if (emoRows.length > EMO_BLOCK && !String(emoRows[EMO_BLOCK]?.topic || "").trim()) issues.push("정서적 지원 두 번째 프로그램(5~8시수) 이름을 적어 주세요"); }
  if (emoCount(plan) > 0 && !emoWhenText(plan)) issues.push("정서적 지원 프로그램 운영시기를 적어 주세요");
  const rows = plan.rows || [];
  const noTopic = rows.map((r, i) => (r.method !== "emo" && !String(r.topic || "").trim() ? i + 1 : 0)).filter(Boolean);
  const noLink = rows.map((r, i) => (r.method === "online" && !isContentLink(r.link) ? i + 1 : 0)).filter(Boolean);
  if (noTopic.length) issues.push(`학습 내용(단원명 또는 학습 주제)이 빈 시수: ${noTopic.join(", ")}`);
  if (noLink.length) issues.push(`온라인 콘텐츠 링크가 없거나 올바르지 않은 시수: ${noLink.join(", ")} (EBSi 최성보 콘텐츠, 없으면 20분 이상 콘텐츠 · 학관위 심의)`);
  return issues;
}

// 양식 header.xml의 문단 모양: 20 = 오른쪽 정렬, 25 = 가운데 정렬
const PARA_RIGHT = 20;

// ── XML 다루기 ──
const esc = s => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const tablesOf = xml => { const out = []; const re = /<hp:tbl\b/g; let m; while ((m = re.exec(xml))) { const end = xml.indexOf("</hp:tbl>", m.index) + "</hp:tbl>".length; out.push([m.index, end]); } return out; };
const rowsOf = tbl => { const out = []; const re = /<hp:tr\b[\s\S]*?<\/hp:tr>/g; let m; while ((m = re.exec(tbl))) out.push([m.index, m.index + m[0].length]); return out; };
const cellsOf = row => { const out = []; const re = /<hp:tc\b[\s\S]*?<\/hp:tc>/g; let m; while ((m = re.exec(row))) out.push([m.index, m.index + m[0].length]); return out; };
const splice = (s, [a, b], text) => s.slice(0, a) + text + s.slice(b);

// 칸의 글을 바꿔요(첫 문단 모양 · 첫 글자 모양 유지, 줄마다 문단 하나). 줄 배치 캐시(linesegarray)는 지워 한글이 다시 계산하게.
export function setCellText(cell, text, paraPr = null, charPr = null) {
  const lines = String(text ?? "").split("\n");
  const sub = cell.match(/<hp:subList\b[^>]*>([\s\S]*)<\/hp:subList>/);
  if (!sub) return cell;
  let firstP = sub[1].match(/<hp:p\b[^>]*>/)?.[0] || '<hp:p id="2147483648" paraPrIDRef="0" styleIDRef="0" pageBreak="0" columnBreak="0" merged="0">';
  if (paraPr != null) firstP = firstP.replace(/paraPrIDRef="\d+"/, `paraPrIDRef="${paraPr}"`);
  const charId = charPr != null ? String(charPr) : (sub[1].match(/<hp:run charPrIDRef="(\d+)"/)?.[1] || "0");
  const paras = lines.map(line => `${firstP}<hp:run charPrIDRef="${charId}">${line ? `<hp:t>${esc(line)}</hp:t>` : ""}</hp:run></hp:p>`).join("");
  return cell.replace(sub[1], () => paras);
}
// 글 하나만 바꾸기(메모가 있는 칸처럼 구조를 건드리면 안 될 때)
const replaceT = (s, from, to) => s.replace(`<hp:t>${from}</hp:t>`, () => `<hp:t>${esc(to)}</hp:t>`);

// 양식의 빨강·파랑 예시 글씨를 모두 검정으로(받은 파일은 그대로 제출하는 문서라서)
export const blackText = headerXml => headerXml.replace(/textColor="#(?!000000")[0-9A-Fa-f]{6}"/g, 'textColor="#000000"');

// 메모(작성 안내)는 내보낸 파일에서 빼요. 메모가 붙은 글은 그대로 남아요.
export function stripMemos(xml) {
  return xml.replace(/<hp:ctrl><hp:fieldBegin[^>]*type="MEMO"[\s\S]*?<\/hp:fieldBegin><\/hp:ctrl>/g, "").replace(/<hp:ctrl><hp:fieldEnd[^>]*\/><\/hp:ctrl>/g, "");
}

export function fillSection(xml, plan) {
  const issue = planHoursError(plan);
  if (issue) throw new Error(`${plan.subject || "계획서"} · ${issue}`);
  const credit = Number(plan.credit) || 4;
  const split = plan.split || defaultSplit(credit);
  const rows = plan.rows || buildRows(split);
  let out = stripMemos(xml);
  // 쪽 나누기: '라. 추가학습 내용'(시수별 표)은 새 쪽에서 시작해 표가 두 쪽에 걸쳐 잘리지 않게
  out = out.replace(/(<hp:p\b[^>]*?)pageBreak="0"([^>]*>(?:(?!<\/hp:p>)[\s\S])*?<hp:t>\s*라\. 추가학습 내용)/, '$1pageBreak="1"$2');
  // 아래 ※ 정서적 지원 프로그램 안내: 실제로 넣은 프로그램 이름(두 개면 함께)
  { const emoNames = [...new Set((rows || []).filter(r => r.method === "emo").map(r => String(r.topic || "").trim()).filter(Boolean))];
    if (emoNames.length) out = out.replace(/(<hp:t>※ 정서적 지원 프로그램\([^)]*\): )[^<]*(<\/hp:t>)/, (m, a, b) => `${a}${esc(emoNames.join(", "))}${b}`); }
  // 제목: 학년도 · 학기 · 과목명
  out = out.replace("<hp:t>(과목명)</hp:t>", `<hp:t>${esc(plan.subject || "(과목명)")}</hp:t>`);
  if (plan.year && plan.sem) out = out.replace(/<hp:t>\d{4}학년도 \d학기 <\/hp:t>/, `<hp:t>${plan.year}학년도 ${plan.sem}학기 </hp:t>`);
  let T = tablesOf(out);
  // 1) 담당교사: 둘째 칸
  { const [a, b] = T[1]; let tbl = out.slice(a, b); const r = rowsOf(tbl)[0]; let row = tbl.slice(...r); let c = cellsOf(row);
    // '◦담당교사: 이름'을 한 칸 · 한 글자 모양(같은 run)으로: 이름이 따로 튀지 않게. 둘째 칸은 비우고 아주 좁게, 표 전체는 쪽 오른쪽 끝에
    const names = String(plan.teachers || "");
    const labW = Number((row.slice(...c[0]).match(/<hp:cellSz width="(\d+)"/) || [])[1]) || 7206;
    // 12pt 굵은 글씨 기준 넉넉히: 한글 · 기호 1250, 영문 · 숫자 · 빈칸 · 문장부호 700 (칸 안쪽 여백 1020 포함)
    const textW = t => [...t].reduce((w, ch) => w + (/[\x00-\x7f]/.test(ch) ? 700 : 1250), 0);
    const fullW = textW(` ◦담당교사: ${names}`) + 1020 + 900;
    const nameW = Math.max(0, Math.min(fullW, 47000) - labW); // 쪽 글 너비(약 48000)를 넘지 않게, 넘치면 SQUEEZE가 한 줄로 맞춤
    let lab = row.slice(...c[0]);
    lab = lab.replace(/(<hp:t>담당교사:<\/hp:t>)(<hp:t>[^<]*<\/hp:t>)?/, `$1<hp:t> ${esc(names)}</hp:t>`)
      .replace(/<hp:linesegarray>[\s\S]*?<\/hp:linesegarray>/g, "")
      .replace(/(<hp:p\b[^>]*?)paraPrIDRef="\d+"/, `$1paraPrIDRef="${PARA_RIGHT}"`)
      .replace(/(<hp:cellSz width=")\d+"/, `$1${labW + nameW}"`)
      .replace(/(<hp:subList\b[^>]*?)lineWrap="\w+"/, '$1lineWrap="SQUEEZE"');
    row = splice(row, c[0], lab); c = cellsOf(row);
    row = splice(row, c[1], setCellText(row.slice(...c[1]), "").replace(/(<hp:cellSz width=")\d+"/, '$1300"').replace(/(<hp:cellMargin left=")\d+(" right=")\d+"/, '$10$20"'));
    tbl = splice(tbl, r, row).replace(/(<hp:sz width=")\d+(" widthRelTo)/, `$1${labW + nameW + 300}$2`);
    out = splice(out, [a, b], tbl);
    const pStart = out.lastIndexOf("<hp:p ", a); if (pStart >= 0) { const tagEnd = out.indexOf(">", pStart); out = out.slice(0, pStart) + out.slice(pStart, tagEnd).replace(/paraPrIDRef="\d+"/, `paraPrIDRef="${PARA_RIGHT}"`) + out.slice(tagEnd); } }
  T = tablesOf(out);
  // 2) 운영 개요: 학점 줄(4·3·2·1)에 과목명 · 학년
  // 양식 메모: "해당 학점 내용에 작성하고, 나머지는 삭제" → 그 학점 줄만 남겨요
  { const [a, b] = T[2]; let tbl = out.slice(a, b); const rs = rowsOf(tbl); const ri = { 4: 1, 3: 2, 2: 3, 1: 4 }[credit] || 1; let row = tbl.slice(...rs[ri]); let c = cellsOf(row);
    row = splice(row, c[1], setCellText(row.slice(...c[1]), String(plan.grade || ""))); c = cellsOf(row); row = splice(row, c[0], setCellText(row.slice(...c[0]), plan.subject || ""));
    row = row.replace(/rowAddr="\d+"/g, 'rowAddr="1"');
    const rowH = Number((rs[1] && tbl.slice(...rs[1]).match(/<hp:cellSz width="\d+" height="(\d+)"/) || [])[1]) || 1382;
    for (let i = rs.length - 1; i >= 1; i -= 1) tbl = splice(tbl, rs[i], i === ri ? row : "");
    tbl = tbl.replace(/rowCnt="\d+"/, 'rowCnt="2"').replace(/(<hp:sz width="\d+" widthRelTo="\w+" height=")(\d+)"/, (m, p, h) => `${p}${Math.max(1000, Number(h) - (rs.length - 2) * rowH)}"`);
    out = splice(out, [a, b], tbl); }
  T = tablesOf(out);
  // 3) 운영 방법별 시수 · 운영시기
  { const [a, b] = T[3]; let tbl = out.slice(a, b); const rs = rowsOf(tbl); let row = tbl.slice(...rs[1]); let c = cellsOf(row);
    row = splice(row, c[3], replaceT(row.slice(...c[3]), "( 4 )", `( ${Number(split.emo) || 0} )`)); c = cellsOf(row);
    row = splice(row, c[2], setCellText(row.slice(...c[2]), String(Number(split.task) || 0))); c = cellsOf(row);
    row = splice(row, c[1], setCellText(row.slice(...c[1]), String(Number(split.online) || 0)));
    tbl = splice(tbl, rs[1], row);
    tbl = replaceT(tbl, "학기 말(SLAT 포함), 방학 중", plan.when ?? "");
    tbl = replaceT(tbl, "12월 31일(목) 1-4교시", emoWhenText(plan));
    out = splice(out, [a, b], tbl); }
  T = tablesOf(out);
  // 4) 추가학습 내용: 시수만큼 줄을 채우고 남는 줄은 지워요(표 줄 수 · 높이도 맞춤)
  { const [a, b] = T[3 + 1]; let tbl = out.slice(a, b); let rs = rowsOf(tbl); const keep = rows.length;
    if (keep > rs.length - 1) throw new Error(`${plan.subject || "계획서"} · 이 양식에는 ${rs.length - 1}차시까지만 담을 수 있어요`);
    for (let i = rs.length - 1; i > keep; i -= 1) tbl = splice(tbl, rs[i], "");
    const removed = (rs.length - 1) - keep;
    tbl = tbl.replace(/rowCnt="\d+"/, `rowCnt="${keep + 1}"`).replace(/(<hp:sz width="\d+" widthRelTo="\w+" height=")(\d+)"/, (m, p, h) => `${p}${Math.max(1000, Number(h) - removed * 1382)}"`);
    rs = rowsOf(tbl);
    // 표 안 글씨체 맞추기: 양식 예시 칸마다 글자 모양(기울임·색 등)이 달라서, 머리줄·시수 칸과 같은 첫 줄 '시수' 칸 글자 모양 하나로 모두 채워요
    const baseChar = (() => { const r1 = tbl.slice(...rs[1]); const c1 = cellsOf(r1)[0]; return c1 ? (r1.slice(...c1).match(/<hp:run charPrIDRef="(\d+)"/) || [])[1] : null; })();
    for (let i = 1; i <= keep; i += 1) { const item = rows[i - 1]; let row = tbl.slice(...rs[i]); let c = cellsOf(row);
      // 학교 양식의 열 구조는 유지하고 차시별 담당 교사를 적었을 때만 학습 내용에 함께 적는다.
      const topic = [item.topic, item.teacher && `(${item.teacher})`].filter(Boolean).join(" ");
      const content = item.method === "online" ? [item.link, topic].filter(Boolean).join("\n") : topic;
      row = splice(row, c[2], setCellText(row.slice(...c[2]), content, null, baseChar)); c = cellsOf(row);
      row = splice(row, c[1], setCellText(row.slice(...c[1]), methodLabel(item.method), null, baseChar)); c = cellsOf(row);
      row = splice(row, c[0], setCellText(row.slice(...c[0]), String(i), null, baseChar));
      tbl = splice(tbl, rs[i], row); rs = rowsOf(tbl); }
    out = splice(out, [a, b], tbl); }
  return out;
}

// ── ZIP 읽기 · 쓰기(한글 파일은 ZIP) ──
async function inflateRaw(bytes) {
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}
export async function unzip(buf) {
  const data = new Uint8Array(buf), view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  let eocd = -1; for (let o = data.length - 22; o >= Math.max(0, data.length - 65557); o -= 1) if (view.getUint32(o, true) === 0x06054b50) { eocd = o; break; }
  if (eocd < 0) throw new Error("한글 양식 파일을 읽지 못했어요");
  const n = view.getUint16(eocd + 10, true); let p = view.getUint32(eocd + 16, true); const out = [];
  for (let i = 0; i < n; i += 1) {
    const method = view.getUint16(p + 10, true), size = view.getUint32(p + 20, true), nameLen = view.getUint16(p + 28, true), extra = view.getUint16(p + 30, true), comment = view.getUint16(p + 32, true), local = view.getUint32(p + 42, true);
    const name = new TextDecoder().decode(data.subarray(p + 46, p + 46 + nameLen));
    const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
    const raw = data.subarray(start, start + size);
    out.push({ name, bytes: method === 0 ? raw.slice() : await inflateRaw(raw) });
    p += 46 + nameLen + extra + comment;
  }
  return out;
}
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n += 1) { let c = n; for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = bytes => { let c = 0xffffffff; for (let i = 0; i < bytes.length; i += 1) c = CRC[(c ^ bytes[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
// 압축 없이(stored) 묶어요. mimetype은 맨 앞(한글 파일 규칙).
export function zipStored(files) {
  const enc = new TextEncoder(); const parts = []; const central = []; let offset = 0;
  const sorted = [...files].sort((a, b) => (a.name === "mimetype" ? -1 : b.name === "mimetype" ? 1 : 0));
  for (const f of sorted) {
    const name = enc.encode(f.name), crc = crc32(f.bytes), size = f.bytes.length;
    const h = new DataView(new ArrayBuffer(30)); h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(8, 0, true); h.setUint32(14, crc, true); h.setUint32(18, size, true); h.setUint32(22, size, true); h.setUint16(26, name.length, true);
    parts.push(new Uint8Array(h.buffer), name, f.bytes);
    const c = new DataView(new ArrayBuffer(46)); c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true); c.setUint32(16, crc, true); c.setUint32(20, size, true); c.setUint32(24, size, true); c.setUint16(28, name.length, true); c.setUint32(42, offset, true);
    central.push(new Uint8Array(c.buffer), name);
    offset += 30 + name.length + size;
  }
  const cSize = central.reduce((t, b) => t + b.length, 0);
  const e = new DataView(new ArrayBuffer(22)); e.setUint32(0, 0x06054b50, true); e.setUint16(8, sorted.length, true); e.setUint16(10, sorted.length, true); e.setUint32(12, cSize, true); e.setUint32(16, offset, true);
  const all = [...parts, ...central, new Uint8Array(e.buffer)]; const total = all.reduce((t, b) => t + b.length, 0);
  const out = new Uint8Array(total); let o = 0; all.forEach(b => { out.set(b, o); o += b.length; }); return out;
}

// 여러 과목을 한 파일로(과목마다 구역 하나 = 새 쪽에서 시작). 표 id는 구역마다 겹치지 않게 바꿔요.
export async function buildAddPlanHwpxMany(templateBuf, plans) {
  const files = await unzip(templateBuf);
  const dec = new TextDecoder(), enc = new TextEncoder();
  const sec = dec.decode(files.find(f => f.name === "Contents/section0.xml").bytes);
  const secs = plans.map((plan, k) => fillSection(sec, plan).replace(/<hp:tbl id="(\d+)"/g, (m, id) => `<hp:tbl id="${(Number(id) + k * 97) % 2147483000}"`));
  const out = files.filter(f => f.name !== "Contents/section0.xml").map(f => {
    if (f.name === "Contents/content.hpf") { let c = dec.decode(f.bytes); const items = secs.map((_, k) => `<opf:item id="section${k}" href="Contents/section${k}.xml" media-type="application/xml"/>`).join(""); const refs = secs.map((_, k) => `<opf:itemref idref="section${k}" linear="yes"/>`).join("");
      c = c.replace(/<opf:item id="section0"[^>]*\/>/, items).replace(/<opf:itemref idref="section0"[^>]*\/>/, refs); return { name: f.name, bytes: enc.encode(c) }; }
    if (f.name === "Contents/header.xml") return { name: f.name, bytes: enc.encode(blackText(dec.decode(f.bytes)).replace(/secCnt="\d+"/, `secCnt="${secs.length}"`)) };
    if (f.name === "Preview/PrvText.txt") return { name: f.name, bytes: enc.encode(plans.map(p => `${p.subject || ""} 추가학습 운영 계획`).join("\n")) };
    return f;
  });
  secs.forEach((x, k) => out.push({ name: `Contents/section${k}.xml`, bytes: enc.encode(x) }));
  return zipStored(out);
}

export async function buildAddPlanHwpx(templateBuf, plan) {
  const files = await unzip(templateBuf);
  const dec = new TextDecoder(), enc = new TextEncoder();
  return zipStored(files.map(f => {
    if (f.name === "Contents/section0.xml") return { name: f.name, bytes: enc.encode(fillSection(dec.decode(f.bytes), plan)) };
    if (f.name === "Contents/header.xml") return { name: f.name, bytes: enc.encode(blackText(dec.decode(f.bytes))) };
    if (f.name === "Preview/PrvText.txt") return { name: f.name, bytes: enc.encode(`${plan.year || ""}학년도 ${plan.sem || ""}학기 ${plan.subject || ""} 추가학습 운영 계획`) };
    return f;
  }));
}

// 다른 한글 양식(추가학습 출석부·총괄표)에서도 같은 표 다루기를 써요
export { tablesOf, rowsOf, cellsOf, splice, esc as escXml };
