import test from "node:test";
import assert from "node:assert/strict";
import { readForm, tidyRows, parsePeriod, periodText, periodWarning, mergeReread, fixByRoster, buildLedger } from "../src/volunteerOcr.js";
import { relatedForms } from "../src/volunteerRelated.js";

test("스캔한 월의 모양과 구분 기호가 달라도 날짜 숫자는 그대로 읽는다", () => {
  const expected = { start:"2024-02-29", end:"2024-04-15" };
  for (const input of ["2024년 2월 29일 ~ 2024년 4윌 _15일", "2024.2.29 ∼ 4.15", "2024년 2월 29일부터 4월 15일까지"]) {
    assert.deepEqual(parsePeriod(input), expected);
  }
  assert.deepEqual(parsePeriod("2024년 2월 29일"), { start:expected.start, end:"" });
  assert.deepEqual(parsePeriod("2023년 2월 29일"), { start:"", end:"" });
  assert.deepEqual(parsePeriod("2024년 1월 123일"), { start:"", end:"" });
});

test("종료일이 시작일로 밀리지 않으며 원본 크기 판독과 모순이 없을 때만 기간을 보완한다", () => {
  const lost = "2024년 2월 일 ~ 2024년 4월 15일";
  const full = "2024년 2월 9일 ~ 2024년 4월 15일";
  assert.deepEqual(parsePeriod(lost), { start:"", end:"2024-04-15" });
  assert.equal(periodText(lost, full), full);
  assert.equal(periodText(lost, full.replace("15일","16일")), lost);
  assert.equal(periodText(full, lost), full);
  assert.equal(periodText("2024년 2월 9일",full), "2024년 2월 9일");
  const reversed = parsePeriod("2024년 5월 3일 ~ 2023년 6월 2일");
  assert.equal(reversed.end, "2023-06-02");
  assert.match(periodWarning(reversed),/시작일보다 빠릅니다/);
  assert.equal(periodWarning(parsePeriod("2024년 12월 28일 ~ 2025년 1월 4일")), "");
  assert.equal(periodWarning(parsePeriod("2024년 9월 9일")), "");
});

test("자동 재인식은 이미 있는 종료일을 지우거나 빈 종료일을 선택 없이 채우지 않는다", () => {
  const saved = {start:"2024-05-04",end:"2024-07-03",rows:[]};
  for (const [before, after] of [[saved, {...saved,end:""}], [{...saved,end:""},saved], [saved,{...saved,start:"2025-01-02"}]]) {
    const {form}=mergeReread(before,after);
    assert.equal(form.start,before.start);
    assert.equal(form.end,before.end);
  }
});

const row = (no,name,other={}) => ({grade:1,cls:2,no,name,hours:1,...other});
const form = rows => ({content:"교내 소양교육",start:"2024-06-17",rows});

test("부분 명렬에서 이름이 같거나 한 글자만 달라도 명렬에 없는 원래 학번을 유지한다", () => {
  const rows=[row(5,"가나다"),row(8,"다라마"),row(3,"테스트")];
  const people=[row(15,"가나가"),row(18,"다라마"),row(4,"테스가",{cls:3})];
  assert.deepEqual(fixByRoster([form(rows)],people)[0].rows,rows);
});

test("같은 활동의 다른 줄이 이미 있는 학번으로 옮겨 누가기록이 합쳐지지 않는다", () => {
  const rows=[row(1,"자차카"),row(11,"자차타")];
  const people=[row(1,"가나다"),row(11,"자차타")];
  const fixed=fixByRoster(rows.map(r=>form([r])),people);
  assert.equal(buildLedger(fixed).length,2);
  assert.equal(fixed[0].rows[0].no,1);
});

test("가려진 제외 행의 위치는 앞뒤 번호와 제외 줄 수가 맞을 때만 안내하며 시수를 주지 않는다", () => {
  const rows=Array.from({length:16},(_,i)=>row(i+1,"가상"+i));
  rows[6]=rows[7]=row(3,"",{struck:true});
  const f=form(rows), copy=structuredClone(f);
  const target={...row(8,"대조학생"),start:f.start,content:f.content};
  const [candidate]=relatedForms([f],target);
  assert.equal(candidate.rowIndex,7);
  assert.match(candidate.reason,/추정한 제외된 줄/);
  assert.deepEqual(f,copy);
  assert.equal(buildLedger([f]).length,14);
  assert.equal(relatedForms([{...f,pages:2}],target)[0].rowIndex,null);
  rows[8].no=11;
  assert.equal(relatedForms([f],target)[0].rowIndex,null);
});

test("네 칸에 흩어진 이하 여백은 네 글자가 모두 확인될 때만 자동 제외한다", async () => {
  for (const [from, last, filler] of [[1,"백",true],[2,"백",true],[2,"박",false]]) {
    const w=900, h=50, g=new Uint8Array(w*h).fill(255);
    const V=Array.from({length:13},(_,i)=>10+i*70);
    const letters=["이","하","여",last];
    for (let i=from;i<from+4;i++) {
      for (let y=15;y<32;y++) g.fill(0,y*w+V[i]+26,y*w+V[i]+31);
    }
    const ocr=async cell=>{
      const i=V.indexOf(cell.x0-6)-from;
      return {text:i===3?"배":letters[i],alts:[letters[i]],conf:60};
    };
    const digits=()=>({text:"1",conf:40});
    const read=await readForm(g,w,h,{V,rows:[[0,h]]},ocr,{digits});
    const rows=tidyRows(read.rows,1);
    assert.equal(rows.length,1);
    assert.equal(rows[0].autoStruck==="여백",filler);
    if (filler) {
      assert.equal(rows[0].hours,0);
      assert.equal(rows[0].no,null);
      assert.equal(buildLedger([form(rows)]).length,0);
    }
  }
});
