import test from "node:test";
import assert from "node:assert/strict";
import { parseRegisterSheets } from "../src/registerImport.js";

test("학번 열이 있는 명렬표", () => {
  const out = parseRegisterSheets([{ name: "1학년", rows: [["2026학년도 학생 명렬"], ["학번", "성 명", "반", "번호", "성별"], [10101, "김가나", 1, 1, "남"], [10102, "이다라", 1, 2, "여"], [20101, "박선배", 1, 1, "남"]] }], "1");
  assert.equal(out.count, 2);
  assert.deepEqual(out.roster["10102"], { name: "이다라", class: 1, number: 2, gender: "여" });
  assert.equal(out.otherGrade, 1);
});

test("학번이 없으면 학년·반·번호로 만들고, 전출·자퇴는 뺌", () => {
  const out = parseRegisterSheets([{ name: "명부", rows: [["학년", "반", "번호", "이름", "학적상태"], ["1", "3반", "7", "최마바", "재학"], ["1", "3반", "8", "정사아", "전출"], ["1", "12", "1", "한자차", ""]] }], "1");
  assert.deepEqual(Object.keys(out.roster).sort(), ["10307", "11201"]);
  assert.equal(out.skipped.length, 1);
});

test("머리글이 없는 시트는 건너뜀", () => {
  const out = parseRegisterSheets([{ name: "표지", rows: [["광덕고"], ["안내"]] }], "1");
  assert.equal(out.sheetsUsed, 0);
  assert.equal(out.count, 0);
});

test("'구분'이 전체 연번이면 번호로 쓰지 않음(학번 추정 금지)", () => {
  const rows = [["학급", "구분", "성명", "성별"], ...Array.from({ length: 70 }, (_, i) => [Math.floor(i / 25) + 1, i + 1, `학생${i}`, "남자"])];
  const out = parseRegisterSheets([{ name: "전체", rows }], "1");
  assert.equal(out.count, 0);
  assert.equal(out.serialNumber, true);
});

test("성적·모의고사 파일의 학번·이름 열로 명단", () => {
  const out = parseRegisterSheets([{ name: "3월 모의고사", rows: [["연번", "학번", "학년", "반", "번호", "이름", "국어"], [1, 10101, 1, 1, 1, "가", 40], [2, 10102, 1, 1, 2, "나", 50]] }], "1");
  assert.deepEqual(Object.keys(out.roster), ["10101", "10102"]);
});

test("명렬표에 있는 학년도를 확인하고 관계없는 표지와 표시가 없는 파일은 허용한다",()=>{
  const rows=[["학번","이름"],[10101,"가상"]];
  const parse=(name,head=[])=>parseRegisterSheets([{name:"2025학년도 표지",rows:[["표지"]]},{name,rows:[...head,...rows]}],1,2027);
  assert.equal(parse("2027학년도 명렬표").count,1);
  assert.equal(parse("명렬표").count,1);
  assert.throws(()=>parse("2026학년도 명렬표"),/2026학년도.*2027학년도/);
  assert.throws(()=>parse("2027학년도 명렬표",[["2026 학 년 도 명부"]]),/2026학년도/);
  assert.equal(parseRegisterSheets([{name:"2026학년도",rows}],1).count,1);
});

test("명렬표의 과목별 반복 행은 유지하고 같은 학번의 이름·학년·반·번호 충돌은 중단한다",()=>{
  const head=["학번","이름","학년","반","번호","성별","과목"];
  const first=[10101,"가상",1,1,1,"여","수학"];
  const parse=second=>parseRegisterSheets([{name:"시트1",rows:[head,first,first]},{name:"시트2",rows:[head,second]}],1,2027);
  const good=parse(first.with(1," 가상 ".normalize("NFD")).with(5,null).with(6,"영어"));
  assert.equal(good.count,1);
  assert.deepEqual(good.roster[10101],{name:"가상",class:1,number:1,gender:"여"});
  for(const [col,value] of [[1,"다른 이름"],[2,2],[3,2],[4,2]]) {
    assert.throws(()=>parse(first.with(col,value)),/2행.*학번/);
  }
});
