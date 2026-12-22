import test from "node:test";
import assert from "node:assert/strict";
import { dateChange, fillPlanDates, planDates, weekdayDates } from "../src/addPlanDates.js";

const dates = ["2026-12-24", "2026-12-28", "2026-12-29", "2026-12-30"];
const sports = {
  credit: 1,
  rows: [
    { method:"emo", date:"2026-12-22", topic:"학년 공통" },
    { method:"task", teacher:"담당 교사", link:"자료" },
    { method:"online", date:"" },
  ],
  inactive: { slot3: { date:"2026-12-31" } },
};
const math = { credit:2, rows:Array.from({length:6}, () => ({method:"task"})) };
const all = { __shared:{ emoTopic:"학년 공통" }, 체육:sports };
const plans = { 체육:sports, 수학:math };
const preview = (args = {}) => dateChange({ all, plans, dates, forAll:true, by:"담당자", ...args });

test("평일 채우기는 하루 차시 수를 지키고 등록된 휴업일·주말·성탄절·신정을 제외한다", () => {
  assert.deepEqual(weekdayDates("2026-12-24",2,5,new Set(["2026-12-28"])), [
    "2026-12-24", "2026-12-24", "2026-12-29", "2026-12-29", "2026-12-30",
  ]);
  assert.deepEqual(weekdayDates("2026-12-31",1,2), ["2026-12-31","2027-01-04"]);
  assert.deepEqual(weekdayDates("2026-02-30",1,1), []);
  assert.deepEqual(weekdayDates("",1,5), []);
  assert.deepEqual(weekdayDates("2026-12-24",0,1), []);
  assert.ok(preview({ dates:["2026-09-31"] }).error);
});

test("전체 과목 미리보기와 적용은 차시별 빈칸만 채우며 기존 날짜·비활성 차시·내용을 보존한다", () => {
  const change = preview();
  assert.equal(change.count, 6);
  assert.equal(change.kept, 1);
  assert.equal(change.affected, 2);
  assert.equal(all.체육.rows[1].date, undefined);
  const next = change.apply(all);
  assert.equal(next.체육.updatedBy, "담당자");
  assert.deepEqual(next.체육.inactive, sports.inactive);
  assert.deepEqual(next.체육.rows, [sports.rows[0], {...sports.rows[1], date:dates[1]}, {...sports.rows[2], date:dates[2]}]);
  assert.deepEqual(next.__shared, {emoTopic:"학년 공통", sessionDates:dates});
  assert.equal(next.수학, undefined);
  const rows = fillPlanDates(math.rows, planDates(next.__shared));
  assert.deepEqual(rows.map(r => r.date), [...dates, undefined, undefined]);
  assert.equal(preview({all:next, plans:{체육:next.체육, 수학:{...math, rows}}}).enabled, false);
  assert.equal(all.체육.rows[1].date, undefined);
  assert.equal(all.__shared.sessionDates, undefined);
});

test("한 과목 적용은 다른 과목과 공통 설정에 쓰지 않고 차시 번호의 빈 간격을 유지한다", () => {
  const change = preview({plans:{수학:math}, forAll:false, dates:["", dates[1]]});
  assert.equal(change.count, 1);
  const next = change.apply(all);
  assert.equal(next.__shared, all.__shared);
  assert.equal(next.체육, sports);
  assert.equal(next.수학.rows[0].date, undefined);
  assert.equal(next.수학.rows[1].date, dates[1]);
  assert.equal(next.수학.rows[2].date, undefined);
});

test("공통 날짜를 바꿔도 저장된 운영일은 그대로 두고 공통 날짜를 비울 수 있다", () => {
  const saved = preview().apply(all);
  const change = preview({all:saved, plans:{체육:saved.체육}, dates:["","",""]});
  assert.equal(change.count, 0);
  assert.equal(change.defaultsChanged, true);
  const next = change.apply(saved);
  assert.deepEqual(next.__shared.sessionDates, []);
  assert.equal(next.체육, saved.체육);
});

test("저장 중 교사나 주제가 바뀌면 최신 값을 살리고 일정·학점·공통 날짜·새 과목 변경은 충돌로 처리한다", () => {
  const { apply } = preview();
  const rows = sports.rows.map(r => ({...r, topic:"새 주제", teacher:"교사 변경"}));
  const latest = { ...all, 체육:{...sports, rows} };
  assert.deepEqual(apply(latest).체육.rows[1], {...rows[1], date:dates[1]});
  for (const changed of [
    {...all, __shared:{sessionDates:[dates[1]]}},
    {...all, 체육:{...sports, credit:3}},
    {...all, 수학:math},
    {__shared:all.__shared},
    {...all, 체육:{...sports, rows:fillPlanDates(rows, dates)}},
  ]) assert.throws(() => apply(changed), /최신 일정/);
  assert.equal(latest.체육.rows[1].date, undefined);
});
