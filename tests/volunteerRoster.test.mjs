import test from "node:test";
import assert from "node:assert/strict";
import { checkWithRoster, reviewCandidates, rosterIndex } from "../src/volunteerRoster.js";

const pupil = (no, name, cls = 1) => ({ grade:1, cls, no, name });
const scan = (no, name, extra = {}) => ({ ...pupil(no, name), hours:4, warn:["no","name"], ...extra });
const people = [
  pupil(6, "허호후"), pupil(7, "버보부"), pupil(20, "터토투"), pupil(21, "가나다"),
  pupil(22, "커코쿠"), pupil(23, "마바사"), pupil(24, "차카타"),
];
const index = rosterIndex(people);
const choices = row => row.suggestions?.map(p => p.no) ?? [];

test("성이 빠지고 번호까지 달라졌을 때 같은 반의 유일한 명렬 후보를 제안하고 원래 판독을 남긴다", () => {
  const rows = [scan(7, "나다"), scan(6, "바사", { warn:["no","name","hours"] })];
  const result = checkWithRoster(rows, index);
  assert.deepEqual(result.map(r => [r.no,r.name]), [[21,"가나다"],[23,"마바사"]]);
  for (const [i, r] of result.entries()) {
    assert.equal(r.readName, rows[i].name);
    assert.ok(r.movedFrom.includes(rows[i].no+"번"));
    assert.ok(r.inferred && r.fixed);
    assert.ok(!r.checked);
    assert.equal(r.hours, 4);
  }
  assert.ok(result[1].warn.includes("hours"));
});

test("명렬 대조는 번호 끝자리와 대안 번호·이름을 증거로 쓴다", () => {
  for (const row of [
    scan(1,"가나다",{warn:[]}),
    scan(7,"나다",{warn:[],noAlts:[21]}),
    scan(7,"허허허",{warn:[],noAlts:[21],nameAlts:["가나다"]}),
  ]) {
    const [r] = checkWithRoster([row], index);
    assert.equal(r.no, 21);
    assert.equal(r.name, "가나다");
    assert.ok(r.inferred && !r.checked);
  }
});

test("앞뒤 일치 번호는 같은 단의 같은 쪽에서만 참고한다", () => {
  const cell = (no, name, x0, y0) => scan(no, name, { warn:[], box:{x0,y0} });
  const target = cell(7,"나다",50,150);
  const before = cell(20,"터토투",50,100);
  const after = cell(22,"커코쿠",50,200);
  const right = cell(24,"차카타",700,100);
  const result = checkWithRoster([before,right,target,after], index);
  assert.equal(result[2].no, 21);
  assert.ok(result[2].inferred);
  for (const next of [cell(22,"커코쿠",700,200), cell(22,"커코쿠",50,50)]) {
    const [,r] = checkWithRoster([before,target,next], index);
    assert.equal(r.no,7);
    assert.ok(!r.inferred && choices(r).includes(21));
  }
});

test("동명이인과 성이 빠지면 같아지는 이름은 후보를 남기고 확정하지 않는다", () => {
  for (const [read, other] of [["가나다","가나다"],["나다","라나다"]]) {
    const [r] = checkWithRoster([scan(7,read)], rosterIndex([...people, pupil(13, other)]));
    assert.equal(r.no,7);
    assert.ok(!r.checked && !r.inferred);
    assert.ok(choices(r).includes(21) && choices(r).includes(13));
  }
});

test("이미 명렬과 일치한 자리 또는 두 행이 동시에 추정한 자리로 옮기지 않는다", () => {
  const one = scan(7,"나다"), two = scan(6,"가나다");
  const [locked, pending] = checkWithRoster([scan(21,"가나다"),one], index);
  assert.equal(locked.no,21);
  assert.equal(pending.no,7);
  assert.ok(!pending.inferred);
  const result = checkWithRoster([one,two],index);
  assert.deepEqual(result.map(r => r.no), [7,6]);
  assert.ok(result.every(r => !r.inferred && !r.checked && choices(r).includes(21)));
});

test("학교 명렬을 먼저 두고 나이스 중복은 한 번만 보충하며 시간 경고는 유지한다", () => {
  const roster = rosterIndex([pupil(21,"가나다"), pupil(21,"나이스"), pupil(21,"나이스"),
    pupil(23,"마바사"), pupil(23,"마바사")]);
  assert.equal(roster.grades.get(1).length,2);
  assert.equal(roster.seats.get("1-1-23").name,"마바사");
  const [r] = checkWithRoster([scan(21,"가 나 다",{ warn:["name","cls","no","hours"] })],roster);
  assert.equal(r.name,"가나다");
  assert.deepEqual(r.warn,["hours"]);
});

test("번호만 읽혔거나 다른 반에만 같은 이름이 있으면 직접 대조하게 한다", () => {
  const roster = rosterIndex([...people, pupil(8,"파하거",2)]);
  for (const name of ["","파하거"]) {
    const [r] = checkWithRoster([scan(21,name)],roster);
    assert.deepEqual([r.cls,r.no,r.name], [1,21,name]);
    assert.ok(!r.checked && !r.inferred && r.warn.includes("name"));
    assert.ok(choices(r).includes(21));
  }
});

test("직접 편집·확인·제외한 줄은 그대로 두고 기존 미확인 줄의 화면 후보만 계산한다", () => {
  const source = scan(7,"나다");
  const protectedRows = [{checked:true},{edited:true},{struck:true}].map(flag => scan(6,"바사",flag));
  const forms = [{id:"fixture",rows:[source,...protectedRows]}];
  const before = structuredClone(forms);
  assert.deepEqual(checkWithRoster(protectedRows,index), protectedRows);
  const suggestions = reviewCandidates(forms,index);
  assert.deepEqual(forms,before);
  assert.equal(suggestions.size,1);
  assert.equal(suggestions.get(source)[0].no,21);
  assert.ok(protectedRows.every(r => !suggestions.has(r)));
});

test("반·번호·이름 경고가 함께 있어도 유일한 이름 뒷부분과 현재 반이 일치하면 확인용으로 채운다", () => {
  const rows = [scan(7,"나다"),scan(6,"바사")].map(r=>({...r, warn:["cls","no","name"]}));
  const results = checkWithRoster(rows,index);
  assert.deepEqual(results.map(r=>r.no),[21,23]);
  assert.ok(results.every(r=>r.fixed && !r.checked && r.inferred));
  const other = rosterIndex([...people,pupil(5,"라나다",2)]);
  assert.ok(!checkWithRoster(rows,other)[0].inferred);
});

test("현재 번호의 짧은 이름이 다른 학생의 이름 일부이거나 두 판독이 서로 다른 실제 학생이면 둘 다 보여 준다", () => {
  for (const [row, roster] of [
    [scan(7,"나다"),rosterIndex([pupil(7,"나다"),pupil(21,"가나다")])],
    [scan(7,"가나다"),rosterIndex([pupil(7,"가나다"),pupil(21,"가나다")])],
    [scan(7,"버보부",{nameAlts:["가나다"]}),index],
  ]) {
    const [r]=checkWithRoster([row],roster);
    assert.deepEqual(choices(r),[7,21]);
    assert.ok(r.warn.includes("no"));
    assert.ok(!r.inferred);
  }
});

test("학년은 있고 반이 없을 때 이름 일부와 번호가 맞아도 직접 선택하며 학년이 없을 때는 추정하지 않는다", () => {
  const unknown=scan(21,"나다",{cls:null,warn:["cls","name"]});
  const [r]=checkWithRoster([unknown],index);
  assert.deepEqual(choices(r),[21]);
  assert.ok(!r.cls && !r.inferred);
  const blank={...unknown,grade:null};
  assert.deepEqual(checkWithRoster([blank],index),[blank]);
});

test("저장된 후보의 이름을 그대로 다시 쓰지 않고 최신 명렬을 확인한다", () => {
  const r=scan(7,"나다",{suggestions:[pupil(11,"라나다")]});
  const result=reviewCandidates([{rows:[r]}],index);
  assert.deepEqual(result.get(r).map(p=>p.no),[21]);
  assert.equal(r.suggestions[0].no,11);
  const empty=reviewCandidates([{rows:[r]}],rosterIndex([]));
  assert.deepEqual(empty.get(r),[]);
});
