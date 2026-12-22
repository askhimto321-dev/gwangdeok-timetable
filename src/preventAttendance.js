// 최성보 '출결·추가학습': 나이스 과목별 이수 현황·개인별 출결 현황을 기준일에 올리고, 그 뒤 출결은 홈페이지에서 입력해
// 과목마다 출석 2/3 기준까지 얼마나 남았는지(여유·미도달 확정·부족 시수)를 계산하고, 추가학습(예방지도) 출석부를 만듭니다.
// 순수 함수만 둡니다(node 테스트).

// 예방지도 운영 방법(학교 출석부 양식): 보충과제 · 정서적 지원(상담·학습코칭·두드림학교) · 학습멘토링 · 기초학력 연계 (+ 온라인 콘텐츠)
export const EMO_METHODS = ["상담 프로그램", "학습코칭 프로그램", "두드림학교"];
export const PREVENT_METHODS = ["보충과제", ...EMO_METHODS, "학습멘토링", "기초학력 연계", "온라인 콘텐츠"];
// 방법 → 묶음(총괄표 칸): 예전 '정서지원'과 세 정서 프로그램은 '정서지원'으로 모아요
export const methodGroup = m => (m === "정서지원" || EMO_METHODS.includes(m) ? "정서지원" : m);
export const ABSENT_KINDS = ["질병", "미인정", "기타"]; // 출석인정은 출석으로 봐요
const pad2 = n => String(n).padStart(2, "0");
export const isoOf = d => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
export const dateOf = iso => new Date(`${iso}T00:00:00`);
const txt = v => String(v ?? "").trim();
const num = v => { const m = String(v ?? "").match(/-?\d+(\.\d+)?/); return m ? Number(m[0]) : null; };

// 과목 이름 맞추기(시간표 줄임말 ↔ 나이스 이름): 띄어쓰기·로마 숫자를 맞추고, 앞부분이 같거나 글자 순서가 들어 있으면 같다고 봐요.
// 로마 숫자: Ⅰ/Ⅱ/Ⅲ 와 한글 뒤에 붙은 라틴 I/II/III(미적분 I, 영어II)를 같은 과목으로 봐요
export const normSubject = s => txt(s).replace(/\s+/g, "").replace(/Ⅰ|Ⅰ/g, "1").replace(/Ⅱ/g, "2").replace(/Ⅲ/g, "3").replace(/(?<=[가-힣])III(?![A-Za-z])/g, "3").replace(/(?<=[가-힣])II(?![A-Za-z])/g, "2").replace(/(?<=[가-힣])I(?![A-Za-z])/g, "1").replace(/[·.()]/g, "");
export function sameSubject(a, b) {
  const x = normSubject(a), y = normSubject(b);
  if (!x || !y) return false;
  if (x === y) return true;
  const [short, long] = x.length <= y.length ? [x, y] : [y, x];
  if (short.length >= 2 && long.startsWith(short)) return true;
  // 줄임말: 짧은 쪽 글자가 긴 쪽에 순서대로 들어 있고 첫 글자가 같음(예: 미적1 ↔ 미적분1, 독작 ↔ 독서와작문)
  if (short.length < 2 || short[0] !== long[0]) return false;
  let i = 0; for (const ch of long) if (ch === short[i]) i += 1;
  return i === short.length;
}

// ── 1) 나이스 '과목별 이수 현황'(학생마다 시트: '2학년 04반 7번_이름') ──
// 돌려주는 값: { students: { 학번: { name, grade, cls, no, subjects: [{ subject, total, credit, cur, att, res }] } } }
// 시트 이름에 학년·반·번호가 없으면(예: '홍길동 2학기 현황') 이름으로 학번을 찾아요(resolveName(이름) → 학번).
export function parseSubjectStatusSheets(sheets = [], { resolveName = null } = {}) {
  const students = {}; const unmatched = [];
  sheets.forEach(({ name = "", rows = [] }) => {
    let m = String(name).match(/(\d)\s*학년\s*0?(\d{1,2})\s*반\s*0?(\d{1,2})\s*번\s*[_\s-]*(.*)$/);
    const hi = rows.findIndex(r => (r || []).some(c => txt(c).replace(/\s/g, "") === "과목명") && (r || []).some(c => /총\s*수업\s*시수/.test(txt(c))));
    if (hi < 0) return;
    if (!m) {
      const who = txt(name).split(/\s+/)[0];
      const sid = resolveName ? resolveName(who) : "";
      if (!sid) { if (who && !/학기/.test(who)) unmatched.push(who); return; }
      m = [null, sid[0], sid.slice(1, 3), sid.slice(3, 5), who];
    }
    const h = rows[hi].map(c => txt(c).replace(/\s/g, ""));
    const col = re => h.findIndex(c => re.test(c));
    const c = { subject: col(/^과목명$/), teacher: col(/^담당/), total: col(/^총수업시수/), cur: col(/^현재수업시수$/), att: col(/^출석시수$/), res: col(/^결과시수$/) };
    if (c.subject < 0 || c.total < 0) return;
    const sid = `${m[1]}${pad2(m[2])}${pad2(m[3])}`;
    const subjects = rows.slice(hi + 1).map(r => {
      const subject = txt(r?.[c.subject]); if (!subject) return null;
      const totalText = txt(r[c.total]); const total = num(totalText); if (total == null) return null;
      const credit = num((totalText.match(/\(([^)]*)\)/) || [])[1]);
      return { subject, total, credit, teacher: c.teacher >= 0 ? txt(r[c.teacher]) : "", cur: num(r[c.cur]), att: num(r[c.att]), res: num(r[c.res]) ?? 0 };
    }).filter(Boolean);
    if (subjects.length) students[sid] = { name: txt(m[4]), grade: m[1], cls: Number(m[2]), no: Number(m[3]), subjects };
  });
  return { students, unmatched };
}

// ── 2) 나이스 '개인별 출결 현황' ──
// 학생 정보 줄(학년·반·번호·성명) 아래로 날짜별 출결이 이어지고, 쪽마다 머리글이 다시 나와요.
// 돌려주는 값: { from, to, absences: { 학번: { 'YYYY-MM-DD': { kind, periods, reason } } } }
export function parseAttendanceRows(rows = [], { grade = "", resolveName = null } = {}) {
  const out = {}; let from = "", to = "";
  let col = null; let current = null;
  const isoFromText = s => { const m = txt(s).match(/(\d{4})\.\s*(\d{1,2})\.\s*(\d{1,2})/); return m ? `${m[1]}-${pad2(m[2])}-${pad2(m[3])}` : ""; };
  rows.forEach(r => {
    const cells = (r || []).map(txt);
    const flat = cells.join(" ");
    if (/기간/.test(flat)) { const ds = cells.map(isoFromText).filter(Boolean); if (ds.length >= 2) { from = ds[0]; to = ds[ds.length - 1]; } }
    const norm = cells.map(c => c.replace(/\s/g, ""));
    if (norm.includes("출결일자") && norm.includes("출결구분")) { col = { grade: norm.indexOf("학년"), cls: norm.indexOf("반"), no: norm.indexOf("번호"), name: norm.indexOf("성명"), date: norm.indexOf("출결일자"), kind: norm.indexOf("출결구분"), periods: norm.indexOf("결과교시"), reason: norm.indexOf("출결구분") + 2 }; return; }
    if (!col) return;
    const g = col.grade >= 0 ? num(cells[col.grade]) : null, cl = col.cls >= 0 ? num(cells[col.cls]) : null, no = col.no >= 0 ? num(cells[col.no]) : null;
    if (g && cl && no) current = `${g || grade}${pad2(cl)}${pad2(no)}`;
    else if (col.grade < 0 && col.name >= 0 && cells[col.name] && resolveName) { const sid = resolveName(cells[col.name]); current = sid || null; }
    const date = isoFromText(cells[col.date]);
    if (!current || !date) return;
    const kind = cells[col.kind];
    const periods = (cells[col.periods] || "").split(/[,，]/).map(p => p.replace(/\(.*?\)/g, "").trim()).filter(p => /\d+\s*교시/.test(p)).map(p => num(p));
    (out[current] ||= {})[date] = { kind, periods, reason: cells[col.reason] || "" };
  });
  return { from, to, absences: out };
}
// 출결 구분 → 결석으로 셀지: 출석인정은 출석, 결석은 하루 전체, 지각·조퇴·결과는 적힌 교시만
export function absenceEffect(entry) {
  if (!entry) return { whole: false, periods: [] };
  const kind = txt(entry.kind);
  if (!kind || /출석인정|등교|출석$/.test(kind)) return { whole: false, periods: [] };
  if (/결석|출석정지/.test(kind)) return { whole: true, periods: [] };
  return { whole: false, periods: (entry.periods || []).filter(Number.isFinite) };
}

// 교시가 없는 지각·조퇴도 출결 기록이다. 교시가 누락된 기존 자료와 직접 확인한 0교시를 구별한다.
export function attendanceMark(entry) {
  const kind = txt(entry?.kind);
  const { whole, periods } = absenceEffect(entry);
  if (/출석인정/.test(kind)) return { tone: "ack", mark: "인", label: kind };
  if (whole) return { tone: "abs", mark: /질병/.test(kind) ? "병" : "결", label: kind };
  const partial = kind.match(/지각|조퇴|결과/)?.[0];
  if (periods.length) {
    const sorted = [...new Set(periods)].sort((a, b) => a - b);
    const consecutive = sorted.length > 1 && sorted.at(-1) - sorted[0] === sorted.length - 1;
    const mark = consecutive ? `${sorted[0]}~${sorted.at(-1)}` : sorted.join("·");
    return { tone: "part", mark, label: `${kind} ${mark}교시` };
  }
  if (partial) {
    const none = partial !== "결과" && entry.noPeriods === true;
    return { tone: "part", mark: none ? partial : "확인", label: `${kind} · ${none ? "빠진 교시 없음" : "교시 확인"}`, missing: !none };
  }
  return { tone: "", mark: "", label: kind };
}

// ── 3) 교수부 '학생별 프로그램 시수' ──
// 칸 값: '5' 또는 '2(한국사) / 5(공통수학)'. 과목이 적힌 시수는 그 과목에만, 없는 시수는 모든 과목에 인정(정서적 지원 등 학년 공통).
// 돌려주는 값: { 학번: { general, subj: { 과목: 시수 }, items: [{ program, hours, subject }] } }
export function parseProgramRows(rows = []) {
  const out = {};
  const hi = rows.findIndex(r => (r || []).some(c => /학생명|성명|이름/.test(txt(c))) && (r || []).some(c => /프로그램|멘토링|코칭/.test(txt(c))));
  if (hi < 0) return out;
  const head = rows[hi].map(c => txt(c).replace(/\s+/g, " "));
  const sidCol = rows.slice(hi + 1, hi + 6).reduce((found, r) => (found >= 0 ? found : (r || []).findIndex(c => /^\d{5}$/.test(txt(c)))), -1);
  const nameCol = head.findIndex(c => /학생명|성명|이름/.test(c));
  if (sidCol < 0) return out;
  const progCols = head.map((label, i) => ({ label, i })).filter(({ label, i }) => i !== sidCol && i !== nameCol && label && !/비고|합계|총계/.test(label));
  rows.slice(hi + 1).forEach(r => {
    const sid = txt(r?.[sidCol]); if (!/^\d{5}$/.test(sid)) return;
    progCols.forEach(({ label, i }) => {
      const cell = txt(r[i]); if (!cell) return;
      cell.split(/[\/\n]/).map(part => part.trim()).filter(Boolean).forEach(part => {
        const hours = num(part); if (!hours) return;
        const subject = (part.match(/\(([^)]+)\)/) || [])[1]?.trim() || "";
        const item = (out[sid] ||= { general: 0, subj: {}, items: [] });
        item.items.push({ program: label.split(" (")[0].replace(/\n/g, " "), hours, subject });
        if (subject) item.subj[subject] = (item.subj[subject] || 0) + hours; else item.general += hours;
      });
    });
  });
  return out;
}

// ── 4) 등교일: 평일 중 학사일정의 쉬는 날(방학·휴업·공휴일 등)과 직접 고른 쉬는 날을 뺀 날 ──
const OFF_RE = /방학|휴업|공휴일|대체\s*휴일|재량|개교\s*기념|휴교|연휴|설날|추석|성탄|크리스마스|신정|어린이날|현충일|광복절|개천절|한글날|삼일절|선거/;
export function offDaysFrom(calendar = {}, extra = []) {
  const set = new Set(extra || []);
  (calendar?.events || []).forEach(ev => {
    if (!OFF_RE.test(txt(ev.label)) || !ev.date) return;
    const s = dateOf(ev.date), e = ev.endDate ? dateOf(ev.endDate) : s;
    for (let d = new Date(s); d <= e; d.setDate(d.getDate() + 1)) set.add(isoOf(d));
  });
  return set;
}
export function schoolDays(fromIso, toIso, off = new Set()) {
  const out = []; if (!fromIso || !toIso) return out;
  for (let d = dateOf(fromIso); d <= dateOf(toIso); d.setDate(d.getDate() + 1)) {
    const w = d.getDay(); const iso = isoOf(d);
    if (w !== 0 && w !== 6 && !off.has(iso)) out.push(iso);
  }
  return out;
}

// ── 5) 하루 과목 수업 수: 시간표에 있는 날짜와 교시만 사용한다 ──
// weekly: { 월: ['국어', '수학', ...], ... }
const DAY_KO = ["일", "월", "화", "수", "목", "금", "토"];
// dayTT: 날짜별로 바뀐 시간표({ "2026-12-05": ["국어", "수학", ...] }). 있으면 그날은 요일 시간표 대신 써요.
export function periodsOf(weekly, subject, iso, dayTT = null) {
  const list = (Array.isArray(dayTT?.[iso]) ? dayTT[iso] : null) || weekly?.[DAY_KO[dateOf(iso).getDay()]] || [];
  return list.map((s, i) => (s && sameSubject(s, subject) ? i + 1 : 0)).filter(Boolean);
}

// 이수 현황의 등록일은 학생마다 다르다. 출결 파일의 종료일, 다른 학생의 업로드일,
// 브라우저의 오늘 날짜로 빈 값을 채우지 않는다.
export function registrationDate(student) {
  const raw = student?.neisDate || student?.uploadedAt;
  if (typeof raw !== "string" || !/^\d{4}-\d\d-\d\d(?:T|$)/.test(raw)) return "";
  const date = new Date(raw);
  if (!Number.isFinite(date.getTime())) return "";
  if (raw.length === 10) return date.toISOString().slice(0, 10) === raw ? raw : "";
  return new Date(date.getTime() + 9 * 3600000).toISOString().slice(0, 10);
}

// 한 교시가 줄임말로 여러 과목에 걸리면 특정 과목의 예상 시수로 세지 않는다.
function matchesLesson(value, subject, subjects) {
  if (!value) return false;
  if (!subjects?.length) return sameSubject(value, subject);
  const exact = subjects.filter(s => normSubject(s) === normSubject(value));
  const matches = exact.length ? exact : subjects.filter(s => sameSubject(value, s));
  return matches.length === 1 && matches[0] === subject;
}

// 현재 예상으로 기준을 채우는 경우와 이전 계산에서만 기준을 채우던 경우를 구분한다.
export function forecastLabel(st) {
  return st.forecastOnly ? "예상만 충족" : st.previousOnly ? "이전 합산 제외" : "";
}

// 이수 판정에는 나이스 과목별 이수 현황만 쓴다. 등록일 이후의 시간표와 출결은
// 예상 내역이다. 수업 진행 확인, 예방지도, 추가학습도 정규 출석을 대체할 수 없다.
export function subjectStatus({ row, registered = "", days = [], baseDate = "", absences = {}, weekly, dayTT, checks = {}, subjects }) {
  const total = Number(row.total) || 0, cur = Number(row.cur) || 0;
  const att = Number(row.att) || 0, res = Number(row.res) || 0;
  const need = Math.ceil((Number(row.credit) || total) * 2 / 3);
  const valid = total > 0 && need > 0 && [row.att, row.cur].every(n =>
    n != null && txt(n) !== "" && Number.isFinite(Number(n)) && Number(n) >= 0) && att <= cur;
  const remaining = Math.max(0, total - cur);
  const best = att + remaining;
  const status = !valid ? "check" : att >= need ? "ok" : best < need ? "fail" : "possible";
  const lessons = [], history = [];
  if (registered && remaining && valid) {
    for (const iso of [...new Set(days)].sort()) {
      const previous = iso <= registered;
      if (previous && (!baseDate || iso <= baseDate || history.length >= remaining)) continue;
      const changed = Array.isArray(dayTT?.[iso]);
      const timetable = changed ? dayTT[iso] : weekly?.[DAY_KO[dateOf(iso).getDay()]];
      if (!Array.isArray(timetable)) continue;
      const eff = absenceEffect(absences[iso]);
      timetable.forEach((value, i) => {
        if (!matchesLesson(value, row.subject, subjects)) return;
        const period = i + 1;
        const missed = eff.whole || eff.periods.includes(period);
        if (previous) {
          // 과거 방식의 자동 가산 후보만 보여 준다. 예상과 확정 어디에도 다시 더하지 않는다.
          if (history.length < remaining) history.push({ iso, period, missed });
        } else {
          const state = checks[iso + "-" + period] || "";
          // 학년을 넘기는 겨울 시간표에 휴일 정보가 누락돼도 주간 시간표를 그대로 반복하지 않는다.
          // 해당 날짜의 별도 시간표와 교사가 직접 확인한 교시는 유지한다.
          if (!changed && !state && /-(?:01-01|12-25)$/.test(iso)) return;
          lessons.push({ iso, period, missed, state, changed, included: false });
        }
      });
    }
  }
  // 실제 진행을 확인한 차시가 우선이며, 미실시는 다른 교시를 대체하지 않는다.
  let unassigned = remaining, projected = 0, planned = 0;
  for (const state of ["held", ""]) {
    for (const item of lessons) {
      if (!unassigned || item.state !== state) continue;
      item.included = true;
      unassigned -= 1;
      if (item.missed) planned += 1;
      else projected += 1;
    }
  }
  const future = remaining - planned;
  const safe = Math.max(0, att + future - need);
  const forecastOnly = status === "possible" && att + projected >= need;
  const previousOnly = status === "possible" && att + history.filter(x => !x.missed).length >= need;
  return { registered, total, cur, need, att, res, remaining, future, planned, projected, unassigned,
    forecastOnly, previousOnly, lessons, history, best, status, safe, slack: safe, short: Math.max(0, need - best) };
}

// 추가학습 출석부에서 그 학생·과목이 인정받은 시수(방법별)
// 한 학생이 그 차시에서 받은 시수: 하루 차시는 attend가 true면 차시 시수, 기간 차시(to가 있는)는 학생마다 적힌 시수(숫자)
export const attendHours = (s, sid) => { const a = s?.attend?.[sid]; if (!a) return 0; return a === true ? (Number(s.hours) || 0) : (Number(a) || 0); };
// 기간 차시: 학생이 참여한 날을 기간 안 등교일(결석한 날 뺀)에 고르게 나눠 정해요. 시수가 날 수보다 많으면 하루에 여러 시수예요.
export function spreadDays(days = [], n = 0) {
  if (n <= 0 || !days.length) return [];
  if (n >= days.length) return days.slice();
  const out = []; for (let i = 0; i < n; i++) out.push(days[Math.floor(((i + 0.5) * days.length) / n)]);
  return [...new Set(out)];
}
export function sessionHours(sessions = [], sid) {
  const by = { 보충과제: 0, 정서지원: 0, 학습멘토링: 0, "기초학력 연계": 0, "온라인 콘텐츠": 0 };
  sessions.forEach(s => { const h = attendHours(s, sid); if (h) { const g = methodGroup(s.method); by[g] = (by[g] || 0) + h; } });
  return { ...by, total: Object.values(by).reduce((a, b) => a + b, 0) };
}
// 프로그램 인정 시수(그 과목): 과목이 정해지지 않은 시수 + 그 과목 시수
export function programHours(prog, subject) {
  if (!prog) return 0;
  const subj = Object.entries(prog.subj || {}).filter(([name]) => sameSubject(name, subject)).reduce((a, [, h]) => a + h, 0);
  return (prog.general || 0) + subj;
}

// 과목 없이 적힌 교수부 공통 프로그램 시수는 추가학습 시수의 60%까지 인정해요
export const PROG_GEN_RATE = 60;
export const progGenCap = max => Math.floor(((Number(max) || 0) * PROG_GEN_RATE) / 100);
// 교수부 프로그램 인정 시수를 출석부 운영방법 칸별로 나눠요(이름으로 칸을 찾고, 모르는 이름은 '정서지원').
// 과목 없는 시수는 추가학습 시수의 60%까지만, 과목이 정해진 시수는 모두 인정해요(합계 = 화면의 교수부 인정 시수).
export const programMethod = name => { const n = String(name || ""); return /코칭/.test(n) ? "학습코칭 프로그램" : /상담/.test(n) ? "상담 프로그램" : /두드림/.test(n) ? "두드림학교" : /멘토/.test(n) ? "학습멘토링" : /기초\s*학력/.test(n) ? "기초학력 연계" : /보충/.test(n) ? "보충과제" : "정서지원"; };
export function programByMethod(prog, subject, max) {
  const by = {}; if (!prog) return by;
  const add = (m, h) => { if (h > 0) by[m] = (by[m] || 0) + h; };
  const items = Array.isArray(prog.items) ? prog.items : [];
  const gen = Number(prog.general) || 0; let room = Math.min(gen, progGenCap(max)), genSeen = 0;
  items.filter(it => !it.subject).forEach(it => { const h = Math.min(room, Number(it.hours) || 0); genSeen += Number(it.hours) || 0; room -= h; add(programMethod(it.program), h); });
  if (genSeen < gen) add("정서지원", Math.min(room, gen - genSeen));
  const subjItems = items.filter(it => it.subject && sameSubject(it.subject, subject));
  subjItems.forEach(it => add(programMethod(it.program), Number(it.hours) || 0));
  const subjTotal = Object.entries(prog.subj || {}).filter(([name]) => sameSubject(name, subject)).reduce((a, [, h]) => a + (Number(h) || 0), 0);
  const seen = subjItems.reduce((a, it) => a + (Number(it.hours) || 0), 0);
  if (subjTotal > seen) add("정서지원", subjTotal - seen);
  return by;
}

// 학생 안내 문구(구글 시트 '비고'와 같은 말)
export function guidanceText(st) {
  if (!st) return "";
  if (st.status === "check") return "나이스 과목별 이수 현황을 확인해 주세요";
  if (st.status === "ok") return "나이스 출석으로 이수 기준을 채웠어요";
  if (st.status === "possible" && st.att + st.future < st.need) return "예정 결석을 반영하면 출석이 부족해요. 수업과 출결을 확인해 주세요";
  if (st.forecastOnly || st.previousOnly) return `나이스 출석이 ${st.need - st.att}시간 더 필요해요. 예상 시수는 이수 판정에서 제외합니다`;
  if (st.status === "fail") return `미도달 확정이에요(${st.short}시간 모자라요). 추가학습으로 채워야 해요`;
  return `수업은 ${st.future}회 남았고, ${st.safe + 1}회 이상 결석하면 미도달이에요`;
}

// 추가학습 날짜 자동 고르기: 등교일 가운데 고른 학생이 모두(또는 한 명이라도) 결석하지 않은 날, 이미 쓴 날은 빼고
// mode: 'order'(앞에서부터) | 'random' · need: 'all'(모두 등교한 날만) | 'any'
// 목록에서 n개를 고르게 뽑아요(처음·끝에 몰리지 않게 구간 가운데를 골라요)
export function evenPick(list = [], n = 0, shift = 0.5) {
  if (n <= 0 || !list.length) return [];
  if (n >= list.length) return list.slice();
  const out = []; const used = new Set();
  for (let k = 0; k < n; k++) { let t = Math.min(list.length - 1, Math.floor(((k + shift) * list.length) / n)); while (used.has(t) && t < list.length - 1) t++; while (used.has(t) && t > 0) t--; used.add(t); out.push(list[t]); }
  return out.sort();
}
export function pickSessionDates({ days = [], sids = [], absences = {}, used = [], count = 1, mode = "order", need = "all", seed = 1 }) {
  const usedSet = new Set(used);
  const present = (sid, iso) => !absenceEffect(absences?.[sid]?.[iso]).whole;
  const ok = days.filter(iso => !usedSet.has(iso) && (need === "all" ? sids.every(sid => present(sid, iso)) : sids.some(sid => present(sid, iso))));
  // spread: 기간 전체에 고르게(앞 날짜에 몰리지 않게) 골라요
  if (mode === "spread") return evenPick(ok, count);
  if (mode !== "random") return ok.slice(0, count);
  let a = seed >>> 0; const rnd = () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const pool = ok.slice(); const out = [];
  while (pool.length && out.length < count) out.push(pool.splice(Math.floor(rnd() * pool.length), 1)[0]);
  return out.sort();
}

// 담당 교사 엑셀 읽기
// - 학번(또는 이름) 칸이 있으면 학생별: { 과목: { 학번: 교사 } }
// - 학번·이름 칸이 없으면 과목별 기본 담당교사: { 과목: 교사 } (나이스 '과목명 / 담당과목T' 모양 그대로)
//   단, 시트 이름에 학생 이름·학번이 있으면(학생마다 한 시트) 그 학생 것으로 읽어요.
export function parseTeacherSheets(sheets = [], { resolveName = null, subjects = [] } = {}) {
  const perStudent = {}, perSubject = {}, unknown = new Set(), skipped = [];
  const canon = s => subjects.find(x => sameSubject(x, s)) || "";
  sheets.forEach(({ name = "", rows = [] }) => {
    const hi = rows.findIndex(r => (r || []).some(c => /과목/.test(txt(c))) && (r || []).some(c => /담당|교사/.test(txt(c))));
    if (hi < 0) return;
    const head = rows[hi].map(txt);
    const at = re => head.findIndex(c => re.test(c));
    const cSub = at(/^과목/), cT = at(/담당|교사/), cSid = at(/학번/), cName = at(/^(이름|성명|학생)/);
    const sheetSid = (() => { const m = String(name).match(/\b(\d{5})\b/); if (m) return m[1]; const first = String(name).trim().split(/[\s_\-·(]/)[0]; return resolveName && first ? resolveName(first) || "" : ""; })();
    rows.slice(hi + 1).forEach(r => {
      const sub = txt(r?.[cSub]); const t = txt(r?.[cT]);
      if (!sub) return;
      const key = canon(sub);
      if (!key) { unknown.add(sub); return; }
      let sid = cSid >= 0 ? String(txt(r[cSid])).replace(/\D/g, "") : "";
      if (!sid && cName >= 0 && resolveName) sid = resolveName(txt(r[cName])) || "";
      if (!sid && cSid < 0 && cName < 0) sid = sheetSid;
      if (cSid >= 0 || cName >= 0) {
        if (!sid) { skipped.push(`${txt(r[cName]) || txt(r[cSid]) || "?"} · ${sub}`); return; }
        (perStudent[key] ||= {})[sid] = t;
      } else if (sid) (perStudent[key] ||= {})[sid] = t;
      else perSubject[key] = t;
    });
  });
  return { perStudent, perSubject, unknown: [...unknown], skipped };
}

// 예방지도 출석부 되살리기: 백업의 차시(sessions)를 지금 차시와 합쳐요. 같은 과목 · 같은 날(· 같은 끝 날)은 한 차시로 보고
// 학생 출석(attend) · 시간 기록(on)을 합치며, 어느 쪽에만 있는 차시는 그대로 남겨요(아무것도 지우지 않음).
export function mergeSessions(current = {}, backup = {}) {
  const keyOf = s => s?.id || `${s?.date || ""}~${s?.to || ""}~${s?.hours || 1}`;
  const out = {};
  new Set([...Object.keys(current || {}), ...Object.keys(backup || {})]).forEach(subject => {
    const map = new Map();
    [...(backup?.[subject] || []), ...(current?.[subject] || [])].forEach(s => {
      const k = keyOf(s); const prev = map.get(k);
      map.set(k, prev ? { ...prev, ...s, attend: { ...(prev.attend || {}), ...(s.attend || {}) }, ...(prev.on || s.on ? { on: { ...(prev.on || {}), ...(s.on || {}) } } : {}) } : { ...s });
    });
    out[subject] = [...map.values()].sort((a, b) => String(a.date).localeCompare(String(b.date)));
  });
  return out;
}
export const sessionCount = sessions => Object.values(sessions || {}).reduce((n, list) => n + (list || []).length, 0);
