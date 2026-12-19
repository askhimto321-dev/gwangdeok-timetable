import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { unzip } from "../src/addPlanHwpx.js";
import { projectDocument } from "../src/projectDocuments.js";
import { buildProjectHwpx } from "../src/projectHwpx.js";

const template = await readFile(new URL("../public/forms/addplan-template.hwpx",import.meta.url));
const slot = {date:"2027-04-08",start:"16:30",end:"17:30",place:"학교 화단",content:"생태 조사"};

async function layout(slots,type="service",kind="report") {
  const doc = projectDocument({
    year:2027,type,title:"학교 생태 지도",teacherName:"예시 교사",status:"approved",preview:true,
    members:[{sid:"10101",name:"학생 가"},{sid:"10102",name:"학생 나"}],
    plan:slots,actual:slots,
  },kind);
  const files = await unzip(await buildProjectHwpx(template,doc));
  const read = name=>new TextDecoder().decode(files.find(f=>f.name==="Contents/"+name+".xml").bytes);
  const tables = read("section0").match(/<hp:tbl\b[\s\S]*?<\/hp:tbl>/g);
  return {header:read("header"),schedule:tables[1]};
}

test("한글 다섯 서식은 일시 두 줄과 여러 줄의 활동 내용에 맞게 행과 표의 높이를 확보한다",async()=>{
  for (const type of ["service","research"]) for (const kind of ["plan","report","certificate"]) {
    if (type==="research" && kind==="certificate") continue;
    const {header,schedule} = await layout([slot,{
      ...slot,date:"2027-04-09",absent:["10102"],content:"발견한 생물 분류\n지도에 표시\n전시하기",
    }],type,kind);
    const heights = [...schedule.matchAll(/<hp:tr>(.*?)<\/hp:tr>/gs)].map(([,row])=>{
      const cells = [...row.matchAll(/<hp:cellSz [^>]*height="(\d+)"/g)].map(m=>Number(m[1]));
      assert.equal(new Set(cells).size,1);
      return cells[0];
    });
    assert.equal(heights.length,3);
    assert.ok(heights[1]>=3100 && heights[2]>heights[1]);
    assert.equal(Number(schedule.match(/<hp:sz [^>]*height="(\d+)"/)[1]),heights.reduce((n,h)=>n+h,0));
    assert.match(schedule,/2027\.04\.08.*16:30 ~ 17:30/s);
    if (kind!=="plan") assert.match(schedule,/불참 학번.*10102/s);
    assert.doesNotMatch(header.match(/<hh:paraPr id="28".*?<\/hh:paraPr>/s)[0],/type="BULLET"/);
  }
});

test("한글에서 긴 회차 표는 셀 단위로 나누고 쪽마다 표 제목을 반복한다",async()=>{
  const {schedule} = await layout(Array(55).fill(slot));
  assert.match(schedule,/rowCnt="56"/);
  assert.match(schedule,/treatAsChar="0"/);
  assert.match(schedule,/pageBreak="CELL"/);
  assert.match(schedule,/repeatHeader="1"/);
  assert.equal(schedule.match(/<hp:tc [^>]*header="1"/g).length,4);
});

test("한글에서 한 쪽을 넘는 단일 셀은 셀 안의 본문을 다음 쪽으로 이어 쓸 수 있다",async()=>{
  const content = "안내 지도 제작 ".repeat(250)+"최종 확인";
  const {schedule} = await layout([{...slot,content}],"research");
  assert.match(schedule,/treatAsChar="0"/);
  assert.match(schedule,/pageBreak="TABLE"/);
  assert.ok(schedule.includes(content));
});
